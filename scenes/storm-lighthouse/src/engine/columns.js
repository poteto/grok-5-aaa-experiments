const bits = (a) => new Uint32Array(a.buffer, a.byteOffset, a.length);

export function packColumns(a, lanes, per) {
  if (!(a instanceof Float32Array) || !per || a.length % (lanes * per) || a.length < lanes * per * 4) return a;
  const U = bits(a),
    n = a.length / lanes,
    HS = 1 << 15,
    key = new Uint32Array(HS),
    val = new Int32Array(HS),
    tab = new Uint32Array(HS / 2);
  const codes = [],
    tabs = [];
  let bytes = 0;
  for (let l = 0; l < lanes; l++) {
    val.fill(-1);
    let c = new Uint16Array(n),
      k = 0,
      last = U[l] ^ 1,
      code = 0;
    for (let i = 0, o = l; i < n; i++, o += lanes) {
      const x = U[o];
      if (x !== last) {
        let h = Math.imul(x, 0x9e3779b1) >>> 17;
        while (val[h] >= 0 && key[h] !== x) h = (h + 1) & (HS - 1);
        if (val[h] < 0) {
          if (k === tab.length) return a;
          key[h] = x;
          val[h] = k;
          tab[k++] = x;
        }
        last = x;
        code = val[h];
      }
      c[i] = code;
    }
    if (k <= 256) {
      const b = new Uint8Array(n);
      for (let i = 0; i < n; i++) b[i] = c[i];
      c = b;
    }
    codes.push(c);
    tabs.push(new Float32Array(tab.slice(0, k).buffer));
    bytes += c.byteLength + k * 4;
  }
  return bytes < a.byteLength * 0.75 ? { packed: true, length: a.length, lanes, per, codes, tabs } : a;
}

export function packStream(S) {
  const per = S.head.core.nx * S.head.core.nz;
  S.core = packColumns(S.core, 4, per);
  S.sunk = packColumns(S.sunk, 1, per);
  if (S.state) S.state = packColumns(S.state, 4, per);
  if (S.surge) S.surge = packColumns(S.surge, 1, per);
  if (S.wet?.data) S.wet.data = packColumns(S.wet.data, 4, per);
  return S;
}

function expand(P, out, s, n, d) {
  const { lanes, codes, tabs } = P;
  if (lanes === 4) {
    const a = codes[0],
      b = codes[1],
      c = codes[2],
      e = codes[3],
      A = tabs[0],
      B = tabs[1],
      C = tabs[2],
      E = tabs[3];
    for (let i = s, o = d, end = s + n; i < end; i++, o += 4) {
      out[o] = A[a[i]];
      out[o + 1] = B[b[i]];
      out[o + 2] = C[c[i]];
      out[o + 3] = E[e[i]];
    }
    return;
  }
  for (let l = 0; l < lanes; l++) {
    const c = codes[l],
      t = tabs[l];
    for (let i = 0, o = d + l; i < n; i++, o += lanes) out[o] = t[c[s + i]];
  }
}

class Columns {
  constructor(P) {
    Object.assign(this, P);
    this.w = P.lanes * P.per;
    this.out = new Float32Array(this.w * 2);
    this.f = -1;
    this.edits = null;
    this.on = false;
  }
  get(i) {
    const l = i % this.lanes;
    return this.tabs[l][this.codes[l][(i - l) / this.lanes]];
  }
  pair(f) {
    if (f === this.f) return this.out;
    const { out, w } = this;
    if (f === this.f + 1 && this.f >= 0) out.copyWithin(0, w);
    else this.fill(f, 0);
    this.fill(f + 1, w);
    this.f = f;
    return out;
  }
  all() {
    const a = new Float32Array(this.length);
    expand(this, a, 0, this.length / this.lanes, 0);
    return a;
  }
  edit(at, v) {
    for (let k = 1; k < at.length; k++) if (at[k] < at[k - 1]) return false;
    const F = this.length / this.w,
      start = new Uint32Array(F + 1);
    let k = 0;
    for (let g = 0; g <= F; g++) {
      start[g] = k;
      while (k < at.length && at[k] < (g + 1) * this.w) k++;
    }
    this.edits = { at, v, start };
    return true;
  }
  swap() {
    this.on = !this.on;
    this.f = -1;
  }
  fill(g, d) {
    expand(this, this.out, g * this.per, this.per, d);
    if (this.on) {
      const { at, v, start } = this.edits,
        b = g * this.w - d;
      for (let k = start[g]; k < start[g + 1]; k++) this.out[at[k] - b] = v[k];
    }
  }
}

export const columns = (a) => (a?.packed ? new Columns(a) : a);
export const colAt = (a, i) => (a.packed ? a.get(i) : a[i]);

export const colPair = (a, f, w) => (a.packed ? [a.pair(f), 0] : [a, f * w]);
export function writePair(q, buf, off, a, f, w) {
  if (a.packed) q.writeBuffer(buf, off, a.pair(f), 0, w * 2);
  else q.writeBuffer(buf, off, a, f * w, w * 2);
}
