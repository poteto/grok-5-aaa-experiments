import { MATS, NKIND, NEEDLE, LEAF, WOOD, TWIG, BLADE, BUD } from './mats.js';
import { ST, KIND } from './store.js';
import { windOnce, FORMS } from './wind.js';

const CH = 64,
  KB = 4096;

export const FAR = 120,
  FAR_STEP = 16;

const TPL = [];
{
  TPL[NEEDLE] = { v: 18, i: Array.from({ length: 18 }, (_, i) => i) };
  TPL[LEAF] = { v: 7, i: [0, 1, 3, 0, 3, 2, 1, 4, 3, 3, 5, 2, 4, 6, 3, 3, 6, 5] };
  const wi = [];
  for (let k = 0; k < 6; k++) {
    const a = k,
      b = (k + 1) % 6;
    wi.push(a, b, a + 6, b, b + 6, a + 6);
  }
  TPL[WOOD] = { v: 12, i: wi };
  TPL[TWIG] = { v: 4, i: [0, 1, 2, 1, 3, 2] };
  TPL[BLADE] = { v: 7, i: [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6] };
  TPL[6] = { v: 6, i: [0, 1, 2, 3, 4, 5] };
  TPL[BUD] = { v: 6, i: [0, 2, 4, 2, 1, 4, 1, 3, 4, 3, 0, 4, 2, 0, 5, 1, 2, 5, 3, 1, 5, 0, 3, 5] };
}

export const u8 = (x) => Math.max(0, Math.min(255, Math.round(x * 255)));
export const q12 = (x) =>
  Math.max(0, Math.min(4095, Math.round((Math.log2(Math.max(x, 0.0005) / 0.0005) / 14) * 4095)));
export function oct(x, y, z) {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  x /= l;
  y /= l;
  z /= l;
  let a = x,
    b = z;
  if (y < 0) {
    a = (1 - Math.abs(z)) * (x >= 0 ? 1 : -1);
    b = (1 - Math.abs(x)) * (z >= 0 ? 1 : -1);
  }
  return u8(a * 0.5 + 0.5) | (u8(b * 0.5 + 0.5) << 8);
}

function orderBy(key) {
  const n = key.length,
    bits = new Uint32Array(key.buffer, key.byteOffset, n);
  let src = new Uint32Array(n),
    dst = new Uint32Array(n);
  for (let i = 0; i < n; i++) src[i] = i;
  const cnt = new Uint32Array(2048);
  for (let sh = 0; sh < 32; sh += 11) {
    cnt.fill(0);
    for (let i = 0; i < n; i++) cnt[(bits[i] >>> sh) & 2047]++;
    for (let i = 0, s = 0; i < 2048; i++) {
      const c = cnt[i];
      cnt[i] = s;
      s += c;
    }
    for (let i = 0; i < n; i++) {
      const j = src[i];
      dst[cnt[(bits[j] >>> sh) & 2047]++] = j;
    }
    const t = src;
    src = dst;
    dst = t;
  }
  return src;
}

export function cvBits(S, i, gi) {
  const T = S.cv,
    b = T ? T[i * 2] : 0.6,
    h = T ? T[i * 2 + 1] : 1;
  return (
    ((gi & 31) |
      (Math.round(Math.min(1, Math.max(0, b)) * 63) << 5) |
      (Math.round(Math.min(1, Math.max(0, h)) * 31) << 11)) <<
    16
  );
}

