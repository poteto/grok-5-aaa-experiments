import { COMMON_WGSL } from '../../../engine/shaders/common.js';
import { U, B } from '../../../engine/frame/base.js';
import * as W from '../../layout.js';
import { MAXL, TILE, SUB, ROW, END as DOOR } from './field.js';
import { MAXM } from './house.js';
import { LOOK } from './settings.js';

const f = (v) => (+v).toFixed(4);
export const KEYS = Object.keys(LOOK);
export const K0 = 10,
  M0 = K0 + Math.ceil(KEYS.length / 4),
  L0 = M0 + MAXM * 2,
  NU = L0 + MAXL * 3;

const AU = (g) => `@group(${g}) @binding(1) var<uniform> heirA: array<vec4f, ${NU}>;\n`;

const k = Object.fromEntries(KEYS.map((n, i) => [n, `heirA[${K0 + (i >> 2)}].${'xyzw'[i & 3]}`]));

export const STOP =
  COMMON_WGSL +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> S: array<vec4f, ${3 + MAXL}>;
@group(1) @binding(1) var<storage, read_write> O: array<f32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  const n = ${TILE * SUB}u; if (any(id.xy >= vec2u(n))) { return; }
  let T = S[3u + id.z];
  let q = ((vec2f(id.xy) + 0.5) / f32(n) * 2.0 - 1.0) * T.w;
  let p = T.xyz + S[0].xyz * q.x + S[1].xyz * q.y;
  let c = ssvCoord(p);
  var w = -100.0;
  if (ssvInside(c)) { let d = ssvDepth(c.xy); if (d < F.ssvB.y * 0.999) { w = c.z - d; } }
  O[(id.z * n + id.y) * n + id.x] = w;
}`;

export const AMB =
  COMMON_WGSL +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> S: array<vec4f, 2>;
@group(1) @binding(1) var dst: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(dst); if (any(id >= dim)) { return; }
  let p = S[0].xyz + (vec3f(id) + 0.5) / vec3f(dim) * S[1].xyz;
  var a = vec4f(0.0);
  a += probeAmbientMean(p + vec3f(0.6, 0.3, 0.2)); a += probeAmbientMean(p + vec3f(-0.6, 0.3, -0.2));
  a += probeAmbientMean(p + vec3f(0.2, -0.3, 0.6)); a += probeAmbientMean(p + vec3f(-0.2, -0.3, -0.6));
  var v = 0.0;
  for (var i = 0; i < 12; i++) { let an = f32(i) * 2.39996; let r = sqrt((f32(i) + 0.5) / 12.0);
    v += sunVisVolume(p + (F.ssvX.xyz * cos(an) + F.ssvY.xyz * sin(an)) * r).x;
  }
  textureStore(dst, id, vec4f(a.rgb / 4.0, v / 12.0));
}`;

const L = W.L,
  FR = W.FRAME || {};
const END = DOOR || {
  x: 0,
  z: -1000,
  hw: 1,
  out: 1,
  spring: 2,
  rise: 1,
  x0: -3,
  x1: 3,
  z1: -990,
  zf: -995,
  low: 1,
  roof: () => 5,
  top: 5,
};

const [r0, r1, r2] = [0, 0.5, 1].map((u) => END.roof(END.x0 + (END.x1 - END.x0) * u)),
  rq = 2 * (r0 + r2 - 2 * r1),
  rl_ = r2 - r0 - rq;
