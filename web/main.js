import { Game } from './game.js';
import { view } from './view.js';
import { audio } from './audio.js';

const $ = id => document.getElementById(id);
const KEY = 'felt-2048';
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: just don't save */ } },
};

const game = new Game(store.get(KEY));
const touch = matchMedia('(pointer: coarse)').matches;
const HINT = touch ? 'Swipe anywhere to tip the tray.' : 'Arrow keys or WASD to tip the tray. Z to undo.';
let streak = 0, top = game.max, fade = 0, overTimer = 0;

audio.on = store.get(KEY + ':sound') !== false;

function say(text, ms = 2600) {
  clearTimeout(fade);
  $('message').textContent = text;
  if (text !== HINT) fade = setTimeout(() => say(game.score < 400 ? HINT : ''), ms);
}

function refresh() {
  const max = game.max;
  $('best').textContent = game.best;
  $('undo').disabled = !game.history.length;
  document.documentElement.dataset.felt = [128, 512, 1024, 2048].filter(n => max >= n).length;
  $('board').setAttribute('aria-label', '2048 board. ' + game.grid().map((row, i) => `Row ${i + 1}: ${row.map(t => t?.v ?? 'empty').join(', ')}`).join('. '));
  store.set(KEY, game.save());
}

function showOver(quiet) {
  view.spend(true);
  clearTimeout(overTimer);
  overTimer = setTimeout(() => {
    $('over-text').textContent = `You scored ${game.score.toLocaleString()} and built a ${game.max}.`;
    $('rewind').hidden = !game.history.length;
    $('over').hidden = false;
    $('live').textContent = `No moves left. Score ${game.score}.`;
    if (!quiet) audio.lose();
  }, quiet ? 0 : 750);
}
function hideOver() {
  clearTimeout(overTimer);
  $('over').hidden = true;
  view.spend(false);
}

function move(dir) {
  audio.unlock();
  if (game.over) return;
  const res = game.move(dir);
  if (!res) {
    view.nudge(dir, 0.45);
    audio.blocked();
    return;
  }
  const { merges, gained } = res, max = game.max, over = game.over, fresh = max > top && max >= 128;
  top = Math.max(top, max);
  streak = merges.length ? streak + 1 : 0;
  const n = streak;

  view.move(dir, game.tiles, res, count => {
    if (merges.length) {
      audio.merge(merges.map(m => m.v), n - 1);
      if (touch) navigator.vibrate?.(Math.min(6 + Math.log2(Math.max(...merges.map(m => m.v))) * 2, 30));
    } else audio.clack(count);
    view.setScore(game.score, { gained });
    if (fresh) {
      if (max === 2048) { say('2048! Keep going, 4096 is next.', 6000); audio.win(); view.celebrate(); }
      else { say(`First ${max} of this game.`); audio.milestone(); }
    }
    if (over) showOver();
  });
  refresh();
  $('live').textContent = gained ? `Score ${game.score}` : '';
}

function undo() {
  audio.unlock();
  const links = game.undo();
  if (!links) return;
  streak = 0;
  top = game.max;
  view.clearTimers();
  view.undo(game.tiles, links);
  hideOver();
  view.setScore(game.score);
  audio.undo();
  refresh();
  if (game.over) showOver(true);
}

function restart() {
  audio.unlock();
  game.reset();
  streak = 0;
  top = game.max;
  view.clearTimers();
  view.deal(game.tiles);
  hideOver();
  view.setScore(0);
  audio.sweep();
  refresh();
  say('New tray. Undo brings the old one back.', 3500);
}

function labelSound() {
  $('sound').textContent = audio.on ? 'Sound on' : 'Sound off';
  $('sound').setAttribute('aria-pressed', audio.on);
}
function toggleSound() {
  audio.on = !audio.on;
  store.set(KEY + ':sound', audio.on);
  audio.unlock();
  labelSound();
}

const KEYS = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
  KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down',
};
addEventListener('keydown', e => {
  if (e.code === 'KeyZ' && !e.altKey && !e.shiftKey) { e.preventDefault(); undo(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const dir = KEYS[e.code];
  if (dir) {
    e.preventDefault();
    // A held key repeats only as fast as the tiles can land.
    if (!e.repeat || !view.busy) move(dir);
  } else if (e.repeat) return;
  else if (e.code === 'KeyN') restart();
  else if (e.code === 'KeyM') toggleSound();
});

// Swipes fire as soon as the direction is clear, not on release.
let grip = null;
addEventListener('pointerdown', e => {
  audio.unlock();
  if (!e.isPrimary || e.button || e.target.closest('button, #over')) return;
  grip = { x: e.clientX, y: e.clientY, id: e.pointerId };
});
addEventListener('pointermove', e => {
  if (!grip || e.pointerId !== grip.id) return;
  const dx = e.clientX - grip.x, dy = e.clientY - grip.y, ax = Math.abs(dx), ay = Math.abs(dy);
  if (Math.max(ax, ay) < 26) { view.lean(dx, dy); return; }
  letGo();
  move(ax > ay ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
});
const letGo = () => { if (grip) { grip = null; view.lean(0, 0); } };
addEventListener('pointerup', e => { audio.unlock(); if (e.isPrimary) letGo(); });
addEventListener('pointercancel', letGo);

$('undo').onclick = undo;
$('rewind').onclick = undo;
$('new').onclick = restart;
$('again').onclick = restart;
$('sound').onclick = toggleSound;

labelSound();
view.reset(game.tiles);
view.setScore(game.score, { jump: true });
refresh();
say(game.score < 400 ? HINT : '');
if (game.over) showOver(true);
