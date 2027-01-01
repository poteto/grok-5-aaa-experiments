import {
  blendRest,
  TAU,
  clamp,
  sat,
  mix,
  sstep,
  hash,
  h01,
  Rng,
  noise,
  Out,
  copyPart,
  triArea,
  PtGrid,
} from './core.js';

const gridOf = (I, p) => {
  const a = p.a,
    w = Math.abs(I[p.t0 + 1] - I[p.t0 + 2]),
    cnt = p.b - p.a + 1;
  if (I[p.t0] !== a || w < 3 || cnt % w) return null;
  const rows = cnt / w;
  if (rows < 2 || p.tris !== (w - 1) * (rows - 1) * 2) return null;
  return { a, w, rows, p, at: (i, j) => a + j * w + i };
};

export function findSheets(col, parts) {
  const I = col.i,
    out = [],
    rest = [];
  for (let q = 0; q < parts.length; q++) {
    const t = gridOf(I, parts[q]),
      b = parts[q + 1] && gridOf(I, parts[q + 1]),
      r = parts[q + 2];
    if (t && b && r && t.w === b.w && r.b - r.a + 1 === t.w * 2 && I[r.t0 + 1] === r.a + 2) {
      out.push({ t, b, rim: (i, s) => r.a + i * 2 + s, tris: t.p.tris + b.p.tris + r.tris });
      q += 2;
      continue;
    }
    if (t && t.rows >= 6 && t.rows % 2 === 0 && I[parts[q].t0 + 1] === t.a + 1) {
      const h = t.rows / 2,
        w = t.w,
        a = t.a;
      out.push({
        t: { a, w, rows: h, p: t.p, at: (i, j) => a + j * w + i },
        b: { a, w, rows: h, p: t.p, at: (i, j) => a + (t.rows - 1 - j) * w + i },
        rim: (i, s) => a + (h - 1 + s) * w + i,
        tris: t.p.tris,
        folded: true,
      });
      continue;
    }
    rest.push(parts[q]);
  }
  return { sheets: out, rest };
}

function cr(p0, p1, p2, p3, f) {
  const v =
    0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f);
  const m = Math.abs(p2 - p1) * 0.3 + 0.002;
  const lo = (p1 < p2 ? p1 : p2) - m;
  if (v < lo) return lo;
  const hi = (p1 > p2 ? p1 : p2) + m;
  return v > hi ? hi : v;
}

function gridNormals(P, nu, nv) {
  const W = nu + 1,
    N = new Float32Array(P.length);
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = (j * W + i) * 3,
        b = a + 3,
        d = a + W * 3,
        c = d + 3;
      const x1 = P[c] - P[a],
        y1 = P[c + 1] - P[a + 1],
        z1 = P[c + 2] - P[a + 2],
        x2 = P[d] - P[b],
        y2 = P[d + 1] - P[b + 1],
        z2 = P[d + 2] - P[b + 2];
      const nx = y1 * z2 - z1 * y2,
        ny = z1 * x2 - x1 * z2,
        nz = x1 * y2 - y1 * x2;
      N[a] += nx;
      N[a + 1] += ny;
      N[a + 2] += nz;
      N[b] += nx;
      N[b + 1] += ny;
      N[b + 2] += nz;
      N[c] += nx;
      N[c + 1] += ny;
      N[c + 2] += nz;
      N[d] += nx;
      N[d + 1] += ny;
      N[d + 2] += nz;
    }
  for (let k = 0; k < N.length; k += 3) {
    const l = Math.hypot(N[k], N[k + 1], N[k + 2]);
    if (l > 1e-12) {
      N[k] /= l;
      N[k + 1] /= l;
      N[k + 2] /= l;
    } else N[k + 1] = 1;
  }
  return N;
}

const sunOf = (M, v) => {
  const pk = M.H[v * 16 + 9] & 0xffff;
  return pk & 4096 ? ((pk >> 6) & 63) / 63 : 0.8;
};

