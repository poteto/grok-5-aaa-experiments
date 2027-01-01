class Writer {
  constructor(n = 1 << 16) {
    this.b = new Uint8Array(n);
    this.dv = new DataView(this.b.buffer);
    this.n = 0;
  }
  need(k) {
    if (this.n + k <= this.b.length) return;
    let c = this.b.length * 2;
    while (c < this.n + k) c *= 2;
    const b = new Uint8Array(c);
    b.set(this.b);
    this.b = b;
    this.dv = new DataView(b.buffer);
  }
  u8(v) {
    this.need(1);
    this.b[this.n++] = v;
  }
  u32(v) {
    this.need(4);
    this.dv.setUint32(this.n, v, true);
    this.n += 4;
  }
  f64(v) {
    this.need(8);
    this.dv.setFloat64(this.n, v, true);
    this.n += 8;
  }
  var(v) {
    this.need(6);
    while (v >= 128) {
      this.b[this.n++] = (v % 128) | 128;
      v = Math.floor(v / 128);
    }
    this.b[this.n++] = v;
  }
  zig(v) {
    this.var(v >= 0 ? v * 2 : -v * 2 - 1);
  }
  str(s) {
    const e = new TextEncoder().encode(s || '');
    this.var(e.length);
    this.need(e.length);
    this.b.set(e, this.n);
    this.n += e.length;
  }
}
const Q = 16384;

