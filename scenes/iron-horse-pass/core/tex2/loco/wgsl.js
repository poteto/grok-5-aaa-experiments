//
//
//
import { LOCO as L } from '../../../parts/train/model/locoSpec.js';
import { CELL, build } from './plates.js';
import { N, TILE } from './gen.js';

export const BIND = 50,
  PBIND = 51,
  UBIND = 52;
const f = (v) => (+v).toFixed(4);

//
export const K = {
  seam: 1.3,
  rivet: 1.2,
  tone: 0.16,
  crown: 0.25,
  gloss: 1.2,
  streak: 0.4,
  strap: 0.2,
  trimP: 0.08,
  metal: 0.6,
  fine: 0.45,
  far: 2.0,
  sheen: 0.5,
  keep: 0.85,
  trimT: -0.04,
  soot: 0.14,
  wide: 1.1,
  rub: 0.6,
  tgloss: 0.4,
  glint: 0.4,
  tilt: 0.08,
  trimF: -0.05,
  close: 0.6,
};
export const NU = 1;
const k = (n) => `(${f(K[n])})`;

//
export const AT = {
  pick: '  if (hqK != 0u) { hqSurf(i, mid, sub, tg, bi, tender, qn); }',
  out: 'c = hqRimKept(c, ng); }\n',
  body: 'wb_shell(vec2f(st, arc));',
  gloss: 'wbShell(mid, select(tg, 40u, added), vp, qn, px, close);',
  cab: 'wb_cab(vec2f(-vp.x, vp.y));',
  tank: '  hq.ao = min(hq.ao, hqO);\n  hqB3 = g3;\n',
  work: 'fn hqWork() {',
};

