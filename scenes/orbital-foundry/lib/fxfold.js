import { memo as __memo } from './memo.js';
import { lockLightCopy, lockLightGroup, lockLightFold, lockLightAlt } from './locklight.js';

import { fold, forgetParsed } from './fxfold_wgsl.js';
const S = (globalThis[Symbol.for('of.fxfold')] ||= {
  on: false,
  code: new WeakMap(),
  pipes: new WeakMap(),
  bufs: new WeakMap(),
  groups: new WeakMap(),
  entries: new WeakMap(),
  held: [],
  raw: {},
});
const MAXB = 65536,
  MIN_CODE = 4000,
  MAX_CODE = 400000;
const now = () => performance.now();
const warn = (what, e) => console.warn(`fx fold: ${what}. ` + String(e?.message || e).slice(0, 300));

if (!S.on && typeof GPUDevice !== 'undefined' && typeof GPUQueue !== 'undefined')
  try {
    const D = GPUDevice.prototype,
      Q = GPUQueue.prototype,
      E = GPUCommandEncoder.prototype,
      B = GPUBuffer.prototype;
    const hook = (P, n, f) => {
      const o = P[n];
      if (!o) return;
      S.raw[n] = o;
      P[n] = f(o);
    };
    hook(
      D,
      'createShaderModule',
      (o) =>
        function (d) {
          const m = o.call(this, d),
            c = d?.code;
          if (typeof c === 'string' && c.length >= MIN_CODE && c.length <= MAX_CODE && /uniform/.test(c))
            S.code.set(m, { code: c, label: d.label || '' });
          return m;
        },
    );
    const about = (d) => {
      const st = d?.compute || d?.fragment,
        k = st && S.code.get(st.module);
      if (!k) return null;
      return {
        code: k.code,
        kind: d.compute ? 'c' : 'r',
        d: { ...d },
        st: { ...st },
        label: d.label || k.label || st.entryPoint || 'kernel',
        info: undefined,
      };
    };
    for (const K of ['Compute', 'Render']) {
      hook(
        D,
        `create${K}PipelineAsync`,
        (o) =>
          function (d) {
            const r = o.call(this, d);
            try {
              const a = about(d);
              if (a)
                r.then(
                  (p) => {
                    S.pipes.set(p, a);
                  },
                  () => {},
                );
            } catch {}
            return r;
          },
      );
      hook(
        D,
        `create${K}Pipeline`,
        (o) =>
          function (d) {
            const p = o.call(this, d);
            try {
              const a = about(d);
              if (a) S.pipes.set(p, a);
            } catch {}
            return p;
          },
      );
    }
    hook(
      D,
      'createBuffer',
      (o) =>
        function (d) {
          const b = o.call(this, d);
          if (d && d.usage & 0x40 && !(d.usage & 0x83) && d.size <= MAXB && d.size >= 4) {
            const u = new Uint32Array(Math.ceil(d.size / 4));
            S.bufs.set(b, {
              u,
              b: new Uint8Array(u.buffer),
              ok: true,
              n: 0,
              mapped: !!d.mappedAtCreation,
              seen: -1,
              late: false,
            });
          }
          return b;
        },
    );
    hook(
      B,
      'getMappedRange',
      (o) =>
        function (...a) {
          const r = o.apply(this, a),
            k = S.bufs.get(this);
          if (k?.mapped) (k.ranges ||= []).push([a[0] || 0, r]);
          return r;
        },
    );
    hook(
      B,
      'unmap',
      (o) =>
        function () {
          const k = S.bufs.get(this);
          if (k?.mapped) {
            try {
              for (const [off, r] of k.ranges || []) k.b.set(new Uint8Array(r), off);
              k.n++;
            } catch {
              k.ok = false;
            }
            k.mapped = false;
            k.ranges = null;
          }
          return o.call(this);
        },
    );
    hook(
      D,
      'createBindGroup',
      (o) =>
        function (d) {
          const g = o.call(this, d);
          try {
            let m = null;
            const all = [];
            for (const e of d?.entries || []) {
              all.push({ binding: e.binding, resource: e.resource });
              const r = e?.resource,
                buf = r && (r.buffer || (typeof GPUBuffer !== 'undefined' && r instanceof GPUBuffer ? r : null)),
                k = buf && S.bufs.get(buf);
              if (k) {
                const off = r.offset || 0;
                if (off % 4) {
                  k.ok = false;
                  continue;
                }
                (m ||= new Map()).set(e.binding, { k, u: off ? k.u.subarray(off >> 2) : k.u });
              }
            }
            if (m) S.groups.set(g, m);
            S.entries.set(g, all);
          } catch {}
          return g;
        },
    );
    hook(
      Q,
      'writeBuffer',
      (o) =>
        function (b, off, data, at, n) {
          const r = S.bufs.get(b);
          if (r && r.ok)
            try {
              const view = ArrayBuffer.isView(data),
                k = (view && data.BYTES_PER_ELEMENT) || 1,
                s = (at || 0) * k,
                len = n === undefined ? data.byteLength - s : n * k;
              if (off + len <= r.b.length && len >= 0) {
                r.b.set(new Uint8Array(view ? data.buffer : data, (view ? data.byteOffset : 0) + s, len), off);
                r.n++;
              } else r.ok = false;
              if (r.seen >= 0) {
                r.late = true;
                for (const h of S.held) if (h.k === r && !holds(h.g, h.u)) r.ok = false;
              }
            } catch {
              r.ok = false;
            }
          return o.apply(this, arguments);
        },
    );
    hook(
      Q,
      'submit',
      (o) =>
        function (l) {
          if (S.touched?.length) release();
          return o.call(this, l);
        },
    );
    S.touched = [];
    const lose = (b) => {
      const r = b && S.bufs.get(b);
      if (r) r.ok = false;
    };
    for (const [n, pick] of [
      ['copyBufferToBuffer', (a) => (typeof a[1] === 'number' ? a[2] : a[1])],
      ['clearBuffer', (a) => a[0]],
      ['copyTextureToBuffer', (a) => a[1]?.buffer],
      ['resolveQuerySet', (a) => a[3]],
    ])
      hook(
        E,
        n,
        (o) =>
          function (...a) {
            lose(pick(a));
            return o.apply(this, a);
          },
      );
    S.on = true;
  } catch (e) {
    S.on = false;
  }
