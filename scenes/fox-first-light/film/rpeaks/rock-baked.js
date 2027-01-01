import { zstdDecompress } from '../../engine/zstd.js';

const unzz = (v) => (v >>> 1) ^ -(v & 1);

async function inflate(bytes) {
  if (bytes[0] === 0x28 && bytes[1] === 0xb5 && bytes[2] === 0x2f && bytes[3] === 0xfd) return zstdDecompress(bytes);
  return new Uint8Array(
    await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer(),
  );
}

class Rd {
  constructor(b) {
    this.b = b;
    this.i = 0;
  }
  u() {
    const b = this.b;
    let v = b[this.i++];
    if (v < 128) return v;
    v &= 127;
    let s = 128,
      c;
    do {
      c = b[this.i++];
      v += (c & 127) * s;
      s *= 128;
    } while (c & 128);
    return v;
  }
}

function decIdx(code, vc, hiB, nv) {
  const n = code.length,
    I = new Uint32Array(n * 3),
    pred = new Int32Array(nv),
    hi = new Rd(hiB);
  const E = new Int32Array(32),
    Vf = new Int32Array(16);
  let ei = 0,
    vi = 0,
    next = 0,
    m = 0;
  const get = (prev) => {
    let c = vc[m++];
    if (c === 0) {
      pred[next] = prev;
      Vf[vi] = next;
      vi = (vi + 1) & 15;
      return next++;
    }
    if (c < 16) return Vf[(vi - c) & 15];
    if (c === 255) c = 255 + hi.u();
    const v = next - (c - 16);
    Vf[vi] = v;
    vi = (vi + 1) & 15;
    return v;
  };
  for (let t = 0; t < n; t++) {
    const k = code[t];
    let a, b, c;
    if (k) {
      const e = ((ei - k) & 15) * 2;
      a = E[e];
      b = E[e + 1];
      c = get(a);
    } else {
      a = get(next - 1);
      b = get(a);
      c = get(a);
      E[ei * 2] = b;
      E[ei * 2 + 1] = a;
      ei = (ei + 1) & 15;
    }
    E[ei * 2] = c;
    E[ei * 2 + 1] = b;
    ei = (ei + 1) & 15;
    E[ei * 2] = a;
    E[ei * 2 + 1] = c;
    ei = (ei + 1) & 15;
    I[t * 3] = a;
    I[t * 3 + 1] = b;
    I[t * 3 + 2] = c;
  }
  return { I, pred };
}

function decCols(st, nv, meta, S, pred, prior, heads) {
  const buf = new ArrayBuffer(Math.max(1, nv) * st * 4),
    U = new Uint32Array(buf),
    F = new Float32Array(buf),
    Q = new Int32Array(nv);
  for (let c = 0; c < st; c++) {
    const m = meta[c];
    if (m[0] === 'c') {
      if (m[1]) for (let i = 0; i < nv; i++) U[i * st + c] = m[1];
    } else if (m[0] === 'q') {
      const s = m[1],
        lo = S[m[2]],
        md = S[m[2] + 1],
        hi = new Rd(S[m[2] + 2]);
      for (let i = 0; i < nv; i++) {
        let h = md[i];
        if (h === 255) h = 255 + hi.u();
        const p = pred[i],
          q = unzz((lo[i] | (h << 8)) >>> 0) + (p >= 0 ? Q[p] : 0);
        Q[i] = q;
        F[i * st + c] = q * s;
      }
    } else if (m[0] === 'r') {
      const B = S[m[1]],
        D = new Uint8Array(buf),
        R = new Uint8Array(prior[m[2]]),
        rw = heads[m[2]].st * 4,
        sw = st * 4;
      for (let k = 0; k < 4; k++) {
        const o = k * nv,
          w = c * 4 + k,
          v = m[3] * 4 + k;
        for (let i = 0; i < nv; i++) D[i * sw + w] = B[o + i] + R[i * rw + v];
      }
    } else if (m[0] === 'b') {
      const B = S[m[1]],
        D = new Uint8Array(buf);
      for (let k = 0; k < 4; k++) {
        const o = k * nv,
          w = c * 4 + k,
          sw = st * 4;
        for (let i = 0; i < nv; i++) {
          const p = pred[i];
          D[i * sw + w] = B[o + i] + (p >= 0 ? D[p * sw + w] : 0);
        }
      }
    } else {
      const B = S[m[1]];
      for (let i = 0; i < nv; i++) {
        const p = pred[i];
        U[i * st + c] =
          (unzz((B[i] | (B[nv + i] << 8) | (B[2 * nv + i] << 16) | (B[3 * nv + i] << 24)) >>> 0) +
            (p >= 0 ? U[p * st + c] : 0)) >>>
          0;
      }
    }
  }
  return buf;
}

