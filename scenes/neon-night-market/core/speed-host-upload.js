import { SH, flag } from './speed-host.js';

function equal(A, a, B, n) {
  const e = n & ~3;
  for (let i = 0; i < e; i += 4)
    if (A[a + i] !== B[i] || A[a + i + 1] !== B[i + 1] || A[a + i + 2] !== B[i + 2] || A[a + i + 3] !== B[i + 3])
      return false;
  for (let i = e; i < n; i++) if (A[a + i] !== B[i]) return false;
  return true;
}

export function armUpload() {
  const seen = new WeakMap();
  let view = null,
    src = null;
  const info = (SH.info.upload = { parts: 0, skipped: 0 });
  let gen = 0;
  SH.toggles.push(() => {
    gen++;
  });
  SH.hooks.upload = (d, ad, o, parts) => {
    if (!SH.live || !flag('upload', 1) || !(o instanceof Float32Array) || o.byteOffset & 7) return false;
    if (src !== o) {
      src = o;
      view = new Float64Array(o.buffer, o.byteOffset, o.length >> 1);
      gen++;
    }
    let s0 = -1,
      e0 = 0;
    const send = () => {
      if (s0 >= 0 && e0 > s0) d.queue.writeBuffer(ad, s0 * 24, o, s0 * 6, (e0 - s0) * 6);
      s0 = -1;
    };
    for (const p of parts) {
      if (!p.nv) continue;
      if (p.nv >= 2048) {
        let m = seen.get(p);
        const n = p.nv * 3,
          at = p.ov * 3;
        if (!m) {
          m = { copy: null, gen: -1, wait: 0, miss: 0, ad };
          seen.set(p, m);
          info.parts++;
        }
        if (m.wait > 0) m.wait--;
        else if (m.copy && m.gen === gen && m.ad === ad) {
          if (equal(view, at, m.copy, n)) {
            info.skipped++;
            m.miss = 0;
            continue;
          }
          if (++m.miss > 2) {
            m.wait = Math.min(600, 30 << Math.min(5, m.miss - 3));
            m.gen = -1;
          } else m.copy.set(view.subarray(at, at + n));
        } else {
          if (!m.copy) m.copy = new Float64Array(n);
          m.copy.set(view.subarray(at, at + n));
          m.gen = gen;
          m.ad = ad;
        }
      }
      if (s0 >= 0 && p.ov === e0) {
        e0 += p.nv;
        continue;
      }
      send();
      s0 = p.ov;
      e0 = p.ov + p.nv;
    }
    send();
    return true;
  };
}
