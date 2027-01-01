import { L } from '../../layout.js';
import { formRocks, PLANES } from './rock-form.js';
import { isCushion, mossMaterial, tagCushion } from './rock-moss.js';

const f4 = (v) => (+v).toFixed(4);
const A0 = '  let Q = triS(wp, si.n,',
  A1 = '  var n = Q.n; rough += Q.r;',
  A2 = '  s.albedo = max(alb, vec3f(0.0));';

const help = (l) => /* wgsl */ `
const srfRockL = ${l};
const srfRockWater = ${f4(L.water)};
fn srfRockH(k: f32, r: f32) -> f32 { return fract((k * 0.6180339 + r * 17.31) * 7.13); }

fn srfRockP(k: i32, r: f32) -> vec4f {
  let fk = f32(k); let h = srfRockH(fk, r); let h2 = srfRockH(fk + 11.0, r);
  if (k == 0) { return vec4f(normalize(vec3f((h - 0.5) * 0.5, 1.0, (h2 - 0.5) * 0.5)), 0.9); }
  if (k <= 5) {
    let a = r * 37.0 + (fk + (h - 0.5) * 0.6) * 1.2566;
    return vec4f(normalize(vec3f(cos(a), 0.05 + h2 * 0.4, sin(a))), 0.8 + h * 0.1);
  }
  let a = r * 37.0 + (fk * 2.094 + 0.6 + (h - 0.5) * 0.8);
  return vec4f(normalize(vec3f(cos(a), 0.9 + h2 * 0.5, sin(a))), 0.84 + h * 0.08);
}
struct SrfRockS { g: vec3f, h: vec2f, m: vec3f };
fn srfRockS(p: vec3f, n: vec3f, sc: f32, o: vec2f, lod: f32) -> SrfRockS {
  var w = pow(abs(n) + 1e-4, vec3f(8.0)); w /= (w.x + w.y + w.z); w = max(w - 0.06, vec3f(0.0)); w /= (w.x + w.y + w.z);
  var r: SrfRockS; let q = p * sc;
  if (w.x > 0.0) {
    let a = srfLod(q.zy + o, srfRockL, lod); r.g += vec3f(0.0, a.y - 0.5, a.x - 0.5) * w.x; r.h += a.zw * w.x;
    r.m += srfLod(q.zy + o, srfRockL + 1, lod).rgb * w.x;
  }
  if (w.y > 0.0) {
    let a = srfLod(q.xz + o + 0.31, srfRockL, lod); r.g += vec3f(a.x - 0.5, 0.0, a.y - 0.5) * w.y; r.h += a.zw * w.y;
    r.m += srfLod(q.xz + o + 0.31, srfRockL + 1, lod).rgb * w.y;
  }
  if (w.z > 0.0) {
    let a = srfLod(q.xy + o + 0.67, srfRockL, lod); r.g += vec3f(a.xy - 0.5, 0.0) * w.z; r.h += a.zw * w.z;
    r.m += srfLod(q.xy + o + 0.67, srfRockL + 1, lod).rgb * w.z;
  }
  r.g = (r.g - n * dot(r.g, n)) * 2.0; return r;
}
`;

const PRE = /* wgsl */ `
let rkOn = gVary.x < -3.0 && srfK(7) > 0.0;
let rkK = select(0.0, clamp(srfK(7), 0.0, 1.6), rkOn);
let rkAlt = saturate(srfD(1));
var Q = Q0;
var rkS: SrfRockS; rkS.m = vec3f(0.5, 0.5, 0.0); rkS.h = vec2f(0.5, 0.62);
var rkN = si.n; var rkCrease = 0.0; var rkFace = 0.0; var rkFlat = 0.0; var rkPair = 0.0;
let rkQ = vec3f(si.uv.x, -gVary.x - 8.0, si.uv.y);
if (rkOn) {
  let sc = 1.1;
  rkS = srfRockS(wp, si.n, sc, vec2f(rnd * 5.3, rnd * 2.9), log2(max(fpx * sc * 1024.0, 1.0)));
  let wq = normalize(rkQ + vec3f(0.0, 1e-4, 0.0)) + (rkS.m.rgr - 0.5) * vec3f(0.14, 0.1, -0.12);
  var f1 = 9.0; var f2 = 9.0; var n1 = vec3f(0, 1, 0); var n2 = n1; var k1i = 0; var k2i = 0;
  for (var k = 0; k < ${PLANES}; k++) {
    let p = srfRockP(k, rnd); let d = dot(wq, p.xyz); if (d <= 0.05) { continue; }
    let f = p.w / d;
    if (f < f1) { f2 = f1; n2 = n1; k2i = k1i; f1 = f; n1 = p.xyz; k1i = k; } else if (f < f2) { f2 = f; n2 = p.xyz; k2i = k; }
  }
  let inv = vec3f(1.0, 1.0 / gVary.y, 1.0 / gVary.w);
  let gap = f2 - f1; let soft = 0.025 + fpx * 8.0;
  let bl = 0.5 * (1.0 - smoothstep(0.0, soft, gap));
  let fn1 = normalize(mix(normalize(n1 * inv), normalize(n2 * inv), bl));
  rkFlat = smoothstep(-0.1, 0.4, dot(fn1, si.n)) * smoothstep(-1.3, -0.6, rkQ.y);
  rkN = norm_safe(mix(si.n, fn1, mix(0.9, 0.7, rkAlt) * rkFlat * min(rkK, 1.0)));
  rkCrease = (1.0 - smoothstep(0.0, 0.045 + fpx * 8.0, gap)) * rkFlat;
  rkPair = srfRockH(f32(min(k1i, k2i) * 9 + max(k1i, k2i)) + 40.0, rnd);
  rkFace = (mix(srfRockH(f32(k1i) + 23.0, rnd), srfRockH(f32(k2i) + 23.0, rnd), bl) - 0.5) * rkFlat;
  let kk = min(rkK, 1.0);
  Q.n = norm_safe(rkN + (Q0.n - si.n) * (1.0 - 0.4 * kk) - rkS.g * mix(0.9, 1.3, rkAlt) * rkK);
  Q.col = mix(Q0.col, vec3f(1.0), 0.3 * kk);
}
`;

