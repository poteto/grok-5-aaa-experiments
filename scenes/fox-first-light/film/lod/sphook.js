import { memo } from './pick.js';
import { fill } from './vis.js';

export const COARSE = { k: 0, tris: 0, was: 0, calls: 0 };

export function coarseCut(dev, h, I, label = 'lodCoarse') {
  let M = null,
    buf = null,
    cpu = null,
    held = null,
    ok = false;
  const Q = { n: 0, buf: null };
  Q.get = (v, thr, S) => {
    M ||= memo(h);
    M.get(v, thr, null, 0);
    if (ok && !M.changed && S === held) return Q;
    held = S;
    ok = true;
    const need = M.tris * 3;
    if (!buf || buf.size < need * 4) {
      const sz = Math.max((need * 1.5) | 0, 30000);
      buf = Q.buf = dev.createBuffer({ size: sz * 4, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST, label });
      cpu = new Uint32Array(sz);
    }
    Q.n = fill(cpu, 0, h, I, M.buf, M.n, S);
    if (Q.n) dev.queue.writeBuffer(buf, 0, cpu, 0, Q.n);
    return Q;
  };
  return Q;
}

export function hookSpeed(L, r) {
  if (!L.loaded) {
    if (globalThis.spLod?.__rlod) delete globalThis.spLod;
    return;
  }
  const own = new Map(),
    byName = new Map();
  const keep = () => {
    for (const m of r.modules || [])
      if (typeof m.drawOpaque === 'function' && !own.has(m)) {
        own.set(m, m.drawOpaque);
        byName.set(m.name, m);
      }
  };
  keep();
  const P = L.params;
  P.cache ??= 2;
  let busy = false;
  const st = (L.stats.cache = { calls: 0, tris: 0, was: 0 });
  const hook = {
    scale: P.cache > 0 ? +P.cache : 2,
    draw(pass, f, how) {
      let m = how?.module;
      if (typeof m === 'string') m = byName.get(m) || r.modules.find((q) => q.name === how.module);
      if (m && !own.has(m) && byName.has(m.name)) m = byName.get(m.name);
      if (!m || busy) throw new Error('spLod.draw: no module');
      if (m._off) return;
      const d = own.get(m) || m.drawOpaque;
      if (typeof d !== 'function') return;
      busy = true;
      const s = +(how?.scale ?? hook.scale);
      COARSE.k = P.on > 0 && P.err > 0 && P.cache > 0 && !L.mode() && s > 1 ? Math.min(s, 6) : 0;
      COARSE.tris = COARSE.was = 0;
      try {
        return d.call(m, pass, f);
      } finally {
        busy = false;
        COARSE.k = 0;
        st.calls++;
        st.tris = COARSE.tris;
        st.was = COARSE.was;
        st[m.name] ||= [0, 0];
        st[m.name][0] = COARSE.was;
        st[m.name][1] = COARSE.tris;
      }
    },
  };
  Object.defineProperty(hook, '__rlod', { value: true });
  Object.defineProperty(hook, 'keep', { value: keep });
  globalThis.spLod = hook;
  return hook;
}
