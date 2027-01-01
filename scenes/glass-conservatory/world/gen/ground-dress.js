import { clamp, mix, ss, n3, f3, sf3, shade, triN } from './ground-util.js';
export class Field {
  constructor(x0, z0, x1, z1, c = 0.01) {
    this.x0 = x0;
    this.z0 = z0;
    this.c = c;
    this.nx = Math.ceil((x1 - x0) / c);
    this.nz = Math.ceil((z1 - z0) / c);
    this.a = new Float32Array(this.nx * this.nz).fill(-9);
  }
  add(m, i0 = 0, i1 = m.ni) {
    const D = m.d,
      I = m.idx,
      { x0, z0, c, nx, nz, a } = this;
    for (let t = i0; t < i1; t += 3) {
      const A = I[t] * 20,
        B = I[t + 1] * 20,
        C = I[t + 2] * 20;
      const ax = (D[A] - x0) / c,
        az = (D[A + 2] - z0) / c,
        bx = (D[B] - x0) / c,
        bz = (D[B + 2] - z0) / c,
        cx = (D[C] - x0) / c,
        cz = (D[C + 2] - z0) / c;
      const i_0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
        i_1 = Math.min(nx - 1, Math.ceil(Math.max(ax, bx, cx)));
      if (i_0 > i_1) continue;
      const j_0 = Math.max(0, Math.floor(Math.min(az, bz, cz))),
        j_1 = Math.min(nz - 1, Math.ceil(Math.max(az, bz, cz)));
      if (j_0 > j_1) continue;
      const ar = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
      if (Math.abs(ar) < 1e-9) continue;
      for (let j = j_0; j <= j_1; j++)
        for (let i = i_0; i <= i_1; i++) {
          const px = i + 0.5,
            pz = j + 0.5,
            u = ((cx - bx) * (pz - bz) - (cz - bz) * (px - bx)) / ar,
            v = ((ax - cx) * (pz - cz) - (az - cz) * (px - cx)) / ar,
            w = 1 - u - v;
          if (u < -0.01 || v < -0.01 || w < -0.01) continue;
          const h = D[A + 1] * u + D[B + 1] * v + D[C + 1] * w,
            k = j * nx + i;
          if (h > a[k]) a[k] = h;
        }
    }
    return this;
  }
  at(x, z) {
    const i = Math.floor((x - this.x0) / this.c),
      j = Math.floor((z - this.z0) / this.c);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -9 : this.a[j * this.nx + i];
  }
  max(x, z, r) {
    let h = this.at(x, z);
    for (let k = 0; k < 8; k++) {
      const a = k * 0.7854;
      h = Math.max(h, this.at(x + Math.cos(a) * r, z + Math.sin(a) * r));
    }
    return h;
  }
  min(x, z, r) {
    let h = this.at(x, z);
    for (let k = 0; k < 8; k++) {
      const a = k * 0.7854;
      h = Math.min(h, this.at(x + Math.cos(a) * r, z + Math.sin(a) * r));
    }
    return h;
  }
}
export function grit(m, rng, x, y, z, r, col, wet = 0.3, moss = 0) {
  const K = 5,
    a0 = rng() * 6.283,
    el = rng.range(0.6, 0.95),
    h = r * rng.range(0.45, 0.8),
    ca = Math.cos(a0),
    sa = Math.sin(a0),
    rnd = rng();
  shade(m, col[0], col[1], col[2], 1, 0, moss, wet, rnd);
  const top = m.v(x + (rng() - 0.5) * r * 0.4, y + h, z + (rng() - 0.5) * r * 0.4, 0, 1, 0, x, z),
    b = m.n;
  shade(m, col[0] * 0.7, col[1] * 0.7, col[2] * 0.7, 0.65, 0, moss, wet, rnd);
  for (let k = 0; k < K; k++) {
    const a = (k / K) * 6.2832,
      rr = r * rng.range(0.8, 1.15),
      u = Math.cos(a) * rr,
      v = Math.sin(a) * rr * el,
      dx = u * ca - v * sa,
      dz = u * sa + v * ca,
      l = Math.hypot(dx, dz);
    m.v(x + dx, y + h * 0.1, z + dz, (dx / l) * 0.85, 0.5, (dz / l) * 0.85, x + dx, z + dz);
  }
  m.ao = 1;
  for (let k = 0; k < K; k++) triN(m, top, b + k, b + ((k + 1) % K));
}
export function cushion(m, rng, surf, x, z, r, o = {}) {
  const el = o.el ?? rng.range(0.55, 1),
    ang = o.ang ?? rng() * 3.14,
    th = o.th ?? r * 0.3,
    sd = rng() * 40,
    rnd = rng(),
    tone = rng.range(0.85, 1.15) * (o.tone ?? 1);
  const K = o.k ?? clamp(Math.round(r / 0.006), 10, 22),
    NR = o.nr ?? 4,
    ca = Math.cos(ang),
    sa = Math.sin(ang),
    y0 = surf(x, z);
  const b0 = m.n,
    i0 = m.ni,
    drops = o.drop ?? 0.06;
  const put = (u, v, t) => {
    const dx = u * ca - v * sa,
      dz = u * sa + v * ca,
      px = x + dx,
      pz = z + dz;
    let g = surf(px, pz);
    g = clamp(g, y0 - drops, y0 + drops * (o.rise ?? 0.4));
    const lump = f3(px * 30 + sd, 1.3, pz * 30, 2) - 0.5,
      dome = Math.pow(Math.max(0, 1 - t), 0.7);
    const y = g + th * dome * (1.2 + lump * 2.2) + 0.001 - (t >= 1 ? 0.015 : 0);
    const c = tone * (0.65 + 0.5 * dome) * (1 + lump * 0.8);
    shade(m, 0.05 * c, 0.06 * c, 0.024 * c, 0.7 + 0.3 * dome, 0, t >= 1 ? 0.7 : 1, o.wet ?? 0.35, rnd);
    return m.v(px, y, pz, 0, 1, 0, px, pz);
  };
  const c0 = put(0, 0, 0);
  let prev = null;
  const edge = [];
  for (let k = 0; k < K; k++) {
    const a = (k / K) * 6.2832;
    edge.push(clamp(1 + 1.3 * sf3(Math.cos(a) * 1.6 + sd, Math.sin(a) * 1.6, 3.0, 2), 0.45, 1.4));
  }
  for (let j = 1; j <= NR; j++) {
    const t = j === NR ? 1 : (j / (NR - 1)) * 0.92,
      cur = [];
    for (let k = 0; k < K; k++) {
      const a = (k / K) * 6.2832,
        rr = r * edge[k] * t;
      cur.push(put(Math.cos(a) * rr, Math.sin(a) * rr * el, t));
    }
    for (let k = 0; k < K; k++) {
      const k2 = (k + 1) % K;
      if (!prev) triN(m, c0, cur[k], cur[k2]);
      else {
        triN(m, prev[k], cur[k], cur[k2]);
        triN(m, prev[k], cur[k2], prev[k2]);
      }
    }
    prev = cur;
  }
  m.smooth(b0, i0);
}
const hash3 = (i, j, k) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
export function pits(x, y, z, keep = 0.5, rad = 0.4) {
  const i = Math.floor(x - 0.5),
    j = Math.floor(y - 0.5),
    k = Math.floor(z - 0.5);
  let best = 0;
  for (let a = 0; a < 2; a++)
    for (let b = 0; b < 2; b++)
      for (let c = 0; c < 2; c++) {
        const I = i + a,
          J = j + b,
          K = k + c,
          h = hash3(I, J, K);
        if (h > keep) continue;
        const h2 = hash3(K + 71, I, J),
          r = Math.min(0.4, rad * (0.5 + h2 * 0.8)),
          dx = I + 0.4 + 0.2 * ((h * 37.1) % 1) - x,
          dy = J + 0.4 + 0.2 * ((h2 * 53.7) % 1) - y,
          dz = K + 0.4 + 0.2 * ((h * 91.3) % 1) - z,
          d = (dx * dx + dy * dy * 1.3 + dz * dz) / (r * r);
        if (d < 1) best = Math.max(best, (1 - d) * (0.6 + 0.4 * h2));
      }
  return best;
}
function boxGrid(nu, nw, nv) {
  const P = [],
    T = [],
    map = new Map();
  const id = (i, k, j) => {
    const key = (i * 512 + k) * 512 + j;
    let q = map.get(key);
    if (q === undefined) {
      q = P.length / 3;
      map.set(key, q);
      P.push((i / nu) * 2 - 1, k / nw, (j / nv) * 2 - 1);
    }
    return q;
  };
  const quad = (a, b, c, d, flip) => {
    if (flip) T.push(a, c, b, a, d, c);
    else T.push(a, b, c, a, c, d);
  };
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) quad(id(i, nw, j), id(i + 1, nw, j), id(i + 1, nw, j + 1), id(i, nw, j + 1), true);
  for (let k = 0; k < nw; k++) {
    for (let i = 0; i < nu; i++) {
      quad(id(i, k, nv), id(i + 1, k, nv), id(i + 1, k + 1, nv), id(i, k + 1, nv), false);
      quad(id(i, k, 0), id(i + 1, k, 0), id(i + 1, k + 1, 0), id(i, k + 1, 0), true);
    }
    for (let j = 0; j < nv; j++) {
      quad(id(nu, k, j), id(nu, k, j + 1), id(nu, k + 1, j + 1), id(nu, k + 1, j), true);
      quad(id(0, k, j), id(0, k, j + 1), id(0, k + 1, j + 1), id(0, k + 1, j), false);
    }
  }
  return { P, T };
}
const ease = (t, r) => {
  const s = t < 0 ? -1 : 1,
    a = Math.abs(t),
    q = 0.72;
  return s * (a < q ? (a / q) * (1 - r) : 1 - r + (r * (a - q)) / (1 - q));
};
export function oldStone(m, rng, q, bot, top, o = {}) {
  const cr = (q[1][0] - q[0][0]) * (q[3][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[3][0] - q[0][0]);
  if (cr < 0 && !o.map) q = [q[0], q[3], q[2], q[1]];
  const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const hx = (len(q[0], q[1]) + len(q[3], q[2])) / 4,
    hz = (len(q[0], q[3]) + len(q[1], q[2])) / 4;
  const vis = Math.min(top - bot, o.vis ?? 9),
    cell = o.cell ?? 0.02,
    rad = Math.min(o.rad ?? 0.03, hx * 0.6, hz * 0.6, vis * 0.6);
  const nu = clamp(Math.round((2 * hx) / cell), 3, 70),
    nv = clamp(Math.round((2 * hz) / cell), 3, 70),
    nw = clamp(Math.round(vis / cell), 3, 40) + (top - bot > vis + 0.01 ? 1 : 0);
  const skirt = top - bot > vis + 0.01;
  const G = boxGrid(nu, nw, nv),
    n = G.P.length / 3,
    rnd = rng(),
    sd = rng.range(0, 60);
  const H = vis / 2,
    rough = o.rough ?? 1,
    minH = Math.min(hx, hz, H);
  const cuts = [];
  const ncut = o.cuts ?? 5;
  for (let k = 0; k < ncut; k++) {
    const sx = rng() < 0.5 ? -1 : 1,
      sz = rng() < 0.5 ? -1 : 1,
      cx = rng() < 0.75 ? sx : 0,
      cz = cx && rng() < 0.35 ? 0 : sz,
      cy = rng() < 0.85 ? 1 : 0.5;
    let nx = cx * rng.range(0.5, 1.2) + rng.range(-0.3, 0.3),
      ny = cy * rng.range(0.5, 1.2),
      nz = cz * rng.range(0.5, 1.2) + rng.range(-0.3, 0.3);
    const l = Math.hypot(nx, ny, nz);
    nx /= l;
    ny /= l;
    nz /= l;
    const ext = Math.abs(nx) * hx + Math.abs(ny) * H + Math.abs(nz) * hz;
    cuts.push([nx, ny, nz, ext - (o.cutDepth ?? 0.5) * minH * rng.range(0.35, 1)]);
  }
  const beds = [];
  for (let k = 0; k < (o.beds ?? 0); k++)
    beds.push({
      h: rng.range(-0.6, 0.5) * H,
      tilt: rng.range(-0.08, 0.08),
      amp: (o.bedAmp ?? 0.008) * rng.range(0.6, 1.3),
      step: rng.range(-0.5, 1),
    });
  const tx = o.tiltX ?? rng.range(-1, 1) * (o.tilt ?? 0.05),
    tz = o.tiltZ ?? rng.range(-1, 1) * (o.tilt ?? 0.05),
    bow = (o.bow ?? 0.08) * minH,
    pitF = o.pitF ?? 14,
    pitA = o.pitA ?? 0.008;
  const P = new Float32Array(n * 3),
    S = new Float32Array(n * 4);
  const exf = Math.min(0.5, (rad * 1.3) / hx),
    ezf = Math.min(0.5, (rad * 1.3) / hz),
    eyf = Math.min(0.5, (rad * 1.3) / vis);
  const smoothCut = o.soft ?? 0.012;
  for (let i = 0; i < n; i++) {
    const gu = G.P[i * 3],
      gw = G.P[i * 3 + 1],
      gv = G.P[i * 3 + 2];
    const low = skirt && gw === 0;
    let w = skirt ? Math.max(0, (gw * nw - 1) / (nw - 1)) : gw;
    w = w > 0.72 ? mix(1 - eyf, 1, (w - 0.72) / 0.28) : (w / 0.72) * (1 - eyf);
    let x = ease(gu, exf) * hx,
      y = (w * 2 - 1) * H,
      z = ease(gv, ezf) * hz;
    const ix = clamp(x, -hx + rad, hx - rad),
      iy = Math.min(y, H - rad),
      iz = clamp(z, -hz + rad, hz - rad);
    let dx = x - ix,
      dy = y - iy,
      dz = z - iz,
      l = Math.hypot(dx, dy, dz) || 1;
    dx /= l;
    dy /= l;
    dz /= l;
    const maxd = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz));
    x = ix + dx * rad;
    y = iy + dy * rad;
    z = iz + dz * rad;
    if (o.round) {
      const ux = x / hx,
        uy = y / H,
        uz = z / hz,
        ul = Math.hypot(ux, Math.max(uy, 0), uz) || 1,
        k = o.round * ss(-1, -0.2, uy),
        sc = 1.06 / Math.max(1, ul);
      x = mix(x, x * sc, k);
      z = mix(z, z * sc, k);
      if (uy > 0) y = mix(y, y * sc, k);
    }
    let cav = 0,
      chip = 0,
      pit = 0,
      edge = ss(0.97, 0.75, maxd);
    const fx = x * 2.2 + sd,
      fz = z * 2.2;
    let d = bow * sf3(fx, y * 2.5, fz, 2) + 0.012 * rough * sf3(x * 7, y * 8 + sd, z * 7, 2) * Math.min(1, minH / 0.12);
    const sideK = 1 - Math.abs(dy);
    for (const b of beds) {
      const hb = y - b.h - b.tilt * x - 0.02 * sf3(x * 4 + sd, 2.2, z * 4, 1),
        gate = ss(0.3, 0.6, n3(x * 3 + sd + b.h * 20, 5.1, z * 3)),
        g = (1 - ss(0, 0.018, Math.abs(hb))) * gate * sideK;
      d -= g * b.amp + (hb > 0 ? b.step * b.amp * gate * sideK : 0);
      cav = Math.max(cav, g * 0.8);
    }
    if (pitA > 0) {
      const gate = ss(0.35, 0.65, n3(x * 3.5 - sd, y * 3.5, z * 3.5));
      if (gate > 0) {
        pit = pits(x * pitF + sd, y * pitF, z * pitF, 0.55) * gate;
        d -= pit * pitA;
        cav = Math.max(cav, pit * 0.9);
      }
    }
    if (o.disp) d += o.disp(x, y, z, dx, dy, dz);
    x += dx * d;
    y += dy * d;
    z += dz * d;
    for (const c of cuts) {
      const e = c[0] * x + c[1] * y + c[2] * z - c[3] + 0.008 * (n3(x * 15 + sd, y * 15, z * 15) - 0.5);
      const h = smoothCut;
      let p = 0;
      if (e > -h) p = e > h ? e : ((e + h) * (e + h)) / (4 * h);
      if (p > 0) {
        const cy0 = -H * 0.6,
          rx_ = x,
          ry_ = y - cy0,
          rz_ = z,
          dn = c[0] * rx_ + c[1] * ry_ + c[2] * rz_,
          f = dn > p ? Math.min(0.6, p / dn) : 0;
        x -= rx_ * f;
        y -= ry_ * f;
        z -= rz_ * f;
        chip = Math.max(chip, ss(0, 0.012, p));
        edge = Math.max(edge, 1 - ss(0, h * 1.5, Math.abs(e)));
      }
    }
    y += (tx * x + tz * z) * ss(-1, 1, y / H);
    if (low) {
      y -= top - bot - vis;
      if (o.flare) {
        x *= o.flare;
        z *= o.flare;
      }
    }
    const a = (x / hx) * 0.5 + 0.5,
      b = (z / hz) * 0.5 + 0.5;
    if (o.map) {
      const w2 = o.map(a, b);
      P[i * 3] = w2[0];
      P[i * 3 + 2] = w2[1];
    } else {
      P[i * 3] = mix(mix(q[0][0], q[1][0], a), mix(q[3][0], q[2][0], a), b);
      P[i * 3 + 2] = mix(mix(q[0][1], q[1][1], a), mix(q[3][1], q[2][1], a), b);
    }
    P[i * 3 + 1] = y + top - H;
    cav = Math.max(cav, clamp(-d * 40, 0, 0.4));
    S[i * 4] = cav;
    S[i * 4 + 1] = edge;
    S[i * 4 + 2] = chip;
    S[i * 4 + 3] = pit;
  }
  const N = new Float32Array(n * 3),
    T = G.T;
  if (cr < 0 && o.map)
    for (let t = 0; t < T.length; t += 3) {
      const s = T[t];
      T[t] = T[t + 1];
      T[t + 1] = s;
    }
  for (let t = 0; t < T.length; t += 3) {
    const A = T[t] * 3,
      B = T[t + 1] * 3,
      C = T[t + 2] * 3,
      ux = P[B] - P[A],
      uy = P[B + 1] - P[A + 1],
      uz = P[B + 2] - P[A + 2],
      vx = P[C] - P[A],
      vy = P[C + 1] - P[A + 1],
      vz = P[C + 2] - P[A + 2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    N[A] += nx;
    N[A + 1] += ny;
    N[A + 2] += nz;
    N[B] += nx;
    N[B + 1] += ny;
    N[B + 2] += nz;
    N[C] += nx;
    N[C + 1] += ny;
    N[C + 2] += nz;
  }
  const I = new Int32Array(n).fill(-1),
    s = { cav: 0, edge: 0, chip: 0, pit: 0, rnd };
  const i0 = m.ni;
  for (let t = 0; t < T.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const i = T[t + e];
      if (I[i] >= 0) continue;
      const k = i * 3,
        l = Math.hypot(N[k], N[k + 1], N[k + 2]) || 1;
      s.cav = S[i * 4];
      s.edge = S[i * 4 + 1];
      s.chip = S[i * 4 + 2];
      s.pit = S[i * 4 + 3];
      o.paint(P[k], P[k + 1], P[k + 2], N[k] / l, N[k + 1] / l, N[k + 2] / l, s);
      I[i] = m.v(
        P[k],
        P[k + 1],
        P[k + 2],
        N[k] / l,
        N[k + 1] / l,
        N[k + 2] / l,
        P[k] + P[k + 1] * 0.5,
        P[k + 2] - P[k + 1] * 0.5,
      );
    }
    m.tri(I[T[t]], I[T[t + 1]], I[T[t + 2]]);
  }
  return [i0, m.ni];
}
export function rect(cx, cz, w, d, a = 0, skew = 0) {
  const c = Math.cos(a),
    s = Math.sin(a);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([u, v]) => {
    const x = ((u * w) / 2) * (1 + skew * v),
      z = (v * d) / 2;
    return [cx + x * c - z * s, cz + x * s + z * c];
  });
}
