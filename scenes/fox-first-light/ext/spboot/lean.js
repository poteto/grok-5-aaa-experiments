import './base.js';
import { W } from './watch.js';
import { adapt } from './adapt.js';
import { rowsOf, moveTo } from './rows.js';
import { sources, inputs, peek } from './ahead.js';
import { readKept, hasKept, unpackTree, hashOf, optional } from './spkeep.js';

const pending = hasKept('lean', {}) ? readKept('lean', {}).then(unpackTree) : null;
if (pending && W.ok) W.on = true;

export const leanKey = (O) => hashOf(1, O.seed ?? 1, !!O.fullClock);

const msg = (e) =>
  String(e?.message || e)
    .split('\n')[0]
    .slice(0, 100);
const inc = (o, k) => {
  o[k] = (o[k] || 0) + 1;
};

export async function lean(ctx, K, s, warm) {
  const r = ctx.renderer,
    dev = r.device,
    O = ctx.options || {};
  if (!pending || !W.ok || !W.on) return null;
  const [rec, core, src] = await Promise.all([pending, optional('../core.js'), sources()]);
  if (!rec || rec.v !== 2 || !(rec.stages instanceof Map) || rec.key !== leanKey(O) || !r.frameBuf) {
    W.stop();
    if (rec) s.leanOff = 'no record for these settings';
    return null;
  }
  const rep = (s.lean = { n: 0, miss: 0 });
  const flying = new Set(),
    list = [],
    mods = new Map(),
    kin = new Map(),
    guards = new Map();
  let ms = 0,
    live = false,
    spent = 0;
  const known = new Set(rec.known || []);
  const exts = Array.isArray(core?.EXTS) ? core.EXTS : [];
  if (!W.mir.has(r.frameBuf)) {
    const u = new Uint32Array(r.frameBuf.size >> 2);
    W.mir.set(r.frameBuf, { b: r.frameBuf, u, u8: new Uint8Array(u.buffer), ver: 0, lost: false, used: false });
  }
  const quiet = (f) => {
    dev.pushErrorScope('validation');
    try {
      return f();
    } finally {
      dev.popErrorScope().catch(() => {});
    }
  };
  const why = (t) => {
    if ((rep.why ||= []).length < 4) rep.why.push(t);
  };
  const X = rec.rows,
    shift = new Map(),
    owner = new Map();
  for (const [name, at, n] of X.list) {
    const e = exts.find((e) => e?.name === name);
    shift.set(name, e && e.data === n && Number.isInteger(e._d) ? (e._d - at) * 4 : null);
    owner.set(name, e);
  }
  const rowOf = (i) => {
    if (i < X.at) return null;
    const q = (i - X.at) >> 2;
    return X.list.find((e) => q >= e[1] && q < e[1] + e[2]);
  };
  const moved =
    [...shift.values()].some((d) => d !== 0) ||
    (X.store || []).some(([name, at, n]) => {
      const e = exts.find((e) => e?.name === name);
      return !e || e._s !== at || e.store !== n;
    });
  let changed = null;
  const cause = new Map();
  const differs = () => {
    if (changed) return changed;
    changed = new Set();
    try {
      const I = rec.inputs;
      if (I) {
        const now = inputs(src, core, O),
          groups = new Set(I.groups);
        for (const k of new Set([...Object.keys(I.v), ...Object.keys(now)])) {
          const g = k.split('.')[0];
          if (!groups.has(g) || I.v[k] === now[k]) continue;
          const to = I.to[k];
          if (g === X.lead && !(k in I.v)) continue;
          for (const t of to || [g]) {
            changed.add(t);
            if (!cause.has(t)) cause.set(t, k);
          }
        }
      }
    } catch (e) {
      rep.err ||= msg(e);
    }
    return changed;
  };
  const touched = (dep) => {
    if (!dep) return null;
    const C = differs();
    if (C.size) for (const g of dep) if (C.has(g)) return g;
    return null;
  };
  const guard = (q) => {
    let g = guards.get(q.id);
    if (g !== undefined) return g;
    let at = q.at,
      own = null;
    if (q.frame && !q.here) {
      at = new Uint16Array(q.at.length);
      own = [];
      for (let j = 0; j < at.length; j++) {
        const i = q.at[j],
          e = rowOf(i);
        if (!e) {
          if (i >= X.at) return (guards.set(q.id, null), null);
          at[j] = i;
          own.push(null);
          continue;
        }
        const d = shift.get(e[0]);
        if (d === null || d === undefined) return (guards.set(q.id, null), null);
        at[j] = i + d;
        own.push(e[0]);
      }
    }
    guards.set(
      q.id,
      (g = {
        g: q.g,
        b: q.b,
        at,
        v: q.v,
        frame: !!q.frame,
        own,
        sure: q.sure || null,
        buf: q.buf || '',
        dep: q.dep || null,
        M: null,
        off: -1,
        ver: -1,
        ok: false,
        bad: -1,
        out: false,
      }),
    );
    return g;
  };
  const holds = (g, M, off) => {
    if (M.lost) {
      g.bad = -1;
      return false;
    }
    if (g.M === M && g.off === off && g.ver === M.ver) return g.ok;
    M.used = true;
    const u = M.u,
      at = g.at,
      v = g.v;
    let ok = true;
    for (let i = 0; i < at.length; i++)
      if (u[off + at[i]] !== v[i]) {
        ok = false;
        g.bad = at[i];
        break;
      }
    g.M = M;
    g.off = off;
    g.ver = M.ver;
    g.ok = ok;
    return ok;
  };
  let built = false;
  const made = new Map();
  const isMade = (o, F) => {
    if (built || made.has(o)) return true;
    const e = owner.get(o);
    if (!e || !Number.isInteger(e._d)) return false;
    const a = X.at + e._d * 4;
    for (let i = a; i < a + e.data * 4; i++)
      if (F[i]) {
        made.set(o, 1);
        return true;
      }
    return false;
  };
  const named = new Map();
  const bufOf = (g) => {
    let L = named.get(g.buf);
    if (!L || L.n !== W.mir.size) {
      L = [];
      L.n = W.mir.size;
      for (const M of W.mir.values()) if ((M.b.label || '') + ':' + M.b.size === g.buf) L.push(M);
      named.set(g.buf, L);
    }
    return L.length === 1 && L[0].ver && !L[0].lost ? L[0] : null;
  };
  const broken = (g, F) => {
    if (g.out) return true;
    if (g.frame) {
      if (!F || !g.sure) return false;
      for (let i = 0; i < g.at.length; i++) {
        if (!g.sure[i]) continue;
        const o = g.own[i] || X.lead;
        if (F[g.at[i]] !== g.v[i] && isMade(o, F)) {
          g.bad = g.at[i];
          return (g.out = true);
        }
      }
      return false;
    }
    if (!g.buf || !built) return false;
    const M = g.M && g.M.ver ? g.M : bufOf(g);
    if (!M) return false;
    const off = M === g.M ? g.off : 0;
    for (let i = 0; i < g.at.length; i++)
      if (M.u[off + g.at[i]] !== g.v[i]) {
        g.bad = g.at[i];
        return (g.out = true);
      }
    return false;
  };
  const look = () => {
    try {
      return peek(r, X.words);
    } catch {
      return null;
    }
  };
  const stage = (q, label) => {
    const m = q?.module && W.mods.get(q.module);
    if (!m || !q.entryPoint) return null;
    if (m.h === undefined) {
      m.R = rowsOf(m.code);
      m.h = m.R ? hashOf(m.R.text) : 'x' + hashOf(m.code);
    }
    const key = m.h + '.' + q.entryPoint;
    if (mods.has(key)) return mods.get(key);
    const e = rec.stages.get(key);
    let v = null;
    if (!e) {
      if (!known.has(label + '.' + q.entryPoint)) return null;
      rep.miss++;
      let a = null;
      if (K.adapt && rec.frame && !live && spent < 400 && !touched(rec.dep)) {
        const t0 = performance.now();
        try {
          a = adapt(rec.frame, m.code, q.entryPoint);
        } catch (x) {
          rep.err ||= msg(x);
        }
        spent += performance.now() - t0;
      }
      if (a) {
        v = { key, code: a.code, label: m.label, mod: null, G: a.G.map((g) => guard({ ...g, here: 1 })) };
        inc(rep, 'adapted');
      }
    } else {
      const G = e.G.map(guard);
      let code = G.includes(null) ? null : e.code;
      if (code && (moved || (m.R.size && m.R.size !== X.size))) {
        code = moveTo(code, m.R);
        if (code) inc(rep, 'moved');
      }
      if (code) v = { key, code, label: m.label, mod: null, G };
      else rep.miss++;
    }
    mods.set(key, v);
    return v;
  };
  const enter = (k, p) => {
    k.p = p;
    W.pipes.set(p, k);
    list.push(k);
    rep.n++;
    if (k.stale) inc(rep, 'back');
    else if (k.kin && kin.get(k.kin).some((o) => o.stale)) stale(k);
    else {
      const g = k.G.find((g) => g.out);
      if (g) stale(k, g);
    }
    if (k.stale) rebuild([k]);
    return p;
  };
  const one = (f, d, desc, c, out, G, vk, name) => {
    if (!out) return f.call(d, desc);
    let pr;
    try {
      pr = f.call(d, out);
    } catch (e) {
      pr = Promise.reject(e);
    }
    const k = { p: null, d: desc, c, G, kin: vk, name, alt: null, stale: false };
    flying.add(k);
    if (vk) {
      let l = kin.get(vk);
      if (!l) kin.set(vk, (l = []));
      l.push(k);
    }
    return Promise.resolve(pr).then(
      (p) => {
        flying.delete(k);
        return enter(k, p);
      },
      (e) => {
        flying.delete(k);
        k.dead = true;
        inc(rep, 'failed');
        console.warn('[spboot] kept ' + name + ' as written: ' + msg(e));
        return f.call(d, desc);
      },
    );
  };
  const plain = (k) => (k.alt ||= (k.c ? W.raw.c : W.raw.r).call(dev, k.d));
  const stale = (k, g) => {
    if (k.stale) return;
    k.stale = true;
    if (k.p) inc(rep, 'back');
    if (g) why(`${k.name} ${g.g}.${g.b}:${g.bad}`);
    if (k.kin) for (const o of kin.get(k.kin)) stale(o);
    W.ver++;
  };
  const rebuild = (L) =>
    Promise.all(
      L.filter((k) => !k.alt && !k.dead).map(
        (k) =>
          (k.job ||= (k.c ? W.raw.ca : W.raw.ra).call(dev, k.d).then(
            (p) => {
              k.alt ||= p;
              W.ver++;
              if (!k.c && !live && warm && k.stale) warm(p, k.d);
            },
            () => {},
          )),
      ),
    );
  const asked = new Set();
  const sweep = (test) => {
    for (const g of asked) if (!g.out) test(g);
    const L = [];
    for (const S of [list, flying])
      for (const k of S)
        if (!k.stale) {
          const g = k.G.find((g) => g.out);
          if (g) stale(k, g);
        }
    for (const S of [list, flying]) for (const k of S) if (k.stale && !k.alt && !k.job) L.push(k);
    if (L.length) rebuild(L);
  };
  const early = () => {
    if (live || !asked.size) return;
    try {
      const F = look();
      sweep((g) => broken(g, F));
    } catch (e) {
      rep.err ||= msg(e);
    }
  };
  const S = {
    plain,
    make(f, d, desc, c) {
      if (d !== dev || !desc || !desc.layout || desc.layout === 'auto') return f.call(d, desc);
      let out = null,
        G = [],
        vk = null,
        name = '';
      const t0 = performance.now();
      try {
        const V = [];
        for (const st of c ? ['compute'] : ['vertex', 'fragment']) {
          const q = desc[st];
          if (!q || q.constants) continue;
          const label = desc.label || W.mods.get(q.module)?.label || '';
          const v = stage(q, label);
          if (v) V.push([st, q, v, label + '.' + q.entryPoint]);
        }
        let skip = false,
          F0 = null;
        if (V.length) {
          const F = (F0 = look());
          each: for (const [, , v, n] of V)
            for (const g of v.G) {
              const t = touched(g.dep);
              if (t || broken(g, F)) {
                inc(rep, 'skip');
                why(`${n} ${t ? 'tuning of ' + (cause.get(t) || t) : g.g + '.' + g.b + ':' + g.bad}`);
                skip = true;
                break each;
              }
            }
        }
        if (skip && !live) sweep((g) => broken(g, F0));
        if (!skip)
          for (const [st, q, v, n] of V) {
            if (!v.mod) {
              v.mod = quiet(() => W.raw.mod.call(dev, { code: v.code, label: v.label }));
              v.code = null;
            }
            (out ||= { ...desc })[st] = { ...q, module: v.mod };
            for (const g of v.G) {
              asked.add(g);
              if (!G.includes(g)) G.push(g);
            }
            if (st === 'vertex') vk = v.key;
            name = n;
          }
      } catch (e) {
        out = null;
        rep.err ||= msg(e);
      }
      ms += performance.now() - t0;
      return one(f, d, desc, c, out, G, vk, name);
    },
    pick(k, groups) {
      if (k.stale || W.off) return plain(k);
      for (let i = 0; i < k.G.length; i++) {
        const g = k.G[i],
          x = groups[g.g]?.[g.b];
        if (x && holds(g, x.M, x.off)) continue;
        if (!x) g.bad = -2;
        if (
          x &&
          !x.M.lost &&
          (live ||
            (built &&
              (x.M.b === r.frameBuf
                ? !g.sure || g.at.some((a, j) => g.sure[j] && x.M.u[x.off + a] !== g.v[j])
                : !!g.buf)))
        ) {
          stale(k, g);
          if (x.M.b === r.frameBuf || g.buf) {
            g.out = true;
            sweep((q) => {
              if (q.frame !== g.frame || (!q.frame && q.buf !== g.buf)) return;
              if (q.frame && !live && q.sure && !q.at.some((a, j) => q.sure[j] && x.M.u[x.off + a] !== q.v[j])) return;
              if (!holds(q, x.M, x.off)) q.out = true;
            });
          }
        } else if (live) stale(k, g);
        else {
          inc(rep, 'early');
          why(`${k.name} ${g.g}.${g.b}:${g.bad}`);
        }
        return plain(k);
      }
      return k.p;
    },
  };
  W.S = S;
  const settle = async (last) => {
    const F = W.mir.get(r.frameBuf);
    for (const k of list)
      if (!k.stale)
        for (const g of k.G) {
          if (g.frame ? F?.ver && !holds(g, F, 0) : broken(g, null)) {
            stale(k, g);
            break;
          }
        }
    const L = [...list, ...flying].filter((k) => k.stale && !k.alt);
    if (last && rep.back)
      console.warn(`[spboot] ${rep.back} pipelines rebuilt: recorded values differ (${(rep.why || []).join(', ')})`);
    if (L.length) await rebuild(L);
  };
  return {
    settle,
    drained: () => Promise.all([...list, ...flying].filter((k) => k.job && !k.alt).map((k) => k.job)),
    built() {
      built = true;
      early();
    },
    async end() {
      rep.ms = Math.round(ms);
      if (!rep.miss) delete rep.miss;
      await settle(true);
      live = true;
      asked.clear();
      named.clear();
      if (!list.length) {
        W.stop();
        return 0;
      }
      Object.defineProperty(s, 'leanUse', {
        configurable: true,
        value: async (on) => {
          if (!on) await rebuild(list);
          W.off = !on;
          W.ver++;
        },
      });
      Object.defineProperty(s, 'leanList', {
        configurable: true,
        value: () => list.map((k) => k.name + (k.stale ? '!' : '')),
      });
      return list.length;
    },
  };
}
