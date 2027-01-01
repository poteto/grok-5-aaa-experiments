import { X, Z, T, M, basis, rrect, xp, TAU, D2R, lerp, wall, azp } from './geo.js';
import { relief, seamAlong, ss, bead, revolve, filletSec, head } from './l2-frame-relief.js';
import { close, calm } from './l2-frame-views.js';
import { use, cell, mill, strip } from './l2-frame-kit.js';
import { assembly, recording } from './l2-frame-rec.js';
const R = 4.38;
let LIST = [];
function crown(h, { mat, L, w, pitch, soft }, c) {
  soft && (pitch *= 2);
  const n = Math.max(1, Math.floor(L / pitch)),
    st = L / n,
    d = soft ? 0.004 : 0.008,
    z = d + 0.001,
    pl = Math.min(st - 0.05, soft ? 0.3 : 0.16);
  use(h, mat, L, w);
  const O = [
    [0, 0],
    [L, 0],
    [L, w],
    [0, w],
  ];
  if ((strip(h, O, 0, O, z, 0.8, 1), c)) {
    const hw = w * 0.27,
      hl = pl / 2;
    relief(
      h,
      0,
      0,
      L,
      w,
      Math.max(0.002, c.edge * 1.1),
      (u, v) => {
        const x = Math.abs((u % st) - st / 2) - (hl - hw),
          q = Math.hypot(Math.max(x, 0), v - w / 2) - hw;
        return -d * (1 - ss(-0.005, 0.001, q));
      },
      { z, depth: d, ao: soft ? 0.25 : 0.6 },
    );
    return;
  }
  const ph = w * 0.62;
  for (let i = 0; i < n; i++) {
    const A = rrect(pl, ph, ph * 0.48, 1, (i + 0.5) * st, w / 2);
    (use(h, mat, L, w),
      cell(h, [i * st, 0, (i + 1) * st, w], A, 1, z),
      mill(h, mat, A, z, d, { ew: L, eh: w, ao: soft ? 0.7 : 0.35, floor: soft ? mat : 'dark', c: 0.003 }));
  }
}
let RINGS = [];
function ring(g, y, a0, a1, depth, w, mat) {
  if (!REC || a1 - a0 < 1) return;
  const n = Math.ceil((a1 - a0) / 6);
  for (let i = 0; i < n; i++) {
    const s0 = lerp(a0, a1, i / n),
      s1 = lerp(a0, a1, (i + 1) / n),
      c = azp((s0 + s1) / 2, R - depth / 2, y);
    RINGS.push({ y, s0, s1, depth, hw: w / 2, mat, c, u: ((s0 + s1) / 2) * D2R * R, v: y + 0.013 });
  }
}
let REC = !1;
function ringTop(h, { y, s0, s1, depth, hw, mat }, e) {
  const A0 = s0 * D2R,
    A1 = s1 * D2R,
    ri = R - depth,
    deep = depth > 0.3,
    k = 0.0012,
    fr = deep ? R - 0.03 : R - 0.02,
    arc = (r, yy, dr, dy, wd) =>
      bead(
        h,
        (A1 - A0) * r,
        wd,
        (t, o) => {
          const a = lerp(A0, A1, t),
            s = Math.sin(a),
            q = Math.cos(a);
          o.set([r * s, yy, r * q, dr * s, 0, dr * q, 0, dy, 0]);
        },
        Math.max(0.002, e),
      );
  use(h, mat, 1, 0.1);
  const E = deep ? hw + k : hw + 0.016 + k,
    c0 = deep ? ri - k : ri - 0.02 - k,
    c1 = ri + (deep ? 0.05 : 0.03);
  (revolve(
    h,
    filletSec(
      [
        [c1, y + E],
        [c0, y + E],
        [c0, y - E],
        [c1, y - E],
      ],
      0.007,
      6,
      !1,
    ),
    A0,
    A1,
    12,
  ),
    deep &&
      (use(h, 'steelD'),
      revolve(
        h,
        filletSec(
          [
            [ri, y + 0.021],
            [ri - 0.0135, y + 0.012],
            [ri - 0.0135, y - 0.012],
            [ri, y - 0.021],
          ],
          0.006,
          6,
          !1,
        ),
        A0,
        A1,
        12,
      )),
    use(h, 'ti'));
  for (const s of [-1, 1]) (arc(c1, y + s * 0.006, 1, s, 0.008), arc(fr, y + s * 0.006, -1, s, 0.008));
  use(h, 'anod');
  const m = Math.round(((A1 - A0) * R) / 0.0764);
  for (let i = 0; i < m; i++) {
    const a = lerp(s0, s1, (i + 0.5) / m);
    for (const s of [-1, 1]) h.at(wall(a, fr, y + s * 0.036), () => head(h, 0, 0, 0, 0.006, 18));
    deep || h.at(wall(a, c0, y), () => head(h, 0, 0, 0, 0.006, 18));
  }
}
const members = (g, fn) => {
    try {
      return members_(g, () => ((REC = recording(g)), REC && (RINGS = []), fn()));
    } finally {
      REC = !1;
    }
  },
  members_ = (g, fn) =>
    assembly(
      g,
      'shell',
      fn,
      {},
      {
        pick: (op) =>
          op.k === 53 || (op.k === 'sweep' && op.a[2].length === 8 && Math.abs(op.a[2][3][1] - 0.095) < 1e-4),
        take: (ops) => {
          LIST = [];
          for (const op of ops) {
            let q;
            if (op.k === 53) {
              const [x0, x1, y] = op.a;
              q = {
                L: x1 - x0,
                w: 0.032,
                pitch: 0.25,
                F: M(op.m, T(x0, y - 0.016, 0.064)),
                p: [0, y, 0],
                toe: (s) => [
                  [x0 + 0.02, y + s * 0.018, 0],
                  [x1 - 0.02, y + s * 0.018, 0],
                  [0, s, 0],
                ],
              };
            } else {
              const y0 = op.a[1][0][1],
                L = op.a[1][1][1] - y0;
              if (L < 0.5) continue;
              q = {
                L,
                w: 0.046,
                pitch: 0.3,
                F: M(op.m, basis([0, -1, 0], X, Z, [-0.023, y0 + L, 0.095])),
                p: [0, y0 + L / 2, 0],
                toe: (s) => [
                  [s * 0.046, y0 + 0.1, 0],
                  [s * 0.046, y0 + L - 0.1, 0],
                  [s, 0, 0],
                ],
              };
            }
            const p = xp(op.m, q.p);
            (Object.assign(q, {
              m: op.m,
              mat: op.mat,
              sd: op.seed,
              c: p,
              u: Math.atan2(p[0], p[2]) * R + 0.01,
              v: p[1] + 0.01,
              soft: calm(...p),
            }),
              LIST.push(q));
          }
        },
      },
    );
function dress(h, rects, fine) {
  const C = TAU * R;
  ((h.lv = fine ? 3 : 2), (h.k = fine ? fine.k : 1));
  const has = (q) => rects.some(([u0, v0, u1, v1]) => q.v >= v0 && q.v < v1 && (((q.u - u0) % C) + C) % C < u1 - u0);
  if (fine) {
    for (const q of RINGS)
      if (has(q)) {
        const c = q.view === void 0 ? (q.view = close(...q.c, 0.3)) : q.view;
        c && c.k < 2 && ((h.sd = 0.5), ringTop(h, q, c.edge));
      }
  }
  for (const q of LIST) {
    if (!has(q)) continue;
    const c = fine && (q.view === void 0 ? (q.view = close(...q.c, q.L / 2, 3, 0.6)) : q.view);
    ((h.sd = q.sd),
      h.at(q.F, () => crown(h, q, c)),
      c &&
        c.k < 2.5 &&
        h.at(q.m, () => {
          use(h, 'ti');
          for (const s of [-1, 1]) {
            const [a, b, n] = q.toe(s);
            seamAlong(h, a, b, n, Z, 0.006, Math.max(0.002, c.edge));
          }
        }));
  }
}
export { dress, members, ring };