function planSheet(ctx, s, k, style) {
  const { M, col } = ctx,
    F = M.F,
    st = ctx.strength,
    { t, b } = s,
    w = t.w;
  const rng = new Rng(hash(col.seed | 0, col.id, 300 + k));
  const dist = (p, q) => Math.hypot(F[p * 8] - F[q * 8], F[p * 8 + 1] - F[q * 8 + 1], F[p * 8 + 2] - F[q * 8 + 2]);
  const U = new Float32Array(w);
  for (let i = 1; i < w; i++) U[i] = U[i - 1] + dist(t.at(i, t.rows - 1), t.at(i - 1, t.rows - 1));
  const colLen = new Float32Array(w);
  let Lm = 0;
  for (let i = 0; i < w; i++) {
    for (let j = 1; j < t.rows; j++) colLen[i] += dist(t.at(i, j), t.at(i, j - 1));
    Lm += colLen[i] / w;
  }
  const rowP = (g) => {
    const R = new Float32Array(g.rows);
    for (let j = 1; j < g.rows; j++) {
      let a = 0;
      for (let i = 0; i < w; i += 2) a += dist(g.at(i, j), g.at(i, j - 1));
      R[j] = R[j - 1] + a + 1e-6;
    }
    for (let j = 0; j < g.rows; j++) R[j] /= R[g.rows - 1] || 1;
    return R;
  };
  s.RT = rowP(t);
  s.RB = rowP(b);
  s.U = U;
  s.colLen = colLen;
  s.arc = Math.max(U[w - 1], 0.02);
  s.Lm = Math.max(Lm, 0.03);
  for (const g of [t, b]) {
    g.v0 = g.at(0, 0);
    g.st = g.at(0, 1) - g.v0;
    g.j = 0;
  }
  s.sample = (g, R, fi, f, out) => {
    let i = Math.floor(fi);
    if (i < 0) i = 0;
    if (i > w - 2) i = w - 2;
    const x = fi - i,
      jm = g.rows - 2;
    let j = g.j;
    while (j > 0 && !(R[j] < f)) j--;
    while (j < jm && R[j + 1] < f) j++;
    g.j = j;
    const y = clamp((f - R[j]) / Math.max(1e-6, R[j + 1] - R[j]), 0, 1);
    const i0 = i > 0 ? i - 1 : 0,
      i3 = i + 2 < w - 1 ? i + 2 : w - 1,
      st = g.st,
      v1 = g.v0 + j * st,
      v2 = v1 + st;
    const r1 = v1 * 8,
      r2 = v2 * 8,
      r0 = j > 0 ? r1 - st * 8 : r1,
      r3 = j + 2 <= g.rows - 1 ? r2 + st * 8 : r2;
    const a = i0 * 8,
      b1 = i * 8,
      b2 = b1 + 8,
      d = i3 * 8;
    for (let c = 0; c < 3; c++)
      out[c] = cr(
        cr(F[r0 + a + c], F[r0 + b1 + c], F[r0 + b2 + c], F[r0 + d + c], x),
        cr(F[r1 + a + c], F[r1 + b1 + c], F[r1 + b2 + c], F[r1 + d + c], x),
        cr(F[r2 + a + c], F[r2 + b1 + c], F[r2 + b2 + c], F[r2 + d + c], x),
        cr(F[r3 + a + c], F[r3 + b1 + c], F[r3 + b2 + c], F[r3 + d + c], x),
        y,
      );
    out[3] = v1 + i;
    out[4] = v2 + i;
    out[5] = y;
    out[6] = v1 + i + 1;
    out[7] = v2 + i + 1;
    out[8] = x;
    return out;
  };
  s.columns = (g, R, CI) => {
    const nc = CI.length,
      rows = g.rows,
      st = g.st,
      H = new Float64Array(nc * rows * 3),
      II = new Int32Array(nc),
      XX = new Float64Array(nc),
      JJ = new Int32Array(nc);
    for (let q = 0; q < nc; q++) {
      const fi = CI[q];
      let i = Math.floor(fi);
      if (i < 0) i = 0;
      if (i > w - 2) i = w - 2;
      const x = fi - i,
        a = (i > 0 ? i - 1 : 0) * 8,
        b1 = i * 8,
        b2 = b1 + 8,
        d = (i + 2 < w - 1 ? i + 2 : w - 1) * 8;
      II[q] = i;
      XX[q] = x;
      for (let j = 0, h = q * rows * 3; j < rows; j++) {
        const r = (g.v0 + j * st) * 8;
        for (let c = 0; c < 3; c++) H[h++] = cr(F[r + a + c], F[r + b1 + c], F[r + b2 + c], F[r + d + c], x);
      }
    }
    const jm = rows - 2,
      v0 = g.v0;
    return (q, f, out) => {
      let j = JJ[q];
      while (j > 0 && !(R[j] < f)) j--;
      while (j < jm && R[j + 1] < f) j++;
      JJ[q] = j;
      const y = clamp((f - R[j]) / Math.max(1e-6, R[j + 1] - R[j]), 0, 1);
      const r1 = (q * rows + j) * 3,
        r2 = r1 + 3,
        r0 = j > 0 ? r1 - 3 : r1,
        r3 = j + 2 <= rows - 1 ? r2 + 3 : r2;
      out[0] = cr(H[r0], H[r1], H[r2], H[r3], y);
      out[1] = cr(H[r0 + 1], H[r1 + 1], H[r2 + 1], H[r3 + 1], y);
      out[2] = cr(H[r0 + 2], H[r1 + 2], H[r2 + 2], H[r3 + 2], y);
      const v1 = v0 + j * st + II[q],
        v2 = v1 + st;
      out[3] = v1;
      out[4] = v2;
      out[5] = y;
      out[6] = v1 + 1;
      out[7] = v2 + 1;
      out[8] = XX[q];
      return out;
    };
  };
  {
    const i = w >> 1,
      j = Math.max(0, (t.rows >> 1) - 1),
      a = t.at(i, j) * 8,
      bb = t.at(i + 1, j) * 8,
      c = t.at(i + 1, j + 1) * 8,
      d = t.at(i, j + 1) * 8;
    const x1 = F[c] - F[a],
      y1 = F[c + 1] - F[a + 1],
      z1 = F[c + 2] - F[a + 2],
      x2 = F[d] - F[bb],
      y2 = F[d + 1] - F[bb + 1],
      z2 = F[d + 2] - F[bb + 2];
    const nx = y1 * z2 - z1 * y2,
      ny = z1 * x2 - x1 * z2,
      nz = x1 * y2 - y1 * x2,
      o = b.at(i + 1, Math.min(b.rows - 1, Math.round(((j + 1) / (t.rows - 1)) * (b.rows - 1)))) * 8;
    const th = nx * (F[c] - F[o]) + ny * (F[c + 1] - F[o + 1]) + nz * (F[c + 2] - F[o + 2]);
    const nn = nx * M.S[c * 4 + 12] + ny * M.S[c * 4 + 13] + nz * M.S[c * 4 + 14];
    const I = col.i,
      q = t.p.t0;
    s.sgn =
      I[q] === t.a && I[q + 1] === t.a + 1
        ? 1
        : I[q] === t.a && I[q + 2] === t.a + 1
          ? -1
          : (Math.abs(th) > 1e-9 ? th : nn) < 0
            ? -1
            : 1;
  }
  const whorl = style === 'whorl',
    px = 0.0014 * ctx.fdist,
    arc = s.arc;
  const ph = (s.ph = rng.r(0, 90));
  s.lam = clamp(Math.max(px * 26, s.Lm * (whorl ? 0.9 : 1.3)), 0.14, whorl ? 0.4 : 0.5) * rng.r(0.85, 1.2);
  s.amp = whorl
    ? Math.min(0.075, clamp(s.Lm * 0.2, 0.025, 0.065) * st)
    : Math.min(0.05, clamp(s.Lm * 0.09, 0.015, 0.04) * st);
  s.ph0 = rng.r(0, TAU);
  const NC = 256,
    cut = new Float32Array(NC + 1),
    brk = new Float32Array(NC + 1);
  const sw = clamp(Math.max(px * 16, s.Lm * 0.5), 0.09, 0.28);
  const nS = clamp(Math.round(arc / sw), 2, 16),
    B = [0];
  let acc = 0;
  const D = [];
  for (let q = 0; q < nS; q++) {
    acc += rng.r(0.6, 1.5);
    B.push(acc);
    D.push(rng.r(0.4, 1.3));
  }
  for (let q = 0; q <= nS; q++) B[q] = (B[q] / acc) * arc;
  const depth = clamp(sw * 0.3, 0.025, 0.07) * st;
  const breaks = [],
    nb = clamp(Math.round(arc / 0.45), 1, 3);
  for (let q = 0; q < nb; q++) {
    const at = nS > 1 ? B[1 + Math.floor(rng.next() * (nS - 1))] : arc * 0.5;
    breaks.push([
      at + rng.sym(0.02),
      clamp(s.Lm * rng.r(0.25, 0.42), 0.04, 0.16) * st,
      clamp(sw * rng.r(0.2, 0.4), 0.025, 0.08),
      rng.next() < 0.5,
    ]);
  }
  for (let q = 0; q <= NC; q++) {
    const u = (q / NC) * arc;
    let m = 0;
    while (m < nS - 1 && u > B[m + 1]) m++;
    const x = 2 * ((u - B[m]) / (B[m + 1] - B[m])) - 1;
    let c = depth * D[m] * (1 - Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(x), 2.2)))) - depth * 0.3 * (1 - x * x);
    let bk = 0;
    for (const [at, d, wd, chip] of breaks) {
      const z = Math.abs(u - at) / (chip ? wd * 1.8 : wd);
      if (z < 1.6) {
        const v = chip ? (1 - sstep(0.5, 1.2, z)) * (0.6 + 0.25 * noise(u * 40, ph, 1)) : Math.max(0, 1 - z) ** 1.3;
        c += d * v;
        bk = Math.max(bk, v);
      }
    }
    cut[q] = c;
    brk[q] = bk;
  }
  const look = (A, u) => {
    const f = clamp((u / arc) * NC, 0, NC - 0.001),
      i = f | 0;
    return A[i] + (A[i + 1] - A[i]) * (f - i);
  };
  s.cut = (u) => look(cut, u);
  s.brk = (u) => look(brk, u);
  const lam = s.lam,
    lamE = Math.max(0.1, lam);
  s.ruffleCol = (u, o, q) => {
    o[q] = (u / lam) * TAU + s.ph0 + 1.8 * noise(u * 2.5, ph, 2);
    o[q + 1] = 0.55 + 0.6 * sat(0.5 + 1.2 * noise(u / (lam * 2.2), ph, 5));
    o[q + 2] = 0.4 + 0.6 * sstep(0, 0.1, Math.min(u, arc - u));
  };
  s.ruffle = (o, q, f, dm) => {
    const g = sstep(0.15, 1, f) * (0.55 + 0.45 * Math.exp(-dm / lamE));
    return Math.sin(o[q] + dm * 3) * o[q + 1] * g * o[q + 2];
  };
  s.step = clamp(Math.max(px * 12, s.Lm / 3.5), 0.07, 0.2);
  let k2 = 0;
  s.colAt = (u) => {
    while (k2 > 0 && !(U[k2] < u)) k2--;
    while (k2 < w - 2 && U[k2 + 1] < u) k2++;
    return mix(k2 + clamp((u - U[k2]) / Math.max(1e-6, U[k2 + 1] - U[k2]), 0, 1), (u / arc) * (w - 1), 0.5);
  };
  s.lenAt = (fi) => {
    const i = Math.min(w - 2, Math.floor(fi));
    return Math.max(0.02, mix(colLen[i], colLen[i + 1], fi - i));
  };
  return s;
}

