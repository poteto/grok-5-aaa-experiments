const GW = 14;
export const REC = 16,
  MAXP = 16000;
export const KIND = { sheet: 1, box: 2, round: 3, other: 4 };
const SOFT = new Set([20, 21, 22]);
const HARD = new Set([1, 2, 3, 4, 6, 7, 8, 16, 25]);
const LO = [-7.5, -0.5, -12],
  HI = [5, 4.5, 0.5];

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const hash = (x, y, z) => {
  let h =
    Math.imul(Math.round(x * 997), 73856093) ^
    Math.imul(Math.round(y * 991), 19349663) ^
    Math.imul(Math.round(z * 983), 83492791);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};

function axes(m) {
  const A = [
      [m[0], m[1], m[2]],
      [m[1], m[3], m[4]],
      [m[2], m[4], m[5]],
    ],
    V = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
  for (let s = 0; s < 12; s++) {
    let p = 0,
      q = 1;
    if (Math.abs(A[0][2]) > Math.abs(A[p][q])) q = 2;
    if (Math.abs(A[1][2]) > Math.abs(A[p][q])) {
      p = 1;
      q = 2;
    }
    if (Math.abs(A[p][q]) < 1e-14) break;
    const th = (A[q][q] - A[p][p]) / (2 * A[p][q]),
      t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)),
      c = 1 / Math.sqrt(t * t + 1),
      sn = t * c;
    for (let k = 0; k < 3; k++) {
      const a = A[k][p],
        b = A[k][q];
      A[k][p] = c * a - sn * b;
      A[k][q] = sn * a + c * b;
    }
    for (let k = 0; k < 3; k++) {
      const a = A[p][k],
        b = A[q][k];
      A[p][k] = c * a - sn * b;
      A[q][k] = sn * a + c * b;
    }
    for (let k = 0; k < 3; k++) {
      const a = V[k][p],
        b = V[k][q];
      V[k][p] = c * a - sn * b;
      V[k][q] = sn * a + c * b;
    }
  }
  return [0, 1, 2].sort((a, b) => A[b][b] - A[a][a]).map((i) => ({ v: nrm([V[0][i], V[1][i], V[2][i]]), w: A[i][i] }));
}

