//
//
//
//
import { decode, hasher, hashOf } from './brisk-forest-codec.js';
import { bigHash, askHash, reach, dataHash } from './brisk-forest-key.js';
import { round, unpack } from './brisk-forest-pack.js';
import { T as SPEC, K as KEYS, R as RULES } from './brisk-forest-kept-t.js';

const ASSET = 'forest-brisk-kept.bin',
  ROOT = new URL('../../', import.meta.url);
const REC = globalThis.__briskKeptRec || null;
const st = ((globalThis.__briskStats ||= {}).kept = { on: 0, hit: 0, miss: 0, saved: 0, why: '', t: {} });
let why = '';
const note = (id, miss, ms = 0) => {
  const o = (st.t[id] ||= [0, 0]);
  o[miss ? 1 : 0]++;
  st[miss ? 'miss' : 'hit']++;
  if (!miss) st.saved += ms;
  else if (why) {
    (st.missed ||= {})[id] = why;
    why = '';
  }
};
const no = (w) => {
  why = w;
  return null;
};

let S = null,
  C = null,
  gate = null,
  held = null,
  slot = null,
  caught = null;
const classes = {};
export const cls = (...l) => {
  for (const k of l) if (k) classes[k.name] = k;
};

async function fetchData() {
  const r = await fetch(new URL('assets/' + ASSET, ROOT));
  if (!r.ok) return null;
  let b = new Uint8Array(await r.arrayBuffer());
  if (b[0] === 0x1f && b[1] === 0x8b)
    b = new Uint8Array(
      await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    );
  const D = decode(b);
  if (D?.v !== 1) return null;
  const avJobs = [];
  const findAv = (o) => {
    if (!o || typeof o !== 'object' || ArrayBuffer.isView(o)) return;
    if (Array.isArray(o)) {
      for (const x of o) findAv(x);
      return;
    }
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (v && typeof v === 'object' && v.__p === 'av') avJobs.push([o, k, v]);
      else findAv(v);
    }
  };
  findAv(D.calls);
  if (avJobs.length) {
    async function __decImg(b, w, h) {
      const ty =
        b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[4] === 0x66 && b[5] === 0x74 ? 'image/avif' : 'image/webp';
      const im = await createImageBitmap(new Blob([b], { type: ty }), {
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
      });
      const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
      g.drawImage(im, 0, 0);
      im.close();
      return new Uint8Array(g.getImageData(0, 0, w, h).data.buffer);
    }
    async function __decTiled(b, live, ca, cols, tw, th, w, h) {
      const out = new Uint8Array(w * h * 4);
      for (let c = 0; c < 4; c++) if (ca[c] >= 0) for (let i = c; i < out.length; i += 4) out[i] = ca[c];
      if (!live.length) return out;
      const px = await __decImg(b, tw, th);
      live.forEach((c, idx) => {
        const ox = (idx % cols) * w,
          oy = ((idx / cols) | 0) * h;
        for (let y = 0; y < h; y++) {
          const src = ((oy + y) * tw + ox) * 4,
            dst = y * w * 4 + c;
          for (let x = 0; x < w; x++) out[dst + x * 4] = px[src + x * 4];
        }
      });
      return out;
    }
    async function __decSplit(rgbB, aB, ca, w, h) {
      if (aB) {
        const [r, a] = await Promise.all([__decImg(rgbB, w, h), __decImg(aB, w, h)]);
        for (let i = 3; i < r.length; i += 4) r[i] = a[i - 3];
        return r;
      }
      const r = await __decImg(rgbB, w, h);
      if (ca !== 255) for (let i = 3; i < r.length; i += 4) r[i] = ca;
      return r;
    }
    await Promise.all(
      avJobs.map(async ([o, k, v]) => {
        const px = await __decTiled(v.b, v.live, v.ca, v.cols, v.tw, v.th, v.w, v.h);
        o[k] = v.t === 'u8c' ? new Uint8ClampedArray(px.buffer) : px;
      }),
    );
  }
  const one = new Map(),
    srcOf = (f) => {
      let p = one.get(f);
      if (!p)
        one.set(
          f,
          (p = fetch(new URL(f, ROOT))
            .then((r) => (r.ok ? r.arrayBuffer() : new ArrayBuffer(0)))
            .then(
              (b) => hashOf(b),
              () => 'x',
            )),
        );
      return p;
    };
  D.ok = {};
  for (const g of Object.keys(D.src)) D.ok[g] = true;
  return D;
}
let early = null;
const load = () =>
  (early ||= fetchData().catch((e) => {
    console.warn('brisk kept:', e?.message || e);
    return null;
  }));
