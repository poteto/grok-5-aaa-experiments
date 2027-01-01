import { L, mainRoof, mix, clamp } from '../layout.js';
import { X, cross } from './kit.js';
import { D, frame, mainCurve } from './arch-geo.js';
import {
  PI,
  TAU,
  section,
  rectS,
  iSec,
  bulbT,
  mirrorP,
  sweepS,
  cube,
  spinAt,
  cb,
  ring,
  arc,
  l2,
  d2,
  onXY,
  onF,
} from './arch-iron-geo.js';
import { proto, finial, bracket } from './arch-iron-cast.js';
import { ZS, fsec, vbar, hbar, roofPath, along, extZ, roofPanes, dirty, gutter, downpipe } from './arch-iron-parts.js';
import { door } from './arch-iron-gables.js';
import { arcade, girder } from './arch-frame-parts.js';

const depthAt = (s, T) => {
  const u = s / T,
    e = Math.abs(u - 0.55) / 0.55;
  return 0.4 + 0.18 * e * e;
};

function rib(Cv, s0, s1, pur, kind) {
  return proto('vrib' + kind, (q) => {
    sweepS(q, roofPath(Cv, s0, s1, 0, 0.9, 0.07), iSec(0.12, 0.08, -0.02, 0.02, 0.012, true), ZS, { cap: true });
    const inner = Array.from({ length: 45 }, (_, i) => {
      const s = mix(s0, s1, i / 44);
      return Cv.p3(s, 0, -depthAt(s, Cv.total));
    });
    sweepS(
      q,
      inner,
      section(
        mirrorP([
          [0.02, -0.025],
          [0.03, -0.01],
          [0.06, 0],
          [0.06, 0.025],
          [0.014, 0.025],
          [0.016, 0.08],
          [0, 0.08],
        ]),
        0.4,
      ),
      ZS,
      { cap: true },
    );
    const O = (s) => {
        const p = Cv.p3(s, 0, -0.08);
        return [p[0], p[1]];
      },
      I = (s) => {
        const p = Cv.p3(s, 0, -depthAt(s, Cv.total) + 0.05);
        return [p[0], p[1]];
      };
    for (let k = 0; k < pur.length - 1; k++) {
      const a = pur[k],
        b = pur[k + 1],
        n = Math.max(1, Math.round((b - a) / 0.6));
      for (let i = 0; i < n; i++) {
        const u = mix(a, b, i / n),
          v = mix(a, b, (i + 1) / n);
        cb(q, [O(u), I(u)], 0.035, 0.035);
        cb(q, [O(u), I(v)], 0.036, 0.02);
        cb(q, [I(u), O(v)], 0.036, 0.026);
        const c = l2(l2(O(u), I(u), 0.5), l2(O(v), I(v), 0.5), 0.5),
          r = Math.min(d2(O(u), I(u)), v - u) * 0.3;
        ring(q, c[0], c[1], r, 0.028, 0.036, 12);
      }
    }
    cb(q, [O(s1 - 0.02), I(s1 - 0.02)], 0.06, 0.06);
    cb(q, [O(s0), I(s0)], 0.06, 0.06);
  });
}

const SILL = 0.82,
  GB = +(L.eave - 0.4).toFixed(2),
  GT = +(L.eave - 0.04).toFixed(2);
const ROWS = [SILL, 1.7, 2.6, 3.5, 4.3, 4.7, 5.25, GB];
const UPROWS = [GT, 7.0, 7.8, 8.6, 9.4, 10.2, 11.6];
const BIG = new Set([2.6, 4.3, 4.7, GB, GT, 7.8]);
const head = (r) => proto('vh' + r, (q) => cb(q, arc(0, 0, r, 0, PI, 8), 0.026, 0.032));
const eyelet = (r) =>
  proto('ve' + r, (q) => {
    ring(q, 0, 0, r, 0.026, 0.034, 12);
  });

