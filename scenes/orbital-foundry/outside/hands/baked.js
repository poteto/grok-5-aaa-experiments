//
//
import { NC } from './rig.js';
import { withFixes } from './x13clip-hands-fits.js';

export let FITS = {};
let loading = null;
/*                                                                       */
export function loadFits() {
  return (loading ||= (async () => {
    try {
      const url = new URL('./assets/fits.bin', import.meta.url);
      let b;
      if (url.protocol === 'file:' && typeof process !== 'undefined' && process.versions?.node) {
        const fs = await import('node:' + 'fs/promises');
        b = new Uint8Array(await fs.readFile(url));
      } else {
        const r = await fetch(url);
        if (!r.ok) return;
        b = new Uint8Array(await r.arrayBuffer());
      }
      if (b[0] === 0x1f && b[1] === 0x8b)
        b = new Uint8Array(
          await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
        );
      FITS = JSON.parse(new TextDecoder().decode(b));
      FITS = await withFixes(FITS);
    } catch (e) {
      console.warn('[hands] stored fits unavailable:', e?.message || e);
    }
  })());
}

export const FPS = 30;
const Q = 2e-5; //

const b64 = (a) => {
  const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let s = '';
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
  return btoa(s);
};
const un64 = (s, T) => {
  const b = atob(s),
    u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return new T(u.buffer);
};

/** Pack { hz, cur, active, frames } for storage. frames[f]: null or { idx, D, t }. */
export function pack(B) {
  const cur = new Float32Array(B.cur.length * (NC + 3));
  B.cur.forEach((f, i) => {
    cur.set(f.dc, i * (NC + 3));
    cur.set(f.t, i * (NC + 3) + NC);
  });
  const R = B.cur.find((f) => f.R)?.R || null;
  const sets = [],
    map = new Map(),
    idx = [],
    D = [],
    off = [0];
  const fr = B.frames.map((F) => {
    if (!F) return -1;
    if (!F.idx.length) return -2;
    if (!map.has(F)) {
      map.set(F, sets.length);
      sets.push(F);
      for (let q = 0; q < F.idx.length; q++) {
        idx.push(F.idx[q]);
        for (let k = 0; k < 3; k++) D.push(Math.round(F.D[q * 3 + k] / Q));
      }
      off.push(idx.length);
    }
    return map.get(F);
  });
  return {
    hz: B.hz,
    n: B.cur.length,
    cur: b64(cur),
    R,
    act: B.active.map((a) => (a ? 1 : 0)).join(''),
    fr,
    off,
    idx: b64(Uint16Array.from(idx)),
    D: b64(Int16Array.from(D)),
    mask: B.mask ? b64(Uint8Array.from(B.mask, (v) => Math.round(v * 255))) : null,
    sh: B.shift && B.shift.some(Boolean) ? B.shift.map((v) => (v ? v.map((x) => +x.toFixed(5)) : 0)) : null,
  };
}
export const quant = (D) => D.map((v) => Math.round(v / Q) * Q);