export function pack(groups) {
  let total = 0;
  for (const g of groups) total += g.store.n + Math.ceil(g.store.n / FAR_STEP) + CH * (NKIND + 1);
  const buf = new ArrayBuffer(Math.max(1, total) * 32),
    F = new Float32Array(buf),
    U = new Uint32Array(buf);
  let n = 0;
  const out = [];
  groups.forEach((g, gi) => {
    const d = g.store.d,
      N = g.store.n,
      [ox, oy, oz] = g.origin;
    const lists = Array.from({ length: NKIND }, () => []);
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < N; i++) {
      const q = i * ST;
      lists[KIND[d[q + 11]]].push(i);
      for (let a = 0; a < 3; a++) {
        if (d[q + a] < lo[a]) lo[a] = d[q + a];
        if (d[q + a] > hi[a]) hi[a] = d[q + a];
      }
    }
    const ranges = [];
    const e = g.eye ? [g.eye[0] - ox, g.eye[1] - oy, g.eye[2] - oz] : [0, 0, 0];
    lists.forEach((L, k) => {
      if (!L.length) return;
      const key = new Float32Array(L.length);
      for (let j = 0; j < L.length; j++) {
        const q = L[j] * ST;
        key[j] = Math.hypot(d[q] - e[0], d[q + 1] - e[1], d[q + 2] - e[2]);
      }
      const ord = orderBy(key);
      const first = n / CH;
      for (let r = 0; r < ord.length; r++) {
        const q = L[ord[r]] * ST,
          o = n * 8;
        F[o] = d[q] + ox;
        F[o + 1] = d[q + 1] + oy;
        F[o + 2] = d[q + 2] + oz;
        U[o + 3] = (oct(d[q + 3], d[q + 4], d[q + 5]) | (oct(d[q + 7], d[q + 8], d[q + 9]) << 16)) >>> 0;
        U[o + 4] = (q12(d[q + 6]) | (q12(d[q + 10]) << 12) | (d[q + 11] << 24)) >>> 0;
        U[o + 5] = (u8(d[q + 12]) | (u8(d[q + 13]) << 8) | (u8(d[q + 16]) << 16) | (u8(d[q + 17]) << 24)) >>> 0;
        U[o + 6] = (u8(d[q + 14]) | (u8(d[q + 15]) << 8) | cvBits(g.store, q / ST, gi)) >>> 0;
        U[o + 7] = 1;
        n++;
      }
      const cnt = L.length;
      while (n % CH) n++;
      ranges.push({ k, first, chunks: n / CH - first, cnt });
    });
    const c = [0, 1, 2].map((a) => (lo[a] + hi[a]) / 2 + g.origin[a]);
    const r = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 0.3;
    out.push({ ...g, c, r, ranges, top: hi[1] });
  });
  const full = n;
  out.forEach((g, gi) => {
    const d = g.store.d,
      first = n / CH;
    let j = 0;
    for (let i = 0; i < g.store.n; i++) {
      const q = i * ST,
        k = KIND[d[q + 11]];
      if (k !== NEEDLE && k !== LEAF) continue;
      if (j++ % FAR_STEP) continue;
      const o = n * 8,
        leaf = k === LEAF;
      F[o] = d[q] + g.origin[0];
      F[o + 1] = d[q + 1] + g.origin[1];
      F[o + 2] = d[q + 2] + g.origin[2];
      U[o + 3] = (oct(d[q + 3], d[q + 4], d[q + 5]) | (oct(d[q + 7], d[q + 8], d[q + 9]) << 16)) >>> 0;
      U[o + 4] = (q12(d[q + 6] * 3.2) | (q12(d[q + 10] * (leaf ? 3 : 4.5)) << 12) | (d[q + 11] << 24)) >>> 0;
      U[o + 5] =
        (u8(d[q + 12]) | (u8(d[q + 13]) << 8) | (u8(d[q + 16]) << 16) | (u8(leaf ? 0.5 : d[q + 17]) << 24)) >>> 0;
      U[o + 6] = (u8(d[q + 14]) | (u8(d[q + 15]) << 8) | cvBits(g.store, q / ST, gi)) >>> 0;
      U[o + 7] = 1;
      n++;
    }
    const cnt = n - first * CH;
    while (n % CH) n++;
    g.far = cnt ? [{ k: 6, first, chunks: n / CH - first, cnt }] : [];
  });
  return { data: new Uint32Array(buf, 0, n * 8), groups: out, n: full };
}

