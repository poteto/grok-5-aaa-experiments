import { computeField } from './history_field.js';
import { toHalf } from '../util.js';

const DOC = `
struct Hist {
  flow: f32,
  pool: f32,
  bend: f32,
  bendW: f32,
  swell: f32,
  sky: f32,
  rust: f32,
  soil: f32,
  drop: f32,
  rise: f32,
  lipFlow: f32,
  y: f32,
  valid: f32,
};
`;

function fitBedding(world, layout) {
  const g = world.info?.geo || layout?.geo;
  return g?.N
    ? [g.X, g.N, g.Z, g.origin || [20, 0, -20]]
    : [
        [0.8809, 0.3194, -0.3492],
        [-0.2469, 0.9397, 0.2366],
        [0.4037, -0.1223, 0.9067],
        [20, 0, -20],
      ];
}

export default {
  name: 'history',
  knobs: { histDbg: 0 },
  async build({ device: d, world, layout, WORLD, services, opts }) {
    const sw = world.info || {},
      wind = layout.wind,
      sea = sw.seaLevel ?? 0;
    const f = computeField(world, { wind, sea, maxN: 512, minCell: 0.4 }),
      n = f.w * f.h;
    const o = new Uint16Array(n * 16),
      h16 = (x) => (x < 0 ? toHalf(-x) | 0x8000 : toHalf(x)),
      put = (l, q, a, b, c, e) => {
        const i = (l * n + q) * 4;
        o[i] = h16(a);
        o[i + 1] = h16(b);
        o[i + 2] = h16(c);
        o[i + 3] = h16(e);
      };
    for (let q = 0; q < n; q++) {
      put(0, q, f.H[q], f.lg(f.A[q]), Math.min(1, Math.max(0, f.F[q] - f.H[q] - 0.12) * 2), f.soil[q]);
      put(1, q, f.lipH[q], f.lowH[q], f.lg(f.lipF[q]), f.lipR[q]);
      put(2, q, f.c1[q], f.c2[q], f.swell[q], f.sky[q]);
      put(3, q, f.drain[q], f.drainW[q], f.form[q], f.formW[q]);
    }
    const t = d.createTexture({
      label: 'histField',
      size: [f.w, f.h, 4],
      format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    d.queue.writeTexture({ texture: t }, o, { bytesPerRow: f.w * 8, rowsPerImage: f.h }, [f.w, f.h, 4]);
    const storm = +(sw.swellHeight ?? opts.matSwell ?? WORLD?.sea?.significantHeight ?? 8);
    services.station.history = f;
    return {
      prep: true,
      f: { x0: f.x0, z0: f.z0, sx: f.w * f.cell, sz: f.h * f.cell, cell: f.cell, sea, top: f.top - sea },
      wind,
      storm,
      bed: fitBedding(world, layout),
      res: [
        { name: 'histT', type: 'a', wgsl: 'texture_2d_array<f32>', value: t.createView({ dimension: '2d-array' }) },
      ],
    };
  },
  code: (B) => {
    const v3 = (a) => `vec3f(${a.map((v) => v.toFixed(4)).join(',')})`,
      f = B.f,
      wl = Math.hypot(...B.wind);
    return /* wgsl */ `${DOC}
var<private> gH: Hist;
const HIST_O = vec2f(${f.x0.toFixed(3)}, ${f.z0.toFixed(3)}); const HIST_S = vec2f(${f.sx.toFixed(3)}, ${f.sz.toFixed(3)}); const HIST_C = ${f.cell.toFixed(4)};
const HIST_TOP = ${Math.max(f.top, 4).toFixed(2)}; const HIST_SEA = ${f.sea.toFixed(3)}; const HIST_WIND = vec2f(${(B.wind[0] / wl).toFixed(4)}, ${(B.wind[1] / wl).toFixed(4)});
const HIST_SWELL = ${B.storm.toFixed(2)};   //
//
const HIST_BED = mat3x3f(${B.bed.slice(0, 3).map(v3).join(', ')}); const HIST_BED_O = ${v3(B.bed[3])};
fn histFetch(xz: vec2f, l: i32) -> vec4f { return textureSampleLevel(histT, sampClamp, (xz - HIST_O) / HIST_S, l, 0.0); }
//
fn histShape(P: vec3f, r: f32) -> f32 {
  var s = 0.0;
  for (var k = 0; k < 8; k++) { let a = f32(k) * 0.7854 + 0.3; let rr = r * (0.7 + 0.3 * f32(k & 1)); s += clamp((P.y - histFetch(P.xz + vec2f(cos(a), sin(a)) * rr, 0).x) / (r * 0.6), -1.0, 1.0); }
  return s / 8.0;
}
fn history_prep(I: MatIn) {
  let P = I.P; let N = gN; let u = (P.xz - HIST_O) / HIST_S;
  var h: Hist; h.y = P.y - HIST_SEA; h.swell = 0.8; h.sky = 1.0; h.rise = max(h.y, 0.0);
  if (all(u > vec2f(0.0)) && all(u < vec2f(1.0))) {
    let side = 1.0 - smoothstep(0.5, 0.85, N.y);
    let o = N.xz / max(length(N.xz), 1e-3);
    let a = histFetch(P.xz - o * side * HIST_C * 0.8, 0);
    let b = histFetch(P.xz, 1);
    let c = histFetch(P.xz + o * side * HIST_C, 1);
    let e = histFetch(P.xz + o * side * HIST_C * 2.0, 2);
    h.pool = a.z * (1.0 - side); h.soil = a.w;
    h.drop = max(0.0, b.x - P.y) * side; h.rise = max(0.0, P.y - c.y) * side; h.lipFlow = b.z;
    h.bend = e.x; h.bendW = e.y; h.swell = e.z;
    h.flow = mix(a.y, b.z * exp(-h.drop / 8.0), side); h.rust = b.w; h.sky = e.w;
    //
    h.valid = 1.0 - smoothstep(3.0, 8.0, c.y - P.y);
  }
  gH = h;
}
fn history_mat(M: Mat, I: MatIn) -> Mat {
  if (su.histDbg < 0.5) { return M; }
  switch (i32(su.histDbg)) {
    case 1: { gMatDebug = vec3f(gH.flow, gH.pool, gH.rust); } case 3: { gMatDebug = vec3f(-gH.bend * 2.0, gH.bend * 2.0, 0.0); }
    case 4: { gMatDebug = vec3f(gH.swell); } case 5: { gMatDebug = vec3f(gH.lipFlow * exp(-gH.drop / 6.0) * step(0.2, gH.drop), exp(-gH.drop / 2.0) * 0.3, exp(-gH.rise / 2.0) * 0.3); }
    case 6: { gMatDebug = vec3f(gH.sky); } case 7: { let s = histShape(I.P, 2.0); gMatDebug = vec3f(-s * 2.0, s * 2.0, 0.0); } case 8: { gMatDebug = vec3f(gH.rust, gH.soil, 0.0); }
    case 9: { let t = histFetch(I.P.xz, 3); gMatDebug = vec3f(t.x, t.y * 2.0, 0.0); }
    default: {}
  }
  return M;
}`;
  },
};
