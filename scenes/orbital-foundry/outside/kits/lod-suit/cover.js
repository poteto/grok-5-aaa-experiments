//
//

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const NU = 16,
  NV = 12;

/*                                                                                                       */
export function survey(ctx, lod, X, I, G, suit, segs, views, states) {
  const soft = suit.soft,
    out = new Map();
  const probes = segs.map((seg) => {
    const P = [];
    for (let b = 0; b < NV; b++) {
      const at = seg.S[0] + ((b + 0.5) / NV) * (seg.S[seg.rows - 1] - seg.S[0]);
      let j = 0;
      while (j < seg.rows - 1 && seg.S[j] < at) j++;
      for (let a = 0; a < NU; a++) {
        const i = Math.floor(((a + 0.5) / NU) * seg.cols),
          m = soft.map[seg.base + j * seg.W + i];
        P.push(m >= 0 && m < G.map.length ? G.map[m] : -1);
      }
    }
    return P;
  });
  segs.forEach((seg) =>
    out.set(seg.piece, {
      px: Infinity,
      per: new Float32Array(views.length).fill(Infinity),
      u: new Float32Array(NU),
      e: new Float32Array(NU),
      v: new Float32Array(NV),
    }),
  );
  const c = [0, 0, 0];
  views.forEach((view, vi) => {
    if (!X.on.has(view.shot)) return;
    const st = states(vi);
    if (!st.vis[I.index]) return;
    let s;
    try {
      s = ctx.W.soft.sample(X, st, G, 2);
    } catch {
      return;
    }
    if (!s?.M || !s.P) return;
    const V = lod.localView(view, s.M),
      P = s.P;
    segs.forEach((seg, q) => {
      const pr = probes[q],
        o = out.get(seg.piece),
        rad = seg.circ / 6.28;
      for (let b = 0; b < NV; b++) {
        c[0] = c[1] = c[2] = 0;
        let n = 0;
        for (let a = 0; a < NU; a++) {
          const g = pr[b * NU + a];
          if (g < 0) continue;
          c[0] += P[g * 3];
          c[1] += P[g * 3 + 1];
          c[2] += P[g * 3 + 2];
          n++;
        }
        if (!n) continue;
        c[0] /= n;
        c[1] /= n;
        c[2] /= n;
        const px = lod.pixelAt([V], c[0], c[1], c[2], rad);
        if (!isFinite(px)) continue;
        if (px < o.per[vi]) o.per[vi] = px;
        if (px < o.px) o.px = px;
        let ex = V.pos[0] - c[0],
          ey = V.pos[1] - c[1],
          ez = V.pos[2] - c[2];
        const el = Math.hypot(ex, ey, ez) || 1;
        ex /= el;
        ey /= el;
        ez /= el;
        o.v[b] = Math.max(o.v[b], 1 / px);
        for (let a = 0; a < NU; a++) {
          const g = pr[b * NU + a];
          if (g < 0) continue;
          const nx = P[g * 3] - c[0],
            ny = P[g * 3 + 1] - c[1],
            nz = P[g * 3 + 2] - c[2],
            f = (nx * ex + ny * ey + nz * ez) / (Math.hypot(nx, ny, nz) || 1);
          //
          const w = clamp((f + 0.4) / 0.4);
          if (w > o.u[a]) o.u[a] = w;
          o.e[a] += clamp(1 - Math.abs(f - 0.1) / 0.6);
        }
      }
    });
  });
  return out;
}

/*                                                                              */
export function weights(o, floor = 0.4) {
  let top = 0;
  for (const x of o.v) top = Math.max(top, x);
  const u = Float32Array.from(
    o.u,
    (x, i) => floor + (1 - floor) * Math.max(x, 0.5 * Math.max(o.u[(i + 1) % NU], o.u[(i + NU - 1) % NU])),
  );
  const v = Float32Array.from(o.v, (x, i) => {
    const m = Math.max(x, o.v[i - 1] || 0, o.v[i + 1] || 0);
    return floor + (1 - floor) * clamp(m / top);
  });
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  return { u, v, fill: mean(u) * mean(v) };
}

/*                                                                                                */
export function outlineWeights(o, floor = 0.45) {
  let top = 0;
  for (const x of o.v) top = Math.max(top, x);
  let hi = 0;
  for (const x of o.e) hi = Math.max(hi, x);
  const at = (i) => o.e[(i + NU) % NU] / (hi || 1);
  const u = Float32Array.from(
    o.e,
    (_, i) => floor + (1 - floor) * clamp((0.5 * at(i) + 0.25 * (at(i - 1) + at(i + 1))) * 1.6),
  );
  const v = Float32Array.from(o.v, (x, i) => {
    const m = Math.max(x, o.v[i - 1] || 0, o.v[i + 1] || 0);
    return 0.6 + 0.4 * clamp(m / top);
  });
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  return { u, v, fill: mean(u) * mean(v) };
}
