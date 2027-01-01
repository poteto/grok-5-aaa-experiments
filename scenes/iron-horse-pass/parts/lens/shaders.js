//

const f1 = (x) => (+x).toFixed(2);
export const COMMON = /*wgsl*/ `
struct U {
  res: vec4f,    // w, h, 1/w, 1/h
  hres: vec4f,   // gather w, h, 1/w, 1/h
  eye: vec4f,    // w near plane
  fwd: vec4f,    // w aux layer count
  rgt: vec4f,    // right * tan(fovX/2), w legacy body count
  up: vec4f,     // up * tan(fovY/2), w exposure used only to tame highlights
  mb: vec4f,     // (shutter/dt)/2, max half length px, jitter, debug view
  dof: vec4f,    // coc = y - x/z, z max coc px, w = h/1080
  misc: vec4f,   // synthetic motion, gather on, lateral color, arc correction
  vp: mat4x4f,
  pvp: mat4x4f,
  body: array<vec4f, 24>,
  kern: array<vec4f, 72>,
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var sl: sampler;
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
fn safe(c: vec3f) -> vec3f { let b = bitcast<vec3u>(c) & vec3u(0x7f800000u); return select(clamp(c, vec3f(0.0), vec3f(4000.0)), vec3f(0.0), b == vec3u(0x7f800000u)); }
// soft shoulder so that one extreme texel cannot sparkle in the bokeh
fn tame(c: vec3f) -> vec3f { let l = lum(c) * u.up.w; if (l <= 16.0) { return c; } let k = l - 16.0; return c * ((16.0 + k / (1.0 + k / 32.0)) / l); }
fn cocOf(iz: f32) -> f32 { return clamp(u.dof.y - u.dof.x * iz, -u.dof.z, u.dof.z); }
fn tap(i: i32) -> vec2f { let k = u.kern[i >> 1u]; return select(k.xy, k.zw, (i & 1) == 1); }
`;
const T = (b, n) => `@group(0) @binding(${b}) var ${n}: texture_2d<f32>;\n`;
const O = (b, n) => `@group(0) @binding(${b}) var ${n}: texture_storage_2d<rgba16float, write>;\n`;

//
//
export const GROUPS = 400;
export const wlB = (b, rw) =>
  `@group(0) @binding(${b}) var<storage, ${rw ? 'read_write' : 'read'}> wl: array<${rw ? 'atomic<u32>' : 'u32'}>;\n`;
