import {
  Kit,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  mix,
  lerp,
  clamp,
  ss,
  TAU,
  D2R,
  spow,
  frame,
  mk,
  spline,
  curve,
  outline,
} from './geo.js';
export function helmetShape(SK) {
  const R0 = SK.RADII.helmet,
    crown = SK.MARKS.crown[1];
  const R = [R0[0] * 0.95, R0[1] * 1.04, R0[2] * 1.0];
  const C = [crown[0], crown[1] - R[1], crown[2] + 0.012];
  return { C, R, eye: SK.MARKS.eye[1] };
}
const dirAE = (a, e) => {
  a *= D2R;
  e *= D2R;
  return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
};
const smin = (a, b, k) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k);
  return lerp(b, a, h) - k * h * (1 - h);
};
const smax = (a, b, k) => -smin(-a, -b, k);
function surf(S) {
  const N = (d) => {
    const a = norm(cross(Math.abs(d[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0], d)),
      b = cross(d, a),
      e = 0.003;
    const n = norm(
      cross(sub(S(norm(mad(d, a, e))), S(norm(mad(d, a, -e)))), sub(S(norm(mad(d, b, e))), S(norm(mad(d, b, -e))))),
    );
    return dot(n, d) < 0 ? mul(n, -1) : n;
  };
  return { S, N, at: (d, off) => (off ? mad(S(d), N(d), off) : S(d)) };
}

const TILT = 2 * D2R,
  FA = [0, Math.sin(TILT), Math.cos(TILT)],
  UA = [0, Math.cos(TILT), -Math.sin(TILT)];
const fromMap = (u, v) => {
  const l = Math.hypot(u, v);
  if (l < 1e-9) return FA;
  const r = l * D2R,
    s = Math.sin(r) / l,
    c = Math.cos(r);
  return [u * s, FA[1] * c + UA[1] * v * s, FA[2] * c + UA[2] * v * s];
};
const toMap = (d) => {
  const c = clamp(dot(d, FA), -1, 1),
    r = Math.acos(c) / D2R,
    u = d[0],
    v = dot(d, UA),
    l = Math.hypot(u, v) || 1;
  return [(u / l) * r, (v / l) * r];
};
/* 
                                                                                       
                                                                                       
 */
const FLOOR = (ry, pz) => -ry * 0.93 - 0.27 * pz;
function makeSurf(C, R) {
  const [rx, ry, rz] = R;
  const lean = 0.62,
    cl = Math.cos(lean),
    sl = Math.sin(lean);
  const A = rx * 1.06,
    B = ry * 0.98,
    Cz = rz * 1.16,
    off = [0, -0.004, -0.018];
  const S = (d) => {
    const [x, y, z] = d;
    const oy = -off[1],
      oz = -off[2];
    const ty = (v) => [v[0] / A, (v[1] * cl + v[2] * sl) / B, (-v[1] * sl + v[2] * cl) / Cz];
    const o = ty([0, oy, oz]),
      r = ty(d);
    const qa = dot(r, r),
      qb = dot(o, r),
      qc = dot(o, o) - 1,
      t = (-qb + Math.sqrt(qb * qb - qa * qc)) / qa;
    let px = x * t,
      py = y * t,
      pz = z * t;
    const m = toMap(d),
      q = Math.hypot(m[0] / 70, (m[1] - 2) / (m[1] > 2 ? 58 : 56));
    const w = ss(0.95, 1.9, q);
    if (w > 0) {
      const e = 2.5,
        k = Math.pow(Math.abs(x) ** e + Math.abs(y) ** e + Math.abs(z) ** e, -1 / e);
      const lowF = ss(0.2, -0.8, y),
        frF = ss(-0.5, 0.7, z);
      const qx = x * k * rx * (1 - 0.1 * lowF * frF);
      const qy = y * k * ry * (y < 0 ? 1.12 : 1.0);
      const qz = z * k * rz * (z < 0 ? 0.97 : 0.98) + 0.035 * lowF * frF;
      px = lerp(px, qx, w);
      py = lerp(py, qy, w);
      pz = lerp(pz, qz, w);
    }
    py = smax(py, FLOOR(ry, pz), 0.025);
    return [C[0] + px, C[1] + py, C[2] + pz];
  };
  return surf(S);
}
const HALF = [
  [0, 52],
  [18, 50.5],
  [34, 46],
  [47, 37.5],
  [57, 25],
  [63, 10],
  [65, -5],
  [64, -18],
  [60, -28],
  [52, -36],
  [39, -42.5],
  [20, -46.5],
  [0, -47.5],
];
/*                                                                                              */
export function paneSamples(SK, step = 5) {
  const { C, R } = helmetShape(SK),
    { S, N, at } = makeSurf(C, R);
  const E = spline(
    [
      ...HALF,
      ...HALF.slice(1, -1)
        .reverse()
        .map(([a, e]) => [-a, e]),
    ],
    4,
    true,
  );
  const inside = (u, v) => {
    let c = false;
    for (let i = 0, j = E.length - 1; i < E.length; j = i++) {
      const a = E[i],
        b = E[j];
      if (a[1] > v !== b[1] > v && u < ((b[0] - a[0]) * (v - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  };
  const out = [];
  for (let u = -64; u <= 64; u += step)
    for (let v = -46; v <= 52; v += step) {
      if (!inside(u + 0.01, v)) continue;
      const d = fromMap(u, v),
        r = Math.hypot(u, v) * D2R;
      out.push({ p: sub(at(d, -0.002), C), n: N(d), w: r > 1e-3 ? Math.sin(r) / r : 1 });
    }
  return out;
}
export function buildHelmet(SK, o = {}) {
  const K = new Kit(o.lod || 0);
  const { C, R } = helmetShape(SK);
  const { S, N, at } = makeSurf(C, R);
  const half = HALF;
  const full = [
    ...half,
    ...half
      .slice(1, -1)
      .reverse()
      .map(([a, e]) => [-a, e]),
  ];
  const per = K.n(6, 3);
  const E2 = spline(full, per, true),
    nE = E2.length;
  const wrapI = (i) => ((i % nE) + nE) % nE;
  const MM = 1 / (0.15 * D2R);
  const EN = E2.map((q, i) => {
    const a = E2[wrapI(i - 1)],
      b = E2[wrapI(i + 1)],
      tx = b[0] - a[0],
      ty = b[1] - a[1],
      l = Math.hypot(tx, ty);
    let n = [ty / l, -tx / l];
    if (n[0] * q[0] + n[1] * q[1] < 0) n = [-n[0], -n[1]];
    return n;
  });
  const VC = [0, 2];
  const vdir = (i, s) => {
    const q = E2[wrapI(i)];
    return fromMap(lerp(VC[0], q[0], s), lerp(VC[1], q[1], s));
  };
  const rimDir = (i, w) => {
    i = wrapI(i);
    const q = E2[i],
      n = EN[i];
    return fromMap(q[0] + n[0] * w * MM, q[1] + n[1] * w * MM);
  };
  const rimDirF = (f, w) => {
    const i = Math.floor(f);
    return norm(mix(rimDir(i, w), rimDir(i + 1, w), f - i));
  };
  const LIFT = -0.0045;
  const rings = K.n(20, 7);
  const sv = (v) => 0.003 + 0.997 * (1 - Math.pow(1 - v, 1.2));
  const edgeLen = E2.map((q) => Math.hypot(q[0] - VC[0], q[1] - VC[1]) / MM);
  const dome = (i, s) => {
    const q = E2[wrapI(i)],
      m = [lerp(VC[0], q[0], s), lerp(VC[1], q[1], s)],
      e = (m[0] / 70) ** 2 + ((m[1] - VC[1]) / 52) ** 2;
    return at(fromMap(m[0], m[1]), LIFT + 0.007 * Math.max(0, 1 - e) ** 2 * (1 - ss(0.8, 1, s)));
  };
  const domeN = (i, s) => {
    const q = E2[wrapI(i)],
      u = lerp(VC[0], q[0], s),
      v = lerp(VC[1], q[1], s),
      k = 1 - ss(0.8, 1, s);
    const P = (a, b) => {
      const e = (a / 70) ** 2 + ((b - VC[1]) / 52) ** 2;
      return at(fromMap(a, b), LIFT + 0.007 * Math.max(0, 1 - e) ** 2 * k);
    };
    const n = norm(cross(sub(P(u + 0.5, v), P(u - 0.5, v)), sub(P(u, v + 0.5), P(u, v - 0.5))));
    return dot(n, fromMap(u, v)) < 0 ? mul(n, -1) : n;
  };
  K.grid('visor', nE, rings, (u, v, i) => dome(i, sv(v)), {
    cu: true,
    out: C,
    nrm: (u, v, p, i) => domeN(i, sv(v)),
    uv: (u, v, p, i) => {
      const q = E2[wrapI(i)],
        s = sv(v);
      return [lerp(VC[0], q[0], s) / MM, lerp(VC[1], q[1], s) / MM];
    },
    edge: (u, v, p, i) => (1 - sv(v)) * edgeLen[wrapI(i)],
  });
  const SW = 0.0085;
  const seal = K.mid
    ? [
        [-0.12, LIFT - 0.002],
        [0.04, LIFT + 0.0014],
        [0.24, LIFT + 0.0026],
        [0.42, LIFT + 0.0012],
        [0.6, LIFT + 0.003],
        [0.85, LIFT + 0.0032],
        [1.08, LIFT + 0.001],
      ]
    : [
        [-0.1, LIFT],
        [0.5, LIFT + 0.0025],
        [1.08, LIFT + 0.001],
      ];
  K.grid('rubber', nE, seal.length - 1, (u, v, i, j) => at(rimDir(i, seal[j][0] * SW), seal[j][1]), {
    cu: true,
    out: C,
    ao: (u, v, p, i, j) => (j === 3 || j === 0 ? 0.55 : 1),
  });
  const back = norm([0, -0.12, -1]);
  const slerp = (a, b, t) => {
    const c = clamp(dot(a, b), -1, 1),
      th = Math.acos(c);
    if (th < 1e-4) return a;
    const s = Math.sin(th);
    return norm(add(mul(a, Math.sin((1 - t) * th) / s), mul(b, Math.sin(t * th) / s)));
  };
  const shellDir = (i, t) => slerp(rimDir(i, SW + 0.005), back, t);
  const lipR = K.mid
    ? [
        [-0.0008, -0.011],
        [-0.0008, -0.0028],
        [0.0003, -0.0008],
        [0.0022, 0.0002],
        [0.005, 0.0004],
      ]
    : [
        [-0.0008, -0.008],
        [0.001, 0],
        [0.005, 0.0004],
      ];
  K.grid('shell', nE, lipR.length - 1, (u, v, i, j) => at(rimDir(i, SW + lipR[j][0]), lipR[j][1]), {
    cu: true,
    out: C,
  });
  const tv = (v) => Math.pow(v, 1.3) * 0.999;
  K.grid('shell', nE, K.n(22, 8), (u, v, i) => at(shellDir(i, tv(v)), 0.0004 * (1 - ss(0, 0.1, v))), {
    cu: true,
    out: C,
    nrm: (u, v, p, i) => N(shellDir(i, tv(v))),
  });
  K.grid('trim', 20, 8, (u, v) => at(dirAE(u * 360, lerp(-89.5, 89.5, v)), -0.022), { cu: true, out: C });
  const PIV = 5.7;
  {
    const i0 = (PIV - 0.9) * per,
      i1 = nE - i0,
      n = K.n(96, 24);
    const sec = K.mid
      ? [
          [0, -1],
          [0.03, 0.55],
          [0.12, 0.92],
          [0.3, 1],
          [0.75, 1],
          [0.92, 0.75],
          [1, -1],
        ]
      : [
          [0, -1],
          [0.15, 1],
          [0.85, 1],
          [1, -1],
        ];
    K.grid(
      'shell',
      n,
      sec.length - 1,
      (u, v, i, j) => {
        const f = lerp(i0, i1, u),
          q = Math.min(f, nE - f) / per;
        const grow = ss(PIV - 0.75, PIV - 0.25, q);
        const wdt = lerp(0.024, 0.013, ss(PIV + 0.3, PIV + 2.6, q)) * (0.6 + 0.4 * grow);
        const [t, h] = sec[j],
          w = lerp(lerp(SW + 0.004, SW * 0.5, grow), SW + wdt, t);
        return at(rimDirF(f, w), h < 0 ? -0.004 : h * 0.0036 * grow + 0.0002);
      },
      { out: C },
    );
  }
  const lowTab = [];
  for (let i = Math.round(6 * per); i <= nE / 2; i++) {
    const d = rimDir(i, SW + 0.016);
    lowTab.push([Math.atan2(d[0], d[2]) / D2R, Math.asin(d[1]) / D2R]);
  }
  lowTab.sort((a, b) => a[0] - b[0]);
  const lowE = curve(lowTab.filter((q, i) => i === 0 || q[0] > lowTab[i - 1][0] + 0.5));
  const aMax = lowTab[lowTab.length - 1][0];
  const SPAN = 180;
  const planeY = (z) => C[1] + FLOOR(R[1], z - C[2]) - 0.006;
  const horiz = (a) => [Math.sin(a * D2R), 0, Math.cos(a * D2R)];
  const radAt = (a, y) => {
    let lo = -89,
      hi = 40;
    for (let k = 0; k < 20; k++) {
      const mid = (lo + hi) / 2;
      if (S(dirAE(a, mid))[1] < y) lo = mid;
      else hi = mid;
    }
    const p = S(dirAE(a, (lo + hi) / 2));
    return Math.hypot(p[0] - C[0], p[2] - C[2]);
  };
  const barSec = K.mid
    ? [
        [0.0, -0.006],
        [0.0, 0.003],
        [0.04, 0.0075],
        [0.11, 0.009],
        [0.62, 0.0095],
        [0.67, 0.0085],
        [0.7, 0.0058],
        [0.75, 0.0055],
        [0.94, 0.005],
        [0.985, 0.0035],
        [1.0, 0.0],
        [1.0, -0.05],
      ]
    : [
        [0, -0.004],
        [0.08, 0.009],
        [0.62, 0.009],
        [0.7, 0.0055],
        [1, 0.005],
        [1, -0.05],
      ];
  const nb = K.n(96, 24);
  const cols = [];
  for (let i = 0; i <= nb; i++) {
    const a = lerp(-SPAN, SPAN, i / nb),
      m = Math.abs(a),
      h = horiz(a);
    const front = 1 - ss(30, 95, m);
    let rB = 0.12,
      yB = 0;
    for (let k = 0; k < 4; k++) {
      yB = planeY(C[2] + h[2] * rB);
      rB = radAt(a, yB + 0.03);
    }
    const hgt = lerp(0.022, 0.058, front);
    let yT = yB + hgt;
    const lim = S(dirAE(a, lowE(Math.min(m, aMax))))[1] + 0.2 * ss(aMax - 5, aMax + 25, m);
    yT = smin(yT, lim, 0.02);
    const rT = radAt(a, yT),
      prof = [];
    for (let k = 0; k <= 8; k++) prof.push(radAt(a, lerp(yT, yB + 0.012, k / 8)));
    cols.push({ a, h, yT, yB, rT, prof, front, jut: 0.012 * front });
  }
  const barPt = (c, t, ex) => {
    const y = lerp(c.yT, c.yB, t);
    const f = clamp(t) * 8,
      k = Math.min(7, Math.floor(f)),
      hug = lerp(c.prof[k], c.prof[k + 1], f - k);
    const face = lerp(hug, Math.max(hug, c.rT + c.jut - 0.006 * t), c.front);
    const r = face + (ex > -0.02 ? ex * lerp(0.5, 1, c.front) : ex);
    return [C[0] + c.h[0] * r, y, C[2] + c.h[2] * r];
  };
  const cacheB = cols.map((c) => barSec.map(([t, ex]) => barPt(c, t, ex)));
  const axisC = (p) => [C[0], p[1] + 0.03, C[2]];
  for (const [j0, j1] of K.mid
    ? [
        [0, 5],
        [5, 7],
        [7, 10],
        [10, 11],
      ]
    : [[0, 5]])
    K.grid('shell', nb, j1 - j0, (u, v, i, j) => cacheB[i][j0 + j], { cu: true, out: axisC });
  const onSurf = (a, e, up = [0, 1, 0]) => {
    const d = dirAE(a, e),
      F = frame(S(d), N(d), up);
    const warp =
      (G = F) =>
      (q) => {
        const w = G.p(q[0], q[1], 0),
          sp = S(norm(sub(w, C)));
        return [q[0], q[1], dot(sub(sp, G.o), G.z) + q[2]];
      };
    return { F, warp, bx: dot(F.x, [0, 0, -1]) > 0 ? 1 : -1 };
  };
  const colAt = (a) => cols[clamp(Math.round(((a + SPAN) / (2 * SPAN)) * nb), 0, nb)];
  let lamp;
  for (const s of [1, -1]) {
    const c = colAt(s * 26),
      p = barPt(c, 0.36, 0.0092);
    const F = frame(p, c.h, [0, 1, 0]);
    K.slab('trim', F, 0.0065, 0.0125, 0.002, -0.008, 0.0008, 0.0006);
    K.slab('dark', F.at(0, -0.003, 0), 0.0042, 0.0075, 0.0015, -0.002, 0.0026, 0.0008);
    if (K.fine) {
      K.cyl('steel', frame(F.p(-0.005, 0.006, 0.0012), F.x, F.z), 0.0014, 0, 0.01, { seg: 8 });
    }
    const c2 = colAt(s * 45),
      F2 = frame(barPt(c2, 0.36, 0.009), norm(add(c2.h, [0, 0, 0.35])), [0, 1, 0]);
    K.slab('trim', F2, 0.012, 0.0055, 0.005, -0.012, 0.002, 0.001);
    K.slab('lamp', F2, 0.0085, 0.0026, 0.0025, 0.0, 0.0028, 0.0006);
    lamp ||= { at: F2.p(0, 0, 0.006), dir: F2.z };
  }
  for (const s of [1, -1]) {
    const d = rimDirF(s > 0 ? (PIV + 0.15) * per : nE - (PIV + 0.15) * per, SW + 0.013);
    const F = frame(S(d), N(d), [0, 1, 0]);
    const G = F.at(0, 0, 0.0034);
    K.cyl('shell', G, 0.0145, -0.008, 0.0012, { c: 0.0015, seg: K.n(32, 10) });
    K.cyl('trim', G, 0.0105, -0.002, 0.0022, { c: 0.0006, seg: K.n(32, 10) });
    K.ring('metal', G, 0.0066, 0.0094, 0.0015, 0.004, { c: 0.0007, inner: true, seg: K.n(32, 10) });
    K.cyl('dark', G, 0.0069, 0.0015, 0.0033, { c: 0.0006, seg: K.n(24, 8) });
    K.cyl('steel', G, 0.0036, 0.0025, 0.0048, { c: 0.0006, seg: 6 });
    if (K.fine)
      for (let k = 0; k < 3; k++) {
        const t = (k / 3) * TAU + 0.5;
        K.cyl('steel', G.at(Math.cos(t) * 0.0051, Math.sin(t) * 0.0051, 0.003), 0.0009, 0, 0.0009, {
          seg: 6,
          c: 0.0002,
        });
      }
    if (K.mid) {
      const { F: P } = onSurf(s * 100, -24);
      K.cyl('trim', P, 0.006, -0.004, 0.0012, { c: 0.0008, seg: 16 });
      K.cyl('dark', P, 0.0034, 0, 0.002, { seg: 12 });
    }
  }
  let cam;
  {
    const d = rimDir(0, SW + 0.019),
      F = frame(S(d), N(d), [0, 1, -0.3]);
    const warp = (q) => {
      const w = F.p(q[0], q[1], 0),
        sp = S(norm(sub(w, C)));
      return [q[0], q[1], dot(sub(sp, F.o), F.z) + q[2]];
    };
    K.slab('trim', F, 0.016, 0.0075, 0.0074, -0.006, 0.0016, 0.001, { warp });
    const G = F.at(0, 0, 0.0012);
    K.ring('dark', G, 0.0042, 0.006, -0.002, 0.0018, { c: 0.0005, inner: true, seg: K.n(24, 8) });
    K.ball('lens', G.at(0, 0, -0.0032), 0.0055, { lo: 0.7, seg: 20, k: 5 });
    if (K.mid) {
      K.cyl('led', G.at(0.0105, 0, 0), 0.0012, -0.002, 0.0006, { seg: 8, c: 0.0003 });
      K.cyl('dark', G.at(-0.0105, 0, 0), 0.002, -0.002, 0.0006, { seg: 10 });
    }
    cam = { at: G.p(0, 0, 0.004), dir: norm(add(F.z, [0, -0.6, 0.6])) };
  }
  {
    const { F, warp } = onSurf(180, -22);
    K.slab('polymer', F, 0.036, 0.016, 0.012, -0.006, 0.0015, 0.001, { warp: warp() });
    if (K.mid)
      for (let k = -2; k <= 2; k++) {
        const H = F.at(k * 0.011, 0, 0);
        K.slab('trim', H, 0.0028, 0.009, 0.0027, -0.004, 0.002, 0.0004, { warp: warp(H), k: 2 });
      }
  }
  const nr = SK.RADII.neck;
  const nz = C[2] - 0.008,
    rc = [C[0], planeY(nz) + 0.001, nz];
  const up = norm([0, 1, 0.27]);
  const NF = mk(rc, [1, 0, 0], cross(up, [1, 0, 0]), up);
  const r0 = nr + 0.012,
    seg = K.n(64, 16),
    ell = { sx: 1.0, sy: 1.12, seg };
  K.lathe(
    'metal',
    NF,
    [
      [r0 - 0.008, -0.012],
      [r0 + 0.003, -0.012],
      [r0 + 0.005, -0.01],
      [r0 + 0.005, -0.006],
      [r0 + 0.003, -0.005],
      [r0 + 0.003, -0.003],
      [r0 + 0.006, -0.002],
      [r0 + 0.006, 0.003],
      [r0 + 0.004, 0.012],
      [r0 - 0.004, 0.02],
    ],
    ell,
  );
  K.lathe(
    'trim',
    NF,
    [
      [r0 + 0.0032, -0.0055],
      [r0 + 0.004, -0.005],
      [r0 + 0.004, -0.003],
      [r0 + 0.0032, -0.0025],
    ],
    ell,
  );
  if (K.fine)
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * TAU,
        c = Math.cos(a),
        sn = Math.sin(a);
      K.box(
        'dark',
        frame(NF.p(c * (r0 + 0.006), sn * (r0 + 0.006) * 1.12, 0.0005), norm(NF.d(c, sn, 0)), NF.z),
        0.004,
        0.0018,
        0.0012,
        0.0005,
      );
    }
  const CK = o.collarW ? new Kit(o.lod || 0) : K;
  {
    const nk = SK.BIND.neck,
      nu = K.fine ? 36 : 16,
      nv = K.fine ? 8 : 4,
      yEnd = Math.min(nk[1] - 0.035, rc[1] - 0.07);
    if (o.collarW) {
      let q = 0;
      CK.w = (p) => o.collarW(p, Math.floor(q++ / (nu + 1)) / nv);
    }
    CK.grid(
      'collar',
      nu,
      nv,
      (u, v) => {
        const a = u * TAU,
          c = Math.cos(a),
          sn = Math.sin(a);
        const top = NF.p(c * (r0 - 0.003), sn * (r0 - 0.003) * 1.12, -0.006);
        const rb = nr + 0.024,
          bot = [nk[0] + c * rb * 1.1, yEnd - 0.012 * Math.max(0, -sn), nk[2] - sn * rb * (sn > 0 ? 0.95 : 1.05)];
        const p = mix(top, bot, v),
          pinch = 1 - 0.04 * Math.sin(v * Math.PI);
        const ax = mix(rc, [nk[0], yEnd, nk[2]], v);
        return [ax[0] + (p[0] - ax[0]) * pinch, p[1], ax[2] + (p[2] - ax[2]) * pinch];
      },
      { cu: true, out: (p) => [0, p[1], nk[2]], ao: (u, v) => 0.6 + 0.4 * ss(0, 0.4, v) },
    );
  }
  return { K, CK, C, R, cam, lamp, neck: rc };
}
