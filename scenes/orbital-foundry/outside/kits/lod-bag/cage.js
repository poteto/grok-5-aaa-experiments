//
//
import { clamp } from './math.js';

const kindOf = (p) => (p.user && (p.user[0] >>> 0) >>> 24 === 61 ? p.user[0] & 15 : -1);
const vrOf = (p) => (p.user ? (p.user[0] >>> 4) & 7 : 0);

export function trisOf(model) {
  const M = model.mesh,
    nT = M.indices.length / 3,
    own = new Int32Array(nT).fill(-1),
    byId = new Map(model.parts.map((p, i) => [p.id ?? i, i]));
  model.parts.forEach((p, i) => {
    if (p.count > 0 && p.start != null)
      own.fill(i, Math.floor(p.start / 3), Math.min(nT, Math.floor((p.start + p.count) / 3)));
  });
  const per = model.parts.map(() => []);
  for (let t = 0; t < nT; t++) {
    let o = own[t];
    if (o < 0) o = byId.get(M.partIds ? M.partIds[M.indices[t * 3]] : 0) ?? 0;
    own[t] = o;
    per[o].push(M.indices[t * 3], M.indices[t * 3 + 1], M.indices[t * 3 + 2]);
  }
  return per.map((a) => Uint32Array.from(a));
}
const vertsOf = (I) => {
  const s = new Set(I);
  return Int32Array.from([...s].sort((a, b) => a - b));
};

/*                                              */
export function pieces(I, nv) {
  const par = new Int32Array(nv).fill(-1);
  const f = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  for (const v of I) par[v] = v;
  for (let t = 0; t < I.length; t += 3) {
    const a = f(I[t]),
      b = f(I[t + 1]),
      c = f(I[t + 2]);
    par[b] = a;
    par[f(c)] = a;
  }
  const map = new Map();
  for (let t = 0; t < I.length; t += 3) {
    const r = f(I[t]);
    let L = map.get(r);
    if (!L) map.set(r, (L = []));
    L.push(I[t], I[t + 1], I[t + 2]);
  }
  return [...map.values()].map((L) => {
    const T = Uint32Array.from(L);
    return { I: T, V: vertsOf(T) };
  });
}

export function readCage(model) {
  const M = model.mesh,
    P = M.positions,
    U = M.uvs,
    nv = P.length / 3;
  if (!U || !M.normals) return null;
  const per = trisOf(model);
  const ctr = [0, 0, 0];
  //
  let shell = model.parts
    .map((p, i) => i)
    .filter(
      (i) =>
        per[i].length && kindOf(model.parts[i]) === 11 && vrOf(model.parts[i]) < 4 && !(model.parts[i].extra?.[3] > 0),
    );
  if (shell.length !== 6)
    shell = model.parts
      .map((p, i) => i)
      .filter((i) => per[i].length && /stow[+-][xyz]$/.test(model.parts[i].name || ''));
  if (shell.length !== 6) return null;
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const i of shell)
    for (const v of per[i])
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], P[v * 3 + k]);
        hi[k] = Math.max(hi[k], P[v * 3 + k]);
      }
  for (let k = 0; k < 3; k++) ctr[k] = (lo[k] + hi[k]) / 2;
  if (Math.hypot(...ctr) < 0.05) ctr.fill(0);
  const faces = [],
    c = [0, 0, 0];
  for (const pi of shell) {
    const V = vertsOf(per[pi]),
      m = [0, 0, 0],
      mu = [0, 0];
    let hu = 0,
      hv = 0;
    for (const v of V) {
      for (let k = 0; k < 3; k++) m[k] += (P[v * 3 + k] - ctr[k]) / V.length;
      mu[0] += U[v * 2] / V.length;
      mu[1] += U[v * 2 + 1] / V.length;
      hu = Math.max(hu, Math.abs(U[v * 2]));
      hv = Math.max(hv, Math.abs(U[v * 2 + 1]));
    }
    const e = model.parts[pi].extra;
    if (e && Math.abs(e[0] - hu) < 0.01 && Math.abs(e[1] - hv) < 0.01) {
      hu = e[0];
      hv = e[1];
    }
    const cu = [0, 0, 0],
      cv = [0, 0, 0];
    for (const v of V)
      for (let k = 0; k < 3; k++) {
        const d = P[v * 3 + k] - ctr[k] - m[k];
        cu[k] += d * (U[v * 2] - mu[0]);
        cv[k] += d * (U[v * 2 + 1] - mu[1]);
      }
    const big = (A, not = -1) => {
      let b = -1;
      for (let k = 0; k < 3; k++) if (k !== not && (b < 0 || Math.abs(A[k]) > Math.abs(A[b]))) b = k;
      return b;
    };
    const u = big(cu),
      v = big(cv, u),
      a = 3 - u - v;
    if (!(hu > 0.02 && hv > 0.02)) return null;
    faces.push({
      pi,
      V,
      I: per[pi],
      a,
      s: Math.sign(m[a]) || 1,
      u,
      us: Math.sign(cu[u]) || 1,
      v,
      vs: Math.sign(cv[v]) || 1,
      hu,
      hv,
    });
    c[u] = Math.max(c[u], hu);
    c[v] = Math.max(c[v], hv);
  }
  const byKey = [];
  for (const f of faces) {
    f.key = f.a * 2 + (f.s < 0 ? 1 : 0);
    if (byKey[f.key]) return null;
    byKey[f.key] = f;
  }
  if (!c.every((x) => x > 0.02)) return null;
  const Q = new Float32Array(nv * 3),
    faceOfV = new Int8Array(nv).fill(-1);
  for (const f of faces)
    for (const v of f.V) {
      Q[v * 3 + f.a] = f.s * c[f.a];
      Q[v * 3 + f.u] = f.us * U[v * 2];
      Q[v * 3 + f.v] = f.vs * U[v * 2 + 1];
      faceOfV[v] = f.key;
    }
  //
  const others = [];
  model.parts.forEach((p, pi) => {
    if (shell.includes(pi) || !per[pi].length) return;
    const k = kindOf(p),
      nm = p.name || '';
    let role = 'fixed';
    if (/handle|grip|loop|strap-free/i.test(nm)) role = 'free';
    else if (k === 4 || /zip/i.test(nm)) role = 'zip';
    else if (k === 12 || k === 1 || /web|strap|trim|band/i.test(nm)) role = 'web';
    else if (k === 2 || /label|card|patch/i.test(nm)) role = 'label';
    others.push({ pi, role, kind: k, name: nm, I: per[pi], half: p.extra?.[0] || 0 });
  });
  return { model, M, nv, c, ctr, faces, byKey, Q, faceOfV, others, per };
}

