import { clamp, ss, mix, rng, xp, noiseTile } from './util.js';
import { legCross, PART } from './body.js';
import { makeMech } from './mech.js';

export const FOOT = {
  lift: 0.014,
  liftK: 1.6,
  liftR: 0.8,
  liftStand: 1.0,
  liftAfter: 1.0,
  swingKeep: 0.006,
  tailKeep: 0.006,
  sink: 0.02,
  sinkMin: 0.85,
  collar: 0.014,
  collarMax: 0.02,
  reach: 0.08,
  hollow: 0.02,
  tau: 0.06,
  fall: 0.16,
  stand: 0.85,
  after: 0.35,
  warp: 0.014,
  toes: 0.02,
  pads: 0.012,
  bite: 0.018,
  slump: 0.12,
  ridge: 0.9,
  vary: 0.2,
  open: 0.011,
  mouth: 0.02,
  ease: 0.018,
  dk: 1.0,
  keyGap: 0.1,
  rim: 0.007,
  edge: 0.007,
  claws: 0.006,
  crumbs: 1.6,
  drag: 0.012,
  dragL: 0.11,
  churn: 0.004,
  dMax: 0.12,
  crumbMax: 260,
  rho: 120,
  coh: 30,
};

const H16 = (w) => ((w << 16) >> 16) * 5e-5;
const uc = (w) => ((w >>> 16) & 255) * (1 / 255),
  ul = (w) => (w >>> 24) * (1 / 255);
const pack = (h, c, l) =>
  ((Math.round((h < -1.5 ? -1.5 : h > 1.5 ? 1.5 : h) * 20000) & 0xffff) |
    (Math.round((c < 0 ? 0 : c > 1 ? 1 : c) * 255) << 16) |
    (Math.round((l < 0 ? 0 : l > 1 ? 1 : l) * 255) << 24)) >>>
  0;

const fexp = (x) => {
  if (x > 12) return 0;
  let y = 1 + x / 64;
  y *= y;
  y *= y;
  y *= y;
  y *= y;
  y *= y;
  y *= y;
  return 1 / y;
};
const hyp = (a, b) => Math.sqrt(a * a + b * b);
const TAU = Math.PI * 2;

function section(A, f, t, fx, fz) {
  const c = legCross(A, f, t),
    p = A.footAt(f, t),
    M = A.at(t),
    g = A.G(p[0], p[2]),
    o = [0, 0, 0];
  const U = [],
    V = [];
  let lo = 1e9;
  for (const v of f.lv || []) {
    const q = v * A.st;
    xp(M, A.dom[v], A.D[q], A.D[q + 1], A.D[q + 2], o);
    lo = Math.min(lo, o[1]);
    if (o[1] < g + 0.03 && o[1] > g - 0.03) {
      const dx = o[0] - c[0],
        dz = o[2] - c[1];
      U.push(dx * fx + dz * fz);
      V.push(-dx * fz + dz * fx);
    }
  }
  const d = Math.max(p[3], Math.min(g - lo, p[3] + 0.02));
  if (U.length < 8) return { x: c[0], z: c[1], a: 0.026, b: 0.021, d };
  U.sort((m, n) => m - n);
  V.sort((m, n) => m - n);
  const q = (L, k) => L[Math.floor(k * (L.length - 1))];
  const u0 = q(U, 0.05),
    u1 = q(U, 0.95),
    v0 = q(V, 0.05),
    v1 = q(V, 0.95),
    mu = (u0 + u1) / 2,
    mv = (v0 + v1) / 2;
  return {
    x: c[0] + mu * fx - mv * fz,
    z: c[1] + mu * fz + mv * fx,
    a: clamp((u1 - u0) / 2, 0.018, 0.034),
    b: clamp((v1 - v0) / 2, 0.015, 0.032),
    d,
  };
}

function phases(A, full) {
  const D = A.dive;
  if (!D) return { crouch: 1e9, impact: 1e9, leave: 1e9 };
  if (!full) return { crouch: D.launch - 1, impact: D.t, leave: Math.max(D.leave, D.clear + 0.5) };
  const hAt = (t) => {
    const e = A.ev(t),
      c = e.com || e.root;
    return c ? c[1] - A.G(c[0], c[2]) : 0;
  };
  const hs = [];
  for (let t = Math.max(A.t0, D.t - 6); t < D.t - 1.5; t += 0.2) hs.push(hAt(t));
  hs.sort((m, n) => m - n);
  const ref = hs[hs.length >> 1] || 0.25;
  let t = D.launch;
  while (t > D.t - 3 && hAt(t) > ref * 0.9) t -= 0.05;
  while (t > D.t - 3.5 && hAt(t) < ref * 0.93) t -= 0.05;
  let a = clamp(t, D.launch - 2.5, D.launch - 0.2);
  const cr = A.cue?.(/crouch/i).find((c) => c.t0 < D.t && c.t0 > D.t - 3);
  if (cr) a = Math.min(a, Math.max(cr.t0 + 0.2, D.t - 2.5));
  return { crouch: a, impact: D.t, leave: Math.max(D.leave, D.clear + 0.5) };
}

export const NSW = 16;

