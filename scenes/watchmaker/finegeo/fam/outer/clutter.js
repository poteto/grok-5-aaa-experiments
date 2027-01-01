import { box as coreBox, lathe as coreLathe } from '../../core/forms.js';
import { TAU, clamp, sstep, range, RY, T, mm, all, up, nth, d3 } from './lib.js';
import { read, refine, spin, rmaxOf } from './turn.js';
import { soften, plate, along, stations, sweep, rsec } from './cut.js';
import { gear, crossing, lathe, carve, vcut, bead, cove, grooves } from './machined.js';
import { pipe, cord } from './soft.js';
import { onFace, sides, frameOn, block, roundTop, seamAt, curl, leaf, quadLeaf } from './joinery.js';

export const CLUTTER = {};
const C = CLUTTER;

C['p.gear'] = (O, c, r, n = 0, th = 0, spokes = 5) => {
  const L = all(c, 'K.lathe'),
    ring = all(c, 'p.ring')[0];
  if (!ring || L.length < 2) return false;
  n = n || Math.max(12, Math.round(r * 3.2));
  th = th || Math.max(0.5, r * 0.07);
  O.use(L[0]);
  const ri = r * 0.8,
    hub = r * 0.18;
  gear(O, r, n, r * 0.08, ri, 0, th, {
    inner: true,
    ibv: 0.8,
    bv: 0.6,
    under: true,
    lvl: O.lo ? 2 : 1,
    recess: O.lo ? 0 : 0.8,
  });
  for (let i = 0; i < spokes; i++)
    O.at(RY((i * 360) / spokes), () =>
      crossing(O, hub * 0.8, ri + 1, r * 0.07, r * 0.045, 0.2, th - 0.2, 2, { bottom: true }),
    );
  lathe(
    O,
    [
      [0, 0],
      [hub, 0],
      [hub, th * 1.3 - 0.8, 0.8],
      [hub - 0.8, th * 1.3, 0.8],
      [hub * 0.6, th * 1.3, 0.4],
      [hub * 0.5, th * 1.3 - 0.8, 0, 0.7, 0.85],
      [0, th * 1.3 - 0.8, 0, 0.8],
    ],
    O.lo ? 14 : 24,
  );
  O.sub(L[1]);
  O.dev(r * 0.05);
  O.loss(0.8);
};

