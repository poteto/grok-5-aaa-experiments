export const CANOPY = {
  on: true,
  cell: 0.1,
  reach: 18,
  kappa: 1.4,
  solid: 2.0,
  depth: 0.7,
  sky: 1.1,
  out: 0.22,
  local: 0.6,
  crease: 0.2,
};

const B = 16,
  BB = B * B * B;

const trans = (t) => {
  const q = 1 + t / 1.5;
  return 1 / (q * Math.sqrt(q));
};

const key = (i, j, k) => ((i + 512) * 1024 + (j + 512)) * 1024 + (k + 512);

function table(cap) {
  let size = 1024;
  while (size < cap * 2) size *= 2;
  const K = new Float64Array(size).fill(-1),
    V = new Int32Array(size),
    mask = size - 1;
  const slot = (k) =>
    ((Math.imul((k % 1048576) | 0, 0x9e3779b1) ^ Math.imul(Math.floor(k / 1048576) | 0, 0x85ebca6b)) >>> 7) & mask;
  return {
    set(k, v) {
      let s = slot(k);
      while (K[s] !== -1 && K[s] !== k) s = (s + 1) & mask;
      K[s] = k;
      V[s] = v;
    },
    get(k) {
      let s = slot(k);
      for (;;) {
        const q = K[s];
        if (q === k) return V[s];
        if (q === -1) return -1;
        s = (s + 1) & mask;
      }
    },
  };
}

function rays(sun, o) {
  const h = o.cell,
    inv = 1 / h;
  const D = [[0, 1, 0, 1.3]];
  for (let k = 0; k < 5; k++) {
    const a = k * 1.2566 + 0.3;
    D.push([Math.cos(a) * 0.64, 0.77, Math.sin(a) * 0.64, 1.0]);
  }
  for (let k = 0; k < 5; k++) {
    const a = k * 1.2566 + 0.93;
    D.push([Math.cos(a) * 0.96, 0.28, Math.sin(a) * 0.96, 0.6]);
  }
  let wsum = 0;
  for (const d of D) wsum += d[3];
  const steps = (len) => {
    const S = [];
    let t = 1.2,
      st = 1;
    while (t * h < len && t < 11) {
      S.push([t, st]);
      t += st;
      st *= 1.4;
    }
    return S;
  };
  const SK = steps(o.sky),
    SU = steps(o.depth);
  const off = (d, S) =>
    Int32Array.from(S.flatMap(([t]) => [Math.round(d[0] * t), Math.round(d[1] * t), Math.round(d[2] * t)]));
  const DO = D.map((d) => off(d, SK)),
    SO = off(sun, SU);
  const R = Math.max(2, Math.round(o.out * inv));
  const P = Math.min(12, Math.ceil(Math.max(SK[SK.length - 1][0], SU[SU.length - 1][0], R)) + 1),
    W = B + 2 * P;
  const lin = (O) => {
    const L = new Int32Array(O.length / 3);
    for (let s = 0; s < L.length; s++) L[s] = O[s * 3] + O[s * 3 + 2] * W + O[s * 3 + 1] * W * W;
    return L;
  };
  const NS = SK.length,
    DL = new Int32Array(D.length * NS);
  DO.forEach((O, d) => DL.set(lin(O), d * NS));
  const SL = lin(SO),
    SKW = Float64Array.from(SK.map((s) => s[1])),
    SUW = Float64Array.from(SU.map((s) => s[1]));
  const NBo = [],
    NBv = [];
  for (const [x, y, z] of [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
    [1, 1, 1],
    [-1, 1, 1],
    [1, 1, -1],
    [-1, 1, -1],
    [1, -1, 1],
    [-1, -1, 1],
    [1, -1, -1],
    [-1, -1, -1],
  ]) {
    const l = Math.hypot(x, y, z),
      rr = R / l,
      o1 = (k) => Math.round(x * k) + Math.round(z * k) * W + Math.round(y * k) * W * W;
    NBo.push(o1(rr), o1(rr * 0.55));
    NBv.push(x / l, y / l, z / l);
  }
  return {
    P,
    W,
    NS,
    ND: D.length,
    DL,
    SL,
    SKW,
    SUW,
    DD: Float64Array.from(D.flat()),
    NBo: Int32Array.from(NBo),
    NBv: Float64Array.from(NBv),
    wsum,
  };
}

