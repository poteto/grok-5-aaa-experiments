export const ATTR = [
  ['position', 3],
  ['normal', 3],
  ['uv', 2],
  ['color', 4],
  ['wind', 4],
  ['extra', 4],
];

export const usable = (p, mat) => {
  const g = p.geometry;
  return (
    p.mat === mat &&
    (p.gen === 'wing' || p.gen === 'props') &&
    !p.material &&
    !p.instances &&
    !p.rig &&
    !p.skin &&
    g &&
    !g.skin &&
    g.index &&
    ATTR.every(([k]) => g[k])
  );
};
export const hash = (a, b = 0) => {
  let h = Math.imul((a * 65536) | 0, 0x27d4eb2d) ^ Math.imul((b * 4096) | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;

export function pieces(g, id = (v) => g.extra[v * 4 + 3]) {
  const P = g.position,
    I = g.index,
    n = P.length / 3,
    up = new Int32Array(n);
  for (let i = 0; i < n; i++) up[i] = i;
  const find = (i) => {
    while (up[i] !== i) {
      up[i] = up[up[i]];
      i = up[i];
    }
    return i;
  };
  const join = (a, b) => {
    a = find(a);
    b = find(b);
    if (a !== b) up[b] = a;
  };
  for (let t = 0; t < I.length; t += 3) {
    join(I[t], I[t + 1]);
    join(I[t], I[t + 2]);
  }
  const seen = new Map();
  for (let i = 0; i < n; i++) {
    const k =
      Math.imul(Math.round(P[i * 3] * 2000), 73856093) ^
      Math.imul(Math.round(P[i * 3 + 1] * 2000), 19349663) ^
      Math.imul(Math.round(P[i * 3 + 2] * 2000), 83492791);
    const o = seen.get(k);
    if (o === undefined) seen.set(k, i);
    else if (
      id(o) === id(i) &&
      Math.abs(P[o * 3] - P[i * 3]) + Math.abs(P[o * 3 + 1] - P[i * 3 + 1]) + Math.abs(P[o * 3 + 2] - P[i * 3 + 2]) <
        0.002
    )
      join(o, i);
  }
  const map = new Map(),
    out = [],
    of = new Int32Array(n).fill(-1);
  for (let t = 0; t < I.length; t += 3) {
    const r = find(I[t]);
    let c = map.get(r);
    if (c === undefined) {
      c = out.length;
      map.set(r, c);
      out.push({ tris: [], verts: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] });
    }
    const q = out[c];
    q.tris.push(t);
    for (let k = 0; k < 3; k++) {
      const v = I[t + k];
      if (of[v] >= 0) continue;
      of[v] = c;
      q.verts.push(v);
      for (let a = 0; a < 3; a++) {
        const x = P[v * 3 + a];
        if (x < q.lo[a]) q.lo[a] = x;
        if (x > q.hi[a]) q.hi[a] = x;
      }
    }
  }
  return out;
}

export class Buf {
  constructor(g) {
    const n = g.position.length / 3;
    this.n = n;
    this.d = new Float32Array(Math.max(64, n * 2) * 20);
    this.idx = [];
    let o = 0;
    for (const [k, s] of ATTR) {
      const a = g[k];
      for (let i = 0; i < n; i++) for (let c = 0; c < s; c++) this.d[i * 20 + o + c] = a[i * s + c];
      o += s;
    }
    this.g = g;
  }
  add(src) {
    if ((this.n + 1) * 20 > this.d.length) {
      const d = new Float32Array(this.d.length * 2);
      d.set(this.d);
      this.d = d;
    }
    const i = this.n++;
    if (typeof src === 'number') this.d.copyWithin(i * 20, src * 20, src * 20 + 20);
    else this.d.set(src, i * 20);
    return i;
  }
  mid(a, b, t = 0.5) {
    const i = this.add(a),
      d = this.d;
    for (let c = 0; c < 20; c++) d[i * 20 + c] = d[a * 20 + c] + (d[b * 20 + c] - d[a * 20 + c]) * t;
    return i;
  }
  build() {
    const out = { ...this.g, index: Uint32Array.from(this.idx) };
    let o = 0;
    for (const [k, s] of ATTR) {
      const a = (out[k] = new Float32Array(this.n * s));
      for (let i = 0; i < this.n; i++) for (let c = 0; c < s; c++) a[i * s + c] = this.d[i * 20 + o + c];
      o += s;
    }
    return out;
  }
}

export function rebody(m, head, end, cond, body, help = '', pre = '') {
  const s = m?.wgsl;
  if (!s) return null;
  const i = s.indexOf(head),
    j = s.indexOf(end);
  if (i < 0 || j < i) return null;
  const a = i + head.length,
    b = j + end.length;
  return {
    ...m,
    wgsl:
      `${s.slice(0, a)}\n${pre}\n    if (${cond}) {${body}\n    } else {${s.slice(a, b)}\n    }` +
      s.slice(b) +
      '\n' +
      help +
      '\n',
  };
}
export const f4 = (v) => (+v).toFixed(4);

export const tight = (s) =>
  s
    .replace(/\/\/[^\n]*/g, '')
    .replace(/\n\s+/g, '\n')
    .replace(/ +\n/g, '\n');
