//
//
import { LOOK } from './dock-look.js';
const PAINT = 1,
  METAL = 2,
  DECK = 3,
  CLOTH = 4,
  WALL = 5,
  GRATE = 6,
  CABLE = 7,
  RIB = 8;
const mulc = (c, k) => c.map((v) => +(v * k).toFixed(3));
const G = LOOK.gantry;
//
export const FAM = {
  col: [PAINT, mulc(G, 0.8), 0.42, 0.6, 'paint-grey', [0.8, 0.8, 0.8]],
  frame: [PAINT, G, 0.42, 0.9, 'paint-grey', [1, 1, 1]],
  frame2: [PAINT, mulc(G, 0.55), 0.5, 0.8, 'paint-grey', [0.6, 0.6, 0.6]],
  dark: [PAINT, [0.05, 0.052, 0.055], 0.65, 0.4, 'paint-black', [1.2, 1.2, 1.2]],
  dim: [PAINT, [0.09, 0.09, 0.092], 0.55, 0.4, 'paint-black', [1.6, 1.6, 1.6]],
  pale: [PAINT, [0.44, 0.42, 0.37], 0.55, 0.8, 'paint-white', [0.7, 0.68, 0.62]],
  jacket: [PAINT, [0.42, 0.4, 0.35], 0.45, 0.9, 'paint-white', [0.65, 0.63, 0.6]],
  green: [PAINT, LOOK.line, 0.4, 0.9, 'paint-grey', [0.5, 0.7, 0.6]],
  wall: [WALL, LOOK.wall, 0.72, 0.8, 'paint-grey', [0.45, 0.45, 0.45]],
  wallq: [WALL, [0.05, 0.05, 0.052], 0.75, 0.5, 'paint-black', [1.2, 1.2, 1.2]],
  unit: [PAINT, [0.4, 0.37, 0.3], 0.45, 0.8, 'paint-white', [0.6, 0.58, 0.52]],
  unit2: [PAINT, LOOK.unit, 0.45, 0.8, 'paint-grey', [0.5, 0.6, 0.7]],
  ochre: [PAINT, [0.55, 0.31, 0.05], 0.45, 0.8, 'paint-safety', [0.8, 0.8, 0.8]],
  oxide: [PAINT, [0.3, 0.08, 0.04], 0.5, 0.9, 'paint-safety', [0.5, 0.3, 0.3]],
  steel: [METAL, [0.42, 0.42, 0.43], 0.38, 0.8, 'steel', [1.2, 1.2, 1.2]],
  alloy: [METAL, [0.68, 0.69, 0.71], 0.3, 0.5, 'anodised', [1, 1, 1]],
  copper: [METAL, [0.75, 0.46, 0.27], 0.34, 0.6, 'anodised-gold', [0.9, 0.7, 0.6]],
  deck: [DECK, LOOK.deck, 0.62, 1.0, 'paint-grey', [0.7, 0.7, 0.7]],
  floor: [DECK, [0.13, 0.13, 0.13], 0.6, 0.9, 'paint-grey', [0.45, 0.45, 0.45]],
  grate: [GRATE, [0.15, 0.15, 0.155], 0.55, 0.8, 'steel', [0.8, 0.8, 0.8]],
  cloth: [CLOTH, [0.46, 0.43, 0.37], 0.85, 0.6, 'mli-cloth', [0.75, 0.72, 0.68]],
  tarp: [CLOTH, [0.2, 0.21, 0.17], 0.85, 0.8, 'mli-cloth', [0.4, 0.4, 0.38]],
  cable: [CABLE, [0.04, 0.04, 0.042], 0.5, 0.2, 'carbon', [1, 1, 1]],
  rib: [METAL, [0.34, 0.35, 0.37], 0.46, 0.6, 'paint-grey', [1, 1, 1]],
  joint: [PAINT, [0.2, 0.205, 0.21], 0.42, 0.8, 'steel', [1, 1, 1]],
  cjoint: [PAINT, mulc(G, 0.7), 0.42, 0.9, 'steel', [1, 1, 1]],
  yard: [PAINT, LOOK.yard, 0.48, 1.0, 'paint-grey', [1, 1, 1]],
  yard2: [PAINT, mulc(LOOK.yard, 0.45), 0.58, 1.0, 'paint-grey', [0.5, 0.5, 0.5]],
  primer: [PAINT, [0.32, 0.15, 0.09], 0.68, 1.0, 'paint-safety', [0.6, 0.5, 0.5]],
};

export function pick(model, part, index, base) {
  const n = String(part.name || '');
  if (part.role) return null;
  let f;
  if (n.startsWith('dk-')) f = FAM[n.slice(3)];
  if (!f) return null;
  return { id: f[0], post: false, data: f[3] * 255, extra: [...f[1], f[2]] };
}

