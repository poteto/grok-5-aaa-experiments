import { STRIDE } from './host.js';
import { coursesOf } from './room.js';

const TAU = Math.PI * 2,
  HZ = 20,
  KHZ = 4,
  KC = 8,
  CHZ = 10,
  CC = 6,
  PAD = 1.5;

const PA = 0,
  PV = 1,
  PY = 2,
  PW = 3,
  PF = 4,
  PL = 5,
  PU = 6,
  PC = 7;

const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = (a, b, v) => {
  const u = cl((v - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const mix = (a, b, u) => a + (b - a) * u;
function rng(s) {
  let a = s >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const median = (a) => {
  if (!a.length) return 0;
  const b = Array.from(a).sort((x, y) => x - y);
  return b[b.length >> 1];
};
const r2 = (v) => Math.round(v * 100) / 100;

const SN = 1024,
  SINE = Float32Array.from({ length: SN + 1 }, (_, i) => Math.sin((i / SN) * TAU));
const fsin = (x) => {
  let u = x * (SN / TAU);
  u -= Math.floor(u / SN) * SN;
  const i = u | 0;
  return SINE[i] + (SINE[i + 1] - SINE[i]) * (u - i);
};

function viewOf(c) {
  const p = Array.from(c.position),
    d = [0, 1, 2].map((k) => c.target[k] - p[k]),
    l = Math.hypot(...d) || 1,
    f = d.map((v) => v / l);
  const hl = Math.hypot(f[0], f[2]) || 1,
    r = [-f[2] / hl, 0, f[0] / hl];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const ty = Math.tan(((c.fovY || 52) * Math.PI) / 360);
  return { p, f, r, u, ty, tx: (ty * 16) / 9 };
}
function proj(v, x, y, z, o) {
  const ex = x - v.p[0],
    ey = y - v.p[1],
    ez = z - v.p[2],
    q = ex * v.f[0] + ey * v.f[1] + ez * v.f[2],
    k = 1 / Math.max(q, 0.05);
  o[0] = ((ex * v.r[0] + ey * v.r[1] + ez * v.r[2]) * k) / v.tx;
  o[1] = ((ex * v.u[0] + ey * v.u[1] + ez * v.u[2]) * k) / v.ty;
  o[2] = q;
  return o;
}

function smooth(a, w, passes = 2) {
  const n = a.length;
  let s = Float32Array.from(a);
  for (let p = 0; p < passes; p++) {
    const o = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let acc = 0,
        c = 0;
      for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) {
        acc += s[j];
        c++;
      }
      o[i] = acc / c;
    }
    s = o;
  }
  return s;
}

function channel(cut, axis, shots, R, topFn) {
  const land = cut.canyon,
    ax = axis[0],
    az = axis[1],
    bx = -az,
    bz = ax;
  if (!land?.topAt) return { off: () => 0, top: () => -20 };
  let lo = 1e9,
    hi = -1e9,
    ca = 0,
    cn = 0;
  for (const s of shots)
    for (let t = s.t0; t <= s.t1; t += 1) {
      const c = cut.camera(Math.min(t, s.t1 - 0.01)),
        v = viewOf(c);
      for (const d of [-4, 10, 25, 40]) {
        const x = v.p[0] + v.f[0] * d,
          z = v.p[2] + v.f[2] * d,
          b = x * bx + z * bz;
        lo = Math.min(lo, b);
        hi = Math.max(hi, b);
      }
      const m = cut.bodies(Math.min(t, s.t1 - 0.01))[0];
      if (m) {
        ca += m.pos[0] * ax + m.pos[2] * az;
        cn++;
      }
    }
  ca /= Math.max(1, cn);
  const step = 2,
    n = Math.ceil((hi - lo) / step) + 1,
    mid = new Float32Array(n),
    floor = new Float32Array(n);
  const W = 14,
    prof = new Float32Array(W * 2 + 1);
  for (let i = 0; i < n; i++) {
    const b = lo + i * step;
    for (let j = -W; j <= W; j++) {
      let acc = 0;
      for (const e of [-1.5, 0, 1.5]) acc += land.topAt((ca + j) * ax + (b + e) * bx, (ca + j) * az + (b + e) * bz);
      prof[j + W] = acc / 3;
    }
    const sm = smooth(prof, 1, 1);
    let f = 1e9;
    for (let j = -9; j <= 9; j++) f = Math.min(f, sm[j + W]);
    let sw = 0,
      sj = 0;
    for (let j = -W; j <= W; j++) {
      const w = Math.max(0, f + 2.5 - sm[j + W]) * (1 - Math.abs(j) / (W * 1.6));
      sw += w;
      sj += w * j;
    }
    mid[i] = ca + (sw > 0 ? sj / sw : 0);
    floor[i] = f;
  }
  const M = smooth(mid, 3, 3),
    F = smooth(floor, 3, 2);
  const at = (A, x, z) => {
    const u = cl((x * bx + z * bz - lo) / step, 0, n - 1.001),
      i = u | 0;
    return A[i] + (A[i + 1] - A[i]) * (u - i);
  };
  const cache = new Map();
  const top = (x, z) => {
    const i = Math.round(x / 2),
      j = Math.round(z / 2),
      k = (i + 500) * 2000 + j + 500;
    let v = cache.get(k);
    if (v === undefined) {
      v = (topFn || land.topAt)(i * 2, j * 2);
      cache.set(k, v);
    }
    return v;
  };
  return {
    off: (x, z) => x * ax + z * az - at(M, x, z),
    floor: (x, z) => at(F, x, z),
    top,
    mid: Array.from(M)
      .filter((_, i) => i % 3 === 0)
      .map((v, i) => [Math.round(lo + i * 6), r2(v)]),
  };
}

function carry(vel, i0, i1, R) {
  const n = vel.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += vel[i];
  mean /= n;
  if (R.tau > 0) mean = 0;
  let pk = 1e-6;
  for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(vel[i] - mean));
  const v = smooth(
    Float32Array.from(vel, (x) => {
      const u = (x - mean) / pk;
      return Math.sign(u) * Math.abs(u) ** R.sharp;
    }),
    3,
    2,
  );
  const d = new Float32Array(n);
  if (R.tau > 0) {
    for (let i = 1; i < n; i++) d[i] = d[i - 1] + (0.5 * (v[i] + v[i - 1]) - d[i - 1] / R.tau) / HZ;
  } else for (let i = 1; i < n; i++) d[i] = d[i - 1] + (0.5 * (v[i] + v[i - 1])) / HZ;
  let sx = 0,
    sy = 0,
    sxx = 0,
    sxy = 0,
    c = 0;
  for (let i = Math.max(0, i0 - 2 * HZ); i < Math.min(n, i1 + HZ); i++) {
    sx += i;
    sy += d[i];
    sxx += i * i;
    sxy += i * d[i];
    c++;
  }
  const slope = (c * sxy - sx * sy) / Math.max(1e-9, c * sxx - sx * sx);
  if (!(R.tau > 0)) for (let i = 0; i < n; i++) d[i] -= slope * R.detrend * (i - i0);
  let lo = 1e9,
    hi = -1e9;
  for (let i = i0; i <= i1; i++) {
    lo = Math.min(lo, d[i]);
    hi = Math.max(hi, d[i]);
  }
  const span = Math.max(1e-6, hi - lo),
    mid = (lo + hi) / 2;
  for (let i = 0; i < n; i++) d[i] = (d[i] - mid) / span;
  const dv = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1),
      b = Math.min(n - 1, i + 1);
    dv[i] = ((d[b] - d[a]) * HZ) / (b - a);
  }
  return { d, dv, peak: pk, raw: span };
}

function bakePath(S, sh, idx, axis, probes, R) {
  const pre = 4,
    post = 1.5,
    t0 = sh.t0 - pre,
    n = Math.round((sh.len + pre + post) * HZ) + 1;
  const i0 = pre * HZ,
    i1 = i0 + Math.round(sh.len * HZ);
  const o = [0, 0, 0],
    src = S.ambient || S.velocity,
    lift = new Float32Array(n),
    ahead0 = R.tau > 0 ? R.ahead || 0 : 0;
  const each = probes.map((p) =>
    Float32Array.from({ length: n }, (_, i) => {
      o[0] = o[1] = o[2] = 0;
      const v = src(p, t0 + i / HZ + ahead0, o, idx) || o,
        a = v[0] * axis[0] + v[2] * axis[1];
      if (Number.isFinite(v[1])) lift[i] += v[1] / probes.length;
      return Number.isFinite(a) ? a : 0;
    }),
  );
  const peakOf = (e) => {
    let pk = 0;
    for (let i = i0; i <= i1; i++) pk = Math.max(pk, Math.abs(e[i]));
    return pk;
  };
  const corr = (a, b) => {
    let d = 0,
      x = 0,
      y = 0;
    for (let i = i0; i <= i1; i++) {
      d += a[i] * b[i];
      x += a[i] * a[i];
      y += b[i] * b[i];
    }
    return d / Math.sqrt(x * y + 1e-12);
  };
  const common = new Float32Array(n);
  let rawPk = 0;
  for (const e of each) {
    const pk = peakOf(e);
    rawPk += pk / each.length;
    for (let i = 0; i < n; i++) common[i] += e[i] / Math.max(pk, 1e-6) / each.length;
  }
  const lead = Math.round(R.rise * HZ),
    ahead = (s) => Float32Array.from(s, (_, i) => s[Math.min(n - 1, i + lead)]);
  const ownLift = peakOf(lift) > 1e-3 && corr(lift, ahead(common)) > 0.5;
  const make = (sig) => {
    const A = carry(sig, i0, i1, R),
      Y = carry(ownLift ? lift : ahead(sig), i0, i1, R);
    const vp = Math.max(1e-6, peakOf(A.dv));
    const face = smooth(
      Float32Array.from(A.dv, (x) => x / vp),
      8,
      2,
    );
    const open = smooth(
      Float32Array.from(A.d, (x) => ss(0.15, 0.5, Math.abs(x))),
      8,
      2,
    );
    let cur = 0;
    for (let i = 0; i < n && !cur; i++) if (Math.abs(A.dv[i]) > 0.3 * vp) cur = Math.sign(A.dv[i]);
    cur = cur || 1;
    const side = Float32Array.from(A.dv, (x) => {
      if (Math.abs(x) > 0.15 * vp) cur = Math.sign(x);
      return cur;
    });
    const U = smooth(side, Math.max(1, Math.round(R.turnTime * HZ * 0.3)), 2);
    const P = new Float32Array(n * PC),
      late = Math.round(0.3 * HZ);
    for (let i = 0; i < n; i++) {
      const q = i * PC;
      P[q + PA] = A.d[i];
      P[q + PV] = A.dv[i];
      P[q + PY] = Y.d[i] * R.loop;
      P[q + PW] = Y.dv[i] * R.loop;
      P[q + PF] = face[Math.max(0, i - late)];
      P[q + PL] = open[i];
      P[q + PU] = U[i];
    }
    return { P, vp };
  };
  const base = make(common),
    cpk = Math.max(1e-6, peakOf(common));
  const zones = each.map((e, z) => {
    const pk = Math.max(1e-6, peakOf(e)),
      w = (R.tau > 0 ? R.stockLocal : R.local) * ss(0.5, 0.9, corr(e, common));
    return { p: probes[z], ...make(Float32Array.from(common, (c, i) => mix(c / cpk, e[i] / pk, w))) };
  });
  let tpk = 0,
    vpk = 0;
  for (let i = i0; i <= i1; i++)
    if (Math.abs(common[i]) > Math.abs(vpk)) {
      vpk = common[i];
      tpk = t0 + i / HZ;
    }
  return { t0, n, zones, base, rawPk, tpk, sign: Math.sign(vpk), ownLift };
}

