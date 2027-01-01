import { X, add, sub, scale, madd, dot, cross, len, norm, mix3, makeRng } from '../../gen/kit.js';
import { noise, fbm, clamp, mix, ss } from '../../layout.js';
import {
  Obj,
  TAU,
  cmix,
  ck,
  sc3,
  lathe,
  ball,
  rod,
  dome,
  hexNut,
  surf,
  sheet,
  spline,
  tube,
  rope,
  timber,
  blk,
  strap,
  clod,
  plate,
  fillet,
  torus,
  ringPts,
  seat,
  settle,
} from '../../gen/props-geo.js';
import { C, mk, woodCol, brassCol, potShape, pot, potStack, saucer, trowel, label } from '../../gen/props-tools.js';
import { LOAM, WOODS, soft, boards, iron, nail, logn, mound, crock } from './goods.js';

const PI = Math.PI,
  H90 = PI / 2,
  sin = Math.sin,
  cos = Math.cos;
const DIRT = [0.055, 0.042, 0.03],
  ALGAE = [0.06, 0.07, 0.034];
const n3 = (p, f, sd) => noise(p[0] * f + sd + p[1] * f * 0.6, p[2] * f + p[1] * f * 0.8 - sd, 3);

function soilDisc(o, rng, r, y, { dome: dm = 0.015, wet = 0.4, moss = 0.15, seg = 24, rows = 5 } = {}) {
  const sd = rng() * 30,
    m = o.s('soil', LOAM, [0, moss, wet, rng()], 0.9, 0),
    pr = [];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows;
    pr.push([r * (1 - t), y - 0.008 + (dm + 0.008) * sin(t * 1.57)]);
  }
  lathe(m, pr, seg, {
    crease: -1,
    dy: (a, q, yy, i) => (i && q > 0 ? (noise(cos(a) * q * 22 + sd, sin(a) * q * 22, 4) - 0.5) * 0.03 : 0),
    col: (q, yy, a, i, c) => {
      sc3(c, LOAM, 0.85 + 0.5 * noise(cos(a) * q * 15 + sd, sin(a) * q * 15, 2));
      c[3] = i ? 1 : 0.6;
    },
  });
  for (let i = 0; i < 10; i++) {
    const [x, z] = rng.inDisc();
    m.col = ck(LOAM, rng.range(0.8, 1.4));
    clod(m, [x * r * 0.8, y + dm * 0.6, z * r * 0.8], logn(rng, r * 0.04, 0.5), i + sd, 0.6, 5);
  }
}

export function barrel(rng, { R = 0.32, H = 0.5, paint = null, fill = 'soil', handles = true, bulge = 0.12 } = {}) {
  return mk((o) => {
    const sd = rng() * 40,
      n = Math.round(clamp((TAU * R) / 0.085, 16, 26)),
      th = 0.026,
      mat = paint ? 'paint' : 'wood';
    const rr = (y) => R * (1 - bulge + bulge * sin(clamp(y / H, 0, 1) * 1.75));
    const base = paint || ck(rng.pick(WOODS), 1.05);
    const rows = 6,
      ys = Array.from({ length: rows + 1 }, (_, i) => (H * i) / rows);
    const hoops = [0.14, 0.5, 0.84].map((k) => H * k);
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU + 0.006,
        a1 = ((i + 1) / n) * TAU - 0.006,
        top = H + rng.range(-0.006, 0.004),
        off = rng.range(-0.002, 0.003);
      const col = ck(paint ? base : cmix(base, C.grey, rng.range(0.1, 0.6)), rng.range(0.8, 1.15)),
        s2 = rng() * 20;
      const m = o.s(mat, col, [paint ? 0.45 : 0.25, 0.08, 0.15, rng()], 1, 0.4);
      const pr = ys.map((y) => [rr(y) + off, y === H ? top : y]);
      pr.push(
        [rr(H) + off - 0.006, top + 0.004],
        [rr(H) - th + 0.005, top + 0.004],
        [rr(H) - th, top - 0.004],
        [rr(H * 0.7) - th, H * (fill === 'soil' ? 0.78 : 0.15)],
      );
      lathe(m, pr, 3, {
        a0,
        a1,
        crease: 0.5,
        uvr: R,
        v0: s2,
        bump: (a, r, y, k) => (k <= rows ? 0.004 * sin(((a - a0) / (a1 - a0)) * PI) : 0),
        col: (r, y, a, k, c) => {
          const u = y / H,
            q = fbm(cos(a) * 3 + sd, sin(a) * 3 + u * 3, 5, 2),
            edge = Math.abs((a - a0) / (a1 - a0) - 0.5) * 2;
          if (k > rows + 3) {
            sc3(c, cmix(col, DIRT, 0.6));
            c[3] = 0.6;
            c[6] = 0.6;
            return;
          }
          const low = ss(0.42, 0, u + (q - 0.5) * 0.3);
          let rust = 0;
          for (const h of hoops)
            rust = Math.max(
              rust,
              ss(h - 0.09, h, y) * (y < h + 0.02 ? 1 : 0) * ss(0.4, 0.7, noise(a * 14 + sd, h * 9, 2)),
            );
          let v = cmix(ck(col, 0.85 + 0.3 * q), cmix(DIRT, ALGAE, 0.5), low * 0.7);
          v = cmix(v, [0.09, 0.05, 0.03], rust * 0.45);
          if (k > rows) v = cmix(v, paint ? [0.17, 0.12, 0.08] : ck(col, 1.2), 0.4);
          sc3(c, v, 1 - 0.25 * edge);
          c[3] = 1 - 0.3 * edge - 0.2 * low;
          c[4] = clamp(c[4] + 0.3 * low + (k > rows ? 0.5 : 0) + (q - 0.5) * 0.5, 0, 1);
          c[5] = 0.05 + 0.45 * low;
          c[6] = 0.1 + 0.4 * low;
        },
      });
    }
    lathe(
      o.s('matte', [0.03, 0.025, 0.02], [0, 0, 0, 0.5], 0.5, 0),
      [
        [rr(0) - 0.012, 0.005],
        [rr(H * 0.5) - 0.012, H * 0.5],
        [rr(H) - 0.012, H - 0.01],
      ],
      16,
    );
    for (const h of hoops) {
      const w = 0.04,
        im = o.s('iron', [0.06, 0.05, 0.045], [0.75, 0.05, 0.2, rng()], 1, 0.3),
        r0 = rr(h) + 0.006,
        r1 = rr(h + w) + 0.006;
      lathe(
        im,
        [
          [r0 - 0.006, h],
          [r0 + 0.004, h + 0.003],
          [r1 + 0.004, h + w - 0.003],
          [r1 - 0.006, h + w],
        ],
        40,
        {
          crease: 0.5,
          v0: 1,
          col: (r, y, a, k, c) => {
            const q = noise(cos(a) * 4 + sd, sin(a) * 4 + h * 7, 6);
            sc3(c, cmix([0.05, 0.045, 0.04], [0.11, 0.055, 0.03], ss(0.35, 0.7, q)));
            c[4] = 0.6 + 0.4 * q;
          },
        },
      );
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU + h * 5,
          d = [cos(a), 0, -sin(a)];
        dome(im, [d[0] * (r0 + 0.004), h + w / 2, d[2] * (r0 + 0.004)], d, 0.008, 0.005, 6);
      }
    }
    if (handles)
      for (const s of [0, PI]) {
        const f = o.R(0, 0, 0, s),
          im = iron(f, rng),
          y = H * 0.68,
          r = rr(y) + 0.008;
        blk(im, [r, y + 0.02, 0], [0.01, 0.07, 0.05], 0.003);
        tube(
          im,
          Array.from({ length: 17 }, (_, i) => {
            const a = (i / 16) * TAU;
            return [r + 0.012 + 0.012 * (1 - cos(a)), y - 0.03 + 0.05 * cos(a), 0.05 * sin(a)];
          }),
          0.008,
          6,
          { closed: true },
        );
      }
    if (fill === 'water') {
      lathe(
        o.s('glossy', [0.02, 0.028, 0.024], [0, 0, 1, 0.3], 0.7, 0),
        [
          [rr(H * 0.82) - th + 0.005, H * 0.82],
          [0, H * 0.82],
        ],
        28,
      );
      return { top: H * 0.82, r: rr(H) - th };
    }
    const top = H - 0.05;
    soilDisc(o, rng, rr(top) - th + 0.006, top, { dome: 0.02, moss: 0.25 });
    return { top, r: rr(top) - th };
  });
}

