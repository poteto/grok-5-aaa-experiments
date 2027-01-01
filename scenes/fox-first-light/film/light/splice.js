export const spliceLog = [];
export const nearAir = { events: false, hero: false };

const rep = (code, a, b, tag) => {
  if (typeof a === 'string' ? !code.includes(a) : !a.test(code)) return code;
  if (!spliceLog.includes(tag)) spliceLog.push(tag);
  return code.replace(a, typeof b === 'string' ? () => b : b);
};

const BARK = /* wgsl */ `
fn flBark0(d0: vec3f, kick0: vec3f, p: vec3f, seed: f32, wood: f32) -> vec3f {
  let k = flP(27).y;
  // warm low sun on trunks
  let W = flP(116); let wg = mix(vec3f(1.0), W.rgb, saturate(wood) * step(0.001, W.w));
  let d = d0 * wg;
  // the flank light that stood in for bounce off the snow gives way to the probes
  let kick = kick0 * wg * mix(1.0, flP(48).y, giW(p.xz) * saturate(wood));
  if (k <= 0.0 || wood <= 0.0) { return d + kick; }
  if (flLum(d + kick) < 1e-5) { return d + kick; }
  let L = frame.sunDir.xyz; let ax = normalize(vec2f(-L.z, L.x) + vec2f(1e-5, 0.0));
  let u = dot(p.xz, ax); let a = dot(p.xz, normalize(L.xz + vec2f(1e-5, 0.0)));
  // gaps between crowns, drawn out along the sun
  let y = p.y - a * L.y;
  let n1 = textureSampleLevel(noiseTex, repeatSmp, vec2f(u / 22.0 + seed * 0.7, y / 16.0) + 0.13, 0.0).r;
  let n2 = textureSampleLevel(noiseTex, repeatSmp, vec2f(u / 8.0 + seed * 3.1, y / 6.0 + seed * 1.7) + 0.61, 0.0).g;
  let own = select(0.5, fract(seed * 13.37 + 0.21), seed > 0.0);
  let gate = smoothstep(0.42, 0.6, n1 * 0.6 + n2 * 0.4 + (own - 0.5) * 0.14);
  let kk = saturate(k);
  let g = mix(1.0, mix(0.3, 1.0, gate), kk);
  var o = d * g + kick * mix(1.0, 0.6, kk) * mix(1.0, mix(0.1, 1.2, gate), kk);
  let l = max(flLum(o), 1e-5);
  // plainer and held under a soft ceiling
  let cap = max(flP(46).z, 0.05) * 1.3;
  let held = l / sqrt(1.0 + (l / cap) * (l / cap));
  o = flSat(o, 1.0 - 0.25 * kk) * mix(1.0, held / l, kk);
  return mix(d + kick, o, saturate(wood));
}
// Direct sun on pale wood eases off above a knee and keeps its order, so trunks and logs in the pools hold their grain.
fn flBark(d0: vec3f, kick0: vec3f, p: vec3f, seed: f32, wood: f32) -> vec3f {
  let o = flBark0(d0, kick0, p, seed, wood);
  let kn = flP(109).w * flP(46).z; let l = flLum(o);
  if (kn <= 0.0 || l <= kn || wood <= 0.0) { return o; }
  let x = l / kn - 1.0;
  return o * mix(1.0, kn * (1.0 + x / (1.0 + 0.8 * x)) / l, saturate(wood));
}
`;