const touch = (k) => {
  if (k.seen < 0) {
    k.seen = 1;
    S.touched.push(k);
  }
};
const release = () => {
  for (const r of S.touched) r.seen = -1;
  S.touched.length = 0;
  S.held.length = 0;
};

const strip = (c) => c.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, ' ');
function layoutReader(C) {
  const defs = {},
    alias = {},
    K = {},
    memo = new Map();
  for (const m of C.matchAll(/\bstruct\s+(\w+)\s*\{([^}]*)\}/g)) defs[m[1]] = m[2];
  for (const m of C.matchAll(/\balias\s+(\w+)\s*=\s*([^;]+);/g)) alias[m[1]] = m[2].replace(/\s/g, '');
  for (const m of C.matchAll(/\bconst\s+(\w+)\s*(?::\s*\w+\s*)?=\s*([^;]+);/g)) K[m[1]] = m[2].replace(/\s/g, '');
  const count = (e, d = 0) => {
    if (d > 8 || e === undefined) throw new Error('count');
    e = e.replace(/^\((.*)\)$/, '$1');
    if (/^\d+[iu]?$/.test(e)) return parseInt(e);
    if (/^[A-Za-z_]\w*$/.test(e)) return count(K[e], d + 1);
    for (const ops of ['+-', '*/']) {
      let dep = 0;
      for (let i = e.length - 1; i > 0; i--) {
        const c = e[i];
        if (c === ')') dep++;
        else if (c === '(') dep--;
        else if (!dep && ops.includes(c)) {
          const a = count(e.slice(0, i), d + 1),
            b = count(e.slice(i + 1), d + 1);
          return c === '+' ? a + b : c === '-' ? a - b : c === '*' ? a * b : Math.floor(a / b);
        }
      }
    }
    throw new Error('count ' + e);
  };
  const up = (v, a) => Math.ceil(v / a) * a;
  const fields = (s) => {
    const out = [];
    let d = 0,
      a = 0;
    for (let i = 0; i <= s.length; i++) {
      const c = s[i];
      if (c === '<' || c === '(') d++;
      else if (c === '>' || c === ')') d--;
      else if ((c === ',' && !d) || i === s.length) {
        const q = s.slice(a, i).trim();
        if (q) out.push(q);
        a = i + 1;
      }
    }
    return out;
  };
  const type = (t, d = 0) => {
    t = t.replace(/\s/g, '');
    if (memo.has(t)) return memo.get(t);
    if (d > 8) throw new Error('deep');
    let r, m;
    if (alias[t]) r = type(alias[t], d + 1);
    else if (/^[fiu]32$/.test(t)) r = { k: 'v', t: t[0], n: 1, a: 4, s: 4 };
    else if ((m = /^vec([234])(?:([fiu])|<(f32|i32|u32)>)$/.exec(t))) {
      const n = +m[1];
      r = { k: 'v', t: (m[2] || m[3])[0], n, a: n === 2 ? 8 : 16, s: n * 4 };
    } else if ((m = /^mat([234])x([234])(?:f|<f32>)$/.exec(t))) {
      const a = m[3] === '2' ? 8 : 16;
      r = { k: 'm', a, s: a * +m[2] };
    } else if ((m = /^array<(.+),([^,<>]+)>$/.exec(t))) {
      const e = type(m[1], d + 1),
        st = up(e.s, e.a),
        n = count(m[2]);
      if (!(n > 0 && n < 16384)) throw new Error('count');
      r = { k: 'a', e, st, n, a: e.a, s: st * n };
    } else if (defs[t] !== undefined) {
      const f = [];
      let o = 0,
        a = 4;
      for (let q of fields(defs[t])) {
        let al = 0,
          sz = 0;
        q = q
          .replace(/@(align|size)\s*\(([^)]*)\)/g, (_, w, v) => {
            if (w === 'align') al = count(v.replace(/\s/g, ''));
            else sz = count(v.replace(/\s/g, ''));
            return '';
          })
          .trim();
        const i = q.indexOf(':');
        if (i < 0 || q.includes('@')) throw new Error('member');
        const e = type(q.slice(i + 1), d + 1),
          ea = Math.max(al, e.a);
        o = up(o, ea);
        f.push([q.slice(0, i).trim(), o, e]);
        o += Math.max(sz, e.s);
        a = Math.max(a, ea);
      }
      r = { k: 's', f, a, s: up(o, a) };
    } else throw new Error('type ' + t);
    memo.set(t, r);
    return r;
  };
  return (root) => {
    try {
      const T = type(root),
        map = new Map();
      const put = (k, e, o) => {
        if (e.k === 'v') map.set(k, { i: o >> 2, t: e.t, n: e.n });
        else if (e.k === 's') for (const [n, q, x] of e.f) put(k ? k + '.' + n : n, x, o + q);
        else if (e.k === 'a' && e.e.k !== 'm')
          for (let j = 0; j < e.n; j++) put(k ? k + '.' + j : String(j), e.e, o + j * e.st);
      };
      put('', T, 0);
      return map.size ? { map, n: Math.ceil(T.s / 4) } : null;
    } catch {
      return null;
    }
  };
}

