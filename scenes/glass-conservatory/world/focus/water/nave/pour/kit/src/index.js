import { makeGpu, f, v3, v2, FULL, HASH, ADD, toHalf, norm, mipChain, makeProfiler } from './gpu.js';
import { bakeNoise } from './noise.js';
import { loadShade, FALLBACK } from './shade.js';
import * as PR from './prep.js';
import { COMMON, COMMON_LAYOUT as CL } from './common.js';
import { rippleCode } from './ripple.js';
import { FAST } from './fast.js';
import { DROPS } from './drops.js';
import { splashSources, SPLASH } from './splash.js';
import { makeSurface } from './surface.js';
import { HYB, HYB_KEYS, hybridCode } from './hybrid.js';
import { makeHeavy, fallAxis, boilSources, HEAVY } from './heavy.js';
import { analyseFall, meanSplats } from './strands.js';
import { buildTracks, TRACKS, TK } from './tracks.js';
import { liqKey } from '../../../../../../../fast/bakes/liquid.js';

export const DEFAULTS = {
  ...HEAVY,
  ...HYB,
  hyb: 1,
  grains: 1,
  optics: 1,
  rawAer: 1,
  trust: 0.6,
  puff: 1.15,
  fleck: 0.15,
  hitY: 0,
  steady: 0.45,
  meanMix: 0.18,
  meanN: 6000,
  tauT: 2.1,
  detB: 0.75,
  tauMax: 5,
  fallL: 1.3,
  thin: 0.5,
  fill: 1.7,
  steep: 0.5,
  across: 0.007,
  along: 0.03,
  lanes: 0.35,
  milk: 0.3,
  rim: 0.5,
  coreK: 0.4,
  struct: 1.3,
  calm: 1,
  cloudW: 1.3,
  churnK: 1.4,
  x4: 1.0,
  splash: 1.65,
  splashA: 1.5,
  splashN: 10000,
  surge: 0.3,
  crisp: 1.0,
  raft: 0.85,
  floorK: 0.6,
  relief: 1,
  sprayV: 1.0,
  poolSteps: 8,
  foamL: 0.85,
  cloudL: 1.3,
  slide: 0.7,
  backW: 0.2,
  layer: 0.025,
  sres: 540,
  soft: 1,
  sheen: 1.0,
  shade: 0.6,
  drift: 0.8,
  core: 1,
  coreW: 0.8,
  fibre: 2.0,
  skyRefl: 0.8,
  mound: 1,
  aerGamma: 1.0,
  fallScatter: 1.0,
  cloud: 2.2,
  glass: 1.0,
  ownLight: 0.8,
  wsun: 0.65,
  wsky: 1.0,
  psurf: 1,
  poolRefl: 1.6,
  strays: 0.6,
  pthick: 1.0,
  dropKeep: 0.6,
  poolSky: 1.3,
  prad: 1.4,
  pstretch: 1.0,
  psmooth: 4,
  pnorm: 0.75,
  pdetail: 1.0,
  pcover: 1.0,
  paer: 0.8,
  aerGain: 1.0,
  sprayGain: 1.0,
  mistGain: 1.0,
  smooth: 0.7,
  bubbles: 1.0,
  disp: 0.5,
  clump: 1.0,
  white: 1.0,
  micro: 0.3,
  poolScatter: 1.0,
  absorb: 1.0,
  murk: 2.6,
  shadow: 1.0,
  foam: 1.0,
  churn: 0.25,
  spray: 0.3,
  glint: 2.0,
  dropSize: 1.5,
  dropAlpha: 1.2,
  dropLight: 1.0,
  kids: 1,
  shutter: 1 / 250,
  ripple: 1.25,
  chop: 0.6,
  boil: 1.0,
  autoCal: 1,
  stretch: 2.0,
  fringe: 0.25,
  threads: 0.3,
  reflGain: 1.4,
  form: 1.0,
  caustic: 0.2,
  reflRough: 0.4,
  froth: 0.2,
  bub: 0.25,
  frothClear: 0.0,
  grain: 1.0,
  frothN: 0,
  bubN: 6000,
  frothTracks: 4000,
  bubbleTracks: 3000,
  blur: 1 / 500,
  aerTop: 1.0,
  aerPool: 0.8,
  aerPoolLo: 0.75,
  iso: 0.45,
  period: 0.12,
  dscale: 4.0,
  scale: 1.0,
  ripN: 1024,
  debug: 0,
  edge: 0.1,
  band: 0.06,
  volHz: 0,
  ripHz: 0,
  keep: 1,
  hCell: 0.02,
  hCheap: 0,
  chSteps: 28,
  sPass: 4,
  blurN: 12,
  sharp: 0,
  cull: 0,
  ssr: 0,
  noiseDrop: 0,
  foamDrop: 0,
  dropLow: 0,
  dropGain: 1,
  splashGain: 1,
  volEvery: 1,
  halfVel: 0,
};

export const PRESETS = {
  high: {},
  medium: {
    scale: 0.75,
    sres: 420,
    thin: 0.35,
    poolSteps: 5,
    ripN: 512,
    bubN: 3000,
    meanN: 4000,
    splashN: 6000,
    splashA: 1.9,
    volHz: 20,
    keep: 0.7,
    hCheap: 1,
    hCell: 0.03,
    hMax: 120000,
    chSteps: 20,
    blurN: 8,
    sharp: 1,
    cull: 1,
    noiseDrop: 1,
    dropLow: 1,
    dropGain: 0.97,
    splashGain: 0.64,
    halfVel: 1,
  },
  low: {
    scale: 0.5,
    sres: 300,
    thin: 0.25,
    poolSteps: 3,
    ripN: 384,
    ripHz: 30,
    bubN: 0,
    meanN: 2500,
    splashN: 4000,
    splashA: 2.4,
    volHz: 10,
    keep: 0.35,
    hCheap: 1,
    hCell: 0.04,
    hMax: 60000,
    hRes: 0.75,
    chSteps: 14,
    sPass: 2,
    blurN: 6,
    sharp: 1,
    cull: 1,
    noiseDrop: 1,
    foamDrop: 1,
    dropLow: 1,
    dropGain: 0.94,
    splashGain: 0.51,
    volEvery: 4,
    halfVel: 1,
  },
};

const RESOLVE = (N, sharp, gain) =>
  HASH +
  /* wgsl */ `
@group(0) @binding(0) var cT: texture_2d<f32>;
@group(0) @binding(1) var dT: texture_2d<f32>;
@group(0) @binding(2) var clp: sampler;
@group(0) @binding(3) var<uniform> R: vec4f;
@group(0) @binding(4) var mT: texture_2d<f32>;
@group(0) @binding(5) var gT: texture_2d<f32>;
${sharp ? '@group(0) @binding(6) var sT: texture_2d<f32>;' : ''}
fn layer(c: vec3f, d: vec4f) -> vec3f { let a = 1.0 - exp(-d.a); return c * (1.0 - a) + d.rgb / max(d.a, 1e-4) * a; }
${sharp ? `fn at(uv: vec2f) -> vec3f { let c = textureSampleLevel(cT, clp, uv, 0.0); let s = textureSampleLevel(sT, clp, uv, 0.0).rgb * R.w; return layer(mix(s, c.rgb, saturate(c.a * 4.0)), textureSampleLevel(gT, clp, uv, 0.0)); }` : 'fn at(uv: vec2f) -> vec3f { return layer(textureSampleLevel(cT, clp, uv, 0.0).rgb, textureSampleLevel(gT, clp, uv, 0.0)); }'}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let uv = fc.xy / R.xy;
  var c = at(uv);
  let m = textureSampleLevel(mT, clp, uv, 0.0);
  var mv = m.xy * R.z;
  let len = length(mv * R.xy);
  if (len > 1.0) {
    mv *= min(1.0, 24.0 / len);
    let j = hash3(vec3u(vec2u(fc.xy), 1u)).x - 0.5; var acc = vec3f(0.0); var ws = 0.0;
    for (var i = 0; i < ${N}; i++) {
      let o = (f32(i) + 0.5 + j) / ${N}.0 - 0.5; let q = uv + mv * o;
      let w = 1.0 - abs(o);
      acc += at(q) * w; ws += w;
    }
    c = acc / ws;
  }
  return vec4f(layer(c, textureSampleLevel(dT, clp, uv, 0.0))${gain === 1 ? '' : ` * ${f(gain)}`}, 1.0);
}`;

