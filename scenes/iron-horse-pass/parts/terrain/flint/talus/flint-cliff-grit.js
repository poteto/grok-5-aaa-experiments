//
//
//
//
import { rng, clamp, ss, mix } from './util.js';
import { rest, fragment } from './stone.js';
import { material } from './mat.js';

const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
export const TILE = 9; //

function wrapBlur(A, N, r) {
  const M = N - 1,
    T = new Float32Array(N * N),
    O = new Float32Array(N * N),
    w = 1 / (2 * r + 1);
  for (let y = 0; y < N; y++) {
    const o = y * N;
    let s = 0;
    for (let i = -r; i <= r; i++) s += A[o + (i & M)];
    for (let x = 0; x < N; x++) {
      T[o + x] = s * w;
      s += A[o + ((x + r + 1) & M)] - A[o + ((x - r) & M)];
    }
  }
  for (let x = 0; x < N; x++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += T[(i & M) * N + x];
    for (let y = 0; y < N; y++) {
      O[y * N + x] = s * w;
      s += T[((y + r + 1) & M) * N + x] - T[((y - r) & M) * N + x];
    }
  }
  return O;
}

export function grit(L = [-0.65, 0.24, 0.72], N = 512) {
  const r = rng(2291),
    M = N - 1,
    NN = N * N,
    px = N / TILE;
  const H = new Float32Array(NN).fill(-0.3),
    NX = new Float32Array(NN),
    NZ = new Float32Array(NN),
    T = new Float32Array(NN).fill(0.3),
    ID = new Float32Array(NN).fill(1);
  const kinds = ['block', 'slab', 'wedge', 'block', 'chip', 'slab', 'block', 'wedge'];
  const kit = Array.from({ length: 40 }, (_, i) => {
    const S = rest(r, fragment(r, kinds[i % 8], 0.4, 0), 1, 0, 0, () => 0, {
      roll: 0.4,
      tilt: [r.g() * 0.35, r.g() * 0.35],
      sink: 0,
    });
    return { F: S.F.filter((f) => f.n[1] > 0.02), h: S.top - S.bot };
  });
  //
  const layers = [
    [1800, 0.08, 0.14],
    [1300, 0.13, 0.24],
    [480, 0.22, 0.4],
    [140, 0.38, 0.62],
    [30, 0.6, 0.9],
  ];
  layers.forEach(([cnt, a, b], li) => {
    for (let s = 0; s < cnt; s++) {
      const K = r.pick(kit),
        R = r.range(a, b),
        cx = r() * N,
        cy = r() * N,
        yaw = r() * 6.283,
        c = Math.cos(yaw),
        sn = Math.sin(yaw);
      const q = r(),
        tone = q < 0.18 ? r.range(0.05, 0.3) : q > 0.86 ? r.range(0.75, 1) : r.range(0.35, 0.7);
      const rank = clamp(r() * 0.85 + (li === 0 ? 0.12 : 0) - li * 0.03, 0.02, 0.97);
      const under = Math.min(0.25, H[((cy | 0) & M) * N + ((cx | 0) & M)]);
      const base = li === 0 ? -0.25 + r() * 0.08 : mix(-0.2, under, 0.45) - K.h * R * r.range(0.25, 0.5) + r() * 0.1;
      const sc = R * px;
      for (const f of K.F) {
        const nx = f.n[0] * c - f.n[2] * sn,
          nz = f.n[0] * sn + f.n[2] * c,
          ft = clamp(tone + r.g() * 0.06);
        const P = f.P,
          n = P.length;
        const ax = cx + (P[0][0] * c - P[0][2] * sn) * sc,
          ay = cy + (P[0][0] * sn + P[0][2] * c) * sc,
          ah = base + P[0][1] * R;
        for (let i = 1; i < n - 1; i++) {
          const p1 = P[i],
            p2 = P[i + 1];
          const bx = cx + (p1[0] * c - p1[2] * sn) * sc,
            by = cy + (p1[0] * sn + p1[2] * c) * sc,
            bh = base + p1[1] * R;
          const qx = cx + (p2[0] * c - p2[2] * sn) * sc,
            qy = cy + (p2[0] * sn + p2[2] * c) * sc,
            qh = base + p2[1] * R;
          const den = (by - qy) * (ax - qx) + (qx - bx) * (ay - qy);
          if (Math.abs(den) < 1e-6) continue;
          const x0 = Math.floor(Math.min(ax, bx, qx)),
            x1 = Math.ceil(Math.max(ax, bx, qx)),
            y0 = Math.floor(Math.min(ay, by, qy)),
            y1 = Math.ceil(Math.max(ay, by, qy));
          for (let y = y0; y <= y1; y++)
            for (let x = x0; x <= x1; x++) {
              const X = x + 0.5 - qx,
                Y = y + 0.5 - qy,
                w0 = ((by - qy) * X + (qx - bx) * Y) / den,
                w1 = ((qy - ay) * X + (ax - qx) * Y) / den,
                w2 = 1 - w0 - w1;
              if (w0 < 0 || w1 < 0 || w2 < 0) continue;
              const h = w0 * ah + w1 * bh + w2 * qh,
                k = (y & M) * N + (x & M);
              if (h > H[k]) {
                H[k] = h;
                NX[k] = nx;
                NZ[k] = nz;
                T[k] = ft;
                ID[k] = rank;
              }
            }
        }
      }
    }
  });
  const B1 = wrapBlur(H, N, 5),
    B2 = wrapBlur(H, N, 16);
  const lh = Math.hypot(L[0], L[2]),
    sx = L[0] / lh,
    sz = L[2] / lh,
    rise = Math.max(0.3, L[1] / lh) / px;
  const A = new Uint8Array(NN * 4),
    B = new Uint8Array(NN * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const k = y * N + x,
        h = H[k];
      const ao = clamp(0.62 + (h - B1[k]) * 7 + (h - B2[k]) * 2.5 - (ID[k] >= 1 ? 0.5 : 0));
      let sh = 0;
      for (let d = 2; d < 40; d += 2) {
        const o = H[(((y + sz * d) | 0) & M) * N + (((x + sx * d) | 0) & M)] - (h + rise * d);
        if (o > sh) sh = o;
      }
      A[k * 4] = u8(0.5 + NX[k] * 0.5);
      A[k * 4 + 1] = u8(0.5 + NZ[k] * 0.5);
      A[k * 4 + 2] = u8(T[k]);
      A[k * 4 + 3] = u8(0.5 + (h - B2[k]) * 2.2 + (h + 0.05) * 0.6);
      B[k * 4] = u8(ao);
      B[k * 4 + 1] = u8(1 - ss(0.005, 0.05, sh));
      B[k * 4 + 2] = u8(ID[k]);
      B[k * 4 + 3] = 255;
    }
  return [
    { w: N, h: N, data: A, repeat: true },
    { w: N, h: N, data: B, repeat: true },
  ];
}

