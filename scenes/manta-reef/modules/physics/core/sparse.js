const HEAD = 0x32594850;
const RATES = [1, 2, 4, 8];

export class SparseCache {
  constructor(channels, out, hz, opt = {}) {
    this.hz = hz;
    this.K = opt.chunk ?? 16;
    this.frames = 0;
    this.sparse = true;
    const tolK = opt.tolerance ?? 1;
    this.ch = channels
      .filter((c) => out[c.name].length)
      .map((c) => {
        const len = out[c.name].length,
          st = c.stride,
          quant = c.quant ?? 0.001;
        const G = opt.groups?.[c.name] || defaultGroups(len / st, c.mode);
        const tol = new Float32Array(st).fill((c.tol ?? Math.max(quant * 2, opt.posTol?.[c.name] ?? posTol(c))) * tolK);
        if (c.mode === 'quat') tol.fill(0.01, 4, 8);
        else tol[st - 1] = Math.max(tol[st - 1], 0.03);
        return {
          name: c.name,
          stride: st,
          mode: c.mode,
          quant,
          jump: c.jump ?? 0.5,
          len,
          G,
          tol,
          base: out[c.name].slice(),
          scale: null,
          buf: new Int16Array((this.K + 1) * len),
          idx: [],
          pool: new Int16Array(1 << 16),
          used: 0,
          nb: 0,
        };
      });
    this.nb = 0;
  }
  _quant(c, src, row) {
    const { base, scale, len, buf } = c,
      o = row * len;
    for (let i = 0; i < len; i++) {
      const v = Math.round((src[i] - base[i]) / scale[i]);
      buf[o + i] = v > 32767 ? 32767 : v < -32767 ? -32767 : v;
    }
  }
  record(out) {
    const f = this.frames++,
      r = f % this.K;
    for (const c of this.ch) {
      let src = out[c.name];
      if (c.mode === 'quat') {
        c.tmp = c.tmp || c.base.slice();
        const T = c.tmp;
        for (let e = 0; e < c.len; e += 8) {
          const d = src[e + 4] * T[e + 4] + src[e + 5] * T[e + 5] + src[e + 6] * T[e + 6] + src[e + 7] * T[e + 7],
            sg = d < 0 ? -1 : 1;
          for (let a = 0; a < 8; a++) T[e + a] = a < 4 ? src[e + a] : sg * src[e + a];
        }
        src = T;
      }
      if (!c.scale) {
        c.scale = new Float32Array(c.stride);
        for (let a = 0; a < c.stride; a++)
          c.scale[a] =
            c.mode === 'quat' && a >= 4
              ? 1 / 2048
              : c.name === 'skins' || c.name === 'reactions'
                ? c.quant
                : a === 3
                  ? 1 / 127
                  : Math.max(c.quant, c.mode === 'particle' ? 0.002 : 0.0005);
        const s = new Float32Array(c.len);
        for (let i = 0; i < c.len; i++) s[i] = c.scale[i % c.stride];
        c.qs = s;
        c.stepQ = c.scale;
        c.tq = Array.from(c.tol, (v, a) => v / c.scale[a]);
      }
      const save = c.scale;
      c.scale = c.qs;
      this._quant(c, src, f && !r ? this.K : r);
      c.scale = save;
      if (f && !r) {
        this._chunk(c);
        c.buf.copyWithin(0, this.K * c.len, (this.K + 1) * c.len);
      }
    }
  }
  _push(c, n) {
    if (c.used + n > c.pool.length) {
      const p = new Int16Array(Math.max(c.pool.length * 2, c.used + n));
      p.set(c.pool.subarray(0, c.used));
      c.pool = p;
    }
    const o = c.used;
    c.used += n;
    return o;
  }
  _chunk(c, last = this.K) {
    const { buf: B, len, stride: st, G, tq, mode } = c,
      K = this.K;
    const part = mode === 'particle';
    for (let r = last + 1; r <= K; r++) B.copyWithin(r * len, last * len, (last + 1) * len);
    for (let g = 0; g + 1 < G.length; g++) {
      const e0 = G[g] * st,
        e1 = G[g + 1] * st;
      if (part) {
        let alive = false;
        for (let e = e0; e < e1; e += st) {
          let first = -1;
          for (let r = 0; r <= K; r++)
            if (B[r * len + e + 3] > 0) {
              first = r;
              break;
            }
          if (first < 0) {
            for (let r = 0; r <= K; r++) B.fill(0, r * len + e, r * len + e + 4);
            continue;
          }
          alive = true;
          for (let r = 0; r < first; r++) for (let a = 0; a < 3; a++) B[r * len + e + a] = B[first * len + e + a];
          for (let r = first + 1; r <= K; r++)
            if (B[r * len + e + 3] <= 0) for (let a = 0; a < 3; a++) B[r * len + e + a] = B[(r - 1) * len + e + a];
        }
        if (!alive) {
          c.idx.push(-1, 0);
          continue;
        }
      }
      let still = true;
      for (let r = 1; r <= K && still; r++)
        for (let i = e0; i < e1; i++)
          if (Math.abs(B[r * len + i] - B[i]) > tq[i % st]) {
            still = false;
            break;
          }
      let s = 0;
      if (!still) {
        for (let q = RATES.length - 1; q >= 0; q--) {
          s = RATES[q];
          if (s === 1) break;
          let ok = true;
          for (let k = 0; k < K && ok; k += s)
            for (let r = 1; r < s && ok; r++) {
              const u = r / s,
                o0 = k * len,
                o1 = (k + s) * len,
                o = (k + r) * len;
              for (let i = e0; i < e1; i++) {
                const a = B[o0 + i];
                if (Math.abs(a + (B[o1 + i] - a) * u - B[o + i]) > tq[i & (st - 1)]) {
                  ok = false;
                  break;
                }
              }
            }
          if (ok) break;
        }
      }
      const nk = s ? K / s + 1 : 1,
        w = e1 - e0;
      const o = this._push(c, nk * w);
      c.idx.push(o, s);
      for (let k = 0; k < nk; k++) c.pool.set(B.subarray(k * s * len + e0, k * s * len + e1), o + k * w);
    }
  }
  pack() {
    const r = (this.frames - 1) % this.K;
    this.nb = Math.ceil(Math.max(1, this.frames - 1) / this.K);
    for (const c of this.ch) {
      if (r || this.frames === 1) this._chunk(c, r);
      c.data = c.pool.slice(0, c.used);
      c.idx = Int32Array.from(c.idx);
      c.pool = c.buf = c.qs = null;
    }
  }
  get bytes() {
    return this.ch.reduce((a, c) => a + c.data.byteLength + c.idx.byteLength + c.base.byteLength, 0);
  }
  read(t, out) {
    const x = Math.min(Math.max(t * this.hz, 0), this.frames - 1),
      b = Math.min(this.nb - 1, Math.floor(x / this.K)),
      y = x - b * this.K;
    for (const c of this.ch) {
      const O = out[c.name],
        D = c.data,
        I = c.idx,
        G = c.G,
        ng = G.length - 1,
        base = c.base,
        S = c.scale,
        st = c.stride;
      for (let g = 0; g < ng; g++) {
        const off = I[2 * (b * ng + g)],
          s = I[2 * (b * ng + g) + 1],
          e0 = G[g] * st,
          w = G[g + 1] * st - e0;
        if (off < 0) {
          for (let i = e0; i < e0 + w; i += 4) {
            O[i] = base[i];
            O[i + 1] = base[i + 1];
            O[i + 2] = base[i + 2];
            O[i + 3] = 0;
          }
          continue;
        }
        let o0 = off,
          o1 = off,
          u = 0;
        if (s) {
          let k = Math.floor(y / s);
          if (k >= this.K / s) k = this.K / s - 1;
          u = (y - k * s) / s;
          o0 = off + k * w;
          o1 = o0 + w;
        }
        for (let e = 0; e < w; e += st) {
          let hold = false;
          if (c.mode === 'particle') {
            let j = 0;
            for (let a = 0; a < 3; a++) {
              const d = (D[o1 + e + a] - D[o0 + e + a]) * S[a];
              j += d * d;
            }
            hold = j > c.jump * c.jump;
          }
          for (let a = 0; a < st; a++) {
            const i = e + a,
              p = D[o0 + i];
            O[e0 + i] = base[e0 + i] + S[a] * (p + ((hold || c.mode === 'step') && a < 3 ? 0 : (D[o1 + i] - p) * u));
          }
          if (c.mode === 'quat') {
            const q = e0 + e + 4,
              l = Math.hypot(O[q], O[q + 1], O[q + 2], O[q + 3]) || 1;
            O[q] /= l;
            O[q + 1] /= l;
            O[q + 2] /= l;
            O[q + 3] /= l;
          }
        }
      }
    }
  }
  serialize() {
    const head = {
      frames: this.frames,
      hz: this.hz,
      K: this.K,
      nb: this.nb,
      ch: this.ch.map((c) => ({
        name: c.name,
        stride: c.stride,
        mode: c.mode,
        quant: c.quant,
        jump: c.jump,
        len: c.len,
        scale: Array.from(c.scale),
        n: c.data.length,
        ni: c.idx.length,
        G: Array.from(c.G),
      })),
    };
    const enc = new TextEncoder().encode(JSON.stringify(head)),
      hp = (enc.length + 3) & ~3;
    let size = 12 + hp;
    for (const c of this.ch) size += 4 * c.len + rateBytes(c.idx.length) + 4 * Math.ceil(c.data.length / 2);
    const buf = new Uint8Array(size),
      dv = new DataView(buf.buffer);
    dv.setUint32(0, HEAD, true);
    dv.setUint32(4, enc.length, true);
    buf.set(enc, 12);
    let o = 12 + hp;
    for (const c of this.ch) {
      buf.set(new Uint8Array(c.base.buffer, c.base.byteOffset, 4 * c.len), o);
      o += 4 * c.len;
      const rates = new Uint8Array(c.idx.length / 2);
      for (let i = 0; i < rates.length; i++) rates[i] = c.idx[2 * i] < 0 ? 255 : c.idx[2 * i + 1];
      buf.set(rates, o);
      o += rateBytes(c.idx.length);
      const D = this._delta(c, 1),
        n = D.length;
      for (let i = 0; i < n; i++) {
        buf[o + i] = D[i] & 255;
        buf[o + n + i] = (D[i] >> 8) & 255;
      }
      o += 4 * Math.ceil(n / 2);
    }
    return buf.buffer;
  }
  _delta(c, sign) {
    const D = sign > 0 ? c.data.slice() : c.data,
      ng = c.G.length - 1;
    for (let i = 0; i < c.idx.length; i += 2) {
      const off = c.idx[i],
        s = c.idx[i + 1];
      if (off < 0 || !s) continue;
      const g = (i / 2) % ng,
        w = (c.G[g + 1] - c.G[g]) * c.stride,
        n = (this.K / s + 1) * w;
      if (sign > 0) for (let k = n - 1; k >= w; k--) D[off + k] -= D[off + k - w];
      else for (let k = w; k < n; k++) D[off + k] += D[off + k - w];
    }
    return D;
  }
  static load(ab) {
    const buf =
        ab instanceof ArrayBuffer
          ? new Uint8Array(ab)
          : new Uint8Array(ab.buffer.slice(ab.byteOffset, ab.byteOffset + ab.byteLength)),
      dv = new DataView(buf.buffer);
    const hl = dv.getUint32(4, true),
      h = JSON.parse(new TextDecoder().decode(buf.subarray(12, 12 + hl)));
    const C = Object.assign(Object.create(SparseCache.prototype), {
      frames: h.frames,
      hz: h.hz,
      K: h.K,
      nb: h.nb,
      ch: h.ch,
      sparse: true,
    });
    let o = 12 + ((hl + 3) & ~3);
    for (const c of C.ch) {
      c.scale = Float32Array.from(c.scale);
      c.base = new Float32Array(buf.buffer, o, c.len);
      o += 4 * c.len;
      c.idx = new Int32Array(c.ni);
      const ng = c.G.length - 1;
      let off = 0;
      for (let i = 0; i < c.ni / 2; i++) {
        const r = buf[o + i],
          g = i % ng;
        if (r === 255) {
          c.idx[2 * i] = -1;
          continue;
        }
        c.idx[2 * i] = off;
        c.idx[2 * i + 1] = r;
        off += (r ? C.K / r + 1 : 1) * (c.G[g + 1] - c.G[g]) * c.stride;
      }
      o += rateBytes(c.ni);
      const n = c.n;
      c.data = new Int16Array(n);
      for (let i = 0; i < n; i++) c.data[i] = buf[o + i] | (buf[o + n + i] << 8);
      o += 4 * Math.ceil(n / 2);
      C._delta(c, -1);
    }
    return C;
  }
}
function defaultGroups(n, mode) {
  const g = mode === 'lerp' ? 8 : 1,
    G = [];
  for (let i = 0; i < n; i += g) G.push(i);
  G.push(n);
  return G;
}
function posTol(c) {
  return { strands: 0.002, soft: 0.001, bodies: 0.001, particles: 0.015, drift: 0.02, strandNormals: 0.2 }[c.name] ?? 0;
}
const rateBytes = (n) => (n / 2 + 3) & ~3;
