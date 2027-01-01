//
//
import {
  V as vert3,
  tint,
  desat,
  K,
  C,
  S,
  L,
  PI,
  TAU,
  sat,
  sstep,
  hash,
  hash2,
  noise2,
  fbm,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  dot,
  lerp,
  lerp3,
  clamp,
  shade,
  mixc,
  rng,
  latheAt,
  rod,
  xfAlongY,
  decal,
} from './loads-kit.js';

//
export const FIR = {
  bark: [0.33, 0.25, 0.2],
  bark2: [0.4, 0.36, 0.32],
  furrow: [0.22, 0.13, 0.09],
  inner: [0.424, 0.281, 0.199],
  wood: [0.532, 0.427, 0.337],
  wood2: [0.427, 0.337, 0.269],
  heart: [0.774, 0.519, 0.354],
  heart2: [0.639, 0.399, 0.264],
  sap: [0.95, 0.8, 0.56],
  depth: 0.06,
  pitch: 0.17,
  flare: 0.16,
  lobes: 5,
  seg: 1,
  uv: [0.8, 0.8],
};
export const CEDAR = {
  bark: [0.46, 0.27, 0.18],
  bark2: [0.5, 0.38, 0.31],
  furrow: [0.3, 0.16, 0.1],
  inner: [0.475, 0.295, 0.212],
  wood: [0.567, 0.44, 0.357],
  wood2: [0.471, 0.359, 0.291],
  heart: [0.599, 0.351, 0.254],
  heart2: [0.47, 0.268, 0.2],
  sap: [0.93, 0.8, 0.6],
  depth: 0.035,
  pitch: 0.11,
  flare: 0.26,
  lobes: 7,
  seg: 2.2,
  uv: [0.6, 1.3],
};
export const PINE = {
  bark: [0.62, 0.38, 0.2],
  bark2: [0.56, 0.38, 0.25],
  furrow: [0.3, 0.18, 0.11],
  inner: [0.505, 0.333, 0.213],
  wood: [0.631, 0.526, 0.406],
  wood2: [0.534, 0.436, 0.339],
  heart: [0.842, 0.632, 0.392],
  heart2: [0.756, 0.516, 0.306],
  sap: [0.97, 0.86, 0.62],
  depth: 0.05,
  pitch: 0.24,
  flare: 0.08,
  lobes: 4,
  seg: 0.55,
  uv: [1.1, 0.65],
};
export const SPRUCE = {
  bark: [0.4, 0.38, 0.36],
  bark2: [0.5, 0.49, 0.47],
  furrow: [0.26, 0.23, 0.21],
  inner: [0.427, 0.337, 0.277],
  wood: [0.605, 0.552, 0.477],
  wood2: [0.508, 0.463, 0.41],
  heart: [0.866, 0.746, 0.581],
  heart2: [0.782, 0.647, 0.482],
  sap: [0.96, 0.88, 0.72],
  depth: 0.03,
  pitch: 0.13,
  flare: 0.14,
  lobes: 6,
  seg: 0.5,
  uv: [1.4, 1.1],
};
export const LARCH = {
  bark: [0.44, 0.3, 0.22],
  bark2: [0.42, 0.37, 0.33],
  furrow: [0.3, 0.15, 0.1],
  inner: [0.495, 0.27, 0.195],
  wood: [0.568, 0.448, 0.343],
  wood2: [0.472, 0.367, 0.285],
  heart: [0.695, 0.44, 0.29],
  heart2: [0.563, 0.338, 0.226],
  sap: [0.94, 0.78, 0.52],
  depth: 0.055,
  pitch: 0.2,
  flare: 0.12,
  lobes: 5,
  seg: 0.8,
  uv: [0.9, 0.7],
};
export const SNAG = {
  bark: [0.52, 0.5, 0.47],
  bark2: [0.42, 0.39, 0.36],
  furrow: [0.32, 0.29, 0.26],
  inner: [0.401, 0.326, 0.273],
  wood: [0.607, 0.562, 0.502],
  wood2: [0.51, 0.472, 0.427],
  heart: [0.639, 0.564, 0.482],
  heart2: [0.532, 0.465, 0.405],
  sap: [0.74, 0.7, 0.64],
  depth: 0.04,
  pitch: 0.15,
  flare: 0.1,
  lobes: 5,
  seg: 1.4,
  uv: [0.7, 1.0],
  age: 0.6,
};

//
//
export const PEEL = [0.95, 0.855, 0.7],
  PEEL2 = [0.92, 0.82, 0.665],
  PEELW = 0.05;
const AGED = [0.82, 0.74, 0.63],
  SCUFF = [0.59, 0.47, 0.36];
/*                                                                           */
function peelCol(m, s, sd) {
  const c = mixc(PEEL2, PEEL, sat(noise2(m * 0.35 + sd, s * 8 + sd * 2) * 1.2));
  return mixc(c, AGED, sstep(0.6, 0.85, noise2(m * 0.4 + sd * 3, s * 2.2 + 7)) * 0.5);
}
//
const scarRaw = (s, u) => {
  const m = s.m + u * s.l,
    q = s.m * 7.1 + s.a * 3.3,
    r0 = s.r || 0.5;
  const uu = s.flip ? 1 - u : u,
    tip = s.tip ?? 0.18;
  const env = s.blunt
    ? sstep(0, 0.04, uu) * Math.pow(sat((1 - uu) / (tip * 1.6)), 0.7)
    : Math.pow(sat(Math.min(u, 1 - u) / tip), 0.7);
  const mid = (s.sk || 0) * (u - 0.5) * r0 + (noise2(m * 0.35 + q, 1.7) - 0.5) * s.w * 0.7;
  const side = (k) => {
    const lo = noise2(m * 0.8 + q, k * 5.1),
      hi = noise2(m * 3.2 + q, k * 9.3),
      tooth = hash2(Math.floor(m * 5), k + q);
    //
    const st = m * 1.3 + k * 3.7 + q,
      saw = (st - Math.floor(st)) * (hash(Math.floor(st) + k) > 0.5 ? 1 : 0);
    return s.w * env * (0.72 + 0.4 * (lo - 0.5) * 1.4 + 0.22 * (hi - 0.5) + 0.1 * (tooth - 0.5) + 0.22 * saw + 0.1);
  };
  return [mid, Math.max(0, side(1)), Math.max(0, side(2))];
};
//
const scarTab = (s) => {
  if (s.tab && s.tw === s.w) return s.tab;
  const n = Math.max(8, Math.ceil(s.l / 0.08)),
    T = new Float32Array((n + 1) * 3);
  for (let i = 0; i <= n; i++) T.set(scarRaw(s, i / n), i * 3);
  s.tab = T;
  s.tw = s.w;
  s.tn = n;
  return T;
};
const scarEdge = (s, u) => {
  const T = scarTab(s),
    x = sat(u) * s.tn,
    i = Math.min(s.tn - 1, x | 0),
    f = x - i,
    k = i * 3;
  return [T[k] + (T[k + 3] - T[k]) * f, T[k + 1] + (T[k + 4] - T[k + 1]) * f, T[k + 2] + (T[k + 5] - T[k + 2]) * f];
};
const scarAt = (scars, m, a, r0) => {
  let v = -1;
  for (let q = 0; q < scars.length; q++) {
    const s = scars[q];
    const u = (m - s.m) / s.l;
    if (u < 0 || u > 1) continue;
    const T = scarTab(s),
      k = Math.round(u * s.tn) * 3,
      da = wrapA(a - s.a) * r0 - T[k];
    const d = da > 0 ? T[k + 1] - da : T[k + 2] + da;
    if (d > v) v = d;
  }
  return v;
};
/*                                                                             */
export function fitRuns(out, len, r, a0, a1, cover) {
  for (const s of out) s.r = r;
  for (let it = 0; it < 4; it++) {
    let k = 0,
      N = 0;
    for (let i = 0; i < 36; i++)
      for (let j = 0; j < 16; j++) {
        N++;
        if (scarAt(out, ((i + 0.5) / 36) * len, lerp(a0, a1, (j + 0.5) / 16), r) > 0) k++;
      }
    const f = clamp(cover / Math.max(0.05, k / N), 0.7, 1.4);
    for (const s of out) s.w *= f;
  }
  return out;
}
/*                                                                             */
export function bands(seed, len, r, a0, a1, cover, one) {
  const R = rng(seed),
    arc = a1 - a0,
    out = [];
  const l0 = len * (0.8 + R() * 0.12),
    l1 = len * (0.55 + R() * 0.15),
    fl = R() < 0.5;
  out.push({
    m: fl ? len - l0 + 0.2 : -0.2,
    l: l0,
    a: a0 + arc * 0.3,
    w: 0.15,
    sk: (R() - 0.5) * 0.3,
    blunt: 1,
    flip: fl,
    tip: 0.2,
  });
  if (one) {
    Object.assign(out[0], { a: a0 + arc * 0.5, m: len * 0.18, l: len * 0.45, blunt: 0, tip: 0.35, sk: 0.35 });
    return fitRuns(out, len, r, a0, a1, cover);
  }
  out.push({
    m: fl ? len * 0.06 : len * 0.94 - l1,
    l: l1,
    a: a0 + arc * 0.74,
    w: 0.12,
    sk: (R() - 0.5) * 0.3,
    tip: 0.25,
  });
  return fitRuns(out, len, r, a0, a1, cover);
}
const cellW0 = (o, nA) => (TAU * o.r0) / nA;
const wrapA = (a) => {
  if (a >= -PI && a < PI) return a;
  a = (a + PI) % TAU;
  return (a < 0 ? a + TAU : a) - PI;
};

