import { CFG } from './pages.js';
import { HELPERS_WGSL } from './helpers.js';

const APRON = 8,
  W = CFG.slot + 2 * APRON;
export const SCRATCH = W;
const C = `
const T0 = ${CFG.texel.toExponential(10)};
const INNER = ${CFG.inner}.0; const BORDER = ${CFG.border}.0; const SLOT = ${CFG.slot}; const SIDE = ${CFG.side};
const LEVELS = ${CFG.levels}; const WIN = ${CFG.win}; const ANISO = ${CFG.aniso}.0;
const ATLAS = ${CFG.side * CFG.slot}.0;
fn enc(v: f32) -> f32 { return saturate((v + 2.5) / 4.0); }
fn dec(v: f32) -> f32 { return exp2(v * 4.0 - 2.5); }
`;

const SITE = /* wgsl */ `
struct GU {
  terr: vec4f,
  siteO: vec4f,
  siteF: vec4f,
  siteS: vec4f,
  sun: vec4f,
  k: vec4f,
  k2: vec4f,
  gain: array<vec4f, ${CFG.levels}>,
  cal: array<vec4f, 12>,
};
`;

export const genWGSL = (ground, charts) =>
  HELPERS_WGSL +
  C +
  SITE +
  charts +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> G: GU;
@group(0) @binding(1) var<storage, read> jobs: array<vec4i>;
@group(0) @binding(2) var<storage, read_write> scratch: array<vec4f>;
@group(0) @binding(4) var siteT: texture_2d<f32>;
@group(0) @binding(5) var heightT: texture_2d<f32>;
@group(0) @binding(6) var smp: sampler;
@group(0) @binding(7) var ownT: texture_2d<u32>;
@group(0) @binding(8) var formT: texture_2d<f32>;
@group(0) @binding(9) var csmp: sampler;
@group(0) @binding(10) var rsmp: sampler;
` +
  ground +
  /* wgsl */ `
const SW = ${W}; const AP = ${APRON};

fn gHeight(p: vec2f) -> f32 {
  let n = vec2i(textureDimensions(heightT));
  let s = clamp((p - G.terr.xy) * G.terr.zw * vec2f(n) - 0.5, vec2f(0.0), vec2f(n - 2));
  let i = vec2i(s); let f = s - vec2f(i);
  return mix(mix(textureLoad(heightT, i, 0).r, textureLoad(heightT, i + vec2i(1, 0), 0).r, f.x), mix(textureLoad(heightT, i + vec2i(0, 1), 0).r, textureLoad(heightT, i + vec2i(1, 1), 0).r, f.x), f.y);
}

fn gShelter(p: vec2f) -> f32 {
  return textureSampleLevel(formT, smp, chUV(FORM, p).xy, 0.0).z;
}
fn mixD(a: Detail, b: Detail, t: f32) -> Detail {
  return Detail(mix(a.alb, b.alb, t), mix(a.edge, b.edge, t), mix(a.height, b.height, t), mix(a.cavity, b.cavity, t), mix(a.cover, b.cover, t));
}
var<private> oSun: f32;
var<private> oTint: f32;
var<private> oShow: f32;
var<private> oRock: f32;

fn gBaked(p: vec2f, r: f32, texel: f32) -> f32 {
  let uv = chUV(gCh, p).xy;
  let l0 = gLod(0.0); let l1 = gLod(r);
  let n0 = chN(gCh, uv, l0); let n1 = chN(gCh, uv, l1);
  let m0 = chM(gCh, uv, l0); let m1 = chM(gCh, uv, l1);
  let R = chRelief(gCh, p, uv, texel, r);
  let a0 = normalize(n0 - vec3f(R.g0.x, 0.0, R.g0.y) * n0.y);
  let a1 = normalize(n1 - vec3f(R.g1.x, 0.0, R.g1.y) * n1.y);
  let s0 = max(dot(a0, G.sun.xyz), 0.0) * m0.z * R.vis.x; let s1 = max(dot(a1, G.sun.xyz), 0.0) * m1.z * R.vis.y;
  let k = G.k.w;
  let t0 = s0 * k + m0.y * R.ao.x; let t1 = s1 * k + m1.y * R.ao.y;
  return log2(t0 / max(t1, 0.05)) + R.tone;
}

fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  let h = gHeight(p);
  oSun = 0.0; oTint = 0.0; oShow = -3.0; oRock = 0.0;
  var ch = 0; var chw = 0.0; var hol = 0.0;
  if (G.siteS.z > 0.5) {
    let q = p - G.siteO.xy;
    let s = (vec2f(dot(q, G.siteO.zw), dot(q, G.siteF.xy)) - G.siteF.zw) * G.siteS.xy;
    if (all(s > vec2f(0.0)) && all(s < vec2f(1.0))) {
      ch = i32(textureLoad(ownT, vec2i(s * vec2f(textureDimensions(ownT))), 0).x);
      let sv = textureSampleLevel(siteT, smp, s, 0.0);
      chw = smoothstep(0.3, 0.8, sv.x); hol = sv.y;
    }
  }
  if (ch == 0 && chv(FORM, 2).x > 0.0) {
    let u = chUV(FORM, p);
    if (all(u.xy > vec2f(0.0)) && all(u.xy < vec2f(1.0))) {
      let sv = textureSampleLevel(formT, smp, u.xy, 0.0); chw = smoothstep(0.4, 0.9, sv.x); hol = sv.y;
      if (chw > 0.0) { ch = FORM; }
    }
  }
  chw *= 1.0 - smoothstep(0.03, 0.07, texel);
  if (ch == 0 || chw <= 0.0) { ch = 0; chw = 0.0; }
  var Gd = Detail(0.0, 0.0, 0.0, 0.0, 0.0);
  if (ch != 0) {
    gCh = ch; gTx = texel; gSt = chS(ch); gK = 0.58 / gSt.x; gMid = chMid(ch);
    let u = chUV(ch, p); gMt = u.z;
    let col = chA(ch, u.xy, gLod(texel));
    let mk = chM(ch, u.xy, gLod(texel));
    let L0 = gL(col);
    oShow = L0 - gMid - 2.6;
    let jag0 = st_noise(p / 0.02) * 0.2 * st_fade(0.01, texel);
    let isForm = ch == FORM;
    gSc = select(1.4, 1.5, isForm);
    gAng = chAng(ch); gStretch = select(1.35, 1.15, isForm); gGain = select(1.45, 1.25, isForm); g_space(false);
    gSea = isForm; gHt = h;
    let cs = col / (col.r + col.g + col.b + 1e-4);
    let grown = select(smoothstep(0.015, 0.05, max(cs.g - cs.r - gSt.y, cs.r - cs.b - gSt.z - 0.08)), 0.0, isForm);
    let rk0 = smoothstep(0.4, 0.6, mk.x * (1.0 - grown) + jag0);
    let wet = select(0.0, 1.0 - smoothstep(0.55, 0.9, h), isForm);
    let mw = chM(ch, u.xy, gLod(0.12));
    gHollow = saturate(max(hol, smoothstep(0.97, 0.7, mw.x) * 0.9));
    gTint = 0.0; gSun = 0.0;
    var tread = 0.0;
    if (rk0 <= 0.99) {
      var pth = 0.0; var cr0 = 0.0;
      if (!isForm) { pth = g_bare(p, 0.04); if (pth > 0.01) { cr0 = g_bare(p, 0.45); } }
      Gd = g_guidedSoil(p, texel, L0, col, pth, cr0);
      tread = gSun;
    }
    if (rk0 > 0.01) {
      let t0 = gTint; gSun = 0.0;
      let Rk = g_guidedRock(p, texel, L0, wet, 1.0);
      if (rk0 > 0.99) { Gd = Rk; } else { Gd = mixD(Gd, Rk, rk0); gTint = mix(t0, gTint, rk0); tread *= 1.0 - rk0; }
    }
    let mag = (1.0 - smoothstep(gMt * 0.45, gMt * 1.3, texel)) * mix(0.5, 1.0, rk0);
    let ease = max(mag * G.k.z * select(1.0, 0.5, isForm) * (1.0 - 0.6 * g_softAt(texel)), tread * 0.7);
    if (ease > 0.0) {
      Gd.alb -= clamp(gBaked(p, select(max(gMt * 5.0, 0.03 + tread * 0.05), max(gMt * 2.5, 0.012), isForm), texel), -0.9, 1.2) * ease;
    }
    oRock = rk0;
    let cal = mix(G.cal[(ch - 1) * 2], G.cal[(ch - 1) * 2 + 1], 1.0 - smoothstep(0.001, 0.0035, texel));
    let cw = 1.0 - smoothstep(0.01, 0.03, texel);
    Gd.alb += mix(cal.z, cal.x, rk0) * cw;
    oSun = cal.y * cw;
    oTint = gTint + cal.w * rk0 * cw;
    Gd.edge = 0.0; Gd.cover = chw;
  }
  return Gd;
}