const top = Math.max(L.crown, FR.roof3 ? FR.top : 0) + 0.2;
const OUT = /* wgsl */ `
const heirAirA0 = vec3f(${f(L.x0 - 0.3)}, -2.0, ${f(L.z0 - 0.5)}); const heirAirA1 = vec3f(${f(L.x1 + 0.2)}, ${f(top)}, ${f(L.z1 + 0.2)});
const heirAirB0 = vec3f(${f(L.wx0 - 0.3)}, -2.0, ${f(L.wz0 - 0.3)}); const heirAirB1 = vec3f(${f(L.wx1 + 0.2)}, ${f(L.wTop + 0.6)}, ${f(L.wz1 + 0.6)});
fn heirAirOut(p: vec3f, a: vec3f, b: vec3f) -> f32 { return length(max(max(a - p, p - b), vec3f(0.0))); }
fn heirAirBox(ro: vec3f, inv: vec3f, a: vec3f, b: vec3f) -> vec2f { let t0 = (a - ro) * inv; let t1 = (b - ro) * inv;
  let n = min(t0, t1); let x = max(t0, t1); return vec2f(max(max(n.x, n.y), max(n.z, 0.0)), min(min(x.x, x.y), x.z));
}
fn heirAirExit(ro: vec3f, inv: vec3f, a: vec3f, b: vec3f) -> f32 {
  let e = heirAirBox(ro, inv, a, b); return select(0.0, e.y, e.y > e.x);
}
fn heirAirHG(mu: f32, g: f32) -> f32 { return (1.0 - g * g) / (12.566371 * pow(1.0 + g * g - 2.0 * g * mu, 1.5)); }
`;

