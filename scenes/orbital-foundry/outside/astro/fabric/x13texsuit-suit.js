import { sewCode } from './x13fabric-sew.js';
import { SAMPLE, tight, FINE } from './x13texsuit-stream.js';

export const x13texsuitUnrip = (a) =>
  a.includes('c *= 1.0 - 0.035 * x13fabric_rip(uv, f) * (1.0 - loop_);')
    ? ' c /= 1.0 - 0.035 * x13fabric_rip(uv, f) * (1.0 - loop_);'
    : '';
const trim = (sew) => sew && sewCode().includes('fn x13fabric_trim(');

export const x13texsuitTrim = (sew) =>
  trim(sew)
    ? 'if (i.edge > 1100.0) { return x13texsuit_apply(x13fabric_trim(i, x), i, V, x, max(length(i.duvx), length(i.duvy)), vec2f(0), 0.0, 0.0, vec3f(0)); }'
    : '';
const MORE = [
  [
    'fn @on(t: f32)',
    `//                                                                        
fn @flag(p: vec2f, sz: vec2f, t: f32) -> vec4f {
  let sh = sz.y / 13.0; let su = fract(p.y / sh);
  let a = su * 3.14159; let cu = sin(a);
  var o = vec4f(0.0, cos(a) * 3.14159 / sh * 0.0005, cu * 0.0005, (0.637 - cu) * 0.9);
  if (p.x < sz.x * 0.42 && p.y > sz.y - sh * 7.0) { o = vec4f(0); }
  let b = fab_box(p - sz * 0.5, sz * 0.5, 0.004); let bd = -b.x;
  let u = saturate(bd / 0.0028); let bu = u * 3.14159;
  let bo = vec4f(-b.yz * cos(bu) * 3.14159 / 0.0028 * 0.0007, sin(bu) * 0.0009, (0.637 - sin(bu)) * 0.8);
  let gr = fab_g(bd - 0.0031, 0.0006);
  return mix(o + vec4f(-b.yz * gr.y * 0.0003, -gr.x * 0.0003, gr.x * 0.7), bo, saturate((0.0028 - bd) / t + 0.5));
}
fn @on(t: f32)`,
  ],
  [
    'fn @on(t: f32)',
    `//                                                                                                                               
fn @work(uv: vec2f, x: MkExtra) -> vec2f {
  let role = x.user.x & 15u; let E = x.extra; let v = uv.y; let a = uv.x / max(E.x, 0.1) * 6.2832;
  var g = 0.3; var p = 1.0;
  if (role == 1u || role == 2u) {
    let arm = role == 1u; let s = select(1.3, 1.0, arm);
    let ins = 0.5 + 0.5 * cos(a - select(FAB_LCROOK, FAB_ACROOK, arm));
    let b0 = select(E.w - 0.1 * s, E.y, E.y > -1.0); let b1 = select(E.w + 0.11 * s, E.z, E.z > -1.0 && E.z < 2.0);
    let root = select(0.14, FAB_ARM.z, arm);
    g = max(fab_bell((v - E.w) / (0.09 * s)) * (0.45 + 0.55 * ins), 0.9 * fab_bell(min(min(abs(v - b0), abs(v - b1)), abs(v - root)) / (0.04 * s)));
    p = 1.0 - 0.5 * smoothstep(b0 + 0.01, b0 + 0.03, v) * (1.0 - smoothstep(b1 - 0.03, b1 - 0.01, v));
    g = max(g, 0.8 * fab_bell((v - 0.02) / (0.06 * s)) * select(1.0, 0.5 - 0.5 * sin(a) * select(1.0, -1.0, (x.user.x & 16u) != 0u), arm));
  } else if (role == 3u) { g = max(fab_bell((v - 0.12) / 0.05), fab_bell((v - 0.26) / 0.05)); }
  else if (role == 4u) {
    let l = length(vec2f((abs(fab_wrap(a * FAB_TDIR + FAB_TU)) - 1.5708) * E.x / 6.2832, v - FAB_SH.y + 0.01));
    g = max(fab_bell((l - 0.17) / 0.05), 0.8 * fab_bell((v - E.y - 0.05) / 0.05));
  } else if (role == 5u || role == 9u) { g = 0.8; }
  return vec2f(g, p);
}
fn @close(o: MkOut, i: MkIn, V: vec3f, x: MkExtra, t: f32, bu: vec2f, fuzz: f32, kn: f32) -> MkOut {
  let kb = kn * (1.0 - 0.4 * fuzz); let L = fab_sun(i, V, x);
  var m = @more(bu, t, 0u); var cu = bu; var cl = 0u; var ch = m.z; var ck = kb * 0.7; var cL = L.xyz;
  m *= kb;
  let q = @sr;
  if (q.z > 0.0 && abs(q.y) - q.w < 0.027) {
    var y = 0.036 + q.y;
    if (q.w > 0.0) { let a = abs(q.y); y = 0.108 + sign(q.y) * select(a - q.w + 0.003, a / q.w * 0.003, a < q.w); }
    let su = vec2f(q.x, y); let u = @more(su, t, 2u); let ks = q.z * kn;
    if (abs(q.y) - q.w < 0.008) { cu = su; cl = 2u; ch = u.z; ck = ks; cL = vec3f(L.xy * @sa, L.z); }
    m = m * (1.0 - 0.8 * saturate(-u.w * 4.0) * saturate(u.z / 0.0004) * q.z) + vec4f(@sa * u.xy, u.zw) * ks;
  }
  var cs = 0.0; if (L.w > 0.0) { cs = @cast(cu, t, cl, ch, cL) * ck; }
  return @deep(o, i, m, select(0.7, L.z, L.w > 0.0), cs, kn, vec2f(1));
}
fn @on(t: f32)`,
  ],
  [
    'return @lit(o, i, V, x, d * @on(t) * (1.0 - o.s.metal));',
    `var e = vec4f(0); var ek = 0.0;
  if (t > 0.0006) {
    //                                                                                                             
    let kf = @far(t) * (1.0 - o.s.metal) * select(1.0, 0.0, i.edge > 1100.0 || pile > 0.5);
    if (kf > 0.0) {
      let wk = @work(i.uv, x);
      let sm = q.z * wk.y * (1.0 - smoothstep(0.012, 0.04, abs(q.y) - q.w));
      let g = max(wk.x, sm);
      //                                                                                              
      let ff = smoothstep(0.0015, 0.0025, t); var pp = pk;
      if (ff > 0.0 && sm > 0.0) {
        let y = sign(q.y) * min(max(abs(q.y) - q.w, 0.0) * 0.62, 0.03);
        let r = @get(vec2f(q.x * 0.62 + 0.05, 0.036 + y), t * 0.5, 6u) * sm;
        pp = mix(pk, vec3f(@sa * r.xy, r.z) * 1.2, ff);
      }
      e = vec4f(pp.xy * 1.5, 0.0, clamp(-pp.z * 5.0, -1.0, 1.0)) * wk.y; ek = sm;
      if (g > 0.1) {
        let u = @more((i.uv + off + bend) * 0.5, t * 0.45, 4u);
        let w = smoothstep(0.3, 0.75, g + u.z * 700.0);
        let gw = (0.55 + 0.25 * ff) * w;
        e += (vec4f(u.xy, 0.0, u.w) * (1.0 - 0.4 * fuzz) + vec4f((d.xy - pk.xy) * 0.8, 0.0, clamp((0.02 - d.z + pk.z) * 3.0, -1.0, 1.0))) * gw;
        ek = max(ek, gw);
      }
      e *= kf; ek *= kf;
    }
  }
  var o1 = @lit(o, i, V, x, d * @on(t) * (1.0 - o.s.metal) + vec4f(e.xy * 0.4, 0.0, 0.0));
  if (ek > 0.0) { let L = fab_sun(i, V, x); o1 = @deep(o1, i, vec4f(e.xy * 0.7, e.zw), select(0.7, L.z, L.w > 0.0), 0.0, ek, vec2f(1)); }
  let kn = @near(t) * (1.0 - o.s.metal) * select(1.0, 0.0, i.edge > 1100.0 || pile > 0.5);
  if (kn > 0.0) { return @close(o1, i, V, x, t, i.uv + off + bend, fuzz, kn); }
  return o1;`,
  ],
  [
    'o.s.aniso = 0.6; o.s.sheen = 0.3;',
    `o.s.aniso = 0.6; o.s.sheen = 0.3;
  var kn = @near(t);
  if (t > 0.0006) { kn = max(kn, @far(t) * (1.0 - smoothstep(0.0015, 0.0025, t))); }
  if (kn > 0.0) {
    let L = fab_sun(i, V, x);
    //                                                      
    var m = vec4f(R * r.xy * 0.6, r.z * 0.0004, clamp((0.02 - r.z) * 1.2, -1.0, 1.0));
    if (((x.user.x >> 8u) & 3u) == 0u) { m += @flag(p, max(x.extra.xy, vec2f(0.01)), t); }
    o = @deep(o, i, m * kn, select(0.7, L.z, L.w > 0.0), 0.0, kn, vec2f(1));
    o.s.rough = clamp(o.s.rough - 0.12 * kn + 0.1 * m.w * kn, 0.4, 1.0);
  }`,
  ],
];
export const x13texsuitCode = (sew) =>
  SAMPLE('x13texsuit_') +
  tight(
    FINE(
      `
var<private> @sr: vec4f; //                                                                
var<private> @sa: mat2x2f;

fn @old(t: f32) -> f32 { return 1.0 - smoothstep(0.0006, 0.0012, t); }

fn @row(d: f32, t: f32, ax: vec2f, al: vec2f, m: f32) {
  let q = @sr; let gap = abs(d - q.y); let k = saturate(m * 1.6);
  if (abs(d) > 0.04 || k <= 0.0) { return; }
  if (q.z > 0.0 && q.w == 0.0 && gap > 0.003 && gap < 0.016 && all(ax == @sa[1])) { @sr = vec4f(q.x, 0.5 * (d + q.y), max(q.z, k), gap * 0.5); }
  else if (q.z <= 0.0 || abs(d) < abs(q.y) - q.w) { @sr = vec4f(t, d, k, 0.0); @sa = mat2x2f(al, ax); }
}

//                                  
fn @lit(o0: MkOut, i: MkIn, V: vec3f, x: MkExtra, d: vec4f) -> MkOut {
  var o = o0;
  let L = fab_sun(i, V, x);
  let fl = ${sew ? 'x13fabric_fill.xy' : 'vec2f(0.45, -0.9)'} + vec2f(0.01);
  let s0 = -dot(d.xy, mix(normalize(fl) * 0.8, normalize(L.xy + vec2f(0.01)) * 0.7, select(0.6, smoothstep(-0.1, 0.3, L.z), L.w > 0.0)));
  let s = 0.8 * s0 / sqrt(0.64 + s0 * s0);
  o.s.albedo = min(o.s.albedo * (1.0 + d.z) * exp2(s), vec3f(1.0));
  o.s.n = normalize(o.s.n - (i.tangent * d.x + i.btan * d.y) * 0.85);
  o.s.rough = clamp(o.s.rough + d.w, 0.4, 1.0);
  o.selfShadow = max(o.selfShadow, saturate(-d.z * 1.5 - s * 0.3));
  return o;
}
fn @on(t: f32) -> f32 { return 1.0 - smoothstep(0.003, 0.005, t); }


fn @apply(o: MkOut, i: MkIn, V: vec3f, x: MkExtra, t: f32, off: vec2f, pile: f32, fuzz: f32, fold: vec3f) -> MkOut {
  if (t >= 0.005) { return o; }
  //                                          
  let bend = vec2f(0.002, 0.003) * fold.z + fold.xy / (1.0 + length(fold.xy)) * 0.003;
  var d = @get(i.uv + off + bend, t, select(0u, 4u, pile > 0.5)) * mix(1.0 - 0.4 * fuzz, 1.6, pile);
  let q = @sr; var pk = vec3f(0);
  if (q.z > 0.0) {
    var y = 0.036 + clamp(q.y, -0.033, 0.033);
    if (q.w > 0.0) { let a = abs(q.y); y = 0.108 + sign(q.y) * min(select(a - q.w + 0.003, a / q.w * 0.003, a < q.w), 0.033); }
    let r = @get(vec2f(q.x, y), t, 6u) * q.z;
    d = d * (1.0 + 4.0 * r.w) + vec4f(@sa * r.xy, r.zw); pk = vec3f(@sa * r.xy, r.z);
  }
  return @lit(o, i, V, x, d * @on(t) * (1.0 - o.s.metal));
}

fn @patch(o0: MkOut, i: MkIn, V: vec3f, x: MkExtra, p: vec2f, e: vec2f, t: f32) -> MkOut {
  if (t >= 0.005) { return o0; }
  let R = mat2x2f(e, vec2f(-e.y, e.x));
  var uv = p * R; var l = 2u;
  //                                          
  if (((x.user.x >> 8u) & 3u) == 0u && abs(e.x - 0.2425) < 0.01) { uv.x = p.y / max(x.extra.y, 0.01) * 0.0624; l = 3u; }
  let r = @get(uv, t, l) * @on(t);
  var o = @lit(o0, i, V, x, vec4f(R * r.xy, r.zw));
  o.s.aniso = 0.6; o.s.sheen = 0.3;
  return o;
}
`,
      MORE,
      1,
    ),
    'x13texsuit_',
  );
