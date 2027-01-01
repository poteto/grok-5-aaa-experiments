export const DEFAULTS = {
  strength: 1,
  grimeK: 0.8,
  sootK: 0.85,
  wearK: 1.1,
  level: 0.6,
  anchor: 0.35,
  floor: 0.035,
  knee: 0.1,
  cards: 1.4,
  contrast: 1.4,
  neut: 0.35,
  rough: 0.22,
  dent: 0.8,
  env: 0.35,
  keep: 0.6,
  film: 0.65,
  stain: 0.7,
  cover: 0.6,
  brk: 0.7,
  grooves: 0.8,
  detail: 1,
  potK: 1.15,
  sheetK: 1.2,
  topK: 1.1,
  topL: 1.0,
  lipK: 0.9,
  trayK: 1.0,
  trayL: 0.95,
  dishK: 1.0,
  tubeK: 0.5,
  ironK: 0.6,
  ironS: 0.6,
  drip: 0.7,
  table: 0.65,
  tableK: 0.7,
  contact: 0.4,
  fall: 0.4,
  calm: 0.5,
  unboost: 0.4,
  fire: 0.9,
  fcap: 0.4,
  freach: 1.3,
  fwash: 0.9,
  fgive: 0.5,
  ftop: 0.7,
  fwarm: 0.75,
  gain: 1,
};
export const PARAMS = Object.keys(DEFAULTS);
const K = (n) => {
  const i = PARAMS.indexOf(n);
  if (i < 0) throw new Error(n);
  return `opK${i >> 2}.${'xyzw'[i & 3]}`;
};
const NK = Math.ceil(PARAMS.length / 4);

