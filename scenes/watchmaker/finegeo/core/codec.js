export function codec() {
  let out = new Uint8Array(1 << 20),
    at = 0;
  const room = (n) => {
    if (at + n > out.length) {
      const o = new Uint8Array(Math.max(out.length * 2, at + n));
      o.set(out.subarray(0, at));
      out = o;
    }
  };
  const put = (v) => {
    while (v > 127) {
      out[at++] = (v & 127) | 128;
      v >>>= 7;
    }
    out[at++] = v;
  };
  const put4 = (v) => {
    out[at] = v;
    out[at + 1] = v >>> 8;
    out[at + 2] = v >>> 16;
    out[at + 3] = v >>> 24;
    at += 4;
  };
  const size = (v) => (v < 128 ? 1 : v < 16384 ? 2 : v < 2097152 ? 3 : v < 268435456 ? 4 : 5);
  const zig = (x) => ((x << 1) ^ (x >> 31)) >>> 0;
  let table = new Int32Array(1024),
    dict = new Uint32Array(1024),
    code = new Uint32Array(1024);
  function column(U, o, n, W) {
    room(n * 5 + 16);
    let hs = 64;
    while (hs < n * 2) hs <<= 1;
    if (table.length < hs) table = new Int32Array(hs);
    if (dict.length < n) {
      dict = new Uint32Array(n * 2);
      code = new Uint32Array(n * 2);
    }
    const mask = hs - 1;
    table.fill(-1, 0, hs);
    let nd = 0,
      delta = 0,
      runs = 0,
      prev = 0,
      last = -1;
    for (let i = 0, k = o; i < n; i++, k += W) {
      const v = U[k];
      delta += size(zig((v - prev) | 0));
      prev = v;
      let h = Math.imul(v, 0x9e3779b1);
      h = (h ^ (h >>> 15)) & mask;
      let e;
      for (;;) {
        e = table[h];
        if (e < 0) {
          e = table[h] = nd;
          dict[nd++] = v;
          break;
        }
        if (dict[e] === v) break;
        h = (h + 1) & mask;
      }
      code[i] = e;
      runs += size(zig(e - last));
      last = e;
    }
    if (nd === 1) {
      out[at++] = 0;
      put4(dict[0]);
      return;
    }
    const flat = nd > 65536 ? Infinity : nd * 4 + n * (nd <= 256 ? 1 : 2),
      walk = nd * 4 + runs,
      best = Math.min(flat, walk, delta, n * 4);
    if (best === n * 4) {
      out[at++] = 1;
      for (let i = 0, k = o; i < n; i++, k += W) put4(U[k]);
      return;
    }
    if (best === delta) {
      out[at++] = 2;
      prev = 0;
      for (let i = 0, k = o; i < n; i++, k += W) {
        const v = U[k];
        put(zig((v - prev) | 0));
        prev = v;
      }
      return;
    }
    const mode = best === walk ? 5 : nd <= 256 ? 3 : 4;
    out[at++] = mode;
    put(nd);
    for (let e = 0; e < nd; e++) put4(dict[e]);
    if (mode === 3) for (let i = 0; i < n; i++) out[at++] = code[i];
    else if (mode === 4)
      for (let i = 0; i < n; i++) {
        out[at++] = code[i];
        out[at++] = code[i] >>> 8;
      }
    else {
      last = -1;
      for (let i = 0; i < n; i++) {
        put(zig(code[i] - last));
        last = code[i];
      }
    }
  }
  function indices(I, f, n) {
    room(n * 5 + 8);
    let next = 0;
    for (let t = f; t < f + n; t++) {
      const v = I[t];
      put(next - v);
      if (v === next) next++;
    }
  }
  function writer() {
    at = 0;
    return {
      verts(U, first, n, W) {
        const a = at;
        if (n) for (let e = 0; e < W; e++) column(U, first * W + e, n, W);
        return a;
      },
      index(I, f, n) {
        const a = at;
        indices(I, f, n);
        return a;
      },
      finish() {
        return out.slice(0, at);
      },
    };
  }
  let book = new Uint32Array(4096);
  function readVerts(S, a, n, W, D, o) {
    if (!n) return a;
    for (let e = 0; e < W; e++) {
      const mode = S[a++];
      let k = o + e;
      const end = k + n * W;
      if (mode === 0) {
        const v = S[a] | (S[a + 1] << 8) | (S[a + 2] << 16) | (S[a + 3] << 24);
        a += 4;
        for (; k < end; k += W) D[k] = v;
        continue;
      }
      if (mode === 1) {
        for (; k < end; k += W, a += 4) D[k] = S[a] | (S[a + 1] << 8) | (S[a + 2] << 16) | (S[a + 3] << 24);
        continue;
      }
      if (mode === 2) {
        let v = 0;
        for (; k < end; k += W) {
          let z = S[a++];
          if (z > 127) {
            z &= 127;
            let s = 7,
              b;
            do {
              b = S[a++];
              z |= (b & 127) << s;
              s += 7;
            } while (b > 127);
          }
          v = (v + ((z >>> 1) ^ -(z & 1))) | 0;
          D[k] = v;
        }
        continue;
      }
      let nd = S[a++];
      if (nd > 127) {
        nd &= 127;
        let s = 7,
          b;
        do {
          b = S[a++];
          nd |= (b & 127) << s;
          s += 7;
        } while (b > 127);
      }
      if (nd > book.length) book = new Uint32Array(nd * 2);
      for (let i = 0; i < nd; i++, a += 4) book[i] = S[a] | (S[a + 1] << 8) | (S[a + 2] << 16) | (S[a + 3] << 24);
      if (mode === 3) for (; k < end; k += W) D[k] = book[S[a++]];
      else if (mode === 4) for (; k < end; k += W, a += 2) D[k] = book[S[a] | (S[a + 1] << 8)];
      else {
        let c = -1;
        for (; k < end; k += W) {
          let z = S[a++];
          if (z > 127) {
            z &= 127;
            let s = 7,
              b;
            do {
              b = S[a++];
              z |= (b & 127) << s;
              s += 7;
            } while (b > 127);
          }
          c += (z >>> 1) ^ -(z & 1);
          D[k] = book[c];
        }
      }
    }
    return a;
  }
  function readIndex(S, a, n, D, o, off) {
    let next = 0;
    for (const end = o + n; o < end; o++) {
      let d = S[a++];
      if (d > 127) {
        d &= 127;
        let s = 7,
          b;
        do {
          b = S[a++];
          d |= (b & 127) << s;
          s += 7;
        } while (b > 127);
      }
      const v = next - d;
      if (d === 0) next++;
      D[o] = v + off;
    }
  }
  const BLOCK = 8192;
  function packMesh(U, n, W, I) {
    const w = writer();
    for (let i = 0; i < n; i += BLOCK) w.verts(U, i, Math.min(BLOCK, n - i), W);
    const split = w.index(I, 0, I.length);
    return { bytes: w.finish(), split, n, W, count: I.length };
  }
  function unpackVerts(M, D) {
    let a = 0;
    for (let i = 0; i < M.n; i += BLOCK) a = readVerts(M.bytes, a, Math.min(BLOCK, M.n - i), M.W, D, i * M.W);
    return D;
  }
  function unpackIndex(M, D) {
    readIndex(M.bytes, M.split, M.count, D, 0, 0);
    return D;
  }
  return { writer, readVerts, readIndex, packMesh, unpackVerts, unpackIndex };
}
export const { writer, readVerts, readIndex, packMesh, unpackVerts, unpackIndex } = codec();

