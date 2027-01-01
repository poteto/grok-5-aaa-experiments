import * as C from '../../sprays/top-core.js';
import { wood, taper, clump, tuft, strand, tress, leafArea, settle } from './grow.js';
import { ribP, pathAt } from './space.js';
import { WING, inWing, wingSupport, wingPost, under, roofN } from './wing.js';
const {
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  norm,
  mix3,
  clamp,
  mix,
  ss,
  dist,
  noise,
  noise3,
  resample,
  plen,
  TAU,
  GOLD,
  UP,
  at,
  tan,
  jit,
  march,
  spray,
  stem,
  leavesOn,
  R,
  ringP,
  ringN,
  ringT,
  domeP,
} = C;
const rad = (d) => (d * Math.PI) / 180;

function guide(fn, len, step = 0.2) {
  const n = clamp(Math.ceil(len / step), 4, 400),
    S = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n,
      [p, o] = fn(u);
    S.push({ p, o: norm(o), u });
  }
  let L = 0;
  S[0].l = 0;
  for (let i = 0; i <= n; i++) {
    if (i) {
      L += dist(S[i].p, S[i - 1].p);
      S[i].l = L;
    }
    const t = norm(sub(S[Math.min(n, i + 1)].p, S[Math.max(0, i - 1)].p));
    let s = cross(t, S[i].o);
    if (Math.hypot(...s) < 0.05) s = C.anyPerp(t);
    S[i].t = t;
    S[i].s = norm(s);
  }
  const g = {
    S,
    L,
    get(u) {
      const f = clamp(u) * n,
        i = Math.min(n - 1, f | 0),
        w = f - i,
        a = S[i],
        b = S[i + 1];
      return { p: mix3(a.p, b.p, w), o: norm(mix3(a.o, b.o, w)), t: a.t, s: a.s };
    },
  };
  return g;
}
const LEVEL = { girder: C.GB + 0.18, deck: R.y, rail: C.RAIL, mid: R.y + 0.45, upper: R.yU - 0.15, under: C.GB };
const ringLen = (a, b, k) => (Math.abs(b - a) * (mix(R.ai, R.a, k) + mix(R.bi, R.b, k))) / 2;

function nearestCol(q, list) {
  let b = 0,
    bd = 1e9;
  list.forEach((t, i) => {
    let d;
    if (typeof q === 'number') d = Math.abs(Math.atan2(Math.sin(t - rad(q)), Math.cos(t - rad(q))));
    else {
      const p = ringP(t, 0);
      d = Math.hypot(p[0] - q[0], p[2] - q[q.length - 1]);
    }
    if (d < bd) {
      bd = d;
      b = i;
    }
  });
  return b;
}
const pickAng = (spec, list) =>
  spec.i != null
    ? list[spec.i]
    : spec.deg != null
      ? list[nearestCol(spec.deg, list)]
      : spec.at
        ? list[nearestCol(spec.at, list)]
        : list[0];

const WING_ON = [
  'rafter',
  'purlin',
  'eave',
  'plate',
  'cornice',
  'wall',
  'arch',
  'threshold',
  'hanger',
  'wing',
  'ceiling',
];

export function wingish(s) {
  if (s.wing != null) return !!s.wing;
  if (WING_ON.includes(s.on)) return true;
  const z = Array.isArray(s.z)
    ? s.z[0]
    : (s.z ?? (s.pos || s.at)?.[(s.pos || s.at).length - 1] ?? s.path?.[0]?.[s.path[0].length - 1]);
  return (z != null && inWing(z)) || (s.bay != null && s.on !== 'ring');
}
export function supports(T, s) {
  const wing = wingish(s);
  const on = s.on || (s.path ? 'path' : wing ? 'rafter' : 'ring');
  const out = [];
  if (wing && (on === 'column' || on === 'post')) {
    const q = s.pos
      ? {
          x: s.pos[0],
          z: s.pos[s.pos.length - 1],
          r: 0.08,
          y0: T.W.ground(s.pos[0], s.pos[s.pos.length - 1]),
          y1: WING.roof(s.pos[0]) - 0.3,
          face: Math.atan2(0, WING.cx - s.pos[0]),
        }
      : wingPost(s);
    const y0 = s.y?.[0] ?? q.y0,
      y1 = s.y?.[1] ?? q.y1,
      face = s.face != null ? rad(s.face) : q.face;
    if (y1 - y0 < 0.3) return out;
    out.push(
      Object.assign(
        guide(
          (u) => [
            [q.x, mix(y0, y1, u), q.z],
            [Math.cos(face), 0, Math.sin(face)],
          ],
          y1 - y0,
        ),
        {
          kind: 'column',
          band: 0.25,
          cx: q.x,
          cz: q.z,
          rr: s.radius ?? q.r,
          y0,
          y1,
          fa: face,
          wing: true,
          wrap: q.wall ? 2.6 : 3.5,
        },
      ),
    );
  } else if (wing && on !== 'path') {
    const w = wingSupport(s, on) || wingSupport(s, 'rafter');
    const { fn, len, ...rest } = w;
    out.push(Object.assign(guide(fn, Math.max(0.3, len), 0.15), rest, { wing: true }));
  } else if (on === 'ring' || on === 'upper') {
    const [a, b] = (s.arc || [180, 270]).map(rad),
      sides = s.side === 'both' ? ['inner', 'outer'] : [s.side || (on === 'upper' ? 'inner' : 'inner')];
    for (const side of sides) {
      const up = on === 'upper' || s.level === 'upper';
      const k = up ? 1 : side === 'outer' ? 1 : side === 'under' ? 0.5 : 0,
        sg = side === 'outer' ? 1 : -1;
      const y = s.y ?? LEVEL[s.level || (up ? 'upper' : 'mid')];
      const off = sg * (k ? 0.22 : 0.14);
      if (side === 'under') {
        out.push(
          Object.assign(
            guide((u) => [ringP(mix(a, b, u), C.GB - 0.05, 0.5), [0, -1, 0]], ringLen(a, b, 0.5)),
            { kind: 'under', band: 0.4 },
          ),
        );
        continue;
      }
      const g = guide(
        (u) => {
          const t = mix(a, b, u);
          return [ringP(t, y, k, off), scale(ringN(t), sg)];
        },
        ringLen(a, b, k),
      );
      Object.assign(g, {
        kind: up ? 'upper' : 'ring',
        band: up ? 0.45 : s.level && s.level !== 'mid' ? 0.5 : 0.8,
        face: (u, dy, o = 0) => {
          const t = mix(a, b, u),
            yy = y + dy;
          const pr = !up && yy < R.y + 0.05 && yy > R.y - 0.15 ? (k ? 0.22 : 0.13) : k ? 0.1 : 0.08;
          return ringP(t, yy, k, sg * (pr + o));
        },
        y,
        lo: up ? C.UB - 0.6 - y : C.GB - y,
        hi: up ? R.yU - y : C.RAIL - y,
      });
      out.push(g);
    }
  } else if (on === 'column' || on === 'post') {
    const post = on === 'post';
    let x, z, rr;
    if (s.pos) {
      [x, z] = [s.pos[0], s.pos[s.pos.length - 1]];
      rr = s.radius ?? 0.1;
    } else {
      const t = pickAng(s, post ? R.up : R.ang);
      [x, , z] = ringP(t, 0);
      rr = post ? 0.07 : 0.1;
    }
    const y0 = s.y?.[0] ?? (post ? R.y : T.W.ground(x, z)),
      y1 = s.y?.[1] ?? (post ? C.UB : C.GB);
    if (y1 - y0 < 0.3) return out;
    const face = s.face != null ? rad(s.face) : Math.atan2(R.cz - z, R.cx - x);
    const g = guide(
      (u) => [
        [x, mix(y0, y1, u), z],
        [Math.cos(face), 0, Math.sin(face)],
      ],
      y1 - y0,
    );
    out.push(Object.assign(g, { kind: 'column', band: 0.3, cx: x, cz: z, rr, y0, y1, fa: face }));
  } else if (on === 'rib' || on === 'dome') {
    const t = pickAng(s, R.up),
      [u0, u1] = s.u || [0, 0.4];
    const g = guide(
      (u) => {
        const v = mix(u0, u1, u),
          p = domeP(t, v, -C.domeDepth(v) - 0.04);
        return [p, norm([(R.cx - p[0]) * 0.15, -1, (R.cz - p[2]) * 0.1])];
      },
      (u1 - u0) * 5,
    );
    out.push(Object.assign(g, { kind: 'rib', band: 0.6, ang: t, u0, u1 }));
  } else if (on === 'hoop') {
    const [a, b] = (s.arc || [180, 270]).map(rad),
      v = s.v ?? 0.4;
    out.push(
      Object.assign(
        guide((u) => [domeP(mix(a, b, u), v, -0.08), [0, -1, 0]], ringLen(a, b, 1) * 0.85),
        { kind: 'rib', band: 0.5 },
      ),
    );
  } else if (on === 'roof') {
    const z = s.z ?? 0,
      [x0, x1] = s.x || [-5, 0];
    out.push(
      Object.assign(
        guide(
          (u) => {
            const x = mix(x0, x1, u),
              p = ribP(x, z, 0.04),
              q = ribP(x, z, 1);
            return [p, sub(q, p)];
          },
          Math.abs(x1 - x0) * 1.3,
        ),
        { kind: 'rib', band: 0.6 },
      ),
    );
  } else if (on === 'path' || s.path) {
    let pts = s.path.map((p) => (wing ? holdIn(p) : p.slice()));
    if (s.sag && pts.length === 2) {
      const m = mix3(pts[0], pts[1], 0.5);
      m[1] -= s.sag * 2;
      pts = C.arc(pts[0], m, pts[1], 12);
    }
    const f = C.spline(pts),
      L = plen(pts),
      o = s.out;
    const wo = (p) => (WING.roof(p[0]) - p[1] < 0.7 ? roofN(p[0]) : [WING.cx - p[0] || 0.1, 0.1, 0]);
    out.push(
      Object.assign(
        guide((u) => {
          const p = f(u);
          return [p, o || (wing ? wo(p) : [R.cx - p[0], 0.2, R.cz - p[2]])];
        }, L),
        { kind: s.kind || 'path', band: s.band ?? 0.4, wing },
      ),
    );
  }
  return out;
}

