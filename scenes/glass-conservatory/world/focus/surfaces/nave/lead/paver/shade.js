import * as C from '../../../b/clayA-plan.js';
import * as M from './model.js';
const f = (v) => (+v).toFixed(5),
  v2 = (a, b) => `vec2f(${f(a)}, ${f(b)})`;
const dq = (e, [a, b]) => `(${f(a)} + ${f(b - a)} * ${e})`;
const { R, TS, U, FL } = M;
const X = (s) => s.replace(/\bbp(?=[A-Z])/g, 'srfNaveBrickP').replace(/\bBp(?=[A-Z])/g, 'SrfNaveBrickP');

export const LOOK = {
  gain: 1.42,
  occ: 1.25,
  sheen: 0.5,
  fill: 0.5,
  lean: 1.3,
  broad: 1.5,
  reach: 2.4,
  water: 0.5,
  basin: 1.0,
  form: 0,
};

export const depthOf = (k) => Math.min(k, 2);

export const common = (o) =>
  X(/* wgsl */ `
const bpU = ${f(U)};
fn bpK() -> f32 { return clamp(${o.K.k}, 0.0, 2.0); }
fn bpKnob(i: i32) -> f32 { ${[0, 1, 2, 3, 4, 5, 6].map((i) => `if (i == ${i}) { return ${o.K.d(i)}; }`).join(' ')} return 0.0; }
fn bpG(i: i32) -> f32 { return max(1.0 + bpKnob(i), 0.0); }
fn bpBold() -> f32 { return max(bpK() - 1.0, 0.0); }
fn bpD() -> f32 { return clamp(bpG(0) * bpK(), 0.0, 2.0); }
fn bpGrow(own: f32, d: f32) -> f32 {
  return select(1.0 + (d - 1.0) * (0.3 + 0.9 * smoothstep(6.0, 11.0, abs(own))), d, d <= 1.0);
}
fn bpGrid(p: vec2f) -> vec2f { let r = p - ${v2(C.OX, C.OZ)}; return vec2f(r.x + r.y, r.y - r.x) * 0.70710678; }
fn bpWorld(g: vec2f) -> vec2f { return vec2f(g.x - g.y, g.x + g.y) * 0.70710678; }
fn bpT(c: vec2i, i: i32) -> vec3f { return textureLoad(srfTex, c + vec2i(i * ${TS}, 0), ${o.L + 1}, 0).rgb; }
fn bpH(c: vec2i, i: i32) -> f32 { return textureLoad(srfTex, c + vec2i(i * ${TS}, 0), ${o.L}, 0).z; }
struct BpU { id: vec2f, dir: f32, c: vec2i, h: f32, t: vec2f, gap: f32, jd: f32, own: f32, g: f32, sink: f32 };

fn bpCell(g: vec2f) -> BpU {
  var u: BpU; let c = floor(g / bpU); let d = c.x - c.y; let m = d - 4.0 * floor(d / 4.0);
  u.dir = step(1.5, m); u.id = c - vec2f(select(0.0, 1.0, m > 0.5 && m < 1.5), select(0.0, 1.0, m > 1.5 && m < 2.5));
  u.c = clamp(vec2i(c) + 64, vec2i(0), vec2i(${TS - 1}));
  let D = bpD(); let a = bpT(u.c, 0); let b = bpT(u.c, 1);
  let own = ${dq('bpT(u.c, 2).z', R.own)}; u.g = bpGrow(own, D); u.own = own * u.g; u.sink = (${dq('a.x', R.h)} - own) * min(D, 1.0);
  u.h = ${dq('bpH(u.c, 1)', C.Q.h)} + u.sink + u.own;
  u.t = vec2f(${dq('bpH(u.c, 2)', C.Q.t)}, ${dq('bpH(u.c, 3)', C.Q.t)}) + vec2f(${dq('a.y', R.t)}, ${dq('a.z', R.t)}) * u.g;
  u.gap = ${f(C.GAP)}; u.jd = ${dq('b.y', R.jd)};
  return u;
}
fn bpSw(v: vec2f, dir: f32) -> vec2f { return select(v, v.yx, dir > 0.5); }
fn bpLoc(u: BpU, g: vec2f) -> vec2f { return bpSw(g - u.id * bpU, u.dir); }
fn bpOut(u: BpU, v: vec2f) -> vec2f { return bpWorld(bpSw(v, u.dir)); }
fn bpPlane(u: BpU, l: vec2f) -> f32 { return u.h + dot(u.t, l - vec2f(1.0, 0.5) * bpU) * 1000.0; }

fn bpBed(p: vec2f) -> vec4f {
  let q = clamp((p - ${v2(FL.x0, FL.z0)}) / ${v2(FL.x1 - FL.x0, FL.z1 - FL.z0)}, vec2f(0.0), vec2f(1.0));
  let uv = (${v2(M.MX, M.MY)} + q * ${v2(M.MW, M.MH)}) / 1024.0;
  let m = textureSampleLevel(srfTex, linSamp, uv, ${o.L + 1}, 0.0).rgb;
  return vec4f(${dq('m.x', R.g)}, ${dq('m.y', R.g)}, ${dq('m.z', R.bed)}, ${dq(`textureSampleLevel(srfTex, linSamp, uv, ${o.L}, 0.0).z`, R.st)});
}

fn bpRel(u: BpU, l: vec2f) -> f32 {
  let rel = (u.own + bpPlane(u, l) - u.h) * ${f(LOOK.water)} * bpG(6);
  return 8.0 * rel / sqrt(64.0 + rel * rel);
}
var<private> bpCur: BpU; var<private> bpBedC: vec4f; var<private> bpHas: f32;
fn bpWet(p: vec2f, old: f32) -> f32 {
  let k = saturate(bpK()); if (k <= 0.0) { return old; }
  let g = bpGrid(p); var u = bpCur; var bw = bpBedC.w;
  if (bpHas < 0.5) { u = bpCell(g); bw = bpBed(p).w; }
  let basin = clamp(bw / 14.0, -1.0, 1.0) * min(bpD(), 1.0);
  return mix(old, bpRel(u, bpLoc(u, g)) + basin * ${f(LOOK.basin)} * bpG(6), k);
}

fn bpPos(u: BpU, l: vec2f, inset: f32) -> vec2f {
  let q = clamp(l, vec2f(inset), vec2f(2.0, 1.0) * bpU - inset); return bpWorld(u.id * bpU + bpSw(q, u.dir)) + ${v2(C.OX, C.OZ)};
}
`);