@compute @workgroup_size(8, 8) fn gen(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u32(SW) || id.y >= u32(SW)) { return; }
  let j = jobs[id.z];
  var texel = T0 * exp2(f32(j.z));
  var p = (vec2f(j.xy) * INNER + vec2f(id.xy) - BORDER - f32(AP) + 0.5) * texel;
  if (j.w < 0) {
    texel = bitcast<f32>(j.z);
    p = bitcast<vec2f>(j.xy) + (vec2f(id.xy) + 0.5) * texel;
  }
  let D = detail(p, texel, 0u);
  let i = ((i32(id.z) * SW + i32(id.y)) * SW + i32(id.x));
  scratch[i * 2] = vec4f(D.alb, D.height, D.cavity, D.cover);
  scratch[i * 2 + 1] = vec4f(oSun, oTint, oShow, oRock);
}
`;

export const DERIVE_WGSL =
  C +
  SITE +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> G: GU;
@group(0) @binding(1) var<storage, read> jobs: array<vec4i>;
@group(0) @binding(2) var<storage, read> scratch: array<vec4f>;
@group(0) @binding(3) var atlas: texture_storage_2d_array<rgba8unorm, write>;
const SW = ${W}; const AP = ${APRON};
fn at(base: i32, x: i32, y: i32) -> vec4f {
  return scratch[(base + clamp(y, 0, SW - 1) * SW + clamp(x, 0, SW - 1)) * 2];
}
fn hAt(base: i32, q: vec2f) -> f32 { let i = vec2i(round(q)); return at(base, i.x, i.y).y; }
@compute @workgroup_size(8, 8) fn derive(@builtin(global_invocation_id) id: vec3u) {
  let j = jobs[id.z];
  let texel = T0 * exp2(f32(j.z));
  let base = i32(id.z) * SW * SW;
  let x = i32(id.x) + AP; let y = i32(id.y) + AP;
  let c = at(base, x, y);
  let e = scratch[(base + y * SW + x) * 2 + 1];
  let gx = (at(base, x + 1, y).y - at(base, x - 1, y).y) / (2.0 * texel);
  let gy = (at(base, x, y + 1).y - at(base, x, y - 1).y) / (2.0 * texel);
  let n = normalize(vec3f(-gx * G.k.x, 1.0, -gy * G.k.x));
  let L = G.sun.xyz;
  let flat = max(L.y, 0.25);
  var lit = clamp(max(dot(n, L), 0.0) / flat, 0.0, 2.2);
  let sd = L.xz / max(length(L.xz), 1e-3);
  let rise = L.y / max(length(L.xz), 1e-3) * texel / max(G.k.x, 0.1);
  var occ = 0.0;
  for (var i = 1; i <= 6; i++) {
    let s = f32(i) * 1.3;
    let dh = hAt(base, vec2f(f32(x), f32(y)) + sd * s) - c.y - rise * s;
    occ = max(occ, saturate(dh / (texel * 0.5)));
  }
  lit *= 1.0 - 0.75 * occ;
  var avg = 0.0;
  for (var i = 0; i < 8; i++) {
    let a = f32(i) * 0.7854; avg += hAt(base, vec2f(f32(x), f32(y)) + vec2f(cos(a), sin(a)) * 5.0);
  }
  avg /= 8.0;
  let cav = clamp((avg - c.y) / texel * 0.5, -0.5, 1.0);
  let g = G.gain[j.z];
  let gentle = 1.0 - 0.35 * (1.0 - smoothstep(0.001, 0.0024, texel));
  let ao = clamp(1.0 - (0.4 * c.z + 0.3 * cav) * gentle, 0.3, 1.3);
  let alb = c.x + log2(ao * g.x);
  let sun = log2(max(lit * (1.0 - 0.3 * c.z) * g.y, 0.05)) * gentle + e.x;
  let slot = j.w; let per = SIDE * SIDE;
  let o = vec2i((slot % SIDE) * SLOT, ((slot % per) / SIDE) * SLOT) + vec2i(id.xy);
  textureStore(atlas, o, slot / per, vec4f(enc(alb), enc(sun), clamp(e.y, -1.0, 1.0) * 0.5 + 0.5, c.w));
}
`;

