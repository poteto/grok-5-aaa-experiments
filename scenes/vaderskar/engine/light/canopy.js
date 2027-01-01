import { LO } from './light.js';

const prm = (value, min, max, label) => ({ value, min, max, label });
export const CANOPY_PARAMS = { 'light.canopy': prm(1, 0, 1.5, 'Depth of shared vegetation shade') };

const N = 256,
  NT = 6,
  COLS = 3,
  ROWS = 2;
const NL = 7,
  LAYERS = 1 + NL;
const H0 = 0.15,
  HA = 0.4,
  HB = 0.2;
const NB = 12,
  BA = 0.3,
  BB = 0.11;
const GR = 24;
const F = (x) => (+x).toFixed(5);

const MAP = /* wgsl */ `
fn vk_cvH(k: f32) -> f32 { return ${F(H0)} + ${F(HA)} * k + ${F(HB)} * k * k; }
fn vk_cvK(h: f32) -> f32 { return clamp((sqrt(${F(HA * HA)} + ${F(4 * HB)} * max(h - ${F(H0)}, 0.0)) - ${F(HA)}) * ${F(1 / (2 * HB))}, 0.0, ${F(NL - 1)}); }
`;

export const CANOPY_WGSL = /* wgsl */ `
${MAP}
fn vk_cvDepth() -> f32 { return vk_L.cv[7].x; }
fn vk_cvScatK() -> f32 { return vk_L.cv[7].y; }
struct vk_CV { sun: f32, sky: f32, ms: f32, lean: f32, h: f32 };
fn vk_cvTap(uv: vec2f, l: i32) -> vec4f { return textureSampleLevel(vk_tAux0, sLinear, uv, l, 0.0); }
fn vk_cvAt(p: vec3f) -> vec4f {
  let cnt = i32(vk_L.cv[6].z);
  for (var i = 0; i < cnt; i++) {
    let T = vk_L.cv[i]; let c = (p.xz - T.xy) * T.z;
    if (all(c > vec2f(0.01)) && all(c < vec2f(0.99))) {
      let uv = (clamp(c, vec2f(${F(0.5 / N)}), vec2f(${F(1 - 0.5 / N)})) + vec2f(f32(i % ${COLS}), f32(i / ${COLS}))) * vk_L.cv[6].xy;
      let g = vk_cvTap(uv, 0);
      return vec4f(uv, max(p.y - (T.w + (g.x + g.y) * ${F(GR / 2)}), 0.0), 1.0);
    }
  }
  return vec4f(0.0, 0.0, 20.0, 0.0);
}
fn vk_cvOpen() -> vk_CV { return vk_CV(1.0, 1.0, 0.0, 0.0, 20.0); }
fn vk_cvUnpack(v: vec4f, h: f32) -> vk_CV {
  let d = vk_cvDepth();
  return vk_CV(saturate(1.0 - (1.0 - v.x) * d), saturate(1.0 - (1.0 - v.y) * d), v.z * v.z, (v.w * 2.0 - 1.0) * min(d, 1.0), h);
}
fn vk_cvNear(p: vec3f) -> vk_CV {
  let q = vk_cvAt(p);
  if (q.w == 0.0) { return vk_cvOpen(); }
  return vk_cvUnpack(vk_cvTap(q.xy, 1 + i32(vk_cvK(q.z) + 0.5)), q.z);
}
fn vk_cvFetch(p: vec3f) -> vk_CV {
  let q = vk_cvAt(p);
  if (q.w == 0.0) { return vk_cvOpen(); }
  let f = vk_cvK(q.z); let k = min(i32(f), ${NL - 2});
  return vk_cvUnpack(mix(vk_cvTap(q.xy, 1 + k), vk_cvTap(q.xy, 2 + k), f - f32(k)), q.z);
}
fn vk_cvIn(C: vk_CV, g: vec4f, n: vec3f) -> vec3f {
  let sd = normalize(frame.sunDir.xz + vec2f(1e-4, 0.0));
  let vis = saturate((C.sky + C.lean * 1.6 * dot(n.xz, sd)) * 1.2);
  let k = clamp(1.0 - max(min(g.a * 1.1, 1.0) - vis, 0.0) * 0.900, 0.4, 1.0);
  return g.rgb * k * mix(vec3f(1.0), vec3f(1.08, 1.0, 0.86), 1.0 - k);
}
fn vk_cvLight(C: vk_CV, p: vec3f, n: vec3f) -> vec3f { return vk_cvIn(C, vk_giLeaf(p, n), n); }
fn vk_cvBal(y: f32) -> vec3f { return mix(vec3f(1.0), select(vk_L.cv[9].rgb, vk_L.cv[8].rgb, y > 0.0), y * y); }
fn vk_cvBack(c: vec3f, n: vec3f) -> vec3f { return c * vk_cvBal(-n.y) / max(vk_cvBal(n.y), vec3f(0.2)); }
// Share of indirect light reaching a leaf whose own surroundings leave ao open.
fn vk_cvAmb(ao: f32, w: vec3f) -> vec3f {
  let a = saturate(ao); let om = min(w, vec3f(0.8));
  let hue = clamp(w / max(vkLuma(w), 0.01), vec3f(0.4), vec3f(1.6)) * vec3f(1.1, 1.0, 0.88);
  return a * mix(vec3f(1.0), hue, (1.0 - a) * 0.600) + (1.0 - a) * om * 0.25;
}
fn vk_cvDeep(ao: f32, k: f32) -> f32 {
  let a = saturate(ao); return mix(a, a * (0.4 + a * (1.0 - 0.4 * a)), clamp(k * vk_cvDepth(), 0.0, 1.5));
}
fn vk_cvMS(w: vec3f, ms: f32) -> vec3f {
  let pw = min(w, vec3f(1.0)) * 0.7; return w * pw / (1.0 - pw) * frame.sunColor * (ms * vk_cvScatK());
}
fn vk_cvFlu(C: vk_CV, own: f32) -> f32 { return (0.5 * C.ms + 0.25) * (0.2 + 0.8 * sqrt(saturate(own))); }
fn vk_cvForm(b: f32, k: f32) -> f32 {
  return max(mix(1.0, 0.3 + 1.2 * smoothstep(0.0, 0.85, b), clamp(k * vk_cvDepth(), 0.0, 1.4)), 0.0);
}
fn vk_cvFoot(h: f32, reach: f32) -> f32 {
  return mix(1.0 - 0.500 * min(vk_cvDepth(), 1.2), 1.0, smoothstep(0.0, reach, h));
}

fn vk_cvPhase(v: vec3f) -> f32 {
  let c = -dot(v, frame.sunDir);
  let d = 1.16 - 0.8 * c;
  let hg = 0.84 / (d * sqrt(d));
  let x = hg * smoothstep(-0.45, 0.25, c);
  return x / (1.0 + 0.9 * x) * 1.75 * vk_cvScatK();
}
fn vk_cvInto(v: vec3f) -> f32 { return smoothstep(0.4, 0.95, -dot(v, frame.sunDir)); }
fn vk_cvHeroT(rel: vec3f, v: vec3f, sv: f32, soft: f32, vb: f32) -> f32 {
  let rim = smoothstep(0.3, 0.95, length(rel - v * dot(rel, v)));
  let lit = saturate(max(sv, soft) * 1.3);
  return 2.2 * (0.15 + 0.85 * rim * rim) * (0.2 + 0.8 * lit) * saturate(vb * 1.5);
}
fn vk_cvThru(t: vec3f) -> vec3f {
  return t * mix(vec3f(1.0), clamp(t / max(max(t.r, t.g), 1e-3), vec3f(0.25), vec3f(1.0)), 0.7) * vec3f(1.15, 1.05, 0.7);
}

struct vk_CVT { a: vec4f, b: vec4f };
fn vk_cvTuft(p: vec3f, o: vec3f, rel: vec3f, v: vec3f, sv: f32, osh: f32) -> vk_CVT {
  let C = vk_cvFetch(p);
  let L = frame.sunDir;
  let d = clamp(1.000 * vk_cvDepth(), 0.0, 1.3);
  let rn = normalize(mix(o, rel / max(length(rel), 1e-3), 0.6) + vec3f(0.0, 1e-3, 0.0));
  let fl = smoothstep(0.25, 0.85, mix(C.sun, saturate(dot(rn, L) * 0.9 + 0.45), 0.65));
  let gain = clamp(mix(1.0, mix(0.300, 1.600, fl), d), 0.15, 2.0);
  let low = mix(0.65, 1.1, smoothstep(-0.9, 0.6, rel.y));
  let k = max(mix(1.0, low * mix(0.7, 1.2, fl), d), 0.45) * 1.000;
  let c = vk_cvLight(C, p, o) * k;
  let rv = rel - v * dot(rel, v);
  let rim = smoothstep(0.6, 1.1, length(rv));
  let toward = saturate(0.5 + dot(rv / max(length(rv), 1e-3), L));
  let thin = saturate(0.3 + 0.8 * C.sky) * rim * rim * (0.3 + 0.7 * toward);
  let into = vk_cvInto(v);
  let thru = 7.000 * vk_cvPhase(v) * thin * osh * mix(0.4, 1.0, saturate(max(sv, C.sun) * 1.3)) * (1.0 - 0.4 * into * (1.0 - 0.5 * rim * rim));
  let flu = floor(saturate(vk_cvFlu(C, sv) * mix(0.25, 1.0, osh) / 0.8) * 7.0 + 0.5);
  let tb = floor(sqrt(saturate(thru / 8.0)) * 31.0 + 0.5);
  return vk_CVT(vec4f(c, (flu * 32.0 + tb) / 255.0), vec4f(vk_cvBack(c, o), gain * 0.5));
}
fn vk_cvTuftU(w: f32) -> vec2f {
  let q = floor(w * 255.0 + 0.5); let f = floor(q / 32.0); let t = (q - f * 32.0) / 31.0;
  return vec2f(f / 7.0 * 0.8, t * t * 8.0);
}
fn vk_cvTuftT(t: vec3f, thru: f32, ao: f32) -> vec3f {
  return vk_cvThru(t) * frame.sunColor * (thru * (0.15 + 1.3 * ao * ao));
}
// Whole distant crown. top: field above the crown. mid: field at its centre. x: scale on indirect light. y: scale on the sun.
fn vk_cvStand(top: vk_CV, mid: vk_CV) -> vec2f {
  let d = clamp(1.500 * vk_cvDepth(), 0.0, 1.5);
  let e = smoothstep(0.35, 0.95, 0.3 * (top.sun + mid.sun) + 0.48 * mid.sky);
  return max(mix(vec2f(1.0), vec2f(mix(0.65, 1.15, e), mix(0.6, 1.2, e)), d), vec2f(0.3)) * vec2f(1.050, 0.920);
}
// x: scale on the sun. y: scale on indirect light. z: light through the crown.
fn vk_cvCrown(rel: vec3f, v: vec3f, body: f32, cov: f32, sky: f32) -> vec3f {
  let d = clamp(1.500 * vk_cvDepth(), 0.0, 1.5);
  let r = rel - v * dot(rel, v);
  let L = frame.sunDir; let lv = L - v * dot(L, v);
  let across = dot(r, lv / max(length(lv), 0.2));
  let b = smoothstep(0.15, 0.85, mix(body, smoothstep(-0.7, 0.7, across + 0.25 * rel.y), 0.5));
  let edge = smoothstep(0.45, 1.15, length(r * vec3f(1.0, 0.85, 1.0)));
  let gap = edge * (1.0 - 0.75 * smoothstep(0.0, 0.8, rel.y)) * (1.0 - 0.6 * b);
  let low = smoothstep(-1.0, 0.5, rel.y);
  let dir = mix(1.0, mix(0.45, 1.700, b) * (1.0 - 0.6 * gap * 1.300), d);
  let ind = mix(1.0, mix(0.65, 1.25, b) * mix(0.6, 1.1, low) * (1.0 - 0.5 * gap * 1.300), d);
  let thin = saturate(edge * edge + (1.0 - cov) * 0.8) * saturate(0.3 + sky);
  return vec3f(max(dir, 0.3), max(ind, 0.35), 3.000 * vk_cvPhase(v) * thin * (0.4 + 0.6 * b) * (1.0 - 0.35 * vk_cvInto(v)));
}

struct vk_CVS { a: vec4f, b: vec4f };
fn vk_cvP2(x: f32, y: f32) -> f32 { return floor(saturate(x) * 1023.0 + 0.5) * 4.0 + clamp(y, 0.0, 3.9); }
fn vk_cvU2(f: f32) -> vec2f { let x = floor(f * 0.25); return vec2f(x / 1023.0, f - x * 4.0); }
fn vk_cvSite(p: vec3f, q: vec3f) -> vk_CVS {
  let C = vk_cvFetch(p); let Q = vk_cvFetch(q);
  let g0 = vk_giLeaf(q, vec3f(1, 0, 0)); let g1 = vk_giLeaf(q, vec3f(-1, 0, 0));
  let g2 = vk_giLeaf(q, vec3f(0, 0, 1)); let g3 = vk_giLeaf(q, vec3f(0, 0, -1));
  let up = vk_giLeaf(q, vec3f(0, 1, 0)).rgb;
  let m = (g0 + g1 + g2 + g3) * 0.25; let l = max(vkLuma(m.rgb), 1e-4);
  let lean = clamp(vec2f(vkLuma(g0.rgb - g1.rgb), vkLuma(g2.rgb - g3.rgb)) * (0.5 / l), vec2f(-0.7), vec2f(0.7));
  let near = saturate((0.97 - m.a) * 5.0) * smoothstep(0.1, 0.5, length(lean));
  var c = vk_cvIn(Q, m, vec3f(0.0));
  let wk = 0.200 * near * min(vk_cvScatK(), 1.0);
  c = max(mix(vec3f(vkLuma(c)), c, 1.0 + wk), vec3f(0.0)) * (1.0 + wk);
  let dd = vk_L.gi[2].rgb - m.rgb / l;
  let own = 1.0 - smoothstep(0.0, 0.35, saturate(dot(up / max(vkLuma(up), 1e-4) - m.rgb / l, dd) / max(dot(dd, dd), 0.01)));
  let ms = (0.3 + 0.5 * C.ms) * mix(0.3, 1.0, Q.sun);
  return vk_CVS(vec4f(c, ms), vec4f(lean, vk_cvP2(own, clamp(mix(vkLuma(vk_L.cv[8].rgb), vkLuma(up) / l, 0.6), 0.4, 3.0)), 1.0));
}
fn vk_cvDir(S: vk_CVS, n: vec3f, z: vec2f) -> vec3f {
  let u = vk_L.cv[8].rgb;
  let hue = mix(u / max(vkLuma(u), 0.05), vec3f(1.0), z.x);
  let bal = select(mix(vec3f(1.0), vk_L.cv[9].rgb, n.y * n.y), mix(vec3f(1.0), hue * z.y, n.y * n.y), n.y > 0.0);
  return S.a.rgb * bal * (1.0 + dot(n.xz, S.b.xy));
}

struct vk_CVV { L: vec4f, M: vec4f };
var<private> vk_cvX: f32;
fn vk_cvPack(S: vk_CVS, n: vec3f, k: f32, beam: f32, ms: f32, thru: f32) -> vk_CVV {
  let z = vk_cvU2(S.b.z);
  vk_cvX = thru * 0.95;
  return vk_CVV(vec4f(vk_cvDir(S, n, z) * k, beam), vec4f(vk_cvDir(S, -n, z) * (k * 0.8), S.a.w * ms * 0.060 * vk_cvScatK()));
}
fn vk_cvShrub(S: vk_CVS, n: vec3f, b0: f32, h: f32) -> vk_CVV {
  let f = vk_cvFoot(h, 0.7);
  let b = mix(saturate(0.4 + 0.6 * dot(n, frame.sunDir)), b0, S.b.w);
  let e = smoothstep(0.2, 0.7, b);
  let fk = clamp(1.150 * vk_cvDepth(), 0.0, 1.4);
  let k = f * 1.050 * max(mix(1.0, 0.72 + 0.55 * e, fk), 0.5);
  let beam = max(mix(1.0, 0.35 + 1.150 * e, fk), 0.0) * mix(1.0, f, 0.7);
  return vk_cvPack(S, n, k, beam, (0.4 + 0.6 * e) * 2.500, 5.000 * (0.25 + 0.75 * smoothstep(0.1, 0.7, b)) * f);
}
fn vk_cvHerb(S: vk_CVS, n: vec3f, t: f32) -> vk_CVV {
  let f = mix(1.0 - 0.500 * min(vk_cvDepth(), 1.2), 1.0, smoothstep(0.0, 0.7, t));
  return vk_cvPack(S, n, 1.150 * f, 1.100 * mix(1.0, f, 0.8) * mix(0.9, 1.15, smoothstep(0.3, 1.0, t)), 1.0, 5.500 * f);
}
fn vk_cvLeaf(s: Surface) -> Lit {
  let v = viewDir(s.pos); let l = frame.sunDir;
  var n = normalize(s.normal);
  let nv0 = dot(n, v); n = normalize(n + v * max(0.02 - nv0, 0.0));
  let nv = max(dot(n, v), 1e-3); let nl = dot(n, l);
  let mass = s.veg > 1.5;
  let ao = vk_cvDeep(s.ao, select(0.900, 0.700, mass));
  var o: Lit;
  let gn = select(s.geoNormal, -s.geoNormal, dot(s.geoNormal, l) < 0.0);
  o.shadow = vk_shadow(s.pos + l * s.shadowOffset, gn, select(1, 8, frame.viewKind == VIEW_MAIN)) * s.sunOcclusion;
  let r0 = s.roughness;
  let back = saturate((0.3 - nl) / 1.3);
  if (o.shadow > 0.0) {
    let w = saturate((nl + s.wrap) / (1.0 + s.wrap)) / (1.0 + s.wrap * 0.5);
    let inner = max(mix(1.0, 0.55 + 0.75 * ao, select(0.800, 0.700, mass) * min(vk_cvDepth(), 1.5)), 0.0);
    var d = s.albedo * (w * (0.95 + 0.2 * (r0 - 0.4)));
    if (nl > 0.0) {
      let a0 = r0 * r0; let a2 = saturate(a0 * a0 + min(0.5 * vk_aaVar, 0.18) + s.normalVariance * 2.0);
      let h = normalize(v + l); let nh = max(dot(n, h), 0.0); let vh = max(dot(v, h), 0.0);
      let q = nh * nh * (a2 - 1.0) + 1.0;
      let V = 0.5 / mix(2.0 * nl * nv, nl + nv, a0);
      d += vec3f(min(a2 / (q * q) * V * nl, 100.0) * (s.specular + (0.8 - s.specular) * vk_p5(1.0 - vh)));
    }
    d *= 0.8 + 0.2 * vk_microShadow(nl, mix(1.0, saturate(ao * 1.25 + 0.12), 0.75));
    let fv = saturate(dot(v, -l)); let f2 = fv * fv;
    d += s.transmission * ((back * 0.8 + f2 * f2 * f2 * 1.2 * (0.3 + back)) * vk_L.brdf[3].x);
    d += (s.albedo + 0.04) * (s.sheen * 0.2 * w);
    o.direct = d * frame.sunColor * (o.shadow * inner * s.vegL.w);
  }
  let thin = ao * ao * (0.25 + 0.75 * back) * (0.4 + 1.6 * (1.0 - nv) * (1.0 - nv) * 1.5);
  let th = vk_cvX * vk_cvPhase(v) * thin * mix(s.sunOcclusion, 1.0, 0.5) * vk_L.brdf[3].x;
  if (th > 0.02) {
    var arrive = o.shadow;
    if (arrive < 0.9) { arrive = max(arrive, vk_shadow(s.pos + l * select(0.35, 1.2, mass), gn, 1)); }
    o.direct += vk_cvThru(s.transmission) * frame.sunColor * (th * arrive);
  }
  let w3 = s.albedo + s.transmission;
  let amb = s.vegL.rgb;
  let fss = s.specular * 0.8 + 0.02 * (1.0 - 0.6 * r0);
  let q5 = (1.0 - nv) * (1.0 - nv);
  o.indirect = ((s.albedo * (1.0 - fss + s.sheen * q5 * q5)) * amb + s.transmission * s.vegM.rgb) * vk_cvAmb(ao, w3) + fss * amb * ao;
  let wm = min(w3, vec3f(0.6));
  o.indirect += wm * wm * frame.sunColor * (s.vegM.w * (0.4 + 0.45 * s.sunOcclusion));
  o.color = o.direct + o.indirect;
  return o;
}

fn vk_cvGrass(p: vec3f, n: vec3f) -> vec3f {
  let C = vk_cvFetch(p);
  return vk_cvLight(C, p, n) * 0.950 + frame.sunColor * vec3f(0.16, 0.15, 0.07) * (C.ms * 0.1 * vk_cvScatK());
}
`;