function knotsOf(track, S0, R) {
  const knots = [],
    of = new Int32Array(track.count).fill(-1);
  for (const g of track.groups) {
    const idx = [];
    for (let i = g.start; i < g.start + g.count; i++) if (S0[i * STRIDE + 3] > 0) idx.push(i);
    if (!idx.length) continue;
    const parts = [];
    const split = (list) => {
      if (list.length <= R.knot * 1.5) {
        parts.push(list);
        return;
      }
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (const i of list)
        for (let c = 0; c < 3; c++) {
          const v = S0[i * STRIDE + c];
          lo[c] = Math.min(lo[c], v);
          hi[c] = Math.max(hi[c], v);
        }
      const e = [hi[0] - lo[0], (hi[1] - lo[1]) * 1.3, hi[2] - lo[2]],
        c = e[0] >= e[1] && e[0] >= e[2] ? 0 : e[1] >= e[2] ? 1 : 2;
      list.sort((a, b) => S0[a * STRIDE + c] - S0[b * STRIDE + c]);
      const h = list.length >> 1;
      split(list.slice(0, h));
      split(list.slice(h));
    };
    split(idx);
    for (const list of parts) {
      const k = knots.length;
      for (const i of list) of[i] = k;
      knots.push({ g, list, k });
    }
  }
  return { knots, of };
}

const holdsOf = (sh) =>
  (sh.grow?.holds || sh.holds || [])
    .map((h) => (Array.isArray(h) || ArrayBuffer.isView(h) ? Array.from(h) : h?.p || h?.pos || h?.at))
    .filter((h) => h && h.length >= 3);

const vec3 = (v) => (v && v.length >= 3 && Number.isFinite(+v[0]) ? [+v[0], +v[1], +v[2]] : null);

const HIDDEN = new WeakMap();
export function watchHidden(owner) {
  if (!owner || typeof owner.hideStand !== 'function' || HIDDEN.has(owner)) return;
  const set = new Set(),
    hide = owner.hideStand;
  HIDDEN.set(owner, set);
  try {
    owner.hideStand = function (name, off = true) {
      if (off) set.add(name);
      else set.delete(name);
      return hide.call(this, name, off);
    };
  } catch {}
}
const among = (L, name) =>
  L && typeof L === 'object'
    ? typeof L.has === 'function'
      ? L.has(name)
      : Array.isArray(L) && L.includes(name)
    : false;
const isHidden = (owner, name, extra) =>
  name !== undefined && (HIDDEN.get(owner)?.has(name) || among(extra, name) || among(owner?.hidden, name));

const centre = (c) => {
  const p = vec3(c.c);
  if (p) return p;
  const b = vec3(c.root) || vec3(c.o) || vec3(c.p);
  return b && [b[0], b[1] + 0.5 * (c.h || 1.5), b[2]];
};
const sitesOf = (shots, i, id) => {
  if (!Array.isArray(shots)) return [];
  const q = (id !== undefined && shots.find((e) => (e?.sh?.id ?? e?.id) === id)) || shots[i];
  return Array.isArray(q?.sites) ? q.sites.filter((c) => c && typeof c === 'object' && centre(c)) : [];
};

export function growers(S) {
  return Object.keys(S).filter((key) => {
    const g = S[key];
    if (key === 'stats' || !g || typeof g !== 'object' || !Array.isArray(g.shots) || g.shots === S.shots) return false;
    return (
      key === 'grove' ||
      ((typeof g.hideStand === 'function' || Array.isArray(g.stands)) && g.shots.some((q) => Array.isArray(q?.sites)))
    );
  });
}

function shownSites(S, i, R) {
  const K = S.K || {},
    O = R.mount || {},
    id = S.SHOTS[i]?.id,
    want = R.growth || 'auto';
  const on = (v) => !(v === false || (v !== undefined && v !== null && +v <= 0));
  const others = growers(S).map((key) => ({ key, g: S[key], sites: sitesOf(S[key].shots, i, id) }));
  const theirs = others.flatMap((o) => o.sites),
    ref = new Set(theirs);
  const names = new Set(
    others
      .flatMap((o) => [
        ...o.sites.map((c) => c.stand),
        ...(Array.isArray(o.g.stands) ? o.g.stands.map((e) => e?.name ?? e) : []),
      ])
      .filter((n) => n !== undefined),
  );
  const mine = new Set((Array.isArray(S.stands) ? S.stands : []).map((e) => e?.name));
  const near = (a, b) => {
    const p = centre(a),
      q = centre(b);
    return Math.hypot(p[0] - q[0], p[2] - q[2]) < 0.05;
  };
  const copied = (c) => ref.has(c) || (names.has(c.stand) && !mine.has(c.stand)) || theirs.some((t) => near(c, t));
  const listed = sitesOf(S.shots, i, id);
  const keep = (owner, extra) => (c) => !c.off && !c.hidden && !isHidden(owner, c.stand, extra);
  const live =
    want === 'own' ? [] : others.filter((o) => (want === 'auto' || want === o.key || want === 'grove') && on(K[o.key]));
  const more = live.map((o) => ({ key: o.key, sites: o.sites.filter(keep(o.g)) }));
  const replaced = others.some((o) => o.g.shots.some((q) => q?.sites?.length));
  let own;
  if (!replaced) own = listed.filter(keep(S, O.hide));
  else
    own =
      want === 'own' || (want === 'auto' && on(K.growth) && S.growth !== false)
        ? listed.filter((c) => !copied(c)).filter(keep(S, O.hide))
        : [];
  const from = [
    own.length ? `surge:${own.length}` : '',
    ...more.filter((o) => o.sites.length).map((o) => `${o.key}:${o.sites.length}`),
  ]
    .filter(Boolean)
    .join(' ');
  const ownOn = want === 'own' || (want === 'auto' && !replaced && on(O.growth) && S.growth !== false);
  return { list: [...own, ...more.flatMap((o) => o.sites)], ownOn, from };
}

