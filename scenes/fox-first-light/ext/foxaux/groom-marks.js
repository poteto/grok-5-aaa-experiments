import { add, sub, mul, mad, dot, cross, len, dist, norm, mix, clamp, ss, gs, noise, fbm, curve, g3 } from './v3.js';
import { makeFrame, SKULL } from './frame.js';

const isV = (a) => a && a.length >= 3 && Number.isFinite(a[0]) && Number.isFinite(a[1]) && Number.isFinite(a[2]);

export function landmarks(ctx) {
  const A = ctx.A || {},
    spec = ctx.spec,
    m = ctx.m;
  const F = A.F || makeFrame(ctx.P?.frame || {});
  const S = (p) => {
    const q = F.toSkull([p[0], p[1], p[2]]);
    return [q[0], q[1], Math.abs(q[2])];
  };
  const D = (d) => {
    const q = F.dirSkull([d[0], d[1], d[2]]);
    return norm(q);
  };
  const mm = (x) => x / F.mm;
  const se = (spec.eyes || []).find((e) => e.center[2] > 0) || spec.eyes?.[0];
  const E = A.eye || {};
  const ec = isV(E.c) ? S(E.c) : se ? S(se.center) : SKULL.orbit.slice();
  const er = E.r > 0 ? mm(E.r) : se ? mm(se.radius) : 9;
  const flip = isV(E.c) && E.c[2] < 0 ? -1 : 1;
  const dirR = (d) => {
    const q = D(d);
    return [q[0], q[1], q[2] * flip];
  };
  let axis = isV(E.axis)
    ? dirR(E.axis)
    : se
      ? norm(D([se.open.axis[0], se.open.axis[1], Math.abs(se.open.axis[2])]))
      : norm([0.6, 0.3, 0.75]);
  let inner, outer;
  const ES0 = A.eyeShape && typeof A.eyeShape === 'object' ? A.eyeShape : {};
  const ei = isV(ES0.inner) ? ES0.inner : E.inner,
    eo = isV(ES0.outer) ? ES0.outer : E.outer;
  if (isV(ei) && isV(eo)) {
    inner = S(ei);
    outer = S(eo);
    if (inner[0] < outer[0]) [inner, outer] = [outer, inner];
  } else {
    let t = se?.tangent
      ? D([se.tangent[0], se.tangent[1], Math.sign(se.center[2] || 1) * se.tangent[2]])
      : norm([-0.8, 0.3, 0.5]);
    if (t[0] > 0) t = mul(t, -1);
    const hw = se ? er * Math.sin(Math.min(1.4, se.open.halfW)) : er * 0.9,
      fw = se ? er * Math.cos(Math.min(1.4, se.open.halfW)) : er * 0.5;
    const c0 = mad(ec, axis, fw);
    inner = mad(c0, t, -hw);
    outer = mad(c0, t, hw);
  }
  const emid = mul(add(inner, outer), 0.5),
    elen = Math.max(8, dist(inner, outer));
  let eh = elen * 0.47;
  const ES = A.eyeShape;
  const esh = ES && typeof ES === 'object' ? (ES.height ?? ES.openH ?? ES.h) : 0;
  if (esh > 0 && esh < 0.03) eh = mm(esh);
  else if (se?.open) eh = er * (Math.sin(se.open.up) + Math.sin(se.open.down));
  eh = clamp(eh, 5, 14);
  const N = A.nose || {};
  const nc = isV(N.c) ? S(N.c) : spec.nose ? S(spec.nose.center) : [158, 11, 0];
  const nw = N.width > 0 ? mm(N.width) : spec.nose?.size ? mm(spec.nose.size) : 24;
  const nh = N.height > 0 ? mm(N.height) : nw * 0.7;
  const ntip = isV(N.tip) ? S(N.tip) : [nc[0] + 8, nc[1], 0];
  let lip = Array.isArray(A.lip) && A.lip.length >= 2 && isV(A.lip[0]) ? A.lip.map(S) : null;
  const LS = A.lipShape;
  if (LS && typeof LS === 'object') {
    const l = LS.line || LS.pts || LS.points || LS.curve;
    if (Array.isArray(l) && l.length >= 2 && isV(l[0])) lip = l.map(S);
  }
  if (!lip) {
    const vs = ctx.verts ? ctx.verts(4, 1) : [];
    if (vs.length > 10) {
      const P = vs.map((i) => S(g3(m.pos, i))).sort((a, b) => b[0] - a[0]);
      lip = [];
      const u1 = P[0][0],
        u0 = P[P.length - 1][0];
      for (let k = 0; k <= 8; k++) {
        const c = mix(u1, u0, k / 8);
        let a = [0, 0, 0],
          n = 0;
        for (const p of P)
          if (Math.abs(p[0] - c) < (u1 - u0) / 12) {
            a = add(a, p);
            n++;
          }
        if (n) lip.push(mul(a, 1 / n));
      }
      if (lip.length) lip.unshift([lip[0][0] + 4, lip[0][1], 0]);
    }
    if (!lip || lip.length < 2)
      lip = [
        [160, -2, 0],
        [150, -3, 10],
        [125, -4, 15],
        [100, -5, 20],
      ];
  }
  lip = lip
    .slice()
    .sort((a, b) => a[0] - b[0])
    .filter((p, i, a) => !i || p[0] - a[i - 1][0] > 0.3);
  const lipV = curve(lip.map((p) => [p[0], p[1]])),
    lipW = curve(lip.map((p) => [p[0], p[2]]));
  const corner = lip[0],
    front = lip[lip.length - 1];
  const R = A.ear || {};
  let ear;
  if (isV(R.base)) ear = S(R.base);
  else {
    const vs = ctx.verts ? ctx.verts(5, 1) : [];
    if (vs.length) {
      const P = vs
        .map((i) => S(g3(m.pos, i)))
        .sort((a, b) => a[1] - b[1])
        .slice(0, Math.max(5, (vs.length / 8) | 0));
      ear = mul(P.reduce(add, [0, 0, 0]), 1 / P.length);
    } else ear = [22, 40, 28];
  }
  const earW = R.width > 0 ? mm(R.width) : 45;
  const RS = A.earShape && typeof A.earShape === 'object' ? A.earShape : {};
  const notch = isV(RS.notch) ? S(RS.notch) : isV(R.notch) ? S(R.notch) : [ear[0] + 6, ear[1] - 10, ear[2] + 15];
  const sheet = typeof A.sheet === 'function' ? A.sheet : null;
  const L = {};
  for (const k in SKULL) if (Array.isArray(SKULL[k])) L[k] = isV(A.L?.[k]) ? S(A.L[k]) : SKULL[k].slice();
  return {
    F,
    ec,
    er,
    axis,
    inner,
    outer,
    emid,
    elen,
    eh,
    nc,
    ntip,
    nw,
    nh,
    lip,
    lipV,
    lipW,
    corner,
    front,
    ear,
    earW,
    notch,
    sheet,
    L,
  };
}