function solveBricks(G, R, from, to, M) {
  const { P, W, NS, ND, DL, SL, SKW, SUW, DD, NBo, NBv, wsum } = R,
    { nb, D, off, idx, S } = G;
  const pad = new Float32Array(W * W * W),
    nS = SL.length,
    nN = NBo.length / 2;
  let cells = 0;
  for (let b = from; b < to; b++) {
    if (off[b] === off[b + 1]) continue;
    pad.fill(0);
    let q27 = b * 27;
    for (let j = -1; j <= 1; j++)
      for (let k = -1; k <= 1; k++)
        for (let i = -1; i <= 1; i++, q27++) {
          const n = nb[q27];
          if (n < 0) continue;
          const base = n * BB;
          const x0 = Math.max(0, -(i * B + P)),
            x1 = Math.min(B, W - (i * B + P));
          const z0 = Math.max(0, -(k * B + P)),
            z1 = Math.min(B, W - (k * B + P));
          for (let y = 0; y < B; y++) {
            const Y = y + j * B + P;
            if (Y < 0 || Y >= W) continue;
            for (let z = z0; z < z1; z++) {
              const Z = z + k * B + P;
              const s = base + ((y << 8) | (z << 4)),
                d = (Y * W + Z) * W + i * B + P;
              for (let x = x0; x < x1; x++) pad[d + x] = D[s + x];
            }
          }
        }
    let m0 = 0,
      m1 = 0,
      m2 = 0;
    for (let c = 0, base = b * BB; c < BB; c++) {
      const slot = idx[base + c];
      if (slot < 0) continue;
      const x = c & 15,
        z = (c >> 4) & 15,
        y = c >> 8;
      const q = ((y + P) * W + z + P) * W + x + P;
      let vis = 0,
        gx = 0,
        gy = 0,
        gz = 0;
      for (let d = 0, L = 0; d < ND; d++, L += NS) {
        let tau = 0;
        for (let s = 0; s < NS; s++) {
          tau += pad[q + DL[L + s]] * SKW[s];
          if (tau > 8) break;
        }
        const v = trans(tau) * DD[d * 4 + 3];
        vis += v;
        gx += v * DD[d * 4];
        gy += v * DD[d * 4 + 1];
        gz += v * DD[d * 4 + 2];
      }
      let tau = 0;
      for (let s = 0; s < nS; s++) tau += pad[q + SL[s]] * SUW[s];
      let occ = 0,
        mx = 0,
        my = 0,
        mz = 0;
      for (let n = 0; n < nN; n++) {
        const v = Math.min(1, (pad[q + NBo[n * 2]] + pad[q + NBo[n * 2 + 1]]) * 0.5);
        occ += v;
        mx -= v * NBv[n * 3];
        my -= v * NBv[n * 3 + 1];
        mz -= v * NBv[n * 3 + 2];
      }
      const e = slot * 6;
      S[e] = vis / wsum;
      S[e + 1] = trans(tau);
      S[e + 5] = occ / nN;
      const gl = Math.hypot(gx, gy, gz) + 1e-6,
        ml = Math.hypot(mx, my, mz) + 1e-6,
        km = Math.min(1, ml / 3) * 0.8;
      S[e + 2] = gx / gl + (mx / ml) * km;
      S[e + 3] = gy / gl + (my / ml) * km;
      S[e + 4] = gz / gl + (mz / ml) * km;
      m0 += S[e];
      m1 += S[e + 1];
      m2++;
    }
    M[b * 2] = m0;
    M[b * 2 + 1] = m1;
    cells += m2;
  }
  return cells;
}

const fr = Math.fround;
const q6 = (v) => Math.max(0, Math.min(63, Math.round(v * 63)));

