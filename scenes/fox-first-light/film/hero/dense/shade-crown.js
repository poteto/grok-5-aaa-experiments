import { LOD_WGSL } from '../../lod/wgsl.js';

export const LOOK = {
  near: 0.011,
  floor: 0.35,
  band: 0.12,
  minW: 1.0,
  soft: 1.7,
  contrast: 1.25,
  sun: 1.4,
  amb: 1.0,
  frost: 0.9,
  cover: 1.0,
};
const f = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));

const head = (L) => `${LOD_WGSL}
fn hcK() -> f32 { return max(1.0 + hwU.lz.w, 0.0); }
`;

const geo = (L) => `
struct HcG { clip: vec4f, rib: vec4f, p: vec3f, V: vec3f, T: vec3f, nc: vec3f, keep: f32, up: f32 };
fn hcGeo(g: HwSeg, vi: u32, cm: vec4f) -> HcG {
  var o: HcG;
  let end = (vi & 2u) != 0u; let side = f32(vi & 1u) * 2.0 - 1.0;
  let mid = 0.5 * (g.a.xyz + g.b.xyz);
  let mpp = max(distance(mid, frame.camPos.xyz), 0.1) * hwU.a.x;
  // share of the fine shoots kept at this size on screen; the rest fade out whole and survivors widen
  let band = ${f(L.band)};
  let keep = clamp(pow(${f(L.near)} / mpp, 1.2), ${f(L.floor)}, 1.0);
  let edge = keep * (1.0 + band);
  let q = cm.z;
  let fixedS = q <= 0.0;
  let show = select(saturate((edge - q) / band), 1.0, fixedS);
  let held = clamp(edge - 0.5 * band, 0.05, 1.0);
  let widen = select(1.0 / held, 1.0, fixedS);
  o.keep = keep;
  let P0 = select(g.a.xyz, g.b.xyz, end); let w = select(cm.x, cm.y, end);
  let P = P0 + hwSway(P0, w, frame.camPos.w);
  let d = g.b.xyz - g.a.xyz; let T = d / max(length(d), 1e-5);
  let tc = frame.camPos.xyz - P; let V = normalize(tc);
  let S = hwSide(T, V).xyz;
  let vz = max(dot(-tc, frame.camFwd.xyz), 0.1); let pxW = vz * hwU.a.x;
  let wid = 2.0 * abs(select(g.a.w, g.b.w, end)) * widen * ${f(L.cover)} * hwU.b.w / pxW;
  let wd = max(wid, ${f(L.minW)});
  let fw = mix(${f(L.soft)}, 1.3, smoothstep(1.5, 4.0, wd));
  let hq = 0.5 * (wd + fw);
  let ext = select(-1.0, 1.0, end) * min(0.5 * wd, 1.2) * pxW * 0.4;
  o.clip = frame.viewProj * vec4f(P + S * side * hq * pxW + T * ext, 1.0);
  if (show <= 0.0) { o.clip = vec4f(0.0, 0.0, -1.0, 1.0); }
  o.rib = vec4f(side * hq, min(wid / wd, 1.0) * show * smoothstep(0.3, 0.8, vz), 0.5 * wd, fw);
  o.p = P; o.V = V; o.T = T;
  let nn = V - T * dot(V, T); let N = select(V, normalize(nn + 1e-5), dot(nn, nn) > 1e-5);
  o.nc = normalize(N + S * side * 1.3); o.up = select(-1.0, 1.0, S.y >= 0.0);
  return o;
}
`;

export const patch = (code) => {
  const L = LOOK;
  let c = code;
  const rep = (a, b) => {
    if (!c.includes(a)) throw new Error('shade-crown: ' + a);
    c = c.replace(a, () => b);
  };
  try {
    rep('round_: f32, nc: vec3f) -> HwL {', 'round_: f32, nc: vec3f, hcM: vec4f) -> HwL {');
    rep(
      'let vis = flSunVisCheap(p + L * (0.25 + k.y * 3.5)) * mix(1.0, k.x, 0.75);',
      'let vis = flSunVisCheap(p + L * (0.25 + k.y * 3.5)) * mix(1.0, k.x, hcM.z) * hcM.x;',
    );
    rep('let occ = mix(0.5, 1.0, ao);', 'let occ = mix(0.5, 1.0, ao) * hcM.y;');
    rep(
      '  let card = hwIsCard(g);\n  if (card) {',
      `  let card = hwIsCard(g);
  let hc = g.a.w < 0.0; var hk = k; var hkeep = 1.0; var hm = vec4f(1.0, 1.0, 0.75, 0.0);
  if (hc) {
    let G = hcGeo(g, vi, cm);
    o.pos = G.clip; o.rib = G.rib; o.col.w = G.up;
    p = G.p; V = G.V; nc = G.nc; rnd = smoothstep(1.5, 4.0, G.rib.z) * 0.7; hkeep = G.keep;
    // light that changes from shoot to shoot: its own share of sun, and how squarely it crosses the light
    let st = hcK() * ${f(L.contrast)} * mix(0.55, 1.0, G.keep);
    let tl = dot(G.T, frame.sunDir.xyz); let across = sqrt(max(1.0 - tl * tl, 0.0));
    let own = mix(k.x, cm.w, saturate(st));
    hk.x = own; hk.z = 0.0;
    let gain = max(1.0 + (across * across - 0.75) * 0.9 * st, 0.2);
    let fillK = max(1.0 + ((cm.w - 0.7) * 0.5 + (across - 0.85) * 0.6) * st, 0.3);
    hm = vec4f(gain * (1.0 + 0.07 * saturate(st)) * ${f(L.sun)}, fillK * ${f(L.amb)}, mix(0.75, 0.95, saturate(st)), 1.0);
  } else if (card) {`,
    );
    rep(
      'let l = hwCrown(p, V, n, alb, ao, k, rnd, nc);',
      `var l = hwCrown(p, V, n, alb, ao, hk, rnd, nc, hm);
  if (hwU.lx.x > 0.5) {
    let lv = select(select(5.0, 6.0, card), floor((1.0 - hkeep) * 6.0), hc);
    l.c = lodShade(hwU.lx.x, lv, p, select(nc, normalize(n + V), card), mix(0.45, 1.0, ao) * select(1.0, 0.6 + 0.5 * hk.x, hc), l.c);
    l.fr = vec4f(l.c, 0.0); l.air = vec3f(0.0);
  }
  if (hc) {
    let cat = step(0.8, k.z);
    o.col = vec4f(mix(l.c, l.fr.rgb, l.fr.w * ${f(L.frost)} * (1.0 - cat) * select(1.0, 0.5, k.z < 0.1)) + l.air, o.col.w);
    o.sn = vec4f(0.0);
    return o;
  }`,
    );
    return head(L) + geo(L) + c;
  } catch (e) {
    console.warn(String(e));
    return code;
  }
};
