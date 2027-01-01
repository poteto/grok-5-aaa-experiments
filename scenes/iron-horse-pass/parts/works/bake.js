const shaderModule = (dev, code, label) => Promise.resolve(dev.createShaderModule({ code, label }));
export const LAYERS = 15,
  SIZE = 1024;
const CODE = `
@group(0) @binding(0) var dst: texture_storage_2d_array<rgba8unorm, write>;
fn hu(x: u32) -> u32 { var v = x; v ^= v >> 16u; v *= 0x7feb352du; v ^= v >> 15u; v *= 0x846ca68bu; v ^= v >> 16u; return v; }
fn hh(p: vec2i, s: u32) -> f32 { return f32(hu(hu(u32(p.x + 4096) * 0x9E3779B1u + s * 7919u) ^ (u32(p.y + 4096) * 0x85EBCA77u)) >> 8u) / 16777216.0; }
fn wr(p: vec2i, per: vec2i) -> vec2i { return ((p % per) + per) % per; }
fn gn(uv: vec2f, per: vec2i, s: u32) -> f32 {
  let p = uv * vec2f(per); let i = vec2i(floor(p)); let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var r: array<f32, 4>;
  for (var k = 0; k < 4; k++) { let o = vec2i(k & 1, k >> 1); let a = hh(wr(i + o, per), s) * 6.2831853; r[k] = dot(vec2f(cos(a), sin(a)), f - vec2f(o)); }
  return mix(mix(r[0], r[1], u.x), mix(r[2], r[3], u.x), u.y) * 1.5;
}
fn fb(uv: vec2f, per: vec2i, oct: i32, s: u32) -> f32 {
  var a = 0.5; var t = 0.0; var q = per;
  for (var i = 0; i < 6; i++) { if (i >= oct) { break; } t += a * gn(uv, q, s + u32(i) * 13u); a *= 0.5; q *= 2; }
  return t;
}
fn vo(uv: vec2f, per: vec2i, s: u32) -> vec4f {
  let p = uv * vec2f(per); let i = vec2i(floor(p)); let f = fract(p);
  var d1 = 9.0; var d2 = 9.0; var id = vec2f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2i(x, y); let c = wr(i + o, per);
    let d = length(vec2f(o) + 0.1 + 0.8 * vec2f(hh(c, s), hh(c, s + 1u)) - f);
    if (d < d1) { d2 = d1; d1 = d; id = vec2f(hh(c, s + 2u), hh(c, s + 3u)); } else if (d < d2) { d2 = d; }
  } }
  return vec4f(d1, d2 - d1, id);
}
fn wd(d: f32, L: f32) -> f32 { return d - L * floor(d / L + 0.5); }
fn s8(x: f32) -> f32 { return clamp(x * 0.5 + 0.5, 0.0, 1.0); }

// ---------- wood: rings cut from a log whose pith wanders about the saw plane ----------
fn wood(px: vec2i, uv: vec2f, v: u32) {
  let s = 100u + v * 50u;
  let P = uv * vec2f(4.0, 1.0);
  // knots in whorls; grain is pushed around them
  var knot = 0.0; var push = 0.0; var halo = 0.0;
  let nk = select(select(14, 20, v == 1u), 8, v == 2u);
  for (var k = 0; k < 20; k++) {
    if (k >= nk) { break; }
    let c = vec2i(k, 1); let w = k / 3;
    var kc = vec2f((f32(w) + hh(vec2i(w, 5), s)) * 4.0 * 3.0 / f32(nk) + hh(c, s + 1u) * 0.12, hh(c, s + 2u));
    let kr = 0.008 + 0.022 * pow(hh(c, s + 3u), 2.0);
    var d = vec2f(wd(P.x - kc.x, 4.0), wd(P.y - kc.y, 1.0));
    if (abs(d.x) > 0.6 || abs(d.y) > 0.2) { continue; }
    let el = 1.0 + 1.6 * hh(c, s + 4u);
    let e = length(vec2f(d.x / el, d.y)) / kr;
    let dead = step(0.55, hh(c, s + 5u));
    let core = 1.0 - smoothstep(0.85, 1.05, e);
    let rim = dead * smoothstep(0.7, 0.95, e) * (1.0 - smoothstep(1.0, 1.3, e));
    knot = max(knot, max(core * (0.55 + 0.2 * sin(e * 14.0)), rim));
    let fl = exp(-pow(d.x / (kr * 7.0), 2.0)) * exp(-pow(d.y / (kr * 3.0), 2.0));
    push += sign(d.y) * fl * kr * 1.6 * smoothstep(0.0, kr * 0.8, abs(d.y));
    halo = max(halo, exp(-e * 0.35));
  }
  let y = P.y - push;
  let mot = fb(uv, vec2i(4, 4), 5, s + 10u);
  let warp = fb(uv, vec2i(2, 3), 4, s + 20u);
  // cone of rings: depth of the pith below the face oscillates along the tile, giving cathedral arches
  let ph = 6.2831853 * uv.x;
  let depth = 0.13 + 0.022 * sin(ph + f32(v) * 2.0) + 0.008 * sin(ph * 2.0 + 1.0);
  let yc = (y - 0.5) + 0.015 * sin(ph + warp);
  var rr = length(vec2f(yc * (0.9 + 0.2 * f32(v)), depth)) + warp * 0.005;
  if (v == 2u) { rr = yc + 0.012 * sin(ph) + warp * 0.008 + 1.0; } // quarter sawn
  let ringW = select(0.0055, 0.0042, v == 1u);
  let t = rr / ringW + 1.6 * sin(rr * 60.0) + 0.8 * sin(rr * 143.0 + f32(v));
  let f = fract(t);
  let rid = hh(vec2i(i32(floor(t)), 3), s + 50u);
  let late = smoothstep(0.45 + 0.25 * rid, 0.85, f) * (1.0 - smoothstep(0.92, 1.0, f)) * (0.4 + 0.8 * rid);
  let fib = fb(uv + vec2f(0.0, -push), vec2i(10, 180), 2, s + 30u) + 0.5 * fb(uv, vec2i(24, 320), 1, s + 31u);
  let streak = fb(uv + vec2f(0.0, -push) + vec2f(0.0, warp * 0.01), vec2i(4, 28), 5, s + 40u);
  // drying checks: tapered, jogging along the grain
  var chk = 0.0;
  let nchk = 40;
  for (var k = 0; k < 40; k++) {
    let c = vec2i(k, 9);
    let cy = (f32(k) + hh(c, s)) / f32(nchk);
    var dy = wd(P.y - cy, 1.0);
    if (abs(dy) > 0.05) { continue; }
    let L = 0.25 + 2.2 * pow(hh(c, s + 1u), 2.0);
    let dx = wd(P.x - hh(c, s + 2u) * 4.0, 4.0) / L + 0.5;
    if (dx < 0.0 || dx > 1.0) { continue; }
    let jog = gn(vec2f(uv.x, f32(k) * 0.37), vec2i(16, 4), 7u) * 0.012 + gn(vec2f(uv.x, f32(k) * 0.11), vec2i(90, 4), 8u) * 0.002;
    let w = (0.0015 + 0.004 * hh(c, s + 3u) * L / 2.4) * pow(sin(dx * 3.14159), 0.6);
    chk = max(chk, 1.0 - smoothstep(w * 0.3, w + 0.001, abs(dy - jog)));
  }
  let h = 0.5 + 0.12 * late + 0.25 * fib + 0.3 * streak - 0.45 * chk + 0.1 * knot;
  textureStore(dst, px, i32(v * 2u), vec4f(clamp(late * (0.75 + 0.6 * mot), 0.0, 1.0), s8(mot * 0.8 + streak * 1.3 - halo * 0.2), chk, s8(fib * 1.3)));
  textureStore(dst, px, i32(v * 2u + 1u), vec4f(knot, 0.5, 0.5, clamp(h, 0.0, 1.0)));
}

// ---------- coursed rubble masonry ----------
fn masonry(px: vec2i, uv: vec2f) {
  let S = 6.4; let P = uv * S;
  let wob = vec2f(fb(uv, vec2i(24), 3, 301u), fb(uv, vec2i(24), 3, 302u)) * 0.03;
  let Q = (fract((P + wob) / S)) * S;
  let rows = 14;
  var tot = 0.0; for (var r = 0; r < 14; r++) { tot += 0.7 + 0.6 * hh(vec2i(r, 0), 310u); }
  var y0 = 0.0; var y1 = 0.0; var row = 0;
  for (var r = 0; r < 14; r++) { let h = (0.7 + 0.6 * hh(vec2i(r, 0), 310u)) / tot * S; if (Q.y < y0 + h || r == rows - 1) { y1 = y0 + h; row = r; break; } y0 += h; }
  let nb = 7 + i32(hh(vec2i(row, 1), 310u) * 4.0);
  let xx = fract((Q.x / S) + hh(vec2i(row, 2), 310u)) * S;
  var tl = 0.0; for (var b = 0; b < 11; b++) { if (b >= nb) { break; } tl += 0.5 + hh(vec2i(row, b), 311u); }
  var x0 = 0.0; var x1 = 0.0; var bi = 0;
  for (var b = 0; b < 11; b++) { if (b >= nb) { break; } let l = (0.5 + hh(vec2i(row, b), 311u)) / tl * S; x0 = x1; x1 += l; bi = b; if (xx < x1) { break; } }
  var id = vec2i(row, bi);
  // some blocks split into two thin courses
  if (hh(id, 312u) < 0.22) { let ym = mix(y0, y1, 0.4 + 0.2 * hh(id, 313u)); if (Q.y < ym) { y1 = ym; id.y += 20; } else { y0 = ym; id.y += 40; } }
  let ex = min(xx - x0, x1 - xx); let ey = min(Q.y - y0, y1 - Q.y);
  let rnd = hh(id, 314u);
  let corner = 0.03 + 0.05 * hh(id, 315u);
  let cd = max(vec2f(corner) - vec2f(ex, ey), vec2f(0.0));
  let d = select(min(ex, ey), corner - length(cd), cd.x > 0.0 && cd.y > 0.0) + 0.012 * fb(uv, vec2i(128), 2, 303u);
  let gap = 0.008 + 0.01 * hh(vec2i(row, 3), 316u);
  let face = smoothstep(gap, gap + 0.05 + 0.05 * hh(id, 317u), d);
  let mort = 1.0 - smoothstep(gap * 0.6, gap * 1.6, d);
  let suv = uv * 2.0 + vec2f(rnd * 7.3, hh(id, 318u) * 3.1);
  let bulge = fb(suv, vec2i(6), 4, 320u);
  let ridge = 1.0 - abs(gn(suv, vec2i(10), 321u)) * 1.5;
  let rel = 0.4 + 0.6 * hh(id, 319u);
  let h = face * (0.55 + 0.2 * rnd + rel * (0.28 * bulge + 0.1 * ridge)) + 0.05 * fb(uv, vec2i(200), 2, 322u);
  let blot = s8(bulge * 0.8 + fb(uv, vec2i(4), 4, 323u) * 0.6);
  let drip = s8(fb(uv, vec2i(48, 2), 4, 324u) * 1.4);
  textureStore(dst, px, 6, vec4f(rnd, 0.5, 0.5, clamp(h, 0.0, 1.0)));
  textureStore(dst, px, 7, vec4f(mort, blot, (1.0 - smoothstep(gap, gap + 0.07, d)) * (1.0 - mort), drip));
}

// ---------- ballast: crushed stones dropped in overlapping layers, faceted ----------
fn ballastH(uv: vec2f) -> vec3f {
  var best = vec3f(0.0, 0.3, 0.0);
  for (var l = 0; l < 4; l++) {
    let per = 26 + l * 6;
    let p = uv * f32(per); let i = vec2i(floor(p)); let f = fract(p);
    let s = 400u + u32(l) * 20u;
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let o = vec2i(x, y); let c = wr(i + o, vec2i(per));
      var d = f - (vec2f(o) + vec2f(hh(c, s), hh(c, s + 1u)));
      let r0 = hh(c, s + 2u);
      if (dot(d, d) > 1.2 || (l == 0 && r0 < 0.3)) { continue; }
      let a = r0 * 6.283; let ca = cos(a); let sa = sin(a);
      d = vec2f(ca * d.x - sa * d.y, sa * d.x + ca * d.y) * vec2f(0.8 + 0.3 * hh(c, s + 3u), 1.2);
      // polyhedral stone: min over a few cut planes
      let R = 0.55 + 0.3 * fract(r0 * 7.0) - f32(l) * 0.04;
      let tilt = vec2f(hh(c, s + 4u), hh(c, s + 5u)) - 0.5;
      var top = 0.5 + dot(d, tilt) * 1.5;
      top = min(top, 1.3 - 1.5 * max(abs(d.x), abs(d.y)) / R);
      top = min(top, 1.3 - 1.25 * (abs(d.x) + abs(d.y)) / R);
      top = min(top, 0.95 - 1.3 * dot(d, vec2f(0.8, -0.6)) / R);
      let h = top * 0.45 + 0.55 - f32(l) * 0.13 + tilt.x * 0.15;
      if (top > -0.3 && h > best.x) { best = vec3f(h, fract(r0 * 13.7 + tilt.y), tilt.y + 0.5); }
    } }
  }
  return best;
}
fn ballast(px: vec2i, uv: vec2f) {
  let b = ballastH(uv);
  let g = fb(uv, vec2i(256), 2, 499u);
  textureStore(dst, px, 8, vec4f(b.y, 0.5, 0.5, clamp(b.x + g * 0.03, 0.0, 1.0)));
  textureStore(dst, px, 9, vec4f(b.z, s8(g * 1.3 + (hh(px / 2, 498u) - 0.5) * 0.6), 0.0, 0.0));
}
// ---------- split rock ----------
fn rock(px: vec2i, uv: vec2f) {
  let w = uv + vec2f(fb(uv, vec2i(6), 3, 501u), fb(uv, vec2i(6), 3, 502u)) * 0.04;
  let c1 = vo(w, vec2i(7), 510u); let c2 = vo(w + 0.3, vec2i(19), 520u);
  let n = fb(uv, vec2i(5), 6, 503u); let fine = fb(uv, vec2i(96), 3, 504u);
  let cr = (1.0 - smoothstep(0.0, 0.05, c1.y)) * smoothstep(-0.2, 0.3, n + fb(uv, vec2i(8), 2, 505u));
  let h = 0.5 + 0.35 * n + 0.12 * (c1.z - 0.5) * smoothstep(0.0, 0.3, c1.y) + 0.08 * (c2.z - 0.5) + 0.08 * fine - 0.2 * cr;
  let sp = hh(px, 506u); let sp2 = hh(px / 3, 507u);
  let spk = select(select(0.5, 1.0, sp2 > 0.8 && sp > 0.3), 0.0, sp2 < 0.18 && sp > 0.4);
  let lich = s8(fb(w, vec2i(10), 5, 508u) * 1.3 + (0.6 - c2.x) * 0.3);
  textureStore(dst, px, 10, vec4f(s8(n * 0.9 + (c1.w - 0.5) * 0.3 + fine * 0.4), 0.5, 0.5, clamp(h, 0.0, 1.0)));
  textureStore(dst, px, 11, vec4f(spk, lich, cr, s8(fine * 1.5)));
}
fn general(px: vec2i, uv: vec2f) {
  let w = uv + vec2f(fb(uv, vec2i(3), 3, 601u) * 0.015, 0.0);
  let st = fb(w, vec2i(40, 2), 4, 602u);
  let c = vo(uv + fb(uv, vec2i(8), 2, 603u) * 0.02, vec2i(16), 610u);
  textureStore(dst, px, 12, vec4f(s8(st * 1.4), s8(fb(uv, vec2i(4), 6, 604u) * 1.3), s8(fb(uv, vec2i(32), 4, 605u) * 1.4), clamp(c.x, 0.0, 1.0)));
}
fn decay(px: vec2i, uv: vec2f) {
  // cubical brown rot: jittered bricks along the grain
  let q = uv + vec2f(fb(uv, vec2i(16), 2, 701u), fb(uv, vec2i(16), 2, 702u)) * 0.006;
  let g = q * vec2f(24.0, 48.0);
  let row = i32(floor(g.y)); let off = hh(vec2i((row + 48) % 48, 0), 703u);
  let gx = g.x + off; let cc = wr(vec2i(i32(floor(gx)), row), vec2i(24, 48));
  let f = fract(vec2f(gx, g.y));
  let e = min(min(f.x, 1.0 - f.x) * 2.0, min(f.y, 1.0 - f.y));
  let cr = 1.0 - smoothstep(0.03, 0.14, e);
  let rust = s8(fb(uv, vec2i(6), 6, 704u) * 1.4);
  let c = vo(uv, vec2i(64), 710u);
  let pit = (1.0 - smoothstep(0.1, 0.4, c.x)) * step(0.5, c.z);
  textureStore(dst, px, 13, vec4f(cr, hh(cc, 705u), rust, pit));
}

// 14 pitched rock face: overlapping conchoidal facets. g,b slope, a height
fn pitched(px: vec2i, uv: vec2f) {
  let w = uv + vec2f(fb(uv, vec2i(8), 3, 801u), fb(uv, vec2i(8), 3, 802u)) * 0.03;
  var h = 0.0;
  for (var l = 0; l < 3; l++) {
    let per = 6 << u32(l); let p = (w + f32(l) * 0.37) * f32(per); let i = vec2i(floor(p)); let f = fract(p);
    var best = 9.0;
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let o = vec2i(x, y); let c = wr(i + o, vec2i(per)); let sd = 810u + u32(l) * 10u;
      let d = f - (vec2f(o) + vec2f(hh(c, sd), hh(c, sd + 1u)));
      let tl = vec2f(hh(c, sd + 2u), hh(c, sd + 3u)) - 0.5;
      best = min(best, dot(d, d) * 0.8 + dot(d, tl) * 1.2 + hh(c, sd + 4u) * 0.5);
    } }
    h += (0.8 - min(best, 1.2)) / f32(1 << u32(l));
  }
  textureStore(dst, px, 14, vec4f(0.5, 0.5, 0.5, clamp(h * 0.45 + 0.15 + fb(uv, vec2i(64), 3, 850u) * 0.05, 0.0, 1.0)));
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(dst);
  if (id.x >= dim.x || id.y >= dim.y) { return; }
  let px = vec2i(id.xy); let uv = (vec2f(id.xy) + 0.5) / vec2f(dim);
  switch id.z {
    case 0u, 1u, 2u: { wood(px, uv, id.z); }
    case 3u: { masonry(px, uv); }
    case 4u: { ballast(px, uv); }
    case 5u: { rock(px, uv); }
    case 6u: { general(px, uv); }
    case 8u: { pitched(px, uv); }
    default: { decay(px, uv); }
  }
}`;
const SLOPE = `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var dst: texture_storage_2d_array<rgba8unorm, write>;
fn H(p: vec2i, l: i32) -> f32 { return textureLoad(src, (p + 1024) % 1024, l, 0).a; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy); let l = i32(id.z);
  var c = textureLoad(src, p, l, 0);
  var k = vec2f(0.0);
  switch l { case 1, 3, 5: { k = vec2f(1.2, 2.4); } case 6: { k = vec2f(4.0); } case 8: { k = vec2f(6.0); } case 10: { k = vec2f(7.0); } case 14: { k = vec2f(22.0); } default: {} }
  if (k.x > 0.0) {
    let g = vec2f(H(p + vec2i(1, 0), l) - H(p - vec2i(1, 0), l), H(p + vec2i(0, 1), l) - H(p - vec2i(0, 1), l));
    let n = clamp(-g * k, vec2f(-1.0), vec2f(1.0));
    c = vec4f(c.r, n * 0.5 + 0.5, c.a);
  }
  if (l == 9) {
    // cavity occlusion from the surrounding heights
    let h0 = H(p, 8); var o = 0.0;
    for (var i = 0; i < 8; i++) { let a = f32(i) * 0.785; let d = vec2f(cos(a), sin(a));
      o += clamp(max(H(p + vec2i(d * 5.0), 8) - h0, (H(p + vec2i(d * 12.0), 8) - h0) * 0.6) * 3.0, 0.0, 1.0); }
    c = vec4f(1.0 - o / 8.0 * 0.9, c.g, c.r, 1.0);
  }
  textureStore(dst, p, l, c);
}`;
const DOWN = `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var dst: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(dst))) { return; }
  let p = vec2i(id.xy) * 2;
  textureStore(dst, id.xy, id.z, 0.25 * (textureLoad(src, p, id.z, 0) + textureLoad(src, p + vec2i(1, 0), id.z, 0) + textureLoad(src, p + vec2i(0, 1), id.z, 0) + textureLoad(src, p + vec2i(1, 1), id.z, 0)));
}`;
export const EXTRA = 6;
export function bakeMaterials(dev, extra) {
  const mips = 11,
    U = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING;
  const tex = dev.createTexture({
    label: 'works.mat',
    size: [SIZE, SIZE, LAYERS + EXTRA],
    format: 'rgba8unorm',
    mipLevelCount: mips,
    usage: U | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  const pipe = (code, label) =>
    shaderModule(dev, code, label).then((module) =>
      dev.createComputePipelineAsync({ label, layout: 'auto', compute: { module, entryPoint: 'main' } }),
    );
  const ready = Promise.all([pipe(CODE, 'works.bake'), pipe(SLOPE, 'works.slope'), pipe(DOWN, 'works.mip')]).then(
    async ([pb, ps, pd]) => {
      const tmp = dev.createTexture({ size: [SIZE, SIZE, LAYERS], format: 'rgba8unorm', usage: U });
      const enc = dev.createCommandEncoder();
      const mv = (t, m) => t.createView({ dimension: '2d-array', baseMipLevel: m, mipLevelCount: 1 });
      const run = (p, res, n, z) => {
        const c = enc.beginComputePass();
        c.setPipeline(p);
        c.setBindGroup(
          0,
          dev.createBindGroup({
            layout: p.getBindGroupLayout(0),
            entries: res.map((r, binding) => ({ binding, resource: r })),
          }),
        );
        c.dispatchWorkgroups(Math.ceil(n / 8), Math.ceil(n / 8), z);
        c.end();
      };
      run(pb, [mv(tmp, 0)], SIZE, 9);
      run(ps, [mv(tmp, 0), mv(tex, 0)], SIZE, LAYERS);
      const ims = extra ? await extra : null;
      if (ims)
        ims
          .slice(0, EXTRA)
          .forEach((im, i) =>
            dev.queue.copyExternalImageToTexture({ source: im }, { texture: tex, origin: [0, 0, LAYERS + i] }, [
              SIZE,
              SIZE,
            ]),
          );
      for (let m = 1; m < mips; m++)
        run(pd, [mv(tex, m - 1), mv(tex, m)], Math.max(1, SIZE >> m), LAYERS + (ims ? Math.min(EXTRA, ims.length) : 0));
      dev.queue.submit([enc.finish()]);
      dev.queue.onSubmittedWorkDone().then(() => tmp.destroy());
    },
  );
  ready.catch(() => {});
  return { tex, view: tex.createView({ dimension: '2d-array' }), ready };
}
