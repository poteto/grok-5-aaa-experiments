//
//
export const D2R = Math.PI / 180;
const num = (v) => typeof v === 'number' && isFinite(v);
const fn = (v) => typeof v === 'function';
const pick = (objs, ...ks) => {
  for (const o of objs) if (o) for (const k of ks) if (o[k] !== undefined && o[k] !== null) return o[k];
};

function ogive(r, noseX, x1) {
  const len = x1 - noseX,
    rho = (r * r + len * len) / (2 * r);
  return (x) => {
    if (x <= noseX) return r;
    const d = Math.min(x - noseX, len);
    return Math.max(0, Math.sqrt(rho * rho - d * d) + r - rho);
  };
}
function table(pts) {
  //
  const P = pts
    .map((p) => (Array.isArray(p) || ArrayBuffer.isView(p) ? [p[0], p[1]] : [p.x, p.r ?? p.radius]))
    .sort((a, b) => a[0] - b[0]);
  const f = (x) => {
    if (x <= P[0][0]) return P[0][1];
    if (x >= P[P.length - 1][0]) return P[P.length - 1][1];
    let lo = 0,
      hi = P.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (P[m][0] <= x) lo = m;
      else hi = m;
    }
    const t = (x - P[lo][0]) / Math.max(1e-9, P[hi][0] - P[lo][0]);
    return P[lo][1] + (P[hi][1] - P[lo][1]) * t;
  };
  f.x0 = P[0][0];
  f.x1 = P[P.length - 1][0];
  return f;
}

/*                                                                                                                      */
export function opening(o, R) {
  if (!o) return null;
  if (Array.isArray(o)) return o.length >= 4 ? { x0: o[0], x1: o[1], th0: o[2], th1: o[3] } : null;
  if (num(o.x0) && num(o.x1) && num(o.th0 ?? o.a0) && num(o.th1 ?? o.a1))
    return { ...o, th0: o.th0 ?? o.a0, th1: o.th1 ?? o.a1 };
  const x = o.x ?? o.at?.[0],
    th = o.th ?? o.theta ?? o.at?.[1];
  if (!num(x) || !num(th)) return null;
  const len = o.len ?? o.length ?? o.h ?? o.size ?? (num(o.r) ? 2 * o.r : 1),
    w = o.w ?? o.width ?? len;
  const a = w / R / D2R;
  return { ...o, x0: x - len / 2, x1: x + len / 2, th0: th - a / 2, th1: th + a / 2 };
}

/* 
                                                                         
                                                           
 */
