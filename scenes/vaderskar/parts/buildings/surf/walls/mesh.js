import { clamp, lerp, makeRng } from '../../core/geo.js';

export function plank(g, xa, xb, y0, y1, zf, o = {}) {
  const bev = o.bev ?? 0.005,
    back = o.back ?? -0.004,
    step = o.step ?? 0.6,
    cols = o.cols ?? 1;
  const ym = (y0 + Math.min(y1, y0 + 2)) / 2,
    W = Math.max(xb(ym) - xa(ym), 0.005);
  const e = Math.min(bev / W, 0.25);
  const fs = [],
    dz = [],
    nx = [];
  if (bev > 0) {
    fs.push(0);
    dz.push(-bev);
    nx.push(-0.75);
  }
  for (let i = 0; i <= cols; i++) {
    fs.push(lerp(bev > 0 ? e : 0, bev > 0 ? 1 - e : 1, i / cols));
    dz.push(0);
    nx.push(0);
  }
  if (bev > 0) {
    fs.push(1);
    dz.push(-bev);
    nx.push(0.75);
  }
  const K = fs.length,
    cx = o.cx ?? (xa(ym) + xb(ym)) / 2,
    u0 = o.u0 || 0;
  const top = o.top,
    foot = o.foot;
  const tops = fs.map((f) => Math.min(y1, top ? top(lerp(xa(y0 + 0.5), xb(y0 + 0.5), f)) : y1));
  const bots = fs.map((f) => y0 + (foot ? foot(f) : 0));
  const tmax = Math.max(...tops);
  if (tmax <= y0 + 0.005) return null;
  const n = Math.max(1, Math.ceil((tmax - y0) / step));
  const ao0 = g.ao,
    aux0 = g.aux;
  g.aux = o.aux ?? aux0;
  const base = g.nv,
    L = [],
    R = [],
    B0 = [],
    B1 = [];
  for (let j = 0; j <= n; j++) {
    for (let k = 0; k < K; k++) {
      const f = fs[k],
        y = lerp(bots[k], Math.max(tops[k], bots[k]), j / n);
      const x = lerp(xa(y), xb(y), f),
        z = zf(f, y) + dz[k];
      let sx = nx[k],
        sy = 0;
      if (!sx && o.smooth) {
        const d = 0.05;
        sx = -(zf(Math.min(f + d, 1), y) - zf(Math.max(f - d, 0), y)) / (2 * d * W);
        sy = -(zf(f, y + 0.05) - zf(f, y - 0.05)) / 0.1;
      }
      g.vert(x, y, z, sx, sy, 1, y - u0, x - cx);
      if (k === 0) L.push([x, y, z]);
      if (k === K - 1) R.push([x, y, z]);
      if (j === 0) B0.push([x, y, z]);
      if (j === n) B1.push([x, y, z]);
    }
  }
  for (let j = 0; j < n; j++)
    for (let k = 0; k < K - 1; k++) {
      const a = base + j * K + k;
      g.quadI(a, a + 1, a + K + 1, a + K);
    }
  if (o.sides !== false) {
    g.ao = ao0 * (o.aoS ?? 0.8);
    g.aux = o.auxS ?? g.aux;
    for (const [E, sg] of [
      [L, -1],
      [R, 1],
    ]) {
      const b = g.nv;
      for (const [x, y, z] of E) {
        g.vert(x, y, back, sg, 0, 0, y - u0, x - cx - sg * (z - back));
        g.vert(x, y, z, sg, 0, 0, y - u0, x - cx);
      }
      for (let j = 0; j < E.length - 1; j++) {
        const a = b + j * 2;
        if (sg > 0) g.quadI(a + 1, a, a + 2, a + 3);
        else g.quadI(a, a + 1, a + 3, a + 2);
      }
    }
  }
  const cap = (E, sg) => {
    g.ao = ao0 * (sg < 0 ? 0.6 : 0.9);
    g.aux = o.auxE ?? o.auxS ?? g.aux;
    const b = g.nv;
    for (const [x, y, z] of E) {
      g.vert(x, y, back, 0, sg, 0, x - cx, back);
      g.vert(x, y, z, 0, sg, 0, x - cx, z);
    }
    for (let j = 0; j < E.length - 1; j++) {
      const a = b + j * 2;
      if (sg < 0) g.quadI(a, a + 2, a + 3, a + 1);
      else g.quadI(a, a + 1, a + 3, a + 2);
    }
  };
  if (o.capB) cap(B0, -1);
  if (o.capT) cap(B1, 1);
  g.ao = ao0;
  g.aux = o.aux ?? aux0;
  if (o.backFace) {
    const c = g.nv,
      p = L[0],
      q = R[0],
      r = R[n],
      s = L[n];
    g.vert(p[0], p[1], back, 0, 0, -1, p[1] - u0, p[0] - cx);
    g.vert(s[0], s[1], back, 0, 0, -1, s[1] - u0, s[0] - cx);
    g.vert(r[0], r[1], back, 0, 0, -1, r[1] - u0, r[0] - cx);
    g.vert(q[0], q[1], back, 0, 0, -1, q[1] - u0, q[0] - cx);
    g.quadI(c, c + 1, c + 2, c + 3);
  }
  g.aux = aux0;
  return { L, R };
}

