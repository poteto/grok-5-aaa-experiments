const swap = (s, a, b) => {
  if (!s.includes(a)) throw new Error('reflections: unfamiliar shader near ' + a);
  return s.replace(a, () => b);
};
const cut = (s, a, b, mid) => {
  const i = s.indexOf(a),
    j = i < 0 ? -1 : s.indexOf(b, i);
  if (j < 0) throw new Error('reflections: unfamiliar shader near ' + a);
  return s.slice(0, i) + mid + s.slice(j);
};

const BODY = /* wgsl */ `// indirect specular, traced through the room
  let fe = envBRDF(f0, rough, nv);
  let q1 = 1.0 - nv;
  let so = saturate(pow(nv + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao);
  var sh = vec3f(0.0); var amb = fe * E; var keep = 1.0;
  if (R.on.x > 0.5 && isFloor > 0.5) {
    let mr = clamp(M.p4.w, 0.3, 0.9); let fr = clamp((mr + (rough - mr) * U.curve.x) * U.lobe.z, 0.25, 1.0);
    let al = fr * fr;
    let up = vec3f(0.0, 1.0, 0.0);
    let lean = (gn - up) * U.lobe2.z + (n - gn) * U.lobe2.x;
    let fn_ = normalize(up + clamp(vec3f(lean.x, 0.0, lean.z), vec3f(-0.15), vec3f(0.15)));
    let rf = rfFloor(i.p, fn_, v, al);
    let tone = clamp(vkLuma(alb) / max(M.p4.z, 0.02), 0.3, 2.0);
    let board = exp(0.6 * tanh(log(tone) * U.lobe2.y / 0.6));
    sh = rf.win * param_sky() * U.lobe.x * rf_sheen() * param_sheen();
    let e0 = max(vkLuma(Eraw), 1e-8); let s0 = max(vkLuma(sh), 1e-9) / 0.4;
    sh *= max(iCurveL(e0 + s0) - iCurveL(e0), 0.0) / s0;
    sh *= board * ao * kd;
    let g1 = 1.0 - max(dot(fn_, v), 0.02);
    var broad = tone; var bwear = 0.0;
    if (M.p1.x > 0.5 && M.p1.y < 0.5) {
      broad = clamp(vkLuma(textureSampleGrad(tC, sClamp, i.uv.xy, dpx * 24.0, dpy * 24.0).rgb * M.alb.rgb * i.col.rgb * param_albedo()) / max(M.p4.z, 0.02), 0.3, 2.0);
      let br = clamp(textureSampleGrad(tD, sClamp, i.uv.xy, dpx * 24.0, dpy * 24.0).x * M.p0.x * param_roughness(), 0.05, 1.0);
      bwear = clamp((mr + (br - mr) * U.curve.x) * U.lobe.z, 0.25, 1.0) - mr * U.lobe.z;
    }
    let fine = clamp(tone / broad, 0.5, 2.0);
    let wear = clamp(exp2(-(mix(fr - mr * U.lobe.z, bwear, 0.5)) * rf_wear()), 0.6, 1.5);
    let fR = min((rf_gloss() + rf_graze() * g1 * g1 * g1) * wear, 0.75);
    let lm = max(vkLuma(R.mean.rgb), 1e-6); let lr_ = max(vkLuma(rf.room), 1e-7);
    let rc = max(mix(vec3f(lr_), rf.room, rf_sat()), vec3f(0.0)) * clamp(pow(lr_ / lm, rf_contrast()), 0.4, 2.5);
    let lvl = clamp(vkLuma(E) / max(relief, 0.5) * M.p4.z / lm, 0.2, 4.0);
    let rl1 = clamp(relief, 0.5, 2.0);
    let grain = pow(fine, rf_grain()) * pow(broad, rf_tone()) * pow(rl1, rf_relief());
    amb = fR * (rc * mix(1.0, lvl, rf_anchor()) * rf_gain() * grain + rf.sky * param_sky() * param_sheen() * grain * mix(1.0, board, rf_skyBoard())) * ao / max(so, 0.3);
    keep = (1.0 - fR * rf_keep()) * pow(fine, rf_grainD()) * pow(rl1, rf_reliefD());
  } else if (R.on.x > 0.5 && abs(i.p.z) < 4.5 && abs(i.p.x) < 3.7 && M.p2.w < 0.5 && i.p.y < 2.6) {
    let worn = M.p4.x * smoothstep(0.35, 0.8, gn.y) * (0.25 + 0.75 * (1.0 - smoothstep(0.5, 0.72, rough)));
    let gl = max(max(worn, 1.0 - smoothstep(0.55, 0.75, rough)), metal) * step(0.012, M.p1.w + metal) * smoothstep(-0.6, -0.2, gn.y);
    if (gl > 0.001) {
      let rn = normalize(mix(n, gn, 0.25 + 0.25 * M.p4.x));
      var r = reflect(-v, rn); let rg_ = dot(r, gn); if (rg_ < 0.02) { r = normalize(r + gn * (0.02 - rg_)); }
      let fr = clamp(rough * 0.7, 0.12, 1.0);
      let w = rfOpenings(i.p, rn, v, r, fr * fr, f0, L3);
      sh = w * mix(1.0, rf_worn(), worn) * param_sky() * rf_other() * U.lobe.y * param_sheen() * kd * ao * gl * tk;
    }
    let flat_ = smoothstep(0.6, 0.85, gn.y) * step(0.012, M.p1.w + metal) * step(0.35, i.p.y) * step(i.p.y, 1.3);
    if (flat_ > 0.001) {
      let tt = rfTop(i.p);
      let wT = tt.a * flat_ * mix(0.6, 1.0, 1.0 - smoothstep(0.5, 0.85, rough));
      let fT = rf_topGloss() * (0.5 + 0.5 * q1 * q1) * wT;
      var tr = fT * tt.rgb * rf_topGain();
      let tl = vkLuma(tr); let cap = 0.5 * max(vkLuma(E), U.misc.x);
      tr *= 1.0 / (1.0 + tl / cap);
      let tw = clamp(vkLuma(alb) / max(M.p4.z, 0.02), 0.6, 1.5);
      amb = mix(amb, vec3f(0.0), wT) + tr * ao * param_sheen() * clamp(relief, 0.6, 1.5) * tw;
      keep = 1.0 - fT * rf_topKeep();
    }
  }
`;

