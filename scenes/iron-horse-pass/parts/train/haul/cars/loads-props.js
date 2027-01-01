//
import { strapZ, wedge } from './loads-block.js';
import {
  V,
  tint,
  tag,
  tagging,
  blocks,
  ties,
  hull2,
  K,
  C,
  S,
  L,
  B,
  timber,
  chain,
  PI,
  TAU,
  lerp,
  shade,
  mixc,
  rng,
} from './loads-kit.js';

const BARKS = [
  [0.46, 0.35, 0.26],
  [0.42, 0.37, 0.32],
  [0.54, 0.39, 0.27],
  [0.38, 0.3, 0.25],
];
const PEELED = [
  [0.791, 0.686, 0.551],
  [0.733, 0.635, 0.515],
  [0.832, 0.735, 0.6],
];
const ENDS = [
  [0.843, 0.783, 0.693],
  [0.821, 0.753, 0.663],
  [0.865, 0.812, 0.73],
  [0.779, 0.704, 0.614],
  [0.749, 0.674, 0.592],
  [0.791, 0.724, 0.641],
  [0.751, 0.721, 0.676],
  [0.693, 0.671, 0.633],
];

//
const LOTS = [
  { end: [0.843, 0.783, 0.693], peel: [0.771, 0.703, 0.613], bark: [0.492, 0.425, 0.365], wear: 0.2, pw: 0.3, p: 0.6 },
  { end: [0.791, 0.723, 0.633], peel: [0.711, 0.644, 0.561], bark: [0.444, 0.384, 0.332], wear: 0.3, pw: 0.4, p: 0.4 },
  { end: [0.76, 0.74, 0.7], peel: [0.7, 0.68, 0.64], bark: [0.49, 0.47, 0.44], wear: 0.7, pw: 0.85, p: 0.5 },
  { end: [0.702, 0.634, 0.559], peel: [0.632, 0.564, 0.497], bark: [0.404, 0.344, 0.299], wear: 0.4, pw: 0.55, p: 0.3 },
];
//
const LOTMAP = [
  [
    [0.25, 0.2, 3],
    [0.8, 0.25, 1],
    [0.3, 0.62, 0],
    [0.85, 0.75, 2],
    [0.45, 1.0, 1],
  ],
  [
    [0.3, 0.2, 2],
    [0.85, 0.3, 0],
    [0.4, 0.6, 1],
    [0.8, 0.85, 0],
    [0.15, 0.9, 2],
  ],
];
const lotAt = (bay, u, v, j) => {
  let best = 9,
    l = 0;
  LOTMAP[bay].forEach(([a, b, k], i) => {
    const d = Math.hypot((u - a) * 1.6, (v - b) * 2.2) + j * Math.sin(i * 2.4 + j * 9);
    if (d < best) {
      best = d;
      l = k;
    }
  });
  return l;
};