export function bbox(g, x0, y0, z0, x1, y1, z1, opt = {}, bev = 0.005) {
  const lo = [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)],
    hi = [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)];
  const S = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  const gr = opt.grain ?? (S[0] >= S[1] && S[0] >= S[2] ? 0 : S[1] >= S[2] ? 1 : 2);
  const a = (gr + 1) % 3,
    b = (gr + 2) % 3;
  const skip = opt.skip || '';
  const sk = (ax, sg) => skip.includes((sg ? 'XYZ' : 'xyz')[ax]);
  const r = Math.min(bev, S[a] * 0.22, S[b] * 0.22);
  const e0 = g.ext;
  const ca = (lo[a] + hi[a]) / 2,
    cb = (lo[b] + hi[b]) / 2,
    ha = S[a] / 2,
    hb = S[b] / 2;
  const P = [0, 0, 0],
    N = [0, 0, 0];
  const V = (l, pa, pb, na, nb, nl, v) => {
    P[gr] = l;
    P[a] = ca + pa;
    P[b] = cb + pb;
    N[gr] = nl;
    N[a] = na;
    N[b] = nb;
    return g.vert(P[0], P[1], P[2], N[0], N[1], N[2], l - lo[gr], v);
  };
  const sides = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ];
  const on = sides.map(([na, nb]) => !sk(na ? a : b, na + nb > 0));
  const segs = opt.segs || 1;
  for (let i = 0; i < 4; i++) {
    if (!on[i]) continue;
    const [na, nb] = sides[i],
      ta = -nb,
      tb = na;
    const hn = na ? ha : hb,
      ht = na ? hb : ha;
    const prev = on[(i + 3) % 4],
      next = on[(i + 1) % 4];
    const t0 = -ht + (prev ? r : 0),
      t1 = ht - (next ? r : 0);
    g.ext = ht;
    const prof = [];
    if (prev) prof.push([-ht, hn - r, -0.7]);
    prof.push([t0, hn, prev ? -0.12 : 0], [t1, hn, next ? 0.12 : 0]);
    if (next) prof.push([ht, hn - r, 0.7]);
    const K = prof.length,
      base = g.nv;
    for (let j = 0; j <= segs; j++) {
      const l = lerp(lo[gr], hi[gr], j / segs);
      for (const [t, d, s] of prof) V(l, na * d + ta * t, nb * d + tb * t, na + ta * s, nb + tb * s, 0, t);
    }
    for (let j = 0; j < segs; j++)
      for (let k = 0; k < K - 1; k++) {
        const q = base + j * K + k;
        g.quadI(q, q + 1, q + K + 1, q + K);
      }
  }
  // end caps
  const ring = [
    [ha, -hb + r],
    [ha, hb - r],
    [ha - r, hb],
    [-ha + r, hb],
    [-ha, hb - r],
    [-ha, -hb + r],
    [-ha + r, -hb],
    [ha - r, -hb],
  ];
  for (const sg of [0, 1]) {
    if (sk(gr, sg)) continue;
    const l = sg ? hi[gr] : lo[gr],
      base = g.nv;
    g.ext = Math.min(ha, hb);
    for (const [pa, pb] of ring) {
      P[gr] = l;
      P[a] = ca + pa;
      P[b] = cb + pb;
      N[0] = N[1] = N[2] = 0;
      N[gr] = sg ? 1 : -1;
      g.vert(P[0], P[1], P[2], N[0], N[1], N[2], ha > hb ? pa + ha : pb + hb, ha > hb ? pb : pa);
    }
    for (let k = 1; k < 7; k++) sg ? g.tri(base, base + k, base + k + 1) : g.tri(base, base + k + 1, base + k);
  }
  g.ext = e0;
}

export function plate(g, pts, z0, z1, ch = 0.003) {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i],
      q = pts[(i + 1) % pts.length];
    area += p[0] * q[1] - q[0] * p[1];
  }
  if (area < 0) pts = pts.slice().reverse();
  const n = pts.length,
    ins = pts.map((p, i) => {
      const a = pts[(i + n - 1) % n],
        b = pts[(i + 1) % n];
      let ux = p[0] - a[0],
        uy = p[1] - a[1],
        vx = b[0] - p[0],
        vy = b[1] - p[1];
      const lu = Math.hypot(ux, uy) || 1,
        lv = Math.hypot(vx, vy) || 1;
      ux /= lu;
      uy /= lu;
      vx /= lv;
      vy /= lv;
      let nx = uy + vy,
        ny = -ux - vx;
      const l = Math.hypot(nx, ny) || 1;
      nx /= l;
      ny /= l;
      return [p[0] - nx * ch, p[1] - ny * ch, nx, ny];
    });
  const b = g.nv;
  for (const p of ins) g.vert(p[0], p[1], z1, 0, 0, 1, p[0], p[1]);
  for (let i = 1; i < n - 1; i++) g.tri(b, b + i, b + i + 1);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      p = pts[i],
      q = pts[j],
      s = ins[i],
      t = ins[j];
    let nx = q[1] - p[1],
      ny = p[0] - q[0];
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    const c = g.vert(p[0], p[1], z0, nx, ny, 0.2, p[0], p[1]);
    g.vert(q[0], q[1], z0, nx, ny, 0.2, q[0], q[1]);
    g.vert(t[0], t[1], z1, nx, ny, 0.8, t[0], t[1]);
    g.vert(s[0], s[1], z1, nx, ny, 0.8, s[0], s[1]);
    g.quadI(c, c + 1, c + 2, c + 3);
  }
}

export function stud(g, x, y, z, r = 0.008, h = 0.005, n = 6) {
  const c = g.vert(x, y, z + h, 0, 0, 1, x, y);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2,
      u = Math.cos(a),
      v = Math.sin(a);
    g.vert(x + u * r, y + v * r, z, u, v, 0.6, x + u * r, y + v * r);
  }
  for (let i = 0; i < n; i++) g.tri(c, c + 1 + i, c + 1 + ((i + 1) % n));
}