export function caisse(rng, { S = 0.62, H = 0.6, paint = [0.2, 0.23, 0.19] } = {}) {
  return mk((o) => {
    const h = S / 2,
      p = 0.075,
      sd = rng() * 30,
      y0 = 0.09;
    const pc = (col, s2) => (u, q, n, c) => {
      const a = n3(q, 5, sd + s2),
        b = n3(q, 17, s2),
        low = ss(0.3, 0, q[1] + (a - 0.5) * 0.2),
        hi = ss(H - 0.12, H, q[1]);
      let v = ck(col, 0.86 + 0.25 * a);
      v = cmix(v, cmix(DIRT, ALGAE, 0.45), low * 0.65);
      v = cmix(v, DIRT, 0.35 * hi * ss(0.45, 0.7, b) + (n[1] > 0.7 ? 0.15 : 0));
      sc3(c, v);
      c[4] = clamp(0.25 + 0.5 * low + 0.5 * hi + (a - 0.5) * 0.9 + (c[7] > 0.3 ? 0.3 : 0), 0, 1);
      c[5] = 0.4 * low;
      c[6] = 0.05 + 0.3 * low;
      c[3] *= 1 - 0.2 * low;
    };
    const T = (f, a, b, w, t, opt = {}) => {
      const col = ck(paint, rng.range(0.92, 1.06)),
        m = f.s('paint', col, [0.3, 0.05, 0.05, rng()], 1, 0.4);
      timber(m, a, b, w, t, { bev: 0.006, worn: 0.003, n: 5, sw: 1, ...opt, col: pc(col, rng() * 9) });
    };
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const x = a * (h - p / 2),
          z = b * (h - p / 2);
        T(o, [x, 0, z], [x, H + 0.03, z], p, p, { up: [0, 0, 1], n: 6 });
        const f = o.T(x, H + 0.03, z),
          col = ck(paint, 1.02),
          m = f.s('paint', col, [0.5, 0.1, 0.05, rng()], 1, 0.4),
          k = p / 0.075;
        lathe(
          m,
          [
            [0.03, 0],
            [0.034, 0.008],
            [0.03, 0.016],
            [0.016, 0.024],
            [0.016, 0.032],
            [0.03, 0.045],
            [0.036, 0.065],
            [0.03, 0.085],
            [0.016, 0.098],
            [0, 0.102],
          ].map(([r, y]) => [r * k, y * k]),
          14,
          {
            crease: 0.5,
            col: (r, y, an, i, c) => {
              sc3(
                c,
                cmix(col, [0.17, 0.12, 0.08], 0.35 * ss(0.07, 0.1, y / k)),
                0.9 + 0.15 * noise(an * 2, y * 40 + sd),
              );
              c[4] = 0.5 + 0.4 * ss(0.05, 0.1, y / k);
            },
          },
        );
      }
    for (let k = 0; k < 4; k++) {
      const f = o.R(0, 0, 0, k * H90),
        e = h - p,
        z = h - 0.03;
      T(f, [-e, y0 + 0.045, z], [e, y0 + 0.045, z], 0.045, 0.09);
      T(f, [-e, H - 0.05, z], [e, H - 0.05, z], 0.05, 0.1);
      const nb = 4,
        bw = (2 * e) / nb;
      for (let i = 0; i < nb; i++) {
        const x = -e + (i + 0.5) * bw;
        T(f, [x, y0 + 0.08, z - 0.015], [x, H - 0.09, z - 0.015], bw - 0.004, 0.022, { up: [0, 0, 1], n: 5 });
      }
      const i0 = e - 0.05,
        j0 = y0 + 0.14,
        j1 = H - 0.15,
        zz = z;
      T(f, [-i0, j0, zz], [i0, j0, zz], 0.02, 0.025, { n: 3 });
      T(f, [-i0, j1, zz], [i0, j1, zz], 0.02, 0.025, { n: 3 });
      for (const s of [-1, 1]) T(f, [s * i0, j0, zz], [s * i0, j1, zz], 0.025, 0.02, { up: [0, 0, 1], n: 3 });
      const im = iron(f, rng);
      for (const s of [-1, 1])
        for (const y of [y0 + 0.045, H - 0.05]) {
          blk(im, [s * (e + 0.005), y, h - 0.004 + 0.004], [0.11, 0.03, 0.008], 0.002);
          for (const d of [-0.035, 0.04]) nail(im, [s * (e + 0.005 + d), y, h + 0.004], [0, 0, 1], 0.008);
        }
      if (k % 2 === 0) {
        const y = (j0 + j1) / 2 + 0.04;
        dome(im, [0, y, z - 0.004], [0, 0, 1], 0.03, 0.012, 10);
        tube(im, ringPts([0, y - 0.045, z + 0.012], [0, 0.15, 1], 0.05, 16), 0.008, 6, { closed: true });
      }
    }
    const top = H - 0.05,
      sdm = o.s('soil', LOAM, [0, 0.25, 0.4, rng()], 0.9, 0),
      w = h - 0.05;
    surf(
      sdm,
      10,
      10,
      (u, v) => {
        const x = mix(-w, w, u),
          z = mix(-w, w, v),
          e = Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 2;
        return [x, top + 0.025 * (1 - e * e) + 0.02 * (noise(x * 20 + sd, z * 20, 3) - 0.5), z, x, z];
      },
      {
        up: [0, 1, 0],
        col: (u, v, q, c) => {
          sc3(c, LOAM, 0.85 + 0.5 * noise(q[0] * 15, q[2] * 15));
        },
      },
    );
    return { top, r: w };
  });
}

