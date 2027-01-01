import { FADE, KEEP } from './bake.js';
export const MW = 64,
  MH = 36,
  NB = 4;
const fx = (x) => x.toFixed(3);

const COMMON = `
struct F9U { k0: vec4f, k1: vec4f, k2: vec4f, k3: vec4f, prevVP: mat4x4f, k4: vec4f, k5: vec4f, k6: vec4f, k7: vec4f, body: array<vec4f, ${NB * 4}> };
struct Spr { a: vec4f, c: vec4f, d: vec4f, e: vec4f };
`;

const AWAY = `
fn awayFrom(V: vec3f, floorK: f32) -> f32 {
  var g = 9.0;
  for (var b = 0; b < ${NB}; b++) {
    let c = U.body[b * 4];
    if (c.w <= 0.0) { continue; }
    let d = frame.camPos.xyz - c.xyz;
    let ax = U.body[b * 4 + 1].xyz; let ay = U.body[b * 4 + 2].xyz; let az = U.body[b * 4 + 3].xyz;
    let q = vec3f(dot(ax, d), dot(ay, d), dot(az, d)); let w = vec3f(dot(ax, V), dot(ay, V), dot(az, V));
    let s = -dot(q, w) / max(dot(w, w), 1e-9);
    if (s > 0.0) { g = min(g, length(q + w * s)); }
  }
  return mix(floorK, 1.0, smoothstep(${fx(KEEP.r0)}, ${fx(KEEP.r1)}, g));
}
`;

