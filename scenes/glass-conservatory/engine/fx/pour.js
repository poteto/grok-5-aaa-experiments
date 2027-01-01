import { COMMON_WGSL } from '../shaders/common.js';
import { buffer, shader, tex } from '../gpu.js';
import { pass, ubuf, OVER, target } from './util.js';
import { U as PU_, B as PB_ } from '../frame/base.js';
import { OCT, captureProbes } from './probes.js';
import * as PHY from '../../world/focus/water/spill/breakup.js';
import { spdPour } from '../spd/post/water.js';

export const POUR_TUNE = {
  style: 1,
  width: 1,
  rough: 1,
  crinkle: 1,
  refl: 1.4,
  trans: 1,
  air: 1,
  far: 1.5,
  glint: 1,
  exp: 0.0015,
  spray: 1,
  spark: 1,
  env: 1,
  foam: 1,
  react: 0.75,
  crown: 1,
  sheen: 0.6,
  wander: 0.8,
  rings: 1,
  live: 1.2,
  burst: 1.3,
  body: 0.3,
  blur: 0.4,
  runoff: 0.6,
  thread: 1,
  boil: 1,
  clear: 1,
  dribble: 1,
  ...PHY.TUNE,
};

export const RIP_TUNE = {
  amp: 2.0,
  reach: 1.8,
  sheen: 2.2,
  sharp: 0.5,
  gap: 0.4,
  scale: 1.15,
  cross: 1.45,
  bend: 1,
  dark: 1,
  near: 0.75,
  far: 1.1,
  fine: 0.7,
  thr: 0.85,
  x1: 1.7,
  irr: 0.6,
  raft: 0.85,
  drift: 0.5,
  warp: 1.1,
  arc: 0.2,
  chop: 1,
};
export const pourTune = (t = {}) => {
  const k = { ...POUR_TUNE };
  for (const n in k) if (t['pour_' + n] !== undefined) k[n] = +t['pour_' + n];
  return k;
};

const NL = 240,
  NR = 16,
  STRIDE = 8,
  MAXS = 16;

function makeDetail(d) {
  const N = 256;
  let seed = 90210;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const field = (count, k0, k1) => {
    const H = new Float32Array(N * N);
    for (let o = 0; o < count; o++) {
      const cells = k0 << o,
        amp = Math.pow(k1, o),
        lat = new Float32Array(cells * cells).map(() => rnd() * 2 - 1);
      const off = Math.floor(rnd() * N);
      for (let y = 0; y < N; y++) {
        const fy = (y / N) * cells,
          iy = Math.floor(fy);
        let ty = fy - iy;
        ty = ty * ty * (3 - 2 * ty);
        for (let x = 0; x < N; x++) {
          const fx = (((x + off) % N) / N) * cells,
            ix = Math.floor(fx);
          let tx = fx - ix;
          tx = tx * tx * (3 - 2 * tx);
          const a = lat[(iy % cells) * cells + (ix % cells)],
            b = lat[(iy % cells) * cells + ((ix + 1) % cells)],
            c = lat[((iy + 1) % cells) * cells + (ix % cells)],
            e = lat[((iy + 1) % cells) * cells + ((ix + 1) % cells)];
          H[y * N + x] += amp * ((a + (b - a) * tx) * (1 - ty) + (c + (e - c) * tx) * ty);
        }
      }
    }
    return H;
  };
  const bumps = (cells) => {
    const P = new Float32Array(cells * cells * 3).map(() => rnd()),
      H = new Float32Array(N * N);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const fx = (x / N) * cells,
          fy = (y / N) * cells,
          ix = Math.floor(fx),
          iy = Math.floor(fy);
        let s = 0;
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++) {
            const q = (((iy + j + cells) % cells) * cells + ((ix + i + cells) % cells)) * 3;
            const dx = ix + i + 0.2 + 0.6 * P[q] - fx,
              dy = iy + j + 0.2 + 0.6 * P[q + 1] - fy;
            s += (0.5 + P[q + 2]) * Math.exp(-(dx * dx + dy * dy) * 3.2);
          }
        H[y * N + x] = s;
      }
    return H;
  };
  const norm = (H) => {
    let m = 0,
      v = 0;
    for (const h of H) m += h;
    m /= H.length;
    for (const h of H) v += (h - m) ** 2;
    v = Math.sqrt(v / H.length);
    return H.map((h) => (h - m) / v);
  };
  const a = norm(field(3, 8, 0.55)),
    b = norm(bumps(10)),
    c = norm(bumps(20)),
    e = norm(field(3, 6, 0.6));
  const H = norm(a.map((v, i) => v * 0.6 + b[i] * 0.6 + c[i] * 0.3));
  let L = new Float32Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const at = (i, j) => H[((j + N) % N) * N + ((i + N) % N)],
        o = (y * N + x) * 4;
      L[o] = (at(x + 1, y) - at(x - 1, y)) * 3.2;
      L[o + 1] = (at(x, y + 1) - at(x, y - 1)) * 3.2;
      L[o + 2] = H[y * N + x] * 0.4;
      L[o + 3] = e[y * N + x] * 0.4;
    }
  const t = tex(d, N, N, 'rgba8unorm', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, {
    mips: 6,
    label: 'pourDetail',
  });
  let n = N;
  for (let m = 0; m < 6; m++) {
    const u = new Uint8Array(n * n * 4);
    for (let i = 0; i < u.length; i++) u[i] = Math.max(0, Math.min(255, Math.round((L[i] * 0.5 + 0.5) * 255)));
    d.queue.writeTexture({ texture: t, mipLevel: m }, u, { bytesPerRow: n * 4 }, [n, n]);
    const h = n / 2,
      M = new Float32Array(h * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < h; x++)
        for (let k = 0; k < 4; k++)
          M[(y * h + x) * 4 + k] =
            0.25 *
            (L[(2 * y * n + 2 * x) * 4 + k] +
              L[(2 * y * n + 2 * x + 1) * 4 + k] +
              L[((2 * y + 1) * n + 2 * x) * 4 + k] +
              L[((2 * y + 1) * n + 2 * x + 1) * 4 + k]);
    L = M;
    n = h;
  }
  return t;
}