export function urn(rng, { s = 1, ped = 0, lime = 0.35 } = {}) {
  return mk((o0) => {
    const o = o0.at(X.scale(s)),
      sd = rng() * 50,
      base = ck([0.2, 0.098, 0.062], rng.range(0.9, 1.05)),
      pale = [0.27, 0.22, 0.18];
    const tone = (r, y, a, c, cav = 0) => {
      const ca = cos(a),
        sa = sin(a),
        n1 = fbm(ca * 2.5 + sd, sa * 2.5 + y * 5, 3, 3),
        n2 = noise(ca * 8 + sd, sa * 8 + y * 16, 7);
      const streak = ss(0.55, 0.8, noise(a * 9 + sd, y * 1.5, 11)) * ss(0.85, 0.5, y);
      const low = ss(0.45, 0.05, y + (n1 - 0.5) * 0.3);
      let k = ck(base, 0.88 + 0.24 * n2);
      k = cmix(k, ck(pale, 0.85 + 0.25 * n1), lime * ss(0.45, 0.7, n1 + (n2 - 0.5) * 0.3) * (1 - cav * 0.6));
      k = cmix(k, [0.07, 0.045, 0.03], clamp(streak * 0.45 + cav * 0.45 + low * 0.4, 0, 0.8));
      k = cmix(k, ALGAE, clamp(low * 0.6 * ss(0.35, 0.65, n2) + cav * 0.3 * ss(0.4, 0.7, n1), 0, 0.8));
      sc3(c, k);
      c[3] = 1 - 0.35 * cav;
      c[4] = 0.04 + 0.1 * lime * n1;
      c[5] = 0.05 + 0.4 * low + 0.3 * cav;
      c[6] = 0.1 + 0.35 * low;
    };
    let Y0 = 0;
    if (ped > 0) {
      const m = o.s('clay', base, [0.05, 0.1, 0.1, rng()], 1, 0.15),
        col = (u, q, n, c) => tone(0, q[1] * 0.8, Math.atan2(q[2], q[0]), c, n[1] < -0.5 ? 0.6 : 0);
      blk(m, [0, 0.04, 0], [0.52, 0.12, 0.52], 0.015, { col, n: 4, sw: 2 });
      blk(m, [0, 0.115, 0], [0.46, 0.04, 0.46], 0.012, { col, n: 4 });
      blk(m, [0, (0.13 + ped - 0.08) / 2, 0], [0.36, ped - 0.2, 0.36], 0.01, { col, n: 5, sw: 2, sv: 2 });
      blk(m, [0, ped - 0.085, 0], [0.42, 0.04, 0.42], 0.01, { col, n: 4 });
      blk(m, [0, ped - 0.035, 0], [0.5, 0.07, 0.5], 0.015, { col, n: 4, sw: 2 });
      Y0 = ped;
    }
    const f = o.T(0, Y0, 0),
      m = f.s('clay', base, [0.05, 0.08, 0.1, rng()], 1, 0.15);
    blk(m, [0, 0.03, 0], [0.36, 0.07, 0.36], 0.012, {
      n: 4,
      sw: 2,
      col: (u, q, n, c) => tone(0, q[1], Math.atan2(q[2], q[0]), c),
    });
    const P = [
      [0.15, 0.06],
      [0.165, 0.075],
      [0.168, 0.095],
      [0.155, 0.11],
      [0.13, 0.118],
      [0.125, 0.13],
      [0.1, 0.15],
      [0.082, 0.18],
      [0.074, 0.215],
      [0.078, 0.245],
      [0.095, 0.262],
      [0.118, 0.272],
      [0.124, 0.285],
      [0.118, 0.298],
      [0.1, 0.308],
      [0.1, 0.318],
    ];
    const g0 = P.length;
    for (let i = 0; i <= 10; i++) {
      const t = i / 10,
        a = t * 1.45;
      P.push([0.11 + 0.19 * sin(a), 0.325 + 0.2 * (1 - cos(a))]);
    }
    const g1 = P.length - 1;
    P.push(
      [0.312, 0.505],
      [0.322, 0.515],
      [0.322, 0.535],
      [0.312, 0.545],
      [0.296, 0.55],
      [0.288, 0.58],
      [0.282, 0.62],
      [0.284, 0.66],
      [0.294, 0.695],
      [0.315, 0.722],
      [0.34, 0.738],
      [0.356, 0.748],
      [0.364, 0.765],
      [0.362, 0.785],
      [0.35, 0.798],
      [0.325, 0.8],
      [0.305, 0.79],
    );
    const inI = P.length;
    P.push([0.29, 0.77], [0.275, 0.72]);
    const gad = (a, i) => {
      if (i < g0 || i > g1) return 0;
      const t = (i - g0) / (g1 - g0),
        w = ss(0, 0.25, t) * ss(1, 0.8, t);
      return w * (Math.pow(Math.abs(sin(a * 10)), 0.55) - 0.6);
    };
    const cav = (a, i) =>
      i >= g0 && i <= g1 ? clamp(-gad(a, i) * 2.2, 0, 1) : i === 4 || i === 14 || i === g1 + 5 ? 0.6 : 0;
    lathe(m, P, 100, {
      crease: 0.55,
      uvr: 0.3,
      renorm: true,
      bump: (a, r, y, i) => 0.022 * gad(a, i) + (i === g1 + 2 || i === g1 + 3 ? 0.006 * sin(a * 50) : 0),
      col: (r, y, a, i, c) => {
        if (i >= inI) {
          sc3(c, cmix(base, DIRT, 0.6));
          c[3] = 0.6;
          return;
        }
        tone(r, y, a, c, cav(a, i));
      },
    });
    for (const s2 of [0, PI]) {
      const hm = f.R(0, 0, 0, s2).get('clay');
      tube(
        hm,
        spline(
          [
            [0.3, 0.5, 0],
            [0.37, 0.52, 0],
            [0.41, 0.6, 0],
            [0.4, 0.69, 0],
            [0.35, 0.72, 0],
            [0.31, 0.7, 0],
          ],
          0.02,
        ),
        (t) => 0.026 - 0.008 * sin(t * PI),
        8,
        { col: (t, d, q, c) => tone(0, q[1], s2 + t, c, 0.15) },
      );
    }
    soilDisc(f, rng, 0.285, 0.745, { dome: 0.03, moss: 0.25 });
    return { top: (Y0 + 0.755) * s, r: 0.33 * s };
  });
}

