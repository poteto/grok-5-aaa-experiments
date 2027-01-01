import { U, B } from '../../../../engine/frame/base.js';
import { COMMON_WGSL } from '../../../../engine/shaders/common.js';
import { L, FRAME } from '../../../plan/ground.js';
import * as heirPlan from '../../../plan/light.js';
import { LUT_N, LUT_LO, LUT_SPAN } from './tone.js';
import { brickWGSL, CELLS } from './brick.js';

const f = (v) => (+v).toFixed(4);
const top = Math.max(L.crown, FRAME.roof3 ? FRAME.top : 0) + 0.2;

const HOUSE = /* wgsl */ `
const G_A0 = vec3f(${f(L.x0 - 0.3)}, -2.0, ${f(L.z0 - 0.5)}); const G_A1 = vec3f(${f(L.x1 + 0.2)}, ${f(top)}, ${f(L.z1 + 0.2)});
const G_B0 = vec3f(${f(L.wx0 - 0.3)}, -2.0, ${f(L.wz0 - 0.3)}); const G_B1 = vec3f(${f(L.wx1 + 0.2)}, ${f(L.wTop + 0.6)}, ${f(L.wz1 + 0.6)});
fn gOut(p: vec3f, a: vec3f, b: vec3f) -> f32 { return length(max(max(a - p, p - b), vec3f(0.0))); }
fn gOutside(p: vec3f) -> f32 { return min(gOut(p, G_A0, G_A1), gOut(p, G_B0, G_B1)); }
fn gExit(ro: vec3f, inv: vec3f, a: vec3f, b: vec3f) -> f32 { let t0 = (a - ro) * inv; let t1 = (b - ro) * inv;
  let n = min(t0, t1); let x = max(t0, t1); let s = max(max(n.x, n.y), max(n.z, 0.0)); let e = min(min(x.x, x.y), x.z);
  return select(0.0, e, e > s);
}
fn gLeave(ro: vec3f, rd: vec3f) -> f32 { let inv = 1.0 / select(rd, vec3f(1e-5), abs(rd) < vec3f(1e-5));
  return max(gExit(ro, inv, G_A0, G_A1), gExit(ro, inv, G_B0, G_B1));
}
`;

const heirV3 = (v) => `vec3f(${v.map(f).join(', ')})`;
const HEIR_SPILL = (heirPlan.OPENINGS || []).filter((o) => o.spill > 0);

