import { adopted, spansOf } from './adopt.js';
import { runs } from './util.js';
import { pin } from './pins.js';
import { loadBackdrop } from './backdrop.js';

const FAMILIES = [];
let TOOLS = {};
const num = (v) => (v == null || v === '' ? null : +v);

export function stateOf(F, t = {}) {
  if (num(t.hrfol) === 0 || num(t.heir) === 0 || num(t.h_plant) === 0) return 0;
  const own = num(t['hrfol_' + F.id]);
  if (own != null) return own;
  if (t.hrfol_only != null && t.hrfol_only !== '') {
    const L = String(t.hrfol_only).split(/[,+ ]/);
    return L.includes(F.id) || L.includes(F.team) || L.includes('all') ? (F.hasSwap === false ? 2 : 1) : 0;
  }
  if (num(t['hrfol_' + F.team]) === 0) return 0;
  return F.mode ?? 1;
}

function defaults(t) {
  if (!t) return;
  for (const F of FAMILIES) {
    if (!stateOf(F, t)) continue;
    for (const k in F.tune || {}) if (t[k] == null) t[k] = F.tune[k];
  }
}

const live = (E) =>
  (E.hrFol ||= { on: [], stats: { families: {}, ms: 0 }, made: new Map(), st: new Map(), mats: new Set() });
const stat = (H, F) => (H.stats.families[F.id] ||= { ms: 0, parts: 0, added: 0, removed: 0 });

const ours = (p) => {
  const n = p?.name || '',
    g = p?.gen || '';
  return g === 'veil' || g === 'hrCanopy' || /^hr/i.test(n) || /^hr/i.test(g) || /^veil-/.test(n);
};
const flowers = (p) => !!(p?.bkTag || p?.bk);
const trisOf = (p) => {
  const I = p?.geometry?.index;
  return I ? (I.length / 3) * (p.instances ? p.instances.length / 16 : 1) : 0;
};

async function guarded(F, job, parts, ctx) {
  const E = ctx?.engine;
  if (!E) return job(parts, ctx);
  const H = live(E),
    t0 = performance.now(),
    S = stat(H, F),
    had = new Set(parts);
  let out = (await job(parts, ctx)) || parts;
  S.ms += Math.round(performance.now() - t0);
  if (out === parts) return parts;
  const kept = new Set(out),
    lost = new Map();
  let gone = 0,
    back = 0;
  for (const p of parts) {
    if (kept.has(p)) continue;
    gone += trisOf(p);
    if (ours(p) || (flowers(p) && !F.flowers)) lost.set(p, false);
  }
  if (lost.size) {
    const byName = new Map([...lost.keys()].map((p) => [p.name, p]));
    out = out.map((p) => {
      if (had.has(p)) return p;
      const w = [p.bkWas, p.atWas, byName.get(p.name)].find((q) => lost.has(q));
      if (!w) return p;
      lost.set(w, true);
      return w;
    });
    for (const [p, ok] of lost) {
      if (!ok) out.push(p);
      gone -= trisOf(p);
    }
    S.guarded = lost.size;
  }
  for (const p of out) {
    if (had.has(p)) continue;
    if (p.botTag || p.atNew || !(p.bkWas || p.atWas)) {
      p.hrFol = F.id;
      S.parts++;
      S.added += trisOf(p);
    } else back += trisOf(p);
  }
  S.removed += Math.max(0, Math.round(gone - back));
  S.added = Math.round(S.added);
  return out;
}

async function watchQueue(F, E, f) {
  const Q = () =>
    Object.values(E.folSwap || {})
      .filter(Array.isArray)
      .concat(E.atRT?.jobs ? [E.atRT.jobs] : []);
  const before = new Set(Q().flat());
  const r = await f();
  const off = live(E).st.get(F.id) === 2;
  for (const a of Q())
    for (let i = a.length - 1; i >= 0; i--) {
      const j = a[i];
      if (before.has(j) || j?.hrFol) continue;
      let w;
      if (typeof j === 'function') w = (ps, c) => guarded(F, j, ps, c);
      else if (Array.isArray(j)) {
        const g = typeof j[1] === 'function' ? j[1] : j[1]?.last;
        if (!g) continue;
        w = [j[0], (ps, c) => guarded(F, g, ps, c), ...j.slice(2)];
      } else continue;
      if (off) {
        a.splice(i, 1);
        continue;
      }
      w.hrFol = F.id;
      a[i] = w;
    }
  return r;
}