function holdIn(p) {
  const x = clamp(p[0], WING.x0 + 0.3, WING.x1 - 0.15),
    z = clamp(p[p.length - 1], WING.z0 + 0.25, WING.z1 - 0.15),
    top = WING.roof(x) - 0.2;
  return [x, p.length === 2 ? top - 0.1 : Math.min(p[1], top), z];
}

const wingLow = (W, x, y, z, bed, walk) => {
  const g = W.gfast(x, z);
  return Math.min(y - g - bed, Math.max(y - g - walk, pathAt(x, z) - 0.05));
};

function runner(T, g, u0, u1, sp, r0, r1, o = {}) {
  const r = T.rng,
    len = Math.abs(u1 - u0) * g.L,
    n = clamp(Math.round(len / 0.18), 4, 120),
    sd = r() * 50,
    pts = [],
    amp = o.amp ?? 0.15,
    bias = o.bias ?? 0;
  for (let i = 0; i <= n; i++) {
    const v = i / n,
      u = mix(u0, u1, v),
      q = g.get(u),
      w = bias + (noise(v * len * 0.9, sd) - 0.5) * 2 * amp + (noise(v * len * 3, sd + 5) - 0.5) * 0.05;
    let p;
    if (g.kind === 'column') {
      let a = (o.a0 ?? g.fa) + (o.turns ?? 1) * TAU * v + w * 3;
      if (g.wrap < 3) a = g.fa + Math.sin((o.a0 ?? 0) + (o.turns ?? 1) * TAU * v) * 1.3 + w * 2;
      const d = g.rr + r0 * 0.6 + (o.tight ? 0.0 : 0.01);
      p = [g.cx + Math.cos(a) * d, q.p[1], g.cz + Math.sin(a) * d];
    } else if (g.face) p = g.face(u, clamp(w, g.lo, g.hi), o.lift ?? 0);
    else p = madd(madd(q.p, q.s, w), q.o, 0.02 + (o.lift ?? 0));
    if (T.W.evC(...p) < 0 && i > 0) {
      if (pts.length > 2) break;
      else continue;
    }
    pts.push(p);
  }
  if (pts.length < 2) return null;
  wood(T, pts, r0, r1, sp, r0 > 0.02 ? 6 : 4, { ao: 0.8, col: o.col });
  return pts;
}

function masses(T, g, s) {
  const r = T.rng;
  if (s.masses)
    return s.masses.map((m) =>
      Array.isArray(m)
        ? { u: m[0], w: (m[1] ?? 1.5) / 2 / g.L, s: m[2] ?? 1, turn: m[3] }
        : { u: m.at ?? m.u, w: (m.w ?? 1.5) / 2 / g.L, s: m.s ?? 1 },
    );
  const size = s.mass ?? 1.8,
    cover = s.cover ?? 0.6,
    n = Math.max(1, Math.round((g.L * cover) / size)),
    out = [];
  for (let i = 0; i < n; i++) {
    const w = size * (0.6 + 0.8 * r());
    out.push({ u: clamp((i + 0.2 + 0.6 * r()) / n, 0.05, 0.95), w: w / 2 / g.L, s: 0.7 + 0.6 * r() });
  }
  return out;
}

