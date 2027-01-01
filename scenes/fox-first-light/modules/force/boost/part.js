import shed from './shed.js';
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
let win = null,
  tImp = -1e9,
  held = null,
  since = null,
  heldFor = null;
export const part = {
  name: 'boost',
  airOpts: {
    gens: ['f_boost', 'steps', 'land', 'f_tracks', 'f_burst', 'f_plume', 'f_crater'],
    shedGain: 1.05,
    dig: 0.65,
    liveCap: 1500,
    retain: { f_boost: [0.2, 0.08], land: [0.6, 0.9, 0.6] },
    trim: { f_boost: [0.95, 0.15], land: [0.55, 0.35] },
  },
  airGen(api) {
    const n = api.emits.length,
      had = new Set(api.emits);
    shed(api);
    for (const e of api.emits) if (!had.has(e)) e.coat = 0.6;
    const w = (api.stat.shedWin || '')
      .split(',')
      .filter(Boolean)
      .map((s) => s.split('-').map(Number))
      .sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0];
    win = (api.events?.shakes || []).find((q) => q[1] > q[0] && q[0] > api.tImp) || w || null;
    tImp = api.imp ? api.tImp : win ? win[0] - 3 : -1e9;
    held = null;
    console.log('[boost]', JSON.stringify(win), api.stat.shedWin, api.stat.shed);
  },
  snowParams: { infill: 0.2, closeOut: 0.3 },
  tune: { 'snowair.grains': 0.68, 'plume.impact': 0.15, 'plume.pull': 0.6 },
  coatSnow: {
    block: `
  let fxB = arrayLength(&inert) - 1025u;
  if (inert[fxB].x > 0.5) {
    snowK = 0.0;
    if (!whisk && K >= 5u) {
      let fj = u32(unpack2x16float(pts[h1.w + 3u].y).y) + 1024u * u32(unpack2x16float(pts[h1.w + 4u].y).y);
      let fl = inert[fxB + 1u + min(fj, 4095u) / 4u][fj & 3u];
      if (fl > 0.01) {
        let n = 0.4 * fxn(anr * 120.0) + 0.35 * fxn(anr * 260.0 + 7.0) + 0.25 * fxn(anr * 520.0 + 3.0);
        let r = 0.6 * n + 0.4 * sd2;
        let thr = 0.77 - 0.38 * fl;
        snowK = 0.85 * smoothstep(thr, thr + 0.14, r) * (0.7 + 0.3 * fl);
      }
    }
  }
`,
    fill(t, data, { tufts, C, live }) {
      const off = win ? 1 - 0.7 * ss(win[0] + 0.03, win[0] + 0.5 * (win[1] - win[0]) + 0.05, t) : 1;
      if (win && (!held || heldFor !== C)) {
        heldFor = C;
        held = new Float32Array(C.peak.length);
        since = new Float32Array(C.peak.length).fill(1e9);
        const a = Math.max(tImp, win[0] - 6),
          n = Math.max(2, Math.ceil((win[0] - a) * 10));
        for (const [, p] of live)
          for (let j = 0; j <= n; j++) {
            const q = a + ((win[0] - a) * j) / n,
              v = C.at(p, q);
            if (v > held[p]) held[p] = v;
            if (v > 0.6 * C.peak[p] && v > 0.05 && q < since[p]) since[p] = q;
          }
      }
      const keep = win
        ? ss(tImp, tImp + 0.3, t) * (1 - ss(Math.max(win[1], win[0] + 1.0), Math.max(win[1], win[0] + 1.0) + 2.0, t))
        : 0;
      for (const [i, p, g] of live) {
        const nm = tufts[i].bone;
        const k = /^(head|jaw)/.test(nm)
          ? 1.3
          : /^neck/.test(nm)
            ? 2.0
            : /^F/.test(nm)
              ? 1.5
              : /^(chest|spine3|F._scap)/.test(nm)
                ? 1.3
                : /^H/.test(nm)
                  ? 0.8
                  : 0.3;
        let c = C.at(p, t);
        if (keep > 0 && held[p] > 0.05)
          c += (Math.max(c, 0.8 * C.peak[p]) - c) * keep * ss(since[p], since[p] + 0.3, t);
        data[4 + i] = Math.min(1, c * g * k * off);
      }
    },
  },
};
