//
//
import { RIDGES, CLIFFS, HERO } from '../../world/geo/vast.js';
import { rand, hash, mix, noise, sat, clamp } from './range/rutil.js';
import { ss } from './range/grid.js';

const NZ = noise(977),
  SX = -0.67,
  SZ = 0.74;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function build() {
  const R = rand(5150),
    segs = [];
  const put = (a, b, k, floor) => {
    const ex = b[0] - a[0],
      ez = b[2] - a[2],
      L = Math.hypot(ex, ez) || 1,
      ux = ex / L,
      uz = ez / L;
    const f = -uz * SX + ux * SZ,
      lit = 0.55 * k,
      sh = 0.8 * k;
    const [sl, sr] = f > 0 ? [lit, sh] : [sh, lit];
    const E = ((Math.max(a[1], b[1]) - floor + 20) / Math.min(sl, sr)) * 1.25;
    segs.push({
      x: a[0],
      z: a[2],
      y: a[1],
      g: (b[1] - a[1]) / L,
      ux,
      uz,
      L,
      sl,
      sr,
      bb: [Math.min(a[0], b[0]) - E, Math.min(a[2], b[2]) - E, Math.max(a[0], b[0]) + E, Math.max(a[2], b[2]) + E],
    });
  };
  for (const { crest: K, floor, k = 1 } of RIDGES) {
    const P = [];
    for (let i = 0; i < K.length - 1; i++) {
      const a = K[i],
        b = K[i + 1];
      P.push(a);
      const l = Math.hypot(b[0] - a[0], b[2] - a[2]),
        n = Math.max(1, Math.round(l / 220));
      for (let q = 1; q < n; q++) {
        const u = (q + (R() - 0.5) * 0.5) / n,
          j = ((R() - 0.5) * 0.5 * l) / n,
          p = a.map((v, c) => mix(v, b[c], u));
        P.push([p[0] - ((b[2] - a[2]) / l) * j, p[1] + ((R() - 0.5) * 0.12 * l) / n, p[2] + ((b[0] - a[0]) / l) * j]);
      }
    }
    P.push(K[K.length - 1]);
    for (let i = 0; i < P.length - 1; i++) put(P[i], P[i + 1], k, floor);
    for (let i = 0; i < P.length - 1; i++) {
      const p = P[i],
        q = P[i + 1],
        along = Math.atan2(q[2] - p[2], q[0] - p[0]);
      for (const side of [-1, 1]) {
        if (R() < 0.35) continue;
        const o = p.map((v, c) => mix(v, q[c], 0.2 + 0.6 * R())),
          hgt = o[1] - floor;
        if (hgt < 50) continue;
        let ang = along + side * (0.9 + 0.5 * R());
        const sun = Math.atan2(SZ, SX),
          term = sun + (Math.abs(wrap(sun + 1.5708 - ang)) < 1.5708 ? 1.5708 : -1.5708);
        const d = wrap(term - ang);
        if (Math.abs(d) < 1.1) ang += d * 0.5;
        const len = hgt * (0.8 + 0.9 * R());
        let c = o;
        for (let s = 0; s < 3; s++) {
          ang += (R() - 0.5) * 0.5;
          const l = len / 3;
          const nx = [
            c[0] + Math.cos(ang) * l,
            c[1] - l * [0.3, 0.45, 0.6][s] * (0.7 + 0.6 * R()),
            c[2] + Math.sin(ang) * l,
          ];
          put(c, nx, k * 1.1, floor);
          c = nx;
        }
      }
    }
  }
  return segs;
}
const SEGS = build(),
  BK = 256,
  BN = 64,
  B0 = -8192,
  buckets = Array.from({ length: BN * BN }, () => []);
for (const s of SEGS)
  for (let j = Math.max(0, ((s.bb[1] - B0) / BK) | 0); j <= Math.min(BN - 1, ((s.bb[3] - B0) / BK) | 0); j++)
    for (let i = Math.max(0, ((s.bb[0] - B0) / BK) | 0); i <= Math.min(BN - 1, ((s.bb[2] - B0) / BK) | 0); i++)
      buckets[j * BN + i].push(s);

