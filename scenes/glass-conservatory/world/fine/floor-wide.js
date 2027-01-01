const NEAR = {
  1028: [-0.5, -0.3, 0.5, 0.2],
  1029: [0.5, 0.4, 0.0, 0.6],
  1030: [-0.7, 0.1, 0.6, 0.3],
  1031: [0.6, 0.45, 0.1, 1.0],
  1032: [-0.55, -0.35, 0.7, 0.5, [0.8, 0.66, 0.8]],
  1033: [0.35, 0.35, 0.6, 1.0, [0.86, 0.74, 1.3]],
  1034: [0.4, -0.4, 0.3, 0.4],
  1035: [-0.25, -0.25, 0.6, 0.9, [0.5, 0.36, 1.3]],
  1036: [0.6, 0.3, 0.1, 0.6],
  1037: [-0.2, 0.1, 0.4, 0.7],
  1041: [0.5, 0.3, 0.2, 0.7],
  1042: [-0.6, -0.3, 0.6, 0.6, [0.7, 0.55, 1.3]],
  1043: [-0.3, 0.6, 0.5, 0.5],
  50: [0.5, 0.6, 0.2, 1.0, [0.55, 0.4, 1.3]],
  45: [-0.6, -0.4, 0.7, 0.6],
  42: [0.5, 0.2, 0.1, 0.8],
  35: [0.6, 0.7, 0.0, 1.0],
  41: [-0.5, 0.3, 0.6, 0.6],
  43: [0.4, -0.5, 0.2, 0.7],
};
const v4 = (a) => `vec4f(${a.map((v) => (+v).toFixed(3)).join(', ')})`;

export const WIDE_HELP = /* wgsl */ `
var<private> fwT: vec3f;
var<private> fwSp: f32;
var<private> fwSh: f32;
fn fwK(i: i32) -> f32 { return max(1.0 + ftK(i), 0.0) * max(1.0 + ftK(45), 0.0); }
struct FwF { a: vec4f, ck: vec3f };
fn fwFlag(id: f32, h: vec3f, h2: vec3f, sz: vec2f, cut: f32) -> FwF {
  let r = fract(h * vec3f(7.13, 5.71, 3.37) + h2.zxy * 11.3);
  var F = FwF(vec4f(r.x * 1.6 - 0.8, r.y * 2.0 - 1.0, saturate(r.z * 1.6 - 0.5), 0.5 + 0.5 * fract(r.x * 9.1 + r.z)), vec3f(0.25 + 0.5 * r.y, 0.25 + 0.5 * h2.x, select(0.0, 0.7 + 0.8 * r.z, fract(r.y * 13.7 + h.z) < 0.16 && min(sz.x, sz.y) > 0.35 && cut < 0.5)));
  switch i32(id) {
    ${Object.entries(NEAR)
      .map(
        ([id, a]) =>
          `    case ${id}: { F = FwF(${v4(a.slice(0, 4))}, ${a[4] ? `vec3f(${a[4].map((v) => v.toFixed(2)).join(', ')})` : 'vec3f(0.0)'}); }`,
      )
      .join('\n')}
    default: {}
  }
  return F;
}
fn fwJag(t: f32, s: f32) -> f32 { let i = floor(t); return mix(hash11(i + s), hash11(i + 1.0 + s), t - i) - 0.5; }

fn fwCrack(l: vec2f, sz: vec2f, ck: vec3f, id: f32) -> vec4f {
  if (ck.z <= 0.0) { return vec4f(1.0, 0.0, 1.0, 0.0); }
  let sw = sz.y > sz.x; let q = select(l, l.yx, sw); let s = select(sz, sz.yx, sw);
  let t = q.y / s.y; let sd = fract(id * 0.618) * 90.0;
  let x = mix(ck.x, ck.y, t) * s.x + fwJag(q.y / 0.17, sd) * 0.07 + fwJag(q.y / 0.06, sd + 7.0) * 0.022 + fwJag(q.y / 0.02, sd + 5.0) * 0.008 + fwJag(q.y / 0.006, sd + 3.0) * 0.003;
  var d = q.x - x; var open = 1.0 - smoothstep(ck.z * 0.6, ck.z, t);
  let tb = t - 0.4;
  if (tb > 0.0) {
    let xb = mix(ck.x, ck.y, 0.4) * s.x + fwJag(0.4 * s.y / 0.17, sd) * 0.07 + fwJag(0.4 * s.y / 0.06, sd + 7.0) * 0.022 + tb * s.y * 1.1 + fwJag(q.y / 0.05, sd + 11.0) * 0.02 + fwJag(q.y / 0.012, sd + 13.0) * 0.006;
    let db = (q.x - xb) * 0.67; let ob = 0.7 * (1.0 - smoothstep(0.15, 0.4, tb));
    if (abs(db) < abs(d) && ob > 0.0) { d = db; open = ob; } }
  return vec4f(d, open, select(vec2f(1.0, 0.0), vec2f(0.0, 1.0), sw));
}
`;

