import { hmOn, hmCost } from '../x13hm-q.js';
hmCost('more-tiles', { wide: 0.15, '*': 0 });
const f = (v) => (+v).toFixed(5);
const TUNE = {
  reach: 2.2,
  hold: 2,
  sharp: 0.6,
  k: 0.08,
  arris: 0.2,
  aw: 0.2,
  facet: 0.15,
  tone: 0.15,
  each: 0.4,
  drift: 0.45,
  grain: 0.15,
  gs: 0.04,
  rough: 0.12,
  joint: 0.7,
  jw: 0.008,
  jv: 1,
  knot: 0.6,
  kr: 0.012,
  pits: 0.3,
  pitA: 1.3,
  rub: 0.25,
  rubA: 0.8,
  bias: -0.25,
  more: 1,
  dr: 0.25,
  felt: 0.8,
  feltG: 0,
  add: 0.035,
};
function edits() {
  const U = TUNE;
  const W = 'x13hm_w(px)';
  const body = `
//                                                        
fn x13hm_w(px: f32) -> f32 { return x13hm_q() * mk_ss(0.0008, 0.0016, px); }
fn x13hm_c(c: vec2f, s: u32) -> vec4f {
  let i = bitcast<vec2u>(vec2i(c));
  return unpack4x8unorm(mk_pcg((i.x * 1597334677u) ^ (i.y * 3812015801u) ^ s));
}
//                                                         
fn x13hm_face(c: SkCtx, H: SknHex, E: vec4f, K2: vec2f, fpm: f32, px: f32) -> vec2f {
  let sd = skn_h(H.c, c.seed + 5201u); let r = skn_r4(sd); let r2 = skn_r4(sd + 77u);
  let o = H.o / (skn_P * 0.5);
  let d = dm_dir(r.x);
  let l = vec2f(dot(H.o, d), dot(H.o, vec2f(-d.y, d.x)));
  //                                                      
  var st = ${f(U.each)} * (r.y * 2.0 - 1.0) + ${f(U.drift)} * dot(o, d) * (0.4 + r2.x);
  //                                                              
  let gv = dm_hold(${f(U.gs * 1.5)}, fpm);
  if (gv > 0.0) {
    let g = skn_nd(l / ${f(U.gs)}, sd & 0xffffu);
    st += ${f(U.grain)} * gv * (0.25 + 1.5 * r2.y * r2.y) * g.x;
  }
  let m = l - (r2.zw - 0.5) * 0.08;
  if (r.z < ${f(U.pits)}) {
    let e = dot(m, m) / 0.0036;
    let pv = dm_hold(0.02, fpm);
    if (e < 1.0 && pv > 0.0) {
      let g = l / 0.04; let cc = floor(g); let p = x13hm_c(cc, sd);
      let rad = 0.005 + 0.008 * p.z * p.z;
      var q = (g - cc - 0.5 - (p.xy - 0.5) * 0.3) * 0.04;
      q = vec2f(q.x + (p.y - 0.5) * q.y, q.y * (1.0 + 0.6 * p.x));
      let dist = length(q) + 0.25 * max(q.x, 0.0);
      st -= ${f(U.pitA)} * pv * step(p.w, 0.9 * (1.0 - e)) * mk_step(rad - dist, max(fpm, rad * 0.6)) * (0.6 + 0.4 * saturate(1.0 - dist / rad));
    }
  } else if (r.z < ${f(U.pits + U.rub)}) {
    let u = m.x / (0.06 + 0.04 * r2.x);
    let y = m.y + 2.0 * m.x * m.x;
    if (abs(u) < 1.0 && abs(y) < 0.05) {
      let brk = mk_ss(-0.3, 0.4, sin(m.x * 70.0 + r.w * 6.28) * 0.6 + sin(m.x * 130.0 + r2.y * 6.28) * 0.4);
      st += ${f(U.rubA)} * (1.0 - mk_ss(0.3, 1.0, abs(u))) * dm_line(y, 0.016 + 0.012 * r2.y, max(fpm, 0.008)) * (0.4 + 0.6 * brk) * dm_hold(0.03, fpm);
    }
  }
  st *= mk_ss(0.0, 0.02, E.x);
  //                                                                       
  var j = 0.0;
  for (var i = 0; i < 3; i++) {
    var n = vec2f(0.8660254, 0.5);
    if (i == 1) { n = vec2f(0.0, 1.0); } else if (i == 2) { n = vec2f(-0.8660254, 0.5); }
    let a = dot(H.o, n); let dj = skn_P * 0.5 - abs(a);
    let fe = max(abs(dot(c.gx, n)) + abs(dot(c.gy, n)), 2e-4);
    if (dj > fe + 0.02) { continue; }
    let en = select(n, -n, a < 0.0); let t = vec2f(-n.y, n.x);
    let al = dot(H.o, t);
    let mid = H.ctr + en * skn_P * 0.5;
    let er = x13hm_c(round(mid * 40.0), c.seed + 5301u);
    let seg = mk_step(skn_P * 0.2887 - abs(al), max(abs(dot(c.gx, t)) + abs(dot(c.gy, t)), 2e-4));
    let w = max(${f(U.jw)} * (0.7 + 0.6 * er.y), fe * 0.6);
    let cv = dm_line(dj, w * 2.0, fe) * sqrt(${f(U.jw)} / w) * seg * dm_hold(0.06, fe);
    let tuft = (sin(al * 160.0 + er.z * 6.28) * 0.6 + sin(al * 290.0 + er.w * 6.28) * 0.4) * dm_hold(0.04, fpm);
    j = max(j, cv * max(0.0, 1.0 + ${f(U.jv)} * ((er.x - 0.5) * 1.4 + 0.5 * tuft)));
  }
  //                                     
  let cp = dm_dir(round(atan2(H.o.y, H.o.x) / 1.0471976) / 6.0) * skn_P * 0.57735;
  let kr = max(${f(U.kr)}, fpm * 0.7);
  let kn = (1.0 - mk_ss(kr * 0.4, kr * 1.2, length(H.o - cp))) * (${f(U.kr)} / kr) * (0.5 + x13hm_c(round((H.ctr + cp) * 40.0), c.seed + 5302u).x);
  return vec2f(st + ${f(U.bias)}, ${f(U.joint)} * j + ${f(U.knot)} * kn);
}
fn x13hm_felt(uv: vec2f, fp: f32, fib: f32, swl: f32) -> f32 {
  let w = x13hm_w(fp);
  if (w <= 0.0) { return 1.0; }
  let t = (mk_vn(vec2f(uv.x / 0.03, uv.y / 0.01), 5310u) - 0.5) * dm_hold(0.04, fp);
  return exp2(w * (${f(U.felt)} * (t * 1.5 + fib + swl) + ${f(U.feltG)}));
}
`;
  const M = (a, b) => `mix(${f(a)}, ${f(a * b)}, ${W})`;
  return [
    [
      'fn x13hm_q() -> f32 { return saturate(tx_qRelief()); }\n',
      'fn x13hm_q() -> f32 { return saturate(tx_qRelief()); }\n' + body,
    ],
    [
      'fn dm_reach(px: f32, fpm: f32) -> f32 { return (1.0 - mk_ss(0.013, 0.022, px)) * (1.0 - mk_ss(0.022, 0.04, fpm)); }',
      `fn dm_reach(px: f32, fpm: f32) -> f32 { let e = mix(1.0, ${f(U.reach)}, x13hm_q()); return (1.0 - mk_ss(0.01300 * e, 0.02200 * e, px)) * (1.0 - mk_ss(0.02200 * e, 0.04000 * e, fpm)); }`,
    ],
    [
      'var k = dm_reach0(px, fpm);',
      `var k = dm_reach0(px * mix(1.0, ${f(1 / U.reach)}, x13hm_q()), fpm * mix(1.0, ${f(1 / U.reach)}, x13hm_q()));`,
    ],
    [
      'fn hm_tile_read(uv: vec2f, layer: u32, dx: vec2f, dy: vec2f) -> vec4f {',
      `fn hm_tile_read(uv: vec2f, layer: u32, dx0: vec2f, dy0: vec2f) -> vec4f { let e = mix(1.0, ${f(U.sharp)}, x13hm_w(min(length(dx0), length(dy0)))); let dx = dx0 * e; let dy = dy0 * e;`,
    ],
    [
      '  if (!(c.ldata.y > 0.5 || c.vedge > 2097151.5)) { return s; }',
      `  let x5o = !(c.ldata.y > 0.5 || c.vedge > 2097151.5);
  if (x5o && !(c.vedge > 1048831.5 && x13hm_q() > 0.0 && ${U.more ? 'true' : 'false'})) { return s; }`,
    ],
    [
      '  k *= 1.0 - saturate(s.aux.y * 1.5);',
      `  if (x5o) { k *= ${W}; }
  k *= 1.0 - saturate(s.aux.y * 1.5);`,
    ],
    [
      '  if (cut) { let v = max(c.vedge - select(0.0, 2097152.0, c.vedge > 2097151.5) - 256.0, 0.0);',
      '  if (cut) { let v = max(c.vedge - select(select(0.0, 1048576.0, c.vedge > 1048831.5), 2097152.0, c.vedge > 2097151.5) - 256.0, 0.0);',
    ],
    [
      '  st = 2.6 * st / sqrt(6.76 + st * st);',
      `  st *= 1.0 + ${f(U.dr)} * ${W};
  st = 2.6 * st / sqrt(6.76 + st * st);`,
    ],
    [
      '  let hold = dm_hold(0.03, fe0);',
      `  let xw5 = ${W};\n  let hold = dm_hold(0.03 * mix(1.0, ${f(U.hold)}, xw5), fe0);`,
    ],
    [
      '  var st = dm_tone(I, aim, graze, fresh);',
      `  var st = dm_tone(I, aim, graze, fresh) + ${W} * (${f(U.tone)} * I.w * (1.0 - fresh) + ${f(U.facet)} * facet);`,
    ],
    ['      let aw = 0.01100 *', `      let aw = ${M(0.011, 1 + U.aw)} *`],
    ['hi = max(hi, wj * (1.45000 * ar', `hi = max(hi, wj * (${M(1.45, 1 + U.arris)} * ar`],
    [
      '  st = (st + -0.32000) * dm_K * k;',
      `  var xj = 0.0;
  if (xw5 > 0.0) { let X5 = x13hm_face(c, H, E, K2, fpm, px); st = st * (1.0 + ${f(U.k)} * xw5) + X5.x * xw5 / max(dm_K, 1.0); xj = X5.y * xw5 * k * min(dm_K, 1.0); }
  st = (st + -0.32000) * dm_K * k;`,
    ],
    [
      '  s.occl *= exp2(st * 0.80000);',
      `  s.occl *= exp2(st * 0.80000);
  if (xw5 > 0.0) { s.albedo += vec3f(1.0, 0.985, 0.955) * ${f(U.add)} * xj * lift; s.rough = clamp(s.rough + ${f(U.rough)} * xw5 * k * (q.z * 2.0 - 1.0), 0.12, max(s.rough, 0.55)); }`,
    ],
    [
      '    s.albedo *= max(0.3, 1.0 + fib + swl)',
      '    s.albedo *= x13hm_felt(c.uv + br * 0.37, c.fp, fib, swl) * max(0.3, 1.0 + fib + swl)',
    ],
  ];
}
export function x13hmCode(code) {
  if (!hmOn) return code;
  const E = edits();
  let out = 'fn x13hm_q() -> f32 { return saturate(tx_qRelief()); }\n' + code;
  if (!E.every(([a]) => out.includes(a))) return code;
  for (const [a, b] of E) out = out.replace(a, () => b);
  return out;
}