const MOVING =
  /^(cam|camera|camPos|camDelta|eye|viewProj|vp|vpNJ|prevVp|res|hres|qres|jit|jitter|time|frame|frameIndex)$/i;
function inspect(a) {
  if (a.info !== undefined) return a.info;
  a.info = null;
  try {
    const C = strip(a.code),
      read = layoutReader(C),
      vars = [];
    const decl = [];
    for (const m of C.matchAll(/((?:@\w+\s*\([^)]*\)\s*)+)var\s*(?:<[^>]*>)?\s*(\w+)\s*:/g)) {
      const g = /@group\s*\(\s*(\d+)[iu]?\s*\)/.exec(m[1]),
        b = /@binding\s*\(\s*(\d+)[iu]?\s*\)/.exec(m[1]);
      if (g && b) decl.push({ g: +g[1], b: +b[1], name: m[2] });
    }
    for (const m of C.matchAll(/((?:@\w+\s*\([^)]*\)\s*)+)var\s*<\s*uniform\s*>\s*(\w+)\s*:\s*([^;]+);/g)) {
      const g = /@group\s*\(\s*(\d+)[iu]?\s*\)/.exec(m[1]),
        b = /@binding\s*\(\s*(\d+)[iu]?\s*\)/.exec(m[1]);
      if (!g || !b) continue;
      const ty = m[3].replace(/\s/g, '');
      if (ty === 'OfFrame') continue;
      const L = read(ty);
      if (L) vars.push({ name: m[2], g: +g[1], b: +b[1], L });
    }
    const stage = a.kind === 'c' ? 'compute' : 'fragment';
    let entry = a.st.entryPoint;
    if (!entry) {
      const all = [...C.matchAll(new RegExp('@' + stage + '\\b[^{;]*?\\bfn\\s+(\\w+)', 'g'))];
      if (all.length === 1) entry = all[0][1];
    }
    if (entry && vars.length && !/\bconst_assert\b/.test(C))
      a.info = { vars, decl, entry, auto: !a.d.layout || a.d.layout === 'auto' };
  } catch {}
  return a.info;
}
const plain = (t, f, u) =>
  t === 'f'
    ? Number.isFinite(f) && Math.abs(f) < 1e7 && (f === 0 || Math.abs(f) > 1e-20) && !Object.is(f, -0)
    : u < 1e8;