function compact(G, list) {
  const { idx, off, S, at } = G,
    n = list.length;
  let cells = 0;
  for (const b of list) cells += off[b + 1] - off[b];
  const bits = new Uint16Array(n * 256),
    row = new Int32Array(n * 256),
    V = new Float32Array(cells * 6),
    A = new Int32Array(n * 3);
  let w = 0;
  list.forEach((b, i) => {
    A[i * 3] = at[b * 3];
    A[i * 3 + 1] = at[b * 3 + 1];
    A[i * 3 + 2] = at[b * 3 + 2];
    V.set(S.subarray(off[b] * 6, off[b + 1] * 6), w * 6);
    for (let r = 0; r < 256; r++) {
      let m = 0;
      row[i * 256 + r] = w;
      for (let x = 0, c = b * BB + r * 16; x < 16; x++)
        if (idx[c + x] >= 0) {
          m |= 1 << x;
          w++;
        }
      bits[i * 256 + r] = m;
    }
  });
  return { bits, row, S: V, at: A };
}
const POP = new Uint8Array(65536);
for (let i = 1; i < 65536; i++) POP[i] = POP[i >> 1] + (i & 1);
function lookup(C) {
  const T = table(C.at.length / 3);
  for (let i = 0; i < C.at.length / 3; i++) T.set(key(C.at[i * 3], C.at[i * 3 + 1], C.at[i * 3 + 2]), i);
  return T;
}

function gatherMesh(C, T, r, o) {
  const { bits, row, S } = C,
    inv = 1 / o.cell,
    CC = new Int32Array(8),
    crease = r.crease,
    oc = o.crease;
  const F = new Float32Array(r.v),
    S8 = new Int8Array(r.v),
    U = new Uint8Array(r.v),
    H = new Uint16Array(r.v),
    nv = F.length >> 3;
  let lx = 1e9,
    ly = 0,
    lz = 0,
    any = false,
    sv = 0,
    ss = 0,
    so = 0,
    cnt = 0,
    li = 1e9,
    lj = 0,
    lk = 0,
    lb = -1;
  for (let v = 0; v < nv; v++) {
    const f = v * 8,
      b8 = v * 32,
      pk = H[v * 16 + 9],
      mode = pk & 0x6000;
    const limb = S8[b8 + 15] > 0,
      push = (limb ? 0.4 : 1.0) / 127;
    const fx = F[f] * inv + S8[b8 + 12] * push - 0.5,
      fy = F[f + 1] * inv + S8[b8 + 13] * push - 0.5,
      fz = F[f + 2] * inv + S8[b8 + 14] * push - 0.5;
    const x0 = Math.floor(fx),
      y0 = Math.floor(fy),
      z0 = Math.floor(fz);
    if (x0 !== lx || y0 !== ly || z0 !== lz) {
      lx = x0;
      ly = y0;
      lz = z0;
      any = false;
      const bi = x0 >> 4,
        bj = y0 >> 4,
        bk = z0 >> 4;
      if (bi !== li || bj !== lj || bk !== lk) {
        li = bi;
        lj = bj;
        lk = bk;
        lb = T.get(key(bi, bj, bk));
      }
      const xi = x0 & 15,
        yi = y0 & 15,
        zi = z0 & 15;
      if (xi !== 15 && yi !== 15 && zi !== 15) {
        if (lb < 0) CC.fill(-1);
        else
          for (let n = 0; n < 8; n += 2) {
            const q = lb * 256 + (((yi + ((n >> 1) & 1)) << 4) | (zi + (n >> 2))),
              m = bits[q] >>> xi;
            if (m & 3) {
              const s = row[q] + POP[bits[q] & ((1 << xi) - 1)];
              CC[n] = m & 1 ? s * 6 : -1;
              CC[n + 1] = m & 2 ? (s + (m & 1)) * 6 : -1;
              any = true;
            } else {
              CC[n] = -1;
              CC[n + 1] = -1;
            }
          }
      } else
        for (let n = 0; n < 8; n++) {
          const x = x0 + (n & 1),
            y = y0 + ((n >> 1) & 1),
            z = z0 + (n >> 2),
            i = x >> 4,
            j = y >> 4,
            k = z >> 4;
          const b = i === bi && j === bj && k === bk ? lb : T.get(key(i, j, k));
          CC[n] = -1;
          if (b >= 0) {
            const q = b * 256 + (((y & 15) << 4) | (z & 15)),
              m = bits[q],
              bit = 1 << (x & 15);
            if (m & bit) {
              CC[n] = (row[q] + POP[m & (bit - 1)]) * 6;
              any = true;
            }
          }
        }
    }
    if (!any) {
      H[v * 16 + 9] = mode | (pk & 4096 ? Math.max(1, q6((pk & 4095) / 4095)) | (63 << 6) : 0);
      continue;
    }
    const tx = fx - x0,
      ty = fy - y0,
      tz = fz - z0;
    let w = 0,
      a0 = 0,
      a1 = 0,
      a2 = 0,
      a3 = 0,
      a4 = 0,
      a5 = 0;
    for (let n = 0; n < 8; n++) {
      const c = CC[n];
      if (c < 0) continue;
      const g = (n & 1 ? tx : 1 - tx) * (n & 2 ? ty : 1 - ty) * (n & 4 ? tz : 1 - tz) + 1e-3;
      w += g;
      a0 = fr(a0 + S[c] * g);
      a1 = fr(a1 + S[c + 1] * g);
      a5 = fr(a5 + S[c + 5] * g);
      if (limb) {
        a2 = fr(a2 + S[c + 2] * g);
        a3 = fr(a3 + S[c + 3] * g);
        a4 = fr(a4 + S[c + 4] * g);
      }
    }
    a0 = fr(a0 / w);
    a1 = fr(a1 / w);
    a5 = fr(a5 / w);
    let sky = a0,
      sn = a1;
    const cr = crease ? crease[v] / 127 : 0;
    if (cr) {
      sky = Math.min(1, sky * (1 + 0.25 * cr));
      sn = Math.min(1, sn * (1 + 0.2 * cr));
    }
    U[b8 + 23] = Math.max(0, Math.min(255, Math.round((a5 - cr * oc) * 255)));
    if (limb) {
      a2 = fr(a2 / w);
      a3 = fr(a3 / w);
      a4 = fr(a4 / w);
      const l = 127 / (Math.hypot(a2, a3, a4) || 1);
      S8[b8 + 24] = Math.round(a2 * l);
      S8[b8 + 25] = Math.round(a3 * l);
      S8[b8 + 26] = Math.round(a4 * l);
    }
    if ((v & 7) === 0) {
      sv += a0;
      ss += a1;
      so += a5;
      cnt++;
    }
    H[v * 16 + 9] = mode | 4096 | (Math.max(1, q6(sky)) | (q6(sn) << 6));
  }
  return [sv, ss, so, cnt];
}