/*                                                                                         */
function pack(R, x0, x1, y0, h) {
  const P = [],
    K_ = 0.95;
  const NB = 24,
    bins = Array.from({ length: NB }, () => []),
    bin = (x) => Math.max(0, Math.min(NB - 1, Math.floor(((x - x0) / (x1 - x0)) * NB)));
  const rest = (x, r) => {
    let y = y0 + r;
    const L_ = bins[bin(x)];
    for (let i = L_.length - 1; i >= 0; i--) {
      const q = L_[i],
        d = (q.r + r) * K_;
      if (q.y + d <= y) continue;
      const dx = x - q.x;
      if (dx < d && dx > -d) {
        const yy = q.y + Math.sqrt(d * d - dx * dx);
        if (yy > y) y = yy;
      }
    }
    return y;
  };
  const file = (q) => {
    for (let i = bin(q.x - q.r - 0.15); i <= bin(q.x + q.r + 0.15); i++) bins[i].push(q);
  };
  const lim = (x) => y0 + h - 0.3 * Math.pow(Math.abs(((x - x0) / (x1 - x0)) * 2 - 1), 3);
  const add = (x, y, r) => {
    const z1 = 1.2 + R() * 0.2,
      z0 = -Math.min(1.4, Math.max(2.4 - z1, 1.2 + R() * 0.2)),
      peel = R() < 0.4,
      ei = Math.floor(R() * ENDS.length);
    const taper = 0.9 + R() * 0.08,
      flip = R() < 0.5,
      rs = Math.max(0.06, r * taper);
    P.push({
      x,
      y,
      r,
      z0: Math.max(z0, z1 - 2.7),
      z1,
      ra: flip ? r : rs,
      rb: flip ? rs : r,
      peel,
      col: shade((peel ? PEELED : BARKS)[Math.floor(R() * (peel ? 3 : 4))], 0.88 + R() * 0.2),
      end: shade(ENDS[ei], 0.92 + R() * 0.12),
      grey: ei > 5,
      ring: 0.012 + R() * 0.012 + r * 0.06,
      ov: 0.04 + R() * 0.06,
      rot: R() * TAU,
      tilt: [(R() - 0.5) * 0.16, (R() - 0.5) * 0.16],
      bend: (R() - 0.5) * 0.02,
      chk: R(),
      uo: R() * 10,
    });
    file(P[P.length - 1]);
  };
  let miss = 0;
  for (let tries = 0; tries < 500 && miss < 12; tries++) {
    const u = R(),
      r = miss > 4 ? 0.062 + R() * 0.02 : 0.062 + 0.078 * (u < 0.5 ? R() * 0.6 : 0.3 + R() * 0.7);
    //
    let best = null;
    for (let k = 0; k < 7; k++) {
      const x = lerp(x0 + r, x1 - r, R()),
        y0_ = rest(x, r),
        y = y0_ + R() * 0.03;
      if (!best || y < best[2]) best = [x, y0_, y];
    }
    //
    let [x, y] = best;
    for (let st = 0.04; st > 0.004; st *= 0.6)
      for (const d of [-st, st]) {
        const xx = Math.min(x1 - r, Math.max(x0 + r, x + d)),
          yy = rest(xx, r);
        if (yy < y - 1e-4) {
          x = xx;
          y = yy;
        }
      }
    if (y + r > lim(x)) {
      miss++;
      continue;
    }
    add(x, y, r);
  }
  //
  for (let y = y0 + 0.06; y < y0 + h - 0.25; y += 0.03)
    for (let x = x0 + 0.06; x < x1 - 0.06; x += 0.03) {
      let free = Math.min(x - x0, x1 - x, y - y0);
      if (free < 0.058) continue;
      for (const q of bins[bin(x)]) {
        const dx = q.x - x,
          dy = q.y - y,
          f = Math.sqrt(dx * dx + dy * dy) - q.r * 0.93;
        if (f < free) {
          free = f;
          if (free < 0.058) break;
        }
      }
      if (free >= 0.058 && y + free < lim(x) - 0.15) add(x, y, Math.max(0.06, Math.min(0.09, free)));
    }
  for (const p of P) p.open = !P.some((q) => q !== p && q.y > p.y + 0.02 && Math.abs(q.x - p.x) < (q.r + p.r) * 0.75);
  return P;
}