export function ridgeHeight(x0, z0) {
  const x = x0 + 30 * NZ.n2(x0 / 400, z0 / 400),
    z = z0 + 30 * NZ.n2(z0 / 400 + 17, x0 / 400);
  const bi = Math.floor((x - B0) / BK),
    bj = Math.floor((z - B0) / BK);
  if (bi < 0 || bj < 0 || bi >= BN || bj >= BN) return -1e9;
  const L = buckets[bj * BN + bi];
  let best = -1e9;
  for (let i = 0; i < L.length; i++) {
    const s = L[i],
      px = x - s.x,
      pz = z - s.z,
      u = px * s.ux + pz * s.uz,
      e = u < 0 ? -u : u > s.L ? u - s.L : 0,
      top = s.y + s.g * (u < 0 ? 0 : u > s.L ? s.L : u);
    if (top <= best) continue;
    const c = pz * s.ux - px * s.uz;
    let d = Math.abs(c) * mix(s.sr, s.sl, ss(-15, 15, c));
    if (e > 0) {
      const q = e * 0.8;
      d = Math.max(d, q, 0.72 * (d + q));
    }
    d -= 0.0005 * Math.min(d, 400) * d;
    const v = top - d;
    if (v > best) best = v;
  }
  return best;
}

//
export const cliffInfo = { rock: 0, w: 0, lock: 0 };
const CL = CLIFFS.map((c) => {
  const l = Math.hypot(c.dir[0], c.dir[1]);
  return { ...c, fx: c.dir[0] / l, fz: c.dir[1] / l };
});
const smaxc = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
};
//
const BUTT = (() => {
  const R = rand(4242),
    o = [];
  let u = -900;
  while (u < 900) {
    const w = 25 + 70 * R() * R() + 10;
    o.push([u, w, (R() - 0.5) * 2, (R() - 0.5) * 2, R()]);
    u += w;
  }
  return o;
})();
function butt(u, k) {
  let lo = 0,
    hi = BUTT.length - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (BUTT[m][0] <= u) lo = m;
    else hi = m - 1;
  }
  const B = BUTT[lo],
    f = (u - B[0]) / B[1],
    N = BUTT[Math.min(BUTT.length - 1, lo + 1)];
  return mix(B[k], N[k], ss(0.8, 1, f));
}
//
//
export function cliffShape(x, z, h) {
  cliffInfo.rock = 0;
  cliffInfo.w = 0;
  cliffInfo.lock = 0;
  for (const c of CL) {
    const px = x - c.lip[0],
      pz = z - c.lip[2];
    if (Math.abs(px) > 1600 || Math.abs(pz) > 1600) continue;
    const a = px * c.fx + pz * c.fz,
      b = -px * c.fz + pz * c.fx,
      ab = Math.abs(b);
    const drop = c.lip[1] - c.foot,
      west = b > 0;
    const reach = west ? 520 : 480;
    const w = (1 - ss(reach * 0.55, reach, ab)) * ss(-1100, -600, a) * (1 - ss(drop * 1.2, drop * 2.8, a));
    if (w <= 0) continue;
    const off = ss(14, 50, ab),
      notch = 1 - ss(4, 16, ab);
    //
    const o = Math.max(0, ab - 30);
    const sweep = west ? -(0.15 * o + 0.0018 * o * o) : 0.5 * o + 0.001 * o * o;
    const rim =
      sweep + (30 * NZ.n2(b / 130, 3.3) + 20 * butt(b, 2)) * off + 12 * (1 - notch) + 0.004 * Math.min(ab, 40) ** 2;
    const face = a - rim;
    //
    const back = Math.max(0, -a),
      gb = 25 * NZ.n2(back / 220, 7.7) * ss(60, 300, back) - 0.25 * Math.max(0, back - 150);
    const side = Math.max(0, Math.abs(b - gb) - 8);
    const floorV = c.lip[1] + back * 0.2 + 0.00015 * back * back;
    //
    const lift = Math.min(side, 30) * 0.7 + Math.max(0, side - 30) * (west ? 0.3 : 0.45);
    const sink = west ? 0.5 * Math.max(0, side - 140) : 0;
    let bench =
      floorV +
      Math.min(lift, west ? 60 : 260) -
      sink +
      (25 * NZ.fbm(x / 200, z / 200, 3) +
        8 * butt(b, 3) * (1 - ss(0, 80, -face)) +
        0.12 * Math.min(300, Math.max(0, -face)) * ss(30, 150, side)) *
        ss(20, 90, ab);
    bench = mix(bench, smaxc(bench, h, 40), ss(40, 160, side));
    const taper = ss(west ? 140 : 90, reach * 0.75, ab + 60 * NZ.n2(b / 120, 2.2));
    const run = drop * (0.12 + 0.16 * off * butt(b, 4) + 1.4 * taper),
      talus = drop * (0.04 + 0.28 * ss(10, 120, ab) * (0.5 + butt(b + 30, 4)) + 0.25 * taper);
    const foot = c.foot + talus + (west ? 0.05 : 0.4) * Math.max(0, ab - 60);
    let t;
    if (face <= 0) t = bench;
    else if (face < run) {
      const u = face / run;
      //
      const lv = 0.35 + 0.25 * butt(b + 11, 4),
        q =
          u < lv
            ? u * 0.95
            : u < lv + 0.12
              ? lv * 0.95 + (u - lv) * 0.2
              : lv * 0.95 + 0.024 + ((u - lv - 0.12) / (0.88 - lv)) * (1 - lv * 0.95 - 0.024);
      t = mix(bench, foot, mix(u, q, off * ss(0.2, 0.5, butt(b + 50, 4))));
    } else {
      const d = face - run;
      t =
        foot -
        (foot - (c.foot + (west ? 0.05 : 0.4) * Math.max(0, ab - 60))) *
          (1 - Math.pow(sat(1 - d / (drop * 1.1)), 1.7)) +
        Math.max(0, ab - 8) * 0.2 * (1 - ss(0, drop * 1.5, face)) * (west ? 0.5 : 1.5);
      t += 6 * NZ.fbm(x / 60, z / 60, 2) * off;
    }
    if (face >= 0) t = mix(t, smaxc(t, h, 30), west ? ss(200, 420, ab) : ss(60, 220, ab));
    h = mix(h, t, w);
    cliffInfo.w = Math.max(cliffInfo.w, w);
    cliffInfo.rock = Math.max(cliffInfo.rock, w * (1 - taper) * ss(-6, 2, face) * (1 - ss(run, run + 14, face)));
    cliffInfo.lock = Math.max(
      cliffInfo.lock,
      w *
        Math.max(
          (1 - ss(40, 90, ab)) * (1 - ss(60, 120, Math.abs(face))),
          0.6 * (1 - taper) * (1 - ss(run, run + 40, face)) * ss(-30, 0, face),
        ),
    );
  }
  return h;
}

