import { noise, hash, Rng, sstep, clamp } from './corals/util.js';

export const FORM = { on: true, reach: 16, lobe: 0.06, share: 0.12, cap: 0.5, min: 0.16 };

export function refineHeads(meshes, cams, formOf, o = FORM) {
  const st = { heads: 0, caps: 0 };
  if (!o.on) return st;
  const r2 = o.reach * o.reach;
  for (const r of meshes) {
    if (!r.i.length) continue;
    const F = new Float32Array(r.v),
      S = new Int8Array(r.v),
      U = new Uint8Array(r.v),
      W = new Uint32Array(r.v),
      I = r.i,
      nv = F.length >> 3;
    const m0 = I[I.length >> 1] * 8;
    let ok = false;
    for (let c = 0; c < cams.length && !ok; c += 3)
      ok = (cams[c] - F[m0]) ** 2 + (cams[c + 1] - F[m0 + 1]) ** 2 + (cams[c + 2] - F[m0 + 2]) ** 2 < r2;
    if (!ok) continue;
    let v = 0;
    while (v < nv) {
      const id = W[v * 8 + 7] & 0xffff;
      let e = v + 1;
      while (e < nv && (W[e * 8 + 7] & 0xffff) === id) e++;
      const v0 = v;
      v = e;
      if (e - v0 < 150 || formOf(id) !== 'massive') continue;
      let x0 = 1e9,
        y0 = 1e9,
        z0 = 1e9,
        x1 = -1e9,
        y1 = -1e9,
        z1 = -1e9,
        limb = false,
        ux = 0,
        uy = 0,
        uz = 0;
      for (let i = v0; i < e; i++) {
        const f = i * 8;
        if (S[i * 32 + 15] > 0) {
          limb = true;
          break;
        }
        ux += S[i * 32 + 12];
        uy += S[i * 32 + 13];
        uz += S[i * 32 + 14];
        x0 = Math.min(x0, F[f]);
        x1 = Math.max(x1, F[f]);
        y0 = Math.min(y0, F[f + 1]);
        y1 = Math.max(y1, F[f + 1]);
        z0 = Math.min(z0, F[f + 2]);
        z1 = Math.max(z1, F[f + 2]);
      }
      if (limb) continue;
      let ul = Math.hypot(ux, uy, uz);
      if (ul < 1) continue;
      ux /= ul;
      uy /= ul;
      uz /= ul;
      const mx = (x0 + x1) / 2,
        my = (y0 + y1) / 2,
        mz = (z0 + z1) / 2;
      let h0 = 1e9,
        h1 = -1e9;
      for (let i = v0; i < e; i++) {
        const f = i * 8,
          h = (F[f] - mx) * ux + (F[f + 1] - my) * uy + (F[f + 2] - mz) * uz;
        h0 = Math.min(h0, h);
        h1 = Math.max(h1, h);
      }
      const Hh = h1 - h0,
        R = Math.max(x1 - x0, y1 - y0, z1 - z0) * 0.45;
      if (R < o.min || Hh < 0.08) continue;
      const cx = mx + ux * h0,
        cy = my + uy * h0,
        cz = mz + uz * h0,
        rng = new Rng(hash(id, 4242, 1));
      const amp = Math.min(o.lobe, R * o.share),
        sd = rng.range(0, 50);
      const nl = clamp(Math.round(4 + R * 10), 5, 11),
        C = [],
        gap = (R * 1.5) / Math.sqrt(nl);
      for (let t = 0; t < 200 && C.length < nl; t++) {
        const f = (v0 + Math.floor(rng.next() * (e - v0))) * 8,
          x = F[f],
          y = F[f + 1],
          z = F[f + 2];
        if (((x - cx) * ux + (y - cy) * uy + (z - cz) * uz) / Hh < 0.3) continue;
        if (C.some((c) => Math.hypot(c[0] - x, c[1] - y, c[2] - z) < gap)) continue;
        C.push([x, y, z, gap * rng.range(0.75, 1.35), rng.range(0.6, 1.2)]);
      }
      if (C.length < 2) continue;
      const fld = (x, y, z) => {
        const w = gap * 0.25,
          wx = x + w * noise(x * 5 + sd, y * 5, z * 5),
          wy = y + w * noise(x * 5, y * 5 + sd, z * 5),
          wz = z + w * noise(x * 5, y * 5, z * 5 + sd);
        let m1 = -1,
          m2 = -1;
        for (let q = 0; q < C.length; q++) {
          const c = C[q],
            d2 = ((wx - c[0]) ** 2 + (wy - c[1]) ** 2 + (wz - c[2]) ** 2) / (c[3] * c[3]);
          const v = (1 - d2) * c[4];
          if (v > m1) {
            m2 = m1;
            m1 = v;
          } else if (v > m2) m2 = v;
        }
        const top = Math.sqrt(Math.max(0, m1) + 0.02),
          crease = 1 - sstep(0, 0.35, m1 - m2);
        return clamp(top - 0.55 - 0.35 * crease * sstep(-0.2, 0.2, m1), -0.8, 0.8);
      };
      let cap = null;
      if (rng.chance(o.cap)) {
        let dx = ux + rng.sym(0.7),
          dy = uy + rng.sym(0.7),
          dz = uz + rng.sym(0.7),
          best = -1,
          by = -1e9;
        for (let i = v0; i < e; i += 2) {
          const f = i * 8,
            s = (F[f] - mx) * dx + (F[f + 1] - my) * dy + (F[f + 2] - mz) * dz;
          if (s > by) {
            by = s;
            best = f;
          }
        }
        if (best >= 0) {
          cap = [F[best], F[best + 1], F[best + 2], clamp(R * rng.range(0.4, 0.6), 0.1, 0.35)];
          st.caps++;
        }
      }
      r.crease ||= new Int8Array(nv);
      const eps = 0.012;
      for (let i = v0; i < e; i++) {
        const f = i * 8,
          b = i * 32,
          x = F[f],
          y = F[f + 1],
          z = F[f + 2];
        let nx = S[b + 12] / 127,
          ny = S[b + 13] / 127,
          nz = S[b + 14] / 127;
        const kk = sstep(0.08, 0.4, ((x - cx) * ux + (y - cy) * uy + (z - cz) * uz) / Hh),
          k = kk * amp;
        if (k <= 0) continue;
        const h = fld(x, y, z);
        let gx = ((fld(x + eps, y, z) - h) / eps) * k,
          gy = ((fld(x, y + eps, z) - h) / eps) * k,
          gz = ((fld(x, y, z + eps) - h) / eps) * k;
        const dn = gx * nx + gy * ny + gz * nz;
        gx -= nx * dn;
        gy -= ny * dn;
        gz -= nz * dn;
        const gl = Math.hypot(gx, gy, gz);
        if (gl > 1.2) {
          gx *= 1.2 / gl;
          gy *= 1.2 / gl;
          gz *= 1.2 / gl;
        }
        let d = h * k;
        if (cap) {
          const q = Math.hypot(x - cap[0], y - cap[1], z - cap[2]) / cap[3] + 0.3 * noise(x * 7, y * 7, z * 7);
          const c = 1 - sstep(0.75, 1.05, q);
          if (c > 0) {
            d = d * (1 - c) - c * amp * 0.5;
            U[b + 22] = Math.max(U[b + 22], Math.round(c * 230));
            gx *= 1 - c * 0.7;
            gy *= 1 - c * 0.7;
            gz *= 1 - c * 0.7;
          }
        }
        let ox = x - cx,
          oy = y - cy,
          oz = z - cz;
        const ol = Math.hypot(ox, oy, oz) || 1;
        F[f] += (ox / ol) * d;
        F[f + 1] += (oy / ol) * d;
        F[f + 2] += (oz / ol) * d;
        nx -= gx;
        ny -= gy;
        nz -= gz;
        const l = 127 / (Math.hypot(nx, ny, nz) || 1);
        S[b + 12] = Math.round(nx * l);
        S[b + 13] = Math.round(ny * l);
        S[b + 14] = Math.round(nz * l);
        U[b + 20] = Math.round(clamp(U[b + 20] * (1 + 0.3 * h * kk), 0, 255));
        r.crease[i] = Math.round(clamp(h * kk * 1.4, -1, 1) * 127);
      }
      st.heads++;
    }
  }
  return st;
}
