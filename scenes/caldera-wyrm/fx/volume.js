import { f, v3, FULLSCREEN } from '../engine/util.js';
import { ODMAX } from './column.js';

export const NS = 64;
export const NT = 16;

export const TUNE = [
  'surgeDark',
  'surgeGlow',
  'softGlow',
  'softR',
  'pink',
  'glowK2',
  'colGain',
  'dSep',
  'dWarm',
  'dGain',
  'dCov',
  'dThin',
];
export const COMMON = (C) => /* wgsl */ `
const fx_NS = ${f(NS)}; const fx_NT = ${f(NT)}; const fx_TW = ${f(NT + 3)};
const fx_ODM = ${f(ODMAX)};
struct fx_Uni { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f };
@in uniform fx_u0: fx_Uni;
${TUNE.map((k, i) => `fn K_${k}() -> f32 { return fx_u0.${'cde'[i >> 2]}.${'xyzw'[i & 3]}; }`).join('\n')}
fn fx_dec(e: f32) -> f32 { return e * e * ${f(ODMAX)}; }
fn fx_alb(h: f32) -> vec3f { return mix(${v3(C.alb0)}, ${v3(C.alb1)}, smoothstep(200.0, 1800.0, h)); }
fn fx_hg(mu: f32, g: f32) -> f32 { let d = 1.0 + g * g - 2.0 * g * mu; return (1.0 - g * g) / (d * sqrt(d)); }
`;

