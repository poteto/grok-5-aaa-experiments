import { Hash, Writer, Reader, hex, load, unload, cacheOn, recorder, through, count, report } from './cache.js';
import { unpack, release, boxAndStamp } from '../../../fast/assets/clusters.js';
import { buildClusters, signature, indexStamp, clusterStamp, LEVEL_ERR, NL, BOX } from '../../perf/clusters.js';

const ON = cacheOn('cluster');
const READS = [
  ['position', 'index', 'wind'],
  ['position', 'index', 'wind', 'normal'],
  ['position', 'index', 'wind', 'normal', 'color', 'extra'],
];
const typed = (a) => a == null || a instanceof Float32Array || a instanceof Uint32Array;

let store = null,
  file = 'clusters-page';

export function keyOf(g, o, bb) {
  if (
    !(g.position instanceof Float32Array) ||
    !(g.index instanceof Uint32Array) ||
    g.index.length % 3 ||
    g.position.length % 3 ||
    g.position.byteOffset & 3
  )
    return null;
  if (typeof o.whole !== 'boolean') return null;
  const mode = o.lod && g.index.length / 3 >= 24 && g.normal ? (o.hard ? 2 : 1) : 0;
  const h = new Hash('clusters1')
    .word(mode)
    .word(o.whole ? 1 : 0)
    .num(o.per);
  for (const e of LEVEL_ERR) h.num(e);
  if (bb) {
    if (!bb.min || !bb.max) return null;
    h.word(1);
    for (let k = 0; k < 3; k++) h.num(bb.min[k]).num(bb.max[k]);
  } else h.word(0);
  for (const k of READS[mode]) {
    const a = g[k];
    if (!typed(a)) return null;
    h.arr(a);
  }
  return h.done();
}

