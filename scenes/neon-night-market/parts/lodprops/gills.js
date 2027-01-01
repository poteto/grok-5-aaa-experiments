export function flattenGills(pack, idx, o, at, U, rgb9) {
  const { F, I } = pack,
    out = new Map(),
    keep = o.keep ?? 0.1,
    lift = o.lift ?? 0.5,
    span = o.span ?? 4;
  const isG = (v) => pack.U[v * 14 + 6] >>> 24 === 66 && Math.round(F[v * 14 + 9]) === idx && F[v * 14 + 4] < 0.5;
  const par = new Map(),
    f = (i) => {
      let r = i;
      while (par.get(r) !== r) r = par.get(r);
      while (i !== r) {
        const n = par.get(i);
        par.set(i, r);
        i = n;
      }
      return r;
    };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t];
    if (!isG(a)) continue;
    for (let e = 0; e < 3; e++) if (!par.has(I[t + e])) par.set(I[t + e], I[t + e]);
    par.set(f(I[t + 1]), f(a));
    par.set(f(I[t + 2]), f(a));
  }
  const discs = new Map();
  for (const v of par.keys()) {
    const r = f(v);
    if (!discs.has(r)) discs.set(r, []);
    discs.get(r).push(v);
  }
  const NU = 120,
    NV = 6;
  for (const vs of discs.values()) {
    if (vs.length < 600) continue;
    const cy = F[vs[0] * 14 + 5] > 0.5 ? 0.75 : 0.25,
      G = new Array(NU * NV);
    let bad = false;
    for (const v of vs) {
      const x = (F[v * 14 + 4] - 0.25) / 0.245,
        y = (F[v * 14 + 5] - cy) / 0.245,
        j = Math.round((Math.hypot(x, y) - 0.2) / 0.15),
        i = ((Math.round((Math.atan2(x, y) / (2 * Math.PI)) * NU) % NU) + NU) % NU;
      if (j < 0 || j >= NV) {
        bad = true;
        break;
      }
      (G[j * NU + i] ||= []).push(v);
    }
    for (let k = 0; k < G.length; k++) if (!G[k]) bad = true;
    if (bad) continue;
    const ix = (i, j) => Math.max(0, Math.min(NV - 1, j)) * NU + (((i % NU) + NU) % NU);
    const P = G.map((l) => [F[l[0] * 14], F[l[0] * 14 + 1], F[l[0] * 14 + 2]]);
    const c = [0, 0, 0];
    for (let i = 0; i < NU; i++) for (let m = 0; m < 3; m++) c[m] += P[ix(i, 5)][m] - P[i][m];
    const a0 = P[ix(0, 5)],
      a1 = P[ix(40, 5)],
      a2 = P[ix(80, 5)],
      e1 = a1.map((x, m) => x - a0[m]),
      e2 = a2.map((x, m) => x - a0[m]);
    let ax = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const al = (Math.hypot(...ax) || 1) * (ax[0] * c[0] + ax[1] * c[1] + ax[2] * c[2] < 0 ? -1 : 1);
    ax = ax.map((x) => x / al);
    const hgt = P.map((p) => p[0] * ax[0] + p[1] * ax[1] + p[2] * ax[2]);
    let rad = 0;
    {
      const cc = [0, 0, 0];
      for (let i = 0; i < NU; i++) for (let m = 0; m < 3; m++) cc[m] += P[ix(i, 5)][m] / NU;
      for (let i = 0; i < NU; i++) {
        const p = P[ix(i, 5)];
        rad += Math.hypot(p[0] - cc[0], p[1] - cc[1], p[2] - cc[2]) / NU;
      }
    }
    const S = [],
      off = [];
    for (let j = 0; j < NV; j++)
      for (let i = 0; i < NU; i++) {
        const k = ix(i, j),
          h = hgt[k],
          hn = 0.5 * (hgt[ix(i - 1, j)] + hgt[ix(i + 1, j)]);
        const mid = 0.5 * (h + hn) + lift * Math.abs(h - hn) * 0.5,
          d = (mid - h) * (1 - keep) + (o.raise ?? 0) * rad * Math.sin(Math.PI * Math.min(1, (j + 0.6) / 5.6));
        off.push(d);
        S.push(P[k].map((x, m) => x + ax[m] * d));
      }
    for (let j = 0; j < NV; j++)
      for (let i = 0; i < NU; i++) {
        const a = S[ix(i - 3, j)],
          b = S[ix(i + 3, j)],
          c0 = S[ix(i, j - 1)],
          d0 = S[ix(i, j + 1)],
          u = b.map((x, m) => x - a[m]),
          w = d0.map((x, m) => x - c0[m]);
        let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        const nl = (Math.hypot(...n) || 1) * (n[0] * ax[0] + n[1] * ax[1] + n[2] * ax[2] < 0 ? -1 : 1);
        n = n.map((x) => x / nl);
        const col = [0, 0, 0],
          irr = [0, 0, 0],
          vis = [0, 0, 0, 0];
        let ao = 0,
          tot = 0;
        for (let e = -span; e <= span; e++) {
          const q = at(G[ix(i + e, j)][0]),
            wt = span + 1 - Math.abs(e),
            cw = U[q + 6],
            vw = U[q + 12],
            r = rgb9(U[q + 10]);
          tot += wt;
          for (let m = 0; m < 3; m++) {
            col[m] += ((cw >>> (8 * m)) & 255) * wt;
            irr[m] += r[m] * wt;
          }
          for (let m = 0; m < 4; m++) vis[m] += ((vw >>> (8 * m)) & 255) * wt;
          ao += (U[q + 8] & 255) * wt;
        }
        const g = {
          off: off[ix(i, j)],
          wt: o.wt ?? 1,
          axis: ax,
          n,
          col: col.map((x, m) => (x / tot) * (o.col ?? 1) * (o.tint ? o.tint[m] : 1)),
          ao: Math.min(255, (ao / tot) * (o.ao ?? 1)),
          irr: irr.map((x) => x / tot),
          vis: vis.map((x) => x / tot),
        };
        for (const v of G[ix(i, j)]) out.set(v, g);
      }
  }
  return out;
}