const BODY = /* wgsl */ `
var rkCap = 0.0; var rkBand = 0.0;
if (rkOn) {
  let below = max(1.0 - rkQ.y, 0.0); let pond = saturate(-gVary.z - 2.0);
  let k1 = min(rkK, 1.3); let kk = min(rkK, 1.0);
  let side = 1.0 - smoothstep(0.6, 0.92, abs(rkN.y));
  let lean = dot(rkN, normalize(vec3f(0.6 * cos(rnd * 23.0), 0.8, 0.6 * sin(rnd * 23.0))));
  alb *= 1.0 + (rkFace * 0.4 + (lean - 0.3) * 0.0 * rkFlat + (rkS.m.r - 0.5) * 0.7) * k1;
  alb *= mix(vec3f(1.0), vec3f(1.06, 1.0, 0.92), saturate(rkFace * 1.5 + 0.4) * k1);
  ao = mix(ao, 0.9, 0.5 * kk) * (1.0 + (rkN.y - 0.4) * 0.0 * kk);
  let tilt = normalize(vec3f(0.3 * sin(rnd * 40.0), 1.0, 0.3 * cos(rnd * 40.0)));
  let bh = dot(rkQ, tilt) * mix(1.3, 2.4, rkAlt) + rnd * 9.0 + (rkS.m.r - 0.5) * 0.5 + rkFace * 0.5;
  let bi = floor(bh); let bf = bh - bi;
  let br = fract(sin(bi * 12.9898 + rnd * 78.233) * 43758.5453);
  let br2 = fract(br * 7.31 + 0.37);
  let bedOn = side * mix(0.55 * step(0.4, br2), 1.0, rkAlt) * smoothstep(0.25, 0.6, rkS.m.g * 0.6 + B.g * 0.5 + rkAlt * 0.2) * k1;
  let bw = 0.03 + fpx * 12.0;
  let seamB = (1.0 - smoothstep(0.0, bw + 0.05, bf)) * bedOn;
  let lipB = smoothstep(0.8 - bw, 1.0, bf) * bedOn;
  alb *= 1.0 + (br - 0.5) * 0.25 * bedOn - seamB * 0.3 + lipB * 0.12;
  Q.n = norm_safe(Q.n + vec3f(0.0, (lipB * 0.8 - seamB * 0.5 + (bf - 0.5) * 0.25) * bedOn, 0.0));
  let ca = rnd * 91.0; let cn = normalize(vec3f(cos(ca), 0.35, sin(ca)));
  let cd = dot(rkQ, cn) - (fract(rnd * 31.7) - 0.5) * 0.7 + (rkS.m.r - 0.5) * 0.25 + (rkS.h.x - 0.5) * 0.08;
  let split = (1.0 - smoothstep(0.0, 0.025 + fpx * 6.0, abs(cd))) * step(0.45, fract(rnd * 53.1)) * smoothstep(-0.6, 0.2, rkQ.y + (rkS.m.g - 0.5)) * k1;
  let crev = max(rkS.m.b * mix(0.6, 1.0, rkAlt) * k1, split);
  alb *= 1.0 - 0.35 * crev;
  ao *= 1.0 - 0.25 * max(crev, seamB);
  let chipE = smoothstep(0.4, 0.9, rkCrease * step(0.4, rkPair) + (rkS.m.g - 0.6) * 1.2 + (Q.h - 0.5) * 0.6) * smoothstep(0.0, 0.3, rkCrease) * k1;
  alb = mix(alb, mix(alb, vec3f(luma(alb)), 0.35) * 1.3 + 0.003, chipE * 0.6);
  let aw = wp.y - srfRockWater + (B.r - 0.5) * 0.05 + (rkS.m.r - 0.5) * 0.07;
  rkBand = pond * (1.0 - smoothstep(0.06, 0.1, aw)) * kk;
  let damp = pond * (1.0 - smoothstep(0.08, 0.2, aw)) * kk;
  alb *= 1.0 - 0.28 * rkBand - 0.06 * damp;
  wet = max(wet, rkBand * 0.8);
  let own = fract(rnd * 7.77);
  let cover = smoothstep(0.4, 0.8, rkN.y + (rkS.m.g - 0.5) * 0.4) * (1.0 - smoothstep(0.25, 0.8, below + (B.g - 0.5) * 0.4)) * (0.12 + 0.45 * own + 0.25 * moss + 0.2 * rkAlt);
  let cw = 0.03 + fpx * 8.0;
  rkCap = smoothstep(1.0 - cover - cw, 1.0 - cover + cw, rkS.m.g + (Q.h - 0.5) * 0.3 + (B.b - 0.5) * 0.1) * step(0.03, cover) * (1.0 - damp) * kk;
  hold -= side * 0.06 * kk;
  alb *= mix(vec3f(1.0), mix(vec3f(1.05, 1.065, 1.21), vec3f(1.1, 1.115, 1.31), rkAlt), kk);
}
`;

