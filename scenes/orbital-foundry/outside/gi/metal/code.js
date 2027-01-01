export const FW = 448,
  FH = 176,
  FINE = 8,
  HEAD = FINE + (FW * FH) / 2;
export const traceCode = ({ own, env, crew }) => /* wgsl */ `
@group(1) @binding(0) var<storage, read_write> gmOutB: array<vec4u>;
@group(1) @binding(1) var<storage, read> gmData: array<vec4f>;
@group(1) @binding(2) var<storage, read> giCrewData: array<vec4f>;
@group(1) @binding(3) var<storage, read> gmOwn: array<u32>;
@group(1) @binding(4) var<storage, read> giData: array<vec4f>;
${own}
${env}
${crew}
fn gmH(i: i32) -> vec4f { return bitcast<vec4f>(gmOutB[i]); }
fn gmKind(inst: u32, part: u32) -> u32 {
if (inst == 0u || part == 0u || inst > gmOwn[0]) { return 0u; }
let b = 1u + (inst - 1u) * 3u; let first = gmOwn[b]; let n = gmOwn[b + 1u];
if (n == 0u || part < first || part >= first + n) { return 0u; }
return gmOwn[gmOwn[b + 2u] + part - first];
}
fn gmPack(a: vec4f, b: vec4f) -> vec4u { return vec4u(pack2x16float(a.xy), pack2x16float(a.zw), pack2x16float(b.xy), pack2x16float(b.zw)); }
@compute @workgroup_size(8, 8) fn giMetalTrace(@builtin(global_invocation_id) gid: vec3u) {
let H = gmH(0); let sz = vec2i(H.xy); let c = vec2i(gid.xy); if (any(c >= sz)) { return; }
let st = i32(H.z); let o = ${HEAD}u + u32(c.y * sz.x + c.x) * 2u;
let lim = vec2i(OF.res.xy) - 1;
var px = min(c * st + st / 2, lim); var found = false;
for (var k = 0; k < 5; k++) {
var q = px; if (k > 0) { q = min(c * st + vec2i((k - 1) & 1, (k - 1) >> 1u) * (st - 1), lim); }
let S = textureLoad(gt_source, q, 0);
if (gmKind(S.a, S.r) != 0u) { px = q; found = true; break; }
}
let d = g_depth(px);
if (!found || d > 1e8) { gmOutB[o + 1u] = vec4u(0u); return; }
let pc = g_pos(px); let p = pc + OF.cam.xyz; let K4 = gmH(4);
var n = normalize(textureLoad(gt_normal, px, 0).xyz + vec3f(0, 1e-9, 0));
let rad = vec3f(0, normalize(p.yz + vec2f(1e-5, 0)));
if (dot(n, rad) > 0.8) { n = rad; }
var R = reflect(normalize(pc), n); let rn = dot(R, n); if (rn < 0.05) { R = normalize(R + n * (0.05 - rn)); }
let q = p + n * 0.02;
let s = gmLook(q, n, R);
let cap = gmH(6).x; var irr = min(max(giIrr(p, n), vec3f(0)), vec3f(0.3 * cap)); var bnc = max(irr - s.sky, vec3f(0));
if (cap > 1.0) { bnc /= 1.0 + max(bnc.r, max(bnc.g, bnc.b)) / (0.08 * cap); } else { bnc = min(bnc, vec3f(0.08)); }
let vis = mix(s.open, saturate(giOpen(p, n)), 0.5);
let m = gmMovers(q, n, R, K4.x, K4.w);
let Y = vec3f(0.2126, 0.7152, 0.0722); let cl = vec3f(8.0);
let ad = clamp(m.add, vec3f(0), cl); irr = clamp(irr * m.thru + ad, vec3f(0), cl);
gmOutB[o] = gmPack(vec4f(clamp(m.col, vec3f(0), cl) * m.cov, m.cov), vec4f(clamp(bnc, vec3f(0), cl), vis));
gmOutB[o + 1u] = gmPack(vec4f(min(d, 6e4), 1.0 - m.thru, dot(ad, vec3f(0.3333)), m.shd), vec4f(irr, 0));
}`;
export const steelCode = /* wgsl */ `
@group(1) @binding(9) var<storage, read> giMetalB: array<vec4u>;
fn giMetalH(i: i32) -> vec4f { return bitcast<vec4f>(giMetalB[i]); }
fn giMetalU(a: vec2u) -> vec4f { return vec4f(unpack2x16float(a.x), unpack2x16float(a.y)); }
var<private> giMetalF: vec4f;
var<private> giMetalD: f32;
fn giMetalFine(p: vec3f, R: vec3f) -> vec3f {
let f = (vec2f(p.x, atan2(p.z, p.y) * 4.5) - vec2f(4.6, 2.2)) / 0.025 - 0.5;
if (any(f < vec2f(0)) || f.x >= ${FW - 1}.0 || f.y >= ${FH - 1}.0) { return vec3f(1, 1, 0); }
let i = vec2i(f); let u = fract(f); var a = vec4f(0); var b = vec4f(0);
for (var k = 0; k < 4; k++) {
let c = vec2i(k & 1, k >> 1u); let w = mix(1.0 - u.x, u.x, f32(c.x)) * mix(1.0 - u.y, u.y, f32(c.y));
let j = (i.y + c.y) * ${FW} + i.x + c.x; let r = giMetalB[${FINE} + j / 2]; let v = select(r.xy, r.zw, (j & 1) == 1);
a += unpack4x8unorm(v.x) * w; b += unpack4x8unorm(v.y) * w;
}
let n = normalize(p.yz); let l = vec2f(R.x, dot(R.yz, vec2f(-n.y, n.x))); let l2 = l * l;
let dir = select(b.y, b.x, l.x > 0.0) * l2.x + select(b.w, b.z, l.y > 0.0) * l2.y;
return vec3f(a.x, dir + a.x * max(1.0 - l2.x - l2.y, 0.0), a.y * 0.25);
}
//                   
fn giMetalSteel(es: vec3f, px: vec2i, d: f32, p: vec3f, R: vec3f, lvl: f32, flat: f32, sv0: f32, facing: f32) -> vec3f {
giMetalF = vec4f(0); giMetalD = 0.0;
let H = giMetalH(0); if (H.w < 0.5) { return es; }
let sz = vec2i(H.xy); let f = (vec2f(px) - floor(H.z * 0.5)) / H.z; let c0 = vec2i(floor(f)); let t = f - floor(f);
let itol = 1.0 / (0.03 + d * 0.01 * H.z);
var a = vec4f(0); var b = vec4f(0); var m = vec4f(0); var irr = vec4f(0); var ws = 0.0;
for (var k = 0; k < 4; k++) {
let oc = vec2i(k & 1, k >> 1u); let c = clamp(c0 + oc, vec2i(0), sz - 1); let i = ${HEAD} + (c.y * sz.x + c.x) * 2;
let g = giMetalB[i + 1]; if (g.x == 0u) { continue; }
let mm = giMetalU(g.xy); let pl = (mm.x - d) * itol; let pl2 = pl * pl;
let w = (mix(1.0 - t.x, t.x, f32(oc.x)) * mix(1.0 - t.y, t.y, f32(oc.y)) + 0.02) / (1.0 + pl2 * pl2) + 1e-6;
let r = giMetalB[i]; a += giMetalU(r.xy) * w; b += giMetalU(r.zw) * w; m += mm * w; irr += giMetalU(g.zw) * w; ws += w;
}
if (ws <= 0.0) { return es; }
a /= ws; b /= ws; m /= ws; irr /= ws;
let A = giMetalH(1); let B = giMetalH(2); let X = giMetalH(3); let Z = giMetalH(5); let K = giMetalH(4);
giMetalF = vec4f(irr.rgb * B.z, 1.0);
let fc = mix(vec3f(1, 1, 0), giMetalFine(p, R), flat);
let near = 1.0 - Z.w * (1.0 - exp(-Z.x * (1.0 - saturate(mix(fc.x, fc.y, Z.y)))));
giMetalD = m.w * K.y * facing;
var sv = sv0;
if (a.w + m.y > 0.01 && facing > 0.0) {
let rr = OF.res.y * 0.035; var acc = sv0;
for (var i = 0; i < 8; i++) { let an = f32(i) * 2.4; let o = vec2f(cos(an), sin(an)) * rr * (0.4 + 0.08 * f32(i));
acc += textureLoad(smSh, clamp(px + vec2i(o), vec2i(0), vec2i(OF.res.xy) - 1), 0).x; }
sv = mix(1.0, acc / 9.0, facing);
}
let sh = mix(X.y, 1.0, min(sv, 1.0 - giMetalD));
var e = es * (mix(1.0, clamp(b.w / B.w, K.z, 1.05), A.x) * near * B.x) + b.rgb * (A.y * B.z * sh * near);
e += es * vec3f(1.0, 0.72, 0.38) * (fc.z * Z.z);
let g = A.z * B.z * sh; let e0 = e;
e = e * (1.0 - min(m.y * X.x, X.z)) + vec3f(m.z * g * min(X.x, 0.6));
let cov = min(saturate(a.w * A.w), X.w);
e = e * (1.0 - cov) + a.rgb / max(a.w, 1e-5) * (g * cov);
let up = max(dot(e - e0, vec3f(0.2126, 0.7152, 0.0722)), 0.0);
return mix(e0, e, 1.0 / (1.0 + up / (lvl * B.y + 1e-4)));
}
fn giMetalSv(sv: f32) -> f32 { return min(sv, 1.0 - giMetalD); }
fn giMetalFill(f: vec3f) -> vec3f { return select(f, giMetalF.rgb, giMetalF.w > 0.5); }
`;

