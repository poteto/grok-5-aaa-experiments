const NX = 12,
  NY = 8,
  EXT = 128,
  FAR = 600;

export function makeGround(height, n = 128) {
  const g = new Float32Array(n * n),
    c = (2 * EXT) / n;
  let top = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let h = 0;
      for (let a = 0; a < 2; a++)
        for (let b = 0; b < 2; b++)
          h = Math.max(h, +height(-EXT + (i + 0.25 + a * 0.5) * c, -EXT + (j + 0.25 + b * 0.5) * c) || 0);
      g[j * n + i] = h;
      if (h > top) top = h;
    }
  return { g, n, c, top };
}
const at = (G, x, z) => {
  const i = Math.floor((x + EXT) / G.c),
    j = Math.floor((z + EXT) / G.c);
  return i >= 0 && j >= 0 && i < G.n && j < G.n ? G.g[j * G.n + i] : 0;
};

function march(G, o, d) {
  let t0 = 0,
    t1 = FAR;
  const lo = [-EXT, 0, -EXT],
    hi = [EXT, G.top + 0.5, EXT];
  for (let a = 0; a < 3; a++) {
    if (Math.abs(d[a]) < 1e-9) {
      if (o[a] < lo[a] || o[a] > hi[a]) return -1;
      continue;
    }
    let u = (lo[a] - o[a]) / d[a],
      v = (hi[a] - o[a]) / d[a];
    if (u > v) {
      const w = u;
      u = v;
      v = w;
    }
    if (u > t0) t0 = u;
    if (v < t1) t1 = v;
  }
  if (t0 > t1) return -1;
  for (let t = Math.max(t0, 1); t <= t1; t += Math.max(1, t * 0.02)) {
    const y = o[1] + d[1] * t,
      h = at(G, o[0] + d[0] * t, o[2] + d[2] * t);
    if (h > 1 && y <= h) return t;
  }
  return -1;
}

export function describe(G, v) {
  const o = [v.camPos[0], v.camPos[1], v.camPos[2]],
    F = v.camFwd,
    R = v.camRight,
    U = v.camUp,
    ty = R[3],
    tx = ty * U[3];
  const hits = [],
    d = [0, 0, 0];
  let sea = 0;
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const a = (((i + 0.5) / NX) * 2 - 1) * tx,
        b = (((j + 0.5) / NY) * 2 - 1) * ty;
      let l = 0;
      for (let k = 0; k < 3; k++) {
        d[k] = F[k] + R[k] * a + U[k] * b;
        l += d[k] * d[k];
      }
      l = Math.sqrt(l);
      for (let k = 0; k < 3; k++) d[k] /= l;
      const t = march(G, o, d);
      if (t > 0) hits.push(t / l);
      else if (d[1] < -0.01) sea++;
    }
  hits.sort((p, q) => p - q);
  const centre = Math.hypot(o[0] - 15, o[1] - 20, o[2] + 10);
  const dist = hits.length >= 3 ? hits[Math.floor(hits.length * 0.4)] : Math.max(centre, 60);
  const span = 2 * ty * dist,
    N = NX * NY;
  return {
    dist,
    span,
    foot: (span / 1080) * 1000,
    land: hits.length / N,
    sea: sea / N,
    centre,
    pitch: F[1],
    x: o[0] + F[0] * dist,
    y: o[1] + F[1] * dist,
    z: o[2] + F[2] * dist,
    ex: o[0],
    ey: o[1],
    ez: o[2],
    fx: F[0],
    fy: F[1],
    fz: F[2],
    ty,
  };
}

export function apart(a, b) {
  const s = Math.log(a.span / b.span) / 0.4,
    l = (a.land - b.land) / 0.2,
    w = (a.sea - b.sea) / 0.6;
  const p = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) / 40,
    e = (a.pitch - b.pitch) / 0.15;
  return s * s + l * l + w * w + p * p + e * e;
}

export function away(a, b) {
  const m = Math.max(6, Math.min(a.span, b.span)) * 0.6;
  const p = Math.hypot(a.ex - b.ex, a.ey - b.ey, a.ez - b.ez) / m;
  const r = Math.hypot(a.fx - b.fx, a.fy - b.fy, a.fz - b.fz) / Math.max(0.12, Math.min(a.ty, b.ty));
  const z = Math.log(a.ty / b.ty) / 0.25;
  return p * p + r * r + z * z;
}
const posed = (f) => f.ex !== undefined;

function weights(views, f) {
  const W = new Float64Array(views.length);
  let m = Infinity;
  const D = views.map((v) => (posed(f) && posed(v.f) ? Math.min(apart(f, v.f) + 0.25, away(f, v.f)) : apart(f, v.f)));
  const seg = [];
  for (let i = 0; i + 1 < views.length; i++) {
    const a = views[i],
      b = views[i + 1];
    if (!a.path || a.path !== b.path || !posed(f) || !posed(a.f) || !posed(b.f)) continue;
    const A = a.f,
      B = b.f,
      dx = B.ex - A.ex,
      dy = B.ey - A.ey,
      dz = B.ez - A.ez,
      L = dx * dx + dy * dy + dz * dz;
    const u =
      L > 1e-6 ? Math.max(0, Math.min(1, ((f.ex - A.ex) * dx + (f.ey - A.ey) * dy + (f.ez - A.ez) * dz) / L)) : 0.5;
    const g = {};
    for (const k of ['ex', 'ey', 'ez', 'fx', 'fy', 'fz', 'ty', 'span']) g[k] = A[k] + (B[k] - A[k]) * u;
    seg.push([i, u, away(f, g)]);
  }
  for (const d of D) if (d < m) m = d;
  for (const s of seg) if (s[2] < m) m = s[2];
  let sum = 0;
  for (let i = 0; i < D.length; i++) {
    const w = Math.exp(-2 * (D[i] - m));
    if (w > 0.01) {
      W[i] += w;
      sum += w;
    }
  }
  for (const [i, u, d] of seg) {
    const w = 2 * Math.exp(-2 * (d - m));
    if (w > 0.02) {
      W[i] += w * (1 - u);
      W[i + 1] += w * u;
      sum += w;
    }
  }
  for (let i = 0; i < W.length; i++) W[i] /= sum || 1;
  return { W, d: m };
}

export function blend(views, f) {
  if (!views?.length) return null;
  const { W } = weights(views, f),
    out = views[0].samples.map((s) => [s[0], 0, 0]);
  views.forEach((v, i) => {
    const w = W[i];
    if (w)
      v.samples.forEach((s, j) => {
        out[j][1] += w * s[1];
        out[j][2] += w * (s[2] ?? s[1]);
      });
  });
  return out;
}

export function near(views, f) {
  const { W, d } = weights(views, f);
  let dq = 0;
  views.forEach((v, i) => {
    dq += W[i] * (v.dq || 0);
  });
  return { d, dq };
}
