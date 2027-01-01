export const XW = 6;
const G = 12,
  GY = 24,
  NC = G * G * GY;
const DIRS = [];
for (let i = 0; i < 14; i++) {
  const y = 1 - (2 * (i + 0.5)) / 14,
    r = Math.sqrt(1 - y * y),
    a = i * 2.39996;
  DIRS.push([Math.cos(a) * r, y, Math.sin(a) * r]);
}
export function bakeCrown(el, larch, sunEl = 0.244, seed = 1) {
  const out = new Uint32Array(el.length * XW);
  const F = [];
  for (let i = 0; i < el.length; i++) if (!el[i].kind) F.push(i);
  if (F.length < 50) return out;
  let ext = 0.05,
    y0 = 1e9,
    y1 = -1e9,
    A = 0;
  for (const i of F) {
    const e = el[i];
    ext = Math.max(ext, Math.abs(e.x), Math.abs(e.z));
    y0 = Math.min(y0, e.y);
    y1 = Math.max(y1, e.y);
    A += e.area || 1e-3;
  }
  ext *= 1.02;
  const cs = (2 * ext) / G,
    cy = (Math.max(y1 - y0, 0.1) * 1.02) / GY;
  const cellOf = (x, y, z) => {
    const i = Math.floor((x + ext) / cs),
      j = Math.floor((y - y0) / cy),
      k = Math.floor((z + ext) / cs);
    return i < 0 || j < 0 || k < 0 || i >= G || j >= GY || k >= G ? -1 : (j * G + k) * G + i;
  };
  const D = new Float32Array(NC),
    vol = cs * cs * cy;
  for (const i of F) {
    const e = el[i],
      c = cellOf(e.x, e.y, e.z);
    if (c >= 0) D[c] += ((e.area || 1e-3) * 0.5) / vol;
  }
  let s = (Math.imul(seed, 2654435761) + 977) >>> 0;
  const R = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const NM = 16,
    M = [];
  for (let m = 0; m < NM; m++) {
    const e = el[F[Math.floor(R() * F.length)]];
    M.push({ x: e.x, y: e.y, z: e.z, sx: 0, sy: 0, sz: 0, n: 0, r: 0 });
  }
  const own = new Int32Array(F.length);
  for (let it = 0; it < 3; it++) {
    for (const m of M) m.sx = m.sy = m.sz = m.n = 0;
    F.forEach((i, q) => {
      const e = el[i];
      let b = 1e9,
        bi = 0;
      for (let m = 0; m < NM; m++) {
        const c = M[m],
          dx = e.x - c.x,
          dy = (e.y - c.y) * 1.6,
          dz = e.z - c.z,
          d = dx * dx + dy * dy + dz * dz;
        if (d < b) {
          b = d;
          bi = m;
        }
      }
      own[q] = bi;
      const c = M[bi];
      c.sx += e.x;
      c.sy += e.y;
      c.sz += e.z;
      c.n++;
    });
    for (const m of M)
      if (m.n) {
        m.x = m.sx / m.n;
        m.y = m.sy / m.n;
        m.z = m.sz / m.n;
      }
  }
  F.forEach((i, q) => {
    const e = el[i],
      c = M[own[q]];
    c.r += Math.hypot(e.x - c.x, (e.y - c.y) * 1.6, e.z - c.z) / c.n;
  });
  const occ = [];
  for (let c = 0; c < NC; c++) if (D[c] > 0) occ.push(c);
  const pos = (c) => [
    ((c % G) + 0.5) * cs - ext,
    (Math.floor(c / (G * G)) + 0.5) * cy + y0,
    ((Math.floor(c / G) % G) + 0.5) * cs - ext,
  ];
  const P = new Float32Array(NC * 3);
  for (let c = 0; c < NC; c++) P.set(pos(c), c * 3);
  for (const c of occ) {
    let b = 1e9,
      bm = M[0];
    for (const m of M) {
      if (!m.n) continue;
      const d = Math.hypot(P[c * 3] - m.x, (P[c * 3 + 1] - m.y) * 1.6, P[c * 3 + 2] - m.z);
      if (d < b) {
        b = d;
        bm = m;
      }
    }
    const r = b / Math.max(bm.r * 1.5, 0.02);
    D[c] *= Math.max(0.35, 1.5 - 0.8 * r);
  }
  const step = Math.max(cs, cy) * 0.9;
  const trace = (c, dx, dy, dz) => {
    let x = P[c * 3],
      y = P[c * 3 + 1],
      z = P[c * 3 + 2],
      t = D[c] * 0.4;
    for (let k = 0; k < 30; k++) {
      x += dx * step;
      y += dy * step;
      z += dz * step;
      const n = cellOf(x, y, z);
      if (n < 0) break;
      t += D[n];
    }
    return t * step;
  };
  const ce = Math.cos(sunEl),
    se = Math.sin(sunEl);
  const tau = new Float32Array(NC * 8),
    smp = [];
  for (const c of occ)
    for (let q = 0; q < 8; q++) {
      const a = (q * Math.PI) / 4;
      tau[c * 8 + q] = trace(c, Math.cos(a) * ce, se, Math.sin(a) * ce);
    }
  for (let i = 0; i < occ.length; i += 3) smp.push(tau[occ[i] * 8 + (i & 7)]);
  smp.sort((a, b) => a - b);
  const kt = (larch ? 1.5 : 2.2) / Math.max(1e-3, smp[smp.length >> 1]);
  for (let c = 0; c < NC; c++) D[c] *= kt;
  const K = 5,
    gi = new Int32Array(occ.length * DIRS.length * K).fill(-1),
    gw = new Float32Array(gi.length),
    sky = new Float32Array(NC);
  occ.forEach((c, o) => {
    let sv = 0,
      sw = 0;
    DIRS.forEach((d, di) => {
      let x = P[c * 3],
        y = P[c * 3 + 1],
        z = P[c * 3 + 2],
        T = 1,
        n = 0,
        acc = 0,
        at = -1;
      const base = (o * DIRS.length + di) * K;
      for (let k = 1; k <= 10 && T > 0.05; k++) {
        x += d[0] * step;
        y += d[1] * step;
        z += d[2] * step;
        const m = cellOf(x, y, z);
        if (m < 0) break;
        if (D[m] <= 0) continue;
        const a = 1 - Math.exp(-D[m] * step);
        if (at < 0) at = m;
        acc += T * a;
        T *= 1 - a;
        if (k % 2 === 0 && n < K) {
          gi[base + n] = at;
          gw[base + n] = acc;
          n++;
          acc = 0;
          at = -1;
        }
      }
      if (at >= 0 && n < K) {
        gi[base + n] = at;
        gw[base + n] = acc;
      }
      const w = Math.max(d[1] + 0.3, 0);
      sv += T * w;
      sw += w;
    });
    sky[c] = sv / sw;
  });
  const alb = larch ? 0.55 : 0.3,
    J = new Float32Array(NC * 8);
  let src = new Float32Array(NC),
    nxt = new Float32Array(NC);
  const gather = (o) => {
    let v = 0;
    const b0 = o * DIRS.length * K;
    for (let k = b0; k < b0 + DIRS.length * K; k++) {
      const m = gi[k];
      if (m >= 0) v += src[m] * gw[k];
    }
    return v / DIRS.length;
  };
  const V = new Float32Array(NC * 8);
  for (let q = 0; q < 8; q++) {
    src.fill(0);
    for (const c of occ) {
      const v = Math.exp(-tau[c * 8 + q] * kt);
      V[c * 8 + q] = v;
      src[c] = v * alb;
    }
    for (let b = 0; b < 3; b++) {
      occ.forEach((c, o) => {
        const g = gather(o);
        J[c * 8 + q] += g;
        nxt[c] = g * alb * 1.6;
      });
      [src, nxt] = [nxt, src];
    }
  }
  let jm = 0;
  for (const c of occ) for (let q = 0; q < 8; q++) jm = Math.max(jm, J[c * 8 + q]);
  const js = [];
  for (let i = 0; i < occ.length; i++) js.push(J[occ[i] * 8 + (i & 7)]);
  js.sort((a, b) => a - b);
  jm = Math.max(1e-4, js[Math.floor(js.length * 0.97)]);
  const ss = occ.map((c) => sky[c]).sort((a, b) => a - b),
    s0 = ss[Math.floor(ss.length * 0.03)],
    s1 = Math.max(s0 + 0.05, ss[Math.floor(ss.length * 0.97)]);
  const mv = new Float32Array(NM * 17);
  const cells = F.map((i) => {
    const e = el[i];
    return cellOf(e.x, e.y, e.z);
  });
  cells.forEach((c, q) => {
    const m = own[q] * 17;
    for (let k = 0; k < 8; k++) {
      mv[m + k] += V[c * 8 + k];
      mv[m + 8 + k] += J[c * 8 + k];
    }
    mv[m + 16] += sky[c];
  });
  for (let m = 0; m < NM; m++) if (M[m].n) for (let k = 0; k < 17; k++) mv[m * 17 + k] /= M[m].n;
  const b8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  F.forEach((i, q) => {
    const e = el[i],
      c = cells[q],
      m = M[own[q]],
      o = own[q] * 17,
      w = i * XW;
    let dx = (e.x - m.x) / Math.max(m.r, 0.01),
      dy = ((e.y - m.y) * 1.6) / Math.max(m.r, 0.01),
      dz = (e.z - m.z) / Math.max(m.r, 0.01);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4,
        loc = (dx * Math.cos(a) + dz * Math.sin(a)) * 0.8 + dy * 0.5;
      const v = Math.max(0, Math.min(1, (0.55 * V[c * 8 + k] + 0.45 * mv[o + k]) * (1 + 0.45 * loc)));
      const j = (0.3 * J[c * 8 + k] + 0.7 * mv[o + 8 + k]) / jm;
      out[w + (k >> 2)] |= b8(v) << ((k & 3) * 8);
      out[w + 2 + (k >> 2)] |= b8(j) << ((k & 3) * 8);
    }
    const sk = Math.max(0, Math.min(1, (0.5 * sky[c] + 0.5 * mv[o + 16] - s0) / (s1 - s0)));
    const rl = Math.hypot(e.x, e.z) || 1;
    let nx = dx * 0.7 + (e.x / rl) * 0.8,
      ny = dy * 0.7 + 0.45,
      nz = dz * 0.7 + (e.z / rl) * 0.8;
    const l = Math.hypot(nx, ny, nz) || 1;
    out[w + 4] =
      (b8((nx / l) * 0.5 + 0.5) |
        (b8((ny / l) * 0.5 + 0.5) << 8) |
        (b8((nz / l) * 0.5 + 0.5) << 16) |
        (b8(sk) << 24)) >>>
      0;
    const loc = Math.max(0, Math.min(1, 0.5 + (0.3 * (dx * e.x + dz * e.z)) / rl + 0.3 * dy));
    out[w + 5] = (b8(loc) | (own[q] << 8) | (1 << 16)) >>> 0;
  });
  return out;
}
export function packCrown(el, larch, sunEl, seed) {
  if (!larch) return;
  const X = bakeCrown(el, larch, sunEl, seed);
  for (let i = 0; i < el.length; i++) {
    const w = i * XW;
    if (!X[w + 5]) continue;
    const v = (k) => ((X[w + (k >> 2)] >>> ((k & 3) * 8)) & 255) / 255;
    let o = 0;
    for (let k = 0; k < 4; k++)
      o |=
        Math.round(Math.min(1, (v(2 * k) * 0.5 + 0.25 * (v((2 * k + 1) & 7) + v((2 * k + 7) & 7))) * 1.3) * 15) <<
        (k * 4);
    el[i].xl = (o | ((X[w + 5] & 255) << 16) | (Math.max(1, X[w + 4] >>> 24) << 24)) >>> 0;
  }
}