function knobRoom(slot, knobs, E, SLOTS) {
  const K = E.fol7?.knobs;
  if (!K || !knobs?.length) return;
  const b = K.base[slot];
  if (b != null && (b + 4) * 4 <= K.v.length) return;
  const taken = (K.botTaken ||= new Set()),
    t = E.options?.tune || {};
  const free = Object.keys(SLOTS).find((n) => {
    const k = K.base[n];
    if (k == null || (k + 4) * 4 > K.v.length || taken.has(n)) return false;
    const s = SLOTS[n],
      F = FAMILIES.find((f) => f.id === s?.hrFol);
    return F ? !stateOf(F, t) : !s?.knobs?.length;
  });
  if (!free) return;
  taken.add(free);
  K.base[slot] = K.base[free];
  for (let i = 0; i < 16; i++) K.v[K.base[slot] * 4 + i] = t[`fk_${slot}_${i}`] ?? knobs[i] ?? 0;
  K.flush();
}

export const kitOnly = (m) => {
  const o = { ...m };
  for (const h of ['early', 'late', 'last']) if (!(m.always || []).includes(h)) delete o[h];
  return o;
};

export function host(F, slot, make, SLOTS, kit, tools) {
  FAMILIES.push(F);
  if (tools) TOOLS = tools;
  const full = make(1);
  let bare = null;
  const pick = (st) => (st === 2 ? (bare ||= make(2)) : full);
  const of = (E) => E?.hrFol?.made.get(F.id);
  const o = { ...full, hrFol: F.id, off: false };
  o.textures = (t) => {
    defaults(t);
    const s = stateOf(F, t);
    if (!s) return [];
    const x = pick(s).textures;
    return (typeof x === 'function' ? x(t) : x) || [];
  };
  o.materials = async (M, k) => {
    const E = k.engine,
      s = stateOf(F, E?.options?.tune || k.tune || {});
    if (!s) return;
    const H = live(E),
      m = pick(s),
      t0 = performance.now(),
      before = new Set(Object.keys(M));
    H.made.set(F.id, m);
    H.st.set(F.id, s);
    H.on.push(F.id);
    if (F.bot && E.device) delete o.late;
    knobRoom(slot, m.knobs, E, SLOTS);
    if (F.id === 'atelier_fern') loadBackdrop();
    try {
      await watchQueue(F, E, () => m.materials?.(M, k));
    } catch (e) {
      H.made.delete(F.id);
      H.on.splice(H.on.indexOf(F.id), 1);
      stat(H, F).error = String(e?.message || e);
      console.warn(`foliage ${F.id}: ` + (e?.stack || e));
      if (E.options?.tune?.hstrict) throw e;
      return;
    }
    for (const n of Object.keys(M)) if (!before.has(n) && s === 1) H.mats.add(n);
    if (F.wasName && E.atRT?.fams?.has?.(F.family)) {
      E.atRT.fams.add(F.wasName);
      for (const j of E.atRT.jobs || []) if (Array.isArray(j) && j[0] === F.family) j[0] = F.wasName;
    }
    stat(H, F).setupMs = Math.round(performance.now() - t0);
    if (s === 2) stat(H, F).kitOnly = 1;
  };
  if (full.layer) o.layer = (k) => of(k.engine)?.layer?.(k) || [];
  for (const h of ['early', 'late'])
    if (full[h])
      o[h] = (parts, ctx) => {
        const E = ctx.engine,
          m = of(E);
        if (!m?.[h]) return parts;
        if (F.bot)
          return watchQueue(F, E, () =>
            E.device ? m[h](parts, ctx) : E.hrFol.st.get(F.id) === 2 ? parts : guarded(F, m[h], parts, ctx),
          );
        if (E.hrFol.st.get(F.id) === 2 && m === full) return parts;
        return watchQueue(F, E, () => guarded(F, m[h], parts, ctx));
      };
  if (full.object)
    o.object = (p, x, E) => {
      const m = of(E);
      return m?.object ? m.object(p, x, E) : x;
    };
  if (full.afterLoad) o.afterLoad = (E, r) => of(E)?.afterLoad?.(E, r);
  if (full.build) o.build = (ctx) => of(ctx.engine)?.build?.(ctx);
  delete o.kit;
  if (kit?.SPECIES) {
    const K = pin(kit, F.pins);
    o.hrKit = {
      name: F.kit || F.family,
      mod: {
        alias: [F.team, F.id, ...(F.was || [])],
        SPECIES: K.SPECIES,
        grow: (id, a) => K.grow(id, a),
        ...(kit.placed ? { placed: kit.placed } : {}),
        ...(K.moved && Object.keys(K.moved).length ? { moved: K.moved } : {}),
      },
    };
  }
  return o;
}