function plain(r) {
  const H = new Uint16Array(r.v),
    nv = H.length >> 4;
  for (let v = 0; v < nv; v++) {
    const pk = H[v * 16 + 9];
    H[v * 16 + 9] = (pk & 0x6000) | (pk & 4096 ? Math.max(1, q6((pk & 4095) / 4095)) | (63 << 6) : 0);
  }
}

function splat(meshes, cams, o) {
  const t0 = performance.now();
  const h = o.cell,
    inv = 1 / h;
  const near = (x, y, z, r) => {
    const r2 = r * r;
    for (let c = 0; c < cams.length; c += 3) {
      const dx = cams[c] - x,
        dy = cams[c + 1] - y,
        dz = cams[c + 2] - z;
      if (dx * dx + dy * dy + dz * dz < r2) return true;
    }
    return false;
  };
  const use = meshes.map((r) => {
    if (!r.i.length) return 0;
    const F = new Float32Array(r.v),
      I = r.i;
    let best = 0;
    for (let q = 0; q < 5; q++) {
      const v = I[Math.floor(((q + 0.5) / 5) * I.length)] * 8;
      if (near(F[v], F[v + 1], F[v + 2], o.reach)) return 2;
      if (!best && near(F[v], F[v + 1], F[v + 2], o.reach + 3)) best = 1;
    }
    return best;
  });
  const kl = 0.25 * o.kappa * 1.6 * inv * inv,
    ks = 0.5 * o.solid * inv * inv;
  let T = table(8192),
    n = 0,
    capB = 4096,
    D = new Float32Array(capB * BB),
    at = new Int32Array(capB * 3);
  let li = 1e9,
    lj = 0,
    lk = 0,
    lb = 0;
  const half = h * h * 0.5;
  for (let m = 0; m < meshes.length; m++) {
    if (!use[m]) continue;
    const r = meshes[m],
      F = new Float32Array(r.v),
      S = new Int8Array(r.v),
      I = r.i;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 8,
        b = I[t + 1] * 8,
        c = I[t + 2] * 8;
      const ax = F[a],
        ay = F[a + 1],
        az = F[a + 2];
      const ux = F[b] - ax,
        uy = F[b + 1] - ay,
        uz = F[b + 2] - az,
        vx = F[c] - ax,
        vy = F[c + 1] - ay,
        vz = F[c + 2] - az;
      const cx = uy * vz - uz * vy,
        cy = uz * vx - ux * vz,
        cz = ux * vy - uy * vx;
      const area = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
      const limb = S[a * 4 + 15] > 0;
      const w = area * (limb ? kl : ks);
      const N = limb || area < half ? 1 : Math.min(6, Math.ceil(Math.sqrt(area * 2) * inv)),
        NN = N * N,
        add = w / NN;
      for (let s = 0; s < NN; s++) {
        let p = 1 / 3,
          q = 1 / 3;
        if (N > 1) {
          p = ((s % N) + 0.5) / N;
          q = (Math.floor(s / N) + 0.5) / N;
          if (p + q > 1) {
            p = 1 - p;
            q = 1 - q;
          }
        }
        const x = Math.floor((ax + ux * p + vx * q) * inv),
          y = Math.floor((ay + uy * p + vy * q) * inv),
          z = Math.floor((az + uz * p + vz * q) * inv);
        const i = x >> 4,
          j = y >> 4,
          k = z >> 4;
        if (i !== li || j !== lj || k !== lk) {
          const K = key(i, j, k);
          let e = T.get(K);
          if (e < 0) {
            e = n++;
            if (n > capB) {
              capB *= 2;
              const D2 = new Float32Array(capB * BB);
              D2.set(D);
              D = D2;
              const a2 = new Int32Array(capB * 3);
              a2.set(at);
              at = a2;
              T = table(capB * 2);
              for (let u = 0; u < e; u++) T.set(key(at[u * 3], at[u * 3 + 1], at[u * 3 + 2]), u);
            }
            T.set(K, e);
            at[e * 3] = i;
            at[e * 3 + 1] = j;
            at[e * 3 + 2] = k;
          }
          li = i;
          lj = j;
          lk = k;
          lb = e * BB;
        }
        D[lb + (((y & 15) << 8) | ((z & 15) << 4) | (x & 15))] += add;
      }
    }
  }
  const idx = new Int32Array(n * BB),
    off = new Int32Array(n + 1),
    nb = new Int32Array(n * 27);
  let cells = 0;
  for (let b = 0; b < n; b++) {
    off[b] = cells;
    for (let c = b * BB, e = c + BB; c < e; c++) idx[c] = D[c] > 0 ? cells++ : -1;
    let q = b * 27;
    const i = at[b * 3],
      j = at[b * 3 + 1],
      k = at[b * 3 + 2];
    for (let y = -1; y <= 1; y++)
      for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) nb[q++] = T.get(key(i + x, j + y, k + z));
  }
  off[n] = cells;
  return { t0, use, T, G: { n, at, nb, D, off, idx, S: new Float32Array(cells * 6) }, cells };
}