export function findPieces(D) {
  const { F, U, I } = D;
  const soft = [],
    hard = [];
  for (const ch of D.H.chunks) {
    if (ch.kind !== 0 || ch.far) continue;
    if (ch.o && ch.hi && [0, 1, 2].some((a) => ch.hi[a] < LO[a] || ch.o[a] > HI[a])) continue;
    for (let t = ch.i0; t < ch.i0 + ch.ni; t += 3) {
      const o = I[t] * GW,
        m = U[o + 6] >>> 24,
        s = SOFT.has(m);
      if (!s && !HARD.has(m)) continue;
      const x = F[o],
        y = F[o + 1],
        z = F[o + 2];
      if (x < LO[0] || x > HI[0] || y < LO[1] || y > HI[1] || z < LO[2] || z > HI[2]) continue;
      (s ? soft : hard).push(t);
    }
  }
  const par = new Int32Array(D.nv).fill(-1);
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  const join = (a, b) => {
    a = find(a);
    b = find(b);
    if (a !== b) par[b] = a;
  };
  const groups = (list, weld) => {
    const at = new Map();
    for (const t of list)
      for (let k = 0; k < 3; k++) {
        const v = I[t + k];
        if (par[v] >= 0) continue;
        par[v] = v;
        if (weld) {
          const o = v * GW;
          const key =
            (((Math.round((F[o] - LO[0]) * 1000) + 2000) * 10000 + Math.round(F[o + 1] * 1000) + 2000) * 20000 +
              Math.round((F[o + 2] - LO[2]) * 1000) +
              3000) *
              32 +
            ((U[o + 6] >>> 24) & 31);
          const w = at.get(key);
          if (w === undefined) at.set(key, v);
          else if (
            weld === 1 ||
            (Math.abs(F[w * GW + 4] - F[o + 4]) < 0.004 && Math.abs(F[w * GW + 5] - F[o + 5]) < 0.004)
          )
            join(w, v);
        }
      }
    for (const t of list) {
      join(I[t], I[t + 1]);
      join(I[t], I[t + 2]);
    }
    const G = new Map();
    for (const t of list) {
      const r = find(I[t]);
      let g = G.get(r);
      if (!g) G.set(r, (g = []));
      g.push(t);
    }
    return [...G.values()];
  };
  const rec = new Float32Array((MAXP + 1) * REC);
  let n = 0;
  const stats = { sheet: 0, box: 0, round: 0, other: 0 };
  const put = (tris, r, kind) => {
    if (n >= MAXP) return;
    n++;
    r[3] = KIND[kind];
    rec.set(r, n * REC);
    stats[kind]++;
    for (const t of tris) for (let k = 0; k < 3; k++) U[I[t + k] * GW + 13] = n;
  };
  for (const tris of groups(soft, 2)) {
    let u0 = 1e9,
      v0 = 1e9,
      u1 = -1e9,
      v1 = -1e9,
      A = 0,
      ua = 0,
      gu = 0,
      gv = 0,
      cx = 0,
      cy = 0,
      cz = 0,
      ny = 0;
    for (const t of tris) {
      const a = I[t] * GW,
        b = I[t + 1] * GW,
        c = I[t + 2] * GW;
      for (const o of [a, b, c]) {
        const u = F[o + 4],
          v = F[o + 5];
        if (u < u0) u0 = u;
        if (u > u1) u1 = u;
        if (v < v0) v0 = v;
        if (v > v1) v1 = v;
      }
      const e1 = [F[b] - F[a], F[b + 1] - F[a + 1], F[b + 2] - F[a + 2]],
        e2 = [F[c] - F[a], F[c + 1] - F[a + 1], F[c + 2] - F[a + 2]];
      const N = crs(e1, e2),
        l = Math.hypot(...N);
      if (l < 1e-10) continue;
      const s1 = F[b + 4] - F[a + 4],
        t1 = F[b + 5] - F[a + 5],
        s2 = F[c + 4] - F[a + 4],
        t2 = F[c + 5] - F[a + 5],
        det = s1 * t2 - s2 * t1;
      A += l / 2;
      ua += Math.abs(det) / 2;
      ny += Math.abs(N[1]) / 2;
      cx += F[a] * l;
      cy += F[a + 1] * l;
      cz += F[a + 2] * l;
      if (Math.abs(det) > 1e-10) {
        const T = [0, 1, 2].map((k) => (e1[k] * t2 - e2[k] * t1) / det),
          B = [0, 1, 2].map((k) => (e2[k] * s1 - e1[k] * s2) / det);
        gu += nrm(T)[1] * l;
        gv += nrm(B)[1] * l;
      }
    }
    const w = u1 - u0,
      h = v1 - v0;
    if (A < 0.004 || Math.min(w, h) < 0.04) continue;
    gu /= 2 * A;
    gv /= 2 * A;
    cx /= 2 * A;
    cy /= 2 * A;
    cz /= 2 * A;
    const fill = ua / (w * h);
    let up = 0;
    if (Math.max(Math.abs(gu), Math.abs(gv)) > 0.35)
      up = Math.abs(gu) > Math.abs(gv) ? (gu > 0 ? 1 : 2) : gv > 0 ? 3 : 4;
    const scale = Math.sqrt(A / Math.max(ua, 1e-9));
    put(
      tris,
      [cx, cy, cz, 0, u0, v0, w, h, up, fill, Math.min(4, Math.max(0.25, scale)), hash(cx, cy, cz), ny / A, A, 0, 0],
      'sheet',
    );
  }
  for (const tris of groups(hard, 1)) {
    if (tris.length < 2) continue;
    const C = [0, 0, 0, 0, 0, 0],
      P = [0, 0, 0, 0, 0, 0];
    let A = 0,
      mx = 0,
      my = 0,
      mz = 0;
    const nt = tris.length,
      TN = new Float32Array(nt * 4);
    for (let i = 0; i < nt; i++) {
      const t = tris[i],
        a = I[t] * GW,
        b = I[t + 1] * GW,
        c = I[t + 2] * GW;
      const ux = F[b] - F[a],
        uy = F[b + 1] - F[a + 1],
        uz = F[b + 2] - F[a + 2],
        vx = F[c] - F[a],
        vy = F[c + 1] - F[a + 1],
        vz = F[c + 2] - F[a + 2];
      let x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      const l = Math.hypot(x, y, z);
      if (l < 1e-11) continue;
      x /= l;
      y /= l;
      z /= l;
      const w = l / 2;
      TN[i * 4] = x;
      TN[i * 4 + 1] = y;
      TN[i * 4 + 2] = z;
      TN[i * 4 + 3] = w;
      C[0] += w * x * x;
      C[1] += w * x * y;
      C[2] += w * x * z;
      C[3] += w * y * y;
      C[4] += w * y * z;
      C[5] += w * z * z;
      A += w;
      mx += (w * (F[a] + F[b] + F[c])) / 3;
      my += (w * (F[a + 1] + F[b + 1] + F[c + 1])) / 3;
      mz += (w * (F[a + 2] + F[b + 2] + F[c + 2])) / 3;
    }
    if (A < 0.003) continue;
    mx /= A;
    my /= A;
    mz /= A;
    const step = Math.max(1, (nt / 400) | 0);
    for (let i = 0; i < nt; i += step) {
      const w = TN[i * 4 + 3];
      for (let k = 0; k < 3; k++) {
        const o = I[tris[i] + k] * GW,
          x = F[o] - mx,
          y = F[o + 1] - my,
          z = F[o + 2] - mz;
        P[0] += w * x * x;
        P[1] += w * x * y;
        P[2] += w * x * z;
        P[3] += w * y * y;
        P[4] += w * y * z;
        P[5] += w * z * z;
      }
    }
    const NA = axes(C),
      PA = axes(P);
    const fit = (X, Y) => {
      const Z = crs(X, Y),
        lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9],
        AX = [X, Y, Z];
      for (let i = 0; i < nt; i++)
        for (let k = 0; k < 3; k++) {
          const o = I[tris[i] + k] * GW,
            x = F[o] - mx,
            y = F[o + 1] - my,
            z = F[o + 2] - mz;
          for (let j = 0; j < 3; j++) {
            const d = x * AX[j][0] + y * AX[j][1] + z * AX[j][2];
            if (d < lo[j]) lo[j] = d;
            if (d > hi[j]) hi[j] = d;
          }
        }
      const c = [mx, my, mz];
      for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) c[k] += (AX[j][k] * (lo[j] + hi[j])) / 2;
      return { AX, c, e: [0, 1, 2].map((j) => (hi[j] - lo[j]) / 2) };
    };
    let X = NA[0].v,
      Y = NA[1].w > A * 0.04 ? NA[1].v : PA[0].v;
    Y = [0, 1, 2].map((k) => Y[k] - X[k] * dot(X, Y));
    if (Math.hypot(...Y) < 0.2) {
      Y = PA[1].v;
      Y = [0, 1, 2].map((k) => Y[k] - X[k] * dot(X, Y));
    }
    Y = nrm(Y);
    let B = fit(X, Y);
    let aligned = 0;
    for (let i = 0; i < nt; i++) {
      const N = [TN[i * 4], TN[i * 4 + 1], TN[i * 4 + 2]];
      if (Math.max(Math.abs(dot(N, B.AX[0])), Math.abs(dot(N, B.AX[1])), Math.abs(dot(N, B.AX[2]))) > 0.94)
        aligned += TN[i * 4 + 3];
    }
    aligned /= A;
    const ord = [0, 1, 2].sort((p, q) => B.e[q] - B.e[p]);
    let AX = ord.map((j) => B.AX[j]),
      e = ord.map((j) => B.e[j]);
    if (e[0] < 0.03) continue;
    const boxA = 4 * (e[0] * e[1] + e[1] * e[2] + e[0] * e[2]);
    const seed = hash(...B.c);
    let kind = 'other';
    if (aligned > 0.7 && A > boxA * 0.3) kind = 'box';
    else {
      const cands = [fit([0, 1, 0], [1, 0, 0])];
      for (let j = 0; j < 3; j++) {
        const q = [j, (j + 1) % 3, (j + 2) % 3];
        cands.push({ AX: q.map((i) => B.AX[i]), c: B.c, e: q.map((i) => B.e[i]) });
      }
      for (const R of cands) {
        const [ax, p, q] = R.AX,
          rx = R.e[1],
          rz = R.e[2],
          rr = Math.max(rx, rz);
        if (Math.abs(rx - rz) > 0.2 * rr || rr < 0.015 || (rr > 0.5 && R.e[0] < rr * 0.2)) continue;
        let side = 0,
          radial = 0;
        for (let i = 0; i < nt; i += step) {
          const w = TN[i * 4 + 3],
            N = [TN[i * 4], TN[i * 4 + 1], TN[i * 4 + 2]];
          if (Math.abs(dot(N, ax)) > 0.7) continue;
          side += w;
          const o = I[tris[i]] * GW,
            d = [F[o] - R.c[0], F[o + 1] - R.c[1], F[o + 2] - R.c[2]],
            dx = dot(d, p),
            dz = dot(d, q),
            nx = dot(N, p),
            nz = dot(N, q);
          if (Math.abs((dx * nx + dz * nz) / ((Math.hypot(dx, dz) || 1) * (Math.hypot(nx, nz) || 1))) > 0.9)
            radial += w;
        }
        if (side > 0 && radial > side * (aligned < 0.1 ? 0.4 : 0.6) && side * step > A * 0.1) {
          kind = 'round';
          B = R;
          AX = [ax, p, crs(ax, p)];
          e = [R.e[0], rr, rr];
          break;
        }
      }
      if (kind === 'other' && aligned > 0.55 && A > boxA * 0.3) kind = 'box';
    }
    if (kind !== 'round') {
      if (AX[2][1] < -0.3) AX[2] = AX[2].map((v) => -v);
      if (AX[1][1] < -0.3) AX[1] = AX[1].map((v) => -v);
      AX[0] = crs(AX[1], AX[2]);
    }
    put(tris, [...B.c, 0, ...AX[0], e[0], ...AX[1], e[1], e[2], seed, aligned, A], kind);
  }
  return { rec: rec.subarray(0, (n + 1) * REC), n, stats };
}
