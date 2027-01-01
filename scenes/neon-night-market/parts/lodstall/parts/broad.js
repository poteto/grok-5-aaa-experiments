const GW = 14;
const M = { cloth: 20, tarp: 21 };
const CLOTH = 0,
  VALANCE = 1;
const LAMPS = [
  [-0.892, 1.906, -4.448, 5.5],
  [-2.6, 2.07, -2.6, 2.4],
  [-3.406, 2.26, -2.275, 3.8],
];
const EYE = [-0.3, 1.6, -1.6];

const LIST = [
  [CLOTH, [-4.905, 1.76, -4.665], [0.1, 0.7, 0.555], { s: 0, d: 0.08, w: 0.3, g: 0.5, k: 1.5, hem: 0.03, low: 1.45 }],
  [CLOTH, [-4.38, 0.48, -4.545], [0.08, 0.32, 0.36], { s: 1, d: 0.06, w: 0.2, g: 0.6, k: 1.1, hem: 0.035 }],
  [CLOTH, [-2.33, 0.51, -4.39], [0.26, 0.33, 0.12], { s: 2, d: 0.05, w: 0.17, g: 0.6, k: 1.15, hem: 0.02, plain: 1 }],
  [
    CLOTH,
    [-4.8, 1.41, -5.255],
    [0.12, 0.46, 0.165],
    { s: 4, d: 0.05, w: 0.14, g: 0.9, k: 1.15, hem: 0.05, fan: 1, red: 1 },
  ],
  [CLOTH, [-5.23, 2.24, -6.17], [0.17, 0.29, 0.24], { s: 13, d: 0.05, w: 0.17, g: 0.8, k: 1.1, hem: 0.04, fan: 1 }],
  [CLOTH, [-1.93, 1.89, -7.81], [0.82, 1.02, 0.31], { s: 14, d: 0.1, w: 0.45, g: 0.6, k: 1.1, hem: 0.04 }],
  [VALANCE, [-0.52, 2.15, -3.875], [0.17, 0.37, 2.17], { s: 15, d: 0.035, w: 0.3, g: 0.8, k: 1.5, hem: 0.03 }],
  [VALANCE, [-1.64, 2.37, -6.195], [1.23, 0.32, 0.2], { s: 16, d: 0.06, w: 0.4, g: 0.8, k: 1.2, hem: 0.05 }],
];
const REC = 20,
  NP = 24,
  STRIDE = REC + NP * 2,
  PAD = 0.06;

let floats = null;