const VIEW = /* wgsl */ `
struct VU {
  ray: vec4f,
  right: vec4f,
  up: vec4f,
  fwd: vec4f,
  cam: vec4f,
  res: vec4f,
  k: vec4f,
  k2: vec4f,
  k3: vec4f,
  sunC: vec4f, ambC: vec4f,
  org: array<vec4i, ${CFG.levels / 2}>,
};
@group(0) @binding(0) var<uniform> U: VU;
fn vray(px: vec2f) -> vec3f { let r = px * U.ray.xy + U.ray.zw; return U.right.xyz * r.x + U.up.xyz * r.y + U.fwd.xyz; }
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn isGround(a: f32) -> bool { return a > 3.96 && a < 7.96; }
fn cellOf(l: i32, q0: vec2f) -> i32 {
  let o4 = U.org[l >> 1u]; let o = select(o4.xy, o4.zw, (l & 1) == 1);
  let r = vec2i(floor(q0 / (INNER * f32(1 << u32(l))))) - o;
  if (any(r < vec2i(0)) || any(r >= vec2i(WIN))) { return -1; }
  return (l * WIN + r.y) * WIN + r.x;
}
`;

export const PREP_WGSL =
  C +
  VIEW +
  /* wgsl */ `
@group(0) @binding(1) var dT: texture_depth_2d;
@group(0) @binding(2) var oT: texture_storage_2d<rgba16float, write>;
fn zAt(p: vec2i) -> f32 { return U.fwd.w / max(textureLoad(dT, clamp(p, vec2i(0), vec2i(U.res.xy) - 1), 0), 1e-7); }
fn pAt(p: vec2i) -> vec3f { let q = clamp(p, vec2i(0), vec2i(U.res.xy) - 1); return vray(vec2f(q) + 0.5) * zAt(q); }
@compute @workgroup_size(8, 8) fn prep(@builtin(global_invocation_id) id: vec3u) {
  let sz = textureDimensions(oT); if (any(id.xy >= sz)) { return; }
  let dv = i32(U.k2.z);
  let p = min(vec2i(id.xy) * dv + dv / 2, vec2i(U.res.xy) - 1);
  let z = min(zAt(p), 2000.0);
  let c = vray(vec2f(p) + 0.5) * z;
  let s = dv;
  let l = c - pAt(p - vec2i(s, 0)); let r = pAt(p + vec2i(s, 0)) - c;
  let u = c - pAt(p - vec2i(0, s)); let d = pAt(p + vec2i(0, s)) - c;
  let dx = select(r, l, dot(l, l) < dot(r, r)); let dy = select(d, u, dot(u, u) < dot(d, d));
  var n = cross(dy, dx); let nl = length(n);
  n = select(vec3f(0.0, 1.0, 0.0), n / nl, nl > 1e-12 && nl < 1e6);
  if (dot(n, c) > 0.0) { n = -n; }
  let V = normalize(c);
  let ndv = min(dot(n, V), -0.08);
  let ps = z * U.up.w;
  let rx = U.right.xyz * ps; let ry = U.up.xyz * ps;
  let fx = rx - V * (dot(n, rx) / ndv); let fy = ry - V * (dot(n, ry) / ndv);
  let lx = length(fx.xz); let ly = length(fy.xz);
  let major = max(lx, ly); let minor = max(min(lx, ly), ps);
  let f = max(minor, major / ANISO);
  var lv = clamp(log2(max(f, 1e-6) / T0) + U.cam.w, U.right.w, f32(LEVELS - 1));
  let q0 = (U.cam.xz + c.xz) / T0;
  for (var i = 0; i < LEVELS; i++) {
    let l = i32(floor(lv));
    if (l >= LEVELS - 1 || cellOf(l, q0) >= 0) { break; }
    lv = f32(l + 1);
  }
  var ax = select(fy.xz, fx.xz, lx > ly) * 0.25 * min(1.0, ANISO * f / max(major, 1e-6)) / (T0 * exp2(floor(lv)));
  ax *= U.k3.x;
  if (major <= minor * 1.8) { ax = vec2f(0.0); }
  textureStore(oT, id.xy, vec4f(lv, n.y, ax));
}
`;

