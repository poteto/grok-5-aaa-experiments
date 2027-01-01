import { FRAME, VS, rpipe, cpipe, sbuf, group, target, full, OVER, toHalf } from './core.js';

const LOCUS = [
  [0, 0, 0.3, 0.05],
  [45, 0.064, 0.294, 0.06],
  [70, 0.098, 0.305, 0.05],
  [100, 0.146, 0.32, 0.04],
  [132, 0.193, 0.374, 0.04],
  [160, 0.264, 0.394, 0.03],
  [188, 0.355, 0.435, 0.025],
  [202, 0.408, 0.471, 0.02],
  [216, 0.466, 0.526, 0.012],
  [230, 0.547, 0.606, 0.012],
  [240, 0.662, 0.679, 0.02],
  [246, 0.778, 0.757, 0.035],
  [251, 1.061, 0.822, 0.07],
  [255, 1.6, 0.93, 0.16],
  [260, 2.6, 1.0, 0.3],
  [268, 5, 1.0, 0.5],
];
export const COMP = {
  expo: 0.92,
  gamma: 1.0,
  lo: -1.8,
  hi: 1.3,
  knee: 0.68,
  top: 262.0,
  floorL: 105,
  cov: 0.9,
  covK: 0.65,
  cov0: 0.25,
  blur: 0.6,
  blurMax: 20.0,
  soft: 0.8,
  glow: 0.05,
  lx: 1.45,
  sat0: 1.12,
  sat1: 1.22,
  bl0: 0.3,
  bl1: 0.09,
  folds: 0.33,
  carve: 0.2,
  clar: 0.5,
  hot: 0.15,
  toe: 0.3,
  bgc: 0.08,
  edge: 0.4,
  white: 0.5,
  ref0: 1.3,
  meter: 0.5,
  ceil: 0.91,
  cr0: 0.4,
  crease: 1.0,
  lateS: 0.4,
  lateC: 0.8,
  post: 0.65,
  covM: 0.2,
  toeG: 2.0,
  fadeL: 0.7,
  coolL: 0.4,
  glowL: 0.0,
  glowW: 1.0,
  lateE: 0.0,
  toeL: 0.0,
  covL: 0.0,
  hotC: 0.0,
  clarE: 0.2,
  meterL: 0.0,
  softL: 0.0,
  mode2: 0.0,
  x2: -1.2,
  slope: 1.0,
  k2S: 40.0,
  k2E: 0.5,
  k2C: 0.4,
  k2Core: 0.45,
  k2Hot: 0.3,
  k2Cov: 1.0,
  k2Toe: 1.0,
  k2Clar: 0.3,
  k2Late: 0.0,
  k2Top: 256.0,
  k2Cr: 0.0,
  k2Sat: 1.0,
  k2Bl: 1.0,
  k2Gain: 1.0,
  k2CovL: 0.0,
  k2ToeL: 0.0,
  k2SL: 0.0,
  k2Mask: 0.5,
  rimC: 0.0,
  halo2: 0.0,
  haloC: 0.0,
  calmH: 0.0,
  calmH0: 0.5,
  k2HotC: 0.0,
  det: 0.0,
  det0: 0.55,
  det1: 1.2,
  detEase: 0.3,
  detG: 1.0,
  detLim: 0.3,
  detUp: 0.6,
  farF: 0.0,
  sBias: 0.0,
  sDn: 1.0,
  sUp: 1.0,
  sClip: 0.0,
  sClipN: 0.0,
  farE: 0.0,
  hotR0: 0.7,
  hotR1: 1.5,
  sMid: 0.0,
  nMid: 0.0,
  nMid0: 0.5,
  nMid1: 1.1,
  flr: 0.0,
  flrD: 0.25,
  m3: 0.0,
  m3x: -1.3,
  m3s: 1.0,
  m3C: 0.3,
  m3S: 0.0,
  m3Clar: 0.0,
  m3Core: 0.45,
  m3Hot: 0.3,
  m3Gain: 1.0,
  m3Cov: 1.0,
  m3CovG: 1.0,
  m3Hue: 0.37,
  m3HueK: 0.0,
  m3HueV: 0.0,
  m3Heart: 0.0,
  m3H0: 0.0,
  m3H1: 1.5,
  m3Calm: 0.0,
  m3Fall: 0.0,
  m3FallW: 1.0,
  m3Late: 0.0,
  m3Far: 0.0,
  m3White: 0.0,
  m3Toe: 0.0,
  m3Mass: 0.0,
  m3Meter: 1.0,
  m3T: 0.0,
  m3T0: 1.88,
  m3T1: 2.02,
  m3E0: 0.0,
  gate0: 0.0,
  gate1: 0.0,
  gateB: 0.5,
  fadeE: 0.0,
  occ: 0.0,
  occ0: 0.1,
  occ1: 0.6,
  occR: 2.0,
  btex: 0.0,
  btexR: 6.0,
  uni: 0.0,
  uniK: 1.0,
  near2R: 30.0,
  grad: 0.0,
  grad0: 0.15,
  gradS: 0.1,
  gradC: 0.0,
  hrt0: 0.6,
  hrt1: 1.4,
  hrtC: 0.0,
  hrtG: 0.0,
  inG: 0.0,
  inM: 0.5,
  inC: 0.0,
  inWh: 0.0,
  inS: 0.0,
};

