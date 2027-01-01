export const probs = (n) => new Uint16Array(n).fill(32768);
export const SLOTS = 48;

const X = -2147483648;
export class Dec {
  constructor(b) {
    const c = new Uint8Array(b.length + 8);
    c.set(b);
    this.b = c;
    this.r = -1;
    this.o = 4;
    this.c = (c[0] << 24) | (c[1] << 16) | (c[2] << 8) | c[3];
  }
  bit(P, i) {
    const p = P[i],
      m = Math.imul(this.r >>> 12, p >>> 4);
    let bit;
    if ((this.c ^ X) < (m ^ X)) {
      this.r = m;
      bit = 0;
      P[i] = p + ((65536 - p) >> 5);
    } else {
      this.r = (this.r - m) | 0;
      this.c = (this.c - m) | 0;
      bit = 1;
      P[i] = p - (p >> 5);
    }
    if (this.r >>> 24 === 0) {
      this.r <<= 8;
      this.c = (this.c << 8) | this.b[this.o++];
    }
    return bit;
  }
  raw(n) {
    let v = 0;
    for (; n > 0; n--) {
      const m = (this.r >>> 1) | 0;
      v <<= 1;
      if ((this.c ^ X) < (m ^ X)) this.r = m;
      else {
        this.r = (this.r - m) | 0;
        this.c = (this.c - m) | 0;
        v |= 1;
      }
      if (this.r >>> 24 === 0) {
        this.r <<= 8;
        this.c = (this.c << 8) | this.b[this.o++];
      }
    }
    return v;
  }
  tree(P, o, n) {
    let m = 1;
    for (let i = 0; i < n; i++) m = (m << 1) | this.bit(P, o + m);
    return m - (1 << n);
  }
  mag(P, o) {
    const e = this.tree(P, o + 1, 4);
    if (e === 0) return 1;
    if (e === 15) return this.raw(24);
    let v = 2 | this.bit(P, o + 16 + e);
    if (e > 1) {
      v = (v << 1) | this.bit(P, o + 31 + e);
      if (e > 2) v = (v << (e - 2)) | this.raw(e - 2);
    }
    return v;
  }
  int(P, o) {
    if (!this.bit(P, o)) return 0;
    const s = this.bit(P, o + 1),
      v = this.mag(P, o);
    return s ? -v : v;
  }
  uint(P, o) {
    return this.bit(P, o) ? this.mag(P, o) : 0;
  }
}