export const CODE = /* wgsl */ `
struct SElem { p: vec3f, a: u32, b: vec4u };
struct SMat { R: vec4f, Y: vec4f, T: vec4f, Rb: vec4f, k: vec4f };
struct SGrp { o: vec4f, w: vec4f, t: vec4f };
@group(1) @binding(0) var<storage, read> sE: array<SElem>;
@group(1) @binding(1) var<storage, read> sM: array<SMat>;
@group(1) @binding(2) var<storage, read> sG: array<SGrp>;   //
@group(1) @binding(3) var<uniform> sK: array<vec4f, 4>;
//

fn sOct(u: u32) -> vec3f {
  let e = vec2f(f32(u & 255u), f32((u >> 8u) & 255u)) / 255.0 * 2.0 - 1.0;
  var v = vec3f(e.x, 1.0 - abs(e.x) - abs(e.y), e.y);
  if (v.y < 0.0) { let s = select(vec2f(-1.0), vec2f(1.0), e >= vec2f(0.0)); let q = (1.0 - abs(e.yx)) * s; v.x = q.x; v.z = q.y; }
  return normalize(v);
}
fn sLen(u: u32) -> f32 { return 0.0005 * exp2(f32(u & 4095u) / 4095.0 * 14.0); }
fn sH(v: u32) -> f32 { return f32(vkHash(v) >> 8u) / 16777216.0; }
fn sN1(x: f32, k: u32) -> f32 {
  let i = floor(x); let f = x - i; let u = f * f * (3.0 - 2.0 * f); let n = u32(i32(i) + 65536);
  return mix(sH(n * 7919u + k), sH((n + 1u) * 7919u + k), u) * 2.0 - 1.0;
}
fn sOsc(t: f32, hz: f32, ph: f32, k: u32) -> f32 {
  let x = hz * t; let w = 6.2832 * x + ph + sN1(x * 0.27, k) * 2.0;
  let env = 0.45 + 0.55 * (0.5 + 0.5 * sN1(x * 0.21 + 7.0, k + 3u));
  return env * (sin(w) * 0.65 + sin(w * 1.71 + ph * 1.9) * 0.25) + 0.35 * sN1(x * 1.3, k + 5u);
}
//
fn sWind(G: SGrp, p: vec3f, flex: f32, ph: f32, t: f32) -> vec3f {
  let amp = sK[0].w * G.w.x; if (amp <= 0.0) { return vec3f(0.0); }
  let wd = frame.windDir; let sd = vec2f(-wd.y, wd.x);
  let g = saturate((windGust(G.o.xz, t) - 0.45) / 1.0);
  let gk = u32(G.w.w);
  let y = saturate((p.y - G.o.y) / max(G.o.w, 0.3));
  let body = y * y * G.o.w * G.w.z;
  var o = wd * body * (0.25 + g + 0.5 * sOsc(t, G.w.y * 0.7, G.w.w, gk));
  o += sd * body * 0.5 * sOsc(t, G.w.y * 0.55, G.w.w + 1.0, gk + 11u);
  let k = u32(ph * 255.0) + gk * 31u;
  let hz = G.w.y * (0.85 + 0.5 * fract(ph * 7.31));
  let an = ph * 6.2832; let ax = normalize(wd * 0.7 + vec2f(cos(an), sin(an)) * 0.7);
  let s = flex * G.t.w * (0.45 + 0.9 * g);
  o += (ax * sOsc(t, hz, an, k) + wd * (g - 0.3) * 1.2 + vec2f(-ax.y, ax.x) * 0.4 * sOsc(t, hz * 1.21, an + 2.0, k + 9u)) * s;
  return vec3f(o.x, 0.25 * s * sOsc(t, hz * 1.1, an + 4.0, k + 13u), o.y) * amp;
}

//
fn sLight(s0: Surface, w: u32) -> Surface {
  var s = s0;
  let S = sG[(arrayLength(&sG) >> 1u) + (w & 31u)];
  let b = mix(0.55, f32((w >> 5u) & 63u) / 63.0, S.w.w);
  let cv = vk_cvShrub(vk_CVS(S.o, S.w), normalize(s.normal), b, f32(w >> 11u) / 31.0);
  s.veg = 2.0; s.vegL = cv.L; s.vegM = cv.M;
  return s;
}

struct SV {
  @builtin(position) clip: vec4f,
  @location(0) p: vec3f,
  @location(1) pp: vec3f,
  @location(2) n: vec3f,
  @location(3) c: vec4f,   //
  @location(4) uv: vec4f,  //
  @location(5) @interpolate(flat) m: u32,
  @location(6) @interpolate(flat) gn: vec2u,   //
};

struct SGeo { p: vec3f, n: vec3f, uv: vec2f, tone: f32, ao: f32, fl: f32, ok: bool };

fn sPerp(a: vec3f) -> vec3f { return normalize(cross(a, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(a.y) > 0.9))); }

fn sGeo(kind: u32, c: u32, id: u32, E: SElem, A: vec3f, N: vec3f, L: f32, W: f32, aux: f32, shadow: bool) -> SGeo {
  var g: SGeo; g.ok = true; g.tone = 0.0; g.ao = 1.0; g.fl = 1.0; g.uv = vec2f(0.0); g.n = N; g.p = E.p;
  let B = E.p;
  let V = select(normalize(frame.camPos - B), -frame.camFwd, frame.texelSize > 0.0);
  let px = pixelSize(B);
  switch kind {
    case 0u: {
      //
      let s = c / 3u; let k = c % 3u;
      let h1 = sH(id * 7u + s); let h2 = sH(id * 13u + s * 3u + 1u);
      let u = sPerp(A); let w = cross(A, u);
      let an = f32(s) * 2.4 + sH(id) * 6.2832 + h1 * 0.8;
      let rad = u * cos(an) + w * sin(an);
      let t = (f32(s) + h2 * 0.7) / 6.0;
      let last = s == 5u;
      let spread = select(0.95 - 0.45 * t, 0.15, last);
      let dir = normalize(A + rad * spread);
      let base = B + A * (L * select(t * 0.72, 0.55, last));
      let sl = L * select(0.52 - 0.14 * t, 0.5, last) * (0.8 + 0.4 * h1);
      //
      var side = cross(dir, rad + u * 0.3);
      let face = cross(dir, V);
      let fl = length(face);
      side = normalize(side + vec3f(1e-5));
      if (fl > 1e-3) { var f2 = face / fl; if (dot(f2, side) < 0.0) { f2 = -f2; } side = normalize(mix(side, f2, 0.75)); }
      let hw = max(W * (0.75 + 0.5 * h2), px * 0.45);
      if (k == 0u) { g.p = base + dir * sl; g.uv = vec2f(0.0, 1.0); }
      else { let sg = select(-1.0, 1.0, k == 1u); g.p = base + side * (sg * hw) + dir * (sl * 0.08); g.uv = vec2f(sg, 0.0); }
      let own = normalize(rad * 0.8 + A * 0.5 + V * 0.35);
      g.n = normalize(mix(own, N, sK[2].x));
      g.tone = (t - 0.4) * 0.3 + (h1 - 0.5) * 0.15 + select(0.0, 0.16, k == 0u);
      g.ao = mix(0.72, 1.08, t) * select(0.9, 1.08, k == 0u);
    }
    case 1u: {
      let S = normalize(cross(A, N));
      var tab = array<vec3f, 7>(vec3f(0.0, 0.0, 0.0), vec3f(-0.85, 0.3, 0.0), vec3f(0.85, 0.3, 0.0), vec3f(0.0, 0.45, 0.0), vec3f(-0.8, 0.68, 0.0), vec3f(0.8, 0.68, 0.0), vec3f(0.0, 1.0, 0.0));
      let q = tab[c];
      let fold = 0.28; let curl = (aux - 0.5) * 0.5 + 0.18;
      let hw = max(W, px * 0.5);
      g.p = B + A * (q.y * L) + S * (q.x * hw) + N * (abs(q.x) * hw * fold - curl * q.y * q.y * L);
      g.n = normalize(N - S * (q.x * fold * 1.6) + A * (curl * 2.0 * q.y));
      g.uv = q.xy; g.ao = mix(0.85, 1.05, q.y); g.fl = q.y;
    }
    case 2u: {
      let u = sPerp(A); let w = cross(A, u);
      let an = f32(c % 6u) * 1.0472; let top = c >= 6u;
      let r = u * cos(an) + w * sin(an);
      let rr = select(W, W * aux, top);
      g.p = B + A * select(-W * 0.25, L + rr * 0.25, top) + r * rr; g.n = r; g.uv = vec2f(f32(c % 6u) / 6.0, select(0.0, 1.0, top));
    }
    case 3u: {
      var S = cross(A, V); let l = length(S); S = select(frame.camRight, S / max(l, 1e-5), l > 1e-3);
      let top = c >= 2u; let sg = select(-1.0, 1.0, (c & 1u) == 1u);
      var hw = select(W, W * aux, top);
      let minw = px * select(0.4, 0.5, shadow);
      if (W < minw) { if (sH(id * 3u) > W / minw) { g.ok = false; } hw = max(hw, minw); }
      g.p = B + A * select(-hw * 0.5, L + hw * 0.5, top) + S * (sg * hw);
      g.n = normalize(S * sg * 0.8 + V * 0.6); g.uv = vec2f(sg, select(0.0, 1.0, top));
    }
    case 4u: {
      let seg = min(c / 2u, 3u); let t = f32(seg) / 3.0; let sg = select(select(-1.0, 1.0, (c & 1u) == 1u), 0.0, c == 6u);
      //
      let lean = vec3f(N.x, 0.0, N.z);
      let dr = aux * 0.9;
      let ctr = B + A * (L * t) + lean * (L * dr * t * t) - vec3f(0.0, L * dr * 0.45 * t * t, 0.0);
      var S = cross(A, lean + vec3f(1e-4, 0.0, 0.0)); S = normalize(S + vec3f(1e-5, 0.0, 1e-5));
      let hw = max(W * (1.0 - t * 0.8), px * 0.4);
      g.p = ctr + S * (sg * hw);
      let tg = normalize(A + lean * (2.0 * dr * t));
      var nn = normalize(cross(S, tg)); if (dot(nn, V) < 0.0) { nn = -nn; }
      g.n = normalize(nn + vec3f(0.0, 0.6, 0.0) + S * sg * 0.3);
      g.uv = vec2f(sg, t); g.tone = (t - 0.5) * 0.5; g.ao = mix(0.45, 1.0, t); g.fl = t * t;
    }
    case 6u: {
      //
      let s = c / 3u; let k = c % 3u;
      var S = cross(A, V); let l = length(S); S = select(frame.camRight, S / max(l, 1e-5), l > 1e-3);
      let dir = normalize(A + S * select(-0.5, 0.5, s == 1u));
      let hw = max(W, px * 0.6);
      let base = B - A * (L * 0.35);
      if (k == 0u) { g.p = base + dir * L; g.uv = vec2f(0.0, 1.0); }
      else { let sg = select(-1.0, 1.0, k == 1u); g.p = base + S * (sg * hw); g.uv = vec2f(sg, 0.0); }
      g.n = normalize(mix(normalize(A * 0.5 + V * 0.5), N, sK[2].x));
      g.tone = select(0.08, 0.22, k == 0u); g.ao = select(1.0, 1.2, k == 0u);
    }
    default: {
      var tab = array<vec3f, 6>(vec3f(1.0, 0.0, 0.0), vec3f(-1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), vec3f(0.0, 0.0, -1.0), vec3f(0.0, 1.2, 0.0), vec3f(0.0, -1.2, 0.0));
      g.p = B + tab[c] * max(W, px * 0.5) * 1.2; g.n = normalize(tab[c]);
    }
  }
  return g;
}

fn sAlbedo(M: SMat, tone: f32, hue: f32) -> vec3f {
  let t = saturate(tone);
  let old = M.R.rgb * select(vec3f(0.72, 0.74, 0.8), vec3f(0.64, 0.67, 0.74), M.k.x < 0.5);
  var a = select(mix(M.R.rgb, M.Y.rgb, (t - 0.5) * 2.0), mix(old, M.R.rgb, t * 2.0), t < 0.5);
  return a * exp2((hue - 0.5) * 2.0 * vec3f(0.3, 0.0, -0.25) * M.k.y);
}

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SV {
  var o: SV; o.clip = vec4f(2.0, 2.0, 0.0, 1.0);
  let kind = vi / ${KB}u; let r = vi % ${KB}u;
  var nv = array<u32, 7>(${TPL.map((t) => t.v + 'u').join(',')});
  let id = ii * ${CH}u + r / nv[kind]; let c = r % nv[kind];
  let E = sE[id]; if (E.b.w == 0u) { return o; }
  let mi = E.b.x >> 24u; let M = sM[mi];
  let q = unpack4x8unorm(E.b.y); let q2 = unpack4x8unorm(E.b.z);
  let G = sG[(E.b.z >> 16u) & 31u];
  let A = sOct(E.a & 0xffffu); let N = sOct(E.a >> 16u);
  let L = sLen(E.b.x); let W = sLen(E.b.x >> 12u);
  let g = sGeo(kind, c, id, E, A, N, L, W, q.w, false);
  if (!g.ok) { return o; }
  var flex = q2.x * M.k.z;
  if (kind == 4u) { flex *= g.fl; }
  var m0 = sWind(G, E.p, flex, q2.y, frame.time); var m1 = sWind(G, E.p, flex, q2.y, frame.prevTime);
  if (kind == 1u) {
    let h = sH(id + 77u); let fw = 9.0 + 8.0 * h; let fa = 0.12 * L * g.fl * sK[0].w * (0.4 + 0.6 * saturate(sin(frame.time * 0.8 + h * 40.0)));
    m0 += N * sin(frame.time * fw + h * 90.0) * fa; m1 += N * sin(frame.prevTime * fw + h * 90.0) * fa;
  }
  o.p = g.p + m0; o.pp = g.p + m1; o.clip = toClip(o.p); o.n = g.n;
  var gain = sK[0].x;
  if (kind == 0u) { gain *= sK[3].x; } else if (kind == 1u) { gain *= sK[2].w; } else if (kind <= 3u) { gain *= sK[3].y; } else if (kind == 4u) { gain *= sK[3].z; }
  let tint = select(sK[1].rgb * G.t.rgb, vec3f(1.0), kind >= 2u);
  if (kind == 0u || kind == 6u) { gain *= 0.7 + 0.6 * q.w; }
  if (kind == 6u) { gain *= 1.25; }
  o.c = vec4f(sAlbedo(M, q.x + g.tone * sK[3].w, q.y) * gain * tint, q.z * g.ao);
  o.uv = vec4f(g.uv, q.w, q2.w); o.m = mi | (select(kind, 0u, kind == 6u) << 8u); o.gn = vec2u(E.a >> 16u, E.b.z >> 16u);
  return o;
}

@vertex fn vsShadow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let kind = vi / ${KB}u; let r = vi % ${KB}u;
  var nv = array<u32, 7>(${TPL.map((t) => t.v + 'u').join(',')});
  let id = ii * ${CH}u + r / nv[kind]; let c = r % nv[kind];
  let E = sE[id]; if (E.b.w == 0u) { return vec4f(2.0, 2.0, 0.0, 1.0); }
  let q = unpack4x8unorm(E.b.y);
  var W = sLen(E.b.x >> 12u); var L = sLen(E.b.x);
  if (frame.texelSize > 0.05 && kind == 0u) { W *= 2.5; L *= 1.5; }
  let g = sGeo(kind, c, id, E, sOct(E.a & 0xffffu), sOct(E.a >> 16u), L, W, q.w, true);
  if (!g.ok) { return vec4f(2.0, 2.0, 0.0, 1.0); }
  return toClip(g.p);
}

@fragment fn fs(i: SV) -> SurfaceOut {
  let M = sM[i.m & 255u]; let kind = i.m >> 8u;
  let V = viewDir(i.p); let gn0 = sOct(i.gn.x);
  var n = normalize(i.n);
  var s = makeSurface(i.p, n);
  s.prevPos = i.pp;
  var alb = i.c.rgb;
  var ao = saturate(1.0 - (1.0 - saturate(i.c.a)) * sK[0].z);
  s.roughness = M.R.w; s.specular = M.Y.w * sK[2].y; s.wrap = M.T.w * sK[2].z;
  s.transmission = M.T.rgb * sK[0].y * sK[0].x;
  s.shadowOffset = sK[1].w;
  if (kind == 0u) {
    s.geoNormal = normalize(gn0 + frame.sunDir * 0.5);
    s.normalVariance = 0.08;
    s.transmission *= 0.6 + 0.8 * i.uv.y;
  } else if (kind == 1u) {
    if (dot(gn0, V) < 0.0) { n = -n; alb *= M.Rb.rgb / max(M.R.rgb, vec3f(1e-3)); }
    s.normal = n; s.geoNormal = n;
    //
    alb *= 1.0 + 0.12 * (1.0 - smoothstep(0.0, 0.15, abs(i.uv.x)));
    s.shadowOffset = sK[1].w * 0.5;
  } else if (kind == 2u) {
    //
    let f = noiseTex(vec2f(i.p.x * 3.1 + i.p.z * 2.3 + i.p.y * 0.4, i.p.y * 0.35), 0.0);
    let f2 = noiseTex(vec2f((i.p.x - i.p.z) * 9.0, i.p.y * 1.3), 0.0).g;
    alb *= 0.6 + 0.8 * f.g * (0.6 + 0.8 * f2);
    s.shadowOffset = 0.02; s.geoNormal = n;
  } else if (kind == 3u) {
    s.shadowOffset = 0.02;
  } else if (kind == 4u) {
    s.geoNormal = vec3f(0.0, 1.0, 0.0);
  }
  s.albedo = alb; s.ao = ao;
  return shade(sLight(s, i.gn.y));
}
`;

