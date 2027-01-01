export const SHAPES = [
  'ovate',
  'lance',
  'round',
  'obovate',
  'fan',
  'lobed',
  'strap',
  'petal',
  'heart',
  'needle',
  'serrate',
  'stem',
];
export const LEAF_F = 16,
  SPRAY_F = 16;

class Grow {
  constructor(n) {
    this.a = new Float32Array(n);
    this.n = 0;
  }
  need(k) {
    if (this.n + k > this.a.length) {
      const b = new Float32Array(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    const o = this.n;
    this.n += k;
    return o;
  }
  out() {
    return this.a.slice(0, this.n);
  }
}

export class Sprays {
  constructor(name) {
    this.name = name;
    this.L = new Grow(LEAF_F * 4096);
    this.S = new Grow(SPRAY_F * 256);
    this.pals = [];
    this.cur = -1;
    this.seed = 12345;
  }
  rnd() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }
  get count() {
    return this.L.n / LEAF_F;
  }
  get sprays() {
    return this.S.n / SPRAY_F;
  }
  palette(o) {
    const c = o.col || [0.05, 0.1, 0.03];
    const shape = typeof o.shape === 'number' ? o.shape : Math.max(0, SHAPES.indexOf(o.shape || 'ovate'));
    this.pals.push({
      col: c,
      back: o.back || [c[0] * 1.5 + 0.02, c[1] * 1.3 + 0.02, c[2] * 1.6 + 0.02],
      young: o.young || [c[0] * 1.9, c[1] * 1.5, c[2] * 0.9],
      shape,
      gloss: o.gloss ?? 0.4,
      trans: o.trans ?? 0.6,
      cup: o.cup ?? 0.25,
      veins: o.veins ?? 1,
      vary: o.vary ?? 0.5,
      petal: o.petal ? 1 : 0,
    });
    return this.pals.length - 1;
  }
  spray(base, tip, o = {}) {
    const i = this.S.need(SPRAY_F),
      a = this.S.a;
    const len = Math.hypot(tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]);
    a[i] = base[0];
    a[i + 1] = base[1];
    a[i + 2] = base[2];
    a[i + 3] = o.flex ?? 0.5;
    a[i + 4] = tip[0];
    a[i + 5] = tip[1];
    a[i + 6] = tip[2];
    a[i + 7] = o.flutter ?? 0.5;
    a[i + 8] = this.count;
    a[i + 9] = 0;
    a[i + 10] = o.parent ?? -1;
    a[i + 11] = o.freq ?? Math.min(5, Math.max(0.6, 1.1 / Math.sqrt(Math.max(len, 0.05))));
    a[i + 12] = o.phase ?? this.rnd();
    a[i + 13] = o.tag || 0;
    a[i + 14] = 0;
    a[i + 15] = 0;
    return (this.cur = this.sprays - 1);
  }
  leaf(pos, dir, up, len, wid, pal, o) {
    if (this.cur < 0) throw new Error('spray() before leaf()');
    let dx = dir[0],
      dy = dir[1],
      dz = dir[2];
    let l = Math.hypot(dx, dy, dz) || 1;
    dx /= l;
    dy /= l;
    dz /= l;
    let ux = up[0],
      uy = up[1],
      uz = up[2];
    let d = ux * dx + uy * dy + uz * dz;
    ux -= dx * d;
    uy -= dy * d;
    uz -= dz * d;
    l = Math.hypot(ux, uy, uz);
    if (l < 1e-4) {
      ux = -dy;
      uy = dx;
      uz = 0;
      l = Math.hypot(ux, uy);
      if (l < 1e-4) {
        ux = 0;
        uy = -dz;
        uz = dy;
        l = 1;
      }
    }
    ux /= l;
    uy /= l;
    uz /= l;
    const i = this.L.need(LEAF_F),
      a = this.L.a;
    a[i] = pos[0];
    a[i + 1] = pos[1];
    a[i + 2] = pos[2];
    a[i + 3] = len;
    a[i + 4] = dx;
    a[i + 5] = dy;
    a[i + 6] = dz;
    a[i + 7] = wid;
    a[i + 8] = ux;
    a[i + 9] = uy;
    a[i + 10] = uz;
    a[i + 11] = pal;
    a[i + 12] = o?.curl ?? 0.2;
    a[i + 13] = o?.tone ?? 0.5;
    a[i + 14] = o?.twist ?? 0;
    a[i + 15] = o?.shade ?? 1;
    this.S.a[this.cur * SPRAY_F + 9]++;
  }
  twig(a, b, r0, r1, pal) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      len = Math.hypot(d[0], d[1], d[2]);
    if (len < 1e-5) return;
    this.leaf(a, d, Math.abs(d[1]) / len > 0.95 ? [1, 0, 0] : [0, 1, 0], len, r0 * 2, pal, {
      curl: 0,
      tone: 0.5,
      twist: 0,
    });
    this.L.a[this.L.n - 4] = 9;
    this.L.a[this.L.n - 2] = r1 / Math.max(r0, 1e-6);
  }
  stem(pts, r0, r1, pal) {
    for (let i = 0; i + 1 < pts.length; i++) {
      const t0 = i / (pts.length - 1),
        t1 = (i + 1) / (pts.length - 1);
      this.twig(pts[i], pts[i + 1], r0 + (r1 - r0) * t0, r0 + (r1 - r0) * t1, pal);
    }
  }
  records() {
    return { kind: 'sprays', leaves: this.L.out(), sprays: this.S.out(), pals: this.pals };
  }
  parts() {
    if (!this.sprays) return [];
    const rec = this.records();
    const p = { name: 'sprays-' + this.name, mat: 'leaf', records: rec };
    if (typeof WorkerGlobalScope === 'undefined') p.previewGeometry = () => previewGeometry(rec);
    return [p];
  }
}

