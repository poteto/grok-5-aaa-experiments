const NL = 5;

const scratch = [];
function room(k, n) {
  let a = scratch[k];
  if (!a || a.length < n) a = scratch[k] = new Int32Array(Math.max(n, 1 << 16));
  return a;
}
export function release() {
  scratch.length = 0;
}

class In {
  constructor(b, n = 0) {
    this.b = b;
    this.n = n;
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

function runs(b, n, m, I, X) {
  let last = -1,
    x,
    c,
    s;
  for (let i = 0, e = I.length; i < e;) {
    x = b[n++];
    if (x >= 128) {
      x &= 127;
      s = 7;
      do {
        c = b[n++];
        x |= (c & 127) << s;
        s += 7;
      } while (c & 128);
    }
    const t = last + 1 + ((x >>> 1) ^ -(x & 1));
    x = b[m++];
    if (x >= 128) {
      x &= 127;
      s = 7;
      do {
        c = b[m++];
        x |= (c & 127) << s;
        s += 7;
      } while (c & 128);
    }
    last = t + x;
    let q = t * 3;
    const end = i + (x + 1) * 3;
    if (end > e || q < 0 || last * 3 >= e) throw new Error('run');
    while (i < end) {
      X[i] = I[q];
      X[i + 1] = I[q + 1];
      X[i + 2] = I[q + 2];
      i += 3;
      q += 3;
    }
  }
  return m;
}

const same = (V, a, b) =>
  a === b || (V[a * 3] === V[b * 3] && V[a * 3 + 1] === V[b * 3 + 1] && V[a * 3 + 2] === V[b * 3 + 2]);

function owners(vc, X, R, nC) {
  for (let c = 0; c < nC; c++) {
    const s = R[c * NL * 2],
      e = s + R[c * NL * 2 + 1];
    for (let i = s; i < e; i++) vc[X[i]] = c;
  }
}
function gather(I, V, deg, vc, need, map, T) {
  let n = 0;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i];
    if (!need[vc[a]]) continue;
    const p = I[i + 1],
      c = I[i + 2];
    if (deg && (same(V, a, p) || same(V, p, c) || same(V, a, c))) continue;
    map[a] = a;
    map[p] = p;
    map[c] = c;
    T[n] = a;
    T[n + 1] = p;
    T[n + 2] = c;
    n += 3;
  }
  return n;
}
function merges(b, ga, gb, cnt, map) {
  let u = -1,
    x,
    y,
    s;
  for (let i = 0; i < cnt; i++) {
    x = b[ga++];
    if (x >= 128) {
      x &= 127;
      s = 7;
      do {
        y = b[ga++];
        x |= (y & 127) << s;
        s += 7;
      } while (y & 128);
    }
    u += 1 + x;
    x = b[gb++];
    if (x >= 128) {
      x &= 127;
      s = 7;
      do {
        y = b[gb++];
        x |= (y & 127) << s;
        s += 7;
      } while (y & 128);
    }
    map[u] = u + ((x >>> 1) ^ -(x & 1));
  }
  return gb;
}
function copyLevel(I, vc, fill, X) {
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i],
      p = I[i + 1],
      c = I[i + 2];
    let o = vc[a];
    if (vc[p] < o) o = vc[p];
    if (vc[c] < o) o = vc[c];
    const f = fill[o];
    if (f >= 0) {
      X[f] = a;
      X[f + 1] = p;
      X[f + 2] = c;
      fill[o] = f + 3;
    }
  }
}
function stepLinked(T, n, L, map, vc, need, fill, X) {
  let w = 0;
  for (let i = 0; i < n; i += 3) {
    const a0 = T[i];
    if (need[vc[a0]] < L) continue;
    const a = map[a0],
      p = map[T[i + 1]],
      c = map[T[i + 2]];
    if (a === p || p === c || a === c) continue;
    T[w] = a;
    T[w + 1] = p;
    T[w + 2] = c;
    w += 3;
    let o = vc[a];
    const o1 = vc[p],
      o2 = vc[c];
    o = o1 < o ? o1 : o;
    o = o2 < o ? o2 : o;
    const f = fill[o];
    if (f >= 0) {
      X[f] = a;
      X[f + 1] = p;
      X[f + 2] = c;
      fill[o] = f + 3;
    }
  }
  return w;
}
function step(T, n, L, map, vc, need, fill, X) {
  let w = 0;
  for (let i = 0; i < n; i += 3) {
    const a0 = T[i],
      o = vc[a0];
    if (need[o] < L) continue;
    const a = map[a0],
      p = map[T[i + 1]],
      c = map[T[i + 2]];
    if (a === p || p === c || a === c) continue;
    T[w] = a;
    T[w + 1] = p;
    T[w + 2] = c;
    w += 3;
    const f = fill[o];
    if (f >= 0) {
      X[f] = a;
      X[f + 1] = p;
      X[f + 2] = c;
      fill[o] = f + 3;
    }
  }
  return w;
}