const PRE = /* wgsl */ `var spill = vec3f(0.0);
  if (R.on.x > 0.5) {
    let gw = vec4f(rf_key(), rf_fillN(), rf_fillS(), rf_door());
    let d0 = L0 * vec4f(vkLuma(U.src[0].rgb), vkLuma(U.src[1].rgb), vkLuma(U.src[2].rgb), vkLuma(U.src[3].rgb));
    let b0 = L1.xyz * vec3f(vkLuma(U.src[0].rgb), vkLuma(U.src[1].rgb), vkLuma(U.src[2].rgb));
    let dk = dot(d0, gw) / max(dot(d0, vec4f(1.0)), 1e-9);
    let bk = dot(b0, gw.xyz) / max(dot(b0, vec3f(1.0)), 1e-9);
    Ed *= dk * rf_direct();
    Ed *= clamp(pow(max(vkLuma(Ed), 1e-8) / (U.misc.x * 1.2), rf_fall()), 0.6, 2.2);
    let wc = mix(vec3f(1.0), vec3f(1.45, 0.93, 0.5), rf_warm());
    var sp = 0.0; if (abs(i.p.z) < 4.5) { sp = rfSpill(i.p, n) * rf_spill(); sp = sp / (1.0 + sp * 25.0); }
    spill = vec3f(1.75, 0.87, 0.3) * sp * vkLuma(frame.sunColor) * param_sun() * param_bounce();
    let bt = mix(vec3f(1.0), vec3f(1.12, 0.98, 0.84), rf_bounceWarm());
    Ei = max(Ei - Es * rb, vec3f(0.0)) * bk * rf_bounce() * bt + Es * rb * rf_sunBounce() * wc + spill;
  }
`;

const POST = /* wgsl */ `if (R.on.x > 0.5) {
    //
    let rk = pow(clamp(relief, 0.5, 2.0), rf_form());
    let ck = mix(1.0, clamp(slT.y, 0.3, 1.0), rf_cast()) * pow(clamp(slT.z, 0.3, 1.0), rf_seat());
    //
    ind += diff * spill * tk * ki * ao * (1.0 - min(keep, 1.0));
    ind *= rk * ck * rf_level();
  }
  `;

export function hook(code, lib) {
  let s = cut(code, '// Share of a soft lobe', 'fn iBoards(', lib + '\n');
  s = cut(s, '// indirect\n', 'let spec = (amb + sh) * so;', BODY);
  s = swap(s, 'var ind = diff * E * (1.0 - fe) * ao + spec;', 'var ind = diff * E * (1.0 - fe) * ao * keep + spec;');
  s = swap(s, 'let isFloor = M.p3.w', PRE + 'let isFloor = M.p3.w');
  s = swap(
    s,
    'let E = iCurve(Eraw);',
    'let E = iCurve(Eraw) * clamp(pow(max(vkLuma(Eraw), 1e-8) / (U.misc.x * U.misc.y), rf_curve()), rf_toe(), 1.8);',
  );
  s = swap(s, 'var col = direct + ind + M.p3.rgb;', POST + 'var col = direct + ind + M.p3.rgb;');
  return s;
}
