import { stored, forget } from './store.js';

export function runReader(off, on) {
  let a = 0,
    b = 0;
  return {
    off() {
      let v = 0,
        s = 0,
        c;
      do {
        if (a >= off.length) throw new Error('seen: short');
        c = off[a++];
        v |= (c & 127) << s;
        s += 7;
      } while (c & 128);
      return v;
    },
    on() {
      let v = 0,
        s = 0,
        c;
      do {
        if (b >= on.length) throw new Error('seen: short');
        c = on[b++];
        v |= (c & 127) << s;
        s += 7;
      } while (c & 128);
      return v + 1;
    },
    done: () => a === off.length && b === on.length,
  };
}

export function eachRun(R, n, fn) {
  let i = R.off();
  while (i < n) {
    const e = Math.min(n, i + R.on());
    fn(i, e);
    i = e < n ? e + R.off() : e;
  }
}

const mix = (h, v) => Math.imul(h ^ (v | 0), 0x01000193) >>> 0;

function spread(view, h) {
  const W = new Uint32Array(view.buffer, view.byteOffset, view.byteLength >> 2),
    n = W.length,
    gap = Math.max(64, (n / 2048) | 0);
  h = mix(h, n);
  for (let i = 0; i < n; i += gap)
    for (let k = i, e = Math.min(n, i + 64); k < e; k++) h = Math.imul(h ^ W[k], 0x01000193);
  return h >>> 0;
}

export function seenKey({ I, P, Lb, wins, o }) {
  let h = spread(Lb, spread(P, spread(I, 0x811c9dc5)));
  const s = JSON.stringify(o);
  for (let i = 0; i < s.length; i++) h = mix(h, s.charCodeAt(i));
  for (const w of wins) {
    h = mix(h, Math.round(w.t0 * 1e4));
    h = mix(h, Math.round(w.t1 * 1e4));
    for (let k = 0; k < w.track.length; k += 10) {
      const q = w.track[k];
      for (const v of [q.p[0], q.p[1], q.p[2], q.f[0] * 10, q.f[1] * 10, q.f[2] * 10, q.fov])
        h = mix(h, Math.round(v * 100));
    }
  }
  return h;
}

export async function storedSeen(what) {
  const S = await stored('seen');
  if (!S) return null;
  forget('seen');
  try {
    if (!(Math.abs(what.aspect - S.aspect) <= 0.006)) return null;
    return seenKey(what) === S.key ? S : null;
  } catch {
    return null;
  }
}

export function hostSets(S, I, Lb, make) {
  const R = runReader(S.off, S.on),
    A = new Uint32Array(S.most),
    B = new Uint32Array(S.most),
    out = [];
  try {
    for (const L of S.ranges) {
      const map = new Map();
      let n = 0,
        all = 0;
      for (let q = 0; q < L.length; q += 2) {
        const f = L[q],
          count = L[q + 1],
          cnt = count / 3,
          at = n;
        let m = 0,
          i = R.off();
        if (f + count > I.length) throw new Error('seen: range');
        while (i < cnt) {
          const e = Math.min(cnt, i + R.on());
          if (n + m + (e - i) * 3 > S.most) throw new Error('seen: length');
          for (let t = f + i * 3, z = f + e * 3; t < z; t += 3) {
            const v = I[t];
            if (Lb[v]) {
              A[n++] = v;
              A[n++] = I[t + 1];
              A[n++] = I[t + 2];
            } else {
              B[m++] = v;
              B[m++] = I[t + 1];
              B[m++] = I[t + 2];
            }
          }
          i = e < cnt ? e + R.off() : e;
        }
        const nl = n - at;
        if (m) {
          A.set(B.subarray(0, m), n);
          n += m;
        }
        map.set(f, [at, nl, m, count]);
        all += cnt;
      }
      out.push({ buf: make(A.subarray(0, n)), map, n, all });
    }
    if (!R.done()) throw new Error('seen: long');
  } catch (e) {
    for (const s of out) s.buf.destroy();
    throw e;
  }
  return out;
}

export function hostMasks(S, I, Lb, w, make) {
  const R = runReader(S.off, S.on),
    B = new Uint32Array(Math.ceil(S.most / 3) + 1),
    out = [],
    lists = [];
  for (const L of S.ranges) {
    const map = new Map();
    let n = 0,
      all = 0;
    w.seek(0);
    for (let q = 0; q < L.length; q += 2) {
      const f = L[q],
        count = L[q + 1],
        cnt = count / 3,
        at = n;
      let m = 0,
        i = R.off();
      if (f + count > I.length) throw new Error('seen: range');
      if (f % 3) throw new Error('seen: unaligned');
      while (i < cnt) {
        const e = Math.min(cnt, i + R.on());
        if (n + m * 3 + (e - i) * 3 > S.most) throw new Error('seen: length');
        for (let t = f + i * 3, z = f + e * 3; t < z; t += 3) {
          if (Lb[I[t]]) {
            w.add(t / 3);
            n += 3;
          } else B[m++] = t / 3;
        }
        i = e < cnt ? e + R.off() : e;
      }
      const nl = n - at;
      w.seek(n / 3);
      for (let k = 0; k < m; k++) w.add(B[k]);
      w.seek((n += m * 3) / 3);
      map.set(f, [at, nl, m * 3, count]);
      all += cnt;
    }
    lists.push({ ...w.end(), n });
    out.push({ buf: null, map, n, all });
  }
  if (!R.done()) throw new Error('seen: long');
  make(w.words(), lists).forEach((h, k) => (out[k].buf = h));
  return out;
}