export const WIDE_PRE = /* wgsl */ `
let fwOn = ftG(0).x;
let fwF = fwFlag(o.id, o.h, o.h2, o.sz, hasCut);
let fwFar = smoothstep(0.0003, 0.0012, fF);
let fwGrain = log2(clamp(luma(fS.color), 0.6, 1.5));
let fwS = fwOn * mix(0.5, 1.0, fwFar) * (1.0 - 0.5 * hfC);
let fwE = max(min(E.x, min(fCe.x, fCe.y) + 0.05), 0.0);
let fwN = (tnoise4(l * 1.3 + o.off * 1.7) - 0.5) * 2.5;

let fwBq = select(l, l.yx, o.sz.y > o.sz.x);
let fwBed = (tnoise4(fwBq * vec2f(0.7, 3.2) + fwN.xy * 0.06 + o.off * 0.7) - 0.5) * 2.5;
let fwN2 = (tnoise4(l * 3.3 + o.off.yx * 2.3) - 0.5) * 2.5;
let fwCk = fwCrack(l, o.sz, fwF.ck, o.id);
let fwCd = abs(fwCk.x) + (1.0 - fwCk.y) * 0.03;
let fwCw = (0.0016 + 0.0045 * fwFar) * (0.5 + 1.3 * saturate(fwJag((l.x + l.y) / 0.07, o.id) * 1.6 + 0.5)) * fwCk.y * (1.0 + 0.8 * (1.0 - smoothstep(0.0, 0.08, fwE)));
let fwCa = max(fp * 0.7, 0.0008);
let fwCr = (1.0 - smoothstep(fwCw - fwCa, fwCw + fwCa, fwCd)) * saturate(fwCw * 3.0 / (fwCa + fwCw)) * saturate(fwK(43)) * fwOn * step(0.001, fwCk.y);
let fwCh = (1.0 - smoothstep(0.0, 0.035 + fwN2.y * 0.02, fwCd)) * fwCk.y * saturate(fwK(43)) * fwOn;

let fwU = (l / o.sz - 0.5 - o.dishC * 0.6) * 2.0 + fwN.xy * 0.5;
let fwWear = smoothstep(0.25, 0.7, exp(-dot(fwU, fwU) * 2.0) + fwN2.z * 0.15 + fwN.y * 0.1 * fwFar) * fwF.a.w * (0.6 + 0.4 * saturate(A.x * 1.5));

let fwLow = dot(l / o.sz - 0.5, select(normalize(o.h2.xy - 0.5 + 1e-3), normalize(vec2f(0.9, 0.45)), o.id == 1033.0)) * 2.0;
let fwDv = fwF.a.z * 1.1 - 0.62 + fwLow * 0.6 + fwN.z * 0.7 + fwN2.w * 0.25 + (1.0 - smoothstep(0.0, 0.12, fwE)) * 0.3 - fwWear * 0.5 + fwCh * 0.3;
let fwDamp = smoothstep(-0.1 - 0.06 * (1.0 - fwFar), 0.2 + 0.06 * (1.0 - fwFar), fwDv + fwBed.x * 0.2 - fwBed.z * 0.15 * fwFar) * (1.0 - 0.6 * hfC);
`;

export const WIDE_COL = /* wgsl */ `
var fwTone = vec3f(0.0);
if (fwOn > 0.0) {
  let kt = fwK(40) * fwS * mix(0.6, 0.8, wg); let kd2 = fwK(41) * fwS * 0.8; let kw = fwK(42) * fwS * 0.8;
  var tone = (fwF.a.x * 1.3 + (fwN.w * 0.4 + fwLow * 0.2) * 0.8 + fwBed.y * 0.45 * (1.0 - 0.6 * fwWear)) * kt + (fwWear - 0.3) * 1.5 * kw + mix(0.0, 0.25, wg) * fwS + mix(0.0, 0.3, wg) * (1.0 - fwFar) + mix(0.2, 0.45, wg) * (1.0 - smoothstep(0.0002, 0.0006, fF)) + ftK(46);
  tone += sign(fwCk.x) * 0.3 * fwCk.y * saturate(fwK(43)) * fwS;
  tone += (0.3 - fwDamp) * 1.6 * kd2 - 0.5 * fwCh;
  let warm = (fwF.a.y + fwN.x * 0.5) * kt * (1.0 - 0.5 * fwWear);
  fwTone = vec3f(tone) + vec3f(0.3, 0.04, -0.36) * warm + vec3f(-0.04, 0.0, 0.02) * fwDamp * kd2;
  fwSp = (0.5 * fwDamp * kd2 + 0.2 * fwWear * kw) * (1.0 - 0.5 * pool);
  g += fwCk.zw * sign(fwCk.x) * 0.08 * fwCk.y * fwOn;
  g += fwCk.zw * sign(fwCk.x) * 0.6 * (1.0 - smoothstep(fwCw, fwCw + 0.012, fwCd)) * fwCk.y * fwOn;
}
`;

