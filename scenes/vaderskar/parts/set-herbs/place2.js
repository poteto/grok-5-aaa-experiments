import { noise, clamp, mix, mix3, TAU } from './grow.js';
import './grow2.js';

const box = (x, z, x0, x1, z0, z1) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));

export function chapel2(ctx, S, T) {
  const { kit, G, ground, bare, free, veiled, shrubs, cover } = T;
  const env = S.herbEnv || {};
  const swardH = (x, z) => {
    try {
      const s = env.swardAt?.(x, z);
      return s && s.h > 0 ? s.h : 0.2;
    } catch {
      return 0.2;
    }
  };
  const K = kit('chapel', 41, 0.9),
    o = K.o,
    R = K.R,
    Y = G?.chapel && G.chapel.porch && G.chapel.toWorld ? G.chapel : null;
  K.B.dry = 0.25;
  const rust = [0.22, 0.085, 0.04];
  let door = null;
  if (Y) {
    const q = [-1, 1].map((k) => {
      const [x, z] = Y.toWorld(k * 0.9, Y.porch.front);
      return o.project([x, ground(x, z), z])[0];
    });
    door = [Math.min(...q) - 0.025, Math.max(...q) + 0.03];
  }
  const uAt = (x, z) => o.project([x, ground(x, z), z])[0];
  const clear = (x, z) => {
    const u = uAt(x, z);
    return u < 0.99 && (!door || u < door[0] || u > door[1]);
  };
  K.limit = clear;
  const [cx0, , cz0] = o.cam.position;
  const spot = (x, z, u, d) => ({ x, z, a: Math.atan2(z - cz0, x - cx0), u, d });
  const inShrub = (x, z, k = 1) => shrubs.some((s) => Math.hypot(s[0] - x, s[1] - z) < s[2] * k);
  const rim = [];
  for (let u = 0.02; u < 1.0; u += 0.01) {
    let last = -1,
      run = 0;
    for (let d = 4; d < 17.5; d += 0.1) {
      const [x, z] = o.xzAt(u, d);
      if (bare(x, z)) {
        run += 0.1;
        last = d;
      } else if (last > 0 && d - last > 1.6) break;
    }
    if (last < 0 || run < 0.8 || last > 15.5) continue;
    rim.push({ u, d: last });
  }
  const outside = (x, z) => {
    if (bare(x, z)) return false;
    const L = Math.hypot(x - cx0, z - cz0),
      fx = (x - cx0) / L,
      fz = (z - cz0) / L;
    let hits = 0;
    for (const [a, r] of [
      [0, 0.8],
      [0, 1.6],
      [0.8, 1.2],
      [-0.8, 1.2],
      [1.57, 1.4],
      [-1.57, 1.4],
    ]) {
      const c = Math.cos(a),
        s = Math.sin(a);
      if (bare(x + (fx * c - fz * s) * r, z + (fx * s + fz * c) * r)) hits += a === 0 ? 2 : 1;
    }
    return hits < 2;
  };
  const edge = [];
  for (const r of rim)
    for (let d = r.d + 0.5; d < r.d + 2; d += 0.15) {
      const [x, z] = o.xzAt(r.u, d);
      if (free(x, z) && clear(x, z) && !veiled(x, z, o) && outside(x, z)) {
        edge.push(spot(x, z, r.u, d));
        break;
      }
    }
  const used = [];
  const apart = (e, gap) => used.every((q) => Math.hypot(q.x - e.x, q.z - e.z) > gap);
  const pickEdge = (u, gap = 2.5, back = 0, tol = 0.08) => {
    let b = null,
      bd = tol;
    for (const e of edge) {
      const d = Math.abs(e.u - u);
      if (d < bd && apart(e, gap)) {
        bd = d;
        b = e;
      }
    }
    if (!b) return null;
    if (back) {
      const [x, z] = o.xzAt(b.u, b.d + back);
      if (free(x, z)) b = spot(x, z, b.u, b.d + back);
    }
    used.push(b);
    return b;
  };
  const near = (u, d, gap = 2.5) => {
    let b = null,
      bd = 1e9;
    for (let du = -0.1; du <= 0.1; du += 0.02)
      for (let dd = -3; dd <= 3; dd += 0.5) {
        const k = Math.abs(du) * 30 + Math.abs(dd);
        if (k >= bd) continue;
        const [x, z] = o.xzAt(u + du, d + dd);
        if (
          !free(x, z) ||
          !clear(x, z) ||
          veiled(x, z, o) ||
          !outside(x, z) ||
          !free(x + 0.3, z + 0.3) ||
          !free(x - 0.3, z - 0.3)
        )
          continue;
        const e = spot(x, z, u + du, d + dd);
        if (apart(e, gap)) {
          bd = k;
          b = e;
        }
      }
    if (b) used.push(b);
    return b;
  };
  const stand = (sp, e, parts, opt = {}, lean = 1) => {
    if (!e) return;
    for (const [r, f, n, H, sp0] of parts) {
      const c = K.off([e.x, e.z], r, f),
        az0 = R() * TAU,
        ripe = R.r(0.1, 0.9);
      for (let i = 0, got = 0; i < n * 5 && got < n; i++) {
        const [dx, dz] = R.disc(sp0),
          q = [c[0] + dx, c[1] + dz];
        const h = H * (got === 0 ? R.r(1.0, 1.1) : R.r(0.68, 1.0));
        const out = Math.atan2(dz, dx);
        const az = n > 2 ? out + R.g(0.8) : az0 + R.g(0.6);
        if (
          K.put(sp, q, h, {
            sward: 0.2,
            az,
            lean: lean * (R() < 0.25 ? R.r(0.22, 0.38) : R.r(0.03, 0.18)),
            ripe: clamp(ripe + R.g(0.2)),
            ...opt,
          })
        )
          got++;
      }
    }
  };
  const e1 = pickEdge(0.92, 2.5, 1.0, 0.1) || near(0.92, 11),
    e2 = near(0.27, 18);
  stand(
    'sorrel2',
    e1,
    [
      [0.0, 0.4, 6, 0.86, 0.2],
      [0.3, 1.3, 3, 0.74, 0.14],
      [-0.45, 1.1, 3, 0.68, 0.12],
      [0.3, -0.3, 2, 0.58, 0.1],
      [-0.4, -0.1, 1, 0.55, 0.05],
      [-0.1, 2.2, 2, 0.72, 0.15],
      [-0.65, 2.4, 1, 0.6, 0.05],
    ],
    { col: rust, k: 1.4 },
  );
  stand(
    'sorrel2',
    e2,
    [
      [0.3, 0.3, 4, 0.95, 0.22],
      [1.0, 1.0, 3, 0.78, 0.18],
      [-0.4, -0.3, 2, 0.65, 0.12],
      [1.6, 0.2, 1, 0.6, 0.05],
      [0.4, 1.8, 1, 0.8, 0.05],
    ],
    { col: rust, k: 1.7 },
  );
  stand(
    'goldenrod',
    e1,
    [
      [-0.55, 0.8, 2, 0.7, 0.12],
      [0.15, 2.1, 1, 0.62, 0.05],
    ],
    { k: 1.4 },
    0.8,
  );
  stand(
    'goldenrod',
    e2,
    [
      [-0.8, 0.3, 3, 0.85, 0.2],
      [-1.3, 0.9, 1, 0.65, 0.05],
    ],
    { k: 1.9 },
    0.8,
  );
  const E2 = kit('chapel', 42, 0.8);
  E2.grp.light = { kSun: 0.5, kSky: 0.5 };
  const R3 = E2.R;
  const rimAt = (u, back, tol = 0.06, gap = 0.7) => {
    let best = null,
      bd = 1e9;
    for (const r of rim) {
      const du = Math.abs(r.u - u);
      if (du > tol) continue;
      for (let b = back; b < back + 1.2; b += 0.2) {
        const k = du * 20 + (b - back);
        if (k >= bd) break;
        const [x, z] = o.xzAt(r.u, r.d + b);
        if (!outside(x, z) || inShrub(x, z, 0.85) || T.blocked(x, z)) continue;
        let ok = true;
        for (let i = 0; i < 6 && ok; i++) if (bare(x + Math.cos(i) * 0.3, z + Math.sin(i) * 0.3)) ok = false;
        if (!ok) continue;
        const e = spot(x, z, r.u, r.d + b);
        if (!apart(e, gap)) continue;
        bd = k;
        best = e;
        break;
      }
    }
    if (best) used.push(best);
    return best;
  };
  const along = (e) => e.a + Math.PI / 2;
  const put = (sp, e, H, opt, r = 0, f = 0) => {
    if (!e) return;
    const q = E2.off([e.x, e.z], r, f);
    if (!outside(q[0], q[1])) return;
    E2.put(sp, q, H, { force: true, ground, ang: along(e), ...opt });
  };
  const h1 = rimAt(0.21, 1.0, 0.08, 1.0);
  put('heather', h1, 0.42, { cr: 0.6, bloom: 0.35, k: 1.5, stretch: 1.5 });
  put('heather', h1, 0.3, { cr: 0.35, bloom: 0.25, k: 1.5 }, 0.9, 0.4);
  const h2 = rimAt(0.03, 1.2, 0.06, 1.0);
  put('heather', h2, 0.4, { cr: 0.55, bloom: 0.3, k: 1.5 });
  for (const [u, len] of [
    [0.15, 3],
    [0.84, 3],
    [0.92, 2],
  ]) {
    for (let i = 0; i < len; i++) {
      const e = rimAt(u + i * 0.035 + R3.g(0.01), 0.45 + R3() * 0.3, 0.03, 0.35);
      if (!e) continue;
      const k = clamp(e.d / 10, 0.9, 1.5),
        q = R3();
      if (q < 0.55) put('fringe', e, 0.3 * k, { cr: 0.22, n: 40, k, stretch: 2.2 });
      else if (q < 0.8) put('trefoil', e, 0.18 * k, { cr: 0.28, n: 16, k: k * 1.2 });
      else put('stonecrop', e, 0.09, { cr: 0.2, stretch: 1.8, n: 70, bloom: 0.7 });
    }
  }
  for (const u of [0.25, 0.86]) {
    const e = rimAt(u, 0.5, 0.08, 0.4);
    put('trefoil', e, 0.2, { cr: 0.3, n: 18, k: 1.5 });
  }
  const F = kit('chapel', 43, 0.6);
  F.B.dry = 0.3;
  F.drift(
    'sorrel2',
    F.at(0.36, 25),
    [
      [-0.8, 0],
      [0.8, 0.6],
    ],
    7,
    [0.55, 0.95],
    { w: 0.4, o: { col: rust, k: 1.8 } },
  );
  if (!Y) return;
  const Wd = kit('chapel', 44, 0.6),
    R2 = Wd.R,
    hw = Y.halfW,
    hd = Y.halfD,
    pw = Y.porch.halfW,
    pz = Y.porch.front;
  Wd.grp.light = { kSky: 0.5, kSun: 0.9 };
  const eyes = [o.from, o.cam, o.to].filter(Boolean).map((w) => Y.toLocal(w.position[0], w.position[2]));
  const inWall = (x, z) =>
    (Math.abs(x) < hw - 0.2 && Math.abs(z) < hd - 0.2) || (Math.abs(x) < pw - 0.2 && z > hd - 0.3 && z < pz - 0.2);
  const hidden = (x, z) =>
    eyes.every(([ex, ez]) => {
      const L = Math.hypot(ex - x, ez - z),
        n = Math.ceil(Math.min(L, 14) / 0.3);
      for (let i = 1; i <= n; i++) {
        const t = (i * 0.3) / L;
        if (inWall(mix(x, ex, t), mix(z, ez, t))) return true;
      }
      return false;
    });
  const wall = (x, z) => Math.min(box(x, z, -hw, hw, -hd, hd), box(x, z, -pw, pw, hd, pz));
  const steps = (x, z) => box(x, z, -1.0, 1.0, pz, pz + 1.5);
  const lobes = [
    [-(pw + 0.9), hd + 0.9, 1.5, 1.3, 0.36],
    [-(pw + 2.3), hd + 2.2, 1.3, 0.9, 0.32],
    [-(pw + 3.4), hd + 2.6, 0.8, 0.6, 0.28],
    [-(pw + 0.8), pz - 0.2, 0.9, 0.9, 0.3],
    [-(pw + 1.7), pz + 0.7, 0.6, 0.4, 0.25],
    [-(hw + 0.8), hd + 0.4, 0.9, 1.0, 0.32],
    [-(hw + 0.7), hd - 2.4, 0.8, 1.3, 0.32],
    [-(hw + 0.6), -1.2, 0.7, 1.1, 0.3],
    [-(hw + 0.5), -3.6, 0.6, 0.8, 0.3],
    [pw + 1.0, hd + 1.0, 1.4, 1.3, 0.36],
    [hw + 0.4, hd + 1.3, 1.0, 0.9, 0.33],
    [pw + 0.8, pz - 0.6, 0.9, 1.0, 0.33],
    [pw + 1.5, pz + 0.8, 0.7, 0.5, 0.28],
    [hw + 0.6, hd - 1.5, 0.7, 1.2, 0.32],
    [hw + 0.6, -1.0, 0.6, 1.2, 0.3],
  ];
  const gA = [0.105, 0.185, 0.042],
    gB = [0.085, 0.17, 0.055],
    gC = [0.13, 0.19, 0.038];
  const st = 0.2;
  for (let lx = -hw - 2.8; lx < hw + 2.2; lx += st)
    for (let lz = -hd - 0.5; lz < pz + 2; lz += st) {
      const x = lx + R2.g(0.08),
        z = lz + R2.g(0.08),
        d = wall(x, z);
      if (d < 0.1 || steps(x, z) < 0.25 || (Math.abs(x) < pw - 0.3 && z > pz)) continue;
      const big = noise(x * 0.7 + 5, z * 0.7, 31),
        nz = noise(x * 1.8 + 3, z * 1.8, 21) * 0.6 + noise(x * 4.5, z * 4.5, 22) * 0.4;
      const band = 0.35 + 0.9 * big + (z > hd ? 0.5 : 0);
      let f = 1 - d / band,
        mh = 0.3;
      for (const [mx, mz, rx, rz, ph] of lobes) {
        const dx = (x - mx) / rx,
          dz = (z - mz) / rz;
        if (Math.abs(dx) > 1.6 || Math.abs(dz) > 1.6) continue;
        const q = 1 - Math.hypot(dx, dz);
        if (q > f) {
          f = q;
          mh = ph;
        }
      }
      f += (nz - 0.5) * 0.7;
      if (f <= 0) {
        if (f < -0.35 || R2() > 0.12) continue;
      }
      const p = Y.toWorld(x, z),
        y = ground(p[0], p[1]);
      if (bare(p[0], p[1]) || !o.sees([p[0], y, p[1]], 0.5) || hidden(x, z)) continue;
      const k = Math.sqrt(clamp(f * 1.6));
      const tone = noise(x * 0.9, z * 0.9 + 7, 33),
        kind = noise(x * 1.1 + 11, z * 1.1, 34);
      const leaf = tone < 0.5 ? mix3(gB, gA, tone * 2) : mix3(gA, gC, tone * 2 - 1);
      const sw = clamp(swardH(p[0], p[1]), 0.1, 0.4);
      const h =
        Math.max(sw * 0.9, (0.2 + (mh - 0.2) * k + 0.06 * Math.exp(-d * 1.5)) * (0.8 + 0.4 * nz)) * R2.r(0.88, 1.12);
      const opt = { force: true, sward: 0.08 };
      if (f <= 0) {
        Wd.put('elder2', p, h * 0.85, { ...opt, n: 2, cr: 0.1, L: 0.12, leaf, edge: true });
        continue;
      }
      if (kind > 0.66 && d < 1.2 && R2() < 0.5) {
        Wd.put('nettle2', p, h + R2.r(0.12, 0.3), { ...opt, leaf: mix3(leaf, [0.07, 0.14, 0.035], 0.5), ls: 1.15 });
        Wd.put('elder2', p, h * 0.8, { ...opt, n: 3, cr: 0.15, L: 0.15, leaf });
        continue;
      }
      if (kind < 0.3 && f < 0.5 && R2() < 0.25) {
        Wd.put('dock2', p, 0.32 * R2.r(0.8, 1.2), { ...opt, leaf: mix3(leaf, gB, 0.6) });
        continue;
      }
      Wd.put('elder2', p, h, {
        ...opt,
        n: Math.round(mix(3, 6, k)),
        cr: 0.16,
        L: 0.15 * mix(0.8, 1.2, big),
        leaf,
        edge: f < 0.2,
        fine: k > 0.4 && R2() < 0.5,
      });
      if (R2() < (f < 0.25 ? 0.3 : 0.08)) Wd.put('blades2', p, h + R2.r(0.08, 0.2), { ...opt, n: 10, w: 0.007 });
    }
}