function holds(G, U) {
  const at = G.at,
    v = G.v;
  for (let k = 0; k < at.length; k++) if (U[at[k]] !== v[k]) return false;
  return true;
}
/*                                                                               */
export function foldKernel(code, info, samples, opt = { bake: 1, pass: 1, track: 1, once: 1, more: 1 }) {
  return __memo(
    'fx',
    [
      code,
      info.entry,
      info.auto,
      (() => {
        try {
          return digest(samples);
        } catch {
          return samples;
        }
      })(),
      opt,
    ],
    () => foldKernel0(code, info, samples, opt),
  );
}
function foldKernel0(code, info, samples, opt) {
  const X = new Map();
  info.vars.forEach((V, j) => {
    const L = samples.map((s) => s[j]);
    if (L.some((s) => !s || s.length < V.L.n)) return;
    const n = V.L.n,
      u = L[0].slice(0, n),
      f = new Float32Array(u.buffer),
      on = new Uint8Array(n);
    for (const [k, e] of V.L.map) {
      if (MOVING.test(k.split('.')[0])) continue;
      for (let c = 0; c < e.n; c++) {
        const i = e.i + c;
        if (plain(e.t, f[i], u[i]) && L.every((s) => s[i] === u[i])) on[i] = 1;
      }
    }
    if (on.some(Boolean)) X.set(V.name, { V, u, f, on, used: new Set() });
  });
  if (!X.size) return null;
  const known = (p, comps) => {
    const x = X.get(p[0]);
    if (!x) return null;
    const e = x.V.L.map.get(p.slice(1).join('.'));
    if (!e) return null;
    let row = null;
    for (const c of comps) {
      if (c >= e.n) continue;
      const i = e.i + c;
      if (!x.on[i]) continue;
      (row ||= new Array(e.n).fill(undefined))[c] = e.t === 'f' ? x.f[i] : e.t === 'u' ? x.u[i] : x.u[i] | 0;
      x.used.add(i);
    }
    if (row && e.t !== 'f') row.t = e.t;
    return row;
  };
  known.has = (p) => !!X.get(p[0])?.V.L.map.has(p.slice(1).join('.'));
  const R = fold(code, info.entry, known, opt);
  if (!R) return null;
  const G = [];
  for (const x of X.values())
    if (x.used.size) {
      const at = Uint32Array.from([...x.used].sort((a, b) => a - b));
      G.push({ g: x.V.g, b: x.V.b, G: { at, v: Uint32Array.from(at, (i) => x.u[i]) } });
    }
  if (!G.length) return null;
  let uses = null;
  if (info.auto) {
    const ids = new Set(strip(R.live).match(/(?<![.\w])[A-Za-z_]\w*/g));
    uses = [];
    for (const d of info.decl) if (ids.has(d.name)) (uses[d.g] ||= new Set()).add(d.b);
  }
  return { code: R.code, G, uses, settled: R.settled, loops: R.loops, size: R.size, removed: R.removed };
}

function digest(samples) {
  const a = samples[0],
    b = a.map((u, j) => {
      if (!u) return null;
      const w = u.slice();
      for (const s of samples) {
        const v = s[j];
        if (!v || v.length !== u.length) return null;
        for (let i = 0; i < u.length; i++) if (v[i] !== u[i]) w[i] = v[i];
      }
      w.k = u.k;
      return w;
    });
  return [a, b];
}