const HEAD = /* wgsl */ `
struct BU { g: vec4f, a: vec4f, sun: vec4f };
@in uniform B: BU;
@in ro G: array<f32>;
const N = ${N}; const NB = ${NB};
fn bH(k: f32) -> f32 { return 0.1 + ${F(BA)} * k + ${F(BB)} * k * k; }
fn bK(h: f32) -> f32 { return (sqrt(${F(BA * BA)} + ${F(4 * BB)} * max(h - 0.1, 0.0)) - ${F(BA)}) * ${F(1 / (2 * BB))}; }
`;
const TRACE =
  HEAD +
  /* wgsl */ `
@in ro D: array<f32>;
@in rw O: array<vec4f>;
fn dens(q: vec3f) -> f32 {
  let c = vec2i(floor(q.xz));
  if (any(c < vec2i(0)) || any(c >= vec2i(N))) { return -1.0; }
  let ci = c.y * N + c.x; let k = i32(bK(q.y - G[ci]) + 0.5);
  if (k >= NB) { return -1.0; }
  return D[k * N * N + ci];
}
fn march(q: vec3f, d: vec3f, n: i32, st0: f32, grow: f32) -> f32 {
  let s = vec3f(d.x / B.g.z, d.y, d.z / B.g.z); var t = st0 * 0.5; var st = st0; var tau = 0.0;
  for (var i = 0; i < n; i++) {
    let v = dens(q + s * (t + st * 0.5));
    if (v < 0.0) { break; }
    tau += v * st; if (tau > 6.0) { break; }
    t += st; st *= grow;
  }
  return tau;
}
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy); let k = i32(id.z); let ci = c.y * N + c.x; let o = k * N * N + ci;
  let q = vec3f(f32(c.x) + 0.5, G[ci] + bH(f32(k)), f32(c.y) + 0.5);
  let L = B.sun.xyz; let tx = normalize(cross(L, vec3f(0, 1, 0))); let ty = cross(tx, L);
  let st0 = clamp(B.g.z * 0.6, 0.15, 1.6);
  var T = 0.0;
  for (var i = 0; i < 3; i++) {
    let a = f32(i) * 2.0944 + 0.4;
    let tau = march(q, normalize(L + (tx * cos(a) + ty * sin(a)) * 0.05), 32, st0 * 0.8, 1.1);
    T += 0.9 * exp(-tau) + 0.1 * exp(-tau * 0.35);
  }
  let sd = normalize(L.xz + vec2f(1e-4, 0.0));
  var sum = 0.0; var ws = 0.0; var gs = 0.0; var gw = 0.0;
  for (var i = 0; i < 12; i++) {
    let y = 0.12 + 0.88 * (f32(i) + 0.5) / 12.0; let r = sqrt(1.0 - y * y); let a = f32(i) * 2.39996;
    let d = vec3f(cos(a) * r, y, sin(a) * r);
    let w = 0.3 + y; let v = exp(-march(q, d, 12, st0, 1.3) * 0.9);
    sum += v * w; ws += w; let e = dot(d.xz, sd); gs += e * v; gw += e * e;
  }
  O[o] = vec4f(T / 3.0, sum / ws, D[o], gs / gw);
}`;
const GATHER =
  HEAD +
  MAP +
  /* wgsl */ `
@in ro O: array<vec4f>;
@out texA dst: rgba8unorm;
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy); let ci = c.y * N + c.x; let at = c + vec2i(B.a.xy);
  let h0 = vk_cvH(f32(id.z));
  let fk = min(bK(h0), f32(NB) - 1.001); let k0 = i32(fk);
  let A = mix(O[k0 * N * N + ci], O[(k0 + 1) * N * N + ci], fk - f32(k0));
  let q = vec3f(f32(c.x) + 0.5, G[ci] + h0, f32(c.y) + 0.5);
  let st0 = clamp(B.g.z * 0.7, 0.2, 1.8);
  var sc = 0.0;
  for (var i = 0; i < 12; i++) {
    let y = 1.0 - 2.0 * (f32(i) + 0.5) / 12.0; let r = sqrt(max(1.0 - y * y, 0.0)); let a = f32(i) * 2.39996 + 1.0;
    let s = vec3f(cos(a) * r / B.g.z, y, sin(a) * r / B.g.z);
    var d = 0.0; var st = st0; var T = 1.0;
    for (var j = 0; j < 8; j++) {
      let p = q + s * (d + st * 0.5); let cc = vec2i(floor(p.xz));
      if (any(cc < vec2i(0)) || any(cc >= vec2i(N))) { break; }
      let cj = cc.y * N + cc.x; let h = p.y - G[cj];
      if (h < 0.0) { break; }
      let kk = i32(bK(h) + 0.5); if (kk >= NB) { break; }
      let V = O[kk * N * N + cj];
      let al = 1.0 - exp(-V.z * st);
      sc += T * al * V.x; T *= 1.0 - al;
      if (T < 0.03) { break; }
      d += st; st *= 1.35;
    }
  }
  textureStore(dst, at, 1 + i32(id.z), vec4f(A.x, A.y, sqrt(saturate(sc / 8.0)), saturate(A.w * 0.5 + 0.5)));
  if (id.z == 0u) {
    let g = saturate((G[ci] - B.g.w) / ${F(GR)}) * 2.0;
    textureStore(dst, at, 0, vec4f(saturate(g), saturate(g - 1.0), 0.0, 1.0));
  }
}`;

