//
import { rangeWGSL } from '../../range/gpu.js';
import { CRAG_DIRS } from '../horn/crag.js';

export const LOOK = {
  gain: 1.0,
  sun: 1.55,
  snowSun: 1.0,
  ice: 0.9,
  amb: 0.85,
  bounce: 0.5,
  bnc0: 0.14,
  fill: 2.3,
  sharp: 0.5,
  rock: 0.68,
  snow: 0.1,
  det: 1.0,
  fine: 0.95,
  csh: 0.65,
  grey: 0.35,
  desat: 0.1,
  air: 0.64,
  airL: 1.1,
  airX: 0.00005,
  wrap: 0.03,
  forest: 1.0,
  gul: 1.0,
  brk: 0.75,
  micro: 0.85,
  larch: 0.8,
  dbg: 0,
  crisp: 0.8,
  warm: 1.1,
  foot: 0.2,
  form: 0.5,
  airR: 0.9,
  hill: 0.9,
  stain: 0.8,
  scar: 0.8,
  scree: 0.8,
  drift: 0.8,
  face: 0.5,
  bias: 0.8,
  tone: 0.75,
  hold: 0.5,
  edge: 0.9,
  lin: 0.9,
  ts: 1.0,
  pen: 0.6,
  grain: 0.6,
  sfill: 0.4,
  talb: 1.35,
  veg: 0.7,
  farSnow: 1.5,
  shadeK: 0.78,
  crev: 0.9,
  pool: 0.04,
  poolH: 900.0,
  cano: 1.0,
  capK: 1.0,
  slab: 0.45,
  bed: 1.6,
  cool: 0.4,
  farK: 0.45,
  west: 1.6,
  //
  oK: 0.86,
  oFoot: -0.08,
  oD: 0.3,
  oIce: 1.0,
};
export const KEYS = Object.keys(LOOK);
const f = (v) => (+v).toFixed(5);

//
//
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const FRAMES = [];
for (const [hz, up] of [
  [0.75, 0.6614],
  [0.45, 0.893],
])
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4,
      nx = Math.cos(a),
      nz = Math.sin(a);
    FRAMES.push([
      [-nz, 0, nx],
      [-nx * hz, up, -nz * hz],
    ]);
  }
FRAMES.push([
  [1, 0, 0],
  [0, 0, 1],
]);
const v3 = (a) => `vec3f(${a.map(f).join(',')})`;
const frameSel = ([T, V], key) => {
  const a = dot3(key, T),
    b = dot3(key, V);
  let bi = 0,
    bs = -1e9;
  CRAG_DIRS.forEach((q, i) => {
    const s = q[0] * a + q[1] * b;
    if (s > bs) {
      bs = s;
      bi = i;
    }
  });
  return `vec4f(${[0, 1, 2, 3].map((i) => (i === bi ? '1.0' : '0.0')).join(',')})`;
};
const FRAME_WGSL = (key) => /* wgsl */ `
var<private> HFT = array<vec3f, 17>(${FRAMES.map((F) => v3(F[0])).join(',')});
var<private> HFV = array<vec3f, 17>(${FRAMES.map((F) => v3(F[1])).join(',')});
var<private> HFS = array<vec4f, 17>(${FRAMES.map((F) => frameSel(F, key)).join(',')});
struct HFr { T: vec3f, V: vec3f, sel: vec4f, rise: f32, uv: vec2f, a: vec2f, b: vec2f };
fn hnFrame(nc: vec3f, n: vec3f, p: vec3f, dx: vec3f, dy: vec3f) -> HFr {
  var k = 16;
  if (nc.y < 0.88) { k = (i32(floor(atan2(nc.z, nc.x) / 0.785398 + 8.5)) & 7) + select(0, 8, nc.y > 0.6); }
  var f: HFr; f.T = HFT[k]; f.V = HFV[k]; f.sel = HFS[k];
  let nl = dot(n, HN_L); let rs = max(nl, 0.0) / sqrt(max(1.0 - nl * nl, 0.05));
  f.rise = 0.25 + 1.4 * rs / (1.0 + 0.7 * rs);
  f.uv = vec2f(dot(p, f.T), dot(p, f.V)); f.a = vec2f(dot(dx, f.T), dot(dx, f.V)); f.b = vec2f(dot(dy, f.T), dot(dy, f.V));
  return f;
}
fn hnTap(f: HFr, l: i32, size: f32, off: vec2f) -> vec4f { let s = 1.0 / size; return textureSampleGrad(hnCrag, rgRep, f.uv * s + off, l, f.a * s, f.b * s); }
struct HRk { g: vec3f, h: f32, t: f32, sh: f32 };
fn hnRock(f: HFr, size: f32, off: vec2f, k: f32, lit: bool) -> HRk {
  let t = hnTap(f, 0, size, off) - 0.5;
  var r: HRk; r.g = (f.T * t.x + f.V * t.y) * 4.0 * k; r.h = t.z * 5.0; r.t = t.w * 5.0; r.sh = 0.0;
  if (lit) { r.sh = smoothstep(-0.12, 0.18, dot(hnTap(f, 1, size, off), f.sel) * 2.5 * k * 1.2 - f.rise); }
  return r;
}
const HN_WIND = vec3f(0.92, 0.0, 0.39); // prevailing wind of the bake, in world space
`;

