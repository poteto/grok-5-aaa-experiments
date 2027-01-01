const noop = () => {};
const QUIET = new Set(['pushDebugGroup', 'popDebugGroup', 'insertDebugMarker']);

export function splitter(accept, flush) {
  const R = {
    real: null,
    open: false,
    list: [],
    n: 0,
    g: [null, null, null, null],
    ib: null,
    ibf: null,
    ibo: 0,
    ibs: undefined,
    p: null,
    bad: null,
    cur: null,
    g0: [null, null, null, null],
    ib0: null,
  };
  const close = () => {
    if (!R.open) return;
    R.open = false;
    if (R.n) flush(R);
    const p = R.real;
    if (!p) return;
    for (let i = 0; i < 4; i++) if (R.g[i]) p.setBindGroup(i, R.g[i]);
    if (R.ib) setIb(p, R.ib, R.ibf, R.ibo, R.ibs);
    if (R.p) p.setPipeline(R.p);
  };
  R.close = close;
  const odd =
    (k) =>
    (...a) => {
      if (R.open) {
        if (!R.n) R.bad = k;
        close();
      }
      return R.real?.[k](...a);
    };
  const M = {
    setPipeline(p) {
      if (R.open) R.p = p;
      else R.real?.setPipeline(p);
    },
    setBindGroup(i, g, a, b, c) {
      if (R.open) {
        if (i > 3 || (a !== undefined && (typeof a === 'number' ? c : a.length))) {
          if (!R.n) R.bad = 'bind group';
          close();
        } else {
          R.g[i] = g;
          return;
        }
      }
      if (R.real) {
        if (arguments.length > 2) R.real.setBindGroup(...arguments);
        else R.real.setBindGroup(i, g);
      }
    },
    setIndexBuffer(b, f, o = 0, s) {
      if (R.open) {
        R.ib = b;
        R.ibf = f;
        R.ibo = o;
        R.ibs = s;
      } else if (R.real) setIb(R.real, b, f, o, s);
    },
    drawIndexed(n, c = 1, f0 = 0, bv = 0, i0 = 0) {
      if (R.open) {
        const I = R.p && R.ib ? accept(R.p, R) : null;
        if (I) {
          if (!R.n) {
            for (let i = 0; i < 4; i++) R.g0[i] = R.g[i];
            R.ib0 = R.ib;
            R.ibf0 = R.ibf;
            R.ibo0 = R.ibo;
            R.ibs0 = R.ibs;
          }
          const d = (R.list[R.n] ||= {});
          d.p = R.p;
          d.I = I;
          d.n = n;
          d.c = c;
          d.f0 = f0;
          d.bv = bv;
          d.i0 = i0;
          R.n++;
          return;
        }
        if (!R.n) R.bad = 'pipeline ' + (R.p?.label || '');
        close();
      }
      R.real?.drawIndexed(n, c, f0, bv, i0);
    },
    draw: odd('draw'),
    drawIndirect: odd('drawIndirect'),
    drawIndexedIndirect: odd('drawIndexedIndirect'),
    setVertexBuffer: odd('setVertexBuffer'),
    setScissorRect: odd('setScissorRect'),
    setViewport: odd('setViewport'),
    executeBundles: odd('executeBundles'),
    pushDebugGroup: noop,
    popDebugGroup: noop,
    insertDebugMarker: noop,
  };
  R.pass = new Proxy(M, {
    get(o, k) {
      if (typeof k !== 'string' || k === 'then' || k === 'toJSON') return undefined;
      if (Object.hasOwn(o, k)) return o[k];
      if (k === 'label') return '';
      return QUIET.has(k) ? noop : (o[k] = odd(k));
    },
    has() {
      return true;
    },
  });
  R.begin = (real) => {
    R.real = real;
    R.open = true;
    R.n = 0;
    R.p = null;
    R.ib = null;
    R.bad = null;
    R.g[0] = R.g[1] = R.g[2] = R.g[3] = null;
    return R.pass;
  };
  R.end = () => {
    close();
    R.real = null;
  };
  return R;
}
export function setIb(p, b, f, o, s) {
  if (s === undefined) p.setIndexBuffer(b, f, o || 0);
  else p.setIndexBuffer(b, f, o || 0, s);
}
export function bind(p, R) {
  for (let i = 0; i < 4; i++) if (R.g0[i]) p.setBindGroup(i, R.g0[i]);
  setIb(p, R.ib0, R.ibf0, R.ibo0, R.ibs0);
}
export function again(p, R) {
  bind(p, R);
  let c = null;
  for (let i = 0; i < R.n; i++) {
    const d = R.list[i];
    if (d.p !== c) p.setPipeline((c = d.p));
    p.drawIndexed(d.n, d.c, d.f0, d.bv, d.i0);
  }
}