function levels(r, g, X, R, keep, link, nC, linked, deg, kinds) {
  const I = g.index,
    V = g.position,
    nv = V.length / 3;
  const vc = room(0, nv),
    map = room(1, nv),
    T = room(2, I.length),
    need = new Uint8Array(nC),
    fill = new Int32Array(nC);
  owners(vc, X, R, nC);
  for (let c = 0; c < nC; c++) need[c] = 32 - Math.clz32(keep[c]);
  if (linked) {
    for (let c = 0; c < nC; c++) if (need[c] > need[link[c]]) need[link[c]] = need[c];
    for (let c = 0; c < nC; c++) need[c] = need[link[c]];
  }
  let n = gather(I, V, deg, vc, need, map, T);
  for (let L = 1; L < NL; L++) {
    const kind = (kinds >> ((L - 1) * 2)) & 3;
    if (!kind) continue;
    for (let c = 0; c < nC; c++) fill[c] = keep[c] & (1 << (L - 1)) ? R[(c * NL + L) * 2] : -1;
    if (kind === 1) copyLevel(I, vc, fill, X);
    else {
      const cnt = r.v(),
        len = r.v();
      r.n = merges(r.b, r.n, r.n + len, cnt, map);
      n = (linked ? stepLinked : step)(T, n, L, map, vc, need, fill, X);
    }
    for (let c = 0; c < nC; c++)
      if (fill[c] >= 0) {
        const k = (c * NL + L) * 2;
        if (fill[c] !== R[k] + R[k + 1]) throw new Error('level');
      }
  }
}

export function unpack(g, bytes, given) {
  const I = g.index,
    r = new In(bytes, 1),
    nC = r.v(),
    total = r.v();
  if (total > I.length * NL || nC > I.length) throw new Error('size');
  let bb = given;
  if (r.v()) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset + r.n, 80),
      q = [];
    for (let i = 0; i < 10; i++) q.push(dv.getFloat64(i * 8, true));
    r.n += 80;
    bb ||= { center: [q[0], q[1], q[2]], radius: q[3], min: [q[4], q[5], q[6]], max: [q[7], q[8], q[9]] };
  }
  if (!bb) throw new Error('bounds');
  const ranges = new Uint32Array(nC * NL * 2),
    link = new Uint32Array(nC),
    index = new Uint32Array(total),
    flags = new Uint8Array(nC);
  let prev = 0,
    w = 0;
  for (let c = 0; c < nC; c++) {
    prev += r.z();
    ranges[c * NL * 2] = w;
    ranges[c * NL * 2 + 1] = prev * 3;
    w += prev * 3;
  }
  if (w !== I.length) throw new Error('count');
  const gl = r.v();
  r.n = runs(bytes, r.n, r.n + gl, I, index);
  for (let c = 0; c < nC; c++) link[c] = c - r.v();
  for (let c = 0; c < nC; c++) flags[c] = r.v();
  const mode = r.v(),
    keep = mode ? bytes.subarray(r.n, (r.n += nC)) : new Uint8Array(nC);
  for (let L = 1; L < NL; L++)
    for (let c = 0; c < nC; c++) {
      const k = (c * NL + L) * 2;
      if (keep[c] & (1 << (L - 1))) {
        const n = r.v() * 3;
        ranges[k] = w;
        ranges[k + 1] = n;
        w += n;
      } else {
        ranges[k] = ranges[k - 2];
        ranges[k + 1] = ranges[k - 1];
      }
    }
  if (w !== total) throw new Error('total');
  if (mode) levels(r, g, index, ranges, keep, link, nC, !!(mode & 2), !!(mode & 4), mode >> 3);
  return { nC, bb, ranges, link, index, flags, at: r.n };
}

export function boxAndStamp(V, U, W, I, s, e, B, k, S, j) {
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity,
    sw = 0,
    h = 0x811c9dc5 | 0;
  if (W)
    for (let i = s; i < e; i++) {
      const v = I[i],
        o = v * 3,
        x = V[o],
        y = V[o + 1],
        z = V[o + 2];
      h = Math.imul(h ^ U[o], 0x01000193) ^ U[o + 1];
      h = Math.imul(h ^ U[o + 2], 0x01000193);
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
      const q = W[v * 4];
      if (q > sw) sw = q;
    }
  else
    for (let i = s; i < e; i++) {
      const o = I[i] * 3,
        x = V[o],
        y = V[o + 1],
        z = V[o + 2];
      h = Math.imul(h ^ U[o], 0x01000193) ^ U[o + 1];
      h = Math.imul(h ^ U[o + 2], 0x01000193);
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
  B[k] = (x0 + x1) / 2;
  B[k + 1] = (y0 + y1) / 2;
  B[k + 2] = (z0 + z1) / 2;
  B[k + 3] = (x1 - x0) / 2;
  B[k + 4] = (y1 - y0) / 2;
  B[k + 5] = (z1 - z0) / 2;
  B[k + 6] = sw * sw;
  S[j] = h;
}
