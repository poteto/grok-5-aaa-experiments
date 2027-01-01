import { Geo, clamp, basis } from './geo.js';
import { close, filmPx, lit, calm } from './l2-frame-views.js';
import { dress } from './l2-frame-shell.js';
import { head } from './l2-frame-relief.js';
import { MATS } from './mats.js';
import * as F from '../l2/feat-hard.js';
const ss = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  },
  HU = F.HULL,
  HW = HU.w,
  HH = HU.h,
  HX = HW / 2 - HU.clear[0] - HU.land,
  HY = HH / 2 - HU.clear[1] - HU.land,
  HP = HY / 2,
  HF = HP - HU.rib;
const __mfD = (h) => {
  const d = h.data();
  globalThis.__mf?.(h.buf, h.idx);
  return d;
};
function start(B, mat) {
  const h = new Geo(MATS, 0, 1);
  return (h.use(mat, B.bext ? B.bext[0] : 0, B.bext ? B.bext[1] : 0, 0.5), B.tag && (h.tag = B.tag[0]), h);
}
let HD = 0.014,
  HAO = 0.45,
  HWALL = 0.01,
  CALM = !1;
const style = (c) => {
    ((CALM = c), (HD = c ? 0.008 : 0.014), (HAO = c ? 0.15 : 0.4), (HWALL = c ? 0.016 : 0.01));
  },
  variant = (i, j, k) => {
    const v = F.hullVariant(i, j, k);
    return CALM && v !== 3 ? 0 : v;
  },
  pocketH = (f) => -HD * (1 - ss(-HWALL, 0.002, f));
