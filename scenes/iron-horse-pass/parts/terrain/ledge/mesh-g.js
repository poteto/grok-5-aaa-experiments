import { Mesh, CH, clamp, sat, ss, mix, hash, blur, noise } from './kit.js';
import { makeLight } from './light.js';
import { fracture, FW } from './form-g-field.js';
import { carve, bank } from './form-g-slab.js';
const hyp = (x, y, z = 0) => Math.sqrt(x * x + y * y + z * z);
export function buildMesh(site, F, env) {
  const { nx, nz, N } = site,
    O = env.opt || {},
    t0 = performance.now();
  const sm = blur(F.gTalus, nx, nz, 2, 2),
    base = new Float32Array(N);
  for (let k = 0; k < N; k++) base[k] = mix(sm[k], F.gTalus[k], Math.max(F.gHold[k], 1 - ss(0.3, 0.8, F.gIn[k])));
  const dc = 8,
    dw = Math.ceil((nx * site.cell) / dc) + 1,
    dh = Math.ceil((nz * site.cell) / dc) + 1,
    det = new Float32Array(dw * dh);
  const fine = O.fine || 0.7,
    coarse = O.coarse || 1.6;
  for (let j = 0; j < dh; j++)
    for (let i = 0; i < dw; i++) {
      const x = site.x0 + i * dc,
        z = site.z0 + j * dc,
        k = site.k(x, z);
      if (F.gIn[k] < 0.05) {
        det[j * dw + i] = coarse;
        continue;
      }
      const px = env.px ? Math.max(env.px(x, base[k], z, 12), env.px(x, base[k] + 10, z, 12)) : 10;
      det[j * dw + i] = clamp(10 / Math.max(px, 1), fine, coarse);
    }
  const Lof = (x, y, z) =>
    det[clamp(Math.round((z - site.z0) / dc), 0, dh - 1) * dw + clamp(Math.round((x - site.x0) / dc), 0, dw - 1)];
  const mask = F.gIn;
  const X = { site, F: F.gKeep ? { ...F, ...F.gKeep } : F, base };
  const S = skin(site, base, mask, 2, fine, Lof);
  if (!S.nt) return new Mesh(16).done();
  const t1 = performance.now();
  shape(X, S);
  const t2 = performance.now();
  const top = new Float32Array(N).fill(-1e9);
  rasterTop(site, S, top);
  let seat = null;
  if (F.gSlab) {
    seat = top.slice();
    bank(site, X.F, S);
    top.fill(-1e9);
    rasterTop(site, S, top);
  }
  const LH = new Float32Array(N);
  for (let k = 0; k < N; k++) LH[k] = top[k] > -1e8 ? top[k] : F.H[k];
  const Lt = makeLight(site, LH, site.sun);
  const M = new Mesh(1 << 17);
  const rep = emit(X, S, M, Lt);
  const ib2 = O.nofar ? null : coarsen(S, rep, 1.8);
  return {
    ...M.done(),
    ib2,
    top,
    seat,
    stats: { skin: (t1 - t0) | 0, shape: (t2 - t1) | 0, emit: (performance.now() - t2) | 0, facets: S.nf },
  };
}
function rasterTop(site, S, top) {
  const { P, I } = S,
    { nx, nz, x0, z0, cell } = site,
    inv = 1 / cell;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ax = (P[a] - x0) * inv,
      az = (P[a + 2] - z0) * inv,
      bx = (P[b] - x0) * inv,
      bz = (P[b + 2] - z0) * inv,
      cx = (P[c] - x0) * inv,
      cz = (P[c + 2] - z0) * inv;
    const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 1e-3)),
      i1 = Math.min(nx - 1, Math.floor(Math.max(ax, bx, cx) + 1e-3)),
      j0 = Math.max(0, Math.ceil(Math.min(az, bz, cz) - 1e-3)),
      j1 = Math.min(nz - 1, Math.floor(Math.max(az, bz, cz) + 1e-3));
    if (i0 > i1 || j0 > j1) continue;
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(det) < 1e-9) continue;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const w0 = ((bz - cz) * (i - cx) + (cx - bx) * (j - cz)) / det,
          w1 = ((cz - az) * (i - cx) + (ax - cx) * (j - cz)) / det,
          w2 = 1 - w0 - w1;
        if (w0 < -2e-3 || w1 < -2e-3 || w2 < -2e-3) continue;
        const y = w0 * P[a + 1] + w1 * P[b + 1] + w2 * P[c + 1],
          k = j * nx + i;
        if (y > top[k]) top[k] = y;
      }
  }
}
function skin(site, H, mask, g, L, Lof) {
  const { nx, nz, cell } = site,
    st = Math.max(1, Math.round(g / cell)),
    gx = Math.floor((nx - 1) / st),
    gz = Math.floor((nz - 1) / st);
  let P = [],
    I = [];
  const id = new Int32Array((gx + 1) * (gz + 1)).fill(-1);
  const vert = (i, j) => {
    const c = j * (gx + 1) + i;
    if (id[c] < 0) {
      id[c] = P.length / 3;
      P.push(site.X(i * st), H[j * st * nx + i * st], site.Z(j * st));
    }
    return id[c];
  };
  for (let j = 0; j < gz; j++)
    for (let i = 0; i < gx; i++) {
      const k = j * st * nx + i * st;
      if (Math.max(mask[k], mask[k + st], mask[k + st * nx], mask[k + st * nx + st]) < 0.35) continue;
      const a = vert(i, j),
        b = vert(i + 1, j),
        c = vert(i, j + 1),
        d = vert(i + 1, j + 1);
      if (Math.abs(P[a * 3 + 1] - P[d * 3 + 1]) < Math.abs(P[b * 3 + 1] - P[c * 3 + 1])) I.push(a, d, b, a, c, d);
      else I.push(a, c, b, b, c, d);
    }
  for (let round = 0; round < 7; round++) {
    const mid = new Map(),
      nv = P.length / 3,
      out = [];
    let any = false;
    const lim = new Float32Array(nv);
    for (let v = 0; v < nv; v++) lim[v] = Lof ? Lof(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]) : L;
    const sp = (a, b) => {
      const dx = P[a * 3] - P[b * 3],
        dy = P[a * 3 + 1] - P[b * 3 + 1],
        dz = P[a * 3 + 2] - P[b * 3 + 2],
        l = Math.min(lim[a], lim[b]);
      if (dx * dx + dy * dy + dz * dz < l * l * 1.9) return -1;
      const key = a < b ? a * 4194304 + b : b * 4194304 + a;
      let m = mid.get(key);
      if (m === undefined) {
        m = P.length / 3;
        const x = (P[a * 3] + P[b * 3]) / 2,
          z = (P[a * 3 + 2] + P[b * 3 + 2]) / 2;
        P.push(x, site.at(H, x, z), z);
        mid.set(key, m);
        any = true;
      }
      return m;
    };
    for (let t = 0; t < I.length; t += 3) {
      let a = I[t],
        b = I[t + 1],
        c = I[t + 2],
        ab = sp(a, b),
        bc = sp(b, c),
        ca = sp(c, a);
      const n = (ab >= 0) + (bc >= 0) + (ca >= 0);
      if (n === 0) {
        out.push(a, b, c);
        continue;
      }
      if (n === 3) {
        out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
        continue;
      }
      while (n === 1 ? ab < 0 : ab < 0 || bc < 0) {
        const t0 = a;
        a = b;
        b = c;
        c = t0;
        const m0 = ab;
        ab = bc;
        bc = ca;
        ca = m0;
      }
      if (n === 1) out.push(a, ab, c, ab, b, c);
      else out.push(ab, b, bc, a, ab, bc, a, bc, c);
    }
    I = out;
    if (!any) break;
  }
  return { P: Float32Array.from(P), I: Int32Array.from(I), np: P.length / 3, nt: I.length / 3, vs: L };
}
const nxt = (i) => (i % 3 === 2 ? i - 2 : i + 1);
function topo(S) {
  const { I, np } = S,
    cnt = new Int32Array(np + 1);
  for (let i = 0; i < I.length; i++) cnt[I[i] + 1]++;
  for (let i = 0; i < np; i++) cnt[i + 1] += cnt[i];
  const adj = new Int32Array(I.length),
    fill = cnt.slice(0, np);
  for (let i = 0; i < I.length; i++) adj[fill[I[i]]++] = i;
  const rim = new Uint8Array(np);
  for (let i = 0; i < I.length; i++) {
    const a = I[i],
      b = I[nxt(i)];
    if (rim[a] && rim[b]) continue;
    let tw = false;
    for (let e = cnt[b]; e < cnt[b + 1]; e++)
      if (I[nxt(adj[e])] === a) {
        tw = true;
        break;
      }
    if (!tw) rim[a] = rim[b] = 1;
  }
  const nb = new Int32Array(I.length);
  for (let e = 0; e < I.length; e++) nb[e] = I[nxt(adj[e])] * 3;
  Object.assign(S, { cnt, adj, rim, nb });
}
function faceN(P, I, unit = true) {
  const FN = new Float32Array(I.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3,
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    let x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    if (unit) {
      const l = Math.sqrt(x * x + y * y + z * z) || 1;
      x /= l;
      y /= l;
      z /= l;
    }
    FN[t] = x;
    FN[t + 1] = y;
    FN[t + 2] = z;
  }
  return FN;
}
const unit = (A) => {
  for (let o = 0; o < A.length; o += 3) {
    const l = Math.sqrt(A[o] * A[o] + A[o + 1] * A[o + 1] + A[o + 2] * A[o + 2]) || 1;
    A[o] /= l;
    A[o + 1] /= l;
    A[o + 2] /= l;
  }
  return A;
};
function vertN(S) {
  const FN = faceN(S.P, S.I, false),
    D = new Float32Array(S.np * 3);
  for (let i = 0; i < S.I.length; i++) {
    const v = S.I[i] * 3,
      t = i - (i % 3);
    D[v] += FN[t];
    D[v + 1] += FN[t + 1];
    D[v + 2] += FN[t + 2];
  }
  return unit(D);
}
function smooth(S, A, it, lam = 1, lock) {
  const { np, cnt, nb } = S,
    B = new Float32Array(A.length);
  for (let r = 0; r < it; r++) {
    for (let v = 0; v < np; v++) {
      const e0 = cnt[v],
        e1 = cnt[v + 1],
        o = v * 3,
        w = lock ? lam * (1 - lock[v]) : lam;
      if (e0 === e1 || w <= 0) {
        B[o] = A[o];
        B[o + 1] = A[o + 1];
        B[o + 2] = A[o + 2];
        continue;
      }
      let x = 0,
        y = 0,
        z = 0;
      for (let e = e0; e < e1; e++) {
        const u = nb[e];
        x += A[u];
        y += A[u + 1];
        z += A[u + 2];
      }
      const f = 1 / (e1 - e0);
      B[o] = A[o] + (x * f - A[o]) * w;
      B[o + 1] = A[o + 1] + (y * f - A[o + 1]) * w;
      B[o + 2] = A[o + 2] + (z * f - A[o + 2]) * w;
    }
    A.set(B);
  }
  return A;
}
function shape(X, S) {
  const { site, F } = X,
    { I, np, P } = S;
  topo(S);
  const { cnt, adj, rim } = S;
  const lock = new Float32Array(np),
    K = new Int32Array(np);
  for (let v = 0; v < np; v++) {
    K[v] = site.k(P[v * 3], P[v * 3 + 2]);
    lock[v] = rim[v] ? 1 : F.gHold[K[v]] * 0.8;
  }
  smooth(S, P, 4, 0.6, lock);
  const N0 = vertN(S),
    D = Float32Array.from(N0);
  const G = 5,
    acc = new Map(),
    key = (i, j, k) => i + 512 + (j + 512) * 1024 + (k + 512) * 1048576;
  const cellOf = new Int32Array(np * 3);
  for (let v = 0; v < np; v++) {
    const i = Math.floor(P[v * 3] / G),
      j = Math.floor(P[v * 3 + 1] / G),
      k = Math.floor(P[v * 3 + 2] / G);
    cellOf[v * 3] = i;
    cellOf[v * 3 + 1] = j;
    cellOf[v * 3 + 2] = k;
    const q = key(i, j, k);
    let a = acc.get(q);
    if (!a) acc.set(q, (a = [0, 0, 0, i, j, k, 0, 0, 0]));
    a[0] += N0[v * 3];
    a[1] += N0[v * 3 + 1];
    a[2] += N0[v * 3 + 2];
  }
  for (const a of acc.values())
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const b = acc.get(key(a[3] + i, a[4] + j, a[5] + k));
          if (b) {
            const w = 1 / (1 + i * i + j * j + k * k);
            a[6] += b[0] * w;
            a[7] += b[1] * w;
            a[8] += b[2] * w;
          }
        }
  for (let v = 0; v < np; v++) {
    const a = acc.get(key(cellOf[v * 3], cellOf[v * 3 + 1], cellOf[v * 3 + 2])),
      l = hyp(a[6], a[7], a[8]) || 1,
      o = v * 3;
    for (let c = 0; c < 3; c++) D[o + c] = mix(N0[o + c], a[6 + c] / l, 0.75);
  }
  smooth(S, D, 5, 1);
  unit(D);
  const rd = new Float32Array(np).fill(99);
  for (let v = 0; v < np; v++) if (rim[v]) rd[v] = 0;
  for (let r = 0; r < 6; r++)
    for (let ii = 0; ii < I.length; ii++) {
      const i = r & 1 ? I.length - 1 - ii : ii,
        a = I[i],
        b = I[nxt(i)];
      if (rd[a] > 8 && rd[b] > 8) continue;
      const l = hyp(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
      if (rd[a] + l < rd[b]) rd[b] = rd[a] + l;
      else if (rd[b] + l < rd[a]) rd[a] = rd[b] + l;
    }
  const limO = new Float32Array(np),
    limI = new Float32Array(np),
    skip = new Uint8Array(np),
    tal = new Float32Array(np);
  for (let v = 0; v < np; v++) {
    const o = v * 3,
      x = P[o],
      y = P[o + 1],
      z = P[o + 2],
      k = K[v];
    const amp = site.at(F.gAmp, x, z),
      hold = site.at(F.gHold, x, z),
      pad = site.at(F.gPad, x, z);
    const sc = site.at(F.scree, x, z);
    tal[v] = sc;
    const E = site.at(site.E, x, z),
      above = y - site.WY[k];
    const edge = ss(0.5, 7, rd[v] + (E < 3 ? 4 : 0)) * (rim[v] ? 0 : 1);
    const wall = 1 - ss(0.35, 0.7, D[o + 1]);
    const hd = hold * (1 - wall * ss(2, 8, site.at(site.H4, x - D[o] * 4, z - D[o + 2] * 4) - y));
    const a =
      mix(Math.max(amp, 3.5 * wall * ss(0.5, 1, site.Allow[k])) * 1.3, 0.5, ss(0.2, 0.8, hd)) *
      edge *
      (1 - ss(0.2, 0.7, sc));
    let out = a * mix(mix(0.05, 0.3, ss(8, 24, above)), 1, ss(1, 8, E)),
      inn = a * (hd > 0.5 ? 1 : 1.35);
    const lp = site.Lap ? site.Lap[k] : 0;
    if (lp > 0) {
      inn *= 1 - 0.75 * lp;
      out = Math.min(out, mix(out, 3, lp));
    }
    inn *= ss(-2, 2, above + 20 * ss(15, 30, E));
    out = Math.min(out, Math.max(0.5, site.Rail[k] - 3.5 - y));
    limO[v] = out;
    limI[v] = inn;
    if (sc > 0.75) skip[v] = 1;
  }
  {
    const L3 = new Float32Array(np * 3);
    for (let v = 0; v < np; v++) {
      L3[v * 3] = limO[v];
      L3[v * 3 + 1] = limI[v];
    }
    smooth(S, L3, 4, 1);
    for (let v = 0; v < np; v++) {
      const pd = 1 - ss(0.3, 0.9, site.at(F.gPad, P[v * 3], P[v * 3 + 2])) * 0.85,
        e = rim[v] ? 0 : pd;
      limO[v] = Math.min(L3[v * 3], limO[v] * 1.3 + 0.1) * e;
      limI[v] = Math.min(L3[v * 3 + 1], limI[v] * 1.3 + 0.1) * e;
    }
  }
  S.tal = tal;
  S.D = D;
  const R = carve(site, F, S, fracture(site, F, P, D, np, limO, limI, skip), FW),
    { fac, T, FT } = R;
  const J2 = new Array(np).fill(null),
    Mv = new Float32Array(np * 3),
    W = new Float32Array(np),
    J1 = new Array(np).fill(null),
    JC = new Map();
  for (let i = 0; i < I.length; i++) {
    const a = I[i],
      b = I[nxt(i)];
    if (fac[a] === fac[b] || fac[a] < 0 || fac[b] < 0 || rim[a] || rim[b]) continue;
    const jk = fac[a] < fac[b] ? fac[a] * 65536 + fac[b] : fac[b] * 65536 + fac[a];
    let j = JC.get(jk);
    if (j === undefined) JC.set(jk, (j = R.joint(fac[a], fac[b], a, b)));
    if (!j) continue;
    const gap = Math.abs(T[a] - T[b]);
    if (!J1[a] || gap > W[a]) {
      if (J1[a] && J1[a] !== j) J2[a] = J1[a];
      J1[a] = j;
      W[a] = gap + 1e-3;
    } else if (J1[a] !== j) J2[a] = j;
  }
  for (let v = 0; v < np; v++) {
    if (!J1[v]) continue;
    const o = v * 3;
    let x = P[o],
      y = P[o + 1],
      z = P[o + 2];
    for (let it = J2[v] ? 0 : 5; it < 6; it++) {
      const j = it & 1 ? J1[v] : J2[v];
      const n = j.n,
        s = R.dist(n, j.d, x, y, z),
        s0 = R.dist(n, j.d, P[o], P[o + 1], P[o + 2]),
        dn = n[0] * D[o] + n[1] * D[o + 1] + n[2] * D[o + 2];
      const tx = n[0] - D[o] * dn,
        ty = n[1] - D[o + 1] * dn,
        tz = n[2] - D[o + 2] * dn,
        tl = tx * tx + ty * ty + tz * tz;
      if (tl < 0.15) continue;
      const gp = 0.08 + 0.1 * Math.min(W[v], 3),
        m = clamp(((s0 < 0 ? -gp : gp) - s) / tl, -1.6, 1.6);
      x += tx * m;
      y += ty * m;
      z += tz * m;
    }
    Mv[o] = x - P[o];
    Mv[o + 1] = y - P[o + 1];
    Mv[o + 2] = z - P[o + 2];
    W[v] = 1;
  }
  for (let v = 0; v < np; v++) {
    const o = v * 3;
    if (W[v] > 0) {
      const f = 1 / W[v];
      for (let c = 0; c < 3; c++) P[o + c] += Mv[o + c] * f;
      T[v] = R.at(v, P[o], P[o + 1], P[o + 2]);
    }
    let t = T[v];
    if (site.Lap && !rim[v]) t += 0.9 * site.Lap[K[v]] * ss(0.5, 4, rd[v]);
    P[o] += D[o] * t;
    P[o + 1] += D[o + 1] * t - 0.8 * (1 - ss(0, 2.5, rd[v]));
    P[o + 2] += D[o + 2] * t;
  }
  Object.assign(S, { D, fac, T, FT, nf: R.nf, tal, K });
}
function emit(X, S, M, Lt) {
  const { site, F } = X,
    { P, I, D, fac, T, FT, tal, np, nt, cnt, adj, K } = S;
  const FN = faceN(P, I),
    out = new Int32Array(I.length).fill(-1),
    own = new Int32Array(nt),
    rep = new Int32Array(np);
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3],
      b = I[t * 3 + 1],
      c = I[t * 3 + 2];
    let f =
      fac[a] === fac[b] || fac[a] === fac[c]
        ? fac[a]
        : fac[b] === fac[c]
          ? fac[b]
          : fac[T[a] > T[b] ? (T[a] > T[c] ? a : c) : T[b] > T[c] ? b : c];
    if (fac[a] !== fac[b] || fac[a] !== fac[c]) {
      let m = a;
      if (T[b] > T[m]) m = b;
      if (T[c] > T[m]) m = c;
      if (fac[m] >= 0 && (f < 0 || Math.abs(T[m] - Math.min(T[a], T[b], T[c])) > 0.4)) f = fac[m];
    }
    own[t] = f;
  }
  const Ts = new Float32Array(np * 3);
  for (let v = 0; v < np; v++) Ts[v * 3] = T[v];
  smooth(S, Ts, 5, 1);
  for (let v = 0; v < np; v++) {
    const e0 = cnt[v],
      e1 = cnt[v + 1];
    if (e0 === e1) continue;
    const x = P[v * 3],
      y = P[v * 3 + 1],
      z = P[v * 3 + 2],
      k = K[v],
      dx = D[v * 3],
      dy = D[v * 3 + 1],
      dz = D[v * 3 + 2];
    let cv = 0;
    for (let e = e0; e < e1; e++) {
      const o = I[nxt(adj[e])] * 3,
        ex = P[o] - x,
        ey = P[o + 1] - y,
        ez = P[o + 2] - z;
      cv -= (ex * dx + ey * dy + ez * dz) / (hyp(ex, ey, ez) + 0.2);
    }
    cv /= e1 - e0;
    const cav = Ts[v * 3] - T[v],
      wet = (1 - ss(0.5, 4, y - site.WY[k])) * (1 - ss(4, 14, site.E[k])),
      col = F.gCol[k],
      hold = F.gHold[k];
    let first = -1;
    for (let e = e0; e < e1; e++) {
      if (out[adj[e]] >= 0) continue;
      const t = (adj[e] / 3) | 0,
        f = own[t],
        ax = FN[t * 3],
        ay = FN[t * 3 + 1],
        az = FN[t * 3 + 2],
        soft = f < 0,
        thr = soft ? 0.3 : 0.8;
      let nx = 0,
        ny = 0,
        nz = 0;
      for (let g = e0; g < e1; g++) {
        const r = (adj[g] / 3) | 0;
        if (own[r] === f && ax * FN[r * 3] + ay * FN[r * 3 + 1] + az * FN[r * 3 + 2] > thr) {
          nx += FN[r * 3];
          ny += FN[r * 3 + 1];
          nz += FN[r * 3 + 2];
        }
      }
      let l = hyp(nx, ny, nz);
      if (l < 1e-6) {
        nx = dx;
        ny = dy;
        nz = dz;
        l = 1;
      }
      nx /= l;
      ny /= l;
      nz /= l;
      const o = f * FW;
      if (!soft)
        for (let s = 0; s < (FT[o + 8] ? 8 : 4); s += 4) {
          if (nx * FT[o + s] + ny * FT[o + s + 1] + nz * FT[o + s + 2] > 0.94) {
            nx = mix(nx, FT[o + s], 0.5);
            ny = mix(ny, FT[o + s + 1], 0.5);
            nz = mix(nz, FT[o + s + 2], 0.5);
            l = hyp(nx, ny, nz);
            nx /= l;
            ny /= l;
            nz /= l;
            break;
          }
        }
      const id = M.v(x, y, z, nx, ny, nz),
        w = id * 32;
      if (first < 0) {
        Lt.fill(M, id, x, y, z, dx, dy, dz);
        first = id;
        rep[v] = id;
        const deep = sat(cav / 2.5) * 0.65 + sat(-T[v] / 6) * 0.25;
        M.U[w + 20] *= clamp(1 - deep - 0.3 * sat(-cv * 3), 0.12, 1);
        M.U[w + 21] *= 1 - 0.45 * sat(deep);
      } else for (let c = 16; c < 24; c++) M.U[w + c] = M.U[first * 32 + c];
      if (ny < 0) M.U[w + 21] *= 1 + 0.5 * ny;
      const fr = soft ? F.fresh[k] : FT[o + 11];
      const tf =
        ss(0.62, 0.82, ny) * ss(0.05, 0.4, col + 0.3 * sat(cav) - 0.8 * hold - fr + 0.5 * (1 - ss(0.4, 0.9, F.gIn[k])));
      M.set(id, CH.fresh, fr);
      M.set(id, CH.dmg, soft ? 0.5 : f >= S.nf0 || !FT[o + 12] ? FT[o + 12] : Math.max(0.1, FT[o + 12]));
      M.set(id, CH.turf, soft ? tf * 0.5 * (1 - fr) : tf);
      M.set(id, CH.scree, soft ? 1 : tal[v]);
      M.set(id, CH.flow, soft ? F.flow[k] : Math.max(FT[o + 13], sat(cav / 3) * 0.6));
      M.set(id, CH.id, soft ? F.id[k] : FT[o + 9]);
      M.set(id, CH.tone, soft ? 0.5 : FT[o + 10]);
      M.set(id, CH.wet, wet);
      M.edge(id, soft ? 0 : clamp(cv * 4 - cav * 0.3, -1, 1));
      out[adj[e]] = id;
      for (let g = e + 1; g < e1; g++) {
        const r = (adj[g] / 3) | 0;
        if (out[adj[g]] < 0 && own[r] === f && ax * FN[r * 3] + ay * FN[r * 3 + 1] + az * FN[r * 3 + 2] > thr)
          out[adj[g]] = id;
      }
    }
  }
  for (let i = 0; i < I.length; i += 3) M.tri(out[i], out[i + 1], out[i + 2]);
  return rep;
}
function coarsen(S, rep, g) {
  const { P, I, np, fac, rim } = S,
    map = new Map(),
    to = new Int32Array(np);
  for (let v = 0; v < np; v++) {
    if (rim[v]) {
      to[v] = v;
      continue;
    }
    const key =
      ((Math.floor(P[v * 3] / g) + 256) * 512 + Math.floor(P[v * 3 + 1] / g) + 256) * 512 +
      Math.floor(P[v * 3 + 2] / g) +
      256;
    let m = map.get(key);
    if (m === undefined) map.set(key, (m = v));
    to[v] = m;
  }
  const o = new Uint32Array(I.length);
  let n = 0;
  for (let i = 0; i < I.length; i += 3) {
    const a = to[I[i]],
      b = to[I[i + 1]],
      c = to[I[i + 2]];
    if (a !== b && b !== c && a !== c) {
      o[n++] = rep[a];
      o[n++] = rep[b];
      o[n++] = rep[c];
    }
  }
  return o.slice(0, n);
}
