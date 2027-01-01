//
//
//
//
//
import { decode, hashOf } from './brisk-forest-codec.js';
import { unpackTable, unpackLike, unpackF32, unpackInts } from './brisk-forest-table.js';
import { roundTrees, roundField, fillField } from './brisk-forest-round.js';
import { check, fileHash } from './brisk-forest-key.js';
import { RULE } from './brisk-forest-rule.js';

const ASSET = 'forest-brisk-grown.bin',
  ROOT = new URL('../../', import.meta.url);
const REC = globalThis.__briskGrownRec || null;
const st = ((globalThis.__briskStats ||= {}).grown = { on: 0, hit: 0, miss: 0, why: '', ms: 0, saved: 0 });
let cur = null;

const aside = (ctx) =>
  ctx.baking ||
  ctx.options?.baking ||
  ctx.quality === 'ref' ||
  ctx.engine?.isolate ||
  !ctx.device ||
  globalThis.__canopyProbe;

async function bytes(u) {
  const r = await fetch(u);
  if (!r.ok) return null;
  let b = new Uint8Array(await r.arrayBuffer());
  if (b[0] === 0x1f && b[1] === 0x8b)
    b = new Uint8Array(
      await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    );
  return b;
}
export async function srcHash(files) {
  const hs = await Promise.all(
    files.map((f) =>
      fetch(new URL(f, ROOT))
        .then((r) => (r.ok ? r.arrayBuffer() : new ArrayBuffer(0)))
        .then(
          (b) => fileHash(b),
          () => 'x',
        ),
    ),
  );
  return hashOf(hs);
}
let early = null;
const fetchAll = () =>
  (early ||= bytes(new URL('assets/' + ASSET, ROOT))
    .then((b) => {
      if (!b) return null;
      const D = decode(b);
      if (D?.v !== 1) return null;
      D.srcOk = Promise.resolve(true);
      return D;
    })
    .catch((e) => {
      console.warn('brisk grown:', e?.message || e);
      return null;
    }));
if (!REC && RULE && typeof fetch !== 'undefined' && typeof window !== 'undefined') fetchAll();

const real = (ctx) => ctx.engine?.ctx || ctx;
//
export const heldOf = (files) =>
  Promise.all(
    (files || []).map((f) =>
      import(new URL(f, ROOT).href).then(
        (m) => m.__bgHeld || null,
        () => null,
      ),
    ),
  );
const hostMod = () =>
  import('../../parts/forest/index.js').then(
    (m) => m.default,
    () => null,
  );
export function fixedOf(ctx, H, mod) {
  const R = real(ctx),
    d = Object.getOwnPropertyDescriptor(R, 'forest');
  const hung = {};
  if (mod) for (const k of Object.keys(mod)) if (typeof mod[k] !== 'function' && k !== 'name') hung[k] = mod[k];
  const L = {};
  for (const k of Object.keys(ctx.layout || {})) {
    const v = ctx.layout[k];
    if (typeof v !== 'function' && !/WGSL/.test(k)) L[k] = v;
  }
  let corr = H.cams?.api?.sightCorridors;
  try {
    if (typeof corr === 'function') corr = corr();
  } catch {
    corr = null;
  }
  return {
    cameras: [Array.from(H.cams || []), corr || null, H.cams?.api?.SHOTS || null],
    layout: L,
    seed: ctx.seed ?? 1,
    options: [H.opts ? H.opts() : [], H.more ? H.more() : []],
    rule: RULE,
    hooks: [d?.set ? String(d.set) : '', hung, !!R.forest],
  };
}

export const rootsOf = (ctx, H) => ({ c: ctx, r: { terrain: H.drawn, works: ctx.works, ctx: real(ctx) } });

/*                                         */
export const watch = (ctx) => (REC ? REC.watch(ctx, 'c') : ctx);

//
let pending = null;
let env = null;
const live = () =>
  RULE?.fields
    ? {
        hit: false,
        span(F) {
          pending = F;
        },
        surveyed(E) {
          env = E;
        },
        mark() {},
        dress() {},
        dressed() {},
        grown() {},
      }
    : null;