if (!REC && RULES && typeof fetch !== 'undefined' && typeof window !== 'undefined') load();

const real = (c) => c?.engine?.ctx || c;
const aside = (c) => !c || c.baking || c.options?.baking || c.quality === 'ref' || c.engine?.isolate || !c.device;

//
async function filmHash() {
  const H = hasher(true);
  for (const f of ['shots.js', 'vista/stage.js']) {
    let m = null;
    try {
      m = await import(new URL(f, ROOT).href);
    } catch {
      continue;
    }
    for (const M of [m, m.FILM_VIEWS?.slots]) {
      if (!M) continue;
      for (const [l, c] of [
        ['FILM_SHOTS', 'filmCamera'],
        ['SHOTS', 'shotCamera'],
      ]) {
        const L = M[l],
          cam = M[c];
        if (!Array.isArray(L) || typeof cam !== 'function') continue;
        dataHash(H, L, 3);
        for (const s of L)
          for (let k = 0; k <= 8; k++) {
            try {
              const v = cam(s.t0 + 0.01 + ((s.t1 - s.t0 - 0.02) * k) / 8, null);
              dataHash(H, [Array.from(v.position), Array.from(v.target || []), v.fovY], 2);
            } catch {
              H.w(1);
            }
          }
      }
    }
  }
  return H.hex();
}

//
function print(H, v, d = 0) {
  if (v === null || typeof v !== 'object') {
    if (typeof v === 'function') H.w(77);
    else H.any(v);
    return;
  }
  if (ArrayBuffer.isView(v)) {
    bigHash(H, v);
    return;
  }
  if (Array.isArray(v)) {
    H.w(v.length);
    const n = v.length,
      step = n > 400 ? Math.ceil(n / 400) : 1;
    for (let i = 0; i < n; i += step) print(H, v[i], d + 1);
    if (n) print(H, v[n - 1], d + 1);
    return;
  }
  const p = Object.getPrototypeOf(v);
  if (p !== Object.prototype && p !== null) {
    H.w(79);
    return;
  }
  if (v.device || v.engine) {
    H.w(80);
    return;
  }
  if (d > 3) {
    H.w(78);
    return;
  }
  for (const k of Object.keys(v)) {
    if (/^(ms|.*Ms)$/.test(k)) continue;
    const x = v[k];
    if (d > 1 && x && typeof x === 'object' && !Array.isArray(x) && !ArrayBuffer.isView(x)) {
      H.str(k);
      continue;
    }
    H.str(k);
    print(H, x, d + 1);
  }
}
export function keyOf(id, args, by) {
  const t = SPEC[id],
    H = hasher(true);
  if (by) print(H, by());
  else if (t.key) print(H, KEYS[t.key](...args));
  else
    args.forEach((a, i) => {
      if (i !== t.ctx && !(t.skip || []).includes(i)) print(H, a);
    });
  return H.hex();
}
const textOf = (fn) => hashOf(Function.prototype.toString.call(fn));

//
//
const last = {};
export function shape(id, v) {
  const t = SPEC[id];
  if (t.link) return KEYS[t.link](v, last[t.with]);
  if (t.fields && Array.isArray(v))
    return v.map((r) => {
      const o = {};
      for (const k of t.fields) if (r[k] !== undefined) o[k] = r[k];
      return o;
    });
  if (t.cut) return KEYS[t.cut](v);
  return v;
}
const finish = (id, v, args) =>
  SPEC[id].fix ? KEYS[SPEC[id].fix](v, ...(SPEC[id].link ? [last[SPEC[id].with]] : args)) : v;
