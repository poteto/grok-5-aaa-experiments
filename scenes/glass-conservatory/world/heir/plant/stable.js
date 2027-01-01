import { apply } from './ops.js';
import { harvest, stockFor, loadKits, growKit, growInPlace } from './stock.js';
import { loadBackdrop } from './backdrop.js';
import { region } from './region.js';
import * as Wd from './world.js';
import { hashStr, fract, ap, mul, Grid, KINDS } from './util.js';

export const STABLE = {
  on: 1,
  live: [],
  keep: [],
  cell: 0.25,
  margin: 0.5,
  passes: {
    bloom: { src: '../bloom/index.js' },
    beds: { src: '../beds/index.js', also: ['./backdrop.js'], tune: /^hrfol_hold$/ },
    hrMore: { src: '../more/index.js', tune: /^hrmore(?!log)/ },
  },
};
const ASSET = '../../../assets/heir/beds/stable.bin';
const num = (v) => (v == null || v === '' ? null : +v);
const q3 = (v) => Math.round(v * 1000);

async function bytes(rel) {
  const u = new URL(rel, import.meta.url);
  if (u.protocol === 'file:') return globalThis.process.getBuiltinModule('fs').readFileSync(u);
  const r = await fetch(u);
  if (!r.ok) throw new Error('missing ' + rel);
  return r.arrayBuffer();
}
let job = null;
export function loadStable(E) {
  if (!globalThis.__hrStableRec && !((num(E?.options?.tune?.hrstable) ?? STABLE.on) > 0)) return null;
  return (job ||= (async () => {
    const code = Promise.resolve({ bloom: 2006436390, beds: 1645413247, hrMore: 823327522 });
    if (globalThis.__hrStableRec) return { code: await code };
    const b = await new Response(
      new Blob([await bytes(ASSET)]).stream().pipeThrough(new DecompressionStream('gzip')),
    ).text();
    const D = JSON.parse(b);
    return D.v === 1 ? { D, code: await code } : null;
  })().catch((e) => {
    console.warn('stable: ' + (e.message || e));
    return null;
  }));
}

const tracked = (s) => !s.litter && !s.patch && s.kind !== 'cover';
const row = (p) => {
  const s = p.s;
  return [
    KINDS.indexOf(s.kind),
    q3(s.root[0]),
    q3(s.root[1]),
    q3(s.root[2]),
    Math.round(s.tris),
    q3(s.height),
    p.event ? 1 : 0,
  ];
};
const keyOf = (r) => r.join(',');

function zones(E) {
  const C = STABLE.cell,
    cells = new Set(),
    k = (i, j) => (i + 2048) * 4096 + j + 2048;
  const list = (a, b) =>
    []
      .concat(a || [], b || [])
      .filter(Boolean)
      .map((R) => {
        if (typeof R === 'function') return R;
        const g = region(R),
          y = g.flat ? 0 : (g.box[1] + g.box[4]) / 2;
        return (x, z) => g.has(x, y, z);
      });
  const live = list(E === false ? [] : STABLE.live, E?.hrStableLive),
    keep = list(E === false ? [] : STABLE.keep, E?.hrStableKeep);
  return {
    cells,
    live,
    keep,
    mark(x, z, m = STABLE.margin) {
      for (let i = Math.floor((x - m) / C); i <= Math.floor((x + m) / C); i++)
        for (let j = Math.floor((z - m) / C); j <= Math.floor((z + m) / C); j++) {
          const dx = Math.max(0, Math.abs((i + 0.5) * C - x) - C / 2),
            dz = Math.max(0, Math.abs((j + 0.5) * C - z) - C / 2);
          if (dx * dx + dz * dz <= m * m) cells.add(k(i, j));
        }
    },
    declared: (x, z) => live.some((f) => f(x, z)),
    kept: (x, z) => keep.some((f) => f(x, z)),
    touched(x, z) {
      if (keep.length && this.kept(x, z)) return false;
      return (live.length && this.declared(x, z)) || cells.has(k(Math.floor(x / C), Math.floor(z / C)));
    },
  };
}

