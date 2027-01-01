//
//
import { D2R, dot, mad, sub, mul, cross, len, norm, clamp, perp, rot, merge, camBasis } from '../util.js';

export const SUN = {
  el: 16, //
  elClose: 22, //
  close: 2.1,
  az: 92, //
  azMin: 78, //
  apart: 70, //
  lit: [0.4, 0.6], //
  litFar: [0.36, 0.62], //
  rake: 0.6, //
  hull: 0.5, //
  sky: 14, //
  limb: 3, //
  keep: ['lock'], //
};

const vec = (v) => (v && v.length >= 3 && Number.isFinite(v[0]) ? [v[0], v[1], v[2]] : null);
const DIRS = Array.from({ length: 18 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 18,
    r = Math.sqrt(1 - y * y),
    a = i * 2.4;
  return [r * Math.cos(a), y, r * Math.sin(a)];
});
//
const FLAPS = [
  [
    [-25.85, 0, 4.9],
    [-13.85, 0, 4.9],
    [-18.35, 0.46, 8.17],
    [-25.85, 0.46, 8.17],
  ],
  [
    [15.04, 1.64, 4.49],
    [21.62, 1.05, 2.88],
    [16.12, 2.66, 7.31],
    [14.04, 2.52, 6.94],
  ],
].flatMap((q) => [q, q.map((p) => [p[0], p[1], -p[2]])]);

export function camOf(ctx) {
  const f = ctx.cam || ctx.camera || ctx.view?.camera;
  return typeof f === 'function'
    ? (t) => {
        try {
          const c = f(t);
          return c?.position && c.target ? c : null;
        } catch {
          return null;
        }
      }
    : null;
}

/*                                                           */
function torsoOf(j, face) {
  const ch = j.chest || j.pelvis;
  if (!j.head || !ch || len(sub(j.head, ch)) < 0.05) return null;
  const y = norm(sub(j.head, ch));
  let z =
    j.shoulderL && j.shoulderR ? cross(sub(j.shoulderL, j.shoulderR), y) : face ? mad(face, y, -dot(face, y)) : null;
  if (!z || len(z) < 1e-4) return null;
  z = norm(z);
  return { o: ch, x: cross(y, z), y, z };
}
//
const FACES = [
  [[0, 0.13, -0.43], [0, 0, -1], 0.48],
  [[0, 0.05, 0.22], [0, 0, 1], 0.3],
  [[0.28, 0.13, -0.2], [1, 0, 0], 0.3],
  [[-0.28, 0.13, -0.2], [-1, 0, 0], 0.3],
  [[0, 0.56, -0.29], [0, 1, 0], 0.15],
];

/*                                                              */
function balls(j, face) {
  const o = [],
    put = (p, r, k) => {
      if (p) o.push([p[0], p[1], p[2], r, k]);
    };
  const seg = (a, b, r) => {
    if (a && b) {
      put(mad(a, sub(b, a), 0.5), r, 1);
      put(b, r, 1);
    }
  };
  const ch = j.chest || j.pelvis;
  put(j.head, 0.17, 0);
  put(ch, 0.22, 0);
  const T = torsoOf(j, face);
  if (T) for (const k of [-0.1, 0.15, 0.38]) put(mad(mad(ch, T.y, k), T.z, -0.29), 0.24, 2);
  put(j.pelvis, 0.19, 0);
  for (const s of ['L', 'R']) {
    seg(j['hip' + s] || j.pelvis, j['knee' + s], 0.12);
    seg(j['knee' + s] || j.pelvis, j['foot' + s], 0.1);
    seg(j['shoulder' + s] || ch, j['elbow' + s], 0.09);
    seg(j['elbow' + s] || ch, j['hand' + s], 0.08);
  }
  return o;
}
const hits = (p, s, B, skip) => {
  for (let i = 0; i < B.length; i++) {
    const b = B[i];
    if (b === skip) continue;
    const x = b[0] - p[0],
      y = b[1] - p[1],
      z = b[2] - p[2],
      t = x * s[0] + y * s[1] + z * s[2];
    if (t < 0.1) continue;
    const r = b[3] * 0.85;
    if (x * x + y * y + z * z - t * t < r * r) return true;
  }
  return false;
};