export const WIDE_MOSS = /* wgsl */ `
if (fwOn > 0.0) {
  let km = fwK(44) * 0.85 * mix(0.45, 1.0, fwFar) * mix(0.7, 1.0, wg);
  let cn = tnoise4(p * 0.4 + 0.21);
  let mass = smoothstep(0.4, 0.6, (cn.x - 0.5) * 2.0 + 0.5 + (B.x - 0.3) * 0.3 + (fwF.a.z - 0.4) * 0.15 - A.x * 0.1 + corner * 0.12);
  let reachM = (0.025 + 0.19 * mass * mass) * km * (0.6 + 0.8 * cn.y);
  if (fwE < reachM * 1.7 + 0.02 && km > 0.0) {
    fM = flMoss(p, fF);
    let rk = select(Cv.z, fM.extra / max(fM.k, 1e-3), fM.k > 0.3);
    let v = (1.0 - fwE / max(reachM, 0.01)) * 0.9 - (rk - 0.5) * mix(2.4, 1.6, fwFar) - flFine * 1.6 + (Cv.z - 0.5) * 0.6 + fwN2.x * 0.3 - 0.25;
    let soft = 0.08 + min(fp, 0.01) * 16.0;
    let keep = fRest3 * (1.0 - 0.8 * select(isCut, j8FlagsCut, fxFlagsOn)) * fwOn;
    let m = smoothstep(-soft, soft, v) * smoothstep(0.0, 0.25, mass) * (1.0 - smoothstep(0.13, 0.2, fwE)) * keep;
    moss = max(moss, m);
    fwFringe = smoothstep(-0.5, 0.0, v) * mass * keep * dry * (1.0 - smoothstep(0.1, 0.2, fwE));
  }
  moss = max(moss, smoothstep(0.5, 0.8, fwCh + fwN2.z * 0.3) * smoothstep(0.45, 0.6, cn.z) * (1.0 - smoothstep(0.05, 0.2, fwE)));
}
`;

export const WIDE_POST = /* wgsl */ `
if (fwOn > 0.0) {
  let bare = (1.0 - max(max(moss, joint), flUnder.x)) * mix(0.4, 1.0, dry) * (1.0 - 0.6 * fChip);
  var t = fwTone * bare + vec3f(-0.45, -0.4, -0.55) * fwFringe * bare;
  let lipC = (1.0 - smoothstep(fwCw, fwCw + 0.01 + fp, fwCd)) * (1.0 - fwCr) * fwCk.y * step(0.0, fwCk.x) * saturate(fwK(43)) * fwOn;
  t += 0.9 * lipC * bare;
  let mk2 = max(moss, flUnder.x) * fFar * fM.k * fwOn;
  if (mk2 > 0.0) {
    let cu = clamp(log2(max(luma(fM.color), 0.2)), -1.2, 1.0);
    let age = smoothstep(0.0, 0.8, fwN.y + fwN2.w * 0.5);
    t += (vec3f(cu * 0.7) + vec3f(0.08, -0.06, 0.15) + vec3f(0.15, -0.06, -0.05) * age) * mk2;
  }
  let nearG = 1.0 - smoothstep(0.002, 0.0045, fF);
  t += fwGrain * 0.8 * bare * (1.0 - nearG);
  let gr = clamp(log2(clamp(luma(fS.color), 0.5, 1.8)) - (flW - 0.35) * 0.15, -0.8, 0.6);
  let grK = nearG * (1.0 - max(max(moss, joint), flUnder.x)) * (1.0 - 0.5 * fChip) * (1.0 - 0.6 * soil) * mix(0.5, 0.8, smoothstep(0.0003, 0.0009, fF));
  let grT = (gr * 1.2 + mix(-0.4, 0.2, wg)) * grK;
  fwSh = floorShade(fS.slope * 1.2) * 1.1 * grK * (1.0 - fwCr);
  t = mix(t, vec3f(-2.4, -2.5, -2.7) * mix(0.8, 1.0, fwFar), fwCr * (1.0 - moss));
  fwT = clamp(t, vec3f(-4.0), vec3f(2.0)) + clamp(grT, -0.7, mix(0.35, 0.6, wg)) * (1.0 - fwCr) + 1e-4;
  fwSp *= bare * (1.0 - fwCr);
}
`;

export const WIDE_LIT =
  'if (fwT.g != 0.0) { let k = exp2(fwT * 0.8 + fwSh * 0.35); col *= exp2((min(fwT, vec3f(0.0)) * 1.4 + max(fwT, vec3f(0.0)) * 0.8 + fwSh) * (1.0 + ftK(47))); am.ind *= k; am.sp *= exp2(fwT * 0.5) * (1.0 + fwSp); am.alb = vec4f(saturate(am.alb.rgb * sqrt(k)), am.alb.a); }';
