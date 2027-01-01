class ByteReader {
  constructor(b, n = 0) {
    this.b = b;
    this.n = n;
    this.dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  u() {
    let c = this.b[this.n++];
    if (c < 128) return c;
    let v = c & 127,
      m = 128;
    for (;;) {
      if (this.n >= this.b.length) throw new Error('loadTrack: truncated data');
      c = this.b[this.n++];
      v += (c & 127) * m;
      m *= 128;
      if (c < 128) return v;
    }
  }
  u32() {
    const v = this.dv.getUint32(this.n, true);
    this.n += 4;
    return v;
  }
}
function fnv(b, from, to) {
  let h = 0x811c9dc5;
  for (let i = from; i < to; i++) h = Math.imul(h ^ b[i], 0x01000193);
  return h >>> 0;
}
const TRACK_MAGIC = 0x314b5254;
function gridShotAt(g, t) {
  const sh = g.shots;
  let i = sh.length - 1;
  while (i > 0 && t < sh[i].t0 - 1e-9) i--;
  return sh[i];
}
function gridFrame(g, t) {
  const s = gridShotAt(g, t);
  if (s.n === 1 || t <= s.t0) return s.first;
  if (t >= s.t1) return s.first + s.n - 1;
  let x = (t - s.t0) * g.fps;
  const lastFull = s.n - 2;
  if (x > lastFull) {
    const a = s.t0 + lastFull / g.fps;
    x = lastFull + (t - a) / (s.t1 - a);
  }
  const r = Math.round(x);
  if (Math.abs(x - r) < 1e-6) x = r;
  return s.first + x;
}
function predict2(mode, q, k0, k, c, D, f) {
  const p1 = q[(k - 1) * D + c];
  if (mode === 0 || k === k0 + 1) return p1;
  const r = (f[k] - f[k - 1]) / (f[k - 1] - f[k - 2]),
    d = p1 - q[(k - 2) * D + c];
  return p1 + Math.round(d * (mode === 1 ? r : 0.5 * (r < 2 ? r : 2)));
}
const F32 = new Float32Array(1),
  I32 = new Int32Array(F32.buffer);
const valOf = (o) => {
  I32[0] = o < 0 ? (-o - 1) | 0x80000000 : o;
  return F32[0];
};
function readGroup2(R, meta) {
  const D = meta.D,
    sc = meta.sc,
    mode0 = R.u(),
    len = R.u(),
    exact = mode0 === 8,
    mode = exact ? 0 : mode0;
  if (len > R.b.length - R.n) throw new Error('loadTrack: corrupt data');
  const E = new RangeDec(R.b, R.n, 64);
  R.n += len;
  const n = E.get(0),
    K = E.get(0);
  if (n > 1e8 || K > 5e8 || K < n) throw new Error('loadTrack: corrupt data');
  const elem = new Int32Array(n),
    ks = new Int32Array(n + 1),
    kf = new Int32Array(K),
    kv = new Float32Array(K * D);
  let c = 0,
    pe = -1;
  for (let i = 0; i < n; i++) {
    pe += 1 + E.get(c);
    c = bucketOf(E.nb);
    elem[i] = pe;
  }
  c = 0;
  let pc = 0;
  for (let i = 0; i < n; i++) {
    pc += unzig(E.get(8 + c));
    c = bucketOf(E.nb);
    ks[i + 1] = ks[i] + pc;
  }
  if (ks[n] !== K) throw new Error('loadTrack: corrupt data');
  let pk0 = 0,
    pn = 0;
  c = 0;
  for (let i = 0; i < n; i++) {
    const k0 = ks[i],
      cnt = ks[i + 1] - k0;
    for (let j = 0; j < cnt; j++) {
      const k = k0 + j;
      const guess = j < pn && (j === 0 || kf[pk0 + j] > kf[k - 1]) ? kf[pk0 + j] : j === 0 ? 0 : kf[k - 1] + 1;
      kf[k] = guess + unzig(E.get((j === 0 ? 16 : 24) + c));
      c = bucketOf(E.nb);
    }
    pk0 = k0;
    pn = cnt;
  }
  {
    const q = new Float64Array(K * D);
    const tm = mode & 3,
      spatial = mode >> 2;
    for (let d = 0; d < D; d++) {
      c = 0;
      let prevFirst = 0;
      pk0 = 0;
      pn = 0;
      for (let i = 0; i < n; i++) {
        const k0 = ks[i],
          cnt = ks[i + 1] - k0;
        prevFirst += unzig(E.get(32));
        q[k0 * D + d] = prevFirst;
        kv[k0 * D + d] = exact ? valOf(prevFirst) : prevFirst * sc;
        for (let j = 1; j < cnt; j++) {
          const k = k0 + j,
            o2 = pk0 + j;
          const pr =
            spatial && j < pn && kf[o2] === kf[k] && kf[o2 - 1] === kf[k - 1]
              ? q[(k - 1) * D + d] + q[o2 * D + d] - q[(o2 - 1) * D + d]
              : predict2(tm, q, k0, k, d, D, kf);
          const v = pr + unzig(E.get((j === 1 ? 40 : 48) + c));
          c = bucketOf(E.nb);
          q[k * D + d] = v;
          kv[k * D + d] = exact ? valOf(v) : v * sc;
        }
        pk0 = k0;
        pn = cnt;
      }
    }
  }
  return {
    D,
    n,
    rot: !!meta.rot,
    step: !!meta.step,
    stride: meta.stride || D,
    base: meta.base || 0,
    elem,
    ks,
    kf,
    kv,
    cur: ks.slice(0, n),
  };
}
function findKey(g, e, x) {
  const kf = g.kf,
    lo0 = g.ks[e],
    hi0 = g.ks[e + 1] - 1;
  let k = g.cur[e];
  if (kf[k] <= x) {
    if (k === hi0 || x < kf[k + 1]) return k;
    if (k + 1 === hi0 || x < kf[k + 2]) return (g.cur[e] = k + 1);
  } else if (k > lo0 && kf[k - 1] <= x) return (g.cur[e] = k - 1);
  let lo = lo0,
    hi = hi0;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (kf[m] <= x) lo = m;
    else hi = m - 1;
  }
  return (g.cur[e] = lo);
}
function prepareGroup(g) {
  const D = g.D,
    n = g.n,
    W = 3 + 2 * D;
  g.lastX = 0;
  g.W = W;
  g.seg = new Float64Array(n * W);
  g.off = new Int32Array(n);
  for (let e = 0; e < n; e++) {
    g.off[e] = g.base + g.elem[e] * (g.stride || D);
    g.seg[e * W] = Infinity;
    g.seg[e * W + 1] = -Infinity;
  }
  return g;
}
function loadSeg(g, e, x) {
  const k = findKey(g, e, x),
    D = g.D,
    s = e * g.W,
    S = g.seg,
    kv = g.kv,
    a = k * D;
  const last = k === g.ks[e + 1] - 1;
  const f0 = g.kf[k];
  S[s] = f0;
  S[s + 1] = last ? Infinity : g.kf[k + 1];
  const inv = last ? 0 : 1 / (g.kf[k + 1] - f0);
  for (let c = 0; c < D; c++) {
    const d = last || g.step ? 0 : (kv[a + D + c] - kv[a + c]) * inv;
    S[s + 3 + c] = 0 + kv[a + c];
    S[s + 3 + D + c] = d;
  }
}
function decodeRange(g, x, out, list, i0, i1) {
  const S = g.seg,
    off = g.off;
  if (g.D === 3) {
    for (let i = i0; i < i1; i++) {
      const e = list === null ? i : list[i],
        s = e * 9;
      if (x < S[s] || x >= S[s + 1]) loadSeg(g, e, x);
      const u = x - S[s],
        o = off[e];
      out[o] = S[s + 3] + S[s + 6] * u;
      out[o + 1] = S[s + 4] + S[s + 7] * u;
      out[o + 2] = S[s + 5] + S[s + 8] * u;
    }
  } else {
    for (let i = i0; i < i1; i++) {
      const e = list === null ? i : list[i],
        s = e * 5;
      if (x < S[s] || x >= S[s + 1]) loadSeg(g, e, x);
      out[off[e]] = S[s + 3] + S[s + 4] * (x - S[s]);
    }
  }
}
function decodeDirect(g, x, out) {
  const D = g.D,
    kv = g.kv,
    kf = g.kf,
    ks = g.ks,
    off = g.off,
    step = g.step;
  for (let e = 0; e < g.n; e++) {
    const k = findKey(g, e, x),
      a = k * D,
      o = off[e],
      f0 = kf[k];
    const flat = step || k === ks[e + 1] - 1,
      inv = flat ? 0 : 1 / (kf[k + 1] - f0),
      u = x - f0;
    for (let c = 0; c < D; c++) {
      const v = 0 + kv[a + c];
      out[o + c] = v + (flat ? 0 : (kv[a + D + c] - kv[a + c]) * inv) * u;
    }
  }
}
function decodeChannel(ch, x, out) {
  for (let i = 0; i < ch.groups.length; i++) {
    const g = ch.groups[i];
    if (Math.abs(x - g.lastX) > 8) decodeDirect(g, x, out);
    else decodeRange(g, x, out, null, 0, g.n);
    g.lastX = x;
  }
  return out;
}
export function loadTrack(bytes) {
  const b =
    bytes instanceof Uint8Array
      ? bytes
      : ArrayBuffer.isView(bytes)
        ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
        : new Uint8Array(bytes);
  if (b.length < 16) throw new Error('loadTrack: not a track');
  const R = new ByteReader(b);
  if (R.u32() !== TRACK_MAGIC) throw new Error('loadTrack: not a track');
  const jl = R.u32(),
    bl = R.u32(),
    sum = R.u32();
  if (16 + jl + bl > b.length) throw new Error('loadTrack: truncated data');
  if ((fnv(b, 16, 16 + jl) ^ fnv(b, 16 + jl, 16 + jl + bl)) >>> 0 !== sum)
    throw new Error('loadTrack: checksum mismatch');
  const meta = JSON.parse(new TextDecoder().decode(b.subarray(16, 16 + jl)));
  if (meta.v !== 2 || meta.loop) throw new Error('loadTrack: unsupported track');
  R.n = 16 + jl;
  const grid = { start: meta.start, duration: meta.duration, fps: meta.fps, shots: meta.shots, frames: meta.frames };
  const chans = new Map();
  for (const cm of meta.channels) {
    if (cm.kind !== 'offsets' || cm.pivot || cm.groups.length !== 1 || cm.groups[0].rot || cm.groups[0].D !== 3)
      throw new Error('loadTrack: unsupported channel');
    const g = prepareGroup(readGroup2(R, cm.groups[0]));
    for (let e = 0; e < g.n; e++) if (g.off[e] < 0 || g.off[e] + 3 > cm.len) throw new Error('loadTrack: corrupt data');
    chans.set(cm.id, { len: cm.len, groups: [g] });
  }
  return {
    duration: grid.duration,
    fps: grid.fps,
    frames: grid.frames,
    ids: [...chans.keys()],
    length: (id) => chans.get(id)?.len ?? 0,
    sample(t, id, out) {
      const ch = chans.get(id);
      if (!ch) return null;
      if (ch.groups[0].n * 3 < ch.len) out.fill(0, 0, ch.len);
      return decodeChannel(ch, gridFrame(grid, t), out);
    },
  };
}
const RC_TOP = 16777216;
function rcProbs(nctx) {
  return new Uint16Array(nctx * 64 + 64 * 8).fill(1024);
}
class RangeDec {
  constructor(bytes, pos, nctx) {
    this.p = rcProbs(nctx);
    this.nctx = nctx;
    this.b = bytes;
    this.pos = pos;
    this.range = 0xffffffff;
    this.code = 0;
    this.nb = 0;
    for (let i = 0; i < 4; i++) this.code = this.code * 256 + (bytes[this.pos++] || 0);
  }
  get(ctx) {
    const P = this.p,
      B = this.b,
      base = ctx * 64;
    let range = this.range,
      code = this.code,
      pos = this.pos,
      node = 1;
    for (let i = 0; i < 6; i++) {
      const k = base + node,
        p = P[k],
        bound = (range >>> 11) * p;
      if (code < bound) {
        range = bound;
        P[k] = p + ((2048 - p) >> 5);
        node = node * 2;
      } else {
        code -= bound;
        range -= bound;
        P[k] = p - (p >> 5);
        node = node * 2 + 1;
      }
      if (range < RC_TOP) {
        range *= 256;
        code = code * 256 + (pos < B.length ? B[pos] : 0);
        pos++;
      }
    }
    const n = node - 64;
    let v = n === 0 ? 0 : 1,
      m = 1;
    const mb = this.nctx * 64 + n * 8;
    for (let j = 0; j < n - 1; j++) {
      let b;
      if (j < 3) {
        const k = mb + m,
          p = P[k],
          bound = (range >>> 11) * p;
        if (code < bound) {
          range = bound;
          P[k] = p + ((2048 - p) >> 5);
          b = 0;
        } else {
          code -= bound;
          range -= bound;
          P[k] = p - (p >> 5);
          b = 1;
        }
        m = m * 2 + b;
      } else {
        range = range >>> 1;
        b = 0;
        if (code >= range) {
          code -= range;
          b = 1;
        }
      }
      if (range < RC_TOP) {
        range *= 256;
        code = code * 256 + (pos < B.length ? B[pos] : 0);
        pos++;
      }
      v = v * 2 + b;
    }
    this.range = range;
    this.code = code;
    this.pos = pos;
    this.nb = n;
    return v;
  }
}
const unzig = (v) => (v % 2 ? -(v + 1) / 2 : v / 2);
const bucketOf = (nb) => (nb > 7 ? 7 : nb);
