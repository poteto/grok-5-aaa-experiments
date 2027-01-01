import { cl, ss, mix, len, nrm, dot, cross, sub, add, mul, mad, dist, xp, xd, rng } from './math.js';
import { groupOf, STATIONS, STROKES, T_IN } from './layout.js';

export const PACK = {
  size: 1.1,
  count: 1.0,
  thick: 1.1,
  seat: 0.8,
  head: 0.8,
  chest: 0,
  leg: 0.6,
  crumb: 0.6,
  seed: 3,
  keep: 1.0,
  wade: 1.0,
  agg: 0,
};

const M = [];
const one = (b, c, n, l, w, h, k, o = {}) => M.push({ b, c, n, l, w, h, k, ...o });

one('head', [0.391, 0.372, -0.002], [0.5, 0.86, -0.08], 0.018, 0.016, 0.006, 1, {
  rel: 2,
  keep: 0.6,
  st: 0,
  ball: 0.2,
  dust: 0,
  crust: 1,
});
one('head', [0.381, 0.362, -0.019], [0.3, 0.55, -0.78], 0.012, 0.009, 0.005, 1, {
  rel: 1,
  keep: 0.55,
  st: 0,
  ball: 0.2,
  dust: 0,
  crust: 1,
});
one('head', [0.394, 0.358, 0.017], [0.35, 0.5, 0.8], 0.012, 0.009, 0.005, 1, {
  rel: 2,
  keep: 0.55,
  st: 0,
  ball: 0.2,
  dust: 0,
  crust: 1,
});

one('head', [0.326, 0.419, -0.006], [0.3, 0.95, -0.12], 0.024, 0.028, 0.01, 1, {
  rel: 1,
  keep: 0.55,
  st: 0,
  ball: 0.2,
  dust: 0,
  crust: 1,
});
one('head', [0.356, 0.403, 0.004], [0.6, 0.8, 0.1], 0.012, 0.013, 0.006, 1, {
  rel: 2,
  keep: 0.5,
  st: 0,
  ball: 0.2,
  dust: 0,
  crust: 1,
});

one('chest', [0.2, 0.25, 0.036], [0.8, -0.1, 0.6], 0.018, 0.014, 0.008, 1, {
  rel: 2,
  keep: 0.45,
  st: 2,
  ball: 0.2,
  dust: 0,
  crust: 1,
  body: 1,
});
one('chest', [0.19, 0.232, -0.036], [0.8, -0.2, -0.6], 0.017, 0.013, 0.008, 1, {
  rel: 3,
  keep: 0.45,
  st: 2,
  ball: 0.2,
  dust: 0,
  crust: 1,
  body: 1,
});
export const MASSES = M;

function skin(L, tufts, rest, names) {
  const S = [];
  if (
    rest?.data &&
    rest.vertexCount &&
    rest.skinIndex &&
    rest.skinWeight &&
    rest.data.length >= rest.vertexCount * 20
  ) {
    const D = rest.data,
      I = rest.skinIndex,
      W = rest.skinWeight,
      st = Math.round(D.length / rest.vertexCount);
    const step = Math.max(1, Math.floor(rest.vertexCount / 20000));
    for (let v = 0; v < rest.vertexCount; v += step) {
      let b0 = I[v * 4],
        w0 = W[v * 4],
        b1 = b0,
        w1 = 0;
      for (let j = 1; j < 4; j++) {
        const w = W[v * 4 + j],
          b = I[v * 4 + j];
        if (w > w0) {
          b1 = b0;
          w1 = w0;
          b0 = b;
          w0 = w;
        } else if (w > w1) {
          b1 = b;
          w1 = w;
        }
      }
      const nm = names[b0] || '';
      if (/^eye/.test(nm)) continue;
      const o = v * st;
      S.push({
        p: [D[o], D[o + 1], D[o + 2]],
        n: nrm([D[o + 4], D[o + 5], D[o + 6]]),
        b: b0,
        b1,
        w1: w1 / Math.max(w0 + w1, 1e-6),
        g: groupOf(nm),
      });
    }
  }
  const mesh = S.length > 500;
  if (!mesh) {
    S.length = 0;
    tufts.forEach((q, j) => {
      const b = L.I[q.bone];
      if (b != null) S.push({ p: [...q.root], n: nrm(q.normal), b, b1: b, w1: 0, g: L.G[j] });
    });
  }
  const by = [];
  for (const s of S) (by[s.g] ||= []).push(s);
  const tb = [];
  tufts.forEach((q, j) => (tb[L.G[j]] ||= []).push(q));
  return { by, tb, mesh };
}