export function wgsl(reg = build().reg, has = { gloss: 1, body: 1, cab: 1, tank: 1, work: 1, slot: 36 }) {
  const R = (n) => {
    const r = reg[n];
    return `vec4f(${f(r.x0)}, ${f(r.y0)}, ${f(r.w)}, ${f(r.h)})`;
  };
  const A = (n) => `${reg[n].at}u`;
  const sc = 1 / TILE;
  const rail = Math.atan2(Math.sqrt(L.boilerR ** 2 - 0.09), 0.3);
  return /* wgsl */ `
@group(1) @binding(${BIND}) var t2lT: texture_2d<f32>;
@group(1) @binding(${PBIND}) var<storage, read> t2lP: array<vec4f>;
@group(1) @binding(${UBIND}) var<uniform> t2lU: array<vec4f, ${NU}>;
var<private> t2lO: f32; var<private> t2lG: vec4f; // gloss, added runs, share of the rebuilt runs, streak field
var<private> t2lS: vec2f; // added soot, rubbed
// coverage of a line of half width w at distance d under a pixel of size px
fn t2lL(d: f32, w: f32, px: f32) -> f32 { let e = max(w, px * 0.75); return saturate((e - abs(d)) / px + 0.5) * (w / e); }
fn t2l(i: VO, mid: u32, sub: u32, tg: u32, bi: u32, tender: bool, qn: vec3f, px: f32) {
  t2lO = 1.0; t2lG = vec4f(0.0); t2lS = vec2f(0.0);
  let U = t2lU[0]; let on = U.x * saturate((0.04 - px) * 80.0);
  if (on <= 0.0) { return; }
  let vp = i.vp; let st = -vp.x;
  let lod = max(hL + ${f(Math.log2(N / TILE))} + U.y, U.z);
  var q = vec2f(st, -vp.y); var rg = vec4f(0.0); var at = 0u;
  let shell = !tender && bi == 0u && (tg == 40u || tg == 92u || tg == 43u) && mid <= 1u && i.mat.w < 192u;
  if (bi == 0u) {
    if (shell) { q.y = hqArc(vp); rg = ${R('shell')}; at = ${A('shell')}; }
    else if (tender) {
      if (tg == 140u || tg == 143u) { if (abs(qn.x) > abs(qn.z)) { q.x = vp.z; rg = ${R('end')}; at = ${A('end')}; } else { rg = ${R('side')}; at = ${A('side')}; } }
    } else if (mid == 0u) {
      if (sub == 2u && tg == 0u && abs(vp.z) > 1.5 && qn.z * sign(vp.z) > 0.7) { rg = ${R('cab')}; at = ${A('cab')}; }
      else if (tg == 45u && vp.y < 1.11 && st < 5.0 && i.mat.w < 192u) { q = vec2f(hqL2.x, hqL2.y * ${f(L.cylR)}); rg = ${R('cyl')}; at = ${A('cyl')}; }
    }
  }
  if (rg.z > 0.0) {
    let c = clamp(floor((q - rg.xy) * ${f(1 / CELL)}), vec2f(0.0), rg.zw - 1.0);
    let ix = (at + u32(c.y) * u32(rg.z) + u32(c.x)) * 2u;
    let r = t2lP[ix]; let m = t2lP[ix + 1u]; let e = u32(m.x);
    if (e == 0u) { return; }
    let dist = saturate((px - 0.009) * 110.0);
    let film = saturate((px - 0.0015) * 280.0); // 0 close up, 1 at the nearest film shot
    let sz = r.zw - r.xy; let a = q - r.xy; let b = r.zw - q; let uv = a / sz * 2.0 - 1.0;
    let T = textureSampleLevel(t2lT, sm, q * ${f(sc)} + vec2f(m.w * 0.37, 0.0), lod);
    let br = (T.x - 0.5) * 2.0;
    let fine = (e & 1024u) != 0u; let jacket = (e & 2048u) != 0u;
    let calm = select(1.0, 0.35, (e & 256u) != 0u);
    let boost = on * mix(1.0, ${k('far')}, dist) * select(1.0, 1.2, tender);
    // each sheet sits a little differently and carries its own sheen
    var g = (m.y * ${k('tone')} * (0.4 + 0.6 * film) - uv.y * ${k('crown')} * min(1.0, 0.6 / sz.y)) * calm;
    let sb = (uv.y + 0.2 - m.z * 0.4 + uv.x * 0.15) * 2.4;
    let shn = exp(-sb * sb) - 0.36;
    var gl = (m.z * 0.5 * (0.4 + 0.6 * film) + br * 0.8 + shn * ${k('sheen')} * 1.8) * calm;
    g += shn * ${k('sheen')} * dist * 0.6 * calm;
    // nearest horizontal and vertical edge
    let up = a.y < b.y; let lf = a.x < b.x;
    let dy = select(b.y, a.y, up); let dx = select(b.x, a.x, lf);
    let sy = select(-dy, dy, up); let sx = select(-dx, dx, lf);
    let hy = f32((e >> select(1u, 0u, up)) & 1u); let hx = f32((e >> select(3u, 2u, lf)) & 1u);
    let gap = max(t2lL(dy, 0.0025, px) * hy, t2lL(dx, 0.0025, px) * hx);
    let lip = max(t2lL(sy + 0.008, 0.004, px) * hy, t2lL(sx + 0.008, 0.004, px) * hx * 0.7);
    let shd = saturate(1.0 - sy / 0.035) * step(0.0, sy) * hy;
    g += (1.3 * lip - 0.8 * gap - 0.3 * shd) * ${k('seam')};
    // from afar each lap reads as a broad lit edge over a broad shade
    let w2 = vec2f(sy, sx) / max(0.06, px * 2.5);
    g -= dot(w2 * exp(-w2 * w2), vec2f(hy, hx)) * ${k('wide')} * (0.3 + 0.7 * dist);
    // one row of fasteners inside an edge: fine on thin sheet, heavier on plate
    let rr = select(0.012, 0.008, fine); let ins = rr * 2.6; let pit = select(0.1, 0.12, fine);
    let vy = f32((e >> select(5u, 4u, up)) & 1u); let vx = f32((e >> select(7u, 6u, lf)) & 1u);
    g += max(t2lL(dy - ins, rr * 1.6, px) * vy, t2lL(dx - ins, rr * 1.6, px) * vx) * ${k('strap')} * (0.3 + 0.7 * film + dist);
    let near = saturate(2.6 - px * 240.0);
    let hor = vy > 0.0 && (dy < ins * 2.2 || vx == 0.0);
    if (near > 0.0 && select(vx * step(dx, ins * 2.2), vy * step(dy, ins * 2.2), hor) > 0.0) {
      let len = select(sz.y, sz.x, hor); let pp = len / max(round(len / pit), 1.0);
      let al = (fract(select(a.y, a.x, hor) / pp) - 0.5) * pp;
      let o = select(vec2f(select(ins - dx, dx - ins, lf), al), vec2f(al, select(ins - dy, dy - ins, up)), hor) / rr;
      let aa = max(px / rr, 0.06);
      let hd = saturate((1.0 - length(o)) / aa + 0.5);
      let sh = saturate((1.0 - length(o - vec2f(0.1, 0.35))) / (aa + 0.2) + 0.5) * (1.0 - hd);
      let s = o - vec2f(-0.2, -0.45);
      let h = hd * (0.15 - 0.6 * o.y + 1.4 * exp(-dot(s, s) * 14.0)) - 0.55 * sh;
      g += h * ${k('rivet')} * near * mix(${k('close')}, 1.3, film) * select(1.0, 0.75, fine);
    }
    // runs hanging from the upper edge
    var run = 0.0;
    if ((e & 513u) == 1u) { run = T.w * saturate(1.0 - a.y / 0.5); }
    if (jacket) {
      let nk = saturate(on) * (1.0 - dist);
      // below each handrail bracket and down the sides of the bands
      let bx = (fract((st - ${f(L.sbFront + 0.4)}) / 1.05 + 0.5) - 0.5) * 1.05;
      let by = (q.y - ${f(rail)}) / 0.7;
      let bw = 0.035 + 0.04 * saturate(by);
      let hang = saturate(1.0 - abs(bx) / bw) * step(0.0, by) * saturate(1.0 - by);
      let edge = saturate(1.0 - dx / 0.1) * smoothstep(0.3, 1.0, q.y);
      run = max(run, (T.w * 1.2 + 0.2) * max(hang, edge * 0.5));
      // soot gathers toward the smokebox and over the crown; hands rub the sheet under the rail
      let so = saturate(1.0 - (st - ${f(L.sbBack)}) / 3.0) * (0.6 + 0.4 * saturate(1.2 - q.y * 0.6)) + 0.25 * saturate(1.0 - q.y);
      let rb = smoothstep(0.1, 0.5, br) * saturate(1.2 - abs(q.y - 1.5) * 1.4);
      t2lS = vec2f(saturate(so * (0.8 + 0.5 * br + 0.4 * T.w)) * ${k('soot')}, rb * ${k('rub')}) * on;
      t2lG = vec4f(0.0, run * ${k('streak')} * on, nk, T.w);
      hqDt.y = mix(hqDt.y, smoothstep(0.3, 0.65, hqDt.y + T.w * 0.1), nk * 0.6);
      ${
        has.slot
          ? `if (hqA.x > 0.2 && nk > 0.0) {
        // scale runs below fittings are drawn in toward their core
        let mm = hqU[${has.slot}u]; let bb = hqU[${has.slot + 1}u]; let uv0 = q * mm.xy + mm.zw; let o = vec2f(mm.x * 0.016, 0.0);
        let l = clamp(hqLod, 1.0, 4.0);
        let core = min(hqA.x, min(textureSampleLevel(hqT, smc, clamp(uv0 - o, bb.xy, bb.zw), 0, l).r, textureSampleLevel(hqT, smc, clamp(uv0 + o, bb.xy, bb.zw), 0, l).r));
        hqA.x = mix(hqA.x, max(smoothstep(0.35, 0.7, core + T.w * 0.1), hqA.x * (0.2 + 0.5 * T.w)), nk);
      }`
          : ''
      }
    } else { g -= run * 0.3; }
    g -= run * ${k('streak')} * 0.6;
    gl -= run * 0.4;
    let keep = 1.0 - saturate((hqLtr.x + hqLtr.y + hqLtr.z) * 2.0);
    gl *= on * keep * (0.45 + 0.55 * film);
    t2lG.x = gl;
    let own = select(0.2, ${k('glint')}, jacket);
    let trim = select(mix(select(select(0.0, 0.05, shell), ${k('trimP')} - 0.02 * (1.0 - film), jacket), ${k('trimF')}, dist), ${k('trimT')}, tender);
    t2lO = clamp(1.0 + (g + gl * own) * boost * keep + trim * on * keep, 0.2, 4.0);
    return;
  }
  // one row along the valance of the running board
  if (tg == 19u && !tender && bi == 0u && abs(qn.z) > 0.7 && abs(vp.z) > 1.4 && abs(vp.z) < 1.43 && vp.y > ${f(L.runY - 0.1)}) {
    let o = vec2f((fract(st / 0.12) - 0.5) * 0.12, ${f(L.runY - 0.038)} - vp.y) / 0.012;
    let aa = max(px / 0.012, 0.06); let hd = saturate((1.0 - length(o)) / aa + 0.5);
    let sh = saturate((1.0 - length(o - vec2f(0.1, 0.35))) / (aa + 0.2) + 0.5) * (1.0 - hd);
    let h = (hd * (-0.05 - 0.8 * o.y) - 0.6 * sh) * saturate(2.6 - px * 240.0) + t2lL(o.y * 0.012, 0.015, px) * 0.04;
    t2lO = clamp(1.0 + h * ${k('rivet')} * on, 0.3, 3.0);
    return;
  }
  // running gear
  if (hqK != 1u) { return; }
  let rl = (bi - 7u) % 14u; let uv = select(i.lp.xy, i.lp.yx, rl == 9u || rl == 6u) * ${f(sc)};
  let T = textureSampleLevel(t2lT, sm, uv + f32(bi) * 0.173, lod).xyz * 2.0 - 1.0;
  let v = ((T.y + T.x * 0.5) * ${k('metal')} + T.z * ${k('fine')}) * on;
  t2lG.x = v;
  t2lO = clamp(1.0 + v * ${has.work ? '0.6' : '1.0'}, 0.3, 3.0);
}
${has.work ? 'fn t2lWork() { hqWk2.y += t2lG.x * 0.5; }' : ''}
${has.tank ? `fn t2lTank() { let g = clamp(t2lG.x * ${k('tgloss')}, -0.5, 0.6); hq.gain *= 1.0 + g; hq.r = clamp(hq.r * (1.0 - g * 0.6), 0.08, 0.6); }` : ''}
${has.gloss ? `fn t2lGloss() { let g = exp2(clamp(t2lG.x * ${k('gloss')} + t2lS.y * 0.6, -1.2, 1.0) - 0.08 * t2lG.z); gm.gain *= g; gm.sun *= g; wbJ.y *= g; gm.coatR = clamp(gm.coatR / sqrt(g), 0.06, 0.8); }` : ''}
${has.cab ? `fn t2lCab() { wE.x += t2lG.x * ${k('gloss')} * 0.25; }` : ''}
${
  has.body
    ? `fn t2lBody() {
  wG.y += t2lG.x * ${k('tilt')};
  let nk = t2lG.z;
  // the old runs keep their place and weight and take a cleaner edge
  let w = clamp(exp2(hL) * 30.0, 0.04, 0.3); let j = (t2lG.w - 0.1) * 0.12;
  let v = vec3f(wA.xy, wE.y); let th = vec3f(0.35, 0.2, 0.35);
  let cut = smoothstep(th - w, th + w, v + j * saturate(v / th)) * max(v, vec3f(0.7, 0.4, 0.6));
  let o = mix(v, cut, nk * 0.6);
  let rb = 1.0 - t2lS.y * 0.6;
  wA = vec3f(o.x, o.y * mix(1.0, ${k('keep')}, nk) * rb + t2lG.y, saturate(wA.z + t2lS.x * rb));
  wE = vec3f(wE.x, o.z, wE.z * rb);
}`
    : ''
}
`;
}
