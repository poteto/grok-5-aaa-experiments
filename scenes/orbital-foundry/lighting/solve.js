//
//
//
import { LT_MATH, LT_TRACE, LT_UNIF, LT_ENV, LT_LIGHTFN } from './wgsl.js';
export const NS = 5;
export const SOLVE =
  LT_MATH +
  LT_UNIF +
  LT_TRACE(0, 0) +
  LT_ENV(0, 8) +
  LT_LIGHTFN +
  /* wgsl */ `
@group(0) @binding(2) var<uniform> ltU: LtU;
@group(0) @binding(3) var<storage, read> ent: array<vec4f>;
@group(0) @binding(4) var<storage, read> src: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> dst: array<vec4f>;
@group(0) @binding(6) var<storage, read> tab: array<u32>;
@group(0) @binding(7) var<storage, read> aux: array<vec4f>; //                                                        
//                                                                                                                                     
@group(0) @binding(10) var<storage, read_write> memo: array<u32>;
const NS = 5u;
const MISS = 0xffffffffu;
fn find(l: u32, c: vec3i) -> u32 {
  if (any(c < vec3i(0)) || any(c >= vec3i(ltU.lv[l].dim.xyz))) { return MISS; }
  let key = ((l << 27u) | (u32(c.x) << 18u) | (u32(c.y) << 9u) | u32(c.z)) + 1u;
  var h = ltPcg(key) & ltU.cnt.y;
  for (var i = 0; i < 24; i++) { let k = tab[h * 2u]; if (k == key) { return tab[h * 2u + 1u]; } if (k == 0u) { break; } h = (h + 1u) & ltU.cnt.y; }
  return MISS;
}
fn binOf(n: vec3f) -> u32 { let a = abs(n); if (a.x >= a.y && a.x >= a.z) { return select(0u, 1u, n.x < 0.0); } if (a.y >= a.z) { return select(2u, 3u, n.y < 0.0); } return select(4u, 5u, n.z < 0.0); }
fn entryAt(p: vec3f, n: vec3f) -> u32 {
  let base = (ltU.cnt.y + 1u) * 2u;
  for (var l = 0u; l < ltU.cnt.x; l++) {
    let L = ltU.lv[l]; let ci = find(l, vec3i(floor((p + n * L.mn.w * 0.08 - L.mn.xyz) / L.mn.w)));
    if (ci != MISS) { let e = tab[base + ci * 6u + binOf(n)]; if (e != MISS && src[e * NS].w > 0.0) { return e; } }
  }
  return MISS;
}
fn lamp(i: u32) -> LtLight { return LtLight(aux[i * 4u], aux[i * 4u + 1u], aux[i * 4u + 2u], aux[i * 4u + 3u]); }
fn jitIn(L: LtLight, s: LtLs, p: vec3f) -> f32 {
  //                                            
  var tgt = p + s.l * s.dist; let seg = L.b.xyz - L.a.xyz; let sl = length(seg);
  if (sl > 1e-3) { tgt = L.a.xyz + seg * ltRnd(); }
  else { let r = vec3f(ltRnd(), ltRnd(), ltRnd()) * 2.0 - 1.0; tgt += r * L.b.w * 0.5; }
  let d = tgt - p; let l = length(d);
  if (l <= L.c.w) { return 1.0; }
  return ltVis(p, d / l, l - L.c.w);
}
fn eid(g: vec3u) -> u32 { let k = g.x + g.y * 65536u; return select(MISS, ltU.job.x + k, k < ltU.job.y); }
fn sunAt(p: vec3f, n: vec3f) -> f32 { let c = dot(n, ltU.sun.xyz); if (c <= 0.0) { return 0.0; } return c * ltVis(p, ltU.sun.xyz, 1e6); }

@compute @workgroup_size(64) fn place(@builtin(global_invocation_id) g: vec3u) {
  let i = eid(g); if (i == MISS) { return; }
  let a = ent[i * 3u]; let n = ent[i * 3u + 1u].xyz; let c = ent[i * 3u + 2u];
  var p = a.xyz; var ok = 0.0;
  var far = -1.0;
  //                                                                                                              
  for (var k = 0; k < 4; k++) {
    if (k > 0 && c.w < 0.0) { break; }
    if (k >= 2 && ok > 0.0 && far > a.w * 40.0) { break; }
    var q = a.xyz;
    if (k == 1) { q = c.xyz; } if (k == 2) { q = a.xyz + n * a.w * 4.0; } if (k == 3) { q = a.xyz + n * a.w * 9.0; }
    if (k >= 2 && ltVis(a.xyz, n, a.w * select(4.0, 9.0, k == 3)) <= 0.0 && ok > 0.0) { break; }
    if (k == 1 && all(q == a.xyz)) { continue; }
    if (ltInside(q)) { continue; }
    { let h = ltTrace(q, n, 1e5, false); if (h.id != MISS && h.back) { continue; } }
    var sc = 0.0;
    if (c.w >= 0.0) { let B = ltOnb(n); for (var j = 0; j < 4; j++) { let an = f32(j) * 1.5708 + 0.4; sc += min(ltTrace(q, B * vec3f(cos(an) * 0.7, sin(an) * 0.7, 0.714), a.w * 60.0, false).t, a.w * 60.0); } }
    if (sc > far) { far = sc; p = q; ok = 1.0; }
  }
  dst[i * NS] = vec4f(p, ok);
}
@compute @workgroup_size(64) fn direct(@builtin(global_invocation_id) g: vec3u) {
  let i = eid(g); if (i == MISS) { return; }
  ltRs = ltPcg(i * 9781u + 17u);
  let a = src[i * NS]; dst[i * NS] = a;
  let n = ent[i * 3u + 1u].xyz; let p = a.xyz;
  var E = vec3f(0); var sun = 0.0; var resp = vec2f(0);
  if (a.w > 0.0) {
    sun = sunAt(p, n);
    //                                                                            
    var pick: array<u32, 4>; var wsum = 0.0; var pw: array<f32, 6>;
    let nl = min(ltU.cnt.w, 1024u);
    for (var j = 0u; j < nl; j++) {
      let L = lamp(j); let s = ltSample(L, p, n); let w = ltLum(s.E) * max(dot(n, s.l), 0.0);
      if (w < ltU.g1.w) { continue; }
      wsum += w; 
      if (w > pw[1]) { pw[3] = pw[2]; pick[3] = pick[2]; pw[2] = pw[1]; pick[2] = pick[1]; pw[1] = w; pick[1] = j; }
      else if (w > pw[2]) { pw[3] = pw[2]; pick[3] = pick[2]; pw[2] = w; pick[2] = j; }
      else if (w > pw[3]) { pw[3] = w; pick[3] = j; }
    }
    for (var k = 1; k < 4; k++) {
      if (pw[k] <= 0.0) { break; }
      let L = lamp(pick[k]); let s = ltSample(L, p, n); var v = 0.0;
      for (var r = 0; r < 4; r++) { v += jitIn(L, s, p) * 0.25; }
      E += s.E * max(dot(n, s.l), 0.0) * v;
    }
    let rest = wsum - pw[1] - pw[2] - pw[3];
    if (rest > ltU.g1.w) { //                                              
      for (var r = 0; r < 3; r++) {
        var u = ltRnd() * rest; var ch = MISS; var cw = 0.0;
        for (var j = 0u; j < nl; j++) {
          if (j == pick[1] || j == pick[2] || j == pick[3]) { continue; }
          let s = ltSample(lamp(j), p, n); let w = ltLum(s.E) * max(dot(n, s.l), 0.0);
          if (w < ltU.g1.w) { continue; }
          ch = j; cw = w; u -= w; if (u <= 0.0) { break; }
        }
        if (ch == MISS) { break; }
        let L = lamp(ch); let s = ltSample(L, p, n);
        E += s.E * max(dot(n, s.l), 0.0) * jitIn(L, s, p) * (rest / cw / 3.0);
      }
    }
    //                                                                                                           
    for (var j = 0u; j < min(ltU.job.w, 16u); j++) {
      var L = lamp(ltU.cnt.w + j); let ch = u32(L.c.b < 0.0); L.c.b = L.c.g;
      let s = ltSample(L, p, n); let w = s.E.g * max(dot(n, s.l), 0.0); if (w < ltU.g1.w) { continue; }
      var v = 0.0; for (var r = 0; r < 3; r++) { v += jitIn(L, s, p) / 3.0; }
      resp[ch] += w * v;
    }
  }
  dst[i * NS + 1u] = vec4f(0, 0, 0, 1);
  dst[i * NS + 2u] = vec4f(E / LT_PI, 0);
  dst[i * NS + 3u] = vec4f(0, 0, 0, sun);
  dst[i * NS + 4u] = vec4f(resp / LT_PI, 0.0, 0.0);
}
@compute @workgroup_size(64) fn gather(@builtin(global_invocation_id) g: vec3u) {
  let i = eid(g); if (i == MISS) { return; }
  ltRs = ltPcg(i * 7919u + ltU.job.w * 104729u + 3u);
  let a = src[i * NS]; let s3 = src[i * NS + 3u]; let s4 = src[i * NS + 4u];
  dst[i * NS] = a; dst[i * NS + 2u] = src[i * NS + 2u]; dst[i * NS + 1u] = src[i * NS + 1u]; dst[i * NS + 3u] = s3; dst[i * NS + 4u] = s4;
  if (a.w <= 0.0) { return; }
  let n = ent[i * 3u + 1u].xyz; let N = min(ltU.job.z, 256u);
  let off = vec2f(ltRnd(), ltRnd());
  var E = vec3f(0); var S = vec3f(0); var R = vec2f(0); var open = 0.0;
  let emis0 = (ltU.cnt.w + 16u) * 4u;
  for (var k = 0u; k < N; k++) {
    let d = ltCos(n, vec2f((f32(k) + off.x) / f32(N), fract(f32(k) * 0.618034 + off.y)));
    let mode = ltU.gridD.x; let at = ((i - ltU.gridD.y) * N + k) * 6u;
    var h: LtRay; var e = MISS;
    if (mode == 2u) { h.id = memo[at]; } else { h = ltTrace(a.xyz, d, 1e6, false); if (mode == 1u) { memo[at] = h.id; } }
    if (h.id == MISS) { E += ltEnvL(d, 1) * ltU.g0.x; open += 1.0; continue; }
    if (mode == 2u) { e = memo[at + 1u]; h.t = bitcast<f32>(memo[at + 2u]); h.n = bitcast<vec3f>(vec3u(memo[at + 3u], memo[at + 4u], memo[at + 5u])); }
    let pr = ltPrims[h.id]; let al = unpack4x8unorm(pr.alb).rgb;
    let q = a.xyz + d * h.t;
    let als = mix(vec3f(ltLum(al)), al, 0.6); //                                                       
    S += als * (sunAt(q + h.n * ltU.g1.x, h.n) / LT_PI);
    if (pr.em > 0u) { E += min(aux[emis0 + pr.em - 1u].rgb, vec3f(4.0)); }
    if (mode != 2u) { e = entryAt(q, h.n); }
    if (mode == 1u) { memo[at + 1u] = e; memo[at + 2u] = bitcast<u32>(h.t); let v = bitcast<vec3u>(h.n); memo[at + 3u] = v.x; memo[at + 4u] = v.y; memo[at + 5u] = v.z; }
    if (e != MISS) {
      E += al * (src[e * NS + 1u].rgb + src[e * NS + 2u].rgb * ltU.g0.z);
      S += als * src[e * NS + 3u].rgb;
      let r4 = src[e * NS + 4u]; R += ltLum(al) * (r4.xy + r4.zw);
    }
  }
  let inv = 1.0 / f32(N);
  dst[i * NS + 1u] = vec4f(E * inv, open * inv);
  dst[i * NS + 3u] = vec4f(S * inv, s3.w);
  dst[i * NS + 4u] = vec4f(s4.xy, R * inv);
}
//                                                             
@compute @workgroup_size(64) fn smooth_(@builtin(global_invocation_id) g: vec3u) {
  let i = eid(g); if (i == MISS) { return; }
  for (var k = 0u; k < NS; k++) { dst[i * NS + k] = src[i * NS + k]; }
  let lvl = i32(ent[i * 3u + 2u].w); let a = src[i * NS];
  if (lvl < 0 || a.w <= 0.0) { return; }
  let L = ltU.lv[lvl]; let c = vec3i(floor((ent[i * 3u].xyz - L.mn.xyz) / L.mn.w)); let bin = bitcast<u32>(ent[i * 3u + 1u].w) & 7u;
  let n = ent[i * 3u + 1u].xyz; let base = (ltU.cnt.y + 1u) * 2u; 
  var e1 = src[i * NS + 1u] * 2.0; var e2 = src[i * NS + 2u].rgb * 2.0; var e3 = src[i * NS + 3u].rgb * 2.0; var e4 = src[i * NS + 4u].zw * 2.0; var w = 2.0;
  let mode = ltU.gridD.x; var bit = 0u; var mask = 0u;
  if (mode == 2u) { mask = memo[ltU.gridD.y + i]; }
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    if (x == 0 && y == 0 && z == 0) { continue; }
    let flag = 1u << bit; bit++;
    if (mode == 2u && (mask & flag) == 0u) { continue; }
    let ci = find(u32(lvl), c + vec3i(x, y, z)); if (ci == MISS) { continue; }
    let e = tab[base + ci * 6u + bin]; if (e == MISS) { continue; }
    if (mode != 2u) {
      let b = src[e * NS]; if (b.w <= 0.0 || abs(dot(b.xyz - a.xyz, n)) > L.mn.w * 0.8) { continue; }
      let dv = b.xyz - a.xyz; let dl = length(dv); if (dl > L.mn.w * 0.1 && ltVis(a.xyz + n * L.mn.w * 0.1, dv / dl, dl) <= 0.0) { continue; }
      mask |= flag;
    }
    e1 += src[e * NS + 1u]; e2 += src[e * NS + 2u].rgb; e3 += src[e * NS + 3u].rgb; w += 1.0;
    e4 += src[e * NS + 4u].zw;
  } } }
  if (mode == 1u) { memo[ltU.gridD.y + i] = mask; }
  dst[i * NS + 1u] = e1 / w; dst[i * NS + 2u] = vec4f(mix(src[i * NS + 2u].rgb, e2 / w, 0.6), 0.0);
  dst[i * NS + 3u] = vec4f(e3 / w, src[i * NS + 3u].w); dst[i * NS + 4u] = vec4f(src[i * NS + 4u].xy, e4 / w);
}
`;
export const PACK =
  LT_MATH +
  LT_UNIF +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> ltU: LtU;