function level(G, M, o) {
  const { n, nb, off, S } = G;
  let gs = 0,
    gn = 0,
    gc = 0;
  for (let b = 0; b < n; b++) {
    gs += M[b * 2];
    gn += M[b * 2 + 1];
    gc += off[b + 1] - off[b];
  }
  gs /= gc || 1;
  gn /= gc || 1;
  for (let b = 0; b < n; b++) {
    let s = 0,
      u = 0,
      c = 0;
    for (let q = b * 27; q < b * 27 + 27; q++) {
      const e = nb[q];
      if (e >= 0) {
        s += M[e * 2];
        u += M[e * 2 + 1];
        c += off[e + 1] - off[e];
      }
    }
    const ks = (gs / Math.max(0.05, s / (c || 1))) ** o.local,
      kn = (gn / Math.max(0.05, u / (c || 1))) ** o.local;
    for (let e = off[b] * 6, z = off[b + 1] * 6; e < z; e += 6) {
      S[e] = Math.min(1, S[e] * ks);
      S[e + 1] = Math.min(1, S[e + 1] * kn);
    }
  }
}
function report(G, cells, t0, t1, t2, sums) {
  let sv = 0,
    ss = 0,
    so = 0,
    cnt = 0;
  for (const s of sums)
    if (s) {
      sv += s[0];
      ss += s[1];
      so += s[2];
      cnt += s[3];
    }
  return {
    bricks: G.n,
    cells,
    ms: Math.round(performance.now() - t0),
    split: [Math.round(t1 - t0), Math.round(t2 - t1)],
    sky: +(sv / (cnt || 1)).toFixed(3),
    sun: +(ss / (cnt || 1)).toFixed(3),
    occ: +(so / (cnt || 1)).toFixed(3),
  };
}
const all = (n) => Array.from({ length: n }, (_, i) => i);

