import { Geo } from '../station/geo.js';

const MAGIC = 0x324b5649,
  Q = 512,
  UQ = 128;
const CH = [12, 13, 14, 15, 24, 25, 26, 27, 28, 29, 30, 31];
const zz = (v) => ((v << 1) ^ (v >> 31)) >>> 0,
  unzz = (v) => (v >>> 1) ^ -(v & 1);

class Out {
  constructor(n = 1 << 20) {
    this.b = new Uint8Array(n);
    this.n = 0;
  }
  put(v) {
    if (this.n === this.b.length) {
      const c = new Uint8Array(this.n * 2);
      c.set(this.b);
      this.b = c;
    }
    this.b[this.n++] = v;
  }
  done() {
    return this.b.subarray(0, this.n);
  }
}

class Var {
  constructor() {
    this.lo = new Out();
    this.hi = new Out();
  }
  put(v) {
    v >>>= 0;
    if (v < 128) {
      this.lo.put(v);
      return;
    }
    this.lo.put((v & 127) | 128);
    v >>>= 7;
    while (v >= 128) {
      this.hi.put((v & 127) | 128);
      v >>>= 7;
    }
    this.hi.put(v);
  }
}

export function sigOf(m) {
  const g = m.geo,
    n = Math.min(48, g.nv),
    p = [];
  for (let i = 0; i < n; i++) {
    const v = Math.floor((i * (g.nv - 1)) / Math.max(1, n - 1));
    p.push(+g.f[v * 8].toFixed(2), +g.f[v * 8 + 1].toFixed(2), +g.f[v * 8 + 2].toFixed(2));
  }
  let h = 0x811c9dc5;
  const st = Math.max(1, (g.ni / 2048) | 0);
  for (let i = 0; i < g.ni; i += st) h = Math.imul(h ^ g.idx[i], 0x01000193);
  return { name: m.name, nv: g.nv, ni: g.ni, inst: m.inst ? m.inst.length : 0, h: h >>> 0, p };
}
export function fits(m, s) {
  if (!m || !m.geo) return false;
  const t = sigOf(m);
  if (t.nv !== s.nv || t.ni !== s.ni || t.inst !== s.inst || t.h !== s.h) return false;
  for (let i = 0; i < t.p.length; i++) if (Math.abs(t.p[i] - s.p[i]) > 0.1) return false;
  return true;
}

export function encode(pieces, meta = {}) {
  const meshes = [],
    mid = new Map(),
    geos = [],
    gid = new Map();
  const M = (m) => {
    let i = mid.get(m);
    if (i === undefined) {
      mid.set(m, (i = meshes.length));
      meshes.push(sigOf(m));
    }
    return i;
  };
  const G = (g) => {
    let i = gid.get(g);
    if (i === undefined) {
      gid.set(g, (i = geos.length));
      geos.push(g);
    }
    return i;
  };
  const r4 = (x) => Math.round(x * 1e4) / 1e4,
    r5 = (x) => Math.round(x * 1e5) / 1e5;
  const P = pieces.map((p) => {
    const o = {
      p: p.part,
      c: p.c.map(r4),
      r: r4(p.r),
      l: p.levels.flatMap((l) => [G(l.geo), r5(l.err)]),
      h: p.hide.map((h) =>
        h.all ? [M(h.mesh), -1] : h.inst !== undefined ? [M(h.mesh), -2, h.inst] : [M(h.mesh), h.i0, h.i1],
      ),
    };
    if (p.inst) o.i = 1;
    if (p.keep) o.k = 1;
    if (p.bias !== undefined) o.b = p.bias;
    if (p.doubleSided) o.d = 1;
    if (p.hid) o.x = p.hid;
    if (p.n) o.n = p.n.map((x) => Math.round(x * 100) / 100);
    return o;
  });
  let NV = 0;
  for (const g of geos) NV += g.nv;
  const pos = [0, 1, 2, 3, 4].map(() => new Var()),
    ix = new Var(),
    att = CH.map(() => new Uint8Array(NV));
  const last = [0, 0, 0, 0, 0],
    la = new Int32Array(CH.length),
    sizes = [];
  let w = 0;
  for (const g of geos) {
    sizes.push(g.nv, g.ni);
    last[3] = last[4] = 0;
    for (let v = 0; v < g.nv; v++, w++) {
      const o = v * 8,
        q = v * 32;
      for (let k = 0; k < 5; k++) {
        const x = Math.round((g.f[o + (k < 3 ? k : k + 1)] || 0) * (k < 3 ? Q : UQ));
        pos[k].put(zz(x - last[k]));
        last[k] = x;
      }
      for (let c = 0; c < CH.length; c++) {
        let x = g.b[q + CH[c]];
        if (c === 8 || c === 10) x = (x - g.b[q + 29]) & 255;
        att[c][w] = (x - la[c]) & 255;
        la[c] = x;
      }
    }
    let next = 0;
    for (let i = 0; i < g.ni; i++) {
      const x = g.idx[i];
      if (x === next) {
        ix.put(0);
        next++;
      } else if (x < next) ix.put((next - x) * 2 - 1);
      else ix.put((x - next) * 2);
    }
  }
  const streams = [...pos.flatMap((s) => [s.lo.done(), s.hi.done()]), ix.lo.done(), ix.hi.done(), ...att];
  const head = new TextEncoder().encode(
    JSON.stringify({ ...meta, meshes, sizes, pieces: P, streams: streams.map((s) => s.length) }),
  );
  const h0 = 8 + Math.ceil(head.length / 4) * 4,
    out = new Uint8Array(h0 + streams.reduce((a, s) => a + s.length, 0));
  new Uint32Array(out.buffer, 0, 2).set([MAGIC, head.length]);
  out.set(head, 8);
  let at = h0;
  for (const s of streams) {
    out.set(s, at);
    at += s.length;
  }
  return out;
}