C['K.lathe'] = (O, c, prof, n, o = {}) => {
  const id = c.st.id,
    who = up(c),
    R = rmaxOf(prof);
  if (o.uvr) {
    coreLathe(O, prof, { n: 20, a0: o.a0, a1: o.a1, uvr: o.uvr });
    O.dev(0.8);
    return;
  }
  if (id === 0 || id === 10 || R < 1.5) return false;
  const P0 = read(
      prof.map((p) => p.slice(0, 4)),
      o.crease ?? 42,
    ),
    y0 = P0[0].y,
    yE = P0[P0.length - 1].y,
    L = yE - y0;
  const N = clamp(O.seg(R, 12, 40), 12, O.lo ? 20 : 40),
    so = { n: N, uv: o.axial === false ? 'around' : 'axial', rmax: R };
  O.dev(R * 0.05);
  O.loss(R * 0.02);
  if (who === 'c.rackTool') {
    if (id === 16) {
      const at = (t) => y0 + L * t;
      spin(O, carve(O, refine(P0, { round: 0, step: 6, kmax: 2 }), [vcut(at(0.2), 3, 1.4), vcut(at(0.28), 3, 1.4)]), {
        ...so,
        n: O.lo ? 14 : 24,
      });
      O.dev(1.5);
      return;
    }
    if (prof.length === 4 && prof[0][1] === -4) {
      const f = prof[2][0] / 1.14;
      lathe(
        O,
        [
          [f * 0.5, -4],
          [f * 1.08, -3, 0.8],
          [f * 1.12, 0, 0.6],
          [f * 1.02, 1.2, 0, 0.7, 0.85],
          [f * 1.14, 2.4, 0.8],
          [f * 1.15, 6, 0.6],
          [f * 1.05, 7.2, 0, 0.7, 0.85],
          [f * 1.16, 8.4, 0.9],
          [f * 1.14, 10, 1],
          [f * 1.1, 11],
        ],
        O.lo ? 14 : 24,
        so,
      );
      O.dev(1);
      return;
    }
    if (prof.length === 4 && prof[1][0] === 3.6) {
      lathe(
        O,
        [
          [0, 0],
          [3.6, 0.5, 0.8],
          [3.3, 12],
          [3.8, 13.5, 0.8],
          [3.2, 15, 0, 0.8],
          [3.2, yE - 20],
          [4.5, yE - 14, 0.6],
          [4.5, yE],
        ],
        O.lo ? 10 : 16,
        so,
      );
      O.dev(1);
      return;
    }
  }
  if (who === 'p.tin' && prof.length === 9) {
    const [r = 35, h = 18] = c.up.a;
    lathe(
      O,
      [
        [r - 0.5, 0, 0.4, 0.7],
        [r + 0.6, 0.8, 0.9],
        [r + 0.6, 2, 0.9],
        [r - 0.2, 2.8, 0.2, 0.8],
        [r - 0.2, h * 0.5, 0.2],
        [r - 0.8, h * 0.55, 0, 0.55, 0.7],
        [r - 0.8, h * 0.6, 0, 0.55, 0.7],
        [r + 1.4, h * 0.62, 1],
        [r + 1.4, h * 0.62 + 1.5, 1],
        [r + 0.8, h * 0.62 + 2.3, 0.5],
        [r + 0.8, h - 1.5, 0.8],
        [r + 0.2, h - 0.3, 1],
        [r - 1, h, 0.9],
        [r * 0.82, h, 0.5],
        [r * 0.78, h - 0.6, 0, 0.8],
        [0, h - 0.6],
      ],
      N,
      so,
    );
    O.dev(1.4);
    return;
  }
  if (who === 'p.bottle') {
    const [r = 22, h = 110] = c.up.a;
    if (id === 8) {
      lathe(
        O,
        [
          [r * 0.85, 0],
          [r, 2],
          [r * 1.01, 5],
          [r, 7],
          [r, h * 0.55],
          [r * 0.97, h * 0.61],
          [r * 0.86, h * 0.67],
          [r * 0.66, h * 0.72],
          [r * 0.46, h * 0.76],
          [r * 0.38, h * 0.81],
          [r * 0.37, h * 0.86],
          [r * 0.43, h * 0.88, 0.6],
          [r * 0.43, h * 0.91, 0.6],
          [r * 0.37, h * 0.93],
          [r * 0.46, h * 0.96, 0.6],
          [r * 0.46, h, 0.6],
          [r * 0.3, h],
        ],
        N,
        { ...so, crease: 50 },
      );
      O.dev(1.2);
      return;
    }
    lathe(
      O,
      [
        [r * 0.3, 0],
        [r * 0.33, 6],
        [r * 0.36, 12, 0.8],
        [r * 0.33, 14, 0.8],
        [0, 14.3],
      ],
      16,
      { ...so, crease: 60 },
    );
    return;
  }
  if (who === 'p.spool') {
    const [r = 14, h = 22] = c.up.a;
    if (id === 1) {
      lathe(
        O,
        [
          [0, 0],
          [r - 1, 0],
          [r, 1, 0.8],
          [r, 2.4, 0.8],
          [r - 1, 3.2, 0.6],
          [r * 0.5, 3.6],
          [r * 0.5, h - 3.6],
          [r - 1, h - 3.2, 0.6],
          [r, h - 2.4, 0.8],
          [r, h - 1, 0.8],
          [r - 1, h, 0.6],
          [r * 0.3, h, 0.4],
          [r * 0.22, h - 1, 0, 0.6, 0.7],
          [r * 0.22, h - 5, 0, 0.4, 0.5],
          [0, h - 5, 0, 0.4, 0.5],
        ],
        N,
        so,
      );
      O.dev(1);
      return;
    }
    const turns = Math.max(4, Math.round((h - 9) / (O.lo ? 3.6 : 2.4))),
      W = [[r * 0.8, 4.5]];
    for (let i = 0; i < turns; i++) {
      const a = 4.5 + ((h - 9) * i) / turns,
        s = (h - 9) / turns,
        q = r * 0.86 - r * 0.06 * ((i + 0.5 - turns / 2) / (turns / 2)) ** 2;
      W.push([q, a + s * 0.5, 0.2, 1, 1.12], [q - 0.6, a + s, 0, 0.9, 1.02]);
    }
    W.push([r * 0.8, h - 4.5]);
    lathe(O, W, O.lo ? 16 : 28, { ...so, n: O.lo ? 16 : 28, crease: 80 });
    O.dev(0.6);
    lathe(
      O,
      [
        [r * 0.5, 3.5],
        [r * 0.8, 4.6],
      ],
      16,
      so,
    );
    lathe(
      O,
      [
        [r * 0.8, h - 4.6],
        [r * 0.5, h - 3.5],
      ],
      16,
      so,
    );
    return;
  }
  if (who === 'c.hank') {
    const rr = (Math.max(...prof.map((p) => p[1])) - Math.min(...prof.map((p) => p[1]))) / 2,
      rc = (Math.max(...prof.map((p) => p[0])) + Math.min(...prof.map((p) => p[0]))) / 2;
    cord(
      O,
      range(21, (i) => {
        const a = (i / 20) * TAU;
        return [Math.cos(a) * rc, 0, Math.sin(a) * rc];
      }),
      rr,
      { most: 60 },
    );
    return;
  }
  if (who === 'c.toolRail' && prof.length === 5) {
    lathe(
      O,
      [
        [8, 0, 0.5],
        [8, 3, 0.8],
        [6, 5, 0.3, 0.8],
        [5, yE - 12],
        [6, yE - 10, 0.5],
        [8.2, yE - 7, 0.9],
        [8.4, yE - 4, 0.9],
        [7, yE - 1.2, 0.8],
        [4, yE],
        [0, yE + 0.3],
      ],
      O.lo ? 12 : 20,
      { ...so, crease: 50 },
    );
    O.dev(1.5);
    return;
  }
  const cuts = id === 2 || id === 17 ? grooves(clamp(R * 0.1, 0.4, 1.2), clamp(R * 0.3, 1.2, 3), 8) : null;
  spin(
    O,
    refine(P0, {
      round: clamp(R * 0.1, 0.3, 1.2),
      step: clamp(R * 0.4, 2, 8),
      fk: O.lo ? 1 : 2,
      kmax: 3,
      cuts,
      ck: 0.85,
    }),
    { ...so, n: Math.min(N, R < 8 ? 16 : 40) },
  );
};