export function solveCanopy(meshes, cams, sun, o = CANOPY) {
  const { t0, use, G, cells } = splat(meshes, cams, o),
    M = new Float64Array(G.n * 2);
  const t1 = performance.now();
  solveBricks(G, rays(sun, o), 0, G.n, M);
  level(G, M, o);
  const t2 = performance.now(),
    C = compact(G, all(G.n)),
    T = lookup(C);
  return report(
    G,
    cells,
    t0,
    t1,
    t2,
    meshes.map((r, m) => (use[m] === 2 ? gatherMesh(C, T, r, o) : (plain(r), null))),
  );
}

const SELF = new URL('./cover-canopy.js', import.meta.url).href;

function slice(G, from, to) {
  const map = new Map(),
    list = [];
  for (let b = from; b < to; b++) {
    map.set(b, list.length);
    list.push(b);
  }
  const own = list.length;
  for (let q = from * 27; q < to * 27; q++) {
    const e = G.nb[q];
    if (e >= 0 && !map.has(e)) {
      map.set(e, list.length);
      list.push(e);
    }
  }
  const D = new Float32Array(list.length * BB),
    nb = new Int32Array(own * 27),
    off = new Int32Array(own + 1);
  list.forEach((b, i) => D.set(G.D.subarray(b * BB, b * BB + BB), i * BB));
  for (let q = 0; q < own * 27; q++) {
    const e = G.nb[from * 27 + q];
    nb[q] = e < 0 ? -1 : map.get(e);
  }
  for (let i = 0; i <= own; i++) off[i] = G.off[from + i] - G.off[from];
  return { D, nb, off, own };
}

export function run(J) {
  if (J.D) {
    const { D, nb, off, own } = J,
      idx = new Int32Array(own * BB);
    let c = 0;
    for (let i = 0; i < own * BB; i++) idx[i] = D[i] > 0 ? c++ : -1;
    const S = new Float32Array(c * 6),
      M = new Float64Array(own * 2);
    solveBricks({ nb, D, off, idx, S }, rays(J.sun, J.o), 0, own, M);
    return { __transfer: true, result: { S, M }, transfer: [S.buffer, M.buffer] };
  }
  const T = lookup(J.C),
    vs = J.meshes.map((r) => r.v);
  let sums;
  try {
    sums = J.meshes.map((r) => gatherMesh(J.C, T, r, J.o));
  } catch (e) {
    e.lost = true;
    throw e;
  }
  return { __transfer: true, result: { vs, sums }, transfer: vs };
}

function runs(n, parts, weight) {
  let tot = 0;
  for (let i = 0; i < n; i++) tot += weight(i);
  const out = [];
  let a = 0,
    acc = 0;
  for (let i = 0; i < n; i++) {
    acc += weight(i);
    if (acc >= (tot * (out.length + 1)) / parts && out.length < parts - 1) {
      out.push([a, i + 1]);
      a = i + 1;
    }
  }
  if (a < n) out.push([a, n]);
  return out;
}