export function climber(T, spec) {
  const W = T.W,
    r = (T.rng = C.makeRng(spec.seed ?? 101 + T.count * 31));
  const sp = { ...(T.SP[spec.sp || 'vine'] || T.SP.vine), ...(spec.leaf || {}) };
  if (spec.size) sp.L *= spec.size;
  if (spec.bloom != null) sp.bloom = spec.bloom;
  const hs = T.SP[spec.hangSp || 'trail'];
  const floor = spec.floor ?? 1.2;
  const free0 = (x, y, z) => Math.min(W.vine(x, y, z), y - W.gfast(x, z) - floor);
  const hang0 = (x, y, z) => Math.min(W.vine(x, y, z), y - W.gfast(x, z) - (spec.hangFloor ?? 2.0));
  const freeW = (x, y, z) =>
    Math.min(W.vine(x, y, z), spec.floor != null ? y - W.gfast(x, z) - floor : wingLow(W, x, y, z, 0.6, 1.9));
  const hangW = (x, y, z) =>
    Math.min(
      W.vine(x, y, z),
      spec.hangFloor != null ? y - W.gfast(x, z) - spec.hangFloor : wingLow(W, x, y, z, 1.0, 2.0),
    );
  const list = spec.along || [spec];
  const held = [];
  const c00 = T.K.count,
    dens = (spec.dens ?? 1) * T.dens;
  for (const s0 of list) {
    const s = { ...spec, ...s0 };
    delete s.along;
    for (const g of supports(T, s)) {
      const free = g.wing ? freeW : free0,
        hang = g.wing ? hangW : hang0,
        depth = s.depth ?? (g.wing ? (g.kind === 'wall' ? 0.25 : 0.35) : 0.55),
        sc = g.wing ? 0.75 : 1,
        hug = g.kind === 'wall';
      T.free = free;
      const M = masses(T, g, s),
        col = g.kind === 'column',
        fr = col ? (x, y, z) => Math.min(W.vine(x, y, z), y - g.y0 - (g.wing ? 0.1 : 0.3)) : free;
      const nr = s.stems ?? (col ? 3 : 2),
        th = s.thick ?? (col ? 0.022 : 0.016);
      if (s.link) {
        g.stemCol = s.stemCol;
        g.bare = !!s.heavy;
        link(T, g, held, sp, th, col);
      }
      held.push(g);
      const heavy = col && !!s.heavy;
      for (let i = 0; i < nr; i++) {
        const e = i ? 0.6 + 0.4 * r() : 1;
        runner(T, g, 0, e, sp, th * (i ? 0.7 : 1), th * (heavy ? 0.5 : 0.35), {
          amp: col ? 0.2 : g.band * 0.5,
          bias: (i - (nr - 1) / 2) * g.band * 0.4,
          a0: g.fa + i * (heavy ? 0.45 : 1.9),
          turns: (i === 1 && !heavy ? -0.7 : 0.9) * (g.L / 4) * (0.7 + 0.6 * r()) * (s.twist ?? 1),
          tight: !!s.link,
          col: s.stemCol,
        });
      }
      for (let i = 0; i < g.S.length; i += 3)
        T.anchors.push({
          p: madd(g.S[i].p, g.S[i].o, col ? g.rr + 0.05 : 0.05),
          r: 0.01,
          sp,
          free: fr,
          lvl: 2,
          o: g.S[i].o,
        });
      const sparse = Math.round(g.L * (s.sparse ?? 1.5));
      for (let i = 0; i < sparse; i++) {
        const u = r(),
          q = g.get(u);
        let p = q.p,
          o = q.o;
        if (col) {
          const a = g.fa + (r() - 0.5) * (g.wrap ?? 4);
          o = [Math.cos(a), 0, Math.sin(a)];
          p = [g.cx + o[0] * (g.rr + 0.03), p[1], g.cz + o[2] * (g.rr + 0.03)];
        } else if (g.face) p = g.face(u, mix(g.lo, g.hi, r()));
        tuft(
          T,
          g.wing && !col ? madd(p, o, 0.05) : p,
          jit(r, add(o, scale(q.t, 0.6)), 1),
          (0.3 + 0.25 * r()) * sc,
          sp,
          { free: fr, up: norm(add(o, [0, 0.6, 0])), kids: 0.5, k: 0.85, tone: 0.45 + r() * 0.15 },
        );
      }
      for (const m of M) {
        if (heavy) {
          columnMass(T, g, m, s, sp, hs, fr, dens);
          continue;
        }
        const half = m.w * g.L,
          band = (s.band ?? g.band) * (0.7 + 0.4 * m.s),
          dep = depth * m.s * (col ? 0.7 : 1);
        const area = (col ? 2 * half * 1.3 : 4 * half * band) + 0.3,
          bud = (s.budget ? s.budget / M.length : (area * (s.lai ?? 2.6)) / leafArea(sp)) * dens * m.s;
        for (let i = 0; i < 3; i++)
          runner(T, g, clamp(m.u - m.w), clamp(m.u + m.w), sp, Math.min(th, 0.02) * 0.6, Math.min(th, 0.02) * 0.25, {
            col: s.stemCol,
            amp: band * 0.8,
            bias: (r() - 0.5) * band,
            a0: r() * TAU,
            turns: 0.6,
            lift: 0.03 + 0.08 * r(),
          });
        const nsub = clamp(Math.round((half * 2) / 0.7), 1, 6),
          tone0 = (s.tone ?? 0.44) + (r() - 0.5) * 0.14;
        const skew = (r() - 0.5) * 0.6;
        for (let j = 0; j < nsub; j++) {
          const v = nsub === 1 ? 0 : mix(-0.75, 0.75, (j + 0.2 + 0.6 * r()) / nsub),
            prof = Math.max(0.35, 1 - Math.abs(v - skew * 0.4) ** 1.5);
          const u = clamp(m.u + v * m.w),
            q = g.get(u);
          let p,
            o = q.o;
          const across = (r() - 0.5) * 1.6 * band * prof;
          if (col) {
            const a = g.fa + (r() - 0.5) * (s.wrap ?? g.wrap ?? 3.5);
            o = [Math.cos(a), 0.1, Math.sin(a)];
            p = [g.cx + o[0] * (g.rr + 0.03), q.p[1], g.cz + o[2] * (g.rr + 0.03)];
          } else if (g.face) p = g.face(u, clamp(across, g.lo - 0.1, g.hi + 0.1));
          else p = madd(q.p, q.s, across * 0.4);
          const sz =
            clamp(((half * 2) / nsub) * 0.75, 0.3, 0.9) * (0.7 + 0.4 * prof) * (g.wing ? 0.85 : 1) * (s.scale ?? 1);
          const c = madd(p, o, dep * 0.55 * prof + 0.05);
          if (g.kind === 'rib' || g.kind === 'under') c[1] -= 0.1;
          let p0 = p;
          if (g.wing) {
            p0 = col ? madd(p, o, 0.06) : madd(p, o, 0.08);
            if (fr(...p0) < 0) p0 = settle(fr, p0, 0.05, 4, 0.1);
          }
          const sw = W.shadeW(...c);
          const ax = Math.abs(q.t[0]),
            ay = Math.abs(q.t[1]),
            az = Math.abs(q.t[2]),
            along = sz * 1.15,
            acr = Math.max(0.3, band * 0.75 * prof + 0.15),
            dp = dep * 0.8 + 0.15;
          const e = [0, 1, 2].map(
            (i) => Math.abs(q.t[i]) * along + Math.abs(q.s[i]) * acr + Math.abs(o[i]) * dp + 0.08,
          );
          if (col) {
            e[0] = e[2] = (dp + 0.25) * (s.girth ?? 1);
            e[1] = along * 1.1;
          }
          clump(T, p0, c, e, sp, (bud / nsub) * (0.6 + 0.6 * prof) * (1 + sw * 0.6), {
            free: fr,
            out: o,
            shade: s.shade,
            tone: tone0 + (r() - 0.5) * 0.12,
            wk: 0.5,
            occ: (s.occ ?? 8) + 4 * sw,
            gap: s.gap ?? 0.25,
            len: (s.len ?? 0.9) * sc,
            dens: 1 + 0.3 * sw,
          });
        }
        const nd = Math.round((s.drop ?? 1) > 0 ? (s.spill ?? 3) * m.s * Math.min(2, half + 0.4) * (col ? 0.4 : 1) : 0);
        const falls = nd > 0 ? Math.max(1, Math.round(nd / 5)) : 0,
          D0 = s.drop ?? (g.wing ? 0.8 : 1.1);
        for (let j = 0; j < falls; j++) {
          const v = (falls === 1 ? r() - 0.5 : mix(-0.6, 0.6, (j + r()) / falls)) * 1.0,
            u = clamp(m.u + v * m.w),
            q = g.get(u);
          let p = g.face
              ? g.face(u, hug ? 0 : mix(g.lo, g.hi * 0.6, 0.3), 0.1 + dep * 0.3)
              : madd(q.p, q.o, 0.12 + dep * 0.3),
            o = q.o;
          if (col) {
            const a = g.fa + (r() - 0.5) * 2.4;
            o = [Math.cos(a), 0, Math.sin(a)];
            p = [g.cx + o[0] * (g.rr + 0.12), q.p[1], g.cz + o[2] * (g.rr + 0.12)];
          }
          const oh = Math.hypot(o[0], o[2]) > 0.3 ? norm([o[0], 0, o[2]]) : norm([q.s[0] + 0.01, 0, q.s[2]]);
          const n = Math.max(2, Math.round(nd / falls) + 1),
            wdt = Math.min(0.35, 0.06 * n + 0.08) / g.L;
          tress(T, p, oh, 0.3 + D0 * (0.7 + 0.5 * r()), n, r() < 0.6 ? hs : { ...sp, arr: 'spiral', droop: 0.7 }, {
            free: col ? fr : hang,
            reach: 0.12,
            tone: tone0,
            w: 0.15,
            shade: s.shade,
            at: col
              ? null
              : (w) => {
                  const uu = clamp(u + w * wdt),
                    qq = g.get(uu);
                  return g.face
                    ? g.face(uu, hug ? 0 : mix(g.lo, g.hi * 0.6, 0.3), 0.1 + dep * (0.2 + 0.3 * r()))
                    : madd(qq.p, qq.o, 0.12 + dep * 0.3 * r());
                },
          });
        }
      }
      if (g.ang != null)
        for (let i = 0; i < (s.festoons ?? 0); i++) {
          const v = mix(g.u0, g.u1, 0.15 + 0.7 * r()),
            t2 = g.ang + (r.sign() * Math.PI) / 6,
            v2 = clamp(v + (r() - 0.5) * 0.3, 0.05, 0.95);
          festoon(T, domeP(g.ang, v, -C.domeDepth(v)), domeP(t2, v2, -C.domeDepth(v2)), 0.5 + 0.9 * r(), sp, hs, free);
        }
      if (g.next && typeof s.festoons === 'number')
        for (let i = 0; i < s.festoons; i++) {
          const [A, B] = g.next(0.15 + (0.7 * (i + r())) / s.festoons, i);
          festoon(T, A, B, 0.3 + 0.3 * r(), sp, hs, free);
        }
    }
  }
  return T.K.count - c00;
}

