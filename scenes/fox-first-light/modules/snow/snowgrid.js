import * as E from './snowgriderr.js';
import { mul, lookAt, perspectiveRevInf } from '../../engine/math.js';

export const KNOBS = { k: 1, px: 1.7, edge: 3, pre: 1.3, shadow: 1, budget: 320000, span: 16, far: 16 };
export const BUILD = {
  w: 1.5,
  open: 1.1,
  print: 1.1,
  hole: 1.6,
  gOpen: 0.1,
  gPrint: 0.25,
  shift: -0.2,
  floor: 0,
  pre: 0.4,
  fine: 0.006,
  cast: 2,
  castEdge: 8,
  castPx: 3,
  castPxEdge: 10,
  castPrint: 0.3,
  castLens: 0.5,
  farK: 1,
};

const TRIS = 2048,
  MAXN = 480;

export function buildGrid({ hf, near, cache, impact, root = 64, views = [], shots = [], foot = null, opt = {} }) {
  const B = { ...BUILD, ...opt },
    t0 = performance.now(),
    T = {};
  let tl = t0;
  const lap = (s) => {
    const n = performance.now();
    T[s] = Math.round(n - tl);
    tl = n;
  };
  const H = E.sampler(hf, near);
  const lim = near.size / 2 - 4;
  const fine = (x, z, s) => {
    if (Math.abs(x + s / 2) > lim || Math.abs(z + s / 2) > lim) return false;
    if (!foot) return Math.abs(x + 2) < 16 && Math.abs(z + 2) < 16;
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 3; i++) {
        const px = x + (i * s) / 2,
          pz = z + (j * s) / 2;
        if (foot(px, H(px, pz), pz) < B.fine) return true;
      }
    return false;
  };
  const G = E.groundErrors(H, root, { w: B.w, fine });
  lap('ground');
  const open = E.openField(G, { gain: B.open, floor: B.floor, g: B.gOpen, shift: B.shift });
  lap('open');
  const castOpen = open;
  const I = impact?.position,
    zone = cache.zone?.r > 0 ? cache.zone : I ? { x: I[0], z: I[2], r: 0.7 } : null;
  const cuts = shots.length ? shots.map((s) => s.t0) : [-Infinity];
  const end = shots.length ? shots[shots.length - 1].t1 : Infinity;
  const P = cache.data && cache.tileOff ? E.printPlan(cache, cuts, { t1: end }) : null;
  let R = null,
    epochs = [],
    castFine = null;
  if (P) {
    R = E.printEpochs(P, { w: B.w, pre: B.pre, zone });
    lap('prints');
    const gains = new Float32Array(R.cn * R.cm).fill(1);
    if (zone)
      for (let j = 0; j < R.cm; j++)
        for (let i = 0; i < R.cn; i++) {
          const d = Math.hypot(R.x0 + (i + 0.5) * R.cell - zone.x, R.z0 + (j + 0.5) * R.cell - zone.z),
            t = Math.min(1, Math.max(0, (zone.r * 1.2 - d) / (zone.r * 0.4)));
          gains[j * R.cn + i] = 1 + (B.hole - 1) * t;
        }
    const base = E.openUnder(open, R);
    epochs = R.epochs.map((e) => ({
      t: e.t,
      F: E.fineField(open, R, e.E, { gain: B.print, gains, g: B.gPrint, shift: B.shift, base }),
    }));
    const M = new Float32Array(R.cn * R.cm * E.NL);
    for (let c = 0; c < R.cn * R.cm; c++) {
      const dp = R.deep[c];
      if (dp <= 0.05) continue;
      const k = (dp - 0.05) / dp;
      for (const e of R.epochs)
        for (let i = c * E.NL; i < (c + 1) * E.NL; i++) {
          const v = e.E[i] * k;
          if (v > M[i]) M[i] = v;
        }
    }
    castFine = E.fineField(castOpen, R, M, { gain: B.castPrint, floor: 0, g: B.gPrint, shift: B.shift });
    lap('fields');
  }
  let source = 0;
  const last = epochs[epochs.length - 1];
  for (let j = 0; j < G.C; j++)
    for (let i = 0; i < G.C; i++) {
      const x = -root + (i + 0.5) * G.cell,
        z = -root + (j + 0.5) * G.cell,
        F = last && inside(last.F, x, z) ? last.F : open;
      const l = Math.max(-2, Math.min(8, Math.floor(E.fieldAt(F, x, z, E.A0))));
      source += 2 * (G.cell / E.sp(l)) ** 2;
    }
  const range = E.bounds(G, hf, near);
  lap('bounds');
  const box = [
    cache.x0 - 0.3,
    cache.z0 - 0.3,
    cache.x0 + cache.nx * cache.cell + 0.3,
    cache.z0 + cache.nz * cache.cell + 0.3,
  ];
  G.P = null;
  return {
    B,
    G,
    range,
    box,
    open,
    castOpen,
    castFine,
    epochs,
    R,
    root,
    source: Math.round(source),
    T,
    ms: performance.now() - t0,
    depth: R ? -R.depth : 0,
    rise: R ? R.rise : 0,
  };
}
const inside = (F, x, z) => x > F.x0 && z > F.z0 && x < F.x1 && z < F.z1;

