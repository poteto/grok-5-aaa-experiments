//
//
//
import { loadTexture as haulLoadTexture } from '../load/texload.js';
import { common as haulLoadCommon } from '../load/carpack.js';
import { readSections, decodeImage, texBinding } from '../../hero/kit.js';
import { TEX } from './texmeta.js';
import { AW, AH, PX, X0, Y1, Z0, FACES, DEPTH, ATLAS_CARS, WX0, WX_LAYERS } from './atlas.js';
import { LOOKS } from './looks.js';

//
export const lightFile = 'train-haul-light.bin';
export const TUNE = {
  gain: 1.1,
  sat: 1.05,
  wear: 1.1,
  grime: 1.1,
  stain: 1.0,
  ao: 1.0,
  fill: 1.22,
  relief: 1.0,
  key: 0.55,
  bounce: 1.0,
  visMin: 0.3,
  dbg: 0,
  soot: 1.1,
  detail: 1.0,
  edge: 1.0,
  board: 1.0,
  ink: 1.0,
  peel: 0.9,
  peelD: 1.0,
  //
  farG: 0.3,
  farS: 0.2,
  farW: 0.3,
  farF: 0.28,
  endF: 2.0,
  endS: 0.3,
  //
  wx: 1.1,
  wxS: 1.0,
  wxG: 1.0,
  wxF: 1.1,
  wxR: 1.0,
  wxL: 1.0,
  wxT: 1.0,
  wxFar: 0.3,
  wxI: 0.65,
  wxA: 1.0,
  wxC: 0.04,
  wxK: 1.1,
  wxE: 0.5,
  wxD: 0.4,
  wxB: 1.12,
  //
  wxH: 0.6,
  wxM: 0.3,
  wxO: 0.0,
  wxQ: 0.45,
  //
  wxN: 0.6,
  wxP: 1.0,
  wxW: 0.45,
  wxV: 0.5,
  //
  film: 0.03,
  matte: 0.08,
  gloss: 0.5,
  inkF: 0.1,
};
let DEV = false,
  ready = false,
  cars = false,
  aged = false;
const TK = Object.keys(TUNE);
const U = (k) => {
  const i = TK.indexOf(k);
  if (i < 0) throw new Error(k);
  return DEV ? `huU[${i >> 2}].${'xyzw'[i & 3]}` : `(${TUNE[k].toFixed(3)})`;
};
const f = (v) => (+v).toFixed(4);
const v3 = (c) => `vec3f(${c.map(f).join(', ')})`;

