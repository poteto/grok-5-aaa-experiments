import { MOUND_HEAD, MOUND_BODY } from './land-mound.js';

export const LOOK = {
  k: 1,
  relief: 1.4,
  floor: 1,
  tshadow: 0.85,
  rock: 1,
  sky: 1,
  fine: 1.6,
  dark: 1,
  scrub: 1,
  stones: 1,
  deep: 1,
  scale: 1,
  carry: 1,
  clear: 0.3,
  lift: 0.5,
  dbg: 0,
  form: 1,
  band: 1,
  mist: 0.15,
  apron: 1,
};

const HEAD = /* wgsl */ `
@group(2) @binding(9) var<uniform> VU: array<vec4f, 8>;
@group(2) @binding(10) var vT: texture_2d_array<f32>;
@group(2) @binding(11) var vD: texture_2d_array<f32>;
${MOUND_HEAD}fn vUV(p: vec2f, g: vec4f) -> vec2f { return (vec2f(dot(p, VU[0].xy), dot(p, VU[0].zw)) - g.xy) / g.z; }
fn vDet(q: vec2f, l: i32, s: f32, fp: f32) -> vec4f { return textureSampleLevel(vD, repeatSmp, q / s, l, max(log2(fp * 512.0 / s), 0.0)); }
fn vTwo(q: vec2f, l: i32, s: f32, t: f32, fp: f32) -> vec4f {
  var a = vec4f(0.5);
  if (t < 1.0) { a = vDet(q, l, s, fp); }
  if (t > 0.0) { a = mix(a, vDet(q + 77.0, l, s * 2.6, fp), t); }
  return a;
}
`;