function hullH(u, v) {
  const fx = u / HW - 0.5,
    fy = v / HH,
    i = Math.floor(fx),
    j = Math.floor(fy),
    x = (fx - i - 0.5) * HW,
    y = (fy - j - 0.5) * HH;
  if (Math.abs(x) > HX + 0.003 || Math.abs(y) > HY) return 0;
  const k = y > 0 ? 1 : 0,
    ly = y - (k ? HP : -HP);
  return Math.abs(ly) > HF + 0.003 ? 0 : pocketH(F.hullField(x, ly, variant(i, j, k)));
}
function axis(a, b, period, off, half, centres, e) {
  const S = [a, b];
  for (let i = Math.floor((a - off) / period); i <= Math.floor((b - off) / period); i++)
    for (const c0 of centres) {
      const c = off + (i + 0.5) * period + c0;
      for (const s of [-1, 1]) for (const d of [0.002, -HWALL * 0.4, -HWALL - 0.001]) S.push(c + s * (half + d));
      const n = Math.max(1, Math.round((2 * half - 0.026) / e));
      for (let k = 1; k < n; k++) S.push(c - half + 0.013 + ((2 * half - 0.026) * k) / n);
    }
  return S.filter((s) => s === a || s === b || (s > a + 0.002 && s < b - 0.002))
    .sort((p, q) => p - q)
    .filter((s, i, A) => !i || s - A[i - 1] > 0.0015 || s === b);
}
function hullMesh(B, e0, c, bolts) {
  style(c);
  const h = start(B, 'hull'),
    I = B.indices,
    U = B.uvs,
    R = HU.r,
    done = new Set(),
    rects = [];
  for (let t = 0; t < I.length; t += 3) {
    let u0 = 1e9,
      u1 = -1e9,
      v0 = 1e9,
      v1 = -1e9;
    for (let k = 0; k < 3; k++) {
      const i = I[t + k] * 2;
      ((u0 = Math.min(u0, U[i])),
        (u1 = Math.max(u1, U[i])),
        (v0 = Math.min(v0, U[i + 1])),
        (v1 = Math.max(v1, U[i + 1])));
    }
    const key = [u0, u1, v0, v1].map((x) => Math.round(x * 1e4)).join();
    done.has(key) || (done.add(key), rects.push([u0, v0, u1, v1]));
  }
  for (const rc of rects) {
    const [u0, v0, u1, v1] = rc,
      am = (u0 + u1) / 2 / R,
      q = bolts && close(R * Math.sin(am), (v0 + v1) / 2, R * Math.cos(am), 0.2, 3, bolts.sr),
      e = q && q.k < 7.5 ? Math.max(0.003, q.edge * 1.5) : e0;
    rc[4] = q && e;
    const A = axis(u0, u1, HW, HW / 2, HX, [0], e),
      C = axis(v0, v1, HH, 0, HF, [-HP, HP], e),
      b = h.nv,
      W = A.length;
    for (const v of C)
      for (const u of A) {
        const d = hullH(u, v),
          q2 = 0.003,
          du = (hullH(u + q2, v) - hullH(u - q2, v)) / (2 * q2),
          dv = (hullH(u, v + q2) - hullH(u, v - q2)) / (2 * q2),
          a = u / R,
          s = Math.sin(a),
          c2 = Math.cos(a),
          r = R - d;
        ((h.ao = 1 + (d / HD) * HAO), h.v(r * s, v, r * c2, -s - c2 * du, -dv, -c2 + s * du, u, v, c2, 0, -s));
      }
    for (let j = 0; j < C.length - 1; j++)
      for (let i = 0; i < W - 1; i++) {
        const p = b + j * W + i;
        h.quad(p, p + W, p + W + 1, p + 1);
      }
  }
  if (((h.ao = 1), F.mark(h, 0, h.nv, !!bolts), bolts)) {
    h.use('alu', 0, 0, 0.5);
    for (const rc of rects)
      for (const [u, v, r] of F.fasteners(rc, { mat: 'hull' })) {
        const e = rc[4] || 1,
          a = u / R,
          s = Math.sin(a),
          c2 = Math.cos(a);
        h.at(basis([-c2, 0, s], [0, 1, 0], [-s, 0, -c2], [R * s, v, R * c2]), () =>
          head(h, 0, 0, 0, r, e < 0.004 ? 18 : e < 0.008 ? 12 : 6),
        );
      }
  }
  return (dress(h, rects, bolts), __mfD(h));
}
function clip(P, T) {
  for (let e = 0; e < 3 && P.length; e++) {
    const a = T[e],
      b = T[(e + 1) % 3],
      ex = b[0] - a[0],
      ez = b[1] - a[1],
      side = (p) => ex * (p[1] - a[1]) - ez * (p[0] - a[0]),
      O = [];
    for (let i = 0; i < P.length; i++) {
      const p = P[i],
        q = P[(i + 1) % P.length],
        sp = side(p),
        sq = side(q);
      if ((sp >= 0 && O.push(p), sp >= 0 != sq >= 0)) {
        const t = sp / (sp - sq);
        O.push(p.map((v, k) => v + (q[k] - v) * t));
      }
    }
    P = O;
  }
  return P;
}
function deckMesh(B, fine) {
  const h = start(B, 'grate'),
    I = B.indices,
    P = B.positions,
    y0 = P[1],
    D = F.DECK.depth,
    S = 0.1,
    RZ = S * 0.8660254,
    tris = [];
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (let t = 0; t < I.length; t += 3) {
    let T = [0, 1, 2].map((k) => [P[I[t + k] * 3], P[I[t + k] * 3 + 2]]);
    const ar = (T[1][0] - T[0][0]) * (T[2][1] - T[0][1]) - (T[1][1] - T[0][1]) * (T[2][0] - T[0][0]);
    if (Math.abs(ar) < 1e-9) continue;
    ar < 0 && (T = [T[0], T[2], T[1]]);
    const bx = [
      Math.min(T[0][0], T[1][0], T[2][0]),
      Math.min(T[0][1], T[1][1], T[2][1]),
      Math.max(T[0][0], T[1][0], T[2][0]),
      Math.max(T[0][1], T[1][1], T[2][1]),
    ];
    (tris.push({ T, bx }),
      (x0 = Math.min(x0, bx[0])),
      (z0 = Math.min(z0, bx[1])),
      (x1 = Math.max(x1, bx[2])),
      (z1 = Math.max(z1, bx[3])));
  }
  let near = tris;
  const poly = (Q) => {
      for (const { T, all } of near) {
        const C = all ? Q : clip(Q, T);
        if (C.length < 3) continue;
        const b = h.nv;
        for (const p of C) ((h.ao = p[6]), h.v(p[0], y0 + p[2], p[1], p[3], p[4], p[5], p[0], p[1], 1, 0, 0));
        const ar = (C[1][0] - C[0][0]) * (C[2][1] - C[0][1]) - (C[1][1] - C[0][1]) * (C[2][0] - C[0][0]);
        for (let i = 1; i < C.length - 1; i++) ar > 0 ? h.tri(b, b + i + 1, b + i) : h.tri(b, b + i, b + i + 1);
      }
    },
    inr = S / (2 * Math.sqrt(3)),
    rings =
      fine > 1
        ? [
            [0, 0, 1],
            [0.0055, 0, 1],
            ...[1, 2, 3, 4, 5, 6, 7, 8].map((k) => {
              const t = ss(0, 1, k / 8);
              return [0.0055 + (0.008 * k) / 8, -t, 1 - 0.6 * t];
            }),
          ]
        : [
            [0, 0, 1],
            [0.009, 0, 1],
            [0.014, -1, 0.35],
          ];
  for (let j = Math.floor(z0 / RZ); j <= Math.floor(z1 / RZ); j++)
    for (let i = Math.floor((x0 - (j * S) / 2) / S) - 1; i <= Math.ceil((x1 - (j * S) / 2) / S); i++) {
      const ax = i * S + (j * S) / 2,
        az = j * RZ;
      for (const up of [0, 1]) {
        const T = up
            ? [
                [ax + S, az],
                [ax + 1.5 * S, az + RZ],
                [ax + S / 2, az + RZ],
              ]
            : [
                [ax, az],
                [ax + S, az],
                [ax + S / 2, az + RZ],
              ],
          cx = (T[0][0] + T[1][0] + T[2][0]) / 3,
          cz = (T[0][1] + T[1][1] + T[2][1]) / 3;
        near = [];
        for (const t of tris) {
          if (cx + 0.06 < t.bx[0] || cx - 0.06 > t.bx[2] || cz + 0.06 < t.bx[1] || cz - 0.06 > t.bx[3]) continue;
          let inside = 0,
            out = !1;
          for (let e = 0; e < 3; e++) {
            const a = t.T[e],
              b = t.T[(e + 1) % 3];
            let k = 0;
            for (const p of T) (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0 && k++;
            if (!k) {
              out = !0;
              break;
            }
            k === 3 && inside++;
          }
          out || near.push({ T: t.T, all: inside === 3 });
        }
        if (!near.length) continue;
        const bd = F.beam(cx, cz),
          at = (k, d, y, nx, ny, nz, ao) => {
            const s = 1 - d / inr;
            return [cx + (T[k][0] - cx) * s, cz + (T[k][1] - cz) * s, y, nx, ny, nz, ao];
          };
        if (bd < F.DECK.flange + 0.01) {
          poly([0, 1, 2].map((k) => at(k, 0, 0, 0, 1, 0, 1)));
          continue;
        }
        for (let r = 0; r < rings.length - 1; r++)
          for (let k = 0; k < 3; k++) {
            const [d0, h0, a0] = rings[r],
              [d1, h1, a1] = rings[r + 1],
              m = (k + 1) % 3;
            let nx = cx - (T[k][0] + T[m][0]) / 2,
              nz = cz - (T[k][1] + T[m][1]) / 2;
            const l = Math.hypot(nx, nz),
              sl = ((h0 - h1) * D) / (d1 - d0);
            ((nx = (nx / l) * sl),
              (nz = (nz / l) * sl),
              poly([
                at(k, d0, h0 * D, nx, 1, nz, a0),
                at(m, d0, h0 * D, nx, 1, nz, a0),
                at(m, d1, h1 * D, nx, 1, nz, a1),
                at(k, d1, h1 * D, nx, 1, nz, a1),
              ]));
          }
        const L = rings[rings.length - 1];
        poly([0, 1, 2].map((k) => at(k, L[0], L[1] * D, 0, 1, 0, L[2])));
      }
    }
  return (F.mark(h, 0, h.nv), __mfD(h));
}
function src(i, film, fine, k = 1.2) {
  const px = filmPx(...i.center, i.radius) || 0.004,
    e = close(...i.center, i.radius),
    L = lit(...i.center, i.radius),
    quiet = !L;
  if (quiet && !e) return null;
  const far = px * (quiet ? 0.68 : k),
    mid = { error: 0, build: (q) => film(q.base) };
  return e
    ? ((mid.error = Math.min(e.error, far * 0.7) * 0.67),
      (e.sr = i.radius),
      { owner: 'frame', farError: far, levels: [{ error: 0, top: !0, build: (q) => fine(q.base, e) }, mid] })
    : { owner: 'frame', farError: far, levels: [mid] };
}
const RULES = [
  {
    name: 'frame-hull',
    model: 'bay',
    parts: 'hull',
    cell: 1.6,
    where: (i) => filmPx(...i.center, 0.5) > 0,
    dense: (i) => {
      const c = calm(...i.center);
      return src(
        i,
        (B) => hullMesh(B, c ? 0.05 : 0.03, c, !1),
        (B, e) => hullMesh(B, c ? 0.05 : 0.03, c, e),
      );
    },
  },
  {
    name: 'frame-deck',
    model: 'bay',
    parts: 'grate',
    cell: 1.6,
    where: (i) => filmPx(...i.center, 1) > 0,
    dense: (i) =>
      src(
        i,
        (B) => deckMesh(B, 1),
        (B, e) => deckMesh(B, e.k > 2 ? 1 : 2),
      ),
  },
];
(globalThis.__lodRules ||= []).push(...RULES);
export { RULES };