function texture(dev, imgs, maxL = 99) {
  return haulLoadTexture(dev, imgs, maxL, () => {
    const c0 = cars;
    cars = true;
    try {
      return haulCommon0();
    } finally {
      cars = c0;
    }
  });
}
export let BINDINGS = [];
const hasWx = (C) => {
  try {
    return C(WX0 + WX_LAYERS - 1, Uint8Array).length > 16;
  } catch {
    return false;
  }
};
export async function load(ctx, dev) {
  ready = cars = aged = false;
  BINDINGS = [];
  DEV = !!(ctx.param && +ctx.param('hulive', 0));
  const [S, C] = await Promise.all([
    readSections('train-haul-tex.bin'),
    readSections('train-haul-car.bin').catch(() => null),
  ]);
  if (!S) return null;
  const [ti, ci] = await Promise.all([
    Promise.all(Array.from({ length: TEX.length * 2 }, (_, i) => decodeImage(S(i, Uint8Array)))),
    C
      ? Promise.all(
          Array.from({ length: (aged = hasWx(C)) ? WX0 + WX_LAYERS : WX0 }, (_, i) => decodeImage(C(i, Uint8Array))),
        )
      : null,
  ]);
  const a = texture(dev, ti),
    bindings = [texBinding(46, a)],
    res = [a];
  if (ci) {
    const b = texture(dev, ci, 6);
    bindings.push(texBinding(47, b));
    res.push(b);
    cars = true;
  }
  if (DEV) {
    const ub = dev.createBuffer({
      size: (TK.length + 10 * PC.length * 4) * 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    const L0 = JSON.parse(JSON.stringify(LOOKS));
    //
    globalThis.huTune = (o) => {
      for (const v of ATLAS_CARS) LOOKS[v] = { ...L0[v], ...(o['c' + v] || {}) };
      Object.assign(TUNE, o);
      const D = Float32Array.from(TK, (k) => TUNE[k]);
      const A = new Float32Array(D.length + 10 * PC.length * 4);
      A.set(D);
      for (let v = 0; v < 10; v++) PC.forEach(([, fn], j) => A.set(fn(v), D.length + (v * PC.length + j) * 4));
      dev.queue.writeBuffer(ub, 0, A);
    };
    globalThis.huTune({});
    //
    globalThis.huWx = async (url) => {
      const d = new Uint8Array(await (await fetch(url)).arrayBuffer()),
        b = res[1];
      for (let k = 0; k < WX_LAYERS; k++) {
        let c = d.subarray(k * AW * AH * 4, (k + 1) * AW * AH * 4),
          W = AW,
          H = AH;
        for (let m = 0; m < 6; m++) {
          dev.queue.writeTexture({ texture: b, mipLevel: m, origin: [0, 0, WX0 + k] }, c, { bytesPerRow: W * 4 }, [
            W,
            H,
            1,
          ]);
          const w2 = W >> 1,
            h2 = H >> 1,
            o = new Uint8Array(w2 * h2 * 4);
          for (let y = 0; y < h2; y++)
            for (let x = 0; x < w2; x++)
              for (let q = 0; q < 4; q++) {
                const i = (y * 2 * W + x * 2) * 4 + q;
                o[(y * w2 + x) * 4 + q] = (c[i] + c[i + 4] + c[i + W * 4] + c[i + W * 4 + 4] + 2) >> 2;
              }
          c = o;
          W = w2;
          H = h2;
        }
      }
      return 'swapped';
    };
    bindings.push({
      layout: { binding: 48, visibility: 2, buffer: { type: 'uniform' } },
      entry: { binding: 48, resource: { buffer: ub } },
    });
    res.push(ub);
  }
  ready = true;
  BINDINGS = bindings;
  return { bindings, res };
}
const on = (o) => ready && !o.loco && o.has(40);
const L = Object.fromEntries(TEX.map((t, i) => [t[0], i]));
const look = (v, k, d) => LOOKS[v]?.[k] ?? d;
const PC = [
  ['huStainC', (v) => [...look(v, 'stain', [0.13, 0.055, 0.022]), look(v, 'ink', 1)]],
  ['huLook', (v) => [look(v, 'gain', 1), look(v, 'wear', 1), look(v, 'grime', 1), look(v, 'stainK', 1)]],
  ['huLook2', (v) => [look(v, 'sat', 1), look(v, 'wN', 0), look(v, 'soot', 1), look(v, 'wD', 0)]],
  //
  [
    'huWxA',
    (v) => [look(v, 'wS', 1), look(v, 'wG', 1), look(v, 'wF', 1), look(v, 'wR', 1)].map((x) => x * look(v, 'wx', 1)),
  ],
  [
    'huWxB',
    (v) => [
      look(v, 'wL', 1) * look(v, 'wx', 1),
      look(v, 'wT', 1) * look(v, 'wx', 1),
      look(v, 'wA', 1),
      look(v, 'wIn', 0.6),
    ],
  ],
  ['huWxC', (v) => [...look(v, 'tint', [1, 1, 1]), look(v, 'wC', 1)]],
  //
  ['huInkC', (v) => [...look(v, 'inkC', [0.12, 0.1, 0.08]), look(v, 'inkF', 1)]],
  //
  ['huHue', (v) => [...look(v, 'hue', [1, 1, 1]), look(v, 'inkS', 1)]],
  ['huCv', (v) => [...look(v, 'cv', [1, 1, 1]), look(v, 'con', 1)]],
];
const perCar = () =>
  PC.map(([name, fn], j) =>
    DEV
      ? `fn ${name}(v: u32) -> vec4f { return huU[${TK.length / 4 + j}u + min(v, 9u) * ${PC.length}u]; }`
      : `fn ${name}(v: u32) -> vec4f { switch v { ${ATLAS_CARS.map((v) => `case ${v}u: { return vec4f(${fn(v).map(f).join(', ')}); }`).join(' ')} default: { return vec4f(${fn(0).map(f).join(', ')}); } } }`,
  ).join('\n');

/*                                            */
export const common = () => haulLoadCommon(haulCommon0());
const haulCommon0 = () => /* wgsl */ `
@group(1) @binding(46) var huTx: texture_2d_array<f32>;
${cars ? '@group(1) @binding(47) var huCar: texture_2d_array<f32>;' : ''}
${DEV ? `@group(1) @binding(48) var<uniform> huU: array<vec4f, ${TK.length / 4 + 10 * PC.length}>;` : ''}
var<private> huGx: vec2f; var<private> huGy: vec2f; var<private> huWx: vec2f; var<private> huWy: vec2f;
${TEX.map((t, i) => `const HT_${t[0]} = ${i};`).join(' ')}
var<private> HT_S: array<vec4f, ${TEX.length}> = array<vec4f, ${TEX.length}>(${TEX.map((t) => `vec4f(${f(1 / t[1])}, ${f(1 / t[2])}, ${f(t[3] * 2)}, 0.0)`).join(', ')});
fn huK(l: i32) -> vec4f { return HT_S[l]; }
// material maps in the piece's frame; q in metres
fn huA(q: vec2f, l: i32, k: f32) -> vec3f { let s = huK(l).xy * k; return textureSampleGrad(huTx, sm, q * s, l * 2, huGx * s, huGy * s).rgb; }
fn huB(q: vec2f, l: i32, k: f32) -> vec3f { let c = huK(l); let s = c.xy * k; let t = textureSampleGrad(huTx, sm, q * s, l * 2 + 1, huGx * s, huGy * s).rgb; return vec3f((t.xy - 0.502) * c.z, t.z); }
// the same in the car's frame
fn huW(q: vec2f, l: i32, k: f32) -> vec3f { let s = huK(l).xy * k; return textureSampleGrad(huTx, sm, q * s, l * 2, huWx * s, huWy * s).rgb; }
fn huLin(c: vec3f) -> vec3f { return c * c * (c * 0.3 + 0.7); }
fn huLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn huSat(c: vec3f, k: f32) -> vec3f { return max(mix(vec3f(huLum(c)), c, k), vec3f(0.0)); }
// 0 in near and middle views, 1 when a car spans under a twentieth of the frame
var<private> huFar: f32 = 0.0;
fn huFarAt(wp: vec3f) -> f32 { let M = frame.viewProj; let s = max(length(vec3f(M[0].y, M[1].y, M[2].y)), 0.1); return smoothstep(60.0, 190.0, 2.0 * length(wp - rlCam()) / s); }
// faces turned away from the sun (car fronts) get extra fill, so that ends and cut logs still read
fn huBack(n: vec3f) -> f32 { let L = rlSunDir(); let h = normalize(vec3f(L.x, 0.0, L.z)); return smoothstep(0.1, 0.7, -dot(n, h)) * (1.0 - smoothstep(0.5, 0.9, abs(n.y))); }
fn huFill(n: vec3f) -> vec3f { let b = huBack(n); return (1.0 + ${U('endF')} * b) * mix(vec3f(1.0), vec3f(1.25, 1.0, 0.75), b * ${U('endS')} * 2.0); }
fn huFarW() -> f32 { return 1.0 - ${U('farW')} * huFar; }
fn huH(x: f32) -> f32 { return fract(sin(x * 127.1 + 3.7) * 43758.5453); }
fn huLine(d: f32, w: f32, px: f32) -> f32 { let ww = max(w, px); return saturate((ww * 0.5 - abs(d)) / px + 0.5) * (w / ww); }
// coverage of a uniform field above 1-c, filtered by the footprint
fn huCov(x: f32, c: f32, px: f32) -> f32 { let w = 0.012 + min(px * 5.0, 0.25); let t = 1.0 - c; let sharp = smoothstep(t - w, t + w, x); return mix(sharp, saturate(c), smoothstep(0.02, 0.08, px) * 0.6) * step(0.001, c); }
struct HuC { ao: f32, grime: f32, stain: f32, expo: f32, sky: f32, w: f32, A: vec3f, B: vec3f };
const HU_C0 = HuC(1.0, 0.0, 0.0, 0.4, 1.0, 0.0, vec3f(0.0), vec3f(0.0, 0.0, 0.5));
${perCar()}
// Years in service, baked per car by the offline weathering bake: soot, road grime, sun fade, rust, lost paint, tone.
struct HuG { fade: f32, loss: f32, tint: vec3f, on: f32, soot: f32, grime: f32, rust: f32, tone: f32, age: f32, lift: f32 };
const HU_G0 = HuG(0.0, 0.0, vec3f(1.0), 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0);
// brk: fine breakup around 0, so that borders stay crisp up close
fn huAge(v: u32, C: HuC, brk: f32, px: f32) -> HuG {
  let KA = huWxA(v); let KB = huWxB(v); let KC = huWxC(v);
  let k = ${U('wx')} * (1.0 - ${U('wxFar')} * huFar) * mix(KB.w, 1.0, C.w);
  let e = brk * ${U('wxE')} * mix(1.0, ${U('wxV')}, smoothstep(0.01, 0.04, px)) * (1.0 - smoothstep(0.08, 0.16, px));
  let A = C.A * KA.xyz * vec3f(${U('wxS')}, ${U('wxG')}, ${U('wxF')}) * k;
  let B = C.B.xy * vec2f(KA.w * ${U('wxR')}, KB.x * ${U('wxL')}) * k;
  let a0 = saturate(A + e * A * (1.0 - saturate(A)) * 2.0); let b0 = saturate(B + e * B * (1.0 - saturate(B)) * 2.0);
  let a3 = mix(a0, smoothstep(vec3f(0.1), vec3f(0.75), a0), ${U('wxH')}); let b2 = mix(b0, smoothstep(vec2f(0.1), vec2f(0.75), b0), ${U('wxH')});
  return HuG(a3.z, b2.y, KC.rgb, saturate(k), a3.x, a3.y, b2.x, (C.B.z - 0.5) * 2.0 * KB.y * ${U('wxT')} * k, saturate(KB.z * k), 1.0 + ${U('wxC')} * KC.w * saturate(k));
}
// each panel or stretch its own depth of colour; stretches left clean carry the car's colour
fn huTone(a: vec3f, G: HuG, dull: f32) -> vec3f {
  let d = (${U('wxO')} + dull * ${U('wxP')}) * G.on * (1.0 - ${U('wxW')} * huFar);
  return huSat(a, max((1.0 - 0.3 * G.tone) * (1.0 - d), 0.0)) * (1.0 + ${U('wxQ')} * G.tone) * (1.0 - 0.3 * d) * G.lift;
}
// faded, chalked paint: pigment thins and pales but keeps its hue
fn huFade(a: vec3f, tint: vec3f, k: f32) -> vec3f { return mix(a, huSat(a, 1.0 - ${U('wxD')}) * tint * ${U('wxB')} + vec3f(0.016, 0.014, 0.012), k); }
// sign paint sunk toward the ochre body beneath it: contrast and chroma both give way
fn huSink(a: vec3f, k: f32) -> vec3f { return mix(a, mix(huSat(a, 0.6), vec3f(0.36, 0.2, 0.07), 0.45), saturate(k * ${U('wxN')}) * (1.0 - 0.35 * huFar)); }
// the film every car on a steam road carries: pulls all colours a little toward dusty grey-brown
fn huFilm(a: vec3f, k: f32) -> vec3f { return mix(a, mix(vec3f(huLum(a)), vec3f(0.16), 0.35) * vec3f(1.04, 1.0, 0.95), saturate(${U('film')} * k)); }
fn huSoil(a: vec3f, G: HuG, stainC: vec3f, k: f32) -> vec3f {
  let kk = k * ${U('wxK')}; let mm = ${U('wxM')};
  var c = mix(a, mix(a * vec3f(0.62, 0.33, 0.17), stainC * 1.3, mm), saturate(G.rust * 0.9 * kk));
  // road grime: darkens pale paint, dusts dark paint
  c = mix(c, mix(huSat(c, 0.6) * vec3f(0.4, 0.32, 0.24), vec3f(0.09, 0.07, 0.05), mm), saturate(G.grime * 0.88 * kk));
  return mix(c, mix(huSat(c, 0.5) * vec3f(0.24, 0.21, 0.19), vec3f(0.028, 0.025, 0.023), mm), saturate(G.soot * 0.9 * kk));
}
fn huCarAt(v: u32, p: vec3f, n: vec3f, px: f32) -> HuC {
  var o = HU_C0;
  ${
    !cars
      ? 'return o;'
      : `
  if (v < ${ATLAS_CARS[0]}u || v > ${ATLAS_CARS[ATLAS_CARS.length - 1]}u) { return o; }
  let a = abs(n); let h = max(a.x, a.z);
  let kb = select(smoothstep(0.6, 0.85, a.y), 0.0, n.y < 0.0 && h > 0.3);
  let ci = i32(v - ${ATLAS_CARS[0]}u); let l = ci * 2;
  let lod = clamp(log2(max(px * ${f(PX)}, 1.0)), 0.0, 5.0); let m = exp2(lod) + 0.5;
  var A = vec3f(0.0); var B = vec3f(0.0); var W = 0.0; var WA = vec3f(0.0); var WB = vec3f(0.0);
  // one call site for both views of a sloping face
  let n0 = select(0, 1, kb >= 1.0); let n1 = select(1, 2, kb > 0.0);
  for (var it = n0; it < n1; it++) {
    var q: vec3f; var F: vec4f; var D = vec2f(${DEPTH[0].map(f)}); var tol = 0.12;
    let wt = select(1.0 - kb, kb, it == 1);
    if (it == 1) {
      if (n.y < 0.0) { A += vec3f(1.0, 0.0, 0.0) * wt; B += vec3f(0.2, 0.2, 0.0) * wt; WB += vec3f(0.0, 0.0, 0.5) * wt; continue; }
      q = vec3f(p.x - ${f(X0)}, p.z - ${f(Z0)}, p.y); F = vec4f(${FACES[2].map(f)}); D = vec2f(${DEPTH[2].map(f)});
    } else if (a.z >= a.x) { q = vec3f(p.x - ${f(X0)}, ${f(Y1)} - p.y, p.z * sign(n.z)); F = select(vec4f(${FACES[1].map(f)}), vec4f(${FACES[0].map(f)}), n.z > 0.0); }
    else { q = vec3f(p.z - ${f(Z0)}, ${f(Y1)} - p.y, p.x * sign(n.x)); F = select(vec4f(${FACES[4].map(f)}), vec4f(${FACES[3].map(f)}), n.x > 0.0); D = select(vec2f(${DEPTH[4].map(f)}), vec2f(${DEPTH[3].map(f)}), n.x > 0.0); tol = 0.3; }
    let uv = (F.xy + clamp(q.xy * ${f(PX)}, vec2f(m), F.zw - m)) / vec2f(${f(AW)}, ${f(AH)});
    let ta = textureSampleLevel(huCar, smc, uv, l, lod).rgb; let tb = textureSampleLevel(huCar, smc, uv, l + 1, min(lod, 2.0)).rgb;
    let w = 1.0 - smoothstep(tol, tol * 2.5, tb.z * D.y + D.x - q.z);
    A += vec3f(mix(1.0, ta.x, w), ta.yz * w) * wt; B += vec3f(mix(0.3, tb.x, w), mix(0.5, tb.y, w), 0.0) * wt; W += w * wt;
    ${
      aged
        ? `let wl = clamp(lod - 1.0, 0.0, 3.5); let wm = exp2(wl + 1.0) + 1.0;
    let wuv = (F.xy + clamp(q.xy * ${f(PX)}, vec2f(wm), F.zw - wm)) / vec2f(${f(AW * 2)}, ${f(AH * 2)}) + vec2f(0.0, f32(ci & 1) * 0.5);
    WA += textureSampleLevel(huCar, smc, wuv, ${WX0} + (ci >> 1), wl).rgb * wt; WB += textureSampleLevel(huCar, smc, wuv + vec2f(0.5, 0.0), ${WX0} + (ci >> 1), wl).rgb * wt;`
        : 'WB += vec3f(0.0, 0.0, 0.5) * wt;'
    }
  }
  o = HuC(A.x, A.y, A.z, B.x, B.y, W, WA, WB);`
  }
  return o;
}
`;

export const help = (o) =>
  !on(o)
    ? ''
    : common() +
      /* wgsl */ `
var<private> huEm: vec3f = vec3f(0.0);
var<private> huTr: vec3f = vec3f(0.0);
var<private> huOn: f32 = 0.0;
var<private> huDbg: vec3f = vec3f(0.0);
var<private> huAo: f32 = 1.0;
var<private> huSh: vec3f = vec3f(0.0);
var<private> huRimW: f32 = 0.0;
struct HuS { a: vec3f, r: f32, m: f32, b: vec2f, ao: f32, sh: f32, fz: f32, coat: f32, coatR: f32, f0: f32, an: f32, g: f32, s: f32, d: f32 };
// inputs: base linear colour; uv in the piece; wq in the car (y down); e = distance to the piece's edge (m); ext = half extents
struct HuI { base: vec3f, uv: vec2f, wq: vec2f, p: vec3f, ln: vec3f, seed: f32, wear: f32, edge: f32, ed: vec2f, ext: vec2f, px: f32, up: f32, mac: vec3f, expo: f32, sky: f32, stainC: vec3f, G: HuG };

fn huRust(k: f32) -> vec3f { return mix(vec3f(0.07, 0.03, 0.016), vec3f(0.21, 0.085, 0.032), k); }

fn huSurf(kind: u32, I: HuI, H: Vh) -> HuS {
  var o = HuS(I.base, 0.8, 0.0, vec2f(0.0), 1.0, 1.0, 0.0, 0.0, 0.3, 0.035, 0.0, 1.0, 1.0, 1.0);
  let base = I.base; let uv = I.uv; let px = I.px; let seed = I.seed; let wear = I.wear;
  let s2 = huH(seed * 91.7);
  let q = uv + vec2f(seed * 17.31, s2 * 7.77);
  let fine = 1.0 - smoothstep(0.004, 0.025, px);
  let far = smoothstep(0.008, 0.05, px);
  let det = ${U('detail')} * (1.0 + 0.6 * far);
  // nearness to the arrises of the piece
  let hasE = I.ext.x > 0.0;
  let eMin = min(I.ed.x, I.ed.y);
  let eW = clamp(min(I.ext.x, I.ext.y) * 0.5, 0.012, 0.06);
  let near = select(0.0, 1.0 - smoothstep(0.0, eW, eMin), hasE) * ${U('edge')};
  let nearW = select(0.0, 1.0 - smoothstep(0.0, 0.25, eMin), hasE);
  let edge = max(I.edge * 0.8, near);
  let clus = I.mac.z;
  switch kind {
    case 0u, 19u, 1u, 20u: {
      var qq = q; var seam = 0.0; var bv = 0.0; var bv2 = 0.0; var bEdge = edge; var sb = vec2f(0.0);
      if (kind == 19u || kind == 20u) {
        let bw = select(0.1, 0.05, kind == 20u); let bi = floor(uv.y / bw); let fr = fract(uv.y / bw);
        bv = huH(bi + seed * 91.0) - 0.5; bv2 = huH(bi * 1.7 + seed * 13.0) - 0.5; qq = q + vec2f(bv * 13.0, bv2 * 5.0);
        seam = huLine((fract(fr + 0.5) - 0.5) * bw, bw * 0.08, px);
        bEdge = max(edge, (1.0 - smoothstep(0.0, 0.2, min(fr, 1.0 - fr))) * fine);
        sb.y = (fr - 0.5) * 0.3 * fine + bv2 * 0.12 * fine;
      }
      let W = huA(qq, HT_wood, 1.0); let Wb = huB(qq, HT_wood, 1.0);
      let grain = (W.x - 0.5) * 2.0 * det;
      if (kind == 1u || kind == 20u) {
        var a = base * max(0.3, 1.0 + grain * 1.1 + bv * 0.4 + (s2 - 0.5) * 0.12);
        // sun and rain silver the surface; fresh cuts stay warm
        let age = saturate(wear * (0.35 + 0.9 * I.mac.x) + (I.expo - 0.4) * 0.6 + I.up * 0.1);
        let grey = vec3f(huLum(a)) * vec3f(1.02, 0.98, 0.93);
        a = mix(a, grey * 0.95, age * 0.65);
        a = mix(a, grey * vec3f(0.95, 0.93, 0.9), I.G.fade * 0.6);
        a = mix(a * vec3f(1.0, 0.97, 0.93), a, 0.5 + 0.5 * saturate(-grain * 3.0));
        let chk = W.z * saturate(wear * 1.6);
        a *= 1.0 - 0.65 * chk; a *= 1.0 - 0.6 * seam;
        a *= 1.0 + 0.18 * bEdge * fine;
        o.a = a; o.r = clamp(0.82 + (W.y - 0.5) * 0.5, 0.5, 1.0); o.b = Wb.xy * 0.9 + sb; o.ao = Wb.z * (1.0 - 0.45 * seam); o.fz = 0.12; o.f0 = 0.025;
      } else {
        let P = huA(qq, HT_peel, 1.0);
        // each board takes the weather its own way
        let bk = ${U('board')} * I.G.on;
        let own = (huH(seed * 37.1 + 1.3) - 0.5) + bv;
        var a = base * (1.0 + grain * 0.35 + bv * 0.18 + own * 0.3 * bk);
        a = huFade(a, I.G.tint, saturate(I.G.fade * (1.0 + own * 0.9 * bk)));
        // chalking where the sun reaches
        let fade = saturate(wear * (0.15 + 0.8 * I.mac.x) * (0.5 + I.sky) + (P.z - 0.5) * 0.8);
        a = mix(a, huSat(a, 0.8) * 1.12 + 0.006, fade * 0.5);
        // paint lets go along the grain, at arrises and on exposed, struck places
        let cov = saturate((0.005 + 0.12 * wear * wear) * smoothstep(0.45, 0.9, clus) * 1.6 + max(I.expo - 0.5, 0.0) * 0.4 * wear + bEdge * 0.16 * wear * (0.3 + clus) + nearW * 0.02 * wear + max(bv2, 0.0) * 0.04 * wear + I.G.loss * saturate(0.7 + own * 1.6 * bk) + max(own - 0.3, 0.0) * 1.5 * I.G.on * saturate(I.G.loss * 4.0 + I.G.fade * 0.3));
        let peel = huCov(P.x, cov, px);
        let rim = huCov(P.x, cov + 0.05, px) * (1.0 - peel) * fine;
        let wood = mix(vec3f(0.11, 0.095, 0.08), vec3f(0.17, 0.125, 0.085), s2 * 0.6) * max(0.4, 1.0 + grain * 1.2) * (1.0 + 0.25 * I.G.loss);
        a = mix(a, a * 1.25 + 0.01, rim * 0.5);
        a *= 1.0 - 0.25 * P.y * wear * fine;
        a = mix(a, wood, peel);
        a *= 1.0 - 0.55 * seam;
        o.a = a; o.r = mix(clamp(0.58 + fade * 0.2 + I.G.fade * 0.15 + (W.y - 0.5) * 0.3, 0.4, 0.95), 0.9, peel);
        o.b = Wb.xy * mix(0.35, 0.9, peel) + sb; o.ao = mix(1.0, Wb.z, 0.5) * (1.0 - 0.45 * seam); o.f0 = 0.03;
      }
      o.sh = 1.0 - 0.35 * seam;
    }
    case 2u, 17u, 22u: {
      let gl = select(0.0, ${U('gloss')}, kind == 22u);
      let M = huA(q, HT_metal, 1.0); let Mb = huB(q, HT_metal, 1.0);
      let Sc = huA(q * 0.8, HT_scratch, 1.0);
      var a = base * (1.0 + (M.x - 0.5) * 0.7 * det);
      var seam = 0.0; var sb = vec2f(0.0); var riv = 0.0; var nearS = 0.0;
      if (kind == 17u) {
        let Pn = vec2f(1.6, 1.2); let c = uv / Pn; let fr = (fract(c + 0.5) - 0.5) * Pn;
        seam = max(huLine(fr.x, 0.012, px), huLine(fr.y, 0.012, px));
        nearS = 1.0 - smoothstep(0.0, 0.12, min(abs(fr.x), abs(fr.y)));
        let r1 = vec2f(abs(fr.x) - 0.045, (fract(uv.y / 0.09) - 0.5) * 0.09); let r2 = vec2f((fract(uv.x / 0.09) - 0.5) * 0.09, abs(fr.y) - 0.045);
        let rr = select(r2, r1, length(r1) < length(r2)); let d = length(rr);
        riv = (1.0 - smoothstep(0.011, 0.016, d)) * (1.0 - smoothstep(0.006, 0.02, px));
        sb = rr / 0.016 * vec2f(select(1.0, sign(fr.x), length(r1) < length(r2)), select(sign(fr.y), 1.0, length(r1) < length(r2))) * 1.0 * riv;
        let pid = huH(floor(c.x) * 7.0 + floor(c.y) * 3.0 + seed);
        a *= 0.93 + 0.14 * pid;
        a *= 1.0 - 0.45 * seam;
        // oil-canning of each sheet
        let cc = fract(c) - 0.5; sb += cc * (pid - 0.5) * 0.12;
      }
      let w = wear * (1.0 - 0.6 * gl);
      a = huFade(a, I.G.tint, I.G.fade * (1.0 - 0.5 * gl));
      let fade = saturate(w * (0.2 + 0.8 * I.mac.x) * (0.4 + I.sky));
      a = mix(a, huSat(a, 0.75) * 1.18 + 0.006, fade * 0.5);
      let cov = saturate(0.004 + 0.06 * w * smoothstep(0.3, 0.9, clus) + edge * mix(0.3, 0.14, gl) * (0.15 + wear) + nearS * 0.08 * w + (I.expo - 0.5) * 0.3 * w + I.G.loss * 0.6 * (1.0 - 0.6 * gl));
      let chip = huCov(M.z, cov, px);
      let bloom = huCov(Sc.z, cov * 0.8 + 0.02 * w, px) * (1.0 - gl * 0.8);
      let scr = Sc.x * saturate(wear * 1.5) * (0.4 + 0.6 * clus);
      let rustC = huRust(saturate(M.x * 1.6 - 0.3));
      a = mix(a, a * 1.3 + 0.01, Sc.y * 0.35 * wear);
      a = mix(a, rustC * 0.9, bloom * 0.6);
      // fresh chips show bright steel on machinery, rust elsewhere
      let bare = chip * gl;
      a = mix(a, mix(rustC, vec3f(0.36, 0.35, 0.34), gl), max(chip, scr * 0.5));
      o.a = a; o.m = max(bare, scr * 0.5 * gl) * 0.8;
      let dull = max(max(chip * (1.0 - gl), bloom * 0.6), 0.0);
      o.r = mix(clamp(mix(0.5, 0.3, gl) + (M.y - 0.5) * 0.6 + fade * 0.15 + I.G.fade * 0.2, 0.2, 0.9), 0.9, dull);
      o.coat = gl * 0.6 * (1.0 - chip) * (1.0 - Sc.y * 0.5); o.coatR = 0.22 + (M.y - 0.5) * 0.2;
      o.b = Mb.xy * 1.2 - sb; o.ao = Mb.z * (1.0 - 0.3 * seam); o.sh = 1.0 - 0.3 * seam;
      o.g = 1.0 - gl * 0.5; o.s = 1.0 - gl * 0.7; o.d = 1.0 - gl * 0.5;
    }
    case 3u, 23u: {
      let M = huA(q, HT_metal, 1.6); let Mb = huB(q, HT_metal, 1.6); let Sc = huA(q, HT_scratch, 1.0);
      let heavy = select(0.0, 1.0, kind == 23u);
      let k = mix(huCov(Sc.z, saturate(0.05 + 0.3 * wear * (0.5 + clus) + edge * 0.2), px), 0.6 + 0.4 * M.z, heavy);
      let rustC = huRust(saturate((M.x - 0.5) * 3.0 + 0.5));
      let iron = base * (1.0 + (M.x - 0.5) * 1.4);
      o.a = mix(iron, select(rustC, rustC * base * 5.0, heavy > 0.5), k * 0.9);
      // rubbed arrises of iron show dull steel
      let rub = edge * (1.0 - heavy) * smoothstep(0.4, 0.7, M.z) * 0.7;
      o.a = mix(o.a, vec3f(0.32, 0.31, 0.3), rub); o.m = rub;
      o.r = mix(mix(0.5 + (M.y - 0.5) * 0.5, 0.92, k), 0.35, rub);
      o.coat = (1.0 - k) * 0.25 * (1.0 - heavy); o.coatR = 0.35;
      o.b = Mb.xy * 1.6; o.ao = Mb.z; o.s = 0.5;
    }
    case 4u: {
      let M = huA(q, HT_metal, 1.5); let Mb = huB(q * vec2f(0.3, 2.0), HT_metal, 1.5); let Sc = huA(q, HT_scratch, 1.0);
      let tarn = saturate(wear * (0.2 + 1.1 * (M.x - 0.25) * 1.5) - edge * 0.4);
      o.a = mix(base, base * vec3f(0.5, 0.45, 0.4), tarn * 0.75); o.m = 1.0 - tarn * 0.25;
      o.r = clamp(0.26 + 0.3 * tarn + (M.y - 0.5) * 0.3 + Sc.y * 0.15, 0.15, 0.8);
      o.an = 0.4; o.b = Mb.xy * 0.5; o.g = 0.4; o.s = 0.2; o.d = 0.4;
    }
    case 5u: {
      let T = huA(q, HT_bark, 1.0); let Tb = huB(q, HT_bark, 1.0);
      let W = huA(q, HT_wood, 0.7);
      let tone = max(0.3, 1.0 + (T.x - 0.5) * 1.8 * det);
      var a = base * tone * mix(vec3f(1.0), vec3f(1.12, 0.95, 0.85), saturate(T.y));
      // bark torn off in handling, in long strips
      let cov = saturate(0.16 * max(wear - 0.1, 0.0) * smoothstep(0.3, 0.8, I.mac.x + (s2 - 0.5) * 0.5));
      let strip = huCov(T.z, cov, px);
      let rim = huCov(T.z, cov + 0.06, px) * (1.0 - strip);
      let wood = vec3f(0.3, 0.2, 0.12) * max(0.5, 1.0 + (W.x - 0.5) * 2.5) * (0.8 + 0.4 * s2);
      a *= 1.0 - 0.4 * rim;
      a = mix(a, vec3f(huLum(a)) * 1.1, I.G.fade * 0.4);
      o.a = mix(a, wood, strip); o.r = 0.95; o.f0 = 0.02;
      o.ao = mix(mix(1.0, Tb.z, 0.9), 1.0, strip); o.sh = mix(mix(1.0, Tb.z, 0.6) * clamp(0.85 + 0.2 * tone, 0.75, 1.1), 1.0, strip);
      o.b = Tb.xy * (1.0 - strip * 0.85); o.g = 0.3; o.s = 0.0; o.d = 0.5;
    }
    case 24u: {
      // peeled trunk: long fibres, browned cambium streaks, scuffs from skidding and shreds of inner bark
      let dk = ${U('peelD')} * mix(1.5, 0.9, far);
      let sq = vec2f(0.35, 1.6); let g0 = huGx; let g1 = huGy; huGx = g0 * sq; huGy = g1 * sq;
      let W = huA(q * sq, HT_wood, 1.0); let Wb = huB(q * sq, HT_wood, 1.0); huGx = g0; huGy = g1;
      let Z = huA(q * vec2f(0.5, 2.0) + 1.3, HT_macro, 1.0);
      let Zb = textureSampleGrad(huTx, sm, (q.yx * vec2f(2.2, 0.45)) * 0.125, HT_macro * 2 + 1, huGx.yx * vec2f(2.2, 0.45) * 0.125, huGy.yx * vec2f(2.2, 0.45) * 0.125).rgb;
      let T = huA(q * vec2f(0.5, 1.3) + 0.7, HT_bark, 1.0);
      var a = base * ${U('peel')} * mix(0.9, 1.05, far) * vec3f(1.0, 0.96, 0.9);
      a *= max(0.4, 1.0 + (W.x - 0.5) * 2.6 * det * dk);
      // cambium browns in long streaks
      let cam = smoothstep(0.5, 0.85, Zb.y) * dk;
      a = mix(a, a * vec3f(0.8, 0.66, 0.52), cam * 0.6);
      // weathered and scuffed lengths
      let sc = smoothstep(0.55, 0.85, Zb.x) * dk;
      a = mix(a, vec3f(huLum(a)) * vec3f(0.85, 0.78, 0.7), sc * 0.5);
      a *= 0.88 + 0.24 * Z.x;
      let shred = huCov(T.z, 0.07 * dk * smoothstep(0.3, 0.8, Zb.x), px);
      a = mix(a, vec3f(0.16, 0.08, 0.04) * (0.6 + 0.8 * T.x), shred * 0.85);
      a *= max(0.3, 1.0 - 0.6 * W.z * dk);
      a = mix(a, vec3f(huLum(a)) * vec3f(0.95, 0.88, 0.8), I.G.fade * 0.6);
      o.a = a; o.r = 0.7 + 0.2 * sc; o.f0 = 0.03; o.b = Wb.xy * 1.2; o.ao = mix(1.0, Wb.z, 0.8); o.sh = 1.0 - 0.15 * cam; o.g = 0.3; o.s = 0.2; o.d = 0.4;
    }
    case 6u: {
      let an = seed * 6.2832; let R = mat2x2f(cos(an), sin(an), -sin(an), cos(an));
      let e = R * uv + 0.8;
      let T = huA(e, HT_endgrain, 1.0); let Tb = huB(e, HT_endgrain, 1.0);
      let r = length(uv);
      var a = base * (1.0 + (T.x - 0.5) * 2.4 * det);
      // heartwood deeper than sapwood
      a *= mix(vec3f(0.92, 0.82, 0.74), vec3f(1.08, 1.06, 1.02), smoothstep(0.25, 0.5, r + (s2 - 0.5) * 0.2));
      a = mix(a, vec3f(huLum(a)) * 0.8, saturate(wear - 0.3) * 0.8);
      a = mix(a, vec3f(huLum(a)) * vec3f(0.92, 0.88, 0.84), I.G.fade * 0.6);
      a *= 1.0 - 0.75 * T.z;
      o.a = a; o.r = 0.9; o.f0 = 0.025; o.b = transpose(R) * Tb.xy; o.ao = 1.0 - 0.5 * T.z; o.g = 0.4; o.s = 0.3; o.d = 0.4;
    }
    case 7u: {
      let T = huA(q, HT_rock, 1.3); let Tb = huB(q, HT_rock, 1.3);
      var a = base * max(0.3, 1.0 + (T.x - 0.5) * 2.2 * det) * (0.75 + 0.5 * I.mac.x);
      a = mix(a, a * vec3f(1.25, 0.9, 0.7), huCov(T.z, 0.25 * (0.5 + wear), px) * 0.7);
      o.a = a; o.r = clamp(0.8 + (T.y - 0.5) * 0.8, 0.4, 1.0); o.b = Tb.xy * 1.5; o.ao = Tb.z; o.sh = mix(1.0, Tb.z, 0.8); o.g = 0.2; o.s = 0.0; o.d = 0.3;
    }
    case 18u: {
      let T = huA(q, HT_gravel, 0.8); let Tb = huB(q, HT_gravel, 0.8);
      var a = base * max(0.35, 1.0 + (T.x - 0.5) * 1.8 * det);
      a *= mix(vec3f(1.0), mix(vec3f(0.85, 0.9, 1.0), vec3f(1.2, 0.95, 0.8), T.z), fine);
      a *= 0.8 + 0.4 * I.mac.x;
      o.a = a; o.r = 0.9; o.f0 = 0.03; o.b = Tb.xy; o.ao = Tb.z; o.sh = mix(1.0, Tb.z, 0.8); o.g = 0.2; o.s = 0.0; o.d = 0.5;
    }
    case 8u, 21u: {
      let thin = select(0.0, 1.0, kind == 21u);
      let k = mix(0.8, 1.6, thin);
      let T = huA(q, HT_canvas, k); let Tb = huB(q, HT_canvas, k);
      var a = base * (1.0 + (T.x - 0.5) * 2.2 * det);
      var sb = Tb.xy * 0.8;
      if (thin < 0.5) {
        // lapped seams between bolts of duck
        let sd = (fract(uv.x / 0.9 + 0.5) - 0.5) * 0.9; let sm_ = huLine(sd, 0.03, px);
        a *= 1.0 - 0.18 * sm_; a *= 0.95 + 0.1 * huH(floor(uv.x / 0.9) + seed * 7.0);
        sb.x -= clamp(sd / 0.015, -1.0, 1.0) * sm_ * 0.5;
        // water marks with a darker tide line
        let st = huCov(T.z, 0.3 * wear, px); let tide = (huCov(T.z, 0.3 * wear + 0.03, px) - st) * fine;
        a *= (1.0 - 0.15 * st) * (1.0 - 0.25 * tide);
        a = mix(a, huSat(a, 0.7) * 1.15, I.mac.x * wear * 0.5);
        a = mix(a, huSat(a, 0.6) * 1.5 + 0.012, I.G.fade * 0.8);
      }
      o.a = a; o.r = 0.95; o.f0 = 0.015; o.fz = 0.35; o.b = sb; o.ao = mix(1.0, Tb.z, 0.8); o.sh = mix(1.0, Tb.z, 0.7);
      huSh = (a * 1.4 + 0.02) * 0.08;
      if (thin > 0.5) { huTr = a * 0.7; o.g = 0.0; o.s = 0.0; o.d = 0.0; } else { o.g = 0.6; o.s = 0.3; o.d = 0.7; }
    }
    case 9u: {
      let T = huA(q, HT_burlap, 0.8); let Tb = huB(q, HT_burlap, 0.8); let C = huB(q, HT_canvas, 2.5);
      var a = base * (1.0 + (T.x - 0.5) * 2.0);
      a *= 1.0 - 0.25 * huCov(T.z, 0.25 * wear, px);
      o.a = a; o.r = 1.0; o.f0 = 0.015; o.fz = 0.5; o.b = Tb.xy * 0.6 + C.xy; o.ao = Tb.z * C.z; o.g = 0.6; o.s = 0.3; o.d = 0.6;
    }
    case 10u: {
      let st = sin((uv.x * 1.0 + uv.y) * 150.0); let T = huA(q, HT_burlap, 1.0);
      o.a = base * (0.85 + 0.25 * st * fine) * (0.8 + 0.4 * T.x); o.r = 0.95; o.fz = 0.3; o.b = vec2f(cos((uv.x + uv.y) * 150.0) * 0.5 * fine); o.g = 0.4; o.s = 0.0;
    }
    case 11u: {
      let M = huA(q, HT_metal, 0.8); let Mb = huB(q, HT_metal, 0.8); let Sc = huA(q * 0.6, HT_scratch, 1.0);
      let sd = (fract(uv.x / 0.75 + 0.5) - 0.5) * 0.75; let seam = huLine(sd, 0.035, px);
      let pid = huH(floor(uv.x / 0.75) + seed * 31.0);
      var a = huFade(base * (1.0 + (M.x - 0.5) * 1.6 * det) * (0.85 + 0.3 * pid), I.G.tint, I.G.fade);
      let rust = huCov(Sc.z, 0.12 * wear + 0.15 * (1.0 - smoothstep(0.0, 0.08, abs(sd))) * wear, px);
      a = mix(a, huRust(M.x) * 0.8, rust * 0.7);
      a *= 1.0 - 0.3 * seam;
      o.a = a; o.r = clamp(0.62 + (M.y - 0.5) * 0.6 + rust * 0.3, 0.35, 1.0);
      o.b = Mb.xy * 1.5 - vec2f(clamp(sd / 0.02, -1.0, 1.0) * seam * 0.9, 0.0); o.ao = Mb.z; o.sh = 1.0 - 0.25 * seam;
    }
    case 13u: {
      let T = huA(q * vec2f(1.5, 1.0), HT_wood, 1.5); let T2 = huA(q.yx * vec2f(1.2, 1.0) + 3.0, HT_wood, 1.7); let Tb = huB(q, HT_bark, 2.0);
      o.a = base * max(0.3, 0.95 + (T.x - 0.5) * 2.5 + (T2.x - 0.5) * 1.5); o.r = 0.9; o.fz = 0.4; o.b = Tb.xy * 0.8; o.ao = mix(1.0, Tb.z, 0.8); o.g = 0.3; o.s = 0.0; o.d = 0.4;
    }
    case 14u: {
      let M = huA(q, HT_metal, 1.0);
      o.a = vec3f(0.01); o.r = 0.06 + 0.2 * saturate(M.x - 0.4) * wear; o.f0 = 0.045;
      // a lit room behind the pane: brighter toward the middle, falling off to the frame
      let c = select(vec2f(0.0), I.ed / max(I.ext, vec2f(0.01)), hasE);
      let inner = mix(0.35, 1.0, smoothstep(0.0, 0.8, min(c.x, c.y) + 0.2));
      let glow = 0.06 + min(H.b.z, 1.0) * 0.7;
      // lamplight pooled high in the room, darker furnishings below
      let furn = 0.55 + 0.9 * huA(q * vec2f(1.0, 0.4), HT_macro, 6.0).x;
      huEm = base * glow * inner * (0.7 + 0.6 * s2) * furn;
      o.g = 0.3; o.s = 0.0; o.d = 0.3; huRimW = 1.0;
    }
    case 15u: { o.a = base * 0.2; o.r = 0.3; huEm = base * 6.0 * (0.92 + 0.08 * sin(rlTime() * 11.0 + seed * 40.0)); o.g = 0.0; o.s = 0.0; o.d = 0.0; }
    case 16u: {
      let T = huA(q, HT_gravel, 0.7); let Tb = huB(q, HT_gravel, 0.7);
      o.a = vec3f(0.022, 0.022, 0.024) * max(0.4, 1.0 + (T.x - 0.5) * 2.5); o.r = clamp(0.45 + (T.y - 0.5) * 1.2, 0.2, 0.9); o.b = Tb.xy; o.ao = Tb.z; o.g = 0.0; o.s = 0.0; o.d = 0.0;
    }
    default: { let M = huA(q, HT_metal, 1.0); let Mb = huB(q, HT_metal, 1.0); o.a = base * (1.0 + (M.x - 0.5)); o.r = 0.7 + (M.y - 0.5) * 0.4; o.b = Mb.xy * 0.5; }
  }
  return o;
}
// Charlie sheen (Estevez and Kulla 2017) with Neubelt visibility
fn huSheen(n: vec3f, v: vec3f, l: vec3f, r: f32) -> f32 {
  let h = normalize(v + l); let nh = saturate(dot(n, h)); let nl = saturate(dot(n, l)); let nv = max(dot(n, v), 0.05);
  let D = (2.0 + 1.0 / r) * pow(max(1.0 - nh * nh, 1e-4), 0.5 / r) * 0.5;
  return min(D / (4.0 * (nl + nv - nl * nv)), 4.0) * nl;
}
`;

export const pre = (o) =>
  !on(o)
    ? ''
    : /* wgsl */ `
  let huDx = dpdx(i.wp); let huDy = dpdy(i.wp); let huUx = dpdx(i.uv.xy); let huUy = dpdy(i.uv.xy); let huLx = dpdx(i.lp.xyz); let huLy = dpdy(i.lp.xyz);
  if (mid == 40u || mid == 41u) {
    huOn = 1.0; huGx = huUx; huGy = huUy; huFar = huFarAt(i.wp);
    let LK = huLook(i.bi.y); let LK2 = huLook2(i.bi.y);
    let CV = huCv(i.bi.y);
    let cast0 = select(select(vec3f(1.0), huHue(i.bi.y).rgb, (0x15E00E7u & (1u << min(sub, 31u))) != 0u), CV.rgb, sub == 8u || sub == 21u);
    var b0 = huSat(huLin(i.col.rgb) * cast0, LK2.x * ${U('sat')} * (1.0 + ${U('farS')} * huFar));
    if (CV.w != 1.0 && (sub == 2u || sub == 22u)) { b0 *= pow(clamp(huLum(b0) / 0.12, 0.15, 6.0), CV.w - 1.0); }
    let base = b0 * LK.x * ${U('gain')} * (1.0 + ${U('farG')} * huFar);
    let ln = normalize(i.ln); let an = abs(ln);
    let side = an.z >= an.x && an.y < 0.75; let topf = an.y >= 0.75;
    let wq = select(select(vec2f(lp.z + 20.0, -lp.y), vec2f(lp.x, lp.z + 60.0), topf), vec2f(lp.x + select(0.0, 40.0, ln.z < 0.0), -lp.y), side) + H.a.x * 13.0;
    huWx = select(select(vec2f(huLx.z, -huLx.y), huLx.xz, topf), vec2f(huLx.x, -huLx.y), side);
    huWy = select(select(vec2f(huLy.z, -huLy.y), huLy.xz, topf), vec2f(huLy.x, -huLy.y), side);
    let seed = f32(i.mat.w) / 255.0;
    let still = mid == 40u;
    let wc = floor(i.uv.w / 2.0 + 0.01);
    let wear = saturate(select(select(f32(i.mat.z) / 255.0, 0.5, i.mat.z == 0u), select((wc - 1.0) / 30.0, 0.4, wc < 0.5), !still) * LK.y * ${U('wear')});
    var ext = vec2f(0.0); var ed = vec2f(9.0);
    if (still && i.uv.z > 8.0) {
      let cd = floor(i.uv.zw / 8.0); ext = 0.004 * exp2(cd / 40.0);
      ed = max(ext * (1.0 - abs(i.uv.zw - cd * 8.0 - 4.0)), vec2f(0.0));
    }
    let body = i.bi.x == i.bi.z;
    var C = HU_C0;
    let held = body && (still || i.mat.z == 3u || i.mat.z == 4u);
    if (held) { C = huCarAt(i.bi.y, lp, ln, px); }
    let mac = huW(wq, HT_macro, 1.0);
    let up = saturate(ln.y);
    let stainC = huStainC(i.bi.y).rgb;
    let vert = 1.0 - smoothstep(0.5, 0.85, an.y);
    let St = huW(wq, HT_streak, 1.0);
    let fineS = huA(i.uv.xy + seed * 3.0, HT_metal, 2.0);
    var G = HU_G0;
    if (held && sub != 14u && sub != 15u) { G = huAge(i.bi.y, C, (fineS.x - 0.5) * 1.5 + (St.z - 0.5) * vert, px); }
    // painted sign grounds on the billboard car: anything that is not the ochre body
    let sgn = select(0.0, LK2.y * G.on * max(1.0 - smoothstep(0.0, 0.06, i.col.g - i.col.b), (1.0 - smoothstep(0.25, 0.35, i.col.g / max(i.col.r, 0.01))) * step(0.37, i.col.r)), sub == 0u || sub == 19u);
    var h = huSurf(sub, HuI(huTone(huSink(base, sgn), G, LK2.w), i.uv.xy, wq, lp, ln, seed, wear, i.lp.w, ed, ext, px, up, mac, C.expo, C.sky, stainC, G), H);
    // ---- what the car's life laid over the material
    let brk = (fineS.x - 0.5) * 0.8;
    let gk = h.g * LK.z * ${U('grime')} * huFarW() * (0.7 + 0.8 * H.a.z);
    // runoff from ledges and fittings, sharpened by finer rivulets; a few free-running streaks besides
    let run = saturate(C.grime * (0.8 + 1.0 * St.x + (St.z - 0.5)) + brk * C.grime);
    let free = St.x * vert * 0.5 * smoothstep(0.3, 0.8, mac.y) * wear * select(1.0, 0.3, !body);
    let low = (1.0 - smoothstep(0.5, 1.9, i.vp.y + (mac.y - 0.5) * 0.9)) * select(0.8, 0.25, C.w > 0.5);
    let grime = saturate((run * 1.1 + free + low * 0.6) * gk);
    var a = h.a;
    // grime darkens and dulls
    let gcol = mix(a * vec3f(0.36, 0.32, 0.28), vec3f(0.06, 0.05, 0.04), 0.4);
    a = mix(a, gcol, grime * 0.85);
    let sk = h.s * LK.w * ${U('stain')};
    let stain = saturate((C.stain * (0.8 + 0.8 * St.y) * 1.2 + brk * C.stain + St.y * vert * 0.12 * wear * select(0.0, 1.0, sub == 2u || sub == 17u)) * sk);
    let sc = stainC * (0.7 + 0.6 * fineS.x);
    a = mix(a, mix(a * sc * 4.0, sc, 0.6), stain * 0.85);
    // cinders and soot settle on what faces the sky and gather toward the eaves
    let top = smoothstep(2.2, 4.2, i.vp.y);
    let soot = saturate(((up * 0.3 + top * 0.35) * (0.4 + 1.2 * mac.y) * (0.6 + 0.4 * C.sky) + (St.z - 0.5) * 0.4 * vert) * (0.3 + H.a.y) * h.d * LK2.z * ${U('soot')} * huFarW());
    a = mix(a, vec3f(0.03, 0.028, 0.027), soot * 0.6);
    let svk = select(select(1.0, 0.9, sub == 5u || sub == 6u || sub == 24u), 0.6, sub == 4u || sub == 7u || sub == 18u);
    a = huSoil(a, G, stainC, svk);
    if (sub != 14u && sub != 15u) { a = huFilm(a, 0.7 + 0.6 * mac.x); h.r = min(h.r + ${U('matte')} * (1.0 - h.m * 0.5), 1.0); h.coat *= 1.0 - saturate(${U('matte')} * 3.0); }
    let cover = saturate(max(max(max(grime, stain), soot), max(max(G.soot, G.grime), G.rust) * svk));
    h.r = mix(h.r, 0.9, cover * 0.7); h.m *= 1.0 - cover * 0.8; h.coat *= 1.0 - cover;

    let c1 = cross(huDy, ng); let c2 = cross(ng, huDx);
    var T = c1 * huUx.x + c2 * huUy.x; var Bt = c1 * huUx.y + c2 * huUy.y;
    let tl = dot(T, T); let bl = dot(Bt, Bt);
    T = select(vec3f(0.0), T * inverseSqrt(max(tl, 1e-30)), tl > 1e-24); Bt = select(vec3f(0.0), Bt * inverseSqrt(max(bl, 1e-30)), bl > 1e-24);
    let bump = (T * h.b.x + Bt * h.b.y) * ${U('relief')};
    let n = normalize(ng + bump);
    s = surf(a, h.r, h.m, n); s.gn = ng; s.tang = T; s.aniso = h.an;
    let geoAO = mix(1.0, min(C.ao, i.col.a) * mix(1.0, max(C.ao, i.col.a), 0.5), ${U('ao')});
    huAo = geoAO;
    // relief carried under frontal sun and in shade
    let rel = clamp(dot(bump, normalize(rlSunDir() + vec3f(0.0, 0.6, 0.0))) * 0.9, -0.4, 0.3);
    s.ao = h.ao * geoAO * (1.0 + rel * 0.6);
    s.shade = h.sh * mix(1.0, geoAO, 0.6) * (1.0 + rel * 0.6);
    s.fuzz = h.fz; s.coat = h.coat; s.coatR = h.coatR;
    s.f0 = mix(vec3f(h.f0), a, h.m);
    if (h.m > 0.5) { huRimW = 1.0; }
    ${DEV ? `let dg = ${U('dbg')}; if (dg > 0.5) { huDbg = select(select(select(select(vec3f(geoAO), vec3f(C.grime, C.stain, C.w * 0.2), dg > 1.5), vec3f(C.expo, C.sky, 0.0), dg > 2.5), a, dg > 3.5), select(vec3f(1.0 - saturate(min(ed.x, ed.y) * 20.0), select(0.0, 0.3, ext.x > 0.0), 0.0), select(vec3f(G.fade, G.grime, G.soot), vec3f(G.rust, G.loss, G.tone * 0.5 + 0.5), dg > 6.5) * 0.3, dg > 5.5), dg > 4.5); }` : ''}
  }`;
export const late = (o) =>
  !on(o)
    ? ''
    : /* wgsl */ `
  if (huOn > 0.5) { s.trans = huTr; t.vis = max(t.vis, ${U('visMin')}); t.bent = normalize(mix(t.bent, rlXi(Rv, s.n), 0.4)); }`;
export const light = (o) =>
  !on(o)
    ? ''
    : /* wgsl */ `
  if (huOn > 0.5) {
    // sky fill that favours faces turned up and sunward, so that form holds in shade
    let kd = normalize(vec3f(rlSunDir().x, 0.9, rlSunDir().z));
    let key = 1.0 + ${U('key')} * (dot(s.n, kd) - 0.25);
    amb = amb * huFill(ng) * ${U('fill')} * (1.0 + ${U('farF')} * huFar) * max(key, 0.4) + E.bounce * (${U('bounce')} - 1.0) * t.vis * saturate(0.4 + 0.55 * dot(ng, E.bdir));
    if (huTr.g > 0.0 && gl <= -0.12 && E.sun > 0.0) { sv = rlSun(i.wp - ng * 0.08 + rlSunDir() * 0.15, -ng, E.sun); }
  }`;
export const post = (o) =>
  !on(o)
    ? ''
    : /* wgsl */ `
  if (huOn > 0.5) {
    let V = normalize(rlCam() - i.wp);
    c -= rlRim(i.wp, V, s.n, select(s.rough, s.coatR, s.coat > 0.5), occ * s.ao, Fld, E, 1.0) * (1.0 - huRimW) * 0.8;
    if (huSh.g > 0.0) { let Ea = mix(0.6, 0.11, sqrt(saturate(dot(s.n, V)))); c += huSh * (rlSunE() * sv * s.shade * huSheen(s.n, V, rlSunDir(), 0.6) + amb * s.ao * Ea * 0.8); }
    c = max(c, vec3f(0.0)) + huEm;
    ${DEV ? `if (${U('dbg')} > 0.5) { c = huDbg; }` : ''}
  }`;

/*                                                                                                         */
export const decalHelp = () =>
  !ready
    ? ''
    : common() +
      /* wgsl */ `
fn huDecal(i: VO, d: vec4f, H: Vh, lx: vec3f, ly: vec3f) -> GOut {
  huFar = huFarAt(i.wp);
  let lp = i.lp.xyz; let ln = normalize(i.ln); let an = abs(ln); let n = normalize(i.n);
  let px = max(length(lx), length(ly)) * 0.7 + 1e-4;
  let side = an.z >= an.x;
  let wq = select(vec2f(lp.z + 20.0, -lp.y), vec2f(lp.x + select(0.0, 40.0, ln.z < 0.0), -lp.y), side) + H.a.x * 13.0;
  huWx = select(vec2f(lx.z, -lx.y), vec2f(lx.x, -lx.y), side); huWy = select(vec2f(ly.z, -ly.y), vec2f(ly.x, -ly.y), side);
  let LK = huLook(i.bi.y); let LK2 = huLook2(i.bi.y);
  let C = huCarAt(i.bi.y, lp, ln, px); let mac = huW(wq, HT_macro, 1.0);
  let P = huW(wq.yx, HT_peel, 1.0); let St = huW(wq, HT_streak, 1.0);
  let wear = saturate(H.a.w * LK.y * ${U('wear')});
  let cov = (0.005 + 0.05 * wear) * smoothstep(0.4, 0.95, mac.z) * 1.5 + max(C.expo - 0.6, 0.0) * 0.15 * wear;
  var G = huAge(i.bi.y, C, (P.z - 0.5) + (St.z - 0.5) * 0.5, px);
  let ik = ${U('ink')} * huStainC(i.bi.y).w;
  let lost = step(1.0 - cov - G.loss * 0.6 * ik, P.x) * (1.0 - smoothstep(0.02, 0.06, px));
  if (d.r < 0.4 || lost > 0.5) { discard; }
  G.fade *= ik;
  let Rv = bn[i.bi.z];
  var t = rlTransfer(H, i.vp, rlXi(Rv, n)); t.vis = max(t.vis, ${U('visMin')});
  var c = huSat(huLin(i.col.rgb), LK2.x * huHue(i.bi.y).w * ${U('sat')} * (1.0 + ${U('farS')} * huFar)) * LK.x * ${U('gain')} * (1.0 + ${U('farG')} * huFar);
  c = mix(c, c * 0.25, d.g);
  let W = huW(wq.yx, HT_wood, 1.0);
  c *= (0.92 + (W.x - 0.5) * 0.7) * 0.85;
  // sign paint ages faster than the body colour: whites yellow, bright pigments sink
  c = mix(c, huSat(c, 0.65) * vec3f(0.82, 0.74, 0.62) + vec3f(0.014, 0.011, 0.008), saturate(G.age * ${U('wxA')} * (0.7 + 0.6 * mac.x)));
  c = huFade(huTone(huSink(c, LK2.y * G.on * 0.8), G, LK2.w), G.tint, G.fade);
  c = mix(c, vec3f(0.13, 0.11, 0.09), G.loss * 0.5 * ik * smoothstep(0.02, 0.06, px));
  let fade = saturate(wear * (0.15 + 0.8 * mac.x) + (P.z - 0.5) * 0.8);
  c = mix(c, huSat(c, 0.65) * 0.85 + 0.015, fade * 0.6);
  let grime = saturate((C.grime * (0.8 + 1.0 * St.x + (St.z - 0.5)) * 1.1 + St.x * 0.5 * smoothstep(0.3, 0.8, mac.y) * wear) * LK.z * ${U('grime')} * huFarW() * (0.7 + 0.8 * H.a.z));
  c = mix(c, mix(c * vec3f(0.36, 0.32, 0.28), vec3f(0.06, 0.05, 0.04), 0.4), grime * 0.85);
  let sc = huStainC(i.bi.y).rgb;
  c = mix(c, mix(c * sc * 4.0, sc, 0.6), saturate(C.stain * (0.8 + 0.8 * St.y) * 1.2 * LK.w * ${U('stain')}) * 0.85);
  let soot = saturate(((smoothstep(2.2, 4.2, i.vp.y) * 0.35 + saturate(ln.y) * 0.3) * (0.4 + 1.2 * mac.y) + (St.z - 0.5) * 0.4) * (0.3 + H.a.y) * LK2.z * ${U('soot')} * huFarW());
  c = mix(c, vec3f(0.03, 0.028, 0.027), soot * 0.6);
  c = huSoil(c, G, huStainC(i.bi.y).rgb, ${U('wxI')});
  // thinned paint lets the body show through, unevenly
  let IC = huInkC(i.bi.y);
  c = huFilm(mix(c, IC.rgb, saturate(${U('inkF')} * IC.w * (0.6 + 0.8 * mac.y + (P.z - 0.5) * 0.6))), 0.7 + 0.6 * mac.x);
  let kd = normalize(vec3f(rlSunDir().x, 0.9, rlSunDir().z));
  let ao = mix(1.0, C.ao, ${U('ao')});
  let amb = rlLightIn(field(i.wp), rlXd(Rv, t.bent), ambientAvg(i.wp), terrainSunVis(i.wp), t) * ${U('fill')} * max(1.0 + ${U('key')} * (dot(n, kd) - 0.25), 0.4) * ao * huFill(n) * (1.0 + ${U('farF')} * huFar);
  let sv = sunVis(i.wp + n * 0.04, n) * mix(1.0, ao, 0.6);
  let V = normalize(rlCam() - i.wp);
  let gold = i.mat.y == 1u;
  let f0 = select(vec3f(0.03), c * 1.2, gold);
  var o = select(c, c * 0.3, gold) * (amb + rlSunE() * sv * max(dot(n, rlSunDir()), 0.0));
  o += rlSpec(n, V, rlSunDir(), 0.6, f0) * rlSunE() * sv * 0.5 + envSpec(i.wp, reflect(-V, n), 0.6) * rlEnvBRDF(f0, 0.6, max(dot(n, V), 0.02)) * t.vis * 0.5;
  return makeOut(o, i.wp, i.pp);
}
`;
export const decalPre = () =>
  !ready
    ? ''
    : `let huLx = dpdx(i.lp.xyz); let huLy = dpdy(i.lp.xyz); if (i.mat.x == 40u || i.mat.x == 41u) { return huDecal(i, d, rlV(i.bi.y), huLx, huLy); }`;
