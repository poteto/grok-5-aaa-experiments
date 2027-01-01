//
//
import { readSections, decodeImage, texBinding } from '../../hero/kit.js';
import { warmTex, makeTex, fillTex } from '../../wear/body/tex.js';
import { CH, AW, AH, DW } from './map.js';
import { drawLetters, LW, LH } from './letters.js';
import { shadeSrc, SLOT } from './shade.js';
import { trim, oneEnv } from './trim.js';

//
export const TUNE = {
  on: 1,
  dbg: 0,
  steel: 0.28,
  steelF: 1.5,
  sSun: 0.12,
  sCap: 1.2,
  sCapF: 1.6,
  sR: 0.28,
  haze: 0.15,
  crown: 0.65,
  bow: 0.06,
  web: 0.9,
  head: 0.65,
  link: 0.65,
  grease: 1,
  oil: 1,
  scuff: 0.45,
  body: 0.09,
  env: 0.8,
  hor: 4,
  gnd: 0.08,
  skyE: 0.6,
  hz: 0.04,
  probe: 0.6,
  sat: 0.9,
  selfk: 0.6,
  brass: 0.45,
  brassF: 1.1,
  cu: 0.3,
  cuF: 0.8,
  band: 0.3,
  bandF: 1.1,
  mSun: 0.08,
  mCap: 1.6,
  graph: 0.8,
  gGloss: 1,
  door: 1.3,
  jack: 1,
  green: 0.35,
  amb: 1,
  sky: 0.5,
  bounce: 0.5,
  rim: 1,
  liftN: 0.1,
  liftF: 0.9,
  keep: 1.4,
  front: 1.2,
  far0: 0.009,
  far1: 0.015,
  glare: 0.12,
  tend: 1,
  tGloss: 1,
  tR: 0.2,
  tWave: 1.5,
  tSun: 0.25,
  gold: 0.9,
  goldM: 0.5,
  scale: 0.7,
  dust: 1,
  chip: 0.7,
  coal: 1,
  cGloss: 1.2,
  wood: 1,
  red: 1,
  lime: 0.8,
  iron: 1,
  soot: 1,
  ao: 1,
  bump: 1,
  dSun: 0.4,
  cover: 1.2,
  xh: 0.6,
  slide: 1.2,
  fixed: 0.6,
  tool: 0.9,
  vis: 1,
  tAmb: 1,
  edge: 0.8,
  pCap: 0.6,
  farAmb: 1,
  nearAmb: 0.6,
  sunF: 1,
  mBody: 0.06,
  keyK: 1,
  lock: 1,
  lockO: -0.06,
  sSunF: 0.1,
  gAlb: 0.008,
  oilK: 0.25,
  kTint: 1,
  kGloss: 1.2,
  kMark: 1,
  kSep: 1,
  tFar: 1,
  mSunF: 0.2,
  wFar: 0.4,
  grime: 1,
  film: 1,
  sF0: 0.85,
  dull: 0.6,
  rub: 1.8,
  lay: 0.5,
  dCap: 0.5,
  sAlb: 0.022,
  grimeC: 0.6,
  oSp: 0.3,
  oG: 0.25,
  gSun: 1,
  gFill: 1.3,
  cov: 0.15,
  flPol: 0.1,
  wCov: 0.4,
  gLift: 1.8,
  fPol: 0.3,
  nCap: 1.5,
  jNear: 0.3,
  cDull: 0.25,
  tSp: 0.7,
  tFmax: 0.09,
  farB: 1,
  farR: 0.7,
  cGrime: 0.8,
  cCol: 0.5,
  cOil: 0.5,
  sF0F: 0.8,
  dullF: 0.6,
  dCapF: 0.9,
  bowF: 0.2,
  flPolF: 0.05,
  edgeN: 0.6,
  edgeF: 0.3,
  coverN: 0.85,
  board: 2.2,
  wheel: 1,
  lip: 0.2,
  tyreF: 0.3,
  tyreL: 1,
  wAlb: 0.012,
  wWt: 1.4,
  wCoat: 0.6,
  wGain: 0.35,
  wDust: 0.6,
  wOil: 1,
  wChip: 0.7,
  wDustC: 0.5,
  wOilG: 0.8,
  wFill: 0.6,
  wBump: 0.6,
  wForm: 0.6,
  kNear: 1,
  tuck: 0.2,
  tuckF: 0.35,
  formS: 1,
  formB: 1.5,
  formN: 0.7,
  formF: 0.3,
  kFlat: 0.8,
  kForm: 0.8,
  oForm: 0.25,
  bend: 1,
  stV: 0.6,
  stO: 0.25,
  stW: 0.18,
  stL: 1.5,
  stN: 5,
  stF: 0.5,
  stA: 1,
  lamp: 1,
  wSun: 0.9,
  secLo: 0.45,
  secHi: 1.15,
  wKeep: 0.8,
  tyreK: 0.5,
  gOil: 1,
  satin: 1,
  sHaze: 0.2,
  sAlbN: 0.032,
  sGl: 0.7,
  layC: 1.6,
  fCov: 0.2,
  wSt: 0.15,
  wCovN: 0.4,
  wTone: 0.9,
  hCov: 0.25,
  hTone: 0.2,
  lCov: 0.25,
  lTone: 0.1,
  wDet: 1.3,
  ox: 1,
  oxG: 0.55,
  oxC: 0.55,
  rubN: 2.1,
  stLo: 0.35,
  scuffN: 1,
  stE: 0.6,
  formW: 0.1,
  mForm: 0.3,
  jWear: 0.4,
};
//
let DEV = false,
  NU = 0;