/* 
                                                                                                                                                                         
                                                     
 */
export function makeLog(o) {
  const R = rng(o.seed),
    sp = o.sp,
    len = Math.abs(o.xb - o.xa),
    dir = Math.sign(o.xb - o.xa),
    sd = o.seed * 1.37;
  const circ = (TAU * (o.r0 + o.r1)) / 2,
    nf = Math.round(circ / sp.pitch);
  const bend = o.bend || [0.05, 0.04],
    ph = R() * TAU;
  //
  const NT = 256,
    NA = 128,
    tabT = (f) => {
      const T = new Float64Array(NT + 2);
      for (let i = 0; i <= NT + 1; i++) T[i] = f(Math.min(1, i / NT));
      return T;
    };
  const tabA = (f) => {
    const T = new Float64Array(NA + 1);
    for (let i = 0; i <= NA; i++) T[i] = f((i / NA) * TAU);
    return T;
  };
  const atT = (T, t) => {
    const x = sat(t) * NT,
      i = x | 0;
    return T[i] + (T[i + 1] - T[i]) * (x - i);
  };
  const atA = (T, a) => {
    let x = (a / TAU) * NA;
    x -= Math.floor(x / NA) * NA;
    const i = Math.min(NA - 1, x | 0);
    return T[i] + (T[i + 1] - T[i]) * (x - i);
  };
  const cy = tabT(
      (t) => lerp(o.c0[0], o.c1[0], t) + bend[0] * Math.sin(t * PI) + bend[1] * Math.sin(t * TAU + ph) * 0.125,
    ),
    cz = tabT((t) => lerp(o.c0[1], o.c1[1], t) + bend[1] * Math.sin(t * PI));
  const ctr = (t) => [o.xa + dir * t * len, atT(cy, t), atT(cz, t)];
  const irr = o.irr || 0;
  const nomT = tabT(
    (t) =>
      lerp(o.r0, o.r1, t) *
      (1 + 0.04 * Math.sin(t * 5 + sd) + irr * (0.6 * Math.sin(t * 11 + sd) + (noise2(t * 7 + sd, 3.1) - 0.5) * 1.6)),
  );
  const nom = (t) => atT(nomT, t);
  const flT = tabT((t) => Math.exp((-t * len) / 0.9) * sp.flare * (o.flare ?? 1)),
    flA = tabA((a) => 0.55 + 0.75 * Math.pow(0.5 + 0.5 * Math.cos(a * sp.lobes + ph + 0.6 * Math.sin(a * 2)), 1.5));
  const ovA = tabA((a) => 1 + 0.025 * Math.cos(2 * a + ph) + 0.015 * Math.cos(3 * a + sd));
  //
  const scars = o.scars || [],
    knots = o.knots || [];
  const base = (t, a) => {
    let r = atT(nomT, t) * atA(ovA, a);
    const fl = atT(flT, t);
    if (fl > 0.002) r *= 1 + fl * atA(flA, a);
    if (irr) r *= 1 + irr * 1.4 * (noise2(t * len * 0.9 + Math.cos(a) * 1.2 + sd, Math.sin(a) * 1.2) - 0.5);
    for (let i = 0; i < knots.length; i++) {
      const k = knots[i],
        dm = ((t - k.t) * len) / (k.s * 2.2);
      if (dm > 3 || dm < -3) continue;
      const da = (wrapA(a - k.a) * r) / (k.s * 1.5),
        q = dm * dm + da * da;
      if (q < 9) r += k.h * Math.exp(-q);
    }
    return r;
  };
  const segL = new Float64Array(nf),
    segO = new Float64Array(nf);
  for (let id = 0; id < nf; id++) {
    segL[id] = (0.5 + hash(id + sd) * 0.9) * (sp.seg || 1);
    segO[id] = hash(id * 3.1 + sd) * 9;
  }
  //
  const bark = (t, a) => {
    const m = t * len,
      u = (a / TAU) * nf;
    const w =
      u +
      0.9 * Math.sin(m * 0.9 + sd + a * 3) * 0.6 +
      (noise2(m * 0.7 + sd, Math.cos(a) * 3 + Math.sin(a) * 3) - 0.5) * 1.6;
    const i = Math.floor(w),
      f = w - i,
      id = ((i % nf) + nf) % nf;
    const seg = m / segL[id] + segO[id],
      si = Math.floor(seg),
      sf = seg - si;
    const ridge = Math.pow(Math.sin(f * PI), 0.7);
    const brk = sstep(0, 0.07, sf) * sstep(1, 0.93, sf);
    const hgt = 0.65 + 0.35 * hash2(id + sd, si);
    return sstep(0.05, 0.7, ridge) * hgt * (0.3 + 0.7 * brk);
  };
  const scar = (t, a) => scarAt(scars, t * len, a, o.r0);
  const peeled = (t, a) => (o.bare ? (scarAt(o.isles || [], t * len, a, o.r0) > 0 ? -1 : 1) : o.peel ? 1 : -1);
  const P = (t, a, r) => {
    const c = ctr(t);
    return [c[0], c[1] + Math.cos(a) * r, c[2] + Math.sin(a) * r];
  };
  const tOf = (x) => sat(((x - o.xa) * dir) / len);
  return {
    o,
    sp,
    len,
    dir,
    sd,
    ctr,
    nom,
    base,
    bark,
    scar,
    scarEdge,
    peeled,
    P,
    tOf,
    R,
    at: (x) => {
      const t = tOf(x),
        c = ctr(t);
      return { y: c[1], z: c[2], r: nom(t) * (1 + sp.flare * (o.flare ?? 1) * 0.6 * Math.exp((-t * len) / 0.9)) };
    },
  };
}

