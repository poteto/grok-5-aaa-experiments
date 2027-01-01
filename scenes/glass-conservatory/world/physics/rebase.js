const STRIDE = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };

const hidden = (M, o) =>
  Math.abs(M[o]) +
    Math.abs(M[o + 1]) +
    Math.abs(M[o + 2]) +
    Math.abs(M[o + 4]) +
    Math.abs(M[o + 5]) +
    Math.abs(M[o + 6]) <
  1e-6;
function inv(m) {
  const [a, b, c, , d, e, f, , g, h, i] = m,
    A = e * i - f * h,
    B = f * g - d * i,
    C = d * h - e * g,
    k = 1 / (a * A + b * B + c * C);
  const r = [
    A * k,
    (c * h - b * i) * k,
    (b * f - c * e) * k,
    0,
    B * k,
    (a * i - c * g) * k,
    (c * d - a * f) * k,
    0,
    C * k,
    (b * g - a * h) * k,
    (a * e - b * d) * k,
    0,
  ];
  for (let j = 0; j < 3; j++) r[j * 4 + 3] = -(r[j * 4] * m[3] + r[j * 4 + 1] * m[7] + r[j * 4 + 2] * m[11]);
  return r;
}
function mul(A, o, B, out, q) {
  for (let r = 0; r < 12; r += 4)
    for (let j = 0; j < 4; j++)
      out[q + r + j] =
        A[o + r] * B[j] + A[o + r + 1] * B[4 + j] + A[o + r + 2] * B[8 + j] + (j === 3 ? A[o + r + 3] : 0);
}

