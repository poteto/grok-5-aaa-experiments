//
//
//
//
const G = globalThis;
const st = (G.__l1pipe = { built: 0, retried: 0, split: 0, failed: [], parts: 0 });
const OPT = () => G.__l1opt || {};
const XPC = /XPC|interrupted|internal|compiler/i;
const internal = (e) => e?.reason === 'internal' || XPC.test(String(e?.message || e));
const text = (e) => String(e?.message || e).slice(0, 200);
const note1 = (label, how, e) => {
  st.failed.push({ label, fallback: how, error: text(e) });
  console.warn(`pipeline ${label} failed, ${how}: ${text(e)}`);
};
export const failed = () => st.failed;

//
const STAND = new WeakMap(),
  SRC = new WeakMap();
let dummy = 0;
export function standIn(dev, make, d, get) {
  let m = get();
  if (STAND.has(m)) m = make.call(dev, { code: `const l1_stand = ${++dummy};`, label: d.label || '' });
  STAND.set(m, { code: d.code, label: d.label || '', m: null, dev });
  return m;
}
export const note = (m, d) => {
  if (m && d && typeof d.code === 'string' && d.code.includes('fn of_material(')) SRC.set(m, d.code);
};
/*                                            */
export function orig(dev, raw, d) {
  let out = d;
  for (const s of ['vertex', 'fragment', 'compute']) {
    const x = d?.[s]?.module && STAND.get(d[s].module);
    if (!x) continue;
    if (out === d) out = { ...d };
    if (!x.m) {
      x.m = raw.createShaderModule.call(dev, { code: x.code, label: x.label });
      note(x.m, x);
    }
    out[s] = { ...d[s], module: x.m };
  }
  return out;
}

//
const PARTS = new WeakMap(),
  cur = new WeakMap(),
  NONE = new WeakSet(),
  SKIP = new WeakSet(),
  NOBG = new WeakSet();
const obj = (P, props) => {
  const o = Object.create(P);
  for (const k in props) Object.defineProperty(o, k, { value: props[k], writable: true, configurable: true });
  return o;
};
let hookedNone = false;
function hookNone() {
  if (hookedNone) return;
  hookedNone = true;
  for (const K of [G.GPURenderPassEncoder, G.GPUComputePassEncoder, G.GPURenderBundleEncoder]) {
    if (!K) continue;
    const P = K.prototype,
      set = P.setPipeline,
      sg = P.setBindGroup;
    P.setPipeline = function (p) {
      if (p && NONE.has(p)) {
        SKIP.add(this);
        return;
      }
      SKIP.delete(this);
      return set.call(this, p);
    };
    P.setBindGroup = function (i, g) {
      if (g && NOBG.has(g)) return;
      return sg.apply(this, arguments);
    };
    for (const n of [
      'draw',
      'drawIndexed',
      'drawIndirect',
      'drawIndexedIndirect',
      'dispatchWorkgroups',
      'dispatchWorkgroupsIndirect',
    ]) {
      const f = P[n];
      if (f)
        P[n] = function () {
          if (SKIP.has(this)) return;
          return f.apply(this, arguments);
        };
    }
  }
  const D = G.GPUDevice.prototype,
    cg = D.createBindGroup;
  D.createBindGroup = function (d) {
    if (!d?.layout?.__l1none) return cg.call(this, d);
    const o = obj(G.GPUBindGroup.prototype, { label: d.label || '' });
    NOBG.add(o);
    return o;
  };
}
//
if (G.GPURenderPassEncoder) {
  hookNone();
  const P = G.GPURenderPassEncoder.prototype,
    set = P.setPipeline,
    draw = P.draw;
  P.setPipeline = function (p) {
    const t = PARTS.get(p);
    if (t) cur.set(this, t);
    else cur.delete(this);
    return set.call(this, p);
  };
  P.draw = function () {
    const t = cur.get(this);
    draw.apply(this, arguments);
    if (!t) return;
    for (let i = 1; i < t.length; i++) {
      set.call(this, t[i]);
      draw.apply(this, arguments);
    }
    set.call(this, t[0]);
  };
}
function none(K, label) {
  const o = obj((K === 'Compute' ? G.GPUComputePipeline : G.GPURenderPipeline).prototype, {
    label,
    getBindGroupLayout: () => obj(G.GPUBindGroupLayout.prototype, { label: '', __l1none: 1 }),
  });
  NONE.add(o);
  return o;
}
function join(list) {
  const live = list.filter((p) => !NONE.has(p));
  if (!live.length) return list[0];
  if (live.length > 1) PARTS.set(live[0], live);
  return live[0];
}

