import { zstdDecompress } from '../../../engine/zstd.js';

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

const KIND = 'dead',
  FILE = './dead-baked.bin',
  SIG = '144p72l',
  LINES = true,
  FILES = [
    ['./dead.js', 'dyk5hw'],
    ['./dead-build.js', 'r558pm'],
    ['./dead-wood.js', '15vfwy4'],
    ['./dead-snow.js', '3jahat'],
    ['./dead-seen.js', 'tzil2v'],
  ];
const INDEX = {
  'log-short-6': [0, 1257536, [4.1, -0.2632194974488685, -16.22, 1.1, -0.27559024682451294, -0.9612752029752999]],
  'log-short-7': [1257536, 781944, [2.41, -0.2770502852625304, -25.78, 1, 0.6018345923821126, -0.7986207631988143]],
  'log-prop-5': [2039480, 637580, [8.1, -0.25846616427103697, -32.75, 1, -0.544844509766271, -0.8385370952900962]],
  'log-plain-6': [
    2677060,
    866186,
    [1.92, -0.16515882052381842, -48.37, 0.9285714285714286, 0.6425306621511171, -0.76625997428787],
  ],
  'snag-short-4': [
    3543246,
    146829,
    [6.93, -0.3808174334864641, -20.73, 0.8666666666666667, -0.8480018347087076, -0.5299932908355215],
  ],
  'tangle-few-8': [
    3690075,
    0,
    [5.18, -0.28311526865694253, -12.92, 0.7999999999999999, -0.9902985230347454, 0.13895623510732394],
  ],
};

const hashOf = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
};
const textOf = (f) => (f ? String(f).replace(/\s+/g, '') : '');
const valOf = (v) => {
  try {
    return typeof v === 'function'
      ? textOf(v)
      : JSON.stringify(v, (_, x) =>
          typeof x === 'function' ? textOf(x) : ArrayBuffer.isView(x) ? x.length + ':' + x[0] : x,
        );
  } catch {
    return '?';
  }
};
const sigOf = (S) =>
  hashOf(
    Object.keys(S)
      .sort()
      .filter((k) => k !== 'baked' && k !== 'on' && k !== 'limit')
      .map((k) => k + '=' + valOf(S[k]))
      .join('|'),
  );
const fileSig = (s) =>
  hashOf(
    s
      .split('\n')
      .filter((l) => !l.includes('// added by bake.mjs'))
      .join('')
      .replace(/\s+/g, ''),
  );
const keyOf = (j) => (KIND === 'bole' ? String(j.name ?? j.idx) : `${j.kind}-${j.form || 'plain'}-${j.seed}`);
const near = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.02);
const placeOf = (j) =>
  KIND === 'bole' ? [j.idx, j.crown ? 1 : 0] : [j.seat.x, j.seat.y, j.seat.z, j.seat.s, j.seat.c, j.seat.sn];
let file = null,
  stale = null,
  pre = null,
  seen = null;
const got = new Map(),
  asked = [];
const old = () => {
  if (!stale) console.warn(`[rlod] ${KIND}: source changed since it was baked; building live. Run the baker again.`);
  stale = true;
};
function fresh(S) {
  if (stale === null) {
    stale = false;
    const t = String(S.source || '');
    if (SIG && !(LINES && !t.includes('\n')) && sigOf(S) !== SIG) old();
  }
  return !stale;
}
const check = () =>
  (seen ||= Promise.all(
    FILES.map(async ([f]) => {
      try {
        const r = await fetch(new URL(f, import.meta.url));
        return r.ok ? await r.text() : null;
      } catch {
        return null;
      }
    }),
  ).then((T) => {
    if (T[0]?.includes('// added by bake.mjs'))
      T.forEach((t, i) => {
        if (t != null && fileSig(t) !== FILES[i][1]) old();
      });
  }));
const usable = (j) => {
  const e = INDEX[keyOf(j)];
  return !!e && near(e[2], placeOf(j));
};
function shape(r) {
  if (KIND === 'crown') return { ...r.extra, tb: r.bufs[0], baked: true };
  if (KIND === 'bole') return { ...r.extra, v: new Float32Array(r.bufs[0]), h: r.h, baked: true };
  return { ...r.extra, vb: r.bufs[0], xb: r.bufs[1], nv: r.nv, h: r.h, baked: true };
}
const total = Object.values(INDEX).reduce((s, e) => s + e[1], 0);
export const baked = {
  complete: true,
  kind: KIND,
  index: INDEX,
  bytes: total,
  has(j, S) {
    if (!fresh(S) || !usable(j)) return undefined;
    asked.push(j);
    return INDEX[keyOf(j)][1] > 0;
  },
  async load(j, S) {
    const live = async () => {
      if (S.preload) await (pre ||= Promise.resolve(S.preload(await import('../../lod/build.js'))));
    };
    fresh(S);
    await check();
    if (stale) return live();
    if (!j) {
      for (const q of asked.splice(0)) await baked.load(q, S);
      return;
    }
    if (!usable(j)) return live();
    const k = keyOf(j),
      [o, n] = INDEX[k];
    if (!n) return;
    const t0 = performance.now();
    file ||= fetch(new URL(FILE, import.meta.url)).then((r) => {
      if (!r.ok) throw new Error('missing ' + FILE);
      return r.arrayBuffer();
    });
    try {
      const r = shape(await decodeRecord(new Uint8Array(await file, o, n)));
      r.bakeMs = r.ms;
      r.ms = Math.round(performance.now() - t0);
      r.bytes = n;
      got.set(k, r);
    } catch (e) {
      got.delete(k);
      console.warn(`[rlod] ${KIND} ${k}: ${e}`);
      await live();
    }
  },
  take(j) {
    if (stale !== false || !usable(j)) return undefined;
    const k = keyOf(j);
    if (!INDEX[k][1]) return null;
    const r = got.get(k);
    got.delete(k);
    return r;
  },
};
