import { RANGE, CAL } from './volume.js';

export const KNOBS = {
  amount: 1,
  form: 0.9,
  formSun: 0.2,
  gap: 0.15,
  sky: 0.5,
  sun: 0,
  glow: 0,
  scatter: 0.85,
  tint: 0.3,
  guard: 0.8,
  ease: 0.5,
  depth: 1.3,
  peak: 1.3,
  bloom: 0.15,
  low: 0.3,
  spare: 0.75,
  far: 0.7,
  close: 0.7,
  closeHot: 0.9,
  hold: 0.9,
  trim: 0,
  debug: 0,
};
export const NFLY = 6,
  NU = 6 + NFLY;
export const SPAN = 4;

const soft = (v, lo, hi) => {
  const t = v / (v < 0 ? lo : hi);
  return v / Math.sqrt(1 + t * t);
};
const terms = (K, form, gap, sky, pen, ms, shell) => {
  const g = Math.max(gap + 0.3, 0) - 0.55,
    m = Math.max(ms + 0.3, 0) - 0.55,
    gl = Math.max(shell, 0) - 0.4;
  return [
    K.form * form - K.gap * g + K.sky * sky + K.scatter * m + K.glow * 0.6 * gl,
    K.sun * pen + K.formSun * form - K.gap * 0.6 * g + K.glow * gl * 0.85,
  ];
};
const spared = (K, y, shade) => {
  const t = Math.max(0, Math.min(1, (y - 0.1) / 0.5));
  return 1 - Math.max(K.low * (1 - t * t * (3 - 2 * t)), K.spare * shade);
};

export function balance(K, cal) {
  const amt = K.amount,
    lo = Math.max(K.depth, 0.05),
    hi = Math.max(K.peak, 0.05),
    m = cal.length / CAL;
  const ei = new Float32Array(m),
    ed = new Float32Array(m),
    dn = new Float32Array(m);
  for (let q = 0; q < m; q++) {
    const o = q * CAL;
    dn[q] = spared(K, cal[o + 9], cal[o + 10]);
    [ei[q], ed[q]] = terms(K, cal[o], cal[o + 1], cal[o + 2], cal[o + 3], cal[o + 4], cal[o + 5]);
  }
  const fit = (e, w) => {
    let off = 0;
    for (let it = 0; it < 4; it++) {
      let a = 0,
        b = 0;
      for (let q = 0; q < m; q++) {
        const W = cal[q * CAL + w];
        if (!(W > 0)) continue;
        let v = e[q] + off;
        if (v < 0) v *= dn[q];
        a += W;
        b += W * soft(v * amt, lo, hi);
      }
      if (!(a > 0) || !(amt > 0)) return 0;
      off -= (b / a / amt) * 1.2;
    }
    return Math.max(-1.5, Math.min(1.5, off));
  };
  return [fit(ei, 7), fit(ed, 8)];
}

export function fold(K, G, off, out = new Uint8Array(G.a.length)) {
  const [nx, ny, nz] = G.n,
    [cx, cy] = G.cn,
    A = G.a,
    Bv = G.b,
    C = G.c;
  const sig = new Float32Array(256);
  for (let i = 0; i < 256; i++) sig[i] = (i / 255 - 0.5) * 2 * RANGE;
  const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
  const at = G.at,
    M = at ? at.length : nx * ny * nz,
    sxy = nx * ny;
  for (let q = 0; q < M; q++) {
    const j = at ? at[q] : q,
      i = j * 4,
      z = (j / sxy) | 0,
      rem = j - z * sxy,
      y = (rem / nx) | 0,
      x = rem - y * nx;
    const wy = G.lo[1] + (y + 0.5) * G.cell,
      row = ((y >> 1) + (z >> 1) * cy) * cx;
    const form = sig[A[i]],
      gap = sig[A[i + 1]],
      sky = sig[A[i + 2]],
      pen = sig[A[i + 3]],
      ms = sig[Bv[i]],
      shell = sig[Bv[i + 1]];
    const g = Math.max(gap + 0.3, 0) - 0.55,
      m = Math.max(ms + 0.3, 0) - 0.55,
      gl = Math.max(shell, 0) - 0.4;
    let ei = K.form * form - K.gap * g + K.sky * sky + K.scatter * m + K.glow * 0.6 * gl + off[0];
    let ed = K.sun * pen + K.formSun * form - K.gap * 0.6 * g + K.glow * gl * 0.85 + off[1];
    const dn = spared(K, wy, C[(row + (x >> 1)) * 4] / 255);
    if (ei < 0) ei *= dn;
    if (ed < 0) ed *= dn;
    out[i] = q8(0.5 + ei / (2 * SPAN));
    out[i + 1] = q8(0.5 + ed / (2 * SPAN));
    out[i + 2] = q8(0.5 + (Math.max(0, Math.min(1.5, 0.35 + 0.45 * ms - 0.3 * sky)) - 0.35) / 3);
    out[i + 3] = Bv[i + 3];
  }
  return out;
}

