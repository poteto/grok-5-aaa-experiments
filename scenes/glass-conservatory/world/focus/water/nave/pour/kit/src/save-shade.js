export const SAVINGS = { clip: { what: 'shade, spray and resolve only inside the rectangle the host composites' } };

const PAD = 16;

function grow(out, R, pad, w, h) {
  const x0 = Math.max(0, R[0] - pad),
    y0 = Math.max(0, R[1] - pad),
    x1 = Math.min(w, R[2] + pad),
    y1 = Math.min(h, R[3] + pad);
  out[0] = x0;
  out[1] = y0;
  out[2] = x1 - x0;
  out[3] = y1 - y0;
}

export function init(S, K) {
  if (!S.on('clip')) return;
  const { api, g, O } = K;
  if (O.scale !== 1 || O.dropLow || O.hRes !== 1) return S.fail('clip', 'shading is not at full size');
  const render = api.render,
    pass = g.pass,
    st = S.state.clip;
  const outer = [0, 0, 0, 0],
    inner = [0, 0, 0, 0];
  let live = false;
  st.frames = 0;
  g.pass = function (e, views, o) {
    const p = pass.call(g, e, views, o);
    if (live) {
      const l = g.label,
        r = l === 'resolve' ? outer : l === 'march' || l === 'grains' || l === 'drops' ? inner : null;
      if (r) p.setScissorRect(r[0], r[1], r[2], r[3]);
    }
    return p;
  };
  api.render = function (e, a) {
    const R = api.clipRect;
    api.clipRect = null;
    if (!R) return render.call(api, e, a);
    const [w, h, mw, mh] = K.size;
    live = mw === w && mh === h && R[0] >= 0 && R[1] >= 0 && R[2] <= w && R[3] <= h && R[2] > R[0] && R[3] > R[1];
    if (live) {
      grow(outer, R, 0, w, h);
      grow(inner, R, PAD, w, h);
      st.frames++;
    }
    try {
      return render.call(api, e, a);
    } finally {
      live = false;
    }
  };
  S.ok('clip');
}
