import { OUTLINE, CELLS } from '../../../focus/surfaces/b/soilA-atlas.js';
import { clamp, mix, ss, rng, normals } from './mesh.js';
import { raster, blur } from './ground.js';

const cellOf = (c) => Object.values(CELLS).find(([c0, n]) => c >= c0 && c < c0 + n);
const LV = [
    [16, 28],
    [12, 20],
    [8, 14],
    [6, 10],
  ],
  ERR = [0, 0.0004, 0.0016, 0.004];

const AREA = [-2.7, -18.8, -2.32, -18.05],
  EYE = [-1.69, -21.2];
export const takes = (x, z) => x > AREA[0] && x < AREA[2] && z > AREA[1] && z < AREA[3];
export const isShed = (p) =>
  p.meta?.soilA === 1 && p.instances && /^(hrMore-litter|soilA-(broad|heart|fig|shrub))/.test(p.name || '');

const POSES = [
  { fold: 0.3, curl: 1.5, roll: 0.7, arch: 0.4, lift: 0.4, twist: 0.3, asym: [1.35, 0.6] },
  { fold: 0.8, curl: 0.5, roll: 0.3, arch: 0.25, lift: 0.6, twist: -0.5, asym: [1.2, 0.7] },
  { fold: 0.15, curl: 1.2, roll: 1.6, arch: 0.2, lift: 0.5, twist: 0.4, asym: [1.5, 0.5] },
  { fold: 0.35, curl: 1.1, roll: 0.4, arch: 0.15, lift: 1.2, twist: 0.6, asym: [1.15, 0.75] },
  { fold: 0.5, curl: 1.1, roll: 0.8, arch: 0.3, lift: 0.4, twist: 1.1, kink: 0.45, asym: [1.25, 0.7] },
];
const BACK = { fold: 0.5, curl: 1.6, roll: 0.4, arch: 0.55, lift: 0.2, twist: 0.35, asym: [1.15, 0.9] };

export function gridOf(g) {
  if (!g?.position || !g.uv || !g.extra || !g.color || !g.normal) return null;
  const n = g.position.length / 3,
    U = g.uv,
    E = g.extra;
  const kind = Math.floor(E[0] + 0.01),
    C = cellOf(Math.round(E[3]));
  if ((kind !== 0 && kind !== 8) || !C) return null;
  let w = 1;
  while (w < n && U[w * 2 + 1] === U[1]) w++;
  let rows = 1;
  while (rows * w < n && U[rows * w * 2 + 1] > U[(rows - 1) * w * 2 + 1]) rows++;
  const m = w * rows;
  if (w < 3 || rows < 4 || (n !== m && n !== 2 * m)) return null;
  return { w, rows, m, C, kind };
}

