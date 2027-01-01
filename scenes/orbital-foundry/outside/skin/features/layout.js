import * as __L1 from '../../../lib/l1snap.js';

const D2R = Math.PI / 180,
  TAU = Math.PI * 2;
const num = (v) => typeof v === 'number' && isFinite(v);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const nrm = (a) => mul(a, 1 / (len3(a) || 1));
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const vec = { add, sub, mul, mad, dot, cross, len3, nrm, mix3, clamp, lerp, D2R };
const seedOf = (s) => {
  let h = 2166136261;
  for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) % 9973;
};
import { WELDS, SCATTER, along, bead, markVar, markGroup, slot } from './form.js';
import { coverage, FILM, RESOLVE } from './cover.js';
export { WELDS, SCATTER, along, bead, markVar, markGroup, slot, coverage, FILM, RESOLVE };
/*                                                                                           */
export const SIZE = {
  weld: WELDS.weld,
  handWeld: WELDS.hand,
  plate: { margin: 0.16, thick: 0.004, clear: 0.15 },
  teeth: { pitch: 0.09, len: 0.018, width: 0.014, inset: 0.04, height: 0.0007 },
  plug: { pitch: 0.12, len: 0.036, width: 0.03, inset: 0.065, height: 0.0008 },
  stitch: { pitch: 0.055, len: 0.12, width: 0.014 },
  stringer: { pitch: 0.1, len: 0.017, width: 0.014, offsets: [0.09], fore: 0.8, aft: 1.0 },
  dash: { len: 0.036, width: 0.015, pitch: 0.13, height: 0.0013, ripples: 7 },
  vent: { collar: 0.5, height: 0.006, depth: 1.6, wall: 0.004, round: 0.002 },
  thruster: { ratio: 2.7, tilt: 68, lip: 0.008, depth: 2.2, flare: 0.12 },
  raceway: { joint: 1.8, gap: 0.007, height: 0.16, taper: 1.0, bolt: 0.15, boltR: 0.007, boltInset: 0.022 },
  hinge: {
    plate: 0.05,
    between: 0.15,
    overall: 0.35,
    aft: { gap: 0.42, knuckle: 0.35, pitch: 3.0, root: 0.46, pad: 0.3 },
    fwd: { gap: 0.3, knuckle: 0.5, single: 0.3, pitch: 2.5, root: 0.16, pad: 0.24 },
    seal: { slot: 0.015, depth: 0.03, segment: 0.45, lap: 0.015, roll: 0.02, rough: 0.45 },
  },
};