export function hanger(rng, { R = 0.26, H = 0.22, hang = 1.5 } = {}) {
  return mk((o) => {
    const sd = rng() * 20,
      moss = [0.1, 0.105, 0.05];
    const rad = (t) => R * Math.sqrt(Math.max(0.03, 1 - (1 - t) ** 2 * 0.95));
    const sm = o.s('soil', moss, [0, 0.8, 0.5, rng()], 1, 0),
      pr = [[0, 0.004]];
    for (let i = 0; i <= 8; i++) pr.push([rad(i / 8), (H * i) / 8]);
    pr.push([R * 0.97, H + 0.03], [R * 0.75, H + 0.06], [R * 0.4, H + 0.075], [0, H + 0.08]);
    lathe(sm, pr, 24, {
      crease: -1,
      renorm: true,
      bump: (a, r, y) => (noise(cos(a) * 3 + sd, sin(a) * 3 + y * 20, 3) - 0.45) * 0.05,
      col: (r, y, a, i, c) => {
        const n = noise(cos(a) * 5 + sd, sin(a) * 5 + y * 30, 8);
        sc3(c, cmix([0.07, 0.055, 0.035], moss, 0.4 + 0.6 * n), 1 + 0.8 * n);
        c[3] = 0.85 + 0.15 * Math.min(1, y / H);
        c[5] = 0.4 + 0.6 * n;
      },
    });
    const im = o.s('iron', [0.055, 0.05, 0.045], [0.55, 0.1, 0.2, rng()], 1, 0.3);
    const P = (a, t, e = 0.012) => {
      const r = rad(t) + e;
      return [cos(a) * r, H * t, -sin(a) * r];
    };
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      tube(
        im,
        [0, 0.15, 0.3, 0.5, 0.75, 1].map((t) => P(a, t, t ? 0.014 : 0)),
        0.005,
        4,
      );
    }
    for (const [t, r] of [
      [1, 0.01],
      [0.66, 0.005],
      [0.36, 0.005],
      [0.12, 0.006],
    ])
      tube(
        im,
        Array.from({ length: 29 }, (_, i) => P((i / 28) * TAU, t, 0.016)),
        r,
        5,
        { closed: true },
      );
    for (let i = 0; i < 22; i++) {
      const t = rng.range(0.2, 1),
        a = rng() * TAU;
      sm.col = ck(cmix([0.08, 0.065, 0.04], [0.1, 0.11, 0.05], rng()), 1.3);
      clod(sm, P(a, t, 0.004), rng.range(0.02, 0.04), i + sd, 0.9, 6);
    }
    const link = (c, d, k, L = 0.05) => {
      const side = norm(cross(d, k % 2 ? [1, 0, 0.3] : [0.3, 0, 1])),
        w = 0.013,
        pts = [];
      for (let i = 0; i <= 8; i++) {
        const a = (i / 8) * TAU;
        pts.push(madd(madd(c, d, cos(a) * L * 0.62), side, sin(a) * w));
      }
      tube(im, pts, 0.0045, 3, { closed: true });
    };
    const chain = (a, b) => {
      const d = sub(b, a),
        l = len(d),
        n = Math.max(1, Math.round(l / 0.05)),
        u = scale(d, 1 / l);
      for (let i = 0; i < n; i++) link(madd(a, u, ((i + 0.5) * l) / n), u, i, l / n);
    };
    const apex = [0, H + 0.62, 0];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.4,
        p = P(a, 1, 0.016);
      tube(im, ringPts(add(p, [0, 0.015, 0]), [-sin(a), 0, -cos(a)], 0.018, 8), 0.004, 3, { closed: true });
      chain(add(p, [0, 0.03, 0]), add(apex, [p[0] * 0.08, -0.02, p[2] * 0.08]));
    }
    tube(im, ringPts(add(apex, [0, 0.02, 0]), [0, 0, 1], 0.035, 12), 0.007, 5, { closed: true });
    const topY = Math.max(hang, apex[1] + 0.3);
    chain(add(apex, [0, 0.055, 0]), [0, topY - 0.12, 0]);
    tube(
      im,
      spline(
        [
          [0, topY - 0.1, 0],
          [0.025, topY - 0.12, 0],
          [0.03, topY - 0.08, 0],
          [0, topY - 0.05, 0],
          [-0.03, topY - 0.02, 0],
          [-0.02, topY + 0.02, 0],
          [0.02, topY + 0.03, 0],
        ],
        0.012,
      ),
      0.008,
      5,
      { tip: 2 },
    );
    return { top: H + 0.05, r: R, bake: { flat: false, k: 0.7 } };
  });
}

export function hamper(rng, { A = 0.34, B = 0.24, H = 0.36, flare = 1.12, fill = 'straw', q = 1 } = {}) {
  return mk((o) => {
    const sd = rng() * 20,
      col = [0.15, 0.105, 0.062],
      N = Math.round((28 * q) / 2) * 2,
      pitch = 0.016 / q,
      rows = Math.round(H / pitch);
    const E = (a, t, e = 0) => {
      const k = mix(0.86, flare, Math.pow(t, 0.8)) + 0.03 * sin(t * PI);
      return [cos(a) * (A * k + e), t * H, -sin(a) * (B * k + e)];
    };
    const tone = (p, c, k = 1) => {
      const n = n3(p, 6, sd),
        low = ss(0.14, 0, p[1] + (n - 0.5) * 0.1);
      sc3(c, cmix(ck(col, (0.75 + 0.45 * n) * k), DIRT, low * 0.6));
      c[5] = 0.15 + 0.5 * low;
      c[3] *= 1 - 0.2 * low;
    };
    const core = soft(o, 'straw', ck(col, 0.4), rng, 0.3, 0.3);
    surf(core, 32, 4, (u, v) => [...E(u * TAU, v, -0.006), u * 1.8, v * H], { wrap: true, out: [0, H / 2, 0] });
    surf(core, 32, 4, (u, v) => [...E(u * TAU, v, -0.014), u * 1.8, v * H], {
      wrap: true,
      flip: true,
      col: (u, v, p, c) => {
        c[3] = 0.5 + 0.4 * v;
      },
    });
    const m = soft(o, 'straw', col, rng, 0.3, 0.1, 0.05);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      tube(
        m,
        [0, 0.33, 0.66, 1].map((t) => E(a, t, 0)),
        0.006,
        4,
      );
    }
    const seg = N * 2;
    for (let j = 0; j < rows; j++) {
      const t = (j + 0.5) / rows,
        k = rng.range(0.8, 1.15),
        ph = (j % 2) * PI;
      const pts = Array.from({ length: seg + 1 }, (_, i) => {
        const a = (i / seg) * TAU;
        return E(a, t + 0.004 * sin(a * 3 + j), 0.007 * cos((i / 2) * PI + ph));
      });
      tube(m, pts, pitch * 0.52, 3, { closed: true, flat: 0.8, hint: [0, 1, 0], col: (u, d, p, c) => tone(p, c, k) });
    }
    for (const [t, r] of [
      [1, 0.016],
      [0.01, 0.012],
    ])
      for (let s = 0; s < 2; s++) {
        const pts = Array.from({ length: 97 }, (_, i) => {
          const a = (i / 96) * TAU,
            b = a * 24 + s * PI,
            p = E(a, t, cos(b) * r * 0.5);
          p[1] += sin(b) * r * 0.5 + (t < 0.1 ? r : 0);
          return p;
        });
        tube(m, pts, r * 0.7, 5, { closed: true, col: (u, d, p, c) => tone(p, c, 1.15) });
      }
    for (const s of [-1, 1])
      for (let w = 0; w < 2; w++) {
        const x = s * A * flare,
          pts = [];
        for (let i = 0; i <= 14; i++) {
          const a = (i / 14) * PI;
          pts.push([
            x + s * (0.01 + 0.03 * sin(a)) + 0.006 * sin(i * 2 + w * 3),
            H - 0.03 + 0.13 * sin(a),
            0.08 * cos(a) + 0.006 * cos(i * 2 + w * 3),
          ]);
        }
        tube(m, pts, 0.011, 5, { col: (u, d, p, c) => tone(p, c, 1.2) });
      }
    surf(
      core,
      24,
      1,
      (u, v) => {
        const p = E(u * TAU, 0);
        return [p[0] * (1 - v), 0.01, p[2] * (1 - v)];
      },
      { up: [0, -1, 0] },
    );
    const top = H * 0.72;
    if (fill) {
      const st = soft(o, 'straw', [0.2, 0.16, 0.09], rng, 0.3, 0.2);
      surf(
        st,
        24,
        5,
        (u, v) => {
          const p = E(u * TAU, 0.72, -0.01),
            k = 1 - v;
          return [
            p[0] * k,
            top + 0.03 * v + 0.03 * (noise(p[0] * k * 20 + sd, p[2] * k * 20, 2) - 0.5),
            p[2] * k,
            p[0] * k,
            p[2] * k,
          ];
        },
        {
          up: [0, 1, 0],
          wrap: true,
          col: (u, v, p, c) => {
            sc3(c, [0.19, 0.15, 0.085], 0.7 + 0.6 * noise(p[0] * 30, p[2] * 30));
            c[3] = 0.6 + 0.4 * v;
          },
        },
      );
      for (let i = 0; i < 40; i++) {
        const [x, z] = rng.inDisc(),
          a = rng() * TAU,
          l = rng.range(0.06, 0.14),
          c0 = [x * A * 0.8, top + 0.03, z * B * 0.8];
        st.col = ck([0.22, 0.17, 0.1], rng.range(0.7, 1.2));
        tube(
          st,
          [
            c0,
            [c0[0] + cos(a) * l * 0.5, c0[1] + 0.015, c0[2] + sin(a) * l * 0.5],
            [c0[0] + cos(a) * l, c0[1] + rng.range(-0.01, 0.03), c0[2] + sin(a) * l],
          ],
          0.0025,
          3,
        );
      }
    }
    return { top, r: B };
  });
}

