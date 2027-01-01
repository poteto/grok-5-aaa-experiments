import {
  readLean,
  readMirror,
  readOther,
  grid,
  classifier,
  planner,
  shadeVariants,
  unrollSoft,
  covered,
} from './locklight_wgsl.js';
const W = (globalThis[Symbol.for('of.locklight')] ||= {
  on: false,
  views: new WeakMap(),
  tabs: new WeakMap(),
  keep: true,
  blend: new WeakSet(),
  cur: null,
  watch: null,
  base: new WeakMap(),
  orig: new WeakMap(),
  alt: new WeakMap(),
});
const FOLD = () => globalThis[Symbol.for('of.fxfold')];
const msg = (e) => String(e?.message || e).slice(0, 200);
const COPIES = [
  'copyTextureToTexture',
  'copyBufferToBuffer',
  'clearBuffer',
  'copyBufferToTexture',
  'copyTextureToBuffer',
  'resolveQuerySet',
];
if (!W.on && typeof GPUDevice !== 'undefined' && typeof GPUQueue !== 'undefined')
  try {
    const D = GPUDevice.prototype,
      Q = GPUQueue.prototype,
      E = GPUCommandEncoder.prototype,
      C = GPUComputePassEncoder.prototype,
      R = GPURenderPassEncoder.prototype,
      X = GPUTexture.prototype;
    const cv = X.createView;
    X.createView = function (d) {
      const v = cv.call(this, d);
      if (this.label === 'hdr' || this.label === 'shadow' || (this.usage & 0x1f) === 0x1f) W.views.set(v, this);
      return v;
    };
    const wr = Q.writeBuffer;
    Q.writeBuffer = function (b, off, data, at, n) {
      if (W.keep) {
        if (b && (b.usage & 0xcb) === 0x88 && b.size <= 65536) {
          if (off === 0 && at === undefined && data instanceof Uint32Array && !W.tabs.has(b))
            W.tabs.set(b, data.slice());
          else W.tabs.set(b, null);
        }
      } else if (W.used?.has(b)) W.used.get(b).stale = true;
      return n !== undefined
        ? wr.call(this, b, off, data, at, n)
        : at !== undefined
          ? wr.call(this, b, off, data, at)
          : wr.call(this, b, off, data);
    };
    const opaque = (p, d) => {
      try {
        const t = d?.fragment?.targets;
        if (t && Array.from(t).every((x) => !x || (!x.blend && (x.writeMask ?? 15) === 15))) W.blend.add(p);
      } catch {}
      return p;
    };
    const ra = D.createRenderPipelineAsync,
      rs = D.createRenderPipeline;
    D.createRenderPipelineAsync = function (d) {
      return ra.call(this, d).then((p) => opaque(p, d));
    };
    D.createRenderPipeline = function (d) {
      return opaque(rs.call(this, d), d);
    };
    const bc = E.beginComputePass,
      br = E.beginRenderPass;
    E.beginComputePass = function (d) {
      const w = W.watch;
      if (w) w.begin(this, d, false);
      const p = bc.call(this, d);
      if (w) w.began(this, p);
      return p;
    };
    E.beginRenderPass = function (d) {
      const w = W.watch;
      if (w) w.begin(this, d, true);
      const p = br.call(this, d);
      if (w) w.began(this, p);
      return p;
    };
    for (const n of COPIES) {
      const o = E[n];
      if (o)
        E[n] = function (a, b, c, d, e) {
          const w = W.watch;
          if (w) w.copy(this, n, a, b, c);
          return arguments.length === 5 ? o.call(this, a, b, c, d, e) : o.apply(this, arguments);
        };
    }
    const cp = C.setPipeline,
      cg = C.setBindGroup,
      cd = C.dispatchWorkgroups,
      ci = C.dispatchWorkgroupsIndirect;
    C.setPipeline = function (p) {
      const w = W.watch;
      if (w && w.pass === this) w.pipe = p;
      return cp.call(this, p);
    };
    C.setBindGroup = function (i, g, a, b, c) {
      const w = W.watch;
      if (w && w.pass === this) {
        w.gs[i] = g;
        if (a !== undefined && (a.length || c)) w.odd = true;
      }
      return arguments.length === 2 ? cg.call(this, i, g) : cg.apply(this, arguments);
    };
    C.dispatchWorkgroups = function (x, y, z) {
      const w = W.watch;
      if (w && w.pass === this) w.dispatch(x, y ?? 1, z ?? 1);
      return z !== undefined ? cd.call(this, x, y, z) : y !== undefined ? cd.call(this, x, y) : cd.call(this, x);
    };
    C.dispatchWorkgroupsIndirect = function (b, o) {
      const w = W.watch;
      if (w && w.pass === this) w.dispatch(-1, 1, 1);
      return ci.call(this, b, o);
    };
    const rp = R.setPipeline,
      rg = R.setBindGroup,
      rb = R.executeBundles;
    R.setPipeline = function (p) {
      const w = W.watch;
      if (w && w.pass === this) w.draw(p);
      return rp.call(this, p);
    };
    R.setBindGroup = function (i, g) {
      const w = W.watch;
      if (w && w.pass === this) w.bound(g);
      return arguments.length === 2 ? rg.call(this, i, g) : rg.apply(this, arguments);
    };
    R.executeBundles = function (l) {
      const w = W.watch;
      if (w && w.pass === this) w.no('render bundle');
      return rb.call(this, l);
    };
    W.on = true;
  } catch {
    W.on = false;
  }

