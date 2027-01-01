import { tex, shader, FULLSCREEN_VS } from '../../gpu.js';
import { drawWhole } from '../../perf/scene.js';
import * as S from './live-wgsl.js';

export const LIVE = {
  half: 0.6,
  depth: 1.6,
  gain: 3.4,
  reach: 0.6,
  direct: 0.5,
  key: 0.7,
  broad: 2.5,
  frond: 2.2,
  frondReach: 0.5,
  frondDirect: 0.35,
  self: 0.6,
  keyW: 0.2,
  ringW: 0.5,
  body: 1.6,
  leaf: 1.0,
  pad: 0.008,
  limit: 0.9,
  tilt: 0.6,
};

export const QUALITY = [0.5, 1, 0.5, 0.5, 1];
const CUTS = [0, 6, 10, 15.8, 21.4];

export const COST = [
  [0, 0.18],
  [0.5, 0.25],
  [1, 0.3],
];

const TOP = 0.5;
const clamp01 = (v) => Math.min(1, Math.max(0, v));
function urlQ() {
  try {
    const v = new URLSearchParams(location.search).get('q');
    return v != null && v !== '' && Number.isFinite(+v) ? clamp01(+v) : null;
  } catch {
    return null;
  }
}
export function levelAt(cam, t) {
  let s = cam?.shot;
  if (!(Number.isInteger(s) && s >= 0 && s < QUALITY.length)) {
    s = 0;
    while (s < CUTS.length - 1 && t >= CUTS[s + 1]) s++;
  }
  return QUALITY[s];
}
const MUL = { color: { srcFactor: 'zero', dstFactor: 'src' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const half = (h) => {
  const e = (h >> 10) & 31,
    m = h & 1023;
  return (h & 32768 ? -1 : 1) * (e ? (1 + m / 1024) * 2 ** (e - 15) : (m / 1024) * 2 ** -14);
};

function frondsOf(r, c, R) {
  const out = [];
  for (const o of r.objects) {
    if (!o.skin || !o.noGI || o.dynamic || o.j8ghost || o.j8 || !o.pl?.translucent || o.pl.transparent) continue;
    const P = o.geometry?.position;
    if (!P?.length) continue;
    const st = 3 * Math.max(1, Math.floor(P.length / 900));
    let n = 0,
      m = 0;
    for (let i = 0; i < P.length; i += st) {
      m++;
      if (Math.hypot(P[i] - c[0], P[i + 1] - c[1], P[i + 2] - c[2]) < R) n++;
    }
    if (n > m * 0.6 && o.pl.shadowPipe) out.push(o);
  }
  return out;
}

function probeLight(r, p) {
  const T = r.traced;
  if (!T?.probes || !T.P) return null;
  const { probes, P } = T,
    [nx, ny, nz] = P.dims,
    W = nx * 3,
    H = ny * 2;
  const i = p.map((v, k) =>
    Math.min(P.dims[k] - 1, Math.max(0, Math.round((v + (k === 1 ? 0.3 : 0) - P.min[k]) / P.spacing))),
  );
  const at = (s) => {
    const o = ((i[2] * H + i[1] + ((s / 3) | 0) * ny) * W + i[0] + (s % 3) * nx) * 4;
    return lum([half(probes[o]), half(probes[o + 1]), half(probes[o + 2])]);
  };
  return { mean: at(0), v: [at(1), at(2), at(3)] };
}

async function cachePass(r, cs) {
  if (!(r.traced?.tex?.length >= 2)) return null;
  try {
    const { TRACED_WGSL } = await import('../../light/traced-wgsl.js');
    const p = await cs(S.lightPass(TRACED_WGSL), 'liveLight');
    return { p, views: r.traced.tex.slice(0, 2).map((t) => t.createView()) };
  } catch {
    return null;
  }
}

function keyOf(r, L, K) {
  const sun = r.env.sunDir || [0, 1, 0];
  let v = [sun[0] * 0.5, 0.6, sun[2] * 0.5],
    aniso = 0.6;
  if (L && L.mean > 1e-3) {
    v = L.v.map((x) => x / L.mean);
    aniso = Math.min(1, Math.hypot(...v));
  }
  let k = norm([v[0], Math.max(v[1], 0) + 0.1, v[2]]);
  const h = Math.hypot(k[0], k[2]),
    hmax = Math.sqrt(1 - K.tilt * K.tilt);
  if (h > hmax) k = [(k[0] / h) * hmax, K.tilt, (k[2] / h) * hmax];
  return { dir: k, share: Math.min(0.85, K.key * (0.6 + 0.6 * aniso)) };
}

export async function installLive(engine, r, M, gain = 1) {
  const d = r.device,
    K = { ...LIVE };
  K.gain *= gain;
  K.frond *= gain;
  const cs = (code, label) =>
    d.createComputePipelineAsync({
      label,
      layout: 'auto',
      compute: { module: shader(d, code, label), entryPoint: 'main' },
    });
  const fs = (code, blend, label) => {
    const m = shader(d, FULLSCREEN_VS + code, label);
    return d.createRenderPipelineAsync({
      label,
      layout: 'auto',
      vertex: { module: m, entryPoint: 'vsFull' },
      fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba16float', blend }] },
    });
  };
  const acts = (engine.acts || engine.sim?.acts || []).filter((a) => a?.focus?.center);
  const idOf = (c) => c.map((v) => v.toFixed(2)).join();
  const [pSlab, pMip, pBounds, pTrace, pApply, lit] = await Promise.all([
    cs(S.SLAB, 'liveSlab'),
    cs(S.MIP, 'liveMip'),
    cs(S.BOUNDS, 'liveBounds'),
    fs(S.TRACE, undefined, 'liveTrace'),
    fs(S.APPLY, MUL, 'liveApply'),
    cachePass(r, cs),
  ]);
  const N = S.RES,
    TU = GPUTextureUsage,
    own = [];
  const keep = (x) => (own.push(x), x);
  const ub = (n) => keep(d.createBuffer({ size: n, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
  const depth = [0, 1, 2, 3].map(() =>
    keep(tex(d, N, N, 'depth16unorm', TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING, { label: 'live-depth' })).createView(),
  );
  const slab = keep(
    tex(d, N, N, 'rgba16float', TU.STORAGE_BINDING | TU.TEXTURE_BINDING, {
      depth: 2,
      mips: S.MIPS,
      label: 'live-slab',
    }),
  );
  const lvl = (m) => slab.createView({ dimension: '2d-array', baseMipLevel: m, mipLevelCount: 1 });
  const slabV = slab.createView({ dimension: '2d-array' });
  const samp = d.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear' });
  const view = () => {
    const b = ub(80),
      a = new Float32Array(20);
    return {
      b,
      a,
      bg: d.createBindGroup({
        layout: r.shadows.passLayout,
        entries: [
          { binding: 0, resource: { buffer: b } },
          { binding: 1, resource: r.shadows.noDepth },
        ],
      }),
    };
  };
  const vLo = view(),
    vHi = view();
  const grp = (p, res) =>
    d.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: res.map((x, binding) => ({ binding, resource: x instanceof GPUBuffer ? { buffer: x } : x })),
    });
  const uB = ub(17 * 16),
    A = new Float32Array(68);
  const info = keep(d.createBuffer({ size: 96, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }));
  const gSlab = grp(pSlab, [uB, ...depth, lvl(0), lvl(1), lvl(2), lvl(3)]),
    gMip = grp(pMip, [lvl(3), lvl(4), lvl(5), lvl(6)]),
    gBounds = grp(pBounds, [uB, slabV, info]),
    gLight = lit && grp(lit.p, [uB, info, samp, ...lit.views]);
  const fixed = urlQ();
  const L = { K, info, off: false, q: fixed ?? 1, fixed, set: null, debug: 0, sites: new Map(), T: null };
  const consumer = {
    name: 'gi',
    kind: 'gi',
    cost: COST.map((c) => c.slice()),
    weight: 1,
    min: 0,
    max: 1,
    apply(q) {
      if (Number.isFinite(+q)) L.set = clamp01(+q);
    },
  };
  (r.giConsumers ||= []).push(consumer);
  let joined = null;
  const join = () => {
    const B = engine.dense?.budget;
    if (joined || fixed != null || L.dead || typeof B?.add !== 'function') return;
    try {
      joined = L.joined = B.add({
        ...consumer,
        cost: COST.map(([q, ms]) => [q, +(ms - COST[0][1]).toFixed(3)]),
        onCut: true,
      });
    } catch (e) {
      joined = {};
      L.set = null;
      console.warn('live light keeps its own levels:', e?.message || e);
    }
  };
  r.frameHooks?.push(join);
  const siteAt = (c) => {
    const id = idOf(c);
    let s = L.sites.get(id);
    if (s) return s;
    if (L.sites.size > 16) L.sites.clear();
    const key = keyOf(r, probeLight(r, c), K),
      Z = key.dir;
    const X = norm(cross(Math.abs(Z[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1], Z)),
      Y = cross(Z, X);
    const R = K.half,
      D = K.depth,
      o = [dot(c, X) - R, dot(c, Y) - R, dot(c, Z) - D * 0.6];
    const mat = (zs, zo) => {
      const m = new Float32Array(16);
      for (let i = 0; i < 3; i++) {
        m[i * 4] = X[i] / R;
        m[i * 4 + 1] = -Y[i] / R;
        m[i * 4 + 2] = Z[i] * zs;
      }
      m[12] = -o[0] / R - 1;
      m[13] = o[1] / R + 1;
      m[14] = zo;
      m[15] = 1;
      return m;
    };
    s = { X, Y, Z, o, key, lo: mat(1 / D, -o[2] / D), hi: mat(-1 / D, 1 + o[2] / D), fronds: frondsOf(r, c, R) };
    L.sites.set(id, s);
    return s;
  };
  for (const a of acts) siteAt(a.focus.center);
  const free = () => {
    if (L.T) {
      L.T.t.destroy();
      L.T = null;
    }
  };
  const targets = () => {
    if (L.T && L.T.hdr === r.hdrTex) return L.T;
    free();
    const w = Math.ceil(r.w * TOP),
      h = Math.ceil(r.h * TOP),
      t = tex(d, w, h, 'rgba16float', TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING, { label: 'live-trace' }),
      v = t.createView();
    const [c, n, i, a] = r.gview;
    return (L.T = {
      t,
      v,
      w,
      h,
      hdr: r.hdrTex,
      trace: grp(pTrace, [uB, i, n, a, slabV, samp, info]),
      apply: grp(pApply, [uB, c, i, a, v, slabV]),
    });
  };
  if (r.hdrTex && r.w) targets();
  const draw = (enc, v, bg, objs) => {
    const p = enc.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: { view: v, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
    });
    p.setBindGroup(0, r.frameBGNoShadow);
    p.setBindGroup(3, bg);
    for (const o of objs) {
      p.setPipeline(o.pl.shadowPipe);
      p.setBindGroup(1, o.matBG);
      drawWhole(p, o);
    }
    p.end();
  };
  let cur = null;
  L.run = (enc, pc) => {
    if (L.dead || !pc.lit) return;
    const c = M.c,
      cam = M.cam,
      F = r.frameData,
      V = r.viewProj,
      t = pc.t ?? r.time ?? 0;
    const far =
      (Math.hypot(c[0] - cam.position[0], c[1] - cam.position[1], c[2] - cam.position[2]) * 2) / (F[21] * 810);
    const fade = 1 - clamp01((far - 0.005) / 0.003);
    if (fade <= 0) return;
    const s = siteAt(c);
    const fr = K.frond > 0 ? s.fronds.filter((o) => o.instCount > 0 && o.visible !== false) : [];
    if (!M.bodies.length && !fr.length) return;
    const m = K.half + 0.25;
    let a0 = 1,
      b0 = 1,
      a1 = -1,
      b1 = -1;
    for (let i = 0; i < 8; i++) {
      const x = c[0] + (i & 1 ? m : -m),
        y = c[1] + (i & 2 ? m : -m),
        z = c[2] + (i & 4 ? m : -m);
      const w = V[3] * x + V[7] * y + V[11] * z + V[15];
      if (w < 0.05) {
        a0 = b0 = -1;
        a1 = b1 = 1;
        break;
      }
      const cx = (V[0] * x + V[4] * y + V[8] * z + V[12]) / w,
        cy = (V[1] * x + V[5] * y + V[9] * z + V[13]) / w;
      a0 = Math.min(a0, cx);
      a1 = Math.max(a1, cx);
      b0 = Math.min(b0, cy);
      b1 = Math.max(b1, cy);
    }
    const px = Math.floor(clamp01(a0 * 0.5 + 0.5) * r.w),
      py = Math.floor(clamp01(0.5 - b1 * 0.5) * r.h);
    const pw = Math.ceil(clamp01(a1 * 0.5 + 0.5) * r.w) - px,
      ph = Math.ceil(clamp01(0.5 - b0 * 0.5) * r.h) - py;
    if (pw <= 0 || ph <= 0) return;
    const q = (L.q = L.fixed ?? L.set ?? levelAt(cam, t));
    const cones = 4 + 2 * Math.round(4 * q),
      steps = 2 + Math.round(2 * q),
      sc = 0.25 + (TOP - 0.25) * q;
    const T = targets();
    const tw = Math.max(1, Math.min(T.w, Math.ceil(pw * sc))),
      th = Math.max(1, Math.min(T.h, Math.ceil(ph * sc)));
    if (cur !== s) {
      cur = s;
      d.queue.writeBuffer(vLo.b, 0, s.lo);
      d.queue.writeBuffer(vHi.b, 0, s.hi);
    }
    const layers = fr.length ? 2 : 1,
      sd = r.env.sunDir || [0, 1, 0],
      tk = r.traced?.k || [1, 1, 1];
    A.set([
      ...s.X,
      s.o[0],
      ...s.Y,
      s.o[1],
      ...s.Z,
      s.o[2],
      cam.position[0],
      cam.position[1],
      cam.position[2],
      (2 * K.half) / N,
      F[0],
      F[4],
      F[8],
      1 / F[16],
      F[1],
      F[5],
      F[9],
      1 / F[21],
      -F[2],
      -F[6],
      -F[10],
      K.depth,
      K.gain,
      K.reach,
      K.direct,
      s.key.share,
      K.frond,
      K.frondReach,
      fade,
      L.debug || M.debug || 0,
      cones,
      steps,
      tw,
      th,
      px / r.w,
      py / r.h,
      (px + pw) / r.w,
      (py + ph) / r.h,
      K.keyW,
      K.ringW,
      layers,
      K.frondDirect,
      K.body,
      K.leaf,
      K.pad,
      K.limit,
      K.self,
      K.broad,
      K.key,
      K.tilt,
      c[0],
      c[1],
      c[2],
      tk[1],
      sd[0],
      sd[1],
      sd[2],
      (lum(r.sunE || [100, 100, 100]) / Math.PI) * 0.85 * tk[2] * 0.5,
      ...s.key.dir,
      s.key.share,
    ]);
    d.queue.writeBuffer(uB, 0, A);
    draw(enc, depth[0], vLo.bg, M.bodies);
    draw(enc, depth[1], vHi.bg, M.bodies);
    if (fr.length) {
      draw(enc, depth[2], vLo.bg, fr);
      draw(enc, depth[3], vHi.bg, fr);
    }
    const cp = enc.beginComputePass();
    cp.setPipeline(pSlab);
    cp.setBindGroup(0, gSlab);
    cp.dispatchWorkgroups(N / 8, N / 8, layers);
    cp.setPipeline(pMip);
    cp.setBindGroup(0, gMip);
    cp.dispatchWorkgroups(2, 2, layers);
    cp.setPipeline(pBounds);
    cp.setBindGroup(0, gBounds);
    cp.dispatchWorkgroups(1);
    if (lit) {
      cp.setPipeline(lit.p);
      cp.setBindGroup(0, gLight);
      cp.dispatchWorkgroups(1);
    }
    cp.end();
    let e = enc.beginRenderPass({
      colorAttachments: [{ view: T.v, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    });
    e.setViewport(0, 0, tw, th, 0, 1);
    e.setPipeline(pTrace);
    e.setBindGroup(0, T.trace);
    e.draw(3);
    e.end();
    e = enc.beginRenderPass({ colorAttachments: [{ view: pc.lit.v, loadOp: 'load', storeOp: 'store' }] });
    e.setPipeline(pApply);
    e.setBindGroup(0, T.apply);
    e.setScissorRect(px, py, pw, ph);
    e.draw(3);
    e.end();
  };
  L.resize = free;
  L.dispose = () => {
    if (L.dead) return;
    L.dead = true;
    try {
      joined?.remove?.();
    } catch {}
    {
      const h = r.frameHooks?.indexOf(join);
      if (h >= 0) r.frameHooks.splice(h, 1);
    }
    free();
    for (const x of own) x.destroy();
    own.length = 0;
    const i = r.giConsumers?.indexOf(consumer);
    if (i >= 0) r.giConsumers.splice(i, 1);
  };
  return L;
}