const BALANCE = /* wgsl */ `
@group(1) @binding(0) var<storage, read> P: array<vec4f>;
@group(1) @binding(1) var<storage, read_write> O: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= arrayLength(&P)) { return; }
  let p = P[i].xyz; var s = vec3f(0.0); var u = vec3f(0.0); var d = vec3f(0.0);
  for (var k = 0; k < 6; k++) {
    var n = vec3f(0.0, select(-1.0, 1.0, k == 4), 0.0);
    if (k < 4) { let a = f32(k) * 1.5707963; n = vec3f(round(cos(a)), 0.0, round(sin(a))); }
    let g = vk_giLeaf(p, n).rgb;
    if (k < 4) { s += g * 0.25; } else if (k == 4) { u = g; } else { d = g; }
  }
  O[i * 3u] = vec4f(s, 1.0); O[i * 3u + 1u] = vec4f(u, 1.0); O[i * 3u + 2u] = vec4f(d, 1.0);
}`;

const SITES = /* wgsl */ `
@group(1) @binding(0) var<storage, read> P: array<vec4f>;
@group(1) @binding(1) var<storage, read_write> O: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; let n = arrayLength(&P) / 2u; if (i >= n) { return; }
  let S = vk_cvSite(P[i * 2u].xyz, P[i * 2u + 1u].xyz);
  let w = u32(P[i * 2u + 1u].w); let o = (n + i) * w;
  O[o] = S.a; O[o + 1u] = vec4f(S.b.xyz, P[i * 2u].w);
}`;

