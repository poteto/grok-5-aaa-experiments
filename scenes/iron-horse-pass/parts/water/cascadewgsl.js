export const CASCADE_WGSL = `
fn wCasc(v: f32) -> vec2f {
  let nz = i32(wu.grid.y / wu.wind.z + 0.5);
  let r = wRows[clamp(i32(v * f32(nz)), 0, nz - 1) * 2 + 1];
  return r.yz;
}
fn wCascLight(amb: vec3f, c: f32, sun: f32) -> vec3f {
  let g = mix(1.0, wu.scat.w, c * (1.0 - saturate(sun * 1.5)));
  return amb * g;
}
// Weight of the relief layer packed over the sixth field layer (0 where that layer is untouched).
fn wCascR(v: f32) -> f32 {
  let nz = i32(wu.grid.y / wu.wind.z + 0.5);
  return wRows[clamp(i32(v * f32(nz)), 0, nz - 1) * 2 + 1].w;
}
// Slow reshaping of the foam: (sway across in metres, surge along in metres, pulse 0..1), riding down the current.
fn wCSway(q: vec2f, l: vec2f, t: f32) -> vec3f {
  let a = textureSampleLevel(wDet, sRep, vec2f(q.x / 36.0 + t * 0.07, q.y / 70.0 - t * 0.08), 11, 2.0).w - 0.5;
  let b = textureSampleLevel(wDet, sRep, vec2f(l.x / 20.0 + 0.37, (l.y - t * 1.0) / 4.2), 11, 2.0).w - 0.5;
  return vec3f(a * 4.0, b * 10.0, saturate(0.5 + 2.8 * b + 1.0 * a));
}
// Rolls sunlit froth off below clipping, keeping its shading.
fn wCascKnee(col: vec3f, c: f32, sun: f32) -> vec3f {
  let k = c * saturate(sun * 1.5);
  if (k <= 0.0) { return col; }
  let top = max(dot(frame.sunE.rgb, vec3f(0.3, 0.55, 0.15)), 1e-3) * 0.3;
  let l = max(dot(col, vec3f(0.3, 0.55, 0.15)), 1e-5);
  let x = l / top; let y = select(x, 0.55 + (x - 0.55) / (1.0 + (x - 0.55) * 2.0), x > 0.55);
  return col * mix(1.0, y / x, 0.25 * k);
}
`;
export function cascadeShader(code) {
  const rep = (a, b) => {
    if (!code.includes(a)) {
      console.warn('cascade: shader anchor missing', a);
      return;
    }
    code = code.replace(a, b);
  };
  rep('fn wSw(', CASCADE_WGSL + 'fn wSw(');
  rep(
    'let wcov0 = B.z * wu.tune.y;',
    'let casc2 = wCasc(i.uv.y); let casc = casc2.x;\n  let cfar = smoothstep(0.2, 0.45, dist * pixA);\n  let wcov0 = B.z * wu.tune.y * (1.0 + wu.wall.w * casc * cfar);',
  );
  rep(
    'let gls = mix(gl1.xy, (gl2.xy * rot) * 1.2, smoothstep(0.3, 0.7, 0.5 * slick + 0.5 * (1.0 - wide))) * (0.7 + 0.6 * slick);',
    'let gls = mix(mix(gl1.xy, (gl2.xy * rot) * 1.2, smoothstep(0.3, 0.7, 0.5 * slick + 0.5 * (1.0 - wide))) * (0.7 + 0.6 * slick), mix(gl1.xy, (gl2.xy * rot) * 1.2, smoothstep(0.25, 0.75, slick)) * (0.65 + 0.8 * slick), casc);',
  );
  rep(
    'var micro = (r1.xy * a1 * mix(1.6, 0.7, patchK) + r2.xy * a2 * mix(0.7, 1.4, patchK) + gls * ga * mix(0.6, 1.3, patchK)) * mix(0.45, 1.3, roughK) * (1.0 - 0.25 * G.x) + tr0.xy * ta * 0.7;',
    'var micro = mix((r1.xy * a1 * mix(1.6, 0.7, patchK) + r2.xy * a2 * mix(0.7, 1.4, patchK) + gls * ga * mix(0.6, 1.3, patchK)) * mix(0.45, 1.3, roughK) * (1.0 - 0.25 * G.x) + tr0.xy * ta * 0.7,\n    r1.xy * a1 * mix(1.3, 0.6, patchK) + r2.xy * a2 * mix(0.9, 1.6, patchK) + tr0.xy * ta * 0.3 + gls * ga * mix(0.3, 0.9, patchK), casc);',
  );
  rep(
    `let c = wD(rot * q + vec2f(br, -br) * 0.2, 1, 10.7);
    let ca = wu.tune.x * 0.08 * ch * (1.0 + 0.25 * br) * (0.5 + roughK);
    micro += (c.xy * rot) * ca; vari += wLost(c) * ca * ca;`,
    `var c: vec4f; var ca: f32;
    if (casc > 0.5) { c = wD(q + vec2f(br, -br) * 0.08, 1, 10.7); ca = wu.tune.x * 0.11 * ch * (1.0 + 0.25 * br) * (0.6 + 0.6 * roughC); micro += c.xy * ca; }
    else { c = wD(rot * q + vec2f(br, -br) * 0.2, 1, 10.7); ca = wu.tune.x * 0.08 * ch * (1.0 + 0.25 * br) * (0.5 + roughK); micro += (c.xy * rot) * ca; }
    vari += wLost(c) * ca * ca;`,
  );
  rep('let wcov = wcov0 * (1.3 + 0.15 * farC);', 'let wcov = wcovS * (1.3 + mix(0.15, 0.05, casc) * farC);');
  rep(
    'let K = wF(i.uv.xy, 4); let G = wF(i.uv.xy, 5);',
    `let K = wF(i.uv.xy, 4); let G0 = wF(i.uv.xy, 5);
  let rk = wCascR(i.uv.y);
  let G = select(G0, vec4f(0.0, 0.0, 0.5 * saturate(G0.z), 0.5), rk > 0.0);
  let wvH = clamp(G0.x * 1.4, -1.0, 1.0) * rk; let wvS = G0.y * rk;
  let freshC = mix(0.5, G0.z, rk); let roughC = mix(0.5, G0.w, rk);
  // churn swells and thins inside each wake over a few seconds; what holds to rocks and crests stays put
  var swayC = vec3f(0.0, 0.0, 0.5); var wcovS = wcov0;
  let farK = casc * smoothstep(0.2, 0.32, dist * pixA);
  if (rk > 0.0 && (wcov0 > 0.01 || C.x > 0.04 || C.y > 0.06 || B.w > 0.45)) {
    swayC = wCSway(q, lag, t);
    let free = rk * (1.0 - 0.5 * smoothstep(0.4, 0.9, G0.z)) * (1.0 - 0.9 * smoothstep(0.05, 0.5, K.y)) * smoothstep(0.0, 0.3, max(max(C.y * 2.0, C.x * 3.0), max(wcov0 * 4.0, (B.w - 0.45) * 5.0)));
    let inC = smoothstep(0.05, 0.4, max(G0.x, 0.0) + 0.3 * G0.z);
    let off = swayC.xy * free * mix(vec2f(0.4, 0.6), vec2f(0.7, 0.8), inC) / wu.grid.xy;
    let Bs = wF(i.uv.xy - off, 1).z * wu.tune.y * (1.0 + wu.wall.w * casc * cfar);
    let pulse = mix(1.0, mix(0.68 + 0.7 * swayC.z, 0.62 + 0.95 * swayC.z, inC), mix(free, rk, 0.5 * inC) * (1.0 - 0.2 * farK));
    wcovS = Bs * pulse;
    let Cs = mix(C.xy, wF(i.uv.xy - off, 2).xy, free);
    C.x = Cs.x * mix(1.0, pulse, 0.7); C.y = Cs.y * mix(1.0, 0.8 + 0.5 * swayC.z, rk);
  }`,
  );
  rep(
    '0.9 - 0.06 * farC - 0.14 * nearK), 0.1) * live;',
    '0.9 - 0.06 * farC - 0.14 * nearK), 0.1 + 0.03 * casc) * live;',
  );
  rep('skirtC, 0.16) * live * 0.5;', 'skirtC, 0.16 + 0.02 * casc) * live * (0.5 + 0.1 * casc);');
  rep('sdT, lc0, 0.13) * 0.7', 'sdT, lc0, 0.13 + 0.02 * casc) * 0.7');
  rep(
    'boat *= 1.0 - 0.25 * steepF;',
    'boat = mix(boat, boat * 0.75 + thr * 0.45 + rib * 0.2 + fb * 0.5, casc); boat *= 1.0 - 0.25 * steepF;',
  );
  rep('let veil = fringe * (0.42 - 0.12 * farC);', 'let veil = fringe * (0.42 - 0.12 * farC + 0.06 * casc);');
  rep(
    'let zone = max(wcov, cn0);',
    `let zone = max(wcov, cn0);
    var bw0 = vec4f(0.5, 0.0, 0.0, 0.5);
    let bodyC = rk * smoothstep(0.1, 0.5, zone) * (1.0 - 0.5 * saturate(sh * 1.5));
    if (bodyC > 0.0) {
      let x = t / 1.8 + wChJ(q) * 0.7 + 64.0; let p0 = fract(x); var w = 1.0 - abs(2.0 * p0 - 1.0); w = w * w * (3.0 - 2.0 * w);
      let sc = vec2f(1.0 / 20.0, 1.0 / 30.0);
      let u0 = (q - vec2f(0.0, 3.5 * (p0 - 0.5))) * sc + wH2(vec2f(floor(x) % 499.0, 4.7));
      let u1 = (q - vec2f(0.0, 3.5 * (fract(x + 0.5) - 0.5))) * sc + wH2(vec2f(floor(x + 0.5) % 499.0, 6.1));
      bw0 = wChMix(textureSampleGrad(wDet, wAniso, u0, 3, wgx * sc, wgy * sc), textureSampleGrad(wDet, wAniso, u1, 3, wgx * sc, wgy * sc), w);
    }
    let mb = (bw0.x - 0.5) * bodyC; let faceC = clamp(0.6 * bw0.y + 0.8 * bw0.z, -2.0, 2.0) * 0.3;`,
  );
  rep(
    'let dens = saturate(smoothstep(0.1, 0.9, zs) + 0.14 * firm * smoothstep(0.15, 0.5, zone));',
    'let dens = saturate(smoothstep(0.1, 0.9, zs) + (0.14 * firm + 0.3 * mb + 0.12 * bodyC + 0.08 * wvH + 0.35 * (swayC.z - 0.5) * bodyC) * smoothstep(0.15, 0.5, zone));',
  );
  rep(
    'heap = m * 2.0 + boat;',
    `heap = m * 2.0 + boat + mb;
    bill = mix(bill, saturate(0.62 + 0.04 * farK + 0.65 * (bill - 0.58) + 1.6 * faceC + 0.3 * mb + 0.65 * wvS + 0.13 * wvH + 0.45 * (swayC.z - 0.5)), bodyC * (1.0 - 0.3 * farK));
    fA *= mix(1.0, 0.82 + 0.18 * smoothstep(0.15, 0.6, bill), bodyC * (1.0 - farK));
    core = mix(core, saturate(core * (0.95 + 0.3 * freshC)), bodyC);`,
  );
  rep('fS = side * fsr.x + cdir * fsr.y;', 'let fsb = fsr + bw0.yz * 0.26 * bodyC; fS = side * fsb.x + cdir * fsb.y;');
  rep(
    'cloud = saturate(cloud * (1.0 + 0.3 * drift + 0.2 * thr)) * gate;',
    'cloud = saturate(cloud * (1.0 + 0.3 * drift + 0.2 * thr + 0.1 * casc)) * gate;',
  );
  rep(
    '(0.08 + 0.1 * wSurge(i.c.xy, t) + 0.18 * hp)',
    '(0.08 + 0.1 * wSurge(i.c.xy, t) + 0.18 * hp) * (1.0 + 1.0 * wCascR(i.b.y)) + wCascR(i.b.y) * 0.25 * wSw(t, 2.2, i.c.x * 0.35 + i.c.y * 0.45)',
  );
  rep('let tilt = clamp(dot(Ms, vh) * 10.0, -1.0, 1.0)', 'let tilt = clamp(dot(Ms, vh) * (10.0 + casc), -1.0, 1.0)');
  rep(
    'let ab = wu.absorb.rgb; let kap = ab + wu.scat.rgb; let u = wu.scat.rgb / kap;',
    'let ctint = saturate(wu.grid.w * casc);\n  let ab = mix(wu.absorb.rgb, vec3f(0.25, 0.19, 0.31), ctint); let csc = mix(wu.scat.rgb, vec3f(0.13), ctint); let kap = ab + csc; let u = csc / kap;',
  );
  rep(
    'let milk = (ambW * 0.55 + sunI * 0.28) * mix(vec3f(0.35, 0.55, 0.45), vec3f(0.24, 0.47, 0.41), deepK) * (0.8 + 0.4 * slick) * (0.9 + 0.2 * wide) * (1.0 - 0.15 * G.x);',
    'let milk = (ambW * 0.55 + sunI * 0.28) * (0.8 + 0.4 * slick - 0.2 * casc * (slick - 0.5)) * mix(mix(vec3f(0.35, 0.55, 0.45), vec3f(0.24, 0.47, 0.41), deepK) * (0.9 + 0.2 * wide) * (1.0 - 0.15 * G.x), vec3f(0.33, 0.52, 0.50), ctint);',
  );
  rep(
    'body = mix(body, milk, (0.46 - 0.14 * G.x) * milkT);',
    'body = mix(body, milk, mix(0.46 - 0.14 * G.x, 0.55, ctint) * milkT);',
  );
  rep(
    '(0.015 * fast + 0.06 * fast * smoothstep(0.1, 0.5, turb + 0.2 * C.y)) * (1.0 - G.x) + 0.05 * hump',
    'mix((0.015 * fast + 0.06 * fast * smoothstep(0.1, 0.5, turb + 0.2 * C.y)) * (1.0 - G.x), 0.04 * fast + 0.06 * fast * smoothstep(0.1, 0.6, 0.5 * turb + 0.6 * C.y), casc) + (0.05 + 0.01 * casc) * hump',
  );
  rep('exp(-vec3f(0.56, 0.22, 0.33) *', 'exp(-mix(vec3f(0.56, 0.22, 0.33), vec3f(0.5, 0.22, 0.28), ctint) *');
  rep(
    'body *= (1.0 + 0.22 * lane_ + 0.08 * tilt)',
    'body *= (1.0 + mix(0.22, 0.1, casc) * lane_ + 0.08 * (1.0 - casc) * tilt) * (1.0 + 0.1 * wvH + 0.2 * wvS)',
  );
  rep(
    '* (1.0 - Ta) * (0.85 + 0.3 * slick);',
    '* (1.0 - Ta) * (0.85 + 0.3 * slick);\n  body += Ea * vec3f(0.2, 0.34, 0.33) * (0.45 * ctint * rk * smoothstep(0.15, 0.85, G0.w) * (0.7 + 0.6 * swayC.z) * (1.0 - 0.4 * smoothstep(0.6, 1.0, air)) * (0.75 + 0.5 * slick) * (1.0 - 0.6 * saturate(sh * 1.5)));',
  );
  rep(
    'clamp(1.0 + max(glassy, 0.55 * (1.0 - hump)) * (tilt * 0.8 + 0.6 * max(tilt, 0.0) * tilt + 0.15) + 0.45 * lane_, 0.4, 2.8)',
    'clamp(1.0 + max(glassy, 0.55 * (1.0 - hump)) * (tilt * 0.8 + 0.6 * max(tilt, 0.0) * tilt + 0.15) * (1.0 - 0.35 * casc) + (0.45 - 0.25 * casc) * lane_, 0.4, 2.8)',
  );
  rep(
    'let shape = clamp(1.08 + 2.0 * (dot(Nf, bend) - bend.y) + 0.25 * Nf.y - 0.2, 0.72, 1.45);',
    'let shape = clamp(1.08 + (2.0 + 0.5 * casc) * (dot(Nf, bend) - bend.y) + 0.25 * Nf.y - 0.2, 0.72 - 0.1 * casc, 1.45 + 0.1 * casc);',
  );
  rep(
    'let cav = (0.78 + 0.8 * bill) * (1.0 - 0.1 * sh * nearK) * (0.85 + 0.3 * saturate(0.5 + A.w * 2.2));',
    'let cav = mix(0.78 + 0.8 * bill, 0.62 + 1.3 * bill * bill + 0.5 * bill, casc * (1.0 - 0.6 * saturate(sh * 1.5))) * (1.0 - 0.1 * sh * nearK) * mix(0.85 + 0.3 * saturate(0.5 + A.w * 2.2), 1.05 + 0.3 * wvS, rk);',
  );
  rep(
    'let alb = mix(vec3f(0.52, 0.64, 0.6), vec3f(1.05, 1.05, 1.04), smoothstep(0.0, 1.0, core * (0.7 + 0.7 * bill)));',
    'let alb = mix(mix(vec3f(0.52, 0.64, 0.6), vec3f(0.5, 0.62, 0.6), casc), vec3f(1.05, 1.05, 1.04), smoothstep(0.0, 1.0, core * (0.7 + 0.7 * bill))) * mix(vec3f(1.0), vec3f(0.9, 0.98, 1.04), casc * (1.0 - smoothstep(0.1, 0.6, bill)));',
  );
  rep(
    'col = mix(col, wFroth(alb * cav, mix(amb,',
    'let ambC = wCascLight(amb, casc, sh);\n    col = mix(col, wCascKnee(wFroth(alb * cav, mix(ambC,',
  );
  rep(
    'vec3f(dot(amb, vec3f(0.3, 0.55, 0.15))) * vec3f(0.99, 1.03, 0.95)',
    'vec3f(dot(ambC, vec3f(0.3, 0.55, 0.15))) * vec3f(0.99, 1.03, 0.95)',
  );
  rep('sh, Nf, selfSh), fA);', 'sh, Nf, selfSh), casc, sh), fA);');
  return code;
}
export function cascadeSpray(code) {
  const rep = (a, b) => {
    if (!code.includes(a)) {
      console.warn('cascade: spray anchor missing', a);
      return;
    }
    code = code.replace(a, b);
  };
  rep(
    'let x = T / life + h0.y * 7.0 + 100.0; let u = fract(x); let n = floor(x) % 251.0;',
    `var x = T / life + h0.y * 7.0 + 100.0; var u = fract(x); var n = floor(x) % 251.0; var burst = 1.0;
  if (k == 7u) { let bp = fract(i.b.w) * 2.5; let per = 2.2 + 1.4 * fract(bp * 7.31); let xb = T / per + bp * 13.0 + 100.0; n = floor(xb) % 251.0;
    burst = 0.45 + 0.55 * wH2(vec2f(n, bp * 91.0)).x; life = 1.3; u = (fract(xb) * per - 0.35 * h0.y) / life; x = xb; }`,
  );
  rep(
    '  let t = u * life;',
    `  if (k == 7u) { hv = (f * (0.4 + 1.0 * h.x) + side * (h.y - 0.5) * 1.2) * U; vup = mix(3.5, 7.0, h.z) * (0.65 + 0.45 * burst) * (0.8 + 0.3 * s); kd = 1.2; grav = 8.0;
    rad = mix(0.25, 0.55, sqrt(saturate(u))) * (0.7 + 0.5 * s) * mix(0.6, 1.4, h2.x); let nearS = smoothstep(30.0, 130.0, distance(i.a.xyz, frame.camPos.xyz)); rad *= 0.5 + 0.5 * nearS; vup *= 0.7 + 0.3 * nearS; op = select(0.0, (0.35 + 0.45 * nearS) * (0.6 + 0.4 * burst), u > 0.0 && u < 1.0); stretch = 0.15; lift = 0.3; range = 520.0; }
  let t = u * life;`,
  );
  rep(
    'select(select(0.0, 0.8, k >= 4u), 3.0, k == 6u)',
    'select(select(select(0.0, 0.8, k >= 4u), 3.0, k == 6u), 0.4, k == 7u)',
  );
  rep(
    'select(select(0.0, 1.2, k >= 4u), 3.0, k == 6u)',
    'select(select(select(0.0, 1.2, k >= 4u), 3.0, k == 6u), 0.5, k == 7u)',
  );
  rep('* (1.0 + 0.25 * off.y);', '* (1.0 + 0.25 * off.y) * select(1.0, 1.8, k == 7u);');
  rep(
    '  if (i.k == 3u) { a = fl * fl * (0.5 + t.x); }',
    `  if (i.k == 3u) { a = fl * fl * (0.5 + t.x); }
  if (i.k == 7u) { a = smoothstep(0.0, 0.4, fl * 1.1 + 0.9 * t.x + 0.8 * t2.w - 1.0 - 0.5 * age) * smoothstep(0.0, 0.4, fl); }`,
  );
  rep(
    'select(select(0.4, 2.0, mist), 1.8, i.k >= 4u)',
    'select(select(select(0.4, 2.0, mist), 1.8, i.k >= 4u), 0.8, i.k == 7u)',
  );
  return code;
}
export const cascadeLod = (d, ref) => (ref ? 1 : 1 - 0.6 * Math.min(1, Math.max(0, (d - 120) / 130)));