/*                                                                          */
export function survey(ctx, rec, O = SUN) {
  const dur = ctx.duration || 5,
    cam = camOf(ctx),
    h = rec.hull;
  if (!cam) return null;
  const F = rec.frame || ctx.frame || { point: (p) => p, dir: (d) => d };
  const W = (p) => {
      const v = vec(p);
      return v && Array.from(F.point(v));
    },
    Wd = (d) => {
      const v = vec(d);
      return v && norm(F.dir(v));
    };
  const mid = cam(dur / 2);
  if (!mid) return null;
  const rad = (x) => (h.at ? h.at(clamp(x, h.x0, h.x1)) : h.r);
  const local = (p) => {
    const q = sub(p, h.o),
      x = dot(q, h.x),
      r = mad(q, h.x, -x),
      d = len(r);
    return { x, d, n: d > 1e-4 ? mul(r, 1 / d) : h.y, off: d - rad(x) };
  };
  const crew = ctx.crew,
    ids = crew?.ids || [];
  const dist = len(sub(mid.target, mid.position)),
    reach = Math.max(2.5, dist * 0.8);
  const onScreen = (B, p, m = 1.05) => {
    const d = sub(p, B.p),
      z = dot(d, B.f);
    return z > 0.1 && Math.abs(dot(d, B.r)) / z / B.ty / 1.78 < m && Math.abs(dot(d, B.u)) / z / B.ty < m;
  };
  const S = [];
  for (const u of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    const t = u * dur,
      c = cam(t) || mid,
      B = camBasis(c),
      row = [];
    for (const id of ids) {
      let j0 = null,
        face = null;
      try {
        j0 = crew.joints(t, id);
        face = Wd(crew.facing?.(t, id));
      } catch {}
      if (!j0) continue;
      const j = {};
      for (const k in j0) {
        const p = W(j0[k]);
        if (p) j[k] = p;
      }
      const m = j.chest || j.pelvis || j.head;
      if (!m) continue;
      const bs = balls(j, face),
        vis = bs.filter((b) => onScreen(B, b));
      row.push({
        id,
        m,
        bs,
        vis,
        face,
        T: torsoOf(j, face),
        seen: vis.length >= 2,
        near: len(sub(m, c.target)) < reach,
        inside: local(m).off < -0.1,
      });
    }
    let bag = null;
    try {
      const b = crew?.bag?.(t),
        p =
          b &&
          (b.position ||
            (b.matrix
              ? [b.matrix[12], b.matrix[13], b.matrix[14]]
              : b.length === 16
                ? [b[12], b[13], b[14]]
                : b.length === 3
                  ? b
                  : null));
      bag = W(p);
    } catch {}
    S.push({ t, c, B, row, bag });
  }
  const subs = S.flatMap((s) => s.row.filter((r) => r.seen && r.near));
  const lay = ctx.layout?.L || ctx.layout?.default || ctx.layout || {};
  const th = (lay.foot?.th ?? 58) * D2R,
    site = Wd([0, Math.cos(th), Math.sin(th)]);
  const near = dist < O.close;
  let at = Array.from(mid.target);
  if (subs.length && !near)
    at = mul(
      subs.reduce((a, r) => mad(a, r.m), [0, 0, 0]),
      1 / subs.length,
    );
  else if (local(at).d < h.r * 0.8) at = mad(mad(h.o, h.x, lay.foot?.x ?? 8), site, h.r + 0.8);
  const L = local(at);
  const n = L.d > h.r * 0.6 ? norm(mad(mul(L.n, 0.7), site, dot(L.n, site) > 0.3 ? 0.3 : 0)) : site;
  const inside =
    (subs.length > 0 && subs.filter((r) => r.inside).length > subs.length * 0.6) ||
    (near && local(mid.target).off < -0.25);
  return { dur, S, mid, at, n, dist, near, site, inside, local, rad, h, W, Wd, lay };
}