export const RACE_SECTION = [
  [-0.5, 0],
  [-0.36, 0.8],
  [-0.28, 1],
  [0.28, 1],
  [0.36, 0.8],
  [0.5, 0],
];
/*                                                                   */
function read(src) {
  if (src?.profile?.radius) {
    const pr = src.profile,
      R = pr.R,
      lee = (pr.centre ?? 180) + 180;
    const arc = src.arc || ((th) => (((((th - lee + 180) % 360) + 360) % 360) - 180) * D2R * R);
    const edgeDist =
      src.edgeDist ||
      ((x, th) => {
        const h = pr.half(x),
          a = Math.abs(((((th - pr.centre + 180) % 360) + 360) % 360) - 180);
        return (a - h) * D2R * R;
      });
    const ship = src.ship || pr.src || {};
    const snap = (x) => pr.weld0 + Math.round((x - pr.weld0) / pr.ring) * pr.ring;
    const zones = src.zones || {
      skirt: [pr.x0, snap(pr.lox[0])],
      bay: [snap(pr.ch4[1]), pr.noseX],
      nose: [pr.weldEnd ?? pr.noseX, pr.x1],
    };
    return {
      pr,
      ship,
      R,
      x0: pr.x0,
      x1: pr.x1,
      ring: pr.ring,
      weld0: pr.weld0,
      noseX: pr.noseX,
      lee,
      arc,
      edgeDist,
      zones,
      radius: (x) => pr.radius(x),
      point: (x, th, h = 0) => pr.point(x, th, h),
      normal: (x, th) => pr.normal(x, th),
      fittings: src.fittings || ship.FITTINGS || pr.fittings || [],
      openings: ship.OPENINGS || pr.openings || [],
      flaps: pr.flaps || ship.FLAPS || [],
      windows: pr.wins || ship.WINDOWS || [],
      rails: pr.rails || [],
      foot: pr.foot,
      capX: ship.TILE?.capX ?? pr.capAt ?? pr.capX ?? pr.x1,
      cfg: src.cfg || {},
    };
  }
  const S = src || {},
    H = S.HULL || {};
  const R = H.r ?? 4.5,
    x0 = H.x0 ?? -26,
    x1 = S.TIP ?? H.x1 ?? 26,
    ring = H.ring ?? 1.83,
    noseX = H.noseX ?? x1;
  const radius = (x) => (S.radius ? S.radius(x) : R);
  const normal = (x, th) => (S.normalAt ? S.normalAt(x, th) : [0, Math.cos(th * D2R), Math.sin(th * D2R)]);
  const point = (x, th, h = 0) =>
    S.point
      ? S.point(x, th, h)
      : mad([x, radius(x) * Math.cos(th * D2R), radius(x) * Math.sin(th * D2R)], normal(x, th), h);
  const arc = (th) => (((((th + 180) % 360) + 360) % 360) - 180) * D2R * R;
  const edgeDist = (x, th) => {
    const sp = S.tileSpan ? S.tileSpan(x) : [H.tileFrom ?? 85, H.tileTo ?? 275];
    const half = (sp[1] - sp[0]) / 2,
      c = (sp[0] + sp[1]) / 2,
      a = Math.abs(((((th - c + 180) % 360) + 360) % 360) - 180);
    return (a - half) * D2R * R;
  };
  const st = S.STATIONS || {},
    snap = (x) => x0 + Math.round((x - x0) / ring) * ring;
  const top = S.RINGS?.length ? Math.max(...S.RINGS) : noseX;
  const z0 = snap(st.aftDome?.[1] ?? x0 + 7),
    z1 = snap(st.equipment?.[0] ?? noseX - 7);
  return {
    pr: null,
    ship: S,
    R,
    x0,
    x1,
    ring,
    weld0: x0,
    noseX,
    lee: 360,
    arc,
    edgeDist,
    zones: { skirt: [x0, z0], tank: [z0, z1], bay: [z1, top], nose: [top, x1] },
    radius,
    point,
    normal,
    fittings: S.FITTINGS || [],
    openings: S.OPENINGS || [],
    flaps: S.FLAPS || [],
    windows: S.WINDOWS || [],
    rails: S.RAILS || [],
    foot: S.FOOT,
    capX: S.TILE?.capX ?? x1,
    cfg: {},
  };
}
/*                                                                        */
export function outline(hl, hw, r, step = 0.05) {
  r = clamp(r, 0, Math.min(hl, hw));
  const a = hl - r,
    b = hw - r,
    o = [];
  const C = [
    [a, b],
    [-a, b],
    [-a, -b],
    [a, -b],
  ];
  const nc = r > 1e-4 ? Math.max(2, Math.ceil((r * Math.PI) / 2 / step)) : 0;
  for (let i = 0; i < 4; i++) {
    const [cu, cv] = C[i];
    for (let j = 0; j <= nc; j++) {
      const t = ((i + (nc ? j / nc : 0.5)) * Math.PI) / 2,
        nu = Math.cos(t),
        nv = Math.sin(t);
      o.push([cu + r * nu, cv + r * nv, nu, nv]);
    }
    const t = ((i + 1) * Math.PI) / 2,
      nu = Math.round(Math.cos(t)),
      nv = Math.round(Math.sin(t));
    const A = [cu + r * nu, cv + r * nv],
      [du, dv] = C[(i + 1) % 4],
      B = [du + r * nu, dv + r * nv];
    const n = Math.max(1, Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / step));
    for (let j = 1; j < n; j++) o.push([lerp(A[0], B[0], j / n), lerp(A[1], B[1], j / n), nu, nv]);
  }
  return o;
}
/*                                                                                                                 */
export function perimeter(hl, hw, r) {
  r = clamp(r, 0, Math.min(hl, hw));
  const a = hl - r,
    b = hw - r,
    q = (r * Math.PI) / 2,
    quad = a + b + q,
    total = 4 * quad;
  const at = (s) => {
    s = ((s % total) + total) % total;
    const k = Math.floor(s / quad);
    let t = s - k * quad;
    const sx = k === 0 || k === 3 ? 1 : -1,
      sy = k < 2 ? 1 : -1;
    if (k === 1 || k === 3) t = quad - t;
    let p;
    if (t < b) p = [hl, t, 1, 0];
    else if (t < b + q) {
      const g = (t - b) / r;
      p = [a + r * Math.cos(g), b + r * Math.sin(g), Math.cos(g), Math.sin(g)];
    } else p = [a - (t - b - q), hw, 0, 1];
    return [p[0] * sx, p[1] * sy, p[2] * sx, p[3] * sy];
  };
  return { total, at };
}
const hide = (o, k, v) => Object.defineProperty(o, k, { value: v, enumerable: false, configurable: true });
/*                                          */
export function rrDist(u, v, hl, hw, r) {
  const a = Math.abs(u) - Math.max(0, hl - r),
    b = Math.abs(v) - Math.max(0, hw - r);
  return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r;
}
/*                                                                                                    */
export function perimAt(u, v, hl, hw, r) {
  const a = Math.max(0, hl - r),
    b = Math.max(0, hw - r),
    au = Math.abs(u),
    av = Math.abs(v),
    qu = au - a,
    qv = av - b,
    q = (r * Math.PI) / 2,
    quad = a + b + q;
  let t = qu > qv ? av : b + q + (a - au);
  if (qu > 0 && qv > 0) t = b + r * Math.atan2(qv, qu);
  return v >= 0 ? (u < 0 ? 2 * quad - t : t) : u < 0 ? 2 * quad + t : 4 * quad - t;
}
/*                                                                                            */
var placements__w;
export function placements(...a) {
  return (placements__w ||= __L1.cached('placements', placements__0))(...a);
}
function placements__0(src, over = {}) {
  const E = read(src);
  const cfg = { ...E.cfg, ...over };
  const known = globalThis.__skinFeatures?.site;
  const rails = (E.rails?.length ? E.rails : cfg.rails || known?.rails || []).filter((r) => r?.from && r?.to);
  const foot = E.foot || cfg.foot || known?.foot;
  const own = cfg.replace !== false;
  const ship8 = cfg.shipOwn ?? globalThis.__skinFeatures?.shipOwn ?? true;
  const { R, arc } = E;
  const anchor = (E.openings || []).find((o) => o.id === FILM.anchor.id);
  const C = coverage({
    cameras: src?.ctx?.cameras,
    ctx: src?.ctx,
    views: cfg.views,
    moreViews: cfg.moreViews,
    cover: cfg.cover,
    tiers: cfg.tiers,
    radius: E.radius,
    x0: E.x0,
    x1: E.x1,
    anchorX: anchor?.x,
  });
  const seenBy = new WeakMap();
  const rate = (S2) => {
    const v = C.rate(S2);
    seenBy.set(v, S2);
    return v;
  };
  const coverOf = (d) => (!d ? C : d.rate ? d : C.forShot(d));
  const thOf = (a) => (((E.lee + a / R / D2R) % 360) + 360) % 360;
  const wrapA = (a) => {
    const C = TAU * R;
    return a - C * Math.round(a / C);
  };
  const frame = (x, th, flat = false) => {
    const r = Math.max(0.5, E.radius(x)),
      n = E.normal(x, th),
      ku = flat ? 1 / Math.max(0.5, Math.hypot(n[1], n[2])) : 1;
    const a = arc(th);
    const xt = (u, v) => [x + u / ku, th + v / r / D2R];
    return {
      x,
      th,
      h: [x, a],
      r,
      ku,
      xt,
      at: (u, v, lift = 0) => E.point(...xt(u, v), lift),
      normal: (u, v) => E.normal(...xt(u, v)),
      toH: (u, v) => [x + u / ku, a + (v * R) / r],
      from: (X, A) => [(X - x) * ku, (wrapA(A - a) * r) / R],
    };
  };
  const mount = (x, th, lift = 0) => {
    const n = E.normal(x, th),
      t = [0, -Math.sin(th * D2R), Math.cos(th * D2R)],
      f = cross(n, t),
      o = E.point(x, th, lift);
    const M = { origin: o, along: f, up: n, across: t, matrix: [...f, 0, ...n, 0, ...t, 0, ...o, 1] };
    hide(M, 'at', (u, y, v) => mad(mad(mad(o, f, u), n, y), t, v));
    return M;
  };
  const path = (F, pts, lift = 0) => pts.map(([u, v]) => F.at(u, v, lift));
  const list = [],
    rows = [];
  const kindOf = (q) => String(q.kind || '').toLowerCase();
  const fits = (E.fittings || []).filter((q) => q && typeof q === 'object');
  const spots = fits.filter((q) => num(q.x) && num(q.th));
  const blocks = [];
  const block = (x, th, hl, hw, id) =>
    blocks.push({ x, a: arc(th), hl, hw: (hw * R) / Math.max(0.5, E.radius(x)), id });
  const opens = (E.openings || [])
    .map((o) => {
      const x = num(o.x) ? o.x : (o.x0 + o.x1) / 2,
        th = num(o.th) ? o.th : (o.th0 + o.th1) / 2;
      const len = o.len ?? o.x1 - o.x0,
        w = o.w ?? (o.th1 - o.th0) * D2R * R;
      return { id: String(o.id ?? 'opening'), x, th, len, w, corner: o.corner ?? 0.2 };
    })
    .filter((o) => num(o.x) && num(o.th) && num(o.len) && num(o.w));
  for (const o of opens) block(o.x, o.th, o.len / 2 + 0.35, o.w / 2 + 0.35, o.id);
  for (const q of spots) block(q.x, q.th, (q.len || 0.4) / 2 + 0.1, (q.w || 0.4) / 2 + 0.1, q.id);
  for (const w of E.windows) block(w.x, w.th, (w.len || 0.5) / 2 + 0.2, (w.w || 0.4) / 2 + 0.2, w.id);
  if (foot && num(foot.x) && num(foot.th)) block(foot.x, foot.th, 0.25, 0.25, 'foot');
  const railH = rails.map((r) => ({ a: [r.from[0], arc(r.from[1])], b: [r.to[0], arc(r.to[1])] }));
  const races = fits.filter((q) => kindOf(q) === 'raceway' && num(q.x0) && num(q.th));
  let mine = null;
  let seed = 1;
  const density = clamp(num(cfg.density) ? cfg.density : 1, 0.3, 2);
  const pick = (n, full = false) => {
    const lo = full ? 0.8 : n <= 2 ? 0.5 : 0.55,
      hi = n < 8 || full ? 1 : 0.85;
    let first = 0;
    for (let t = 0; t < 24; t++) {
      seed = (seed * 37 + 11) % 997;
      if (!t) first = seed;
      let on = 0,
        sum = 0;
      for (let i = 0; i < n; i++) {
        const s = markVar(i, seed).strength;
        if (s > 0) {
          on++;
          sum += s;
        }
      }
      if (on / n >= lo && on / n <= hi && sum / n > (full ? 0.45 : 0.3) && (full || n < 8 || sum / n < 0.66))
        return seed;
    }
    return first;
  };
  const blocked = (F, u, v) => {
    const [x, a] = F.toH(u, v);
    if (x < E.x0 + 0.06 || x > E.capX - 0.08 || E.edgeDist(x, thOf(a)) < 0.05) return true;
    return (
      races.some(
        (q) => x > q.x0 - 0.05 && x < q.x1 + 0.05 && Math.abs(wrapA(a - arc(q.th))) < (q.w || 0.42) / 2 + 0.06,
      ) ||
      blocks.some(
        (b) => !mine.includes(b.id) && Math.abs(x - b.x) < b.hl - 0.05 && Math.abs(wrapA(a - b.a)) < b.hw - 0.05,
      ) ||
      list.some((q) => {
        if (mine.includes(q.id) || q.tiled || Math.abs(x - q.x) > q.plate.hl + 0.6) return false;
        const [pu, pv] = q.frame.from(x, a),
          S2 = q.surround;
        if (!mine.length && S2 && Math.abs(pu) < S2.hl + 0.04 && Math.abs(pv) < S2.hw + 0.04) return true;
        return q.kind === 'vent'
          ? q.ports.some((p) => Math.hypot(pu - p.u, pv - p.v) < p.collar + 0.06)
          : rrDist(pu, pv, q.plate.hl, q.plate.hw, q.plate.corner) < 0.06;
      })
    );
  };
  const nearRing = (x) =>
    x < E.noseX + 0.1 && Math.abs(x - (E.weld0 + Math.round((x - E.weld0) / E.ring) * E.ring)) < 0.035;
  /* 
                                                                                                                     
                                                                                               
   */
  const row = (F, u, v, dir, n, pitch, len, width, turn = dir, k = 1, kind = 'slot', thin = true, full = false) => {
    const steady = kind !== 'slot';
    n = Math.round(n);
    if (n < 1) return;
    if (thin && n > 2 && kind === 'slot') {
      const L0 = pitch * (n - 1),
        m = Math.max(2, Math.round((n - 1) * 0.75 * density) + 1);
      pitch = L0 / (m - 1);
      n = m;
    }
    const across = Math.abs(Math.sin(turn - dir)) > 0.7;
    turn = across ? dir + Math.PI / 2 : dir;
    const cu = Math.cos(dir),
      cv = Math.sin(dir);
    let s0 = -1;
    for (let i = 0; i <= n; i++) {
      const pu = u + cu * pitch * i,
        pv = v + cv * pitch * i;
      const ok = i < n && !(mine && blocked(F, pu, pv)) && !(Math.abs(cu) > 0.7 && nearRing(F.toH(pu, pv)[0]));
      if (ok && s0 < 0) s0 = i;
      if (!ok && s0 >= 0) {
        rows.push({
          F,
          u: u + cu * pitch * s0,
          v: v + cv * pitch * s0,
          dir,
          n: i - s0,
          pitch,
          len,
          width,
          turn,
          across,
          k,
          kind,
          steady,
          seed: pick(i - s0, full),
        });
        s0 = -1;
      }
    }
  };
  const rowBetween = (F, a, b, pitch, len, width, turn, k, kind) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      n = Math.max(1, Math.round(L / pitch) + 1),
      d = Math.atan2(b[1] - a[1], b[0] - a[0]);
    row(F, a[0], a[1], d, n, n > 1 ? L / (n - 1) : pitch, len, width, turn ?? d, k, kind);
  };
  const markAt = (F, u, v, turn, len, width, V, kind, k, height) => {
    const p = F.at(u, v),
      n = F.normal(u, v);
    const d0 = sub(F.at(u + Math.cos(turn) * 0.01, v + Math.sin(turn) * 0.01), p),
      d = nrm(mad(d0, n, -dot(d0, n))),
      s = cross(n, d);
    const L = len * V.size,
      W = width * (0.5 + 0.5 * V.size);
    return {
      uv: [u, v],
      pos: p,
      normal: n,
      dir: d,
      len: L,
      width: W,
      height,
      strength: V.strength * k,
      kind,
      model: kind === 'slot',
      matrix: [...d, 0, ...s, 0, ...n, 0, ...p, 1],
    };
  };
  const exportRow = (q) => {
    const d = [Math.cos(q.dir), Math.sin(q.dir)],
      e = [q.u + d[0] * q.pitch * (q.n - 1), q.v + d[1] * q.pitch * (q.n - 1)];
    const height = q.kind === 'slot' ? SIZE.dash.height : 0.0006;
    const r = {
      kind: q.kind,
      from: [q.u, q.v],
      to: e,
      count: q.n,
      pitch: q.pitch,
      len: q.len,
      width: q.width,
      height,
      angle: q.turn,
      strength: q.k,
      seed: q.seed,
      steady: !!q.steady,
      from3: q.F.at(q.u, q.v),
      to3: q.F.at(...e),
    };
    hide(r, 'each', () =>
      Array.from({ length: q.n }, (_, i) => {
        const V = markVar(i, q.seed, q.steady),
          a = q.pitch * (i + V.along),
          c = V.across * (q.across ? q.len : q.width) * 0.5;
        return markAt(
          q.F,
          q.u + d[0] * a - d[1] * c,
          q.v + d[1] * a + d[0] * c,
          q.turn + V.turn,
          q.len,
          q.width,
          V,
          q.kind,
          q.k,
          height,
        );
      }).filter((m) => m.strength > 0),
    );
    return r;
  };
  const feature = (kind, id, F, o) => {
    mine = kind === 'opening' ? null : [id, ...(o.ports || []).map((p) => p.id)];
    const sd = seedOf(id);
    seed = sd % 997;
    const f = {
      id: String(id),
      kind,
      x: F.x,
      th: F.th,
      h: F.h,
      seed: sd,
      tiled: E.edgeDist(F.x, F.th) < 0,
      mount: mount(F.x, F.th),
      ...o,
    };
    hide(f, 'frame', F);
    hide(f, 'at', F.at);
    hide(f, 'normal', F.normal);
    hide(f, 'rowStart', rows.length);
    f.scale = { along: F.ku, around: F.r / R };
    return f;
  };
  const done = (f) => {
    hide(f, 'rowEnd', rows.length);
    f.marks = rows.slice(f.rowStart, f.rowEnd).map(exportRow);
    const P = f.plate,
      lift = f.stub ? 0.35 : 0,
      S8 = [
        [0, 0],
        ...outline(P.hl, P.hw, P.corner, Math.max(0.15, (P.hl + P.hw) / 6)).map((q) => [
          q[0] + (P.cu || 0),
          q[1] + (P.cv || 0),
        ]),
      ];
    f.view = rate(S8.map(([u, v]) => ({ p: f.at(u, v, lift), n: f.normal(u, v), r: f.stub ? 0.3 : 0.1 })));
    for (const p of f.ports || []) if (p.mount) p.view = rate([{ p: p.mount.origin, n: p.mount.up, r: p.collar }]);
    list.push(f);
    return f;
  };
  const spansOf = (total, len, a0, at, d) => {
    const K2 = coverOf(d);
    const n = Math.max(1, Math.round(total / len)),
      o = [];
    for (let i = 0; i < n; i++) {
      const s0 = (i / n) * total,
        s1 = ((i + 1) / n) * total,
        m = at((s0 + s1) / 2),
        r = (s1 - s0) / 2;
      const q = K2.rate([{ ...m, r }]);
      if (q.dense)
        o.push({
          s0,
          s1,
          a0: s0 + a0,
          a1: s1 + a0,
          center: m.p,
          r,
          pixel: q.pixel,
          edge: q.edge,
          tier: q.tier,
          shot: q.shot,
        });
    }
    return o;
  };
  const seam = (F, cu, cv, hl, hw, corner, W, a0, more = {}) => {
    corner = Math.min(corner, hl, hw);
    const per = perimeter(hl, hw, corner);
    const P = { cu, cv, hl, hw, corner, ...W, length: per.total, a0, ...more };
    const sh = (pts) => pts.map(([u, v]) => [u + cu, v + cv]);
    P.outline = path(F, sh(outline(hl, hw, corner, 0.1)));
    hide(P, 'path', (step = 0.02, lift = 0) => path(F, sh(outline(hl, hw, corner, step)), lift));
    hide(P, 'samples', (step = 0.01) => {
      const n = Math.max(8, Math.ceil(per.total / step));
      return Array.from({ length: n + 1 }, (_, i) => {
        const s = (i / n) * per.total,
          [u, v, nu, nv] = per.at(s),
          p = F.at(u + cu, v + cv),
          N = F.normal(u + cu, v + cv);
        const o0 = sub(F.at(u + cu + nu * 0.01, v + cv + nv * 0.01), p),
          o = nrm(mad(o0, N, -dot(o0, N)));
        const A = along(s + a0, W),
          d0 = sub(F.at(u + cu - nv * 0.01, v + cv + nu * 0.01), p);
        return {
          a: s + a0,
          uv: [u + cu, v + cv],
          pos: p,
          normal: N,
          out: o,
          dir: nrm(mad(d0, N, -dot(d0, N))),
          shift: A.shift,
          width: W.width * A.scale,
          strength: A.strength,
        };
      });
    });
    /*                                                                                                                                                   */
    hide(P, 'spans', (len = 0.5, d) =>
      spansOf(
        per.total,
        len,
        a0,
        (s) => {
          const [u, v] = per.at(s);
          return { p: F.at(u + cu, v + cv), n: F.normal(u + cu, v + cv) };
        },
        d,
      ),
    );
    hide(P, 'dist', (u, v) => rrDist(u - cu, v - cv, hl, hw, corner));
    hide(P, 'height', (u, v, fine) =>
      bead(perimAt(u - cu, v - cv, hl, hw, corner) + a0, rrDist(u - cu, v - cv, hl, hw, corner), W, fine),
    );
    return P;
  };
  const plateOf = (f, hl, hw, corner, W, more = {}) =>
    seam(f.frame, more.cu || 0, more.cv || 0, hl, hw, corner, W, (f.seed % 97) * 3.7, more);
  const rimOf = (f, hl, hw, corner, width, tone, W) => {
    corner = Math.min(corner, hl, hw);
    const r = { hl, hw, corner, width, tone, outline: path(f.frame, outline(hl, hw, corner, 0.06)) };
    if (W)
      r.weld = seam(f.frame, 0, 0, hl + 0.004, hw + 0.004, corner + 0.004, W, (f.seed % 97) * 3.7 + 11, {
        fillet: true,
      });
    return r;
  };
  const ringOf = (F, cu, cv, hl, hw, corner, T, kind = 'tooth', k = 1, part = [0, 1]) => {
    const tl = hl - T.inset,
      tw = hw - T.inset,
      tc = Math.max(0.02, corner - T.inset),
      per = perimeter(tl, tw, tc);
    const span = (part[1] - part[0]) * per.total,
      nT = Math.max(2, Math.round((span / T.pitch) * density));
    const R2 = {
      count: nT,
      pitch: span / nT,
      len: T.len,
      width: T.width,
      inset: T.inset,
      height: T.height,
      strength: k,
      seed: pick(nT),
      steady: true,
      kind,
    };
    hide(R2, 'ring', { F, cu, cv, hl: tl, hw: tw, r: tc, s0: part[0] * per.total, per });
    hide(R2, 'each', () =>
      Array.from({ length: nT }, (_, i) => {
        const V = markVar(i, R2.seed, true),
          [u, v, nu, nv] = per.at(R2.ring.s0 + (i + 0.5 + V.along) * R2.pitch);
        const c = V.across * T.len * 0.5;
        return markAt(
          F,
          cu + u + nu * c,
          cv + v + nv * c,
          Math.atan2(nv, nu) + V.turn,
          T.len,
          T.width,
          V,
          kind,
          k,
          T.height,
        );
      }).filter((m) => m.strength > 0),
    );
    return R2;
  };
  const teethOn = (f, T, kind) => (f.teeth = ringOf(f.frame, 0, 0, f.plate.hl, f.plate.hw, f.plate.corner, T, kind));
  const comb = (F, a, b, k = 1, len = SIZE.stitch.len) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      n = Math.max(2, Math.round((L / SIZE.stitch.pitch) * density) + 1),
      d = Math.atan2(b[1] - a[1], b[0] - a[0]);
    row(F, a[0], a[1], d, n, L / (n - 1), len, SIZE.stitch.width, d + Math.PI / 2, k, 'stitch', false);
  };
  const S = SIZE,
    D = S.dash;
  let under = null;
  const steelMarks = (x0, x1) => {
    if (under === null) {
      const G0 = globalThis.__skinFeatures;
      under = G0?.under || [];
      try {
        const M = src?.mods?.steel;
        if (typeof M?.marks === 'function' && !under.length) {
          under =
            M.marks(src, { x0: Math.min(...opens.map((o) => o.x)) - 4, x1: Math.max(...opens.map((o) => o.x)) + 4 }) ||
            [];
          if (G0 && under.length) G0.under = under;
        }
      } catch {
        under = [];
      }
    }
    return under.filter((m) => m.x > x0 && m.x < x1);
  };
  for (const o of opens) {
    const F = frame(o.x, o.th);
    const fr = /bay/i.test(o.id) ? 0.14 : /hatch|lock/i.test(o.id) ? 0.11 : 0.12;
    const m = fr + (cfg.margin ?? S.plate.margin);
    let mm = m;
    const half = [o.len / 2, o.w / 2];
    if (cfg.margin === undefined)
      for (const r of railH) {
        const A = F.from(...r.a),
          B = F.from(...r.b);
        for (const ax of [0, 1]) {
          const o2 = 1 - ax;
          if (Math.abs(A[ax] - B[ax]) > 0.05) continue;
          const lo = Math.min(A[o2], B[o2]),
            hi = Math.max(A[o2], B[o2]);
          if (Math.min(hi, half[o2]) - Math.max(lo, -half[o2]) < half[o2] * 0.6) continue;
          const d = Math.abs(A[ax]) - half[ax];
          if (d > fr && d < m + 0.1 && d + S.plate.clear < 0.45) mm = Math.max(mm, d + S.plate.clear);
        }
      }
    let ck = 0.7;
    if (cfg.margin === undefined && railH.length) {
      const pts = [];
      for (const r of railH) {
        const A = F.from(...r.a),
          B = F.from(...r.b),
          n = Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / 0.04);
        for (let i = 0; i <= n; i++) {
          const u = lerp(A[0], B[0], i / n),
            v = lerp(A[1], B[1], i / n);
          if (Math.abs(u) < half[0] + 0.7 && Math.abs(v) < half[1] + 0.7) pts.push([u, v]);
        }
      }
      const gapAt = (g, k) => {
        let d = 9;
        for (const [u, v] of pts) d = Math.min(d, Math.abs(rrDist(u, v, half[0] + g, half[1] + g, o.corner + g * k)));
        return d;
      };
      let best = Math.min(gapAt(mm, ck), 0.14),
        bm = mm;
      if (pts.length)
        for (let g = mm; g < mm + 0.081; g += 0.01)
          for (const k of [0.7, 0.55, 0.4, 0.25]) {
            const s = Math.min(gapAt(g, k), 0.14) - (g - mm) * 0.3 - (0.7 - k) * 0.02;
            if (s > best + 1e-4) {
              best = s;
              bm = g;
              ck = k;
            }
          }
      mm = bm;
    }
    const hl = o.len / 2 + mm,
      hw = o.w / 2 + mm,
      corner = Math.min(o.corner + mm * ck, hl, hw);
    const theirs0 = ship8 && /hatch|lock/i.test(o.id) && cfg.hatchPlate !== true;
    const f = feature('opening', o.id, F, { opening: { hl: o.len / 2, hw: o.w / 2, corner: o.corner, frame: fr } });
    if (theirs0) {
      const e = 0.109;
      f.by = 'ship';
      f.skip = true;
      f.plate = plateOf(f, o.len / 2 + e, o.w / 2 + e, o.corner + e, S.weld, {
        margin: e,
        thick: 0.0045,
        tone: 1,
        by: 'ship',
        width: 0.01,
        height: 0.0024,
      });
      hide(f.plate, 'spans', () => []);
      f.rim = rimOf(f, o.len / 2 + e, o.w / 2 + e, o.corner + e, 0.02, 'ship');
    } else {
      f.plate = plateOf(f, hl, hw, corner, S.handWeld, { margin: mm, thick: S.plate.thick, tone: 0.95 });
      f.rim = rimOf(f, o.len / 2 + fr, o.w / 2 + fr, o.corner + fr, 0.02, 'weld', S.weld);
      teethOn(f, S.teeth);
    }
    const G = S.stringer,
      lo = o.x > E.zones.bay[0] ? E.zones.bay[0] + 0.08 : E.x0 + 0.2;
    f.stringers = [];
    const theirs = steelMarks(o.x - hl - 0.5, o.x + hl + 0.5).map((m) => F.from(m.x, arc(m.th)));
    for (const side of [-1, 1]) {
      let prev = -1;
      G.offsets.forEach((off, k) => {
        let best = off,
          bs = 1e9;
        const col = theirs.filter((q) => q[1] * side > hw && q[1] * side < hw + 0.5);
        if (col.length)
          for (let t = Math.max(0.06, off - 0.04, prev + 0.09); t < Math.max(off, prev + 0.09) + 0.1; t += 0.005) {
            let gap = 0.06;
            for (const q of col) gap = Math.min(gap, Math.abs(q[1] * side - hw - t));
            const sc = -gap * 4 + Math.abs(t - off) * 0.5;
            if (sc < bs) {
              bs = sc;
              best = t;
            }
          }
        prev = best;
        const v = side * (hw + best),
          a = F.toH(0, v)[1];
        if (E.edgeDist(o.x, thOf(a)) < 0.12) return;
        if (blocks.some((b) => b.id !== o.id && Math.abs(o.x - b.x) < b.hl && Math.abs(wrapA(a - b.a)) < b.hw)) return;
        const reach = (sgn, want) => {
          let d = 0;
          for (let s = 0.05; s <= want + 1e-6; s += 0.05) {
            const x = o.x + sgn * (hl + s);
            if (x < lo || x > E.capX - 0.3 || E.edgeDist(x, thOf(a)) < 0.12) break;
            if (blocks.some((b) => b.id !== o.id && Math.abs(x - b.x) < b.hl && Math.abs(wrapA(a - b.a)) < b.hw)) break;
            d = s;
          }
          return d;
        };
        const cut = k * 0.4;
        const u0 = -(hl + Math.max(0, reach(-1, G.aft) - cut)),
          u1 = hl + Math.max(0, reach(1, G.fore) - cut);
        rowBetween(F, [u0, v], [u1, v], G.pitch / density, G.len, G.width, 0, k ? 0.7 : 1, 'dot');
        f.stringers.push({ v, u0, u1 });
      });
    }
    done(f);
  }
  const square = (F, B, k, skip = []) => {
    const [u0, u1, v0, v1] = B,
      P = 0.085 / density;
    const side = (a, b, len, inset) => {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
        n = Math.max(3, Math.round(L / P) + 1),
        p = L / (n - 1),
        d = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const i0 = inset ? 1 : 0,
        m = n - 2 * i0;
      row(
        F,
        a[0] + Math.cos(d) * p * i0,
        a[1] + Math.sin(d) * p * i0,
        d,
        m,
        p,
        len,
        0.014,
        Math.PI / 2,
        k,
        'slot',
        false,
        true,
      );
    };
    if (!skip.includes('v0')) side([u0, v0], [u1, v0], 0.032, false);
    if (!skip.includes('v1')) side([u0, v1], [u1, v1], 0.032, false);
    if (!skip.includes('u0')) side([u0, v0], [u0, v1], 0.03, true);
    if (!skip.includes('u1')) side([u1, v0], [u1, v1], 0.03, true);
  };
  const flanks = (F, hl, hw, k = 1) => {
    for (const s of [-1, 1]) {
      const n = Math.max(3, Math.round((hl * 2.1) / 0.1)),
        p = 0.1;
      row(F, (-(n - 1) / 2) * p, s * (hw + 0.08), 0, n, p, 0.04, D.width, Math.PI / 2, k);
      const n2 = Math.max(2, n - 4);
      row(F, (-(n2 - 1) / 2) * p, s * (hw + 0.19), 0, n2, p, 0.034, D.width, Math.PI / 2, k * 0.7);
    }
    for (const s of [-1, 1]) {
      const n = Math.max(2, Math.round((hw * 1.5) / 0.11));
      row(F, s * (hl + 0.08), (-(n - 1) / 2) * 0.11, Math.PI / 2, n, 0.11, 0.034, D.width, Math.PI / 2, k * 0.7);
    }
  };
  const patch = (F, hl, hw, k = 1) => {
    for (const s of [-1, 1]) {
      const n = Math.max(3, Math.round((hl * 2 + 0.16) / 0.085));
      row(F, (-(n - 1) / 2) * 0.085, s * (hw + 0.08), 0, n, 0.085, 0.034, 0.015, Math.PI / 2, k);
      const e = Math.max(0.05, hw - 0.03),
        m = Math.max(2, Math.round((e * 2) / 0.08) + 1);
      row(F, s * (hl + 0.08), -e, Math.PI / 2, m, (2 * e) / (m - 1), 0.03, 0.014, Math.PI / 2, k * 0.8);
    }
  };
  const vents = spots.filter((q) => kindOf(q) === 'vent');
  const used = new Set();
  for (const q of spots) {
    const kind = kindOf(q),
      id = q.id ?? `${kind}${list.length}`;
    if (used.has(q)) continue;
    const L = (q.len || 0.5) / 2,
      W = (q.w || q.len || 0.5) / 2;
    if (kind === 'vent') {
      const F0 = frame(q.x, q.th, true);
      const grp = vents.filter(
        (o) => !used.has(o) && Math.hypot(o.x - q.x, (wrapA(arc(o.th) - F0.h[1]) * F0.r) / R) < 0.6,
      );
      grp.forEach((o) => used.add(o));
      const V = S.vent;
      const loc = grp.map((o) => [
        (o.x - q.x) * F0.ku,
        (wrapA(arc(o.th) - F0.h[1]) * F0.r) / R,
        o.r || (o.len || 0.3) / 3,
      ]);
      let ck = 1 + V.collar;
      if (own && !cfg.legacySite)
        for (const a of loc)
          for (const b of loc)
            if (a !== b)
              ck = Math.max(1.18, Math.min(ck, (Math.hypot(a[0] - b[0], a[1] - b[1]) - 0.075) / (a[2] + b[2])));
      const ext = (i) => [Math.min(...loc.map((p) => p[i] - p[2] * ck)), Math.max(...loc.map((p) => p[i] + p[2] * ck))];
      const [eu, ev] = [ext(0), ext(1)],
        cu = (eu[0] + eu[1]) / 2,
        cv = (ev[0] + ev[1]) / 2;
      const F = grp.length > 1 ? frame(...F0.xt(cu, cv), true) : F0;
      const ports = loc.map((p, i) => {
        const r = p[2],
          g = grp[i],
          tilt = own && r < 0.1 ? 25 : 0;
        return {
          id: String(g.id ?? id),
          u: p[0] - cu,
          v: p[1] - cv,
          r,
          collar: r * ck,
          x: g.x,
          th: g.th,
          mount: mount(g.x, g.th),
          part: 'ft-rims',
          height: own ? V.height : 0.022,
          depth: r * V.depth,
          wall: V.wall,
          round: V.round,
          tilt,
          bore: tilt ? [-Math.sin(tilt * D2R), -Math.cos(tilt * D2R), 0] : [0, -1, 0],
          cut: { mount: mount(g.x, g.th), hl: r * 1.5 + 0.01, hw: r * 1.5 + 0.01, y0: -0.05, y1: 0.05 },
        };
      });
      const f = feature('vent', id, F, { ports, strength: q.k ?? 1, replaces: own });
      ports.forEach((p, i) => {
        p.weld = seam(
          F,
          p.u,
          p.v,
          p.collar + 0.006,
          p.collar + 0.006,
          p.collar + 0.006,
          S.weld,
          (f.seed % 97) * 3.7 + i * 5.3,
        );
      });
      const hl = (eu[1] - eu[0]) / 2,
        hw = (ev[1] - ev[0]) / 2;
      f.rim = rimOf(f, ports[0].collar, ports[0].collar, ports[0].collar, 0.03, 'tan');
      f.plate = Object.create(
        ports[0].weld,
        Object.getOwnPropertyDescriptors({ ...ports[0].weld, style: 'ports', tone: 1 }),
      );
      const sq = ports.map((p, i) => {
        const h = clamp(p.collar + 0.1, 0.22, 0.3);
        return { p, B: [p.u - h, p.u + h, p.v - h, p.v + h], skip: [], k: 0.7 + 0.25 * (grp[i].k ?? 1) };
      });
      for (const o of sq)
        for (const i of [0, 1]) {
          const x = F.toH(o.B[i], 0)[0],
            w = E.weld0 + Math.round((x - E.weld0) / E.ring) * E.ring;
          if (x < E.noseX + 0.1 && Math.abs(x - w) < 0.05) {
            const sg = i ? 1 : -1,
              inner = (w - sg * 0.055 - F.x) * F.ku;
            o.B[i] = (inner - o.p.u) * sg > o.p.collar + 0.05 ? inner : (w + sg * 0.055 - F.x) * F.ku;
          }
        }
      for (let i = 0; i < sq.length; i++)
        for (let j = i + 1; j < sq.length; j++) {
          const A = sq[i],
            Z = sq[j];
          if (A.B[0] > Z.B[1] + 0.06 || Z.B[0] > A.B[1] + 0.06 || A.B[2] > Z.B[3] + 0.06 || Z.B[2] > A.B[3] + 0.06)
            continue;
          const ax = Math.abs(A.p.u - Z.p.u) > Math.abs(A.p.v - Z.p.v) ? 0 : 2,
            c = (q) => (ax ? q.p.v : q.p.u);
          const [lo, hi] = c(A) < c(Z) ? [A, Z] : [Z, A];
          const mid = (c(lo) + lo.p.collar + c(hi) - hi.p.collar) / 2;
          lo.B[ax + 1] = hi.B[ax] = mid;
          const o = 2 - ax,
            [big, small] = lo.B[o + 1] - lo.B[o] >= hi.B[o + 1] - hi.B[o] ? [lo, hi] : [hi, lo];
          if (small.B[o] > big.B[o] - 0.04 && small.B[o + 1] < big.B[o + 1] + 0.04)
            small.skip.push((ax ? 'v' : 'u') + (small === lo ? 1 : 0));
        }
      sq.forEach((o) => {
        o.p.surround = {
          shape: 'square',
          cu: (o.B[0] + o.B[1]) / 2 - o.p.u,
          cv: (o.B[2] + o.B[3]) / 2 - o.p.v,
          hl: (o.B[1] - o.B[0]) / 2,
          hw: (o.B[3] - o.B[2]) / 2,
        };
      });
      f.surround = {
        shape: 'square',
        hl: Math.max(...sq.flatMap((o) => [-o.B[0], o.B[1]])),
        hw: Math.max(...sq.flatMap((o) => [-o.B[2], o.B[3]])),
      };
      if (!f.tiled) for (const o of sq) square(F, o.B, o.k, o.skip);
      done(f);
    } else if (kind === 'thruster' || kind === 'rcs') {
      const F = frame(q.x, q.th, true),
        s = q.scale ?? 1,
        pair = !!q.pair,
        T = S.thruster;
      const lee = arc(q.th) >= 0 ? -1 : 1;
      let f;
      const LS = cfg.legacySite,
        legacy =
          own &&
          LS &&
          q.x > LS.x0 - 1.3 &&
          q.x < LS.x1 + 1.3 &&
          Math.atan2(Math.sin(q.th * D2R), Math.cos(q.th * D2R)) / D2R > LS.th0 - 5 &&
          (q.th > 180 ? q.th - 360 : q.th) < LS.th1 + 5;
      if (legacy) {
        const P = pair
          ? [
              [-0.16, 0, 0.08],
              [0.16, 0, 0.08],
            ]
          : [
              [-0.25, 0, 0.09],
              [0.05, -0.13, 0.07],
              [0.05, 0.13, 0.07],
              [0.28, 0, 0.09],
            ];
        f = feature('thruster', id, F, {
          size: s,
          pair,
          strength: q.k ?? 0.8,
          replaces: true,
          round: true,
          face: { hl: L, hw: W, lift: 0.006, part: 'ft-plates' },
          cut: { mount: mount(q.x, q.th), hl: L + 0.02, hw: W + 0.02, y0: -0.06, y1: 0.08 },
          ports: P.map(([u, v, r], i) => {
            const blow = pair ? (i ? -1 : 1) : v < 0 ? -1 : 1;
            return {
              u: u * s,
              v: v * s,
              r: r * s,
              hl: r * s,
              hw: r * s,
              stretch: 1,
              collar: r * 1.3 * s,
              lip: r * 0.3 * s,
              lift: 0.03,
              tilt: 17,
              depth: r * s * 3,
              flare: 0.1,
              blow: [0, blow],
              bore: [0, -Math.cos(0.3), -blow * Math.sin(0.3)],
            };
          }),
        });
        f.rim = rimOf(f, L, W, 0.012, 0.05, 'scorch');
        f.plate = plateOf(f, L + 0.08, W + 0.08, 0.1, S.handWeld, { thick: S.plate.thick, tone: 0.96 });
        f.surround = { shape: pair ? 'patch' : 'flanks', hl: L + 0.28, hw: W + 0.3 };
        if (!f.tiled) (pair ? patch : flanks)(F, L + 0.08, W + 0.08, 0.9);
      } else if (own) {
        const Q = pair
          ? [
              [-0.16, 0, 0.27, 1],
              [0.16, 0, 0.27, -1],
            ]
          : [
              [-0.25, 0, 0.36, 1],
              [0.05, -0.13, 0.2, -1],
              [0.05, 0.13, 0.2, 1],
              [0.28, 0, 0.32, -1],
            ];
        const ports = Q.map(([u, v, l, sg]) => {
          const len = l * s,
            wid = len / T.ratio,
            blow = pair ? -sg * lee : sg,
            t = T.tilt * D2R;
          return {
            u: u * s,
            v: v * s,
            r: wid / 2,
            hl: wid / 2,
            hw: len / 2,
            stretch: T.ratio,
            collar: wid / 2 + T.lip,
            lip: T.lip,
            lift: 0.012,
            tilt: T.tilt,
            depth: wid * T.depth,
            flare: T.flare,
            blow: [0, blow],
            bore: [0, -Math.cos(t), -blow * Math.sin(t)],
          };
        });
        f = feature('thruster', id, F, {
          size: s,
          pair,
          strength: q.k ?? 0.8,
          replaces: true,
          ports,
          face: { hl: L, hw: W, lift: 0.004, part: 'ft-plates' },
          cut: { mount: mount(q.x, q.th), hl: L + 0.02, hw: W + 0.02, y0: -0.06, y1: 0.08 },
        });
        const dl = L + 0.1,
          dw = W + 0.1;
        f.rim = rimOf(f, L, W, 0.06, 0.05, 'scorch');
        f.plate = plateOf(f, dl, dw, Math.min(dl, dw) * 0.6, S.handWeld, { thick: S.plate.thick, tone: 0.96 });
        f.surround = { shape: pair ? 'patch' : 'flanks', hl: dl + 0.2, hw: dw + 0.22 };
        if (!f.tiled) (pair ? patch : flanks)(F, dl - 0.01, dw, 0.9);
      } else {
        const P = pair
          ? [
              [-0.16, 0, 0.08],
              [0.16, 0, 0.08],
            ]
          : [
              [-0.25, 0, 0.09],
              [0.05, -0.13, 0.07],
              [0.05, 0.13, 0.07],
              [0.28, 0, 0.09],
            ];
        f = feature('thruster', id, F, {
          size: s,
          pair,
          strength: q.k ?? 0.8,
          replaces: false,
          face: { hl: L, hw: W, lift: 0.02, part: 'ft-plates' },
          ports: P.map(([u, v, r]) => ({
            u: u * s,
            v: v * s,
            r: r * s,
            hl: r * s,
            hw: r * s,
            collar: r * 1.3 * s,
            lift: 0.045,
            blow: [0, 0],
            bore: [0, -1, 0],
          })),
        });
        f.rim = rimOf(f, L, W, 0.01, 0.05, 'scorch');
        f.plate = plateOf(f, L + 0.07, W + 0.07, 0.08, S.handWeld, { tone: 0.97 });
        f.surround = { shape: pair ? 'patch' : 'flanks', hl: L + 0.2, hw: W + 0.32 };
        if (!f.tiled) (pair ? patch : flanks)(F, L + 0.07, W + 0.07, 0.9);
      }
      done(f);
    } else if (kind === 'drogue') {
      const F = frame(q.x, q.th),
        hl = L * 1.5,
        hw = W * 1.3;
      const f = feature('drogue', id, F, {
        shroud: { hl, hw, height: 0.22, flat: 0.5 },
        socket: { r: 0.22, lift: 0.24, mount: mount(q.x, q.th, 0.2), part: 'ft-rims' },
      });
      f.rim = rimOf(f, hl, hw, 0.03, 0.03, 'weld', S.weld);
      f.plate = plateOf(f, hl + 0.08, hw + 0.08, 0.12, S.handWeld, { thick: S.plate.thick, tone: 0.96 });
      f.surround = { shape: 'flanks', hl: hl + 0.1, hw: hw + 0.3 };
      if (!f.tiled) flanks(F, hl + 0.07, hw + 0.08, 1);
      done(f);
    } else if (kind === 'antenna') {
      const F = frame(q.x, q.th);
      const f = feature('antenna', id, F, { face: { hl: L, hw: W, corner: 0.1, lift: 0.018 } });
      f.rim = rimOf(f, L + 0.03, W + 0.03, 0.13, 0.025, 'weld', S.weld);
      f.plate = plateOf(f, L + 0.1, W + 0.1, 0.18, S.weld, { tone: 0.98 });
      done(f);
    } else if (kind === 'catch' || kind === 'pin') {
      const F = frame(q.x, q.th),
        M = mount(q.x - 0.05, q.th, 0.14);
      const f = feature('catch', id, F, {
        replaces: own,
        fairing: { x: q.x + 0.1, hl: 0.8, hw: 0.375, height: 0.2, flat: 0.3 },
        block: { hl: 0.21, hw: 0.2, mount: M },
      });
      if (own) {
        f.stub = {
          u0: -0.2,
          u1: 0.36,
          hw: 0.17,
          height: 0.27,
          top: 0.16,
          tile: 0.13,
          part: 'ft-pins',
          pad: {
            u: -0.2,
            hl: 0.15,
            hw: 0.1,
            y: 0.15,
            thick: 0.05,
            chamfer: 0.008,
            gap: 0.008,
            holes: [
              [-0.08, 0.15, 0.013],
              [0.08, 0.15, 0.013],
            ],
            part: 'ft-pads',
          },
        };
        f.cut = { mount: M, hl: 0.3, hw: 0.25, y0: -0.1, y1: 0.35 };
      } else
        f.collar = {
          hl: 0.32,
          hw: 0.27,
          corner: 0.07,
          inner: [0.2, 0.14],
          lift: 0.035,
          bolts: 12,
          part: 'ft-plates',
          ...S.weld,
        };
      const lee = F.h[1] >= 0 ? -1 : 1,
        inTiles = (-E.edgeDist(F.x, F.th) * F.r) / R;
      f.rim = rimOf(f, 0.8, 0.375, 0.3, 0.04, 'weld');
      f.plate = plateOf(f, 1.08, 0.6, 0.56, S.handWeld, { thick: S.plate.thick, tone: 0.96 });
      f.surround = { shape: 'catch', hl: 1.6, hw: 0.9 };
      if (inTiles < 0.6) {
        if (inTiles > 0) f.tiled = false;
        teethOn(f, S.plug, 'plug');
        f.rings = [
          [0.41, 0.05],
          [0.47, 0.055],
        ].map(([rr, pitch]) =>
          ringOf(F, -0.5, 0, rr, rr, rr, { pitch, len: 0.026, width: 0.016, inset: 0, height: 0.0006 }, 'plug', 0.85, [
            0.5 - 0.18,
            0.5 + 0.18,
          ]),
        );
        for (const [u, e] of [
          [-1.26, 0.55],
          [-1.48, 0.68],
        ])
          comb(F, [u, -e], [u, e]);
        comb(F, [-0.8, lee * 0.78], [0.8, lee * 0.78], 0.7, 0.09);
      }
      done(f);
    } else if (kind === 'qd') {
      const F = frame(q.x, q.th, true);
      const f = feature('qd', id, F, { face: { hl: L, hw: W, lift: 0.18 } });
      f.rim = rimOf(f, L, W, 0.04, 0.03, 'weld');
      f.plate = plateOf(f, L + 0.2, W + 0.2, 0.23, S.handWeld, { thick: S.plate.thick, tone: 0.95 });
      done(f);
    }
  }
  const loose = [];
  const group = (kind, id, ids, fn) => {
    mine = ids;
    seed = seedOf(id) % 997;
    const r0 = rows.length;
    fn();
    const marks = rows.slice(r0).map(exportRow);
    loose.push({
      id,
      kind,
      marks,
      view: rate(
        marks.flatMap((m) =>
          [m.from3, m.to3].map((p) => {
            const l = Math.hypot(p[1], p[2]) || 1;
            return { p, n: [0, p[1] / l, p[2] / l], r: 0.1 };
          }),
        ),
      ),
    });
  };
  const wins = (E.windows || []).filter((w) => num(w.x) && num(w.th));
  if (wins.length && cfg.windows !== false) {
    const byRow = new Map();
    for (const w of wins) {
      const k = w.row ?? Math.round(w.x);
      (byRow.get(k) || byRow.set(k, []).get(k)).push(w);
    }
    for (const [k, G] of byRow) {
      const A = G.map((w) => arc(w.th)),
        w0 = G[0],
        mid = (Math.min(...A) + Math.max(...A)) / 2,
        F = frame(w0.x, thOf(mid));
      const e = (w0.frame || 0.1) + 0.14,
        hl = (w0.len || 0.5) / 2 + e,
        hw = (((Math.max(...A) - Math.min(...A)) / 2) * F.r) / R + (w0.w || 0.4) / 2 + e;
      group(
        'windows',
        `windows${k}`,
        G.map((w) => w.id),
        () => {
          for (const s of [-1, 1]) {
            rowBetween(F, [s * hl, -hw], [s * hl, hw], 0.17, 0.03, 0.014, Math.PI / 2, 0.55);
          }
        },
      );
    }
  }
  for (const q of races) {
    const F = frame((q.x0 + q.x1) / 2, q.th),
      sg = Math.sign(F.h[1]) || 1,
      v = sg * ((q.w || 0.42) / 2 + 0.16);
    group('brackets', `${q.id ?? 'raceway'}-brackets`, [], () => {
      for (let x = E.weld0 + 0.9; x < q.x1 - 0.5; x += E.ring)
        if (x > q.x0 + 0.5) row(F, x - F.x - 0.09, v - sg * 0.04, 0, 2, 0.18, 0.036, 0.015, 0, 0.7);
    });
  }
  mine = null;
  const RW = S.raceway,
    raceways = [];
  for (const q of fits) {
    if (kindOf(q) !== 'raceway' || !num(q.x0) || !num(q.x1) || !num(q.th)) continue;
    const w = q.w || 0.42,
      len = q.x1 - q.x0,
      pitch = cfg.joint ?? RW.joint;
    const taper = (x) => Math.min(1, 0.1 + Math.min(x - q.x0, q.x1 - x) / RW.taper);
    const side = [0, -Math.sin(q.th * D2R), Math.cos(q.th * D2R)];
    const run = len - 2 * RW.taper,
      n = Math.max(0, Math.floor(run / pitch));
    const first = q.x0 + RW.taper + (run - n * pitch) / 2;
    const joints = Array.from({ length: n + 1 }, (_, i) => first + i * pitch);
    const top = 0.28 * w;
    const per = Math.max(2, Math.round(pitch / RW.bolt));
    const r = {
      id: String(q.id ?? 'raceway'),
      kind: 'raceway',
      x0: q.x0,
      x1: q.x1,
      th: q.th,
      arc: arc(q.th),
      w,
      height: RW.height,
      taper: RW.taper,
      section: RACE_SECTION.map(([a, b]) => [a * w, b * RW.height - 0.01]),
      pitch,
      gap: RW.gap,
      joints,
      part: `ft-${q.id ?? 'raceway'}`,
      seed: seedOf(q.id),
      covers: joints.slice(1).map((x, i) => ({ x0: joints[i], x1: x })),
      bolts: {
        r: RW.boltR,
        pitch: pitch / per,
        perCover: per,
        rows: [-(top - RW.boltInset), top - RW.boltInset],
        across: 0.035,
        acrossCount: 3,
      },
    };
    hide(r, 'at', (x, a, b, e = 0) => {
      const t = taper(x);
      return mad(E.point(x, q.th, b * t + e - 0.01), side, a * (0.7 + 0.3 * t));
    });
    hide(r, 'taperAt', taper);
    hide(r, 'side', side);
    hide(r, 'up', E.normal((q.x0 + q.x1) / 2, q.th));
    hide(r.bolts, 'each', () => {
      const o = [],
        B = r.bolts;
      for (const c of r.covers) {
        for (let i = 0; i < per; i++)
          for (const a of B.rows)
            o.push({
              x: c.x0 + (i + 0.5) * B.pitch,
              a,
              pos: r.at(c.x0 + (i + 0.5) * B.pitch, a, RW.height),
              normal: r.up,
            });
        for (const x of [c.x0 + B.across, c.x1 - B.across])
          for (let i = 1; i <= B.acrossCount; i++) {
            const a = lerp(B.rows[0], B.rows[1], i / (B.acrossCount + 1));
            o.push({ x, a, pos: r.at(x, a, RW.height), normal: r.up });
          }
      }
      return o;
    });
    const up = r.up;
    for (const c of r.covers)
      c.view = rate([c.x0, (c.x0 + c.x1) / 2, c.x1].map((x) => ({ p: r.at(x, 0, RW.height), n: up, r: w / 2 })));
    r.view = rate([r.x0 + 0.5, r.x1 - 0.5, ...joints].map((x) => ({ p: r.at(x, 0, RW.height), n: up, r: w / 2 })));
    raceways.push(r);
  }
  const hinges = [];
  const FL = (E.flaps || []).filter((q) => q.outline?.length === 4 && q.dir && q.up).slice(0, 4);
  FL.forEach((F, index) => {
    const a = F.a,
      b = F.b,
      ab = sub(b, a),
      len = len3(ab),
      axis = nrm(ab),
      T0 = (F.thick || 0.5) / 2;
    const xa = F.xa ?? a[0],
      xb = F.xb ?? b[0];
    const aft = xa < 0 || xa < E.x0 + 10;
    const Z = aft ? S.hinge.aft : S.hinge.fwd,
      G = S.hinge;
    let out = nrm(cross(axis, F.up));
    if (dot(out, F.dir) < 0) out = mul(out, -1);
    const up = nrm(cross(out, axis)),
      upv = dot(up, F.up) < 0 ? mul(up, -1) : up;
    const lee = F.lee ?? 0.6,
      lip = T0 + (aft ? 0.07 : 0.05);
    const gap = Z.gap * (cfg.gap ?? 1);
    const side = Math.sign(arc(F.th)) || 1;
    const P = (s, d, w = 0) => mad(mad(mad(a, axis, s), out, d), upv, w);
    let sEnd = len - 0.3;
    if (F.fromEdge)
      for (let s = len * 0.5; s < len; s += 0.05) {
        const q = sub(P(s, gap + 0.05, 0), a);
        if (F.fromEdge(q[0], dot(q, F.dir)) < (F.wrapW ?? 0.4) + 0.06) {
          sEnd = Math.min(sEnd, s);
          break;
        }
      }
    let at;
    if (aft)
      at = (
        Math.abs(len - 12) < 1
          ? [0.1, 0.36, 0.62, 0.86]
          : Array.from(
              { length: Math.max(2, Math.round(len / Z.pitch)) },
              (_, i, A) => 0.1 + (0.78 * i) / (A.length - 1),
            )
      ).map((t) => ({ t, len: Z.knuckle }));
    else {
      const n = Math.max(3, Math.round((len * 0.7) / Z.pitch) + 1);
      at = Array.from({ length: n }, (_, i) => {
        const mid = i > 0 && i < n - 1;
        return { t: 0.06 + (0.72 * i) / (n - 1), len: mid ? Z.knuckle : Z.single, double: mid };
      });
    }
    const wB = dot(ab, F.up);
    const half = (s, d) => T0 * lerp(1, F.tipK ?? 0.75, clamp(d / (F.reach || F.span || 3), 0, 1));
    const faceW = (s, d) => {
      if (!F.atSC) return half(s, d);
      const q = sub(P(s, d, T0), a);
      return dot(sub(F.atSC(q[0], dot(q, F.dir), 1), a), upv);
    };
    const last = Math.max(...at.map((k) => k.t * len + k.len / 2 + 0.15));
    if (last > sEnd) {
      const t0 = at[0].t,
        k1 = ((sEnd - 0.15 - at[at.length - 1].len / 2) / len - t0) / (at[at.length - 1].t - t0);
      for (const k of at) k.t = t0 + (k.t - t0) * k1;
    }
    const knuckles = at.map((k, i) => {
      const s = k.t * len,
        c = P(s, 0, 0),
        fw = faceW(s, gap * 0.5);
      const th = G.plate * (aft ? 1 : 0.9),
        inner = k.double ? 0.3 : aft ? G.between : 0.11;
      const off = (inner + th) / 2;
      const plates = [
        { s: s - off, thick: th, from: 'fixed' },
        { s: s + off, thick: th, from: 'fixed' },
      ];
      if (k.double) for (const e of [-1, 1]) plates.push({ s: s + e * 0.075, thick: th, from: 'flap' });
      else plates.push({ s, thick: inner - 0.03, from: 'flap' });
      const pr = aft ? 0.042 : 0.034;
      return {
        index: i,
        s,
        x: c[0],
        len: k.len,
        lugs: plates.length,
        double: !!k.double,
        center: c,
        plates,
        pin: { d: gap * 0.45, w: fw + 0.005, r: pr, len: inner + 2 * th + 0.09, eye: pr * 2.1 },
        reach: [-0.08, gap + 0.14],
        bounds: [...P(s, gap * 0.5, fw), Math.max(k.len, gap) * 0.75 + 0.1],
        pad: { hl: k.len / 2 + (aft ? 0.2 : 0.14), d0: gap, d1: gap + Z.pad, corner: 0.1 },
      };
    });
    const fairing = (x, n = 10, sgn = 1) => {
      const xc = clamp(x, xa, xb),
        c = mix3(a, b, (xc - xa) / (xb - xa)),
        th = Math.atan2(c[2], c[1]) / D2R,
        sd = F.side ?? side;
      const foot = (w, h = -0.03) => E.point(x, th - (sd * w) / Math.max(1, E.radius(x)) / D2R, h);
      const base = foot(0, 0),
        nn = E.normal(x, th),
        f0 = foot(sgn * (sgn < 0 ? (F.cover ?? 1) : lee)),
        lp = mad(mad(c, F.up, sgn * lip), out, sgn < 0 ? 0.15 : 0.04);
      const c1 = mad(mix3(f0, base, sgn < 0 ? 0.5 : 0.3), nn, sgn < 0 ? 0.05 : 0.12),
        c2 = mad(mad(c, F.up, sgn * lip * 1.1), out, -0.33);
      return Array.from({ length: n + 1 }, (_, i) => {
        const t = i / n,
          u = 1 - t;
        return [0, 1, 2].map(
          (j) => u * u * u * f0[j] + 3 * u * u * t * c1[j] + 3 * u * t * t * c2[j] + t * t * t * lp[j],
        );
      });
    };
    const footA = (x) => {
      const r = Math.max(1, E.radius(x));
      return arc(F.th) - ((side * lee) / r) * R;
    };
    const xEnd = Math.min(xb, aft ? xb : E.capX - 0.2);
    const H = {
      id: String(F.id),
      kind: 'hinge',
      index,
      aft,
      side,
      th: F.th,
      xa,
      xb,
      a,
      b,
      axis,
      out,
      up: upv,
      len,
      thick: T0 * 2,
      seed: seedOf(F.id),
      gap: { d0: 0, d1: gap, s0: 0.0, s1: sEnd, lip, edge: 0.012 },
      knuckles,
      part: `ft-hinge-${F.id}`,
      seal: { ...G.seal, d: 0.17, w: -T0, s0: 0.05, s1: sEnd },
      root: {
        x0: Math.max(E.x0 + 0.15, xa - (aft || ship8 ? 0 : 0.25)),
        x1: aft ? xb + (F.fore ?? 1.2) * 0.6 : xEnd,
        ...S.handWeld,
        on: cfg.roots !== false,
        foot: lee,
        reach: Z.root,
        lobe: aft ? 0.2 : 0.1,
        lobeLen: aft ? 0.7 : 0.45,
        thick: S.plate.thick,
        a0: (seedOf(F.id) % 97) * 3.7,
      },
      fairing: {
        lee,
        cover: F.cover ?? 1,
        lip,
        fore: F.fore ?? 1,
        aft: F.aft ?? 0.1,
        steelEnd: xEnd,
        ...(ship8 && !aft ? { cap: { by: 'ship', x0: xa - 0.32, x1: xa, depth: 0.32 } } : {}),
      },
    };
    for (const q of list) {
      if (q.tiled || q.x + q.plate.hl < H.root.x0 || q.x - q.plate.hl > H.root.x1) continue;
      const w = ((arc(F.th) - q.h[1]) * side * q.frame.r) / R - lee - q.plate.hw - 0.05;
      const end = q.x + (q.surround?.hl ?? q.plate.hl) + 0.1;
      if (q.marks.length && w - 0.12 < H.root.reach + H.root.lobe && w > -q.plate.hw && end - H.root.x0 < 1.6) {
        H.root.x0 = Math.max(H.root.x0, end);
        continue;
      }
      if (w > 0 && w < H.root.reach + H.root.lobe) {
        H.root.reach = Math.max(0.06, Math.min(H.root.reach, w * 0.7));
        H.root.lobe = Math.max(0, Math.min(H.root.lobe, w - H.root.reach));
      }
    }
    hide(H, 'at', P);
    hide(H, 'half', half);
    hide(H, 'section', fairing);
    hide(H, 'flap', F);
    hide(H, 'footArc', footA);
    hide(H, 'wB', wB);
    hide(H, 'face', (s, d, lift = 0) => P(s, d, faceW(s, d) + lift));
    hide(H, 'toLocal', (p) => {
      const q = sub(p, a);
      return [dot(q, axis), dot(q, out), dot(q, upv)];
    });
    const onHull = (x, w, lift = 0) => {
      const r = Math.max(1, E.radius(x));
      return [x, F.th - (side * (lee + w)) / r / D2R, lift];
    };
    hide(H.root, 'at', (x, w, lift = 0) => E.point(...onHull(x, w, lift)));
    hide(H.root, 'edgeAt', (x) => rootEdge(H, x));
    hide(H.root, 'path', (step = 0.05) => {
      const o = [],
        n = Math.ceil((H.root.x1 - H.root.x0) / step);
      for (let i = 0; i <= n; i++) {
        const x = lerp(H.root.x0, H.root.x1, i / n);
        o.push(E.point(...onHull(x, rootEdge(H, x))));
      }
      return o;
    });
    hide(H.root, 'samples', (step = 0.01) => {
      const n = Math.ceil((H.root.x1 - H.root.x0) / step);
      return Array.from({ length: n + 1 }, (_, i) => {
        const x = lerp(H.root.x0, H.root.x1, i / n),
          w = rootEdge(H, x),
          [X, th] = onHull(x, w),
          p = E.point(X, th),
          N = E.normal(X, th);
        const g = (rootEdge(H, x + 0.005) - rootEdge(H, x - 0.005)) / 0.01;
        const o0 = sub(E.point(...onHull(x - g * 0.01, w + 0.01)), p),
          o = nrm(mad(o0, N, -dot(o0, N)));
        const A = along(x + H.root.a0, S.handWeld);
        const d0 = sub(E.point(...onHull(x + 0.01, w + g * 0.01)), p);
        return {
          a: x + H.root.a0,
          pos: p,
          normal: N,
          out: o,
          dir: nrm(mad(d0, N, -dot(d0, N))),
          shift: A.shift,
          width: S.handWeld.width * A.scale,
          strength: A.strength,
        };
      });
    });
    const r0 = rows.length;
    if (H.root.on) {
      mine = [];
      seed = H.seed % 997;
      for (const k of knuckles) {
        if (k.x < H.root.x0 - 0.1) continue;
        const x = clamp(k.x, H.root.x0 + 0.4, H.root.x1 - 0.4),
          w0 = H.root.reach + H.root.lobe;
        const [, th] = onHull(x, w0),
          Fr = frame(x, th);
        for (let c = 0; c < 2; c++) {
          const n = (aft ? 8 : 5) - c * 3,
            v = -side * (0.1 + c * 0.13);
          row(Fr, (-(n - 1) / 2) * 0.11, v, 0, n, 0.11, 0.038, D.width, 0, 0.85 - c * 0.2);
        }
      }
      mine = null;
    }
    H.marks = rows.slice(r0).map(exportRow);
    if (H.root.on)
      for (const q of list) {
        if (
          q.tiled ||
          q.rowEnd === q.rowStart ||
          Math.abs(q.x - (H.root.x0 + H.root.x1) / 2) > (H.root.x1 - H.root.x0) / 2 + 2
        )
          continue;
        let cut = false;
        for (let j = q.rowStart; j < q.rowEnd; j++) {
          const r = rows[j],
            cu = Math.cos(r.dir),
            cv = Math.sin(r.dir);
          const ok = (i) => {
            const [x, a] = r.F.toH(r.u + cu * r.pitch * i, r.v + cv * r.pitch * i);
            if (x < H.root.x0 - 0.06 || x > H.root.x1 + 0.06) return true;
            const w = ((arc(F.th) - a) * side * Math.max(1, E.radius(x))) / R - lee;
            return w > rootEdge(H, x) + 0.06;
          };
          let i0 = 0,
            i1 = r.n;
          while (i0 < i1 && !ok(i0)) i0++;
          while (i1 > i0 && !ok(i1 - 1)) i1--;
          for (let i = i0; i < i1; i++)
            if (!ok(i)) {
              if (i - i0 >= i1 - i - 1) i1 = i;
              else i0 = i + 1;
            }
          if (i0 || i1 < r.n) {
            cut = true;
            r.u += cu * r.pitch * i0;
            r.v += cv * r.pitch * i0;
            r.n = i1 - i0;
          }
        }
        if (cut)
          q.marks = rows
            .slice(q.rowStart, q.rowEnd)
            .filter((r) => r.n > 0)
            .map(exportRow);
      }
    hide(H.root, 'spans', (len = 0.5, d) =>
      spansOf(
        H.root.x1 - H.root.x0,
        len,
        H.root.x0 + H.root.a0,
        (s) => {
          const x = H.root.x0 + s,
            [X, th] = onHull(x, rootEdge(H, x));
          return { p: E.point(X, th), n: E.normal(X, th) };
        },
        d,
      ),
    );
    for (const k of knuckles) k.view = rate([{ p: k.bounds.slice(0, 3), n: upv, r: k.bounds[3] }]);
    H.view = rate(Array.from({ length: 9 }, (_, i) => ({ p: P((sEnd * i) / 8, gap / 2, T0), n: upv, r: 0.4 })));
    H.seal.view = rate(
      Array.from({ length: 9 }, (_, i) => ({ p: P((sEnd * i) / 8, H.seal.d, -T0), n: mul(upv, -1), r: 0.4 })),
    );
    H.root.view = rate(
      Array.from({ length: 13 }, (_, i) => {
        const [X, th] = onHull(lerp(H.root.x0, H.root.x1, i / 12), H.root.reach);
        return { p: E.point(X, th), n: E.normal(X, th), r: 0.5 };
      }),
    );
    hinges.push(H);
  });
  const pieces = [];
  for (const f of list) {
    if (f.kind === 'thruster') pieces.push({ kind: 'plate', f, id: f.id });
    else if (f.kind === 'catch') pieces.push({ kind: f.stub ? 'pad' : 'collar', f, id: f.id });
    else if (f.kind === 'drogue') pieces.push({ kind: 'socket', f, id: f.id, mount: f.socket.mount });
    else if (f.kind === 'vent')
      for (const p of f.ports)
        pieces.push({ kind: 'vent', f, id: p.id, r: p.r, collar: p.collar, mount: p.mount, port: p });
  }
  pieces.forEach((p, i) => {
    const t =
      p.kind === 'plate'
        ? p.f.face
        : p.kind === 'collar'
          ? p.f.collar
          : p.kind === 'pad'
            ? p.f.stub.pad
            : p.kind === 'socket'
              ? p.f.socket
              : p.port;
    t.uvShift = i * 8;
    t.piece = i;
  });
  const out = {
    version: 2,
    shared: false,
    size: SIZE,
    R,
    x0: E.x0,
    x1: E.x1,
    features: list,
    openings: list.filter((f) => f.kind === 'opening'),
    fittings: list.filter((f) => f.kind !== 'opening'),
    raceways,
    hinges,
    groups: loose,
  };
  hide(out, 'rows', rows);
  hide(out, 'pieces', pieces);
  hide(out, 'env', E);
  hide(out, 'thOf', thOf);
  hide(out, 'frame', frame);
  hide(out, 'replaces', own);
  /*                                                                                                                */
  hide(out, 'welds', (step = 0.03) => {
    const one = (id, kind, P, role) => {
      const w = {
        id,
        kind,
        role,
        closed: true,
        ...(WELDS[P.style] || WELDS.weld),
        length: P.length,
        a0: P.a0,
        fillet: !!P.fillet,
        points: P.path(step),
      };
      hide(w, 'samples', P.samples);
      hide(w, 'spans', P.spans);
      hide(w, 'height', (a, t, fine) => bead(a, t, WELDS[w.style], fine));
      return w;
    };
    const o = [];
    for (const f of list) {
      if (f.tiled || f.by) continue;
      if (f.kind === 'vent') for (const p of f.ports) o.push(one(p.id, f.kind, p.weld, 'collar'));
      else {
        o.push(one(f.id, f.kind, f.plate, 'plate'));
        if (f.rim.weld) o.push(one(f.id, f.kind, f.rim.weld, 'rim'));
      }
    }
    for (const H of hinges)
      if (H.root.on) {
        const w = {
          id: H.id,
          kind: 'hinge',
          role: 'root',
          closed: false,
          ...S.handWeld,
          length: H.root.x1 - H.root.x0,
          a0: H.root.a0,
          points: H.root.path(step),
        };
        hide(w, 'samples', H.root.samples);
        hide(w, 'spans', H.root.spans);
        hide(w, 'height', (a, t, fine) => bead(a, t, S.handWeld, fine));
        o.push(w);
      }
    return o;
  });
  /*                                                                                                                                                  */
  hide(out, 'marks', (o = {}) => {
    const K2 = coverOf(typeof o.dense === 'object' ? o.dense : o.shot);
    const rated = (m) => ({ ...m, ...K2.tierAt(m.pos, 0.03, m.normal) });
    if (o.dense) {
      const { dense, ...rest } = o;
      return out
        .marks(rest)
        .map(rated)
        .filter((m) => m.tier !== 'base');
    }
    if (o.rated) {
      const { rated: _, ...rest } = o;
      return out.marks(rest).map(rated);
    }
    const all = [
      ...list
        .filter((f) => !f.tiled)
        .flatMap((f) =>
          [...f.marks, ...(f.teeth ? [f.teeth] : []), ...(f.rings || [])].flatMap((r) =>
            r.each().map((m) => ({ ...m, of: f.id })),
          ),
        ),
      ...[...hinges, ...loose].flatMap((g) => g.marks.flatMap((r) => r.each().map((m) => ({ ...m, of: g.id })))),
    ];
    return all.filter(
      (m) =>
        (!o.model || m.model) && (o.x0 === undefined || m.pos[0] >= o.x0) && (o.x1 === undefined || m.pos[0] <= o.x1),
    );
  });
  /*                                                                    */
  hide(out, 'cuts', () =>
    own
      ? list.flatMap((f) =>
          f.kind === 'vent'
            ? f.ports.map((p) => ({ id: p.id, kind: f.kind, ...p.cut }))
            : f.cut
              ? [{ id: f.id, kind: f.kind, ...f.cut }]
              : [],
        )
      : [],
  );
  hide(out, 'cover', C);
  hide(out, 'rateIn', (K2, v) => (K2 !== C && seenBy.has(v) ? K2.rate(seenBy.get(v)) : v));
  /*                                                                                                                                        */
  hide(out, 'dense', (d) => {
    const K2 = coverOf(d);
    const o = [],
      put = (id, kind, role, v0, of) => {
        const v = K2 !== C && seenBy.has(v0) ? K2.rate(seenBy.get(v0)) : v0;
        if (v?.dense)
          o.push({ id, kind, role, pixel: v.pixel, dist: v.dist, edge: v.edge, tier: v.tier, shot: v.shot, of });
      };
    for (const f of list) {
      if (f.kind === 'vent') {
        for (const p of f.ports) put(p.id, 'vent', 'port', p.view, p);
      } else if ((!f.tiled || f.stub) && !f.by)
        put(f.id, f.kind, f.kind === 'opening' ? 'doubler' : f.stub ? 'pin' : 'fitting', f.view, f);
    }
    for (const r of raceways) r.covers.forEach((c, i) => put(`${r.id}#${i}`, 'raceway', 'cover', c.view, c));
    for (const H of hinges) {
      H.knuckles.forEach((k) => put(`${H.id}#${k.index}`, 'hinge', 'knuckle', k.view, k));
      put(H.id, 'hinge', 'root', H.root.view, H.root);
      put(H.id, 'hinge', 'seal', H.seal.view, H.seal);
    }
    for (const g of loose) put(g.id, g.kind, 'marks', g.view, g);
    return o.sort((a, b) => a.pixel - b.pixel);
  });
  hide(out, 'find', (id) => [...list, ...raceways, ...hinges, ...loose].find((f) => f.id === id));
  return out;
}
/*                                                                                                   */
export function rootEdge(H, x) {
  const r = H.root,
    sm = (a, b, v) => {
      const t = clamp((v - a) / (b - a), 0, 1);
      return t * t * (3 - 2 * t);
    };
  let l = 0;
  for (const k of H.knuckles) l = Math.max(l, 1 - sm(r.lobeLen * 0.5, r.lobeLen, Math.abs(x - k.x)));
  const e = Math.min(x - r.x0, r.x1 - x),
    c = Math.min(0.3, r.reach);
  const end = e >= c ? 0 : c - Math.sqrt(Math.max(0, c * c - (c - Math.max(e, 0)) ** 2));
  return r.reach + r.lobe * l - end;
}