const KEYS = Object.keys(TUNE);
const U = (k) => {
  const i = KEYS.indexOf(k);
  if (i < 0) throw new Error('hq tune ' + k);
  return DEV && k !== 'on' ? `hqU[${i >> 2}].${'xyzw'[i & 3]}` : `(${TUNE[k].toFixed(4)})`;
};
let ready = false;

export async function load(ctx, dev) {
  ready = false;
  if (ctx.param && !+ctx.param('hqloco', 1)) return null;
  DEV = !!(ctx.param && +ctx.param('hqlive', 0));
  NU = DEV ? Math.ceil(KEYS.length / 4) : 0;
  warmTex(dev);
  const S = await readSections('train-haul-loco-surf.bin');
  if (!S) return null;
  const im = await Promise.all([0, 1, 2, 3, 4].map((i) => decodeImage(S(i, Uint8Array))));
  const a = makeTex(dev, AW, AH, 2),
    d = makeTex(dev, DW, DW, 3),
    l = makeTex(dev, LW, LH, 1);
  await Promise.all([fillTex(dev, a, im.slice(0, 2)), fillTex(dev, d, im.slice(2)), fillTex(dev, l, [drawLetters()])]);
  const D = new Float32Array((NU + SLOT.length * 2) * 4);
  SLOT.forEach((n, i) => {
    const { e, r } = CH[n],
      sx = r[2] / (e[2] - e[0]) / AW,
      sy = r[3] / (e[3] - e[1]) / AH;
    D.set(
      [
        sx,
        sy,
        r[0] / AW - e[0] * sx,
        r[1] / AH - e[1] * sy,
        (r[0] + 1) / AW,
        (r[1] + 1) / AH,
        (r[0] + r[2] - 1) / AW,
        (r[1] + r[3] - 1) / AH,
      ],
      (NU + i * 2) * 4,
    );
  });
  const ub = dev.createBuffer({ size: D.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  if (DEV) {
    globalThis.hqTune = (o) => {
      Object.assign(TUNE, o);
      D.set(KEYS.map((k) => TUNE[k]));
      dev.queue.writeBuffer(ub, 0, D);
    };
    globalThis.hqTune({});
  } else dev.queue.writeBuffer(ub, 0, D);
  ready = true;
  return {
    bindings: [
      texBinding(42, a),
      texBinding(43, d),
      texBinding(44, l),
      {
        layout: { binding: 45, visibility: 2, buffer: { type: 'uniform' } },
        entry: { binding: 45, resource: { buffer: ub } },
      },
    ],
    res: [a, d, l, ub],
  };
}

let shared = false;
export const src = () => (ready ? shadeSrc(U, NU, DEV, shared) : '');

/*                                                                             */
export function wrap(code, s, l, p) {
  if (!ready) return code;
  const A = '  if (tender) { hTender(',
    N = '  gm.n = normalize(rlXd(B, gm.n));',
    C = '  var c = hlShade(i.wp, ng);';
  shared = false;
  if (code.indexOf(A) < 0 || code.indexOf(N) < 0 || code.indexOf(C) < 0) {
    console.warn('train: hq patch missed');
    return code;
  }
  code = trim(code);
  const one = oneEnv(code);
  if (one) {
    code = one;
    shared = true;
  }
  const i0 = code.indexOf(A),
    i1 = code.indexOf(N),
    i2 = code.indexOf(C);
  const surf = code.slice(i0, i1);
  let mid = code.slice(i1, i2);
  if (l && mid.endsWith(l + '\n')) mid = mid.slice(0, mid.length - l.length - 1) + `  if (hqK == 0u) {\n${l}\n  }\n`;
  let tail = code.slice(i2 + C.length);
  let post = '';
  if (p && tail.startsWith('\n' + p)) {
    post = p;
    tail = tail.slice(p.length + 1);
  }
  //
  tail = tail.replace('if (tg == 52u && !tender) {', 'if (hqK == 0u && tg == 52u && !tender) {');
  //
  mid = mid.replace('  let F = field(i.wp);', () => '  hqSv = sv;\n  let F = field(i.wp);');
  mid = mid.replace(
    '  if (mid == 12u) {',
    () =>
      '  if (mid == 12u && !tender && (sub == 0u || sub == 2u)) { return hqLamp(i.vp, Rv, sub, H.b.y); }\n  if (mid == 12u) {',
  );
  return (
    code.slice(0, i0) +
    `  hqPick(i, mid, sub, tg, bi, tender, qn, px);\n  if (hqK != 0u) { hqSurf(i, mid, sub, tg, bi, tender, qn); }\n  else {\n${surf}  hqKeep(i, mid, sub, tg, bi, tender, qn);\n  }\n` +
    mid +
    `  var c: vec3f;\n  hqLight(i, Rv, vn, F, E, t.vis, tender);\n${shared ? '  hqProbe(i.wp);\n' : ''}  if (hqK != 0u) { c = hqShade(i.wp, ng); }\n  else { hqOpenKept(); c = hlShade(i.wp, ng);\n${post}\n  c = hqRimKept(c, ng); }\n` +
    tail
  );
}