export function bake(S, cut, tracks, R) {
  const shots = (S.SHOTS || []).map((sh, idx) => ({
    sh,
    idx,
    t0: sh.t0,
    t1: sh.t1 ?? sh.t0 + sh.len,
    len: sh.len ?? sh.t1 - sh.t0,
  }));
  if (!shots.length) return null;
  const axisOf = (s) => {
    let a = s.sh.axis || S.axis?.(s.t0 + s.len / 2, s.idx) || [1, 0];
    if (a.length === 3) a = [a[0], a[2]];
    const l = Math.hypot(a[0], a[1]) || 1;
    return [a[0] / l, a[1] / l];
  };
  const CH = channel(cut, axisOf(shots[0]), shots, R, typeof S.top === 'function' ? S.top : null);
  const land = cut.canyon || {};
  const sdf0 = land.sdf ? (x, y, z) => land.sdf(x, y, z) : () => 9;
  const sdf = typeof S.top === 'function' ? (x, y, z) => Math.min(sdf0(x, y, z), y - S.top(x, z)) : sdf0;
  const q = [0, 0, 0];
  const room = coursesOf(S, shots, R),
    bridge = S.schoolBridge && typeof S.schoolBridge === 'object' ? S.schoolBridge : null;
  if (R.follow && Number.isFinite(bridge?.lead)) R = { ...R, ahead: bridge.lead };
  for (const s of shots) {
    s.room = room.per[s.idx];
    const own = s.sh.schools;
    const Q = (s.Q = {
      ...R,
      ...(R.shots?.[s.sh.id] || R.shots?.[s.idx] || {}),
      ...(own && typeof own === 'object' ? own : {}),
    });
    const mk = own && typeof own === 'object' ? own.room : R.shots?.[s.sh.id]?.room;
    s.made =
      mk !== undefined
        ? !!mk && mk !== 'off'
        : R.room === 'all' || (R.room === 'auto' && (s.room.length > 0 || !room.live));
    if (!s.made) s.room = [];
    s.axis = axisOf(s);
    s.holds = holdsOf(s.sh);
    s.scale = Number.isFinite(own) ? own : Number.isFinite(own?.gain) ? own.gain : 1;
    s.named = Array.isArray(own?.focus)
      ? own.focus.map(String)
      : Array.isArray(R.pick?.[s.sh.id])
        ? R.pick[s.sh.id]
        : null;
    const shown = shownSites(S, s.idx, R);
    s.from = shown.from;
    s.sites = shown.list.map((c) => {
      const h = c.h || 1.5;
      return { c: centre(c), r: Math.min(c.r || 0.8, 0.45 * h), h, seen: c.seen ?? 1, stand: c.stand ?? '' };
    });
    s.marks = s.sites.length
      ? s.sites.map((c) => ({ c: c.c, w: 0.4 + 0.6 * c.seen, stand: c.stand }))
      : [
          ...s.holds.map((h, i) => ({ c: vec3(h), w: 1, stand: 'h' + i })),
          ...(shown.ownOn && Array.isArray(S.stands) ? S.stands : [])
            .filter((e) => e && vec3(e.c) && !isHidden(S, e.name))
            .map((e) => ({ c: vec3(e.c), w: 1, stand: e.name })),
        ];
    s.nk = Math.ceil(s.len * KHZ) + 1;
    s.nc = Math.ceil((s.len + 2 * PAD) * CHZ) + 1;
    s.views = [];
    s.bodies = [];
    for (let k = 0; k < s.nk; k++) {
      const t = Math.min(s.t1 - 0.02, s.t0 + k / KHZ),
        v = viewOf(cut.camera(t)),
        B = cut.bodies(t).filter(Boolean);
      s.views.push(v);
      s.bodies.push(B.map((b) => ({ p: Array.from(b.pos), r: (b.span || 3.4) / 2 })));
      v.room = [];
      for (const c of s.room) {
        const p = c.at(t);
        if (!p) continue;
        proj(v, p[0], p[1], p[2], q);
        if (q[2] < 1) continue;
        const w = c.ride?.(t),
          pad = w ? 0 : Q.wayPad,
          o = w ? proj(v, w[0], w[1], w[2], [0, 0, 0]) : q;
        v.room.push([
          o[0],
          o[1],
          q[2],
          (c.ext[0] * Q.wayWide + pad) / (q[2] * v.tx),
          (c.ext[1] * Q.wayTall) / (q[2] * v.ty),
        ]);
        if (k % 2 === 1 && Math.abs(q[0]) < 1.1 && Math.abs(q[1]) < 1.1) {
          const px = (c.L * 360) / v.ty / q[2];
          s.ours = (s.ours || 0) + (c.n * px * px * R.oursK) / (1280 * 720);
        }
      }
      const m = s.bodies[k][0];
      if (m) {
        proj(v, m.p[0], m.p[1], m.p[2], q);
        v.m = {
          x: q[0],
          y: q[1],
          z: q[2],
          rx: m.r / (Math.max(q[2], 0.5) * v.tx),
          ry: (0.45 * m.r) / (Math.max(q[2], 0.5) * v.ty),
        };
      }
      v.cols = [];
      for (const c of s.sites) {
        proj(v, c.c[0], c.c[1], c.c[2], q);
        if (q[2] < 1 || Math.abs(q[0]) > 1.2 || Math.abs(q[1]) > 1.2) continue;
        v.cols.push([q[0], q[1], q[2], (c.r * 1.2) / (q[2] * v.tx), (c.h * 0.5) / (q[2] * v.ty)]);
      }
    }
    const v = s.views[s.nk >> 1],
      probes = s.holds.slice(0, 3).map((h) => h.slice(0, 3));
    const hl = Math.hypot(v.f[0], v.f[2]) || 1;
    for (const [d, side] of [
      [10, -6],
      [10, 6],
      [18, -7],
      [18, 7],
      [14, 0],
    ]) {
      if (probes.length >= 5) break;
      const x = v.p[0] + (v.f[0] / hl) * d + v.r[0] * side,
        z = v.p[2] + (v.f[2] / hl) * d + v.r[2] * side;
      probes.push([x, Math.max(v.p[1] + 1.5, CH.top(x, z) + 2), z]);
    }
    s.path = bakePath(S, { ...s.sh, len: s.len }, s.idx, s.axis, probes, Q);
  }
  const bankW = (x, y, z) =>
    ss(R.bank[0], R.bank[1], Math.abs(CH.off(x, z))) * (1 - ss(R.high[0], R.high[1], y - CH.top(x, z)));
  const markAt = (s, x, y, z) => {
    let best = 0,
      stand = null;
    for (const m of s.marks) {
      const w = m.w * (1 - ss(R.stand[0], R.stand[1], Math.hypot(m.c[0] - x, (m.c[1] - y) * 1.2, m.c[2] - z)));
      if (w > best) {
        best = w;
        stand = m.stand;
      }
    }
    return [best, stand];
  };
  const hides = (v, x, y, z) => {
    for (const c of v.cols)
      if (z < c[2] - 0.3) {
        const a = (x - c[0]) / c[3],
          b = (y - c[1]) / c[4];
        if (a * a + b * b < 1) return true;
      }
    return false;
  };
  const built = tracks.map((T, ti) => {
    const n = T.count,
      buf = new Float32Array(n * STRIDE),
      r = rng(977 + ti * 131);
    const free = T.free || sdf;
    T.sample(shots[0].t0 + shots[0].len / 2, buf);
    const { knots, of } = knotsOf(T, buf, R);
    const F = new Float32Array(n * 8),
      L = new Float32Array(n);
    for (let i = 0; i < n; i++) L[i] = buf[i * STRIDE + 3];
    for (const K of knots) {
      K.lag = (r() - 0.5) * R.lag;
      K.gain = 0.92 + 0.16 * r();
      K.face = 0.75 + 0.5 * r();
      let cx = 0,
        cy = 0,
        cz = 0,
        l = 0;
      for (const i of K.list) {
        cx += buf[i * STRIDE];
        cy += buf[i * STRIDE + 1];
        cz += buf[i * STRIDE + 2];
        l += L[i];
      }
      cx /= K.list.length;
      cy /= K.list.length;
      cz /= K.list.length;
      K.L = l / K.list.length;
      const rad = K.list.map((i) =>
        Math.hypot(buf[i * STRIDE] - cx, buf[i * STRIDE + 1] - cy, buf[i * STRIDE + 2] - cz),
      );
      const rmax = Math.max(0.3, ...rad);
      K.list.forEach((i, j) => {
        const o = i * 8;
        F[o] = cl(0.75 * r() + 0.25 * (rad[j] / rmax), 0, 1);
        F[o + 1] = cl(K.lag + (r() - 0.5) * R.lag * 1.2, -R.lag, R.lag);
        F[o + 2] = r() * TAU;
        F[o + 3] = r() * TAU;
        F[o + 4] = 0.6 + 0.6 * r();
        F[o + 5] = 0.6 + 0.8 * r();
        F[o + 6] = r();
        F[o + 7] = r();
      });
    }
    const B = {
      T,
      ti,
      n,
      knots,
      of,
      F,
      L,
      free,
      cover: new Float32Array(n),
      pref: new Float32Array(n),
      front: new Float32Array(n),
      far: new Float32Array(n),
      lead: new Float32Array(n),
    };
    B.per = shots.map((s) => {
      const nk = s.nk,
        KD = new Float32Array(knots.length * nk * KC),
        keep = [],
        HX = new Float32Array(n),
        HZ_ = new Float32Array(n);
      const cov4 = [0, 1, 2, 3].map(() => new Float32Array(n)),
        hits = new Float32Array(n),
        looksAt = new Uint8Array(n);
      const info = knots.map((K) => ({
        K,
        cov: 0,
        covT: new Float32Array(nk),
        seen: 0,
        d: 0,
        sx: 0,
        sy: 0,
        px: 0,
        front: 0,
        at: [0, 0, 0],
        wt: 0,
      }));
      for (let k = 0; k < nk; k++) {
        const t = Math.min(s.t1 - 0.02, s.t0 + k / KHZ);
        T.sample(t, buf);
        const look = k % 2 === 1;
        if (k % 6 === 3) keep.push([k, buf.slice()]);
        if (k % 4 === 1)
          for (let i = 0; i < n; i++) {
            HX[i] += buf[i * STRIDE + 4];
            HZ_[i] += buf[i * STRIDE + 6];
          }
        const v = s.views[k],
          M = s.bodies[k];
        for (const K of knots) {
          let cx = 0,
            cy = 0,
            cz = 0;
          for (const i of K.list) {
            const o = i * STRIDE;
            cx += buf[o];
            cy += buf[o + 1];
            cz += buf[o + 2];
          }
          const m = K.list.length;
          cx /= m;
          cy /= m;
          cz /= m;
          let sh = 1;
          if (M[0]) {
            const d = Math.hypot(cx - M[0].p[0], (cy - M[0].p[1]) * 1.3, cz - M[0].p[2]);
            sh *= mix(R.leadKeep, 1, ss(R.lead[0], R.lead[1], d));
          }
          for (let b = 1; b < M.length; b++) {
            const d = Math.hypot(cx - M[b].p[0], (cy - M[b].p[1]) * 1.3, cz - M[b].p[2]);
            sh *= mix(R.mateKeep, 1, ss(R.mate[0], R.mate[1], d));
          }
          proj(v, cx, cy, cz, q);
          if (v.m && q[2] > 0.5) {
            const e = Math.hypot((q[0] - v.m.x) / (v.m.rx + 0.08), (q[1] - v.m.y) / (v.m.ry + 0.12));
            sh *= mix(1, mix(R.leadKeep, 1, ss(0.8, 1.5, e)), 1 - 0.7 * ss(v.m.z + 1, v.m.z + 6, q[2]));
          }
          const o = (K.k * nk + k) * KC,
            w = bankW(cx, cy, cz);
          KD[o] = sh;
          KD[o + 1] = cx;
          KD[o + 2] = cy;
          KD[o + 3] = cz;
          KD[o + 6] = w;
          KD[o + 7] = Math.hypot(cx - v.p[0], cy - v.p[1], cz - v.p[2]);
          if (!look || q[2] < -3 || q[2] > 60) continue;
          let hd = 1e9;
          for (const h of s.holds) hd = Math.min(hd, Math.hypot(h[0] - cx, h[1] - cy, h[2] - cz));
          let pf = (1 + (R.thinMid - 1) * (1 - w)) * (1 + 1.5 * (1 - ss(R.thinHolds * 0.5, R.thinHolds * 1.5, hd)));
          for (let b = 1; b < M.length; b++) {
            const mq = proj(v, M[b].p[0], M[b].p[1], M[b].p[2], [0, 0, 0]);
            if (
              mq[2] > 1 &&
              q[2] > 1 &&
              q[2] < mq[2] &&
              Math.hypot(
                ((q[0] - mq[0]) * v.tx * mq[2]) / (M[b].r + 1),
                ((q[1] - mq[1]) * v.ty * mq[2]) / (0.5 * M[b].r + 0.8),
              ) < 1
            )
              pf *= 2.5;
          }
          const I = info[K.k];
          let any = 0;
          for (const i of K.list) {
            const a = i * STRIDE;
            proj(v, buf[a], buf[a + 1], buf[a + 2], q);
            if (q[2] < 1 || Math.abs(q[0]) > 1 || Math.abs(q[1]) > 1) continue;
            const px = (L[i] * 360) / v.ty / q[2];
            if (px < 2) continue;
            const cv = px * px,
              hid = v.cols.length && hides(v, q[0], q[1], q[2]) ? 1 : 0;
            const fw = cv * mix(1, R.thinFarKeep, ss(R.thinFar[0], R.thinFar[1], q[2]));
            B.cover[i] += cv;
            B.pref[i] += cv * pf;
            B.front[i] += cv * hid;
            B.far[i] += fw;
            cov4[0][i] += cv;
            cov4[1][i] += cv * pf;
            cov4[2][i] += cv * hid;
            cov4[3][i] += fw;
            looksAt[i]++;
            for (const c of v.room) {
              const ea = (q[0] - c[0]) / c[3],
                eb = (q[1] - c[1]) / c[4],
                e2 = ea * ea + eb * eb;
              if (e2 < 1) {
                hits[i] += (1.25 - 0.5 * e2) * mix(1, s.Q.wayBehind, ss(c[2] + 2, c[2] + 10, q[2]));
                break;
              }
            }
            I.cov += cv;
            I.covT[k] += cv;
            I.d += cv * q[2];
            I.sx += cv * q[0];
            I.sy += cv * q[1];
            I.front += cv * hid;
            I.px += cv * (360 / v.ty / q[2]);
            I.at[0] += cv * buf[a];
            I.at[1] += cv * buf[a + 1];
            I.at[2] += cv * buf[a + 2];
            any++;
          }
          if (any > m * 0.3) I.seen++;
        }
      }
      const gspeed = new Map();
      for (const K of knots) {
        const b = K.k * nk * KC,
          col = (c) => Float32Array.from({ length: nk }, (_, k) => KD[b + k * KC + c]);
        const raw = col(0),
          low = Float32Array.from(raw, (_, k) => {
            let m = 9;
            for (let j = Math.max(0, k - 3); j <= Math.min(nk - 1, k + 3); j++) m = Math.min(m, raw[j]);
            return mix(m, raw[k], 0.5);
          });
        const sh = smooth(low, 5, 2),
          X = smooth(col(1), 3, 2),
          Z = smooth(col(3), 3, 2),
          I = info[K.k];
        let mx = 0,
          my = 0,
          mz = 0,
          hx = 0,
          hz = 0,
          sp = 0,
          ms = 0,
          mw = 0;
        for (let k = 0; k < nk; k++) {
          const a = Math.max(0, k - 2),
            c = Math.min(nk - 1, k + 2),
            f = KHZ / (c - a),
            o = b + k * KC;
          const vx = (X[c] - X[a]) * f,
            vz = (Z[c] - Z[a]) * f;
          KD[o] = sh[k];
          KD[o + 4] = vx;
          KD[o + 5] = vz;
          hx += vx;
          hz += vz;
          sp += Math.hypot(vx, vz);
          mx += KD[o + 1];
          my += KD[o + 2];
          mz += KD[o + 3];
          ms += sh[k];
          mw += KD[o + 6];
        }
        Object.assign(I, {
          m: [mx / nk, my / nk, mz / nk],
          sp: sp / nk,
          hx: hx / nk,
          hz: hz / nk,
          room: ms / nk,
          bank: mw / nk,
        });
        const e = gspeed.get(K.g) || [0, 0];
        e[0] += I.sp * K.list.length;
        e[1] += K.list.length;
        gspeed.set(K.g, e);
      }
      const whole = new Map();
      for (const I of info)
        if (s.made && I.K.g.main && I.K.g.cruise) {
          let W = whole.get(I.K.g);
          if (!W) whole.set(I.K.g, (W = { L: [], c: [0, 0, 0], w: 0 }));
          W.L.push(I);
        }
      for (const W of whole.values()) {
        let n = 0;
        for (const I of W.L) {
          n += I.K.list.length;
          const w = I.cov + 1e-3;
          W.w += w;
          for (let j = 0; j < 3; j++) W.c[j] += w * (I.cov > 0 ? I.at[j] / I.cov : I.m[j]);
        }
        W.c = W.c.map((x) => x / W.w);
        for (let k = 0; k < nk; k++) {
          let sh = 0,
            vx = 0,
            vz = 0;
          for (const I of W.L) {
            const o = (I.K.k * nk + k) * KC,
              m = I.K.list.length / n;
            sh += KD[o] * m;
            vx += KD[o + 4] * m;
            vz += KD[o + 5] * m;
          }
          for (const I of W.L) {
            const o = (I.K.k * nk + k) * KC;
            KD[o] = sh;
            KD[o + 4] = vx;
            KD[o + 5] = vz;
          }
        }
        for (const I of W.L) I.whole = W;
      }
      const vmid = s.views[nk >> 1];
      for (const I of info) {
        const e = gspeed.get(I.K.g);
        I.cruise = I.K.g.cruise ?? e[0] / e[1] > 0.4;
        const c = I.cov > 0 ? I.at.map((x) => x / I.cov) : I.m,
          cw = I.whole ? I.whole.c : c;
        let dx = s.axis[0],
          dz = s.axis[1];
        const lx = cw[0] - vmid.p[0],
          lz = cw[2] - vmid.p[2],
          ll = Math.hypot(lx, lz) || 1;
        let px = -lz / ll,
          pz = lx / ll;
        if (px * dx + pz * dz < 0) {
          px = -px;
          pz = -pz;
        }
        if (px * dx + pz * dz > 0.3) {
          const sq = s.made ? s.Q.stockSquare : R.square;
          dx = mix(dx, px, sq);
          dz = mix(dz, pz, sq);
          const l = Math.hypot(dx, dz);
          dx /= l;
          dz /= l;
        }
        I.dx = dx;
        I.dz = dz;
        I.c = c;
        let zone = 0,
          zd = 1e9;
        s.path.zones.forEach((z, i) => {
          const d = Math.hypot(z.p[0] - cw[0], z.p[2] - cw[2]);
          if (d < zd) {
            zd = d;
            zone = i;
          }
        });
        I.zone = zone;
        I.along = 1;
        if (I.cruise) {
          const P0 = s.path.zones[zone].P,
            tn = Math.tan(R.slip),
            dt = 1 / KHZ;
          let ox = 0,
            oz = 0,
            lo = 1e9,
            hi = -1e9;
          for (let k = 0; k < nk; k++) {
            const o = (I.K.k * nk + k) * KC,
              vx = KD[o + 4],
              vz = KD[o + 5],
              sp = Math.hypot(vx, vz) || 1e-3,
              ux = vx / sp,
              uz = vz / sp;
            const pi = cl(Math.round((s.t0 + k / KHZ - s.path.t0) * HZ), 0, s.path.n - 1) * PC,
              V = P0[pi + PV] * R.travel,
              A = P0[pi + PA] * R.travel;
            if (!k) {
              ox = dx * A;
              oz = dz * A;
            }
            const rx = dx * V + (dx * A - ox) * R.pull,
              rz = dz * V + (dz * A - oz) * R.pull,
              way = Math.max(sp, 0.15);
            const al = cl(rx * ux + rz * uz, -(1 - R.keepWay) * way, R.surge * Math.max(way, 0.4)),
              most = tn * (way + al),
              ac = cl(-rx * uz + rz * ux, -most, most);
            ox += (al * ux - ac * uz) * dt;
            oz += (al * uz + ac * ux) * dt;
            const e = ox * dx + oz * dz;
            lo = Math.min(lo, e);
            hi = Math.max(hi, e);
          }
          I.along = (hi - lo) / R.travel;
        }
        [I.mark, I.stand] = markAt(s, c[0], c[1], c[2]);
      }
      return { KD, info, keep, HX, HZ_, cov4, hits, looksAt, gone: new Uint8Array(n) };
    });
    return B;
  });
  const costOf = (I, m, looks) => {
    if (I.cov <= 0) return 0;
    const ppm = I.px / I.cov,
      d = I.d / I.cov,
      off = 0.25 * m * ppm;
    return (
      ((100 * I.cov * (I.dense || 1)) / looks / (1280 * 720)) *
      R.costK *
      (1 - Math.exp(-off / R.costPx)) *
      Math.exp(-d / 10)
    );
  };
  shots.forEach((s, si) => {
    const G = new Map(),
      looks = Math.floor(s.nk / 2);
    for (const B of built)
      for (const I of B.per[si].info) {
        const g = I.K.g;
        let e = G.get(g);
        if (!e)
          G.set(
            g,
            (e = {
              g,
              B,
              id: String(g.id),
              knots: [],
              cov: 0,
              d: 0,
              sx: 0,
              sy: 0,
              px: 0,
              front: 0,
              mark: 0,
              room: 0,
              along: 0,
              bank: 0,
              push: 0,
              at: [0, 0, 0],
              cruise: I.cruise,
              covT: new Float32Array(s.nk),
              stands: {},
            }),
          );
        e.knots.push(I);
        if (I.cov <= 0) continue;
        const c = I.cov;
        e.cov += c;
        e.d += I.d;
        e.sx += I.sx;
        e.sy += I.sy;
        e.px += I.px;
        e.front += I.front;
        e.mark += c * I.mark;
        e.room += c * I.room;
        e.bank += c * I.bank;
        e.along += c * I.along;
        for (let j = 0; j < 3; j++) e.at[j] += I.at[j];
        for (let k = 0; k < s.nk; k++) e.covT[k] += I.covT[k];
        if (I.stand !== null) e.stands[I.stand] = (e.stands[I.stand] || 0) + c * I.mark;
      }
    let list = [...G.values()].filter((e) => e.cov > 0);
    for (const e of list) {
      for (const k of ['d', 'sx', 'sy', 'px', 'front', 'mark', 'room', 'along', 'bank']) e[k] /= e.cov;
      e.at = e.at.map((x) => x / e.cov);
      e.area = (100 * 0.25 * e.cov) / looks / (1280 * 720);
      let top = 0;
      for (const c of e.covT) top = Math.max(top, c);
      let seen = 0,
        pw = 0,
        pn = 0;
      for (let k = 1; k < s.nk; k += 2) {
        if (e.covT[k] > 0.25 * top) seen++;
        if (Math.abs(s.t0 + k / KHZ - s.path.tpk) < 1.6) {
          pw += e.covT[k] / top;
          pn++;
        }
      }
      e.seen = seen / looks;
      e.push = pn ? pw / pn : 1;
      e.stand = Object.entries(e.stands).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      const near = 1 - 0.9 * ss(R.reach - 2, R.reach + 3, e.d);
      const beside = s.marks.length ? 0.25 + 0.75 * e.mark : 0.3 + 0.7 * e.bank;
      const edge = 1 - 0.5 * ss(0.75, 1, Math.abs(e.sx));
      e.big = !!e.g.main && e.cruise;
      e.claim = e.big && R.mainLead ? Math.min(e.area, R.focusArea * 0.8) : e.area;
      e.fitQ =
        (e.claim > R.focusArea * 1.3 ? 0.3 : 1) *
        near *
        beside *
        edge *
        (0.4 + 0.6 * e.seen) *
        (0.3 + 0.7 * e.push) *
        e.room *
        (e.cruise ? 0.1 + 0.9 * ss(0.55, 0.9, e.along) : R.hoverBias) *
        (1 - 0.6 * ss(0.1, 0.6, e.front)) *
        (e.g.cross ? 0.2 : 1) *
        (e.g.count < 12 ? 0.3 : 1);
      e.merit = Math.sqrt(Math.min(e.area, 2)) * e.fitQ;
    }
    list.sort((a, b) => b.merit - a.merit);
    const Q = s.Q,
      pct = (c) => ((100 * 0.25 * c) / looks / (1280 * 720)) * R.coverK;
    s.hid = [];
    s.way = 0;
    s.wayArea = 0;
    s.ours = (100 * (s.ours || 0)) / looks;
    let spare = 0;
    for (const B of built)
      if (B.T.extra) {
        const P = B.per[si];
        for (let i = 0; i < B.n; i++)
          if (B.T.extra[i]) {
            spare += P.cov4[0][i];
            P.gone[i] = 1;
          }
      }
    s.before = pct([...G.values()].reduce((a, e) => a + e.cov, 0) - spare);
    s.left = s.before;
    s.cut = 0;
    s.back = 0;
    s.backArea = 0;
    if (s.made) {
      const own = s.sh.schools && typeof s.sh.schools === 'object' ? s.sh.schools : {};
      const mains = [...G.values()].filter((e) => e.g.main);
      const largest = () => {
        const top = mains.slice().sort((a, b) => b.cov - a.cov)[0];
        return top && top.cov > 0 ? [top.id] : [];
      };
      let names =
        own.hide ??
        s.room.find((c) => c.replaces !== undefined)?.replaces ??
        (s.room.length && Array.isArray(bridge?.replaces?.[s.idx]) ? bridge.replaces[s.idx] : undefined) ??
        (typeof Q.hide === 'string' || Array.isArray(Q.hide) ? Q.hide : (Q.hide?.[s.sh.id] ?? Q.hide?.[s.idx]));
      if (names === 'all') names = mains.map((e) => e.id);
      else if (names === undefined || names === 'auto') names = largest();
      else if (typeof names === 'string') names = [names];
      else if (!Array.isArray(names)) names = [];
      else if (
        names.length &&
        own.hide === undefined &&
        mains.length &&
        !names.some((id) => mains.some((e) => e.id === id))
      )
        names = largest();
      for (const e of mains)
        if (names.includes(e.id)) {
          const P = e.B.per[si];
          s.hid.push(e.id);
          e.gone = 1;
          P.gone.fill(1, e.g.start, e.g.start + e.g.count);
          s.left -= pct(e.cov);
        }
      const cross = [],
        more = [];
      const crossing = (P, i) => {
        const h = P.hits[i];
        return h < 1.5 ? 0 : Math.max(h / looks / Q.way, Q.wayShare > 0 && h >= 3 ? h / P.looksAt[i] / Q.wayShare : 0);
      };
      if (Q.way > 0)
        for (const e of list) {
          if (e.gone || Q.spare.includes(e.id) || (e.g.source === 'reef' && !Q.wayReef)) continue;
          const P = e.B.per[si];
          for (let i = e.g.start; i < e.g.start + e.g.count; i++) {
            if (P.gone[i]) continue;
            const k = crossing(P, i);
            if (k >= 1) cross.push({ P, i, k: k + 0.01 * e.B.F[i * 8 + 6], c: pct(P.cov4[0][i]) });
          }
        }
      cross.sort((a, b) => b.k - a.k);
      const most = Q.wayMost;
      for (const x of cross) {
        if (s.wayArea + x.c > most) break;
        x.P.gone[x.i] = 1;
        s.way++;
        s.wayArea += x.c;
      }
      s.left -= s.wayArea;
      const want = Q.aim > 0 && s.ours > 0 ? Math.max(0, Q.aim - s.left - s.ours) : Infinity;
      if (spare > 0 && Q.fill > 0) {
        for (const e of list) {
          const X = e.B.T.extra;
          if (!X || e.gone) continue;
          const P = e.B.per[si],
            [cv, , front] = P.cov4;
          for (let i = e.g.start; i < e.g.start + e.g.count; i++) {
            if (!X[i] || cv[i] <= 0) continue;
            if (Q.way > 0 && crossing(P, i) >= 1) continue;
            more.push({
              P,
              i,
              c: pct(cv[i]) * R.fillK,
              k:
                e.B.F[i * 8 + 7] +
                2 * (front[i] / cv[i]) +
                2 * (P.hits[i] / looks) +
                Q.fillFar * (1 - ss(7, 12, e.d)) +
                0.4 * ss(22, 35, e.d),
            });
          }
        }
        more.sort((a, b) => a.k - b.k);
        const cap = Math.min(want, Q.fill * more.reduce((a, x) => a + x.c, 0));
        for (const x of more) {
          if (s.backArea + x.c > cap + 1e-9) break;
          x.P.gone[x.i] = 0;
          s.back++;
          s.backArea += x.c;
        }
        s.left += s.backArea;
      }
      if (Q.aim > 0 && s.ours > 0 && Q.fit > 0 && s.left > 0)
        s.cut = cl((s.left + s.ours - (Q.aim + Q.fitOver)) / s.left, 0, Q.fit);
      list = list.filter((e) => !e.gone);
    }
    const chosen = [];
    if (s.named)
      for (const id of s.named) {
        const e = list.find((x) => x.id === id);
        if (e) chosen.push(e);
      }
    else {
      const bodies = [],
        taken = new Set();
      for (const e of list) {
        if (taken.has(e)) continue;
        const mem = [e];
        taken.add(e);
        if (!e.cruise)
          for (const o of list)
            if (
              !taken.has(o) &&
              !o.cruise &&
              o.g.count >= 12 &&
              mem.length < 3 &&
              o.d < R.reach &&
              o.room > 0.6 &&
              o.front < 0.5 &&
              Math.hypot(o.at[0] - e.at[0], o.at[1] - e.at[1], o.at[2] - e.at[2]) < R.join
            ) {
              mem.push(o);
              taken.add(o);
            }
        const area = mem.reduce((a, m) => a + m.area, 0),
          fq = mem.reduce((a, m) => a + m.area * m.fitQ, 0) / area;
        bodies.push({ e, mem, area: e.big ? e.claim : area, merit: Math.sqrt(Math.min(area, 2)) * fq });
      }
      bodies.sort((a, b) => b.merit - a.merit);
      const got = [];
      const apart = (a, b) => Math.hypot(a.e.sx - b.e.sx, (a.e.sy - b.e.sy) * 0.6);
      while (got.length < (s.made ? R.roomFocus : R.focus)) {
        let best = null,
          bs = 0;
        for (const b of bodies) {
          if (got.includes(b) || (b.e.big && got.some((c) => c.e.big))) continue;
          let sc = b.merit;
          for (const c of got) {
            if (apart(c, b) < 0.45) sc *= 0.6;
            if (c.e.cruise === b.e.cruise) sc *= 0.5;
          }
          if (got.length && got.reduce((a, c) => a + c.area, b.area) > R.focusArea) sc *= 0.4;
          if (sc > bs) {
            bs = sc;
            best = b;
          }
        }
        if (!best || (got.length && best.merit < 0.25 * got[0].merit)) break;
        got.push(best);
      }
      for (const b of got) {
        chosen.push(b.e);
        b.e.mem = b.mem.slice(1);
      }
    }
    const fit = (e) =>
      cl(cl(e.px * R.travel, R.focusPx[0], R.focusPx[1]) / (e.px * R.travel), R.focusFit[0], R.focusFit[1]);
    for (const e of list) if (e.area > 4) for (const I of e.knots) I.dense = Math.sqrt(4 / e.area);
    for (const e of chosen) {
      e.fit = fit(e);
      e.focus = 1;
      if (e.big && R.mainCost > 0) {
        const spent = (f) =>
          e.knots.reduce((a, I) => a + costOf(I, R.travel * s.scale * f * Math.min(1, I.along), looks), 0);
        let f = e.fit;
        while (f > 0.7 && spent(f) > R.mainCost) f -= 0.05;
        e.fit = f;
      }
      for (const o of e.mem || []) {
        o.focus = 1;
        o.fit = fit(o);
        o.with = e.id;
      }
    }
    const led = chosen.some((e) => e.big);
    let more = 0,
      room = R.secondArea * (led ? R.mainSecond : 1);
    for (const e of list) {
      if (
        more >= (s.made ? 0 : R.second) ||
        e.focus ||
        e.d > R.reach + 2 ||
        e.g.cross ||
        e.g.count < 12 ||
        e.area > room ||
        (s.marks.length && e.mark < 0.4)
      )
        continue;
      e.second = 1;
      more++;
      room -= e.area;
      for (const I of e.knots) I.second = 1;
    }
    s.groups = list;
    s.chosen = list.filter((e) => e.focus);
    s.more = list.filter((e) => e.second);
    for (const e of s.chosen)
      for (const I of e.knots) {
        I.focus = e;
        for (const i of I.K.list) e.B.lead[i] = 1;
      }
  });
  const sw = [0, 0, 0];
  shots.forEach((s, si) => {
    const { nk, nc } = s;
    s.rest0 = s.made ? 1 : R.rest;
    for (const B of built) {
      const P = B.per[si],
        { KD, info, HX, HZ_ } = P;
      const CV = (P.CV = new Float32Array(info.length * nc * CC)),
        KS = (P.KS = new Float32Array(info.length * 8));
      const FS = (P.FS = new Float32Array(B.n).fill(1)),
        FY = (P.FY = new Float32Array(B.n)),
        FT = (P.FT = new Float32Array(B.n)),
        FC = (P.FC = new Float32Array(B.n).fill(9));
      P.SW = new Float32Array(info.length * nk * 3);
      P.tier = new Float32Array(info.length);
      for (const I of info) {
        const K = I.K,
          b = K.k * nk * KC,
          Z0 = s.path.zones[I.zone],
          path = Z0.P,
          dx = I.dx,
          dz = I.dz;
        const g = K.g,
          wide = s.made && !I.focus;
        const Q = s.Q;
        const base = wide
          ? Q.stock *
            s.scale *
            (I.whole ? 1 : K.gain) *
            (g.cross ? Q.stockCross : 1) *
            (g.source === 'reef' ? 1 : Q.stockWall) *
            mix(1, Q.stockBig, ss(0.45, 0.7, K.L))
          : R.travel *
            s.scale *
            (I.whole ? 1 : K.gain) *
            (g.cross ? R.cross : 1) *
            (g.main && !I.focus ? R.main : 1) *
            (I.whole ? 1 : mix(1, R.big, ss(0.45, 0.7, K.L)));
        const gain = new Float32Array(nk);
        const dm = I.cov > 0 ? I.d / I.cov : KD[b + (nk >> 1) * KC + 7];
        for (let k = 0; k < nk; k++) {
          const o = b + k * KC;
          if (wide) {
            const d = 0.5 * (dm + KD[o + 7]),
              back = Q.stockBack * (1 - ss(Q.stockOut, Q.stockOut + 10, d));
            gain[k] = base * Math.max(1 - ss(Q.stockNear, Q.stockFar, d), back) * mix(KD[o], 1, Q.stockLead);
            continue;
          }
          gain[k] = I.focus
            ? base * I.focus.fit * mix(KD[o], 1, 0.6)
            : I.second
              ? base * mix(KD[o], 1, 0.3)
              : base * KD[o] * mix(R.mid, 1, KD[o + 6]) * mix(1, R.farKeep, ss(R.far[0], R.far[1], KD[o + 7]));
        }
        I.gain = gain.reduce((a, x) => a + x, 0) / nk;
        if (B.T.swell)
          for (let k = 0; k < nk; k++) {
            B.T.swell(Math.min(s.t1, s.t0 + k / KHZ), g, sw);
            P.SW.set(sw, (K.k * nk + k) * 3);
          }
        const tier = wide ? 1 / s.rest0 : I.second ? R.secondShare / R.rest : 1,
          lim = I.focus ? 1.3 : wide ? 1 : R.rest * tier * 1.2;
        const c0 = K.k * nc * CC;
        let ox = 0,
          oz = 0,
          turn = 0;
        const tanS = Math.tan(wide ? Q.stockSlip : R.slip),
          keepWay = wide ? Q.stockKeep : R.keepWay,
          pull = wide ? Q.stockPull : R.pull,
          steer = wide ? Q.stockSteer : R.steerMax,
          surge = wide ? Q.stockSurge : R.surge;
        for (let j = 0; j < nc; j++) {
          const t = s.t0 - PAD + j / CHZ,
            fk = cl((t - s.t0) * KHZ, 0, nk - 1.001),
            k = fk | 0,
            u = fk - k,
            o = b + k * KC,
            o1 = o + KC;
          const gn = gain[k] + (gain[k + 1] - gain[k]) * u;
          const pi = cl(Math.round((t - s.path.t0) * HZ), 0, s.path.n - 1) * PC;
          const A = path[pi + PA] * gn,
            V = path[pi + PV] * gn,
            w = c0 + j * CC;
          let work;
          if (I.cruise) {
            const vx = KD[o + 4] + (KD[o1 + 4] - KD[o + 4]) * u,
              vz = KD[o + 5] + (KD[o1 + 5] - KD[o + 5]) * u,
              sp = Math.hypot(vx, vz),
              ux = sp > 1e-3 ? vx / sp : dx,
              uz = sp > 1e-3 ? vz / sp : dz;
            if (j === 0) {
              ox = dx * A;
              oz = dz * A;
            }
            let rx = dx * V + (dx * A - ox) * pull,
              rz = dz * V + (dz * A - oz) * pull;
            rx *= lim;
            rz *= lim;
            const way = Math.max(sp, 0.15);
            let al = rx * ux + rz * uz,
              ac = -rx * uz + rz * ux;
            al = cl(al, -(1 - keepWay) * way, surge * Math.max(way, 0.4));
            const most = tanS * (way + al) + (wide ? Q.stockGive : 0);
            ac = cl(ac, -most, most);
            const tx = al * ux - ac * uz,
              tz = al * uz + ac * ux;
            ox += tx / lim / CHZ;
            oz += tz / lim / CHZ;
            turn += (cl(Math.atan2(ac, Math.max(way + al, 0.2)), -steer, steer) - turn) * 0.35;
            CV[w] = ox;
            CV[w + 2] = oz;
            CV[w + 3] = -turn / lim;
            work = cl(-al / 0.35, -1, 1) / lim;
          } else {
            CV[w] = dx * A;
            CV[w + 2] = dz * A;
            work = (path[pi + PF] * gn) / R.travel;
          }
          CV[w + 1] = path[pi + PY] * gn;
          CV[w + 4] = work;
          CV[w + 5] = path[pi + PL] * Math.min(1.2, gn / R.travel);
        }
        if (I.cruise) {
          let lx = 1e9,
            hx = -1e9,
            lz = 1e9,
            hz = -1e9;
          for (let j = PAD * CHZ; j < nc - PAD * CHZ; j++) {
            const w = c0 + j * CC;
            lx = Math.min(lx, CV[w]);
            hx = Math.max(hx, CV[w]);
            lz = Math.min(lz, CV[w + 2]);
            hz = Math.max(hz, CV[w + 2]);
          }
          for (let j = 0; j < nc; j++) {
            CV[c0 + j * CC] -= (lx + hx) / 2;
            CV[c0 + j * CC + 2] -= (lz + hz) / 2;
          }
          I.span = Math.hypot(hx - lx, hz - lz);
        } else I.span = I.gain;
        const c = K.k * 8;
        KS[c] = dx;
        KS[c + 1] = dz;
        KS[c + 2] = wide ? I.span : I.zone;
        KS[c + 3] = I.cruise ? 1 : 0;
        KS[c + 4] = K.face;
        KS[c + 5] = I.focus ? 1 : 0;
        P.tier[K.k] = tier;
        if (!I.cruise) {
          let sx = 0,
            sz = 0;
          for (const i of K.list) {
            sx += HX[i];
            sz += HZ_[i];
          }
          const via = -dz * sx + dx * sz >= 0 ? 1 : -1;
          KS[c + 6] = -dz * via;
          KS[c + 7] = dx * via;
          const rel = (I.gain / R.travel) * (I.focus ? 1 : s.rest0 * tier);
          for (const i of K.list) {
            const dot = dx * HX[i] + dz * HZ_[i],
              hl = Math.hypot(HX[i], HZ_[i]) || 1;
            const side = Math.abs(dot) / hl < 0.25 ? (sx * dx + sz * dz >= 0 ? 1 : -1) : dot >= 0 ? 1 : -1;
            const want = Math.atan2((dx * HZ_[i] - dz * HX[i]) * side, dot * side);
            const am = I.focus ? R.alignMax * 1.3 : R.alignMax;
            FY[i] = cl(
              want * (I.focus ? 0.9 : R.align * Math.min(1, rel * 1.2)) * (0.85 + 0.3 * B.F[i * 8 + 6]),
              -am,
              am,
            );
            if (I.focus && (B.F[i * 8 + 2] * 7.31) % 1 < R.turners)
              FT[i] = 0.3 + 1.2 * ((B.F[i * 8 + 3] * 5.17) % 1) + 0.5 * (K.face - 0.75);
          }
        }
      }
      const free = B.free,
        F = B.F;
      for (const [k, A] of P.keep) {
        const v = s.views[k];
        for (const I of info) {
          const K = I.K,
            o = (K.k * nk + k) * KC,
            dx = I.dx,
            dz = I.dz,
            g = I.span * (I.focus ? 1 : s.rest0 * P.tier[K.k]);
          if (KD[o + 7] > 40) continue;
          const room = free(KD[o + 1], KD[o + 2], KD[o + 3]);
          const cols = s.sites.filter(
            (C) => Math.hypot(C.c[0] - KD[o + 1], C.c[1] - KD[o + 2], C.c[2] - KD[o + 3]) < 5,
          );
          const kept = s.made
              ? mix(R.coverKeep, 1, s.Q.stockCover)
              : I.cruise
                ? mix(R.coverKeep, 1, 0.6)
                : I.focus
                  ? mix(R.coverKeep, 1, 0.4)
                  : R.coverKeep,
            gr = s.made ? s.Q.stockGain : I.cruise ? R.cruiseGain : R.gain;
          for (const i of K.list) {
            const a = i * STRIDE,
              x = A[a],
              y = A[a + 1],
              z = A[a + 2],
              amp = 0.5 * g * mix(gr[0], gr[1], F[i * 8]) + R.wander * 0.5;
            proj(v, x, y, z, q);
            if (v.m && q[2] > 0.5 && q[2] < v.m.z + 1) {
              const e0 = Math.hypot((q[0] - v.m.x) / v.m.rx, (q[1] - v.m.y) / v.m.ry);
              if (e0 < 2.2)
                for (const sg of [-1, 1]) {
                  proj(v, x + dx * amp * sg, y, z + dz * amp * sg, q);
                  const e1 = Math.hypot((q[0] - v.m.x) / v.m.rx, (q[1] - v.m.y) / v.m.ry);
                  if (e1 < 1.15 && e1 < e0) FS[i] = Math.min(FS[i], 0.3);
                }
            }
            for (const C of cols) {
              const e = Math.hypot(x - C.c[0], (y - C.c[1]) * 0.8, z - C.c[2]) - C.r;
              if (e < 2) {
                FC[i] = Math.min(FC[i], Math.max(0, e));
                FS[i] = Math.min(FS[i], mix(kept, 1, ss(R.cover[0], R.cover[1], e)));
              }
            }
            if (room > 4) continue;
            const f0 = free(x, y, z),
              need = Math.min(R.clear, f0 - 0.15);
            FC[i] = Math.min(FC[i], f0);
            FS[i] = Math.min(FS[i], mix(kept, 1, ss(R.cover[0], R.cover[1], f0)));
            if (f0 > amp + R.clear + 0.2) continue;
            for (const sg of [-1, 1]) {
              let sc = FS[i];
              while (sc > 0.25 && free(x + dx * amp * sg * sc, y, z + dz * amp * sg * sc) < need) sc *= 0.7;
              FS[i] = sc;
            }
          }
        }
      }
      P.keep = null;
      const made = new Map();
      for (const I of info)
        if (I.focus) {
          const e = made.get(I.focus) || { a: 0, b: 0 };
          for (const i of I.K.list) {
            e.a += FS[i] * I.span;
            e.b += R.travel * s.scale * I.focus.fit;
          }
          made.set(I.focus, e);
        }
      for (const I of info) {
        const gr = s.made ? s.Q.stockGain : I.cruise ? R.cruiseGain : R.gain,
          e = made.get(I.focus);
        let up = e ? cl((0.95 * e.b) / Math.max(1e-6, e.a), 1, I.cruise ? 1.15 : 1.4) : 1;
        if (s.made && !e && I.span > 1e-3) {
          let a = 0;
          for (const i of I.K.list) a += mix(gr[0], gr[1], F[i * 8]) * FS[i];
          up = cl(
            I.gain / Math.max(1e-6, (a / I.K.list.length) * I.span),
            1,
            I.cruise ? s.Q.stockUp : s.Q.stockUp + 0.1,
          );
        }
        I.up = up;
        for (const i of I.K.list) {
          let m = mix(gr[0], gr[1], F[i * 8]) * FS[i] * up * (B.T.extra?.[i] ? s.Q.fillRide : 1);
          const tot = m * I.span * (I.focus ? 1 : s.rest0 * P.tier[I.K.k]);
          if (tot > R.most) m *= R.most / tot;
          FS[i] = m;
        }
      }
    }
    const looks = Math.floor(nk / 2);
    const cost = (I, m) => costOf(I, m, looks);
    let fixed = 0;
    const rest = [];
    for (const B of built)
      for (const I of B.per[si].info) {
        const swell = B.T.swell && I.K.g.swellK && !I.K.g.sim ? 0.7 * I.K.g.swellK : 0;
        if (s.made && I.cov > 0) {
          let c = 0;
          for (const i of I.K.list) if (B.per[si].gone[i]) c += B.per[si].cov4[0][i];
          I.dense = (I.dense || 1) * Math.max(0.001, 1 - c / I.cov);
        }
        if (I.focus) fixed += cost(I, I.span * I.up + swell * R.unswell);
        else rest.push([I, swell, B.per[si].tier[I.K.k]]);
      }
    const unRest = s.made ? () => s.Q.stockUnswell : (r) => R.unswellRest * ss(0.25, 0.6, r);
    const total = (r) =>
      rest.reduce((a, [I, w, tr]) => a + cost(I, Math.hypot(I.span * r * tr, w * unRest(r * tr))), fixed);
    let r = R.rest;
    if (s.made) {
      r = 1;
      s.rest = r;
      s.unRest = unRest;
      s.cost = total(r);
      s.costFocus = fixed;
      return;
    }
    const least = s.chosen.some((e) => e.big) ? Math.max(R.restLeast, 0.6 * R.rest) : R.restLeast;
    if (R.budget > 0) while (r > least && total(r) > R.budget) r = Math.max(least, r * 0.9);
    s.rest = r;
    s.unRest = unRest;
    s.cost = total(r);
    s.costFocus = fixed;
  });
  const orders = shots.map((s, si) => {
    const all = [],
      caps = new Map();
    for (const B of built) {
      const P = B.per[si],
        [cover, pref, front, far] = P.cov4;
      P.rank = new Float32Array(B.n).fill(2);
      for (const I of P.info) {
        const K = I.K,
          main = K.g.main,
          cap = R.thinMain;
        for (const i of K.list) {
          const c = cover[i];
          if (c <= 0 || P.gone[i]) continue;
          let M = null;
          if (main && cap >= 0) {
            M = caps.get(K.g);
            if (!M) caps.set(K.g, (M = { n: 0, cap }));
            M.n++;
          }
          const w = (pref[i] / c) * (K.g.count < 6 ? 0.3 : 1) * (B.L[i] > 0.5 ? 0.5 : 1) * (main ? 0.6 : 1);
          all.push({
            P,
            i,
            c,
            w,
            M,
            keep: I.focus ? R.thinKeep : 1,
            far: far[i] / c,
            front: front[i] / c,
            e: -Math.log(1 - B.F[i * 8 + 7] * 0.999),
          });
        }
      }
    }
    const total = all.reduce((x, a) => x + a.c, 0) || 1;
    return (stands) => {
      for (const a of all) {
        const f = cl(a.front * 2.5, 0, 1),
          on = Math.min(1, f * stands);
        a.key = a.e / (a.w * mix(a.keep, 1, on) * mix(a.far, 1, on) * (1 + R.thinFront * f * f * stands));
      }
      all.sort((a, b) => a.key - b.key);
      let acc = 0;
      const put = (a) => {
        a.P.rank[a.i] = (acc + a.c * 0.5) / total;
        acc += a.c;
      };
      if (!caps.size) {
        for (const a of all) put(a);
        return;
      }
      for (const M of caps.values()) {
        M.got = 0;
        M.wait = [];
        M.j = 0;
      }
      const fits = (M) => M.got < M.cap * (acc / total) * M.n;
      const take = (a) => {
        a.M.got++;
        put(a);
      };
      for (const a of all) {
        for (const M of caps.values()) while (M.j < M.wait.length && fits(M)) take(M.wait[M.j++]);
        if (!a.M) put(a);
        else if (a.M.j === a.M.wait.length && fits(a.M)) take(a);
        else a.M.wait.push(a);
      }
      const left = [];
      for (const M of caps.values()) left.push(...M.wait.slice(M.j));
      left.sort((a, b) => a.key - b.key);
      for (const a of left) put(a);
    };
  });
  const order = (stands) => {
    for (const o of orders) o(stands);
  };
  order(1);
  return runtime(S, cut, shots, built, R, CH, order, room);
}