C['K.tube'] = (O, c, pts, r, n = 8, o = {}) => {
  const who = up(c),
    id = c.st.id;
  if (who === 'c.rackTool' && o.sec) {
    const kind = c.up.a[0],
      w = Math.abs(o.sec[1][0]) * 2,
      h = Math.abs(o.sec[2][1]) * 2;
    const st = pts.map((p, i) => {
      const s = r(i / (pts.length - 1));
      return { p, w: w * s, h: kind === 'chisel' && i < 2 ? h * (i ? 0.8 : 0.25) : h * s };
    });
    if (kind === 'file' && !O.lo) {
      const L = pts[pts.length - 1][1],
        at = [];
      for (let s = 0; s < L * 0.85; s += 4) at.push(s, s + 3);
      at.push(L * 0.9, L);
      const S = stations(st, () => at);
      S.forEach((s) => (s.cut = true));
      sweep(
        O,
        S,
        (s, i) => {
          const d = s.s < L * 0.85 && i % 2 ? 0.5 : 0,
            a = s.w / 2 - d,
            b = s.h / 2 - d,
            k = d ? 0.85 : 1.08;
          return [
            [a, -b, 1, 0.3, 1, k],
            [a, b, 1, 0.5, 1, k],
            [-a, b, 1, 0.5, 1, k],
            [-a, -b, 1, 0.3, 1, k],
          ];
        },
        { up: o.up },
      );
    } else
      sweep(
        O,
        stations(st, () => {
          let a = 0;
          return [0, ...pts.slice(1).map((p, i) => (a += d3(p, pts[i])))];
        }),
        (s) => rsec(s.w / 2, s.h / 2, 0.8, 1),
        { up: o.up },
      );
    O.dev(0.8);
    return;
  }
  if (o.sec) return false;
  const R = typeof r === 'number' ? r : r(0.5);
  if (id === 12) {
    const k = O.lo ? 6 : 10,
      S = along(pts, 80 / (k * 3), 60);
    pipe(O, pts, r, {
      S,
      n: O.lo ? 8 : 12,
      mod: (t) => {
        const g = t > 0.15 && t < 0.9 && (t * k) % 1 < 0.34;
        return [g ? 0.94 : 1, g ? 0.85 : 1, 0];
      },
    });
    O.dev(0.6);
    return;
  }
  if (who === 'c.hank') {
    pipe(O, pts, r * 0.9, { n: O.lo ? 5 : 7, step: O.lo ? 12 : 7, max: O.lo ? 40 : 70, caps: false });
    O.dev(0.8);
    return;
  }
  pipe(O, pts, r, { n: O.lo ? 8 : 12, step: 5, max: 40 });
  O.dev(R * 0.3);
};

