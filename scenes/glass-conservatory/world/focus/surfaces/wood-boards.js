const F = [
  ['position', 3],
  ['normal', 3],
  ['uv', 2],
  ['color', 4],
  ['wind', 4],
  ['extra', 4],
];

export function tagBoards(g) {
  const P = g.position,
    U = g.uv,
    I = g.index,
    E = g.extra,
    nt = I.length / 3,
    nv = P.length / 3;
  for (let i = 0; i < E.length; i++) if (!(E[i] > -0.5 && E[i] < 3)) return null;
  const N = new Float32Array(nt * 3),
    A = new Float32Array(nt),
    D = new Float32Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3],
      b = I[t * 3 + 1],
      c = I[t * 3 + 2];
    const x1 = P[b * 3] - P[a * 3],
      y1 = P[b * 3 + 1] - P[a * 3 + 1],
      z1 = P[b * 3 + 2] - P[a * 3 + 2],
      x2 = P[c * 3] - P[a * 3],
      y2 = P[c * 3 + 1] - P[a * 3 + 1],
      z2 = P[c * 3 + 2] - P[a * 3 + 2];
    const nx = y1 * z2 - z1 * y2,
      ny = z1 * x2 - x1 * z2,
      nz = x1 * y2 - y1 * x2,
      l = Math.hypot(nx, ny, nz);
    A[t] = l / 2;
    if (l < 1e-10) continue;
    N[t * 3] = nx / l;
    N[t * 3 + 1] = ny / l;
    N[t * 3 + 2] = nz / l;
    const u1 = U[b * 2] - U[a * 2],
      u2 = U[c * 2] - U[a * 2],
      d = u1 * (U[c * 2 + 1] - U[a * 2 + 1]) - u2 * (U[b * 2 + 1] - U[a * 2 + 1]);
    if (Math.abs(d) > 1e-12) {
      const s = Math.sign(d);
      D[t * 3] = (x2 * u1 - x1 * u2) * s;
      D[t * 3 + 1] = (y2 * u1 - y1 * u2) * s;
      D[t * 3 + 2] = (z2 * u1 - z1 * u2) * s;
    }
  }
  const adj = new Map(),
    nb = Array.from({ length: nt }, () => []);
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      let a = I[t * 3 + k],
        b = I[t * 3 + ((k + 1) % 3)];
      if (a > b) [a, b] = [b, a];
      const key = a * nv + b,
        o = adj.get(key);
      if (o === undefined) adj.set(key, t);
      else {
        nb[t].push(o);
        nb[o].push(t);
      }
    }
  const dot = (s, t) => N[s * 3] * N[t * 3] + N[s * 3 + 1] * N[t * 3 + 1] + N[s * 3 + 2] * N[t * 3 + 2];
  const order = Array.from({ length: nt }, (_, i) => i).sort((a, b) => A[b] - A[a] || a - b),
    face = new Int32Array(nt).fill(-1),
    faces = [];
  for (const s of order) {
    if (face[s] >= 0) continue;
    const id = faces.length,
      L = [s];
    face[s] = id;
    let u0 = 1e9,
      u1 = -1e9,
      v0 = 1e9,
      v1 = -1e9,
      area = 0;
    for (let i = 0; i < L.length; i++) {
      const t = L[i];
      area += A[t];
      for (let k = 0; k < 3; k++) {
        const q = I[t * 3 + k] * 2;
        u0 = Math.min(u0, U[q]);
        u1 = Math.max(u1, U[q]);
        v0 = Math.min(v0, U[q + 1]);
        v1 = Math.max(v1, U[q + 1]);
      }
      for (const o of nb[t])
        if (face[o] < 0 && (A[o] < 1e-9 || (dot(s, o) > 0.94 && dot(t, o) > 0.97))) {
          face[o] = id;
          L.push(o);
        }
    }
    const dl = Math.hypot(D[s * 3], D[s * 3 + 1], D[s * 3 + 2]) || 1;
    faces.push({
      L,
      s,
      u0,
      v0,
      w: u1 - u0,
      l: v1 - v0,
      area,
      d: [D[s * 3] / dl, D[s * 3 + 1] / dl, D[s * 3 + 2] / dl],
      r: E[I[s * 3] * 4 + 3],
      kind: 0,
    });
  }
  const pieces = new Map();
  for (const f of faces) {
    const k = f.r;
    const o = pieces.get(k);
    if (!o || f.l > o.l) pieces.set(k, f);
  }
  const boards = new Map();
  for (const f of faces) {
    let b = boards.get(f.r);
    const v = I[f.s * 3] * 3;
    if (!b) boards.set(f.r, (b = { r: f.r, a: 0, p: [P[v], P[v + 1], P[v + 2]] }));
    b.a += f.area;
  }
  const list = [...boards.values()],
    groups = [];
  for (const b of list) {
    let gr = groups.find((q) => Math.hypot(q[0].p[0] - b.p[0], q[0].p[2] - b.p[2]) < 2.5);
    if (!gr) groups.push((gr = []));
    gr.push(b);
  }
  for (const gr of groups) {
    const key = (b) => (b.r * 7919.137 + 0.31) % 1;
    gr.sort((a, b) => key(a) - key(b));
    const tot = gr.reduce((s, b) => s + b.a, 0) || 1;
    let acc = 0;
    for (const b of gr) {
      b.t = gr.length < 2 ? 0 : ((acc + b.a / 2) / tot) * 2 - 1;
      acc += b.a;
    }
  }
  const stats = { faces: 0, ends: 0, bevels: 0 };
  for (const f of faces) {
    const m = pieces.get(f.r),
      s = f.s * 3;
    if (f.w < 0.002 || f.l < 0.002 || f.l > 8 || f.w > 4 || f.area < f.w * f.l * 0.6) continue;
    const along = Math.abs(N[s] * m.d[0] + N[s + 1] * m.d[1] + N[s + 2] * m.d[2]);
    if (along > 0.6 && m !== f && m.l > f.l * 1.5) {
      f.kind = 2;
      stats.ends++;
    } else if (f.w < 0.016 && f.l > 0.05) {
      f.kind = 3;
      stats.bevels++;
    } else if (f.l > 0.08 && f.w >= 0.016) {
      f.kind = 1;
      stats.faces++;
    }
  }
  const src = [],
    tag = [],
    idx = new Uint32Array(I.length),
    seen = new Map();
  for (let t = 0; t < nt; t++) {
    const fi = face[t];
    for (let k = 0; k < 3; k++) {
      const v = I[t * 3 + k],
        key = faces[fi].kind ? v * faces.length + fi : -1 - v;
      let o = seen.get(key);
      if (o === undefined) {
        o = src.length;
        seen.set(key, o);
        src.push(v);
        tag.push(fi);
      }
      idx[t * 3 + k] = o;
    }
  }
  const out = { ...g, index: idx };
  for (const [k, n] of F) {
    if (!g[k]) continue;
    const a = new Float32Array(src.length * n);
    for (let i = 0; i < src.length; i++) for (let c = 0; c < n; c++) a[i * n + c] = g[k][src[i] * n + c];
    out[k] = a;
  }
  const q32 = (x) => Math.floor(((((x / 0.8) % 1) + 1) % 1) * 32) & 31;
  for (let i = 0; i < src.length; i++) {
    const f = faces[tag[i]];
    if (!f.kind) continue;
    out.uv[i * 2] -= f.u0;
    out.uv[i * 2 + 1] -= f.v0;
    out.extra[i * 4] -= 4 * (1 + Math.round(16 + 16 * boards.get(f.r).t));
    out.extra[i * 4 + 1] -= 4 * Math.max(1, Math.round(f.l * 1000));
    out.extra[i * 4 + 2] -= 4 * Math.max(1, Math.round(f.w * 1000));
    out.extra[i * 4 + 3] -= 4 * (f.kind + 4 * (q32(f.u0) + 32 * q32(f.v0)));
  }
  return { geometry: out, stats };
}
