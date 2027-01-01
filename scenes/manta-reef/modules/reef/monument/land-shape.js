import { Rng, clamp, mix, sstep } from '../corals/util.js';
import { faceAt, faceNear, LENGTH, flankAt, flankNear, FLANK_LENGTH } from './great.js';
import { groundAt } from './ground.js';
import { storey, spur, world } from './land-field.js';
import { SOUTH_RANKS, southRoof } from './land-south.js';

export const BUTTRESSES = [
  { s: 10, nose: 0.0, w: 6.0, top: 3.0, turn: 0.2, kind: 'steps' },
  { s: 25, nose: 1.0, w: 5.5, top: 5.0, turn: 0.3, kind: 'sheer' },
  { s: 39, nose: 1.3, w: 5.5, top: 6.0, turn: 0.5, kind: 'steps' },
  { s: 48.5, nose: -0.6, w: 4.4, top: 6.5, turn: 0.6, kind: 'sheer' },
  { s: 60, nose: 1.4, w: 6.0, top: 7.1, turn: 0.5, kind: 'summit' },
  { s: 75, nose: 1.4, w: 4.5, top: 2.6, turn: 0.35, kind: 'steps' },
  { s: 88, nose: -2.5, w: 5.5, top: 4.8, turn: 0.3, kind: 'brow' },
  { s: 99, nose: 0.5, w: 5, top: 2.0, turn: 0.2, kind: 'steps' },
];
export const FLANK_BUTTRESSES = [
  { s: 8, nose: 0.5, w: 5, top: -5, turn: 0.2, kind: 'steps' },
  { s: 21, nose: 1.0, w: 5, top: -1, turn: 0.4, kind: 'steps' },
  { s: 33, nose: 1.3, w: 4.5, top: 2.0, turn: 0.7, kind: 'steps' },
  { s: 46, nose: 0.4, w: 5, top: 3.2, turn: 0.8, kind: 'brow' },
  { s: 59, nose: 1.4, w: 4.5, top: 3.4, turn: 0.7, kind: 'steps' },
  { s: 72, nose: 1.4, w: 5, top: 2.2, turn: 0.6, kind: 'sheer' },
  { s: 82, nose: 0.5, w: 4.5, top: 0.0, turn: 0.6, kind: 'steps' },
];

