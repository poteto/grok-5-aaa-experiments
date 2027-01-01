//
//
import { sub, dot, cross, norm, clamp } from './kit.js';
import { MADE_E } from './form.js';

const outline = (w, h, r, cx = 0, cy = 0, cs = 5) => {
  const out = [];
  r = clamp(r, 0.0002, Math.min(w, h));
  for (let k = 0; k < 4; k++) {
    const sx = k === 0 || k === 3 ? 1 : -1,
      sy = k < 2 ? 1 : -1;
    for (let i = 0; i <= cs; i++) {
      const a = ((k + i / cs) * Math.PI) / 2;
      out.push([cx + sx * (w - r) + Math.cos(a) * r, cy + sy * (h - r) + Math.sin(a) * r, Math.cos(a), Math.sin(a)]);
    }
  }
  out.push(out[0]);
  return out;
};

/*                                                                                     */
export function slab(K, name, F, hw, hh, ht, o = {}) {
  const ch = Math.min(o.ch ?? 0.0015, ht * 0.7, hw * 0.25, hh * 0.25),
    cr = Math.max(o.r ?? 0.006, ch + 0.0005),
    cs = Math.max(2, Math.round((o.cs ?? 5) * (K.detail ?? 1)));
  const W = (x, y, z) => [0, 1, 2].map((i) => F.c[i] + F.x[i] * x + F.y[i] * y + F.z[i] * z),
    D = (x, y, z) => [0, 1, 2].map((i) => F.x[i] * x + F.y[i] * y + F.z[i] * z);
  const crown = o.crown ?? 0,
    up = (x, y) => norm(D((crown * x) / hw, (crown * y) / hh, 1));
  const band = (look, A, za, B, zb, nz, sgn, ao0, ao1, e0 = 0, e1 = 0) => {
    const s = Math.sqrt(1 - nz * nz) * sgn;
    K.grid(look, A.length - 1, 1, (i, j) => {
      const p = (j ? B : A)[i],
        z = j ? zb : za;
      return [W(p[0], p[1], z), D(p[2] * s, p[3] * s, nz), p[0] + p[1], z, j ? ao1 : ao0, MADE_E(j ? e1 : e0)];
    });
  };
  const O = outline(hw, hh, cr, 0, 0, cs),
    T = outline(hw - ch, hh - ch, cr - ch, 0, 0, cs);
  band(name, O, -ht, O, ht - ch, 0, 1, 0.6, 1, 0.3, 0);
  band(name, O, ht - ch, T, ht, Math.SQRT1_2, 1, 1, 1);
  const g = K.g(name),
    N0 = D(0, 0, 1);
  const face = (pts, z = ht) =>
    K.poly(
      g,
      pts.map((p) => K.v(g, W(p[0], p[1], z), up(p[0], p[1]), p[0], p[1], 1, MADE_E(0))),
      N0,
    );
  const disc = (look, Q, z, c, ao, e, flat) => {
    const G = K.g(look),
      m = K.v(G, W(c[0], c[1], z), flat ? N0 : up(c[0], c[1]), c[0], c[1], ao, MADE_E(e));
    const ids = Q.slice(0, -1).map((p) =>
      K.v(G, W(p[0], p[1], z), flat ? N0 : up(p[0], p[1]), p[0], p[1], ao, MADE_E(e)),
    );
    const P = (i) => [G.P[i * 3], G.P[i * 3 + 1], G.P[i * 3 + 2]],
      fl = dot(cross(sub(P(ids[0]), P(m)), sub(P(ids[1]), P(m))), N0) < 0;
    for (let i = 0; i < ids.length; i++) {
      const a = ids[i],
        b = ids[(i + 1) % ids.length];
      fl ? G.I.push(m, b, a) : G.I.push(m, a, b);
    }
  };
  const pk = o.pockets || [];
  if (!pk.length) return disc(name, T, ht, [0, 0], 1, 0);
  const tw = hw - ch,
    th = hh - ch,
    tr = cr - ch,
    iw = tw - tr,
    ih = th - tr;
  const corner = (Q, cx, cy, w, h) => {
    for (let k = 0; k < 4; k++) {
      const sx = k === 0 || k === 3 ? 1 : -1,
        sy = k < 2 ? 1 : -1;
      face([[cx + sx * w, cy + sy * h], ...Q.slice(k * (cs + 1), (k + 1) * (cs + 1))]);
    }
  };
  face([
    [-iw, ih],
    [iw, ih],
    [iw, th],
    [-iw, th],
  ]);
  face([
    [-iw, -th],
    [iw, -th],
    [iw, -ih],
    [-iw, -ih],
  ]);
  face([
    [iw, -ih],
    [tw, -ih],
    [tw, ih],
    [iw, ih],
  ]);
  face([
    [-tw, -ih],
    [-iw, -ih],
    [-iw, ih],
    [-tw, ih],
  ]);
  for (let k = 0; k < 4; k++) {
    const sx = k === 0 || k === 3 ? 1 : -1,
      sy = k < 2 ? 1 : -1;
    face([[sx * iw, sy * ih], ...T.slice(k * (cs + 1), (k + 1) * (cs + 1))]);
  }
  const Y = [
    ...new Set(
      [-ih, ih, ...pk.flatMap((p) => [clamp(p.y - p.h, -ih, ih), clamp(p.y + p.h, -ih, ih)])].map((v) => +v.toFixed(6)),
    ),
  ].sort((a, b) => a - b);
  for (let r = 0; r < Y.length - 1; r++) {
    const y0 = Y[r],
      y1 = Y[r + 1],
      ym = (y0 + y1) / 2;
    if (y1 - y0 < 1e-6) continue;
    let x = -iw;
    for (const p of pk.filter((p) => p.y - p.h < ym && p.y + p.h > ym).sort((a, b) => a.x - b.x)) {
      const x0 = Math.max(x, p.x - p.w);
      if (x0 > x + 1e-6)
        face([
          [x, y0],
          [x0, y0],
          [x0, y1],
          [x, y1],
        ]);
      x = Math.max(x, p.x + p.w);
    }
    if (iw > x + 1e-6)
      face([
        [x, y0],
        [iw, y0],
        [iw, y1],
        [x, y1],
      ]);
  }
  for (const p of pk) {
    const r = Math.min(p.r ?? Math.min(p.w, p.h), p.w, p.h),
      d = Math.min(p.d ?? 0.005, ht * 1.9),
      b = Math.min(p.b ?? 0.0012, d * 0.4, r * 0.6),
      look = p.look || name;
    const A = outline(p.w, p.h, r, p.x, p.y, cs),
      B = outline(p.w - b, p.h - b, Math.max(r - b, 0.0002), p.x, p.y, cs);
    corner(A, p.x, p.y, p.w, p.h);
    band(name, A, ht, B, ht - b, Math.SQRT1_2, -1, 1, 0.9);
    const deep = clamp(d / Math.min(p.w, p.h));
    band(look, B, ht - b, B, ht - d, 0, -1, 0.75, 0.35, 0.3, 0.6 + 0.3 * deep);
    disc(look, B, ht - d, [p.x, p.y], 0.45, p.e ?? 0.45 + 0.35 * deep, true);
  }
}