export function trug(rng, { A = 0.27, B = 0.16, H = 0.15 } = {}) {
  return mk((o) => {
    const sd = rng() * 20,
      willow = [0.2, 0.135, 0.078],
      chest = [0.13, 0.082, 0.046];
    const P = (a, t, e = 0) => {
      const c = cos(a),
        s = sin(a),
        q = Math.pow(sin(t * H90), 0.75),
        rim = H + 0.035 * c * c;
      const k = 0.25 + 0.75 * q,
        y = 0.02 + (rim - 0.02) * (1 - cos(t * H90));
      return [c * (A * mix(0.55, 1, q) + e), y - e * (1 - t), s * (B * k + e)];
    };
    const cf =
      (col, s2, dark = 0) =>
      (u, v, p, c) => {
        const n = n3(p, 6, s2),
          low = ss(0.09, 0, p[1]);
        sc3(c, cmix(ck(col, 0.88 + 0.24 * n), DIRT, clamp(dark + low * 0.5 + ss(0.55, 0.8, n) * 0.25, 0, 0.85)));
        c[4] = 0.2 + 0.2 * n;
        if (dark) c[3] = 0.75;
      };
    const nb = 5;
    for (let i = 0; i < nb; i++) {
      const col = ck(willow, rng.range(0.85, 1.1)),
        s2 = rng() * 9,
        t0 = i / nb - 0.03,
        t1 = (i + 1) / nb;
      const m = o.s('wood', col, [0.3, 0.03, 0.1, rng()], 1, 0.3);
      const f = (u, v, e) => {
        const p = P(u * TAU, Math.max(0, mix(t0, t1, v)), e + 0.003 * (1 - v));
        return [p[0], p[1], p[2], v * 0.06, u * 1.4];
      };
      surf(m, 48, 3, (u, v) => f(u, v, 0.003), { wrap: true, out: [0, H * 1.3, 0], col: cf(col, s2) });
      surf(m, 40, 2, (u, v) => f(u, v, -0.002), { wrap: true, flip: false, col: cf(col, s2, 0.4) });
    }
    const m0 = o.get('wood');
    surf(
      m0,
      40,
      1,
      (u, v) => {
        const p = P(u * TAU, 0);
        return [p[0] * (1 - v), p[1], p[2] * (1 - v), p[2], p[0]];
      },
      { up: [0, -1, 0] },
    );
    surf(
      m0,
      40,
      1,
      (u, v) => {
        const p = P(u * TAU, 0);
        return [p[0] * (1 - v), p[1] + 0.005, p[2] * (1 - v), p[2], p[0]];
      },
      { up: [0, 1, 0], col: cf(willow, 1, 0.5) },
    );
    const wm = o.s('wood', chest, [0.5, 0, 0.05, rng()], 1, 0.3),
      wc = (t, k, p, n, c) => {
        const q = n3(p, 12, sd);
        sc3(c, cmix(ck(chest, 0.85 + 0.4 * q), [0.19, 0.13, 0.085], 0.4 * ss(H + 0.1, H + 0.2, p[1])));
        c[4] = 0.5 + 0.4 * ss(H + 0.1, H + 0.2, p[1]);
      };
    strap(
      wm,
      Array.from({ length: 49 }, (_, i) => P((i / 48) * TAU, 1, 0.006)),
      0.028,
      0.011,
      [0, 1, 0],
      { col: wc, bev: 0.003 },
    );
    const hp = [];
    for (let i = 0; i <= 10; i++) hp.push(P(-H90, 1 - i / 10, 0.012));
    for (let i = 0; i <= 10; i++) hp.push(P(H90, i / 10, 0.012));
    for (let i = 1; i < 18; i++) {
      const a = (i / 18) * PI;
      hp.push([0, H + 0.19 * Math.pow(sin(a), 0.85), (B + 0.012) * cos(a)]);
    }
    hp.push(hp[0]);
    strap(wm, hp, 0.034, 0.01, [1, 0, 0], { col: wc, bev: 0.004 });
    for (const s of [-1, 1])
      timber(wm, [s * A * 0.4, 0.012, -B * 0.5], [s * A * 0.4, 0.012, B * 0.5], 0.03, 0.024, { n: 1, bev: 0.003 });
    const bm = o.s('brass', C.brass, [0.4, 0, 0, 0.3]);
    for (let i = 0; i < 16; i++) {
      const a = ((i + 0.5) / 16) * TAU,
        d = norm([cos(a) * B, 0, sin(a) * A]);
      dome(bm, P(a, 1, 0.012), d, 0.004, 0.002, 5);
    }
    const sm = o.s('soil', LOAM, [0, 0.1, 0.3, rng()], 0.8, 0);
    surf(
      sm,
      24,
      4,
      (u, v) => {
        const p = P(u * TAU, 0.62, -0.004),
          k = 1 - v;
        return [
          p[0] * k,
          H * 0.5 + 0.03 * v + 0.02 * (noise(p[0] * k * 25 + sd, p[2] * k * 25, 3) - 0.5),
          p[2] * k,
          p[0] * k,
          p[2] * k,
        ];
      },
      { up: [0, 1, 0], wrap: true },
    );
    return { top: H * 0.6, r: B };
  });
}