export function createFxFold(device, config) {
  const pc = { ...(config?.perfConfig || {}), ...(globalThis.__cfg?.perfConfig || {}) };
  const mode = pc.fxFold ?? globalThis.__cfg?.fxFold;
  if (
    !S.on ||
    mode === false ||
    mode === 'off' ||
    pc.lean === false ||
    globalThis.__recordPipes ||
    globalThis.__lightBake
  )
    return null;
  const stats = {
    kernels: 0,
    shared: 0,
    failed: 0,
    hits: 0,
    misses: 0,
    rebuilt: 0,
    samples: 0,
    whole: 0,
    sampleMs: 0,
    foldMs: 0,
    ms: 0,
    list: [],
  };
  const api = (globalThis.__fxFold = { on: true, stats, skip: null });
  let most = pc.fxFoldMax ?? 40;
  const shots = new Map(),
    made = new Map();
  let live = null,
    probe = null,
    started = false,
    dry = null;
  const FULL = { bake: 1, pass: 1, track: 1, once: 1, more: 1 },
    PLAIN = { bake: 1, more: 1 };
  const alike = (a) => (a.info.auto ? 'auto' : a.kind === 'c' ? a.d.layout : null);
  const compile = (a, base, code) => {
    const key = code + '\0' + a.info.entry + JSON.stringify(a.st.constants || {}),
      who = alike(a) || base;
    let per = made.get(who);
    if (!per) made.set(who, (per = new Map()));
    let p = per.get(key);
    if (p) return p;
    stats.kernels++;
    p = (async () => {
      device.pushErrorScope('validation');
      let job;
      try {
        const module = S.raw.createShaderModule.call(device, { code, label: a.label });
        const st = { ...a.st, module, entryPoint: a.info.entry };
        job =
          a.kind === 'c'
            ? S.raw.createComputePipelineAsync.call(device, { ...a.d, compute: st })
            : S.raw.createRenderPipelineAsync.call(device, { ...a.d, fragment: st });
      } catch (e) {
        job = Promise.reject(e);
      }
      const err = device.popErrorScope();
      const [r, x] = await Promise.all([job, err.catch(() => null)]);
      if (x) throw new Error(x.message);
      return r;
    })().catch((e) => {
      stats.failed++;
      if (mode === 'debug') warn(a.label + ' skipped', e);
      return null;
    });
    per.set(key, p);
    return p;
  };
  const regroup = (v, i, g) => {
    let r = v.map.get(g);
    if (!r) {
      const all = S.entries.get(g);
      if (!all) return null;
      r = S.raw.createBindGroup.call(device, {
        layout: v.pipe.getBindGroupLayout(i),
        entries: all.filter((e) => v.uses[i].has(e.binding)),
      });
      v.map.set(g, lockLightGroup(r, g));
    }
    return r;
  };
  const trial = async (v, gs) => {
    device.pushErrorScope('validation');
    let ok = true;
    try {
      v.uses.forEach((_, i) => {
        if (!gs[i] || !regroup(v, i, gs[i])) ok = false;
      });
    } catch {
      ok = false;
    }
    const err = await device.popErrorScope().catch(() => ({}));
    return ok && !err;
  };
  const usable = (samples) => samples.map((s) => s.map((u) => (u && u.k.ok && !u.k.late ? u : null)));
  const rewrite = (a, samples, opt = FULL) => {
    let v = null;
    const t0 = now();
    try {
      v = foldKernel(a.code, a.info, samples, opt);
    } catch (e) {
      if (mode === 'debug') warn(a.label, e);
    }
    stats.foldMs += now() - t0;
    return v;
  };
  const build = async (slot, samples, first) => {
    const { a, base } = slot;
    samples = usable(samples);
    for (const opt of [FULL, PLAIN]) {
      const v = opt === FULL && first !== undefined ? first : rewrite(a, samples, opt);
      if (!v) return null;
      const pipe = lockLightCopy(
        await (a.kind === 'c' ? lockLightFold(v.code, (c) => compile(a, base, c)) : compile(a, base, v.code)),
        base,
      );
      if (pipe) {
        const c = { pipe, G: v.G, uses: v.uses, map: new WeakMap() };
        if (c.uses && !(await trial(c, slot.gs))) {
          stats.failed++;
          if (mode === 'debug') warn(a.label + ' skipped', 'bindings');
          return null;
        }
        stats.list.push({
          shot: slot.shot,
          kernel: a.label,
          values: v.G.reduce((s, g) => s + g.G.at.length, 0),
          chars: [a.code.length, v.code.length],
          ...(slot.with > 1 ? { with: slot.with } : {}),
        });
        return c;
      }
    }
    return null;
  };
  const keeps = (v, w) =>
    !!v && v.settled >= w.settled - Math.max(1, Math.round(w.settled * 0.08)) && v.removed >= w.removed - w.size * 0.02;
  function group(list) {
    const { a } = list[0];
    for (const q of list) {
      q.d = digest(usable(q.samples));
      q.v = rewrite(a, q.d);
    }
    const own = list.filter((q) => q.v);
    if (own.length < 2 || mode === 'each') return own.map((q) => ({ list: [q], v: q.v, d: q.d }));
    const joint = (L, v) => {
      const d = L.flatMap((q) => q.d);
      v ??= rewrite(a, d);
      return L.every((q) => keeps(v, q.v)) ? { list: L, v, d, no: 0 } : null;
    };
    const v = rewrite(
        a,
        own.flatMap((q) => q.d),
      ),
      all = v && joint(own, v);
    if (all) return [all];
    const out = [];
    let rest = own;
    if (v && own.length > 2) {
      const loss = (q) =>
        Math.max(0, q.v.settled - v.settled) / Math.max(4, q.v.settled) +
        (4 * Math.max(0, q.v.removed - v.removed)) / Math.max(1, q.v.size);
      let seed = own.filter((q) => keeps(v, q.v));
      if (seed.length < 2) seed = [...own].sort((x, y) => loss(x) - loss(y)).slice(0, -1);
      const g = joint(seed);
      if (g) {
        out.push(g);
        rest = own.filter((q) => !seed.includes(q));
        if (rest.length === 1) g.no = 2;
      }
    }
    for (const q of rest) {
      let at = -1,
        g = null;
      for (const i of out.map((_, i) => i).sort((x, y) => out[y].list.length - out[x].list.length)) {
        if (out[i].no >= 2) continue;
        g = joint([...out[i].list, q]);
        at = i;
        if (g) break;
        out[i].no++;
      }
      if (g) out[at] = g;
      else out.push({ list: [q], v: q.v, d: q.d, no: 0 });
    }
    return out;
  }
  const read = (a, gs) =>
    a.info.vars.map((V) => {
      const r = gs[V.g] && S.groups.get(gs[V.g])?.get(V.b);
      return r && r.k.ok && !r.k.late && !r.k.mapped ? r : null;
    });
  const snap = (a, gs) =>
    read(a, gs).map((r, j) => {
      if (!r) return null;
      touch(r.k);
      const u = r.u.slice(0, a.info.vars[j].L.n);
      u.k = r.k;
      return u;
    });
  const fits = (v, gs) => {
    for (const g of v.G) {
      const r = gs[g.g] && S.groups.get(gs[g.g])?.get(g.b);
      if (!r || !r.k.ok || r.k.late || !holds(g.G, r.u)) return false;
    }
    for (const g of v.G) {
      const r = S.groups.get(gs[g.g]).get(g.b);
      touch(r.k);
      S.held.push({ k: r.k, u: r.u, g: g.G });
    }
    return true;
  };
  const choose = (base, gs) => {
    const slot = live.get(base);
    if (!slot || api.skip?.(slot.a.label)) return null;
    for (const v of slot.copies)
      if (fits(v, gs)) {
        stats.hits++;
        slot.miss = 0;
        return v;
      }
    stats.misses++;
    if (pc.fxFoldRebuild && !slot.busy && slot.tries < 3 && slot.worth) {
      if (++slot.miss >= 4) {
        (slot.more ||= []).push(snap(slot.a, gs));
        slot.gs = gs.slice();
        if (slot.more.length >= 6) {
          slot.busy = true;
          slot.tries++;
          const all = slot.tries === 1 ? [...slot.samples, ...slot.more] : slot.more;
          slot.samples = all;
          slot.more = null;
          setTimeout(
            () =>
              build(slot, all)
                .then((v) => {
                  if (v) {
                    slot.copies.unshift(v);
                    stats.rebuilt++;
                  } else slot.worth = false;
                })
                .finally(() => {
                  slot.busy = false;
                  slot.miss = 0;
                }),
            0,
          );
        }
      }
    }
    return null;
  };
  const big = (kind, args) =>
    kind === 'c'
      ? args
        ? (args[0] || 0) * (args[1] ?? 1) * (args[2] ?? 1) >= 512
        : true
      : args[0] <= 6 && (args[1] ?? 1) === 1;
  const watch = (p, kind) => {
    const setP = p.setPipeline,
      setG = p.setBindGroup,
      gs = [],
      ga = [];
    let base = null,
      cur = null,
      odd = false;
    const restore = () => {
      if (!cur) return;
      setP.call(p, base);
      if (cur.uses) for (let i = 0; i < ga.length; i++) if (ga[i]) setG.apply(p, ga[i]);
      cur = null;
    };
    p.setPipeline = function (q) {
      if (cur?.uses) for (let i = 0; i < ga.length; i++) if (ga[i]) setG.apply(p, ga[i]);
      cur = null;
      base = q;
      return setP.call(this, q);
    };
    p.setBindGroup = function (i, g, o) {
      gs[i] = g;
      ga[i] = arguments;
      if (o && (o.length || arguments[3])) {
        odd = true;
        restore();
      }
      if (cur?.uses) {
        const r = g && cur.uses[i] ? regroup(cur, i, g) : null;
        if (r) return setG.call(p, i, r);
        if (!cur.uses[i]) return setG.apply(p, arguments);
        restore();
      }
      return setG.apply(p, arguments);
    };
    const before = (args) => {
      if (!base || odd || dry?.geo) return;
      if (probe) {
        const a = S.pipes.get(base);
        if (!a || !big(kind, args) || !inspect(a)) return;
        if (a.info.auto && a.kind === 'r') return;
        let s = probe.get(base);
        if (!s) probe.set(base, (s = { a, base, samples: [], n: 0, frame: -1, gs: gs.slice() }));
        if (s.frame === probe.frame) {
          s.n++;
          return;
        }
        s.frame = probe.frame;
        s.samples.push(snap(a, gs));
        return;
      }
      const want = api.on && live.has(base) ? choose(base, gs) : null;
      if (want === cur) return;
      restore();
      if (!want) return;
      if (want.uses) {
        const mine = [];
        for (let i = 0; i < want.uses.length; i++)
          if (want.uses[i]) {
            mine[i] = gs[i] && regroup(want, i, gs[i]);
            if (!mine[i]) return;
          }
        mine.forEach((g, i) => setG.call(p, i, g));
      }
      setP.call(p, lockLightAlt(want.pipe));
      cur = want;
    };
    for (const n of kind === 'c' ? ['dispatchWorkgroups', 'dispatchWorkgroupsIndirect'] : ['draw']) {
      const o = p[n];
      p[n] = function (...args) {
        try {
          before(n.endsWith('Indirect') ? null : args);
        } catch (e) {
          restore();
        }
        return o.apply(this, args);
      };
    }
    if (kind === 'r')
      for (const n of ['drawIndexed', 'drawIndirect', 'drawIndexedIndirect', 'executeBundles']) {
        const o = p[n];
        p[n] = function (...args) {
          restore();
          return o.apply(this, args);
        };
      }
    return p;
  };
  const wrapEnc = (enc) => {
    const c = enc.beginComputePass,
      r = enc.beginRenderPass,
      own = [Object.hasOwn(enc, 'beginComputePass'), Object.hasOwn(enc, 'beginRenderPass')];
    enc.beginComputePass = (d) => {
      if (dry) dry.work = true;
      return watch(c.call(enc, d), 'c');
    };
    enc.beginRenderPass = (d) => {
      if (dry) dry.work = true;
      return watch(r.call(enc, d), 'r');
    };
    return () => {
      if (own[0]) enc.beginComputePass = c;
      else delete enc.beginComputePass;
      if (own[1]) enc.beginRenderPass = r;
      else delete enc.beginRenderPass;
    };
  };
  const COPIES = [
    'copyTextureToTexture',
    'copyBufferToBuffer',
    'clearBuffer',
    'copyBufferToTexture',
    'copyTextureToBuffer',
    'resolveQuerySet',
  ];
  const encode = (fx, enc, f) => {
    let undo = null;
    if (probe) undo = wrapEnc(enc);
    else if (api.on && (live = shots.get(f.shotIndex) || null)) undo = wrapEnc(enc);
    if (!undo) return fx.encode(enc, f);
    try {
      return fx.encode(enc, f);
    } finally {
      live = null;
      undo();
    }
  };
  return {
    stats,
    /*                                */
    encode,
    /*
     */
    sample(fx, f) {
      if (!probe) return;
      const enc = (f.encoder = device.createCommandEncoder()),
        D = (dry = { work: false, geo: false });
      for (const n of COPIES) {
        const o = enc[n];
        if (o)
          enc[n] = function (...a) {
            D.work = true;
            return o.apply(enc, a);
          };
      }
      try {
        wrapEnc(enc);
        if (fx.geometry) {
          D.geo = true;
          fx.geometry(f);
          D.geo = false;
        }
        fx.encode(enc, f);
        const cb = enc.finish();
        if (D.work) device.queue.submit([cb]);
      } finally {
        dry = null;
        release();
      }
    },
    /*
     */
    start(E) {
      if (started) return Promise.resolve();
      started = true;
      const t0 = now(),
        jobs = [],
        by = new Map();
      most = pc.fxFoldMax ?? Math.max(40, 8 * E.shots.length);
      const film = E.shots.reduce((q, s) => q + Math.max(0, s.t1 - s.t0), 0) || 1,
        rate = Math.min(1.2, 48 / film);
      let count = 0;
      const sampleShot = (s, full) => {
        const P = (probe = new Map());
        P.frame = 0;
        const len = s.t1 - s.t0,
          at = (u) => s.t0 + Math.max(0, Math.min(len - 2e-3, len * u));
        const n = Math.max(2, Math.round(pc.fxFoldSamples ?? Math.max(4, Math.min(12, len * rate))));
        const last = Math.max(1, Math.round(n / 3)),
          order = [...Array(n + 1).keys()].filter((k) => k !== last).concat(last);
        const run = (t, c, free) => {
          P.frame++;
          stats.samples++;
          if (full) stats.whole++;
          E.run(t, c || E.camAt(t), !!free, full);
        };
        try {
          run(at(0.5));
          if (!P.size) return P;
          run(at(0.5) + 1 / 60);
          run(at(0.5) + 1 / 60);
          for (const k of order) run(at(k / n));
          const t = at(last / n),
            c = E.camAt(t),
            d = Math.hypot(c.target[0] - c.position[0], c.target[1] - c.position[1], c.target[2] - c.position[2]) || 1,
            e = d * 0.05;
          run(
            t,
            {
              ...c,
              position: [c.position[0] + e, c.position[1] - e * 0.7, c.position[2] + e * 1.3],
              fovY: c.fovY * 1.04,
            },
            true,
          );
          return P;
        } finally {
          probe = null;
        }
      };
      try {
        E.shots.forEach((s, i) => {
          let P;
          try {
            P = sampleShot(s, !!E.whole);
          } catch (err) {
            try {
              P = sampleShot(s, true);
            } catch (e2) {
              warn('sampling ' + (s.id || i), e2);
              return;
            }
          }
          for (const [base, q] of P) {
            if (q.n || q.samples.length < 4) continue;
            if (count >= most) break;
            count++;
            const slot = { ...q, i, shot: s.id ?? i, copies: [], miss: 0, tries: 0, busy: false, worth: true };
            const who = alike(q.a) || base,
              key = q.a.code + '\0' + q.a.info.entry + JSON.stringify(q.a.st.constants || {});
            let per = by.get(who);
            if (!per) by.set(who, (per = new Map()));
            if (!per.has(key)) per.set(key, []);
            per.get(key).push(slot);
          }
        });
      } finally {
        probe = null;
      }
      stats.sampleMs = Math.round(now() - t0);
      const lists = [...by.values()]
        .flatMap((per) => [...per.values()])
        .sort((x, y) => y[0].a.code.length - x[0].a.code.length);
      for (const list of lists) {
        let groups;
        try {
          groups = group(list);
        } catch (e) {
          warn(list[0].a.label, e);
          continue;
        }
        for (const g of groups) {
          if (g.list.length > 1) stats.shared += g.list.length - 1;
          for (const slot of g.list) {
            slot.with = g.list.length;
            jobs.push(
              build(slot, g.d, g.v).then((v) => {
                if (!v) return;
                slot.copies.push(v);
                let M = shots.get(slot.i);
                if (!M) shots.set(slot.i, (M = new Map()));
                M.set(slot.base, slot);
              }),
            );
          }
        }
        for (const q of list) q.v = q.d = null;
      }
      forgetParsed();
      const all = Promise.all(jobs).then(
        () => {
          stats.ms = Math.round(now() - t0);
          stats.foldMs = Math.round(stats.foldMs);
          made.clear();
        },
        (e) => warn('off', e),
      );
      return all;
    },
  };
}