const keepLast = (id, v) => {
  if (SPEC[id].after) last[id] = v;
  return v;
};
const ruleOf = (id) => RULES?.[id];
const rounds = () => !(C && (C.baking || C.options?.baking));
function live(id, v, args) {
  const t = SPEC[id];
  if (!ruleOf(id) || !rounds() || v == null) return v;
  if (t.link && v !== args[1]) linked.set(v, null);
  if (t.fields || t.link) return v; //
  if (t.cut) {
    const c = round(KEYS[t.cut](v), ruleOf(id));
    return t.fix ? finish(id, c, args) : v;
  }
  return round(v, ruleOf(id));
}
/*                                                                                 */
export function trim(id, v) {
  if (linked.get(v)) {
    const o = finish(id, linked.get(v), []);
    linked.delete(v);
    last[SPEC[id].with] = null;
    return o;
  }
  if (!SPEC[id] || !Array.isArray(v) || trimmed.has(v)) return v;
  if (REC) return REC.trim(id, v);
  if (!ruleOf(id) || !rounds()) return v;
  if (SPEC[id].link && !last[SPEC[id].with]) return v;
  const o = finish(id, round(shape(id, v), ruleOf(id)), []);
  trimmed.add(o);
  last[SPEC[id].with] = null;
  return o;
}
const trimmed = new WeakSet(),
  linked = new Map();
export function trimIn(id, v) {
  if (!Array.isArray(v) || !(REC || linked.has(v))) return;
  const o = trim(id, v);
  linked.delete(v);
  if (o === v || !Array.isArray(o)) return;
  v.length = 0;
  for (let i = 0; i < o.length; i++) v.push(o[i]);
  trimmed.add(v);
}

//
export const take = () => {
  const s = slot;
  slot = null;
  return s;
};
let carried = null;
export const locals = (v, c) => {
  caught = v;
  carried = c || null;
};
function carryIn(c, s) {
  if (!s) return;
  for (const k in c) {
    const v = c[k],
      x = s[k];
    if (!v || !x) continue;
    if (x.o) Object.assign(v, x.o);
    else {
      v.fill(x.fill);
      const I = x.idx,
        V = x.val;
      for (let i = 0; i < I.length; i++) v[I[i]] = V[i];
    }
  }
}
export function sliceData(id, out, loc) {
  const t = SPEC[id],
    m = {},
    v = {};
  for (const [k, l] of t.members) if (!l) m[k] = out[k];
  for (const k in loc || {}) {
    const keep = t.trim?.[k];
    if (keep && loc[k]) {
      v[k] = {};
      for (const q of keep) v[k][q] = loc[k][q];
    } else v[k] = loc[k];
  }
  return { m, v };
}
function replay(id, ctx, calls) {
  const e = SPEC[id].calls;
  if (!e || !calls) return;
  const [o] = reach(real(ctx), e.on.split('.'));
  if (!o) return;
  const f = o[e.fn],
    n = e.n;
  for (let i = 0; i < calls.length; i += n) f.apply(o, Array.prototype.slice.call(calls, i, i + n));
}
function rebuild(id, fn, args, light, D, ctx) {
  const t = SPEC[id];
  slot = { m: D.d.m, v: D.d.v, replay: () => replay(id, ctx, D.calls), carry: (c) => carryIn(c, D.c) };
  let o;
  try {
    o = light(...args);
  } finally {
    slot = null;
  }
  if (t.partial) {
    for (const k in D.d.m) if (!(k in o)) o[k] = D.d.m[k];
    let full = null;
    const get = () => (full ||= fn(...args));
    for (const k of D.keys)
      if (!(k in o))
        Object.defineProperty(o, k, {
          configurable: true,
          enumerable: false,
          get() {
            st.late = (st.late || 0) + 1;
            const v = get()[k];
            Object.defineProperty(o, k, { value: v, writable: true, configurable: true, enumerable: true });
            return v;
          },
          set(v) {
            Object.defineProperty(o, k, { value: v, writable: true, configurable: true, enumerable: true });
          },
        });
  }
  return o;
}

