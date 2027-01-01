import { CONFIG } from './config.js';
const G = globalThis;
const S = (G.__shipOnce = {
  on: enabled(),
  active: false,
  built: 0,
  reused: 0,
  restyled: 0,
  rebuilt: 0,
  skipped: 0,
  buildMs: 0,
  reuseMs: 0,
  heldMB: 0,
  peakMB: 0,
  released: false,
  release: () => release(),
});
const store = new Map();
const now = () => performance.now();
let rec = null,
  bytes = 0;
const LIMIT = 120e6;
function enabled(ctx) {
  const c = G.__cfg || {},
    v = {
      ...(CONFIG?.perfConfig || {}),
      ...(ctx?.config?.perfConfig || {}),
      ...(c.config?.perfConfig || {}),
      ...(c.use?.perfConfig || {}),
      ...(c.perfConfig || {}),
    }.shipOnce;
  return !(v === false || v === 0 || v === 'off' || v === 'false');
}
function release() {
  const __w = (v) => {
    if (!v || typeof v !== 'object') return;
    if (ArrayBuffer.isView(v)) {
      globalThis.__mf?.(v);
      return;
    }
    for (const k of Object.keys(v)) __w(v[k]);
  };
  for (const L of store.values()) for (const e of L) __w(e.value);
  store.clear();
  origin = new WeakMap();
  bytes = 0;
  S.heldMB = 0;
  S.released = true;
  for (const f of ['buildMs', 'reuseMs']) S[f] = Math.round(S[f]);
}
class Odd extends Error {}
const plain = (o) => {
  const p = Object.getPrototypeOf(o);
  return p === Object.prototype || p === null;
};
/*                                                                                                      */
function copy(v, seen, fns) {
  if (v === null || typeof v !== 'object') {
    if (typeof v === 'function') {
      if (fns && fns.has(v)) return v;
      throw new Odd('function');
    }
    if (typeof v === 'symbol') throw new Odd('symbol');
    return v;
  }
  const had = seen.get(v);
  if (had) return had;
  if (ArrayBuffer.isView(v)) {
    if (v instanceof DataView) throw new Odd('view');
    const o = v.slice();
    seen.set(v, o);
    return o;
  }
  if (Array.isArray(v)) {
    const o = new Array(v.length);
    seen.set(v, o);
    for (let i = 0; i < v.length; i++) o[i] = copy(v[i], seen, fns);
    return o;
  }
  if (!plain(v) || Object.getOwnPropertySymbols(v).length) throw new Odd('object');
  const o = Object.getPrototypeOf(v) ? {} : Object.create(null);
  seen.set(v, o);
  for (const k of Object.keys(v)) o[k] = copy(v[k], seen, fns);
  return o;
}
/*                                                             */
function text(v, fnOk, path = []) {
  if (v === null) return 'null';
  switch (typeof v) {
    case 'string':
      return JSON.stringify(v);
    case 'number':
      return Object.is(v, -0) ? '-0' : String(v);
    case 'boolean':
    case 'undefined':
    case 'bigint':
      return String(v);
    case 'function':
      if (fnOk) return 'fn' + fnId(v);
      throw new Odd('function');
    case 'symbol':
      throw new Odd('symbol');
  }
  if (path.includes(v)) throw new Odd('cycle');
  if (ArrayBuffer.isView(v)) return v.constructor.name + '[' + Array.prototype.join.call(v, ',') + ']';
  path.push(v);
  let s;
  if (Array.isArray(v)) s = '[' + Array.from(v, (x) => text(x, fnOk, path)).join(',') + ']';
  else if (plain(v) || fnOk) {
    const ks = Object.keys(v);
    if (fnOk) for (const k in v) if (!ks.includes(k)) ks.push(k);
    s = '{' + ks.map((k) => JSON.stringify(k) + ':' + text(v[k], fnOk, path)).join(',') + '}';
  } else throw new Odd('object');
  path.pop();
  return s;
}
const ids = new WeakMap();
let nid = 0;
const fnId = (f) => {
  let i = ids.get(f);
  if (!i) ids.set(f, (i = ++nid));
  return i;
};
const sizeOf = (m) => {
  let n = 0;
  for (const k in m?.mesh || {}) n += m.mesh[k]?.byteLength || 0;
  return n;
};
const modelsOf = (r) => (Array.isArray(r) ? r.map((x) => x?.model || x) : [r]);
/*                                                                          */
export function bound(r, again) {
  if (rec && r && r.dense && typeof r.dense.build === 'function')
    rec.binds.push({ model: r, fn: r.dense.build, again });
}

const shapeOf = (p) => text([p.group, p.role === 'melt', p.name, p.shipZone]);