function leafOf(g, G, M, k) {
  const { w, rows, m, C } = G,
    [, , out, W, , stalk] = C,
    prof = OUTLINE[out],
    P = g.position;
  const s = Math.hypot(M[0], M[4], M[8]),
    sy = Math.hypot(M[1], M[5], M[9]);
  const world = (x, y, z) => [
    M[0] * x + M[1] * y + M[2] * z + M[3],
    M[4] * x + M[5] * y + M[6] * z + M[7],
    M[8] * x + M[9] * y + M[10] * z + M[11],
  ];
  const at = (i, j) => world(P[(j * w + i) * 3], P[(j * w + i) * 3 + 1], P[(j * w + i) * 3 + 2]);
  const mid = w >> 1,
    b = at(mid, 0),
    t = at(mid, rows - 1),
    L = at(0, rows >> 1),
    R = at(w - 1, rows >> 1);
  let ax = t[0] - b[0],
    az = t[2] - b[2];
  const len = Math.hypot(ax, az) || 1;
  ax /= len;
  az /= len;
  let rx = az,
    rz = -ax;
  if ((R[0] - L[0]) * rx + (R[2] - L[2]) * rz < 0) {
    rx = -rx;
    rz = -rz;
  }
  const inside = (u, v, f = 0.85) => {
    const q = (v - stalk) / (1 - stalk);
    return q > 0.03 && q < 0.97 && Math.abs(u * 2 - 1) <= prof(q) * f + 0.02;
  };
  let ny = 0,
    ao0 = 0,
    u0 = 1e9,
    u1 = -1e9,
    w0 = 1e9,
    w1 = -1e9,
    hi = -1e9,
    lo = 1e9;
  for (let i = 0; i < m; i++) {
    ny += g.normal[i * 3 + 1];
    ao0 += g.color[i * 4 + 3] / m;
    const o = world(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    const u = o[0] * rx + o[2] * rz,
      q = o[0] * ax + o[2] * az;
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    w0 = Math.min(w0, q);
    w1 = Math.max(w1, q);
    if (inside(g.uv[i * 2], g.uv[i * 2 + 1], 1.1)) {
      hi = Math.max(hi, o[1]);
      lo = Math.min(lo, o[1]);
    }
  }
  if (hi < lo) {
    hi = M[7] + 0.2 * sy;
    lo = M[7];
  }
  const flip = ny < 0,
    r = rng(Math.floor(M[12] * 7919 + M[3] * 1000)),
    O = flip ? BACK : POSES[k % POSES.length];
  const ex0 = M[3] - EYE[0],
    ez0 = M[11] - EYE[1],
    far = rx * ex0 + rz * ez0 > 0,
    away = ax * ex0 + az * ez0 > 0;
  const ph = r() * 6,
    bend = r.r(-0.25, 0.25),
    sg = r() < 0.5 ? -1 : 1,
    asym = far ? [O.asym[1], O.asym[0]] : O.asym;
  const NS = 56,
    S = [];
  let sx = 0,
    syy = 0,
    sz = 0;
  for (let i = 0; i <= NS; i++) {
    const v = i / NS,
      p =
        O.arch * (v - 0.45) * 2 +
        (away
          ? O.lift * ss(0.45, 1, v) * 1.5 + (O.kink || 0) * ss(0.55, 0.62, v)
          : -O.lift * (1 - ss(0.08, 0.55, v)) * 1.5 - (O.kink || 0) * (1 - ss(0.42, 0.49, v))),
      hd = bend * (v - 0.5) * 1.5;
    S.push([sx, syy, sz, p, hd]);
    sx += (Math.sin(hd) * Math.cos(p)) / NS;
    syy += Math.sin(p) / NS;
    sz += (Math.cos(hd) * Math.cos(p)) / NS;
  }
  const spine = (v) => {
    const f = clamp(v) * NS,
      i = Math.min(NS - 1, f | 0),
      q = f - i;
    return S[i].map((a, c) => mix(a, S[i + 1][c], q));
  };
  const env = (v) => {
    let e = 0;
    for (let q = -2; q <= 2; q++) {
      const u = (v + q * 0.05 - stalk) / (1 - stalk);
      if (u > 0 && u < 1) e = Math.max(e, prof(u));
    }
    return Math.min(1, Math.max(0.12, e * 1.12 + 0.06));
  };
  const sheet = (s0, v, fine) => {
    const [px, py, pz, p, hd] = spine(v),
      a = Math.abs(s0) * env(v),
      d = s0 < 0 ? 0 : 1,
      sgn = s0 < 0 ? -1 : 1,
      dist = a * W,
      grow = ss(0, stalk + 0.12, v);
    const kk = asym[d] * (0.75 + 0.5 * v);
    let cx = 0,
      cy = 0;
    const N = 8;
    for (let q = 0; q < N; q++) {
      const f = ((q + 0.5) / N) * a,
        ang = (O.fold * Math.min(1.2, 0.5 + 0.5 * kk) + O.curl * f * kk + O.roll * ss(0.5, 0.95, f) * kk * kk) * grow;
      cx += (Math.cos(ang) * dist) / N;
      cy += (Math.sin(ang) * dist) / N;
    }
    cy += 0.02 * a * a * Math.sin(v * 11 + ph + d * 2);
    const u = (v - stalk) / (1 - stalk),
      vp = u * 7 - a * 1.6;
    cy +=
      fine *
      0.01 *
      Math.sin(Math.PI * (vp - Math.floor(vp))) *
      ss(0.05, 0.3, a) *
      (1 - ss(0.7, 1, a)) *
      ss(0.05, 0.2, u);
    const tw = O.twist * sg * (v - 0.35),
      ct = Math.cos(tw),
      st = Math.sin(tw),
      lx = cx * sgn,
      qx = lx * ct - cy * st,
      qy = lx * st + cy * ct;
    const ch = Math.cos(hd),
      sh = Math.sin(hd),
      cp = Math.cos(p),
      sp = Math.sin(p);
    return [
      px + qx * ch - qy * sh * sp,
      flip ? -(py + qy * cp) : py + qy * cp,
      pz - qx * sh - qy * ch * sp,
      0.5 + 0.5 * a * sgn,
      v,
    ];
  };
  let U0 = 1e9,
    U1 = -1e9,
    W0 = 1e9,
    W1 = -1e9;
  const ys = [];
  for (let j = 0; j <= 24; j++)
    for (let i = 0; i <= 12; i++) {
      const q = sheet(i / 6 - 1, j / 24, 0);
      U0 = Math.min(U0, q[0]);
      U1 = Math.max(U1, q[0]);
      W0 = Math.min(W0, q[2]);
      W1 = Math.max(W1, q[2]);
      if (inside(q[3], q[4])) ys.push(q[1]);
    }
  ys.sort((a, c) => a - c);
  const y0 = ys[Math.floor(ys.length * 0.08)],
    H0 = ys[ys.length - 1] - y0;
  const kw = clamp((w1 - w0) / (W1 - W0), s * 0.9, s * 1.35),
    ku = clamp((u1 - u0) / (U1 - U0), kw * 0.9, kw * 1.4);
  const was = hi - lo,
    H = clamp(Math.max(was * 1.3, 0.2 * s), 0.022, Math.max(0.032, Math.min(was, 0.04))),
    ky = H / Math.max(H0, 0.05);
  const cu = (u0 + u1) / 2,
    cw = (w0 + w1) / 2,
    nu0 = (U0 + U1) / 2,
    nw0 = (W0 + W1) / 2;
  const levels = LV.map(([nu, nv], l) => {
    const Wd = nu + 1,
      n = Wd * (nv + 1),
      Q = new Float32Array(n * 3),
      T = new Float32Array(n * 2),
      I = [],
      vis = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const q = sheet((i / nu) * 2 - 1, j / nv, [1, 0.8, 0.4, 0][l]),
          a = j * Wd + i;
        const u = cu + (q[0] - nu0) * ku,
          ww = cw + (q[2] - nw0) * kw;
        Q[a * 3] = rx * u + ax * ww;
        Q[a * 3 + 1] = clamp((q[1] - y0) * ky, 0, H * 1.08);
        Q[a * 3 + 2] = rz * u + az * ww;
        T[a * 2] = q[3];
        T[a * 2 + 1] = q[4];
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * Wd + i,
          c = a + Wd;
        I.push(a, c, c + 1, a, c + 1, a + 1);
        if (inside((T[a * 2] + T[(c + 1) * 2]) / 2, (T[a * 2 + 1] + T[(c + 1) * 2 + 1]) / 2, 0.95))
          vis.push(a, c, c + 1, a, c + 1, a + 1);
      }
    const N = normals(Q, I, n);
    let up = 0;
    for (let i = 0; i < n; i++) up += N[i * 3 + 1];
    if (up < 0 !== flip) {
      for (let i = 0; i < I.length; i += 3) {
        const e = I[i + 1];
        I[i + 1] = I[i + 2];
        I[i + 2] = e;
      }
      for (let i = 0; i < N.length; i++) N[i] = -N[i];
    }
    return { Q, T, I, N, n, vis };
  });
  const E = g.extra,
    kf = Math.floor(E[0] + 0.01),
    dec = clamp((E[0] - kf) / 0.95 + M[13]);
  const ex = [
    kf + dec * 0.95,
    (M[12] - Math.floor(M[12]) + E[1]) % 1,
    clamp(E[2] + M[14]),
    Math.round(E[3]) + Math.floor(M[12]),
  ];
  return {
    levels,
    H,
    was,
    s,
    ao0,
    iao: M[15] > 0 ? M[15] : 1,
    col: tint(g.color),
    ex,
    x: M[3],
    y: M[7],
    z: M[11],
    flip,
    tris: g.index.length / 3,
  };
}