export function atlas(S, old) {
  const list = [S.open, ...S.epochs.map((e) => e.F), ...(S.castFine ? [S.castFine] : [])];
  const W = Math.max(old.n, ...list.map((F) => F.n * 2));
  let H = old.m;
  for (const F of list) {
    F.row = H;
    H += F.m;
  }
  const D = new Float32Array(W * H * 2);
  for (let j = 0; j < old.m; j++) D.set(old.data.subarray(j * old.n * 2, (j + 1) * old.n * 2), j * W * 2);
  for (const F of list)
    for (let j = 0; j < F.m; j++)
      for (let i = 0; i < F.n; i++) {
        const s = (j * F.n + i) * E.NA,
          o = ((F.row + j) * W + i * 2) * 2,
          q = (k) => E.qz(F.V[s + k]);
        D[o] = q(0) * 4096 + q(1);
        D[o + 1] = q(2) * 4096 + q(3);
        D[o + 2] = q(3) * 4096 + q(4);
        D[o + 3] = q(5) * 4096 + q(6);
      }
  return {
    n: W,
    m: H,
    data: D,
    old: [old.n, old.m],
    open: S.open,
    fine: S.epochs[0]?.F || null,
    farK: S.B.farK,
    A0: E.A0,
    DA: E.DA,
    NA: E.NA,
    Q0: E.Q0,
    QS: E.QS,
  };
}

export function epochAt(S, t) {
  let e = S.epochs[0];
  for (const q of S.epochs) if (q.t <= t + 1e-4) e = q;
  return e ? e.F : null;
}

const softAt = (L, d) => Math.min(L[2], (L[1] * Math.abs(d - L[0])) / Math.max(d, 0.1));

const farAt = (V, ld) => (ld > V.far ? (ld - V.far) * V.farK : 0);
export function levelOf(V, x, y, z, cam) {
  const d = Math.max(Math.hypot(x - cam[0], y - cam[1], z - cam[2]), 0.05),
    ld = Math.log2(d);
  let a = ld + V.A + farAt(V, ld);
  if (V.lens) a += Math.log2(1 + softAt(V.lens, d));
  const u = E.fieldAt(V.fine && inside(V.fine, x, z) ? V.fine : V.open, x, z, Math.max(a, V.A0));
  return Math.max(V.finest, ld + V.cap, Math.min(u, ld + V.top));
}

export function select(lod, S, cam, V, out, max = 4096) {
  const F = V.fine,
    O = V.open,
    L = V.lens,
    root = S.root,
    top = Math.round(Math.log2(root / 0.5)),
    bx = S.box;
  const dn = S.depth + 0.1,
    up = S.rise + 0.12,
    low = V.finest,
    cast = V.cast ? 0.3 : 0;
  let n = 0;
  const below = (x0, z0, s, l, y0, y1, depth) => {
    const dx = Math.max(x0 - cam[0], 0, cam[0] - x0 - s),
      dz = Math.max(z0 - cam[2], 0, cam[2] - z0 - s),
      dy = Math.max(y0 - 0.1 - cam[1], 0, cam[1] - y1 - 0.1);
    const d = Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz), 0.05),
      ld = Math.log2(d);
    if (ld + V.cap >= l) return false;
    if (ld + V.top < l) return true;
    let a = ld + V.A + farAt(V, ld);
    if (L) {
      const fx = Math.max(Math.abs(cam[0] - x0), Math.abs(cam[0] - x0 - s)),
        fz = Math.max(Math.abs(cam[2] - z0), Math.abs(cam[2] - z0 - s)),
        fy = Math.max(Math.abs(cam[1] - y0), Math.abs(cam[1] - y1)) + 0.1;
      const df = Math.hypot(fx, fy, fz);
      if (L[0] < d || L[0] > df) a += Math.log2(1 + Math.min(softAt(L, d), softAt(L, df)));
    }
    if (a < V.A0) a = V.A0;
    let u;
    if (F && x0 >= F.x0 && z0 >= F.z0 && x0 + s <= F.x1 && z0 + s <= F.z1) u = E.minLevel(F, x0, z0, s, a);
    else {
      u = E.minLevel(O, x0, z0, s, a);
      if (F && x0 < F.x1 && z0 < F.z1 && x0 + s > F.x0 && z0 + s > F.z0) u = Math.min(u, E.minLevel(F, x0, z0, s, a));
    }
    if (u >= l) return false;
    if (depth > 0 && u > l - 1.5 && s > 0.25) {
      const h = s / 2;
      return (
        below(x0, z0, h, l, y0, y1, depth - 1) ||
        below(x0 + h, z0, h, l, y0, y1, depth - 1) ||
        below(x0, z0 + h, h, l, y0, y1, depth - 1) ||
        below(x0 + h, z0 + h, h, l, y0, y1, depth - 1)
      );
    }
    return true;
  };
  const node = (x0, z0, s, l) => {
    const r = S.range(x0, z0, s),
      y0 = r[0],
      y1 = r[1],
      inb = x0 < bx[2] && z0 < bx[3] && x0 + s > bx[0] && z0 + s > bx[1],
      e = 0.04 + s * 0.02;
    if (
      !lod.boxVisible(
        x0 - 0.02,
        y0 - e - cast - (inb ? dn : 0),
        z0 - 0.02,
        x0 + s + 0.02,
        y1 + e + (inb ? up : 0.06),
        z0 + s + 0.02,
      )
    )
      return;
    if (l > low && below(x0, z0, s, l, y0, y1, 2)) {
      const h = s / 2;
      node(x0, z0, h, l - 1);
      node(x0 + h, z0, h, l - 1);
      node(x0, z0 + h, h, l - 1);
      node(x0 + h, z0 + h, h, l - 1);
      return;
    }
    if (n < max) {
      const o = n * 16;
      out[o] = x0;
      out[o + 1] = z0;
      out[o + 2] = s;
      out[o + 3] = l;
      out[o + 4] = V.A;
      out[o + 5] = V.cap;
      out[o + 6] = F ? (F.row ?? 0) : -1;
      out[o + 7] = V.finest;
      out[o + 8] = O.row ?? 0;
      out[o + 9] = V.pre;
      out[o + 10] = 2 + Math.min(60, Math.max(0, V.far));
      out[o + 11] = V.A0;
      out[o + 12] = L ? L[0] : 0;
      out[o + 13] = L ? L[1] : 0;
      out[o + 14] = L ? L[2] : 0;
      out[o + 15] = V.top;
    }
    n++;
  };
  for (let j = -1; j < 1; j++) for (let i = -1; i < 1; i++) node(i * root, j * root, root, top);
  return n;
}

