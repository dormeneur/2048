// Draws the game. Everything that moves is stepped in one rAF loop, and every
// animation can be interrupted, so fast play never waits for a slide to end.
import { SIZE } from './game.js';

const COLORS = { // face, edge, ink
  2: ['#f5ecd7', '#c3b291', '#3d3022'], 4: ['#eed79b', '#b89b57', '#3d3022'],
  8: ['#f0b341', '#ad7719', '#40290a'], 16: ['#ee8a2f', '#a95713', '#3b1c04'],
  32: ['#dd5527', '#963210', '#fff4e2'], 64: ['#bf2f2a', '#7c1717', '#fff4e2'],
  128: ['#a02c5c', '#65163a', '#fff0ea'], 256: ['#6d3a8c', '#43205a', '#fbeffc'],
  512: ['#3b5bb0', '#223873', '#eef3ff'], 1024: ['#1b7f86', '#0c4f55', '#eafcf8'],
  2048: ['#f6c22f', '#b07c10', '#432c05'],
};
const color = v => COLORS[v] ?? ['#211d1b', '#000', '#f6c22f'];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const $ = id => document.getElementById(id);
const board = $('board'), layer = $('tiles'), canvas = $('fx'), g2 = canvas.getContext('2d');

// Damped spring. `kick` adds velocity, which is how most effects are made.
class Spring {
  constructor(x, k, d) { this.x = this.to = x; this.v = 0; this.k = k; this.d = d; }
  kick(v) { this.v += v; }
  step(dt) { this.v += ((this.to - this.x) * this.k - this.v * this.d) * dt; this.x += this.v * dt; }
  get still() {
    if (Math.abs(this.v) > 0.004 || Math.abs(this.to - this.x) > 0.0008) return false;
    this.x = this.to; this.v = 0;
    return true;
  }
}

const views = new Map();       // live tiles, by id
const ghosts = new Set();      // tiles on their way out
const tiltX = new Spring(0, 260, 17), tiltY = new Spring(0, 260, 17);
const pushX = new Spring(0, 420, 24), pushY = new Spring(0, 420, 24);
let pitch = 0, cell = 0, slide = null, bits = [], rings = [], timers = [], raf = 0, prev = 0;
let shown = 0, goal = 0;

for (let i = 0; i < SIZE * SIZE; i++) $('cells').append(document.createElement('i'));

function measure() {
  const size = board.clientWidth, gap = size * 0.026;
  cell = (size - gap * (SIZE + 1)) / SIZE;
  pitch = cell + gap;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  g2.setTransform(dpr, 0, 0, dpr, 0, 0);
  wake();
}
new ResizeObserver(measure).observe(board);
addEventListener('resize', measure);

function paint(t, v) {
  t.v = v;
  const [face, edge, ink] = color(v), s = t.el.style;
  s.setProperty('--face', face); s.setProperty('--edge', edge); s.setProperty('--ink', ink);
  t.el.dataset.v = v;
  t.el.dataset.len = String(v).length;
  t.el.textContent = v;
}

function add({ id, v, r, c }, scale = 0, wait = 0) {
  const el = document.createElement('div');
  el.className = 'tile';
  const t = {
    id, el, x: c, y: r, fx: c, fy: r, tx: c, ty: r, wait,
    size: new Spring(scale, 520, 27),  // overall scale
    flat: new Spring(0, 620, 21),      // squash along the travel axis
    ox: new Spring(0, 480, 20), oy: new Spring(0, 480, 20), // shockwave offset
    axis: 'x',
  };
  t.size.to = 1;
  paint(t, v);
  layer.append(el);
  views.set(id, t);
  return t;
}

const drop = t => { t.el.remove(); views.delete(t.id); ghosts.delete(t); };

function aim(t, r, c) {
  t.fx = t.x; t.fy = t.y; t.tx = c; t.ty = r;
  if (t.fx !== c) t.axis = 'x'; else if (t.fy !== r) t.axis = 'y';
}

function begin(land) {
  slide = { at: performance.now(), dur: calm.matches ? 70 : 115, land };
  wake();
}

// Finish whatever is in flight, including its merge effects.
function settle() {
  if (!slide) return;
  const { land } = slide;
  slide = null;
  land?.();
}

const later = (fn, ms) => timers.push(setTimeout(fn, ms));

function burst(r, c, v, power) {
  if (calm.matches) return;
  const box = $('stage').getBoundingClientRect(), gap = pitch - cell;
  const x = box.left + gap + c * pitch + cell / 2, y = box.top + gap + r * pitch + cell / 2;
  const [face, edge] = color(v), n = Math.min(8 + power * 4, 46);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
    const sp = pitch * (2 + Math.random() * 2.6) * (1 + power * 0.07);
    bits.push({
      x: x + Math.cos(a) * cell * 0.42, y: y + Math.sin(a) * cell * 0.42,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - pitch * 1.4,
      s: cell * (0.045 + Math.random() * 0.06), a: Math.random() * 6, w: (Math.random() - 0.5) * 18,
      t: 0, life: 0.4 + Math.random() * 0.35 + power * 0.02, col: i % 3 ? face : edge,
    });
  }
  if (v >= 64) rings.push({ x, y, t: 0, life: 0.5, r: cell * (1 + power * 0.14), col: face });
}

