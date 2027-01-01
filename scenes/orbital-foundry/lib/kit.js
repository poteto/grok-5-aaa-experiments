//
import { add, sub, mul, mix, len, norm, cross, dot, madd, qrot, qmul, qlook, qbasis, qaxis, QI } from './math.js';

export const K = { BOX: 0, TAPER: 1, ROUND: 2, BALL: 3, PRISM: 4 };
export const STRIDE = 16;

export class Kit {
  constructor(cap = 1 << 16) {
    this.alloc(cap);
    this.n = 0;
    this.stack = [{ p: [0, 0, 0], q: QI }];
    this.group = 0;
    this.age = 0.3;
    this.heat = 0;
    this.seed = 1;
    this.scaleDetail = 1;
  }
  alloc(cap) {
    const b = new ArrayBuffer(cap * 64);
    const f = new Float32Array(b),
      u = new Uint32Array(b);
    if (this.u) u.set(this.u);
    this.f = f;
    this.u = u;
    this.cap = cap;
  }
  push(p, q = QI) {
    const t = this.stack[this.stack.length - 1];
    this.stack.push({ p: add(t.p, qrot(t.q, p)), q: qmul(t.q, q) });
    return this;
  }
  pop() {
    this.stack.pop();
    return this;
  }
  at(p, q, fn) {
    this.push(p, q);
    fn();
    this.pop();
  }
  world(p) {
    const t = this.stack[this.stack.length - 1];
    return add(t.p, qrot(t.q, p));
  }
  dir(d) {
    return qrot(this.stack[this.stack.length - 1].q, d);
  }
  //
  solid(kind, c, h, q, mat, o = {}) {
    if (this.n >= this.cap) this.alloc(this.cap * 2);
    const t = this.stack[this.stack.length - 1];
    const wc = add(t.p, qrot(t.q, c)),
      wq = qmul(t.q, q || QI);
    const tx = o.tx ?? 1,
      tz = o.tz ?? tx;
    if (kind === K.BOX && (tx !== 1 || tz !== 1)) kind = K.TAPER;
    const i = this.n++ * 16,
      f = this.f,
      u = this.u;
    const rec = o.rec || 0;
    f[i] = wc[0];
    f[i + 1] = wc[1];
    f[i + 2] = wc[2];
    u[i + 3] = (kind | (mat << 3) | (this.group << 9) | (rec << 15) | ((o.faces ?? 63) << 20)) >>> 0;
    f[i + 4] = wq[0];
    f[i + 5] = wq[1];
    f[i + 6] = wq[2];
    f[i + 7] = wq[3];
    f[i + 8] = Math.max(h[0], 0.01);
    f[i + 9] = Math.max(h[1], 0.01);
    f[i + 10] = Math.max(h[2], 0.01);
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    u[i + 11] = o.seed ?? this.seed;
    f[i + 12] = tx;
    f[i + 13] = tz;
    const age = Math.round(255 * (o.age ?? this.age)),
      heat = Math.round(255 * (o.heat ?? this.heat));
    u[i + 14] = (age | (heat << 8) | (255 << 16) | ((o.glow ?? 0) << 24)) >>> 0; //
    f[i + 15] = o.pitch ?? 0;
    return this.n - 1;
  }
  box(c, h, mat, o) {
    return this.solid(K.BOX, c, h, o?.q, mat, o);
  }
  cyl(c, r, hh, mat, o) {
    return this.solid(K.ROUND, c, [r, hh, o?.rz ?? r], o?.q, mat, o);
  }
  ball(c, r, mat, o) {
    return this.solid(K.BALL, c, Array.isArray(r) ? r : [r, r, r], o?.q, mat, o);
  }
  //
  prism(c, h, mat, o = {}) {
    return this.solid(K.PRISM, c, h, o.q, mat, { ...o, tz: o.cut ?? 0.4, faces: o.faces ?? 0b110011 });
  }
  //
  beam(a, b, w, d, mat, o) {
    const v = sub(b, a),
      l = len(v);
    if (l < 1e-3) return -1;
    return this.solid(K.BOX, mix(a, b, 0.5), [w, l / 2, d], qlook(v, o?.up), mat, o);
  }
  tube(a, b, r, mat, o) {
    const v = sub(b, a),
      l = len(v);
    if (l < 1e-3) return -1;
    return this.solid(K.ROUND, mix(a, b, 0.5), [r, l / 2, o?.rz ?? r], qlook(v, o?.up), mat, o);
  }
  //
  ring(c, R, w, d, n, mat, o = {}) {
    const a0 = o.a0 ?? 0,
      a1 = o.a1 ?? Math.PI * 2,
      q = o.q || QI;
    const seg = (a1 - a0) / n;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i + 0.5) * seg,
        ca = Math.cos(a),
        sa = Math.sin(a);
      const half = R * Math.tan(seg / 2) + (o.pad ?? 0.0);
      //
      const y = [ca, 0, sa],
        x = [-sa, 0, ca],
        z = cross(x, y);
      const qq = qmul(q, qbasis(x, y, z));
      const p = add(c, qrot(q, mul(y, R)));
      this.solid(K.BOX, p, [(half * (R + w)) / R, w, d], qq, mat, o);
    }
  }
  data() {
    return this.u.subarray(0, this.n * 16);
  }
}