//
//
//
const HS = [];
{
  const R = HERO.rim;
  let acc = 0;
  for (let i = 0; i < R.length - 1; i++) {
    const a = R[i],
      b = R[i + 1],
      ex = b[0] - a[0],
      ez = b[1] - a[1],
      L = Math.hypot(ex, ez);
    HS.push({ x: a[0], z: a[1], ux: ex / L, uz: ez / L, L, acc, a, b });
    acc += L;
  }
}
export const heroInfo = { d: 0, top: 0, along: 0, run: 0, bench: 0, v: 0 };
export function heroAt(x, z) {
  let best = 1e9,
    sg = 1,
    S = HS[0],
    U = 0,
    nx = 0,
    nz = 0;
  for (let i = 0; i < HS.length; i++) {
    const s = HS[i],
      px = x - s.x,
      pz = z - s.z,
      t = px * s.ux + pz * s.uz,
      u = t < 0 ? 0 : t > s.L ? s.L : t,
      dx = px - s.ux * u,
      dz = pz - s.uz * u,
      d = dx * dx + dz * dz;
    if (d < best - 1e-4) {
      best = d;
      S = s;
      U = u;
      nx = s.uz;
      nz = -s.ux;
      sg = s.uz * dx - s.ux * dz >= 0 ? 1 : -1;
    } else if (d < best + 1e-4) {
      nx += s.uz;
      nz -= s.ux;
      sg = nx * dx + nz * dz >= 0 ? 1 : -1;
    }
  }
  const f = U / S.L,
    I = heroInfo;
  I.d = Math.sqrt(best) * sg;
  I.along = S.acc + U;
  I.top = mix(S.a[2], S.b[2], f);
  I.run = mix(S.a[3], S.b[3], f);
  I.bench = mix(S.a[4], S.b[4], f);
  return I;
}
//
export function heroSection(d, run, bench, along) {
  const q = d / run + 0.05 * NZ.n2(along / 22, 3.3);
  if (q <= 0) return 1;
  const b = bench + 0.1 * NZ.n2(along / 35, 5.1),
    w = 0.02 + 0.14 * sat(0.4 + 1.5 * NZ.n2(along / 40, 1.7));
  const ap = 0.2 + 0.14 * sat(0.5 + 1.5 * NZ.n2(along / 55, 7.9));
  const f1 = 0.1 + 0.1 * sat(0.5 + NZ.n2(along / 28, 9.1)),
    f2 = f1 + w,
    f3 = f2 + 0.1 + 0.08 * sat(0.5 + NZ.n2(along / 33, 4.2));
  if (q < f1) return 1 - (1 - b - 0.05) * (q / f1);
  if (q < f2) return b + 0.05 - (0.05 * (q - f1)) / w;
  if (q < f3) return b - ((b - ap) * (q - f2)) / (f3 - f2);
  const t = sat((q - f3) / (1 - f3));
  return ap * (1 - t) * (1 - t);
}