function prop(g, p, full) {
  const lod = g.lod,
    big = p.r > 0.1,
    n = L(g, big ? 11 : 8, big ? 7 : 5, 5),
    lot = LOTS[p.lot];
  const len = p.z1 - p.z0,
    rAt = (z) => lerp(p.ra, p.rb, (z - p.z0) / len);
  const cx = (z) => p.x + p.bend * Math.sin(((z - p.z0) / len) * PI);
  const ov = (a) => 1 + p.ov * Math.cos(2 * (a - p.rot));
  const CS = [],
    SN = [],
    OV = [];
  for (let j = 0; j <= n; j++) {
    const a = p.rot + (j / n) * TAU;
    CS.push(Math.cos(a));
    SN.push(Math.sin(a));
    OV.push(ov(a));
  }
  const body = (za, zb, segs, aoA, aoB) => {
    const b = g.nv;
    for (let i = 0; i <= segs; i++) {
      const z = lerp(za, zb, i / segs),
        r = rAt(z),
        x = cx(z);
      g.col[3] = lerp(aoA, aoB, i / segs) * 255;
      for (let j = 0; j <= n; j++) {
        const c = CS[j],
          s = SN[j],
          rr = r * OV[j];
        V(g, x + c * rr, p.y + s * rr, z, c, s, 0, z + p.uo, (j / n) * TAU * r);
      }
    }
    for (let i = 0; i < segs; i++)
      for (let j = 0; j < n; j++) {
        if (lod && full && p.open && !p.edge && SN[j] + SN[j + 1] < -1.3) continue; //
        const k = b + i * (n + 1) + j;
        g.quad(k, k + 1, k + n + 2, k + n + 1);
      }
  };
  if (lod < 2) {
    S(g, p.peel ? K.WOOD : K.BARK, p.col, p.peel ? lot.pw : 0.08);
    if (full) body(p.z0, p.z1, L(g, 2, 1, 1), 1, 1);
    else if (lod === 0 || p.edge) {
      body(p.z0, p.z0 + 0.4, 1, 0.95, 0.45);
      body(p.z1 - 0.4, p.z1, 1, 0.45, 0.95);
    }
  }
  const ux = 0.55 * Math.cos(p.rot),
    uy = 0.55 * Math.sin(p.rot);
  for (const s of [-1, 1]) {
    const z = s > 0 ? p.z1 : p.z0,
      r = rAt(z),
      x = cx(z),
      t = p.tilt,
      nn = [t[0], t[1], s];
    //
    const W = (f, j) => {
      const dx = CS[j] * r * f * OV[j],
        dy = SN[j] * r * f * OV[j];
      return V(g, x + dx, p.y + dy, z - s * (dx * t[0] + dy * t[1]), t[0], t[1], s, dx * 1.2 + ux, dy * 1.2 + uy);
    };
    const ring = lod === 0 || (lod === 1 && big),
      fi = lod === 2 ? 1.05 : ring ? 1 - Math.min(0.3, (p.ring * (lod ? 1.3 : 1)) / r) : 0.97;
    const ec = ring ? p.end : shade(p.end, 0.86);
    S(g, K.ENDGRAIN, ec, lot.wear);
    tint(g, shade(mixc(ec, p.lot === 2 ? [0.616, 0.601, 0.578] : [0.695, 0.605, 0.508], 0.35), 0.95));
    const c = W(0, 0),
      b = g.nv;
    tint(g, ec);
    for (let j = 0; j < n; j++) W(fi, j);
    for (let j = 0; j < n; j++) g.tri(c, b + j, b + ((j + 1) % n));
    if (ring) {
      //
      S(
        g,
        K.WOOD,
        p.peel ? mixc(p.col, [0.45, 0.34, 0.25], 0.7) : shade(mixc(p.col, [0.4, 0.28, 0.2], 0.4), 0.85),
        0.4,
      );
      const b2 = g.nv;
      for (let j = 0; j < n; j++) {
        W(fi, j);
        W(1, j);
      }
      for (let j = 0; j < n; j++) {
        const i = b2 + j * 2,
          k = b2 + ((j + 1) % n) * 2;
        g.quad(i, i + 1, k + 1, k);
      }
    }
    if (lod === 0 && p.chk < (p.lot > 1 ? 0.5 : 0.15)) {
      S(g, K.RUBBER, [0.33, 0.25, 0.19], 0.5);
      const a = p.chk * 20,
        ca = Math.cos(a),
        sa = Math.sin(a),
        q = (f, w) => {
          const dx = ca * r * f - sa * w,
            dy = sa * r * f + ca * w;
          return [x + dx, p.y + dy, z - s * (dx * t[0] + dy * t[1]) + s * 0.003];
        };
      g.tri(g.v(q(0.1, 0), nn, 0, 0), g.v(q(fi, 0.007), nn, 0, 0.01), g.v(q(fi, -0.007), nn, 0.01, 0));
    }
  }
}

