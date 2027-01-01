//
//
import { weld } from './mesh.js';

const spread10 = (v) => {
  v &= 1023;
  v = (v | (v << 16)) & 0x030000ff;
  v = (v | (v << 8)) & 0x0300f00f;
  v = (v | (v << 4)) & 0x030c30c3;
  v = (v | (v << 2)) & 0x09249249;
  return v;
};

//
export function regions(F, st, I, nv, box, size = 24000) {
  const nt = I.length / 3,
    n = Math.max(1, Math.min(64, Math.round(nt / size)));
  const ext = Math.max(box.hi[0] - box.lo[0], box.hi[1] - box.lo[1], box.hi[2] - box.lo[2], 1e-3),
    q = 1023 / ext;
  const key = new Uint32Array(nt);
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3] * st,
      b = I[t * 3 + 1] * st,
      c = I[t * 3 + 2] * st;
    key[t] =
      spread10((((F[a] + F[b] + F[c]) / 3 - box.lo[0]) * q) | 0) |
      (spread10((((F[a + 1] + F[b + 1] + F[c + 1]) / 3 - box.lo[1]) * q) | 0) << 1) |
      (spread10((((F[a + 2] + F[b + 2] + F[c + 2]) / 3 - box.lo[2]) * q) | 0) << 2);
  }
  let src = new Uint32Array(nt),
    dst = new Uint32Array(nt);
  for (let t = 0; t < nt; t++) src[t] = t;
  const cnt = new Uint32Array(1024);
  for (let sh = 0; sh < 30; sh += 10) {
    cnt.fill(0);
    for (let t = 0; t < nt; t++) cnt[(key[src[t]] >>> sh) & 1023]++;
    let s = 0;
    for (let i = 0; i < 1024; i++) {
      const c = cnt[i];
      cnt[i] = s;
      s += c;
    }
    for (let t = 0; t < nt; t++) dst[cnt[(key[src[t]] >>> sh) & 1023]++] = src[t];
    const tmp = src;
    src = dst;
    dst = tmp;
  }
  const reg = new Uint8Array(nt),
    parts = [];
  const W = weld(F, st, nv),
    own = new Int16Array(W.count).fill(-1),
    pin = new Uint8Array(W.count);
  for (let r = 0; r < n; r++) {
    const a = Math.floor((r * nt) / n),
      b = Math.floor(((r + 1) * nt) / n),
      idx = new Uint32Array((b - a) * 3);
    for (let i = a; i < b; i++) {
      const t = src[i];
      reg[t] = r;
      for (let k = 0; k < 3; k++) {
        const v = I[t * 3 + k],
          w = W.id[v];
        idx[(i - a) * 3 + k] = v;
        if (own[w] < 0) own[w] = r;
        else if (own[w] !== r) pin[w] = 1;
      }
    }
    parts.push({ idx });
  }
  const lock = new Uint8Array(nv);
  for (let i = 0; i < nv; i++) lock[i] = pin[W.id[i]];
  return { reg, n, lock, parts };
}

//
export function jobOf(F, st, X, R, r, o) {
  const I = R.parts[r].idx,
    map = new Map(),
    map2 = [];
  const idx = new Uint32Array(I.length);
  for (let i = 0; i < I.length; i++) {
    const v = I[i];
    let m = map.get(v);
    if (m === undefined) {
      m = map2.length;
      map.set(v, m);
      map2.push(v);
    }
    idx[i] = m;
  }
  const n = map2.length,
    pos = new Float32Array(n * 3),
    lock = new Uint8Array(n),
    att = new Uint8Array(n * 4),
    uv = X && o.uv ? new Float32Array(n * 2) : null;
  const B = new Uint8Array(F.buffer, F.byteOffset, F.byteLength),
    ch = o.uv ? 4 : 5;
  for (let i = 0; i < n; i++) {
    const v = map2[i],
      p = v * st;
    pos[i * 3] = F[p];
    pos[i * 3 + 1] = F[p + 1];
    pos[i * 3 + 2] = F[p + 2];
    lock[i] = R.lock[v];
    const b = (p + ch) * 4;
    att[i * 4] = B[b];
    att[i * 4 + 1] = B[b + 1];
    att[i * 4 + 2] = B[b + 2];
    att[i * 4 + 3] = B[b + 3];
    if (uv) {
      uv[i * 2] = X[v * 3 + 1];
      uv[i * 2 + 1] = X[v * 3 + 2];
    }
  }
  return { pos, idx, lock, att, uv, map: Uint32Array.from(map2), o };
}

export function buildJob(reduceIdx, J) {
  const light = J.o.uv
    ? { col: J.att, uv: J.uv || undefined, attrWeight: J.o.aw ?? 3 }
    : { lit: J.att, litWeight: 1, shadeGain: 2 };
  const L = reduceIdx(J.pos, 3, J.idx, { levels: 5, ratio: 0.4, lock: J.lock, ...light, dropSmall: 0, minTris: 200 });
  return L.slice(1).map((l) => {
    const idx = new Uint32Array(l.idx.length);
    for (let i = 0; i < idx.length; i++) idx[i] = J.map[l.idx[i]];
    return { idx, err: l.err, shade: l.shade || 0 };
  });
}

let pool = null;
export function workers(n = 4) {
  if (pool) return pool;
  const Q = [],
    W = [];
  const next = (w) => {
    const j = Q.shift();
    w.busy = !!j;
    if (!j) return;
    w.job = j;
    const d = j.data;
    w.w.postMessage(d, [
      d.pos.buffer,
      d.idx.buffer,
      d.lock.buffer,
      d.att.buffer,
      d.map.buffer,
      ...(d.uv ? [d.uv.buffer] : []),
    ]);
  };
  try {
    for (let i = 0; i < n; i++) {
      const w = { w: new Worker(new URL('./coarsew.js', import.meta.url), { type: 'module' }), busy: false };
      w.w.onmessage = (e) => {
        const j = w.job;
        w.job = null;
        j.res(e.data);
        next(w);
      };
      w.w.onerror = (e) => {
        console.warn('lod: worker failed', e.message);
        w.dead = true;
        w.job?.res(null);
        w.job = null;
        if (W.every((x) => x.dead)) while (Q.length) Q.shift().res(null);
      };
      W.push(w);
    }
  } catch (e) {
    console.warn('lod: no workers', e);
  }
  return (pool = {
    run(data) {
      return new Promise((res) => {
        const live = W.filter((w) => !w.dead);
        if (!live.length) return res(null);
        Q.push({ data, res });
        const w = live.find((w) => !w.busy);
        if (w) next(w);
      });
    },
    end() {
      for (const w of W) w.w.terminate();
      pool = null;
    },
  });
}