export function kitsOf(E) {
  const out = [];
  for (const [, s] of E?.fol7?.list || [])
    if (s?.hrKit && E.hrFol?.made.has(s.hrFol)) out.push([s.hrKit.name, s.hrKit.mod]);
  return out;
}

const TALL = new Set([1, 2, 3, 9, 12]);
function tallShare(g) {
  const X = g.extra;
  if (!X) return 0;
  let n = 0,
    k = 0;
  const st = Math.max(4, ((X.length / 2000) | 0) * 4);
  for (let i = 2; i < X.length; i += st) {
    n++;
    if (TALL.has(Math.floor(X[i] + 1e-4) >> 5)) k++;
  }
  return n ? k / n : 0;
}

function bakeOcclusion(E, parts) {
  const hooks = [];
  for (const F of FAMILIES) {
    const m = E.hrFol.made.get(F.id);
    if (m?.object && !F.bot) hooks.push(m.object);
  }
  if (!hooks.length) return parts;
  let n = 0;
  for (const p of parts) {
    if (!p.hrFol || !p.occlCoded || !p.geometry?.color) continue;
    const g = p.geometry,
      C0 = g.color;
    let o = { name: p.name, geometry: g, instances: p.instances, material: null };
    for (const h of hooks) {
      try {
        o = h(p, o, E) || o;
      } catch {}
    }
    const C = o.geometry?.color;
    if (C && C !== C0 && C.length === C0.length) {
      p.geometry = { ...g, color: C };
      n++;
    }
    for (const k in p) if (/Occ$/.test(k) && p[k]?.full) delete p[k];
  }
  for (const k of Object.keys(E)) if (/^[a-z]+Occ$/.test(k) && E[k] instanceof Map) E[k].clear();
  TOOLS.forget?.();
  E.hrFol.stats.baked = n;
  return parts;
}

const climbing = (g) => {
  const X = g.extra;
  if (!X || !X.length) return false;
  let n = 0,
    k = 0;
  const st = Math.max(4, ((X.length / 2000) | 0) * 4);
  for (let i = 2; i < X.length; i += st) {
    n++;
    if (Math.floor(X[i] + 1e-4) >> 5 === 13) k++;
  }
  return k > n * 0.5;
};