function boxOf(V, W, I, s, e, B, k) {
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity,
    sw = 0;
  for (let i = s; i < e; i++) {
    const v = I[i],
      x = V[v * 3],
      y = V[v * 3 + 1],
      z = V[v * 3 + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
    if (W && W[v * 4] > sw) sw = W[v * 4];
  }
  B[k] = (x0 + x1) / 2;
  B[k + 1] = (y0 + y1) / 2;
  B[k + 2] = (z0 + z1) / 2;
  B[k + 3] = (x1 - x0) / 2;
  B[k + 4] = (y1 - y0) / 2;
  B[k + 5] = (z1 - z0) / 2;
  B[k + 6] = sw * sw;
}

export function encode(g, K, bb) {
  const I = g.index,
    V = g.position,
    W = g.wind,
    nt = I.length / 3,
    nv = V.length / 3,
    nC = K.n,
    X = K.index,
    R = K.ranges;
  if (K.count0 !== I.length || R.length !== nC * NL * 2) return null;
  const w = new Writer(X.length);
  w.v(nC);
  w.v(X.length);
  for (const v of [...bb.center, bb.radius, ...bb.min, ...bb.max]) w.f64(v);
  const keep = new Uint8Array(nC);
  for (let c = 0; c < nC; c++) {
    let m = 0;
    for (let L = 1; L < NL; L++) {
      const k = (c * NL + L) * 2;
      if (R[k] !== R[k - 2] || R[k + 1] !== R[k - 1]) m |= 1 << (L - 1);
    }
    keep[c] = m;
  }
  let prev = 0;
  for (let c = 0; c < nC; c++) {
    const n = R[c * NL * 2 + 1] / 3;
    w.z(n - prev);
    prev = n;
  }
  w.raw(keep);
  for (let L = 1; L < NL; L++)
    for (let c = 0; c < nC; c++) if (keep[c] & (1 << (L - 1))) w.v(R[(c * NL + L) * 2 + 1] / 3);
  for (let c = 0; c < nC; c++) w.v(c - K.link[c]);
  for (let c = 0; c < nC; c++) w.v(K.boxes[c * BOX + 7]);
  const head = new Int32Array(nv + 1);
  for (let t = 0; t < nt; t++) head[I[t * 3] + 1]++;
  for (let v = 0; v < nv; v++) head[v + 1] += head[v];
  const fill = head.slice(0, nv),
    ord = new Int32Array(nt);
  for (let t = 0; t < nt; t++) ord[fill[I[t * 3]]++] = t;
  const used = new Uint8Array(nt);
  let last = -1;
  for (let i = 0; i < I.length; i += 3) {
    const a = X[i],
      b = X[i + 1],
      c = X[i + 2];
    let t = last + 1;
    if (!(t < nt && !used[t] && I[t * 3] === a && I[t * 3 + 1] === b && I[t * 3 + 2] === c)) {
      t = -1;
      for (let q = head[a]; q < head[a + 1]; q++) {
        const u = ord[q];
        if (!used[u] && I[u * 3 + 1] === b && I[u * 3 + 2] === c) {
          t = u;
          break;
        }
      }
      if (t < 0) return null;
    }
    used[t] = 1;
    w.z(t - last - 1);
    last = t;
  }
  for (let L = 1; L < NL; L++)
    for (let c = 0; c < nC; c++)
      if (keep[c] & (1 << (L - 1))) {
        const k = (c * NL + L) * 2,
          s = R[k],
          e = s + R[k + 1],
          s0 = R[c * NL * 2];
        let p0 = X[s0],
          p1 = X[s0 + 1],
          p2 = X[s0 + 2];
        for (let i = s; i < e; i += 3) {
          w.z(X[i] - p0);
          w.z(X[i + 1] - p1);
          w.z(X[i + 2] - p2);
          p0 = X[i];
          p1 = X[i + 1];
          p2 = X[i + 2];
        }
      }
  const B = new Float32Array(8),
    BU = new Uint32Array(B.buffer),
    KU = new Uint32Array(K.boxes.buffer, K.boxes.byteOffset, K.boxes.length),
    fix = [];
  for (let c = 0; c < nC; c++) {
    const s = R[c * NL * 2];
    boxOf(V, W, X, s, s + R[c * NL * 2 + 1], B, 0);
    for (let j = 0; j < 7; j++)
      if (BU[j] !== KU[c * BOX + j]) {
        fix.push(c);
        break;
      }
  }
  w.v(fix.length);
  prev = 0;
  for (const c of fix) {
    w.v(c - prev);
    prev = c;
    w.raw(K.boxes.subarray(c * BOX, c * BOX + 7));
  }
  return w.done();
}

function indices(b, n, I, index, ranges, keep, nC) {
  let last = -1,
    x,
    c,
    s;
  for (let i = 0, e = I.length; i < e; i += 3) {
    x = b[n++];
    if (x >= 128) {
      x &= 127;
      s = 7;
      do {
        c = b[n++];
        x |= (c & 127) << s;
        s += 7;
      } while (c & 128);
    }
    last += 1 + ((x >>> 1) ^ -(x & 1));
    const t = last * 3;
    index[i] = I[t];
    index[i + 1] = I[t + 1];
    index[i + 2] = I[t + 2];
  }
  for (let L = 1; L < NL; L++)
    for (let k0 = 0; k0 < nC; k0++)
      if (keep[k0] & (1 << (L - 1))) {
        const k = (k0 * NL + L) * 2,
          st = ranges[k],
          e = st + ranges[k + 1],
          s0 = ranges[k0 * NL * 2];
        let p0 = index[s0],
          p1 = index[s0 + 1],
          p2 = index[s0 + 2];
        for (let i = st; i < e; i += 3) {
          x = b[n++];
          if (x >= 128) {
            x &= 127;
            s = 7;
            do {
              c = b[n++];
              x |= (c & 127) << s;
              s += 7;
            } while (c & 128);
          }
          index[i] = p0 += (x >>> 1) ^ -(x & 1);
          x = b[n++];
          if (x >= 128) {
            x &= 127;
            s = 7;
            do {
              c = b[n++];
              x |= (c & 127) << s;
              s += 7;
            } while (c & 128);
          }
          index[i + 1] = p1 += (x >>> 1) ^ -(x & 1);
          x = b[n++];
          if (x >= 128) {
            x &= 127;
            s = 7;
            do {
              c = b[n++];
              x |= (c & 127) << s;
              s += 7;
            } while (c & 128);
          }
          index[i + 2] = p2 += (x >>> 1) ^ -(x & 1);
        }
      }
  return n;
}

export function decode(g, whole, bytes, given) {
  const I = g.index,
    V = g.position,
    W = g.wind,
    nv = V.length / 3,
    r = new Reader(bytes);
  if (bytes[0] === 0) {
    const { nC, bb, ranges, link, index, flags, at } = unpack(g, bytes, given),
      boxes = new Float32Array(nC * BOX);
    const U = new Uint32Array(V.buffer, V.byteOffset, V.length),
      cs = whole ? null : new Uint32Array(nC);
    r.n = at;
    for (let c = 0; c < nC; c++) {
      const s = ranges[c * NL * 2],
        e = s + ranges[c * NL * 2 + 1];
      if (cs) boxAndStamp(V, U, W, index, s, e, boxes, c * BOX, cs, c);
      else boxOf(V, W, index, s, e, boxes, c * BOX);
      boxes[c * BOX + 7] = flags[c];
    }
    for (let n = r.v(), c = 0; n > 0; n--) {
      c += r.v();
      boxes.set(r.raw(Float32Array, 7), c * BOX);
    }
    r.end();
    const K = { index, ranges, boxes, link, n: nC, count0: I.length, whole, sig: signature(g) };
    if (cs) Object.assign(K, { nv, cstamp: cs, istamp: indexStamp(g) });
    K.bb = bb;
    return K;
  }
  const nC = r.v(),
    total = r.v();
  const q = [];
  for (let i = 0; i < 10; i++) q.push(r.f64());
  const bb = given || { center: [q[0], q[1], q[2]], radius: q[3], min: [q[4], q[5], q[6]], max: [q[7], q[8], q[9]] };
  if (total > I.length * NL || nC > I.length) throw new Error('size');
  const ranges = new Uint32Array(nC * NL * 2),
    boxes = new Float32Array(nC * BOX),
    link = new Uint32Array(nC),
    index = new Uint32Array(total);
  let prev = 0,
    w = 0;
  for (let c = 0; c < nC; c++) {
    prev += r.z();
    ranges[c * NL * 2] = w;
    ranges[c * NL * 2 + 1] = prev * 3;
    w += prev * 3;
  }
  if (w !== I.length) throw new Error('count');
  const keep = r.raw(Uint8Array, nC);
  for (let L = 1; L < NL; L++)
    for (let c = 0; c < nC; c++) {
      const k = (c * NL + L) * 2;
      if (keep[c] & (1 << (L - 1))) {
        const n = r.v() * 3;
        ranges[k] = w;
        ranges[k + 1] = n;
        w += n;
      } else {
        ranges[k] = ranges[k - 2];
        ranges[k + 1] = ranges[k - 1];
      }
    }
  if (w !== total) throw new Error('total');
  for (let c = 0; c < nC; c++) link[c] = c - r.v();
  for (let c = 0; c < nC; c++) {
    boxes[c * BOX + 7] = r.v();
  }
  r.n = indices(bytes, r.n, I, index, ranges, keep, nC);
  for (let c = 0; c < nC; c++) {
    const s = ranges[c * NL * 2];
    boxOf(V, W, index, s, s + ranges[c * NL * 2 + 1], boxes, c * BOX);
  }
  for (let n = r.v(), c = 0; n > 0; n--) {
    c += r.v();
    boxes.set(r.raw(Float32Array, 7), c * BOX);
  }
  r.end();
  const K = { index, ranges, boxes, link, n: nC, count0: I.length, whole, sig: signature(g) };
  if (!whole) {
    const U = new Uint32Array(V.buffer, V.byteOffset, V.length),
      cs = new Uint32Array(nC);
    for (let c = 0; c < nC; c++) cs[c] = clusterStamp(U, index, ranges[c * NL * 2], ranges[c * NL * 2 + 1]);
    Object.assign(K, { nv, cstamp: cs, istamp: indexStamp(g) });
  }
  K.bb = bb;
  return K;
}

const GEN = 'clusters-gen',
  PAGE = 'clusters-page',
  MISS = {};
let serving = false,
  active = false;

export function clusters(g, given, o, bounds) {
  const live = () => {
    const bb = given || bounds(g),
      K = buildClusters(g, bb, o);
    K.bb = bb;
    return K;
  };
  if (!ON) return live();
  if (!store && !recorder) {
    if (active) count('cluster', false);
    return live();
  }
  const key = keyOf(g, o, given);
  if (serving) {
    const b = key && store.get(hex(key));
    if (b) {
      try {
        const K = decode(g, o.whole, b, given);
        count('cluster', true);
        return K;
      } catch (e) {
        /* live */
      }
    }
    throw MISS;
  }
  if (!key) {
    count('cluster', false);
    return live();
  }
  return through(
    'cluster',
    file,
    store,
    key,
    (b) => decode(g, o.whole, b, given),
    live,
    (K) => encode(g, K, K.bb),
  );
}

if (ON && typeof document === 'undefined' && /gen-worker/.test(globalThis.location?.pathname || '')) load(GEN);
export async function openGen() {
  if (!ON) return;
  active = true;
  file = GEN;
  globalThis.fastNeed?.(new URL('../../../assets/focus/engine/spd/clusters-gen.bin', import.meta.url));
  store = await load(GEN);
}
export async function closeGen() {
  if (!ON) return;
  active = false;
  store = null;
  release();
  report();
  if (recorder) await recorder.flush();
}

let users = 0;
export function startPage() {
  if (!ON) return;
  users++;
  active = true;
  file = PAGE;
  load(PAGE).then((m) => {
    if (users > 0) store = m;
  });
}
export function closePage() {
  if (!ON || --users > 0) return;
  users = 0;
  active = false;
  store = null;
  release();
  unload(PAGE);
}

export async function serve(jobs, prep) {
  if (!ON) return jobs;
  file = PAGE;
  if (recorder) {
    for (const j of jobs) {
      try {
        const K = prep(j.x, false);
        if (K) j.p.perf = K;
      } catch (e) {}
    }
    return [];
  }
  globalThis.fastNeed?.(new URL('../../../assets/focus/engine/spd/clusters-page.bin', import.meta.url));
  store = await load(PAGE);
  if (!store) {
    count('cluster', false, jobs.length);
    return jobs;
  }
  const rest = [];
  serving = true;
  try {
    for (const j of jobs) {
      let K = null;
      try {
        K = prep(j.x, false);
      } catch (e) {
        K = null;
      }
      if (K) j.p.perf = K;
      else rest.push(j);
    }
  } finally {
    serving = false;
    release();
  }
  count('cluster', false, rest.length);
  return rest;
}