function polyDist(P) {
  const n = P.length - 1,
    seg = [];
  for (let i = 0; i < n; i++) {
    const a = P[i],
      b = P[i + 1],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      l2 = dx * dx + dy * dy || 1e-9,
      l = Math.sqrt(l2);
    seg.push([a[0], a[1], dx, dy, l2, -dy / l, dx / l]);
  }
  const vn = P.map((p, i) => {
    const a = seg[Math.max(0, i - 1)],
      b = seg[Math.min(n - 1, i)];
    const x = a[5] + b[5],
      y = a[6] + b[6],
      l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  });
  return (x, y) => {
    let best = 1e18,
      bi = 0,
      bt = 0;
    for (let i = 0; i < n; i++) {
      const s = seg[i];
      let t = ((x - s[0]) * s[2] + (y - s[1]) * s[3]) / s[4];
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = s[0] + s[2] * t - x,
        qy = s[1] + s[3] * t - y,
        d = qx * qx + qy * qy;
      if (d < best) {
        best = d;
        bi = i;
        bt = t;
      }
    }
    const s = seg[bi];
    let nx = s[5],
      ny = s[6];
    if (bt <= 0) [nx, ny] = vn[bi];
    else if (bt >= 1) [nx, ny] = vn[bi + 1];
    const side = (x - (s[0] + s[2] * bt)) * nx + (y - (s[1] + s[3] * bt)) * ny;
    return (side >= 0 ? 1 : -1) * Math.sqrt(best);
  };
}
function spline(K, per = 6) {
  const o = [];
  for (let i = 0; i < K.length - 1; i++) {
    const a = K[Math.max(0, i - 1)],
      b = K[i],
      c = K[i + 1],
      d = K[Math.min(K.length - 1, i + 2)];
    for (let j = 0; j < per; j++) {
      const t = j / per,
        t2 = t * t,
        t3 = t2 * t;
      o.push(
        [0, 1].map(
          (q) =>
            0.5 *
            (2 * b[q] +
              (c[q] - a[q]) * t +
              (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 +
              (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t3),
        ),
      );
    }
  }
  o.push(K[K.length - 1].slice());
  return o;
}

function segAt(x, y, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    l2 = dx * dx + dy * dy || 1e-9;
  const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / l2);
  return [Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t), t];
}
const smin = (a, b, k) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k);
  return mix(b, a, h) - k * h * (1 - h);
};