/*                                            */
export const lockLightCopy = (pipe, base) => {
  if (pipe) {
    W.base.set(pipe, base);
    const q = W.alt.get(pipe);
    if (q) W.base.set(q, base);
  }
  return pipe;
};
export const lockLightGroup = (g, of) => {
  W.orig.set(g, of);
  return g;
};
/*                                                                                             */
export function lockLightFold(code, compile) {
  const K = W.cur;
  let c = null;
  if (K && K.soft)
    try {
      c = unrollSoft(code);
    } catch {}
  if (!c) return compile(code);
  return compile(c).then(async (p) => {
    if (!p) {
      K.st.notes.push('soft taps kept as written');
      return compile(code);
    }
    if (!K.softs.has(p)) {
      K.softs.add(p);
      K.st.softTaps++;
    }
    if (K.test && !W.alt.has(p)) {
      const q = await compile(code);
      if (q) W.alt.set(p, q);
    }
    return p;
  });
}
export const lockLightAlt = (p) => (W.cur && W.cur.st.softOff && W.alt.get(p)) || p;

export function lockLightKernel(core, code, entry, base, job, ids) {
  const K = W.cur;
  if (K && job && entry === 'shade_')
    try {
      K.shade(core, code, job, ids);
    } catch (e) {
      K.st.notes.push(msg(e));
    }
}
const entryOf = (g, b) => {
  const l = g && FOLD().entries.get(g);
  if (l) for (let i = 0; i < l.length; i++) if (l[i].binding === b) return l[i].resource;
  return null;
};
const bufOf = (r) => r && (r.buffer || (r instanceof GPUBuffer ? r : null));
export function createLockLight(device, config) {
  const pc = { ...(config?.perfConfig || {}), ...(globalThis.__cfg?.perfConfig || {}) };
  const mode = pc.lockLight ?? globalThis.__cfg?.lockLight;
  const st = (globalThis.__lockLight = {
    on: true,
    active: false,
    why: 'loading',
    frames: 0,
    skipped: 0,
    shots: [],
    kernels: 0,
    softTaps: 0,
    ms: 0,
    notes: [],
  });
  if (mode === false || mode === 'off' || pc.lean === false || globalThis.__recordPipes || globalThis.__lightBake) {
    st.on = false;
    st.why = 'off';
    W.keep = false;
    W.tabs = new WeakMap();
    return null;
  }
  if (!W.on || !FOLD()?.on) {
    st.on = false;
    st.why = 'no device hooks';
    W.keep = false;
    return null;
  }
  const only = Array.isArray(pc.lockLightShots) ? pc.lockLightShots : null;
  const S = FOLD();
  let t0 = performance.now();
  W.keep = true;
  W.used = new WeakMap();
  const rawMod = S.raw.createShaderModule,
    rawPipe = S.raw.createComputePipelineAsync,
    rawGroup = S.raw.createBindGroup;
  const build = async (code, entry, layout, label) => {
    device.pushErrorScope('validation');
    let job;
    try {
      job = rawPipe.call(device, {
        label: label || entry,
        layout,
        compute: { module: rawMod.call(device, { code, label: label || entry }), entryPoint: entry },
      });
    } catch (e) {
      job = Promise.reject(e);
    }
    const err = device.popErrorScope();
    const [r, x] = await Promise.all([job, err.catch(() => null)]);
    if (x) throw new Error(x.message);
    return r;
  };
  const ent = (binding, type) => ({ binding, visibility: 4, buffer: { type } });
  const layT = device.createBindGroupLayout({ entries: [ent(0, 'read-only-storage')] });
  const group = (layout, list) =>
    rawGroup.call(device, {
      layout,
      entries: list.map(([binding, r]) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
    });
  let asked = 0,
    shotIds = [];
  const MAIN = pc.lockLightFor || 'lock';
  const jobs = [],
    shades = new Map(),
    made = new Map(),
    info = new WeakMap();
  let svc = null,
    core = null,
    X = null,
    T = null,
    G = null,
    bufs = null,
    lean = null,
    finder = null,
    live = false,
    shotOn = [];
  const once = (key, f) => {
    let p = made.get(key);
    if (!p) made.set(key, (p = f()));
    return p;
  };
  const pair = (v, e, lays) =>
    once(v.lean, () => {
      const a = device.createPipelineLayout({ bindGroupLayouts: lays }),
        b = device.createPipelineLayout({ bindGroupLayouts: [...lays, layT] });
      return Promise.all([build(v.lean, e, a), build(v.full, e, b)]);
    });
  const note = (what) => (e) => {
    st.notes.push(what + ': ' + msg(e));
  };
  const about = (p) => {
    let k = info.get(p);
    if (k) return k;
    k = { kind: 0, res: null, label: '' };
    const a = S.pipes.get(p);
    if (a && a.kind === 'c') {
      k.label = a.label;
      const e = a.st.entryPoint;
      try {
        if (e === 'lightLean' && a.code.includes('olOwn')) {
          const L = readLean(a.code, e);
          if (!lean && K.sampling) lean = { L, pipe: p };
          if (lean && lean.pipe === p) {
            k.kind = 1;
            k.L = { u: L.u, own: L.own, out: L.out };
          }
        } else if (e === 'shade' && a.code.includes('smOwn')) {
          k.M = readMirror(a.code, e);
          k.kind = 2;
        }
      } catch (x) {
        if (st.notes.length < 20) st.notes.push(a.label + ': ' + msg(x));
      }
      if (!k.kind)
        try {
          k.res = readOther(a.code, e);
        } catch {
          k.res = null;
        }
    }
    info.set(p, k);
    return k;
  };
  let touch = new WeakMap(),
    pairs = new WeakMap();
  const texOf = (r) => (r instanceof GPUTexture ? r : W.views.get(r));
  const touches = (g) => {
    let t = touch.get(g);
    if (t !== undefined) return t;
    t = null;
    const l = S.entries.get(g);
    if (l)
      for (const e of l) {
        const x = texOf(e.resource);
        if (!x) continue;
        for (const n in T.views) if (T[n] === x) (t ||= []).push({ b: e.binding, n });
      }
    touch.set(g, t);
    return t;
  };
  const floats = (g, b) => {
    const r = S.groups.get(g)?.get(b);
    return r ? { k: r.k, f: new Float32Array(r.u.buffer, r.u.byteOffset, r.u.length) } : null;
  };
  const pairing = (A, ga, M, gm) => {
    let m = pairs.get(ga);
    if (!m) pairs.set(ga, (m = new WeakMap()));
    let P = m.get(gm);
    if (P !== undefined) return P;
    P = null;
    try {
      const ua = entryOf(ga, A.u),
        ta = bufOf(entryOf(ga, A.own)),
        tb = bufOf(entryOf(gm, M.own)),
        U = floats(gm, M.u);
      if (
        ua &&
        ta &&
        tb &&
        U &&
        U.f.length > 164 &&
        entryOf(ga, A.out) === T.views.hdr &&
        entryOf(gm, M.out) === T.views.hdr
      ) {
        let gap = true;
        const a = W.tabs.get(ta),
          b = W.tabs.get(tb);
        if (a && b) gap = !covered(a, b);
        else if (W.used.get(ta)?.with === tb && !W.used.get(ta).stale && !W.used.get(tb)?.stale)
          gap = W.used.get(ta).gap;
        if (a && b) {
          W.used.set(ta, { with: tb, gap, stale: false });
          W.used.set(tb, W.used.get(tb) || { stale: false });
        }
        P = {
          U,
          gap,
          ta,
          g: group(finder.lay, [
            [A.u, ua],
            [20, ta],
            [21, tb],
            [22, bufs.m],
            [23, gap ? bufs.k1 : bufs.k0],
          ]),
        };
      }
    } catch (e) {
      P = null;
    }
    m.set(gm, P);
    return P;
  };
  const held = [0, 1, 2].map(() => ({ p: null, g: null, w: 0, h: 0, g1: null }));
  const w = {
    enc: null,
    enc2: null,
    pass: null,
    pipe: null,
    gs: [null, null, null, null],
    odd: false,
    n: 0,
    holding: false,
    sky: false,
    bad: null,
    step: 0,
    A: null,
    ga: null,
    M: null,
    gm: null,
    render: false,
    no(why) {
      if (!this.bad) this.bad = why;
    },
    begin(e, d, render) {
      if (e === this.enc) {
        if (this.holding && this.n) {
          flush();
          this.no('lighting records more');
        }
        return;
      }
      if (e !== this.enc2 || this.step === 2 || !render) return;
      const L = d?.colorAttachments;
      if (!L) return;
      for (let i = 0; i < L.length; i++) {
        const c = L[i];
        if (!c) continue;
        const x = texOf(c.view);
        if (x === T.hdr) {
          if (!this.sky || c.loadOp !== 'load') this.no('a pass draws over the lit frame');
        } else if (x) for (const n in T.views) if (T[n] === x) this.no('a pass draws into ' + n);
      }
    },
    began(e, p) {
      if (e !== this.enc2 || this.step === 2) {
        this.pass = null;
        return;
      }
      this.pass = p;
      this.pipe = null;
      this.odd = false;
      this.gs[0] = this.gs[1] = this.gs[2] = this.gs[3] = null;
    },
    copy(e, n, a, b, c) {
      if (e === this.enc) {
        if (this.holding && this.n) {
          flush();
          this.no('lighting records more');
        }
        return;
      }
      if (e !== this.enc2) return;
      if (n === 'copyBufferToBuffer') {
        const d = typeof b === 'number' ? c : b;
        if (W.used.has(d)) W.used.get(d).stale = true;
        return;
      }
      if (this.step === 2) return;
      if (n === 'copyTextureToTexture' && (a?.texture === T.hdr || b?.texture === T.hdr))
        this.no('the lit frame is copied');
      else if ((n === 'copyTextureToTexture' || n === 'copyBufferToTexture') && b?.texture)
        for (const k in T.views) if (T[k] === b.texture) this.no('a target is overwritten');
    },
    draw(p) {
      if (this.sky && !W.blend.has(W.base.get(p) || p)) this.no('the sky blends');
    },
    bound(g) {
      if (!g || this.bad) return;
      const t = touches(W.orig.get(g) || g);
      if (t) for (let i = 0; i < t.length; i++) if (t[i].n === 'hdr') this.no('a pass reads the lit frame');
    },
    dispatch(x, y, z) {
      if (this.bad || this.step === 2 || !this.pipe) return;
      const k = about(W.base.get(this.pipe) || this.pipe),
        gs = this.gs;
      if (k.kind) {
        if (this.odd || x !== Math.ceil(T.width / 8) || y !== Math.ceil(T.height / 8) || z !== 1)
          return this.no('partial dispatch');
        const g = W.orig.get(gs[1]) || gs[1];
        if (k.kind === 1 && this.step === 0) {
          this.A = k.L;
          this.ga = g;
          this.step = 1;
          return;
        }
        if (k.kind === 2 && this.step === 1) {
          this.M = k.M;
          this.gm = g;
          this.step = 2;
          return;
        }
        return this.no('passes out of order');
      }
      for (let i = 0; i < 4; i++) {
        const g = gs[i];
        if (!g) continue;
        const t = touches(W.orig.get(g) || g);
        if (!t) continue;
        for (let j = 0; j < t.length; j++) {
          const use = k.res ? k.res.get(i * 1000 + t[j].b) : '?';
          if (!use) continue;
          if (t[j].n === 'hdr' ? use !== 'w' : use !== 'r') return this.no((k.label || 'a kernel') + ' uses ' + t[j].n);
        }
      }
    },
  };
  const clear = () => {
    w.bad = null;
    w.step = 0;
    w.A = w.ga = w.M = w.gm = w.pass = w.pipe = null;
    w.gs[0] = w.gs[1] = w.gs[2] = w.gs[3] = null;
  };
  const run = (c, h, p) => {
    c.setPipeline(p || h.p);
    c.setBindGroup(0, h.g);
    if (h.g1) c.setBindGroup(1, h.g1);
    c.dispatchWorkgroups(Math.ceil(h.w / 8), Math.ceil(h.h / 8));
  };
  function flush() {
    const n = w.n,
      was = W.watch;
    w.n = 0;
    w.holding = false;
    W.watch = null;
    for (let i = 0; i < n; i++) {
      const c = w.enc.beginComputePass(LABEL);
      run(c, held[i]);
      c.end();
    }
    W.watch = was;
  }
  const LABEL = { label: 'light' };
  const hold = (enc, p, g, ww, hh, g1, kind) => {
    if (!w.holding || enc !== w.enc) return false;
    if (kind !== w.n || (kind === 2 && !shades.has(p)) || (kind === 2 && (ww !== G.w || hh !== G.h))) {
      flush();
      w.no(kind === 2 && !shades.has(p) ? 'no fitted kernel for this frame' : 'unexpected lighting passes');
      return false;
    }
    const h = held[w.n++];
    h.p = p;
    h.g = g;
    h.w = ww;
    h.h = hh;
    h.g1 = g1 || null;
    return true;
  };
  function decide() {
    if (w.bad) return w.bad;
    if (w.step < 2) return w.step ? 'no steel pass' : 'no lean effect pass';
    const P = pairing(w.A, w.ga, w.M, w.gm);
    if (!P) return 'unknown bindings';
    const U = P.U;
    if (!U.k.ok || U.k.mapped) return 'unknown uniforms';
    if (!(U.f[76] > 0.5) || !(U.f[164] > 0)) return 'steel pass settings';
    if (U.f[70] > 0) return 'steel pass reads the lit frame';
    if (P.gap === false && W.used.get(P.ta)?.stale) return 'part table changed';
    chosen = P;
    return null;
  }
  let chosen = null,
    last = null,
    lastShot = -1;
  function emit(enc, P) {
    const c = enc.beginComputePass(LABEL),
      s = held[2],
      V = shades.get(s.p);
    run(c, held[0]);
    run(c, held[1]);
    c.setPipeline(finder.pipe);
    c.setBindGroup(0, bufs.g0);
    c.setBindGroup(1, P.g);
    c.dispatchWorkgroups(G.gx, G.gy);
    c.setPipeline(bufs.plan);
    c.setBindGroup(0, bufs.gp);
    c.dispatchWorkgroups(1);
    run(c, s, V.lean);
    c.setPipeline(V.full);
    c.setBindGroup(X.shade.length, bufs.gt);
    c.dispatchWorkgroupsIndirect(bufs.a, 0);
    c.end();
  }
  let planning = null;
  function fit(t) {
    if (bufs) for (const b of bufs.all) b.destroy();
    bufs = null;
    T = t;
    touch = new WeakMap();
    pairs = new WeakMap();
    last = null;
    G = null;
    const r = X?.rt();
    if (!r) return;
    G = grid(r.w, r.h);
    const mk = (size, usage) => device.createBuffer({ size, usage: usage | 8 });
    const b = {
      m: mk(G.gx * G.gy * 4, 128),
      t: mk(G.size * 4, 132),
      a: mk(16, 128 | 256),
      k0: mk(16, 64),
      k1: mk(16, 64),
    };
    b.all = [b.m, b.t, b.a, b.k0, b.k1];
    device.queue.writeBuffer(b.k1, 0, new Uint32Array([1, 0, 0, 0]));
    b.gt = group(layT, [[0, b.t]]);
    b.g0 = svc.bind(T, ['motion']);
    const g = G;
    bufs = b;
    if (live) {
      try {
        const p = device.createComputePipeline({
          label: 'locklight-plan',
          layout: 'auto',
          compute: { module: rawMod.call(device, { code: planner(g), label: 'locklight-plan' }), entryPoint: 'llPlan' },
        });
        b.gp = group(p.getBindGroupLayout(0), [
          [0, b.m],
          [1, b.t],
          [2, b.a],
        ]);
        b.plan = p;
        planning = Promise.resolve();
        return;
      } catch (e) {
        note('planner')(e);
      }
    }
    planning = build(planner(g), 'llPlan', 'auto', 'locklight-plan').then((p) => {
      if (bufs === b) {
        b.plan = p;
        b.gp = group(p.getBindGroupLayout(0), [
          [0, b.m],
          [1, b.t],
          [2, b.a],
        ]);
      }
    }, note('planner'));
    jobs.push(planning);
  }
  const seen = [];
  const K = (W.cur = {
    st,
    softs: new WeakSet(),
    soft: pc.lockLightSoft !== false,
    test: !!pc.lockLightTest,
    sampling: false,
    shade(c, code, job, ids) {
      core = c;
      X = c.lockLight;
      if (!X) return;
      if (asked || (ids && shotIds.includes(MAIN) && !ids.includes(MAIN))) return;
      const v = shadeVariants(code, X.shade.length);
      asked++;
      jobs.push(
        Promise.all([job, pair(v, 'shade_', X.shade)])
          .then(([p, [a, b]]) => {
            if (p) {
              shades.set(p, { lean: a, full: b });
              st.kernels++;
            }
          })
          .catch(note('shade')),
      );
    },
  });
  const why = [];
  const two = [null, null];
  const api = {
    /*                                                                                                                   */
    start(t, shots, sample, before, services) {
      svc = services;
      if (api.started) {
        if (lean) fit(t);
        return Promise.all([before, planning]).then(() => {});
      }
      api.started = true;
      T = t;
      t0 = performance.now();
      shotIds = shots.map((s) => s.id);
      try {
        K.sampling = true;
        for (let i = 0; i < shots.length; i++) {
          if (only && !only.includes(shots[i].id)) continue;
          try {
            sample((shots[i].t0 + shots[i].t1) / 2);
          } catch (e) {
            why[i] = msg(e);
          } finally {
            W.watch = null;
          }
        }
      } finally {
        K.sampling = false;
      }
      if (lean) {
        const L = lean.L;
        if (L.g0.join() !== '0,1,2,3,4,5,6,8,9') {
          st.notes.push('g-buffer layout');
          lean = null;
        } else {
          const lay = device.createBindGroupLayout({
            entries: [
              ent(L.u, 'uniform'),
              ent(20, 'read-only-storage'),
              ent(21, 'read-only-storage'),
              ent(22, 'storage'),
              ent(23, 'uniform'),
            ],
          });
          const pl = device.createPipelineLayout({ bindGroupLayouts: [svc.layout(['motion']), lay] });
          jobs.push(
            build(classifier(L), 'llFind', pl, 'locklight-find').then((pipe) => {
              finder = { pipe, lay };
            }, note('classifier')),
          );
        }
      }
      return Promise.resolve(before)
        .catch(() => {})
        .then(() => {
          if (lean && X) fit(t);
          return Promise.all(jobs);
        })
        .then(() => {
          if (!X) st.notes.push('no per-shot lighting kernels');
          if (finder && bufs?.plan && shades.size) {
            shots.forEach((s, i) => {
              const q = seen[i];
              if (!q) return;
              Object.assign(w, q, { step: 2, bad: null });
              const r = decide();
              if (r) why[i] = r;
              else {
                shotOn[i] = true;
                st.shots.push(s.id);
              }
            });
            clear();
          }
          st.why = st.shots.length ? 'idle' : why.find(Boolean) || st.notes[0] || 'nothing to skip';
          st.idle = {};
          shots.forEach((s, i) => {
            if (!shotOn[i]) st.idle[s.id] = why[i] || (only && !only.includes(s.id) ? 'not chosen' : st.why);
          });
          if (lean) lean.L = null;
          made.clear();
          jobs.length = 0;
          seen.length = 0;
          W.keep = false;
          W.tabs = new WeakMap();
          live = st.shots.length > 0;
          st.ms = Math.round(performance.now() - t0);
        })
        .catch(note('start'));
    },
    /*                                                                         */
    sample(fx, f) {
      const enc = (f.encoder = device.createCommandEncoder());
      clear();
      w.enc = null;
      w.enc2 = enc;
      w.sky = false;
      W.watch = w;
      try {
        if (fx.geometry) {
          W.watch = null;
          fx.geometry(f);
          W.watch = w;
        }
        fx.encode(enc, f);
      } finally {
        W.watch = null;
      }
      device.queue.submit([enc.finish()]);
      if (!w.bad && w.step === 2) seen[f.shotIndex] = { A: w.A, ga: w.ga, M: w.M, gm: w.gm };
      else why[f.shotIndex] = w.bad || (w.step ? 'no steel pass' : 'no lean effect pass');
      clear();
      w.enc2 = null;
    },
    /*                                                                        */
    begin(enc, f, profile) {
      st.active = false;
      if (!live) return false;
      if (!st.on) {
        st.why = 'switched off';
        return false;
      }
      if (!shotOn[f.shotIndex]) {
        st.why = 'shot not covered';
        return false;
      }
      if (!bufs?.plan || f.debugView || f.targets !== T) {
        st.why = 'targets';
        return false;
      }
      if (profile && !(last && lastShot === f.shotIndex)) return false;
      clear();
      w.enc = enc;
      w.enc2 = null;
      w.n = 0;
      w.holding = true;
      w.shot = f.shotIndex;
      core.hold = hold;
      W.watch = w;
      return true;
    },
    /*                                                               */
    split(enc, mk, profile) {
      w.holding = false;
      core.hold = null;
      if (w.n !== 3) {
        flush();
        W.watch = null;
        st.why = w.bad || 'unexpected lighting passes';
        st.skipped++;
        last = null;
        return enc;
      }
      if (profile) {
        W.watch = null;
        emit(enc, last);
        w.n = 0;
        st.active = true;
        return enc;
      }
      w.enc2 = mk();
      w.sky = true;
      return w.enc2;
    },
    effects() {
      w.sky = false;
    },
    /*                     */
    end() {
      W.watch = null;
      let r;
      try {
        r = decide();
      } catch (e) {
        r = msg(e);
      }
      if (r) {
        flush();
        st.why = r;
        st.skipped++;
        last = null;
      } else {
        emit(w.enc, chosen);
        w.n = 0;
        st.active = true;
        st.why = '';
        st.frames++;
        last = chosen;
        lastShot = w.shot;
      }
      first = w.enc;
      w.enc = w.enc2 = null;
      clear();
    },
    drop() {
      W.watch = null;
      if (core) core.hold = null;
      w.holding = false;
      w.n = 0;
      w.enc = w.enc2 = null;
    },
    submit(enc) {
      if (first) {
        two[0] = first.finish();
        two[1] = enc.finish();
        first = null;
        device.queue.submit(two);
        two[0] = two[1] = null;
      } else device.queue.submit([enc.finish()]);
    },
    dispose() {
      if (bufs) for (const b of bufs.all) b.destroy();
      bufs = null;
      live = false;
      if (W.cur === K) W.cur = null;
    },
  };
  let first = null;
  if (K.test)
    st.read = async () => {
      const r = device.createBuffer({ size: 16, usage: 9 }),
        e = device.createCommandEncoder();
      e.copyBufferToBuffer(bufs.t, 0, r, 0, 16);
      device.queue.submit([e.finish()]);
      await r.mapAsync(1);
      const o = [...new Uint32Array(r.getMappedRange())];
      r.destroy();
      return { tiles: o[0], of: G.gx * G.gy * 4 };
    };
  return api;
}