export function readProfile(src, L = {}, LM = {}) {
  src = src || {};
  if (fn(src)) src = { radius: src };
  if (Array.isArray(src)) src = { points: src };
  const S = L.ship || {};
  const objs = [
    src,
    src.default,
    src.HULL,
    src.profile,
    Array.isArray(src.PROFILE) ? null : src.PROFILE,
    src.P,
    src.ship,
    src.SHIP,
    src.dims,
    src.hull && !fn(src.hull) ? src.hull : null,
    src.spec,
    src.SPEC,
  ];
  const g = (...k) => pick(objs, ...k);
  let x0 = g('x0', 'aft', 'xAft', 'xmin', 'xMin'),
    x1 = g('x1', 'tip', 'xTip', 'xmax', 'xMax');
  let R = g('r', 'R', 'radius', 'maxR');
  if (!num(R)) R = num(g('diameter')) ? g('diameter') / 2 : undefined;
  let noseX = g('noseX', 'xNose', 'nose0', 'noseStart', 'barrelEnd');
  let rad = [g('radius'), g('radiusAt'), g('r'), g('R'), g('rAt'), g('profile')].find(fn);
  const pts = [g('points'), g('samples'), g('stations'), g('profile'), g('outline'), g('table')].find(
    (v) => Array.isArray(v) && v.length > 1,
  );
  if (!rad && pts) {
    rad = table(pts);
    x0 ??= rad.x0;
    x1 ??= rad.x1;
  }
  const hullFn = [g('hull'), g('point'), g('surface'), g('at'), g('pointAt')].find(fn);
  x0 ??= S.x0 ?? -26;
  x1 ??= S.x1 ?? 26;
  if (num(g('TIP'))) x1 = g('TIP');
  if (!rad && hullFn)
    rad = (x, th = 0) => {
      const p = hullFn(x, th, 0);
      return Math.hypot(p[1], p[2]);
    };
  const own = !!rad;
  if (!rad) {
    R ??= S.r ?? 4.5;
    noseX ??= S.noseX ?? 9;
    rad = fn(LM.radius) && x1 === S.x1 && R === S.r ? LM.radius : ogive(R, noseX, x1);
  }
  const radius = (x, th = 0) => Math.max(0, rad(x, th) || 0);
  if (!num(R)) {
    R = 0;
    for (let k = 0; k <= 64; k++) R = Math.max(R, radius(x0 + ((x1 - x0) * k) / 64));
  }
  if (!num(noseX)) {
    noseX = x1;
    for (let k = 0; k <= 400; k++) {
      const x = x0 + (x1 - x0) * (0.4 + (0.6 * k) / 400);
      if (radius(x) < R * 0.998) {
        noseX = x;
        break;
      }
    }
  }
  const ring = g('ring', 'ringPitch', 'weldPitch', 'ringHeight', 'pitch') ?? S.ring ?? 1.83;
  const welds = g('welds', 'rings', 'RINGS', 'seams');
  const weld0 =
    g('weld0', 'ring0', 'weldStart') ?? (Array.isArray(welds) && num(welds[0]) ? Math.min(...welds) - ring : x0);
  //
  const nrmFn = [g('normal'), g('normalAt'), g('n')].find((v) => fn(v) && v.length >= 2);
  const slope = (x, th) => {
    const e = 0.02,
      a = Math.max(x0, x - e),
      b = Math.min(x1, x + e);
    return (radius(b, th) - radius(a, th)) / Math.max(1e-6, b - a);
  };
  const normal = (x, th) => {
    if (nrmFn) return nrmFn(x, th);
    const a = th * D2R,
      s = slope(x, th),
      l = Math.hypot(1, s);
    return [-s / l, Math.cos(a) / l, Math.sin(a) / l];
  };
  const point = (x, th, h = 0) => {
    const a = th * D2R;
    let p;
    if (own && hullFn) p = hullFn(x, th, 0);
    else {
      const r = radius(x, th);
      p = [x, r * Math.cos(a), r * Math.sin(a)];
    }
    if (!h) return [p[0], p[1], p[2]];
    const n = normal(x, th);
    return [p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h];
  };
  //
  const T = g('tiles', 'tile', 'TILE', 'shield', 'heatShield', 'tps');
  const to = T && typeof T === 'object' ? [T, ...objs] : objs;
  const t0 = pick(to, 'tileFrom', 'from', 'th0') ?? S.tileFrom ?? 85,
    t1 = pick(to, 'tileTo', 'to', 'th1') ?? S.tileTo ?? 275;
  const centre = pick(to, 'tileCentre', 'tileCenter') ?? (t0 + t1) / 2;
  const spanFn = [pick(to, 'tileSpan', 'span', 'tileRange', 'tileEdge', 'tiles'), fn(T) ? T : null].find(fn);
  const inFn = [pick(to, 'tiled', 'isTiled', 'hasTile', 'hasTiles', 'tileAt', 'covered')].find(fn);
  const half0 = (t1 - t0) / 2;
  const tx0 = pick(to, 'tileX0', 'tilesFrom') ?? (T && typeof T === 'object' ? T.x0 : undefined) ?? x0;
  const tx1 = pick(to, 'tileX1', 'tilesTo') ?? (T && typeof T === 'object' ? T.x1 : undefined) ?? x1;
  //
  const capX = pick(to, 'capX', 'tileCap') ?? x1 - 0.4 * (x1 - noseX);
  const len = x1 - noseX;
  let half;
  if (spanFn)
    half = (x) => {
      const v = spanFn(x);
      if (v == null || v === false) return 0;
      if (num(v)) return v > 180 ? v / 2 : v >= 90 && v <= 180 && pick(to, 'tileEdge') === spanFn ? centre - v : v;
      const a = v[0] ?? v.from ?? v.th0,
        b = v[1] ?? v.to ?? v.th1;
      return Math.max(0, (b - a) / 2);
    };
  else if (inFn)
    half = (x) => {
      if (!inFn(x, centre)) return 0;
      let a = 0;
      while (a < 180 && inFn(x, centre - a - 1)) a += 1;
      let lo = a,
        hi = a + 1;
      for (let k = 0; k < 6; k++) {
        const m = (lo + hi) / 2;
        if (inFn(x, centre - m)) lo = m;
        else hi = m;
      }
      return a >= 180 ? 180 : lo;
    };
  else
    half = (x) => {
      if (x < tx0 || x > tx1) return 0;
      if (x >= capX) return 180;
      const t = Math.min(1, Math.max(0, (x - (noseX + 0.15 * len)) / (0.2 * len)));
      return half0 + 15 * t * t * (3 - 2 * t);
    };
  let openings = g('openings', 'OPENINGS', 'cutouts', 'holes', 'cuts');
  if (openings && !Array.isArray(openings)) openings = Object.entries(openings).map(([id, o]) => ({ id, ...o }));
  openings ??= [L.hatch && { id: 'hatch', ...L.hatch }, L.bay && { id: 'bay', ...L.bay }].filter(Boolean);
  openings = openings.map((o) => opening(o, R)).filter(Boolean);
  //
  const B = noseX - x0,
    at = (f) => x0 + f * B;
  const tanks = g('tanks', 'TANKS', 'STATIONS', 'stations') || {};
  const span = (v, d) => (!v ? d : Array.isArray(v) ? v : [v.x0 ?? v.from ?? d[0], v.x1 ?? v.to ?? d[1]]);
  const bayX = L.bay?.x ?? at(0.85);
  const lox = span(tanks.lox ?? tanks.oxygen ?? tanks.LOX ?? tanks[0], [at(4 / 21), at(12.5 / 21)]);
  const ch4 = span(tanks.ch4 ?? tanks.methane ?? tanks.fuel ?? tanks.CH4 ?? tanks[1], [
    lox[1],
    Math.min(at(17.5 / 21), Math.max(lox[1] + 2, bayX - 1.5)),
  ]);
  const sites = (v, d = []) =>
    (Array.isArray(v) ? v : d)
      .map((s) =>
        Array.isArray(s)
          ? { x: s[0], th: s[1], k: s[2] ?? 1 }
          : { x: s.x ?? s.at?.[0], th: s.th ?? s.at?.[1], k: s.k ?? s.strength ?? 1, r: s.r, len: s.len, w: s.w },
      )
      .filter((s) => num(s.x) && num(s.th));
  const mirror = (l) => l.flatMap((s) => [s, { ...s, th: 2 * centre - s.th }]);
  const fit0 = g('FITTINGS', 'fittings'),
    fit = Array.isArray(fit0)
      ? fit0
      : fit0 && typeof fit0 === 'object'
        ? Object.entries(fit0).flatMap(([k, v]) =>
            []
              .concat(v)
              .filter((q) => q && typeof q === 'object')
              .map((q) => ({ kind: k, ...q })),
          )
        : [];
  const ofKind = (re) => fit.filter((q) => re.test(String(q.kind || q.id || '')) && num(q.x) && num(q.th));
  const shipV1 = !!src.FITTINGS && src.VERSION === 1 && noseX === 9; //
  const list = (given, re, d) => (Array.isArray(given) ? given : ofKind(re).length ? ofKind(re) : d);
  const vents = sites(
    list(
      g('vents', 'VENTS'),
      /vent/i,
      shipV1
        ? mirror([
            { x: -7.6, th: 42, k: 1 },
            { x: 2.4, th: 32, k: 0.7 },
            { x: -21, th: 40, k: 0.5 },
          ])
        : [],
    ),
  );
  const thrusters = sites(
    list(
      g('thrusters', 'rcs', 'THRUSTERS', 'RCS'),
      /thruster|rcs/i,
      shipV1
        ? mirror([
            { x: 20, th: 35, k: 0.8 },
            { x: 10.2, th: 62, k: 0.8 },
            { x: -23.6, th: 55, k: 1 },
            { x: -23.6, th: 25, k: 0.8 },
          ])
        : [],
    ),
  );
  const pins = sites(
    list(
      g('pins', 'catchPins', 'PINS', 'CATCH', 'catchPoints'),
      /pin|catch/i,
      shipV1 ? mirror([{ x: 13.6, th: 72, k: 1 }]) : [],
    ),
  );
  const flaps = (g('FLAPS', 'flaps') || []).filter?.((q) => q && q.a && q.b && num(q.th)) || [];
  const rails = (g('rails', 'RAILS') || L.rails || []).filter((r) => r.from && r.to);
  const foot = g('foot', 'FOOT') || L.foot;
  //
  const panels = [...ofKind(/panel/i), ...(L.panel && !ofKind(/^site$/).length ? [L.panel] : [])]
    .filter((q, i, A) => A.findIndex((o) => Math.abs(o.x - q.x) < 0.3) === i)
    .map((o) => opening(o, R))
    .filter(Boolean);
  const snapR = (x) => weld0 + Math.round((x - weld0) / ring) * ring;
  const breaks =
    (Array.isArray(T?.breaks) && T.breaks) ||
    [lox[0] + 1.5, (lox[0] + lox[1]) / 2, lox[1] + 1, ch4[1] - 2.5]
      .map(snapR)
      .filter((x, i, A) => x > x0 + 2 && x < noseX + 1 && A.indexOf(x) === i);
  const aftFlap = flaps.filter((q) => q.a[0] < x0 + 10).map((q) => q.b[0])[0] ?? x0 + 12.5;
  const pinX = pins[0]?.x ?? noseX + 0.5;
  const st = pick(to, 'strip', 'ablative') ?? g('ABLATIVE', 'ablative');
  let strip = st === false ? null : { x0: aftFlap + 1.5, x1: pinX - 0.8, w: 0.6, ramp: 0.7, on: false };
  if (st && typeof st === 'object') {
    const q = Array.isArray(st) ? st[0] : st;
    if (q)
      strip = {
        ...strip,
        ...q,
        on: !!q.on,
        w: q.w ?? (num(q.th0) && num(q.th1) ? Math.abs(q.th1 - q.th0) * D2R * R : 0.6),
      };
  }
  const weldEnd = Array.isArray(welds) && num(welds[0]) ? Math.max(...welds) : noseX + 0.5 * len;
  //
  const capFixed = num(T?.capX) && (!num(T.capX0) || Math.abs(T.capX0 - T.capX) < 0.01) ? T.capX : null;
  const wins = (g('WINDOWS', 'windows') || []).filter?.((w) => w && num(w.x) && num(w.th)) || [];
  const pads = ofKind(/antenna|drogue|qd|door/i)
    .map((o) => opening(o, Math.max(1, radius(o.x))))
    .filter(Boolean);
  const domes = ['aftDome', 'commonDome', 'fwdDome'].map((k) => tanks[k]).filter((v) => Array.isArray(v) && num(v[0]));
  const tipR = g('tipR', 'capR') ?? src.OGIVE?.cap ?? S.tipR ?? 0.6;
  return {
    x0,
    x1,
    R,
    noseX,
    ring,
    weld0,
    weldEnd,
    radius,
    normal,
    point,
    half,
    centre,
    capX,
    openings,
    lox,
    ch4,
    vents,
    thrusters,
    pins,
    panels,
    rails,
    foot,
    own,
    src,
    trim: pick(to, 'trim', 'tileTrim'),
    flaps,
    fittings: fit,
    thick: T?.thick,
    size: T?.size,
    skirt: tanks.skirt,
    breaks,
    strip,
    tipR,
    capFixed,
    wins,
    pads,
    domes,
  };
}