export function lengthenStems(pack, idx, o, at, U, rgb9, octD, out) {
  const { F } = pack,
    isS = (v) => pack.U[v * 14 + 6] >>> 24 === 66 && Math.round(F[v * 14 + 9]) === idx && F[v * 14 + 4] > 0.5;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    len = (a) => Math.hypot(a[0], a[1], a[2]),
    nrm = (a) => {
      const l = len(a) || 1;
      return a.map((x) => x / l);
    };
  const P = (v) => [F[v * 14], F[v * 14 + 1], F[v * 14 + 2]];
  const seen = new Set();
  for (const g of [...out.keys()]) {
    if (seen.has(g)) continue;
    let e = g;
    while (out.has(e)) {
      seen.add(e);
      e++;
    }
    let s0 = g;
    while (out.has(s0 - 1)) s0--;
    const vs = [];
    for (let v = s0; v < s0 + 900; v++)
      if (isS(v)) vs.push(v);
      else if (vs.length) break;
    if (vs.length !== 150) continue;
    const rows = new Map();
    for (const v of vs) {
      const k = Math.round(F[v * 14 + 5] * 200);
      if (!rows.has(k)) rows.set(k, []);
      rows.get(k).push(v);
    }
    const keys = [...rows.keys()].sort((a, b) => a - b);
    if (keys.length !== 8) continue;
    const cen = (l) => {
      const c = [0, 0, 0];
      for (const v of l) {
        const p = P(v);
        for (let m = 0; m < 3; m++) c[m] += p[m] / l.length;
      }
      return c;
    };
    const C = keys.map((k) => cen(rows.get(k))),
      ax = nrm(sub(C[6], C[0])),
      L = len(sub(C[6], C[0])),
      ext = (o.len ?? 0.45) * L;
    const R6 = rows.get(keys[6]).reduce((s, v) => s + len(sub(P(v), C[6])), 0) / 15;
    const put = (v, q, n) => {
      const d = sub(q, P(v)),
        l = len(d),
        w = at(v),
        c = U[w + 6],
        vi = U[w + 12];
      out.set(v, {
        off: l,
        wt: 0,
        axis: l > 1e-7 ? d.map((x) => x / l) : ax,
        n,
        col: [c & 255, (c >>> 8) & 255, (c >>> 16) & 255],
        ao: U[w + 8] & 255,
        irr: rgb9(U[w + 10]),
        vis: [vi & 255, (vi >>> 8) & 255, (vi >>> 16) & 255, vi >>> 24],
      });
    };
    const thin = o.thin ?? 0.9;
    for (let j = 0; j < 7; j++) {
      const t = j / 6,
        sh = ext * t * t * (3 - 2 * t) * 0.5 + ext * t * 0.5;
      for (const v of rows.get(keys[j])) {
        const r = sub(P(v), C[j]),
          k = 1 + (thin - 1) * Math.min(1, t * 2);
        put(
          v,
          [0, 1, 2].map((m) => C[j][m] + ax[m] * sh + r[m] * k),
          octD(U[at(v) + 3]),
        );
      }
    }
    const end = rows.get(keys[7]),
      c6 = C[6],
      E = end
        .map((v) => {
          const r = sub(P(v), c6),
            s = dot(r, ax),
            q = r.map((x, m) => x - ax[m] * s);
          return { v, s, q, d: len(q) };
        })
        .sort((a, b) => a.s - b.s);
    E.forEach((e, i) => {
      const ring = Math.floor(i / 15),
        rr = R6 * thin * [0.9, 0.68, 0][ring],
        s = [0.2, 0.4, 0.45][ring] * R6,
        u = nrm(e.q);
      const n =
        ring === 0 ? nrm(u.map((x, m) => x + ax[m] * 0.5)) : ring === 1 ? nrm(u.map((x, m) => x * 0.35 + ax[m])) : ax;
      put(
        e.v,
        [0, 1, 2].map((m) => c6[m] + ax[m] * (ext + s) + u[m] * rr),
        n,
      );
    });
  }
  return out;
}
