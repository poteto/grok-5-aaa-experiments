//
//

const VERSION = 1,
  QF = 1e-5; //
let STORE = [],
  loading = null;

const gunzip = async (b) =>
  new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());

/*                                */
export function loadStored() {
  return (loading ||= (async () => {
    try {
      const url = new URL('./assets/touch.bin', import.meta.url);
      let b;
      if (url.protocol === 'file:' && typeof process !== 'undefined' && process.versions?.node) {
        const fs = await import('node:' + 'fs/promises');
        b = new Uint8Array(await fs.readFile(url));
      } else {
        const r = await fetch(url);
        if (!r.ok) return;
        b = new Uint8Array(await r.arrayBuffer());
      }
      if (b[0] === 0x1f && b[1] === 0x8b) b = await gunzip(b);
      STORE = unpack(b);
    } catch (e) {
      if (e?.code !== 'ENOENT') console.warn('[soft] stored contact unavailable:', e?.message || e);
    }
  })());
}
export const forget = () => {
  STORE = [];
};
export const stored = () => STORE;

/* 
                                                                                                                       
                                                                                           
 */
export function printer() {
  let a = 0x811c9dc5,
    b = 0x9e3779b9;
  const sig = [];
  const int = (v) => {
    v |= 0;
    a = Math.imul(a ^ v, 0x01000193);
    b = Math.imul(b ^ (v + 0x7f4a7c15), 0x85ebca6b);
    b ^= b >>> 13;
  };
  const str = (s) => {
    for (let i = 0; i < s.length; i++) int(s.charCodeAt(i));
    int(s.length);
  };
  const arr = (A, n = 96) => {
    int(A.length);
    const st = Math.max(1, Math.floor(A.length / n));
    for (let i = 0; i < A.length; i += st) sig.push(A[i]);
  };
  str('touch' + VERSION);
  return {
    int,
    str,
    arr,
    done: () => {
      const hex = () => (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0'),
        hash = hex();
      for (const v of sig) int(Math.round(v * 1e4));
      return { hash, digest: hex(), sig: Float32Array.from(sig) };
    },
  };
}

/*                                               */
export function find(key, tol = 5e-4) {
  for (const e of STORE) {
    if (e.head.hash !== key.hash || e.sig.length !== key.sig.length) continue;
    let ok = true;
    for (let i = 0; i < key.sig.length; i++)
      if (!(Math.abs(e.sig[i] - key.sig[i]) <= tol)) {
        ok = false;
        break;
      }
    if (ok) return e;
  }
  return null;
}

//
export function pack(entries) {
  const blocks = [];
  let off = 0;
  const put = (A) => {
    const u = new Uint8Array(A.buffer, A.byteOffset, A.byteLength),
      r = [off, A.length];
    blocks.push(u);
    off += (u.length + 3) & ~3;
    return r;
  };
  const heads = entries.map((e) => {
    const { fields, nc } = e,
      nf = fields.length,
      F = new Int16Array(nf * nc),
      prev = new Int16Array(nc);
    //
    for (let f = 0; f < nf; f++)
      for (let c = 0; c < nc; c++) {
        const q = Math.max(-32767, Math.min(32767, Math.round(fields[f][c] / QF)));
        F[f * nc + c] = q - prev[c];
        prev[c] = q;
      }
    return { ...e.head, sig: put(e.sig), fields: put(F), data: put(e.data) };
  });
  const H = new TextEncoder().encode(JSON.stringify({ v: VERSION, heads })),
    hl = (H.length + 3) & ~3,
    out = new Uint8Array(4 + hl + off);
  new DataView(out.buffer).setUint32(0, H.length, true);
  out.set(H, 4);
  let p = 4 + hl;
  for (const u of blocks) {
    out.set(u, p);
    p += (u.length + 3) & ~3;
  }
  return out;
}
export function unpack(b) {
  const buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength),
    n = new DataView(buf).getUint32(0, true);
  const J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  if (J.v !== VERSION) return [];
  const o = 4 + ((n + 3) & ~3);
  return J.heads.map((head) => ({
    head,
    sig: new Float32Array(buf, o + head.sig[0], head.sig[1]),
    data: new Float32Array(buf, o + head.data[0], head.data[1]),
    fields: () => {
      const F = new Int16Array(buf, o + head.fields[0], head.fields[1]),
        nc = head.nc,
        prev = new Int16Array(nc),
        out = [];
      for (let f = 0; f < head.nf; f++) {
        const D = new Float32Array(nc);
        for (let c = 0; c < nc; c++) {
          prev[c] += F[f * nc + c];
          D[c] = prev[c] * QF;
        }
        out.push(D);
      }
      return out;
    },
  }));
}