const MUD = [0.4, 0.32, 0.25],
  MUDW = [0.56, 0.45, 0.34],
  SILVER = [0.9, 0.89, 0.86];
/* 
                                                                                                                  
                                                                                                               
                                                                        
 */
function ager(G) {
  const { o, sd } = G,
    tone = o.tone || [1, 1, 1],
    grey = o.grey || 0,
    dark = o.dark || 1,
    mud = o.mud || [],
    btone = o.btone || [1, 1, 1],
    bgrey = o.bgrey || 0;
  const mudAt = (m, a) => {
    let v = 0;
    for (const [m0, m1, ma, hw, k] of mud) {
      if (m < m0 - 0.6 || m > m1 + 0.6) continue;
      const da = Math.abs(wrapA(a - ma));
      if (da > hw * 1.6) continue;
      const st = noise2(m * 0.5 + sd, a * 7 + sd),
        env = sstep(m0 - 0.6, m0 + 0.7, m + (st - 0.5) * 1.2) * sstep(m1 + 0.6, m1 - 0.7, m + (st - 0.5) * 1.2);
      v = Math.max(v, 0.7 * k * env * sstep(hw * 1.3, hw * 0.4, da + (st - 0.5) * hw * 0.8) * (0.55 + 0.6 * st));
    }
    return sat(v);
  };
  return {
    wood(c, m, a) {
      let q = [c[0] * tone[0], c[1] * tone[1], c[2] * tone[2]];
      if (grey) q = mixc(q, SILVER, grey * (0.6 + 0.4 * noise2(m * 0.4 + sd, a * 1.5)));
      const d = mudAt(m, a);
      if (d > 0) q = mixc(q, MUDW, d);
      return shade(q, dark);
    },
    bark(c, m, a) {
      let q = [c[0] * btone[0], c[1] * btone[1], c[2] * btone[2]];
      if (bgrey) q = desat(q, 1 - bgrey);
      const d = mudAt(m, a);
      if (d > 0) q = mixc(q, MUD, d * 0.7);
      return shade(q, dark);
    },
  };
}

