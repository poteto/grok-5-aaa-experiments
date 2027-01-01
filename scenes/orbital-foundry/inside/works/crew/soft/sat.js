import { model, G, T, M, RX, RY, RZ, TAU, norm, basis } from './hard.js';
import { hash, noise, fbm, smooth, clamp, mix, gauss } from './core.js';
import { SPEC } from './spec.js';
import { ON } from './payload-surf.js';
import { PIECES, pieceIndex, slotOf, relief } from './payload-layout.js';
import * as PD from './payload-detail.js';
const hy = SPEC.size[1] / 2;

const FACES = {
  '+z': [
    [1, 0, 0],
    [0, 0, 1],
    [0, -1, 0],
  ],
  '-z': [
    [-1, 0, 0],
    [0, 0, -1],
    [0, -1, 0],
  ],
  '+x': [
    [0, 0, -1],
    [1, 0, 0],
    [0, -1, 0],
  ],
  '-x': [
    [0, 0, 1],
    [-1, 0, 0],
    [0, -1, 0],
  ],
  '+y': [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  '-y': [
    [1, 0, 0],
    [0, -1, 0],
    [0, 0, -1],
  ],
};
const face = (k, dir, o, fn) => k.at(basis(...FACES[dir], o), fn);

function crinkle(x, z, s) {
  return (noise(x * 5 + s, z * 4.5 - s, s) - 0.5) * 1.2;
}
const GOLDS = ['hGold', 'hGold2', 'hGold', 'hGold3'];
/*                                                               */
function piece(
  k,
  x,
  z,
  w,
  d,
  {
    seed = 1,
    lift = 0,
    puff = 0.012,
    amp = 0.006,
    mat,
    tape = 'hTape',
    res = 0.017,
    seams = [],
    lumps = [],
    studs = true,
  } = {},
) {
  const s = seed * 5.17 + 1.3;
  mat ||= GOLDS[Math.floor(hash(seed * 3.1) * 4)];
  const H = (u, v) => {
    const e = Math.min(w / 2 - Math.abs(u), d / 2 - Math.abs(v));
    let h =
      lift +
      0.003 +
      puff * 0.85 * smooth(-0.01, Math.min(0.11, Math.min(w, d) * 0.5), e) * (0.55 + 0.9 * fbm(u * 6 + s, v * 6, s));
    for (const [lx, lz, lw, ld, lh] of lumps) {
      const q = Math.max(Math.abs(u - lx) - lw / 2, Math.abs(v - lz) - ld / 2);
      h += lh * smooth(0.03, -0.01, q);
    }
    let sm = 1;
    for (const [ax, at] of seams) sm = Math.min(sm, smooth(0.0, 0.03, Math.abs((ax ? v : u) - at)));
    return h + amp * crinkle(u, v, s) * (0.35 + 0.65 * smooth(0, 0.03, e)) * (0.4 + 0.6 * sm);
  };
  const pi = ON && k.hi ? pieceIndex(seed) : -1,
    P = PIECES[pi];
  if (P && res < 0.02) res *= 0.85;
  const nu = k.hi ? Math.max(3, Math.round(w / res)) : 2,
    nv = k.hi ? Math.max(3, Math.round(d / res)) : 2;
  const Rl = P && relief(P);
  const Hd = P
    ? (u, v) => {
        let q = 0;
        for (const [tu, tv] of P.ties) q = Math.max(q, gauss(Math.hypot(u - tu, v - tv), 0.025));
        const e = smooth(0.015, 0.05, Math.min(w / 2 - Math.abs(u), d / 2 - Math.abs(v)));
        return H(u, v) - 0.004 * q + Rl(u, v) * e * Math.min(1, amp / 0.006);
      }
    : H;
  k.to(x, 0, z, () => {
    k.surf(
      mat,
      nu,
      nv,
      (a, b) => {
        const u = (a - 0.5) * w,
          v = (b - 0.5) * d;
        const e = Math.min(w / 2 - Math.abs(u), d / 2 - Math.abs(v));
        return [u, Hd(u, v), v, P ? u + slotOf(pi) : u + s, P ? v : v - s, 0.8 + 0.2 * smooth(0, 0.03, e)];
      },
      { flip: true },
    );
    if (!k.hi) return;
    const tw = 0.016;
    const strip = (ax, at, len, off = 0) => {
      const n = Math.max(2, Math.round(len / (P ? 0.014 : 0.025)));
      k.surf(
        tape,
        n,
        P ? 2 : 1,
        (a, b) => {
          const l = (a - 0.5) * len + off,
            c = at + (b - 0.5) * tw + 0.0015 * Math.sin(l * 40 + s);
          const u = clamp(ax ? l : c, -w / 2, w / 2),
            v = clamp(ax ? c : l, -d / 2, d / 2);
          return P
            ? [u, Math.max(H(u, v), Hd(u, v)) + 0.0032 + 0.0006 * Math.sin(b * Math.PI), v, l + s, 100 + b * tw]
            : [u, H(u, v) + 0.0025, v, l + s, b * tw];
        },
        { flip: !!ax },
      );
    };
    strip(1, -d / 2 + tw / 2, w);
    strip(1, d / 2 - tw / 2, w);
    strip(0, -w / 2 + tw / 2, d);
    strip(0, w / 2 - tw / 2, d);
    for (const [ax, at] of seams) strip(ax, at, ax ? w : d);
    if (P) {
      for (const [u, v] of P.ties) PD.tieDown(k, u, Hd(u, v), v);
      return;
    }
    if (studs && w > 0.12 && d > 0.1)
      for (const [a, b] of [
        [-1, -1],
        [1, 1],
        [1, -1],
      ]) {
        if (hash(seed + a * 3 + b) < 0.35) continue;
        const u = a * (w / 2 - 0.03),
          v = b * (d / 2 - 0.03);
        k.c('hTapeS', 'y', 0.007, 0.004, u, H(u, v) + 0.001, v, 8, { ch: 0 });
      }
  });
  return (u, v) => H(u - x, v - z);
}
/*                                                                     */
function skin(k, mat, h, r, { amp = 0.006, seed = 1, res = 0.022, skip = [] } = {}) {
  const inner = h.map((v) => Math.max(0.001, v - r));
  for (const dir in FACES) {
    if (skip.includes(dir)) continue;
    const [X, Y, Z] = FACES[dir];
    const ext = (A) => Math.abs(A[0]) * h[0] + Math.abs(A[1]) * h[1] + Math.abs(A[2]) * h[2];
    const ex = ext(X),
      ey = ext(Y),
      ez = ext(Z);
    const nu = k.hi ? Math.max(4, Math.round((2 * ex) / res)) : 3,
      nv = k.hi ? Math.max(4, Math.round((2 * ez) / res)) : 3;
    const off = seed + dir.charCodeAt(1) * 1.7 + (dir[0] === '-' ? 9 : 0);
    k.surf(
      mat,
      nu,
      nv,
      (a, b) => {
        const ea = (v) => {
          const q = v * 2 - 1;
          return Math.sign(q) * (1 - (1 - Math.abs(q)) ** 1.25);
        };
        const u = ea(a) * ex,
          v = ea(b) * ez;
        const p = [0, 1, 2].map((i) => X[i] * u + Y[i] * ey + Z[i] * v);
        const c = p.map((q, i) => clamp(q, -inner[i], inner[i])),
          n = norm(G.sub(p, c));
        const dsp =
          amp *
          ((noise(p[0] * 14 + seed, p[1] * 13, p[2] * 14) - 0.5) * 2.2 +
            (noise(p[0] * 5, p[1] * 5 + seed, p[2] * 5) - 0.5) * 1.5);
        const q = G.madd(c, n, r + dsp);
        const fl = dir.charCodeAt(1) % 2 ? 1 : -1;
        return [
          q[0],
          q[1],
          q[2],
          u * fl * Math.min(1, 0.195 / ex),
          v * (dir[0] === '-' ? -1 : 1) * Math.min(1, 0.195 / ez),
          0.92,
        ];
      },
      { flip: true },
    );
  }
}
/*                                                   */
function pod(k, x, z, w, d, hgt, seed, mat = 'hGold2') {
  k.to(x, hgt / 2 - 0.006, z, () => {
    const r = Math.min(0.018, hgt * 0.4);
    skin(k, mat, [w / 2, hgt / 2 + 0.006, d / 2], r, { amp: 0.004, seed, res: 0.016, skip: ['-y'] });
    if (k.hi) {
      const y = -hgt / 2 + 0.012;
      for (const e of [-1, 1]) {
        k.b('hTape', w - r, 0.012, 0.004, 0, y, e * (d / 2 + 0.003), 0);
        k.b('hTape', 0.004, 0.012, d - r, e * (w / 2 + 0.003), y, 0, 0);
      }
    }
  });
}
/*                                      */
function sleeve(k, mat, r, y0, y1, seed, seg = 28) {
  const nv = k.hi ? Math.max(3, Math.round((y1 - y0) / 0.015)) : 1,
    nu = k.hi ? seg : 10;
  k.surf(
    mat,
    nu,
    nv,
    (a, b) => {
      const t = a * TAU,
        y = mix(y0, y1, b),
        u = t * r;
      const rr = r + 0.004 * crinkle(Math.cos(t) * r + seed, y + Math.sin(t) * r, seed) + 0.003 * Math.sin(Math.PI * b);
      return [Math.cos(t) * rr, y, Math.sin(t) * rr, (a - 0.5) * Math.min(TAU * r, 0.39), y + (seed % 5) * 0.03 - 0.08];
    },
    { flip: true, wrap: true },
  );
  if (k.hi)
    for (const y of [y0 + 0.008, y1 - 0.008])
      k.c('hTape', 'y', r + 0.0045, 0.014, 0, y, 0, seg, { ch: 0, caps: false });
}
function cells(k, w, h, nx, ny, seed) {
  const cw = w / nx,
    ch = h / ny,
    g = 0.0016;
  if (!k.hi) {
    k.b('hCell', w, 0.002, h, 0, 0.001, 0);
    return;
  }
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const r = hash(seed * 31 + Math.floor(i / 2) * 7.3 + j * 1.7),
        m = r < 0.65 ? 'hCell' : r < 0.9 ? 'hCell2' : 'hCell3';
      const x0 = -w / 2 + i * cw + g,
        x1 = x0 + cw - 2 * g,
        z0 = -h / 2 + j * ch + g,
        z1 = z0 + ch - 2 * g,
        c = 0.006,
        y = 0.0015;
      if (ON) {
        PD.cell(
          k,
          m,
          [
            [x0 + c, y, z0],
            [x1 - c, y, z0],
            [x1, y, z0 + c],
            [x1, y, z1 - c],
            [x1 - c, y, z1],
            [x0 + c, y, z1],
            [x0, y, z1 - c],
            [x0, y, z0 + c],
          ],
          x0,
          z0,
          x1 - x0,
          z1 - z0,
          hash(seed * 13 + i * 3.1 + j * 7.7),
        );
        PD.interconnect(k, x0, x1, z1, y, g);
        continue;
      }
      G.poly(
        k.g(m),
        [
          [x0 + c, y, z0],
          [x1 - c, y, z0],
          [x1, y, z0 + c],
          [x1, y, z1 - c],
          [x1 - c, y, z1],
          [x0 + c, y, z1],
          [x0, y, z1 - c],
          [x0, y, z0 + c],
        ],
        [0, 1, 0],
        [
          [1, 0, 0],
          [0, 0, 1],
        ],
      );
      for (const f of [0.25, 0.75]) {
        const x = x0 + (x1 - x0) * f;
        k.quad(
          'hBus',
          [x - 0.003, y + 0.0005, z1 - 0.002],
          [x + 0.003, y + 0.0005, z1 - 0.002],
          [x + 0.003, y + 0.0005, z1 + 2 * g + 0.002],
          [x - 0.003, y + 0.0005, z1 + 2 * g + 0.002],
          [0, 1, 0],
        );
      }
    }
}