const HEAD =
  /* wgsl */ `
struct PU {
  k0: vec4f, k1: vec4f, k2: vec4f, k3: vec4f, pr: vec4f, hit: array<vec4f, 2>, k4: vec4f, k5: vec4f, k6: vec4f
};

struct ST { o: vec4f, v: vec4f, s: vec4f, k: vec4f, m: vec4f, n: vec4f, l: vec4f, h: vec4f };
fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w;
}
fn rnd(a: u32, b: u32) -> f32 { return f32(pcg(a * 9781u + b * 6271u + 17u) >> 8u) / 16777216.0; }
fn h1(i: f32, s: f32) -> f32 {
  return f32(pcg((bitcast<u32>(i32(i)) * 1597334677u) ^ (u32(s) * 3812015801u)) >> 8u) / 16777216.0;
}
fn nz(x: f32, s: f32) -> f32 {
  let i = floor(x); let f = x - i; let u = f * f * (3.0 - 2.0 * f); return mix(h1(i, s), h1(i + 1.0, s), u) * 2.0 - 1.0;
}
fn nz2(x: f32, s: f32) -> f32 { return nz(x, s) * 0.68 + nz(x * 2.17 + 3.1, s + 101.0) * 0.42; }
fn toW(v: vec3f) -> vec3f { return (vec4f(v, 0.0) * F.view).xyz; }
fn toV(v: vec3f) -> vec3f { return (F.view * vec4f(v, 0.0)).xyz; }
` +
  OCT +
  /* wgsl */ `
fn envAt(d: vec3f, lod: f32) -> vec3f {
  return textureSampleLevel(probeC, linSamp, octEnc(d), 0, lod).rgb * ambGain() * U.k2.w;
}

fn punch(c: vec3f, m: vec3f) -> vec3f {
  let l = max(luma(c), 1e-4); let k = l / (luma(m) + 1e-3); return c * clamp(pow(k, 0.45), 0.6, 2.2);
}
fn sD(uv: vec2f) -> f32 {
  let d = textureLoad(dep, vec2i(clamp(uv, vec2f(0.0), vec2f(0.9999)) * F.viewport.xy), 0); return d.r + d.g;
}
fn det(uv: vec2f, lod: f32) -> vec4f { return textureSampleLevel(detail, repSamp, uv, lod) * 2.0 - 1.0; }

fn surge(b: f32) -> f32 { return nz(b * 3.1, 7.0) * 0.6 + nz(b * 11.3, 8.0) * 0.4; }

fn leanAt(b: f32) -> vec2f {
  return vec2f(nz(b * 2.3, 61.0) + 0.7 * nz(b * 6.1, 62.0), nz(b * 2.9, 63.0) + 0.7 * nz(b * 7.3, 64.0)) * 0.075 * U.k4.x;
}

fn agit(b: f32) -> f32 {
  return clamp(nz(b * 1.9, 71.0) * 0.9 + nz(b * 5.3, 72.0) * 0.8 + nz(b * 12.0, 73.0) * 0.4, -1.2, 1.2);
}

${PHY.WGSL}
struct SH {
  c: vec3f, T: vec3f, X: vec3f, Y: vec3f, a: f32, b: f32, tw: f32, lobe: f32, lp: f32, round: f32, rough: f32, speed: f32, gate: f32
};

fn shape(S: ST, tau: f32, t: f32) -> SH {
  var o: SH;
  let T = S.o.w; let tt = max(tau, 0.0); let u = tt / T; let born = t - tau; let sd = S.s.z;
  let vel = S.v.xyz - vec3f(0.0, 9.81 * tt, 0.0);
  o.speed = length(vel);
  var c = S.o.xyz + S.v.xyz * tau - vec3f(0.0, 4.905 * tt * tt, 0.0);
  let hd = normalize(vec3f(S.v.x, 0.0, S.v.z) + vec3f(1e-5, 0.0, 0.0));
  let side = vec3f(S.l.x, 0.0, S.l.y);
  let grow = smoothstep(0.02, 0.85, u);
  let LV = U.k4.y * step(0.0045, S.s.x); let ag = agit(born) * LV;
  let PH = step(1e-9, S.h.x) * U.k5.w; let BD0 = PH * U.k6.y;
  let R = S.k.x * U.k0.y * (0.55 + 0.9 * (nz(born * 9.0, sd + 40.0) * 0.5 + 0.5)) * (1.0 + 0.3 * ag);
  let sw = vec2f(nz(born * 5.3, 11.0) + 0.5 * nz(born * 13.1, 12.0), nz(born * 4.7, 13.0) + 0.5 * nz(born * 12.3, 14.0));
  let fr = clamp(0.5 / S.s.x, 25.0, 90.0);
  let own = vec2f(nz2(born * fr * 0.55, sd), nz2(born * fr * 0.55 + 7.0, sd + 3.0)) * 0.85;
  let fine = vec2f(nz(born * fr * 1.7, sd + 5.0), nz(born * fr * 1.7 + 4.0, sd + 6.0));
  let big = vec2f(nz(born * 17.0, sd + 41.0), nz(born * 15.0 + 2.0, sd + 42.0));
  let off = sw * S.k.z * tt + (own * 0.6 + fine * 0.15) * S.s.x * U.k0.x * R * (0.15 + 1.25 * grow * grow) + big * S.l.z * 0.7 * u * u * U.k0.y;
  let W = U.k4.x * smoothstep(0.004, 0.008, S.s.x);
  let off2 = off + leanAt(born) * tt * mix(1.0, smoothstep(0.004, 0.008, S.s.x), 1.0 - saturate(LV));
  c += side * off2.x + hd * off2.y;
  let em = max(u - S.n.w, 0.0) / max(1.0 - S.n.w, 0.05);
  var fan = clamp(0.75 + 0.5 * nz(born * 9.0, sd + 9.0) + 0.4 * U.k4.x * (0.3 + surge(born)) + 0.6 * ag + 0.5 * LV * nz(born * 3.7, sd + 44.0), 0.3, 1.6);
  if (BD0 > 0.0) {
    fan = mix(fan, clamp(0.9 + 0.5 * nz(born * 9.0, sd + 9.0) + 0.3 * U.k4.x * (0.3 + surge(born)) + 0.35 * ag + 0.5 * LV * nz(born * 3.7, sd + 44.0), 0.4, 1.4), BD0);
  }
  let turn = LV * 0.7 * nz(born * 2.7, sd + 45.0);
  let dr = vec3f(S.m.x * cos(turn) - S.m.z * sin(turn), 0.0, S.m.x * sin(turn) + S.m.z * cos(turn));
  c += dr * em * (T * (1.0 - S.n.w)) * fan;
  o.c = c;
  o.T = normalize(vel + vec3f(0.0, -0.25 * (1.0 - smoothstep(0.0, 0.08, tt)), 0.0));
  o.X = normalize(side - o.T * dot(side, o.T)); o.Y = cross(o.T, o.X);
  let g = saturate(tt / (S.s.w * max(1.0 + 0.22 * LV * nz(born * 2.6, 74.0), 0.65))); let con = g * (1.6 - 0.6 * g);
  let r1 = S.s.x * U.k0.x;
  var a = mix(S.v.w, r1, con); var b = mix(S.s.y, r1, con);
  let ph = tt * S.n.x + 0.9 * nz(born * 6.0, sd + 15.0) + 1.8 * LV * nz(born * 3.3, sd + 46.0);
  let e = S.n.y * con * cos(ph) * (0.75 + 0.35 * nz(born * 8.0, sd + 16.0)) * (1.0 - 0.2 * BD0 * grow);
  a *= 1.0 + e; b *= mix(1.0 - e * 0.8, 1.0 / (1.0 + e), BD0);
  o.tw = (nz(born * 7.0, sd + 17.0) * 1.6 + tt * 5.0 * nz(born * 3.0, sd + 18.0)) * con;
  var m = 1.0 + (nz2(born * fr, sd + 20.0) * 0.42 + nz(born * fr * 2.3, sd + 21.0) * 0.16) * R * (0.25 + 0.9 * grow) + (0.12 + 0.25 * W * grow) * surge(born) + 0.2 * W * grow * nz(born * 8.0, 65.0);
  if (BD0 > 0.0) { let slow = (0.12 + 0.25 * W * grow) * surge(born) + 0.2 * W * grow * nz(born * 8.0, 65.0);
    m += BD0 * ((sqrt(1.0 + phSwing(born)) - 1.0) * (0.6 + 0.8 * grow) * max(W, 0.5) - slow);
  }
  let mainC = step(S.m.w, 0.0);
  m = mix(m, select(0.9 + (m - 0.9) * 0.85, 0.9 + (m - 0.9) * 0.6, m < 0.9), mainC);
  if (BD0 > 0.0 && m > 1.1) { m = mix(m, 1.1 + 0.2 * tanh((m - 1.1) / 0.2), BD0 * mainC); }
  if (BD0 > 0.0) { m *= 1.0 + BD0 * mainC * 0.08 * smoothstep(0.3, 0.8, u) * (0.6 - saturate(0.5 + ag)); }
  let br = S.k.y * (1.0 + 0.35 * ag + 0.4 * saturate(LV) * saturate(fan - 1.0) * step(0.01, S.n.w)) * smoothstep(0.35, 1.0, u + 0.15 * nz(born * 5.0, sd + 22.0) + 0.12 * ag);
  let kf = fr * 0.5; let kx = born * kf + 1.8 * nz(born * kf * 0.31, sd + 23.0);
  let ki = floor(kx); let kq = kx - ki - 0.5; let kh = h1(ki, sd + 24.0);
  let knot = pow(max(1.0 - kq * kq * (3.6 + 3.0 * br), 0.0), 0.4) * (1.0 + 0.35 * kh);
  if (PH > 0.0 && S.h.z > 0.0 && U.k6.x > 0.0) {
    let A = S.h.z * exp(min(phGrow(S, tt), 8.0)) * max(1.0 + 0.5 * ag, 0.3) * U.k6.x;
    let px_ = born / S.h.w + 1.3 * nz(born / S.h.w * 0.27, sd + 23.0);
    m *= phNeck(px_, sd + 24.0, A);
  } else {
    m *= mix(1.0, knot, min(saturate(br * (0.6 + 0.8 * h1(floor(kx * 0.34), sd + 25.0))), mix(1.0, 0.55, mainC)));
  }
  var gate = 1.0;
  if (S.m.w > 0.0) {
    gate = smoothstep(S.m.w - 0.1, S.m.w + 0.1, nz2(born * 17.0, sd + 30.0) * 0.6 + 0.5 + mix(0.22, 0.13, BD0) * ag + 0.05 * BD0 + mix(0.18, 0.3, BD0) * LV * nz(born * 3.1, sd + 47.0) + BD0 * phTurn(born, sd));
  }
  if (S.n.w > 0.0) { gate *= smoothstep(S.n.w - 0.12, S.n.w + 0.05, u); }
  o.gate = gate;
  m = max(m, 0.0) * gate;
  o.a = a * m; o.b = b * m;
  o.lobe = (0.12 + 0.08 * U.k4.w) * R * grow; o.lp = born * fr * 2.0 + nz(born * 20.0, sd + 31.0) * 3.0;
  o.round = con; o.rough = saturate((0.25 + 0.85 * grow) * R);
  return o;
}
fn surf(s: SH, th: f32, k: f32) -> vec3f {
  let l = 1.0 + s.lobe * (sin(3.0 * th + s.lp) + 0.6 * sin(2.0 * th - s.lp * 0.7));
  let rim = 1.0 + (1.0 - s.round) * 1.6 * pow(abs(cos(th)), 6.0);
  let p = vec2f(cos(th) * s.a, sin(th) * s.b * rim) * l * k;
  let cs = cos(s.tw); let sn = sin(s.tw);
  return s.c + s.X * (p.x * cs - p.y * sn) + s.Y * (p.x * sn + p.y * cs);
}
`;

const TUBE =
  COMMON_WGSL +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> U: PU;
@group(1) @binding(1) var<storage, read> SS: array<ST>;
@group(1) @binding(2) var probeC: texture_2d_array<f32>;
@group(1) @binding(3) var bg: texture_2d<f32>;
@group(1) @binding(4) var dep: texture_2d<f32>;
@group(1) @binding(5) var detail: texture_2d<f32>;
` +
  HEAD +
  /* wgsl */ `
struct VO {
  @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) tg: vec3f, @location(3) ax: vec3f,
  @location(4) q: vec4f, @location(5) w: vec4f, @location(6) l: vec4f, @location(7) amb: vec4f };