export const MARCH = (ns = 14) =>
  COMMON_WGSL +
  U(1) +
  AU(1) +
  B(['cz', 'heirT0', 'heirT1', 'heirMap', 'heirAmb:3', 'nz:3', 'gainT', 'G:array<vec4f, 8>'], 1, 2) +
  OUT +
  /* wgsl */ `
struct O { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f };
fn heirN(p: vec3f) -> vec4f { return textureSampleLevel(nz, repSamp, p, 0.0); }
fn heirMapAt(p: vec3f) -> vec4f {
  return textureSampleLevel(heirMap, linSamp, (p.xz - heirA[5].xy) * heirA[5].zw, 0.0);
}
fn heirAmbAt(p: vec3f) -> vec4f { return textureSampleLevel(heirAmb, linSamp, (p - heirA[6].xyz) * heirA[7].xyz, 0.0); }
fn heirFade(t: f32) -> f32 { return smoothstep(${k.near0}, ${k.near1}, t) * mix(1.0, ${k.farK}, smoothstep(${k.far0}, ${k.far1}, t)); }

@fragment fn fs(i: FSOut) -> O {
  var o: O;
  let cd = vec2i(textureDimensions(cz));
  let z = textureLoad(cz, min(vec2i(i.uv * vec2f(cd)), cd - 1), 0).a;
  let vp = vpos(i.uv, 1.0); let rd0 = P.right.xyz * vp.x + P.up.xyz * vp.y + P.fwd.xyz; let rl = length(rd0);
  let rd = rd0 / rl;
  let ro = F.camPos.xyz; let tm = heirA[2].w;
  let ex = P.fr.z * textureLoad(gainT, vec2i(0), 0).r;
  let tEnd = min(z * rl, 30.0);
  let inv = 1.0 / select(rd, vec3f(1e-5), abs(rd) < vec3f(1e-5));
  let hb = heirAirBox(ro, inv, heirA[3].xyz, heirA[4].xyz);
  let t0 = hb.x; let t1 = min(hb.y, tEnd);
  let mu = dot(rd, F.sunDir.xyz);
  let ang = clamp(pow(heirAirHG(mu, 0.6) * 4.0 * PI, ${k.angle}), 0.7, ${k.angMax});
  let wd = vec3f(F.wind.x, 0.0, F.wind.y);
  let sunL = luma(F.sunColor.rgb);
  let sa = stormAmb();

  var tot = 0.0; var mx = 0.0; var ring = 0.0;
  var hz = 0.0; var hc = vec3f(0.0);
  var mt = 0.0; var mc = vec3f(0.0);
  if (t1 > t0) {
    let U_ = heirA[0].xyz; let V_ = heirA[1].xyz; let S_ = heirA[2].xyz;
    let d2 = vec2f(dot(rd, U_), dot(rd, V_)); let qa = max(dot(d2, d2), 0.01); let ds = dot(rd, S_);
    let adim = 1.0 / vec2f(textureDimensions(heirT0));
    let nl = i32(heirA[3].w);
    for (var n = 0; n < nl; n++) {
      let A0 = heirA[${L0} + 3 * n]; let A1 = heirA[${L0 + 1} + 3 * n]; let A2 = heirA[${L0 + 2} + 3 * n];
      let oc = ro - A0.xyz; let o2 = vec2f(dot(oc, U_), dot(oc, V_));
      let tc = -dot(o2, d2) / qa; let c2 = o2 + d2 * tc; let dd = dot(c2, c2);
      let rb = A1.z;
      if (dd > rb * rb) { continue; }
      let hw = min(sqrt((rb * rb - dd) / qa), 5.0);
      var s0 = max(tc - hw, max(t0, ${k.near0})); var s1 = min(tc + hw, t1);
      let os = dot(oc, S_);
      if (abs(ds) > 1e-3) {
        let e0 = (A2.x - os) / ds; let e1 = (A1.x - os) / ds; s0 = max(s0, min(e0, e1)); s1 = min(s1, max(e0, e1));
      }
      else if (os < A2.x || os > A1.x) { continue; }
      let lo_ = mix(${k.low}, ${k.fanLow}, A2.y); let e0_ = mix(1.0, 0.3, A2.y); let e1_ = mix(0.3, 0.2, A2.y);
      let cx_ = mix(0.8, 1.0, A2.y);
      if (s1 <= s0) { continue; }
      let org = vec2f(f32(n % ${ROW}), f32(n / ${ROW}));
      let dl = (s1 - s0) / ${ns}.0;
      var acc = 0.0; var ar = 0.0; var aw = 0.0;
      let al_ = max(length(A2.zw), 1e-3); let facing = dot(d2, A2.zw) / (al_ * sqrt(qa));
      let back = ${k.backCut} * smoothstep(0.2, 0.8, -facing) * step(0.75, al_);
      let fillK = ${k.fill} * (1.0 - back);
      for (var q = 0; q < ${ns}; q++) {
        let t = s0 + (f32(q) + 0.5) * dl;
        let uv = clamp((o2 + d2 * t) / A0.w * 0.5 + 0.5, vec2f(${f(0.5 / TILE)}), vec2f(${f(1 - 0.5 / TILE)}));
        let auv = (org + uv) * ${TILE}.0 * adim;
        let C = textureSampleLevel(heirT0, linSamp, auv, 0.0);
        let E = textureSampleLevel(heirT1, linSamp, auv, 0.0);
        let a = os + ds * t;
        let run = max(E.z - E.y, 1.0);
        let x = saturate((a - E.y) / run);
        let prof = mix(lo_, 1.0, smoothstep(0.0, min(${k.ramp}, run * 0.6), a - E.y)) * smoothstep(E.y - e0_, E.y + e1_, a)
        * (1.0 - smoothstep(E.z - min(2.5, run * 0.45), E.z, a)) * heirFade(t);
        let vis = 0.5 * smoothstep(C.z - 0.2, C.z + 0.5, a) + 0.5 * smoothstep(C.w - 0.2, C.w + 0.5, a);
        let v = (C.x * (cx_ + (1.0 - cx_) * 2.0 * x) + fillK * C.y * (1.4 - 0.8 * x)) * vis * prof;
        acc += v; aw += v * t; ar += E.x * prof;
      }
      let g = dl * pow(qa, 0.3) * A1.y * mix(1.0, smoothstep(0.25, 0.7, qa), ${k.alongCut}) * mix(1.0 - ${k.sideCut}, 1.0, smoothstep(0.3, 0.75, abs(facing))) * (1.0 - 0.4 * back);
      ar *= g;
      if (acc + ar <= 1e-5) { continue; }
      let pm = ro + rd * select(clamp(tc, s0, s1), aw / max(acc, 1e-6), acc > 1e-4);
      let q = pm - wd * tm * ${k.drift} - gustCarry(pm, tm) * 0.5 + vec3f(A1.w * 7.0, 0.0, A1.w * 3.0);
      let n1 = heirN(q * vec3f(0.1, 0.18, 0.1)); let n2 = heirN(q * vec3f(0.28, 0.45, 0.28) + 0.37).g;
      let rv = clamp(1.05 + ${k.reveal} * ((n1.r - 0.5) * 4.0 + (n2 - 0.5) * 1.6), 0.45, 1.6);
      let ck = cloudSun(pm);
      acc *= g * rv * ck;
      tot += acc; mx = max(mx, acc); ring += ar * ck;
    }

    const NH = 14;
    for (var s = 0; s < NH; s++) {
      let f0 = f32(s) / f32(NH); let f1 = f32(s + 1) / f32(NH);
      let a = 24.0 * f0 * (0.4 + 0.6 * f0); let b = 24.0 * f1 * (0.4 + 0.6 * f1);
      if (a >= t1) { break; }
      let aa = max(a, max(t0, ${k.start})); let bb = min(b, t1);
      if (bb <= aa) { continue; }
      let t = 0.5 * (aa + bb); let p = ro + rd * t;
      let M = heirMapAt(p);
      let h = p.y - M.r;
      let cov = (1.0 - smoothstep(M.g - 0.3, M.g + 0.3, p.y)) * smoothstep(-0.8, -0.2, h);
      if (cov <= 0.0) { continue; }
      let band = 0.45 + 0.75 * exp(-max(h - 1.2, 0.0) / 2.2);
      let w = (bb - aa) * cov * M.b * band * (0.15 + 0.85 * smoothstep(${k.start}, ${k.start} + ${k.grow}, t));
      hz += w; hc += heirAmbAt(p).rgb * w;
    }

    let nm = i32(heirA[4].w);
    for (var n = 0; n < nm; n++) {
      let S0 = heirA[${M0} + 2 * n]; let S1 = heirA[${M0 + 1} + 2 * n];
      let R = S0.w; let H = S1.x;
      let c = S0.xyz + vec3f(S1.z, 0.0, S1.w) * R * 0.3;
      let bx = heirAirBox(ro, inv, c - vec3f(R * 1.3, 0.1, R * 1.3), c + vec3f(R * 1.3, H * 1.4, R * 1.3));
      let m0 = max(bx.x, 0.5); let m1 = min(bx.y, tEnd);
      if (m1 <= m0) { continue; }
      let am = heirAmbAt(c + vec3f(0.0, 0.5, 0.0));
      let ck = cloudSun(c);
      let lit = am.rgb * sa * ${k.mistGain} + heirA[8].rgb * sunL * 0.006 * ${k.mistSun} * saturate(am.a * 2.0) * ck * ang;
      const NM = 10;
      let dm = (bx.y - m0) / f32(NM);
      let flow = vec3f(S1.z, 0.0, S1.w);
      for (var s = 0; s < NM; s++) {
        let a = m0 + f32(s) * dm; if (a >= m1) { break; }
        let dt = min(dm, m1 - a); let t = a + 0.5 * dt; let p = ro + rd * t;
        let q = p - c; let h = max(q.y, 0.0) / H; let rr = length(q.xz) / R;
        var d = 0.0;
        {
          let w = p - flow * tm * 0.35 - vec3f(0.0, tm * 0.12, 0.0);
          let n0 = heirN(w * vec3f(0.45, 0.5, 0.45));
          let n1 = heirN(w * vec3f(1.1, 1.2, 1.1) - flow * tm * 0.1 + (n0.gba - 0.5) * 0.5);
          let nn = (n0.r - 0.5) * 3.0 + (n1.g - 0.5) * 2.0;
          let body = exp(-rr * rr * 2.6) * exp(-h * 2.4) * (1.0 - smoothstep(0.9, 1.3, rr)) * (1.0 - smoothstep(0.9, 1.4, h));
          d = max(body * (1.0 + nn) - 0.06, 0.0) * ${k.spray};
        }
        d *= S1.y * dt * smoothstep(1.0, 3.5, t);
        mt += d; mc += lit * d;
      }
    }
  }
  let more = (tot - mx) * ${k.stack};
  var sig = (mx + more / (1.0 + more / max(${k.stackMax}, 1e-3))) * ang * ${k.shafts} * heirA[9].x;

  let sky = z >= 900.0; let far = select(min(z * rl, 160.0), 160.0, sky);
  let wp = ro + rd * z * rl;
  let outside = select(smoothstep(1.0, 8.0, min(heirAirOut(wp, heirAirA0, heirAirA1), heirAirOut(wp, heirAirB0, heirAirB1))), 1.0, sky);
  var keep = mix(1.0, ${k.overOut}, outside);
  var keepS = keep;
  if (rd.z < -0.2 && ro.z > ${f(END.z)}) {
    let te = (${f(END.z)} - ro.z) / rd.z; let hit = ro + rd * te;
    let dx = abs(hit.x - ${f(END.x)}); let dy = hit.y - ${f(END.spring)};
    let d = max(min(max(dx - ${f(END.out)}, dy - 0.25), (length(vec2f(dx / ${f(END.hw)}, max(dy, 0.0) / ${f(END.rise)})) - 1.0) * ${f(END.hw)}), -0.3 - hit.y);
    let w = (1.0 - smoothstep(-0.1, 0.6, d)) * (1.0 - smoothstep(2.5, 6.0, te - z * rl));
    keepS *= 1.0 - ${k.clearEnd} * w; keep *= 1.0 - 0.6 * ${k.clearEnd} * w;
  }
  let ex2 = min(max(heirAirExit(ro, inv, heirAirA0, heirAirA1), heirAirExit(ro, inv, heirAirB0, heirAirB1)), 40.0);
  let e = max(far - ex2 - G[3].w, 0.0);
  let po = ro + rd * (ex2 + e * 0.5);
  let tr = 1.0 - min(G[7].z, 1.0 - exp(-e * G[3].x * exp(-max(po.y, 0.0) * G[4].w) * select(1.0, 1.0 - smoothstep(0.03, 0.3, rd.y), sky)));
  let up = shIrradiance(vec3f(0.0, 1.0, 0.0));
  let hzc = (mix(vec3f(luma(up)), up, 0.6) * G[3].z + F.sunColor.rgb * G[3].y * (0.08 + heirAirHG(saturate(mu), 0.6))) * G[4].rgb;

  let mo = ${k.mistMax} * (1.0 - exp(-mt * ${k.mist} * heirA[9].z * keep / max(${k.mistMax}, 1e-3)));
  var mcol = mc / max(mt, 1e-6); mcol = mix(vec3f(luma(mcol)), mcol, 0.4);
  let oo = 1.0 - tr;
  o.a = vec4f(sig * keepS, ring * ${k.shafts} * heirA[9].x * keepS, hz * keep, z);
  o.b = vec4f(hc / max(hz, 1e-4) * sa * ex, select(outside, -1.0, sky));
  o.c = vec4f((mcol * mo + hzc * oo * (1.0 - mo)) * ex, mo + oo * (1.0 - mo));
  return o;
}`;

