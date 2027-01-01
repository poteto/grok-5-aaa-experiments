import { clamp, sat, lerp, sstep, TAU, nearZone, isWide } from './util.js';

const safe = (f, d) => {
  try {
    const v = f();
    return v ?? d;
  } catch (e) {
    return d;
  }
};
const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' && typeof v !== 'object' ? +v : d);
const xz = (p) =>
  !p
    ? null
    : Array.isArray(p) || ArrayBuffer.isView(p)
      ? p.length > 2
        ? [p[0], p[2]]
        : [p[0], p[1]]
      : Number.isFinite(p.x) && Number.isFinite(p.z)
        ? [p.x, p.z]
        : null;
const okP = (p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]);

export const UNDER = {
  amount: 1,
  auto: 1,
  near: 2.5,
  reach: 140,
  height: 1,
  maxH: 3.0,
  follow: 0.4,
  gap: 0.7,
  hold: 9,
  lane: 1,
  thickets: 0,
  grass: 1,
  vista: 1,
  wide: 0.6,
  trees: 1,
  max: 600,
  scatter: 0,
  spacing: 1,
  body: 1,
};

export function underControls(L = {}, meta = {}, P = {}, shots = []) {
  const norm = (v) =>
    v == null
      ? null
      : v === false
        ? { amount: 0 }
        : v === true
          ? { amount: 1 }
          : typeof v === 'number'
            ? { amount: v }
            : typeof v === 'function'
              ? { at: v }
              : Array.isArray(v)
                ? { patches: v }
                : typeof v === 'object'
                  ? v
                  : null;
  const C = { ...UNDER, lines: [], patches: [], lanes: [], shots: {}, masks: [], ceils: [] };
  const alias = {
    density: 'amount',
    scale: 'amount',
    far: 'reach',
    dist: 'reach',
    depth: 'reach',
    from: 'near',
    start: 'near',
    h: 'height',
    maxHeight: 'maxH',
    brush: 'follow',
    clear: 'gap',
    drifts: 'thickets',
    back: 'hold',
  };
  const take = (src, dst) => {
    for (const k in src) {
      const v = src[k],
        key = alias[k] && !(k in UNDER) ? alias[k] : k;
      if (key in UNDER) dst[key] = num(v, dst[key]);
    }
  };
  const line = (l, dflt) => {
    if (!l) return null;
    const raw = Array.isArray(l)
      ? l
      : l.pts || l.points || l.path || l.line || (l.from && l.to ? [l.from, l.to] : l.a && l.b ? [l.a, l.b] : null);
    const pts = (raw || []).map(xz).filter(okP);
    if (pts.length < 2) return null;
    return {
      pts,
      w: num(l.w ?? l.width ?? l.r, dflt),
      h: num(l.h ?? l.height, 0),
      k: num(l.density ?? l.amount, 1),
      shot: l.shot,
      kind: l.kind,
    };
  };
  const patch = (q, dflt = 1.2) => {
    const p = xz(q);
    if (!okP(p)) return null;
    return Array.isArray(q)
      ? { x: p[0], z: p[1], r: num(q[2], dflt), h: num(q[3], 0), k: num(q[4], 1) }
      : {
          x: p[0],
          z: p[1],
          r: num(q.r ?? q.radius, dflt),
          h: num(q.h ?? q.height, 0),
          k: num(q.density ?? q.amount, 1),
          shot: q.shot,
          kind: q.kind,
        };
  };
  const add = (src, shot) => {
    if (!src) return;
    const tag = (o) => (o && shot && !o.shot && (o.shot = shot), o);
    for (const l of [].concat(src.lines || src.drift || src.edges || src.paths || [])) {
      const o = tag(line(l, 1.5));
      if (o) C.lines.push(o);
    }
    if (Array.isArray(src.drifts))
      for (const l of src.drifts) {
        const o = tag(line(l, 1.5));
        if (o) C.lines.push(o);
      }
    for (const q of [].concat(src.patches || src.clumps || src.groups || [])) {
      const o = tag(patch(q));
      if (o) C.patches.push(o);
    }
    for (const l of [].concat(src.lanes || src.open || src.clearings || [])) {
      const o = line(l, 2);
      if (o) C.lanes.push(o);
      else {
        const q = patch(l, 3);
        if (q)
          C.lanes.push({
            pts: [
              [q.x, q.z],
              [q.x, q.z],
            ],
            w: q.r * 2,
          });
      }
    }
    const m = src.at || src.mask;
    if (typeof m === 'function') C.masks.push(m);
    if (typeof src.ceiling === 'function') C.ceils.push(src.ceiling);
    else if (Number.isFinite(src.ceiling)) (shot ? C.shots[shot] : C).maxH = src.ceiling;
  };
  const perShot = (id, v) => {
    const o = norm(v);
    if (!o) return;
    const d = (C.shots[id] ||= {});
    take(o, d);
    add(o, id);
  };
  const pl = L.planting || meta?.planting || {};
  for (const v of [
    {
      amount: 0.75,
      body: 0.75,
      height: 0.8,
      maxH: 1.8,
      look: { back: 1.25, backWarm: 1.0, backGlow: 0.6, backFill: 0.85 },
    },
    meta?.undergrowth,
    L.undergrowth,
    L.understory,
    L.brushPlan,
    pl.undergrowth ?? pl.understory ?? pl.cover,
    P.undergrowth,
  ]) {
    const o = norm(v);
    if (!o) continue;
    take(o, C);
    add(o);
    if (o.look && typeof o.look === 'object') C.look = { ...C.look, ...o.look };
    if (o.shots && typeof o.shots === 'object') for (const id in o.shots) perShot(id, o.shots[id]);
  }
  for (const s of [...(Array.isArray(L.shots) ? L.shots : []), ...shots])
    if (s && s.id != null) {
      const v = s.undergrowth ?? s.src?.undergrowth;
      if (v != null && !C.shots[s.id]?.seen) {
        perShot(s.id, v);
        if (C.shots[s.id]) C.shots[s.id].seen = 1;
      }
    }
  for (const h of Array.isArray(L.heroes) ? L.heroes : [])
    if (h && /^(undergrowth|understory)/i.test(h.kind || '') && Number.isFinite(h.x))
      C.patches.push({
        x: h.x,
        z: h.z,
        r: clamp(num(h.r ?? h.radius, (h.size || 1) * 1.2), 0.5, 6),
        h: clamp(num(h.h, h.size || 1), 0.3, 2.5),
        k: 1,
      });
  return C;
}

export function underClaim(env, P, proj, makeView) {
  const C = underControls(env.layout || {}, env.meta || {}, P, env.shotSrc || []);
  if (!(C.amount > 0) || C.scatter >= 1) return null;
  const V = [],
    ids = new Set();
  for (const id in env.moves || {}) {
    const M = env.moves[id].filter((m) => m.fox);
    if (!M.length) continue;
    const c = { ...C, ...(C.shots[id] || {}) };
    if (!(c.amount > 0) || !(c.auto > 0) || c.scatter >= 1) continue;
    for (let i = 0; i < 5; i++) {
      const w = makeView(M[Math.round((i / 4) * (M.length - 1))]),
        q = proj(w, w.fox[0], env.height(w.fox[0], w.fox[2]), w.fox[2]);
      if (q[2] > 1.5 && q[2] < 150 && !isWide(w.fov, q[2] * w.tw)) {
        V.push({ w, d: q[2], keep: c.scatter });
        if (!(c.scatter > 0)) ids.add(id);
      }
    }
  }
  if (!V.length) return null;
  const f = (x, y, z, from = 2) => {
    for (const v of V) {
      const q = proj(v.w, x, y + 0.4, z);
      if (q[2] < v.d + from || Math.abs(q[0]) > 1.3 + 1.5 / (q[2] * v.w.tw)) continue;
      if (v.keep > 0 && Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1 < v.keep) return false;
      return true;
    }
    return false;
  };
  f.ids = ids;
  return f;
}