function lights(m, G, F, a, b, y0, top, o = {}) {
  const W = b - a,
    n = Math.max(2, 2 * Math.round(W / 0.76)),
    w = W / n,
    T = typeof top === 'function' ? top : () => top;
  const fine = fsec(0.032, 0.045, 0.01),
    mid = fsec(0.055, 0.07, 0.02),
    bigS = fsec(0.075, 0.09, 0.025);
  const rows = [y0, ...[...ROWS, ...(o.upper ? [GB, ...UPROWS] : [])].filter((r) => r > y0 + 0.3)];
  const band = (lo, hi) => Math.abs(hi - lo - 0.4) < 0.05;
  m.paint();
  const open = !!o.vents?.includes(a),
    vt = 2.6,
    h2 = n / 2;
  for (let i = 1; i < n; i++) {
    const x = a + i * w;
    vbar(m, F, x, open && i !== h2 ? vt : y0, T(x), i === h2 ? mid : fine);
  }
  if (open)
    for (let k = 0; k < 4; k++) {
      const q = W / 4,
        right = k % 2,
        hu = a + (k + right) * q + (right ? -0.05 : 0.05),
        an = 1.05 + 0.12 * ((k * 3 + Math.round(a) + 12) & 3);
      const sg = right ? -1 : 1,
        c = Math.cos(an),
        sn = Math.sin(an),
        A = [F.A[0] * c * sg - F.N[0] * sn, 0, F.A[2] * c * sg - F.N[2] * sn],
        N = [F.N[0] * c + F.A[0] * sn * sg, 0, F.N[2] * c + F.A[2] * sn * sg];
      const Fc = frame(F.p(hu, 0, -0.04), A, N),
        w2 = q - 0.1,
        lo = y0 + 0.08,
        hi = vt - 0.05,
        cs = fsec(0.045, 0.04, 0);
      m.paint();
      for (const u of [0, w2]) vbar(m, Fc, u, lo, hi, cs);
      vbar(m, Fc, w2 / 2, lo, hi, fine);
      for (const y of [lo, 1.7, hi]) hbar(m, Fc, 0, w2, y, y === 1.7 ? fine : cs);
      for (const u of [0, w2 / 2]) G.flat(Fc, u, u + w2 / 2, lo, hi, hi, 0, dirty(G.i, 0.05, hu, lo));
    }
  const wq = Math.round((w / 2) * 200) / 200;
  for (let j = 0; j < rows.length - 1; j++) {
    const lo = rows[j],
      hi = rows[j + 1];
    if (j) {
      let p = a,
        q = b;
      if (typeof top === 'function') {
        while (p < q && top(p) < lo) p += 0.02;
        while (q > p && top(q) < lo) q -= 0.02;
      }
      if (lo !== GT && !(open && lo < vt))
        hbar(m, F, p, q, lo, BIG.has(lo) ? bigS : fsec(0.038, 0.05, 0.012), 0, 0, false);
    }
    for (let i = 0; i < n; i++) {
      const u = a + i * w,
        v = u + w,
        tu = T(u),
        tv = T(v);
      if (Math.max(tu, tv) <= lo + 0.02 || (open && hi <= vt)) continue;
      const e0 = clamp(tu, lo, hi),
        e1 = clamp(tv, lo, hi);
      G.flat(
        F,
        u,
        v,
        lo,
        Math.max(e0, lo + 0.001),
        Math.max(e1, lo + 0.001),
        0,
        dirty(G.i, j || y0 > 2 ? 0.02 : 0.08, u + F.O[0] * 3, lo),
      );
      if (tu < hi || tv < hi) continue;
      if (band(lo, hi))
        m.put(eyelet(Math.min(0.19, Math.round((w / 2 - 0.01) * 100) / 100)), onF(F, u + w / 2, (lo + hi) / 2, 0.012));
      else if (o.heads?.includes(hi)) m.put(head(wq), onF(F, u + w / 2, hi - w / 2 - 0.03, 0.012));
    }
  }
  if (o.upper) hbar(m, F, a, b, GT, bigS);
}

const pilaster = (h, marks) =>
  proto(`vpil${h},${marks}`, (q) => {
    const r = 0.06;
    spinAt(
      q,
      [0, 0, 0],
      [
        [0.1, 0],
        [0.1, 0.12],
        [0.08, 0.16],
        [0.085, 0.2],
        [r, 0.25],
      ],
      12,
    );
    spinAt(
      q,
      [0, 0, 0],
      [
        [r, 0.25],
        [r * 0.92, h - 0.28],
      ],
      20,
      { mod: (a) => (Math.round((a / TAU) * 20) % 2 ? 0.88 : 1.03) },
    );
    for (const y of marks)
      spinAt(
        q,
        [0, 0, 0],
        [
          [r * 0.95, y - 0.06],
          [0.085, y - 0.03],
          [0.085, y + 0.03],
          [r * 0.9, y + 0.06],
        ],
        12,
      );
    spinAt(
      q,
      [0, 0, 0],
      [
        [r * 0.9, h - 0.3],
        [0.075, h - 0.27],
        [0.075, h - 0.24],
        [0.06, h - 0.22],
        [0.08, h - 0.14],
        [0.11, h - 0.07],
        [0.11, h - 0.05],
      ],
      16,
      { mod: (a, i) => (i === 4 || i === 5 ? 1 + 0.1 * Math.cos(a * 8) : 1) },
    );
    cube(q, [0, h - 0.03, 0], [0.24, 0.06, 0.24]);
  });
const onWall = (F, u, y, d) => X.basis(F.N, [0, 1, 0], cross(F.N, [0, 1, 0]), F.p(u, y, d));