const CODE = /* wgsl */ `
@group(1) @binding(14) var<storage, read> opB: array<vec4u>;
${Array.from({ length: NK }, (_, i) => `var<private> opK${i}: vec4f;`).join(' ')}
fn opOn() -> bool { return bitcast<f32>(opB[0].x) > 0.0 && u.k3.z < 0.5 && bitcast<f32>(opB[14].w) > 0.0; }
fn opLoad() { ${Array.from({ length: NK }, (_, i) => `opK${i} = bitcast<vec4f>(opB[${i}]);`).join(' ')} }
fn opId(vi: u32) -> u32 { let h = bitcast<vec4f>(opB[14]); if (f32(vi) >= h.z) { return 0u; }
  return (opB[u32(h.y) + (vi >> 3u)][(vi >> 1u) & 3u] >> ((vi & 1u) * 16u)) & 0xffffu;
}
fn opO(id: u32, k: u32) -> vec4f { return bitcast<vec4f>(opB[16u + id * 12u + k]); }
fn opProf(id: u32, t: f32) -> f32 { let x = clamp(t * 16.0 - 0.5, 0.0, 15.0); let a = u32(x); let b = min(a + 1u, 15u);
  return mix(opO(id, 8u + (a >> 2u))[a & 3u], opO(id, 8u + (b >> 2u))[b & 3u], x - f32(a));
}
fn opH(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z);
}
fn opH2(p: vec2f) -> vec2f {
  var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
fn opN(p: vec2f) -> f32 { let i = floor(p); let f = p - i; let w = f * f * (3.0 - 2.0 * f);
  return mix(mix(opH(i), opH(i + vec2f(1, 0)), w.x), mix(opH(i + vec2f(0, 1)), opH(i + vec2f(1, 1)), w.x), w.y);
}
fn opHz(v: vec3f) -> vec2f { let l = length(v.xz); return select(vec2f(1, 0), v.xz / l, l > 1e-4); }
fn opHue(c: vec3f) -> vec3f { return c / max(lum(c), 1e-4); }
fn opG(x: f32) -> f32 { return exp(-x * x); }
//
fn opRamp(x: f32, a: f32, b: f32, s: f32) -> f32 {
  let t = sat((x - a) / (b - a));
  return smoothstep(a - s, a + s, x) * (1.0 - smoothstep(b - s, b + s, x)) * (1.0 - t * 0.85);
}
fn opBand(x: f32, c: f32, w: f32, s: f32) -> f32 {
  let ww = max(w, s * 0.8); return (1.0 - smoothstep(ww - s, ww + s, abs(x - c))) * min(1.0, w / ww + 0.3);
}
fn opM(l: i32, uv: vec2f, sc: f32, fp: f32) -> vec4f {
  return textureSampleLevel(tM, sRep, uv, l, clamp(log2(max(fp / sc * 1024.0, 1.0)), 0.0, 9.0));
}
fn opVeil(m: f32, b: f32, k: f32) -> f32 { return sat(m + (b - 0.5) * k * 4.0 * m * (1.0 - m)); }
fn opMixb(a: f32, b: f32, k: f32) -> f32 {
  return sat(0.5 + (mix(a, b, k) - 0.5) * inverseSqrt((1.0 - k) * (1.0 - k) + k * k));
}

//
//
fn opCuts1(q: vec2f, w: f32, sd: f32) -> vec4f {
  let y = q.y / w; let row = floor(y); let fy = y - row;
  let len = w * (24.0 + 30.0 * opH(vec2f(row, sd)));
  let x = q.x / len + opH(vec2f(row, sd + 3.0)) * 9.0; let ci = floor(x); let fx = x - ci;
  let id = vec2f(ci, row) + sd * vec2f(7.0, 3.0);
  let a = opH2(id); let b = opH2(id + 41.7);
  let e = smoothstep(0.0, 0.25, min(fx, 1.0 - fx)) * (0.35 + 0.65 * sin(3.14159 * fy)) * 1.5;
  //
  let cl = 0.5 + opN(vec2f(q.x / (w * 60.0), y / 9.0) + sd);
  let c = (vec3f(a, b.x) - 0.5) * 3.4 * e * cl;
  return vec4f(c, step(0.95, b.y) * e * 0.8);
}
//
fn opCuts(q: vec2f, fp: f32, sd: f32) -> vec4f {
  let lv = clamp(log2(max(fp * 1.5, 0.0008) / 0.0008), 0.0, 6.0); let l0 = floor(lv); let lw = lv - l0;
  let w0 = 0.0008 * exp2(l0);
  let c = opCuts1(q, w0, sd + l0 * 13.0) * (1.0 - lw) + opCuts1(q, w0 * 2.0, sd + (l0 + 1.0) * 13.0) * lw;
  let n = inverseSqrt((1.0 - lw) * (1.0 - lw) + lw * lw);
  return vec4f(c.xyz * n / (1.0 + 0.25 * abs(c.xyz * n)) * 1.2, c.w);
}

//
fn opCyl(x: f32, y: f32, sd: f32, s: f32) -> vec2f {
  let o = (sd - 0.5) * 0.24; let kx = 0.42 + o;
  var g = mix(0.22, 0.95, smoothstep(-0.5, 0.6, x - o));
  g += opRamp(-x, -0.95 + o, -0.62 + o, s) * 0.5;
  g *= 1.0 - 0.75 * opBand(x, kx - 0.42, 0.16, s + 0.06);
  g *= 1.0 - 0.6 * smoothstep(0.78, 0.98, x);
  g *= mix(0.55, 1.25, smoothstep(0.0, 1.0, y));
  let vf = mix(0.45, 1.15, smoothstep(0.0, 0.8, y));
  var h = opBand(x, kx, 0.085, s) * 3.2 * vf;
  h += opRamp(-x, -kx + 0.08, -kx + 0.45, s) * 0.9 * vf;
  h += opBand(x, kx + 0.27, 0.025, s) * 2.2 * vf;
  h += opBand(x, -0.8 + o * 0.3, 0.04, s) * 2.0 * mix(0.6, 1.0, y);
  return vec2f(g, h);
}
//
fn opSheet(x: f32, y: f32, sd: f32, s: f32) -> vec2f {
  let o = (sd - 0.5) * 0.5;
  let xx = x + y * 0.12 * (fract(sd * 5.3) - 0.3);
  var g = mix(0.2, 1.0, smoothstep(-1.0, 0.9, xx - o * 0.5));
  g = mix(g, 1.35, opRamp(xx, -0.75 + o, -0.3 + o, s + 0.03) * 0.8);
  g *= 1.0 - 0.8 * opBand(xx, -0.12 + o, 0.16, s + 0.04);
  g *= 1.0 - 0.65 * opBand(xx, 0.78 + o * 0.3, 0.1, s + 0.04);
  let vf = mix(0.5, 1.3, smoothstep(-1.0, 1.0, y));
  g *= vf;
  var h = opBand(xx, 0.3 + o, 0.09, s + 0.02) * 3.0 * vf;
  h += opRamp(-xx, -(0.3 + o) + 0.06, -(0.3 + o) + 0.4, s + 0.02) * 0.8 * vf;
  h += opBand(xx, 0.55 + o, 0.022, s + 0.01) * 2.0 * vf;
  h += opBand(xx, -0.82 + o, 0.03, s + 0.01) * 1.4 * vf;
  return vec2f(g, h);
}
//
fn opDish(q: vec2f, dn: vec2f, sd: f32, s: f32) -> vec2f {
  let a = 0.9 + (sd - 0.5) * 0.6; let k = vec2f(cos(a), sin(a));
  let rr = length(q);
  let t = dot(q, k) + dot(dn, k) * 0.8;
  var g = mix(0.2, 1.1, smoothstep(-0.9, 0.9, t));
  g *= 1.0 - 0.6 * opBand(t, -0.15, 0.18, s + 0.1);
  let ang = dot(q / max(rr, 1e-3), k);
  var h = opBand(rr, 0.62, 0.09, s + 0.05) * smoothstep(0.3, 0.9, ang) * 3.0;
  h += opBand(rr, 0.7, 0.05, s + 0.04) * smoothstep(0.5, 0.95, -ang) * 1.3;
  h += opG(length(q - k * 0.25) / 0.28) * 0.9;
  h += opBand(rr, 0.95, 0.04, s + 0.03) * (0.4 + 1.2 * sat(ang + 0.3));
  return vec2f(g, h);
}
//
fn opWok(q: vec2f, dn: vec2f, sd: f32, s: f32) -> vec2f {
  let a = 2.3 + (sd - 0.5) * 0.5; let k = vec2f(cos(a), sin(a));
  let rr = length(q); let ang = dot(q / max(rr, 1e-3), k);
  let t = dot(q, -k) + dot(dn, k) * 0.8;
  let g = mix(0.15, 0.9, smoothstep(-0.8, 1.0, t));
  var h = opG((rr - 0.7) / 0.07) * smoothstep(0.65, 0.97, -ang) * 3.0 + opG((rr - 0.66) / 0.18) * smoothstep(0.4, 0.95, -ang) * 0.35;
  h += opG((rr - 0.8) / 0.05) * smoothstep(0.6, 0.95, ang) * 1.0;
  h += opBand(rr, 0.96, 0.025, s + 0.02) * (0.2 + 1.0 * sat(ang + 0.2));
  return vec2f(g, h);
}
//
fn opStreak(x: f32, y: f32, sd: f32, s: f32) -> vec2f {
  var g = 0.3 + 0.5 * opN(vec2f(x * 2.5 + sd * 40.0, y * 0.8));
  var h = 0.0;
  let P = 0.42; let c0 = floor(x / P);
  for (var k = -1; k <= 1; k++) {
    let c = c0 + f32(k);
    let r1 = opH(vec2f(c, sd * 91.0)); let r2 = opH(vec2f(c + 7.0, sd * 53.0)); let r3 = opH(vec2f(c + 3.0, sd * 17.0));
    let cx = (c + 0.25 + 0.5 * r1) * P;
    let w = 0.015 + 0.04 * r2;
    let along = 0.35 + 0.9 * opN(vec2f(c * 3.1 + sd * 20.0, y * 2.2));
    h += opBand(x, cx, w, s + 0.012) * (1.2 + 1.8 * r3) * along;
    g += opG((x - cx) / (w * 3.5 + 0.04)) * 0.7 * along;
    h += opBand(x, cx + w + 0.035, 0.008, s + 0.006) * 1.6 * along * step(0.4, r1);
    g *= 1.0 - 0.6 * opBand(x, cx - w - 0.07, 0.035, s + 0.02);
  }
  return vec2f(g, h);
}
//
fn opTab(A: vec4f, B: vec4f, p: vec2f) -> vec4f {
  let f = (p - A.xy) * A.zw - 0.5;
  if (any(f < vec2f(-0.5)) || any(f > B.xy - 0.5)) { return vec4f(0); }
  let c = clamp(f, vec2f(0), B.xy - 1.001); let i = vec2u(c); let t = c - vec2f(i);
  let nx = u32(B.x); let o = 16u + u32(B.z) + i.y * nx + i.x;
  return mix(mix(bitcast<vec4f>(opB[o]), bitcast<vec4f>(opB[o + 1u]), t.x), mix(bitcast<vec4f>(opB[o + nx]), bitcast<vec4f>(opB[o + nx + 1u]), t.x), t.y);
}
`;