C['K.extrude'] = (O, c, poly, h, bev = 0, o = {}) => {
  const y0 = o.y0 || 0,
    b = Math.max(bev, 0.6) * 1.2;
  plate(O, soften(poly, { rad: 1.5, step: 4, k: 2 }), y0, y0 + h, {
    ch: b,
    k: 3,
    both: o.both,
    bottom: o.bottom !== false,
    swap: o.swap,
    flat: c.st.id === 2,
  });
  O.dev(b * 0.5);
  O.loss(0.4);
};

C['K.box'] = (O, c, cx, cy, cz, sx, sy, sz, bev = 1, o = {}) => {
  const id = c.st.id,
    who = up(c);
  if (id === 0) return false;
  const B = [cx - sx / 2, cz - sz / 2, cx + sx / 2, cz + sz / 2],
    y0 = cy - sy / 2,
    y1 = cy + sy / 2;
  const uvw = (x, y, z) => [x - cx, y - cy + (z - cz) + 335];
  if (who === 'p.cardBox') {
    const lid = nth(c) === 1;
    O.uv(uvw, () => {
      const g = clamp(sy * 0.25, 2.5, 4);
      if (lid)
        block(
          O,
          B,
          [
            [1.6, y0, 0.2, 0.7, 0.85],
            [-1.2, y0 + 0.8, 0.5],
            [-1.2, y0 + g, 0.5],
            [0, y0 + g + 1.2, 0.2, 0.9, 0.96],
            ...roundTop(O, y1, 1.8, 0, 0.4),
          ],
          { r: 3 },
        );
      else
        block(
          O,
          B,
          [
            [0.6, y0, 0.2, 0.8],
            [0, y0 + 1, 0.4, 0.9],
            [0, y0 + sy * 0.7, 0.2],
            [0.8, y0 + sy * 0.8, 0, 0.7, 0.85],
            [0.8, y1, 0, 0.7, 0.85],
          ],
          { r: 2.5, top: false },
        );
    });
    if (!lid) {
      const H = sy * 0.8;
      for (const s of sides(B, y0, y0 + H))
        O.at(s.M, () => {
          if (s.k !== '+z') frameOn(O, s.hw - 9, s.hh - 4, 2.4, 1.3);
          for (const q of [-1, 1])
            O.at(T(q * (s.hw - 3.5), 0, 0), () =>
              block(
                O,
                [-2.5, -s.hh, 2.5, s.hh],
                [
                  [0, -0.2, 0.2],
                  [0, 0.8, 0.4],
                  [0.8, 1.4, 0.4],
                ],
                { r: 0.5 },
              ),
            );
        });
    }
    O.dev(2);
    O.loss(0.6);
    return;
  }
  if (who === 'c.toolRail' && id === 1) {
    if (sx > 400 && sz > 60) {
      coreBox(O, cx, cy + 3, cz, sx, sy - 6, sz, 5, { seg: O.lo ? 1 : 3 });
      coreBox(O, cx, y0 + 4, cz - 3, sx - 12, 8, sz - 6, 3, { seg: O.lo ? 1 : 2, skip: '+y' });
      O.dev(4);
      O.loss(1);
      return;
    }
    if (sx > 400 && sz < 25 && sy > 40) {
      coreBox(O, cx, cy, cz, sx, sy, sz, bev, { seg: O.lo ? 1 : 2, skip: '-z' });
      const k = 3,
        pw = sx / k;
      for (let i = 0; i < k; i++)
        O.at(onFace([cx + (i - 1) * pw, cy, cz + sz / 2], [0, 0, 1], [1, 0, 0]), () =>
          O.uv(
            (x, y, z) => [x, z + y],
            () => frameOn(O, pw / 2 - 8, sy / 2 - 8, 5, 3, { field: 1.5 }),
          ),
        );
      O.dev(3);
      O.loss(1);
      return;
    }
    if (sx > 200 && sy < 40) {
      O.uv(uvw, () =>
        block(
          O,
          B,
          [
            [1, y0, 0.5, 0.85],
            [0, y0 + 1.5, 0.8],
            ...(sy > 20 ? seamAt(cy, 1.5, 3.5) : []),
            ...roundTop(O, y1, Math.min(bev * 1.3, sy * 0.3)),
          ],
          { r: 2, bottom: true },
        ),
      );
      if (sz < 12 && sy > 20)
        for (let i = 0; i < 3; i++)
          O.at(onFace([cx + (i - 1) * (sx / 3), cy, cz + sz / 2], [0, 0, 1], [1, 0, 0]), () =>
            frameOn(O, sx / 6 - 6, sy / 2 - 6, 3, 2),
          );
      O.dev(1.5);
      O.loss(0.5);
      return;
    }
  }
  coreBox(O, cx, cy, cz, sx, sy, sz, bev * 1.2, { ...o, seg: O.lo ? 1 : 3 });
  O.dev(bev * 0.4);
};

