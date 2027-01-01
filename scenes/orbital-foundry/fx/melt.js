//
//
import {
  NS,
  HDR,
  STRIDE,
  STYLE,
  clamp,
  sstep,
  sub,
  mul,
  madd,
  len,
  norm,
  vec,
  num,
  displayK,
  ramp,
  rampLum,
  RAMP_K,
  rampTable,
  makeModel,
  evaluate,
  volumeOf,
} from './melt_model.js';
import { fusedCode, fusePipeline, FUSE_SPLASH } from './melt_fuse.js';
import { NOISE_N, NOISE_MIPS, NOISE_WGSL, MIP_WGSL, buildNoise } from './melt_noise.js';
import { shadeCode, rayCode, splashShader } from './melt_shade.js';
import { SPL } from './melt_hot.js';
import * as IRON from './melt_iron.js';
import {
  SPLASH_ROWS,
  SPLASH_VERTS,
  SPLASH_DIRS,
  SPLASH_BOUND,
  SHED_VERTS,
  burstAlive,
  shedAlive,
  makeImpacts,
  splashEnv,
  splashAlive,
  packImpact,
  splashMotion,
} from './melt_splash.js';
import { isLaunch, expandLaunch, launchTimes } from './melt_launch.js';
import { SMOOTH, MESH, makeSurface, sample, lightProbe } from './melt_surface.js';

export { launchTimes };
export const MELT_STYLES = Object.keys(STYLE);
const ALIAS = {
  a: 'slag',
  b: 'steel',
  c: 'churn',
  crust: 'slag',
  plates: 'slag',
  clean: 'steel',
  mirror: 'steel',
  marble: 'steel',
  convection: 'churn',
  lace: 'churn',
};
export const DEFAULT_STYLE = 'pour';
function pickStyle(s) {
  if (s && typeof s === 'object') s = s.melt;
  s = typeof s === 'string' ? s.toLowerCase() : '';
  return STYLE[s] ? s : ALIAS[s] || DEFAULT_STYLE;
}
const MAX_BODIES = 32,
  MAX_LIGHTS = 16;
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

function inv3(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h,
    B = f * g - d * i,
    C = d * h - e * g;
  let det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-30) det = 1e-30;
  const k = 1 / det;
  return [
    A * k,
    (c * h - b * i) * k,
    (b * f - c * e) * k,
    B * k,
    (a * i - c * g) * k,
    (c * d - a * f) * k,
    C * k,
    (b * g - a * h) * k,
    (a * e - b * d) * k,
  ];
}
function screenRect(vp, p0, ax, u, v, L, r, padX, padY) {
  let x0 = 9,
    y0 = 9,
    x1 = -9,
    y1 = -9,
    behind = 0;
  for (let e = 0; e < 2; e++)
    for (let i = 0; i < 4; i++) {
      const s = e ? L + r * 0.05 : -r * 0.05,
        a = (i & 1 ? 1 : -1) * r,
        b = (i & 2 ? 1 : -1) * r;
      const x = p0[0] + ax[0] * s + u[0] * a + v[0] * b,
        y = p0[1] + ax[1] * s + u[1] * a + v[1] * b,
        z = p0[2] + ax[2] * s + u[2] * a + v[2] * b;
      const w = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
      if (w < 1e-3) {
        behind++;
        continue;
      }
      const nx = (vp[0] * x + vp[4] * y + vp[8] * z + vp[12]) / w,
        ny = (vp[1] * x + vp[5] * y + vp[9] * z + vp[13]) / w;
      x0 = Math.min(x0, nx);
      x1 = Math.max(x1, nx);
      y0 = Math.min(y0, ny);
      y1 = Math.max(y1, ny);
    }
  if (behind === 8) return null;
  if (behind) return [-1, -1, 1, 1];
  if (x1 < -1 - padX || x0 > 1 + padX || y1 < -1 - padY || y0 > 1 + padY) return null;
  return [Math.max(-1, x0 - padX), Math.max(-1, y0 - padY), Math.min(1, x1 + padX), Math.min(1, y1 + padY)];
}