let origin = new WeakMap();
/*                                                                    */
export function shipOnce(ctx, k, skin, inputs, gripInputs) {
  S.on = enabled(ctx);
  if (!S.on || !skin || S.released) return null;
  let base, grips;
  try {
    base = text([!!skin.omit, !!skin.material, inputs()], true);
    grips = text(gripInputs ? gripInputs() : null, true);
  } catch {
    S.skipped++;
    return null;
  }
  const ask = (f, region, info) => (skin[f] ? skin[f](region, info) : undefined);
  const replay = (e) => {
    const fresh = [];
    let changed = false;
    for (const q of e.asks) {
      if (q.f === 'omit') {
        if (!!ask('omit', q.region, { ...q.info }) !== q.a) return null;
        continue;
      }
      const p = copy(q.part, new Map()),
        o = ask('material', q.region, { ...q.info, part: p });
      if (o) k.assignSkin(p, o);
      if (shapeOf(p) !== q.shape) return null;
      let a;
      try {
        a = text(p);
      } catch {
        a = 'fn' + ++nid;
      }
      if (a !== q.a) changed = true;
      fresh.push({ q, p, a });
    }
    return { fresh, changed };
  };
  const take = (e, R) => {
    const seen = new Map(),
      out = copy(e.value, seen, e.fns);
    for (const { q, p } of R.fresh) {
      const t = seen.get(q.at);
      for (const f of Object.keys(t)) delete t[f];
      Object.assign(t, p);
    }
    for (const b of e.binds) {
      const m = seen.get(b.model);
      delete m.dense;
      b.again(m);
    }
    return out;
  };
  const keep = (key, value, R) => {
    const fns = new Set(R.binds.map((b) => b.fn)),
      seen = new Map(),
      kept = copy(value, seen, fns);
    const asks = R.asks.map((q) => {
      if (q.f === 'omit') return q;
      const at = seen.get(q.live);
      if (!at) throw new Odd('part');
      return { f: q.f, region: q.region, info: q.info, part: q.part, a: q.a, at, shape: q.shape };
    });
    const e = {
      value: kept,
      asks,
      fns,
      binds: R.binds.map((b) => ({ model: seen.get(b.model), again: b.again })),
      id: ++nid,
    };
    if (e.binds.some((b) => !b.model)) throw new Odd('bind');
    let n = 0;
    for (const m of modelsOf(kept)) n += sizeOf(m);
    if (bytes + n > LIMIT) return null;
    bytes += n;
    S.heldMB = +(bytes / 1e6).toFixed(1);
    S.peakMB = Math.max(S.peakMB, S.heldMB);
    const L = store.get(key) || [];
    L.push(e);
    store.set(key, L);
    return e;
  };
  return {
    /*                                                         */
    once(name, make, gripped) {
      const key = name + '|' + base + (gripped ? '|' + grips : ''),
        t0 = now();
      let missed = false;
      const e = store.get(key)?.at(-1);
      if (e) {
        const R = replay(e),
          out = R && take(e, R);
        if (out) {
          const dt = now() - t0;
          S.reused++;
          if (R.changed) S.restyled++;
          S.reuseMs += dt;
          S.active = true;
          if (!Array.isArray(out)) origin.set(out, e.id + (R.changed ? '|' + R.fresh.map((f) => f.a).join(';') : ''));
          return out;
        }
        missed = true;
      }
      const R = (rec = { asks: [], binds: [], bad: false });
      const spy = { ...skin };
      if (skin.omit)
        spy.omit = (region, info) => {
          const a = skin.omit(region, info);
          R.asks.push({ f: 'omit', region, info: { ...info }, a: !!a });
          return a;
        };
      if (skin.material)
        spy.material = (region, info) => {
          let part = null;
          try {
            part = copy(info.part, new Map());
          } catch {
            R.bad = true;
          }
          const o = skin.material(region, info);
          if (part)
            try {
              const { part: live, ...rest } = info,
                after = copy(live, new Map());
              if (o) k.assignSkin(after, o);
              R.asks.push({ f: 'material', region, info: rest, part, live, a: text(after), shape: shapeOf(after) });
            } catch {
              R.bad = true;
            }
          return o;
        };
      k.useSkin(spy);
      let value;
      const t1 = now();
      try {
        value = make();
      } finally {
        k.useSkin(skin);
        rec = null;
      }
      S.built++;
      if (missed) S.rebuilt++;
      S.buildMs += now() - t1;
      if (!R.bad)
        try {
          const e = keep(key, value, R);
          if (e && !Array.isArray(value)) origin.set(value, String(e.id));
        } catch (err) {
          if (!(err instanceof Odd)) throw err;
          S.skipped++;
        }
      else S.skipped++;
      return value;
    },
    /*                                                                             */
    split(split, model, zone, name) {
      const o = origin.get(model);
      if (o === undefined) return split(model, zone, name);
      const key = 'split|' + o + '|' + zone + '|' + name,
        t0 = now(),
        e = store.get(key)?.[0];
      let out;
      if (e) {
        out = copy(e.value, new Map());
        if (e.same) out[0] = model;
        const dt = now() - t0;
        S.reused++;
        S.reuseMs += dt;
        S.active = true;
      } else {
        out = split(model, zone, name);
        S.built++;
        S.buildMs += now() - t0;
        const same = out[0] === model;
        let n = 0;
        for (const m of out) n += sizeOf(m);
        if (!same && bytes + n <= LIMIT)
          try {
            store.set(key, [{ value: copy(out, new Map()), same }]);
            bytes += n;
            S.heldMB = +(bytes / 1e6).toFixed(1);
            S.peakMB = Math.max(S.peakMB, S.heldMB);
          } catch (err) {
            if (!(err instanceof Odd)) throw err;
          }
        else if (same && !out[1]) store.set(key, [{ value: [null, null], same }]);
      }
      if (out[0] && out[0] !== model) origin.set(out[0], key);
      return out;
    },
  };
}
