import { LOD, warn, shotError } from './lod_shared.js';
const G = globalThis;
const TABLE = {
  lock: { helmet: 2, hard: 2 },
  work: { helmet: 1.6, hard: 2 },
  close: { helmet: 1.6 },
  'work-2': { hard: 2 },
};
const CAP = { wide: 1.5e6, lock: 0.6e6, work: 1.2e6, close: 1.2e6, 'work-2': 1.2e6 };
const M = { q: 0, raw: 0, over: null, fit: {}, add: {}, now: 0, cost: {}, drop: 0, was: 0, v: 0, ms: 0 };
const cl = (v) => Math.max(0, Math.min(1, +v || 0));
const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const set = (v) => {
  M.raw = cl(v);
  M.q = M.over ?? M.raw;
};
/*                                                                        */
function val(f, shot) {
  if (f === true) return 2;
  if (Array.isArray(f)) return f.includes(shot) ? 2 : 1;
  if (obj(f)) {
    if (f.shots || f.factor || f.reach || f.gain)
      return f.shots && ![].concat(f.shots).includes(shot) ? 1 : +(f.factor ?? (f.reach > 1 ? f.reach : 2));
    return val(f[shot] ?? f['*'], shot);
  }
  return +f;
}
function table() {
  if (M.T) return M.T;
  const T = (M.T = {});
  for (const s in TABLE) T[s] = { ...TABLE[s] };
  M.R = [];
  for (const X of [G.__lodMore, LOD.cfg.film]) {
    if (Array.isArray(X)) {
      M.R.push(...X.filter((r) => r && r.film !== undefined));
      continue;
    }
    if (!obj(X)) continue;
    for (const s in X) T[s] = obj(X[s]) ? { ...(obj(T[s]) ? T[s] : {}), ...X[s] } : X[s];
  }
  return T;
}
function factor(O, shot) {
  if (!O?.fresh) return 1;
  let f = O.film;
  if (f === undefined) {
    const T = table();
    for (const r of M.R)
      if (r.dq != null && [].concat(r.dq).includes(O.dq)) {
        f = r.film;
        break;
      }
    if (f === undefined) {
      const t = T[shot] ?? T['*'];
      f = obj(t) ? (t[O.dq] ?? t['*']) : t;
    }
  }
  f = val(f, shot);
  return f > 1 ? Math.min(f, 8) : 1;
}
export const keep = (s, shot) => {
  const f = factor({ fresh: true, film: s.film, dq: s.dq }, shot);
  return f > 1 ? Math.min(12, f * 1.2) : 1;
};
let K = null;
const raw = (u, V) => {
  const s = u.tie ? u.tie.sel : u.sel;
  return V.ppu / K.dist(V, s[0], s[1], s[2], s[3]);
};

