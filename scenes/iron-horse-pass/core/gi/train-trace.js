//
//

export const NV = 10,
  NB = 8,
  NW = 6,
  NS = 3; //
export const PS = 6,
  PH = 3,
  PZ = 3; //
export const GW = 384,
  GH = 32; //
export const TW = 384,
  TH = 96,
  TD = 4; //
export const EC = 48,
  EL = 32; //
export const RS = 448,
  RL = 48; //
export const GLAT = 10.0,
  ELAT = 48.0;
export const VEHF = 4 + NB * 2 + NW / 2;
export const HEADF = 8 + NS * 2;
export const UN = HEADF + NV * VEHF;
const ESTR = EL * 3 + 8,
  FD = 128;
export const ENVN = EC * ESTR + NV * (FD + 12);

const f = (x) => (+x).toFixed(4);
//
export const latOf = (u, R) => Math.sign(u) * R * (0.3 * Math.abs(u) + 0.7 * Math.abs(u) ** 3);

const MAP = /*wgsl*/ `
fn gtLat(u: f32, R: f32) -> f32 { let a = abs(u); return sign(u) * R * (0.3 * a + 0.7 * a * a * a); }
fn gtU(l: f32, R: f32) -> f32 {
  let t = min(abs(l) / R, 1.0); var a = sqrt(t);
  for (var i = 0; i < 2; i++) { a = clamp(a - (0.3 * a + 0.7 * a * a * a - t) / (0.3 + 2.1 * a * a), 0.0, 1.0); }
  return sign(l) * a;
}
`;

//
export const DECL = /*wgsl*/ `
@group(0) @binding(75) var gtTex: texture_3d<f32>;
@group(0) @binding(76) var gtRoute: texture_2d<f32>;
${MAP}
// static strip: height above rail, lateral slope, cover, solidity
fn gtStrip(s: f32, l: f32) -> vec4f {
  let R = giU[27];
  return textureSampleLevel(gtRoute, sLin, vec2f((s - R.x) * R.y, gtU(l, ${f(ELAT)}) * 0.5 + 0.5), 0.0);
}
`;

//
//
//
//
//
export const READ = /*wgsl*/ `
var<private> gtC: vec3f; var<private> gtX: vec3f; var<private> gtY: vec3f; var<private> gtZ: vec3f;
var<private> gtOn: bool;
// Places the lookup for a point of vehicle v. vp: vehicle frame (x = -station).
fn gtAt(v: u32, vp: vec3f, X: vec3f, Y: vec3f, Z: vec3f, n: vec3f) {
  gtOn = giU[24].x > 0.5 && f32(v) < giU[25].w;
  if (!gtOn) { return; }
  gtX = X; gtY = Y; gtZ = Z;
  let ln = vec3f(dot(n, X), dot(n, Y), dot(n, Z));
  let len = giU[29u + v].x;
  let q = vp + ln * vec3f(0.6, 0.5, 0.9);
  let a = clamp((-q.x - 0.15) / (len - 0.3), 0.0, 1.0) * ${f(PS - 1)};
  let b = clamp((q.y - 0.6) / 1.6, 0.0, ${f(PH - 1)});
  // between roof and underside the light comes from the nearer side
  let mid = 1.0 - abs(b - 1.0);
  let c = clamp(q.z / 1.5 * (1.0 + 2.0 * mid) + ln.z * 0.5, -1.0, 1.0) + 1.0;
  gtC = vec3f(f32(v * ${PS}u) + a + 0.5, b + 0.5, c + 1.5);
}
fn gtFace4(k: f32) -> vec4f {
  return textureSampleLevel(gtTex, sLin, vec3f((gtC.x + k * 64.0) / ${f(TW)}, gtC.y / ${f(TH)}, gtC.z / ${f(TD)}), 0.0);
}
// Irradiance / pi arriving on a surface facing n; w holds its ratio to the shared field, or on the first two vehicles returned sunlight.
var<private> gtE: vec4f;
fn gtIrr4(n: vec3f) -> vec4f {
  let l = vec3f(dot(n, gtX), dot(n, gtY), dot(n, gtZ)); let w = l * l;
  return gtFace4(select(1.0, 0.0, l.x > 0.0)) * w.x + gtFace4(select(3.0, 2.0, l.y > 0.0)) * w.y + gtFace4(select(5.0, 4.0, l.z > 0.0)) * w.z;
}
fn gtIrr(n: vec3f) -> vec3f { return gtIrr4(n).rgb; }
// On the locomotive and tender, sunlight returned by nearby surfaces rides apart in w.
// Its hue, as traced, lies in the row below.
fn gtHue() -> vec3f { return textureSampleLevel(gtTex, sLin, vec3f(gtC.x / ${f(TW)}, (gtC.y + ${f(PH)}) / ${f(TH)}, gtC.z / ${f(TD)}), 0.0).rgb * giU[26].y; }
`;

