export const PB = 11,
  PM = 1 << PB;
export const TB = new Int32Array(256),
  TN = new Uint8Array(256);
for (let t = 0; t < 256; t++) {
  if (t < 16) {
    TB[t] = t;
    continue;
  }
  const n = 4 + ((t - 16) >> 2),
    m = (t - 16) & 3;
  if (n > 29) break;
  TN[t] = n - 2;
  TB[t] = (4 + m) << (n - 2);
}

export class Dec {
  constructor(tab, data) {
    this.enc = false;
    let o = 2;
    const nc = tab[0] | (tab[1] << 8);
    let used = 0;
    for (let c = 0, p = 2; c < nc; c++) {
      const ns = tab[p++];
      if (ns) used++;
      for (let i = 0; i < ns; i++) {
        p++;
        if (tab[p++] & 128) p++;
      }
    }
    const map = (this.map = new Int32Array(nc + 1024)),
      T = (this.T = new Int32Array((used + 1) << PB));
    used = 0;
    for (let c = 0; c < nc; c++) {
      const ns = tab[o++];
      if (!ns) continue;
      const base = used++ << PB;
      map[c] = base;
      let s = 0,
        at = base;
      for (let i = 0; i < ns; i++) {
        s += tab[o++];
        let f = tab[o++];
        if (f & 128) f = (f & 127) | (tab[o++] << 7);
        const e = s | ((f - 1) << 20);
        for (let j = 0; j < f; j++) T[at + j] = e | (j << 8);
        at += f;
        s++;
      }
    }
    this.b = data;
    this.o = 4;
    this.x = data[0] | (data[1] << 8) | (data[2] << 16) | (data[3] << 24);
  }
  k(c) {
    let x = this.x;
    const e = this.T[this.map[c] | (x & 2047)];
    x = (x >>> 11) * ((e >>> 20) + 1) + ((e >>> 8) & 2047);
    if (x < 65536) {
      const b = this.b;
      x = (x << 8) | b[this.o++];
      if (x < 65536) x = (x << 8) | b[this.o++];
    }
    this.x = x;
    return e & 255;
  }
  r(n) {
    if (n > 12) {
      const h = this.r(n - 12);
      return (h << 12) | this.r(12);
    }
    let x = this.x;
    const v = x & ((1 << n) - 1);
    x >>>= n;
    if (x < 65536) {
      const b = this.b;
      x = (x << 8) | b[this.o++];
      if (x < 65536) x = (x << 8) | b[this.o++];
    }
    this.x = x;
    return v;
  }
  u(c) {
    const t = this.k(c);
    return t < 16 ? t : TB[t] + this.r(TN[t]);
  }
  s(c) {
    const t = this.k(c),
      v = t < 16 ? t : TB[t] + this.r(TN[t]);
    return (v >>> 1) ^ -(v & 1);
  }
}