const SPECIES = [
  [/spruce|fir/i, 4.2, 1],
  [/pine/i, 3.2, 0],
  [/birch|aspen/i, 2.6, 0],
  [/juniper/i, 3.6, 0.5],
  [/./, 3.4, 0],
];
const bK = (h) => (Math.sqrt(BA * BA + 4 * BB * Math.max(h - 0.1, 0)) - BA) / (2 * BB);
const bH = (k) => 0.1 + BA * k + BB * k * k;
const thick = (k) => BA + 2 * BB * k;

function gatherPlants(E) {
  const T = E.terrain,
    bodies = [],
    clouds = [];
  for (const c of E.shared?.['trees.crowns'] || []) {
    if (!c || !Number.isFinite(c.x) || !(c.h > 0.4) || !(c.r > 0.05)) continue;
    const sp = SPECIES.find((s) => s[0].test(String(c.species || 'x')));
    const b = Math.min(Math.max(c.base ?? c.h * 0.3, 0), c.h - 0.5),
      hh = Math.max(0.4, (c.h - b) / 2);
    bodies.push({
      x: c.x,
      y: (c.y ?? T.height(c.x, c.z)) + b + hh,
      z: c.z,
      r: c.r * 1.05,
      hh,
      depth: sp[1],
      cone: sp[2],
    });
  }
  for (const c of E.shared?.['canopy.bodies'] || []) bodies.push(c);
  for (const c of E.shared?.['canopy.clouds'] || []) clouds.push(c);
  for (const grp of E.occluders || []) {
    if (!/grass|set-(shrubs|herbs|trees)/.test(grp.owner || '') || clouds.some((c) => c.owner === grp.owner)) continue;
    for (const o of grp.list || []) {
      if (!Number.isFinite(o.x) || !(o.h > 0.2) || !(o.r > 0.1)) continue;
      const y = Number.isFinite(o.y) ? o.y : T.height(o.x, o.z);
      bodies.push({
        x: o.x,
        y: y + o.h * 0.45,
        z: o.z,
        r: o.r,
        hh: o.h * 0.58,
        depth: 3.0 * ((o.density ?? 0.6) / 0.6),
        cone: o.h > o.r * 2.2 ? 0.6 : 0.2,
      });
    }
  }
  const pts = [];
  for (const g of E.shared?.['set-herbs']?.groups || [])
    for (const P of g.B?.plants || []) {
      if (!P?.p || !(P.H > 0.25)) continue;
      const area = P.H * Math.min(0.45, 0.15 + P.H * 0.35) * 1.6;
      for (let s = 0; s < 3; s++) pts.push(P.p[0], P.p[1] + P.H * (0.25 + 0.3 * s), P.p[2], area / 3);
    }
  if (pts.length) clouds.push({ owner: 'set-herbs', pts: Float32Array.from(pts) });
  return { bodies, clouds };
}

