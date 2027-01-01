import { Mesh, MAT, clamp, mix, ss, lerp3, norm, noise, fbm } from './geo.js';
import { growFan } from './growfan.js';
const sc = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

export function fan(R, H, lod, pal, pick, stem = 0, sun = [0.4, 0.85, 0.3], o = {}) {
  const [rib0, net, tipC = net] = pal,
    hi = lod > 0.6;
  const rib = [0, 1, 2].map((e) => mix(rib0[e], net[e] * [0.66, 0.6, 0.56][e], 0.55));
  const wide = (o.wide ?? [1.15, 1.0, 1.25, 0.95][(pick ?? R.i(0, 3)) % 4]) * R.r(0.95, 1.05);
  const pitch = (o.pitch ?? clamp(H * 0.014, 0.018, 0.028)) * (hi ? 1 : 1.25);
  const ph = R.r(0, 50),
    bite = (o.full ? -Math.sign(o.full) : R.n() < 0.5 ? -1 : 1) * R.r(0.35, 0.8),
    asym = -Math.sign(bite) * (o.asym ?? 0.12),
    bite2 = -Math.sign(bite) * (0.1 + 0.4 * ((ph * 7.3) % 1));
  const shape = {
    core: o.core ?? 0.52,
    spread: o.spread ?? 1.3,
    trunk: o.trunk,
    lean: o.lean,
    nl: o.nl,
    lr: o.lr,
    lobes: (L, q) =>
      L.forEach((l) => {
        const k = R.r(0.84, 1.08);
        l[0] *= k;
        l[1] = q.trunk + (l[1] - q.trunk) * k;
        const m = R.r(0.85, 1.2);
        l[2] *= m;
        l[3] *= m;
      }),
    keep: (x, y, q) => {
      const a = Math.atan2(x, y - q.trunk),
        u = x / q.W,
        v = (y - q.cy) / q.ry,
        e = Math.sqrt(u * u + v * v);
      const lim =
        1.25 -
        0.24 * noise(a * 3 + ph, 1.3, 7) +
        asym * Math.sin(a) * 2 -
        (o.notch ?? 0.36) * Math.exp(-(((a - bite) / 0.2) ** 2)) -
        (o.cleft ? o.cleft * Math.exp(-(((a - bite2) / 0.14) ** 2)) : 0);
      return y < q.cy - q.ry * 0.5 || e < lim;
    },
  };
  const { N, links, trunk, seed, cy, W } = growFan(R, H, wide, pitch, shape);
  const M = new Mesh(16384);
  M.G = new Float32Array(M.cap * 3);
  const curl = R.r(0.28, 0.5) * (o.cup ?? (R.n() < 0.5 ? -1 : 1)),
    warp = H * R.r(0.1, 0.15),
    fold = R.r(2.6, 3.6),
    fph = R.r(0, 6.28);
  const zOf = (x, y) =>
    (warp * (fbm((x / H) * 1.8 + seed, (y / H) * 1.8, seed, 2) - 0.5) * 2.6 +
      (curl * x * x) / H +
      H * 0.07 * Math.sin(Math.atan2(x, y - trunk) * fold + fph) * ss(0.1 * H, 0.7 * H, Math.hypot(x, y - trunk))) *
    ss(0, H * 0.35, y);
  const nOf = (x, y) => {
    const e = 0.05;
    return norm([-(zOf(x + e, y) - zOf(x - e, y)) / (2 * e), -(zOf(x, y + e) - zOf(x, y - e)) / (2 * e), 1]);
  };
  const wMax = N[0].w,
    rTip = Math.max(pitch * 0.44, o.tip ?? 0) * (o.thick ?? 1),
    rMax = Math.max(rTip * 2.0, (o.rib ?? H) * 0.015);
  const rad = (w) =>
    Math.min(
      Math.max(rMax, rTip * 1.5),
      rTip + Math.max(0, rMax - rTip) * Math.pow(clamp((w - 1) / (wMax * 0.7), 0, 1), 0.5),
    );
  const ribK = (w) => ss(Math.log(wMax * 0.02 + 3), Math.log(Math.max(40, wMax * 0.4)), Math.log(w));
  let bow = () => 0;
  const heads2 = [];
  if (o.body) {
    const sp2 = (n) => {
      if (n.w > wMax * 0.28 && n.kids.length) for (const k of n.kids) sp2(k);
      else if (n.w > wMax * 0.06) heads2.push(n);
    };
    sp2(N[0]);
    for (const h of heads2) {
      let x = 0,
        y = 0,
        c = 0;
      const st = [h];
      h.all = [];
      while (st.length) {
        const q = st.pop();
        h.all.push(q);
        x += q.x;
        y += q.y;
        c++;
        for (const k of q.kids) st.push(k);
      }
      h.cx = x / c;
      h.cy = y / c;
      h.an = Math.atan2(h.cx, h.cy - trunk);
    }
    heads2.sort((a, b) => a.an - b.an);
    heads2.forEach((h, i) => {
      h.sg = (i + (o.ph || 0)) % 2 ? 1 : -1;
      for (const q of h.all) q.hd = h;
    });
    const sg2 = (H * 0.2) ** 2;
    bow = (x, y) => {
      let s = 0,
        w = 0.15;
      for (const h of heads2) {
        const k = Math.exp(-((x - h.cx) ** 2 + (y - h.cy) ** 2) / sg2);
        s += k * h.sg;
        w += k;
      }
      return (s / w) * ss(0.1 * H, 0.5 * H, y);
    };
  }
  const sw = (n) => clamp(Math.max(0, n.y) / H + 0.12 * Math.min(1, Math.abs(n.x) / H) * ss(0, 0.3 * H, n.y), 0, 1);
  M.set(MAT.AXIS, 0.5, 0.3, 1);
  M.ph = 0.5;
  const flipPh = R.n() < 0.5;
  const put = (x, y, z, nx, ny, nz, g, c) => {
    const v = M.v(x, y, z, nx, ny, nz, c);
    M.G[v * 3] = g[0];
    M.G[v * 3 + 1] = g[1];
    M.G[v * 3 + 2] = g[2];
    return v;
  };
  const TH = wMax * 0.03 + 6;
  {
    const zs = sun[2] < 0 ? -1 : 1,
      side = sun[0] < 0 ? -1 : 1,
      Ls = norm([side * Math.max(0.55, Math.abs(sun[0])), 0.6, zs * 0.6]);
    const cup = (x, y) => {
      const g = nOf(x, y),
        c = norm([(g[0] * 2 - Math.sign(curl) * (x / W) * 0.6) * zs, g[1] * 1.5 * zs + ((y - cy) / H) * 0.8, zs]);
      return c[0] * Ls[0] + c[1] * Ls[1] + c[2] * Ls[2];
    };
    const heads = [],
      split = (n) => {
        if (n.w > wMax / 9 && n.kids.length) for (const k of n.kids) split(k);
        else heads.push(n);
      };
    split(N[0]);
    let sum = 0,
      cnt = 0;
    for (const h of heads) {
      const L = [h];
      for (let i = 0; i < L.length; i++) for (const k of L[i].kids) L.push(k);
      let far = 1e-3;
      for (const q of L) {
        q.al = Math.hypot(q.x - h.x, q.y - h.y);
        far = Math.max(far, q.al);
      }
      far = Math.max(far, H * 0.25);
      const lv = 0.9 + 0.2 * noise(h.x * 7 + seed, h.y * 7, 4) + 0.06 * Math.sin(h.id * 12.9);
      for (const q of L) q.al = lv * (0.86 + 0.28 * ss(0, 1, q.al / far));
    }
    let cm = 0,
      cq = 0;
    for (const n of N) {
      n.cp = cup(n.x, n.y);
      cm += n.cp / N.length;
      cq += (n.cp * n.cp) / N.length;
    }
    const csd = Math.sqrt(Math.max(1e-4, cq - cm * cm));
    const cupK = o.body ? 0 : 0.15;
    for (const n of N) {
      n.al = (n.al ?? 0.88) * (1 + cupK * clamp((n.cp - cm) / csd, -1.8, 1.8));
      sum += n.al;
      cnt++;
    }
    for (const n of N) n.al /= sum / cnt;
    let tm = 0,
      tq = 0;
    for (const n of N) {
      n.tv = noise((n.x / H) * 6 + seed, (n.y / H) * 6, 21);
      tm += n.tv / N.length;
      tq += (n.tv * n.tv) / N.length;
    }
    const tsd = Math.sqrt(Math.max(1e-4, tq - tm * tm));
    for (const n of N) n.tv = clamp(0.88 + 0.07 * ((n.tv - tm) / tsd), 0.74, 1);
  }
  const look = (n, w) => {
    const k = ribK(w),
      out = clamp(Math.hypot(n.x / (W * 1.1), (n.y - trunk) / (H - trunk)), 0, 1.2);
    const m = noise((n.x / H) * 4 + seed, (n.y / H) * 4, 11);
    let tw = sc(
      lerp3(net, tipC, clamp(ss(0.3, 1.05, out) * 0.8 + (w < 3 ? 0.25 : 0) + (m - 0.5) * 0.6, 0, 1)),
      0.85 + 0.3 * m,
    );
    if (o.body) tw = sc(tw, 1 + 0.16 * o.body * bow(n.x, n.y));
    const across = clamp(0.5 + Math.atan2(n.x, n.y + H * 0.1) / 2.6, 0, 1);
    M.ph = flipPh ? 1 - across : across;
    M.sway = sw(n);
    M.trans = mix(n.tv, 0.55, k);
    M.ao =
      mix(1, 0.93, k) *
      mix(0.65, 1, ss(0, 0.6, out)) *
      (0.8 + 0.25 * noise((n.x / H) * 2.5 + seed, (n.y / H) * 2.5, 3));
    return sc(lerp3(tw, rib, k), n.al * 0.93);
  };
  const strip = (ch, wOf, taper) => {
    const b = M.nv,
      thick = wOf(ch[Math.min(1, ch.length - 1)]) > TH,
      S = thick ? 4 : 2;
    for (let i = 0; i < ch.length; i++) {
      const n = ch[i],
        a = ch[Math.max(0, i - 1)],
        c = ch[Math.min(ch.length - 1, i + 1)];
      let dx = c.x - a.x,
        dy = c.y - a.y;
      const l = Math.hypot(dx, dy) || 1;
      dx /= l;
      dy /= l;
      const w = wOf(i === 0 && ch.length > 1 && n.kids.length > 1 ? ch[1] : n);
      const r = rad(w) * (taper && i === ch.length - 1 ? 0.55 : 1);
      const col = look(n, w),
        g = nOf(n.x, n.y),
        px = -dy,
        py = dx;
      let z = zOf(n.x, n.y),
        gm = norm([g[0] + (n.x / W) * 0.25, g[1] + 0.35 + ((n.y - cy) / H) * 0.4, g[2]]);
      if (o.body) {
        const A = H * 0.07 * o.body,
          e = H * 0.06;
        z += A * bow(n.x, n.y);
        const h = n.hd,
          r = H * 0.25,
          bx = h ? (n.x - h.cx) / r : 0,
          by = h ? (n.y - h.cy) / r : 0;
        gm = norm([
          g[0] * 0.5 + clamp(bx, -1, 1) * 0.6 - ((bow(n.x + e, n.y) - bow(n.x - e, n.y)) * A) / (2 * e),
          g[1] * 0.5 + 0.35 + clamp(by, -1, 1) * 0.5,
          0.9,
        ]);
      }
      if (thick) {
        const e = r * 0.9;
        put(n.x + px * r, n.y + py * r, z, px, py, 0.3, gm, sc(col, 0.95));
        put(n.x, n.y, z + e, 0, 0.3, 1, gm, sc(col, 1.08));
        put(n.x - px * r, n.y - py * r, z, -px, -py, 0.3, gm, sc(col, 0.95));
        put(n.x, n.y, z - e, 0, 0.3, -1, gm, col);
      } else {
        put(n.x + px * r, n.y + py * r, z, g[0] + px * 0.4, g[1] + py * 0.4, g[2], gm, col);
        put(n.x - px * r, n.y - py * r, z, g[0] - px * 0.4, g[1] - py * 0.4, g[2], gm, col);
      }
    }
    for (let i = 0; i < ch.length - 1; i++)
      for (let s = 0; s < (thick ? 4 : 1); s++) {
        const a = b + i * S + s,
          c = b + i * S + ((s + 1) % S);
        M.tri(a, c, c + S);
        M.tri(a, c + S, a + S);
      }
  };
  const stack = [[N[0], null]];
  while (stack.length) {
    let [n, from] = stack.pop();
    let ch = from ? [from] : [];
    while (n) {
      ch.push(n);
      for (let k = 1; k < n.kids.length; k++) stack.push([n.kids[k], n]);
      if (ch.length > 2 && w0(ch) > TH && n.w <= TH && n.kids.length) {
        strip(ch, (q) => q.w, false);
        ch = [n];
      }
      n = n.kids[0];
    }
    if (ch.length > 1)
      strip(
        ch.length > 6 && w0(ch) <= TH
          ? ch.filter((q, i) => i % 2 === 0 || i === ch.length - 1 || q.kids.length > 1)
          : ch,
        (q) => q.w,
        true,
      );
  }
  for (const [a, b] of links) strip([a, b], () => 1, false);
  for (let v = 0; v < M.nv; v++) M.P[v * 3 + 1] += stem;
  if (!o.bare) {
    const v0 = M.nv;
    M.sway = 0;
    M.ph = 0.5;
    M.set(MAT.AXIS, 0.4, 0.1, 0.3);
    M.tube(
      [
        [0, -0.45, 0],
        [0, -0.04, 0],
        [0, 0.0, 0],
        [0, 0.04, 0],
        [0, 0.06 + stem * 0.5, 0],
        [0, stem + trunk + 0.02, 0],
      ],
      [rMax * 1.4, rMax * 1.5, rMax * 1.3, rMax * 1.15, rMax * 1.05, rMax * 0.9],
      sc(rib, 0.7),
      { sides: 10, cap: false, ao: [0.5, 0.8], bump: (t, a) => 1 + 0.3 * Math.sin(a * 5 + seed) * (1 - t) },
    );
    for (let v = v0; v < M.nv; v++) M.G.set(norm([M.N[v * 3], 0.5, M.N[v * 3 + 2]]), v * 3);
  }
  return {
    M,
    h: H,
    heads: heads2.map((h) => ({ x: h.x, y: h.y, z: zOf(h.x, h.y), cx: h.cx, cy: h.cy, an: h.an })),
    nodes: [{ p: [0, H * 0.6, 0], root: [0, 0, 0], ax: [0, 1, 0], kind: 'fan', len: H, face: [0, 0, 1] }],
    bake: { dens: 0.5, ao: 0.15, sun: 0.15, flex: 0.45 },
  };
}
const w0 = (ch) => ch[Math.min(1, ch.length - 1)].w;