function wall({ at, near, length, list, seed, side, spine, len, sea, extra, dip = 1.8 }) {
  const r = new Rng(seed),
    L = [],
    R = (a, b) => r.range(a, b),
    r2 = new Rng(seed + 991);
  const add = (...q) => {
    const m = storey(...q);
    L.push(m);
    return m;
  };
  const frame = (s, nose, turn) => {
    const f = at(s, nose),
      ang = Math.atan2(f.nz, f.nx) + turn * side,
      c = Math.cos(ang),
      sn = Math.sin(ang);
    return { ang, P: (back, sd = 0) => [f.x - c * back - sn * sd * side, f.z - sn * back + c * sd * side] };
  };
  const gAt = (p) => groundAt(p[0], p[1]);
  for (let s = 3; s < length; s += 6) {
    const f = at(s, -spine),
      ang = Math.atan2(f.tz, f.tx);
    let wsum = 0,
      tsum = 0,
      gap = 99;
    for (const B of list) {
      const e = Math.abs(B.s + 3 - s),
        w = Math.exp(-(e * e) / 50) + 1e-6 / (1 + e);
      wsum += w;
      tsum += w * B.top;
      gap = Math.min(gap, e);
    }
    const top = tsum / (wsum || 1) - 1.6 - dip * sstep(2, 6, gap) + R(-0.7, 0.7);
    add(f.x, f.z, ang + r.sym(0.2), 6, 4.5, gAt([f.x, f.z]) - 2, top, {
      o0: 2.5,
      o1: 0,
      pw: 1.8,
      dome: 1.5,
      irr: 1.8,
      k: 1.5,
      tu: r.sym(0.15),
      bev: 0.7,
    });
  }
  for (let s = 5; s < length - 2; s += 8) {
    const f = at(s, -spine + 6),
      g = gAt([f.x, f.z]);
    add(f.x, f.z, Math.atan2(f.tz, f.tx), 6, 4.5, g - 2, g + R(1.5, 3.5), {
      o0: 3,
      o1: -0.5,
      pw: 1,
      dome: 1.2,
      irr: 1.5,
      k: 1.5,
      bev: 1,
      bed: 0.2,
    });
  }
  const teeth = (F, back, sd, y, n, spread, big = 1) => {
    for (let i = 0; i < n; i++) {
      const p = F.P(back + r.sym(spread), sd + r.sym(spread)),
        q = R(1.0, 2.0) * big,
        up = (i === 0 ? R(1.2, 1.8) : R(0.3, 1.1)) * big;
      add(p[0], p[1], F.ang + r.sym(1), q * 1.5, q * 0.9, y - 3, Math.min(sea - 0.9, y + 1.3, y + up), {
        o0: 1.0,
        o1: -0.2,
        dome: 0.35,
        irr: 0.5,
        k: 0.4,
        bev: 0.25,
        rc: q * 0.35,
        tu: r.sym(0.35),
        tv: r2.sym(0.25),
        bed: 0,
        root: false,
        small: true,
      });
    }
  };
  const ribs = (F, back, w, y0, y1, n) => {
    for (let i = 0; i < n; i++) {
      const p = F.P(back + R(0.3, 1.5), mix(-w, w, (i + R(0.2, 0.8)) / n) * 0.8),
        q = R(0.8, 1.5);
      add(p[0], p[1], F.ang + r.sym(0.4), q * 1.6, q, y0, mix(y0, y1, R(0.6, 1)), {
        o0: 1.4,
        o1: -0.3,
        pw: 1.4,
        dome: 0.45,
        irr: 0.45,
        k: 0.4,
        bev: 0.3,
        rc: q * 0.4,
        tu: r2.sym(0.3),
        bed: 0.4,
        small: true,
      });
    }
  };
  const grow = (F, back, w, ya, yb, n) => {
    for (let i = 0; i < n; i++) {
      const t = R(-1.6, 1.6),
        q = clamp(1.1 * Math.exp(r.gauss() * 0.45), 0.6, 2.2),
        y = R(ya, yb);
      const bk = back + w * (1 - Math.cos(t)) + (Math.abs(t) > 1.2 ? R(0, 4) : 0),
        sd = Math.sin(t) * w;
      const p = F.P(bk + q * 0.4, sd * 0.92),
        a = F.ang + t * side;
      if (r.chance(0.5))
        add(p[0], p[1], a, q * 1.1, q * 1.4, y - q * 1.6, y, {
          root: false,
          o0: -q * 0.5,
          o1: 0.2,
          wedge: 0.6,
          dome: 0.25,
          bev: 0.25,
          k: 0.35,
          irr: 0.3,
          bed: 0,
          small: true,
          tu: r.sym(0.12),
        });
      else {
        const tw = r2.sym(0.5),
          tilt = r2.sym(0.35);
        add(p[0], p[1], a + tw, q * 0.95, q * 1.15, y - q * 2.6, y + q * 0.2, {
          root: false,
          o0: -q * 0.35,
          o1: 0,
          du: -q * 0.8,
          dome: q * 0.25,
          bev: 0.25,
          k: 0.35,
          irr: 0.4,
          bed: 0.5,
          small: true,
          rc: q * 0.4,
          tu: -0.15 + tilt * 0.5,
          tv: tilt,
        });
        const sg = r2.chance(0.5) ? 1 : -1,
          e = q * r2.range(0.45, 0.65),
          ox = -Math.sin(a) * q * 0.9 * sg,
          oz = Math.cos(a) * q * 0.9 * sg;
        add(p[0] + ox, p[1] + oz, a + tw + sg * 0.6, e, e * 1.2, y - q * 2.4, y - q * r2.range(0.4, 0.9), {
          root: false,
          o0: -e * 0.3,
          o1: 0,
          du: -e * 0.8,
          dome: e * 0.2,
          bev: 0.2,
          k: 0.3,
          irr: 0.25,
          bed: 0,
          small: true,
          rc: e * 0.4,
          tv: -tilt,
        });
      }
    }
  };
  for (const B of list) {
    const F = frame(B.s, B.nose, B.turn),
      g = gAt(F.P(2)),
      y0 = Math.min(g, -12) - 2,
      w = B.w,
      top = B.top,
      H = top - g,
      sc = clamp(H / 18, 0.5, 1.1);
    const put = (back, sd, a, b, ya, yb, o) => {
      const p = F.P(back, sd);
      return add(p[0], p[1], F.ang + (o.rot || 0) * side, a, b, ya, yb, {
        ...o,
        dv: (o.dv || 0) * side,
        tv: (o.tv || 0) * side,
      });
    };
    if (B.kind === 'steps') {
      put(len, 2.2, len, w * 1.15, y0, g + H * 0.5, {
        o0: 2.4,
        o1: 0,
        pw: 2.2,
        dome: 0.4,
        lip: 0.7,
        tu: -0.05,
        bev: 0.35,
        rc: w * 0.5,
      });
      put(len + 1.8, 0.6, len, w * 1.05, y0, g + H * 0.78, {
        o0: 0.8,
        o1: 0,
        pw: 1.5,
        dome: 0.4,
        lip: 0.8,
        tv: 0.06,
        bev: 0.35,
        rc: w * 0.5,
        rot: 0.1,
      });
      put(len + 3.4, -1.2, len, w * 0.9, y0, top - 0.2, {
        o0: 0.8,
        o1: 0,
        dome: 0.8,
        tu: -0.08,
        tv: -0.1,
        rc: w * 0.5,
      });
      ribs(F, 0.8, w, y0, g + H * 0.5, 3);
      grow(F, 0.5, w, g + 2, g + H * 0.5, 6);
      grow(F, 2.5, w * 0.95, g + H * 0.55, top - 1.5, 6);
      teeth(F, 6.5, -1, top - 0.5, 3, 2.4);
    } else if (B.kind === 'sheer') {
      put(len + 0.5, 0, len, w, y0, top - 0.3, {
        o0: 1.2,
        o1: 0.3,
        pw: 4,
        du: -1.2,
        dome: 0.8,
        rc: w * 0.55,
        tu: -0.08,
        tv: 0.06,
        bed: 0.6,
        bev: 0.4,
        irr: 1.1,
      });
      put(len + 2.5, w * 1.1, len * 0.8, w * 0.7, y0, g + H * 0.6, { o0: 1.5, pw: 2, lip: 0.6, rc: 1.2 });
      put(len + 1, 0, len, w * 1.1, y0, g + H * 0.25, { o0: 2.5, pw: 1.5, lip: 0.4 });
      put(len + 0.2, -0.5, len, w * 0.8, top - 7 * sc, top - 4 * sc, {
        root: false,
        o0: -1,
        o1: 1.0,
        du: -1.5,
        wedge: 0.5,
        dome: 0.3,
        bev: 0.3,
      });
      ribs(F, 1.4, w, y0, top - 6 * sc, 2);
      grow(F, 0.6, w, g + 3, top - 1.5, 13);
      put(len + 1.5, -w * 0.9, len * 0.8, w * 0.6, y0, g + H * 0.72, { o0: 1.2, pw: 2, lip: 0.6, rc: 1.2 });
      teeth(F, 4, 0, top - 0.5, 3, 2);
    } else if (B.kind === 'brow') {
      put(len + 3, 0, len, w * 0.9, y0, top - 2, { o0: 2.0, o1: 0, pw: 2.5, dome: 0.8 });
      put(len + 0.5, 0.3, len + 0.5, w * 1.15, top - 6 * sc, top - 0.3, {
        root: false,
        o0: -1.2,
        o1: 0.3,
        du: -2.5,
        wedge: 0.45,
        dome: 1.0,
        bev: 0.6,
        k: 0.8,
        tu: 0.06,
      });
      put(len + 1.5, w * 0.8, len, w * 0.6, y0, g + H * 0.35, { o0: 2, pw: 2, lip: 0.5 });
      grow(F, 3, w * 0.9, g + 2, top - 6 * sc, 5);
      grow(F, 0.3, w * 1.1, top - 3 * sc, top - 1, 5);
      teeth(F, 4, 0, top - 0.5, 3, 1.8);
    } else if (B.kind === 'summit') {
      put(len + 5.5, 1.5, len, w * 1.0, y0, top - 1.5, {
        o0: 3,
        o1: 0,
        pw: 3,
        dome: 1.0,
        rc: w * 0.5,
        bed: 0.4,
        irr: 1.2,
      });
      put(len + 2, -1.0, len + 2, w * 1.15, top - 9.5, top - 0.9, {
        root: false,
        o0: -1.2,
        o1: 0.2,
        pw: 0.7,
        du: -5,
        dv: 1.5,
        wedge: 0.6,
        dome: 1.0,
        bev: 0.5,
        k: 1.2,
        tu: 0.03,
        tv: 0.05,
        irr: 1.2,
        bed: 0.6,
        rc: w * 0.6,
      });
      put(8, 1.0, 5.5, w * 0.8, top - 5, top, {
        root: false,
        o0: 1.5,
        o1: -0.3,
        dome: 1.0,
        tu: -0.1,
        tv: 0.06,
        k: 0.8,
      });
      teeth(F, 6, 0.5, top - 0.8, 5, 3.2, 1.1);
      put(len + 2.2, 2.5, len, w * 0.6, top - 12.5, top - 9.5, {
        root: false,
        o0: -1,
        o1: 0.5,
        du: -2,
        wedge: 0.5,
        dome: 0.3,
        bev: 0.35,
      });
      put(len + 2.5, w * 1.0, len, w * 0.55, y0, g + H * 0.42, { o0: 2, pw: 2, lip: 0.7, dome: 0.5, bev: 0.4 });
      put(len + 2.0, 0, len, w * 1.0, y0, g + H * 0.18, { o0: 3, pw: 1.5, lip: 0.5, dome: 0.6 });
      ribs(F, 6, w, y0, top - 8, 4);
      grow(F, 5.5, w, g + 4, top - 9, 8);
      grow(F, 0.5, w * 1.1, top - 4, top - 1.5, 8);
      put(6, -2.5, 4.5, w * 0.6, g + 3, top - 9.5, {
        cut: true,
        o0: 0.8,
        o1: -0.5,
        dome: 1.5,
        k: 0.8,
        bev: 1.2,
        irr: 0.6,
        bed: 0,
      });
      put(6, w * 0.7, 6, 1.2, g + H * 0.5, top + 3, {
        cut: true,
        o0: -0.5,
        o1: 0.7,
        rot: 0.6,
        k: 0.4,
        irr: 0.3,
        bed: 0,
        dome: 0,
      });
    }
    if (B.kind !== 'summit') {
      const p = F.P(4, r.sym(1.2)),
        gg = gAt(p);
      add(p[0], p[1], F.ang + r.sym(0.4), 5, R(0.9, 1.3), mix(gg, B.top, 0.4), B.top + 4, {
        cut: true,
        o0: -0.6,
        o1: 0.5,
        k: 0.4,
        irr: 0.3,
        bed: 0,
        dome: 0,
        dv: r.sym(1),
      });
    }
  }
  for (let i = 0; i < length * 0.45; i++) {
    const s = R(5, length - 3),
      f = at(s, R(-6, 2.5)),
      g = gAt([f.x, f.z]),
      q = clamp(0.9 * Math.exp(r.gauss() * 0.45), 0.5, 2.2);
    add(f.x, f.z, R(0, 6.3), q * 1.3, q, g - 2, g + q * R(0.6, 1.1), {
      o0: 0.4,
      o1: -0.1,
      rc: q * 0.4,
      dome: 0.3,
      tu: r.sym(0.35),
      tv: r.sym(0.25),
      irr: 0.25,
      k: 0.3,
      bev: 0.25,
      bed: 0,
      small: true,
    });
  }
  if (extra) extra(add, r);
  return world(L, {
    sea,
    limit: (x, z) => {
      const q = near(x, z);
      return q.s <= 0.01 && side < 0 && x > 24 ? -99 : q.d - 1.3;
    },
  });
}

