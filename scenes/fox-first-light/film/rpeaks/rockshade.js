const HEAD = /* wgsl */ `
@group(2) @binding(6) var<uniform> RU: array<vec4f, 12>;
@group(2) @binding(7) var rkA: texture_2d<f32>;   // turn to the key, turn to the sky with occlusion, fine shadow, push on cover
@group(2) @binding(8) var rkB: texture_2d<f32>;   // weight, tone of each facet, mean fine shadow, amount of structure
// one rock rib fanning down from the summit: x across, y up, in chart metres. Returns rib (x) and its side (y).
fn rkRib(q: vec2f, ang: f32, len: f32, wid: f32, bend: f32, wob: f32) -> vec2f {
  let d = vec2f(sin(ang), -cos(ang)); let s = dot(q, d); let t = s / len;
  let across = dot(q, vec2f(-d.y, d.x)) - bend * sin(t * 3.0) - wob;
  let w = 1.5 * wid * (0.35 + 0.9 * sin(clamp(t, 0.0, 1.0) * 3.14159)) * (1.0 - smoothstep(0.75, 1.05, t));
  let e = (w - abs(across)) / max(wid, 1.0);
  return vec2f(select(-1.0, e, t > 0.02 && t < 1.05), across / max(w, 1.0));
}
fn rkLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn rkUV(p: vec3f) -> vec2f { let d = p - RU[0].xyz; return (vec2f(dot(d, RU[1].xyz), dot(d, RU[2].xyz)) * RU[0].w + 0.5) * vec2f(RU[1].w, RU[2].w); }
`;