export const BG =
  U(0) +
  B(['src', 'sm:s', 'gainT']) +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let ex = P.fr.z * textureLoad(gainT, vec2i(0), 0).r;
  var c = vec3f(0.0); var l = 0.0;
  for (var k = 0; k < 16; k++) {
    let uv = i.uv + ((vec2f(f32(k & 3), f32(k >> 2)) - 1.5) / 4.0) / vec2f(64.0, 36.0);
    let s = min(textureSampleLevel(src, sm, uv, 0.0).rgb * ex, vec3f(4.0));
    c += s; l += log2(max(lum(s), 0.004));
  }
  return vec4f(c / 16.0, l / 16.0);
}`;
export const BLUR =
  B(['src', 'sm:s'], 0, 0) +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let t = 1.0 / vec2f(textureDimensions(src)); var s = vec4f(0.0); var n = 0.0;
  for (var y = -3; y <= 3; y++) { for (var x = -3; x <= 3; x++) {
      let o = vec2f(f32(x), f32(y)); let g = exp(-dot(o, o) / 6.0);
      s += g * textureSampleLevel(src, sm, i.uv + o * t * 1.5, 0.0); n += g;
    }
  }
  return s / n;
}`;

export const COMP =
  U(0) +
  AU(0) +
  B(['col', 'ta', 'tb', 'tc', 'bgT', 'sm:s', 'gainT', 'dep:d'], 0, 2) +
  OUT +
  /* wgsl */ `
fn heirOverBrick(eye: vec3f, ray: vec3f) -> f32 {
  let len = length(ray); let rd = ray / max(len, 1e-4);
  if (rd.z > -0.2 || eye.z < ${f(END.z)}) { return 0.0; }
  let te = (${f(END.z)} - eye.z) / rd.z; let hit = eye + rd * te;
  let u = saturate((hit.x - ${f(END.x0)}) / ${f(END.x1 - END.x0)});
  let roof = ${f(r0)} + ${f(rl_)} * u + ${f(rq)} * u * u;
  let q = vec2f(max(${f(END.x0 + 0.3)} - hit.x, hit.x - ${f(END.x1 - 0.3)}), max(${f(END.low)} - hit.y, hit.y - (roof - 0.3)));
  let d = length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0);
  return (1.0 - smoothstep(-0.3, max(${k.brickSoft}, 0.1), d)) * (1.0 - smoothstep(6.0, 14.0, te - len));
}

fn heirBrick(p: vec3f) -> vec2f {
  let de = p.z - ${f(END.z)}; let ds = p.x - ${f(END.x0)};
  let s = (1.0 - smoothstep(0.3, 1.5, ds)) * step(-0.8, ds) * step(p.z, ${f(END.z1 + 0.5)}) * step(-0.8, de) * (1.0 - smoothstep(${f(END.top)}, ${f(END.top + 0.5)}, p.y)) * smoothstep(0.05, 0.4, p.y);
  let fl = (1.0 - smoothstep(0.06, 0.3, p.y)) * step(-0.3, p.y) * (1.0 - smoothstep(${f(END.zf - 0.3)}, ${f(END.zf + 0.5)}, p.z)) * step(-0.2, de) * step(abs(p.x - ${f((END.x0 + END.x1) / 2)}), ${f((END.x1 - END.x0) / 2)});
  return vec2f(s, fl);
}
fn heirLen(z: f32) -> f32 {
  let x = max(z - ${k.start}, 0.0); let r = max(${k.grow}, 0.1); return select(x - 0.5 * r, x * x / (2.0 * r), x < r) + 0.15 * x;
}
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy);
  let lg = textureLoad(gainT, vec2i(0), 0).r; let ex = P.fr.z * lg;
  let c = textureLoad(col, p, 0).rgb * ex;
  let z = min(P.pr.z / max(textureLoad(dep, p, 0), 1e-7), 1000.0);
  let dim = vec2f(textureDimensions(ta)); let bb = i.uv * dim - 0.5; let b0 = floor(bb); let fr = bb - b0;
  var a = vec4f(0.0); var b = vec4f(0.0); var m = vec4f(0.0); var ws = 0.0;
  for (var n = 0; n < 4; n++) {
    let o = vec2f(f32(n & 1), f32(n >> 1)); let q = vec2i(clamp(b0 + o, vec2f(0.0), dim - 1.0));
    let s = textureLoad(ta, q, 0);
    let w = (mix(1.0 - fr.x, fr.x, o.x) * mix(1.0 - fr.y, fr.y, o.y) + 0.02) / (0.03 + abs(s.w - z) / z * 8.0);
    a += s * w; b += textureLoad(tb, q, 0) * w; m += textureLoad(tc, q, 0) * w; ws += w;
  }
  a /= ws; b /= ws; m /= ws;
  let rl = length(vpos(i.uv, 1.0));
  let l0 = heirLen(a.w * rl); let l1 = heirLen(z * rl);
  let scale = select(1.0, clamp(l1 / max(l0, 0.3), 0.0, 1.6), a.z > 0.0 && z < 60.0 && a.w < 60.0);
  let bg = textureSampleLevel(bgT, sm, i.uv, 0.0);
  let Bl = exp2(bg.a);
  var o = c;
  let vq = vpos(i.uv, z);
  let wq = vec3f(heirA[0].w, heirA[1].w, heirA[7].w) + P.right.xyz * vq.x + P.up.xyz * vq.y + P.fwd.xyz * vq.z;

  if (z < 900.0 && (${k.outGain} != 1.0 || ${k.outCon} != 1.0 || ${k.outSat} != 1.0)) {
    let wo = smoothstep(1.0, 6.0, min(heirAirOut(wq, heirAirA0, heirAirA1), heirAirOut(wq, heirAirB0, heirAirB1))) * mix(${k.outNorth}, 1.0, smoothstep(${f(L.wz1)}, ${f(L.z1)}, wq.z));
    if (wo > 0.0) {
      let y = max(lum(o), 1e-4);
      let g = ${k.outGain} * clamp(pow(y / max(${k.outPivot}, 1e-3), ${k.outCon} - 1.0), 0.4, 1.15);
      o = mix(o, max(mix(vec3f(y), o, ${k.outSat}), vec3f(0.0)) * g, wo);
    }
  }

  let tau = ${k.tauMax} * (1.0 - exp(-a.z * scale * ${k.sigma} * ${k.depth} * heirA[9].y / max(${k.tauMax}, 1e-3)));
  if (tau > 1e-4) {
    let hl = max(lum(b.rgb), 1e-4);
    let bc = bg.rgb / max(lum(bg.rgb), 1e-4);
    let hue = mix(mix(vec3f(1.0), b.rgb / hl, 0.35), mix(vec3f(1.0), bc, 0.5), 0.5);
    let lvl = mix(hl * ${k.hazeGain}, Bl * ${k.hazeLift} + 0.004, ${k.hazeRel});
    o = mix(o, vec3f(lum(o)), ${k.desat} * saturate(tau / max(${k.tauMax}, 1e-3) * 1.5));
    o = o * (1.0 - tau) + hue * lvl * tau;
  }
  var kb = 1.0;
  if (a.x + a.y > 1e-4 && wq.z < ${f(END.z1 + 3)}) {
    let br = heirBrick(wq); let eye = vec3f(heirA[0].w, heirA[1].w, heirA[7].w);
    kb = 1.0 - max(max(br.x * ${k.clearSide}, br.y * ${k.clearFloor}), heirOverBrick(eye, wq - eye) * ${k.clearBrick});
  }
  let s = kb * a.x / sqrt(1.0 + (a.x / ${k.ceil}) * (a.x / ${k.ceil}));
  let neg = kb * max(a.y * ${k.ring} - a.x, 0.0);
  o *= 1.0 - ${k.dark} * (1.0 - exp(-neg * 4.0));
  let ref_ = ${k.ref} * heirA[8].w * pow(clamp(Bl, 0.02, 0.6) / 0.1, ${k.rel});
  let add = ref_ * s / (1.0 + ${k.hold} * max(Bl - 0.2, 0.0) + ${k.hold} * 0.3 * max(lum(o) - 0.4, 0.0));
  let amb_ = clamp(bg.rgb / max(lum(bg.rgb), 1e-4), vec3f(0.6), vec3f(1.5));
  o += add * heirA[8].rgb * mix(vec3f(1.0), amb_, ${k.bleed});
  o = o * (1.0 - m.a) + m.rgb;
  let dbg = ${k.debug};
  if (dbg > 0.5) {
    if (dbg < 1.5) { o = vec3f(a.x * 0.5); } else if (dbg < 2.5) { o = vec3f(tau * 5.0); } else if (dbg < 3.5) { o = vec3f(m.a * 2.0); } else { o = vec3f(max(b.a, 0.0), max(-b.a, 0.0), 0.0); }
  }
  return vec4f(clamp(o / lg, vec3f(0.0), vec3f(60.0)), z);
}`;