/*                                                                                         */
export function projector(G, locator) {
  const I = [];
  for (const f of G.faces) for (const v of f.I) I.push(v);
  const T = Uint32Array.from(I),
    P = G.M.positions,
    find = locator(P, T),
    o = { tri: -1, b: [0, 0, 0], d: 0 };
  return (x, y, z) => {
    find(x, y, z, o);
    const t = Math.max(0, o.tri) * 3,
      a = T[t],
      b = T[t + 1],
      c = T[t + 2],
      [wa, wb, wc] = o.b;
    const q = [0, 0, 0],
      p = [0, 0, 0],
      n = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      q[k] = clamp(G.Q[a * 3 + k] * wa + G.Q[b * 3 + k] * wb + G.Q[c * 3 + k] * wc, -G.c[k], G.c[k]);
      p[k] = P[a * 3 + k] * wa + P[b * 3 + k] * wb + P[c * 3 + k] * wc;
      n[k] = G.M.normals[a * 3 + k] * wa + G.M.normals[b * 3 + k] * wb + G.M.normals[c * 3 + k] * wc;
    }
    const f = G.byKey[G.faceOfV[a]];
    q[f.a] = f.s * G.c[f.a];
    const l = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) n[k] /= l;
    return {
      q,
      p,
      n,
      f,
      lift: (x - p[0]) * n[0] + (y - p[1]) * n[1] + (z - p[2]) * n[2],
      d: o.d,
      tri: [a, b, c],
      w: [wa, wb, wc],
    };
  };
}

/*                                                                       */
export function ribbonGrid(G, pc, zip) {
  const U = G.M.uvs,
    V = pc.V,
    n = V.length;
  const across = (v) => (zip ? U[v * 2 + 1] : U[v * 2]),
    alongV = (v) => (zip ? U[v * 2] : U[v * 2 + 1]);
  if (V[n - 1] - V[0] !== n - 1) return null;
  let cols = 1;
  while (cols < n && Math.abs(alongV(V[cols]) - alongV(V[0])) < 1e-6) cols++;
  if (cols < 3 || cols > 40 || n % cols || n / cols < 3) return null;
  const rows = n / cols;
  for (let j = 0; j < rows; j += Math.max(1, rows >> 3))
    for (let i = 0; i < cols; i++) if (Math.abs(across(V[j * cols + i]) - across(V[i])) > 1e-4) return null;
  const half = Math.max(...Array.from({ length: cols }, (_, i) => Math.abs(across(V[i]))));
  if (!(half > 0)) return null;
  //
  const P = G.M.positions,
    N = G.M.normals;
  let agree = 0;
  for (let t = 0; t < pc.I.length; t += 3 * Math.max(1, (pc.I.length / 60) | 0)) {
    const a = pc.I[t] * 3,
      b = pc.I[t + 1] * 3,
      c = pc.I[t + 2] * 3,
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    agree += (uy * vz - uz * vy) * N[a] + (uz * vx - ux * vz) * N[a + 1] + (ux * vy - uy * vx) * N[a + 2];
  }
  //
  let mid = 0;
  for (let i = 1; i < cols; i++) if (Math.abs(across(V[i])) < Math.abs(across(V[mid])) - 1e-6) mid = i;
  return {
    cols,
    rows,
    half,
    mid,
    base: V[0],
    x: Array.from({ length: cols }, (_, i) => across(V[i]) / half),
    L: Array.from({ length: rows }, (_, j) => alongV(V[j * cols])),
    agree: agree < 0 ? -1 : 1,
  };
}