//
let solo = Promise.resolve();
const alone = (f) => {
  const p = solo.then(f, f);
  solo = p.catch(() => {});
  return p;
};
function injected(job, name) {
  const F = OPT().fail;
  if (!F) return false;
  if (name === 'lean') return F.includes(job.label + ':lean') || F.includes('lean');
  return F.some(
    (q) =>
      q === job.label ||
      q === job.idx ||
      q === name ||
      q === job.label + ':' + name ||
      (q === 'all-resolve' && job.label === 'mr_resolve') ||
      (q === 'all-other' && job.label !== 'mr_resolve' && job.X.lean !== undefined),
  );
}
function compile(job, d, name) {
  const dev = job.dev;
  if (injected(job, name))
    return Promise.reject(
      Object.assign(
        new Error('Compilation failed due to an interrupted connection: XPC_ERROR_CONNECTION_INTERRUPTED'),
        { reason: 'internal' },
      ),
    );
  let q, err;
  dev.pushErrorScope('validation');
  try {
    q = job.raw[`create${job.K}PipelineAsync`].call(dev, d);
  } catch (e) {
    q = Promise.reject(e);
  } finally {
    err = dev.popErrorScope().catch(() => null);
  }
  const r = Promise.all([q, err]).then(([p, e]) => {
    if (e) throw new Error(e.message);
    st.built++;
    return p;
  });
  if (job.prime) job.prime(d, r);
  return r;
}

async function leaf(job, s, first) {
  let e = first;
  if (!e) {
    try {
      return await compile(job, job.desc(s.m), s.name);
    } catch (x) {
      e = x;
    }
  }
  if (internal(e)) {
    st.retried++;
    try {
      return await alone(() => compile(job, job.desc(s.m), s.name));
    } catch (x) {
      e = x;
    }
  }
  try {
    const p = await alone(() => compile(job, job.desc(s.lean), s.name + ':lean'));
    note1(job.label + ' ' + s.name, 'plain resolve', e);
    return p;
  } catch (x) {
    note1(job.label + ' ' + s.name, 'skipped', x);
    return none('Render', job.label);
  }
}
async function part(job, s) {
  try {
    return [await compile(job, job.desc(s.m), s.name)];
  } catch (e) {
    if (!s.sub) return [await leaf(job, s, e)];
    st.split++;
    note1(job.label + ' ' + s.name, 'smaller parts', e);
    const out = [];
    for (const q of s.sub)
      out.push(await alone(() => compile(job, job.desc(q.m), q.name)).catch((x) => leaf(job, q, x)));
    return out;
  }
}

export function build(job) {
  if (job.X.parts) {
    st.parts += job.X.parts.length;
    return Promise.all(job.X.parts.map((s) => part(job, s))).then((l) => join(l.flat()));
  }
  const d = job.desc();
  return compile(job, d, '').catch(async (e) => {
    if (!internal(e)) throw e;
    st.retried++;
    try {
      return await alone(() => compile(job, d, ''));
    } catch (x) {
      //
      if (job.late) throw Object.assign(new Error(text(x)), { l1done: true });
      if (job.X.lean !== undefined)
        try {
          const p = await alone(() => compile(job, job.desc(job.X.lean), 'lean'));
          note1(job.label, 'smaller kernel', x);
          return p;
        } catch {}
      note1(job.label, 'skipped', x);
      return none(job.K, job.label);
    }
  });
}
export function now(job) {
  const mk = (m) => job.raw[`create${job.K}Pipeline`].call(job.dev, job.desc(m));
  return job.X.parts ? join(job.X.parts.map((s) => mk(s.m))) : mk();
}

/*                                    */
export function miss(dev, raw, K, d0) {
  const d = orig(dev, raw, d0),
    make = () => raw[`create${K}PipelineAsync`].call(dev, d);
  const label = d?.label || d?.compute?.entryPoint || '';
  const q = make();
  if (!G.__l1guard || dev !== G.__l1guard) return q;
  return q.catch(async (e) => {
    if (!internal(e)) throw e;
    st.retried++;
    try {
      return await alone(make);
    } catch (x) {
      if (K === 'Render' && label === 'mr_resolve') {
        const code = SRC.get(d.fragment?.module),
          lean = code && leanOf(code);
        if (lean)
          try {
            const module = raw.createShaderModule.call(dev, { code: lean, label });
            const p = await alone(() =>
              raw.createRenderPipelineAsync.call(dev, {
                ...d,
                vertex: { ...d.vertex, module },
                fragment: { ...d.fragment, module },
              }),
            );
            note1(label, 'plain resolve', x);
            return p;
          } catch {}
      }
      throw x;
    }
  });
}
function leanOf(code) {
  const m = /fn\s+of_material\s*\([^)]*\)\s*->\s*MkOut\s*\{/.exec(code);
  if (!m || !/fn\s+ofm_out\s*\(/.test(code)) return null;
  let i = m.index + m[0].length,
    n = 1;
  const a = i - 1;
  for (; i < code.length && n; i++) {
    if (code[i] === '{') n++;
    else if (code[i] === '}') n--;
  }
  if (n) return null;
  return (
    code.slice(0, a) +
    '{ var s = mk_default_surf(i.ng); s.albedo = clamp(i.tint * 0.5, vec3f(0.0), vec3f(0.95)); s.rough = 0.6; return ofm_out(i, x, s); }' +
    code.slice(i)
  );
}