export const body = () =>
  X(/* wgsl */ `
fn bpOcc(h: vec4f, d: vec4f) -> vec4f {
  let a = max(h, vec4f(0.0)) * 0.0045;
  return a / (a + max(d, vec4f(0.0)) + 0.004) * smoothstep(vec4f(2.0), vec4f(10.0), h);
}
fn bpMax(v: vec4f) -> f32 { return max(max(v.x, v.y), max(v.z, v.w)); }
fn bpFres(c: f32) -> f32 { let m = 1.0 - saturate(c); let m2 = m * m; return 0.03 + 0.97 * m2 * m2 * m; }

fn bpShade(s0: Surface, si: SurfaceIn, u: BpU, l: vec2f, p: vec2f, fp: f32, isFill: bool) -> Surface {
  var s = s0; let D = bpD();
  let K = saturate(bpK()); let bold = bpBold();
  let kO = bpG(2) * K * (1.0 + 0.4 * bold); let kS = bpG(3) * K * (1.0 + 0.5 * bold);
  let kH = bpG(4) * K * (1.0 + 0.4 * bold);
  let kF = bpG(2) * K * (1.0 + 0.3 * bold); let kJ = min(bpG(1), 2.0);
  let c3 = bpT(u.c, 3); let c4 = bpT(u.c, 4); let c5 = bpT(u.c, 5);
  let wear = c3.x; let free = c3.z;
  var sa = vec3f(${dq('c4.x', R.st)}, ${dq('c4.y', R.st)}, ${dq('c4.z', R.st)});
  var sb = vec3f(${dq('c5.x', R.st)}, ${dq('c5.y', R.st)}, ${dq('c5.z', R.st)});
  let ga = select(1.0 + (D - 1.0) * (0.3 + 1.2 * smoothstep(vec3f(8.0), vec3f(16.0), abs(sa))), vec3f(D), D <= 1.0);
  let gb3 = select(1.0 + (D - 1.0) * (0.3 + 1.2 * smoothstep(vec3f(8.0), vec3f(16.0), abs(sb))), vec3f(D), D <= 1.0);
  sa *= ga; sb *= gb3;
  let under = srfClayAS.hide;
  let bed = bpBedC;
  let V = si.v; let sun = F.sunDir.xyz;
  let S = vec2f(2.0, 1.0) * bpU; let cc = l - S * 0.5;
  let e2 = min(l, S - l) - u.gap; let e = min(e2.x, e2.y);
  let rsv = 1.0 - smoothstep(0.02, 0.08, fp);
  let far = smoothstep(5.5, 9.0, length(si.wp - F.camPos.xyz));
  let nb = tnoise4(p * 1.3 + 0.71) - 0.5;
  let hr = hash33(vec3f(u.id, 57.0));
  let top = smoothstep(0.6, 0.9, si.n.y);

  let mid = smoothstep(0.8 * bpU, 1.2 * bpU, l.x);
  let d4 = vec4f(l.x, S.x - l.x, l.y, S.y - l.y) + u.gap;
  let s4 = vec4f(sa.x, sa.y, mix(sa.z, sb.x, mid), mix(sb.y, sb.z, mid));
  let stepO = bpMax(bpOcc(s4, d4)) * free;

  let gb = bed.xy * min(D, 1.0);
  let gw = bpOut(u, u.t) * ${f(LOOK.lean)} + gb * ${f(LOOK.broad)};
  let n = norm_safe(s.n - vec3f(gw.x, 0.0, gw.y) * top);

  let deep = saturate((u.jd - 5.0) / 10.0) * kJ;
  let lane = saturate(wear * (0.9 + nb.y * 0.8)) * K;
  let sideK = select(select(hr.z, fract(hr.z * 7.3), cc.y > 0.0), select(fract(hr.x * 5.1), fract(hr.y * 9.7), cc.x > 0.0), e2.x < e2.y);
  let weight = clamp(0.6 + nb.x * 2.0 + (sideK - 0.5) * 1.0, 0.0, 1.3);
  let jw = max(fp * 0.4, 0.003);
  let joint = max((1.0 - smoothstep(-jw, jw + 0.004, e)) * rsv, 1.0 - top) * (1.0 - 0.3 * under);
  let lw = max(fp * 0.5, 0.006);
  let lip4 = (1.0 - smoothstep(vec4f(0.0), vec4f(lw * 1.5), max(d4 - 2.0 * u.gap, vec4f(0.0)))) * smoothstep(vec4f(4.0), vec4f(12.0), -s4);
  let lip = bpMax(lip4) * rsv * top * (1.0 - under) * free;

  var occ = max(joint * weight * (0.05 + 0.25 * deep + 0.12 * lane), stepO * 0.95);
  if (isFill) { occ = 0.15 * kJ + 0.2 * deep; }
  occ *= ${f(LOOK.occ)} * mix(1.0, 0.85, far);
  let hollow = clamp(-bed.w / 14.0, -1.0, 1.0) * min(D, 1.0);

  let key = normalize(vec2f(sun.x, sun.z) + vec2f(1e-4, 0.4));
  let fill = clamp(dot(-gw, key) * 1.3, -0.25, 0.25) * ${f(LOOK.fill)} * mix(1.0, 0.8, far);
  let bkey = normalize(key * 0.6 + normalize(V.xz + vec2f(1e-4, 0.0)) * 0.8);
  let form = (clamp(dot(-gb, bkey) * 8.0, -0.3, 0.3) - hollow * 0.12) * ${f(LOOK.form)} * kF;

  let nl = normalize(vec3f(-gw.x, 1.0, -gw.y));
  let fr = clamp(bpFres(dot(nl, V)) / bpFres(V.y), 0.5, 1.8);
  var sp = min((fr - 1.0) * 0.7 * mix(1.0, 0.7, far) * ${f(LOOK.sheen)} * kS, 0.45);
  sp = (1.0 + sp) * (1.0 - saturate(occ * 0.8 * kO)) - 1.0;

  var sh = 0.0;
  if (kH > 0.0 && sun.y > 0.05) {
    let ls = bpSw(vec2f(sun.x + sun.z, sun.z - sun.x) * 0.70710678, u.dir);
    let run = 0.001 / max(sun.y, 0.2) * ${f(LOOK.reach)};
    let toward = vec4f(max(-ls.x, 0.0), max(ls.x, 0.0), max(-ls.y, 0.0), max(ls.y, 0.0));
    let len = max(s4 - 2.0, vec4f(0.0)) * (0.8 + 0.4 * hr.z) * toward * run;
    let w = vec4f(0.003 + fp * 0.3);
    sh = bpMax((1.0 - smoothstep(len - w, len + w, d4)) * saturate(len / 0.006)) * mix(0.85, 0.6, far) * free;
  }

  var c = s.albedo;
  let dn = bpPlane(u, l) - (si.wp.y - ${f(C.BASE)}) * 1000.0;
  let side = max(1.0 - smoothstep(0.7, 0.93, si.n.y), smoothstep(6.5, 9.0, dn) * (1.0 - smoothstep(0.97, 0.995, si.n.y))) * select(1.0, 0.0, isFill);
  let below = saturate((dn - 6.0) / 16.0);
  let plain = bpT(u.c, 6) * ${f(R.col[1])} * mix(0.5, 0.32, below) * mix(1.0, 0.75, srfClayAS.sat);
  c = mix(c, plain, side);
  c *= clamp(1.0 + form + lip * 0.35 * min(kS, 1.8), 0.6, 1.6);
  c *= 1.0 - saturate(joint * weight * (0.15 * deep + 0.1 * lane) * min(kO, 1.5) + stepO * 0.25 * min(kO, 1.5));
  c *= 1.0 + bpKnob(5) * 0.1 + (${f(LOOK.gain - 1)} + 0.3 * bold) * K;
  let ind = -occ * 0.85 * kO + fill * kS * 0.8 * (1.0 - under) + 0.24 * min(kO, 1.6) + 0.1 * bold;
  s.albedo = max(c, vec3f(0.0));
  s.n = norm_safe(mix(mix(s.n, n, K * mix(1.0, 0.2, under)), norm_safe(si.n + vec3f(0.0, 0.6, 0.0)), side));
  s.roughness = mix(s.roughness, 0.85, side); s.model.x *= 1.0 - side; s.ao = mix(s.ao, 0.85, side);
  s.specular = mix(s.specular, 0.3, side);
  if (s.aux.w == 2.0) { s.aux.x *= 1.0 - side; s.aux.y *= 1.0 - side; s.aux.z = mix(s.aux.z, -0.5, side); }
  srfAdd(&s, max(sh, side * (0.25 + 0.3 * below)) * min(kH, 1.1) * mix(1.0, 0.6, under), clamp(mix(ind, 0.1 - 0.25 * below, side), -0.85, 1.0) * mix(1.0, 0.5, under), clamp(sp, -0.9, 0.8) * top);
  return s;
}
`);

