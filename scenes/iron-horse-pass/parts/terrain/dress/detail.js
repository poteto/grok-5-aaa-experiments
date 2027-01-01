import { SUN_DIR } from '../../../world/sun.js';
import { rand, sat, clamp, mix, noise } from '../range/rutil.js';
import { noiseTile, ss, boxBlur, sortByHeight } from '../range/grid.js';
import { flowMFD } from '../range/erode.js';
import * as L from '../../../layout.js';
import * as D from './plan.js';
export const DETAIL = 512;
export const SPAN = { sward: 64, growth: 128, flow: 192, gully: 640, rim: 16 };
const N = DETAIL,
  M = N - 1,
  NN = N * N;
const at = (i, j) => ((j & M) << 9) + (i & M);
const F = (v = 0) => new Float32Array(NN).fill(v);
const sl0 = Math.hypot(SUN_DIR[0], SUN_DIR[2]) || 1,
  SX = SUN_DIR[0] / sl0,
  SZ = SUN_DIR[2] / sl0,
  SUN = Math.atan2(SZ, SX);
const rankV = (r) => 0.3 + 0.7 * (1 - sat(r));
const up = (A, q, v) => {
  if (v > A[q]) A[q] = v;
};
const pack = (L4) => {
  const o = new Uint8ClampedArray(NN * 4);
  L4.forEach((A, c) => {
    for (let k = 0; k < NN; k++) o[k * 4 + c] = A[k] * 255;
  });
  return new Uint8Array(o.buffer);
};
let R = rand(7070);
const gs = () => (R() + R() + R() - 1.5) * 2;
const each = (g, fn) => {
  const c = N / g;
  for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) fn((i + R()) * c, (j + R()) * c);
};
function blur(a, r) {
  const w = 1 / (2 * r + 1);
  const pass = (src, di, dj) => {
    const o = F();
    for (let j = 0; j < N; j++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += src[j * dj + (k & M) * di];
      for (let i = 0; i < N; i++) {
        o[j * dj + i * di] = s * w;
        s += src[j * dj + ((i + r + 1) & M) * di] - src[j * dj + ((i - r) & M) * di];
      }
    }
    return o;
  };
  return pass(pass(a, 1, N), N, 1);
}
function norm(a, sd) {
  let m = 0,
    v = 0;
  for (let k = 0; k < NN; k++) {
    m += a[k];
    v += a[k] * a[k];
  }
  m /= NN;
  const s = sd / (Math.sqrt(Math.max(v / NN - m * m, 0)) || 1);
  for (let k = 0; k < NN; k++) a[k] = 0.5 + (a[k] - m) * s;
  return a;
}
function light(H) {
  const B = blur(blur(H, 5), 5),
    o = F(),
    dx = Math.round(SX * 5),
    dz = Math.round(SZ * 5);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const q = j * N + i,
        h = H[q],
        gx = (H[at(i + 1, j)] - H[at(i - 1, j)]) * 0.5,
        gz = (H[at(i, j + 1)] - H[at(i, j - 1)]) * 0.5;
      o[q] =
        (-(gx * SX + gz * SZ) / Math.sqrt(1 + gx * gx + gz * gz)) * 1.2 -
        0.6 * sat((H[at(i + dx, j + dz)] - h - 2.5) * 0.4) +
        0.2 * clamp(h - B[q], -5, 5);
    }
  return norm(o, 0.2);
}
function dome(cx, cz, r, el, an, fn, cut = 0) {
  const c = Math.cos(an),
    s = Math.sin(an),
    E = Math.ceil(r * el) + 1,
    i0 = Math.floor(cx),
    j0 = Math.floor(cz);
  for (let j = -E; j <= E; j++)
    for (let i = -E; i <= E; i++) {
      const x = i0 + i - cx,
        z = j0 + j - cz,
        u = (x * c + z * s) / (r * el),
        v = (z * c - x * s) / r;
      const d = cut
        ? Math.max(0.6 * (u * u + v * v), Math.max(Math.abs(u), Math.abs(v), Math.abs(u + v * cut)) ** 2)
        : u * u + v * v;
      if (d < 1) fn(at(i0 + i, j0 + j), Math.sqrt(1 - d), u, v);
    }
}
function stem(A, x, z, an, len, w, v) {
  const line = (x, z, a, l, w) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    for (let d = 0; d < l; d += 0.7)
      for (let e = -w; e <= w; e += 0.7) up(A, at(Math.round(x + c * d - s * e), Math.round(z + s * d + c * e)), v);
  };
  line(x, z, an, len, w);
  for (let b = 0; b < 2; b++) {
    const t = len * (0.4 + 0.5 * R());
    line(x + Math.cos(an) * t, z + Math.sin(an) * t, an + (b ? 0.7 : -0.7), len * 0.25, w * 0.6);
  }
}
function groups(g, r0, r1, n0, n1) {
  const list = [];
  each(g, (x, z) => {
    const big = mix(r0, r1, R() ** 1.5),
      base = R() * 0.8,
      n = n0 + ((R() * (n1 - n0)) | 0),
      sp = big * (1.2 + R());
    for (let i = 0; i < n; i++) {
      const u = i ? gs() * sp : 0,
        w = i ? gs() * sp : 0,
        d = Math.hypot(u, w) / sp;
      list.push([
        x + u,
        z + w,
        big * clamp(1 - 0.3 * d, 0.5, 1) * (0.8 + 0.35 * R()),
        sat(base + 0.15 * d + 0.12 * R()),
      ]);
    }
  });
  return list.sort((a, b) => b[3] - a[3]);
}
function shadow(V, G, x, z, r, v) {
  dome(x - SX * r * 0.8, z - SZ * r * 0.8, r * 0.9, 1.5, SUN, (q, p) => {
    if (G[q] > 0.5 && V[q] >= v - 0.12) return;
    V[q] = v;
    G[q] = 0.42 - 0.4 * sat(p * 2);
  });
}
function sward(nz) {
  const H = F(),
    T = F(0.5),
    S = F(),
    W = F();
  each(12, (x, z) => {
    const tone = R(),
      n = 8 + ((R() * 14) | 0),
      sp = 12 + 16 * R(),
      lean = R() * 6.283;
    for (let i = 0; i < n; i++) {
      const r = 4 + 6 * R() ** 1.5,
        t = sat(tone + (R() - 0.5) * 0.3);
      dome(x + gs() * sp, z + gs() * sp, r, 1.4, lean, (q, p) => {
        const y = r * p * (1 + 0.2 * nz[q]);
        if (y > H[q]) {
          H[q] = y;
          T[q] = t;
        }
      });
    }
  });
  for (let k = 0; k < NN; k++) H[k] += nz[k];
  for (const [x, z, r, rk] of groups(7, 8, 16, 3, 7))
    dome(x, z, r, 1.6, R() * 3.14, (q, p) => {
      if (p + 0.25 * nz[q] > 0.35) up(S, q, rankV(rk));
    });
  each(4, (x, z) => {
    const an = R() * 6.283,
      base = R() * 0.8;
    for (let i = 0; i < 3; i++)
      stem(W, x + gs() * 30, z + gs() * 30, an + (R() - 0.5), 60 + 60 * R(), 2.5 + R(), rankV(base + 0.25 * R()));
  });
  return [light(blur(H, 1)), norm(blur(T, 2), 0.2), S, W];
}
function growth(nz) {
  const V = F(),
    G = F(0.5),
    B = F(),
    BG = F(0.5),
    H = F();
  for (const [x, z, r, rk] of groups(11, 6, 11, 5, 12)) {
    const v = rankV(rk),
      tone = (R() - 0.5) * 0.3;
    shadow(V, G, x, z, r, v);
    for (let l = 0; l < 4; l++) {
      const a = R() * 6.283,
        o = l ? r * 0.5 : 0,
        ox = Math.cos(a) * o,
        oz = Math.sin(a) * o,
        rr = l ? r * 0.55 : r * 0.7;
      dome(x + ox, z + oz, rr, 1, 0, (q, p, u, w) => {
        const y = rr * p;
        if (V[q] === v && G[q] > 0.5 && y < H[q]) return;
        H[q] = y;
        V[q] = v;
        G[q] =
          0.56 +
          0.44 *
            sat(
              0.45 + 0.5 * (u * SX + w * SZ) + (0.4 * (ox * SX + oz * SZ)) / r + 0.3 * (p - 0.6) + 0.12 * nz[q] + tone,
            );
      });
    }
  }
  for (const [x, z, r, rk] of groups(10, 4, 9, 2, 6)) {
    const v = rankV(rk),
      an = R() * 3.14,
      c = Math.cos(an),
      s = Math.sin(an),
      su = SX * c + SZ * s,
      sv = SZ * c - SX * s;
    shadow(B, BG, x, z, r, v);
    dome(
      x,
      z,
      r,
      1.3,
      an,
      (q, p, u, w) => {
        B[q] = v;
        BG[q] = 0.56 + 0.44 * sat(0.5 + (u * su + w * sv > 0.1 ? 0.35 : -0.3) + 0.2 * p);
      },
      0.8,
    );
  }
  return [V, G, B, BG];
}
function flow(nz) {
  const A = noiseTile(73, N, 8, 2, 0.4, 4).a,
    W = F(),
    B = F(),
    H = F(),
    St = F(),
    top = F();
  for (let k = 0; k < NN; k++) {
    W[k] = 1 - ss(0.08, 0.5, Math.abs(A[k] + 0.06 * nz[k]));
    B[k] = sat(0.5 + 0.45 * Math.abs(A[k]) - 0.3 * W[k] - 0.15);
    H[k] = 8 * B[k];
  }
  for (let i = 0; i < 2600; i++) {
    const x = R() * N,
      z = R() * N,
      q0 = at(x | 0, z | 0),
      c = B[q0],
      r = 3 + (2 + 6 * c) * R() ** 2,
      b = H[q0],
      t = (R() - 0.5) * 0.3;
    dome(x, z, r, 1.3, R() - 0.5, (q, p) => {
      const y = r * p;
      if (y > top[q]) {
        top[q] = y;
        H[q] = b + y;
        B[q] = sat(B[q] + t * p);
      }
    });
  }
  for (const [x, z, r, rk] of groups(9, 4, 8, 2, 6)) {
    const b = H[at(x | 0, z | 0)];
    dome(
      x,
      z,
      r,
      1.3,
      R() * 3,
      (q, p) => {
        up(St, q, rankV(rk));
        H[q] = Math.max(H[q], b + r * 1.5 * p);
      },
      0.8,
    );
  }
  return [W, light(H), B, St];
}
let cache = null;
export function detailTiles() {
  if (cache) return cache;
  R = rand(7070);
  const nz = noiseTile(71, N, 32, 3).a;
  return (cache = [sward(nz), growth(nz), flow(nz)].map(pack));
}
export const SITE = { x0: D.riverX(0) - 640, z0: -1000, size: 1280 };
export function siteMaps(H, C) {
  const { x0, z0, size } = SITE,
    c = size / N,
    X = (k) => x0 + ((k & M) + 0.5) * c,
    Z = (k) => z0 + ((k >> 9) + 0.5) * c,
    nz = noise(881);
  const [h, sl, run, dep, hard, fo, mo, av, me, o0, o1, o2, o3] = Array.from({ length: 13 }, () => F());
  for (let k = 0; k < NN; k++) {
    const x = X(k),
      z = Z(k),
      q = C(x, z);
    h[k] = H(x, z);
    hard[k] = q.rock + q.scree;
    fo[k] = q.forest;
    mo[k] = q.moist;
    av[k] = q.ava;
    me[k] = q.meadow;
  }
  const hs = boxBlur(h, N, 1, 1),
    hb = boxBlur(h, N, 4, 2),
    hardB = boxBlur(hard, N, 3, 2),
    forB = boxBlur(fo, N, 4, 2);
  for (let k = N + 1; k < NN - N - 1; k++) sl[k] = Math.hypot(hs[k + 1] - hs[k - 1], hs[k + N] - hs[k - N]) / (2 * c);
  const ord = sortByHeight(h),
    A = flowMFD(h, N, c, ord, true),
    l0 = Math.log(c * c) + 1.6,
    off = [1, -1, N, -N];
  for (let q = NN - 1; q >= 0; q--) {
    const k = ord[q];
    if (k < N || k >= NN - N) continue;
    let v = run[k] + (sl[k] > 1 ? 0.4 : 0);
    if (v < 0.02) continue;
    let best = k;
    for (const d of off) if (h[k + d] < h[best]) best = k + d;
    if (sl[k] < 0.85) {
      dep[k] = v * 0.5;
      v *= 0.9;
    }
    if (best !== k) run[best] += v * 0.96;
  }
  const depB = boxBlur(dep, N, 3, 2);
  for (let k = 0; k < NN; k++) {
    const x = X(k),
      z = Z(k),
      s = sl[k],
      rd = x - D.riverX(z),
      re = Math.abs(rd) * D.riverCos(z) - D.riverHalf(z),
      ab = h[k] - D.riverY(z);
    const acc = sat((Math.log(A[k] + 1) - l0) / 5),
      hol = clamp((hb[k] - hs[k]) / 1.5, -1, 1);
    const fringe = sat(4 * forB[k] * (1 - forB[k])),
      edge = sat(3 * hardB[k] * (1 - 0.5 * hard[k])),
      hill = D.hillAt(x, z);
    const low = D.riverK(z) * (1 - ss(8, 20, ab)),
      flat = low * (1 - ss(0.15, 0.4, s));
    let ge = D.gravelEdge(x, z),
      wil = 0,
      swale = 0,
      pl = 0;
    if (D.inPlain(x, z)) {
      const b = D.braidAt(x, z);
      pl = D.plainAt(z) * (1 - ss(11, 17, ab));
      ge = mix(ge, b.d, pl);
      wil = b.scrub;
      swale = b.swale * pl;
    }
    const bank = low * (1 - ss(0, 16, ge));
    const u = re + 0.1 * z + 12 * nz.n2(z / 150, rd < 0 ? 3 : 9),
      scroll = flat * clamp(1.8 * nz.n2(u / 22 + (rd < 0 ? 0 : 50), z / 160), -1, 1);
    const col = sat(0.4 + 1.6 * mix(nz.n2(x / 45, z / 45), nz.n2(u / 20 + 30, z / 140), flat));
    const rill = ss(0.35, 0.8, acc) * ss(0.08, 0.3, s);
    o0[k] =
      0.4 +
      0.3 * (mo[k] - 0.5) +
      0.4 * acc * (1 - 0.7 * flat) +
      0.25 * hol +
      0.5 * swale +
      0.15 * bank -
      0.6 * scroll +
      0.2 * (col - 0.4);
    const sc =
      (0.15 +
        0.3 * ss(0.2, 0.7, s) +
        0.4 * av[k] +
        0.35 * fringe +
        0.35 * rill +
        0.5 * bank -
        0.1 * me[k] +
        0.3 * hill) *
        (0.3 + 1.2 * col) +
      0.1 * col;
    o1[k] = sat(mix(sc, 0.1 + wil + 0.5 * ss(0.4, 0.8, col) + 0.3 * fringe, pl)) * (1 - 0.5 * fo[k]);
    o2[k] =
      0.05 +
      0.8 * depB[k] +
      0.5 * edge +
      0.4 * av[k] +
      0.35 * ss(0.4, 1, s) +
      0.2 * hill +
      0.45 * bank +
      0.3 * rill * ss(0.2, 0.5, s);
    o3[k] = 0.5 - 0.25 * hol - 0.3 * rill + 0.35 * scroll - 0.4 * swale;
  }
  return [pack([o0, o1, o2, o3])];
}
export async function shotEyes() {
  let m = null;
  try {
    m = await import('../../../vista/stage.js');
  } catch {}
  const cam = (t) => {
    const c = m.filmCamera(t),
      p = Array.from(c.position),
      th = Math.tan(((c.fovY || 40) * Math.PI) / 360);
    let f = [0, 1, 2].map((i) => c.target[i] - p[i]);
    const l = Math.hypot(...f);
    f = f.map((v) => v / l);
    const hl = Math.hypot(f[0], f[2]) || 1,
      r = [-f[2] / hl, 0, f[0] / hl];
    return { t, p, th, f, r, u: [-r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1]] };
  };
  const out = [];
  for (const s of m?.FILM_SHOTS || []) {
    if (!(s.t0 >= 15.9) || !m.filmCamera) continue;
    try {
      const e = cam((s.t0 + s.t1) / 2),
        tr = L.trackAt((L.trainFrontS || ((t) => -130 + 7 * t))(e.t) - 8, 0, 0);
      out.push({
        ...e,
        t0: s.t0,
        t1: s.t1,
        close: Math.hypot(tr[0] - e.p[0], tr[2] - e.p[2]) < 150 ? [cam(s.t0 + 0.05), e, cam(s.t1 - 0.05)] : null,
      });
    } catch {}
  }
  return out.length ? out : [{ t0: 16, t1: 99 }];
}
export const detailWGSL = (l0, eyes, gain, rim) => {
  const f = (v) => (+v).toFixed(4),
    near = rim && eyes.find((e) => e.close);
  return `
const DG_L0 = ${l0};
const DG_GAIN = ${f(gain)};
${Object.entries(SPAN)
  .map(([k, v]) => `const DG_${k.toUpperCase()} = ${f(v)};`)
  .join(' ')}
// How much of an object \`m\` metres across survives at \`fp\` metres per pixel: gone by 2 px, full by 5 px.
fn dgRes(m: f32, fp: f32) -> f32 { return saturate((m / fp - 2.0) / 3.0) * DG_GAIN; }
fn dgD(q: vec2f, a: vec2f, b: vec2f, l: i32) -> vec4f { return textureSampleGrad(dgMaps, lSharp, q, DG_L0 + l, a, b); }
// Keeps about \`share\` of the ranked objects; below a few pixels (res -> 0) eases to their mean cover.
fn dgShow(v: f32, share: f32, res: f32, fill: f32) -> f32 { return mix(share * fill, saturate((v - 1.04 + 0.8 * share) * 14.0), res); }
fn dgSite(xz: vec2f, lod: f32, d: vec4f) -> vec4f {
  let u = (xz - vec2f(${f(SITE.x0)}, ${f(SITE.z0)})) / ${f(SITE.size)};
  let e = saturate(min(min(u.x, u.y), min(1.0 - u.x, 1.0 - u.y)) * 20.0);
  if (e <= 0.0) { return d; }
  return mix(d, textureSampleLevel(dgMaps, rgClamp, u, DG_L0 + 3, lod), e);
}
// the brink only matters in the close shot
fn dgRim(xz: vec2f) -> vec4f { ${
    near
      ? `if (frame.camPos.w < ${f(near.t0)} || frame.camPos.w >= ${f(near.t1)}) { return vec4f(0.0); }
  return textureSampleLevel(dgMaps, rgClamp, (xz - vec2f(${f(rim.x0)}, ${f(rim.z0)})) / ${f(rim.size)}, DG_L0 + 4, 0.0);`
      : 'return vec4f(0.0);'
  } }
`;
};