export function ahead() {
  let w = null,
    url = null,
    gen = 0,
    dead = false;
  const got = new Map();
  const start = () => {
    if (w || dead) return w;
    try {
      const src = `const C = (${codec})(); self.onmessage = ({ data: { gen, jobs } }) => { for (const j of jobs) { const V = new Uint32Array(j.n * j.W), I = j.wide === false ? new Uint16Array(j.m) : new Uint32Array(j.m); if (j.mesh) { const M = { bytes: j.S, split: j.split, n: j.n, W: j.W, count: j.m }; C.unpackVerts(M, V); C.unpackIndex(M, I); } else { C.readVerts(j.S, 0, j.n, j.W, V, 0); C.readIndex(j.S, j.split, j.m, I, 0, 0); } self.postMessage({ gen, id: j.id, V, I }, [V.buffer, I.buffer]); } };`;
      url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      w = new Worker(url);
      w.onmessage = ({ data }) => {
        if (data.gen === gen) got.set(data.id, data);
      };
      w.onerror = (e) => {
        if (e.preventDefault) e.preventDefault();
        dead = true;
        stop();
      };
    } catch (e) {
      dead = true;
    }
    return w;
  };
  const stop = () => {
    if (w) w.terminate();
    if (url) URL.revokeObjectURL(url);
    w = url = null;
  };
  return {
    ask(jobs) {
      gen++;
      got.clear();
      if (jobs.length && start())
        w.postMessage(
          { gen, jobs },
          jobs.map((j) => j.S.buffer),
        );
    },
    take(id) {
      const j = got.get(id);
      if (j) got.delete(id);
      return j;
    },
    peek: (id) => got.get(id),
    clear() {
      gen++;
      got.clear();
    },
    stop() {
      gen++;
      got.clear();
      stop();
    },
  };
}