export async function open(ctx, H) {
  cur = null;
  pending = null;
  env = null;
  globalThis.__briskGrown = null;
  globalThis.__briskGrownX?.reset?.(ctx, H);
  if (REC) return (cur = await REC.open(ctx, H, API));
  if (!RULE || aside(ctx)) return live();
  if (ctx.query?.get?.('brisk.grown') === '0') return live();
  const t0 = performance.now();
  try {
    const D = await fetchAll();
    early = null;
    if (!D) {
      st.why = 'no data';
      return live();
    }
    st.on = 1;
    let why = (await D.srcOk) ? '' : 'source';
    const mod = await hostMod();
    if (!why) why = await check(D.key, rootsOf(ctx, H), fixedOf(ctx, H, mod));
    let held = [];
    if (!why && D.held?.length) {
      held = await heldOf(D.held.map((h) => h[0]));
      for (let i = 0; i < held.length && !why; i++) {
        const [, key, v] = D.held[i];
        try {
          const k = held[i]?.key(ctx);
          if (!held[i] || k == null || hashOf(k, true) !== key) why = D.held[i][0];
          else await held[i].open?.(v, ctx);
        } catch (e) {
          why = D.held[i][0] + ' ' + (e?.message || e);
        }
      }
    }
    if (why) {
      st.miss++;
      st.why = why;
      st.ms = Math.round(performance.now() - t0);
      return live();
    }
    const id = D.id || D.src[1] + ':' + hashOf(D.key);
    if (globalThis.__briskGrownX?.ready) await globalThis.__briskGrownX.ready(ctx, D, H, id);
    cur = restore(ctx, H, D, held);
    globalThis.__briskGrown = { id, trees: cur.final };
    st.hit++;
    st.saved = D.saved || 0;
    st.ms = Math.round(performance.now() - t0);
    return cur;
  } catch (e) {
    console.warn('brisk grown:', e?.message || e);
    st.miss++;
    st.why = 'error';
    cur = null;
    return live();
  }
}

//
export function unpackAny(v, base) {
  if (v && typeof v === 'object' && v.__t)
    return v.__t === 'l'
      ? unpackLike(v.p, base)
      : v.__t === 't'
        ? unpackTable(v.p)
        : v.__t === 'k'
          ? keysToList(v.p)
          : v;
  return v;
}
const keysToList = ([x, z]) => {
  const X = unpackInts(x),
    Z = unpackInts(z),
    o = new Array(X.length);
  for (let i = 0; i < X.length; i++) o[i] = { x: X[i] / 4, y: 0, z: Z[i] / 4, height: 10, species: 'fir', hero: false };
  return o;
};
const setList = (a, l) => {
  a.length = 0;
  for (let i = 0; i < l.length; i++) a.push(l[i]);
  return a;
};
//
const put = (o, k, v, held) => {
  if (!Array.isArray(v)) {
    o[k] = v;
    return;
  }
  let c = held.get(v);
  if (!c) held.set(v, (c = Array.isArray(o[k]) && o[k] !== v ? o[k] : []));
  o[k] = setList(c, v);
};