export function buildLog(g, G, D) {
  const { o, sp, len, dir, sd, ctr, nom, base, bark, scar, scarEdge, peeled, P } = G,
    lod = g.lod,
    R = rng(o.seed + 99);
  const nA = o.nA ? o.nA[lod] : L(g, 84, 40, 14),
    nL = o.nL ? o.nL[lod] : L(g, 56, 20, 8),
    age = ager(G);
  const depth = sp.depth * L(g, 1, 0.8, 0);
  //
  const notch = o.notch || { a: 0.5, off: 0.25, step: 0.16 };
  const nca = Math.cos(notch.a),
    nsa = Math.sin(notch.a);
  //
  //
  const r0 = nom(0);
  const inUnder = (dy, dz) => dy * nca + dz * nsa > notch.off * r0;
  const tilt = [(R() - 0.5) * 0.02, (R() - 0.5) * 0.02];
  const inset0 = () => notch.step;
  void inUnder;
  const inset1 = (dy, dz) => 0.03 + tilt[0] * dy + tilt[1] * dz;
  //
  const W = nA + 1,
    N = (nL + 1) * W;
  const pos = new Float32Array(N * 3),
    col = new Float32Array(N * 4),
    isW = new Uint8Array(N),
    tt = new Float32Array(nL + 1);
  for (let i = 0; i <= nL; i++) {
    const u = i / nL;
    tt[i] = lod < 2 ? u * 0.75 + 0.25 * u * u : u;
  } //
  const moss = o.moss ?? 0.3,
    sink = lod < 2 ? 0.02 : 0;
  const cellW = (TAU * o.r0) / nA;
  for (let i = 0; i <= nL; i++) {
    const cc = ctr(tt[i]);
    for (let j = 0; j <= nA; j++) {
      const t = tt[i],
        a = ((j % nA) / nA) * TAU,
        k = i * W + j,
        m = t * len;
      let r = base(t, a);
      const sc = lod < 2 && o.scars ? scar(t, a) : -1,
        h = depth && !o.bare && !o.peel ? bark(t, a) : 0.6;
      let c,
        ao = 1;
      if (o.bare || o.peel) {
        isW[k] = 1;
        r -= sink;
        c = peelCol(m, Math.abs(wrapA(a)) * o.r0 + 3, sd);
        if (o.isles && lod < 2) c = mixc(c, SCUFF, 0.25 * sstep(-0.06, 0, scarAt(o.isles, m, a, o.r0)));
      } else if (sc > -cellW) {
        r -= sp.depth * 0.8 + 0.03;
        c = shade(PEEL2, 0.92);
        ao = 0.95;
        isW[k] = 1;
      } else {
        r += (h - 0.75) * depth;
        const big = fbm(m * 0.35 + sd, Math.cos(a) * 1.3 + Math.sin(a) * 1.1 + 5);
        const top = shade(mixc(sp.bark, sp.bark2, sstep(0.35, 0.7, big)), o.lift || 1);
        c =
          lod === 2
            ? mixc(sp.furrow, top, o.lift ? 0.75 : 0.68)
            : mixc(sp.furrow, top, (o.lift ? 0.45 : 0.3) + (o.lift ? 0.55 : 0.7) * sstep(0.1, 0.75, h));
        const up = Math.cos(a);
        if (moss > 0) {
          const mm = sstep(0.55, 0.75, fbm(m * 0.5 + sd * 3, a * 1.5)) * sstep(0.2, 0.9, up) * moss;
          c = mixc(c, [0.38, 0.43, 0.2], mm * (0.4 + 0.6 * h));
        }
        if (o.lichen) {
          const ll = sstep(0.6, 0.72, noise2(m * 1.4 + sd, a * 3)) * o.lichen;
          c = mixc(c, [0.62, 0.64, 0.55], ll * h);
        }
        if (sc > -cellW * 2 && lod < 2) c = mixc(c, sp.inner, 0.45);
        ao = lod === 2 ? 0.85 : o.lift ? 0.75 + 0.25 * sstep(0, 0.8, h) : 0.6 + 0.4 * sstep(0, 0.8, h);
      }
      c = isW[k] ? age.wood(c, m, a) : age.bark(c, m, a);
      if (o.occ) ao *= o.occ(t, a);
      let px = cc[0],
        py = cc[1] + Math.cos(a) * r;
      const pz = cc[2] + Math.sin(a) * r;
      if (o.seat && py < o.seat) py = o.seat; //
      if (i === 0) px += dir * inset0();
      else if (i === nL) px -= dir * inset1(py - cc[1], pz - cc[2]);
      else if (m < notch.step + 0.3) px += dir * notch.step * (1 - m / (notch.step + 0.3));
      pos[k * 3] = px;
      pos[k * 3 + 1] = py;
      pos[k * 3 + 2] = pz;
      col[k * 4] = c[0];
      col[k * 4 + 1] = c[1];
      col[k * 4 + 2] = c[2];
      col[k * 4 + 3] = ao;
    }
  }
  //
  const hid = new Uint8Array(nA),
    HS = 4;
  if (o.hide && lod < 2) {
    for (let j = 0; j < nA; j++) hid[j] = o.hide(((j + 0.5) / nA) * TAU) ? 1 : 0;
    for (let j = 0; j <= nA; j++)
      if (hid[j % nA] || hid[(j + nA - 1) % nA])
        for (let i0 = 0; i0 < nL; i0 += HS) {
          const i1 = Math.min(nL, i0 + HS),
            k0 = (i0 * W + j) * 3,
            k1 = (i1 * W + j) * 3;
          for (let i = i0 + 1; i < i1; i++) {
            const f = (tt[i] - tt[i0]) / (tt[i1] - tt[i0]),
              k = (i * W + j) * 3;
            for (let q = 0; q < 3; q++) pos[k + q] = lerp(pos[k0 + q], pos[k1 + q], f);
          }
        }
  }
  //
  const nrm = new Float32Array(N * 3);
  const gp = (i, j) => (i * W + ((j + nA) % nA)) * 3;
  for (let i = 0; i <= nL; i++)
    for (let j = 0; j <= nA; j++) {
      const a0 = gp(Math.max(0, i - 1), j),
        a1 = gp(Math.min(nL, i + 1), j),
        b0 = gp(i, j - 1),
        b1 = gp(i, j + 1);
      const ux = pos[a1] - pos[a0],
        uy = pos[a1 + 1] - pos[a0 + 1],
        uz = pos[a1 + 2] - pos[a0 + 2],
        vx = pos[b1] - pos[b0],
        vy = pos[b1 + 1] - pos[b0 + 1],
        vz = pos[b1 + 2] - pos[b0 + 2];
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      const a = (j / nA) * TAU;
      if (ny * Math.cos(a) + nz * Math.sin(a) < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      const k = (i * W + j) * 3;
      nrm[k] = nx / l;
      nrm[k + 1] = ny / l;
      nrm[k + 2] = nz / l;
    }
  const circ = TAU * nom(0.5),
    bu = o.buv || sp.uv || [0.8, 1.0];
  const emit = (want, kind, wearV) => {
    S(g, kind, [1, 1, 1], wearV);
    const map = new Int32Array(N).fill(-1);
    const V = (k) => {
      if (map[k] >= 0) return map[k];
      const i = (k / W) | 0,
        j = k % W;
      g.col[0] = sat(col[k * 4]) * 255;
      g.col[1] = sat(col[k * 4 + 1]) * 255;
      g.col[2] = sat(col[k * 4 + 2]) * 255;
      g.col[3] = sat(col[k * 4 + 3]) * 255;
      return (map[k] = vert3(
        g,
        pos[k * 3],
        pos[k * 3 + 1],
        pos[k * 3 + 2],
        nrm[k * 3],
        nrm[k * 3 + 1],
        nrm[k * 3 + 2],
        tt[i] * len * (want ? 1 : bu[0]),
        (j / nA) * circ * (want ? 1 : bu[1]),
      ));
    };
    for (let i = 0; i < nL; i++)
      for (let j = 0; j < nA; j++) {
        let st = 1;
        if (hid[j]) {
          if (i % HS) continue;
          st = Math.min(HS, nL - i);
        }
        const k = i * W + j,
          k2 = k + W * st,
          w = isW[k] + isW[k + 1] + isW[k2] + isW[k2 + 1] >= 2 ? 1 : 0;
        if (w === want) g.quad(V(k), V(k + 1), V(k2 + 1), V(k2));
      }
  };
  emit(0, K.BARK, o.wear ?? 0.05);
  emit(1, K.WOOD, PEELW);
  //
  for (const s of o.scars || []) {
    const n = Math.max(4, Math.round(s.l / L(g, 0.18, 0.45, 1.1))),
      K5 = lod === 0 ? 6 : lod === 1 ? 4 : 3;
    const floor = (t, a) => base(t, a) - (lod < 2 ? sp.depth * 0.8 + 0.004 : -0.015);
    S(g, K.WOOD, PEEL, PEELW);
    let b = g.nv;
    const rows = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        m = s.m + u * s.l,
        t = clamp(m / len, (notch.step + 0.01) / len, 1 - 0.04 / len),
        [mid, wp, wn] = scarEdge(s, u);
      rows.push([t, mid, wp, wn]);
      for (let k = 0; k <= K5; k++) {
        const f = k / K5,
          off = mid + lerp(-wn, wp, f),
          a = s.a + off / o.r0,
          edge = Math.min(f, 1 - f) * 2;
        let c = peelCol(m, a * o.r0, sd);
        c = mixc(mixc(sp.inner, PEEL2, 0.8), c, lod === 2 ? 0.85 : 0.4 + 0.6 * sstep(0, 0.25, edge));
        tint(g, age.wood(c, m, a), (0.95 + 0.05 * sstep(0, 0.3, edge)) * (o.occ ? o.occ(t, a) : 1));
        const rr = floor(t, a) + (1 - sstep(0, 0.25, edge)) * (lod < 2 ? sp.depth * 0.35 : 0);
        const q = P(t, a, rr);
        if (o.seat && q[1] < o.seat) q[1] = o.seat;
        vert3(g, q[0], q[1], q[2], 0, Math.cos(a), Math.sin(a), m, off);
      }
    }
    for (let i = 0; i < n; i++)
      for (let k = 0; k < K5; k++) {
        const q = b + i * (K5 + 1) + k;
        g.quad(q, q + 1, q + K5 + 2, q + K5 + 1);
      }
    if (lod < 2) {
      //
      S(g, K.BARK, age.bark(shade(mixc(sp.bark, sp.inner, 0.4), o.lift || 1), -99, 0), 0.05);
      for (const sg of [-1, 1]) {
        b = g.nv;
        for (let i = 0; i <= n; i++) {
          const [t, mid, wp, wn] = rows[i],
            w = sg > 0 ? wp : wn,
            a = s.a + (mid + sg * w) / o.r0,
            a2 = a + (sg * (cellW0(o, nA) * 2.2)) / o.r0;
          const nn = [0, Math.cos(a), Math.sin(a)],
            lip = [-0, Math.cos(a - sg * 0.9), Math.sin(a - sg * 0.9)];
          g.ao(0.7);
          g.v(P(t, a, floor(t, a) + sp.depth * 0.3), lip, t * len, 0);
          g.ao(1);
          g.v(P(t, a + sg * 0.01, base(t, a) + 0.004), nn, t * len, 0.04);
          g.v(P(t, a2, base(t, a2) - sp.depth * 0.5), nn, t * len, 0.12);
        }
        for (let i = 0; i < n; i++) {
          const q = b + i * 3;
          g.quad(q, q + 1, q + 4, q + 3);
          g.quad(q + 1, q + 2, q + 5, q + 4);
        }
      }
      //
      if (lod === 0 && s.w > 0.08)
        for (let q = 0; q < 3; q++) {
          const i0 = Math.floor(n * (0.15 + R() * 0.5)),
            ln = 5 + Math.floor(R() * 7),
            f = (R() - 0.5) * 1.2,
            w = 0.01 + R() * 0.015;
          S(g, K.BARK, mixc(sp.inner, sp.bark, R() * 0.6), 0.05);
          for (let i = i0; i < Math.min(n, i0 + ln); i++) {
            const pt = (j, d) => {
              const [t, mid, wp, wn] = rows[j],
                a = s.a + (mid + f * (f > 0 ? wp : wn) + d) / o.r0;
              return P(t, a, floor(t, a) + 0.008);
            };
            const e0 = Math.sin(((i - i0) / ln) * PI),
              e1 = Math.sin(((i - i0 + 1) / ln) * PI);
            g.face(pt(i, -w * e0), pt(i + 1, -w * e1), pt(i + 1, w * e1), pt(i, w * e0), [
              0,
              Math.cos(s.a),
              Math.sin(s.a),
            ]);
          }
        }
    }
  }
  //
  for (const s of o.isles || []) {
    const n = Math.max(4, Math.round(s.l / L(g, 0.14, 0.32, 0.7))),
      K5 = lod === 0 ? 7 : lod === 1 ? 4 : 2,
      th = lod < 2 ? 0.03 : 0.015;
    S(g, K.BARK, sp.bark, 0.05);
    const b = g.nv,
      rows = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        m = s.m + u * s.l,
        t = clamp(m / len, (notch.step + 0.01) / len, 1 - 0.04 / len),
        [mid, wp, wn] = scarEdge(s, u);
      rows.push([t, mid, wp, wn]);
      for (let k = 0; k <= K5; k++) {
        const f = k / K5,
          off = mid + lerp(-wn, wp, f),
          a = s.a + off / o.r0,
          edge = Math.min(f, 1 - f) * 2,
          h = bark(t, a);
        let c = mixc(sp.furrow, mixc(sp.bark, sp.bark2, noise2(m + sd, off * 3)), lod === 2 ? 0.65 : 0.35 + 0.65 * h);
        if (lod < 2) c = mixc(sp.inner, c, 0.4 + 0.6 * sstep(0, 0.3, edge));
        tint(g, age.bark(c, m, a), o.occ ? o.occ(t, a) : 1);
        g.v(P(t, a, base(t, a) - sink + th * (0.7 + 0.5 * h)), [0, Math.cos(a), Math.sin(a)], m * 0.8, off);
      }
    }
    for (let i = 0; i < n; i++)
      for (let k = 0; k < K5; k++) {
        const q = b + i * (K5 + 1) + k;
        g.quad(q, q + 1, q + K5 + 2, q + K5 + 1);
      }
    if (lod < 2) {
      S(g, K.WOOD, mixc(sp.inner, AGED, 0.3), 0.2, 0.8);
      for (const sg of [-1, 1]) {
        const b2 = g.nv;
        for (const [t, mid, wp, wn] of rows) {
          const a = s.a + (mid + (sg > 0 ? wp : -wn)) / o.r0,
            r = base(t, a) - sink,
            nn = [0, Math.cos(a + sg * 1.1), Math.sin(a + sg * 1.1)];
          g.v(P(t, a, r - 0.01), nn, t * len, 0);
          g.v(P(t, a, r + th * 0.8), nn, t * len, 0.03);
        }
        for (let i = 0; i < n; i++) {
          const q = b2 + i * 2;
          g.quad(q, q + 1, q + 3, q + 2);
        }
      }
    }
  }
  //
  if (o.bare && lod < 2) {
    const Q = rng(o.seed + 7);
    const blob = (t, a, hl, hw, col, lift) => {
      S(g, K.WOOD, col, 0.3);
      const r = base(t, a) - sink + lift,
        nn = [0, Math.cos(a), Math.sin(a)],
        c = g.v(P(t, a, r), nn, 0, 0),
        b = g.nv,
        N = lod ? 8 : 12;
      for (let i = 0; i < N; i++) {
        const q = (i / N) * TAU,
          j = 0.85 + 0.3 * hash(i + t * 99),
          t2 = t + (Math.cos(q) * hl * j) / len,
          a2 = a + (Math.sin(q) * hw * j) / r;
        g.v(P(t2, a2, base(t2, a2) - sink + lift), [0, Math.cos(a2), Math.sin(a2)], Math.cos(q) * hl, Math.sin(q) * hw);
      }
      for (let i = 0; i < N; i++) g.tri(c, b + i, b + ((i + 1) % N));
    };
    for (let i = 0; i < 12; i++) {
      const t = 0.12 + (0.85 * (i + Q())) / 12,
        a = (Q() - 0.5) * 4.6,
        s = 0.035 + Q() * 0.035;
      blob(t, a, s * 2.6, s * 1.5, age.wood([0.8, 0.66, 0.5], t * len, a), 0.006);
      blob(t, a, s * 1.3, s, [0.3, 0.2, 0.13], 0.012);
    }
    S(g, K.RUBBER, [0.3, 0.21, 0.14], 0.5, 0.7);
    for (let i = 0; i < (lod ? 4 : 10); i++) {
      const t0 = 0.05 + Q() * 0.7,
        l = (0.8 + Q() * 2.2) / len,
        a = (Q() - 0.5) * 4.4,
        w = (0.006 + Q() * 0.008) * (lod ? 1.8 : 1);
      let prev = null;
      for (let k = 0; k <= 8; k++) {
        const u = k / 8,
          t = Math.min(0.99, t0 + u * l),
          aa = a + 0.03 * Math.sin(u * 5 + i),
          r = base(t, aa) - sink + 0.008,
          d = (w * Math.sin(u * PI)) / r + 0.002;
        const cur = [P(t, aa - d, r), P(t, aa + d, r)];
        if (prev) g.face(prev[0], cur[0], cur[1], prev[1], [0, Math.cos(aa), Math.sin(aa)]);
        prev = cur;
      }
    }
  }
  //
  for (const k of o.knots || []) {
    if (lod === 2 && !k.stub) continue;
    const r = base(k.t, k.a),
      n = norm([(k.lean ?? 0.35) * dir, Math.cos(k.a), Math.sin(k.a)]),
      p = P(k.t, k.a, r - 0.06);
    const h = 0.06 + (k.stub || 0.025),
      rs = k.s;
    g.push(xfAlongY(n, p));
    if (peeled(k.t, k.a) > 0) S(g, K.WOOD, age.wood(shade(PEEL2, 0.92), k.t * len, k.a), PEELW);
    else S(g, K.BARK, age.bark(shade(sp.bark, 0.85), k.t * len, k.a), 0.02);
    const sg = k.stub ? 8 : 7;
    if (k.stub)
      g.lathe(
        [
          [rs * 1.7, -0.04],
          [rs * 1.15, 0.07],
          [rs, 0.14],
          [rs * 0.85, h],
        ],
        sg,
        { swapUV: true },
      );
    else
      g.lathe(
        [
          [rs * 1.5, 0.0],
          [rs * 1.1, h * 0.8],
          [rs * 0.95, h],
        ],
        sg,
        { swapUV: true },
      );
    const re = k.stub ? rs * 0.85 : rs * 0.95;
    S(g, K.ENDGRAIN, shade(sp.heart, 0.8));
    const jag = k.broken ? 1 : 0,
      ring = [],
      m = g.seg(sg, 6);
    for (let i = 0; i <= m; i++) {
      const a = ((i % m) / m) * TAU;
      ring.push([Math.cos(a) * re, h + (jag ? hash((i % m) + k.t * 50) * 0.12 - 0.02 : 0), -Math.sin(a) * re]);
    }
    if (jag) {
      S(g, K.WOOD, sp.wood2, 0.3);
      for (let i = 0; i < m; i++) {
        const A = ring[i],
          Bq = ring[i + 1],
          nn = norm([A[0] + Bq[0], 0, A[2] + Bq[2]]);
        g.face([A[0], h - 0.01, A[2]], [Bq[0], h - 0.01, Bq[2]], Bq, A, nn);
      }
      S(g, K.ENDGRAIN, shade(sp.wood2, 0.9));
    }
    const ci = g.v([0, h + (jag ? 0.03 : 0.004), 0], [0, 1, 0], 0, 0);
    g.tint(...shade(sp.heart, 0.6));
    const c2 = g.v([0, h + (jag ? 0.03 : 0.004), 0], [0, 1, 0], 0, 0);
    void ci;
    g.tint(...shade(k.stub ? sp.sap : sp.wood2, 0.9));
    const b0 = g.nv;
    for (const q of ring) g.v(q, [0, 1, 0], q[0] * 2, q[2] * 2);
    for (let i = 0; i < m; i++) g.tri(c2, b0 + i, b0 + i + 1);
    g.pop();
  }
  //
  for (const e of [0, 1])
    endCap(g, G, e, e ? -0 : 0, {
      nA: o.peel ? L(g, 32, 20, 12) : L(g, 48, 24, 14),
      age,
      inset: e ? inset1 : inset0,
      out: e ? dir : -dir,
      notch: e ? null : notch,
      tilt: e ? tilt : [0, 0],
      R,
      D,
      mark: (o.marks || [])[e],
      i0: e ? nL : 0,
      pos,
      W,
      gA: nA,
    });
}