function occlude(ctx, sheets) {
  const { M, col, sun } = ctx,
    F = M.F,
    up = ctx.up;
  const cell = clamp(col.rad / 12, 0.035, 0.09);
  if (sheets.length < 2) {
    for (const s of sheets) {
      s.occ = s.shd = () => 0;
    }
    return;
  }
  const list = [];
  sheets.forEach((s, k) => {
    const A = new Float64Array(9),
      nu = clamp(Math.ceil(s.arc / cell), 4, 60),
      nv = clamp(Math.ceil(s.Lm / cell), 3, 30);
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        s.sample(s.t, s.RT, (i / nu) * (s.t.w - 1), j / nv, A);
        list.push(A[0], A[1], A[2], k);
      }
  });
  const pts = new PtGrid(cell * 1.5, list);
  const reach = clamp(col.rad * 0.6, 0.12, 0.4);
  const blocked = (x, y, z, dx, dy, dz, k) => {
    for (let d = cell * 1.3; d <= reach; d += cell * 1.3)
      if (pts.hit(x + dx * d, y + dy * d, z + dz * d, cell * 0.9, k)) return 1 - 0.6 * (d / reach);
    return 0;
  };
  sheets.forEach((s, k) => {
    const nu = clamp(Math.ceil(s.arc / (cell * 1.8)), 4, 32),
      nv = clamp(Math.ceil(s.Lm / (cell * 1.8)), 3, 12);
    const P = new Float32Array((nu + 1) * (nv + 1) * 3),
      A = new Float64Array(9);
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        s.sample(s.t, s.RT, (i / nu) * (s.t.w - 1), j / nv, A);
        const o = (j * (nu + 1) + i) * 3;
        P[o] = A[0];
        P[o + 1] = A[1];
        P[o + 2] = A[2];
      }
    const N = gridNormals(P, nu, nv),
      occ = new Float32Array((nu + 1) * (nv + 1)),
      shd = new Float32Array(occ.length);
    for (let q = 0; q < occ.length; q++) {
      const o = q * 3,
        nx = N[o] * s.sgn,
        ny = N[o + 1] * s.sgn,
        nz = N[o + 2] * s.sgn;
      let dx = nx + up[0] * 0.8,
        dy = ny + up[1] * 0.8,
        dz = nz + up[2] * 0.8;
      const l = Math.hypot(dx, dy, dz) || 1;
      occ[q] =
        0.5 *
        (blocked(P[o], P[o + 1], P[o + 2], dx / l, dy / l, dz / l, k) +
          blocked(P[o], P[o + 1], P[o + 2], nx, ny, nz, k));
      shd[q] = blocked(P[o], P[o + 1], P[o + 2], sun[0], sun[1], sun[2], k);
    }
    const sm = (V) => {
      const W = V.slice();
      for (let j = 0; j <= nv; j++)
        for (let i = 0; i <= nu; i++) {
          let a = 0,
            c = 0;
          for (let y = -1; y <= 1; y++)
            for (let x = -1; x <= 1; x++) {
              const ii = i + x,
                jj = j + y;
              if (ii < 0 || jj < 0 || ii > nu || jj > nv) continue;
              a += V[jj * (nu + 1) + ii];
              c++;
            }
          W[j * (nu + 1) + i] = a / c;
        }
      return W;
    };
    const O1 = sm(occ),
      O2 = sm(shd);
    const at = (V, fi, f) => {
      const x = clamp((fi / (s.t.w - 1)) * nu, 0, nu - 0.001),
        y = clamp(f * nv, 0, nv - 0.001),
        i = x | 0,
        j = y | 0,
        g = j * (nu + 1) + i,
        tx = x - i,
        ty = y - j;
      return mix(mix(V[g], V[g + 1], tx), mix(V[g + nu + 1], V[g + nu + 2], tx), ty);
    };
    s.occ = (fi, f) => at(O1, fi, f);
    s.shd = (fi, f) => at(O2, fi, f);
  });
}