function columnMass(T, g, m, s, sp, hs, free, dens) {
  const r = T.rng,
    H = m.w * 2 * g.L,
    yc = mix(g.y0, g.y1, m.u),
    a0 = g.fa + rad(m.turn ?? (r() - 0.5) * 50);
  const R0 = (0.42 + 0.22 * H) * (s.girth ?? 1) * (0.75 + 0.25 * m.s),
    wrap = s.wrap ?? 2.6,
    tone = (s.tone ?? 0.4) + (r() - 0.5) * 0.06,
    shade = s.shade ?? 1;
  const on = (a, y, d) => [g.cx + Math.cos(a) * d, y, g.cz + Math.sin(a) * d];
  const prof = (v) =>
    v > 0.65
      ? Math.sqrt(Math.max(0, 1 - ((v - 0.65) / 0.42) ** 2))
      : 0.25 + 0.75 * Math.pow(Math.max(0, v / 0.65), 0.8);
  const sd = r() * 30,
    lump = (a, v) => 0.7 + 0.6 * noise(a * 1.3 + sd, v * 2.2, 21);
  const budget = (((s.heavyLai ?? 5) * H * R0 * 2.2) / leafArea(sp)) * dens * m.s;
  for (let i = 0; i < 4; i++) {
    const a = a0 + (r() - 0.5) * wrap * 0.8,
      pts = [];
    for (let j = 0; j <= 8; j++) {
      const v = j / 8;
      pts.push(on(a + v * 1.2 * (i & 1 ? 1 : -1), yc + (v - 0.5) * H, g.rr + 0.02 + R0 * 0.3 * Math.sin(v * Math.PI)));
    }
    wood(T, pts, 0.012, 0.005, sp, 4, { col: s.stemCol, ao: 0.75 });
  }
  const c0 = T.K.count,
    lim = s.reach ? (x, y, z) => Math.min(free(x, y, z), s.reach - Math.hypot(x - g.cx, z - g.cz)) : free;
  for (let i = 0; i < 400 && T.K.count - c0 < budget; i++) {
    const v = 0.08 + 0.92 * Math.pow(r(), 0.8),
      off = (r() + r() - 1) * wrap * 0.6,
      a = a0 + off,
      side = Math.cos(clamp(off / (wrap * 0.7), -1, 1) * 1.3);
    const rad2 = R0 * prof(v) * (0.45 + 0.55 * side) * lump(a, v),
      y = yc + (v - 0.5) * H;
    const depthK = 0.35 + 0.65 * Math.sqrt(r()),
      o = [Math.cos(a), 0, Math.sin(a)];
    const len = clamp(rad2 * 1.1, 0.22, 0.6) * (0.8 + 0.4 * r());
    const p = on(a, y + 0.15, g.rr + 0.02 + Math.max(0, rad2 * depthK - len * 0.5));
    const d = norm([o[0] + (r() - 0.5) * 0.7, (v > 0.7 ? 0.7 : 0.25) + (r() - 0.5) * 0.6, o[2] + (r() - 0.5) * 0.7]);
    tuft(T, p, d, len, sp, {
      free: lim,
      up: jit(r, [o[0], 0.7, o[2]], 0.6),
      tone: tone + 0.1 * (v - 0.5) + (r() - 0.5) * 0.06,
      shade: shade * mix(0.7, 1, depthK),
      k: (0.95 + 0.2 * r()) * mix(1.1, 0.9, v),
      g: 0.5 + 0.5 * r(),
      kids: 0.9,
      dens: 1.25,
    });
  }
  T.mark(c0);
  const nd = Math.round((s.trails ?? 4) * m.s);
  if (nd > 0 && (s.drop ?? 1) > 0) {
    const o = [Math.cos(a0), 0, Math.sin(a0)],
      p = on(a0, yc - H * 0.2, g.rr + R0 * 0.45);
    tress(T, p, o, (s.drop ?? 0.7) * (0.8 + 0.4 * r()), nd, s.hangSp ? hs : { ...sp, arr: 'spiral', droop: 0.7 }, {
      free: lim,
      reach: 0.08,
      tone,
      w: 0.2,
      k: 1.05,
      side: 0.15,
      shade,
      at: (w) => on(a0 + w * 0.7, yc - H * (0.1 + 0.2 * r()), g.rr + R0 * (0.3 + 0.25 * r())),
    });
  }
}