function hinge(k, x, y, z, e, pitch) {
  k.c('hTi', 'y', 0.0075, 0.07, x, y, z, 10);
  for (const q of [-1, 1]) {
    k.c('hAlu', 'y', 0.0105, 0.022, x, y + q * 0.02, z, 12);
    k.b('hAlu', 0.008, 0.022, 0.03, x + (q * pitch) / 2, y + q * 0.02, z - e * 0.012, 0.0015);
    k.b('hAlu', pitch / 2, 0.022, 0.008, x + (q * pitch) / 4, y + q * 0.02, z, 0.0015);
    k.c('hBrass', 'y', 0.006, 0.006, x, y + q * 0.038, z, 6);
  }
  if (k.hi && ON) {
    PD.hinge(k, x, y, z, e, pitch);
    return;
  }
  if (k.hi) for (let i = 0; i < 4; i++) k.torus('hGun', 'y', 0.0095, 0.0016, x, y - 0.006 + i * 0.004, z, 10, 4);
}
function wing(k, s) {
  const W = SPEC.wing,
    pw = W.w,
    ph = W.h,
    yc = W.y,
    cx = SPEC.core[0] / 2;
  k.at(s > 0 ? T(0, 0, 0) : RY(Math.PI), () => {
    k.c('hGun', 'x', 0.045, 0.03, cx + 0.012, yc, 0, 24);
    k.c('hTi', 'x', 0.03, 0.03, cx + 0.035, yc, 0, 20);
    for (const e of [-1, 1]) {
      k.rod('hCarbon', [cx + 0.045, yc, 0], [W.x0, yc + e * 0.11, -pw / 2 + 0.02], 0.007);
      k.rod('hCarbon', [cx + 0.045, yc, 0], [W.x0, yc + e * 0.11, pw / 2 - 0.06], 0.006);
      for (const q of [-1, 1])
        k.rod('hTi', [cx - 0.01, yc + e * 0.13, q * 0.19], [W.x0, yc + e * 0.13, q * 0.19], 0.006, 8);
    }
    k.rod('hCarbon', [W.x0 - 0.004, yc - 0.13, -pw / 2 + 0.02], [W.x0 - 0.004, yc + 0.13, -pw / 2 + 0.02], 0.007);
    const t = 0.012;
    const panel = (outer) => {
      k.b('hCarbon', t, ph, pw, 0, 0, 0, 0.002);
      for (const e of [-1, 1]) {
        k.b('hKapton', t + 0.002, 0.006, pw + 0.004, 0, (e * ph) / 2, 0, 0);
        k.b('hKapton', t + 0.002, ph, 0.006, 0, 0, (e * pw) / 2, 0);
      }
      if (outer)
        face(k, '+x', [t / 2, 0, 0], () => {
          const bw = (pw - 0.03) / 3,
            bh = (ph - 0.03) / 2;
          for (let i = 0; i < 3; i++)
            for (let j = 0; j < 2; j++) {
              const cut = i !== 1 && j === 0 ? 0.045 : 0;
              k.to((i - 1) * (bw + 0.004), 0, (j - 0.5) * (bh + 0.006) + cut / 2, () =>
                cells(k, bw - 0.004, bh - 0.004 - cut, 3, cut ? 3 : 4, s * 5 + i * 2 + j),
              );
            }
          if (k.hi) {
            k.b('hKapton', 0.004, 0.001, ph - 0.03, -bw / 2 - 0.002, 0.0008, 0, 0);
            k.b('hKapton', 0.004, 0.001, ph - 0.03, bw / 2 + 0.002, 0.0008, 0, 0);
          }
        });
      else if (k.hi) for (const e of [-1, 1]) k.b('hCell', 0.002, ph - 0.03, pw - 0.03, e * (t / 2 + 0.001), 0, 0, 0);
    };
    let m = T(W.x0, yc, 0);
    for (let i = 0; i < 3; i++) {
      if (i) {
        const e = i % 2 ? 1 : -1,
          hz2 = e * (pw / 2 + 0.012);
        m = M(m, T(W.pitch / 2, 0, hz2), RY(-e * W.open), T(W.pitch / 2, 0, -hz2));
      }
      k.at(m, () => {
        panel(i === 2);
        if (i < 2) {
          const e = i % 2 ? -1 : 1;
          for (const q of [-0.3, 0.3]) hinge(k, W.pitch / 2, q * ph, e * (pw / 2 + 0.014), e, W.pitch);
        }
        if (i === 0) for (const q of [-0.3, 0.3]) hinge(k, -W.pitch / 2, q * ph, -pw / 2 - 0.012, -1, W.pitch);
        if (i === 2)
          for (const q of [-1, 1]) {
            const z = (-q * (pw - 0.03)) / 3,
              y = ph / 2 - 0.035;
            k.c('hAluD', 'x', 0.016, 0.008, t / 2 + 0.004, y, z, 16);
            k.c('hTi', 'x', 0.009, 0.012, t / 2 + 0.012, y, z, 6);
            k.c('hAluD', 'x', 0.012, 0.008, t / 2 + 0.004, -ph / 2 + 0.004, z, 12);
            if (ON && k.hi) PD.holdDown(k, t / 2, y, z, -ph / 2 + 0.004);
          }
      });
    }
    for (const e of [1, -1]) {
      const fw2 = 0.15,
        ang = 1.05,
        xo = W.x0 + 2 * W.pitch;
      k.at(M(T(xo, yc, e * (pw / 2 + 0.012)), RY(-e * ang)), () => {
        k.to(0, 0, e * (fw2 / 2 + 0.012), () => {
          k.b('hCarbon', t, ph - 0.03, fw2, 0, 0, 0, 0.002);
          for (const q of [-1, 1]) {
            k.b('hKapton', t + 0.002, 0.006, fw2 + 0.004, 0, (q * (ph - 0.03)) / 2, 0, 0);
            k.b('hKapton', t + 0.002, ph - 0.03, 0.006, 0, 0, (q * fw2) / 2, 0);
          }
          face(k, '+x', [t / 2, 0, 0], () => cells(k, fw2 - 0.016, ph - 0.046, 3, 7, s * 9 + e));
        });
        for (const q of [-0.28, 0.28]) {
          k.c('hAlu', 'y', 0.01, 0.05, 0, q * ph, 0, 12);
          k.b('hTi', 0.01, 0.03, 0.03, 0, q * ph, e * 0.012, 0.002);
          k.c('hBrass', 'y', 0.006, 0.064, 0, q * ph, 0, 6);
        }
      });
    }
  });
}
function handle(k, s, top) {
  const H = SPEC.handle,
    [x, y, z] = H.at,
    hl = H.len / 2;
  k.at(s > 0 ? T(0, 0, 0) : RY(Math.PI), () =>
    k.to(0, y, s * z, () => {
      const bx = SPEC.core[0] / 2,
        dy = Math.min(0, top - y) - 0.01;
      for (const e of [-1, 1]) {
        const zz = e * (hl + 0.022);
        k.b('hAluD', 0.05, 0.03, 0.04, bx - 0.012, dy, zz, 0.004);
        k.beam('hGrip', [bx - 0.01, dy, zz], [x - 0.004, 0, zz - e * 0.008], 0.018, 0.022, [0, 1, 0], 0.005);
        k.rod('hTi', [bx + 0.005, dy - 0.035, zz], [mix(bx, x, 0.6), dy * 0.4 - 0.004, zz - e * 0.005], 0.005, 8);
        k.c('hGrip', 'z', H.r + 0.002, 0.026, x, 0, e * (hl + 0.01), 20);
        k.bolt('hGun', 'y', bx - 0.025, dy + 0.015, zz, 0.005);
        if (ON && k.hi) PD.handleFoot(k, bx, dy, zz, x, hl, e, H.r);
      }
      k.c('hGrip', 'z', H.r, H.len, x, 0, 0, 24, { ch: 0 });
      if (k.hi)
        for (const i of [-1, 1])
          k.c('hDark', 'z', H.r + 0.0004, 0.005, x, 0, i * (hl - 0.012), 24, { ch: 0, caps: false });
    }),
  );
}
function dish(k, R, depth) {
  const n = k.hi ? 10 : 4,
    seg = k.hi ? 48 : 20,
    prof = [],
    back = [];
  const Y = (r) => depth * (r / R) ** 2;
  for (let i = 0; i <= n; i++) {
    const r = (R * i) / n;
    prof.push([r, Y(r)]);
  }
  k.lathe('hDish', 'y', prof.slice().reverse(), 0, 0, 0, seg, { crease: 1 });
  for (let i = 0; i <= n; i++) {
    const r = (R * i) / n;
    back.push([r, Y(r) - 0.008 + 0.003 * (r / R)]);
  }
  back.push([R + 0.004, depth - 0.002], [R, depth + 0.001]);
  k.lathe('hGold', 'y', back, 0, 0, 0, seg, { crease: 1 });
  k.torus('hGun', 'y', R + 0.002, 0.003, 0, depth - 0.001, 0, seg, 6);
  const f = R * 0.55;
  k.lathe(
    'hBrass',
    'y',
    [
      [0.009, -0.004],
      [0.009, 0.014],
      [0.017, 0.04],
      [0.015, 0.04],
      [0.006, 0.014],
      [0, 0.014],
    ],
    0,
    0,
    0,
    16,
  );
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5;
    k.rod(
      'hCarbon',
      [Math.cos(a) * R * 0.8, Y(R * 0.8), Math.sin(a) * R * 0.8],
      [Math.cos(a) * 0.014, f, Math.sin(a) * 0.014],
      0.0025,
      6,
    );
    k.c('hAluD', 'y', 0.006, 0.005, Math.cos(a) * R * 0.8, Y(R * 0.8) + 0.002, Math.sin(a) * R * 0.8, 8);
  }
  k.lathe(
    'hDish',
    'y',
    [
      [0, f - 0.008],
      [0.02, f],
      [0.02, f + 0.003],
      [0, f + 0.005],
    ],
    0,
    0,
    0,
    16,
  );
  if (k.hi) {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const p = [0.3, 0.6, 0.95].map((q) => [Math.cos(a) * R * q, Y(R * q) - 0.009, Math.sin(a) * R * q]);
      k.tube('hTape', p, 0.003, 5);
    }
    k.torus('hTape', 'y', R * 0.6, 0.003, 0, Y(R * 0.6) - 0.009, 0, 32, 5);
  }
  k.c('hGun', 'y', 0.035, 0.02, 0, -0.016, 0, 20);
  if (ON && k.hi) PD.dish(k, R, Y, f);
}

