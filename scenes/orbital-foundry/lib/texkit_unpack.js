//
export const gunzip = async (b) =>
  new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());

function unfilter(P, w, rows, c, f, out) {
  const n = w * rows;
  for (let k = 0; k < c; k++) {
    const o = k * n;
    if (f === 1) {
      for (let y = 0; y < rows; y++) {
        let a = 0;
        const r = o + y * w;
        for (let x = 0; x < w; x++) P[r + x] = a = (a + P[r + x]) & 255;
      }
    } else if (f === 2) {
      for (let i = o + w; i < o + n; i++) P[i] = P[i] + P[i - w];
    } else if (f === 3) {
      for (let x = 1; x < w; x++) P[o + x] = P[o + x] + P[o + x - 1];
      for (let y = 1; y < rows; y++) {
        const r = o + y * w;
        let a = (P[r] + P[r - w]) & 255,
          cc = P[r - w];
        P[r] = a;
        for (let i = r + 1; i < r + w; i++) {
          const b = P[i - w];
          let p = a + b - cc;
          p = p < 0 ? 0 : p > 255 ? 255 : p;
          a = (P[i] + p) & 255;
          P[i] = a;
          cc = b;
        }
      }
    }
  }
  if (c === 1) {
    out.set(P.subarray(0, n));
    return out;
  }
  for (let k = 0; k < c; k++) {
    const o = k * n;
    for (let i = 0, j = k; i < n; i++, j += c) out[j] = P[o + i];
  }
  return out;
}

export function expand(d, s, c, n) {
  if (s === c) return d;
  const o = new Uint8Array(n * c);
  if (c === 4 && s === 3) {
    for (let i = 0, j = 0; i < n * 4; i += 4, j += 3) {
      o[i] = d[j];
      o[i + 1] = d[j + 1];
      o[i + 2] = d[j + 2];
      o[i + 3] = 255;
    }
    return o;
  }
  if (c === 4 && s === 1) {
    for (let i = 0; i < n; i++) {
      const v = d[i];
      o[4 * i] = o[4 * i + 1] = o[4 * i + 2] = v;
      o[4 * i + 3] = 255;
    }
    return o;
  }
  for (let i = 0; i < n; i++)
    for (let k = 0; k < c; k++) o[i * c + k] = k < s ? d[i * s + k] : k === 3 ? 255 : s === 1 ? d[i] : 0;
  return o;
}

export function toNormal(d, c, n) {
  const o = new Uint8Array(n * 4);
  for (let i = 0, j = 0, k = 0; i < n; i++, j += 4, k += c) {
    o[j] = d[k];
    o[j + 1] = d[k + 1];
    o[j + 3] = c === 4 ? d[k + 3] : 255;
  }
  return o;
}
export async function unpack({ b, w, rows, c, f, g, nrm }) {
  const P = await gunzip(b),
    d = unfilter(P, w, rows, c, f, c === 1 ? P : new Uint8Array(w * rows * c));
  const r = nrm ? toNormal(d, c, w * rows) : expand(d, c, g, w * rows);
  globalThis.__mf?.(...[P, d].filter((x) => x.buffer !== r.buffer));
  return r;
}
if (
  typeof WorkerGlobalScope !== 'undefined' &&
  globalThis instanceof WorkerGlobalScope &&
  /texkit_unpack/.test(globalThis.location?.href || '')
)
  globalThis.onmessage = async ({ data }) => {
    try {
      const out = await unpack(data);
      postMessage({ id: data.id, out }, [out.buffer]);
    } catch (e) {
      postMessage({ id: data.id, err: String(e?.message || e) });
    }
  };
