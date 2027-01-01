import * as W from '../../../world/layout.js';

export const habitatOn = (() => {
  try {
    const v = new URLSearchParams(globalThis.location?.search || '').get('t.spd_habitat');
    return v == null || +v !== 0;
  } catch {
    return true;
  }
})();

const C = 0.15,
  fr = Math.fround;

function splat(S, p, pi) {
  const { occ, nx, ny, nz, x0, y0, z0, sy, sz } = S;
  const g = p.geometry,
    P = g.position,
    I = g.index,
    E = g.extra,
    A = p.instances || S.ID,
    ni = A.length / 16,
    isLeaf = p.mat === 'leaf',
    isBlade = p.mat === 'blade',
    leaf = isLeaf || isBlade;
  const big = ni > 40,
    stride = big ? 9 : 6,
    gain = ((leaf ? 1.1 : 4) * stride) / 3 / (C * C);
  const wants = leaf && !big && !p.rig,
    len = I.length,
    es = g.extraStep || 4;
  for (let n = 0; n < ni; n++) {
    const q = n * 16,
      m0 = A[q],
      m1 = A[q + 1],
      m2 = A[q + 2],
      m3 = A[q + 3],
      m4 = A[q + 4],
      m5 = A[q + 5],
      m6 = A[q + 6],
      m7 = A[q + 7],
      m8 = A[q + 8],
      m9 = A[q + 9],
      m10 = A[q + 10],
      m11 = A[q + 11];
    for (let t = 0; t < len; t += stride) {
      let v = I[t] * 3,
        x = P[v],
        y = P[v + 1],
        z = P[v + 2];
      const ax = fr(m0 * x + m1 * y + m2 * z + m3),
        ay = fr(m4 * x + m5 * y + m6 * z + m7),
        az = fr(m8 * x + m9 * y + m10 * z + m11);
      v = I[t + 1] * 3;
      x = P[v];
      y = P[v + 1];
      z = P[v + 2];
      const ux = fr(m0 * x + m1 * y + m2 * z + m3) - ax,
        uy = fr(m4 * x + m5 * y + m6 * z + m7) - ay,
        uz = fr(m8 * x + m9 * y + m10 * z + m11) - az;
      v = I[t + 2] * 3;
      x = P[v];
      y = P[v + 1];
      z = P[v + 2];
      const vx = fr(m0 * x + m1 * y + m2 * z + m3) - ax,
        vy = fr(m4 * x + m5 * y + m6 * z + m7) - ay,
        vz = fr(m8 * x + m9 * y + m10 * z + m11) - az;
      const gx = ax + (ux + vx) / 3,
        gy = ay + (uy + vy) / 3,
        gz = az + (uz + vz) / 3;
      const i = Math.floor((gx - x0) / C),
        j = Math.floor((gy - y0) / C),
        k = Math.floor((gz - z0) / C);
      if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) continue;
      const c = i + j * sy + k * sz;
      const cx = uy * vz - uz * vy,
        cy = uz * vx - ux * vz,
        cz = ux * vy - uy * vx,
        ar = Math.sqrt(cx * cx + cy * cy + cz * cz) * 0.5;
      const e = big
        ? 0
        : Math.max(Math.abs(ux) + Math.abs(uy) + Math.abs(uz), Math.abs(vx) + Math.abs(vy) + Math.abs(vz));
      if (e < C * 1.5 || big) {
        occ[c] += ar * gain;
      } else {
        const s = Math.min(60, Math.ceil(e / C)),
          w = (ar * gain * 2) / ((s + 1) * (s + 2));
        for (let a = 0; a <= s; a++)
          for (let b = 0; b <= s - a; b++) {
            const ii = Math.floor((ax + (ux * a + vx * b) / s - x0) / C),
              jj = Math.floor((ay + (uy * a + vy * b) / s - y0) / C),
              kk = Math.floor((az + (uz * a + vz * b) / s - z0) / C);
            if (!(ii < 0 || jj < 0 || kk < 0 || ii >= nx || jj >= ny || kk >= nz)) occ[ii + jj * sy + kk * sz] += w;
          }
      }
      if (wants && ar > 1e-6 && ay > -0.3 && ay < 3) {
        const vi = I[t],
          mode = E ? E[vi * es] : 0,
          petal = mode >= 4 && mode < 5;
        if (!(t % 18 === 0 || (E && petal))) continue;
        const bloom = isLeaf && petal,
          up = Math.abs(cy) / (ar * 2);
        if (!(up > (bloom ? 0.3 : 0.8))) continue;
        if (!bloom) {
          const md = Math.floor(mode),
            broad = isBlade || (md === 1 && mode - md < 0.5) || md === 7 || ay < -0.1;
          if (!(broad && (ar > 0.00015 || ay < -0.1) && ((ay < -0.1 && t % 90 === 0) || t % 36 === 0))) continue;
        }
        let m = S.nc;
        if (m === S.cap) grow(S);
        const sg = cy < 0 ? -1 : 1,
          kk = (0.5 / ar) * sg,
          F = S.F,
          o = m * 6;
        F[o] = gx;
        F[o + 1] = gy;
        F[o + 2] = gz;
        F[o + 3] = cx * kk;
        F[o + 4] = cy * kk;
        F[o + 5] = cz * kk;
        S.R[m * 3] = pi;
        S.R[m * 3 + 1] = vi;
        S.R[m * 3 + 2] = q;
        S.K[m] = bloom ? 0 : ay < S.water + 0.12 && W.poolSD(ax, az) < 0 ? 2 : 1;
        S.nc = m + 1;
      }
    }
  }
}
function grow(S) {
  const cap = S.cap * 2,
    F = new Float64Array(cap * 6),
    R = new Int32Array(cap * 3),
    K = new Uint8Array(cap);
  F.set(S.F);
  R.set(S.R);
  K.set(S.K);
  S.F = F;
  S.R = R;
  S.K = K;
  S.cap = cap;
}