function emitSheet(ctx, O, s, e, lvl, style, knobs) {
  const { M, sun, K } = ctx,
    st = ctx.strength,
    { t, b } = s,
    w = t.w,
    whorl = style === 'whorl';
  const con = (K.con ?? 1) * (0.55 + 0.45 * st);
  const nu = clamp(Math.round(s.arc / e), 6, 400),
    nv = clamp(Math.round(s.Lm / (e * 1.15)), 3, 120),
    W = nu + 1,
    N1 = W * (nv + 1);
  const A = new Float64Array(9),
    B = new Float64Array(9);
  const CI = new Float32Array(W),
    CU = new Float32Array(W),
    CC = new Float32Array(W),
    CL = new Float32Array(W);
  for (let i = 0; i <= nu; i++) {
    CU[i] = (i / nu) * s.arc;
    CI[i] = s.colAt(CU[i]);
    CL[i] = s.lenAt(CI[i]);
    CC[i] = clamp(s.cut(CU[i]) / CL[i], -0.08, 0.45);
  }
  const mid = new Float32Array(N1 * 3),
    th = new Float32Array(N1 * 3),
    anc = new Float32Array(N1 * 3),
    FF = new Float32Array(N1),
    FS = new Float32Array(N1);
  const emit = (S) => {
    const x = S[8],
      y = S[5];
    if (x < 0.1) return O.mixv(M, S[3], S[4], y, false);
    if (x > 0.9) return O.mixv(M, S[6], S[7], y, false);
    if (lvl > 0) return x < 0.5 ? O.mixv(M, S[3], S[4], y, false) : O.mixv(M, S[6], S[7], y, false);
    const id = O.mixv(M, S[3], S[4], y, false),
      o = O.mixv(M, S[6], S[7], y, false);
    blendRest(O, id, O, id, o, x, false);
    O.nv--;
    return id;
  };
  const v0 = O.nv,
    topAt = s.columns(t, s.RT, CI),
    botAt = s.columns(b, s.RB, CI);
  for (let j = 0; j <= nv; j++) {
    const f0 = 1 - Math.pow(1 - j / nv, 1.25);
    for (let i = 0; i <= nu; i++) {
      const q = j * W + i,
        c = CC[i],
        f = f0 * (1 - Math.max(0, c) * f0 * f0);
      topAt(i, f, A);
      botAt(i, f, B);
      for (let k = 0; k < 3; k++) {
        mid[q * 3 + k] = (A[k] + B[k]) / 2;
        th[q * 3 + k] = (A[k] - B[k]) / 2;
      }
      if (c > 0.01 && f0 > 0.5) {
        const fa = mix(f, f0, sstep(0.5, 0.9, f0));
        topAt(i, fa, A);
      }
      for (let k = 0; k < 3; k++) anc[q * 3 + k] = A[k];
      FF[q] = f0;
      FS[q] = f;
      emit(A);
    }
  }
  const N0 = gridNormals(mid, nu, nv);
  if (s.sgn < 0) for (let k = 0; k < N0.length; k++) N0[k] = -N0[k];
  const top = new Float32Array(N1 * 3),
    under = new Float32Array(N1 * 3),
    RUF = new Float32Array(N1),
    REL = new Float32Array(N1);
  const fine = ctx.col.dist < 4 && lvl === 0;
  const stepA = clamp(s.step * 0.16, 0.01, 0.028) * st;
  const RC = new Float64Array(W * 3),
    LIPC = new Float64Array(W),
    WOBC = new Float64Array(W),
    lip0 = clamp(s.Lm * (whorl ? 0.06 : 0.1), 0.012, 0.04);
  for (let i = 0; i <= nu; i++) {
    const u = CU[i];
    s.ruffleCol(u, RC, i * 3);
    LIPC[i] = lip0 * (0.75 + 0.5 * (0.5 + noise(u * 8, s.ph, 9)));
    WOBC[i] = 0.03 * noise(u * 3, s.ph, 8);
  }
  const RKC = new Float64Array(W),
    RKR = new Float64Array(W).fill(NaN);
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const q = j * W + i,
        o = q * 3,
        u = CU[i],
        f = FF[q],
        dm = (1 - f) * CL[i];
      const rf = s.ruffle(RC, i * 3, f, dm);
      RUF[q] = rf;
      const T0 = Math.hypot(th[o], th[o + 1], th[o + 2]) * 2;
      const keep = mix(1, clamp(LIPC[i] / Math.max(T0, 1e-3), 0.6, 2.2), sstep(0.6, 1, f));
      const wob = dm + WOBC[i];
      const rp = wob / s.step + 0.3,
        rfr = rp - Math.floor(rp);
      const ridge = rfr < 0.7 ? sstep(0, 0.7, rfr) : 1 - sstep(0.7, 1, rfr);
      const fr = Math.floor(rp);
      if (RKR[i] !== fr) {
        RKR[i] = fr;
        RKC[i] = sat(0.6 + 1.3 * noise(u * 4, fr * 1.7, s.ph));
      }
      const rk = RKC[i];
      let rel = (ridge - 0.5) * stepA * rk * sstep(0.01, 0.06, dm) * sstep(0.1, 0.4, f);
      REL[q] = rel / stepA;
      if (fine) rel += 0.003 * noise(anc[o] * 45, anc[o + 1] * 45, anc[o + 2] * 45) * sstep(0, 0.03, dm);
      let ex = 0,
        ey = 0,
        ez = 0;
      if (CC[i] < 0 && j > 0) {
        const p = o - W * 3;
        ex = mid[o] - mid[p];
        ey = mid[o + 1] - mid[p + 1];
        ez = mid[o + 2] - mid[p + 2];
        const l = (Math.hypot(ex, ey, ez) || 1) / (-CC[i] * CL[i] * f * f);
        ex /= l;
        ey /= l;
        ez /= l;
      }
      const d = rf * s.amp;
      for (let k = 0; k < 3; k++) {
        const m = mid[o + k] + N0[o + k] * d + (k === 0 ? ex : k === 1 ? ey : ez);
        top[o + k] = m + th[o + k] * keep + N0[o + k] * rel;
        under[o + k] = m - th[o + k] * keep;
      }
    }
  const N2 = gridNormals(top, nu, nv);
  if (s.sgn < 0) for (let k = 0; k < N2.length; k++) N2[k] = -N2[k];
  let kx = sun[0],
    ky = sun[1] + 0.3,
    kz = sun[2];
  const kl = Math.hypot(kx, ky, kz);
  kx /= kl;
  ky /= kl;
  kz /= kl;
  const maps = K.maps ?? 0.5;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const q = j * W + i,
        id = v0 + q,
        o = q * 3;
      O.pos(id, top[o], top[o + 1], top[o + 2]);
      O.anc(id, anc[o], anc[o + 1], anc[o + 2]);
      O.nrm(id, N2[o], N2[o + 1], N2[o + 2]);
      const tilt = (N2[o] - N0[o]) * kx + (N2[o + 1] - N0[o + 1]) * ky + (N2[o + 2] - N0[o + 2]) * kz;
      const oc = s.occ(CI[i], FS[q]),
        sh = s.shd(CI[i], FS[q]);
      const root = 1 - sstep(0.05, 0.6, FF[q]);
      const lit = 0.35 + 0.65 * sstep(0.15, 0.7, sunOf(O, id));
      const bk = s.brk(CU[i]) * sstep(0.7, 1, FF[q]);
      const cav = 1 + con * (0.25 - 0.75 * oc - 0.4 * root + 0.3 * RUF[q] + 0.5 * tilt + 0.35 * REL[q] - 0.3 * bk);
      const sn = 1 + con * lit * (0.2 - 0.8 * sh - 0.3 * root + 0.35 * RUF[q] + 0.8 * tilt + 0.4 * REL[q] - 0.3 * bk);
      O.light(id, clamp(cav, 0.18, 1.8), clamp(sn, 0.12, 1.8), mix(maps, 0.3, sat(Math.abs(REL[q]) * 2)), 0);
    }
  const tri = s.sgn > 0 ? (a, b2, c) => O.tri(a, b2, c) : (a, b2, c) => O.tri(a, c, b2);
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = v0 + j * W + i,
        bb = a + 1,
        c = bb + W,
        d = a + W;
      tri(a, bb, c);
      tri(a, c, d);
    }
  if (knobs)
    for (const kn of knobs) {
      const fi = kn.u * nu,
        fj = (1 - Math.pow(1 - kn.f, 1 / 1.25)) * nv,
        i = clamp(Math.round(fi), 0, nu),
        j = clamp(Math.round(fj), 0, nv),
        q = j * W + i,
        o = q * 3;
      kn.d = [top[o] - kn.p[0], top[o + 1] - kn.p[1], top[o + 2] - kn.p[2]];
      kn.x = [O.X[v0 * 4 + q * 4] / 128, O.X[v0 * 4 + q * 4 + 1] / 128];
    }
  const cols = [],
    rws = [];
  for (let i = 0; i < nu; i += 2) cols.push(i);
  cols.push(nu);
  for (let j = 0; j < nv; j += 2) rws.push(j);
  const v1 = O.nv,
    nc = cols.length;
  const putU = (i, j) => {
    const q = j * W + i,
      o = q * 3;
    botAt(i, FS[q], B);
    const id = emit(B);
    O.pos(id, under[o], under[o + 1], under[o + 2]);
    O.anc(id, B[0], B[1], B[2]);
    O.nrm(id, -N2[o], -N2[o + 1], -N2[o + 2]);
    O.light(
      id,
      clamp(1 + con * (mix(-0.5, 0.1, sstep(0.2, 1, FF[q])) - 0.2 * RUF[q]), 0.2, 1.6),
      1 + con * mix(-0.3, 0, FF[q]),
      0.6,
      0,
    );
  };
  for (const j of rws) for (const i of cols) putU(i, j);
  for (let j = 0; j < rws.length - 1; j++)
    for (let i = 0; i < nc - 1; i++) {
      const a = v1 + j * nc + i,
        bb = a + 1,
        c = bb + nc,
        d = a + nc;
      tri(a, c, bb);
      tri(a, d, c);
    }
  const v2 = O.nv;
  for (let i = 0; i <= nu; i++) putU(i, nv);
  const last = v1 + (rws.length - 1) * nc;
  for (let i = 0; i < nc - 1; i++) {
    const a = last + i,
      bb = a + 1,
      c0 = cols[i],
      c1 = cols[i + 1];
    for (let c = c0; c < c1; c++) tri(a, v2 + c + 1, v2 + c);
    tri(a, bb, v2 + c1);
  }
  const v3 = O.nv,
    ns = lvl < 2 ? 3 : 2;
  for (let i = 0; i <= nu; i++) {
    const q = nv * W + i,
      o = q * 3,
      p = o - W * 3;
    let dx = mid[o] - mid[p],
      dy = mid[o + 1] - mid[p + 1],
      dz = mid[o + 2] - mid[p + 2];
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l;
    dy /= l;
    dz /= l;
    const k = clamp(Math.round(CI[i]), 0, w - 1);
    const half = Math.hypot(top[o] - under[o], top[o + 1] - under[o + 1], top[o + 2] - under[o + 2]) * 0.5;
    const c0 = O.X[(v0 + q) * 4] / 128,
      s0 = O.X[(v0 + q) * 4 + 1] / 128;
    for (let s2 = 0; s2 < ns; s2++) {
      const tt = s2 / (ns - 1),
        id = O.add(M, s.rim(k, tt > 0.5 ? 1 : 0)),
        bul = Math.sin(tt * Math.PI) * half * 0.8;
      const x = mix(top[o], under[o], tt) + dx * bul,
        y = mix(top[o + 1], under[o + 1], tt) + dy * bul,
        z = mix(top[o + 2], under[o + 2], tt) + dz * bul;
      O.pos(id, x, y, z);
      O.anc(id, anc[o], anc[o + 1], anc[o + 2]);
      const sg = 1 - 2 * tt;
      let nx = dx + N2[o] * sg,
        ny = dy + N2[o + 1] * sg,
        nz = dz + N2[o + 2] * sg;
      const nl = Math.hypot(nx, ny, nz) || 1;
      O.nrm(id, nx / nl, ny / nl, nz / nl);
      O.light(id, c0 * (1 - 0.3 * tt), s0 * (1 - 0.3 * tt), maps, 0);
    }
  }
  for (let i = 0; i < nu; i++)
    for (let s2 = 0; s2 < ns - 1; s2++) {
      const a = v3 + i * ns + s2,
        bb = a + ns;
      tri(a, bb, bb + 1);
      tri(a, bb + 1, a + 1);
    }
}

