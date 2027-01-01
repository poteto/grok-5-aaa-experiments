import { KEEP } from './keep.js';

function makeHub() {
  const W = [],
    joins = new WeakMap(),
    byRank = (a, b) => a.rank - b.rank;
  let held = new WeakMap(),
    off = null;
  const arm = () => {
    const P = GPUBuffer.prototype,
      get = P.getMappedRange,
      un = P.unmap;
    let on = true;
    const g2 = function (...a) {
      const r = get.apply(this, a);
      if (on && r.byteLength === this.size && W.some((w) => w.want(this))) held.set(this, r);
      return r;
    };
    const u2 = function () {
      const r = on && held.get(this);
      if (r) {
        held.delete(this);
        for (const w of W.slice())
          if (W.includes(w) && w.want(this))
            try {
              w.take(this, r);
            } catch (e) {
              console.warn('falls site: ' + w.what + ' left alone', e);
            }
      }
      return un.call(this);
    };
    P.getMappedRange = g2;
    P.unmap = u2;
    off = () => {
      on = false;
      off = null;
      held = new WeakMap();
      if (P.getMappedRange === g2) P.getMappedRange = get;
      if (P.unmap === u2) P.unmap = un;
    };
  };
  const watch = (rank, what, want, take) => {
    if (typeof GPUBuffer === 'undefined') return () => {};
    const w = { rank, what, want, take };
    W.push(w);
    W.sort(byRank);
    if (!off) arm();
    return () => {
      const i = W.indexOf(w);
      if (i < 0) return;
      W.splice(i, 1);
      if (!W.length) off();
    };
  };
  const make = (eng, dev) => {
    const J = { list: [], T: {} },
      each = (f) => {
        for (const m of J.list)
          try {
            f(m);
          } catch (e) {
            console.warn('falls site:', e);
          }
      };
    const tex = (w, h, format, usage) => {
      const t = dev.createTexture({ size: [w, h], format, usage });
      return { t, v: t.createView() };
    };
    J.get = (k, w, h, cut) => {
      let T = J.T[k];
      if (T && T.w === w && T.h === h) return T;
      if (T) T.a.forEach((q) => q.t.destroy());
      return (J.T[k] = {
        w,
        h,
        a: cut ? [tex(w, h, 'depth32float', 20), tex(w, h, 'r32float', 20)] : [tex(w, h, 'rgba16float', 6)],
      });
    };
    J.fit = () => {
      if (eng.T) each((m) => m.fit(eng.iw, eng.ih, eng.T.depthV));
    };
    J.free = () => {
      for (const k in J.T) J.T[k].a.forEach((q) => q.t.destroy());
      J.T = {};
    };
    const attach = () => {
      const X = (J.X = eng.ext ||= {}),
        prev = X.afterOpaque,
        rs = X.resize,
        rd = X.xReady;
      X.afterOpaque = (e, O) => {
        const r = prev ? prev.call(X, e, O) : undefined;
        for (const m of J.list) m.run(e, O);
        return r;
      };
      X.resize = (...a) => {
        rs?.apply(X, a);
        J.fit();
      };
      if (rd)
        X.xReady = async () => {
          await rd();
          J.fit();
          const e = dev.createCommandEncoder();
          each((m) => {
            m.end();
            m.warm(e, eng.T);
          });
          dev.queue.submit([e.finish()]);
        };
      J.fit();
    };
    Promise.resolve(eng.postP).then(attach, attach);
    return J;
  };
  const join = (eng, dev, m) => {
    let J = joins.get(eng);
    if (!J) joins.set(eng, (J = make(eng, dev)));
    m.J = J;
    J.list.push(m);
    J.list.sort(byRank);
    if (J.X) J.fit();
    return () => {
      J.list = J.list.filter((q) => q !== m);
      if (!J.list.length) J.free();
    };
  };
  return { watch, join };
}
export const { watch, join } = (globalThis.__siteHub ||= makeHub());
export const banks = { hidden: [], stop() {} };
function looksLikeBanks(V) {
  const n = V.length / 16;
  if (!Number.isInteger(n) || n < 20) return false;
  let seen = 0;
  for (let k = 0; k < 24; k++) {
    const o = 16 * Math.floor((k * (n - 1)) / 23);
    if (V[o + 3] === 0 && V[o + 4] === 0 && V[o + 5] === 0) continue;
    const m = V[o + 14];
    if (
      !(Math.abs(Math.hypot(V[o + 4], V[o + 5]) - 1) < 0.01) ||
      !(V[o + 3] > 0 && V[o + 3] < 100 && V[o + 6] > 0 && V[o + 6] < 100 && V[o + 7] > 0 && V[o + 7] < 100)
    )
      return false;
    if (
      !(m === 0 || m === 1 || m === 2 || m === 3) ||
      !(V[o + 8] > 0 && V[o + 8] < 1 && V[o + 9] > 0 && V[o + 9] < 1 && V[o + 10] > 0 && V[o + 10] < 1)
    )
      return false;
    if (!(Math.abs(V[o + 11] - V[o + 1]) < 200)) return false;
    seen++;
  }
  return seen >= 6;
}

function sweep(V, K, hidden) {
  const [ox, oy, oz] = K.origin,
    [fx, fz] = K.dir,
    n = V.length / 16,
    G = (K.g ||= K.rows.map((r) => r.flatMap((c, k) => Array(c).fill(k & 1))));
  const inK = (wx, wz) => {
    const x = wx - ox,
      z = wz - oz,
      i = Math.floor((fz * x - fx * z - K.o[0]) / K.cell),
      j = Math.floor((fx * x + fz * z - K.o[1]) / K.cell);
    return i >= 0 && j >= 0 && i < K.n[0] && j < K.n[1] && G[j][i];
  };
  for (let v = 0; v < n; v++) {
    const o = 16 * v,
      sx = V[o + 3];
    if (!(sx > 0)) continue;
    const x = V[o],
      y = V[o + 1] - oy,
      z = V[o + 2],
      sy = V[o + 6],
      sz = V[o + 7],
      m = V[o + 14];
    if (y < K.y[0] || y > K.y[1] || Math.abs(x - ox) > K.r || Math.abs(z - oz) > K.r) continue;
    const slab = m === 2 && sx === sz && sy > sx * 1.25,
      ex = m === 3 ? sx * 0.5 : slab ? sx * 1.8 : sx * 0.8,
      ez = m === 3 ? 0 : sz * 0.8;
    let hit = inK(x, z) ? 2 : 0;
    if (!hit)
      for (const [a, b] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const lx = a * ex,
          lz = b * ez;
        if (inK(x + lx * V[o + 4] - lz * V[o + 5], z + lx * V[o + 5] + lz * V[o + 4])) hit++;
      }
    if (hit < (m >= 2 ? 1 : 2)) continue;
    hidden.push([x, V[o + 1], z, sx, sy, m]);
    V[o + 1] -= 5000;
    V[o + 3] = V[o + 6] = V[o + 7] = 0;
  }
}

if (
  KEEP &&
  typeof GPUBuffer !== 'undefined' &&
  !/[?&](falls|site\.banks)=0(&|$)/.test(globalThis.location?.search || '')
) {
  banks.stop = watch(
    -KEEP.origin[1],
    'bank dressing',
    (b) => b.usage & 32 && b.size % 64 === 0 && b.size >= 1280,
    (b, r) => {
      const V = new Float32Array(r);
      if (looksLikeBanks(V)) sweep(V, KEEP, banks.hidden);
    },
  );
}
