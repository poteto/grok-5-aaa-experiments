//
//
//
import * as L from '../../layout.js';

const EV = L.EVENTS || {};
const slip = EV.driver_slip || [4.9, 5.9],
  tSand = [].concat(EV.sand_on ?? slip[0] + 0.6)[0],
  tGrip = [].concat(EV.grip_returns ?? slip[1] + 0.4)[0];
const tEnd = [].concat(EV.full_pull_restored ?? tGrip + 0.8)[0] + 3.8; //
const S = (t) => (L.trainFrontS ? L.trainFrontS(t) : 0);
//
const fx = (x) => (+x).toFixed(3);

const GEN = /*wgsl*/ `
fn mmRidge(x: f32) -> f32 { return 1.0 - abs(x); }
// vertical drips: returns (density, ...) running toward -v
fn mmDrips(uv: vec2f, cols: f32, sd: f32) -> f32 {
  let w = mgG(uv, vec2f(8, 4), sd) * 0.004;
  let x = (uv.x + w) * cols; let c = floor(x); var acc = 0.0;
  for (var k = -1; k <= 1; k++) {
    let cc = c + f32(k); let id = mgW(vec2f(cc, 0.0), vec2f(cols, 1.0), sd); let h = matH2v(id); let h2 = matH2v(id + vec2f(17, 91));
    if (h2.z < 0.45) { continue; }
    let y = fract(h.y - uv.y + 1.0); let len = 0.15 + 0.6 * h2.x;
    if (y > len) { continue; }
    let t = y / len; let dx = (x - cc - 0.2 - 0.6 * h.x) ; let wd = (0.2 + 0.3 * h.z) * (1.0 + t * 0.8) * (1.0 - 0.6 * t);
    let a = exp(-dx * dx / (wd * wd)) * smoothstep(0.0, 0.03, y) * pow(1.0 - t, 1.3) * (0.5 + 0.5 * h2.y);
    acc = max(acc, a);
  }
  return acc;
}`;

