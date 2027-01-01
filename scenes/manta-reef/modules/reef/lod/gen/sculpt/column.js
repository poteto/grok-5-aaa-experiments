import { noise, clamp, sat, mix, sstep, len3, NA, TAU, readA } from './core.js';

export function planColumns(ctx, limbs, budget) {
  const { rng, K, sun } = ctx,
    src = ctx.src;
  limbs = limbs.filter((L) => L.len > 1e-3 && L.rmax > 1e-3);
  if (!limbs.length) return null;
  const per = budget / limbs.length;
  const s0 = clamp(Math.round(Math.sqrt(per / 2)), 5, 14),
    r0 = clamp(Math.round(per / (2 * s0)) - 1, 2, 16);
  const list = limbs.map((L) => {
    const cum = [0];
    for (let k = 1; k < L.n; k++)
      cum.push(
        cum[k - 1] +
          len3(L.P[k * 4] - L.P[k * 4 - 4], L.P[k * 4 + 1] - L.P[k * 4 - 3], L.P[k * 4 + 2] - L.P[k * 4 - 2]),
      );
    const a0 = new Float32Array(NA),
      a1 = new Float32Array(NA);
    readA(src, L.V[0], a0, 0);
    readA(src, L.V[L.n - 1], a1, 0);
    return {
      L,
      cum,
      len: cum[L.n - 1] || L.len,
      a0,
      a1,
      ph: rng.range(0, 30),
      cover: L.s === 3 ? 0.9 : L.s === 4 ? 0.95 : 1,
    };
  });
  const emit = (out, lv) => {
    const k = Math.pow(1.42, lv),
      sides = Math.max(4, Math.round(s0 / k)),
      rings = Math.max(2, Math.round(r0 / k));
    for (const m of list) {
      const { L, cum, len } = m,
        v0 = out.nv,
        rb = L.rmax * m.cover,
        body = Math.max(len * 0.5, len - rb * 0.6);
      let tx = 0,
        ty = 1,
        tz = 0,
        bx = 1,
        by = 0,
        bz = 0,
        first = true,
        x = 0,
        y = 0,
        z = 0,
        r = rb;
      const put = (px, py, pz, nx, ny, nz, u, c) => {
        const v = out.raw(L.V[u < 0.5 ? 0 : L.n - 1], px, py, pz);
        for (let q = 0; q < NA; q++) out.A[v * NA + q] = mix(m.a0[q], m.a1[q], u);
        out.A[v * NA + 11] = Math.max(1, m.a1[11]);
        out.A[v * NA + 7] = (r / 0.06) * 127;
        out.nrm(v, nx, ny, nz);
        const ndl = sat(0.5 + 0.5 * (nx * sun[0] + ny * sun[1] + nz * sun[2]));
        out.X[v * 4] = (0.6 + 0.5 * u) * c;
        out.X[v * 4 + 1] = (0.65 + 0.45 * u) * c * (0.85 + 0.3 * ndl);
        out.X[v * 4 + 2] = 0.85;
        out.X[v * 4 + 3] = 0.3;
      };
      let cx = 0,
        cy = 0,
        cz = 1;
      for (let j = 0; j <= rings; j++) {
        const u = j / rings,
          s = u * body;
        let i = 0;
        while (i < L.n - 2 && cum[i + 1] < s) i++;
        const t = sat((s - cum[i]) / Math.max(1e-6, cum[i + 1] - cum[i])),
          c = i * 4,
          P = L.P;
        x = mix(P[c], P[c + 4], t);
        y = mix(P[c + 1], P[c + 5], t);
        z = mix(P[c + 2], P[c + 6], t);
        const ra = P[c + 3],
          rc = i + 1 < L.rings ? P[c + 7] : ra;
        r = Math.max(mix(ra, rc, t) * m.cover, rb * 0.8);
        const dx = P[c + 4] - P[c],
          dy = P[c + 5] - P[c + 1],
          dz = P[c + 6] - P[c + 2],
          l = len3(dx, dy, dz);
        if (l > 1e-6) {
          tx = dx / l;
          ty = dy / l;
          tz = dz / l;
        }
        if (first) {
          if (Math.abs(ty) < 0.9) {
            bx = tz;
            by = 0;
            bz = -tx;
          }
          first = false;
        }
        const d = bx * tx + by * ty + bz * tz;
        bx -= tx * d;
        by -= ty * d;
        bz -= tz * d;
        const bl = len3(bx, by, bz) || 1;
        bx /= bl;
        by /= bl;
        bz /= bl;
        cx = ty * bz - tz * by;
        cy = tz * bx - tx * bz;
        cz = tx * by - ty * bx;
        const sw = noise(s / Math.max(0.08, rb * 2.5) + m.ph, m.ph, 1.5);
        r *= 1 + 0.1 * K * sw;
        for (let q = 0; q < sides; q++) {
          const an = (q / sides) * TAU + m.ph,
            ca = Math.cos(an),
            sa = Math.sin(an);
          const ex = bx * ca + cx * sa,
            ey = by * ca + cy * sa,
            ez = bz * ca + cz * sa;
          const fl = noise(ca * 1.2 + m.ph, sa * 1.2, s * 4),
            rr = r * (1 + 0.08 * K * fl);
          put(x + ex * rr, y + ey * rr, z + ez * rr, ex, ey, ez, u, 1 + 0.5 * K * (sw + fl) * 0.6);
        }
      }
      for (let q = 0; q < sides; q++) {
        const an = (q / sides) * TAU + m.ph,
          ca = Math.cos(an),
          sa = Math.sin(an),
          ex = bx * ca + cx * sa,
          ey = by * ca + cy * sa,
          ez = bz * ca + cz * sa;
        put(
          x + (ex * 0.7 + tx * 0.6) * r,
          y + (ey * 0.7 + ty * 0.6) * r,
          z + (ez * 0.7 + tz * 0.6) * r,
          ex * 0.7 + tx * 0.7,
          ey * 0.7 + ty * 0.7,
          ez * 0.7 + tz * 0.7,
          1,
          1.05,
        );
      }
      put(x + tx * r * 0.85, y + ty * r * 0.85, z + tz * r * 0.85, tx, ty, tz, 1, 1.1);
      for (let j = 0; j <= rings; j++)
        for (let q = 0; q < sides; q++) {
          const a = v0 + j * sides + q,
            b = v0 + j * sides + ((q + 1) % sides);
          out.tri(a, b, b + sides);
          out.tri(a, b + sides, a + sides);
        }
      const last = v0 + (rings + 1) * sides;
      for (let q = 0; q < sides; q++) out.tri(last + q, last + ((q + 1) % sides), out.nv - 1);
    }
  };
  const rm = limbs.reduce((a, L) => a + L.rmax, 0) / limbs.length;
  return { emit, nlev: s0 >= 8 ? 3 : 2, err: (lv) => rm * 0.12 * lv, tscale: 0 };
}
