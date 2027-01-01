// Pure rules. No DOM in here, so it runs under `node --test`.
export const SIZE = 4;
const STEP = { left: [0, -1], right: [0, 1], up: [-1, 0], down: [1, 0] };

export class Game {
  constructor(saved) {
    this.best = 0;
    this.history = [];
    this.nextId = 1;
    if (valid(saved)) {
      this.restore(saved);
      this.best = Math.max(Number(saved.best) || 0, this.score);
      this.nextId = Math.max(0, ...this.tiles.map(t => t.id)) + 1;
    } else this.start();
  }

  start() {
    this.tiles = [];
    this.score = 0;
    this.seed = (Math.random() * 2 ** 32) >>> 0;
    this.spawn();
    this.spawn();
  }

  // Starting over is undoable, so it never needs an "are you sure?".
  reset() {
    this.remember({});
    this.start();
  }

  get max() { return Math.max(...this.tiles.map(t => t.v)); }

  get over() {
    if (this.tiles.length < SIZE * SIZE) return false;
    const g = this.grid();
    return this.tiles.every(({ r, c, v }) => g[r][c + 1]?.v !== v && g[r + 1]?.[c]?.v !== v);
  }

  grid() {
    const g = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
    for (const t of this.tiles) g[t.r][t.c] = t;
    return g;
  }

  // Returns null when nothing can move that way.
  move(dir) {
    const [dr, dc] = STEP[dir];
    const g = this.grid();
    const plan = [], merges = [];
    let moved = false;

    for (let line = 0; line < SIZE; line++) {
      let slot = 0, last = null;
      for (let i = 0; i < SIZE; i++) {
        // i counts inward from the wall the tiles are heading for.
        const at = k => dr ? [dr < 0 ? k : SIZE - 1 - k, line] : [line, dc < 0 ? k : SIZE - 1 - k];
        const [r, c] = at(i);
        const t = g[r][c];
        if (!t) continue;
        if (last && last.tile.v === t.v && !last.merged) {
          last.merged = true;
          moved = true;
          merges.push({ keep: last.tile.id, gone: t.id, r: last.r, c: last.c, v: t.v * 2 });
          continue;
        }
        const [nr, nc] = at(slot++);
        if (nr !== r || nc !== c) moved = true;
        last = { tile: t, r: nr, c: nc, merged: false };
        plan.push(last);
      }
    }
    if (!moved) return null;

    this.remember(Object.fromEntries(merges.map(m => [m.gone, m.keep])));
    this.tiles = plan.map(p => ({ id: p.tile.id, v: p.merged ? p.tile.v * 2 : p.tile.v, r: p.r, c: p.c }));
    const gained = merges.reduce((n, m) => n + m.v, 0);
    this.score += gained;
    this.best = Math.max(this.best, this.score);
    return { merges, gained, spawned: this.spawn() };
  }

  spawn() {
    const g = this.grid(), free = [];
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (!g[r][c]) free.push([r, c]);
    if (!free.length) return null;
    const [r, c] = free[Math.floor(this.random() * free.length)];
    const t = { id: this.nextId++, v: this.random() < 0.9 ? 2 : 4, r, c };
    this.tiles.push(t);
    return t;
  }

  // mulberry32. The seed is part of the undo snapshot, so undoing and
  // replaying a move gives the same tile instead of a free re-roll.
  random() {
    this.seed = (this.seed + 0x6d2b79f5) >>> 0;
    let t = this.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  }

  remember(links) {
    this.history.push({ ...this.snapshot(), links });
    if (this.history.length > 200) this.history.shift();
  }

  // Returns { goneId: keptId } so the view can split merged tiles apart.
  undo() {
    const h = this.history.pop();
    if (!h) return null;
    this.restore(h);
    return h.links;
  }

  snapshot() { return { tiles: this.tiles.map(t => ({ ...t })), score: this.score, seed: this.seed }; }
  restore(s) { this.tiles = s.tiles.map(t => ({ ...t })); this.score = s.score; this.seed = s.seed >>> 0; }
  save() { return { ...this.snapshot(), best: this.best }; }
}

function valid(s) {
  if (!s || !Array.isArray(s.tiles) || !s.tiles.length || !Number.isFinite(s.score)) return false;
  const seen = new Set(), ids = new Set();
  return s.tiles.every(t => {
    const ok = t && Number.isInteger(t.id) && !ids.has(t.id) && t.v >= 2 && Number.isInteger(Math.log2(t.v)) &&
      [t.r, t.c].every(n => Number.isInteger(n) && n >= 0 && n < SIZE) && !seen.has(t.r * SIZE + t.c);
    if (ok) { seen.add(t.r * SIZE + t.c); ids.add(t.id); }
    return ok;
  });
}