function seat(K, g, c, n, sc) {
  const S = K.by[g];
  if (!S?.length) return null;
  let best = null,
    bd = 1e9;
  for (const s of S) {
    const d = dot(s.n, n);
    if (d < -0.1) continue;
    const e = dist(s.p, c) + 0.015 * sc * (1 - d);
    if (e < bd) {
      bd = e;
      best = s;
    }
  }
  if (!best || dist(best.p, c) > 0.08 * sc) return null;
  const R = (K.mesh ? 0.012 : 0.02) * sc;
  let nn = [0, 0, 0],
    h = 0,
    w = 0;
  const base = K.mesh ? best.p : c;
  for (const s of S) {
    const d = dist(s.p, best.p);
    if (d > R || dot(s.n, best.n) < 0.3) continue;
    const k = 1 - (d / R) * 0.9;
    nn = mad(nn, s.n, k);
    h += dot(sub(s.p, base), best.n) * k;
    w += k;
  }
  nn = nrm(nn);
  let p = mad(base, best.n, h / w);
  if (K.mesh) {
    const o = sub(c, p);
    const t = mad(o, nn, -dot(o, nn));
    if (len(t) < 0.008 * sc) p = add(p, t);
  } else {
    const o = sub(c, best.p);
    const t = mad(o, nn, -dot(o, nn));
    const l = len(t);
    if (l > 0.02 * sc) p = mad(best.p, t, (0.02 * sc) / l);
  }
  let loft = 0,
    fl = [0, 0, 0],
    tw = 0,
    near = null,
    nd = 1e9;
  for (const q of K.tb[g] || []) {
    const d = dist(q.root, p);
    if (d < nd) {
      nd = d;
      near = q;
    }
    if (d > 0.035 * sc || dot(q.normal, nn) < 0.2) continue;
    const k = 1 / (d + 0.008 * sc);
    loft += (q.loft || 0.008) * k;
    fl = mad(fl, sub(q.tip, q.root), k);
    tw += k;
  }
  if (tw > 0) loft /= tw;
  else if (near) {
    loft = near.loft || 0.008;
    fl = sub(near.tip, near.root);
  } else {
    loft = 0.008 * sc;
    fl = [-1, -0.3, 0];
  }
  fl = mad(fl, nn, -dot(fl, nn));
  if (len(fl) < 1e-5) {
    fl = mad([-1, -0.5, 0.01], nn, -dot([-1, -0.5, 0.01], nn));
  }
  return { p, n: nn, f: nrm(fl), loft: cl(loft, 0.003 * sc, 0.02 * sc), b: best.b, b1: best.b1, w1: best.w1 };
}

const frame = (n, f) => {
  let x = mad(f, n, -dot(f, n));
  if (len(x) < 1e-4) x = cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  x = nrm(x);
  return [x, n, cross(x, n)];
};