@group(0) @binding(1) var<storage, read> src: array<vec4f>;
@group(0) @binding(2) var<storage, read> tab: array<u32>;
@group(0) @binding(3) var<storage, read_write> cells: array<vec4u>;
@compute @workgroup_size(64) fn pack_(@builtin(global_invocation_id) g: vec3u) {
  let c = g.x + g.y * 65536u; if (c >= ltU.job.y) { return; }
  let base = (ltU.cnt.y + 1u) * 2u;
  var w: array<u32, 6>; var r: array<vec2f, 6>; var mx = vec2f(1e-8); var open = 0.0; var op: array<f32, 6>;
  for (var k = 0u; k < 6u; k++) {
    let e = tab[base + c * 6u + k]; if (e == 0xffffffffu || src[e * 5u].w <= 0.0) { continue; }
    r[k] = src[e * 5u + 4u].zw; mx = max(mx, r[k]);
    w[k] = ltPack(src[e * 5u + 1u].rgb * select(1.0, ltU.g1.y, ltU.g1.y > 0.0) + src[e * 5u + 2u].rgb * ltU.g0.z + src[e * 5u + 3u].rgb * ltU.sunC.rgb * ltU.g0.y);
    op[k] = src[e * 5u + 1u].w; open = max(open, op[k]);
  }
  for (var k = 0u; k < 6u; k++) { r[k] = sqrt(r[k] / mx); }
  cells[c * 3u] = vec4u(w[0], w[1], w[2], w[3]);
  cells[c * 3u + 1u] = vec4u(w[4], w[5], pack2x16float(mx), pack4x8unorm(vec4f(open, op[4], op[5], 1.0)));
  cells[c * 3u + 2u] = vec4u(pack4x8unorm(vec4f(r[0], r[1])), pack4x8unorm(vec4f(r[2], r[3])), pack4x8unorm(vec4f(r[4], r[5])), pack4x8unorm(vec4f(op[0], op[1], op[2], op[3])));
}`;
