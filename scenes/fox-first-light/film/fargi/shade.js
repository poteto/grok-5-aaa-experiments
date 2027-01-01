import { N } from './proxy.js';
import { CN } from './trace.js';
import { woodCrowns, woodFloor } from './wood.js';

export const ROWS = 31,
  CR = 22;
export const miss = [];
const f = (v) => (+v).toFixed(3);

function splicer(code, tag) {
  const s = { c: code, bad: [] };
  s.rep = (a, b, opt) => {
    if (typeof a === 'string' ? !s.c.includes(a) : !a.test(s.c)) {
      miss.push(tag + ': ' + String(a).slice(0, 70));
      if (!opt) s.bad.push(a);
      return s;
    }
    s.c = s.c.replace(a, typeof b === 'string' ? () => b : b);
    return s;
  };
  s.done = () => {
    if (s.bad.length) {
      console.warn('[fargi] ' + tag + ' left as it was: ' + s.bad[0]);
      return code;
    }
    return s.c;
  };
  return s;
}

const COMMON = (R) => /* wgsl */ `
fn fgSkyC() -> vec3f { return ${R(1)}.rgb; }
fn fgSunC() -> vec3f { return ${R(2)}.rgb; }
fn fgView() -> f32 { return select(0.0, ${R(0)}.y, ${R(0)}.x > 0.0); }
// the valley's own balance comes in past the near probes
fn fgVale(xz: vec2f) -> f32 { return ${R(13)}.w * smoothstep(120.0, 350.0, length(xz)); }
// where the valley's key takes over from the host's sun
fn fgKW(xz: vec2f) -> f32 { return ${R(0)}.x * step(1e-4, ${R(14)}.w) * smoothstep(160.0, 380.0, length(xz)); }
fn fgInc(x: f32) -> f32 { return ${R(14)}.w * (1.0 - exp(-${R(15)}.x * max(x - ${R(15)}.y, 0.0))); }
// occlusion deepened; every gain laid on the traced light together stays within 0.5-2x
fn fgOcc(e: f32, ref_: f32) -> f32 { return max(pow(clamp(e / ref_, 0.05, 1.0), ${R(12)}.y - 1.0), 0.5); }
`;

const weight = (code, R) =>
  code.includes('fn giW(')
    ? `fn fgW(xz: vec2f) -> f32 { return ${R(0)}.x * (1.0 - giW(xz)); }\n`
    : `fn fgW(xz: vec2f) -> f32 { return ${R(0)}.x * smoothstep(70.0, 100.0, max(abs(xz.x), abs(xz.y))); }\n`;

const R = (i) => `FGU[${i}]`;
const HEAD = (b, code) => /* wgsl */ `
@group(2) @binding(${b}) var<uniform> FGU: array<vec4f, ${ROWS}>;
@group(2) @binding(${b + 1}) var fgT: texture_2d_array<f32>;
${COMMON(R)}${weight(code, R)}
fn fgUV(l: i32, p: vec2f) -> vec2f { let a = FGU[4 + l * 2]; let b = FGU[5 + l * 2]; let d = p - a.xy; return vec2f(dot(d, a.zw), dot(d, b.xy)) * b.z; }
fn fgTap(l: i32, uv: vec2f, fp: f32, k: i32) -> vec4f { return textureSampleLevel(fgT, linearSmp, uv, l + k, max(log2(fp * FGU[5 + l * 2].w), 0.0)); }
// k 0: x sky, y bounced sun, zw lean of the open sky ; k 4: xy lean of the bounced sun, z open sky, w the key let through
fn fgFetch(p: vec2f, fp: f32, k: i32) -> vec4f {
  for (var l = 0; l < 3; l++) {
    let uv = fgUV(l, p); let e = min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y));
    if (e > 0.005) {
      let a = fgTap(l, uv, fp, k);
      if (e > 0.06) { return a; }
      var m = l + 1; var uv2 = fgUV(m, p);
      if (m < 3 && (any(uv2 < vec2f(0.01)) || any(uv2 > vec2f(0.99)))) { m = 3; uv2 = fgUV(3, p); }
      return mix(fgTap(m, uv2, fp, k), a, smoothstep(0.005, 0.06, e));
    }
  }
  return fgTap(3, fgUV(3, p), fp, k);
}
// The faces of the peaks above the valley.
fn fgPeak(p: vec3f) -> f32 { return smoothstep(1850.0, 2050.0, length(p.xz)) * smoothstep(150.0, 200.0, p.y); }
// Relief finer than a cell turns toward or away from the open sky.
fn fgRelief(g: vec4f, nG: vec3f, n: vec3f) -> f32 {
  let b = vec3f(g.z, sqrt(max(1.0 - dot(g.zw, g.zw), 0.01)), g.w);
  let r = (dot(n, b) + 1.0) / max(dot(nG, b) + 1.0, 0.3);
  return clamp(1.0 + (r - 1.0) * FGU[0].w, 0.5, 1.8);
}
`;