//
//
//
export function gritMaterial({ turf = [0.11, 0.105, 0.05], soil = [0.085, 0.068, 0.05] } = {}) {
  const f = (v) => v.toFixed(4),
    v3 = (c) => `vec3f(${f(c[0])}, ${f(c[1])}, ${f(c[2])})`;
  return (
    material({ turf }).replace('fn flintMat(', 'fn tlMat(') +
    /*wgsl*/ `
@group(1) @binding(10) var cgA: texture_2d<f32>;
@group(1) @binding(11) var cgB: texture_2d<f32>;
fn flintMat(I: FlintIn) -> FlintOut {
  var O = flintPass(I);
  let A = I.aux;
  if (A.z < 0.1) { return tlMat(I); }
  let an = abs(I.gn);
  var q = I.p.xz; var qx = I.dx.xz; var qy = I.dy.xz;
  var Tw = vec3f(1.0, 0.0, 0.0); var Bw = vec3f(0.0, 0.0, 1.0);
  if (A.z > 0.5 || an.y < 0.55) {
    if (an.x > an.y && an.x > an.z) { q = I.p.zy; qx = I.dx.zy; qy = I.dy.zy; Tw = vec3f(0.0, 0.0, 1.0); Bw = vec3f(0.0, 1.0, 0.0); }
    else if (an.z > an.y) { q = I.p.xy; qx = I.dx.xy; qy = I.dy.xy; Tw = vec3f(1.0, 0.0, 0.0); Bw = vec3f(0.0, 1.0, 0.0); }
  }
  let m1 = textureSampleGrad(tlMottle, fRep, I.p.xz * 0.031, I.dx.xz * 0.031, I.dy.xz * 0.031);
  let m2 = textureSampleGrad(tlMottle, fRep, q * 0.19 + vec2f(0.37, 0.61), qx * 0.19, qy * 0.19);
  let broad = (m1.r - 0.5) * 5.0; let mid = (m1.g - 0.5) * 3.0 + (m2.r - 0.5) * 2.5; let fine = (m2.b - 0.5) * 5.0;
  if (A.z > 0.5) {
    // loose blocks: mottled weathering, grain and small breaks across each face; large ones carry broader marks
    let s = mix(0.11, 0.035, A.x);
    let g = textureSampleGrad(cgA, fRep, q * s + I.uv, qx * s, qy * s);
    let gb = textureSampleGrad(cgB, fRep, q * s + I.uv, qx * s, qy * s);
    let m3 = textureSampleGrad(tlMottle, fRep, q * mix(0.6, 0.25, A.x) + I.uv, qx * 0.4, qy * 0.4);
    let nn = (g.rg - 0.5) * 2.0;
    let dn = Tw * nn.x + Bw * nn.y;
    let lich = smoothstep(0.55, 0.8, A.w + mid * 0.2) * saturate(I.gn.y);
    var c = I.albedo * max(0.4, 1.0 + mid * 0.14 + fine * 0.07 + (g.b - 0.5) * mix(0.2, 0.45, A.x) + (m3.g - 0.5) * mix(0.7, 1.1, A.x)) * mix(mix(0.85, 0.62, A.x), 1.05, gb.r);
    c = mix(c, ${v3(turf)} * 0.7, lich * 0.4);
    O.albedo = c;
    O.n = normalize(I.n + (dn - I.n * dot(dn, I.n)) * mix(0.16, 0.3, A.x));
    O.cav = I.cav * mix(0.9, 1.0, gb.r);
    O.sun = I.sun * mix(0.8, 0.9, A.x);
    O.rough = 0.92;
    return O;
  }
  let s1 = ${f(1 / (TILE * 1.5))}; let s2 = ${f(1 / (TILE * 0.85))};
  let a1 = textureSampleGrad(cgA, fRep, q * s1, qx * s1, qy * s1);
  let b1 = textureSampleGrad(cgB, fRep, q * s1, qx * s1, qy * s1);
  let o2 = vec2f(0.31, 0.73);
  let a2 = textureSampleGrad(cgA, fRep, q * s2 + o2, qx * s2, qy * s2);
  let b2 = textureSampleGrad(cgB, fRep, q * s2 + o2, qx * s2, qy * s2);
  // the higher stone wins, so the two sizes interlock
  let coarse = A.x + broad * 0.12;
  let w = smoothstep(-0.03, 0.03, (a1.a - a2.a) + (coarse - 0.55) * 0.6);
  let G = mix(a2, a1, w); let S = mix(b2, b1, w);
  // thinning rim: whole stones drop out, gaps first
  let keep = A.y * 1.5 - 0.15 + mid * 0.12 - S.b * 0.75 - (1.0 - S.r) * 0.35;
  if (keep < 0.0) { discard; }
  let nn = (G.rg - 0.5) * 2.0;
  let gap = smoothstep(0.1, 0.8, S.r);
  var c = I.albedo * max(0.2, (0.72 + G.b * 0.56) * (1.0 + broad * 0.2 + mid * 0.1) * mix(0.35, 1.1, gap));
  c *= 1.0 + 0.25 * dot(nn, vec2f(-0.67, 0.74));
  // soil and growth fill the gaps first
  let gr = smoothstep(0.45, 0.6, A.w + mid * 0.18 - (G.a - 0.5) * 0.8 + fine * 0.05);
  let tc = mix(${v3(soil)}, ${v3(turf)} * 0.75, saturate(0.35 + mid * 0.4)) * max(0.4, 1.0 + mid * 0.15 + fine * 0.15);
  c = mix(c, tc, gr * 0.85);
  let dn = Tw * nn.x + Bw * nn.y;
  O.albedo = c;
  O.n = normalize(I.n + dn * (1.05 - gr * 0.6));
  O.cav = I.cav * mix(0.6, 1.0, gap);
  O.sky = I.sky * mix(0.7, 1.0, gap);
  O.sun = I.sun * mix(0.2, 0.85, S.g);
  O.rough = 0.95;
  return O;
}`
  );
}
