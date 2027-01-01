import { pathSD, poolSD } from '../layout.js';
import { clamp, mix, ss, fbm, noise, n3, f3, shade, triN } from './ground-util.js';
import { Field, grit, cushion, oldStone } from './ground-dress.js';
function poly(pts) {
  const acc = [0];
  for (let i = 1; i < pts.length; i++)
    acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const T = acc[acc.length - 1];
  const at = (f) => {
    const s = f * T;
    let i = 0;
    while (i < pts.length - 2 && acc[i + 1] < s) i++;
    const w = (s - acc[i]) / (acc[i + 1] - acc[i]);
    return [mix(pts[i][0], pts[i + 1][0], w), mix(pts[i][1], pts[i + 1][1], w)];
  };
  return { at, T };
}
export function buildCoping(st, rng, front, back) {
  const F = poly(front),
    B = poly(back);
  const S = [
    [0.0, 0.2, 0.026, 0.012, 0.03, 0.0, -0.012, 0.3, 0.9],
    [0.2, 0.55, 0.046, -0.006, -0.01, 0.035, 0.015, 1.0, 1.02],
    [0.55, 0.7, 0.022, -0.03, 0.04, -0.02, -0.005, 0.5, 0.86],
    [0.7, 1.0, 0.032, 0.014, 0.035, 0.018, -0.01, 0.55, 0.96],
  ];
  const skew = [0, 0.012, -0.015, 0.01, 0];
  const field = new Field(1.1, -1.9, 2.2, 1.4, 0.01);
  S.forEach(([a, b, top, tAl, tAc, o0, o1, dish, tone], i) => {
    const g = (i ? 0.007 : 0) / F.T,
      g2 = (i < 3 ? 0.007 : 0) / F.T;
    const fa = a + g + skew[i],
      fb = b - g2 + skew[i + 1];
    const f0 = F.at(fa),
      f1 = F.at(fb),
      b0 = B.at(a + g),
      b1 = B.at(b - g2);
    f0[0] -= o0;
    f1[0] -= o1;
    const gap = 0.004 + rng() * 0.006;
    b0[0] -= gap;
    b1[0] -= gap;
    const map = (a2, v) => {
      const bb = B.at(mix(a + g, b - g2, v));
      bb[0] -= gap;
      return [mix(mix(f0[0], f1[0], v), bb[0], a2), mix(mix(f0[1], f1[1], v), bb[1], a2)];
    };
    const chips = [];
    const len = (b - a) * F.T;
    for (let k = 0; k < Math.round(len * 8); k++)
      chips.push([rng.range(-0.5, 0.5) * len, rng() < 0.7 ? -1 : 1, rng.range(0.04, 0.08), rng.range(0.01, 0.022)]);
    for (let k = 0; k < (i === 1 ? 2 : 1); k++)
      chips.push([((i + k) % 2 ? 0.46 : -0.46) * len, -1, rng.range(0.1, 0.13), rng.range(0.022, 0.03)]);
    chips.push([rng.range(-0.2, 0.2) * len, -1, 0.12, 0.022]);
    const dc = rng.range(-0.12, 0.12) * len,
      warm = rng.range(-1, 1);
    const depth = Math.hypot(b0[0] - f0[0], b0[1] - f0[1]) / 2,
      vis = 0.13;
    const worn = (x, z) => {
      const r = Math.hypot((x - 0.02) / (depth * 0.95), (z - dc) / Math.min(0.42, len * 0.48));
      return dish * ss(1, 0.1, r);
    };
    const ctr = (b0[0] + f1[0]) / 2,
      cz = (b0[1] + f1[1]) / 2;
    oldStone(st, rng, [f0, b0, b1, f1], top - vis, top, {
      map,
      cell: 0.018,
      rad: 0.024,
      rough: 0.25,
      bow: 0.03,
      tiltX: tAc,
      tiltZ: tAl,
      cuts: 6,
      cutDepth: 0.75,
      soft: 0.012,
      beds: 1,
      bedAmp: 0.006,
      pitF: 16,
      pitA: 0.004,
      disp: (x, y, z, nx, ny) => {
        let d = 0;
        if (ny > 0.2) d -= 0.02 * worn(x, z) * ny + 0.0015 * noise(x * 30, z * 30 + i * 9, 5);
        let bite = 0;
        const rim = ss(vis / 2 - 0.07, vis / 2, y);
        for (const c of chips) {
          const e = Math.hypot(z - c[0], (Math.abs(x) - depth) * 1.1, (y - vis / 2) * 1.1);
          if (Math.sign(x) === c[1] && e < c[2])
            bite = Math.min(bite, -Math.min(c[3] * 0.85, 0.02) * Math.min(1, 1.4 * (1 - e / c[2])) * (0.3 + 0.7 * rim));
        }
        return d + bite;
      },
      paint: (x, y, z, nx, ny, nz, s) => {
        const lz = z - cz,
          lx = x - ctr,
          up = ss(0.4, 0.9, ny),
          n = f3(x * 5, y * 5, z * 5, 3),
          n2 = n3(x * 17, y * 17, z * 17);
        const w = worn(lx, lz) * up,
          lip = ss(0.04, -0.16, lx),
          land = ss(depth - 0.09, depth, lx);
        let k =
          1.08 *
          tone *
          (0.86 + 0.28 * n) *
          (0.95 + 0.1 * n2) *
          (1 + 0.25 * w + 0.2 * s.edge + 0.12 * s.chip) *
          (1 - 0.35 * s.cav);
        const grime = clamp((1 - up) * 0.45 + land * 0.5 * (1 - w) + 0.3 * ss(0.55, 0.7, n), 0, 0.8),
          algae = lip * up * ss(0.4, 0.65, n) * (1 - w * 0.8);
        const moss = clamp(
          1.1 *
            (land * 0.6 + lip * 0.5 + (i === 2 ? 0.15 : 0)) *
            ss(0.38, 0.62, fbm(x * 6, z * 6, 8, 2) + s.cav * 0.2) *
            (1 - 0.8 * w) +
            (1 - up) * 0.7 * ss(0.45, 0.6, n),
          0,
          1,
        );
        let r = 0.225 * k * (1 + 0.05 * warm),
          gg = 0.21 * k,
          bb = 0.185 * k * (1 - 0.06 * warm);
        r = mix(r, 0.11, grime);
        gg = mix(gg, 0.095, grime);
        bb = mix(bb, 0.075, grime);
        r = mix(r, 0.1, algae * 0.5);
        gg = mix(gg, 0.12, algae * 0.5);
        bb = mix(bb, 0.06, algae * 0.5);
        shade(
          st,
          r,
          gg,
          bb,
          1 - 0.3 * s.cav - 0.25 * (1 - up),
          clamp(0.1 + 0.9 * w + 0.3 * s.edge, 0, 1),
          moss,
          clamp(0.2 + 0.2 * lip + 0.2 * (1 - up), 0, 0.45),
          s.rnd,
        );
      },
    });
    const u0 = [f0[0] + 0.03, f0[1]],
      u1 = [f1[0] + 0.03, f1[1]],
      yb = top - vis + 0.005;
    shade(st, 0.08, 0.075, 0.06, 0.4, 0, 0, 0.3, 0.4);
    const q = [
      st.v(u0[0], yb, u0[1], 0, -1, 0),
      st.v(u1[0], yb, u1[1], 0, -1, 0),
      st.v(u1[0] + 0.3, yb, u1[1], 0, -1, 0),
      st.v(u0[0] + 0.3, yb, u0[1], 0, -1, 0),
    ];
    triN(st, q[0], q[1], q[2]);
    triN(st, q[0], q[2], q[3]);
    const nW = Math.max(1, Math.round(len / 0.36));
    for (let r = 0; r < 2; r++)
      for (let k = 0; k < nW; k++) {
        const sh = r ? 0.3 : 0,
          w0 = (k + sh) / nW,
          w1 = (k + 1 + sh) / nW,
          seg = (t) => F.at(mix(a, b, t));
        const p0 = seg(clamp(w0, 0, 1.02)),
          p1 = seg(Math.min(w1, 1.02));
        if (Math.abs(p1[1] - p0[1]) < 0.1) continue;
        const set = 0.06 + rng() * 0.04 + r * 0.01,
          y1 = r ? -0.27 : yb + 0.01,
          tn = rng.range(0.7, 1);
        oldStone(
          st,
          rng,
          [
            [p0[0] + set, p0[1] - 0.005],
            [p0[0] + set + 0.3, p0[1]],
            [p1[0] + set + 0.3, p1[1]],
            [p1[0] + set, p1[1] + 0.005],
          ],
          r ? -0.6 : -0.29,
          y1,
          {
            cell: 0.04,
            vis: 0.2,
            rad: 0.03,
            cuts: 3,
            pitA: 0,
            tilt: 0.03,
            paint: (x, y, z, nx, ny, nz, s) => {
              const n = n3(x * 8 + z * 8, y * 8, 2),
                kk = tn * (0.6 + 0.5 * n);
              shade(st, 0.14 * kk, 0.13 * kk, 0.1 * kk, mix(0.85, 0.5, ss(-0.25, -0.13, y)), 0, 1, 0.5, s.rnd);
            },
          },
        );
      }
  });
  shade(st, 0.1, 0.088, 0.068, 0.7, 0, 0.35, 0.35, 0.3);
  for (let i = 0; i <= 12; i++) {
    const f = F.at(i / 12),
      b = B.at(i / 12),
      k = st.v(f[0] + 0.05, 0.0, f[1], 0, 1, 0),
      k2 = st.v(b[0] + 0.03, -0.02, b[1], 0, 1, 0),
      k3 = st.v(f[0] + 0.14, -0.6, f[1], -1, 0, 0);
    st.v(f[0] + 0.14, -0.06, f[1], -1, 0, 0);
    if (i) {
      triN(st, k - 4, k, k2);
      triN(st, k - 4, k2, k - 3);
      triN(st, k3 - 4, k3, k3 + 1);
      triN(st, k3 - 4, k3 + 1, k3 - 3);
    }
  }
  return field.add(st);
}
export function fillJoints(soil, rk, rng, pave, copeField) {
  const field = pave.heights;
  const lerp = (p, q, t) => [mix(p[0], q[0], t), mix(p[1], q[1], t)];
  for (const f of pave.aged) {
    const q = f.q,
      c = lerp(q[0], q[2], 0.5),
      near = c[1] > -2.5;
    for (let e = 0; e < 4; e++) {
      const A = q[e],
        B = q[(e + 1) % 4],
        len = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (len < 0.05) continue;
      const tx = (B[0] - A[0]) / len,
        tz = (B[1] - A[1]) / len;
      let nx = -tz,
        nz = tx;
      if ((c[0] - A[0]) * nx + (c[1] - A[1]) * nz > 0) {
        nx = -nx;
        nz = -nz;
      }
      const mid = lerp(A, B, 0.5);
      const other =
        field.at(mid[0] + nx * 0.03, mid[1] + nz * 0.03) > -0.04 ||
        field.at(lerp(A, B, 0.25)[0] + nx * 0.025, lerp(A, B, 0.25)[1] + nz * 0.025) > -0.04;
      const cope = copeField.at(mid[0] + nx * 0.04, mid[1] + nz * 0.04) > -0.04;
      const N = Math.max(2, Math.round(len / (near ? 0.06 : 0.14))),
        outer = ss(-0.45, -0.02, pathSD(mid[0], mid[1])),
        wetK = ss(2.2, 0.6, poolSD(mid[0], mid[1]));
      const cols = [-0.03, -0.006, 0.008, cope ? 0.06 : 0.03];
      const soilEdge = !other && !cope;
      if (
        soilEdge &&
        (!near ||
          field.at(mid[0] + nx * 0.1, mid[1] + nz * 0.1) > -0.04 ||
          pave.edging.some((g) => f.t > g[0] - 0.4 && f.t < g[1] + 0.4 && e === (g[2] > 0 ? 1 : 3)))
      )
        continue;
      let prev = null;
      for (let i = 0; i <= N; i++) {
        const t = i / N,
          ext = (t - 0.5) * (len + (other || cope ? 0.02 : -0.01)),
          x = mid[0] + tx * ext,
          z = mid[1] + tz * ext;
        const own = field.max(x - nx * 0.05, z - nz * 0.05, 0.02);
        const h0 = Math.max(own > -0.05 ? own : -0.004, -0.02);
        const n = fbm(x * 3.1, z * 3.1, 301, 3),
          n2 = noise(x * 14, z * 14, 302),
          mossy = ss(0.42, 0.64, fbm(x * 2.6, z * 2.6, 303, 3) + 0.06 * outer + 0.02 * wetK - 0.08);
        const cur = [];
        if (other || cope) {
          const fill =
            h0 - 0.0085 + 0.006 * ss(0.35, 0.7, n) * (0.6 + 0.6 * outer) + 0.003 * mossy * outer + (n2 - 0.5) * 0.003;
          for (const o of cols) {
            const px = x + nx * o,
              pz = z + nz * o,
              side = Math.abs(o) > 0.02 && !(cope && o > 0);
            jointPaint(soil, mossy * (0.3 + 0.5 * outer) * ss(0.25, 0.6, n2 + 0.1), n2, wetK);
            cur.push(soil.v(px, side ? (o > 0 ? h0 - 0.011 : h0 - 0.016) : fill, pz, 0, 1, 0, px, pz));
          }
        }
        if (prev && !soilEdge)
          for (let k = 0; k < cols.length - 1; k++) {
            triN(soil, prev[k], cur[k], cur[k + 1]);
            triN(soil, prev[k], cur[k + 1], prev[k + 1]);
          }
        prev = cur;
        if (near && n > 0.42 && rng() < (other ? 0.5 + outer : 1.2)) {
          const cnt = other ? 1 : 2;
          for (let g = 0; g < cnt; g++) {
            const s = (rng() * len) / N,
              o = other || cope ? rng.range(-0.006, 0.006) : rng.range(-0.05, 0.03),
              px = x + tx * s + nx * o,
              pz = z + tz * s + nz * o;
            const r = other || cope ? rng.range(0.004, 0.008) : 0.005 + 0.014 * rng() ** 2,
              base = field.at(px, pz);
            if (soilEdge && ((o > 0.02 && base > -0.05) || rng() < 0.6)) continue;
            const y = soilEdge ? Math.max(h0, base) + 0.002 : h0 - 0.008;
            const k = rng.range(0.6, 1.2);
            grit(rk, rng, px, y - r * 0.25, pz, r, [0.13 * k, 0.115 * k, 0.095 * k], 0.3);
          }
        }
      }
      if (near && (other || cope) && outer > 0.4 && rng() < 0.35) {
        const p = lerp(A, B, rng.range(0.1, 0.9)),
          own = field.max(p[0], p[1], 0.03);
        if (own > -0.03)
          cushion(soil, rng, () => own - 0.006, p[0], p[1], rng.range(0.03, 0.07), {
            el: 0.3,
            ang: Math.atan2(tz, tx),
            th: 0.008,
            k: 14,
            nr: 4,
          });
      }
    }
  }
}
function jointPaint(m, moss, n, wetK) {
  const k = 0.95 + 0.5 * n,
    gm = clamp(moss, 0, 1) * 0.5;
  shade(
    m,
    mix(0.085 * k, 0.055, gm),
    mix(0.07 * k, 0.066, gm),
    mix(0.055 * k, 0.028, gm),
    0.9,
    0,
    clamp(moss, 0, 0.75),
    0.25 + 0.2 * wetK,
    0.5,
  );
}