const CACHE = {};
export function headland(sea = 8) {
  return (
    CACHE.w ||
    (CACHE.w = wall({
      at: faceAt,
      near: faceNear,
      length: LENGTH,
      list: BUTTRESSES,
      seed: 2024,
      side: 1,
      spine: 12.5,
      len: 7.5,
      sea,
    }))
  );
}
export function flank(sea = 8) {
  return (
    CACHE.e ||
    (CACHE.e = wall({
      at: flankAt,
      near: flankNear,
      length: FLANK_LENGTH,
      list: FLANK_BUTTRESSES,
      seed: 977,
      side: -1,
      spine: 10,
      len: 6,
      sea,
      dip: 3,
      extra: (add, r) => {
        for (let i = 0; i < 3; i++) {
          const x = 29 + i * 1.5,
            z = 20 + i * 7,
            g = groundAt(x, z);
          add(x, z, 1.4, 5, 4, g - 2, Math.max(g + 2, -8.5 - i * 0.8), {
            o0: 2.5,
            pw: 1.5,
            dome: 1.2,
            irr: 1.5,
            k: 1.2,
            free: true,
          });
        }
      },
    }))
  );
}

export const RANKS = [
  { x: -13, z: -60, r: 4.5, top: 2.0, ang: 2.2, kind: 'brow' },
  { x: -10, z: -74, r: 5, top: 0.5, ang: 2.4, kind: 'steps' },
  {
    low: true,
    x: 4,
    z: -24,
    r: 10,
    top: -10,
    heads: [
      [-4.5, -19.5, 2.0, -11.2, 0.3, 1.6],
      [11, -21, 2.2, -10.2, 2.8, 1.6],
      [12, -31, 2.2, -9.8, 2.9, 1.7],
      [-2, -33.5, 1.8, -10.4, 0.2, 1.4],
    ],
  },
  {
    low: true,
    x: 3,
    z: -48,
    r: 10,
    top: -10,
    heads: [
      [-1, -39, 2.2, -10.4, 0.3, 1.6],
      [11, -41, 2.4, -9.8, 2.8, 1.6],
      [9.5, -51, 2.3, -10.2, 2.9, 1.6],
      [-4, -52, 2.4, -10, 0.3, 1.6],
      [5.5, -61, 2.3, -11, 2.9, 1.6],
      [-5, -61, 2.3, -10.8, 0.4, 1.5],
    ],
  },
  {
    x: 4,
    z: -56,
    r: 8,
    top: -6.5,
    cell: 0.5,
    budget: 1.5e5,
    ceil: -5.6,
    rough: 1.1,
    spurs: [
      {
        pts: [
          [10.5, -45.5, -8.6, 1.8],
          [8, -46.3, -8.7, 1.6],
          [6.2, -47.5, -9.6, 1.3],
          [5.2, -48.5, -12.5, 1.0],
        ],
        o: { batter: 0.25, foot: 0.8, footY: -11, dome: 0.4, bev: 0.5, jag: 0.35, end: 0.7 },
      },
      {
        pts: [
          [-3, -51, -7.6, 1.8],
          [-0.2, -52, -7.9, 1.6],
          [1.8, -53.3, -8.8, 1.3],
          [3.0, -54.3, -12, 1.0],
        ],
        o: { batter: 0.25, foot: 0.8, footY: -11, dome: 0.4, bev: 0.5, jag: 0.3, end: 0.7 },
      },
      {
        pts: [
          [9, -57, -7.0, 2.0],
          [6.4, -58, -7.3, 1.7],
          [4.6, -59.5, -8.2, 1.4],
          [3.6, -60.5, -12, 1.1],
        ],
        o: { batter: 0.25, foot: 0.8, footY: -11, dome: 0.4, bev: 0.5, jag: 0.3, end: 0.7 },
      },
      {
        pts: [
          [-1, -66, -6.9, 2.0],
          [1.6, -67, -7.2, 1.7],
          [3.2, -68.5, -8.1, 1.4],
          [4.2, -69.5, -12, 1.1],
        ],
        o: { batter: 0.25, foot: 0.8, footY: -11, dome: 0.4, bev: 0.5, jag: 0.25, end: 0.7 },
      },
    ],
  },
  {
    x: -6,
    z: -53,
    r: 8,
    top: 3,
    cell: 0.5,
    budget: 2.6e5,
    rough: 1.2,
    spurs: [
      {
        pts: [
          [-19, -51, 2.6, 4],
          [-12, -50.5, 3.2, 3.2],
          [-9, -50.5, 3.3, 2.8],
          [-7, -51.3, 2.6, 2.6],
          [-5, -52.5, 1.4, 2.4],
          [-3.2, -53.7, 0.0, 2.2],
          [-1.7, -54.8, -1.6, 2.0],
          [-0.6, -55.7, -3.4, 1.8],
          [0.0, -56.5, -5.8, 1.6],
          [0.2, -57.1, -10, 1.5],
        ],
        o: { batter: 0.12, foot: 1.2, dome: 0.7, jag: 0.25, end: 0.3, bed: 0.7 },
        ribs: 4,
        from: 0.4,
      },
    ],
  },
  {
    x: 10,
    z: -64,
    r: 7,
    top: 2,
    cell: 0.55,
    budget: 1.0e5,
    rough: 1.0,
    spurs: [
      {
        pts: [
          [15.3, -62, -0.2, 3.0],
          [11.3, -62.5, -0.3, 2.8],
          [9.3, -63.2, -0.9, 2.5],
          [7.9, -63.9, -1.9, 2.2],
          [6.9, -64.5, -3.1, 2.0],
          [6.2, -65, -4.8, 1.8],
          [5.7, -65.4, -7.5, 1.6],
          [5.4, -65.8, -12, 1.5],
        ],
        o: { batter: 0.12, foot: 1.2, dome: 0.8, jag: 0.3, end: 0.4 },
        ribs: 2,
        from: 0.45,
      },
    ],
  },
  ...SOUTH_RANKS,
];

