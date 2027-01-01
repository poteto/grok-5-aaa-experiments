//
import { M, K, add, sub, mul, mad, dot, cross, len, nrm, mix, clamp, lerp, sstep, rng, n2, UP } from './geo.js';
import { face, lay, stone } from './wall.js';

/*                                                                         */
export function rigid(C, s, l = 0) {
  const o = C.T.P(s, l, 0),
    H = C.T.H(s),
    R = C.T.R(s);
  return {
    s,
    l,
    o,
    H,
    R,
    P: (u, w, Y) => [o[0] + H[0] * u + R[0] * w, Y, o[2] + H[2] * u + R[2] * w],
    D: (u, w, y = 0) => [H[0] * u + R[0] * w, y, H[2] * u + R[2] * w],
    g: (u, w) => C.gh(o[0] + H[0] * u + R[0] * w, o[2] + H[2] * u + R[2] * w),
  };
}

/*                                                  */
export const chamfer = (a, b, c, cu = 0, cw = 0) =>
  [
    [a, -b + c],
    [a, b - c],
    [a - c, b],
    [-a + c, b],
    [-a, b - c],
    [-a, -b + c],
    [-a + c, -b],
    [a - c, -b],
  ].map(([u, w]) => [u + cu, w + cw]);
export const rect = (u0, u1, w0, w1) => [
  [u1, w0],
  [u1, w1],
  [u0, w1],
  [u0, w0],
];

const area = (p) => {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[i],
      r = p[(i + 1) % p.length];
    a += q[0] * r[1] - q[1] * r[0];
  }
  return a / 2;
};
/*                                                       */
function miters(poly) {
  const n = poly.length,
    sg = area(poly) > 0 ? 1 : -1,
    out = [];
  const N = (a, b) => {
    const x = b[0] - a[0],
      y = b[1] - a[1],
      l = Math.hypot(x, y) || 1;
    return [(sg * y) / l, (-sg * x) / l];
  };
  for (let i = 0; i < n; i++) {
    const a = N(poly[(i + n - 1) % n], poly[i]),
      b = N(poly[i], poly[(i + 1) % n]),
      k = 1 / Math.max(0.4, 1 + a[0] * b[0] + a[1] * b[1]);
    out.push([(a[0] + b[0]) * k, (a[1] + b[1]) * k]);
  }
  return out;
}
/*                                                                */
export function offset(poly, du, dw = du) {
  return miters(poly).map((m, i) => [poly[i][0] + m[0] * du, poly[i][1] + m[1] * dw]);
}

/* 
                                                                                              
                                                                                                
 */
