export const isStones = (b) => {
  const u = new Uint8Array(b);
  return u.length > 8 && u[0] === 70 && u[1] === 65 && u[2] === 83 && u[3] === 49;
};

class In {
  constructor(b) {
    this.b = b;
    this.n = 0;
  }
  v() {
    const b = this.b;
    let c = b[this.n++];
    if (c < 128) return c;
    let x = c & 127,
      s = 7;
    do {
      c = b[this.n++];
      x |= (c & 127) << s;
      s += 7;
    } while (c & 128);
    return x >>> 0;
  }
  z() {
    const x = this.v();
    return (x >>> 1) ^ -(x & 1);
  }
}

export function before(I, n) {
  const P = new Int32Array(n * 3).fill(-1),
    size = 1 << (33 - Math.clz32(I.length)),
    mask = size - 1;
  const K = new Int32Array(size).fill(-1),
    O = new Int32Array(size * 2).fill(-1);
  const slot = (a, b) => {
    const k = a < b ? a * 65536 + b : b * 65536 + a;
    let h = (Math.imul(k, 0x9e3779b1) >>> 8) & mask;
    while (K[h] !== -1 && K[h] !== k) h = (h + 1) & mask;
    K[h] = k;
    return h;
  };
  for (let t = 0; t < I.length; t += 3)
    for (let j = 0; j < 3; j++) {
      const h = slot(I[t + j], I[t + ((j + 1) % 3)]),
        o = I[t + ((j + 2) % 3)];
      if (O[h * 2] < 0) O[h * 2] = o;
      else if (O[h * 2 + 1] < 0) O[h * 2 + 1] = o;
    }
  for (let t = 0; t < I.length; t += 3)
    for (let j = 0; j < 3; j++) {
      const v = I[t + j],
        a = I[t + ((j + 1) % 3)],
        b = I[t + ((j + 2) % 3)],
        q = v * 3;
      if (P[q + 2] >= 0) continue;
      if (a < v && b < v) {
        const h = slot(a, b),
          o = O[h * 2] === v ? O[h * 2 + 1] : O[h * 2];
        if (o >= 0 && o < v) {
          P[q] = a;
          P[q + 1] = b;
          P[q + 2] = o;
        } else if (P[q + 1] < 0) {
          P[q] = a;
          P[q + 1] = b;
        }
      } else if (P[q] < 0 && (a < v || b < v)) P[q] = a < v ? a : b;
    }
  return P;
}

export function faceNormals(I, n, X, Y, Z, o) {
  const N = new Float64Array(n * 3);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2],
      ux = X[b] - X[a],
      uy = Y[b] - Y[a],
      uz = Z[b] - Z[a],
      vx = X[c] - X[a],
      vy = Y[c] - Y[a],
      vz = Z[c] - Z[a];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (let j = 0; j < 3; j++) {
      const q = I[t + j] * 3;
      N[q] += x;
      N[q + 1] += y;
      N[q + 2] += z;
    }
  }
  const Q = [new Int32Array(n), new Int32Array(n), new Int32Array(n)];
  for (let i = 0; i < n; i++) {
    const x = N[i * 3],
      y = N[i * 3 + 1],
      z = N[i * 3 + 2],
      l = Math.sqrt(x * x + y * y + z * z) || 1;
    for (let k = 0; k < 3; k++) Q[k][i] = Math.floor((N[i * 3 + k] / l - o[k]) * 120 + 0.5);
  }
  return Q;
}