function runtime(S, cut, shots, built, R, CH, order, room) {
  const st = { gain: 1, thin: 0, stands: 1, unswell: 1, frame: 0, room: 1 };
  const shotAt = (t) => {
    for (let i = 0; i < shots.length; i++) if (t >= shots[i].t0 && t < shots[i].t1) return i;
    return -1;
  };
  let lastT = NaN;
  const drivers = built.map((B) => {
    const X = B.T.extra || null;
    const { of, F } = B,
      nkN = B.knots.length,
      now = new Float32Array(nkN * 6),
      stamp = new Int32Array(nkN).fill(-1);
    return function drive(t, D, stride, from = 0, to = -1, shift = 0) {
      if (to < 0) to = B.n;
      const si = shotAt(t);
      if (X && (si < 0 || !st.room)) for (let i = from; i < to; i++) if (X[i]) D[(i + shift) * stride + 3] = 0;
      if (si < 0) return;
      const s = shots[si],
        { KD, KS, FS, FY, FT, CV, SW, tier, rank, gone } = B.per[si],
        nk = s.nk,
        nc = s.nc,
        G = st.gain,
        thin = s.thinNow || 0,
        way = (s.made && st.room) || (X && st.room);
      if (G <= 0 && thin <= 0 && !way) return;
      const steer = s.made ? s.Q.stockSteer : R.steerMax,
        loose = s.made ? s.Q.stockLoose : 1;
      if (t !== lastT) {
        lastT = t;
        st.frame++;
      }
      const fk = cl((t - s.t0) * KHZ, 0, nk - 1.001),
        k = fk | 0,
        u = fk - k,
        base = (t - s.t0 + PAD) * CHZ,
        un = st.unswell;
      for (let i = from; i < to; i++) {
        const kn = of[i];
        if (kn < 0) continue;
        const o = (i + shift) * stride;
        if (rank[i] < thin || (way && gone[i])) {
          D[o + 3] = 0;
          continue;
        }
        if (G <= 0) continue;
        const w = kn * 6,
          c = kn * 8,
          foc = KS[c + 5] > 0;
        if (stamp[kn] !== st.frame) {
          stamp[kn] = st.frame;
          const a = (kn * nk + k) * KC,
            b = a + KC,
            e = (kn * nk + k) * 3,
            su = un * (foc ? R.unswell : s.unRest(s.rest * tier[kn]));
          now[w] = KD[a + 1] + (KD[b + 1] - KD[a + 1]) * u;
          now[w + 1] = KD[a + 2] + (KD[b + 2] - KD[a + 2]) * u;
          now[w + 2] = KD[a + 3] + (KD[b + 3] - KD[a + 3]) * u;
          now[w + 3] = (SW[e] + (SW[e + 3] - SW[e]) * u) * su;
          now[w + 4] = (SW[e + 1] + (SW[e + 4] - SW[e + 1]) * u) * su;
          now[w + 5] = (SW[e + 2] + (SW[e + 5] - SW[e + 2]) * u) * su;
        }
        const f = i * 8,
          cruise = KS[c + 3] > 0,
          sc = (foc ? 1 : s.rest * tier[kn]) * G,
          g = FS[i] * sc;
        const x = base - F[f + 1] * CHZ,
          j = x | 0,
          v = x - j,
          p = (kn * nc + j) * CC,
          p1 = p + CC;
        const X0 = D[o],
          Y0 = D[o + 1],
          Z0 = D[o + 2];
        let mx = (CV[p] + (CV[p1] - CV[p]) * v) * g,
          my = (CV[p + 1] + (CV[p1 + 1] - CV[p + 1]) * v) * g,
          mz = (CV[p + 2] + (CV[p1 + 2] - CV[p + 2]) * v) * g;
        const work = (CV[p + 4] + (CV[p1 + 4] - CV[p + 4]) * v) * g;
        const open = (CV[p + 5] + (CV[p1 + 5] - CV[p + 5]) * v) * Math.min(1.2, g);
        my *= 0.45 + 0.9 * F[f + 6];
        const ph = t * F[f + 4],
          wa = s.made
            ? R.wander * loose * F[f + 5] * Math.min(1, (KS[c + 2] * g) / 0.6)
            : R.wander * F[f + 5] * Math.min(1, sc * (foc ? 1 : 0.8)) * (FS[i] < 1 ? FS[i] : 1);
        if (cruise) {
          const m = 0.5 * wa * fsin(ph + F[f + 2]);
          mx += D[o + 4] * m;
          mz += D[o + 6] * m;
        } else {
          const lo = R.loosen * loose * open * (s.made ? Math.min(1, FS[i]) : 1);
          let ox = X0 - now[w],
            oy = Y0 - now[w + 1],
            oz = Z0 - now[w + 2];
          const ol = ox * ox + oy * oy + oz * oz;
          if (ol > 4) {
            const m = 2 / Math.sqrt(ol);
            ox *= m;
            oy *= m;
            oz *= m;
          }
          const st2 = (F[f + 5] - 1) * 0.4,
            qx = mx - mz * st2;
          mz += mx * st2;
          mx = qx;
          mx += fsin(ph + F[f + 2]) * wa + ox * lo;
          mz += fsin(ph * 1.13 + F[f + 3]) * wa + oz * lo;
          my += fsin(ph * 0.8 + F[f + 3] * 1.7) * wa * 0.6 + oy * lo * 0.5;
        }
        my = (my * R.liftMost) / (R.liftMost + (my < 0 ? -my : my));
        D[o] = X0 + mx - now[w + 3];
        D[o + 1] = Y0 + my - now[w + 4];
        D[o + 2] = Z0 + mz - now[w + 5];
        const fx = D[o + 4],
          fy = D[o + 5],
          fz = D[o + 6];
        let eff;
        if (cruise) {
          const turn = cl((CV[p + 3] + (CV[p1 + 3] - CV[p + 3]) * v) * g, -steer, steer),
            t2 = turn * turn,
            cs = 1 - t2 * 0.5,
            sn = turn * (1 - t2 / 6);
          D[o + 4] = fx * cs + fz * sn;
          D[o + 6] = fz * cs - fx * sn;
          D[o + 7] -= turn * R.roll;
          eff = cl(work, -1, 1);
          if (stride >= 13) D[o + 10] += turn * 0.4;
        } else {
          const hl = Math.sqrt(fx * fx + fz * fz) || 1,
            hx = fx / hl,
            hz = fz / hl,
            dx = KS[c],
            dz = KS[c + 1];
          const push = cl(work, -1.3, 1.3) * (0.7 + 0.6 * F[f + 6]);
          if (FT[i] > 0) {
            const path = s.path.zones[KS[c + 2]].P,
              pi = (cl((t - FT[i] + 0.6 - s.path.t0) * HZ, 0, s.path.n - 1) | 0) * PC;
            const th = ((1 - path[pi + PU]) * Math.PI) / 2 + (F[f + 6] - 0.5) * 0.5,
              ct = fsin(th + Math.PI / 2),
              stn = fsin(th);
            const tx = -dx * ct + KS[c + 6] * stn,
              tz = -dz * ct + KS[c + 7] * stn,
              bl = G < 1 ? G : 1;
            let nx = hx + (tx - hx) * bl,
              nz = hz + (tz - hz) * bl;
            const nl = Math.sqrt(nx * nx + nz * nz) || 1;
            D[o + 4] = (nx / nl) * hl;
            D[o + 6] = (nz / nl) * hl;
          } else {
            const turn = FY[i] * (G < 1 ? G : 1) + R.face * KS[c + 4] * (hx * dz - hz * dx) * push,
              t2 = turn * turn;
            const cs = 1 - t2 * (0.5 - t2 * (1 / 24 - t2 / 720)),
              sn = turn * (1 - t2 * (1 / 6 - t2 / 120));
            D[o + 4] = fx * cs + fz * sn;
            D[o + 6] = fz * cs - fx * sn;
          }
          eff = cl(Math.abs(push), 0, 1);
        }
        const lim = fy > R.maxPitch ? fy : -fy > R.maxPitch ? -fy : R.maxPitch;
        D[o + 5] = cl(fy + cl(my * 0.5, -R.pitch, R.pitch), -lim, lim);
        if (stride >= 13) {
          D[o + 9] = Math.max(0.1, D[o + 9] * (1 + R.effort * eff * 0.6));
          D[o + 12] = cl(D[o + 12] + 0.2 * Math.max(0, eff), 0, 1.2);
        }
      }
    };
  });
  function set(gain, thin, stands = 1, room = 1) {
    st.room = room;
    if (stands !== st.stands) {
      st.stands = stands;
      order(stands);
    }
    st.gain = gain;
    st.thin = thin > 0 ? Math.min(0.95, 1 - (1 - thin) ** R.thinCal) : 0;
    for (const s of shots) {
      const x = Math.min(R.thinMost, Math.max(0, thin + (room ? (s.Q.thin || 0) + s.cut : 0)));
      s.thinNow = x > 0 ? Math.min(0.95, 1 - (1 - x) ** R.thinCal) : 0;
    }
    st.unswell = Math.min(1, gain * 2);
    st.frame++;
  }
  function measure(step = 5) {
    const out = [],
      keepU = st.unswell;
    st.unswell = 0;
    st.frame++;
    shots.forEach((s, si) => {
      const tm = s.t0 + (Number.isFinite(s.sh.hold) ? s.sh.hold : s.len / 2),
        N = Math.floor(s.len * 5),
        rows = [];
      built.forEach((B, bi) => {
        const A = new Float32Array(B.n * STRIDE),
          D = new Float32Array(B.n * 16),
          ids = [],
          { KD, KS, FC, info, rank, gone } = B.per[si];
        for (let i = 0; i < B.n; i++) {
          const kn = B.of[i];
          if (
            kn >= 0 &&
            !gone[i] &&
            rank[i] >= (s.thinNow || 0) &&
            info[kn].cov > 0 &&
            (i % step === 0 || (KS[kn * 8 + 5] && i % 2 === 0))
          )
            ids.push(i);
        }
        const M = ids.map(() => ({
          lo: 1e9,
          hi: -1e9,
          xl: 1e9,
          xh: -1e9,
          ol: 1e9,
          oh: -1e9,
          yl: 1e9,
          yh: -1e9,
          seen: 0,
          w: 0,
          d: 0,
          at: [],
          ml: 1e9,
          mh: -1e9,
          slip: 0,
          slip0: 0,
          n: 0,
        }));
        const seenAt = (t, p) => {
          const qv = cut.view.project(t, p);
          return qv[2] > 1 && Math.abs(qv[0]) < 1 && Math.abs(qv[1]) < 1 ? qv : null;
        };
        for (let k = 0; k < N; k += 4) {
          const t = s.t0 + k / 5;
          B.T.sample(t, A);
          ids.forEach((i, j) => {
            const p0 = [A[i * STRIDE], A[i * STRIDE + 1], A[i * STRIDE + 2]];
            if (seenAt(t, p0)) M[j].at.push([t, p0]);
          });
        }
        for (const m of M)
          if (m.at.length) {
            [m.own, m.anchor] = m.at[m.at.length >> 1];
            m.q0 = cut.view.project(tm, m.anchor);
            m.o0 = cut.view.project(m.own, m.anchor);
          }
        for (let k = 0; k < N; k++) {
          const t = s.t0 + k / 5,
            kk = Math.min(s.nk - 1, Math.round((k / 5) * KHZ));
          B.T.sample(t, A);
          ids.forEach((i, j) => {
            const m = M[j];
            if (!m.anchor) return;
            const a = i * STRIDE,
              o = i * 16;
            for (let c = 0; c < 8; c++) D[o + c] = A[a + c];
            drivers[bi](t, D, 16, i, i + 1);
            const ex = D[o] - A[a],
              ey = D[o + 1] - A[a + 1],
              ez = D[o + 2] - A[a + 2],
              c = B.of[i] * 8;
            const e = ex * KS[c] + ez * KS[c + 1];
            m.lo = Math.min(m.lo, e);
            m.hi = Math.max(m.hi, e);
            m.yl = Math.min(m.yl, ey);
            m.yh = Math.max(m.yh, ey);
            const P1 = [m.anchor[0] + ex, m.anchor[1] + ey, m.anchor[2] + ez];
            const sx = (cut.view.project(tm, P1)[0] - m.q0[0]) * 640;
            m.xl = Math.min(m.xl, sx);
            m.xh = Math.max(m.xh, sx);
            const qv = seenAt(t, [A[a], A[a + 1], A[a + 2]]);
            if (qv) {
              const mv = (cut.view.project(t, [A[a] + ex, A[a + 1] + ey, A[a + 2] + ez])[0] - qv[0]) * 640;
              m.ml = Math.min(m.ml, mv);
              m.mh = Math.max(m.mh, mv);
              m.seen++;
              m.w += KD[(B.of[i] * s.nk + kk) * KC + 6];
              m.d += qv[2];
              const ox = (cut.view.project(m.own, P1)[0] - m.o0[0]) * 640;
              m.ol = Math.min(m.ol, ox);
              m.oh = Math.max(m.oh, ox);
              if (KS[c + 3] && m.prev) {
                const ang = (vx, vz, fx, fz) => Math.abs(Math.atan2(vx * fz - vz * fx, vx * fx + vz * fz));
                const P = m.prev;
                m.n++;
                if (ang(A[a] - P[0], A[a + 2] - P[1], A[a + 4], A[a + 6]) > 0.5) m.slip0++;
                if (ang(D[o] - P[2], D[o + 2] - P[3], D[o + 4], D[o + 6]) > 0.5) m.slip++;
              }
            }
            m.prev = [A[a], A[a + 2], D[o], D[o + 2]];
          });
        }
        ids.forEach((i, j) => {
          const m = M[j];
          if (m.seen < N * 0.2) return;
          const held = m.q0[2] > 3 && Math.abs(m.q0[0]) < 1.2 && Math.abs(m.q0[1]) < 1.2,
            kn = B.of[i];
          rows.push({
            id: String(B.knots[kn].g.id),
            focus: KS[kn * 8 + 5] > 0,
            second: !!info[kn].second,
            cov: FC[i],
            cr: KS[kn * 8 + 3] > 0,
            m: m.hi - m.lo,
            px: held ? m.xh - m.xl : NaN,
            own: m.oh - m.ol,
            y: m.yh - m.yl,
            d: m.d / m.seen,
            w: m.w / m.seen,
            seen: m.seen / N,
            mv: m.mh - m.ml,
            slip: m.slip,
            slip0: m.slip0,
            n: m.n,
            wt: KS[kn * 8 + 5] ? 2 : step,
          });
        });
      });
      const sum = (a) => ({
        n: a.reduce((x, r) => x + r.wt, 0),
        m: r2(median(a.map((r) => r.m))),
        px: Math.round(median(a.map((r) => r.px).filter(Number.isFinite))),
        own: Math.round(median(a.map((r) => r.own))),
        moving: Math.round(median(a.map((r) => r.mv))),
        rise: r2(median(a.map((r) => r.y))),
        dist: r2(median(a.map((r) => r.d))),
      });
      const slip = (a) => {
        const n = a.reduce((x, r) => x + r.n, 0) || 1;
        return [r2((100 * a.reduce((x, r) => x + r.slip0, 0)) / n), r2((100 * a.reduce((x, r) => x + r.slip, 0)) / n)];
      };
      const rest = rows.filter((r) => !r.focus && !r.second),
        foc = rows.filter((r) => r.focus);
      out.push({
        id: s.sh.id,
        push: r2(s.path.tpk),
        dir: s.path.sign,
        flow: r2(s.path.rawPk),
        rest: r2(s.rest),
        cost: r2(s.cost),
        focus: s.chosen.map((e) => {
          const a = foc.filter((r) => r.id === e.id);
          return {
            id: e.id,
            with: e.with,
            stand: e.stand,
            cruise: e.cruise,
            ...sum(a),
            seen: r2(e.seen),
            slip: slip(a),
          };
        }),
        second: { ...sum(rows.filter((r) => r.second)), ids: s.more.map((e) => e.id) },
        near: sum(rest.filter((r) => r.d < 12)),
        nearer: sum(rest.filter((r) => r.d < 12 && !r.cr)),
        nearCruise: sum(rest.filter((r) => r.d < 12 && r.cr)),
        farther: sum(rest.filter((r) => r.d >= 15 && r.d < 25)),
        bank: sum(rest.filter((r) => r.w > 0.6)),
        mid: sum(rest.filter((r) => r.w < 0.25)),
        all: sum(rows),
        slip: slip(rows.filter((r) => r.cr)),
      });
    });
    st.unswell = keepU;
    st.frame++;
    return out;
  }
  const summary = shots.map((s) => ({
    id: s.sh.id,
    push: `${s.path.tpk.toFixed(1)}s ${s.path.sign > 0 ? '+' : '-'}${s.path.rawPk.toFixed(2)}`,
    sites: s.from || 'none',
    ...(s.made
      ? {
          room: room.from,
          hid: s.hid,
          way: s.way,
          ...(s.back ? { back: s.back } : {}),
          cover: {
            host: r2(s.before),
            left: r2(s.left),
            school: r2(s.ours),
            ...(s.back ? { back: r2(s.backArea) } : {}),
            ...(s.cut ? { fit: r2(s.cut) } : {}),
          },
          stock: r2(s.Q.stock * s.scale),
        }
      : { rest: r2(s.rest) }),
    ...(s.chosen.length || !s.made
      ? { focus: s.chosen.map((e) => e.id), beside: s.chosen.map((e) => e.stand), second: s.more.map((e) => e.id) }
      : {}),
    changed: r2(s.cost),
  }));
  const cands = (si, n = 12) =>
    shots[si].groups
      .slice(0, n)
      .map(
        (e) =>
          `${e.focus ? '*' : ' '}${e.id} ${e.cruise ? 'cr' : 'hv'} n${e.g.count} sc${e.merit.toFixed(2)} area${e.area.toFixed(2)} d${e.d.toFixed(1)} at${e.sx.toFixed(2)},${e.sy.toFixed(2)} seen${e.seen.toFixed(2)} push${e.push.toFixed(2)} mark${e.mark.toFixed(2)}:${e.stand} room${e.room.toFixed(2)} along${e.along.toFixed(2)} front${e.front.toFixed(2)}`,
      );
  return {
    room: room.from,
    live: room.live,
    drivers,
    built,
    shots,
    set,
    measure,
    shotAt,
    summary,
    cands,
    channel: CH.mid,
    span: [shots[0].t0, shots[shots.length - 1].t1],
  };
}