function makeTiles(E, plants) {
  const T = E.terrain,
    tile = (cx, cz, size) => ({ x0: cx - size / 2, z0: cz - size / 2, size, cell: size / N });
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (const b of plants.bodies) {
    x0 = Math.min(x0, b.x);
    x1 = Math.max(x1, b.x);
    z0 = Math.min(z0, b.z);
    z1 = Math.max(z1, b.z);
  }
  if (x1 < x0) {
    x0 = T.bounds.minX;
    z0 = T.bounds.minZ;
    x1 = T.bounds.maxX;
    z1 = T.bounds.maxZ;
  }
  const tiles = [],
    near = [];
  let high = null;
  for (const s of E.layout?.shots || []) {
    const c = s.mid;
    if (!c?.position || !c.target) continue;
    const p = c.position,
      g = T.height(p[0], p[2]),
      dx = c.target[0] - p[0],
      dz = c.target[2] - p[2],
      l = Math.hypot(dx, dz) || 1;
    if (p[1] - Math.max(g, 0) > 20) {
      high ||= [p[0] + (dx / l) * 260, p[2] + (dz / l) * 260];
      continue;
    }
    if (g < -3 || p[1] < g - 0.5 || /interior/.test(s.name || '') || near.length >= NT - 2) continue;
    const cx = p[0] + (dx / l) * 22,
      cz = p[2] + (dz / l) * 22;
    if (near.some((t) => Math.hypot(t[0] - cx, t[1] - cz) < 30)) continue;
    near.push([cx, cz]);
    tiles.push(tile(cx, cz, N * 0.3));
  }
  const mx = (x0 + x1) / 2,
    mz = (z0 + z1) / 2;
  const m =
    high ||
    (near.length
      ? [near.reduce((a, t) => a + t[0], 0) / near.length, near.reduce((a, t) => a + t[1], 0) / near.length]
      : [mx, mz]);
  tiles.push(tile(m[0], m[1], N * 1.4));
  tiles.push(tile(mx, mz, Math.max(x1 - x0, z1 - z0) + 80));
  tiles.forEach((t, i) => {
    t.ax = (i % COLS) * N;
    t.ay = Math.floor(i / COLS) * N;
  });
  return tiles;
}

