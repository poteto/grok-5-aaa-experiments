import { SHADOW_PASS_WGSL } from '../../engine/common.js';
import { shader, vertexBuffer, indexBuffer, storageBuffer, uniformBuffer, generateMips } from '../../engine/gpu.js';
import { OPAQUE_TARGETS, DEPTH_STATE, DEPTH_FORMAT } from '../../engine/renderer.js';
import { rockWGSL } from './shade.js';
import { STRIDE, packVerts, writeInst } from './pack.js';
import { VS } from './mesh.js';

export const PARAMS = {
  quality: 1,
  warm: 0.5,
  relief: 0.65,
  selfShadow: 0.5,
  snow: 1.0,
  albedo: 1.0,
  snowSun: 1.0,
  snowSky: 1.0,
  ambient: 1.0,
  debug: 0,
  dust: 1.0,
  baked: 1.0,
  ao: 1.0,
  lichen: 1.0,
  weather: 1.0,
  lodPx: 5,
  foliate: 1,
  crust: 1,
  fill: 1.0,
  sunGain: 0.58,
};

export function createRockDraw(r, common, geo, tex, assets, insts, o = {}) {
  const dev = r.device;
  let nv = 0,
    ni = 0;
  for (const a of assets)
    for (const L of a.lods) {
      nv += L.v.length / VS;
      ni += L.i.length;
    }
  const VB = new ArrayBuffer(Math.max(1, nv) * STRIDE),
    IB = new Uint32Array(Math.max(3, ni));
  let ov = 0,
    oi = 0;
  const M = assets.map((a) => {
    const L0 = a.lods[0],
      c = L0.lo.map((v, k) => (v + L0.hi[k]) / 2),
      rad = Math.hypot(...L0.hi.map((v, k) => v - c[k]));
    return {
      c,
      rad,
      h: L0.hi.map((v, k) => v - c[k]),
      lods: a.lods.map((L) => {
        packVerts(L.v, VB, ov);
        IB.set(L.i, oi);
        const q = { first: oi, n: L.i.length, base: ov, e: L.info.e };
        ov += L.v.length / VS;
        oi += L.i.length;
        return q;
      }),
    };
  });
  const vb = vertexBuffer(dev, new Uint8Array(VB), 'rockVB'),
    ib = indexBuffer(dev, IB, 'rockIB');
  const N = tex.N,
    mips = Math.log2(N) + 1;
  const T = dev.createTexture({
    label: 'rockTex',
    size: [N, N, 4],
    format: 'rgba8unorm',
    mipLevelCount: mips,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  dev.queue.writeTexture({ texture: T }, tex.data, { bytesPerRow: N * 4, rowsPerImage: N }, [N, N, 4]);
  generateMips(dev, T);
  const items = insts.map((I, k) => {
    const m = M[I.asset],
      s = I.s ?? 1,
      c = Math.cos(I.yaw || 0),
      sn = Math.sin(I.yaw || 0);
    const ex = (Math.abs(c) * m.h[0] + Math.abs(sn) * m.h[2]) * s,
      ez = (Math.abs(sn) * m.h[0] + Math.abs(c) * m.h[2]) * s;
    return {
      k,
      m,
      s,
      rad: m.rad * s,
      ext: [ex, m.h[1] * s, ez],
      c: [I.p[0] + (m.c[0] * c + m.c[2] * sn) * s, I.p[1] + m.c[1] * s, I.p[2] + (-m.c[0] * sn + m.c[2] * c) * s],
      cast: I.cast !== false,
      loose: !!I.loose,
      keep: (k * 0.618) % 1,
    };
  });
  const src = new Float32Array(Math.max(1, insts.length) * 16);
  insts.forEach((I, k) => writeInst(src, k, I));
  const cap = Math.max(1, insts.length),
    LISTS = 5,
    buf = new Float32Array(cap * LISTS * 16);
  const sb = storageBuffer(dev, buf, 'rockInst');
  const ub = uniformBuffer(dev, 144, 'rockU'),
    U = new Float32Array(36);
  const bgl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 3, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: 3, buffer: { type: 'uniform' } },
      { binding: 2, visibility: 2, texture: { viewDimension: '2d-array' } },
    ],
  });
  const bg = dev.createBindGroup({
    layout: bgl,
    entries: [
      { binding: 0, resource: { buffer: sb } },
      { binding: 1, resource: { buffer: ub } },
      { binding: 2, resource: T.createView({ dimension: '2d-array' }) },
    ],
  });
  const mod = shader(dev, common + SHADOW_PASS_WGSL + (o.hosted || '') + rockWGSL(!!o.hosted), 'rock');
  const at = (l, off, format) => ({ shaderLocation: l, offset: off, format });
  const layout = [
    {
      arrayStride: STRIDE,
      attributes: [
        at(0, 0, 'float32x3'),
        at(1, 12, 'snorm8x4'),
        at(2, 16, 'unorm8x4'),
        at(3, 20, 'unorm8x4'),
        at(4, 24, 'unorm8x4'),
      ],
    },
  ];
  const pipe = dev.createRenderPipeline({
    label: 'rock',
    layout: r.pipelineLayout([bgl]),
    vertex: { module: mod, entryPoint: 'rkVS', buffers: layout },
    fragment: { module: mod, entryPoint: 'rkFS', targets: OPAQUE_TARGETS },
    depthStencil: DEPTH_STATE,
    primitive: { cullMode: 'back' },
  });
  const spipe = dev.createRenderPipeline({
    label: 'rockS',
    layout: r.pipelineLayout([bgl], true),
    vertex: {
      module: mod,
      entryPoint: 'rkVSS',
      buffers: [{ arrayStride: STRIDE, attributes: [at(0, 0, 'float32x3')] }],
    },
    depthStencil: {
      format: DEPTH_FORMAT,
      depthWriteEnabled: true,
      depthCompare: 'greater',
      depthBias: -1,
      depthBiasSlopeScale: -1.5,
    },
    primitive: { cullMode: 'none' },
  });
  const params = { ...PARAMS, ...(o.params || {}) };
  const planes = (m) => {
    const row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]],
      a = row(0),
      b = row(1),
      w = row(3);
    return [
      [a, 1],
      [a, -1],
      [b, 1],
      [b, -1],
    ].map(([q, s]) => {
      const p = w.map((v, i) => v + s * q[i]),
        l = Math.hypot(p[0], p[1], p[2]) || 1;
      return p.map((v) => v / l);
    });
  };
  const seen = (P, d) => {
    for (const p of P)
      if (
        p[0] * d.c[0] + p[1] * d.c[1] + p[2] * d.c[2] + p[3] <
        -(Math.abs(p[0]) * d.ext[0] + Math.abs(p[1]) * d.ext[1] + Math.abs(p[2]) * d.ext[2])
      )
        return false;
    return true;
  };
  const fill = (li, pairs) => {
    const groups = new Map();
    for (const [q, k] of pairs) {
      let g = groups.get(q);
      if (!g) groups.set(q, (g = []));
      g.push(k);
    }
    let n = 0;
    const calls = [];
    for (const [q, ks] of groups) {
      calls.push({ q, i0: li * cap + n, cnt: ks.length });
      for (const k of ks) {
        buf.set(src.subarray(k * 16, k * 16 + 16), (li * cap + n) * 16);
        n++;
      }
    }
    if (n) dev.queue.writeBuffer(sb, li * cap * 64, buf, li * cap * 16, n * 16);
    return calls;
  };
  const lists = [[], [], [], [], []],
    keys = ['', '', '', '', ''];
  const shotK = (o.shots || []).map((s) => ({
    ...s,
    reach:
      6 +
      Math.max(
        0,
        ...s.cams
          .slice(1)
          .map((c, i) => Math.hypot(c.p[0] - s.cams[i].p[0], c.p[1] - s.cams[i].p[1], c.p[2] - s.cams[i].p[2])),
      ),
    k: items.map((it) => {
      let k = 0;
      for (const c of s.cams) {
        const d = Math.max(0.1, Math.hypot(it.c[0] - c.p[0], it.c[1] - c.p[1], it.c[2] - c.p[2]) - it.rad * 0.5);
        k = Math.max(k, 1 / (2 * Math.tan(c.fov / 2)) / d);
      }
      return k;
    }),
  }));
  const shotOf = (f) => {
    const c = f.cam,
      s =
        c.shotId !== undefined
          ? shotK.find((q) => q.id === c.shotId)
          : shotK.find((q) => f.time >= q.t0 && f.time < q.t1);
    return s &&
      s.cams.some(
        (q) =>
          Math.abs(Math.log(c.fovY / q.fov)) < 0.3 &&
          Math.hypot(c.position[0] - q.p[0], c.position[1] - q.p[1], c.position[2] - q.p[2]) < s.reach,
      )
      ? s
      : null;
  };
  const stats = {
    instances: insts.length,
    assets: assets.length,
    tris: ni / 3,
    drawn: 0,
    calls: 0,
    mb: +((VB.byteLength + IB.byteLength) / 1048576).toFixed(1),
  };
  return {
    name: 'rock',
    staticShadow: true,
    params,
    stats,
    update(f) {
      const g = o.gains ? o.gains() : [1, 1, 1];
      const q = Math.min(1.5, Math.max(0.25, +params.quality || 1)),
        lo = Math.min(1, q),
        lodPx = params.lodPx / (lo * lo);
      U.set([
        ...geo.colA,
        geo.gneiss,
        ...geo.colB,
        geo.plate,
        ...geo.colC,
        params.lichen,
        ...geo.rust,
        params.weather,
        params.relief,
        lo < 0.6 ? 0 : params.selfShadow,
        params.snow,
        params.albedo,
        params.snowSun * g[0],
        params.snowSky * g[1],
        params.ambient,
        params.debug,
        params.dust,
        params.baked,
        params.ao,
        g[2] ?? 1,
        params.warm,
        (1 - lo) * 4,
        g[3] ?? 0,
        g[4] ?? 1.2,
        params.foliate,
        params.crust,
        params.fill,
        params.sunGain,
      ]);
      dev.queue.writeBuffer(ub, 0, U);
      const P = planes(f.viewProjNJ),
        cam = f.cam.position,
        pxm = (r.height || 1080) / (2 * Math.tan(f.cam.fovY / 2));
      const pairs = [],
        sk = shotOf(f);
      let tris = 0;
      for (const it of items) {
        if (!seen(P, it)) continue;
        const d = Math.max(0.1, Math.hypot(it.c[0] - cam[0], it.c[1] - cam[1], it.c[2] - cam[2]) - it.rad * 0.5),
          k = sk ? sk.k[it.k] * (r.height || 1080) : pxm / d;
        if (it.rad * k < 2.0 / lo || (it.loose && it.keep > lo)) continue;
        const L = it.m.lods;
        let l = 0;
        while (l + 1 < L.length && L[l + 1].e * it.s * k < lodPx) l++;
        pairs.push([L[l], it.k]);
        tris += L[l].n / 3;
      }
      lists[0] = fill(0, pairs);
      stats.drawn = tris;
      stats.calls = lists[0].length;
    },
    drawShadow(p, c) {
      const C = r.cascades,
        Mx = C?.mats?.[c];
      if (!Mx || c > 3) return;
      const key = Array.from(Mx).join();
      if (keys[c + 1] !== key) {
        keys[c + 1] = key;
        const P = planes(Mx),
          tx = C.texels[c],
          pairs = [];
        for (const it of items) {
          if (!it.cast || it.rad < tx * 3 || !seen(P, it)) continue;
          const L = it.m.lods;
          let l = Math.min(1, L.length - 1);
          while (l + 1 < L.length && L[l + 1].e * it.s < tx * 4) l++;
          pairs.push([L[l], it.k]);
        }
        lists[c + 1] = fill(c + 1, pairs);
      }
      if (!lists[c + 1].length) return;
      p.setPipeline(spipe);
      p.setBindGroup(2, bg);
      p.setVertexBuffer(0, vb);
      p.setIndexBuffer(ib, 'uint32');
      for (const d of lists[c + 1]) p.drawIndexed(d.q.n, d.cnt, d.q.first, d.q.base, d.i0);
    },
    drawOpaque(p) {
      if (!lists[0].length) return;
      p.setPipeline(pipe);
      p.setBindGroup(1, r.emptyBG);
      p.setBindGroup(2, bg);
      p.setVertexBuffer(0, vb);
      p.setIndexBuffer(ib, 'uint32');
      for (const d of lists[0]) p.drawIndexed(d.q.n, d.cnt, d.q.first, d.q.base, d.i0);
    },
  };
}