export async function solveCanopyIn(pool, meshes, cams, sun, o = CANOPY) {
  if (!pool || !pool.ok || pool.n < 2 || !(o.reach > 0) || new Set(meshes.map((r) => r.v)).size < meshes.length)
    return solveCanopy(meshes, cams, sun, o);
  const { t0, use, T, G, cells } = splat(meshes, cams, o),
    M = new Float64Array(G.n * 2);
  if (!cells) return solveCanopy(meshes, cams, sun, o);
  const t1 = performance.now(),
    parts = pool.n + 1;
  const R = runs(G.n, parts, (b) => G.off[b + 1] - G.off[b]),
    mine = R.pop();
  const jobs = R.map(([a, b]) => {
    const J = slice(G, a, b);
    return pool.run(SELF, { ...J, sun: [...sun], o }, [J.D.buffer, J.nb.buffer, J.off.buffer]).then((r) => {
      G.S.set(r.S, G.off[a] * 6);
      M.set(r.M, a * 2);
    });
  });
  jobs.forEach((j) => j.catch(() => {}));
  solveBricks(G, rays(sun, o), mine[0], mine[1], M);
  try {
    await Promise.all(jobs);
  } catch {
    solveBricks(G, rays(sun, o), 0, mine[0], M);
  }
  level(G, M, o);
  const t2 = performance.now(),
    sums = new Array(meshes.length).fill(null),
    inv = 1 / o.cell;
  const boxes = meshes.map((r, m) => {
    if (use[m] !== 2) return null;
    const F = new Float32Array(r.v),
      b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let i = 0; i < F.length; i += 8)
      for (let a = 0; a < 3; a++) {
        const v = F[i + a];
        if (v < b[a]) b[a] = v;
        if (v > b[a + 3]) b[a + 3] = v;
      }
    return b.map((v, a) => Math.floor(v * inv + (a < 3 ? -2 : 2)) >> 4);
  });
  const within = (ids) => {
    const seen = new Set();
    for (const m of ids) {
      const b = boxes[m];
      for (let i = b[0]; i <= b[3]; i++)
        for (let j = b[1]; j <= b[4]; j++)
          for (let k = b[2]; k <= b[5]; k++) {
            const e = T.get(key(i, j, k));
            if (e >= 0) seen.add(e);
          }
    }
    return compact(G, [...seen]);
  };
  const gatherAll = async (ids) => {
    if (!ids.length) return;
    const size = (i) => meshes[ids[i]].v.byteLength;
    const groups = runs(ids.length, parts, size).map(([a, b]) => ids.slice(a, b));
    const own = groups.pop(),
      redo = [];
    const work = groups.map((g) => {
      const C = within(g),
        ms = g.map((m) => ({ v: meshes[m].v, crease: meshes[m].crease }));
      return pool
        .run(
          SELF,
          { C, meshes: ms, o },
          [...ms.map((x) => x.v), C.bits.buffer, C.row.buffer, C.S.buffer, C.at.buffer],
          undefined,
          false,
          undefined,
          true,
        )
        .then(
          (r) =>
            g.forEach((m, i) => {
              meshes[m].v = r.vs[i];
              sums[m] = r.sums[i];
            }),
          (e) => {
            if (!e.back || e.back.length < g.length) throw e;
            g.forEach((m, i) => {
              meshes[m].v = e.back[i];
              redo.push(m);
            });
          },
        );
    });
    if (own) {
      const C = within(own),
        L = lookup(C);
      for (const m of own) sums[m] = gatherMesh(C, L, meshes[m], o);
    }
    await Promise.all(work);
    if (redo.length) {
      const C = within(redo),
        L = lookup(C);
      for (const m of redo) sums[m] = gatherMesh(C, L, meshes[m], o);
    }
  };
  const lit = [];
  meshes.forEach((r, m) => {
    if (use[m] === 2) lit.push(m);
    else plain(r);
  });
  await gatherAll(lit);
  return report(G, cells, t0, t1, t2, sums);
}