export function camView(S, K, t, tau, ppu, lens = null) {
  const full = !(tau > 0),
    edge = full ? 1.5 : K.edge * Math.sqrt(Math.max(0.25, tau / K.px));
  return {
    open: S.open,
    fine: epochAt(S, t),
    A: Math.log2((full ? 0.2 : tau) / ppu),
    A0: -40,
    cap: Math.log2(Math.max(edge, 0.5) / ppu) + 6,
    top: full || !(K.span > 0) ? 60 : Math.log2((K.span * Math.sqrt(Math.max(1, tau / K.px))) / ppu) + 6,
    finest: -2,
    pre: K.pre,
    lens: full ? null : lens,
    far: full || !(K.far > 0) ? 60 : Math.log2(K.far),
    farK: S.B.farK,
  };
}

export function castView(S, K, texel, thr, ppu) {
  const B = S.B,
    k = Math.max(0.01, thr) * Math.max(0.05, K.shadow);
  const q = ppu > 2000 ? 2000 * Math.pow(ppu / 2000, B.castLens) : ppu;
  return {
    open: S.castOpen,
    fine: S.castFine,
    A: Math.log2((k * B.castPx) / q),
    A0: Math.log2(texel * k * B.cast),
    cap: Math.log2(B.castPxEdge / q) + 6,
    top: 60,
    finest: Math.max(0, Math.floor(Math.log2(texel * B.castEdge) + 6)),
    pre: K.pre,
    lens: null,
    far: 60,
    farK: 0,
    cast: true,
  };
}

export function selectFit(lod, S, cam, V, out, max) {
  let n = select(lod, S, cam, V, out, max);
  for (let i = 0; n > max && i < 16; i++) {
    const st = 0.25 + Math.log2(n / max);
    V.A += st;
    V.cap += st;
    V.A0 += st;
    V.top += st;
    n = select(lod, S, cam, V, out, max);
  }
  return Math.min(n, max);
}

export function fitShot(lod, S, K, shot, tau, height, budget, out, aspect = 16 / 9) {
  const max = budget / TRIS;
  const vs = shot.views.map((v) => {
    const fov = (v.cam.fovY * Math.PI) / 180;
    return {
      t: v.t,
      eye: v.cam.position,
      ppu: height / (2 * Math.tan(fov / 2)),
      m: mul(perspectiveRevInf(fov, aspect, 0.05), lookAt(v.cam.position, v.cam.target, v.cam.up || [0, 1, 0])),
    };
  });
  const worst = (k) => {
    let w = 0;
    for (const v of vs) {
      lod.setFrustum(v.m);
      w = Math.max(w, select(lod, S, v.eye, camView(S, K, v.t, tau * k, v.ppu), out, 0));
      if (w > max * 3) break;
    }
    return w;
  };
  if (worst(1) <= max) return 1;
  let lo = 1,
    hi = 1.5;
  for (let i = 0; i < 8 && worst(hi) > max; i++) {
    lo = hi;
    hi *= 1.5;
  }
  for (let i = 0; i < 4; i++) {
    const m = Math.sqrt(lo * hi);
    if (worst(m) > max) lo = m;
    else hi = m;
  }
  return hi;
}
