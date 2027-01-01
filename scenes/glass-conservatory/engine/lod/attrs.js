export const ATTR = { edges: 0.5, min: 0.002, max: 0.02, ao: 1, sun: 1, alpha: 1, color: 1, ref: 0.2, attrError: 0.3 };

const fin = (v) => Number.isFinite(v);

function logGain(cd) {
  if (!cd) return null;
  const plain = (e) => (e - 0.5) * 5;
  if (typeof cd === 'object') {
    if (typeof cd.dec === 'function') return (e) => Math.log(Math.max(cd.dec(e), 1e-6));
    const R = cd.R || cd,
      c = R.cls && R.cls[1];
    if (c && c.fromU) return cd.R && !cd.wrap ? null : (e) => c.fromU((e - 0.5) * 5);
    return cd.occlCoded || logGain(cd.wgsl) || logGain(cd.material) || logGain(cd.part) ? plain : null;
  }
  if (typeof cd === 'string') return cd.includes('var<private> folOccK') ? plain : null;
  return plain;
}

export function attrOpts(g, opts = {}) {
  const o = opts || {},
    { coded, weight } = o,
    scale = o.scale ?? 1,
    attrError = o.attrError ?? ATTR.attrError;
  const P = g?.position,
    I = g?.index;
  if (!P?.length || !I || I.length < 3 || !(scale > 0)) return {};
  const nv = Math.floor(P.length / 3),
    nt = Math.floor(I.length / 3);
  const has = (A, s) => A && A.length === nv * s;
  const scan = (A, s, c) => {
    let lo = Infinity,
      hi = -Infinity,
      moves = false;
    for (let t = 0; t < nt * 3; t += 3) {
      const a = A[I[t] * s + c],
        b = A[I[t + 1] * s + c],
        d = A[I[t + 2] * s + c];
      if (!fin(a + b + d)) return null;
      const l = Math.min(a, b, d),
        h = Math.max(a, b, d);
      if (l < lo) lo = l;
      if (h > hi) hi = h;
      if (!moves && h - l > 1e-5) moves = true;
    }
    return moves && hi - lo > 0.004 ? { lo, hi } : null;
  };
  const C = [];
  const add = (data, stride, offset, k) => C.push({ data, stride, offset, k });
  const unit = (A, s, c, k) => {
    const r = scan(A, s, c);
    if (!r) return;
    if (r.lo >= -0.01 && r.hi <= 1.01) add(A, s, c, k);
    else add(A, s, c, k / Math.max(r.hi - r.lo, 1));
  };
  if (has(g.ao, 1)) unit(g.ao, 1, 0, ATTR.ao);
  if (has(g.sun, 1)) unit(g.sun, 1, 0, ATTR.sun);
  const col = g.color,
    cs = col && col.length === nv * 3 ? 3 : 4;
  if (has(col, cs)) {
    if (cs === 4) {
      const lg = logGain(coded ?? g.occlCoded);
      if (!lg) unit(col, 4, 3, ATTR.alpha);
      else if (scan(col, 4, 3)) {
        const D = new Float32Array(nv);
        for (let i = 0; i < nv; i++) D[i] = Math.max(-2.5, Math.min(2.5, lg(col[i * 4 + 3]) || 0));
        add(D, 1, 0, ATTR.alpha);
      }
    }
    const R = [0, 1, 2].map((c) => scan(col, cs, c));
    if (R.some(Boolean)) {
      let sum = 0,
        n = 0;
      const step = Math.max(1, Math.floor(I.length / 4096));
      for (let t = 0; t < I.length; t += step) {
        const o = I[t] * cs;
        sum += (col[o] + col[o + 1] + col[o + 2]) / 3;
        n++;
      }
      const top = Math.max(...R.map((r) => (r ? Math.max(r.hi, r.hi - r.lo) : 0)));
      const ref = Math.max(ATTR.ref, Math.min(1, (2 * sum) / n), top > 1.01 ? top : 0);
      for (let c = 0; c < 3; c++) if (R[c]) add(col, cs, c, ATTR.color / ref / Math.sqrt(3));
    }
  }
  if (!C.length) return {};
  let w = weight;
  if (!(w > 0)) {
    const m = Math.min(nt, 2048),
      E = new Float64Array(m);
    for (let i = 0; i < m; i++) {
      const t = Math.floor(((i + 0.5) * nt) / m) * 3,
        a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[c] - P[a],
        vy = P[c + 1] - P[a + 1],
        vz = P[c + 2] - P[a + 2];
      E[i] = Math.sqrt(Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * 1.15);
    }
    E.sort();
    w = Math.min(ATTR.max, Math.max(ATTR.min, ATTR.edges * (E[m >> 1] || 0)));
  }
  return {
    attributes: C.map(({ data, stride, offset, k }) => ({ data, stride, offset, weight: w * k * scale })),
    attrError,
  };
}