export const MARK_DEF = {
  whiteH: 1,
  whiteReach: 5,
  lipWhite: 1,
  throatW: 1,
  border: 1,
  wander: 1,
  asym: 1,
  buff: 1.3,
  dusk: 1,
  pad: 0.8,
  tear: 0.7,
  tail: 1,
  rust: 1,
  grizzle: 1.4,
};

const TRACE = {
  white: [
    [0.933, 0.085],
    [0.851, 0.095],
    [0.772, 0.125],
    [0.709, 0.171],
    [0.647, 0.219],
    [0.583, 0.261],
    [0.517, 0.29],
    [0.445, 0.292],
    [0.368, 0.265],
    [0.29, 0.238],
    [0.219, 0.239],
    [0.151, 0.262],
    [0.088, 0.307],
    [0.031, 0.383],
    [-0.023, 0.476],
    [-0.079, 0.56],
    [-0.136, 0.639],
    [-0.195, 0.705],
    [-0.246, 0.808],
  ],
  throat: [
    [-0.358, 0.95],
    [-0.484, 1.095],
    [-0.601, 1.238],
  ],
  lipLine: [
    [0.263, 0.46],
    [0.335, 0.449],
    [0.407, 0.438],
    [0.479, 0.424],
    [0.55, 0.406],
    [0.62, 0.384],
    [0.688, 0.359],
    [0.757, 0.331],
    [0.826, 0.299],
    [0.891, 0.253],
    [0.953, 0.189],
  ],
  tear: [
    [0.088, -0.015],
    [0.244, 0.064],
    [0.362, 0.173],
  ],
  tearR: 0.065,
  pad: [
    [0.45, 0.238],
    [0.538, 0.212],
    [0.626, 0.185],
  ],
  padR: 0.09,
  tail: [
    [-0.087, 0.013],
    [-0.19, 0.113],
  ],
  notch: -0.694,
};