function endCap(g, G, e, _, q) {
  const { sp, ctr, nom, base, sd, o } = G,
    lod = g.lod,
    c = ctr(e),
    out = q.out,
    R = q.R,
    nA = q.nA,
    D = q.D;
  const rr = nom(e),
    X = (dy, dz) => c[0] - out * q.inset(dy, dz);
  const n = norm([out, q.tilt[0] + (out > 0 ? 0.6 : 0), q.tilt[1]]);
  //
  const rimW = o.bare ? 0.025 : sp.depth * 0.8 + 0.01;
  const edge = (a) => base(e, a) - rimW;
  const outer = (a) => {
    //
    const f = (a / TAU) * q.gA,
      j = Math.round(f) % q.gA,
      k = (q.i0 * q.W + j) * 3;
    return Math.hypot(q.pos[k + 1] - c[1], q.pos[k + 2] - c[2]);
  };
  const ea = R() * TAU,
    ecc = rr * (0.06 + R() * 0.1),
    pith = [Math.cos(ea) * ecc, Math.sin(ea) * ecc];
  const front = out > 0; //
  const hf = (sp.hf || 0.6) + (R() - 0.5) * 0.08 - (front ? 0.1 : 0),
    uvs = Math.min(1.25, 0.62 / rr);
  const V3 = (dy, dz, dx = 0) => [X(dy, dz) + out * dx, c[1] + dy, c[2] + dz];
  //
  if (o.bare) S(g, K.WOOD, q.age.wood(PEEL2, -99, 0), 0.05);
  else S(g, K.BARK, q.age.bark(shade(mixc(sp.bark, sp.inner, 0.35), front ? 1.1 : 0.8), -99, 0), 0.02);
  {
    const b = g.nv,
      gA = q.gA;
    for (let j = 0; j <= gA; j++) {
      const a = (j / gA) * TAU,
        k = (q.i0 * q.W + j) * 3,
        ri = edge(a) - 0.004,
        ca = Math.cos(a),
        sa = Math.sin(a);
      g.v([q.pos[k], c[1] + ca * ri, c[2] + sa * ri], [out, 0, 0], 0, a * rr);
      g.v([q.pos[k], q.pos[k + 1], q.pos[k + 2]], [out, 0, 0], 0.06, a * rr);
    }
    for (let j = 0; j < gA; j++) {
      const i = b + j * 2;
      if (Math.abs(q.pos[(q.i0 * q.W + j) * 3] - q.pos[(q.i0 * q.W + j + 1) * 3]) < 0.05)
        g.quad(i, i + 1, i + 3, i + 2);
    }
  }
  void outer;
  //
  const zones = lod === 0 ? 10 : lod === 1 ? 6 : 2;
  const EC = new Map(),
    edgeC = (a) => {
      let r = EC.get(a);
      if (r === undefined) EC.set(a, (r = edge(a)));
      return r;
    };
  const ptAt = (f, a) => {
    const r = edgeC(a),
      wob = f < 1 ? 1 + (0.035 * Math.sin(a * 3 + sd) + 0.02 * Math.sin(a * 5 + sd * 2)) * (1 - f * 0.5) : 1;
    const ff = Math.min(1, f * wob);
    return [lerp(pith[0], Math.cos(a) * r, ff), lerp(pith[1], Math.sin(a) * r, ff)];
  };
  const h2 = sp.heart2 || shade(sp.heart, 0.82),
    stainA = R() * TAU,
    stain = R() * 0.3;
  const colAt = (f, a) => {
    const ca = Math.cos(a),
      sa = Math.sin(a);
    const band =
      0.96 +
      0.04 * Math.sin(f * 37 + sd + 2 * noise2(f * 5, sd)) * (lod === 0 ? 1 : 0.5) +
      0.16 * (noise2(f * 8 + sd, ca * 1.5 + sa) - 0.5);
    let cc = mixc(h2, sp.heart, sstep(0.05, 0.6, f + 0.1 * (noise2(ca * 2 + sd, sa * 2) - 0.5)));
    cc = mixc(cc, shade(h2, 0.85), 0.35 * sstep(0.55, 0.8, noise2(f * 9 + sd * 2, 3.3 + ca)));
    cc = mixc(cc, mixc(sp.sap, [1.0, 0.92, 0.76], 0.6), sstep(hf - 0.03, hf + 0.03, f));
    //
    const sw = sat(Math.cos(a - stainA)) * sstep(0.4, 1, f) * stain;
    cc = mixc(cc, [0.45, 0.4, 0.36], sw * 0.6);
    cc = shade(cc, 1 - 0.1 * sstep(0.95, 1, f));
    if (o.age) cc = mixc(cc, [0.6, 0.56, 0.52], o.age * (0.75 + 0.5 * noise2(ca * 1.5 + sd, sa * 1.5 + f * 2)));
    if (o.endMud)
      cc = mixc(
        cc,
        [0.42, 0.34, 0.27],
        o.endMud * sstep(0.1, -0.9, ca + (noise2(sa * 3 + sd, f * 3) - 0.5) * 0.6) * sstep(0.2, 0.9, f),
      );
    if (front)
      return shade(
        mixc(cc, [1.0, 0.95, 0.86], o.age ? 0.45 - o.age * 0.2 : 0.45),
        (0.5 + 0.5 * band + 0.03) * (o.endK || 1),
      );
    return shade(cc, band * (o.endK || 1));
  };
  S(g, K.ENDGRAIN, sp.heart, sp.age ?? 0.08);
  const seed = g.mat[3];
  const fs = [];
  for (let i = 1; i <= zones; i++) fs.push(i / zones);
  if (lod === 1) fs.splice(0, fs.length, 0.25, 0.45, hf - 0.03, hf + 0.03, 1);
  if (lod === 2) fs.splice(0, fs.length, hf - 0.04, hf + 0.04, 1);
  if (lod === 0) {
    fs.push(hf - 0.02, hf + 0.02);
    fs.sort((a, b) => a - b);
  }
  const vert = (p, f, a, x) => {
    tint(g, colAt(f, a));
    return vert3(g, x, c[1] + p[0], c[2] + p[1], n[0], n[1], n[2], (p[0] - pith[0]) * uvs, (p[1] - pith[1]) * uvs);
  };
  if (!q.notch) {
    const ci = vert(pith, 0, 0, X(pith[0], pith[1]));
    let prev = -1;
    for (const f of fs) {
      const b = g.nv;
      for (let j = 0; j <= nA; j++) {
        const a = ((j % nA) / nA) * TAU,
          p = ptAt(f, a);
        vert(p, f, a, X(p[0], p[1]));
      }
      for (let j = 0; j < nA; j++)
        prev < 0 ? g.tri(ci, b + j, b + j + 1) : g.quad(prev + j, b + j, b + j + 1, prev + j + 1);
      prev = b;
    }
  } else {
    //
    const nc = Math.cos(q.notch.a),
      ns = Math.sin(q.notch.a),
      d0 = q.notch.off * rr;
    const side = (p) => p[0] * nc + p[1] * ns - d0;
    const rings = [[Array(nA + 1).fill({ p: pith, c: colAt(0, 0) })][0]];
    for (const f of fs) {
      const r = [];
      for (let j = 0; j <= nA; j++) {
        const a = ((j % nA) / nA) * TAU;
        r.push({ p: ptAt(f, a), c: colAt(f, a) });
      }
      rings.push(r);
    }
    for (const half of [0, 1]) {
      const x = c[0] - out * (half ? 0 : q.notch.step),
        sg = half ? 1 : -1;
      const V = (v) => {
        tint(g, v.c);
        return vert3(
          g,
          x,
          c[1] + v.p[0],
          c[2] + v.p[1],
          n[0],
          n[1],
          n[2],
          (v.p[0] - pith[0]) * uvs,
          (v.p[1] - pith[1]) * uvs,
        );
      };
      const cache = new Map(),
        W = (v) => {
          let i = cache.get(v);
          if (i === undefined) cache.set(v, (i = V(v)));
          return i;
        };
      const tri = (A, Bq, Cq) => {
        const T = [A, Bq, Cq],
          d = T.map((v) => side(v.p) * sg);
        if (d[0] >= 0 && d[1] >= 0 && d[2] >= 0) {
          g.tri(W(A), W(Bq), W(Cq));
          return;
        }
        if (d[0] <= 0 && d[1] <= 0 && d[2] <= 0) return;
        const poly = [];
        for (let i = 0; i < 3; i++) {
          const j = (i + 1) % 3;
          if (d[i] >= 0) poly.push(W(T[i]));
          if (d[i] >= 0 !== d[j] >= 0) {
            const u = d[i] / (d[i] - d[j]);
            poly.push(
              V({ p: [lerp(T[i].p[0], T[j].p[0], u), lerp(T[i].p[1], T[j].p[1], u)], c: mixc(T[i].c, T[j].c, u) }),
            );
          }
        }
        for (let i = 1; i + 1 < poly.length; i++) g.tri(poly[0], poly[i], poly[i + 1]);
      };
      for (let j = 0; j < nA; j++) tri(rings[0][0], rings[1][j], rings[1][j + 1]);
      for (let i = 1; i < rings.length - 1; i++)
        for (let j = 0; j < nA; j++) {
          const a = rings[i],
            b = rings[i + 1];
          tri(a[j], b[j], b[j + 1]);
          tri(a[j], b[j + 1], a[j + 1]);
        }
    }
    //
    {
      const n2 = L(g, 16, 8, 5),
        xa = c[0] - out * q.notch.step,
        xb = c[0];
      //
      const span = Math.acos(clamp(d0 / (rr * 1.05), -1, 1));
      let a0 = q.notch.a,
        a1 = q.notch.a;
      const inSeg = (an) => {
        const r = base(e, an);
        return side([Math.cos(an) * r, Math.sin(an) * r]) > 0;
      };
      const seek = (d) => {
        let an = q.notch.a;
        while (Math.abs(an - q.notch.a) < 3 && inSeg(an + d * 0.1)) an += d * 0.1;
        for (let s = 0.05; s > 0.008; s /= 2) if (inSeg(an + d * s)) an += d * s;
        return an + d * 0.01;
      };
      a1 = seek(1);
      a0 = seek(-1);
      void span;
      if (o.bare) S(g, K.WOOD, q.age.wood(PEEL2, -99, 0), 0.05);
      else S(g, K.BARK, q.age.bark(shade(sp.bark, 0.9), -99, 0), 0.02);
      let b = g.nv;
      for (let j = 0; j <= n2; j++) {
        const an = lerp(a0, a1, j / n2),
          r = base(e, an) - sp.depth * 0.4,
          nn = [0, Math.cos(an), Math.sin(an)];
        g.v([xa - out * 0.12, c[1] + nn[1] * r, c[2] + nn[2] * r], nn, 0, an * rr);
        g.v([xb, c[1] + nn[1] * r, c[2] + nn[2] * r], nn, q.notch.step, an * rr);
      }
      for (let j = 0; j < n2; j++) g.quad(b + j * 2, b + j * 2 + 1, b + j * 2 + 3, b + j * 2 + 2);
      if (o.bare) S(g, K.WOOD, q.age.wood(PEEL2, -99, 0), 0.05);
      else S(g, K.BARK, q.age.bark(shade(mixc(sp.bark, sp.inner, 0.35), 0.8), -99, 0), 0.02);
      b = g.nv;
      for (let j = 0; j <= n2; j++) {
        const an = lerp(a0, a1, j / n2),
          r = base(e, an) - sp.depth * 0.4,
          ri = edge(an) - 0.004;
        g.v([xb, c[1] + Math.cos(an) * ri, c[2] + Math.sin(an) * ri], [out, 0, 0], 0, an);
        g.v([xb, c[1] + Math.cos(an) * r, c[2] + Math.sin(an) * r], [out, 0, 0], 0.05, an);
      }
      for (let j = 0; j < n2; j++) g.quad(b + j * 2, b + j * 2 + 1, b + j * 2 + 3, b + j * 2 + 2);
    }
    //
    const tc = [-ns, nc],
      half = Math.sqrt(Math.max(0, edge(q.notch.a + PI / 2) ** 2 - d0 * d0));
    //
    let s0 = 0,
      s1 = 0;
    const reach = (d) => {
      let s = half * 0.7;
      for (let st = 0.08; st > 0.008; st /= 2)
        while (s < rr * 1.6) {
          const q2 = (s + st) * d,
            py = nc * d0 + tc[0] * q2,
            pz = ns * d0 + tc[1] * q2;
          if (Math.hypot(py, pz) > base(e, Math.atan2(pz, py)) - sp.depth * 0.4) break;
          s += st;
        }
      return s * d;
    };
    s1 = reach(1);
    s0 = reach(-1);
    void half;
    const xa = c[0] - out * q.notch.step,
      xb = c[0],
      wn = [0, -nc, -ns];
    const Q = (s, x, d = 0) => [x, c[1] + nc * (d0 + d) + tc[0] * s, c[2] + ns * (d0 + d) + tc[1] * s];
    if (front) S(g, K.WOOD, sp.sap, 0.1, 1);
    else S(g, K.WOOD, shade(sp.sap, 0.85), 0.1, 0.9);
    g.face(Q(s0, xa), Q(s0, xb), Q(s1, xb), Q(s1, xa), wn, [
      [0, s0],
      [q.notch.step, s0],
      [q.notch.step, s1],
      [0, s1],
    ]);
    if (lod < 2) {
      //
      const nS = lod ? 5 : 12;
      for (let i = 0; i < nS; i++) {
        const s = lerp(s0 + 0.14, s1 - 0.14, (i + R() * 0.8) / nS),
          w = Math.min(0.05, ((s1 - s0) / nS) * (0.5 + R() * 0.5)),
          h = q.notch.step * (0.3 + R() * 0.8),
          th = 0.025 + R() * 0.03;
        S(g, K.WOOD, shade(mixc(sp.heart, sp.sap, 0.4), 0.8 + R() * 0.3), 0.2);
        const A = Q(s - w, xa, 0.005),
          Bq = Q(s + w, xa, 0.005),
          Cq = Q(s + w * 0.8, xa, -th),
          Dq = Q(s - w * 0.8, xa, -th),
          T = Q(s + (R() - 0.5) * w, xa + out * h, -th * 0.3);
        for (const [u, v, nn] of [
          [Dq, Cq, wn],
          [A, Dq, [0, -tc[0], -tc[1]]],
          [Cq, Bq, [0, tc[0], tc[1]]],
          [Bq, A, [0, nc, ns]],
        ]) {
          const fn = norm(cross(sub(v, u), sub(T, u))),
            sg = dot(fn, nn) < 0 ? -1 : 1,
            m = mul(fn, sg);
          g.tri(g.v(u, m, 0, 0), g.v(v, m, 0, w * 2), g.v(T, m, h, w));
        }
      }
    }
  }
  void seed;
  //
  if (lod < 2) {
    const onFace = (p) => (q.notch ? p[0] * Math.cos(q.notch.a) + p[1] * Math.sin(q.notch.a) - q.notch.off * rr : -9);
    const check = (a, f0, f1, w, fromEdge, i) => {
      let prev = null;
      const segs = lod ? 3 : 6;
      for (let s = 0; s <= segs; s++) {
        const u = s / segs,
          f = lerp(f0, f1, u),
          aa = a + (noise2(u * 5, i + sd) - 0.5) * 0.1,
          p = ptAt(f, aa),
          ww = w * (fromEdge ? Math.pow(u, 0.8) : Math.pow(1 - u, 0.8)) + 0.0015;
        const l = [p[0] - Math.sin(aa) * ww, p[1] + Math.cos(aa) * ww],
          r = [p[0] + Math.sin(aa) * ww, p[1] - Math.cos(aa) * ww];
        const sd0 = onFace(p),
          lift = sd0 > 0 ? q.notch.step : 0;
        const cur = [V3(l[0], l[1], 0.005 + lift), V3(r[0], r[1], 0.005 + lift)];
        const nearHinge = Math.abs(sd0) < 0.08;
        if (prev && !nearHinge && Math.abs(prev[0][0] - cur[0][0]) < 0.02) g.face(prev[0], cur[0], cur[1], prev[1], n);
        prev = nearHinge ? null : cur;
      }
    };
    const big = 1 + Math.floor(R() * 2) + (sp.age ? 1 : 0),
      a0 = R() * TAU,
      wk = lod ? 1.6 : 1;
    S(g, K.RUBBER, shade(mixc(h2, [0.2, 0.12, 0.08], 0.6), 0.8), 0.5, 0.5);
    for (let i = 0; i < big; i++)
      check(a0 + i * (2 + R() * 2), 0.08 + R() * 0.2, 1, (0.016 + R() * 0.012) * wk, true, i);
    for (let i = 0; i < (lod ? 2 : 4); i++)
      check(R() * TAU, 0.02, 0.25 + R() * 0.25, (0.008 + R() * 0.008) * wk, false, i + 10);
    if (!lod) for (let i = 0; i < 4; i++) check(R() * TAU, 0.7 + R() * 0.15, 1, 0.006 + R() * 0.007, true, i + 20);
    //
    if (!lod && R() < 0.5) {
      const f = 0.35 + R() * 0.3,
        s0 = R() * TAU,
        span = 0.8 + R() * 1.2;
      let prev = null;
      for (let s = 0; s <= 10; s++) {
        const u = s / 10,
          aa = s0 + u * span,
          w = 0.008 * Math.sin(u * PI) + 0.001,
          p = ptAt(f, aa),
          p2 = ptAt(f + (w / rr) * 1.5, aa);
        if (onFace(p) > -0.08) {
          prev = null;
          continue;
        }
        const cur = [V3(p[0], p[1], 0.005), V3(p2[0], p2[1], 0.005)];
        if (prev) g.face(prev[0], cur[0], cur[1], prev[1], n);
        prev = cur;
      }
    }
  }
  //
  if (q.mark && lod < 2 && D) {
    const [key, colr, size = 0.62, oy = 0, oz = 0] = q.mark;
    let dy = oy,
      dz = oz;
    if (q.notch) {
      const nc = Math.cos(q.notch.a),
        ns = Math.sin(q.notch.a),
        back = -(size * 0.45 - q.notch.off * rr + 0.16);
      dy += nc * Math.min(0, back);
      dz += ns * Math.min(0, back);
    }
    const rt = [0, 0, out > 0 ? -1 : 1];
    decal(D, key, V3(dy, dz), rt, [0, 1, 0], size, size, colr, o.markOff ?? 0.012);
  }
}