function lut(C) {
  const a = new Float32Array(256 * 8);
  for (let r = 0; r < 2; r++)
    for (let i = 0; i < 256; i++) {
      const g = (i / 255) * 268;
      let k = 0;
      while (k < LOCUS.length - 2 && LOCUS[k + 1][0] < g) k++;
      const A = LOCUS[k],
        B = LOCUS[k + 1],
        u = Math.min(1, Math.max(0, (g - A[0]) / (B[0] - A[0])));
      const R = (A[1] > 0 ? Math.exp(Math.log(A[1]) * (1 - u) + Math.log(B[1]) * u) : B[1] * u * u) * C.lx;
      const s = r ? C.sat1 : C.sat0;
      a.set(
        [R, (R * (A[2] + (B[2] - A[2]) * u)) / s, R * (A[3] + (B[3] - A[3]) * u) * (r ? C.bl1 : C.bl0), 1],
        (r * 256 + i) * 4,
      );
    }
  return a;
}

const LOC1 = [
  [45, 0.064, 0.294, 0.093],
  [70, 0.098, 0.305, 0.074],
  [86, 0.126, 0.303, 0.063],
  [100, 0.146, 0.32, 0.061],
  [116, 0.168, 0.346, 0.063],
  [132, 0.193, 0.374, 0.065],
  [146, 0.224, 0.386, 0.059],
  [160, 0.264, 0.394, 0.049],
  [174, 0.309, 0.408, 0.042],
  [188, 0.355, 0.435, 0.038],
  [202, 0.408, 0.471, 0.029],
  [216, 0.466, 0.526, 0.014],
  [230, 0.547, 0.606, 0.016],
  [240, 0.662, 0.679, 0.028],
  [246, 0.778, 0.757, 0.049],
  [251, 1.061, 0.822, 0.081],
  [254, 1.466, 0.967, 0.166],
  [256, 2.2, 1.0, 0.3],
];
const CURVE = [
  [-2.79, 80],
  [-1.288, 102],
  [-0.653, 124],
  [-0.329, 146],
  [-0.134, 168],
  [-0.011, 190],
  [0.103, 212],
  [0.271, 234],
  [0.485, 246],
  [0.787, 252],
  [1.658, 256],
];
const sm01 = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function locus1(g, L, sat, bl) {
  let k = 0;
  while (k < LOC1.length - 2 && LOC1[k + 1][0] < g) k++;
  const a = LOC1[k],
    b = LOC1[k + 1],
    u = Math.min(1, Math.max(0, (g - a[0]) / (b[0] - a[0])));
  let r = Math.exp(Math.log(a[1]) * (1 - u) + Math.log(b[1]) * u);
  if (g < 45) r *= Math.max(0, g / 45) ** 1.5;
  r *= L.expo ?? 1.35;
  return [r, (r * (a[2] + (b[2] - a[2]) * u)) / sat, r * (a[3] + (b[3] - a[3]) * u) * bl];
}
function ramp2(L, C) {
  const a = new Float32Array(256 * 12),
    Cv = L.curve && L.curve.length > 1 ? L.curve : CURVE,
    sh = L.shift ?? 0.3,
    toe = (L.toe ?? 0.7) * C.k2Toe;
  const sat = (L.sat ?? 1.25) * C.k2Sat,
    bl = (L.blueK ?? 0.3) * C.k2Bl,
    fl = L.floor ?? 100,
    top = L.floorTop ?? 190;
  for (let i = 0; i < 256; i++) {
    const g = (i / 255) * 256,
      g2 = fl > 0 && g < top ? fl + ((top - fl) * Math.max(0, g - 80)) / (top - 80) : g,
      dim = fl > 0 ? Math.min(1, g / 80) ** (L.floorG ?? 1.5) : 1;
    const cov =
      ((L.covLo ?? 0.3) + ((L.covHi ?? 0.9) - (L.covLo ?? 0.3)) * sm01(L.covG0 ?? 90, L.covG1 ?? 230, g)) *
      sm01(10, 80, g) *
      (fl > 0 ? dim : 1);
    a.set([...locus1(g2, L, sat, bl).map((v) => v * dim), cov], i * 4);
    a.set([...locus1(g2, L, sat * (L.hueG ?? 1.05), bl * (L.hueB ?? 0.3)).map((v) => v * dim), cov], 1024 + i * 4);
    const le = -6 + (10 * i) / 255 + sh;
    let v;
    if (le <= Cv[0][0]) v = Cv[0][1] * Math.max(0, 1 - (Cv[0][0] - le) / toe);
    else if (le >= Cv[Cv.length - 1][0]) v = Cv[Cv.length - 1][1];
    else {
      let k = 0;
      while (Cv[k + 1][0] < le) k++;
      v = Cv[k][1] + ((Cv[k + 1][1] - Cv[k][1]) * (le - Cv[k][0])) / Math.max(1e-6, Cv[k + 1][0] - Cv[k][0]);
    }
    a.set([v / 256, 0, 0, 1], 2048 + i * 4);
  }
  return a;
}