export function body(C, F, poly, y1, y0, o = {}) {
  const { g } = C,
    sg = area(poly) > 0 ? 1 : -1,
    grow = o.grow || ((d) => [d * (o.batter || 0), d * (o.batter || 0)]);
  const mt = miters(poly);
  const ringAt = (Y) => {
    const [a, b] = grow(y1 - Y);
    return poly.map((p, i) => [p[0] + mt[i][0] * a, p[1] + mt[i][1] * b]);
  };
  const top = ringAt(y1),
    bot = ringAt(y0);
  let acc = o.uo || 0;
  const faces = [];
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length;
    const ex = poly[j][0] - poly[i][0],
      ey = poly[j][1] - poly[i][1],
      L = Math.hypot(ex, ey);
    if (L < 1e-3) continue;
    const nn = [(sg * ey) / L, (-sg * ex) / L],
      out = F.D(nn[0], nn[1]);
    if (o.skip && o.skip(i, nn)) {
      acc += L;
      continue;
    }
    const mid = [(top[i][0] + top[j][0]) / 2, (top[i][1] + top[j][1]) / 2],
      dir = [ex / L, ey / L];
    const pi = poly[i],
      pj = poly[j],
      mi = mt[i],
      mj = mt[j];
    const halfAt = (Y) => {
      const [a, b] = grow(y1 - Y);
      return Math.hypot(pj[0] + mj[0] * a - (pi[0] + mi[0] * a), pj[1] + mj[1] * b - (pi[1] + mi[1] * b)) / 2;
    };
    const midAt = (Y) => {
      const [a, b] = grow(y1 - Y);
      return [(pi[0] + mi[0] * a + (pj[0] + mj[0] * a)) / 2, (pi[1] + mi[1] * b + (pj[1] + mj[1] * b)) / 2];
    };
    const [ga, gb] = grow(10),
      gr = (Math.abs(nn[0]) * ga + Math.abs(nn[1]) * gb) / 10;
    const N = nrm([out[0], gr, out[2]]);
    const loc = (u, Y) => {
      const m = midAt(Y);
      return [m[0] + dir[0] * u, m[1] + dir[1] * u];
    };
    const wx = (u, Y) => {
      const q = loc(u, Y);
      const hag = Y - F.g(q[0] + nn[0] * 0.4, q[1] + nn[1] * 0.4);
      return {
        s: F.s + q[0],
        l: F.l + q[1],
        hag,
        depth: (o.head ?? y1) - Y,
        ao: 0.7 + 0.3 * clamp(hag / 1.5),
        ...(o.wx ? o.wx(q[0], q[1], Y, nn, hag) : {}),
      };
    };
    const real = o.real ? o.real(nn, L, i) : false;
    const hb = halfAt(y0);
    const f = face({
      u0: -hb,
      u1: hb,
      v0: y0,
      v1: y1,
      uo: acc,
      out,
      P: (u, Y) => {
        const q = loc(u, Y);
        return F.P(q[0], q[1], Y);
      },
      wx: (u, Y) => wx(u, Y),
      spans: (Y) => {
        const h = halfAt(Y);
        return [[-h, h]];
      },
    });
    //
    const rows = Math.max(1, Math.ceil((y1 - y0) / (o.row || 2))),
      cols = Math.max(1, Math.ceil(L / 2));
    C.reset({ mat: real ? (o.back ?? M.MORT) : (o.mat ?? M.ASH), tone: o.tone ?? 0.5 });
    g.grid(cols, rows, (a, b) => {
      const Y = lerp(y1, y0, b / rows),
        r = ringAt(Y),
        t = a / cols,
        q = [lerp(r[i][0], r[j][0], t), lerp(r[i][1], r[j][1], t)],
        u = (t - 0.5) * 2 * halfAt(Y);
      return [F.P(q[0], q[1], Y), acc + u, Y, wx(u, Y), N];
    });
    if (real) {
      //
      let low = y1;
      for (let k = 0; k <= 4; k++) {
        const q = [lerp(bot[i][0], bot[j][0], k / 4), lerp(bot[i][1], bot[j][1], k / 4)];
        low = Math.min(low, F.g(q[0], q[1]));
      }
      const lo = { ...o.lay, v0: Math.max(y0, low - 0.6), v1: y1 - (o.layTop || 0), seed: (o.seed || 1) * 31 + i };
      if (o.lay?.each || o.clipGround !== false) {
        const e0 = o.lay?.each;
        lo.each = (u, Y, hu, hv, at) => {
          const q = loc(u, Y);
          if (Y + hv < F.g(q[0], q[1]) - 0.3) return false;
          return e0 ? e0(u, Y, hu, hv, at) : true;
        };
      }
      if (lo.v1 > lo.v0 + 0.1) lay(g, f, lo);
    }
    faces.push({ f, nn, L });
    acc += L;
  }
  if (o.cap !== false) {
    C.reset({ mat: o.capMat ?? M.DRESS, aux: 1.3, tone: o.tone ?? 0.55, depth: 0 });
    const c = top[0];
    g.poly(
      top.map((q) => F.P(q[0], q[1], y1)),
      UP,
      top.map((q) => [q[0] + F.s, q[1]]),
      { s: F.s + c[0], l: F.l + c[1], ...(o.capA || {}) },
    );
  }
  return { faces, ringAt };
}

/*                                                                               */
export function band(C, F, poly, Y, prof, o = {}) {
  const { g } = C,
    sg = area(poly) > 0 ? 1 : -1;
  C.reset({ mat: o.mat ?? M.DRESS, aux: o.joint || 1.1, tone: o.tone ?? 0.58, depth: 2, ...(o.a || {}) });
  const rings = prof.map(([d]) => offset(poly, d));
  let acc = F.s;
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length,
      ex = poly[j][0] - poly[i][0],
      ey = poly[j][1] - poly[i][1],
      L = Math.hypot(ex, ey);
    if (L < 1e-3) continue;
    const nn = [(sg * ey) / L, (-sg * ex) / L];
    if (o.skip && o.skip(i, nn)) {
      acc += L;
      continue;
    }
    for (let k = 0; k + 1 < prof.length; k++) {
      const dd = prof[k + 1][0] - prof[k][0],
        dy = prof[k + 1][1] - prof[k][1],
        l = Math.hypot(dd, dy);
      if (l < 1e-4) continue;
      const N = nrm(F.D((nn[0] * dy) / l, (nn[1] * dy) / l, -dd / l));
      const A = rings[k],
        B = rings[k + 1],
        ya = Y + prof[k][1],
        yb = Y + prof[k + 1][1];
      const at = (q) => ({
        s: F.s + q[0],
        l: F.l + q[1],
        hag: Y - F.g(q[0], q[1]),
        ao: dy < 0 || (Math.abs(dy) < 1e-3 && dd > 0) ? 0.6 : 1,
        ...(o.a || {}),
        ...(o.wx ? o.wx(q[0], q[1], Y, nn) : {}),
      });
      g.poly(
        [F.P(A[i][0], A[i][1], ya), F.P(A[j][0], A[j][1], ya), F.P(B[j][0], B[j][1], yb), F.P(B[i][0], B[i][1], yb)],
        N,
        [
          [acc, ya],
          [acc + L, ya],
          [acc + L, yb + 0.01],
          [acc, yb + 0.01],
        ],
        [at(A[i]), at(A[j]), at(B[j]), at(B[i])],
      );
    }
    acc += L;
  }
}