// Neighbours get shoved away from a merge, later and softer with distance.
function shock(r, c, power) {
  if (calm.matches) return;
  for (const t of views.values()) {
    const dx = t.tx - c, dy = t.ty - r, dist = Math.hypot(dx, dy);
    if (!dist) continue;
    const f = (0.5 + power * 0.2) / dist ** 1.3;
    later(() => { t.ox.kick((dx / dist) * f); t.oy.kick((dy / dist) * f); wake(); }, dist * 24);
  }
}

export const view = {
  reset(tiles) { for (const t of tiles) add(t); wake(); },

  setScore(score, { jump = false, gained = 0 } = {}) {
    goal = score;
    if (jump || calm.matches) { shown = score; $('score').textContent = score; }
    if (gained && !calm.matches) {
      const el = document.createElement('span');
      el.className = 'gain';
      el.textContent = '+' + gained;
      el.setAttribute('aria-hidden', 'true');
      $('score').parentElement.append(el);
      el.animate([
        { transform: 'translateY(6px) scale(.6)', opacity: 0 },
        { transform: 'translateY(-22px) scale(1.08)', opacity: 1, offset: 0.25 },
        { transform: 'translateY(-52px)', opacity: 0 },
      ], { duration: 750, easing: 'ease-out' }).onfinish = () => el.remove();
    }
    wake();
  },

  get busy() { return !!slide; },

  move(dir, tiles, result, onLand) {
    settle();
    const { merges, spawned } = result;
    const now = new Map(tiles.map(t => [t.id, t]));
    const doomed = merges.map(m => {
      const t = views.get(m.gone);
      views.delete(m.gone);
      ghosts.add(t);
      t.el.style.zIndex = 1;
      aim(t, m.r, m.c);
      return t;
    });
    let count = merges.length;
    for (const t of views.values()) {
      const to = now.get(t.id);
      if (t.x !== to.c || t.y !== to.r) count++;
      aim(t, to.r, to.c);
      t.el.style.zIndex = 2;
    }
    this.nudge(dir, 1);

    begin(() => {
      doomed.forEach(drop);
      for (const t of views.values()) {
        const far = Math.abs(t.tx - t.fx) + Math.abs(t.ty - t.fy);
        t.x = t.fx = t.tx; t.y = t.fy = t.ty;
        if (far > 0.01 && !calm.matches) t.flat.kick(1.6 + far * 0.9);
      }
      for (const m of merges) {
        const t = views.get(m.keep), power = Math.log2(m.v);
        paint(t, m.v);
        t.el.style.zIndex = 3;
        if (calm.matches) continue;
        t.size.kick(3.6 + power * 0.32);
        burst(m.r, m.c, m.v, power);
        shock(m.r, m.c, power);
      }
      if (spawned) add(spawned);
      onLand(count);
      wake();
    });
  },

  // Tip the tray the way the tiles are going.
  nudge(dir, amount) {
    if (calm.matches) return;
    const s = dir === 'left' || dir === 'up' ? -1 : 1;
    if (dir === 'left' || dir === 'right') { tiltY.kick(s * 62 * amount); pushX.kick(s * 100 * amount); }
    else { tiltX.kick(-s * 62 * amount); pushY.kick(s * 100 * amount); }
    wake();
  },

  // While a finger is down, the tray leans with it.
  lean(dx, dy) {
    if (calm.matches) return;
    const k = n => Math.max(-4, Math.min(4, n * 0.12));
    tiltY.to = k(dx); tiltX.to = -k(dy);
    wake();
  },

  undo(tiles, links) {
    settle();
    const want = new Map(tiles.map(t => [t.id, t]));
    // Work out where split tiles start before anything is removed.
    const born = tiles.filter(t => !views.has(t.id)).map(t => [t, views.get(links[t.id])]);
    for (const t of [...views.values()]) if (!want.has(t.id)) {
      views.delete(t.id);
      ghosts.add(t);
      t.size.to = 0; t.size.v = 0; t.shrink = true;
    }
    for (const [t, from] of born) {
      const n = add(t, from ? 1 : 0);
      if (from) { n.x = from.x; n.y = from.y; }
    }
    for (const t of tiles) {
      const n = views.get(t.id);
      if (n.v !== t.v) paint(n, t.v);
      aim(n, t.r, t.c);
    }
    begin(null);
  },

  // Old tiles tumble off the table, then the new ones are dealt.
  deal(tiles) {
    settle();
    for (const t of [...views.values()]) {
      views.delete(t.id);
      if (calm.matches) { t.el.remove(); continue; }
      ghosts.add(t);
      t.el.style.zIndex = 9;
      t.fall = { t: -(SIZE - 1 - t.y) * 0.045 - Math.random() * 0.06, vx: (t.x - 1.5) * 1.3 + Math.random() - 0.5, vy: -4 - Math.random() * 3, a: 0, w: (Math.random() - 0.5) * 420 };
    }
    tiles.forEach((t, i) => add(t, 0, calm.matches ? 0 : 0.3 + i * 0.09));
    wake();
  },

  spend(on) {
    for (const t of views.values()) {
      t.el.style.transitionDelay = on ? `${(t.tx + t.ty) * 70}ms` : '0ms';
      t.el.classList.toggle('spent', on);
    }
  },

  celebrate() {
    for (let i = 0; i < 14; i++) later(() => {
      burst(Math.random() * 3, Math.random() * 3, 2 ** (1 + Math.floor(Math.random() * 11)), 9);
      wake();
    }, i * 110);
  },

  clearTimers() { timers.forEach(clearTimeout); timers = []; },
};