export const wgsl = /* wgsl */ `
fn hx_dock_rep(v: f32, p: f32) -> f32 { return (fract(v / p + 0.5) - 0.5) * p; }
fn hx_dock(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra, id: u32, close: bool) -> MkSurf {
  if (!close) { return s0; }
  let an = abs(i.ng);
  var a0 = 0u; if (an.y > an.x && an.y >= an.z) { a0 = 1u; } else if (an.z > an.x) { a0 = 2u; }
  let j = mk_project(i, a0);
  let T = j.tangent; let B = j.btan;
  let la = length(i.dpx); let lb = length(i.dpy);
  let f = clamp(max(sqrt(la * lb), max(la, lb) / 6.0), 1e-4, 20.0);
  let uv = j.uv; let gx = j.duvx; let gy = j.duvy;
  let wear = f32((x.user.x >> 16u) & 255u) / 255.0;
  var c = x.extra.rgb; var r = x.extra.w; var met = 0.0; var cav = 1.0; var sl = vec2f(0.0);
  var s = mk_default_surf(i.ng);
  // very faint, fine variation only
  let W = textureSampleGrad(mk_tU, mk_s, uv / 1.7 + 0.37, 0, gx / 1.7, gy / 1.7);
  c *= 1.0 + (W.y - 0.5) * 0.05 * wear;
  r += (W.y - 0.5) * 0.06;
  if (id == 2u) {
    met = 0.9; c *= 0.93; r += 0.03; s.aniso = 0.35; s.anisoDir = T;
  } else if (id == 4u) {
    let ts = 3.2; let tb = textureSampleGrad(mk_tB, mk_s, uv / ts, 4, gx / ts, gy / ts);
    sl = tb.xy * mk_fin[4].d.w * 0.6;
    let q = uv / vec2f(2.4, 1.8); let g = fract(q) - 0.5;
    let d = (0.5 - abs(g)) * vec2f(2.4, 1.8);
    let seam = mk_line(min(d.x, d.y), 0.04, f);
    c *= (1.0 - 0.25 * seam) * (0.96 + 0.05 * ofm_h2(vec2i(floor(q)), 3u));
    sl += g * 0.5 * (1.0 - mk_ss(0.06, 0.2, f)); s.sheen = 0.6; s.f0 = 0.03;
  } else if (id == 3u || id == 5u) {
    //                                
    let sz = select(vec2f(6.0, 2.6), vec2f(6.2, 3.1), id == 3u);
    var q = uv / sz; let row = floor(q.y); q.x += ofm_h2(vec2i(i32(row), 1), 5u) * 3.0;
    let cell = vec2i(floor(q)); let h = ofm_h2(cell, 9u); let g = fract(q);
    let d = min(g, 1.0 - g) * sz; let e = min(d.x, d.y);
    let seam = mk_line(e, select(0.03, 0.05, id == 3u), f);
    c *= (0.94 + 0.1 * h) * (1.0 - 0.4 * seam); r += (h - 0.5) * 0.08;
    cav = 1.0 - 0.4 * seam;
    if (id == 5u) { c *= 1.0 - 0.18 * mk_line(hx_dock_rep(uv.x, 1.2), 0.05, f); }
  } else if (id == 6u) {
    let k = max(mk_line(hx_dock_rep(uv.x, 0.3), 0.07, f), mk_line(hx_dock_rep(uv.y, 1.2), 0.05, f));
    c *= mix(0.3, 1.5, k); cav = mix(0.5, 1.0, k); met = 0.5 * k;
  }
  //                                           
  if (id != 2u && id != 4u && id != 7u) { c *= 1.0 - 0.1 * wear; r += 0.04 * wear; }
  c *= mix(0.7, 1.0, i.ao);
  // behind the arm and the module row the same structure is held in a narrower, darker range
  let bp = i.pos - vec3f(-101.0, 0.0, 40.0);
  let top = mix(${LOOK.top.toFixed(2)}, 6.0, mk_ss(-24.0, -14.0, bp.x));
  let qz = mk_ss(-31.0, -24.0, bp.x) * (1.0 - mk_ss(top - 3.0, top + 3.0, bp.y)) * (1.0 - mk_ss(-13.0, -11.0, bp.z)) * mk_ss(-16.0, -13.5, bp.y) * ${LOOK.quiet.toFixed(2)};
  let lum = mk_lum(c);
  let held = mix(vec3f(lum), c, 0.55) / max(lum, 1e-3) * (0.035 + lum * ${LOOK.gain.toFixed(2)});
  c = mix(c, held, qz); met *= 1.0 - 0.7 * qz; r = mix(r, max(r, 0.6), qz); cav *= 1.0 - 0.1 * qz;
  s.albedo = clamp(c, vec3f(0.0), vec3f(1.0));
  s.rough = clamp(max(r, mix(0.25, 0.45, mk_ss(0.04, 0.3, f))), 0.2, 1.0);
  s.metal = saturate(met); s.cavity = cav;
  s.n = normalize(i.ng - T * sl.x - B * sl.y);
  return s;
}
`;
