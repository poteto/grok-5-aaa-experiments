import * as k from './kit.js';
import * as PR from './profile.js';
import * as f from './fine.js';
import { x13hardDoubler } from './x13hard-doubler.js';
import { x13hardLatches, x13hardHinges } from './x13hard-hatch.js';
const {
  G,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  dot,
  lerp,
  clamp,
  smooth,
  TAU,
  PI,
  D2R,
  X,
  Y,
  Z,
  T,
  M,
  RX,
  RY,
  RZ,
  basis,
} = k;
const {
  V,
  turn,
  grid,
  cut,
  pocketSteps,
  rrect,
  circle,
  fillet,
  filletOpen,
  slabF,
  slabY,
  slabZ,
  block,
  plane,
  planeY,
  capScrew,
  hexBolt,
  studNut,
  pinHead,
  on,
  bar,
  thread,
  sweepP,
} = f;
/*                                                                        */
function loopPath(o) {
  const a = o.len / 2 - o.corner,
    b = o.w / 2 - o.corner,
    c = o.corner,
    q = (c * PI) / 2;
  const C = [
      [a, b],
      [-a, b],
      [-a, -b],
      [a, -b],
    ],
    S = [2 * a, 2 * b, 2 * a, 2 * b];
  const L = 4 * q + 4 * a + 4 * b;
  const at = (s) => {
    s = ((s % L) + L) % L;
    for (let i = 0; i < 4; i++) {
      if (s <= q) {
        const t = ((i + s / q) * PI) / 2;
        return [C[i][0], C[i][1], Math.cos(t), Math.sin(t)];
      }
      s -= q;
      if (s <= S[i] || i === 3) {
        const t = ((i + 1) * PI) / 2,
          A = C[i],
          B = C[(i + 1) % 4],
          u = Math.min(1, s / S[i]);
        return [lerp(A[0], B[0], u), lerp(A[1], B[1], u), Math.round(Math.cos(t)), Math.round(Math.sin(t))];
      }
      s -= S[i];
    }
  };
  const pt = (s, d) => {
    const [u, v, nu, nv] = at(s);
    return [u + nu * (c + d), v + nv * (c + d), nu, nv];
  };
  const stations = (nc, step, arc = step) => {
    const out = [];
    let s0 = 0;
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < nc; j++) out.push(s0 + (q * j) / nc);
      const n = Math.max(1, i & 1 ? Math.ceil(S[i] / arc - 1e-6) : Math.round(S[i] / step));
      for (let j = 0; j < n; j++) out.push(s0 + q + (S[i] * j) / n);
      s0 += q + S[i];
    }
    return out;
  };
  return { L, at, pt, stations, a, b, c, q, S };
}
const P = (a, b, c = 0, m, r) => {
  const p = [a, b, c];
  if (m) p.m = m;
  if (r != null) p.r = r;
  return p;
};
const rect = (w, h, x, y) => [
  [x + w / 2, y - h / 2],
  [x + w / 2, y + h / 2],
  [x - w / 2, y + h / 2],
  [x - w / 2, y - h / 2],
];
export const RIM_FILL = 0.09;
export const RIM_FINISHES = ['ss', 'alu', 'rubber', 'gun', 'machined', 'dark'];
export const THROAT_FINISHES = ['millW', 'millD', 'bright', 'seal', 'millS', 'millK', 'millT', 'mill'];
export function denseRim(K, o, top) {
  const R = PR.radius(o.x),
    F = k.on(o.x, R, o.th * D2R),
    path = loopPath(o),
    L = path.L;
  const toL = (p) => {
    const d = [p[0] - F[12], p[1] - F[13], p[2] - F[14]];
    return [
      d[0] * F[0] + d[1] * F[1] + d[2] * F[2],
      d[0] * F[4] + d[1] * F[5] + d[2] * F[6],
      d[0] * F[8] + d[1] * F[9] + d[2] * F[10],
    ];
  };
  const toD = (d) => [
    d[0] * F[0] + d[1] * F[1] + d[2] * F[2],
    d[0] * F[4] + d[1] * F[5] + d[2] * F[6],
    d[0] * F[8] + d[1] * F[9] + d[2] * F[10],
  ];
  const th = (v) => o.th + v / R / D2R;
  const skin = (u, v, h) => toL(PR.point(o.x + u, th(v), h));
  const skinN = (u, v) => toD(PR.normalAt(o.x + u, th(v)));
  const skinD = (u, v, du, dv) => {
    const e = 0.01;
    return norm(sub(skin(u + du * e, v + dv * e, 0), skin(u - du * e, v - dv * e, 0)));
  };
  const st = path.stations(K.L(8, 6, 5), K.L(0.5, 0.5, 1), 0.18);
  const S = st.map((s) => {
    const [u, v, nu, nv] = path.at(s);
    return { s, u, v, nu, nv };
  });
  const us = [...st, L];
  const onSkin = (i, d, h) => {
    const q = S[i],
      r = path.c + d;
    return skin(q.u + q.nu * r, q.v + q.nv * r, h);
  };
  const SN = S.map((q) => {
    const u = q.u + q.nu * (path.c + 0.05),
      v = q.v + q.nv * (path.c + 0.05);
    return [skinD(u, v, q.nu, q.nv), skinN(u, v)];
  });
  const nSkin = (i, nd, nh) => add(mul(SN[i][0], nd), mul(SN[i][1], nh));
  const ring = (m, prof, opt = {}) => sweepP(K, m, prof, S.length, onSkin, nSkin, { loop: true, us, ...opt });
  const fr = (prof, r = 0.0012) => (K.fine && r >= 0.0015 ? filletOpen(prof, r, 1) : prof);
  K.at(F, () => {
    const dOut = 0.108,
      dF = 0.058,
      dG = 0.031,
      dL = 0.005,
      hF = 0.027,
      hG = 0.019,
      hD = 0.017;
    ring(
      'ss',
      fr(
        [
          P(dOut + 0.004, -0.004, 0.3),
          P(dOut, 0.0025, 0.2),
          P(dOut - 0.005, 0.0045, 0),
          P(dF + 0.016, hD - 0.004, 0),
          P(dF + 0.014, hD - 0.004, 0.25),
          P(dF + 0.012, hD, 0),
          P(dF + 0.004, hD, 0.1),
          P(dF + 0.002, hD - 0.002, 0.5),
          P(dF, hD - 0.002, 0.6),
        ],
        0.0015,
      ),
    );
    {
      const ws = path.stations(6, 0.5, 0.18).map((s) => {
        const [u, v, nu, nv] = path.pt(s, dOut + 0.001);
        return { p: skin(u, v, 0.0004), n: skinN(u, v), s: skinD(u, v, nu, nv) };
      });
      if (K.weld) K.weld(path, skin, skinN, skinD, dOut + 0.001);
      else f.weld(K, 'ss', ws, 0.01, 0.0024, 0.04);
    }
    {
      const a = dF + 0.016,
        b = dOut - 0.005,
        ha = hD - 0.004,
        hb = 0.0045,
        sl = (ha - hb) / (b - a);
      x13hardDoubler(
        K,
        path,
        (s, d) => {
          const [x, z, nu, nv] = path.pt(s, d),
            n = skinN(x, z),
            o = skinD(x, z, nu, nv);
          return {
            p: skin(x, z, lerp(ha, hb, (d - a) / (b - a))),
            n: norm(madd(n, o, sl)),
            out: norm(madd(o, n, -sl)),
          };
        },
        (a + b) / 2,
      );
      if (K.doubler)
        K.doubler(
          path,
          (s, d) => {
            const [x, z, nu, nv] = path.pt(s, d),
              n = skinN(x, z),
              o = skinD(x, z, nu, nv);
            return {
              p: skin(x, z, lerp(ha, hb, (d - a) / (b - a))),
              n: norm(madd(n, o, sl)),
              out: norm(madd(o, n, -sl)),
            };
          },
          (a + b) / 2,
        );
    }
    const ch = 0.002;
    ring('alu', fr([P(dF, hD - 0.003, 0.6), P(dF, hF - ch, 0.1), P(dF - ch, hF, 0)], 0.0008));
    const d0 = dG + ch,
      d1 = dF - ch,
      dm = (d0 + d1) / 2;
    const nb = Math.round((o.len + o.w) * 14),
      pitch = L / nb;
    const kS = (L + TAU * dm) / L;
    const Fs = (u, v, w) => {
      const [x, z] = path.pt(u / kS, v);
      return skin(x, z, hF + w);
    };
    const cellN = (s) => {
      const [x, z, nu, nv] = path.pt(s, dm),
        n = skinN(x, z),
        dv = skinD(x, z, nu, nv);
      const [x2, z2] = path.pt(s + 0.01, dm),
        t = norm(sub(skin(x2, z2, 0), skin(x, z, 0)));
      return [(a, b, c) => add(add(mul(t, a), mul(dv, b)), mul(n, c)), n];
    };
    const gA = K.g('alu'),
      rb = 0.0098,
      hw = 0.014;
    for (let i = 0; i < nb; i++) {
      const sc = i * pitch,
        [N, n] = cellN(sc);
      const [x, z] = path.pt(sc, dm),
        c = skin(x, z, hF);
      const u = sc * kS,
        rot = k.h1(i * 3.1) * 3,
        a = u + hw,
        b = (sc + pitch) * kS - hw,
        mid = (a + b) / 2;
      if (K.q === 2) {
        const [N2] = cellN(mid / kS);
        cut(gA, Fs, N, [u - hw, d0, u + hw, d1], circle(rb * 1.05, 4, u, dm, PI / 4), [[0, 0, 0.6]], { fcav: 0.6 });
        on(K, c, n, () =>
          turn(
            K.g('gun'),
            [
              [0.0073, 0, 0.2],
              [0.0066, 0.006, 0],
              [0, 0.006, 0],
            ],
            6,
            { crease: 0.3 },
          ),
        );
        const corner = path.at((((mid / kS) % L) + L) % L),
          bent = Math.abs(corner[2]) > 0.01 && Math.abs(corner[3]) > 0.01;
        const flatP = (u0, u1, hl, hv, Nn) => {
          const uc = (u0 + u1) / 2;
          cut(
            gA,
            Fs,
            Nn,
            [u0, d0, u1, d1],
            [
              [uc + hl, dm - hv],
              [uc + hl, dm + hv],
              [uc - hl, dm + hv],
              [uc - hl, dm - hv],
            ],
            [[0, 0, 0.4]],
            { fcav: 0.3 },
          );
        };
        if (bent) {
          const hl = (b - a) / 2;
          for (const u0 of [a, mid]) flatP(u0, u0 + hl, hl / 2 - 0.0065, 0.005, cellN((u0 + hl / 2) / kS)[0]);
        } else flatP(a, b, (b - a) / 2 - 0.0085, 0.0055, N2);
        continue;
      }
      if (!K.flange)
        cut(
          gA,
          Fs,
          N,
          [u - hw, d0, u + hw, d1],
          circle(rb, K.L(10, 8), u, dm),
          K.fine
            ? [
                [0.001, 0.001, 0.05],
                [0.001, 0.0045, 0.7],
              ]
            : [[0.001, 0.0045, 0.7]],
          { fcav: 0.6 },
        );
      on(K, madd(c, n, -0.0045), n, () =>
        hexBolt(K, [0, 0, 0], 0.0066, 'gun', { h: 0.0105, wash: null, rot, flange: false }),
      );
      const [N2] = cellN(mid / kS);
      const corner = path.at((((mid / kS) % L) + L) % L),
        bent = Math.abs(corner[2]) > 0.01 && Math.abs(corner[3]) > 0.01;
      if (K.flange) {
        K.flange({ Fs, cellN, N, u, a, b, d0, d1, dm, hw, kS, bent });
        continue;
      }
      if (bent) {
        const hl = (b - a) / 2;
        for (const u0 of [a, mid]) {
          const uc = u0 + hl / 2;
          cut(
            gA,
            Fs,
            cellN(uc / kS)[0],
            [u0, d0, u0 + hl, d1],
            rrect(hl - 0.012, 0.011, 0.0054, K.L(2, 1), uc, dm),
            pocketSteps(K, 0.004, 0.0008, 0.0015, 0.5),
            { fcav: 0.3 },
          );
        }
      } else
        cut(
          gA,
          Fs,
          N2,
          [a, d0, b, d1],
          rrect(b - a - 0.016, 0.012, 0.0058, K.L(2, 1), mid, dm),
          pocketSteps(K, 0.004, 0.0008, 0.0015, 0.5),
          { fcav: 0.3 },
        );
    }
    const bead = (dc, w, h, y) => {
      const n = K.L(6, 4, 4),
        out = [];
      for (let j = 0; j <= n; j++) {
        const a = (j / n) * PI,
          x = Math.cos(a),
          s = Math.sin(a);
        const dip = K.fine ? 0.14 * Math.exp(-(x * x) / 0.03) : 0;
        out.push(P(dc + (x * w) / 2, y + (Math.pow(s, 0.6) - dip) * h, 0.6 * (1 - s) ** 2 + dip * 1.5));
      }
      return out;
    };
    const gw = dG - dL,
      gm = (dG + dL) / 2;
    ring(
      'alu',
      [
        P(d0, hF, 0),
        P(dG, hF - ch, 0.05),
        P(dG, hG, 0.7, 'dark'),
        P(dL, hG, 0.7, 'alu'),
        P(dL, hF - ch, 0.1),
        P(dL - ch * 0.5, hF, 0),
        P(0.0035, hF, 0),
      ],
      { crease: 0.5 },
    );
    {
      const bw = gw * 0.43;
      ring('rubber', bead(gm + gw * 0.265, bw, 0.0105, hG), { crease: 1.2 });
      ring('rubber', bead(gm - gw * 0.265, bw, 0.0105, hG), { crease: 1.2 });
      ring(
        'gun',
        K.q === 2
          ? [P(gm + 0.0014, hG + 0.006, 0.1), P(gm - 0.0014, hG + 0.006, 0.1)]
          : [
              P(gm + 0.0014, hG, 0.6),
              P(gm + 0.0014, hG + 0.006, 0.1),
              P(gm - 0.0014, hG + 0.006, 0.1),
              P(gm - 0.0014, hG, 0.6),
            ],
      );
      if (K.clamps) K.clamps(path, skin, skinN, gm, hG);
    }
    const roll = [];
    const nr = K.L(3, 2, 2);
    for (let j = 0; j <= nr; j++) {
      const a = ((j / nr) * PI) / 2;
      roll.push(P(0.0035 - 0.0035 * Math.sin(a), hF - 0.0035 * (1 - Math.cos(a)), 0));
    }
    ring('alu', roll, { crease: 1.2 });
    const yJ = -0.058;
    const topAt = (s) => {
      const [x, z] = path.pt(s, 0);
      return skin(x, z, hF - 0.0035);
    };
    const flatAt = (s, d, y) => {
      const [x, z] = path.pt(s, d);
      return [x, y, z];
    };
    const nFlat = (i) => (nd, ny) => [S[i].nu * nd, ny, S[i].nv * nd];
    const NF = S.map((_, i) => nFlat(i));
    const st2 = K.q === 2 ? path.stations(5, 9, 9) : st,
      S2 =
        K.q === 2
          ? st2.map((s) => {
              const [, , nu, nv] = path.at(s);
              return { s, nu, nv };
            })
          : S;
    const tring = (m, prof, opt = {}) =>
      sweepP(
        K,
        m,
        prof,
        S2.length,
        (i, d, y) => flatAt(S2[i].s, d, y),
        (i, a, b) => [S2[i].nu * a, b, S2[i].nv * a],
        { loop: true, us: [...st2, L], ...opt },
      );
    const WALL = 'machined',
      gW = K.g(WALL);
    K.fill = RIM_FILL;
    const wallF = (s, y, d = 0) => {
      const [x, z, nu, nv] = path.pt(s, d),
        n = [-nu, 0, -nv],
        dn = [0, -1, 0],
        t = cross(n, dn);
      return basis(t, n, dn, [x, y, z]);
    };
    const Fw = (u, v, w) => flatAt(u, -w, v);
    const Nw = (s) => {
      const [, , nu, nv] = path.at(s),
        a = path.pt(s - 0.005, 0),
        b = path.pt(s + 0.005, 0),
        t = norm([b[0] - a[0], 0, b[1] - a[1]]);
      return (p, q, r) => [t[0] * p - nu * r, q, t[2] * p - nv * r];
    };
    const strip = (g, s0, s1, y0, y1, c = 0) => {
      const m = Math.max(1, Math.ceil((s1 - s0) / K.L(0.06, 0.1, 0.12)));
      f.face(g, Fw, Nw((s0 + s1) / 2), s0, y0, s1, y1, 0, c, m, 1);
    };
    {
      const rows = [
        [0, 0, 0],
        [0.006, -0.003, 0],
        [0.0085, -0.003, 0.05],
        [0.0095, -0.0005, 0.6],
        [0.013, -0.0005, 0.6],
        [0.014, -0.003, 0.05],
        [1, 0, 0, 1],
      ];
      const wallAt = (s, w, ins) => {
        const t = topAt(s),
          b = flatAt(s, 0, yJ),
          q = path.at(s);
        return [lerp(t[0], b[0], w) + q[2] * ins, lerp(t[1], b[1], w), lerp(t[2], b[2], w) + q[3] * ins];
      };
      const wOf = (s, r) => (r[3] ? 1 : Math.min(0.9, r[0] / (topAt(s)[1] - yJ)));
      const starts = [];
      {
        let s0 = 0;
        for (let i = 0; i < 4; i++) {
          starts.push(s0 + path.q);
          s0 += path.q + path.S[i];
        }
      }
      const tall = (i) => i & 1 && topAt(starts[i] + path.S[i] / 2)[1] - yJ > 0.055;
      const inTall = (s) => [1, 3].some((i) => tall(i) && s > starts[i] && s < starts[i] + path.S[i]);
      const tops = S.map((q) => topAt(q.s)),
        bots = S.map((q) => flatAt(q.s, 0, yJ));
      const at = (i, j) => {
        const [dd, ins, , end] = rows[j],
          t = tops[i],
          b = bots[i],
          H = t[1] - yJ,
          w = end ? 1 : Math.min(0.9, dd / H);
        return [lerp(t[0], b[0], w) + S[i].nu * ins, lerp(t[1], b[1], w), lerp(t[2], b[2], w) + S[i].nv * ins];
      };
      for (let j = 0; j < rows.length - 1; j++) {
        const b0 = gW.nv,
          last = j === rows.length - 2;
        for (let i = 0; i <= S.length; i++) {
          const q = i % S.length,
            A = at(q, j),
            B = at(q, j + 1),
            dy = A[1] - B[1],
            di = rows[j + 1][1] - rows[j][1],
            l = Math.hypot(dy, di) || 1;
          const n = [(-S[q].nu * dy) / l, di / l, (-S[q].nv * dy) / l];
          V(gW, A, n, us[i], rows[j][0], rows[j][2]);
          V(gW, B, n, us[i], rows[j][0] + l, rows[j + 1][2]);
        }
        for (let i = 0; i < S.length; i++)
          if (!(last && inTall((us[i] + us[i + 1]) / 2)))
            gW.quad(b0 + i * 2, b0 + i * 2 + 2, b0 + i * 2 + 3, b0 + i * 2 + 1);
      }
      for (const i of [1, 3]) {
        if (!tall(i)) continue;
        const r0 = rows[rows.length - 2],
          Hm = topAt(starts[i] + path.S[i] / 2)[1] - yJ - r0[0];
        const Fu = (u, v, w) => {
          const t = clamp(v / Hm, 0, 1),
            w0 = wOf(u, r0);
          return wallAt(u, lerp(1, w0, t), lerp(0, r0[1], t) - w);
        };
        const n = 6,
          pt = path.S[i] / n;
        for (let j = 0; j < n; j++) {
          const a = starts[i] + j * pt,
            sc = a + pt / 2;
          if (K.tall) {
            K.tall(gW, Fu, Nw(sc), a, pt, Hm);
            continue;
          }
          cut(
            gW,
            Fu,
            Nw(sc),
            [a, 0, a + pt, Hm],
            K.mid
              ? rrect(pt - 0.022, Hm - 0.024, 0.008, K.L(2, 1), sc, Hm / 2 + 0.002)
              : rect(pt - 0.024, Hm - 0.026, sc, Hm / 2 + 0.002),
            K.mid ? pocketSteps(K, 0.005, 0.001, 0.002, 0.45) : [[0, 0.004, 0.4]],
            { fcav: 0.2 },
          );
        }
      }
      K.fill = 0;
      tring(
        WALL,
        [P(0.004, yJ + 0.006, 0.3), P(-0.0025, yJ + 0.003, 0), P(-0.0025, yJ - 0.001, 0), P(0.004, yJ - 0.004, 0.3)],
        { crease: 0.5 },
      );
      K.fill = RIM_FILL;
    }
    const yA = yJ,
      yB = -0.15;
    strip(gW, 0, L, yB, yA);
    x13hardLatches(K, path, wallF, -0.104);
    if (K.rail) K.rail(path, wallF, -0.104);
    tring(
      'millD',
      fr(
        [
          P(0, yB, 0.5),
          P(-0.004, yB - 0.0005, 0.2),
          P(-0.012, yB - 0.007, 0),
          ...(K.x
            ? [
                P(-0.012, yB - 0.009, 0, 'millK'),
                P(-0.008, yB - 0.0105, 0.8),
                P(-0.008, yB - 0.0125, 0.8),
                P(-0.012, yB - 0.014, 0, 'millD'),
              ]
            : []),
          P(-0.012, yB - 0.016, 0),
          P(-0.01, yB - 0.019, 0.1),
          P(-0.004, yB - 0.019, 0.5),
        ],
        0.0012,
      ),
    );
    const dS = -0.004,
      seals = [-0.19, -0.218],
      sw = 0.016;
    {
      const pr = [P(dS, yB - 0.019, 0.5, 'bright')];
      for (const y of seals) {
        pr.push(
          ...(K.x && y === seals[0]
            ? [
                P(dS, y + 0.0175, 0),
                P(dS + 0.003, y + 0.016, 0.8, 'millK'),
                P(dS + 0.003, y + 0.0125, 0.8, 'bright'),
                P(dS, y + 0.011, 0),
              ]
            : []),
          P(dS, y + sw / 2 + 0.0012, 0),
          P(dS + 0.0025, y + sw / 2 - 0.0005, 0.7, 'millK'),
          P(dS + 0.0025, y - sw / 2 + 0.0005, 0.7, 'bright'),
          P(dS, y - sw / 2 - 0.0012, 0),
        );
      }
      pr.push(P(dS, -0.24, 0.5));
      tring('bright', pr, { crease: 0.5 });
      for (const y of seals) {
        const n = K.L(6, 4, 4),
          out = [];
        for (let j = 0; j <= n; j++) {
          const a = (j / n) * PI,
            x = Math.cos(a),
            s = Math.sin(a),
            dip = K.fine ? 0.16 * Math.exp(-(x * x) / 0.025) : 0;
          out.push(
            P(
              dS + 0.002 - (Math.pow(s, 0.65) - dip) * 0.0075,
              y + x * (sw / 2 - 0.0006),
              0.6 * (1 - s) ** 2 + dip * 1.5,
            ),
          );
        }
        tring('seal', out, { crease: 1.2 });
      }
    }
    tring(
      'millS',
      fr(
        [
          P(dS, -0.24, 0.5),
          P(-0.012, -0.24, 0.1),
          P(-0.014, -0.242, 0),
          P(-0.014, -0.252, 0),
          ...(K.x
            ? [P(-0.009, -0.254, 0.9, 'millK'), P(-0.009, -0.256, 0.9), P(-0.014, -0.258, 0.05, 'millS')]
            : [P(-0.0115, -0.2535, 0.4), P(-0.0115, -0.2565, 0.4), P(-0.014, -0.258, 0.05)]),
          P(-0.014, -0.262, 0),
          P(-0.011, -0.265, 0.1),
          P(0, -0.266, 0.5),
        ],
        0.001,
      ),
    );
    strip(gW, 0, L, top, -0.266);
    x13hardHinges(K, path, wallF, -0.3);
    K.fill = 0;
  });
}