const archBay = (W, H) => {
  const w = +W.toFixed(2),
    h = +H.toFixed(2);
  return proto(`varch${w},${h}`, (q) => arcade(q, w, h, { w: 0.07, t: 0.055, gap: 0.16 }));
};

function order(m, G, F, xs, y0, o = {}) {
  const top = o.top || (() => GT);
  const spr = o.spring,
    pil = pilaster(+(GB - y0).toFixed(2), [+(spr - y0).toFixed(2)]);
  xs.forEach((x, i) => {
    {
      m.paint();
      if (o.top) vbar(m, F, x, y0, top(x), fsec(0.12, 0.13, 0.03), 0, 0, false);
      else vbar(m, F, x, y0, GT, fsec(0.12, 0.13, 0.03));
      m.put(pil, onWall(F, x, y0, 0.12));
    }
    if (i === xs.length - 1) return;
    const a = x + 0.06,
      b = xs[i + 1] - 0.06,
      W = b - a,
      door0 = o.door === i ? D.doorTop + 0.05 : y0;
    lights(m, G, F, x, xs[i + 1], door0, o.top || GT, o);
    if (!o.top) G.flat(F, x, xs[i + 1], GB, GT, GT);
    m.paint();
    m.put(girder(xs[i + 1] - x, 0.36, 1, 0.12), onF(F, x, GT, 0.14));
    m.put(archBay(W - 0.12, GB - spr), onF(F, a + 0.06, spr, 0.14));
  });
}

function gable(m, G, Cv, F, xs, y0, o) {
  const top = (x) => mainRoof(x) - 0.02;
  m.paint();
  order(m, G, F, xs, y0, { ...o, top, upper: true });
  sweepS(m, roofPath(Cv, 0, Cv.total, F.O[2] + F.N[2] * 0.03, 0.8, 0.06), rectS(0.06, -0.14, 0.02), ZS, { cap: true });
}

