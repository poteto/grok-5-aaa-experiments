//
import { clamp, sat, ss, mix, noise, norm, cross, dot, mad, blur } from './kit.js';
import { NS, rng } from './dress-rock.js';
const { hypot: hyp, min, max, abs, cos, sin, atan2, pow, floor, round, ceil, log } = Math;
const d2 = (a, b) => hyp(a.x - b.x, a.z - b.z);
function footField(F) {
  const map = new Map(),
    key = (x, z) => floor(x / 8) * 1024 + floor(z / 8);
  for (const f of F) {
    const e = hyp(f.hu, f.hv) + 8;
    for (let j = -e; j < e + 8; j += 8)
      for (let i = -e; i < e + 8; i += 8) {
        const k = key(f.c[0] + i, f.c[2] + j);
        (map.get(k) || map.set(k, []).get(k)).push(f);
      }
  }
  const one = (f, x, z) => {
    const dx = x - f.c[0],
      dz = z - f.c[2];
    return hyp(max(0, abs(dx * f.U[0] + dz * f.U[2]) - f.hu), max(0, abs(dx * f.V[0] + dz * f.V[2]) - f.hv));
  };
  const near = (x, z) => map.get(key(x, z)) || [];
  const fd = (x, z) => {
    let d = 8;
    for (const f of near(x, z)) d = min(d, one(f, x, z));
    return d;
  };
  fd.near = near;
  fd.one = one;
  return fd;
}
function footTops(G) {
  const S = G.site;
  let n = 0,
    sr = 0,
    se = 0,
    srr = 0,
    sre = 0,
    a = 0;
  for (const f of G.footings || []) {
    const r = S.railY(f.s),
      e = (f.top ?? 1e9) - f.c[1];
    if (min(abs(e), abs(e + r)) > 8) continue;
    a += min(8, abs(e - 0.5)) - min(8, abs(e + r - 0.5));
    n++;
    sr += r;
    se += e;
    srr += r * r;
    sre += r * e;
  }
  const vr = n ? srr - (sr * sr) / n : 0,
    rel = abs(a) > n * 1.5 || vr < 20 ? a > 0 : (sre - (sr * se) / n) / vr < -0.5;
  return (f) => (!Number.isFinite(f.top) ? f.c[1] + 0.5 : rel ? f.top + S.railY(f.s) : f.top);
}
export function survey(G) {
  const S = G.site,
    T = G.top,
    { nx, nz, N } = S,
    C = S.cross,
    [sp0, sp1] = C.span || [0, 0];
  const A = {},
    zero = new Float32Array(N);
  for (const n of ['scree', 'turf', 'fresh', 'dmg', 'flow']) A[n] = G.form[n] || zero;
  A.bare = zero;
  if (G.mesh?.vb) {
    const V = new Float32Array(G.mesh.vb),
      U = new Uint8Array(G.mesh.vb),
      tf = new Float32Array(N),
      fr = new Float32Array(N);
    for (let i = 0; i < V.length; i += 8) {
      const k = S.k(V[i], V[i + 2]);
      if (V[i + 1] > T[k] - 1.5) {
        tf[k] = max(tf[k], U[i * 4 + 26] / 255);
        fr[k] = max(fr[k], U[i * 4 + 24] / 255);
      }
    }
    A.turf = blur(tf, nx, nz, 2, 1);
    A.fresh = blur(fr, nx, nz, 3, 1);
  }
  const F = G.footings || [],
    fd = footField(F),
    topOf = footTops(G);
  const cams = [];
  for (const c of G.cams || []) {
    const lat = S.frame(c.p[0], c.p[2])[1],
      dl = (S.frame(c.p[0] + c.d[0] * 20, c.p[2] + c.d[2] * 20)[1] - lat) / 20;
    if (abs(lat) < 25 || dl * lat >= 0) continue;
    const t = -lat / dl,
      s = S.frame(c.p[0] + c.d[0] * t, c.p[2] + c.d[2] * t)[0];
    if (s > C.s0 + 15 && s < C.s1) cams.push({ ...c, lat });
  }
  const st = 4,
    cx = ceil(nx / st),
    cz = ceil(nz / st),
    V = new Float32Array(cx * cz);
  for (let j = 0; j < cz; j++)
    for (let i = 0; i < cx; i++) {
      const k = j * st * nx + i * st,
        x = S.X(i * st),
        z = S.Z(j * st),
        y = T[k] + 1.5,
        lat = S.Lat[k];
      let b = cams.length ? 0 : 8;
      if (!G.has[k] && S.Allow[k] <= 0) continue;
      for (const c of cams) {
        const v = [x - c.p[0], y - c.p[1], z - c.p[2]],
          f = dot(v, c.d);
        if (f < 2) continue;
        const a = max(abs(dot(v, c.rx)) / 1.78, abs(dot(v, c.ux))) / (f * c.th);
        if (a > 1.05) continue;
        let px = min(14, 540 / (f * c.th)) * (1.1 - 0.35 * ss(0.6, 1.05, a));
        if (px <= b) continue;
        const sd = c.lat > 0 ? 1 : -1;
        for (const e of [5, -4]) {
          const u = (c.lat - sd * e) / (c.lat - lat);
          if (u > 1) break;
          const m = S.k(c.p[0] + v[0] * u, c.p[2] + v[2] * u),
            s = S.S[m],
            dp = S.Rail[m] - c.p[1] - v[1] * u;
          if (s > C.s0 && s < C.s1 && dp > 0 && (s < sp0 + 1 || s > sp1 - 1 || dp < 8)) {
            px *= 0.3;
            break;
          }
        }
        if (px <= b) continue;
        const l = hyp(...v);
        for (let d = 2.5; d < min(l, 160); d += 1.5 + d * 0.1) {
          const u = d / l,
            qx = x - v[0] * u,
            qz = z - v[2] * u;
          if (!S.inside(qx, qz)) break;
          if (T[S.k(qx, qz)] > y - v[1] * u + 0.8) {
            px = min(px, 1.5);
            break;
          }
        }
        b = max(b, px);
      }
      V[j * cx + i] = b;
    }
  const seen = (x, z) => V[clamp(round((z - S.z0) / 2), 0, cz - 1) * cx + clamp(round((x - S.x0) / 2), 0, cx - 1)];
  const room = (x, z, r = 0) => {
    if (!S.inside(x, z) || abs(x) > 212 || abs(z) > 212) return 0;
    const k = S.k(x, z),
      e = S.E[k],
      up = T[k] - S.WY[k];
    if (!G.has[k] || S.W[k] > -1e3) return 0;
    if (e < 30 && (up < 1.5 + max(0, 8 - e) * 0.15 || e < 2 + r - max(0, up - 3) * 0.6 || e < r * 0.8)) return 0;
    return max(0, S.Rail[k] - 3 + 0.5 * max(0, abs(S.Lat[k]) - S.halfAt(S.S[k]) - 4) - T[k]);
  };
  const scan = (st, fn) => {
    for (let j = 8; j < nz - 8; j += st)
      for (let i = 8; i < nx - 8; i += st) {
        const k = j * nx + i;
        if (G.has[k]) fn(k, S.X(i), S.Z(j));
      }
  };
  const ledges = [],
    at = (x, z) => S.at(T, x, z);
  scan(2, (k, x, z) => {
    const v = seen(x, z);
    if (v < 2 || A.scree[k] > 0.3 || S.Hold[k] > 0.5) return;
    const h = T[k];
    if (hyp(T[k + 1] - T[k - 1], T[k + nx] - T[k - nx]) > 0.8) return;
    const [bx, bz] = S.grad(G.light.B2, x, z, 4),
      bl = hyp(bx, bz);
    if (bl < 0.5 || room(x, z, 0.5) < 2 || fd(x, z) < 2.5) return;
    const ux = bx / bl,
      uz = bz / bl;
    const reach = (s, lim) => {
      for (let d = 0.5; d < 9; d += 0.5) if ((at(x + ux * d * s, z + uz * d * s) - h) * s > lim) return d;
      return 9;
    };
    const back = reach(1, 1.5),
      front = reach(-1, 1.5);
    const rise = at(x + ux * (back + 3), z + uz * (back + 3)) - h,
      fall = h - at(x - ux * (front + 3), z - uz * (front + 3));
    if (rise < 3 || fall < 2.5) return;
    let wide = 0;
    for (const s of [-1, 1])
      for (let d = 1; d < 8; d++) {
        if (abs(at(x - uz * d * s, z + ux * d * s) - h) > 1.2) break;
        wide++;
      }
    ledges.push({ k, x, z, h, v, ux, uz, back, front, rise, fall, wide });
  });
  return { S, T, L: G.light, A, seen, room, cams, fd, topOf, scan, ledges, at };
}
export function placeBlocks(G, Q, kit, K) {
  const { S, T, L, A, seen, room, fd, topOf, scan, at } = Q,
    R = rng(K.seed * 977 + 3),
    { B1, B2 } = L,
    { nx, nz, cell, x0, z0 } = S,
    N1 = noise(K.seed + 71);
  const tw = (G.footings || []).filter((f) => /plinth/.test(f.kind));
  const pile = new Float32Array(S.N).fill(-1e9),
    bed = new Float32Array(S.N),
    list = [],
    bigs = [],
    todo = [],
    skins = [],
    src = [];
  const power = (lo, hi, b = 2.2) => pow(mix(pow(lo, -b), pow(hi, -b), R()), -1 / b);
  const each = (x, z, r, fn) => {
    const i1 = min(nx - 2, ceil((x + r - x0) / cell)),
      j1 = min(nz - 2, ceil((z + r - z0) / cell));
    for (let j = max(1, ((z - r - z0) / cell) | 0); j <= j1; j++)
      for (let i = max(1, ((x - r - x0) / cell) | 0); i <= i1; i++) fn(j * nx + i, S.X(i) - x, S.Z(j) - z);
  };
  const put = (x, z, len, o = {}) => {
    const r = len * 0.5,
      k = S.k(x, z),
      hd = room(x, z, r);
    if (hd < min(r, 0.5) || (!o.bed && A.bare[k] > 0.8)) return null;
    if (fd(x, z) < (o.bed ? r * 0.65 + 0.05 : r * 1.1 + 0.8)) return null;
    if (tw.some((f) => fd.one(f, x, z) < K.clr + r && topOf(f) - at(x, z) < 6)) return null;
    const g = at(x, z) + bed[k] * 0.9,
      [gx, gz] = o.g || S.grad(o.bed ? T : B1, x, z, o.bed ? 1.2 : max(1, r)),
      sl = hyp(gx, gz);
    if (sl > (o.maxSl || 1.3)) return null;
    let base = g,
      hit = 0;
    for (let q = 0; q < 5; q++) {
      const a = q * 1.5708 + 0.4,
        d = q ? r * 0.55 : 0,
        h = pile[S.k(x + cos(a) * d, z + sin(a) * d)];
      if (h > g + 0.1) {
        hit++;
        base = max(base, h);
      }
    }
    if (hit > (o.stack ?? 3)) return null;
    const m =
        len > 2.9 ? NS + ((R() * (kit.length - NS)) | 0) : o.bed ? [0, 1, 4, 5, 7, 8][(R() * 6) | 0] : (R() * NS) | 0,
      M = kit[m];
    const sc = [r * R.r(0.9, 1.1), r * R.r(0.9, 1.25), r * R.r(0.9, 1.15)];
    const down = atan2(-gz, -gx),
      c = R(),
      yaw = o.yaw ?? (c < 0.45 ? down + 1.5708 + R.g() * 0.5 : c < 0.7 ? down + R.g() * 0.4 : R() * 6.283);
    const tum = o.tum ?? (R() < 0.15 ? 1.2 : 0.45),
      lean = min(o.bed ? 0.5 : 0.8, 0.9 / max(sl, 0.1));
    const up = norm([-gx * lean + R.g() * tum, 1, -gz * lean + R.g() * tum]);
    let ax = [cos(yaw), 0, sin(yaw)];
    ax = norm(mad(ax, up, -dot(ax, up)));
    const az = cross(ax, up);
    const hh = M.ext[1] * sc[1] * 0.9,
      fresh = sat((o.fresh ?? A.fresh[k]) + R.g() * 0.15);
    let y = o.rise
      ? g + min(o.rise, hh * 1.5) - hh
      : mix(g, base, 0.5) + hh * (0.75 - ((o.sink ?? R.r(0, 0.25)) + 0.1 * (1 - fresh)) * 1.3);
    const top = min(g + hd, o.ceil ?? 1e9);
    if (y + hh > top) {
      y = top - hh;
      if (y + hh < g + min(0.25, hh * 0.5)) return null;
    }
    const b = {
      x,
      y,
      z,
      r,
      m,
      sc,
      ax,
      up,
      az,
      g,
      gx,
      gz,
      hh,
      fresh,
      seed: R(),
      tone: sat(R() * 0.8 + 0.3),
      dmg: R.r(0.2, 0.7),
    };
    list.push(b);
    const ia = 1 / (sc[0] * M.ext[0]),
      iz = 1 / (sc[2] * M.ext[2]);
    each(x, z, r * 1.1, (kk, dx, dz) => {
      const u = (dx * ax[0] + dz * ax[2]) * ia,
        w = (dx * az[0] + dz * az[2]) * iz,
        q = u * u + w * w;
      if (q < 1) pile[kk] = max(pile[kk], y + hh * (1 - 0.5 * q));
    });
    pile[k] = max(pile[k], y + hh);
    return b;
  };
  const cells = [];
  scan(2, (k, x, z) => {
    if (A.scree[k] > 0.35 && room(x, z) > 0) cells.push({ k, x, z, h: T[k] });
  });
  const scars = (G.scars || []).filter((s) => s.foot);
  const bigFall = max(1, ...scars.map((s) => s.vol || 0));
  const groups = scars.map((s) => ({
    x: s.foot[0],
    z: s.foot[2],
    c: [],
    major: (s.vol || 0) > bigFall * 0.5,
    fresh: sat(1.05 - (s.age ?? 1) * 1.3) * 0.8,
  }));
  for (const c of cells) {
    let g = null,
      bd = 30;
    for (const q of groups) {
      const d = d2(c, q);
      if (d < bd) {
        bd = d;
        g = q;
      }
    }
    if (!g) groups.push((g = { x: c.x, z: c.z, c: [], major: 0, fresh: A.fresh[c.k] }));
    g.c.push(c);
  }
  for (const g of groups) {
    const n = g.c.length;
    if (n < 30) continue;
    g.c.sort((a, b) => b.h - a.h);
    g.v = g.c.reduce((s, c) => s + seen(c.x, c.z), 0) / n;
    if (g.v < 1.6) continue;
    const m = g.c[n >> 1];
    src.push({ x: m.x, z: m.z, v: g.v, major: g.major, fresh: g.fresh, n });
    const pick = (u) => g.c[min(n - 1, (sat(u) * n) | 0)],
      near = g.v > 6;
    const nb = g.major ? 4 + ((R() * 2) | 0) : 1 + ((R() * 2) | 0);
    for (let i = 0; i < nb; i++) {
      const u0 = i / max(1, nb - 1),
        len = (g.major ? mix(5.8, 3.4, u0) : R.r(3, 4.2)) * K.size;
      for (let t = 0; t < 30; t++) {
        const c = pick(mix(0.97, 0.65, u0) - R() * 0.15);
        if (bigs.some((b) => d2(b, c) < (b.r + len / 2) * 1.3)) continue;
        const b = put(c.x, c.z, len, { fresh: g.fresh, sink: R.r(0, 0.15), tum: 0.5, maxSl: K.sl + 0.2, stack: 0 });
        if (!b) continue;
        bigs.push(b);
        for (let q = 6 + R() * 8; q > 0; q--) {
          const a = atan2(b.gz, b.gx) + R.g() * 1.8,
            d = b.r * R.r(1, 2.4);
          todo.push([b.x + cos(a) * d, b.z + sin(a) * d, power(0.8, len * 0.4, 1.5), { fresh: g.fresh, maxSl: K.sl }]);
        }
        break;
      }
    }
    const lo = near ? 0.6 : 0.9,
      hi = 3.6,
      [gx, gz] = S.grad(B2, m.x, m.z, 6),
      gl = hyp(gx, gz) || 1;
    for (let i = min(450, n * (near ? 1.2 : 0.7)) * K.dens; i > 0; i--) {
      const len = power(lo, hi, 1.9) * K.size,
        hv = sat(log(len / lo) / log(hi / lo)),
        c = pick(mix(R(), 0.55 + 0.45 * R(), hv));
      const ac = ((c.z - m.z) * gx) / gl - ((c.x - m.x) * gz) / gl;
      if (R() > 0.55 - K.gath + 1.5 * N1.n2(ac / 3.5 + g.x, c.h / 14)) continue;
      todo.push([c.x + R() - 0.5, c.z + R() - 0.5, len, { fresh: g.fresh, maxSl: K.sl }]);
    }
  }
  const heap = (l) => {
    const ax = l.x + l.ux * (l.back + 0.5),
      az = l.z + l.uz * (l.back + 0.5);
    const H = clamp((l.back + l.front) * 0.6, 2.4, 4.5) * K.apron * (l.s || 1),
      top = l.h + H,
      rr = 11 * max(1, l.s || 1),
      wd = 0.7,
      ph = l.x * 0.37;
    const i0 = max(1, ((ax - rr - x0) / cell) | 0),
      j0 = max(1, ((az - rr - z0) / cell) | 0),
      n = min(ceil((2 * rr) / cell), nx - 2 - i0, nz - 2 - j0),
      w = n + 1,
      V = [],
      cells = [];
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= n; i++) {
        const k = (j0 + j) * nx + i0 + i,
          x = S.X(i0 + i),
          z = S.Z(j0 + j),
          dx = x - ax,
          dz = z - az,
          g = T[k];
        const al = -(dx * l.ux + dz * l.uz),
          ac = (dz * l.ux - dx * l.uz) * wd,
          r = hyp(max(al, 0), ac),
          an = atan2(ac, al);
        const nz1 = N1.n2(an * 2.5 + ph, r / 6),
          low = l.h - g;
        let th = top - 0.7 * r + 0.015 * r * r + 0.5 * nz1 - g;
        const tongue =
          (1.2 + 0.8 * nz1) *
          (1 - ss(2.5, 6.5, abs(ac) + nz1 * 1.5)) *
          (1 - ss(6, 11, r)) *
          ss(0, 3, al) *
          (1 - ss(1.3, 2.4, hyp(...S.grad(B1, x, z, 1))));
        th = max(min(th, H), low > 0.5 ? tongue * K.tg * (1 - ss(5, 10, low)) : 0);
        if (th > 0.1) th *= 1 - ss(K.hs, K.hs + 0.8, hyp(...S.grad(B1, x, z, 1.5)));
        if (th > 0.1) for (const f of tw) th *= ss(K.clr, K.clr + 2, fd.one(f, x, z));
        th =
          min(th, H) *
          ss(1.5, 3.5, fd(x, z)) *
          sat(room(x, z)) *
          (1 - ss(rr - 3, rr - 0.5, hyp(dx, dz))) *
          (1 - ss(1, 3, -al)) *
          (1 - (A.bare[k] > 0.8));
        const on = i && j && i < n && j < n && th > 0.1;
        V.push([x, on ? g + th : g - 0.6, z, on ? th : 0]);
        if (on) cells.push({ k, x, z, h: g + th, u: r / 10 });
      }
    return { V, nr: n, nc: n, cells, l, H };
  };
  const cand = Q.ledges
    .filter(
      (l) =>
        A.bare[l.k] < 0.8 &&
        !(G.form.falls && S.S[l.k] > S.cross.span[1]) &&
        l.v > 6.5 &&
        l.back < 5 &&
        l.front > 1 &&
        l.wide > 2 &&
        l.rise > 5 &&
        A.turf[l.k] < 0.6,
    )
    .map((l) => ({
      ...l,
      w:
        pow(l.v / 10, 3) *
        sat(l.rise / 12) *
        sat((l.back + l.front) / 5) *
        sat(l.wide / 8) *
        (0.7 + A.dmg[l.k] + A.flow[l.k] + 2 * A.fresh[l.k]) *
        ss(-9, 0, S.Edge?.[l.k] ?? 9),
    }))
    .sort((a, b) => b.w - a.w);
  const tried = [],
    falls = G.form.falls || [];
  for (const f of falls) {
    let best = null;
    const near = Q.ledges
      .filter((l) => A.bare[l.k] < 0.8 && l.v > 4 && l.back < 6 && l.rise > 4 && d2(l, f) < 6)
      .map((l) => ({
        ...l,
        s: f.s,
        w: (1.2 - d2(l, f) / 6) * sat(l.rise / 10) * sat((l.back + l.front) / 5) * sat(0.3 + l.wide / 8),
      }))
      .sort((a, b) => b.w - a.w);
    for (let i = 0, n = 0; i < near.length && n < 3; i += 3, n++) {
      const l = near[i],
        h = heap(l);
      let vis = 0;
      for (const c of h.cells) vis += seen(c.x, c.z) / 10;
      h.w = 1e6 + l.w * pow(vis, 1.3);
      if (!best || h.w > best.w) best = h;
    }
    if (best) tried.push(best);
  }
  const nt = tried.length;
  for (const l of cand) {
    if (tried.length > 12 + nt) break;
    if (tried.some((q) => d2(q.l, l) < 6)) continue;
    const h = heap(l);
    let vis = 0;
    for (const c of h.cells) vis += seen(c.x, c.z) / 10;
    h.w = l.w * pow(vis, 1.3);
    tried.push(h);
  }
  const pinned = tried.splice(0, nt);
  tried.sort((a, b) => b.w - a.w);
  tried.unshift(...pinned);
  const heaps = [];
  for (const h of tried) {
    if (heaps.length >= K.heaps) break;
    const l = h.l;
    if (h.cells.length < 60 || heaps.some((q) => d2(q, l) < (l.s ? 7 : 10))) continue;
    heaps.push(l);
    h.fresh = heaps.length % 2 || A.fresh[l.k] > 0.2 ? 1 : 0.7;
    for (const c of h.cells) bed[c.k] = max(bed[c.k], c.h - T[c.k]);
    skins.push(h);
    src.push({ x: l.x, z: l.z, v: l.v, near: 1, fresh: h.fresh, n: h.cells.length >> 2 });
    h.cells.sort((a, b) => a.u - b.u);
    const gr = [l.ux * 0.6, l.uz * 0.6],
      n = h.cells.length;
    const srt = l.s > 1 || K.srt ? 1 : 0;
    for (let q = 0; q < n * 0.45 * K.dens; q++) {
      const len =
          q < 3 + 2 * srt ? R.r(2.2 + 0.4 * srt, 3.6 + 0.8 * srt) : power(0.6 - 0.1 * srt, 2.4 + 0.6 * srt, 1.7),
        hv = sat((len - 0.6) / 1.8),
        c = h.cells[min(n - 1, ((srt && q < 5 ? 0.6 + 0.4 * R() : mix(R(), 0.5 + 0.5 * R(), hv)) * n) | 0)];
      todo.push([c.x, c.z, len * K.size, { fresh: h.fresh, g: gr, maxSl: 2, sink: 0.2 }]);
    }
  }
  todo.sort((a, b) => b[2] - a[2]);
  const keep = min(1, (K.max * 1.3) / (todo.length || 1));
  for (const [x, z, len, o] of todo) if (len > 2.4 || R() < keep) put(x, z, len, o);
  let nbed = 0;
  const eye = Q.cams[0]?.p;
  const F2 = (G.footings || [])
    .filter((f) => f.kind !== 'wing' && f.kind !== 'backwall' && S.inside(f.c[0], f.c[2]))
    .map((f) => [max(seen(f.c[0], f.c[2]), seen(f.c[0] + f.V[0] * (f.hv + 3), f.c[2] + f.V[2] * (f.hv + 3))), f])
    .sort((a, b) => b[0] - a[0]);
  for (const [v, f] of F2) {
    if (v < 2.5 || nbed > 700 * K.bed) break;
    if (/tower/.test(f.kind)) continue;
    const [cx, , cz] = f.c,
      per = 4 * (f.hu + f.hv),
      wide = per > 20,
      ph = R() * 10,
      top = topOf(f),
      el = eye ? hyp(eye[0] - cx, eye[2] - cz) : 1;
    for (let i = per * (v > 5 ? (wide ? 1.8 : 3.4) : 0.8) * K.bed; i > 0; i--) {
      const alongU = R() < f.hu / (f.hu + f.hv),
        sd = R() < 0.5 ? -1 : 1,
        t = R.r(-1.1, 1.1);
      const u = alongU ? t * f.hu : sd * f.hu,
        w = alongU ? sd * f.hv : t * f.hv,
        O = alongU ? f.V : f.U,
        ox = O[0] * sd,
        oz = O[2] * sd;
      const px = cx + f.U[0] * u + f.V[0] * w,
        pz = cz + f.U[2] * u + f.V[2] * w;
      if (N1.n2(px / 3 + ph, pz / 3) < (wide ? -0.1 : -0.5)) continue;
      const g0 = G.heightAt(px + ox * 0.7, pz + oz * 0.7),
        expo = top - g0;
      if (expo < -0.3 || expo > 12) continue;
      const dn = sat((g0 - G.heightAt(px + ox * 3, pz + oz * 3)) / 2.5),
        tall = sat((expo - 0.6) / 2),
        face = eye ? sat((ox * (eye[0] - cx) + oz * (eye[2] - cz)) / el + 0.2) : 0.5;
      if (R() > (0.25 + 0.75 * max(dn, sat(expo / 1.2))) * (0.5 + 0.7 * face)) continue;
      const out = R() * R() * (0.5 + 1.2 * max(dn, tall)),
        len = power(v > 5 ? 0.6 + 0.5 * tall : 1.0, clamp(1.4 + expo * 0.4 + dn * 0.3, 1.5, 2.5), 1.5);
      const d = len * 0.38 + 0.1 + min(0.6, max(0, expo) * 0.1) + out,
        x = px + ox * d,
        z = pz + oz * d,
        g = G.heightAt(x, z);
      const heap = g0 + min(1.2, 0.35 * max(0, expo)) - out * 0.9;
      let hi = max(g + 0.45 + 0.15 * len, min(top - 0.6, heap));
      for (const o of fd.near(x, z))
        if (o !== f && fd.one(o, x, z) < 2.5) {
          const ot = topOf(o);
          if (ot > g + 0.3) hi = min(hi, max(g + 0.4, ot - 0.3));
        }
      if (
        put(x, z, len, {
          bed: 1,
          fresh: R() < 0.4 ? 0.6 : 0.2,
          rise: min(len * 0.75, max(len * R.r(0.3, 0.45), heap - g)),
          tum: 0.3,
          maxSl: 3,
          ceil: hi,
          stack: 4,
          yaw: atan2(oz, ox) + 1.5708 + R.g() * 0.8,
        })
      )
        nbed++;
    }
  }
  for (const b of list) b.near = seen(b.x, b.z) > 6;
  const R2 = rng(K.seed * 613 + 11);
  const extra = (x, z, len, g, gx, gz, fresh, seat, o = {}) => {
    const r = len / 2,
      m = (R2() * NS) | 0,
      M = kit[m],
      sc = [r * R2.r(0.9, 1.1), r * R2.r(0.9, 1.3), r * R2.r(0.9, 1.15)],
      yaw = R2() * 6.283;
    const up = norm([-gx * 0.6 + R2.g() * 0.4, 1, -gz * 0.6 + R2.g() * 0.4]);
    let ax = [cos(yaw), 0, sin(yaw)];
    ax = norm(mad(ax, up, -dot(ax, up)));
    const hh = M.ext[1] * sc[1] * 0.9;
    list.push({
      x,
      y: g + hh * seat,
      z,
      r,
      m,
      sc,
      ax,
      up,
      az: cross(ax, up),
      g,
      gx,
      gz,
      hh,
      fresh: sat(fresh + R2.g() * 0.15),
      seed: R2(),
      tone: sat(R2() * 0.8 + 0.3),
      dmg: R2.r(0.2, 0.7),
      near: 1,
      ...o,
    });
  };
  for (const h of skins) {
    if (h.l.v < 8) continue;
    for (let q = 0; q < h.cells.length * 0.35 * K.grit; q++) {
      const c = h.cells[(R2() * h.cells.length) | 0];
      if (pile[c.k] > c.h + 0.5 || tw.some((f) => fd.one(f, c.x, c.z) < K.clr)) continue;
      extra(
        c.x + R2() * 0.5,
        c.z + R2() * 0.5,
        0.4 + 0.7 * R2() * R2(),
        c.h,
        h.l.ux * 0.6,
        h.l.uz * 0.6,
        h.fresh,
        0.6,
        { grit: 1 },
      );
    }
  }
  return { list, bigs, src, nbed, pile, bed, skins };
}
export function placePlants(G, Q, B, K) {
  const { S, T, L, A, room, fd, at } = Q,
    R = rng(K.seed * 131 + 7),
    N1 = noise(K.seed + 300),
    out = [],
    groups = [];
  const ok = (x, z, y, s) =>
    room(x, z, 0.3) > s + 0.3 && fd(x, z) > 1 + s * 0.5 && B.pile[S.k(x, z)] < y - 0.1 && B.bed[S.k(x, z)] < 0.3;
  const cand = Q.ledges
    .filter((l) => l.front < 4 && A.fresh[l.k] < 0.4 && ok(l.x, l.z, l.h, 1))
    .map((l) => {
      const f =
        pow(l.v / 10, 3) *
        (0.35 + 2 * A.turf[l.k] + 0.4 * A.flow[l.k]) *
        sat(0.4 + l.wide / 6) *
        (0.7 + 0.3 * L.sun(l.x, l.h + 1, l.z)) *
        ss(-0.6, 0.2, N1.n2(l.x / 15, l.z / 15) + 0.3);
      return { ...l, w: -log(1 - R() * 0.999) / (f + 1e-4) };
    })
    .filter((l) => A.bare[l.k] < 0.8)
    .sort((a, b) => a.w - b.w);
  for (const c of cand) {
    if (groups.length >= (K.groups + (G.form.bare ? 3 : 0)) * (K.creep ? 1.25 : 1)) break;
    const near = c.v > 6;
    if (groups.some((g) => d2(g, c) < (near ? 7 : 14) * (K.creep ? 0.9 : 1))) continue;
    groups.push(c);
    const r = clamp(c.wide * 0.6, 1.5, 5),
      dry = sat(0.2 + 0.5 * L.sun(c.x, c.h + 1, c.z) - 0.4 * A.flow[c.k] + R.g() * 0.2),
      hue = R() < 0.1 ? R.r(0.8, 1) : dry * 0.6;
    const nb = 3 + ((R() * 4) | 0) + (near ? 3 : 0),
      cr = K.creep ?? 1;
    const path = [],
      P2 = (a, b) => [c.x - c.uz * a + c.ux * b, c.z + c.ux * a + c.uz * b];
    if (cr)
      for (const sg of [-1, 1])
        for (let a = 0.3, b = 0, y = c.h; a < (r * 2.2 + 3) * cr; a += 0.6) {
          const H = (o) => at(...P2(a * sg, b + o));
          let o = 0;
          for (const q of [-0.6, 0.6, -1.2, 1.2]) if (abs(H(q) - y) + 0.15 < abs(H(o) - y)) o = q;
          const y2 = H(o);
          if (abs(y2 - y) > 1.5) break;
          const edge = (d) => {
            let e = 0.4;
            while (e < 3.5 && abs(H(o + e * d) - y2) < 0.8) e += 0.4;
            return e;
          };
          b += o;
          y = y2;
          const run = N1.n2((a * sg) / 2.5 + c.x, c.z);
          if (run > -0.4) path.push([a * sg, b, y, edge(1), edge(-1), run]);
        }
    for (let i = 0, n = (near ? 32 : 18) * K.veg, put = 0; i < n * 10 && put < n; i++) {
      const shrub = put < nb * (path.length ? 0.9 : 1);
      let a = R.g() * r * (shrub ? 0.9 : 1.2),
        b = R.r(-c.front, min(c.back, shrub ? 1 : 3)),
        h0 = c.h,
        run = 0.3,
        rim = 0;
      if (path.length && R() < 0.75) {
        const p = path[((R() < 0.5 ? R() : R() * R()) * path.length) | 0];
        rim = !shrub && R() < 0.25;
        a = p[0] + R.g() * 0.4;
        h0 = p[2];
        run = p[5];
        b = p[1] + (rim ? R.r(-0.3, 0.6) - p[4] : p[3] - 0.3 - R() * R() * (shrub ? 1.8 : 1.2));
      }
      const [x, z] = P2(a, b),
        y = at(x, z);
      if (abs(y - h0) > 1.4 || hyp(...S.grad(T, x, z, 0.5)) > (path.length ? 2.2 : 1.5) || A.bare[S.k(x, z)] > 0.8)
        continue;
      const s =
        (shrub ? (put ? R.r(1, 2.1) : R.r(2.1, 2.8)) : R.r(0.6, 1.2)) *
        K.vsize *
        (path.length ? (shrub ? 1 : 1.25) * clamp(0.8 + run, 0.7, 1.3) : 1);
      if (!ok(x, z, y, s)) continue;
      out.push({
        x,
        y: y - 0.08 * s,
        z,
        s,
        kind: shrub ? 0 : 1,
        hue: sat((shrub ? hue : dry) + R.g() * (cr ? 0.25 : 0.12) + (cr && shrub && R() < 0.15 ? 0.4 : 0)),
        lx: -c.ux * (rim ? 0.7 : 0.3),
        lz: -c.uz * (rim ? 0.7 : 0.3),
        seed: R(),
        sun: L.sun(x - c.ux, y + s, z - c.uz),
        sky: sat(L.sky(x, z) * 1.3 + 0.1),
        ao: 0.7 + 0.3 * L.ao(x, y + 0.5, z, 0, 1, 0),
        bn: L.broad(x, z),
      });
      put++;
    }
  }
  return { list: out, groups: groups.length };
}