export function rockBody(src, alp, plain = false) {
  let s = src;
  const miss = [];
  const rep = (a, b) => {
    if (!s.includes(a)) {
      miss.push(a);
      return;
    }
    s = s.replace(a, () => b);
  };
  rep(
    'struct VI { @location(0) p: vec3f, @location(1) g: vec2f, @location(2) a: vec2f, @location(3) uv: vec2f };',
    HEAD +
      (alp
        ? 'fn rkKey(p: vec3f) -> vec3f { return flWideWarm(flP(45).rgb) * flAlpW(p); }\n'
        : 'fn rkKey(p: vec3f) -> vec3f { return vec3f(0.0); }\n') +
      'struct VI { @location(0) p: vec3f, @location(1) a: vec4f, @location(2) d: f32 };',
  );
  rep(
    '@vertex fn vs(i: VI) -> VO { var o: VO; o.wp = i.p; o.g = i.g; o.a = i.a; o.uv = i.uv; o.pos = frame.viewProj * vec4f(i.p, 1.0); return o; }',
    '@vertex fn vs(i: VI) -> VO { var o: VO; let p = i.p + RU[3].xyz * (i.d * (RU[3].w - 1.0)); o.wp = p; o.g = vec2f(0.0, 0.8); o.a = vec2f(1.0, i.a.x); o.uv = vec2f(0.5); o.pos = frame.viewProj * vec4f(p, 1.0); return o; }',
  );
  if (plain) return { code: s.replace('o.a = vec2f(1.0, i.a.x);', 'o.a = vec2f(1.0, 0.0);'), miss };
  rep(
    'let fpa = clamp(sqrt(max(fx0, fy0) * max(min(fx0, fy0), fp * 0.5)), fp, fp * 4.0);',
    `let fpa = fp * 1.3 + 0.0 * (fx0 + fy0);
  let rkuv = rkUV(wp);
  let rkl = max(log2(fp * RU[0].w) + RU[7].w, 0.0);
  let rA0 = textureSampleLevel(rkA, linearSmp, rkuv, rkl);
  let rB = textureSampleLevel(rkB, linearSmp, rkuv, rkl);
  // broad structure leads; fine facets ride on it lightly
  let rAb = textureSampleLevel(rkA, linearSmp, rkuv, rkl + 2.6);
  let rAw = textureSampleLevel(rkA, linearSmp, rkuv, rkl + 4.0);
  // the lower face keeps more of its crisp relief
  let rLow = saturate((1.0 - smoothstep(700.0, 1150.0, wp.y)) * RU[11].x);
  let rCalm = RU[10].y * (1.0 - rLow);
  let rA = mix(rA0, mix(rAb, rAw, 0.35), rCalm);
  let rq = (rkuv / vec2f(RU[1].w, RU[2].w)) / RU[0].w - vec2f(807.0, 1829.0);
  let rn = det(rq * vec2f(1.0, 0.6), 0, 900.0, fp * 1.5);
  let rn2 = det(rq * vec2f(1.0, 0.5) + 50.0, 0, 300.0, fp * 1.5);
  let rw = (rn.z - 0.5) * 110.0 + (rn2.z - 0.5) * 40.0;
  var rib = rkRib(rq - vec2f(-10.0, -30.0), -0.42, 1050.0, 62.0, 40.0, rw);
  let rib2 = rkRib(rq - vec2f(20.0, -60.0), 0.12, 820.0, 48.0, -50.0, rw);
  let rib3 = rkRib(rq - vec2f(60.0, -80.0), 0.72, 1250.0, 70.0, 60.0, rw);
  let rib4 = rkRib(rq - vec2f(-60.0, -150.0), -0.85, 1000.0, 60.0, -40.0, rw);
  let rib5 = rkRib(rq - vec2f(420.0, -380.0), 0.35, 700.0, 50.0, 30.0, rw);
  let rib6 = rkRib(rq - vec2f(-250.0, -500.0), -0.2, 600.0, 42.0, 30.0, rw);
  if (rib2.x > rib.x) { rib = rib2; } if (rib3.x > rib.x) { rib = rib3; } if (rib4.x > rib.x) { rib = rib4; }
  if (rib5.x > rib.x) { rib = rib5; } if (rib6.x > rib.x) { rib = rib6; }
  let cou1 = rkRib(rq - vec2f(0.0, -80.0), -0.14, 1300.0, 55.0, 50.0, rw * 0.5);
  let cou2 = rkRib(rq - vec2f(40.0, -80.0), 0.42, 1300.0, 60.0, -40.0, rw * 0.5);
  let cou3 = rkRib(rq - vec2f(-30.0, -120.0), -0.64, 1200.0, 50.0, 30.0, rw * 0.5);
  var cou = cou1; if (cou2.x > cou.x) { cou = cou2; } if (cou3.x > cou.x) { cou = cou3; }
  let rW = rB.x * i.a.y;
  let rK = rW * RU[4].x;
  let rK1 = saturate(rK);
  let rS = rK1 * smoothstep(0.0, 0.6, rB.w);
  let rC = saturate(rW * mix(2.5, 1.0, rLow) * RU[5].x * min(RU[4].x, 1.0));
  let rOld = mix(1.0, mix(RU[5].z, 0.35, rLow), rS);
  var rdl = (rA.x * 2.0 - 1.0) * (1.5 + 0.6 * rCalm - 0.3 * rLow); var rda = rA.y * 2.0 - 1.0;
  // ribs stand out with a lit and a shaded flank; couloirs are cut in with the flanks reversed
  let ribK = saturate(smoothstep(-0.6, 0.3, rib.x) * RU[10].w) * (1.0 - 0.7 * rLow); let couK = saturate(smoothstep(-0.5, 0.5, cou.x) * RU[10].w) * (1.0 - 0.7 * rLow);
  rdl = mix(rdl, rdl * 0.5 + clamp(rib.y, -1.0, 1.0) * 0.75, ribK);
  rdl += -clamp(cou.y, -1.0, 1.0) * 0.5 * couK;
  rda -= 0.18 * couK;
  // firm up the split between lit and shaded flanks
  let rdf = clamp(rdl * 1.8, -1.0, 1.0);
  rdl = mix(rdl, rdf * (1.5 - 0.5 * abs(rdf)), mix(RU[5].w, 0.9, rLow));
  let rSelf = saturate(mix(RU[4].w, 1.0, rLow) * min(rK, 1.5));
  let rSh = mix(1.0, rA.z, rSelf);
  let rShM = max(mix(1.0, rB.z, rSelf), 0.45);
  // light the new form takes: flanks turned away and cast shadow fall dark, flanks turned in rise
  let rAmt = mix(RU[4].y, 2.4, rLow) * rK;
  let rTurn = select(max(mix(RU[9].x, 0.1, rLow), 1.0 + rdl * rAmt * 1.5), 1.0 + rdl * rAmt * RU[9].y, rdl > 0.0);
  let rGain = min(rTurn * rSh / rShM, 2.2) * mix(1.0, RU[7].y, rS);
  let rCatch = smoothstep(0.45, 0.95, rdl) * RU[6].y * rK * rSh;
  let rAmb = max(0.3, 1.0 + rda * mix(RU[4].z, 2.2, rLow) * rK) * mix(1.0, RU[7].z, rS);
  var rDone = 0.0;`,
  );
  rep(
    'landV = mix(1.0, landV, LU[3].x);',
    `if (rS > 0.0 && pkW > 0.0) { g = mix(g, pkG, rS * (1.0 - mix(RU[9].z, 0.9, rLow)) * pkW); E4.z = mix(E4.z, 0.5, rS * (1.0 - RU[5].z)); ao = mix(ao, 0.9, rS * 0.3); }
  landV = mix(1.0, landV, LU[3].x);`,
  );
  rep(
    'var o = landSnow(g, gd, v, vis * woodV, ao, K);',
    'gd *= rOld;\n  var o = landSnow(g, gd, v, vis * woodV, ao, K);',
  );
  rep('p3d = dot(nG0, K3) - dot(nB3, K3);', 'p3d = (dot(nG0, K3) - dot(nB3, K3)) * rOld;');
  rep('var cls = 1.0;', 'var cls = 1.0; var rRock = 0.0; var rWood = 0.0;');
  rep('if (rk > 0.02) {', 'if (rk > 0.02 || (rC > 0.0 && (rA.w > 0.55 || rib.x > -0.8))) {');
  rep(
    'let cover = smoothstep(0.5 - edgeW, 0.5 + edgeW, rk * 0.95 + bias3 + brk2 * LU[7].x);',
    `let rF = rk * 0.95 + bias3 + brk2 * LU[7].x - 0.5;
    let cover0 = select(0.0, smoothstep(-edgeW, edgeW, rF), rk > 0.02);
    // rock on the new ribs, snow in the new gullies
    let rE = max(RU[8].z, RU[8].z * (1.0 + rkl * 0.6));
    let rF0 = RU[8].x * tanh(rF / RU[8].x) * RU[8].y + (rA.w - 0.5) * 1.2;
    // a few strong ribs; elsewhere broad snow faces with only the largest old exposures left
    let broadR = (rAw.w - 0.5) * 2.2 + (rA0.w - 0.5) * 0.4 - RU[10].z;
    let ribR = rib.x * 0.7 + (rA0.w - 0.5) * 0.6 + (rn2.w - 0.5) * 0.25 + 0.2 - (1.0 - RU[10].w);
    let rF1 = mix(rF0, max(broadR, ribR) - couK * 0.7, smoothstep(300.0, 600.0, wp.y) * (1.0 - 0.8 * rLow));
    let rCov = smoothstep(-rE, rE, rF1);
    let cover = mix(cover0, rCov, rC);`,
  );
  rep(
    'let nr = normalize(nG + t3 + vec3f(0.0, ledge * 0.5, 0.0));',
    'let nr = normalize(nG + (t3 + vec3f(0.0, ledge * 0.5, 0.0)) * mix(0.3, 1.0, rOld));',
  );
  rep(
    'let tone = saturate(0.5 + (st.w - 0.5) * 1.2 + (rb.z - 0.5) * 0.8 + ledge * 0.4);',
    'let tone = saturate(0.5 + ((st.w - 0.5) * 1.2 + (rb.z - 0.5) * 0.8 + ledge * 0.4) * mix(0.4, 1.0, rOld) + (rB.y - 0.5) * 1.4 * RU[5].y * rK1);',
  );
  rep('* LU[6].z * (1.0 + 0.35 * calm);', '* LU[6].z * (1.0 + 0.35 * calm) * mix(1.0, RU[6].z, rK1);');
  rep(
    'let cav = mix(0.55, 1.0, saturate(rb.w * 0.6 + rc.w * 0.6));',
    'let cav = mix(0.85, mix(0.55, 1.0, saturate(rb.w * 0.6 + rc.w * 0.6)), rOld);',
  );
  rep('var rcov = cover * (', 'var rcov = (');
  rep(
    'o.sun = mix(o.sun, rs * mix(1.0, 0.72, pkW * LU[9].z), rcov);',
    'rcov = mix(cover0 * rcov, rCov * mix(rcov, 1.0, RU[8].w), rC); rRock = rcov;\n      o.sun = mix(o.sun, rs * mix(1.0, 0.72, pkW * LU[9].z) * mix(1.0, RU[9].w, rK1), rcov);',
  );
  rep(
    'o.sun = mix(o.sun, fsun + o.sun * held, cov * opacity);',
    'rWood = cov * opacity;\n    o.sun = mix(o.sun, fsun + o.sun * held, cov * opacity);',
  );
  rep('let amt = pkW * LU[9].y;', 'let amt = pkW * LU[9].y * rOld;');
  rep(
    'let col = o.sun + o.amb;',
    `{
    let k = rK * (1.0 - rWood);
    if (k > 0.0) {
      let s0 = rkLum(o.sun); let a0 = rkLum(o.amb);
      let lit = s0 / max(s0 + a0, 1e-5);
      let left = 1.0 - rDone;
      var sun1 = o.sun * mix(1.0, rGain, left);
      sun1 += rkKey(wp) * rCatch * left * (1.0 - smoothstep(0.1, 0.6, lit)) * mix(1.0, 0.3, rRock) * K.x;
      var amb1 = o.amb * rAmb * (1.0 + 0.6 * saturate(1.0 - rGain) * lit * left);
      let g1 = mix(1.0, RU[6].w, rS);
      let warm = mix(vec3f(1.0), vec3f(1.08, 1.0, 0.88), RU[10].x * rS);
      o.sun = sun1 * g1 * warm; o.amb = amb1 * g1 * warm;
    }
  }
  let col = o.sun + o.amb;`,
  );
  return { code: s, miss };
}

