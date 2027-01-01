//
//
export const SPLIT = {
  out: [
    ['wide', 0, 5, 7.6, 9.0, 1.5],
    ['lock', 5, 11, 12.8, 13.1, 1.2],
    ['work', 11, 18, 9.7, 10.6, 1.5],
    ['close', 18, 23, 10.6, 10.7, 1.5],
    ['work-2', 23, 30, 8.8, 8.9, 1.5],
  ],
  in: [
    ['wide', 0, 4, 9.0, 9.6, 1.5],
    ['work', 4, 9, 9.0, 9.6, 1.5],
    ['work2', 9, 14, 10.8, 11.0, 1.5],
  ],
};
export const GI_ELASTIC = 2.0,
  PHYS = 0.3;
const ORDER = { shading: 0, texture: 1, geometry: 2, gi: 3, physics: 4, resolution: 5 };
export const TUNE = {
  win: 0.6,
  winUp: 1.5,
  pct: 0.2,
  tol: 0.45,
  band: 0.8,
  downAfter: 0.15,
  pWin: 1.0,
  pTol: 0.9,
  pBand: 1.1,
  pAfter: 0.5,
  pTrust: 0.06,
  upAfter: 1.5,
  upMax: 10,
  fall: 1.0,
  fallE: 3.0,
  rise: 0.2,
  riseFast: 0.35,
  ease: 0.12,
  grace: 0.4,
  graceN: 8,
  trust: 0.035,
  gainDown: 0.8,
  gainUp: 0.7,
  aim: 0.2,
  revWin: 8,
  sat: 14.6,
  satLo: 12.8,
  planFall: 0.5,
  planRise: 0.2,
  flat: 0.15,
  stall: 70,
  gen: 0.5,
  geoBoost: 3,
  first: 0.25,
  kMin: 0.8,
  cheap: 0.2,
  viewMs: 15.8,
  viewCeil: 16.4,
  levK: 1.15,
  holdK: 1.2,
  gateLost: 17.4,
  shedS: 1.5,
  preK: 1.4,
  preS: 1.2,
  rescueS: 0.5,
  rescueK: 1.25,
  holdS: 0.8,
  holdLost: 17.6,
  resK: 1.3,
  resKOff: 1.2,
  resSustainS: 2,
  resSteps: 4,
  resOverMs: 0.5,
  resRecoverMs: 1.0,
  resHoldS: 5,
  resFloorS: 1.5,
  resWaitS: 2.5,
  resRecoverS: 6,
  minRangeMs: 1,
};
const cl = (v, a, b) => Math.min(b, Math.max(a, v));
const r3 = (v) => Math.round(v * 1000) / 1000;
const sum = (o) => {
  let s = 0;
  for (const k in o) s += +o[k] || 0;
  return s;
};
const per = (v, shot, d) =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v[shot] ?? v.default ?? v['*'] ?? d) : (v ?? d);
//
const anyOf = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.values(v)[0] : undefined);
const pct = (a, f) => {
  if (!a.length) return NaN;
  const x = Float64Array.from(a).sort();
  const i = f * (x.length - 1),
    j = Math.floor(i);
  return x[j] + (x[Math.min(j + 1, x.length - 1)] - x[j]) * (i - j);
};
const mean = (a) => {
  let s = 0;
  for (const v of a) s += v;
  return a.length ? s / a.length : NaN;
};

export function curve(c) {
  if (typeof c === 'function') return c;
  if (typeof c === 'number')
    return c < 0
      ? [
          [-1, c],
          [0, 0],
        ]
      : [
          [0, 0],
          [1, c],
        ];
  if (!Array.isArray(c) || !c.length)
    return [
      [0, 0],
      [1, 1],
    ];
  const p = c.map((x) => [+x[0], +x[1]]).sort((a, b) => a[0] - b[0]);
  return p.length === 1
    ? p[0][0] === 0
      ? [
          [0, 0],
          [1, p[0][1]],
        ]
      : [[0, 0], p[0]].sort((a, b) => a[0] - b[0])
    : p;
}
export function costAt(p, q) {
  if (typeof p === 'function') return +p(q) || 0;
  if (q <= p[0][0]) return p[0][0] > 0 ? (p[0][1] * Math.max(0, q)) / p[0][0] : p[0][1];
  for (let i = 1; i < p.length; i++)
    if (q <= p[i][0]) {
      const [a, x] = p[i - 1],
        [b, y] = p[i];
      return x + ((y - x) * (q - a)) / (b - a || 1);
    }
  return p[p.length - 1][1];
}
export const mapQ = (q, a, b, c) => (q < 0 ? b + (a - b) * -q : b + (c - b) * q);
export const mapQLog = (q, a, b, c) => Math.exp(mapQ(q, Math.log(a), Math.log(b), Math.log(c)));
//
const snap = (c, q, fixed) => {
  if (c.lv) {
    let v = 0;
    for (const x of c.lv) if (q >= 0 ? x <= q + 1e-6 && x > v : x >= q - 1e-6 && x < v) v = x;
    return v;
  }
  if (!(c.steps > 1)) return q;
  const n = c.steps - 1;
  return (fixed ? Math.sign(q) * Math.floor(Math.abs(q) * n + 1e-6) : Math.floor(q * n + 1e-6)) / n || 0;
};
const isGi = (c) => c.kind === 'gi' || c.name === 'gi' || /^gi\./.test(c.name);
const CHEAP = 0.2,
  N = 80,
  FIRST = /^extra\.taa/,
  LEVER = /^lever\./;
//
const CUTONLY = /^(interior\.tex|lever\.shade|lod\.soft|lod\.rigid)$/;
//
const ZOOM = { out: [1.0, 0.2], in: [1.0, 0.1] };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len = (a) => Math.hypot(a[0], a[1], a[2]),
  dist = (a, b) => len(sub(a, b)); //

//
function normPlan(p) {
  if (!p || !Array.isArray(p.shots)) return p || null;
  const shots = {};
  for (const s of p.shots) {
    const K = s.keys || [];
    if (!K.length) continue;
    const at0 = (k) => {
      const c = k.curve || k.samples;
      return c?.length ? costAt(curve(c.map((x) => [x[0], x[1]])), 0) : k.ms;
    };
    const b = K.map(at0),
      base = mean(b);
    shots[s.name] = {
      baseMs: base,
      p95Ms: Math.max(...K.map((k) => (k.p95 ?? k.ms) - k.ms + at0(k))),
      q: mean(K.map((k) => k.q)),
      keys: K.map((k) => [k.t, k.q]),
    };
  }
  return { ...p, shots };
}