function service(k, w, h) {
  k.b('hGun', w, 0.012, h, 0, 0.012, 0, 0.002);
  for (const e of [-1, 1]) {
    k.b('hTape', w + 0.024, 0.012, 0.014, 0, 0.016, e * (h / 2 + 0.005), 0.003);
    k.b('hTape', 0.014, 0.012, h + 0.024, e * (w / 2 + 0.005), 0.0165, 0, 0.003);
  }
  if (!k.hi) return;
  if (ON) {
    PD.service(k, w, h);
    return;
  }
  for (const u of [-0.22, 0.22]) {
    k.c('hAluD', 'y', 0.014, 0.008, u * w, 0.022, 0, 6);
    k.c('hBrass', 'y', 0.009, 0.016, u * w, 0.032, 0, 12);
    k.c('hTi', 'y', 0.011, 0.008, u * w, 0.042, 0, 6);
  }
}
function build(k) {
  const [cw, chh, cd] = SPEC.core,
    y0 = SPEC.coreY0,
    y1 = y0 + chh,
    yc = (y0 + y1) / 2,
    cx = cw / 2,
    cz = cd / 2;
  const R0 = 0.035;
  k.to(0, yc, 0, () => skin(k, 'hGold', [cx, chh / 2, cz], R0, { amp: 0.007, seed: 3, res: 0.024 }));
  const fw = cw - 0.05,
    fh = chh - 0.05,
    fd = cd - 0.05;
  face(k, '+z', [0, yc, cz - 0.002], () => {
    piece(k, -fw * 0.27, 0, fw * 0.46, fh, { seed: 1, seams: [[1, 0.04]], lumps: [[0, -0.08, 0.08, 0.1, 0.02]] });
    piece(k, fw * 0.23, -fh * 0.2, fw * 0.54, fh * 0.6, {
      seed: 2,
      lift: 0.003,
      mat: 'hGold2',
      seams: [[0, 0.02]],
      lumps: [[0.04, 0.03, 0.07, 0.08, 0.016]],
    });
    piece(k, fw * 0.23, fh * 0.3, fw * 0.54, fh * 0.4, { seed: 3, lift: 0.002, mat: 'hGold3' });
    k.to(fw * 0.3, 0.004, fh * 0.3, () => service(k, 0.09, 0.05));
  });
  {
    const [tx, ty, tz] = SPEC.tether;
    k.c('hTape', 'z', 0.03, 0.01, tx, ty, cz + 0.014, 16);
    k.c('hAluD', 'z', 0.02, 0.03, tx, ty, cz + 0.01, 16);
    k.rod('hAlu', [tx, ty, cz], [tx, ty, tz - 0.012], 0.007);
    k.torus('hGrip', 'x', 0.015, 0.0045, tx, ty, tz, 20, 8);
  }
  face(k, '-z', [0, yc, -cz + 0.002], () => {
    piece(k, -fw * 0.2, -fh * 0.22, fw * 0.6, fh * 0.56, {
      seed: 11,
      seams: [
        [0, 0.03],
        [1, 0.02],
      ],
      lumps: [[-0.05, 0.05, 0.08, 0.06, 0.015]],
    });
    piece(k, fw * 0.3, -fh * 0.22, fw * 0.4, fh * 0.56, { seed: 12, lift: 0.003, mat: 'hGold2' });
    piece(k, 0, fh * 0.28, fw, fh * 0.44, {
      seed: 13,
      lift: 0.001,
      seams: [
        [0, -0.06],
        [0, 0.09],
      ],
      lumps: [
        [0.02, 0, 0.1, 0.08, 0.02],
        [-0.13, 0.01, 0.06, 0.1, 0.012],
      ],
    });
    pod(k, fw * 0.22, -fh * 0.24, 0.11, 0.13, 0.04, 5, 'hGold3');
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++)
        k.b('hRad', 0.022, 0.004, 0.026, fw * 0.22 + (i - 1) * 0.025, 0.042, -fh * 0.24 + (j - 1) * 0.029, 0);
    k.tube(
      'hCableW',
      [
        [-fw / 2, 0.02, fh * 0.06],
        [-0.05, 0.024, fh * 0.07],
        [0.08, 0.022, fh * 0.05],
        [fw * 0.22, 0.03, -fh * 0.05],
      ],
      0.006,
      8,
      0.04,
    );
    if (k.hi) for (const x of [-0.15, -0.05, 0.05]) k.b('hTapeS', 0.012, 0.012, 0.03, x, 0.024, fh * 0.062, 0.002);
  });
  for (const s of [1, -1]) {
    face(k, s > 0 ? '+x' : '-x', [s * (cx - 0.002), yc, 0], () => {
      piece(k, -fd / 4, 0, fd / 2, fh, { seed: 20 + s, res: 0.025, puff: 0.008 });
      piece(k, fd / 4, 0, fd / 2, fh, { seed: 23 + s, res: 0.025, puff: 0.008, mat: 'hGold2' });
    });
    wing(k, s);
    handle(k, s, y1);
  }
  face(k, '+y', [0, y1 - 0.002, 0], () => {
    piece(k, -fw / 4, 0, fw / 2, fd, { seed: 31, seams: [[1, 0.05]] });
    piece(k, fw / 4, -fd / 4, fw / 2, fd / 2, { seed: 32, lift: 0.002 });
    piece(k, fw / 4, fd / 4, fw / 2, fd / 2, { seed: 33, lift: 0.001, mat: 'hGold3' });
  });
  k.to(0, y1, 0, () => {
    const R = 0.068;
    k.at(M(T(0.14, 0, 0.15), RX(0.15), RZ(-0.15)), () => {
      sleeve(k, 'hGold2', R + 0.006, -0.01, 0.1, 4);
      k.lathe(
        'hDark',
        'y',
        [
          [R + 0.002, 0.09],
          [R + 0.004, 0.13],
          [R - 0.004, 0.13],
        ],
        0,
        0,
        0,
        40,
      );
      k.lathe(
        'hBlack',
        'y',
        [
          [R - 0.004, 0.13],
          [R - 0.006, 0.06],
          [0, 0.06],
        ],
        0,
        0,
        0,
        40,
      );
      for (const y of [0.095, 0.115]) k.ring('hDark', 'y', R - 0.012, R - 0.004, 0.003, 0, y, 0, 32);
      k.lathe(
        'hLens',
        'y',
        [
          [R - 0.008, 0.068],
          [R * 0.7, 0.074],
          [R * 0.35, 0.078],
          [0, 0.08],
        ],
        0,
        0,
        0,
        32,
        { crease: 1 },
      );
      k.c('hDark', 'y', 0.02, 0.014, 0, 0.105, 0, 20);
      for (let i = 0; i < 3; i++)
        k.at(RY((i / 3) * TAU), () => k.b('hDark', R - 0.02, 0.006, 0.003, (R + 0.014) / 2, 0.105, 0, 0));
    });
    const base = [-0.09, 0, 0.2],
      tilt = 0.8,
      yaw = -2.3;
    k.to(...base, () => {
      sleeve(k, 'hGold', 0.03, -0.01, 0.025, 8, 20);
      k.c('hGun', 'y', 0.022, 0.02, 0, 0.032, 0, 20);
      k.c('hTi', 'y', 0.011, 0.03, 0, 0.05, 0, 12);
      k.at(M(T(0, 0.068, 0), RY(yaw)), () => {
        for (const e of [-1, 1]) k.b('hAluD', 0.008, 0.035, 0.022, e * 0.026, 0.005, 0, 0.002);
        k.b('hAluD', 0.06, 0.01, 0.022, 0, -0.01, 0, 0.002);
        k.c('hGun', 'x', 0.012, 0.07, 0, 0.015, 0, 14);
        k.at(M(T(0, 0.015, 0), RX(tilt), T(0, 0.03, 0)), () => dish(k, 0.125, 0.03));
      });
    });
    k.at(M(T(0.17, 0.0, -0.17), RX(-0.45), RZ(-0.45)), () => {
      sleeve(k, 'hGold3', 0.035, -0.02, 0.05, 6, 16);
      k.lathe(
        'hDark',
        'y',
        [
          [0.026, 0.04],
          [0.045, 0.12],
          [0.041, 0.12],
          [0.022, 0.05],
          [0, 0.05],
        ],
        0,
        0,
        0,
        24,
      );
      k.c('hLens', 'y', 0.02, 0.004, 0, 0.053, 0);
    });
    pod(k, -0.1, -0.1, 0.1, 0.09, 0.035, 9, 'hGold');
    k.to(-0.1, 0.035, -0.1, () => {
      k.c('hDish', 'y', 0.028, 0.012, 0, 0.008, 0, 20, { r1: 0.018 });
      k.c('hBrass', 'y', 0.008, 0.02, 0, 0.02, 0, 10);
    });
    k.tube(
      'hCableW',
      [
        [-0.09, 0.025, -0.07],
        [-0.06, 0.022, 0.04],
        [-0.09, 0.02, 0.17],
      ],
      0.005,
      6,
      0.03,
    );
  });
  const Rg = SPEC.ring,
    yb = -hy;
  face(k, '-y', [0, y0 + 0.002, 0], () =>
    piece(k, 0, 0, fw, fd, { seed: 41, puff: 0.004, amp: 0.003, res: 0.03, seams: [[0, 0]], studs: false }),
  );
  const top = y0 + 0.005;
  k.lathe(
    'hAlu',
    'y',
    [
      [Rg.ri, yb],
      [Rg.r, yb],
      [Rg.r, yb + Rg.lip * 0.5],
      [Rg.r - 0.012, yb + Rg.lip],
      [Rg.neck, yb + Rg.lip + 0.004],
      [Rg.neck, top - 0.03],
      [Rg.neck + 0.03, top - 0.012],
      [Rg.neck + 0.03, top],
      [Rg.ri, top],
      [Rg.ri, yb],
    ],
    0,
    0,
    0,
    64,
  );
  k.bolts('hGun', [0, -1, 0], Rg.neck + 0.018, 16, 0.005, 0, top - 0.012, 0);
  k.to(0, yb + 0.045, 0, () =>
    k.at(RX(Math.PI), () =>
      k.surf(
        'hGold2',
        k.hi ? 24 : 8,
        k.hi ? 6 : 1,
        (a, b) => {
          const t = a * TAU,
            r = b * Rg.ri,
            x = Math.cos(t) * r,
            z = Math.sin(t) * r;
          return [x, 0.005 * crinkle(x, z, 2), z, x, z, 0.8];
        },
        { wrap: true },
      ),
    ),
  );
  k.c('hBrass', 'y', 0.025, 0.03, 0.05, yb + 0.035, 0.03, 16);
  k.c('hGun', 'y', 0.018, 0.03, -0.06, yb + 0.035, -0.02, 16);
  for (let i = 0; i < 3; i++)
    k.at(RY((i / 3) * TAU + SPEC.clampPhase), () =>
      k.b('hGrip', 0.004, 0.016, 0.04, Rg.neck + 0.001, yb + Rg.lip + 0.02, 0, 0),
    );
  if (ON && k.hi) PD.satExtras(k, { y1, yb, top, Rg, fw, fh, cz, yc, face, SPEC });
}

