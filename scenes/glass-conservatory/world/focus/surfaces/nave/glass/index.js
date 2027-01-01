import { joinCover } from '../../../../../fast/cpu/cover.js';

import { findPanes, describe, encode } from './panes.js';
import * as W from '../../../../layout.js';

const DEF = [1, 1, 1, 1, 1, 1, 1];
const f = (v) => (+v).toFixed(3);

const VERT = `fn materialVertex(v: VIn, inst: Instance, wp: vec3f, n: vec3f) -> vec3f { return wp; }`;

const lib = (dew, soil) => {
  return /* wgsl */ `
const srfNaveGlassDew: i32 = ${dew};
const srfNaveGlassSoil: i32 = ${soil};
fn srfNaveGlassKnob(i: i32, d: f32) -> f32 { return max(d + srfNaveGlassD(i), 0.0); }
fn srfNaveGlassBg(uv: vec2f, lod: f32) -> vec3f {
  return min(textureSampleLevel(matTex0, linSamp, clamp(uv, vec2f(0.001), vec2f(0.999)), lod).rgb, vec3f(80.0));
}
fn srfNaveGlassZ(uv: vec2f) -> f32 {
  let d = textureLoad(matTex1, vec2i(clamp(uv, vec2f(0.0), vec2f(0.9999)) * F.viewport.xy), 0); return d.r + d.g;
}

fn srfNaveGlassHG(mu: f32, g: f32) -> f32 {
  return (1.0 - g * g) / (4.0 * PI * pow(max(1.0 + g * g - 2.0 * g * mu, 1e-3), 1.5));
}
fn srfNaveGlassBand(x: f32, a: f32, b: f32, w: f32) -> f32 {
  return saturate((min(x + 0.5 * w, b) - max(x - 0.5 * w, a)) / w);
}

fn srfNaveGlassCell(q: vec2f, cell: i32, flip: bool, lod: f32) -> vec2f {
  let m = vec2f(1.5, 0.75) * exp2(lod) / 512.0 * 2.0;
  var c = clamp(vec2f(select(q.x, 1.0 - q.x, flip), 1.0 - q.y), m, 1.0 - m);
  return (vec2f(f32(cell % 4), f32(cell / 4)) + c) * vec2f(0.25, 0.5);
}

fn srfNaveGlassSoft(uv: vec2f, rad: f32, zg: f32, c0: vec3f) -> vec3f {
  var acc = c0; var wsum = 1.0;
  let asp = vec2f(F.viewport.y * F.viewport.z, 1.0);
  for (var i = 0; i < 8; i++) {
    let a = f32(i) * 2.39996; let r = rad * sqrt((f32(i) + 0.5) / 8.0);
    let p = uv + vec2f(cos(a), sin(a)) * r * asp;
    if (srfNaveGlassZ(p) > zg - 0.05) { acc += srfNaveGlassBg(p, 3.0); wsum += 1.0; }
  }
  return acc / wsum;
}

fn srfNaveGlassHouse(d: vec3f, shift: f32, blur: f32) -> f32 {
  let az = atan2(d.z, d.x);
  let el = d.y + shift;
  let m = tnoise4(vec2f(az * 0.9, 0.37));
  let m2 = tnoise4(vec2f(az * 3.1, el * 2.0 + 0.61));
  let sky0 = (m.r - 0.5) * 0.3 + (m2.g - 0.5) * 0.08;
  let e = 0.035 + blur;
  var open = smoothstep(sky0 - e, sky0 + e, el);
  open *= 0.55 + 0.45 * smoothstep(0.35, 0.6, tnoise(vec2f(az * 1.7 + 0.3, el * 1.2)));
  let w = max(blur, 0.004);
  let rib = srfNaveGlassBand(abs(fract(az / 0.22 + 0.5) - 0.5) * 0.22, -1.0, 0.008, w);
  let bar = srfNaveGlassBand(abs(fract(el / 0.13 + 0.5) - 0.5) * 0.13, -1.0, 0.004, w);
  return open * (1.0 - 0.75 * rib) * (1.0 - 0.45 * bar);
}
`;
};