export function makeMarks(K, P0 = {}, bib = null, front = null) {
  const P = { ...MARK_DEF, ...P0 };
  const E = K.emid,
    I = K.inner,
    O = K.outer,
    N = K.ntip;
  let ax = [N[0] - E[0], N[1] - E[1]];
  const M = Math.max(40, Math.hypot(ax[0], ax[1]));
  ax = [ax[0] / M, ax[1] / M];
  const dn = [ax[1], -ax[0]];
  const toF = (u, v) => [((u - E[0]) * ax[0] + (v - E[1]) * ax[1]) / M, ((u - E[0]) * dn[0] + (v - E[1]) * dn[1]) / M];
  let fromF = (x, y) => [E[0] + (ax[0] * x + dn[0] * y) * M, E[1] + (ax[1] * x + dn[1] * y) * M];
  if (K.sheet) {
    const a = K.sheet(0, 0),
      b = K.sheet(-1, 0),
      c = K.sheet(0, 1),
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > 40 && Math.hypot(a[0] - E[0], a[1] - E[1]) < 8)
      fromF = (x, y) => [a[0] + (b[0] - a[0]) * x + (c[0] - a[0]) * y, a[1] + (b[1] - a[1]) * x + (c[1] - a[1]) * y];
  }
  const lipF = (x) => {
    const q = fromF(x, 0.4);
    const u = clamp(q[0], K.corner[0], K.front[0]);
    return toF(u, K.lipV(u))[1];
  };
  const subjLip = curve(TRACE.lipLine);
  const k0 = clamp(mix(1, lipF(0.27) / subjLip(0.27), 0.7), 0.75, 1.2),
    k1 = clamp(mix(1, lipF(0.7) / subjLip(0.7), 0.7), 0.8, 1.2);
  const depthK = (x) => mix(k0, k1, clamp((x - 0.25) / 0.55));
  const earF = toF(K.notch[0], K.notch[1])[0];
  const backK = clamp(mix(1, earF / TRACE.notch, 0.4), 0.9, 1.15);
  const map = ([x, y]) => fromF(x < 0 ? x * backK : x, y * depthK(x));
  const keys = TRACE.white.map(([x, y]) => {
    let yy = y * depthK(x),
      xx = x < 0 ? x * backK : x;
    const onLip = ss(0.35, 0.55, x);
    if (onLip > 0) {
      const l = subjLip(x) * depthK(x);
      yy = mix(yy, l - (l - yy) * P.lipWhite, onLip);
    }
    yy -= ((1 - ss(0.3, 0.55, x)) * P.whiteH) / M;
    xx -= (ss(0.1, -0.25, x) * P.whiteReach) / M;
    const q = fromF(xx, yy);
    if (x > 0.3) q[1] = Math.max(q[1], K.lipV(q[0]) + mix(7, 4.5, ss(0.3, 0.5, x)) * P.lipWhite);
    return q;
  });
  const first = keys[0],
    last = keys[keys.length - 1];
  const crestV = Math.max(...keys.slice(6, 13).map((k) => k[1])),
    reach = last[0];
  keys.unshift([N[0] + 30, first[1] + 2]);
  const th = [
    last,
    ...TRACE.throat.map(([x, y]) => {
      const q = map([x, y]);
      return [q[0] - P.whiteReach, q[1] + P.whiteH];
    }),
  ];
  const thU = (v) => {
    let i = 1;
    while (i < th.length - 1 && v < th[i][1]) i++;
    const a = th[i - 1],
      b = th[i];
    return a[0] + ((b[0] - a[0]) * (v - a[1])) / (b[1] - a[1] || -1);
  };
  const jv = bib && bib.to < last[1] - 8 ? bib.to : last[1] - 45;
  const bibU = bib ? bib.at : (v) => thU(v) - 20;
  const nT = Math.max(3, Math.round((last[1] - jv) / 8));
  for (let i = 1; i <= nT + 4; i++) {
    const v = mix(last[1], jv, i / nT),
      t = clamp(i / nT);
    keys.push([mix(thU(v), Math.min(bibU(v), thU(v) + 10), t * t * (3 - 2 * t)), v]);
  }
  const ju = keys[keys.length - 5][0];
  {
    const a = keys[keys.length - 2],
      b = keys[keys.length - 1];
    keys.push([b[0] + Math.min(-20, (b[0] - a[0]) * 8), b[1] - 160]);
  }
  const edge = spline(keys, 3),
    dPoly = polyDist(edge);
  const TU = -140,
    TV = -220,
    TNU = 125,
    TNV = 115,
    TS = 3,
    tabD = new Float32Array(TNU * TNV).fill(NaN);
  const cellD = (i, j) => {
    const k = i * TNV + j;
    let d = tabD[k];
    if (d !== d) d = tabD[k] = dPoly(TU + i * TS, TV + j * TS);
    return d;
  };
  const dEdge = (u, v) => {
    const x = clamp((u - TU) / TS, 0, TNU - 1.001),
      y = clamp((v - TV) / TS, 0, TNV - 1.001),
      i = x | 0,
      j = y | 0,
      a = x - i,
      b = y - j;
    return (
      (cellD(i, j) * (1 - a) + cellD(i + 1, j) * a) * (1 - b) +
      (cellD(i, j + 1) * (1 - a) + cellD(i + 1, j + 1) * a) * b
    );
  };
  const lift = (q) => [q[0], Math.max(q[1], K.lipV(q[0]) + 9)];
  const [padA, padC, padB] = TRACE.pad.map(map).map(lift),
    padR = TRACE.padR * M,
    tearR = TRACE.tearR * M;
  const tearP = TRACE.tear.map(map);
  tearP[0] = [I[0] + 1.5, I[1] - 1];
  const [tearA, tearM, tearB] = tearP;
  const washB = lift(map([0.76, 0.15]));
  const t0 = map(TRACE.tail[0]),
    t1 = map(TRACE.tail[1]);
  const tailA = [O[0], O[1]],
    tailB = [O[0] + t1[0] - t0[0], O[1] + t1[1] - t0[1]];
  const back = Math.max(30, E[0] - K.ear[0]);
  const LT0 = 40,
    LTN = 200,
    lipWT = new Float32Array(LTN),
    lipVT = new Float32Array(LTN);
  for (let i = 0; i < LTN; i++) {
    lipWT[i] = Math.max(8, K.lipW(LT0 + i));
    lipVT[i] = K.lipV(LT0 + i);
  }
  const li = (u) => {
    const i = (u - LT0 + 0.5) | 0;
    return i < 0 ? 0 : i >= LTN ? LTN - 1 : i;
  };
  const halfW = (u) => lipWT[li(u)];
  function white(u, v, w) {
    const aw = Math.abs(w),
      side = w < 0 ? -1 : 1;
    const as = P.asym * side;
    let d = dEdge(u + as * 1.2, v - as * 0.8);
    const t = (u - E[0]) / M;
    if (t > 0.2) {
      const hw = Math.min(halfW(u), 18),
        above = v - lipVT[li(u)];
      const keep = (aw - hw * mix(0.4, 0.6, ss(0.3, 0.7, t))) * 1.6 + Math.max(0, 3 - above) * 2.5;
      d = mix(d, smin(d, keep, 3), ss(0.2, 0.35, t));
    }
    if (v < crestV - 20)
      d = smin(
        d + (P.throatW - 1) * 40 * ss(crestV - 20, crestV - 50, v),
        mix(120, 80 * P.throatW, ss(crestV - 25, crestV - 75, v)) - aw,
        8,
      );
    if (front && v < last[1] + 30) {
      const t = Math.min(u - (front(v) - 30), (40 * P.throatW - aw) * 1.2) - 60 * ss(last[1] + 5, last[1] + 30, v);
      d = -smin(-d, -t, 8);
    }
    if (P.wander && d > -40 && d < 40)
      d += P.wander * (2.0 * noise(u / 16 + 3.1, v / 16, w / 16 + 7) + 0.9 * noise(u / 6, v / 6 + 9, w / 6));
    return d;
  }
  const soft = (u, v) => P.border * mix(3.2, 7, ss(E[0] + 25, reach, u)) * mix(1, 1.7, ss(crestV - 30, jv, v));
  function at(u, v, w, out = {}) {
    const aw = Math.abs(w),
      side = w < 0 ? -1 : 1,
      as = P.asym * side;
    const d = white(u, v, w),
      sw = soft(u, v);
    out.d = d;
    out.white = ss(-sw, sw, d);
    const onCheek = ss(E[0] + 25, E[0] - 5, u);
    let b = (1 - ss(2, 14 + 10 * onCheek, -d)) * mix(0.3, 1, onCheek);
    b = Math.max(b, 0.5 * gs(u, E[0] - back * 0.55, 26) * gs(v, E[1] - 22, 20) * ss(20, 35, aw));
    out.buff = clamp(b * P.buff);
    const ex = (u - E[0]) / (K.elen * 0.95),
      ey = (v - (E[1] - 3)) / (K.elen * 0.75);
    out.rust = clamp(Math.exp(-(ex * ex + ey * ey)) * 1.15 * ss(8, 14, aw) * P.rust);
    out.dusk = 0;
    out.pad = 0;
    if (u > tailB[0] - 6 && u < padB[0] + 40 && v < O[1] + 12 && v > padA[1] - 30) {
      const nz = noise(u / 9, v / 3.5, w / 5 + 2),
        uu = u + as * 0.8 + 1.5 * nz,
        vv = v + as * 0.5 + 1.2 * nz;
      const side0 = ss(Math.min(halfW(u), 16) * 0.35, Math.min(halfW(u), 16) * 0.7, aw);
      const [pd, pt] = segAt(uu, vv, padA, padB);
      const pr = padR * (0.85 + 0.25 * Math.sin(Math.PI * pt));
      const pad = (1 - ss(pr * 0.45, pr * 1.3, pd)) * mix(1, 0.85, pt) * side0;
      const [wd, wt] = segAt(uu, vv, tearM, washB);
      const wash = (1 - ss(2, 12, wd)) * mix(0.4, 0.3, wt) * side0 * (1 - ss(0, 6, d));
      const [t1d, t1t] = segAt(uu, vv, tearA, tearM),
        [t2d, t2t] = segAt(uu, vv, tearM, tearB);
      const td = Math.min(t1d, t2d),
        tt = t1d < t2d ? t1t * 0.5 : 0.5 + t2t * 0.5;
      const tr = tearR * (0.65 + 0.45 * Math.sin(Math.PI * Math.min(1, tt * 0.9 + 0.05)));
      const tear = (1 - ss(tr * 0.45, tr * 1.35, td)) * mix(1, 0.8, tt) * ss(I[2] - 9, I[2] - 4, aw);
      const [od, ot] = segAt(u, v, tailA, tailB);
      const tail = (1 - ss(0.8, mix(3.4, 2.2, ot), od)) * (1 - 0.8 * ot) * ss(O[2] - 10, O[2] - 4, aw);
      out.dusk = clamp(
        Math.max(pad * 0.95 * P.pad, wash * P.pad, tear * P.tear, tail * 0.65 * P.tail) * P.dusk * (1.0 + 0.25 * nz),
      );
      out.pad = pad;
    }
    out.griz = 0;
    if (v > E[1]) {
      const gx = (u - (E[0] - 4)) / 20,
        gy = (v - (E[1] + K.eh * 0.5 + 10)) / 8;
      let g = Math.exp(-(gx * gx + gy * gy)) * ss(6, 14, aw);
      g = Math.max(g, 0.6 * gs(u, I[0] - 2, 7) * gs(v, E[1] + K.eh * 0.5 + 8, 6) * ss(8, 13, aw));
      g = Math.max(g, 0.35 * gs(u, E[0] - 15, 25) * ss(E[1] + 8, E[1] + 18, v));
      out.griz = clamp(g * P.grizzle);
    }
    out.bib = ss(jv + 8, jv - 12, v);
    return out;
  }
  return {
    K,
    P,
    at,
    white,
    soft,
    edge,
    keys,
    crestV,
    reach,
    M,
    k0,
    k1,
    end: last,
    join: [ju, jv],
    pad: padC,
    tear: tearP,
  };
}
