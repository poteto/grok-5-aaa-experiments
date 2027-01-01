const IS_WOOD = `fn fgWood(i: u32) -> bool { if (i < GV_N0 || U.gv0.x < 0.5) { return false; } return twigs[GV_BASE + (i - GV_N0) * 4u + 2u].z != 0u; }
fn fgHigh(p: vec3f) -> bool { return length(p.xz) > 1900.0 && p.y > 130.0; }
var<private> fgIn: bool = false;
var<private> fgHost: bool = false;
`;

export function woodCrowns(s, code, T) {
  const host = code.includes('fn flAmb0F(');
  const all = (a, b) =>
    s.rep(new RegExp(typeof a === 'string' ? a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : a.source, 'g'), b);
  s.rep('fn crownAmb(p: vec3f, n: vec3f) -> vec3f {\n', IS_WOOD + 'fn crownAmb(p: vec3f, n: vec3f) -> vec3f {\n');
  s.rep(
    /let w = fgCW\(p\.xz\);\s*if \(w <= 0\.0\) \{ return ([^;]*); \}/,
    (m, a) => `if (fgIn) { if (fgHost) { return ${a}; } return vec3f(0.0); }
  let w = fgCW(p.xz);
  if (w <= 0.0) { return ${a}; }`,
  );
  s.rep('let fgk = fgKW(I.a.xz) * fgCW(I.a.xz);', 'let fgk = select(fgKW(I.a.xz) * fgCW(I.a.xz), 0.0, fgIn);');
  s.rep('let fgw = fgCW(I.a.xz);', 'let fgw = select(fgCW(I.a.xz), 0.0, fgIn);');
  if (host) {
    s.rep(/let fw = flFarOn\(\);/g, 'let fw = select(flFarOn(), 0.0, fgHost);');
    s.rep('let gw = flFarAny(p.xz);', 'let gw = select(flFarAny(p.xz), giW(p.xz), fgHost);');
  }
  const enter = `fgIn = fgWood(draws[ii].i) || fgHigh(insts[draws[ii].i].a.xyz); fgHost = fgIn && ${host ? `max(${T(19)}.z, ${T(21)}.x)` : '0.0'} > 0.0;`;
  s.rep(
    /(fn gvV\(vi: u32, ii: u32, lit: bool\) -> IO \{\s*)var o = (\w+)\(vi, ii, lit\);/,
    (m, a, v) => `${a}${enter}
  var o = ${v}(vi, ii, lit); fgHost = false;
  if (fgIn && lit && !fgWood(draws[ii].i)) { o = fgHighV(o, draws[ii].i); }`,
  );
  if (code.includes('if (dot(normalize(gto + vec2f(1e-4, 0.0)), F) < 0.5) { return o; }'))
    s.rep(
      'if (dot(normalize(gto + vec2f(1e-4, 0.0)), F) < 0.5) { return o; }',
      'if (dot(normalize(gto + vec2f(1e-4, 0.0)), F) < 0.5) { if (lit) { o = fgHighV(o, Dr.i); } return o; }',
    );
  s.rep(
    /(o\.vc = vec4f\(select\(0\.5, dot\(mb\.xyz, visW\(I\)\)[^;]*;)\s*return o;/,
    (m, a) => `${a}
  o.vg = vec4f(1.0); o.vm.w = 0.0;
  return fgWoodV(o, P, F, hd3.x, true);`,
  );
  if (code.includes('fn gwV(')) {
    s.rep(
      /(fn gwV\(vi: u32, ii: u32, lit: bool\) -> IO \{\s*)var o = (\w+)\(vi & 3u, ii, lit\);/,
      (m, a, v) => `${a}${enter}
  var o = ${v}(vi & 3u, ii, lit); fgHost = false;`,
    );
    s.rep(
      /(o\.vc = vec4f\(select\(0\.5, dot\(mb\.xyz, visW\(I\)\)[^;]*;)\s*\}\s*return o;/,
      (m, a) => `${a}
  o.vg = vec4f(1.0); o.vm.w = 0.0;
  o = fgWoodV(o, foot, -hv, hd3.x, true);
  }
  return o;`,
    );
  }
  s.rep(
    'fn gvV(',
    `fn fgWoodV(o0: IO, P: vec3f, F: vec2f, far_: f32, own: bool) -> IO {
  var o = o0;
  let fw_ = fgCW(P.xz);
  if (fw_ > 0.0) {
    let K0 = ${T(18)}; let K1 = ${T(19)}; let K2 = ${T(20)}; let K4 = ${T(22)}; let K9 = ${T(29)};
    let face = -F; let at = P.xz + face * 8.0;
    let q = fgCrown(at); let x = fgCrownK(at, 1u);
    let Tt = clamp(o.air.w, 0.03, 1.0);
    let lv_ = select(flLum(${T(26)}.rgb), ${T(23)}.w, own);
    let dbg = fgView() > 0.0;
    // direct sun: back to the level the crowns were lit for, placed where the traced key lands
    let undo = mix(vec3f(1.0), K0.rgb, fw_) * K2.z * lv_;
    let kw = select(0.0, K0.w * fgKW(P.xz) * fw_, own);
    let seen = saturate(x.w); let on_ = select(1.0, 0.0, dbg);
    o.dl = vec4f(o.dl.rgb * undo, mix(o.dl.w, seen, kw));
    o.fr = vec4f(o.fr.rgb * undo * on_, mix(o.fr.w, seen, kw));
    o.vs1 = vec4f(o.vs1.rgb * undo * on_, o.vs1.w * (1.0 - kw));
    o.vm = vec4f(mix(o.vm.xy, x.zw, kw), o.vm.z, select(o.vm.w, kw, own));
    // indirect: sky and bounced sun low and high in the canopy
    let sc = flFarSky(at, fgSkyC()) * select(K9.x, K1.x, own); let bc = ${T(13)}.rgb * ${T(27)}.rgb * select(K9.y, K1.y, own);
    let e0 = K2.x * clamp(pow(max(q.x, 0.02) / K2.x, K1.w), 0.5, 2.0);
    let e1 = K2.x * clamp(pow(max(q.z, 0.02) / K2.x, K1.w), 0.5, 2.0);
    let d0 = fgDir(x.xy, face);
    let lo_ = sc * e0 + bc * q.y * d0; let hi_ = sc * e1 + bc * q.w * d0;
    let m_ = 0.5 * (lo_ + hi_);
    let keep = select(select(max(K1.z, ${T(21)}.x), K1.z, own), 0.0, dbg);
    let held = mix(Tt, max(Tt, 0.45), 0.6 * smoothstep(700.0, 1800.0, far_));
    let amb = m_ * U.a.z * U.i.y * held;
    o.am = vec4f(mix(o.am.rgb, mix(amb, o.am.rgb, keep) * lv_, fw_), o.am.w);
    o.vs2 = vec4f(mix(o.vs2.rgb, mix(m_ * vec3f(0.85, 0.87, 0.9) * Tt, o.vs2.rgb, keep) * lv_, fw_), o.vs2.w);
    if (own) { o.vg = vec4f(mix(vec3f(1.0), clamp(lo_ / max(m_, vec3f(1e-6)), vec3f(0.5), vec3f(2.0)), fw_ * (1.0 - keep)), mix(1.0, K4.w, fw_)); }
    o.air = vec4f(o.air.rgb * mix(1.0, K2.w * mix(1.0, ${T(28)}.w, smoothstep(600.0, 1600.0, far_)), fw_) * lv_, o.air.w);
    if (dbg) { let g_ = m_ * ${T(25)}.w; o.am = vec4f(g_ * 6.0, o.am.w); o.vs2 = vec4f(g_ * 0.5, o.vs2.w); o.air = vec4f(0.0, 0.0, 0.0, o.air.w); }
  }
  return o;
}
fn fgHighV(o: IO, i: u32) -> IO { let p = insts[i].a.xyz; return fgWoodV(o, p, normalize(p.xz + vec2f(1e-3, 0.0)), length(p.xz), false); }
fn gvV(`,
  );
  all(
    /let mean = max\((i\.dl\.w[^;]*?), (0\.6 \* U\.gv7\.w[^;]*)\);/,
    (m, a, b) => `let mean = max(${a}, ${b} * (1.0 - i.vm.w));`,
  );
  all(
    /let massK = ([^;]*);/,
    (m, a) => `let massK = mix(1.0, ${a}, i.vg.w);
  let fgG_ = mix(i.vg.rgb, 2.0 - i.vg.rgb, smoothstep(0.0, 1.0, r.up));`,
  );
  all('alb * i.am.rgb * sky * massK', 'alb * i.am.rgb * fgG_ * sky * massK');
  all(
    /(let gold = [^;]*?max\()(mix\(saturate\(i\.fr\.w\)[^;]*?), (max\(saturate\(i\.fr\.w\), 0\.55\)), r\.hm\), 0\.8 \* lift\)/,
    (m, a, b, c) => `${a}${b}, ${c}, r.hm * (1.0 - i.vm.w)), 0.8 * lift * (1.0 - i.vm.w))`,
  );
  all('i.vs1.rgb * min(sun, 1.2) * 0.8 + i.vs2.rgb * sky', 'i.vs1.rgb * min(sun, 1.2) * 0.8 + i.vs2.rgb * fgG_ * sky');
  return s;
}

export function woodFloor(s) {
  s.rep(
    'var vS0 = o.sun; var vA0 = o.amb;',
    `var fgIn = 0.0;
  if (fgw > 0.0) {
    let nw_ = 1.0 - smoothstep(250.0, 900.0, dist);
    let lv_ = FGU[23].w * FGU[29].z;
    // in the wide shots the land beside the reshaped floor takes the same light
    let fw_ = max(vW, saturate(VU[3].x) * FGU[27].w * (1.0 - fgP));
    if (fw_ > 0.0) {
      fgIn = fgw * fw_;
      let ca = select(vec3f(1.0), mix(vec3f(1.0), flP(95).rgb, nw_), flP(92).x > 0.0);
      let fla0 = mix(1.0, flLandF(wp.xz).w * 0.6 + 0.4, flP(2).z) * flP(25).y;
      let pre = max(ca * flP(29).rgb * select(vec3f(1.0), flPeakShade(wp, dist), dist > 900.0) * fla0, vec3f(0.05));
      let sa = optAlbedo(0.0) * K.z * K.y * FGU[21].w;
      o.amb = mix(o.amb, mix((fgS * FGU[22].x + fgB * FGU[22].y) * sa / pre, o.amb, FGU[23].z) * lv_, fgIn);
      o.sun *= mix(1.0, FGU[23].w * FGU[26].w, fgIn);
      if (fgK > 0.0) {
        let cd = select(vec3f(1.0), mix(vec3f(1.0), flP(94).rgb, nw_), flP(92).x > 0.0);
        let gd_ = flP(28).rgb * mix(vec3f(1.0), vec3f(0.9, 1.01, 1.22), flDrainW(dist) * (1.0 - flAlpW(wp)));
        o.sun = mix(o.sun, o.sun / max(cd * gd_, vec3f(0.05)), fgK * (1.0 - flAlpW(wp)));
      }
    }
  }
  var vS0 = o.sun; var vA0 = o.amb;`,
  );
  s.rep(
    /o\.amb \*= \(1\.0 - (0\.3 \* saturate\(vC\.y\)[^;]*?)\) \* \(1\.0 - (0\.2 \* ts)\);/,
    (m, a, b) => `o.amb *= (1.0 - ${a} * (1.0 - fgIn)) * (1.0 - ${b} * (1.0 - fgIn));`,
    true,
  );
  s.rep(
    /let vs_ = tint \* 1\.5 \/ PI \* E \* vis \* lit \* facing/,
    'let vs_ = mix(tint * 1.5 / PI * E * vis, tint * 1.5 * FGU[16].rgb * fgV, fgK) * lit * facing',
    true,
  );
  s.rep(
    /(let kk = exp2\(clamp\(log2\(need \/ b1\), -3\.0, 4\.0\))/,
    (m, a) => `${a} * mix(1.0, FGU[22].z, fgIn)`,
    true,
  );
}