export async function makeComp(d, K, C, look = {}) {
  const rt2 = d.createTexture({ size: [256, 3], format: 'rgba16float', usage: 6 });
  const rv2 = rt2.createView();
  const setR2 = (o) =>
    d.queue.writeTexture({ texture: rt2 }, toHalf(ramp2(look, { ...COMP, ...o })), { bytesPerRow: 2048 }, [256, 3]);
  setR2(C);
  const lin = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const lt = d.createTexture({ size: [256, 2], format: 'rgba16float', usage: 6 });
  const lv = lt.createView();
  const setLut = (o) =>
    d.queue.writeTexture({ texture: lt }, toHalf(lut({ ...COMP, ...o })), { bytesPerRow: 2048 }, [256, 2]);
  setLut(C);
  const IN = `@group(0) @binding(1) var A: texture_2d<f32>; @group(0) @binding(2) var V: texture_2d<f32>; @group(0) @binding(3) var sm: sampler;`;
  const smear = rpipe(
    d,
    K.sub(
      FRAME +
        VS +
        IN +
        `
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let sz = vec2f(textureDimensions(A)); let px = 1.0 / sz; let uv = fc.xy * px; let sc = F.g.z;
  var vv = textureSampleLevel(V, sm, uv, 0.0) * 2.0;
  for (var k = 1; k < 7; k++) {
    let a = f32(k) * 2.4;
    vv += textureSampleLevel(V, sm, uv + vec2f(cos(a), sin(a)) * (3.0 + f32(k) * 1.5) * sc * px, 0.0);
  }
  if (vv.z <= 1e-6) { return vec4f(0); }
  var mv = vv.xy / vv.z * $blur; let ml = length(mv); let lim = $blurMax * sc; if (ml > lim) { mv *= lim / ml; }
  let n = select(vec2f(1, 0), vec2f(-mv.y, mv.x) / max(ml, 1e-3), ml > 0.5); let ax = vec2f(n.y, -n.x);
  var acc = vec4f(0); var ws = 0.0;
  for (var k = 0; k < 10; k++) {
    let s = (f32(k) + 0.5) / 10.0 - 0.5; let q = fract(f32(k) * 0.618034 + 0.3) - 0.5; let w = 1.0 - abs(s) * 1.3;
    acc += textureSampleLevel(A, sm, uv + (mv * s + (n * q + ax * s) * $soft * 2.0 * sc * (1.0 + $softL * F.x[2].x)) * px, 0.0) * w;
    ws += w;
  }
  let r = acc / ws; return r;
}
`,
    ),
    'smear',
    ['rgba16float'],
  );
  const IN2 = `@group(0) @binding(0) var A: texture_2d<f32>; @group(0) @binding(1) var sm: sampler;`;
  const down = rpipe(
    d,
    VS +
      IN2 +
      `
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let sz = max(floor(vec2f(textureDimensions(A)) / 4.0), vec2f(1)); let uv = fc.xy / sz; var a = vec4f(0);
  for (var k = 0; k < 4; k++) {
    a += min(textureSampleLevel(A, sm, uv + (vec2f(f32(k & 1), f32(k >> 1)) - 0.5) * 0.5 / sz, 0.0), vec4f(30));
  }
  return a * 0.25;
}
`,
    'down',
    ['rgba16float'],
  );
  const blur = rpipe(
    d,
    VS +
      IN2 +
      `
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let sz = vec2f(textureDimensions(A)); let uv = fc.xy / sz; var a = vec4f(0); var ws = 0.0; let R = sz.y / 50.0 * ${C.glowW ?? COMP.glowW};
  for (var k = 0; k < 20; k++) {
    let r = sqrt((f32(k) + 0.5) / 20.0); let an = f32(k) * 2.39996; let w = exp(-r * r * 2.5);
    a += textureSampleLevel(A, sm, uv + vec2f(cos(an), sin(an)) * r * R / sz, 0.0) * w; ws += w; } return a / ws;
}
`,
    'blur',
    ['rgba16float'],
  );
  const SB = sbuf(d, 16);
  const meter = cpipe(
    d,
    `
@group(0) @binding(0) var A: texture_2d<f32>; @group(0) @binding(1) var<storage, read_write> O: array<vec4f>;
var<workgroup> acc: array<vec4f, 256>;
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) li: u32) {
  let sz = textureDimensions(A); let n = sz.x * sz.y; var s = vec4f(0);
  for (var i = li; i < min(n, 65536u); i += 256u) { let v = textureLoad(A, vec2u(i % sz.x, i / sz.x), 0).r;
    if (v > 0.02) { let l = log2(v); let w = sqrt(v); s += vec4f(l * w, l * l * w, w, 1.0); } }
  acc[li] = s; workgroupBarrier();
  for (var k = 128u; k > 0u; k >>= 1u) { if (li < k) { acc[li] += acc[li + k]; } workgroupBarrier(); }
  if (li == 0u) { let r = acc[0]; let m = r.x / max(r.z, 1e-6); O[0] = vec4f(m, sqrt(max(r.y / max(r.z, 1e-6) - m * m, 0.0)), r.w / f32(n), r.z); } }`,
    'meter',
  );
  const CCODE = K.sub(
    FRAME +
      VS +
      `
@group(0) @binding(1) var A: texture_2d<f32>;
@group(0) @binding(2) var G: texture_2d<f32>;
@group(0) @binding(3) var sm: sampler;
@group(0) @binding(4) var LT: texture_2d<f32>;
@group(0) @binding(5) var VV: texture_2d<f32>;
@group(0) @binding(6) var R2: texture_2d<f32>;
@group(0) @binding(7) var BB: texture_2d<f32>;
fn lev2(e: f32, sh: f32) -> f32 {
  let le = (log2(max(e, 1e-6)) + sh - $ref0) * $slope + $ref0 + $x2;
  return textureSampleLevel(R2, sm, vec2f((sat((le + 6.0) / 10.0) * 255.0 + 0.5) / 256.0, 2.5 / 3.0), 0.0).r * 256.0;
}
fn lev3(le: f32) -> f32 {
  return textureSampleLevel(R2, sm, vec2f((sat((le + 6.0) / 10.0) * 255.0 + 0.5) / 256.0, 2.5 / 3.0), 0.0).r * 256.0;
}
fn col2(g: f32, h: f32) -> vec4f {
  let x = (sat(g / 256.0) * 255.0 + 0.5) / 256.0;
  return mix(textureSampleLevel(R2, sm, vec2f(x, 0.5 / 3.0), 0.0), textureSampleLevel(R2, sm, vec2f(x, 1.5 / 3.0), 0.0), sat(h));
}
@group(0) @binding(8) var<storage, read> MT: array<vec4f>;
fn level(e: f32, sh: f32) -> f32 {
  let x = max((log2(max(e * $expo, 1e-6)) + sh - $lo) / ($hi - $lo), 0.0); return pow(x, $gamma);
}
fn lut(l: f32, h: f32) -> vec3f {
  return textureSampleLevel(LT, sm, vec2f((clamp(l / 268.0, 0.0, 1.0) * 255.0 + 0.5) / 256.0, 0.25 + 0.5 * h), 0.0).rgb;
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy / F.res.xy; let str = F.g.w;
  var c = vec3f(0); var cov = 0.0;
  {
    let a = textureSampleLevel(A, sm, uv, 0.0); let g = textureSampleLevel(G, sm, uv, 0.0); let mt = MT[0];
    let dk = F.x[2].x; let lt = smoothstep(0.05, 0.6, dk);
    //
    let haveB = F.x[3].x; var bb = vec4f(0); var bw = vec4f(0); var bt = 0.0; var bfar = 0.0;
    let exk = pow(clamp(0.555 / F.sh.z, 0.4, 2.5), 0.6) * F.x[0].z;
    if (haveB > 0.5) { let px = (F.res.y / 720.0) / F.res.xy;
      bb = textureSampleLevel(BB, sm, uv, 0.0); var nb = bb; var nf = bb;
      for (var k = 0; k < 8; k++) { let an = f32(k) * 0.785 + 0.4; let o = vec2f(cos(an), sin(an)) * px;
        nb += textureSampleLevel(BB, sm, uv + o * $occR, 0.0);
        nf += textureSampleLevel(BB, sm, uv + o * $btexR * (0.6 + 0.4 * f32(k & 1)), 0.0);
      }
      bw = nb / 9.0; nf /= 9.0; bt = clamp(log2((bb.g + 0.03) / (nf.g + 0.03)), -1.5, 1.5);
      if ((0.0) > 0.0 || $grad > 0.0) {
        for (var k = 0; k < 12; k++) {
          let an = f32(k) * 2.39996; let r = sqrt((f32(k) + 0.5) / 12.0) * $near2R;
          bfar += textureSampleLevel(BB, sm, uv + vec2f(cos(an), sin(an) * 1.3) * r * px, 0.0).g;
        }
        bfar = bfar / 12.0 / (exk * F.u.w);
      }
    }
    //
    var gr = 0.0; if ($grad > 0.0 && haveB > 0.5) { gr = clamp((bfar - $grad0) / $gradS, -1.0, 1.0); }
    let far = F.x[2].z;
    let sh = (1.0 - F.x[2].w) * -$fadeE + gr * $grad + bt * $btex + clamp($ref0 - mt.x, -1.5, 1.5) * $meter * (1.0 - $meterL * lt) * smoothstep(0.002, 0.03, mt.z) + $lateE * lt + $farE * far;
    let mass = sat(a.g / max(a.r, 1e-5)); let S0 = select(0.0, a.b / max(a.r, 1e-5) - 4.0, a.r > 1e-5);
    let heat = sat(0.5 + S0 * 0.4);
    let mk = mix(1.0 - $thin, 1.0, smoothstep(0.15, 0.6, mass));
    //
    let ch = 1.0 - $calmH * smoothstep($calmH0, $calmH0 + 0.5, level(a.r, sh));
    var S = S0 * mk * ch * (1.0 - $lateS * lt); S = (S - $sBias) * select($sDn, $sUp, S > $sBias);
    if ($sClip > 0.0) { let cl = select($sClipN, $sClip, S > 0.0); S = cl * tanh(S / cl); }
    S *= mix(1.0, 1.0 - $sMid, smoothstep(0.7, 1.3, level(g.r, sh)));
    //
    S *= select(1.0 - $nMid * smoothstep($nMid0, $nMid1, level(g.r, sh)), 1.0, S > 0.0);
    let L = select(0.0, a.a / max(a.r, 1e-5) - 4.0, a.r > 1e-5) * mk;
    let lr = level(a.r, sh);
    //
    let ew = 1.0 - smoothstep(0.45, 1.0, lr);
    let cut = 1.0 - $lateC * lt;
    var l0 = level(a.r * exp2((S0 * mk * $carve * 2.0 * (1.0 - 0.5 * (1.0 - ew)) + L * $edge * 2.0 * ew) * cut), sh);
    let lb = level(g.r, sh);
    l0 = max(l0 + (l0 - lb) * $clar * smoothstep($clarE, $clarE + 0.4, l0), 0.0);
    let fade = smoothstep(0.0, $toe + $toeL * lt, l0);
    //
    let fk = $folds * (1.0 + $farF * far);
    var l = l0 + S * fk * (1.0 - $post) * smoothstep(0.15, 0.6, l0);
    let room = $ceil - $knee;
    if ($det > 0.0) {
      //
      let bs = max(lb, l0 * 0.6); let on = smoothstep($det0, $det1, bs) * $det;
      let over = max(bs - $det0, 0.0); let b2 = bs - $detEase * over * over / (over + 0.5) * on;
      let dd = l - bs; let sq_ = select(1.0, exp(-max(b2 - $knee, 0.0) / room), b2 > $knee);
      let gn = min(1.0 / max(sq_, 0.33) * (1.0 + $detG), 3.0) - 1.0;
      let tt = dd / $detLim; let sft = dd / (1.0 + tt * tt);
      let b3 = select(b2, $knee + room * (1.0 - exp(-(b2 - $knee) / room)), b2 > $knee);
      let lA = select(l, $knee + room * (1.0 - exp(-(l - $knee) / room)), l > $knee);
      let lB = max(b3 + (dd + sft * gn) * mix(1.0, $detUp, step(0.0, dd)) , 0.0);
      l = mix(lA, lB, on);
    } else { l = select(l, $knee + room * (1.0 - exp(-(l - $knee) / room)), l > $knee); }
    l = mix(l, l * l * (1.6 - 0.6 * l), $white * (1.0 - step(1.0, l)));
    l = max(l + S * fk * $post * smoothstep(0.15, 0.6, l0), 0.0);
    if ($flr > 0.0) {
      let fl_ = min(min(lb, l0), $ceil) - $flrD; let dd_ = fl_ - l; let sm2 = 0.5 * (l + fl_ + sqrt(dd_ * dd_ + 0.01));
      l = mix(l, sm2, $flr * smoothstep(0.4, 0.8, lb));
    }
    let k2 = $ceil - 0.04; l = select(l, k2 + 0.08 * (1.0 - exp(-(l - k2) / 0.08)), l > k2);
    //
    let cr = smoothstep($cr0, $cr0 + 0.8, L) * smoothstep(0.4, 0.9, l0) * (1.0 - 0.6 * lt * $lateS * 2.0);
    l = l + max(1.0 - l, 0.0) * cr * $crease;
    l = l + max(1.0 - l, 0.0) * sat($hotC * smoothstep($hotR0, $hotR1, l0) * smoothstep(0.3, 0.8, mass));
    let lv = mix($floorL, $top, max(l, 0.0));
    let vv = textureSampleLevel(VV, sm, uv, 0.0); let vl = select(1.0, sat(vv.w / max(vv.z, 1e-5)), vv.z > 1e-5);
    let fd = pow(fade, $toeG);
    c = lut(lv, heat) * fd;
    c *= 1.0 + $hot * smoothstep(0.6, 1.8, c.g);
    cov = $cov * (1.0 - $covL * lt) * mix($cov0, 1.0, smoothstep(0.05, $covK, l0)) * fade * mix(1.0, 0.5 + 0.5 * smoothstep(0.1, 0.6, mass), $covM);
    c = max(c - vec3f(1.0, 0.85, 0.7) * $bgc * (1.0 - cov) * sat(c.r * 8.0), c * 0.5);
    if ($mode2 > 0.0) {
      let S2 = S0 * mix(1.0, mk, $k2Mask) * ch * (1.0 - $k2SL * lt);
      //
      let hr2 = smoothstep($hrt0, $hrt1, lb); let s2x = sh + $k2Late * lt + (hr2 - 0.5) * (0.0);
      var g0 = lev2(a.r, s2x);
      let ew2 = 1.0 - smoothstep(150.0, 235.0, g0);
      var g1 = lev2(a.r * exp2(S2 * $k2C + L * $k2E * ew2), s2x);
      let gb = lev2(g.r, s2x);
      g1 = max(g1 + (g1 - gb) * $k2Clar * smoothstep(120.0, 200.0, g1), 0.0);
      //
      var gc = lev2(a.r * exp2(S2 * $k2C + L * $k2E * ew2 - $k2Core * (1.0 - 0.6 * dk) * smoothstep(200.0, 245.0, g1)), s2x);
      gc = max(gc + (g1 - lev2(a.r * exp2(S2 * $k2C + L * $k2E * ew2), s2x)), 0.0);
      //
      let inn = sat((L / max(mk, 0.05)) * 0.5 + 0.5);
      var gg = gc + S2 * $k2S * smoothstep(90.0, 170.0, gc) * (1.0 - $inS * smoothstep(0.5, 0.9, inn));
      gg = max(gg + ((hr2 - 0.6) * $hrtG + (inn - $inM) * $inG) * smoothstep(80.0, 160.0, gg), 0.0);
      if ((0.0) > 0.0 && gg > (0.0)) { gg = (0.0) + (gg - (0.0)) * (0.0); }
      gg = select(gg, 236.0 + ($k2Top - 236.0) * (1.0 - exp(-(gg - 236.0) / ($k2Top - 236.0))), gg > 236.0);
      gg += (256.0 - gg) * sat($k2Cr * smoothstep($cr0, $cr0 + 0.8, L) * smoothstep(170.0, 230.0, gc));
      gg += (256.0 - gg) * sat($k2HotC * smoothstep(0.8, 1.6, lr) * smoothstep(0.35, 0.8, mass));
      let cc = col2(gg, heat); let cv2 = col2(g1 - $k2ToeL * lt, heat).a;
      var c2 = cc.rgb * (1.0 + $k2Hot * smoothstep(0.6, 1.8, cc.g)) * $k2Gain;
      c2 += vec3f(0.7, 0.8, 0.7) * c2.r * $inWh * smoothstep(225.0, 252.0, gg) * smoothstep(0.3, 0.8, inn);
      let cvv = cv2 * $k2Cov * (1.0 - $k2CovL * lt) * mix(1.0 - $hrtC, 1.0, hr2) * mix(1.0 - $inC, 1.0, smoothstep(0.1, 0.6, inn));
      c2 = max(c2 - vec3f(1.0, 0.85, 0.7) * $bgc * (1.0 - cvv) * sat(c2.r * 8.0), c2 * 0.5);
      c = mix(c, c2, $mode2); cov = mix(cov, cvv, $mode2);
    }
    if ($m3 > 0.0) {
      //
      let tk3 = sh * $m3Meter + $m3Late * lt + $m3Far * far + $m3T * smoothstep($m3T0, $m3T1, F.eye.w) + $m3E0 * (1.0 - smoothstep(1.65, 1.8, F.eye.w));
      let le0 = log2(max(a.r, 1e-6)) + tk3;
      let lb3 = log2(max(g.r, 1e-6)) + tk3;
      let heart = smoothstep($m3H0, $m3H1, lb3 - $ref0 + $m3x + 1.3) * smoothstep(0.2, 0.7, mass);
      let S3 = S0 * mix(1.0, mk, $k2Mask) * (1.0 - $m3Calm * heart) * (1.0 - $k2SL * lt);
      var le = (le0 - $ref0) * $m3s + $ref0 + $m3x + S3 * $m3C + $m3Heart * heart + (mass - 0.5) * $m3Mass;
      le += clamp(le0 - lb3, -2.0, 2.0) * $m3Clar;
      var g3 = lev3(le);
      let c0 = col2(g3, 0.3);
      g3 = lev3(le - $m3Core * (1.0 - 0.6 * dk) * smoothstep(0.25, 1.0, c0.g));
      g3 = max(g3 + S3 * $m3S * smoothstep(90.0, 170.0, g3), 0.0);
      g3 += (256.0 - g3) * sat($m3White * heart);
      let hu = $m3Hue + $m3HueK * (L / max(mk, 0.05)) + $m3HueV * S0;
      let cc = col2(g3, hu);
      var c3 = cc.rgb * (1.0 + $m3Hot * smoothstep(0.6, 1.8, cc.g)) * $m3Gain;
      c3 += vec3f(1.0, 0.95, 0.8) * (0.0) * smoothstep(235.0, 256.0, g3);
      var cv3 = pow(cc.a, $m3CovG) * $m3Cov;
      //
      let fo = smoothstep($m3Toe - 1.0, $m3Toe + $m3FallW, le);
      let fk3 = mix(1.0, fo, $m3Fall);
      c3 *= fk3; cv3 *= fk3 * mix(1.0, smoothstep(0.1, 0.6, mass), (0.0));
      c3 = max(c3 - vec3f(1.0, 0.85, 0.7) * $bgc * (1.0 - cv3) * sat(c3.r * 8.0), c3 * 0.5);
      c = mix(c, c3, $m3); cov = mix(cov, cv3, $m3);
    }
    //
    if ($gate1 > 0.0) { let gt = smoothstep($gate0, $gate1, mix(lr, lb, $gateB)); c *= gt; cov *= gt; }
    let ft0 = (1.0 - $fadeL * dk * dk); let ft = ft0 * mix(vl, 1.0, $rimC);
    c *= ft * mix(vec3f(1), vec3f(1.0, 0.8, 0.5), $coolL * dk); cov *= ft0 * vl;
    let gl = g.r * $expo * ($glow + $glowL * lt);
    c += vec3f(1.0, 0.4, 0.03) * gl / (1.0 + gl * 2.0) * (1.0 - cov) * (1.0 - $fadeL * dk * dk);
    //
    if ($halo2 > 0.0) {
      let hg = smoothstep(0.0, 0.6, lb) * $halo2 * (1.0 - $fadeL * dk * dk);
      c += lut(mix(120.0, 190.0, sat(lb)), 0.5) * hg * (1.0 - sat(cov * 1.3)); cov = max(cov, hg * $haloC);
    }
    c *= exk;
    if (haveB > 0.5) { let bl = bw.g / (exk * F.u.w);
      //
      var keepB = mix(1.0, (0.0), $occ * smoothstep($occ0, $occ1, bl)) * (1.0 - (0.0) * sat(bw.a));
      //
      if ((0.0) > 0.0) { keepB *= mix(1.0, smoothstep((0.02), (0.2), bfar), (0.0)); }
      c *= keepB; cov *= keepB * (1.0 - $gradC * sat(-gr));
      //
      if ($uni > 0.0) { let b0 = mix(bb, bw, 0.5); let br = b0.rgb / F.u.w * $uniK; let ba = sat(b0.a);
        let ua = sat((cov - ba) / max(1.0 - ba, 0.05));
        let uc = max(max(c, br) - br * (1.0 - ua), vec3f(0));
        c = mix(c, uc, $uni); cov = mix(cov, ua, $uni);
      }
    }
  }
  let rgb = c; let al = cov;
  return vec4f(min(rgb * F.u.w * str, vec3f(40)), al * str);
}
`,
  );
  const comp = rpipe(d, CCODE, 'comp', [{ format: 'rgba16float', blend: OVER }]);
  const [pS, pD, pB, pC, pM] = await Promise.all([smear, down, blur, comp, meter]);
  let T = null;
  const free = () => {
    if (T) for (const k of ['A', 'V', 'S', 'D', 'G']) T[k].t.destroy();
    T = null;
  };
  return {
    setLut: (o) => {
      setLut(o);
      setR2(o);
    },
    SB,
    get T() {
      return T;
    },
    size(w, h, dv, dvv) {
      const key = [w, h, dv, dvv].join();
      if (T && T.key === key) return T;
      free();
      const fw = Math.ceil(w / dv),
        fh = Math.ceil(h / dv),
        vw = Math.ceil(w / dvv),
        vh = Math.ceil(h / dvv);
      T = {
        key,
        A: target(d, fw, fh),
        V: target(d, fw, fh),
        S: target(d, fw, fh),
        D: target(d, Math.floor(fw / 4), Math.floor(fh / 4)),
        G: target(d, Math.floor(fw / 4), Math.floor(fh / 4)),
      };
      T.gD = group(d, pD, [T.S.v, lin]);
      T.gG = group(d, pB, [T.D.v, lin]);
      T.gM = group(d, pM, [T.D.v, SB]);
      return T;
    },
    end(e, u, F, flame, mx, bv) {
      if (flame) {
        full(e, pS, group(d, pS, [u, T.A.v, T.V.v, lin]), T.S.v);
        full(e, pD, T.gD, T.D.v);
        full(e, pB, T.gG, T.G.v);
        const cp = e.beginComputePass();
        cp.setPipeline(pM);
        cp.setBindGroup(0, T.gM);
        cp.dispatchWorkgroups(1);
        cp.end();
      }
      full(e, pC, group(d, pC, [u, T.S.v, T.G.v, lin, lv, T.V.v, rv2, bv || T.D.v, SB]), F.color, 'load');
    },
    destroy() {
      free();
      lt.destroy();
    },
  };
}