export async function createMelt(device, opts = {}) {
  const list = (opts.melts || [])
    .filter(Boolean)
    .flatMap((d) =>
      isLaunch(d) ? (IRON.isIron(pickStyle(opts.style)) ? IRON.expandJet(d, opts) : expandLaunch(d)) : [d],
    )
    .slice(0, 64);
  if (!list.length) return null;
  const style = pickStyle(opts.style),
    st = STYLE[style];
  const seed = (typeof opts.seed === 'string' ? opts.seed.length : +opts.seed) || 1;
  const unit = opts.unit > 0 && isFinite(opts.unit) ? +opts.unit : 1;
  const models = [],
    surfs = [],
    ids = new Set();
  list.forEach((d, i) => {
    let d2 = d;
    if (d.id != null && ids.has(String(d.id))) d2 = { ...d, id: d.id + '#' + i };
    ids.add(String(d2.id ?? i));
    if (d.kind === 'surface' || (!d.kind && d.surface)) {
      const s = makeSurface(d2, i, st);
      if (s) surfs.push(s);
    } else if (models.length < MAX_BODIES) models.push(makeModel(d2, i, seed, st, num(opts.duration, 10)));
  });
  if (!models.length && !surfs.length) return null;
  const U = GPUBufferUsage,
    TU = GPUTextureUsage,
    owned = [];
  const own = (r) => (owned.push(r), r);
  const gdata = new Float32Array(56);
  const impacts = st.hot ? makeImpacts(models, st) : [];
  //
  const data = new Float32Array(
    impacts.length ? (SPL + impacts.length * SPLASH_ROWS) * 4 : Math.max(4, models.length * STRIDE * 4),
  );
  const live = [];
  const ubuf = own(device.createBuffer({ size: gdata.byteLength, usage: U.UNIFORM | U.COPY_DST }));
  const dbuf = own(device.createBuffer({ size: data.byteLength, usage: U.STORAGE | U.COPY_DST }));
  const dbufG = own(device.createBuffer({ size: data.byteLength, usage: U.STORAGE | U.COPY_DST })); //
  const table = rampTable();
  const rbuf = own(device.createBuffer({ size: table.byteLength, usage: U.STORAGE | U.COPY_DST }));
  device.queue.writeBuffer(rbuf, 0, table);
  const keep = opts.shared,
    had = keep?.noises;
  const noises =
    had ||
    [0, 1].map(() =>
      (keep ? (r) => r : own)(
        device.createTexture({
          size: [NOISE_N, NOISE_N, NOISE_N],
          mipLevelCount: NOISE_MIPS,
          dimension: '3d',
          format: 'rgba8unorm',
          usage: TU.TEXTURE_BINDING | TU.STORAGE_BINDING | TU.COPY_DST,
        }),
      ),
    );
  if (keep) keep.noises = noises;
  const [noiseView, cellView] = noises.map((n) => n.createView());
  const fbEnv = own(
    device.createTexture({ size: [1, 1], format: 'rgba16float', usage: TU.TEXTURE_BINDING | TU.COPY_DST }),
  );
  const fbDepth = own(
    device.createTexture({ size: [1, 1], format: 'r32float', usage: TU.TEXTURE_BINDING | TU.COPY_DST }),
  );
  device.queue.writeTexture({ texture: fbDepth }, new Float32Array([1e9]), {}, [1, 1]);
  const envS = device.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'clamp-to-edge',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
  });
  const repS = device.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    addressModeW: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
  });
  const vis = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: vis, buffer: { type: 'uniform' } },
      { binding: 1, visibility: vis, texture: { sampleType: 'unfilterable-float' } },
      { binding: 2, visibility: vis, texture: { sampleType: 'float' } },
      { binding: 3, visibility: vis, sampler: {} },
      { binding: 4, visibility: vis, texture: { sampleType: 'float', viewDimension: '3d' } },
      { binding: 5, visibility: vis, sampler: {} },
      { binding: 6, visibility: vis, buffer: { type: 'read-only-storage' } },
      { binding: 7, visibility: vis, buffer: { type: 'read-only-storage' } },
      { binding: 8, visibility: vis, texture: { sampleType: 'float', viewDimension: '3d' } },
    ],
  });
  const mod = (code, label) => device.createShaderModule({ code, label });
  const cpipe = (code, entry, label) =>
    device.createComputePipelineAsync({
      label,
      layout: 'auto',
      compute: { module: mod(code, label), entryPoint: entry },
    });
  const blend = {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'zero', dstFactor: 'one' },
  };
  const motions = [],
    hot = st.hot;
  const GT = [{ format: 'rgba16float' }, { format: 'rgba16float' }, { format: 'rgba16float' }];
  const ds = { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' };
  const base = shadeCode(style);
  //
  const noiseJob = had
    ? keep.job
    : (async () => {
        if (await buildNoise(device, noises)) return;
        const [gn, mp] = await Promise.all([
          cpipe(NOISE_WGSL, 'main', 'melt-noise'),
          cpipe(MIP_WGSL, 'main', 'melt-mip'),
        ]);
        const enc = device.createCommandEncoder(),
          cp = enc.beginComputePass();
        const mv = (l, i = 0) => noises[i].createView({ dimension: '3d', baseMipLevel: l, mipLevelCount: 1 });
        cp.setPipeline(gn);
        cp.setBindGroup(
          0,
          device.createBindGroup({
            layout: gn.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: mv(0) },
              { binding: 1, resource: mv(0, 1) },
            ],
          }),
        );
        cp.dispatchWorkgroups(NOISE_N / 4, NOISE_N / 4, NOISE_N / 4);
        cp.setPipeline(mp);
        for (let i = 0; i < 2; i++)
          for (let l = 1; l < NOISE_MIPS; l++) {
            cp.setBindGroup(
              0,
              device.createBindGroup({
                layout: mp.getBindGroupLayout(0),
                entries: [
                  { binding: 0, resource: mv(l - 1, i) },
                  { binding: 1, resource: mv(l, i) },
                ],
              }),
            );
            const k = Math.ceil((NOISE_N >> l) / 4);
            cp.dispatchWorkgroups(k, k, k);
          }
        cp.end();
        device.queue.submit([enc.finish()]);
      })();
  if (keep) keep.job = noiseJob;
  let pRay, gRay, pMesh, gMesh, cSmooth, bgl1, pSpl, gSpl;
  const jobs = [noiseJob];
  //
  const fused = opts.layer && opts.only === 'geometry' && models.length && !surfs.length ? fusedCode(style) : null;
  let FZ = null;
  if (fused)
    jobs.push(
      fusePipeline(device, fused, bgl, ds).then((x) => {
        FZ = x;
        own(x.buf);
        gRay = x.pipe;
      }),
    );
  if (st.hot && models.length && !fused)
    jobs.push(
      (async () => {
        const m = mod(splashShader(style), 'melt-splash'),
          layout = device.createPipelineLayout({ bindGroupLayouts: [bgl] });
        const vertex = { module: m, entryPoint: 'svs' },
          primitive = { topology: 'triangle-list', cullMode: 'none' };
        [pSpl, gSpl] = await Promise.all([
          opts.only === 'geometry'
            ? null
            : device.createRenderPipelineAsync({
                label: 'melt-splash',
                layout,
                vertex,
                primitive,
                depthStencil: ds,
                fragment: { module: m, entryPoint: 'sfs', targets: [{ format: 'rgba16float', blend }] },
              }),
          opts.only === 'forward'
            ? null
            : device.createRenderPipelineAsync({
                label: 'melt-splash-g',
                layout,
                vertex,
                primitive,
                depthStencil: ds,
                fragment: { module: m, entryPoint: 'sgs', targets: GT },
              }),
        ]);
      })(),
    );
  if (models.length && !fused)
    jobs.push(
      (async () => {
        const m = mod(base + rayCode(style), 'melt-ray'),
          layout = device.createPipelineLayout({ bindGroupLayouts: [bgl] });
        const vertex = { module: m, entryPoint: 'vs' };
        //
        [pRay, gRay] = await Promise.all([
          opts.only === 'geometry'
            ? null
            : device.createRenderPipelineAsync({
                label: 'melt',
                layout,
                vertex,
                fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba16float', blend }] },
              }),
          opts.only === 'forward'
            ? null
            : device.createRenderPipelineAsync({
                label: 'melt-g',
                layout,
                vertex,
                fragment: { module: m, entryPoint: 'gs', targets: GT },
                depthStencil: ds,
              }),
        ]);
      })(),
    );
  if (surfs.length)
    jobs.push(
      (async () => {
        bgl1 = device.createBindGroupLayout({
          entries: [
            { binding: 0, visibility: vis, buffer: { type: 'uniform' } },
            { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
          ],
        });
        const m = mod(base + MESH, 'melt-mesh'),
          layout = device.createPipelineLayout({ bindGroupLayouts: [bgl, bgl1] });
        const vertex = { module: m, entryPoint: 'mvs' },
          primitive = { topology: 'triangle-list', cullMode: 'none' };
        [pMesh, gMesh, cSmooth] = await Promise.all([
          opts.only === 'geometry'
            ? null
            : device.createRenderPipelineAsync({
                label: 'melt-mesh',
                layout,
                vertex,
                primitive,
                depthStencil: ds,
                fragment: { module: m, entryPoint: 'mfs', targets: [{ format: 'rgba16float', blend }] },
              }),
          opts.only === 'forward'
            ? null
            : device.createRenderPipelineAsync({
                label: 'melt-mesh-g',
                layout,
                vertex,
                primitive,
                depthStencil: ds,
                fragment: { module: m, entryPoint: 'mgs', targets: GT },
              }),
          cpipe(SMOOTH, 'relax', 'melt-relax'),
        ]);
      })(),
    );
  await Promise.all(jobs);
  for (const S of surfs) {
    const n = (S.ncap = S.N);
    S.u = new Float32Array(28);
    S.ui = new Uint32Array(S.u.buffer);
    S.ub = own(device.createBuffer({ size: 112, usage: U.UNIFORM | U.COPY_DST }));
    S.vb = own(device.createBuffer({ size: n * 12 * 4, usage: U.STORAGE | U.COPY_DST }));
    S.ib = own(device.createBuffer({ size: Math.max(4, S.idx.byteLength), usage: U.INDEX | U.COPY_DST }));
    device.queue.writeBuffer(S.ib, 0, S.idx);
    device.queue.writeBuffer(S.vb, n * 9 * 4, new Float32Array(n).fill(S.T0));
    device.queue.writeBuffer(S.vb, n * 11 * 4, new Float32Array(n).fill(1));
    S.bg = device.createBindGroup({
      layout: bgl1,
      entries: [
        { binding: 0, resource: { buffer: S.ub } },
        { binding: 1, resource: { buffer: S.vb } },
      ],
    });
    if (S.grid) {
      S.nb = own(device.createBuffer({ size: n * 12, usage: U.STORAGE | U.COPY_DST }));
      S.cg = device.createBindGroup({
        layout: cSmooth.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: S.ub } },
          { binding: 1, resource: { buffer: S.nb } },
          { binding: 2, resource: { buffer: S.vb, offset: 0, size: n * 12 } },
        ],
      });
    }
  }
  const view = (t, o) => (t.createView ? t.createView(o || {}) : t);
  let cache = new Map();
  function bind(depth, env, geo) {
    const key = depth;
    let c = cache.get(key);
    if (c && c.env === env) return c.bg;
    if (cache.size > 6) cache.clear();
    const bg = device.createBindGroup({
      layout: bgl,
      entries: [
        { binding: 0, resource: { buffer: ubuf } },
        { binding: 1, resource: view(depth, { dimension: '2d', mipLevelCount: 1 }) },
        { binding: 2, resource: view(env) },
        { binding: 3, resource: envS },
        { binding: 4, resource: noiseView },
        { binding: 5, resource: repS },
        { binding: 6, resource: { buffer: rbuf } },
        { binding: 7, resource: { buffer: geo ? dbufG : dbuf } },
        { binding: 8, resource: cellView },
      ],
    });
    cache.set(key, { env, bg });
    return bg;
  }
  let zbuf = null,
    zview = null,
    zw = 0,
    zh = 0,
    disposed = false;
  function prepare(f, W, H) {
    const t = +f.t || 0,
      cam = vec(f.camPos, [0, 0, 0]),
      right = vec(f.right, [1, 0, 0]),
      up = vec(f.up, [0, 1, 0]),
      fwd = vec(f.fwd, [0, 0, -1]),
      vp = f.viewProj;
    const row = (r) => [right, up, fwd].map((b) => vp[r] * b[0] + vp[r + 4] * b[1] + vp[r + 8] * b[2]);
    const r1 = row(1),
      r3 = row(3),
      im = inv3([...row(0), ...r1, ...r3]);
    const th = f.tanHalfY > 0 ? f.tanHalfY : Math.abs(r3[2] / r1[1]) || 0.36,
      pa = (2 * th) / H;
    gdata.set(vp, 0);
    gdata.set(
      [
        ...right,
        0,
        ...up,
        f.exposure > 0 ? Math.pow(Math.min(Math.max(6 / f.exposure, 0.25), 4), 0.85) : 1,
        ...fwd,
        pa,
        W,
        H,
        1 / W,
        1 / H,
        im[0],
        im[1],
        im[2],
        0,
        im[3],
        im[4],
        im[5],
        0,
        im[6],
        im[7],
        im[8],
        0,
        ...norm(vec(f.sunDir, [0, 1, 0])),
        unit,
        ...vec(f.sunColor, [0, 0, 0]),
        0,
      ],
      16,
    );
    device.queue.writeBuffer(ubuf, 0, gdata);
    const dt = f.tPrev != null ? t - f.tPrev : 0;
    return { t, cam, vp, pa, W, H, fwd, dt: dt > 0 && dt < 0.25 ? dt : 0 };
  }
  function packBodies(F, geo) {
    const vis = [];
    for (const M of models) {
      const S0 = evaluate(M, F.t, false);
      if (S0.vis <= 0.002 || S0.pres <= 0.002) continue;
      const R = M.R,
        isS = M.kind === 'stream';
      const o = sub(S0.o, F.cam);
      const ext = isS ? (M.rmax + 0.3) * R : S0.bound * R,
        xa = (isS ? S0.xa : S0.x0) * R,
        xb = (isS ? S0.xb : S0.x1) * R;
      const mid = madd(o, S0.ax, (xa + xb) / 2),
        dist = len(mid);
      //
      const near = isS ? nearest(o, S0.ax, xa, xb) : dist;
      const fpx = (Math.max(near, 1e-3) * F.pa) / R;
      if (fpx > 6) continue;
      const infl = geo ? Math.max(0, fpx * 0.6 - 0.3) : Math.max(0, fpx * 0.5 - 0.15);
      const skirt = fpx * 0.3 * sstep(0.1, 1.0, fpx);
      const rect = screenRect(
        F.vp,
        madd(o, S0.ax, xa),
        S0.ax,
        S0.ux,
        S0.uy,
        xb - xa,
        ext + (infl + 2 * fpx) * R,
        4 / F.W,
        4 / F.H,
      );
      if (!rect) continue;
      vis.push({ M, dist, infl, skirt, fpx, rect });
    }
    vis.sort((a, b) => b.dist - a.dist);
    live.length = 0;
    for (const sp of impacts) {
      sp.row = 0;
      const o = (sp.o = (SPL + sp.index * SPLASH_ROWS) * 4);
      if (sp.jet) {
        sp.main = sp.peel = IRON.jetAlive(sp, F.t) && IRON.packJetImpact(sp, F, data, o, evaluate);
        if (sp.main) live.push(sp);
        continue;
      }
      if (F.t <= sp.tc && !shedAlive(sp, F.t)) continue;
      const ok = packImpact(sp, F, data, o);
      if (F.t > sp.tc) sp.row = o / 4;
      if (!ok || !splashAlive(sp, F.t)) continue;
      const c = [data[o], data[o + 1], data[o + 2]],
        rr = SPLASH_BOUND * sp.S.R,
        R = sp.S.R;
      sp.main =
        burstAlive(sp, F.t) &&
        (len(c) * F.pa) / R <= 3 &&
        !!screenRect(F.vp, madd(c, sp.N, -R), sp.N, sp.u, sp.v, rr, rr, 0, 0);
      sp.peel =
        shedAlive(sp, F.t) &&
        (len(c) * F.pa) / R <= 3 &&
        !!screenRect(
          F.vp,
          [...data.subarray(o + 32, o + 35)],
          sp.S.S.ax,
          sp.S.S.ux,
          sp.S.S.uy,
          sp.S.S.L * R,
          4 * R,
          0,
          0,
        );
      if (sp.main || sp.peel) live.push(sp);
    }
    if (geo) motions.length = 0;
    vis.forEach((v, i) => {
      const M = v.M,
        S = evaluate(M, F.t, true),
        o = i * STRIDE * 4,
        isS = M.kind === 'stream';
      if (geo) {
        //
        const dt = F.dt;
        let mv = [0, 0, 0];
        if (dt > 0) {
          mv = sub(S.o, evaluate(M, F.t - dt, false).o);
          if (isS) mv = madd(mv, S.ax, M.U * dt);
        }
        motions.push([mv[0], mv[1], mv[2], displayK(M.K(F.t))]);
      }
      const g1 = 1 + (isS ? 1.05 : 1) * (v.infl + v.skirt),
        grow = isS ? g1 : g1 * g1;
      const cov = geo ? 1 : clamp(1 / grow, 0.02, 1) * (1 - sstep(4, 6, v.fpx));
      //
      const coolK = S.I < 1 ? 300 * (1 - S.I) : 0,
        gain =
          S.I < 1
            ? (Math.min(3, S.I / Math.max(isS ? S.size : S.size * S.size, 0.1)) * rampLum(2000)) / rampLum(2000 - coolK)
            : S.I;
      data.set(
        [
          ...sub(S.o, F.cam),
          M.R,
          ...S.ax,
          S.x0,
          ...S.ux,
          S.x1,
          ...S.uy,
          S.bound + 3 * v.fpx,
          ...v.rect,
          isS ? 1 : 0,
          gain,
          v.infl,
          cov,
          S.clock,
          M.swirl ? M.swirl * 8 : 0,
          S.inst,
          0,
        ],
        o,
      );
      if (isS) {
        if (coolK) {
          data.set(S.prof, o + HDR * 4);
          for (let k = 0; k < NS; k++) data[o + HDR * 4 + k * 12 + 7] -= coolK;
        } else data.set(S.prof, o + HDR * 4);
        data.set([...M.off, style === 'steel' ? 2.5 : 2], o + 60);
      } else {
        const m = S.modes,
          ms = Math.sqrt(S.B);
        data.set(
          [
            S.A,
            S.B,
            S.bendY,
            S.bendZ,
            m[0],
            m[1],
            m[2],
            S.Tb - coolK,
            m[3],
            m[4],
            m[5],
            m[6],
            m[7],
            m[8],
            m[9],
            m[10],
            S.crust,
            S.strain,
            S.agit,
            Math.sqrt(S.A / S.B),
            ...S.rot[0],
            ms / Math.sqrt(S.size),
            ...S.rot[1],
            0,
            ...S.rot[2],
            0,
            ...M.off,
            1,
          ],
          o + 28,
        );
      }
      if (st.hot) {
        data[o + 27] = M.hit?.row || 0;
        if (isS) data.set([S.split ?? -1e9, (S.bound0 || 0) + 3 * v.fpx, 0, 0], o + 28);
        else {
          const A = M.pool ? S.lobe : 0,
            w = S.lobeT || 0,
            l = (k, a) => [k * A * Math.cos(a), k * A * Math.sin(a)];
          data.set(
            [...l(0.6, M.ph[1] + 0.9 * Math.sin(w * 0.9)), ...l(0.45, M.ph[3] + 1.2 * Math.sin(w * 1.37 + 1))],
            o + HDR * 4,
          );
        }
        if (isS && S.throat < 1) data[o + 21] *= S.throat;
      }
    });
    if (st.hot?.jet) vis.forEach((v, i) => IRON.packJet(v.M, v.M.S, data, i * STRIDE * 4));
    if (st.hot) {
      if (geo)
        for (const sp of live) {
          if (motions.length + 1 + SPLASH_DIRS > MAX_BODIES) break;
          const o = sp.o,
            K = data[o + 20];
          data[o + 25] = motions.length + 2;
          motions.push([...splashMotion(sp, F, -1), K]);
          if (sp.jet) {
            if (motions.length + 1 < MAX_BODIES) {
              data[o + 26] = motions.length + 2;
              motions.push([...mul(sp.S.S.ax, 0.8 * sp.S.U * F.dt), K]);
            }
            continue;
          }
          if (sp.peel && motions.length + 1 + SPLASH_DIRS < MAX_BODIES) {
            data[o + 26] = motions.length + 2;
            motions.push([...mul(sp.S.S.ax, 0.8 * sp.S.U * F.dt), K]);
          }
          data[o + 27] = motions.length + 2;
          for (let k = 0; k < SPLASH_DIRS; k++) motions.push([...splashMotion(sp, F, k), K]);
        }
      if (impacts.length && (vis.length || live.length))
        device.queue.writeBuffer(geo ? dbufG : dbuf, SPL * 16, data, SPL * 4, impacts.length * SPLASH_ROWS * 4);
    }
    if (vis.length) device.queue.writeBuffer(geo ? dbufG : dbuf, 0, data, 0, vis.length * STRIDE * 4);
    return vis.length;
  }
  function nearest(o, ax, a, b) {
    const s = clamp(-(o[0] * ax[0] + o[1] * ax[1] + o[2] * ax[2]), a, b);
    return len(madd(o, ax, s));
  }
  function packSurfs(enc, F) {
    const out = [];
    let cp = null;
    for (const S of surfs) {
      const I = clamp(S.I(F.t), 0, 8);
      if (I <= 0.005) continue;
      const m = sample(S, F.t);
      if (!m || m.visible === false) continue;
      const n = S.ncap,
        cnt = Math.min(n, m.count || n),
        q = device.queue;
      const org = sub(S.off(F.t), F.cam);
      S.u.set(
        [
          ...org,
          S.scale,
          ...S.ax,
          S.scale / S.R,
          ...S.ux,
          S.T0,
          ...S.uy,
          S.seed,
          displayK(S.K(F.t)),
          2.2,
          S.R,
          Math.min(I, 4),
          S.meta.hasPool ? (style === 'steel' ? 1.5 : 1.2) : style === 'steel' ? 2 : 1.6,
          S.crustK,
          S.crustB,
          F.t * S.pace,
        ],
        0,
      );
      S.ui.set([S.grid ? S.grid[0] : 1, S.grid ? S.grid[1] : 1, S.grid && S.grid[0] > 36 ? 2 : 1, n], 24);
      q.writeBuffer(S.ub, 0, S.u);
      out.push(S);
      if (S.upT === F.t) continue;
      S.upT = F.t;
      const up = (arr, off, k, buf = S.vb) => {
        if (arr && arr.length >= cnt * k) q.writeBuffer(buf, off * n * 4, arr.buffer, arr.byteOffset, cnt * k * 4);
      };
      up(m.positions, 3, 3);
      up(m.flow || m.positions, 6, 3);
      up(m.temp, 9, 1);
      up(m.coverage || m.crust, 10, 1);
      up(m.strain, 11, 1);
      if (S.grid && S.N === cnt) {
        up(m.normals, 0, 3, S.nb);
        if (!cp) {
          cp = enc.beginComputePass();
          cp.setPipeline(cSmooth);
        }
        cp.setBindGroup(0, S.cg);
        cp.dispatchWorkgroups(Math.ceil(n / 64));
      } else up(m.normals, 0, 3);
    }
    if (cp) cp.end();
    return out;
  }
  function drawSplash(pass, pipe) {
    if (!live.length) return;
    pass.setPipeline(pipe);
    for (const sp of live) {
      if (sp.jet) {
        pass.draw(IRON.IRON_VERTS, 1, 0, sp.index + (FZ ? FUSE_SPLASH : 0));
        continue;
      }
      const n0 = sp.main ? SPLASH_VERTS : 0;
      pass.draw(n0 + (sp.peel ? SHED_VERTS : 0), 1, SPLASH_VERTS - n0, sp.index + (FZ ? FUSE_SPLASH : 0));
    }
  }
  function drawSurfs(pass, L, pipe) {
    pass.setPipeline(pipe);
    for (const S of L) {
      pass.setBindGroup(1, S.bg);
      pass.setIndexBuffer(S.ib, 'uint32');
      pass.drawIndexed(S.idx.length);
    }
  }
  function encode(encoder, f) {
    if (disposed || opts.only === 'geometry' || !f || !f.hdr || !f.depth || f.inGbuffer || !f.viewProj) return;
    const W = f.width || f.hdr.width,
      H = f.height || f.hdr.height;
    const F = prepare(f, W, H),
      n = packBodies(F, false),
      L = packSurfs(encoder, F);
    if (!n && !L.length && !live.length) return;
    const bg = bind(f.depth, f.envTex || fbEnv),
      target = view(f.hdr);
    if (n) {
      const p = encoder.beginRenderPass({
        label: 'melt',
        colorAttachments: [{ view: target, loadOp: 'load', storeOp: 'store' }],
      });
      p.setBindGroup(0, bg);
      p.setPipeline(pRay);
      p.draw(6, n);
      p.end();
    }
    if (L.length || live.length) {
      const zwid = f.hdr.width || W,
        zhei = f.hdr.height || H;
      if (zwid !== zw || zhei !== zh) {
        if (zbuf) zbuf.destroy();
        zw = zwid;
        zh = zhei;
        zbuf = device.createTexture({ size: [zw, zh], format: 'depth32float', usage: TU.RENDER_ATTACHMENT });
        zview = zbuf.createView();
      }
      const p = encoder.beginRenderPass({
        label: 'melt-mesh',
        colorAttachments: [{ view: target, loadOp: 'load', storeOp: 'store' }],
        depthStencilAttachment: { view: zview, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' },
      });
      p.setBindGroup(0, bg);
      if (L.length) drawSurfs(p, L, pMesh);
      drawSplash(p, pSpl);
      p.end();
    }
  }
  function geometry(encoder, f, g) {
    if (disposed || opts.only === 'forward' || !f || !g || !g.color || !g.depth || !f.viewProj) return;
    const W = f.width || g.color.width,
      H = f.height || g.color.height;
    const F = prepare(f, W, H),
      n = packBodies(F, true),
      L = packSurfs(encoder, F);
    if (!n && !L.length && !live.length) return false;
    if (g.motion) {
      g.motion.set([0, 0, 0, L.length ? displayK(L[0].K(F.t)) : 1950], 0);
      for (let i = 0; i < motions.length; i++) g.motion.set(motions[i], (i + 1) * 4);
    }
    const p = encoder.beginRenderPass({
      label: 'melt-g',
      colorAttachments: (FZ ? [g.color, g.normal, g.misc, g.layer.motion] : [g.color, g.normal, g.misc]).map((v) => ({
        view: view(v),
        loadOp: g.motion ? 'clear' : 'load',
        clearValue: [0, 0, 0, 0],
        storeOp: 'store',
      })),
      depthStencilAttachment: {
        view: view(g.depth),
        depthLoadOp: g.motion ? 'clear' : 'load',
        depthClearValue: 0,
        depthStoreOp: 'store',
      },
    });
    p.setBindGroup(0, bind(fbDepth, f.envTex || fbEnv, true));
    if (FZ) {
      FZ.set(p, g.layer, g.motion);
      gSpl = gRay;
    }
    if (n) {
      p.setPipeline(gRay);
      p.draw(6, n);
    }
    if (L.length) drawSurfs(p, L, gMesh);
    drawSplash(p, gSpl);
    p.end();
    return true;
  }
  //
  //
  const KS = (1800 / 840) * st.light,
    KB = 5.5 * st.light * num(opts.bodyLight, 1);
  const lightCol = (T, k) => {
    const r = ramp(T - 120),
      l = Math.max(lum(r), 1e-6);
    const ref = RAMP_K * 0.6;
    return mul(r, (k * Math.sqrt(Math.min(l / ref, 6))) / l);
  };
  function mk(id, pos, end, T, area, k, R, extra) {
    if (hot) {
      //
      //
      let c = lightCol(T, area * k * extra * hot.spill);
      const I = lum(c);
      if (!(I > 1e-6)) return null;
      c = c.map((v) => Math.max(0, I + (v - I) * 0.85));
      const l = {
        id,
        kind: 'melt',
        pos,
        color: mul(c, unit),
        radius: R * Math.sqrt(hot.spill),
        range: Math.min(Math.sqrt(I / 0.01), hot.reach * R),
        priority: I * unit,
      };
      if (end) l.end = end;
      return l;
    }
    const c = lightCol(T, area * k * extra);
    const I = lum(c);
    if (!(I > 1e-6)) return null;
    const l = { id, kind: 'melt', pos, color: mul(c, unit), radius: R, range: Math.sqrt(I / 0.01), priority: I * unit };
    if (end) l.end = end;
    return l;
  }
  const slow = (M, t) => 1 + 0.05 * Math.sin(t * 0.9 * M.pace + M.ph[0]) + 0.03 * Math.sin(t * 1.7 * M.pace + M.ph[1]);
  function lights(t) {
    t = +t || 0;
    if (disposed) return [];
    const out = hot?.jet ? IRON.jetLights(models, t, mk, KS, evaluate) : [],
      push = (l) => l && out.push(l);
    const per = models.length + surfs.length > 6 ? 1 : models.length + surfs.length > 4 ? 2 : 3;
    for (const M of models) {
      if (hot?.jet && IRON.jetted(M)) continue;
      const S = evaluate(M, t, false);
      if (S.I <= 0.002 || S.vis <= 0.002) continue;
      const ex = Math.min(S.I, 4) * M.lightGain * slow(M, t),
        R = M.R;
      if (M.kind === 'stream') {
        const L = S.L,
          n = Math.min(per, L > 14 ? 3 : L > 6 ? 2 : 1);
        for (let k = 0; k < n; k++) {
          const a = (L * k) / n,
            b = (L * (k + 1)) / n,
            lo = clamp(hot ? S.xLit : S.xa, a, b),
            hi = clamp(S.xb, a, b),
            fill = (hi - lo) / (b - a);
          if (fill <= 0.001) continue;
          const f = (k + 0.5) / n,
            T = S.T + M.cool * (0.35 - f);
          const ins = (hi - lo) * 0.08;
          push(
            mk(
              `${M.id}:l${k}`,
              madd(S.o, S.ax, (lo + ins) * R),
              madd(S.o, S.ax, (hi - ins) * R),
              T - 60 * f,
              2 * R * (hi - lo) * R,
              KS * (1.3 - 0.6 * f),
              R,
              ex * S.vis,
            ),
          );
        }
      } else {
        const half = Math.max(0, S.A - S.B) * R,
          area = (Math.PI * S.A * S.B * R * R) / (S.size * S.size);
        const id = `${M.id}:l0`;
        if (M.pool) {
          //
          const Q = M.Q,
            g = sstep(0, 0.5, t - M.pool.t) * Math.min(1, 0.35 + Q.fill);
          const rb = Math.max(S.B / Math.max(S.size, 0.05), 0.5) * R;
          if (M.hit) {
            //
            const E = splashEnv(M.hit, t);
            push(
              mk(
                id,
                madd(M.c(t), S.ax, -0.5 * R),
                undefined,
                S.Tb,
                Math.PI * rb * rb,
                KB * 0.35,
                0.8 * rb,
                ex * (g + 0.35 * E.burst),
              ),
            );
            continue;
          }
          push(mk(id, madd(M.c(t), S.ax, -0.5 * R), undefined, S.Tb, Math.PI * rb * rb, KB * 0.35, 0.8 * rb, ex * g));
          continue;
        }
        push(
          mk(
            id,
            madd(S.o, S.ax, -half),
            half > 0.05 * R ? madd(S.o, S.ax, half) : undefined,
            S.Tb,
            area,
            KB,
            R * S.B,
            ex,
          ),
        );
      }
    }
    for (const S of surfs) {
      const I = clamp(S.I(t), 0, 4);
      if (I <= 0.005) continue;
      const P = lightProbe(S, t);
      if (P.fill <= 0.002) continue;
      const off = S.off(t),
        A = madd(off, P.a, S.scale),
        B = madd(off, P.b, S.scale);
      const span = Math.max(len(sub(B, A)), S.R * 2);
      push(
        mk(
          `${S.id}:l0`,
          A,
          B,
          displayK(S.K(t)) + (P.T - S.T0),
          2 * S.R * span,
          KS * 1.3,
          S.R,
          I * S.lightGain * sstep(0, 0.15, P.fill),
        ),
      );
    }
    if (out.length > MAX_LIGHTS) {
      out.sort((a, b) => b.priority - a.priority);
      out.length = MAX_LIGHTS;
    }
    return out;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    owned.forEach((r) => r.destroy());
    if (zbuf) zbuf.destroy();
    cache.clear();
  }
  return {
    models,
    evaluate,
    encode,
    geometry,
    lights,
    dispose,
    reset() {
      for (const S of surfs) S.upT = NaN;
    },
    style,
    volume: (i, t) => {
      const M = typeof i === 'number' ? models[i] : models.find((m) => m.id === i);
      return M ? volumeOf(M, t) : 0;
    },
  };
}

//
createMelt.canLayer = (style, melts) =>
  !melts.some((d) => d && (d.kind === 'surface' || (!d.kind && d.surface))) && !!fusedCode(pickStyle(style));
