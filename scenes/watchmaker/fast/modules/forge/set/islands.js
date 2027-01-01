export function islands(P, I, n, key = null) {
  const up = new Int32Array(n);
  for (let i = 0; i < n; i++) up[i] = i;
  const find = (i) => {
    while (up[i] !== i) {
      up[i] = up[up[i]];
      i = up[i];
    }
    return i;
  };
  const join = (a, b) => {
    a = find(a);
    b = find(b);
    if (a !== b) up[b] = a;
  };
  for (let t = 0; t < I.length; t += 3) {
    join(I[t], I[t + 1]);
    join(I[t], I[t + 2]);
  }
  const seen = new Map();
  for (let i = 0; i < n; i++) {
    const k =
      Math.round(P[i * 3] * 20) +
      ',' +
      Math.round(P[i * 3 + 1] * 20) +
      ',' +
      Math.round(P[i * 3 + 2] * 20) +
      (key ? ',' + key(i) : '');
    const j = seen.get(k);
    if (j === undefined) seen.set(k, i);
    else join(j, i);
  }
  const of = new Int32Array(n),
    ids = new Map(),
    list = [];
  for (let i = 0; i < n; i++) {
    const r = find(i);
    let q = ids.get(r);
    if (q === undefined) {
      q = list.length;
      ids.set(r, q);
      list.push({ v: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] });
    }
    of[i] = q;
    const s = list[q];
    s.v.push(i);
    for (let a = 0; a < 3; a++) {
      const x = P[i * 3 + a];
      if (x < s.lo[a]) s.lo[a] = x;
      if (x > s.hi[a]) s.hi[a] = x;
    }
  }
  return { of, list };
}
export function sheetFrame(P, s, a, b) {
  const V = s.v,
    step = Math.max(1, Math.floor(V.length / 200));
  let best = null;
  const fit = (th) => {
    const c = Math.cos(th),
      d = Math.sin(th);
    let u0 = 1e9,
      u1 = -1e9,
      v0 = 1e9,
      v1 = -1e9;
    for (let k = 0; k < V.length; k += step) {
      const x = P[V[k] * 3 + a],
        y = P[V[k] * 3 + b],
        u = x * c + y * d,
        v = y * c - x * d;
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (v < v0) v0 = v;
      if (v > v1) v1 = v;
    }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area * 0.995) best = { th, area };
  };
  for (let i = 0; i < 18; i++) fit((i * Math.PI) / 36);
  const t0 = best.th;
  for (let i = -4; i <= 4; i++) fit(t0 + (i * Math.PI) / 180);
  const c = Math.cos(best.th),
    d = Math.sin(best.th);
  let u0 = 1e9,
    u1 = -1e9,
    v0 = 1e9,
    v1 = -1e9;
  for (const i of V) {
    const x = P[i * 3 + a],
      y = P[i * 3 + b],
      u = x * c + y * d,
      v = y * c - x * d;
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  const cu = (u0 + u1) / 2,
    cv = (v0 + v1) / 2;
  return {
    hw: (u1 - u0) / 2,
    hh: (v1 - v0) / 2,
    at: (i) => {
      const x = P[i * 3 + a],
        y = P[i * 3 + b];
      return [x * c + y * d - cu, y * c - x * d - cv];
    },
  };
}
export function frames(P, I, n, uv = null) {
  const { of, list } = islands(P, I, n),
    F = new Float32Array(n * 4);
  for (const s of list) {
    const e = [0, 1, 2].map((j) => s.hi[j] - s.lo[j]);
    const th = e[1] <= e[0] * 1.2 && e[1] <= e[2] * 1.2 ? 1 : e[0] <= e[2] ? 0 : 2;
    const a = th === 1 ? 0 : th === 0 ? 2 : 0,
      b = th === 1 ? 2 : 1;
    const f = sheetFrame(P, s, a, b);
    let swap = false,
      sx = 1,
      sy = 1;
    if (uv) {
      let mu = 0,
        mv = 0;
      for (const i of s.v) {
        mu += uv[i * 2];
        mv += uv[i * 2 + 1];
      }
      mu /= s.v.length;
      mv /= s.v.length;
      let ux = 0,
        uy = 0,
        vx = 0,
        vy = 0;
      for (const i of s.v) {
        const [x, y] = f.at(i),
          du = uv[i * 2] - mu,
          dv = uv[i * 2 + 1] - mv;
        ux += du * x;
        uy += du * y;
        vx += dv * x;
        vy += dv * y;
      }
      swap = Math.abs(uy) > Math.abs(ux);
      sx = (swap ? uy : ux) < 0 ? -1 : 1;
      sy = (swap ? vx : vy) < 0 ? -1 : 1;
    } else swap = f.hh > f.hw;
    s.hw = swap ? f.hh : f.hw;
    s.hh = swap ? f.hw : f.hh;
    s.thick = e[th];
    s.flat = th === 1;
    let cx = 0,
      cy = 0;
    for (const i of s.v) {
      cx += P[i * 3 + a];
      cy += P[i * 3 + b];
    }
    s.cx = cx / s.v.length;
    s.cy = cy / s.v.length;
    let rmax = 0;
    for (const i of s.v) {
      const [x, y] = f.at(i);
      rmax = Math.max(rmax, Math.hypot(x / (f.hw || 1), y / (f.hh || 1)));
    }
    s.round = Math.abs(f.hw - f.hh) < 0.08 * f.hw && rmax < 1.12;
    for (const i of s.v) {
      const [x, y] = f.at(i);
      F[i * 4] = (swap ? y : x) * sx;
      F[i * 4 + 1] = (swap ? x : y) * sy;
      F[i * 4 + 2] = s.hw;
      F[i * 4 + 3] = s.hh;
    }
  }
  return { F, of, list };
}