//
function holds(c, ctx) {
  for (const [k, d, v] of c.p) if (!Object.is(ctx.param(k, d), v)) return no('setting ' + k);
  const R0 = real(ctx);
  for (const [p, calls, h] of c.a) {
    const [f, self] = reach(R0, p);
    if (typeof f !== 'function' || askHash(f, self, calls) !== h) return no(p.join('.'));
  }
  for (const [p, kind] of c.has || []) {
    const [v] = reach(R0, p.split('.'));
    if ((v == null ? 'n' : typeof v) !== kind) return no(p);
  }
  return true;
}
const usable = (id) => S && S.D.ok[id] && S.calls.get(id);
function find(id, fn, args, ctx, by) {
  const t = SPEC[id];
  if (t.after) {
    const c = S.bound[id];
    delete S.bound[id];
    return c || null;
  }
  const L = S.calls.get(id);
  if (!L) return null;
  if (!S.D.ok[id]) return no('source');
  const k = keyOf(id, args, by);
  const c = L.find((c) => !c.used && c.k === k);
  if (!c) return no('inputs');
  if (globalThis.__briskKeptProbe) {
    //
    const R0 = real(ctx);
    c.a = c.a.filter(([p, calls, h]) => {
      const [f, self] = reach(R0, p);
      const ok = typeof f === 'function' && askHash(f, self, calls) === h;
      if (!ok) globalThis.__briskKeptProbe.push([id, k, p.join('.')]);
      return ok;
    });
  }
  if (c.src && c.src !== textOf(fn)) return no('source');
  if (!holds(c, ctx)) return null;
  if (t.with) {
    const F = usable(t.with),
      f = F && F.find((x) => !x.used);
    if (!f || !holds(f, ctx)) return null;
    f.v = unpack(f.o, classes);
    S.bound[t.with] = f;
  }
  return c;
}
function serve(id, c, fn, args, ctx, light) {
  const t = SPEC[id];
  const v = 'v' in c ? c.v : unpack(c.o, classes);
  c.used = true;
  c.o = null;
  delete c.v;
  let r;
  if (t.members) r = rebuild(id, fn, args, light, v, ctx);
  else if (t.link) {
    r = [];
    linked.set(r, v);
  } else {
    r = keepLast(id, finish(id, v, args));
    if (t.fields && r && typeof r === 'object') trimmed.add(r);
  }
  for (const [p, x] of c.sets || []) {
    const path = p.split('.'),
      k = path.pop(),
      [o] = reach(ctx, path);
    if (o) o[k] = unpack(x, classes);
  }
  note(id, 0, c.ms);
  return r;
}

const ctxOf = (id, args) => {
  const t = SPEC[id];
  return t.ctx !== undefined ? args[t.ctx] : C;
};
function active(id) {
  const t = SPEC[id];
  return t && (!t.gate || t.gate === gate);
}

function runLive(id, fn, args) {
  const t = SPEC[id];
  if (!t.members) return keepLast(id, live(id, fn(...args), args));
  if (t.gate === 'survey') {
    if (!ruleOf(id)) return fn(...args);
    caught = null;
    const o = fn(...args),
      d = sliceData(id, o, caught);
    caught = null;
    if (gate === 'survey') round(d, ruleOf(id));
    else if (C) held = { id, d };
    return o;
  }
  if (!ruleOf(id) || !rounds()) return fn(...args);
  const done = roundCalls(t.calls, args[t.ctx] || C);
  caught = null;
  let o;
  try {
    o = fn(...args);
  } finally {
    done();
  }
  round(sliceData(id, o, caught), ruleOf(id));
  caught = null;
  return o;
}