export function buildPack(L, tufts, rest, names, opt = {}) {
  const K = { ...PACK, ...opt },
    R = rng(K.seed * 131 + 7),
    sc = L.scale;
  const SK = skin(L, tufts, rest, names),
    out = [];
  const eye = L.eye,
    clear = (p, r) =>
      dist([p[0], p[1], Math.abs(p[2])], [eye[0], eye[1], Math.abs(eye[2])]) > 0.016 * sc + r * 0.9 &&
      dist(p, L.nose) > 0.018 * sc + r * 0.5;
  (K.masses || M).forEach((m, mi) => {
    const g = groupOf(m.b),
      F = L.fit.of(m.b);
    if ((g > 6 && !m.body) || g === 1 || g === 2) return;
    const part = m.body ? K.chest : g <= 2 ? K.head : K.leg,
      s = F.s * K.size * part;
    if (s <= 0) return;
    const c0 = seat(SK, g, F.p(m.c), nrm(F.d(m.n)), sc);
    if (!c0) return;
    const [X, Y, Z] = frame(c0.n, c0.f);
    const ball = m.ball ?? 0.5,
      st = STATIONS[m.st ?? 2];
    const rel0 = STROKES[cl(m.rel ?? 1, 0, STROKES.length - 1)].t + st.lag;
    const n = Math.max(1, Math.round(m.k * K.count)),
      nc = Math.round(K.crumb * (m.dust ?? 3));
    const Lh = m.l * s,
      Wh = m.w * s,
      H = m.h * s * K.thick;
    const a0 = R() * 6.28,
      tw0 = R.range(0, 4);
    for (let i = 0; i < n + nc; i++) {
      const crumb = i >= n;
      const agg = g === 0 && K.agg > 0,
        cr = m.crust && !crumb;
      const a = crumb ? R() * 6.28 : a0 + i * 2.4 + R() * 0.9,
        rr =
          i === 0
            ? 0
            : crumb
              ? 1.0 + 1.4 * R() ** 1.5
              : agg
                ? 0.45 + 0.75 * Math.sqrt(i / n) * R.range(0.85, 1.15)
                : n > 3
                  ? 0.55 + 0.4 * Math.sqrt(i / n)
                  : R.range(0.65, 0.9);
      const u = Math.cos(a) * rr + (agg && i > 0 ? 0.25 * rr : 0),
        v = Math.sin(a) * rr;
      const size = crumb
        ? ((m.crust ? 0.0015 + 0.002 * R() ** 2 : 0.0018 + 0.0028 * R() ** 2) * sc) /
          Math.max(Math.sqrt(Lh * Wh) * 1.1, 1e-4)
        : i === 0
          ? agg
            ? 0.72
            : n > 3
              ? 0.88
              : 1.0
          : agg
            ? mix(0.55, 0.3, i / n) * R.range(0.8, 1.2)
            : R.range(0.5, 0.66);
      const asp = cl(Math.sqrt(Lh / Wh), 0.85, 1.3),
        base = Math.sqrt(Lh * Wh) * 1.1;
      const rx = cr ? Lh : base * size * asp * R.range(0.95, 1.1),
        rz = cr ? Wh : ((base * size) / asp) * R.range(0.9, 1.05);
      const ry = cr
        ? H
        : crumb
          ? rz * 0.8
          : Math.max(H * size * R.range(0.9, 1.1) * (agg && i > 0 ? 0.85 : 1), rz * mix(0.55, 0.85, ball));
      const q = i === 0 ? c0 : seat(SK, g, mad(mad(c0.p, X, u * Lh), Z, v * Wh), c0.n, sc);
      if (!q) continue;
      if (g === 0 && i > 0 && !clear(q.p, Math.max(rx, rz) * 0.8)) continue;
      const tw = R.range(-0.4, 0.4) * (cr ? 0.5 : 1);
      let [x, y, z] = frame(nrm(add(q.n, mul(c0.n, 0.5))), q.f);
      x = add(mul(x, Math.cos(tw)), mul(z, Math.sin(tw)));
      z = cross(x, y);
      const lift = cr
        ? q.loft * K.seat * (m.body ? 1.0 : 0.5) + ry * 0.4
        : crumb
          ? q.loft * 0.9
          : q.loft * K.seat * mix(0.7, 1.0, ball) + ry * (mix(0.15, 0.4, ball) - (m.sink || 0));
      const kp = (m.keep || 0) * K.keep,
        wd = (m.wade || 0) * K.wade;
      const keep =
        i === 0
          ? kp
          : crumb
            ? R() < 0.6
              ? Math.min(1, kp * 1.5)
              : 0
            : i <= Math.ceil(n / 2.5) && kp > 0.55
              ? kp * 0.9
              : 0;
      out.push({
        m: mi,
        g,
        st: m.st ?? 2,
        b: q.b,
        b1: q.b1,
        w1: q.w1,
        c: mad(q.p, y, lift),
        x,
        y,
        r: [rx, ry, rz],
        loft: q.loft,
        ball: cr ? (m.body ? 0.05 : 0.1) : agg && i > 0 ? Math.min(1, ball + 0.3) : ball,
        seed: R(),
        crumb,
        keep,
        wade: crumb ? (wd > 0 ? 0.9 : 0) : wd,
        tw0,
        rel: rel0 + R.range(-0.01, 0.03) + (crumb ? 0.03 : 0),
        tin: T_IN + R() * 0.3,
      });
    }
  });
  return out;
}

export function lumpAt(q, t, coat, wade, keep) {
  const w = q.wade > 0 ? q.wade * Math.min(1.3, wade) * ss(q.tw0, q.tw0 + 1.5, t) : 0;
  const d = coat > 0 ? Math.min(1.5, Math.sqrt(coat)) * ss(q.tin, q.tin + 0.3, t) : 0;
  const full = Math.max(w, d);
  if (t < q.rel) return full;
  const left = Math.min(1, q.keep * keep) * (1 - 0.25 * ss(q.rel + 1, q.rel + 6, t));
  return full * left;
}

export function lumpWorld(q, m) {
  let c = xp(m, q.b, q.c),
    x = xd(m, q.b, q.x),
    y = xd(m, q.b, q.y);
  if (q.w1 > 0.05) {
    c = mad(c, sub(xp(m, q.b1, q.c), c), q.w1);
    x = mad(x, sub(xd(m, q.b1, q.x), x), q.w1);
    y = mad(y, sub(xd(m, q.b1, q.y), y), q.w1);
  }
  return { c, x, y };
}
