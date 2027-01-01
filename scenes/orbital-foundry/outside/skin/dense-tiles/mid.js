const f = (v) => (+v).toFixed(5);
export const MID = {
  tone: 0.65,
  facet: 1.9,
  odd: 0.125,
  g0: 0.02,
  g1: 0.1,
  g2: 0.24,
  g3: 0.34,
  rest: 0.2,
  fresh: 0.75,
  grp: 0.4,
  groups: 0.6,
  gsize: 0.27,
  roll: 0.5,
  arris: 1.45,
  aw: 0.011,
  shade: 0.8,
  shw: 0.03,
  bevel: 0.6,
  joint: 0.9,
  add: 0.03,
  alb: 1.0,
  occ: 0.8,
  f0: 0.6,
  keep: 0.8,
  bias: -0.32,
  calm: 0.4,
  calmN: 0.8,
  thick: 0.3,
  each: 0.5,
  chip: 1.4,
  chips: 0.45,
};

export function midCode(K, SUB, tune = {}) {
  const U = { ...MID, ...tune },
    c1 = Math.min(1, K),
    m = (v) => f(1 + (v - 1) * c1);
  return /* wgsl */ `
const dm_K = ${f(K)};
fn dm_hold(size: f32, tx: f32) -> f32 { return smoothstep(0.75, 2.0, size / max(tx, 1e-12)); }
fn dm_line(d: f32, w: f32, tx: f32) -> f32 { let t = max(tx, 1e-6); let h = 0.5 * w; return saturate((min(d + 0.5 * t, h) - max(d - 0.5 * t, -h)) / t); }
fn dm_dir(a: f32) -> vec2f { return vec2f(cos(a * 6.2832), sin(a * 6.2832)); }
fn dm_reach(px: f32, fpm: f32) -> f32 { return (1.0 - mk_ss(0.013, 0.022, px)) * (1.0 - mk_ss(0.022, 0.04, fpm)); }
fn dm_reach0(px: f32, fpm: f32) -> f32 { return mix((1.0 - mk_ss(0.0045, 0.009, px)) * (1.0 - mk_ss(0.010, 0.018, fpm)), (1.0 - mk_ss(0.012, 0.018, px)) * (1.0 - mk_ss(0.018, 0.03, fpm)), ${f(c1)}); }
fn dm_calm(fpm: f32) -> f32 { return mix(${m(U.calmN)}, ${m(U.calm)}, mk_ss(0.0006, 0.0018, fpm)); }
fn dm_thick(old: f32, across: f32) -> f32 { return mix(old, across * 6.0 * ${f(U.thick)}, ${f(c1)}); }
const dm_EACH = ${m(U.each)};
const dm_CHIP = ${m(U.chip)};
const dm_CHIPS = ${m(U.chips)};

//                                                                                                  
fn dm_fresh(ctr: vec2f, r: f32, seed: u32) -> f32 {
  let B = vec2f(1.7, 1.5);
  let b = floor(ctr / B);
  let g = skn_r4(skn_h(vec2i(b), seed + 4103u));
  if (g.w > ${f(U.groups)}) { return 0.0; }
  let o = ctr - (b + 0.3 + 0.4 * g.xy) * B;
  let a = dm_dir(g.z);
  let l = vec2f(dot(o, a) * 0.85, dot(o, vec2f(-a.y, a.x)) * 1.15);
  return step(length(l) + (r - 0.5) * 0.18, ${f(U.gsize)} * (0.8 + 0.4 * fract(g.z * 7.3)));
}
//                                                
fn dm_id(id: vec2i, seed: u32) -> vec4f {
  let r = skn_r4(skn_h(id, seed + 4101u));
  let q = skn_r4(skn_h(id, seed + 4102u));
  let odd = step(${f(1 - U.odd)}, r.z);
  let t = dm_dir(r.x) * mix(0.2 + 0.3 * r.y, 1.0 + 0.4 * r.y, odd);
  return vec4f(t, (r.w - 0.5) * (1.0 + odd) + (q.x - 0.5) * 0.6, q.y + q.z - 1.0);
}
fn dm_facet(I: vec4f, aim: vec2f, graze: f32) -> f32 { return mk_ss(0.75, 1.0, length(I.xy)) * mk_ss(-0.6, 0.6, dot(I.xy, aim)) * graze; }
fn dm_tone(I: vec4f, aim: vec2f, graze: f32, fresh: f32) -> f32 {
  let facet = dm_facet(I, aim, graze);
  let st = ${f(U.tone)} * (I.w + 0.4 * dot(I.xy, aim)) + ${f(U.facet)} * facet;
  return mix(st, ${f(U.fresh)} + 0.3 * I.w + 0.3 * ${f(U.facet)} * facet, fresh);
}

fn dm_face(c: SkCtx, s0: SkSurf) -> SkSurf {
  var s = s0;
  if (c.kind != SK_OWN_TILES || ((c.x.user.x >> 22u) & 1u) == 0u || c.tag < ${SUB.near}u || c.tag > ${SUB.cutnear}u) { return s; }
  if (!(c.ldata.y > 0.5 || c.vedge > 1048831.5)) { return s; }
  let la = length(c.dpx); let lb = length(c.dpy);
  let fpm = max(sqrt(la * lb), max(la, lb) / 8.0);
  let px = sqrt(max(abs(dot(cross(c.dpx, c.dpy), c.V)), 1e-10)) * select(1.0, OF.res.y / 1080.0, OF.res.y > 0.0);
  var k = dm_reach(px, fpm);
  if (k <= 0.0) { return s; }
  if (c.tag >= ${SUB.cutfar}u) { let v = max(c.vedge - select(select(0.0, 1048576.0, c.vedge > 1048831.5), 2097152.0, c.vedge > 2097151.5) - 256.0, 0.0); k *= mk_ss(0.05, 0.11, max(v - floor((v + 0.5) / 512.0) * 512.0, 0.0) / 500.0); }
  //                               
  k *= 1.0 - mk_ss(0.6, 0.8, s.rough) * step(s.aux.y, 0.01);
  if (k <= 0.0) { return s; }

  let H = skn_hex(c.q);
  let E = skn_edge(H.o);
  let I = dm_id(H.c, c.seed);
  let q = skn_r4(skn_h(H.c, c.seed + 4104u));
  let fresh = dm_fresh(H.ctr, q.x, c.seed);

  let V2 = vec2f(dot(c.V, c.T), dot(c.V, c.B));
  let up = dot(c.L, c.hn);
  let lit = mk_ss(0.0, 0.15, up);
  let key = normalize(mix(c.V + vec3f(0.0, 0.0, 0.6) + c.hn * 0.3, c.L + c.hn * 0.25, lit));
  let K2 = normalize(mix(normalize(vec2f(dot(key, c.T), dot(key, c.B)) + vec2f(0.05, 0.03)), vec2f(0.6, -0.8), 0.5) + 1e-4);

  //                                                                                         
  let uc = dot(c.L, normalize(c.hn - c.B * (H.o.y * c.scale / skn_R)));
  let graze = mix(${f(U.rest)}, 1.0, mk_ss(${f(U.g0)}, ${f(U.g1)}, uc) * (1.0 - mk_ss(${f(U.g2)}, ${f(U.g3)}, uc)));
  let aim = dm_dir(0.13 + 0.2 * dot(V2, vec2f(0.8, 0.6)));
  let facet = dm_facet(I, aim, graze);
  var st = dm_tone(I, aim, graze, fresh);

  //                                                  
  let o = H.o / (skn_P * 0.5);
  let ax = normalize(mix(K2, I.xy / max(length(I.xy), 1e-3), 0.45) + vec2f(1e-3, 0.0));
  let along = dot(o, ax);
  let x = (along - (q.y - 0.5) * 1.0) / 0.8;
  st += ${f(U.roll)} * ((exp(-x * x) - 0.6) * 1.3 + 0.5 * along) * (0.4 + 0.6 * q.w + 0.8 * facet) * (1.0 - 0.6 * fresh) + ${f(U.grp)} * fresh * dot(o, K2);

  //                                                                                                 
  let fe0 = max(abs(dot(c.gx, E.zw)) + abs(dot(c.gy, E.zw)), 2e-4);
  let hold = dm_hold(0.03, fe0);
  let share = (1.0 - mk_step(E.x, fe0 * 1.5)) * mk_ss(0.004, 0.01, fpm);
  if (share > 0.0) {
    let nb = skn_nb(H.c, i32(E.y));
    st = mix(st, dm_tone(dm_id(nb, c.seed), aim, graze, dm_fresh(skn_ctr(nb), skn_r4(skn_h(nb, c.seed + 4104u)).x, c.seed)), share);
  }
  if (hold > 0.0 && E.x < 0.07) {
    let R = dt_round(H.o, 0.024);
    let d = max(R.x, 0.0);
    let near = mix(0.6, 1.0, mk_ss(0.0006, 0.002, fpm));
    var lo = 0.0; var hi = 0.0;
    for (var j = 0; j < 3; j++) {
      var n = vec2f(0.8660254, 0.5);
      if (j == 1) { n = vec2f(0.0, 1.0); } else if (j == 2) { n = vec2f(-0.8660254, 0.5); }
      let a = dot(H.o, n);
      let dj = skn_P * 0.5 - abs(a);
      if (dj > 0.07) { continue; }
      let en = select(n, -n, a < 0.0);
      let nb = skn_nb(H.c, select(j, j + 3, a < 0.0));
      let J = dm_id(nb, c.seed);
      let e0 = en * skn_P * 0.5;
      let stp = (J.z + dot(J.xy, -e0) * 6.0) - (I.z + dot(I.xy, e0) * 6.0);
      let fe = max(abs(dot(c.gx, en)) + abs(dot(c.gy, en)), 2e-4);
      let face = dot(en, K2);
      let toward = mk_ss(-0.2, 0.6, face);
      let away = mk_ss(-0.2, 0.6, -face);
      let er = skn_r4(skn_h(vec2i(round((H.ctr + e0) * 40.0)), c.seed + 4106u));
      let al = abs(dot(H.o, vec2f(-en.y, en.x))) / (skn_P * 0.2887);
      let ends = 1.0 - mk_ss(0.75, 1.25, al);
      let shw = min(clamp(stp, 0.0, 1.5) * ${f(U.shw)} * toward, 0.045);
      let shd = mk_step(shw - dj, max(fe, 0.004 + shw * 0.5)) * mk_ss(0.0, 0.01, shw) * ends;
      let bw2 = 0.018;
      lo = max(lo, max(${f(U.shade)} * shd, ${f(U.bevel)} * dm_line(dj - bw2 * 0.5 - 0.002, bw2, fe) * away * (0.5 + 0.5 * er.y) * ends));
      //                                                              
      let wj = mk_ss(0.3, 0.9, dot(en, R.yz));
      let aw = ${f(U.aw)} * (0.7 + 0.8 * saturate(0.4 - stp)) * near;
      let ar = dm_line(d - aw * 0.5 - 0.001, aw, fe) * mix(1.0, 1.3 - 0.8 * saturate(d / aw), 1.0 - mk_ss(0.3, 1.0, fe / aw));
      let run = 0.5 + 0.8 * er.x * (1.0 - 0.4 * min(al * al, 1.0));
      let nf = max(fresh, dm_fresh(skn_ctr(nb), skn_r4(skn_h(nb, c.seed + 4104u)).x, c.seed));
      let jw = 0.008;
      hi = max(hi, wj * (${f(U.arris)} * ar * toward * saturate(0.6 - stp * 0.8) * run * (1.0 - shd) + ${f(U.joint)} * dm_line(d - jw * 0.5, jw, fe) * nf * (0.6 + 0.6 * er.z)));
    }
    st += (hi - lo) * hold;
  }
  st = (st + ${f(U.bias)}) * dm_K * k;
  st = 3.0 * st / sqrt(9.0 + st * st);
  let lift = clamp(skn_lift, 1.0, 4.0);
  // added reflectance keeps some of the glaze's own variation
  let glaze = clamp(sqrt(s0.albedo.g / (0.008 * lift)), 0.6, 1.6);
  s.albedo = s.albedo * exp2(st * ${f(U.alb)}) + vec3f(0.95, 0.98, 1.06) * ${f(U.add)} * max(st, 0.0) * lift * glaze;
  s.occl *= exp2(st * ${f(U.occ)});
  s.f0 *= max(0.3, 1.0 + ${f(U.f0)} * st);
  s.keep = clamp(s.keep * max(0.3, 1.0 + ${f(U.keep)} * st), 0.0, 0.99);
  s.rough = clamp(s.rough - 0.04 * fresh * k - 0.03 * facet * k, 0.12, max(s.rough, 0.5));
  return s;
}
`;
}
