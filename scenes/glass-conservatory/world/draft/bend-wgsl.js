import { MW, MK, MH, BLOOP, LLOOP } from '../anim/table.js';
import { ORGANS } from '../anim/organs.js';
import { SHELTERS } from '../plan/wind.js';
import { EXTRA_WGSL } from './follow/wgsl.js';

const f = (v) => (+v).toFixed(4);
const row = (r) => `((${r}) + 0.5) / ${MH}.0`;

const LEG = [
  [3, 0.07, 0.34, 0.2, 0],
  [0, 0.11, 0.35, 0.3, 0],
  [2, 0.2, 0.12, 0.45, 3],
  [3, 0.09, 0.25, 0.22, 4],
  [3, 0.08, 0.12, 0.18, 4],
  [3, 0.06, 0.22, 0.15, 1],
  [0, 0.09, 0.29, 0.18, 1],
  [0, 0.11, 0.25, 0.2, 1],
  [1, 0.17, 0.4, 0.25, 1],
  [1, 0.2, 0.39, 0.3, 1],
  [1, 0.2, 0.4, 0.3, 1],
  [3, 0.1, 0.22, 0.2, 2],
  [0, 0.15, 0.32, 0.32, 0],
  [0, 0.22, 0.42, 0.4, 0],
  [1, 0.26, 0.44, 0.45, 0],
  [0, 0.07, 0.16, 0.2, 0],
];
const arr = (n, g) =>
  `var<private> ${n}: array<vec4f, 16> = array<vec4f, 16>(${LEG.map((l, k) => `vec4f(${g(l, k).map(f).join(', ')})`).join(', ')});`;

const KIND = [
  [0, 0.2, -1, 1.0],
  [0, 0.1, -1, 0.5],
  [3, 0.14, -0.6, 0.8],
  [2, 0.22, 1, 0.5],
  [3, 0.12, -1, 0.6],
  [3, 0.1, -0.5, 0.6],
  [2, 0.15, 0.6, 0.5],
  [0, 0.1, -1, 0.4],
];

const TURN = [0.36, 0.32, 0.4, 0.4, 0.24, 0.3, 0.2, 0.15];
const karr = `var<private> DKIND: array<vec4f, 8> = array<vec4f, 8>(${KIND.map((l) => `vec4f(${l.map(f).join(', ')})`).join(', ')});
var<private> DTURN: array<f32, 8> = array<f32, 8>(${TURN.map(f).join(', ')});`;

export const HUSH = (SHELTERS || [])
  .slice(0, 2)
  .map(([x, z, a, b]) => [x, z, Math.min(a, 0.7), Math.min(b, Math.min(a, 0.7) + 0.9)]);
export const hushWgsl = (name, comp) => `fn ${name}(p: vec3f) -> f32 { var h = 1.0;
${HUSH.map(([x, z, a, b], i) => `  h = min(h, mix(1.0, mix(0.06, 1.0, smoothstep(${f(a)}, ${f(b)}, distance(p.xz, vec2f(${f(x)}, ${f(z)})))), animAir.dC.${'zw'[i]}));`).join('\n')}
  return h; }`;

export const SHAPE_WGSL = (pre) => /* wgsl */ `
${hushWgsl(pre + 'Hush')}
fn ${pre}Tone() -> f32 { return 1.0 - animAir.dH.w; }
fn ${pre}Ceil(v: f32, top: f32) -> f32 { return v / sqrt(sqrt(1.0 + (v * v / (top * top)) * (v * v / (top * top)))); }

fn ${pre}View(p: vec3f) -> vec2f {
  let E = animAir.dB; let fh = max(distance(p, E.xyz), 0.5) * E.w;
  let k = clamp(pow(fh / 5.0, animAir.dD.x), 0.25, 2.4) * animAir.dC.y;
  return vec2f(k, max(animAir.dC.x * fh, 0.002));
}

fn ${pre}Wake(act: f32, thr: f32) -> f32 {
  let k = animAir.dG.w; return mix(1.0, 0.4 + 0.6 * smoothstep(0.05 + 0.4 * thr, 0.35 + 0.5 * thr, act), k);
}
fn ${pre}Noise(p: vec3f) -> f32 {
  return sin(dot(p, vec3f(2.9, 1.7, -2.3))) * 0.6 + sin(dot(p, vec3f(-1.9, 3.1, 3.7)) + 1.3) * 0.4;
}
`;

