import { sat, ss, mix, fbm } from './noise.js';
import { TYPES, TY } from './swardfmt.js';

export const AERIAL = {
  on: true,
  a: 'rough',
  green: 0.85,
  mid: 0.35,
  dry0: 0.12,
  dry1: 0.6,
  tone0: 0.95,
  tone1: 0.86,
  con: 1.6,
  coast: 0.15,
  verge: 0.25,
  lift: 0.12,
};

const q8 = (v) => (sat(v) * 255 + 0.5) | 0;
const field = () => {
  const S = globalThis.__vkStage,
    F = S && S.aerialGround;
  return AERIAL.on && F && F.W && F.at && F.CUT && F.DRY ? F : null;
};

function hold(F, live, orig, lo, hi) {
  const S = globalThis.__vkStage;
  if (!F.held) {
    F.held = [];
    F.settle = () => {
      for (const { live, orig, edited, lo, hi } of F.held)
        for (let i = lo; i < hi; i++) if (orig[i] !== edited[i] && live[i] === edited[i]) live[i] = orig[i];
      F.restored = (F.restored || 0) + F.held.length;
      F.held = [];
    };
    let env = S.herbEnv;
    Object.defineProperty(S, 'herbEnv', {
      configurable: true,
      enumerable: true,
      get: () => env,
      set: (v) => {
        F.settle();
        env = v;
      },
    });
  }
  lo = Math.max(0, Math.min(live.length, lo));
  hi = Math.max(lo, Math.min(live.length, hi));
  F.held.push({ live, orig, edited: live.slice(), lo, hi });
}

export function aerialMask(FC, out) {
  const F = field();
  if (!F) return;
  const mask0 = out.slice();
  const n = FC.n,
    cell = FC.size / n,
    size = F.n * F.cell;
  const i0 = Math.max(0, Math.floor((F.x0 - FC.minX) / cell)),
    i1 = Math.min(n, Math.ceil((F.x0 + size - FC.minX) / cell));
  const j0 = Math.max(0, Math.floor((F.z0 - FC.minZ) / cell)),
    j1 = Math.min(n, Math.ceil((F.z0 + size - FC.minZ) / cell));
  for (let j = j0; j < j1; j++)
    for (let i = i0; i < i1; i++) {
      const o = (j * n + i) * 2;
      if (!out[o]) continue;
      const c = F.cut(FC.minX + (i + 0.5) * cell, FC.minZ + (j + 0.5) * cell);
      if (c > 0) out[o] = out[o] * (1 - ss(0.25, 0.75, c));
    }
  hold(F, out, mask0, j0 * n * 2, j1 * n * 2);
}

export function aerialStands(E, st, T = AERIAL) {
  const F = field();
  if (!F || TY[T.a] === undefined) return st;
  const n = E.n,
    cell = E.size / n,
    size = F.n * F.cell,
    { S0, S1, S2, H } = st;
  const A = TY[T.a];
  const keep = T === AERIAL ? [S0, S1, S2].map((a) => [a, a.slice()]) : [];
  const i0 = Math.max(0, Math.floor((F.x0 - E.minX) / cell)),
    i1 = Math.min(n, Math.ceil((F.x0 + size - E.minX) / cell));
  const j0 = Math.max(0, Math.floor((F.z0 - E.minZ) / cell)),
    j1 = Math.min(n, Math.ceil((F.z0 + size - E.minZ) / cell));
  for (let j = j0; j < j1; j++)
    for (let i = i0; i < i1; i++) {
      const k = j * n + i,
        o = k * 4;
      if (!E.E[o + 3]) continue;
      const x = E.minX + (i + 0.5) * cell,
        z = E.minZ + (j + 0.5) * cell;
      let w = F.at(F.W, x, z);
      if (w <= 0) continue;
      if (E.keepDry && E.keepDry[k] > 0.5) continue;
      if (E.forest) w *= 1 - 0.7 * ss(0.4, 0.8, E.forest[k]);
      const d = F.at(F.DRY, x, z),
        tn = F.at(F.TONE, x, z) || 1,
        vg = F.VERGE ? F.at(F.VERGE, x, z) : 0;
      const v = fbm(x / 3, z / 3, 2, 611);
      const dry = mix(T.dry0, T.dry1, d) + 0.04 * v + T.verge * vg;
      const tone = mix(T.tone0, T.tone1, d) * Math.max(0.4, 1 + (tn - 1) * T.con) * (1 + 0.05 * v) * (1 + T.lift * vg);
      const d0 = S1[o + 1] / 255,
        t0 = S1[o + 2] / 127.5,
        c0 = S2[o + 2] / 255;
      const a0 = S0[o],
        g = w * (d < 0.55 ? mix(T.green, T.mid, ss(0.1, 0.55, d)) : mix(T.mid, 0, ss(0.55, 0.85, d)));
      if (g > 0.5) {
        const h = H[k] || TYPES[a0].h;
        S0[o] = A;
        S0[o + 1] = a0;
        S0[o + 2] = q8(1 - g);
        S1[o] = q8(Math.min(3.9, Math.max(0.3, h / TYPES[A].h)) / 4);
      } else if (g > 0.03) {
        S0[o + 1] = A;
        S0[o + 2] = q8(g);
      }
      S1[o + 1] = q8(mix(d0, dry, w));
      S1[o + 2] = q8(mix(t0, tone, w) / 2);
      S2[o + 2] = q8(mix(c0, Math.min(c0, T.coast), w));
      const c = F.cut(x, z);
      if (c > 0 && E.A) E.A[o] = E.A[o] * (1 - ss(0.2, 0.7, c));
    }
  for (const [a, o] of keep) hold(F, a, o, j0 * n * 4, j1 * n * 4);
  return st;
}