function trimClimber(g, Vs, volD, rep) {
  const P = g.position,
    I = g.index,
    X = g.extra,
    R = runs(g);
  const inside = (x, y, z) => {
    for (const V of Vs) {
      const b = V.box;
      if (x < b[0] || y < b[1] || z < b[2] || x > b[3] || y > b[4] || z > b[5]) continue;
      if (volD(V, x, y, z) < 0) return true;
    }
    return false;
  };
  const stem = (r) => {
    const m = X[R.V0[r] * 4];
    return m >= 2.9 && m < 3.99;
  };
  const same = (a, b) => a >= 0 && b < R.n && X[R.V0[a] * 4 + 2] === X[R.V0[b] * 4 + 2];
  const end = new Int32Array(R.n);
  for (let r = 0; r < R.n; r++) end[r] = R.T0[r + 1];
  const cell = (x, y, z) =>
    (Math.floor(x * 10) + 512) * 1048576 + (Math.floor(y * 10) + 512) * 1024 + Math.floor(z * 10) + 512;
  const gone = new Set(),
    kept = new Set();
  let any = false;
  const mark = (S, v) => S.add(cell(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]));
  const near = (S, x, y, z) => {
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) if (S.has(cell(x + a * 0.1, y + b * 0.1, z + c * 0.1))) return true;
    return false;
  };
  const stalk = (r) => stem(r) && r + 1 < R.n && !stem(r + 1) && same(r, r + 1);
  for (let r = 0; r < R.n; r++) {
    if (!stem(r) || stalk(r)) continue;
    const a = R.V0[r] * 3,
      b = R.V1[r] * 3,
      dx = P[b] - P[a],
      dy = P[b + 1] - P[a + 1],
      dz = P[b + 2] - P[a + 2];
    let cut = -1;
    if (dy < -0.1 && -dy > 0.6 * Math.hypot(dx, dy, dz))
      for (let t = R.T0[r]; t < R.T0[r + 1]; t += 3) {
        const v = I[t] * 3;
        if (inside(P[v], P[v + 1], P[v + 2])) {
          cut = t;
          break;
        }
      }
    if (cut >= 0) {
      end[r] = cut;
      any = true;
      rep.removed++;
    }
    for (let t = R.T0[r]; t < R.T0[r + 1]; t += 3) mark(t < end[r] ? kept : gone, I[t]);
  }
  for (let r = 0; r < R.n; r++) {
    if (stem(r)) continue;
    let x = 0,
      y = 0,
      z = 0;
    const a = R.V0[r],
      b = R.V1[r],
      n = b - a + 1;
    for (let v = a; v <= b; v++) {
      x += P[v * 3];
      y += P[v * 3 + 1];
      z += P[v * 3 + 2];
    }
    const s = r > 0 && stalk(r - 1) ? r - 1 : -1,
      o = (s >= 0 ? R.V0[s] : a) * 3;
    if (
      inside(x / n, y / n, z / n) ||
      (gone.size && near(gone, P[o], P[o + 1], P[o + 2]) && !near(kept, P[o], P[o + 1], P[o + 2]))
    ) {
      end[r] = R.T0[r];
      if (s >= 0) end[s] = R.T0[s];
      any = true;
      rep.removed++;
    }
  }
  if (!any) return null;
  let n = 0;
  for (let r = 0; r < R.n; r++) n += end[r] - R.T0[r];
  const J = new Uint32Array(Math.max(3, n));
  let k = 0;
  for (let r = 0; r < R.n; r++) {
    J.set(I.subarray(R.T0[r], end[r]), k);
    k += end[r] - R.T0[r];
  }
  return J;
}

async function cutWells(E, parts) {
  const t = E.options?.tune || {};
  if (t.veil === 0 || num(t.hrfol_cut) === 0 || E.genOpts?.draft || !TOOLS.cutter) return parts;
  const { wells, clear, toVolumes, volD } = await TOOLS.cutter();
  const mine = [],
    at = [],
    W = wells(),
    Vs = toVolumes && volD ? toVolumes(W) : null,
    trimmed = { removed: 0 };
  let cut = 0;
  parts.forEach((p, i) => {
    const g = p.geometry;
    if (!p.hrFol || !g?.index || g.index.length < 6 || p.rig || p.skin || g.skin) return;
    const wood = /bark|trunk|wood/.test(String(p.mat));
    if (Vs && !wood && !p.instances && climbing(g)) {
      const J = trimClimber(g, Vs, volD, trimmed);
      if (J) {
        cut += (g.index.length - J.length) / 3;
        p.geometry = { ...g, index: J };
        if (p.perf) p.perf = undefined;
      }
      return;
    }
    mine.push({
      name: String(i),
      mat: wood ? 'bark' : 'leaf',
      gen: 'canopy',
      geometry: g,
      ...(p.instances ? { instances: p.instances } : {}),
      settle: wood ? 'wood' : 'plant',
    });
    at.push(i);
  });
  const rep = {},
    res = mine.length ? clear(mine, W, { report: rep }) : [];
  E.hrFol.stats.wells = rep;
  if (trimmed.removed) {
    rep.trimmed = trimmed.removed;
    rep.tris = Math.round(cut);
  }
  if (!rep.removed) return parts;
  const by = new Map(res.map((q) => [+q.name, q])),
    out = parts.slice();
  for (const i of at) {
    const p = parts[i],
      q = by.get(i);
    if (!q) {
      cut += trisOf(p);
      out[i] = null;
      continue;
    }
    if (q.geometry === p.geometry && q.instances === p.instances) continue;
    const was = trisOf(p);
    if (q.geometry !== p.geometry)
      p.geometry = {
        ...p.geometry,
        index:
          q.geometry.index !== p.geometry.index && q.geometry.index.length >= 3 ? q.geometry.index : new Uint32Array(3),
      };
    if (q.instances) p.instances = q.instances;
    if (p.perf) p.perf = undefined;
    cut += was - trisOf(p);
  }
  rep.tris = Math.round(cut);
  return out.filter(Boolean);
}