function gatherEdges(m) {
  const { positions: P, normals: N, uvs: UV, ao: A, partIds: I } = m.mesh;
  const inner = SPEC.core.map((v) => v / 2 - 0.035),
    yc = SPEC.coreY0 + SPEC.core[1] / 2;
  for (let i = 0; i < A.length; i++) {
    if (m.parts[I[i]].mat !== 'hGold' || UV[i * 2] > 100) continue;
    const b = [P[i * 3], P[i * 3 + 1] - yc, P[i * 3 + 2]],
      n = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]];
    if (Math.hypot(...b.map((v, c) => Math.max(Math.abs(v) - inner[c], 0))) > 0.055) continue;
    const an = n.map(Math.abs),
      c = smooth(0.08, 0.35, an[0] + an[1] + an[2] - Math.max(...an));
    if (c <= 0) continue;
    const k = an.indexOf(Math.min(...an)),
      key = b.reduce((s, v, j) => s + (j === k ? 0 : Math.sign(v) * (j * 4 + 3)), 0);
    const a = b[k],
      w1 = Math.sin(a * 37 + key + 2.5 * Math.sin(a * 11 + key)),
      w2 = Math.sin(a * 19 + key * 2 + Math.sin(a * 7) * 2);
    const ax = [0, 0, 0];
    ax[k] = 1;
    const sd = norm(G.cross(n, ax));
    const t = norm([0, 1, 2].map((j) => n[j] + (ax[j] * w1 * 0.35 + sd[j] * w2 * 0.3) * c));
    N.set(t, i * 3);
    A[i] *= 1 - c * (0.25 + 0.4 * smooth(-0.7, 0.7, w2 + 0.4 * w1));
  }
}
export function sat(o = {}) {
  const m = model('soft-sat', o.lod ? 1 : 0, build);
  if (!m.gathered) {
    m.gathered = true;
    gatherEdges(m);
  }
  if (!o.lod) PD.pgSat?.(m, build);
  return {
    space: 'local',
    models: { 'soft-sat': m },
    instances: [{ id: 'soft-sat', model: 'soft-sat', position: [0, 0, 0], quat: [0, 0, 0, 1], moving: true }],
    model: m,
  };
}