export function channel(A, R, n, mode, copy, dup, P, G, gain, sign = 1) {
  let err = 0,
    prev = -1,
    gp = 0,
    p = 0;
  for (let i = 0; i < n; i++) {
    if (copy && dup[i] >= 0) {
      p = A[dup[i]];
      if (sign > 0) A[i] = p + R[i];
      else R[i] = A[i] - p;
      continue;
    }
    const g = G === null ? 0 : gain === 1 ? G[i] : Math.floor(G[i] * gain + 0.5);
    if (mode === 4) p = g;
    else if (mode === 5) p = g + err;
    else if (prev < 0) p = 0;
    else {
      p = A[prev];
      if (mode === 1) {
        if (prev > 0 && prev === i - 1) p = 2 * p - A[i - 2];
      } else if (mode === 6) p += g - gp;
      else if (mode >= 2) {
        const a = P[i * 3],
          b = P[i * 3 + 1],
          c = P[i * 3 + 2];
        if (mode === 2 && c >= 0) p = A[a] + A[b] - A[c];
        else if (b >= 0) p = (A[a] + A[b] + 1) >> 1;
        else if (a >= 0) p = A[a];
      }
    }
    if (sign > 0) A[i] = p + R[i];
    else R[i] = A[i] - p;
    err = A[i] - g;
    prev = i;
    gp = g;
  }
  return A;
}

export function firstList(I, S) {
  for (let i = 0; i < I.length; i++) I[i] = (i >= 12 ? 2 * I[i - 6] - I[i - 12] : i >= 6 ? I[i - 6] : 0) + S.z();
  return I;
}

export function adjacency(I, n) {
  const start = new Int32Array(n + 1);
  for (let i = 0; i < I.length; i++) start[I[i] + 1] += 2;
  for (let v = 0; v < n; v++) start[v + 1] += start[v];
  const L = new Int32Array(start[n]),
    end = start.slice(0, n);
  for (let t = 0; t < I.length; t += 3)
    for (let j = 0; j < 6; j++) {
      const e = j >> 1,
        f = e === 2 ? 0 : e + 1,
        a = I[t + (j & 1 ? f : e)],
        b = I[t + (j & 1 ? e : f)],
        z = end[a];
      let k = start[a];
      while (k < z && L[k] !== b) k++;
      if (k === z) {
        L[z] = b;
        end[a] = z + 1;
      }
    }
  return { start, end, L };
}

export function survivors({ start, end }, n, alive, S) {
  let run = S.v(),
    on = 0;
  for (let v = 0; v < n; v++) {
    if (end[v] === start[v]) continue;
    while (run === 0) {
      on ^= 1;
      run = S.v();
    }
    run--;
    alive[v] = on;
  }
}

export function nearest({ start, end, L }, n, alive, X, Y, Z) {
  const own = new Int32Array(n).fill(-1),
    dist = new Float64Array(n).fill(Infinity),
    Q = new Int32Array(n);
  let qh = 0,
    qt = 0;
  for (let v = 0; v < n; v++)
    if (alive[v]) {
      own[v] = v;
      dist[v] = 0;
      Q[qt++] = v;
    }
  while (qh < qt)
    for (const stop = qt; qh < stop; qh++) {
      const u = Q[qh],
        o = own[u],
        ox = X[o],
        oy = Y[o],
        oz = Z[o];
      for (let k = start[u], e = end[u]; k < e; k++) {
        const w = L[k];
        if (alive[w]) continue;
        const dx = X[w] - ox,
          dy = Y[w] - oy,
          dz = Z[w] - oz,
          d = dx * dx + dy * dy + dz * dz;
        if (d < dist[w]) {
          if (own[w] < 0) Q[qt++] = w;
          dist[w] = d;
          own[w] = o;
        }
      }
    }
  return own;
}

export function candidates({ start, end, L }, v, own, mark, X, Y, Z, C, D) {
  const o = own[v];
  if (o < 0) return 0;
  let nc = 0;
  mark[o] = v;
  const x = X[v],
    y = Y[v],
    z = Z[v];
  for (let pass = 0; pass < 2; pass++) {
    const u = pass ? o : v;
    for (let k = start[u]; k < end[u]; k++) {
      const w = own[L[k]];
      if (w < 0 || mark[w] === v || nc === 16) continue;
      mark[w] = v;
      const dx = X[w] - x,
        dy = Y[w] - y,
        dz = Z[w] - z,
        d = dx * dx + dy * dy + dz * dz;
      let j = nc++;
      while (j > 0 && D[j] > d) {
        D[j + 1] = D[j];
        C[j + 1] = C[j];
        j--;
      }
      D[j + 1] = d;
      C[j + 1] = w;
    }
  }
  C[0] = o;
  return nc + 1;
}

