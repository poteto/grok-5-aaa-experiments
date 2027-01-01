import { facing } from './l2-frame-views.js';
import { xp, xd, madd, clamp, T } from './geo.js';
import { plateFace, relief, head, ss } from './l2-frame-relief.js';
import { top, hi, use, bolt, strip, rbox } from './l2-frame-kit.js';
import { H } from './l2-frame-parts.js';
import { assembly } from './l2-frame-rec.js';
const seenFace = (h, f) => facing(xp(h.m, madd(madd(f.o, f.du, f.w / 2), f.dv, f.h / 2)), xd(h.m, f.n), 0.6),
  near = (a, b) => Math.abs(a - b) < 1e-4,
  rbox2 = (x, y, hx, hy, r) => {
    const qx = Math.abs(x) - hx + r,
      qy = Math.abs(y) - hy + r;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  };
function wallBox(h, a, main) {
  const [mat, sx, sy, sz, x, y, z, ch] = a,
    seed = h.sd;
  rbox(h, mat, sx, sy, sz, x, y, z, ch, (f) =>
    f.h < 0.3 || f.n[0] * x + f.n[1] * y < 0 || !(top(h) && seenFace(h, f))
      ? null
      : ({ w, h: hh, uv, ew, eh }) =>
          h.at(T(uv[0], uv[1], 0), () => plateFace(h, mat, ew, eh, seed, Math.max(0.004, h.edge * 1.3), !0, 1.5)),
  );
}
function skinBox(h, a) {
  const [mat, sx, sy, sz, x, y, z, ch] = a,
    seed = h.sd,
    side = sx < sy,
    z0 = z - sz / 2,
    z1 = z + sz / 2,
    zA = z1 - 0.01,
    zB = z0 + 0.05,
    hw = (side ? sy : sx) / 2,
    Z2 = [z0, (zA + zB) / 2, zA - 0.1, z1],
    Q = [-hw, -hw / 3, hw / 3, hw],
    cellOf = (A, t) => {
      let i = 0;
      for (; i < A.length - 2 && t > A[i + 1];) i++;
      return i;
    };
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
    (f) => {
      if (f.h < 0.3 || f.n[0] * x + f.n[1] * y > 0) return null;
      const fine = top(h) && seenFace(h, f);
      return ({ w, h: hh, uv, ew, eh }) => {
        const ax = side ? 1 : 0;
        (h.use(mat, ew, eh, seed),
          relief(
            h,
            0,
            0,
            w,
            hh,
            fine ? Math.max(0.004, h.edge * 1.5) : 0.02,
            (u, v) => {
              const pz = f.o[2] + f.du[2] * u + f.dv[2] * v,
                pq = f.o[ax] + f.du[ax] * u + f.dv[ax] * v,
                i = cellOf(Z2, pz),
                j = cellOf(Q, pq);
              if (i > 1) return 0;
              const a0 = Z2[i] + (i ? 0.045 : 0.07),
                a1 = Z2[i + 1] - 0.03,
                b0 = Q[j] + 0.03,
                b1 = Q[j + 1] - 0.03;
              return (
                -0.006 *
                (1 -
                  ss(-0.014, 0.002, rbox2(pz - (a0 + a1) / 2, pq - (b0 + b1) / 2, (a1 - a0) / 2, (b1 - b0) / 2, 0.035)))
              );
            },
            { depth: 0.006, ao: 0.25, ou: -uv[0], ov: -uv[1] },
          ));
      };
    },
    { c: 5e-4 },
  );
}
function flangeBox(h, a, main) {
  const [mat, sx, sy, sz, x, y, z, ch] = a,
    seed = h.sd,
    horiz = sx > sy;
  rbox(h, mat, sx, sy, sz, x, y, z, ch, (f) => {
    const out = f.n[0] * x + f.n[1] * y;
    return f.n[2] > 0.5
      ? main
        ? ({ w, h: hh, uv, ew, eh }) => {
            const half = horiz ? sx / 2 - 0.09 : sy / 2,
              pitch = half / 3.2,
              mid = Math.abs(horiz ? y : x),
              P = [];
            for (let i = -3; i < 3; i++) {
              const u = (i + 0.5) * pitch,
                busy = (v) =>
                  horiz
                    ? y > 0 && (Math.abs(v) < 0.13 || Math.abs(v - 0.38) < 0.05)
                    : Math.abs(Math.abs(v) - 0.3) < 0.08 || Math.abs(v) < 0.18;
              busy(u) || busy(u - 0.06) || busy(u + 0.06) || P.push(u);
            }
            const along = (k) => (horiz ? f.o[0] + f.du[0] * k : f.o[1] + f.du[1] * k),
              across = (k) => (horiz ? f.o[1] + f.dv[1] * k : f.o[0] + f.dv[0] * k),
              c0 = Math.sign(horiz ? y : x) * (mid + 0.011),
              hl = (pitch - 0.05) / 2;
            (h.use(mat, ew, eh, seed),
              relief(
                h,
                0,
                0,
                w,
                hh,
                top(h) ? Math.max(0.002, h.edge * 0.7) : 0.008,
                (u, v) => {
                  const A = along(u),
                    C = across(v) - c0;
                  let d = 1;
                  for (let i = 0; i < P.length; i++) {
                    const q = rbox2(A - P[i], C, hl, 0.014, 0.012);
                    q < d && (d = q);
                  }
                  return -0.012 * (1 - ss(-0.006, 0.001, d));
                },
                { depth: 0.008, ao: 0.7, ou: -uv[0], ov: -uv[1] },
              ));
          }
        : null
      : Math.abs(f.n[2]) > 0.5 || out < 0.1
        ? null
        : {
            R: [0.06, 0.008, f.w - 0.06, f.h - 0.008],
            nx: Math.round((f.w - 0.12) / 0.16),
            ny: 1,
            d: 0.014,
            web: 0.02,
            rad: 0.01,
            ao: 0.4,
            floor: 'dark',
            c: 0.004,
          };
  });
}
const B = {
    ...H,
    box: (h, a, op) => {
      const [mat, sx, sy, sz, x, y, z, ch] = a;
      return mat === 'panelG'
        ? wallBox(h, a)
        : mat === 'darkG'
          ? Math.min(sx, sy) < 0.01
            ? skinBox(h, a)
            : !1
          : hi(h) && mat === 'mach' && near(sz, 0.06) && near(Math.min(sx, sy), 0.09)
            ? flangeBox(h, a, !0)
            : top(h) && (mat === 'orange' || (mat === 'yellow' && sz < 0.01) || mat === 'rubber')
              ? rbox(h, mat, sx, sy, sz + 0.001, x, y, z, 0, null, { c: Math.min(sx, sy, sz) * 0.4, m: 4 })
              : hi(h) && mat === 'yellow' && near(sx, 0.12)
                ? rbox(h, mat, sx, sy, sz, x, y, z, ch, null, { c: 0.008 })
                : H.box(h, a, op);
    },
    29: (h, a, op) => {
      if (!hi(h)) return !1;
      const [x, y, z, w, hh, o] = a;
      if (!(op.tag === 'berth' && o.floor === 'steelD'))
        return H[29](
          h,
          [x, y, z, w, hh, { ...o, d: (o.d ?? 0.006) + 0.002, floor: o.floor === 'steelD' ? 'machD' : o.floor }],
          op,
        );
    },
    pbolt: (h, [x, y, z, r]) => (hi(h) ? bolt(h, x, y, z, r * 1.3, 'machD', 'mach') : !1),
    41: (h, a, op) => {
      if (!hi(h)) return !1;
      const [mat, x, y, z, w, hh, nx, ny, d, o] = a,
        cw = w / nx,
        cv = hh / ny,
        D = d + 0.012,
        O = [
          [x - w / 2, y - hh / 2],
          [x + w / 2, y - hh / 2],
          [x + w / 2, y + hh / 2],
          [x - w / 2, y + hh / 2],
        ];
      (use(h, mat), strip(h, O, z, O, z + D, 0.8, 1));
      const hx = cw / 2 - 0.01,
        hy = cv / 2 - 0.01,
        nl = Math.hypot(hx, hy);
      if (
        (h.at(T(x - w / 2, y - hh / 2, 0), () =>
          relief(
            h,
            0,
            0,
            w,
            hh,
            top(h) ? Math.max(0.003, h.edge) : 0.01,
            (u, v) => {
              const i = Math.min(nx - 1, Math.floor(u / cw)),
                j = Math.min(ny - 1, Math.floor(v / cv)),
                px = u - (i + 0.5) * cw,
                py = v - (j + 0.5) * cv,
                q = Math.max(
                  rbox2(px, py, hx, hy, 0.025),
                  0.011 - Math.abs(px * hy - ((i + j) % 2 ? -py : py) * hx) / nl,
                );
              return -D * 0.9 * (1 - ss(top(h) ? -0.008 : -0.012, 0.001, q));
            },
            { z: z + D, depth: D, ao: 0.5 },
          ),
        ),
        use(h, 'mach'),
        top(h))
      )
        for (let i = 0; i <= nx; i++)
          for (let j = 0; j <= ny; j++)
            head(
              h,
              x - w / 2 + clamp(i * cw, 0.008, w - 0.008),
              y - hh / 2 + clamp(j * cv, 0.008, hh - 0.008),
              z + D,
              0.007,
              top(h) ? 12 : 6,
            );
    },
  },
  berth = (g, name, fn) =>
    assembly(g, name, fn, B, {
      error: [0.0015],
      size: 1.6,
      max: 2500,
      gap: 3e3,
      small: 0.1,
      film: 1.2,
      pick: (op) => !(op.k === 'box' && /^(lamp|led)/.test(op.a[0])) && op.k !== 'strap' && op.k !== 24,
    });
export { berth };