export function buildFooting(A, C, { seed = 1, makeCache, stances = [], params = {} }) {
  const K = { ...FOOT, ...params },
    T0 = performance.now(),
    dive = A.dive,
    cs = C.cell,
    nx = C.nx,
    nz = C.nz,
    NC = nx * nz;
  const PH = makeMech(seed, { norm: 34, alpha: 0.12 }, stances),
    R = rng(seed * 977 + 5),
    Ph = phases(A, K.lift > 0 || K.sink > 0 || K.collar > 0 || K.hollow > 0);
  const N1 = noiseTile(seed * 13 + 1),
    N2 = noiseTile(seed * 13 + 2);
  const Z = C.zone?.r > 0 ? C.zone : dive ? { x: dive.x, z: dive.z, r: 0.7 } : { x: 0, z: 0, r: 0 };
  const outZ = (x, z) => (Z.r > 0 ? ss(Z.r * 0.8, Z.r * 1.05, Math.hypot(x - Z.x, z - Z.z)) : 1);
  const E = A.edit || { t0: 0, t1: A.duration };
  const inGrid = (x, z, m = 0.2) => x > C.x0 + m && z > C.z0 + m && x < C.x0 + nx * cs - m && z < C.z0 + nz * cs - m;
  const hostSwell = (x, z) => {
    let h = 0;
    for (const s of (C.swells || []).slice(0, 9)) {
      const r = clamp(Math.hypot(x - s[0], z - s[1]) / s[2], 0, 1),
        q = 1 - r * r;
      h = Math.max(h, s[3] * q * q);
    }
    return h;
  };
  const list = [],
    held = K.lift > 0 || K.sink > 0 || K.collar > 0 || K.hollow > 0;
  for (const s of A.steps) {
    if (
      !s.f ||
      !s.tracked ||
      s.t1 < Math.max(A.t0 + 0.2, E.t0 - 1) ||
      s.t0 > Math.min(A.duration, E.t1 + 0.5) ||
      s.t1 - s.t0 < 0.06 ||
      s.d > 0.12 ||
      s.d < 0.005 ||
      !inGrid(s.x, s.z)
    )
      continue;
    const tm = clamp(s.t0 + Math.min(0.4, (s.t1 - s.t0) / 2), A.t0, A.duration);
    const e = held ? A.ev(tm) : {},
      fw = e.fwd || [s.face[0], 0, s.face[1]],
      fl = Math.hypot(fw[0], fw[2]) || 1,
      fx = fw[0] / fl,
      fz = fw[2] / fl;
    const S = held ? section(A, s.f, tm, fx, fz) : { x: s.x, z: s.z, a: 0.026, b: 0.021, d: s.d };
    if (!isFinite(S.x + S.z + S.d)) continue;
    const st = PH.press(s);
    let sw = 0;
    if (s.next && K.lift > 0)
      for (let t = s.t1; t < Math.min(s.next.t0, s.t1 + 1.5); t += 1 / 30) sw = Math.max(sw, -A.footAt(s.f, t)[3]);
    list.push({
      s,
      tm,
      fx,
      fz,
      ...S,
      st,
      sw,
      held: ss(0.6, 1.4, s.t1 - s.t0),
      post: s.t0 > Ph.impact - 0.1,
      rec: s.t0 > Ph.impact - 0.1 && s.t0 < Ph.leave - 0.2,
    });
  }
  const swells = [];
  if (K.lift > 0) {
    const low = A.samples(0.08, (p) => p === PART.tail || p === PART.body || p === PART.chest);
    const clearAt = (t) => {
      const M = A.at(t),
        o = [0, 0, 0];
      let m = 9;
      for (const q of low) {
        xp(M, q.b, q.p[0], q.p[1], q.p[2], o);
        const c = o[1] - A.G(o[0], o[2]);
        if (c < m) m = c;
      }
      return m;
    };
    const cand = list.filter(
      (q) => !q.rec && q.s.t0 < (q.post ? 1e9 : Ph.impact) && outZ(q.x, q.z) > 0.5 && q.s.t1 > E.t0 - 0.5,
    );
    let gap = 0.45,
      groups = [];
    for (let it = 0; it < 8; it++) {
      groups = [];
      for (const q of cand) {
        let g = groups.find(
          (g) => g.post === q.post && Math.hypot(g.x / g.m.length - q.x, g.z / g.m.length - q.z) < gap,
        );
        if (!g) groups.push((g = { x: 0, z: 0, m: [], post: q.post }));
        g.x += q.x;
        g.z += q.z;
        g.m.push(q);
      }
      if (groups.length <= NSW) break;
      gap *= 1.2;
    }
    for (const g of groups.slice(0, NSW)) {
      const x = g.x / g.m.length,
        z = g.z / g.m.length,
        avg = (f) => g.m.reduce((a, q) => a + f(q), 0) / g.m.length;
      const hs = hostSwell(x, z),
        short = avg((q) => q.st.sink - q.d) - hs * 0.5;
      const held = avg((q) => q.held),
        sws = g.m
          .filter((q) => (q.sw > 0.005 && q.s.t1 < Ph.crouch) || (q.post && q.sw > 0.005))
          .map((q) => q.sw)
          .sort((a, b) => a - b);
      let a = clamp(short * K.liftK, K.lift * 0.75, K.lift) * mix(1, K.liftStand, held) * (g.post ? K.liftAfter : 1);
      if (sws.length) a = Math.min(a, Math.max(0, sws[sws.length >> 1] - hs - K.swingKeep));
      const cls = g.m
          .filter((_, i) => i % 2 === 0)
          .slice(0, 5)
          .map((q) => clearAt(q.tm))
          .sort((m, n) => m - n),
        cl = cls[cls.length >> 1];
      a = Math.min(a, Math.max(0, cl - hs - K.tailKeep));
      if (a > 0.002) swells.push([x, z, Math.max(K.liftR, gap * 1.5), a]);
    }
  }
  const tm1 = performance.now();
  const F = new Float32Array(NC);
  for (let ti = 0; ti < C.tnx * C.tnz; ti++) {
    const s = C.seek(ti, 1e4);
    if (!s) continue;
    const i0 = (ti % C.tnx) * 32,
      j0 = ((ti / C.tnx) | 0) * 32,
      o0 = s[1] * 1024;
    for (let o = 0; o < 1024; o++) {
      const w = C.data[o0 + o];
      if (w) F[(j0 + (o >> 5)) * nx + i0 + (o & 31)] = H16(w);
    }
  }
  const DL = new Float32Array(NC),
    WT = new Float32Array(NC),
    REF = new Float32Array(NC);
  const CR = new Float32Array(NC),
    CT = new Float32Array(NC),
    OP = new Int32Array(NC),
    CH = new Float32Array(NC),
    CHO = new Int32Array(NC);
  const cell = (x, z) =>
    clamp(Math.floor((z - C.z0) / cs), 0, nz - 1) * nx + clamp(Math.floor((x - C.x0) / cs), 0, nx - 1);
  const Bf = new Float32Array(NC),
    holes = [];
  const live = [];
  for (let ti = 0; ti < C.tnx * C.tnz; ti++)
    if (
      C.tileOff[ti + 1] !== C.tileOff[ti] &&
      !(
        Z.r > 0 &&
        hyp(C.x0 + ((ti % C.tnx) * 32 + 16) * cs - Z.x, C.z0 + (((ti / C.tnx) | 0) * 32 + 16) * cs - Z.z) <
          Z.r * 0.8 - 24 * cs
      )
    )
      live.push(ti);
  for (const ti of live) blurTile(F, Bf, nx, nz, (ti % C.tnx) * 32, ((ti / C.tnx) | 0) * 32);
  {
    const r = Math.round(0.06 / cs),
      cand = [];
    for (const ti of live) {
      const i0 = (ti % C.tnx) * 32,
        j0 = ((ti / C.tnx) | 0) * 32;
      for (let j = Math.max(12, j0); j < Math.min(nz - r, j0 + 32); j += 2)
        for (let i = Math.max(12, i0); i < Math.min(nx - r, i0 + 32); i += 2) {
          const k = j * nx + i,
            v = Bf[k];
          if (v > -0.015) continue;
          if (v > Bf[k - 2] || v > Bf[k + 2] || v > Bf[k - 2 * nx] || v > Bf[k + 2 * nx]) continue;
          const x = C.x0 + (i + 0.5) * cs,
            z = C.z0 + (j + 0.5) * cs;
          if (outZ(x, z) < 0.5) continue;
          cand.push([v, x, z, k]);
        }
    }
    cand.sort((a, b) => a[0] - b[0] || a[3] - b[3]);
    for (const [v, x, z] of cand)
      if (!holes.some((h) => Math.abs(h.x - x) < 0.1 && Math.hypot(h.x - x, h.z - z) < 0.09))
        holes.push({ x, z, d: -v });
  }
  const Hc = (4 * K.coh) / (K.rho * 9.81);
  let nCr = 0;
  const crK = Math.min(1, K.crumbMax / Math.max(1, holes.length * K.crumbs * 1.1));
  for (const h of holes) {
    let best = null,
      bd = 0.16;
    for (const s of A.steps) {
      const d = Math.hypot(s.x - h.x, s.z - h.z);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    h.s = best;
    h.stray = !best && A.steps.some((q) => Math.hypot(q.x - h.x, q.z - h.z) < 0.6);
    let dir = best?.dir;
    if (!dir) {
      let nb = null,
        nd = 0.6;
      for (const o of holes) {
        if (o === h) continue;
        const d = Math.hypot(o.x - h.x, o.z - h.z);
        if (d < nd) {
          nd = d;
          nb = o;
        }
      }
      const f0 = A.steps[0];
      dir = f0 ? f0.dir : [1, 0];
      if (nb) {
        let ex = (nb.x - h.x) / nd,
          ez = (nb.z - h.z) / nd;
        if (ex * dir[0] + ez * dir[1] < 0) {
          ex = -ex;
          ez = -ez;
        }
        dir = [ex, ez];
      }
    }
    const ang = Math.atan2(dir[1], dir[0]) + R.g() * 0.12;
    h.fx = Math.cos(ang);
    h.fz = Math.sin(ang);
    const [deep, cnt] = extent(
      F,
      nx,
      nz,
      Math.floor((h.x - C.x0) / cs),
      Math.floor((h.z - C.z0) / cs),
      Math.round(0.1 / cs),
    );
    h.deep = deep;
    h.r = clamp(Math.sqrt(cnt / Math.PI) * cs, 0.025, 0.06);
  }
  const G0 = { C, F, DL, WT, REF, OP, N1, N2, K, Z, mark: new Uint8Array(C.tnx * C.tnz) };
  for (const h of holes) {
    const s = h.s,
      st = s ? PH.press(s) : { soft: R(), sink: 0.07 };
    const sp = s?.vOut ? Math.hypot(s.vOut[0], s.vOut[1], s.vOut[2]) : (s?.speed || 1.2) * 0.8,
      fast = ss(1.0, 3.5, sp);
    const launch = s?.launch && !s.front ? 1 : 0;
    const size = clamp(1 + R.g() * K.vary, 0.8, 1.2),
      dk = clamp(K.dk + R.g() * K.vary * 0.6 + 0.12 * launch, K.dk - 0.15, K.dk + 0.2);
    const elong = R.r(0.0, 0.25) + 0.1 * fast,
      skew = R.g() * 0.15;
    const p1 = R() * TAU,
      p2 = R() * TAU,
      p3 = R() * TAU,
      a1 = R.r(0.5, 1.2),
      a2 = R.r(0.5, 1.2);
    const toeK = R.r(0.4, 1.3) * (1.3 - 0.6 * st.soft),
      toeA = [-1.25, -0.42, 0.42, 1.25].map((a) => [a + R.g() * 0.1, R.r(0.6, 1.4)]);
    const pFail = clamp(h.deep / Hc, 0.2, 1.5) * (0.6 + 0.8 * st.soft),
      wedges = [];
    const nw = (R() < pFail ? 1 : 0) + (R() < pFail * 0.5 ? 1 : 0) + (R() < 0.5 ? 1 : 0);
    for (let i = 0; i < nw; i++)
      wedges.push([
        i === 0 && (fast > 0.3 || launch) ? (launch ? Math.PI : 0) + R.g() * 0.6 : R() * TAU,
        R.r(0.35, 0.7),
        R.r(0.6, 1.3) * (1 + 0.3 * launch),
      ]);
    const nb = holes.filter((o) => o !== h && Math.hypot(o.x - h.x, o.z - h.z) < 0.26);
    const dr = R(),
      dragK = !h.stray && K.drag > 0 && dr < 0.45 ? K.drag * R.r(0.6, 1.3) : 0,
      dragL = K.dragL * R.r(0.6, 1.4),
      dragS = R() < 0.65 ? -1 : 1,
      dragB = R.g() * 0.25;
    const E1 = h.r * 1.3 + 0.08 + K.open * 1.5,
      ox = R() * 20,
      oz = R() * 20;
    const PADS = [
      [0.55, 0.27, 0.3],
      [0.55, -0.27, 0.3],
      [0.02, 0.6, 0.28],
      [0.02, -0.6, 0.28],
      [-0.5, 0, 0.4],
    ].map(([pu, pv, pr]) => [pu + R.g() * 0.05, pv + R.g() * 0.05, pr * R.r(0.9, 1.1), R.r(0.6, 1.2)]);
    const padK = K.pads * (1.25 - 0.6 * st.soft) * R.r(0.6, 1.2),
      clawK = R() < 0.35 + 0.5 * fast + launch ? K.claws * R.r(0.6, 1.3) : 0,
      clawL = R.r(0.025, 0.05) * (1 + fast * 0.6);
    const edgeA = R() * TAU,
      Rm = h.r + K.open;
    if (!h.stray)
      h.mark = [
        h.x,
        h.z,
        Math.atan2(h.fz, h.fx),
        Rm,
        s ? s.t0 : -100,
        h.deep,
        R(),
        clamp(padK / Math.max(K.pads, 1e-4), 0, 1.5),
      ];
    const NA = 64,
      TO = new Float32Array(NA + 1),
      TF = new Float32Array(NA + 1);
    for (let q = 0; q < NA; q++) {
      const th = (q / NA) * TAU - Math.PI;
      let o = (size - 1) * h.r * 1.2 + elong * h.r * Math.cos(2 * th) * 0.6 + skew * h.r * Math.sin(th);
      o +=
        K.warp * (0.6 * a1 * Math.sin(2 * th + p1) + 0.5 * a2 * Math.sin(3 * th + p2) + 0.15 * Math.sin(5 * th + p3));
      if (Math.abs(th) < 2)
        for (const [ta, tk] of toeA) o += K.toes * toeK * tk * (Math.exp(-(((th - ta) / 0.3) ** 2)) - 0.35);
      let fill = 0;
      for (const [wa, ww, wm] of wedges) {
        let da = th - wa;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        const m = Math.exp(-((da / ww) ** 2)) * wm;
        o += K.bite * m;
        fill = Math.max(fill, m);
      }
      o = clamp(o - K.bite * 0.15, -0.3 * h.r, 0.025);
      if (o > 0) {
        const ca = Math.cos(th),
          sa = Math.sin(th),
          wx = ca * h.fx - sa * h.fz,
          wz = ca * h.fz + sa * h.fx;
        for (const b of nb) {
          const ex = b.x - h.x,
            ez = b.z - h.z,
            l = Math.hypot(ex, ez) || 1,
            room = Math.max(0, l * 0.5 - h.r - 0.025);
          o = mix(o, Math.min(o, room * 0.7), ss(0.3, 0.8, (ex * wx + ez * wz) / l));
        }
      }
      TO[q] = o;
      TF[q] = Math.min(1, fill);
    }
    TO[NA] = TO[0];
    TF[NA] = TF[0];
    const nbs = nb.map((q) => [q.x, q.z, Math.hypot(q.x - h.x, q.z - h.z) * 0.5]);
    const i0 = Math.max(1, Math.floor((h.x - E1 - C.x0) / cs)),
      i1 = Math.min(nx - 2, Math.floor((h.x + E1 - C.x0) / cs)),
      j0 = Math.max(1, Math.floor((h.z - E1 - C.z0) / cs)),
      j1 = Math.min(nz - 2, Math.floor((h.z + E1 - C.z0) / cs));
    reshape(G0, {
      hx: h.x,
      hz: h.z,
      hr: h.r,
      fx: h.fx,
      fz: h.fz,
      deep: h.deep,
      stray: !!h.stray,
      c0: cell(h.x, h.z),
      i0,
      i1,
      j0,
      j1,
      E1,
      ox,
      oz,
      TO,
      TF,
      NA,
      nbs: Float64Array.from(nbs.flat()),
      PADS: Float64Array.from(PADS.flat()),
      dk,
      padK,
      clawK,
      clawL,
      edgeA,
      size,
      soft: st.soft,
    });
    if (dragK > 0) {
      const c0 = cell(h.x, h.z),
        fx = h.fx * dragS,
        fz = h.fz * dragS,
        L = h.r * 0.5 + K.open + dragL + 0.03,
        mx = h.x + fx * L * 0.5,
        mz = h.z + fz * L * 0.5,
        E = L * 0.5 + h.r;
      for (
        let j = Math.max(1, Math.floor((mz - E - C.z0) / cs));
        j <= Math.min(nz - 2, Math.floor((mz + E - C.z0) / cs));
        j++
      )
        for (
          let i = Math.max(1, Math.floor((mx - E - C.x0) / cs));
          i <= Math.min(nx - 2, Math.floor((mx + E - C.x0) / cs));
          i++
        ) {
          const x = C.x0 + (i + 0.5) * cs,
            z = C.z0 + (j + 0.5) * cs,
            ex = x - h.x,
            ez = z - h.z,
            du = ex * fx + ez * fz - h.r * 0.5 - K.open,
            q = du / dragL;
          if (q <= 0 || q >= 1) continue;
          const dv = -ex * fz + ez * fx - dragB * du * q,
            hw = h.r * (0.65 - 0.3 * q) * (0.75 + 0.5 * N1(x + ox, z + oz, 13)),
            e = Math.abs(dv) / hw;
          if (e >= 1.3) continue;
          const k = j * nx + i,
            cur = F[k] + DL[k];
          const gd =
            -dragK *
            Math.pow(1 - q, 0.9) *
            (1 - ss(0.35, 1.3, e)) *
            (0.78 + 0.22 * Math.cos((dv / hw) * 7 + ox)) *
            outZ(x, z);
          if (gd < cur - 5e-4) {
            DL[k] = gd - F[k];
            OP[k] = c0 + 1;
            REF[k] = F[k];
            WT[k] = Math.max(WT[k], 1e-3);
            G0.mark[(j >> 5) * C.tnx + (i >> 5)] = 1;
          }
        }
    }
    if (!h.stray && K.churn > 0) {
      const c0 = cell(h.x, h.z),
        R0 = h.r + K.open,
        E = R0 * 1.6 + 0.16;
      for (
        let j = Math.max(1, Math.floor((h.z - E - C.z0) / cs));
        j <= Math.min(nz - 2, Math.floor((h.z + E - C.z0) / cs));
        j++
      )
        for (
          let i = Math.max(1, Math.floor((h.x - E - C.x0) / cs));
          i <= Math.min(nx - 2, Math.floor((h.x + E - C.x0) / cs));
          i++
        ) {
          const x = C.x0 + (i + 0.5) * cs,
            z = C.z0 + (j + 0.5) * cs,
            ex = x - h.x,
            ez = z - h.z,
            u = (ex * h.fx + ez * h.fz) / 1.6,
            v = -ex * h.fz + ez * h.fx;
          const d = hyp(u, v) - R0 * 0.9 + (N1(x, z, 8) - 0.5) * 0.06;
          if (d <= -0.01 || d >= 0.1) continue;
          const k = j * nx + i;
          if (F[k] + DL[k] < -0.006) continue;
          const m = ss(-0.01, 0.015, d) * (1 - ss(0.02, 0.1, d)) * outZ(x, z);
          const n = (N2(x, z, 38) - 0.5) * 2.6 + (N1(x + 3, z + 7, 20) - 0.5) * 1.4;
          const q = K.churn * m * clamp(n, -0.6, 1.2);
          if (Math.abs(q) > Math.abs(CH[k])) {
            CH[k] = q;
            CHO[k] = c0 + 1;
          }
        }
    }
    const nc = h.stray ? 0 : Math.min(4, Math.round(K.crumbs * crK * R.r(0.3, 1.5) * (0.7 + 0.8 * fast + launch)));
    const tOff = s ? s.t1 + 0.05 : -100;
    for (let i = 0; i < nc; i++) {
      const a = Math.atan2(h.fz, h.fx) + (launch || R() < 0.25 ? Math.PI : 0) + R.g() * 0.6,
        v = clamp(sp * R.r(0.3, 0.7), 0.3, 1.4),
        el = R.r(0.6, 1.1);
      const tf = (2 * v * Math.sin(el)) / 9.81,
        rr = h.r + 0.03 + K.open + Math.min(0.1, v * Math.cos(el) * tf);
      const cx = h.x + Math.cos(a) * rr,
        cz = h.z + Math.sin(a) * rr;
      if (!inGrid(cx, cz, 0.05) || outZ(cx, cz) < 1 || F[cell(cx, cz)] < -0.01) continue;
      const r = R.r(0.009, 0.018),
        hh = Math.min(0.01, r * R.r(0.4, 0.6)),
        ph = R() * 6;
      nCr++;
      for (let j = Math.floor((cz - r * 1.3 - C.z0) / cs); j <= (cz + r * 1.3 - C.z0) / cs; j++)
        for (let q = Math.floor((cx - r * 1.3 - C.x0) / cs); q <= (cx + r * 1.3 - C.x0) / cs; q++) {
          const dx = C.x0 + (q + 0.5) * cs - cx,
            dz = C.z0 + (j + 0.5) * cs - cz,
            e = Math.hypot(dx, dz) / r / (1 + 0.2 * Math.sin(3 * Math.atan2(dz, dx) + ph));
          if (e >= 1) continue;
          const k = j * nx + q,
            val = hh * (1 - e * e) ** 1.2;
          if (val > CR[k]) {
            CR[k] = val;
            CT[k] = tOff + tf;
            G0.mark[(j >> 5) * C.tnx + (q >> 5)] = 1;
          }
        }
    }
  }
  for (let k = 0; k < NC; k++)
    if (CH[k] !== 0) {
      const cur = F[k] + DL[k];
      if (cur < -0.006) continue;
      DL[k] += CH[k];
      if (!OP[k]) OP[k] = CHO[k];
      REF[k] = F[k];
      WT[k] = Math.max(WT[k], 1e-3);
      G0.mark[(((k / nx) | 0) >> 5) * C.tnx + ((k % nx) >> 5)] = 1;
    }
  {
    const T = DL.slice();
    for (let ti = 0; ti < C.tnx * C.tnz; ti++)
      if (G0.mark[ti]) ease(T, DL, WT, nx, nz, (ti % C.tnx) * 32, ((ti / C.tnx) | 0) * 32);
  }
  const tm2 = performance.now();
  const byTile = new Map();
  let vol = 0,
    nC = 0;
  for (const q of list) {
    const s = q.s;
    let t0 = s.t0,
      t1 = s.t1,
      share = mix(1, K.stand, q.held);
    if (!q.post) {
      if (t0 >= Ph.crouch - 0.1) continue;
      t1 = Math.min(t1, Ph.crouch);
    } else if (q.rec) {
      share *= K.after;
      if (outZ(q.x, q.z) <= 0 && C.offset(q.x, q.z, q.tm) < -0.06) continue;
    }
    if (t1 - t0 < 0.06 || share <= 0.02 || (K.collar <= 0 && K.hollow <= 0 && K.sink <= 0)) continue;
    if (C.offset(q.x, q.z, q.tm) < -0.08) continue;
    const { fx, fz } = q,
      sp = s.vIn ? Math.hypot(s.vIn[0], s.vIn[1], s.vIn[2]) : 1,
      fast = ss(0.5, 2.5, sp);
    const Vd = Math.PI * q.a * q.b * Math.min(q.st.sink, 0.11) * PH.alpha(fast);
    vol += Vd;
    nC++;
    const H0 = Math.min(K.collarMax, K.collar * clamp(Math.sqrt(Vd / 1.2e-5), 0.75, 1.3) * R.r(0.85, 1.15)) * share;
    const short = q.st.sink - q.d - hostSwell(q.x, q.z) * 0.5;
    q.sink =
      K.sink *
      clamp(short / Math.max(K.sink, 1e-3), K.sinkMin, 1) *
      R.r(0.85, 1.1) *
      share *
      (q.post ? 0.4 + 0.6 * outZ(q.x, q.z) : 1);
    q.sink = Math.min(q.sink, K.sink);
    q.on = t0 - 0.04;
    q.off = t1;
    const W0 = K.reach * R.r(0.85, 1.15) * (0.85 + 0.3 * q.st.soft);
    let bx = -fx,
      bz = -fz,
      bl = 0.05;
    for (let i = 1; i < 20; i++) {
      const p = A.footAt(s.f, t0 - i / 60),
        ex = p[0] - s.x,
        ez = p[2] - s.z,
        l = Math.hypot(ex, ez);
      if (l > 0.02) {
        bx = ex / l;
        bz = ez / l;
        bl = l;
      }
      if (p[3] < -0.01 || l > 0.12) break;
    }
    const hd = K.hollow * R.r(0.7, 1.3) * share * (1 - 0.25 * q.held),
      hl = clamp(bl, 0.045, 0.08) * R.r(0.9, 1.2),
      hw = R.r(0.036, 0.048);
    const hx = q.x + bx * (q.a + hl * 0.75),
      hz = q.z + bz * (q.a + hl * 0.75);
    const lobes = Array.from({ length: 4 }, () => [R() * TAU, R.r(0.5, 1.0), R.r(0.5, 1.3)]),
      ox = R() * 20,
      LB = new Float32Array(33);
    for (let n = 0; n < 32; n++) {
      const th = (n / 32) * TAU - Math.PI;
      let lb = 0.55;
      for (const [la, lw, lm] of lobes) {
        let da = th - la;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        lb = Math.max(lb, 0.45 + lm * 0.7 * Math.exp(-((da / lw) ** 2)));
      }
      LB[n] = lb;
    }
    const E2 = q.a + Math.max(W0 * 1.3, hl * 2) + 0.02;
    const op = { t0: t0 - 0.04, t1, end: t1 >= A.duration - 0.05 };
    if (K.collar <= 0 && K.hollow <= 0) continue;
    const tiles = collar(G0, {
      qx: q.x,
      qz: q.z,
      qa: q.a,
      qb: q.b,
      fx,
      fz,
      E2,
      ox,
      LB,
      W0,
      H0,
      hx,
      hz,
      bx,
      bz,
      hl,
      hw,
      hd,
    });
    for (const [ti, L] of tiles) {
      let B = byTile.get(ti);
      if (!B) byTile.set(ti, (B = []));
      B.push({ op, L: Float32Array.from(L) });
    }
  }
  const tm3 = performance.now();
  const NT = C.tnx * C.tnz,
    n0 = C.data.length / 1024,
    out = [new Uint32Array(1024)],
    tileOff = new Uint32Array(NT + 1),
    KT = [],
    KI = [],
    touched = new Set();
  const endOf = (o) => (o.end ? 1e9 : o.t1 + K.fall);
  const gainOf = (o, t) =>
    t <= o.t0 ? 0 : ((1 - Math.exp(-(t - o.t0) / K.tau)) / 0.86) * (o.end ? 1 : 1 - ss(0, 1, (t - o.t1) / K.fall));
  const mark = G0.mark;
  let spare = null;
  const Pr = new Float32Array(1024),
    memo = new Map(),
    D = new Float32Array(1024),
    Wt = new Float32Array(1024),
    Up = new Float32Array(1024),
    G = new Float32Array(1024);
  for (let ti = 0; ti < NT; ti++) {
    tileOff[ti] = KT.length;
    const a = C.tileOff[ti],
      b = C.tileOff[ti + 1],
      B = byTile.get(ti),
      i0 = (ti % C.tnx) * 32,
      j0 = ((ti / C.tnx) | 0) * 32;
    let any = false,
      hasC = false,
      hasO = false;
    const ct = new Set();
    if (mark[ti])
      for (let o = 0; o < 1024; o++) {
        const k = (j0 + (o >> 5)) * nx + i0 + (o & 31);
        if (Math.abs(DL[k]) > 5e-4) {
          any = true;
          if (OP[k] > 0) hasO = true;
        } else DL[k] = 0;
        if (CR[k] > 0) {
          any = hasC = true;
          if (CT[k] > -50) ct.add(Math.round(CT[k] * 5) / 5);
        }
      }
    if (!any && !B) {
      for (let k = a; k < b; k++) {
        KT.push(C.keyT[k]);
        KI.push(C.keyI[k]);
      }
      continue;
    }
    touched.add(ti);
    const H = [];
    for (let k = a; k < b; k++) H.push(C.keyT[k]);
    const X = [];
    if (a === b) X.push(-10);
    for (const t of ct) X.push(t - 0.12, t + 0.1);
    if (ct.size > 1 && Math.max(...ct) - Math.min(...ct) < 0.7) {
      const c = [...ct].sort((p, q) => p - q);
      X.length -= 2 * ct.size;
      X.push(c[0] - 0.12, c[c.length - 1] + 0.1);
    }
    const seen = new Set();
    let lastP = -1;
    if (hasO) {
      for (let o = 0; o < 1024; o++) {
        const c0 = OP[(j0 + (o >> 5)) * nx + i0 + (o & 31)] - 1;
        if (c0 < 0 || seen.has(c0)) continue;
        seen.add(c0);
        const tj = (((c0 / nx) | 0) >> 5) * C.tnx + ((c0 % nx) >> 5);
        if (tj === ti) continue;
        let lt = -1e9;
        const e1 = C.tileOff[tj + 1] - 1;
        for (let q = C.tileOff[tj]; q <= e1; q++) if (C.keyT[q] - lt > K.keyGap || q === e1) X.push((lt = C.keyT[q]));
      }
    }
    const Gd = any
      ? list.filter(
          (q) =>
            q.x > C.x0 + i0 * cs - 0.12 &&
            q.x < C.x0 + (i0 + 32) * cs + 0.12 &&
            q.z > C.z0 + j0 * cs - 0.12 &&
            q.z < C.z0 + (j0 + 32) * cs + 0.12,
        )
      : [];
    for (const q of Gd) {
      if (
        !H.some((t) => t > q.s.t0 - 1 && t < q.s.t1 + 0.3) &&
        !(H.length && H[0] < q.s.t1 && C.offset(q.x, q.z, q.s.t0 - 0.3) < -0.01)
      )
        continue;
      if (B && B.some((b) => b.op.t1 === q.s.t1)) {
        X.push(q.s.t0 - 0.25);
        continue;
      }
      X.push(q.s.t0 - 0.25, q.s.t0 - 0.05);
      if (q.s.t1 < A.duration - 0.05) {
        if (held) X.push(q.s.t1);
        X.push(q.s.t1 + 0.2);
      }
    }
    if (B)
      for (const { op } of B) {
        X.push(op.t0, op.t0 + 2 * K.tau);
        if (!op.end) X.push(op.t1, op.t1 + K.fall);
      }
    X.sort((p, q) => p - q);
    const T = H.slice();
    let hi = 0,
      lx = -1e9;
    for (const t of X) {
      while (hi < H.length && H[hi] < t) hi++;
      if (t - lx < (held ? 0.07 : 0.1) || (hi < H.length && H[hi] - t < 0.04) || (hi > 0 && t - H[hi - 1] < 0.04))
        continue;
      T.push(t);
      lx = t;
    }
    T.sort((p, q) => p - q);
    let prev = null,
      prevI = -1,
      lastKey = -1,
      lastSig = '';
    for (let qi = 0; qi < T.length; qi++) {
      const t = T[qi];
      const s = a < b ? C.seek(ti, t) : [n0, n0, 0];
      let live = false;
      if (B) {
        D.fill(0);
        Wt.fill(0);
        Up.fill(0);
        for (const { op, L } of B) {
          if (t <= op.t0 || t >= endOf(op)) continue;
          const g = Math.min(1, gainOf(op, t));
          if (g <= 0) continue;
          live = true;
          acc(L, g, D, Wt, Up);
        }
      }
      let gd = false,
        sig = '';
      const gq = (q) =>
        ss(q.s.t0 - 0.25, q.s.t0 - 0.05, t) * (q.s.t1 >= A.duration - 0.05 ? 1 : 1 - ss(q.s.t1, q.s.t1 + 0.2, t));
      for (let n = 0; n < Gd.length; n++) {
        const g = gq(Gd[n]);
        if (g > 0) {
          gd = true;
          sig += n + ':' + Math.round(g * 8) + ',';
        }
      }
      for (const c of ct) if (t >= c - 0.11) sig += 'c';
      const prog = (c0) => {
        let v = memo.get(c0);
        if (v === undefined) {
          v = clamp(
            C.offset(C.x0 + ((c0 % nx) + 0.5) * cs, C.z0 + (((c0 / nx) | 0) + 0.5) * cs, t) / Math.min(F[c0], -0.01),
            0,
            1,
          );
          memo.set(c0, v);
        }
        return v;
      };
      let P0 = 0;
      for (const c0 of seen) P0 += prog(c0);
      if (!live && sig === lastSig && Math.abs(P0 - lastP) < 0.03 && s[0] === s[1] && lastKey === s[0]) {
        memo.clear();
        KT.push(t);
        KI.push(prevI);
        continue;
      }
      lastSig = sig;
      if (gd) {
        G.fill(0);
        for (const q of Gd) {
          const g = gq(q);
          if (g > 0) guard(G, g, (q.x - C.x0) / cs - i0 - 0.5, (q.z - C.z0) / cs - j0 - 0.5, cs);
        }
      }
      lastP = P0;
      lastKey = !live && s[0] === s[1] ? s[0] : -1;
      let S = spare || new Uint32Array(1024);
      spare = null;
      let PR = null;
      if (hasO) {
        PR = Pr;
        let lc = -2,
          lv = 0;
        for (let o = 0; o < 1024; o++) {
          const c0 = OP[(j0 + (o >> 5)) * nx + i0 + (o & 31)] - 1;
          if (c0 < 0) {
            Pr[o] = -1;
            continue;
          }
          if (c0 !== lc) {
            lc = c0;
            lv = prog(c0);
          }
          Pr[o] = lv;
        }
      }
      memo.clear();
      bakeTile(
        S,
        C.data,
        s[0] * 1024,
        s[1] * 1024,
        s[2],
        s[0] >= n0,
        i0,
        j0,
        nx,
        t,
        DL,
        REF,
        hasC ? CR : null,
        CT,
        live ? Up : null,
        Wt,
        D,
        gd ? G : null,
        PR,
      );
      let same = !!prev;
      if (same)
        for (let o = 0; o < 1024; o++)
          if (prev[o] !== S[o]) {
            same = false;
            break;
          }
      if (same) {
        spare = S;
        if (KT.length - tileOff[ti] >= 2 && KI[KI.length - 2] === prevI) KT[KT.length - 1] = t;
        else {
          KT.push(t);
          KI.push(prevI);
        }
        continue;
      }
      prevI = n0 + out.length;
      out.push(S);
      prev = S;
      KT.push(t);
      KI.push(prevI);
    }
  }
  tileOff[NT] = KT.length;
  const data = new Uint32Array(C.data.length + out.length * 1024);
  data.set(C.data);
  out.forEach((s, i) => data.set(s, (n0 + i) * 1024));
  const c = makeCache({
    x0: C.x0,
    z0: C.z0,
    cell: cs,
    nx,
    nz,
    tnx: C.tnx,
    tnz: C.tnz,
    tileOff,
    keyT: Float32Array.from(KT.length ? KT : [0]),
    keyI: Uint32Array.from(KI.length ? KI : [0]),
    data,
  });
  const avg = (f) => (list.length ? +(list.reduce((s, q) => s + f(q), 0) / list.length).toFixed(4) : 0);
  const stats = {
    stances: list.length,
    contacts: nC,
    prints: holes.length,
    crumbs: nCr,
    kPa: +(avg((q) => q.st.sig) / 1000).toFixed(1),
    model: avg((q) => q.st.sink),
    sole: avg((q) => q.d),
    swing: +((L) => (L.length ? L[L.length >> 1] : 0))(
      list
        .map((q) => q.sw)
        .filter((v) => v > 0.005 && v < 0.2)
        .sort((a, b) => a - b),
    ).toFixed(4),
    sink: +((L) => (L.length ? L.reduce((a, b) => a + b, 0) / L.length : 0))(
      list.filter((q) => q.sink > 0 && !q.rec).map((q) => q.sink),
    ).toFixed(4),
    lift: swells.length ? +(swells.reduce((a, s) => a + s[3], 0) / swells.length).toFixed(4) : 0,
    swells: swells.length,
    spoilCm3: +((vol / Math.max(1, nC)) * 1e6).toFixed(1),
    snaps: out.length,
    crouch: +Ph.crouch.toFixed(2),
    leave: +Ph.leave.toFixed(2),
    ms: Math.round(performance.now() - T0),
    ph: [tm1 - T0, tm2 - tm1, tm3 - tm2].map(Math.round),
  };
  const prints = holes.filter((h) => h.mark).map((h) => h.mark);
  return { cache: c, swells, stats, touched, zero: n0, list, K, prints };
}

function blurTile(F, Bf, nx, nz, i0, j0) {
  for (let j = Math.max(4, j0); j < Math.min(nz - 4, j0 + 32); j += 2)
    for (let i = Math.max(4, i0); i < Math.min(nx - 4, i0 + 32); i += 2) {
      const k = j * nx + i;
      let a = 0;
      for (let y = -4 * nx; y <= 4 * nx; y += 2 * nx) {
        const m = k + y;
        a += F[m - 4] + F[m - 2] + F[m] + F[m + 2] + F[m + 4];
      }
      Bf[k] = a * 0.04;
    }
}
function extent(F, nx, nz, ci, cj, E0) {
  let cnt = 0,
    deep = 0;
  for (let j = -E0; j <= E0; j++) {
    const r = clamp(cj + j, 0, nz - 1) * nx;
    for (let i = -E0; i <= E0; i++) {
      const v = -F[r + clamp(ci + i, 0, nx - 1)];
      if (v > deep) deep = v;
    }
  }
  for (let j = -E0; j <= E0; j++) {
    const r = clamp(cj + j, 0, nz - 1) * nx;
    for (let i = -E0; i <= E0; i++) if (i * i + j * j < E0 * E0 && -F[r + clamp(ci + i, 0, nx - 1)] > deep * 0.4) cnt++;
  }
  return [deep, cnt];
}
function ease(T, DL, WT, nx, nz, i0, j0) {
  for (let j = Math.max(1, j0); j < Math.min(nz - 1, j0 + 32); j++)
    for (let i = Math.max(1, i0); i < Math.min(nx - 1, i0 + 32); i++) {
      const k = j * nx + i;
      if (WT[k] > 0) DL[k] = (4 * T[k] + T[k - 1] + T[k + 1] + T[k - nx] + T[k + nx]) * 0.125;
    }
}

function reshape(G, P) {
  const { C, F, DL, WT, REF, OP, N1, N2, K, Z, mark } = G,
    {
      hx,
      hz,
      hr,
      fx,
      fz,
      deep,
      stray,
      c0,
      i0,
      i1,
      j0,
      j1,
      E1,
      ox,
      oz,
      TO,
      TF,
      NA,
      nbs,
      PADS,
      dk,
      padK,
      clawK,
      clawL,
      edgeA,
      size,
      soft,
    } = P;
  const cs = C.cell,
    nx = C.nx,
    nz = C.nz,
    x0 = C.x0,
    z0 = C.z0,
    nn = nbs.length,
    mid = new Float64Array(nn / 3 + 1);
  const md = K.mouth * clamp(deep / 0.07, 0.7, 1.2) * size,
    dTop = Math.max(0, K.dMax),
    ecx = Math.cos(edgeA),
    ecy = Math.sin(edgeA);
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const k = j * nx + i,
        x = x0 + (i + 0.5) * cs,
        z = z0 + (j + 0.5) * cs,
        ex = x - hx,
        ez = z - hz,
        dist = hyp(ex, ez) || 1e-5;
      if (dist > E1) continue;
      const w = (1 - ss(E1 - 0.06, E1, dist)) * (Z.r > 0 ? ss(Z.r * 0.8, Z.r * 1.05, hyp(x - Z.x, z - Z.z)) : 1);
      if (w <= WT[k]) continue;
      const u = ex * fx + ez * fz,
        v = -ex * fz + ez * fx,
        fa = ((Math.atan2(v, u) + Math.PI) / TAU) * NA,
        ia = Math.min(NA - 1, fa | 0),
        fr = fa - ia;
      const o = TO[ia] + (TO[ia + 1] - TO[ia]) * fr + K.warp * 0.5 * (N1(x + ox, z + oz, 11) - 0.5) * 2,
        fill = TF[ia] + (TF[ia + 1] - TF[ia]) * fr;
      const sh = (o * ss(0, hr * 0.8, dist) * w * (1 - ss(hr + 0.025, hr + 0.08, dist))) / cs / dist;
      let h2 = F[k];
      if (sh !== 0) {
        const sx = clamp(i - ex * sh, 0, nx - 1.001),
          sz = clamp(j - ez * sh, 0, nz - 1.001),
          ii = sx | 0,
          jj = sz | 0,
          a = sx - ii,
          b = sz - jj,
          m = jj * nx + ii;
        h2 = (F[m] * (1 - a) + F[m + 1] * a) * (1 - b) + (F[m + nx] * (1 - a) + F[m + nx + 1] * a) * b;
      }
      let room = 1;
      for (let n = 0; n < nn; n += 3) {
        const m = 1 - Math.abs(hyp(x - nbs[n], z - nbs[n + 1]) - dist) / nbs[n + 2];
        mid[n / 3] = m;
        if (m > 0.3) room = Math.min(room, 1 - ss(0.45, 0.85, m));
      }
      if (h2 < 0) {
        let g = dk;
        const rn = dist / hr,
          nz2 = N2(x + oz, z + ox, 18);
        if (fill > 0.02) g *= 1 - K.slump * fill * ss(0.0, 0.8, rn) * (1 - ss(0.9, 2.0, rn)) * (0.8 + 0.4 * nz2);
        for (let n = 0; n < nn / 3; n++) {
          const m = mid[n];
          if (m > 0) g *= 1 - K.ridge * m * m * (3 - 2 * m) * ss(0.25, 0.7, rn);
        }
        const d = -h2;
        let pd = 0;
        if (padK > 0 && rn < 1.3 && !stray) {
          let m = 0;
          const pu = u / hr,
            pv = v / hr;
          for (let n = 0; n < 20; n += 4) {
            const a = pu - PADS[n],
              b = pv - PADS[n + 1],
              q = (a * a * 0.8 + b * b) / (PADS[n + 2] * PADS[n + 2]);
            if (q < 4) m = Math.max(m, PADS[n + 3] * fexp(q * 1.4));
          }
          pd = padK * (m - 0.45) * (1 - ss(0.8, 1.3, rn)) * ss(0.3, 0.7, d / deep);
        }
        h2 = -Math.min(
          Math.max(d, dTop),
          Math.max(0, d * mix(1, g, w) + (pd + (nz2 - 0.5) * 0.012) * w * ss(0.003, 0.02, d)),
        );
      }
      if (K.open > 0 && !stray) {
        const ca = u / dist,
          along = ca * ca;
        const e =
          dist -
          (hr * (1 + 0.2 * along) + o * 0.7 + (N1(x + oz, z + ox, 9) - 0.5) * 0.012) -
          K.open * size * (0.8 + 0.4 * along) * (0.85 + 0.3 * soft);
        if (e < 0.09) {
          const nz3 = N2(x + ox, z + oz, 14),
            fwd = ca > 0 ? ca : 0;
          const be = (e - 0.008) / 0.02;
          let bits = 0;
          if (be > -2.6 && be < 2.6) {
            const brk = clamp(0.45 + 0.5 * (ca * ecx + (v / dist) * ecy) + 0.35 * fwd + (nz3 - 0.5) * 1.2, 0, 1);
            bits = (N2(x + oz, z - ox, 45) - 0.5) * 2.4 * K.edge * brk * fexp(be * be);
          }
          let bowl = -md * (1 - ss(-K.open * 1.6, K.ease, e)) * (0.8 + 0.4 * nz3) * w * room;
          if (clawK > 0 && u > 0 && e > -0.01 && e < clawL) {
            let g = 0;
            const sp = hr * (1 + (0.3 * Math.max(e, 0)) / clawL);
            for (let n = 0; n < 4; n++) {
              const cv = n < 2 ? 0.27 : 0.6,
                dv = (v - (n & 1 ? cv : -cv) * sp) / 0.007;
              if (dv > -3 && dv < 3) g = Math.max(g, fexp(dv * dv) * (n < 2 ? 1 : 0.6));
            }
            bowl = Math.min(bowl, -clawK * g * (1 - ss(0, clawL, e)) * w * room);
          }
          const re = (e - K.ease - 0.006) / 0.021,
            rim =
              K.rim *
              size *
              fexp(re * re) *
              clamp(-0.25 + 1.7 * nz3 + 0.45 * fwd + 0.3 * (ca * ecx + (v / dist) * ecy), 0, 1.4) *
              room;
          let add = bowl < -0.001 ? Math.min(h2, bowl) : Math.max(h2, h2 + rim * w);
          add += bits * w * room * (bits < 0 ? 0.5 : 1);
          if (Math.abs(add - h2) > 5e-4) {
            h2 = add;
            OP[k] = c0 + 1;
          } else OP[k] = 0;
        } else OP[k] = 0;
      }
      DL[k] = h2 - F[k];
      WT[k] = w;
      REF[k] = F[k];
      mark[(j >> 5) * C.tnx + (i >> 5)] = 1;
    }
}