export const SIM =
  COMMON +
  `
@group(2) @binding(0) var<uniform> U: F9U;
${AWAY}
@group(2) @binding(1) var<storage, read> stat: array<vec4f>;   // 2 per speck: kind, size, gain, seed; depth when placed
@group(2) @binding(2) var<storage, read> dyn: array<vec4f>;    // 2 per speck: pos, vel
@group(2) @binding(3) var<storage, read_write> sprs: array<Spr>;
@group(2) @binding(4) var<storage, read_write> map: array<vec4f>;
@group(2) @binding(5) var sceneTex: texture_2d<f32>;
@group(2) @binding(6) var depthTex: texture_depth_2d;
const MW = ${MW}; const MH = ${MH};

@compute @workgroup_size(8, 8) fn mapMain(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${MW}u || id.y >= ${MH}u) { return; }
  let dim = vec2f(textureDimensions(sceneTex));
  let cell = vec2f(${MW}.0, ${MH}.0);
  var acc = vec4f(0.0);
  for (var j = 0; j < 5; j++) { for (var i = 0; i < 5; i++) {
    let uv = (vec2f(id.xy) - 0.5 + (vec2f(f32(i), f32(j)) + 0.5) / 2.5) / cell;
    let px = vec2i(clamp(uv * dim, vec2f(0.0), dim - 1.0));
    let sd = textureLoad(depthTex, px, 0);
    // far reef has sunk into the haze and counts as water
    let solid = select(0.0, 1.0 - smoothstep(13.0, 24.0, frame.timing.z / max(sd, 1e-6)), sd > 0.0);
    acc += vec4f(clamp(textureLoad(sceneTex, px, 0).rgb, vec3f(0.0), vec3f(8.0)), solid);
  } }
  let o = 4 + (i32(id.y) * MW + i32(id.x)) * 2;
  map[o] = acc / 25.0;
  let uv = (vec2f(id.xy) + 0.5) / cell;
  // light of the water column along this ray, shafts included; fish, mantas and reef don't disturb it
  let w = frame.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.5, 1.0);
  let d = normalize(w.xyz / w.w - frame.camPos.xyz);
  let col = max(luminance(applyMediumForward(vec3f(0.0), frame.camPos.xyz + d * 30.0)), 1e-3);
  map[o + 1] = vec4f(log(col), log(col / max(luminance(backgroundRadiance(d)), 1e-3)), 0.0, 0.0);
}
var<workgroup> acc1: array<vec4f, 256>;
var<workgroup> acc2: array<vec4f, 256>;
var<workgroup> acc3: array<vec4f, 256>;
fn sum3(i: u32, v: vec4f) -> vec4f {
  workgroupBarrier(); acc3[i] = v; workgroupBarrier();
  for (var s = 128u; s > 0u; s >>= 1u) { if (i < s) { acc3[i] += acc3[i + s]; } workgroupBarrier(); }
  return acc3[0];
}
@compute @workgroup_size(256) fn meterMain(@builtin(local_invocation_index) i: u32) {
  var a = vec4f(0.0);
  for (var k = i; k < ${MW * MH}u; k += 256u) {
    let q = (vec2f(f32(k % ${MW}u), f32(k / ${MW}u)) + 0.5) / vec2f(${MW}.0, ${MH}.0) - 0.5;
    let w = exp(-dot(q, q) * 3.0);
    a += vec4f(log(max(luminance(map[4 + i32(k) * 2].rgb), 1e-5)) * w, w, 0.0, 0.0);
  }
  let az = f32(i) * 2.39996; let el = -0.1 + 0.75 * fract(f32(i) * 0.618034); let ce = sqrt(1.0 - el * el);
  acc1[i] = a; acc2[i] = vec4f(max(backgroundRadiance(vec3f(cos(az) * ce, el, sin(az) * ce)), vec3f(0.0)), 1.0);
  workgroupBarrier();
  for (var s = 128u; s > 0u; s >>= 1u) { if (i < s) { acc1[i] += acc1[i + s]; acc2[i] += acc2[i + s]; } workgroupBarrier(); }
  if (i == 0u) { let b = acc2[0].rgb / 256.0; map[0] = vec4f(b, max(luminance(b), 1e-4)); map[1] = vec4f(exp(acc1[0].x / acc1[0].y), 0.0, 0.0, 0.0); }

  // How lit the water is around the specks in view. Most of the rise toward the surface is taken out,
  // so that the dimmer side of the view counts as shade too.
  var f1 = vec4f(0.0);
  for (var k = i; k < ${MW * MH}u; k += 256u) { let l = map[5 + i32(k) * 2].x; let v = (f32(k / ${MW}u) + 0.5) / ${MH}.0 - 0.5; f1 += vec4f(l, l * v, v * v, 1.0); }
  let F = sum3(i, f1);
  let slope = clamp(F.y / F.z, -4.0, 0.0) * U.k4.y;
  let n = u32(U.k1.x);
  var t1 = vec4f(0.0);
  for (var k = i; k < n; k += 256u) { let q = speckLight(k); if (q.z > 0.0) { let e = q.x - slope * (q.y - 0.5); t1 += vec4f(e, e * e, 0.0, 1.0) * q.z; } }
  let A = sum3(i, t1);
  let ws = max(A.w, 1e-3); let mx = A.x / ws;
  let sd = max(sqrt(max(A.y / ws - mx * mx, 0.0)), 0.1);
  let P = vec4f(mx, 0.5, slope, 1.0 / sd);
  var t4 = vec4f(0.0);
  for (var k = i; k < n; k += 256u) { let q = speckLight(k); if (q.z > 0.0) { let w = q.z / mix(1.0, 0.2, q.w); t4 += vec4f(lightGain(q, P) * w, w, 0.0, 0.0); } }
  let G = sum3(i, t4);
  let mg = select(1.0, G.x / max(G.y, 1e-3), G.y > 4.0);
  if (i == 0u) { map[2] = P; map[3] = vec4f(1.0 / max(mg, 0.3), 0.0, 0.0, 0.0); }
}
fn mapAt(uv: vec2f, w: i32) -> vec4f {
  let g = clamp(uv * vec2f(${MW}.0, ${MH}.0) - 0.5, vec2f(0.0), vec2f(${MW - 1}.0, ${MH - 1}.0) - 0.001);
  let i = vec2i(floor(g)); let f = fract(g); let o = 4 + (i.y * MW + i.x) * 2 + w;
  return mix(mix(map[o], map[o + 2], f.x), mix(map[o + MW * 2], map[o + MW * 2 + 2], f.x), f.y);
}
// light that shows as about 20 levels over a background of luminance L
fn refL(L: f32) -> f32 {
  let anchor = 1.25 * map[0].w;
  let ex = pow(clamp(anchor / max(map[1].x, 1e-4), 0.3, 3.0), U.k7.x) / anchor * 0.2;
  let lq = clamp(log(max(L * ex, 1e-4) / 0.25), -0.8, 1.1);
  return 0.0663 * exp(0.696 * lq + 0.48 * lq * lq) / ex;
}
// broad light of the water column around a point of the view
fn colAt(uv: vec2f) -> vec2f {
  let o = vec2f(2.0 / ${MW}.0, 2.0 / ${MH}.0);
  return 0.4 * mapAt(uv, 1).xy + 0.15 * (mapAt(uv + o, 1).xy + mapAt(uv - o, 1).xy + mapAt(uv + vec2f(o.x, -o.y), 1).xy + mapAt(uv + vec2f(-o.x, o.y), 1).xy);
}
// x light, y height in view, z weight, w share of reef behind
fn speckLight(k: u32) -> vec4f {
  let cp = frame.viewProj * vec4f(dyn[k * 2u].xyz, 1.0);
  if (cp.w < 1.0) { return vec4f(0.0); }
  let ndc = cp.xy / cp.w;
  let w = (1.0 - smoothstep(0.8, 1.15, abs(ndc.x))) * (1.0 - smoothstep(0.8, 1.15, abs(ndc.y))) * fadeAt(cp.w) * dyn[k * 2u].w;
  if (w <= 0.0) { return vec4f(0.0); }
  let uv = ndc * vec2f(0.5, -0.5) + 0.5;
  let rw = mapAt(uv, 0).w;
  return vec4f(colAt(uv).x, uv.y, w * mix(1.0, 0.2, rw), rw);
}
// dimmer in shaded water, a little brighter in lit water
fn lightGain(q: vec4f, P: vec4f) -> f32 {
  let x = (q.x - P.x - P.z * (q.y - P.y)) * P.w;
  let lit = smoothstep(-1.3, 1.1, x);
  return mix(mix(U.k3.y, U.k3.z, lit), mix(U.k3.w, U.k4.x, lit), q.w);
}
fn fadeAt(z: f32) -> f32 { return smoothstep(${fx(FADE[0])}, ${fx(FADE[1])}, z) * (1.0 - smoothstep(${fx(FADE[2])}, ${fx(FADE[3])}, z)); }


@compute @workgroup_size(64) fn simMain(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= u32(U.k1.x)) { return; }
  var o: Spr; o.a = vec4f(0.0); o.c = vec4f(0.0); o.d = vec4f(-1.0); o.e = vec4f(0.0);
  let s0 = stat[i * 2u]; let s1 = stat[i * 2u + 1u];
  let kind = i32(s0.x + 0.5);
  let p = dyn[i * 2u].xyz; let vel = dyn[i * 2u + 1u].xyz; let on = dyn[i * 2u].w;
  if (on <= 0.003) { sprs[i] = o; return; }
  let cp = frame.viewProj * vec4f(p, 1.0);
  let vz = cp.w;
  if (vz < 0.3) { sprs[i] = o; return; }
  let ndc = cp.xy / vz;
  if (abs(ndc.x) > 1.2 || abs(ndc.y) > 1.2) { sprs[i] = o; return; }
  let uv = ndc * vec2f(0.5, -0.5) + 0.5;
  let res = frame.resolution.xy; let hs = res.y / 720.0;
  let pxm = frame.proj[1][1] * res.y * 0.5 / vz;
  let rel = p - frame.camPos.xyz; let dist = length(rel); let V = rel / dist;

  let bk = mapAt(uv, 0);
  let bhL = max(luminance(bk.rgb), 1e-4);
  let bgc = max(backgroundRadiance(V), vec3f(0.0)); let bgL = max(luminance(bgc), 1e-4);
  let seenL = mix(bhL, bgL * clamp(sqrt(bhL / bgL), 0.6, 1.8), 0.35 * (1.0 - bk.w));
  // over reef the light behind a speck varies inside each cell, so lean on the water's own light there
  let R = refL(mix(seenL, min(seenL, 1.3 * exp(mapAt(uv, 1).x)), 0.7 * bk.w));
  let hueSrc = min(mix(bk.rgb / bhL, map[0].rgb / map[0].w, mix(0.5, 0.85, bk.w)), vec3f(2.2));
  var hue = mix(vec3f(1.0), hueSrc, clamp(1.0 - U.k0.w + (hash11(s0.w * 53.1 + 2.7) - 0.5) * 0.3, 0.0, 1.0));
  // over bright blue water, added red would turn specks warm
  let cool = smoothstep(0.2, 0.42, bhL) * (1.0 - 0.7 * bk.w);
  hue = mix(hue, vec3f(0.08, 1.2, 1.7), cool);

  // specks fade over the brightest water. Measured on the smooth water behind, so nothing pops as a speck passes.
  let relL = bhL / max(map[1].x, 1e-4);
  let glare = max(smoothstep(U.k2.x * 1.2, U.k2.y * 1.2, bgL), 0.7 * smoothstep(U.k2.z, U.k2.w, relL));
  let back = mix(mix(1.0, 0.15, glare), mix(1.0, 0.6, smoothstep(1.5, 3.0, relL)), bk.w);

  let seed = s0.w; let h1 = hash11(seed * 91.7 + 3.1); let h2 = hash11(seed * 37.3 + 8.9);
  let o1 = vec3f(0.3, 0.1, 0.16); let o2 = vec3f(-0.16, 0.12, 0.3);
  let vis = 0.25 * (sunShadowTap(p + o1) + sunShadowTap(p - o1) + sunShadowTap(p + o2) + sunShadowTap(p - o2));
  let col = colAt(uv);
  let light = lightGain(vec4f(col.x, uv.y, 1.0, bk.w), map[2]) * map[3].x * mix(U.k4.z, 1.0, vis);
  // a little brighter inside shafts
  let shaft = mix(0.85, 1.2, smoothstep(-0.05, 0.3, col.y));
  let mu = dot(V, frame.sunDir.xyz);
  let phase = clamp(0.85 + 0.6 * max(mu, 0.0), 0.8, 1.35);
  let fadeD = exp(-0.02 * max(dist - 3.5, 0.0));
  // clearer water around the mantas
  var away = awayFrom(V, ${fx(KEEP.floor)});
  // faint strays may cross near a manta, dimmer over its body
  if (s1.z > 0.5) { away = mix(0.5, 1.0, smoothstep(${fx(KEEP.floor)}, 0.4, away)); }

  var mv = vec2f(0.0);
  let pc = U.prevVP * vec4f(p - vel * (1.0 / 60.0), 1.0);
  if (pc.w > 0.05) { mv = (ndc - pc.xy / pc.w) * res * 0.5 * 0.5; let ml = length(mv); if (ml > 1.5 * hs) { mv *= 1.5 * hs / ml; } }
  let t = U.k1.y;
  let tumble = 1.0 + 0.2 * sin(t * (0.8 + 1.4 * h2) + seed * 60.0);
  o.a = vec4f(ndc, vz, 0.0);
  o.d = vec4f(f32(kind), seed, seed * 6.283 + t * (h2 - 0.5) * 1.2, 0.0);
  o.e = vec4f(mv, h2, h1);
  if (kind <= 1) {
    let fade = fadeAt(vz) * on;
    if (fade <= 0.003) { sprs[i] = o; return; }
    // size on screen changes less than perspective alone would, so specks hold their size as the camera backs away
    let g = s0.y * pxm * U.k0.y * pow(clamp(vz / max(s1.x, 0.5), 0.4, 3.0), U.k5.z);
    let sg = max(0.7, U.k5.w * hs);
    let r = min(sqrt(sg * sg + g * g * 0.36), U.k1.z * hs);
    let mixed = U.k7.z;
    if (mixed > 0.0) {
      // each speck's own brightness is applied after the limits, so neighbours differ and none stands out
      let small = 1.0 - smoothstep(0.9, 2.4, r / hs);
      var km = shaft * 0.97 * phase * fadeD * U.k0.x;
      km *= mix(1.0, U.k1.w, smoothstep(1.5 * hs, 4.2 * hs, r)) * (1.0 + 1.7 * small);
      km = km / pow(1.0 + pow(km / (U.k0.z * mix(1.0, 1.8, small)), 4.0), 0.25) * light;
      let topm = U.k5.y * mix(1.0, 0.8, smoothstep(1.6 * hs, 3.8 * hs, r)) * mix(1.0, 1.5, small);
      km = km / pow(1.0 + pow(km / (topm * 0.72), 4.0), 0.25);
      km *= clamp(s0.z, 0.3, 2.2) * (1.0 + 0.8 * (tumble - 1.0));
      km = km / pow(1.0 + pow(km / topm, 8.0), 0.125) * fade * back * away;
      o.a.w = r; o.d.w = smoothstep(1.6 * hs, 3.4 * hs, r);
      o.c = vec4f(hue * R * km, mixed + U.k7.w);
      sprs[i] = o; return;
    }
    var k = s0.z * shaft * 0.97 * phase * fadeD * U.k0.x * tumble;
    // small specks get more light so that they show as clearly as middling ones
    k *= mix(1.0, U.k1.w, smoothstep(1.5 * hs, 4.2 * hs, r)) * (1.0 + U.k7.y * (1.0 - smoothstep(0.8 * hs, 2.2 * hs, r)));
    k = k / pow(1.0 + pow(k / U.k0.z, 4.0), 0.25) * light;
    // the brightest specks are held down, larger ones sooner
    let top = U.k5.y * mix(1.0, 0.8, smoothstep(1.6 * hs, 3.8 * hs, r));
    k = k / pow(1.0 + pow(k / top, 6.0), 1.0 / 6.0) * fade * back * away;
    o.a.w = r; o.d.w = smoothstep(1.6 * hs, 3.4 * hs, r);
    o.c = vec4f(hue * R * k, 2.0 * U.k7.w);
  } else {
    let s = hs * mix(6.0, 9.0, smoothstep(3.0, 1.4, vz)) * (0.65 + 0.55 * h1 * h1);
    var k = s0.z * U.k3.x * mix(1.0, light, 0.6);
    k = k / pow(1.0 + pow(k / 1.35, 4.0), 0.25) * smoothstep(0.9, 1.5, vz) * (1.0 - smoothstep(3.2, 4.4, vz)) * mix(0.5, 1.0, back) * away * on;
    o.a.w = s; o.c = vec4f(hue * R * k, U.k7.z + 2.0 * U.k7.w);
  }
  sprs[i] = o;
}
`;