export class Track {
  constructor(world, fps = 30, opts = {}) {
    this.world = world || null;
    this.fps = fps;
    this.quantum = opts.quantum ?? 0.002;
    this.softQuantum = opts.softQuantum ?? this.quantum;
    this.loop = !!opts.loop;
    this.frames = 0;
    this.t0 = 0;
    this.bodies = [];
    this.ropes = [];
    this.cloths = [];
    this.softs = [];
    if (world) {
      const src = world.bodies.filter((b) => !b.isStatic || opts.includeStatic);
      this.src = { b: src, r: world.ropes.slice(), c: world.cloths.slice(), s: (world.softs || []).slice() };
      this.softs = this.src.s.map((s) => ({ name: s.name, n: s.n, nu: s.nu, nv: s.nv }));
      this.S = this.softs.map(() => []);
      this.bodies = src.map((b) => ({ name: b.name }));
      this.ropes = this.src.r.map((r) => ({ name: r.name, n: r.n, nu: r.n, nv: 1 }));
      this.cloths = this.src.c.map((c) => ({ name: c.name, n: c.n, nu: c.nu, nv: c.nv }));
      this.B = [];
      this.R = this.ropes.map(() => []);
      this.C = this.cloths.map(() => []);
    }
    this.default = null;
  }
  get duration() {
    return this.frames > 1 ? (this.frames - 1) / this.fps : 0;
  }
  get bodyCount() {
    return this.bodies.length;
  }
  record() {
    if (this.frames === 0) this.t0 = this.world.time;
    this.frames++;
    this.src.b.forEach((b, i) => {
      const o = (this.frames - 1) * 12 * this.bodies.length + i * 12,
        B = this.B;
      let s = 1;
      if (this.frames > 1) {
        const p = o - 12 * this.bodies.length;
        if (B[p + 3] * b.quat[0] + B[p + 4] * b.quat[1] + B[p + 5] * b.quat[2] + B[p + 6] * b.quat[3] < 0) s = -1;
      }
      B.push(
        b.pos[0],
        b.pos[1],
        b.pos[2],
        s * b.quat[0],
        s * b.quat[1],
        s * b.quat[2],
        s * b.quat[3],
        b.squash,
        b.contact[0],
        b.contact[1],
        b.contact[2],
        b.submersion,
      );
    });
    this.src.r.forEach((r, i) => this.R[i].push(Float32Array.from(r.pos)));
    this.src.c.forEach((c, i) => this.C[i].push(Float32Array.from(c.pos)));
    this.src.s.forEach((c, i) => this.S[i].push(Float32Array.from(c.pos)));
  }
  flat(chunks) {
    if (!Array.isArray(chunks)) return chunks;
    const f = new Float32Array(chunks.reduce((s, c) => s + c.length, 0));
    let o = 0;
    for (const c of chunks) {
      f.set(c, o);
      o += c.length;
    }
    return f;
  }
  encChan(W, data, nch, q) {
    const prev = new Float64Array(nch),
      pd = new Float64Array(nch);
    for (let c = 0; c < nch; c++)
      for (let f = 0; f < this.frames; f++) {
        const v = Math.round(data[f * nch + c] / q),
          d = f ? v - prev[c] : v;
        W.zig(f > 1 ? d - pd[c] : d);
        prev[c] = v;
        pd[c] = d;
      }
  }
  encode() {
    const W = new Writer(),
      nb = this.bodies.length,
      F = this.frames;
    W.u8(80);
    W.u8(84);
    W.u8(82);
    W.u8(this.softs.length ? 2 : 1);
    W.f64(this.fps);
    W.f64(this.t0);
    W.f64(this.quantum);
    W.f64(this.softQuantum);
    W.u32(F);
    W.u32(nb);
    W.u32(this.ropes.length);
    W.u32(this.cloths.length);
    if (this.softs.length) W.u32(this.softs.length);
    for (const b of this.bodies) W.str(b.name);
    for (const r of this.ropes.concat(this.cloths, this.softs)) {
      W.str(r.name);
      W.var(r.nu);
      W.var(r.nv);
    }
    if (F) {
      for (let i = 0; i < nb; i++) {
        const ch = new Float64Array(F * 12);
        for (let f = 0; f < F; f++) for (let c = 0; c < 12; c++) ch[c * F + f] = this.B[(f * nb + i) * 12 + c];
        for (let c = 0; c < 12; c++) this.encChan(W, ch.subarray(c * F, c * F + F), 1, scale(c, this.quantum));
      }
      for (const r of this.R.concat(this.C, this.S || [])) this.encChan(W, this.flat(r), r[0].length, this.softQuantum);
    }
    return W.b.slice(0, W.n);
  }
  static decode(u8) {
    if (!(u8 instanceof Uint8Array)) u8 = new Uint8Array(u8);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (u8[0] !== 80 || u8[1] !== 84 || u8[2] !== 82 || (u8[3] !== 1 && u8[3] !== 2)) throw new Error('not a Track');
    let p = 4;
    const f64 = () => {
        const v = dv.getFloat64(p, true);
        p += 8;
        return v;
      },
      u32 = () => {
        const v = dv.getUint32(p, true);
        p += 4;
        return v;
      };
    const vr = () => {
      let v = 0,
        m = 1,
        b;
      do {
        b = u8[p++];
        v += (b & 127) * m;
        m *= 128;
      } while (b & 128);
      return v;
    };
    const zig = () => {
      const v = vr();
      return v % 2 ? -(v + 1) / 2 : v / 2;
    };
    const td = new TextDecoder(),
      str = () => {
        const n = vr();
        p += n;
        return td.decode(u8.subarray(p - n, p));
      };
    const t = new Track(null, f64());
    t.t0 = f64();
    t.quantum = f64();
    t.softQuantum = f64();
    const F = (t.frames = u32()),
      nb = u32(),
      nr = u32(),
      nc = u32(),
      ns = u8[3] === 2 ? u32() : 0;
    for (let i = 0; i < nb; i++) t.bodies.push({ name: str() });
    const rd = () => {
      const name = str(),
        nu = vr(),
        nv = vr();
      return { name, nu, nv, n: nu * nv };
    };
    for (let i = 0; i < nr; i++) t.ropes.push(rd());
    for (let i = 0; i < nc; i++) t.cloths.push(rd());
    for (let i = 0; i < ns; i++) t.softs.push(rd());
    const chan = (out, nch, c, q, off) => {
      let v = 0,
        d = 0;
      for (let f = 0; f < F; f++) {
        const r = zig();
        if (f === 0) v = r;
        else {
          d = f === 1 ? r : d + r;
          v += d;
        }
        out[f * nch + c + off] = v * q;
      }
    };
    t.B = new Float64Array(F * nb * 12);
    for (let i = 0; i < nb; i++) for (let c = 0; c < 12; c++) chan(t.B, nb * 12, c, scale(c, t.quantum), i * 12);
    const soft = (m) => {
      const out = new Float32Array(F * m.n * 3);
      for (let c = 0; c < m.n * 3; c++) chan(out, m.n * 3, c, t.softQuantum, 0);
      return out;
    };
    t.R = t.ropes.map(soft);
    t.C = t.cloths.map(soft);
    t.S = t.softs.map(soft);
    return t;
  }
  createSample() {
    const nb = this.bodies.length;
    const o = {
      bodies: new Float32Array(nb * 7),
      extras: new Float32Array(nb * 4),
      submersion: new Float32Array(nb),
      ropes: this.ropes.map((r) => new Float32Array(r.n * 3)),
      cloths: this.cloths.map((c) => new Float32Array(c.n * 3)),
      softs: this.softs.map((c) => new Float32Array(c.n * 3)),
    };
    return o;
  }
  toTable() {
    const s = this.createSample(),
      parts = (q) => [q.bodies, ...q.ropes, ...q.cloths, ...q.softs],
      size = parts(s).reduce((a, b) => a + b.length, 0);
    const data = new Float32Array(size * this.frames);
    for (let f = 0; f < this.frames; f++) {
      let o = f * size;
      for (const a of parts(this.sample(this.t0 + f / this.fps, s))) {
        data.set(a, o);
        o += a.length;
      }
    }
    return { data, frames: this.frames, size, t0: this.t0, rate: this.fps };
  }
  bodyIndex(name) {
    return this.bodies.findIndex((b) => b.name === name);
  }
  sample(t, out) {
    out ||= this.default ||= this.createSample();
    if (!this.frames) return out;
    if (Array.isArray(this.B) && this._F !== this.frames) {
      this._B = Float64Array.from(this.B);
      this._R = this.R.map((r) => this.flat(r));
      this._C = this.C.map((r) => this.flat(r));
      this._S = this.S.map((r) => this.flat(r));
      this._F = this.frames;
    }
    const B = this._F === this.frames ? this._B : this.B,
      R = this._R || this.R,
      C = this._C || this.C;
    if (this.loop && this.duration > 0)
      t = this.t0 + ((((t - this.t0) % this.duration) + this.duration) % this.duration);
    let x = (t - this.t0) * this.fps;
    x = x < 0 ? 0 : x > this.frames - 1 ? this.frames - 1 : x;
    const f0 = Math.min(Math.floor(x), Math.max(0, this.frames - 2)),
      f1 = Math.min(this.frames - 1, f0 + 1),
      u = x - f0,
      nb = this.bodies.length;
    for (let i = 0; i < nb; i++) {
      const a = (f0 * nb + i) * 12,
        b = (f1 * nb + i) * 12,
        o = i * 7,
        O = out.bodies;
      for (let k = 0; k < 3; k++) O[o + k] = B[a + k] + (B[b + k] - B[a + k]) * u;
      const sg = B[a + 3] * B[b + 3] + B[a + 4] * B[b + 4] + B[a + 5] * B[b + 5] + B[a + 6] * B[b + 6] < 0 ? -1 : 1;
      let l = 0;
      for (let k = 3; k < 7; k++) {
        const v = B[a + k] * (1 - u) + sg * B[b + k] * u;
        O[o + k] = v;
        l += v * v;
      }
      l = 1 / (Math.sqrt(l) || 1);
      for (let k = 3; k < 7; k++) O[o + k] *= l;
      if (out.extras)
        for (let k = 0; k < 4; k++) out.extras[i * 4 + k] = B[a + 7 + k] + (B[b + 7 + k] - B[a + 7 + k]) * u;
      if (out.submersion) out.submersion[i] = B[a + 11] + (B[b + 11] - B[a + 11]) * u;
    }
    lerpAll(R, out.ropes, f0, f1, u);
    lerpAll(C, out.cloths, f0, f1, u);
    lerpAll(this._S || this.S, out.softs, f0, f1, u);
    return out;
  }
}
function lerpAll(S, D, f0, f1, u) {
  if (!D) return;
  for (let i = 0; i < S.length; i++) {
    const s = S[i],
      d = D[i],
      n = d.length,
      a = f0 * n,
      b = f1 * n;
    for (let k = 0; k < n; k++) d[k] = s[a + k] + (s[b + k] - s[a + k]) * u;
  }
}
function scale(c, q) {
  return c < 3 ? q : c < 7 ? 1 / Q : 1 / 127;
}