export const KNOBS = {
  gain: 1,
  trans: 1,
  occ: 1,
  wind: 1,
  tint: [1, 1, 1],
  offset: 0.08,
  form: 0.55,
  gloss: 1,
  wrap: 1,
  leaf: 1,
  needle: 1,
  wood: 1,
  grass: 1,
  tip: 1,
};

export async function createRenderer(ctx, packed, knobs = {}, far = null) {
  const K = { ...KNOBS, ...knobs };
  const dev = ctx.device;
  const eb = ctx.buffer(packed.data);
  const Mf = new Float32Array(MATS.length * 20);
  MATS.forEach((m, i) =>
    Mf.set([...m.R, m.rough, ...m.Y, m.spec, ...m.T, m.wrap, ...m.Rb, 0, m.kind, m.vary, m.sway, m.sheen], i * 20),
  );
  const mb = ctx.buffer(Mf);
  const ng = Math.max(1, packed.groups.length),
    Gf = new Float32Array(ng * 24),
    sites = new Float32Array(ng * 8);
  for (let i = 0; i < ng; i++) Gf.set([0.5, 0.5, 0.5, 0.4, 0, 0, 1, 1], (ng + i) * 12);
  packed.groups.forEach((g, i) => {
    const top = g.origin[1] + (g.top || 1);
    sites.set([g.c[0], g.c[1], g.c[2], 0, g.c[0], top + 0.3, g.c[2], 0], i * 8);
  });
  packed.groups.forEach((g, i) =>
    Gf.set(
      [
        ...g.origin,
        g.h || g.top,
        g.sway ?? 1,
        g.hz ?? 0.8,
        g.trunk ?? 0.006,
        i * 7 + 1,
        ...(g.tint || [1, 1, 1]),
        g.limb ?? 0.025,
      ],
      i * 12,
    ),
  );
  const gb = ctx.buffer(Gf);
  ctx.share?.('canopy.sites', { buf: gb, pts: sites, stride: 12 });
  const Kf = new Float32Array(16),
    kb = ctx.buffer(64, 'uniform');
  const setK = (o = {}) => {
    Object.assign(K, o);
    Kf.set([
      K.gain,
      K.trans,
      K.occ,
      K.wind,
      ...K.tint,
      K.offset,
      K.form,
      K.gloss,
      K.wrap,
      K.leaf,
      K.needle,
      K.wood,
      K.grass,
      K.tip,
    ]);
    dev.queue.writeBuffer(kb, 0, Kf);
  };
  setK();
  const idx = [],
    first = [];
  TPL.forEach((t, k) => {
    first.push(idx.length);
    for (let e = 0; e < CH; e++) for (const i of t.i) idx.push(e * t.v + i);
  });
  const ib = ctx.buffer(Uint16Array.from(idx), 'index');
  const bg = ctx.bindGroup([eb, mb, gb, { uniform: kb }]);
  const inside = (pl, g) => {
    if (!pl) return true;
    for (const p of pl) if (p[0] * g.c[0] + p[1] * g.c[1] + p[2] * g.c[2] + p[3] < -g.r) return false;
    return true;
  };
  let tris = 0;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const farEye = (v, f) => {
    const eye =
      far && far.dist > 0 && !v.fixed && !v.bake
        ? v.lodEye || f?.lodEye || (v.kind === 'shadow' ? f?.camPos : v.camPos)
        : null;
    return eye && far.keep?.some((k) => dist(k, eye) < 4) ? null : eye;
  };
  const isFar = (v, f, g) => {
    const eye = farEye(v, f);
    return !!eye && dist(eye, g.c) > far.dist;
  };
  const draw = (p, v, f) => {
    const shadow = v.kind === 'shadow',
      coarse = (v.texel || 0) > 0.05;
    let bound = false,
      t = 0;
    const eye = farEye(v, f);
    for (const g of packed.groups) {
      if (!inside(v.planes, g)) continue;
      if (!bound) {
        p.setIndexBuffer(ib, 'uint16');
        bound = true;
      }
      const lodOn = g.lod && g.lod.takes(v, f);
      for (const r of eye && dist(eye, g.c) > far.dist ? g.far : g.ranges) {
        if (lodOn && r.k !== BLADE) continue;
        if (shadow && r.k === BLADE) continue;
        if (coarse && (r.k === TWIG || r.k === BUD || r.k === BLADE)) continue;
        const n = TPL[r.k].i.length * CH,
          ch = coarse && r.k !== 6 ? Math.max(1, r.chunks >> 2) : r.chunks;
        p.drawIndexed(n, ch, first[r.k], r.k * KB, r.first);
        t += (TPL[r.k].i.length / 3) * r.cnt;
      }
    }
    if (v.kind === 'main') tris = t;
  };
  const desc = {
    label: 'juniper-shrubs',
    code: CODE,
    layouts: [bg.layout],
    bindGroups: [bg.group],
    cull: 'none',
    shadow: 'static',
    reflect: false,
    contactClass: 'shrub',
    draw,
  };
  const d = ctx.addDraw(desc);
  await d.ready;
  const wind = windOnce(ctx, d, desc, {
    label: 'shrub-wind',
    form: FORMS.plain,
    head: CODE.slice(0, CODE.indexOf('struct SV')),
    list: [eb, mb, gb, { uniform: kb }],
    count: packed.data.length / 8,
    ch: CH,
    wants: (b) => b !== BLADE * KB && b !== LEAF * KB,
  });
  return {
    draw: d,
    setK,
    K,
    far,
    kb,
    gb,
    isFar,
    wind,
    stats: () => ({ tris, elems: packed.n }),
    dispose() {
      d.remove();
      wind?.dispose();
      for (const b of [eb, mb, gb, kb, ib]) b.destroy();
    },
  };
}