function restore(ctx, H, D, mods) {
  const trees = unpackTable(D.trees),
    get = (v) => unpackAny(v, trees);
  const P = (k, d) => {
    const v = +(ctx.param?.(k, d) ?? d);
    return Number.isFinite(v) ? v : d;
  };
  //
  const env = {};
  for (const k in D.env) env[k] = get(D.env[k]);
  const api = {};
  for (const k in D.api) api[k] = get(D.api[k]);
  const pub = D.valley ? get(D.pub) : null,
    before = D.adapt?.before ? get(D.adapt.before) : null;
  const F = {};
  for (const k in D.fields) {
    const f = D.fields[k];
    F[k] = f.all ? { all: unpackF32(f.all) } : { q: f.q, x: unpackF32(f.x) };
  }
  const X = globalThis.__briskGrownX;
  const E = X?.survey ? X.survey(ctx, H, D) : H.survey();
  for (const k in env) E[k] = Array.isArray(env[k]) ? env[k].slice() : env[k];
  //
  for (const [a, e] of D.alias || []) api[a] = env[e];
  const vars = {};
  for (const k in D.vars) {
    const v = D.vars[k];
    if (v && v.__a) vars[k] = Array.isArray(api[v.__a]) ? api[v.__a].slice() : api[v.__a];
    else if (v && v.__h) {
      const o = { ...v.rest },
        inner = {};
      for (const m of v.keys) inner[m] = Array.isArray(api[m]) ? api[m].slice() : api[m];
      if (v.maps) {
        inner.canopyMaps = {};
        inner.canopyLightAt = () => 0;
      }
      o[v.at] = inner;
      vars[k] = o;
    } else vars[k] = get(v);
  }
  const extra = (D.extra || []).map((r) => (r >= 0 ? trees[r] : null));
  const loose = D.loose ? unpackTable(D.loose) : [];
  (D.extra || []).forEach((r, i) => {
    if (r < 0) extra[i] = loose[-1 - r];
  });
  const R = real(ctx);
  const write = (W) => {
    for (const [where, k, v] of W || []) {
      const o = where === 'c' ? R : where === 'g' ? ctx : R.terrain;
      if (o) o[k] = v;
    }
  };
  const maps = () =>
    D.maps && H.maps
      ? X?.maps
        ? X.maps(H.maps, E, trees, api.canopyUnder || [], P)
        : H.maps(E, trees, api.canopyUnder || [], P)
      : null;
  const held = new Map();
  const fillApi = (A) => {
    for (const k of D.order) {
      if (k in api) put(A, k, api[k], held);
    }
    for (const k of Object.keys(A)) if (!D.order.includes(k)) delete A[k];
  };
  if (H.later && D.later)
    E[H.later] = () => {
      E[H.later] = null;
    };
  const scratch = [];
  const G = {
    hit: true,
    order0: D.order0,
    later(c, last) {
      if (H.later) E[H.later] = null;
      write(D.writes2);
      const F = c?.forest;
      if (F) for (const [k, v] of D.pubw || []) F[k] = v;
      (D.held || []).forEach((h, i) => mods[i]?.load(h[2], c || ctx, E, last?.api, trees));
    },
    E,
    trees: scratch,
    vars,
    stats: api.stats,
    final: trees,
    fill(M) {
      for (const k in M) {
        const f = F[k];
        if (!f) continue;
        if (f.all) M[k].d.set(f.all);
        else fillField(M[k].d, RULE.fields[k], f.q, f.x);
      }
    },
    mark(last) {
      G.maps0 = last.api.canopyMaps;
      if (H.adapt && D.adapt) {
        const A = D.adapt;
        let kept0 = null;
        if (A.kept) {
          const X = unpackInts(A.kept[0]),
            Z = unpackInts(A.kept[1]),
            cover = new Set();
          for (let i = 0; i < X.length; i++) cover.add(X[i] * 65536 + Z[i]);
          kept0 = { cover, maps: A.keptMaps ? G.maps0 : undefined };
        }
        H.adapt({ before, mapped: A.sig ? { sig: A.sig, api: { canopyMaps: G.maps0 } } : null, kept0, env: E });
      }
    },
    dress(last) {
      if (D.valley) {
        fillApi(last.api);
        last.__bg = {
          hit: true,
          place(out) {
            for (const t of extra) out.push(t);
          },
          publish(fn, A, list, env) {
            const c = A.canopyMaps;
            if (D.maps) A.canopyMaps = null;
            fn(A, pub, env);
            if (D.maps && c) A.canopyMaps = c;
          },
        };
      }
    },
    dressed(last) {
      delete last.__bg;
    },
    done(last) {
      const A = last.api;
      fillApi(A);
      for (const k in env) if (Array.isArray(env[k])) E[k] = held.get(env[k]) || setList(E[k], env[k]);
      const m = maps();
      if (m) {
        A.canopyMaps = m;
        A.canopyLightAt = (x, z) => m.at(x, z);
        if (G.maps0 && D.adapt?.same && H.adapt) {
          const S = H.adapt();
          if (S.kept0) S.kept0.maps = m;
          if (S.mapped) S.mapped.api.canopyMaps = m;
        }
      }
      //
      const vals = D.order.map((k) => A[k]);
      for (const k of Object.keys(A)) delete A[k];
      D.order.forEach((k, i) => {
        A[k] = vals[i];
      });
      for (const [k, v] of Object.entries(D.stale || {})) if (R.stale) R.stale[k] = v;
      write(D.writes);
      last.trees = trees;
      return trees;
    },
  };
  return G;
}

