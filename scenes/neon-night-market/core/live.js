import * as __sh from './speed-host.js';
import { getDevice, shareDevice, buf, readBuf, shader, viewProj, packMovers, atlasTexture, basis, m4 } from './gpu.js';
import { VF, MATS, loadBin, norm, cross, dot, sub } from './mesh.js';
import { noiseTexture } from './noise.js';
import {
  LOOK,
  GRID,
  MAXV,
  allLights,
  packLights,
  packVolumes,
  packHolos,
  packHistory,
  exposureAt,
  shelterTexture,
  emitPos,
  emitStr,
} from './look.js';
import { simTexture, fireTexture } from '../fx/index.js';
import { SURF, DEPTH, VOL, COMP, POST, RAIN, COMMON as LIVE_COMMON } from './live-wgsl.js';
import { packDrips } from '../fx/drips.js';
import { gust } from '../fx/wind.js';
import { makeBlur } from './mblur.js';
import { startSpeed } from '../parts/speed/core.js';
import { collectExt } from './ext.js';
import { makePasses } from './passes.js';

const HDR = 'rgba16float',
  SM = 512,
  MAXF = 160;
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function lookM(p, f, up, fov, n, far) {
  const r = norm(cross(f, up)),
    u = cross(r, f),
    t = 1 / Math.tan(fov / 2);
  const V = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, p), -dot(u, p), dot(f, p), 1];
  const P = [t, 0, 0, 0, 0, t, 0, 0, 0, 0, far / (n - far), -1, 0, 0, (n * far) / (n - far), 0];
  return m4(P, V);
}