export function sampleSolid(S, x, y, z) {
  if (!S) return 1;
  const [nx, ny, nz] = S.dims;
  const fx = Math.min(Math.max((x - S.origin[0]) / S.dx - 0.5, 0), nx - 1.001),
    fy = Math.min(Math.max((y - S.origin[1]) / S.dx - 0.5, 0), ny - 1.001),
    fz = Math.min(Math.max((z - S.origin[2]) / S.dx - 0.5, 0), nz - 1.001);
  const i = fx | 0,
    j = fy | 0,
    k = fz | 0,
    u = fx - i,
    v = fy - j,
    w = fz - k,
    o = i + nx * (j + ny * k),
    d = S.data,
    sz = nx * ny;
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(d[o], d[o + 1], u), l(d[o + nx], d[o + nx + 1], u), v),
    l(l(d[o + sz], d[o + sz + 1], u), l(d[o + sz + nx], d[o + sz + nx + 1], u), v),
    w,
  );
}

export function adaptLiquid(l) {
  if (l._adapted) return l;
  const codec = l.solid instanceof GPUTextureView || l.solidData || l.dropData || l.liquid instanceof GPUBuffer;
  if (!codec) return l;
  const sg = l.solidGrid || l.grid;
  const a = {
    _adapted: true,
    src: l,
    manifest: l.manifest,
    grid: l.grid,
    surface: l.surface,
    field: l.field,
    vel: l.vel,
    velScale: l.velScale ?? 1,
    surf: l.surf,
    drops: l.dropData || l.drops,
    solid: l.solidData ? { data: l.solidData, origin: sg.origin || sg.min, dx: sg.dx, dims: sg.dims } : null,
    parts: l.liquidMax
      ? {
          buffer: l.liquid,
          max: l.liquidMax,
          spacing: l.liquidSpacing || 0.006,
          scale: l.liquidScale || null,
          gain: 1 / (l.keep || 1),
        }
      : null,
    update(e, t, hold) {
      l.update(e, t, hold);
    },
    get count() {
      return l.liquidCount || 0;
    },
    seamless: l.seamless || null,
    get time() {
      return l.time;
    },
    halfVel: !!l.halfVel,
  };
  return a;
}

