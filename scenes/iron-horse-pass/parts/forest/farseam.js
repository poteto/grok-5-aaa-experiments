//
//
//
import { clamp, mix, ss } from './snoise.js';
import { camera, keyAt } from './vista.js';

//
//
//
export const SEAM = {
  share: [0.2, 0.85], //
  form: 0.8, //
  sun: [
    [1.25, 1.21, 1.14],
    [1.17, 1.02, 1.75],
  ], //
  amb: [
    [1.65, 1.35, 1.4],
    [0.56, 0.5, 0.4],
  ], //
  flank: [1, 0.35], //
  turn: [0, 1], //
  w: [0.88, 0.94], //
  h: [0.95, 0.95], //
  taper: [0.35, 0], //
  grain: [1.35, 1.3], //
  //
  hull: {
    sun: [
      [1.18, 1.15, 1.0],
      [1.6, 1.45, 2.1],
    ],
    amb: [
      [0.8, 0.8, 0.95],
      [0.45, 0.42, 0.45],
    ],
    flank: [1, 0.5],
  },
  hold: 350,
  depth: 1300, //
  spare: 0, //
};

const NB = 24,
  SPAN = 1.3;

//
export function seamWeights(ctx, E) {
  const all = ctx.forest?.trees || [],
    shots = E.shots || [],
    sh = shots.at(-1),
    P = (k, d) => +(ctx.param?.(k, d) ?? d);
  if (!sh) return null;
  const near = all.filter((t) => t.s2 && !t.skip && t.height > 6);
  if (near.length < 50) return null;
  const cams = [0.05, 0.5, 0.95].map((u) => camera(keyAt(sh, u))),
    c = cams[1];
  const deep = P('smdepth', SEAM.depth),
    spare = P('smspare', SEAM.spare);
  const col = (x) => clamp(Math.floor(((x + SPAN) / (2 * SPAN)) * NB), 0, NB - 1),
    cols = Array.from({ length: NB }, () => []);
  for (const t of near) {
    if (t.s2 === 2) continue;
    const g = c.proj(t.x, t.y + t.height * 0.6, t.z);
    if (g && g.w > 150 && Math.abs(g.x) < SPAN) cols[col(g.x)].push(g.w);
  }
  //
  const raw = cols.map((a) => (a.length > 8 ? a.sort((m, n) => m - n)[Math.floor(a.length * 0.85)] : 0));
  const known = raw.filter(Boolean).sort((m, n) => m - n);
  if (!known.length) return (t) => clamp(+t.s2f || 0, 0, 1);
  const line = raw.map((v, i) => {
    let s = 0,
      n = 0;
    for (let j = i - 2; j <= i + 2; j++)
      if (raw[j]) {
        s += raw[j];
        n++;
      }
    return n ? s / n : known[known.length >> 1];
  });
  const lineAt = (x) => {
    const f = clamp(((x + SPAN) / (2 * SPAN)) * NB - 0.5, 0, NB - 1.001),
      i = f | 0;
    return mix(line[i], line[i + 1], f - i);
  };
  const early =
    spare > 0 ? shots.slice(0, -2).flatMap((s) => [0.05, 0.35, 0.65, 0.95].map((u) => camera(keyAt(s, u)))) : [];
  return (t) => {
    const y = t.y + t.height * 0.6,
      g = c.proj(t.x, y, t.z);
    if (!g) return 0;
    const back = g.w - lineAt(g.x);
    let k = ss(deep, SEAM.hold, back) * ss(-250, -120, back);
    if (k > 0) {
      let side = 0;
      for (const m of cams) {
        const p = m.proj(t.x, y, t.z);
        if (p) side = Math.max(side, ss(1.4, 1.05, Math.abs(p.x)));
      }
      k *= side;
    }
    //
    k = Math.max(k, clamp(+t.s2f || 0, 0, 1));
    if (k < 0.02) return 0;
    let held = 0;
    for (const m of early) {
      const p = m.proj(t.x, t.y + t.height, t.z);
      if (p && p.w < 1600)
        held = Math.max(held, ss(1.2, 0.95, Math.abs(p.x)) * ss(-0.5, -0.2, p.y) * ss(1.3, 1.0, p.y));
    }
    return k * (1 - spare * held);
  };
}

//
export function seamFit(ctx, hull) {
  const S = SEAM,
    H = hull ? S.hull : S,
    P = (k, d) => {
      const v = +(ctx.param?.(k, d) ?? d);
      return Number.isFinite(v) ? clamp(v, 0, 1.5) : d;
    };
  const f = P('smfar', 1),
    e = P('smform', S.form);
  const g3 = (a) => a.map((c, i) => c.map((v) => Math.pow(v, f * S.share[i]))),
    c2 = (a) => a.map((v) => Math.pow(v, e)),
    l2 = (a) => a.map((v) => mix(1, v, e));
  return {
    sun: g3(H.sun),
    amb: g3(H.amb),
    flank: c2(H.flank),
    turn: S.turn.map((v) => Math.min(1, v * e)),
    w: l2(S.w),
    h: l2(S.h),
    taper: S.taper.map((v) => v * e),
    grain: l2(S.grain),
  };
}