export function header(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== MAGIC) return null;
  const n = dv.getUint32(4, true),
    H = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + n)));
  H.at = 8 + Math.ceil(n / 4) * 4;
  return H;
}

export function bind(H, world) {
  const by = new Map();
  for (const m of world.meshes) if (!by.has(m.name)) by.set(m.name, m);
  const L = [];
  for (const s of H.meshes) {
    const m = by.get(s.name);
    if (!fits(m, s)) return 'base mesh ' + s.name + ' differs';
    L.push(m);
  }
  return L;
}

export function decode(bytes, H, meshes) {
  let at = H.at;
  const S = H.streams.map((n) => {
    const s = bytes.subarray(at, at + n);
    at += n;
    return s;
  });
  const rd = (k) => ({ lo: S[k * 2], hi: S[k * 2 + 1], a: 0, b: 0 });
  const get = (r) => {
    let v = r.lo[r.a++];
    if (v < 128) return v;
    v &= 127;
    let sh = 7,
      c;
    do {
      c = r.hi[r.b++];
      v |= (c & 127) << sh;
      sh += 7;
    } while (c & 128);
    return v;
  };
  const R = [0, 1, 2, 3, 4].map(rd),
    I = rd(5),
    A = S.slice(12);
  const last = new Int32Array(5),
    la = new Uint8Array(12),
    geos = [];
  let w = 0;
  for (let i = 0; i < H.sizes.length; i += 2) {
    const nv = H.sizes[i],
      ni = H.sizes[i + 1],
      g = new Geo(Math.max(1, nv));
    g.idx = new Uint32Array(Math.max(3, ni));
    g.nv = nv;
    g.ni = ni;
    last[3] = last[4] = 0;
    const f = g.f,
      b = g.b;
    for (let v = 0; v < nv; v++, w++) {
      const o = v * 8,
        q = v * 32;
      for (let k = 0; k < 3; k++) {
        last[k] += unzz(get(R[k]));
        f[o + k] = last[k] / Q;
      }
      last[3] += unzz(get(R[3]));
      last[4] += unzz(get(R[4]));
      f[o + 4] = last[3] / UQ;
      f[o + 5] = last[4] / UQ;
      for (let c = 0; c < 12; c++) {
        la[c] = (la[c] + A[c][w]) & 255;
        b[q + CH[c]] = la[c];
      }
      b[q + 28] = (la[8] + la[9]) & 255;
      b[q + 30] = (la[10] + la[9]) & 255;
    }
    let next = 0;
    const X = g.idx;
    for (let j = 0; j < ni; j++) {
      const c = get(I);
      X[j] = c === 0 ? next++ : c & 1 ? next - ((c + 1) >> 1) : next + (c >> 1);
    }
    geos.push(g);
  }
  return H.pieces.map((o) => {
    const levels = [];
    for (let i = 0; i < o.l.length; i += 2) levels.push({ geo: geos[o.l[i]], err: o.l[i + 1] });
    const hide = o.h.map(([m, a, b]) => {
      const mesh = meshes[m];
      return a === -1
        ? { mesh, all: true, i0: 0, i1: mesh.geo.ni, ...(mesh.inst ? { instAll: true } : {}) }
        : a === -2
          ? { mesh, inst: b, i0: 0, i1: mesh.geo.ni }
          : { mesh, i0: a, i1: b };
    });
    const p = { part: o.p, c: o.c, r: o.r, levels, hide, inst: !!o.i };
    if (o.k) p.keep = true;
    if (o.b !== undefined) p.bias = o.b;
    if (o.d) p.doubleSided = true;
    if (o.n) p.n = o.n;
    if (o.x) p.hid = o.x;
    return p;
  });
}

export function covers(built, cams, tol = 15) {
  const dir = (c) => {
    const d = [c[3] - c[0], c[4] - c[1], c[5] - c[2]],
      l = Math.hypot(...d) || 1;
    return [d[0] / l, d[1] / l, d[2] / l, l];
  };
  const B = built.map((c) => ({ c, d: dir(c) }));
  for (const cam of cams) {
    const c = [...cam.position, ...cam.target, cam.fovY],
      d = dir(c);
    let ok = false;
    for (const b of B) {
      if (Math.hypot(c[0] - b.c[0], c[1] - b.c[1], c[2] - b.c[2]) > tol) continue;
      if (d[0] * b.d[0] + d[1] * b.d[1] + d[2] * b.d[2] < 0.985) continue;
      if (c[6] < b.c[6] * 0.75) continue;
      ok = true;
      break;
    }
    if (!ok) return false;
  }
  return true;
}
