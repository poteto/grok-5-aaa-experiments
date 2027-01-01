//
import { rangeWGSL } from '../../range/gpu.js';
import { CRAG_DIRS } from './crag.js';

export const LOOK = {
  gain: 1.0,
  sun: 2.0,
  snowSun: 0.62,
  ice: 0.9,
  amb: 1.0,
  bounce: 0.5,
  bnc0: 0.14,
  fill: 2.2,
  sharp: 0.5,
  rock: 1.0,
  snow: 0.25,
  det: 1.0,
  fine: 1.15,
  csh: 0.8,
  grey: 0.35,
  desat: 0.15,
  air: 0.7,
  airL: 0.85,
  airX: 0.00004,
  wrap: 0.12,
  forest: 1.0,
  gul: 1.3,
  brk: 0.9,
  micro: 1.5,
  larch: 1.0,
  dbg: 0,
  crisp: 0.9,
  warm: 1.0,
  foot: 0.3,
  form: 0.4,
  airR: 0.9,
  hill: 0.75,
  stain: 1.0,
  scar: 1.0,
  scree: 1.6,
  drift: 1.0,
  face: 0.35,
  bias: 0.7,
  tone: 1.0,
  hold: 0.6,
  edge: 1.3,
  lin: 0.5,
  ts: 1.0,
  pen: 0.6,
  grain: 1.0,
  sfill: 0.5,
  talb: 1.45,
  oK: 0.8,
  oFoot: 0.0,
  oD: 0.0,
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
const HN_WIND = vec3f(0.39, 0.0, -0.92); // prevailing wind of the bake, in world space
`;

const UNI = /* wgsl */ `
@group(1) @binding(7) var<uniform> hnU: array<vec4f, ${Math.ceil(KEYS.length / 4)}>;
${KEYS.map((k, i) => `fn U_${k}() -> f32 { return hnU[${i >> 2}][${i & 3}]; }`).join('\n')}`;
//
export const AIRK = /* wgsl */ `
fn owOnR() -> bool { return frame.envP[0].x > 0.5; }
fn owAirD(p: vec3f, eye: vec3f, dist: f32) -> f32 { return mix(dist, distance(owAt(p), eye), U_oD()); }
fn hnAirK(p: vec3f, dist: f32, seam: f32) -> vec2f {
  let left = 1.0 - smoothstep(-2500.0, 500.0, -p.z);
  let right = smoothstep(3000.0, 5000.0, -p.z);
  let k0 = mix(mix(U_air(), U_airL(), left), U_airR(), right) + 0.2 * smoothstep(7000.0, 16000.0, dist) + U_foot() * exp(-max(p.y - 700.0, 0.0) / 450.0);
  let extra = U_airX() * max(dist - 7000.0, 0.0) * (0.6 + 0.6 * exp(-max(p.y - 600.0, 0.0) / 1200.0));
  let ok = select(0.0, 1.0, owOnR());
  let k1 = k0 * mix(1.0, U_oK(), ok) + U_oFoot() * exp(-max(p.y - 700.0, 0.0) / 450.0) * ok;
  return vec2f(mix(1.0, k1, seam), extra * seam);
}`;
export const AIR_STEP = 8;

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
  let p = vec3f(-uv.y, h, -uv.x);
  return HVO(frame.viewProj * vec4f(p, 1.0), p, fieldE(fieldCoarse(vec3f(-1500.0, 2500.0, 0.0)), normalize(vec3f(0.5, 0.8, 0.2))));
}
fn hnN(t: vec2f) -> vec3f { let a = t * 2.0 - 1.00392; return normalize(vec3f(-a.y, sqrt(max(1.0 - dot(a, a), 0.02)), -a.x)); }
${FRAME_WGSL(key)}

@fragment fn fs(i: HVO) -> GOut {
  let p = i.w; let dx = dpdx(p); let dy = dpdy(p); let fw = max(length(dx), length(dy));
  let duv = vec2f(-p.z, -p.x);
  let sc = 1.0 / (HN_C * HN_N); let uv = ((duv - HN_O) / HN_C + 0.5) / HN_N;
  let ga = vec2f(-dx.z, -dx.x) * sc; let gb = vec2f(-dy.z, -dy.x) * sc;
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
  let pot = (B.x - 0.5) * 6.0 + U_snow(); let tal = B.y; let fl = B.z; let fo0 = B.w;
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
    ${
      far
        ? ''
        : `// the cirque snowfield keeps one plane throughout
    let inC = (1.0 - smoothstep(450.0, 650.0, length((duv - vec2f(760.0, 6800.0)) * vec2f(1.2, 0.7)))) * smoothstep(0.5, 0.7, Nc.y);
    nsel = normalize(mix(nsel, vec3f(0.5, 0.75, 0.42), inC));`
    }
    let F = hnFrame(nsel, Nb, p, dx * U_bias(), dy * U_bias());
    let scarT = saturate(wear * 1.3) * U_scar();
    let zk = mix(0.6, 1.15, zone * (1.0 - iceK) + 0.5 * iceK);
    ${
      far
        ? `let D1 = hnRock(F, 1500.0, vec2f(0.1, 0.3), 0.9 * U_det() * zk, lit);
    let D2 = hnRock(F, 640.0, vec2f(0.61, 0.17), 0.8 * U_fine(), false);
    let K1 = hnTap(F, 2, 1500.0, vec2f(0.1, 0.3)); let K2 = vec4f(0.0, 0.0, 0.5, 0.0);
    let D3 = HRk(vec3f(0.0), 0.0, 0.0, 0.0);`
        : `let D1 = hnRock(F, 1100.0 * U_ts(), vec2f(0.1, 0.3), 0.85 * U_det() * zk, lit);
    let D2 = hnRock(F, 430.0 * U_ts(), vec2f(0.61, 0.17), 0.85 * U_fine() * mix(0.75, 1.1, zone), lit);
    let D3 = hnRock(F, 190.0 * U_ts(), vec2f(0.37, 0.71), 0.6 * U_micro() * mix(0.6, 1.1, zone), false);
    let K1 = hnTap(F, 2, 1100.0 * U_ts(), vec2f(0.1, 0.3)); let K2 = hnTap(F, 2, 430.0 * U_ts(), vec2f(0.61, 0.17));`
    }
    let scar = max(scarT * smoothstep(0.2, 0.55, scarT + 0.3 * D2.h + 0.2 * D3.h), K1.y * 0.45 * U_scar() * steepK * smoothstep(1000.0, 1300.0, p.y));
    let Gd = D1.g + (D2.g + D3.g) * (1.0 - 0.4 * scarT);
    let rel = D1.h * 0.6 + D2.h * 0.5 + D3.h * 0.3; let tv = (D1.t * 0.35 + D2.t * 0.4 + D3.t * 0.4 * U_grain()) * U_tone();
    let csh = 1.0 - (1.0 - D1.sh) * (1.0 - D2.sh);
    let hold = (K1.z - 0.5) + 0.7 * (K2.z - 0.5);
    let cleft = max(K1.w, 0.7 * K2.w);
    // water stains: those traced over the landform, broken into finer streaks that hang from lips in the relief
    let stain = saturate((saturate(-wear * 1.6) * (0.55 + 0.9 * K1.x + 0.5 * K2.x) + 0.55 * K1.x * steepK + 0.3 * K2.x * steepK) * U_stain()) * (1.0 - scar);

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
    let brkR = (max(D1.h, -1.0) * 0.75 + D2.h * 0.4 + D3.h * 0.2 + 0.15 * tv) * mix(0.45, 0.65, steepK) - U_hold() * 0.7 * hold * mix(0.5, 1.0, steepK);
    let brk = mix(brkR, 0.25 * srel, talc0) * mix(1.0, 1.0, iceK) * U_brk();
    let gul = U_gul() * (1.0 - 0.5 * iceK) * (0.5 * clamp(cav, -1.0, 1.2) + 0.4 * smoothstep(0.3, 0.7, fl) * smoothstep(-1.8, -0.6, pot));
    let pc = clamp(pot, -2.5, 1.4);
    let thin = 1.0 - smoothstep(0.2, 1.3, pc);
    let sp = pc - brk * mix(0.8, 1.25, thin) + gul + 0.3 * drift + 0.25 * clamp(expo, -0.5, 0.5) * U_drift() - 0.5 * scarT;
    let swd = 0.04 + 0.012 * min(fw, 16.0);
    let snow = smoothstep(-swd, swd, sp) * smoothstep(-2.2, -1.7, pot);

    // grey granite and gneiss: tonal drift between masses and blocks, ochre iron staining on old faces,
    // dark water stains, pale fresh breaks
    let tn = saturate(0.5 + 0.6 * (n2 - 0.5) + 0.3 * (n1 - 0.5) + 0.25 * (0.5 - zone));
    var cRock = mix(vec3f(0.095, 0.092, 0.088), vec3f(0.175, 0.168, 0.16), tn) * U_rock();
    let iron = smoothstep(0.45, 0.85, n4 * 0.7 + 0.3 * n1 + 0.25 * D1.t) * (1.0 - scar);
    cRock *= mix(vec3f(1.0), mix(vec3f(0.97, 1.0, 1.04), vec3f(1.12, 1.0, 0.86), iron), U_warm());
    cRock *= max(1.22 + 0.5 * tv + 0.32 * rel + 0.25 * D3.h * U_grain() - 0.15 * smoothstep(0.25, 0.8, fl) - 0.25 * saturate(cav) + 0.18 * saturate(-cav2) - 0.35 * cleft, 0.4);
    cRock *= mix(vec3f(1.0), vec3f(0.5, 0.5, 0.52), stain);
    cRock = mix(cRock, vec3f(0.25, 0.238, 0.222) * U_rock() * max(1.0 + 0.3 * tv + 0.2 * rel, 0.5), scar * 0.8);
    // scree takes the tone of the rock above it; fresh debris is paler, damp beds and old levees darker
    var cTal = mix(vec3f(0.2, 0.193, 0.185), mix(vec3f(0.15, 0.147, 0.143), vec3f(0.24, 0.228, 0.215), tn), 0.5) * U_rock() * U_talb();
    cTal *= mix(vec3f(1.0), vec3f(1.1, 1.0, 0.88), iron * 0.8 * U_warm());
    cTal *= max(1.0 + 0.5 * stone + 0.25 * srel + 0.2 * (n1 - 0.5) + 0.9 * wear * U_scar(), 0.4);
    let alt = p.y - 0.05 * max(rr - 7000.0, 0.0);
    let talc = smoothstep(0.4, 0.6, tal - 0.3 * rel + 0.2 * srel + 0.15 * stone);
    let vg = smoothstep(-0.1, 0.15, (1000.0 - alt) / 200.0 + 4.0 * (Nb.y - 0.76) + 0.6 * (n1 - 0.5) + 0.6 * (n2 - 0.5) - 0.3 * rel - 1.5 * talc) * smoothstep(0.5, 0.7, Nb.y);
    var cVeg = mix(vec3f(0.1, 0.095, 0.065), vec3f(0.06, 0.07, 0.045), smoothstep(0.3, 0.7, n1 + 0.3 * fl));
    cVeg = mix(cVeg, vec3f(0.1, 0.08, 0.055), 0.4 * smoothstep(0.5, 0.7, n2)) * max(1.0 + 0.25 * rel + 0.3 * tv, 0.4);
    var alb = mix(mix(cRock, cTal, talc), cVeg, vg);
    let rock = (1.0 - talc) * (1.0 - vg);
    let Ns = normalize(Nf + (Nf - Nb) * U_sharp());
    let talv = talc * (1.0 - vg);
    let Gall = Gd * (rock + 0.5 * vg) + Gs * 1.3 * talv;
    var N = normalize(Ns - (Gall - Ns * dot(Gall, Ns)));
    var ao = 1.0 - (0.45 * rock + 0.25 * vg) * saturate(-rel * 0.9) - 0.3 * talv * saturate(-srel) - 0.2 * cleft * rock;
    var micro = 1.0 - U_csh() * csh * (rock * (1.0 - 0.5 * scarT) + 0.4 * vg) - 0.3 * talv * saturate(-srel * 0.7);
    var wrap = U_wrap();
    let dens = max(fo0, (1.0 - seam) * smoothstep(0.45, 0.65, Nb.y)) * U_forest();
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
      let cc = mix(vec3f(0.028, 0.042, 0.02), vec3f(0.12, 0.088, 0.032), share) * mix(0.6 + 0.8 * T3.z, 0.3 + 1.7 * stand, res);
      alb = mix(alb, cc, k);
      let cs = (T1.xy + T3.xy) * 2.0 - 2.0;
      N = normalize(mix(N, normalize(Ns - vec3f(cs.x, 0.0, cs.y)), k));
      ao = mix(ao, 0.45 + 0.8 * stand, k); micro = mix(micro, mix(1.0, 0.5 + 0.8 * T1.z, res), k); wrap = mix(wrap, 0.25, k);
    }
    // snow: deep drifts bury the relief, thin cover follows it; runnels score the steeper slopes and
    // grit from the walls above greys the snow in chutes and along its edge
    let deep = smoothstep(0.0, 1.0, sp);
    let runK = steepK * (1.0 - 0.8 * iceK) * U_drift();
    let run = (S1.z - 0.5) * 5.0 * runK;
    let edgeS = 1.0 - smoothstep(0.0, 0.35, sp);
    let grit = saturate(0.5 * smoothstep(0.45, 0.9, fl) * steepK + 0.6 * saturate(wear) + 0.4 * stain) * U_drift();
    var cSnow = vec3f(0.8, 0.82, 0.86) * (1.0 + 0.05 * drift - 0.06 * saturate(-run));
    cSnow = mix(cSnow, vec3f(0.5, 0.49, 0.48), saturate(0.45 * grit * (0.6 + 0.4 * stone + 0.4 * D2.t) + 0.3 * edgeS));
    let Gsn = Gw * 1.3 + Gs * 0.4 * runK + Gd * mix(0.45, 0.15, deep) * (1.0 - talc0) * (1.0 - 0.5 * iceK);
    let Ns2 = normalize(mix(Ns, Nb, 0.35 * deep) - (Gsn - Ns * dot(Gsn, Ns)));
    alb = mix(alb, cSnow, snow);
    N = normalize(mix(N, Ns2, snow));
    ao = mix(ao, 1.0 - 0.15 * saturate(-run) - 0.1 * edgeS, snow * 0.85); micro = mix(micro, 1.0 - 0.25 * csh * (1.0 - deep), snow);

    let n0 = dot(Nb, Ls) + wrap; let nf = dot(normalize(mix(Nb, Nc, 0.5)), Ls) + wrap;
    let nl = mix(dot(N, Ls) + wrap, nf + 0.7 * (dot(N, Ls) + wrap - nf), U_form()) + U_crisp() * dot(N - Ns, Ls) * (1.0 - 0.75 * snow);
    let mdl = clamp(-0.5 * cav - 0.5 * cav2 - 0.3 * rel * rock, -1.2, 1.0);
    let dRock = mix(pow(max((nl + 0.2) / 1.2, 0.0), 0.65), 0.95 * max(nl + 0.05, 0.0), smoothstep(0.4, 0.8, n0)) * max(1.0 + 0.35 * mdl, 0.35);
    let dSnow = max(nl, 0.0) * clamp(1.0 + 2.0 * dot(Nb - Nc, Ls) + 1.2 * dot(N - Nb, Ls) - 0.5 * cav2 - 0.3 * cav, 0.4, 1.5);
    // relief of the wall breaks the edge of cast shadows and lets single facets catch light past the terminator
    let ek = U_edge() * (rock * (1.0 - 0.6 * snow) + 0.3 * talv);
    let pen2 = 0.006 + fw * 0.0015 * U_pen();
    let vis2 = smoothstep(-pen2, pen2, clr + 0.004 + 0.022 * ek * clamp(rel, -1.2, 1.2) + 0.012 * snow * iceK * drift);
    let term = smoothstep(-0.25, 0.1, n0 + 0.45 * ek * dot(N - Nb, Ls));
    let dRock2 = mix(dRock, 1.5 * max(nl + 0.02, 0.0) * max(1.0 + 0.35 * mdl, 0.35), U_lin());
    let dh = U_sun() * mix(dRock2, U_snowSun() * mix(1.0, U_ice(), iceK) * dSnow, snow) * term;
    ${pre ? 'let a0 = textureSampleLevel(hnAir, hnSamp, uv, 0, 0.0); let a1 = textureSampleLevel(hnAir, hnSamp, uv, 1, 0.0);' : ''}
    let sun = vis2 * micro * ${pre ? 'a0.w' : 'sunAtt(p)'};
    let dark = 1.0 - vis2 * term;
    var skyE = i.sky * (0.7 + 0.5 * N.y);
    skyE = mix(skyE, vec3f(lum(skyE)), U_desat() * (1.0 - snow));
    let occ = mix(sky * sky * 1.3 + 0.1, sqrt(sky), snow * 0.6);
    let fd = normalize(vec3f(0.45, 0.7, 0.55));
    let model = U_fill() * dark * (2.4 * dot(Nb - Nc, fd) + 1.4 * dot(N - Nb, fd) + 0.7 * (Nb.y - 0.6) + 0.6 * (dot(Nb, fd) - 0.45));
    let amb = skyE * occ * ao * U_amb() * clamp(1.0 + 0.6 * (N.y - Nb.y) + 0.6 * mdl + model + U_sfill() * dark * (1.2 * dot(N - Ns, fd) + 0.5 * (D2.h + D3.h) * rock + (0.5 + 0.6 * srel + 1.0 * wear) * talv), 0.12, 3.0);
    let bounce = mix(frame.sunE.rgb, vec3f(lum(frame.sunE.rgb)), 0.6 * snow) * mix(1.0, 0.4, snow) * (bnc * U_bounce() * ao + U_bnc0() * dark * (1.0 - sky) * saturate(dot(N, normalize(vec3f(0.3, -0.1, 0.95))) + 0.4) * ao) * vec3f(1.0, 0.93, 0.86);
    let sunC = mix(frame.sunE.rgb, vec3f(lum(frame.sunE.rgb)), mix(U_grey(), 0.3, snow));
    col = alb * (sunC * dh * sun + amb + bounce) * U_gain() * mix(U_hill(), 1.0, smoothstep(4200.0, 5600.0, rr + 600.0 * smoothstep(700.0, 1100.0, p.y)));

    ${
      pre
        ? 'col = max(col * a0.xyz + a1.xyz, vec3f(a1.w));'
        : `let air = alpsAir(frame.camPos.xyz, vd, dist); let K = hnAirK(p, owAirD(p, frame.camPos.xyz, dist), seam);
    col = alpsAirMix(col, air, K.x, K.y);`
    }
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