export function shoreClumps(K, cols, W2, n, ground, Hh) {
  const R = K.R,
    o = K.o,
    out = [];
  const cand = [];
  cols.forEach((col, ci) => {
    const inC = new Set(col.cells);
    for (const k of col.cells) {
      let s = 0;
      for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) if (inC.has(k + a + b * n)) s++;
      const [x, z] = W2(k % n, (k / n) | 0),
        [u, v, d] = o.project([x, Hh[k], z]);
      if (u > 0.965 || u < 0.72) continue;
      cand.push({ x, z, u, v, d, s: s / 49 + R() * 0.25 - (ci ? 0.1 : 0), ci });
    }
  });
  if (!cand.length) return out;
  cand.sort((a, b) => b.s - a.s);
  const plan = [
    ['chives2', 0.4, 120, 0.5],
    ['chives2', 0.28, 64, 0.44],
    ['thrift2', 0.28, 34, 0.22],
    ['thrift2', 0.18, 16, 0.19],
  ];
  const okAt = (q, cr) =>
    out.every(
      (m) =>
        Math.hypot(m.x - q.x, m.z - q.z) > (m.cr + cr) * 1.6 + 0.5 && Math.hypot((m.u - q.u) * 1.78, m.v - q.v) > 0.07,
    );
  for (const [sp, cr, nh, H] of plan) {
    let c = null,
      bs = -1e9;
    for (const q of cand) {
      if (!okAt(q, cr)) continue;
      const sc =
        q.s +
        (out.length ? (sp === 'thrift2' ? 0.25 : -0.15) * (out[0].d - q.d) : 0) -
        (out.length ? 0 : 3 * Math.max(0, q.u - 0.91));
      if (sc > bs) {
        bs = sc;
        c = q;
      }
    }
    if (!c) continue;
    out.push({ ...c, cr, sp });
    const ang = R() * TAU;
    K.put(sp, [c.x, c.z], H, { force: true, cr, nh, ground, k: 1.15, stretch: 1.35, ang });
    if (cr > 0.2) {
      const a2 = ang + (R() < 0.5 ? 0 : Math.PI) + R.g(0.5),
        dd = cr * 1.3;
      K.put(sp, [c.x + Math.cos(a2) * dd, c.z + Math.sin(a2) * dd], H * 0.8, {
        force: true,
        cr: cr * 0.5,
        nh: Math.round(nh * 0.22),
        ground,
        k: 1.1,
      });
    }
  }
  return out;
}