export function canes(rng, { n = 22, L = 1.5, R = 0.06 } = {}) {
  return mk((o) => {
    const m = o.s('wood', [0.2, 0.15, 0.08], [0.3, 0.05, 0.05, rng()], 1, 0.2);
    for (let i = 0; i < n; i++) {
      const a = i * 2.4,
        d = R * Math.sqrt((i + 0.5) / n),
        l = L * rng.range(0.85, 1.08),
        r = rng.range(0.007, 0.011),
        col = ck(cmix([0.22, 0.17, 0.09], [0.13, 0.12, 0.07], rng()), rng.range(0.8, 1.15));
      const b = [cos(a) * d * 1.5, 0, sin(a) * d * 1.5],
        mid = [cos(a) * d, L * 0.55, sin(a) * d],
        t = [cos(a + 0.3) * d * 1.9, l, sin(a + 0.3) * d * 1.9];
      const pts = [];
      for (let k = 0; k <= 10; k++) {
        const u = ((k / 10) * l) / L;
        pts.push(u < 0.55 ? mix3(b, mid, u / 0.55) : mix3(mid, t, (u - 0.55) / (l / L - 0.55)));
      }
      const ph = rng() * 3;
      m.ex = [0.3, 0.05, 0.05, rng()];
      tube(m, pts, (u) => r * (1 - 0.35 * u), 5, {
        cap: true,
        col: (u, dd, p, c) => {
          const node = (p[1] / 0.28 + ph) % 1 < 0.2 ? 0.75 : 1;
          sc3(c, cmix(col, DIRT, 0.6 * ss(0.25, 0, p[1])), node);
        },
      });
    }
    const tw = o.s('rope', C.twine, [0.1, 0, 0, rng()]);
    for (const y of [L * 0.55, L * 0.3]) {
      const rr = y > L * 0.4 ? R + 0.008 : R * 1.25 + 0.008;
      tube(
        tw,
        Array.from({ length: 49 }, (_, i) => {
          const a = (i / 12) * TAU;
          return [cos(a) * rr, y + i * 0.0006, sin(a) * rr];
        }),
        0.005,
        4,
      );
    }
    return { bake: { k: 0.6 } };
  });
}

export function hoseCoil(
  rng,
  {
    R = 0.26,
    turns = 5,
    tail = [
      [0.5, 0.2],
      [0.8, 0.1],
      [1.1, 0.35],
    ],
  } = {},
) {
  return mk((o) => {
    const r = 0.014,
      col = [0.075, 0.036, 0.028],
      sd = rng() * 9,
      m = o.s('glossy', col, [0.6, 0.05, 0.4, rng()], 1, 0),
      pts = [];
    const N = turns * 28;
    for (let i = 0; i <= N; i++) {
      const t = i / 28,
        a = t * TAU,
        lay = Math.floor(t / 2.5),
        k = (t % 2.5) / 2.5;
      const rr = R + (lay % 2 ? 1 - k : k) * 0.07 + 0.02 * sin(a * 2 + t + sd) + 0.012 * sin(t * 2.3);
      pts.push([
        cos(a) * rr + 0.02 * sin(t * 1.3 + sd),
        r + lay * r * 1.7 + 0.006 * sin(a * 3 + t),
        sin(a) * rr * 0.92,
      ]);
    }
    const e = pts[N],
      d = norm(sub(e, pts[N - 1]));
    const T = spline([e, [e[0] + d[0] * 0.2, r, e[2] + d[2] * 0.2], ...tail.map(([x, z]) => [x, r, z])], 0.05);
    for (const p of T.slice(1)) pts.push([p[0], Math.max(r, p[1]), p[2]]);
    tube(m, pts, r, 7, {
      cap: true,
      col: (t, dd, p, c) => {
        const q = n3(p, 8, sd);
        sc3(c, cmix(ck(col, 0.8 + 0.4 * q), DIRT, 0.5 * ss(0.5, 0.8, q) + 0.3 * ss(0, -1, dd[1])));
        c[4] = 0.5 + 0.4 * q;
      },
    });
    const z = pts[pts.length - 1],
      u = norm(sub(z, pts[pts.length - 3]));
    rod(
      o.s('brass', C.brass, [0.5, 0, 0.3, rng()], 1, 0.3),
      madd(z, u, -0.01),
      add(z, u),
      [
        [0.018, 0],
        [0.02, 0.01],
        [0.02, 0.04],
        [0.016, 0.045],
        [0.015, 0.1],
        [0.009, 0.15],
        [0.011, 0.155],
        [0.011, 0.165],
        [0.005, 0.165],
      ],
      12,
      { col: brassCol(sd, 0.9, 0.6) },
    );
    return { bake: { k: 0.6 } };
  });
}

export function besom(rng, L = 1.45) {
  return mk((o) => {
    const ash = [0.16, 0.11, 0.07],
      w = o.s('wood', ash, [0.5, 0, 0, rng()], 1, 0.2);
    rod(
      w,
      [0, 0.25, 0],
      [0, L, 0],
      [
        [0.016, 0],
        [0.017, 0.4],
        [0.016, L - 0.27],
        [0.012, L - 0.25],
        [0, L - 0.245],
      ],
      8,
      {
        uvr: 0.016,
        col: (r, y, a, i, c) => {
          sc3(c, cmix(DIRT, ash, ss(0, 0.4, y)), 0.9 + 0.2 * noise(a * 2, y * 6));
          c[4] = 0.4 + 0.5 * ss(0.6, 0.9, y);
        },
      },
    );
    const m = soft(o, 'fibre', [0.09, 0.065, 0.045], rng, 0.3, 0.2);
    lathe(
      m,
      [
        [0.1, 0.03],
        [0.1, 0.15],
        [0.06, 0.35],
        [0.03, 0.5],
        [0.018, 0.55],
      ],
      10,
      { sz: 0.7, col: (r, y, a, i, c) => sc3(c, [0.06, 0.045, 0.03]) },
    );
    for (let i = 0; i < 70; i++) {
      const a = rng() * TAU,
        k = rng.range(0.5, 1.25),
        top = rng.range(0.45, 0.58),
        bot = rng.range(0, 0.06),
        pts = [];
      for (let j = 0; j <= 5; j++) {
        const t = j / 5,
          y = mix(top, bot, t),
          rr = mix(0.025, 0.14 * k, Math.pow(t, 1.1)) * (1 + 0.1 * sin(t * 9 + i));
        pts.push([cos(a + t * 0.3) * rr, y, sin(a + t * 0.3) * rr * 0.7]);
      }
      m.col = ck([0.1, 0.072, 0.05], rng.range(0.7, 1.3));
      tube(m, pts, (t) => 0.004 * (1 - 0.6 * t), 3);
    }
    const tw = o.s('metal', [0.12, 0.1, 0.09], [0.7, 0, 0, 0.4]);
    for (const [y, r] of [
      [0.36, 0.068],
      [0.46, 0.045],
    ])
      tube(
        tw,
        Array.from({ length: 25 }, (_, i) => {
          const a = (i / 12) * TAU;
          return [cos(a) * r, y + i * 0.0005, sin(a) * r * 0.72];
        }),
        0.003,
        3,
      );
  });
}