/*                                          */
export function player(K, X, R, flatten = true) {
  const cur = un64(K.cur, Float32Array),
    idx = un64(K.idx, Uint16Array),
    D = un64(K.D, Int16Array),
    W = NC + 3,
    g = X.g;
  const flat = (R.flat ||= new Uint8Array(g.n)),
    still = new Uint8Array(K.n),
    run = new Int32Array(K.n);
  for (let i = 0; i < K.n - 1; i++) {
    let d = 0;
    for (let j = 0; j < W; j++)
      d = Math.max(d, Math.abs(cur[i * W + j] - cur[i * W + W + j]) * (j >= NC ? 2000 : j >= 26 ? 40 : 1));
    still[i] = d < 0.1 ? 1 : 0;
    run[i] = i && still[i] && still[i - 1] ? run[i - 1] : i;
  }
  //
  const win = K.win ? un64(K.win.cur, Float32Array) : null,
    w0 = K.win?.f0 ?? 0,
    wn = K.win?.n ?? 0;
  const L1F = { off: K.off, idx, D, dup: R.dup };
  return (t, st) => {
    const u = Math.min(K.n - 1, Math.max(0, t * K.hz)),
      i = Math.min(K.n - 2, Math.floor(u)),
      w = u - i;
    const f = Math.min(K.fr.length - 1, Math.max(0, Math.round(t * FPS))),
      s = flatten || K.fr[f] < 0 ? K.fr[f] : -2;
    const q = t * FPS - w0;
    if (win && q > 1e-6 && q < wn - 1 - 1e-6) {
      const j0 = Math.min(wn - 2, Math.floor(q)),
        v = q - j0,
        a = j0 * W,
        b = a + W,
        at = (j) => win[a + j] + (win[b + j] - win[a + j]) * v;
      for (let j = 0; j < NC; j++) st.c[j] += at(j);
      if (st.key) st.key += '|' + s + ':w' + j0 + '.' + Math.round(v * 12);
      st.fit = {
        l1: L1F,
        s,
        t: [at(NC), at(NC + 1), at(NC + 2)],
        R: K.R,
        raw: s !== -1,
        pre:
          s < 0
            ? null
            : (P) => {
                flat.fill(0);
                for (let q = K.off[s]; q < K.off[s + 1]; q++) {
                  const v = idx[q],
                    o = v * 3;
                  flat[v] = 1;
                  P[o] += D[q * 3] * Q;
                  P[o + 1] += D[q * 3 + 1] * Q;
                  P[o + 2] += D[q * 3 + 2] * Q;
                }
                for (const v of R.dup) {
                  const o = g.weld[v] * 3;
                  P[v * 3] = P[o];
                  P[v * 3 + 1] = P[o + 1];
                  P[v * 3 + 2] = P[o + 2];
                }
                return flat;
              },
      };
      return;
    }
    if (K.act[i] === '0' && K.act[i + 1] === '0' && s === -1) return;
    const a = i * W,
      b = a + W;
    for (let j = 0; j < NC; j++) st.c[j] += cur[a + j] + (cur[b + j] - cur[a + j]) * w;
    const sh = K.sh?.[f] || [0, 0, 0];
    const tt = [0, 1, 2].map((j) => cur[a + NC + j] + (cur[b + NC + j] - cur[a + NC + j]) * w + sh[j]);
    //
    if (st.key) st.key += '|' + s + ':' + (still[i] ? run[i] : i + '.' + Math.round(w * 12));
    //
    st.fit = {
      l1: L1F,
      s,
      t: tt,
      R: K.R,
      raw: s !== -1,
      pre:
        s < 0
          ? null
          : (P) => {
              flat.fill(0);
              for (let q = K.off[s]; q < K.off[s + 1]; q++) {
                const v = idx[q],
                  o = v * 3;
                flat[v] = 1;
                P[o] += D[q * 3] * Q;
                P[o + 1] += D[q * 3 + 1] * Q;
                P[o + 2] += D[q * 3 + 2] * Q;
              }
              for (const v of R.dup) {
                const o = g.weld[v] * 3;
                P[v * 3] = P[o];
                P[v * 3 + 1] = P[o + 1];
                P[v * 3 + 2] = P[o + 2];
              }
              return flat;
            },
    };
  };
}

export function same(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i],
      y = b[i];
    if (typeof x === 'number' ? !(Math.abs(x - y) <= (Math.abs(x) > 50 ? 0.05 : 0.0006)) : x !== y) return false;
  }
  return true;
}

export const maskOf = (K) => (K.mask ? Float32Array.from(un64(K.mask, Uint8Array), (v) => v / 255) : null);

/*                                                                                                */
export function alike(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let s = 0; s < a.length; s++) {
    let ta = 0,
      tb = 0,
      off = 0;
    for (let k = 0; k < a[s].length; k += 2) {
      const x = a[s][k],
        y = b[s][k];
      ta += x;
      tb += y;
      off += Math.abs(x - y);
      if (x > 20 && y > 20 && Math.abs(a[s][k + 1] - b[s][k + 1]) > 6) return false;
    }
    if (off > 0.25 * Math.max(ta, tb) + 30) return false;
  }
  return true;
}