export const DRAW =
  COMMON +
  `
@group(1) @binding(0) var<storage, read> sprs: array<Spr>;
@group(1) @binding(1) var depthTex: texture_depth_2d;
struct VO { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) id: u32, @location(2) z: f32 };
fn hh(p: vec2f) -> f32 { var p3 = fract(vec3f(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
fn vn(p: vec2f) -> f32 { let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hh(i), hh(i + vec2f(1, 0)), u.x), mix(hh(i + vec2f(0, 1)), hh(i + vec2f(1, 1)), u.x), u.y); }

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO; o.pos = vec4f(2.0, 2.0, 2.0, 1.0); o.id = ii;
  let s = sprs[ii];
  if (s.d.x < 0.0) { return o; }
  let k = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u)) * 2.0 - 1.0;
  o.z = s.a.z;
  let mv = s.e.xy; let l = length(mv);
  let a = select(vec2f(1.0, 0.0), mv / max(l, 1e-4), l > 1e-3); let n = vec2f(-a.y, a.x);
  let ext = select(2.8, 1.6, s.d.x > 1.5) * s.a.w;
  let q = vec2f(k.x * (ext + l * 0.5), k.y * ext);
  o.q = q;
  o.pos = vec4f(s.a.xy + (a * q.x + n * q.y - mv * 0.5) * 2.0 * frame.resolution.zw, 0.5, 1.0);
  return o;
}

@fragment fn fs(i: VO) -> @location(0) vec4f {
  let s = sprs[i.id];
  let sd = textureLoad(depthTex, vec2i(i.pos.xy), 0);
  var occ = 1.0;
  if (sd > 0.0) { occ = clamp((frame.timing.z / sd - i.z) / (0.05 + 0.04 * i.z), 0.0, 1.0); }
  if (occ <= 0.0) { discard; }
  let r = s.a.w; let l = length(s.e.xy);
  let q = vec2f(i.q.x - clamp(i.q.x, -l * 0.5, l * 0.5), i.q.y) / r;
  let ca = cos(s.d.z); let sa = sin(s.d.z);
  var g = 0.0;
  let fleck = s.c.w > 1.5;
  if (s.d.x > 1.5) {
    let e = vec2f(ca * q.x - sa * q.y, sa * q.x + ca * q.y) * vec2f(1.0, select(1.05 + 0.35 * s.e.w, 1.15 + 0.7 * s.e.w, fleck));
    let d = length(e) + (vn(e * 1.2 + s.d.y * 40.0) - 0.5) * select(0.35, 0.6, fleck);
    let lean = 0.8 + 0.35 * e.x * (s.e.z - 0.3);
    g = (1.0 - smoothstep(0.05 + 0.3 * s.e.z, 1.25, d)) * lean * (1.0 - smoothstep(1.2, 1.6, length(q))) * (2.0 * r) / (2.0 * r + l * 0.6);
  } else if (fleck) {
    // drifting matter of three habits: a bent fibre, a lobed clump of two or three grains, and a torn flake
    let big = s.d.w; let sd0 = s.d.y;
    let h3 = fract(sd0 * 17.0); let h4 = fract(sd0 * 53.0); let h5 = fract(sd0 * 29.0); let h6 = fract(sd0 * 71.0); let h7 = fract(sd0 * 113.0);
    let e = vec2f(ca * q.x - sa * q.y, sa * q.x + ca * q.y);
    let firm = mix(0.62, 0.95, h3) * mix(1.0, 1.25, big);
    var body = 0.0;
    if (h7 < 0.36) {
      let asp = 1.45 + 0.25 * h4;
      let y = e.y + (h5 - 0.5) * 0.32 * (e.x * e.x - 1.0);
      let w = 1.0 + 0.25 * clamp(e.x, -1.6, 1.6) * (h6 - 0.3);
      let d = length(vec2f(e.x / asp, y * asp * w));
      body = exp(-firm * d * d) * (0.8 + 0.4 * vn(vec2f(e.x * 1.6 + sd0 * 40.0, 3.0)));
    } else if (h7 < 0.74) {
      let o1 = vec2f(0.75 + 0.35 * h4, (h5 - 0.5) * 0.7);
      let o2 = vec2f(-0.35 - 0.4 * h6, 0.55 + 0.35 * h3);
      let a = e + o1 * 0.45; let b = (e - o1 * 0.75) * (1.15 + 0.4 * h6); let c = (e - o2) * 1.7;
      body = exp(-firm * 1.25 * dot(a, a)) + 0.8 * exp(-firm * 1.25 * dot(b, b)) + select(0.0, 0.6, h5 > 0.4) * exp(-firm * 1.25 * dot(c, c));
      body = min(body, 1.05) * 1.05;
    } else {
      let asp = 1.1 + 0.3 * h4;
      let f = vec2f(e.x / asp, e.y * asp);
      let an = atan2(f.y, f.x + 1e-4);
      let lobe = 1.0 + 0.16 * sin(an * 2.0 + h5 * 6.28) + 0.1 * sin(an * 3.0 + h6 * 6.28);
      let d = length(f) / lobe + (vn(f * 1.4 + sd0 * 50.0) - 0.5) * 0.4;
      body = (1.0 - smoothstep(0.2 + 0.3 * h3, 1.65, d)) * (0.72 + 0.3 * clamp(f.x * 0.6 + 0.3, -0.5, 0.8));
      body = mix(exp(-0.6 * d * d), body, 0.4 + 0.6 * big);
    }
    g = body * (1.0 - smoothstep(2.3, 2.8, length(q))) * (2.5 * r) / (2.5 * r + l * 0.6);
  } else if (s.c.w > 0.0) {
    // a soft fleck: some round, some oval and tapered at one end, with a firmer or softer edge
    let big = s.d.w; let sd0 = s.d.y;
    let h3 = fract(sd0 * 17.0); let h4 = fract(sd0 * 53.0); let h5 = fract(sd0 * 29.0); let h6 = fract(sd0 * 71.0);
    let el = 1.0 + 0.95 * smoothstep(0.15, 1.0, s.e.w) * mix(1.0, 0.8, big);
    let asp = sqrt(el);
    var e = vec2f(ca * q.x - sa * q.y, sa * q.x + ca * q.y) * vec2f(1.0 / asp, asp);
    // narrower toward one end and slightly bent
    let taper = 1.0 + (0.08 + 0.2 * h5) * clamp(e.x, -1.5, 1.5);
    e = vec2f(e.x, e.y * taper + (h6 - 0.5) * 0.2 * e.x * e.x);
    let nz = (vn(e * 1.1 + sd0 * 50.0) - 0.5) * (0.25 + 0.28 * big) - 0.05 * big;
    let d = max(length(e) + nz, 0.0);
    let firm = mix(0.5, 0.72, h3);
    let body = exp(-firm * pow(d, mix(1.9, 2.4, h4)));
    let core = e - vec2f(h3 - 0.5, h4 - 0.5) * 0.8;
    let soft = (1.0 - smoothstep(0.1 + 0.45 * h4, 1.85, d)) * (0.68 + 0.42 * exp(-1.0 * dot(core, core)));
    g = mix(body, soft, big * mix(0.75, 1.0, h6)) * (1.0 - smoothstep(2.3, 2.8, length(q))) * (2.5 * r) / (2.5 * r + l * 0.6);
  } else {
    // a soft, roundish dot; larger ones have a slightly uneven outline
    let big = s.d.w;
    let asp = sqrt(1.0 + 0.5 * s.e.w * s.e.w);
    let e = vec2f(ca * q.x - sa * q.y, sa * q.x + ca * q.y) * vec2f(1.0 / asp, asp);
    let h3 = fract(s.d.y * 17.0) - 0.5; let h4 = fract(s.d.y * 53.0) - 0.5;
    // one gentle swell on one side, so the outline stays whole and roundish
    let nz = (vn(e * 0.9 + s.d.y * 50.0) - 0.5) * 0.45 * big;
    let swell = 1.0 - 0.18 * big * fract(s.d.y * 29.0) * e.x / max(length(e), 0.3);
    let d = max(length(e) * swell + nz, 0.0);
    let body = exp(-0.6 * d * d);
    let core = e - vec2f(h3, h4) * 0.5;
    let soft = (1.0 - smoothstep(0.05 + 0.4 * (h4 + 0.5), 1.75, d)) * (0.72 + 0.36 * exp(-1.2 * dot(core, core)));
    g = mix(body, soft, big) * (1.0 - smoothstep(2.2, 2.8, length(q))) * (2.5 * r) / (2.5 * r + l * 0.6);
  }
  return vec4f(s.c.rgb * g * occ, 0.0);
}
`;

export const THIN =
  COMMON +
  `
@group(1) @binding(0) var<uniform> U: F9U;
${AWAY}
@group(1) @binding(1) var<storage, read_write> host: array<vec4f>;
@compute @workgroup_size(64) fn thinMain(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= u32(U.k6.z)) { return; }
  let p = host[i * 6u];
  if (p.w <= 0.0) { return; }
  var h = i * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; h = (h >> 22u) ^ h;
  let r = f32(h & 0xffffu) / 65536.0;
  var k = clamp((U.k6.x - r) * 12.0, 0.0, 1.0) * U.k6.y;
  if (k > 0.0) { k *= awayFrom(normalize(p.xyz - frame.camPos.xyz), U.k6.w); }
  if (k <= 0.01) { host[i * 6u] = vec4f(p.xyz, 0.0); return; }
  host[i * 6u + 1u] = host[i * 6u + 1u] * k;
}
`;