export function landLate(code, b) {
  if (!code.includes('var detT') || code.includes('var fgT')) return code;
  const s = splicer(code, 'land');
  const rock = code.includes('var rDone'),
    wood = code.includes('var vS0 = o.sun;');
  s.rep('@fragment fn fs(i: VO) -> GOut {', HEAD(b, code) + '@fragment fn fs(i: VO) -> GOut {');
  s.rep(
    'var o = landSnow(g, gd, v, vis * woodV, ao, K);',
    `var o = landSnow(g, gd, v, vis * woodV, ao, K);
  let fgw = fgW(wp.xz);
  var fgS = vec3f(0.0); var fgB = vec3f(0.0); var fgA = vec3f(0.0); var fgC = vec3f(0.0);
  var fgK = 0.0; var fgV = 0.0; var fgD = 0.0; var fgG = 1.0; var fgP = 0.0;
  if (fgw > 0.0) {
    let gq = fgFetch(wp.xz, fp, 0); let ga = fgFetch(wp.xz, fp, 4);
    let rl = fgRelief(gq, nG0, o.n);
    let vw_ = fgVale(wp.xz) * (1.0 - flAlpW(wp));
    // relief turned toward the sunlit slopes takes more of their light
    let turn_ = clamp(1.0 + dot(o.n.xz - nG0.xz, ga.xy) * FGU[3].w * 2.0, 0.5, 2.0);
    fgG = clamp(fgOcc(gq.x, 0.9) * rl, 0.5, 2.0);
    fgS = flFarSky(wp.xz, fgSkyC()) * mix(1.0, FGU[0].z, vw_) * gq.x * fgG; fgB = mix(flFarSun(wp.xz, fgSunC()), FGU[13].rgb, vw_) * gq.y * turn_;
    fgK = fgKW(wp.xz) * fgw; fgV = ga.w;
    // the faces of the peaks keep their own key and balance
    let pk_ = max(flAlpW(wp), fgPeak(wp));
    fgK *= (1.0 - pk_) * FGU[21].z; fgP = pk_;
    fgS *= mix(1.0, FGU[23].x, pk_); fgB = mix(fgB * mix(vec3f(1.0), FGU[27].rgb, vw_), fgSunC() * gq.y * turn_ * FGU[21].y, pk_);
    let sa = optAlbedo(0.0) * K.z * K.y;
    fgA = fgS * sa; fgC = fgB * sa;
    let ng_ = dot(nG0, FGU[14].xyz);
    fgD = fgInc(ng_ + 1.3 * (dot(o.n, FGU[14].xyz) - ng_)) * smoothstep(-0.05, 0.1, ng_) * fgV;
  }`,
  );
  s.rep(
    'o.sun = flFarHold(o.sun, wp);',
    'o.sun = flFarHold(o.sun, wp) * mix(vec3f(1.0), FGU[24].rgb, fgw * (1.0 - fgP));\n  if (fgK > 0.0) { o.sun = mix(o.sun, FGU[16].rgb * fgD * optAlbedo(0.0) * K.z * FGU[24].w, fgK); }',
  );
  if (wood) woodFloor(s);
  s.rep(
    /var rs = ([^;]*);/,
    (m, a) =>
      `var rs = ${a}; if (fgK > 0.0) { rs = mix(rs, FGU[16].rgb * alb * fgInc(dot(nr, FGU[14].xyz)) * fgV * mix(0.6, 1.0, cav), fgK); }`,
  );
  s.rep(
    /var fsun = ([^;]*);/,
    (m, a) =>
      `var fsun = ${a}; if (fgK > 0.0) { fsun = mix(fsun, FGU[16].rgb * alb * lit * saturate(dot(nG, FGU[14].xyz) * 1.6 + 0.45) * fgV * FGU[16].w, fgK); }`,
    true,
  );
  s.rep(/var ra = \(([^;]*?)\) \* ([^;]*);/, (m, a, c) => `var ra = (${a}) * ${c}; let fgR = alb * cav * FGU[3].x;`);
  s.rep(
    'o.amb = mix(o.amb, ra, rcov);',
    'o.amb = mix(o.amb, ra, rcov); fgA = mix(fgA, fgS * fgR, rcov); fgC = mix(fgC, fgB * fgR, rcov);',
  );
  s.rep(/var famb = ([^;]*);/, (m, a) => `var famb = ${a}; let fgF = alb * depth * FGU[3].y;`);
  s.rep(
    'o.amb = mix(o.amb, famb + o.amb * held, cov * opacity);',
    'o.amb = mix(o.amb, famb + o.amb * held, cov * opacity); fgA = mix(fgA, fgS * fgF + fgA * held, cov * opacity); fgC = mix(fgC, fgB * fgF + fgC * held, cov * opacity);',
  );
  s.rep(
    'o.amb = mix(o.amb, o.amb * ta * 2.2, tr);',
    'o.amb = mix(o.amb, o.amb * ta * 2.2, tr); fgA = mix(fgA, fgA * ta * 2.2, tr); fgC = mix(fgC, fgC * ta * 2.2, tr);',
    true,
  );
  if (rock)
    s.rep(
      'o.sun = sun1 * g1 * warm; o.amb = amb1 * g1 * warm;',
      `o.sun = sun1 * g1 * warm; o.amb = amb1 * g1 * warm;
      // occlusion baked off the dense rock itself, finer than the proxy
      let fgk = clamp(1.0 + (rA.y * 2.0 - 1.0) * rK * FGU[12].z, 0.5, 1.6); fgA *= clamp(fgG * fgk, 0.5, 2.0) / fgG; fgC *= mix(1.0, fgk, 0.5);
      let fgm = clamp(mix(1.0, rAmb * g1, FGU[28].x * k), 0.4, 2.0); fgA *= fgm; fgC *= fgm;`,
    );
  const tail = (a) => `let fla = flLandF(wp.xz); o.amb *= ${a};
  var fgFr = o.amb * 0.8;
  if (fgw > 0.0) {
    // take out the gains the later pass lays over this class of surface
    let isS = cls > 0.75 && cls < 1.5; let nw_ = 1.0 - smoothstep(250.0, 900.0, dist);
    let ca = select(vec3f(1.0), mix(vec3f(1.0), select(flP(97).rgb, flP(95).rgb, isS), nw_), flP(92).x > 0.0);
    let gs = flP(29).rgb * select(vec3f(1.0), flPeakShade(wp, dist), dist > 900.0);
    var fa_ = (fgA + fgC) / max(ca * gs, vec3f(0.05));
    ${rock ? 'let hw_ = saturate(rDone); ' : ''}fa_ = mix(fa_ * mix(1.0, 1.0 - FGU[28].y * saturate(flL), fgP), o.amb, ${rock ? 'mix(FGU[21].x, FGU[30].x, hw_)' : 'FGU[21].x'} * fgP) * mix(vec3f(1.0), FGU[26].rgb, fgP)${rock ? ' * mix(1.0, FGU[30].y, hw_)' : ''};
    o.sun *= mix(vec3f(1.0), FGU[25].rgb, fgP * fgw)${rock ? ' * mix(1.0, FGU[30].z, hw_ * fgw)' : ''};
${wood ? '    if (fgIn > 0.0) { fa_ = o.amb; } else if (fgM0.x >= 0.0) { fa_ *= clamp(o.amb / max(fgM0, vec3f(1e-6)), vec3f(0.0), vec3f(3.0)); }' : ''}
    o.amb = mix(o.amb, fa_, fgw);
    fgFr = o.amb * 0.8;
    if (fgK > 0.0${wood ? ' && fgIn <= 0.0' : ''}) {
      let cd = select(vec3f(1.0), mix(vec3f(1.0), select(flP(96).rgb, flP(94).rgb, isS), nw_), flP(92).x > 0.0);
      let aw_ = flAlpW(wp);
      var gd_ = select(flP(28).rgb * select(vec3f(1.0), flPeakSun(wp, dist), dist > 900.0), flAlpPost(wp), isS || cls > 3.5);
      gd_ *= mix(vec3f(1.0), vec3f(0.9, 1.01, 1.22), flDrainW(dist) * (1.0 - aw_));
      o.sun = mix(o.sun, o.sun / max(cd * gd_, vec3f(0.05)), fgK * (1.0 - aw_));
    }
  }
`;
  const seen = `if (fgView() > 0.0 && fgw > 0.0) { col = (fgS + fgB) * ${code.includes('fn giView(') ? '1.0' : 'fgw'}; fgFr = col; }`;
  if (wood) {
    const md = /if \(VU\[3\]\.x > 0\.0\) \{\s*let mw = mdW/;
    if (md.test(s.c))
      s.rep(md, (m) => 'var fgM0 = vec3f(-1.0); if (VU[3].x > 0.0 && vRd < 340.0) { fgM0 = o.amb; }\n  ' + m);
    else s.rep('var fgIn = 0.0;', 'var fgIn = 0.0; var fgM0 = vec3f(-1.0);');
  }
  s.rep(
    /let fla = flLandF\(wp\.xz\); o\.amb \*= ([^;]*); let col = o\.sun \+ o\.amb;/,
    (m, a) => tail(a) + `  var col = o.sun + o.amb;\n  ${seen}`,
  );
  s.rep('setAmbientFraction(o.amb * 0.8, col);', 'setAmbientFraction(fgFr, col);');
  return s.done();
}

export function rangeCode(code, head, b) {
  const s = splicer(code, 'range');
  s.rep('@fragment fn rfs(i: RVO) -> GOut {', HEAD(b, head) + '@fragment fn rfs(i: RVO) -> GOut {');
  s.rep(
    /var s = sunC \* lit \* mix\(0\.8, 1\.0, ao\)[^;]*;/,
    (m) => `${m}
  let fgw = FGU[0].x; var fgS = vec3f(0.0); var fgB = vec3f(0.0); var fgA = vec3f(0.0); var fgC = vec3f(0.0);
  if (fgw > 0.0) {
    let gq = fgFetch(wp.xz, fp, 0); let ga = fgFetch(wp.xz, fp, 4);
    let rl = fgRelief(gq, normalize(mix(nB, nG, 0.5)), n);
    let turn_ = clamp(1.0 + dot(n.xz - nB.xz, ga.xy) * FGU[3].w * 1.5, 0.5, 2.0);
    fgS = fgSkyC() * FGU[15].z * gq.x * clamp(fgOcc(gq.x, 0.95) * rl, 0.5, 2.0); fgB = fgSunC() * gq.y * turn_ * FGU[17].w;
    // relief finer than a cell, and less of the fill under direct light
    let fm_ = clamp(mix(1.0, fillD / 0.9, FGU[28].z), 0.5, 1.8) * (1.0 - FGU[28].y * saturate(lit));
    fgS *= fm_; fgB *= fm_;
    let sa = optAlbedo(0.0) * FGU[3].z;
    fgA = fgS * sa; fgC = fgB * sa;
  }`,
  );
  s.rep(
    's = mix(s, rs, rc); amb = mix(amb, ra, rc);',
    's = mix(s, rs, rc); amb = mix(amb, ra, rc); fgA = mix(fgA, fgS * alb * FGU[3].x, rc); fgC = mix(fgC, fgB * alb * FGU[3].x, rc);',
  );
  s.rep(
    'amb = mix(amb, amb * wa * (1.6 + 1.2 * t3.z), cov * 0.95);',
    'amb = mix(amb, amb * wa * (1.6 + 1.2 * t3.z), cov * 0.95); fgA = mix(fgA, fgA * wa * (1.6 + 1.2 * t3.z), cov * 0.95); fgC = mix(fgC, fgC * wa * (1.6 + 1.2 * t3.z), cov * 0.95);',
  );
  s.rep(
    'var seen = flWideFade(s * gd + amb * gs, wp, dist, flAlpW(wp) * 0.7);',
    `var fgI = amb * gs;
  if (fgw > 0.0) { fgI = fgA + fgC; }
  if (fgw > 0.0) { fgI = mix(fgI, amb * gs, FGU[21].x) * FGU[26].rgb; s *= FGU[25].rgb; }
  if (fgView() > 0.0) { return gOut(fgS + fgB, staticVelocity(wp), n, 0.6, 0.0); }
  var seen = flWideFade(s * gd + fgI, wp, dist, flAlpW(wp) * 0.7);`,
  );
  return s.done();
}

export function crownLate(code, C) {
  const CA = /fn crownAmb\(p: vec3f, n: vec3f\) -> vec3f \{ return ([^;]*); \}/;
  if (
    !CA.test(code) ||
    code.includes('fn fgCrown(') ||
    !code.includes('fn flLum(') ||
    !code.includes('var<storage, read> twigs')
  )
    return code;
  const vale = code.includes('fn vcRead(');
  const s = splicer(code, 'crowns');
  const T = (i) => `fgRow(${i >= 12 ? i - 8 : i}u)`;
  const g6 = (v) => (+v).toFixed(6);
  s.rep(
    CA,
    (
      m,
      a,
    ) => `fn fgRow(i: u32) -> vec4f { return bitcast<vec4f>(twigs[arrayLength(&twigs) - ${CN * CN * 2 + CR}u + i]); }
${COMMON(T)}${weight(code, T)}
fn fgCQ(xz: vec2f) -> vec2f { let d = xz - vec2f(${f(C.ox)}, ${f(C.oz)}); return vec2f(dot(d, vec2f(${g6(C.ax)}, ${g6(C.az)})), dot(d, vec2f(${g6(C.bx)}, ${g6(C.bz)}))); }
fn fgCell(i: u32, j: u32, k: u32) -> vec4f { return fgRow(${CR}u + (j * ${CN}u + i) * 2u + k); }
fn fgCrownK(xz: vec2f, k: u32) -> vec4f {
  let p = clamp(fgCQ(xz) / ${f(C.c)} - 0.5, vec2f(0.0), vec2f(${f(CN - 1.01)}));
  let c = vec2u(p); let t = fract(p);
  return mix(mix(fgCell(c.x, c.y, k), fgCell(c.x + 1u, c.y, k), t.x), mix(fgCell(c.x, c.y + 1u, k), fgCell(c.x + 1u, c.y + 1u, k), t.x), t.y);
}
fn fgCrown(xz: vec2f) -> vec4f { return fgCrownK(xz, 0u); }
// sky and bounced sun arriving on a crown face turned along n (horizontal)
fn fgCrownGain(xz: vec2f) -> f32 { return ${code.includes('fn flFarEase(') ? `mix(1.0, ${T(2)}.w, flFarEase(xz))` : `${T(2)}.w`}; }
fn fgCrownS(xz: vec2f, e: f32) -> vec3f { return flFarSky(xz, fgSkyC()) * fgCrownGain(xz) * mix(1.0, ${T(0)}.z * ${T(17)}.y, fgVale(xz)) * e * fgOcc(e, 0.45); }
fn fgDir(lean: vec2f, n: vec2f) -> f32 { return clamp(1.0 + dot(n, lean) * 2.0 * ${T(3)}.w, 0.5, 2.0); }
fn fgCrownB(xz: vec2f, e: f32, lean: vec2f, n: vec2f) -> vec3f { return mix(flFarSun(xz, fgSunC()), ${T(13)}.rgb * ${T(17)}.z, fgVale(xz)) * fgCrownGain(xz) * e * fgDir(lean, n); }
fn fgCW(xz: vec2f) -> f32 {
  let q = fgCQ(xz) / ${f(C.c * CN)};
  let e = min(min(q.x, q.y), min(1.0 - q.x, 1.0 - q.y));
  return fgW(xz) * smoothstep(0.0, 0.05, e);
}
fn fgPack(r: vec4f) -> f32 { let q = round(saturate(r * 0.5) * 63.0); return -(1.0 + q.x + q.y * 64.0 + q.z * 4096.0 + min(q.w, 62.0) * 262144.0); }
fn fgUnpack(v: f32) -> vec4f { let q = u32(-v - 1.0 + 0.5); return vec4f(f32(q & 63u), f32((q >> 6u) & 63u), f32((q >> 12u) & 63u), f32((q >> 18u) & 63u)) / 31.5; }
fn crownAmb(p: vec3f, n: vec3f) -> vec3f {
  let w = fgCW(p.xz);
  if (w <= 0.0) { return ${a}; }
  let q = fgCrown(p.xz); let x = fgCrownK(p.xz, 1u);
  let h = saturate((p.y - flLandF(p.xz).x) / 14.0 - 0.25) / 0.6;
  let e = mix(q.xy, q.zw, saturate(h));
  let t = (fgCrownS(p.xz, e.x) + fgCrownB(p.xz, e.y, x.xy, n.xz)) * U.a.z;
  if (w >= 1.0) { return t; }
  return mix(${a}, t, w);
}`,
  );
  if (!code.includes('fn impV(')) return s.done();
  const deep = code.includes('let am = alb * i.am.rgb * flO * (1.0 - flI.y);') ? ' / max(1.0 - flP(72).y, 0.3)' : '';
  if (!vale) {
    const hide = code.includes('fn giDirect(')
      ? ''
      : `if (fgView() > 0.0 && fgW(I.a.xz) > 0.0) { o.dl = vec4f(0.0, 0.0, 0.0, o.dl.w); o.fr = vec4f(0.0, 0.0, 0.0, o.fr.w); o.air = vec4f(0.0, 0.0, 0.0, o.air.w); o.am = vec4f(ambS / U.a.z * 12.0, o.am.w); }`;
    s.rep(
      '  return o;\n}\n@vertex fn vs(',
      `  { let w = fgCW(I.a.xz); if (w > 0.0) { o.am = vec4f(mix(o.am.rgb, ambS * tint * T${deep}, w), o.am.w); } }
  ${hide}
  return o;\n}\n@vertex fn vs(`,
    );
    return s.done();
  }
  const hide = code.includes('fn giDirect(')
    ? ''
    : `if (fgView() > 0.0 && fgW(I.a.xz) > 0.0) { o.dl = vec4f(0.0, 0.0, 0.0, o.dl.w); o.fr = vec4f(0.0, 0.0, 0.0, o.fr.w); o.air = vec4f(0.0, 0.0, 0.0, o.air.w); o.am = vec4f(fgM / U.a.z * 12.0, o.am.w); o.vs1 = vec4f(0.0, 0.0, 0.0, o.vs1.w); o.vs2 = vec4f(fgM / U.a.z, o.vs2.w); }`;
  s.rep(
    /let b = beyond\(cc\);\s*let L = frame\.sunDir\.xyz;/,
    `let b = beyond(cc); let fgk = fgKW(I.a.xz) * fgCW(I.a.xz);
  let L = normalize(mix(frame.sunDir.xyz, ${T(14)}.xyz, fgk));
  var fgX = vec4f(0.0); if (fgk > 0.0) { fgX = fgCrownK(I.a.xz, 1u); }
`,
  );
  s.rep(
    'let ambS = crownAmb(cc,',
    `if (fgk > 0.0) { e = mix(e, select(mix(fgX.z, fgX.w, saturate(u)), 1.0, von > 0.5 && con > 0.5), fgk); }
  let ambS = crownAmb(cc,`,
  );
  s.rep(
    /(let E = tSun\(\)[^;]*\(cc[^;]*);/,
    (m, a) => `${a.replace('let E =', 'let E = mix(')}, ${T(16)}.rgb * PI * ${T(12)}.x, fgk);`,
  );
  s.rep(
    'let amv = o.am.rgb * mix(mix(U.j.z, U.i.y, con) * mix(1.0, flank, 0.4), 0.85, magF) * hold;',
    `let fgw = fgCW(I.a.xz);
  var fgM = vec3f(0.0); var fgSide = 0.0; var fgG0 = vec3f(1.0); var fgG1 = vec3f(1.0);
  if (fgw > 0.0) {
    // the face of the stand that looks out toward the stage
    let face = -normalize(I.a.xz + vec2f(1e-3, 0.0));
    let at = I.a.xz + face * hw * 0.4;
    let q = fgCrown(at); let x = fgCrownK(at, 1u).xy;
    let lo_ = fgCrownS(at, q.x) + fgCrownB(at, q.y, x, face) * ${T(17)}.x;
    let hi_ = fgCrownS(at, q.z) + fgCrownB(at, q.w, x, face) * (2.0 - ${T(17)}.x);
    let m_ = 0.5 * (lo_ + hi_);
    fgM = m_ * U.a.z;
    fgG0 = mix(vec3f(1.0), lo_ / max(m_, vec3f(1e-6)), fgw); fgG1 = mix(vec3f(1.0), hi_ / max(m_, vec3f(1e-6)), fgw);
    // across the card, the flank turned to the lit slopes
    let F_ = vcAxes(I).xz; let R_ = vec2f(-F_.y, F_.x);
    let e = 0.5 * (q.xy + q.zw);
    let ll = flLum(fgCrownS(at, e.x) + fgCrownB(at, e.y, x, normalize(face - R_)));
    let rr = flLum(fgCrownS(at, e.x) + fgCrownB(at, e.y, x, normalize(face + R_)));
    fgSide = clamp((rr - ll) / max(rr + ll, 1e-6) * ${T(12)}.w, -0.5, 0.5) * fgw;
  }
  let amv = mix(o.am.rgb * mix(mix(U.j.z, U.i.y, con) * mix(1.0, flank, 0.4), 0.85, magF), fgM * mix(U.j.z, U.i.y, con) * tint * T${deep}, fgw) * hold;`,
  );
  s.rep(
    'let dlv = o.dl.rgb * mix(mix(U.j.y, U.i.x, con) * flank, 0.7, magF) * hold;',
    'let dlv = o.dl.rgb * mix(mix(mix(U.j.y, U.i.x, con) * flank, 0.7, magF), 1.0, fgk) * hold;',
  );
  s.rep(
    'o.am = vec4f(mix(aml, vec3f(dot(aml, wl)) * cool, max(0.5 * mag, 0.3) * con), o.am.w);',
    'o.am = vec4f(mix(aml, vec3f(dot(aml, wl)) * cool, max(0.5 * mag, 0.3) * con * (1.0 - fgw)), o.am.w);',
  );
  s.rep(
    'o.am = vec4f(o.am.rgb * gT * bodyK * varyN * spG, o.am.w);',
    'o.am = vec4f(o.am.rgb * gT * mix(bodyK, 1.0, fgw) * varyN * spG, o.am.w);',
  );
  s.rep(
    'o.dl = vec4f(o.dl.rgb * gT * bodyK * vkSun() * varyN * spG, o.dl.w);',
    'o.dl = vec4f(o.dl.rgb * gT * mix(bodyK, 1.0, fgk) * vkSun() * varyN * mix(spG, vec3f(1.0), fgk), o.dl.w);',
  );
  s.rep(
    'let T1 = exp(-od1 * mix(1.0, mix(0.7, 0.9, X.spT), X.sp));',
    `let T1 = exp(-od1 * mix(1.0, mix(0.7, 0.9, X.spT), X.sp) * mix(1.0, ${T(15)}.w, fgVale(I.a.xz) * fgw));`,
  );
  s.rep(
    'o.vm = vec4f(mix(1.0, X.s0, ks), mix(1.0, X.s1, ks), load, X.bury * ks);',
    `o.vm = vec4f(mix(vec2f(mix(1.0, X.s0, ks), mix(1.0, X.s1, ks)), fgX.zw, fgk), load * mix(1.0, ${T(1)}.w, fgw * fgVale(I.a.xz)), X.bury * ks);`,
  );
  s.rep(
    'o.vs1 = vec4f(flSunColor() * tWarm() * (VC_SNOWSUN / PI) * 0.85 * T1, 0.4 * ks * X.bury * con);',
    `let fgHue = fgG0 / max(flLum(fgG0), 1e-4);
    o.vs1 = vec4f(mix(flSunColor() * tWarm() * (VC_SNOWSUN / PI), ${T(16)}.rgb * ${T(14)}.w * 1.2, fgk) * 0.85 * T1, select(0.4 * ks * X.bury * con, fgPack(vec4f(flLum(fgG0), flLum(fgG1), fgHue.r, fgHue.b)), fgw > 0.5));`,
  );
  s.rep(
    'o.vs2 = vec4f(skyA * vec3f(0.85, 0.87, 0.9) * T1, con);',
    'o.vs2 = vec4f(mix(skyA, fgM / max(U.a.z, 0.5), fgw) * vec3f(0.85, 0.87, 0.9) * T1, con);',
  );
  s.rep(
    'ownN, f32(X.seed));\n  }\n  return o;',
    `ownN, f32(X.seed));
    if (fgw > 0.5) { o.vn.x = fgSide; o.vn.z = 1.0 / max(hw, 1.0); }
  }
  ${hide}
  return o;`,
  );
  s.rep('let hid = 1.0 - i.vs1.w * (1.0 - hgt * hgt);', 'let hid = 1.0 - max(i.vs1.w, 0.0) * (1.0 - hgt * hgt);');
  s.rep('var vcA = 1.0;', 'var vcA = 1.0; var fgK = vec3f(1.0);');
  s.rep(
    'var sn = i.vm.z * mix(0.4, 1.4, tb.a);',
    `var sn = i.vm.z * mix(0.4, 1.4, tb.a);
    if (i.vs1.w < 0.0) {
      let u_ = fgUnpack(i.vs1.w);
      let hue_ = vec3f(u_.z, (1.0 - 0.2126 * u_.z - 0.0722 * u_.w) / 0.7152, u_.w);
      fgK = max(mix(hue_, 2.0 - hue_, hgt), vec3f(0.3)) * mix(u_.x, u_.y, hgt) * (1.0 + i.vn.x * clamp(i.vc.x * i.vn.z, -1.0, 1.0));
    }`,
  );
  s.rep('+ am * (sky / max(occ, 1e-3))) * tone;', '+ am * fgK * (sky / max(occ, 1e-3))) * tone;');
  s.rep('+ am * hid;', '+ am * fgK * hid;');
  s.rep(
    'col = mix(col, i.vs1.rgb * sun + i.vs2.rgb * sky, saturate(sn));',
    'col = mix(col, i.vs1.rgb * sun + i.vs2.rgb * fgK * sky, saturate(sn));',
  );
  s.rep('if (i.vn.x + i.vn.y > 0.0) {', 'if (select(i.vn.x, 0.0, i.vs1.w < 0.0) + i.vn.y > 0.0) {');
  s.rep(
    'col *= mix(1.0, mix(0.82, 1.25, smoothstep(0.1, 0.9, hgt)) * mix(0.9, 1.12, tb.a), saturate(i.vn.x));',
    'col *= mix(1.0, mix(0.82, 1.25, smoothstep(0.1, 0.9, hgt)) * mix(0.9, 1.12, tb.a), select(saturate(i.vn.x), 0.0, i.vs1.w < 0.0));',
  );
  if (code.includes('fn gvV(')) woodCrowns(s, code, T);
  return s.done();
}

export function snowLate(code) {
  if (!code.includes('fn giPre(') || !code.includes('fn flFarE(') || code.includes('fgSnow')) return code;
  const s = splicer(code, 'snow');
  const carry = (
    v,
    n,
  ) => `{ let fgSnow = flFarW(wp.xz); if (fgSnow > 0.0) { let e_ = flFarE(wp.xz) * vec2f(1.1, 0.4); let r0 = max(mix(skyIrradiance(${n}), skyIrradiance(vec3f(0.0, 1.0, 0.0)), 0.5), vec3f(1e-4));
    ${v} *= mix(vec3f(1.0), clamp(giPre(flFarSky(wp.xz, flFarC0()) * e_.x + flFarSun(wp.xz, flFarC1()) * e_.y, 1.0) / GI_GROUND / r0, vec3f(0.0), vec3f(4.0)), fgSnow); } }`;
  const view = (v, n) =>
    `if (flP(91).w > 0.0 && flFarW(wp.xz) > 0.0) { let e_ = flFarE(wp.xz) * vec2f(1.1, 0.4); return gOut(flFarSky(wp.xz, flFarC0()) * e_.x + flFarSun(wp.xz, flFarC1()) * e_.y, staticVelocity(wp), ${n}, 0.6, ${v}); }`;
  s.rep(/(?:let|var) col = sunL \+ amb[^;]*;/, (m) => view('1.0', 'nD') + carry('amb', 'nD') + '\n  ' + m);
  s.rep('let lc = lo.sun + lo.amb;', carry('lo.amb', 'lo.n') + '\n      let lc = lo.sun + lo.amb;');
  return s.done();
}