function match(G, D, Z) {
  const now = G.orig.filter((p) => tracked(p.s)),
    rows = now.map(row),
    byKey = new Map();
  rows.forEach((r, i) => {
    const k = keyOf(r);
    (byKey.get(k) || byKey.set(k, []).get(k)).push(i);
  });
  const same = new Array(D.in.length).fill(null),
    near = new Array(D.in.length).fill(null),
    used = new Uint8Array(now.length),
    of = new Map();
  D.in.forEach((r, i) => {
    const L = byKey.get(keyOf(r));
    if (L?.length) {
      const j = L.shift();
      used[j] = 1;
      same[i] = near[i] = now[j];
      of.set(now[j], i);
    }
  });
  const grid = new Grid(0.5);
  now.forEach((p, j) => {
    if (!used[j]) grid.add(p.s.root[0], p.s.root[2], j);
  });
  let changed = 0;
  D.in.forEach((r, i) => {
    if (same[i]) return;
    const x = r[1] / 1000,
      y = r[2] / 1000,
      z = r[3] / 1000;
    let best = -1,
      bd = 0.3;
    grid.each(x, z, 0.3, (j) => {
      const s = now[j].s;
      if (used[j] || KINDS.indexOf(s.kind) !== r[0]) return;
      const d = Math.hypot(s.root[0] - x, (s.root[1] - y) * 0.5, s.root[2] - z);
      if (d < bd) {
        bd = d;
        best = j;
      }
    });
    if (best >= 0) {
      used[best] = 1;
      near[i] = now[best];
      const q = rows[best];
      if (q[4] === r[4] && q[6] === r[6] && [1, 2, 3, 5].every((k) => Math.abs(q[k] - r[k]) <= 2)) {
        same[i] = now[best];
        of.set(now[best], i);
        return;
      }
    }
    changed++;
    Z.mark(x, z);
  });
  now.forEach((p, j) => {
    if (!used[j]) {
      changed++;
      Z.mark(p.s.root[0], p.s.root[2]);
    }
  });
  return { same, near, of, changed };
}

function srcRef(s, idx) {
  if (s.kit) return String(s.id);
  const i = idx.get(s);
  return i == null ? null : i;
}

async function resolve(S, ref) {
  const G = S.G;
  if (ref == null) return null;
  if (typeof ref === 'number') {
    const p = S.M.same[ref];
    if (p) return { s: p.s, exact: true };
    const r = S.D.in[ref],
      kind = KINDS[r[0]],
      h = r[5] / 1000,
      n = S.M.near[ref];
    if (n && n.s.height > h * 0.6 && n.s.height < h * 1.6) return { s: n.s, r };
    let best = null,
      bs = 1e9;
    const sp = S.D.sp[ref];
    for (const e of [...stockFor(G, sp || kind), ...stockFor(G, kind)]) {
      const c =
        Math.abs(Math.log((e.height || h) / h)) * 3 +
        Math.abs(Math.log((e.tris || r[4]) / Math.max(1, r[4]))) * 0.5 +
        (e.species === sp ? 0 : 1);
      if (c < bs && !e.grown && e.s) {
        bs = c;
        best = e.s;
      }
    }
    return best ? { s: best, r } : null;
  }
  if (S.src.has(ref)) return S.src.get(ref);
  let s = null;
  if (ref.startsWith('grown:')) {
    const [base, at, k, seed] = ref.slice(6).split('@');
    s = stockFor(G, base.split('#')[0]).find((e) => e.grown && e.id === base)?.s || null;
    if (s && at) s = growInPlace(G, s, at.split(',').map(Number), +k, Wd.roomAt, Wd.roofAt, +seed);
  } else if (ref === 'kept-fern') s = S.E?.hrFol?.on?.includes('atelier_fern') ? await loadBackdrop() : null;
  else if (ref.includes('|')) {
    const [key, v, lod, h, ...more] = ref.split('|');
    G.kits ||= await loadKits({ kits: G.o.kits, engine: G.engine });
    const sp = G.kits.species.find((q) => q.key === key);
    if (sp) {
      const nv = Math.max(1, Math.min(sp.variants || 4, G.o.kitVariants || 6));
      let seed = 0;
      while ((hashStr(seed) % nv) + 1 !== +v && seed < 1000) seed++;
      s = await growKit(G, sp, {
        seed,
        lod: +lod,
        height: h ? +h : undefined,
        more: more.length ? JSON.parse(more.join('|')) : undefined,
      });
    }
  }
  const out = s ? { s, exact: true } : null;
  S.src.set(ref, out);
  return out;
}

function carry(M, r, s, at) {
  const k = Math.min(1.6, Math.max(0.6, r[5] / 1000 / s.height)),
    R = M.slice();
  for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) R[i] *= k;
  R[3] = R[7] = R[11] = 0;
  const p = ap(R, ...s.root);
  R[3] = at[0] - p[0];
  R[7] = at[1] - p[1];
  R[11] = at[2] - p[2];
  return R;
}