const POST = /* wgsl */ `
if (rkOn) {
  var cu = 0.5; var tf = 0.5;
  if (rkCap > 0.01) {
    cu = mix(0.5, cushion(uv * 45.0), 0.4 + 0.6 * fine); tf = mix(0.5, vnoise(uv * 160.0 + 3.1), fine);
  }
  let tuft = saturate(cu * 0.9 + (B.g - 0.5) * 0.6 + (tf - 0.5) * 0.6 + (rkS.m.r - 0.5) * 0.8 + 0.05);
  let mcol = mix(vec3f(0.022, 0.03, 0.01), vec3f(0.058, 0.07, 0.022), tuft);
  alb = mix(alb, mcol, rkCap * 0.85 * (1.0 - mk * 0.5));
  rough = mix(rough, 0.92, rkCap); spec = mix(spec, 0.3, rkCap);
  ao = mix(ao, 0.7 + 0.45 * cu, rkCap * 0.8);
  n = norm_safe(mix(n, rkN + (Q0.n - si.n) * 0.8 + vec3f(tf - 0.5, 0.0, cu - 0.5) * 0.8, rkCap * 0.7));
  rough = max(rough, mix(0.8, 0.5, rkBand) * min(rkK, 1.0)); spec *= mix(1.0, 0.85, (1.0 - rkBand) * min(rkK, 1.0));
  s.model = vec4f(0.0, 0.0, mix(-0.45 - 0.4 * max(rkCap, mk), 0.0, rkBand) * min(rkK, 1.0), 6.0);
}
`;

let pending = null;
const isRock = (p) =>
  p.mat === 'rock' &&
  /^ground/.test(p.name || '') &&
  !p.far &&
  !p.instances &&
  !p.material &&
  !p.rig &&
  p.geometry?.index &&
  p.geometry.wind &&
  p.geometry.extra &&
  p.geometry.color &&
  p.geometry.uv;

export default {
  textures: [{ name: 'rock', h: 'rock-h.jpg', m: 'rock-m.jpg', gain: 14, cav: 1.2 }],
  materials(M, ctx) {
    if (ctx.tune?.rock_moss !== 0 && M.bark) M.bark = mossMaterial(M.bark, ctx.tex.rock ?? 0);
    const m = M.rock;
    if (!m?.wgsl) return;
    const s = m.wgsl,
      i = s.indexOf(A0),
      j = s.indexOf(A1),
      k = s.indexOf(A2);
    if (i < 0 || j < i || k < j) return;
    const e = s.indexOf('\n', i);
    M.rock = {
      ...m,
      wgsl:
        s.slice(0, i) +
        s.slice(i, e).replace('let Q =', 'let Q0 =') +
        PRE +
        s.slice(e, j) +
        BODY +
        s.slice(j, k) +
        POST +
        s.slice(k) +
        help(ctx.tex.rock ?? 0),
    };
  },
  prepare(parts, ctx) {
    pending = null;
    if (ctx.opts?.draft) return parts;
    try {
      const t0 = performance.now(),
        stats = {};
      pending = parts
        .filter(isRock)
        .map((p) => ({
          pos: p.geometry.position,
          index: p.geometry.index,
          g: formRocks(p.geometry, { carve: ctx.tune?.rock_carve !== 0, stats }),
        }));
      const moved = pending.map((r) => [r.pos, r.g.position]);
      if (ctx.tune?.rock_moss !== 0)
        for (const p of parts)
          if (isCushion(p))
            pending.push({ pos: p.geometry.position, index: p.geometry.index, g: tagCushion(p.geometry, moved) });
      globalThis.srfRockStats = { ...stats, ms: Math.round(performance.now() - t0) };
    } catch (e) {
      pending = null;
      console.warn('rock form skipped: ' + (e.stack || e));
    }
    return parts;
  },
  late(parts) {
    if (!pending) return parts;
    for (const p of parts) {
      if (!isRock(p) && !isCushion(p)) continue;
      const r = pending.find((r) => r.pos === p.geometry.position && r.index === p.geometry.index);
      if (r) p.geometry = { ...p.geometry, ...r.g };
    }
    pending = null;
    return parts;
  },
};