const UNI = /* wgsl */ `
@group(1) @binding(7) var<uniform> hnU: array<vec4f, ${Math.ceil(KEYS.length / 4)}>;
${KEYS.map((k, i) => `fn U_${k}() -> f32 { return hnU[${i >> 2}][${i & 3}]; }`).join('\n')}`;
//
export const AIRK = /* wgsl */ `
fn owOnR() -> bool { return frame.envP[0].x > 0.5; }
fn owAirD(p: vec3f, eye: vec3f, dist: f32) -> f32 { return mix(dist, distance(owAt(p), eye), U_oD()); }
fn hnAirK(p: vec3f, dist: f32, seam: f32) -> vec2f {
  let far = smoothstep(8000.0, 20000.0, dist);
  let low = exp(-max(p.y - 500.0, 0.0) / 600.0);
  let k0 = mix(U_air(), U_airL(), far) + U_foot() * low;
  let extra = U_airX() * max(dist - 8000.0, 0.0) * (0.6 + 0.6 * exp(-max(p.y - 600.0, 0.0) / 1500.0));
    // mist pooled in the hollows between ridges, patchy over a kilometre or two
  let pn = 0.5 + 0.3 * sin(p.x / 900.0 + 1.7 * sin(p.z / 1300.0)) + 0.2 * sin(p.z / 700.0 + p.x / 1700.0 + 2.0);
  let pool = U_pool() * exp(-max(p.y - U_poolH() * 0.6, 0.0) / (U_poolH() * 0.45)) * smoothstep(0.3, 0.8, pn) * smoothstep(5000.0, 7000.0, dist);
  let ok = select(0.0, 1.0, owOnR());
  let k1 = k0 * mix(1.0, U_oK(), ok) + U_oFoot() * low * ok;
  return vec2f(mix(1.0, k1, seam), (extra + pool) * seam);
}`;
export const AIR_STEP = 8;
//
export const airWGSL = (air) =>
  air +
  UNI +
  AIRK +
  /* wgsl */ `
@group(1) @binding(0) var aMaps: texture_2d_array<f32>;
@group(1) @binding(1) var aH: texture_2d<f32>;
@group(1) @binding(2) var aOut0: texture_storage_2d<rgba16float, write>;
@group(1) @binding(3) var aOut1: texture_storage_2d<rgba16float, write>;
@group(1) @binding(4) var<uniform> aG: vec4f;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = textureDimensions(aOut0); if (id.x >= n.x || id.y >= n.y) { return; }
  let ij = vec2i(id.xy) * ${AIR_STEP} + ${AIR_STEP / 2};
  let uv = aG.xy + vec2f(ij) * aG.z;
  let p = vec3f(uv.x, textureLoad(aH, ij, 0).x, -uv.y);
  let seam = textureLoad(aMaps, ij, 3, 0).z;
  // solved once from a fixed eye among the film cameras, so no frame inside a shot pays for it
  let eye = vec3f(0.0, 60.0, 280.0); let dv = p - eye; let dist = length(dv);
  let A = alpsAir(eye, dv / dist, dist); let K = hnAirK(p, owAirD(p, eye, dist), seam);
  let c1 = alpsAirMix(vec3f(2.0), A, K.x, K.y); let c2 = alpsAirMix(vec3f(4.0), A, K.x, K.y);
  let g = (c2 - c1) * 0.5; let b = c1 - 2.0 * g;
  let fl = alpsAirMix(vec3f(-1000.0), A, K.x, K.y);
  textureStore(aOut0, vec2i(id.xy), vec4f(g, sunAtt(p)));
  textureStore(aOut1, vec2i(id.xy), vec4f(b, max(fl.g, -6.0)));
}`;