const BODY = /* wgsl */ `
fn transparentShade(si: SurfaceIn) -> vec4f {
  let K = srfNaveGlassK();
  let u1 = dpdx(si.uv); let u2 = dpdy(si.uv);
  if (K < 0.01 || gVary.x < 0.5) { return srfNaveGlassPrev(si); }
  let kk = min(K, 1.0);
  let kSet = srfNaveGlassKnob(0, D0) * K; let kRef = srfNaveGlassKnob(1, D1) * K;
  let kDew = srfNaveGlassKnob(2, D2) * K;
  let kSoil = srfNaveGlassKnob(3, D3) * K; let kFwd = srfNaveGlassKnob(4, D4) * K;
  let kTint = srfNaveGlassKnob(5, D5) * K;
  let kLift = srfNaveGlassKnob(6, D6);
  let code = round(gVary.x); let fl = u32(code) & 127u; let key = floor(code / 128.0);
  let roof = (fl & 2u) != 0u; let fresh = (fl & 16u) != 0u; let wing = (fl & 32u) != 0u; let endl = (fl & 64u) != 0u;
  let damp = si.col.x; let soil = si.col.y; let algK = si.col.z;
  let slope = gVary.w;

  var T = vec3f(gVary.y, 0.0, gVary.z); T = norm_safe(T - si.n * dot(T, si.n));
  var B = cross(si.n, T); if (B.y < 0.0) { B = -B; }

  var sz = max(si.extra.xy, vec2f(0.05)); var uv = si.uv;
  let fpx = clamp(max(length(u1), length(u2)), 0.0004, 0.3);
  let fpn = clamp(min(length(u1), length(u2)), 0.0004, 0.3);
  let fwy = clamp(length(vec2f(u1.y, u2.y)), 0.0004, 0.4);

  var lapLo = roof && (fl & 4u) != 0u; var lapHi = roof && (fl & 8u) != 0u; var sub = 0.0;
  if (roof && sz.y > 1.15) {
    let cut = sz.y * (0.46 + 0.08 * fract(key * 0.618));
    if (uv.y > cut) { uv.y -= cut; sz.y -= cut; lapLo = true; sub = 1.0; } else { sz.y = cut; lapHi = true; }
  }
  let id = vec3f(key * 0.731 + sub * 13.1, key * 0.137 + 3.1, sub * 3.7 + 1.3);
  let h1 = hash33(id); let h2 = hash33(id + 17.31); let h3 = hash33(id * 1.7 + 41.3);
  let q = saturate(uv / sz); let qc = q * 2.0 - 1.0;
  let old = select(1.0, 0.2, fresh);

  let turned = h3.x < 0.25;
  let sw = select(uv, uv.yx, turned);
  let o2 = h1.xy * 9.0;
  let nzA = tnoise4(sw * vec2f(0.35, 0.9) + o2) - 0.5;
  let k1 = 11.0 + 10.0 * h1.y; let k2 = 27.0 + 14.0 * h2.x;
  let fade1 = saturate(1.6 - fpx * k1 * 0.7); let fade2 = saturate(1.6 - fpx * k2 * 0.7);
  let a1 = sw.y * k1 + nzA.x * 5.0 + h2.z * 6.28; let a2 = sw.y * k2 + nzA.y * 7.0 + sw.x * 4.0;
  let swell = sin(a1) * fade1;
  var wv = vec2f(nzA.z * 0.8 + cos(a2) * 0.15 * fade2, cos(a1) * fade1 + cos(a2) * 0.45 * fade2 + nzA.w * 0.8);
  if (turned) { wv = wv.yx; }
  let tilt = (h1.xy - 0.5) * vec2f(0.16, 0.13);
  let bow = qc * (h2.xy - 0.4) * vec2f(0.12, 0.14) + vec2f(qc.y, qc.x) * (h2.z - 0.5) * 0.08;
  let wave = wv * (0.014 + 0.016 * h3.y) * old;
  var sl = (tilt + bow) * old + wave;
  if (roof) { sl.y += 0.015; }
  sl *= kSet;
  let n = normalize(si.n + T * sl.x + B * sl.y);

  let rd = -si.v; let dist = length(si.wp - F.camPos.xyz);
  let cf = max(dot(rd, F.camFwd.xyz), 0.1);
  let NoV0 = saturate(dot(si.n, si.v));
  let NoV = clamp(dot(n, si.v), 0.03, 1.0);
  let f0 = 0.04 + 0.96 * pow(1.0 - NoV0, 5.0); let Fr0 = 2.0 * f0 / (1.0 + f0);
  let f1 = 0.04 + 0.96 * pow(1.0 - NoV, 5.0); let Fr = 2.0 * f1 / (1.0 + f1);

  let suv = si.fragCoord * F.viewport.zw;
  let bg0 = textureLoad(matTex0, vec2i(si.fragCoord), 0).rgb;
  let zg = dist * cf;

  let L = F.sunDir.xyz; let mu = dot(rd, L); let sh = sunShadowGlass(si.wp);
  let amb = probeAmbientMean(si.wp).rgb;
  let ck = stormAmb();
  let skyUp = skyRadiance(normalize(vec3f(0.3, 0.8, 0.2))) * 0.5 + skyRadiance(normalize(vec3f(-0.4, 0.7, -0.3))) * 0.5;
  let sunC = F.sunColor.rgb * F.skyHorizon.rgb * sh;

  let tpp = mix(fpn, fpx, 0.4) / max(sz.y, 0.2) * 512.0;
  let lod = clamp(log2(max(tpp, 1.0)), 0.0, 5.0);
  let flip = h3.z < 0.5;
  let pick = i32(h2.x * 5.99); let h4s = fract(h1.x * 7.13 + h3.y * 3.7);

  let dewA = saturate((damp - 0.25) / 0.75 + (kDew - 1.0) * 0.5 * step(0.01, damp)) * saturate(kDew * 1.5);
  var mist = 0.0; var drop = 0.0; var dsl = vec2f(0.0); var trk = 0.0; var bead = 0.0;
  if (dewA > 0.01) {
    let lvl = clamp(floor(dewA * 3.0 + (h4s - 0.5) * 1.2), 0.0, 2.0);
    var cell = i32(lvl) * 2 + (pick & 1);
    if (roof && slope < 0.8) { cell = 6 + select(0, 1, dewA > 0.55); }
    let c = srfNaveGlassCell(q, cell, flip, lod);
    let M4 = srfLod(c, srfNaveGlassDew + 1, lod);
    let H4 = srfLod(c, srfNaveGlassDew, lod);
    let stage = select(saturate(dewA * 3.0 - lvl + 0.3), select(dewA / 0.55, (dewA - 0.55) / 0.45, dewA > 0.55), cell >= 6);
    let grow = mix(0.75, 1.3, saturate(stage));
    let on = (1.0 - smoothstep(grow - 0.4, grow + 0.05, M4.g)) * smoothstep(0.0, 0.15, dewA);
    trk = M4.b * on;
    mist = M4.r * on * (1.0 - 0.7 * saturate(trk * (0.6 + lod * 0.4)));
    drop = H4.z * on; dsl = (H4.xy - 0.5) * 2.0 * on; dsl.x *= select(1.0, -1.0, flip);
    bead = srfLod(c, srfNaveGlassDew, min(lod + 2.5, 6.0)).z * on;
  }

  let scell = select(i32(clamp(soil * 5.0 + h2.x * 2.0 - 0.5, 0.0, 5.0)), 6 + (pick & 1), roof && h1.z < 0.5);
  let sc = srfNaveGlassCell(q, scell, h1.x < 0.5, lod);
  let S4 = srfLod(sc, srfNaveGlassSoil + 1, lod);
  let sAmt = soil * kSoil * select(1.0, 0.5, endl) * select(1.0, 0.75, roof && wing);
  let grime = saturate(smoothstep(0.12, 0.75, S4.r * (0.6 + 1.0 * sAmt)) * saturate(sAmt * 1.7));
  let algae = saturate(S4.g * algK * 1.2 * saturate(sAmt * 1.4 - 0.2)) * select(1.0, 0.0, fresh);
  let spots = S4.b * saturate(sAmt * 1.4) * old;

  let bg = bg0;

  let ct = sqrt(1.0 - (1.0 - NoV * NoV) / 2.31);
  var od = vec3f(0.05, 0.02, 0.05) * (0.4 + 1.2 * h2.z);
  if (h3.y < 0.12) { od = vec3f(0.03, 0.03, 0.08); }
  if (fresh) { od = select(vec3f(0.16, 0.04, 0.10), vec3f(0.03, 0.07, 0.18), h1.z < 0.5); }
  if (endl) { od = vec3f(0.0); }
  let tau = exp(-od * (1.0 + 0.25 * swell) * kTint / ct);
  let tint = tau / max(luma(tau), 0.3);
  let graze = 1.0 - NoV0;
  let obl = select(smoothstep(0.1, 0.35, graze), 0.0, endl);
  let tone = ((h1.z - 0.5) * 0.2 + dot(qc, h2.xy - 0.5) * 0.2 * old + swell * 0.04 * old) * (0.5 + 1.0 * obl) * select(1.0, 0.3, endl) + select(0.0, 0.1, fresh);
  let absorb = mix(0.12, 0.22, 1.0 - NoV0);
  let keep0 = (1.0 - Fr0) * (1.0 - absorb);
  var Tc = tint * exp2(tone * kTint) * keep0;

  let R = reflect(rd, n);
  let pr = probeAmbient(si.wp + si.n * 0.3, R);
  var refl0 = pr.rgb;
  if (Fr0 > 0.07 && F.cacheInv.w > 0.5) {
    let c = cacheTrace(si.wp + si.n * 0.2, R, 0.2, 1.18, 20); refl0 = c.rgb + c.a * skyRadiance(R) * 0.35;
  }
  else { refl0 += skyRadiance(R) * 0.04 * probeAmbient(si.wp, R).a; }
  let kr = kRef * obl;
  let h4 = hash33(id + 71.7);
  let sheet = smoothstep(0.3, 0.85, h3.z);
  let Rb = normalize(R + (T * qc.x * (h4.x - 0.5) + B * qc.y * (h4.y - 0.3)) * 0.16 * kSet);
  let R0 = reflect(rd, si.n);
  let hs = srfNaveGlassHouse(Rb, -R0.y * 0.85 + (h4.z - 0.5) * 0.16 + 0.03, 0.012 + fpx / max(dist, 0.5) * 2.0);
  let mean = max(luma(pr.rgb), 0.2);
  let lr = max(luma(refl0), 1e-3);
  let expand = pow(clamp(lr / mean, 0.25, 4.0), 0.6);
  let skyM = min(skyRadiance(normalize(vec3f(R.x, 0.35 + abs(R.y), R.z))), vec3f(10.0));
  let skyN = mix(skyM, vec3f(luma(skyM)), 0.65) * vec3f(1.0, 1.0, 0.97);
  let catchL = hs * (0.15 + 0.85 * sheet);
  let cover = saturate(grime * 0.8 + algae + mist * 0.7);
  let Rr = Fr0 * (1.0 - 0.6 * cover);
  let base = refl0 * Fr0;
  let varied = refl0 * expand * Fr0 * mix(0.4, 1.4, catchL) + skyN * catchL * (0.18 + 0.04 * graze) * (0.6 + 0.8 * h4.x);
  let refl = mix(base, varied, saturate(kr)) + max(varied - base * 0.6, vec3f(0.0)) * max(kr - 1.0, 0.0) * catchL;
  Tc *= 1.0 + (0.08 - 0.2 * catchL) * min(kr, 1.5);
  var Ad = min(max(refl, vec3f(0.0)) * (Rr / Fr0), vec3f(10.0)) * vec3f(0.9, 1.0, 0.93);

  let ph = min(srfNaveGlassHG(mu, 0.75) * 0.6 + srfNaveGlassHG(mu, 0.4) * 0.4, 3.0);
  let glow = sunC * ph * 0.025 * kFwd;

  let lw = 0.018 + 0.01 * h2.x; let sw2 = max(0.005, fwy * 0.8);
  var lap = 0.0; var seam = 0.0; var lip = 0.0;
  if (lapLo) {
    lap = srfNaveGlassBand(uv.y, -1.0, lw, fwy); seam = srfNaveGlassBand(uv.y, -1.0, sw2, fwy);
    lip = srfNaveGlassBand(uv.y, lw, lw + sw2, fwy);
  }
  if (lapHi) { seam = max(seam, srfNaveGlassBand(sz.y - uv.y, -1.0, sw2 * 0.7, fwy)); }
  let lapK = saturate(kSoil);
  let lm = mix(vec3f(1.0), vec3f(0.8, 0.9, 0.82), lap * lapK) * mix(vec3f(1.0), vec3f(0.3, 0.32, 0.26), seam * lapK * (0.55 + 0.45 * saturate(S4.r * 2.0)));
  Tc *= lm; Ad = Ad * lm + lip * lapK * skyUp * 0.04;

  let wide = srfNaveGlassBg(suv, 3.0);
  let dusty = smoothstep(0.55, 0.95, h2.y * 0.6 + soil * 0.6);
  let dust = (dusty * (0.02 + 0.4 * S4.r)) * old * saturate(kSoil) + spots * 0.3;
  Ad += glow * (dust * 2.5 + grime * 0.8);
  Tc *= 1.0 - spots * 0.12;
  let gT = exp(-(grime * 1.7 + algae * 1.8) / max(NoV, 0.6));
  let gAlb = mix(vec3f(0.30, 0.27, 0.21), vec3f(0.17, 0.21, 0.09), saturate(algae * 1.5));
  let gL = gAlb * (min(amb, vec3f(4.0)) * 0.2 + wide * 0.35 + sunC * 0.003);
  Tc *= gT; Ad = Ad * gT + gL * (1.0 - gT);

  let near = saturate(1.5 - lod * 0.45);
  let fog = saturate(mist * 1.3 + bead * 1.2 * (1.0 - near * 0.6) * (1.0 - saturate(trk * 1.5)));
  var pre = bg * Tc + Ad;
  if (fog > 0.01 || drop > 0.02) {
    let soft = srfNaveGlassSoft(suv, 0.015 + 0.025 * fog, zg, wide);
    let broad = srfNaveGlassSoft(suv, 0.1, zg, soft);
    let spread = mix(soft, max(soft, broad), 0.5);
    let lift = mix(spread, vec3f(luma(spread)), 0.3);
    let g0 = min(skyUp, vec3f(8.0)) * 0.12 + min(amb, vec3f(6.0)) * 0.14;
    let gather = mix(g0, vec3f(luma(g0)), 0.7) * kLift;
    let fL = (lift * mix(1.2, 0.95, smoothstep(2.0, 6.0, luma(lift))) + gather) * keep0 * gT + min(glow, vec3f(3.0)) * 0.8 + Ad * 0.3 + gL * (1.0 - gT);
    let fa = saturate(fog * (0.9 + 0.3 * graze)) * 0.85 * min(kDew, 1.15);
    pre = mix(pre, fL, saturate(fa));
    let dc = smoothstep(0.08, 0.3, drop) * near;
    if (dc > 0.01) {
      let s2 = vec2f(dsl.x, dsl.y);
      let lens = srfNaveGlassBg(suv - s2 * vec2f(0.06, 0.1), 2.5);
      let rim = saturate(length(s2) * 1.5);
      let up = saturate(0.5 - s2.y * 1.5);
      let lc = mix(lens * 1.1, mix(lens * 0.3, max(broad * 1.5, skyUp * 0.35), 1.0 - up), rim * 0.7) * keep0 + glow * 1.5;
      pre = mix(pre, lc, dc * 0.7);
    }

  }

  let hv = normalize(L + si.v);
  pre += F.sunColor.rgb * min(D_GGX(saturate(dot(n, hv)), 0.03), 60.0) * 0.05 * step(0.0, dot(n, L)) * sh;

  pre = max(pre, vec3f(0.0));
  let r3 = pre / max(bg0, vec3f(1e-3));
  let keepT = clamp(min(r3.r, min(r3.g, r3.b)), 0.0, 0.92);
  var outc = vec4f(max(pre - bg0 * keepT, vec3f(0.0)), 1.0 - keepT);
  if (kk < 1.0) { outc = mix(srfNaveGlassPrev(si), outc, kk); }
  return outc;
}`;