function hold(ctx, live, vs, si, id) {
  const W = ctx.W,
    todo = [];
  for (const L of live) {
    const ok = (u) =>
      u.type === 'chain' &&
      u.o?.fresh &&
      !u.plain &&
      !u.R &&
      !(u.cells && !u.cells.lock) &&
      !(u.tie ? u.tie.hold : u.hold)?.[si] &&
      (!u.tie || u.g === u.tie.g);
    const bad = new Set(L.units.filter((u) => u.tie && !ok(u)).map((u) => u.tie));
    const H = L.units.filter((u) => ok(u) && !bad.has(u.tie) && factor(u.o, id) > 1);
    if (H.length) todo.push({ L, H, who: new Set() });
  }
  if (!todo.length) return;
  for (const v of vs) {
    const st = W.evaluate(W.fAt(v.time, si)),
      view = { eye: v.pos, ppu: 540 / v.tanY / shotError(id) };
    for (const { L, H, who } of todo)
      for (const I of L.plan.users) {
        if (!st.vis[I.index] || (I.lodFor && I.lods[I.lodFor[si]] !== L.plan.model)) continue;
        who.add(I);
        const Vs = [];
        for (const u of H) {
          const V = (Vs[u.g] ||= K.local(
            view,
            null,
            st.grp[I.index]?.[Math.max(0, I.groups.indexOf(L.a.groups[u.g]))] || st.root[I.index],
          ));
          const h = (u.xh ||= []);
          h[si] = Math.max(h[si] || 0, raw(u, V));
        }
      }
  }
  for (const { H, who } of todo) if (who.size > 1) for (const u of H) u.xh[si] = 0;
}
export function load(ctx, live, views, est, k) {
  K = k;
  const t0 = performance.now();
  M.T = null;
  M.v++;
  M.fit = {};
  M.add = {};
  M.cost = {
    '*': [
      [0, 0],
      [1, 0],
    ],
  };
  const W = { '*': 0 };
  try {
    ctx.film.shots.forEach((sh, si) => {
      let top = 1;
      for (const L of live)
        for (const u of L.units)
          if (u.o?.fresh) {
            const f = factor(u.o, sh.id);
            if (f > top) top = f;
          }
      M.fit[sh.id] = 1;
      W[sh.id] = 0;
      M.cost[sh.id] = [
        [0, 0],
        [1, 0],
      ];
      const vs = views.filter((v) => v.shotIndex === si && !v.extra);
      if (top <= 1 || !vs.length) return;
      if (K && LOD.cfg.moreHold !== false) hold(ctx, live, vs, si, sh.id);
      const pick = [0.2, 0.5, 0.8].map((x) => vs[Math.floor(vs.length * x)]);
      const cnt = (m) => {
        let t = 0;
        for (const v of pick) t += est(v, si, 1, m);
        return t / pick.length;
      };
      const b = cnt(0),
        mc = LOD.cfg.moreCap,
        cap = (obj(mc) ? (mc[sh.id] ?? mc['*']) : mc) ?? CAP[sh.id] ?? 1e6;
      let a = cnt(1);
      for (let i = 0; i < 8 && a - b > cap; i++) {
        M.fit[sh.id] *= 0.8;
        a = cnt(1);
      }
      M.add[sh.id] = Math.round(a - b);
      const c = (d) => +(Math.max(0, d) * 0.8e-6 + 0.02).toFixed(2);
      M.cost[sh.id] = [
        [0, 0],
        [0.5, c(cnt(0.5) - b)],
        [1, c(a - b)],
      ];
      W[sh.id] = 1.2;
    });
  } catch (e) {
    warn('film relief estimate failed', e);
  }
  M.ms = Math.round(performance.now() - t0);
  const pin = LOD.cfg.more;
  if (pin != null) M.over = M.q = cl(pin);
  const b = G.__budget;
  if (b?.add) {
    const h = b.add({
      name: 'lod.more',
      kind: 'geometry',
      cost: M.cost,
      weight: W,
      min: 0,
      max: 1,
      onCut: true,
      apply: (v) => set(v),
      stats: () => ({ triangles: Math.round((M.add[M.shot] || 0) * M.now) }),
    });
    set(h?.q ?? M.raw);
  } else {
    const c = G.__cfg || {};
    let v = c.lod?.q ?? c.q ?? (typeof c.budget === 'number' ? c.budget : c.budget?.q);
    if (obj(v)) v = v['lod.more'] ?? v['*'];
    set(v);
  }
}
export function frame(o) {
  o.mq = 0;
  if (o.est) return;
  if (M.q < M.was - 1e-4) M.drop = o.now + 300;
  M.was = M.q;
  if (o.now < M.drop) o.hyst = o.hy = false;
  M.shot = o.shot;
  const fade = o.lens > 1.1 ? Math.max(0, 1 - Math.log(o.lens / 1.1) / Math.log(2.5 / 1.1)) : 1;
  M.now = o.mq = M.q * fade;
}
const scale = (O, f, shot, q) => {
  if (f === 1 || !(q > 0)) return 1;
  const fit = M.fit[shot] ?? 1;
  return Math.pow(f, q * (O.subject ? Math.sqrt(fit) : fit));
};
export function k(u, o) {
  const O = u.o;
  if (!O) return 1;
  if (O.fs !== o.shot || O.fv !== M.v) {
    O.fs = o.shot;
    O.fv = M.v;
    O.ff = factor(O, o.shot);
  }
  return scale(O, O.ff, o.shot, o.mq);
}
export function kv(u, o, V) {
  const f = k(u, o);
  if (f === 1 || !V) return f;
  const h = u.xh?.[o.est ? o.si : o.vsi];
  return h > 0 ? Math.max(1, (h * f) / raw(u, V)) : f;
}
export const api = {
  get q() {
    return M.q;
  },
  set(q) {
    M.over = q == null ? null : cl(q);
    set(M.raw);
  },
  /*                                                                                            */
  k: (film, shot = M.shot, dq) => {
    const O = { fresh: true, film, dq };
    return scale(O, factor(O, shot), shot, M.now);
  },
  stats: () => ({ q: M.q, now: M.now, fit: M.fit, added: M.add, cost: M.cost, table: table(), loadMs: M.ms }),
};
