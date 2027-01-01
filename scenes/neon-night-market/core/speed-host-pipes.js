import { openReuse, native, watchPipes } from './speed-host-reuse.js';

const isObj = (v) => v !== null && typeof v === 'object';

function quiet(d, f) {
  d.pushErrorScope('validation');
  try {
    return f();
  } finally {
    d.popErrorScope().catch(() => {});
  }
}

function primer(d) {
  const made = [],
    cache = new Map(),
    groups = new Map();
  const keep = (o) => {
    made.push(o);
    return o;
  };
  const once = (k, f) => {
    let v = cache.get(k);
    if (!v) cache.set(k, (v = f()));
    return v;
  };
  const buffer = (type, size) => {
    const n = Math.max(65536, Math.ceil((size || 0) / 256) * 256);
    if (n > 1 << 24) throw new Error('large');
    if (type === 'storage') return keep(d.createBuffer({ size: n, usage: 128 }));
    return once(type + n, () => keep(d.createBuffer({ size: n, usage: type === 'uniform' ? 64 : 128 })));
  };
  const dimOf = (dim) => (dim === '3d' ? '3d' : dim === '1d' ? '1d' : '2d');
  const tex = (t) => {
    const st = t.sampleType || 'float',
      dim = t.viewDimension || '2d',
      ms = !!t.multisampled;
    return once(`t${st}${dim}${ms}`, () => {
      const format =
        st === 'depth' ? 'depth32float' : st === 'uint' ? 'rgba32uint' : st === 'sint' ? 'rgba32sint' : 'rgba8unorm';
      const layers = dim === 'cube' || dim === 'cube-array' ? 6 : dim === '2d-array' ? 2 : 1;
      return keep(
        d.createTexture({
          size: [1, 1, layers],
          format,
          dimension: dimOf(dim),
          sampleCount: ms ? 4 : 1,
          usage: ms || st === 'depth' ? 20 : 4,
        }),
      ).createView({ dimension: dim });
    });
  };
  const samp = (s) =>
    once('s' + (s.type || ''), () => d.createSampler(s.type === 'comparison' ? { compare: 'less' } : {}));
  const group = (layout, desc) => {
    let g = groups.get(layout);
    if (g !== undefined) return g;
    try {
      const entries = (desc.entries || []).map((e) => {
        let r;
        if (e.externalTexture) throw new Error('external');
        if (e.texture) r = tex(e.texture);
        else if (e.sampler) r = samp(e.sampler);
        else if (e.storageTexture) {
          const s = e.storageTexture,
            dim = s.viewDimension || '2d';
          r = keep(d.createTexture({ size: [1, 1, 1], format: s.format, dimension: dimOf(dim), usage: 8 })).createView({
            dimension: dim,
          });
        } else {
          const b = e.buffer || {};
          if (b.hasDynamicOffset) throw new Error('dynamic');
          r = { buffer: buffer(b.type || 'uniform', b.minBindingSize) };
        }
        return { binding: e.binding, resource: r };
      });
      g = d.createBindGroup({ layout, entries });
    } catch (err) {
      g = null;
    }
    groups.set(layout, g);
    return g;
  };
  const target = (format, i, ms) =>
    once(`a${format}${i}${ms}`, () =>
      keep(d.createTexture({ size: [4, 4], format, sampleCount: ms, usage: 16 })).createView(),
    );
  const vb = () => once('vb', () => keep(d.createBuffer({ size: 65536, usage: 32 | 16 })));
  const ib = () => once('ib', () => keep(d.createBuffer({ size: 256, usage: 16 })));
  return {
    draw(pipe, desc, layouts, ldescs, u) {
      return quiet(d, () => draw(pipe, desc, layouts, ldescs, u));
    },
    free() {
      for (const o of made) o.destroy();
      made.length = 0;
      cache.clear();
      groups.clear();
    },
  };
  function draw(pipe, desc, layouts, ldescs, u) {
    const G = [];
    for (let i = 0; i < layouts.length; i++) {
      if (!layouts[i]) {
        G.push(null);
        continue;
      }
      const g = group(layouts[i], ldescs[i]);
      if (!g) return false;
      G.push(g);
    }
    const ms = (desc.multisample && desc.multisample.count) || 1,
      tg = (desc.fragment && desc.fragment.targets) || [];
    const pd = {
      colorAttachments: tg.map((t, i) =>
        t ? { view: target(t.format, i, ms), loadOp: 'clear', storeOp: 'store' } : null,
      ),
    };
    if (desc.depthStencil) {
      const f = desc.depthStencil.format;
      if (/stencil/.test(f)) return false;
      pd.depthStencilAttachment = {
        view: target(f, 'z', ms),
        ...(u.ro ? { depthReadOnly: true } : { depthLoadOp: 'clear', depthStoreOp: 'store', depthClearValue: 0 }),
      };
    }
    if (!pd.colorAttachments.some(Boolean) && !pd.depthStencilAttachment) return false;
    const e = d.createCommandEncoder(),
      p = e.beginRenderPass(pd);
    p.setPipeline(pipe);
    G.forEach((g, i) => {
      if (g) p.setBindGroup(i, g);
    });
    ((desc.vertex && desc.vertex.buffers) || []).forEach((b, i) => {
      if (b) p.setVertexBuffer(i, vb());
    });
    if (u.ix) {
      p.setIndexBuffer(ib(), u.ix);
      p.drawIndexed(3);
    } else p.draw(3);
    p.end();
    d.queue.submit([e.finish()]);
    return true;
  }
}

