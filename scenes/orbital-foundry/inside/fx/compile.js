//

import { fuser } from './fuse.js';

//
export function sharing(device, fuse) {
  const F = fuse ? fuser(device, fuse) : null;
  const seen = new Map(),
    ids = new Map(),
    methods = F ? { fxFuser: F } : {};
  const tag = (x) => {
    if (!ids.has(x)) ids.set(x, ids.size + 1);
    return x;
  };
  const key = (d) =>
    JSON.stringify(d, (k, v) =>
      v && typeof v === 'object' && ids.has(v) ? '#' + ids.get(v) : k === 'label' ? undefined : v,
    );
  const once = (name) => (d) => {
    const k = name + key(d);
    if (!seen.has(k)) seen.set(k, tag((F?.methods[name] || ((x) => device[name](x)))(d)));
    return seen.get(k);
  };
  for (const n of [
    'createBindGroupLayout',
    'createShaderModule',
    'createPipelineLayout',
    'createRenderPipelineAsync',
    'createComputePipelineAsync',
  ])
    methods[n] = once(n);
  return new Proxy(device, {
    get(t, k) {
      if (typeof k === 'string' && Object.hasOwn(methods, k)) return methods[k];
      if (k === 'fxFuser') return null;
      const v = Reflect.get(t, k, t);
      return typeof v === 'function' ? v.bind(t) : v;
    },
  });
}

//
//
export function settler(defer) {
  const jobs = [];
  return {
    settle: (p) => {
      if (!defer) return p;
      jobs.push(p);
      Promise.resolve(p).catch(() => {});
      return undefined;
    },
    ready: async () => {
      await Promise.all(jobs);
    },
  };
}

/* 
                                                                                             
                                                                                                       
                                                                                                         
                                                                                                                               
 */
export function lazyPipelines(dev) {
  const held = new Map();
  let done = false;
  const through = (o, own) =>
    new Proxy(own, {
      get(t, k) {
        if (Object.hasOwn(t, k)) return t[k];
        const v = o[k];
        return typeof v === 'function' ? v.bind(o) : v;
      },
    });
  const real = (h) => {
    const r = held.get(h);
    if (!r) return h;
    return (r.pipe ||= dev.createRenderPipeline(r.d));
  };
  const L = {
    device: new Proxy(
      {},
      {
        get(_, k) {
          if (k === 'createRenderPipelineAsync')
            return (d) => {
              if (!d.layout || d.layout === 'auto') return dev.createRenderPipelineAsync(d);
              const h = { lazy: true };
              held.set(h, { d, pipe: null, job: null });
              return Promise.resolve(h);
            };
          return dev[k];
        },
      },
    ),
    get count() {
      return held.size;
    },
    get waiting() {
      return !done && [...held.values()].some((r) => !r.pipe);
    },
    start() {
      return Promise.all(
        [...held.values()].map(
          (r) =>
            (r.job ||= dev.createRenderPipelineAsync(r.d).then((p) => {
              r.pipe ||= p;
            })),
        ),
      ).then(() => {
        done = true;
      });
    },
    encoder: (enc) =>
      through(enc, {
        beginRenderPass: (desc) => {
          const p = enc.beginRenderPass(desc);
          return through(p, { setPipeline: (h) => p.setPipeline(real(h)) });
        },
      }),
  };
  return L;
}

const idle = new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : () => idle) });
/* 
                                                                                                          
                                                                                                               
 */
export function seenOnPath(ctx, shots, draw) {
  const vp = ctx.api?.viewProj;
  if (!vp || !ctx.frameAt) return true;
  const W = 3840,
    H = 2160,
    view = { width: W, height: H, createView: () => view };
  try {
    for (const s of shots) {
      const n = Math.max(8, Math.ceil(s.duration * 10)),
        order = [n >> 1, 0, n, n >> 2, (3 * n) >> 2];
      for (let k = 1; k < n; k++) if (!order.includes(k)) order.push(k);
      for (const k of order) {
        const t = Math.min(s.t0 + (s.duration * k) / n, s.t0 + s.duration - 1e-3),
          fr = ctx.frameAt(t, s.index),
          c = fr.camera;
        const b = { r: c.right, u: c.up, f: c.forward },
          M = vp(b, c.tanHalfY * 1.25, W / H, 0.1);
        const f = {
          viewProj: M,
          camPos: c.position,
          right: c.right,
          up: c.up,
          fwd: c.forward,
          tanHalfY: c.tanHalfY,
          t,
          tPrev: t,
          frame: 0,
          width: W,
          height: H,
          hdr: view,
          depth: view,
          envTex: ctx.envTex,
          sunDir: fr.sun?.dir || [0, 1, 0],
          sunColor: fr.sun?.irradiance || [1, 1, 1],
          exposure: 6,
          reset: true,
          still: false,
          inGbuffer: true,
        };
        let drew = false;
        const enc = new Proxy(
          {},
          {
            get: (_, key) =>
              key === 'then'
                ? undefined
                : () => {
                    drew = true;
                    return idle;
                  },
          },
        );
        const g = {
          color: view,
          normal: view,
          misc: view,
          depth: view,
          motion: new Float32Array(132),
          layer: { cam: { viewProjNJ: M, prevViewProj: M, camDelta: [0, 0, 0], near: 0.1 }, reset: true, motion: view },
        };
        if (draw(enc, f, g) || drew) return true;
      }
    }
  } catch {
    return true;
  }
  return false;
}