export function buildSheets(ctx, parts, limbs, style) {
  const { M, col } = ctx,
    I = col.i,
    F = M.F;
  const { sheets, rest } = findSheets(col, parts);
  if (!sheets.length) return null;
  let total = 0;
  sheets.forEach((s, k) => {
    planSheet(ctx, s, k, style);
    s.area = 0;
    const t = s.t;
    for (let j = 0; j < t.rows - 1; j++)
      for (let i = 0; i < t.w - 1; i++)
        s.area +=
          triArea(F, t.at(i, j) * 8, t.at(i + 1, j) * 8, t.at(i + 1, j + 1) * 8) +
          triArea(F, t.at(i, j) * 8, t.at(i + 1, j + 1) * 8, t.at(i, j + 1) * 8);
    total += s.area;
    s.knobs = [];
  });
  if (total < 1e-4) return null;
  occlude(ctx, sheets);
  const loose = [];
  let knobTris = 0;
  if (limbs.length) {
    const list = [],
      ref = [],
      A = new Float64Array(9);
    for (const s of sheets) {
      const nu = clamp(Math.ceil(s.arc / 0.035), 6, 60),
        nv = clamp(Math.ceil(s.Lm / 0.035), 4, 24),
        FI = new Float64Array(nu + 1),
        KC = new Float64Array(nu + 1);
      for (let i = 0; i <= nu; i++) {
        const u = (i / nu) * s.arc;
        FI[i] = s.colAt(u);
        KC[i] = clamp(s.cut(u) / s.lenAt(FI[i]), 0, 0.45);
      }
      ref.push({ s, nu, nv, at: list.length >> 2 });
      for (let j = 0; j <= nv; j++)
        for (let i = 0; i <= nu; i++) {
          const f0 = j / nv,
            c = KC[i];
          s.sample(s.t, s.RT, FI[i], f0 * (1 - c * f0 * f0), A);
          list.push(A[0], A[1], A[2], list.length >> 2);
        }
    }
    const pts = new PtGrid(0.08, list);
    for (const L of limbs) {
      const r = pts.nearest(L.C[0], L.C[1], L.C[2], 2);
      if (r < 0 || !L.limb) {
        loose.push(L);
        continue;
      }
      const p = [list[r * 4], list[r * 4 + 1], list[r * 4 + 2]];
      if (Math.hypot(p[0] - L.C[0], p[1] - L.C[1], p[2] - L.C[2]) > 0.12) {
        loose.push(L);
        continue;
      }
      let q = 0;
      while (q + 1 < ref.length && ref[q + 1].at <= r) q++;
      const R = ref[q],
        e = r - R.at,
        i = e % (R.nu + 1),
        j = (e - i) / (R.nu + 1);
      R.s.knobs.push({
        L,
        u: i / R.nu,
        f: j / R.nv,
        p,
        key: h01(L.a, 3, 9),
        g: noise(L.C[0] * 7, L.C[1] * 7, L.C[2] * 7),
      });
      knobTris += L.tris;
    }
  }
  let fixed = 0;
  for (const p of rest) fixed += p.tris;
  for (const L of loose) fixed += L.tris;
  let est = 0;
  for (const s of sheets) est += (s.arc * s.Lm) / 1.15;
  const emit = (budget, lvl) => {
    const O = new Out(Math.min(budget + fixed, 200000) * 0.7);
    O.anchored = true;
    const keep = Math.min(1, (budget * (lvl === 0 ? 0.5 : 0.4)) / Math.max(1, knobTris));
    const e = Math.max(0.006, Math.sqrt((est * 2 * 1.4) / Math.max(100, budget - knobTris * keep)));
    const map = new Int32Array(M.n).fill(-1);
    for (const s of sheets) {
      emitSheet(ctx, O, s, e, lvl, style, s.knobs);
      for (const kn of s.knobs) {
        if (kn.key > keep) continue;
        const L = kn.L,
          v0 = O.nv;
        copyPart(O, M, I, L, map);
        const sc = clamp(1 + 0.7 * kn.g * ctx.strength, 0.55, 1.35) * (1 + 0.2 * (1 - keep)),
          wd = 1.15 + 0.5 * (1 - keep);
        for (let v = v0; v < O.nv; v++) {
          const f = v * 8,
            x = O.F[f] - L.C[0],
            y = O.F[f + 1] - L.C[1],
            z = O.F[f + 2] - L.C[2];
          O.F[f] = L.C[0] + x * wd + kn.d[0];
          O.F[f + 1] = L.C[1] + y * sc + kn.d[1];
          O.F[f + 2] = L.C[2] + z * wd + kn.d[2];
          const h = sat(Math.hypot(x, y, z) / Math.max(L.len, 0.01));
          O.light(
            v,
            clamp(kn.x[0] * mix(0.7, 1.15, h), 0.2, 1.8),
            clamp(kn.x[1] * mix(0.7, 1.15, h), 0.15, 1.8),
            0.6,
            0,
          );
        }
      }
    }
    for (const p of rest) copyPart(O, M, I, p, map);
    for (const L of loose) copyPart(O, M, I, L, map);
    return { O, e };
  };
  const B = Math.max(300, ctx.budget - fixed);
  const top = emit(B, 0),
    levels = [];
  let n = top.O.ni / 3,
    b = B,
    lvl = 1;
  while (n > col.tris * 1.5 && lvl <= 0) {
    b *= clamp((n * 0.5 - fixed) / Math.max(1, n - fixed), 0.25, 0.5);
    const L = emit(b, lvl),
      m = L.O.ni / 3;
    if (m > n * 0.8) break;
    levels.push(L.O.pack({ err: L.e * 0.35 }));
    n = m;
    lvl++;
    if (m < col.tris * 1.25) break;
  }
  return top.O.pack({ reduce: 'auto', levels });
}