/*                                                                                    */
export function turn(K, name, c, ax, prof, n = 48, o = {}) {
  const g = K.g(name),
    s = g.n;
  if (n > 8) n = Math.max(8, Math.round((n * (K.detail ?? 1)) / 2) * 2);
  K.lathe(name, c, ax, prof, n, { crease: 0.93, ...o });
  for (let i = s; i < g.n; i++) g.E[i] = MADE_E(o.e ?? clamp((1 - g.A[i]) * 1.1));
}

/*                                        */
export function block(
  K,
  name,
  c,
  hs,
  ch,
  E = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
) {
  ch = Math.min(ch, hs[0] * 0.9, hs[1] * 0.9, hs[2] * 0.9);
  const g = K.g(name),
    W = (p) => [0, 1, 2].map((i) => c[i] + E[0][i] * p[0] + E[1][i] * p[1] + E[2][i] * p[2]),
    D = (p) => [0, 1, 2].map((i) => E[0][i] * p[0] + E[1][i] * p[1] + E[2][i] * p[2]);
  //
  const pt = (a, s) => [0, 1, 2].map((i) => s[i] * (i === a ? hs[i] : hs[i] - ch));
  const poly = (P, n) => {
    const nn = D(norm(n)),
      k = Math.abs(n[0]) > 0.9 ? 1 : 0,
      l = Math.abs(n[2]) > 0.9 ? 1 : 2;
    K.poly(
      g,
      P.map((p) => K.v(g, W(p), nn, p[k], p[l], 1, MADE_E(0))),
      nn,
    );
  };
  const S = [-1, 1];
  for (let a = 0; a < 3; a++)
    for (const s of S) {
      const b = (a + 1) % 3,
        d = (a + 2) % 3,
        n = [0, 0, 0];
      n[a] = s;
      poly(
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([u, v]) => {
          const q = [0, 0, 0];
          q[a] = s;
          q[b] = u;
          q[d] = v;
          return pt(a, q);
        }),
        n,
      );
    }
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3,
      d = (a + 2) % 3;
    for (const u of S)
      for (const v of S) {
        const q = (w) => {
            const r = [0, 0, 0];
            r[a] = w;
            r[b] = u;
            r[d] = v;
            return r;
          },
          n = [0, 0, 0];
        n[b] = u;
        n[d] = v;
        poly([pt(b, q(-1)), pt(b, q(1)), pt(d, q(1)), pt(d, q(-1))], n);
      }
  }
  for (const x of S)
    for (const y of S)
      for (const z of S)
        poly(
          [0, 1, 2].map((a) => pt(a, [x, y, z])),
          [x, y, z],
        );
}

/*                                                                 */
export function screw(K, name, c, ax, r, hgt, o = {}) {
  const wash = o.washer || name;
  turn(
    K,
    wash,
    c,
    ax,
    [
      [-0.0005, r * 1.15, 0.6],
      [hgt * 0.18, r * 1.15],
      [hgt * 0.25, r * 1.08],
      [hgt * 0.25, r * 0.9, 0.6],
    ],
    20,
  );
  turn(
    K,
    name,
    c,
    ax,
    [
      [hgt * 0.25, r * 0.92, 0.6],
      [hgt * 0.8, r * 0.92],
      [hgt, r * 0.78],
      [hgt, r * 0.5],
    ],
    20,
  );
  turn(
    K,
    'dark',
    c,
    ax,
    [
      [hgt, r * 0.52, 0.6],
      [hgt * 0.4, r * 0.5, 0.3],
      [hgt * 0.4, 0, 0.3],
    ],
    6,
    { crease: 2 },
  );
}
