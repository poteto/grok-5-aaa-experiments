import { Mesh, add, sub, madd, cross, norm, mix3, tube } from './kit.js';
import * as PLAN from '../layout.js';
const { clamp, ss, mix, noise } = PLAN;
import { LEGACY_ON, WIND_DIR, DUR, HZ, NF, wx, wz, gust } from './phys-env.js';

const at = (f, y, s) => [wx(f, s), y, wz(f, s)];
export const CROWN = at(0.86, -0.3, 0.8);

const COMPANIONS = [
  { j: [0.78, 0.27, 0.98], d: [1.0, -0.8, 0.2], L: 0.3, seed: 0.61, age: 0.15 },
  { j: [1.04, 0.06, 0.95], d: [0.9, -0.9, 0.1], L: 0.23, seed: 0.83, age: 0.45 },
];

const bez = (P, u) => {
  const w = 1 - u;
  return [0, 1, 2].map(
    (k) => P[0][k] * w * w * w + 3 * P[1][k] * w * w * u + 3 * P[2][k] * w * u * u + P[3][k] * u * u * u,
  );
};

function blade(m, J, D, L, seed, age) {
  const B = norm(cross([0, 1, 0], D)),
    N = cross(B, D),
    NU = 14,
    NV = 20,
    NR = 6,
    K = L / 0.58,
    v0 = m.n,
    i0 = m.ni,
    tip = 0.43,
    jn = -0.08;
  const wid = (a) =>
    a < 0.04
      ? 0.2 * (1 - 0.35 * ((0.04 - a) / 0.13) ** 2)
      : Math.max(0.002, 0.2 * Math.pow(1 - Math.pow(Math.min(1, (a - 0.04) / (tip - 0.04)), 1.6), 1.0));
  m.ex = [1.08 + (age > 0.4 ? 0.1 : 0), age, seed, 0.65];
  for (let j = 0; j <= NV; j++)
    for (let i = 0; i <= NU; i++) {
      const v = (i / NU) * 2 - 1,
        av = Math.abs(v);
      let a, b;
      if (j < NR) {
        const e = j / NR,
          w = wid(jn);
        const q = (av - 0.6) / 0.4,
          r0a = av < 0.6 ? mix(-0.04, -0.15, (av / 0.6) ** 1.2) : -0.15 + 0.07 * (1 - Math.cos(q * 1.57)),
          r0b = av < 0.6 ? (0.12 * av) / 0.6 : mix(0.12, w, Math.sin(q * 1.57));
        a = mix(r0a, mix(0.0, jn, av), e);
        b = mix(r0b, av * w, e);
      } else {
        const s = (j - NR) / (NV - NR),
          ae = mix(jn, tip, s);
        a = mix(mix(0, tip, s), ae, av);
        b = av * wid(ae);
      }
      b *= Math.sign(v) * ((v > 0 ? 1.06 : 0.95) + 0.06 * (noise(a * 20 + seed * 30, v > 0 ? 1 : 7, 12) - 0.5));
      const h =
        0.03 * (noise(a * 8 + seed * 9, 3 + Math.sign(v), 13) - 0.4) * av * av -
        0.1 * Math.pow(ss(0.02, tip, a), 1.6) +
        0.035 * av * av * clamp(Math.abs(b) / 0.2 / Math.max(av, 0.1), 0, 1) * (1 - ss(0.25, tip, a)) -
        0.03 * ss(-0.02, -0.15, a);
      const p = madd(madd(madd(J, D, a * K), B, b * K), N, h * K),
        n = 0.9 + 0.2 * noise(a * 15, b * 15, (seed * 50) | 0);
      m.col = [0.03 * n, 0.082 * n, 0.02 * n];
      m.ao = 0.8 + 0.2 * av;
      m.v(p[0], p[1], p[2], 0, 1, 0, i / NU, clamp((a + 0.15) / 0.58, 0, 1));
    }
  for (let j = 0; j < NV; j++)
    for (let i = 0; i < NU; i++) {
      const a = v0 + j * (NU + 1) + i,
        c = a + NU + 1;
      m.quad(a, a + 1, c + 1, c);
    }
  m.smooth(v0, i0);
}