const sub = (c) => c.replace(/\$([a-zA-Z0-9]+)/g, (_, n) => K(n));

export function splice(code) {
  let c = code;
  const rep = (a, b) => {
    if (!c.includes(a)) throw new Error('anchor ' + a);
    c = c.replace(a, () => sub(b));
  };
  const opt = (a, b) => {
    if (c.includes(a)) c = c.replace(a, () => sub(b));
  };
  const lr = c.includes('fn lrZone(') && c.includes('if (lrA) {\n    if (u.lr[15].w > 0.0)');
  rep('@location(10) ex: vec2f,', '@location(10) ex: vec2f, @location(11) @interpolate(flat) opv: u32,');
  rep(
    'r.mi = vec4f(f32(cw >> 24u), bitcast<f32>(VB[o + 9u]), q.z, bitcast<f32>(VB[o + 13u]));',
    'r.mi = vec4f(f32(cw >> 24u), bitcast<f32>(VB[o + 9u]), q.z, bitcast<f32>(VB[o + 13u])); r.opv = i;',
  );
  rep('@fragment fn fs(', CODE + '@fragment fn fs(');
  rep(
    'var wetM = -1.0;',
    `var opI = 0u; var opC = vec4f(0); var opS = vec4f(0);
  if ((mat - 1u < 5u || mat == 29u) && opOn()) { opI = opId(i.opv); }
  if (opI > 0u) {
    opLoad(); opC = opO(opI, 0u); opS = opO(opI, 1u);
    if (mat <= 5u) { let gk = sat($strength) * opS.w;
      si.grime *= mix(1.0, $grimeK, gk); si.soot *= mix(1.0, $sootK, gk); si.wear *= mix(1.0, $wearK, gk);
}
  }
  var wetM = -1.0;`,
  );
  rep(
    'let near = distance(i.w, u.k2.xyz) < 4.0;',
    `let near = distance(i.w, u.k2.xyz) < 4.0;
  var opFR = vec3f(0); var opFk = 1.0; var opA0: Acc; opA0.d = vec3f(0); opA0.s = vec3f(0); var opE = vec3f(0); var opFE = 0.0;`,
  );
  rep(
    'let L = u.L[k]; if (L.I.w < 0.5) { continue; }',
    'let L = u.L[k]; if (k == 3) { opA0 = acc; } if (L.I.w < 0.5) { continue; }',
  );
  rep('acc.d += t1.d;', 'acc.d += t1.d; if (k < 3) { opE += E * vis * max(dot(n0, l), 0.0); } else { opFE = vis; }');
  rep(
    '// lights added at run time, without baked shadows',
    'var opFire: Acc; opFire.d = acc.d - opA0.d; opFire.s = acc.s - opA0.s;\n  // lights added at run time, without baked shadows',
  );
  if (lr)
    opt('acc.d += t6.d; acc.s += t6.s * X.z;', 'acc.d += t6.d; acc.s += t6.s * X.z; opE += E * max(dot(n0, l), 0.0);');
  const anchor = lr
    ? 'if (lrA) {\n    if (u.lr[15].w > 0.0)'
    : 'var col = (acc.d + min(acc.s, vec3f(40.0))) * u.k0.x + s.emit * u.k0.w;';
  const ZO = lr ? 'select(oe.rgb, lrBake(oe.rgb, lrZ, oe.w, n0), lrA)' : 'oe.rgb';
  const ZT = lr ? 'lrZ' : 'vec3f(1)';
  const LF = lr ? 'lrF' : '1.0';
  const UB = (x) =>
    lr
      ? `if (lrA && u.lr[13].x > 0.0) { ${x} /= mix(1.0, 1.0 + u.lr[13].x * smoothstep(u.lr[13].y, u.lr[13].y * 4.0, lum(${x})), $unboost); }`
      : '';
  rep(
    anchor,
    `
if (opI > 0u) {
  let D0 = max(acc.d - opFire.d, vec3f(0)); let S0 = max(acc.s - opFire.s, vec3f(0));
  let ox = opO(opI, 2u); let oe = opO(opI, 3u); let ol = opO(opI, 4u); let oc = opO(opI, 5u);
  let kind = i32(opS.y + 0.5); let seed = opS.z; let ext = max(ox.xyz, vec3f(0.004)); let iron = ox.w; let big = ol.w;
  let drip = mat == 29u; let isAl = mat == 2u || drip; let steel = mat <= 2u;
  let wall = 1.0 - smoothstep(0.5, 0.85, abs(n0.y));
  let upright = 1.0 - smoothstep(0.55, 0.85, abs(n0.y));

  //
  let off = fract(vec2f(i.mi.z * 7.31 + 0.13, i.mi.z * 3.17 + 0.71) * vec2f(1.0, 1.618));
  let ms = select(0.62, 0.45, isAl);
  let Km = opM(5, i.uv / ms + fract(off.yx * 5.13 + 0.37), ms, fp * 1.5);
  let mac = opM(3, i.uv / 2.3 + off * 1.3, 2.3, fp);
  let ga = vec2f(0.9659, 0.2588); let gb2 = vec2f(-0.2588, 0.9659);
  let grav = vec2f(select(dot(i.w.xz, ga), dot(i.w.xz, gb2), abs(dot(n0.xz, ga)) > abs(dot(n0.xz, gb2))), i.w.y);
  var G = vec4f(0.0, 0.5, 0.0, 0.0);
  if (wall > 0.01) { G = opM(10, grav / (ms * 1.1) + off, ms * 1.1, fp * 1.5); }
  let gm = sat(si.grime + (1.0 - sat(si.ao)) * 0.15 * si.grime);
  let wipe = Km.r * (1.0 - wall * 0.6);
  let ff = opMixb(opMixb(Km.b, mac.x, 0.3), G.g, 0.6 * wall);
  let rub = opVeil(sat(si.wear), opMixb(1.0 - Km.b, mac.w, 0.4) + wipe * 0.4, 0.7);
  let cutK = rub * rub * (0.8 - 0.5 * wall);
  var film = opVeil(gm * 0.8, ff - wipe * 0.4, 0.7) * (1.0 - cutK);
  var run = G.r * wall * smoothstep(0.1, 0.6, gm + (G.g - 0.5) * 0.4) * (1.0 - cutK);
  var heat = sat(si.soot + (mac.z - 0.5) * 0.12 * smoothstep(0.0, 0.2, si.soot));
  if (drip) { film = 0.6; run = 0.0; heat = 0.0; }

  //
  let cen = opC.xyz + vec3f(0, opS.x * 0.5, 0);
  let vh = opHz(u.eye.xyz - cen);
  let lh = opHz(ol.xyz);
  let side = select(-1.0, 1.0, vh.x * lh.y - vh.y * lh.x >= 0.0);
  let ax = vec2f(-vh.y, vh.x) * side;
  let vc = normalize(u.eye.xyz - cen);
  let rgt = -normalize(cross(vec3f(0, 1, 0), vc) + vec3f(1e-5, 0, 0)) * side;
  let upv = -cross(vc, rgt) * side;
  let ex = max(dot(abs(rgt), ext), 0.004); let ey = max(dot(abs(upv), ext), 0.004);
  let rel3 = i.w - cen;
  let qo = clamp(vec2f(dot(rel3, rgt), dot(rel3, upv)) / vec2f(ex, ey), vec2f(-1.2), vec2f(1.2));
  let dn = vec2f(dot(n0, rgt), dot(n0, upv));
  let tH = sat((i.w.y - opC.y) / max(opS.x, 1e-3));
  let fpos = vec3f(u.k2.x, u.k2.y + 0.5, u.k2.z);
  let fsg = select(-1.0, 1.0, dot(normalize(fpos - cen), rgt) >= 0.0);

  //
  let cq = i.w.xz - opC.xz;
  var gq = grav; var across = vec3f(0, 1, 0);
  let longX = ext.x > ext.z;
  if (kind == 1) { let ang = atan2(cq.y, cq.x);
    if (abs(n0.y) < 0.8) { gq = vec2f(ang * opC.w, i.w.y - opC.y); } else {
      gq = vec2f(ang * opC.w, length(cq)); across = normalize(vec3f(cq.x, 0.0, cq.y) + 1e-5);
    }
  }
  else if (kind == 3) {
    let mq = vec2f(dot(rel3, rgt), dot(rel3, upv)); let rr = length(mq); gq = vec2f(atan2(mq.y, mq.x) * big, rr);
    across = normalize((rgt * mq.x + upv * mq.y) / max(rr, 1e-3) + 1e-5);
  }
  else if (abs(n0.y) > 0.7) {
    gq = select(rel3.zx, rel3.xz, longX); across = select(vec3f(1, 0, 0), vec3f(0, 0, 1), longX);
  }
  let sd = floor(seed * 97.0);
  var cut = vec4f(0);
  //
  var gfp = fp; var gk = 1.0;
  if (kind >= 4 && abs(n0.y) > 0.7) { let al = abs(dot(across.xz, opHz(v))); let sy = clamp(abs(v.y), 0.2, 1.0);
    gfp = fp * sqrt(al * al + sy * sy * (1.0 - al * al)); gk = 0.65;
  }
  if ($grooves > 0.0 && !drip) {
    cut = opCuts(gq, gfp, sd) * $grooves * gk * (0.7 + 0.5 * fract(seed * 13.37)) * select(1.0, 0.5, iron > 0.5 || kind == 2);
  }
  let fade2 = 1.0 - smoothstep(0.004, 0.015, fp);
  let wq = (vec2f(opN(gq * 7.0 + seed * 9.0), opN(gq * 7.0 + 31.0 + seed * 9.0)) - 0.5 + (vec2f(opN(gq * 19.0 + 5.0), opN(gq * 19.0 + 71.0)) - 0.5) * 0.4 * fade2) * 0.03 * $dent;
  //
  let lean = cut.x * 0.012;

  //
  let fk = film * $film;
  let rough = clamp($rough * select(select(1.0, 1.2, isAl || mat == 4u), 1.3, iron > 0.5) * mix(0.8, 1.6, fk) + run * 0.15 + heat * 0.12, 0.1, 0.8);
  let soft = 0.015 + rough * 0.12;
  let spx = max(soft, fp / ex * 1.2);

  var P = vec2f(0.7, 0.0); var fBand = 0.0; var fMir = 0.0; var lvl = 1.0; var isTop = false;
  let kd = vec2f(0.6, 0.8);
  if (kind == 1) {
    let xq = clamp(dot(cq, ax) / max(opProf(opI, tH), 0.005), -1.0, 1.0);
    let xn = clamp(dot(n0.xz, ax) / max(length(n0.xz), 0.2), -1.0, 1.0);
    let x = mix(xq, xn, select(0.25, 0.0, drip)) + wq.x * 0.8 + lean;
    var pc = opCyl(x, tH, seed, spx);
    //
    let lg = smoothstep(0.07, 0.14, opC.w);
    //
    if (lg > 0.0) {
      let pc0 = u.vp * vec4f(cen, 1.0); let pc1 = u.vp * vec4f(cen + vec3f(ax.x, 0.0, ax.y) * opC.w, 1.0);
      let sx0 = pc0.x / max(pc0.w, 1e-3); let sx1 = pc1.x / max(pc1.w, 1e-3);
      let turn = smoothstep(0.6, 0.85, abs(sx0)) * step(abs(sx0), abs(sx1)) * lg;
      if (turn > 0.0) { pc = mix(pc, opCyl(-x, tH, seed, spx), turn); } }
    pc.x *= (1.0 - 0.65 * lg * opBand(x, 0.68, 0.1, spx + 0.05)) * mix(1.0, 0.8, lg);
    if (opS.x > 0.6 && opC.w < 0.04) { pc *= vec2f(0.6, 0.4); }
    P = mix(opDish(qo + vec2f(lean), dn + wq, seed, spx), pc, upright);
    lvl = mix(1.0, $potK, lg);
    fBand = mix(opBand(length(qo), 0.6, 0.15, 0.1) * sat(dot(normalize(qo + 1e-4), vec2f(fsg, 0.3))), opBand(x * fsg, 0.62, 0.1, 0.07) * 1.3 + opBand(x * fsg, 0.86, 0.03, 0.04) * 0.8, upright);
  } else if (kind == 2) {
    P = opCyl(clamp(dot(dn, kd) * 1.1, -1.0, 1.0) + wq.x, 0.6, seed, max(soft, 0.06)); lvl = 0.7;
    let along = dot(rel3, select(select(vec3f(0, 0, 1), vec3f(0, 1, 0), ext.y >= big), vec3f(1, 0, 0), ext.x >= big));
    let av = opN(vec2f(along * 4.0, seed * 50.0));
    P = mix(vec2f(P.x, P.y * (0.4 + 1.2 * av) * $tubeK), vec2f(P.x * 0.6, P.y * 0.5 * smoothstep(0.4, 0.9, av) * $tubeK), smoothstep(0.25, 0.5, big));
    fBand = opBand(dn.x * fsg, 0.6, 0.2, 0.15);
  } else if (kind == 3) {
    if (iron > 0.5) { P = opWok(qo + vec2f(lean), dn + wq, seed, spx); } else { P = opDish(qo + vec2f(lean), dn + wq, seed, spx); }
    P.y *= $dishK;
    fBand = opBand(length(qo), 0.65, 0.14, 0.1) * smoothstep(0.0, 0.8, dot(normalize(qo + 1e-4), normalize(vec2f(fsg, 0.4))));
  } else if (kind == 6) {
    //
    let tq = qo.x + wq.x + lean;
    let hy = sat((i.w.y - opC.y) / max(opS.x, 0.01));
    let seg = 0.35 + 1.1 * smoothstep(0.3, 0.7, opN(vec2f(tq * 2.5, seed * 40.0)));
    let crown = opBand(n0.y, 0.62, 0.18, 0.12) * seg;
    let gb = mix(0.25, 1.25, smoothstep(-0.9, 0.7, tq)) * (1.0 - 0.7 * opBand(tq, -0.05, 0.18, 0.12));
    let hb = opG((tq - 0.4) / (0.07 + soft * 0.6)) * 3.4 + opG((tq - 0.68) / (0.03 + soft * 0.4)) * 2.4 + opG((tq + 0.7) / (0.05 + soft * 0.4)) * 2.0;
    P = mix(vec2f(gb * 1.3, hb + crown * 2.0), vec2f(gb * mix(0.6, 1.6, hy), hb * mix(0.6, 1.3, hy) + crown * 2.0 + opBand(hy, 0.8, 0.06, 0.05) * 1.2 * seg), upright);
    P.y *= $trayK; lvl = $trayL;
    fBand = opG((qo.x * fsg - 0.4) / 0.3) * 1.2 + max(P.y - 0.8, 0.0) * 0.4; fMir = (1.0 - upright) * 0.6;
  } else if (kind == 5 && upright > 0.5) {
    //
    let along = dot(rel3, rgt) + dot(rel3, vc) * 0.7;
    let var1 = opN(vec2f(along * 5.0, seed * 30.0));
    let var2 = smoothstep(0.38, 0.72, opN(vec2f(along * 4.5, seed * 30.0 + 5.0)));
    let hy = sat((i.w.y - opC.y) / max(opS.x, 0.01));
    let crown = max(opBand(n0.y + wq.y, 0.5, 0.12, 0.08), opBand(hy, 0.75, 0.09, 0.09));
    P = vec2f(mix(0.12, 1.15, smoothstep(0.15, 1.0, hy + n0.y * 0.4)) * (0.45 + 1.0 * var1), (crown * (0.2 + 3.0 * var2) + opBand(hy, 0.3, 0.05, 0.07) * 0.7 * var1) * $lipK);
    lvl = $topL * 0.85;
    fBand = crown * (0.3 + var2) + 0.2;
  } else if (upright > 0.5) {
    let reps = max(1.0, round(ex / 0.45)); var sx = qo.x; var ssd = seed;
    if (reps > 1.0) {
      let t = (qo.x * 0.5 + 0.5) * reps; ssd = fract(seed + floor(t) * 0.37); sx = fract(t) * 2.0 - 1.0;
    }
    P = opSheet(sx + wq.x * 1.5 + lean, qo.y, ssd, spx * reps);
    P = vec2f(P.x * mix(0.6, 1.25, sat(0.5 + dot(dn, kd))), P.y * $sheetK);
    fBand = opBand(qo.x * fsg, 0.55, 0.12, 0.08) + max(P.y - 0.8, 0.0) * 0.35;
  } else {
    isTop = true;
    let acr = dot(rel3.xz, ax); let away = -dot(rel3.xz, vh);
    let pt = opStreak(acr * 1.5 + wq.x * 0.15 + lean * 0.4, away, seed, fp * 1.8 + rough * 0.04);
    //
    let sweep = opSheet(qo.x + qo.y * 0.25 + lean, qo.y, fract(seed + 0.31), spx);
    P = vec2f(pt.x * 0.7 + sweep.x * 0.5, (pt.y + sweep.y * 0.6) * $topK);
    //
    let fld = smoothstep(0.3, 0.7, opN(vec2f(acr * 3.2 + seed * 31.0, away * 1.3 + 7.0)) * 0.7 + opN(vec2f(acr * 7.0 + seed * 11.0, away * 3.0)) * 0.3);
    P *= vec2f(mix(0.6, 1.25, fld), mix(0.65, 1.3, fld));
    //
    let fo = mix(1.0, mix(0.5, 1.1, smoothstep(-1.0, 0.2, away / max(dot(abs(vh), ext.xz), 0.1))), $fall);
    P *= vec2f(fo, mix(1.0, fo, 0.6));
    lvl = $topL;
    fBand = max(P.y - 0.8, 0.0) * 0.35; fMir = 1.0;
  }

  //
  let Etot = irr + opE;
  let Eo = ${ZO} * u.k0.y * u.k12.rgb * Z.c * Z.baked;
  let Ml = max(lum(mix(Eo, Etot, select(0.3, 0.65, kind >= 4))) / PI, 0.003);
  let L0 = lum(D0 + S0);
  let est = Ml * $level * mix(1.0, 0.45 * $ironK / 0.6, iron);
  var refl = max(mix(est, clamp(L0, est * 0.35, est * 2.5), select($anchor, 0.0, drip)), $floor * mix(1.0, 0.6, iron));
  refl = refl / (1.0 + max(refl - $knee, 0.0) / 0.25) * lvl;
  //
  let dist = distance(i.w, u.k2.xyz);
  let calm = smoothstep(2.0, 3.4, dist) * $calm;
  P = vec2f(mix(P.x, 0.7, 0.4 * calm), P.y * (1.0 - 0.55 * calm));
  refl = mix(refl, min(refl, max(L0, $floor * 0.6) * 1.1), calm * 0.8);

  let lc = mix(vec3f(1), clamp(oc.rgb, vec3f(0.6), vec3f(1.6)), 0.8);
  let t0 = select(clamp(opHue(max(D0 + S0, vec3f(1e-3))), vec3f(0.6), vec3f(1.6)), lc, drip);
  var tint = mix(mix(lc, t0, 0.6), vec3f(1.08, 1.0, 0.92), $neut * (1.0 - 0.7 * iron));
  if (iron > 0.5) { tint = mix(t0, vec3f(1.1, 1.0, 0.88), 0.4); }
  if (mat == 5u) { tint = mix(tint, vec3f(1.25, 1.0, 0.6), 0.7); }
  //
  let cl = mix(vec3f(1), clamp(mix(vec3f(lum(env)), env, 0.5) / max(Ml * 0.8, 0.005), vec3f(0.35), vec3f(2.2)), $env);

  //
  let amber = select(vec3f(0.22, 0.42, 0.8), vec3f(0.3, 0.42, 0.62), isAl);
  var thru = exp(-amber * (film * 0.9 + run * 1.2) * $film);
  //
  thru *= 1.0 + 0.25 * $film * sat(si.grime * 1.5);
  var hot = mix(vec3f(1), vec3f(1.06, 0.9, 0.62), smoothstep(0.0, 0.2, heat));
  hot = mix(hot, vec3f(1.0, 0.72, 0.42), smoothstep(0.18, 0.35, heat));
  hot = mix(hot, vec3f(0.7, 0.55, 0.62), smoothstep(0.35, 0.5, heat));
  hot = mix(hot, vec3f(0.55, 0.6, 0.75), smoothstep(0.5, 0.65, heat));
  if (isAl) {
    hot = mix(vec3f(1), vec3f(0.86, 0.7, 0.48), smoothstep(0.0, 0.45, heat)) * mix(vec3f(1), vec3f(0.62, 0.55, 0.5), smoothstep(0.4, 0.9, heat));
  }
  hot = mix(vec3f(1), hot, $stain * select(0.0, 1.0, steel));
  //
  let smudge = smoothstep(0.25, 0.75, 0.5 + (opN(gq * vec2f(5.0, 8.0) + seed * 70.0) - 0.5) * 0.8 + (mac.w - 0.5) * 0.6 + (Km.b - 0.5) * -0.6 + (rub - 0.5) * 0.5 + wipe * 0.3);
  let brk = mix(1.0, (0.45 + 1.0 * smudge) * mix(1.15, 0.75, fk), $brk) * (1.0 - 0.6 * run * min($film * 1.5, 1.0));
  let g = pow(max(P.x, 0.02), $contrast * mix(1.0, 0.85, fk));
  let hl = P.y * brk;
  let occ = mix(1.0, ao, 0.6) * mix(1.0, cav, 0.7);
  let hiC = mix(tint, vec3f(1.06, 1.0, 0.93), mix(0.4, 0.15, iron)) * hl * $cards * refl * thru * hot;
  var col3 = (tint * g * cl * refl * thru * hot + hiC) * occ;

  //
  if (isTop && kind == 5 && $table + $contact > 0.0) {
    let TB = opO(opI, 9u);
    if (TB.x > 0.0) { let TA = opO(opI, 8u);
      let r0 = reflect(-v, n0);
      let dh = normalize(opHz(r0) + vec2f(-opHz(r0).y, opHz(r0).x) * (cut.z * 0.012 + wq.x * 0.3));
      let slope = max(r0.y, 0.03) / max(length(r0.xz), 0.05) * 0.9 + 0.12;
      let spread = 0.12 + rough * 0.5;
      var acc3 = vec3f(0); var cov = 0.0; var t = 0.008;
      for (var k = 0; k < 10; k++) {
        let h = t * slope; if (h > 0.36) { break; }
        let sm = opTab(TA, TB, i.w.xz + dh * t);
        let pen = 0.01 + t * spread;
        let cc = smoothstep(h - pen, h + pen, sm.a) * smoothstep(0.006, 0.02, sm.a) * (1.0 - smoothstep(0.08, 0.3, t)) * (1.0 - cov);
        acc3 += sm.rgb * cc; cov += cc;
        if (cov > 0.95) { break; }
        t = t * 1.4 + 0.006;
      }
      let tc = acc3 / max(cov, 0.02) * ${ZT} * u.k0.y;
      let tcl = max(lum(tc), 1e-4);
      let seen = mix(vec3f(1), tc / tcl, 0.75) * clamp(tcl * $tableK, refl * 0.2, refl * 1.6) * (0.5 + 0.7 * g) * thru + hiC * 0.6;
      let tabA = cov * $table * mix(1.0, 0.7, fk);
      col3 = mix(col3, seen, tabA);
      var foot = 0.0;
      for (var k = 0; k < 4; k++) {
        let a = f32(k) * 1.5708 + 0.6; foot += sat(opTab(TA, TB, i.w.xz + vec2f(cos(a), sin(a)) * 0.03).a * 12.0);
      }
      col3 *= 1.0 - $contact * foot * 0.25;
    }
  }
  //
  if (!drip) { col3 = max(col3, S0 * $keep * smoothstep(2.0, 5.0, lum(S0) / max(refl, 1e-3))); }
  //
  let l3 = lum(col3);
  col3 = col3 / (1.0 + max(l3 - 0.5, 0.0) / 1.2);
  ${UB('col3')}
  let ph = cut.z * 1.8 + cut.x * 0.9 + dot(across, v) * 8.0;
  let cw = min($grooves, 1.5) * gk;
  let ct = 0.13 * cw * (1.0 + 0.8 * $detail * smoothstep(0.15, 0.8, l3));
  let tex = (1.0 + 0.12 * cw * sin(ph * 1.7)) * exp(ct * cut.y / max(cw, 0.3 * gk) - 0.5 * ct * ct) * (1.0 + cut.w * 0.5 * (sin(dot(across, v) * 14.0 + cut.x * 3.0) + 0.2));
  col3 *= max(tex, 0.3);

  //
  let m0 = select(s.metal, 1.0, drip);
  let cover = mix(m0, max(m0, select(0.95, 0.8, iron > 0.5)), $cover * (1.0 - smoothstep(0.5, 0.95, heat)) * (1.0 - 0.5 * run));
  var k = cover * opS.w * select(1.0, 1.0 - 0.75 * smoothstep(2.8, 3.6, dist), kind == 2 || kind == 4 || kind == 5);
  var S1 = mix(S0, col3, k);
  var D1 = D0 * (1.0 - k);
  if (iron > 0.5) {
    //
    var sh = tint * refl * hl * $cards * 0.9 * $ironS; ${UB('sh')}
    let ki = select(0.4, 1.0, kind == 3) * opS.w;
    S1 = mix(S0, mix(S1, S0 * 0.9 + sh, 0.8), ki); D1 = mix(D0, mix(D1, D0 * 0.9, 0.8), ki); k *= ki;
  }
  if (drip) {
    //
    k = $drip * opS.w;
    S1 = mix(S0, col3 * vec3f(0.4, 0.26, 0.15) + tint * refl * 0.04, k); D1 = mix(D0, D0 * 0.3, k);
  }
  opFire.d *= mix(1.0, $fwash, k); opFk = mix(1.0, $fwash, k * sat($strength));

  //
  let FL0 = u.L[3];
  if ($fire > 0.0 && FL0.I.w > 0.5) {
    let fi = lum(FL0.I.rgb) / 2.1;
    if (fi > 0.01) {
      let fd = fpos - i.w; let q2 = dot(fd, fd) / ($freach * $freach);
      let reach = ${LF} / (1.0 + q2 * q2);
      let dh = length(fd.xz);
      var m = fBand;
      if (fMir > 0.0) {
        let rf = reflect(-v, n0);
        let hz = normalize(vec3f(fd.x, 0.0, fd.z) + 1e-5); let rh = normalize(vec3f(rf.x, 0.0, rf.z) + 1e-5);
        let lat = (rh.x * hz.z - rh.z * hz.x) * dh + wq.x * 0.5 + lean * 0.5;
        let wid = 0.05 + dh * 0.04; let nearF = smoothstep(1.2, 0.6, dh);
        let streak = opBand(lat, 0.02, wid, wid * 0.7) + opBand(lat, -0.2, wid * 0.7, wid * 0.6) * 0.9 * nearF + opBand(lat, 0.25, wid * 0.6, wid * 0.6) * 0.8 * nearF + opG(lat / (wid * 3.0)) * 0.15;
        let elr = rf.y / max(length(rf.xz), 0.05) * dh - fd.y;
        m += streak * opG(elr / 0.9) * step(0.0, dot(rh, hz)) * fMir;
      }
      if (reach > 0.02) {
        let mm = m * k * brk * reach * mix(0.4, 1.0, sat(opFE)) * $fire;
        opFR = vec3f(2.2, 0.85, 0.22) * (mm / (1.0 + mm / $fcap)) * min(fi, 1.2) * sat($strength);
        let give = sat(fi) * sat(reach * 1.5) * k * $fgive * sat($strength);
        let sl = lum(S1); S1 = mix(S1, (sl / (1.0 + sl / 0.5)) * vec3f(2.0, 0.8, 0.25) * 0.9, give);
      }
      //
      if (kind >= 5 || kind == 2) {
        let far = (1.0 - smoothstep(0.7, 2.2, dh)) * smoothstep(0.4, 0.7, i.w.y) * (1.0 - smoothstep(1.3, 1.8, i.w.y));
        let face = mix(1.0, 0.75 + 0.25 * sat(dot(n0.xz, fd.xz / max(dh, 1e-3)) * 0.8 + 0.5), upright);
        let kf = sat(fi * 1.5) * far * face * k * sat($strength);
        let sl = lum(S1);
        //
        S1 = mix(S1, vec3f(1.75, 0.87, 0.4) * sl / (1.0 + sl / 1.0), sat(kf * $fwarm));
        let mm = (0.1 + m + 0.15 * g) * brk * kf * $ftop * occ;
        opFR += vec3f(2.0, 0.86, 0.28) * refl * (mm / (1.0 + mm / 2.0)) * 1.2 * tex;
      }
    }
  }
  acc.d = max(mix(D0, D1 * $gain, $strength), vec3f(0)) + opFire.d;
  acc.s = max(mix(S0, S1 * $gain, $strength), vec3f(0)) + opFire.s;
}
` + anchor,
  );
  rep(
    'var col = (acc.d + min(acc.s, vec3f(40.0))) * u.k0.x + s.emit * u.k0.w;',
    'acc.s += opFR;\n  var col = (acc.d + min(acc.s, vec3f(40.0))) * u.k0.x + s.emit * u.k0.w;',
  );
  if (lr)
    opt(
      'let k = lrSpill(i.w, n, ao) * mix(1.0, 0.15 + 0.85 * i.vis[3], u.lr[20].x);',
      'let k = lrSpill(i.w, n, ao) * mix(1.0, 0.15 + 0.85 * i.vis[3], u.lr[20].x) * opFk;',
    );
  return c;
}