export const marchWGSL = (S, C, L, steam = '', dust = '', gas = '', col = '') =>
  /* wgsl */ `
@in tex3 fx_det; @in tex3 fx_lob; @in tex3 fx_cau;
 @in texD fx_depth;
@out tex fx_oc: rgba16float; @out tex fx_oz: rgba16float;
fn fx_n(q: vec3f, lod: f32) -> vec4f { return textureSampleLevel(fx_det, sRep, q, lod); }
const fx_DS = ${f(C.detScale)};
${col}
${steam || 'fn fx_steam(ro: vec3f, rd: vec3f, a: f32, b: f32, jit: f32, pix: f32, acc: ptr<function, fx_Acc>) {}'}
${gas}
${dust}

var<private> fx_dmask: f32;
fn fx_dustOver(ro: vec3f, rd: vec3f, pix: f32, acc: ptr<function, fx_Acc>, span: vec2f, jit: f32, uv: vec2f) {
${
  gas
    ? `  let ctr = fx_du.o.xyz + fx_du.e.xyz + vec3f(0, 4, 0); let tc = ctr - ro; let dc = max(length(tc), 1.0);
  let off = length(tc - rd * dot(tc, rd));
  fx_dmask = (1.0 - smoothstep(12.0, 45.0, off)) * sat(fx_du.o.w * 1.5) * fx_du.k.w * sat(K_dSep()) * step(0.0, dot(tc, rd));
  if span.x >= span.y { return; }
  var d = fx_Acc(vec3f(0), 1.0, 0.0, (*acc).far);
  fx_dust(ro, rd, pix, &d, span, jit);
  let cov = 1.0 - d.T; if cov <= 1e-4 { return; }
  let o = vec2f(0.05, 0.05);
  var behind = 0.0;
  for (var i = 0; i < 5; i++) {
    let q = uv + o * vec2f(f32((i & 1) * 2 - 1), f32((i >> 1) * 2 - 1)) * select(1.0, 0.0, i == 4);
    behind += 1.0 - textureSampleLevel(a_gN, sLin, q, 0.0).a * textureSampleLevel(a_gF, sLin, q, 0.0).a; }

  let m = sat((0.4 + 0.6 * smoothstep(0.0, 0.25, behind * 0.2)) * K_dSep());
  let warm = mix(vec3f(1), vec3f(1.25, 0.97, 0.72), K_dWarm() * m);
  let c2 = cov + (1.0 - cov) * cov * min(K_dCov() * m * 2.0, 1.0);
  let L = d.L / cov * warm * (1.0 + K_dGain() * m);
  (*acc).L += (*acc).T * L * c2; (*acc).w += (*acc).T * d.w / cov * c2; (*acc).T *= 1.0 - c2;`
    : '  fx_dust(ro, rd, pix, acc, span, jit);'
}
}
fn fx_span(ro: vec3f, rd: vec3f) -> vec2f {
  var t0 = 1e9; var t1 = -1.0;
  for (var i = 0; i < ${S.spheres.length}; i++) {
    let s = fx_sph[i]; let oc = s.xyz - ro; let tc = dot(oc, rd); let q = oc - rd * tc; let d2 = s.w * s.w - dot(q, q);
    if d2 > 0.0 { let k = sqrt(d2); t0 = min(t0, tc - k); t1 = max(t1, tc + k); } }
  return vec2f(max(t0, 0.0), t1);
}
fn fx_dn(q: vec3f, lod: f32) -> vec2f {
  return textureSampleLevel(fx_lob, sRep, q * fx_DS, lod).xy - 0.5;
}
fn fx_fn(q: vec3f, lod: f32) -> vec2f { return textureSampleLevel(fx_lob, sRep, q, lod).xy - 0.5; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let D = textureDimensions(fx_oc); if any(id.xy >= D) { return; }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(D); let ro = F.eye.xyz; let rd = viewRay(uv);
  let fp0 = F.res.xy / vec2f(D); let pix = F.prm.y * fp0.x;
  let b0 = vec2i(vec2f(id.xy) * fp0); let mx = vec2i(F.res.xy) - 1; let o1 = max(vec2i(fp0) - 1, vec2i(0));
  let zA = textureLoad(fx_depth, min(b0, mx), 0); let zB = textureLoad(fx_depth, min(b0 + o1, mx), 0);
  let zC = textureLoad(fx_depth, min(b0 + vec2i(o1.x, 0), mx), 0);
  let zD = textureLoad(fx_depth, min(b0 + vec2i(0, o1.y), mx), 0);
  let zd = select(min(min(zA, zB), min(zC, zD)), max(max(zA, zB), max(zC, zD)), ((id.x + id.y) & 1u) == 1u);
  let k = 1.0 / dot(rd, F.fwd.xyz);
  let zl = select(linZ(zd), 60000.0, zd <= 0.0); let far = zl * k;
  let jit = fract(ign(vec2f(id.xy)) + fx_u0.a.x);
  var acc = fx_Acc(vec3f(0), 1.0, 0.0, far);
  let tt = F.eye.w;
  var sp = wp_span(ro, rd); sp.y = min(sp.y, far);
  let hit = sp.x < sp.y;

  let cut = max(distance(ro, wp_CUT) - 350.0, 1.0);
  let dspan = fx_dspan(ro, rd, far); let dNear = dspan.x < dspan.y && dspan.x < cut;
  fx_dmask = 0.0;
  if dNear { fx_dustOver(ro, rd, pix, &acc, dspan, jit, uv); }
  ${gas ? 'else if fx_du.o.w > 0.0 { fx_dustOver(ro, rd, pix, &acc, vec2f(1, 0), jit, uv); }' : ''}
  fx_steam(ro, rd, -1e9, cut, jit, pix, &acc);
  ${gas ? 'a_merge(uv, zl, false, &acc, 1.0 - K_dThin() * fx_dmask);' : ''}
  let T0 = acc.T; var colw = 0.0;

  if hit {
    wp_march(ro, rd, sp, jit, pix, fx_u0.a.w, &acc);
    colw = (T0 - acc.T) / max(1.0 - acc.T, 1e-4);
  }
  let wsh = wp_shaftsAt(ro, rd, far, jit, T0, acc);
  if acc.T > 0.03 && !dNear && dspan.x < dspan.y { fx_dustOver(ro, rd, pix, &acc, dspan, jit, uv); }
  if acc.T > 0.03 { fx_steam(ro, rd, cut, 1e9, jit, pix, &acc); }
  ${gas ? 'if acc.T > 0.03 { a_merge(uv, zl, true, &acc, 1.0 - K_dThin() * fx_dmask); }' : ''}
  let cov0 = 1.0 - acc.T; let zc = select(far, acc.w / max(cov0, 1e-4), cov0 > 1e-3);

  acc.T = max(acc.T - 0.03, 0.0) / 0.97; let cov = 1.0 - acc.T;
  var L = acc.L * (cov / max(cov0, 1e-4));
  if cov > 1e-3 { let hz = ${L.haze ? 'lightHaze(ro + rd * zc)' : 'vec4f(0, 0, 0, exp(-zc * 0.0001))'}; let air = mix(1.0, ${f(C.air)}, colw); L = L * mix(1.0, hz.a, air) + hz.rgb * cov * air; }
  L += wsh.rgb;
  textureStore(fx_oc, id.xy, vec4f(L, acc.T));
  textureStore(fx_oz, id.xy, vec4f(min(zc, 60000.0) / 1000.0, min(zl, 60000.0) / 1000.0, 0, 0));
}`.replace('const fx_DS', 'struct fx_Acc { L: vec3f, T: f32, w: f32, far: f32 };\nconst fx_DS');

