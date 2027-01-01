// Everything is synthesised: wooden clacks for slides, a marimba for merges.
const SCALE = [0, 2, 4, 7, 9]; // major pentatonic, so any overlap sounds fine
let ctx, out, noise;
export const audio = {
  on: true,

  // Browsers only allow sound after a gesture; call this from input handlers.
  unlock() {
    if (!this.on) return;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC({ latencyHint: 'interactive' });
      const comp = ctx.createDynamicsCompressor();
      out = ctx.createGain();
      out.gain.value = 0.55;
      out.connect(comp).connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 0.1, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  },

  tone(freq, when, dur, vol, type = 'sine') {
    const t = ctx.currentTime + when, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
  },

  knock(freq, vol, dur = 0.035) {
    const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise;
    f.type = 'bandpass';
    f.frequency.value = freq * (0.92 + Math.random() * 0.16);
    f.Q.value = 2.5;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(out);
    s.start(t, 0, dur + 0.02);
  },

  ready() { return this.on && ctx?.state === 'running'; },

  clack(n) { if (this.ready()) this.knock(1500, 0.3 + Math.min(n, 8) * 0.05); },
  blocked() { if (this.ready()) { this.knock(260, 0.7, 0.06); this.tone(85, 0, 0.09, 0.3); } },

  // `streak` nudges the melody upward while you keep merging.
  merge(values, streak) {
    if (!this.ready()) return;
    [...values].sort((a, b) => a - b).forEach((v, i) => {
      const n = Math.log2(v) - 2 + Math.min(streak, 6);
      const f = 196 * 2 ** (Math.floor(n / 5) + SCALE[n % 5] / 12);
      const at = i * 0.055;
      this.tone(f, at, 0.42, 0.34);
      this.tone(f * 3.93, at, 0.09, 0.1);
      if (v >= 128) this.tone(f / 2, at, 0.7, 0.3, 'triangle');
    });
    this.knock(900, 0.35);
  },

  run(notes, gap = 0.08, dur = 0.5) {
    if (this.ready()) notes.forEach((n, i) => {
      const f = 261.6 * 2 ** (n / 12);
      this.tone(f, i * gap, dur, 0.26);
      this.tone(f * 3.93, i * gap, 0.08, 0.06);
    });
  },
  milestone() { this.run([0, 4, 7, 12]); },
  win() { this.run([0, 4, 7, 12, 16, 19, 24, 19, 24], 0.1, 0.9); },
  lose() { this.run([7, 4, 2, -3], 0.16, 0.7); },
  undo() { if (this.ready()) { this.tone(520, 0, 0.07, 0.2); this.tone(390, 0.05, 0.09, 0.2); } },
  sweep() { if (this.ready()) for (let i = 0; i < 6; i++) setTimeout(() => this.ready() && this.knock(1100 + Math.random() * 900, 0.35), i * 38); },
};