function chamfer(D, nx, ny, nz) {
  const sy = nx,
    sz = nx * ny,
    w1 = Math.hypot(1, 0, 0),
    w2 = Math.hypot(1, 1, 0);
  const o0 = -1,
    o1 = -sy,
    o2 = -sz,
    o3 = -1 - sy,
    o4 = 1 - sy,
    o5 = -1 - sz,
    o6 = 1 - sz,
    o7 = -sy - sz,
    o8 = sy - sz;
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1, c = 1 + j * sy + k * sz; i < nx - 1; i++, c++) {
        let d = D[c];
        if (d === 0) continue;
        let e;
        e = D[c + o0] + w1;
        if (e < d) d = e;
        e = D[c + o1] + w1;
        if (e < d) d = e;
        e = D[c + o2] + w1;
        if (e < d) d = e;
        e = D[c + o3] + w2;
        if (e < d) d = e;
        e = D[c + o4] + w2;
        if (e < d) d = e;
        e = D[c + o5] + w2;
        if (e < d) d = e;
        e = D[c + o6] + w2;
        if (e < d) d = e;
        e = D[c + o7] + w2;
        if (e < d) d = e;
        e = D[c + o8] + w2;
        if (e < d) d = e;
        D[c] = d;
      }
  for (let k = nz - 2; k > 0; k--)
    for (let j = ny - 2; j > 0; j--)
      for (let i = nx - 2, c = i + j * sy + k * sz; i > 0; i--, c--) {
        let d = D[c];
        if (d === 0) continue;
        let e;
        e = D[c - o0] + w1;
        if (e < d) d = e;
        e = D[c - o1] + w1;
        if (e < d) d = e;
        e = D[c - o2] + w1;
        if (e < d) d = e;
        e = D[c - o3] + w2;
        if (e < d) d = e;
        e = D[c - o4] + w2;
        if (e < d) d = e;
        e = D[c - o5] + w2;
        if (e < d) d = e;
        e = D[c - o6] + w2;
        if (e < d) d = e;
        e = D[c - o7] + w2;
        if (e < d) d = e;
        e = D[c - o8] + w2;
        if (e < d) d = e;
        D[c] = d;
      }
}