function link(T, g, held, sp, th, col) {
  const r = T.rng;
  if (col && !g.wing && g.y0 < T.W.ground(g.cx, g.cz) + 0.4)
    for (let i = 0; i < 4; i++) {
      const a = g.fa + (r() - 0.5) * 4,
        d = g.rr + 0.15 + 0.25 * r(),
        c = Math.cos(a),
        s = Math.sin(a),
        gy = T.W.ground(g.cx + c * d, g.cz + s * d);
      const pts = [
        [g.cx + c * d, gy - 0.12, g.cz + s * d],
        [g.cx + c * (d * 0.8), gy + 0.08, g.cz + s * (d * 0.8)],
        [g.cx + c * (g.rr + 0.06), gy + 0.3, g.cz + s * (g.rr + 0.06)],
        [g.cx + c * (g.rr + 0.02), gy + 0.6, g.cz + s * (g.rr + 0.02)],
      ];
      wood(T, resample(pts, 8), th * (1.3 - i * 0.15), th * 0.8, sp, 6, { ao: 0.85, col: g.stemCol });
    }
  let best = null,
    bd = 3.2;
  for (const h of held)
    for (let i = 0; i < h.S.length; i += 2)
      for (let j = 0; j < g.S.length; j += 2) {
        const d = dist(h.S[i].p, g.S[j].p);
        if (d < bd) {
          bd = d;
          best = [h, h.S[i], g.S[j]];
        }
      }
  if (!best || bd < 0.08) return;
  const [h, A, B] = best,
    off = (q, G) => (G.kind === 'column' ? q.p : madd(q.p, q.o, 0.02));
  let a = off(A, h),
    b = off(B, g);
  if (h.kind === 'column') {
    const d = norm([b[0] - a[0] + 1e-3, 0, b[2] - a[2]]);
    a = madd(a, d, h.rr + 0.02);
  }
  if (col) {
    const d = norm([a[0] - b[0] + 1e-3, 0, a[2] - b[2]]);
    b = madd(b, d, g.rr + 0.02);
  }
  for (let i = 0; i < 2; i++) {
    const j = [(r() - 0.5) * 0.08, (r() - 0.5) * 0.08, (r() - 0.5) * 0.08];
    const m =
      Math.abs(a[1] - b[1]) > 0.3 && h.kind === 'column'
        ? [b[0], Math.min(a[1], C.GB - 0.05), b[2]]
        : madd(mix3(a, b, 0.5), [0, -1, 0], 0.15 * bd + 0.05);
    const pts = C.arc(add(a, j), add(m, j), add(b, j), 10);
    wood(T, pts, th * (i ? 0.6 : 0.9), th * (i ? 0.5 : 0.75), sp, 5, { ao: 0.85, col: g.stemCol });
    if (!i && bd > 0.5 && !g.bare)
      for (let k = 2; k < 10; k += 3)
        tuft(T, pts[k], jit(r, [0, -0.3, 0.01], 1.6), 0.3, sp, { free: T.W.vine, kids: 0.5, tone: 0.42 });
  }
}

export function festoon(T, A, B, sag, sp, hs, free, o = {}) {
  const r = T.rng,
    M = mix3(A, B, 0.4 + 0.2 * r());
  M[1] -= sag * 2;
  const pts = C.arc(A, M, B, 16);
  if (pts.some((p) => T.W.evC(...p) < 0)) return;
  wood(T, pts, o.r ?? 0.01, (o.r ?? 0.01) * 0.8, sp, 5);
  const tw = pts.map((p, i) => [
    p[0] + 0.015 * Math.cos(i * 1.7),
    p[1] + 0.015 * Math.sin(i * 1.7),
    p[2] + 0.015 * Math.sin(i * 1.3),
  ]);
  wood(T, tw, 0.006, 0.005, sp, 4);
  const c = 0.2 + 0.6 * r(),
    n = Math.round(plen(pts) * 5 * (o.leafy ?? 1));
  for (let i = 0; i < n; i++) {
    const t = r(),
      w = 0.15 + Math.exp(-((t - c) ** 2) / 0.04);
    if (r() > w) continue;
    const p = at(pts, t),
      a = r() * TAU;
    if (r() < 0.5)
      tuft(T, p, norm([Math.cos(a), -0.2, Math.sin(a)]), 0.3 + 0.3 * r(), sp.kids ? sp : hs, {
        free,
        kids: 0.6,
        tone: 0.45,
      });
    else strand(T, p, [Math.cos(a) * 0.5, -0.8, Math.sin(a) * 0.5], 0.3 + 0.8 * r() * w, hs, { free, reach: 0.2 });
  }
}