export const main = (prev) =>
  X(/* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface {
  let fp = length(fwidth(si.wp.xz));
  var q = si; q.wp.y = clamp(si.wp.y, -0.012, 0.0);
  let t = si.uv.x - 100.0; let cd = floor(t * 0.5 + 0.01);
  q.uv.x = 50.0 + saturate(t - cd * 2.0);
  if (si.uv.y > 1.5 && si.uv.y < 2.5) { return ${prev}(q); }
  let isFill = si.uv.y > 3.5; if (isFill) { q.uv.y = 0.0; }
  let id = vec2f(floor(cd / 128.0), cd - 128.0 * floor(cd / 128.0)) - 64.0;
  let u = bpCell((id + 0.5) * bpU);
  let l = bpLoc(u, bpGrid(si.wp.xz));
  let a = bpPos(u, l, 0.001); q.wp = vec3f(a.x, q.wp.y, a.y);
  shadowRest = si.v * (-u.sink * 0.001 / max(si.v.y, 0.15));
  let held = bpT(u.c, 3).z < 0.02;
  bpCur = u; bpHas = 1.0; if (!held) { bpBedC = bpBed(a); }
  let s = ${prev}(q);
  if (fp <= 0.0 || held) { return s; }
  return bpShade(s, si, u, l, a, fp, isFill);
}
`);

const sub = (s, a, b, must = true) => {
  if (!s.includes(a)) {
    if (must) throw new Error('paver: anchor missing: ' + a.slice(0, 60));
    return s;
  }
  return s.replace(a, () => X(b));
};

export function water(src) {
  let s = sub(
    src,
    'var depth = broad - o.own - face + run;',
    'var depth = broad - bpWet(p, o.own + face) + run + (n.x * 1.2) * saturate(bpK());',
  );
  return s;
}

export function trim(src) {
  let s = src;
  const a = s.indexOf('if (gVary.x < -3.5 && si.n.y > 0.3 && dot(nfF.T, nfF.T) > 0.5) {'),
    b = s.indexOf('} else if (p.y >= ', a);
  if (a > 0 && b > a) s = s.slice(0, a) + 'if (false) {' + s.slice(b);
  const c = s.indexOf('if (pbK > 0.0 && pbFp > 0.0');
  if (c > 0) {
    let d = 0,
      i = s.indexOf('{', c);
    for (; i < s.length; i++) {
      if (s[i] === '{') d++;
      else if (s[i] === '}' && --d === 0) break;
    }
    s = s.slice(0, c) + s.slice(i + 1);
  }
  s = sub(
    s,
    'if (kR > 0.0 && mid > 0.0) { let run = ((toL * sun.xz)',
    'if (kR > 0.0 && mid > 0.0 && sunShadowCheap(si.wp + vec3f(0.0, 0.1, 0.0)) > 0.0) { let run = ((toL * sun.xz)',
    false,
  );
  return s;
}

export function film(src) {
  let s = water(src);
  const i = s.indexOf('fn srfClayAFilm(');
  if (i < 0) throw new Error('paver: no film');
  let t = s.slice(i);
  t = sub(
    t,
    'if (gap > 0.08 || gap < -0.03) { return vec4f(0.0); }',
    'if (gap > 0.08 + select(0.0, 0.03, bpK() > 0.0) || gap < -0.03 - select(0.0, 0.02, bpK() > 0.0)) { return vec4f(0.0); }',
  );
  t = sub(
    t,
    'let tw = srfClayAW(o.t, o.dir);',
    `var tw = srfClayAW(o.t, o.dir); var bpO = 1.0;
  if (bpK() > 0.0) { let g = bpGrid(p); let u = bpCell(g); let l = bpLoc(u, g); let e2 = min(l, vec2f(2.0, 1.0) * bpU - l) - u.gap;
    tw = mix(tw, bpOut(u, u.t) * 1.0 + bpBed(p).xy * min(bpD(), 1.0) * 1.5, saturate(bpK()));
    bpO = mix(1.0, 0.6 + 0.4 * smoothstep(-0.002, 0.015, min(e2.x, e2.y)), saturate(bpK() * bpG(2)) * (1.0 - 0.6 * o.hide)); }`,
  );
  t = sub(t, 'return vec4f(refl * a * 1.1, a);', 'return vec4f(refl * a * 1.1, a) * bpO;');
  return s.slice(0, i) + t;
}