export function createBudget(opt = {}) {
  const host = opt.host || 'out',
    L = SPLIT[host] || SPLIT.out,
    D = L[L.length - 1][2];
  let plan = normPlan(opt.plan);
  const targetMs = opt.targetMs ?? plan?.targetMs ?? 15.5,
    limitMs = opt.limitMs ?? plan?.limitMs ?? 16.7;
  //
  const ceilMs =
    opt.ceilMs ?? opt.opts?.ceilMs ?? plan?.ceilMs ?? (host === 'out' ? Math.min(limitMs, 16.0) : limitMs - 0.15);
  const U = { ...TUNE, ...(plan?.tune || {}), ...(opt.tuning || {}) };
  const O = { ...(opt.opts || {}) };
  if (opt.q != null) O.q = opt.q;
  if (opt.reserve != null) O.reserve = opt.reserve;
  const gMin = opt.min ?? -1,
    gMax = opt.max ?? 1;
  const counters = {},
    C = new Map(),
    merged = new Set([...(O.merged || []), ...(plan?.merged || [])]),
    errors = [];
  const normGate = (m) =>
    m === true || m === 1 || m === '1'
      ? 'allow'
      : m === false || m === 0 || m === '0'
        ? 'never'
        : ['allow', 'never', 'inline'].includes(m)
          ? m
          : 'auto';
  let gate = normGate(opt.resolution ?? O.resolution),
    resFix = 0;
  const gated = gate !== 'inline';
  const isRes = (c) => gated && c.kind === 'resolution';
  let over = null,
    fixed = O.off ? 0 : (O.q ?? null),
    capture = !!(opt.capture ?? O.capture),
    t = host === 'in' ? 4 : 0,
    free = false;
  let warming = false;
  let cur = null,
    cache = new Map(),
    M = null,
    g = 0,
    gv = 0,
    pendCut = true,
    planned = 0,
    ext = null;
  const err = (n, e) => {
    if (errors.length < 20) errors.push(n + ': ' + (e?.message || e));
  };
  const shotAt = (s) => {
    for (const x of L) if (s < x[2]) return x;
    return L[L.length - 1];
  };
  const byName = (n) => L.find((x) => x[0] === n);
  const norm = (v) => (typeof v === 'number' ? { all: v } : v);
  const reserve = (sh) => {
    if (O.reserve === 0 || O.reserve === false) return {};
    if (over != null) return { ...norm(over) };
    const P = plan?.shots?.[sh[0]];
    const R = {
      gi: sh[5],
      physics: PHYS,
      ...(norm(P?.reserveMs) || {}),
      ...(norm(opt.reserveMs) || {}),
      ...(typeof O.reserve === 'object' ? O.reserve : {}),
    };
    if (P?.baseMs != null) for (const k in R) if (merged.has(k)) R[k] = 0; //
    return R;
  };
  //
  let V = null,
    pin = null,
    camNow = null,
    filmNow = null;
  const views = () => plan?.views || [];
  function keyAt(v, s) {
    const K = v.keys;
    if (K.length === 1 || s <= K[0][0]) return K[0];
    for (let i = 1; i < K.length; i++)
      if (s <= K[i][0]) {
        const a = K[i - 1],
          c = K[i],
          u = (s - a[0]) / (c[0] - a[0] || 1);
        return a.map((x, j) => x + (c[j] - x) * u);
      }
    return K[K.length - 1];
  }
  //
  function off(k, c) {
    const p = [k[1], k[2], k[3]],
      g2 = [k[4], k[5], k[6]],
      f = k[10];
    const L = dist(p, g2) || 1,
      a = sub(g2, p),
      d = sub(c.target, c.position);
    const ang = (Math.acos(cl(dot(a, d) / (len(a) * len(d) || 1), -1, 1)) * 180) / Math.PI;
    return Math.max(ang / (0.25 * f), Math.abs(Math.log(c.fovY / f)) / 0.15, dist(p, c.position) / (0.15 * L + 0.05));
  }
  //
  function match(c, s) {
    if (pin) return views().find((v) => v.name === pin) || null;
    if (!c?.position || !c.target) return null;
    let best = null,
      bd = 1;
    for (const v of views()) {
      const K = v.keys,
        a = K[0][0],
        z = K[K.length - 1][0],
        pad = K.length > 1 ? 0.25 : 0.5,
        mine = V?.v === v;
      let e = 9;
      if (s >= a - pad && s <= z + pad) {
        e = off(keyAt(v, s), c);
        //
        if (e > 0.3 && K.length > 1) for (const k of K) e = Math.min(e, 0.3 + 0.7 * off(k, c));
      } else if (shotAt(a) === shotAt(s) && s >= a - 1 && s <= z + 1)
        for (const k of K) e = Math.min(e, 0.5 + off(k, c));
      if (mine) e *= 0.6; //
      if (e < bd) {
        bd = e;
        best = v;
      }
    }
    return best;
  }
  const zoomOf = (c, f) => {
    if (!c?.position || !f?.position) return 1;
    const tn = (x) => Math.tan((x * Math.PI) / 360),
      lens = tn(f.fovY) / tn(c.fovY);
    const near = cl(dist(f.position, f.target) / (dist(c.position, c.target) || 1), 0.5, 8);
    return cl(lens * near, 0.5, 12);
  };
  //
  function viewFor(c, f, s) {
    const v = match(c, s);
    if (v) return { id: 'v:' + v.name, v, zoom: v.zoom || zoomOf(c, f) };
    const sh = shotAt(s);
    if (capture && plan?.shots?.[sh[0]]?.baseMs == null) return null;
    const z = zoomOf(c, f),
      zb = Math.round(Math.log2(z) * 3) / 3;
    return { id: `z:${sh[0]}:${zb}`, zoom: Math.pow(2, zb), est: true };
  }
  //
  //
  const levOn = () => S.lev && live();
  function model(sh, vw = null, lev = levOn()) {
    lev = lev && hasLev;
    const id = (vw ? vw.id + '|' + sh[0] : sh[0]) + (lev ? '|L' : '');
    let A = cache.get(id);
    if (A) return A;
    let P = plan?.shots?.[sh[0]] || null,
      geo = 1,
      span0 = sh;
    if (vw) {
      geo = 1 + (U.geoBoost - 1) * cl((vw.zoom - 1.2) / 1.3, 0, 1);
      if (vw.v) {
        const v = vw.v,
          K = v.keys,
          a = K[0][0],
          e = Math.max(a + 1e-3, K[K.length - 1][0]);
        P = { ...v, cost: { ...(P?.cost || {}), ...(v.cost || {}) } };
        span0 = [sh[0], a, e, sh[3], sh[4], sh[5]];
      } else {
        const Z = plan?.zoom?.[sh[0]] || plan?.zoom?.default || ZOOM[host] || ZOOM.out,
          b0 = P?.baseMs ?? sh[3];
        //
        const m0 = cl(Z[0] + Z[1] * Math.max(0, Math.log2(vw.zoom)), 0.6, 2.5),
          m = capture ? m0 : m0 > 1 ? 1 + Math.min(0.25, (m0 - 1) * 0.6) : m0,
          sp = P ? P.p95Ms - P.baseMs : sh[4] - sh[3];
        P = { ...(P || {}), baseMs: b0 * m, p95Ms: b0 * m + Math.min(sp, 0.6), bins: null, q: null, est: true };
      }
    }
    const measured = P?.baseMs != null && !(P.est && plan?.shots?.[sh[0]]?.baseMs == null);
    const base = P?.baseMs ?? sh[3],
      p95 = P?.p95Ms ?? sh[4];
    //
    const close = !!vw?.v,
      RS0 = reserve(sh);
    if (close && RS0.physics) RS0.physics = 0;
    const R = sum(RS0),
      tgt = close ? Math.max(targetMs, U.viewMs) - (P.back || 0) : targetMs,
      ceil = close ? Math.max(ceilMs, U.viewCeil) - (P.back || 0) : ceilMs;
    const gain = P?.gain ?? 1;
    const E = [],
      RS = [];
    for (const c of C.values()) {
      const mc = P?.cost?.[c.name],
        dc = per(c.cost, sh[0], anyOf(c.cost)),
        p = curve(mc ?? dc);
      if (isRes(c)) {
        RS.push({ c, p: mc || dc != null ? p : null, mc: !!mc });
        continue;
      }
      const lv = LEVER.test(c.name);
      const w =
        c.enabled === false || (lv && !lev)
          ? 0
          : (+per(c.weight, sh[0], anyOf(c.weight) ?? 1) || 0) * (c.kind === 'geometry' ? geo : 1);
      E.push({ c, p, w, lv, gi: isGi(c), top: Math.max(0, costAt(p, c.max)), k: mc ? gain : 1 });
    }
    const act = E.filter((e) => e.w > 0),
      ups = act.filter((e) => e.c.max > 0);
    //
    let ch = 0;
    const cheapSet = new Set();
    for (const e of ups.slice().sort((a, b) => a.top - b.top))
      if (e.top < U.cheap && (ch += e.top) <= 0.8) cheapSet.add(e);
    const paid = ups.filter((e) => !cheapSet.has(e)),
      avg = mean(paid.map((e) => e.top)) || 1;
    for (const e of ups)
      if (!cheapSet.has(e))
        e.s = e.w * (vw && e.c.kind === 'geometry' ? Math.pow(geo, 0.6) : 1) * Math.sqrt(cl(avg / e.top, 0.2, 5));
      else e.cheap = true; //
    //
    let head = 0;
    if (!vw || vw.zoom < 1.5) {
      const first = paid.filter((e) => FIRST.test(e.c.name));
      if (first.length && first.length < paid.length) {
        head = U.first;
        for (const e of first) e.first = true;
      }
    }
    const shared = paid.filter((e) => !e.first);
    const dn = act.filter((e) => e.c.min < 0);
    for (const e of dn)
      if (-costAt(e.p, e.c.min) < CHEAP) {
        e.a = 0;
        e.sp = 1;
      }
    const downs = dn
      .filter((e) => e.a == null)
      .sort(
        (a, b) =>
          a.lv - b.lv || (ORDER[a.c.kind] ?? 0) - (ORDER[b.c.kind] ?? 0) || a.w - b.w || (a.c.name < b.c.name ? -1 : 1),
      );
    const nd = downs.length,
      span = nd > 1 ? 0.6 : 1;
    downs.forEach((e, i) => {
      e.a = nd > 1 ? ((1 - span) * i) / (nd - 1) : 0;
      e.sp = span;
    });
    const gis = E.filter((e) => e.gi && (e.s || e.cheap)),
      giCap = P?.giCap ?? GI_ELASTIC;
    const giAll = gis.reduce((s, e) => s + e.top, 0),
      tail = giAll > giCap ? 0.9 : 1;
    //
    //
    const bins = P?.bins?.length > 1 ? P.bins : null,
      step = P?.step || (span0[2] - span0[1]) / (bins?.length || 1);
    const spread = Math.max(0, p95 - base);
    const capC = Math.min(tgt, ceil - spread) - R;
    const capB = bins ? Math.min(tgt, ceil - (P.noise ?? 0.4)) - R : capC;
    {
      let giLeft = giCap - gis.filter((e) => e.cheap).reduce((s, e) => s + e.top, 0);
      const giSh = shared.filter((e) => e.gi),
        giSum = giSh.reduce((s, e) => s + e.s, 0);
      for (const e of shared) e.lim = e.top;
      //
      for (
        let left = Math.max(0, giLeft), L2 = giSh.slice().sort((a, b) => a.top / a.s - b.top / b.s), ws = giSum;
        L2.length;
      ) {
        const e = L2.shift();
        e.lim = Math.min(e.top, (left * e.s) / ws);
        left -= e.lim;
        ws -= e.s;
      }
      const total = shared.reduce((s, e) => s + e.lim, 0);
      //
      const ord = shared.slice().sort((a, b) => a.lim / a.s - b.lim / b.s);
      const level = (ms) => {
        let ws = shared.reduce((s, e) => s + e.s, 0),
          used = 0;
        for (const e of ord) {
          const L = e.lim / e.s;
          if (used + L * ws >= ms) return (ms - used) / ws;
          used += e.lim;
          ws -= e.s;
        }
        return Infinity;
      };
      //
      const pre = ups.reduce((s, e) => s + (e.cheap || e.first ? e.top : 0), 0),
        room = capC - base - pre;
      const knee = room > 0.2 && total > room * 4 ? room : 0;
      const spend = (u) => (!knee ? u * total : u < 0.7 ? (u / 0.7) * knee : knee + ((u - 0.7) / 0.3) * (total - knee));
      const qFor = (e, ms) => {
        if (ms <= 1e-9) return 0;
        if (ms >= e.top - 1e-9) return e.c.max;
        let a = 0,
          b = e.c.max;
        for (let i = 0; i < 14; i++) {
          const m = (a + b) / 2;
          costAt(e.p, m) <= ms ? (a = m) : (b = m);
        }
        return a;
      };
      for (const e of shared) e.sch = new Float64Array(N + 1);
      //
      const st = shared
          .filter((e) => e.c.steps > 1 || e.c.lv)
          .sort((a, b) => b.w - a.w || a.top - b.top || (a.c.name < b.c.name ? -1 : 1)),
        cont = shared.filter((e) => !st.includes(e));
      st.forEach((e, i) => {
        e.bias =
          e.c.steps > 1 && e.c.steps <= 4 && !(geo > 1.5 && e.c.kind !== 'geometry')
            ? (0.5 - 0.4 * (st.length > 1 ? i / (st.length - 1) : 0.5)) / (e.c.steps - 1)
            : 0;
      });
      for (let i = 1; i <= N; i++) {
        const x = i / N,
          u = cl((x - head) / (tail - head), 0, 1),
          B = spend(u),
          L = u >= 1 ? Infinity : level(B),
          v = tail < 1 ? cl((x - tail) / (1 - tail), 0, 1) : 0;
        let used = 0;
        for (const e of st) {
          let q = qFor(e, Math.min(e.lim, L * e.s));
          if (q > 0) q = snap(e.c, Math.min(e.c.max, q + e.bias));
          let c = costAt(e.p, q);
          if (c > e.lim + 1e-6 || used + c > B + 0.05) {
            q = snap(e.c, qFor(e, Math.max(0, Math.min(e.lim, B - used))));
            c = costAt(e.p, q);
          }
          if (e.sch[i - 1] > q && used + costAt(e.p, e.sch[i - 1]) <= B + 0.05) {
            q = e.sch[i - 1];
            c = costAt(e.p, q);
          }
          used += c;
          e.sch[i] = v > 0 ? snap(e.c, Math.max(q, qFor(e, e.lim + (e.top - e.lim) * v) + 1e-6)) : q;
        }
        //
        let rest = Math.max(0, B - used),
          ws = cont.reduce((s, e) => s + e.s, 0),
          L2 = Infinity;
        if (u < 1)
          for (const e of ord) {
            if (st.includes(e)) continue;
            const l = e.lim / e.s;
            if (l * ws >= rest) {
              L2 = rest / ws;
              break;
            }
            rest -= e.lim;
            ws -= e.s;
          }
        for (const e of cont) e.sch[i] = qFor(e, Math.min(e.lim, L2 * e.s) + (e.top - e.lim) * v);
      }
    }
    const schAt = (e, x) => {
      const i = cl(x * N, 0, N),
        j = Math.min(N - 1, Math.floor(i + 1e-9));
      if (e.bias != null) return e.sch[Math.min(N, Math.floor(i + 1e-9))];
      return e.sch[j] + (e.sch[j + 1] - e.sch[j]) * (i - j);
    };
    const raw = (e, x) =>
      !(e.w > 0)
        ? cl(0, e.c.min, e.c.max)
        : x >= 0
          ? e.first
            ? cl(x / head, 0, 1) * e.c.max
            : e.sch
              ? schAt(e, x)
              : e.cheap
                ? e.c.max
                : cl(0, e.c.min, e.c.max)
          : e.cheap
            ? !lev
              ? e.c.max
              : x > -0.2
                ? e.c.max * (1 + x * 5)
                : e.a != null
                  ? cl((-x - 0.2) / 0.8, 0, 1) * e.c.min
                  : 0
            : e.a != null
              ? cl((-x - e.a) / e.sp, 0, 1) * e.c.min
              : cl(0, e.c.min, e.c.max);
    const up = raw;
    const giAt = (x, f) => {
      let s = 0;
      for (const e of gis) s += Math.max(0, costAt(e.p, snap(e.c, up(e, x) * f)));
      return s;
    };
    //
    const capAt = (x) =>
      tail < 1 && x > tail ? giCap + ((giAll - giCap) * (x - tail)) / (1 - tail) + 0.05 : giCap + 1e-6;
    const giF = (x) => {
      if (x <= 0 || !gis.length) return 1;
      const cap = capAt(x);
      if (giAt(x, 1) <= cap) return 1;
      let lo = 0,
        hi = 1;
      for (let i = 0; i < 16; i++) {
        const m = (lo + hi) / 2;
        giAt(x, m) <= cap ? (lo = m) : (hi = m);
      }
      return lo;
    };
    const val = (e, x, f) => {
      let q = up(e, x);
      if (e.gi && q > 0) q *= f;
      return snap(e.c, cl(q, e.c.min, e.c.max));
    };
    const lo = dn.length ? cl(gMin, -1, 0) : 0,
      hi = ups.length ? cl(gMax, 0, 1) : 0;
    //
    const n = 2 * N,
      tab = new Float64Array(n + 1),
      fac = new Float64Array(n + 1);
    for (let i = 0; i <= n; i++) {
      const x = i / N - 1,
        f = (fac[i] = giF(x));
      let s = 0;
      for (const e of E) s += costAt(e.p, val(e, x, f)) * e.k;
      tab[i] = s;
    }
    for (let i = N + 1; i <= n; i++) if (tab[i] < tab[i - 1]) tab[i] = tab[i - 1];
    for (let i = N - 1; i >= 0; i--) if (tab[i] > tab[i + 1]) tab[i] = tab[i + 1];
    A = {
      sh,
      t0: span0[1],
      vw,
      P,
      measured,
      base,
      p95,
      R,
      RS0,
      tgt,
      ceil,
      E,
      RS,
      tab,
      fac,
      val,
      giF,
      lo,
      hi,
      bins,
      step,
      capC,
      capB,
      floor: measured && tab[N] - tabAt({ tab }, lo) >= 0.3 ? lo : 0,
      tracks: new Map(),
      stepped: E.some((e) => e.c.steps > 1 || e.c.lv),
    };
    A.range = {
      upMs: r3(Math.max(0, tabAt(A, hi) - tab[N])),
      downMs: r3(Math.max(0, tab[N] - tabAt(A, lo))),
      source: !E.length ? 'none' : E.some((e) => P?.cost?.[e.c.name]) ? 'plan' : 'consumers',
    };
    A.lev = lev;
    if (vw?.est && !capture && !lev && P?.est && plan?.shots?.[sh[0]]?.baseMs != null) {
      //
      const F0 = model(sh, null, false),
        g0 = cl(F0.track.g - 0.12 * Math.max(0, Math.log2(vw.zoom)), Math.min(0, F0.track.g), A.hi);
      const want = Math.max(0, F0.track.g) > 0 ? Math.max(0.05, g0) : g0;
      A.base = Math.max(base * 0.7, Math.min(base * 1.3, capC - tabAt(A, want) - 0.01));
      A.p95 = A.base + (p95 - base);
    }
    A.track = lev ? model(sh, vw, false).track : track(A, 1, A.floor);
    A.cap = A.track.vary ? capB : capC;
    cache.set(id, A);
    return A;
  }
  //
  const rangeOf = (A) => {
    if (!hasLev) return A.range;
    const F = model(A.sh, A.vw, true);
    return (F.range2 ||= {
      ...F.range,
      leverMs: r3(Math.max(0, F.range.downMs - model(A.sh, A.vw, false).range.downMs)),
    });
  };
  const full = (A) => (hasLev && !A.lev ? model(A.sh, A.vw, true) : A);
  const here = () => model(shotAt(V?.v ? V.v.keys[0][0] : t), V);
  const there = (s) => {
    if (!V) return model(shotAt(s));
    if (V.v) {
      const K = V.v.keys;
      return pin || (s >= K[0][0] - 1 && s <= K[K.length - 1][0] + 1) ? model(shotAt(K[0][0]), V) : model(shotAt(s));
    }
    return model(shotAt(s), V);
  };
  const tabAt = (A, x) => {
    const i = cl((x + 1) * N, 0, 2 * N),
      j = Math.min(2 * N - 1, Math.floor(i));
    return A.tab[j] + (A.tab[j + 1] - A.tab[j]) * (i - j);
  };
  //
  function fit(A, ms, lo = A.lo) {
    const T = A.tab,
      i0 = Math.ceil((lo + 1) * N - 1e-9),
      i1 = Math.floor((A.hi + 1) * N + 1e-9);
    if (T[i1] <= ms) return A.hi;
    if (T[i0] > ms) return lo;
    let a = i0,
      b = i1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      T[m] <= ms ? (a = m) : (b = m);
    }
    const d = T[b] - T[a];
    return cl((a + (d > 1e-9 && !A.stepped ? (ms - T[a]) / d : 0)) / N - 1, lo, A.hi);
  }
  function track(A, k, lo) {
    if (lo < 0 && k <= 1 + 1e-3 && A.R > 0) {
      //
      const T0 = track1(A, k, 0);
      if (T0.held > 0 || (T0.g > 0 && !T0.vary)) return T0;
      const T1 = track1(
        { ...A, R: 0, capC: A.capC + A.R, capB: A.capB + A.R, tracks: (A.tracks1 ||= new Map()) },
        k,
        lo,
      );
      if (!T0.vary && !T1.vary) return { ...T1, g: Math.min(0, T1.g), held: Math.min(0, T1.g) };
      const n = A.bins.length,
        v = A.bins.map((_, i) => Math.min(T0.vary ? T0.v[i] : T0.g, T1.vary ? T1.v[i] : T1.g));
      return { vary: true, g: mean(v), held: Math.min(...v), v };
    }
    return track1(A, k, lo);
  }
  function track1(A, k, lo) {
    const key = Math.round(k * 500) + (lo < 0 ? 'n' : 'p');
    let T = A.tracks.get(key);
    if (T) return T;
    if (A.tracks.size > 64) A.tracks.clear();
    k = Math.round(k * 500) / 500;
    const one = fit(A, A.capC / k - A.base, lo);
    T = { vary: false, g: one, held: one, v: null };
    if (A.P && A.P.q != null && !A.P.cost && !A.P.bins && k === 1) T.g = T.held = cl(A.P.q, A.lo, A.hi);
    else if (A.bins) {
      const n = A.bins.length,
        raw = A.bins.map((b) => fit(A, A.capB / k - b, lo));
      let rate = A.vw ? 0.4 : U.planRise,
        fr = A.vw ? 0.6 : U.planFall;
      for (const e of A.E)
        if (e.c.rate > 0 && e.w > 0 && !e.c.atCut) {
          rate = Math.min(rate, e.c.rate);
          fr = Math.min(fr, e.c.rate);
        }
      const v = raw.slice();
      for (let i = 1; i < n; i++) v[i] = Math.min(v[i], v[i - 1] + rate * A.step);
      for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], v[i + 1] + fr * A.step);
      //
      const er = v.map((x, i) => Math.min(x, v[Math.max(0, i - 1)], v[Math.min(n - 1, i + 1)]));
      const sm = A.vw ? v : er.map((x, i) => (er[Math.max(0, i - 1)] + 2 * x + er[Math.min(n - 1, i + 1)]) / 4);
      const mn = Math.min(...sm),
        mx = Math.max(...sm);
      if (mx - mn > U.flat) {
        //
        let off = 0;
        const avgAt = (o) => mean(sm.map((x, i) => (A.bins[i] + tabAt(A, Math.max(lo, x - o))) * k));
        for (let i = 0; i < 20 && avgAt(off) > A.tgt - A.R + 0.02; i++) off += 0.02;
        const w = sm.map((x) => Math.max(lo, x - off));
        T = { vary: true, g: mean(w), held: Math.min(...w), v: w };
        //
        if (A.vw?.v)
          T.held = Math.max(
            T.held,
            Math.min(
              fit(A, (A.tgt - A.R) / k - A.base, lo),
              fit(A, (A.ceil - (A.P.noise ?? 0.4) - A.R) / k - Math.max(...A.bins), lo),
            ),
          );
      } else {
        //
        const pk = Math.max(...A.bins),
          c1 = fit(A, (A.tgt - A.R) / k - A.base, lo),
          c2 = fit(A, (A.ceil - (A.P.noise ?? 0.4) - A.R) / k - pk, lo);
        T.g = T.held = Math.min(c1, c2);
      }
    }
    A.tracks.set(key, T);
    return T;
  }
  const lerpB = (A, v, s) => {
    const x = cl((s - A.t0) / A.step - 0.5, 0, v.length - 1),
      i = Math.min(v.length - 2, Math.floor(x));
    return v[i] + (v[i + 1] - v[i]) * (x - i);
  };
  const baseAt = (A, s) => (A.bins ? lerpB(A, A.bins, s) : A.base);
  const gAt = (A, T, s) => (T.vary ? lerpB(A, T.v, s) : T.g);
  const capOf = (A, T) =>
    T.vary
      ? A.capB
      : A.bins
        ? Math.min(A.tgt - A.R, A.ceil - (A.P.noise ?? 0.4) - A.R - (Math.max(...A.bins) - A.base))
        : A.capC;
  const valOf = (A, e, x, T) => {
    const y = e.c.atCut && T ? T.held : x;
    return A.val(e, y, A.giF(y));
  };
  //
  const fixRaw = (n) => (typeof fixed === 'object' && fixed ? (fixed[n] ?? fixed['*'] ?? fixed.default) : fixed);
  const allFixed = () => fixed != null && (typeof fixed !== 'object' || fixed['*'] != null || fixed.default != null);
  const live = () => !capture && !allFixed();
  //
  const S = {};
  let hasLev = false;
  const k0 = () => cl(+(opt.k ?? O.k ?? 1) || 1, 0.5, 3);
  function resetLive() {
    Object.assign(S, {
      k: k0(),
      kf: 1,
      ka: k0(),
      clock: 0,
      W: [],
      grace: U.grace,
      gn: U.graceN,
      overT: 0,
      underT: 0,
      wait: U.upAfter,
      lastUp: -99,
      lastDown: -99,
      dir: 0,
      floorK: {},
      state: 'warmup',
      est: null,
      p95: null,
      fps: null,
      missed: 0,
      rev: 0,
      emerg: 0,
      hot: 0,
      acq: true,
      desc: null,
      stuck: 0,
      seen: 0,
      next: 0,
      fast: false,
      dts: [],
      stalls: 0,
      stallAt: -99,
      note: null,
      mode: 0,
      ks: null,
      kSeen: 0,
      kFrom: 1,
      early: 0,
      kGate: null,
      gate: false,
      gateT: 0,
      res: 0,
      resF: 1,
      resAt: -99,
      resDrops: 0,
      resLow: 0,
      resUp: 0,
      lev: k0() >= U.levK,
      levT: 0,
      levOff: 0,
      levNext: null,
      levKc: 0,
      lostT: 0,
      onPlan: true,
      proven: false,
      cad: 0,
      cadW: [],
      pre: 0,
      preT: 0,
      preOff: 0,
      rescueT: 0,
      rescued: false,
      shed: 0,
      shedT: 0,
      shedBack: 0,
      shedWas: null,
      calmT: 0,
      probeWait: 0,
      probed: -99,
      back: false,
      hotPl: 0,
      easedAt: 0,
      hotLat: 0,
      hotAt: -99,
      eased: false,
    });
    if (k0() >= U.resK) {
      S.kGate = k0();
      S.gate = true;
    }
  }
  resetLive();
  const kc = () => (free ? S.kf : S.k);
  const setK = (v) => {
    v = cl(v, 0.5, 3);
    if (free) S.kf = v;
    else {
      S.k = v;
      if (Math.abs(v - S.ka) > 0.06 || (v === 1 && S.ka !== 1)) S.ka = v;
    }
  };
  const trackK = (A, k) =>
    A.lev ? track(A, k, A.lo) : Math.abs(k - 1) < 1e-3 ? A.track : track(A, k, k > 1 ? A.lo : A.floor);
  //
  const liveTrack = (A) => trackK(A, kc() * (S.res ? resFactor(A, S.res) : 1));
  const planTrack = (A) => (live() ? liveTrack(A) : A.track);
  //
  const aheadTrack = (A) => (live() ? trackK(A, S.ka * (nRes(A) ? resFactor(A, aheadRes(A)) : 1)) : A.track);
  //
  const stepsOf = (c) => {
    if (c.lv) return c.lv.filter((v) => v < 0 && v >= -1).sort((a, b) => b - a);
    const n = Math.max(1, Math.round(c.steps || U.resSteps)),
      lo = cl(c.min, -1, 0);
    return Array.from({ length: n }, (_, i) => (lo * (i + 1)) / n);
  };
  const resOn = (A) => A.RS.filter((e) => e.c.enabled !== false);
  const nRes = (A) => {
    let n = 0;
    for (const e of resOn(A)) n = Math.max(n, stepsOf(e.c).length);
    return n;
  };
  const resQ = (c, i) => {
    if (i <= 0 || c.enabled === false) return 0;
    const st = stepsOf(c);
    return st[Math.min(i, st.length) - 1] ?? 0;
  };
  function resOne(A, e, q) {
    if (!q) return 1;
    const sc = e.c.scale;
    try {
      if (!e.mc && sc != null) {
        const f =
          typeof sc === 'function'
            ? +sc(q, A.sh[0])
            : Array.isArray(sc)
              ? typeof sc[0] === 'number'
                ? sc[
                    Math.max(
                      0,
                      stepsOf(e.c).findIndex((v) => v <= q + 1e-6),
                    )
                  ]
                : costAt(sc, q)
              : typeof sc === 'number'
                ? 1 + (1 - sc) * q
                : costAt(curve(per(sc, A.sh[0], anyOf(sc))), q);
        if (f > 0) return f;
      }
    } catch (x) {
      err(e.c.name, x);
    }
    return e.p ? 1 + costAt(e.p, q) / Math.max(1, A.base) : 1 + 0.35 * q;
  }
  const resFactor = (A, i) => {
    if (i <= 0) return 1;
    let f = 1;
    for (const e of resOn(A)) f *= resOne(A, e, resQ(e.c, i));
    return r3(cl(f, 0.2, 1));
  };
  const gateOpen = () => gated && live() && (gate === 'allow' || (gate === 'auto' && S.gate));
  const resHold = () => U.resHoldS * Math.min(8, 2 ** Math.max(0, S.resDrops - 1));
  const setRes = (A, i) => {
    if (i > S.res) {
      S.resAt = S.clock;
      S.resDrops++;
    }
    S.res = i;
    S.resF = resFactor(A, i);
    S.resLow = S.resUp = 0;
  };
  function pickRes(A) {
    const n = nRes(A);
    if (!n || !live()) return 0;
    A = full(A);
    let i = Math.min(S.res, n);
    if (!gateOpen()) return S.clock - S.resAt >= U.resHoldS || gate === 'never' ? 0 : i;
    const k = Math.max(S.k, S.kGate || 0),
      low = tabAt(A, A.lo),
      pk = A.bins ? Math.max(...A.bins) + (A.P.noise ?? 0.4) : A.p95;
    const over = (j) => {
      const f = resFactor(A, j) * k;
      return Math.max((A.base + low) * f - (targetMs - A.R), (pk + low) * f - (ceilMs - A.R));
    };
    if (over(i) > U.resOverMs) {
      while (i < n && over(i) > U.resOverMs) i++;
      return i;
    }
    if (S.clock - S.resAt >= resHold()) while (i > 0 && over(i - 1) < -U.resRecoverMs) i--;
    return i;
  }
  const aheadRes = (A) => (A === M ? S.res : pickRes(A));
  //
  const levCut = () => {
    for (const c of C.values()) if (LEVER.test(c.name) && !isRes(c) && !c.atCut) return false;
    return true;
  };
  function cutLev() {
    if (S.levNext == null || free) return;
    S.lev = S.levNext;
    if (S.lev && S.levKc > S.k) {
      setK(S.levKc);
      S.ka = S.k;
    }
    S.levNext = null;
  }
  function trackLev(A, E, ke, emerg, step) {
    if (!hasLev) return;
    if (S.levNext === true && !S.lev && E.mode !== 2 && ke < 1.05 && S.clock - S.lastDown > 2) S.levNext = null;
    if (!S.lev) {
      const W = S.W.slice(-40),
        lost =
          ext === 'paced' ? (E.mode === 2 || emerg) && mean(W.map((s) => s.fm)) > 17.6 : emerg && E.ms > ceilMs + 0.5;
      const slow = E.mode !== 1 && ke >= U.levK && ke * (refAt(A) + tabAt(A, A.lo)) > capOf(A, liveTrack(A));
      S.levT = lost || slow ? S.levT + step : Math.max(0, S.levT - step);
      if (S.levT >= (lost ? 0.3 : 0.6)) {
        S.levT = S.levOff = 0;
        if (levCut()) {
          if (!free) {
            S.levNext = true;
            S.levKc = ke;
          }
        } else S.lev = true;
      }
    } else {
      const idle = g >= -0.01 && gAt(A, liveTrack(A), t) >= 0 && ke < U.levK;
      S.levOff = idle ? S.levOff + step : 0;
      if (S.levOff > 3) {
        S.levOff = 0;
        if (levCut()) {
          if (!free) S.levNext = false;
        } else S.lev = false;
      }
    }
  }
  //
  //
  function trackShed(A, E, ke, step) {
    if (!free || ext !== 'paced' || S.shed > 1 || !(U.shedS > 0)) return;
    const W = S.W.filter((s) => S.clock - s.c <= 1);
    if (W.length < 20) return;
    const pace = mean(W.map((s) => s.fm)),
      rf = S.res ? resFactor(A, S.res) : 1,
      held = planned / rf - refAt(A);
    if (!S.shed) {
      const lost = pace > U.holdLost && (E.mode === 2 || ke * planned > ceilMs);
      S.shedT = lost ? S.shedT + step : Math.max(0, S.shedT - step);
      if (S.shedT < U.shedS) return;
      const F = full(A),
        kk = Math.max(ke, pace / planned);
      const x = fit(F, (F.tgt - F.R - U.aim) / (kk * rf) - refAt(F), F.lo);
      S.shed = 1;
      S.shedT = 0;
      if (held - tabAt(F, x) < 0.3) {
        S.shed = 2;
        return;
      }
      S.shedWas = {
        lev: S.lev,
        g: gAt(A, A.track, t),
        el: held,
        q: Object.fromEntries(A.E.map((e) => [e.c.name, e.c.q])),
      };
      S.lev = hasLev;
      setK(kk);
      S.ks = kk;
      S.shedX = x;
      pendCut = 'shed';
      interrupt();
      S.gn = 12;
      S.early = -99;
      S.lastDown = S.clock;
      S.dir = -1;
      S.state = 'down';
    } else {
      const B = S.shedWas,
        fits = pace < 17.1 && E.mode !== 2 && ke * (refAt(A) + B.el) * rf < A.tgt - A.R - 0.5;
      S.shedBack = fits ? S.shedBack + step : 0;
      if (S.shedBack < 4) return;
      S.shed = 2;
      S.lev = B.lev;
      setK(Math.max(1, ke));
      S.ks = null;
      pendCut = 'back';
      interrupt();
      S.gn = 12;
      S.early = -99;
    }
  }
  //
  //
  function trackPre(E, step) {
    if (ext !== 'paced' || free || S.res || !(U.preK > 0)) return;
    const W = S.W.filter((s) => S.clock - s.c <= 1);
    if (W.length < 30) return;
    const r =
      pct(
        W.map((s) => s.r),
        U.pct,
      ) * (plan?.cal?.scale ?? 1);
    if (r >= U.preK) {
      S.preOff = 0;
      S.preT += step;
      if (S.preT >= U.preS) S.pre = S.pre ? S.pre + (r - S.pre) * 0.1 : r;
    } else {
      S.preT = Math.max(0, S.preT - step);
      if (S.pre && r < U.resK) {
        S.preOff += step;
        if (S.preOff > 1) S.pre = S.preT = S.preOff = 0;
      }
    }
  }
  function cutPre(A) {
    if (!S.pre || free || S.res || gate !== 'auto') return;
    const F = full(A),
      k = S.pre,
      pk = F.bins ? Math.max(...F.bins) + (F.P.noise ?? 0.4) : F.p95;
    if (k * (F.base + tabAt(F, F.track.g)) <= targetMs - F.R + 1) return; //
    const low = tabAt(F, F.lo);
    if (nRes(F) && (k * (F.base + low) > targetMs - F.R + U.resOverMs || k * (pk + low) > ceilMs - F.R + U.resOverMs)) {
      S.gate = S.proven = true;
      S.gateT = 0;
      S.kGate = Math.max(S.kGate || 0, k);
    }
    if (hasLev) S.lev = true;
    if (k > S.k) {
      setK(k);
      S.ka = S.k;
    }
  }
  //
  function trackRescue(A, step) {
    if (ext !== 'paced' || free || S.rescued || !(U.rescueS > 0) || !isFinite(U.resWaitS)) return;
    const W = S.W.slice(-24);
    if (W.length < 16) return;
    const pace = mean(W.map((s) => Math.min(s.fm, 40))),
      deep = mean(W.map((s) => s.fl));
    //
    const G = W.map((s) => s.ms).sort((x, y) => x - y),
      c = G.length >> 3,
      gpu = mean(G.slice(c, G.length - c)),
      h = W.length >> 1;
    const both = Math.min(mean(W.slice(0, h).map((s) => s.ms)), mean(W.slice(h).map((s) => s.ms)));
    const rf = S.res ? resFactor(A, S.res) : 1,
      pl = mean(W.map((s) => s.pl)),
      kk = Math.max(pace, Math.min(gpu, pace * 1.1)) / pl;
    const lost = pace > 18 && kk >= U.rescueK && both > 16.5 && (deep >= 1.5 || gpu > 17.5);
    S.rescueT = lost ? S.rescueT + step : Math.max(0, S.rescueT - step);
    if (S.rescueT < U.rescueS) return;
    S.rescued = true;
    S.rescueT = 0;
    const F = full(A),
      held = planned / rf - refAt(A),
      low = tabAt(F, F.lo),
      n = nRes(F);
    let i = S.res;
    if (gated && (gate === 'allow' || (gate === 'auto' && kk >= U.resK))) {
      if (gate === 'auto') {
        S.gate = S.proven = true;
        S.gateT = 0;
        S.kGate = Math.max(S.kGate || 0, kk);
      }
      const over = (j) => kk * (Math.max(refAt(F), F.base) + low) * resFactor(F, j) - (targetMs - F.R);
      while (i < n && over(i) > U.resOverMs) i++;
    }
    //
    let frozen = 0;
    for (const e of F.E)
      if (e.c.atCut) frozen += Math.max(0, (costAt(e.p, e.c.q) - costAt(e.p, F.val(e, F.lo, 1))) * e.k);
    if (frozen < 0.5 * (held - low) || (i === S.res && held - low < 0.5)) return;
    if (i !== S.res) setRes(F, i);
    if (hasLev) {
      S.lev = true;
      S.levNext = null;
    }
    setK(kk);
    S.ka = S.k;
    S.kSeen = kk;
    interrupt();
    S.gn = 12;
    S.early = -99;
    S.lastDown = S.clock;
    S.dir = -1;
    S.stuck = 0;
    S.state = 'down';
    pendCut = 'res';
  }
  function trackGate(A, E, ke, goal, step) {
    if (!gated) return;
    A = full(A);
    if (E.mode !== 1 || S.kGate != null) {
      let r = cl(E.mode === 1 ? ke : E.k, 0.5, 3);
      //
      if (ext === 'paced' && !S.res) {
        const W = S.W.filter((s) => S.clock - s.c <= 1),
          fm = W.map((s) => s.fm).sort((x, y) => x - y),
          c = fm.length >> 4;
        const pace = mean(fm.slice(c, fm.length - c));
        if (pace > U.gateLost || (E.mode === 2 && E.ms > 17.5 && pace > 17)) {
          if (r >= U.resK) S.proven = true;
        }
        //
        else if (!(S.gate && S.proven && kc() >= U.resK)) {
          S.proven = false;
          r = Math.min(r, Math.max(1, Math.min(kc(), U.resKOff - 0.05)));
        }
      }
      S.kGate = S.kGate == null ? r : S.kGate + (r - S.kGate) * (1 - Math.exp(-step / 0.5));
      const flip = S.gate ? S.kGate < U.resKOff : S.kGate >= U.resK;
      S.gateT = flip ? S.gateT + step : Math.max(0, S.gateT - step);
      if (S.gateT >= U.resSustainS) {
        S.gate = !S.gate;
        S.gateT = 0;
      }
    }
    const n = nRes(A);
    if (!n) return;
    const f = resFactor(A, S.res),
      tgt = targetMs - A.R,
      low = refAt(A) + tabAt(A, A.lo),
      bottom = ke * low * f;
    //
    const able = gateOpen() || (gate === 'auto' && S.gateT > 0);
    S.resLow = bottom > tgt + U.resOverMs && able && S.res < n ? S.resLow + step : 0;
    const inside = resOn(A).every((e) => !e.c.atCut);
    let next = S.res;
    if (gateOpen() && S.resLow > (inside ? U.resFloorS : U.resWaitS) && S.clock - S.resAt > 1.5) {
      next = S.res + 1;
      while (next < n && ke * low * resFactor(A, next) > tgt + U.resOverMs) next++;
    } else if (S.res > 0) {
      const up = ke * low * resFactor(A, S.res - 1);
      S.resUp = !gateOpen() || up < tgt - U.resRecoverMs ? S.resUp + step : 0;
      if (
        S.resUp > (inside ? U.resFloorS * 2 : isFinite(U.resWaitS) ? U.resRecoverS : Infinity) &&
        S.clock - S.resAt >= resHold()
      )
        next = S.res - 1;
    }
    S.resF = f;
    if (next !== S.res) {
      setRes(A, next);
      setK(ke);
      interrupt();
      S.gn = 12;
      S.early = -99;
      S.lastDown = S.clock;
      S.stuck = 0;
      S.dir = 0;
      pendCut = 'res';
    }
  }
  const refAt = (A) => baseAt(A, t);
  // cadence: a display or browser capped below 60 fps (30 fps in low power mode) gives long, steady intervals with at most
  //
  function cadence(fm, fl, ms, cpu) {
    if (ext !== 'paced' || !(fm > 0) || fm > 200) return;
    const C = S.cadW;
    C.push([fm, fl, ms, cpu]);
    if (C.length > 16) C.shift();
    if (C.length < 12) return;
    //
    const F = C.map((x) => x[0]),
      g = [...F].sort((a, b) => a - b),
      c = F.length >> 3,
      m = mean(g.slice(c, g.length - c));
    if (S.cad) {
      if (mean(F.slice(-8)) < S.cad * 0.75) {
        S.cad = 0;
        C.length = 0;
        S.W.length = 0;
      }
      return;
    }
    if (m < 24 || m > 60) return;
    let ok = 0;
    for (let i = 1; i < F.length; i++) if (Math.abs((F[i] + F[i - 1]) / 2 - m) < m * 0.2) ok++;
    const h = F.length >> 1,
      a = mean(F.slice(0, h)),
      b = mean(F.slice(h));
    const Q = C.map((x) => x[1]),
      G = C.map((x) => x[2]);
    // a GPU that is really behind keeps two or more frames queued; under a cap at most one is
    if (
      ok >= (F.length - 1) * 0.75 &&
      Math.abs(a - b) < m * 0.15 &&
      pct(F, 0.1) > m * 0.5 &&
      mean(Q) < 1.1 &&
      Q.filter((v) => v >= 2).length <= F.length * 0.15 &&
      pct(G, 0.5) < m * 1.05 &&
      pct(
        C.map((x) => x[3]),
        0.5,
      ) <
        m * 0.6
    ) {
      S.cad = m;
      C.length = 0;
      S.W.length = 0;
    }
  }
  function sample(ms, pl, f) {
    if (!(ms >= 0) || !(pl > 0) || (ms === 0 && ext !== 'paced')) return;
    cadence(f.frameMs || 0, f.inFlight ?? 0, ms, f.cpuMs || 0);
    const fl = f.inFlight ?? 0,
      fm = S.cad && f.frameMs ? (f.frameMs * 16.667) / S.cad : f.frameMs || 0;
    if (S.grace > 0 || S.gn > 0) {
      S.gn--;
      //
      if (S.early >= 0)
        S.early = fl >= 3 && ms > ceilMs * 1.1 && ms < U.stall && S.grace < U.grace * 0.6 ? (S.early || 0) + 1 : 0;
      if (S.early < 5) return;
      S.grace = 0;
      S.gn = 0;
    }
    //
    const lim = Math.max(U.stall, 3 * (S.est || pl * kc()));
    if (ms > lim || fm > lim) {
      if (S.clock - S.stallAt > 1.0 || S.clock - S.stallAt < 0.05) {
        if (S.clock - S.stallAt > 1.0) {
          S.stalls++;
          S.stallAt = S.clock;
        }
        S.gn = 6;
        S.hot = 0;
        return;
      }
      ms = Math.min(ms, lim);
    }
    if (S.early < 0) S.early = 0;
    S.W.push({
      c: S.clock,
      ms,
      r: ms / pl,
      pl,
      fl,
      fm: Math.min(fm || 16.7, lim),
      cpu: f.cpuMs || 0,
      lat: f.latMs || 0,
      n: 1,
    });
    //
    if (ext === 'paced' && S.W.length > 1 && ms < 0.3 * pl) {
      const p = S.W[S.W.length - 2],
        n = p.n + 1;
      if (p.n < 4 && (p.ms * p.n + ms) / n > 0.5 * pl) {
        const avg = (p.ms * p.n + ms) / n;
        for (let i = S.W.length - n; i < S.W.length; i++) {
          const w = S.W[i];
          w.ms = avg;
          w.r = avg / w.pl;
          w.n = n;
        }
      }
    }
    S.seen++;
    while ((S.W.length > 60 && S.clock - S.W[0].c > U.winUp + 0.5) || S.W.length > 400) S.W.shift();
    if (ext === 'paced') {
      //
      //
      const L8 = S.W.slice(-24).filter((s) => s.c > S.lastDown + 0.1);
      if (L8.length >= 24 && fl >= 3) {
        const fmA = mean(L8.map((s) => s.fm)),
          g1 = pct(
            L8.slice(0, 12).map((s) => s.ms),
            0.5,
          ),
          g2 = pct(
            L8.slice(12).map((s) => s.ms),
            0.5,
          );
        S.hot = g1 > 17 && g2 > 17 && (fmA > 17.8 || Math.min(g1, g2) > 18.5) ? 8 : 0;
        if (S.hot) S.emerg = S.clock + 0.3;
      } else S.hot = 0;
    } else {
      const bad = ms > ceilMs + 0.5;
      S.hot = bad ? S.hot + 1 : Math.max(0, S.hot - 1);
      if (bad && S.hot >= 3) S.emerg = S.clock + 0.3;
    }
  }
  //
  //
  function estimate(w, minN, from = -1) {
    let X = S.W.filter((s) => S.clock - s.c <= w && s.c >= from);
    if (X.length < minN && ext === 'paced') X = S.W.filter((s) => s.c >= from).slice(-minN); //
    if (X.length < minN) return null;
    if (ext !== 'paced')
      return {
        k: pct(
          X.map((s) => s.r),
          0.5,
        ),
        n: X.length,
        mode: 0,
        ms: pct(
          X.map((s) => s.ms),
          0.5,
        ),
      };
    const fl = mean(X.map((s) => s.fl)),
      fm = mean(X.map((s) => s.fm)),
      pl = mean(X.map((s) => s.pl));
    const cal = plan?.cal?.scale ?? 1;
    if (fl >= 1.9 || (fm > 17.8 && fl >= 1.5)) {
      //
      const g = X.map((s) => s.ms).sort((a, b) => a - b),
        ms = mean(g.slice(g.length >> 3, g.length - (g.length >> 3)));
      const h = X.length >> 1,
        grow = mean(X.slice(h).map((s) => s.fl)) - mean(X.slice(0, h).map((s) => s.fl));
      const lost = fm > 17.6,
        both = Math.min(mean(X.slice(0, h).map((s) => s.ms)), mean(X.slice(h).map((s) => s.ms)));
      if (
        X.length >= 20 &&
        ((lost && ms > 16.3 && both > 15.5) || (fl >= 3 && both > 16.8) || (grow > 1 && both > 16.6))
      )
        return { k: Math.max(ms, lost ? Math.min(fm, ms * 1.1) : 0, 17) / pl, n: X.length, mode: 2, ms };
      //
      return { k: ms / pl, lo: (Math.min(ms, 15) * 0.95) / pl, hi: (ceilMs + 0.6) / pl, n: X.length, mode: 1, ms };
    }
    let ms =
        pct(
          X.map((s) => s.ms),
          U.pct,
        ) * cal,
      r =
        pct(
          X.map((s) => s.r),
          U.pct,
        ) * cal;
    //
    const md =
      pct(
        X.map((s) => s.r),
        0.5,
      ) * cal;
    if (r < md * 0.75) {
      const g = X.map((s) => s.r).sort((a, b) => a - b),
        c = g.length >> 3;
      r = Math.max(r, mean(g.slice(c, g.length - c)) * cal * 0.97);
      ms = r * pl;
    }
    const qf = X.filter((s) => s.fl >= 1).length / X.length;
    //
    if (qf > 0.8 && ms > U.sat)
      return { k: r, lo: Math.max(U.satLo, ms - 1.2) / pl, hi: (ceilMs + 0.6) / pl, n: X.length, mode: 1, ms };
    return { k: r, n: X.length, mode: 0, ms };
  }
  const believe = (E, k, A) => {
    let v = E.mode === 1 ? cl(k, E.lo, Math.max(E.lo, E.hi)) : E.k;
    if (A.measured && !A.vw?.est && Math.abs(v - 1) < (ext === 'paced' ? U.pTrust : U.trust)) v = 1;
    //
    if (ext === 'paced' && !free && A.measured) v = Math.max(v, U.kMin);
    return v;
  };
  function control() {
    const A = M,
      T = liveTrack(A),
      cap = capOf(A, T),
      k = kc(),
      step = 0.05,
      rf = S.res ? resFactor(A, S.res) : 1;
    const goal = gAt(A, T, t),
      plGoal = (refAt(A) + tabAt(A, goal)) * rf;
    const emerg = S.clock < S.emerg;
    const P = ext === 'paced',
      tol = P ? U.pTol : U.tol,
      band = P ? U.pBand : U.band,
      after = P ? U.pAfter : U.downAfter;
    //
    const since = S.clock - S.lastDown;
    if (P) {
      trackRescue(A, step);
      if (pendCut) return;
    }
    if (P && since < 0.6) return;
    const E = P ? estimate(emerg ? 0.6 : U.pWin, 20, S.lastDown + 0.15) : estimate(emerg ? 0.4 : U.win, emerg ? 6 : 12);
    if (!E) return;
    let ke = believe(E, k, A);
    if (P) {
      S.ks = S.ks == null || E.mode === 2 ? ke : S.ks + (ke - S.ks) * 0.15;
      ke = S.ks;
    }
    S.est = ke * planned;
    S.mode = E.mode;
    S.p95 = pct(
      S.W.map((s) => s.ms),
      0.95,
    );
    const overBy = ke * plGoal - cap,
      fk = free ? 'free' : 'film';
    //
    if (P && A.vw?.v && A.measured && Math.abs(k - 1) < 1e-3 && !S.res) {
      const W = S.W.filter((s) => S.clock - s.c <= 1),
        lost = W.length >= 20 && (mean(W.map((s) => s.fm)) > U.holdLost || (E.mode === 2 && E.ms > 17.5));
      S.lostT = lost ? S.lostT + step : Math.max(0, S.lostT - step);
      if (S.lostT < U.holdS) {
        S.overT = S.underT = S.levT = 0;
        if (S.kGate != null) {
          S.kGate += (1 - S.kGate) * (1 - Math.exp(-step / 0.5));
          S.gateT = S.gate && S.kGate < U.resKOff ? S.gateT + step : 0;
          if (S.gateT >= U.resSustainS) {
            S.gate = false;
            S.gateT = 0;
          }
        }
        S.ks = 1;
        S.est = planned;
        S.state = goal >= A.hi - 1e-6 ? 'max' : 'hold';
        return;
      }
    }
    trackPre(E, step);
    trackLev(A, E, ke, emerg, step);
    if (hasLev && S.lev !== A.lev) {
      M = here();
      return;
    }
    trackShed(A, E, ke, step);
    if (pendCut) return;
    trackGate(A, E, ke, goal, step);
    if (pendCut) return;
    //
    const W30 = P ? S.W.slice(-30) : null,
      lat = P
        ? pct(
            W30.map((s) => s.lat),
            0.5,
          )
        : 0,
      deep = P ? mean(W30.map((s) => s.fl)) : 0,
      pace = P ? mean(W30.map((s) => s.fm)) : 0;
    if (P && E.mode === 2) {
      if (deep >= 2.5) {
        if (S.clock - S.hotAt >= 2) {
          S.hotLat = 0;
          S.hot0 = S.clock;
        }
        S.hotLat = Math.max(lat, S.hotLat);
        S.hotAt = S.clock;
        S.hotPl = planned;
        S.hotMs = E.ms;
      }
      S.eased = false;
      S.calmT = 0;
    } else if (
      P &&
      !S.eased &&
      S.clock - S.hotAt < 20 &&
      k > 1.03 &&
      pace < 17.1 &&
      deep < 1.6 &&
      S.hotLat > 35 &&
      lat < S.hotLat * 0.6 &&
      planned > S.hotPl - 1.2 &&
      S.hotAt - S.hot0 > 1
    ) {
      S.eased = S.back = true;
      S.easedAt = S.clock;
      S.W.splice(0, Math.max(0, S.W.length - 20));
      S.overT = 0;
      S.emerg = 0;
      S.stuck = 0;
      S.floorK = {};
      S.wait = U.upAfter;
      S.probeWait = 0;
      S.ks = null;
      S.calmT = 0.4;
      return;
    }
    if (S.back && (S.clock - S.easedAt > 10 || (k <= 1.001 && Math.abs(g - goal) < 0.01))) S.back = false;
    if (S.stuck > S.clock && ke > k * 0.8) {
      S.state = 'stuck';
      return;
    }
    const cpu = pct(
      S.W.slice(-20).map((s) => s.cpu),
      0.5,
    );
    if (ext === 'paced' && cpu > limitMs * 0.9 && cpu > E.ms) {
      S.state = 'cpu';
      return;
    }
    //
    const blurred = P && cpu > 8;
    const hard = ke * plGoal > ceilMs + (P ? 0.6 : 0.2) && E.mode !== 1;
    //
    const parked = P && E.mode === 1 && !emerg && (S.back || (k > 1.01 && tabAt(A, goal) - tabAt(A, A.lo) < 0.1));
    if (!parked && overBy > (emerg || hard || E.mode === 2 ? 0.1 : tol)) {
      S.overT += step;
      S.underT = 0;
      const atFloor = tabAt(A, goal) - tabAt(A, A.lo) < 0.1;
      if (atFloor && Math.abs(g - goal) < 0.01) S.state = 'floor';
      if (S.overT < (E.mode === 2 ? (P ? 0.25 : U.downAfter) : hard && !P ? U.downAfter : after) && !emerg) return;
      if (atFloor) {
        S.state = 'floor';
        S.acq = false;
        const kf = cap / Math.max(1, (refAt(A) + tabAt(A, A.lo)) * rf); //
        setK(Math.max(k, Math.min(ke, Math.max(kf * 1.1, k))));
        return;
      }
      let want = (ke * cap) / (cap - U.aim);
      want = Math.min(want, (1.05 * cap) / Math.max(1, (refAt(A) + tabAt(A, A.lo)) * rf));
      if (S.clock - S.probed < 8) {
        S.probeWait = Math.min(40, Math.max(6, S.probeWait * 2));
        S.eased = S.back = false;
        S.hotAt = -99;
        S.probed = -99;
      }
      if (S.dir > 0 && S.clock - S.lastUp < U.revWin && ke < k * 1.3 && k < S.kFrom - 0.01) {
        S.rev++;
        S.wait = Math.min(U.upMax, S.wait * 2);
        const o = S.floorK[fk];
        S.floorK[fk] = {
          k: Math.max(o?.k || 0, k + (Math.max(want, k * 1.02) - k) * 0.6),
          at: S.clock,
          ke: Math.min(ke, o?.ke ?? 9),
        };
      }
      if (S.dir >= 0 || !S.desc) S.desc = { ms: E.ms, pl: planned, at: S.clock, ke };
      if (P) want = Math.min(want, k * (emerg ? 1.6 : 1.2));
      setK(k + (Math.max(want, k) - k) * (emerg || S.acq ? 1 : U.gainDown));
      S.kSeen = ke;
      S.dir = -1;
      S.lastDown = S.clock;
      S.overT = P ? 0 : -0.2;
      S.state = emerg ? 'emergency' : 'down';
      S.acq = false;
      S.fast = false;
      const d = S.desc,
        exp = (d.pl - planned) * d.ke;
      if (
        exp > 2 &&
        S.clock - d.at > 2 &&
        ke < 1.5 &&
        d.ms - E.ms < exp * 0.1 &&
        E.mode !== 1 &&
        tabAt(A, goal) - tabAt(A, A.lo) < 1.5
      ) {
        S.stuck = S.clock + 5;
        S.desc = null;
        S.state = 'stuck';
        S.note = `lowering q saved nothing in ${A.sh[0]}`;
      }
      return;
    }
    S.overT = Math.max(0, S.overT - step);
    const settled = Math.abs(g - goal) < 0.01;
    if (settled && goal < A.hi && tabAt(A, goal) - tabAt(A, A.lo) < 0.1 && ke * plGoal > cap - 0.5) S.state = 'floor';
    else if (
      settled &&
      (S.state === 'down' ||
        S.state === 'emergency' ||
        S.state === 'up' ||
        S.state === 'warmup' ||
        S.state === 'floor' ||
        S.state === 'stuck' ||
        S.state === 'cpu')
    )
      S.state = 'hold';
    const eased = P && S.eased && S.clock - S.easedAt < 8,
      est = !!A.vw?.est;
    const F = eased ? estimate(0.7, 20) : estimate(est ? 0.8 : U.winUp, S.acq || est ? 20 : 40);
    if (!F) return;
    let ku = believe(F, k, A);
    //
    if (
      P &&
      (F.mode === 1 || blurred || eased) &&
      E.mode !== 2 &&
      pace < 17.1 &&
      deep < 1.8 &&
      goal < A.hi - 1e-6 &&
      ((k > 1.01 && (S.back || free)) || est)
    ) {
      S.calmT += step;
      const need = (eased ? 0.4 : est ? 0.6 : 1) + S.probeWait;
      if (S.calmT >= need && (settled || S.clock - S.lastUp > 1.5) && tabAt(A, A.hi) - tabAt(A, goal) >= 0.05) {
        //
        const c0 = tabAt(A, goal),
          lo2 = est ? 0.6 : k > 1.01 ? 1 : U.kMin;
        let nk = k;
        for (let i = 0; i < 40 && nk > lo2; i++) {
          nk = Math.max(lo2, nk - 0.01);
          const g2 = gAt(A, trackK(A, nk * rf), t);
          if (g2 >= A.hi || (eased ? nk <= 1.001 : tabAt(A, g2) - c0 >= 1)) break;
        }
        if (nk < k) {
          S.back = true;
          if (!S.eased) S.easedAt = S.clock;
          if (S.dir <= 0) S.kFrom = k;
          setK(nk);
          S.ks = nk;
          S.dir = 1;
          S.lastUp = S.probed = S.clock;
          S.state = 'up';
          S.fast = eased || est;
          S.desc = null;
          delete S.floorK[fk];
        }
        S.calmT = eased ? need * 0.5 : need * 0.3;
        S.acq = false;
        return;
      }
    } else S.calmT = Math.max(0, S.calmT - step);
    if (blurred) ku = Math.max(ku, Math.min(k, 1));
    if (P && !free && k < 1 && F.mode === 1 && F.ms > 15.5 && A.measured) {
      S.doubt = (S.doubt || 0) + step;
      if (S.doubt > 2) {
        S.doubt = 0;
        setK(Math.min(1, k + 0.1));
      }
    } else S.doubt = 0;
    const fl = S.floorK[fk];
    //
    if (!free && A.measured && ku < 1 && ku > 1 - (P ? U.pTrust * 1.7 : U.trust * 2)) ku = 1;
    if (P && A.vw?.v && A.measured && ku < 1) ku = 1;
    //
    const spell =
      F.mode === 0 &&
      ((k > 1.2 && ku < Math.min(k, S.kSeen || k) * (P ? 0.8 : 0.85)) || (eased && k > 1.03 && ku < k - 0.03));
    if (spell) {
      S.floorK = {};
      S.wait = U.upAfter;
    } else if (fl) {
      if (F.mode === 0 && ku < fl.ke * 0.85 && S.clock - fl.at > 4) delete S.floorK[fk];
      else ku = Math.max(ku, Math.min(k, fl.k));
    }
    const under = cap - ku * plGoal;
    if (goal >= A.hi - 1e-6 || tabAt(A, A.hi) - tabAt(A, goal) < 0.05) {
      if (ku < k) setK(k + (ku - k) * 0.1);
      if (settled) S.state = 'max';
      S.acq = false;
      S.underT = 0;
      return;
    }
    if (settled && S.state === 'max') S.state = 'hold';
    const quick = est && !fl;
    if (
      under > (quick ? 0.6 : band) ||
      spell ||
      (ku === 1 && k > 1 && under > (P ? 0.5 : 0.15)) ||
      (S.acq && !P && under > 0.3)
    ) {
      S.underT += step;
      if (S.underT >= (S.acq || eased ? 0.3 : quick ? 0.4 : spell ? 0.8 : S.wait)) {
        const want = ku === 1 ? 1 : (ku * cap) / (cap - U.aim);
        if (want < k - (ku === 1 ? 0.005 : P ? 0.04 : 0.03)) {
          if (S.dir <= 0) S.kFrom = k;
          setK(
            P
              ? k - want < 0.05
                ? want
                : Math.max(want, k - Math.max(0.04, (k - want) * (eased || quick ? 0.85 : spell ? 0.7 : 0.5)))
              : ku === 1 || S.acq || spell
                ? want
                : k + (want - k) * U.gainUp,
          );
          S.dir = 1;
          S.lastUp = S.clock;
          S.state = 'up';
          S.fast = (!P && (S.acq || spell || under > 2.5)) || (P && (spell || quick));
        }
        S.underT = eased || quick ? 0.3 : S.wait * 0.4;
        S.acq = false;
        S.desc = null;
      }
    } else {
      S.underT = Math.max(0, S.underT - step);
      S.acq = false;
      if (settled && S.clock - S.lastDown > 30) {
        S.wait = U.upAfter;
        S.floorK = {};
      }
    }
  }
  //
  function push(c, q, ctx) {
    if (q === c.q && c.done) return;
    c.q = q;
    c.done = true;
    try {
      c.apply?.(q, ctx);
    } catch (e) {
      err(c.name, e);
    }
  }
  function apply(cut, dt = 0) {
    const A = (M = here()),
      T = planTrack(A),
      ctx = { t, shot: A.sh[0], cut, free, capture };
    const goal = gAt(A, T, t);
    //
    const exact = live() && T === A.track && !A.vw?.est && (cut || S.onPlan || Math.abs(goal - g) < 0.03);
    S.onPlan = exact;
    if (!live() || cut || exact) {
      g = gv = goal;
    } else {
      const emerg = S.clock < S.emerg,
        d = goal - gv;
      let up = Math.max(S.fast ? (S.eased ? 1 : A.vw?.est ? 0.6 : U.riseFast) : U.rise, U.planRise) * dt,
        dn = (emerg ? U.fallE : U.fall) * dt;
      //
      if (d > 0 && gv < 0 && S.back && tabAt(A, 0) - tabAt(A, gv) < 1) {
        gv = g = Math.min(0, goal);
      }
      if (Math.abs(d) > 0.05) {
        const sl = Math.abs(tabAt(A, cl(gv + Math.sign(d) * 0.25, -1, 1)) - tabAt(A, gv)) * 4;
        if (sl < 1) {
          up = Math.max(up, Math.min(1, 0.6 / Math.max(sl, 0.1)) * dt);
          dn = Math.max(dn, 2 * dt);
        }
      }
      gv += cl(goal - gv, -dn, up);
      g += (gv - g) * (1 - Math.exp(-dt / U.ease));
      if (Math.abs(gv - g) < 2e-3) g = gv;
      if (S.dir > 0 && d > 0.01) S.lastUp = S.clock;
    }
    let el = 0;
    const f = A.giF(g),
      fh = A.giF(T.held);
    for (const e of A.E) {
      const c = e.c,
        fx = fixRaw(c.name);
      let q;
      if (fx != null)
        q =
          e.lv && capture && (typeof fixed !== 'object' || fixed[c.name] == null)
            ? 0
            : snap(c, cl(+fx, c.min, c.max), true);
      else {
        if (c.atCut && !cut && c.done) {
          el += costAt(e.p, c.q) * e.k;
          continue;
        }
        q = c.atCut ? A.val(e, T.held, fh) : A.val(e, g, f);
        if (live() && !cut && !exact && c.done) {
          if (c.rate > 0 && !(c.steps > 1)) q = c.q + cl(q - c.q, -c.rate * dt, c.rate * dt);
          if (c.steps > 1 && q > c.q && A.val(e, Math.min(A.hi, g - 0.04), f) < q) q = c.q; //
        }
      }
      push(c, q, ctx);
      el += costAt(e.p, c.q) * e.k;
    }
    planned = refAt(A) + el;
    if (A.RS.length) {
      let f = 1;
      for (const e of A.RS) {
        const c = e.c;
        let q = 0;
        if (allFixed()) q = cl(+(resPin(c.name) ?? 0), -1, 0);
        else if (live()) q = resQ(c, S.res);
        push(c, q, ctx);
        f *= resOne(A, e, q);
      }
      planned *= cl(f, 0.2, 1);
    }
  }
  const resPin = (n) => (fixed && typeof fixed === 'object' ? fixed[n] : undefined) ?? resFix;
  function refresh() {
    const sh = shotAt(t),
      cut = sh !== cur || !!pendCut;
    cur = sh;
    pendCut = false;
    if (cut && live()) {
      const A = here();
      if (A.RS.length) {
        const i = pickRes(A);
        if (i !== S.res) {
          S.gn = 12;
          S.early = -99;
        }
        setRes(A, i);
      }
    }
    apply(cut);
  }
  //
  const seed = () => {
    for (const s of plan?.consumers || [])
      if (s?.name && !C.has(s.name)) {
        const c = {
          kind: 'shading',
          cost: 1,
          weight: 1,
          min: 0,
          max: 1,
          enabled: true,
          ...s,
          atCut: !!s.onCut || cutOnly(s),
          apply: null,
          stats: null,
          scale: null,
          q: 0,
          done: false,
          ghost: true,
        };
        setSteps(c, s.steps);
        Object.defineProperty(c, 'ms', {
          get() {
            const e = here().E.find((e) => e.c === c);
            return e ? costAt(e.p, c.q) * e.k : 0;
          },
        });
        C.set(c.name, c);
        if (LEVER.test(c.name)) hasLev = true;
      }
  };
  const dirty = () => {
    cache.clear();
    if (!live() || !cur) {
      pendCut = true;
      refresh();
    } else apply(false, 0);
  };
  const gq = () =>
    typeof fixed === 'number' ? fixed : fixed && fixed['*'] != null && Object.keys(fixed).length > 1 ? +fixed['*'] : g;
  function valueAt(name, s) {
    const A = there(s),
      T = aheadTrack(A),
      c = C.get(name),
      fx = fixRaw(name);
    if (!c) return fx == null ? gAt(A, T, s) : +fx;
    if (isRes(c)) return live() ? resQ(c, aheadRes(A)) : c.q;
    if (fx != null)
      return capture && LEVER.test(name) && (typeof fixed !== 'object' || fixed[name] == null)
        ? 0
        : snap(c, cl(+fx, c.min, c.max), true);
    return valOf(
      A,
      A.E.find((e) => e.c === c),
      gAt(A, T, s),
      T,
    );
  }
  const paused = () => live() && (S.clock < S.emerg || (S.state === 'down' && g - gv > 0.02));
  function interrupt(long = true) {
    S.W.length = 0;
    S.ks = null;
    S.grace = long ? U.grace : U.grace / 2;
    S.gn = long ? U.graceN : 4;
    S.overT = S.underT = 0;
    S.hot = 0;
    S.emerg = 0;
    S.desc = null;
  }
  //
  function cutOnly(o) {
    if (o.kind === 'resolution') return false;
    if (CUTONLY.test(o.name) || o.pops || o.switches || [].concat(O.onCut || [], plan?.onCut || []).includes(o.name))
      return true;
    const oc = o.onCut ?? o.atCut ?? o.cut;
    if (oc != null) return false;
    return Array.isArray(o.steps) ? o.steps.length > 0 && o.steps.length <= 6 : o.steps > 1 && o.steps <= 6;
  }
  function setSteps(c, s) {
    c.lv = Array.isArray(s) ? s.map(Number).filter(Number.isFinite) : null;
    c.steps = c.lv ? 0 : s | 0;
  }
  const rangeWarn = (r, n) =>
    r.source === 'none'
      ? []
      : [
          ['upMs', 'above'],
          ['downMs', 'below'],
        ]
          .filter(([k]) => r[k] < U.minRangeMs)
          .map(([k, w]) => `${n}: q controls only ${r[k].toFixed(2)} ms ${w} 0`);
  const b = {
    version: 1,
    core: 'of-1',
    host,
    get shot() {
      return shotAt(t)[0];
    },
    get t() {
      return t;
    },
    get free() {
      return free;
    },
    get capture() {
      return capture;
    },
    get state() {
      return O.off ? 'off' : allFixed() ? 'fixed' : capture ? 'capture' : S.state;
    },
    add(o) {
      if (!o?.name) throw new Error('budget.add needs a name');
      const kind = o.kind || 'shading',
        R0 = kind === 'resolution';
      //
      const d0 = per(o.cost, '', anyOf(o.cost)),
        onlyDown =
          (typeof d0 === 'number' && d0 < 0) ||
          (Array.isArray(d0) && d0.length > 0 && d0.every((p) => p[0] <= 0) && d0.some((p) => p[0] < 0));
      const bind = (f) => (typeof f === 'function' ? f.bind(o) : f);
      const c = {
        name: o.name,
        kind,
        cost: o.cost ?? (R0 ? null : 1),
        weight: o.weight ?? 1,
        min: o.min ?? (R0 || onlyDown ? -1 : 0),
        max: o.max ?? (R0 || onlyDown ? 0 : 1),
        apply: bind(o.apply),
        atCut: !!(o.onCut ?? o.atCut ?? o.cut ?? R0) || cutOnly({ ...o, kind }),
        steps: 0,
        lv: null,
        scale: bind(o.scale),
        rate: o.rate,
        stats: bind(o.stats),
        enabled: o.enabled ?? true,
        q: 0,
        done: false,
        get ms() {
          const A = here(),
            e = A.E.find((e) => e.c === c);
          if (e) return costAt(e.p, c.q) * e.k;
          const r = A.RS.find((e) => e.c === c);
          return r ? (resOne(A, r, c.q) - 1) * A.base : 0;
        },
        set(f = {}) {
          Object.assign(c, f);
          if ('steps' in f) setSteps(c, f.steps);
          const oc = f.onCut ?? f.atCut ?? f.cut;
          if (oc != null) c.onCut = c.atCut = !!oc || cutOnly({ ...o, ...f, kind });
          dirty();
          return c;
        },
        remove() {
          if (C.get(c.name) === c) C.delete(c.name);
          dirty();
        },
      };
      c.onCut = c.atCut;
      setSteps(c, o.steps);
      C.set(c.name, c);
      cache.clear();
      if (LEVER.test(c.name) && !isRes(c)) hasLev = true;
      if (live() && cur && S.seen) {
        M = here();
        apply(false, 0);
      } else {
        pendCut = true;
        refresh();
      }
      return c;
    },
    merged(kind) {
      merged.add(kind);
      dirty();
    },
    frame(f = {}) {
      const prev = t,
        wasFree = free,
        wasSh = cur;
      if (f.t != null) t = +f.t || 0;
      else if (f.shot != null && byName(f.shot) && byName(f.shot) !== shotAt(t)) t = byName(f.shot)[1];
      if (f.free != null) free = !!f.free;
      if (f.triangles != null) counters.triangles = f.triangles;
      if (f.pages != null) counters.pages = f.pages;
      const sh = shotAt(t),
        jump = f.t != null && cur && (t - prev < (live() ? -0.05 : -1e-6) || t - prev > 0.25),
        was = V;
      if (f.cam !== undefined) {
        camNow = f.cam;
        filmNow = f.film || null;
      }
      V = free ? viewFor(camNow, filmNow, t) : null;
      const vjump = (was?.v || null) !== (V?.v || null);
      //
      const cut = sh !== cur || pendCut || !!f.cut || !!f.seek || !!jump || vjump;
      cur = sh;
      pendCut = false;
      if (!live()) {
        apply(cut);
        return gq();
      }
      if (cut || f.jump) {
        if (S.shed === 1 && S.shedWas) S.lev = S.shedWas.lev;
        S.shed = S.shedT = S.shedBack = 0;
        S.shedWas = null;
      }
      if (free !== wasFree || vjump) {
        if (free) S.kf = V?.v && S.k < U.holdK && !S.res ? 1 : S.k;
        S.lostT = 0;
      }
      if (cut) {
        cutLev();
        if (sh !== wasSh || jump) {
          S.rescued = false;
          S.rescueT = 0;
          cutPre(here());
        }
      }
      let dt = f.dt != null && f.dt > 0 ? f.dt : f.frameMs > 0 ? f.frameMs / 1000 : t > prev ? t - prev : 0;
      if (f.frameMs > 0) dt = f.frameMs / 1000;
      dt = cl(dt, 0, 0.1);
      if (cut) {
        interrupt();
        S.dir = 0;
        S.fast = false;
        if (S.state !== 'warmup') S.state = 'hold';
        const A = here();
        if (A.RS.length) {
          const i = pickRes(A);
          if (i > S.res && S.kGate > S.k) setK(S.kGate);
          if (i !== S.res) {
            S.gn = 12;
            S.early = -99;
          }
          setRes(A, i);
        }
      }
      if (free !== wasFree || vjump) {
        interrupt(false);
        if (free) {
          S.grace = 0.6;
          S.early = -99;
        }
        S.dir = 0;
        delete S.floorK.free;
        S.calmT = S.probeWait = 0;
        S.eased = S.back = false;
        S.hotAt = -99;
      }
      if (f.gap) interrupt(f.gap === 2);
      if (f.jump && free && !cut) {
        if (!V?.v) S.kf = S.k;
        delete S.floorK.free;
        S.calmT = S.probeWait = 0;
        apply(true);
      }
      if (!cut) {
        S.clock += dt;
        S.grace -= dt;
        if (f.frameMs > 0 && S.grace <= 0) {
          S.dts.push(f.frameMs);
          if (S.dts.length > 60) S.dts.shift();
          S.fps = 1000 / mean(S.dts);
          if (f.missed || f.frameMs > (S.cad ? S.cad * 1.5 : 25)) S.missed++;
        }
        if (f.samples) for (const s of f.samples) sample(s.gpuMs, s.planned, s);
        else if (f.gpuMs != null) sample(f.gpuMs, f.planned ?? planned, f);
        M = here();
        if (S.clock >= S.next) {
          S.next = S.clock + 0.05;
          control();
        }
        if (pendCut === 'shed' || pendCut === 'back') {
          const back = pendCut === 'back';
          pendCut = false;
          const A = (M = here()),
            ctx = { t, shot: A.sh[0], cut: true, free, capture },
            x = back ? S.shedWas.g : S.shedX,
            f = A.giF(x);
          let el = 0;
          g = gv = x;
          S.onPlan = false;
          for (const e of A.E) {
            const c = e.c;
            if (fixRaw(c.name) == null)
              push(c, back ? (S.shedWas.q[c.name] ?? c.q) : Math.min(c.q, A.val(e, x, f)), ctx);
            el += costAt(e.p, c.q) * e.k;
          }
          planned = (refAt(A) + el) * (S.res ? resFactor(A, S.res) : 1);
          return gq();
        }
        if (pendCut) {
          pendCut = false;
          apply(true, dt);
          return gq();
        }
      }
      apply(cut, dt);
      return gq();
    },
    //
    perQ() {
      const o = {};
      for (const c of C.values()) if (!c.ghost) o[c.name] = r3(c.q);
      return o;
    },
    snapshot() {
      const o = {};
      for (const c of C.values()) o[c.name] = r3(c.q);
      o['*'] = r3(gq());
      return o;
    },
    //
    captureQ() {
      const A = here(),
        F = A.lev ? model(A.sh, A.vw, false) : A,
        x = gAt(F, F.track, t),
        o = {};
      for (const e of F.E) if (!e.c.ghost) o[e.c.name] = r3(valOf(F, e, x, F.track));
      for (const e of F.RS) o[e.c.name] = 0;
      return { q: r3(x), per: o, view: V?.v?.name ?? null };
    },
    viewAt(c, s = t) {
      const p = pin;
      pin = null;
      const v = match(c, s);
      pin = p;
      return v?.name ?? null;
    },
    get viewId() {
      return V?.v?.name ?? null;
    },
    qOf(name) {
      const c = C.get(name);
      return c ? c.q : valueAt(name, t);
    },
    at(s, name) {
      if (name != null) return valueAt(name, s);
      if (typeof fixed === 'number') return fixed;
      const A = there(s);
      return gAt(A, aheadTrack(A), s);
    },
    ahead(sec = 1) {
      const s = Math.min(t + sec, D - 1e-3),
        pc = {};
      for (const c of C.values()) pc[c.name] = valueAt(c.name, s);
      return { shot: shotAt(s)[0], q: b.at(s), perConsumer: pc };
    },
    left() {
      //
      const A = here(),
        top = Math.max(ceilMs, targetMs + 0.5) - A.R;
      if (!live()) return Math.max(U.gen, top - planned);
      if (paused()) return 0;
      return Math.max(S.state === 'floor' ? 0.2 : U.gen, top - kc() * planned);
    },
    spareMs() {
      return b.left();
    },
    get generating() {
      return !paused();
    },
    setReserve(v) {
      over = v ?? null;
      dirty();
    },
    setPlan(p) {
      plan = normPlan(p);
      V = null;
      seed();
      for (const m of plan?.merged || []) merged.add(m);
      cache.clear();
      pendCut = true;
      refresh();
    },
    fix(v, r) {
      fixed = v ?? null;
      resFix = v != null && r != null ? cl(+r, -1, 0) : 0;
      pendCut = true;
      refresh();
    },
    setFixed(v, r) {
      b.fix(v, r);
    },
    setResolutionGate(m) {
      if (gated) {
        gate = normGate(m);
        if (gate === 'inline') gate = 'auto';
        if (gate === 'never') {
          S.res = 0;
          S.resF = 1;
          pendCut = true;
          refresh();
        }
      }
    },
    setK(k) {
      k = +k;
      if (!(k > 0) || !isFinite(k) || capture) return;
      k = cl(k, 0.5, 3);
      S.k = S.ka = S.kGate = k;
      S.gate = k >= U.resK;
      S.gateT = 0;
      S.lev = k >= U.levK;
      pendCut = true;
    },
    get k() {
      return live() ? kc() : 1;
    },
    get resolutionStep() {
      return live() ? S.res : 0;
    },
    ranges() {
      const o = {};
      for (const sh of L) {
        if (plan?.shots && !plan.shots[sh[0]]) continue;
        if (host === 'in' && sh[1] < 4) continue;
        const r = rangeOf(model(sh));
        o[sh[0]] = { ...r, warnings: rangeWarn(r, sh[0]) };
      }
      return o;
    },
    reset() {
      resetLive();
      pendCut = true;
      refresh();
    },
    report(o, fn) {
      if (typeof o === 'string') {
        const c = C.get(o);
        if (c) c.stats = fn;
        else reports.set(o, fn);
      } else Object.assign(counters, o);
    },
    inject() {
      return false;
    },
    log() {
      return [];
    },
    stats() {
      const A = here(),
        pc = {};
      let triangles = counters.triangles || 0,
        pages = counters.pages || 0;
      //
      const pending = [];
      for (const e of A.E) {
        const c = e.c;
        if (c.ghost) {
          pending.push(c.name);
          continue;
        }
        let x = {};
        try {
          x = c.stats?.() || {};
        } catch (er) {
          x = { error: er.message };
        }
        triangles += x.triangles || 0;
        pages += x.pages || 0;
        pc[c.name] = { kind: c.kind, ms: r3(costAt(e.p, c.q) * e.k), ...x, q: r3(c.q), onCut: !!c.atCut };
      }
      for (const e of A.RS) {
        const c = e.c;
        let x = {};
        try {
          x = c.stats?.() || {};
        } catch (er) {
          x = { error: er.message };
        }
        pc[c.name] = { kind: c.kind, ms: r3(c.ms), ...x, q: r3(c.q) };
      }
      const extra = {};
      for (const [n, fn] of reports)
        try {
          extra[n] = fn();
        } catch (er) {
          extra[n] = { error: er.message };
        }
      const m = live() && S.est != null ? S.est : null;
      return {
        ...counters,
        q: r3(gq()),
        plannedQ: r3(gAt(A, A.track, t)),
        perConsumer: pc,
        perQ: b.perQ(),
        ...(pending.length ? { pending } : {}),
        targetMs: r3(A.tgt - A.R),
        limitMs,
        ceilMs: r3(A.ceil),
        measuredMs: m == null ? null : r3(m),
        p95Ms: m == null ? null : r3(S.p95),
        plannedMs: r3(planned),
        usedPct: +(((m ?? planned) / 16.7) * 100).toFixed(1),
        reserveMs: { ...A.RS0 },
        triangles,
        pages,
        state: b.state,
        host,
        shot: A.sh[0],
        t,
        free,
        view: V?.v?.name ?? null,
        ...(V ? { zoom: r3(V.zoom) } : {}),
        k: r3(live() ? kc() : 1),
        fps: S.fps == null ? null : +S.fps.toFixed(1),
        missed: S.missed,
        reversals: S.rev,
        stalls: S.stalls,
        ...(S.note ? { note: S.note } : {}),
        errors: errors.slice(),
        range: { ...rangeOf(A) },
        warnings: rangeWarn(rangeOf(A), A.sh[0]),
        ...(hasLev ? { levers: !!A.lev } : {}),
        resolution: {
          mode: gate,
          allowed: gateOpen(),
          step: live() ? S.res : 0,
          steps: nRes(A),
          k: S.kGate == null ? null : r3(S.kGate),
          factor: live() ? resFactor(A, S.res) : 1,
        },
        ...(reports.size ? { reports: extra } : {}),
      };
    },
    //
    get warming() {
      return warming;
    },
    _begin(c) {
      warming = true;
      capture = !!c || !!O.capture;
      cache.clear();
      pendCut = true;
      refresh();
    },
    _attach(c, mode) {
      warming = false;
      capture = !!c || !!O.capture;
      cache.clear();
      ext = mode || null;
      resetLive();
      pendCut = true;
      refresh();
    },
    _planned: () => planned,
    _k: () => S.k,
    _setK(v) {
      b.setK(v);
    },
    _seen: () => S.seen,
    _mode: (m) => {
      ext = m;
    },
    _live: live,
    _kc: kc,
    _pq: () => {
      const A = here();
      return gAt(A, A.track, t);
    },
    _consumers: () =>
      [...C.values()].map((c) => {
        const flat = (v) =>
          typeof v === 'function' ? [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map((q) => [q, v(q)]) : v;
        let cost = v0(c.cost, flat);
        if (isRes(c) && cost == null)
          cost = Object.fromEntries(
            L.map((sh) => {
              const A = model(sh),
                e = A.RS.find((e) => e.c === c);
              return [
                sh[0],
                [
                  ...stepsOf(c)
                    .reverse()
                    .map((q) => [q, (resOne(A, e, q) - 1) * A.base]),
                  [0, 0],
                ],
              ];
            }),
          );
        return {
          name: c.name,
          kind: c.kind,
          min: c.min,
          max: c.max,
          steps: c.lv || c.steps,
          onCut: c.atCut,
          weight: c.weight,
          cost,
          ...(isRes(c) ? { res: stepsOf(c) } : {}),
          ...(c.rate ? { rate: c.rate } : {}),
        };
      }),
    _merged: () => [...merged],
    //
    view(name) {
      pin = name != null && views().some((v) => v.name === name) ? name : null;
      V = free ? viewFor(camNow, filmNow, t) : null;
      pendCut = true;
      refresh();
      return V?.v?.name ?? null;
    },
    viewCam(name, s) {
      const v = views().find((v) => v.name === name);
      if (!v) return null;
      const k = keyAt(v, s ?? v.keys[0][0]);
      return { position: k.slice(1, 4), target: k.slice(4, 7), up: k.slice(7, 10), fovY: k[10] };
    },
    views: () => views().map((v) => v.name),
    _solve(name, k = 1, vn) {
      const v = vn && views().find((v) => v.name === vn);
      const A = v
          ? model(shotAt(v.keys[0][0]), { id: 'v:' + v.name, v, zoom: v.zoom || 1 }, k > 1)
          : model(byName(name), null, k > 1),
        T = k === 1 ? A.track : track(A, k, A.lo),
        per = {};
      for (const e of A.E) per[e.c.name] = r3(valOf(A, e, T.g, T));
      for (const e of A.RS) per[e.c.name] = 0;
      const ms = A.bins ? mean(A.bins.map((x, i) => x + tabAt(A, T.vary ? T.v[i] : T.g))) : A.base + tabAt(A, T.g);
      const pk = A.bins
        ? Math.max(...A.bins.map((x, i) => x + tabAt(A, T.vary ? T.v[i] : T.g))) + (A.P.noise ?? 0.4)
        : ms + (A.p95 - A.base);
      return {
        q: r3(T.g),
        per,
        ms: r3(ms),
        p95: r3(pk),
        reserve: r3(A.R),
        track: T.vary ? T.v.map(r3) : null,
        range: rangeOf(A),
        warnings: rangeWarn(rangeOf(A), vn || name),
      };
    },
    _S: S,
  };
  const reports = new Map();
  const v0 = (v, f) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, f(x)]))
      : f(v);
  const qf = (name) => (name == null ? gq() : b.qOf(name));
  qf.valueOf = qf.toJSON = gq;
  qf.toString = () => String(gq());
  qf[Symbol.toPrimitive] = gq;
  b.q = qf;
  seed();
  refresh();
  return b;
}
