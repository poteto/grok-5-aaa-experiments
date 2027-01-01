export function hash(s) {
  let a = 0x811c9dc5 | 0,
    b = 0x9e3779b9 | 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x85ebca6b) ^ (b >>> 13);
  }
  return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36) + '.' + s.length.toString(36);
}

const isPlain = (v) =>
  v && typeof v === 'object' && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

export function canon(v, ref) {
  if (v === null || v === undefined) return v ?? null;
  const t = typeof v;
  if (t === 'number' || t === 'string' || t === 'boolean') return v;
  if (t === 'bigint') return Number(v);
  if (t !== 'object') throw new Error('unsupported ' + t);
  if (Array.isArray(v)) return v.map((x) => canon(x, ref));
  const r = ref(v);
  if (r !== undefined) return r;
  if (v instanceof Map) v = Object.fromEntries(v);
  if (!isPlain(v)) {
    if (typeof v[Symbol.iterator] === 'function' && !v.constructor?.name?.startsWith('GPU'))
      return Array.from(v, (x) => canon(x, ref));
    throw new Error('unsupported ' + (v.constructor?.name || 'object'));
  }
  const o = {};
  for (const k of Object.keys(v).sort()) {
    if (k === 'label' || v[k] === undefined) continue;
    o[k] = canon(v[k], ref);
  }
  return o;
}

export function track(device) {
  const mods = new WeakMap(),
    layouts = new WeakMap(),
    hashes = new Map(),
    codes = new Map();
  const orig = {};
  const mine = {};
  const wrap = (name, f) => {
    const o = device[name].bind(device);
    orig[name] ||= o;
    device[name] = mine[name] = f(o);
  };
  const codeId = (code) => {
    let h = hashes.get(code);
    if (!h) {
      h = hash(code);
      hashes.set(code, h);
      codes.set(h, code);
    }
    return h;
  };
  const ref = (v) => {
    if (v instanceof GPUShaderModule) {
      const h = mods.get(v);
      if (!h) throw new Error('unknown module');
      return { $m: h };
    }
    if (v instanceof GPUBindGroupLayout || v instanceof GPUPipelineLayout) {
      const l = layouts.get(v);
      if (!l) throw new Error('unknown layout');
      return l;
    }
    return undefined;
  };
  const T = {
    orig,
    codes,
    mods,
    layouts,
    codeId,
    key(kind, desc) {
      const d = canon(desc, ref);
      if (d.layout === undefined) d.layout = 'auto';
      return { kind, d, key: kind + ':' + hash(JSON.stringify(d)) };
    },
    unwrap() {
      for (const k in orig) if (device[k] === mine[k]) device[k] = orig[k];
    },
    set(name, f) {
      device[name] = mine[name] = f;
    },
    wrap,
  };
  wrap('createShaderModule', (o) => (desc) => {
    const m = o(desc);
    try {
      if (desc && typeof desc.code === 'string' && !desc.compilationHints?.length) mods.set(m, codeId(desc.code));
    } catch {}
    return m;
  });
  wrap('createBindGroupLayout', (o) => (desc) => {
    const l = o(desc);
    try {
      layouts.set(l, { $b: canon(desc, ref) });
    } catch {}
    return l;
  });
  wrap('createPipelineLayout', (o) => (desc) => {
    const l = o(desc);
    try {
      layouts.set(l, { $p: canon(desc, ref) });
    } catch {}
    return l;
  });
  return T;
}