export const SHED_GAIN = 1.2;

const tint = (c) => {
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return [0, 1, 2].map((i) => mix(c[i], l, 0.15));
};

export function buildShed(src, ctx) {
  const { F, base, top, shade, g, sun } = ctx,
    W = F.nx,
    c = F.c;
  const ci = (x, z) => clamp(((z - F.z0) / c) | 0, 0, F.nz - 1) * W + clamp(((x - F.x0) / c) | 0, 0, W - 1);
  const all = [];
  for (const p of src) {
    const G = gridOf(p.geometry);
    if (!G) continue;
    for (let i = 0; i < p.instances.length; i += 16) all.push({ g: p.geometry, G, M: p.instances.subarray(i, i + 16) });
  }
  if (!all.length) return null;
  all.sort((a, b) => a.M[11] - b.M[11] || a.M[3] - b.M[3]);
  const leaves = all.map((a, k) => leafOf(a.g, a.G, a.M, k));
  leaves.sort((a, b) => a.y - b.y);
  const mine = ctx.hero || new Float32Array(top.length).fill(-1);
  let i0 = 1e9,
    i1 = -1,
    j0 = 1e9,
    j1 = -1;
  for (const L of leaves) {
    const S = L.levels[2],
      vs = [...new Set(S.vis)],
      g0 = base[ci(L.x, L.z)],
      need = [],
      hard = [];
    for (const v of vs) {
      const k = ci(S.Q[v * 3], S.Q[v * 3 + 2]),
        b = base[k] - g0 > 0.025 ? g0 : Math.max(base[k], g0 - 0.015),
        y = S.Q[v * 3 + 1];
      hard.push(b - y);
      need.push(b + Math.min(0.012, (top[k] - base[k]) * 0.5) - y);
    }
    hard.sort((a, b) => a - b);
    need.sort((a, b) => a - b);
    const y = Math.max(hard[Math.floor(hard.length * 0.95)], need[Math.floor(need.length * 0.85)]) + 0.0008;
    L.y0 = y;
    for (const l of L.levels) for (let i = 0; i < l.n; i++) l.Q[i * 3 + 1] += y;
    const D = L.levels[1];
    raster(D.Q, D.vis, F, (k, v) => {
      if (v > top[k]) top[k] = v;
      if (v > mine[k]) mine[k] = v;
      const i = k % W,
        j = (k / W) | 0;
      if (i < i0) i0 = i;
      if (i > i1) i1 = i;
      if (j < j0) j0 = j;
      if (j > j1) j1 = j;
    });
  }
  for (let k = 0; k < mine.length; k++)
    if (mine[k] > -1) {
      const i = k % W,
        j = (k / W) | 0;
      if (i < i0) i0 = i;
      if (i > i1) i1 = i;
      if (j < j0) j0 = j;
      if (j > j1) j1 = j;
    }
  if (i1 < 0) return null;
  i0 = Math.max(0, i0 - 24);
  j0 = Math.max(0, j0 - 24);
  i1 = Math.min(W - 1, i1 + 24);
  j1 = Math.min(F.nz - 1, j1 + 24);
  const w = i1 - i0 + 1,
    h = j1 - j0 + 1,
    n = w * h,
    K = (q) => (j0 + ((q / w) | 0)) * W + i0 + (q % w);
  const sl = Math.hypot(sun[0], sun[2]) || 1,
    sdx = sun[0] / sl,
    sdz = sun[2] / sl,
    rise = sun[1] / sl;
  const sunAt = (x, y, z, d0) => {
    let v = 1;
    for (let i = 0; i <= 12; i++) {
      const d = d0 + 0.0045 * i + 0.00012 * i * i,
        k = ci(x + sdx * d, z + sdz * d);
      if (mine[k] <= -1 && top[k] - base[k] < 0.0007) continue;
      const e = top[k] - (y + d * rise);
      if (e > 0.0005) {
        v = Math.min(v, 1 - ss(0.0005, 0.0025 + d * 0.08, e));
        if (v <= 0.02) break;
      }
    }
    return v;
  };
  const occ = new Float32Array(n),
    cov = new Float32Array(n),
    sunF = new Float32Array(n);
  for (let q = 0; q < n; q++) {
    const k = K(q);
    if (mine[k] <= -1) continue;
    const e = mine[k] - base[k];
    occ[q] = 1 - 0.6 * ss(0.005, 0.03, e);
    cov[q] = 1;
  }
  const act = blur(cov, w, h, 14, 1);
  for (let q = 0; q < n; q++)
    if (act[q] > 0.0005) {
      const k = K(q);
      sunF[q] = 1 - sunAt(F.x0 + ((k % W) + 0.5) * c, base[k], F.z0 + (((k / W) | 0) + 0.5) * c, 0.002);
    }
  const tight = blur(occ, w, h, 1, 2),
    soft = blur(occ, w, h, 3, 2),
    sunS = blur(sunF, w, h, 1, 1),
    enc = (v) => Math.round(clamp((v - F.y0) / F.yr) * 255);
  for (let q = 0; q < n; q++) {
    const k = K(q) * 4;
    shade[k] = Math.max(shade[k], clamp(ss(0.05, 0.5, tight[q]) * 0.9 + soft[q] * 0.35) * 255);
    shade[k + 1] = Math.max(shade[k + 1], clamp(sunF[q] * 0.6 + sunS[q] * 0.4) * 255);
    shade[k + 2] = enc(top[K(q)]);
  }
  const pos = [],
    nrm = [],
    uv = [],
    col = [],
    ext = [],
    idx = LV.map(() => []);
  let cx = 0,
    cz = 0;
  for (const L of leaves) {
    cx += L.x / leaves.length;
    cz += L.z / leaves.length;
    L.levels.forEach((l, li) => {
      const ao = new Float32Array(l.n),
        lit = new Float32Array(l.n);
      let ma = 0,
        ml = 0,
        cnt = 0;
      const seen = new Uint8Array(l.n);
      for (const v of l.vis) seen[v] = 1;
      for (let i = 0; i < l.n; i++) {
        const x = l.Q[i * 3],
          y = l.Q[i * 3 + 1],
          z = l.Q[i * 3 + 2],
          e = (y - L.y0) / L.H,
          sg = L.flip ? -1 : 1;
        const nx = l.N[i * 3] * sg,
          ny = l.N[i * 3 + 1] * sg,
          nz = l.N[i * 3 + 2] * sg;
        ao[i] = mix(0.4, 1, ss(0, 0.75, e));
        lit[i] =
          (0.8 + 0.2 * ss(0, 0.6, e)) *
          (0.55 + 0.45 * sunAt(x + nx * 0.003, y + Math.max(ny, 0) * 0.003 + 0.002, z + nz * 0.003, 0.006));
        if (seen[i]) {
          ma += ao[i];
          ml += lit[i];
          cnt++;
        }
      }
      ma = ma / Math.max(1, cnt) || 1;
      ml = ml / Math.max(1, cnt) || 1;
      for (let s = 0; s < (li < 1 ? 2 : 1); s++) {
        const o = pos.length / 3,
          th = s ? 0.0007 : 0;
        for (let i = 0; i < l.n; i++) {
          for (let a = 0; a < 3; a++) {
            pos.push(l.Q[i * 3 + a] - l.N[i * 3 + a] * th);
            nrm.push(l.N[i * 3 + a]);
          }
          uv.push(l.T[i * 2], l.T[i * 2 + 1]);
          ext.push(L.ex[0], L.ex[1], L.ex[2], L.ex[3]);
          const A = Math.min(1, (ao[i] * L.ao0) / ma) * L.iao,
            f = SHED_GAIN * Math.min(1.35, lit[i] / ml);
          if (s) col.push(L.col[0] * 0.8 * f, L.col[1] * 0.76 * f, L.col[2] * 0.74 * f, A * 0.9);
          else col.push(L.col[0] * f, L.col[1] * f, L.col[2] * f, A);
        }
        for (const i of l.I) idx[li].push(o + i);
      }
    });
  }
  const nv = pos.length / 3,
    levels = idx.map((I, l) => ({ index: Uint32Array.from(I), error: ERR[l], tris: I.length / 3 }));
  const geometry = {
    position: Float32Array.from(pos),
    normal: Float32Array.from(nrm),
    uv: Float32Array.from(uv),
    color: Float32Array.from(col),
    wind: new Float32Array(nv * 4),
    extra: Float32Array.from(ext),
    index: levels[0].index,
  };
  let rad = 0;
  for (const L of leaves) rad = Math.max(rad, Math.hypot(L.x - cx, L.z - cz) + L.s * 0.6);
  const kit = {
    chain: { name: 'shed', kind: 'shed', geometry, levels },
    inst: Float32Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0]),
    sph: Float32Array.from([cx, 0.01, cz, rad, 1]),
    n: 1,
  };
  return {
    kit,
    leaves,
    region: [i0, j0, i1, j1],
    before: leaves.reduce((a, L) => a + L.tris, 0),
    source: levels[0].tris,
    bytes: nv * 80 + levels.reduce((a, l) => a + l.index.length * 4, 0),
  };
}