export const APPLY_WGSL =
  C +
  VIEW +
  /* wgsl */ `
@group(0) @binding(1) var dT: texture_depth_2d;
@group(0) @binding(2) var aT: texture_2d<f32>;
@group(0) @binding(3) var gT: texture_2d<f32>;
@group(0) @binding(4) var atlas: texture_2d_array<f32>;
@group(0) @binding(5) var smp: sampler;
@group(0) @binding(6) var<storage, read> table: array<vec2u>;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}

const NEUTRAL = vec4f(0.625, 0.625, 0.5, 0.0);
const KEEP = vec4f(1.0);

fn entry(l: i32, q0: vec2f) -> vec2u {
  let i = cellOf(l, q0);
  if (i < 0) { return vec2u(0u); }
  return table[i];
}
fn place(e: u32, q0: vec2f) -> vec3f {
  let slot = i32(e & 0xfffu) - 1; let per = SIDE * SIDE;
  let q = q0 / f32(1 << ((e >> 12u) & 15u));
  let loc = q - floor(q / INNER) * INNER + BORDER;
  let o = vec2f(f32((slot % SIDE) * SLOT), f32(((slot % per) / SIDE) * SLOT));
  return vec3f((o + loc) / ATLAS, f32(slot / per));
}
fn tap(a: vec3f, o: vec2f) -> vec4f { return textureSampleLevel(atlas, smp, a.xy + o, i32(a.z), 0.0); }
fn level(l: i32, q0: vec2f, ax: vec2f) -> vec4f {
  let e = entry(l, q0);
  if (e.x == 0u) { return NEUTRAL; }
  let a = place(e.x, q0);
  var s: vec4f;
  if (ax.x != 0.0 || ax.y != 0.0) {
    let o = ax / (ATLAS * f32(1 << u32(i32((e.x >> 12u) & 15u) - l)));
    s = 0.5 * (tap(a, -o) + tap(a, o));
  } else { s = tap(a, vec2f(0.0)); }
  let w = e.x >> 16u;
  if (w < 255u) {
    var b = NEUTRAL;
    if (e.y != 0u) { b = tap(place(e.y, q0), vec2f(0.0)); }
    s = mix(b, s, f32(w) / 255.0);
  }
  return s;
}
fn hue(l: f32) -> vec3f { return 0.5 + 0.5 * cos(6.2832 * (l * 0.13 + vec3f(0.0, 0.33, 0.67))); }

@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let px = vec2i(fc.xy);
  let az = textureLoad(aT, px, 0).z;
  if (!isGround(az)) { return KEEP; }
  let d = textureLoad(dT, px, 0);
  if (d <= 0.0) { return KEEP; }
  let rel = vray(fc.xy) * (U.fwd.w / d);
  let w = U.cam.xyz + rel;
  let foot = length(rel) * U.up.w;
  if (foot > U.k2.y || w.y < -0.05) { return KEEP; }
  var share = az - 4.0; if (share > 1.5) { share = 0.6; } share = saturate(share);

  let g = textureLoad(gT, px / i32(U.k2.z), 0);
  let gs = textureSampleLevel(gT, smp, fc.xy / (U.k2.z * vec2f(textureDimensions(gT))), 0.0);
  let lv = select(g.x, gs.x, abs(gs.x - g.x) < 0.75);
  let ny = select(g.y, gs.y, abs(gs.x - g.x) < 0.75);
  let l0 = i32(floor(lv)); let fr = lv - f32(l0);
  let q0 = w.xz / T0;
  let ax = clamp(g.zw * exp2(floor(g.x) - f32(l0)), vec2f(-3.0), vec2f(3.0));
  var s = level(l0, q0, ax);
  let bl = smoothstep(U.k2.w, 1.0, fr);
  if (bl > 0.0 && l0 + 1 < LEVELS) { s = mix(s, level(l0 + 1, q0, ax * 0.5), bl); }

  if (U.k.w > 0.5 && U.k.w < 1.5) { return vec4f(hue(f32((entry(l0, q0).x >> 12u) & 15u)) * 1.6, 1.0); }
  if (s.w <= 0.004) { return KEEP; }
  let alb = dec(s.x); let sun = dec(s.y); let tint = s.z * 2.0 - 1.0;
  let steep = smoothstep(0.55, 0.85, ny);
  let low = 1.0 - smoothstep(0.75, 1.05, w.y);
  let fadeK = (1.0 - smoothstep(U.k2.x, U.k2.y, foot)) * smoothstep(-0.1, 0.0, w.y) * mix(mix(0.25, 0.9, low), 1.0, steep) * s.w;
  let k = U.k.x * fadeK;
  let A = mix(1.0, alb, k);
  let S = mix(1.0, sun, k * U.k.y);
  let lc = (1.0 - share) * U.ambC.rgb; let dc = share * U.sunC.rgb;
  let lit = (lc + dc * S) / max(lc + dc, vec3f(1e-3));
  var m = A * lit;
  let t = tint * U.k.z * k;
  let tc = select(vec3f(0.93, 1.03, 0.97), vec3f(1.3, 0.97, 0.55), t > 0.0);
  m *= mix(vec3f(1.0), tc / luma(tc), abs(t));
  if (U.k.w > 1.5) { return vec4f(vec3f(select(1.0, 0.0, fadeK > 0.2)), 1.0); }
  return vec4f(clamp(m, vec3f(0.0), vec3f(4.0)), 1.0);
}
`;