const TY = {
  Float32Array,
  Uint32Array,
  Int32Array,
  Uint16Array,
  Int16Array,
  Uint8Array,
  Int8Array,
  Float64Array,
  Uint8ClampedArray,
};
function unshuffle(s, C, n) {
  const a = new C(n),
    w = C.BYTES_PER_ELEMENT,
    d = new Uint8Array(a.buffer);
  for (let b = 0; b < w; b++) for (let i = 0; i < n; i++) d[i * w + b] = s[b * n + i];
  return a;
}

function decodeMesh(head, S) {
  const nv = head.nv;
  let I = null,
    pred,
    h = null;
  if (head.h) {
    ({ I, pred } = decIdx(S[head.idx], S[head.idx + 1], S[head.idx + 2], nv));
    const H = head.h,
      n = H.count,
      box = unshuffle(S[H.at], Float32Array, n * 4),
      Gt = unshuffle(S[H.at + 1], Float32Array, H.ng * 5),
      ref = unshuffle(S[H.at + 2], Uint32Array, n * 3);
    const buf = new ArrayBuffer(n * 64),
      F = new Float32Array(buf),
      U = new Uint32Array(buf),
      out = new Uint32Array(I.length);
    const first = new Uint32Array(n);
    let at = 0;
    for (let c = n - 1; c >= 0; c--) {
      first[c] = at;
      at += ref[2 * n + c];
    }
    at = 0;
    for (let c = 0; c < n; c++) {
      const p = c * 16;
      for (let k = 0; k < 4; k++) F[p + k] = box[c * 4 + k];
      const a = ref[c],
        b = ref[n + c];
      for (let k = 0; k < 4; k++) {
        F[p + 4 + k] = Gt[k * H.ng + a];
        F[p + 8 + k] = Gt[k * H.ng + b];
      }
      F[p + 12] = Gt[4 * H.ng + a];
      F[p + 13] = Gt[4 * H.ng + b];
      const k = ref[2 * n + c];
      U[p + 14] = at;
      U[p + 15] = k;
      out.set(I.subarray(first[c], first[c] + k), at);
      at += k;
    }
    h = {
      count: n,
      data: F,
      indices: out,
      level: S[H.at + 3].slice(),
      sourceTriangles: H.src,
      near: H.near,
      levels: H.levels,
    };
  } else {
    pred = new Int32Array(nv);
    for (let i = 0; i < nv; i++) pred[i] = i - 1;
  }
  const bufs = [];
  for (const b of head.bufs) bufs.push(b ? decCols(b.st, nv, b.meta, S, pred, bufs, head.bufs) : null);
  return { nv, h, bufs, extra: head.extra };
}

function decodeTree(head, S) {
  const walk = (v) => {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(walk);
    if (v.$u) return undefined;
    if (v.$n) return Number(v.$n);
    if (v.$o) {
      const o = {};
      for (const k in v.$o) o[k] = walk(v.$o[k]);
      return o;
    }
    const s = S[v.i];
    if (v.$a === 'ab') return s.slice().buffer;
    if (v.q) {
      const Q = unshuffle(s, Uint32Array, v.n),
        a = new Float32Array(v.n);
      let p = 0;
      for (let i = 0; i < v.n; i++) {
        p += unzz(Q[i]);
        a[i] = p * v.q;
      }
      return a;
    }
    if (v.d) {
      const Q = unshuffle(s, Uint32Array, v.n),
        a = new TY[v.$a](v.n);
      let p = 0;
      for (let i = 0; i < v.n; i++) {
        p = (p + unzz(Q[i])) | 0;
        a[i] = p;
      }
      return a;
    }
    return unshuffle(s, TY[v.$a], v.n);
  };
  return walk(head.tree);
}

function splitStreams(b) {
  const hl = new DataView(b.buffer, b.byteOffset, 4).getUint32(0, true),
    head = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + hl)));
  let at = 4 + hl;
  const S = head.len.map((l) => {
    const s = b.subarray(at, at + l);
    at += l;
    return s;
  });
  return { head, S };
}
async function decodeRecord(bytes) {
  const { head, S } = splitStreams(await inflate(bytes));
  return head.tree !== undefined ? decodeTree(head, S) : decodeMesh(head, S);
}

async function openBaked(url, index, only) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('missing ' + url);
  const all = new Uint8Array(await r.arrayBuffer()),
    out = {};
  await Promise.all(
    Object.keys(index)
      .filter((k) => !only || only(k))
      .map(async (k) => {
        const [o, n] = index[k];
        out[k] = await decodeRecord(all.subarray(o, o + n));
      }),
  );
  return out;
}

const FILE = './rock-baked.bin',
  INDEX = { rock0: [0, 583782], maps0: [583782, 664], list: [584446, 35] };
export const keys = Object.keys(INDEX);

export async function load(only) {
  const o = await openBaked(new URL(FILE, import.meta.url), INDEX, only && ((k) => only.includes(k)));
  for (const k in o) {
    const h = o[k]?.h;
    if (h?.data) h.u32 = new Uint32Array(h.data.buffer, h.data.byteOffset, h.data.length);
  }
  return o;
}