export function pack(K, G, d) {
  d.set([G.lo[0], G.lo[1], G.lo[2], K.amount], 0);
  d.set([1 / (G.n[0] * G.cell), 1 / (G.n[1] * G.cell), 1 / (G.n[2] * G.cell), K.tint], 4);
  d.set([K.guard, Math.max(K.depth, 0.05), Math.max(K.peak, 0.05), K.bloom], 8);
  d.set([K.close, K.trim, K.debug, K.ease], 12);
  d.set([K.far, K.closeHot, 0, 0], 16);
}

const f = (v) => (+v).toFixed(4);
export const BINDS = ['cv:3', `CK:array<vec4f, ${NU}>`];
export const GAIN = /* wgsl */ `
fn heirCanSoft(v: f32) -> f32 { let t = v / select(CK[2].z, CK[2].y, v < 0.0); return v * inverseSqrt(1.0 + t * t); }
fn heirCanGain(q: HeirIn) -> HeirGain {
  var o = HeirGain(0.0, 0.0, 0.0, 0.0, 0.0);
  if (q.leaf < 0.99) { return o; }
  let u = (q.wp - CK[0].xyz) * CK[1].xyz;
  if (any(u < vec3f(0.0)) || any(u > vec3f(1.0))) { return o; }
  let b = textureSampleLevel(cv, sm, u, 0.0);
  var w = saturate(b.a * 3.0);
  if (w <= 0.0) { return o; }
  //
  let leafy = q.al.g / max(max(q.al.r, q.al.b), 1e-3);
  for (var k = 0; k < ${NFLY}; k++) {
    let F4 = CK[6 + k];
    if (F4.w <= 0.0) { break; }
    w *= 1.0 - (1.0 - smoothstep(F4.w * 0.8, F4.w, distance(q.wp, F4.xyz))) * (1.0 - smoothstep(1.15, 1.35, leafy));
  }
  if (w <= 0.0) { return o; }
  var e = (b.rg - 0.5) * ${f(2 * SPAN)};
  let yc = lum(q.c); let y = yc * P.fr.z;
  let hold = 1.0 - CK[2].x * (1.0 - smoothstep(0.006, 0.05, y));
  let hot = smoothstep(0.1, 0.4, y);
  let nearK = max(CK[3].x * (1.0 - smoothstep(1.5, 4.0, q.z)), CK[4].y * hot * (1.0 - smoothstep(3.0, 5.0, q.z)));
  let ease = (1.0 - CK[3].w * hot) * (1.0 - nearK);
  e = select(e * ease, e * hold, e < vec2f(0.0));
  //
  let pad = 1.0 - smoothstep(-0.2, -0.08, q.wp.y);
  let part = w * mix(1.0, CK[2].w, q.petal) * (1.0 - 0.8 * pad) * mix(1.0, CK[4].x, smoothstep(8.0, 11.0, q.z));
  let amt = CK[0].w * part;
  e = vec2f(heirCanSoft(e.x * amt), heirCanSoft(e.y * amt));
  let share = saturate(q.fi / max(yc, 1e-4) * 1.5);
  o.held = mix(e.y, e.x, share) / max(part, 0.05);
  let tb = CK[3].y * min(amt, 1.0);
  o.fill = e.x + tb; o.sun = e.y + tb; o.w = part;
  o.tint = (b.b - 0.5) * 3.0 * CK[1].w * amt * (1.0 - q.petal);
  if (CK[3].z > 0.5) { o.fill *= 4.0; o.sun *= 4.0; }
  return o;
}`;