export const COMP =
  DECL +
  /*wgsl*/ `
fn gtRecv(uv: vec2f, layer: f32) -> vec4f {
  return textureSampleLevel(gtTex, sLin, vec3f(uv.x / ${f(TW)}, (uv.y + layer * ${f(GH)}) / ${f(TH)}, 0.5 / ${f(TD)}), 0.0);
}
fn giTrainComp(c: vec3f, p0: vec3f, n: vec3f, t: f32, s: f32, ind: f32) -> vec3f {
  let A = giU[24];
  if (A.x <= 0.0 || giU[26].x <= 0.0) { return c; }
  // the line and its corridor are drawn where they stand
  let p = frame.camPos.xyz + giRay * t;
  let bd = p - tLit.bound.xyz;
  if (dot(bd, bd) > tLit.bound.w * tLit.bound.w + 200.0) { return c; }
  // outside the box around the stretch in view
  if (any(p < vec3f(giU[26].z, giU[26].w, giU[27].z)) || any(p > vec3f(giU[27].w, giU[28].y, giU[28].z))) { return c; }
  let tc = litT(p);
  let u = (tc.x - A.y) * A.z; let G = giU[25];
  if (tc.w < 0.5 || u <= 0.0 || u >= 1.0 || abs(tc.y) >= G.z) { return c; }
  let h = p.y - tc.z; let al = abs(tc.y);
  if (h > 4.0 || h < -9.0) { return c; }
  // the vehicles themselves take their light in their own shaders; rails stay with the track
  let along = smoothstep(giU[28].x - 0.5, giU[28].x + 0.3, tc.x) * (1.0 - smoothstep(giU[29].y - 0.3, giU[29].y + 0.5, tc.x));
  let inside = (1.0 - smoothstep(1.6, 1.8, al)) * smoothstep(0.03, 0.1, h) * along;
  if (inside >= 1.0) { return c; }
  let open = tc.x > giU[39].z && tc.x < giU[39].w; let deck = open || (tc.x > giU[29].z && tc.x < giU[29].w);
  // below a solid deck nothing is lit by the train
  if (giU[31].z > 0.5 && deck && !open && h <= -0.9) { return c; }
  var dh = h + 0.15;
  if (al > 2.0 || h < -1.0) { dh = h - gtStrip(tc.x, tc.y).x; }
  // parapets, railings and banks beside the line count from rail level
  var w = (1.0 - inside) * (1.0 - smoothstep(1.5, 3.5, min(dh, h))) * smoothstep(-6.0, -2.0, max(dh, h + 0.5));
  w *= 1.0 - smoothstep(4.0, 6.0, al) * smoothstep(4.0, 9.0, dh);
  // the outer faces of a solid deck cannot see the train; under an open deck light comes down through the gaps
  if (deck) { w *= select(smoothstep(-0.9, -0.4, h), smoothstep(-4.5, -1.0, h) * (1.0 - smoothstep(2.2, 3.2, al) * step(h, -0.4)), open); }
  // polished rail heads mostly mirror; they keep their own response
  let rail = (1.0 - smoothstep(0.05, 0.12, abs(al - 0.75))) * smoothstep(-0.16, -0.1, h);
  w *= 1.0 - 0.4 * rail;
  w *= smoothstep(0.0, 0.05, u) * (1.0 - smoothstep(0.95, 1.0, u)) * (1.0 - smoothstep(G.z * 0.5, G.z * 0.95, al));
  if (w <= 0.0) { return c; }
  let uv = clamp(vec2f(u, gtU(tc.y, G.z) * 0.5 + 0.5) * G.xy, vec2f(0.5), G.xy - 0.5);
  var g = gtRecv(uv, 0.0);
  // upright faces (rail webs, tie ends, deck sides, stones) read receivers turned across the track
  var side = 0.0;
  let endd = max(tc.x - giU[29].y, giU[28].x - tc.x);
  if (al > 0.6 || endd > -1.0) {
    let ki = i32(max((tc.x - tLit.trkH.x) * tLit.trkH.y, 0.0));
    let fd = normalize(litTrk(ki + 1).xz - litTrk(ki - 1).xz);
    let across = dot(n.xz, vec2f(-fd.y, fd.x)) * select(-1.0, 1.0, tc.y >= 0.0); // > 0 faces away from the centre line
    // Stones, ties, grass and scrub turn part of their surface toward the train; the broad normal misses the small ones.
    let rough = mix(giU[30].z, giU[30].w, smoothstep(2.0, 3.5, al));
    let toC = max(saturate(0.3 - across * 1.2) * (1.0 - 0.6 * smoothstep(0.85, 1.0, n.y)), rough * (1.0 - 0.4 * smoothstep(0.3, 0.9, across)));
    side = toC * max(smoothstep(0.4, 1.2, al), smoothstep(-1.0, 0.5, endd));
  }
  if (open) { side *= smoothstep(-0.6, -0.1, h) * (1.0 - smoothstep(2.0, 3.5, al)); }
  if (side > 0.03) { g = mix(g, gtRecv(uv, 1.0), side); }
  // members under an open deck get their light from above, through the gaps
  if (open && h < -0.4) { g = mix(g, gtRecv(uv, 2.0), smoothstep(0.4, 1.2, -h)); }
  // g.rgb is the change in this receiver's light, g.a the indirect share it was taken at. Where the composite finds
  // more or less direct light at this pixel, the change follows part of the way.
  let adj = clamp(mix(g.a, ind, select(0.6, 0.8, ind > g.a)) / max(g.a, 0.05), 0.4, 1.5);
  let r = max(1.0 + (g.rgb - 1.0) * adj, vec3f(0.1));
  let k = mix(vec3f(1.0), r, w);
  if (A.w > 0.5 && A.w < 1.5) { return r * 0.12; }
  if (A.w > 1.5 && A.w < 2.5) { return vec3f(ind, g.a, side) * 0.3; }
  return c * k;
}
`;