export async function createWater(
  device,
  { liquid, width, height, env, options = {}, shade, format = 'rgba16float', depthType = 'depth', gpu },
) {
  const O = { ...DEFAULTS, ...options };
  liquid = adaptLiquid(liquid);
  const g = gpu || makeGpu(device),
    T = GPUTextureUsage;
  if (depthType === 'float' || depthType === 'linear') {
    g.depthKind = 'f';
    g.depthDecl = 'var depthT: texture_2d<f32>;';
  } else if (depthType === 'msaa') g.depthKind = 'D';
  const gain = env.gain || 1;
  const m = liquid.manifest,
    G = liquid.grid || m.grid,
    SF = liquid.surface || m.surface || { origin: [G.origin[0], G.origin[2]], dx: G.dx, dims: [G.dims[0], G.dims[2]] };
  const [nx, ny, nz] = G.dims,
    dx = G.dx,
    size = G.dims.map((d) => d * dx);
  const CS = Math.max(1, Math.round(0.03 / dx)),
    cdims = G.dims.map((d) => Math.ceil(d / CS)),
    cdx = dx * CS;
  const poolY = env.poolY ?? 0,
    floorY = env.floorY ?? G.origin[1];
  const PN = 256,
    RN = O.ripN || 768,
    psize = O.poolSize || Math.max(size[0], size[2]) * 3.6;
  const pc = O.poolCenter || [G.origin[0] + size[0] * 0.7, G.origin[2] + size[2] / 2];
  const porg = [pc[0] - psize / 2, pc[1] - psize / 2];
  const sun = norm(env.sunDir);
  let mw = Math.max(8, Math.round(width * O.scale)),
    mh = Math.max(8, Math.round(height * O.scale));
  const sideOpen = [0, 0, 0, 0];
  for (let a = 0; a < 16; a++)
    for (let b = 0; b < 4; b++) {
      const u = (a + 0.5) / 16,
        y = poolY - 0.02 - b * 0.03,
        e = dx;
      const pts = [
        [G.origin[0] + e, G.origin[2] + u * size[2]],
        [G.origin[0] + size[0] - e, G.origin[2] + u * size[2]],
        [G.origin[0] + u * size[0], G.origin[2] + e],
        [G.origin[0] + u * size[0], G.origin[2] + size[2] - e],
      ];
      pts.forEach((q, i) => {
        if (sampleSolid(liquid.solid, q[0], y, q[1]) > 0) sideOpen[i] += 1 / 64;
      });
    }
  const so = sideOpen.map((v) => (v > 0.3 ? 0 : 100));
  const C = `
fn openDist(xz: vec2f) -> f32 { let a = xz - ${v2([G.origin[0], G.origin[2]])}; let b = ${v2([size[0], size[2]])} - a;
  let dx_ = min(a.x + ${f(so[0])}, b.x + ${f(so[1])}); let dz_ = min(a.y + ${f(so[2])}, b.y + ${f(so[3])});
  let r = 0.2; let q = max(vec2f(r - dx_, r - dz_), vec2f(0.0));
  return select(min(dx_, dz_), r - length(q), q.x > 0.0 && q.y > 0.0);
}

fn softDist(xz: vec2f) -> f32 {
  return openDist(xz) - 0.05 - 0.05 * sin(xz.x * 9.0 + 1.3 * sin(xz.y * 7.0)) * sin(xz.y * 11.0 + xz.x * 3.0);
}
const DIMS = vec3i(${nx}, ${ny}, ${nz}); const ORIG = ${v3(G.origin)}; const DX = ${f(dx)}; const GSIZE = ${v3(size)};
const CS = ${CS}; const CDIMS = vec3i(${cdims.join(',')}); const CDX = ${f(cdx)}; const CSIZE = ${v3(cdims.map((d) => d * cdx))};
const SORG = ${v2(SF.origin)}; const SDX = ${f(SF.dx)}; const SDIMS = vec2i(${SF.dims[0]}, ${SF.dims[1]});
const VSC = ${f(liquid.velScale ?? 1)}; const SPRAYMAX = ${f(m.sprayMax ?? 400)}; const MISTMAX = ${f(m.mistMax ?? 60)};
const POOLY = ${f(poolY)}; const FLOORY = ${f(floorY)}; const POOLBAND = ${f(O.band)}; const EDGE = ${f(O.edge)};
const PN = ${PN}; const RN = ${RN}; const PORG = ${v2(porg)}; const PSIZE = ${f(psize)};
const SUN = ${v3(sun)}; const SUNC = ${v3(env.sunColor)}; const SKYC = ${v3(env.skyColor)}; const POOLC = ${v3(env.poolColor || [0.01, 0.02, 0.018])};
const WIND = ${v3(m.wind || [0, 0, 0])};
const ISO = ${f(O.iso)}; const PERIOD = ${f(O.period)}; const DSCALE = ${f(O.dscale)}; const HAS_MIRROR = ${f(env.mirrorView ? 1 : 0)};
const KIDS = ${O.kids}u; const SHUTTER = ${f(O.shutter)};
const WSUN = ${f(O.wsun)}; const WSKY = ${f(O.wsky)}; const ENVB = ${v3(env.backdrop || [0.06, 0.06, 0.055])};
const GNDC = ${v3(env.ground || [0.075, 0.068, 0.058])};
${HASH}${shade || (O.optics ? loadShade() : FALLBACK)}`;
  const PC =
    C +
    `struct PU { t: vec4f, k: vec4f, c0: vec4f, c1: vec4f, c2: vec4f };\n@group(0) @binding(0) var<uniform> P: PU;\n`;
  const useP = !!(liquid.parts && O.psurf);
  if (!useP) throw new Error('pour: this data pack holds no liquid particles');
  const sharp = !!O.sharp && O.scale < 1;
  const drop = [O.noiseDrop ? 1 : 0, O.foamDrop ? 1 : 0];
  if (drop[0] || drop[1]) g.lodShift = drop;
  const dropLow = !!O.dropLow && O.scale < 1;
  const spray = (c) => (dropLow ? c.replace('i.pos.xy * F.res.zw', 'i.pos.xy * F.k3.zw') : c);
  const hp = (c) => (liquid.halfVel ? PR.halfPrep(c) : c);
  const zFmt = O.frothN || O.bubN ? 'rgba16float' : 'r16float';
  let pre = g.known ? await g.known : null;
  if (pre) {
    const mc = env.camera || (m.pour && m.pour.camera) || (m.cameras && m.cameras.main),
      vd = mc ? norm(mc.target.map((v, i) => v - mc.pos[i])) : norm([-0.8, -0.2, -0.5]);
    if (pre.key !== liqKey(O, m, liquid.src?.pack?.bytes, G, poolY, vd)) {
      pre = null;
      g.knownRefused?.();
    }
  }
  const [noise, cG, cC, cP, cCo, cD, cL, cA, cA2, pD, pRes] = await Promise.all([
    bakeNoise(g, drop),
    g.compute('gather', PC + hp(PR.GATHER), 'uvvvHH'),
    g.compute('column', PC + hp(PR.COLUMN), 'uvvvtWW'),
    g.compute('pool', PC + PR.POOL, 'utttsWWtt'),
    g.compute('coarse', PC + hp(PR.COARSE), 'uvvHH'),
    g.compute('dilate', PC + PR.DILATE, 'uvH'),
    g.compute('light', PC + PR.LIGHT, 'uvvsH'),
    pre ? null : g.compute('accum', PC + PR.ACCUM, 'uvvw'),
    pre ? null : g.compute('accum2', PC + PR.ACCUM2, 'uttw'),
    g.render('drops', C + COMMON + spray(DROPS), CL + 'rtt', [{ format: 'rgba16float', blend: ADD }]),
    g.render('resolve', FULL + RESOLVE(O.blurN, sharp, gain), sharp ? 'ttsuttt' : 'ttsutt', [format]),
  ]);
  const sd = new Float32Array(nx * ny * nz);
  for (let k = 0, o = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++, o++)
        sd[o] = sampleSolid(
          liquid.solid,
          G.origin[0] + (i + 0.5) * dx,
          G.origin[1] + (j + 0.5) * dx,
          G.origin[2] + (k + 0.5) * dx,
        );
  const sT = device.createTexture({
    size: G.dims,
    format: 'r16float',
    dimension: '3d',
    usage: T.TEXTURE_BINDING | T.COPY_DST,
  });
  device.queue.writeTexture({ texture: sT }, toHalf(sd), { bytesPerRow: nx * 2, rowsPerImage: ny }, G.dims);
  const H = 'rgba16float';
  const aT = g.stex3(G.dims, H),
    lent = liquid.src && liquid.src.borrow ? liquid.src.borrow() : null,
    bT = lent ? lent.tex : g.stex3(G.dims, H),
    colT = g.stex([nx, nz]),
    col2T = g.stex([nx, nz]);
  const coT = g.stex3(cdims, H),
    cv0 = g.stex3(cdims, H),
    cv1 = g.stex3(cdims, H),
    lT = g.stex3([cdims[0], cdims[1], cdims[2] * 2], H),
    UL = g.uni(80);
  if (liquid.src && liquid.src.lend) liquid.src.lend(aT);
  const pL = g.layers(g.stex([PN, PN, 2])),
    [p1, p2] = pL,
    rT = g.stex([RN, RN]);
  const meanT = device.createTexture({ size: [PN, PN], format: H, usage: T.TEXTURE_BINDING | T.COPY_DST });
  const flowT = device.createTexture({
    size: cdims,
    format: H,
    dimension: '3d',
    usage: T.TEXTURE_BINDING | T.COPY_DST,
  });
  const U = g.uni(80),
    U2 = g.uni(80);
  let cal = [0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1];
  let bubW = 1;
  const setU = (t) =>
    device.queue.writeBuffer(
      U,
      0,
      new Float32Array([
        t,
        1 / 60,
        liquid.hasSurf === false ? 0 : 1,
        O.bubbles * bubW,
        O.aerGain,
        O.sprayGain,
        O.mistGain,
        O.smooth,
        ...cal.slice(0, 11),
        O.mound,
      ]),
    );
  const bG = cG.bind([U, liquid.field, liquid.vel, sT, aT, bT]),
    bC = cC.bind([U, aT, bT, sT, liquid.surf, colT, col2T]);
  const mean2T = device.createTexture({ size: [PN, PN], format: H, usage: T.TEXTURE_BINDING | T.COPY_DST });
  const bP = cP.bind([U, colT, col2T, meanT, g.clp, p1, p2, liquid.surf, mean2T]),
    bCo = cCo.bind([U, aT, bT, coT, cv0]);
  const bD1 = cD.bind([U, cv0, cv1]),
    bD2 = cD.bind([U, cv1, cv0]),
    bL = cL.bind([UL, coT, sT, g.clp, lT]);
  const prep = (e) => {
    g.label = 'prep';
    const p = g.cpass(e);
    if (lent) lent.dirty();
    g.dispatch(p, cG, bG, nx / 4, ny / 4, nz / 4);
    g.dispatch(p, cC, bC, nx / 8, nz / 8);
    g.dispatch(p, cCo, bCo, cdims[0] / 4, cdims[1] / 4, cdims[2] / 4);
    g.dispatch(p, cD, bD1, cdims[0] / 4, cdims[1] / 4, cdims[2] / 4);
    g.dispatch(p, cD, bD2, cdims[0] / 4, cdims[1] / 4, cdims[2] / 4);
    p.end();
  };
  const nc = cdims[0] * cdims[1] * cdims[2];
  const dur = (m.frames - 1) / m.fps,
    NS = 12;
  const sample = async (NS) => {
    const acc = g.buf(nc * 32),
      acc2 = g.buf(nx * nz * 32);
    const bA = cA.bind([U, coT, cv0, acc]),
      bA2 = cA2.bind([U, colT, col2T, acc2]);
    for (let s = 0; s < NS; s++) {
      const t = (m.t0 || 0) + (dur * (s + 0.5)) / NS;
      setU(t);
      const e = device.createCommandEncoder();
      liquid.update(e, t);
      prep(e);
      g.dispatch(e, cA, bA, cdims[0] / 4, cdims[1] / 4, cdims[2] / 4);
      g.dispatch(e, cA2, bA2, nx / 8, nz / 8);
      device.queue.submit([e.finish()]);
    }
    const A = new Float32Array(await g.read(acc)),
      A2 = new Float32Array(await g.read(acc2));
    acc.destroy();
    acc2.destroy();
    return [A, A2];
  };
  if (pre) {
    cal = pre.cal.slice();
    cal.trust = pre.trust;
    cal.ratio = pre.ratio;
    bubW = 1 - 0.8 * cal.trust;
    const e = device.createCommandEncoder();
    liquid.update(e, (m.t0 || 0) + (dur * (NS - 0.5)) / NS);
    device.queue.submit([e.finish()]);
  } else if (O.autoCal) {
    cal[9] = 0;
    bubW = 0;
    const [A0, B0] = await sample(6);
    cal = calibrate(A0, B0, 6, { G, cdims, cdx, poolY, O });
    bubW = 1 - 0.8 * cal.trust;
  }
  const trust = cal.trust ?? Math.max(O.trust, 0);
  const [A, A2] = pre ? [] : await sample(NS);
  const stats = pre
    ? Object.assign(pre.stats, { cal })
    : analyse(A, A2, NS, {
        G,
        cdims,
        cdx,
        PN,
        porg,
        psize,
        O,
        cal,
        trust,
        solid: (x, z) => sampleSolid(liquid.solid, x, poolY - 0.02, z),
      });
  stats.cal = cal;
  stats.trust = trust;
  stats.ratio = cal.ratio;
  const mc = env.camera || (m.pour && m.pour.camera) || (m.cameras && m.cameras.main),
    vd = mc ? norm(mc.target.map((v, i) => v - mc.pos[i])) : norm([-0.8, -0.2, -0.5]);
  const lip = (m.flow && m.flow.lip) || [0, 1.2, 0];
  const fall = pre ? pre.fall : analyseFall(stats, G, poolY, { ...O, hitY: O.hitY || lip[1] + 0.02, viewDir: vd });
  stats.hitY = fall.hitY;
  stats.axes = fall.axes;
  const msp = pre
    ? pre.msp
    : meanSplats(stats, G, poolY, fall.hitY, useP ? liquid.parts.spacing : 0.005, useP ? O.meanN : 0, vd, O.steep);
  stats.M = msp.M;
  const tauGain = O.autoCal && msp.M > 0 && O.tauT > 0 ? Math.min(1.8, Math.max(0.08, O.tauT / (406 * msp.M))) : 1;
  stats.tauGain = tauGain;
  device.queue.writeTexture(
    { texture: flowT },
    toHalf(fall.flow),
    { bytesPerRow: cdims[0] * 8, rowsPerImage: cdims[1] },
    cdims,
  );
  device.queue.writeTexture({ texture: meanT }, toHalf(stats.mean), { bytesPerRow: PN * 8 }, [PN, PN]);
  device.queue.writeTexture({ texture: mean2T }, toHalf(stats.mean2), { bytesPerRow: PN * 8 }, [PN, PN]);
  const srcB = g.buf(new Float32Array(stats.sources.flat()));
  const fb = stats.box;
  const axis = pre ? pre.axis : fallAxis(stats, G, lip);
  if (axis.rows) stats.axis = axis.rows.filter((_, i) => i % 6 === 0).map((r) => r.map((v) => +v.toFixed(2)));
  const HC =
    COMMON +
    hybridCode(axis, lip, stats.center, liquid.seamless ? liquid.seamless.period : 0, [
      ...norm(m.flow && m.flow.direction ? m.flow.direction : [0.6, -0.8, 0]),
      mouthX(m, lip),
    ]);
  const [cR, pM] = await Promise.all([
    g.compute(
      'ripple',
      PC + rippleCode(stats.sources, liquid.seamless ? liquid.seamless.period : 0, stats.center),
      'urtvssWtv',
    ),
    g.render(
      'march',
      FULL +
        C +
        HC +
        `${frame(fall.axes[0], 1)}${frame(fall.axes[1], 2)}const VDIR = ${v3(vd)}; const ARCD = ${v3(norm(m.flow && m.flow.direction ? m.flow.direction : [0.6, -0.8, 0]))}; const LIPP = ${v3(lip)}; const HITY = ${f(fall.hitY)}; const FALLC = ${v3(fall.center)}; const CHLO = ${v3([stats.center[0] - 0.8, poolY - 0.01, stats.center[1] - 0.8])}; const CHHI = ${v3([stats.center[0] + 0.8, poolY + 0.32, stats.center[1] + 0.8])}; const LANDC = ${v2(stats.driftC)};\n` +
        `const CHSTEPS = ${O.chSteps | 0}; const SSR = ${f(O.ssr)};\n` +
        FAST,
      CL + 'tdttta--vtt',
      ['rgba16float', zFmt, 'rg16float'],
    ),
  ]);
  const bR = cR.bind([U2, srcB, p1, noise.vol, g.clp, g.rep3, rT, p2, noise.nrm]);
  let drops = liquid.drops,
    nD = 0,
    dbuf,
    dT0 = null,
    maxLife = 0;
  if (drops && !(drops instanceof GPUBuffer)) {
    nD = Math.floor(drops.length / 12);
    const idx = Array.from({ length: nD }, (_, i) => i).sort((a, b) => drops[a * 12] - drops[b * 12]);
    const s = new Float32Array(Math.max(nD, 1) * 12);
    dT0 = new Float32Array(nD);
    idx.forEach((i, k) => {
      s.set(drops.subarray ? drops.subarray(i * 12, i * 12 + 12) : drops.slice(i * 12, i * 12 + 12), k * 12);
      dT0[k] = s[k * 12];
      maxLife = Math.max(maxLife, s[k * 12 + 1]);
    });
    dbuf = g.buf(s);
  } else if (drops) {
    dbuf = drops;
    nD = liquid.dropCount || Math.floor(drops.size / 48);
  } else dbuf = g.buf(48);
  let dropNorm = 1;
  if (dT0 && nD && O.autoCal) {
    let alive = 0;
    for (let i = 0; i < nD; i++) alive += drops[i * 12 + 1];
    alive /= Math.max(dur, 0.1);
    dropNorm = Math.min(1, Math.sqrt(1500 / Math.max(alive, 1)));
  }
  const lower = (t) => {
    let a = 0,
      b = nD;
    while (a < b) {
      const c = (a + b) >> 1;
      if (dT0[c] < t) a = c + 1;
      else b = c;
    }
    return a;
  };
  const tracks = pre ? pre.tracks : buildTracks(stats, G, poolY, O);
  const pops = [];
  for (const [kind, tr, n, jit] of [
    [0, tracks.froth, O.frothN, 0.012],
    [1, tracks.bub, O.bubN, 0.02],
  ]) {
    if (!tr.count || !n) continue;
    const code = `const TK = ${TK}u; const KIND = ${kind}u; const LIFE = ${f(tr.life)}; const NTR = ${tr.count}u; const JIT = ${f(jit)};
`;
    pops.push({
      p: await g.render('tracks' + kind, C + COMMON + code + spray(TRACKS), CL + 'rt', [
        { format: 'rgba16float', blend: ADD },
      ]),
      buf: g.buf(tr.data),
      n,
    });
  }
  const spl = pre ? pre.splash : splashSources(stats, PN, porg, psize);
  if (spl.count && O.splashN)
    pops.push({
      p: await g.render(
        'splash',
        C +
          COMMON +
          `const NSRC = ${spl.count}u; const SLOOP = ${f(liquid.seamless ? liquid.seamless.period : 0)}; const SLAND = ${v2(stats.center)};\n` +
          spray(SPLASH),
        CL + 'rt',
        [{ format: 'rgba16float', blend: ADD }],
      ),
      buf: g.buf(spl.data),
      n: O.splashN,
      top: true,
    });
  const FU = g.uni(832),
    fu = new Float32Array(208);
  fu.set([0.05, 0, 1, 0, 1, 0, 0, 1 / gain], 184);
  let mC,
    mZ,
    dC,
    mV,
    gC,
    bRes,
    shared = false;
  const dummy = g.tex([1, 1]);
  let none = null;
  if (!O.hyb) {
    const t = g.stex([1, 1, 3]);
    device.queue.writeTexture({ texture: t }, toHalf(new Float32Array([0, 0, 0, -9])), { bytesPerRow: 8 }, [1, 1]);
    none = g.layers(t).all;
  }
  const base = [FU, g.clp, g.rep3, aT, cv0, lT, pL.all, null, noise.vol, null, env.envView, flowT];
  const RU = g.uni(16);
  const sh_ = Math.min(mh, O.sres),
    sw_ = Math.round((mw * sh_) / mh);
  const skin =
    useP && O.hyb
      ? await makeSurface(g, {
          C,
          COMMON: HC,
          parts: liquid.parts,
          base,
          mw: sw_,
          mh: sh_,
          G,
          hitY: fall.hitY,
          layer: O.layer,
          mean: msp,
          lip,
          land: stats.center,
          passes: O.sPass,
        })
      : null;
  const surf = useP
    ? await makeHeavy(g, {
        C,
        COMMON: HC,
        parts: liquid.parts,
        base,
        width: mw,
        height: mh,
        G,
        O,
        axis,
        lip,
        land: stats.center,
        boil: boilSources(stats, PN, porg, psize),
        loop: liquid.seamless ? liquid.seamless.period : 0,
      })
    : null;
  const gc = G.origin.map((o, i) => o + size[i] / 2);
  let cache = null,
    time = 0,
    prof = null,
    volT = -1e9,
    ripT = -1e9,
    lit = false,
    litCam = [0, 0, 0];
  const hland = [axis.data[0] + 0.06, axis.data[1]];
  const alloc = (w, h, first) => {
    g.free([mC, mZ, shared ? null : dC, mV, gC]);
    width = w;
    height = h;
    mw = Math.max(8, Math.round(w * O.scale));
    mh = Math.max(8, Math.round(h * O.scale));
    if (!first) {
      const s = Math.min(mh, O.sres);
      if (skin) skin.resize(Math.round((mw * s) / mh), s);
      surf.resize(mw, mh);
    }
    mC = g.tex([mw, mh]);
    mZ = g.tex([mw, mh], zFmt);
    mV = g.tex([mw, mh], 'rg16float');
    const ds = dropLow ? [mw, mh] : [w, h];
    shared = surf.A.width === ds[0] && surf.A.height === ds[1];
    dC = shared ? surf.A : g.tex(ds);
    gC = hasLower ? g.tex(ds) : g.tex([1, 1]);
    bRes = sharp ? null : pRes.bind([mC, dC, g.clp, RU, mV, gC]);
    for (const q of pops) q.b = q.p.bind([...base, q.buf, mZ]);
    cache = null;
  };
  const hasLower = pops.some((q) => !q.top);
  alloc(width, height, true);
  const scissor = (vp, box) => {
    let x0 = 1e9,
      y0 = 1e9,
      x1 = -1e9,
      y1 = -1e9;
    for (let i = 0; i < 8; i++) {
      const x = box[i & 1 ? 3 : 0],
        y = box[i & 2 ? 4 : 1],
        z = box[i & 4 ? 5 : 2];
      const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      if (cw < 0.05) return null;
      const cx = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / cw,
        cy = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / cw;
      x0 = Math.min(x0, cx);
      x1 = Math.max(x1, cx);
      y0 = Math.min(y0, cy);
      y1 = Math.max(y1, cy);
    }
    const a = Math.max(0, Math.floor((x0 * 0.5 + 0.5) * mw) - 4),
      b = Math.max(0, Math.floor((0.5 - y1 * 0.5) * mh) - 4);
    const c = Math.min(mw, Math.ceil((x1 * 0.5 + 0.5) * mw) + 4),
      d = Math.min(mh, Math.ceil((0.5 - y0 * 0.5) * mh) + 4);
    return [a, b, Math.max(0, c - a), Math.max(0, d - b)];
  };
  const api = {
    lip,
    land: [stats.center[0], poolY, stats.center[1]],
    churn: [hland[0], poolY, hland[1]],
    box: [
      Math.min(G.origin[0], hland[0] - 0.9),
      poolY - 0.05,
      Math.min(G.origin[2], hland[1] - 0.9),
      Math.max(G.origin[0] + size[0], hland[0] + 0.9),
      Math.min(G.origin[1] + size[1], lip[1] + 0.5),
      Math.max(G.origin[2] + size[2], hland[1] + 0.9),
    ],
    resize(w, h) {
      if (w !== width || h !== height) alloc(w, h, false);
    },
    dispose() {
      if (prof) prof.destroy();
    },
    options: O,
    stats,
    surf,
    passes: ['prep', 'pool', 'surface', 'light', 'ripple', 'march', 'grains', 'drops', 'resolve'],
    profile(on) {
      if (on && !prof) prof = makeProfiler(device);
      g.prof = on ? prof : null;
      return g.prof;
    },
    textures: { body: aT, light: lT, pool: p1, pool2: p2, flow: flowT, ripple: rT },
    poolRect: { origin: porg, size: psize },
    update(e, t, off = []) {
      time = t;
      setU(t);
      device.queue.writeBuffer(U2, 0, new Float32Array([t, stats.sources.length, 0, 0, O.ripple, O.chop, O.boil, 0]));
      const hold = O.volHz > 0 && t >= volT && t - volT < 1 / O.volHz - 1e-4;
      if (!hold) {
        volT = t;
        lit = false;
      }
      if (!off.includes('decode')) liquid.update(e, t, hold);
      if (!hold && !off.includes('prep')) prep(e);
      g.label = 'pool';
      if (!hold && !off.includes('pool')) g.dispatch(e, cP, bP, PN / 8, PN / 8);
      if (!(O.ripHz > 0 && t >= ripT && t - ripT < 1 / O.ripHz - 1e-4)) {
        ripT = t;
        g.label = 'ripple';
        if (!off.includes('ripple')) g.dispatch(e, cR, bR, RN / 8, RN / 8);
      }
    },
    render(e, { camera: cam, sceneView, depthView, targetView, mirrorVP, mirrorView, host, off = [] }) {
      const mir = mirrorView || env.mirrorView || dummy;
      if (!cache || cache.s !== sceneView || cache.z !== depthView || cache.r !== mir)
        cache = {
          s: sceneView,
          z: depthView,
          r: mir,
          o: sharp ? pRes.bind([mC, dC, g.clp, RU, mV, gC, sceneView]) : bRes,
          m: pM.bind([
            ...base,
            sceneView,
            depthView,
            mir,
            noise.foam,
            rT,
            skin ? skin.all : none,
            null,
            null,
            ...(useP ? [noise.streak, surf.A, surf.B] : []),
          ]),
          d: pD.bind([...base, dbuf, mZ, sceneView]),
        };
      let i0 = 0,
        i1 = nD;
      const dtime = liquid.seamless ? liquid.time : time;
      if (dT0) {
        i0 = lower(dtime - maxLife);
        i1 = lower(dtime + 1e-4);
      }
      fu.set(cam.vp, 0);
      fu.set(
        [
          ...cam.pos,
          time,
          ...cam.r,
          cam.tan,
          ...cam.u,
          cam.aspect,
          ...cam.f,
          cam.near,
          width,
          height,
          1 / width,
          1 / height,
        ],
        16,
      );
      fu.set((host && host.extra) || mirrorVP || cam.vp, 36);
      fu.set(
        [
          O.disp,
          O.clump,
          O.white,
          O.micro,
          O.poolScatter,
          O.absorb,
          O.murk,
          O.shadow,
          O.foam,
          O.churn,
          O.spray,
          O.glint,
          O.debug,
          liquid.count || 0,
          1 / mw,
          1 / mh,
          O.dropSize,
          O.dropAlpha * dropNorm * (dropLow ? O.dropGain : 1),
          O.dropLight,
          i0,
          O.froth,
          O.bub,
          O.frothClear,
          O.grain,
          O.stretch,
          O.fringe,
          O.threads,
          O.reflGain,
          O.form,
          O.caustic,
          O.reflRough,
          O.poolRefl,
          surf ? O.psurf : 0,
          O.prad,
          O.pstretch,
          Math.hypot(gc[0] - cam.pos[0], gc[1] - cam.pos[1], gc[2] - cam.pos[2]),
          O.pnorm,
          O.pdetail,
          O.pcover,
          O.paer,
          cal[0],
          cal[1],
          cal[2],
          cal[3] * O.aerGain,
          O.strays,
          O.pthick,
          O.dropKeep,
          O.poolSky,
          O.fallScatter * tauGain,
          O.cloud,
          O.glass,
          O.ownLight,
          O.core,
          O.coreW,
          O.fibre,
          O.skyRefl,
          O.soft,
          O.sheen,
          O.shade,
          O.drift,
          useP && O.meanN ? O.meanMix : 0,
          O.steady,
          O.detB,
          O.tauMax,
          trust,
          O.puff,
          O.fleck,
          dtime,
          O.thin,
          O.fill,
          O.steep,
          O.fallL,
          O.across,
          O.along,
          O.lanes,
          O.poolSteps,
          O.foamL,
          O.cloudL,
          O.slide,
          O.backW,
          O.milk,
          O.rim,
          O.coreK,
          O.struct,
          O.calm,
          O.cloudW,
          O.churnK,
          O.x4,
          O.splash,
          O.splashA * (dropLow ? O.splashGain : 1),
          O.surge,
          O.crisp,
          O.raft,
          O.floorK,
          O.relief,
          O.sprayV,
          ...HYB_KEYS.map((k) => O[k]),
        ],
        52,
      );
      fu[184] = cam.near;
      fu[185] = 0;
      fu[186] = 1;
      fu[187] = 0;
      if (host) {
        fu.set(host.u, 184);
        fu[190] = host.u[6];
        fu[191] = 1 / gain;
      }
      fu[207] = sharp ? 1 : 0;
      device.queue.writeBuffer(FU, 0, fu);
      device.queue.writeBuffer(RU, 0, new Float32Array([width, height, O.blur, 1 / gain]));
      device.queue.writeBuffer(UL, 0, new Float32Array([time, 0, 0, 0, ...cam.pos, O.shadow]));
      g.label = 'light';
      if (O.volHz > 0 && Math.hypot(cam.pos[0] - litCam[0], cam.pos[1] - litCam[1], cam.pos[2] - litCam[2]) > 0.3)
        lit = false;
      if (!off.includes('light') && !(O.volHz > 0 && lit)) {
        g.dispatch(e, cL, bL, cdims[0] / 4, cdims[1] / 4, cdims[2] / 4);
        lit = true;
        litCam = [...cam.pos];
      }
      g.label = 'surface';
      if (!off.includes('surface')) {
        if (skin && !off.includes('core'))
          skin.render(e, {
            count: O.hyb > 0 && !O.hDebug ? liquid.count : 0,
            off: !(O.hyb > 0) || O.hDebug,
            depthView,
            cam,
            smooth: O.psmooth,
            zref: fu[52 + 35],
          });
        if (!off.includes('fringe') && surf && (O.grains > 0 || !O.hCheap))
          surf.render(e, { count: O.grains > 0 ? liquid.count : 0, depthView, zref: fu[52 + 35] });
      }
      let p;
      if (shared && O.hCheap && !(O.grains > 0)) g.pass(e, [dC]).end();
      g.label = 'march';
      if (!off.includes('march')) {
        p = g.pass(e, [mC, mZ, mV]);
        p.setPipeline(pM.p);
        p.setBindGroup(0, cache.m);
        const sc = O.cull && sharp && host && host.cull ? scissor(cam.vp, host.cull) : null;
        if (sc) {
          if (sc[2] > 0 && sc[3] > 0) {
            p.setScissorRect(...sc);
            p.draw(3);
          }
        } else p.draw(3);
        p.end();
      }
      g.label = 'grains';
      if (!off.includes('grains') && hasLower) {
        p = g.pass(e, [gC]);
        for (const q of pops) {
          if (q.top) continue;
          p.setPipeline(q.p.p);
          p.setBindGroup(0, q.b);
          p.draw(6, q.n);
        }
        p.end();
      }
      g.label = 'drops';
      if (!off.includes('drops')) {
        p = g.pass(e, [dC]);
        if (i1 > i0) {
          p.setPipeline(pD.p);
          p.setBindGroup(0, cache.d);
          p.draw(6, (i1 - i0) * O.kids);
        }
        for (const q of pops)
          if (q.top && O.splash > 0) {
            p.setPipeline(q.p.p);
            p.setBindGroup(0, q.b);
            p.draw(6, q.n);
          }
        p.end();
      }
      g.label = 'resolve';
      if (!off.includes('resolve')) {
        p = g.pass(e, [targetView]);
        p.setPipeline(pRes.p);
        p.setBindGroup(0, cache.o);
        p.draw(3);
        p.end();
      }
    },
  };
  if (g.save)
    await g.save.acall('init', {
      api,
      g,
      device,
      O,
      liquid,
      stats,
      G,
      cdims,
      cdx,
      PN,
      RN,
      porg,
      psize,
      hland,
      lip,
      poolY,
      skin,
      surf,
      pops,
      fu,
      FU,
      C,
      PC,
      HC,
      base,
      noise,
      tex: { aT, bT, colT, col2T, coT, cv0, cv1, lT, p1, p2, rT, sT },
      U,
      U2,
      UL,
      setU,
      prep,
      get size() {
        return [width, height, mw, mh];
      },
    });
  return api;
}

