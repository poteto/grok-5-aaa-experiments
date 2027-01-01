import * as XM from './lod_core_more.js';
import * as S from './lod_shared.js';
import * as E from './lod_core_q.js';
import * as PL from './lod_core_pool.js';
const { Q } = E,
  { LOD, warn } = S;
let K = null,
  live = [],
  ctx = null,
  views = [],
  last = { si: -1, t: -1 },
  film = new Map();
export const bind = (k) => {
  K = k;
};
export function start(c) {
  ctx = c;
  Q.dev = c.device;
  Q.on = E.isOn();
  Q.cov = { all: 0, had: 0, now: 0, auto: 0 };
  Q.st.cells = 0;
  film.clear();
  akey = '';
  last = { si: -1, t: -1 };
  E.resetSpent();
  PL.reset();
}
export function rules(m, I) {
  return Q.on ? E.rulesFor(m, [I]) : null;
}
export function applyRules(env, m, r, R) {
  const d0 = env.denseOf || ((i) => m.parts[i]?.dense),
    w0 = env.whole !== undefined ? env.whole : m.dense;
  env.denseOf = (i) => {
    const a = r.parts.get(i);
    return !a ? d0(i) : r.repl.has(i) ? a : E.join(d0(i), a);
  };
  env.whole = r.whole.length
    ? E.join(
        w0,
        r.whole.map((s) =>
          s.parts == null && s.part == null && (w0 || m.parts.some((p, i) => d0(i))) ? { ...s, parts: () => true } : s,
        ),
      )
    : w0;
}
export function cover(W, plans, baseOf) {
  if (!Q.on) return;
  const seen = new Map();
  for (const I of W.instances) {
    if (I.charHost || I.spec?.character) continue;
    for (const m of new Set(I.lods.filter(Boolean)))
      if (m.mesh?.indices) (seen.get(m) || seen.set(m, []).get(m)).push(I);
  }
  for (const [m, list] of seen) {
    if (list.some((I) => I.soft?.length || I.skin)) continue;
    const n = m.mesh.indices.length / 3;
    Q.cov.all += n;
    const p = plans.get(m);
    if (p) {
      let c = 0;
      for (const u of p.units) c += u.baseTris.length;
      Q.cov.had += c;
      Q.cov.now += c;
      p.auto = E.autoFor(m, list) || (LOD.cfg.auto !== false && !m.mesh.instances);
      continue;
    }
    if (!E.autoFor(m, list) || list.length > 4) continue;
    const B = baseOf(m),
      groups = ['root'];
    for (const j of m.joints || []) if (!groups.includes(j.name || 'root')) groups.push(j.name || 'root');
    for (const q of m.parts) if (!groups.includes(q.group || 'root')) groups.push(q.group || 'root');
    plans.set(m, {
      B,
      store: { n: 0, P: new Float32Array(0), U: new Uint32Array(0), blocks: [] },
      units: [],
      recs: [],
      model: m,
      users: list,
      groups,
      sh: [],
      copies: list.length,
      casts: list.some((I) => I.castShadow !== false),
      auto: true,
      bare: true,
      share: false,
    });
  }
}
export function autoUnits(plan, g, kept, baseIdx) {
  if (!Q.on || !plan.auto || kept.length < 3000) return kept;
  try {
    const by = new Map();
    const all = baseIdx(kept);
    for (let i = 0; i < kept.length; i++) {
      const gi = g.attr[all[i * 3] * 8 + 6] >>> 16;
      (by.get(gi) || by.set(gi, []).get(gi)).push(i);
    }
    const out = [];
    for (const [gi, L] of by) {
      const X = new Uint32Array(L.length * 3);
      L.forEach((i, k) => {
        X[k * 3] = all[i * 3];
        X[k * 3 + 1] = all[i * 3 + 1];
        X[k * 3 + 2] = all[i * 3 + 2];
      });
      const C = E.autoCells(g, X);
      const lo = [1e30, 1e30, 1e30],
        hi = [-1e30, -1e30, -1e30];
      for (let c = 0; c < C.n; c++)
        for (let a = 0; a < 3; a++) {
          lo[a] = Math.min(lo[a], C.sph[c * 4 + a] - C.sph[c * 4 + 3]);
          hi[a] = Math.max(hi[a], C.sph[c * 4 + a] + C.sph[c * 4 + 3]);
        }
      const sph = [0, 1, 2]
        .map((a) => (lo[a] + hi[a]) / 2)
        .concat(Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2);
      out.push({
        type: 'chain',
        auto: true,
        g: gi,
        sph,
        sel: sph,
        base: X,
        far: X,
        lv: [X],
        errors: [0],
        first: 0,
        farError: Infinity,
        farMode: 'last',
        max: X.length,
        bias: 1,
        shadow: 'same',
        team: 'owner',
        stored: 0,
        rec: { d: 0, l: 99, mix: [0] },
        A: { n: C.n, sph: C.sph, cut: C.cut },
      });
      Q.cov.now += L.length;
      Q.cov.auto += L.length;
    }
    plan.autoU = out;
    return [];
  } catch (e) {
    warn(`${plan.model.name}: clusters skipped`, e);
    return kept;
  }
}
export const castRoom = (plan) =>
  plan.users.some((I) => I.moving && !I.still)
    ? Math.min(
        6e6,
        plan.units.reduce((a, u) => a + (u.pgMax && u.shadow !== 'base' ? u.pgMax : 0), 0),
      )
    : 0;
export function reserveUnit(u, baseIdx) {
  if (u.plain) {
    u.lv = [u.base];
    u.far = u.base;
    u.plainB = true;
  }
  if (u.cells?.farT) u.cells.far = u.cells.farT.map(baseIdx);
}
let arenaN = 0,
  arenaUsed = 0,
  anyX = false;
