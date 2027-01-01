import { lodOf } from '../lod/core.js';
import { hookSpeed } from '../lod/sphook.js';
import * as COMPILE from '../../engine/compile.js';
export function early(ctx) {
  lodOf(ctx);
}

function joinDraws(m, L) {
  if (!m || typeof m.drawOpaque !== 'function' || m._joined) return;
  m._joined = true;
  const draw = m.drawOpaque,
    st = (L.stats.saved.land = { draws: 0, joined: 0 });
  let P = null,
    n = 0,
    f0 = 0,
    cnt = 0,
    out = 0;
  const flush = () => {
    if (n) {
      P.drawIndexed(n, 1, f0);
      n = 0;
      out++;
    }
  };
  const W = {
    setPipeline(a) {
      flush();
      P.setPipeline(a);
    },
    setBindGroup(a, b, c, d, e) {
      flush();
      if (c === undefined) P.setBindGroup(a, b);
      else if (e === undefined) P.setBindGroup(a, b, c);
      else P.setBindGroup(a, b, c, d, e);
    },
    setVertexBuffer(a, b, c, d) {
      flush();
      if (c === undefined) P.setVertexBuffer(a, b);
      else if (d === undefined) P.setVertexBuffer(a, b, c);
      else P.setVertexBuffer(a, b, c, d);
    },
    setIndexBuffer(a, b, c, d) {
      flush();
      if (c === undefined) P.setIndexBuffer(a, b);
      else if (d === undefined) P.setIndexBuffer(a, b, c);
      else P.setIndexBuffer(a, b, c, d);
    },
    drawIndexed(k, i = 1, s = 0, b = 0, fi = 0) {
      cnt++;
      if (i !== 1 || b || fi || !k) {
        flush();
        out++;
        P.drawIndexed(k, i, s, b, fi);
        return;
      }
      if (n && f0 + n === s) {
        n += k;
        return;
      }
      flush();
      n = k;
      f0 = s;
    },
    draw(k, i = 1, s = 0, fi = 0) {
      flush();
      cnt++;
      out++;
      P.draw(k, i, s, fi);
    },
  };
  const X = new Proxy(W, {
    get(t, k) {
      if (k in t) return t[k];
      const v = P[k];
      if (typeof v !== 'function') return v;
      return (...a) => {
        flush();
        return v.apply(P, a);
      };
    },
  });
  m.drawOpaque = function (p, ...a) {
    if (!L.saving() || P) return draw.call(this, p, ...a);
    P = p;
    n = cnt = out = 0;
    try {
      return draw.call(this, X, ...a);
    } finally {
      flush();
      P = null;
      st.draws = cnt;
      st.joined = out;
    }
  };
}

export async function create(ctx) {
  const L = lodOf(ctx),
    r = ctx.renderer;
  if (!L.loaded) hookSpeed(L, r);
  if (L.loaded) {
    joinDraws(
      r.modules.find((m) => m.name === 'land'),
      L,
    );
    const SH = hookSpeed(L, r);
    try {
      COMPILE.deferLoad?.(new Promise((ok) => setTimeout(ok, 0)).then(() => L.vis.run()));
    } catch {}
    const post = r.stages?.post;
    if (post && typeof post.prepare === 'function') {
      const was = post.prepare;
      let first = true;
      post.prepare = async function (...a) {
        if (first) {
          first = false;
          const t = performance.now();
          SH.keep();
          L.settled = true;
          L.resolve?.();
          await L.vis.run();
          L.stats.vis.wait = Math.round(performance.now() - t);
        }
        return was.apply(this, a);
      };
    } else L.settled = true;
  }
  return {
    order: -1400,
    listed: false,
    stats: L.stats,
    update(f) {
      L.stats.frame++;
    },
  };
}
