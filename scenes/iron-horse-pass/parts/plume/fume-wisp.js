//
//
//
//
import { fwCommon, fwSim, fwDraw, fwComp } from './fume-wisp-wgsl.js';
import { WISP, WISP_G, wispFill, wispParcelW } from './wisp-look.js';

export const FWISP = {
  fWisp: 1,
  //
  fwN0: 0.9,
  fwN1: 1.6,
  fwN2: 3.8,
  fwN3: 5.0,
  //
  fwM0: -0.3,
  fwM1: 0.6,
  fwM2: 1.05,
  fwM3: 1.35,
  fwP0: 0.15,
  fwP1: 0.5,
  fwP2: 0.95,
  fwP3: 1.7,
  fwExt: 0, //
  //
  fwLenN: 190,
  fwLenM: 130,
  fwLenF: 65,
  fwGapN: 0.75,
  fwGapM: 0.8,
  fwGapF: 0.9,
  fwPeelN: 1.0,
  fwPeelM: 1.1,
  fwPeelF: 0.7,
  fwTrailN: 1.0,
  fwTrailM: 1.0,
  fwTrailF: 1.0,
  fwDens: 1.8,
  fwCap: 0.78,
  fwBody: 1.15,
  fwShell: 0.95,
  fwReach: 0.4,
  fwSpread: 0.2,
  fwRise: 0.3,
  fwLean: 1.0,
  fwTilt: 0.45,
  fwTurb: 0.2,
  fwFit: 1.0,
  fwLowN: 0.5,
  fwLowM: 0.15,
  fwLowF: 0.25, //
  fwBias: 0.68,
  fwForm: 0.3,
  fwShadow: 0.12,
  fwGlow: 0.1,
  fwGain: 1.05,
  fwLoc: 0.4,
  fwRelief: 0.9,
  fwCoreK: 0.15,
  fwMass: 0.3,
  fwMassR: 0.3,
  fwOpen: 1.0,
  fwOpenF: 0.2,
  fwKeep: 1.0,
  fwKeepW: 0.6,
  fwTear: 0.8,
  fwSoft: 0.15,
  fwGauze: 0.05,
  fwAir: 0.8,
  fwLateE: 1.45,
  fwIsle: 0.15,
  fwSelf: 1.3,
  fwPass: 0.5,
  fwClump: 0.25,
  fwVar: 0.45,
  fwShade: 0.25,
  fwGrad: 0.9,
  fwNeck: 0.8,
  fwClean: 0.9,
  fwOpenN: 0.45,
  fwOpenM: 0.35,
  fwDensM: 1.0,
  fwDensN: 0.8,
  fwDensF: 0.9,
  fwStrF: 1.3,
  fwFeath: 0.9,
  fwFeathR: 0.4,
  fwFront: 0.1,
  fwLiftC: 0.0,
  fwEro: 0.6,
  fwEcho: 0.1,
  fwDbg: 0,
};
const G = [
  'shell',
  'reach',
  'spread',
  'rise',
  'lean',
  'tilt',
  'turb',
  'fit',
  'low',
  'bias',
  'form',
  'shadow',
  'glow',
  'gain',
  'loc',
  'dens',
  'relief',
  'coreK',
  'mass',
  'massR',
  'open',
  'keep',
  'keepW',
  'tear',
  'soft',
  'gauze',
  'feath',
  'feathR',
  'front',
  'liftC',
  'ero',
  'wx',
  'wz',
  'ptile',
  'cap',
  'dbg',
  'kx',
  'ky',
  'near',
  'gap',
  'echo',
  'air',
  'str',
  'far',
  'isle',
  'self',
  'pass',
  'lx',
  'ly',
  'vary',
  'shade',
  'grad',
  'neck',
  'clean',
  ...WISP_G,
];
const GI = Object.fromEntries(G.map((k, i) => [k, 20 + i]));
const MAXA = 160,
  AS = 24,
  GAP = 0.6,
  PER = 6,
  AT = 1024;

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;
function rng(seed) {
  let s = seed >>> 0 || 7;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const OFF = { update() {}, rect: (r) => r, draw() {} };

export async function createFumeWisp(E) {
  const { ctx, P, S, FV, heads, at, lower, U, O_S, O_F, O_R, NS, vD, vL, turb, LC, bC, fogA } = E;
  for (const k in FWISP) P[k] = ctx.param('pl_' + k, FWISP[k]);
  if (!(P.fWisp > 0)) return OFF;
  const d = ctx.device,
    sl = S.slugs,
    N = sl.length;
  //
  const R = rng((P.take || 1) * 389 + 3);
  const mains = heads.filter((h) => h.gen && !h.sub);
  const anchors = [];
  for (let t = sl[0].t + 0.05, n = 0, hi = 0, i = 0; n < N - 2; i++) {
    while (n < N - 2 && sl[n + 1].t <= t) n++;
    while (hi < mains.length - 1 && Math.abs(mains[hi + 1].t - t) < Math.abs(mains[hi].t - t)) hi++;
    const s = sl[n],
      f = clamp((t - s.t) / Math.max(1e-3, sl[n + 1].t - s.t));
    anchors.push({ t, n, f, i, h: mains[hi], j: R(), k: R() });
    t += (GAP * mix(0.7, 1.3, R())) / Math.max(3, s.rel);
  }
  //
  const knotsA = Float32Array.from({ length: 512 }, () => R());
  const wave = (t, per, o) => {
    const x = t / per + 200 + o,
      i = Math.floor(x),
      f = x - i;
    return mix(knotsA[i & 511], knotsA[(i + 1) & 511], f * f * (3 - 2 * f));
  };
  //
  const rank = (i, o) => (i * 0.6180339887 + o) % 1;
  //
  const _fwB = await ctx.loadAsset('plume-fume-wisp-atlas.bin');
  const raw =
    new DataView(_fwB).getUint32(0, true) === 0x50575746
      ? await (async () => {
          async function __decImg(b, w, h) {
            const ty =
              b[0] === 0xff && b[1] === 0xd8
                ? 'image/jpeg'
                : b[4] === 0x66 && b[5] === 0x74
                  ? 'image/avif'
                  : 'image/webp';
            const im = await createImageBitmap(new Blob([b], { type: ty }), {
              premultiplyAlpha: 'none',
              colorSpaceConversion: 'none',
            });
            const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
            g.drawImage(im, 0, 0);
            im.close();
            return new Uint8Array(g.getImageData(0, 0, w, h).data.buffer);
          }
          async function __decTiled(b, live, ca, cols, tw, th, w, h) {
            const out = new Uint8Array(w * h * 4);
            for (let c = 0; c < 4; c++) if (ca[c] >= 0) for (let i = c; i < out.length; i += 4) out[i] = ca[c];
            if (!live.length) return out;
            const px = await __decImg(b, tw, th);
            live.forEach((c, idx) => {
              const ox = (idx % cols) * w,
                oy = ((idx / cols) | 0) * h;
              for (let y = 0; y < h; y++) {
                const src = ((oy + y) * tw + ox) * 4,
                  dst = y * w * 4 + c;
                for (let x = 0; x < w; x++) out[dst + x * 4] = px[src + x * 4];
              }
            });
            return out;
          }
          async function __decSplit(rgbB, aB, ca, w, h) {
            if (aB) {
              const [r, a] = await Promise.all([__decImg(rgbB, w, h), __decImg(aB, w, h)]);
              for (let i = 3; i < r.length; i += 4) r[i] = a[i - 3];
              return r;
            }
            const r = await __decImg(rgbB, w, h);
            if (ca !== 255) for (let i = 3; i < r.length; i += 4) r[i] = ca;
            return r;
          }
          const dv = new DataView(_fwB),
            rl = dv.getUint32(4, true),
            al = dv.getUint32(8, true),
            ca = dv.getUint32(12, true);
          return __decSplit(new Uint8Array(_fwB, 16, rl), al ? new Uint8Array(_fwB, 16 + rl, al) : null, ca, AT, AT);
        })()
      : new Uint8Array(__fsv(_fwB));
  const atlas = d.createTexture({
    size: [AT, AT],
    format: 'rgba8unorm',
    mipLevelCount: 7,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  for (let l = 0, n = AT, src = raw; l < 7; l++) {
    d.queue.writeTexture({ texture: atlas, mipLevel: l }, src, { bytesPerRow: n * 4 }, [n, n]);
    const m = n >> 1,
      dst = new Uint8Array(m * m * 4);
    for (let y = 0; y < m; y++)
      for (let x = 0; x < m; x++)
        for (let c = 0; c < 4; c++) {
          const i = (y * 2 * n + x * 2) * 4 + c;
          dst[(y * m + x) * 4 + c] = (src[i] + src[i + 4] + src[i + n * 4] + src[i + n * 4 + 4] + 2) >> 2;
        }
    src = dst;
    n = m;
  }
  const vA = atlas.createView();
  const common = ctx.commonWGSL + '\n' + fwCommon(NS, G);
  const CS = GPUShaderStage.COMPUTE,
    VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
    FS = GPUShaderStage.FRAGMENT;
  const layout = (vis, list) =>
    d.createBindGroupLayout({
      entries: list.map((t, binding) => ({
        binding,
        visibility: vis,
        ...(t === 'u'
          ? { buffer: {} }
          : t === 'r'
            ? { buffer: { type: 'read-only-storage' } }
            : t === 'w'
              ? { buffer: { type: 'storage' } }
              : t === 't3'
                ? { texture: { viewDimension: '3d' } }
                : t === 'd'
                  ? { texture: { sampleType: 'depth' } }
                  : { texture: {} }),
      })),
    });
  const LS = layout(CS, ['u', 'r', 'w', 't3', 't3', 't3', 't2', 't2']),
    LD = layout(VF, ['u', 'r', 't2', 'd']),
    LCm = layout(FS, ['u', 't2', 't2', 't2', 't2', 't3', 'd']);
  const pl = (l) => d.createPipelineLayout({ bindGroupLayouts: [ctx.frameBGL, l] });
  const add = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
  const [pS, pD, pC] = await Promise.all([
    ctx
      .shader(common + fwSim(fogA), 'plume-fwisp-sim')
      .then((m) =>
        d.createComputePipelineAsync({ label: 'fwisp', layout: pl(LS), compute: { module: m, entryPoint: 'fwSim' } }),
      ),
    ctx.shader(common + fwDraw, 'plume-fwisp-draw').then((m) =>
      d.createRenderPipelineAsync({
        label: 'fwisp-draw',
        layout: pl(LD),
        vertex: { module: m, entryPoint: 'fwVs' },
        fragment: {
          module: m,
          entryPoint: 'fwFs',
          targets: [
            { format: 'rgba16float', blend: add },
            { format: 'rgba16float', blend: add },
          ],
        },
      }),
    ),
    ctx
      .shader(common + fwComp, 'plume-fwisp-comp')
      .then((m) =>
        d.createRenderPipelineAsync({
          label: 'fwisp-comp',
          layout: pl(LCm),
          vertex: { module: m, entryPoint: 'fwCv' },
          fragment: { module: m, entryPoint: 'fwCf', targets: [{ format: 'rgba16float' }, { format: 'rgba16float' }] },
        }),
      ),
  ]);
  const O_REF = 20 + Math.ceil(G.length / 4) * 4,
    O_HD = O_REF + 16,
    O_SP = O_HD + 32,
    O_SA = O_SP + NS * 4,
    O_SB = O_SA + NS * 4;
  const W = new Float32Array(O_SB + NS * 4),
    AD = new Float32Array(MAXA * AS);
  const mk = (size, u) => {
    const b = d.createBuffer({ size, usage: u | GPUBufferUsage.COPY_DST });
    E.bufs.push(b);
    return b;
  };
  const bW = mk(W.byteLength, GPUBufferUsage.UNIFORM),
    bA = mk(AD.byteLength, GPUBufferUsage.STORAGE),
    bP = mk(MAXA * PER * 80, GPUBufferUsage.STORAGE);
  const bg = (l, res) =>
    d.createBindGroup({
      layout: l,
      entries: res.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
    });
  const q = [0, 0, 0, 0],
    q2 = [0, 0, 0, 0],
    q3 = [0, 0, 0, 0];
  const life = P.life - 0.3;
  //
  const car = (n, age, o) => {
    if (age <= life) return at(n, age, o);
    at(n, life - 3, q3);
    const x = q3[0],
      y = q3[1],
      z = q3[2];
    at(n, life, o);
    const e = age - life,
      k = e / (1 + e / 20) / 3;
    o[0] += (o[0] - x) * k;
    o[1] += (o[1] - y) * k * 0.5;
    o[2] += (o[2] - z) * k;
    return o;
  };
  let count = 0,
    cam = null,
    T = null,
    on = 0;
  const boxes = [];
  const g = (k, v) => {
    W[GI[k]] = v;
  };
  const update = (t, fr, head, ax, az, seen) => {
    count = 0;
    boxes.length = 0;
    on = 0;
    const cp = fr.camPos || fr.cam?.position,
      M = fr.viewProj,
      fy = Math.hypot(M[1], M[5], M[9]);
    if (!(P.fWisp > 0) || !cp || !(fy > 1e-3)) return;
    cam = fr;
    const pxm = (Math.hypot(head[0] - cp[0], head[1] - cp[1], head[2] - cp[2]) * 2) / (720 * fy);
    on = clamp(P.fWisp) * (1 - (FV.tight || 0));
    if (on <= 0) return;
    const mid = smooth(0.024, 0.045, pxm),
      far = smooth(0.12, 0.18, pxm);
    const by = (a, b, c) => mix(mix(a, b, mid), c, far);
    const ext = Math.max(0, P.fwExt) * far;
    W.set([head[0], head[1], head[2], t, ax[0], 0, ax[2], 0, az[0], 0, az[2], M[14], U[12], U[13], U[14], U[15]], 0);
    g('shell', P.fwShell);
    g('reach', P.fwReach);
    g('spread', P.fwSpread * by(1, 0.8, 0.6));
    g('rise', P.fwRise * by(0.3, 1, 0.6));
    g('lean', P.fwLean * by(1, 1, 1.8));
    g('tilt', P.fwTilt * by(1.2, 1, 0.8));
    g('turb', P.fwTurb);
    g('fit', P.fwFit);
    g('low', by(P.fwLowN, P.fwLowM, P.fwLowF));
    g('bias', P.fwBias + 0.1 * far);
    g('form', P.fwForm * by(1, 1, 1.5));
    g('shadow', P.fwShadow);
    g('glow', P.fwGlow);
    g('gain', P.fwGain);
    g('loc', P.fwLoc);
    g('dens', P.fwDens * on * by(P.fwDensN, P.fwDensM, P.fwDensF));
    g('str', by(1.05, 1.3, P.fwStrF));
    g('far', far);
    g('isle', P.fwIsle * by(1, 0.6, 0.6));
    g('self', P.fwSelf);
    g('vary', P.fwVar);
    g('shade', P.fwShade);
    g('grad', P.fwGrad);
    g('neck', P.fwNeck);
    g('clean', P.fwClean * mid * (1 - 0.5 * far));
    g('pass', P.fwPass);
    g('relief', P.fwRelief);
    g('coreK', P.fwCoreK);
    g('mass', P.fwMass);
    g('massR', P.fwMassR);
    g('open', P.fwOpen * by(P.fwOpenN, P.fwOpenM * (1 - 0.4 * (FV.front || 0)), P.fwOpenF) * on);
    g('keep', P.fwKeep);
    g('keepW', P.fwKeepW);
    g('tear', P.fwTear);
    g('soft', P.fwSoft);
    g('gauze', P.fwGauze);
    g('feath', P.fwFeath * by(0.4, 0.6, 0.4) * on);
    g('feathR', P.fwFeathR);
    g('front', P.fwFront * by(0.5, 1.5, 1));
    g('liftC', P.fwLiftC);
    g('ero', P.fwEro);
    g('wx', S.W[0]);
    g('wz', S.W[2]);
    g('ptile', by(9, 14, 34));
    g('cap', P.fwCap * by(0.9, 1.05, 0.95));
    g('dbg', P.fwDbg);
    g('near', 1 - mid);
    g('gap', GAP);
    g('echo', P.fwEcho * by(0.5, 0.8, 0.5));
    g('air', P.fwAir * (1 - mid) * on);
    {
      //
      const sun = ctx.layout?.SUN_DIR || [0, 1, 0],
        L = [sun[0] * 0.4, sun[1] * 0.4 + 1, sun[2] * 0.4];
      const pj = (x, y, z) => {
        const w = M[3] * x + M[7] * y + M[11] * z + M[15];
        return [
          ((M[0] * x + M[4] * y + M[8] * z + M[12]) / w) * fr.width,
          (-(M[1] * x + M[5] * y + M[9] * z + M[13]) / w) * fr.height,
          w,
        ];
      };
      const c0 = pj(head[0], head[1] + 5, head[2]),
        c1 = pj(head[0] + L[0], head[1] + 5 + L[1], head[2] + L[2]);
      let dx = c1[0] - c0[0],
        dy = c1[1] - c0[1];
      const l = Math.hypot(dx, dy);
      if (c0[2] > 0.5 && l > 1e-3) {
        dx /= l;
        dy /= l;
      } else {
        dx = 0;
        dy = -1;
      }
      g('kx', dx);
      g('ky', dy);
      const c2 = pj(head[0] + ax[0] * 8, head[1] + 5, head[2] + ax[2] * 8);
      let ex_ = c2[0] - c0[0],
        ey_ = c2[1] - c0[1];
      const l2 = Math.hypot(ex_, ey_);
      if (c0[2] > 0.5 && c2[2] > 0.5 && l2 > 1e-3) {
        ex_ /= l2;
        ey_ /= l2;
      } else {
        ex_ = 0;
        ey_ = 0;
      }
      g('lx', ex_);
      g('ly', ey_);
    }
    for (let i = 0; i < 4; i++) {
      const ag = mix(0.5, 1.3, i / 3) * by(1, 2.0, 3.5),
        n = Math.min(N - 1, lower(t - ag));
      at(n, Math.max(0, t - sl[n].t), q);
      W.set([q[0], q[1], q[2], Math.max(q[3], 1)], O_REF + i * 4);
    }
    const wk_ = FV.wispK || 0;
    {
      const n = Math.min(N - 1, lower(t - by(2, 3.5, 7)));
      at(n, Math.max(0, t - sl[n].t), q);
      wispFill(g, FV, q);
    }
    //
    const st = (x, a, b, c, e) => (x < b ? (x - a) / (b - a) : x < c ? 1 + (x - b) / (c - b) : 2 + (x - c) / (e - c));
    const stage = (ag, lk) => {
      const sn = mid < 1 ? st(ag / mix(1, P.fwLateE, smooth(14, 19, t - ag)), P.fwN0, P.fwN1, P.fwN2, P.fwN3) : 0;
      if (mid <= 0) return sn;
      const pg = FV.prog(ag, lk);
      let sm_ = st(
        pg,
        by(P.fwM0, P.fwM0, P.fwP0),
        by(P.fwM1, P.fwM1, P.fwP1),
        by(P.fwM2, P.fwM2, P.fwP2),
        by(P.fwM3, P.fwM3, P.fwP3) + ext * 0.6,
      );
      sm_ = Math.max(sm_, 2 + (ag - (life + ext * 8) + 3) / 3);
      return mid >= 1 ? sm_ : mix(clamp(sn, -1, 4), clamp(sm_, -1, 4), mid);
    };
    const per = by(0.45, 0.9, 2.5);
    //
    W.fill(0, O_HD, O_SP);
    for (let i = heads.length - 1, n = 0; i >= 0 && n < 8; i--) {
      const h = heads[i];
      if (h.seen !== t || h.sub || t - h.t < 0.5) continue;
      const L = h.live;
      if (L[4] < 0.3 || L[3] < 0.8) continue;
      W.set(
        [head[0] + ax[0] * L[0] + az[0] * L[2], head[1] + L[1], head[2] + ax[2] * L[0] + az[2] * L[2], L[3]],
        O_HD + 4 * n++,
      );
    }
    for (let i = 0; i < NS; i++) {
      for (let c = 0; c < 4; c++) W[O_SP + i * 4 + c] = U[O_S + i * 4 + c];
      const ag = U[O_F + i * 4 + 3],
        s_ = stage(ag, 1);
      W.set(
        [wave(t - ag, per, 50), U[O_R + i * 4], clamp(s_) * clamp(U[O_F + i * 4] * 2), clamp(s_ - 1, 0, 2)],
        O_SA + i * 4,
      );
      if (wk_ > 0) {
        const w_ = clamp(U[O_F + i * 4] * 2);
        W.set([FV.ageing(ag) * w_, FV.burst(t - ag), w_ * smooth(0.15, 0.6, ag), ag], O_SB + i * 4);
      }
    }
    //
    const m1080 = pxm / 1.5;
    const len0 = by(P.fwLenN, P.fwLenM, P.fwLenF) * m1080,
      gapK = by(P.fwGapN, P.fwGapM, P.fwGapF),
      d0 = pxm * 360 * fy;
    const kP = by(P.fwPeelN, P.fwPeelM, P.fwPeelF),
      kT = by(P.fwTrailN, P.fwTrailM, P.fwTrailF);
    const maxAge = mix(P.fwN3 * P.fwLateE + 0.5, life + ext * 8, mid > 0 ? 1 : 0);
    let lo = 0,
      hi = anchors.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (anchors[m].t < t - maxAge) lo = m + 1;
      else hi = m;
    }
    let bx = null,
      nb = 0;
    const flush = () => {
      if (!bx) return;
      for (let c = 0; c < 8; c++) {
        const v = [c & 1 ? bx[3] : bx[0], c & 2 ? bx[4] : bx[1], c & 4 ? bx[5] : bx[2]];
        boxes.push(...v);
        seen.push(...v);
      }
      bx = null;
      nb = 0;
    };
    const fx = Math.hypot(M[0], M[4], M[8]);
    for (let i = lo; i < anchors.length && count < MAXA; i++) {
      const A = anchors[i],
        age = t - A.t;
      if (age < 0.3) break;
      const s = sl[A.n];
      const wv = wave(A.t, per, 50) - 0.5;
      const s0 = stage(age, s.last);
      const x0 = wk_ > 0 ? wispParcelW(FV, age, s0) : 0;
      if ((s0 < -0.6 && x0 <= 0) || s0 > 3.6) continue;
      const s_ = s0 + wv * 0.5 + (A.j - 0.5) * 0.3;
      car(A.n, age, q);
      //
      const lenW = len0 * clamp(Math.hypot(q[0] - cp[0], q[1] - cp[1], q[2] - cp[2]) / d0, 0.5, 2);
      const share = clamp(GAP / (lenW * gapK), 0.02, 1);
      const cl = mix(1, 0.35 + 1.2 * smooth(0.25, 0.75, wave(A.t, per * 1.7, 300)), P.fwClump);
      const use = (r, k) => {
        const u = share * k * cl;
        return u >= 1 ? 1 : 1 - smooth(u * 0.85, u * 1.1 + 0.005, r);
      };
      const wP = use(rank(A.i, 0.11), kP) * smooth(0, 0.5, s_) * (1 - smooth(1.3, 2.1, s_));
      const wT =
        use(rank(A.i, 0.61), kT) * smooth(mix(0.7, 0.5, mid), mix(1.3, 1.1, mid), s_) * (1 - smooth(2.0, 3.0, s_));
      const wX = x0 > 0 ? x0 * use(rank(A.i, 0.37), WISP.tune.count * by(1.4, 1.0, 1.2)) : 0;
      if (wP < 0.01 && wT < 0.01 && wX < 0.01) continue;
      car(A.n + 1, age - (sl[A.n + 1].t - s.t), q2);
      for (let c = 0; c < 4; c++) q[c] += (q2[c] - q[c]) * A.f;
      let r =
        Math.max(mix(q[3], (s.rFix || 1.8) * (1.0 + 0.08 * Math.min(age, 18)) * (1 + 0.8 * far), 0.5), 0.6) * P.fwBody;
      let x = q[0],
        y = q[1],
        z = q[2];
      const h = A.h;
      if (h) {
        const hs = sl[h.n],
          ha = t - h.t;
        car(h.n, Math.max(ha, 0), q2);
        const near = 1 - smooth(0.3, 0.9, Math.abs(h.t - A.t));
        const off = (P.headO || 1) * q2[3];
        let ox = ax[0] * h.along * off * 0.3 + az[0] * h.across * off,
          oy = h.up * off - (P.sink || 0) * Math.max(0, ha - 2),
          oz = ax[2] * h.along * off * 0.3 + az[2] * h.across * off;
        let hr = q2[3] * (P.headR || 1) * 0.95 * h.size * FV.size(h, ha, q2[3], hs.rFix) * FV.youngSize(h, ha);
        if (h.seen === t) {
          const L = h.live,
            w = clamp(L[4] * 1.5) * smooth(0.6, 1.4, ha) * (1 - smooth(1.2, 1.55, L[5]));
          ox = mix(ox, head[0] + ax[0] * L[0] + az[0] * L[2] - q2[0], w);
          oy = mix(oy, head[1] + L[1] - q2[1], w);
          oz = mix(oz, head[2] + ax[2] * L[0] + az[2] * L[2] - q2[2], w);
          hr = mix(hr, L[3], w);
        }
        const w = near * 0.6 * (1 - 0.6 * far);
        x += ox * w;
        y += oy * w;
        z += oz * w;
        r = mix(r, Math.max(hr * P.fwBody, r * 0.8), w);
      }
      const ex = r * 3 + lenW * 2 + 1;
      const cw = M[3] * x + M[7] * y + M[11] * z + M[15];
      if (cw < -ex) continue;
      const cx = M[0] * x + M[4] * y + M[8] * z + M[12],
        cy = M[1] * x + M[5] * y + M[9] * z + M[13];
      if (Math.abs(cx) > cw + ex * fx * 1.2 || Math.abs(cy) > cw + ex * fy * 1.2) continue;
      //
      const n2 = Math.max(0, lower(A.t - 0.8)),
        n3 = Math.min(N - 1, lower(A.t + 0.8));
      car(n2, t - sl[n2].t, q2);
      car(n3, Math.max(0, t - sl[n3].t), q);
      let dx = q2[0] - q[0] - s.e2[0] * 0.5,
        dy = q2[1] - q[1],
        dz = q2[2] - q[2] - s.e2[2] * 0.5;
      const dl = Math.hypot(dx, dy, dz) || 1;
      const wk = clamp(s.work * 1.5) * mix(1, mix(0.3, 1, smooth(9, 14, A.t)), far);
      //
      const len = clamp(
        lenW * mix(0.75, 1.3, A.k) * (0.9 + 0.2 * clamp(s_ / 2.5)),
        r * 0.9,
        Math.min(r, 4 + 6 * far) * by(3.2, 3.0, 2.6),
      );
      const o = count * AS;
      AD[o] = x;
      AD[o + 1] = y;
      AD[o + 2] = z;
      AD[o + 3] = r;
      AD[o + 4] = dx / dl;
      AD[o + 5] = clamp(dy / dl, -0.4, 0.8);
      AD[o + 6] = dz / dl;
      AD[o + 7] = age;
      AD[o + 8] = A.i;
      AD[o + 9] = wP * wk;
      AD[o + 10] = wT * wk;
      AD[o + 11] = s_;
      AD[o + 12] = len;
      AD[o + 13] = (A.i * 0.7548776662 * 0.37 + 0.3) % 1;
      AD[o + 14] = (A.i * 0.569840291 * 0.41 + 0.1) % 1;
      AD[o + 15] = wv;
      AD[o + 16] = S.W[0] * (1 - far);
      AD[o + 17] = 0.5;
      AD[o + 18] = S.W[2] * (1 - far);
      AD[o + 19] = wk_ > 0 ? FV.burst(A.t) : 1;
      AD[o + 20] = (A.i * 0.7548776662 + 0.1) % 1;
      AD[o + 21] = (A.i * 0.569840291 + 0.6) % 1;
      AD[o + 22] = smooth(0.45, 0.75, wave(A.t, per * 2.3, 120));
      AD[o + 23] = wX * wk;
      count++;
      if (!bx) bx = [x - ex, y - ex, z - ex, x + ex, y + ex, z + ex];
      else {
        bx[0] = Math.min(bx[0], x - ex);
        bx[1] = Math.min(bx[1], y - ex);
        bx[2] = Math.min(bx[2], z - ex);
        bx[3] = Math.max(bx[3], x + ex);
        bx[4] = Math.max(bx[4], y + ex);
        bx[5] = Math.max(bx[5], z + ex);
      }
      if (++nb >= 8) flush();
    }
    flush();
    W[7] = count;
    if (count) d.queue.writeBuffer(bA, 0, AD, 0, count * AS);
  };
  let mine = null;
  const rect = (full, w, h, scissor) => {
    mine = null;
    if (!on || !count) return full;
    mine = scissor(w, h, boxes);
    if (!mine[2] || !mine[3]) {
      mine = null;
      return full;
    }
    if (!full[2] || !full[3]) return mine;
    const x0 = Math.min(full[0], mine[0]),
      y0 = Math.min(full[1], mine[1]),
      x1 = Math.max(full[0] + full[2], mine[0] + mine[2]),
      y1 = Math.max(full[1] + full[3], mine[1] + mine[3]);
    return (mine = [x0, y0, x1 - x0, y1 - y0]);
  };
  const draw = (e, tg, tgt) => {
    tgt.fw0 ||= tgt.comp;
    tgt.comp = tgt.fw0;
    if (!mine) return;
    if (!T || T.src !== tgt) {
      T?.t.forEach((x) => x.destroy());
      const t = [0, 1, 2, 3].map(() =>
          d.createTexture({
            size: [tgt.w, tgt.h],
            format: 'rgba16float',
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
          }),
        ),
        v = t.map((x) => x.createView());
      T = {
        src: tgt,
        t,
        v,
        s: bg(LS, [bW, bA, bP, vD, vL, turb.warpView, tgt.v[0], tgt.v[1]]),
        d: bg(LD, [bW, bP, vA, tg.depthView]),
        c: bg(LCm, [bW, tgt.v[0], tgt.v[1], v[0], v[1], turb.shapeView, tg.depthView]),
        out: bg(LC, [v[2], v[3], tg.depthView, bC]),
      };
    }
    const M = cam.viewProj,
      fy = Math.hypot(M[1], M[5], M[9]);
    W.set([tgt.w, tgt.h, 2 / (tgt.h * fy), on], 16);
    d.queue.writeBuffer(bW, 0, W);
    const sx = tgt.w / tg.width,
      sy = tgt.h / tg.height;
    const x0 = Math.max(0, Math.floor(mine[0] * sx) - 2),
      y0 = Math.max(0, Math.floor(mine[1] * sy) - 2);
    const sc = [
      x0,
      y0,
      Math.min(tgt.w, Math.ceil((mine[0] + mine[2]) * sx) + 2) - x0,
      Math.min(tgt.h, Math.ceil((mine[1] + mine[3]) * sy) + 2) - y0,
    ];
    const p = e.beginComputePass();
    p.setPipeline(pS);
    p.setBindGroup(0, tg.frameBG);
    p.setBindGroup(1, T.s);
    p.dispatchWorkgroups(count);
    p.end();
    const att = (i) => ({ view: T.v[i], loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] });
    let r = e.beginRenderPass({ colorAttachments: [att(0), att(1)] });
    r.setScissorRect(...sc);
    r.setPipeline(pD);
    r.setBindGroup(0, tg.frameBG);
    r.setBindGroup(1, T.d);
    r.draw(6, count * PER);
    r.end();
    r = e.beginRenderPass({ colorAttachments: [att(2), att(3)] });
    r.setScissorRect(...sc);
    r.setPipeline(pC);
    r.setBindGroup(0, tg.frameBG);
    r.setBindGroup(1, T.c);
    r.draw(3);
    r.end();
    tgt.comp = T.out;
  };
  return {
    update,
    rect,
    draw,
    get count() {
      return count;
    },
  };
}
function __fsv(buf) {
  const u = new Uint8Array(buf),
    L = u.length,
    v = new DataView(buf),
    M = 0x31565346;
  if (L < 24 || v.getUint32(0, true) !== M || v.getUint32(L - 4, true) !== M) return buf;
  const g = (i) => v.getUint32(i, true),
    len = g(L - 12),
    n = g(L - 8),
    out = buf.slice(0, len),
    o = new Uint8Array(out);
  new DataView(out).setUint32(0, g(L - 16), true);
  for (let r = 0, t = L - 16 - n * 20; r < n; r++, t += 20) {
    const at = g(t),
      c = g(t + 8),
      w = g(t + 12),
      m = g(t + 16),
      N = g(t + 4) / c,
      W = w * c;
    for (let k = 0; k < c; k++) {
      let s = at + k * N,
        d = at + k;
      for (let y = 0; y < N; y += w) {
        if (m === 3) for (let x = 0; x < w; x++, d += c) o[d] = u[s++];
        else if (m === 0) {
          if (y) for (let x = 0; x < w; x++, d += c) o[d] = o[d - W] + u[s++];
          else for (let x = 0; x < w; x++, d += c) o[d] = u[s++];
        } else if (m === 1 || !y) {
          let a = 0;
          for (let x = 0; x < w; x++, d += c) o[d] = a = (a + u[s++]) & 255;
        } else {
          let q = o[d - W],
            a = (o[d] = (q + u[s++]) & 255);
          d += c;
          for (let x = 1; x < w; x++, d += c) {
            const b = o[d - W],
              lo = a < b ? a : b,
              hi = a < b ? b : a;
            let p = a + b - q;
            p = p < lo ? lo : p > hi ? hi : p;
            o[d] = a = (p + u[s++]) & 255;
            q = b;
          }
        }
      }
    }
  }
  return out;
}