const SPILL = /* wgsl */ `
fn heirSpill(wp: vec3f) -> f32 {
  var k = 0.0;
  ${HEIR_SPILL.map((o) => {
    const R = o.spillR || [o.w + 0.6, o.h + 0.8, 1.6],
      c = o.spillAt || o.at;
    return `  { let q = wp - ${heirV3(c)}; let t = dot(q, ${heirV3(heirPlan.SUN_DIR)});
    let e = vec3f(dot(q, ${heirV3(heirPlan.SUN_U)}) / ${f(R[0])}, dot(q, ${heirV3(heirPlan.SUN_V)}) / ${f(R[1])}, t / ${f(R[2])});
    k = max(k, ${f(o.spill)} * (1.0 - smoothstep(0.45, 1.25, length(e)))); }`;
  }).join('\n')}
  return k;
}
`;
export const NL = 15 + CELLS / 4;
export const LIGHT =
  U(0) +
  B(['col', 'ind', 'alb', `G:array<vec4f, ${NL}>`]) +
  HOUSE +
  SPILL +
  brickWGSL(15) +
  /* wgsl */ `
fn heirGreen(al: vec3f) -> f32 { return smoothstep(1.05, 1.5, al.g / max(max(al.r, al.b), 1e-4)); }
fn gSat(c: vec3f, s: f32) -> vec3f { return max(mix(vec3f(lum(c)), c, s), vec3f(0.0)); }
fn heirSpread(rel: f32, leaf: f32) -> f32 {
  let s = rel * (G[3].x - 1.0); let m = max(select(log2(G[3].z), log2(G[13].y), s > 0.0), 1e-3);
  return exp2(m * tanh(clamp(s / m, -8.0, 8.0)) * select(1.0, mix(G[13].z, 1.0, leaf), s > 0.0));
}
fn gKnee(c: vec3f, k: f32, amt: f32) -> vec3f {
  let y = lum(c); if (y <= k || amt <= 0.0) { return c; }
  let o = y - k; return c * ((k + o / (1.0 + o * amt / k)) / y);
}
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let p = vec2i(i.pos.xy); let c = textureLoad(col, p, 0).rgb; let I = textureLoad(ind, p, 0);
  var res: vec3f;
  if (I.a > 900.0) { res = gKnee(gSat(c, G[7].y) * G[6].w, G[7].z, 0.6); }
  else {
    let A = textureLoad(alb, p, 0); let al = A.rgb * A.rgb; let leaf = A.a;
    var D = max(c - I.rgb, vec3f(0.0)); var N = min(I.rgb, c);
    let vp = vpos(i.uv, I.a); let wp = G[8].xyz + P.right.xyz * vp.x + P.up.xyz * vp.y + P.fwd.xyz * vp.z;
    if (any(al > vec3f(0.0))) {
      let rel = log2(max(lum(I.rgb) / max(lum(al), 0.03), 1e-3) / G[3].y);
      let k = heirSpread(rel, leaf);
      let fg = mix(G[1].rgb, vec3f(1.0), G[13].w * (1.0 - leaf) * smoothstep(0.0, 1.5, rel));
      N = gSat(N, G[1].w) * fg * mix(G[4].rgb, G[5].rgb, smoothstep(-2.5, 1.5, rel)) * k * mix(1.0, G[3].w, leaf);
      var E = gKnee(N, G[12].z, G[12].y);
      if (G[14].x > 0.0 && leaf < 0.5) { let b = heirBrick(wp, al); E = mix(E, N * b.y, b.x * G[14].x * (1.0 - leaf)); }
      N = E;
      if (G[11].w > 0.0) { let sp = heirSpill(wp) * G[11].w * mix(1.0, G[12].x, leaf);
        if (sp > 0.0) { let occ = 0.0;
          N *= 1.0 + G[11].rgb * sp * mix(1.0, 0.4 + 1.2 * occ, G[13].x);
        }
      }
      D *= G[0].rgb;
      D = mix(gSat(D * G[9].rgb, G[9].w), D, leaf);
      D = gKnee(mix(D, gSat(D * G[2].rgb, G[2].w) * G[0].w, leaf), G[5].w, mix(G[4].w, G[12].w, leaf));
      if (leaf > 0.0 && G[14].y < 1.0) {
        let g = heirGreen(al) * leaf; N = gSat(N, mix(1.0, G[14].y, g)); D = gSat(D, mix(1.0, G[14].z, g));
      }
    }
    res = D + N;
    let far = max(smoothstep(0.5, 4.0, gOutside(wp)), step(60.0, I.a));
    if (far > 0.0) {
      let tree = select(0.0, 1.0, all(al == vec3f(0.0)));
      let x = gSat(c, mix(G[7].x, G[10].w, tree)) * mix(G[6].rgb, G[10].rgb, tree);
      res = mix(res, x * pow(max(lum(x), 1e-4), G[7].w - 1.0), far);
    }
  }
  return vec4f(clamp((res + 1e-4) / (c + 1e-4), vec3f(0.0), vec3f(8.0)), 1.0);
}`;
export const MULTIPLY = {
  color: { srcFactor: 'zero', dstFactor: 'src' },
  alpha: { srcFactor: 'zero', dstFactor: 'one' },
};