export const BEND_WGSL = /* wgsl */ `
var<private> wBack: vec3f;
var<private> wLeaf: vec3f;
var<private> wRoot: vec4f;
var<private> wM0: vec4f; var<private> wM1: vec4f; var<private> wM2: vec4f; var<private> wHasM: f32;
${arr('DLEG', (l, k) => [l[0], l[1], 1 / l[2], l[3]])}
${arr('DLEG2', (l, k) => [ORGANS[k][0], KIND[l[4]][2], KIND[l[4]][3], Math.min(3, Math.floor(Math.max(0, ORGANS[k][4] - 1.5) / 0.8)) + 0.5])}
${karr}
${SHAPE_WGSL('d')}
fn gustAge(wp: vec3f, t: f32) -> f32 { return t - F.gustA.z - dot(wp.xz - F.gustA.xy, F.wind.xy) / F.gustA.w; }
fn wReach(p: vec3f, o: vec3f, d: vec3f, g: vec4f) -> vec4f {
  let r = p - o; let s = dot(r, d); let lat = r - d * s; let ll = length(lat);
  let ex = max(ll - g.w, 0.0); let al = max(s, 0.0); let dist = sqrt(al * al + ex * ex);
  let ch = g.z - 4.0 * step(2.0, g.z); let q = dist * g.y;
  let cone = smoothstep(ch, mix(ch, 1.0, 0.6), select(1.0, al / max(dist, 1e-4), dist > 1e-4));
  let k = g.x * exp(-q) * (1.0 - smoothstep(2.0, 3.0, q)) * cone * smoothstep(-g.w, 0.0, s);
  return vec4f(normalize(d * (al + g.w) + lat * (ex / max(ll, 1e-6)) + vec3f(0.0, 1e-5, 0.0)) * k, dist);
}
fn airGust(wp: vec3f, t: f32) -> f32 { return saturate(draftFlow(wp, t).w); }
fn dRow(u: f32, r: f32) -> vec4f { return spdTabWrap(vec2f(u, ${row('r')})); }
${EXTRA_WGSL}

fn dRot(v: vec3f, k: vec3f, ang: f32) -> vec3f {
  let c = cos(ang); let sn = sin(ang); return v * c + cross(k, v) * sn + k * (dot(k, v) * (1.0 - c));
}
fn dX(p: vec3f) -> vec3f { return vec3f(dot(wM0, vec4f(p, 1.0)), dot(wM1, vec4f(p, 1.0)), dot(wM2, vec4f(p, 1.0))); }
fn dD(p: vec3f) -> vec3f { return vec3f(dot(wM0.xyz, p), dot(wM1.xyz, p), dot(wM2.xyz, p)); }

var<private> dFv: vec3f; var<private> dFn: vec3f;
fn dFlutter(wz: f32, act: f32, t: f32, h1: f32, h2: f32, band: f32, big: f32, dir: vec3f, view: vec2f, still: f32) -> vec3f {
  dFv = vec3f(0.0); dFn = vec3f(0.0);
  if (wz <= 0.0 || draftCast > 0.5) { return vec3f(0.0); }
  let lz = fract(vExtra.z) * 97.0;
  let l1 = fract(lz * 0.7311 + h1); let l2 = fract(lz * 0.3793 + h2 + 0.37);
  let wake = smoothstep(0.15 + 0.6 * l2, 0.55 + 0.7 * l2, act) * (0.35 + 0.65 * step(0.5, fract(l1 * 3.7)));
  let lone = smoothstep(0.6, 1.0, sin(t * (0.5 + 0.6 * l2) + l1 * 50.0)) * step(0.8, fract(l1 * 5.3)) * 0.4 * animAir.dA.w;
  let fa = (wake + lone) * animAir.dA.z * (0.6 + 0.8 * l1) * still;
  if (fa <= 0.01) { return vec3f(0.0); }
  let bd = clamp(floor(band + (l2 - 0.5) * 1.2), 0.0, 2.0); let lr = ${5 * MK}.0 + bd * 4.0 + floor(l1 * 3.99);
  let sp = (0.85 + 0.3 * l2) / ${f(LLOOP)};
  let q = dRow(t * sp + l1 * 7.0, lr);
  let fa2 = dCeil(0.05 * min(wz * 1.6 + 0.03 * saturate(wz * 20.0), 0.6) * min(fa, 1.2) * big * clamp(view.x, 0.4, 1.5), view.y * (0.07 / max(animAir.dC.x / 0.03, 0.5)));
  let side = vec3f(-dir.z, 0.0, dir.x);
  let nn = vec3f(0.0, 0.75, 0.0) + dir * 0.5 + side * (l2 - 0.5);
  let vs = fa2 * sp * ${f(LLOOP)};
  var o = nn * (q.x * fa2); dFv = nn * (q.z * vs);
  if (wLeaf.z > 0.0) {
    o += vN * (wLeaf.x * q.y * fa2 * 1.1); dFv += vN * (wLeaf.x * q.w * vs * 1.1);
    let tw = saturate(wz * 6.0) * min(fa, 1.2) * 0.22;
    dFn = side * (q.y * tw) + dir * (q.x * tw * 0.8);
  }
  return o;
}

var<private> dAct: f32; var<private> dDir: vec3f; var<private> dVw: vec2f; var<private> dStill: f32;
var<private> dH: vec2f; var<private> dL: f32; var<private> dK: u32;

fn dProf(kind: u32, s: f32, bend: f32) -> f32 {
  if (kind == 1u) { return smoothstep(0.0, max(bend, 0.2) + 0.1, s) * 0.85 + 0.15 * s; }
  if (kind == 3u) { return 0.8 + 0.2 * s; }
  if (kind == 4u || kind == 7u) { return 0.6 + 0.4 * s; }
  if (kind == 0u) { return 0.4 + 0.6 * s * (1.4 - 0.4 * s); }
  return 0.5 + 0.5 * s;
}
fn dDt() -> f32 { return clamp(F.camPos.w - F.gustB.x, 0.0, 0.05); }

fn dShape(tip0: vec3f, D: vec3f, nrm: vec3f, sideD: vec3f, h2: f32, lean: f32) -> vec3f {
  let al = dot(tip0, D);
  let p = tip0 - D * al;
  let q = cross(D, p);
  let turn = (h2 - 0.5) * 0.9 * lean;
  let lift = select(0.75, -0.5, h2 > 0.6) * (1.0 - abs(D.y));
  let sway = select(0.6, -0.6, h2 > 0.5) * abs(D.y);
  return p * cos(turn) + q * sin(turn) + nrm * (al * lift) + sideD * (al * sway);
}

fn dPose(r: vec3f, D: vec3f, sideD: vec3f, tip: vec3f, L: f32, pr: f32, twk: f32, shade: f32) -> vec3f {
  let tl = length(tip); var o = vec3f(0.0);
  if (tl > 1e-6) {
    let ax = cross(D, tip / tl);
    let ang = min(tl / L, 0.7) * pr;
    o = dRot(r, ax, ang) - r;
    if (shade > 0.0) { vN = dRot(vN, ax, ang * shade); }
  }
  let tw = clamp((dot(tip, sideD) / L) * twk, -0.5, 0.5);
  if (abs(tw) > 1e-4) { o = dRot(r + o, D, tw) - r; if (shade > 0.0) { vN = dRot(vN, D, tw * shade); } }
  return o;
}
var<private> dBack: vec3f;
fn dOne(id: i32, wp: vec3f, s: f32, t: f32, R3: vec4f, full: bool) -> vec3f {
  let R0 = draftLimb(id, 0); let R1 = draftLimb(id, 1); let R2 = draftLimb(id, 2);
  let A = dX(R0.xyz); let Dw = dD(R1.xyz * R0.w); let L = max(length(Dw), 0.05); let D = Dw / L;
  let code = u32(R2.x + 0.5); let fam = code & 7u; let kind = min(code >> 3u, 7u);
  let ih = fract(dot(wRoot.xyz, vec3f(0.7313, 1.3711, 0.5179))) * wRoot.w;
  let h1 = fract(R2.y + ih); let h2 = fract(h1 * 7.31 + 0.37); let hp = fract(R2.z + ih * 1.7);
  let K = DKIND[kind];
  let mid = A + D * (L * 0.6);
  let vary = animAir.dD.z; let share = R2.w;
  let jit = mix(h1, hp, share);
  let up = vec3f(0.0, 1.0, 0.0);
  let lag = (0.3 * jit + 0.08 * hp) * vary + K.y * sqrt(min(L, 3.0)) * s * animAir.dD.y;
  let B0 = draftBend(mid, t - lag, fam); let dt = dDt();
  let wk = dWake(B0.w / sqrt(max(animAir.dA.x, 0.1)), mix(fract(h1 * 3.3), fract(hp * 5.1), 0.5));
  let B = B0 * wk; let Bp = (B0.xyz - draftVel * dt) * wk;
  let view = dView(mid); let still = dHush(mid);
  let low = mix(animAir.dG.y, 1.0, smoothstep(0.15, 1.4, mid.y));
  let g = mix(1.0, 0.55 + 0.9 * mix(h2, fract(hp * 3.7), share), vary);
  let a0 = R1.w * animAir.dG.x * g * view.x * still * low;
  let bl = max(length(B.xyz), 0.5); let blp = max(length(Bp), 0.5);
  let turn = select(animAir.dF.w, animAir.dF.w / (1.0 + 0.3 * animAir.dE.x), kind == 7u);
  let top = min(view.y, max(DTURN[kind] * max(L, 0.15) * turn * select(1.0, 0.7, R3.x > 0.5), 0.002));
  let a = dCeil(a0 * bl, top) / bl;
  let ap = dCeil(a0 * blp, top) / blp;
  var tip = B.xyz * a; var tp = Bp * ap;
  let act = B.w * still;
  let bh = length(B.xz);
  let dir = vec3f(cos(hp * 6.2832), 0.0, sin(hp * 6.2832));
  dAct = act; dDir = dir; dVw = view; dStill = still; dH = vec2f(h1, h2); dL = L; dK = kind;
  if (kind == 5u || kind == 6u) {
    let k = select(s * 2.0, sin(s * 1.5708), kind == 6u);
    dBack = tp * k; return tip * k;
  }
  let nrm = normalize(up - D * D.y + vec3f(1e-3, 0.0, 1e-3));
  let sideD = normalize(cross(D, up) + vec3f(1e-3, 0.0, 0.0));
  let lean = vary * (1.0 - share * 0.5);
  tip = dShape(tip, D, nrm, sideD, h2, lean); tp = dShape(tp, D, nrm, sideD, h2, lean);
  let fl = animAir.dD.w * K.w * act * a * draftQuick();
  if (fl > 1e-4) {
    let om = 6.2832 * clamp(1.2 / sqrt(max(L, 0.2)), 0.8, 1.8) * (0.85 + 0.3 * h2);
    let ph = t * om - s * 2.6 + h1 * 6.2832; let ph2 = t * om * 0.73 - s * 1.8 + h2 * 6.2832;
    let m = 0.2 * fl * (0.4 + 0.6 * s);
    tip += (nrm * sin(ph) + sideD * (0.7 * sin(ph2))) * m;
    tp += (nrm * sin(ph - om * dt) + sideD * (0.7 * sin(ph2 - om * 0.73 * dt))) * m;
  }
  let idle = animAir.dA.w * (1.0 - draftCast);
  if (idle > 0.0) {
    let rate = ${f(1 / BLOOP)} * (0.85 + 0.3 * h2);
    let b = dRow(t * rate + jit, ${3 * MK}.0 + f32((id + i32(fam) * 3) % 16));
    let ia = min(a0, view.y) * 0.03 * idle * smoothstep(0.0, 1.0, sin(t * 0.8 + hp * 40.0 + h1 * 2.0));
    let io = (nrm * b.x + sideD * b.y) * ia;
    tip += io; tp += io - (nrm * b.z + sideD * b.w) * (ia * rate * ${f(BLOOP)} * dt);
  }
  tip -= D * dot(tip, D); tp -= D * dot(tp, D);
  let pr = dProf(kind, s, R3.z);
  let r = wp - A;
  let twk = select(0.0, select(select(0.6, 1.6, kind == 1u), 0.2, kind == 3u) * s * animAir.dG.z, full);
  dBack = dPose(r, D, sideD, tp, L, pr, twk, 0.0);
  return dPose(r, D, sideD, tip, L, pr, twk, animAir.dE.y * dTone());
}
fn dLimb(wp: vec3f, ip: vec4f, w: vec4f, t: f32) -> vec3f {
  let id = i32(w.y - 2.0 + 0.5); let s = saturate((w.w - 4.0) * 5.0);
  let R3 = draftLimb(id, 3);
  var o = vec3f(0.0); var p = vec3f(0.0);
  if (R3.x > 0.5) {
    let pid = i32(R3.x - 0.5); let R0 = draftLimb(id, 0);
    o = dOne(pid, dX(R0.xyz), R3.y, t, draftLimb(pid, 3), false); p = dBack;
  }
  o += dOne(id, wp, s, t, R3, true); p += dBack;
  let band = clamp(3.5 - dL * 1.5, 0.5, 3.5);
  let fo = dFlutter(w.z, dAct, t, dH.x, dH.y, band, select(1.0, 1.6, dL > 1.2 || dK == 1u), dDir, dVw, dStill);
  let tn = dTone();
  vN = normalize(vN + dFn * tn);
  wBack = dLim(p + fo - dFv * dDt()) * tn;
  return dLim(o + fo) * (draftCastK() * tn);
}
fn dLim(o: vec3f) -> vec3f {
  let len = length(o); let knee = 0.3 + 0.06 * min(animAir.dE.x, 1.5);
  if (len > knee) {
    let room = 0.45 + 0.04 * min(animAir.dE.x, 1.0) - knee;
    return o * ((knee + room * (1.0 - exp((knee - len) / room))) / len);
  }
  return o;
}
fn dEnd(o0: vec3f, v0: vec3f) -> vec3f {
  let tn = dTone();
  wBack = dLim(o0 - v0 * dDt()) * tn;
  return dLim(o0) * (draftCastK() * tn);
}

fn windOffset(wp: vec3f, ip: vec4f, w: vec4f, t: f32) -> vec3f {
  if ((w.x <= 0.0 && w.z <= 0.0) || F.wind.z <= 0.0) { return vec3f(0.0); }
  if (vPrev > 0.5) { return wBack; }
  wBack = vec3f(0.0);
  if (animAir.dA.x <= 0.0) { return vec3f(0.0); }
  if (w.w >= 7.5) { return draftExtra(wp, ip, w, t); }
  if (w.w >= 3.5) {
    if (wHasM > 0.5) { return dLimb(wp, ip, w, t); }
    let id = i32(w.y - 2.0 + 0.5); let s = saturate((w.w - 4.0) * 5.0); let R3 = draftLimb(id, 3);
    if (R3.w < 0.5) {
      wM0 = vec4f(1.0, 0.0, 0.0, 0.0); wM1 = vec4f(0.0, 1.0, 0.0, 0.0); wM2 = vec4f(0.0, 0.0, 1.0, 0.0);
      wRoot = vec4f(0.0);
      return dLimb(wp, ip, vec4f(w.x, w.y, 0.0, w.w), t);
    }
    let R1 = draftLimb(id, 1); let R2 = draftLimb(id, 2);
    let B = draftBend(wp, t - 0.25, u32(R2.x + 0.5) & 7u); let view = dView(wp);
    let a0 = R1.w * animAir.dG.x * view.x * dHush(wp) * mix(animAir.dG.y, 1.0, smoothstep(0.15, 1.4, wp.y));
    let lim = dCeil(a0 * max(length(B.xyz), 0.5), view.y) / max(a0 * max(length(B.xyz), 0.5), 1e-5);
    return dEnd(B.xyz * (a0 * lim * s * (0.3 + 0.7 * s)), draftVel * (a0 * lim * s));
  }
  let up = vec3f(0.0, 1.0, 0.0);
  var fam = 0u; var s = 0.0; var amp = 0.0; var trail = 0.3; var L = 1.0; var droop = -1.0; var flex = 1.0;
  var band = 1.5;
  var h1 = 0.5; var h2 = 0.5; var jit = 0.0; var own2 = 1.0; var carry = 0.0; var kc = 1.0;
  let ih = fract(dot(wRoot.xyz, vec3f(0.7313, 1.3711, 0.5179)) + ip.x * 3.17 + ip.y * 1.91);
  {
    let ww = saturate(w.w) * ${MK - 0.001}; kc = floor(ww); let ki = u32(kc); s = saturate((ww - kc - 0.04) / 0.92);
    let A = DLEG[ki]; let B = DLEG2[ki];
    fam = u32(A.x); trail = A.w; L = B.x; droop = B.y; flex = B.z; band = B.w;
    let id = floor(w.y * 4096.0 + 0.5) * 0.6180339 + ih * wRoot.w + ip.x * 91.7 + ip.y * 37.3;
    h1 = fract(id * 13.37); h2 = fract(id * 71.93 + 0.31);
    let rel = clamp(w.x * A.z, 0.0, 1.6);
    let prof = s * (0.35 + 0.65 * s);
    amp = A.y * animAir.dA.y * mix(rel, prof * (0.6 + 0.4 * saturate(rel / max(prof, 0.05))), 0.5) * step(1e-5, w.x);
    let nz = dNoise(wp * (1.3 / max(L, 0.6)) + h1 * 6.0);
    jit = mix(h1, 0.5 + 0.5 * nz, 0.7); own2 = 0.5 + 0.5 * dNoise(wp.zxy * (1.1 / max(L, 0.6)) + h2 * 5.0);
  }
  let vary = animAir.dD.z;
  let lag = (trail * s * animAir.dD.y) + (0.28 * jit + 0.1 * h1) * vary;
  let B = draftBend(wp, t - lag, fam);
  let V = draftVel;
  let view = dView(wp);
  let still = dHush(wp);
  let g = mix(1.0, 0.6 + 0.8 * own2, vary);
  let a0 = amp * g * view.x * still * mix(animAir.dG.y, 1.0, smoothstep(0.15, 1.4, wp.y));
  let bl = length(B.xyz);
  let tipA = a0 / max(s * s * 0.8 + 0.2 * s + carry, 0.15);
  let lim = dCeil(tipA * max(bl, 0.5), view.y) / max(tipA * max(bl, 0.5), 1e-5);
  let a = a0 * lim;
  var o = B.xyz * a; var vel = V * a;
  let act = B.w * still;
  let hl = length(o.xz);
  let reach = max(L * max(s, 0.3), 0.15);
  o.y += droop * min(hl * hl / (2.0 * reach), 0.5 * hl) * 0.8;
  let dir = vec3f(cos(h1 * 6.2832), 0.0, sin(h1 * 6.2832));
  let side = vec3f(-dir.z, 0.0, dir.x);
  let fl = animAir.dD.w * flex * act * a * s * draftQuick();
  if (fl > 1e-4) {
    let om = 6.2832 * clamp(1.5 / sqrt(max(L, 0.2)), 0.9, 2.6) * (0.85 + 0.3 * h2);
    let ph = t * om - s * 2.6 + jit * 6.2832 + h2 * 3.0;
    let ph2 = t * om * 0.71 - s * 1.9 + own2 * 6.2832;
    let m = 0.22 * fl;
    o += (up * sin(ph) + side * (0.8 * sin(ph2))) * m;
    vel += (up * (cos(ph) * om) + side * (0.8 * cos(ph2) * om * 0.71)) * m;
  }
  let idle = animAir.dA.w * (1.0 - draftCast);
  if (idle > 0.0) {
    let rate = ${f(1 / BLOOP)} * (0.85 + 0.3 * h2);
    let b = dRow(t * rate + h1 + jit * 0.15 - s * 0.03, ${3 * MK}.0 + kc);
    let ia = a0 * 0.02 * idle;
    let ax = vec3f(cos(h1 * 6.2832), 0.3, sin(h1 * 6.2832));
    o += (ax * b.x + up * (b.y * 0.6)) * ia; vel += (ax * b.z + up * (b.w * 0.6)) * (ia * rate * ${f(BLOOP)});
  }
  let turn = o / reach * animAir.dE.y;
  let nT = vec3f(turn.x, 0.0, turn.z) * (-droop) * 0.8;
  o += dFlutter(w.z, act, t, h1, h2, band, select(1.0, 1.6, L > 1.2), dir, view, still); vel += dFv;
  if (wLeaf.z > 0.0) { vN = normalize(vN + (nT + dFn) * dTone()); }
  return dEnd(o, vel);
}
`;

export const BEND_VERTEX = /* wgsl */ `
fn materialVertex(v: VIn, inst: Instance, wp: vec3f, n: vec3f) -> vec3f {
  wLeaf = vec3f(clamp(v.uv.x, 0.0, 1.0) * 2.0 - 1.0, v.uv.y, select(0.0, 1.0, v.extra.z >= 32.0 && (v.extra.x < 3.0 || v.extra.x >= 20.0)));
  let r0 = vec3f(inst.m0.w, inst.m1.w, inst.m2.w);
  wRoot = vec4f(r0, select(0.0, 1.0, dot(r0, r0) > 1e-6));
  wM0 = inst.m0; wM1 = inst.m1; wM2 = inst.m2; wHasM = 1.0;
  return wp + windOffset(wp, inst.params, v.wind, vTime);
}`;
