import { GRID, LOOP, WIND, BANDS } from './seastate.js';

const f = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));
const arr = (v) => `array<f32, 4>(${v.map(f).join(', ')})`;

const lw = BANDS.map((b) => {
  const c = Math.cos(-b.turn),
    s = Math.sin(-b.turn);
  return [WIND[0] * c - WIND[1] * s, WIND[0] * s + WIND[1] * c];
});

const COMMON = /* wgsl */ `
const N = ${GRID}u;
const HALF = ${GRID / 2}u;
const TAU_ = 6.28318530718;
var<workgroup> sh: array<vec4f, ${GRID * 2}>;

fn rot(a: vec2f, w: vec2f) -> vec2f { return vec2f(a.x * w.x - a.y * w.y, a.x * w.y + a.y * w.x); }
fn rot2(a: vec4f, w: vec2f) -> vec4f { return vec4f(rot(a.xy, w), rot(a.zw, w)); }

//
fn butterflies(j: u32) -> u32 {
  var src = 0u;
  for (var span = 1u; span < N; span = span << 1u) {
    let k = j & (span - 1u);
    let ang = 3.14159265359 * f32(k) / f32(span);
    let w = vec2f(cos(ang), sin(ang));
    let a = sh[src + j];
    let b = rot2(sh[src + j + HALF], w);
    let o = (j - k) * 2u + k;
    let dst = N - src;
    sh[dst + o] = a + b;
    sh[dst + o + span] = a - b;
    src = dst;
    workgroupBarrier();
  }
  return src;
}
`;

export const ROWS =
  COMMON +
  /* wgsl */ `
struct Mode { h: vec4f, k: vec4f };
@group(0) @binding(0) var<storage, read> modes: array<Mode>;
@group(0) @binding(1) var<storage, read_write> mid: array<vec4f>;
@group(0) @binding(2) var<uniform> clock: vec4f;

fn iMul(a: vec2f) -> vec2f { return vec2f(-a.y, a.x); }
fn pack(a: vec2f, b: vec2f) -> vec2f { return a + iMul(b); }

fn evolve(idx: u32, band: u32, part: u32) -> vec4f {
  let m = modes[band * N * N + idx];
  let k = m.k.xy;
  let kl = length(k);
  if (m.k.z == 0.0 || kl == 0.0) { return vec4f(0.0); }
  var chops = ${arr(BANDS.map((b) => b.chop))};
  var leans = ${arr(BANDS.map((b) => b.lean))};
  var wxs = ${arr(lw.map((v) => v[0].toFixed(5)))};
  var wzs = ${arr(lw.map((v) => v[1].toFixed(5)))};
  let turns = fract(m.k.z * clock.x / ${f(LOOP)});
  let e = vec2f(cos(turns * TAU_), -sin(turns * TAU_));
  let fwd = rot(m.h.xy, e);
  let bwd = rot(m.h.zw, vec2f(e.x, -e.y));
  let h = fwd + bwd;
  let dir = k / kl;
  let chop = chops[band];
  let lean = vec2f(wxs[band], wzs[band]) * leans[band];
  //
  let ih = iMul(h);
  let dx = ih * (chop * dir.x) + h * lean.x;
  let dz = ih * (chop * dir.y) + h * lean.y;
  if (part == 0u) {
    return vec4f(pack(dx, dz), pack(h, iMul(dx) * k.y));
  }
  if (part == 1u) {
    return vec4f(pack(ih * k.x, ih * k.y), pack(iMul(dx) * k.x, iMul(dz) * k.y));
  }
  let om = m.k.z * TAU_ / ${f(LOOP)};
  let dh = -iMul(fwd - bwd) * om;          //
  let idh = iMul(dh);
  let vx = idh * (chop * dir.x) + dh * lean.x;
  let vz = idh * (chop * dir.y) + dh * lean.y;
  //
  let wavelen = TAU_ / kl;
  var wgt = (1.0 - smoothstep(120.0, 320.0, wavelen)) * 0.5 + 0.6 * (0.4 + 0.6 * smoothstep(38.0, 60.0, wavelen));
  if (band == 1u) { wgt = smoothstep(18.0, 34.0, wavelen); }
  let brk = h * kl * wgt;
  return vec4f(pack(vx, vz), pack(dh, brk));
}

@compute @workgroup_size(${GRID / 2}) fn main(@builtin(local_invocation_id) l: vec3u, @builtin(workgroup_id) g: vec3u) {
  let row = g.x; let band = g.y / 3u; let part = g.y % 3u;
  sh[l.x] = evolve(row * N + l.x, band, part);
  sh[l.x + HALF] = evolve(row * N + l.x + HALF, band, part);
  workgroupBarrier();
  let r = butterflies(l.x);
  let base = g.y * N * N;
  mid[base + l.x * N + row] = sh[r + l.x];
  mid[base + (l.x + HALF) * N + row] = sh[r + l.x + HALF];
}
`;