function watch(G) {
  const n0 = G.plants.length,
    before = G.plants.map((p) => [p.dead, p.M, p.moved, p.tint]),
    opts = new Map(),
    clone = G.clone,
    st = { ...G.stats },
    ko = G.keepOut.length;
  G.clone = function (src, T, o = {}) {
    const p = clone.call(this, src, T, o);
    if (p) opts.set(p, (o.events ? 1 : 0) | (o.ignoreKeepOut ? 2 : 0) | (o.force ? 4 : 0));
    return p;
  };
  return {
    n0,
    before,
    opts,
    st,
    ko,
    stop() {
      delete G.clone;
    },
    undo() {
      before.forEach(([d, M, m, t], i) => {
        const p = G.plants[i];
        if (p.M !== M) {
          p.M = M;
          G.place0(p);
        }
        p.dead = d;
        p.moved = m;
        p.tint = t;
      });
      G.plants.length = n0;
      G.stats.removed = st.removed;
      G.stats.moved = st.moved;
      G.stats.added = st.added;
    },
  };
}
const FLAGS = (f) => ({ events: !!(f & 1), ignoreKeepOut: !!(f & 2), force: !!(f & 4) });

function choices(G, W, refOf, srcOf) {
  const ed = [],
    add = [],
    own = [];
  W.before.forEach(([d, M, , t], i) => {
    const p = G.plants[i];
    if (d) return;
    if (!p.dead && p.M === M && p.tint === t) return;
    const ref = refOf(p);
    if (ref == null) {
      own.push(p);
      return;
    }
    ed.push(p.dead ? [ref] : p.tint !== t ? [ref, Array.from(p.M), p.tint] : [ref, Array.from(p.M)]);
    own.push(p);
  });
  const fresh = [];
  for (let i = W.n0; i < G.plants.length; i++) {
    const p = G.plants[i];
    if (p.dead || p.host) continue;
    const a = { s: srcOf(p.s), M: Array.from(p.M), at: p.root.slice(), id: p.id, f: W.opts.get(p) || 0 };
    if (p.tags) a.t = p.tags;
    if (p.tint) a.c = p.tint;
    if (p.vary === false) a.v = 0;
    if (p.wall) a.w = 1;
    if (p.guests.length) a.g = p.guests.map((g) => g.id);
    add.push(a);
    fresh.push(p);
  }
  return { ed, add, own, fresh };
}

const coarse = (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e4) / 1e4 : v);
const sig = (c) => hashStr(JSON.stringify([c.ed, c.add.map((a) => [a.s, a.M, a.id, a.t, a.c])], coarse));

function mergeList(stored, fresh, touched, at) {
  const out = [],
    holes = [];
  for (const a of stored) {
    const p = at(a);
    if (touched(p[0], p[2], a)) {
      holes.push(out.length);
      out.push(null);
    } else out.push(a);
  }
  let h = 0,
    n = 0;
  for (const a of fresh) {
    const p = at(a);
    if (!touched(p[0], p[2], a)) continue;
    n++;
    if (h < holes.length) out[holes[h++]] = a;
    else out.push(a);
  }
  const list = out.filter(Boolean);
  return { list, fresh: n, kept: list.length - n };
}