//
export function gap(ctx, trees, fn) {
  if (cur?.hit) return trees;
  const r = fn ? fn(trees) : trees;
  if (cur?.rec) cur.gapped(r);
  return r;
}
export function step(ctx, trees, fn) {
  if (cur?.hit && trees === cur.final) return;
  fn();
}
export function publish(ctx, trees, make) {
  let f = make();
  if (cur?.hit && trees === cur.final) {
    if (cur.order0) {
      const o = { trees };
      for (const k of cur.order0) if (k in f) o[k] = f[k];
      for (const k in f) if (!(k in o)) o[k] = f[k];
      f = o;
    }
    const R = real(ctx),
      d = Object.getOwnPropertyDescriptor(R, 'forest');
    //
    if (d?.set) {
      ctx.forest = { ...f, trees: trees.filter((t) => !t.skip).map((t) => ({ ...t })) };
      const d2 = Object.getOwnPropertyDescriptor(R, 'forest');
      if (d2?.set && d2.configurable) {
        Object.defineProperty(R, 'forest', { value: f, writable: true, configurable: true, enumerable: true });
        return;
      }
    }
    ctx.forest = f;
    return;
  }
  if (cur?.rec) return cur.publish(ctx, trees, f);
  ctx.forest = f;
}
export async function later(ctx, E, k, last, run) {
  if (cur?.rec) return cur.later(ctx, E, k, last, run);
  if (cur?.hit) {
    cur.later(ctx, last);
    return;
  }
  await run(ctx);
}
/*                                   */
export function settle(ctx, trees) {
  const c = cur;
  cur = null;
  if (c?.rec) return c.settle(ctx, trees);
  if (!(c?.hit && trees === c.final)) {
    if (pending) {
      for (const k in pending) if (RULE.fields[k] && pending[k]?.d) roundField(pending[k].d, RULE.fields[k]);
      pending = null;
    }
    if (RULE && Array.isArray(trees)) roundTrees(trees, RULE);
  }
  if (globalThis.__briskGrownCheck) globalThis.__briskGrownCheck(digest(ctx, trees));
  const hit = !!(c?.hit && trees === c.final);
  if (!hit) globalThis.__briskGrown = null;
  if (RULE && globalThis.__briskGrownX?.settled) globalThis.__briskGrownX.settled(ctx, hit ? c.E : env, hit, trees);
  env = null;
}

//
function digest(ctx, trees, fnsOnly) {
  const A = ctx.forest || {},
    o = fnsOnly
      ? {}
      : { trees: hashOf(trees.map((t) => [t.x, t.y, t.z, t.height, t.radius, t.yaw, t.species, !!t.skip])) };
  for (const k of Object.keys(A)) {
    const v = A[k];
    if (k === 'trees' || /ms$/i.test(k) || k === 'stats') continue;
    if (fnsOnly && typeof v !== 'function') continue;
    if (typeof v === 'function') {
      const q = [];
      for (let i = 0; i < 200; i++) {
        let r;
        try {
          r = v((((i * 0.618034) % 1) - 0.5) * 900, (((i * 0.754878) % 1) - 0.5) * 900);
        } catch {
          r = 'E';
        }
        q.push(r && typeof r === 'object' ? Object.values(r).join() : r);
      }
      o[k] = hashOf(q, true);
    } else if (k === 'canopyMaps') o[k] = v?.inner?.px ? hashOf(v.inner.px) : '?';
    else if (k === 'valley') o[k] = 'object';
    else {
      try {
        o[k] = hashOf(v);
      } catch {
        o[k] = 'object';
      }
    }
  }
  return o;
}

const API = { srcHash, fixedOf, rootsOf, hostMod, real, ROOT, digest, heldOf };