export const COLS =
  COMMON +
  /* wgsl */ `
@group(0) @binding(0) var<storage, read> mid: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> waves: array<vec4f>;
@compute @workgroup_size(${GRID / 2}) fn main(@builtin(local_invocation_id) l: vec3u, @builtin(workgroup_id) g: vec3u) {
  let base = g.y * N * N;
  let col = g.x;
  sh[l.x] = mid[base + col * N + l.x];
  sh[l.x + HALF] = mid[base + col * N + l.x + HALF];
  workgroupBarrier();
  let r = butterflies(l.x);
  waves[base + l.x * N + col] = sh[r + l.x];
  waves[base + (l.x + HALF) * N + col] = sh[r + l.x + HALF];
}
`;

export const PACK = /* wgsl */ `
const N = ${GRID}u;
@group(0) @binding(0) var<storage, read> waves: array<vec4f>;
@group(0) @binding(1) var oDisp: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(2) var oSlope: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(3) var oVel: texture_storage_2d_array<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let o = g.y * N + g.x;
  let b = g.z * 3u * N * N + o;
  let A = waves[b]; let B = waves[b + N * N]; let C = waves[b + 2u * N * N];
  let jxx = 1.0 + B.z; let jzz = 1.0 + B.w; let jxz = A.w;
  let J = jxx * jzz - jxz * jxz;
  let inv = 1.0 / max(J, 0.4);
  var s = vec2f(jzz * B.x - jxz * B.y, jxx * B.y - jxz * B.x) * inv;
  let lim = length(B.xy) * 2.5 + 0.02;
  let sl = length(s);
  if (sl > lim) { s *= lim / sl; }
  textureStore(oDisp, g.xy, g.z, vec4f(A.x, A.z, A.y, C.w));
  textureStore(oSlope, g.xy, g.z, vec4f(s, dot(s, s), J));
  textureStore(oVel, g.xy, g.z, vec4f(C.x, C.z, C.y, 0.0));
}
`;

export const DOWN = /* wgsl */ `
@group(0) @binding(0) var a0: texture_2d_array<f32>;
@group(0) @binding(1) var a1: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(2) var b0: texture_2d_array<f32>;
@group(0) @binding(3) var b1: texture_storage_2d_array<rgba16float, write>;
fn box(t: texture_2d_array<f32>, p: vec2i, l: i32) -> vec4f {
  return 0.25 * (textureLoad(t, p, l, 0) + textureLoad(t, p + vec2i(1, 0), l, 0) + textureLoad(t, p + vec2i(0, 1), l, 0) + textureLoad(t, p + vec2i(1, 1), l, 0));
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(a1);
  if (g.x >= d.x || g.y >= d.y) { return; }
  let p = vec2i(g.xy) * 2;
  textureStore(a1, g.xy, g.z, box(a0, p, i32(g.z)));
  textureStore(b1, g.xy, g.z, box(b0, p, i32(g.z)));
}
`;