export const arena = () => (arenaN = Math.min(PL.refTris(), 6e6) * 3);
export function extraDraws(calls) {
  if (!anyX || Q.sampling) return 0;
  let t = 0;
  for (let i = 0, n = calls.length; i < n; i++) {
    const c = calls[i],
      x = c.b.lodX;
    if (x && x.count && x.f === fno) {
      calls.push({ b: x, first: c.first, n: c.n, side: c.side });
      t += (x.count / 3) * c.n;
    }
  }
  return t;
}
let fno = 0;
export function fillUnit(L, u, abs, D, pos) {
  const a = L.a;
  if (u.A) {
    const A = u.A,
      B = new Uint32Array(u.base.length);
    let o = 0;
    A.cut = A.cut.map((x) => {
      for (let i = 0; i < x.length; i++) B[o + i] = x[i] + a.v0;
      o += x.length;
      return B.subarray(o - x.length, o);
    });
    u.base = B;
    u.far = u.base;
    u.lv = [u.base];
    return;
  }
  if (u.cells) {
    const C = u.cells,
      memo = new Map();
    C.cut = C.cut.map((c, l) => {
      if (!c) return c;
      if (memo.has(c)) return memo.get(c);
      const B = new Uint32Array(u.lv[l].length);
      let o = 0;
      const r = c.map((x) => {
        const y = abs(x, D);
        B.set(y, o);
        o += y.length;
        return B.subarray(o - y.length, o);
      });
      for (let j = l; j < u.lv.length; j++) if (u.lv[j] === u.lv[l] && j > l) u.lv[j] = B;
      u.lv[l] = B;
      memo.set(c, r);
      return r;
    });
    if (C.far) C.far = C.far.map((x) => abs(x, a.v0));
    C.farT = null;
  }
  const map = (v) => (L.map ? L.map[v] + L.v0 : v + D);
  if (u.R) {
    const R = u.R;
    if (R.fromBase) R.abs = Uint32Array.from(R.fromBase, (v) => v + a.v0);
    else if (R.off != null) R.abs = Uint32Array.from(R.src, (v) => map(v + R.off));
    R.src = R.fromBase = null;
  }
  if (u.pg && u.tie) (u.tie.mem ||= []).push(u);
  if (u.pg)
    for (const p of u.pg)
      if (p) {
        const g = a.g,
          ext = (L.ext ||= (() => {
            const e = new Uint32Array(g.outParts.length);
            for (let k = 0; k < g.nV; k++) {
              const x = g.attr[k * 8 + 5];
              if (x && !e[g.attr[k * 8 + 4]]) e[g.attr[k * 8 + 4]] = x;
            }
            return e;
          })());
        const gm = L.plan.groups.map((n) => Math.max(0, g.groups.indexOf(n))),
          p0 = a.p0;
        p.fix = (q) => {
          for (let k = 0; k < q.n; k++) {
            const w = k * 8,
              id = q.U[w + 4];
            q.U[w + 5] = ext[id] || 0;
            q.U[w + 4] = id + p0;
            q.U[w + 6] = ((q.U[w + 6] & 0xffff) | ((gm[q.U[w + 6] >>> 16] ?? 0) << 16)) >>> 0;
          }
        };
        if (p.P) p.fix(p);
      }
}
const MS = 0.8e-6;
export function commit(L0, V) {
  live = L0;
  views = V;
  if (!Q.on) return;
  for (const L of live) for (const s of L.slots) if (s.B) s.B.lodSlot = s;
  for (const L of live) for (const u of L.units) if (u.tie?.mem && !u.pg && u.type === 'chain') u.pg = [];
  PL.start(Q.pool0 || 0);
  let bytes = PL.bytes(),
    mx = 0;
  for (const L of live) {
    for (const u of L.units) {
      bytes += u.bytes || 0;
      mx += u.auto ? 0 : u.max / 3;
    }
    bytes += (L.cap + L.scap) * 4 * L.slots.length;
  }
  Q.st.mb = bytes / 1048576;
  Q.st.max = Math.round(mx);
  const cost = {
    '*': [
      [-1, -0.1],
      [0, 0],
      [0.5, 0.3],
      [1, 0.8],
    ],
  };
  try {
    ctx.film.shots.forEach((sh, si) => {
      const vs = views.filter((v) => v.shotIndex === si && !v.extra);
      if (!vs.length) return;
      const pick = [vs[Math.floor(vs.length * 0.3)], vs[Math.floor(vs.length * 0.7)]];
      const cnt = (q) => {
        let t = 0;
        for (const v of pick) t += estimate(v, si, q);
        return t / pick.length;
      };
      const b = cnt(0),
        cap = E.extraCap(sh.id);
      film.set(si, b);
      const c = (q) => {
        const d = Math.min(cap, cnt(q) - b);
        return +(d * MS + (q > 0 ? 0.05 * q : 0)).toFixed(2);
      };
      cost[sh.id] = [
        [-1, c(-1)],
        [0, 0],
        [0.5, c(0.5)],
        [1, c(1)],
      ];
    });
  } catch (e) {
    warn('cost estimate failed', e);
  }
  E.register(cost);
  XM.load(ctx, live, views, estimate, K);
  for (const L of live) {
    L.ext = L.plan.kept2 = L.plan.autoU = null;
  }
  (globalThis.__spent ||= []).push(['lodRigid', release]);
}
export function release() {
  let n = PL.free();
  for (const L of live)
    for (const s of L.slots) {
      if (s.lays) for (const l of s.lays.values()) n += l.m.byteLength;
      s.lays = s.all = null;
    }
  return n;
}
function estimate(v, si, q, mq = 0) {
  const W = ctx.W,
    st = W.evaluate(W.fAt(v.time, si)),
    ppu = 540 / v.tanY / S.shotError(v.shot);
  const view = { eye: v.pos, ppu };
  let t = 0;
  const o = {
    cull: false,
    shadow: false,
    scale: {},
    rec: false,
    blend: false,
    si,
    z: 1,
    floor: false,
    q,
    est: true,
    lens: 1,
    shot: v.shot,
    trim: 1,
    mq,
  };
  const out = { items: [], tris: {}, sig: '' };
  const seen = new Set();
  for (const L of live)
    for (const I of L.plan.users) {
      if (!st.vis[I.index] || (I.lodFor && I.lods[I.lodFor[si]] !== L.plan.model) || seen.has(I)) continue;
      seen.add(I);
      const Vs = [];
      for (const g of K.groupsOf(L)) {
        const gi = Math.max(0, I.groups.indexOf(L.a.groups[g])),
          M = st.grp[I.index]?.[gi] || st.root[I.index];
        Vs[g] = [K.local(view, null, M)];
        Vs[g][0].f = S.localView(v, M).fwd;
      }
      K.chooseAll(L, Vs, { ...o, face: v }, out);
      for (const k in out.tris) t += out.tris[k];
    }
  return t;
}
export const faces = (v, V, s) => {
  const x = s[0] - V.x,
    y = s[1] - V.y,
    z = s[2] - V.z,
    f = x * V.f[0] + y * V.f[1] + z * V.f[2],
    d = Math.hypot(x, y, z);
  return f > -s[3] && Math.sqrt(Math.max(0, d * d - f * f)) - s[3] < Math.max(f, 0) * v.tanY * 2;
};
const near = (a, b, e) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < e;
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  nrm = (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
function inside(c, k) {
  if (!k?.right || !k.up || !k.forward) return false;
  const F = nrm(sub3(c.target, c.position)),
    Rt = nrm(crs(F, c.up || [0, 1, 0])),
    U = crs(Rt, F),
    ty = Math.tan((c.fovY * Math.PI) / 360),
    as = k.aspect || 16 / 9,
    ky = k.tanHalfY;
  for (let i = 0; i < 4; i++) {
    const x = (i & 1 ? 1 : -1) * ky * as,
      y = (i & 2 ? 1 : -1) * ky,
      d = [0, 1, 2].map((j) => k.forward[j] + k.right[j] * x + k.up[j] * y),
      z = dot3(d, F);
    if (z <= 0 || Math.abs(dot3(d, Rt)) > z * ty * as * 1.01 || Math.abs(dot3(d, U)) > z * ty * 1.01) return false;
  }
  return true;
}
export function frame(view, o) {
  if (!Q.on) return o;
  const f = LOD.frame || {},
    lg = globalThis.__lockGeo;
  Q.sampling = !!sampling;
  Q.ssi = view.shotIndex;
  const cut = view.shotIndex !== last.si || !!f.reset || Q.cut || Math.abs(view.t - last.t) > 0.5;
  const b = globalThis.__budget,
    lg0 = globalThis.__loadGuard;
  const warm = !!(b?.warming ?? (lg0?.on && lg0.stage === 'warmup'));
  const capture = !warm && !!(b?.capture ?? Q.capture);
  let lens = 1,
    same = !view.free;
  if (view.free)
    try {
      const c = (ctx.camAt || ctx.film.cameraAt)(view.t);
      lens = Math.max(0.25, Math.tan((c.fovY * Math.PI) / 360) / view.tanY);
      same = near(c.position, view.eye, 0.03) && inside(c, f.camera);
    } catch {}
  Q.lens = lens;
  const exact = !warm && (capture || LOD.cfg.exact === true);
  o.warm = warm;
  const nz = lens > 1.1 ? Math.min(1, Math.log(lens) / Math.log(4)) : 0;
  o.near = nz;
  o.fwd = view.fwd;
  o.tanY = view.tanY;
  o.boost = 1;
  o.dry = nz > 0 && !Q.sampling;
  Object.assign(o, {
    q: Q.sampling ? 0 : Q.q,
    lens,
    shot: view.shot,
    trim: 1,
    exact,
    cut,
    hid: same && !Q.sampling && LOD.cfg.hidden !== false,
    vsi: view.shotIndex,
    hyst: !exact && !cut,
    free: !!view.free,
  });
  fno++;
  if (o.dry) {
    o.hy = o.hyst;
    o.hyst = false;
  }
  if (!Q.sampling) {
    if (warm) o.hyst = o.hy = false;
    o.now = performance.now();
    if (o.q < (last.q ?? 0) - 1e-4) last.drop = o.now + 300;
    if (o.now < (last.drop || 0)) {
      o.hyst = o.hy = false;
    }
    XM.frame(o);
    last.q = o.q;
    PL.begin(exact, cut);
    last.si = view.shotIndex;
    last.t = view.t;
    Q.cut = false;
  }
  return o;
}
let sampling = false;
export const sample = (v) => {
  sampling = v;
};
let castO = null;
export function castFor(L, o, d, view) {
  if (!view || Q.sampling || !castO || LOD.cfg.castFollow === false) return;
  L.xf ??= L.units.some((u) => u.o?.fresh && !u.plain);
  if (!L.xf) return;
  if (d.dynamic) {
    o.dyn = true;
    o.cf = fno;
    o.co = castO;
    return;
  }
  const k =
    (castO.q > 0 ? 1 / E.errAt(castO.q) : 1) *
    (castO.near > 0 ? Math.max(1, castO.lens / Math.min(castO.lim || 1, castO.boost || 1)) : 1);
  const c = Math.pow(2, Math.min(2, Math.floor(Math.log2(Math.max(1, k)) + 0.25)));
  if (c !== 1) {
    o.ck = c;
    o.ckey = c + '|';
  }
}
export function ownCast(E, n, l, k, u) {
  const G = u.tie,
    tol = Math.max(LOD.cfg.castTol || 0.0008, 2.5 / k);
  let c = l;
  while (c + 1 < n && E[c + 1] - E[l] * 0.5 <= tol && (G ? !G.hollow[c + 1] : u.lv[c + 1]?.length)) c++;
  return c;
}
export function castK(u, o) {
  if (!u.o?.fresh) return 1;
  if (!o.co) return o.ck || 1;
  return u.kf === o.cf ? Math.max(1, u.kk) : o.co.q > 0 ? 1 / E.gain(u, o.co.q, o.co) : 1;
}
export function kOf(u, o, V) {
  const k = kOf0(u, o, V) * (o.mq > 0 ? XM.kv(u, o, V) : 1);
  if (u.o && !o.est && !o.dry) {
    u.kk = k;
    u.kf = fno;
  }
  return k;
}
function kOf0(u, o, V) {
  const q = o.q;
  if (o.boost !== 1 && o.boost && u.o?.fresh && !u.o.free) {
    const w = weight(u, o, V);
    return 1 / (E.gain(u, q, o) * o.trim * scaleOf(o, w));
  }
  if (!q && o.trim === 1 && u.o?.e == null) return 1;
  return 1 / (E.gain(u, q, o) * o.trim);
}
const scaleOf = (o, w) => Math.min(o.lim, Math.pow(o.boost, w));
function weight(u, o, V, S4, i = 0) {
  if (u.o?.subject) return 0.4;
  const s = S4 || (u.tie ? u.tie.sel : u.sel),
    f = V.f;
  if (!f) return 1;
  const x = s[i] - V.x,
    y = s[i + 1] - V.y,
    z = s[i + 2] - V.z,
    r = s[i + 3],
    d = Math.max(0.05, x * f[0] + y * f[1] + z * f[2]);
  const off = Math.max(0, Math.sqrt(Math.max(0, x * x + y * y + z * z - d * d)) - r * 0.5) / (d * o.tanY);
  const back = o.focus > 0 ? Math.max(0, (d - r) / o.focus - 1.3) : 0;
  return 0.5 + Math.min(1.5, Math.max(0, off - 0.25) * 1.3 + back);
}
export function focus(draws, o) {
  let best = Infinity;
  for (const d of draws)
    for (const u of d.L.units) {
      if (!u.o?.fresh) continue;
      const V = d.Vs[u.g][0],
        s = u.sel,
        f = V.f;
      if (!f) continue;
      const x = s[0] - V.x,
        y = s[1] - V.y,
        z = s[2] - V.z,
        t = x * f[0] + y * f[1] + z * f[2];
      if (t <= 0) continue;
      if (Math.sqrt(Math.max(0, x * x + y * y + z * z - t * t)) - s[3] * 0.5 < t * o.tanY * 0.5 && t < best) best = t;
    }
  o.focus = isFinite(best) ? best : 0;
}
export function aim(V, m, f) {
  if (!f) return V;
  if (!m) {
    V.f = f;
    return V;
  }
  const s = Math.hypot(m[0], m[1], m[2]) || 1;
  V.f = [
    (m[0] * f[0] + m[1] * f[1] + m[2] * f[2]) / s,
    (m[4] * f[0] + m[5] * f[1] + m[6] * f[2]) / s,
    (m[8] * f[0] + m[9] * f[1] + m[10] * f[2]) / s,
  ];
  return V;
}
export const added = (draws) => {
  let t = 0;
  for (const d of draws) if (d.ok) t += d.out.add || 0;
  return t;
};
export function fitClose(draws, o, it) {
  if (o.fitted) return false;
  const t = added(draws);
  const end = (b, n = t) => {
    o.hyst = o.hy;
    o.boost = Q.boost = b;
    Q.added = Math.round(n);
    o.fitted = true;
    o.dry = false;
    return true;
  };
  if (!it) {
    o.full = Q.full = Math.round(t);
    o.ccap = t < 2e5 ? Infinity : E.closeCap(o.q, t) / Math.max(0.3, o.near);
    if (t <= o.ccap * 1.05) return end(1);
    o.lim = Math.max(1.5, o.lens / E.errAt(o.q));
    o.top = Math.pow(o.lim, 2.5);
    o.boost = o.top;
    return true;
  }
  if (it === 1) {
    if (t > o.full * 0.9) return end(1, o.full);
    o.ccap = Math.max(o.ccap, t + (o.full - t) * (0.3 + 0.7 * Math.max(0, o.q)));
    o.lo = 1;
    o.hi = o.top;
    o.ht = t;
    o.lt = o.full;
  } else if (t <= o.ccap * 1.05) {
    o.hi = o.boost;
    o.ht = t;
    if (t > o.ccap * 0.85) return end(o.hi);
  } else {
    o.lo = o.boost;
    o.lt = t;
  }
  if (it >= 7 || o.hi / o.lo < 1.1)
    return o.lt - o.ccap < (o.ccap - o.ht) * 0.5 && o.lo > 1 ? end(o.lo, o.lt) : end(o.hi, o.ht);
  o.boost = it === 1 ? Math.min(o.top / 1.5, Math.max(1.3, o.lim * 0.6)) : Math.sqrt(o.lo * o.hi);
  return true;
}
export function count(u, o, out, n) {
  if (u.o?.fresh && !u.o.free) {
    const L = u.lv,
      c = L ? (L[L.length - 1]?.length || 0) / 3 : u.h ? u.h.sourceTriangles / 8 : n * 0.3;
    out.add += Math.max(0, n - c);
  }
}
export function inRange(u, o, V) {
  const O = u.o;
  if (!O) return true;
  if (O.shots && !O.shots.includes(o.shot)) return false;
  if (!O.range) return true;
  const s = u.sel,
    d = K.dist(V, s[0], s[1], s[2], s[3]);
  return d <= E.rangeAt(O.range, o.q) * o.lens * (o.mq > 0 ? XM.k(u, o) : 1);
}
function hyst(u, l, E2, n, k, far, o) {
  if (!o.hyst || u.pl == null || u.pl >= l || l > n) {
    u.ht = 0;
    return l;
  }
  const e = l >= n ? far : E2[l];
  if (e * k <= 0.9) {
    u.ht = 0;
    return l;
  }
  if (!u.ht) u.ht = o.now;
  if (o.now - u.ht > 600) {
    u.ht = 0;
    return l;
  }
  return l - 1;
}
export function pick(u, ui, V, k, o, out, put, mix, F, sc, hk, FAR = u.farError) {
  const items = out.items,
    q = o.q;
  if (u.auto) {
    const A = u.A;
    if (o.est) return true;
    if (o.shadow || F === 'base') {
      items.push(-1, 0, u.base);
      mix(-2);
      return true;
    }
    for (let c = 0; c < A.n; c++) {
      const p = c * 4;
      if (o.free && !K.vis(V, A.sph[p], A.sph[p + 1], A.sph[p + 2], A.sph[p + 3] + 0.02)) continue;
      items.push(-1, 0, A.cut[c]);
      out.own.push(ui * 4096 + c);
      mix(c * 8 - 1);
    }
    return true;
  }
  if (u.o && F === null && !o.shadow && !inRange(u, o, V)) {
    if (u.far.length) {
      items.push(-1, 0, u.far);
      out.own?.push(ui * 4096 + 4095);
    }
    mix(-4);
    return true;
  }
  if (u.type !== 'chain') return false;
  const n = u.errors.length,
    E2 = u.errors;
  const tallyU = (X, l) => {
    const t = X.length / 3;
    out.tris[u.team] = (out.tris[u.team] || 0) + t;
    if (o.rec) {
      u.rec.d += t;
      u.rec.mix[l] = (u.rec.mix[l] || 0) + t;
      if (l < u.rec.l) u.rec.l = l;
    }
  };
  const emit = (l, X, id) => {
    if (!X.length) return;
    items.push(l, 0, X);
    out.own?.push(id);
  };
  if (u.R && !o.shadow) {
    const l = u.plain ? 0 : F === 'base' ? n : K.choose(E2, n, k, FAR, F);
    if (l === 0 && F !== 'base') {
      if (o.est || o.dry) {
        const s = u.R.sph,
          r = E.rangeAt(u.R.range, q) * (o.mq > 0 ? XM.k(u, o) : 1),
          d = K.dist(V, s[0], s[1], s[2], s[3]);
        if (d < r) {
          const t = Math.min(1.5e6, (u.R.tri.length / 3) * 12 * (1 - d / r));
          out.tris[u.team] = (out.tris[u.team] || 0) + t;
          out.add += t;
        }
        return true;
      }
      if (!Q.sampling && !o.warm) {
        const tok = PL.ask(
          u.R,
          V,
          q,
          (LOD.cfg.error || 1) * E.gain(u, q, o) * o.trim * u.bias * (o.boost > 1 ? scaleOf(o, weight(u, o, V)) : 1),
          K.vis,
          o.mq > 0 ? XM.k(u, o) : 1,
        );
        if (tok) {
          out.ref.push({ tok, u, at: items.length, oi: out.own.length, ui });
          mix(-7);
          return true;
        }
      }
    }
    if (u.plain) {
      emit(-1, u.base, ui * 4096 + 4095);
      mix(-2);
      return true;
    }
  }
  if (u.plain) {
    emit(-1, u.base, 0);
    mix(-3);
    return true;
  }
  if (u.pg) {
    let l = u.first >= n ? n : Math.max(u.first, K.choose(E2, n, k, FAR, F));
    if (o.est || o.dry) {
      if (l < n) {
        if (hmWant) hmWant(u, l);
        const t = u.pg[l] ? u.pg[l].tris : u.lv[l].length / 3;
        out.tris[u.team] = (out.tris[u.team] || 0) + t;
        count(u, o, out, t);
      }
      return true;
    }
    if (
      o.shadow &&
      l < n &&
      u.pg[l] &&
      o.dyn &&
      u.dlf === o.cf &&
      u.pg[u.dl] &&
      (o.sm || u.shadow) !== 'base' &&
      (o.sm === 'same' || u.shadow === 'same' || u.tie?.same || gapOf(u, l) * k > (LOD.cfg.casterError || 2.5))
    ) {
      const X = PL.get(u.pg[u.dl], false);
      if (X && X.length <= u.pgMax) {
        if (X.length) {
          items.push(u.dl, 0, X);
          mix(u.dl + 100);
          mix(X[0]);
        }
        return true;
      }
    }
    if (o.shadow || Q.sampling || o.warm) {
      while (l < n && u.pg[l]) l++;
    } else if (F === null && !u.tie) {
      l = hyst(u, l, E2, n, k, FAR, o);
      u.pl = l;
    }
    if (u.tie && l < n && u.pg[l]) l = tied(u.tie, l);
    let X = null;
    while (l < n) {
      if (!u.pg[l]) {
        X = u.lv[l];
        break;
      }
      X = PL.get(u.pg[l]);
      if (X) break;
      l++;
    }
    if (l >= n || !X) {
      const Y = F === 'base' ? u.base : u.far;
      emit(-1, Y, ui * 4096 + 4095);
      mix(-2);
      return true;
    }
    if (u.pg[l]) {
      u.dl = l;
      u.dlf = fno;
      if (X.length) {
        out.ext.push(X);
        out.esig = (Math.imul(out.esig, 31) + X[0] + X.length) | 0;
      }
    } else {
      emit(l, X, ui * 4096 + 4095);
      put(l, 0);
    }
    count(u, o, out, X.length / 3);
    tallyU(X, l);
    return true;
  }
  const C = u.cells;
  if (C && !o.shadow && F === null && u.first < n) {
    const l0 = K.choose(E2, n, k, FAR, null);
    const whole = C.lock || (C.legacy && !(q > 0) && o.lens <= 1.05 && !o.free);
    if (whole && o.est) return false;
    const k0 = C.legacy ? k / kOf0(u, o) : 0,
      lb = C.legacy ? K.choose(E2, n, k0, FAR, null) : n;
    const pl = o.hyst ? (C.pl ||= new Int8Array(C.n).fill(-1)) : null;
    const sc0 = o.boost > 1 && u.o?.fresh && !u.o.free && !whole ? sc * scaleOf(o, weight(u, o, V)) : 0;
    for (let c = 0; c < C.n; c++) {
      const p = c * 4,
        x = C.sph[p],
        y = C.sph[p + 1],
        z = C.sph[p + 2],
        r = C.sph[p + 3],
        id = ui * 4096 + c;
      if (o.cull && (o.free || !C.legacy) && !K.vis(V, x, y, z, r + 0.02)) continue;
      let l = l0;
      if (!whole) {
        let kk = V.ppu / K.dist(V, x, y, z, r);
        const h = hk && C.hold ? C.hold[c][o.si] : 0;
        if (h) kk = o.floor ? Math.max(kk, h * (o.z || 1)) : h * (o.z || 1);
        kk *= sc0 ? sc0 / scaleOf(o, weight(u, o, V, C.sph, p)) : sc;
        l = K.choose(E2, n, kk, FAR, null);
        if (C.legacy && q >= 0 && l > lb) l = lb;
        if (pl && pl[c] >= 0 && pl[c] < l && (l >= n ? FAR : E2[l]) * kk > 0.9) {
          const H = (C.ht ||= new Float64Array(C.n));
          if (!H[c]) H[c] = o.now;
          if (o.now - H[c] < 600) l--;
          else H[c] = 0;
        } else if (C.ht) C.ht[c] = 0;
      }
      if (pl) pl[c] = l;
      else if (!o.est && !o.dry && C.pl) C.pl[c] = l;
      if (l < n && l < u.first) l = u.first;
      const X = l >= n ? (C.far ? C.far[c] : null) : C.cut[l][c];
      if (!X || !X.length) continue;
      if (l >= n) {
        emit(-1, X, id);
        mix(c * 16 + 15);
      } else {
        emit(l, X, id);
        mix(c * 16 + l);
        tallyU(X, l);
        if (u.o?.fresh && !u.o.free) out.add += Math.max(0, X.length - C.cut[n - 1][c].length) / 3;
      }
    }
    return true;
  }
  return false;
}
const gapOf = (u, l) => {
  while (l < u.errors.length && u.pg[l]) l++;
  return l < u.errors.length ? u.errors[l] : u.farError;
};
function tied(G, l) {
  if (G.pf === fno && G.pl === l) return G.pr;
  G.pf = fno;
  G.pl = l;
  let r = l;
  for (; r < G.E.length; r++) {
    let ok = true;
    for (const u of G.mem || []) if (u.pg?.[r] && !PL.get(u.pg[r])) ok = false;
    if (ok) break;
  }
  return (G.pr = r);
}
export function chosen(u, l, k, o, F, FAR = u.farError) {
  if (F !== null || o.shadow || o.est || o.dry) return l;
  if (u.o || o.q) {
    l = hyst(u, l, u.errors, u.errors.length, k, FAR, o);
  }
  u.pl = l;
  return l;
}
export function finish(draws, o) {
  if (!Q.on || Q.sampling) return;
  castO = o || null;
  PL.flush();
  arenaUsed = 0;
  const jobs = [];
  let all = '';
  for (const d of draws) {
    const O = d.out;
    if (!d.ok || !(O.ref?.length || O.ext?.length)) continue;
    const X0 = arenaUsed;
    let sig = O.esig;
    const parts = [];
    for (const X of O.ext)
      if (arenaUsed + X.length <= arenaN) {
        parts.push(X);
        arenaUsed += X.length;
      }
    const items = [],
      own = [];
    let i = 0,
      j = 0,
      h = 0;
    for (const r of O.ref) {
      while (i < r.at) {
        items.push(O.items[i], O.items[i + 1], O.items[i + 2]);
        own.push(O.own[j++]);
        i += 3;
      }
      const u = r.u,
        id = r.ui * 4096 + 4095;
      let t = 0;
      for (const c of u.R.C) {
        const s = c.s,
          V = r.tok.V;
        if (!K.vis(V, s[0], s[1], s[2], s[3] + u.R.depth + 0.02 + r.tok.range * 0.02)) continue;
        if (PL.on(c) && arenaUsed + c.idx.length <= arenaN) {
          parts.push(c.idx);
          arenaUsed += c.idx.length;
          sig = (Math.imul(sig, 31) + c.gen) | 0;
          t += c.idx.length / 3;
          O.add += c.idx.length / 3;
        } else {
          const X = (c.B ||= Uint32Array.from(u.R.tri.subarray(c.t0 * 3, (c.t0 + c.n) * 3), (v) => u.R.abs[v]));
          items.push(u.plain ? -1 : 0, 0, X);
          own.push(id);
          h = (Math.imul(h, 31) + c.t0 + 1) | 0;
          if (!u.plain) t += c.n;
        }
      }
      u.rec.d += t;
      u.rec.mix[0] = (u.rec.mix[0] || 0) + t;
      if (t) u.rec.l = 0;
      O.tris[u.team] = (O.tris[u.team] || 0) + t;
    }
    if (O.ref.length) {
      while (i < O.items.length) {
        items.push(O.items[i], O.items[i + 1], O.items[i + 2]);
        own.push(O.own[j++]);
        i += 3;
      }
      O.items = items;
      O.own = own;
      O.sig += '|' + h;
    }
    const x = (d.s.B.lodX ||= { first: 0, count: 0, f: 0 });
    x.first = Q.arena + X0;
    x.count = arenaUsed - X0;
    x.f = fno;
    if (x.count) {
      anyX = true;
      jobs.push(parts);
      all += x.count + ':' + sig + ',';
    }
  }
  if (arenaUsed && all !== akey) {
    akey = all;
    if (!abuf || abuf.length < arenaUsed)
      abuf = new Uint32Array(Math.min(arenaN, Math.max((arenaUsed * 1.5) | 0, 1 << 20)));
    let w = 0;
    for (const P of jobs)
      for (const X of P) {
        abuf.set(X, w);
        w += X.length;
      }
    LOD.device.queue.writeBuffer(LOD.scene.bs[2], Q.arena * 4, abuf, 0, w);
  }
}
let akey = '';
let abuf = null;
export function wrote(s, O) {
  if (!Q.on || !O.own) return;
  s.B.lodSlot = s;
  if (!Q.sampling || s.sorted) return;
  const n = s.B.count - s.k;
  ((s.all ||= [])[Q.ssi] ||= new Set()).add(O.sig);
  if (!n || s.laySig === O.sig) return;
  s.laySig = O.sig;
  const m = [],
    X = [];
  let at = 0;
  for (let i = 0, j = 0; i < O.items.length; i += 3, j++) {
    const c = O.items[i + 2].length,
      id = O.own[j];
    if (m.length && m[m.length - 3] === id) {
      m[m.length - 1] += c;
      X[X.length - 1] = null;
    } else {
      m.push(id, at, c);
      X.push(O.items[i + 2]);
    }
    at += c;
  }
  const lay = { n: s.k + n, m: Int32Array.from(m), X, sig: O.sig };
  const log = globalThis[Symbol.for('of.lockgeo.idx')]?.log;
  if (log) (s.lays ||= new Map()).set(lay.n + ':' + log.sig(s.B.first, lay.n), lay);
}
export function seenFor(s, o) {
  if (!o.hid || !s.seen) return null;
  const lg = globalThis.__lockGeo;
  if (!lg?.on || lg.skip?.cull || !lg.cull?.on) return null;
  const S2 = s.seen[o.vsi];
  if (!S2) return null;
  if (!S2.done) E.settle(S2);
  return S2.ok ? S2 : null;
}
export function prune(S2, O) {
  const I = O.items,
    items = [],
    own = [];
  let cutAny = false;
  for (let i = 0, j = 0; i < I.length; i += 3, j++) {
    const id = O.own[j],
      X = I[i + 2];
    if (S2.hid.get(id) === false) {
      O.hid += X.length / 3;
      cutAny = true;
      continue;
    }
    const Y = E.subOf(S2, id, X);
    if (Y && Y.length < X.length) {
      items.push(I[i], I[i + 1], Y);
      O.hid += (X.length - Y.length) / 3;
      cutAny = true;
    } else items.push(I[i], I[i + 1], X);
    own.push(id);
  }
  if (cutAny) {
    O.items = items;
    O.own = own;
    O.sig += '|h';
  }
}
export function after(d, o) {
  if (Q.sampling) {
    wrote(d.s, d.out);
    return;
  }
  const S2 = seenFor(d.s, o);
  if (!S2) return;
  if (!o.free && S2.sigs.has(d.out.sig) && !d.out.ref.length) return;
  if (!o.free && !o.q && !o.mq && !d.out.ref.length) return;
  prune(S2, d.out);
}
export function prefetch(view) {
  /*hitchfix*/ if (castO?.warm && !Q.sampling && !view.free)
    try {
      hfPre();
    } catch {} /*/hitchfix*/
  if (castO?.warm && !Q.sampling && !view.free)
    try {
      hmPre();
    } catch (e) {
      globalThis.__hitch4 = { error: String(e) };
    }
  if (!Q.on || Q.sampling || !PL.wanted() || view.free || castO?.warm) return;
  const sh = ctx.film.shots[view.shotIndex + 1];
  if (!sh || sh.start - view.t > 1.2) return;
  const si = view.shotIndex + 1;
  if (last.pre === si && !Q.exact) {
    if ((last.preN = (last.preN || 0) + 1) % 10) return;
  }
  if (last.pre === si && Q.exact) return;
  last.pre = si;
  const v = views.find((w) => w.shotIndex === si && !w.extra && w.t === 0) || views.find((w) => w.shotIndex === si);
  if (!v) return;
  const q = E.ahead(sh.start + 0.1),
    W = ctx.W;
  let st = null;
  for (const L of live) {
    if (!L.units.some((u) => u.pg)) continue;
    const I = L.plan.users.find((I) => !I.shots || I.shots.includes(sh.id));
    if (!I) continue;
    st ||= W.evaluate(W.fAt(v.time, si));
    if (!st.vis[I.index]) continue;
    for (const u of L.units)
      if (u.pg) {
        const gi = Math.max(0, I.groups.indexOf(L.a.groups[u.g])),
          V = K.local({ eye: v.pos, ppu: 540 / v.tanY }, null, st.grp[I.index]?.[gi] || st.root[I.index]);
        const s = u.sel,
          k =
            (V.ppu / K.dist(V, s[0], s[1], s[2], s[3]) / ((LOD.cfg.error || 1) * u.bias * E.gain(u, q))) *
            (XM.api.q > 0 ? XM.k(u, { shot: sh.id, mq: XM.api.q }) : 1);
        const l = K.choose(u.errors, u.errors.length, k, u.farError, null);
        if (u.pg[l]) PL.get(u.pg[l]);
      }
  }
}
let hmDone = null,
  hmWant = null;
function hmPre() {
  if (hmDone === live || !Q.on || !PL.wanted()) return;
  hmDone = live;
  const b = globalThis.__budget,
    C = LOD.cfg;
  if (b?.capture || Q.capture || C.exact === true || C.prebuildMid === false) return;
  const t0 = performance.now(),
    cap = +C.prebuildMidMs || 500,
    maxB = (+C.prebuildMidMB || 64) * 1048576,
    W = ctx.W,
    want = new Set();
  const lazy = (p) => !!p && !p.P && !!p.make && !p.dead && !p.busy && !p.none;
  const Ls = [];
  for (const L of live) {
    const ids = [];
    L.units.forEach((u, i) => {
      if (u.pg && u.type === 'chain' && u.pg.some(lazy)) ids.push(i);
    });
    if (ids.length) Ls.push({ L, ids, gs: K.groupsOf(L) });
  }
  const out = { items: [], tris: {}, sig: '' };
  hmWant = (u, l) => {
    if (u.tie) {
      for (const m of u.tie.mem || []) if (lazy(m.pg?.[l])) want.add(m.pg[l]);
    } else if (lazy(u.pg[l])) want.add(u.pg[l]);
  };
  try {
    ctx.film.shots.forEach((sh, si) => {
      if (!Ls.length) return;
      const vs = views.filter((v) => v.shotIndex === si && !v.extra).sort((x, y) => x.time - y.time);
      for (const v of vs) {
        const q = E.ahead(v.time);
        let mq = XM.api.q;
        try {
          const m = b?.at?.(v.time, 'lod.more');
          if (m != null && isFinite(m)) mq = Math.max(0, Math.min(1, +m));
        } catch {}
        const st = W.evaluate(W.fAt(v.time, si)),
          view = { eye: v.pos, ppu: 540 / v.tanY / S.shotError(v.shot) };
        const o = {
          cull: false,
          shadow: false,
          scale: {},
          rec: false,
          blend: false,
          si,
          z: 1,
          floor: false,
          q,
          est: true,
          lens: 1,
          shot: v.shot,
          trim: 1,
          mq,
          face: v,
        };
        for (const { L, ids, gs } of Ls) {
          let units = null;
          for (const I of L.plan.users) {
            if (!st.vis[I.index] || (I.lodFor && I.lods[I.lodFor[si]] !== L.plan.model)) continue;
            if (!units) {
              const hid =
                q && LOD.cfg.hidden !== false && L.slots.length
                  ? L.slots.map((s) => seenFor(s, { hid: true, vsi: si }))
                  : [];
              units = ids
                .filter((i) => !hid.length || !hid.every((h) => h?.hid.get(i * 4096 + 4095) === false))
                .map((i) => L.units[i]);
            }
            if (!units.length) break;
            const Vs = [];
            for (const g of gs) {
              const gi = Math.max(0, I.groups.indexOf(L.a.groups[g])),
                M = st.grp[I.index]?.[gi] || st.root[I.index];
              if (!M) continue;
              Vs[g] = [K.local(view, null, M)];
              Vs[g][0].f = S.localView(v, M).fwd;
            }
            K.chooseAll({ units: units.filter((u) => Vs[u.g]) }, Vs, o, out);
          }
        }
      }
    });
  } finally {
    hmWant = null;
  }
  const scan = performance.now() - t0;
  let n = 0,
    bytes = 0,
    left = 0;
  for (const p of want) {
    if (!lazy(p)) continue;
    if (performance.now() - t0 > cap || bytes > maxB) {
      left++;
      continue;
    }
    PL.hmBuild(p);
    n++;
    bytes += (p.P?.byteLength || 0) + (p.U?.byteLength || 0) + (p.I?.byteLength || 0);
  }
  globalThis.__hitch4 = {
    ms: Math.round(performance.now() - t0),
    scanMs: Math.round(scan),
    built: n,
    left,
    mb: +(bytes / 1048576).toFixed(1),
  };
}
export function tally(draws, o) {
  let t = 0,
    h = 0;
  for (const d of draws)
    if (d.ok) {
      for (const k in d.out.tris) t += d.out.tris[k];
      h += d.out.hid || 0;
    }
  Q.st.tris = Math.round(t);
  Q.st.hidden = Math.round(h);
  Q.st.base = Math.round(film.get(o.vsi) || 0);
  Q.st.extra = Math.round(t - Q.st.base);
}
export const capFor = (o, view) => (view.free ? 8e6 : (film.get(o.vsi) || 0) + E.extraCap(view.shot));
/*hitchfix*/ let hfDone = null;
function hfPre() {
  if (hfDone === live || !Q.on || !PL.wanted()) return;
  hfDone = live;
  const t0 = performance.now();
  for (let si = 1; si < ctx.film.shots.length; si++) {
    const sh = ctx.film.shots[si];
    for (const mq of [0, 1]) {
      const v = views.find((w) => w.shotIndex === si && !w.extra && w.t === 0) || views.find((w) => w.shotIndex === si);
      if (!v) return;
      const q = E.ahead(sh.start + 0.1),
        W = ctx.W;
      let st = null;
      for (const L of live) {
        if (!L.units.some((u) => u.pg)) continue;
        const I = L.plan.users.find((I) => !I.shots || I.shots.includes(sh.id));
        if (!I) continue;
        st ||= W.evaluate(W.fAt(v.time, si));
        if (!st.vis[I.index]) continue;
        for (const u of L.units)
          if (u.pg) {
            const gi = Math.max(0, I.groups.indexOf(L.a.groups[u.g])),
              V = K.local({ eye: v.pos, ppu: 540 / v.tanY }, null, st.grp[I.index]?.[gi] || st.root[I.index]);
            const s = u.sel,
              k =
                (V.ppu / K.dist(V, s[0], s[1], s[2], s[3]) / ((LOD.cfg.error || 1) * u.bias * E.gain(u, q))) *
                (mq > 0 ? XM.k(u, { shot: sh.id, mq }) : 1);
            const l = K.choose(u.errors, u.errors.length, k, u.farError, null);
            if (u.pg[l] && performance.now() - t0 < 600) PL.hfBuild(u.pg[l]);
          }
      }
    }
  }
  globalThis.__hitchfix = { ms: Math.round(performance.now() - t0) };
} /*/hitchfix*/
E.expose(() => ({ pool: PL.stats(), cells: Q.st.cells, boost: Q.boost, added: Q.added, full: Q.full }));