function mouthX(m, lip) {
  if (m.pour && m.pour.mouth !== undefined) return m.pour.mouth;
  const c = m.scene && m.scene.cfg;
  if (c && c.walled) return c.wallX + 0.1;
  if (!c || !c.steep) return lip[0] - 0.3;
  const a = (c.ang * Math.PI) / 180;
  return -c.open * Math.cos(a) + c.roof * Math.sin(a);
}

function frame(a, i) {
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const b = norm(cr(a, Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])),
    c = cr(a, b);
  return `const AX${i} = ${v3(a)}; const BX${i} = ${v3(b)}; const CX${i} = ${v3(c)};\n`;
}

function analyse(A, A2, NS, { G, cdims, cdx, PN, porg, psize, O, cal, trust, solid }) {
  const nc = cdims[0] * cdims[1] * cdims[2],
    flow = new Float32Array(nc * 4);
  let aerSum = 0,
    aerW = 0,
    sigMax = 0;
  for (let i = 0; i < nc; i++) {
    const w = A[i * 8 + 3];
    if (w > 1e-4) for (let c = 0; c < 3; c++) flow[i * 4 + c] = A[i * 8 + c] / w;
    flow[i * 4 + 3] = A[i * 8 + 4] / NS;
    aerSum += A[i * 8 + 5];
    aerW += A[i * 8 + 4];
    sigMax = Math.max(sigMax, A[i * 8 + 6] / NS);
  }
  const [nx, , nz] = G.dims,
    dx = G.dx;
  const imp = new Float32Array(nx * nz);
  let tot = 0,
    cx = 0,
    cz = 0;
  for (let i = 0; i < nx * nz; i++) {
    imp[i] = A2[i * 8 + 3] / NS + (A2[i * 8 + 2] / NS) * 0.3;
  }
  const R = Math.max(2, Math.round(0.1 / dx)),
    sm = new Float32Array(nx * nz);
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      let s = 0;
      for (let b = -R; b <= R; b += 1)
        for (let a = -R; a <= R; a += 1) {
          const x = i + a,
            z = k + b;
          if (x >= 0 && z >= 0 && x < nx && z < nz) s += imp[x + z * nx];
        }
      sm[i + k * nx] = s;
    }
  for (let i = 0; i < nx * nz; i++) {
    tot += imp[i];
    cx += imp[i] * (G.origin[0] + ((i % nx) + 0.5) * dx);
    cz += imp[i] * (G.origin[2] + (((i / nx) | 0) + 0.5) * dx);
  }
  const center = tot > 0 ? [cx / tot, cz / tot] : [G.origin[0] + (nx * dx) / 2, G.origin[2] + (nz * dx) / 2];
  const sources = [];
  let peak = 0;
  const work = sm.slice();
  for (let s = 0; s < 3; s++) {
    let bi = 0;
    for (let i = 1; i < work.length; i++) if (work[i] > work[bi]) bi = i;
    if (s === 0) peak = work[bi];
    if (work[bi] <= peak * 0.2 || peak <= 0) break;
    const i = bi % nx,
      k = (bi / nx) | 0,
      st = Math.sqrt(work[bi] / peak);
    sources.push([G.origin[0] + (i + 0.5) * dx, G.origin[2] + (k + 0.5) * dx, st * 0.7, 0.05 + 0.04 * st]);
    const R2 = 3 * R;
    for (let b = -R2; b <= R2; b++)
      for (let a = -R2; a <= R2; a++) {
        const x = i + a,
          z = k + b;
        if (x >= 0 && z >= 0 && x < nx && z < nz) work[x + z * nx] *= Math.min(1, Math.hypot(a, b) / R2);
      }
  }
  if (!sources.length) sources.push([center[0], center[1], 0.3, 0.05]);
  const cell = psize / PN,
    NN = PN * PN;
  const impG = cal[10] || 1;
  const gridAt = (x, z, c) => {
    const fx = (x - G.origin[0]) / dx - 0.5,
      fz = (z - G.origin[2]) / dx - 0.5;
    if (fx < 0 || fz < 0 || fx >= nx - 1 || fz >= nz - 1) return 0;
    const i = fx | 0,
      k = fz | 0,
      u = fx - i,
      v = fz - k,
      o = (i + k * nx) * 8 + c,
      s = nx * 8;
    return ((A2[o] * (1 - u) + A2[o + 8] * u) * (1 - v) + (A2[o + s] * (1 - u) + A2[o + s + 8] * u) * v) / NS;
  };
  let I0 = new Float32Array(NN),
    D0 = new Float32Array(NN),
    F0 = new Float32Array(NN);
  const open = new Float32Array(NN);
  for (let j = 0; j < PN; j++)
    for (let i = 0; i < PN; i++) {
      const x = porg[0] + (i + 0.5) * cell,
        z = porg[1] + (j + 0.5) * cell,
        q = i + j * PN;
      I0[q] = Math.min(2, gridAt(x, z, 3) * impG);
      D0[q] = gridAt(x, z, 7) + gridAt(x, z, 2) * 0.03;
      F0[q] = gridAt(x, z, 6);
      open[q] = Math.min(1, Math.max(0, solid(x, z) / 0.03));
    }
  const blur2 = (src, r) => {
    const R = Math.max(1, Math.round(r / cell));
    let a = src.slice(),
      b = new Float32Array(NN);
    for (let it = 0; it < 3; it++)
      for (const [st, ln] of [
        [1, PN],
        [PN, 1],
      ]) {
        for (let l = 0; l < PN; l++) {
          let s = 0;
          const at = (i) => a[l * ln + Math.min(PN - 1, Math.max(0, i)) * st];
          for (let i = -R; i <= R; i++) s += at(i);
          for (let i = 0; i < PN; i++) {
            b[l * ln + i * st] = s / (2 * R + 1);
            s += at(i + R + 1) - at(i - R);
          }
        }
        [a, b] = [b, a];
      }
    return a;
  };
  const normz = (a, p = 0.97) => {
    const v = Array.from(a)
      .filter((x) => x > 1e-5)
      .sort((x, y) => x - y);
    const m = v[Math.floor(v.length * p)] || 1;
    return a.map((x) => Math.min(1.3, x / m));
  };
  const Ib = normz(blur2(I0, 0.05)),
    Db = normz(blur2(D0, 0.06)),
    Fb = normz(blur2(F0, 0.06));
  const wD = 0.25 + 0.35 * trust;
  const core0 = Ib.map((x, q) => (1 - wD) * x + wD * Db[q]);
  const coreN = normz(core0, 0.985);
  const wide = normz(blur2(coreN, 0.1), 0.99),
    wider = normz(blur2(coreN, 0.22), 0.99),
    widest = normz(blur2(coreN, 0.3), 0.995);
  const mean = new Float32Array(NN * 4),
    mean2 = new Float32Array(NN * 4);
  const FL = new Float32Array(NN * 2);
  for (let j = 0; j < PN; j++)
    for (let i = 0; i < PN; i++) {
      const x = porg[0] + (i + 0.5) * cell,
        z = porg[1] + (j + 0.5) * cell,
        q = i + j * PN;
      let fx = 0,
        fz = 0;
      for (const s of sources) {
        const ddx = x - s[0],
          ddz = z - s[1],
          r = Math.hypot(ddx, ddz) + 1e-3;
        const sp = (s[2] * 0.3) / (1 + r * 2.5),
          an = Math.atan2(ddz, ddx),
          sw = 0.5 * Math.sin(an * 3 + 1.0 + r * 2.0);
        fx += ((ddx - ddz * sw) / r) * sp;
        fz += ((ddz + ddx * sw) / r) * sp;
      }
      fx += 0.03;
      FL[q * 2] = fx + gridAt(x, z, 4) * 0.3;
      FL[q * 2 + 1] = fz + gridAt(x, z, 5) * 0.3;
    }
  const FLx = blur2(
      FL.filter((_, i) => i % 2 === 0),
      0.1,
    ),
    FLz = blur2(
      FL.filter((_, i) => i % 2 === 1),
      0.1,
    );
  let drift = coreN.map((x) => Math.min(1, x));
  const bil = (a, x, y) => {
    x = Math.min(PN - 1.001, Math.max(0, x));
    y = Math.min(PN - 1.001, Math.max(0, y));
    const i = x | 0,
      j = y | 0,
      u = x - i,
      v = y - j,
      q = i + j * PN;
    return (a[q] * (1 - u) + a[q + 1] * u) * (1 - v) + (a[q + PN] * (1 - u) + a[q + PN + 1] * u) * v;
  };
  for (let it = 0; it < 70; it++) {
    const nd = new Float32Array(NN);
    for (let j = 0; j < PN; j++)
      for (let i = 0; i < PN; i++) {
        const q = i + j * PN;
        const sp = Math.hypot(FLx[q], FLz[q]) + 1e-4,
          k = (Math.min(1.5, 0.02 / cell) * Math.min(1, sp / 0.05)) / sp;
        nd[q] = Math.max(Math.min(1, coreN[q]), bil(drift, i - FLx[q] * k, j - FLz[q] * k) * 0.965);
      }
    drift = nd;
  }
  drift = blur2(drift, 0.06);
  const ss = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const box = [1e9, 1e9, -1e9, -1e9];
  for (let j = 0; j < PN; j++)
    for (let i = 0; i < PN; i++) {
      const x = porg[0] + (i + 0.5) * cell,
        z = porg[1] + (j + 0.5) * cell,
        q = i + j * PN;
      let ag = 0;
      for (const s of sources) ag += s[2] * Math.exp(-Math.hypot(x - s[0], z - s[1]) / 1.2);
      const core = ss(0.25, 0.9, Math.max(coreN[q], wide[q] * 0.85)) * open[q];
      if (core > 0.03) {
        box[0] = Math.min(box[0], x - cell);
        box[1] = Math.min(box[1], z - cell);
        box[2] = Math.max(box[2], x + cell);
        box[3] = Math.max(box[3], z + cell);
      }
      const cloud =
        Math.min(1, Math.max(coreN[q], wide[q] * 1.1, wider[q] * 0.85, widest[q] * 0.6, Db[q] * 0.5 * trust)) * open[q];
      const an = Math.atan2(z - center[1], x - center[0]),
        rr = Math.hypot(x - center[0], z - center[1]);
      const lobe =
        0.75 + 0.3 * Math.sin(an * 2 + 0.7) + 0.2 * Math.sin(an * 5 + 2.1) + 0.12 * Math.sin(an * 9 + rr * 3);
      const far = Math.exp(-rr / (0.7 * lobe)) * 0.95;
      const reach =
        Math.min(
          1,
          Math.max(
            core,
            drift[q] * 0.9,
            wide[q] * 0.85,
            wider[q] * 0.5,
            far * 0.8,
            Fb[q] * 0.35 * ss(0.1, 0.6, wider[q]),
          ),
        ) * open[q];
      mean.set([Math.min(1, ag * 0.9), core, FLx[q], FLz[q]], q * 4);
      mean2.set([cloud, reach, F0[q], 0], q * 4);
    }
  if (box[0] > box[2]) box.splice(0, 4, 0, 0, 0.01, 0.01);
  let mx = 0,
    mz = 0,
    mw_ = 0;
  for (let q = 0; q < NN; q++) {
    const w = mean2[q * 4 + 1];
    mx += FLx[q] * w;
    mz += FLz[q] * w;
    mw_ += w * Math.hypot(FLx[q], FLz[q]);
  }
  const driftC = mw_ > 1e-6 ? [center[0] - (mx / mw_) * 0.12, center[1] - (mz / mw_) * 0.12] : center;
  return {
    flow,
    mean,
    mean2,
    box,
    sources,
    center,
    driftC,
    cdims,
    cdx,
    aerMean: aerSum / Math.max(aerW, 1e-6),
    sigMax,
    raw: A,
    NS,
  };
}