const segD = (x, z, a, b) => {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    t = sat(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
};
const TALL = ['hazel', 'willow', 'dogwood', 'hazel', 'willow', 'thorn', 'birch', 'willow'];
const MID = ['hazel', 'willow', 'rasp', 'dogwood', 'rasp', 'weed', 'willow', 'hazel'];
const LOW = ['rasp', 'hazel', 'willow', 'cane', 'rasp', 'weed', 'dogwood', 'umbel'];

export function undergrowth(K) {
  const {
    env,
    H,
    R,
    P,
    put,
    lib,
    proj,
    makeView,
    routeD,
    kept,
    ok,
    site,
    foreCap,
    stats,
    N,
    trees = [],
    logs = [],
    clumps = [],
    calm,
    bare = [],
  } = K;
  const C = underControls(env.layout || {}, env.meta || {}, P, env.shotSrc || []);
  if (!(C.amount > 0) || !lib.groups.under) return C;
  const t0 = performance.now();
  const gnd = (w, u, d) => [w.p[0] + (w.f[0] + w.r[0] * u * w.tw) * d, w.p[2] + (w.f[2] + w.r[2] * u * w.tw) * d];
  const moves = env.moves && Object.keys(env.moves).length ? env.moves : {};
  if (!Object.keys(moves).length)
    for (const v of env.views || []) {
      const w = v.watch?.[v.watch.length >> 1];
      if (w) (moves[v.id] ||= []).push({ ...v, t: v.t0, fox: [w[0], w[1], w[2]] });
    }
  const huntIds = new Set((env.hunt || []).map((h) => h.id));
  const shots = [];
  for (const id in moves) {
    const S = moves[id]
      .filter((m) => m.fox)
      .map(makeView)
      .map((w) => {
        const g = H(w.fox[0], w.fox[2]),
          q = proj(w, w.fox[0], g, w.fox[2]);
        return { w, q, g, id };
      })
      .filter((e) => e.q[2] > 1.5 && e.q[2] < 150);
    if (!S.length) continue;
    const m = S[S.length >> 1],
      fw = m.q[2] * m.w.tw;
    const a = S[0].w,
      b = S[S.length - 1].w;
    let travel = 0;
    for (let i = 1; i < S.length; i++)
      travel += Math.hypot(S[i].w.p[0] - S[i - 1].w.p[0], S[i].w.p[2] - S[i - 1].w.p[2]);
    const turn = Math.acos(clamp(a.hx * b.hx + a.hz * b.hz, -1, 1)) / Math.atan(m.w.tw);
    const face = proj(m.w, b.fox[0], m.g, b.fox[2])[0] - proj(m.w, a.fox[0], m.g, a.fox[2])[0];
    S.forEach((e, i) => {
      const p = S[Math.max(0, i - 2)].w,
        q = S[Math.min(S.length - 1, i + 2)].w,
        sp = Math.hypot(q.fox[0] - p.fox[0], q.fox[2] - p.fox[2]) / Math.max(0.25, (q.t ?? 1) - (p.t ?? 0));
      e.wt = lerp(1.15, 0.7, sstep(0.2, 1.0, sp));
    });
    shots.push({
      id,
      S,
      m,
      fw,
      wide: isWide(m.w.fov, fw),
      hunt: huntIds.has(id),
      travel,
      turn,
      face: face < 0 ? -1 : 1,
      c: { ...C, ...(C.shots[id] || {}) },
    });
  }
  shots.sort((p, q) => q.hunt - p.hunt || p.fw - q.fw);
  const checks = shots.flatMap((s) => {
    const n = Math.min(s.S.length, 8 + Math.ceil(s.travel * 2));
    return Array.from({ length: n }, (_, i) => ({
      ...s.S[Math.round((i / Math.max(1, n - 1)) * (s.S.length - 1))],
      s,
    }));
  });
  const arc = env.arc?.length ? env.arc : null,
    leaps = [];
  if (arc)
    for (const s of shots)
      if (s.hunt && !s.wide)
        for (const e of [s.S[0], s.m, s.S[s.S.length - 1]]) {
          let lo = 9,
            hi = -9,
            d = 0;
          for (const p of arc) {
            const q = proj(e.w, p[0], p[1], p[2]);
            lo = Math.min(lo, q[0]);
            hi = Math.max(hi, q[0]);
            d = Math.max(d, q[2]);
          }
          leaps.push({ w: e.w, lo, hi, d, hold: s.c.hold });
        }
  const lanes = [];
  const laneAt = (x, y, z, pad, own) => {
    let m = 0;
    for (const l of lanes) {
      if (l.s !== own && (l.k < 1 || (own && own.wide))) continue;
      const q = proj(l.w, x, y, z),
        b = q[2] - l.d0;
      if (b > 0 && b < l.len && Math.abs(q[0] - l.u) < l.hw + pad / (q[2] * l.w.tw)) m = Math.max(m, l.k);
    }
    return m;
  };
  const limit = (x, y, z, h, own, r = 0.2) => {
    for (const e of checks) {
      const w = e.w,
        q = proj(w, x, y, z);
      if (q[2] < 0.3 || Math.abs(q[0]) > 1.3) continue;
      const b = q[2] - e.q[2],
        c = e.s.c;
      if (b < 0.8) {
        if (q[2] < nearZone(w.fov, e.q[2]) + 0.5) return 0;
        if (!e.s.wide && (e.s === own || b < -0.5 || Math.abs(q[0]) < 1.1)) {
          if (e.s === own && b > -0.5) h = Math.min(h, 0.3);
          else return 0;
        }
        h = Math.min(h, foreCap(x, y, z, h));
        if (h < 0.12) return 0;
        if (e.s.wide) continue;
      }
      const hold = c.hold * (e.s.hunt && !e.s.wide ? 1.1 : e.s.wide ? 0.6 : 1);
      if (b < hold && c.gap > 0) {
        const off = Math.abs(q[0] - e.q[0]) * e.q[2] * w.tw - (r * 0.5 * e.q[2]) / q[2];
        const g = c.gap * (e.s.wide ? 1.3 : 1) * (0.5 + (0.5 * q[2]) / e.q[2]);
        const k = (1 - sstep(g * 0.6, g * 1.25, off)) * (1 - sat(b / hold)) * e.wt * (e.s.wide ? 0.8 : 1);
        if (k > 0.05) h = Math.min(h, lerp(1.8, 0.16, sstep(0.05, 0.6, k)));
      }
    }
    for (const L of leaps) {
      const q = proj(L.w, x, y, z),
        b = q[2] - L.d;
      if (b < -1 || b > L.hold) continue;
      const out = Math.max(0, L.lo - q[0], q[0] - L.hi) * L.d * L.w.tw;
      if (out < 0.5) h = Math.min(h, 0.25 + Math.max(0, b - 1) * 0.12 + out * 1.5);
    }
    if (env.vista && C.vista > 0) {
      const v = env.vista(x, z, y);
      if (v < 50) h = Math.min(h, lerp(h, Math.max(v, 1.0), sat(C.vista)));
    }
    for (const f of C.ceils) {
      const v = safe(() => f(x, z), 99);
      if (Number.isFinite(v)) h = Math.min(h, v);
    }
    if (env.room && h > 0.12) h = Math.min(h, env.room(x, z, y, 0.15, Math.min(h, 0.8), 'low'));
    return h;
  };
  let chan = null;
  const inLane = (x, z) =>
    C.lanes.some((l) => {
      for (let i = 0; i < l.pts.length - 1; i++) if (segD(x, z, l.pts[i], l.pts[i + 1]) < l.w / 2) return true;
      return false;
    });
  const maskAt = (x, z) => {
    let m = 1;
    for (const f of C.masks)
      m *= Math.max(
        0,
        num(
          safe(() => f(x, z), 1),
          1,
        ),
      );
    if (chan) {
      const c = safe(() => env.coverRaw(x, z), null);
      if (c) m *= Math.max(0, num(c[chan], 1));
    }
    return m;
  };
  if (env.coverRaw && shots.length) {
    const e = shots[0].m,
      [x, z] = gnd(e.w, 0, e.q[2] + 8),
      c = safe(() => env.coverRaw(x, z), null);
    if (c) chan = ['undergrowth', 'understory', 'scrub'].find((k) => Number.isFinite(c[k])) || null;
  }
  const free = (x, z) => routeD(x, z) >= Math.max(1.2, P.clear + 0.2) && !kept(x, z, 0.3) && !inLane(x, z) && ok(x, z);
  const grid = new Map(),
    CS = 4,
    key = (i, j) => (i + 4096) * 8192 + j + 4096;
  const mark = (x, z, r) => {
    const k = key(Math.floor(x / CS), Math.floor(z / CS));
    let l = grid.get(k);
    if (!l) grid.set(k, (l = []));
    l.push(x, z, r);
  };
  const crowded = (x, z, r) => {
    const n = Math.ceil(Math.min(r, 12) / CS),
      i0 = Math.floor(x / CS),
      j0 = Math.floor(z / CS);
    for (let j = -n; j <= n; j++)
      for (let i = -n; i <= n; i++) {
        const l = grid.get(key(i0 + i, j0 + j));
        if (l)
          for (let q = 0; q < l.length; q += 3)
            if (Math.hypot(l[q] - x, l[q + 1] - z) < Math.max(r, l[q + 2])) return true;
      }
    return false;
  };
  const tgrid = new Map();
  for (const t of trees) {
    const k = key(Math.floor(t.x / CS), Math.floor(t.z / CS));
    let l = tgrid.get(k);
    if (!l) tgrid.set(k, (l = []));
    l.push(t);
  }
  const treeNear = (x, z, r) => {
    let b = null,
      bd = r;
    const i0 = Math.floor(x / CS),
      j0 = Math.floor(z / CS),
      n = Math.ceil(r / CS);
    for (let j = -n; j <= n; j++)
      for (let i = -n; i <= n; i++)
        for (const t of tgrid.get(key(i0 + i, j0 + j)) || []) {
          const d = Math.hypot(t.x - x, t.z - z);
          if (d < bd) {
            bd = d;
            b = t;
          }
        }
    return b;
  };
  const pick = (g, h, sp) => {
    const L = lib.groups[g];
    let b = L[0],
      bv = 1e9;
    for (const A of L) {
      const v = Math.abs(Math.log(A.top / h)) * 1.5 + (!sp || A.sp === sp ? 0 : 0.7) + R() * 0.25;
      if (v < bv) {
        bv = v;
        b = A;
      }
    }
    return b;
  };
  let got = 0;
  const closeF = [];
  const wideF = shots.filter((s) => s.wide).flatMap((s) => checks.filter((e) => e.s === s));
  const nearFox = (x, z) =>
    wideF.some((e) => {
      const fx = e.w.fox;
      if (Math.hypot(x - fx[0], z - fx[2]) < 4) return true;
      const q = proj(e.w, x, e.g, z),
        b = q[2] - e.q[2];
      return q[2] > 1 && b < 10 && Math.abs(q[0] - e.q[0]) * e.q[2] * e.w.tw < 3.5;
    });
  const inClose = (x, z) => {
    if (!closeF.length) return false;
    const y = H(x, z);
    for (const F of closeF) {
      const q = proj(F.w, x, y, z);
      if (q[2] > F.d0 - 1 && Math.abs(q[0]) < 1.25 + 1.5 / (q[2] * F.w.tw)) return true;
    }
    return false;
  };
  const bands = {},
    mine = [];
  const mppAt = (x, y, z) => {
    let b = 1;
    for (const s of shots)
      for (const e of s.travel > 2 ? [s.S[0], s.m, s.S[s.S.length - 1]] : [s.m]) {
        const q = proj(e.w, x, y, z);
        if (q[2] > 0.5 && Math.abs(q[0]) < 1.3) b = Math.min(b, (q[2] * e.w.th) / 540);
      }
    return b;
  };
  const spAt = (x, z, L = LOW) =>
    L[clamp(Math.floor((N.simplex2(x * 0.15 + 40, z * 0.15) * 0.75 + 0.5) * L.length), 0, L.length - 1)];
  const hidden = (w, x, y, z) => {
    const dx = x - w.p[0],
      dz = z - w.p[2],
      L = Math.hypot(dx, dz),
      el = (y - w.p[1]) / L;
    let m = el;
    for (let d = Math.max(2, L * 0.4); d < L - 0.5; d += Math.max(0.7, d * 0.06))
      m = Math.max(m, (H(w.p[0] + (dx * d) / L, w.p[2] + (dz * d) / L) - w.p[1]) / d);
    return (m - el) * L;
  };
  const plant = (x, z, o) => {
    if (got >= C.max || !free(x, z)) return 0;
    if (o.s?.wide && !o.force && (inClose(x, z) || nearFox(x, z) || (calm && calm(x, z) > 0.3))) return 0;
    if (!o.force && (C.masks.length || chan) && !(maskAt(x, z) > 0.05)) return 0;
    const c = o.c || C,
      y = H(x, z);
    let hid = o.hid || 0;
    if (o.hid == null && o.s && !o.force) {
      hid = hidden(o.s.m.w, x, y, z);
      if (hid > 0.5 || proj(o.s.m.w, x, y + o.h, z)[1] < -1.05) return 0;
    }
    const mpp = o.mpp ?? mppAt(x, y, z);
    let want = Math.min(o.h * (o.raw ? 1 : c.height), c.maxH) + hid;
    const far = !o.grass && (mpp > 0.016 || o.deep) && want > 0.8;
    if (!o.grass && !o.force && !o.marked && want > 0.5) {
      const l = laneAt(x, y, z, 0.2, o.s);
      if (l >= 1) {
        if (o.s?.hunt) return 0;
        want = Math.min(want, 0.6);
      } else if (l > 0.5) want = Math.max(0.5, want * 0.65);
      else if (l > 0) want = Math.min(want, 1.0);
    }
    const gapR = o.gapR ?? (o.grass ? 0.3 : far ? 2.2 : clamp(want * 0.3, 0.25, 0.7));
    if (crowded(x, z, gapR)) return 0;
    const hh = limit(x, y, z, want, o.s, o.grass ? 0.15 : want * 0.3);
    if (hh - hid < Math.max(0.12, (want - hid) * (o.keep ?? 0.45))) return 0;
    const g = o.grass ? 'underGrass' : far && hh > 0.8 ? 'underFar' : 'under';
    if (g === 'under' && routeD(x, z) < P.woodClear && hh > 0.6) return 0;
    const A = pick(g, hh, o.sp);
    const s = clamp(hh / A.top, 0.7, 1.4),
      sy = clamp(hh / (A.top * s), 0.8, 1.25);
    if (A.top * s * sy > hh * 1.25 + 0.05) return 0;
    const v = (o.tone || 1) * R.range(0.9, 1.1);
    if (
      !put(g, x, z, {
        A,
        s,
        sy,
        force: true,
        edge: true,
        rot: o.rot ?? R() * TAU,
        seed: R(),
        tint: [v, v, v],
        sway: far ? 0 : 0.5,
      })
    )
      return 0;
    mark(x, z, g === 'underFar' ? 2.2 : gapR);
    got++;
    mine.push({ x, y, z, h: A.top * s * sy, g });
    if (o.s) {
      const B = (bands[o.s.id] ||= [0, 0, 0, 0, 0]);
      B[o.b < 6 ? 0 : o.b < 12 ? 1 : o.b < 25 ? 2 : o.b < 50 ? 3 : 4]++;
    }
    return A.top * s * sy;
  };
  const thicket = (x, z, o) => {
    const sp = o.sp || R.pick(TALL),
      tone = R.range(0.9, 1.1),
      ca = Math.cos(o.ax),
      sa = Math.sin(o.ax);
    const top = plant(x, z, { ...o, sp, tone, keep: o.keep ?? 0.4 });
    if (!top) return 0;
    if (top < 0.6 && !o.force) return top;
    const mpp = o.mpp ?? mppAt(x, H(x, z), z),
      far = mpp > 0.011 || o.deep;
    for (let n = 1, t = 0; n < (o.n || 3) && t < 10; t++) {
      const e = (R.g() * (far ? 3 : 1.1) + 0.3) * (1 + (o.b || 10) / 60),
        f = R.g() * (far ? 1.6 : 0.4);
      if (
        plant(x + ca * e - sa * f, z + sa * e + ca * f, {
          ...o,
          mpp,
          h: Math.min(o.h, top / (o.raw ? 1 : (o.c || C).height)) * R.range(0.6, 0.9),
          sp: R() < 0.6 ? sp : R.pick(o.h > 1.2 ? TALL : LOW),
          tone,
          keep: 0.4,
        })
      )
        n++;
    }
    if (!far)
      for (let n = 0; n < R.count((o.fringe ?? 3) * (o.c || C).grass); n++) {
        const e = -R.range(0.4, 1.4),
          f = R.g() * 0.5;
        plant(x + ca * e - sa * f, z + sa * e + ca * f, {
          c: o.c,
          s: o.s,
          b: o.b,
          mpp,
          grass: 1,
          raw: 1,
          h: R.range(0.22, 0.38),
          rot: o.ax + R.g() * 0.4,
          tone,
        });
      }
    return top;
  };
  const axis = (w) => Math.atan2(w.hz, w.hx);
  const owner = (x, z, id) =>
    shots.find((q) => q.id === id) ||
    shots.find((s) => {
      const p = proj(s.m.w, x, H(x, z), z);
      return p[2] > s.m.q[2] && Math.abs(p[0]) < 1.2;
    }) ||
    null;
  const authoredAt = [];
  const authored = (x, z, q, s, ax, n) => {
    const y = H(x, z),
      c = s ? s.c : C,
      mpp = Math.min(mppAt(x, y, z), 0.05),
      b = s ? proj(s.m.w, x, y, z)[2] - s.m.q[2] : 10;
    const grass = /grass|sward/i.test(q.kind || ''),
      h = q.h
        ? q.h * R.range(0.8, 1.15)
        : grass
          ? 0.3
          : clamp(lerp(0.6, 1.8, sat(b / 16)) * R.range(0.75, 1.2), 0.3, c.maxH);
    authoredAt.push([x, z, 0.8]);
    const o = {
      c,
      s,
      b,
      mpp,
      h,
      raw: !!q.h,
      sp: q.kind && !grass ? q.kind : spAt(x, z, h > 1.2 ? TALL : LOW),
      force: 1,
      keep: 0.3,
      ax,
      n,
    };
    if (grass) {
      let m = 0;
      for (let i = 0; i < n; i++)
        if (plant(x + Math.cos(ax) * R.g() * 0.6, z + Math.sin(ax) * R.g() * 0.6, { ...o, grass: 1, rot: ax })) m++;
      return m;
    }
    return thicket(x, z, o);
  };
  for (const l of C.lines) {
    for (let i = 0; i < l.pts.length - 1; i++) {
      const [ax, az] = l.pts[i],
        [bx, bz] = l.pts[i + 1],
        L = Math.hypot(bx - ax, bz - az),
        ang = Math.atan2(bz - az, bx - ax);
      for (let d = R() * 0.5; d < L;) {
        const u = d / Math.max(L, 1e-3),
          off = R.g() * l.w * 0.3,
          x = lerp(ax, bx, u) - Math.sin(ang) * off,
          z = lerp(az, bz, u) + Math.cos(ang) * off;
        const mpp = Math.min(mppAt(x, H(x, z), z), 0.05),
          step = clamp(mpp * 400, 1.2, 10) / clamp(l.k * C.amount, 0.3, 3);
        if (R() < 0.85) authored(x, z, l, owner(x, z, l.shot), ang, R.int(1, 3));
        d += step * R.range(0.6, 1.5);
      }
    }
  }
  for (const q of C.patches)
    authored(
      q.x,
      q.z,
      q,
      owner(q.x, q.z, q.shot),
      R() * TAU,
      clamp(Math.round((1 + q.r * 2.5) * q.k * C.amount), 1, 10),
    );
  const frames = [];
  for (const s of shots) {
    const c = s.c,
      own = C.shots[s.id]?.amount;
    const amt = (own != null ? own : C.amount * (s.wide ? C.wide : 1)) * c.auto;
    if (!(amt > 0)) continue;
    let nf = clamp(Math.round(1 + s.turn + s.travel / Math.max(1.5, s.fw)), 1, 4);
    const HV = s.hunt && !s.wide && (env.hunt || []).find((h) => h.id === s.id);
    let held = null;
    if (HV && HV.before && HV.after && s.travel < 3) {
      const near = (t) => s.S.reduce((p, q) => (Math.abs(q.w.t - t) < Math.abs(p.w.t - t) ? q : p));
      const A = near(HV.before.t),
        B = near(HV.after.t),
        tn = Math.acos(clamp(A.w.hx * B.w.hx + A.w.hz * B.w.hz, -1, 1)) / Math.atan(A.w.tw);
      held = tn > 0.3 ? [A, B] : [A];
      nf = held.length;
    }
    const reach = Math.min(c.reach, Math.max(20, 1.6 / (s.m.w.th / 540) / 14 - s.m.q[2]));
    for (let fi = 0; fi < nf; fi++) {
      const e = held ? held[fi] : s.S[nf === 1 ? s.S.length >> 1 : Math.round(((fi + 0.5) / nf) * (s.S.length - 1))],
        w = e.w,
        d0 = e.q[2];
      const NC = 17,
        cols = [];
      let far = 0;
      for (let i = 0; i < NC; i++) {
        const u = lerp(-1.2, 1.2, i / (NC - 1)),
          vis = [];
        let m = -1e9,
          run = 0,
          open = true;
        for (let d = Math.max(2, d0 - 3); d < d0; d += 0.5) {
          const [x, z] = gnd(w, u, d);
          m = Math.max(m, (H(x, z) - w.p[1]) / d);
        }
        for (let b = 0; b <= reach; b += Math.max(0.4, (d0 + b) * 0.03)) {
          const d = d0 + b,
            [x, z] = gnd(w, u, d),
            y = H(x, z),
            el = (y - w.p[1]) / d,
            hid = Math.max(0, (m - el) * d);
          m = Math.max(m, el);
          if (open) {
            if (hid > 0.6) open = false;
            else run = b;
          }
          if (hid > 0.6 + b * 0.012) continue;
          const q = proj(w, x, y + hid + 0.6, z);
          if (q[1] < -1.15 || q[1] > 0.9) continue;
          vis.push({ b, d, hid });
          if (b > far) far = b;
        }
        cols.push({ u, vis, run });
      }
      if (far < c.near + 1.5) continue;
      const runs = cols.map((q) => q.run).sort((p, q) => p - q);
      const D = clamp(Math.max(runs[NC >> 1], Math.min(far, 12) * 0.8, runs[(NC * 0.75) | 0] * 0.8), 7, 20),
        k = D / 18;
      const col = (u) => cols[clamp(Math.round(((u + 1.2) / 2.4) * (NC - 1)), 0, NC - 1)];
      const snap = (u, b, tol = 0.2) => {
        let best = null,
          bd = tol;
        for (const v of col(u).vis) {
          const e2 = Math.abs(Math.log((v.b + 3) / (b + 3)));
          if (e2 < bd) {
            bd = e2;
            best = v;
          }
        }
        return best;
      };
      const seen = [];
      for (const t of trees) {
        const q = proj(w, t.x, H(t.x, t.z), t.z),
          b = q[2] - d0;
        if (b > 1.5 && b < 60 && Math.abs(q[0]) < 1.4) seen.push({ t, u: q[0], b, d: q[2] });
      }
      let lane = null;
      if (c.lane > 0 && fi === 0 && !(bare.length > 3 && !s.wide)) {
        let bu = 0,
          bv = 1e9;
        const fu = clamp(e.q[0], -0.5, 0.5);
        for (let u = -0.6; u <= 0.61; u += 0.05) {
          let cost = Math.abs(u - fu) * 0.6 + Math.abs(u) * 0.3 - col(u).run * 0.02;
          for (const q of seen) {
            if (q.b < 4 || q.b > 26) continue;
            const wd = ((q.t.r || 0.15) + 0.25) / (w.tw * q.d);
            cost += Math.max(0, 1 - Math.abs(q.u - u) / (wd + 0.25)) * (q.b < 16 ? 1.5 : 0.7);
          }
          if (env.opening) {
            const [x, z] = gnd(w, u, d0 + 10 * k);
            if (env.opening(x, z, H(x, z)) < 1.2) cost -= 0.5;
          }
          if (cost < bv) {
            bv = cost;
            bu = u;
          }
        }
        lane = {
          s,
          w,
          d0,
          u: bu,
          hw: (s.wide ? 0.16 : s.hunt ? 0.22 : 0.2) * c.lane,
          len: 16 * Math.max(k, 0.8),
          k: s.hunt && !s.wide ? 1 : s.wide ? 0.3 : 0.6,
        };
        lanes.push(lane);
      }
      frames.push({
        s,
        c,
        e,
        w,
        d0,
        cols,
        far,
        D,
        k,
        snap,
        seen,
        lane,
        amt: amt * (nf > 1 ? 1 / Math.sqrt(nf) : 1),
        amt0: amt,
        first: fi === 0,
      });
    }
  }
  for (const F of frames)
    if (!F.s.wide) {
      F.G = [];
      F.shallow = lerp(0.45, 1, sstep(15, 60, F.far));
      closeF.push(F);
    }
  const ldep = (b) => Math.log(Math.max(b, 0) + 5);
  const enlist = (x, z, r, by) => {
    const y = H(x, z);
    for (const F of closeF) {
      const q = proj(F.w, x, y, z);
      if (q[2] > F.d0 && Math.abs(q[0]) < 1.6)
        F.G.push({ u: q[0], l: ldep(q[2] - F.d0), hw: r / (q[2] * F.w.tw), mine: F === by });
    }
  };
  const roomy = (x, z, r, own, slack = 1) => {
    const y = H(x, z);
    for (const F of closeF) {
      const q = proj(F.w, x, y, z);
      if (q[2] < F.d0 + 1) continue;
      const hw = r / (q[2] * F.w.tw);
      if (Math.abs(q[0]) - hw > 1.0) continue;
      const l = ldep(q[2] - F.d0),
        sp = ((F.c.spacing * slack) / Math.sqrt(clamp(F.amt0, 0.4, 2.5))) * (F.s === own ? 1 : 0.85);
      for (const g of F.G) {
        const dl = Math.abs(g.l - l),
          du = Math.abs(g.u - q[0]) - (g.hw + hw);
        const wk = clamp(1.4 / F.s.fw, 0.6, 1.1) * F.shallow;
        const mid = l > 2.65 && l < 3.6 ? 0.6 : 1;
        if (dl < (l > 3.9 ? 0.25 : 0.17) * sp * mid && du < 0.9 * sp * wk * mid) return false;
        if (dl < 0.36 * sp * mid && du < 0.12 * sp) return false;
      }
    }
    return true;
  };
  for (const a of authoredAt) enlist(a[0], a[1], a[2]);
  const knots = [];
  for (const q of clumps) {
    const kr = bare.length > 3 ? 1.5 : 3.2,
      K2 = knots.find((g) => Math.hypot(g.x - q.x, g.z - q.z) < kr || Math.hypot(g.m[0].x - q.x, g.m[0].z - q.z) < kr);
    if (K2) {
      K2.m.push(q);
      K2.x += (q.x - K2.x) / K2.m.length;
      K2.z += (q.z - K2.z) / K2.m.length;
    } else knots.push({ x: q.x, z: q.z, m: [q] });
  }
  const gRad = (half) => clamp(half * 0.2, 0.45, 2.6);
  const gH = (w, d, b, pk = 1) =>
    clamp(
      Math.min(
        lerp(0.6, 1.7, sstep(6, 18, b)) * R.range(0.85, 1.2) * (0.85 + 0.2 * pk),
        d * w.th * (0.7 + 0.45 * sstep(7, 16, b)),
      ),
      0.4,
      2.4,
    );
  const group = (F, x, z, o) => {
    const { s, c, w, d0 } = F,
      y = H(x, z),
      q = proj(w, x, y, z),
      b = q[2] - d0,
      half = q[2] * w.tw;
    const r = gRad(half) * (o.size || 1);
    const way = o.way || (q[0] > 0 ? -1 : 1),
      ax = axis(w) + way * R.range(0.3, 0.65) * (w.r[0] * -w.hz + w.r[2] * w.hx > 0 ? 1 : -1);
    const ca = Math.cos(ax),
      sa = Math.sin(ax),
      tone = R.range(0.92, 1.08),
      mpp = mppAt(x, y, z);
    const deep = b > 55 && mpp > 0.005;
    const sp = o.sp || (o.h > 1.1 ? R.pick(TALL) : R.pick(MID));
    const base = {
      c,
      s,
      b,
      mpp,
      tone,
      deep,
      marked: o.marked,
      keep: 0.45,
      gapR: deep ? 1.6 : clamp(o.h * 0.25, 0.25, 0.45),
    };
    const top = plant(x, z, { ...base, h: deep ? Math.max(o.h, 1.1) : o.h, sp });
    if (!top) return 0;
    const full = c.body * (b > 9 && b < 40 ? (bare.length > 3 ? 1.8 : 1.5) : 1),
      n = deep ? (r > 1.8 ? 2 : 1) : clamp(Math.round((2.5 + r * 2) * full), 2, 9),
      L = r * (deep ? 1.2 : 2.2);
    const rest = (o.m || []).filter((m) => Math.hypot(m.x - x, m.z - z) > 0.3);
    for (let i = 1, t = 0; i < n && t < n * 4; t++) {
      const f = (i + R()) / n,
        e = deep ? 2.2 + R() : (R() < 0.6 ? 1 : -0.7) * f * L,
        g = R.g() * r * 0.6,
        m = rest[t];
      const h = Math.min(o.h, top / c.height) * lerp(1.0, 0.6, f) * R.range(0.85, 1.15);
      if (
        plant(m ? m.x : x + ca * e - sa * g, m ? m.z : z + sa * e + ca * g, {
          ...base,
          b: b + e,
          h: Math.max(deep ? 0.9 : 0.35, h),
          sp:
            h > 1.1
              ? R() < 0.6
                ? sp
                : R.pick(TALL)
              : R() < 0.4 && MID.includes(sp)
                ? sp
                : R.pick(h > 0.6 ? MID : LOW),
        })
      )
        i++;
    }
    if (c.grass > 0 && b < 16)
      for (let i = 0; i < R.count(1.2 * c.grass); i++) {
        const e = -R.range(0.5, 1.3) * Math.max(1, r),
          g = R.g() * r * 0.4;
        plant(x + ca * e - sa * g, z + sa * e + ca * g, {
          c,
          s,
          b: b + e,
          mpp,
          grass: 1,
          raw: 1,
          h: R.range(0.22, 0.36),
          rot: ax + R.g() * 0.4,
          tone,
        });
      }
    enlist(x, z, r, F);
    return top;
  };
  const anchors = [];
  for (const F of frames) {
    const { s, c, e, w, d0, far, k, snap, seen, lane, amt } = F,
      ax0 = axis(w),
      own = lanes.find((l) => l.s === s);
    const at = (u, b) => gnd(w, u, d0 + b);
    const offLane = (u, m = 0) => {
      if (lane) return Math.abs(u - lane.u) > lane.hw + m;
      if (!own) return true;
      const q = proj(own.w, ...((p) => [p[0], H(p[0], p[1]), p[1]])(at(u, 8)));
      return q[2] < 0 || Math.abs(q[0] - own.u) > own.hw + m;
    };
    const mppOf = (b) => ((d0 + b) * w.th) / 540;
    const suit = (x, z) => {
      const S = site(x, z);
      return lerp(1, 0.4 + 1.2 * sat(Math.max(S.brush, S.edge * 0.6, S.tb * 0.5)), c.follow) * maskAt(x, z);
    };
    const base = (b, v) => ({ c, s, b, hid: v ? v.hid : 0 });
    if (!s.wide) {
      const main = P.side
        ? Math.sign(P.side)
        : own
          ? own.u > 0.05
            ? -1
            : own.u < -0.05
              ? 1
              : R() < 0.5
                ? -1
                : 1
          : R() < 0.5
            ? -1
            : 1;
      const b0 = Math.max(c.near + 1, 4.5 * Math.max(k, 0.7)),
        b1 = Math.max(far, b0 + 3),
        l0 = ldep(b0),
        l1 = ldep(b1);
      const want = c.thickets
        ? c.thickets + Math.round(Math.max(0, l1 - ldep(20)) / 0.35)
        : clamp(
            Math.round(
              (((l1 - l0) / (0.22 * clamp(c.spacing, 0.5, 2))) * clamp(s.fw / 1.5, 1, 1.6)) / Math.sqrt(F.shallow),
            ),
            3,
            16,
          );
      const nG = Math.max(1, R.count(want * Math.sqrt(clamp(F.amt0, 0.2, 2.5))));
      const pat = [
        [0.9, 0.8],
        [0.5, 1.0],
        [-0.8, 0.9],
        [-0.4, 1.05],
        [0.7, 1.15],
        [0.25, 0.9],
        [-0.65, 1.1],
        [0.85, 1.0],
        [-0.15, 1.0],
        [0.45, 1.1],
        [-0.85, 1.0],
        [0.1, 1.0],
        [0.75, 1.0],
        [-0.5, 1.0],
      ];
      const aside = (u, b) => {
        if (!own || b > own.len + 2) return u;
        const lu = proj(w, ...((p) => [p[0], H(p[0], p[1]), p[1]])(gnd(own.w, own.u, own.d0 + b)))[0],
          m = own.hw + 0.15;
        return Math.abs(u - lu) < m ? clamp(lu + (u >= lu ? 1 : -1) * m, -1, 1) : u;
      };
      const sites = [];
      let made = 0,
        markedTo = 0;
      const mineK = knots
        .map((g) => {
          const p = proj(w, g.x, H(g.x, g.z), g.z);
          return { g, u: p[0], d: p[2], b: p[2] - d0 };
        })
        .filter((g) => g.b > c.near && g.b < b1 + 5 && Math.abs(g.u) < 1.15)
        .sort((p, q) => p.b - q.b);
      for (const { g, u, d, b } of mineK) {
        if (g.done) {
          markedTo = Math.max(markedTo, b);
          continue;
        }
        if (R() > maskAt(g.x, g.z) || !roomy(g.x, g.z, gRad(d * w.tw), s, 0.5)) continue;
        const m = g.m.slice().sort((p, q) => q.r - p.r),
          kind = m[0].kind;
        const sh = bare.length > 3 ? 0 : (clamp(u, -0.85, 0.85) - u) * d * w.tw,
          mm = m.map((q) => ({ x: q.x + w.r[0] * sh, z: q.z + w.r[2] * sh }));
        const rk = clamp(0.7 + 0.35 * m[0].r, 0.8, 1.25);
        for (const q of mm)
          if (
            group(F, q.x, q.z, {
              h: gH(w, d, b, rk),
              size: rk,
              way: -Math.sign(u) || 1,
              marked: 1,
              m: mm,
              sp: kind && lib.groups.under.some((A) => A.sp === kind) ? kind : null,
            })
          ) {
            g.done = 1;
            made++;
            markedTo = Math.max(markedTo, b);
            break;
          }
      }
      const planned = knots.filter((g) => g.done).length >= 3;
      if (c.trees > 0)
        for (const t of seen) {
          const r = (t.t.r || 0.15) + R.range(0.5, 0.9),
            sd = R() < 0.5 ? -1 : 1,
            x = t.t.x + w.r[0] * sd * r - w.hx * 0.3,
            z = t.t.z + w.r[2] * sd * r - w.hz * 0.3;
          const p = proj(w, x, H(x, z), z);
          if (Math.abs(p[0]) < 1.0) sites.push({ x, z, u: p[0], b: p[2] - d0, bonus: 0.5 * c.trees });
        }
      if (c.trees > 0)
        for (const t of trees) {
          const p = proj(w, t.x, H(t.x, t.z), t.z),
            b = p[2] - d0;
          if (b >= 60 && b < b1 && Math.abs(p[0]) < 1.0)
            sites.push({ x: t.x + w.r[0] * 1.5, z: t.z + w.r[2] * 1.5, u: p[0], b, bonus: 0.6 * c.trees });
        }
      const stepL = (l1 - l0) / Math.max(1, nG - 1);
      for (let i = 0; i < nG; i++) {
        const f = nG > 1 ? i / (nG - 1) : 0.4,
          lt = lerp(l0, l1, f) + R.g() * 0.04,
          [pu, pk] = pat[i % pat.length],
          ut = aside(main * pu + R.g() * 0.08, Math.exp(lt) - 5);
        const bt = Math.exp(lt) - 5,
          midB = bt > 10 && bt < (bare.length > 3 ? 50 : 32);
        if (
          F.G.filter(
            (g) => (!g.mine || planned) && Math.abs(g.u) < 1.0 && Math.abs(g.l - lt) < Math.max(0.12, stepL * 0.6),
          ).length > (midB ? 1 : 0)
        )
          continue;
        const inPlan = planned && bt < markedTo + 4;
        if (inPlan && !midB && (s === shots[0] || F.G.some((g) => Math.abs(g.u) < 1 && Math.abs(g.l - lt) < 0.5)))
          continue;
        const cand = sites.filter((q) => Math.abs(ldep(q.b) - lt) < 0.2).map((q) => ({ ...q }));
        for (let j = 0; j < 14; j++) {
          const u = clamp(j < 9 ? ut + R.g() * 0.15 : R.range(-0.95, 0.95), -1.0, 1.0),
            v = snap(u, Math.exp(lt + R.g() * 0.07) - 5, 0.15);
          if (!v) continue;
          const [x, z] = at(u, v.b);
          if (inPlan && bare.length > 3 && !(site(x, z).brush > 0.2) && !treeNear(x, z, 3)) continue;
          cand.push({ x, z, u, b: v.b, bonus: 0 });
        }
        for (const q of cand)
          q.sc = Math.abs(q.u - ut) * 1.5 + Math.abs(ldep(q.b) - lt) * 5 - q.bonus - suit(q.x, q.z) * 0.4 + R() * 0.3;
        cand.sort((p, q) => p.sc - q.sc);
        for (let pass = 0, done = false; pass < (F.first && !planned ? 2 : 1) && !done; pass++)
          for (const q of cand) {
            const d = d0 + q.b,
              r = gRad(d * w.tw) * pk;
            if (!roomy(q.x, q.z, r, s, pass ? 0.7 : 1) || R() > maskAt(q.x, q.z)) continue;
            if (group(F, q.x, q.z, { h: gH(w, d, q.b, pk), size: pk, way: -Math.sign(q.u) || 1 })) {
              done = true;
              made++;
              break;
            }
          }
      }
      if (F.first && c.body > 0)
        for (let i = 0, m = 0, n = R.count(10 * F.amt0 * c.body); i < n * 6 && m < n; i++) {
          const b = R.range(11, 40),
            u = (R() < 0.65 ? main : -main) * R.range(1.15, 2.4),
            [x, z] = at(u, b);
          if (!free(x, z) || crowded(x, z, 1.8) || R() > maskAt(x, z)) continue;
          if (!treeNear(x, z, 4) && !(site(x, z).brush > 0.3)) continue;
          const y = H(x, z);
          if (
            closeF.some((G) => {
              const q = proj(G.w, x, y, z);
              return q[2] > 0 && Math.abs(q[0]) < 1.1;
            })
          )
            continue;
          if (
            thicket(x, z, {
              c,
              s,
              b,
              h: R.range(1.2, 2.2),
              ax: ax0 + R.g() * 0.5,
              n: 3,
              fringe: 0,
              marked: 1,
              keep: 0.5,
            })
          )
            m++;
        }
      for (const g of F.G) g.mine = 0;
      stats.underGroups = (stats.underGroups || 0) + made;
    } else {
      const want = c.thickets || 4,
        nT = Math.max(amt > 0.3 ? 2 : 0, R.count(want * Math.min(Math.sqrt(amt), 2) * 1.3));
      const cand = [];
      const du = s.wide ? 0.08 : 0.1;
      for (let u = -1.0; u <= 1.01; u += du)
        for (let b0 = 6.5; b0 <= 18; b0 += 1.2) {
          if (!offLane(u, 0.12)) continue;
          const v = snap(u, Math.max(c.near + 1, b0 * k), 0.12);
          if (!v) continue;
          const [x, z] = at(u, v.b);
          let dn = 6;
          const t = treeNear(x, z, 6);
          if (t) dn = Math.hypot(t.x - x, t.z - z) - (t.r || 0.15);
          if (dn < 0.3) continue;
          if (!t && Math.abs(u) < 0.6 && suit(x, z) < 0.95) continue;
          cand.push({
            u,
            b: v.b,
            v,
            x,
            z,
            sc: Math.min(2.5, Math.abs(dn - 0.8)) * c.trees + R() * 1.2 - suit(x, z) * 1.2 + (b0 > 15 ? 0.3 : 0),
          });
        }
      cand.sort((p, q) => p.sc - q.sc);
      const here = [];
      for (const a of anchors) {
        const q = proj(w, a.x, a.y, a.z);
        if (q[2] > d0 && Math.abs(q[0]) < 0.95 && q[2] - d0 < 24) here.push({ u: q[0], b: q[2] - d0, x: a.x, z: a.z });
      }
      const sepU = 0.4,
        sepB = 3 * k;
      for (const q of cand) {
        if (here.length >= nT) break;
        if (
          here.some(
            (m) =>
              (Math.abs(m.u - q.u) < sepU && Math.abs(m.b - q.b) < 5 * k) ||
              Math.abs(m.b - q.b) < sepB * (s.wide ? 0.4 : 1),
          )
        )
          continue;
        if (anchors.some((a) => Math.hypot(a.x - q.x, a.z - q.z) < 2.5) || R() > maskAt(q.x, q.z)) continue;
        const h = clamp((q.b < 10 * k ? 1.0 : 1.6) * R.range(0.8, 1.2), 0.7, 2.2);
        if (
          !thicket(q.x, q.z, {
            ...base(q.b, q.v),
            h,
            ax: ax0 + R.g() * 0.5,
            n: 3,
            fringe: 2,
            sp: TALL[anchors.length % TALL.length],
          })
        )
          continue;
        here.push(q);
        anchors.push({ x: q.x, y: H(q.x, q.z), z: q.z });
      }
      const sides = here
        .filter((a) => Math.abs(a.u) > 0.45)
        .sort((p, q) => p.b - q.b)
        .slice(0, 2)
        .map((a) => [a.u, a.b]);
      for (const sd of [-1, 1])
        if (!sides.some((q) => Math.sign(q[0]) === sd) && sides.length < 2)
          sides.push([sd * R.range(0.75, 1.0), 8 * Math.max(k, 0.8)]);
      for (const [u1, b1] of sides) {
        const sp = R.pick(LOW),
          b0 = Math.max(c.near, Math.min(b1 - 3, 3.2 * Math.max(k, 0.8))),
          u0 = clamp(u1 + (Math.sign(u1) || 1) * R.range(0.1, 0.45) * (s.wide ? 0.5 : 1), -1.15, 1.15);
        const n = R.count(4 * Math.min(1.3, amt + 0.2));
        for (let i = 0; i < n; i++) {
          const f = (i + R.range(0.2, 0.8)) / n,
            u = lerp(u1, u0, f) + R.g() * 0.08,
            v = snap(u, lerp(b1 - 0.6, b0, f));
          if (!v || !offLane(u)) continue;
          const [x, z] = at(u, v.b);
          if (R() > maskAt(x, z)) continue;
          plant(x, z, { ...base(v.b, v), h: lerp(1.0, 0.38, f) * R.range(0.8, 1.2), sp: R() < 0.7 ? sp : R.pick(LOW) });
        }
      }
    }
    if (F.first && c.grass > 0 && !s.wide) {
      let best = null,
        bs = -1;
      for (let i = 0; i < 60; i++) {
        const sd = i < 40 ? -s.face : s.face,
          u = sd * R.range(0.6, 1.0),
          b = R.range(0.8, 2.6),
          [x, z] = at(u, b),
          y = H(x, z);
        if (!free(x, z) || crowded(x, z, 0.8)) continue;
        const sc = limit(x, y, z, 0.4, s) * R.range(0.8, 1.2) * (i < 40 ? 1.1 : 1);
        if (sc > bs) {
          bs = sc;
          best = { u, b, sd };
        }
      }
      const colony = (u, b, sd, knots) => {
        const [x0, z0] = at(u, b),
          tone = R.range(0.95, 1.1);
        for (const [o, d, n, h] of knots)
          for (let i = 0; i < n; i++) {
            const oo = (o + R.g() * 0.1) * sd,
              dd = d + R.g() * 0.35;
            plant(x0 + w.r[0] * oo + w.hx * dd, z0 + w.r[2] * oo + w.hz * dd, {
              c,
              s,
              b: b + dd,
              grass: 1,
              raw: 1,
              h: h * R.range(0.8, 1.2),
              rot: ax0 + R.g() * 0.3,
              tone,
              keep: 0.4,
            });
          }
      };
      if (best && bs > 0.15) {
        colony(best.u, best.b, best.sd, [
          [0.05, 0.1, 1, 0.3],
          [0.22, 1.1, 1, 0.28],
          [0.12, 2.3, 1, 0.3],
        ]);
        const [x, z] = at(best.u + best.sd * 0.1, best.b + 0.6);
        plant(x, z, { c, s, b: best.b + 0.6, h: 0.42, sp: 'hazel' });
        colony(-best.sd * 0.85, best.b + 1.6, -best.sd, [[0, 1.6, 1, 0.24]]);
      }
    }
    if (c.trees > 0) {
      let n = 0;
      for (const q of seen) {
        if (q.b > 22 || Math.abs(q.u) > 1.15 || n >= (s.wide ? 8 : 2) * amt * c.trees) continue;
        if (R() > (s.wide ? 0.4 : 0.5) * c.trees) continue;
        const r = q.t.r || 0.15;
        for (let i = 0; i < 2; i++) {
          const a = ax0 + Math.PI + R.g() * 1.3,
            d = r + R.range(0.25, 0.7),
            x = q.t.x + Math.cos(a) * d,
            z = q.t.z + Math.sin(a) * d;
          if (R() > maskAt(x, z)) continue;
          const g = i === 0 || R() < 0.4 || !s.wide;
          if (g && c.grass <= 0) continue;
          if (
            plant(
              x,
              z,
              g
                ? { c, s, b: q.b, grass: 1, raw: 1, h: R.range(0.22, 0.36), rot: ax0 + R.g() * 0.5 }
                : { c, s, b: q.b, h: R.range(0.5, 1.0), sp: R() < 0.5 ? 'rasp' : spAt(x, z) },
            )
          )
            n++;
        }
      }
      for (const l of logs) {
        const q = proj(w, l.x, H(l.x, l.z), l.z),
          b = q[2] - d0;
        if (b < 1.5 || b > 30 || Math.abs(q[0]) > 1.3) continue;
        const ca = Math.cos(l.ang || 0),
          sa = Math.sin(l.ang || 0);
        for (let i = 0; i < Math.min(s.wide ? 8 : 4, l.L * 1.2 * c.trees); i++) {
          const t = (R() - 0.5) * l.L,
            o = (R() < 0.5 ? -1 : 1) * ((l.r || 0.15) + R.range(0.2, 0.5)),
            x = l.x + ca * t - sa * o,
            z = l.z + sa * t + ca * o;
          if (N.simplex2(x * 0.8, z * 0.8) < -0.1) continue;
          plant(
            x,
            z,
            R() < (s.wide ? 0.4 : 0.25)
              ? { c, s, b, h: R.range(0.5, 0.7), sp: 'rasp' }
              : { c, s, b, grass: 1, raw: 1, h: R.range(0.2, 0.32), rot: l.ang || 0 },
          );
        }
      }
    }
    if (s.wide) {
      const b0 = Math.max(c.near + 2, 9 * k),
        b1 = Math.max(far, b0 + 4),
        lb0 = Math.log(b0 + 4),
        lb1 = Math.log(b1 + 4),
        bAt = (f) => Math.exp(lerp(lb0, lb1, f)) - 4;
      const sd = lane ? (lane.u > 0 ? -1 : 1) : R() < 0.5 ? -1 : 1;
      const drifts = [
        [sd * 1.0, sd * 0.15],
        [-sd * 1.05, -sd * 0.35],
        [sd * 0.55, -sd * 0.75],
        [-sd * 0.6, sd * 0.5],
      ].slice(0, s.wide ? 4 : 3);
      const steps = clamp(Math.round((lb1 - lb0) / (s.wide ? 0.3 : 0.26)), 3, 12),
        total = R.count(steps * 1.6 * amt);
      const groups = [];
      for (const a of anchors) {
        const q = proj(w, a.x, a.y, a.z);
        if (q[2] > d0 && Math.abs(q[0]) < 1.2) groups.push({ u: q[0], l: Math.log(q[2] - d0 + 4) });
      }
      const gapU = 0.35,
        gapL = 0.3;
      for (let i = 0; i < total; i++) {
        for (let t = 0; t < 8; t++) {
          const f = clamp((i + R.range(0.1, 0.9)) / total + (t > 4 ? R.g() * 0.1 : 0), 0, 1),
            dr = drifts[(i + (t >> 2)) % drifts.length];
          const u = clamp(lerp(dr[0], dr[1], f) + R.g() * (0.12 + t * 0.05), -1.1, 1.1),
            v = snap(u, bAt(f));
          if (!v) continue;
          const l = Math.log(v.b + 4);
          if (
            groups.some(
              (g) =>
                Math.abs(g.l - l) < gapL * (t > 5 ? 0.6 : 1) &&
                Math.abs(g.u - u) < (s.wide ? gapU : Math.abs(g.l - l) < gapL * 0.5 ? 2 : gapU),
            )
          )
            continue;
          const [x, z] = at(u, v.b),
            mpp = mppOf(v.b);
          if (R() > suit(x, z) || crowded(x, z, clamp(mpp * 400, 1.2, 10))) continue;
          if (Math.abs(u) < 0.5 && suit(x, z) < 0.95 && !treeNear(x, z, 6)) continue;
          const deep = v.b > 45 || mpp > 0.011,
            tall = R() < 0.35 + 0.5 * sstep(8, 30, v.b);
          const h = tall ? R.range(1.2, 2.2) : R.range(0.6, 1.1),
            sp = tall ? spAt(x, z, TALL) : R() < 0.6 ? spAt(x, z) : R.pick(LOW);
          const ax = ax0 + (dr[1] - dr[0]) * 0.4;
          if (
            thicket(x, z, {
              ...base(v.b, v),
              h,
              sp,
              ax,
              deep,
              n: deep ? R.int(1, 2) : R.int(2, 3),
              keep: 0.4,
              fringe: v.b < 25 ? 1 : 0,
            })
          ) {
            groups.push({ u, l });
            anchors.push({ x, y: H(x, z), z });
            break;
          }
        }
      }
    }
    if (c.grass > 0)
      for (let i = 0, m = 0, n = R.count((s.wide ? 2 : 1) * amt * c.grass); i < n * 4 && m < n; i++) {
        const u = R.range(-1.1, 1.1),
          v = snap(u, R.range(3, 14));
        if (!v || v.hid > 0.1 || mppOf(v.b) > 0.012) continue;
        const [x, z] = at(u, v.b);
        if (N.fbm2(x / 3.5 + 90, z / 3.5, 2) < 0 || R() > maskAt(x, z)) continue;
        if (plant(x, z, { c, s, b: v.b, grass: 1, raw: 1, h: R.range(0.18, 0.34), rot: ax0 + R.g() * 0.6 })) m++;
      }
  }
  let nc = 0;
  if (C.auto > 0)
    for (const q of clumps) {
      if (nc > 24 || crowded(q.x, q.z, 2.0) || inClose(q.x, q.z)) continue;
      const y = H(q.x, q.z),
        s = shots.find((s) => {
          const p = proj(s.m.w, q.x, y, q.z);
          return p[2] > s.m.q[2] + 1.5 && Math.abs(p[0]) < 1.15;
        });
      if (!s || !s.wide || C.shots[s.id]?.amount === 0 || !(s.c.auto > 0)) continue;
      const b = proj(s.m.w, q.x, y, q.z)[2] - s.m.q[2],
        ax = axis(s.m.w) + R.g() * 0.4;
      if (b < 4 || /grass/i.test(q.kind || '')) {
        if (s.c.grass > 0) plant(q.x, q.z, { c: s.c, s, b, grass: 1, raw: 1, h: 0.3, rot: ax });
        continue;
      }
      const h = clamp(lerp(0.6, 1.7, sat((b - 3) / 14)) * R.range(0.8, 1.2), 0.4, 2.2);
      if (
        thicket(q.x, q.z, {
          c: s.c,
          s,
          b,
          h,
          fringe: 1,
          sp: q.kind && lib.groups.under.some((A) => A.sp === q.kind) ? q.kind : spAt(q.x, q.z, h > 1.2 ? TALL : LOW),
          ax,
          n: clamp(Math.round(1 + q.r * 1.5), 1, 3),
          keep: 0.35,
        })
      )
        nc++;
    }
  stats.under = got;
  stats.underBands = Object.entries(bands)
    .map(([k, v]) => k + ':' + v.join('/'))
    .join(' ');
  stats.underMs = Math.round(performance.now() - t0);
  return C;
}