export const AIR =
  COMMON_WGSL +
  `struct VU { lo: vec4f, hi: vec4f, g0: vec4f, gi: vec4f, k: vec4f, k2: vec4f };` +
  U(1) +
  B(['cz', 'nz:3', 'fld:3', 'lit:3', 'V:VU', 'G:array<vec4f, 8>'], 1) +
  HOUSE +
  /* wgsl */ `
fn hg(mu: f32, g: f32) -> f32 { return (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * mu, 1.5)); }
fn draine(mu: f32, g: f32, a: f32) -> f32 {
  return hg(mu, g) * (1.0 + a * mu * mu) / (1.0 + a * (1.0 + 2.0 * g * g) / 3.0);
}
fn N3(p: vec3f) -> f32 { return textureSampleLevel(nz, repSamp, p, 0.0).r; }
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let z = textureLoad(cz, min(vec2i(i.uv * vec2f(textureDimensions(cz))), vec2i(textureDimensions(cz)) - 1), 0).a;
  let vp = vpos(i.uv, 1.0); let rd0 = P.right.xyz * vp.x + P.up.xyz * vp.y + P.fwd.xyz; let rl = length(rd0);
  let rd = rd0 / rl;
  let ro = F.camPos.xyz; let tEnd = min(z * rl, 40.0);
  let inv = 1.0 / select(rd, vec3f(1e-5), abs(rd) < vec3f(1e-5));
  let ta = (V.lo.xyz - ro) * inv; let tb = (V.hi.xyz - ro) * inv;
  let t0 = max(max(max(min(ta.x, tb.x), min(ta.y, tb.y)), min(ta.z, tb.z)), 0.3);
  let t1 = min(min(min(max(ta.x, tb.x), max(ta.y, tb.y)), max(ta.z, tb.z)), tEnd);
  var L = vec3f(0.0); var T = 1.0;
  if (t1 > t0) {
    let mu = dot(rd, F.sunDir.xyz);
    let ph0 = 0.45 * hg(mu, 0.75) + 0.55 * draine(mu, 0.5, 6.0);
    let ph1 = mix(0.11, ph0, G[1].z);
    let ph = ph1 / (1.0 + ph1 * G[1].w);
    const n = 32; let j = ign(i.pos.xy); let len = t1 - t0; let tm = P.fr.w;
    let sc0 = F.sunColor.rgb * F.skyHorizon.rgb;
    let sunC = mix(sc0 * vec3f(1.05, 1.0, 0.92), vec3f(luma(sc0)) * vec3f(0.96, 1.0, 1.05), G[7].y) * G[2].rgb * ph * P.vol.w * G[0].x;
    let c0 = ssvCoord(ro).xyz; let cd = ssvCoord(ro + rd).xyz - c0;
    let s0 = vec2f(dot(F.ssvX.xyz, ro), dot(F.ssvY.xyz, ro)); let sd = vec2f(dot(F.ssvX.xyz, rd), dot(F.ssvY.xyz, rd));
    let wdir = vec3f(F.wind.x, 0.0, F.wind.y);
    let drift = wdir * tm * 0.12 + vec3f(0.0, tm * 0.03, 0.0);
    var acc = vec3f(0.0); var od = 0.0;
    var prev = 0.0;
    for (var s = 0; s < n; s++) {
      let f1 = f32(s + 1) / f32(n); let e = len * f1 * (0.5 + 0.5 * f1); let a = prev; let dt = e - a; prev = e;
      let ts = t0 + a + dt * j; let p = ro + rd * ts; let uvw = (p - V.g0.xyz) * V.gi.xyz;
      let fl = textureSampleLevel(fld, linSamp, uvw, 0.0);
      if (fl.r < 0.004) { continue; }
      let lt = textureSampleLevel(lit, linSamp, uvw, 0.0);

      let q = p - drift - gustCarry(p, tm);
      let n1 = N3(q * vec3f(0.09, 0.16, 0.09));
      let lay = 0.55 + 0.9 * smoothstep(0.25, 0.75, N3(q * vec3f(0.05, 0.3, 0.05) + 0.37));
      let base = P.vol.x * fl.r * 2.5 * V.k.x * (0.55 + 0.9 * n1);
      let shaft = P.vol.x * 2.6 * fl.b * (0.6 + 0.8 * n1) * lay * G[0].z;
      let air = base + shaft;
      var mist = 0.0;
      if (fl.g + fl.a > 0.01) {
        let n2 = N3(q * vec3f(0.22, 0.42, 0.22) + vec3f(0.0, -tm * 0.02 * fl.a, 0.0) + n1 * 0.2);
        mist = (P.vol.y * fl.g * 1.6 * smoothstep(0.3, 0.8, n2 * 0.7 + n1 * 0.5) + P.vol.z * fl.a * (0.2 + 1.5 * n2)) * G[6].w;
      }
      let fade = mix(0.2, 1.0, smoothstep(G[1].x, G[1].y, ts)) * P.pr.w * dt;
      let sep = mix(1.0, mix(V.k.y, V.k.z, smoothstep(0.15, 0.85, lt.a)), G[2].w);
      var vis = 0.0; var visW = 0.0;
      if (lt.a > 0.004) {
        for (var k = 0; k < 3; k++) {
          let u = t0 + a + dt * (f32(k) + j) / 3.0; let c = c0 + cd * u;
          let v = ssvCmp(c.xy, c.z);
          if (v > 0.0) { let sm = s0 + sd * u; let st = tnoise(sm * vec2f(0.5, 0.38));
            visW += v * mix(1.0, 0.3 + smoothstep(0.5, 0.62, st) * 1.9, G[0].w); vis += v;
          }
        }
      }
      vis /= 3.0; visW /= 3.0;
      if (vis > 0.0) { let ck = cloudSun(p); vis *= ck; visW *= ck; }
      let amb = lt.rgb * V.k2.x * stormAmb() * G[0].y;
      let hum = G[5].x * (0.6 + 0.8 * n1) * smoothstep(2.0, 9.0, ts);
      acc += (sunC * (visW * sep * air * (0.55 + 0.45 * smoothstep(0.2, 2.0, p.y)) + vis * 0.8 * mist + vis * hum * G[5].y) + amb * (base * 0.3 + shaft * 0.08 + mist + hum * G[5].w * G[6].rgb)) * fade;
      od += (base + shaft * 0.5 + mist + hum + G[7].w * (1.0 - vis)) * fade;
    }
    T = exp(-od); L = acc * (0.5 + 0.5 * T);
  }
  L = L / (1.0 + lum(L) / G[5].z);
  let sky = z >= 900.0; let far = select(min(z * rl, 160.0), 160.0, sky);
  let keep = mix(1.0, G[7].x, select(smoothstep(1.0, 8.0, gOutside(ro + rd * z * rl)), 1.0, sky));
  L *= keep; T = mix(1.0, T, keep);
  let ex = min(gLeave(ro, rd), 40.0); let e = max(far - ex - G[3].w, 0.0);
  let pm = ro + rd * (ex + e * 0.5);
  let tr = 1.0 - min(G[7].z, 1.0 - exp(-e * G[3].x * exp(-max(pm.y, 0.0) * G[4].w) * select(1.0, 1.0 - smoothstep(0.03, 0.3, rd.y), sky)));
  let up = shIrradiance(vec3f(0.0, 1.0, 0.0));
  let hzc = (mix(vec3f(luma(up)), up, 0.6) * G[3].z + F.sunColor.rgb * G[3].y * (0.08 + hg(saturate(dot(rd, F.sunDir.xyz)), 0.6))) * G[4].rgb;
  L += T * (1.0 - tr) * hzc; T *= tr;
  return vec4f(L, T);
}`;