/*                                                                                                */
export function globeOf(ctx, rec, place, EARTH = {}) {
  const H = rec.hostEarth,
    cam = camOf(ctx);
  if (!cam) return null;
  const dur = ctx.duration || 5,
    mid = cam(dur / 2);
  if (!mid) return null;
  const B = camBasis(mid),
    L = norm(vec(ctx.over?.sun?.dir) || [0, 1, 0]);
  try {
    const w =
      globalThis.__outsideLook?.earthOf?.(rec) ||
      (H?.up ? { up: H.up, altitude: H.alt ?? 400, hostRadius: H.radius, placedAt: H.at } : null);
    if (place && w) {
      const K = merge(EARTH, w),
        ca = K.placedAt != null ? cam(clamp(K.placedAt) * dur) : null;
      const g = place(K, B, L, ca ? camBasis(ca) : B);
      if (vec(g?.by) && Number.isFinite(g.dip)) return { up: norm(g.by), dip: g.dip };
    }
  } catch {}
  if (!vec(H?.up)) return null;
  const alt = H.alt ?? 400,
    R0 = H.radius || 6371,
    dip0 = Math.acos(R0 / (R0 + alt));
  const k = Math.max(0.3, 0.85 * Math.min(1, 0.38 / ((B.ty * 16) / 9)));
  const dip = Math.min(dip0, Math.atan(Math.tan(Math.acos(6371 / (6371 + alt))) * k));
  let up = norm(H.up);
  const c0 = typeof H.at === 'number' ? camBasis(cam(clamp(H.at) * dur) || mid) : B;
  const ax = cross(up, perp(c0.f, up));
  if (dip0 - dip > 1e-4 && len(ax) > 1e-4) up = norm(rot(up, norm(ax), dip0 - dip));
  return { up, dip };
}