export function previewGeometry(rec, max = 600000, share = 1) {
  const L = rec.leaves,
    n = L.length / LEAF_F,
    step = Math.max(1, n / max),
    m = Math.ceil(n / step) + 1,
    k = Math.sqrt(step * share);
  const P = new Float32Array(m * 12),
    N = new Float32Array(m * 12),
    C = new Float32Array(m * 16),
    I = new Uint32Array(m * 6);
  let j = 0;
  for (let f = 0; f < n; f += step, j++) {
    const i = Math.floor(f) * LEAF_F,
      stem = L[i + 12] > 5;
    const len = L[i + 3] * (stem ? 1 : k),
      w = L[i + 7] * 0.5 * (stem ? 1 : k),
      dx = L[i + 4],
      dy = L[i + 5],
      dz = L[i + 6],
      ux = L[i + 8],
      uy = L[i + 9],
      uz = L[i + 10];
    const sx = dy * uz - dz * uy,
      sy = dz * ux - dx * uz,
      sz = dx * uy - dy * ux,
      cu = stem ? 0 : L[i + 12] * 0.5;
    const pal = rec.pals[L[i + 11]],
      t = Math.max(0, L[i + 13] - 0.5) * 2,
      sh = L[i + 15] * (0.75 + 0.5 * Math.min(0.5, L[i + 13]));
    const put = (q, a, b) => {
      const o = (j * 4 + q) * 3,
        c = (j * 4 + q) * 4,
        dr = -cu * a * a * len;
      P[o] = L[i] + dx * a * len + sx * b * w + ux * dr;
      P[o + 1] = L[i + 1] + dy * a * len + sy * b * w + uy * dr;
      P[o + 2] = L[i + 2] + dz * a * len + sz * b * w + uz * dr;
      N[o] = ux;
      N[o + 1] = uy;
      N[o + 2] = uz;
      for (let e = 0; e < 3; e++) C[c + e] = (pal.col[e] + (pal.young[e] - pal.col[e]) * t) * sh;
      C[c + 3] = 1;
    };
    if (stem) {
      put(0, 0, -1);
      put(1, 0, 1);
      put(2, 1, 1);
      put(3, 1, -1);
    } else {
      put(0, 0, 0);
      put(1, 0.45, 1);
      put(2, 1, 0);
      put(3, 0.45, -1);
    }
    const v = j * 4;
    I.set([v, v + 1, v + 2, v, v + 2, v + 3], j * 6);
  }
  return {
    position: P.subarray(0, j * 12),
    normal: N.subarray(0, j * 12),
    color: C.subarray(0, j * 16),
    index: I.subarray(0, j * 6),
  };
}
