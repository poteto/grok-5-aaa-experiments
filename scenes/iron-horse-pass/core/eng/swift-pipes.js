//
//
//
//
//
import { gunzip, unpack } from '../util.js';
import * as PJ from '../../parts.js';
import { briskBc, briskBcEnd } from './brisk-pipes-bc.js';
import { briskShave } from './brisk-pipes-shave.js';
import { lateOpen, earlyModule, sameModule, lateLayout } from './open-speed-late.js';

const FILE = 'materials-swift-pipes.bin';
//
const OTHER = ['only', 'without', 'isolate', 'nooverlap', 'nolight', 'acc', 'airlive', 'oldrock'];

export function hash(s) {
  let a = 0x811c9dc5 | 0,
    b = 0x9e3779b9 | 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul(b + c, 0x85ebca6b) ^ (b >>> 13);
  }
  return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36) + '.' + s.length.toString(36);
}
//
//
export function literals(s) {
  const out = [],
    st = [],
    n = s.length,
    id = /[\w$]/,
    kw = /^(return|typeof|case|in|of|else|do|void|yield|await|throw)$/;
  let i = 0,
    depth = 0,
    prev = '';
  const tpl = () => {
    const a = i;
    while (i < n) {
      const c = s.charCodeAt(i);
      if (c === 92) i += 2;
      else if (c === 96) {
        out.push(s.slice(a, i));
        i++;
        prev = 'a';
        return;
      } else if (c === 36 && s.charCodeAt(i + 1) === 123) {
        out.push(s.slice(a, i));
        i += 2;
        st.push(depth);
        depth = 0;
        prev = '{';
        return;
      } else i++;
    }
    out.push(s.slice(a));
  };
  while (i < n) {
    const c = s[i],
      d = s[i + 1];
    if (c <= ' ') {
      i++;
      continue;
    }
    if (c === '/' && d === '/') {
      i = s.indexOf('\n', i);
      if (i < 0) break;
      continue;
    }
    if (c === '/' && d === '*') {
      i = s.indexOf('*/', i + 2);
      if (i < 0) break;
      i += 2;
      continue;
    }
    if (c === '"' || c === "'") {
      const a = ++i;
      while (i < n && s[i] !== c && s[i] !== '\n') i += s[i] === '\\' ? 2 : 1;
      if (i - a >= 24) out.push(s.slice(a, i));
      i++;
      prev = 'a';
      continue;
    }
    if (c === '`') {
      i++;
      tpl();
      continue;
    }
    if (c === '/' && (prev === '' || prev === 'kw' || '(,=:[!&|?{};+-*%<>~^'.includes(prev))) {
      let k = i + 1,
        cls = false;
      for (; k < n && s[k] !== '\n' && (cls || s[k] !== '/'); k++) {
        if (s[k] === '\\') k++;
        else if (s[k] === '[') cls = true;
        else if (s[k] === ']') cls = false;
      }
      if (s[k] === '/') {
        i = k + 1;
        prev = 'a';
        continue;
      }
    }
    if (c === '{') depth++;
    else if (c === '}') {
      if (!depth && st.length) {
        depth = st.pop();
        i++;
        tpl();
        continue;
      }
      depth--;
    }
    if (id.test(c)) {
      const a = i;
      while (i < n && id.test(s[i])) i++;
      prev = kw.test(s.slice(a, i)) ? 'kw' : 'a';
      continue;
    }
    prev = c;
    i++;
  }
  return out.join('');
}

const varints = (b) => {
  const o = [];
  let v = 0,
    m = 1;
  for (const c of b) {
    v += (c & 127) * m;
    if (c & 128) m *= 128;
    else {
      o.push(v);
      v = 0;
      m = 1;
    }
  }
  return o;
};
const unzz = (z) => (z % 2 ? -(z + 1) / 2 : z / 2);
//
export function mark(s, p) {
  let h = 0x811c9dc5 | 0;
  for (let i = Math.max(0, p - 8); i < p + 24; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 7) & 255;
}