C['K.face'] = (O, c, p0, p1, p2, p3, o = {}) => {
  if (up(c) !== 'p.printQuad' || up(c.up) !== 'p.cardBox' || !o.uv) return false;
  const w = d3(p0, p1),
    top = w > 65 && d3(p0, p3) > 45;
  const lift = curl(w, top ? 3 : 2.5, { corner: [1, 0], corner2: [0, 1], reach: top ? 0.25 : 0.4, second: 0, edge: 0 });
  quadLeaf(O, O.lo ? 5 : 8, O.lo ? 4 : 6, [p0, p1, p2, p3], o.uv, lift, { n: o.n, th: 0 });
  O.dev(1.5);
  O.loss(0.4);
};

C['K.grid'] = (O, c, nu, nv, f, o = {}) => {
  if (up(c) !== 'c.hung') return false;
  const w = c.up.a[1],
    h = c.up.a[2];
  const lift = curl(w, 10, { corner: [0, 1], corner2: [1, 1], second: 0.6, edge: 0.2 });
  leaf(
    O,
    O.lo ? 12 : 20,
    O.lo ? 14 : 24,
    (u, v) => {
      const p = f(u, v);
      return [p[0], p[1], p[2] + lift(u, v) * sstep(0.2, 0.6, v)];
    },
    { uvr: o.uvr, flip: o.flip, th: 0, su: w, sv: h },
  );
  O.dev(5);
  O.loss(1);
};

