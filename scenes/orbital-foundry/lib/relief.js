//
import { len, sub, cross, dot, norm, rng, clamp, qbasis, qrot } from './math.js';
import { toneOf, I4 } from './planworld.js';
import { STRIDE } from './kit.js';
import { matcher, lum, emitOf } from './relief_palette.js';
import { Emitter } from './relief_emit.js';
import { REC, buildBox, buildCyl, buildBall, buildTorus, buildFrustum, torusCount } from './relief_parts.js';
import { buildHull, planHull } from './relief_hull.js';
import { cleanZones, zonesNear, applyZones, touches } from './relief_keepout.js';
import { Space, litPoints, toLocal, toWorld, station } from './relief_space.js';
export { MATERIALS, palette } from './relief_palette.js';

const as3 = (s, d = 1) => (s == null ? [d, d, d] : typeof s === 'number' ? [s, s, s] : s);
const RECIPES = {
  none: 0,
  plate: 1,
  works: 2,
  yard: 3,
  radiator: 4,
  rad: 4,
  hold: 5,
  cargo: 5,
  hab: 6,
  habitat: 6,
  armor: 7,
  bare: 8,
};

function hashStr(s, h) {
  s = String(s);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

//
function describe(n, S) {
  const s = n.src,
    r = s.radius ?? 1,
    [sx, sy, sz] = S;
  let L = n.L ?? s.length;
  if (L == null && s.from && s.to) L = len(sub(s.to, s.from));
  const o = { build: null, base: 1 };
  const done = (ext, area, want) => {
    if (!ext.every((v) => v > 0 && Number.isFinite(v)) || !Number.isFinite(area)) return null;
    o.ext = ext;
    o.area = area;
    o.want = want;
    return o;
  };
  switch (s.shape) {
    case 'cyl':
    case 'cylinder': {
      const [a, b] = Array.isArray(r) ? r : [r, s.radiusTop ?? r];
      Object.assign(o, {
        type: 'cyl',
        r0: a * sx,
        r1: b * sx,
        L: (L ?? 1) * sy,
        kz: sz / sx,
        sides: s.sides,
        build: buildCyl,
      });
      const R = Math.max(o.r0, o.r1);
      return done([R, o.L / 2, R * o.kz], 6.28 * R * o.L + 6.28 * R * R, R > 0.8 ? 10 + o.L / 4 : 0);
    }
    case 'sphere': {
      o.h = as3(r).map((v, i) => v * S[i]);
      o.build = buildBall;
      o.type = 'ball';
      const [a, b, c] = o.h;
      return done(o.h, 4.2 * (a * b + b * c + c * a), 5);
    }
    case 'torus': {
      const t = s.tube ?? r * 0.1,
        [tr, ty] = Array.isArray(t) ? t : [t, t],
        k = (sx + sz) / 2;
      Object.assign(o, { R: r * k, tr: tr * k, ty: ty * sy, arc: s.arc ?? 360, build: buildTorus, type: 'torus' });
      if (!(o.R > 0) || !(o.arc > 0)) return null;
      o.N = o.base = torusCount(o, 64);
      return done(
        [o.R + o.tr, o.ty, o.R + o.tr],
        (19.7 * o.R * (o.tr + o.ty) * o.arc) / 360,
        Math.min(o.tr, o.ty) >= 3.5 ? 40 + (s.role === 'habitat' ? o.N * 12 : 0) : 0,
      );
    }
    case 'frustum': {
      if (!s.half) return null;
      const [tx, tz] = s.taper || [1, 1];
      Object.assign(o, {
        type: 'frustum',
        h: s.half.map((v, i) => v * S[i]),
        tx: Math.max(0.02, tx),
        tz: Math.max(0.02, tz ?? tx),
        cut: s.cut || 0,
        build: buildFrustum,
      });
      const [a, b, c] = o.h;
      return done(o.h, 8 * (a * b + b * c + c * a), 8);
    }
    case 'hull': {
      if (!s.sections || s.sections.length < 2) return null;
      const Q = s.sections
        .map((q) => ({
          x: q.x * sx,
          y: (q.y || 0) * sy,
          z: (q.z || 0) * sz,
          w: (q.w / 2) * sz,
          h: (q.h / 2) * sy,
          r: q.round ?? 0.5,
        }))
        .sort((a, b) => a.x - b.x);
      let mw = 0,
        mh = 0;
      for (const q of Q) {
        mw = Math.max(mw, q.w);
        mh = Math.max(mh, q.h);
      }
      if (!(mw > 0 && mh > 0)) return null;
      for (const q of Q) {
        q.w = Math.max(q.w, mw * 0.03, 0.02);
        q.h = Math.max(q.h, mh * 0.03, 0.02);
      }
      if (!(Q[Q.length - 1].x > Q[0].x)) return null;
      Object.assign(
        o,
        planHull(Q, s.sides || 32, s.role, null, s.grid === 0 && !['vessel', 'habitat'].includes(s.role)),
        { build: buildHull, type: 'hull' },
      );
      if (!o.pieces.length) return null;
      o.base = o.pieces.length;
      const lo = [1e9, 1e9],
        hi = [-1e9, -1e9];
      for (const q of Q) {
        lo[0] = Math.min(lo[0], q.y - q.h);
        hi[0] = Math.max(hi[0], q.y + q.h);
        lo[1] = Math.min(lo[1], q.z - q.w);
        hi[1] = Math.max(hi[1], q.z + q.w);
      }
      o.c = [(Q[0].x + Q[Q.length - 1].x) / 2, (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
      o.e3 = [o.L / 2, (hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2];
      return done(
        [o.L / 2, mh, mw],
        5 * (mw + mh) * o.L + 6 * mw * mh,
        Math.min(mw, mh) < 0.4 && !o.plate ? 0 : Math.min(200, 16 + o.L / 2.5),
      );
    }
    default: {
      let z;
      if (s.shape === 'beam') {
        const w = s.w ?? s.size?.[0] ?? 2;
        z = [w, L ?? s.size?.[1] ?? 10, s.h ?? s.size?.[2] ?? w];
      } else z = as3(s.size ?? 10);
      const mn = Math.min(...z);
      o.bevel = (Math.min(s.bevel ?? Math.min(mn * 0.08, 6), mn * 0.45) * (sx + sy + sz)) / 3;
      o.h = z.map((v, i) => (v * S[i]) / 2);
      o.build = buildBox;
      o.type = 'box';
      const [a, b, c] = o.h,
        e = o.h.slice().sort((p, q) => p - q);
      return done(o.h, 8 * (a * b + b * c + c * a), e[2] > 4 ? 20 + e[2] * 1.5 : 0);
    }
  }
}

function splitMatrix(m) {
  const a = [m[0], m[1], m[2]],
    b = [m[4], m[5], m[6]],
    c = [m[8], m[9], m[10]];
  const S = [len(a), len(b), len(c)];
  if (!(Math.min(...S) > 1e-3)) return null;
  const x = a.map((v) => v / S[0]),
    y = b.map((v) => v / S[1]),
    z = c.map((v) => v / S[2]);
  //
  if (dot(cross(x, y), z) < 0.98) return null;
  const zz = norm(cross(x, y));
  return { S, p: [m[12], m[13], m[14]], q: qbasis(x, cross(zz, x), zz) };
}

//
function survey(plan) {
  const scaled = new Map(),
    gated = new Set();
  for (const sh of plan.shots || []) {
    for (const k of Object.keys(sh.effects || {})) gated.add(k);
    for (const [id, keys] of Object.entries(sh.tracks || {})) {
      const vals = (keys || []).filter((k) => k && k.scale != null).map((k) => as3(k.scale));
      if (!vals.length) continue;
      const e = scaled.get(id) || { vals: [], shots: 0 };
      e.vals.push(...vals);
      e.shots++;
      scaled.set(id, e);
    }
  }
  //
  const animates = (n) => {
    const e = scaled.get(String(n.id));
    if (!e) return false;
    const r = as3(n.src?.scale);
    return e.vals.some((v) => v.some((x, i) => Math.abs(x - r[i]) > 0.01 * Math.max(Math.abs(r[i]), 1e-3)));
  };
  return { animates, gated };
}

const ROLE = {
  vessel: { rec: REC.PLATE, age: 0.22, win: 0.6 },
  habitat: { rec: REC.PLATE, age: 0.25, win: 1 },
  berth: { rec: REC.PLATE, age: 0.35, win: 0.35 },
  foundry: { rec: REC.PLATE, age: 0.45, win: 0 },
  other: { rec: REC.PLATE, age: 0.35, win: 0 },
  arm: { rec: 0, age: 0.3, win: 0 },
  craft: { rec: 0, age: 0.25, win: 0 },
  scale: { rec: 0, age: 0.3, win: 0 },
};
const sat = (c) =>
  (Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2])) / Math.max(1e-3, Math.max(c[0], c[1], c[2]));

export function buildRelief(plan, masses, { seed = 1, maxSolids = 12000, quality = 1, keepOut = [] } = {}) {
  plan = plan || {};
  masses = masses || [];
  const zones = cleanZones(keepOut);
  const pal = matcher(plan),
    info = survey(plan),
    skipped = [],
    jobs = [];
  const q1 = clamp(+quality > 0 ? +quality : 1, 0.25, 3);
  const lit = (s) => s.role !== 'melt' && emitOf(s.emit) > 0;
  let placed = 0;
  for (const s of plan.masses || []) if (lit(s)) placed++;
  const winK = placed > 120 ? 0.35 : 1;
  const driven = new Set();
  for (const sh of plan.shots || []) for (const k of Object.keys(sh.tracks || {})) driven.add(k);
  for (let i = 0; i < masses.length; i++) {
    const M = masses[i],
      n = M?.node;
    if (!n) continue;
    const idx = n.index ?? i,
      s = n.src || {},
      moving = !!M.moving;
    const skip = () => skipped.push(idx);
    if ((n.kind && n.kind !== 'mass') || s.role === 'melt' || emitOf(n.emit ?? s.emit) > 0) {
      skip();
      continue;
    }
    let bad = false,
      fam = null,
      root = null,
      hint = null;
    for (let a = n; a; a = a.parent) {
      if (hint == null && a.src?.relief != null) hint = a.src.relief;
      const id = a.id != null ? String(a.id) : null;
      if (id && (info.animates(a) || (!moving && info.gated.has(id)))) bad = true;
      if (!moving && a.src?.shots) bad = true;
      if (fam == null && ((id && driven.has(id)) || a.src?.spin || (a.driven && !a.parent?.driven))) fam = a.index;
      if (a !== n) root = a;
    }
    if (hint === false || hint === 'mesh') bad = true;
    const Mx = M.matrix || n.m || I4(),
      T = bad ? null : splitMatrix(Mx);
    if (!T) {
      skip();
      continue;
    }
    const s0 = (T.S[0] + T.S[1] + T.S[2]) / 3;
    if (moving && T.S.some((v) => Math.abs(v - s0) > 0.01 * s0)) {
      skip();
      continue;
    }
    const S = moving ? [s0, s0, s0] : T.S,
      d = describe(n, S);
    if (!d) {
      skip();
      continue;
    }
    const e = d.ext.slice().sort((a, b) => a - b);
    if (e[1] < 0.02 * Math.max(1, moving ? s0 : 1)) {
      skip();
      continue;
    }
    d.thin = e[0] < 0.5;
    jobs.push({ hint, n, s, idx, d, T, M: Mx, S, s0, moving, e, root, fam: fam ?? (n.parent ? n.parent.index : idx) });
  }
  jobs.sort((a, b) => b.d.area - a.d.area || a.idx - b.idx);
  const space = new Space(jobs);
  space.mark(litPoints(plan, masses, lit));
  //
  for (const j of jobs) {
    const d = j.d;
    if (d.type !== 'hull' || d.plate) continue;
    const mid = d.S[0].x + d.L / 2,
      q = station(d.S, mid),
      w = toWorld(j, [mid, q.y, q.z]);
    for (const o of space.near(j)) {
      const H = o.d;
      if (H.type !== 'hull' || H.plate || H.L < d.L * 3 || H.sleeve) continue;
      const par = dot(j.ax.slice(0, 3), o.ax.slice(0, 3)),
        up = dot(j.ax.slice(3, 6), o.ax.slice(3, 6));
      if (par < 0.99 || up < 0.99) continue;
      const p = toLocal(o, w);
      if (p[0] < H.S[0].x || p[0] > H.S[H.S.length - 1].x) continue;
      const r = station(H.S, p[0]);
      if (
        Math.abs(p[1] - r.y) > r.h * 0.2 ||
        Math.abs(p[2] - r.z) > r.w * 0.2 ||
        q.w < r.w * 0.8 ||
        q.w > r.w * 1.3 ||
        q.h < r.h * 0.8 ||
        q.h > r.h * 1.3
      )
        continue;
      const k = H.k * (Math.min(q.w / r.w, q.h / r.h) < 1.01 ? 1.01 : 1);
      Object.assign(d, planHull(d.S, d.sides, j.s.role, { kind: H.kind, cut: H.cut, k, kh: H.kh }));
      d.base = d.pieces.length;
      d.sleeve = true;
      d.want = 0;
      break;
    }
  }
  //
  const cap = Math.max(0, Math.floor(maxSolids));
  let base = jobs.reduce((t, j) => t + j.d.base, 0);
  if (base > cap * 0.8)
    for (const j of jobs)
      if (j.d.type === 'torus') {
        const N = torusCount(j.d, 22);
        base += N - j.d.base;
        j.d.N = j.d.base = N;
      }
  if (base > cap) {
    let kept = 0;
    const keep = [];
    for (const j of jobs) {
      if (kept + j.d.base <= cap) {
        kept += j.d.base;
        keep.push(j);
      } else skipped.push(j.idx);
    }
    jobs.length = 0;
    for (const j of keep) jobs.push(j);
    base = kept;
  }
  let spare = cap - base,
    left = 0;
  for (const j of jobs) {
    j.d.want = Math.min(j.d.type === 'torus' ? 900 : 320, j.d.want * q1);
    if (j.moving) j.d.want *= 1.2;
    j.d.want = Math.min(j.d.want, 0.5 + j.d.area * 0.25);
    left += j.d.want;
  }
  const st = new Emitter(Math.min(cap, 1 << 16)),
    mv = new Emitter(256),
    moving = [],
    tmp = zones.length ? new Emitter(256) : null;
  for (const j of jobs) {
    const { d, s, n, T, hint } = j;
    const share = Math.min(1, spare / Math.max(1, left));
    left -= d.want;
    //
    const extra = d.want < 1 ? 0 : Math.min(spare, Math.floor(Math.min(d.want, d.want * share * 1.6)));
    const near = zones.length && !j.moving ? zonesNear(zones, j.lo, j.hi) : NONE;
    const E = j.moving ? mv : near.length ? tmp : st,
      from = E.n;
    E.body = 1;
    E.limit = from + d.base + extra;
    const color = n.color || toneOf(plan, s.tone),
      mat = pal.match(color),
      l = lum(color),
      chroma = sat(color);
    const role = ROLE[s.role] ? s.role : 'other',
      R = ROLE[role];
    const h = hashStr(n.id ?? j.idx, (2166136261 ^ Math.imul(seed, 2654435761)) >>> 0),
      r = rng(h & 0xfffff);
    const thick = 2 * (d.type === 'torus' ? Math.min(d.tr, d.ty) : j.e[0]),
      span = 2 * (d.type === 'torus' ? Math.max(d.tr, d.ty) : j.e[1]);
    let pitch =
      typeof s.grid === 'number' && s.grid > 0
        ? clamp(Math.max(s.grid * 2, span / 10), 8, 24)
        : clamp(6 + span * 0.12, 6, 24);
    let rec = R.rec;
    //
    if (role === 'foundry' && l > 0.14 && l < 0.35 && thick > 10 && r() < 0.6) rec = REC.YARD;
    if (chroma > 0.5 && rec) rec = REC.PLATE; //
    if (role === 'arm' && span > 16) rec = REC.PLATE;
    if (role === 'craft' && span > 20) rec = REC.PLATE;
    //
    const bare = s.grid === 0 && role === 'other';
    if (s.grid === 0 && rec) rec = REC.PLATE;
    if (bare) {
      pitch = clamp(span * 0.15, 18, 40);
      rec = 0;
    }
    if ((thick < 2.5 && span < 30) || span < 10) rec = 0;
    if (chroma > 0.5 && thick < 8) rec = 0;
    let exact = 0,
      fixedPitch = 0,
      style;
    if (hint != null && hint !== true) {
      const o = typeof hint === 'object' ? hint : { style: hint, recipe: hint },
        want = o.recipe;
      style = o.style;
      fixedPitch = o.pitch > 0 ? o.pitch : 0;
      if (typeof want === 'number') rec = exact = clamp(want | 0, 0, 8);
      else if (RECIPES[want] !== undefined) rec = exact = RECIPES[want];
      if (fixedPitch) pitch = fixedPitch;
    }
    if (!style && /truss|lattice/i.test(n.id || '')) style = 'truss';
    if (style === 'plain') rec = 0;
    E.age = bare ? 0.6 : R.age;
    E.seed = h;
    E.plain = j.moving;
    const marks = j.marks || NONE;
    const m = {
      mat,
      trim: pal.trim(mat),
      rec,
      pitch,
      fixedPitch,
      exact,
      role,
      r,
      seed: h,
      extra,
      style,
      moving: j.moving,
      marks,
      zoned: false,
      up: qrot([-T.q[0], -T.q[1], -T.q[2], T.q[3]], upOf(j)),
      hidden: (p, sz) => space.buried(j, p, sz),
      bare,
      //
      covered: (pts) =>
        space.near(j).some((o) => o.d.area > d.area) &&
        pts.every((p) => {
          const o = space.buried(j, p, 2, -1.5);
          return o && o.d.area > d.area && o.kept && !o.hollow;
        }),
      win:
        marks.length < 3 &&
        chroma < 0.5 &&
        R.win > 0 &&
        s.grid !== 0 &&
        r() < (role === 'habitat' ? (placed > 120 ? 0.6 : 1) : R.win * winK * (j.moving ? 0.5 : 1))
          ? 1
          : 0,
    };
    const one = d.type !== 'hull' && d.type !== 'torus' && !(d.tx > 1 || d.tz > 1) && space.encloses(j);
    if (one) {
      E.body = 0;
    } else d.build(E, m, d);
    j.kept = !one && (!m.shaped || d.type === 'cyl' || d.type === 'box');
    j.hollow = E.hollow;
    E.hollow = false;
    E.frame();
    if (E === tmp) {
      E.place(0, E.n, T.p, T.q);
      const n0 = st.n;
      if (touches(E, near)) {
        if (m.shaped) {
          E.n = 0;
          E.body = 1;
          m.zoned = true;
          m.r = rng(h & 0xfffff);
          E.seed = h;
          d.build(E, m, d);
          E.frame();
          E.place(0, E.n, T.p, T.q);
        }
        applyZones(E, 0, E.n, E.body, near, st, spare - (E.n - d.base));
      } else applyZones(E, 0, E.n, E.body, NONE, st, 0);
      spare -= st.n - n0 - d.base;
      E.n = 0;
    } else if (j.moving) {
      spare -= Math.max(0, E.n - from - d.base);
      if (Math.abs(j.s0 - 1) > 1e-4) E.place(from, E.n, [0, 0, 0], null, 1 / j.s0);
      if (E.n > from) moving.push({ nodeIndex: j.idx, solids: E.data(from, E.n) });
      E.n = 0;
    } else {
      spare -= E.n - from - d.base;
      E.place(from, E.n, T.p, T.q);
    }
  }
  moving.sort((a, b) => a.nodeIndex - b.nodeIndex);
  skipped.sort((a, b) => a - b);
  const statics = st.data();
  return { statics, count: statics.length / STRIDE, moving, skipped };
}
const NONE = [];
//
function upOf(j) {
  const g = j.root?.rest || j.root?.m;
  if (!g) return [0, 1, 0];
  return norm([g[4], g[5], g[6]]);
}