//
export function spans(C) {
  const L = varints(C.ol),
    N = varints(C.oc),
    P = varints(C.op),
    base = [0];
  for (const f of C.meta.files) base.push(base[base.length - 1] + f[1]);
  const at = [],
    grp = [],
    groups = [],
    last = [];
  let cur = 0,
    f = 0;
  for (let i = 0; i < N.length; i++) {
    const c = N[i],
      p = cur + unzz(P[i]);
    cur = p + c;
    at.push(p);
    if (!c) {
      grp.push(-1);
      continue;
    }
    while (p < base[f]) f--;
    while (p >= base[f + 1]) f++;
    const q = p - base[f];
    let g = last[f];
    if (g === undefined || Math.abs(q - groups[g][2]) > 256 || Math.abs(q - groups[g][1]) > 400) {
      g = last[f] = groups.length;
      groups.push([f, q, q]);
    }
    groups[g][2] = q + c;
    grp.push(g);
  }
  return { L, N, at, grp, groups, base };
}
//
function shifts(s, n, G, marks) {
  const dl = s.length - n,
    out = new Map();
  let sh = 0;
  for (const g of G.slice().sort((x, y) => x[1] - y[1])) {
    const p = g[1],
      w = marks[g[3]];
    let f = [sh, dl, 0].find((c) => p + c >= 0 && mark(s, p + c) === w);
    for (let r = 1; f === undefined && s && r < 300; r++)
      f = [sh + r, sh - r].find((c) => p + c >= 0 && mark(s, p + c) === w);
    if (f !== undefined) sh = f;
    out.set(g[3], sh);
  }
  return out;
}

//
//
export function rebuilder(C, get) {
  const M = C.meta,
    lit = new TextDecoder().decode(C.text),
    { L, N, at, grp, groups, base } = spans(C);
  const ia = varints(C.ia),
    il = varints(C.il),
    seg = [0];
  for (const l of varints(C.sl)) seg.push(seg[seg.length - 1] + l);
  for (let i = 0, e = 0; i < ia.length; i++) {
    ia[i] = e + unzz(ia[i]);
    e = ia[i] + il[i];
  }
  const byFile = M.files.map(() => []);
  groups.forEach((g, i) => {
    g[3] = i;
    byFile[g[0]].push(g);
  });
  const files = M.files.map(([f, n], i) =>
    get(f)
      .then(
        (s) => literals(s),
        () => '',
      )
      .then((s) => [s, s.length === n ? null : shifts(s, n, byFile[i], C.mk)]),
  );
  const src = [];
  let li = 0,
    k = 0,
    a = 0,
    i = 0,
    T = '';
  return async () => {
    if (k >= M.mods.length) return null;
    const [h, n, ops, need] = M.mods[k++];
    while (src.length < need) src.push(await files[src.length]);
    const o = [];
    for (const e = i + ops; i < e; i++) {
      if (L[i]) {
        o.push(lit.slice(li, li + L[i]));
        li += L[i];
      }
      if (N[i]) {
        const g = grp[i],
          f = groups[g][0],
          [s, sh] = src[f],
          p = Math.max(0, at[i] - base[f] + (sh ? sh.get(g) : 0));
        const c = s.slice(p, p + N[i]);
        o.push(c.length === N[i] ? c : c.padEnd(N[i]));
      }
    }
    T += o.join('');
    const t = [];
    for (const e = a + n; a < e; a++) t.push(T.slice(seg[ia[a]], seg[ia[a] + il[a]]));
    const s = t.join('').slice(0, -1);
    return [h, hash(s) === h ? s : null];
  };
}

//
function canon(v) {
  if (v === null || typeof v !== 'object') return v;
  if (v instanceof Map) v = Object.fromEntries(v);
  if (typeof v[Symbol.iterator] === 'function') return Array.from(v, (x) => (x === undefined ? null : canon(x)));
  const o = {};
  for (const k of Object.keys(v).sort()) {
    if (k === 'label' || v[k] === undefined) continue;
    o[k] = canon(v[k]);
  }
  return o;
}