export default {
  textures: [
    { name: 'nave_glass_dew', h: 'dew-h.jpg', m: 'dew-m.jpg', gain: 5, cav: 0 },
    { name: 'nave_glass_soil', h: 'soil-h.jpg', m: 'soil-m.jpg', gain: 2, cav: 0 },
  ],
  materials(M, ctx) {
    const m = M.glass,
      dew = ctx.tex?.nave_glass_dew,
      soil = ctx.tex?.nave_glass_soil;
    if (!m?.wgsl || dew == null || soil == null) return;
    if (!m.wgsl.includes('fn transparentShade(')) throw new Error('glass shader anchor missing');
    const body = BODY.replace(/\bD([0-6])\b/g, (_, k) => f(DEF[k]));
    M.glass = {
      ...m,
      sceneCopy: true,
      noMerge: true,
      vertexWgsl: VERT,
      wgsl: m.wgsl.replace('fn transparentShade(', 'fn srfNaveGlassPrev(') + ctx.K.wgsl + lib(dew, soil) + body,
    };
  },
  async late(parts, ctx) {
    const G = parts.filter(
      (p) =>
        p.mat === 'glass' &&
        !p.instances &&
        !p.material &&
        p.geometry?.index &&
        p.geometry.uv &&
        p.geometry.extra &&
        p.geometry.normal,
    );
    if (!G.length) return parts;
    await joinCover(ctx.engine);
    const panes = describe(
      G.flatMap((p, i) => findPanes(p.geometry, i)),
      parts,
      ctx.r?.env?.sunDir || W.SUN_DIR,
      ctx.engine?.canopyRecs,
    );
    if (ctx.engine)
      ctx.engine.naveGlass = {
        panes: panes.length,
        damp: panes.filter((q) => q.damp > 0.25).length,
        green: panes.reduce((a, q) => a + q.green, 0) / panes.length,
        seen: panes.filter((q) => q.seen > 0.5).length,
        seenDamp: panes.filter((q) => q.seen > 0.5 && q.damp > 0.25).length,
      };
    const out = new Map(
      G.map((p, i) => [
        p,
        {
          ...p,
          geometry: encode(
            p.geometry,
            panes.filter((q) => q.part === i),
          ),
        },
      ]),
    );
    return parts.map((p) => out.get(p) || p);
  },
};