export function rebase(act) {
  const P = act.data.pose,
    nb = act.bones,
    W = nb * 12,
    n = act.data.n;
  const rep = new Array(nb).fill(null);
  for (const p of act.parts) {
    const g = p.geometry.position,
      b = p.bind;
    for (let v = 0; v < g.length / 3; v++) {
      const k = b[v * 3];
      if (!rep[k] && b[v * 3 + 2] > 0.5) rep[k] = [g[v * 3], g[v * 3 + 1], g[v * 3 + 2]];
    }
  }
  const ref = [],
    free = new Uint8Array(nb),
    moved = new Uint8Array(nb);
  for (let k = 0; k < nb; k++) {
    let f0 = -1,
      lastF = -1,
      gaps = false;
    for (let f = 0; f < n; f++)
      if (!hidden(P, f * W + k * 12)) {
        if (f0 < 0) f0 = f;
        lastF = f;
      } else gaps = true;
    const R =
      f0 < 0 ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] : Array.from(P.subarray(f0 * W + k * 12, f0 * W + k * 12 + 12));
    ref.push(R);
    const [x, y, z] = rep[k] || [0, 0, 0],
      at = (o) => [0, 4, 8].map((r) => P[o + r] * x + P[o + r + 1] * y + P[o + r + 2] * z + P[o + r + 3]);
    if (f0 < 0 || !rep[k]) continue;
    const a = at(f0 * W + k * 12);
    let far = 0;
    for (let f = f0; f <= lastF; f += 2) {
      const o = f * W + k * 12;
      if (hidden(P, o)) continue;
      const b = at(o);
      far = Math.max(far, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    }
    const placed = (Math.hypot(R[3], R[7], R[11]) > 0.5 && Math.hypot(x, y, z) < 1.5) || act.data.free?.includes?.(k);
    if (far > 1e-4 || gaps) moved[k] = 1;
    if (gaps || (placed && far > 0.02) || far > 0.6 * Math.max(1, act.focus.radius)) free[k] = 1;
  }
  const I = ref.map(inv),
    pose = new Float32Array(P.length);
  for (let f = 0; f < n; f++)
    for (let k = 0; k < nb; k++) {
      const o = f * W + k * 12;
      if (hidden(P, o)) {
        pose[o + 3] = P[o + 3];
        pose[o + 7] = P[o + 7];
        pose[o + 11] = P[o + 11];
      } else mul(P, o, I[k], pose, o);
    }
  const wetOf = new Map();
  (act.wet || []).forEach((w, i) => {
    if (w.group !== false) for (const b of w.bones || []) wetOf.set(b, i);
  });
  const groups = [];
  for (const p of act.parts) {
    const g = p.geometry,
      b = p.bind,
      nv = g.position.length / 3,
      cls = new Int32Array(nv);
    for (let v = 0; v < nv; v++) {
      const A = b[v * 3],
        B = b[v * 3 + 1],
        k = b[v * 3 + 2] >= 0.5 ? A : B;
      cls[v] = free[k] ? 1 : wetOf.has(k) && p.mat === 'leaf' ? 3 + wetOf.get(k) : moved[A] || moved[B] ? 0 : 2;
    }
    const rank = (c) => (c === 2 ? 0 : c === 0 ? 1 : 2);
    const by = new Map();
    for (let t = 0; t < g.index.length; t += 3) {
      let c = cls[g.index[t]];
      for (let j = 1; j < 3; j++) {
        const d = cls[g.index[t + j]];
        if (rank(d) > rank(c)) c = d;
      }
      let L = by.get(c);
      if (!L) by.set(c, (L = []));
      L.push(t);
    }
    for (const [c, tris] of by) {
      const map = new Int32Array(nv).fill(-1),
        idx = new Uint32Array(tris.length * 3),
        src = new Int32Array(Math.min(nv, tris.length * 3)),
        I = g.index;
      let ns = 0;
      for (let i = 0; i < tris.length; i++) {
        const t = tris[i];
        for (let j = 0; j < 3; j++) {
          const v = I[t + j];
          let m = map[v];
          if (m < 0) {
            src[ns] = v;
            m = map[v] = ns++;
          }
          idx[i * 3 + j] = m;
        }
      }
      const G = { index: idx },
        bind = new Float32Array(ns * 3),
        along = new Float32Array(ns);
      for (const [ch, s] of Object.entries(STRIDE)) {
        if (!g[ch]) continue;
        const o = (G[ch] = new Float32Array(ns * s)),
          A = g[ch];
        for (let i = 0; i < ns; i++) {
          const a = src[i] * s,
            q = i * s;
          for (let j = 0; j < s; j++) o[q + j] = A[a + j];
        }
      }
      for (let i = 0; i < ns; i++) {
        const v = src[i];
        const A = ref[b[v * 3]],
          B = ref[b[v * 3 + 1]],
          w = b[v * 3 + 2],
          q = i * 3,
          x = G.position[q],
          y = G.position[q + 1],
          z = G.position[q + 2],
          nx = G.normal[q],
          ny = G.normal[q + 1],
          nz = G.normal[q + 2];
        for (let r = 0; r < 3; r++) {
          const o = r * 4;
          G.position[q + r] =
            w * (A[o] * x + A[o + 1] * y + A[o + 2] * z + A[o + 3]) +
            (1 - w) * (B[o] * x + B[o + 1] * y + B[o + 2] * z + B[o + 3]);
          G.normal[q + r] =
            w * (A[o] * nx + A[o + 1] * ny + A[o + 2] * nz) + (1 - w) * (B[o] * nx + B[o + 1] * ny + B[o + 2] * nz);
        }
        const l = Math.hypot(G.normal[q], G.normal[q + 1], G.normal[q + 2]) || 1;
        G.normal[q] /= l;
        G.normal[q + 1] /= l;
        G.normal[q + 2] /= l;
        bind[q] = b[v * 3];
        bind[q + 1] = b[v * 3 + 1];
        bind[q + 2] = w;
        if (p.skin) along[i] = p.skin[v * 2 + 1];
      }
      groups.push({
        name: `${p.name}.${c}`,
        mat: p.mat,
        geometry: G,
        bind,
        along,
        kind: c === 1 ? 'free' : c === 2 ? 'still' : c >= 3 ? 'wet' : 'rooted',
        wet: c >= 3 ? act.wet[c - 3] : null,
        part: p,
      });
    }
  }
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const gr of groups) {
    const g = gr.geometry.position,
      b = gr.bind,
      st = Math.max(1, (g.length / 3 / 300) | 0);
    for (let v = 0; v < g.length / 3; v += st)
      for (let f = 0; f < n; f += Math.max(1, n >> 3)) {
        const o = f * W + b[v * 3] * 12;
        if (hidden(pose, o)) continue;
        const x = g[v * 3],
          y = g[v * 3 + 1],
          z = g[v * 3 + 2];
        for (let r = 0; r < 3; r++) {
          const q = o + r * 4,
            w = pose[q] * x + pose[q + 1] * y + pose[q + 2] * z + pose[q + 3];
          if (w < lo[r]) lo[r] = w;
          if (w > hi[r]) hi[r] = w;
        }
      }
  }
  const center = lo.map((v, i) => (v + hi[i]) / 2);
  return { pose, groups, bounds: { center, radius: Math.hypot(...hi.map((v, i) => v - lo[i])) / 2 + 0.2 } };
}