/*                                                             */
export function duskSun(ctx, rec, o = {}, globe = null) {
  const O = { ...SUN, ...o };
  const G = survey(ctx, rec, O);
  if (!G) return null;
  const main = vec(ctx.over?.sun?.dir) || vec(ctx.def?.sun?.dir) || vec(ctx.sun),
    M = main ? norm(main) : null;
  if ((O.keep || []).some((k) => rec.id === k || String(rec.id).startsWith(k + '-')) || O.hold || G.inside)
    return { dir: null, held: true, G };
  const { n, S, h, local } = G;
  const quads = FLAPS.map((q) => {
    const Q = q.map(G.W);
    return { Q, n: norm(cross(sub(Q[1], Q[0]), sub(Q[3], Q[0]))) };
  });
  const flapShade = (p, s) =>
    quads.some(({ Q, n: fn }) => {
      const k = dot(fn, s);
      if (Math.abs(k) < 1e-4) return false;
      const t = dot(sub(Q[0], p), fn) / k;
      if (t < 0) return false;
      const q = mad(p, s, t);
      let pos = 0,
        neg = 0;
      for (let i = 0; i < 4; i++) {
        const e = dot(cross(sub(Q[(i + 1) % 4], Q[i]), sub(q, Q[i])), fn);
        if (e > 0) pos++;
        else neg++;
      }
      return !pos || !neg;
    });
  const hullShade = (p, s) => {
    const q = sub(p, h.o),
      ox = dot(q, h.x),
      dx = dot(s, h.x),
      oq = mad(q, h.x, -ox),
      dq = mad(s, h.x, -dx);
    const a = dot(dq, dq),
      b = dot(oq, dq);
    if (a < 1e-6 || b > 0) return false;
    const disc = b * b - a * (dot(oq, oq) - (h.r - 0.05) ** 2);
    if (disc < 0) return false;
    const t = (-b - Math.sqrt(disc)) / a,
      x = ox + dx * Math.max(t, 0);
    return x > h.x0 && x < h.x1 - 6;
  };
  //
  const hullPts = [];
  for (const s of [S[0], S[2], S[4]])
    for (let i = 0; i < 12; i++)
      for (let j = 0; j < 7; j++) {
        const B = s.B,
          d = norm(mad(mad(B.f, B.r, (((i + 0.5) / 12) * 2 - 1) * B.ty * 1.78), B.u, (((j + 0.5) / 7) * 2 - 1) * B.ty));
        const q = sub(B.p, h.o),
          ox = dot(q, h.x),
          dx = dot(d, h.x),
          oq = mad(q, h.x, -ox),
          dq = mad(d, h.x, -dx);
        const a = dot(dq, dq),
          b = dot(oq, dq),
          disc = b * b - a * (dot(oq, oq) - h.r * h.r);
        if (a < 1e-6 || disc < 0) continue;
        const t = (-b - Math.sqrt(disc)) / a,
          x = ox + dx * t;
        if (t < 0 || x < h.x0 || x > h.x1 - 4) continue;
        const hn = norm(mad(oq, dq, t));
        hullPts.push({
          p: mad(B.p, d, t),
          n: hn,
          w: dot(hn, h.y) > Math.cos((h.tileAt ? h.tileAt(x) : (h.tile ?? 85)) * D2R) ? 1 : 0.4,
          s,
        });
      }
  const far = G.dist > 10,
    LIT = far ? O.litFar : G.near ? [O.lit[0] + 0.05, O.lit[1] + 0.05] : O.lit;
  //
  const bodies = [];
  for (const s of S) {
    const extra = s.bag && !G.near ? [[...s.bag, 0.28, 0]] : [];
    const all = s.row.filter((r) => !r.inside);
    for (const r of all) {
      if (!r.seen || !r.near) continue;
      const v = norm(sub(s.B.p, r.m)),
        pts = [],
        faces = [];
      r.vis.forEach((b, k) => {
        if ((b[4] === 2 && !far) || (b[4] === 1 && k % 2 && !G.near)) return;
        for (const d of DIRS) {
          const f = dot(d, v);
          if (f > 0.25) pts.push({ p: mad(b, d, b[3]), d, w: f * b[3] * b[3], b });
        }
      });
      //
      if (!far && r.T && r.vis.some((b) => b[4] !== 1))
        for (const [c, fn, area] of FACES) {
          const T = r.T,
            W = (q) => mad(mad(mul(T.x, q[0]), T.y, q[1]), T.z, q[2]),
            d = W(fn),
            f = dot(d, v);
          if (f <= 0.1) continue;
          const p = mad(T.o, W(c));
          pts.push({ p, d, w: f * area * 0.6, b: null, box: true });
          faces.push({ d, w: f * area });
        }
      bodies.push({ id: r.id, m: r.m, v, pts, faces, own: r.bs, others: all.filter((x) => x !== r), extra });
    }
  }
  const litOf = (s) => {
    const acc = {};
    for (const m of bodies) {
      const a = (acc[m.id] ||= [0, 0]),
        dark = hullShade(m.m, s) || flapShade(m.m, s);
      const occ = [...m.own, ...m.extra],
        limbs = occ.filter((b) => b[4] === 1);
      for (const w of m.others) {
        const d = sub(w.m, m.m),
          z = dot(d, s);
        if (z > -1 && len(mad(d, s, -z)) < 2.2) occ.push(...w.bs);
      }
      for (const q of m.pts) {
        a[1] += q.w;
        if (dark) continue;
        const nl = dot(q.d, s);
        if (nl > 0.05 && !hits(q.p, s, q.box ? limbs : occ, q.b)) a[0] += q.w * clamp(nl / 0.35);
      }
    }
    return Object.values(acc)
      .filter((a) => a[1] > 0)
      .map((a) => a[0] / a[1]);
  };
  //
  const flatOf = (s) => {
    let a = 0,
      w = 0;
    for (const m of bodies)
      for (const q of m.faces) {
        a += q.w * Math.max(0, dot(q.d, s) - O.rake);
        w += q.w;
      }
    return w ? a / w : 0;
  };
  const hullLit = (s) => {
    let a = 0,
      w = 0;
    for (const q of hullPts) {
      w += q.w;
      a += q.w * clamp(dot(q.n, s) / 0.2);
    }
    return w ? a / w : 1;
  };
  //
  const work = G.near
    ? [
        [0, 0, 0],
        [0.25, 0, 0],
        [-0.25, 0, 0],
        [0, 0.25, 0],
        [0, -0.25, 0],
      ].map(([x, y]) => {
        const B = S[2].B;
        return mad(mad(G.at, B.r, x), B.u, y);
      })
    : [];
  const workLit = (s) => {
    if (!work.length) return 1;
    let a = 0;
    for (const v of [S[1], S[3]]) {
      const occ = v.row
        .filter((r) => !r.inside)
        .flatMap((r) => r.bs)
        .filter((b) => len(sub(b, G.at)) > 0.45);
      for (const p of work) if (!hits(p, s, occ)) a++;
    }
    return a / 10;
  };
  const el0 = G.near ? O.elClose : O.el;
  globe ||= globeOf(ctx, rec);
  const over = (s) => Math.asin(clamp(dot(s, globe.up), -1, 1)) / D2R;
  const B0 = camBasis(G.mid),
    back0 = perp(mul(B0.f, -1), n),
    right0 = norm(cross(n, back0));
  const mainSide = M ? dot(M, B0.r) : 0;
  //
  const views = S.map((s, i) => ({ back: far ? perp(mul(s.B.f, -1), n) : norm(sub(s.B.p, G.at)), w: i === 2 ? 2 : 1 }));
  const az0 = far ? 75 : O.az,
    azMin = far ? 55 : O.azMin;
  const cands = [];
  for (let a = 0; a < 360; a += 10)
    for (const de of [0, 7, 14]) {
      const el = (el0 + de) * D2R,
        hz = mad(mul(back0, Math.cos(a * D2R)), right0, Math.sin(a * D2R));
      let s = norm(mad(mul(hz, Math.cos(el)), n, Math.sin(el)));
      let c = de * 0.1,
        sep = 180,
        sky = null;
      if (globe) {
        //
        const lo = -globe.dip + O.limb * D2R;
        if (dot(s, globe.up) < Math.sin(lo)) {
          c += 2 + 20 * (Math.sin(lo) - dot(s, globe.up));
          s = norm(mad(mul(perp(s, globe.up), Math.cos(lo)), globe.up, Math.sin(lo)));
        }
        sky = over(s);
        c += 0.08 * Math.max(0, sky - O.sky);
      }
      if (M) {
        sep = Math.acos(clamp(dot(s, M), -1, 1)) / D2R;
        c += 10 * Math.max(0, (O.apart - sep) / 30) ** 1.5 + 0.5 * Math.max(0, (110 - sep) / 40);
        //
        if (Math.abs(mainSide) > 0.2) c += 0.8 * clamp(Math.sign(mainSide) * dot(s, B0.r) * 2, -1, 1);
      }
      let v = 0;
      for (const V of views) {
        const az = Math.acos(clamp(dot(far ? hz : s, V.back), -1, 1)) / D2R;
        v += V.w * (((az - az0) / (far ? 40 : 30)) ** 2 + (far ? 3 / 20 : 4 / 15) * Math.max(0, azMin - az));
      }
      c += v / 6;
      //
      c += 20 * Math.max(0, 0.22 - dot(s, G.site));
      const hl = hullLit(s);
      c += 12 * Math.max(0, O.hull - hl);
      cands.push({
        c,
        s,
        sky,
        el: Math.asin(clamp(dot(s, n), -1, 1)) / D2R,
        az: Math.acos(clamp(dot(far ? hz : s, views[2].back), -1, 1)) / D2R,
        sep,
        hl,
      });
    }
  cands.sort((a, b) => a.c - b.c);
  let best = null;
  for (const k of cands.slice(0, 80)) {
    if (best && k.c >= best.c) break;
    const L = litOf(k.s);
    let c = k.c,
      lit = null;
    if (L.length) {
      const mn = Math.min(...L),
        mx = Math.max(...L),
        wt = far ? 0.5 : 1;
      lit = mn;
      c += wt * (30 * Math.max(0, LIT[0] - mn) + (far ? 8 : 12) * Math.max(0, mx - LIT[1]) + 4 * (mx - mn));
      if (!far) c += (G.near ? 10 : 25) * flatOf(k.s);
    }
    c += 10 * (1 - workLit(k.s));
    if (!best || c < best.c) best = { ...k, c, lit };
  }
  return {
    dir: best.s,
    flat: flatOf(best.s),
    sky: best.sky,
    mainSky: M && globe ? over(M) : null,
    el: best.el,
    az: best.az,
    sep: best.sep,
    lit: best.lit,
    hull: best.hl,
    mainEl: M ? Math.asin(clamp(dot(M, n), -1, 1)) / D2R : null,
    mainLit: M && bodies.length ? Math.min(...litOf(M)) : null,
    cost: best.c,
    G,
  };
}