async function merge(S, W, rec, now) {
  const G = S.G,
    rep = { kept: 0, fresh: 0, swapped: 0, lost: 0 };
  const freshEd = new Map();
  for (const p of now.own) freshEd.set(p, [p.dead, p.M, p.moved, p.tint]);
  const ko = G.keepOut.splice(W.ko);
  try {
    return await mergeIn(S, W, rec, now, rep, freshEd);
  } finally {
    G.keepOut.push(...ko);
  }
}
async function mergeIn(S, W, rec, now, rep, freshEd) {
  const G = S.G,
    Z = S.Z,
    M = S.M;
  W.undo();
  const held = (p) => {
    const i = M.of.get(p);
    if (i == null) return false;
    const [x, , z] = p.s.root;
    return Z.kept(x, z) || !(Z.declared(x, z) || S.late.touched(x, z));
  };
  const set = (p, dead, T, tint) => {
    if (dead) {
      p.dead = true;
      G.stats.removed++;
      return;
    }
    if (T) {
      p.M = T.slice();
      if (!p.moved && !p.copy) G.stats.moved++;
      p.moved = true;
      G.place0(p);
    }
    if (tint) p.tint = tint;
  };
  const gone = [];
  for (const [ref, T, tint] of rec.ed) {
    const r = S.D.in[ref],
      p = M.same[ref];
    if (!T) gone.push([r[1] / 1000, r[3] / 1000, p && held(p) ? 0 : 1]);
    if (!p || !held(p) || p.dead) continue;
    if (!T) set(p, true);
    else set(p, false, T.some((v, i) => v !== p.M[i]) ? T : null, tint);
    rep.kept++;
  }
  for (const [p, [d, T, , t]] of freshEd) {
    if (!p.copy && tracked(p.s) && d && !held(p)) gone.push([p.s.root[0], p.s.root[2], 1]);
    if (held(p)) continue;
    if (d) set(p, true);
    else set(p, false, T !== p.M ? T : null, t);
    rep.fresh++;
  }
  const touched = (x, z) => {
    if (Z.kept(x, z)) return false;
    if (Z.declared(x, z) || S.late.touched(x, z)) return true;
    let a = -1;
    for (const g of gone) if (Math.abs(g[0] - x) < 0.01 && Math.abs(g[1] - z) < 0.01) a = Math.max(a, g[2]);
    return a >= 0 ? a === 1 : Z.touched(x, z);
  };
  const live = now.add.map((a, i) => ({ ...a, p: now.fresh[i] }));
  const { list } = mergeList(rec.add, live, touched, (a) => a.at);
  const ids = new Set(rec.add.map((a) => a.id));
  const put = (p, id, ph) => {
    p.id = id;
    p.ph = ph ?? fract(hashStr(id + G.seed) / 4294967296);
    G.plants.push(p);
    G.stats.added++;
  };
  const takeFresh = (a) => {
    const p = a.p,
      clash = ids.has(p.id);
    if (clash) put(p, p.id + 'n');
    else put(p, p.id, p.ph);
    for (const g of p.guests) {
      if (clash) g.id += 'n';
      g.ph = p.ph;
      G.plants.push(g);
    }
    rep.fresh++;
  };
  for (const a of list) {
    if (a.p) {
      takeFresh(a);
      continue;
    }
    const R = await resolve(S, a.s);
    let p = null;
    if (R) {
      const T = R.exact ? a.M.slice() : carry(a.M, R.r, R.s, a.at),
        n = G.plants.length;
      p = G.clone(R.s, T, { ...FLAGS(a.f), tag: a.t, tint: a.c, vary: a.v === 0 ? false : undefined, wall: !!a.w });
      if (p) {
        G.plants.length = n;
        G.stats.added--;
        put(p, a.id);
        if (a.g) {
          const src = R.s.kit ? null : G.orig[R.s.id];
          (src?.guests || []).forEach((g, i) => {
            if (!a.g[i]) return;
            const q = G.wrap(g.s, mul(T, g.M), true);
            q.id = a.g[i];
            q.ph = p.ph;
            q.host = p;
            q.tags = p.tags;
            p.guests.push(q);
            G.plants.push(q);
          });
        }
        if (R.exact) rep.kept++;
        else rep.swapped++;
      }
    }
    if (!p) {
      rep.lost++;
      const b = live.find(
        (b) => !b.used && !touched(b.at[0], b.at[2]) && Math.hypot(b.at[0] - a.at[0], b.at[2] - a.at[2]) < 0.4,
      );
      if (b) {
        b.used = 1;
        takeFresh(b);
      }
    }
  }
  return rep;
}

function flat(ops, out = []) {
  for (const o of [].concat(ops || [])) {
    if (!o || o.off) continue;
    if (Array.isArray(o)) flat(o, out);
    else if (o.ops) {
      const { ops: inner, ...d } = o;
      flat(
        inner.map((q) => ({ ...d, ...q })),
        out,
      );
    } else out.push(o);
  }
  return out;
}
const plain = (o) => {
  try {
    return JSON.stringify(o, (k, v) => (typeof v === 'function' ? String(v) : ArrayBuffer.isView(v) ? v.length : v));
  } catch {
    return null;
  }
};

const LOCAL = new Set(['clear', 'remove', 'keepout', 'ground', 'protect', 'tint', 'lift', 'settle', 'raise']);