function collar(G, P) {
  const { C, N1, N2 } = G,
    { qx, qz, qa, qb, fx, fz, E2, ox, LB, W0, H0, hx, hz, bx, bz, hl, hw, hd } = P,
    cs = C.cell,
    tiles = new Map();
  const j1 = Math.min(C.nz - 1, (qz + E2 - C.z0) / cs),
    i1 = Math.min(C.nx - 1, (qx + E2 - C.x0) / cs);
  let lt = -1,
    L = null;
  for (let j = Math.max(0, Math.floor((qz - E2 - C.z0) / cs)); j <= j1; j++)
    for (let i = Math.max(0, Math.floor((qx - E2 - C.x0) / cs)); i <= i1; i++) {
      const x = C.x0 + (i + 0.5) * cs,
        z = C.z0 + (j + 0.5) * cs,
        dx = x - qx,
        dz = z - qz,
        d2 = dx * dx + dz * dz;
      if (d2 > E2 * E2) continue;
      const dist = Math.sqrt(d2) || 1e-5;
      const u = dx * fx + dz * fz,
        v = -dx * fz + dz * fx,
        rr = hyp(u / qa, v / qb) || 1e-4,
        e = Math.max(0, dist - dist / rr);
      const gx = x - hx,
        gz = z - hz,
        hu = (gx * bx + gz * bz) / hl,
        hv = (-gx * bz + gz * bx) / (hw * (1 - 0.3 * clamp(hu, -1, 1))),
        h0 = hyp(hu, hv);
      if (e > 0.015 + W0 * 1.25 && h0 > 1.75) continue;
      const n1 = N1(x + ox, z, 16) - 0.5,
        n2 = N2(x, z + ox, 35) - 0.5;
      const W = W0 * (1 + 0.5 * n1),
        kk = clamp((e - 0.015) / W, 0, 1);
      let up = 0;
      if (kk < 1) {
        const lb = LB[(((Math.atan2(dz, dx) + Math.PI) / TAU) * 32) & 31];
        up = H0 * Math.pow(1 - kk * kk * (3 - 2 * kk), 1.2) * clamp(lb + 0.15 + n2 * 0.8, 0.5, 1.4);
      }
      const hr = h0 * (1 + 0.5 * n1) + n2 * 0.3,
        hk = 1 - ss(0.2, 1.15, hr);
      const core = 1 - ss(0.005, 0.035, e);
      up *= 1 - (1 - ss(0.5, 1.8, hr)) * (1 - core);
      const d = hd * hk * (1 - core);
      if (d < 0.0005 && up < 0.0005) continue;
      const ti = (j >> 5) * C.tnx + (i >> 5);
      if (ti !== lt) {
        lt = ti;
        L = tiles.get(ti);
        if (!L) tiles.set(ti, (L = []));
      }
      L.push((j & 31) * 32 + (i & 31), d, core, up);
    }
  return tiles;
}