function binder(dev) {
  const views = new Map();
  const view = (format, n, slot) => {
    const k = format + n + slot;
    let v = views.get(k);
    if (!v)
      views.set(
        k,
        (v = dev
          .createTexture({ size: [4, 4], format, sampleCount: n, usage: GPUTextureUsage.RENDER_ATTACHMENT })
          .createView()),
      );
    return v;
  };
  return (pipe, d) => {
    dev.pushErrorScope('validation');
    try {
      run(pipe, d);
    } finally {
      dev.popErrorScope().catch(() => {});
    }
  };
  function run(pipe, d) {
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
      p = e.beginRenderPass(desc);
    }
    p.setPipeline(pipe);
    p.end();
    dev.queue.submit([e.finish()]);
  }
}

//
function track(dev) {
  const nat = {};
  for (const k of [
    'createShaderModule',
    'createBindGroupLayout',
    'createPipelineLayout',
    'createRenderPipeline',
    'createComputePipeline',
    'createRenderPipelineAsync',
    'createComputePipelineAsync',
  ])
    nat[k] = dev[k].bind(dev);
  const mods = new WeakMap(),
    bgls = new WeakMap(),
    pls = new WeakMap();
  const T = { nat, mods, bgls, pls };
  dev.createBindGroupLayout = (d) => {
    const l = nat.createBindGroupLayout(d);
    try {
      bgls.set(l, canon({ entries: d.entries }));
    } catch {}
    return l;
  };
  dev.createPipelineLayout = (d) => {
    const l = nat.createPipelineLayout(d);
    try {
      const a = Array.from(d.bindGroupLayouts, (b) => (b ? bgls.get(b) : null));
      if (!a.includes(undefined)) pls.set(l, a);
    } catch {}
    return l;
  };
  T.form = (d) => {
    const st = (s) => {
      if (!s) return undefined;
      const m = mods.get(s.module);
      if (!m) throw 0;
      return { ...s, module: m.h };
    };
    const layout = !d.layout || d.layout === 'auto' ? 'auto' : pls.get(d.layout);
    if (!layout) throw 0;
    return canon({ ...d, layout, compute: st(d.compute), vertex: st(d.vertex), fragment: st(d.fragment) });
  };
  return T;
}

