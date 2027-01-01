//
//
//
import { COMMON, walker } from './shaders.js';
const T = (b, n) => `@group(0) @binding(${b}) var ${n}: texture_2d<f32>;\n`;
const O = (b, n) => `@group(0) @binding(${b}) var ${n}: texture_storage_2d<rgba16float, write>;\n`;

//
//
export function scatterShaders(comp, full, sparse = false) {
  const SC = full ? 1 : 2,
    NMAX = full ? 48 : 20,
    STEP = full ? '1.0' : '1.5';
  const OWN = full ? 32 : 8,
    OSTEP = full ? '0.7' : '2.0';
  const HELP = /*wgsl*/ `
const FS = 4096.0; const CS = 4096.0;
fn hsz() -> vec2i { return (vec2i(u.res.xy) + ${SC - 1}) / ${SC}; }
// diagonal pattern picks which pixel stands for a 2x2 cell, so silhouettes do not lean one way
fn gp(h: vec2i) -> vec2i { return ${SC === 1 ? 'h' : 'h * 2 + ((h.x + h.y) & 1)'}; }
fn gH(h: vec2i) -> vec4f { return textureLoad(tG, clamp(gp(h), vec2i(0), vec2i(u.res.xy) - 1), 0); }
fn mixed(h: vec2i) -> bool { let tp = min(h / ${16 / SC}, vec2i(textureDimensions(tN)) - 1); ${sparse ? 'return fract(textureLoad(tN2, tp, 0).w * 0.5) > 0.25;' : 'let l = length(textureLoad(tN, tp, 0).xy); return l > 0.6 && textureLoad(tN2, tp, 0).y >= 0.25 * l + 0.6;'} }
// gentle shoulder that bounds the fixed-point sums while keeping most highlight energy
fn enc(c: vec3f) -> vec3f { return min(c / (1.0 + c * 0.05), vec3f(20.0)); }
fn dec(c: vec3f) -> vec3f { return c / max(1.0 - c * 0.05, vec3f(0.05)); }
`;
  const splat =
    COMMON +
    T(2, 'tG') +
    T(3, 'tC') +
    T(4, 'tN') +
    T(5, 'tN2') +
    `@group(0) @binding(6) var<storage, read_write> acc: array<atomic<u32>>;\n` +
    HELP +
    /*wgsl*/ `
fn rotv(v: vec2f, a: f32) -> vec2f { let c = 1.0 - 0.5 * a * a; let n = a * (1.0 - a * a / 6.0); return vec2f(v.x * c - v.y * n, v.x * n + v.y * c); }
fn put(q: vec2i, c: vec3f, w: f32, z: f32, kz: f32, v0: vec2f, l0: f32) {
  let s = hsz(); if (w < 0.002 || any(q < vec2i(0)) || any(q >= s)) { return; }
  let g = gH(q);
  // parts that move differently are separate even across a small depth gap
  let other = saturate((length(g.xy - v0) - 1.0) / (0.35 * l0 + 1.0));
  let f = saturate(((1.0 / g.w) - z) * kz * mix(1.0, 4.0, other) - 0.25) * w;${sparse ? ' if (f > 0.0001 && !mixed(q)) { return; }' : ''}
  let k = vec4u(vec4f(c * f * CS, f * FS) + 0.5); if (k.w == 0u) { return; }
  let i = u32(q.y * s.x + q.x) * 4u;
  atomicAdd(&acc[i], k.x); atomicAdd(&acc[i + 1u], k.y); atomicAdd(&acc[i + 2u], k.z); atomicAdd(&acc[i + 3u], k.w);
}
${sparse ? 'fn body(g: vec2i) {' : '@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {'}
  let h = vec2i(g.xy); if (any(h >= hsz()) || !mixed(h)) { return; }
  let s = gH(h); var v = s.xy / ${SC}.0; let l = length(v); if (l < 0.4) { return; }
  let l0 = length(s.xy);
  let z = 1.0 / s.w; let kz = 1.0 / (0.015 * z + 0.02);
  let tp = min(h / ${16 / SC}, vec2i(textureDimensions(tN)) - 1);
  let rot = clamp(textureLoad(tN2, tp, 0).z, -0.35, 0.35); var w = 0.0;
  if (abs(rot) > 0.03 && length(s.xy - textureLoad(tN, tp, 0).xy) < 0.5 * l0 + 3.0) { w = rot; v = rotv(v, clamp(0.5 * rot / max(u.mb.x, 0.1), -0.5, 0.5)); }
  let c = enc(safe(textureSampleLevel(tC, sl, (vec2f(h) * ${SC}.0 + ${(SC / 2).toFixed(1)}) * u.res.zw, 0.0).rgb));
  let n = clamp(i32(ceil(l * 2.0 / ${STEP})), 2, ${NMAX}); let wt = 1.0 / f32(n);
  let j = (ign(vec2f(h)) - 0.5) * 0.8;
  let perp = vec2f(-v.y, v.x) * 0.5 * w;
  for (var i = 0; i < ${NMAX}; i++) {
    if (i >= n) { break; }
    let t = (f32(i) + 0.5 + j) * wt * 2.0 - 1.0;
    let q = vec2f(h) + v * t + perp * (t * t);
    ${full ? '' : 'if (l > 4.0) { put(vec2i(round(q)), c, wt, z, kz, s.xy, l0); continue; } // long streaks: one deposit each, smoothed in resolve'}
    let b = floor(q); let f = q - b; let bi = vec2i(b);
    if (abs(v.x) > abs(v.y)) { let x = i32(round(q.x)); put(vec2i(x, bi.y), c, wt * (1.0 - f.y), z, kz, s.xy, l0); put(vec2i(x, bi.y + 1), c, wt * f.y, z, kz, s.xy, l0); }
    else { let y = i32(round(q.y)); put(vec2i(bi.x, y), c, wt * (1.0 - f.x), z, kz, s.xy, l0); put(vec2i(bi.x + 1, y), c, wt * f.x, z, kz, s.xy, l0); }
  }
}` +
    (sparse ? walker(0) : '');
  const resolve =
    COMMON +
    T(2, 'tG') +
    T(3, 'tN') +
    T(4, 'tN2') +
    `@group(0) @binding(5) var<storage, read> acc: array<u32>;\n` +
    O(6, 'oQ') +
    HELP +
    /*wgsl*/ `
${full ? '' : 'var<private> NB: array<vec2i, 8> = array<vec2i, 8>(vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1), vec2i(1, 1), vec2i(-1, 1), vec2i(1, -1), vec2i(-1, -1));'}
fn at(h: vec2i) -> vec4f { let s = hsz(); let q = clamp(h, vec2i(0), s - 1); let i = u32(q.y * s.x + q.x) * 4u; return vec4f(vec3f(f32(acc[i]), f32(acc[i + 1u]), f32(acc[i + 2u])) / CS, f32(acc[i + 3u]) / FS); }
${sparse ? 'fn body(g: vec2i) {' : '@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {'}
  let h = vec2i(g.xy); if (any(h >= hsz())) { return; }
  if (!mixed(h)) { textureStore(oQ, h, vec4f(0.0)); return; }
  let z = gH(h).w;
  var F = at(h) * 2.0; var ws = 2.0;
  for (var i = 0; i < 8; i++) {
    let o = ${full ? 'vec2i(round(tap(128 + i) * 1.9)); let q = h + o; let w = select(0.0, 0.2, abs(gH(q).w - z) < 0.03 * z);' : 'NB[i]; let q = h + o; let w = select(0.0, select(0.3, 0.2, i > 3), abs(gH(q).w - z) < 0.03 * z);'}
    F += at(q) * w; ws += w;
  }
  F /= ws; let a = saturate(F.w);
  textureStore(oQ, h, vec4f(dec(F.rgb / max(F.w, 1e-4)) * a, a));
}` +
    (sparse ? walker(0) : '');
  const hook = 'c = motion(fc, c, gc, tl.xy, t2, select(0.0, rc * 0.8, rc > 0.6));';
  if (!comp.includes(hook)) throw new Error('lens: compose hook missing');
  const body = comp
    .replace(hook, 'c = scattered(fc, c, gc, tl.xy, t2, select(0.0, rc * 0.8, rc > 0.6));')
    .replace('@group(0) @binding(0) var<uniform> u: U;', '@group(0) @binding(0) var<uniform> u: U;\n' + T(9, 'tQ'))
    .replace(
      'fn compose(',
      /*wgsl*/ `// keeps one extreme specular texel from striping a long streak
fn knee(c: vec3f, k: f32) -> vec3f {
  let l = lum(c) * u.up.w; if (l <= 4.0) { return c; }
  let e = l - 4.0; return c * mix(1.0, (4.0 + e / (1.0 + e / 8.0)) / l, k);
}
// Shutter integral of the surface under this pixel: taps on the same or a farther surface. Taps hidden by a
// nearer surface take the opposite tap.
fn ownStreak(fc: vec2f, c: vec3f, gc: vec4f, rot: f32, br: f32) -> vec3f {
  let w = select(0.0, clamp(rot, -0.35, 0.35), abs(rot) > 0.03);
  let v = rotv(gc.xy, clamp(0.5 * w / max(u.mb.x, 0.1), -0.5, 0.5)); let l = length(v);
  let n = clamp(i32(ceil(max(l, br * 1.5) / ${OSTEP})), ${full ? 8 : 2}, ${OWN}); let inv = 1.0 / f32(n);
  let zc = 1.0 / gc.w; let kz = 1.0 / (0.015 * zc + 0.02);
  let dir = v / max(l, 1e-3); let nr = vec2f(-dir.y, dir.x) * min(br, 2.5);
  let tol = 0.4 * l + 2.0;
  let kn = saturate((l - 2.0 * u.dof.w) / (6.0 * u.dof.w));
  // two color taps per depth tap, so thin highlights do not break into separate copies
  ${full ? '' : 'let dd = v * (inv * 0.25);'}
  var B = knee(c, kn) * (0.2 * inv); var bw = 0.2 * inv;
  for (var i = 0; i < ${OWN}; i++) {
    if (i >= n) { break; }
    let t = (f32(i) + 0.5) * inv;
    let o = v * t + vec2f(-v.y, v.x) * (0.5 * w * t * t);
    let q = nr * (fract(f32(i) * 0.618034 + 0.2) * 1.6 - 0.8);
    let pa = fc + o + q; let pb = fc - o + vec2f(-v.y, v.x) * (w * t * t) - q;
    let ga = textureLoad(tG, ip(pa), 0); let gb = textureLoad(tG, ip(pb), 0);
    ${full ? 'let ca = knee(cL(pa), kn); let cb = knee(cL(pb), kn);' : 'let ca = knee(0.5 * (cL(pa + dd) + cL(pa - dd)), kn); let cb = knee(0.5 * (cL(pb + dd) + cL(pb - dd)), kn);'}
    let ka = kz * mix(1.0, 4.0, saturate((length(ga.xy - gc.xy) - 1.0) / tol));
    let kb = kz * mix(1.0, 4.0, saturate((length(gb.xy - gc.xy) - 1.0) / tol));
    let fa = saturate((zc - 1.0 / ga.w) * ka - 0.25); let fb = saturate((zc - 1.0 / gb.w) * kb - 0.25);
    let both = fa * fb; let keep = 1.0 - both;
    B += (mix(ca, cb, fa) + mix(cb, ca, fb)) * (inv * keep);
    bw += 2.0 * inv * keep;
  }
  return mix(c, B / bw, fadeIn(max(l, br)));
}
fn scattered(fc: vec2f, c: vec3f, gc: vec4f, vn: vec2f, t2: vec4f, br: f32) -> vec3f {
  let ln = length(vn);
  if (${sparse ? 'fract(t2.w * 0.5) < 0.25' : 't2.y < 0.25 * ln + 0.6'}) { return motion(fc, c, gc, vn, t2, br); }
  var base = c;
  if (length(gc.xy) > 0.6) { base = ownStreak(fc, c, gc, t2.z, br); }
  ${
    SC === 1
      ? 'let F = textureLoad(tQ, vec2i(fc), 0) * fadeIn(ln);'
      : `let q = fc * 0.5 - 0.5; let b = vec2i(floor(q)); let fr = q - floor(q); let mx = vec2i(textureDimensions(tQ)) - 1;
  var F = vec4f(0.0); var ws = 0.0;
  for (var i = 0; i < 4; i++) {
    let o = vec2i(i & 1, i >> 1u); let p = clamp(b + o, vec2i(0), mx);
    let k = mix(1.0 - fr, fr, vec2f(o)); let w = (k.x * k.y + 0.01) * (saturate(1.0 - abs(textureLoad(tG, min(p * 2 + ((p.x + p.y) & 1), vec2i(u.res.xy) - 1), 0).w - gc.w) / (0.04 * gc.w)) + 0.01);
    F += ${sparse ? `select(vec4f(0.0), textureLoad(tQ, p, 0), fract(textureLoad(tN2, p / ${16 / SC}, 0).w * 0.5) > 0.25)` : 'textureLoad(tQ, p, 0)'} * w; ws += w;
  }
  F = F / ws * fadeIn(ln);`
  }
  return base * (1.0 - F.a) + F.rgb;
}
fn compose(`,
    );
  if (!sparse) return { src: { splat, resolve }, comp: body, SC };
  const wipe =
    COMMON +
    `@group(0) @binding(6) var<storage, read_write> acc: array<vec4u>;
fn body(h: vec2i) {
  let s = (vec2i(u.res.xy) + ${SC - 1}) / ${SC}; if (any(h >= s)) { return; }
  let i = h.y * s.x + h.x; if (acc[i].w != 0u) { acc[i] = vec4u(0u); }
}` +
    walker(0);
  return { src: { splat, resolve, wipe }, comp: body, SC };
}