function guard(G, g, ci, cj, cs) {
  const R = 0.12 / cs;
  for (let j = Math.max(0, Math.ceil(cj - R)); j <= Math.min(31, cj + R); j++)
    for (let i = Math.max(0, Math.ceil(ci - R)); i <= Math.min(31, ci + R); i++) {
      const a = i - ci,
        b = j - cj,
        r = Math.sqrt(a * a + b * b) * cs;
      if (r < 0.12) {
        const v = g * (1 - ss(0.05, 0.12, r)),
          o = j * 32 + i;
        if (v > G[o]) G[o] = v;
      }
    }
}
function acc(L, g, D, Wt, Up) {
  for (let e = 0; e < L.length; e += 4) {
    const o = L[e],
      d = L[e + 1] * g,
      w = L[e + 2] * g,
      u = L[e + 3] * g;
    if (d > D[o]) D[o] = d;
    if (w > Wt[o]) Wt[o] = w;
    if (u > Up[o]) Up[o] = u;
  }
}
function bakeTile(S, data, A0, B0, f, empty, i0, j0, nx, t, DL, REF, CR, CT, Up, Wt, D, G, PR) {
  const one = A0 === B0;
  for (let o = 0; o < 1024; o++) {
    const k = (j0 + (o >> 5)) * nx + i0 + (o & 31),
      u = empty ? 0 : data[A0 + o],
      w = one ? u : data[B0 + o];
    const dl = DL[k],
      cr = CR !== null && CR[k] > 0 && t >= CT[k] - 0.11,
      lv = Up !== null && (Up[o] > 0 || D[o] > 0 || Wt[o] > 0);
    const op = PR !== null && dl !== 0 ? PR[o] : -1;
    if (u === w && !cr && !lv && op <= 0 && (u === 0 || dl === 0)) {
      S[o] = u;
      continue;
    }
    let h = H16(u),
      c = uc(u),
      l = ul(u);
    if (u !== w) {
      h += (H16(w) - h) * f;
      c += (uc(w) - c) * f;
      l += (ul(w) - l) * f;
    }
    if (op >= 0) {
      const q = dl * op * (G !== null ? 1 - G[o] : 1);
      h += q;
      l = Math.max(l, Math.min(0.6, Math.abs(q) * 40));
      if (q < 0) c = Math.max(c, Math.min(0.4, -q * 20));
    } else if (dl !== 0) {
      const ref = REF[k],
        pr = ref > 0.004 || ref < -0.004 ? clamp(h / ref, 0, 1) : ss(0.0, 0.3, Math.max(c, l));
      h +=
        dl * pr * (G !== null && dl < 0 ? 1 - G[o] : 1) * ss(0.02, 0.2, Math.max(c, l) + Math.max(0, -h - 0.05) * 10);
    }
    if (cr) {
      const q = CR[k] * (1 - ss(0.005, 0.02, -h));
      h += q;
      l = Math.max(l, Math.min(1, q * 60));
    }
    if (lv) {
      if (Up[o] > 0 || Wt[o] > 0) {
        const base = mix(h, clamp(h, 0, 0.006), Wt[o]);
        h = base + Up[o] * (1 - 0.7 * ss(0.005, 0.03, base));
        l = Math.max(l, Math.min(0.7, Up[o] * 40));
      }
      if (D[o] > 0) {
        h -= D[o] * (1 - 0.7 * ss(0.01, 0.05, -h));
        c = Math.max(c, Math.min(0.5, D[o] * 20));
        l = Math.max(l, Math.min(0.4, D[o] * 15));
      }
    }
    S[o] = pack(h, c, l);
  }
}
