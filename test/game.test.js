import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../web/game.js';

const from = rows => new Game({
  score: 0, seed: 1,
  tiles: rows.flatMap((row, r) => row.map((v, c) => ({ id: r * 4 + c + 1, v, r, c }))).filter(t => t.v),
});
// Board after a move, without the tile that spawned.
const after = (rows, dir) => {
  const g = from(rows), res = g.move(dir);
  return res && g.grid().map(row => row.map(t => (t && t.id !== res.spawned.id ? t.v : 0)));
};
const E = [0, 0, 0, 0];

test('a tile merges only once per move', () => {
  assert.deepEqual(after([[2, 2, 2, 2], E, E, E], 'left')[0], [4, 4, 0, 0]);
  assert.deepEqual(after([[4, 2, 2, 0], E, E, E], 'left')[0], [4, 4, 0, 0]);
});
test('merges favour the wall being moved toward', () => {
  assert.deepEqual(after([[2, 2, 2, 0], E, E, E], 'left')[0], [4, 2, 0, 0]);
  assert.deepEqual(after([[2, 2, 2, 0], E, E, E], 'right')[0], [0, 0, 2, 4]);
});
test('vertical moves', () => {
  const b = [[2, 0, 0, 0], [2, 0, 0, 0], [4, 0, 0, 0], E];
  assert.deepEqual(after(b, 'up').map(r => r[0]), [4, 4, 0, 0]);
  assert.deepEqual(after(b, 'down').map(r => r[0]), [0, 0, 4, 4]);
});
test('a blocked move does nothing', () => {
  const g = from([[2, 4, 0, 0], E, E, E]);
  assert.equal(g.move('left'), null);
  assert.equal(g.tiles.length, 2);
  assert.equal(g.history.length, 0);
});
test('game over needs a full board with no pairs', () => {
  const full = [[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]];
  assert.equal(from(full).over, true);
  full[3][3] = 4;
  assert.equal(from(full).over, false);
});
test('undo restores the board, and replaying gives the same spawn', () => {
  const g = from([[2, 2, 0, 0], E, E, E]), start = g.snapshot();
  const a = g.move('left');
  assert.equal(g.score, 4);
  g.undo();
  assert.deepEqual(g.snapshot(), start);
  const b = g.move('left');
  assert.deepEqual([a.spawned.v, a.spawned.r, a.spawned.c], [b.spawned.v, b.spawned.r, b.spawned.c]);
});
test('a corrupt save starts a fresh game', () => {
  for (const s of [null, {}, { tiles: [{ id: 1, v: 3, r: 0, c: 0 }], score: 0 }, { tiles: [{ id: 1, v: 2, r: 9, c: 0 }], score: 0 }])
    assert.equal(new Game(s).tiles.length, 2);
});