//
export const walker = (k) =>
  wlB(10, false) +
  `@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_id) lid: vec3u) {
  let n = min(wl[${k}], 400000u); let o = 4u + ${k}u * wl[3];
  for (var i = wg.x; i < n; i += ${GROUPS}u) {
    let id = wl[o + i];
    body(vec2i(i32(id & 0xffffu), i32(id >> 16u)) * 8 + vec2i(lid.xy));
  }
}`;
export function shaders({ ds, mbPairs, taps, small, ref, span, probes, sparse = false }) {
  const TG = ds === 1 ? 16 : 8; //
  const TS = f1(16); //
  const NEAR0 = ds === 1 ? 0.6 : 1.2,
    NEAR1 = ds === 1 ? 1.2 : 2.6; //
  const FAR0 = ds === 1 ? 0.5 : 2.2,
    FAR1 = ds === 1 ? 0.9 : 3.6; //
  const prep =
    COMMON +
    T(2, 'tC') +
    `@group(0) @binding(3) var tD: texture_depth_2d;\n` +
    T(4, 'tV') +
    T(5, 'tA0') +
    T(6, 'tA1') +
    T(7, 'tA2') +
    T(8, 'tA3') +
    O(9, 'oG') +
    O(10, 'oH') +
    O(11, 'oT') +
    O(12, 'oT2') +
    /*wgsl*/ `
var<workgroup> sh: array<vec4f, ${TG * TG}>;
var<workgroup> sh2: array<vec4f, ${TG * TG}>;
fn rayOf(uv: vec2f) -> vec3f { return u.fwd.xyz + u.rgt.xyz * (uv.x * 2.0 - 1.0) + u.up.xyz * (1.0 - uv.y * 2.0); }
fn proj(m: mat4x4f, p: vec4f) -> vec2f { let c = m * p; return c.xy / max(c.w, 1e-4) * vec2f(0.5, -0.5) + 0.5; }
fn over(s: vec4f, b: vec4f) -> vec4f { let a = saturate(s.w); if (a <= 0.002) { return b; } return vec4f(s.xyz * (a / s.w), a) + b * (1.0 - a); }
fn auxAt(uv: vec2f) -> vec4f {
  var a = over(textureSampleLevel(tA0, sl, uv, 0.0), vec4f(0.0));
  if (u.fwd.w > 1.5) { a = over(textureSampleLevel(tA1, sl, uv, 0.0), a); }
  if (u.fwd.w > 2.5) { a = over(textureSampleLevel(tA2, sl, uv, 0.0), a); }
  if (u.fwd.w > 3.5) { a = over(textureSampleLevel(tA3, sl, uv, 0.0), a); }
  return a;
}
fn geom(q: vec2i, ax: vec4f) -> vec4f {
  let d = textureLoad(tD, q, 0);
  var iz = max(d / u.eye.w, 2e-5);
  var v = vec2f(0.0);
  if (u.mb.x > 0.0) {
    if (d > 0.0 && u.rgt.w < 0.5 && u.misc.x < 0.5) { v = textureLoad(tV, q, 0).xy; }
    else {
      let uv = (vec2f(q) + 0.5) * u.res.zw;
      if (d <= 0.0) { let r = vec4f(rayOf(uv), 0.0); if ((u.pvp * r).w > 1e-4) { v = proj(u.vp, r) - proj(u.pvp, r); } }
      else {
        let w = u.eye.xyz + rayOf(uv) / iz; var pw = w; var moved = u.misc.x > 0.5;
        for (var i = 0; i < 8; i++) {
          if (f32(i) >= u.rgt.w) { break; }
          let b0 = u.body[i * 3]; let b1 = u.body[i * 3 + 1];
          let o = w - b0.xyz; let la = o.z * b1.x - o.x * b1.z;
          if (abs(dot(o, b1.xyz)) < b0.w && abs(la) < 1.65 && o.y > 0.3 && o.y < b1.w) { pw = w - u.body[i * 3 + 2].xyz; moved = true; break; }
        }
        if (moved) { v = proj(u.vp, vec4f(w, 1.0)) - proj(u.pvp, vec4f(pw, 1.0)); } else { v = textureLoad(tV, q, 0).xy; }
      }
    }
  }
  if (ax.w > 0.004) {
    // volumes pull depth and motion toward their own, in proportion to opacity
    let ia = 1.0 / ax.w; let az = clamp(ax.z * ia, 2e-5, 4.0);
    let k = ax.w * saturate((az - iz * 0.85) / (iz * 0.1));
    iz = mix(iz, az, k); v = mix(v, ax.xy * ia, k);
  }
  var h = v * u.res.xy * u.mb.x;
  if (!(abs(h.x) < 1e5 && abs(h.y) < 1e5)) { h = vec2f(0.0); }
  let l = length(h); let cap = u.mb.y;
  if (l > cap * 0.75) { let e = (l - cap * 0.75) / (cap * 0.25); h *= cap * (0.75 + 0.25 * e / (1.0 + e)) / l; }
  return vec4f(h, cocOf(iz), iz);
}
@compute @workgroup_size(${TG}, ${TG}) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) li: u32, @builtin(workgroup_id) wg: vec3u) {
  let hp = vec2i(g.xy); let sz = vec2i(u.res.xy); let base = min(hp * ${ds}, sz - 1);
  var ax = vec4f(0.0);
  if (u.fwd.w > 0.5) { ax = auxAt((vec2f(base) + ${f1(ds / 2)}) * u.res.zw); }
  var vmax = vec2f(0.0); var lmax = -1.0; var lmin = 1e4; var vsum = vec2f(0.0); var cmax = 0.0; var cmin = 0.0;
  ${
    ds === 1
      ? `
  let G0 = geom(base, ax);
  vmax = G0.xy; lmax = length(vmax); lmin = lmax; vsum = vmax; cmax = max(G0.z, 0.0); cmin = min(G0.z, 0.0);
  if (all(hp < sz)) { textureStore(oG, hp, G0); textureStore(oH, hp, vec4f(tame(safe(textureLoad(tC, hp, 0).rgb)), G0.z)); }
  `
      : `
  var gs: array<f32, 4>; var key = 1e9; var kfar = -1e9;
  let b = hp * 2;
  for (var i = 0; i < 4; i++) {
    let p = b + vec2i(i & 1, i >> 1u); let G0 = geom(min(p, sz - 1), ax);
    if (all(p < sz)) { textureStore(oG, p, G0); }
    gs[i] = G0.z;
    let l0 = length(G0.xy); if (l0 > lmax) { lmax = l0; vmax = G0.xy; } lmin = min(lmin, l0); vsum += G0.xy * 0.25;
    key = min(key, G0.z); kfar = max(kfar, G0.z);
  }
  cmax = max(kfar, 0.0); cmin = min(key, 0.0);
  if (u.misc.y > 0.5 && all(hp < vec2i(u.hres.xy))) {
    // near foreground keeps its own group; otherwise the far group, so blur runs on under sharp edges
    let pick = select(kfar, key, key < -${f1(NEAR0)}); let tol = 0.75 + 0.25 * abs(pick);
    if (kfar - key < tol) { textureStore(oH, hp, vec4f(tame(safe(textureSampleLevel(tC, sl, (vec2f(b) + 1.0) * u.res.zw, 0.0).rgb)), (gs[0] + gs[1] + gs[2] + gs[3]) * 0.25)); }
    else {
      var acc = vec4f(0.0); var ws = 0.0;
      for (var i = 0; i < 4; i++) { if (abs(gs[i] - pick) < tol) { acc += vec4f(tame(safe(textureLoad(tC, min(b + vec2i(i & 1, i >> 1u), sz - 1), 0).rgb)), gs[i]); ws += 1.0; } }
      textureStore(oH, hp, acc / max(ws, 1.0));
    }
  }`
  }
  sh[li] = vec4f(vmax, -cmin, cmax); sh2[li] = vec4f(vsum, lmin, 0.0);
  workgroupBarrier();
  for (var s = ${(TG * TG) / 2}u; s > 0u; s >>= 1u) {
    if (li < s) {
      let a = sh[li]; let c = sh[li + s];
      sh[li] = vec4f(select(a.xy, c.xy, dot(c.xy, c.xy) > dot(a.xy, a.xy)), max(a.zw, c.zw));
      let e = sh2[li]; let f = sh2[li + s];
      sh2[li] = vec4f((e.xy + f.xy) * 0.5, min(e.z, f.z), 0.0);
    }
    workgroupBarrier();
  }
  if (li == 0u) { textureStore(oT, vec2i(wg.xy), sh[0]); textureStore(oT2, vec2i(wg.xy), vec4f(sh2[0].z, length(sh[0].xy - sh2[0].xy) + max(length(sh[0].xy) - sh2[0].z, 0.0) * 0.5, 0.0, 0.0)); }
}`;
  //
  const stat =
    COMMON +
    T(2, 'tT2') +
    T(3, 'tG') +
    O(4, 'oS') +
    /*wgsl*/ `
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let sz = vec2i(textureDimensions(tT2)); let p = vec2i(g.xy); if (any(p >= sz)) { return; }
  let e0 = textureLoad(tT2, p, 0);
  var out = vec4f(e0.y, 0.0, 0.0, 0.0);
  if (u.misc.w > 0.0 && e0.y > 0.3) {
    let mx = vec2i(u.res.xy) - 1;
    // curl of the velocity field on the surface that carries the tile's fastest motion
    var best = vec4f(0.0); var bl = -1.0; var bp = p * 16;
    for (var j = 0; j < 4; j++) { for (var i = 0; i < 4; i++) {
      let q = min(p * 16 + vec2i(i, j) * 4 + 2, mx); let s = textureLoad(tG, q, 0);
      let l = dot(s.xy, s.xy); if (l > bl) { bl = l; best = s; bp = q; }
    } }
    if (bl > 16.0) {
      // least squares fit of rotation + scale over a window around it
      let R = 10.0 + 0.6 * sqrt(bl);
      var P: array<vec2f, 12>; var V: array<vec2f, 12>; var cnt = 0;
      for (var i = 0; i < 12; i++) {
        let a = f32(i) * 2.39996; let rr = R * (0.4 + 0.6 * fract(f32(i) * 0.618));
        let q = clamp(bp + vec2i(round(vec2f(cos(a), sin(a)) * rr)), vec2i(0), mx); let d = vec2f(q - bp);
        let s = textureLoad(tG, q, 0);
        if (abs(s.w - best.w) > 0.05 * best.w || length(s.xy - best.xy) > 0.5 * length(d) + 0.5) { continue; }
        P[cnt] = d; V[cnt] = s.xy - best.xy; cnt++;
      }
      if (cnt >= 4) {
        var sxx = 0.0; var sxy = 0.0; var syy = 0.0; var a = vec4f(0.0);
        for (var i = 0; i < 12; i++) { if (i >= cnt) { break; } let d = P[i]; let v = V[i];
          sxx += d.x * d.x; sxy += d.x * d.y; syy += d.y * d.y; a += vec4f(d.x * v.x, d.y * v.x, d.x * v.y, d.y * v.y); }
        let det = sxx * syy - sxy * sxy;
        if (det > 0.08 * (sxx + syy) * (sxx + syy)) {
          let jxx = (a.x * syy - a.y * sxy) / det; let jxy = (a.y * sxx - a.x * sxy) / det;
          let jyx = (a.z * syy - a.w * sxy) / det; let jyy = (a.w * sxx - a.z * sxy) / det;
          let r1 = jyx; let r2 = -jxy; let w = 0.5 * (r1 + r2);
          let shear = 0.5 * length(vec2f(jxx - jyy, jxy + jyx));
          if (r1 * r2 > 0.0 && shear < 0.5 * abs(w) && abs(jxx + jyy) < 0.8 * abs(w)) { out = vec4f(out.x, w, vec2f(bp - p * 16) - 8.0); }
        }
      }
    }
  }
  textureStore(oS, p, out);
}`;
  const dil =
    COMMON +
    T(2, 'tT') +
    T(3, 'tT2') +
    O(4, 'oD') +
    O(5, 'oD2') +
    (sparse ? wlB(6, true) : '') +
    /*wgsl*/ `
const TS = ${TS};
const SPAN = ${span};${sparse ? ` const FARW = ${f1(FAR0 - 0.05)}; const NEARW = ${f1(NEAR0 - 0.05)};` : ''}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let sz = vec2i(textureDimensions(tT)); let p = vec2i(g.xy);
  if (any(p >= sz)) { return; }
  let c0 = textureLoad(tT, p, 0);
  var vm = c0.xy; var lm = length(vm); var nr = c0.z; var fr = c0.w;
  let e0 = textureLoad(tT2, p, 0); var spread = e0.x;
  ${sparse ? 'var ring = false;' : ''}
  var rs = e0.y; var rn = select(0.0, 1.0, e0.y != 0.0);
  var sp = e0.zw; var srcRot = e0.y != 0.0;
  for (var j = -SPAN; j <= SPAN; j++) { for (var i = -SPAN; i <= SPAN; i++) {
    if (i == 0 && j == 0) { continue; }
    let q = clamp(p + vec2i(i, j), vec2i(0), sz - 1);
    let t = textureLoad(tT, q, 0);
    let o = vec2f(f32(i), f32(j)) * TS; let gd = length(max(abs(o) - TS, vec2f(0.0)));
    if (t.z + 3.0 > gd) { nr = max(nr, t.z); }
    if (gd == 0.0) { fr = max(fr, max(t.w, t.z)); }${sparse ? '\n    // could this source put a neighbour of p on the list?\n    if ((abs(i) <= 2 && abs(j) <= 2 && (t.w > FARW || t.z > NEARW)) || (t.z > NEARW && t.z + 3.0 > length(max(abs(o) - 2.0 * TS, vec2f(0.0))))) { ring = true; }' : ''}
    let l2 = dot(t.xy, t.xy); let gg = max(gd - 3.0, 0.0);
    if (l2 > gg * gg) {
      let l = sqrt(l2); let dir = t.xy / max(l, 1e-4);
      let ext = TS * (abs(dir.x) + abs(dir.y));
      if (gd == 0.0 || (abs(dot(o, dir)) - ext < l + 2.0 && abs(o.x * dir.y - o.y * dir.x) < ext + 2.0)) {
        let e = textureLoad(tT2, q, 0);
        if (e.y != 0.0) { rs += e.y; rn += 1.0; }
        if (e.y != 0.0 && !srcRot && length(t.xy - vm) < 0.4 * max(lm, l)) { srcRot = true; }
        if (l > lm) { let keep = srcRot && length(t.xy - vm) < 0.4 * lm; lm = l; vm = t.xy; sp = vec2f(q - p) * TS + e.zw; srcRot = e.y != 0.0 || keep; }
        spread = max(spread, length(t.xy - c0.xy) + e.x);
      }
    }
  } }
  let w = rs / max(rn, 1.0);
  let wuse = select(0.0, w, srcRot);
  if (abs(wuse) > 0.03) {
    // carry the turning field to this tile: v(x) - v(s) = w * perp(x - s)
    vm += w * vec2f(sp.y, -sp.x);
  }
  textureStore(oD, p, vec4f(vm, nr, fr));
  ${
    sparse
      ? `let lq = length(quantizeToF16(vm)); spread = quantizeToF16(spread); var kind = 0.0;
  let id = u32(p.x) | (u32(p.y) << 16u); let cap = atomicLoad(&wl[3]);
  if (lq > 0.6 && spread >= 0.25 * lq + 0.6) { kind = 1.0; atomicStore(&wl[4u + atomicAdd(&wl[0], 1u)], id); }
  if (u.misc.y > 0.5) {
    let inner = nr > NEARW || fr > FARW;
    if (inner) { kind += 2.0; atomicStore(&wl[4u + cap + atomicAdd(&wl[1], 1u)], id); }
    if (!inner && !ring && u.dof.z > ${f1((span - 1) * 16 - 3)}) {
      for (var j = -SPAN - 1; j <= SPAN + 1; j++) { for (var i = -SPAN - 1; i <= SPAN + 1; i++) {
        if (max(abs(i), abs(j)) <= SPAN) { continue; }
        let z = textureLoad(tT, clamp(p + vec2i(i, j), vec2i(0), sz - 1), 0).z;
        if (z > NEARW && z + 3.0 > length(max(abs(vec2f(f32(i), f32(j))) * TS - 2.0 * TS, vec2f(0.0)))) { ring = true; }
      } }
    }
    if (inner || ring) { atomicStore(&wl[4u + 2u * cap + atomicAdd(&wl[2], 1u)], id); }
  }
  textureStore(oD2, p, vec4f(0.0, spread, wuse, kind));`
      : 'textureStore(oD2, p, vec4f(0.0, spread, wuse, 0.0));'
  }
}`;
  const gather =
    COMMON +
    T(2, 'tH') +
    T(3, 'tN') +
    T(4, 'tG') +
    O(5, 'oF') +
    O(6, 'oN') +
    /*wgsl*/ `
const DS = ${f1(ds)};
const TAPS = ${taps};
const SP = ${f1(1.77 / Math.sqrt(taps))}; // tap spacing per unit radius
fn ld(p: vec2f) -> vec4f { return textureLoad(tH, clamp(vec2i(floor(p)), vec2i(0), vec2i(u.hres.xy) - 1), 0); }
// low-discrepancy position along the shutter, decorrelated from the disc position
fn shutter(i: i32) -> f32 { return fract(f32(i) * 0.7548777 + 0.31) * 2.0 - 1.0; }
${sparse ? 'fn body(g: vec2i) {' : '@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {'}
  let p = vec2i(g.xy); if (any(p >= vec2i(u.hres.xy))) { return; }
  let fc = vec2f(p) + 0.5;
  let tl = textureLoad(tN, min(vec2i(fc * DS / 16.0), vec2i(textureDimensions(tN)) - 1), 0);
  let c0 = textureLoad(tH, p, 0); let cc = c0.w;
  let hasNear = tl.z > ${f1(NEAR0)};
  let doFar = cc > ${f1(FAR0)} - 1.0 && cc > 0.4;
  var farO = c0; var nearO = vec4f(0.0);
  var vel = vec2f(0.0);
  if (doFar || hasNear) { vel = textureLoad(tG, min(p * ${ds}, vec2i(u.res.xy) - 1), 0).xy / DS; if (length(vel) < 0.75) { vel = vec2f(0.0); } }
  if (doFar) {
    let R = max(cc / DS, 0.75); let s = max(${ref ? '0.8' : '1.0'}, R * SP * 1.1);
    let w0 = 1.0 / (R * R) * ${f1(Math.sqrt(taps) / 6)};
    var acc = c0.rgb * w0; var ws = w0;
    for (var i = 0; i < TAPS; i++) {
      let o = tap(i) * R; let d = length(o);
      let sm = ld(fc + o + vel * shutter(i));
      var r = sm.w / DS;
      if (r < 0.25) { continue; }                     // focused and near samples never enter
      r = clamp(r, 0.75, R);                          // farther samples cannot spill forward
      let w = saturate((r - d) / s + 0.5) / (r * r);
      acc += sm.rgb * w; ws += w;
    }
    farO = vec4f(acc / ws, cc);
  }
  if (hasNear) {
    let R = max(tl.z / DS, 1.0); let A = R * R; let s = max(${ref ? '0.8' : '1.0'}, R * SP * 1.1);
    let rmin = max(0.75, R * SP * 0.7);
    var acc = vec3f(0.0); var ws = 0.0; var fill = vec3f(0.0); var fs = 0.0;
    let ctrNear = cc < -${f1(NEAR0)};
    for (var i = 0; i < TAPS; i++) {
      let o = tap(i) * R; let d = length(o);
      let sm = ld(fc + o + select(vec2f(0.0), vel * 0.5 * shutter(i), ctrNear));
      let r = -sm.w / DS; let m = smoothstep(${f1(NEAR0)}, ${f1(NEAR1)}, -sm.w);
      if (m < 1.0) { let w = (1.0 - m) / (1.0 + d * d * 0.25); fill += sm.rgb * w; fs += w; }
      if (m > 0.0) {
        let re = max(r, rmin);
        let w = saturate((r - d) / s + 0.5) * m * (A / (re * re));
        acc += sm.rgb * w; ws += w;
      }
    }
    let col = acc / max(ws, 1e-5); let a = saturate(ws / f32(TAPS));
    nearO = vec4f(col * a, a);
    if (ctrNear) { farO = vec4f(mix(select(col, c0.rgb, a < 0.01), fill / max(fs, 1e-5), saturate(fs * 6.0)), cc); }
  }
  textureStore(oF, p, farO); textureStore(oN, p, nearO);
}` +
    (sparse ? walker(2) : '');
  const filt =
    COMMON +
    T(2, 'tF') +
    T(3, 'tNr') +
    O(4, 'oF') +
    O(5, 'oN') +
    /*wgsl*/ `
${sparse ? 'fn body(g: vec2i) {' : '@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {'}
  let p = vec2i(g.xy); let mx = vec2i(u.hres.xy) - 1; if (any(p > mx)) { return; }
  let c = textureLoad(tF, p, 0);
  let k = saturate((abs(c.w) / ${f1(ds)} - ${ref ? '6.0' : '1.5'}) * 0.4);
  var f = c;
  if (k > 0.0) {
    var acc = c.rgb * 1.5; var ws = 1.5;
    for (var i = 0; i < 4; i++) {
      let s = textureLoad(tF, clamp(p + vec2i((i & 1) * 2 - 1, (i >> 1u) * 2 - 1), vec2i(0), mx), 0);
      let w = saturate(1.0 - abs(s.w - c.w) / (0.3 * abs(c.w) + 1.0)) * 0.6;
      acc += s.rgb * w; ws += w;
    }
    f = vec4f(mix(c.rgb, acc / ws, k), c.w);
  }
  let uv = (vec2f(p) + 0.5) * u.hres.zw; let e = u.hres.zw * 0.5;
  var n = textureLoad(tNr, p, 0);
  if (${ref ? 'false' : 'true'}) { n = (textureSampleLevel(tNr, sl, uv + e, 0.0) + textureSampleLevel(tNr, sl, uv - e, 0.0) + textureSampleLevel(tNr, sl, uv + vec2f(e.x, -e.y), 0.0) + textureSampleLevel(tNr, sl, uv + vec2f(-e.x, e.y), 0.0)) * 0.25; }
  textureStore(oF, p, f); textureStore(oN, p, n);
}` +
    (sparse ? walker(1) : '');
  const comp =
    COMMON +
    T(2, 'tC') +
    T(3, 'tG') +
    T(4, 'tF') +
    T(5, 'tNr') +
    T(6, 'tN') +
    T(7, 'tN2') +
    /*wgsl*/ `
const DS = ${f1(ds)};
const PAIRS = ${mbPairs};
const TAPS = ${taps};
const PROBE = ${probes};
fn ip(p: vec2f) -> vec2i { return clamp(vec2i(floor(p)), vec2i(0), vec2i(u.res.xy) - 1); }
fn cL(p: vec2f) -> vec3f { return textureSampleLevel(tC, sl, p * u.res.zw, 0.0).rgb; }
fn cP(p: vec2i) -> vec3f { return textureLoad(tC, p, 0).rgb; }
// coverage of offset o by a streak of half vector v and length l
fn reach(o: vec2f, v: vec2f, l: f32, d: f32, s: f32) -> f32 {
  if (l < 0.3) { return 0.0; }
  let n = v / l; let a = abs(dot(o, n)); let pp = abs(o.x * n.y - o.y * n.x);
  return saturate((l - a) / s + 0.5) * saturate(1.0 - (pp - 0.8 - 0.2 * a) / (s * 0.7 + 0.5));
}
fn rotv(v: vec2f, a: f32) -> vec2f { let c = 1.0 - 0.5 * a * a; let s = a * (1.0 - a * a / 6.0); return vec2f(v.x * c - v.y * s, v.x * s + v.y * c); }
// streaks shorter than about a pixel fade in, so bilinear taps do not soften nearly still surfaces
fn fadeIn(l: f32) -> f32 { return saturate((l - 0.4) / 0.8); }
fn dens(lk: f32, l: f32) -> f32 { return lk / clamp(l, lk * 0.5, lk * 1.5); }

// Shutter integral. Streaks in front of the pixel form a covering layer; the pixel's own surface and
// what its motion uncovers form the layer beneath.
fn motion(fc: vec2f, c: vec3f, gc: vec4f, vn0: vec2f, t2: vec4f, blurR: f32) -> vec3f {
  // On a turning surface the stored vector is a backward chord. Turn it onto the tangent and follow the arc.
  var w = clamp(t2.z, -0.35, 0.35); let arc = abs(w) > 0.03 && (length(gc.xy - vn0) < 0.5 * length(vn0) + 3.0 || length(gc.xy) < 1.5);
  if (!arc) { w = 0.0; }
  let tilt = clamp(0.5 * w / max(u.mb.x, 0.1), -0.5, 0.5);
  let lt = fc - (floor(fc / 16.0) + 0.5) * 16.0;
  let vn = rotv(vn0 + w * vec2f(-lt.y, lt.x), tilt);
  let ln = length(vn); let vc = rotv(gc.xy, tilt); let lc = length(vc);
  let n = clamp(i32(ceil(max(ln, blurR * 1.5) / ${ref ? '0.7' : '2.5'})), ${ref ? 8 : 2}, PAIRS);
  let inv = 1.0 / f32(n);
  let off = (ign(fc) - 0.5) * u.mb.z;
  if (t2.y < 0.25 * ln + 0.6) {
    let nr = vec2f(-vc.y, vc.x) / max(lc, 1e-3) * blurR;
    var acc = vec3f(0.0);
    for (var i = 0; i < PAIRS; i++) {
      if (i >= n) { break; }
      let q = nr * (fract(f32(i) * 0.618034 + 0.2) * 1.6 - 0.8);
      let o = vc * ((f32(i) + 0.5 + off) * inv) + q;
      acc += cL(fc + o) + cL(fc - o);
    }
    return mix(c, acc * (0.5 * inv), fadeIn(max(lc, blurR)));
  }
  let zc = 1.0 / gc.w;
  let soft = max(ln * inv * 0.8, 1.0);
  let moving = lc > 0.5;
  // integral of the own layer, in units of the full exposure
  var bw = select(1.0, 0.25 * inv, moving); var B = c * bw;
  var F = vec3f(0.0); var fw = 0.0;
  let kz = 1.0 / (0.015 * zc + 0.02);
  let nrm = vec2f(-vn.y, vn.x) / ln * min(blurR, 2.5);
  let half0 = 0.5 * inv;
  // Find which nearer mover actually crosses this pixel; the tile's longest vector is often another part.
  var vf = vn; var lf = ln;
  if (PROBE > 0) {
    var bs = 0.0;
    for (var i = 0; i < PROBE; i++) {
      let o = tap((i * 11 + 3) % TAPS) * ln;
      let gs = textureLoad(tG, ip(fc + o), 0);
      if ((1.0 / gs.w - zc) * kz > -1.0) { continue; }
      let ls = length(gs.xy); let dd = length(o);
      if (dd > ls * 1.3) { continue; }
      let sc = abs(dot(o, gs.xy)) / max(dd, 1e-3);
      if (sc > bs) { bs = sc; vf = rotv(gs.xy, tilt) + rotv(w * vec2f(o.y, -o.x), tilt); lf = length(vf); }
    }
  }
  let split = moving && n >= 2 && lf > 0.5 && length(vc - vf) > 0.25 * lf + 1.0;
  if (!split && (moving || lf < 0.5)) { vf = vn; lf = ln; }
  for (var i = 0; i < PAIRS; i++) {
    if (i >= n) { break; }
    var kv = vf; var lk = lf; var t = (f32(i) + 0.5 + off) * inv;
    var sk = half0; var sf = half0;
    if (split) {
      // own direction for the surface itself, the neighbourhood's for what crosses it
      let odd = (i & 1) == 1; let m = select((n + 1) / 2, n / 2, odd);
      t = (f32(i / 2) + 0.5 + off) / f32(m);
      sk = select(0.5 / f32(m), 0.0, odd); sf = select(0.0, 0.5 / f32(m), odd);
      if (!odd) { kv = vc; lk = lc; }
    }
    let o = kv * t; let d = lk * t;
    let covC = select(0.0, reach(o, vc, lc, d, soft) * dens(lk, max(lc, 0.5)), moving);
    var cols: array<vec3f, 2>; var fr: array<f32, 2>; var ws: array<f32, 2>;
    for (var j = 0; j < 2; j++) {
      let sg = select(-1.0, 1.0, j == 0); let oo = o * sg;
      var pos = oo; if (arc) { pos = rotv(oo, 0.5 * w * t * sg); }
      let sp = fc + pos + nrm * (fract(f32(i * 2 + j) * 0.618034 + 0.3) * 1.6 - 0.8);
      let gs = textureLoad(tG, ip(sp), 0); let cs = cL(sp);
      var vs = gs.xy; if (arc) { vs = rotv(vs, tilt - w * t * sg); }
      let dz = (1.0 / gs.w - zc) * kz;
      let front = saturate(-dz - 0.25); let back = saturate(dz - 0.25);
      let ls = length(vs);
      let covS = reach(oo, vs, ls, d, soft) * dens(lk, max(ls, 0.5));
      let wf = front * covS * sf; F += cs * wf; fw += wf;
      ws[j] = back * covC + (1.0 - front - back) * max(covS, covC * 0.6);
      cols[j] = cs; fr[j] = front;
    }
    // what a nearer surface hides on one side is filled from the other
    if (fr[0] > 0.0 && fr[1] < 0.5) { cols[0] = mix(cols[0], cols[1], fr[0]); ws[0] = mix(ws[0], covC, fr[0]); }
    if (fr[1] > 0.0 && fr[0] < 0.5) { cols[1] = mix(cols[1], cols[0], fr[1]); ws[1] = mix(ws[1], covC, fr[1]); }
    B += (cols[0] * ws[0] + cols[1] * ws[1]) * sk; bw += (ws[0] + ws[1]) * sk;
  }
  let own = mix(c, B / bw, fadeIn(max(lc, blurR)));
  return mix(own, F / max(fw, 1e-6), saturate(fw) * fadeIn(lf));
}

// slight defocus at full resolution
fn slight(fc: vec2f, c: vec3f, cc: f32, rmax: f32) -> vec3f {
  let rc = min(abs(cc), ${f1(FAR1)}); let R = max(max(rc, min(rmax, ${f1(NEAR1)})), 0.75);
  let w0 = 1.0 / max(rc * rc, 0.5);
  var acc = c * w0; var ws = w0;
  for (var i = 0; i < ${small}; i++) {
    let o = tap(128 + i) * R; let d = length(o);
    let s = textureLoad(tG, ip(fc + o), 0).z;
    // behind this pixel a sample is limited to our radius; in front it spreads by its own
    var r = rc;
    if (s < cc) { r = select(min(s, rc), min(-s, max(${f1(NEAR1)}, rc)), s < 0.0); }
    let w = saturate(r - d + 0.5) / max(r * r, 0.5);
    acc += cL(fc + o) * w; ws += w;
  }
  return acc / ws;
}

${
  sparse
    ? `// skipped tiles hold no near layer; never read what an earlier frame left there
fn nearAt(fc: vec2f, tp: vec2i) -> vec4f {
  let lo = vec2f(tp * 16);
  if (all(fc >= lo + 1.0) && all(fc <= lo + 15.0)) { return textureSampleLevel(tNr, sl, fc * u.res.zw, 0.0); }
  let q = fc * 0.5 - 0.5; let b = vec2i(floor(q)); let fr = q - floor(q); let mx = vec2i(u.hres.xy) - 1; var n = vec4f(0.0);
  for (var i = 0; i < 4; i++) {
    let o = vec2i(i & 1, i >> 1u); let p = clamp(b + o, vec2i(0), mx); let k = mix(1.0 - fr, fr, vec2f(o));
    if (textureLoad(tN2, p / 8, 0).w > 1.5) { n += textureLoad(tNr, p, 0) * (k.x * k.y); }
  }
  return n;
}
`
    : ''
}fn compose(p: vec2i) -> vec3f {
  let fc = vec2f(p) + 0.5; let uv = fc * u.res.zw;
  var c = safe(cP(p));
  let tp = min(p / 16, vec2i(textureDimensions(tN)) - 1);
  let tl = textureLoad(tN, tp, 0);
  if (u.mb.w > 0.5) { let gc = textureLoad(tG, p, 0);
    if (u.mb.w < 1.5) { return vec3f(max(gc.xy, vec2f(0.0)) / 12.0, max(max(-gc.x, -gc.y), 0.0) / 12.0) + 0.02; }
    return vec3f(max(gc.z, 0.0), max(-gc.z, 0.0), 0.0) / 6.0 + 0.02; }
  let ln2 = dot(tl.xy, tl.xy);
  let doM = ln2 > 0.36;
  if (!doM && tl.z < 0.4 && tl.w < 0.4) { return fringe(c, uv); }
  let gc = textureLoad(tG, p, 0); let cc = gc.z;
  let gon = u.misc.y > 0.5${sparse ? ' && textureLoad(tN2, tp, 0).w > 1.5' : ''};
  let farAmt = select(0.0, smoothstep(${f1(FAR0)}, ${f1(FAR1)}, cc), gon);
  let nearAmt = select(0.0, smoothstep(${f1(NEAR0)}, ${f1(NEAR1)}, -cc), gon);
  let under = max(farAmt, nearAmt);
  if (under < 0.999) {
    let rc = min(abs(cc), ${f1(FAR1)});
    if (doM) {
      let t2 = textureLoad(tN2, tp, 0);
      c = motion(fc, c, gc, tl.xy, t2, select(0.0, rc * 0.8, rc > 0.6));
    } ${
      ref
        ? ''
        : `else {
      let nr = min(tl.z, ${f1(NEAR1 * 1.5)});
      if (rc > 0.4 || (nr > 0.5 && tl.z < ${f1(NEAR1)})) { let s = slight(fc, c, cc, select(0.0, nr, nr > 0.5)); c = mix(c, s, saturate((max(rc, nr) - 0.4) / 0.6)); }
    }`
    }
  }
  if (under > 0.0) {
    ${
      ds === 1
        ? 'let f = textureLoad(tF, p, 0).rgb;'
        : `
    let q = fc * 0.5 - 0.5; let b = vec2i(floor(q)); let fr = q - floor(q); let mx = vec2i(u.hres.xy) - 1;
    var acc = vec3f(0.0); var ws = 0.0;
    for (var i = 0; i < 4; i++) {
      let o = vec2i(i & 1, i >> 1u); let s = textureLoad(tF, clamp(b + o, vec2i(0), mx), 0);
      let k = mix(1.0 - fr, fr, vec2f(o)); let bw = k.x * k.y + 0.002;
      var m = saturate(1.0 - abs(s.w - cc) / (0.4 * abs(cc) + 0.75));
      if (cc < 0.0) { m = select(0.3, 1.0, s.w < 0.0); } else if (s.w < 0.3) { m = 0.0; }
      acc += s.rgb * (bw * (m + 0.001)); ws += bw * (m + 0.001);
    }
    let f = acc / ws;`
    }
    c = mix(c, f, under);
  }
  if (gon && tl.z > ${f1(NEAR0)}) { let n = ${sparse ? 'nearAt(fc, tp)' : 'textureSampleLevel(tNr, sl, uv, 0.0)'}; c = c * (1.0 - n.a) + n.rgb; }
  return fringe(c, uv);
}
// optional lateral color, growing toward the corners; applied as a difference so blurred pixels keep it too
fn fringe(c: vec3f, uv: vec2f) -> vec3f {
  if (u.misc.z <= 0.0) { return c; }
  let q = uv - 0.5; let e = q * (dot(q, q) * 2.0) * 2.0 * u.misc.z * u.dof.w / u.res.x;
  let o = safe(textureSampleLevel(tC, sl, uv, 0.0).rgb);
  return max(c + vec3f(safe(textureSampleLevel(tC, sl, uv + e, 0.0).rgb).r - o.r, 0.0, safe(textureSampleLevel(tC, sl, uv - e, 0.0).rgb).b - o.b), vec3f(0.0));
}`;
  const tailC =
    O(8, 'oC') +
    `@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) { let p = vec2i(g.xy); if (any(p >= vec2i(u.res.xy))) { return; } textureStore(oC, p, vec4f(compose(p), 1.0)); }`;
  const tailF = `@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f { return vec4f(compose(vec2i(fc.xy)), 1.0); }`;
  //
  const tailT = `@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> @builtin(position) vec4f {
  let tw = textureDimensions(tN).x; let t = vec2i(i32(n % tw), i32(n / tw)); let tl = textureLoad(tN, t, 0);
  if (u.mb.w < 0.5 && u.misc.z <= 0.0 && dot(tl.xy, tl.xy) <= 0.36 && tl.z < 0.4 && tl.w < 0.4) { return vec4f(2.0, 2.0, 0.0, 1.0); }
  let px = (vec2f(t) + vec2f(f32(i & 1u), f32(i >> 1u))) * 16.0 * u.res.zw;
  return vec4f(px.x * 2.0 - 1.0, 1.0 - px.y * 2.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f { return vec4f(compose(vec2i(fc.xy)), 1.0); }`;
  return { tailT, prep, stat, dil, gather, filt, comp, tailC, tailF, TG, NEAR0, FAR0 };
}