export const drawWGSL = (G, key, air, clay, far, pre) =>
  rangeWGSL(1300, 1900, true) +
  air +
  UNI +
  AIRK +
  /* wgsl */ `
@group(1) @binding(4) var hnMaps: texture_2d_array<f32>;
@group(1) @binding(5) var hnSamp: sampler;
@group(1) @binding(6) var hnH: texture_2d<f32>;
@group(1) @binding(9) var hnCrag: texture_2d_array<f32>;
${pre ? '@group(1) @binding(8) var hnAir: texture_2d_array<f32>;' : ''}
const HN_O = vec2f(${f(G.u0)}, ${f(G.v0)}); const HN_C = ${f(G.c)}; const HN_N = vec2f(${G.nx}.0, ${G.ny}.0);
const HN_L = vec3f(${key.map(f).join(',')});
const LOD = ${f(Math.log2(4 / G.c))};
struct HVO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) @interpolate(flat) sky: vec3f };
@vertex fn vs(@location(0) g: vec3f, @location(1) t: vec4f) -> HVO {
  let ij = min(vec2i(t.xy + g.xy * t.z), vec2i(${G.nx - 1}, ${G.ny - 1}));
  let h = textureLoad(hnH, ij, 0).x - g.z * t.z * HN_C * 3.0;
  let uv = HN_O + vec2f(ij) * HN_C;
  let p = vec3f(uv.x, h, -uv.y);
  return HVO(frame.viewProj * vec4f(p, 1.0), p, fieldE(fieldCoarse(vec3f(-1500.0, 2500.0, 0.0)), normalize(vec3f(-0.2, 0.8, 0.5))));
}
fn hnN(t: vec2f) -> vec3f { let a = t * 2.0 - 1.00392; return normalize(vec3f(a.x, sqrt(max(1.0 - dot(a, a), 0.02)), -a.y)); }
${FRAME_WGSL(key)}

@fragment fn fs(i: HVO) -> GOut {
  let p = i.w; let dx = dpdx(p); let dy = dpdy(p); let fw = max(length(dx), length(dy));
  let duv = vec2f(p.x, -p.z);
  let sc = 1.0 / (HN_C * HN_N); let uv = ((duv - HN_O) / HN_C + 0.5) / HN_N;
  let ga = vec2f(dx.x, -dx.z) * sc; let gb = vec2f(dy.x, -dy.z) * sc;
  let A = textureSampleGrad(hnMaps, hnSamp, uv, 0, ga, gb);
  let Nf = hnN(A.xy);
  let clr = (A.z - 0.5) * 0.16;
  let pen = 0.006 + fw * 0.0015;
  let vis = smoothstep(-pen, pen, clr + 0.004);
  let sky = A.w; let Ls = HN_L;
  ${
    clay
      ? `let ce = dot(frame.sunE.rgb, vec3f(0.33));
  return makeOut(vec3f(0.14 * ce) * (1.5 * max(dot(Nf, Ls) + 0.05, 0.0) * vis + 0.4 * sky * (0.6 + 0.4 * Nf.y)), p, p);`
      : `
  let B = textureSampleGrad(hnMaps, hnSamp, uv, 1, ga, gb);
  let C = textureSampleGrad(hnMaps, hnSamp, uv, 2, ga, gb);
  let D = textureSampleGrad(hnMaps, hnSamp, uv, 3, ga, gb);
  let Nb = hnN(textureSampleLevel(hnMaps, hnSamp, uv, 0, max(LOD + 2.5, 0.5)).xy);
  let Nc = hnN(textureSampleLevel(hnMaps, hnSamp, uv, 0, max(LOD + 4.5, 2.0)).xy);
  let pot = (B.x - 0.5) * 6.0 + U_snow() - U_farSnow() * smoothstep(9000.0, 12000.0, length(duv)); let tal = B.y; let fl = B.z; let fo0 = B.w;
  let ice = C.x; let zone = C.y; let own = C.z; let bnc = C.w * C.w * 0.5;
  let cav = (D.x - 0.5) * 3.0; let cav2 = (D.y - 0.5) * 3.0; let seam = D.z;
  let w = smoothstep(0.05, 0.6, own);
  let q = rgPos(p); let qx = rgPos(dx); let qy = rgPos(dy);
  var col = vec3f(0.0);
  if (w > 0.0) {
    let dv = p - frame.camPos.xyz; let dist = length(dv); let vd = dv / dist; let V = -vd;
    let rr = length(duv);
    let Z1 = textureSampleLevel(rgDet, rgRep, (duv + p.y * vec2f(0.5, 0.3)) / 1400.0, 3, 1.0); let Z2 = textureSampleLevel(rgDet, rgRep, duv / 6000.0 + 0.3, 3, 2.0);
    let n1 = saturate((Z1.z - 0.5) * 2.2 + 0.5); let n2 = saturate((Z2.z - 0.5) * 2.2 + 0.5); let n3 = saturate((Z1.w - 0.5) * 3.0 + 0.5); let n4 = saturate((Z2.w - 0.5) * 2.5 + 0.5);
    let iceK = smoothstep(0.3, 0.8, ice);
    let steepK = 1.0 - smoothstep(0.55, 0.85, Nf.y);

    let wear = (D.w - 0.5) * 2.0;
    let lit = clr > -pen - 0.02 * U_edge() && dot(Nb, Ls) > -0.35;

    // surface detail on fixed planes, one scale in metres along both axes. Faces seen edge-on lean their plane
    // a little toward the valley so the grain stays resolved on screen.
    let toV = normalize(vec3f(-p.x, 0.0, -p.z));
    var nsel = normalize(mix(Nc, Nb, 0.3) + toV * U_face() + vec3f(0.12 * (n3 - 0.5), 0.0, 0.12 * (n1 - 0.5)));
    let F = hnFrame(nsel, Nb, p, dx * U_bias(), dy * U_bias());
    let scarT = saturate(wear * 1.3) * U_scar();
    // rock character: fractured cliffs carry the full relief, clean slabs almost none
    let rough = smoothstep(0.2, 0.7, zone);
    let zk = mix(mix(U_slab(), 1.1, rough), 0.4, iceK);
    ${
      far
        ? `let D1 = hnRock(F, 2600.0, vec2f(0.1, 0.3), 0.9 * U_det() * U_farK(), lit);
    let D2 = hnRock(F, 1100.0, vec2f(0.61, 0.17), 0.5 * U_fine() * U_farK(), false);
    let K1 = hnTap(F, 2, 1500.0, vec2f(0.1, 0.3)); let K2 = vec4f(0.0, 0.0, 0.5, 0.0);
    let D3 = HRk(vec3f(0.0), 0.0, 0.0, 0.0);`
        : `let D1 = hnRock(F, 1100.0 * U_ts(), vec2f(0.1, 0.3), 0.85 * U_det() * zk, lit);
    let D2 = hnRock(F, 430.0 * U_ts(), vec2f(0.61, 0.17), 0.85 * U_fine() * zk, lit);
    let D3 = hnRock(F, 190.0 * U_ts(), vec2f(0.37, 0.71), 0.6 * U_micro() * mix(0.5, 1.0, rough), false);
    let K1 = hnTap(F, 2, 1100.0 * U_ts(), vec2f(0.1, 0.3)); let K2 = hnTap(F, 2, 430.0 * U_ts(), vec2f(0.61, 0.17));`
    }
    let scar = max(scarT * smoothstep(0.2, 0.55, scarT + 0.3 * D2.h + 0.2 * D3.h), K1.y * 0.45 * U_scar() * steepK * smoothstep(1000.0, 1300.0, p.y));
    let calm = ${far ? 'U_farK()' : 'mix(0.5, 1.0, rough)'};
    // bedding on some faces: strata on one dip, each a darker riser under a paler ledge
    var Gb = vec3f(0.0); var bedT = 0.0; var ledge = 0.0;
    ${
      far
        ? ''
        : `let bedK = smoothstep(0.42, 0.6, n4 * 0.7 + 0.3 * n2 + 0.12 * (0.5 - rough)) * steepK * (1.0 - iceK) * U_bed();
    if (bedK > 0.01) {
      let bq = (p.y + 0.22 * p.x + 0.1 * p.z + 14.0 * (n1 - 0.5) + 4.0 * D1.h) / 46.0;
      let bi = floor(bq); let bt = fract(bq);
      let h1 = fract(sin(bi * 12.9898) * 43758.5453); let h2 = fract(sin(floor(bq * 0.27) * 78.233) * 43758.5453);
      let aa = 1.0 - smoothstep(8.0, 20.0, fw);
      let brkB = smoothstep(0.25, 0.6, n3 + 0.3 * (h1 - 0.5));
      let k = bedK * aa * mix(0.4, 1.0, brkB);
      ledge = smoothstep(0.72, 0.8, bt) * (1.0 - smoothstep(0.95, 1.0, bt)) * k;
      let riser = (1.0 - smoothstep(0.0, 0.12, bt)) * k;
      Gb = vec3f(0.0, -0.5 * ledge + 0.25 * riser, 0.0);
      bedT = ((h1 - 0.5) * 0.5 * aa + (h2 - 0.5) * 0.6) * bedK - 0.5 * riser + 0.2 * ledge;
    }`
    }
    let Gd = D1.g + (D2.g + D3.g) * (1.0 - 0.4 * scarT) + Gb;
    let rel = (D1.h * 0.6 + D2.h * 0.5 + D3.h * 0.3) * calm; let tv = (D1.t * 0.35 + D2.t * 0.4 + D3.t * 0.4 * U_grain()) * U_tone() * calm + bedT;
    let csh = (1.0 - (1.0 - D1.sh) * (1.0 - D2.sh)) * calm;
    let hold = (K1.z - 0.5) + 0.7 * (K2.z - 0.5);
    let cleft = max(K1.w, 0.7 * K2.w) * calm;
    // water stains: those traced over the landform, broken into finer streaks that hang from lips in the relief
    let stain = saturate((saturate(-wear * 1.6) * (0.55 + 0.9 * K1.x + 0.5 * K2.x) + (0.55 * K1.x + 0.3 * K2.x) * steepK * calm) * U_stain()) * (1.0 - scar);

    // scree: chutes, levees and rubble down the fall line
    var S1 = vec4f(0.5); var S2 = vec4f(0.5);
    ${
      far
        ? ''
        : `if (tal > 0.15 || (pot > -1.2 && iceK < 0.9)) { S1 = hnTap(F, 3, 520.0, vec2f(0.2, 0.6)); }
    if (tal > 0.15) { S2 = hnTap(F, 3, 210.0, vec2f(0.7, 0.1)); }`
    }
    let srel = ((S1.z - 0.5) * 0.8 + (S2.z - 0.5) * 0.6) * 5.0 * U_scree(); let stone = ((S1.w - 0.5) * 0.8 + (S2.w - 0.5) * 0.6) * 5.0 * U_scree();
    let Gs = (F.T * ((S1.x - 0.5) + 0.8 * (S2.x - 0.5)) + F.V * ((S1.y - 0.5) + 0.8 * (S2.y - 0.5))) * 3.0 * U_scree();

    // wind: exposure of this slope, and drifts drawn out along the wind
    let expo = dot(Nb, HN_WIND) * 1.5;
    var W1 = vec4f(0.5, 0.5, 0.5, 0.0);
    let wa = vec3f(-HN_WIND.z, 0.0, HN_WIND.x);
    ${
      far
        ? ''
        : `if (pot > -1.3) { let ws = 1.0 / 560.0; let sh2 = vec2f(0.0, 0.8);
      W1 = textureSampleGrad(hnCrag, rgRep, (vec2f(dot(p, HN_WIND), dot(p, wa)) + p.y * sh2) * ws, 4, (vec2f(dot(dx, HN_WIND), dot(dx, wa)) + dx.y * sh2) * ws, (vec2f(dot(dy, HN_WIND), dot(dy, wa)) + dy.y * sh2) * ws); }`
    }
    let drift = (W1.z - 0.5) * 2.5 * U_drift();
    let Gw = (HN_WIND * (W1.x - 0.5) + wa * (W1.y - 0.5)) * 2.0 * U_drift();

    // snow lies on treads, in clefts and hollows and along the drainage. Thin cover near its edge lets the
    // tops of blocks break through; deep cover buries all but the largest ribs.
    let talc0 = smoothstep(0.35, 0.7, tal);
    let brkR = (max(D1.h, -1.0) * 0.75 + D2.h * 0.35 + D3.h * 0.1 + 0.1 * tv) * mix(0.45, 0.65, steepK) - U_hold() * 0.7 * hold * mix(0.5, 1.0, steepK);
    let capD = smoothstep(0.5, 1.4, pot) * U_capK();
    let brk = mix(brkR, 0.25 * srel, talc0) * mix(1.0, 0.25, iceK) * mix(1.0, 0.5, capD) * U_brk();
    let gul = U_gul() * (1.0 - 0.5 * iceK) * (0.5 * clamp(cav, -1.0, 1.2) + 0.4 * smoothstep(0.3, 0.7, fl) * smoothstep(-1.8, -0.6, pot));
    let pc = clamp(pot, -2.5, 1.4 + 0.6 * capD);
    let thin = 1.0 - smoothstep(0.2, 1.3, pc);
    let sp = pc - brk * mix(0.8, 1.25, thin) + gul + 0.3 * drift + 0.25 * clamp(expo, -0.5, 0.5) * U_drift() - 0.5 * scarT + 0.5 * ledge * smoothstep(-1.2, -0.3, pot);
    let swd = 0.03 + 0.008 * min(fw, 16.0);
    // the low tongue of the great glacier, once hidden behind the nearer ridges: weathered ice between
    // moraine lines that run with the flow, buried under debris toward its snout and margins
    let tongue = ${far ? '0.0' : 'select(0.0, U_oIce(), owOnR()) * smoothstep(0.15, 0.6, ice) * smoothstep(1500.0, 1050.0, p.y + 160.0 * (n1 - 0.5)) * (1.0 - smoothstep(840.0, 1320.0, distance(p.xz, vec2f(-900.0, -6000.0))))'};
    var deb = 0.0; var Gt = vec3f(0.0); var ogv = 0.0;
    ${
      far
        ? ''
        : `if (tongue > 0.01) {
      let fd2 = vec2f(-0.6, 0.8); let ac2 = vec2f(0.8, 0.6);
      let fq = vec2f(dot(p.xz, ac2), dot(p.xz, fd2) - 0.5 * p.y);
      let M1 = textureSampleLevel(rgDet, rgRep, fq / vec2f(520.0, 3200.0) + vec2f(0.04 * n2, 0.0), 3, 1.5);
      let M2 = textureSampleLevel(rgDet, rgRep, fq / vec2f(230.0, 1500.0) + 0.4, 3, 1.5);
      let R1 = hnTap(F, 3, 600.0, vec2f(0.45, 0.2));
      let wide = textureSampleLevel(hnMaps, hnSamp, uv, 2, 4.5).x;
      let low = smoothstep(1350.0, 900.0, p.y);
      let lines = smoothstep(0.56, 0.66, M1.z) + 0.5 * smoothstep(0.6, 0.7, M2.w);
      deb = saturate(lines * (0.45 + 0.5 * low) + (1.0 - smoothstep(0.3, 0.7, wide)) * 0.8 + (R1.z - 0.5) * 1.2 + 0.5 * low * low + 0.22);
      // dirt bands bowing across the flow
      ogv = 0.5 + 0.5 * sin((fq.y + 60.0 * (n1 - 0.5) + 200.0 * (wide - 0.7)) / 22.0);
      Gt = (F.T * (R1.x - 0.5) + F.V * (R1.y - 0.5)) * 3.0 + D1.g * 1.5;
    }`
    }
    let snow = smoothstep(-swd, swd, sp - tongue * max(deb - 0.35, 0.0) * 6.0) * smoothstep(-2.2, -1.7, pot);

    // grey granite and gneiss: tonal drift between masses and blocks, ochre iron staining on old faces,
    // dark water stains, pale fresh breaks
    let tn = saturate(0.5 + 0.6 * (n2 - 0.5) + 0.3 * (n1 - 0.5) + 0.25 * (0.5 - zone));
    var cRock = mix(vec3f(0.085, 0.078, 0.072), vec3f(0.17, 0.155, 0.14), tn) * U_rock();
    let iron = smoothstep(0.3, 0.8, n4 * 0.7 + 0.3 * n1 + 0.25 * D1.t) * (1.0 - scar);
    cRock *= mix(vec3f(1.0), mix(vec3f(0.97, 1.0, 1.04), vec3f(1.12, 1.0, 0.86), iron), U_warm());
    cRock *= max(1.22 + 0.5 * tv + 0.32 * rel + 0.25 * D3.h * U_grain() - 0.15 * smoothstep(0.25, 0.8, fl) - 0.25 * saturate(cav) + 0.18 * saturate(-cav2) - 0.35 * cleft, 0.4);
    cRock *= mix(vec3f(1.0), vec3f(0.5, 0.5, 0.52), stain);
    cRock = mix(cRock, vec3f(0.25, 0.238, 0.222) * U_rock() * max(1.0 + 0.3 * tv + 0.2 * rel, 0.5), scar * 0.8);
    // scree takes the tone of the rock above it; fresh debris is paler, damp beds and old levees darker
    var cTal = mix(vec3f(0.2, 0.193, 0.185), mix(vec3f(0.15, 0.147, 0.143), vec3f(0.24, 0.228, 0.215), tn), 0.5) * U_rock() * U_talb();
    cTal *= mix(vec3f(1.0), vec3f(1.1, 1.0, 0.88), iron * 0.8 * U_warm());
    cTal *= max(1.0 + 0.5 * stone + 0.25 * srel + 0.2 * (n1 - 0.5) + 0.9 * wear * U_scar(), 0.4);
    let alt = p.y - 0.1 * max(rr - 8200.0, 0.0);
    let talc = smoothstep(0.4, 0.6, tal - 0.3 * rel + 0.2 * srel + 0.15 * stone);
    let vg = smoothstep(-0.05, 0.1, (1050.0 - alt) / 200.0 + 4.0 * (Nb.y - 0.74) + 0.6 * (n1 - 0.5) + 0.6 * (n2 - 0.5) - 0.3 * rel - 1.5 * talc) * smoothstep(0.66, 0.76, Nb.y + 0.05 * D2.h) * U_veg();
    var cVeg = mix(vec3f(0.1, 0.085, 0.06), vec3f(0.06, 0.062, 0.04), smoothstep(0.3, 0.7, n1 + 0.3 * fl));
    cVeg = mix(cVeg, vec3f(0.1, 0.08, 0.055), 0.4 * smoothstep(0.5, 0.7, n2)) * max(1.0 + 0.25 * rel + 0.3 * tv, 0.4);
    var alb = mix(mix(cRock, cTal, talc), cVeg, vg);
    let rock = (1.0 - talc) * (1.0 - vg);
    let Ns = normalize(mix(Nf, Nb, ${far ? '0.5' : '0.15 * (1.0 - rough)'}) + (Nf - Nb) * U_sharp() * calm);
    let talv = talc * (1.0 - vg);
    let Gall = Gd * (rock + 0.5 * vg) + Gs * 1.3 * talv;
    var N = normalize(Ns - (Gall - Ns * dot(Gall, Ns)));
    var ao = 1.0 - (0.45 * rock + 0.25 * vg) * saturate(-rel * 0.9) - 0.3 * talv * saturate(-srel) - 0.2 * cleft * rock;
    var micro = 1.0 - U_csh() * csh * (rock * (1.0 - 0.5 * scarT) + 0.4 * vg) - 0.3 * talv * saturate(-srel * 0.7);
    var wrap = U_wrap();
    let dens = max(fo0 * smoothstep(0.55, 0.68, Nb.y + 0.08 * (n1 - 0.5) + 0.04 * D2.h), (1.0 - seam) * smoothstep(0.5, 0.7, Nb.y)) * U_forest();
    if (dens > 0.01) {
      let ouv = p.xz + p.y * vec2f(0.3, -0.25); let odx = dx.xz + dx.y * vec2f(0.3, -0.25); let ody = dy.xz + dy.y * vec2f(0.3, -0.25);
      let T1 = textureSampleGrad(rgDet, rgRep, ouv / 260.0, 1, odx / 260.0, ody / 260.0);
      let T3 = textureSampleGrad(rgDet, rgRep, ouv / 600.0 + 0.4, 1, odx / 600.0, ody / 600.0);
      let cov = 1.0 - exp(-dens * 3.6 / max(dot(V, Nf), 0.3));
      let res = 1.0 - smoothstep(3.0, 14.0, fw);
      let stand = 0.5 * (T1.z + T3.z);
      let crown = mix(1.0, smoothstep(0.0, 0.4, T1.z + (dens - 0.45) * 0.8), res * 0.6);
      let k = saturate(cov * crown * 1.2);
      let share = smoothstep(0.55, 0.68, (0.5 * n4 + 0.5 * n1) * 0.8 + 0.25 * smoothstep(400.0, 950.0, p.y) + (T3.w - 0.5) * 0.5) * 0.6 * U_larch();
      let cc = mix(vec3f(0.026, 0.037, 0.019), vec3f(0.105, 0.08, 0.03), share) * mix(0.6 + 0.8 * T3.z, 0.3 + 1.6 * stand, res) * U_cano();
      alb = mix(alb, cc, k);
      let cs = (T1.xy + T3.xy) * 2.0 - 2.0;
      N = normalize(mix(N, normalize(Ns - vec3f(cs.x, 0.0, cs.y)), k));
      ao = mix(ao, 0.45 + 0.75 * stand, k); micro = mix(micro, 0.85 * mix(1.0, 0.5 + 0.8 * T1.z, res), k); wrap = mix(wrap, 0.2, k);
    }
    // snow: deep drifts bury the relief, thin cover follows it; runnels score the steeper slopes and
    // grit from the walls above greys the snow in chutes and along its edge
    let deep = smoothstep(0.0, 1.0, sp);
    let runK = steepK * (1.0 - 0.8 * iceK) * U_drift();
    let run = (S1.z - 0.5) * 5.0 * runK;
    let edgeS = 1.0 - smoothstep(0.0, 0.35, sp);
    let grit = saturate(0.5 * smoothstep(0.45, 0.9, fl) * steepK + 0.6 * saturate(wear) + 0.4 * stain) * U_drift();
    var cSnow = vec3f(0.8, 0.82, 0.86) * (1.0 + 0.05 * drift - 0.06 * saturate(-run));
    cSnow = mix(cSnow, vec3f(0.5, 0.49, 0.48), saturate(0.25 * grit * (0.6 + 0.4 * stone + 0.4 * D2.t) + 0.12 * edgeS));
    // glacier ice: crevasses bow across the flow and crowd into seracs in the icefalls; bare ice shows blue low down
    var Gc = vec3f(0.0); var crev = 0.0;
    ${
      far
        ? ''
        : `if (iceK > 0.01) {
      let fallK = saturate(zone * 1.3);
      let fl2 = normalize(Nc.xz + vec2f(1e-4, 0.0));
      let wob = (n1 - 0.5) * 50.0 + (n2 - 0.5) * 80.0;
      // crevasses follow the contours of the ice, which run across its flow
      let ph = (p.y + wob) / 30.0;
      let ci = floor(ph);
      let seg = textureSampleLevel(rgDet, rgRep, vec2f(p.x / 700.0 + ci * 0.37, p.z / 700.0 + ci * 0.61), 3, 1.0).z;
      let tri = abs(fract(ph) - 0.5) * 2.0;
      let aa = 1.0 - smoothstep(10.0, 24.0, fw);
      let open = smoothstep(0.7, 0.9, tri) * smoothstep(0.54 - 0.1 * fallK, 0.6 - 0.1 * fallK, seg);
      crev = open * iceK * U_crev() * mix(0.3, 1.0, fallK) * mix(0.3, 1.0, aa) * smoothstep(0.97, 0.85, Nb.y);
      let bare = iceK * smoothstep(1350.0, 1000.0, p.y) * (0.5 + 0.5 * n2);
      cSnow = mix(cSnow, vec3f(0.62, 0.70, 0.78), 0.55 * bare);
      cSnow = mix(cSnow, vec3f(0.2, 0.32, 0.48), saturate(crev) * 0.8);
      // moraine lines along the flow
      let mor = smoothstep(0.62, 0.7, textureSampleLevel(rgDet, rgRep, vec2f(p.x / 260.0, p.z / 3000.0), 3, 1.0).z) * bare;
      cSnow = mix(cSnow, vec3f(0.3, 0.29, 0.28), 0.35 * mor);
      Gc = (vec3f(fl2.x, 0.0, fl2.y) * (fract(ph) - 0.5) * 1.4 * aa + D1.g * 1.5) * (0.1 + fallK) * iceK * U_crev();
      cSnow = mix(cSnow, vec3f(0.55, 0.66, 0.8), 0.35 * fallK * iceK);
      crev = max(crev, open * tongue * 0.8 * mix(0.4, 1.0, aa));
    }
    if (tongue > 0.01) {
      let iceC = mix(vec3f(0.58, 0.64, 0.72) * (0.85 + 0.25 * ogv), vec3f(0.30, 0.30, 0.30), saturate(deb * 1.4));
      cSnow = mix(cSnow, mix(iceC, vec3f(0.2, 0.3, 0.44), saturate(crev) * 0.7), tongue);
      Gc += Gt * tongue;
    }`
    }
    let Gsn = Gw * 1.3 + Gs * 0.4 * runK + Gd * mix(0.45, 0.15, deep) * (1.0 - talc0) * (1.0 - 0.5 * iceK) + Gc;
    let Ns2 = normalize(mix(Ns, Nb, 0.4 * deep) - (Gsn - Ns * dot(Gsn, Ns)));
    alb = mix(alb, cSnow, snow);
    N = normalize(mix(N, Ns2, snow));
    ao = mix(ao, 1.0 - 0.15 * saturate(-run) - 0.1 * edgeS - 0.4 * saturate(crev), snow * 0.85); micro = mix(micro, (1.0 - 0.25 * csh * (1.0 - deep)) * (1.0 - 0.5 * saturate(crev)), snow);

    let n0 = dot(Nb, Ls) + wrap; let nf = dot(normalize(mix(Nb, Nc, 0.5)), Ls) + wrap;
    let nl = mix(dot(N, Ls) + wrap, nf + 0.7 * (dot(N, Ls) + wrap - nf), U_form()) + U_crisp() * dot(N - Ns, Ls) * (1.0 - 0.75 * snow);
    let mdl = clamp(-0.5 * cav - 0.5 * cav2 - 0.3 * rel * rock, -1.2, 1.0);
    let dRock = mix(pow(max((nl + 0.2) / 1.2, 0.0), 0.65), 0.95 * max(nl + 0.05, 0.0), smoothstep(0.4, 0.8, n0)) * max(1.0 + 0.35 * mdl, 0.35);
    let dSnow = max(nl, 0.0) * clamp(1.0 + 2.0 * dot(Nb - Nc, Ls) + 1.2 * dot(N - Nb, Ls) - 0.5 * cav2 - 0.3 * cav, 0.4, 1.5);
    // relief of the wall breaks the edge of cast shadows and lets single facets catch light past the terminator
    let ek = U_edge() * calm * (rock * (1.0 - 0.6 * snow) + 0.3 * talv);
    let pen2 = 0.006 + fw * 0.0015 * U_pen();
    let vis2 = smoothstep(-pen2, pen2, clr + 0.004 + 0.022 * ek * clamp(rel, -1.2, 1.2) + 0.012 * snow * iceK * drift);
    let term = smoothstep(-0.25, 0.1, n0 + 0.45 * ek * dot(N - Nb, Ls));
    let dRock2 = mix(dRock, 1.5 * max(nl + 0.02, 0.0) * max(1.0 + 0.35 * mdl, 0.35), U_lin());
    let dh = U_sun() * mix(dRock2, U_snowSun() * mix(1.0, U_ice(), iceK) * mix(1.0, 0.55, tongue) * dSnow, snow) * term;
    ${pre ? 'let a0 = textureSampleLevel(hnAir, hnSamp, uv, 0, 0.0); let a1 = textureSampleLevel(hnAir, hnSamp, uv, 1, 0.0);' : ''}
    let sun = vis2 * micro * ${pre ? 'a0.w' : 'sunAtt(p)'};
    let dark = 1.0 - vis2 * term;
    var skyE = i.sky * (0.7 + 0.5 * N.y);
    skyE = mix(skyE, vec3f(lum(skyE)), U_desat() * (1.0 - snow));
    let occ = mix(sky * sky * 1.3 + 0.1, sqrt(sky), snow * 0.6);
    let fd = normalize(vec3f(-0.55, 0.7, 0.45));
    // the western flank left of the great glacier gets firmer modelling in shade
    let west = ${far ? '0.0' : 'U_west() * (1.0 - smoothstep(-1300.0, -800.0, p.x)) * smoothstep(-3200.0, -2600.0, p.x)'};
    let model = U_fill() * (1.0 + 0.5 * west) * dark * (2.4 * dot(Nb - Nc, fd) + 1.4 * dot(N - Nb, fd) + 0.7 * (Nb.y - 0.6) + 0.6 * (dot(Nb, fd) - 0.45));
    let amb = skyE * occ * ao * U_amb() * mix(1.0, U_shadeK() * (1.0 + 0.15 * west), dark) * clamp(1.0 + 0.6 * (N.y - Nb.y) + 0.6 * mdl + model + U_sfill() * (1.0 + 0.8 * west) * dark * (1.2 * dot(N - Ns, fd) + 0.5 * (D2.h + D3.h) * rock + (0.5 + 0.6 * srel + 1.0 * wear) * talv), 0.12, 3.0);
    let bounce = mix(frame.sunE.rgb, vec3f(lum(frame.sunE.rgb)), 0.6 * snow) * mix(1.0, 0.4, snow) * (bnc * U_bounce() * ao + U_bnc0() * dark * (1.0 - sky) * saturate(dot(N, normalize(vec3f(-0.95, -0.1, 0.3))) + 0.4) * ao) * vec3f(1.0, 0.93, 0.86);
    let sunC = mix(frame.sunE.rgb, vec3f(lum(frame.sunE.rgb)), mix(U_grey(), 0.3, snow));
    col = alb * (sunC * dh * sun + amb + bounce) * U_gain() * mix(U_hill(), 1.0, smoothstep(4200.0, 5600.0, rr + 600.0 * smoothstep(700.0, 1100.0, p.y)));

    // a cool cast over the range, stronger with distance
    let coolK = U_cool() * mix(0.6, 1.4, smoothstep(8000.0, 18000.0, dist));
    col = mix(col, col * vec3f(0.9, 0.98, 1.12), saturate(coolK) * (1.0 - 0.5 * snow));
    ${
      pre
        ? 'col = max(col * a0.xyz + a1.xyz, vec3f(a1.w));'
        : `let air = alpsAir(frame.camPos.xyz, vd, dist); let K = hnAirK(p, owAirD(p, frame.camPos.xyz, dist), seam);
    col = alpsAirMix(col, air, K.x, K.y);`
    }
    if (U_dbg() > 4.5) { let ce = dot(frame.sunE.rgb, vec3f(0.33)); return makeOut(vec3f(0.14 * ce) * (1.5 * max(dot(Nf, Ls) + 0.05, 0.0) * vis + 0.4 * sky * (0.6 + 0.4 * Nf.y)), p, p); }
    if (U_dbg() > 0.5) { col = select(select(select(vec3f(vis, sky, bnc * 3.0), vec3f(tal, ice, zone), U_dbg() > 1.5), vec3f(snow, fo0, seam), U_dbg() > 2.5), vec3f(scar, talc, stain), U_dbg() > 3.5); }
  }
  if (w < 1.0) {
    let M = rgFetch(q.xz, qx.xz, qy.xz, 0, -8192.0, 1.0 / 16.0, 0.5);
    let fuv = ((q.xz + 8192.0) / 16.0 + 0.5) / 1024.0;
    let X = textureSampleLevel(rgMaps, rgClamp, fuv, 8, 1.0);
    let bn = -(M.g0.xy * 2.0 - 1.0);
    let M0 = rgDir(normalize(vec3f(bn.x, sqrt(max(1.0 - dot(bn, bn), 0.02)), bn.y)));
    let r = rangeBaked(q, rgDir(M0), fw, qx, qy, M, X);
    let o2 = smoothstep(-8.0, 8.0, (M.g0.z - 0.5) * 120.0 + 4.8);
    let N = rgDir(r.normal); let L0 = frame.sunDir.xyz; let nl = dot(N, L0); let n0 = dot(M0, L0);
    let dh = mix(1.15 * pow(max((nl + 0.2) / 1.2, 0.0), 0.65), 1.1 * max(nl + 0.05, 0.0), smoothstep(0.4, 0.8, n0)) * smoothstep(-0.25, 0.1, n0) * max(1.0 + 0.35 * r.model, 0.3);
    let sk = clamp(0.85 + 0.9 * (N.y - M0.y) + 0.6 * dot(N - M0, L0) + 0.45 * r.model, 0.25, 1.6);
    let c0 = r.albedo * (frame.sunE.rgb * dh * o2 * r.sunVis * sunAtt(p) + groundAmbient(p, N, M0) * r.ao * mix(1.0, r.farAO, 0.6) * 0.7 * sk);
    col = mix(c0, col, w);
  }
  return alpsOut(col, p);`
  }
}`;