export const tempWGSL = /* wgsl */ `
@in tex fx_c; @in tex fx_z; @in tex fx_prev; @out tex fx_o: rgba16float;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let D = vec2i(textureDimensions(fx_c)); let ip = vec2i(id.xy); if any(ip >= D) { return; }
  let c = textureLoad(fx_c, ip, 0); let z = textureLoad(fx_z, ip, 0);
  var lo = c; var hi = c; var sum = vec4f(0); var ws = 0.0; var edge = 0.0;

  let nearM = 1.0 - smoothstep(0.08, 0.2, z.x);
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let q = clamp(ip + vec2i(i, j), vec2i(0), D - 1); let s = textureLoad(fx_c, q, 0);
    let zn = textureLoad(fx_z, q, 0).y; let dz = abs(zn - z.y) / (0.05 * z.y + 0.001); let w = exp(-dz); sum += s * w;
    ws += w;

    if dz < 3.0 || min(zn, z.y) > 0.2 { lo = min(lo, s); hi = max(hi, s); } else { edge = 1.0; } } }
  let n = fx_u0.b.x; let fresh = F.lens.w > 0.5;

  var o = mix(c, sum / ws, select(0.6 * exp(-n / 3.0), 0.75, fresh));
  if !fresh {
    let uv = (vec2f(ip) + 0.5) / vec2f(D);
    let pc = F.pvp * vec4f(viewRay(uv) * z.x * 1000.0, 1.0); let pu = pc.xy / pc.w * vec2f(0.5, -0.5) + 0.5;
    if pc.w > 0.0 && all(pu > vec2f(0)) && all(pu < vec2f(1)) {
      let hw = mix(0.88, 0.78, nearM) * (1.0 - 0.5 * edge);
      var hv = textureSampleLevel(fx_prev, sLin, pu, 0.0);
      if edge > 0.5 {
        hv = textureLoad(fx_prev, clamp(vec2i(pu * vec2f(D)), vec2i(0), D - 1), 0);
      }
      o = mix(o, clamp(hv, lo, hi), min(hw, n / (n + 1.0) + 0.3));
    }
  }
  textureStore(fx_o, ip, o);
}`;

export const compWGSL = (apply) =>
  FULLSCREEN +
  (apply || '') +
  /* wgsl */ `
@in tex fx_c; @in tex fx_z; @in texD fx_depth;
fn fx_z1(d: f32) -> f32 { return select(min(linZ(d), 60000.0), 60000.0, d <= 0.0) / 1000.0; }
fn fx_up(ip: vec2i, d: f32) -> vec4f {
  let D = vec2f(textureDimensions(fx_c)); let uv = (vec2f(ip) + 0.5) * F.res.zw;
  let c = textureSampleLevel(fx_c, sLin, uv, 0.0);
  let st = uv * D - 0.5; let b = vec2i(floor(st)); let fr = fract(st); let hi = vec2i(D) - 1;
  let z = fx_z1(d);
  let q0 = clamp(b, vec2i(0), hi); let q1 = clamp(b + 1, vec2i(0), hi);
  let zA = textureLoad(fx_z, q0, 0).y; let zB = textureLoad(fx_z, q1, 0).y;
  if abs(zA - zB) < 0.03 * z && abs(zA - z) < 0.03 * z { return c; }
  var acc = vec4f(0); var ws = 0.0;
  for (var k = 0; k < 4; k++) { let o = vec2i(k & 1, k >> 1); let q = clamp(b + o, vec2i(0), hi);
    let m = mix(1.0 - fr, fr, vec2f(o)); let zs = textureLoad(fx_z, q, 0).y;
    let w = (m.x * m.y + 0.002) * (0.01 + exp(-abs(zs - z) / (0.04 * z + 0.002))); acc += textureLoad(fx_c, q, 0) * w;
    ws += w;
    }
  return acc / ws;
}
${
  apply
    ? `
@in tex fx_src;
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let ip = vec2i(pos.xy); var s = textureLoad(fx_src, ip, 0); let d = textureLoad(fx_depth, ip, 0);
  let uv = pos.xy * F.res.zw;
  let o = fx_hoffAt(uv, fx_z1(d) * 1000.0);
  if any(o != vec2f(0)) && textureLoad(fx_depth, clamp(vec2i((uv + o) * F.res.xy), vec2i(0), vec2i(F.res.xy) - 1), 0) <= d * 1.25 + 1e-9 { s = vec4f(textureSampleLevel(fx_src, sLin, uv + o, 0.0).rgb, s.a); }
  let v = fx_up(ip, d); return vec4f(s.rgb * v.a + v.rgb, s.a);
}`
    : `
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f { let ip = vec2i(pos.xy); let v = fx_up(ip, textureLoad(fx_depth, ip, 0)); return vec4f(v.rgb, 1.0 - v.a); }`
}
@fragment fn fm(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let ip = vec2i(pos.xy); return vec4f(1.0 - fx_up(ip, textureLoad(fx_depth, ip, 0)).a);
}
`;