function wake() {
  if (!raf) { prev = performance.now(); raf = requestAnimationFrame(frame); }
}

function frame(now) {
  raf = 0;
  const dt = Math.min(Math.max(now - prev, 0) / 1000, 0.05);
  prev = now;
  let live = false;

  if (slide) {
    const p = Math.min(Math.max((now - slide.at) / slide.dur, 0), 1), e = 1 - (1 - p) ** 2.2;
    for (const t of [...views.values(), ...ghosts]) if (!t.fall) {
      t.x = t.fx + (t.tx - t.fx) * e;
      t.y = t.fy + (t.ty - t.fy) * e;
    }
    if (p === 1) settle();
    live = true;
  }

  // Small fixed steps keep stiff springs stable on slow frames.
  const steps = Math.max(1, Math.ceil(dt / 0.004)), h = dt / steps;
  const all = [...views.values(), ...ghosts];
  for (const t of all) {
    if (t.wait > 0) { t.wait -= dt; live = true; continue; }
    for (let i = 0; i < steps; i++) { t.size.step(h); t.flat.step(h); t.ox.step(h); t.oy.step(h); }
    const still = [t.size, t.flat, t.ox, t.oy].map(s => s.still).every(Boolean);
    if (!still) live = true;
    if (t.shrink && t.size.x < 0.05) drop(t);
    if (t.fall) {
      const f = t.fall;
      live = true;
      f.t += dt;
      if (f.t > 0) { f.vy += 46 * dt; t.x += f.vx * dt; t.y += f.vy * dt; f.a += f.w * dt; }
      if (t.y * pitch > innerHeight) drop(t);
    }
  }
  for (const t of all) {
    const s = Math.max(t.size.x, 0), q = Math.max(-0.22, Math.min(0.22, t.flat.x));
    const [sx, sy] = t.axis === 'x' ? [1 - q, 1 + q * 0.6] : [1 + q * 0.6, 1 - q];
    t.el.style.transform = `translate(${(t.x + t.ox.x) * pitch}px,${(t.y + t.oy.x) * pitch}px)` +
      (t.fall ? ` rotate(${t.fall.a}deg)` : '') + ` scale(${s * sx},${s * sy})`;
  }

  const tray = [tiltX, tiltY, pushX, pushY];
  for (const s of tray) for (let i = 0; i < steps; i++) s.step(h);
  const rest = tray.map(s => s.still).every(Boolean);
  if (!rest) live = true;
  board.style.transform = rest && !tiltX.x && !tiltY.x ? '' :
    `translate(${pushX.x}px,${pushY.x}px) rotateX(${tiltX.x}deg) rotateY(${tiltY.x}deg)`;

  if (shown !== goal) {
    shown += (goal - shown) * (1 - Math.exp(-dt * 13));
    if (Math.abs(goal - shown) < 0.6) shown = goal;
    $('score').textContent = Math.round(shown);
    live = true;
  }

  g2.clearRect(0, 0, innerWidth, innerHeight);
  bits = bits.filter(b => (b.t += dt) < b.life);
  rings = rings.filter(b => (b.t += dt) < b.life);
  for (const b of rings) {
    const p = b.t / b.life;
    g2.globalAlpha = (1 - p) ** 1.5;
    g2.strokeStyle = b.col;
    g2.lineWidth = cell * 0.09 * (1 - p);
    g2.beginPath();
    g2.arc(b.x, b.y, cell * 0.5 + b.r * (1 - (1 - p) ** 3), 0, 7);
    g2.stroke();
  }
  g2.globalAlpha = 1;
  const drag = Math.exp(-dt * 2.6);
  for (const b of bits) {
    b.vx *= drag; b.vy = b.vy * drag + pitch * 13 * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.w * dt;
    const s = b.s * Math.min(1, (1 - b.t / b.life) * 2.2);
    g2.save();
    g2.translate(b.x, b.y);
    g2.rotate(b.a);
    g2.fillStyle = b.col;
    g2.fillRect(-s, -s, s * 2, s * 2);
    g2.restore();
  }
  if (bits.length || rings.length) live = true;

  if (live) wake();
}

measure();