export const FILM =
  U(0) +
  B(['src', 'blm', 'wide', 'sm:s', 'lut:3', 'G:array<vec4f, 3>']) +
  /* wgsl */ `
fn h3(p: vec2f, s: f32) -> f32 {
  var q = fract(vec3f(p, s) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.x + q.y) * q.z);
}
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  var c = textureLoad(src, vec2i(i.pos.xy), 0).rgb;
  let b = textureSampleLevel(blm, sm, i.uv, 0.0).rgb;
  let wd = textureSampleLevel(wide, sm, i.uv, 0.0).rgb;
  c = mix(c, mix(b, wd, G[0].y) * G[2].rgb, G[0].x);
  let bb = mix(log2(max(lum(mix(b, wd, 0.5)), 1e-5) / 0.18), log2(max(lum(c), 1e-5) / 0.18), 0.35) - G[1].y;
  c *= G[1].w * exp2(-select(G[1].z, G[1].x, bb > 0.0) * bb);
  let q = (i.uv * 2.0 - 1.0) / P.pr.xy; c *= pow(1.0 / (1.0 + dot(q, q)), G[0].z);
  let t = saturate((log2(max(c, vec3f(1e-7)) / 0.18) - (${f(LUT_LO)})) / ${f(LUT_SPAN)});
  var o = textureSampleLevel(lut, sm, t * ${f((LUT_N - 1) / LUT_N)} + ${f(0.5 / LUT_N)}, 0.0).rgb;
  let ol = lum(o);
  let fr = (floor(P.fr.w * 60.0 + 0.25) % 997.0) * 0.37;
  let g = h3(floor(i.pos.xy * 0.75), fr) + h3(i.pos.xy, fr + 7.1) - 1.0;
  o += g * (G[0].w * (0.4 + 1.2 * ol * (1.0 - ol) * 2.0) + 0.002);
  return vec4f(clamp(o, vec3f(0.0), vec3f(1.0)), 1.0);
}`;

export function route(pc) {
  if (pc.gradeRoute) return pc.gradeRoute;
  const R = (pc.gradeRoute = {}),
    pass = pc.pass.bind(pc);
  pc.pass = (enc, name, target, res, load) => {
    const x = R[name],
      O = x && pc.P[x.to];
    if (!O?.pipe) return pass(enc, name, target, res, load);
    x.ok ??= O.names.every((n) => n === 'P' || n === 'sm' || x.res[n] || res?.[n]);
    return x.ok ? pass(enc, x.to, target, { ...res, ...x.res }, load) : pass(enc, name, target, res, load);
  };
  return R;
}