export function rebuilder(device, codes, orig = {}) {
  const call = (n, d) => (orig[n] ? orig[n](d) : device[n](d));
  const mods = new Map(),
    lays = new Map();
  const build = (v, label) => {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map((x) => build(x, label));
    if (v.$m) {
      let m = mods.get(v.$m);
      if (!m) {
        const code = codes[v.$m] ?? codes.get?.(v.$m);
        if (code === undefined) throw new Error('missing code');
        m = call('createShaderModule', { code, label });
        mods.set(v.$m, m);
      }
      return m;
    }
    if (v.$b || v.$p) {
      const k = JSON.stringify(v);
      let l = lays.get(k);
      if (!l) {
        l = v.$b ? call('createBindGroupLayout', build(v.$b)) : call('createPipelineLayout', build(v.$p));
        lays.set(k, l);
      }
      return l;
    }
    const o = {};
    for (const k in v) o[k] = build(v[k], label);
    return o;
  };
  return (rec) => ({ ...build(rec.d, rec.label), label: rec.label || '' });
}

export function binder(dev) {
  const views = new Map(),
    texs = [];
  const view = (format, n, slot) => {
    const k = format + n + slot;
    let v = views.get(k);
    if (!v) {
      const t = dev.createTexture({ size: [4, 4], format, sampleCount: n, usage: GPUTextureUsage.RENDER_ATTACHMENT });
      texs.push(t);
      views.set(k, (v = t.createView()));
    }
    return v;
  };
  const bind = (pipe, d) => {
    const e = dev.createCommandEncoder();
    let p;
    if (d.compute) p = e.beginComputePass();
    else {
      const n = d.multisample?.count || 1,
        z = d.depthStencil?.format;
      const desc = {
        colorAttachments: Array.from(d.fragment?.targets || [], (t, i) =>
          t ? { view: view(t.format, n, i), loadOp: 'clear', storeOp: 'discard' } : null,
        ),
      };
      if (z) {
        const a = (desc.depthStencilAttachment = { view: view(z, n, 'z') });
        if (z.includes('depth'))
          Object.assign(a, { depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' });
        if (z.includes('stencil'))
          Object.assign(a, { stencilClearValue: 0, stencilLoadOp: 'clear', stencilStoreOp: 'discard' });
      }
      if (!z && !desc.colorAttachments.some(Boolean)) return;
      p = e.beginRenderPass(desc);
    }
    p.setPipeline(pipe);
    p.end();
    dev.queue.submit([e.finish()]);
  };
  bind.dispose = () => {
    for (const t of texs) t.destroy();
    texs.length = 0;
    views.clear();
  };
  return bind;
}

export async function gunzip(buf) {
  const u = new Uint8Array(buf);
  if (u[0] !== 0x1f || u[1] !== 0x8b) return u;
  return new Uint8Array(
    await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
  );
}

export function unpackCodes(M) {
  const lines = M.text.split('\n'),
    ix = M.ix,
    codes = new Map();
  for (const [h, a, n] of M.mods) {
    const L = [];
    for (let i = a; i < a + n; i += 2) for (let j = 0; j < ix[i + 1]; j++) L.push(lines[ix[i] + j]);
    codes.set(h, L.join('\n'));
  }
  return codes;
}

export function entries(M, trim = true) {
  const lays = M.lays || [],
    subst = trim ? M.subst || {} : {};
  const expand = (v) =>
    v && typeof v === 'object'
      ? v.$l !== undefined
        ? lays[v.$l]
        : Array.isArray(v)
          ? v.map(expand)
          : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, expand(x)]))
      : v;
  const swap = (d) => {
    let hit = false;
    const o = { ...d };
    for (const s of ['compute', 'vertex', 'fragment']) {
      const m = d[s]?.module?.$m;
      if (m && subst[m]) {
        o[s] = { ...d[s], module: { $m: subst[m] } };
        hit = true;
      }
    }
    return hit ? o : null;
  };
  return M.pipes.map((q, i) => {
    const d = expand(q.d);
    return { i, q, d, alt: !trim ? null : q.alt ? expand(q.alt) : swap(d) };
  });
}

const AWAITED = /^(interior\/|set-trees\/|set-herbs\/flowers-lod)/;