function fill(E, V, plants) {
  const T = E.terrain,
    { cell, x0, z0 } = V,
    n = N * N,
    D = new Float32Array(n * NB),
    G = new Float32Array(n);
  const st = 4,
    M = N / st + 1,
    Gc = new Float32Array(M * M);
  let lo = 1e9;
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      const h = Math.max(0, T.height(x0 + (i * st + 0.5) * cell, z0 + (j * st + 0.5) * cell));
      Gc[j * M + i] = h;
      if (h < lo) lo = h;
    }
  V.y0 = lo;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const a = (j >> 2) * M + (i >> 2),
        u = (i & 3) / st,
        v = (j & 3) / st;
      G[j * N + i] = Math.min(
        lo + GR,
        (Gc[a] * (1 - u) + Gc[a + 1] * u) * (1 - v) + (Gc[a + M] * (1 - u) + Gc[a + M + 1] * u) * v,
      );
    }
  for (const b of plants.bodies) {
    const R = Math.max(b.r, cell * 0.75),
      hh = Math.max(b.hh, 0.3);
    const i0 = Math.max(0, Math.floor((b.x - R - x0) / cell)),
      i1 = Math.min(N - 1, Math.floor((b.x + R - x0) / cell));
    const j0 = Math.max(0, Math.floor((b.z - R - z0) / cell)),
      j1 = Math.min(N - 1, Math.floor((b.z + R - z0) / cell));
    if (i0 > i1 || j0 > j1) continue;
    const sig = Math.min(6, b.depth / Math.max(0.5, 1.6 * Math.sqrt(b.r * hh))) * ((b.r * b.r) / (R * R));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const dx = (x0 + (i + 0.5) * cell - b.x) / R,
          dz = (z0 + (j + 0.5) * cell - b.z) / R,
          q2 = dx * dx + dz * dz;
        if (q2 >= 1) continue;
        const ci = j * N + i,
          g = G[ci];
        const k0 = Math.max(0, Math.floor(bK(b.y - hh - g))),
          k1 = Math.min(NB - 1, Math.ceil(bK(b.y + hh - g)));
        for (let k = k0; k <= k1; k++) {
          let acc = 0;
          const yc = g + bH(k),
            th = thick(k);
          for (let s = -1; s <= 1; s++) {
            const v = (yc + (s / 3) * th - b.y) / hh;
            if (v <= -1 || v >= 1) continue;
            const rad = 1 - 0.85 * (v * 0.5 + 0.5);
            const e = (q2 + v * v * (v > 0 ? 1 : 1.3)) * (1 - b.cone) + (q2 / (rad * rad)) * b.cone;
            if (e < 1) acc += Math.min(1, (1 - e) * 2.2);
          }
          if (acc <= 0) continue;
          const val = (sig * acc) / 3,
            o = k * n + ci,
            d = D[o];
          D[o] = Math.min(8, Math.max(d, val) + 0.5 * Math.min(d, val));
        }
      }
  }
  if (cell < 1)
    for (const c of plants.clouds) {
      const P = c.pts;
      for (let p = 0; p < P.length; p += 4) {
        const fx = (P[p] - x0) / cell - 0.5,
          fz = (P[p + 2] - z0) / cell - 0.5,
          i = Math.floor(fx),
          j = Math.floor(fz);
        if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) continue;
        const u = fx - i,
          v = fz - j,
          ci = j * N + i;
        const fk = Math.min(NB - 1.001, bK(P[p + 1] - G[ci])),
          k = Math.floor(fk),
          t = fk - k,
          a = (P[p + 3] * 0.3) / (cell * cell * thick(fk));
        for (let q = 0; q < 4; q++) {
          const w = (q & 1 ? u : 1 - u) * (q & 2 ? v : 1 - v) * a,
            cc = ci + (q & 1) + (q >> 1) * N;
          D[k * n + cc] = Math.min(8, D[k * n + cc] + w * (1 - t));
          D[(k + 1) * n + cc] = Math.min(8, D[(k + 1) * n + cc] + w * t);
        }
      }
    }
  return { D, G };
}