export function patch(code, air = true) {
  const rep = (a, b) => {
    if (!code.includes(a)) throw new Error('land shader: ' + a);
    code = code.replace(a, () => b);
  };
  rep(
    '@fragment fn fs(i: VO) -> GOut {',
    HEAD +
      (air
        ? `
// transmittance and in-scatter of the still air of the wide shots
fn vAir(wp: vec3f) -> vec2f {
  let ro = frame.camPos.xyz; let d = length(wp - ro); let rd = (wp - ro) / d;
  if (flP(80).x <= 0.0 || flP(67).w <= 0.0 || d < 100.0) { return vec2f(1.0, 0.0); }
  let a = flWideAir(ro, rd, d, min(flCurve(d), flP(67).w), flCurveL(rd, d, 1.0));
  return mix(vec2f(1.0, 0.0), vec2f(a.T.g, flLum(a.L)), flP(80).x);
}
fn vGain(wp: vec3f) -> vec2f {
  let Y = flP(32); let d = length(wp - frame.camPos.xyz);
  return vec2f(max(flLum(flP(28).rgb), 0.05) * (1.0 + max(Y.y, 0.0) * smoothstep(120.0, Y.z, d)), max(flLum(flP(29).rgb), 0.05) * mix(1.0, flLandF(wp.xz).w * 0.6 + 0.4, flP(2).z) * flP(25).y);
}
`
        : 'fn vAir(wp: vec3f) -> vec2f { return vec2f(1.0, 0.0); }\nfn vGain(wp: vec3f) -> vec2f { return vec2f(1.0); }\n') +
      '@fragment fn fs(i: VO) -> GOut {',
  );
  rep(
    '  landV = mix(1.0, landV, LU[3].x);',
    `  var vA = vec4f(0.5, 0.5, 1.0, 1.0); var vB = vec4f(0.0, 0.0, 0.5, 0.0); var vC = vec4f(0.0); var vE = vec4f(0.5, 0.5, 0.0, 0.0); var vW = 0.0;
  if (VU[3].x > 0.0) {
    let u0 = vUV(wp.xz, VU[1]); let u1 = vUV(wp.xz, VU[2]);
    let n0 = smoothstep(0.06, 0.16, min(min(u0.x, 1.0 - u0.x), 1.0 - u0.y)) * step(0.0, u0.y);
    let n1 = step(max(abs(u1.x - 0.5), abs(u1.y - 0.5)), 0.5);
    if (n1 > 0.0 || n0 > 0.0) {
      if (n0 < 1.0) { let ld = max(log2(fpa * VU[2].w), 0.0); vA = textureSampleLevel(vT, linearSmp, u1, 4, ld); vB = textureSampleLevel(vT, linearSmp, u1, 5, ld); vC = textureSampleLevel(vT, linearSmp, u1, 6, ld); vE = textureSampleLevel(vT, linearSmp, u1, 7, ld); }
      if (n0 > 0.0) { let ld = max(log2(fpa * VU[1].w), 0.0); vA = mix(vA, textureSampleLevel(vT, linearSmp, u0, 0, ld), n0); vB = mix(vB, textureSampleLevel(vT, linearSmp, u0, 1, ld), n0); vC = mix(vC, textureSampleLevel(vT, linearSmp, u0, 2, ld), n0); vE = mix(vE, textureSampleLevel(vT, linearSmp, u0, 3, ld), n0); }
      vW = vB.w * VU[3].x;
      g = mix(g, decG(vA.xy), vW);
      landV = mix(landV, min(landV, vA.z), vW);
      ao = mix(ao, vA.w, vW * VU[4].y);
      m.x = mix(m.x, 0.0, vW);
      let hiK = smoothstep(200.0, 320.0, wp.y);
      E4 = mix(E4, vec4f(vB.x, vC.z, vB.z, E4.w * mix(0.5, 1.0, hiK)), vW);
      pkW *= 1.0 - vW * (1.0 - hiK); p3 *= 1.0 - vW * (1.0 - hiK); p3W *= 1.0 - vW;
    }
  }
  landV = mix(1.0, landV, LU[3].x);`,
  );
  rep(
    '  var o = landSnow(g, gd, v, vis * woodV, ao, K);',
    `  var vS = vec4f(0.5, 0.5, 0.5, 1.0); var vQ = vec2f(0.0); var vZ = vec4f(0.5); var vLod = 0.0; var vRb = vec4f(0.5);
  let vRd = length(wp.xz);
  let vSc = 130.0 * VU[5].w;
  if (vW > 0.0) {
    // rills, drifts and debris on a plane leaning back along the valley
    let al = dot(wp.xz, STEM_AX.zw); let ac = dot(wp.xz, STEM_AX.xy);
    vQ = vec2f(ac + al * 0.3, -wp.y - al * 0.3);
    vZ = det(vQ * vec2f(1.0, 1.4) + 211.0, 0, 900.0, fp * 2.0);
    vLod = smoothstep(450.0, 900.0, vRd);
    vS = vTwo(vQ, 0, vSc, vLod, fp);
    if (vC.w > 0.02 || vE.z > 0.02) {
      let sl = vTwo(vQ + 31.0, 2, vSc * 1.1, vLod, fp);
      vS = vec4f(mix(mix(vS.xy, mix(vS.xy, sl.xy, 0.75), saturate(vC.w * 1.2)), sl.zw, saturate(vE.z * 1.2)), vS.zw);
    }
    if (vE.w > 0.02 || vB.x > 0.03) {
      vRb = vDet(vQ + 13.0, 3, mix(160.0, 420.0, step(900.0, vRd)) * VU[5].w, fp);
      vS = vec4f(mix(vS.xy, vRb.xy, saturate(vE.w * VU[7].w)), vS.zw);
    }
    gd *= 1.0 - 0.6 * vW;
  }
  var o = landSnow(g, gd, v, vis * woodV, ao, K);`,
  );
  rep(
    '  let rk = m.x * LU[0].x;\n',
    `  var vS0 = o.sun; var vA0 = o.amb; let vSb = o.sun; let vAb = o.amb; var vFine = 0.0; var vCov = 0.0;
  if (vW > 0.0) {
    let cvx = vB.z - 0.5;
    // ribs and hollows keep their form in shade as well as in sun
    let rel = clamp(cvx * 1.0 - vC.z * 0.1, -0.4, 0.4) * VU[3].y * vW;
    let fm = (vE.xy - 0.5) * VU[7].x * vW;
    // strength of the fine structure wanders, stronger in scoured tracks and on the apron
    let amt = VU[4].z * vW * (0.6 + 0.6 * smoothstep(0.3, 0.7, vZ.z) + 0.5 * max(vC.w, vE.w)) * mix(0.8, 1.1, smoothstep(0.1, 0.6, slope)) * mix(0.55, 1.0, smoothstep(250.0, 1000.0, vRd));
    let fs_ = (vS.x - 0.5) * amt; let fa_ = (vS.y - 0.5) * amt;
    o.sun *= exp2(clamp(rel * 0.6 + fm.x * 2.2 + fm.y * 0.6 + fs_ * 1.5, -2.0, 1.0));
    o.amb *= exp2(clamp(rel * 0.8 + fm.x * 1.3 + fm.y * 1.3 + fa_ * 0.9 + fs_ * 0.8, -1.6, 1.0));
    vS0 = o.sun; vA0 = o.amb;
    vFine = clamp(fm.x * 1.4 + fm.y * 1.0 + fs_ * 1.0 + fa_ * 0.7, -1.5, 1.5);
    // rock breaking through, lit by the light that reaches the snow around it
    let vr = max(vB.x * VU[4].x * VU[7].y, vE.w * 0.3 * VU[7].w);
    if (vr > 0.03) {
      let q = mix(qa, qb, step(0.5, bw));
      let rb = det(q, 0, 60.0, fp * 1.3);
      let ew = clamp(0.05 + fp * 0.03, 0.06, 0.2);
      let cov = smoothstep(0.4 - ew, 0.4 + ew, vr + (rb.z - 0.5) * 0.35 + (vRb.w - 0.5) * mix(0.7, 1.0, vE.w) + fm.y * 0.4) * vW * smoothstep(0.03, 0.2, vr);
      let bump = (rb.xy - 0.5) * 1.8;
      let vn = normalize(nG + mix(vec3f(bump.x, -bump.y, 0.0), vec3f(0.0, -bump.y, bump.x), bw));
      let tone = mix(0.08, 0.26, saturate(rb.z * 0.6 + vRb.x * 0.6)) * mix(0.6, 1.15, rb.w);
      let face = clamp(1.0 + 2.0 * dot(vn - nG, l) + (vRb.x - 0.5) * 2.0, 0.4, 1.8);
      let vs_ = vS0 * vec3f(1.0, 0.95, 0.9) * tone * face * 1.2;
      let vm = vAb * vec3f(1.05, 0.97, 0.9) * tone * (0.7 + 0.8 * vRb.y);
      vCov = cov; vFine = mix(vFine, (vRb.x - 0.5) * 1.5 + (rb.z - 0.5), cov);
      o.sun = mix(o.sun, vs_, cov); o.amb = mix(o.amb, vm, cov); o.n = normalize(mix(o.n, vn, cov));
      if (cov > 0.5) { cls = 4.0; }
    }
    // stones and low scrub poking through, more of them on scoured crests and in debris
    let sd = (0.02 + 0.08 * smoothstep(0.4, 0.7, vZ.w) + 0.06 * saturate(cvx * 3.0) + 0.04 * vC.w + 0.12 * vE.z + 0.05 * saturate(vC.y)) * VU[5].y * smoothstep(100.0, 160.0, vRd) * (1.0 - vE.w);
    let stc = (1.0 - smoothstep(sd - 0.02, sd + 0.02, vS.w)) * step(0.004, sd) * vW * (1.0 - smoothstep(3.0, 8.0, fp));
    o.sun *= 1.0 - 0.85 * stc; o.amb *= 1.0 - 0.8 * stc;
  }
  let rk = m.x * LU[0].x;\n`,
  );
  rep('  let dens = m.y + m.z;\n  if (fk > 0.0', '  let dens = (m.y + m.z) * (1.0 - vW);\n  if (fk > 0.0');
  rep(
    '  let col = o.sun + o.amb;',
    `  if (vW > 0.0) {
    // shadow of the stands on open snow, and less sky beside them
    let ts = vC.x * VU[3].w * vW;
    o.sun *= 1.0 - ts * 0.9;
    o.amb *= (1.0 - 0.3 * saturate(vC.y) * vW * saturate(VU[3].z) * (1.0 - 0.7 * vC.w)) * (1.0 - 0.2 * ts);
    let al = dot(wp.xz, STEM_AX.zw);
    let tq = vec2f(dot(wp.xz, STEM_AX.xy) + al * 0.05, -wp.y - al * 0.14);
    // young growth scattered over the open snow, thicker toward the stands
    let scrub = (0.03 + 0.14 * smoothstep(0.45, 0.75, vZ.z) + 0.3 * saturate(vC.y * 1.6)) * (1.0 - 0.7 * vC.w) * (1.0 - saturate(vB.x * 2.0)) * (1.0 - saturate(vE.w * 2.0)) * smoothstep(110.0, 180.0, vRd) * VU[5].x;
    let stand = saturate(vB.y * VU[3].z);
    let cd = max(stand, min(scrub, 0.4));
    if (cd > 0.01) {
      let TS = 360.0;
      let tc = vDet(tq, 1, TS, fp);
      let sub = smoothstep(4.0, 12.0, fp);
      let w3 = clamp(0.03 + fp / TS * 10.0, 0.04, 0.4);
      let dd = saturate(cd * 0.92);
      let one = 1.0 - smoothstep(dd - w3, dd + w3, tc.y);
      let cov = saturate(mix(one, dd, sub)) * vW;
      let sh3 = mix(1.0, 0.4, (1.0 - smoothstep(dd - w3, dd + w3, tc.w)) * (1.0 - sub));
      let lit = mix(tc.x * tc.x * 1.8, 0.35, sub);
      let dep = mix(0.3 + 1.2 * tc.z * tc.z + 0.4 * tc.x, 0.8, sub);
      let facing = saturate(dot(nG, l) * 1.6 + 0.45);
      // far stands hold their depth against the air
      let deep = mix(1.0, 0.7, smoothstep(400.0, 1500.0, vRd) * saturate(VU[5].z));
      let tint = vec3f(0.045, 0.065, 0.05) * VU[4].w * deep;
      let vs_ = tint * 1.5 / PI * E * vis * lit * facing + vS0 * tint * 1.2 * lit + vS0 * 0.07 * dep * dep * deep;
      let vm = vA0 * (tint * 2.0 + vec3f(0.08 * deep)) * dep;
      // snow between the stems lies in the shade of the crowns
      let under = saturate(stand * 1.2) * vW;
      o.sun = mix(o.sun * mix(1.0, sh3, vW) * (1.0 - 0.5 * under), vs_, cov * 0.95);
      o.amb = mix(o.amb * (1.0 - 0.4 * under), vm, cov * 0.95);
      if (cov > 0.5) { cls = 0.5; }
    }
    // Carry part of this contrast through the air in front, which would otherwise flatten it.
    if (VU[6].x > 0.0 && vRd > 150.0) {
      let lw = vec3f(0.2126, 0.7152, 0.0722);
      let gn = vGain(wp);
      let b0 = max(dot(vSb, lw) * gn.x + dot(vAb, lw) * gn.y, 1e-4);
      let b1 = max(dot(o.sun, lw) * gn.x + dot(o.amb, lw) * gn.y, 1e-5);
      let air = vAir(wp);
      let T = clamp(air.x, 0.15, 1.0);
      let veil = air.y + VU[7].z * smoothstep(250.0, 1200.0, vRd) * (1.0 - smoothstep(60.0, 220.0, wp.y));
      let room = saturate(veil / (b0 * T + veil));
      let st_ = clamp(log2(b1 / b0), -3.0, 1.5);
      let open = 1.0 - saturate(stand * 1.5);
      let seen0 = b0 * T + veil;
      // contrast asked of the seen value, in stops; open snow rides a little above the plain value to make room below
      let broad = clamp((st_ - vFine * open) * 0.5, -0.6, 0.4);
      let ask = (mix(clamp(st_ * 0.6, -0.9, 0.6), broad + clamp(vFine * 0.55, -0.6, 0.6) - 0.5 * vCov, open)) * VU[6].x + VU[6].z * (1.0 + 0.4 * max(vC.w, vE.w)) * room * open - VU[6].y * room * (1.0 - open);
      let want = seen0 * exp2(ask);
      let need = max((want - veil) / T, b0 * 0.05);
      let kk = exp2(clamp(log2(need / b1), -3.0, 4.0) * smoothstep(150.0, 350.0, vRd) * vW * (1.0 - smoothstep(230.0, 330.0, wp.y)));
      o.sun *= kk; o.amb *= kk;
      if (VU[6].w > 0.5) { o.sun = vec3f(0.0); o.amb = vec3f(T, room, 0.5 + 0.25 * log2(max(kk, 0.01))); if (VU[6].w > 1.5) { o.amb = vec3f(vE.x, vE.y, vB.x); } if (VU[6].w > 2.5) { o.amb = vec3f(vC.w, vE.z, vE.w); } }
    }
  }
${MOUND_BODY}  let col = o.sun + o.amb;`.replace('VU[6+1]', 'VU[7]'),
  );
  return code;
}