export function compileOrder(list) {
  const first = [],
    rest = [];
  const setup = list.filter((e) => e.q.s);
  for (const e of list)
    if (!e.q.s) (e.q.r !== undefined && (!e.q.w || AWAITED.test(e.q.l || '')) ? first : rest).push(e);
  const band = (e) => Math.floor(e.q.r / 40);
  first.sort((x, y) => band(x) - band(y) || (y.q.b || 0) - (x.q.b || 0) || x.i - y.i);
  return setup.concat(first, rest);
}
export const create = (dev, d, orig) => {
  const k = d.compute ? 'createComputePipelineAsync' : 'createRenderPipelineAsync';
  return orig?.[k] ? orig[k](d) : dev[k](d);
};

export function sideWarm(file, cfg = {}) {
  const Real = cfg.Real || globalThis.Worker;
  if (typeof Real !== 'function' || !globalThis.navigator?.gpu) return null;
  let w;
  try {
    w = new Real(new URL('./warm.js', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
  const H = { state: 'starting', compiled: new Set(), bound: new Set(), failed: new Set(), on: null, info: {} };
  const emit = (k, i) => H.on?.(k, i);
  H.send = (m) => {
    if (w)
      try {
        w.postMessage(m);
      } catch {}
  };
  H.stop = () => {
    if (!w) return;
    const x = w;
    w = null;
    try {
      x.postMessage({ stop: 1 });
    } catch {}
    setTimeout(() => x.terminate(), 300);
    if (H.state !== 'done') H.state = 'stopped';
  };
  const fail = (why) => {
    if (H.state === 'done' || H.state === 'stopped' || H.state === 'failed') return;
    H.state = 'failed';
    H.info.error = why;
    if (w) {
      w.terminate();
      w = null;
    }
    emit('fail');
  };
  const dog = setTimeout(() => {
    if (H.state === 'starting') fail('no answer');
  }, 5000);
  w.onerror = (e) => {
    e.preventDefault?.();
    clearTimeout(dog);
    fail(e.message || 'worker error');
  };
  w.onmessage = ({ data: m }) => {
    if (m.up) {
      clearTimeout(dog);
      H.state = 'running';
      emit('up');
    } else if (m.err) {
      clearTimeout(dog);
      fail(m.err);
    } else if (m.c !== undefined) {
      H.compiled.add(m.c);
      emit('c', m.c);
    } else if (m.f !== undefined) {
      H.failed.add(m.f);
      emit('f', m.f);
    } else if (m.b !== undefined) {
      H.bound.add(m.b);
      emit('b', m.b);
    } else if (m.still) emit('still');
    else if (m.done) {
      H.state = 'done';
      Object.assign(H.info, m.done);
      emit('done');
      H.stop();
    }
  };
  H.send({
    file: String(file),
    width: Math.min(cfg.width || 3, 3),
    binds: cfg.binds || 1,
    trim: cfg.trim !== false,
    hold: cfg.hold !== 0,
  });
  return H;
}

export function precompile(dev, rec, cfg = {}) {
  const WIDTH = Math.min(cfg.width || 4, 4),
    BURST = Math.min(cfg.burst ?? 6, 6),
    BINDS = cfg.binds || 1;
  const t0 = performance.now();
  const S = { total: 0, hits: 0, misses: 0, early: 0, stolen: 0, bound: 0, trimmed: 0 };
  const T = track(dev),
    bind = binder(dev);
  const table = new Map(),
    made = new Map(),
    known = new Map(),
    byI = [];
  let open = true,
    queue = [],
    flying = 0,
    bq = [],
    binding = 0,
    loaded = false;
  let held = cfg.hold !== 0,
    width = WIDTH,
    waiting = 0,
    stopped = false,
    side = cfg.side || null,
    released = false;
  const q0 = dev.queue,
    gpuDone = q0.onSubmittedWorkDone.bind(q0);
  const doBind = (e) => {
    if (e.bound) return;
    e.bound = true;
    try {
      bind(e.pipe, e.d);
      S.bound++;
    } catch {}
  };
  const pumpBind = () => {
    while (open && !calm && binding < BINDS && bq.length && !waiting) {
      const e = bq.shift();
      if (e.bound) continue;
      binding++;
      doBind(e);
      gpuDone()
        .catch(() => {})
        .then(() => {
          binding--;
          pumpBind();
        });
    }
  };
  const waitHook = (q0.onSubmittedWorkDone = () => {
    if (!open) return gpuDone();
    waiting++;
    const r = gpuDone();
    const fin = () => {
      waiting--;
      if (!waiting) setTimeout(pumpBind, 0);
    };
    r.then(fin, fin);
    return r;
  });
  const queueBind = (e) => {
    if (e.d.compute || !open || e.bind === false || e.bound || !e.pipe) return;
    if (e.taken) doBind(e);
    else {
      bq.push(e);
      bq.sort((a, b) => a.rank - b.rank);
      pumpBind();
    }
  };
  const held2 = new Set();
  let flushed = false,
    guardT = 0;
  let calm = null;
  const busy = new Set(),
    later2 = [];
  const letGo = (e) => {
    if (e.go) {
      const g = e.go;
      e.go = null;
      held2.delete(e);
      g();
    }
  };
  const flush = () => {
    resume();
    flushed = true;
    clearTimeout(guardT);
    const L = [...held2].sort((a, b) => (b.bc || 0) - (a.bc || 0)),
      drop = [];
    for (const e of L)
      if (side && e.side && !e.p) {
        drop.push(e.i);
        e.side = false;
      }
    if (drop.length) side.send({ drop });
    for (const e of L) letGo(e);
  };
  const resume = () => {
    if (!calm) return;
    const c = calm;
    calm = null;
    clearTimeout(c.t);
    c.go();
    side?.send({ resume: 1 });
    for (const e of later2.splice(0))
      if (!e.p && !stopped && open) {
        S.early++;
        build(e);
      }
    pump();
    pumpBind();
  };
  const behind = () => open && !flushed && !stopped && held2.size >= 8;
  const pause = async (ms = 2500) => {
    if (!open || calm || flushed || stopped || !loaded) return;
    const c = (calm = {}),
      t1 = performance.now();
    c.over = new Promise((r) => {
      c.go = r;
    });
    const still = new Promise((r) => {
      c.still = r;
    });
    c.t = setTimeout(resume, ms + 3000);
    if (side && side.state === 'running') side.send({ pause: 1 });
    else c.still();
    let lim;
    const cap = new Promise((r) => {
      lim = setTimeout(r, ms);
    });
    await Promise.race([
      cap,
      c.over,
      (async () => {
        await still;
        while (busy.size && calm === c) await Promise.allSettled([...busy].map((e) => e.p));
      })(),
    ]);
    clearTimeout(lim);
    S.calmMs = Math.round(performance.now() - t1);
  };
  const build = (e) => {
    if (e.go) letGo(e);
    if (e.p) return e.p;
    let p0;
    try {
      p0 = create(dev, e.make(), T.orig);
    } catch (x) {
      p0 = Promise.reject(x);
    }
    e.p = p0.then((p) => {
      e.pipe = p;
      if (e.trimmed) S.trimmed++;
      if (!(side && e.side)) queueBind(e);
      return p;
    });
    busy.add(e);
    e.p
      .catch(() => {
        e.bad = true;
      })
      .then(() => busy.delete(e));
    return e.p;
  };
  const pump = () => {
    while (open && !stopped && !calm && flying < width && queue.length) {
      if (held && !queue[0].setup) break;
      const e = queue.shift();
      if (e.p) continue;
      flying++;
      S.early++;
      build(e)
        .catch(() => {})
        .then(() => {
          flying--;
          if (!flying && !queue.length) S.compiledMs = Math.round(performance.now() - t0);
          pump();
        });
    }
  };
  const release = (cautious) => {
    if (released) return;
    released = true;
    held = false;
    S.releaseMs = Math.round(performance.now() - t0);
    if (side) side.send({ go: 1, width: cautious ? 2 : 3 });
    width = cautious ? Math.min(WIDTH, 3) : Math.max(WIDTH, BURST);
    pump();
  };
  if (!held) release();
  const holdTimer = setTimeout(release, 4000);
  const local = () => {
    if (!side) return;
    flush();
    S.side = 'off: ' + (side.info.error || side.state);
    side.on = null;
    side.stop();
    side = null;
    for (const e of byI)
      if (e?.side) {
        e.side = false;
        if (e.pipe) queueBind(e);
        else if (!e.p) queue.push(e);
      }
    pump();
  };
  const onSide = (k, i) => {
    if (!open) return;
    if (k === 'still' || k === 'fail' || k === 'done') calm?.still?.();
    if (k === 'still') return;
    if (k === 'fail') return local();
    if (k === 'up') {
      S.side = 'on';
      return;
    }
    if (k === 'done') {
      flush();
      S.compiledMs = Math.round(performance.now() - t0);
      S.sideMs = side.info.ms;
      return;
    }
    const e = byI[i];
    if (!e) return;
    if (k === 'c') {
      if (!e.p && !stopped) {
        if (calm) {
          later2.push(e);
          return;
        }
        S.early++;
        build(e);
      }
    } else if (k === 'f') {
      e.side = false;
      if (!e.p && !stopped) {
        queue.push(e);
        pump();
      } else queueBind(e);
    } else if (k === 'b') {
      if (!e.bound) {
        e.bound = true;
        S.bound++;
      }
    }
  };
  const ready = (async () => {
    const M = await rec;
    if (!M || M.v !== 1 || !open) {
      side?.stop();
      side = null;
      return;
    }
    const codes = unpackCodes(M);
    const B = rebuilder(dev, codes, {
      ...T.orig,
      createShaderModule: (d) => {
        const m = T.orig.createShaderModule(d);
        made.set(d.code, m);
        return m;
      },
    });
    if (side && (side.state === 'failed' || side.state === 'stopped')) {
      S.side = 'off: ' + (side.info.error || side.state);
      side = null;
    }
    let anySetup = false;
    for (const { i, q, d, alt } of compileOrder(entries(M, cfg.trim !== false))) {
      const key = q.k + ':' + hash(JSON.stringify(d));
      if (table.has(key)) continue;
      const e = {
        i,
        d,
        l: q.l || '',
        later: !!q.w && cfg.later !== 0 && !AWAITED.test(q.l || ''),
        rank: q.r ?? i,
        setup: !!q.s,
        bc: q.b,
        bind: q.nb ? false : true,
        trimmed: !!alt,
        make: () => B({ d: alt || d, label: q.l }),
      };
      if (q.s) anySetup = true;
      for (const s of ['compute', 'vertex', 'fragment']) {
        const m = d[s]?.module?.$m;
        if (m && codes.has(m)) known.set(codes.get(m), m);
      }
      table.set(key, e);
      byI[i] = e;
      if (side) e.side = true;
      if (q.s || !side) queue.push(e);
    }
    if (side) {
      side.on = onSide;
      if (side.state !== 'starting') S.side = 'on';
      for (const i of side.compiled) onSide('c', i);
      for (const i of side.failed) onSide('f', i);
      for (const i of side.bound) onSide('b', i);
      if (side.state === 'done') onSide('done');
      if (released) side.send({ go: 1 });
    }
    if (!anySetup) release();
    S.total = table.size;
    S.readyMs = Math.round(performance.now() - t0);
    pump();
  })()
    .catch((e) => {
      S.error = String(e?.message || e);
      side?.stop();
      side = null;
    })
    .finally(() => {
      loaded = true;
    });
  const sm = dev.createShaderModule;
  const quiet = (m) => {
    if (cfg.info !== 0) m.getCompilationInfo = () => Promise.resolve({ messages: [] });
    return m;
  };
  T.set('createShaderModule', (d) => {
    if (open && d && typeof d.code === 'string' && !d.compilationHints?.length) {
      const h = known.get(d.code);
      if (h) {
        let m = made.get(d.code);
        if (m) {
          made.delete(d.code);
          if (d.label) m.label = d.label;
        } else m = T.orig.createShaderModule(d);
        T.mods.set(m, h);
        return quiet(m);
      }
    }
    return sm(d);
  });
  const kindOf = (k) => (k.includes('Compute') ? 'c' : 'r');
  const find = (k, d) => {
    try {
      return table.get(T.key(kindOf(k), d).key) || null;
    } catch {
      return null;
    }
  };
  const halt = () => {
    queue = [];
    stopped = true;
    side?.send({ halt: 1 });
    flush();
  };
  for (const k of ['createRenderPipelineAsync', 'createComputePipelineAsync']) {
    T.wrap(k, (o) => (d) => {
      if (!open) return o(d);
      const go = () => {
        if (!open) return o(d);
        const e = find(k, d);
        if (calm && e && !e.p && !e.taken && !(e.later && side && e.side)) return calm.over.then(go);
        if (!e || e.taken || e.bad) {
          if (!e) {
            S.misses++;
            if (S.misses > 12 && S.misses > S.hits) halt();
          }
          return o(d);
        }
        e.taken = true;
        S.hits++;
        if (!e.p && e.later && side && e.side && !flushed && !stopped && side.state === 'running') {
          S.queued = (S.queued || 0) + 1;
          if (!held2.size && !guardT) guardT = setTimeout(flush, 40000);
          return new Promise((go) => {
            e.go = go;
            held2.add(e);
          })
            .then(() => build(e))
            .then(
              (p) => {
                if (d.label) p.label = d.label;
                return p;
              },
              () => {
                S.hits--;
                S.misses++;
                return o(d);
              },
            );
        }
        if (!e.p) {
          S.stolen++;
          if (side && e.side) side.send({ now: e.i });
        }
        if (e.pipe && !e.d.compute && e.bind !== false && !(side && e.side)) doBind(e);
        if (d.label && e.pipe) e.pipe.label = d.label;
        return build(e).then(
          (p) => {
            if (d.label) p.label = d.label;
            return p;
          },
          () => {
            S.hits--;
            S.misses++;
            return o(d);
          },
        );
      };
      return loaded ? go() : ready.then(go);
    });
  }
  for (const k of ['createRenderPipeline', 'createComputePipeline']) {
    T.wrap(k, (o) => (d) => {
      if (open && loaded) {
        const e = find(k, d);
        if (e && !e.taken && e.pipe) {
          e.taken = true;
          S.hits++;
          if (d.label) e.pipe.label = d.label;
          return e.pipe;
        }
      }
      return o(d);
    });
  }
  return {
    stats: S,
    ready,
    flush,
    behind,
    pause,
    resume,
    need(re) {
      ready.then(() => {
        for (const e of byI) if (e && re.test(e.l)) e.later = false;
      });
    },
    part(idle = 0, fresh = true) {
      const cautious = !fresh || (S.misses > 2 && S.misses > S.hits);
      if (cautious && !released) S.cautious = 1;
      release(cautious);
    },
    done() {
      if (!open) return;
      flush();
      open = false;
      clearTimeout(holdTimer);
      queue = [];
      bq = [];
      table.clear();
      made.clear();
      known.clear();
      byI.length = 0;
      T.unwrap();
      if (side) {
        side.on = null;
        side.stop();
        side = null;
      }
      if (q0.onSubmittedWorkDone === waitHook) {
        delete q0.onSubmittedWorkDone;
        if (typeof q0.onSubmittedWorkDone !== 'function') q0.onSubmittedWorkDone = gpuDone;
      }
      S.doneMs = Math.round(performance.now() - t0);
      setTimeout(() => bind.dispose(), 0);
    },
  };
}