export function crate(rng, { W = 0.6, D = 0.4, H = 0.3, lid = false, base = null } = {}) {
  return mk((o) => {
    const col = base || ck(rng.pick(WOODS), 1.15),
      B = boards(
        o,
        rng,
        col,
        { foot: 0, grey: 0.4, dirt: (p, n) => 0.35 * ss(0.12, 0, p[1]) + (n[1] > 0.7 ? 0.2 : 0) },
        'wood',
        [0.2, 0.1, 0.1],
      );
    const t = 0.016,
      post = 0.035,
      nb = Math.max(2, Math.round(H / 0.1)),
      bh = (H - 0.02) / nb;
    for (const s of [-1, 1]) {
      for (const e of [-1, 1])
        B(
          [s * (W / 2 - t - post / 2), 0, e * (D / 2 - t - post / 2)],
          [s * (W / 2 - t - post / 2), H, e * (D / 2 - t - post / 2)],
          post,
          post,
          { n: 2, up: [0, 0, 1] },
        );
      for (let i = 0; i < nb; i++) {
        const y = 0.015 + (i + 0.5) * bh,
          j = rng.range(-0.004, 0.004);
        B([-W / 2, y + j, s * (D / 2 - t / 2)], [W / 2, y, s * (D / 2 - t / 2)], t, bh - 0.014, { n: 4 });
        if (i === nb - 1) {
          B(
            [s * (W / 2 - t / 2), y - bh * 0.25, -D / 2 + t],
            [s * (W / 2 - t / 2), y - bh * 0.25, D / 2 - t],
            t,
            bh * 0.45,
            { n: 2 },
          );
          for (const e of [-1, 1])
            B(
              [s * (W / 2 - t / 2), y + bh * 0.2, e * (D / 2 - t)],
              [s * (W / 2 - t / 2), y + bh * 0.2, e * 0.06],
              t,
              bh * 0.45,
              { n: 1 },
            );
        } else
          B([s * (W / 2 - t / 2), y, -D / 2 + t], [s * (W / 2 - t / 2), y + j, D / 2 - t], t, bh - 0.014, { n: 3 });
        const im = iron(o, rng);
        nail(im, [(i % 2 ? 1 : -1) * (W / 2 - 0.035), y, (s * D) / 2], [0, 0, s], 0.005);
        nail(im, [(i % 2 ? -1 : 1) * (W / 2 - 0.035), y, (s * D) / 2], [0, 0, s], 0.005);
      }
    }
    for (let i = 0; i < 4; i++) {
      const z = mix(-D / 2, D / 2, (i + 0.5) / 4);
      B([-W / 2 + t, 0.012, z], [W / 2 - t, 0.012, z], D / 4 - 0.01, 0.014, { n: 1, bev: 0 });
      if (lid) B([-W / 2, H + 0.008, z], [W / 2, H + 0.008, z], D / 4 - 0.006, 0.016, { n: 4 });
    }
    if (lid)
      for (const s of [-1, 1])
        B([s * W * 0.32, H + 0.024, -D / 2 + 0.01], [s * W * 0.32, H + 0.024, D / 2 - 0.01], 0.05, 0.016, { n: 2 });
    return { top: lid ? H + 0.016 : 0.02, floor: 0.02 };
  });
}

export function trestle(rng, { W = 1.0, D = 0.5, H = 0.32 } = {}) {
  return mk((o) => {
    const B = boards(
      o,
      rng,
      [0.12, 0.09, 0.065],
      { foot: 0, grey: 0.5, dirt: (p, n) => (n[1] > 0.7 ? 0.35 : 0.15) },
      'wood',
      [0.25, 0.2, 0.25],
    );
    for (const s of [-1, 1]) {
      const x = s * (W / 2 - 0.1);
      for (const e of [-1, 1])
        B([x, 0, e * (D / 2 - 0.02)], [x, H - 0.03, e * (D / 2 - 0.08)], 0.045, 0.045, { n: 3, up: [0, 0, 1] });
      B([x, H - 0.055, -D / 2], [x, H - 0.055, D / 2], 0.045, 0.05, { n: 2 });
      B([x, 0.1, -D / 2 + 0.04], [x, 0.1, D / 2 - 0.04], 0.03, 0.04, { n: 1 });
    }
    B([-W / 2 + 0.1, 0.1, 0], [W / 2 - 0.1, 0.1, 0], 0.04, 0.035, { n: 3 });
    const n = 5;
    for (let i = 0; i < n; i++) {
      const z = mix(-D / 2, D / 2, (i + 0.5) / n);
      B([-W / 2 + rng.range(0, 0.02), H - 0.015, z], [W / 2 - rng.range(0, 0.02), H - 0.015, z], D / n - 0.018, 0.028, {
        n: 6,
      });
    }
    return { top: H };
  });
}

export function bin(rng, { W = 0.8, D = 0.6, H = 0.6 } = {}) {
  return mk((o) => {
    const B = boards(
      o,
      rng,
      [0.11, 0.08, 0.058],
      { foot: 0, grey: 0.5, dirt: (p) => 0.5 * ss(0.5, 0.1, p[1]) },
      'wood',
      [0.3, 0.25, 0.3],
    );
    for (const s of [-1, 1])
      for (const e of [-1, 1])
        B([(s * W) / 2, 0, (e * D) / 2], [(s * W) / 2, H + 0.05, (e * D) / 2], 0.06, 0.06, { n: 4, up: [0, 0, 1] });
    const n = 4,
      bh = H / n;
    for (let i = 0; i < n; i++) {
      const y = (i + 0.5) * bh;
      B([-W / 2, y, -D / 2], [W / 2, y, -D / 2], 0.025, bh - 0.008, { n: 5 });
      for (const s of [-1, 1]) B([(s * W) / 2, y, -D / 2], [(s * W) / 2, y, D / 2], 0.025, bh - 0.008, { n: 4 });
      if (i < 2) B([-W / 2, y, D / 2], [W / 2, y + (i ? 0.01 : 0), D / 2], 0.025, bh - 0.008, { n: 5 });
    }
    const hx = W / 2 - 0.02,
      hz = D / 2 - 0.02;
    const h = mound(
      o,
      rng,
      hx,
      hz,
      (x, z) =>
        mix(H * 0.95, bh * 1.7, ss(-hz, hz, z)) * (1 - 0.15 * (x / hx) ** 2) -
        0.08 * Math.exp(-((x - 0.1) ** 2 + (z - 0.1) ** 2) / 0.03),
      { cell: 0.03, clods: 60, cs: 0.016, wet: 0.3, repose: 0.8 },
    );
    return { top: H * 0.7, h };
  });
}