function worldSig(G) {
  const r = (v) => Math.round(v * 1000);
  return hashStr(
    JSON.stringify([
      Wd.eyes(2).map((c) => [...c.eye, ...c.at, c.fov].map(r)),
      Wd.sunDir().map(r),
      G.events.map((e) => [e.id, ...e.c.map(r), e.r]),
      G.seed,
      G.planned,
    ]),
  );
}
function passSig(S, o, code) {
  const t = S.E?.options?.tune || {};
  if (o.op === 'run') {
    const P = STABLE.passes[o.name];
    if (o.hold === false) return null;
    if (o.hold != null) return hashStr(JSON.stringify(typeof o.hold === 'function' ? o.hold() : o.hold));
    if (!P || code[o.name] == null) return null;
    return hashStr(
      code[o.name] +
        JSON.stringify(
          P.tune
            ? Object.keys(t)
                .filter((k) => P.tune.test(k))
                .sort()
                .map((k) => [k, +t[k] || t[k]])
            : [],
        ),
    );
  }
  if (LOCAL.has(o.op) && o.share == null) return null;
  const s = plain(o);
  return s == null ? null : hashStr(s);
}

export async function hold(G, ops) {
  const E = G.engine,
    t = E?.options?.tune || {},
    mode = num(t.hrstable) ?? STABLE.on,
    rec = globalThis.__hrStableRec;
  if ((!rec && !(mode > 0)) || G.pass > 1 || E?.genOpts?.draft) return apply(G, ops);
  const L = await loadStable(E);
  if (!L) {
    if (E) E.hrStable = { state: 'missing' };
    return apply(G, ops);
  }
  let t0 = performance.now(),
    ms = 0;
  const lap = () => {
    ms += performance.now() - t0;
  };
  const S = { G, E, src: new Map(), Z: zones(E), late: zones(false) },
    rep = { state: rec ? 'recording' : 'same', passes: {} };
  if (E) E.hrStable = rep;
  const list = flat(ops),
    names = new Map(),
    nameOf = (o) => {
      const n = o.name || o.op,
        i = names.get(n) || 0;
      names.set(n, i + 1);
      return i ? `${n}.${i}` : n;
    };
  const world = worldSig(G);
  if (rec) {
    const now = G.orig.filter((p) => tracked(p.s)),
      idx = new Map(now.map((p, i) => [p.s, i]));
    const D = { v: 1, world, in: now.map(row), sp: {}, stock: {}, passes: {} };
    for (const o of list) {
      const name = nameOf(o),
        sg = passSig(S, o, L.code);
      if (sg == null) {
        await apply(G, [o]);
        continue;
      }
      const W = watch(G),
        ext = {};
      G.hold = { ext, record: true, list: (k, items) => (ext[k] = items), get() {}, mark() {} };
      try {
        await apply(G, [o]);
      } finally {
        W.stop();
        G.hold = null;
      }
      const c = choices(
        G,
        W,
        (p) => (p.copy ? null : idx.get(p.s)),
        (s) => srcRef(s, idx),
      );
      if (c.add.some((a) => a.s == null)) continue;
      for (const a of c.add) if (typeof a.s === 'number') D.sp[a.s] = now[a.s].s.species;
      D.passes[name] = { sig: sg, h: sig(c), ed: c.ed, add: c.add, ext };
    }
    for (const k of G._pools?.keys() || []) {
      const P = G.stock?.get(k);
      if (P?.length) {
        D.stock[k] = P.map((e) => idx.get(e.s) ?? -1);
        for (const e of P) if (idx.has(e.s)) D.sp[idx.get(e.s)] = e.s.species;
      }
    }
    rec(D);
    return G;
  }
  const D = (S.D = L.D);
  if (D.world !== world) {
    rep.state = 'cameras or events moved';
    return apply(G, ops);
  }
  S.M = match(G, D, S.Z);
  rep.changed = S.M.changed;
  S.idx = new Map([...S.M.of].map(([p, i]) => [p.s, i]));
  if (S.M.changed && !G.stock)
    try {
      const H = harvest(G, G.o.stockPer || 8);
      for (const k in D.stock) {
        const F = H.get(k) || [],
          P = D.stock[k]
            .map((i, j) => {
              const p = i >= 0 && (S.M.same[i] || S.M.near[i]);
              return p
                ? {
                    id: `${k}#${j}`,
                    kind: p.kind,
                    species: p.species,
                    height: p.s.height,
                    radius: p.s.radius,
                    tris: p.s.tris,
                    from: p,
                    s: p.s,
                  }
                : F[j % Math.max(1, F.length)];
            })
            .filter(Boolean);
        if (P.length) H.set(k, P);
      }
      G.stock = H;
    } catch (e) {
      console.warn('stable: stock ' + e);
    }
  lap();
  const seen = (W) =>
    choices(
      G,
      W,
      (p) => (p.copy ? null : S.M.of.get(p)),
      (s) => srcRef(s, S.idx),
    );
  for (const o of list) {
    const name = nameOf(o),
      R = D.passes[name];
    const sg = R && num(t['hrstable_' + (o.name || o.op)]) !== 0 ? passSig(S, o, L.code) : null;
    if (!R || sg !== R.sig) {
      if (R) rep.passes[name] = sg == null ? 'off' : 'changed';
      if (LOCAL.has(o.op) && o.share == null) {
        await apply(G, [o]);
        continue;
      }
      const W = watch(G);
      try {
        await apply(G, [o]);
      } finally {
        W.stop();
      }
      const c = seen(W);
      if (R && sig(c) === R.h) continue;
      const key = (v) => JSON.stringify(v, coarse),
        at = (ref) => S.late.mark(D.in[ref][1] / 1000, D.in[ref][3] / 1000);
      const was = new Set(R ? [...R.ed.map(key), ...R.add.map((a) => key([a.s, a.M]))] : []),
        is = new Set();
      for (const e of c.ed) {
        is.add(key(e));
        if (!was.has(key(e))) at(e[0]);
      }
      for (const p of c.own) if (!p.copy && !S.M.of.has(p) && tracked(p.s)) S.late.mark(p.s.root[0], p.s.root[2]);
      for (const a of c.add) {
        is.add(key([a.s, a.M]));
        if (!was.has(key([a.s, a.M]))) S.late.mark(a.at[0], a.at[2]);
      }
      if (R) {
        for (const e of R.ed) if (!is.has(key(e))) at(e[0]);
        for (const a of R.add) if (!is.has(key([a.s, a.M]))) S.late.mark(a.at[0], a.at[2]);
      }
      continue;
    }
    const W = watch(G),
      ext = {};
    const off = (x, z) => S.Z.touched(x, z) || (!S.Z.kept(x, z) && S.late.touched(x, z));
    G.hold = {
      record: false,
      force: mode >= 2,
      strict: !!t.hstrict,
      mark: (x, z, m) => S.Z.mark(x, z, m),
      touched: off,
      get: (k) => R.ext?.[k],
      list(k, items, at = (a) => a.at) {
        const old = R.ext?.[k];
        if (!old) return items;
        if (mode < 2 && !S.Z.live.length && JSON.stringify(old, coarse) === JSON.stringify(items, coarse)) return items;
        const m = mergeList(old, items, off, at);
        ext[k] = { kept: m.kept, fresh: m.fresh };
        return m.list;
      },
    };
    const failed = G.stats.warn.length;
    try {
      await apply(G, [o]);
    } finally {
      W.stop();
      G.hold = null;
    }
    t0 = performance.now();
    let back = null;
    try {
      const c = seen(W),
        more = Object.keys(ext).length > 0;
      if (
        mode < 2 &&
        !S.Z.live.length &&
        sig(c) === R.h &&
        c.own.length === c.ed.length + c.own.filter((p) => p.copy || !tracked(p.s)).length
      ) {
        rep.passes[name] = more ? ext : 'same';
        if (more) rep.state = 'held';
      } else if (G.stats.warn.length > failed && !c.ed.length && !c.add.length) rep.passes[name] = 'failed';
      else {
        const was = G.plants.map((p) => [p, p.dead, p.M, p.moved, p.tint, p.id, p.ph]),
          st = { ...G.stats };
        back = () => {
          G.plants.length = 0;
          for (const [p, d, T, m, c2, id, ph] of was) {
            if (p.M !== T) {
              p.M = T;
              G.place0(p);
            }
            Object.assign(p, { dead: d, moved: m, tint: c2 });
            if (p.copy) {
              p.id = id;
              p.ph = ph;
            }
            G.plants.push(p);
          }
          Object.assign(G.stats, st);
        };
        rep.passes[name] = { ...(await merge(S, W, R, c)), ...ext };
        rep.state = 'held';
      }
    } catch (e) {
      console.warn('stable: ' + (e.stack || e));
      rep.passes[name] = 'error';
      back?.();
      if (t.hstrict) throw e;
    }
    lap();
  }
  rep.ms = Math.round(ms);
  if (rep.state === 'held') E?.loadLog?.push('stable: ' + JSON.stringify(rep));
  return G;
}