export function buildVault(K) {
  const m = K.iron,
    G = K.glass,
    Cv = mainCurve(),
    T = Cv.total,
    ev = L.eave;
  m.paint();
  const s0 = 0.3,
    sR = Cv.sAtX(L.ridgeX),
    nW = 3,
    nE = 5,
    pur = [];
  for (let i = 0; i <= nW; i++) pur.push(mix(s0, sR, i / nW));
  for (let i = 1; i <= nE; i++) pur.push(mix(sR, T - 0.06, i / nE));
  const zw = L.z0,
    ze = L.z1;
  const R0 = rib(Cv, s0, T - 0.03, pur, 0);
  for (const z of D.ribs) {
    const end = Math.abs(z) > 8.9,
      zz = z < -8.9 ? z + 0.12 : z > 8.9 ? z - 0.12 : z;
    m.paint();
    m.put(R0, X.translate(0, 0, zz));
    const sy = Cv.p3(s0, 0, -depthAt(s0, T))[1];
    cube(m, [L.x0 + 0.2, (sy + L.wallTop) / 2 - 0.1, zz], [0.4, L.wallTop - sy + 0.3, 0.2]);
    if (!end) m.put(bracket(1.3, 1.3, { maxN: 2 }), onXY(L.x0 + 0.2, sy - 0.2, z));
  }
  m.paint();
  const ps = bulbT(0.09, 0.11, -0.04),
    pi = iSec(0.12, 0.15, -0.04, 0.02, 0.012, true);
  pur.forEach((s, i) => {
    if (i < pur.length - 1) along(m, Cv, s, zw - 0.3, ze, i % 3 === 0 ? pi : ps);
  });
  for (let z = zw + 1.5; z < ze; z += 3) sweepS(m, roofPath(Cv, 0.2, T, z, 1.2, 0.08), bulbT(0.075, 0.1, -0.03), ZS);
  extZ(
    m,
    section([
      [0, -0.08],
      [0.25, -0.08],
      [0.3, 0],
      [0.3, 0.2],
      [0, 0.12],
    ]),
    -9.35,
    ze + 0.05,
    3,
    true,
    L.x0,
    L.wallTop,
  );
  extZ(
    m,
    section(
      mirrorP([
        [0, -0.03],
        [0.18, -0.035],
        [0.18, -0.005],
        [0.05, 0.06],
      ]),
    ),
    -9.4,
    ze + 0.1,
    3,
    true,
    L.ridgeX,
    L.crown,
  );
  for (const z of [-9.35, ze + 0.08]) m.put(finial(0.8, 0.08), X.translate(L.ridgeX, L.crown, z));
  const nl = 8,
    lw = 3 / nl,
    bar = roofPath(Cv, 0.2, T, 0, 1.4, 0.09, 0);
  const barS = section(
    [
      [0.012, -0.05],
      [0.024, -0.006],
      [0, 0.014],
      [-0.024, -0.006],
      [-0.012, -0.05],
    ],
    -0.2,
  );
  const BP = proto('vbar', (q) => sweepS(q, bar, barS, ZS)),
    tr = rectS(0.02, -0.04, 0.0, 0, true);
  for (let k = 0; k < pur.length - 1; k++) {
    const a = pur[k],
      b = pur[k + 1],
      n = Math.max(1, Math.round((b - a) / 0.85));
    for (let i = 1; i < n; i++) along(m, Cv, mix(a, b, i / n), zw - 0.3, ze, tr, { step: 9.2 });
  }
  for (let b = 0; b < 6; b++) {
    const z0 = zw + b * 3;
    m.paint();
    for (let i = 0; i < nl; i++) {
      const za = z0 + i * lw;
      if (i && i !== nl / 2) m.put(BP, X.translate(0, 0, za));
      for (let k = 0; k < pur.length - 1; k++) {
        const a = k ? pur[k] : 0.2,
          c = k === pur.length - 2 ? T : pur[k + 1],
          east = a >= sR - 1e-6;
        roofPanes(
          G,
          Cv,
          b === 0 && i === 0 ? za - 0.3 : za,
          za + lw,
          east ? c : a,
          east ? a : c,
          0.85,
          (j) => dirty(G.i, 0.02, za, a + j),
          1,
        );
      }
    }
  }
  const E = frame([L.x1, 0, 0], [0, 0, 1], [-1, 0, 0]);
  m.paint();
  hbar(m, E, zw, ze, SILL + 0.02, fsec(0.08, 0.13, 0.03), 0, 3);
  extZ(
    m,
    section(
      mirrorP([
        [0, -0.04],
        [0.1, -0.04],
        [0.12, 0],
        [0.12, 0.08],
        [0, 0.08],
      ]),
    ),
    zw - 0.3,
    ze + 0.05,
    3,
    true,
    L.x1 - 0.05,
    ev,
  );
  gutter(m, L.x1 + 0.06, ev - 0.12, zw - 0.3, ze + 0.1);
  order(m, G, E, D.ribs, SILL, { spring: 4.7, heads: [3.5], vents: [-3, 3, 6] });
  cube(m, [L.x1 - 0.02, (L.partBrick + ev) / 2, -9.2], [0.16, ev - L.partBrick, 0.4]);
  for (const z of [-5.5, 6.5]) downpipe(m, L.x1 + 0.22, ev - 0.12, z, L.x1 + 0.08, L.x1 + 0.4);
  const N = frame([0, 0, D.gableZ], [1, 0, 0], [0, 0, 1]),
    c = L.archX;
  m.paint();
  hbar(m, N, L.x0, L.x1, L.partBrick + 0.04, fsec(0.1, 0.14, 0.03));
  gable(m, G, Cv, N, [L.x0 + 0.1, c - 1.15, c + 1.15, c + 3.4, c + 5.6, L.x1 - 0.08], L.partBrick, {
    spring: 5.0,
    heads: [7.8],
  });
  sweepS(m, roofPath(Cv, 0, T, (L.z0 + D.gableZ) / 2 - 0.05, 1.2, 0.1), rectS(0.22, -0.005, 0.015), ZS);
  const S = frame([0, 0, L.z1], [1, 0, 0], [0, 0, -1]),
    pa = D.doorX - D.doorHW - 0.05,
    pb = D.doorX + D.doorHW + 0.05;
  m.paint();
  for (const [a, b] of [
    [L.x0, pa],
    [pb, L.x1],
  ])
    hbar(m, S, a, b, SILL + 0.02, fsec(0.08, 0.13, 0.03));
  gable(m, G, Cv, S, [L.x0 + 0.15, -2.6, pa, pb, 3.85, L.x1 - 0.1], SILL, { spring: 4.7, door: 2, heads: [3.5, 7.8] });
  for (const x of [pa, pb]) vbar(m, S, x, 0, SILL + 0.02, fsec(0.12, 0.13, 0.03));
  hbar(m, S, pa, pb, D.doorTop + 0.05, fsec(0.12, 0.16, 0.03), 0, 0, true);
  const C = { glass: G, br: m },
    hd = (w) => proto('vdh' + w.toFixed(3), (q) => cb(q, arc(0, 0, w / 2, 0, PI, 6), 0.022, 0.03));
  for (const s of [-1, 1]) {
    const an = s < 0 ? 1.25 : 0.95,
      c = Math.cos(an),
      q = Math.sin(an);
    door(
      C,
      m,
      frame([D.doorX + s * (D.doorHW - 0.005), 0, L.z1], [-s * c, 0, q], [-s * q, 0, -c]),
      D.doorHW - 0.012,
      hd,
    );
  }
}