const EYE = [1.5, -11.5, 1];
const seen = ([x, z, y, w]) => {
  const k = (EYE[2] - z) / (EYE[2] + 50);
  return [EYE[0] + (x - EYE[0]) * k, z, EYE[1] + (y - EYE[1]) * k, w * k];
};
const FAR = new Map();
export function rank(i, sea = 8, given = null, keepOut = null) {
  if (FAR.has(i) && !given) return FAR.get(i);
  const K = given ? { ...RANKS[i], spurs: given } : RANKS[i],
    side = K.south ? -1 : 1,
    r = new Rng(300 + i * 17),
    L = [],
    R = (a, b) => r.range(a, b);
  let W;
  if (K.spurs) {
    for (const S of K.spurs) {
      const P = K.south ? S.pts : S.pts.map(seen),
        o = S.o || {};
      L.push(spur(P, o));
      const len = [0];
      for (let j = 1; j < P.length; j++)
        len.push(len[j - 1] + Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]));
      const at = (t, off = 0) => {
        const s = t * len[len.length - 1];
        let j = 1;
        while (j < P.length - 1 && len[j] < s) j++;
        const a = P[j - 1],
          b = P[j],
          l = len[j] - len[j - 1],
          u = (s - len[j - 1]) / l,
          tx = (b[0] - a[0]) / l,
          tz = (b[1] - a[1]) / l;
        let nx = -tz,
          nz = tx;
        if (nz * side < 0) {
          nx = -nx;
          nz = -nz;
        }
        return {
          x: mix(a[0], b[0], u) + nx * off,
          z: mix(a[1], b[1], u) + nz * off,
          top: mix(a[2], b[2], u),
          w: mix(a[3], b[3], u),
          ang: Math.atan2(tz, tx),
          out: Math.atan2(nz, nx),
          slope: (b[2] - a[2]) / l,
        };
      };
      const n = S.ribs || 0,
        bt = o.batter ?? 0.15;
      for (let j = 0; j < n; j++) {
        const t = mix(S.from, 0.72, (j + R(0.15, 0.85)) / n),
          q = at(t),
          e = R(1.2, 1.9),
          dn = R(2.5, 6.5),
          p = at(t, q.w + bt * dn - 0.6);
        const ang = p.out + r.sym(0.5),
          gy = groundAt(p.x, p.z);
        if (given && q.top - dn < gy + 1) continue;
        L.push(
          storey(p.x, p.z, ang, e * 1.2, e * 1.2, groundAt(p.x, p.z) - 3, q.top - dn, {
            o0: 1.2,
            o1: -0.1,
            pw: 1.8,
            dome: 0.5,
            irr: 0.6,
            k: 0.7,
            bev: 0.4,
            bed: 0.7,
            tu: -0.2,
            lip: 0.6,
            rc: e * 0.6,
          }),
        );
      }
      for (let j = 0; j < n * 4; j++) {
        const t = R(S.from, 0.82),
          q = at(t),
          e = clamp(1.2 * Math.exp(r.gauss() * 0.4), 0.8, 2.0),
          dn = R(1.8, 10),
          p = at(t, q.w + bt * dn),
          y = q.top - dn;
        const shelf = r.chance(0.5),
          ang = p.out + r.sym(0.5);
        if (given && y < groundAt(p.x, p.z) + 1) continue;
        if (shelf)
          L.push(
            storey(p.x, p.z, ang, e, e * 1.4, y - e * 2, y, {
              root: false,
              o0: -e * 0.4,
              o1: 0.2,
              wedge: 0.5,
              dome: 0.4,
              bev: 0.35,
              k: 0.5,
              irr: 0.3,
              bed: 0,
              small: true,
            }),
          );
        else
          L.push(
            storey(p.x, p.z, ang, e, e * 1.2, y - e * 2.6, y + e * 0.2, {
              root: false,
              o0: -e * 0.3,
              o1: 0,
              du: -e * 0.8,
              dome: e * 0.3,
              bev: 0.3,
              k: 0.4,
              irr: 0.4,
              bed: 0.4,
              small: true,
              rc: e * 0.45,
              tv: 0.3 * Math.sin(p.x * 3.1 + y),
            }),
          );
      }
      if (!n)
        for (let j = 0; j < 3; j++) {
          const q = at(R(0.15, 0.8), r.sym(0.8)),
            e = R(0.7, 1.3);
          L.push(
            storey(q.x, q.z, q.ang + r.sym(0.6), e * 1.5, e, groundAt(q.x, q.z) - 3, q.top + R(-0.5, 0.3), {
              o0: 1.2,
              o1: -0.2,
              pw: 1.3,
              dome: 0.5,
              irr: 0.3,
              k: 0.6,
              bed: 0,
              tu: q.slope,
              small: true,
            }),
          );
        }
    }
    W = world(L, { sea, reach: 4, talus: 1.5, rough: K.rough ?? 1.3, ceil: K.ceil });
    if (K.south) W.roof = southRoof(keepOut);
  } else if (K.low) {
    for (const [x, z, q, top, ang, st] of K.heads) {
      const c = Math.cos(ang),
        s = Math.sin(ang),
        g = groundAt(x, z),
        y0 = g - 3,
        H = top - g;
      const put = (u, v, a, b, yb, o) =>
        L.push(
          storey(x + c * u - s * v, z + s * u + c * v, ang + (o.rot || 0), a, b, y0, Math.min(-9.6, yb), {
            small: true,
            irr: 0.7,
            ...o,
          }),
        );
      const fl = Math.min(1.6, 0.5 + H * 0.2);
      put(0, 0, q * st, q, g + H * 0.62, {
        o0: fl,
        pw: 1.5,
        dome: 0.4,
        k: 0.5,
        lip: 0.3,
        irr: 0.6,
        bev: 0.35,
        rc: q * 0.45,
        tv: 0.08,
      });
      put(-q * 0.4, 0.2, q * st * 0.6, q * 0.75, top, {
        o0: fl * 0.7,
        pw: 1.6,
        dome: 0.4,
        lip: 0.4,
        tu: -0.14,
        tv: 0.1,
        irr: 0.6,
        bev: 0.3,
        rc: q * 0.35,
      });
      put(q * st * 0.8, q * 0.5, q * 0.6, q * 0.5, g + H * 0.7, {
        o0: fl * 0.6,
        dome: 0.3,
        rot: 0.7,
        irr: 0.45,
        bev: 0.3,
        tu: 0.15,
      });
      L.push(
        storey(
          x - c * q * 0.15,
          z - s * q * 0.15,
          ang + 0.5 + 0.3 * Math.sin(x),
          0.4,
          q * 1.6,
          g + H * 0.6,
          top + 1.5,
          { cut: true, o0: -0.3, o1: 0.3, irr: 0.2, bed: 0, dome: 0, k: 0.3, bev: 0.3 },
        ),
      );
      for (let t = 0; t < 4; t++) {
        const e = R(0.5, 1.0),
          u = t < 2 ? r.sym(q) : r.sym(q * st * 1.2),
          v = t < 2 ? r.sym(q * 0.6) : r.sym(q * 1.4);
        put(u, v, e * 1.2, e, t < 2 ? top - R(0.2, 1.2) : g + e * R(1, 1.8), {
          o0: 0.4,
          dome: 0.4,
          irr: 0.2,
          bed: 0,
          k: 0.3,
          rot: R(0, 3),
        });
      }
    }
    W = world(L, { sea, reach: 2.2, talus: 0.8, rough: 0.8, ceil: -9.3, facet: 0.28 });
  } else {
    const c = Math.cos(K.ang),
      s = Math.sin(K.ang),
      P = (u, v) => [K.x + c * u - s * v, K.z + s * u + c * v];
    const g = groundAt(K.x, K.z),
      y0 = g - 4,
      H = K.top - g,
      q = K.r;
    const put = (u, v, a, b, ya, yb, o) => {
      const p = P(u, v);
      L.push(storey(p[0], p[1], K.ang + (o.rot || 0), a, b, ya, yb, { bed: 0.9, irr: 1.3, bev: 0.6, ...o }));
    };
    put(q * 0.2, 0, q * 1.4, q * 0.95, y0, g + H * 0.35, { o0: 2.5, pw: 1.6, dome: 1, k: 1.2, lip: 0.6 });
    put(-q * 0.1, 0.5, q * 1.05, q * 0.8, y0, g + H * 0.68, { o0: 1.5, pw: 1.8, dome: 1, lip: 0.8, rot: 0.2 });
    if (K.kind === 'brow') {
      put(-q * 0.3, 0, q * 0.65, q * 0.6, y0, K.top - 2, { o0: 1.5, pw: 2 });
      put(-q * 0.45, 0.3, q * 0.95, q * 0.8, K.top - H * 0.38, K.top - 0.8, {
        root: false,
        o0: -2,
        o1: 0.3,
        du: 2,
        dome: 1.4,
        k: 1,
        tuck: 1,
      });
    } else
      put(-q * 0.45, -0.3, q * 0.7, q * 0.62, y0, K.top - 0.8, { o0: 1.6, o1: -0.3, pw: 1.5, dome: 1.5, tu: -0.15 });
    put(q * 0.9, q * 0.3, q * 0.55, q * 0.5, y0, g + H * R(0.5, 0.62), { o0: 1.5, pw: 1.6, dome: 1, rot: 0.6 });
    for (let t = 0; t < 4; t++) {
      const e = R(1.2, 2.2);
      put(-q * 0.4 + r.sym(q * 0.5), r.sym(q * 0.35), e * 1.3, e, K.top - 5, K.top + (t ? R(-0.6, 0.6) : 1.2), {
        root: false,
        o0: 1,
        o1: -0.3,
        tu: r.sym(0.4),
        irr: 0.5,
        bed: 0,
        rot: r.sym(1),
      });
    }
    put(-q * 0.1, 0, 1.3, q * 1.5, g + H * 0.55, K.top + 5, {
      cut: true,
      o0: -0.6,
      o1: 0.8,
      rot: 0.3,
      irr: 0.4,
      bed: 0,
      dome: 0,
      k: 0.5,
    });
    W = world(L, { sea, reach: 5, talus: 2.5, rough: 1.4 });
  }
  if (!given) FAR.set(i, W);
  return W;
}