function splitPipelines(E) {
  const build = E.pipeline;
  if (typeof build !== 'function') return;
  const BOTH = 'if (s.veg > 0.0) { return vk_cvLeaf(s); }\n  return vk_light0(s);';
  const cache = new Map();
  let inner = null;
  const pick = (base, key) => {
    if (!/^cv[012]\|/.test(key)) return inner ? inner(base, key) : base;
    const [mode, rest] = key.split('|');
    if (!cache.has(key)) {
      const src = rest && inner ? inner(base, rest) : base;
      cache.set(
        key,
        src.replace(
          BOTH,
          mode === 'cv0' ? 'return vk_light0(s);' : `var q = s; q.veg = ${mode[2]}.0; return vk_cvLeaf(q);`,
        ),
      );
    }
    return cache.get(key);
  };
  pick.cv = true;
  E.pipeline = (o, extra) => {
    if (
      !o ||
      typeof o.code !== 'string' ||
      o.shim ||
      o.shadowOnly ||
      !/(?<![\w.])(shade|lightSurface|shadeColor|vk_shadeAA|vk_lightAA|vk_colorAA)\s*\(/.test(o.code)
    )
      return build(o, extra);
    if (!E.dspeedLean?.cv) {
      inner = E.dspeedLean || null;
      E.dspeedLean = pick;
      cache.clear();
    }
    const leaf = /\.veg\s*=\s*([12])\.0\s*;/.exec(o.code);
    return build({ ...o, dspeedLean: 'cv' + (leaf ? leaf[1] : '0') + '|' + (o.dspeedLean || '') }, extra);
  };
}

export async function installCanopy(E) {
  const { g, device } = E;
  splitPipelines(E);
  const st = (E.canopy = { tiles: null, tex: null, stats: {}, up: [1, 1, 1], down: [1, 1, 1] });
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
    ],
  });
  const kern = Promise.all([
    g.compute('canopy/trace', TRACE),
    g.compute('canopy/gather', GATHER),
    E.compute({ label: 'canopy/balance', code: BALANCE, layouts: [bgl] }),
    E.compute({ label: 'canopy/sites', code: SITES, layouts: [bgl] }),
  ]);
  kern.catch(() => {});
  const val = (P, k) => +(P?.['light.' + k] ?? CANOPY_PARAMS['light.' + k].value);
  const drop = (b) => {
    g.bytes -= b.size;
    b.destroy();
  };
  const free = () => {
    if (st.tex) {
      delete E.light.textures.vk_tAux0;
      E.rebind();
      st.tex.destroy();
    }
    st.tex = null;
    st.tiles = null;
    st.relight = null;
  };
  const bake = async () => {
    try {
      const t0 = performance.now();
      const [kt, kg, kb, ks] = await kern;
      const plants = gatherPlants(E),
        tiles = makeTiles(E, plants);
      const tex = g.tex(N * COLS, N * ROWS, 'rgba8unorm', { layers: LAYERS, label: 'canopy' });
      const db = g.sbo(N * N * NB * 4),
        gb = g.sbo(N * N * 4),
        ob = g.sbo(N * N * NB * 16),
        tmp = [db, gb, ob];
      let fillMs = 0;
      for (const V of tiles) {
        const t1 = performance.now();
        const { D, G } = fill(E, V, plants);
        fillMs += performance.now() - t1;
        device.queue.writeBuffer(db, 0, D);
        device.queue.writeBuffer(gb, 0, G);
        const ub = g.buf(
          48,
          GPUBufferUsage.UNIFORM,
          new Float32Array([V.x0, V.z0, V.cell, V.y0, V.ax, V.ay, 0, 0, E.sun[0], E.sun[1], E.sun[2], 0]),
        );
        tmp.push(ub);
        g.dispatch(kt, { B: ub, D: db, G: gb, O: ob }, N / 8, N / 8, NB);
        g.dispatch(kg, { B: ub, G: gb, O: ob, dst: tex }, N / 8, N / 8, NL);
      }
      tmp.forEach(drop);
      E.light.update(E.host.params?.values || {}, E.shadows, 0);
      const M = 256,
        pts = new Float32Array(M * 4),
        src = plants.bodies.length ? plants.bodies : [{ x: 0, y: 2, z: 0 }];
      for (let i = 0; i < M; i++) {
        const b = src[Math.floor((i * src.length) / M)];
        pts.set([b.x, b.y, b.z, 0], i * 4);
      }
      const solve = async (pipe, inp, count, bytes) => {
        const pb = g.sbo(inp.byteLength, inp),
          rb = g.sbo(bytes);
        const grp = device.createBindGroup({
          layout: bgl,
          entries: [
            { binding: 0, resource: { buffer: pb } },
            { binding: 1, resource: { buffer: rb } },
          ],
        });
        g.run((e) => {
          const c = e.beginComputePass();
          c.setPipeline(pipe);
          c.setBindGroup(0, E.bindGroup('main', 'lit'));
          c.setBindGroup(1, grp);
          c.dispatchWorkgroups(Math.ceil(count / 64));
          c.end();
        });
        const out = Float32Array.from(await g.read(rb, bytes));
        drop(pb);
        drop(rb);
        return out;
      };
      const r = await solve(kb, pts, M, M * 48);
      const acc = [0, 1, 2].map((j) =>
        [0, 1, 2].map((ch) => {
          let s = 0;
          for (let i = 0; i < M; i++) s += r[i * 12 + j * 4 + ch];
          return s;
        }),
      );
      const ratio = (a) => a.map((v, ch) => Math.min(4, Math.max(0.25, v / Math.max(acc[0][ch], 1e-4))));
      st.up = ratio(acc[1]);
      st.down = ratio(acc[2]);
      const old = st.tex;
      st.tex = tex;
      st.tiles = tiles;
      st.sun = Array.from(E.sun);
      E.light.textures.vk_tAux0 = tex.view;
      E.rebind();
      old?.destroy();
      const sites = E.shared?.['canopy.sites'];
      if (sites?.pts?.length) {
        st.siteSun ||= Array.from(E.sun);
        const same = Math.max(
          0,
          Math.min(1, (st.siteSun[0] * E.sun[0] + st.siteSun[1] * E.sun[1] + st.siteSun[2] * E.sun[2] - 0.9) * 12),
        );
        const k = sites.pts.length / 8,
          inp = Float32Array.from(sites.pts);
        for (let i = 0; i < k; i++) {
          inp[i * 8 + 3] = same;
          inp[i * 8 + 7] = sites.stride / 4;
        }
        if (st.siteBuf) drop(st.siteBuf);
        st.siteBuf = g.sbo(inp.byteLength, inp);
        const grp = device.createBindGroup({
          layout: bgl,
          entries: [
            { binding: 0, resource: { buffer: st.siteBuf } },
            { binding: 1, resource: { buffer: sites.buf } },
          ],
        });
        st.relight = (enc) => {
          const c = enc.beginComputePass();
          c.setPipeline(ks);
          c.setBindGroup(0, E.bindGroup('main', 'lit'));
          c.setBindGroup(1, grp);
          c.dispatchWorkgroups(Math.ceil(k / 64));
          c.end();
        };
        E.light.update(E.host.params?.values || {}, E.shadows, 0);
        g.run(st.relight);
      }
      st.stats = {
        ms: Math.round(performance.now() - t0),
        fillMs: Math.round(fillMs),
        mb: +((N * COLS * N * ROWS * LAYERS * 4) / 1e6).toFixed(1),
        bodies: plants.bodies.length,
        clouds: plants.clouds.length,
        tiles: tiles.map((t) => [t.x0, t.z0, t.size].map(Math.round)),
        up: st.up,
        down: st.down,
      };
    } catch (e) {
      free();
      st.stats = { error: String(e?.stack || e) };
      E.host.warn?.('canopy bake failed: ' + (e?.message || e));
    }
  };
  bake.label = 'canopy.bake';
  E.lateInit.push(bake);
  st.rebake = bake;
  E.light.onUpdate((U, P) => {
    const o = LO.cv,
      on = val(P, 'canopy');
    U.fill(0, o, o + 64);
    if (st.tiles) {
      st.tiles.forEach((V, i) => U.set([V.x0, V.z0, 1 / V.size, V.y0], o + i * 4));
      U.set([1 / COLS, 1 / ROWS, st.tiles.length, 0], o + 24);
    }
    U.set([on, Math.min(on, 1), 0, 0], o + 28);
    U.set([...st.up, 0, ...st.down, 0], o + 32);
  });
  let tick = 0;
  E.modules.push({
    name: 'host.canopy',
    beforeOpaque(f) {
      if (st.relight && !f.bake && tick++ % 30 === 0) st.relight(f.encoder);
    },
    async setSun() {
      if (st.tiles && st.sun[0] * E.sun[0] + st.sun[1] * E.sun[1] + st.sun[2] * E.sun[2] < 0.9999) await bake();
    },
    dispose() {
      st.tex?.destroy();
      st.tex = null;
      st.relight = null;
      if (st.siteBuf) drop(st.siteBuf);
      st.siteBuf = null;
    },
  });
}