export function buildCrown(peakGreen) {
  if (!LEGACY_ON) return null;
  const m = new Mesh(2000),
    wts = [],
    ids = [],
    rec = new Float32Array(NF * COMPANIONS.length * 2);
  COMPANIONS.forEach((c, n) => {
    const J = at(...c.j),
      dv = at(...c.d),
      D = norm(sub(dv, at(0, 0, 0))),
      H = norm([J[0] - CROWN[0], 0, J[2] - CROWN[2]]);
    const base = add(madd(CROWN, H, 0.015), [0, -0.15, 0]),
      end = add(J, [0, -0.006, 0]);
    const P = [
      base,
      add(base, [H[0] * 0.03, 0.12 + (J[1] - CROWN[1]) * 0.7, H[2] * 0.03]),
      sub(madd(end, H, -0.04), [0, 0.12, 0]),
      end,
    ];
    let v0 = m.n;
    const pts = [];
    for (let i = 0; i <= 14; i++) pts.push(bez(P, i / 14));
    m.ex = [0.02, 0.25, 0.37, 0.35];
    tube(m, pts, (t) => c.L * mix(0.045, 0.024, t) * (t > 0.95 ? 0.5 : 1), 6, {
      fn: (t) => {
        m.col = mix3([0.07, 0.08, 0.035], [0.065, 0.1, 0.04], t);
        m.ao = 0.75 + 0.25 * t;
      },
    });
    for (let i = v0; i < m.n; i++) {
      const q = i * 20,
        t = Math.floor((i - v0) / 7) / 14;
      m.d[q + 6] = 0.62 + (0.1 * ((i - v0) % 7)) / 6;
      m.d[q + 7] = 0.2 + 0.3 * t;
      wts.push(t * t);
      ids.push(n);
    }
    v0 = m.n;
    blade(m, J, D, c.L, c.seed, c.age);
    for (let i = v0; i < m.n; i++) {
      wts.push(1);
      ids.push(n);
    }
    const w0 = 7 + n * 2.3;
    let x = 0,
      vx = 0,
      y = 0,
      vy = 0;
    for (let f = 0; f < NF; f++) {
      for (let k = 0; k < 2; k++) {
        const t = (f + k / 2) / HZ,
          dt = 0.5 / HZ,
          g = gust(J[0], J[2], t);
        const A = g * (0.035 + 0.03 * noise(t * 3, n * 9, 5)) * w0 * w0,
          Bq = g * (noise(t * 4, n * 5 + 40, 6) - 0.5) * 0.06 * w0 * w0;
        vx += (A - w0 * w0 * x - 0.5 * w0 * vx) * dt;
        x += vx * dt;
        vy += (Bq - w0 * w0 * y - 0.5 * w0 * vy) * dt;
        y += vy * dt;
      }
      rec[(f * COMPANIONS.length + n) * 2] = x;
      rec[(f * COMPANIONS.length + n) * 2 + 1] = y;
    }
  });
  const g = m.build(),
    nv = wts.length,
    M = COMPANIONS.length;
  let gm = 0;
  for (let k = 1; k < g.color.length; k += 4) gm = Math.max(gm, g.color[k]);
  const sc = peakGreen / gm;
  for (let k = 0; k < g.color.length; k += 4) for (let c = 0; c < 3; c++) g.color[k + c] *= sc;
  const rest = g.position.slice(),
    rn = g.normal.slice(),
    off = new Float32Array(M * 2),
    W8 = Float32Array.from(wts);
  function deform(t, op, on) {
    const f = clamp(t, 0, DUR) * HZ,
      i0 = Math.min(NF - 2, Math.floor(f)),
      u = f - i0;
    for (let n = 0; n < M; n++) {
      const q = (i0 * M + n) * 2,
        a = mix(rec[q], rec[q + M * 2], u),
        b = mix(rec[q + 1], rec[q + 1 + M * 2], u);
      off[n * 2] = WIND_DIR[0] * a - WIND_DIR[1] * b;
      off[n * 2 + 1] = WIND_DIR[1] * a + WIND_DIR[0] * b;
    }
    for (let i = 0; i < nv; i++) {
      const n = ids[i] * 2,
        w = W8[i];
      op[i * 3] = rest[i * 3] + off[n] * w;
      op[i * 3 + 1] = rest[i * 3 + 1];
      op[i * 3 + 2] = rest[i * 3 + 2] + off[n + 1] * w;
    }
    if (on) on.set(rn);
  }
  return { geometry: g, deform, bytes: rec.byteLength + rest.byteLength };
}
