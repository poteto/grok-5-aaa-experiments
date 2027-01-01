import { T, rrect } from './geo.js';
import { sealRun } from './l2-frame-jamb.js';
import { top, knurl, hi, N, turn, hexY, thread, slab, rbox, cyl } from './l2-frame-kit.js';
import { H } from './l2-frame-parts.js';
import { assembly, emit, one } from './l2-frame-rec.js';
const near = (a, b) => Math.abs(a - b) < 1e-4;
function latch(h, op) {
  const k = N(h, 2, 4),
    s = N(h, 14, 28),
    kids = op.kids || [];
  for (const c of kids) {
    if (c.k === 'raw') {
      emit(h, c.C);
      continue;
    }
    ((h.m = c.m), (h.flip = c.flip), (h.remap = c.remap), (h.aoK = c.aoK), (h.ao = 1), (h.aux = 0), (h.sd = c.seed));
    const a = c.a;
    if (c.k === 'box') {
      const [mat, sx, sy, sz, x, y, z, ch] = a;
      if (mat === 'ledG') {
        emit(h, c.C);
        continue;
      }
      if (mat === 'yellow') {
        const long = sx > sz;
        rbox(
          h,
          mat,
          sx,
          sy,
          sz,
          x,
          y,
          z,
          ch,
          (f) =>
            Math.abs(f.n[1]) > 0.5
              ? long
                ? {
                    R: [0.05, f.h * 0.18, f.w - 0.05, f.h * 0.82],
                    nx: 1,
                    ny: 1,
                    d: 0.006,
                    web: 0.004,
                    rad: 0.01,
                    ao: 0.5,
                    floor: 'brass',
                  }
                : null
              : long && f.n[2] > 0.5
                ? {
                    R: [0.05, f.h * 0.22, f.w - 0.05, f.h * 0.78],
                    nx: 1,
                    ny: 1,
                    d: 0.005,
                    web: 0.004,
                    rad: 0.01,
                    ao: 0.5,
                    floor: 'brass',
                  }
                : null,
          { c: ch },
        );
        continue;
      }
      if (mat === 'mach' && sz > 0.08) {
        rbox(h, mat, sx, sy, sz, x, y, z, ch, (f) =>
          Math.abs(f.n[1]) > 0.5
            ? {
                R: [0.015, f.h * 0.2, f.w * 0.5, f.h * 0.55],
                nx: 1,
                ny: 1,
                d: 0.005,
                web: 0.004,
                rad: 0.008,
                ao: 0.5,
                floor: 'steelD',
              }
            : null,
        );
        continue;
      }
      if (mat === 'machD' && near(sx, 0.2)) {
        rbox(h, mat, sx, sy, sz, x, y, z, ch, (f) =>
          Math.abs(f.n[1]) > 0.5
            ? { R: [0.015, 0.008, f.w - 0.015, f.h - 0.008], nx: 3, ny: 1, d: 0.008, web: 0.012, rad: 0.008, ao: 0.5 }
            : null,
        );
        continue;
      }
      rbox(h, mat, sx, sy, sz, x, y, z, ch);
      continue;
    }
    if (c.k === 'cyl') {
      const [mat, r, y0, y1, seg, o = {}] = a,
        L = y1 - y0;
      if (o.exact && seg === 6) {
        (hexY(h, mat, r, y0, y1, 0, r * 0.45),
          turn(
            h,
            'chrome',
            [
              [r * 0.46, y0],
              [r * 0.46, y1 - 0.001],
              [0, y1 - 0.001],
            ],
            12,
          ),
          turn(
            h,
            'chrome',
            [
              [0, y0 + 0.001],
              [r * 0.46, y0 + 0.001],
            ],
            12,
          ));
        continue;
      }
      if (mat === 'anod') {
        const e = Math.min(0.003, L / 4);
        turn(
          h,
          mat,
          [
            [0, y0],
            [r - e, y0],
            [r, y0 + e],
            [r, y1 - e],
            [r - e, y1],
            [0, y1],
          ],
          s,
        );
        continue;
      }
      cyl(h, mat, r, y0, y1, s, o);
      continue;
    }
    if (c.k !== 29) {
      if (c.k === 44) {
        const [mat, x, y, z, w, hh, d, ch] = a;
        slab(h, mat, rrect(w, hh, 0.015, k, x, y), z, z + d, { bev: ch });
        continue;
      }
      one(h, c);
    }
  }
}
const D = {
    ...H,
    whole: new Set([...H.whole, 'latch', 'seal']),
    seal: sealRun,
    50: (h, a, op) => {
      if (!hi(h)) return !1;
      const [l, w] = a,
        w2 = op.kids?.find((c) => c.k === 47);
      if (!w2) return !1;
      const [mat, , z, d, o] = w2.a;
      H[47](h, [mat, rrect(l, w * 0.8, Math.min(0.015, w * 0.2), 3), z, d, o], op);
    },
    latch: (h, a, op) => latch(h, op),
    cyl: (h, a, op) => {
      const [mat, r, y0, y1, seg, o = {}] = a;
      if (!hi(h)) return !1;
      if (mat === 'machD' && near(r, 0.035) && near(y1 - y0, 0.08)) {
        const n = N(h, 14, 28);
        if (top(h)) {
          (turn(
            h,
            mat,
            [
              [0.016, y0],
              [r - 0.004, y0],
              [r, y0 + 0.004],
              [r, -0.025],
              [r - 0.003, -0.025],
            ],
            n,
          ),
            turn(
              h,
              mat,
              [
                [r - 0.003, 0.025],
                [r, 0.025],
                [r, y1 - 0.004],
                [r - 0.004, y1],
                [0.016, y1],
              ],
              n,
            ),
            knurl(h, mat, r, -0.025, 0.025, 0.005));
          return;
        }
        turn(
          h,
          mat,
          [
            [0.016, y0],
            [r - 0.004, y0],
            [r, y0 + 0.004],
            [r, -0.006],
            [r - 0.004, -0.003, 0.5],
            [r - 0.004, 0.003, 0.5],
            [r, 0.006],
            [r, y1 - 0.004],
            [r - 0.004, y1],
            [0.016, y1],
          ],
          n,
        );
        return;
      }
      if (mat === 'chrome' && near(r, 0.01)) {
        const L = y1 - y0;
        (thread(h, mat, r, y0, y1, N(h, 0.008, 0.005), { n: N(h, 8, 14), flat: !0 }),
          hexY(h, 'anod', r * 1.5, y0 + L * 0.25, y0 + L * 0.45, 0, r * 0.8));
        return;
      }
      return H.cyl(h, a, op);
    },
    box: (h, a, op) => {
      const [mat, sx, sy, sz, x, y, z, ch] = a;
      if (!hi(h)) return !1;
      if (mat === 'steelD' && near(sx, 0.2) && near(sy, 0.03)) {
        h.at(T(x, y, 0), () => {
          (rbox(h, mat, sx, sy, 0.008, 0, 0, 0.004, 0.002, null, { c: 0.002 }),
            rbox(h, mat, sx, 0.012, sz - 0.012, 0, 0, sz / 2, 0.002, null, { c: 0.002 }),
            rbox(h, mat, sx, sy, 0.008, 0, 0, sz - 0.004, 0.002, null, { c: 0.002 }));
        });
        return;
      }
      return H.box(h, a, op);
    },
    plate: (h, a, op) => (a[3] - a[2] > 0.2 || a[0] === 'steel' ? !1 : H.plate(h, a, op)),
  },
  door = (g, fn) =>
    assembly(g, 'door', fn, D, {
      error: [0.0015],
      size: 1.6,
      max: 8e3,
      gap: 4e3,
      film: 1,
      small: 0.15,
      longIn: !1,
      pick: (op) =>
        op.k !== 'arc' &&
        !(op.k === 'plate' && op.a[3] - op.a[2] > 0.2) &&
        !(op.k === 'box' && Math.max(op.a[1], op.a[2], op.a[3]) > 1.2) &&
        !(op.k === 'tube' && op.a[2] > 0.01),
    });
export { door };