export default {
  name: 'broad',
  order: 10,
  select(S) {
    const o = S.opts.broad || {},
      { U, F, I, H } = S.D,
      K = o.k ?? 1,
      G = o.g ?? 1;
    const items = LIST.map(([kind, c, h, p], i) => ({
      i,
      kind,
      c,
      lo: c.map((v, a) => v - h[a]),
      hi: c.map((v, a) => v + h[a]),
      mat: kind === CLOTH ? M.cloth : M.tarp,
      p,
      tris: [],
    }));
    const inside = (it, x, y, z, pd = 0) =>
      x >= it.lo[0] - pd &&
      x <= it.hi[0] + pd &&
      y >= it.lo[1] - pd &&
      y <= it.hi[1] + pd &&
      z >= it.lo[2] - pd &&
      z <= it.hi[2] + pd;
    const loose = [];
    for (const ch of H.chunks) {
      if (ch.kind !== 0 || ch.far) continue;
      const near = items.filter(
        (it) =>
          ch.hi[0] >= it.lo[0] - PAD &&
          ch.o[0] <= it.hi[0] + PAD &&
          ch.hi[1] >= it.lo[1] - PAD &&
          ch.o[1] <= it.hi[1] + PAD &&
          ch.hi[2] >= it.lo[2] - PAD &&
          ch.o[2] <= it.hi[2] + PAD,
      );
      if (!near.length) continue;
      for (let t = ch.i0 / 3, e = (ch.i0 + ch.ni) / 3; t < e; t++) {
        const a = I[t * 3] * GW,
          m = U[a + 6] >>> 24;
        if ((m !== M.cloth && m !== M.tarp) || S.taken[t]) continue;
        const b = I[t * 3 + 1] * GW,
          c = I[t * 3 + 2] * GW;
        const x = (F[a] + F[b] + F[c]) / 3,
          y = (F[a + 1] + F[b + 1] + F[c + 1]) / 3,
          z = (F[a + 2] + F[b + 2] + F[c + 2]) / 3;
        for (const it of near) {
          if (it.mat !== m) continue;
          if (it.kind === VALANCE) {
            if (inside(it, x, y, z, PAD)) {
              loose.push(t);
              break;
            }
            continue;
          }
          if (
            !inside(it, x, y, z) ||
            !inside(it, F[a], F[a + 1], F[a + 2]) ||
            !inside(it, F[b], F[b + 1], F[b + 2]) ||
            !inside(it, F[c], F[c + 1], F[c + 2])
          )
            continue;
          if (it.p.plain && F[a + 9] > 1) continue;
          if (it.p.red && ((U[a + 6] >>> 8) & 255) > 90) continue;
          it.tris.push(t);
          break;
        }
      }
    }
    for (const P of S.pieces(loose))
      for (const it of items) {
        if (it.kind === VALANCE && [0, 1, 2].every((a) => P.lo[a] > it.lo[a] - PAD && P.hi[a] < it.hi[a] + PAD)) {
          for (const t of P.tris) it.tris.push(t);
          break;
        }
      }
    const out = [];
    floats = new Float32Array(LIST.length * STRIDE);
    for (const it of items) {
      if (it.tris.length < 20) continue;
      const { p, kind } = it,
        lo = [9, 9, 9],
        hi = [-9, -9, -9];
      const pts = [],
        step = kind === VALANCE ? 1 : Math.max(1, (it.tris.length / 1500) | 0);
      for (let j = 0; j < it.tris.length; j++)
        for (let k = 0; k < 3; k++) {
          const v = I[it.tris[j] * 3 + k] * GW;
          for (let a = 0; a < 3; a++) {
            const x = F[v + a];
            if (x < lo[a]) lo[a] = x;
            if (x > hi[a]) hi[a] = x;
          }
          if (j % step === 0) pts.push([F[v], F[v + 1], F[v + 2]]);
        }
      const c = lo.map((v, a) => (v + hi[a]) / 2);
      let mx = 0,
        mz = 0;
      for (const q of pts) {
        mx += q[0];
        mz += q[2];
      }
      mx /= pts.length;
      mz /= pts.length;
      let sxx = 0,
        sxz = 0,
        szz = 0;
      for (const q of pts) {
        const x = q[0] - mx,
          z = q[2] - mz;
        sxx += x * x;
        sxz += x * z;
        szz += z * z;
      }
      const an = 0.5 * Math.atan2(2 * sxz, sxx - szz);
      let ux = Math.cos(an),
        uz = Math.sin(an);
      if (-uz * (EYE[0] - c[0]) + ux * (EYE[2] - c[2]) < 0) {
        ux = -ux;
        uz = -uz;
      }
      let u0 = 9,
        u1 = -9;
      for (const q of pts) {
        const u = (q[0] - c[0]) * ux + (q[2] - c[2]) * uz;
        u0 = Math.min(u0, u);
        u1 = Math.max(u1, u);
      }
      const um = (u0 + u1) / 2;
      c[0] += ux * um;
      c[2] += uz * um;
      const hw = Math.max(0.03, (u1 - u0) / 2);
      let best = LAMPS[0],
        bw = -1;
      for (const L of LAMPS) {
        const w = L[3] / (0.5 + Math.hypot(L[0] - c[0], L[1] - c[1], L[2] - c[2]) ** 2);
        if (w > bw) {
          bw = w;
          best = L;
        }
      }
      let lu = (best[0] - c[0]) * ux + (best[2] - c[2]) * uz < 0 ? -1 : 1,
        lv = kind === VALANCE ? 0.7 : 0.45;
      const ln = Math.hypot(lu, lv);
      lu /= ln;
      lv /= ln;
      const R = it.i * STRIDE;
      floats.set(
        [
          c[0],
          c[1],
          c[2],
          kind,
          ux,
          uz,
          hw,
          p.low ?? -9,
          p.d,
          p.w,
          p.s * 7.31 + 1.7,
          p.g * G,
          lu,
          lv,
          p.k * K,
          p.hem * G,
          p.fan || 0,
          0,
          0,
          0,
        ],
        R,
      );
      const A = new Float32Array(NP).fill(9),
        B = new Float32Array(NP).fill(-9);
      for (const q of pts) {
        const u = (q[0] - c[0]) * ux + (q[2] - c[2]) * uz,
          s = Math.min(NP - 1, Math.max(0, Math.floor(((u / hw) * 0.5 + 0.5) * NP)));
        A[s] = Math.min(A[s], q[1]);
        B[s] = Math.max(B[s], q[1]);
      }
      for (let s = 0; s < NP; s++)
        if (A[s] > B[s]) {
          for (let j = 1; j < NP; j++) {
            const q = A[s - j] <= B[s - j] ? s - j : A[s + j] <= B[s + j] ? s + j : -1;
            if (q >= 0) {
              A[s] = A[q];
              B[s] = B[q];
              break;
            }
          }
        }
      const flat = kind === CLOTH && hw < 0.3;
      for (let s = 0; s < NP; s++) {
        let a = 0,
          b = 0;
        for (let j = -2; j <= 2; j++) {
          const q = Math.min(NP - 1, Math.max(0, s + j));
          a += A[q] / 5;
          b += B[q] / 5;
        }
        floats[R + REC + s] = flat ? lo[1] : a;
        floats[R + REC + NP + s] = flat ? hi[1] : b;
      }
      const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
      let edge = (o.edge || 1) * Math.min(0.05, Math.max(0.007, p.w / 16));
      const cap = Math.max(
        it.tris.length * 1.2,
        (o.cap || 1) * (kind === VALANCE ? 16000 : Math.min(30000, 6000 + size * 20000)),
      );
      const len = new Float32Array(it.tris.length);
      for (let j = 0; j < len.length; j++) {
        const t = it.tris[j] * 3;
        let m = 0;
        for (let k = 0; k < 3; k++) {
          const a = I[t + k] * GW,
            b = I[t + ((k + 1) % 3)] * GW;
          m = Math.max(m, Math.hypot(F[a] - F[b], F[a + 1] - F[b + 1], F[a + 2] - F[b + 2]));
        }
        len[j] = m;
      }
      for (let n = 0; n < 12; n++) {
        let n2 = 0;
        for (let j = 0; j < len.length; j++) {
          const x = len[j] / edge;
          n2 += x <= 1.11 ? 1 : 4 ** Math.ceil(Math.log2(x) - 0.15);
        }
        if (n2 <= cap) break;
        edge *= 1.2;
      }
      out.push({
        name: (kind === CLOTH ? 'cloth ' : 'valance ') + it.i,
        tris: it.tris,
        kind,
        broad: true,
        edge,
        amp: Math.max(0.02, p.d * 1.3, p.hem),
        at: [16, Math.min(6, Math.max(3, Math.hypot(c[0] - EYE[0], c[2] - EYE[2]) * 0.9))],
        levels: 3,
        nmax: 4,
        fade: 0,
        shadow: 0,
        bump: o.bump ?? 0.5,
        crease: 0.2,
        whole: kind === CLOTH && size < 1.6,
        cell: 0.6,
        domain: 'b' + it.i,
        g0: [R, o.mean ?? 1, 0, 0],
      });
    }
    return out;
  },
  data() {
    return { floats: floats || new Float32Array(4) };
  },
  wgsl: /* wgsl */ `
struct BrO {
  c: vec3f, kind: u32, u: vec2f, hw: f32, low: f32, d: f32, w: f32, seed: f32, g: f32, L: vec2f, k: f32, hem: f32, fan: f32, R: u32
};
fn br_v(i: u32) -> vec4f { return vec4f(broad_f(i), broad_f(i + 1u), broad_f(i + 2u), broad_f(i + 3u)); }
fn br_o(R: u32) -> BrO { var o: BrO; let a = br_v(R); let b = br_v(R + 4u); let c = br_v(R + 8u); let d = br_v(R + 12u);
  o.c = a.xyz; o.kind = u32(a.w); o.u = b.xy; o.hw = b.z; o.low = b.w; o.d = c.x; o.w = c.y; o.seed = c.z; o.g = c.w;
  o.L = d.xy; o.k = d.z; o.hem = d.w;
  o.fan = broad_f(R + 16u); o.R = R; return o;
}
fn br_prof(o: BrO, u: f32, k: u32) -> f32 {
  let s = clamp((u / o.hw * 0.5 + 0.5) * ${NP}.0 - 0.5, 0.0, ${NP - 1}.001); let i = u32(s); let b = o.R + ${REC}u + k * ${NP}u + i;
  return mix(broad_f(b), broad_f(b + 1u), s - f32(i));
}
fn br_h(i: f32, s: f32) -> f32 { return lh2(vec2i(i32(i), i32(s * 10.0))); }
fn br_sq(x: f32) -> f32 { return x * x; }

//
//
fn br_folds(x0: f32, s: f32, flip: f32, crisp: f32) -> f32 {
  let x = x0 * flip;
  let i = floor(x); let f = x - i;
  let a = br_h(i, s); let b = br_h(i, s + 3.1);
  let m = mix(0.42, 0.3, crisp) + 0.14 * a;
  var h: f32;
  if (f > m) { let t = (1.0 - f) / (1.0 - m); h = mix(t, 1.0 - br_sq(1.0 - t), 0.5); }
  else { let t = f / m; h = mix(t * t * (3.0 - 2.0 * t), t, crisp * 0.6); }
  return h * (1.3 + 0.7 * b) - 0.8;
}
//
fn br_cloth(o: BrO, u: f32, y: f32) -> f32 {
  let lo = br_prof(o, u, 0u); let hi = max(br_prof(o, u, 1u), lo + 0.03);
  let v = clamp((hi - y) / (hi - lo), 0.0, 1.1);
  let fl = select(-1.0, 1.0, o.L.x > 0.0);
  if (o.kind == ${VALANCE}u) {
    //
    let n = ln2(vec2f(u / o.w * 0.35, o.seed));
    let x = u / o.w + (n - 0.5) * 2.2 + v * (0.2 + 0.5 * n) * fl;
    let f = br_folds(x, o.seed, fl, 0.2);
    let run = 0.35 + 0.65 * ln2(vec2f(u / o.w * 0.6, o.seed + 3.0));
    return f * run * (0.3 + 0.7 * lss(0.0, 0.6, v));
  }
  var x = u / o.w;
  let n1 = ln2(vec2f(x * 0.4 + o.seed, v * 1.1 + o.seed * 0.7));
  let n2 = ln2(vec2f(x * 0.8 - o.seed, v * 1.8 + 4.0));
  if (o.fan > 0.5) { x = x / (0.5 + 0.7 * v); }
  let big = lss(0.12, 0.3, o.hw);
  x += ((n1 - 0.5) * 1.3 + (n2 - 0.5) * 0.3) * mix(0.45, 1.0, big) + v * 0.7 * (br_h(1.0, o.seed) - 0.5);
  var h = br_folds(x, o.seed, fl, 0.8);
  //
  let h2 = br_folds(x * 0.6 + 0.37 + (n2 - 0.5) * 0.5, o.seed + 5.0, fl, 0.7);
  h = mix(h, h2, lss(0.45, 0.85, v + (n1 - 0.5) * 0.7) * 0.75 * big);
  if (o.fan < 0.5) {
    //
    let dx = (u / o.w) * 0.55 + v * 1.6 + (n1 - 0.5) * 0.5;
    let pull = br_folds(dx + o.seed, o.seed + 9.0, fl, 1.0);
    h = mix(h, pull, 0.45 * big * lss(0.45, 0.7, ln2(vec2f(u / o.w * 0.35, v * 1.2 + o.seed))));
  }
  return h * (0.35 + 0.65 * lss(0.0, 0.22, v));
}
fn broad_relief(q: LQ) -> LR {
  var r = lr0();
  let o = br_o(u32(q.g0.x));
  let U = vec3f(o.u.x, 0.0, o.u.y); let N = vec3f(-o.u.y, 0.0, o.u.x);
  let a = vec2f(dot(q.p - o.c, U), q.p.y);
  //
  let slope = o.w * 0.42;
  let e = max(o.w * 0.07, q.sp * 1.2);
  let reach = o.w * 0.55;
  var h0 = 0.0; var hx = 0.0; var hy = 0.0; var occ = 0.0; var avg = 0.0;
  for (var i = 0; i < 9; i++) {
    var s = a; var d = 0.0;
    if (i == 1) { s.x += e; } else if (i == 2) { s.y += e; }
    else if (i >= 3 && i < 7) { let t = f32(i - 2) / 4.0; d = reach * (0.15 + 0.85 * t * t); s += o.L * d; }
    else if (i == 7) { s -= o.L * reach * 0.6; } else if (i == 8) { s += vec2f(-o.L.y, o.L.x) * reach * 0.6; }
    let h = br_cloth(o, s.x, s.y);
    if (i == 0) { h0 = h; } else if (i == 1) { hx = h; } else if (i == 2) { hy = h; }
    else if (i < 7) { occ = max(occ, ((h - h0) * slope - d * 0.7) / (d * 0.35 + slope * 0.12)); avg += h * 0.125; }
    else { avg += h * 0.25; }
  }
  let gr = vec2f(hx - h0, hy - h0) / e * slope;
  let nl = clamp(-dot(gr, o.L), -1.6, 1.6);
  let cav = clamp((h0 - avg) * 1.3, -1.0, 1.0);
  var lit = (1.0 + 0.62 * nl) * (1.0 - 0.55 * lsat(occ)) * (1.0 + 0.3 * cav + 0.22 * clamp(h0, -1.0, 1.0)) * 1.12 * q.g0.y;
  //
  let k = o.k * mix(0.75, 1.0, lss(0.15, 0.55, q.ao));
  let lo = br_prof(o, a.x, 0u); let hi = max(br_prof(o, a.x, 1u), lo + 0.03);
  let vv = clamp((hi - q.p.y) / (hi - lo), 0.0, 1.0);
  let free = mix(0.3, 1.0, lss(o.low - 0.2, o.low + 0.1, q.p.y));
  //
  let wob = ln2(vec2f(a.x / o.w * 0.6, o.seed)) - 0.5;
  var off = vec3f(0, (h0 * 0.5 + wob * 1.4) * o.hem * vv * vv, 0);
  if (o.kind == ${CLOTH}u) {
    off += U * clamp(a.x / o.hw, -1.0, 1.0) * (wob * 0.8 - h0 * 0.3) * o.hem * vv;
    let hb = (q.p.y - lo) / max(o.w * 0.1, 0.012);
    lit *= 1.0 + 0.3 * (1.0 - lss(0.8, 1.0, hb)) - 0.35 * exp(-br_sq((hb - 1.3) * 3.0));
  }
  r.lit = clamp(1.0 + (lit - 1.0) * k, 0.2, 2.45);
  r.keep = 0.3;
  r.off = (N * h0 * o.d * o.g * lss(0.0, 0.25, vv) + off) * free;
  return r;
}
`,
};