function liana(T, p, out, L, sp, hs, o) {
  const r = T.rng,
    n = clamp(Math.round(L / 0.25), 6, 24),
    ph = r() * 6,
    amp = 0.05 + 0.12 * r(),
    pts = [p],
    drift = [(r() - 0.5) * 0.3, (r() - 0.5) * 0.3];
  if (o.to) {
    const to = o.to,
      bow = 0.12 + 0.15 * r();
    for (let i = 1; i <= n; i++) {
      const u = i / n,
        e = Math.sin(u * Math.PI),
        w = 0.35 * u + 0.65 * u * u;
      const q = [
        mix(p[0], to[0], w) + out[0] * bow * e + Math.sin(u * 5 + ph) * amp * e,
        mix(p[1], to[1] - 0.1, u),
        mix(p[2], to[2], w) + out[2] * bow * e + Math.cos(u * 4 + ph) * amp * e,
      ];
      if (o.free(...q) < 0 && u < 0.9) return;
      pts.push(q);
    }
  } else
    for (let i = 1; i <= n; i++) {
      const u = i / n,
        e = 1 - Math.exp(-u * L * 3);
      const q = [
        p[0] + out[0] * 0.18 * e + Math.sin(u * 5 + ph) * amp * u + drift[0] * u,
        p[1] - L * u,
        p[2] + out[2] * 0.18 * e + Math.cos(u * 4 + ph) * amp * u + drift[1] * u,
      ];
      if (o.free(...q) < 0) break;
      pts.push(q);
    }
  if (pts.length < 4) return;
  const rr = o.r ?? 0.012 + 0.014 * r();
  wood(T, pts, rr, rr * 0.6, sp, 6, { col: [0.1, 0.085, 0.068], style: 0 });
  const tw = 5 + r() * 6;
  for (let k = 0; k < 2; k++)
    wood(
      T,
      pts.map((q, i) => {
        const a = (i / n) * tw * 3 + k * 3 + ph;
        return [q[0] + Math.cos(a) * rr * 1.1, q[1], q[2] + Math.sin(a) * rr * 1.1];
      }),
      rr * 0.55,
      rr * 0.3,
      sp,
      4,
      { col: [0.085, 0.07, 0.055], style: 0 },
    );
  const leafy = o.leafy ?? 0.5,
    c = r() * 0.6;
  for (let i = 0; i < pts.length - 1; i++) {
    const u = i / (pts.length - 1);
    if (r() > leafy * ((o.to ? 0.6 : 0.3) + 1.4 * Math.exp(-((u - c) ** 2) / 0.05))) continue;
    const a = r() * TAU;
    tuft(T, pts[i], norm([Math.cos(a), -0.5, Math.sin(a)]), 0.25 + 0.3 * r(), hs, {
      free: o.free,
      kids: 0.6,
      tone: 0.42 + r() * 0.1,
      g: 1.5,
    });
  }
}

export function curtain(T, spec) {
  const W = T.W,
    r = (T.rng = C.makeRng(spec.seed ?? 707 + T.count * 13));
  const hs = { ...(T.SP[spec.sp || 'trail'] || T.SP.trail), ...(spec.leaf || {}) };
  if (spec.size) hs.L *= spec.size;
  const hs2 = T.SP[spec.sp2 || 'bead'] || hs,
    vs = T.SP[spec.knotSp || 'vine'] || T.SP.vine;
  const onTree = spec.tree != null || spec.on === 'limbs';
  const wing = onTree
    ? inWing((T.trees.find((t) => t.id === spec.tree)?.root || spec.near || [0, 0, 0])[2])
    : wingish(spec);
  const floor = spec.floor ?? 2.0,
    drop = spec.drop ?? (wing ? 1.2 : 1.8);
  const free =
    wing && spec.floor == null
      ? (x, y, z) => Math.min(W.vine(x, y, z), wingLow(W, x, y, z, 1.0, 2.0))
      : (x, y, z) => Math.min(W.vine(x, y, z), y - W.gfast(x, z) - floor);
  T.free = free;
  const c00 = T.K.count;
  let hold, len;
  if (onTree) {
    const tr = T.trees.filter((t) => spec.tree == null || t.id === spec.tree);
    let ls = tr.flatMap((t) => t.limbs).filter((l) => l.L > 0.8);
    if (spec.near) ls = ls.filter((l) => l.pts.some((p) => dist(p, spec.near) < (spec.within ?? 2)));
    if (!ls.length) return 0;
    const picks = ls.map((l) => l);
    len = spec.len ?? Math.min(8, ls.reduce((s, l) => s + l.L, 0) * 0.3);
    hold = (u, a = r() * TAU) => {
      const k = Math.min(picks.length - 1, (u * picks.length) | 0),
        l = picks[k],
        t = 0.35 + 0.6 * (u * picks.length - k),
        p = at(l.pts, t);
      return { p: [p[0], p[1] - l.r0 * 0.5, p[2]], o: [Math.cos(a) * 0.6, -0.6, Math.sin(a) * 0.6] };
    };
  } else if (spec.at && !spec.on && !spec.arc) {
    len = (spec.r ?? 0.5) * 2;
    const c = wing ? holdIn(spec.at) : spec.at,
      rr = spec.r ?? 0.5;
    hold = (u, a0) => {
      const a = a0 != null ? a0 + (r() - 0.5) * 1.5 : u * TAU * 3,
        d = rr * Math.sqrt(r());
      return { p: [c[0] + Math.cos(a) * d, c[1], c[2] + Math.sin(a) * d], o: [Math.cos(a), -0.5, Math.sin(a)] };
    };
  } else {
    const g = supports(T, { level: 'girder', hanging: true, ...spec })[0];
    if (!g) return 0;
    len = g.L;
    hold = (u, a = r() * TAU) => {
      const q = g.get(u);
      const o =
        Math.hypot(q.o[0], q.o[2]) > 0.3 && !(g.wing && q.o[1] < -0.7)
          ? [q.o[0], -0.3, q.o[2]]
          : [Math.cos(a) * 0.6, -0.8, Math.sin(a) * 0.6];
      return { p: g.face ? g.face(u, (r() - 0.3) * 0.25, 0.06) : g.wing ? madd(q.p, q.o, 0.05) : q.p, o };
    };
    if (!g.face && spec.path && spec.rope !== false)
      wood(
        T,
        g.S.map((q) => q.p),
        0.012,
        0.01,
        vs,
        5,
      );
  }
  const groups = spec.groups ?? Math.max(1, Math.round(len / 2.4));
  const n = Math.round((spec.n ?? Math.max(groups * 6, len * 4)) * (spec.dens ?? 1) * T.dens);
  const where = spec.where || Array.from({ length: groups }, (_, gi) => (gi + 0.2 + 0.6 * r()) / groups);
  where.forEach((uc, gi) => {
    const m = Math.max(1, Math.round((n / where.length) * (0.75 + 0.5 * r()))),
      gw = (spec.width ?? 0.12 + 0.035 * m) / Math.max(len, 0.5),
      D = drop * (gi === 0 ? 1.1 : 0.65 + 0.4 * r());
    const tone = (spec.tone ?? 0.42) + (r() - 0.5) * 0.12,
      main = r() < 0.75 ? hs : hs2,
      a = r() * TAU;
    const h0 = hold(uc, a);
    if (spec.knot !== false)
      for (let i = 0; i < 3; i++) {
        const h = hold(clamp(uc + (r() - 0.5) * gw), a);
        tuft(T, h.p, jit(r, [h.o[0], -0.3, h.o[2]], 1), (0.3 + 0.25 * r()) * (wing ? 0.8 : 1), vs, {
          free,
          tone,
          kids: 0.8,
        });
      }
    tress(T, h0.p, h0.o, D, m, main, {
      free,
      sp2: main === hs ? hs2 : hs,
      reach: wing ? 0.1 : 0.2,
      tone,
      k: spec.k ?? 1,
      dens: spec.full ?? 1,
      shade: spec.shade,
      at: (v) => {
        const h = hold(clamp(uc + v * gw), a);
        return madd(h.p, h.o, 0.04 + 0.12 * r());
      },
    });
  });
  for (const to of spec.roots || []) {
    let bu = 0.5,
      bd = 1e9;
    for (let i = 0; i <= 20; i++) {
      const h = hold(i / 20, 0),
        d = Math.hypot(h.p[0] - to[0], h.p[2] - to[2]);
      if (d < bd) {
        bd = d;
        bu = i / 20;
      }
    }
    const h = hold(bu, r() * TAU);
    liana(T, h.p, h.o, Math.max(1, h.p[1] - to[1]), vs, hs, {
      to,
      free: (x, y, z) => Math.min(W.hard(x, y, z), W.shellT(x, y, z) + 0.05),
      leafy: spec.leafy ?? 0.6,
      r: spec.ropeR ?? 0.014,
    });
  }
  const nl = spec.lianas ?? (spec.roots ? 0 : Math.round(len / 4));
  const lf = spec.ground ? (x, y, z) => Math.min(W.vine(x, y, z), y - W.gfast(x, z) + 0.2) : free;
  for (let i = 0; i < nl; i++) {
    const h = hold(clamp(where[i % where.length] + ((r() - 0.5) * 0.5) / Math.max(len, 1)));
    liana(T, h.p, h.o, spec.ground ? h.p[1] - W.gfast(h.p[0], h.p[2]) + 0.1 : drop * (1 + 0.4 * r()), vs, hs, {
      free: lf,
      leafy: spec.leafy ?? 0.35,
    });
  }
  if (Array.isArray(spec.festoons))
    for (const f of spec.festoons) festoon(T, f.a || f[0], f.b || f[1], f.sag ?? f[2] ?? 0.8, vs, hs, free, f);
  return T.K.count - c00;
}