export function replay(R, map, len, S) {
  const O = new Uint32Array(len);
  let w = 0,
    left = S.v(),
    next = left ? S.v() * 3 : -1;
  for (let i = 0; i < R.length; i += 3) {
    const a = map[R[i]],
      b = map[R[i + 1]],
      c = map[R[i + 2]];
    let on = a !== b && b !== c && a !== c;
    if (i === next) {
      on = !on;
      next = --left ? i + 3 + S.v() * 3 : -1;
    }
    if (on) {
      O[w] = a;
      O[w + 1] = b;
      O[w + 2] = c;
      w += 3;
    }
  }
  if (w !== len) throw new Error('stones: level');
  return O;
}

function level(R, n, len, X, Y, Z, S) {
  const adj = adjacency(R, n),
    alive = new Uint8Array(n),
    map = new Int32Array(n),
    { start, end } = adj;
  survivors(adj, n, alive, S.alive);
  const own = nearest(adj, n, alive, X, Y, Z),
    mark = new Int32Array(n).fill(-1),
    C = new Int32Array(18),
    D = new Float64Array(18);
  for (let v = 0; v < n; v++) {
    if (alive[v] || end[v] === start[v]) {
      map[v] = v;
      continue;
    }
    const r = S.rank.v();
    if (r === 0 && own[v] >= 0) {
      map[v] = own[v];
      continue;
    }
    const nc = candidates(adj, v, own, mark, X, Y, Z, C, D);
    map[v] = r < nc ? C[r] : v + S.far.z();
  }
  return replay(R, map, len, S.flip);
}

export const STREAMS = ['low', 'high', 'index', 'split', 'alive', 'rank', 'far', 'flip'];

export function readStones(buf) {
  const u8 = new Uint8Array(buf),
    hl = new DataView(buf).getUint32(4, true),
    H = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + hl)));
  const S = {};
  let at = 8 + hl;
  STREAMS.forEach((s, i) => {
    S[s] = new In(u8.subarray(at, (at += H.streams[i])));
  });
  const lo = S.low.b,
    hi = S.high.b,
    R = new Int32Array(lo.length);
  let w = 0;
  for (let i = 0; i < R.length; i++) {
    const x = lo[i] | (hi[i] << 8);
    R[i] = (x >>> 1) ^ -(x & 1);
  }
  const blocks = [];
  for (const m of H.blocks) {
    const n = m.n,
      lists = [firstList(new Uint32Array(m.l[0][0]), S.index)],
      dup = new Int32Array(n).fill(-1);
    for (let i = m.split, p = 0; i < n; i++) dup[i] = p += S.split.z();
    const ch = {};
    let P = null,
      N = null;
    for (const c in m.o) {
      const L = (ch[c] = []);
      for (let k = 0; k < m.o[c].length; k++) {
        if (m.k[c][k]) {
          L.push(null);
          continue;
        }
        const [mode, copy, guide, gain] = m.c[c][k];
        let G = null;
        if (mode === 2 || mode === 3) P ||= before(lists[0], n);
        else if (mode >= 4) {
          if (guide === 'n')
            G = (N ||= faceNormals(lists[0], n, ch.position[0], ch.position[1], ch.position[2], m.o.normal))[k];
          else {
            const [gc, gk] = guide.split('.');
            G = ch[gc][gk];
          }
        }
        L.push(channel(new Int32Array(n), R.subarray(w, (w += n)), n, mode, copy, dup, P, G, gain));
      }
    }
    const [X, Y, Z] = ch.position;
    for (let l = 1; l < m.l.length; l++) {
      const [len, , from] = m.l[l];
      lists.push(from < 0 ? firstList(new Uint32Array(len), S.index) : level(lists[from], n, len, X, Y, Z, S));
    }
    blocks.push({ m, ch, lists, dup });
  }
  return { meta: H.meta, blocks };
}