fn crown(ci: u32, f: f32, g: f32, t: f32) -> VO {
  var o: VO; o.pos = vec4f(9.0, 9.0, 0.5, 1.0);
  let H = U.hit[ci % 2u]; if (H.w <= 0.0) { return o; }
  let per = 0.22 + 0.25 * rnd(ci, 77u); let ph = t / per + rnd(ci, 78u); let cyc = floor(ph);
  let age = (ph - cyc) * per;
  let id = pcg(ci * 977u + u32(cyc + 50.0));
  let life = 0.13 + 0.09 * rnd(id, 1u); if (age > life || rnd(id, 2u) > 0.8 * U.k2.y) { return o; }
  let u = age / life; let sd = f32(id % 997u);
  let an0 = rnd(id, 3u) * 6.2832; let span = 0.7 + 1.3 * rnd(id, 4u);
  let an = an0 + (g - 0.5) * span;
  let dir = vec3f(cos(an), 0.0, sin(an));
  let env = sin(3.1416 * pow(u, 0.7));
  let prof = sin(3.1416 * g);
  let teeth = 0.7 + 0.3 * nz(g * 4.0, sd) + 0.12 * nz(g * 11.0, sd + 1.0);
  let hgt = (0.03 + 0.08 * rnd(id, 5u) * rnd(id, 5u) + 0.015) * H.w * env * sqrt(max(prof, 0.0)) * teeth;
  let r0 = (0.018 + 0.02 * rnd(id, 6u)) * H.w + 0.03 * u * H.w;
  let lean = (0.5 + 0.8 * rnd(id, 7u)) * hgt;
  let p = H.xyz + dir * (r0 + lean * f * f) + vec3f(0.0, hgt * f - 0.004, 0.0);
  let n = normalize(dir - vec3f(0.0, 2.0 * lean / max(hgt, 0.005) * f, 0.0));
  o.pos = F.viewProj * vec4f(p, 1.0); o.wp = p; o.n = n; o.tg = vec3f(-dir.z, 0.0, dir.x); o.ax = vec3f(0.0, -1.0, 0.0);
  o.q = vec4f(g * 0.5, f * 0.03, 0.6, 0.5);
  o.w = vec4f(0.75 * smoothstep(0.0, 0.15, u) * (1.0 - smoothstep(0.6, 1.0, u)) * smoothstep(0.0, 0.3, prof) * 0.8, sd, 0.35, 0.02);
  let z = max(-(F.view * vec4f(p, 1.0)).z, 0.05);
  o.l = vec4f(ssvQuick(H.xyz + vec3f(0.0, 0.05, 0.0)), 1.0, 0.9, 2.0 * z / (F.proj[1][1] * F.viewport.y));
  o.amb = vec4f(probeAmbientMean(H.xyz + vec3f(0.0, 0.05, 0.0)).rgb, -1.0);
  return o;
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO; let t = F.camPos.w;
  let ring = vi / ${NR + 1}u; let sd = vi % ${NR + 1}u;
  if (ii >= u32(U.pr.w)) { return crown(ii - u32(U.pr.w), f32(ring) / ${NL}.0, f32(sd) / ${NR}.0, t); }
  let S = SS[ii];
  let f = f32(ring) / ${NL}.0;
  let T = S.o.w + 0.004;
  let tau = mix(-S.n.z, T, f);
  let th = f32(sd) / ${NR}.0 * 6.2831853;
  let s = shape(S, tau, t);
  let z = max(-(F.view * vec4f(s.c, 1.0)).z, 0.05);
  let px = 2.0 * z / (F.proj[1][1] * F.viewport.y);
  let rr = max(sqrt(s.a * s.b), 1e-6);
  let k = clamp(px * 0.85 / rr, 1.0, 4.0);
  let kk = select(1.0, k, rr > 0.0004);
  let dt = 0.0025;
  let s0 = shape(S, tau - dt, t); let s1 = shape(S, tau + dt, t);
  let p = surf(s, th, kk);
  let along = surf(s1, th, kk) - surf(s0, th, kk);
  let around = surf(s, th + 0.2, kk) - surf(s, th - 0.2, kk);
  var n = cross(around, along);
  let outw = p - s.c;
  if (dot(n, n) < 1e-16) { n = outw + s.X * 1e-6; }
  n = normalize(n); if (dot(n, outw) < 0.0) { n = -n; }
  o.pos = F.viewProj * vec4f(p, 1.0); o.wp = p; o.n = n;
  o.tg = normalize(around + s.Y * 1e-9); o.ax = s.T;
  let lead = select(1.0, smoothstep(-S.n.z, -S.n.z * 0.3, tau), S.n.z > 0.0);
  o.q = vec4f(f32(sd) / ${NR}.0, tau, s.rough, s.round);
  o.w = vec4f(pow(1.0 / kk, 0.8) * lead * smoothstep(0.0002, 0.0012, rr) * select(1.0, 1.0 - 0.7 * smoothstep(0.3, 0.6, fract((t - (U.k5.z - 1.0)) / 4.0) * 4.0) * (1.0 - smoothstep(1.4, 2.0, fract((t - (U.k5.z - 1.0)) / 4.0) * 4.0)), U.k5.z > 0.0 && S.s.x < 0.004 && S.m.w <= 0.0), S.s.z, S.k.w, rr);
  let vis = ssvQuick(s.c) * dynShadow(s.c + F.sunDir.xyz * 0.03);
  o.l = vec4f(vis, s.speed, saturate(tau / S.o.w), px);
  o.amb = vec4f(probeAmbientMean(s.c).rgb, S.l.w);
  return o;
}
struct FO { @location(0) c: vec4f, @location(1) m: vec4f };
@fragment fn fs(i: VO) -> FO {
  if (i.w.x < 0.01) { discard; }
  let V = normalize(F.camPos.xyz - i.wp); let I = -V;
  let crownF = i.amb.w < 0.0; var n0 = normalize(i.n); if (crownF && dot(n0, V) < 0.0) { n0 = -n0; }
  let tg = normalize(i.tg); let ax = normalize(i.ax);
  let uv = i.pos.xy * F.viewport.zw;
  let z = dot(i.wp - F.camPos.xyz, F.camFwd.xyz);
  let behind = clamp(sD(uv) - z, 0.0, 6.0);
  let rough = i.q.z; let rnd_ = i.q.w; let seed = i.w.y; let rr = i.w.w;
  let t = F.camPos.w; let tau = i.q.y; let born = t - tau;
  let far = smoothstep(2.5, 6.5, z);
  let L = F.sunDir.xyz; let sun = F.sunColor.rgb * F.skyHorizon.rgb * i.l.x;
  let amb = i.amb.rgb;
  let reps = max(1.0, round(rr * 6.283 * 9.0));
  let soft = max(i.amb.w, 0.0); let along = mix(13.0, 11.0, soft);
  let foot = i.l.w / (0.11 / 256.0);
  let lod = clamp(log2(max(foot, 1.0)) - 0.5, 0.0, 5.0);
  let ag = select(agit(born) * U.k4.y, 0.0, crownF);
  let BD = select(U.k4.w, 0.0, crownF);
  let agb = mix(ag, max(ag, -0.5), saturate(BD * 3.0)) * mix(1.0, 0.85, U.k5.w * U.k6.y);
  let CL = select(U.k6.z * (1.0 - far), 0.0, crownF);
  let amp = (1.0 - 0.3 * CL) * U.k0.z * (0.15 + 0.5 * rough) * (1.0 + 0.35 * agb) * (1.0 + 0.35 * BD * (1.0 - far));
  let up = envAt(normalize(vec3f(V.x * 0.4, 1.0, V.z * 0.4)), 4.0);
  let wide = 0.5 * (envAt(normalize(vec3f(-V.x, 0.7, -V.z)), 4.0) + up);
  let mu = dot(I, L);
  let scat = (mix(amb, wide, 0.5) * 0.9 + sun * (0.03 + 0.12 * pow(saturate(mu), 4.0)));
  var acc = vec3f(0.0); var cov = 0.0; var holes = 0.0;
  let NS = 3;
  for (var j = 0; j < NS; j++) {
    let bj = born + (f32(j) - 1.0) * U.k2.x * (1.0 + soft * 0.5) * (1.0 + 1.3 * U.k5.x * (1.0 - far)) / 3.0;
    let blk = floor(bj * 2.5); let bq = bj * 2.5 - blk;
    let o1 = vec2f(h1(blk, seed), h1(blk, seed + 50.0));
    let base = vec2f(i.q.x * reps, bq * along * 0.4 + tau * 1.5);
    var d1 = det(base + o1, lod);
    if (bq > 0.8) {
      let o2 = vec2f(h1(blk + 1.0, seed), h1(blk + 1.0, seed + 50.0));
      d1 = mix(d1, det(base - vec2f(0.0, along * 0.4) + o2, lod), smoothstep(0.8, 1.0, bq));
    }
    let d2 = det(vec2f(i.q.x * reps * 2.0 + 0.37, bj * along * 2.3 - tau * 3.0) + seed * 0.13, min(lod + 1.0, 5.0));
    let g0 = (d1.xy + d2.xy * (0.5 - 0.25 * CL)) * amp * (0.55 + 0.9 * saturate(d1.w + 0.5));
    let stk = det(vec2f(i.q.x * 3.0 + seed * 0.1, bj * 3.0), lod);
    let g = mix(vec2f(stk.x * 0.5, stk.y * 0.12) * U.k0.z, g0, smoothstep(0.3, 1.0, rnd_));
    var n = normalize(n0 - tg * g.x + ax * g.y);
    var ci = dot(n, V);
    if (ci < 0.03) { n = normalize(n + V * (0.03 - ci)); ci = dot(n, V); }
    ci = saturate(ci);
    let Fr = 0.02 + 0.98 * pow(1.0 - ci, 5.0);
    let R = reflect(I, n);
    var refl = punch(envAt(R, 0.5 + far * 1.5), amb);
    refl = mix(refl, max(refl, wide * 0.35), 0.6 * saturate(BD));
    let inc = acos(ci);
    let dev = 2.0 * (inc - asin(sqrt(max(1.0 - ci * ci, 0.0)) / 1.333)) * mix(0.25, 1.0, rnd_) * U.k1.x;
    let pw = n - V * dot(n, V); let pl = length(pw);
    let pn = pw / max(pl, 1e-4);
    let Td = normalize(I * cos(dev) - pn * sin(dev));
    let tv = toV(Td - I);
    let reach = clamp(behind, 0.05, 1.2) / z * 0.5 * vec2f(F.proj[0][0], -F.proj[1][1]);
    let suv = uv + tv.xy * reach;
    let scr = textureSampleLevel(bg, linSamp, clamp(suv, vec2f(0.002), vec2f(0.998)), clamp(0.5 + behind * rough * 2.0, 0.0, 3.0)).rgb;
    let wEnv = smoothstep(0.12, 0.5, dev) * smoothstep(0.03, 0.25, behind);
    let tr = mix(scr, punch(envAt(Td, 1.0 + far * 1.5), amb), wEnv);
    let F2 = saturate(Fr * 1.6 * U.k0.w + (0.05 * rough + 0.08 * (1.0 - rnd_)) * U.k0.w);
    var c = mix(tr * vec3f(0.96, 0.99, 0.98), refl * U.k0.w * (1.0 + 0.3 * CL), F2);
    let facet = smoothstep(0.1, 0.7, d1.z + d2.z * 0.6 + (d1.w) * 0.3);
    c += wide * facet * (0.03 + 0.3 * far * U.k1.z) * rough * max(1.0 + 0.8 * agb, 0.2);
    let fleck = smoothstep(0.25, 0.75, d2.z + d1.z * 0.7 + stk.w * 0.4);
    c += wide * fleck * 0.16 * (1.0 - 0.6 * CL) * BD * (0.35 + 0.65 * rough) * (1.0 + 0.4 * agb);
    let air = saturate(i.w.z * U.k1.y * (1.0 - 0.4 * CL) * (1.0 + 0.6 * BD) * max(1.0 + 0.7 * agb, 0.2) * 0.8 * smoothstep(0.0, 0.7, d1.w + d2.z * 0.6 + stk.z * 0.5) * smoothstep(0.15, 0.9, i.l.z));
    c = mix(c, scat, saturate(air + far * 0.1 * U.k1.z * (0.4 + facet)));
    let h = normalize(L + V);
    let sp = min(D_GGX(saturate(dot(n, h)), 0.06) * 0.02 * 0.25, 6.0) * step(0.0, dot(n, L));
    c += sun * sp * U.k1.w;
    acc += c; cov += 1.0; holes += smoothstep(-0.6, 0.3, d1.w + stk.w * 0.6);
  }
  var col = acc / cov;
  col = col / (1.0 + luma(col) / (luma(amb) * 40.0 + 2.0));
  let edge = select(saturate(dot(n0, V) / (0.28 + 0.12 * BD)), 1.0, crownF);
  let a = saturate(i.w.x * mix(0.55 - 0.15 * BD, 1.0, edge) * mix(0.92, 1.0, far) * mix(1.0, 0.75 - 0.15 * BD * (1.0 - far) + (0.25 + 0.15 * BD * (1.0 - far)) * holes / cov, soft * rough));
  var o: FO; o.c = vec4f(min(col, vec3f(200.0)) * a, a); o.m = vec4f(a * U.k3.w);
  if (crownF) { let k = 0.45 + 0.55 * holes / cov; o.c *= k; }
  return o;
}`;

const SPRAY = /* wgsl */ `
struct VO { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) c: vec4f, @location(2) s: vec4f, @location(3) l: vec4f, @location(4) e: vec4f, @location(5) k: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO; o.pos = vec4f(9.0, 9.0, 0.5, 1.0);
  let t = F.camPos.w;
  var c: vec3f; var vel: vec3f; var r: f32; var w = 1.0; var seed = 0.5; var air = 0.0; var blur = 1.0; var keep = 0.0; var lit = 0.0;
  let ne = u32(U.k3.x); let nx = u32(U.k3.y);
  if (ii < ne) {
    let A = E[ii * 4u]; let B = E[ii * 4u + 1u]; let C = E[ii * 4u + 2u]; let D = E[ii * 4u + 3u];
    let per = A.w; let ph = t / per + C.x; let cyc = floor(ph); let age = (ph - cyc) * per;
    let gid = pcg(u32(C.z) * 7919u + u32(cyc + 100.0)); let id = pcg(ii * 131u + u32(cyc + 100.0));
    let t0 = t - age; seed = rnd(id, 9u);
    //
    r = B.w * 0.75 * clamp(-log(max(rnd(id, 4u) * rnd(id, 14u) * rnd(id, 15u), 1e-6)) / 3.0, 0.3, 2.4);
    if (C.y < 0.5) {
      //
      let S = SS[u32(C.w)]; let T = S.o.w;
      let rel = T * (D.x + D.y * rnd(gid, 1u));
      if (age < rel || age > T) { return o; }
      if (rnd(gid, 2u) > D.z * U.k2.y) { return o; }
      let s = shape(S, rel, t0 + rel);
      let an = rnd(gid, 3u) * 6.2832 + (rnd(id, 1u) - 0.5) * 0.8;
      let dir = s.X * cos(an) + s.Y * sin(an);
      let kick = dir * (0.03 + 0.16 * rnd(gid, 4u) * rnd(gid, 5u) + 0.05 * rnd(id, 2u)) * max(1.0 + 0.8 * U.k4.y * (0.3 + agit(t0)), 0.3);
      let v0 = S.v.xyz - vec3f(0.0, 9.81 * rel, 0.0) + kick;
      let lag = (rnd(id, 3u) - 0.3) * 0.012;
      let a2 = max(age - rel - lag, 0.0);
      c = s.c + dir * s.a * 0.8 + v0 * a2 - vec3f(0.0, 4.905 * a2 * a2, 0.0); vel = v0 - vec3f(0.0, 9.81 * a2, 0.0);
      w = smoothstep(0.0, 0.03, a2);
    } else {
      //
      let heavy = D.w; let BU = U.k4.z; let S = SS[u32(C.w)];
      let bb = t0 - S.o.w; let ag = agit(bb);
      let pw = max(0.55 + 0.9 * rnd(gid, 1u) * rnd(gid, 1u) + 0.4 * surge(bb) + 0.45 * BU * ag, 0.15);
      if (rnd(gid, 2u) > D.z * U.k2.y * (0.5 + pw * 0.6)) { return o; }
      //
      let pref = nz(t0 * 1.7, 81.0) * 5.0 + nz(t0 * 4.3, 82.0) * 1.5;
      let an = mix(rnd(gid, 3u) * 6.2832, pref + (rnd(gid, 3u) - 0.5) * 3.6, saturate(BU) * step(rnd(gid, 6u), 0.7)) + (rnd(id, 1u) - 0.5) * mix(mix(6.2832, 3.0, saturate(BU)), 1.8, heavy);
      let hd = normalize(vec3f(S.v.x, 0.0, S.v.z) + vec3f(1e-5, 0.0, 0.0)); let ln = leanAt(bb) * S.o.w * saturate(BU);
      //
      let nr = (1.0 - smoothstep(3.0, 5.5, distance(F.camPos.xyz, A.xyz))) * step(A.y, 0.5);
      if (rnd(id, 21u) < 0.4 * nr) { return o; }
      let up = B.y * (0.45 + 0.75 * rnd(id, 2u)) * (0.7 + 0.45 * pw) * (1.0 - 0.22 * nr);
      lit = 0.25 * heavy;
      let outv = B.x * (0.3 + 1.1 * rnd(id, 3u)) * (1.0 - 0.2 * nr);
      w = 1.0 - nr * 0.5 * rnd(id, 22u); blur = 1.0 + 1.2 * nr; lit *= 1.0 - nr;
      let a2 = age - rnd(id, 7u) * 0.03;
      let life = 2.0 * up / 9.81;
      if (a2 < 0.0 || a2 > life) { return o; }
      let dir = vec3f(cos(an), 0.0, sin(an));
      let v0 = dir * outv + vec3f(D.x, up, D.y);
      c = A.xyz + vec3f(S.l.x, 0.0, S.l.y) * ln.x + hd * ln.y + dir * (0.008 + B.z * rnd(id, 8u)) + v0 * a2 - vec3f(0.0, 4.905 * a2 * a2, 0.0);
      vel = v0 - vec3f(0.0, 9.81 * a2, 0.0);
      air = 0.25 * (1.0 - a2 / life);
    }
  } else if (ii < ne + nx) {
    let k = (ii - ne) * 3u; let A = Xp[k]; let B = Xp[k + 1u]; let C = Xp[k + 2u];
    c = A.xyz; r = A.w; vel = B.xyz; w = B.w; air = C.x; blur = C.z;
    seed = fract(sin(dot(floor(B.xz * 20.0), vec2f(12.9898, 78.233))) * 43758.5453);
  } else {
    let k = (ii - ne - nx) * 2u; let A = Dr[k]; let B = Dr[k + 1u];
    c = A.xyz; r = A.w * 1.1; vel = B.xyz; w = B.w; seed = fract(A.w * 91731.7);
    //
    let RO = U.k5.y;
    if (U.k5.z > 0.0 && distance(c.xz, vec2f(-1.40, -2.6)) < 0.45 && c.y < 0.95) {
      let fall = smoothstep(0.6, 1.5, -vel.y);
      if (c.y > 0.42 && c.z < -2.7 && -vel.y > 1.0 && vel.z > 0.3) { w = min(B.w, 1.0) * 0.6 * step(0.6, fract(A.w * 91731.7)); r = A.w * 0.8; lit = 0.3; }   //
      else {
        //
        r = A.w * mix(1.0, 0.85, fall); w = min(B.w, 1.0) * mix(0.9, 0.8, fall);
        blur = mix(1.0, 0.9, fall); lit = 0.35 * fall;
        //
        let hs = fract(A.w * 91731.7);
        w *= mix(1.0, 0.35 + 0.75 * smoothstep(0.4, 0.8, hs), fall);
      }
    } else if (RO > 0.0 && c.y < 0.45 && distance(c.xz, vec2f(-1.40, -2.42)) < 0.22) {
      let fall = smoothstep(0.7, 1.4, -vel.y);
      r = A.w * mix(1.1, 1.3, RO * fall); w = min(B.w * (1.0 + 0.3 * RO), 1.2);
      blur = 1.0 + 1.2 * RO * fall; keep = 0.5 * RO * fall; lit = 0.5 * RO * fall;
      seed = fract(sin(dot(floor(vel.xz * 9.0), vec2f(12.9898, 78.233))) * 43758.5453);
    }
  }
  let vc = (F.view * vec4f(c, 1.0)).xyz; let z = -vc.z;
  if (z < 0.1 || r <= 0.0 || w <= 0.0) { return o; }
  let px = 2.0 * z / (F.proj[1][1] * F.viewport.y);
  let R = max(r, px * 0.8);
  var cover = min(1.0, pow(r / R, mix(1.3, 0.6, smoothstep(3.0, 6.0, z))) * 1.2);
  let vv = toV(vel).xy; let sp = length(vv);
  let ax = select(vec2f(0.0, 1.0), vv / max(sp, 1e-4), sp > 1e-3);
  let sw = min(0.5 * sp * U.k2.x * 1.6 * blur, R * 7.0);
  cover *= pow(R / (R + sw * 1.27), 0.55 * (1.0 - keep));
  var cs = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  let q = cs[vi] * vec2f(1.0, 1.0 + sw / R); let side = vec2f(ax.y, -ax.x);
  o.pos = F.proj * vec4f(vc + vec3f((side * q.x + ax * q.y) * R, 0.0), 1.0);
  o.q = q; o.c = vec4f(vc, R); o.s = vec4f(cover * w, sw / R, ax);
  let vis = ssvQuick(c) * dynShadow(c + F.sunDir.xyz * 0.03);
  let V = normalize(F.camPos.xyz - c);
  let amb = probeAmbientMean(c).rgb;
  //
  let ja = seed * 6.2832;
  let look = envAt(normalize(vec3f(-V.x + cos(ja) * 0.8, 0.25 + fract(seed * 7.7) * 1.1, -V.z + sin(ja) * 0.8)), 3.0);
  let sky = envAt(normalize(vec3f(V.x * 0.5, 1.0, V.z * 0.5)), 4.0);
  let vary = mix(0.15 + 2.0 * pow(fract(seed * 13.1), 3.0), 0.9 + 0.6 * fract(seed * 13.1), saturate(lit));
  let flick = 0.65 + 0.35 * sin(t * 60.0 + seed * 300.0);
  let mu = dot(-V, F.sunDir.xyz);
  let sun = F.sunColor.rgb * F.skyHorizon.rgb * vis;
  let gl = step(0.88, fract(seed * 3.3)) * flick;
  let ss = sun * ((0.004 + 0.05 * pow(saturate(mu), 5.0)) * vary + 0.04 * gl + air * 0.05);
  o.l = vec4f(mix(look, sky, 0.35 + 0.3 * lit) * vary * U.k2.z + ss / (1.0 + luma(ss) / (luma(amb) * 6.0 + 0.2)), air);
  o.e = vec4f(amb, px / R);
  o.k = vec4f(sky * U.k2.z, seed);
  return o;
}
struct FO { @location(0) c: vec4f, @location(1) m: vec4f };
@fragment fn fs(i: VO) -> FO {
  let uv = i.pos.xy * F.viewport.zw; let z = -i.c.z; let R = i.c.w;
  let sw = i.s.y; let ax = i.s.zw; let side = vec2f(ax.y, -ax.x);
  let q = vec2f(i.q.x, i.q.y - clamp(i.q.y, -sw, sw)); let d = length(q);
  if (d > 1.0) { discard; }
  let sz = sD(uv); if (sz < z - R) { discard; }
  let moving = saturate(sw / 1.5);
  let h = sqrt(max(1.0 - d * d, 0.0));
  let back = textureSampleLevel(bg, linSamp, uv, 2.0).rgb;
  var col = mix(back, i.l.rgb, 0.7);
  var alpha = 0.55 * saturate(h * 1.3);
  let fine = 1.0 - smoothstep(0.25, 0.6, i.e.w);
  if (fine > 0.0) {
    let sv = side * q.x + ax * q.y;
    let tr = textureSampleLevel(bg, linSamp, uv - sv * vec2f(0.03, -0.03), 2.0).rgb;
    let hc = q - vec2f(0.3, 0.35 * (1.0 - moving));
    let spot = exp(-dot(hc, hc) / (0.06 + i.e.w * i.e.w));
    let c2 = tr * mix(0.55, 1.05, h) + i.l.rgb * (0.25 + 0.4 * (1.0 - h)) + i.k.rgb * spot * (0.4 + 1.4 * fract(i.k.w * 5.3));
    col = mix(col, c2, fine * (1.0 - i.l.w));
    alpha = mix(alpha, 0.7 * saturate((1.0 - d) / max(i.e.w, 0.1)), fine * (1.0 - moving * 0.6));
  }
  col = mix(col, i.e.rgb * 0.6 + i.l.rgb * 0.5, saturate(i.l.w));
  let along = i.q.y / (sw + 1.0);
  let ends = mix(1.0, (1.0 - smoothstep(0.4, 1.0, abs(along))) * (0.75 + 0.25 * sin(along * 5.0 + i.k.w * 40.0)), moving);
  let capL = luma(i.e.rgb) * 16.0 + 0.6; col /= 1.0 + luma(col) / capL;
  let a = saturate(i.s.x * alpha * ends * saturate((sz - z) / 0.01 + 0.5));
  var o: FO; o.c = vec4f(col * a, a); o.m = vec4f(saturate(a * 2.5) * U.k3.w); return o;
}`;

const RESOLVE =
  PU_(0) +
  PB_(['src', 'mask', 'J:vec4f']) +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let sp = i.uv * P.res.xy + J.xy; let base = vec2i(floor(sp)); let mx = vec2i(P.res.xy) - 1;
  var m = 0.0;
  for (var k = 0; k < 9; k++) {
    let o = vec2i(k % 3 - 1, k / 3 - 1);
    m = max(m, textureLoad(mask, clamp(base + o, vec2i(0), mx), 0).r * select(0.8, 1.0, k == 4));
  }
  if (m <= 0.004) { discard; }
  var acc = vec3f(0.0); var ws = 0.0;
  for (var k = 0; k < 9; k++) {
    let q = base + vec2i(k % 3 - 1, k / 3 - 1); let d = vec2f(q) + 0.5 - sp; let w = exp(-2.6 * dot(d, d));
    let c = textureLoad(src, clamp(q, vec2i(0), mx), 0).rgb; acc += c / (1.0 + lum(c)) * w; ws += w;
  }
  acc /= ws; let c = acc / max(1.0 - lum(acc), 0.02);
  return vec4f(c * m, m);
}`;