export function dressTree(T, tr, rad, limbs, d, free) {
  if (d === true) d = {};
  const W = T.W,
    r = T.rng,
    sp = { ...(T.SP[d.sp || 'pothos'] || T.SP.pothos), ...(d.leaf || {}) };
  sp.L *= d.size ?? 1.2;
  const TL = plen(tr),
    from = d.from ?? 0.12,
    cov = d.cover ?? 0.6,
    face = d.face != null ? rad2(d.face) : r() * TAU,
    n = d.stems ?? 3;
  const fr = (x, y, z) => Math.min(W.vine(x, y, z), y - W.gfast(x, z) - 0.4);
  const stems = [];
  for (let k = 0; k < n; k++) {
    const pts = [],
      a0 = face + (k - (n - 1) / 2) * 1.3,
      tw = (k & 1 ? -1 : 1) * (0.5 + 0.5 * r()) * TAU,
      th = (d.thick ?? 0.03) * (k ? 0.65 : 1),
      m = 36,
      ph = r() * 6;
    for (let i = 0; i <= m; i++) {
      const t = i / m,
        c = at(tr, t),
        a = a0 + tw * t + 0.3 * Math.sin(t * 8 + ph),
        R0 = rad(t) * 1.05 + th * 0.6 + (i < 3 ? (3 - i) * 0.05 : 0);
      pts.push([c[0] + Math.cos(a) * R0, c[1], c[2] + Math.sin(a) * R0]);
    }
    const l = limbs.filter((q) => q.lvl === 0)[k % Math.max(1, limbs.filter((q) => q.lvl === 0).length)];
    if (l && d.limbs !== false)
      for (let i = 1; i <= 12; i++) {
        const t = (i / 12) * 0.45,
          c = at(l.pts, t),
          D = tan(l.pts, t),
          A = C.anyPerp(D),
          B = cross(D, A),
          a = a0 + t * 14,
          R0 = mix(l.r0, l.r1, t) * 0.95 + th * 0.4;
        pts.push([0, 1, 2].map((j) => c[j] + (A[j] * Math.cos(a) + B[j] * Math.sin(a)) * R0));
      }
    wood(T, pts, th, th * 0.4, sp, 6, { col: [0.1, 0.085, 0.065], style: 0, ao: 0.9 });
    stems.push(pts);
  }
  const nm = Math.max(2, Math.round(TL * cov * 1.6));
  for (let i = 0; i < nm; i++) {
    const u = (i + r() * 0.7) / nm,
      t = mix(from, 0.98, Math.sqrt(u)),
      c = at(tr, t),
      a = face + (r() - 0.5) * (d.wrap ?? 3.2),
      o = [Math.cos(a), 0.15, Math.sin(a)];
    const R0 = rad(t),
      p = madd(c, o, R0 + 0.03),
      s = (0.22 + 0.3 * u) * (d.scale ?? 1) * (0.8 + 0.4 * r());
    clump(T, p, madd(p, o, s * 0.4), [s, s * 1.5, s], sp, (((d.lai ?? 3) * 4 * s * s * 1.5) / leafArea(sp)) * T.dens, {
      free: fr,
      out: o,
      tone: (d.tone ?? 0.34) + (r() - 0.5) * 0.1,
      wk: 0.4,
      occ: 10,
      gap: 0.2,
      len: 0.6,
      wood: false,
    });
    if (u > 0.4 && r() < 0.5)
      tress(T, madd(p, o, 0.1), o, 0.5 + 0.7 * r(), 3, T.SP.trail, {
        free: fr,
        reach: 0.08,
        tone: 0.4,
        w: 0.1,
        k: 1.1,
      });
  }
  for (const pts of stems)
    for (let i = 4; i < pts.length - 3; i += 3) {
      if (r() < 0.45) continue;
      const seg = pts.slice(i, i + 4),
        c = at(tr, Math.min(1, i / 36));
      if (fr(...seg[1]) < 0) continue;
      spray(T, seg[0], seg[3], 0.15, 0.3, -1);
      leavesOn(T, seg, sp, {
        up: i < 36 ? norm([seg[1][0] - c[0], 0.4, seg[1][2] - c[2]]) : UP,
        tone: 0.42,
        dens: 0.5,
        t0: 0,
        minN: 4,
      });
    }
  for (let i = 0; i < (d.cords ?? 5); i++) {
    const t = 0.6 + 0.35 * r(),
      a = face + (r() - 0.5) * 3,
      c = at(tr, t),
      o = [Math.cos(a), 0, Math.sin(a)],
      p = madd(c, o, rad(t) + 0.08),
      L2 = 0.8 + 1.2 * r(),
      pts = [];
    for (let j = 0; j <= 8; j++) {
      const u = j / 8;
      pts.push([
        p[0] + o[0] * 0.12 * Math.sqrt(u) + 0.02 * Math.sin(j + i),
        p[1] - L2 * u,
        p[2] + o[2] * 0.12 * Math.sqrt(u),
      ]);
    }
    if (fr(...pts[8]) > -0.3) wood(T, pts, 0.006, 0.003, sp, 4, { col: [0.09, 0.07, 0.05], style: 2 });
  }
}