export function settle(O, c, n0, m0) {
  const S = O.src,
    D = O.b,
    tris = O.trisOf(c);
  const mean = (B, list, n) => {
    let w = 0,
      v = 0,
      tot = 0;
    const P = B.P,
      step = Math.max(1, Math.floor(n / 300));
    for (let q = 0; q < n; q += step) {
      const t = list(q),
        i = B.I[t] * 3,
        j = B.I[t + 1] * 3,
        k = B.I[t + 2] * 3;
      const ux = P[j] - P[i],
        uy = P[j + 1] - P[i + 1],
        uz = P[k] - P[i + 2],
        vx = P[k] - P[i],
        vy = P[k + 1] - P[i + 1],
        vz = P[k + 2] - P[i + 2];
      const A = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 3;
      tot += A * 3;
      for (let e = 0; e < 3; e++) {
        const x = B.I[t + e] * 4;
        w += B.W[x] * A;
        v += B.W[x + 1] * A;
      }
    }
    return tot ? [w / tot, v / tot] : [0, 0];
  };
  const a = (c.__mean ||= mean(S, (q) => tris[q], tris.length)),
    b = mean(D, (q) => m0 + q * 3, (D.m - m0) / 3);
  const kw = b[0] > 1e-3 ? clamp((a[0] + 0.04) / b[0], 0.3, 1.8) : 1,
    dw = b[0] > 1e-3 ? 0 : a[0] * 0.7,
    dc = c.st.cav || 0;
  const kc = b[1] - dc > 1e-3 ? clamp((a[1] - dc + 0.03) / (b[1] - dc), 0.2, 1) : 1;
  for (let i = n0; i < D.n; i++) {
    D.W[i * 4] = clamp(D.W[i * 4] * kw + dw);
    D.W[i * 4 + 1] = dc + (D.W[i * 4 + 1] - dc) * kc;
  }
}

export function mend(ctx, b, q) {
  let fixed = false;
  for (let i = 1; i < q.places.length; i++) {
    const p = q.places[i],
      o = q.places[i - 1];
    if (p.cap === o.cap && p.n0 < o.n1) {
      const n = p.n1 - p.n0;
      p.n0 = o.n1;
      p.n1 = o.n1 + n;
      fixed = true;
    }
  }
  if (!fixed) return;
  for (const p of q.places) {
    const s = ctx.rec.info.get(p.src);
    if (!s) continue;
    for (let k = 0; k < p.n1 - p.n0 && p.n0 + k < b.n; k++) {
      const v = p.n0 + k,
        own = k < s.own.length ? s.own[k] : -1;
      q.own[v] = own;
      for (let e = 0; e < 4; e++) q.W[v * 4 + e] = own >= 0 ? s.W[k * 4 + e] : b.W[v * 4 + e];
      q.Y[v] = b.P[v * 3 + 1];
    }
  }
}

export function shadeRail(O, n0, off) {
  const { P, N, C: K } = O.b,
    hw = 265,
    y1 = 30;
  for (let i = n0; i < O.b.n; i++) {
    const x = P[i * 3] - off[0],
      y = P[i * 3 + 1] - off[1],
      z = P[i * 3 + 2] - off[2];
    let o = 0.7 + 0.3 * sstep(0, 60, z);
    if (y < y1 + 1) o *= 0.65 + 0.35 * sstep(0, 80, y1 - y);
    if (y < -60 && x < 11 && x > -hw + 20) o *= 0.7 + 0.3 * sstep(0, 50, -62 - y);
    if (y > y1 + 19) o *= 0.7 + 0.3 * sstep(0, 25, y - y1 - 20);
    if (N[i * 3 + 1] < -0.5) o *= 0.7;
    o *= 0.8 + 0.2 * sstep(0, 60, hw - Math.abs(x) - 10 + (y > y1 ? 100 : 0));
    K[i * 4 + 3] = Math.min(1, K[i * 4 + 3] * o * 1.08);
    for (let j = 0; j < 3; j++) K[i * 4 + j] *= (0.7 + 0.3 * o) * 1.05;
  }
}