export const valid = (M) =>
  !!M &&
  M.v === 1 &&
  !M.split &&
  Array.isArray(M.mods) &&
  Array.isArray(M.bgl) &&
  Array.isArray(M.pl) &&
  Array.isArray(M.pipes) &&
  M.pipes.length > 0;

export function preheat(d, M, info = {}, opt = {}) {
  Object.assign(info, { recorded: M.pipes.length, started: 0, failed: 0, primed: 0 });
  const raw = opt.raw || ((desc) => d.createShaderModule(desc));
  const mods = [],
    B = [],
    P = [];
  const mod = (i) => mods[i] || (mods[i] = raw({ code: M.mods[i].code, label: 'warm' }));
  const revive = (v) => {
    if (!isObj(v)) return v;
    if (Array.isArray(v)) return v.map(revive);
    if (v.$m !== undefined) return mod(v.$m);
    if (v.$b !== undefined) {
      if (!B[v.$b]) throw new Error('layout');
      return B[v.$b];
    }
    if (v.$p !== undefined) {
      if (!P[v.$p]) throw new Error('layout');
      return P[v.$p];
    }
    const o = {};
    for (const k in v) o[k] = revive(v[k]);
    return o;
  };
  const PR = opt.prime ? primer(d) : null,
    all = [];
  let off = false,
    HD = null;
  const t0 = performance.now();
  if (opt.reuse)
    try {
      HD = openReuse(d, M, info);
    } catch (e) {
      HD = null;
    }
  const make = HD ? (n, desc) => native(d, n, desc) : (n, desc) => d[n](desc);
  const start = (q, desc, first) => {
    const p = make(q.k === 'r' ? 'createRenderPipelineAsync' : 'createComputePipelineAsync', desc);
    let e = null;
    if (HD)
      try {
        e = HD.entry(q);
      } catch (err) {
        e = null;
      }
    const r = p.then(
      (v) => {
        if (e) {
          e.v = v;
          HD.ok(e);
        }
        if (first && PR && !off && !(e && e.taken) && q.k === 'r' && q.u && isObj(q.d.layout)) {
          try {
            const L = (M.pl[q.d.layout.$p].bindGroupLayouts || []).map((b) => (b ? b.$b : -1));
            if (
              PR.draw(
                v,
                q.d,
                L.map((i) => (i >= 0 ? B[i] : null)),
                L.map((i) => M.bgl[i]),
                q.u,
              )
            )
              info.primed++;
          } catch (err) {
            /* optional */
          }
        }
        return v;
      },
      () => {
        if (first) info.failed++;
        return null;
      },
    );
    if (e) e.p = r;
    all.push(r);
  };
  quiet(d, () => {
    M.bgl.forEach((b, i) => {
      try {
        B[i] = make('createBindGroupLayout', b);
      } catch (e) {
        B[i] = null;
      }
    });
    M.pl.forEach((p, i) => {
      try {
        P[i] = make('createPipelineLayout', revive(p));
      } catch (e) {
        P[i] = null;
      }
    });
    for (const q of M.pipes) {
      try {
        const desc = revive(q.d);
        start(q, desc, true);
        info.started++;
        if (HD && q.n > 1) for (let i = 1; i < Math.min(q.n, 4); i++) start(q, desc, false);
      } catch (err) {
        info.failed++;
      }
    }
  });
  mods.length = 0;
  d.queue.submit([]);
  const done = Promise.all(all).then(() => {
    info.ms = Math.round(performance.now() - t0);
    if (PR)
      return d.queue.onSubmittedWorkDone().then(
        () => PR.free(),
        () => {},
      );
  });
  return {
    done,
    info,
    off() {
      off = true;
      if (HD) HD.close();
    },
  };
}

export function primeLarge(d, info) {
  const PR = primer(d);
  let open = true;
  info.primed = 0;
  const stop = watchPipes(d, (desc, p, L, D, label) => {
    const z = desc.depthStencil,
      t = desc.fragment && desc.fragment.targets[0];
    if (!t || D.some((x) => !x)) return;
    if (
      z &&
      t.writeMask === undefined &&
      ((z.depthCompare === 'greater-equal' && !/^shade/.test(label)) ||
        (z.depthCompare === 'greater' && label === 's2-props-cut'))
    )
      return;
    p.then(
      (v) => {
        try {
          if (open && PR.draw(v, desc, L, D, { ro: 0, ...(z ? { ix: 'uint32' } : {}) })) info.primed++;
        } catch (e) {
          /* optional */
        }
      },
      () => {},
    );
  });
  return () => {
    open = false;
    stop();
    d.queue.onSubmittedWorkDone().then(
      () => PR.free(),
      () => {},
    );
  };
}
