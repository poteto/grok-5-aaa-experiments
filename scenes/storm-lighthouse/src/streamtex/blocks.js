export const BCELL = 1.0,
  BSLAB = 1.5,
  BHASH = 1 << 16;

export function chartOf(site, P, N) {
  const T = site.tower;
  if (Math.abs(N[1]) < 0.75) {
    const dx = P[0] - T[0],
      dz = P[2] - T[1],
      rr = Math.hypot(dx, dz);
    if (rr < T[2] && P[1] > T[3]) {
      const l = Math.hypot(N[0], N[2]) || 1;
      if ((dx * N[0] + dz * N[2]) / (rr * l) > 0.6) return 5;
    }
    const a = Math.round((Math.atan2(N[0], -N[2]) - site.bearing) / 0.7853982 + 16);
    return (a & 3) + 1;
  }
  return N[1] > 0 ? 0 : -1;
}

export function chartUV(site, pr, x, y, z, o) {
  if (pr === 0) {
    o[0] = x;
    o[1] = z;
    o[2] = y;
    return o;
  }
  if (pr === 5) {
    const dx = x - site.tower[0],
      dz = z - site.tower[1];
    let a = Math.atan2(dz, dx) / 6.2831853 + 1;
    a -= Math.floor(a);
    o[0] = a * 48;
    o[1] = y;
    o[2] = Math.hypot(dx, dz);
    return o;
  }
  const a = (pr - 1) * 0.7853982 + site.bearing,
    c = Math.cos(a),
    s = Math.sin(a);
  o[0] = x * c + z * s;
  o[1] = y;
  o[2] = -x * s + z * c;
  return o;
}
export const bhash = (pr, i, j, s) => {
  let h = (Math.imul(i, 0x8da6b343 | 0) ^ Math.imul(j, 0xd8163841 | 0) ^ Math.imul(s * 8 + pr, 0xcb1ab31f | 0)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  return h & (BHASH - 1);
};

export function findBlocks(world, site) {
  const R = [];
  const o = [0, 0, 0];
  let id = 1;
  for (const m of world.meshes || []) {
    const g = m.geo;
    if (!g?.ni || !g.f || m.name === 'rock') continue;
    if (m.inst && m.inst.length !== 16) continue;
    if (
      m.inst &&
      (Math.abs(m.inst[0] - 1) > 1e-3 || Math.abs(m.inst[3]) + Math.abs(m.inst[7]) + Math.abs(m.inst[11]) > 1e-3)
    )
      continue;
    const F = g.f,
      B = g.b,
      S = g.s || new Int8Array(g.b.buffer, g.b.byteOffset, g.b.byteLength),
      U = new Uint32Array(g.b.buffer, g.b.byteOffset, g.nv * 8),
      I = g.idx;
    const same = (a, b) =>
      B[a * 32 + 24] === B[b * 32 + 24] &&
      B[a * 32 + 25] === B[b * 32 + 25] &&
      (U[a * 8 + 7] & 0xffffff) === (U[b * 8 + 7] & 0xffffff);
    let t = 0;
    while (t < g.ni) {
      const v0 = I[t],
        raw = B[v0 * 32 + 24],
        mt = raw & 31;
      if (mt !== 1 && mt !== 2) {
        t += 3;
        continue;
      }
      let e = t + 3;
      const x0 = F[v0 * 8],
        y0 = F[v0 * 8 + 1],
        z0 = F[v0 * 8 + 2];
      while (e < g.ni && e - t < 3000) {
        const v = I[e];
        if (!same(v0, v) || Math.abs(F[v * 8] - x0) + Math.abs(F[v * 8 + 1] - y0) + Math.abs(F[v * 8 + 2] - z0) > 7)
          break;
        e += 3;
      }
      faces(F, S, I, t, e, mt, raw & 32, site, R, o, id++);
      t = e;
    }
  }
  return R;
}

const acc = new Float64Array(16 * 4);
function faces(F, S, I, t0, t1, mt, held, site, R, o, id) {
  acc.fill(0);
  const P = [0, 0, 0],
    N = [0, 0, 0];
  const n = (t1 - t0) / 3;
  if (n < 2) return;
  const cls = new Int8Array(n);
  for (let t = t0, k = 0; t < t1; t += 3, k++) {
    const a = I[t] * 8,
      b = I[t + 1] * 8,
      c = I[t + 2] * 8;
    const ux = F[b] - F[a],
      uy = F[b + 1] - F[a + 1],
      uz = F[b + 2] - F[a + 2],
      vx = F[c] - F[a],
      vy = F[c + 1] - F[a + 1],
      vz = F[c + 2] - F[a + 2];
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    cls[k] = -1;
    if (l < 1e-7) continue;
    nx /= l;
    ny /= l;
    nz /= l;
    const q = I[t] * 32 + 12;
    if (nx * S[q] + ny * S[q + 1] + nz * S[q + 2] < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    P[0] = F[a];
    P[1] = F[a + 1];
    P[2] = F[a + 2];
    N[0] = nx;
    N[1] = ny;
    N[2] = nz;
    const pr = chartOf(site, P, N);
    if (pr < 0) continue;
    let side = 0;
    if (pr >= 1 && pr <= 4) {
      const an = (pr - 1) * 0.7853982 + site.bearing;
      side = -nx * Math.sin(an) + nz * Math.cos(an) < 0 ? 1 : 0;
    }
    const c2 = pr * 2 + side;
    cls[k] = c2;
    acc[c2 * 4] += l;
    acc[c2 * 4 + 1] += nx * l;
    acc[c2 * 4 + 2] += ny * l;
    acc[c2 * 4 + 3] += nz * l;
  }
  let best = 0;
  for (let c = 0; c < 12; c++) best = Math.max(best, acc[c * 4]);
  if (best < 0.06) return;
  for (let c = 0; c < 12; c++) {
    if (acc[c * 4] < Math.max(0.06, best * 0.3)) continue;
    const pr = c >> 1,
      side = c & 1;
    const pts = [];
    let ref = null,
      dmax = -1e9,
      dmin = 1e9;
    let ex = 1,
      ey = 0,
      el = 0;
    for (let t = t0, k = 0; t < t1; t += 3, k++) {
      if (cls[k] !== c) continue;
      const s0 = pts.length;
      for (let j = 0; j < 3; j++) {
        const a = I[t + j] * 8;
        chartUV(site, pr, F[a], F[a + 1], F[a + 2], o);
        if (pr === 5) {
          if (ref === null) ref = o[0];
          else {
            if (o[0] - ref > 24) o[0] -= 48;
            else if (ref - o[0] > 24) o[0] += 48;
          }
        }
        pts.push(o[0], o[1]);
        dmax = Math.max(dmax, o[2]);
        dmin = Math.min(dmin, o[2]);
      }
      if (pr === 0)
        for (let j = 0; j < 3; j++) {
          const i1 = s0 + j * 2,
            i2 = s0 + ((j + 1) % 3) * 2,
            dx = pts[i2] - pts[i1],
            dy = pts[i2 + 1] - pts[i1 + 1],
            l = Math.hypot(dx, dy);
          if (l > el * 1.05) {
            el = l;
            ex = dx / l;
            ey = dy / l;
          }
        }
    }
    const cnt = pts.length / 2;
    const box = (cx, cy) => {
      let a0 = 1e9,
        a1 = -1e9,
        b0 = 1e9,
        b1 = -1e9;
      for (let i = 0; i < pts.length; i += 2) {
        const u = pts[i] * cx + pts[i + 1] * cy,
          v = -pts[i] * cy + pts[i + 1] * cx;
        if (u < a0) a0 = u;
        if (u > a1) a1 = u;
        if (v < b0) b0 = v;
        if (v > b1) b1 = v;
      }
      return [a0, a1, b0, b1];
    };
    let bx = box(ex, ey);
    if (pr === 0) {
      const b2 = box(1, 0);
      if ((b2[1] - b2[0]) * (b2[3] - b2[2]) < (bx[1] - bx[0]) * (bx[3] - bx[2]) * 1.02) {
        bx = b2;
        ex = 1;
        ey = 0;
      }
    }
    const hu = (bx[1] - bx[0]) / 2,
      hv = (bx[3] - bx[2]) / 2;
    if (hu < 0.08 || hv < 0.08 || hu > 3 || hv > 3) continue;
    if (acc[c * 4] / 2 < hu * hv * 4 * 0.45) continue;
    const mu = (bx[0] + bx[1]) / 2,
      mv = (bx[2] + bx[3]) / 2;
    let cu = mu * ex - mv * ey;
    const cv = mu * ey + mv * ex;
    if (pr === 5) cu = ((cu % 48) + 48) % 48;
    const depth = pr === 0 || pr === 5 || !side ? dmax : dmin;
    R.push(pr, cu, cv, hu, hv, Math.atan2(ey, ex), depth, side, id, (mt === 2 ? 1 : 0) + (held ? 2 : 0));
  }
}

export function packBlocks(R) {
  const n = R.length / 10,
    cells = new Map();
  for (let i = 0; i < n; i++) {
    const b = i * 10,
      pr = R[b];
    const eu = Math.abs(Math.cos(R[b + 5])) * R[b + 3] + Math.abs(Math.sin(R[b + 5])) * R[b + 4],
      ev = Math.abs(Math.sin(R[b + 5])) * R[b + 3] + Math.abs(Math.cos(R[b + 5])) * R[b + 4];
    const s = 0;
    for (let j = Math.floor((R[b + 2] - ev) / BCELL); j <= Math.floor((R[b + 2] + ev) / BCELL); j++)
      for (let k = Math.floor((R[b + 1] - eu) / BCELL); k <= Math.floor((R[b + 1] + eu) / BCELL); k++) {
        let kk = k;
        if (pr === 5) kk = ((k % 48) + 48) % 48;
        const h = bhash(pr, kk, j, s);
        let L = cells.get(h);
        if (!L) cells.set(h, (L = []));
        if (L[L.length - 1] !== i) L.push(i);
      }
  }
  let ni = 0;
  for (const L of cells.values()) ni += L.length;
  const i0 = BHASH * 2,
    f0 = i0 + ni;
  const buf = new ArrayBuffer((f0 + n * 12) * 4 + 16),
    u = new Uint32Array(buf),
    f = new Float32Array(buf);
  let at = i0;
  for (const [h, L] of cells) {
    u[h * 2] = at;
    u[h * 2 + 1] = L.length;
    for (const i of L) u[at++] = f0 + i * 12;
  }
  for (let i = 0; i < n; i++) {
    const b = i * 10,
      d = f0 + i * 12;
    f[d] = R[b + 1];
    f[d + 1] = R[b + 2];
    f[d + 2] = R[b + 3];
    f[d + 3] = R[b + 4];
    f[d + 4] = Math.cos(R[b + 5]);
    f[d + 5] = Math.sin(R[b + 5]);
    f[d + 6] = R[b + 6];
    u[d + 7] = R[b] | (R[b + 7] << 4) | (R[b + 9] << 8);
    u[d + 8] = R[b + 8];
  }
  return { data: u, count: n };
}