export function rockLate(code) {
  const b = /flL = flAlpLitV\([^;]*;/;
  const m = code.match(b);
  if (!m || !code.includes('var rDone')) return code;
  code = code.replace(m[0], () =>
    m[0].replace('flAlpLitV(wp, nG, o.n', 'flAlpLitV(wp, nG, normalize(mix(o.n, nG, rCalm * rK1))'),
  );
  return code.replace(
    code.match(b)[0],
    () =>
      code.match(b)[0] +
      ' if (rK > 0.0) { let rOn = smoothstep(0.15, 0.9, flL); flL = flL * rGain + rCatch * (1.0 - rOn); flL *= 1.0 - 0.3 * couK * rK1; rDone = flA; }',
  );
}

export const CLAY_WGSL =
  HEAD +
  /* wgsl */ `
struct CO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) @interpolate(flat) lv: f32, @location(2) ao: f32 };
@vertex fn vsOld(@location(0) p: vec3f) -> CO { var o: CO; o.wp = p; o.lv = 7.0; o.ao = 1.0; o.pos = frame.viewProj * vec4f(p, 1.0); return o; }
@vertex fn vsNew(@location(0) p0: vec3f, @location(1) a: vec4f, @location(2) d: f32, @builtin(instance_index) ii: u32) -> CO {
  var o: CO; let p = p0 + RU[3].xyz * (d * (RU[3].w - 1.0)); o.wp = p; o.lv = max(f32(ii) - 1.0, 0.0); o.ao = a.y; o.pos = frame.viewProj * vec4f(p, 1.0); return o; }
@fragment fn fsClay(i: CO) -> GOut {
  let V = normalize(frame.camPos.xyz - i.wp);
  var n = normalize(cross(dpdx(i.wp), dpdy(i.wp))); if (dot(n, V) < 0.0) { n = -n; }
  var c: vec3f;
  if (RU[6].x < 1.5) { c = lodShade(1.0, i.lv, i.wp, n, 1.0, vec3f(0.0)); }
  else {
    // the shared clay, keyed from the side that lights the high faces
    let L = pkKey().xyz; let lw = vec3f(0.2126, 0.7152, 0.0722);
    let E = max(dot(flSunColor(), lw), 1e-3) / 3.14159;
    let sky = max(dot(flAmbient(i.wp, vec3f(0.0, 1.0, 0.0), 1.0), lw), 1e-3);
    let K = normalize(vec3f(L.x, L.y + 0.25, L.z) + V * 0.2);
    let d = saturate(dot(n, K)); let amb = 0.2 + 0.2 * n.y + 0.1 * saturate(dot(n, V));
    c = vec3f(0.92, 1.0, 1.25) * max(sky * 2.2, E * 0.12) * (amb * 0.6 + d * d * 2.6 + d * 0.6) * RU[7].x;
  }
  setAmbientFraction(vec3f(0.0), vec3f(1.0));
  return flOut(c, staticVelocity(i.wp), n, 0.8, 4.0);
}
`;