export function lateHook(code) {
  if (!code.includes('// keylight begin')) return code;
  const e = code.indexOf('// keylight end');
  let own = code.slice(e);
  const head = code.slice(0, e);
  if (own.includes('fn sunShadowCheapRaw(')) {
    const once = (fn, arg, re, tail, tag) => {
      const i = own.indexOf(fn);
      if (i < 0) return;
      const j = own.indexOf('\n}', i);
      let b = own.slice(i, j);
      if (!re.test(b)) return;
      b = b.replace(re, 'sunShadowCheapRaw(');
      if (!b.includes(tail[0])) return;
      b = b.replace(tail[0], tail[1]);
      own = own.slice(0, i) + b + own.slice(j);
      if (!spliceLog.includes(tag)) spliceLog.push(tag);
    };
    once(
      'fn openSun(wp: vec3f, v: vec3f) -> f32 {',
      'wp',
      /sunShadowCheap\(/g,
      ['return 0.25 * (', 'return flKeyFast(wp) * 0.25 * ('],
      'onceSnow',
    );
    once(
      'fn fxShadowSoft(p: vec3f, rad: f32) -> f32 {',
      'p',
      /sunShadowCheap\(/g,
      ['return s * 0.25;', 'return flMedia(p, s * 0.25);'],
      'onceFx',
    );
    once(
      'fn fxShadowWide(p: vec3f, rad: f32, rot: f32) -> f32 {',
      'p',
      /sunShadowCheap\(/g,
      ['return s / 6.0;', 'return flMedia(p, s / 6.0);'],
      'onceFx2',
    );
    once(
      'fn softVis(p: vec3f, r: f32) -> f32 {',
      'p',
      /sunShadowCheap\(/g,
      [
        'return 0.333 * (sunShadowCheapRaw(p + a) + sunShadowCheapRaw(p - a) + sunShadowCheapRaw(p + b));',
        'return flMedia(p, 0.333 * (sunShadowCheapRaw(p + a) + sunShadowCheapRaw(p - a) + sunShadowCheapRaw(p + b)));',
      ],
      'onceAir',
    );
    once(
      'fn fxFog(p: vec3f) -> vec4f {',
      'p',
      /sunShadowCheap\(/g,
      ['sh /= 3.0;', 'sh = flMedia(p, sh / 3.0);'],
      'onceFog',
    );
  }
  own = rep(
    own,
    'fn skyMedia(up: f32, od: f32) -> vec3f {\n  let s = skyIrradiance(vec3f(0.0, 1.0, 0.0));',
    'fn skyMedia(up: f32, od: f32) -> vec3f {\n  var s = skyIrradiance(vec3f(0.0, 1.0, 0.0)); if (flP(52).w > 0.0) { s = giCoat(vec3f(0.0, 0.6, 0.0)) * flP(94).w; }',
    'giSpray',
  );
  own = rep(
    own,
    'fn ambient(up: f32, tau: f32) -> vec3f {\n  let s = skyIrradiance(vec3f(0.0, 1.0, 0.0));',
    'fn ambient(up: f32, tau: f32) -> vec3f {\n  var s = skyIrradiance(vec3f(0.0, 1.0, 0.0)); if (flP(52).w > 0.0) { s = giCoat(vec3f(0.0, 0.6, 0.0)) * flP(94).w; }',
    'giPlume',
  );
  if (own.includes('fn snowLight(p: vec3f, gain: f32, up: f32) -> vec3f {')) {
    own = rep(
      own,
      /\n(\s*)let T = fogTransmittance\(p\);\n(\s*)return c \* T \+/,
      (m, a, b) => `\n${a}let T = fogTransmittance(p);\n${b}return flSpray(c, vis) * T +`,
      'spray',
    );
  }
  own = rep(
    own,
    'fn fogged(c: vec3f, p: vec3f) -> vec3f { let T = fogTransmittance(p); return c * T +',
    'fn fogged(c: vec3f, p: vec3f) -> vec3f { let T = fogTransmittance(p); return flSpray(c, flMedia(p, 1.0)) * T +',
    'plume',
  );
  if (own.includes('fn landSnow(')) {
    own = rep(own, 'let vis = landV * cas;', 'let vis = landV * rlLand(wp, cas);', 'rlLand');
    const far = own.includes('let col = o.sun + o.amb;');
    own = rep(
      own,
      'let w0 = mix(max(nlG, 0.0), max((nlG + 0.3) / 1.3, 0.0) * gate, 0.4);',
      'let w00 = mix(max(nlG, 0.0), max((nlG + 0.3) / 1.3, 0.0) * gate, 0.4); let w0 = flRoll(w00); let flr = w0 / max(w00, 1e-3);',
      'landRoll',
    );
    if (own.includes('let flr ='))
      own = rep(
        own,
        'let irr = max(mix(mix(max(nlD, 0.0), wrap, 0.4), w0 +',
        'let irr = max(mix(mix(max(nlD, 0.0), wrap, 0.4) * flr, w0 +',
        'landRoll2',
      );
    if (far) {
      own = rep(
        own,
        'let fs = alb / PI * E * saturate(dot(n, l) + 0.1) * vis * U1.y;',
        'var flw: FlLand; flw.a = flLandF(wp.xz); let flg = flCrownGainL(wp + vec3f(0.0, 14.0, 0.0), flw); let flv = mix(vis, max(vis, flCeil(flw.a, wp.y + 10.0, 1.0)), 0.7 * flP(0).y);\n    let fs = flCrownAlb(alb) / PI * E * flg * saturate(dot(n, l) + 0.1) * flv * U1.y * mix(1.0, 0.6, sp);',
        'landWood',
      );
      own = rep(
        own,
        'let fa = alb * skyIrradiance(n) * ao * 1.4 * U1.z;',
        'let fa = flCrownAlb(alb) * (skyIrradiance(n) + flP(3).rgb * flP(21).y * 0.8) * ao * 1.4 * U1.z;',
        'landWoodA',
      );
      const RS = /(?:let|var) rs = ([^;]*);/,
        RA = /(?:let|var) ra = ([^;]*);/;
      const e0 = own.indexOf('let E = flSunColor() * LU[1].y;'),
        tail = e0 < 0 ? '' : own.slice(e0);
      const rsm = tail.match(RS),
        ram = tail.match(RA);
      if (
        own.includes('let E = flSunColor() * LU[1].y;') &&
        rsm &&
        /\balb\b/.test(rsm[1]) &&
        /let nr\b|var nr\b/.test(tail) &&
        own.includes('var o = landSnow(g, gd, v, vis * woodV, ao, K);')
      ) {
        const ownV = own.includes('var landV = hostLandVis(') ? 'landV' : 'vis';
        const hol = own.includes('var E4 = ')
          ? 'saturate((0.55 - E4.z) * 3.0 + (1.0 - ao) * 1.5)'
          : 'saturate((1.0 - ao) * 2.5)';
        const cav = /\bcav\b/.test(rsm[1]) ? ' * mix(0.6, 1.0, cav)' : '';
        let fine = '';
        const LV0 = 'var landV = hostLandVis(wp + vec3f(0.0, 0.5 + fp, 0.0));',
          LV1 = 'landV = mix(landV, A.z, tw);';
        const ownFine = /\bpk(V|Sh)\b/.test(own) || /\bA\.w, tw\)/.test(own);
        if (ownFine && !spliceLog.includes('ownFine')) spliceLog.push('ownFine');
        if (/\bpkDp\b|fn pkKey\(\) -> vec3f/.test(own) && !spliceLog.includes('ownBalance'))
          spliceLog.push('ownBalance');
        if (!ownFine && own.includes(LV0) && own.includes(LV1) && own.indexOf(LV0) < own.indexOf(LV1)) {
          own = own.replace(LV0, () => LV0 + ' var flF = 1.0;');
          own = rep(
            own,
            LV1,
            'if (flP(56).x < 0.0) { let fc0 = flP(25).w; let fd0 = length(wp.xz - flP(24).xy); flF = mix(1.0, A.z, tw * smoothstep(fc0, fc0 + 80.0, wp.y) * smoothstep(1100.0, 1300.0, fd0)); landV = mix(landV, A.z, tw * (1.0 - smoothstep(fc0 - 140.0, fc0 - 80.0, wp.y) * smoothstep(900.0, 1000.0, fd0))); } else { ' +
              LV1 +
              ' }',
            'alpFine',
          );
          fine = ', select(' + ownV + ', flF, flP(56).x < 0.0)';
        }
        own = rep(
          own,
          'let E = flSunColor() * LU[1].y;',
          `o.sun = flFarHold(o.sun, wp);
  let flA = flAlpW(wp); var flL = 0.0;
  if (flA > 0.0) { let flH = ${hol}; flL = flAlpLitV(wp, nG, o.n${fine || ', ' + ownV}) * (1.0 - 0.6 * flP(57).y * flH); o.sun = mix(o.sun, flWideWarm(flP(45).rgb) * mix(vec3f(1.06, 0.98, 1.08), vec3f(0.92, 1.03, 1.0), smoothstep(0.6, 1.8, flL)) * flL * mix(0.8, 1.0, ao) * K.x, flA); o.amb *= (1.0 - 0.45 * flA * saturate(flL)) * mix(vec3f(1.0), flAlpShade(wp, nG, flH, flL) * flAlpFill(flL), flA); }
  let E = flSunColor() * LU[1].y;`,
          'alpSnow',
        );
        own = rep(
          own,
          rsm[0],
          `var rs = ${rsm[1]};\n      if (flA > 0.0) { rs = mix(rs, flAlpRock(wp, alb, flL * clamp(1.0 + 2.0 * dot(nr - nG, flP(44).xyz), 0.3, 1.6)${cav}), flA); }`,
          'alpRock',
        );
        if (ram)
          own = rep(
            own,
            ram[0],
            `var ra = (${ram[1]}) * mix(vec3f(1.0), flAlpShade(wp, nG, ${hol}, flL) * flP(61).z * (1.0 - 0.3 * saturate(flL)), flA);`,
            'alpRockA',
          );
      }
      if (/let fsun = [^;]*;/.test(own) && /let famb = [^;]*;/.test(own) && own.includes('let sp = ')) {
        own = rep(
          own,
          /let fsun = ([^;]*);/,
          (m, a) =>
            `var fsun = ${a}; { let flW = flP(51); if (flW.g > 0.0) { let flR = flRidge(wp); let flg = mix(flW.rgb, vec3f(1.0) + (flW.rgb - 1.0) * flP(50).w, saturate(sp)); fsun *= flg * mix(vec3f(1.0), vec3f(0.86, 0.9, 1.0), saturate(flP(53).x * saturate(flR - 1.0))); let fll = flLum(fsun); fsun = mix(fsun, flP(60).rgb * fll, flP(57).x * (1.0 - saturate(sp))) * mix(vec3f(1.0), vec3f(0.55, 0.57, 0.65), max(0.4 * flP(20).w, flP(55).z)); flDrainAt(wp); fsun = flDrained(fsun);${a.startsWith('alb / PI * E * ') && own.includes('let nG = ') ? ' if (flP(12).x > 0.0) { let flB = flBack(wp + vec3f(0.0, 14.0, 0.0)).y; fsun = max(fsun, alb / PI * E * vec3f(1.3, 1.0, 0.7) * flB * 2.5 * saturate(dot(nG, l) + 0.5)); }' : ''} } }`,
          'farWood',
        );
        own = rep(
          own,
          /let famb = ([^;]*);/,
          (m, a) =>
            `var famb = ${a}; if (flP(51).g > 0.0) { famb *= flP(51).w * (1.0 + 0.12 * flP(53).x * saturate(flRidge(wp) - 1.0)) * (1.0 - 0.05 * flP(20).w) * flWoodTint(length(wp - frame.camPos.xyz)); }`,
          'farWoodA',
        );
      }
      own = rep(
        own,
        'let col = o.sun + o.amb;',
        'let fla = flLandF(wp.xz); o.amb *= mix(mix(1.0, fla.w * 0.6 + 0.4, flP(2).z), 1.0, giW(wp.xz)) * flP(25).y; let col = o.sun + o.amb;',
        'landSky',
      );
      if (own.includes('fn sunShadowRaw('))
        own = rep(
          own,
          'vis = min(vis, sunShadow(wp, normalize(vec3f(-i.g.x, 1.0, -i.g.y)), i.pos.xy));',
          'vis = min(vis, sunShadowRaw(wp, normalize(vec3f(-i.g.x, 1.0, -i.g.y)), i.pos.xy));',
          'landOnce',
        );
    }
  }
  if (own.includes('let sun = alb / PI * E * vis * (nl * mix(0.7, 1.0, ao) + trans * (0.15 + 1.6 * back));')) {
    const v0 = 'o.li = vec4f(sunShadowCheap(o.wp + l * 0.7 + n * 0.15), hostLandVis(o.wp), 0.0, 0.0);';
    if (
      own.includes(v0) &&
      own.includes('@location(7) am: vec3f }') &&
      own.includes('fn sunShadowCheapRaw(') &&
      !own.includes('@location(8)')
    ) {
      own = own.replace('@location(7) am: vec3f }', '@location(7) am: vec3f, @location(8) flg: vec3f }');
      own = rep(
        own,
        v0,
        'let flk = flKeyFast(o.wp); o.li = vec4f(flk * flLiftC(o.wp, sunShadowCheapRaw(o.wp + l * 0.7 + n * 0.15)), flk, 1.0 - flP(39).z * flCalm(o.wp), 0.0); o.flg = flCrownGain(o.wp);',
        'phVert',
      );
      own = rep(
        own,
        'var vis = i.li.x; if (mat < 8 && mat != 1) { vis = sunShadowCheap(wp + n * 0.08 + l * 0.1); }',
        'var vis = i.li.x; if (mat < 8 && mat != 1) { vis = i.li.y * sunShadowCheapRaw(wp + n * 0.08 + l * 0.1); }',
        'phVis',
      );
      own = rep(
        own,
        'let sun = alb / PI * E * vis * (nl * mix(0.7, 1.0, ao) + trans * (0.15 + 1.6 * back));',
        'if (cls < 1.0) { alb = flCrownAlb(alb); }\n  let flb = select(back, pow(saturate(dot(v, -l) * 0.8 + 0.2), 4.0) * (1.0 + flP(39).y), mat == 12);\n  let sun = alb / PI * E * select(vec3f(i.li.z), i.flg, cls < 1.0 && mat != 12) * vis * (nl * mix(0.7, 1.0, ao) + trans * (0.15 + 1.6 * flb));',
        'phSun',
      );
    } else
      own = rep(
        own,
        'let sun = alb / PI * E * vis *',
        'let sun = alb / PI * E * select(vec3f(1.0), flCrownGain(wp), cls < 1.0) * vis *',
        'phSun',
      );
    own = rep(
      own,
      'o.am = skyIrradiance(normalize(n + vec3f(0.0, 0.6, 0.0))) * 2.2;',
      'o.am = flAmbient(o.wp, normalize(n + vec3f(0.0, 0.6, 0.0)), 1.0) * 1.5;',
      'phAmb',
    );
    own = rep(own, 'let amb = alb * (i.am + bounce) * ao;', 'let amb = alb * (i.am + bounce * 0.4) * ao;', 'phAmb2');
  }
  if (
    own.includes('var kick = vec3f(0.0);') &&
    own.includes('(o.direct + kick)') &&
    /var s = flSurf\((\w+(?:\.\w+)?),/.test(own)
  ) {
    const at = own.match(/var s = flSurf\((\w+(?:\.\w+)?),/)[1];
    const seed = /let sd = fract\(i\.c\.x/.test(own) ? 'fract(i.c.x) * 0.98 + 0.01' : '0.0';
    own = rep(own, '(o.direct + kick)', `(flBark(o.direct, kick, ${at}, ${seed}, 1.0 - s.snow))`, 'bark');
    own += BARK;
    const gw = `giW(${at}.xz)`;
    own = rep(
      own,
      'let fill = alb * flAmbient(wp, up, 1.0) * hwU.g.x',
      `var fill = vec3f(0.0); let gik = 1.0 - ${gw}; if (gik > 0.0) { fill = gik * alb * flAmbient(wp, up, 1.0) * hwU.g.x`,
      'giFill',
    );
    own = own.replace(
      '(1.0 - 0.7 * saturate(dot(o.direct, vec3f(0.3, 0.6, 0.1)) * 2.0));',
      '(1.0 - 0.7 * saturate(dot(o.direct, vec3f(0.3, 0.6, 0.1)) * 2.0)); }',
    );
    if (own.includes('let gik = ')) {
      own = rep(
        own,
        'var amb = (o.ambient * mix(hwU.a.z, 1.0, snow) + fill) * gShade * mix(gOpen, 1.0, snow);',
        'var amb = (o.ambient * mix(mix(hwU.a.z, mix(1.0, flP(107).w, gPale * giNear(wp.xz)), 1.0 - gik), 1.0, snow) + fill) * gShade * mix(gOpen, 1.0, max(snow, 1.0 - gik));',
        'giOpen',
      );
      own = own
        .split('let kd = normalize(vec3f(L.x * 0.8, 0.9, L.z * 0.8));')
        .join('let kd = giLead(wp, max(wp.y - flLandF(wp.xz).x, 0.0), normalize(vec3f(L.x * 0.8, 0.9, L.z * 0.8)));');
      own = own.replace(
        'let ddKey = normalize(vec3f(L.x * 0.7, 1.0, L.z * 0.7));',
        'let ddKey = giLead(wp, max(wp.y - flLandF(wp.xz).x, 0.0), normalize(vec3f(L.x * 0.7, 1.0, L.z * 0.7)));',
      );
      own = rep(own, 'if (gPale > 0.0) {', 'if (gPale > 0.0 && gik > 0.0) {', 'giPale');
      own = own.replace(
        'amb += max(want - amb, vec3f(0.0)) * gPale * wood',
        'amb += max(want - amb, vec3f(0.0)) * gik * gPale * wood',
      );
      own = rep(
        own,
        'if (i.e.w > 0.92 && i.e.w < 0.98 && wood > 0.0) {',
        'if (i.e.w > 0.92 && i.e.w < 0.98 && wood > 0.0 && gik > 0.0) {',
        'giLog',
      );
      own = own.replace('* shape * hwU.h.z * wood * s.ao;', '* shape * hwU.h.z * wood * s.ao * gik;');
    }
    own = rep(
      own,
      'ao *= mix(1.0, 0.55 + 0.6 * sqrt(saturate(dot(ng, V))), saturate(U.t.w * U.u.z)',
      `ao *= mix(1.0, 0.55 + 0.6 * sqrt(saturate(dot(ng, V))), (1.0 - ${gw}) * saturate(U.t.w * U.u.z)`,
      'giRound',
    );
    own = rep(
      own,
      'lift = mix(vec3f(1.0), U.v.x * vec3f(1.06, 1.0, 0.93), lk);',
      `lift = mix(mix(vec3f(1.0), U.v.x * vec3f(1.06, 1.0, 0.93), lk), vec3f(mix(1.0, flP(107).w, giNear(${at}.xz) * pk * wm * (1.0 - 0.7 * cm) * (1.0 - 0.6 * saturate(mk)))), ${gw});`,
      'giLift',
    );
  }
  if (own.includes('fn tSun() -> vec3f {')) {
    own = rep(
      own,
      'return mix(E, vec3f(l), 0.15) * U.a.w * U.d.w; }',
      'return mix(E, vec3f(l), 0.15) * U.a.w * U.d.w * giDirect(); }',
      'giCrownView',
    );
    own = own.split('* mix(0.75, 1.2, front) *').join('* mix(mix(0.75, 1.2, front), 1.0, flP(52).w) *');
    own = own.replace(
      'return tRigAmb(p, n) * U.a.z * tCool(); }',
      'return tRigAmb(p, n) * U.a.z * mix(tCool(), vec3f(1.0), giW(p.xz)); }',
    );
  }
  if (own.includes('let bounce = flBounce(M) * cu2.e.z;')) {
    own = rep(
      own,
      'let sunC = flSunColor() * cu2.g.y;',
      'let sunC = flSunColor() * cu2.g.y * giDirect();',
      'giCoverView',
    );
    own = rep(
      own,
      'let amb = flAmbient(M, Na, 1.0);',
      'let amb = flAmbient(M, Na, 1.0); let giw = giW(M.xz);',
      'giCover',
    );
    if (own.includes('let giw = ')) {
      own = rep(
        own,
        'let loc = clamp(sLum(amb) / max(sLum(up), 1e-4), 0.7, 1.2);',
        'let loc = mix(clamp(sLum(amb) / max(sLum(up), 1e-4), 0.7, 1.2), sLum(amb) / max(sLum(up), 1e-4), giw);',
        'giGrass',
      );
      own = own.replace(
        'let sb2 = skyIrradiance(sN(vec3f(-V.x, 0.6, -V.z))) * flSkyVis(M) * 0.3 + bounce * 0.12;',
        'let sb2 = (skyIrradiance(sN(vec3f(-V.x, 0.6, -V.z))) * flSkyVis(M) * 0.3 + bounce * 0.12) * (1.0 - giw);',
      );
      own = own.replace(
        'am += alb * min(fl, 1.6) * ao * (skyB * 0.3 + bounce * 0.12);',
        'am += alb * min(fl, 1.6) * ao * (skyB * 0.3 + bounce * 0.12) * (1.0 - giw);',
      );
      own = own.replace(
        'let a0 = amb + skyB * 0.3 + bounce * 0.2;',
        'let a0 = amb + (skyB * 0.3 + bounce * 0.2) * (1.0 - giw);',
      );
      own = own.replace(
        'vec3f(0.8, 0.83, 0.88) * up * 0.8 * ao, rime)',
        'vec3f(0.8, 0.83, 0.88) * mix(up, amb, giw) * 0.8 * ao, rime)',
      );
    }
  }
  if (/fn tRigSun\(p: vec3f\) -> vec3f \{[^}]*flCrownSun\(/.test(own)) {
    own = rep(
      own,
      'fn tRigSun(p: vec3f) -> vec3f {',
      'fn tRigSun(p: vec3f) -> vec3f { return tRigSun1(p) * flStandGain(p, 0.0); }\nfn tRigSun1(p: vec3f) -> vec3f { return tRigSun0(p) * ' +
        (own.includes('U.a.w * U.d.w') ? 'clamp(pow(2.0 / max(U.a.w * U.d.w, 0.2), 0.8), 0.7, 1.8)' : '1.0') +
        '; }\nfn tRigSun0(p: vec3f) -> vec3f {',
      'standSun',
    );
    if (own.includes('U.a.w * U.d.w') && !spliceLog.includes('standOwn')) spliceLog.push('standOwn');
    own = rep(
      own,
      'let E = E0 * mix(tRigSun(P), min(tRigSun(P), vec3f(1.0)), isW);',
      'let flT = tRigSun1(P); let E = E0 * mix(flT * flStandGain(P, con), min(flT, vec3f(1.0)), isW);',
      'standCon',
    );
    own = rep(
      own,
      'let E = tSun() * tRigSun(cc) * tCalm(cc);',
      'let E = tSun() * tRigSun1(cc) * flStandGain(cc, con) * tCalm(cc);',
      'standCon2',
    );
    own = rep(own, 'var rg = tRigSun(P);', 'var rg = tRigSun1(P);', 'standRg');
    own = rep(
      own,
      'let E = E0 * mix(rg, min(rg, vec3f(1.0)), isW);',
      'let E = E0 * mix(rg * flStandGain(P, con), min(rg, vec3f(1.0)), isW);',
      'standCon',
    );
    own = rep(own, 'var rg = tRigSun(cc);', 'var rg = tRigSun1(cc);', 'standRg');
    own = rep(
      own,
      'let E = tSun() * rg * tCalm(cc);',
      'let E = tSun() * rg * flStandGain(cc, con) * tCalm(cc);',
      'standCon2',
    );
    if (/fn tSun\(\)[^}]*mix\(E, vec3f\(l\), saturate\(/.test(own) && !spliceLog.includes('standMuted'))
      spliceLog.push('standMuted');
    let hooked = 0;
    if (own.includes('fn tCatch(') && !spliceLog.includes('ownCatch')) spliceLog.push('ownCatch');
    if (own.includes('fn tVeil(') && !spliceLog.includes('ownVeil')) spliceLog.push('ownVeil');
    const cv = own.match(/fn tCrownVis\(I: Inst, p: vec3f[^)]*\)/),
      cvU = cv && /, u: f32/.test(cv[0]);
    own = own.replace(
      /if \(b > 0\.0\) \{ (\w) = mix\(\1, ([^;{}]*?(?:tKey|tRigOpen)\((\w+)[,)][^;{}]*), b\); \}/g,
      (m, v, x, p) => {
        const u =
          p === 'cc' && own.includes('let u = (W.y - I.a.y)')
            ? 'u'
            : cv && (p === 'p' || p === 'tp')
              ? cvU
                ? 'u'
                : '(p.y - I.a.y) / max(I.e.x, 1.0)'
              : '0.8';
        hooked++;
        return `if (b > 0.0) { ${v} = mix(${v}, flBackVis(${p}, ${x}, ${u}), b); }`;
      },
    );
    if (hooked) {
      if (!spliceLog.includes('backTop')) spliceLog.push('backTop');
    } else
      own = rep(
        own,
        /fn tKey\(p: vec3f\) -> f32 \{ return ([^;{}]*); \}/,
        (m, x) => `fn tKey(p: vec3f) -> f32 { return flBackVis(p, ${x}, 0.8); }`,
        'backTop',
      );
    const amI = /o\.am = vec4f\(([^;]*), con\);/,
      svI = /let sv2 = (smoothstep\([^;]*selfV\));/;
    if (
      amI.test(own) &&
      /let E = tSun\(\)[^;]*;/.test(own) &&
      own.includes('let T = aq.w;') &&
      /o\.dl = vec4f\(E \* crownK/.test(own)
    ) {
      own = rep(
        own,
        amI,
        (m, a) =>
          `o.am = vec4f((${a}) + E * T * vec3f(1.5, 1.1, 0.65) * (0.06 * flBackFill(cc) * saturate(con)), con);`,
        'backFill',
      );
      own = own.replace(
        /o\.dl = vec4f\(E \* (crownK\([^;]*\) \* tint \* T), ([^;]*)\);/,
        (m, a, b) => `o.dl = vec4f(E * ${a}, (${b}) * (1.0 - 0.4 * flBackFill(cc) * saturate(con)));`,
      );
      if (svI.test(own)) {
        own = own.replace(
          svI,
          (m, a) =>
            `let flb = saturate(max(flP(12).x, flP(12).w) * 1.6) * saturate(i.am.w); let sv2 = mix(${a}, 0.45, 0.5 * flb);`,
        );
        const at = own.indexOf('let flb = ');
        own =
          own.slice(0, at) +
          own.slice(at).replace(/let occ = ([^;]*tb\.a[^;]*);/, (m, a) => `let occ = mix(${a}, 0.8, 0.3 * flb);`);
      }
    }
    own = rep(
      own,
      'let pa = mix(cc, frame.camPos.xyz, 0.2 * (1.0 - lay) * smoothstep(60.0, 200.0, dist));',
      'let pa = cc;',
      'impAir',
    );
    own = own.replace('let a1 = aq.rgb * mix(0.9, 1.1, lay);', 'let a1 = aq.rgb;');
    if (/let occ = [^;]*tb\.a[^;]*;\s*let am = alb \* i\.am\.rgb \* occ;/.test(own) && own.includes('o.am = vec4f(')) {
      own = rep(
        own,
        'let am = alb * i.am.rgb * occ;',
        'let flI = flP(72); let flO = mix(occ, occ * mix(0.55, 1.35, smoothstep(0.1, 0.9, tb.a)), saturate(flI.z) * (1.0 - 0.6 * saturate(i.am.w))); let am = alb * i.am.rgb * flO * (1.0 - flI.y);',
        'impForm',
      );
      own = own.replace(
        'col = mix(col, i.fr.rgb * vis + FROST * i.am.rgb * occ, fr);',
        'col = mix(col, i.fr.rgb * vis + FROST * i.am.rgb * flO * (1.0 - flI.y), fr);',
      );
    }
    own = rep(
      own,
      'fn tRigAmb(p: vec3f, n: vec3f) -> vec3f { return flCrownAmb(p, n); }',
      'fn tRigAmb(p: vec3f, n: vec3f) -> vec3f { return flCrownAmb(p, n) * flStandAmb(p); }',
      'standAmb',
    );
    own = rep(
      own,
      'let am = o.ambient * U.e.x * tCool()',
      'let am = o.ambient * mix(U.e.x * tCool() * select(1.0, max(flP(57).z * min(1.0, 1.1 / max(U.e.x, 0.1)), min(flP(57).z, 1.0)), flP(57).z > 0.0), vec3f(mix(flP(106).w, 1.0, max(s.snow, 1.0 - giNear(s.p.xz)))), giW(s.p.xz))',
      'standBark',
    );
    own = rep(
      own,
      /(\((?:o\.direct \+ kick|flBark\((?:[^()]|\([^()]*\))*\))\)) \* U\.a\.w \* U\.e\.z/,
      (m, a) =>
        a +
        ' * U.a.w * U.e.z * select(vec3f(1.0), flP(59).rgb / max(flP(59).g, 1e-3) * max(flP(59).g * min(1.0, 1.0 / max(U.e.z, 0.1)), min(flP(59).g, 1.0)), flP(59).g > 0.0)',
      'standBark2',
    );
    const hI = own.includes('e height') || own.includes('I.e.x') ? 'I.e.x' : '20.0';
    if (own.includes('let con = A.e.z;')) {
      own = rep(
        own,
        /o\.d = (cd \* vis(?: \* \w+)?);/,
        (m, a) => `o.d = mix(flTwig(${a}, ${hI}, 0.0), ${a}, con);`,
        'twig',
      );
      if (own.includes('i.k.w > 0.5'))
        own = rep(
          own,
          'c *= t.r * inv * 2.0 * mix(0.7, 1.3, t.b * inv);',
          '{ let flg = t.r * inv * 2.0 * mix(0.7, 1.3, t.b * inv); let flc = flP(58).z; let flh = select(0.0, smoothstep(0.25, 0.8, flLum(c) / max(flc, 1e-4)), flc > 0.0 && i.k.w < 0.5); c *= mix(flg, 1.0 + (flg - 1.0) * 0.4, flh * step(1.0, flg)); c = mix(c, flSat(c, 0.8), flh); }',
          'twigG',
        );
      own = rep(own, 'o.d = (o.d + am) * aq.w;', 'o.d = mix(flTwigMix(o.d + am), o.d + am, con) * aq.w;', 'twigMix');
      own = rep(
        own,
        'o.sn = vec4f(FROST * (E * vis * frostK(c, lam) * mix(0.6, 1.1, side) + amb * occ), fr);',
        `o.sn = vec4f(flTwig(FROST * E * vis * frostK(c, lam) * mix(0.6, 1.1, side), ${hI}, 1.0) + FROST * amb * occ, fr);`,
        'frost',
      );
      if (own.includes('let T = aq.w;')) {
        const frag = /var col = (alb \* i\.dl\.rgb \* vis[^;]*?) \+ am;/;
        if (
          frag.test(own) &&
          own.includes('o.air = vec4f(a1') &&
          /tRigAlb\(ta\.rgb \/ ta\.a, (i\.am\.w|con)\)/.test(own)
        ) {
          own = rep(
            own,
            /o\.dl = vec4f\((E \* crownK\([^()]*\) \* tint) \* T,/,
            (m, a) =>
              `o.dl = vec4f(mix(flDrained(${a}), ${a}, con) * T * mix(select(1.0, mix(flP(58).w, 1.0, smoothstep(5.0, 9.0, ${hI})), flP(58).z > 0.0), 1.0, con),`,
            'twig2',
          );
          own = own.replace(
            frag,
            (m, a) =>
              `let flD = ${a}; let flT = max(i.air.w, 0.05); var col = mix(flTwigMix(flTwig(flD / flT, 20.0, 0.0) * flT + am), flD + am, i.am.w);`,
          );
        } else
          own = rep(
            own,
            /o\.dl = vec4f\((E \* crownK\([^()]*\) \* tint) \* T,/,
            (m, a) =>
              `{ let flD = ${a}; o.dl = vec4f(mix(flTwig(flD * 0.07, ${hI}, 0.0) / 0.07, flD, con) * T, 0.0); } o.dl = vec4f(o.dl.rgb,`,
            'twig2',
          );
        own = rep(
          own,
          /o\.fr = vec4f\((FROST \* E \* frostK\([^()]*\)(?: \* [\d.]+)?) \* T,/,
          (m, a) => `o.fr = vec4f(flTwig(${a}, ${hI}, 1.0) * T,`,
          'frost2',
        );
        own = rep(
          own,
          'o.air = vec4f(a1 + E * crownSheen(c, con) * e * 0.6 * T, T);',
          'o.air = vec4f(a1 + E * crownSheen(c, con) * e * 0.3 * T, T);',
          'sheen2',
        );
      }
    }
  } else if (/fn tRigSun\(/.test(own) && own.includes('flCrownSun(')) {
    own = rep(own, /(?<!fn )flCrownSun\(/g, 'flStandSun2(', 'standSun');
    own = own.replace(/(?<!fn )flCrownAmb\(/g, 'flStandAmb2(');
    own +=
      '\nfn flStandSun2(p: vec3f) -> vec3f { return flCrownSun(p) * flStandGain(p, 0.0); }\nfn flStandAmb2(p: vec3f, n: vec3f) -> vec3f { return flCrownAmb(p, n) * flStandAmb(p); }\n';
  }
  if (own.includes('let driftVis = min(hz.r, landV);')) {
    own = rep(
      own,
      'let driftVis = min(hz.r, landV);',
      'let flq0 = flPool(wp); let driftVis = mix(min(hz.r, landV), 1.0, 0.8 * flq0);',
      'poolSnow',
    );
    const at = own.indexOf('let flq0 = '),
      nb = own.indexOf('let nB = select(nD,', at);
    if (nb > 0 && /var irr = /.test(own.slice(at, nb)))
      own =
        own.slice(0, nb) +
        'if (flq0 > 0.0) { let ly0 = max(l.y, 0.06); let f00 = 0.6 * ly0 + 0.4 * (ly0 + 0.3) / 1.3; irr = mix(irr, vec3f(f00) + (irr - f00) * 0.7, flq0); }\n  ' +
        own.slice(nb);
  }
  if (
    own.includes('fn shade(i: VOut) -> GOut {') &&
    own.includes('dist01 = a.a') &&
    own.includes('let col = sunL + amb;') &&
    own.includes('let skyOpen = ') &&
    own.includes('let alb = TP.tune2.y;')
  ) {
    const cb = own.includes('var<private> cb_m: f32'),
      cin = own.includes('var<private> cb_in: f32');
    const moved = cb
      ? 'max(saturate(max(dist01, a.a * 0.6) * 1.5), saturate(cb_m))'
      : 'saturate(max(dist01, a.a * 0.6) * 1.5)';
    own = rep(
      own,
      'let alb = TP.tune2.y;',
      `let alb = TP.tune2.y; let flmv = ${moved}; let flmt = flmv * saturate(flP(27).z);`,
      'matte',
    );
    own = own.replace('direct = brdf * irr * E', 'direct = mix(brdf, vec3f(0.3), 0.5 * flmt) * irr * E');
    own = own.replace(/direct \+= ([^;]*specGGX\(nSharp[^;]*);/, (m, a) => `direct += (1.0 - flmt) * (${a});`);
    own = own.replace(
      /amb \+= (skyRadianceLod\(reflect\(-v, nSharp\)[^;]*);/,
      (m, a) => `amb += (1.0 - flmt) * (${a});`,
    );
    own = own.replace(
      'sunL += E * sheen * 0.12 * vis * pk2;',
      'sunL += E * sheen * 0.12 * vis * pk2 * (1.0 - 0.8 * saturate(flP(27).z));',
    );
    own = rep(
      own,
      '(back * TP.tune.w) * sss * alb;',
      '(back * TP.tune.w) * sss * alb * (1.0 + 1.2 * flP(93).z);',
      'rlEdge',
    );
    own = rep(
      own,
      'let col = sunL + amb;',
      `{ let flc = flP(22).w;
    if (flc > 0.0) {
      let flr = length(wp.xz - flP(19).xz);
      let flin = (1.0 - smoothstep(0.7, 1.3, flr)) * ${cin ? 'max(saturate(cb_in), flmv * 0.8)' : 'flmv'};
      if (flin > 0.0) {
        let flo = skyOpen * alb * frame.params2.y; let flol = max(flLum(flo), 1e-5);
        let fll = max(flLum(sunL + amb), 1e-5); let flx = fll / (flol * flc);
        if (flx < 1.0) {
          // a soft floor that keeps the order and some of the relief of the hollow
          let fly = pow(max(flx, 0.05), 0.4) * flol * flc;
          let flh = mix(flo / flol, (sunL + amb) / fll, 0.35);
          amb += max(flh * fly - (sunL + amb), vec3f(0.0)) * flin;
        }
      }
    } }
  let col = sunL + amb;`,
      'crater',
    );
    own = own.replace(
      /return gOut\(col, staticVelocity\(wp\), ng, ([^;]*), 1\.0\);/,
      'return gOut(col, staticVelocity(wp), ng, 0.6 + 0.3 * flmv, 1.0);',
    );
    if (own.includes('fn ft_sparkle()') && own.includes('let fsp = ft_sparkle()'))
      own = rep(own, 'let fsp = ft_sparkle()', 'let fsp = select(ft_sparkle(), 0.0, flP(23).x > 0.0)', 'ownGlint');
  }
  if (own.includes('let A0 = cPos(I, g.a.xyz); let B0 = cPos(I, g.b.xyz);'))
    own = rep(
      own,
      /flSunVisCheap\(M \+ L \* reach((?:[^()]|\([^()]*\))*)\)/,
      (m, a) => `flSunVisW(0.5 * (A0 + B0) + L * reach${a}, 0.06)`,
      'stemSun',
    );
  if (nearAir.events)
    own = rep(
      own,
      'if (au.k1.w < 0.5) { return flAir(c, p); }',
      'if (au.k1.w < 0.5) { return flAirNear(c, p); }',
      'nearAir',
    );
  const hAir = nearAir.hero && own.includes('if (hwU.g.w < 0.0) { return flAir(c, p); }');
  if (hAir)
    own = rep(
      own,
      'if (hwU.g.w < 0.0) { return flAir(c, p); }',
      'if (hwU.g.w < 0.0) { return flAirNear(c, p); }',
      'nearAir2',
    );
  if (own.includes('fn hwCSun(')) {
    own = rep(
      own,
      /(fn hwCSun\([^)]*\) -> vec3f \{[^}]*)flCrownSun\((\w+)\)/,
      (m, a, p) => a + `flHeroSun(${p}) * clamp(pow(1.35 / max(hwU.f.x, 0.3), 0.8), 0.7, 1.5)`,
      'heroSun',
    );
    const hk = own.includes('fn hwCAlb(') ? 'vec3f(1.06, 0.95, 1.6)' : 'vec3f(1.0)';
    own = rep(
      own,
      'o.c = (d * vis + alb * amb * occ) * T;',
      `o.c = flTwigMix(flTwig(d * vis, 20.0, 0.0) * mix(vec3f(1.0), ${hk}, flP(57).x) + alb * amb * occ * flWoodTint(length(p - frame.camPos.xyz))) * T;`,
      'heroTwig',
    );
    own = rep(
      own,
      'HW_FROST * (E * vis * fk * mix(0.6, 1.1, side) + amb * occ)',
      '(flTwig(HW_FROST * E * vis * fk * mix(0.6, 1.1, side), 20.0, 1.0) + HW_FROST * amb * occ)',
      'heroFrost',
    );
    own = rep(
      own,
      'let a1 = hwAir(vec3f(0.0), p); let T = hwAir(vec3f(1.0), p).g - a1.g;',
      `var a1: vec3f; var T: f32; if (hwU.g.w < 0.0) { let fv = p - frame.camPos.xyz; let fd = max(length(fv), 1e-3); let fa = ${hAir ? 'flAirNearAt' : 'flAirAt'}(frame.camPos.xyz, fv / fd, fd); a1 = fa.L; T = fa.T.g; } else { a1 = hwAir(vec3f(0.0), p); T = hwAir(vec3f(1.0), p).g - a1.g; }`,
      'heroAir',
    );
  }
  if (own.includes('fn crownLight(') || own.includes('fn crownVis(') || own.includes('fn standVis(')) {
    const i0 = own.indexOf('fn crownLight(');
    if (i0 >= 0) {
      const i1 = own.indexOf('\n}', i0);
      const body = own.slice(i0, i1);
      let nb = body.startsWith('fn crownLight(p: vec3f')
        ? rep(body, 'flSunColor()', 'flCrownSun(p)', 'crownSun')
        : body;
      if (/alb: vec3f/.test(nb) && /con: f32/.test(nb))
        nb = nb
          .replace(/alb: vec3f/, 'alb0: vec3f')
          .replace(/\) -> \w+ \{/, (m) => `${m}\n  let alb = mix(flCrownAlb(alb0), alb0, con);`);
      own = own.slice(0, i0) + nb + own.slice(i1);
    }
    const ownSun = own.includes('fn tSun() -> vec3f') && own.includes('U.d.z');
    own = rep(own, /(fn crownAmb\([^)]*\) -> vec3f \{ return )flAmbient\(/, (m, a) => a + 'flCrownAmb0(', 'crownAmb');
    if (own.includes('flCrownAmb0('))
      own += ownSun
        ? '\nfn flCrownAmb0(p: vec3f, n: vec3f, ao: f32) -> vec3f { return flAmbient(p, n, ao) * mix(vec3f(1.0), flP(29).rgb, flP(34).z * saturate(1.0 - U.d.z * 0.6)); }\n'
        : '\nfn flCrownAmb0(p: vec3f, n: vec3f, ao: f32) -> vec3f { return flCrownAmb(p, n) * ao; }\n';
    if (own.includes('let cc = ipos(I, A.f.xyz);') && own.includes('fn impV(')) {
      own = rep(own, /o\.dl = vec4f\(flSunColor\(\)/, 'o.dl = vec4f(flCrownSun(cc)', 'impSun');
      own = rep(
        own,
        'let c = i.am.w; let lam = i.dl.w; let E = i.dl.rgb;',
        'alb = mix(flCrownAlb(alb), alb, con); let c = i.am.w; let lam = i.dl.w; let E = i.dl.rgb;',
        'impAlb',
      );
    }
    if (own.includes('fn crownVis(I: Inst, p: vec3f'))
      own = rep(own, /v = mix\(v, tKey\(p\) \* far, b\);/, 'v = mix(v, tKey(p) * flCrownOpen(p, far), b);', 'crownFar');
    if (own.includes('let cc = ipos(I, A.f.xyz);'))
      own = rep(
        own,
        /e = mix\(e, far \* tKey\(cc\), b\);/,
        'e = mix(e, vec3f(far.x, flCrownOpen(cc, far.y), flCrownOpen(cc + vec3f(0.0, 4.0, 0.0), far.z)) * tKey(cc), b);',
        'impFar',
      );
    if (ownSun) {
      own = rep(
        own,
        'let E = tSun() * (1.0 - I.e.z * U.e.w);',
        'let E = tSun() * flCrownX(P, U.d.w, U.d.z) * (1.0 - I.e.z * U.e.w);',
        'crownSun',
      );
      own = rep(own, 'let E = tSun();', 'let E = tSun() * flCrownX(cc, U.d.w, U.d.z);', 'impSun');
      own = rep(
        own,
        'e = mix(e, mix(1.0, standVis(I, u * I.e.x), U.c.w) * tKey(cc), b);',
        'e = mix(e, flCrownOpen(cc, mix(1.0, standVis(I, u * I.e.x), U.c.w)) * tKey(cc), b);',
        'impFar',
      );
      own = rep(
        own,
        'alb = alb * mix(tintOf(I, con), vec3f(1.0), isW);',
        'alb = mix(flCrownAlb(alb * mix(tintOf(I, con), vec3f(1.0), isW)), alb * tintOf(I, con), con);',
        'crownAlb',
      );
      own = rep(
        own,
        'let alb = ta.rgb / ta.a;',
        'let alb = mix(flCrownAlb(ta.rgb / ta.a), ta.rgb / ta.a, i.am.w);',
        'impAlb',
      );
      if (own.includes('fn tAir(c: vec3f, p: vec3f) -> vec3f { return flAir(c, p); }'))
        own = rep(
          own,
          'let a1 = tAir(vec3f(0.0), P); let a2 = tAir(vec3f(1.0), P) - a1;',
          'let flq = flAirAt(frame.camPos.xyz, normalize(P - frame.camPos.xyz), max(length(P - frame.camPos.xyz), 1e-3)); let a1 = flq.L; let a2 = flq.T;',
          'air1',
        );
      if (own.includes('fn tAir(c: vec3f, p: vec3f) -> vec3f { return flAir(c, p); }'))
        own = rep(
          own,
          'let a1 = tAir(vec3f(0.0), cc); let T = (tAir(vec3f(1.0), cc) - a1).g;',
          'let flq = flAirAt(frame.camPos.xyz, normalize(cc - frame.camPos.xyz), max(length(cc - frame.camPos.xyz), 1e-3)); let a1 = flq.L; let T = flq.T.g;',
          'air2',
        );
      own = rep(
        own,
        'let am = o.ambient * U.e.x * tCool();',
        'let am = o.ambient * U.e.x * mix(vec3f(1.0), tCool(), 0.4);',
        'barkCool',
      );
      own = rep(
        own,
        'mix(vec3f(1.0), vec3f(1.15, 1.0, 0.7), U.d.z)',
        'mix(vec3f(1.0), vec3f(1.15, 1.0, 0.7), U.d.z * 0.4)',
        'barkWarm',
      );
      own +=
        '\nfn flCrownX(p: vec3f, have: f32, warm: f32) -> vec3f { return flCrownGain(p) / max(have, 0.5) * mix(vec3f(1.0), flP(28).rgb, flP(34).z * saturate(1.0 - warm * 0.6)); }\n';
    } else if (!spliceLog.includes('crownSun') && !spliceLog.includes('impSun'))
      own = rep(own, /flSunColor\(\)/g, '(flSunColor() * flP(21).x)', 'crownAny');
  }
  return head + own;
}