function calibrate(A, B, NS, { G, cdims, cdx, poolY, O }) {
  const up = [],
    dn = [];
  const [cx, cy, cz] = cdims;
  let top = 0,
    bot = 0;
  const fills = [];
  const half = (poolY - G.origin[1]) / 2;
  for (let k = 0; k < cz; k++)
    for (let j = 0; j < cy; j++)
      for (let i = 0; i < cx; i++) {
        const o = (i + cx * (j + cy * k)) * 8,
          w = A[o + 4] / NS;
        if (w < 0.15) continue;
        const y = G.origin[1] + (j + 0.5) * cdx,
          a = A[o + 5] / A[o + 4];
        (y > poolY + 0.04 ? up : dn).push(a);
        if (w > 0.5 && y < poolY - 0.03) fills.push(w);
        if (y < poolY) {
          if (y > poolY - half * 0.7) top += A[o + 5];
          else if (y < G.origin[1] + half * 0.7) bot += A[o + 5];
        }
      }
  const trust = O.trust >= 0 ? O.trust : Math.min(1, Math.max(0, (top / Math.max(top + bot, 1e-6) - 0.5) / 0.15));
  const q = (arr, p) => {
    if (!arr.length) return 0;
    arr.sort((a, b) => a - b);
    return arr[Math.min(arr.length - 1, Math.floor(arr.length * p))];
  };
  const curve = (arr, lo, hi, target, maxGain) => {
    const b = q(arr, hi),
      a = Math.min(q(arr, lo), b * 0.5);
    if (b < 0.01) return [0, 1, 1, 1];
    const top = Math.max(b, a + target / maxGain);
    return [a, top, 1.0, target];
  };
  const fo = [];
  for (let i = 0; i < B.length / 8; i++) if (B[i * 8 + 1] > 0) fo.push(B[i * 8 + 6] / NS);
  const f95 = q(fo, 0.97);
  const im = [];
  for (let i = 0; i < B.length / 8; i++) if (B[i * 8 + 3] > 1e-4) im.push(B[i * 8 + 3] / NS);
  const impG = im.length ? Math.min(20, 0.6 / Math.max(q(im, 0.95), 1e-3)) : 1;
  const cu = O.rawAer ? [0, 1, O.aerGamma, O.aerTop] : curve(up, 0.15, 0.97, O.aerTop, 3);
  cu[2] = O.aerGamma;
  const r = [
    ...cu,
    ...(O.rawAer ? [0, 1, 1, 1] : curve(dn, O.aerPoolLo, 0.99, O.aerPool, 3)),
    f95 > 0.02 ? Math.min(3, Math.max(0.5, 0.9 / f95)) : 1,
    1 / Math.min(1, Math.max(0.6, q(fills, 0.6) || 1)),
    impG,
    1,
  ];
  r.trust = trust;
  r.ratio = top / Math.max(top + bot, 1e-6);
  return r;
}