export async function makeLive(canvas, S, opts) {
  const look = { ...LOOK, ...(opts.look || {}), gain: { ...LOOK.gain, ...(opts.look?.gain || {}) } };
  const host = opts.sharedGpu;
  const d = host ? shareDevice(host.device) : await getDevice(),
    ctx = host ? host.context : canvas.getContext('webgpu'),
    fmt = host ? host.format : 'rgba8unorm';
  if (!host)
    ctx.configure({
      device: d,
      format: fmt,
      alphaMode: 'opaque',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
  const VS = GPUShaderStage.VERTEX,
    FS = GPUShaderStage.FRAGMENT,
    VF_ = VS | FS;
  const probesP = loadBin(new URL('./probes.bin', import.meta.url)).catch(() => null);
  const EXT = await collectExt(S, opts);
  let PX = null;
  const g = S.mesh.data(),
    mG = MATS.indexOf('ground'),
    mC = MATS.indexOf('clear'),
    mE = MATS.indexOf('emit'),
    mL = MATS.indexOf('lantern');
  const buckets = new Map(),
    ground = [],
    clear = [];
  for (let i = 0; i < g.ni; i += 3) {
    const a = g.idx[i] * VF,
      m = Math.round(g.v[a + 11]);
    let B;
    if (m === mG) B = ground;
    else if (m === mC) B = clear;
    else {
      const em = m === mE || m === mL ? 1 : 0,
        key = `${Math.floor(g.v[a] / 4)},${Math.floor(g.v[a + 2] / 4)},${em}`;
      B = buckets.get(key);
      if (!B) buckets.set(key, (B = { em, ix: [], small: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }));
    }
    let arr = B.ix || B;
    if (B.small && !B.em) {
      const b = g.idx[i + 1] * VF,
        c = g.idx[i + 2] * VF,
        V = g.v;
      const e = Math.max(
        Math.abs(V[a] - V[b]) + Math.abs(V[a + 1] - V[b + 1]) + Math.abs(V[a + 2] - V[b + 2]),
        Math.abs(V[a] - V[c]) + Math.abs(V[a + 1] - V[c + 1]) + Math.abs(V[a + 2] - V[c + 2]),
      );
      if (e < 0.05) arr = B.small;
    }
    arr.push(g.idx[i], g.idx[i + 1], g.idx[i + 2]);
    if (B.lo)
      for (let j = 0; j < 3; j++) {
        const q = g.idx[i + j] * VF;
        for (let k = 0; k < 3; k++) {
          const x = g.v[q + k];
          if (x < B.lo[k]) B.lo[k] = x;
          if (x > B.hi[k]) B.hi[k] = x;
        }
      }
  }
  const I = new Uint32Array(Math.max(3, g.ni));
  let off = 0;
  const chunks = [];
  for (const B of buckets.values()) {
    I.set(B.ix, off);
    I.set(B.small, off + B.ix.length);
    const n = B.ix.length + B.small.length;
    chunks.push({ first: off, n, big: B.ix.length, em: B.em, lo: B.lo, hi: B.hi });
    off += n;
  }
  const nOpaque = off;
  I.set(ground, off);
  const gR = [off, ground.length];
  off += ground.length;
  I.set(clear, off);
  const cR = [off, clear.length];
  const A = packMovers(S.movers);
  if (A.ni > 6e6) {
    const O = new Uint32Array(A.ni),
      Cl = [];
    let no = 0;
    for (const p of A.parts) {
      p.o0 = no;
      p.c0 = Cl.length;
      for (let i = p.oi; i < p.oi + p.ni; i += 3) {
        const x = A.idx[i],
          y = A.idx[i + 1],
          z = A.idx[i + 2];
        if (Math.round(A.v[x * VF + 11]) === mC) Cl.push(x, y, z);
        else {
          O[no++] = x;
          O[no++] = y;
          O[no++] = z;
        }
      }
      p.on = no - p.o0;
      p.cn = Cl.length - p.c0;
    }
    for (const p of A.parts) p.c0 += no;
    O.set(Cl, no);
    A.idx.set(O);
    A.no = no;
    A.nc = Cl.length;
  } else {
    const o = [],
      c = [];
    for (const p of A.parts) {
      p.o0 = o.length;
      p.c0 = c.length;
      for (let i = p.oi; i < p.oi + p.ni; i += 3)
        (Math.round(A.v[A.idx[i] * VF + 11]) === mC ? c : o).push(A.idx[i], A.idx[i + 1], A.idx[i + 2]);
      p.on = o.length - p.o0;
      p.cn = c.length - p.c0;
    }
    for (const p of A.parts) p.c0 += o.length;
    A.idx.set(o);
    A.idx.set(c, o.length);
    A.no = o.length;
    A.nc = c.length;
  }
  const sv = buf(d, g.nv ? g.v : new Float32Array(VF)),
    si = buf(d, I, GPUBufferUsage.INDEX);
  const av = buf(d, A.v),
    ai = buf(d, A.idx, GPUBufferUsage.INDEX),
    ad = buf(d, new Float32Array(Math.max(1, A.nv) * 6));
  const L = allLights(EXT && EXT.fire && (S.fireSet || EXT.fireExt.fireSet) ? fireOnSet(S, EXT, look) : S),
    sc = new Float32Array(4096 * 4);
  const peak = L.map((l) => ({ ...l, anim: null }));
  const LP = packLights(peak, 0, look);
  const CL = 24,
    cells = new Uint8Array(16 * 9 * 52 * CL).fill(255);
  for (let z = 0; z < 52; z++)
    for (let y = 0; y < 9; y++)
      for (let x = 0; x < 16; x++) {
        const c = [GRID.min[0] + x + 0.5, GRID.min[1] + y + 0.5, GRID.min[2] + z + 0.5],
          cand = [];
        for (let i = 0; i < L.length; i++) {
          const o = i * 20,
            dv = [c[0] - LP[o], c[1] - LP[o + 1], c[2] - LP[o + 2]],
            dd = Math.hypot(...dv),
            e = Math.max(0.3, dd - 0.8);
          let w = lum(LP[o + 4], LP[o + 5], LP[o + 6]) / (e * e);
          if (!L[i].at && LP[o + 7] !== 1) {
            const I0 = lum(LP[o + 4], LP[o + 5], LP[o + 6]),
              r2 = LP[o + 3] ** 2,
              rc = LP[o + 15];
            let mx = 0;
            for (let q = 0; q < 27; q++) {
              const a = dv[0] + ((q % 3) - 1) * 0.6,
                b = dv[1] + ((Math.floor(q / 3) % 3) - 1) * 0.6,
                g = dv[2] + (Math.floor(q / 9) - 1) * 0.6,
                d2 = a * a + b * b + g * g + 1e-6;
              let k = I0 / (d2 + r2);
              if (rc > 0) {
                const x = d2 / (rc * rc);
                k /= 1 + x * x;
              }
              if (LP[o + 7] === 2 && dd > 1.2) {
                const cs = (a * LP[o + 8] + b * LP[o + 9] + g * LP[o + 10]) / Math.sqrt(d2);
                if (cs < LP[o + 11] - 0.25) k = 0;
              }
              if (k > mx) mx = k;
            }
            if (mx < 0.008) continue;
          }
          if (LP[o + 7] > 0 && dd > 1.5) {
            const cs = (dv[0] * LP[o + 8] + dv[1] * LP[o + 9] + dv[2] * LP[o + 10]) / dd;
            if (
              cs <
              Math.cos(
                Math.min(
                  Math.PI,
                  Math.acos(Math.max(-1, LP[o + 7] === 1 ? 0 : LP[o + 11])) + Math.asin(Math.min(1, 0.9 / dd)),
                ),
              )
            )
              continue;
          }
          if (w > 0.004) cand.push([w, i]);
        }
        cand.sort((a, b) => b[0] - a[0]);
        cand.sort((a, b) => b[0] - a[0]);
        while (cand.length > 8 && cand[cand.length - 1][0] < cand[0][0] * 0.01) cand.pop();
        const o = (x + 16 * (y + 9 * z)) * CL;
        for (let k = 0; k < Math.min(CL, cand.length); k++) cells[o + k] = cand[k][1];
      }
  const views = [[2.1416846197941797, 1.5692061234138446, -2.1]];
  const imp = L.map((l, i) => {
    const o = i * 20,
      dd = Math.min(...views.map((e) => Math.hypot(LP[o] - e[0], LP[o + 2] - (e[2] - 5))));
    return [(l.shadow ? 1e6 : 0) + (l.dyn ? 2e6 : 0) + lum(LP[o + 4], LP[o + 5], LP[o + 6]) / (4 + dd * dd), i];
  }).sort((a, b) => b[0] - a[0]);
  const faces = [],
    dynN = views.map(() => 0);
  for (const [, i] of imp) {
    const l = L[i],
      o = i * 20;
    if (l.at || l.noShadow) continue;
    const p = [LP[o], LP[o + 1], LP[o + 2]],
      type = LP[o + 7],
      reach = Math.min(25, Math.sqrt(lum(LP[o + 4], LP[o + 5], LP[o + 6]) / 0.01));
    const one = type === 1 || (type === 2 && l.cone < 1.35),
      nf = one ? 1 : 6;
    if (faces.length + nf > MAXF) continue;
    const dyn = views.map((e, k) => {
      const on = dynN[k] < (look.dynFaces ?? 8) && (l.dyn || Math.hypot(p[0] - e[0], p[2] - (e[2] - 4)) < 9);
      if (on) dynN[k] += nf;
      return on;
    });
    sc.set([faces.length, nf, dyn[0] ? 1 : 0, 0], (608 + i) * 4);
    const add = (f, up, fov, pp = p) => {
      const M = lookM(pp, f, up, fov, 0.08, reach);
      sc.set(M, (1024 + faces.length * 4) * 4);
      faces.push({ M, p: pp, reach, dyn, dynR: { p: pp, reach: Math.min(reach, 7) } });
    };
    if (one) {
      const f = norm(l.dir || [0, -1, 0]);
      add(f, Math.abs(f[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], type === 1 ? 2.5 : Math.min(2.7, l.cone * 2.05));
    } else
      for (const [f, up] of [
        [
          [1, 0, 0],
          [0, 1, 0],
        ],
        [
          [-1, 0, 0],
          [0, 1, 0],
        ],
        [
          [0, 1, 0],
          [0, 0, 1],
        ],
        [
          [0, -1, 0],
          [0, 0, 1],
        ],
        [
          [0, 0, 1],
          [0, 1, 0],
        ],
        [
          [0, 0, -1],
          [0, 1, 0],
        ],
      ])
        add(f, up, Math.PI / 2 + 0.02);
  }
  sc.set(packHolos(S), 2112);
  L.forEach((l, i) => {
    sc[(3960 + (i >> 2)) * 4 + (i & 3)] = l.setK ?? 1;
    sc[(3990 + (i >> 2)) * 4 + (i & 3)] = l.groundK ?? 1;
    if (l.noShadow && l.setK !== undefined) sc[(608 + i) * 4 + 2] = -1;
  });
  sc.set([look.farCalm ?? 1, look.streak ?? 0.8, look.hard ?? 1, look.fogComp ?? 0.6], 1721 * 4);
  const nDrip = packDrips(S, sc.subarray(1728 * 4));
  const scB = buf(d, sc),
    cellB = buf(d, cells);
  const NP = GRID.dim[0] * GRID.dim[1] * GRID.dim[2];
  const pr = await probesP;
  const probeT = d.createTexture({
    size: [GRID.dim[0], GRID.dim[1], GRID.dim[2] * 8],
    dimension: '3d',
    format: 'rgba8unorm',
    usage: 6,
  });
  if (pr && pr.byteLength === NP * 32)
    d.queue.writeTexture(
      { texture: probeT },
      new Uint8Array(pr),
      { bytesPerRow: GRID.dim[0] * 4, rowsPerImage: GRID.dim[1] },
      [GRID.dim[0], GRID.dim[1], GRID.dim[2] * 8],
    );
  const emptyHost =
    nOpaque <= 3 && A.ni === 0 && cR[1] === 0 && A.nc === 0 && S.holos.length === 0 && S.hostSkip && S.hostSkip.light;
  const idleHost =
    !emptyHost &&
    !host &&
    !!S.stall2 &&
    !!S.hostSkip &&
    g.ni <= 3 &&
    !gR[1] &&
    !cR[1] &&
    !A.nc &&
    !S.holos.length &&
    A.parts.every((p) => p.a.noMain) &&
    faces.every((f) => chunks.every((c) => !near(c, f) && (!f.dyn.some(Boolean) || outside(f.M, c))));
  const nfl = emptyHost || idleHost ? 1 : Math.max(1, faces.length);
  const shSize = emptyHost || idleHost ? 1 : SM;
  const shStatic = idleHost
    ? null
    : d.createTexture({ size: [shSize, shSize, nfl], format: 'depth32float', usage: 16 | 1 });
  const shT = d.createTexture({ size: [shSize, shSize, nfl], format: 'depth32float', usage: 16 | 4 | 2 });
  if (idleHost) {
    const e = d.createCommandEncoder();
    e.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: {
        view: shT.createView(),
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
    }).end();
    d.queue.submit([e.finish()]);
  }
  const rep = d.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    addressModeW: 'repeat',
  });
  const lin = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const cmp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', compare: 'less-equal' });
  const dummy3D = () =>
    d.createTexture({ size: [1, 1, 1], dimension: '3d', format: 'r8unorm', usage: 4 | 2 }).createView();
  const tex = {
    nz: noiseTexture(d).createView(),
    at: atlasTexture(d, S).createView(),
    sh: shelterTexture(d, S).createView(),
    sim: simTexture(d, S).createView(),
    fire: emptyHost ? dummy3D() : fireTexture(d, S).createView(),
  };
  const T2 = { texture: {} },
    T3 = { texture: { viewDimension: '3d' } };
  const L0 = d.createBindGroupLayout({
    entries: [
      { buffer: { type: 'uniform' } },
      { buffer: { type: 'read-only-storage' } },
      T3,
      { sampler: {} },
      T2,
      { sampler: {} },
      T2,
      T3,
      T3,
      { buffer: { type: 'read-only-storage' } },
      { texture: { sampleType: 'depth', viewDimension: '2d-array' } },
      { sampler: { type: 'comparison' } },
      T2,
      T3,
      T2,
    ].map((e, i) => ({ binding: i, visibility: VF_, ...e })),
  });
  const L1 = d.createBindGroupLayout({
    entries: [0, 1].map((i) => ({ binding: i, visibility: VS, buffer: { type: 'read-only-storage' } })),
  });
  const LD = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: VS, buffer: { type: 'uniform' } }] });
  const LV = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: FS, texture: { sampleType: 'depth' } }] });
  const LC = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: FS, texture: { sampleType: 'depth' } },
      { binding: 1, visibility: FS, ...T2 },
      { binding: 2, visibility: FS, ...T2 },
    ],
  });
  const LPo = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: FS, ...T2 },
      { binding: 1, visibility: FS, sampler: {} },
      { binding: 2, visibility: FS, buffer: { type: 'uniform' } },
      { binding: 3, visibility: FS, ...T2 },
    ],
  });
  const pl = (...b) => d.createPipelineLayout({ bindGroupLayouts: b });
  const grp = (layout, res) =>
    d.createBindGroup({
      layout,
      entries: res.map((r, i) => ({ binding: i, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
    });
  const g1 = (b) =>
    d.createBindGroup({
      layout: L1,
      entries: [
        [0, b],
        [1, ad],
      ].map(([binding, buffer]) => ({ binding, resource: { buffer } })),
    });
  const gS = g1(sv),
    gA = g1(av);
  const shutter = look.shutter ?? 0.3,
    MB = shutter > 0 && EXT ? await makeBlur(d, lin, HDR, shutter) : null;
  const skyOnly = idleHost && g.ni === 3 ? skyCode(SURF) : null;
  const [mS, mD, mV, mC2, mP, mR] = await Promise.all(
    (emptyHost || skyOnly
      ? [
          [null, 'surf'],
          [null, 'depth'],
          [VOL, 'vol'],
          [COMP, 'comp'],
          [POST, 'post'],
          [RAIN, 'rain'],
        ]
      : [
          [SURF, 'surf'],
          [DEPTH, 'depth'],
          [VOL, 'vol'],
          [COMP, 'comp'],
          [POST, 'post'],
          [RAIN, 'rain'],
        ]
    ).map(([c, n]) => (c ? shader(d, c, n) : null)),
  );
  let now = false;
  const mk = (o) =>
    now
      ? d.createRenderPipeline({ primitive: { topology: 'triangle-list' }, ...o })
      : d.createRenderPipelineAsync({ primitive: { topology: 'triangle-list' }, ...o });
  const ds = (cmpf, w = true) => ({ format: 'depth32float', depthWriteEnabled: w, depthCompare: cmpf });
  const lS = pl(L0, L1),
    lD = pl(LD, L1);
  const GF = ['rgba8unorm', 'rgba16float', 'rgba16float', 'rg32uint'];
  const LG = d.createBindGroupLayout({
    entries: ['float', 'float', 'float', 'uint', 'depth'].map((t, i) => ({
      binding: i + 2,
      visibility: FS,
      texture: { sampleType: t },
    })),
  });
  const mS0 = mS;
  const pre = (e, mS = mS0) =>
    mk({
      layout: lS,
      vertex: { module: mS, entryPoint: e },
      fragment: { module: mS, entryPoint: 'fgb', targets: GF.map((format) => ({ format })) },
      depthStencil: ds('greater'),
    });
  const fwd = (e, mS = mS0) =>
    mk({
      layout: pl(L0, LG),
      vertex: { module: mS, entryPoint: 'vq' },
      fragment: { module: mS, entryPoint: 'flight', targets: [{ format: HDR }] },
    });
  const rfl = (e, mS = mS0) =>
    mk({
      layout: lS,
      vertex: { module: mS, entryPoint: e },
      fragment: { module: mS, entryPoint: 'fs', targets: [{ format: HDR }] },
      depthStencil: ds('greater'),
    });
  const dep = (e) => mk({ layout: lD, vertex: { module: mD, entryPoint: e }, depthStencil: ds('less') });
  const post = (e, f = HDR) =>
    mk({
      layout: pl(LPo),
      vertex: { module: mP, entryPoint: 'vq' },
      fragment: { module: mP, entryPoint: e, targets: [{ format: f }] },
    });
  const addB = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
  let [pCA, pPre, pPreA, pF, pFA, pR, pRA, pD, pDA, pC, pV, pComp, pDown, pUp, pDof, pFin, pRain, pHR] =
    await Promise.all(
      emptyHost || skyOnly
        ? [
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            mk({
              layout: pl(L0, LV),
              vertex: { module: mV, entryPoint: 'vq' },
              fragment: { module: mV, entryPoint: 'fvol', targets: [{ format: HDR }] },
            }),
            mk({
              layout: pl(L0, LC),
              vertex: { module: mC2, entryPoint: 'vq' },
              fragment: { module: mC2, entryPoint: 'fcomp', targets: [{ format: HDR }] },
            }),
            post('fdown'),
            post('fup'),
            post('fdof'),
            post('ffinal', fmt),
            mk({
              layout: pl(L0),
              vertex: { module: mR, entryPoint: 'vrain' },
              fragment: { module: mR, entryPoint: 'frain', targets: [{ format: HDR, blend: addB }] },
              depthStencil: ds('greater', false),
            }),
            null,
          ]
        : [
            mk({
              layout: lS,
              vertex: { module: mS, entryPoint: 'vd' },
              fragment: {
                module: mS,
                entryPoint: 'fsClear',
                targets: [
                  {
                    format: HDR,
                    blend: {
                      color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
                      alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
                    },
                  },
                ],
              },
              depthStencil: ds('greater', false),
            }),
            pre('vs'),
            pre('vd'),
            fwd('vs'),
            fwd('vd'),
            rfl('vs'),
            rfl('vd'),
            dep('vs'),
            dep('vd'),
            mk({
              layout: lS,
              vertex: { module: mS, entryPoint: 'vs' },
              fragment: {
                module: mS,
                entryPoint: 'fsClear',
                targets: [
                  {
                    format: HDR,
                    blend: {
                      color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
                      alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
                    },
                  },
                ],
              },
              depthStencil: ds('greater', false),
            }),
            mk({
              layout: pl(L0, LV),
              vertex: { module: mV, entryPoint: 'vq' },
              fragment: { module: mV, entryPoint: 'fvol', targets: [{ format: HDR }] },
            }),
            mk({
              layout: pl(L0, LC),
              vertex: { module: mC2, entryPoint: 'vq' },
              fragment: { module: mC2, entryPoint: 'fcomp', targets: [{ format: HDR }] },
            }),
            post('fdown'),
            post('fup'),
            post('fdof'),
            post('ffinal', fmt),
            mk({
              layout: pl(L0),
              vertex: { module: mR, entryPoint: 'vrain' },
              fragment: { module: mR, entryPoint: 'frain', targets: [{ format: HDR, blend: addB }] },
              depthStencil: ds('greater', false),
            }),
            mk({
              layout: pl(L0, LC),
              vertex: { module: mC2, entryPoint: 'vq' },
              fragment: { module: mC2, entryPoint: 'fholoR', targets: [{ format: HDR, blend: addB }] },
            }),
          ],
    );
  let mLate = null,
    pSky = null;
  const late = (f) => {
    mLate ||= d.createShaderModule({ code: SURF, label: 'surf' });
    now = true;
    try {
      return f(mLate);
    } finally {
      now = false;
    }
  };
  if (skyOnly) {
    const m = await shader(d, skyOnly, 'sky');
    pSky = await mk({
      layout: pl(L0, LG),
      vertex: { module: m, entryPoint: 'vq' },
      fragment: { module: m, entryPoint: 'fsky', targets: [{ format: HDR }] },
    });
  }
  const tri = skyOnly ? [0, 1, 2].map((i) => Array.from(g.v.subarray(I[i] * VF, I[i] * VF + 3))) : null;
  if (!emptyHost && !idleHost)
    faces.forEach((f, i) => {
      f.g = grp(LD, [buf(d, f.M, GPUBufferUsage.UNIFORM)]);
      f.view = shT.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 });
      const e = d.createCommandEncoder(),
        p = e.beginRenderPass({
          colorAttachments: [],
          depthStencilAttachment: {
            view: shStatic.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }),
            depthClearValue: 1,
            depthLoadOp: 'clear',
            depthStoreOp: 'store',
          },
        });
      p.setPipeline(pD);
      p.setBindGroup(0, f.g);
      p.setBindGroup(1, gS);
      p.setIndexBuffer(si, 'uint32');
      for (const c of chunks) if (!c.em && near(c, f)) p.drawIndexed(c.n, 1, c.first);
      p.end();
      e.copyTextureToTexture({ texture: shStatic, origin: [0, 0, i] }, { texture: shT, origin: [0, 0, i] }, [
        SM,
        SM,
        1,
      ]);
      d.queue.submit([e.finish()]);
    });
  const FU = new Float32Array(64),
    FUi = new Uint32Array(FU.buffer),
    RU = new Float32Array(64);
  const fB = buf(d, FU, GPUBufferUsage.UNIFORM),
    rB = buf(d, RU, GPUBufferUsage.UNIFORM);
  const pB = buf(d, new Float32Array([look.exposure, look.bloom, look.vignette, look.sat]), GPUBufferUsage.UNIFORM);
  const dummy = d.createTexture({ size: [4, 4], format: HDR, usage: 4 }).createView();
  const shV = shT.createView({ dimension: '2d-array' }),
    prV = probeT.createView();
  const spare = d.createTexture({ size: [1, 1], format: HDR, usage: 4 }).createView();
  const g0 = (b, r) =>
    grp(L0, [b, scB, tex.nz, rep, tex.at, lin, tex.sh, tex.sim, prV, cellB, shV, cmp, r, tex.fire, spare]);
  const gR0 = g0(rB, dummy);
  const hp = new Float32Array(MAXV * 8),
    lp = new Float32Array(96 * 20),
    vp = new Float32Array(MAXV * 12),
    ex = new Float32Array(64);
  const HH = {
    A,
    av,
    ad,
    ai,
    L,
    look,
    probes: pr,
    fmt,
    FU,
    shutter,
    frameGroup: (b) => g0(b, dummy),
    drawStatic:
      !emptyHost && nOpaque
        ? (p, M, size) => {
            if (skyOnly) {
              if (M && misses(tri, M, size)) return;
              pR ||= late((m) => rfl('vs', m));
            }
            p.setPipeline(pR);
            p.setBindGroup(1, gS);
            p.setIndexBuffer(si, 'uint32');
            p.drawIndexed(nOpaque + gR[1]);
          }
        : null,
  };
  if (EXT) HH.ext = EXT;
  if (S.lightRig && S.lightRig.bind) await S.lightRig.bind({ d, S, opts, host: HH });
  const SPD = startSpeed(S, HH);
  if (EXT)
    PX = await makePasses(EXT, {
      d,
      S,
      opts,
      look,
      L,
      probes: pr,
      pub: {
        ...HH,
        d,
        S,
        opts,
        mb: MB,
        MB,
        sv,
        si,
        scB,
        fB,
        faces,
        shadowTex: shT,
        frameLayout: L0,
        frameGroup: HH.frameGroup,
        group0: () => RT.g0,
        wgsl: LIVE_COMMON,
        lin,
        gbufferFormats: GF,
      },
    });
  const __P = __sh.SH.on
    ? (await __sh.call('post', {
        d,
        MB: MB,
        PX,
        shared: !!host,
        look,
        comp: mC2,
        begun: true,
        vol: mV,
        FU,
        layout: LPo,
        post: POST,
        mod: mP,
        fin: (e, out) => pass(e, out.createView(), pFin, RT.gFin),
      })) || null
    : null;
  let W,
    H,
    RT = null,
    owned = [];
  let bare =
    idleHost && !(PX && (PX.has('gbuffer') || PX.has('shadow') || PX.passes.some((r) => r.name === 'light-room')));
  if (skyOnly && !bare) {
    mLate = await shader(d, SURF, 'surf');
    [pPre, pPreA, pF] = await Promise.all([pre('vs', mLate), pre('vd', mLate), fwd('vs', mLate)]);
  }
  const grow = () => {
    bare = false;
    if (skyOnly)
      late((m) => {
        pPre = pre('vs', m);
        pPreA = pre('vd', m);
        pF = fwd('vs', m);
      });
    const O = GF.map((format) => T(W, H, { format })),
      gb = O.map((t) => t.createView());
    RT.gb = gb;
    RT.gG = d.createBindGroup({
      layout: LG,
      entries: [...gb, RT.dep].map((resource, i) => ({ binding: i + 2, resource })),
    });
    if (RT.tex) {
      RT.tex.gb = O;
      gb.forEach((v, i) => RT._of.set(v, O[i]));
    }
  };
  const T = (w, h, o = {}) => {
    const t = d.createTexture({
      size: [Math.max(1, w), Math.max(1, h)],
      format: HDR,
      usage: 20,
      ...o,
      ...(PX ? { usage: (o.usage ?? 20) | 3 } : {}),
    });
    owned.push(t);
    return t;
  };
  const pg = (a, b = dummy) => grp(LPo, [a, lin, pB, b]);
  const resize = (w, h) => {
    if (w === W && h === H) return;
    owned.forEach((t) => t.destroy());
    owned = [];
    W = w;
    H = h;
    if (!host) {
      canvas.width = w;
      canvas.height = h;
    }
    const o0 = owned.length;
    const gb = GF.map((format) => T(bare ? 1 : w, bare ? 1 : h, { format }).createView()),
      dep = T(w, h, { format: 'depth32float' }).createView();
    const gG = d.createBindGroup({
      layout: LG,
      entries: [...gb, dep].map((resource, i) => ({ binding: i + 2, resource })),
    });
    const col = T(w, h).createView(),
      vol = T(w >> 1, h >> 1).createView(),
      comp = T(w, h).createView(),
      dof = T(w, h).createView();
    const rw = Math.max(8, w >> 1),
      rh = Math.max(8, h >> 1),
      mips = 6;
    const rt = idleHost ? T(32, 32, { mipLevelCount: mips }) : T(rw, rh, { mipLevelCount: mips }),
      rv = [...Array(mips)].map((_, i) => rt.createView({ baseMipLevel: i, mipLevelCount: 1 }));
    const rd = T(idleHost ? 32 : rw, idleHost ? 32 : rh, { format: 'depth32float', usage: 20 }).createView();
    const dn = [],
      up = [];
    let bw = w,
      bh = h;
    for (let i = 0; i < 6; i++) {
      bw = Math.max(2, bw >> 1);
      bh = Math.max(2, bh >> 1);
      dn.push(T(bw, bh).createView());
      up.push(T(bw, bh).createView());
    }
    const mb = MB ? MB.resize(T, w, h, dep, comp) : comp;
    RT = {
      gb,
      gG,
      dep,
      col,
      vol,
      comp,
      dof,
      rv,
      rd,
      rw,
      rh,
      dn,
      up,
      g0: g0(fB, rt.createView()),
      gV: grp(LV, [dep]),
      gH: grp(LC, [rd, col, vol]),
      gC: grp(LC, [dep, col, vol]),
      gMip: rv.slice(0, -1).map((v) => pg(v)),
      gDof: pg(mb),
      gDof0: pg(comp),
      gDn: dn.map((_, i) => pg(i ? dn[i - 1] : dof)),
      gUp: dn.map((_, i) => (i < 5 ? pg(dn[i], i === 4 ? dn[5] : up[i + 1]) : null)),
      gFin: pg(dof, up[0]),
    };
    if (PX) {
      const O = owned.slice(o0),
        k = O.length - 3;
      RT.tex = {
        gb: O.slice(0, 4),
        dep: O[4],
        col: O[5],
        vol: O[6],
        comp: O[7],
        dof: O[8],
        refl: O[9],
        ...(MB ? { vel: O[k], mb: O[k + 2] } : {}),
      };
      RT.mb = mb;
      RT.vel = MB ? RT.tex.vel.createView() : null;
      RT.w = w;
      RT.h = h;
      RT._of = new Map();
      for (const n of ['dep', 'col', 'vol', 'comp', 'dof', 'mb', 'vel']) if (RT.tex[n]) RT._of.set(RT[n], RT.tex[n]);
      gb.forEach((v, i) => RT._of.set(v, O[i]));
      PX.resize(w, h, RT);
    }
  };
  const pass = (e, view, pipe, ...gs) => {
    if (pipe === null) return;
    const p = e.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
    });
    p.setPipeline(pipe);
    gs.forEach((x, i) => p.setBindGroup(i, x));
    p.draw(3);
    p.end();
  };
  const R = {
    particles: true,
    resize,
    info: { movers: A.parts.length, nv: A.nv, lights: L.length, faces: faces.length, dyn: dynN[0] },
    sync: () => d.queue.onSubmittedWorkDone(),
    dispose: () => d.destroy(),
  };
  const run0 = MB && MB.run,
    run1 = PX && PX.run,
    seen = MB && MB.shState && __sh.SEEN.get(MB.shState().mod);
  const copies = !!MB && !!PX && seen === MB.shCode && seen.includes('let L = length(V); if (L < 1.5) { return c0; }');
  let __shSend = null;
  R.draw = (t, cam, mode) => {
    if (mode && !mode.hdr) mode = null;
    const B = basis(cam),
      asp = W / H,
      VP = viewProj(cam, asp);
    let fw = B.f;
    if (cam.shift) {
      const th = Math.tan(cam.fovY / 2);
      fw = B.f.map((v, k) => v - B.r[k] * cam.shift[0] * th * asp - B.u[k] * cam.shift[1] * th);
    }
    FU.set(VP, 0);
    FU.set(
      [
        ...cam.position,
        t,
        ...fw,
        Math.tan(cam.fovY / 2),
        ...B.r,
        asp,
        ...B.u,
        cam.focusDistance || 5,
        W,
        H,
        1 / W,
        1 / H,
      ],
      16,
    );
    FUi.set([L.length, Math.min(MAXV, S.emitters.length), Math.min(4, S.holos.length), nDrip], 36);
    FU.set(
      [
        look.liveBounce ?? look.bounce,
        look.rain ?? 0.35,
        look.fog,
        look.fogG,
        ...look.sky,
        gust(t, cam.position[2] - 5),
        look.fogGain,
        look.exposure,
        look.aperture,
        0,
      ],
      40,
    );
    d.queue.writeBuffer(fB, 0, FU);
    d.queue.writeBuffer(pB, 0, new Float32Array([exposureAt(look, t), look.bloom, look.vignette, look.sat]));
    RU.set(FU);
    RU.set(m4(VP, [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), 0);
    RU[17] = -cam.position[1];
    RU.set([RT.rw, RT.rh, 1 / RT.rw, 1 / RT.rh], 32);
    RU[51] = 1;
    d.queue.writeBuffer(rB, 0, RU);
    d.queue.writeBuffer(scB, 0, packLights(L, t, look, lp));
    d.queue.writeBuffer(scB, 1920 * 4, packVolumes(S, t, look, vp));
    d.queue.writeBuffer(scB, 1664 * 16, packHistory(S, t, look, hp));
    ex.fill(0);
    S.emitters.slice(0, MAXV).forEach((e, i) => {
      if (e.kind === 'fire') return;
      const p = emitPos(e, t);
      for (const f of S.emitters)
        if (f.kind === 'fire') {
          const q = emitPos(f, t);
          if (Math.hypot(q[0] - p[0], q[2] - p[2]) < 1) {
            const s = emitStr(f, t) * 0.25;
            ex.set([s, s * 0.45, s * 0.13, 0], i * 4);
          }
        }
    });
    S.emitters.slice(0, MAXV).forEach((e, i) => {
      const g = e.glow || 0;
      if (g) {
        ex[i * 4] += 0.1 * g;
        ex[i * 4 + 1] += 0.075 * g;
        ex[i * 4 + 2] += 0.05 * g;
      }
    });
    d.queue.writeBuffer(scB, 960 * 16, ex);
    if (A.nv && R.off !== 'movers') {
      const o = A.place(t);
      A.bounds();
      if (!(__sh.SH.on && __sh.call('upload', d, ad, o, A.parts))) d.queue.writeBuffer(ad, 0, o);
    }
    if (!__shSend && __sh.SH.hooks.send) __shSend = __sh.call('send', { d, PX, shared: !!host }) || { open: (x) => x };
    const e = __shSend ? __shSend.open(d.createCommandEncoder(), R, mode, cam, t) : d.createCommandEncoder();
    const blur = MB && R.off !== 'blur' && !(mode && mode.hdr && !mode.blur);
    if (PX) {
      __sh.SH.raw = !!mode;
      PX.begin(t, cam, VP);
      PX.run('frame', e);
    }
    const SKP = S.speed && S.speed.skip ? S.speed.skip(R, PX) : {};
    const shx = cam.shift ? Math.abs(cam.shift[0]) : 0,
      shy = cam.shift ? Math.abs(cam.shift[1]) : 0,
      th = Math.tan(cam.fovY / 2) * (1 + shy),
      tx = (th / (1 + shy)) * asp * (1 + shx),
      kx = Math.hypot(1, tx),
      ky = Math.hypot(1, th),
      E = cam.position;
    const vis = (c, mir) => {
      const dx = (c.lo[0] + c.hi[0]) / 2 - E[0],
        cy = (c.lo[1] + c.hi[1]) / 2,
        dy = (mir ? -cy : cy) - E[1],
        dz = (c.lo[2] + c.hi[2]) / 2 - E[2];
      const r = 0.5 * Math.hypot(c.hi[0] - c.lo[0], c.hi[1] - c.lo[1], c.hi[2] - c.lo[2]) + 0.1;
      const z = dx * B.f[0] + dy * B.f[1] + dz * B.f[2];
      if (z < -r) return false;
      const x = dx * B.r[0] + dy * B.r[1] + dz * B.r[2];
      if ((Math.abs(x) - z * tx) / kx > r) return false;
      const y = dx * B.u[0] + dy * B.u[1] + dz * B.u[2];
      return (Math.abs(y) - z * th) / ky <= r;
    };
    const drawS = (p, pipe, mir) => {
      if (!nOpaque) return;
      p.setPipeline(pipe);
      p.setBindGroup(1, gS);
      p.setIndexBuffer(si, 'uint32');
      let s0 = 0,
        n0 = 0;
      const add = (f, n) => {
        if (!n) return;
        if (f === s0 + n0) {
          n0 += n;
          return;
        }
        if (n0) p.drawIndexed(n0, 1, s0);
        s0 = f;
        n0 = n;
      };
      for (const c of chunks) if (vis(c, mir)) add(c.first, mir ? c.big : c.n);
      if (!mir) add(gR[0], gR[1]);
      if (n0) p.drawIndexed(n0, 1, s0);
    };
    const drawA = (p, pipe, test, clr) => {
      if (!A.ni || R.off === 'movers') return;
      p.setPipeline(pipe);
      p.setBindGroup(1, gA);
      p.setIndexBuffer(ai, 'uint32');
      let s0 = 0,
        n0 = 0;
      for (const q of A.parts) {
        const n = clr ? q.cn : q.on;
        if (!n || !test(q)) continue;
        const f = clr ? q.c0 : q.o0;
        if (f === s0 + n0) {
          n0 += n;
          continue;
        }
        if (n0) p.drawIndexed(n0, 1, s0);
        s0 = f;
        n0 = n;
      }
      if (n0) p.drawIndexed(n0, 1, s0);
    };
    const vM = (c) => !c.a.noMain && vis(c, false),
      vR = (c) => !c.a.noMain && vis(c, true);
    if (A.ni && R.off !== 'shadow' && !idleHost)
      faces.forEach((f, i) => {
        const on = !SKP.shadow && f.dyn[0];
        if (!on && !f.dirty) return;
        f.dirty = on;
        e.copyTextureToTexture({ texture: shStatic, origin: [0, 0, i] }, { texture: shT, origin: [0, 0, i] }, [
          SM,
          SM,
          1,
        ]);
        if (!on) return;
        const p = e.beginRenderPass({
          colorAttachments: [],
          depthStencilAttachment: { view: f.view, depthLoadOp: 'load', depthStoreOp: 'store' },
        });
        p.setBindGroup(0, f.g);
        drawA(p, pDA, (c) => !c.a.noShadow && near(c, f.dynR));
        p.end();
      });
    if (PX) PX.run('shadow', e);
    let p;
    if (!SKP.refl && !idleHost) {
      p = e.beginRenderPass({
        colorAttachments: [{ view: RT.rv[0], loadOp: 'clear', storeOp: 'store', clearValue: [...look.sky, 500] }],
        depthStencilAttachment: { view: RT.rd, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      p.setBindGroup(0, gR0);
      if (R.off !== 'refl') {
        drawS(p, pR, true);
        drawA(p, pRA, vR);
      }
      p.end();
      if (S.holos.length) {
        p = e.beginRenderPass({ colorAttachments: [{ view: RT.rv[0], loadOp: 'load', storeOp: 'store' }] });
        p.setPipeline(pHR);
        p.setBindGroup(0, gR0);
        p.setBindGroup(1, RT.gH);
        p.draw(3);
        p.end();
      }
      for (let i = 1; i < 6; i++) pass(e, RT.rv[i], pDown, RT.gMip[i - 1]);
    }
    if (
      bare &&
      R.off !== 'pre' &&
      !SKP.gbuffer &&
      (chunks.some((c) => vis(c, false)) || (A.ni && R.off !== 'movers' && A.parts.some((c) => c.on && vM(c))))
    )
      grow();
    p = e.beginRenderPass({
      colorAttachments: bare
        ? []
        : RT.gb.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })),
      depthStencilAttachment: { view: RT.dep, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
    });
    p.setBindGroup(0, RT.g0);
    if (R.off !== 'pre' && !SKP.gbuffer && !bare) {
      drawS(p, pPre, false);
      drawA(p, pPreA, vM);
    }
    p.end();
    if (PX) PX.run('gbuffer', e);
    if (SKP.light)
      e.beginRenderPass({
        colorAttachments: [{ view: RT.col, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      }).end();
    else if (R.off !== 'fwd') pass(e, RT.col, bare && pSky ? pSky : pF, RT.g0, RT.gG);
    if (PX) PX.run('opaque', e);
    if (PX) PX.run('afterMain', e);
    if (!SKP.glass) {
      p = e.beginRenderPass({
        colorAttachments: [{ view: RT.col, loadOp: 'load', storeOp: 'store' }],
        depthStencilAttachment: { view: RT.dep, depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      p.setBindGroup(0, RT.g0);
      if (cR[1]) {
        p.setPipeline(pC);
        p.setBindGroup(1, gS);
        p.setIndexBuffer(si, 'uint32');
        p.drawIndexed(cR[1], 1, cR[0]);
      }
      if (A.nc) drawA(p, pCA, vM, true);
      if (R.particles) {
        p.setPipeline(pRain);
        p.draw(6, 5000 + 16 * 24 + nDrip * 16);
      }
      p.end();
    }
    if (PX) PX.run('translucent', e);
    if (R.off !== 'vol' && !SKP.fog) pass(e, RT.vol, __P && __P.fog(e, RT, pV) ? null : pV, RT.g0, RT.gV);
    if (R.off !== 'comp' && !SKP.comp) pass(e, RT.comp, pComp, RT.g0, RT.gC);
    if (PX) PX.run('volume', e);
    if (__shSend && __sh.SH.cut) __sh.SH.cut(e, 5);
    const calm =
      !!blur &&
      copies &&
      MB.run === run0 &&
      PX.run === run1 &&
      !mode &&
      R.off !== 'dof' &&
      PX.passes.every(
        (r) =>
          !r.st.velocity ||
          r.q.on === false ||
          r.q.enabled === false ||
          R.off === r.name ||
          (r.st.velocity === r.q.velocity && typeof r.q.still === 'function' && r.q.still(PX.F.t) === true),
      );
    if (blur && !calm)
      MB.run(
        e,
        VP,
        PX && PX.has('velocity')
          ? (e, vel) =>
              PX.run('velocity', e, {
                color: vel,
                vw: Math.max(1, W >> 1),
                vh: Math.max(1, H >> 1),
                shutter,
                maxVel: (20 * H) / 1080,
                dt: 1 / 60,
              })
          : undefined,
      );
    if (mode && mode.hdr) {
      d.queue.submit([e.finish()]);
      return null;
    }
    if (R.off !== 'dof') pass(e, RT.dof, __P ? __P.dof(pDof) : pDof, blur && !calm ? RT.gDof : RT.gDof0);
    if (PX) PX.run('post', e);
    for (let i = 0; i < 6; i++) pass(e, RT.dn[i], pDown, RT.gDn[i]);
    for (let i = 4; i >= 0; i--) pass(e, RT.up[i], pUp, RT.gUp[i]);
    const out = ctx.getCurrentTexture();
    if (!(__P && __P.finish(e, out))) {
      pass(e, out.createView(), pFin, RT.gFin);
      if (PX) PX.run('final', e, { color: out.createView(), colorTex: out });
    }
    d.queue.submit([e.finish()]);
    return out;
  };
  R.capture = async (t, cam) => {
    const out = R.draw(t, cam),
      bpr = Math.ceil((W * 4) / 256) * 256,
      b = d.createBuffer({ size: bpr * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    const e = d.createCommandEncoder();
    e.copyTextureToBuffer({ texture: out }, { buffer: b, bytesPerRow: bpr }, [W, H]);
    d.queue.submit([e.finish()]);
    const r = new Uint8Array(await readBuf(d, b));
    b.destroy();
    const o = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) o.set(r.subarray(y * bpr, y * bpr + W * 4), y * W * 4);
    if (fmt === 'bgra8unorm')
      for (let i = 0; i < o.length; i += 4) {
        const c = o[i];
        o[i] = o[i + 2];
        o[i + 2] = c;
      }
    return o;
  };
  if (PX)
    PX.attach(R, {
      draw: R.draw,
      capture: R.capture,
      finish(view, o = {}) {
        const e = d.createCommandEncoder();
        if (o.t !== undefined || o.exposure !== undefined || o.bloom !== undefined)
          d.queue.writeBuffer(
            pB,
            0,
            new Float32Array([
              o.exposure ?? exposureAt(look, o.t ?? (PX.F ? PX.F.t : 0)),
              o.bloom ?? look.bloom,
              o.vignette ?? look.vignette,
              o.sat ?? look.sat,
            ]),
          );
        const out = ctx.getCurrentTexture();
        if (o.dof) pass(e, RT.dof, pDof, pg(view));
        else if (view !== RT.dof) PX.copy(e, view, RT.dof);
        PX.run('post', e);
        for (let i = 0; i < 6; i++) pass(e, RT.dn[i], pDown, RT.gDn[i]);
        for (let i = 4; i >= 0; i--) pass(e, RT.up[i], pUp, RT.gUp[i]);
        pass(e, out.createView(), pFin, RT.gFin);
        PX.run('final', e, { color: out.createView(), colorTex: out });
        d.queue.submit([e.finish()]);
        return out;
      },
    });
  if (SPD && SPD.ready) await SPD.ready(R);
  return R;
}
const near = (c, f) => {
  let s = 0;
  for (let k = 0; k < 3; k++) {
    const v = Math.max(c.lo[k] - f.p[k], 0, f.p[k] - c.hi[k]);
    s += v * v;
  }
  return s < f.reach * f.reach;
};

function skyCode(src) {
  const parts = [
    /struct F \{[^}]*\};/,
    /@group\(0\) @binding\(0\) var<uniform> fr: F;/,
    /fn sat\(x: f32\) -> f32 \{ return clamp\(x, 0\.0, 1\.0\); \}/,
    /fn sky\(d: vec3f\) -> vec3f \{[^}]*\}/,
    /struct Q \{[^}]*\};\n@vertex fn vq[^\n]*/,
  ].map((r) => (r.exec(src) || [])[0]);
  if (
    parts.some((p) => !p) ||
    parts[3] !== 'fn sky(d: vec3f) -> vec3f { return fr.sky.rgb * mix(1.6, 0.6, sat(d.y)); }' ||
    !src.includes(
      '@fragment fn flight(q: Q) -> @location(0) vec4f {\n  let px = vec2i(q.pos.xy); let z = textureLoad(gZ, px, 0);\n  if (z <= 0.0) { return vec4f(sky(vec3f(0, 1, 0)), 1); }',
    )
  )
    return null;
  return parts.join('\n') + '\n@fragment fn fsky(q: Q) -> @location(0) vec4f { return vec4f(sky(vec3f(0, 1, 0)), 1); }';
}

function misses(T, M, n) {
  const C = T.map(([x, y, z]) => [0, 1, 3].map((r) => M[r] * x + M[4 + r] * y + M[8 + r] * z + M[12 + r]));
  if (C.every((q) => q[2] < -0.1)) return true;
  const P = C.map((q) => (q[2] > 0.1 ? [((q[0] / q[2]) * 0.5 + 0.5) * n, (0.5 - (q[1] / q[2]) * 0.5) * n] : null));
  if (P.some((p) => !p)) return false;
  const e = 0.05,
    clear = (k) => {
      const lo = Math.min(P[0][k], P[1][k], P[2][k]) - e,
        hi = Math.max(P[0][k], P[1][k], P[2][k]) + e;
      return hi < 0 || lo > n || Math.ceil(lo - 0.5) + 0.5 > hi;
    };
  return clear(0) || clear(1);
}

function outside(M, c) {
  const m = 2,
    out = [1, 1, 1, 1, 1, 1];
  for (let i = 0; i < 8; i++) {
    const x = i & 1 ? c.hi[0] + m : c.lo[0] - m,
      y = i & 2 ? c.hi[1] + m : c.lo[1] - m,
      z = i & 4 ? c.hi[2] + m : c.lo[2] - m;
    const q = [0, 1, 2, 3].map((r) => M[r] * x + M[4 + r] * y + M[8 + r] * z + M[12 + r]);
    [q[0] < -q[3], q[0] > q[3], q[1] < -q[3], q[1] > q[3], q[2] > q[3], q[3] <= 0].forEach((o, k) => {
      if (!o) out[k] = 0;
    });
  }
  return out.some(Boolean);
}

function fireOnSet(S, EXT, look) {
  const n = 8,
    peak = Array(n).fill(0),
    at = Array(n).fill(null);
  for (let i = 0; i <= 30; i++)
    EXT.fire(i * 0.1)
      .slice(0, n)
      .forEach((f, k) => {
        const m = Math.max(...f.I);
        if (m > peak[k]) {
          peak[k] = m;
          at[k] = f;
        }
      });
  const L = [];
  for (let k = 0; k < n; k++)
    if (at[k]) {
      const get = (t) => EXT.fire(t)[k],
        I0 = at[k].I,
        g = Math.max(...I0);
      L.push({
        pos: at[k].pos,
        at: (t) => (get(t) || at[k]).pos,
        color: I0.map((x) => x / g),
        power: g / Math.PI / (look.gain.fire || 1),
        radius: at[k].r || 0.15,
        role: 'fire',
        keep: true,
        ext: true,
        anim: (t) => {
          const f = get(t);
          return f ? Math.max(...f.I) / g : 0;
        },
      });
    }
  return {
    ...S,
    lights: [...S.lights, ...L],
    emitters: S.emitters.filter(
      (e) => e.kind !== 'fire' || !L.some((l) => Math.hypot(...sub(l.pos, emitPos(e, 0))) < 3),
    ),
  };
}