//
export const trace = (split, cloud) => /*wgsl*/ `
${split}
${cloud}
${MAP}
struct GtV { o: vec4f, alb: vec4f, low: vec4f, bb: vec4f, b: array<vec4f, ${NB * 2}>, wh: array<vec4f, ${NW / 2}> };
struct GtU { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f, h: vec4f, st: array<vec4f, ${NS * 2}>, v: array<GtV, ${NV}> };
@group(1) @binding(0) var<uniform> tu: GtU;
@group(1) @binding(1) var tRoute: texture_2d<f32>;
@group(1) @binding(2) var<storage, read_write> envW: array<vec4f>;
@group(1) @binding(3) var<storage, read> envR: array<vec4f>;
@group(1) @binding(4) var tOut: texture_storage_3d<rgba16float, write>;
// tu.a = (strip s0, length, vehicles, receivers along)   tu.b = (receivers across, grid, rays, lateral half)
// tu.c = (shared bounce gain, ground weight, direct sun on the ground, rough)               tu.d = (route s0, 1/route length, env s0, env length)
// tu.e.z = steps along the ground   tu.f = (warmth of the sun, blue of the sky, easing of strong bounce)
// tu.g = (cloud on the train, compensation, steam segments, 0)            tu.h = (first receiver, last receiver, steam weight, 0)
// GtV.o = (front arc, length, axles, boxes)  GtV.bb = (x0, x1, top, half width)  GtV.alb.w mean albedo

fn strip(s: f32, l: f32) -> vec4f {
  let uv = vec2f((s - tu.d.x) * tu.d.y, gtU(l, ${f(ELAT)}) * 0.5 + 0.5);
  let q = uv * vec2f(${f(RS)}, ${f(RL)}) - 0.5;
  let i = clamp(vec2i(floor(q)), vec2i(0), vec2i(${RS - 1}, ${RL - 2}));
  let a = textureLoad(tRoute, i, 0); let b = textureLoad(tRoute, i + vec2i(0, 1), 0);
  // the edge of a deck stays an edge
  if (abs(a.x - b.x) > 2.0) { return select(a, b, fract(q.y) > 0.5); }
  return textureSampleLevel(tRoute, sLin, uv, 0.0);
}
struct Fr { o: vec3f, x: vec3f, z: vec3f };
fn frameAt(s: f32) -> Fr {
  let q = clamp((s - tLit.trkH.x) * tLit.trkH.y, 0.0, (tLit.trkH.z - tLit.trkH.x) * tLit.trkH.y - 0.001); let i = i32(q);
  let a = litTrk(i); let b = litTrk(i + 1); let d = normalize(b.xz - a.xz);
  return Fr(mix(a.xyz, b.xyz, q - f32(i)), vec3f(d.x, 0.0, d.y), vec3f(-d.y, 0.0, d.x));
}
fn toW(F: Fr, d: vec3f) -> vec3f { return F.x * d.x + vec3f(0.0, d.y, 0.0) + F.z * d.z; }
fn toL(F: Fr, d: vec3f) -> vec3f { return vec3f(dot(d, F.x), d.y, dot(d, F.z)); }

// From the light the caches hold to the light of this shot.
// warmth of the shot's sun and the blue of its sky, as the composite shows them
fn sunC() -> vec3f { return mix(vec3f(1.0), vec3f(1.16, 0.99, 0.78), tu.f.x); }
fn sunE() -> vec3f { return frame.sunE.rgb * sunC(); }
fn splitK(p: vec3f, n: vec3f) -> vec3f {
  let S = giSplit(p, n);
  if (S.w <= 0.0) { return vec3f(1.0); }
  let sky = mix(S.sky, lum(S.sky) * vec3f(0.62, 1.0, 1.85), tu.f.y);
  return clamp((sky + S.shot * sunC() + 0.002) / (S.sky + S.full * S.held + 0.002), vec3f(0.25), vec3f(5.0));
}
// radiance arriving from direction d, unfolded from the first-order field
fn farL(F: Field, d: vec3f) -> vec3f {
  let v = vec4f(1.0, d * 1.5); let m = vec3f(F.r.x, F.g.x, F.b.x);
  return clamp(vec3f(dot(F.r, v), dot(F.g, v), dot(F.b, v)), m * 0.05, m * 4.0);
}

// ---- vehicles
fn vehAt(s: f32) -> i32 {
  let n = i32(tu.a.z); var k = 0;
  for (var i = 1; i < ${NV}; i++) { if (i >= n) { break; } if (s < tu.v[i].o.x + 0.01) { k = i; } }
  return k;
}
struct Hit { cov: f32, t: f32, n: vec3f, v: i32, body: f32 };
var<private> gtN: vec3f;
fn safeInv(d: vec3f) -> vec3f { return 1.0 / select(d, vec3f(1e-5), abs(d) < vec3f(1e-5)); }
// Soft cone against one box: coverage and distance.
fn coneBox(o: vec3f, d: vec3f, inv: vec3f, lo: vec3f, hi: vec3f, k: f32, tmax: f32) -> vec2f {
  let t0 = (lo - o) * inv; let t1 = (hi - o) * inv;
  let tn = min(t0, t1); let tf = max(t0, t1);
  let a = max(max(tn.x, tn.y), tn.z); let b = min(min(tf.x, tf.y), tf.z);
  if (b < max(a, 0.0)) {
    let c = (lo + hi) * 0.5; let e = (hi - lo) * 0.5;
    var t = clamp(dot(c - o, d), 0.0, tmax);
    var q = clamp(o + d * t, lo, hi); t = clamp(dot(q - o, d), 0.0, tmax);
    q = clamp(o + d * t, lo, hi); t = clamp(dot(q - o, d), 0.0, tmax);
    let p = o + d * t; q = clamp(p, lo, hi);
    let w = 0.03 + k * t; let dist = length(p - q);
    if (dist >= w) { return vec2f(0.0, tmax); }
    let r = (q - c) / max(e, vec3f(0.05)); let ar = abs(r);
    gtN = select(select(vec3f(0.0, 0.0, sign(r.z)), vec3f(0.0, sign(r.y), 0.0), ar.y >= ar.z), vec3f(sign(r.x), 0.0, 0.0), ar.x >= ar.y && ar.x >= ar.z);
    return vec2f(0.5 * (1.0 - dist / w), t);
  }
  if (a > tmax) { return vec2f(0.0, tmax); }
  let t = max(a, 0.0); let w = 0.03 + k * t;
  gtN = select(select(vec3f(0.0, 0.0, -sign(d.z)), vec3f(0.0, -sign(d.y), 0.0), tn.y >= tn.z), vec3f(-sign(d.x), 0.0, 0.0), tn.x >= tn.y && tn.x >= tn.z);
  return vec2f(0.5 + 0.5 * saturate((b - t) / (2.0 * w)), t);
}
// Soft cone against the pair of wheels on one axle: two discs standing on the rails.
fn coneWheel(o: vec3f, d: vec3f, x: f32, r: f32, k: f32) -> vec2f {
  var best = vec2f(0.0, 1e3);
  for (var j = 0; j < 2; j++) {
    let zc = select(-0.76, 0.76, j == 1);
    let c = vec3f(x, r, zc);
    // where the cone crosses the wheel's plane, or passes nearest when it runs along it
    var t = dot(c - o, d);
    if (abs(d.z) > 0.15) { t = (zc - o.z) / d.z; }
    if (t < -0.1 || t > 12.0) { continue; }
    t = max(t, 0.0);
    let q = o + d * t - c;
    let rad = length(q.xy);
    let sd = max(rad - r, abs(q.z) - 0.08);
    let w = 0.03 + k * t;
    let cv = saturate(0.5 - sd / (2.0 * w));
    if (cv > best.x) {
      best = vec2f(cv, t);
      gtN = select(vec3f(q.xy / max(rad, 1e-3), 0.0), vec3f(0.0, 0.0, -sign(d.z)), abs(d.z) > 0.5);
    }
  }
  return best;
}
fn axle(i: i32, m: i32) -> vec2f { let a = tu.v[i].wh[m >> 1]; return select(a.xy, a.zw, (m & 1) == 1); }

fn rayVeh(o: vec3f, d: vec3f, inv: vec3f, i: i32, k: f32, wheels: bool) -> Hit {
  var H = Hit(0.0, 1e3, vec3f(0.0, 1.0, 0.0), -1, 0.0);
  let nb = i32(tu.v[i].o.w); var best = 1e3;
  for (var m = 0; m < ${NB}; m++) {
    if (m >= nb) { break; }
    let A = tu.v[i].b[m * 2]; let B = tu.v[i].b[m * 2 + 1];
    let r = coneBox(o, d, inv, vec3f(A.x, A.z, -B.x), vec3f(A.y, A.w, B.x), k, 30.0);
    let cv = r.x * B.y;
    if (cv > 0.0) {
      let sc = r.y + (1.0 - cv) * 2.0;
      if (sc < best) { best = sc; H.t = r.y; H.n = gtN; H.v = i; H.body = B.z; }
      H.cov = max(H.cov, cv) + 0.5 * min(H.cov, cv) * (1.0 - max(H.cov, cv));
    }
  }
  if (wheels) {
    let nw = i32(tu.v[i].o.z);
    for (var m = 0; m < ${NW}; m++) {
      if (m >= nw) { break; }
      let a = axle(i, m);
      if (abs(a.x - o.x) > 5.0) { continue; }
      let r = coneWheel(o, d, a.x, a.y, k);
      let cv = r.x * 0.9;
      if (cv > 0.0) {
        let sc = r.y + (1.0 - cv) * 2.0;
        if (sc < best) { best = sc; H.t = r.y; H.n = gtN; H.v = i; H.body = 0.0; }
        H.cov = 1.0 - (1.0 - H.cov) * (1.0 - cv);
      }
    }
  }
  return H;
}
fn inBounds(o: vec3f, inv: vec3f, i: i32, g: f32, tmax: f32) -> bool {
  let O = tu.v[i].o;
  let lo = vec3f(O.x - O.y, 0.0, -1.6) - g; let hi = vec3f(O.x, 4.6, 1.6) + g;
  let t0 = (lo - o) * inv; let t1 = (hi - o) * inv; let tn = min(t0, t1); let tf = max(t0, t1);
  let a = max(max(tn.x, tn.y), tn.z); let b = min(min(tf.x, tf.y), tf.z);
  return b >= max(a, 0.0) && a <= tmax;
}
fn traceTrain(o: vec3f, d: vec3f, k: f32, i0: i32, skip: i32, tmax: f32) -> Hit {
  var H = Hit(0.0, tmax, vec3f(0.0, 1.0, 0.0), -1, 0.0);
  let inv = safeInv(d); let n = i32(tu.a.z);
  for (var j = -1; j <= 1; j++) {
    let i = i0 + j; if (i < 0 || i >= n || i == skip || !inBounds(o, inv, i, 0.3 + k * 4.0, tmax)) { continue; }
    let h = rayVeh(o, d, inv, i, k, skip < 0 && d.y * 3.0 + o.y < 1.8);
    if (h.v >= 0 && h.t < tmax) { let cv = 1.0 - (1.0 - H.cov) * (1.0 - h.cov); if (h.t < H.t) { H = h; } H.cov = cv; }
  }
  return H;
}
// Sun reaching a point through the vehicles.
fn trainSun(o: vec3f, l: vec3f, i0: i32) -> f32 { return trainSunW(o, l, i0, false); }
fn trainSunW(o: vec3f, l: vec3f, i0: i32, wh: bool) -> f32 {
  let inv = safeInv(l); let n = i32(tu.a.z); var vis = 1.0;
  for (var j = 0; j < 3; j++) {
    let i = i0 + select(j, -j, l.x > 0.0);
    if (i < 0 || i >= n || !inBounds(o, inv, i, 0.5, 40.0)) { continue; }
    vis *= 1.0 - rayVeh(o, l, inv, i, 0.05, wh).cov;
  }
  return vis;
}
// Light leaving a vehicle surface, with the light it passes on between facing surfaces.
var<private> gtHitD: vec3f;
fn hitL(H: Hit, o: vec3f, d: vec3f, l: vec3f, sunV: f32, amb: vec3f) -> vec3f {
  let alb = mix(tu.v[H.v].low.rgb, tu.v[H.v].alb.rgb, H.body);
  let nl = max(dot(H.n, l), 0.0); var D = vec3f(0.0);
  if (nl > 0.0 && sunV > 0.0) {
    var v = sunV;
    if (abs(H.n.z) < 0.5 || H.body < 0.5) { v *= trainSun(o + d * H.t + H.n * 0.2, l, H.v); }
    // ribs, planks and logs turn facets toward a raking sun
    D = sunE() * (mix(nl, sqrt(nl), tu.c.w * H.body) * v * tu.c.x);
  }
  let open = select(0.6, 0.25, H.n.y < -0.5);
  // further bounces between the surface and what faces it
  let multi = 1.0 / (1.0 - alb * 0.5);
  gtHitD = alb * multi * D;
  return alb * multi * (D + amb * open);
}

// ---- surroundings: per column, EL samples of (radiance, height), (radiance without the train, solidity) and returned sunlight
const ESTR = ${ESTR};
fn colOf(s: f32) -> f32 { return clamp((s - tu.d.z) / tu.d.w * ${f(EC)} - 0.5, 0.0, ${f(EC - 1)}); }
fn latIdx(l: f32) -> f32 { return clamp((gtU(l, ${f(ELAT)}) * 0.5 + 0.5) * ${f(EL)} - 0.5, 0.0, ${f(EL - 1)}); }
fn envAt(s: f32, l: f32, k: i32) -> vec4f {
  let c = colOf(s); let x = latIdx(l);
  let c0 = i32(c); let c1 = min(c0 + 1, ${EC - 1}); let x0 = i32(x); let x1 = min(x0 + 1, ${EL - 1});
  let fc = c - f32(c0); let fx = x - f32(x0);
  let h0 = envR[c0 * ESTR + x0 * 3].w; let h1 = envR[c0 * ESTR + x1 * 3].w;
  let gx = select(fx, step(0.5, fx), abs(h0 - h1) > 2.0);
  return mix(mix(envR[c0 * ESTR + x0 * 3 + k], envR[c0 * ESTR + x1 * 3 + k], gx), mix(envR[c1 * ESTR + x0 * 3 + k], envR[c1 * ESTR + x1 * 3 + k], gx), fc);
}
fn envH(s: f32, l: f32) -> f32 {
  let c = i32(colOf(s) + 0.5); let x = latIdx(l); let x0 = i32(x); let x1 = min(x0 + 1, ${EL - 1});
  let h0 = envR[c * ESTR + x0 * 3].w; let h1 = envR[c * ESTR + x1 * 3].w; let fx = x - f32(x0);
  return mix(h0, h1, select(fx, step(0.5, fx), abs(h0 - h1) > 2.0));
}
fn colI(s: f32) -> i32 { return i32(colOf(s) + 0.5) * ESTR + ${EL * 3}; }
fn colF(b: i32) -> Field { return Field(envR[b], envR[b + 1], envR[b + 2]); }

// rough ground turns facets toward a low sun, as in the static transport
fn roughD(n: vec3f, l: vec3f) -> f32 { let nl = max(dot(n, l), 0.0); return mix(nl, sqrt(nl), tu.c.w); }
fn groundAlb(cv: f32) -> vec3f {
  // 0 ballast, 1 rock, 2 soil and turf, 3 timber
  let bal = vec3f(0.36, 0.32, 0.27); let rock = vec3f(0.36, 0.33, 0.29); let soil = vec3f(0.26, 0.21, 0.12); let wood = vec3f(0.32, 0.25, 0.18);
  if (cv < 1.0) { return mix(bal, rock, cv); } if (cv < 2.0) { return mix(rock, soil, cv - 1.0); } return mix(soil, wood, saturate(cv - 2.0));
}
fn scaleF(F: Field, k: vec3f) -> Field { return Field(F.r * k.r, F.g * k.g, F.b * k.b); }
// A first-order field whose slope nears its mean leaves one side almost black, and ratios taken against it run away.
// Ratios on the ground are taken against the field with its slope held to a range it can carry.
fn tameF(F: Field) -> Field {
  let k = max(max(length(F.r.yzw) / max(F.r.x, 1e-4), length(F.g.yzw) / max(F.g.x, 1e-4)), length(F.b.yzw) / max(F.b.x, 1e-4));
  let q = vec4f(1.0, vec3f(min(1.0, 0.6 / max(k, 1e-4))));
  return Field(F.r * q, F.g * q, F.b * q);
}

@compute @workgroup_size(32) fn csEnv(@builtin(global_invocation_id) g: vec3u) {
  let x = i32(g.x); let c = i32(g.y);
  let s = tu.d.z + (f32(c) + 0.5) / ${f(EC)} * tu.d.w;
  let F = frameAt(s); let up = vec3f(0.0, 1.0, 0.0); let l = frame.sunDir.xyz;
  if (x == 0) {
    let pc = F.o + up * 2.5;
    let Fd = scaleF(field(pc), (splitK(pc, up) + splitK(pc, F.z) + splitK(pc, -F.z)) / 3.0);
    let b = c * ESTR + ${EL * 3};
    envW[b] = Fd.r; envW[b + 1] = Fd.g; envW[b + 2] = Fd.b;
    var sv = terrainSunVis(pc); if (sv > 0.0) { sv *= (objShadow1(pc) + objShadow1(pc + F.x * 1.5) + objShadow1(pc - F.x * 1.5)) / 3.0 * sunAtt(pc); }
    let cl = gtCloud(pc);
    envW[b + 3] = vec4f(toL(F, l), sv * cl.y);
    envW[b + 4] = vec4f(F.x, 0.0); envW[b + 5] = vec4f(F.z, 0.0);
    let side = F.o + F.z * (1.6 * sign(dot(l, F.z))) + up * 2.2;
    envW[b + 6] = vec4f(sv * cl.x, sv * gtCloud(side).y, cl.y / max(cl.x, 0.05), cl.x);
  }
  let lat = gtLat((f32(x) + 0.5) / ${f(EL)} * 2.0 - 1.0, ${f(ELAT)});
  let R = strip(s, lat);
  let p = F.o + F.z * lat + up * R.x;
  let n = normalize(up - F.z * clamp(R.y, -1.0, 1.0));
  let pa = p + n * 1.2;
  let amb = fieldE(field(pa), n) * splitK(pa, n);
  var sv = terrainSunVis(p + up * 0.8 + n * 0.5);
  if (sv > 0.0) { sv *= objShadow1(p + n * 0.4 + l * 0.6) * sunAtt(p); }
  if (sv > 0.0) { sv *= gtCloud(p).y; }
  let alb = groundAlb(R.z);
  let D = sunE() * (roughD(n, l) * sv * tu.c.x);
  var tv = 1.0; var occ = 1.0;
  if (abs(lat) < 24.0) {
    let i0 = vehAt(s); let o = vec3f(s, R.x + 0.1, lat);
    if (sv > 0.0) { tv = trainSunW(o, toL(F, l), i0, abs(lat) < 4.0); }
    if (abs(lat) < 8.0) {
      // sky hidden by the vehicles, from four wide cones
      let toC = select(1.0, -1.0, lat > 0.0);
      occ -= 0.3 * traceTrain(o, vec3f(0.0, 1.0, 0.0), 0.6, i0, -1, 10.0).cov;
      occ -= 0.3 * traceTrain(o, normalize(vec3f(0.0, 0.7, toC)), 0.6, i0, -1, 10.0).cov;
      occ -= 0.15 * traceTrain(o, normalize(vec3f(0.8, 0.7, toC * 0.5)), 0.6, i0, -1, 10.0).cov;
      occ -= 0.15 * traceTrain(o, normalize(vec3f(-0.8, 0.7, toC * 0.5)), 0.6, i0, -1, 10.0).cov;
    }
  }
  let b = c * ESTR + x * 3;
  envW[b] = vec4f(alb * (D * tv + amb * occ), R.x);
  envW[b + 1] = vec4f(alb * (D + amb), min(R.w * 1.03, 1.0));
  envW[b + 2] = vec4f(alb * D * tv, sv * tv);
}

fn fib(i: i32, n: i32) -> vec3f {
  let y = 1.0 - 2.0 * (f32(i) + 0.5) / f32(n); let r = sqrt(max(1.0 - y * y, 0.0)); let a = f32(i) * 2.39996323;
  return vec3f(cos(a) * r, y, sin(a) * r);
}

// ---- receivers on track, ballast, rails and deck: the difference the train makes.
// Layer 0 faces up, layer 1 faces the centre line, layer 2 looks up through the deck from just below it.
// Cones are spread evenly over the window of directions the train's corridor covers as seen from the receiver:
// across the corridor by angle, along it by the sine of the angle off the cross-section.
@compute @workgroup_size(8, 8) fn csGround(@builtin(global_invocation_id) g: vec3u) {
  let nx = i32(tu.a.w); let ny = i32(tu.b.x); let layer = i32(g.z);
  let gx = i32(g.x) + i32(tu.h.x);
  if (gx >= nx || gx >= i32(tu.h.y) || i32(g.y) >= ny) { return; }
  let s = tu.a.x + (f32(gx) + 0.5) / f32(nx) * tu.a.y;
  let lat = gtLat((f32(g.y) + 0.5) / f32(ny) * 2.0 - 1.0, tu.b.w);
  let R = strip(s, lat);
  let b = colI(s);
  let Fd = tameF(colF(b)); let S = envR[b + 3];
  let F = Fr(vec3f(0.0), envR[b + 4].xyz, envR[b + 5].xyz);
  let sg = select(-1.0, 1.0, lat >= 0.0);
  let deck = strip(s, 0.0).w < 0.99;
  if (layer == 2 && strip(s, 0.0).w > 0.9) { textureStore(tOut, vec3i(gx, i32(g.y) + 2 * ${GH}, 0), vec4f(1.0)); return; }
  var n = normalize(vec3f(0.0, 1.0, -clamp(R.y, -0.4, 0.4)));
  var o = vec3f(s, select(max(R.x, -1.5), max(R.x, -0.2), deck) + 0.05, lat);
  let nv = i32(tu.a.z);
  let front = tu.v[0].o.x; let tail = tu.v[nv - 1].o.x - tu.v[nv - 1].o.y;
  if (layer == 1) {
    // turned toward the nearest part of the train
    let to = vec2f(clamp(s, tail + 1.5, front - 1.5) - s, -sg * max(abs(lat), 0.6));
    let tn = normalize(to);
    n = normalize(vec3f(tn.x, 0.4, tn.y)); o.y += 0.3;
  }
  if (layer == 2) { n = normalize(vec3f(0.0, 1.0, sg * 0.25)); o.y = -1.0; }
  let i0 = vehAt(s);
  let amb = fieldM(Fd);
  let E0 = max(fieldE(Fd, toW(F, n)), vec3f(1e-3));

  // window across the corridor
  let cw = 1.6; let ch = 4.4;
  let cz = o.z; let cy = o.y;
  var a0 = 0.0; var a1 = 3.14159;
  let mid = atan2(ch * 0.5 - cy, -cz);
  if (abs(cz) > cw + 0.02 || cy < -0.02) {
    a0 = 9.0; a1 = -9.0;
    for (var k = 0; k < 4; k++) {
      let q = vec2f(select(-cw, cw, (k & 1) == 1) - cz, select(0.0, ch, k > 1) - cy);
      var a = atan2(q.y, q.x) - mid; a = a - 6.2831853 * round(a / 6.2831853);
      a0 = min(a0, a); a1 = max(a1, a);
    }
    a0 += mid; a1 += mid;
  }
  let rho = max(length(vec2f(max(abs(cz) - cw, 0.0), max(-cy, 0.0))) + 0.8, 0.8);
  let xa = clamp(tail - s, -24.0, 24.0); let xb = clamp(front - s, -24.0, 24.0);
  var u0 = max(xa / sqrt(xa * xa + rho * rho), -0.97); var u1 = min(xb / sqrt(xb * xb + rho * rho), 0.97);
  // Ahead of or behind the train, cones are spread by bearing and elevation over the box the train fills.
  let gap = max(max(-xb, xa), 0.0);
  let ends = gap > 0.3 && layer < 2;
  var b0 = 9.0; var b1 = -9.0; var e0 = 9.0; var e1 = -9.0;
  let bx = select(1.0, -1.0, xb < 0.0);
  if (ends) {
    for (var k = 0; k < 8; k++) {
      let q = vec3f(gap + select(0.0, 12.0, (k & 1) == 1), select(0.0, ch, (k & 2) == 2) - cy, select(-cw, cw, k > 3) - cz);
      let be = atan2(q.z, q.x); let el = q.y / length(q);
      b0 = min(b0, be); b1 = max(b1, be); e0 = min(e0, el); e1 = max(e1, el);
    }
    a0 = b0; a1 = b1; u0 = e0; u1 = e1;
  }
  let Q = i32(tu.b.y) - select(0, 1, layer > 0);
  let na = clamp(Q, 3, 40); let nu = clamp(Q + 1, 3, 48);
  let da = (a1 - a0) / f32(na); let du = max(u1 - u0, 0.0) / f32(nu);
  let omega = da * du; let k = clamp(0.6 * sqrt(omega), 0.01, 0.5);
  var lost = vec3f(0.0); var got = vec3f(0.0); var gotD = vec3f(0.0); var cov = 0.0;
  if (du > 0.0) {
    for (var i = 0; i < 40; i++) {
      if (i >= na) { break; }
      for (var j = 0; j < 48; j++) {
        if (j >= nu) { break; }
        let a = a0 + da * (f32(i) + 0.25 + 0.5 * f32(j & 1));
        let u = u0 + du * (f32(j) + 0.25 + 0.5 * f32(i & 1));
        let rr = sqrt(max(1.0 - u * u, 0.0));
        var d = vec3f(u, sin(a) * rr, cos(a) * rr);
        if (ends) { d = vec3f(bx * cos(a) * rr, u, sin(a) * rr); }
        let cn = dot(n, d);
        let co = max(cn, 0.0);
        if (co <= 0.0) { continue; }
        let H = traceTrain(o, d, k, i0, -1, 28.0);
        if (H.v < 0) { continue; }
        let w = co * omega / 3.14159 * H.cov;
        let O = tu.v[H.v].o;
        let hb = colI(clamp(o.x + d.x * H.t, O.x - O.y, O.x)); let sv = select(envR[hb + 3].w, envR[hb + 6].y, H.n.y < 0.5 && abs(H.n.z) > 0.5);
        lost += farL(Fd, toW(F, d)) * w; got += hitL(H, o, d, S.xyz, sv, amb) * w; gotD += gtHitD * w; cov += w;
      }
    }
  }
  let lim = min(1.0, 0.95 / max(cov, 1e-4));
  // Light here without the train: indirect I and direct D. The train takes away the share of I it blocks and adds
  // what its surfaces return, in that light's own colour.
  let ey = max(lum(E0), 1e-4);
  let I = max(E0, vec3f(0.03)) * max(1.0, 0.05 / ey); let il = lum(I);
  let blocked = clamp(max(lum(lost * lim) / ey, cov * lim), 0.0, 0.92);
  // light passed back from the surroundings only softens the shade; returned sunlight keeps its colour
  let net = max(blocked - lum(max(got - gotD, vec3f(0.0)) * lim) / ey, 0.0);
  // the weight on the net blocked share, bending off before black
  let x = net * tu.c.y;
  let kept = 1.0 - select(x, 0.6 + 0.25 * (1.0 - exp(-max(x - 0.6, 0.0) / 0.25)), x > 0.6);
  var back = gotD * lim;
  back *= 1.0 / (1.0 + lum(back) / il * select(0.25, 0.6, layer == 2));
  // direct sun on rough ground, through cloud and past the train. What little passes full cloud is diffuse in all but name.
  let sv0 = envAt(s, lat, 2).w;
  let sv = sv0 * smoothstep(0.1, 0.4, sv0);
  // facets of rough ground keep catching a low sun whichever way the receiver is turned
  let D = sunE() * (max(roughD(n, S.xyz), roughD(vec3f(0.0, 1.0, 0.0), S.xyz) * 0.8) * sv * tu.c.z);
  let r = (I * kept + back + D) / (I + D);
  textureStore(tOut, vec3i(gx, i32(g.y) + layer * ${GH}, 0), vec4f(r, il / (il + lum(D))));
}

// ---- far surroundings per vehicle
const FA = 16; const FE = 8; const FD = ${FD}; const FO = ${EC * ESTR}; const FS = ${FD + 12};
var<workgroup> farS: array<vec3f, ${FD}>;
var<workgroup> farM: vec3f;
var<workgroup> farK: array<vec3f, 6>;
fn axis(i: i32) -> vec3f { let sg = select(-1.0, 1.0, (i & 1) == 0); let ax = i >> 1; return vec3f(select(0.0, sg, ax == 0), select(0.0, sg, ax == 1), select(0.0, sg, ax == 2)); }
fn farDir(i: i32) -> vec3f {
  let y = 1.0 - 2.0 * (f32(i / FA) + 0.5) / f32(FE); let a = (f32(i % FA) + 0.5) / f32(FA) * 6.2831853; let r = sqrt(max(1.0 - y * y, 0.0));
  return vec3f(cos(a) * r, y, sin(a) * r);
}
@compute @workgroup_size(${FD}) fn csFar(@builtin(local_invocation_id) li: vec3u, @builtin(workgroup_id) wg: vec3u) {
  let v = i32(wg.x); let i = i32(li.x);
  let O = tu.v[v].o; let F = frameAt(O.x - O.y * 0.5); let p = F.o + vec3f(0.0, 2.5, 0.0);
  let d = toW(F, farDir(i));
  let W = litRouteW(p);
  let L = mix(textureSampleLevel(tEnv, sLin, octUV(d), i32(W.x), 2.0).rgb, textureSampleLevel(tEnv, sLin, octUV(d), i32(W.x) + 1, 2.0).rgb, W.y);
  farS[i] = L;
  let Fd = field(p);
  if (i < 6) { farK[i] = splitK(p, toW(F, axis(i))); }
  workgroupBarrier();
  if (i == 0) { var m = vec3f(0.0); for (var j = 0; j < FD; j++) { m += farS[j]; } farM = fieldM(Fd) / max(m / f32(FD), vec3f(1e-3)); }
  workgroupBarrier();
  let l = farDir(i); let w = l * l;
  let K = select(farK[1], farK[0], l.x > 0.0) * w.x + select(farK[3], farK[2], l.y > 0.0) * w.y + select(farK[5], farK[4], l.z > 0.0) * w.z;
  // detail from the route probes over the broad distribution of the shared field
  let base = farL(Fd, d);
  let det = clamp(lum(L * farM) / max(lum(base), 1e-3), 0.4, 2.5);
  envW[FO + v * FS + i] = vec4f(base * det * K, 0.0);
  if (i < 6) {
    let E = fieldE(Fd, toW(F, axis(i))) * farK[i];
    envW[FO + v * FS + FD + i] = vec4f(E, 0.0);
    // The composite later scales this pixel from the cached light to the shot's, over the share it takes for indirect.
    // That share follows from how bright a vehicle of this albedo is drawn; take out ahead only what it will apply.
    let i0 = max(lum(E / farK[i]), 1e-3);
    let nw = toW(F, axis(i));
    let dm = max(lum(frame.sunE.rgb) * mix(saturate(dot(nw, frame.sunDir.xyz) * 0.8 + 0.25), 0.55, 0.5), 1e-3);
    let guess = saturate(max(i0 * tu.v[v].alb.w / 0.16 - i0, 0.0) / dm);
    let geo = mix(0.1, 1.0, terrainSunVis(p));
    let lit = mix(geo, guess, 0.6) * smoothstep(0.0, 0.6, guess + 0.25 * geo);
    let D0 = frame.sunE.rgb * (dm / max(lum(frame.sunE.rgb), 1e-3)) * lit;
    let I0 = E / farK[i];
    // cloud shade and the shot's sun strength act on the train's direct light in the composite as well
    let cl = gtCloud(p + F.z * (axis(i).z * 1.5));
    let D1 = D0 * mix(vec3f(1.0), cl.y * sunC(), tu.g.x);
    var gain = clamp((E + D1) / max(I0 + D0, vec3f(1e-4)), vec3f(0.4), vec3f(5.0));
    // the part owed to cloud is taken back in brightness alone, and only in part
    let g0 = (E + D0) / max(I0 + D0, vec3f(1e-4));
    gain = g0 * clamp(lum(gain) / max(lum(g0), 1e-4), 0.6, 2.0);
    envW[FO + v * FS + FD + 6 + i] = vec4f(mix(vec3f(1.0), 1.0 / gain, tu.g.y), 0.0);
  }
}
fn farAt(v: i32, d: vec3f) -> vec3f {
  let e = clamp((1.0 - d.y) * 0.5 * f32(FE) - 0.5, 0.0, f32(FE - 1));
  let a = fract(atan2(d.z, d.x + 1e-6) / 6.2831853 + 1.0) * f32(FA) - 0.5 + f32(FA);
  let e0 = i32(e); let e1 = min(e0 + 1, FE - 1); let a0 = i32(a) % FA; let a1 = (a0 + 1) % FA;
  let o = FO + v * FS; let fe = e - f32(e0); let fa = fract(a);
  return mix(mix(envR[o + e0 * FA + a0].rgb, envR[o + e0 * FA + a1].rgb, fa), mix(envR[o + e1 * FA + a0].rgb, envR[o + e1 * FA + a1].rgb, fa), fe);
}
// opacity of the exhaust along a ray
fn steamAt(o: vec3f, d: vec3f) -> f32 {
  var a = 0.0;
  for (var i = 0; i < ${NS}; i++) {
    if (i >= i32(tu.g.z)) { break; }
    let A = tu.st[i * 2]; let B = tu.st[i * 2 + 1];
    let c = A.xyz; let t = dot(c - o, d); if (t <= 0.0) { continue; }
    let q = length(o + d * t - c) / A.w;
    a = max(a, B.x * saturate(1.0 - q * q));
  }
  return a;
}

// ---- probes riding each vehicle. Each ray is followed with and without the train.
// Sunlight returned by nearby surfaces is kept apart, as one source with a strength and a direction.
@compute @workgroup_size(16) fn csProbe(@builtin(global_invocation_id) g: vec3u) {
  let id = i32(g.x); let per = ${PS * PH * PZ}; let v = id / per + i32(tu.e.w);
  if (v >= i32(tu.a.z)) { return; }
  let r = id % per; let ia = r % ${PS}; let ih = (r / ${PS}) % ${PH}; let iz = r / ${PS * PH};
  let O = tu.v[v].o; let bb = tu.v[v].bb;
  var st = mix(0.15, O.y - 0.15, f32(ia) / ${f(PS - 1)});
  var y = 0.6 + 1.6 * f32(ih); var z = (f32(iz) - 1.0) * (bb.w + 0.25);
  // low down the outer faces of the gear stand inboard of the body's edge
  if (ih == 0) { z = (f32(iz) - 1.0) * min(bb.w + 0.25, 1.3); }
  var core = false;
  if (iz == 1) {
    if (ia == 0) { st = min(st, O.x - bb.y - 0.1); } else if (ia == ${PS - 1}) { st = max(st, O.x - bb.x + 0.1); }
    else if (ih == 2) { y = max(y, bb.z + 0.2); } else if (ih == 0) { y = 0.35; } else { core = true; }
  }
  let o = vec3f(O.x - st, y, z);
  let b = colI(o.x);
  let Fd = colF(b); let S = envR[b + 3];
  let amb = fieldM(Fd);
  let N = i32(tu.b.z); let k = max(1.0 / sqrt(f32(N)), 0.03); let steps = i32(tu.e.z);
  let grow = pow(64.0 / 0.5, 1.0 / f32(steps - 1));
  var acc: array<vec3f, 6>; var rf: array<vec3f, 6>; var bo: array<vec3f, 6>; var ws: array<f32, 6>;
  for (var i = 0; i < 6; i++) { acc[i] = vec3f(0.0); rf[i] = vec3f(0.0); bo[i] = vec3f(0.0); ws[i] = 0.0; }
  let steamL = amb * 0.9 + frame.sunE.rgb * (0.12 * S.w * tu.c.x);
  for (var i = 0; i < 1024; i++) {
    if (i >= N) { break; }
    let d = fib(i, N);
    // The vehicle's own body is left out: its baked visibility is applied per pixel, once.
    let di = safeInv(d); var own = 0.0;
    if (!core) {
      for (var m = 0; m < ${NB}; m++) {
        if (m >= i32(O.w)) { break; }
        let A = tu.v[v].b[m * 2]; let B = tu.v[v].b[m * 2 + 1];
        if (B.z < 0.5) { continue; }
        own = max(own, coneBox(o, d, di, vec3f(A.x + 0.4, max(A.z, 1.0), -B.x + 0.2), vec3f(A.y - 0.4, A.w - 0.2, B.x - 0.2), 0.15, 8.0).x);
      }
    }
    let w = 1.0 - own;
    if (w < 0.02) { continue; }
    let Lf = farAt(v, d);
    var L = Lf; var Bd = vec3f(0.0);
    if (d.y < 0.6) {
      var t = 0.5; var tp = 0.0;
      for (var j = 0; j < 32; j++) {
        if (j >= steps) { break; }
        let q = o + d * t;
        if (abs(q.z) > ${f(ELAT)}) { break; }
        let hh = envH(q.x, q.z);
        if (q.y < hh) {
          let qp = o + d * tp; let hp = max(qp.y - envH(qp.x, qp.z), 0.0);
          let tt = mix(tp, t, saturate(hp / max(hp + hh - q.y, 1e-3)));
          let qh = o + d * tt;
          let E1 = envAt(qh.x, qh.z, 0); let E0 = envAt(qh.x, qh.z, 1); let E2 = envAt(qh.x, qh.z, 2);
          let m = E0.w * (1.0 - smoothstep(${f(ELAT * 0.6)}, ${f(ELAT)}, length(qh.xz - o.xz)));
          L = mix(Lf, max(E1.rgb - E2.rgb, vec3f(0.0)), m); Bd = E2.rgb * m;
          break;
        }
        tp = t; t *= grow;
      }
    }
    // above the running board, the board and the body hide the bed from below
    if (v < 2 && ih > 0 && d.y < 0.0) {
      var sh = 0.0;
      for (var m = 0; m < ${NB}; m++) {
        if (m >= i32(O.w)) { break; }
        let A = tu.v[v].b[m * 2]; let B = tu.v[v].b[m * 2 + 1];
        if (A.w > o.y - 0.1 || A.z < 1.2) { continue; }
        sh = max(sh, coneBox(o, d, di, vec3f(A.x, A.z, -B.x - 0.1), vec3f(A.y, A.w, B.x + 0.1), 0.2, 8.0).x * B.y);
      }
      Bd *= 1.0 - sh;
    }
    if (tu.h.z > 0.0 && v < 3) { let sa = steamAt(o, d) * tu.h.z; L = mix(L, steamL, sa); Bd *= 1.0 - sa; }
    let H = traceTrain(o, d, k, v, v, 16.0);
    if (H.v >= 0) { let hl = hitL(H, o, d, S.xyz, S.w, amb); L = mix(L, max(hl - gtHitD, vec3f(0.0)), H.cov); Bd = mix(Bd, gtHitD, H.cov); }
    let wp = max(d, vec3f(0.0)) * w; let wn = max(-d, vec3f(0.0)) * w;
    acc[0] += L * wp.x; rf[0] += Lf * wp.x; ws[0] += wp.x; bo[0] += Bd * wp.x; acc[1] += L * wn.x; rf[1] += Lf * wn.x; ws[1] += wn.x; bo[1] += Bd * wn.x;
    acc[2] += L * wp.y; rf[2] += Lf * wp.y; ws[2] += wp.y; bo[2] += Bd * wp.y; acc[3] += L * wn.y; rf[3] += Lf * wn.y; ws[3] += wn.y; bo[3] += Bd * wn.y;
    acc[4] += L * wp.z; rf[4] += Lf * wp.z; ws[4] += wp.z; bo[4] += Bd * wp.z; acc[5] += L * wn.z; rf[5] += Lf * wn.z; ws[5] += wn.z; bo[5] += Bd * wn.z;
  }
  let pw = f32(N) * 0.25 * 0.15;
  var bt = frame.sunE.rgb * vec3f(0.40, 0.35, 0.29) * 0.002;
  for (var i = 0; i < 6; i++) {
    let E = envR[FO + v * FS + FD + i].rgb; let inv = envR[FO + v * FS + FD + 6 + i].rgb;
    // the shared field's irradiance, carried by the ratio the rays found
    let r0 = clamp((acc[i] + E * pw) / max(rf[i] + E * pw, vec3f(1e-5)), vec3f(0.15), vec3f(4.0));
    let r0y = max(lum(r0), 1e-3);
    let ratio = r0y * clamp(r0 / r0y, vec3f(0.5), vec3f(2.0));
    let full = clamp((acc[i] + bo[i] + E * pw) / max(rf[i] + E * pw, vec3f(1e-5)), vec3f(0.15), vec3f(4.0));
    var B = bo[i] / max(ws[i], pw);
    if (v < 2) {
      // Light off the bed is held low, on the gear and undersides, and eases off where a strong pool would flood it.
      B *= select(select(0.3, 0.12, ih == 2), 1.0, ih == 0) * select(0.8, 0.7, i < 2 || i > 3);
      B /= 1.0 + lum(B) * tu.f.z;
    }
    B *= inv;
    bt += B * select(1.0, 0.3, i == 2);
    if (v < 2) { textureStore(tOut, vec3i(i * 64 + v * ${PS} + ia, ih, 1 + iz), vec4f(E * ratio * inv, lum(B))); }
    else { textureStore(tOut, vec3i(i * 64 + v * ${PS} + ia, ih, 1 + iz), vec4f(E * ratio * inv + B, lum(full))); }
  }
  if (v < 2) { let hy = max(lum(bt), 1e-5); textureStore(tOut, vec3i(v * ${PS} + ia, ${PH} + ih, 1 + iz), vec4f(clamp(bt / hy, vec3f(0.2), vec3f(2.5)), 1.0)); }
}
`;