export const splats = (p) =>
  !p.far &&
  !!p.geometry?.position &&
  !!p.geometry.index &&
  !(p.mat === 'glass' || p.mat === 'water' || /^blinds/.test(p.name || ''));

export function habitatGrid(parts) {
  const L = W.L,
    x0 = Math.min(L.x0, L.wx0 ?? L.x0) - 0.3,
    x1 = Math.max(L.x1, L.wx1 ?? L.x1) + 0.3,
    z0 = Math.min(L.z0, L.wz0 ?? L.z0) - 0.3,
    z1 = L.z1 + 0.3,
    y0 = -0.6,
    y1 = L.crown + 0.4;
  const nx = Math.ceil((x1 - x0) / C),
    ny = Math.ceil((y1 - y0) / C),
    nz = Math.ceil((z1 - z0) / C),
    N = nx * ny * nz,
    sy = nx,
    sz = nx * ny;
  const occ = new Float32Array(N),
    ID = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0]);
  const G0 = {
    occ,
    nx,
    ny,
    nz,
    x0,
    y0,
    z0,
    sy,
    sz,
    ID,
    water: L.water ?? -0.2,
    cap: 16384,
    nc: 0,
    F: new Float64Array(16384 * 6),
    R: new Int32Array(16384 * 3),
    K: new Uint8Array(16384),
  };
  for (let pi = 0; pi < parts.length; pi++) if (splats(parts[pi])) splat(G0, parts[pi], pi);
  const groundFloor = (x, z) => (W.poolSD(x, z) < 0 ? L.water : W.groundH(x, z));
  const solid = new Uint8Array(N),
    roof = new Float32Array(nx * nz);
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + (i + 0.5) * C,
        z = z0 + (k + 0.5) * C;
      const fl = i & 1 && i > 0 ? roof[i - 1 + k * nx] : k & 1 ? roof[i + (k - 1) * nx] : groundFloor(x, z);
      const col = W.inside(x, 1.5, z, 0.1),
        lim = col ? W.roofAt(x, z) - 0.1 : -9,
        mid = z > L.z0 + 0.1 || (L.wz0 != null && z < (L.wz1 ?? L.z0) - 0.1);
      for (let j = 0; j < ny; j++) {
        const y = y0 + (j + 0.5) * C,
          c = i + j * sy + k * sz;
        if (y < fl || occ[c] > 0.35 || (mid ? y > lim : !W.inside(x, y, L.wz1 != null ? (L.z0 + L.wz1) / 2 : z, 0.1)))
          solid[c] = 1;
      }
      roof[i + k * nx] = fl;
    }
  return {
    occ,
    solid,
    roof,
    nc: G0.nc,
    F: G0.F.slice(0, G0.nc * 6),
    R: G0.R.slice(0, G0.nc * 3),
    K: G0.K.slice(0, G0.nc),
  };
}