export function swiftPipes(dev, query, options = {}) {
  briskBc(dev, query, options);
  lateOpen(dev, () => briskShave(dev, query, options));
  const h = start(dev, query, options);
  (globalThis.__swiftStats ||= {}).pipes = h.stats;
  return briskBcEnd(dev, h);
}
function start(dev, query, options) {
  const off = { done() {}, stats: null };
  if (globalThis.__swiftRecPipes) return globalThis.__swiftRecPipes(dev, { track, hash });
  if (
    query.get('swift.pipes') === '0' ||
    options.baking ||
    options.quality === 'ref' ||
    options.isolate ||
    options.debug
  )
    return off;
  if (query.get('q') === 'ref' || OTHER.some((k) => query.has(k)) || !(PJ.ASSETS || []).includes(FILE)) return off;
  const WIDTH = 2,
    BINDS = 1;
  const T = track(dev),
    bind = binder(dev),
    t0 = performance.now();
  const S = { hits: 0, misses: 0, early: 0, stolen: 0, dropped: 0, total: 0 };
  const table = new Map(),
    made = new Map(),
    given = new Map();
  let list0 = [];
  let guardNext = null,
    open = true,
    stop = false,
    held = true,
    queue = [],
    flying = 0,
    bq = [],
    binding = 0;
  const pumpBind = () => {
    while (binding < BINDS && bq.length) {
      const e = bq.shift();
      if (e.bound) continue;
      e.bound = true;
      binding++;
      try {
        bind(e.pipe, e.d);
      } catch {}
      dev.queue
        .onSubmittedWorkDone()
        .catch(() => {})
        .then(() => {
          binding--;
          pumpBind();
        });
    }
  };
  const build = (e) => {
    if (e.p) return e.p;
    let d, p0;
    try {
      d = e.make();
      p0 = d.compute ? T.nat.createComputePipelineAsync(d) : T.nat.createRenderPipelineAsync(d);
    } catch (x) {
      p0 = Promise.reject(x);
    }
    e.p = p0.then((p) => {
      e.pipe = p;
      if (!d.compute && open) {
        if (e.taken) {
          e.bound = true;
          try {
            bind(p, e.d);
          } catch {}
        } else {
          bq.push(e);
          bq.sort((a, b) => a.rank - b.rank);
          pumpBind();
        }
      }
      return p;
    });
    e.p.catch(() => {
      e.bad = true;
    });
    return e.p;
  };
  const pump = () => {
    while (open && flying < WIDTH && queue.length) {
      const e = queue.shift();
      if (e.p) continue;
      flying++;
      S.early++;
      build(e)
        .catch(() => {})
        .then(() => {
          flying--;
          pump();
        });
    }
  };
  const ready = (async () => {
    const r = await fetch(new URL('../../assets/' + FILE, import.meta.url));
    if (!r.ok) return;
    const C = unpack(await gunzip(await r.arrayBuffer())),
      M = C.meta;
    if (M.v !== 2) return;
    const next = rebuilder(C, (f) =>
      fetch(new URL('../../' + f, import.meta.url)).then((r) => {
        if (!r.ok) throw 0;
        return r.text();
      }),
    );
    const code = new Map(),
      list = [];
    const mod = (h) => {
      let m = made.get(h) || (code.get(h) != null ? null : given.get(h));
      if (!m) {
        m = earlyModule(dev, M.pipes, h, code.get(h), () => T.nat.createShaderModule({ code: code.get(h) }));
        made.set(h, m);
        T.mods.set(m, { h });
      }
      return m;
    };
    M.bgls = M.bgls.map(lateLayout);
    const bg = M.bgls.map((b) => T.nat.createBindGroupLayout(b)),
      lay = M.bgls.map((b) => canon(b));
    const pl = new Map();
    M.pipes.forEach((q, i) => {
      const d = { ...q.d, layout: q.d.layout === 'auto' ? 'auto' : q.d.layout.map((j) => lay[j]) };
      const key = JSON.stringify(canon(d));
      const st = (s) => s && { ...s, module: mod(s.module) };
      const make = () => {
        let layout = 'auto';
        if (q.d.layout !== 'auto') {
          const k = q.d.layout.join();
          layout = pl.get(k);
          if (!layout)
            pl.set(k, (layout = T.nat.createPipelineLayout({ bindGroupLayouts: q.d.layout.map((j) => bg[j]) })));
        }
        const o = { ...q.d, layout, label: q.label };
        for (const s of ['compute', 'vertex', 'fragment']) if (q.d[s]) o[s] = st(q.d[s]);
        return o;
      };
      const hs = ['compute', 'vertex', 'fragment'].filter((s) => q.d[s]).map((s) => q.d[s].module);
      const e = { d, make, rank: i, label: q.label, key, hs, alone: q.alone || 0 };
      if (!table.has(key)) {
        table.set(key, e);
        list.push(e);
      }
    });
    list0 = list;
    S.total = table.size;
    S.readyMs = Math.round(performance.now() - t0);
    //
    //
    let go;
    const head = new Promise((r) => {
      go = r;
      setTimeout(r, 500);
    });
    /*guard-001*/ //
    const alone = query.get('swift.guard') === '0' ? [] : list.filter((e) => e.alone && !e.d.compute);
    if (alone.length) {
      const pre = [],
        have = () => alone.every((e) => e.hs.every((x) => code.has(x)));
      for (let m; !have() && (m = await next());) {
        pre.push(m);
        code.set(m[0], m[1]);
      }
      guardNext = async () => (pre.length ? pre.shift() : next());
      S.alone = 0;
      const ts = performance.now();
      let cap;
      await Promise.race([
        (async () => {
          for (const e of alone) {
            if (!open || e.hs.some((x) => code.get(x) == null)) continue;
            e.bound = true;
            S.early++;
            S.alone++;
            try {
              const p = await build(e);
              bind(p, e.d);
              await dev.queue.onSubmittedWorkDone();
            } catch {}
          }
        })(),
        new Promise((r) => {
          cap = setTimeout(r, 30000);
        }),
      ]);
      clearTimeout(cap);
      S.aloneMs = Math.round(performance.now() - ts);
    }
    (async () => {
      let t = performance.now(),
        m,
        j = 0;
      while (open && !stop && (m = await (guardNext || next)())) {
        const [h, s] = m;
        if (s == null) {
          S.dropped++;
          for (const e of list) if (!e.p && e.hs.includes(h)) e.gone = true;
        }
        code.set(h, s);
        //
        for (; j < list.length; j++) {
          const e = list[j];
          if (e.p || e.gone) continue;
          if (!e.hs.every((x) => code.has(x))) break;
          queue.push(e);
        }
        if (queue.length) {
          pump();
          S.firstMs ??= Math.round(performance.now() - t0);
        }
        if (S.early >= WIDTH) go();
        if (S.early >= WIDTH && performance.now() - t > 8) {
          await (globalThis.scheduler?.yield?.() ?? new Promise((r) => setTimeout(r)));
          t = performance.now();
        }
      }
      S.textMs = Math.round(performance.now() - t0);
    })()
      .catch((e) => {
        console.warn('swift.pipes stopped:', e);
      })
      .finally(go);
    await head;
    held = false;
  })().catch((e) => {
    console.warn('swift.pipes off:', e);
  });
  dev.createShaderModule = (d) => {
    const h = hash(d.code);
    let m = made.get(h);
    if (m && open && !sameModule(dev, m)) {
      made.delete(h);
      for (const e of list0) if (e.hs.includes(h)) e.gone = true;
      m = null;
    }
    if (m && open && sameModule(dev, m)) {
      made.delete(h);
      if (d.label) m.label = d.label;
      return m;
    }
    m = T.nat.createShaderModule(d);
    T.mods.set(m, { h });
    if (open && !given.has(h)) given.set(h, m);
    return m;
  };
  const take = (d) => {
    let key;
    try {
      key = JSON.stringify(T.form(d));
    } catch {
      return null;
    }
    const e = table.get(key);
    if (!e || e.taken) return null;
    e.taken = true;
    if (e.gone) S.misses++;
    else S.hits++;
    return e;
  };
  const missed = (d) => {
    S.misses++;
    if (S.misses > 12 && S.misses > S.hits) {
      queue = [];
      stop = true;
    }
  };
  for (const k of ['createRenderPipelineAsync', 'createComputePipelineAsync'])
    dev[k] = (d) => {
      if (!open) return T.nat[k](d);
      const go = () => {
        const e = take(d);
        if (!e) {
          missed(d);
          return T.nat[k](d);
        }
        if (e.gone) return T.nat[k](d);
        if (!e.p) S.stolen++;
        if (e.pipe && !e.bound && !e.d.compute) {
          e.bound = true;
          try {
            bind(e.pipe, e.d);
          } catch {}
        }
        return build(e).catch(() => T.nat[k](d));
      };
      if (held && k === 'createComputePipelineAsync' && /^(matpack|matmip|tile )/.test(d?.label || '')) return go();
      return held ? ready.then(go) : go();
    };
  for (const k of ['createRenderPipeline', 'createComputePipeline'])
    dev[k] = (d) => {
      if (open) {
        let key;
        try {
          key = JSON.stringify(T.form(d));
        } catch {}
        const e = key && table.get(key);
        if (e && !e.taken && e.pipe) {
          e.taken = true;
          S.hits++;
          return e.pipe;
        }
      }
      return T.nat[k](d);
    };
  return {
    stats: S,
    done() {
      open = false;
      queue = [];
      bq = [];
      table.clear();
      made.clear();
      given.clear();
      S.doneMs = Math.round(performance.now() - t0);
    },
  };
}