export default {
  name: 'metal',
  extra: [
    ['gear', 14, [0.22, 0.21, 0.2], 0.34, 0.8],
    ['copper', 15, [0.4, 0.26, 0.2], 0.42, 1],
  ],
  genLib: GEN,
  tiles: {
    //
    skin: {
      raw: true,
      size: [1.6, 1.6],
      gen: `fn matGenRaw(uv: vec2f) -> MatRaw {
      let w = vec2f(mgG(uv, vec2f(3), 3.0), mgG(uv, vec2f(3), 4.0)) * 0.06;
      let a = mgF(uv + w, vec2f(3), 8, 0.58, 10.0);
      let b = mgF(uv - w, vec2f(12), 6, 0.62, 30.0);
      // wipe marks: soft arcs
      let ang = mgG(uv, vec2f(4), 7.0) * 2.0;
      let wp = mgF(uv + w * 2.0, vec2f(5, 14), 5, 0.5, 50.0) * 0.6 + mgF(uv.yx + w, vec2f(6, 18), 4, 0.5, 60.0) * 0.5;
      let c = mgC(uv + w * 0.5, vec2f(48), 1.0, 5.0);
      let chip = saturate(1.0 - c.x * 1.6 + mgF(uv, vec2f(64), 3, 0.6, 70.0) * 0.9) * step(0.75, c.z) * (0.5 + c.w * 0.5);
      let sp = saturate(mgG(uv, vec2f(300), 8.0) * 1.5 - 0.5);
      let e = 1.0 / 1024.0;
      let f0 = mgF(uv, vec2f(4), 2, 0.45, 90.0); let f1 = mgF(uv + vec2f(e * 4.0, 0), vec2f(4), 2, 0.45, 90.0); let f2 = mgF(uv + vec2f(0, e * 4.0), vec2f(4), 2, 0.45, 90.0);
      let g0 = mgG(uv, vec2f(220), 99.0); let g1 = mgG(uv + vec2f(e, 0), vec2f(220), 99.0); let g2 = mgG(uv + vec2f(0, e), vec2f(220), 99.0);
      return MatRaw(saturate(vec4f(0.5 + a * 1.25, 0.5 + b * 1.3 + sp * 0.25, 0.5 + wp * 1.2, chip)), saturate(vec4f(0.5 + vec2f(f1 - f0, f2 - f0) * 14.0, 0.5 + vec2f(g1 - g0, g2 - g0) * 0.8)));
    }`,
    },
    //
    flow: {
      raw: true,
      size: [1.5, 2.4],
      gen: `fn matGenRaw(uv: vec2f) -> MatRaw {
      let br = 0.65 + 0.6 * mgF(uv, vec2f(40, 6), 4, 0.6, 1.0);
      let d1 = max(mmDrips(uv, 70.0, 1.0), mmDrips(uv + vec2f(0.37, 0.21), 110.0, 2.0) * 0.7) * br;
      let d2 = mmDrips(uv, 22.0, 3.0) * (0.7 + 0.5 * mgF(uv, vec2f(16, 4), 4, 0.6, 9.0));
      let cur = mgF(uv, vec2f(36, 2), 5, 0.6, 120.0) * 1.3 + mgF(uv, vec2f(4, 2), 3, 0.5, 130.0) * 0.6;
      let c = mgC(uv, vec2f(60, 96), 1.0, 11.0); let sz = 0.08 + 0.3 * c.w * c.w;
      let cl = smoothstep(0.0, 0.3, mgG(uv, vec2f(3, 5), 77.0)); let sp = saturate((sz * 0.6 - c.x) * 12.0) * step(0.8, c.z) * cl;
      let c2 = mgC(uv, vec2f(160, 256), 1.0, 12.0);
      let sp2 = saturate((0.3 - c2.x) * 8.0) * step(0.85, c2.z) * cl;
      return MatRaw(saturate(vec4f(d1, d2, 0.5 + cur, max(sp, sp2))), vec4f(0.0, 0.0, 0.0, 0.0));
    }`,
    },
    //
    brush: {
      size: [1.6, 0.4],
      depth: 0.00003,
      slope: 0.04,
      gen: `fn matGen(uv: vec2f) -> MatTexel {
      let s1 = mgF(uv, vec2f(3, 200), 2, 0.7, 5.0); let s2 = mgF(uv, vec2f(8, 40), 4, 0.55, 15.0);
      let row = floor(uv.y * 160.0); let h = matH2v(vec2f(row, 3.0)); let x = fract(uv.x - h.x); let len = 0.1 + 0.5 * h.y;
      let scr = select(0.0, smoothstep(0.0, 0.05, x) * smoothstep(len, len * 0.6, x), h.z > 0.93);
      let p = mgC(uv, vec2f(160, 40), 1.0, 2.0); let pit = saturate((0.15 - p.x) * 8.0) * step(0.93, p.z);
      let hgt = 0.5 + s1 * 0.5 + s2 * 0.25 - scr * 0.3 - pit * 0.4;
      return MatTexel(vec3f(1.0 + s2 * 0.07 + s1 * 0.05 + scr * 0.08 - pit * 0.3), saturate(hgt), saturate(0.5 + s2 * 0.9 + s1 * 0.5));
    }`,
    },
    //
    oxide: {
      size: 0.5,
      depth: 0.0015,
      slope: 1.2,
      gen: `fn matGen(uv: vec2f) -> MatTexel {
      let w = vec2f(mgG(uv, vec2f(6), 1.0), mgG(uv, vec2f(6), 2.0)) * 0.03;
      let a = mgF(uv + w, vec2f(4), 8, 0.62, 200.0);
      let c = mgC(uv + w, vec2f(22), 1.0, 21.0); let c2 = mgC(uv + w, vec2f(90), 1.0, 22.0);
      let flake = smoothstep(0.0, 0.25, c.y - c.x) * 0.12 * (c.z - 0.3);
      let pit = -0.35 * saturate(1.0 - c2.x * 3.0) * step(0.5, c2.z);
      let fr = mgC(uv - w, vec2f(50), 1.0, 23.0); let freck = saturate(1.0 - fr.x * 2.5 + a) * step(0.7, fr.z);
      let hgt = 0.5 + a * 0.8 + flake + pit;
      let tone = saturate(0.4 + a * 1.3 + freck * 0.5 + (c.w - 0.5) * 0.3);
      let col = mix(mix(vec3f(0.62, 0.66, 0.72), vec3f(1.0), saturate(tone * 2.0 - 0.1)), vec3f(1.75, 1.45, 1.1), saturate(tone * 2.0 - 1.0)) * (1.0 + pit);
      return MatTexel(col, saturate(hgt), tone);
    }`,
    },
  },
  entries: {
    '*': 'matMPaint',
    steel: 'matMSteel',
    gear: 'matMSteel',
    tyre: 'matMSteel',
    brass: 'matMBrass',
    copper: 'matMBrass',
    castIron: 'matMIron',
    iron: 'matMIron',
    smokebox: 'matMSmoke',
    coal: 'matCoal',
    glass: 'matGlass',
    rail: 'matRail',
  },
  flatStubs: `fn matMRunHost(n: vec3f, w: vec2f) {} fn matRunGear(m: MatIn, kind: u32, d: vec4f) -> Surf { return matBase(select(MAT_steel, MAT_paintBlack, kind == 6u), m); } fn matLocoIn(m: MatIn, v: vec3f) -> MatIn { return m; } fn matCarIn(m: MatIn, v: vec3f, k: f32) -> MatIn { return m; } fn matRailSand(s: f32) -> vec2f { return vec2f(0.0); } fn matTrackIn(p: vec3f, n: vec3f, dir: vec3f, s: f32, dep: f32, out: f32, polish: f32, side: f32) -> MatIn { return matIn(p, n); }`,
  wgsl: ({ tex, ref }) => /*wgsl*/ `
// Field set shared by both paths. skin (mottle, grime, sheen, chip); flow (drips, wash, curtain, spatter); sl sheet slope
struct MatMF { skin: vec4f, flow: vec4f, sl: vec2f, peel: vec2f, F: MatFace, macro_: f32, up: f32, side: f32 };
fn matMFields(m: MatIn) -> MatMF {
  var o: MatMF; o.F = matFace(m); o.up = m.n.y; o.side = 1.0 - smoothstep(0.6, 0.9, abs(m.n.y));
  let off = vec3f(m.seed * 41.3, m.seed * 17.9, m.seed * 29.1);
  let A = noise3((m.q + off) / 5.3); o.macro_ = saturate((A.x - 0.5) * 1.6 + 0.5);
  // flow coordinates: u horizontal, v up
  let dn = select(vec2f(m.q.x, m.q.y), vec2f(m.q.z, m.q.y), abs(m.qn.x) > max(abs(m.qn.y), abs(m.qn.z)));
  ${
    tex
      ? `
  let su = (o.F.uv + off.xy) / MAT_TS_metal_skin;
  o.skin = matRaw(MAT_T_metal_skin, su, m, 0); let bb = matRaw(MAT_T_metal_skin, su, m, 1) - 0.5; o.sl = bb.xy; o.peel = bb.zw;
  let fu = (vec2f(dn.x + dn.y * 0.12, dn.y) + off.zx) / MAT_TS_metal_flow;
  o.flow = matRaw(MAT_T_metal_flow, fu, m, 0);
  o.skin.x = mix(o.skin.x, o.macro_, 0.3);`
      : `
  let q = m.q + off; let k1 = matLod(m, 0.12); let k2 = matLod(m, 0.03);
  let B = noise3(q / 0.9); let C = noise3(vec3f(dn.x / 0.28, dn.y / 5.0, (m.q.z + m.q.x * 0.3) / 1.3) + off * 0.1);
  let D = noise3(vec3f(dn.x / 1.1, dn.y / 7.0, 0.37 * m.q.z) + off);
  o.skin = vec4f(mix(o.macro_, saturate((B.x - 0.5) * 1.7 + 0.5), 0.6 * k1), 0.5 + (B.z - 0.5) * 1.3 * k2, 0.5 + (A.y - 0.5) * 1.5, saturate((B.w - 0.72) * 4.0) * k2);
  o.flow = vec4f(saturate((C.x - 0.62) * 3.5) * (0.3 + 0.7 * k2), saturate((D.x - 0.6) * 3.0), saturate(0.5 + (D.y - 0.5) * 0.8 + (C.x - 0.5) * 0.8 * k1 + (C.x - 0.5) * 0.0), 0.03);
  o.flow.z = saturate(0.5 + (C.y - 0.5) * 1.2 * k2 + (D.x - 0.5));
  o.sl = (A.yz - 0.5) * 0.8; o.peel = vec2f(0.0);`
  }
  o.flow = vec4f(o.flow.xy * o.side, mix(0.5, o.flow.z, o.side), o.flow.w);
  return o;
}
fn matMO(m: MatIn, f: MatMF, sc: f32) -> MatS { // oxide sample
  ${
    tex
      ? `return matS(MAT_T_metal_oxide, (f.F.uv + m.seed * 13.7) * sc, m);`
      : `
  let t = f.skin.y; return MatS(mix(vec3f(0.65, 0.68, 0.74), vec3f(1.4, 1.3, 1.2), t), t, f.sl * 0.5, t, 0.0);`
  }
}
fn matMB(m: MatIn, uv: vec2f, f: MatMF) -> MatS { // brushed sample, u along grooves
  ${
    tex
      ? `return matS(MAT_T_metal_brush, uv + m.seed * 7.1, m);`
      : `
  let k = matLod(m, 0.006); let a = noise3(vec3f(uv.x / 2.4, uv.y / 0.22, 0.3 + m.seed)); let b = saturate(0.5 + (a.x - 0.5) * 1.6);
  return MatS(vec3f(1.0 + (b - 0.5) * 0.06 * k), b, vec2f(0.0), mix(0.5, b, k), 0.0);`
  }
}
// coverage mask with soft front
fn matMK(x: f32, cover: f32, soft: f32) -> f32 { let t = mix(1.05 + soft, -0.05 - soft, saturate(cover)); return smoothstep(t - soft, t + soft, x); }
const matMSTEEL = vec3f(0.55, 0.55, 0.56);
const matMGRIME = vec3f(0.050, 0.043, 0.037);
const matMDUST = vec3f(0.075, 0.071, 0.068);
fn matMHeat(t: f32) -> vec3f { // muted temper tint
  let a = mix(vec3f(1.0), vec3f(1.18, 1.04, 0.86), smoothstep(0.0, 0.35, t)); let b = mix(a, vec3f(1.05, 0.92, 1.08), smoothstep(0.3, 0.65, t)); return mix(b, vec3f(0.88, 0.97, 1.15), smoothstep(0.6, 1.0, t)); }
// deposits common to every part
fn matMOver(s0: Surf, m: MatIn, f: MatMF, base: f32, dust: f32, lime: f32) -> Surf {
  var s = s0;
  let top = smoothstep(0.2, 0.9, f.up); let cav = 1.0 - m.ao;
  let du = (0.015 + 0.08 * top) * base * m.age * 1.6 + dust * 0.7 + cav * 0.5;
  let nz = mix(f.skin.x, f.skin.y, 0.5) + (f.flow.z - 0.5) * 0.5;
  s = matLayer(s, matMDUST * (0.85 + 0.3 * f.skin.y), 0.88, saturate(du * (0.2 + 1.6 * nz)) * 0.65);
  if (lime > 0.0) { let l = saturate((f.flow.x * 0.6 + f.flow.y * 0.8 + (f.flow.z - 0.45) * 0.8 + (f.skin.x - 0.5) * 0.6) * lime); s = matLayer(s, vec3f(0.26, 0.255, 0.24) * (0.8 + 0.4 * f.skin.x), 0.92, l * 0.45); }
  if (m.oil > 0.0) { s = matOil(s, saturate(m.oil * (0.2 + 1.1 * f.skin.z) + (f.flow.x + f.flow.w * 0.5) * m.oil)); }
  let so = saturate(m.soot * (0.55 + 0.6 * top));
  if (so > 0.0) { let tr = exp(-2.2 * so * (0.4 + 1.0 * mix(f.skin.x, f.flow.z, 0.5 * f.side) + 0.6 * f.flow.y)); s = matSoot(s, 1.0 - tr); }
  if (m.wet > 0.0) { s = matWet(s, m.wet * (0.6 + 0.6 * f.skin.x), 0.4); }
  s.sky *= m.sky; s.rough = max(s.rough, min(0.2 + m.px * 2.0, 0.4)); s.coatR = max(s.coatR, min(0.12 + m.px * 2.5, 0.3));
  return s;
}
fn matMPaint(id: u32, m: MatIn) -> Surf {
  let f = matMFields(m); let d = matDef(i32(id)); var c = matCol(id, m); let jk = select(0.0, 1.0, id == MAT_jacket);
  let top = smoothstep(0.0, 0.9, f.up);
  let ch = m.age * (0.25 + 0.5 * top) * (0.6 + 0.8 * f.skin.x);
  c = mix(c, matSat(c, 0.8) * 1.08 + vec3f(0.003), ch) * (0.9 + 0.2 * f.skin.y) * matMHeat(m.ext.x * 0.8);
  let r = clamp(d.r + 0.04 * m.age + (f.skin.z - 0.5) * 0.10 + (f.skin.x - 0.5) * 0.07 + (f.flow.z - 0.5) * 0.08 + f.flow.x * 0.03 + 0.2 * m.ext.x, 0.15, 1.0);
  // varnish over paint: one crisp lobe carries most of the reflection, a weak broad one the rest
  var s = surf(c, mix(r, 0.5 + (r - d.r) * 0.8, jk), 0.0, m.n); s.ao = m.ao; s.n = matFaceN(m, f.F, f.sl * (0.012 + 0.03 * jk) + f.peel * 0.015);
  s.f0 = vec3f(mix(0.034, 0.015, jk));
  s.coat = mix(0.3, 0.95, jk) * saturate(0.75 + 0.5 * f.skin.z) * (1.0 - m.ext.x); s.coatR = mix(0.24, 0.15, jk) + 0.12 * f.skin.x + 0.08 * (f.flow.z - 0.5);
  let gr = saturate((f.flow.z - 0.45) * 1.5) * 0.2 * m.age + f.flow.y * 0.25 * m.age;
  s = matLayer(s, mix(c, matMGRIME * 1.1, 0.5), s.rough + 0.1, gr);
  let rk = m.rust + 0.12 * m.age + 0.6 * m.edge * (0.35 + m.wear) + (1.0 - m.ao) * 0.3;
  let soft = 0.05 + saturate(m.px * 25.0) * 0.25;
  let chip = matMK(f.skin.w * 0.55 + f.skin.y * 0.45 + m.edge * 0.15, rk * 0.6, soft);
  if (chip > 0.0) {
    let bare = saturate(m.wear + m.edge * 0.6) * (1.0 - saturate(m.rust * 1.5));
    var u = matMetal(s, mix(matRustC(0.3 + 0.4 * f.skin.x), vec3f(0.42, 0.41, 0.40), bare), bare);
    u.rough = mix(0.85, 0.36, bare); u.coat = 0.0; s = matMix(s, u, chip * 0.85);
  }
  if (m.rust > 0.0) { s = matLayer(s, matRustC(0.55), 0.8, f.flow.x * m.rust * 0.7); }
  return matMOver(s, m, f, 1.0, m.ext.z, m.ext.y);
}
fn matMSmoke(id: u32, m: MatIn) -> Surf {
  let f = matMFields(m); let o = matMO(m, f, 1.3);
  let heat = saturate(m.ext.x + 0.15);
  let c = matCol(id, m) * (0.85 + 0.3 * f.skin.x) * mix(vec3f(1.0), matMHeat(f.macro_ * heat * 1.6), 0.7);
  var s = surf(c * 0.8, 0.6, 0.0, m.n); s.ao = m.ao; s.n = matFaceN(m, f.F, f.sl * 0.03 + o.g * 0.1);
  s.f0 = vec3f(0.055, 0.056, 0.06) * (0.75 + 0.5 * f.skin.z); s.rough = 0.46 + 0.18 * (f.skin.y - 0.3) + 0.1 * (f.macro_ - 0.5);
  s = matLayer(s, matRustC(0.2 + o.aux * 0.5) * o.col * 0.8, 0.9, matMK(o.aux, 0.02 + m.rust * 0.6 + m.edge * 0.25, 0.08) * 0.8);
  s = matLayer(s, vec3f(0.10, 0.10, 0.10), 0.95, saturate((f.skin.x - 0.5) * 1.5 + (1.0 - m.ao)) * 0.2);
  var mm = m; mm.soot = max(m.soot, 0.2 + 0.35 * smoothstep(0.0, 1.0, f.up));
  return matMOver(s, mm, f, 0.5, m.ext.z, m.ext.y);
}
fn matMSteel(id: u32, m: MatIn) -> Surf {
  let f = matMFields(m); var uv: vec2f; var tang = m.ax; let tyre = id == MAT_tyre; let gear = id == MAT_gear;
  if (tyre && m.framed > 0.5) {   // wheel: origin on the axle, spinning about z
    let r = length(m.q.xy); uv = vec2f(atan2(m.q.y, m.q.x) * 0.7, m.q.z + r);
    tang = matW(m, normalize(vec3f(-m.q.y, m.q.x, 1e-4)));
  } else { uv = vec2f(m.q.x, select(m.q.y, m.q.z, abs(m.qn.y) > abs(m.qn.z)) + select(m.q.z, m.q.y, abs(m.qn.y) > abs(m.qn.z))); }
  let b = matMB(m, uv, f);
  var c = select(select(select(vec3f(0.46, 0.455, 0.45), vec3f(0.33, 0.325, 0.32), gear), vec3f(0.52, 0.515, 0.51), tyre), m.col, dot(m.col, m.col) > 0.0) * m.tint * b.col;
  c *= (0.78 + 0.3 * f.macro_) * matMHeat(select(m.ext.x, 0.3 * f.macro_, tyre));
  let r0 = select(select(0.28, 0.36, gear), 0.27, tyre) - 0.07 * m.wear;
  var s = surf(c, matRough(r0 + (b.aux - 0.5) * 0.10 + (f.skin.x - 0.5) * 0.14, b.v), 1.0, m.n);
  s.n = matBump(m, select(vec3f(0, b.g.y, b.g.y), vec3f(0, 0, b.g.y), tyre) * 1.0); s.ao = m.ao; s.tang = tang; s.aniso = select(0.55, 0.6, tyre);
  if (tyre && m.framed > 0.5) { let sd = smoothstep(0.45, 0.8, abs(m.qn.z)); s = matLayer(s, vec3f(0.07, 0.055, 0.047) * (0.8 + 0.5 * f.skin.y), 0.6, sd * 0.85); }
  // grease packs into recesses; an oil film lies over the rest
  let cav = 1.0 - m.ao; var grease = select(select(0.12, 0.32, gear), 0.0, tyre) * (0.5 + m.age) + cav * 0.9 + m.oil * 0.35 - m.wear * 0.3 - m.edge * 0.3;
  if (!tyre && m.framed > 0.5) { grease += 0.5 * (1.0 - smoothstep(0.08, 0.45, length(m.q.xy))); }
  let gk = matMK(mix(f.skin.x, f.macro_, 0.4) + (b.aux - 0.5) * 0.35 + (f.skin.y - 0.5) * 0.25, grease, 0.2 + saturate(m.px * 20.0) * 0.2);
  var g = matLayer(s, vec3f(0.034, 0.029, 0.025) * (0.8 + 0.5 * f.skin.y), 0.42, 1.0); g.coat = 0.5; g.coatR = 0.25;
  s = matMix(s, g, gk * 0.75);
  s = matOil(s, select(select(0.3, 0.5, gear), 0.0, tyre) * (0.5 + f.skin.z) );
  if (m.rust > 0.0) { s = matLayer(s, matRustC(f.skin.y), 0.85, matMK(f.skin.y * 0.5 + f.skin.x * 0.5, m.rust * 0.8, 0.1)); }
  return matMOver(s, m, f, select(0.4, 0.1, tyre), m.ext.z, 0.0);
}
// ---- running gear, cheap enough for the whole motion of a locomotive
// hosts may hand in noise they already sampled
var<private> matMHostN: vec4f; var<private> matMHostW: vec2f;
fn matMRunHost(n: vec3f, w: vec2f) { matMHostN = vec4f(n, 1.0); matMHostW = w; }
// noise along and across the grooves: (streak, oil patches, fine)
fn matMRunN(m: MatIn, uv: vec2f) -> vec3f {
  if (matMHostN.w > 0.0) { return matMHostN.xyz; }
  let o = vec2f(m.seed * 17.3, m.seed * 5.1);
  let N = noise3(vec3f(uv + o, 0.37 + m.seed) / 1.9);
  ${
    tex
      ? `let b = matS(MAT_T_metal_brush, uv + o, m); let k = matRaw(MAT_T_metal_skin, (uv * vec2f(0.6, 1.4) + o) / MAT_TS_metal_skin, m, 0);
  return vec3f(saturate(b.aux), saturate(mix(N.x, k.x, 0.6) * 1.0 + (k.z - 0.5) * 0.5), k.y);`
      : `let k = matLod(m, 0.008); let S = noise3(vec3f((uv.x + o.x) / 3.0, (uv.y + o.y) / 0.3, 0.2)); let F = noise3(vec3f(uv + o, 0.71) / 0.4);
  return vec3f(mix(0.5, saturate(0.5 + (S.x - 0.5) * 1.6), max(k, 0.25) * matLod(m, 0.03)), saturate(0.5 + (N.x - 0.5) * 1.4 + (N.y - 0.5) * 0.6), mix(0.5, saturate(0.5 + (F.y - 0.5) * 1.4), matLod(m, 0.04)));`
  }
}
// kind: 0 rod or link, 1 pin and oiled joint, 2 sliding face, 3 tread, 4 flange, 5 tyre face, 6 painted wheel centre, 7 fixed fitting.
// Rods run along q.x from a pin at q.xy = 0. d = (distance to far pin or 0, |q.z| of the section centre, half thickness below which the web is recessed or 0, half depth).
// Wheels turn about z through the origin. d = (crank radius or 0, |q.z| of the tread plane, tread radius, crank angle).
fn matMRun(m: MatIn, kind: u32, d: vec4f) -> Surf {
  let q = m.q; let wheel = kind >= 3u && kind <= 6u; let r = length(q.xy); let face = abs(m.qn.z);
  var uv = vec2f(q.x, q.y + (abs(q.z) - d.y)); var tang = vec3f(1, 0, 0);
  let radial = q.xy / max(r, 1e-4);
  if (wheel) { uv = vec2f(atan2(q.y, q.x) * d.z, r + abs(q.z) * 2.0); tang = vec3f(-radial.y, radial.x, 0.0); }
  let N = matMRunN(m, uv); let soft = 0.12 + saturate(m.px * 15.0) * 0.3; let cav = 1.0 - m.ao;
  let gr = vec3f(0.030, 0.026, 0.022) * (0.8 + 0.5 * N.z);
  var s = surf(vec3f(0.5), 0.3, 1.0, m.n); s.ao = m.ao; s.sky = m.sky; s.tang = matW(m, tang);
  if (kind == 6u) {
    // black enamel on the centre: oil flung outward from hub and crank pin, brake dust toward the rim
    let pin = vec2f(cos(d.w), sin(d.w)) * d.x; let dp = length(q.xy - pin);
    let rr = r / d.z; let st = noise3(vec3f(radial * 2.2 + m.seed * 9.0, r * 0.35 + m.seed)).x; let st2 = noise3(vec3f(radial * 7.0, r * 0.8 + m.seed * 3.0)).x;
    let fling = (st - 0.5) * 0.6 + (st2 - 0.5) * 0.25 + (N.y - 0.5) * 0.3;
    let oil = smoothstep(0.0, 1.0, 1.15 - rr * 1.2 + fling + select(0.0, (1.0 - smoothstep(0.1, 0.32, dp)) * 0.9, d.x > 0.0) + m.oil * 0.3);
    let dust = saturate((rr - 0.5) * 1.4 + (st - 0.5) * 0.8 + cav * 0.3) * (1.0 - oil * 0.8);
    let c = select(vec3f(0.026, 0.026, 0.027), m.col, dot(m.col, m.col) > 0.0);
    s = surf(c, 0.42, 0.0, m.n); s.ao = m.ao; s.sky = m.sky; s.tang = matW(m, vec3f(radial, 0.0));
    s = matLayer(s, vec3f(0.075, 0.062, 0.054) * (0.8 + 0.4 * N.z), 0.8, dust * 0.55);
    s = matOil(s, oil * 0.9); s.rough = mix(s.rough, 0.3, oil * 0.8); s.coat = 0.0;
    
    return s;
  }
  if (kind == 5u) {
    // machined tyre face, turning brown and dusty; the outer corner stays bright
    let rim = smoothstep(d.z - 0.016, d.z - 0.006, r + (N.x - 0.5) * 0.006);
    s.f0 = mix(vec3f(0.16, 0.15, 0.145), vec3f(0.40, 0.39, 0.38), rim) * (0.9 + 0.2 * N.x) * m.tint; s.rough = mix(0.42, 0.28, rim); s.aniso = 0.5;
    s = matLayer(s, mix(vec3f(0.046, 0.037, 0.032), matRustC(0.1 + N.z * 0.3) * 0.8, 0.5) * (0.85 + 0.3 * N.x) * m.tint, 0.66, saturate(0.9 + (N.y - 0.5) * 0.5) * (1.0 - rim)); s.aniso = select(0.0, 0.5, rim > 0.5);
    return s;
  }
  if (kind == 3u || kind == 4u) {
    let w = abs(q.z) - d.y; let outer = smoothstep(0.02, 0.065, w + (N.x - 0.5) * 0.02);
    s.f0 = vec3f(0.52, 0.515, 0.51) * m.tint * (0.92 + 0.16 * N.x) * matMHeat(0.5 * smoothstep(0.03, 0.06, w));
    s.rough = select(0.24, 0.3, kind == 4u) + (N.x - 0.5) * 0.1 + outer * 0.12; s.aniso = 0.6;
    s.f0 *= mix(1.0, select(0.8, 1.0, kind == 3u), 1.0);
    return matLayer(s, vec3f(0.09, 0.07, 0.058), 0.6, outer * 0.5 * select(1.0, 0.0, kind == 4u));
  }
  // rods, pins, slides, fittings
  var dp = 9.0; var recess = 0.0; var arris = 0.0;
  if (kind == 0u) {
    dp = r; if (d.x > 0.0) { dp = min(dp, length(q.xy - vec2f(d.x, 0.0))); }
    if (d.z > 0.0) { recess = (1.0 - smoothstep(d.z, d.z * 1.3, abs(abs(q.z) - d.y))) * step(0.12, dp); }
    if (d.w > 0.0) { arris = smoothstep(d.w * 0.7, d.w * 0.95, abs(q.y)) * step(0.1, dp); }
  }
  arris = max(arris, m.edge * 0.5);
  let streak = (N.x - 0.5) * select(1.0, 0.5, kind == 0u && d.w < 0.045);
  var film = 0.45; var f0 = vec3f(0.47, 0.465, 0.46); var rough = 0.27; var grime = 0.08 + cav * 0.6;
  s.aniso = 0.6;
  if (kind == 0u) { let near = 1.0 - smoothstep(0.06, select(0.3, 0.6, d.w > 0.06), dp + streak * 0.25); film = 0.4 + 0.5 * near + recess * 0.3 + m.oil; grime += near * 0.3 + recess * 0.35 - arris * 0.2; if (d.w <= 0.05) { f0 *= 0.78; rough = 0.34; film += 0.25; s.aniso = 0.0; grime += 0.08; } }
  if (kind == 1u) { film = 0.9; grime += 0.25; f0 *= 0.85; rough = 0.3; s.aniso = 0.0; arris *= 0.5; }
  if (kind == 2u) { film = 0.3; f0 = vec3f(0.55, 0.55, 0.55); rough = 0.2; grime = cav * 0.3; s.aniso = 0.75; }
  if (kind == 7u) { film = 0.6; f0 *= 0.62; rough = 0.38; grime += 0.2; s.aniso = 0.0; }
  film = saturate(film + m.oil * 0.5 + (N.y - 0.5) * 1.3 + streak * 0.5 - arris * 0.4);
  // oil fills the scratches: darker, a little warmer, tighter
  s.f0 = f0 * m.tint * mix(vec3f(1.0), vec3f(0.66, 0.62, 0.57), film) * (1.0 + streak * 0.18) * (1.0 + arris * 0.15);
  s.rough = rough + streak * 0.12 - film * 0.05 + recess * 0.05;
  // forged faces are never dead flat, so one face catches a gradient of the surroundings
  let wk = select(1.0, 0.4, d.w < 0.045);
  var W = matMHostW; if (matMHostN.w == 0.0) { W = noise3(vec3f(uv * vec2f(0.35, 1.5) + m.seed * 7.0, 0.13)).xy; }
  let crown = select(0.0, clamp(q.y / max(d.w, 0.02), -1.0, 1.0) * 0.07 * smoothstep(0.8, 0.98, face), kind == 0u && d.w > 0.0);
  s.n = matBump(m, vec3f((W.x - 0.5) * 0.05, (W.y - 0.5) * 0.06 + crown + streak * 0.03, 0.0) * wk);
  let gk = saturate(grime * (0.4 + 1.3 * (N.y + streak * 0.5 + (N.z - 0.5) * 0.3)));
  let keep = s.aniso; s = matLayer(s, gr, 0.36, gk); s.aniso = keep;   // hosts switch anisotropy on or off, so it stays constant over a part
  // broad flat faces, such as the crosshead and rod ends, scatter the reflected horizon
  if (kind == 0u && (d.x == 0.0 || d.w > 0.08)) { s.rough += 0.1; } else if (kind == 0u && d.w > 0.05) { s.rough += 0.05 * (1.0 - smoothstep(0.1, 0.25, dp)); }
  s.ao = m.ao * (1.0 - 0.3 * recess);
  return s;
}
fn matRunGear(m: MatIn, kind: u32, d: vec4f) -> Surf { var s = matMRun(m, kind, d); s.rough = max(s.rough, min(0.16 + m.px * 3.0, 0.42)); return s; }
// lite fields for ironwork and rail: two or three taps. (mottle, fine, runs, macro)
fn matMLite(m: MatIn, F: MatFace) -> vec4f {
  let off = vec3f(m.seed * 41.3, m.seed * 17.9, m.seed * 29.1);
  let A = noise3((m.q + off) / 4.1);
  let mac = saturate((A.x - 0.5) * 1.6 + 0.5);
  ${
    tex
      ? `let foot = m.px;
  let su = (F.uv + off.xy) / MAT_TS_metal_skin; let d = foot / MAT_TS_metal_skin;
  let k = matRawD(MAT_T_metal_skin, su, d, 0);
  let dn = select(vec2f(m.q.x, m.q.y), vec2f(m.q.z, m.q.y), F.end > 0.5);
  var run = 0.0; if (abs(m.n.y) < 0.8 && foot < 0.05) { run = matRawD(MAT_T_metal_flow, (dn + off.zx) / MAT_TS_metal_flow, foot / MAT_TS_metal_flow, 0).y; }
  return vec4f(k.x, k.y, run, mac);`
      : `return vec4f(saturate((A.y - 0.5) * 1.7 + 0.5), mix(0.5, saturate((A.z - 0.5) * 1.6 + 0.5), matLod(m, 0.1)), saturate((A.w - 0.6) * 2.0) * 0.5, mac);`
  }
}
// aged oxide of railway ironwork, dark and nearly neutral
fn matMOx(t: f32) -> vec3f { return mix(mix(vec3f(0.045, 0.038, 0.034), vec3f(0.078, 0.054, 0.042), saturate(t * 2.0)), vec3f(0.125, 0.074, 0.048), saturate(t * 2.0 - 1.0)); }
fn matMFinish(s0: Surf, m: MatIn, L4: vec4f, k: f32) -> Surf {
  var s = s0; let top = smoothstep(0.2, 0.9, m.n.y);
  s = matLayer(s, matMDUST * 0.9, 0.9, (m.ext.z * 0.6 + top * 0.08 * m.age) * (0.4 + L4.x) * k);
  if (m.ext.y > 0.0) { s = matLayer(s, vec3f(0.24, 0.235, 0.22), 0.92, saturate((L4.z + (L4.x - 0.4) * 0.6) * m.ext.y) * 0.4); }
  if (m.oil > 0.0) { s = matOil(s, m.oil * (0.4 + L4.x)); }
  if (m.soot > 0.0) { s = matSoot(s, 1.0 - exp(-2.2 * m.soot * (0.55 + 0.6 * top) * (0.4 + L4.w))); }
  if (m.wet > 0.0) { s = matWet(s, m.wet * (0.6 + 0.6 * L4.x), 0.4); }
  s.sky *= m.sky;
  return s;
}
fn matMIron(id: u32, m: MatIn) -> Surf {
  let F = matFace(m); let k = matMLite(m, F); var f: MatMF; f.F = F; f.skin = k; f.sl = k.xy - 0.5;
  var o = matSNone(); if (${ref ? 'true' : 'm.px < 0.02'}) { o = matMO(m, f, 1.4); }
  ${tex ? '' : 'o = MatS(vec3f(0.85 + 0.3 * k.x), k.x, vec2f(0.0), k.x, 0.0);'}
  let given = dot(m.col, m.col) > 0.0; let gain = select(m.tint, m.col / matDef(i32(id)).c * m.tint, given);
  let cast_ = id == MAT_castIron; let rel = (o.col.g - 1.0) * 0.6 + (k.y - 0.5) * 0.4;
  // mill scale and old blacking give way to oxide in patches, first in hollows and low on the piece
  let cover = saturate(select(0.25, 0.02, cast_) + select(0.6, 0.25, cast_) * m.age + m.rust * 1.2 + (1.0 - m.ao) * 0.5);
  let rk = matMK(mix(k.x, o.aux, 0.35) * 0.7 + k.w * 0.3 + k.z * 0.25, cover, 0.14 + saturate(m.px * 15.0) * 0.3);
  let ox = matMOx(saturate(0.15 + o.aux * 0.5 + (k.w - 0.5) * 0.5 + m.rust * 0.25)) * (1.0 + rel);
  let scale = select(vec3f(0.040, 0.038, 0.037), vec3f(0.036, 0.035, 0.034), cast_) * (1.0 + rel * 0.7);
  var s = surf(mix(scale, ox, rk) * gain, mix(0.6, 0.86, rk) + (k.y - 0.5) * 0.12, 0.0, m.n);
  s.f0 = vec3f(mix(select(0.07, 0.08, cast_), 0.035, rk)); s.albedo *= mix(0.8, 1.0, rk);
  if (m.wear > 0.0 || m.edge > 0.0) {
    let wk = matMK(k.y, m.wear * 0.7 + m.edge * select(0.15, 0.3, cast_), 0.1) * 0.6 * (1.0 - saturate(m.soot));
    var u = matMetal(s, vec3f(0.28, 0.27, 0.26), 1.0); u.rough = 0.42; s = matMix(s, u, wk);
  }
  s.n = matFaceN(m, F, o.g * (0.3 + 0.4 * rk)); s.ao = m.ao * (0.85 + 0.15 * o.h);
  return matMFinish(s, m, k, 0.8);
}
fn matMBrass(id: u32, m: MatIn) -> Surf {
  let f = matMFields(m); let cu = id == MAT_copper;
  let bright = select(vec3f(0.88, 0.75, 0.46), vec3f(0.72, 0.50, 0.42), cu); let dull = matCol(id, m) * vec3f(0.95, 0.95, 1.0);
  let t = saturate(m.age * 1.1 + (f.skin.x - 0.5) * 0.8 + (1.0 - m.ao) - m.wear - m.edge * 0.3);
  var s = surf(mix(bright, mix(dull, dull * vec3f(0.5, 0.45, 0.45), smoothstep(0.7, 1.1, t + (1.0 - m.ao))), t), mix(0.22, 0.42, t) + (f.skin.z - 0.5) * 0.1, 1.0, m.n);
  s.ao = m.ao; s.tang = m.ax; s.aniso = 0.3;
  s = matLayer(s, dull * vec3f(0.12, 0.11, 0.10), 0.7, saturate((1.0 - m.ao) * 1.5 + f.flow.y * 0.3 * m.age));
  return matMOver(s, m, f, 0.5, m.ext.z, 0.0);
}
fn matCoal(id: u32, m: MatIn) -> Surf {
  // facets: blocky fragments; bright vitrain bands and dull dusty tops
  let k = matLod(m, 0.08); let F = matFace(m); let q = m.q + m.seed * 9.0;
  let A = noise3(q / 1.7); let B = noise3(q / 0.23);
  var g = vec2f(0.0); var glint = 0.5; var cav = 0.0; var band = 0.5;
  if (k > 0.0) {
    let w = F.uv + (B.xy - 0.5) * 0.03; let C = matCell(vec2f(w.x, w.y * 1.4) * 13.0, 0.9);
    g = (vec2f(C.z, C.w) - 0.5) * 1.3 * k * (1.0 - m.ext.w); cav = (1.0 - smoothstep(0.0, 0.18, C.y - C.x)) * k * (1.0 - m.ext.w); glint = mix(0.5, fract(C.z * 5.7), k);
    band = mix(0.5, matN2(vec2f(q.x * 8.0 + C.z * 9.0, q.y * 90.0)), matLod(m, 0.011));
  }
  let fresh = smoothstep(0.45, 0.7, glint * 0.7 + band * 0.4);
  var s = surf(matCol(id, m) * mix(1.3, 0.75, fresh) * (0.85 + 0.3 * A.x), mix(0.75, 0.3, fresh), 0.0, m.n);
  s.f0 = vec3f(mix(0.04, 0.075, fresh)); s.rough = matRough(s.rough, 0.06 * (1.0 - k)); s.n = matFaceN(m, F, g); s.ao = m.ao * (1.0 - 0.7 * cav) * mix(0.8, 1.0, k);
  s = matLayer(s, vec3f(0.05, 0.048, 0.047), 0.92, saturate(A.y * (0.4 + smoothstep(0.3, 1.0, m.n.y) * 0.5 + cav) - 0.2) * 0.7);
  return matWet(s, m.wet, 0.8);
}
fn matGlass(id: u32, m: MatIn) -> Surf {
  let f = matMFields(m); let g = saturate(m.edge * 0.8 + f.flow.y * 0.4 + (f.skin.x - 0.5) * 0.5) * m.age;
  var s = surf(matCol(id, m), 0.06, 0.0, m.n); s.f0 = vec3f(0.07); s.n = matFaceN(m, f.F, f.sl * 0.01); s.ao = m.ao;
  return matSoot(matLayer(s, matMDUST, 0.6, g * 0.35), m.soot * 0.5);
}

// (sand, crushed needles) on the rail head at arc length s, for the stretch where the drivers slip
fn matRailSand(s: f32) -> vec2f {
  let a0 = ${fx(S(tSand) - 8.1)}; let a1 = ${fx(S(tSand) - 4.6)}; let g = ${fx(S(tGrip) - 4.6)}; let b = ${fx(S(tEnd) - 4.6)};
  let c = ${fx(S(slip[0]) - 10.5)}; let e = ${fx(S(slip[1]) - 5.0)};
  if (s < c - 8.0 || s > b + 1.0) { return vec2f(0.0); }
  // laid behind each sander from the moment sand flows; heaviest until grip returns
  let front = frame.trainPos.w - 4.6;
  let on = step(${fx(tSand)}, frameTime()) * smoothstep(a0 - 0.2, a0 + 0.5, s) * mix(0.6, 1.0, smoothstep(a1 - 0.2, a1 + 0.4, s))
    * (1.0 - smoothstep(front - 0.25, front, s)) * mix(1.0, 0.6, smoothstep(g, g + 4.0, s)) * (1.0 - smoothstep(b - 3.0, b, s)); 
  let nd = smoothstep(c - 6.0, c - 1.0, s) * (1.0 - smoothstep(e, e + 6.0, s));
  return vec2f(on, nd);
}
// Input for a swept rail. s = arc length, dep = metres below rail top, out = metres outward from the rail centre (negative toward gauge),
// dir = world direction of increasing s, polish 0..1 wheel traffic (0 guard rail, 0.5 siding, 1 main line), side = -1 or 1.
fn matTrackIn(p: vec3f, n: vec3f, dir: vec3f, s: f32, dep: f32, out: f32, polish: f32, side: f32) -> MatIn {
  let a = normalize(dir); let b = normalize(vec3f(0, 1, 0) - a * a.y); let c = cross(a, b);
  var m = matInLocal(p, n, vec3f(s, -dep, out), vec3f(dot(n, a), dot(n, b), dot(n, c)), a, b);
  let sd = matRailSand(s) * step(0.75, polish);
  m.ext = vec4f(sd.x, sd.y, 1.0, 2.0 - saturate(polish)); m.seed = 0.3 + 0.2 * side;
  return m;
}
// Rail: polished running band over rusty head sides, web and foot.
// q.x along the rail. With m.ext.w >= 1: q.y = height relative to rail top, q.z across from the rail centre (negative toward gauge when ext.z = 1),
// and polish = 2 - ext.w.
fn matRail(id: u32, m: MatIn) -> Surf {
  let F = matFace(m); let framed = m.framed > 0.5 && m.ext.w > 0.5;
  let alongR = select(m.q.x + m.q.z, m.q.x, m.framed > 0.5); let across = select(0.0, m.q.z, framed);
  let dep = select(0.0, -m.q.y, framed);
  let pol = select(1.0, saturate(2.0 - m.ext.w), framed);
  let uv = vec2f(alongR, across + dep * 1.5);
  let run = noise3(vec3f(alongR / 23.0, uv.y / 0.9 + 0.31 + m.seed, 0.77 + m.seed * 0.1));
  ${
    tex
      ? `let e = max(m.px, 3e-4);
  let br = matRawD(MAT_T_metal_brush, (vec2f(uv.x, uv.y * 0.8) + m.seed * 7.1) / MAT_TS_metal_brush, vec2f(e) / MAT_TS_metal_brush, 0).a;
  let kt = matRawD(MAT_T_metal_oxide, (uv + m.seed * 3.0) * vec2f(1.0, 1.6), vec2f(e * 1.0, e * 1.6), 0); let ox = kt.a; let oc = kt.g * 4.0;`
      : `let kn = matLod(m, 0.02); let N2 = noise3(vec3f(uv.x / 3.0, uv.y / 0.3, 0.3 + m.seed)); let br = mix(0.5, saturate(0.5 + (N2.x - 0.5) * 1.6), max(kn, 0.3));
  let ox = saturate(0.4 + (run.z - 0.5) * 1.5 + (N2.y - 0.5)); let oc = 0.8 + 0.4 * ox;`
  }
  let wob = (ox - 0.4) * 0.008 + (br - 0.5) * 0.004 + (run.x - 0.5) * 0.012;
  let fw = clamp(m.px * 0.5, 0.002, 0.02);
  let g = saturate(m.ext.z); let xc = across + 0.007 * g;      // band sits toward the gauge side
  var head = smoothstep(0.72, 0.9, m.n.y + wob * 6.0);
  if (framed) {
    head = (1.0 - smoothstep(0.024 - fw, 0.027 + fw, abs(xc) + wob)) * (1.0 - smoothstep(0.008, 0.016 + fw, dep));
    let corner = g * (1.0 - smoothstep(0.014, 0.024, dep + wob)) * (1.0 - smoothstep(-0.03, -0.015, across));
    head = max(head, corner * 0.75) * pol;
  }
  // rusty body: scale-dark under the head and on the foot, warmer on the web
  let low = select(0.2, smoothstep(0.05, 0.127, dep), framed);
  var rc = matMOx(saturate(0.3 + ox * 0.6 + (run.x - 0.5) * 0.8)) * (0.8 + 0.25 * oc) * (1.0 - 0.3 * low) * m.tint;
  // grease flung under the gauge corner of the head, and oil marks along the line
  let fling = select(0.0, g * step(across, 0.0) * (1.0 - smoothstep(0.03, 0.08, dep)) * 0.5 * pol, framed);
  let oily = saturate(m.oil + fling + 0.25 * smoothstep(0.5, 0.8, run.y)) * (0.6 + 0.4 * ox);
  rc = mix(rc, vec3f(0.040, 0.036, 0.033), oily);
  var rr = mix(0.8, 0.55, oily);
  // running band
  let center = select(1.0, 1.0 - smoothstep(0.010, 0.026, abs(xc)), framed);
  var hf = matMSTEEL * (0.82 + 0.12 * run.x + 0.14 * (br - 0.5));
  var hr = 0.29 + (br - 0.5) * 0.12 + (run.y - 0.5) * 0.12 + 0.25 * (1.0 - pol) + 0.12 * (1.0 - center);
  var ha = vec3f(0.0); var coat = 0.0; var an = 0.7;
  // crushed wet needles: dark greasy smear
  if (m.ext.y > 0.0) {
    let nk = matMK(saturate((run.y - 0.5) * 1.5 + 0.5) * 0.6 + br * 0.4, m.ext.y * 0.6, 0.15) * 0.5;
    ha = vec3f(0.07, 0.052, 0.025) * nk; hf = mix(hf, vec3f(0.04), nk) * mix(vec3f(1.0), vec3f(0.82, 0.78, 0.72), nk); hr = mix(hr * (1.0 - 0.25 * nk), 0.3, nk); coat = nk; an *= 1.0 - nk;
  }
  var s = surf(rc, mix(rr, hr, head), 0.0, m.n);
  s.albedo = mix(rc, ha, head); s.f0 = mix(vec3f(0.04), hf, head); s.ao = m.ao;
  s.tang = m.ax; s.aniso = an * head; s.coat = coat * head; s.coatR = 0.2;
  s.n = matBump(m, vec3f((run.z - 0.5) * 0.01, 0.0, (br - 0.5) * 0.05 + (run.y - 0.5) * 0.03) * head + vec3f(0.0, (ox - 0.4) * 0.15, 0.0) * (1.0 - head));
  // sand: crushed chalk dragged along the band, grains and drifts beside it
  let sd = m.ext.x;
  if (sd > 0.0) {
    let D = noise3(vec3f(alongR / 5.0, (across + dep) / 0.25, 0.4 + m.seed));
    let band = smoothstep(0.05, 0.7, head);
    let chalk = sd * saturate(0.6 + (br - 0.5) * 1.4 + (D.x - 0.5) * 1.8 + (run.y - 0.5) * 0.6);
    let top = smoothstep(0.6, 0.95, m.n.y);
    let grains = sd * top * select(0.0, 0.4, framed) * saturate(0.5 + (ox - 0.4) * 0.8 + (D.y - 0.5) * 0.6) * select(1.0, 0.6, dep > 0.05);
    s = matLayer(s, mix(vec3f(0.30, 0.285, 0.26), MATP_sand, saturate(D.x)) * (0.85 + 0.3 * br), 0.85, max(chalk * band * 0.9, grains * (1.0 - band) * 0.8));
  }
  s.sky *= m.sky; s.rough = max(s.rough, min(0.2 + m.px * 3.0, 0.42));
  if (m.soot > 0.0) { s = matSoot(s, m.soot * (1.0 - head)); }
  if (m.wet > 0.0) { s = matWet(s, m.wet * (1.0 - 0.5 * head), 0.8); }
  return s;
}

// Fills weather inputs from a position v in the locomotive's frame (x forward, y up, z right, origin on the rail at the front coupler).
fn matLocoIn(m0: MatIn, v: vec3f) -> MatIn {
  var m = m0; let back = -3.9 - v.x; let up = smoothstep(-0.1, 0.8, m.n.y);
  // plume scrub along the boiler top, widening backward
  let wa = 0.5 + max(back, 0.0) * 0.12;
  let plume = smoothstep(-0.6, 0.4, back) * exp(-max(back, 0.0) / 14.0) * (1.0 - smoothstep(wa * 0.4, wa * 1.6, abs(v.z))) * smoothstep(2.9, 3.8, v.y);
  m.soot = max(m.soot, saturate(plume * (0.5 + 0.5 * up) * 0.95 + 0.12 * up * step(2.0, v.y)));
  // heat at stack and smokebox
  m.ext.x = max(m.ext.x, (1.0 - smoothstep(0.3, 1.4, length(v - vec3f(-3.9, 4.1, 0.0)))) * 0.8);
  // scale below the clack valves and washouts
  let cd = (v.x + vec3f(6.0, 9.6, 11.4)) / vec3f(0.35, 0.25, 0.2); let ck = dot(exp(-cd * cd), vec3f(1.0, 0.8, 0.7));
  m.ext.y = max(m.ext.y, saturate(ck * (1.0 - smoothstep(3.3, 3.6, v.y)) * smoothstep(2.0, 2.8, v.y)));
  // oil around the motion, thrown backward
  let mo = smoothstep(-12.5, -10.5, v.x) * (1.0 - smoothstep(-3.6, -3.0, v.x)) * (1.0 - smoothstep(1.2, 2.0, v.y)) * smoothstep(0.5, 0.9, abs(v.z));
  m.oil = max(m.oil, mo * 0.45);
  // road dust from below
  m.ext.z = max(m.ext.z, (1.0 - smoothstep(0.3, 1.8, v.y)) * 0.3 * (1.0 - 0.6 * mo));
  // the body itself hides much of the surroundings from the running gear
  m.sky *= mix(0.6, 1.0, smoothstep(1.6, 2.6, v.y)) * mix(0.6, 1.0, smoothstep(0.5, 1.0, abs(v.z) + max(v.y - 3.0, 0.0)));
  m.wear = max(m.wear, up * (1.0 - smoothstep(0.03, 0.08, abs(v.y - 2.18))) * smoothstep(0.95, 1.1, abs(v.z)) * 0.6);
  return m;
}
// The same for tenders and cars: k = 0..1 how far back in the train (front cars collect more soot).
fn matCarIn(m0: MatIn, v: vec3f, k: f32) -> MatIn {
  var m = m0; let up = smoothstep(0.2, 0.9, m.n.y);
  m.soot = max(m.soot, up * smoothstep(1.0, 3.5, v.y) * mix(0.6, 0.25, k));
  m.sky *= mix(0.6, 1.0, smoothstep(0.7, 1.4, v.y));
  return m;
}
`,
};