export function stool(rng, { H = 0.46, R = 0.17 } = {}) {
  return mk((o) => {
    const col = [0.14, 0.1, 0.07],
      m = o.s('wood', col, [0.5, 0.05, 0.05, rng()], 1, 0.4);
    lathe(
      m,
      [
        [0, H - 0.04],
        [R - 0.01, H - 0.04],
        [R, H - 0.03],
        [R, H - 0.01],
        [R - 0.012, H],
        [R * 0.5, H - 0.006],
        [0, H - 0.008],
      ],
      24,
      {
        crease: 0.5,
        col: (r, y, a, i, c) => {
          const q = noise(cos(a) * r * 20, sin(a) * r * 20, 3);
          sc3(c, cmix(ck(col, 0.8 + 0.4 * q), DIRT, 0.4 * ss(0.5, 0.8, q)));
          c[4] = i > 4 ? 0.8 : 0.3;
        },
      },
    );
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU,
        d = [cos(a), 0, sin(a)];
      rod(
        m,
        [d[0] * R * 1.15, 0, d[2] * R * 1.15],
        [d[0] * R * 0.6, H - 0.03, d[2] * R * 0.6],
        [
          [0.016, 0],
          [0.02, 0.1],
          [0.024, H * 0.6],
          [0.018, H - 0.03],
        ],
        8,
        { col: (r, y, an, k, c) => sc3(c, cmix(DIRT, col, ss(0, 0.2, y))) },
      );
      const b = a + TAU / 3,
        e = [cos(b), 0, sin(b)],
        rr = R * 0.98;
      rod(m, [d[0] * rr, 0.16, d[2] * rr], [e[0] * rr, 0.16, e[2] * rr], 0.011, 6);
    }
    return { top: H };
  });
}

export function syringe(rng) {
  return mk((o) => {
    const f = o.R(-0.2, 0.024, 0, 0, 0, -H90),
      bm = f.s('brass', C.brass, [0.5, 0, 0.2, rng()], 1, 0.3);
    lathe(
      bm,
      [
        [0, 0],
        [0.02, 0],
        [0.024, 0.005],
        [0.024, 0.02],
        [0.021, 0.025],
        [0.021, 0.36],
        [0.024, 0.365],
        [0.024, 0.38],
        [0.012, 0.4],
        [0.03, 0.43],
        [0.03, 0.44],
        [0, 0.445],
      ],
      14,
      { col: brassCol(rng() * 9, 0.9, 0.5), crease: 0.6 },
    );
    rod(f.s('metal', [0.2, 0.2, 0.2], [0.4, 0, 0, 0.3]), [0, -0.1, 0], [0, 0, 0], 0.005, 6);
    rod(o.s('wood', C.ash, [0.6, 0, 0, 0.5]), [-0.31, 0.024, -0.05], [-0.31, 0.024, 0.05], 0.014, 8);
  });
}

const FORM = {
  collar: ['collar', 1.85],
  long: ['long', 2.3],
  pan: ['collar', 1.2],
  roll: ['roll', 1.7],
  bell: ['bell', 1.85],
};
export function clayPot(rng, R, { form = 'collar', fill = 0.88, fine = 1, lime, damp, wet, wired, dish, stand } = {}) {
  return mk((o) => {
    const [kind, hk] = FORM[form],
      S = potShape(R, R * hk, { kind });
    let y = 0;
    if (dish) y = saucer(o, S.rb / 0.7, rng);
    lime ??= rng() < 0.3 ? rng.range(0.3, 0.55) : rng.range(0, 0.25);
    pot(o.R(0, y, 0, rng() * TAU), S, rng, {
      q: fine ? 0.8 : 0.45,
      seg: fine ? (R > 0.14 ? 36 : 28) : 18,
      rows: fine ? Math.round(clamp((R * hk) / 0.03, 5, 12)) : 3,
      soil: fill,
      wet: wet ?? rng.range(0.2, 0.5),
      chips: rng() < 0.5 ? 1 : 0,
      lime,
      damp,
      wired,
      age: rng.range(0.7, 1),
      under: !fill,
    });
    return { top: y + S.H * (fill || 1), r: S.inner(S.H * 0.88), H: y + S.H, S: null, shape: [S.R, S.H] };
  });
}
export function stack(rng, R, n, { form = 'collar', seg = 20 } = {}) {
  return mk((o) => {
    const [kind, hk] = FORM[form];
    const top = potStack(o, potShape(R, R * hk, { kind }), n, rng, { seg, age: rng.range(0.6, 1) });
    return { top };
  });
}

export function tipped(rng, R, form = 'collar') {
  return mk((o) => {
    const [kind, hk] = FORM[form],
      S = potShape(R, R * hk, { kind }),
      q = mk((i) => {
        pot(i, S, rng, { q: 0.8, seg: 28, rows: 8, chips: 2, under: true, age: 1 });
      });
    const tilt = Math.atan2(R - S.rb, S.H);
    o.add(
      q,
      seat(q, X.chain(X.rotZ(-(H90 + tilt)), X.translate(0, -S.H / 2, 0)), () => 0),
    );
  });
}

export function upturned(rng, R) {
  return mk((o) => {
    const S = potShape(R, R * 1.8);
    pot(o.R(0, S.H, 0, 0, PI), S, rng, { q: 0.7, seg: 28, rows: 8, under: true, covered: true, age: 1, chips: 1 });
    return { top: S.H };
  });
}
export function crocks(rng, R = 0.15, n = 12) {
  return mk((o) => {
    const lib = Array.from({ length: 6 }, () => crock(rng, logn(rng, 0.045, 0.35, 0.6, 1.6)));
    for (let i = 0; i < n; i++) {
      const [x, z] = rng.inDisc(),
        d = Math.hypot(x, z);
      o.add(
        lib[i % 6],
        X.trs(
          [x * R, 0.004 + (1 - d) * 0.03 * rng(), z * R],
          rng() * TAU,
          1,
          rng.range(-0.3, 0.3),
          rng.range(-0.3, 0.3),
        ),
      );
    }
    return { bake: false };
  });
}
export function tally(rng, h = 0.13) {
  return mk((o) => {
    label(o, rng, { kind: 'tally', h, bury: 0.03 });
    return { bake: false };
  });
}

export function spill(rng, rx, rz, h = 0.03, n = 40) {
  return mk((o) => {
    const sd = rng() * 20;
    mound(
      o,
      rng,
      rx,
      rz,
      (x, z) => {
        const d = Math.hypot(x / rx, z / rz) + (fbm(x * 5 + sd, z * 5, 3, 2) - 0.5) * 0.9;
        return h * Math.max(0, 1 - d * d * 1.3);
      },
      { cell: Math.max(0.015, rx / 14), clods: n, cs: 0.009, wet: 0.2, repose: 0.7 },
    );
    const m = o.s('soil', LOAM, [0, 0, 0.15, rng()], 1, 0);
    for (let i = 0; i < n; i++) {
      const x = rng.gauss() * rx * 0.7,
        z = rng.gauss() * rz * 0.7,
        q = logn(rng, 0.008, 0.6);
      m.col = ck(LOAM, rng.range(0.8, 1.5));
      clod(m, [x, q * 0.1, z], q, i, 0.55, 5);
    }
    return { bake: false };
  });
}