const re = (s) =>
  new RegExp(
    s
      .trim()
      .split(/\s+/)
      .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('\\s*'),
  );
export function steelRewrite(src) {
  let c = src;
  const at = (s, from = 0) => {
    const m = re(s).exec(c.slice(from));
    if (!m) throw new Error('gi metal: no ' + s);
    return [from + m.index, from + m.index + m[0].length];
  };
  const cut = (a, b, to) => {
    const [i] = at(a),
      [j] = at(b, i);
    c = c.slice(0, i) + to + '\n' + c.slice(j);
  };
  const stub = (head, body) => {
    const [, i] = at(head);
    c = c.slice(0, i) + ' ' + body + ' }' + c.slice(c.indexOf('\n}', i) + 2);
  };
  stub('fn castAlong(o: vec3f, d: vec3f, px: f32, grow: f32, soft: f32) -> f32 {', 'return 0.0;');
  stub(
    'fn nearby(o0: vec3f, d0: vec3f, up: vec3f, sig: f32, px: f32, v: vec3f, n0: vec3f, dev: vec3f) -> NB {',
    'return NB(vec4f(0), -1.0);',
  );
  cut(
    'if (hull && V(1).z > 0.0 && facing > 0.0',
    'var f0 = mix(vec3f(g.f0), g.albedo, g.metal);',
    'let ao = g.occl; var occN = 0.0;\nes = giMetalSteel(es, px, d, wp, R, A.y, select(0.0, 1.0 - geo, hull), sv, facing);\nsv = giMetalSv(sv);',
  );
  const [i, j] = at('let fillE = V(11).rgb * full');
  const k = c.indexOf(';', j);
  c = c.slice(0, i) + 'let fillE = giMetalFill(' + c.slice(c.indexOf('=', i) + 1, k) + ')' + c.slice(k);
  cut('let dbg = i32(V(7).w); if (dbg == 11)', 'textureStore(smOut, px,', '');
  return steelCode + c;
}