export async function after(parts, ctx) {
  const E = ctx?.engine;
  if (!E?.hrFol?.on.length || E.hrFol.done) return parts;
  const H = E.hrFol,
    t0 = performance.now();
  H.done = true;
  try {
    parts = parts.map((p) => {
      if (!adopted(p) || flowers(p) || ours(p)) return p;
      const q = { ...p };
      if (!q.hrFol)
        q.hrFol =
          (p.atNew ? 'atelier_' : 'botanist_') +
          String(p.name || '')
            .split(/[-_]/)[1]
            ?.replace(/\d+$/, '');
      const S = spansOf(p);
      if (S) q.hrSpans = S;
      return q;
    });
    parts = bakeOcclusion(E, parts);
    parts = await cutWells(E, parts);
    if (H.on.includes('atelier_fern')) await loadBackdrop();
    const tall = new Map();
    for (const p of parts)
      if (p.hrFol && p.mat !== 'bark' && p.geometry?.extra) {
        const a = tall.get(p.hrFol) || [0, 0];
        a[0] += tallShare(p.geometry);
        a[1]++;
        tall.set(p.hrFol, a);
      }
    for (const p of parts) {
      if (!p.hrFol || !p.geometry) continue;
      const wood = p.mat === 'bark',
        a = tall.get(p.hrFol),
        high = wood ? (a ? a[0] / a[1] > 0.5 : true) : tallShare(p.geometry) > 0.5;
      if (wood && high && p.gen === 'extra') p.gen = 'canopy';
      if (!wood && !high && p.keep) delete p.keep;
    }
  } catch (e) {
    console.warn('foliage: ' + (e?.stack || e));
    if (E.options?.tune?.hstrict) throw e;
  }
  H.stats.ms = Math.round(performance.now() - t0);
  E.loadLog?.push(`heir.foliage: ${H.stats.ms} ms`);
  return parts;
}

export function lend(E) {
  if (!E?.hrFol?.on.length || !Array.isArray(E.heir)) return;
  E.heir = E.heir.map(([n, s]) => {
    if (n !== 'dress' || !s?.last) return [n, s];
    return [
      n,
      {
        ...s,
        last: async (parts, ctx) => {
          const lent = new Map();
          const seen = parts.map((p) => {
            if (
              !p.hrFol ||
              p.keep ||
              p.mat === 'leaf' ||
              p.mat === 'bark' ||
              p.material ||
              !p.geometry ||
              tallShare(p.geometry) > 0.5
            )
              return p;
            const q = { ...p, mat: 'leaf', hrLent: p.mat };
            lent.set(q, p);
            return q;
          });
          if (!lent.size) return s.last(parts, ctx);
          const out = (await s.last(seen, ctx)) || seen;
          return out.map((p) => {
            if (!p.hrLent) return p;
            if (lent.has(p)) return lent.get(p);
            const r = { ...p, mat: p.hrLent };
            delete r.hrLent;
            return r;
          });
        },
      },
    ];
  });
}