export function fastHabitat(
  parts,
  { sunDir = W.SUN_DIR, avoid = [], rng, maxAnchors = 90, yMax = 4.5, lim = 0.6, wing = false } = {},
  grid = null,
) {
  const L = W.L,
    x0 = Math.min(L.x0, L.wx0 ?? L.x0) - 0.3,
    x1 = Math.max(L.x1, L.wx1 ?? L.x1) + 0.3,
    z0 = Math.min(L.z0, L.wz0 ?? L.z0) - 0.3,
    z1 = L.z1 + 0.3,
    y0 = -0.6,
    y1 = L.crown + 0.4;
  const nx = Math.ceil((x1 - x0) / C),
    ny = Math.ceil((y1 - y0) / C),
    nz = Math.ceil((z1 - z0) / C),
    N = nx * ny * nz,
    sy = nx,
    sz = nx * ny;
  const cell = (x, y, z) => {
    const i = Math.floor((x - x0) / C),
      j = Math.floor((y - y0) / C),
      k = Math.floor((z - z0) / C);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : i + j * sy + k * sz;
  };
  const solids = [],
    given = [];
  for (let pi = 0; pi < parts.length; pi++) {
    const p = parts[pi];
    if (p.far || !p.geometry?.position || !p.geometry.index) continue;
    if (p.mat !== 'water' && p.anchors)
      for (const a of p.anchors)
        if (a.pos && a.up && !a.rig) given.push({ ...a, up: a.up[1] < 0 ? a.up.map((v) => -v) : a.up });
    if (!p.instances && (p.mat === 'leaf' || p.mat === 'blade')) solids.push(p.geometry.position);
  }
  const G0 = grid || habitatGrid(parts),
    { occ, solid, roof } = G0;
  for (const a of avoid) {
    const R = Math.ceil(a.radius / C),
      c0 = [a.center[0] - x0, a.center[1] - y0, a.center[2] - z0].map((v) => Math.floor(v / C));
    for (let k = -R; k <= R; k++)
      for (let j = -R; j <= R; j++)
        for (let i = -R; i <= R; i++) {
          if ((i * i + j * j + k * k) * C * C > a.radius * a.radius) continue;
          const X = c0[0] + i,
            Y = c0[1] + j,
            Z = c0[2] + k;
          if (X >= 0 && Y >= 0 && Z >= 0 && X < nx && Y < ny && Z < nz) solid[X + Y * sy + Z * sz] = 1;
        }
  }
  const D = new Float32Array(N);
  for (let c = 0; c < N; c++) D[c] = solid[c] ? 0 : 20;
  chamfer(D, nx, ny, nz);
  for (let c = 0; c < N; c++) D[c] = D[c] > 0 ? Math.min(2, (D[c] - 0.5) * C) : 0;
  const comp = new Int32Array(N),
    Q = new Int32Array(N),
    nb6 = [-1, 1, -sy, sy, -sz, sz],
    jTop = Math.min(ny - 1, Math.ceil((yMax + 0.3 - y0) / C)),
    sizes = [0];
  let top = 0;
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < jTop; j++)
      for (let i = 1, c = 1 + j * sy + k * sz; i < nx - 1; i++, c++) {
        if (D[c] < 0.3 || comp[c]) continue;
        const id = sizes.length;
        let n = 1,
          h = 0;
        Q[0] = c;
        comp[c] = id;
        while (h < n) {
          const e = Q[h++];
          for (let m = 0; m < 6; m++) {
            const g = e + nb6[m];
            if (!comp[g] && D[g] >= 0.3 && ((g / sy) | 0) % ny < jTop) {
              comp[g] = id;
              Q[n++] = g;
            }
          }
        }
        sizes.push(n);
        if (n > sizes[top]) top = id;
      }
  if (sizes.length > 2)
    for (let c = 0; c < N; c++) if (comp[c] && comp[c] !== top && !(wing && sizes[comp[c]] > 3000)) D[c] = 0.2;
  const clear = (x, y, z) => {
    const fx = (x - x0) / C - 0.5,
      fy = (y - y0) / C - 0.5,
      fz = (z - z0) / C - 0.5,
      i = Math.floor(fx),
      j = Math.floor(fy),
      k = Math.floor(fz);
    if (i < 0 || j < 0 || k < 0 || i >= nx - 1 || j >= ny - 1 || k >= nz - 1) return 0;
    const u = fx - i,
      v = fy - j,
      w = fz - k,
      c = i + j * sy + k * sz;
    const a = (D[c] * (1 - u) + D[c + 1] * u) * (1 - v) + (D[c + sy] * (1 - u) + D[c + sy + 1] * u) * v,
      o = c + sz;
    return (
      a * (1 - w) + ((D[o] * (1 - u) + D[o + 1] * u) * (1 - v) + (D[o + sy] * (1 - u) + D[o + sy + 1] * u) * v) * w
    );
  };
  const S = new Float32Array(N).fill(-1),
    sdx = sunDir[0],
    sdy = sunDir[1],
    sdz = sunDir[2];
  const sunRaw = (x, y, z, skip = 0.2) => {
    let a = 0,
      last = -1;
    for (let d = skip; d < 16; d += C * 0.8) {
      const c = cell(x + sdx * d, y + sdy * d, z + sdz * d);
      if (c < 0) break;
      if (c === last) continue;
      last = c;
      a += occ[c];
      if (a > 12) return 0;
    }
    return Math.exp(-a * 0.3);
  };
  const sun = (x, y, z) => {
    const i = Math.floor((x - x0) / C) & ~1,
      j = Math.floor((y - y0) / C) & ~1,
      k = Math.floor((z - z0) / C) & ~1;
    if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return 0;
    const c = i + j * sy + k * sz;
    if (S[c] < 0) S[c] = sunRaw(x0 + (i + 1) * C, y0 + (j + 1) * C, z0 + (k + 1) * C, 0.1);
    return S[c];
  };
  const AC = new Float64Array(13),
    AS = new Float64Array(13),
    AE = new Float64Array(13);
  for (let m = 0; m < 13; m++) {
    const a = m * 2.4,
      el = m === 0 ? 1 : m < 9 ? 0.6 : 0.8,
      h = Math.sqrt(1 - el * el);
    AC[m] = Math.cos(a) * h;
    AS[m] = Math.sin(a) * h;
    AE[m] = el;
  }
  const approach = (pos, up) => {
    let best = null,
      bs = 0;
    const px = pos[0],
      py = pos[1],
      pz = pos[2],
      u0 = up[0],
      u1 = up[1],
      u2 = up[2];
    for (let m = 0; m < 13; m++) {
      const d0 = AC[m] + u0 * 0.3,
        d1 = AE[m] + (u1 - 1) * 0.5,
        d2 = AS[m] + u2 * 0.3,
        l = Math.hypot(d0, d1, d2);
      if ((d0 * u0 + d1 * u1 + d2 * u2) / l < 0.4) continue;
      const e0 = d0 / l,
        e1 = d1 / l,
        e2 = d2 / l;
      let c = cell(px + e0 * 0.28, py + e1 * 0.28, pz + e2 * 0.28);
      if (c < 0 || solid[c]) continue;
      c = cell(px + e0 * 0.36, py + e1 * 0.36, pz + e2 * 0.36);
      if (c < 0 || solid[c]) continue;
      const r = m ? 0.6 : 0.5,
        qx = px + e0 * r,
        qy = py + e1 * r,
        qz = pz + e2 * r,
        cl = clear(qx, qy, qz),
        s = Math.min(cl, 0.6) + (m ? 0.25 : 0);
      if (s > bs && cl > 0.22) {
        bs = s;
        best = [qx, qy, qz];
      }
    }
    return best;
  };
  const AV = new Float64Array(avoid.length * 4);
  avoid.forEach((a, i) => AV.set([a.center[0], a.center[1], a.center[2], a.radius + 0.3], i * 4));
  const near = (p) => {
    const x = p[0],
      y = p[1],
      z = p[2];
    for (let i = 0; i < AV.length; i += 4) {
      const dx = x - AV[i],
        r = AV[i + 3];
      if (dx >= r || dx <= -r) continue;
      const dz = z - AV[i + 2];
      if (dz >= r || dz <= -r) continue;
      const dy = y - AV[i + 1];
      if (dy >= r || dy <= -r) continue;
      if (Math.hypot(dx, dy, dz) < r) return true;
    }
    return false;
  };
  const zMin = wing && L.wz0 != null ? L.wz0 : L.z0,
    inBounds = (p) =>
      (p[0] > L.x0 && p[0] < L.x1 && p[2] > L.z0 && p[2] < L.z1) || (zMin < L.z0 && W.inWing?.(p[0], p[2]));
  const out = [],
    pads = [];
  const free = (p, r) => !out.some((o) => Math.hypot(o.pos[0] - p[0], o.pos[1] - p[1], o.pos[2] - p[2]) < r);
  const take = (a, gap) => {
    if (near(a.pos) || !free(a.pos, gap)) return false;
    const ap = approach(a.pos, a.up);
    if (!ap) return false;
    const s = sunRaw(a.pos[0], a.pos[1] + 0.03, a.pos[2], 0.35);
    const wind = a.wind || [a.sway || 0, a.phase || 0, 0, a.stiff ?? 0.5];
    const o = {
      species: a.species,
      kind: a.kind,
      pos: a.pos,
      up: a.up,
      r: a.r || 0.05,
      sun: s,
      approach: ap,
      wind,
      ip: a.ip || [0, 0, 0, 0],
      extra: a.extra || [0, 0, 0, 0],
      uv: a.uv || [0.5, 0.5],
    };
    (a.kind === 'pad' ? pads : out).push(o);
    return true;
  };
  function snap(list) {
    if (!list.length) return;
    const M = new Map(),
      id = (x, y, z) => (Math.floor(x * 4) + 256) * 262144 + (Math.floor(y * 4) + 256) * 512 + Math.floor(z * 4) + 256;
    for (const a of list) {
      a.bd = 0.0064;
      for (let k = 0; k < 8; k++) {
        const q = id(
          a.pos[0] + (k & 1 ? 0.08 : -0.08),
          a.pos[1] + (k & 2 ? 0.08 : -0.08),
          a.pos[2] + (k & 4 ? 0.08 : -0.08),
        );
        let l = M.get(q);
        if (!l) M.set(q, (l = []));
        if (!l.includes(a)) l.push(a);
      }
    }
    let bx0 = Infinity,
      bx1 = -Infinity,
      by0 = Infinity,
      by1 = -Infinity,
      bz0 = Infinity,
      bz1 = -Infinity;
    for (const a of list) {
      bx0 = Math.min(bx0, a.pos[0]);
      bx1 = Math.max(bx1, a.pos[0]);
      by0 = Math.min(by0, a.pos[1]);
      by1 = Math.max(by1, a.pos[1]);
      bz0 = Math.min(bz0, a.pos[2]);
      bz1 = Math.max(bz1, a.pos[2]);
    }
    bx0 = Math.floor((bx0 - 0.08) * 4) / 4 - 0.5;
    bx1 = Math.floor((bx1 + 0.08) * 4) / 4 + 0.75;
    by0 = Math.floor((by0 - 0.08) * 4) / 4 - 0.5;
    by1 = Math.floor((by1 + 0.08) * 4) / 4 + 0.75;
    bz0 = Math.floor((bz0 - 0.08) * 4) / 4 - 0.5;
    bz1 = Math.floor((bz1 + 0.08) * 4) / 4 + 0.75;
    if (!(bx0 > -60 && bx1 < 60 && by0 > -60 && by1 < 60 && bz0 > -60 && bz1 < 60)) {
      bx0 = by0 = bz0 = -Infinity;
      bx1 = by1 = bz1 = Infinity;
    }
    for (const p of parts) {
      const g = p.geometry;
      if (p.instances || p.far || !g?.extra || !g.wind || !g.uv || p.mat !== 'leaf') continue;
      const P = g.position;
      let lq = -1,
        l;
      for (let i = 0; i < P.length; i += 6) {
        const py = P[i + 1];
        if (py > 3.3) continue;
        const px = P[i],
          pz = P[i + 2];
        if (px < bx0 || px > bx1 || py < by0 || py > by1 || pz < bz0 || pz > bz1) continue;
        const q = id(px, py, pz);
        if (q !== lq) {
          lq = q;
          l = M.get(q);
        }
        if (!l) continue;
        for (const a of l) {
          const d = (P[i] - a.pos[0]) ** 2 + (P[i + 1] - a.pos[1]) ** 2 + (P[i + 2] - a.pos[2]) ** 2,
            v = (i / 3) * 4;
          if (d < a.bd && g.wind[v] > 0) {
            a.bd = d;
            a.g = g;
            a.v = v;
          }
        }
      }
    }
    for (const a of list)
      if (a.g) {
        const { g, v } = a;
        a.wind = Array.from(g.wind.subarray(v, v + 4));
        a.wind[2] = 0;
        a.extra = Array.from(g.extra.subarray(v, v + 4));
        delete a.g;
      }
  }
  function roomy(list) {
    const F = 0.5;
    if (!list.length) return list;
    const G = new Uint8Array(64 * 64 * 16);
    for (const a of list) a.hits = 0;
    const id = (x, y, z) => (x + 64) * 65536 + (y + 64) * 256 + z + 128,
      M = new Map(),
      gk = (x, y, z) => ((x + 32) & 63) + ((z + 40) & 63) * 64 + ((y + 4) & 15) * 4096;
    for (const a of list)
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const q = a.pos.map((v, i) => v + [dx, dy, dz][i] * 0.12),
              k = id(Math.floor(q[0] / F), Math.floor(q[1] / F), Math.floor(q[2] / F));
            G[gk(Math.floor(q[0] / F), Math.floor(q[1] / F), Math.floor(q[2] / F))] = 1;
            let l = M.get(k);
            if (!l) M.set(k, (l = []));
            if (!l.includes(a)) l.push(a);
          }
    const flat = new Map();
    for (const [k, l] of M) {
      const f = new Float64Array(l.length * 6);
      l.forEach((a, i) => f.set([a.pos[0], a.pos[1], a.pos[2], a.up[0], a.up[1], a.up[2]], i * 6));
      flat.set(k, { l, f, lo: Float64Array.from(l, (a) => (a.kind === 'bloom' ? 0.03 : 0.02)) });
    }
    for (const P of solids)
      for (let i = 0; i < P.length; i += 3) {
        const y = P[i + 1];
        if (y > 3.2) continue;
        const px = P[i],
          pz = P[i + 2],
          cx = Math.floor(px / F),
          cy = Math.floor(y / F),
          cz = Math.floor(pz / F);
        if (!G[((cx + 32) & 63) + ((cz + 40) & 63) * 64 + ((cy + 4) & 15) * 4096]) continue;
        const B = flat.get(id(cx, cy, cz));
        if (!B) continue;
        const f = B.f,
          lo = B.lo;
        for (let n = 0, o = 0; n < lo.length; n++, o += 6) {
          const x = px - f[o],
            z = pz - f[o + 2];
          if (x * x + z * z > 0.006) continue;
          const u = y - f[o + 1];
          const h = x * f[o + 3] + u * f[o + 4] + z * f[o + 5];
          if (h > lo[n] && h < 0.15) B.l[n].hits++;
        }
      }
    return list.filter((a) => a.hits < (a.kind === 'bloom' ? 40 : 3));
  }
  const pick = [],
    kept = { bloom: 0, perch: 0, pad: 0 },
    cap = { bloom: 55, perch: 35, pad: 10 };
  const order = given
    .filter((a) => a.kind in cap && a.up[1] > 0.45 && a.pos[1] < 3 && inBounds(a.pos) && !near(a.pos))
    .map((a) => [rng() + (a.r || 0.05) * 8, a])
    .sort((p, q) => q[0] - p[0]);
  const quota = { bloom: 0, perch: 0, pad: 0 };
  for (const [, a] of order) {
    if (
      quota[a.kind] >= cap[a.kind] * 4 ||
      pick.some(
        (o) =>
          Math.abs(o.pos[0] - a.pos[0]) < 0.25 &&
          Math.abs(o.pos[2] - a.pos[2]) < 0.25 &&
          Math.abs(o.pos[1] - a.pos[1]) < 0.25,
      )
    )
      continue;
    if (a.kind === 'pad' || approach(a.pos, a.up)) {
      pick.push(a);
      quota[a.kind]++;
      a.s0 = sunRaw(a.pos[0], a.pos[1] + 0.03, a.pos[2], 0.35) + (a.r || 0.05) * 4;
    }
  }
  for (const a of roomy(pick).sort((p, q) => q.s0 - p.s0))
    if (kept[a.kind] < cap[a.kind] && take({ ...a, pos: [...a.pos] }, a.kind === 'bloom' ? 0.35 : 0.5)) kept[a.kind]++;
  snap(out);
  const haveGiven = kept.bloom >= 8;
  const nc = G0.nc,
    order2 = new Int32Array(nc);
  for (let i = 0; i < nc; i++) order2[i] = i;
  for (let i = nc - 1; i > 0; i--) {
    const j = (rng() * (i + 1)) | 0,
      s = order2[i];
    order2[i] = order2[j];
    order2[j] = s;
  }
  const want = { bloom: haveGiven ? 0 : 30, perch: Math.max(10, 40 - kept.perch), ground: 0, pad: 8 };
  const cnt = { bloom: 0, perch: 0, ground: 0, pad: 0 };
  const KIND = ['bloom', 'perch', 'pad'],
    wanted = KIND.map((k) => !!want[k]);
  let tries = 0;
  const short = [],
    SH = new Float64Array(262 * 4),
    pos = [0, 0, 0],
    upv = [0, 0, 0];
  const CF = G0.F,
    CR = G0.R,
    CK = G0.K;
  for (let n = 0; n < nc; n++) {
    const m = order2[n],
      kd = CK[m];
    if (!wanted[kd] || short.length > 260) continue;
    const o = m * 6,
      x = CF[o],
      y = CF[o + 1],
      z = CF[o + 2];
    if (kd === 1 && (y < 0.4 || y > 2.3)) continue;
    pos[0] = x;
    pos[1] = y;
    pos[2] = z;
    if (!inBounds(pos)) continue;
    const p = parts[CR[m * 3]],
      g = p.geometry,
      v = CR[m * 3 + 1],
      q = CR[m * 3 + 2];
    if ((g.wind ? g.wind[v * 4] : 0) > (kd === 0 ? lim * 2 : lim) || near(pos)) continue;
    let clash = false;
    for (let s = 0, e = short.length * 4; s < e; s += 4)
      if (
        SH[s + 3] === kd &&
        Math.abs(SH[s] - x) < 0.4 &&
        Math.abs(SH[s + 2] - z) < 0.4 &&
        Math.abs(SH[s + 1] - y) < 0.4
      ) {
        clash = true;
        break;
      }
    if (clash) continue;
    if (++tries > 5000) break;
    upv[0] = CF[o + 3];
    upv[1] = CF[o + 4];
    upv[2] = CF[o + 5];
    if (!approach(pos, upv)) continue;
    const A = p.instances || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0];
    const a = {
      c: cell(x, y, z),
      kind: KIND[kd],
      pos: [x, y, z],
      up: [upv[0], upv[1], upv[2]],
      r: kd === 0 ? 0.04 : 0.08,
      wind: g.wind ? Array.from(g.wind.subarray(v * 4, v * 4 + 4)) : [0, 0, 0, 0],
      ip: Array.from(A.slice(q + 12, q + 16)),
      extra: g.extra ? Array.from(g.extra.subarray(v * 4, v * 4 + 4)) : [0, 0, 0, 0],
      uv: g.uv ? [g.uv[v * 2], g.uv[v * 2 + 1]] : [0, 0],
      auto: true,
    };
    a.s0 = sunRaw(x, y + 0.03, z, 0.35);
    const s = short.length * 4;
    SH[s] = x;
    SH[s + 1] = y;
    SH[s + 2] = z;
    SH[s + 3] = kd;
    short.push(a);
  }
  for (const a of roomy(short).sort((p, q) => q.s0 - p.s0)) {
    if (cnt[a.kind] < want[a.kind] && take(a, a.kind === 'bloom' ? 0.3 : 0.7)) cnt[a.kind]++;
  }
  return {
    clear,
    sun,
    sunDir,
    bounds: { min: [L.x0 + 0.3, 0.15, zMin + 0.3], max: [L.x1 - 0.3, yMax, L.z1 - 0.3] },
    anchors: out.slice(0, maxAnchors),
    pads,
    floor: (x, z) =>
      roof[Math.max(0, Math.min(nx - 1, ((x - x0) / C) | 0)) + Math.max(0, Math.min(nz - 1, ((z - z0) / C) | 0)) * nx],
  };
}

export function spdStamp(...fns) {
  const s = fns
    .join('')
    .replace(/spdKept\(\d+/g, 'spdKept(')
    .replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|\s+/g, '');
  let h = 0x811c9dc5 | 0;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
let spdSame;
export const spdKept = (want, ...fns) => (spdSame ??= spdStamp(...fns) === want);