export function climbTree(T, tree, d) {
  const W = T.W,
    keep = T.rng,
    r = (T.rng = C.makeRng(d.climbSeed ?? 613)),
    c0 = T.K.count;
  const sp = { ...(T.SP[d.sp || 'pothos'] || T.SP.pothos), ...(d.leaf || {}) };
  sp.L *= d.size ?? 1.2;
  const tr = tree.trunk,
    face = rad2(d.climbFace ?? d.face ?? 0),
    S = W.fr.S,
    F = [Math.cos(face), 0, Math.sin(face)];
  const lane = (x, y, z) => {
    let m = 9;
    for (const s of W.ev.sites) {
      const dx = x - s.c[0],
        dy = y - s.c[1],
        dz = z - s.c[2],
        t = dx * S[0] + dy * S[1] + dz * S[2];
      if (t > 0) m = Math.min(m, Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - t * t)) - 0.6);
    }
    return m;
  };
  const out = (x, y, z) => W.light(x, y, z);
  const fr = (x, y, z) =>
    Math.min(W.shellT(x, y, z), W.hard(x, y, z), out(x, y, z) - 0.08, lane(x, y, z), y - W.gfast(x, z) - 0.4);
  const ok = (x, y, z) => out(x, y, z) > 0.03 && lane(x, y, z) > -0.05;
  const tone = d.tone ?? 0.34,
    full = d.climbFull ?? 1;
  const sleeve = (pts, radAt, len, t0, t1, ph) => {
    const span = (t1 - t0) * len,
      segs = Math.max(1, Math.round(span / 0.4));
    for (let g = 0; g < segs; g++) {
      const a0 = t0 + ((t1 - t0) * g) / segs,
        a1 = t0 + ((t1 - t0) * (g + 1)) / segs;
      spray(T, at(pts, a0), at(pts, a1), 0.08, 0.25, -1);
      const n = Math.round((span / segs) * 150 * full);
      for (let i = 0; i < n; i++) {
        const t = mix(a0, a1, r()),
          u = (t - t0) / (t1 - t0),
          c = at(pts, t),
          D = tan(pts, t);
        let Z = madd(F, D, -dot(F, D));
        Z = norm(Z);
        const X = cross(D, Z);
        const nz = noise(t * len * 3.2, ph, 5),
          an = (r() - 0.5) * 3.6 * (0.75 + 0.5 * nz) + (noise(t * len * 1.3, ph, 9) - 0.5) * 1.2;
        if (r() < 0.5 * u * u * (1 - nz)) continue;
        const q = [0, 1, 2].map((e) => Z[e] * Math.cos(an) + X[e] * Math.sin(an)),
          side = cross(D, q),
          L = sp.L * (0.85 + 0.45 * r()) * (1 - 0.25 * u);
        const p = madd(c, q, radAt(t) + 0.015 + 0.07 * r() * r()),
          sw = (r() - 0.5) * 1.6;
        const dir = norm([q[0] * 0.45 + side[0] * sw, q[1] * 0.45 + side[1] * sw - 1, q[2] * 0.45 + side[2] * sw]);
        if (!ok(p[0] + dir[0] * L * 0.5, p[1] + dir[1] * L * 0.5, p[2] + dir[2] * L * 0.5)) continue;
        const up = jit(r, [q[0], q[1] + 0.5, q[2]], 0.7);
        C.leaf(
          T,
          p[0],
          p[1],
          p[2],
          dir[0],
          dir[1],
          dir[2],
          up[0],
          up[1],
          up[2],
          L,
          L * sp.W * (0.95 + 0.2 * r()),
          sp.pal2 && r() < 0.3 ? sp.pal2 : sp.pal,
          (sp.curl ?? 0.25) + (r() - 0.5) * 0.3,
          tone + 0.04 + (nz - 0.5) * 0.2 + (r() - 0.5) * 0.15,
          (r() - 0.5) * 0.5,
          0.82 + 0.15 * r(),
        );
      }
      C.endSpray(T, 3);
    }
  };
  const coat = (c, R0, k, n = 2) => {
    let got = 0;
    for (let i = 0; i < n + 3 && got < n; i++) {
      const off = i < n ? (n > 1 ? (i / (n - 1) - 0.5) * 2.0 : 0) : [1.5, -1.5, 2.3][i - n];
      const a = face + off + (r() - 0.5) * 0.6,
        q = [Math.cos(a), 0, Math.sin(a)],
        p = madd(c, q, R0 + 0.02),
        sw = (r() - 0.5) * 1.2;
      if (
        tuft(
          T,
          p,
          norm([q[0] * 0.4 - q[2] * sw, 0.8 + (r() - 0.5) * 0.5, q[2] * 0.4 + q[0] * sw]),
          (0.2 + 0.12 * r()) * k,
          sp,
          {
            free: fr,
            up: jit(r, [q[0], 0.6, q[2]], 0.6),
            tone: tone + (r() - 0.5) * 0.1,
            shade: 0.9,
            k: 1.05,
            g: 0.5,
            kids: 0.8,
            dens: 1.2,
          },
        )
      )
        got++;
    }
    return got;
  };
  sleeve(tr, tree.rad, plen(tr), 0.75, 1, r() * 9);
  for (const t of [0.85, 1]) coat(at(tr, t), tree.rad(t), 1.05, 2);
  const done = [];
  for (const l of tree.limbs.filter((q) => q.lvl === 0)) {
    const ph = r() * 9,
      end = Math.min(1, d.climb * (0.92 + 0.16 * r())),
      mine = [],
      radAt = (t) => (l.rf ? l.rf(t) : mix(l.r0, l.r0 * 0.6, t));
    sleeve(l.pts, radAt, l.L, 0, end, ph);
    for (let s = 0.12; s < end * l.L; s += 0.22) {
      const t = s / l.L,
        u = t / end,
        nz = 0.5 + 0.5 * Math.sin(s * 4.2 + ph + 1.5 * noise(s * 1.4, ph)),
        c = at(l.pts, t);
      if (nz < 0.4 * u * u || done.some((q) => dist(q, c) < 0.3)) continue;
      if (coat(c, radAt(t), (1.15 - 0.3 * u) * (0.85 + 0.4 * nz), nz > 0.35 ? 2 : 1)) mine.push(c);
    }
    done.push(...mine);
  }
  T.rng = keep;
  return { from: c0, to: T.K.count, ok };
}
const rad2 = (d) => (d * Math.PI) / 180;
