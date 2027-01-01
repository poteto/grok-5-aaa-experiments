const RANGE = 2.4,
  Q = 127 / RANGE;

export function keyOf(cfgs) {
  let h = 2166136261 >>> 0;
  const eat = (v) => {
    h = Math.imul(h ^ (v & 255), 16777619) >>> 0;
  };
  for (const c of cfgs) {
    const { solid, drag, ...rest } = c,
      s = JSON.stringify(rest);
    for (let i = 0; i < s.length; i++) eat(s.charCodeAt(i));
    for (let i = 0; i < solid.length; i += 7) eat(solid[i]);
  }
  return h.toString(16);
}

export function pack(list, key) {
  const head = {
    key,
    list: list.map(({ o, h, n, t0, dt, nf, crests, mean }) => ({
      o,
      h,
      n,
      t0,
      dt,
      nf,
      crests,
      mean: Array.from(mean),
    })),
  };
  const hb = new TextEncoder().encode(JSON.stringify(head)),
    size = list.reduce((a, r) => a + r.solid.length + r.data.length, 4 + hb.length);
  const out = new Uint8Array(size);
  new DataView(out.buffer).setUint32(0, hb.length, true);
  out.set(hb, 4);
  let at = 4 + hb.length;
  for (const r of list) {
    out.set(r.solid, at);
    at += r.solid.length;
    const F = r.solid.length * 3,
      q = new Int8Array(r.data.length);
    for (let i = 0; i < q.length; i++) q[i] = Math.max(-127, Math.min(127, Math.round(r.data[i] * Q)));
    for (let i = 0; i < q.length; i++) out[at + i] = (q[i] - (i >= F ? q[i - F] : 0)) & 255;
    at += q.length;
  }
  return out;
}

export function unpack(buf, key) {
  const u = new Uint8Array(buf),
    hl = new DataView(buf).getUint32(0, true),
    head = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + hl)));
  if (key === null) return { key: head.key, list: unpack(buf, head.key) };
  if (head.key !== key) return null;
  let at = 4 + hl;
  if (head.low) return unpackLow(buf, head, at);
  return head.list.map((r) => {
    const N = r.n[0] * r.n[1] * r.n[2],
      F = N * 3,
      solid = u.slice(at, at + N);
    at += N;
    const q = new Int8Array(F),
      data = new Float32Array(F * r.nf),
      lut = new Float32Array(256);
    for (let i = -128; i < 128; i++) lut[i & 255] = i / Q;
    for (let f = 0, o = 0; f < r.nf; f++)
      for (let i = 0; i < F; i++) {
        const v = (q[i] + u[at++]) & 255;
        q[i] = v;
        data[o++] = lut[v];
      }
    return { ...r, mean: Float32Array.from(r.mean), solid, data };
  });
}

function unpackLow(buf, head, at) {
  const u = new Uint8Array(buf);
  return head.list.map((r) => {
    const N = r.n[0] * r.n[1] * r.n[2],
      F = N * 3,
      K = r.k,
      solid = u.slice(at, at + N);
    at += N;
    const W = new Float32Array(buf.slice(at, at + r.nf * K * 4));
    at += r.nf * K * 4;
    const P = new Int8Array(K * F);
    for (let c = 0; c < K; c++)
      for (let e = 0; e < 3; e++) {
        let p = 0;
        for (let i = 0; i < N; i++) {
          p = (p + u[at++]) & 255;
          P[c * F + i * 3 + e] = (p << 24) >> 24;
        }
      }
    const { k, ...rest } = r,
      low = { K, F, W, P };
    return { ...rest, mean: Float32Array.from(r.mean), solid, data: expand(low, r.nf), low };
  });
}

const LUT = Float32Array.from({ length: 256 }, (_, i) => ((i << 24) >> 24) / Q);
function expand({ K, F, W, P }, nf) {
  const V = new Float32Array(K * F),
    data = new Float32Array(F * nf);
  for (let i = 0; i < V.length; i++) V[i] = LUT[P[i] & 255];
  for (let f = 0; f < nf; f++) {
    const o = f * F;
    for (let c = 0; c < K; c++) {
      const w = W[f * K + c],
        v = c * F;
      for (let i = 0; i < F; i++) data[o + i] += w * V[v + i];
    }
  }
  return data;
}

export function holdFlow(R) {
  const low = R.low;
  delete R.low;
  const H = { data: R.data, release() {}, at: null };
  if (!low) return H;
  const { K, F, W, P } = low,
    fr = Math.fround;
  let reads = 0;
  const again = () => {
    if (!H.data) H.data = expand(low, R.nf);
    return H.data;
  };
  const cell = (f, i) => {
    let v = 0;
    for (let c = 0; c < K; c++) v = fr(v + W[f * K + c] * LUT[P[c * F + i] & 255]);
    return v;
  };
  const A = new Float32Array(6);
  H.at = (f, q) => {
    if (++reads > 1.6e6) again();
    for (let e = 0; e < 3; e++) {
      A[e] = cell(f, q * 3 + e);
      A[3 + e] = cell(f + 1, q * 3 + e);
    }
    return A;
  };
  H.release = () => {
    H.data = null;
    reads = 0;
  };
  Object.defineProperty(R, 'data', { get: again, enumerable: true, configurable: true });
  return H;
}

let ahead = null;
export async function readStored() {
  const res = await fetch(new URL('../../assets/f8-surge/flow.bin', import.meta.url));
  if (!res.ok) return null;
  let buf = await res.arrayBuffer();
  const b = new Uint8Array(buf, 0, 2);
  if (b[0] === 0x1f && b[1] === 0x8b)
    buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return buf;
}

const open = () => {
  if (typeof Worker === 'undefined') return readStored().then((buf) => (buf ? unpack(buf, null) : null));
  return new Promise((res, rej) => {
    const w = new Worker(new URL('./pool.worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (e) => {
      w.terminate();
      e.data.error ? rej(new Error(e.data.error)) : res(e.data.result);
    };
    w.onerror = (e) => {
      w.terminate();
      rej(e);
    };
    w.postMessage({ id: 1, url: new URL('./stored.worker.js', import.meta.url).href });
  }).catch(() => readStored().then((buf) => (buf ? unpack(buf, null) : null)));
};
export function fetchStored() {
  if (!ahead) ahead = open().catch(() => null);
}
export async function loadStored(key) {
  try {
    const r = await (ahead || open());
    ahead = null;
    return r && r.key === key ? r.list : null;
  } catch {
    return null;
  }
}