//
export const callRule = (e) => (e.want?.b && !e.exact ? { s: e.n, b: e.want.b } : null);
export function roundCalls(e, ctx) {
  const r = e && callRule(e);
  if (!r || !ctx) return () => {};
  const [o] = reach(real(ctx), e.on.split('.'));
  if (!o || typeof o[e.fn] !== 'function') return () => {};
  const f = o[e.fn],
    sc = r.b.map((b) => 2 ** b);
  o[e.fn] = function (...x) {
    for (let i = 0; i < e.n; i++) x[i] = Math.round(x[i] * sc[i]) / sc[i] + 0;
    return f.apply(this, x);
  };
  return () => {
    o[e.fn] = f;
  };
}

export function call(id, fn, args, light, by) {
  const t = SPEC[id];
  if (!t) return fn(...args);
  if (!active(id)) return t.gate === 'survey' && !REC ? runLive(id, fn, args) : fn(...args);
  const ctx = ctxOf(id, args);
  if (REC) return REC.call(id, fn, args, ctx, light, API, by);
  if (S) {
    let c = null;
    try {
      c = find(id, fn, args, ctx, by);
    } catch (e) {
      why = 'error ' + (e?.message || e);
      console.warn('brisk kept:', id, e?.message || e);
    }
    if (c) {
      try {
        return serve(id, c, fn, args, ctx, light);
      } catch (e) {
        why = 'error ' + (e?.message || e);
        console.warn('brisk kept:', id, e?.message || e);
        if (t.with) delete S.bound[t.with];
      }
    }
    note(id, 1);
  }
  return runLive(id, fn, args);
}
export async function callA(id, fn, args, _, by) {
  const t = SPEC[id];
  if (!t || !active(id)) return fn(...args);
  const ctx = ctxOf(id, args);
  if (REC) return REC.callA(id, fn, args, ctx, API, by);
  if (S) {
    let c = null;
    try {
      c = find(id, fn, args, ctx, by);
    } catch (e) {
      why = 'error ' + (e?.message || e);
      console.warn('brisk kept:', id, e?.message || e);
    }
    if (c) {
      try {
        return serve(id, c, fn, args, ctx);
      } catch (e) {
        why = 'error ' + (e?.message || e);
        console.warn('brisk kept:', id, e?.message || e);
      }
    }
    note(id, 1);
  }
  return live(id, await fn(...args), args);
}

//
const gated = (g, f) => {
  const was = gate;
  gate = g;
  try {
    return f();
  } finally {
    gate = was;
  }
};
globalThis.__briskGrownX = {
  reset(ctx) {
    S = null;
    C = ctx;
    held = null;
    for (const k in last) delete last[k];
  },
  async ready(ctx, D, H, id) {
    C = ctx;
    if (REC) return REC.ready(ctx, id, API);
    if (!RULES || aside(ctx) || ctx.query?.get?.('brisk.kept') === '0') return;
    const K = await load();
    early = null;
    if (!K) {
      st.why = 'no data';
      return;
    }
    if (K.grown !== id) {
      st.why = 'forest rebaked';
      return;
    }
    if (K.rules !== hashOf(RULES)) {
      st.why = 'rules';
      return;
    }
    if (K.film !== (await filmHash())) {
      st.why = 'cameras';
      return;
    }
    const calls = new Map();
    for (const c of K.calls) {
      let l = calls.get(c.id);
      if (!l) calls.set(c.id, (l = []));
      l.push(c);
    }
    S = { D: K, calls, bound: {} };
    st.on = 1;
  },
  survey(ctx, H) {
    return gated('survey', () => H.survey());
  },
  maps(fn, ...a) {
    return gated('maps', () => fn(...a));
  },
  settled(ctx, E, hit) {
    C = ctx;
    if (REC) return REC.settled(ctx, E, hit);
    if (!hit) S = null;
    if (held && !hit && rounds()) round(held.d, ruleOf(held.id));
    held = null;
  },
};

const API = {
  last,
  callRule,
  roundCalls,
  SPEC,
  KEYS,
  keyOf,
  textOf,
  shape,
  finish,
  filmHash,
  sliceData,
  rebuild,
  real,
  classes,
  caught: () => {
    const c = caught;
    caught = null;
    return c;
  },
  carried: () => {
    const c = carried;
    carried = null;
    return c;
  },
};