const pcg = (v) => {
  const s = (Math.imul(v, 747796405) + 2891336453) >>> 0;
  const w = Math.imul((s >>> ((s >>> 28) + 4)) ^ s, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
};
const h1 = (i, s) => (pcg((Math.imul(i, 1597334677) ^ Math.imul(s, 3812015801)) >>> 0) >>> 8) / 16777216;
const nz = (x, s) => {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * (3 - 2 * f);
  return (h1(i, s) * (1 - u) + h1(i + 1, s) * u) * 2 - 1;
};
const agit = (b) => Math.max(-1.2, Math.min(1.2, nz(b * 1.9, 71) * 0.9 + nz(b * 5.3, 72) * 0.8 + nz(b * 12, 73) * 0.4));

export function entrain(b, K = POUR_TUNE) {
  const LV = K.live,
    ag = agit(b) * LV,
    fr = 0.5 / 0.0165,
    W = K.wander;
  const R = 1.05 * K.rough * (0.55 + 0.9 * (nz(b * 9, 40) * 0.5 + 0.5)) * (1 + 0.3 * ag);
  let m = 0;
  for (let i = 0; i < 6; i++) {
    const q = b - i * 0.012;
    const c = (nz(q * fr, 20) * 0.68 + nz(q * fr * 2.17 + 3.1, 121) * 0.42) * 0.42 + nz(q * fr * 2.3, 21) * 0.16;
    m = Math.max(
      m,
      Math.abs(
        c * R * 1.15 * 0.85 +
          (0.12 + 0.25 * W) * (nz(q * 3.1, 7) * 0.6 + nz(q * 11.3, 8) * 0.4) +
          0.2 * W * nz(q * 8, 65),
      ),
    );
  }
  const x = Math.min(m * 0.6, 1);
  return Math.min(3, 2 * x + x * x);
}

function strands(streams, K) {
  const out = [],
    mains = [];
  const add = (o) => {
    out.push(o);
    return out.length - 1;
  };
  let seed = 3;
  for (const S of streams) {
    const hl = Math.hypot(S.v0[0], S.v0[2]) || 1,
      dx = S.v0[0] / hl,
      dz = S.v0[2] / hl,
      sx = -dz,
      sz = dx;
    const at = (o, f = 0) => [S.from[0] + sx * o + dx * f, S.from[1], S.from[2] + sz * o + dz * f];
    const drift = (o, f) => [sx * o + dx * f, 0, sz * o + dz * f];
    const base = {
      from: S.from,
      v0: S.v0,
      T: S.time,
      rough: 1,
      brk: 0.3,
      sway: 0.02,
      air: 0.15,
      drift: [0, 0, 0],
      gate: 0,
      om: 30,
      osc: 0.25,
      lead: 0,
      em: 0,
      con: 0.25,
      ax: S.axis || [sx, sz],
      flare: 0.012,
      soft: 0,
    };
    const [ax0, az0] = base.ax;
    const along = (o) => [S.from[0] + ax0 * o, S.from[1], S.from[2] + az0 * o];
    const put = (o) => add({ ...base, seed: (seed += 7), ...o });
    if (S.width > 0.06) {
      const w = S.width * 0.5;
      if (K.style === 1) {
        const m = put({
          w0: w,
          th0: 0.009,
          r: 0.0165,
          con: 0.32,
          rough: 1.05,
          brk: 0.3,
          air: 0.2,
          om: 30,
          osc: 0.3,
          lead: 0.03,
          sway: 0.02,
          flare: 0.03,
          soft: 1,
        });
        mains.push({ S, m, big: true });
        const L = [
          [-0.7, 0.008, 0.12, -0.12, 0.04, 0.3],
          [0.65, 0.009, 0.15, 0.11, -0.03, 0.28],
          [-0.2, 0.0065, 0.35, -0.03, 0.14, 0.35],
          [0.3, 0.006, 0.4, 0.05, -0.12, 0.4],
          [-0.9, 0.005, 0.3, -0.16, -0.05, 0.45],
          [0.9, 0.0055, 0.45, 0.15, 0.08, 0.45],
          [0.1, 0.007, 0.5, 0.12, 0.12, 0.4],
        ];
        for (const [x, r, em, o, f, gate] of L)
          put({
            from: along(x * w * 0.35),
            w0: r * 1.5,
            th0: r,
            r: r * 1.1,
            con: 0.2,
            rough: 1.15,
            brk: gate < 0.31 ? 0.9 : 1.1,
            air: 0.21,
            om: 70,
            osc: 0.25,
            drift: drift(o * (gate < 0.31 ? 0.8 : 1), f * (gate < 0.31 ? 0.8 : 1)),
            em,
            gate: gate < 0.31 ? gate - 0.06 : gate + 0.02,
            sway: 0.02,
            flare: 0.03,
            soft: 1,
          });
      } else {
        const m = put({
          w0: w,
          th0: 0.007,
          r: 0.0165,
          con: 0.3,
          rough: 1.0,
          brk: 0.45,
          air: 0.16,
          om: 26,
          osc: 0.3,
          lead: 0.03,
          ax: S.axis || [sx, sz],
          sway: 0.022,
        });
        mains.push({ S, m, big: true });
        put({
          w0: 0.004,
          th0: 0.004,
          r: 0.0045,
          con: 0.1,
          rough: 1.3,
          brk: 1.0,
          air: 0.12,
          om: 90,
          osc: 0.2,
          drift: drift(0.07, 0.03),
          em: 0.4,
          gate: 0.45,
          sway: 0.022,
        });
        put({
          w0: 0.004,
          th0: 0.004,
          r: 0.0038,
          con: 0.1,
          rough: 1.3,
          brk: 1.1,
          air: 0.12,
          om: 90,
          osc: 0.2,
          drift: drift(-0.06, 0.06),
          em: 0.48,
          gate: 0.5,
          sway: 0.022,
        });
        put({
          w0: 0.004,
          th0: 0.004,
          r: 0.005,
          con: 0.1,
          rough: 1.2,
          brk: 0.9,
          air: 0.12,
          om: 80,
          osc: 0.2,
          drift: drift(0.02, -0.07),
          em: 0.5,
          gate: 0.5,
          sway: 0.022,
        });
      }
    } else if (S.width > 0.02) {
      const r = S.width * 0.5;
      const B = K.style === 1;
      const m = put({
        w0: r * 0.95,
        th0: r * 0.9,
        r: r * (B ? 0.85 : 0.8),
        con: 0.3,
        rough: 1.1,
        brk: B ? 0.5 : 0.3,
        air: 0.18,
        om: 40,
        osc: 0.25,
        sway: 0.025,
        flare: B ? 0.025 : 0.012,
        soft: B ? 1 : 0,
      });
      if (B) {
        put({
          w0: 0.006,
          th0: 0.006,
          r: 0.0055,
          con: 0.1,
          rough: 1.3,
          brk: 1.0,
          air: 0.16,
          drift: drift(0.08, 0.1),
          em: 0.35,
          gate: 0.35,
          flare: 0.025,
          soft: 1,
        });
        put({
          w0: 0.006,
          th0: 0.006,
          r: 0.005,
          con: 0.1,
          rough: 1.3,
          brk: 1.0,
          air: 0.16,
          drift: drift(-0.09, 0.02),
          em: 0.4,
          gate: 0.4,
          flare: 0.025,
          soft: 1,
        });
      }
      mains.push({ S, m, big: false });
      put({
        w0: 0.004,
        th0: 0.004,
        r: 0.003,
        con: 0.1,
        rough: 1.3,
        brk: 1.1,
        air: 0.1,
        drift: drift(0.06, 0.05),
        em: 0.45,
        gate: 0.5,
      });
      put({
        w0: 0.004,
        th0: 0.004,
        r: 0.0028,
        con: 0.1,
        rough: 1.3,
        brk: 1.1,
        air: 0.1,
        drift: drift(-0.06, -0.02),
        em: 0.5,
        gate: 0.55,
      });
    } else {
      if (K.thread > 0)
        put({
          w0: 0.004,
          th0: 0.003,
          r: 0.0034,
          con: 0.1,
          rough: 1.3,
          brk: 1.0,
          air: 0.12,
          om: 90,
          osc: 0.2,
          sway: 0.02,
          gate: 0,
          soft: 0.5,
        });
      else
        put({
          w0: S.width * 0.35,
          th0: 0.004,
          r: 0.003,
          con: 0.1,
          rough: 1.3,
          brk: 1.5,
          air: 0.08,
          om: 90,
          osc: 0.2,
          sway: 0.02,
          gate: 0.5,
        });
    }
  }
  if (K.phys > 0 && K.style === 1) PHY.attach(out, mains);
  return { out: out.slice(0, MAXS), mains };
}

export class Pour {
  constructor(r, streams, maxDrops) {
    this.r = r;
    const d = (this.d = r.device);
    const K = (this.tune = pourTune(r.opts.tune || {}));
    const { out, mains } = strands(streams, K);
    this.strands = out;
    const order = out.map((s, i) => i).sort((a, b) => out[a].r - out[b].r),
      remap = [];
    order.forEach((i, j) => (remap[i] = j));
    const A = new Float32Array(Math.max(1, out.length) * STRIDE * 4);
    order.forEach((i, j) => {
      const s = out[i];
      A.set(
        [
          ...s.from,
          s.T,
          ...s.v0,
          s.w0,
          s.r,
          s.th0,
          s.seed,
          s.con,
          s.rough,
          s.brk,
          s.sway,
          s.air,
          ...s.drift,
          s.gate,
          s.om,
          s.osc,
          s.lead,
          s.em,
          ...s.ax,
          s.flare,
          s.soft,
          ...(s.ph || [0, 0, 0, 1]),
        ],
        j * STRIDE * 4,
      );
    });
    this.sb = buffer(d, A, GPUBufferUsage.STORAGE, 'pourStrands');
    let sd = 4242;
    const rnd = () => {
      sd = (sd * 1664525 + 1013904223) >>> 0;
      return sd / 4294967296;
    };
    const E = [];
    let g = 1;
    for (const { S, m, big } of mains) {
      const hit = S.to || [
        S.from[0] + S.v0[0] * S.time,
        S.from[1] + S.v0[1] * S.time - 4.905 * S.time ** 2,
        S.from[2] + S.v0[2] * S.time,
      ];
      const groups = (n, per, f) => {
        for (let i = 0; i < n; i++) {
          const ph = rnd();
          g++;
          for (let k = 0; k < per; k++) f(ph, g);
        }
      };
      groups((big ? 50 : 25) * (K.style === 1 ? 2 : 1), 3, (ph, g) =>
        E.push(0, 0, 0, S.time, 0, 0, 0, 0.0025, ph, 0, g, remap[m], 0.45, 0.35, 0.8, 0),
      );
      const fx = S.v0[0] * 0.3,
        fz = S.v0[2] * 0.3,
        y = hit[1] + 0.004;
      groups(big ? 160 : 40, 4, (ph, g) =>
        E.push(
          hit[0],
          y,
          hit[2],
          0.5,
          big ? 1.0 : 0.6,
          big ? 1.45 : 0.85,
          0.05,
          0.0023,
          ph,
          1,
          g,
          remap[m],
          fx,
          fz,
          0.7,
          0.3,
        ),
      );
      groups(big ? 30 : 8, 20, (ph, g) =>
        E.push(
          hit[0],
          y,
          hit[2],
          0.9,
          big ? 1.25 : 0.7,
          big ? 1.7 : 1.1,
          0.02,
          0.0029,
          ph,
          1,
          g,
          remap[m],
          fx,
          fz,
          0.4,
          1,
        ),
      );
    }
    for (let i = 0; i < E.length; i += 16) if (E[i + 15] === 1) E[i + 3] = 0.7 + ((E[i + 10] * 0.618) % 1) * 0.9;
    this.ne = E.length / 16;
    this.eb = buffer(d, new Float32Array(E.length ? E : new Array(16).fill(0)), GPUBufferUsage.STORAGE, 'pourSpray');
    this.nd = 0;
    this.nx = 0;
    this.db = d.createBuffer({
      size: Math.max(1, maxDrops) * 32,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.xb = d.createBuffer({ size: 48, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.u = new Float32Array(40);
    this.ub = ubuf(d, 160);
    this.core = out.find((s) => s.info?.core && s.info.big);
    mains.slice(0, 2).forEach(({ S, big }, i) => {
      const h = S.to || [
        S.from[0] + S.v0[0] * S.time,
        S.from[1] + S.v0[1] * S.time - 4.905 * S.time ** 2,
        S.from[2] + S.v0[2] * S.time,
      ];
      this.u.set([...h, big ? 1.3 : 0.9], 20 + i * 4);
    });
    const idx = new Uint16Array(NL * NR * 6);
    let q = 0;
    for (let i = 0; i < NL; i++)
      for (let j = 0; j < NR; j++) {
        const a = i * (NR + 1) + j,
          b = a + NR + 1;
        idx.set([a, a + 1, b, b, a + 1, b + 1], q);
        q += 6;
      }
    this.ib = buffer(d, idx, GPUBufferUsage.INDEX);
    this.ni = idx.length;
    this.detail = makeDetail(d);
    this.dv = this.detail.createView();
    const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
    this.bl = d.createBindGroupLayout({
      entries: [
        { buffer: {} },
        { buffer: { type: 'read-only-storage' } },
        { texture: { viewDimension: '2d-array' } },
        { texture: {} },
        { texture: {} },
        { texture: {} },
      ].map((e, binding) => ({ binding, visibility: VF, ...e })),
    });
    const MAXB = {
      color: { srcFactor: 'one', dstFactor: 'one', operation: 'max' },
      alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'max' },
    };
    const mod = shader(d, 'diagnostic(off, derivative_uniformity);\n' + TUBE, 'pourTube');
    const mkP = (cullMode, w) =>
      d.createRenderPipelineAsync({
        label: 'pourTube',
        layout: d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, this.bl] }),
        vertex: { module: mod, entryPoint: 'vs' },
        fragment: {
          module: mod,
          entryPoint: 'fs',
          targets: [
            { format: 'rgba16float', blend: OVER },
            { format: 'r8unorm', blend: MAXB },
          ],
        },
        primitive: { topology: 'triangle-list', cullMode, frontFace: 'ccw' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: w, depthCompare: 'greater' },
      });
    const ready = Promise.all([
      mkP('back', true).then((p) => (this.pipe = p)),
      mkP('none', false).then((p) => (this.pipe2 = p)),
    ]).catch((e) => console.error('error pourTube: ' + e.message));
    r.post.ready = Promise.all([r.post.ready, ready]);
    this.P = pass(
      r,
      'pourSpray',
      [
        'u:U:PU',
        's:SS:array<ST>',
        'a:probeC',
        't:bg',
        't:dep',
        't:detail',
        's:E:array<vec4f>',
        's:Xp:array<vec4f>',
        's:Dr:array<vec4f>',
      ],
      SPRAY,
      { head: HEAD, vs: 'vs', blend: OVER, fmt: ['rgba16float', 'r8unorm'] },
    );
    if (r.post?.mk && r.post.P?.taau) {
      r.post.mk('wtrResolve', RESOLVE, 'rgba16float', {
        color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
        alpha: { srcFactor: 'zero', dstFactor: 'one' },
      });
      r.post.ready = Promise.all([r.post.ready, ...r.post.jobs.slice(-1)]);
    }
    this.rip = { ...RIP_TUNE };
    for (const n in this.rip) if (r.opts.tune?.['rip_' + n] !== undefined) this.rip[n] = +r.opts.tune['rip_' + n];
    this.ripBuf = r.ext?.find((e) => e.binding === 31)?.resource.buffer;
    this.pushRip();
    const M = mains[0]?.S;
    if (M) {
      const hl = Math.hypot(M.v0[0], M.v0[2]) || 1,
        B = (mains[1] || mains[0]).S;
      this.at = [
        B.from[0] + (B.v0[0] / (Math.hypot(B.v0[0], B.v0[2]) || 1)) * 0.25,
        (B.from[1] + (B.to ? B.to[1] : B.from[1] - 1)) / 2 + 0.2,
        B.from[2] + (B.v0[2] / (Math.hypot(B.v0[0], B.v0[2]) || 1)) * 0.25,
      ];
    }
    spdPour(this, { TUBE, NL, NR, OVER, E });
  }
  corrugation(t) {
    return this.core ? PHY.arrival(this.core, t) : null;
  }
  drive(imp) {
    const arr = imp.arrival.bind(imp),
      prep = imp.prepare.bind(imp);
    const mean = (this.airMean ||= (() => {
      let s = 0;
      for (let i = 0; i < 200; i++) s += entrain(i * 0.137, this.tune);
      return s / 200;
    })());
    this.air = (t) => entrain(t - imp.travel, this.tune);
    if (this.core) imp.corrugation = (t) => this.corrugation(t);
    imp.arrival = (t) =>
      Math.max(
        0.1,
        arr(t) *
          Math.max(
            0.4,
            Math.min(1.8, 1 + 1.3 * (this.air(t) / mean - 1) + 0.2 * this.tune.burst * agit(t - imp.travel)),
          ),
      );
    imp.prepare = (enc) => {
      const k = imp.tune,
        t = this.r.frameData[139],
        B = this.tune.burst;
      const a = Math.max(-1.2, Math.min(1.2, 2.5 * (((this.air(t - 0.05) + this.air(t - 0.2)) * 0.5) / mean - 1))) * B;
      const f0 = k.froth,
        s0 = k.scale,
        c0 = k.churn,
        h0 = k.height;
      k.froth = f0 * Math.max(0.5, 1 + 0.5 * a);
      k.scale = s0 * Math.max(0.7, 1 + 0.25 * a);
      k.churn = c0 * Math.max(0.4, 1 + 0.5 * a);
      k.height = h0 * Math.max(0.7, 1 + 0.25 * a);
      try {
        prep(enc);
      } finally {
        k.froth = f0;
        k.scale = s0;
        k.churn = c0;
        k.height = h0;
      }
    };
  }
  pushRip() {
    if (this.ripBuf)
      this.d.queue.writeBuffer(this.ripBuf, 0, new Float32Array(Object.keys(RIP_TUNE).map((n) => this.rip[n])));
  }
  async capture() {
    if (!this.at || !this.r.renderView) return;
    this.probe = await captureProbes(this.r, [this.at], { size: 512, face: 256, near: 0.15, gain: 1.0 });
  }
  setExtra(max) {
    this.xb.destroy();
    this.xb = this.d.createBuffer({
      size: Math.max(1, max) * 48,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
  }
  setExtraData(X, n) {
    this.nx = n;
    if (n) this.d.queue.writeBuffer(this.xb, 0, X, 0, n * 12);
  }
  setDrops(D, n) {
    this.nd = n;
    if (n) this.d.queue.writeBuffer(this.db, 0, D, 0, n * 8);
  }
  rect() {
    const M = this.r.viewProj;
    if (!this.box) {
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (const s of this.strands)
        for (const t of [0, s.T]) {
          const p = [s.from[0] + s.v0[0] * t, s.from[1] + s.v0[1] * t - 4.905 * t * t, s.from[2] + s.v0[2] * t];
          for (let k = 0; k < 3; k++) {
            lo[k] = Math.min(lo[k], p[k] - 0.5);
            hi[k] = Math.max(hi[k], p[k] + 0.5);
          }
        }
      this.box = [lo, hi];
    }
    let x0 = 1,
      y0 = 1,
      x1 = -1,
      y1 = -1,
      back = 0;
    for (let i = 0; i < 8; i++) {
      const [x, y, z] = [0, 1, 2].map((k) => this.box[(i >> k) & 1][k]);
      const w = M[3] * x + M[7] * y + M[11] * z + M[15];
      if (w < 0.05) {
        back++;
        continue;
      }
      const cx = (M[0] * x + M[4] * y + M[8] * z + M[12]) / w,
        cy = (M[1] * x + M[5] * y + M[9] * z + M[13]) / w;
      x0 = Math.min(x0, cx);
      x1 = Math.max(x1, cx);
      y0 = Math.min(y0, cy);
      y1 = Math.max(y1, cy);
    }
    if (back === 8) return null;
    if (back) return [0, 0, 1, 1];
    if (x1 < -1 || x0 > 1 || y1 < -1 || y0 > 1) return null;
    const c = (v) => Math.min(1, Math.max(0, v));
    return [c(x0 * 0.5 + 0.5), c(0.5 - y1 * 0.5), c(x1 * 0.5 + 0.5), c(0.5 - y0 * 0.5)];
  }
  draw(enc) {
    const r = this.r;
    if (!this.pipe || !this.probe || !this.P.pipe) return;
    const box = this.rect();
    if (!box && !this.nd && !this.nx) return;
    this.sc = box;
    const K = this.tune;
    this.u.set([
      K.width,
      K.rough,
      K.crinkle,
      K.refl,
      K.trans,
      K.air,
      K.far,
      K.glint,
      K.exp,
      K.spray,
      K.spark,
      K.env,
      this.ne,
      this.nx,
      this.nd,
      K.react,
      ...this.at,
      this.strands.length,
    ]);
    this.u[28] = K.wander;
    this.u[29] = K.live;
    this.u[30] = K.burst;
    this.u[31] = K.body;
    this.u[32] = K.blur;
    this.u[33] = K.runoff;
    this.u[34] = K.thread > 0 ? 1 + ((((this.spill0 ?? 2.8) % 4) + 4) % 4) : 0;
    this.u[35] = K.phys > 0 ? 1 : 0;
    this.u[36] = K.neck;
    this.u[37] = K.bound;
    this.u[38] = K.clear;
    this.d.queue.writeBuffer(this.ub, 0, this.u);
    r.sceneCopy.run(enc);
    this.spdFill?.(enc);
    if (this.src !== r.sceneCopy.colorView) {
      this.src = r.sceneCopy.colorView;
      this.bg = this.d.createBindGroup({
        layout: this.bl,
        entries: [
          { buffer: this.ub },
          { buffer: this.sb },
          this.probe.cv,
          r.sceneCopy.colorView,
          r.sceneCopy.depthView,
          this.dv,
        ].map((resource, binding) => ({ binding, resource })),
      });
    }
    if (!this.mask || this.mask.width !== r.w || this.mask.height !== r.h) {
      this.mask?.destroy();
      this.mask = target(this.d, r.w, r.h, 'r8unorm');
    }
    this.drawn = true;
    const p = enc.beginRenderPass({
      colorAttachments: [
        { view: r.post.lit.v, loadOp: 'load', storeOp: 'store' },
        { view: this.mask.v, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] },
      ],
      depthStencilAttachment: { view: r.dview, depthLoadOp: 'load', depthStoreOp: 'store' },
    });
    p.setPipeline(this.pipe);
    p.setBindGroup(0, r.frameBG);
    p.setBindGroup(1, this.bg);
    p.setIndexBuffer(this.ib, 'uint16');
    if (box) p.drawIndexed(this.ni, this.strands.length);
    if (box && this.tune.crown > 0) {
      p.setPipeline(this.pipe2);
      p.drawIndexed(this.ni, 10, 0, 0, this.strands.length);
    }
    p.end();
    const n = this.ne + this.nx + this.nd;
    if (n) {
      const s = enc.beginRenderPass({
        colorAttachments: [
          { view: r.post.lit.v, loadOp: 'load', storeOp: 'store' },
          { view: this.mask.v, loadOp: 'load', storeOp: 'store' },
        ],
      });
      s.setPipeline(this.P.pipe);
      s.setBindGroup(0, r.frameBG);
      s.setBindGroup(
        1,
        this.P.memo([
          this.ub,
          this.sb,
          this.probe.cv,
          r.sceneCopy.colorView,
          r.sceneCopy.depthView,
          this.dv,
          this.eb,
          this.xb,
          this.db,
        ]),
      );
      if (box) s.draw(6, n);
      else s.draw(6, n - this.ne, 0, this.ne);
      s.end();
    }
  }
  resolve(enc, pc) {
    if (!this.drawn) return;
    this.drawn = false;
    if (!this.sc) return;
    if (!pc.P.wtrResolve?.pipe || this.r.skip?.taa || pc.u[9] > 0.5 || this.tune.react <= 0) return;
    const O = pc.P.wtrResolve,
      T = pc.hist[pc.k],
      [a, b, c, e] = this.sc;
    const x = Math.floor(a * T.width),
      y = Math.floor(b * T.height),
      w = Math.min(T.width, Math.ceil(c * T.width)) - x,
      h = Math.min(T.height, Math.ceil(e * T.height)) - y;
    if (w <= 0 || h <= 0) return;
    const res = { P: { buffer: pc.ub }, src: pc.comb.v, mask: this.mask.v, J: pc.J_() };
    if (this.rsrc !== pc.comb || this.rmask !== this.mask) {
      this.rsrc = pc.comb;
      this.rmask = this.mask;
      this.rbg = this.d.createBindGroup({
        layout: O.bl,
        entries: O.names.map((n, binding) => ({ binding, resource: res[n] })),
      });
    }
    const p = enc.beginRenderPass({ colorAttachments: [{ view: T.v, loadOp: 'load', storeOp: 'store' }] });
    p.setPipeline(O.pipe);
    p.setBindGroup(0, this.rbg);
    p.setScissorRect(x, y, w, h);
    p.draw(3);
    p.end();
  }
  dispose() {
    for (const b of [this.mask, this.sb, this.eb, this.db, this.xb, this.ub, this.ib, this.detail]) b?.destroy();
    this.probe?.dispose();
  }
}

export const POUR_IMPACT = {
  cloud: 0.45,
  cloudSize: 1.0,
  lobes: 0.7,
  froth: 0.55,
  gain: 0.85,
  cool: 0.1,
  wave: 1.2,
  churn: 0.7,
  swarm: 0.7,
  peel: 0,
  drops: 0.7,
  fingers: 1.0,
  height: 1.05,
  bubbles: 1.4,
  boil: 1,
};

export function patchPour(m, tune = {}, basin = false) {
  if (tune.pour === 0 || !m?.wgsl) return m;
  const K = pourTune(tune),
    f = (v) => Number(v).toFixed(4);
  const reach = basin ? 0.26 : 0.6,
    sc = basin ? 0.55 : 1;
  const code = /* wgsl */ `
fn wtrH(i: f32, s: f32) -> f32 {
  var h = (bitcast<u32>(i32(i)) * 747796405u) ^ (u32(s) * 2891336453u); h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
  return f32(((h >> 22u) ^ h) >> 8u) / 16777216.0;
}
@group(0) @binding(31) var<uniform> wtrG: array<vec4f, 5>;
var<private> wtrW: vec2f = vec2f(0.0);
var<private> wtrPx: f32 = 0.002;

fn wtrPk(d: vec2f, t: f32, per: f32, lam: f32, seed: f32, fp: f32, vd: vec2f, el: f32, warp: f32, jit: f32) -> vec2f {
  let k0 = 6.2832 / lam; let c = 0.5 * sqrt(9.81 / k0);
  let r0 = length(d);
  let u = (t - r0 / c) / per + 100.0 + seed * 0.31; let j0 = floor(u);
  var o = vec2f(0.0);
  for (var n = -1; n <= 1; n++) {
    let j = j0 + f32(n);
    let h = hash33(vec3f(j, seed * 5.3, 1.7)); let h2 = hash33(vec3f(j, seed * 2.9, 7.3));
    let q = d - (h2.xy - 0.5) * jit; let lq = length(q) + 1e-4; let dir = q / lq;
    let age = (u - j - 0.1 - 0.8 * h.x) * per;
    let x = (lq - r0) + warp - age * c;
    let w = min(lam * (0.7 + 0.9 * h.y) + 0.05 * r0, per * c * 0.5);
    let e = x / w; if (abs(e) > 1.8) { continue; }
    let irr = wtrG[3].z; let k = k0 * (0.75 + 0.6 * h2.z + 0.3 * irr * (h.y - 0.5));
    let tau = max(r0 / c + age, 0.0);
    let ch = 0.25 / w;
    let ph = k * (x - 0.5 * ch * x * x) - k * c * tau + h.z * 6.283;
    let a = h.z * 6.2832; let span = mix(0.55, -0.3, fract(h.x * 7.31)) + 0.2 * irr;
    let side = max(smoothstep(span - 0.3, span + 0.4, dot(dir, vec2f(cos(a), sin(a)))), mix(0.7, 0.3, wtrG[4].z) * (1.0 - smoothstep(0.1, 0.5, r0)));
    let cc = dot(dir, vd);
    let vis = 1.0 - smoothstep(1.2, 3.2, fp * mix(1.0, el, cc * cc) * k * 0.6);
    let rag = mix(1.0, 0.25 + 1.3 * smoothstep(0.35, 0.65, tnoise(dir * (0.35 + 0.25 * r0) + h2.yx * 4.0)), saturate(irr));
    let st = fract(h.y * 5.17);
    let env = exp(-e * e * 1.5) * mix(0.35 + 1.1 * st, 0.1 + 1.9 * st * st, saturate(irr)) * side * rag * smoothstep(0.0, 0.25, tau);
    o += dir * cos(ph) * env * vis;
  }
  return o;
}
fn wtrRings(p: vec2f, t: f32, s: vec2f) -> vec2f {
  let d = p - M.p[0].xy; let l = length(d) + 1e-4;
  let lim = ${f(basin ? 0.9 : 3.2)};
  if (l > lim) { return s; }
  let vc = vec3f(p.x, ${f(basin ? 0.9 : -0.22)}, p.y) - F.camPos.xyz; let vl = max(length(vc), 0.1);
  let fp = vl / (F.proj[1][1] * F.viewport.y * 0.5); wtrPx = fp;
  let el = 1.0 / max(abs(vc.y) / vl, 0.1); let vd = normalize(vc.xz + vec2f(1e-4, 0.0));
  let n1 = tnoise4(p * 0.45 + 0.21) - 0.5; let n2 = tnoise4(p.yx * 1.3 + vec2f(t * 0.02, 0.6)) - 0.5;
  let S = ${f(sc)}; let rc = wtrG[0].y * S; let ws = wtrG[1].y * S; let cr = wtrG[1].z * S;
  let warp = (n1.x * 0.16 + n2.y * 0.04) * min(l * 1.5, 1.6) * S * wtrG[4].y;
  let fade = smoothstep(0.0, 0.06, l) * (1.0 - smoothstep(lim * 0.65, lim, l));
  let sp = inverseSqrt(1.0 + l / S);
  var o = vec2f(0.0);
  o += wtrPk(d, t, 1.1 * ws + 0.2, 0.2 * ws, 1.0, fp, vd, el, warp, 0.3 * cr) * sp * exp(-l / (1.5 * rc));
  o += wtrPk(d, t, 0.8 * ws + 0.2, 0.14 * ws, 2.0, fp, vd, el, warp + n1.z * 0.06 * S, 0.45 * cr) * sp * exp(-l / (1.1 * rc));
  o += wtrPk(d, t, 0.6 * ws + 0.2, 0.1 * ws, 3.0, fp, vd, el, warp * 0.8 + n1.w * 0.05 * S, 0.5 * cr) * sp * exp(-l / (0.8 * rc));
  o += wtrPk(d, t, 0.5, 0.065 * ws, 4.0, fp, vd, el, warp * 0.6, 0.3 * cr) * exp(-l / (0.5 * rc)) * 1.2;
  let flow = tnoise4(vec2f(dot(d, vec2f(0.8, 0.6)) * 0.6, (l - t * 0.22) * 0.6) + 0.37) - 0.5;
  let fa = 0.45 * wtrG[2].w * exp(-l / (0.7 * rc));
  if (fa > 0.02) {
    var k = 55.0 / S;
    for (var i = 0; i < 4; i++) {
      let fi = f32(i); let an = fi * 2.4 + 0.7; let q = d - vec2f(cos(an), sin(an)) * (0.15 + 0.1 * fi) * cr;
      let lq = length(q) + 1e-3; let dir = q / lq;
      let cc = dot(dir, vd); let vis = 1.0 - smoothstep(1.2, 3.2, fp * mix(1.0, el, cc * cc) * k * 0.6);
      o += dir * cos(lq * k - sqrt(9.81 * k) * t + n1[i] * 12.0 + flow[(i + 1) % 4] * 8.0) * fa * smoothstep(-0.1, 0.2, flow[i]) * vis;
      k *= 1.3;
    }
  }
  let cz = exp(-l * l / (0.09 * S * S)) * min(wtrG[3].z * 1.6, 1.2) * wtrG[4].w;
  if (cz > 0.02) {
    let ph = t * 2.5; let ia = floor(ph); let ib = floor(ph + 0.5); let fa2 = ph - ia; let fb = fract(ph + 0.5);
    let dr = d / l * 0.3;
    let A = tnoise4((d - dr * (fa2 - 0.5) * 0.4) * 3.2 / S + vec2f(fract(ia * 0.618), fract(ia * 0.377)) * 3.0) - 0.5;
    let B = tnoise4((d - dr * (fb - 0.5) * 0.4).yx * 4.3 / S + vec2f(fract(ib * 0.291), fract(ib * 0.733)) * 3.0) - 0.5;
    let vis = 1.0 - smoothstep(0.004, 0.012, fp * el * 0.6);
    o += mix(A.xy, B.zw, abs(fa2 * 2.0 - 1.0)) * 4.0 * cz * vis;
  }
  o *= ${f(0.1 * K.rings)} * wtrG[0].x * fade;
  wtrW = o * inverseSqrt(1.0 + dot(o, o) * 30.0);
  return s + wtrW * wtrG[1].w;
}

fn wtrSheen(c0: vec3f, wp: vec3f, amb: vec3f, V: vec3f, uv: vec2f) -> vec3f {
  if (dot(wtrW, wtrW) < 1e-7) { return c0; }
  let vd = normalize(V.xz + vec2f(1e-4, 0.0));
  let tilt = dot(wtrW, vd);
  let far = smoothstep(0.0015, 0.006, wtrPx);
  let g = mix(0.5 * wtrG[2].y, 1.0 * wtrG[2].z, far) * mix(1.0, 0.5, smoothstep(0.25, 0.7, V.y));
  let sky = mix(vec3f(luma(amb)), amb, 0.5) + skyRadiance(vec3f(0.0, 1.0, 0.0)) * 0.12;
  var c = c0 * (1.0 + clamp(tilt * 9.0, -0.45, 0.7) * g * wtrG[2].x);
  let b = wtrW * 3.0;
  var D = reflect(-V, normalize(vec3f(-b.x, 1.0, -b.y)));
  let q = (wp.xz + D.xz * (1.5 / max(D.y, 0.2))) * wtrG[1].x;
  let cn = tnoise4(q * 0.5 + 0.13).x * 0.75 + tnoise4(q.yx * 1.3 + 0.41).y * 0.25;
  let up = saturate(tilt * 16.0);
  let thr = mix(0.66, 0.5, up) * wtrG[3].x;
  let ew = mix(0.02, 0.05, far) / wtrG[0].w;
  let open = smoothstep(thr - ew, thr + ew, cn) * smoothstep(0.1, 0.6, up);
  let vs = (F.view * vec4f(wtrW.x, 0.0, wtrW.y, 0.0)).xz;
  let su = vec2f(uv.x - vs.x * 0.8, uv.y - 0.18 - max(tilt, 0.0) * 2.5);
  let above = min(textureSampleLevel(matTex0, linSamp, clamp(su, vec2f(0.01), vec2f(0.99)), 1.5).rgb, vec3f(4.0));
  let src = mix(sky, above * 1.2 + sky * 0.3, saturate(wtrG[3].y - 1.0));
  return c + src * vec3f(0.97, 1.0, 1.05) * ${f(0.1 * K.sheen)} * wtrG[0].z * g * open;
}
fn wtrCell(p: vec2f) -> vec3f {
  let i = floor(p); let fq = p - i; var d1 = 9.0; var id = vec2f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let g = vec2f(f32(x), f32(y)); let h = hash22(i + g); let r = g + 0.2 + h * 0.6 - fq; let dd = dot(r, r);
      if (dd < d1) { d1 = dd; id = h; } } }
  return vec3f(sqrt(d1), id);
}

fn wtrDrip(c0: vec3f, wp: vec3f, t: f32, amb: vec3f, V: vec3f) -> vec3f {
  let d = wp.xz - vec2f(-1.40, -2.43);
  if (dot(d, d) > 0.12) { return c0; }
  var s = vec2f(0.0); var sp = 0.0;
  for (var i = 0; i < 4; i++) {
    let im = M.q[i]; if (im.w <= 0.0 || distance(im.xy, vec2f(-1.40, -2.43)) > 0.2) { continue; }
    let age = im.z; let q = wp.xz - im.xy; let l = length(q) + 1e-4; let dir = q / l;
    let x = l - (0.012 + age * 0.27) + (tnoise(dir * 0.4 + im.xy * 7.0) - 0.5) * 0.03; let w = 0.02 + 0.035 * age;
    let rag = 0.4 + 1.0 * tnoise(dir * 0.6 + im.yx * 5.0);
    s += dir * cos(x * 140.0) * exp(-x * x / (w * w)) * exp(-age * 2.2) * rag * min(im.w * 1.6, 1.3);
    sp = max(sp, exp(-l * l / 0.00008) * exp(-age * 10.0));
  }
  let vd = normalize(V.xz + vec2f(1e-4));
  let tilt = dot(s, vd);
  let sky = mix(vec3f(luma(amb)), amb, 0.5) + skyRadiance(vec3f(0.0, 1.0, 0.0)) * 0.12;
  let x = max(tilt, 0.0);
  return c0 * (1.0 + clamp(tilt, -0.5, 0.6) * 0.4) + sky * (x * x * 0.3 + sp * 0.4);
}
fn wtrFroth(c0: vec3f, wp: vec3f, t: f32, amb: vec3f, sun: vec3f, V: vec3f) -> vec3f {
  var c = wtrSheen(c0, wp, amb, V, toUV(wp).xy);
  ${K.thread > 0 && !basin ? 'c = wtrDrip(c, wp, t, amb, V);' : ''}
  let d = wp.xz - M.p[0].xy; let l = length(d);
  if (l > ${f(reach)}) { return c; }
  let px = distance(F.camPos.xyz, wp) / (F.proj[1][1] * F.viewport.y * 0.5);
  let near = smoothstep(0.005, 0.0015, px);
  var cov = 0.0;
  let DR = wtrG[4].x;
  let CH = ${f(K.boil)}; let per = mix(0.3, 0.12, CH); let last = floor(t / per);
  for (var i = 0; i < 12; i++) {
    let n = last - f32(i);
    let h0 = wtrH(n, 11.0); let h1 = wtrH(n, 12.0); let h2 = wtrH(n, 13.0); let h3 = wtrH(n, 14.0);
    let age = t - (n + h0) * per; let life = mix(1.4 + 1.8 * h3, 0.45 + 0.9 * h3 * h3, CH);
    if (age < 0.0 || age > life) { continue; }
    let an = mix(h1, wtrH(floor(n / 4.0), 15.0) + (h1 - 0.5) * 0.35, CH) * 6.2832; let dir = vec2f(cos(an), sin(an));
    let tg = vec2f(-dir.y, dir.x);
    let dist = (0.04 + (0.05 + 0.16 * h2 * h2 + DR * (0.1 + 0.14 * h2)) * (1.0 - exp(-age * mix(1.1 - 0.3 * DR, 4.0, CH))) + (0.015 + 0.03 * DR) * age) * ${f(sc)};
    let q = d - dir * dist;
    let rad = (0.016 + 0.022 * h0) * (1.0 - 0.4 * h2) * (1.0 + DR * (0.4 + 0.5 * saturate(age / 2.0))) * ${f(sc)};
    let e = vec2f(dot(q, dir) * 1.1, dot(q, tg) * 0.95) / rad;
    let r2 = dot(e, e); if (r2 > 4.0) { continue; }
    let nzv = tnoise4(q * 14.0 + vec2f(h1, h2) * 3.0 + CH * age * vec2f(0.5, -0.4)) - 0.5;
    let u = age / life;
    let body = (1.15 - r2 * 0.8 + nzv.x * 2.4 + nzv.y) * smoothstep(0.0, mix(0.25, 0.06, CH), age) - u * 1.1;
    var g = smoothstep(0.0, 0.5, body) * 0.6;
    if (near > 0.0) {
      let cl = wtrCell(q * 320.0 + h2 * 40.0);
      let bub = smoothstep(cl.y * 0.6, cl.y * 0.6 + 0.25, body) * (0.55 + 0.45 * smoothstep(0.15, 0.5, cl.x));
      g = mix(g, bub * (0.8 - 0.4 * DR), near);
    }
    cov = max(cov, g);
  }
  let li = (amb + sun * F.sunDir.y / PI * mix(0.6, 0.12, CH)) * vec3f(0.46, 0.48, 0.46);
  var o = mix(c, li / (1.0 + luma(li) * 0.08), saturate(cov * ${f(0.6 * K.foam)} * (1.0 - 0.2 * DR)));
  let S = ${f(sc)};
  if (l < 0.4 * S && wtrG[3].w > 0.0) {
    let sh0 = tnoise4(vec2f(t * mix(0.16, 0.8, CH), 0.37)) - 0.5;
    let q = d / S - sh0.xy * (0.25 + 0.15 * DR);
    let dir = d / (l + 0.03);
    let ph = t / mix(1.2, 0.4, CH); let ia = floor(ph); let ib = floor(ph + 0.5); let a = ph - ia;
    let b = fract(ph + 0.5);
    let oa = vec2f(fract(ia * 0.618), fract(ia * 0.377)) * 50.0;
    let ob = vec2f(fract(ib * 0.291), fract(ib * 0.733)) * 50.0;
    let tr2 = (0.12 + 0.1 * DR) * mix(1.0, 0.7, CH); let pa = d / S - dir * tr2 * (a - 0.5);
    let pb = d / S - dir * tr2 * (b - 0.5);
    let w = smoothstep(0.3, 0.7, abs(a * 2.0 - 1.0));
    let cl = mix(tnoise(pa * 4.0 + oa), tnoise(pb * 4.0 + ob), w);
    let breathe = 0.012 * mix(1.05 + 0.3 * sin(t * 2.3 + 1.0) + 0.2 * sin(t * 5.1), (0.4 + 1.2 * tnoise(vec2f(t * 1.7, 0.13))) * (0.4 + 1.2 * tnoise(dir * 0.5 + vec2f(t * 1.3, t * 0.9))), CH);
    let dens = saturate(exp(-dot(q, q) / breathe) * 1.8 * smoothstep(0.42, 0.62, cl) * wtrG[3].w) * (1.0 - smoothstep(0.25, 0.4, l / S));
    let fine = smoothstep(0.006, 0.002, px);
    var g = dens * 0.45;
    if (fine > 0.0 && dens > 0.02) {
      let ca = wtrCell(pa * 130.0 + oa); let cb = wtrCell(pb * 130.0 + ob);
      let ra = 0.3 + 0.3 * ca.z; let rb = 0.3 + 0.3 * cb.z;
      let ba = step(ca.y, dens * 1.1) * smoothstep(ra, ra - 0.12, ca.x) * (0.35 + 0.65 * smoothstep(0.05, ra, ca.x));
      let bb = step(cb.y, dens * 1.1) * smoothstep(rb, rb - 0.12, cb.x) * (0.35 + 0.65 * smoothstep(0.05, rb, cb.x));
      g = mix(g, mix(ba, bb, w) * 0.55 + dens * 0.12, fine);
    }
    o = mix(o, li / (1.0 + luma(li) * 0.08) * 1.1, saturate(g));
  }
  return o;
}
`;
  const re = /let sl = ([^;]*);/,
    ea = 'let ea = smoothstep(0.0, 0.03, th0);';
  if (!re.test(m.wgsl) || !m.wgsl.includes(ea) || !m.wgsl.includes('fn materialSurface(')) return m;
  m.wgsl = m.wgsl
    .replace('fn materialSurface(', () => code + 'fn materialSurface(')
    .replace(re, (_, a) => `let sl = wtrRings(p, t, ${a});`)
    .replace(ea, () => 'c = wtrFroth(c, si.wp, t, amb, sun, si.v);\n  ' + ea);
  m.noMerge = true;
  return m;
}
