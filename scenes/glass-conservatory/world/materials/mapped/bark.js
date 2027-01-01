import { maps, HELP } from './common.js';
const C = 608,
  PAD = 16,
  N = C - 2 * PAD,
  NX = 3,
  NY = 2;
const TILE = [
  [0.8, 0.8],
  [0.6, 0.8],
  [0.64, 0.64],
  [0.5, 0.5],
  [1.0, 1.0],
  [0.35, 0.35],
];

const STY = [
  [5.0, 1.02, 0.86, 1.0],
  [8.5, 1.06, 0.78, 0.8],
  [5.5, 1.05, 0.92, 1.0],
  [4.0, 1.0, 0.68, 0.8],
  [4.5, 1.4, 0.7, 0.65],
];
const v2 = (a) => `vec2f(${a.map((x) => x.toFixed(3)).join(',')})`;
const v4 = (a) => `vec4f(${a.map((x) => x.toFixed(3)).join(',')})`;

const CODE =
  HELP +
  /* wgsl */ `
fn bkAt(id: i32, p: vec2f) -> vec2f {
  let cell = vec2f(f32(id % ${NX}), f32(id / ${NX}));
  return (cell * ${C}.0 + ${PAD}.0 + fract(p) * ${N}.0) / ${v2([NX * C, NY * C])};
}
fn bkG(g: vec2f) -> vec2f { let s0 = g * ${v2([N / (NX * C), N / (NY * C)])}; let lim = ${(32 / (NX * C)).toFixed(4)}; return s0 * min(1.0, lim / max(length(s0), 1e-9)); }
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let st = si.extra.x; let id = clamp(i32(floor(st + 0.5)), 0, 4);
  var tiles = array<vec2f, 5>(${TILE.slice(0, 5).map(v2).join(',')});
  var sty = array<vec4f, 5>(${STY.map(([a, b, c, d], i) => v4([b, c, d, 1.0])).join(',')});
  let P = sty[id]; let T = tiles[id];
  let f = bsFrame(si);
  let uv = f.uv + si.extra.w * 3.0;
  let q = uv / T; let at = bkAt(id, q); let gx = bkG(f.dx / T); let gy = bkG(f.dy / T);
  let cm = textureSampleGrad(matTex0, anisoSamp, at, gx, gy);
  let nm = textureSampleGrad(matTex1, anisoSamp, at, gx, gy);
  let h = nm.z; let cav = nm.w;
  let wq = si.wp.xz + vec2f(si.wp.y * 0.37, -si.wp.y * 0.61);
  let A = bsN(wq * 0.8 + si.extra.w * 5.0);
  let fig = id == 4;
  let calm = select(smoothstep(0.003, 0.014, f.fp), smoothstep(0.006, 0.025, f.fp), fig);
  var col = mix(cm.rgb * 2.0, vec3f(1.0), select(0.1 + 0.45 * calm, 0.3 * calm, fig));
  var alb = si.col.rgb * col * P.x * (0.8 + 0.4 * A.r) * mix(0.93, 1.07, A.a);
  alb *= mix(vec3f(1.05, 1.0, 0.94), select(vec3f(0.95, 1.02, 1.0), vec3f(1.0, 1.0, 0.98), fig), A.b);
  if (fig) {
    let skin = mix(si.col.rgb, vec3f(luma(si.col.rgb)), 0.4) * vec3f(1.07, 1.0, 1.02);
    let big = 1.0 / 2.7;
    let M = textureSampleGrad(matTex0, repSamp, bkAt(4, uv * big + 0.37), bkG(f.dx * big), bkG(f.dy * big)).rgb * 2.0;
    alb = skin * col * P.x * (0.86 + 0.28 * A.r) * mix(1.0, 0.4 + 0.6 * luma(M), 0.8);
  }
  alb *= 1.0 + (cav - 0.6) * 0.5 * P.z;
  let Cd = mix(h, 0.5, calm);
  let lich = smoothstep(0.64, 0.74, A.g * 0.75 + 0.12 + (h - 0.5) * 0.45) * step(st, 1.5) * (1.0 - 0.5 * calm);
  alb = mix(alb, vec3f(0.16, 0.18, 0.13) * (0.6 + 0.8 * h), lich * 0.45);
  let m0 = si.extra.y * 0.8 + (A.r - 0.5) + (Cd - 0.5) * 0.2 - 0.08 + si.n.y * 0.15;
  var mk = smoothstep(0.45, 0.62, m0) * smoothstep(0.0, 0.15, si.extra.y);
  var g = (nm.xy - 0.5) * 2.0 * P.w * (1.0 - 0.6 * calm);
  var hh = h; var cc = cav;
  if (m0 > 0.3 && si.extra.y > 0.0) {
    let mq = f.uv / 0.35; let ma = bkAt(5, mq); let mx = bkG(f.dx / 0.35); let my = bkG(f.dy / 0.35);
    let mm = textureSampleGrad(matTex1, anisoSamp, ma, mx, my);
    let cu = mix(mm.z, 0.5, calm * 0.7);
    mk = smoothstep(0.47, 0.6, m0 + (cu - 0.5) * 0.4 + (0.6 - cav) * 0.3) * smoothstep(0.0, 0.15, si.extra.y);
    alb = mix(alb, mossCol(cu, A.g) * (0.55 + 1.4 * cu * cu), mk);
    g = mix(g, (mm.xy - 0.5) * 2.0 * (1.0 - 0.6 * calm), mk * 0.8);
    hh = mix(h, mm.z, mk); cc = mix(cav, mm.w, mk);
  }
  let wet = si.extra.z;
  s.albedo = mix(alb, wetAlbedo(alb, 0.8), wet * 0.8);
  s.roughness = mix(mix(P.y + cm.a - 0.5, 0.95, mk), 0.42, wet);
  s.specular = select(0.36, 0.32, id == 4);
  s.ao = (0.5 + 0.5 * si.col.a) * clamp(mix(1.0, 0.86 + (cc - 0.6) * 1.2, P.z), 0.0, 1.0);
  s.n = bsBump(si.n, f, g);
  s.model = vec4f(hh, cc, mk, 0.0);
  return s;
}`;
export default {
  textures: maps('bark', { cell: C, pad: PAD, cols: NX, gain: [...STY.map((x) => x[0]), 5.0], cav: 1.6 }),
  edit: (src) => src.slice(0, Math.max(0, src.search(/(fn bh|fn materialSurface)\s*\(/))) + '\n' + CODE + '\n',
};
