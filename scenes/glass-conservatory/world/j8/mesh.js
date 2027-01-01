export const STRIDE = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };

export function extract(g, tris, more = {}) {
  const nv = g.position.length / 3,
    I = g.index,
    map = new Int32Array(nv).fill(-1),
    src = new Int32Array(Math.min(nv, tris.length * 3)),
    idx = new Uint32Array(tris.length * 3);
  let n = 0;
  for (let i = 0; i < tris.length; i++) {
    const t = tris[i],
      o = i * 3;
    for (let j = 0; j < 3; j++) {
      const v = I[t + j];
      let m = map[v];
      if (m < 0) {
        src[n] = v;
        m = map[v] = n++;
      }
      idx[o + j] = m;
    }
  }
  const take = (A, s) => {
    const o = new Float32Array(n * s);
    if (s === 3)
      for (let i = 0; i < n; i++) {
        const a = src[i] * 3,
          b = i * 3;
        o[b] = A[a];
        o[b + 1] = A[a + 1];
        o[b + 2] = A[a + 2];
      }
    else if (s === 4)
      for (let i = 0; i < n; i++) {
        const a = src[i] * 4,
          b = i * 4;
        o[b] = A[a];
        o[b + 1] = A[a + 1];
        o[b + 2] = A[a + 2];
        o[b + 3] = A[a + 3];
      }
    else
      for (let i = 0; i < n; i++) {
        const a = src[i] * s,
          b = i * s;
        for (let j = 0; j < s; j++) o[b + j] = A[a + j];
      }
    return o;
  };
  const G = { index: idx };
  for (const k in STRIDE) if (g[k]) G[k] = take(g[k], STRIDE[k]);
  const out = { geometry: G };
  for (const k in more) out[k] = take(more[k][0], more[k][1]);
  return out;
}

export function join(list) {
  list = list.filter((g) => g?.index?.length);
  if (list.length === 1) return list[0];
  const nv = list.reduce((s, g) => s + g.position.length / 3, 0),
    G = { index: new Uint32Array(list.reduce((s, g) => s + g.index.length, 0)) };
  for (const k in STRIDE) G[k] = new Float32Array(nv * STRIDE[k]);
  let v = 0,
    i = 0;
  for (const g of list) {
    const n = g.position.length / 3;
    for (const k in STRIDE)
      if (g[k]) G[k].set(g[k], v * STRIDE[k]);
      else if (k === 'color') G[k].fill(1, v * 4, (v + n) * 4);
    const J = g.index,
      O = G.index;
    for (let k = 0; k < J.length; k++) O[i++] = J[k] + v;
    v += n;
  }
  return G;
}

export function complete(g, what, extra = [1, 0.4, 0.5, 0.5], own = null) {
  if (!g?.position || !g.index) throw new Error(what + ': geometry needs position and index');
  const n = g.position.length / 3,
    G = {
      index:
        g.index instanceof Uint32Array
          ? own?.has('index')
            ? g.index
            : new Uint32Array(g.index)
          : Uint32Array.from(g.index),
    };
  for (const k in STRIDE) {
    const s = STRIDE[k];
    if (g[k]) {
      if (g[k].length !== n * s) throw new Error(`${what}: ${k} has ${g[k].length} values, expected ${n * s}`);
      G[k] = g[k] instanceof Float32Array ? (own?.has(k) ? g[k] : new Float32Array(g[k])) : Float32Array.from(g[k]);
    } else {
      G[k] = new Float32Array(n * s);
      if (k === 'color') G[k].fill(1);
      if (k === 'extra') {
        const E = G[k];
        if (extra.length === 4) {
          const a = extra[0],
            b = extra[1],
            c = extra[2],
            d = extra[3];
          for (let v = 0; v < n * 4; v += 4) {
            E[v] = a;
            E[v + 1] = b;
            E[v + 2] = c;
            E[v + 3] = d;
          }
        } else for (let v = 0; v < n; v++) E.set(extra, v * 4);
      }
    }
  }
  for (let i = 0; i < G.index.length; i++) if (G.index[i] >= n) throw new Error(what + ': index out of range');
  for (let i = 0; i < G.position.length; i++)
    if (!Number.isFinite(G.position[i])) throw new Error(what + ': position is not finite');
  if (!g.normal) {
    const P = G.position,
      N = G.normal,
      I = G.index;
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
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      N[a] += x;
      N[a + 1] += y;
      N[a + 2] += z;
      N[b] += x;
      N[b + 1] += y;
      N[b + 2] += z;
      N[c] += x;
      N[c + 1] += y;
      N[c + 2] += z;
    }
    for (let i = 0; i < N.length; i += 3) {
      const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
      N[i] /= l;
      N[i + 1] /= l;
      N[i + 2] /= l;
    }
  }
  return G;
}

export function nearest(P, cell = 0.02) {
  const n = P.length / 3,
    grid = new Map(),
    key = (i, j, k) => ((i + 2048) * 4096 + (j + 2048)) * 4096 + (k + 2048);
  for (let v = 0; v < n; v++) {
    const q = key(Math.floor(P[v * 3] / cell), Math.floor(P[v * 3 + 1] / cell), Math.floor(P[v * 3 + 2] / cell));
    const c = grid.get(q);
    if (c) c.push(v);
    else grid.set(q, [v]);
  }
  return (x, y, z) => {
    const i = Math.floor(x / cell),
      j = Math.floor(y / cell),
      k = Math.floor(z / cell);
    let best = -1,
      bd = Infinity;
    const test = (v) => {
      const dx = P[v * 3] - x,
        dy = P[v * 3 + 1] - y,
        dz = P[v * 3 + 2] - z,
        d = dx * dx + dy * dy + dz * dz;
      if (d < bd) {
        bd = d;
        best = v;
      }
    };
    for (let r = 0; r <= 6; r++) {
      for (let a = -r; a <= r; a++)
        for (let b = -r; b <= r; b++)
          for (let c = -r; c <= r; c++) {
            if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) !== r) continue;
            const L = grid.get(key(i + a, j + b, k + c));
            if (L) for (const v of L) test(v);
          }
      if (best >= 0 && bd <= (r * cell) ** 2) return best;
    }
    if (best < 0) for (let v = 0; v < n; v += Math.max(1, (n / 4000) | 0)) test(v);
    return best;
  };
}

export function pieces(g) {
  const n = g.position.length / 3,
    I = g.index,
    par = new Int32Array(n);
  for (let i = 0; i < n; i++) par[i] = i;
  const find = (i) => {
    while (par[i] !== i) i = par[i] = par[par[i]];
    return i;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = find(I[t]);
    par[find(I[t + 1])] = a;
    par[find(I[t + 2])] = a;
  }
  const id = new Int32Array(n).fill(-1),
    of = new Int32Array(n).fill(-1);
  let count = 0;
  for (let t = 0; t < I.length; t++) {
    const v = I[t],
      r = find(v);
    let k = of[r];
    if (k < 0) of[r] = k = count++;
    id[v] = k;
  }
  return { id, n: count };
}

export function boxOf(P, I) {
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  const n = I ? I.length : P.length / 3;
  for (let t = 0; t < n; t++) {
    const v = (I ? I[t] : t) * 3,
      x = P[v],
      y = P[v + 1],
      z = P[v + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return [x0, y0, z0, x1, y1, z1];
}

export function ghost(r, o) {
  if (!r.j8Ghost) {
    const vis = r._visible;
    r.j8Ghost = true;
    r._visible = function (obj, planes) {
      return !obj.j8ghost && vis.call(this, obj, planes);
    };
  }
  return { ...o, j8ghost: true, noLod: true };
}