/*                                                                          */
export function propBays(g, seed, x0, x1, F, h = 2.1) {
  const R = rng(seed),
    lod = g.lod,
    post = 0.2,
    y0 = F + 0.14,
    xm = (x0 + x1) / 2;
  const wood = [0.56, 0.45, 0.34];
  //
  blocks('bearer', () => {
    for (const z of [-0.9, 0, 0.9]) timber(g, R, x0, F, z - 0.1, x1, y0, z + 0.1, C.timberOld);
  });
  const bays = [
    [x0 + post, xm - post / 2],
    [xm + post / 2, x1 - post],
  ].map(([a, b], i) => ({ a, b, P: pack(R, a, b, y0, h - i * 0.12) }));
  bays.forEach((bay, bi) => {
    for (const p of bay.P) {
      p.lot = lotAt(bi, (p.x - bay.a) / (bay.b - bay.a), (p.y - y0) / h, 0.12 * (p.uo / 5 - 1));
      const lot = LOTS[p.lot],
        j = 0.93 + 0.12 * ((p.chk * 7.3) % 1);
      p.peel = (p.uo * 3.7) % 1 < lot.p;
      p.col = shade(p.peel ? lot.peel : lot.bark, j);
      p.end = shade(mixc(lot.end, p.end, 0.2), j);
      p.edge = p.z1 > 1.33 || p.z0 < -1.33;
    }
  });
  const topAt = (x) => {
    let y = y0;
    for (const B_ of bays)
      for (const p of B_.P) if (Math.abs(p.x - x) < p.r) y = Math.max(y, p.y + Math.sqrt(p.r * p.r - (p.x - x) ** 2));
    return y;
  };
  const all = bays.flatMap((b) => b.P);
  tag(
    g,
    'load',
    'props',
    () => {
      for (const bay of bays) {
        let top = 0;
        for (const p of bay.P) top = Math.max(top, p.y + p.r);
        bay.top = top;
        //
        S(g, K.WOOD, lod === 2 ? [0.47, 0.41, 0.34] : lod ? [0.4, 0.32, 0.25] : [0.3, 0.24, 0.19], 0.5, 0.6);
        const cz = lod ? 1.12 : 1.0;
        B(g, bay.a + 0.02, y0, -cz, bay.b - 0.02, top - 0.42, cz, 0, { skip: '-y' });
        if (lod === 2) {
          //
          const open = bay.P.filter((p) => p.open).sort((a, b) => a.x - b.x);
          for (let i = 0; i < open.length; i += 2) {
            const p = open[i],
              q = open[Math.min(open.length - 1, i + 1)];
            S(g, K.WOOD, shade(mixc(p.col, q.col, 0.5), 0.95), LOTS[p.lot].pw);
            B(g, p.x - p.r, top - 0.42, -1.25, q.x + q.r, Math.max(p.y + p.r, q.y + q.r) - 0.03, 1.25, 0, {
              grain: 2,
              skip: '-y-z+z',
            });
          }
        }
        for (const p of bay.P) prop(g, p, p.open || p.x - bay.a < 0.3 || bay.b - p.x < 0.3);
      }
    },
    tagging && {
      solid: (q) => {
        let d = 0;
        for (const p of all) {
          if (Math.abs(q[0] - p.x) > p.r || q[2] < p.z0 || q[2] > p.z1) continue;
          const r = lerp(p.ra, p.rb, (q[2] - p.z0) / (p.z1 - p.z0));
          d = Math.max(d, Math.min(r - Math.hypot(q[0] - p.x, q[1] - p.y), q[2] - p.z0, p.z1 - q[2]));
        }
        return d;
      },
    },
  );
  //
  const H = y0 + h - 0.3,
    Q = rng(seed + 5);
  const XS = [x0 + post / 2, xm, x1 - post / 2];
  const near = (x) => {
    let y = y0;
    for (let d = -0.35; d <= 0.35; d += 0.05) y = Math.max(y, topAt(x + d));
    return y;
  };
  const capT = XS.map((x) => Math.min(H + 0.1, near(x) - 0.04)),
    capY = capT.map((y) => y - 0.12);
  const rowY = (k, i, rows, hh) => lerp(y0 + 0.2, capY[k] - hh - 0.12, i / (rows - 1));
  XS.forEach((x, k) => {
    blocks('bulkhead', () => {
      for (const z of [-1.0, 0, 1.0])
        timber(
          g,
          R,
          x - post / 2,
          F,
          z - 0.1,
          x + post / 2,
          z ? Math.max(H + 0.1, capT[k] + 0.12) : capY[k],
          z + 0.1,
          wood,
          { wear: 0.6 },
        );
      const rows = lod === 2 ? 2 : 4,
        hh = rows > 2 ? 0.22 : 0.3;
      for (let i = 0; i < rows; i++) {
        const y = rowY(k, i, rows, hh);
        timber(g, R, x - 0.05, y, -1.3, x + 0.05, y + hh, 1.3, wood, { wear: 0.6, b: 0.01 });
      }
    });
    blocks('cap', () => timber(g, Q, x - 0.08, capY[k], -1.25, x + 0.08, capT[k], 1.25, wood, { wear: 0.6, b: 0.01 }));
    for (const s of [-1, 1]) strapZ(g, x, F + 0.05, F + 0.6, s * 1.1, s, 0.09);
    if (lod < 2 && k !== 1) {
      const d = k ? 1 : -1,
        xf = x + d * 0.1;
      S(g, K.IRON, [0.16, 0.15, 0.14], 0.6);
      for (const z of [-1.0, 0, 1.0]) {
        B(g, xf, capY[k] - 0.3, z - 0.05, xf + d * 0.015, capT[k] - 0.02, z + 0.05, 0);
        for (const y of [capY[k] - 0.22, capY[k] + 0.06])
          B(g, xf + d * 0.015, y - 0.025, z - 0.025, xf + d * 0.03, y + 0.025, z + 0.025, 0);
        for (let i = 0; i < 3; i++) {
          const y = rowY(k, i, 4, 0.22) + 0.11;
          B(g, xf, y - 0.03, z - 0.03, xf + d * 0.025, y + 0.03, z + 0.03, 0);
        }
      }
    }
  });
  blocks('wedge', () => {
    for (const z of [-0.9, 0.9]) {
      wedge(g, Q, x1, x1 + 0.17, F, 0.14, z - 0.08, z + 0.08);
      wedge(g, Q, x0, x0 - 0.2, F, 0.14, z - 0.08, z + 0.08);
    }
  });
  //
  for (const z of [-0.45, 0.45]) {
    const c = [
      [x0 - 0.12, F, 0.01],
      [x1 + 0.1, F, 0.01],
    ];
    XS.forEach((x, k) => {
      for (const q of [-0.1, 0.1]) c.push([x + q * 0.8, capT[k], 0.045]);
    });
    for (const p of all) if (p.open) c.push([p.x, p.y, p.r * 1.06 + 0.04]);
    const Hh = hull2(c, 12);
    let s0 = 0;
    Hh.forEach((p, i) => {
      if (p[1] <= F + 0.02 && p[0] > Hh[s0][0]) s0 = i;
    });
    const P = [];
    for (let q = 0; q < Hh.length; q++) {
      const p = Hh[(s0 + q) % Hh.length];
      P.push([p[0], p[1], z]);
      if (q > 2 && p[1] <= F + 0.02) break;
    }
    S(g, K.IRON, [0.22, 0.2, 0.19], 0.5);
    ties('prop chain', () => chain(g, P, 0.16, { up: [0, 0, 1] }));
    if (lod < 2) {
      S(g, K.IRON, [0.2, 0.19, 0.18], 0.6);
      for (const x of [x0 - 0.12, x1 + 0.08]) B(g, x - 0.05, F, z - 0.08, x + 0.05, F + 0.05, z + 0.08, 0);
    }
  }
  return { bays, top: Math.max(...bays.map((b) => b.top)), H, cap: capT, xm, topAt };
}
