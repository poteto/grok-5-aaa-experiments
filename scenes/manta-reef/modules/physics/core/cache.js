export class Cache {
  constructor(channels, out, frames, hz) {
    this.frames = frames;
    this.hz = hz;
    this.ch = channels
      .filter((c) => out[c.name].length)
      .map((c) => {
        const len = out[c.name].length;
        return {
          name: c.name,
          stride: c.stride,
          mode: c.mode,
          quant: c.quant ?? 0.001,
          jump: c.jump ?? 0.5,
          len,
          base: new Float32Array(len),
          scale: new Float32Array(len),
          data: new Int16Array(len * frames),
        };
      });
    this.raw = [];
  }
  record(out) {
    this.raw.push(this.ch.map((c) => out[c.name].slice()));
  }
  pack() {
    this.frames = this.raw.length;
    this.ch.forEach((c, ci) => {
      c.data = new Int16Array(c.len * this.frames);
      c.base.set(this.raw[0][ci]);
      for (let e = 0; e < c.len; e += c.stride)
        for (let a = 0; a < c.stride; a++) {
          const i = e + a;
          let mx = 0;
          const b = c.base[i];
          for (let f = 0; f < this.frames; f++) {
            const d = Math.abs(this.raw[f][ci][i] - b);
            if (d > mx) mx = d;
          }
          const q =
            c.mode === 'quat' && a >= 4 ? 1 / 4096 : a === 3 && c.stride === 4 ? Math.max(c.quant, 1 / 255) : c.quant;
          const sc = Math.max(q, mx / 32000);
          c.scale[i] = mx === 0 ? 0 : sc;
          if (mx)
            for (let f = 0; f < this.frames; f++) c.data[f * c.len + i] = Math.round((this.raw[f][ci][i] - b) / sc);
        }
    });
    this.raw = null;
  }
  read(t, out) {
    const x = Math.min(Math.max(t * this.hz, 0), this.frames - 1),
      f = Math.min(this.frames - 1, Math.floor(x)),
      u = x - f,
      g = Math.min(this.frames - 1, f + 1);
    for (const c of this.ch) {
      const O = out[c.name],
        D = c.data,
        B = c.base,
        S = c.scale,
        o0 = f * c.len,
        o1 = g * c.len,
        st = c.stride;
      if (c.mode === 'lerp') {
        for (let i = 0; i < c.len; i++) {
          const a = D[o0 + i];
          O[i] = B[i] + S[i] * (a + (D[o1 + i] - a) * u);
        }
        continue;
      }
      for (let e = 0; e < c.len; e += st) {
        let v = u;
        if (c.mode === 'step') v = 0;
        else if (c.mode === 'particle' || c.mode === 'slot') {
          const wa = B[e + st - 1] + S[e + st - 1] * D[o0 + e + st - 1],
            wb = B[e + st - 1] + S[e + st - 1] * D[o1 + e + st - 1];
          let j2 = 0;
          for (let a = 0; a < 3; a++) {
            const d = S[e + a] * (D[o1 + e + a] - D[o0 + e + a]);
            j2 += d * d;
          }
          if (wa <= 0 && wb > 0) {
            for (let a = 0; a < st; a++) O[e + a] = B[e + a] + S[e + a] * D[o1 + e + a];
            O[e + st - 1] = wb * u;
            continue;
          }
          if (wb <= 0 || j2 > c.jump * c.jump) {
            for (let a = 0; a < st; a++) O[e + a] = B[e + a] + S[e + a] * D[o0 + e + a];
            if (wb <= 0) O[e + st - 1] = wa * (1 - u);
            continue;
          }
        }
        for (let a = 0; a < st; a++) {
          const i = e + a,
            p = D[o0 + i];
          O[i] = B[i] + S[i] * (p + (D[o1 + i] - p) * v);
        }
        if (c.mode === 'quat') {
          let dp = 0;
          for (let a = 4; a < 8; a++)
            dp += (B[e + a] + S[e + a] * D[o0 + e + a]) * (B[e + a] + S[e + a] * D[o1 + e + a]);
          if (dp < 0)
            for (let a = 4; a < 8; a++) {
              const p = B[e + a] + S[e + a] * D[o0 + e + a],
                q = -(B[e + a] + S[e + a] * D[o1 + e + a]);
              O[e + a] = p + (q - p) * v;
            }
          const l = Math.hypot(O[e + 4], O[e + 5], O[e + 6], O[e + 7]) || 1;
          for (let a = 4; a < 8; a++) O[e + a] /= l;
        }
      }
    }
  }
  serialize() {
    const head = {
      frames: this.frames,
      hz: this.hz,
      ch: this.ch.map(({ name, stride, mode, quant, jump, len }) => ({ name, stride, mode, quant, jump, len })),
    };
    const hj = new TextEncoder().encode(JSON.stringify(head)),
      hp = (hj.length + 3) & ~3;
    const parts = [];
    let size = 12 + hp;
    for (const c of this.ch) {
      const idx = [];
      for (let i = 0; i < c.len; i++) if (c.scale[i]) idx.push(i);
      const F = this.frames,
        n = idx.length * F,
        lo = new Uint8Array(n),
        hi = new Uint8Array(n);
      idx.forEach((i, k) => {
        let p = 0;
        for (let f = 0; f < F; f++) {
          const v = c.data[f * c.len + i],
            d = (v - p) & 0xffff;
          p = v;
          lo[k * F + f] = d & 255;
          hi[k * F + f] = d >> 8;
        }
      });
      parts.push(
        new Uint8Array(c.base.buffer),
        new Uint8Array(c.scale.buffer),
        lo,
        new Uint8Array(((n + 3) & ~3) - n),
        hi,
        new Uint8Array(((n + 3) & ~3) - n),
      );
    }
    for (const p of parts) size += p.length;
    const buf = new Uint8Array(size),
      dv = new DataView(buf.buffer);
    dv.setUint32(0, 0x31594850, true);
    dv.setUint32(4, hj.length, true);
    dv.setUint32(8, size, true);
    buf.set(hj, 12);
    let o = 12 + hp;
    for (const p of parts) {
      buf.set(p, o);
      o += p.length;
    }
    return buf.buffer;
  }
  static load(ab) {
    const buf =
      ab instanceof ArrayBuffer
        ? new Uint8Array(ab)
        : new Uint8Array(ab.buffer.slice(ab.byteOffset, ab.byteOffset + ab.byteLength));
    const dv = new DataView(buf.buffer);
    if (dv.getUint32(0, true) !== 0x31594850) throw new Error('not a physics cache');
    const hl = dv.getUint32(4, true),
      head = JSON.parse(new TextDecoder().decode(buf.subarray(12, 12 + hl)));
    const C = Object.create(Cache.prototype);
    C.frames = head.frames;
    C.hz = head.hz;
    C.ch = head.ch;
    let o = 12 + ((hl + 3) & ~3);
    for (const c of C.ch) {
      c.base = new Float32Array(buf.buffer, o, c.len);
      o += c.len * 4;
      c.scale = new Float32Array(buf.buffer, o, c.len);
      o += c.len * 4;
      c.data = new Int16Array(c.len * C.frames);
      const idx = [];
      for (let i = 0; i < c.len; i++) if (c.scale[i]) idx.push(i);
      const F = C.frames,
        n = idx.length * F,
        np = (n + 3) & ~3;
      idx.forEach((i, k) => {
        let p = 0;
        for (let f = 0; f < F; f++) {
          const j = k * F + f;
          p = ((p + (buf[o + j] | (buf[o + np + j] << 8))) << 16) >> 16;
          c.data[f * c.len + i] = p;
        }
      });
      o += 2 * np;
    }
    return C;
  }
}
