export const COVER_KEYS = ['rock', 'grass', 'dry', 'shrub', 'forest', 'path', 'shore', 'built'];

function bilerp(A, n, x0, z0, cell) {
  const inv = 1 / cell,
    mx = n - 1.001;
  return (x, z) => {
    let fx = (x - x0) * inv,
      fz = (z - z0) * inv;
    fx = fx < 0 ? 0 : fx > mx ? mx : fx;
    fz = fz < 0 ? 0 : fz > mx ? mx : fz;
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * n + i;
    const a = A[k] + (A[k + 1] - A[k]) * u,
      b = A[k + n] + (A[k + n + 1] - A[k + n]) * u;
    return a + (b - a) * v;
  };
}

export function chapelYard(L) {
  const b = (L.buildings || []).find(
    (q) =>
      q.kind === 'chapel' && q.porch && q.porch.w && q.porch.d && (q.porch.side || '+z') === '+z' && q.ridge === 'z',
  );
  if (!b) return null;
  const rotY = b.rotY || 0,
    c = Math.cos(rotY),
    s = Math.sin(rotY);
  const toWorld = (lx, lz) => [b.x + c * lx + s * lz, b.z - s * lx + c * lz];
  const toLocal = (x, z) => {
    const dx = x - b.x,
      dz = z - b.z;
    return [c * dx - s * dz, s * dx + c * dz];
  };
  const hw = b.w / 2 - 0.3,
    hd = b.d / 2 - 0.25,
    pw = b.porch.w / 2,
    pz = b.d / 2 + b.porch.d;
  const steps = { halfW: 0.85, z0: pz, z1: pz + 1.3 };
  const cam = L.views?.v4?.position,
    side = cam && toLocal(cam[0], cam[2])[0] < 0 ? -1 : 1;
  const weeds = [
    [pw, hd - 0.2],
    [hw + 0.5, hd - 0.2],
    [hw + 0.8, hd + 1.6],
    [hw + 0.5, pz - 0.4],
    [hw - 0.5, pz + 0.8],
    [pw + 0.9, pz + 1.2],
    [pw + 0.2, pz + 1.3],
    [pw + 0.1, pz],
    [pw, pz - 1.5],
  ].map(([x, z]) => [x * side, z]);
  const box = (x, z, x0, x1, z0, z1) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
  const edges = weeds.map(([bx, bz], i) => {
    const [ax, az] = weeds[(i + weeds.length - 1) % weeds.length],
      ex = bx - ax,
      ez = bz - az;
    return { ax, az, bx, bz, ex, ez, l2: ex * ex + ez * ez };
  });
  const wx0 = Math.min(...weeds.map((p) => p[0])) - 0.6,
    wx1 = Math.max(...weeds.map((p) => p[0])) + 0.6,
    wz0 = Math.min(...weeds.map((p) => p[1])) - 0.6,
    wz1 = Math.max(...weeds.map((p) => p[1])) + 0.6;
  const offBed = (x, z) => x < wx0 || x > wx1 || z < wz0 || z > wz1;
  const poly = (x, z) => {
    if (offBed(x, z)) return 1e9;
    let m = 1e9,
      ins = false;
    for (let i = 0; i < edges.length; i++) {
      const E = edges[i],
        ax = E.ax,
        az = E.az,
        bx = E.bx,
        bz = E.bz,
        ex = E.ex,
        ez = E.ez;
      if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) ins = !ins;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / E.l2)),
        qx = x - ax - ex * t,
        qz = z - az - ez * t;
      if (Math.abs(qx) > m + 1e-9 || Math.abs(qz) > m + 1e-9) continue;
      m = Math.min(m, Math.hypot(qx, qz));
    }
    return ins ? -m : m;
  };
  const wob = (x, z) =>
    0.5 * Math.sin(x * 1.7 + z * 0.9 + 1.3) * Math.sin(z * 1.3 - x * 0.6) + 0.25 * Math.sin(x * 4.1 - z * 3.3);
  const R = Math.hypot(hw, pz + 3.5) + 6;
  const far = (x, z) => Math.abs(x - b.x) > R || Math.abs(z - b.z) > R;
  const ease = (d, h0, hold, k) => h0 + Math.max(0, d - hold) * k;
  const capAt = (x, z) => {
    if (far(x, z)) return 99;
    const dx = x - b.x,
      dz = z - b.z,
      lx = c * dx - s * dz,
      lz = s * dx + c * dz,
      n = wob(lx, lz);
    const dWall = Math.min(box(lx, lz, -hw, hw, -hd, hd), box(lx, lz, -pw, pw, hd, pz));
    const dStep = box(lx, lz, -steps.halfW, steps.halfW, steps.z0, steps.z1);
    let h = ease(dWall + 0.5 * n, 0.12, 1.2, 0.16);
    h = Math.min(h, ease(box(lx, lz, -hw, hw, hd, pz + 3.5) + 0.8 * n, 0.16, 0, 0.2));
    const dw = poly(lx, lz) + 0.25 * n,
      w = Math.max(0, Math.min(1, 0.5 - dw / 0.6));
    if (w > 0) {
      const top = 0.3 + 0.12 * Math.max(0, Math.min(1, -dw / 0.8)) * Math.max(0, Math.min(1, (lz - hd) / 1.5));
      if (h < top) h += (top - h) * w;
    }
    h = Math.min(h, ease(dStep + 0.3 * n, 0.06, 0.6, 0.09 + 0.25 * w));
    return h > 1 ? 99 : h;
  };
  const weedAt = (x, z) => {
    if (far(x, z)) return 0;
    const dx = x - b.x,
      dz = z - b.z,
      lx = c * dx - s * dz,
      lz = s * dx + c * dz;
    if (offBed(lx, lz)) return 0;
    return Math.max(0, Math.min(1, 0.5 - (poly(lx, lz) + 0.25 * wob(lx, lz)) / 0.6));
  };
  return {
    id: b.id,
    x: b.x,
    y: b.y,
    z: b.z,
    rotY,
    toWorld,
    toLocal,
    halfW: hw,
    halfD: hd,
    porch: { halfW: pw, front: pz },
    steps,
    side,
    weeds,
    weedAt,
    capAt,
    reach: R,
  };
}

const MOVES = {
  s7: {
    from: [53.42, 47.72],
    to: { x: 87.5, z: 40.2, h: 3.4, r: 2.0, species: 'broadleaf', form: 'leafy', overClear: true },
  },
  s8: { from: [54.04, 48.41], to: { x: 74.0, z: 45.4, h: 1.2, r: 2.2, species: 'broadleaf', form: 'thicket' } },
  e2: { from: [52.9, 49.65], to: { x: 50.2, z: 50.0, h: 3.8, r: 1.15 } },
};
export function movePlants(list) {
  return (list || []).map((p) => {
    const m = p && MOVES[p.id];
    if (!m || Math.hypot(p.x - m.from[0], p.z - m.from[1]) > 0.5) return p;
    return { ...p, ...m.to, moved: { x: p.x, z: p.z, h: p.h, r: p.r, form: p.form, species: p.species } };
  });
}

function slabCeiling(L) {
  const c = L.views?.v4?.position;
  if (!c || Math.hypot(c[0] - 55.96, c[2] - 51.84) > 1.5) return () => Infinity;
  return (x, z) => {
    if (x > 58.4 || x < 40) return Infinity;
    const e = Math.max(46 - z, z - 53, 0);
    return e > 3 ? Infinity : 5.9 + 0.6 * (58.4 - x) + e * 1.5;
  };
}

function tracksOf(L) {
  const P = L.paths;
  if (
    !Array.isArray(P) ||
    P.length !== 11 ||
    !P[0].pts ||
    Math.hypot(P[0].pts[0][0] + 18.3, P[0].pts[0][1] + 61.7) > 0.5
  )
    return [];
  const line = (i) => P[i].pts.map((p) => [p[0], p[1]]);
  const p2 = line(2);
  p2[7] = [21.4, -54.8];
  p2[8] = [25.6, -55.8];
  const T = [
    {
      id: 0,
      pts: line(0).slice(0, 20),
      tread: 1.0,
      verge: 6.5,
      wear: [
        [0, 0.5],
        [50, 0.9],
        [80, 0.4],
      ],
    },
    { id: 2, pts: p2, tread: 0.8, verge: 3.5, wear: [[0, 0.3]] },
    {
      id: 3,
      pts: line(3),
      tread: 0.8,
      verge: 4.5,
      wear: [
        [0, 0.2],
        [60, 0.5],
        [85, 0.2],
      ],
    },
    { id: 4, pts: line(4), tread: 0, verge: 2.5, wear: [[0, 0]], mown: true },
    {
      id: 5,
      pts: [
        [97.8, -32.0],
        [98.6, -37.4],
        [99.9, -42.3],
        [101.0, -45.5],
        [102.1, -49.3],
        [103.2, -53.1],
        [102.9, -56.9],
        [101.6, -60.7],
        [100.8, -63.9],
        [101.3, -67.1],
        [101.3, -70.9],
        [100.8, -74.1],
        [101.6, -77.4],
        [102.6, -80.1],
      ],
      tread: 0.9,
      verge: 3,
      wear: [[0, 0.8]],
    },
    {
      id: 6,
      pts: [
        [117.1, -14.9],
        [119.4, -14.8],
        [122.6, -15.0],
        [125.9, -14.5],
        [129.1, -13.7],
        [132.3, -13.1],
        [134.2, -13.7],
        [135.6, -15.6],
        [136.9, -17.2],
      ],
      tread: 0.7,
      verge: 2,
      wear: [[0, 0.8]],
    },
    { id: 7, pts: [...line(7).slice(0, 10), [107.3, 22.2]], tread: 0.6, verge: 2, wear: [[0, 0.15]], faint: true },
    { id: 9, pts: [[-96.0, 80.8], ...line(9).slice(4)], tread: 0, verge: 2, wear: [[0, 0]], mown: true },
  ];
  for (const t of T) {
    let s = 0;
    t.along = [0];
    for (let i = 1; i < t.pts.length; i++)
      t.along.push((s += Math.hypot(t.pts[i][0] - t.pts[i - 1][0], t.pts[i][1] - t.pts[i - 1][1])));
    t.length = s;
    t.wearAt = (d) => {
      let w = 0;
      for (const [a, v] of t.wear) if (d >= a) w = v;
      return w;
    };
  }
  return T;
}

function trackFinder(T, reach = 8) {
  const C = 8,
    map = new Map(),
    key = (i, j) => (i + 512) * 1024 + j + 512;
  let i0 = 1e9,
    j0 = 1e9,
    i1 = -1e9,
    j1 = -1e9;
  for (const t of T)
    for (let k = 0; k + 1 < t.pts.length; k++) {
      const [ax, az] = t.pts[k],
        [bx, bz] = t.pts[k + 1],
        ex = bx - ax,
        ez = bz - az,
        seg = { ax, az, ex, ez, l2: ex * ex + ez * ez || 1e-6, t, k };
      for (let j = Math.floor((Math.min(az, bz) - reach) / C); j <= Math.floor((Math.max(az, bz) + reach) / C); j++)
        for (let i = Math.floor((Math.min(ax, bx) - reach) / C); i <= Math.floor((Math.max(ax, bx) + reach) / C); i++) {
          const q = key(i, j);
          let a = map.get(q);
          if (!a) map.set(q, (a = []));
          a.push(seg);
          i0 = Math.min(i0, i);
          i1 = Math.max(i1, i);
          j0 = Math.min(j0, j);
          j1 = Math.max(j1, j);
        }
    }
  const W = Math.max(0, i1 - i0 + 1),
    H = Math.max(0, j1 - j0 + 1),
    cells = new Array(W * H).fill(null);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) cells[j * W + i] = map.get(key(i + i0, j + j0)) || null;
  return (x, z) => {
    const i = Math.floor(x / C) - i0,
      j = Math.floor(z / C) - j0;
    if (!(i >= 0 && j >= 0 && i < W && j < H)) return null;
    const a = cells[j * W + i];
    if (!a) return null;
    let best = reach,
      hit = null,
      u0 = 0;
    for (let q = 0; q < a.length; q++) {
      const s = a[q],
        dx = x - s.ax,
        dz = z - s.az,
        u = Math.max(0, Math.min(1, (dx * s.ex + dz * s.ez) / s.l2));
      const qx = dx - s.ex * u,
        qz = dz - s.ez * u;
      if (Math.abs(qx) > best + 1e-9 || Math.abs(qz) > best + 1e-9) continue;
      const d = Math.hypot(qx, qz);
      if (d < best) {
        best = d;
        hit = s;
        u0 = u;
      }
    }
    if (!hit) return null;
    const t = hit.t,
      k = hit.k,
      along = t.along[k] + (t.along[k + 1] - t.along[k]) * u0;
    return { d: best, along, track: t, wear: t.wearAt(along) };
  };
}

function narrowPaths(T, coverAt) {
  const t = T[0];
  if (!t) return false;
  let side = 0,
    mid = 0,
    n = 0;
  const c = {};
  for (let k = 9; k < 13; k++) {
    const [ax, az] = t.pts[k],
      [bx, bz] = t.pts[k + 1],
      l = Math.hypot(bx - ax, bz - az),
      nx = -(bz - az) / l,
      nz = (bx - ax) / l;
    for (let u = 0.1; u < 1; u += 0.2) {
      const x = ax + (bx - ax) * u,
        z = az + (bz - az) * u;
      n++;
      let m = 0;
      for (let o = -0.75; o <= 0.75; o += 0.25) m = Math.max(m, coverAt(x + nx * o, z + nz * o, c).path);
      mid += m;
      side += (coverAt(x + nx * 1.8, z + nz * 1.8, c).path + coverAt(x - nx * 1.8, z - nz * 1.8, c).path) / 2;
    }
  }
  return mid / n > 0.05 && side < mid * 0.35;
}

export function nearZone(L, shots, soft = 8) {
  const fans = [];
  const fan = (c, reach, pad = 0.12) => {
    if (!c?.position || !c.target) return;
    const dx = c.target[0] - c.position[0],
      dz = c.target[2] - c.position[2],
      l = Math.hypot(dx, dz);
    if (l < 1e-3) return;
    const half = Math.atan(Math.tan(((c.fovY || 45) * Math.PI) / 360) * (c.aspect || 16 / 9)) + pad;
    fans.push({ x: c.position[0], z: c.position[2], fx: dx / l, fz: dz / l, reach, half });
  };
  fan(L.views?.v2, 105);
  fan(L.views?.v4, 45);
  const S = (shots && shots.length ? shots : L.shots) || [];
  for (const s of S)
    if (/meadow|chapel/.test(s.name || '') && s.from?.position)
      for (const c of [s.from, s.mid, s.to]) if (c) fan({ aspect: 16 / 9, ...c }, 50);
  const discs = movePlants(L.shrubs)
    .filter((h) => Number.isFinite(h.x))
    .map((h) => [h.x, h.z, (h.r || 1) + 6]);
  for (const f of fans) discs.push([f.x, f.z, 12]);
  return (x, z) => {
    let d = 1e9;
    for (const f of fans) {
      const dx = x - f.x,
        dz = z - f.z,
        r = Math.hypot(dx, dz);
      if (r - f.reach > soft) continue;
      const a = Math.abs(Math.atan2(dx * f.fz - dz * f.fx, dx * f.fx + dz * f.fz)) - f.half;
      const e = Math.max(r - f.reach, a > 0 ? (a < 1.57 ? Math.sin(a) * r : r) : -1e9);
      if (e <= 0) return 1;
      if (e < d) d = e;
    }
    for (let i = 0; i < discs.length; i++) {
      const D = discs[i],
        dx = x - D[0],
        dz = z - D[1],
        r = D[2],
        lim = Math.min(d, soft) + r + 1e-6;
      if (Math.abs(dx) > lim || Math.abs(dz) > lim) continue;
      const e = Math.hypot(dx, dz) - r;
      if (e <= 0) return 1;
      if (e < d) d = e;
    }
    return d >= soft ? 0 : 1 - d / soft;
  };
}

export function footprints(L) {
  const feet = [],
    Y = chapelYard(L);
  for (const bd of L.buildings || []) {
    const inset = bd.eaveH ? 0.3 : 0,
      base = bd.parts?.base?.d;
    if (Y && bd.id === Y.id) {
      const add = (x0, x1, z0, z1) => {
        const [x, z] = Y.toWorld((x0 + x1) / 2, (z0 + z1) / 2);
        feet.push({ x, z, rotY: Y.rotY, w: x1 - x0, d: z1 - z0 });
      };
      add(-Y.halfW, Y.halfW, -Y.halfD, Y.halfD);
      add(-Y.porch.halfW, Y.porch.halfW, Y.halfD - 0.2, Y.porch.front);
      add(-Y.steps.halfW + 0.15, Y.steps.halfW - 0.15, Y.steps.z0 - 0.2, Y.steps.z1 - 0.15);
      continue;
    }
    feet.push({
      x: bd.x,
      z: bd.z,
      rotY: bd.rotY || 0,
      w: base || (bd.w || 4) - 2 * inset,
      d: base || (bd.d || 4) - 2 * inset,
    });
    const P = bd.porch;
    if (P && P.w && P.d) {
      const side = P.side || '+z',
        sg = side[0] === '-' ? -1 : 1,
        c = Math.cos(bd.rotY || 0),
        s = Math.sin(bd.rotY || 0);
      const alongZ = side[1] !== 'x',
        o = sg * ((alongZ ? bd.d : bd.w) / 2 + P.d / 2 - 0.3);
      const lx = alongZ ? 0 : o,
        lz = alongZ ? o : 0;
      feet.push({
        x: bd.x + lx * c + lz * s,
        z: bd.z - lx * s + lz * c,
        rotY: bd.rotY || 0,
        w: alongZ ? P.w : P.d,
        d: alongZ ? P.d : P.w,
      });
    }
  }
  for (const p of L.props || [])
    if ((p.w || 0) > 1 && (p.d || 0) > 0.3 && p.kind !== 'boat-afloat')
      feet.push({ x: p.x, z: p.z, rotY: p.rotY || 0, w: p.w, d: p.d });
  for (const j of L.jetties || []) {
    const ex = j.x1 - j.x0,
      ez = j.z1 - j.z0,
      len = Math.hypot(ex, ez);
    if (len > 0.1)
      feet.push({ x: (j.x0 + j.x1) / 2, z: (j.z0 + j.z1) / 2, rotY: Math.atan2(-ez, ex), w: len, d: j.w || 1.5 });
  }
  return feet;
}

export function buildGround(L, n = 1024, src) {
  if (typeof src === 'function') src = { heightAt: src };
  const b = L.bounds;
  const size = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
  const minX = (b.minX + b.maxX) / 2 - size / 2,
    minZ = (b.minZ + b.maxZ) / 2 - size / 2;
  const height = new Float32Array(n * n),
    cover = new Uint8Array(n * n * 8);
  const cell = size / n;
  let fine = null;
  if (src?.grid?.data) {
    const g = src.grid;
    fine = { n: g.n, x0: g.x0, z0: g.z0, cell: g.cell, data: g.data };
  } else if (src?.heightAt && src.fine) {
    const m = src.fine,
      fc = size / m,
      data = new Float32Array(m * m);
    for (let j = 0; j < m; j++)
      for (let i = 0; i < m; i++) data[j * m + i] = src.heightAt(minX + (i + 0.5) * fc, minZ + (j + 0.5) * fc);
    fine = { n: m, x0: minX + fc / 2, z0: minZ + fc / 2, cell: fc, data };
  }
  const fineAt = fine ? bilerp(fine.data, fine.n, fine.x0, fine.z0, fine.cell) : null;
  const H = fineAt || src?.heightAt || L.height;
  const tmpC = {};
  const COV = src?.coverAt ? (x, z) => src.coverAt(x, z, tmpC) : L.coverGrid ? (x, z) => L.cover(x, z, tmpC) : L.cover;
  let t0 = performance.now();
  for (let i = 0; i < 200; i++) COV(minX + size * ((i * 0.618) % 1), minZ + size * ((i * 0.377) % 1));
  const perCover = (performance.now() - t0) / 200;
  t0 = performance.now();
  for (let i = 0; i < 200; i++) H(minX + size * ((i * 0.618) % 1), minZ + size * ((i * 0.377) % 1));
  const perH = (performance.now() - t0) / 200;
  const stepFor = (ms, budget) => {
    let s = 1;
    while (s < 8 && (n / s) * (n / s) * ms > budget) s *= 2;
    return s;
  };
  const hs = fineAt ? 1 : stepFor(perH, 2500),
    cs = stepFor(perCover, 1500);
  src?.timed?.();
  const sample = (step, ch, fn) => {
    const m = n / step + 1,
      g = new Float32Array(m * m * ch),
      tmp = new Float32Array(ch);
    for (let j = 0; j < m; j++)
      for (let i = 0; i < m; i++) {
        fn(minX + (i * step + 0.5) * cell, minZ + (j * step + 0.5) * cell, tmp);
        g.set(tmp, (j * m + i) * ch);
      }
    return { m, g };
  };
  if (hs === 1) {
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) height[j * n + i] = H(minX + (i + 0.5) * cell, minZ + (j + 0.5) * cell);
  } else {
    const { m, g } = sample(hs, 1, (x, z, o) => {
      o[0] = H(x, z);
    });
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const fi = i / hs,
          fj = j / hs,
          a = fi | 0,
          c = fj | 0,
          u = fi - a,
          v = fj - c,
          k = c * m + a;
        height[j * n + i] = (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + m] * (1 - u) + g[k + m + 1] * u) * v;
      }
  }
  const q = (v) => Math.max(0, Math.min(255, Math.round((v || 0) * 255)));
  if (cs === 1) {
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const c = COV(minX + (i + 0.5) * cell, minZ + (j + 0.5) * cell) || {},
          o = (j * n + i) * 8;
        for (let k = 0; k < 7; k++) cover[o + k] = q(c[COVER_KEYS[k]]);
      }
  } else {
    const { m, g } = sample(cs, 7, (x, z, o) => {
      const c = COV(x, z) || {};
      for (let k = 0; k < 7; k++) o[k] = c[COVER_KEYS[k]] || 0;
    });
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const fi = i / cs,
          fj = j / cs,
          a = fi | 0,
          c = fj | 0,
          u = fi - a,
          v = fj - c,
          k0 = (c * m + a) * 7,
          o = (j * n + i) * 8;
        for (let k = 0; k < 7; k++) {
          const p = k0 + k;
          cover[o + k] = q(
            (g[p] * (1 - u) + g[p + 7] * u) * (1 - v) + (g[p + m * 7] * (1 - u) + g[p + m * 7 + 7] * u) * v,
          );
        }
      }
  }
  if ((!src?.coverAt || src.fixPaths) && Array.isArray(L.paths) && L.paths.some((P) => P.pts || P.points)) {
    const vp = new Uint8Array(n * n);
    for (const P of L.paths) {
      const pts = P.pts || P.points;
      if (!pts) continue;
      const hw = (P.w || 1.3) * 0.4,
        r = hw + cell;
      for (let s = 0; s + 1 < pts.length; s++) {
        const [ax, az] = pts[s],
          [bx, bz] = pts[s + 1],
          ex = bx - ax,
          ez = bz - az,
          l2 = ex * ex + ez * ez || 1e-6;
        const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r - minX) / cell)),
          i1 = Math.min(n - 1, Math.ceil((Math.max(ax, bx) + r - minX) / cell));
        const j0 = Math.max(0, Math.floor((Math.min(az, bz) - r - minZ) / cell)),
          j1 = Math.min(n - 1, Math.ceil((Math.max(az, bz) + r - minZ) / cell));
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const dx = minX + (i + 0.5) * cell - ax,
              dz = minZ + (j + 0.5) * cell - az;
            const t = Math.max(0, Math.min(1, (dx * ex + dz * ez) / l2)),
              d = Math.hypot(dx - ex * t, dz - ez * t);
            const v = q(1 - (d - hw + cell * 0.5) / cell),
              o = j * n + i;
            if (v > vp[o]) vp[o] = v;
          }
      }
    }
    for (let k = 0; k < n * n; k++) {
      const o = k * 8,
        old = cover[o + 5];
      if (old) {
        const used = cover[o] + cover[o + 1] + cover[o + 3];
        cover[o + 1] = Math.min(255, cover[o + 1] + Math.min(old, Math.max(0, 255 - used)));
      }
      cover[o + 5] = vp[k];
    }
  }
  const feet = footprints(L);
  const stampFeet = (cover, n) => {
    const cell = size / n;
    for (const bd of feet) {
      const w = (bd.w || 4) / 2,
        d = (bd.d || 4) / 2,
        r = Math.hypot(w, d) + cell,
        c = Math.cos(bd.rotY || 0),
        s = Math.sin(bd.rotY || 0);
      const i0 = Math.max(0, Math.floor((bd.x - r - minX) / cell)),
        i1 = Math.min(n - 1, Math.ceil((bd.x + r - minX) / cell));
      const j0 = Math.max(0, Math.floor((bd.z - r - minZ) / cell)),
        j1 = Math.min(n - 1, Math.ceil((bd.z + r - minZ) / cell));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const dx = minX + (i + 0.5) * cell - bd.x,
            dz = minZ + (j + 0.5) * cell - bd.z;
          const lx = c * dx - s * dz,
            lz = s * dx + c * dz;
          const e = Math.max(Math.abs(lx) - w, Math.abs(lz) - d);
          const v = q(1 - (e + cell * 0.5) / cell);
          const o = (j * n + i) * 8 + 7;
          if (v > cover[o]) cover[o] = v;
        }
    }
  };
  stampFeet(cover, n);
  if (!fine) fine = { n, x0: minX + cell / 2, z0: minZ + cell / 2, cell, data: height };
  const gridAt = fineAt || bilerp(height, n, fine.x0, fine.z0, cell);
  const heightAt =
    src?.heightAt && (fineAt || hs > 1)
      ? (x, z) => {
          const h = src.heightAt(x, z);
          return Number.isFinite(h) ? h : gridAt(x, z);
        }
      : gridAt;
  const normalAt = (x, z, e = Math.max(0.5, fine.cell)) => {
    const a = heightAt(x - e, z) - heightAt(x + e, z),
      b = heightAt(x, z - e) - heightAt(x, z + e),
      l = Math.hypot(a, 2 * e, b);
    return [a / l, (2 * e) / l, b / l];
  };
  const sampler = (cover, n) => {
    const cell = size / n;
    return (x, z, out = {}) => {
      let fx = (x - minX) / cell - 0.5,
        fz = (z - minZ) / cell - 0.5;
      fx = fx < 0 ? 0 : fx > n - 1.001 ? n - 1.001 : fx;
      fz = fz < 0 ? 0 : fz > n - 1.001 ? n - 1.001 : fz;
      const i = fx | 0,
        j = fz | 0,
        u = fx - i,
        v = fz - j,
        k = (j * n + i) * 8,
        k2 = k + n * 8;
      const iu = 1 - u,
        iv = 1 - v,
        at = (c) =>
          ((cover[k + c] * iu + cover[k + 8 + c] * u) * iv + (cover[k2 + c] * iu + cover[k2 + 8 + c] * u) * v) / 255;
      out.rock = at(0);
      out.grass = at(1);
      out.dry = at(2);
      out.shrub = at(3);
      out.forest = at(4);
      out.path = at(5);
      out.shore = at(6);
      out.built = at(7);
      return out;
    };
  };
  let fineCover = { n, minX, minZ, size, cell, data: cover };
  if (src?.fineCover?.data) {
    const f = src.fineCover;
    stampFeet(f.data, f.n);
    fineCover = { n: f.n, minX, minZ, size, cell: size / f.n, data: f.data };
  }
  const coverAt = sampler(fineCover.data, fineCover.n);
  const slab = slabCeiling(L);
  const ST = L.stage || null;
  const ceilAt = (x, z) => {
    const s = slab(x, z);
    if (typeof L.clearance !== 'function') return s;
    const c = L.clearance(x, z);
    return c == null || !(c < 1e6) ? s : Math.min(c, s);
  };
  const ceilG = ST
    ? (x, z, capped = true) => {
        const s = Math.min(slab(x, z), ST.baseClear(x, z));
        const c = capped ? ST.grassCap(x, z) : 99;
        return c < 50 ? Math.min(s, heightAt(x, z) + c) : s;
      }
    : ceilAt;
  const chapel = chapelYard(L);
  const capAt = chapel ? chapel.capAt : () => 99;
  const clearAt = (x, z) => {
    const c = ceilAt(x, z);
    return Math.min(capAt(x, z), c === Infinity ? 99 : Math.max(0, Math.min(99, c - heightAt(x, z))));
  };
  let clearGrid = null;
  const clear = () => {
    if (clearGrid) return clearGrid;
    clearGrid = new Float32Array(n * n).fill(99);
    const capGrid = () => {
      if (!chapel) return clearGrid;
      const i0 = Math.max(0, Math.floor((chapel.x - chapel.reach - minX) / cell)),
        i1 = Math.min(n - 1, Math.ceil((chapel.x + chapel.reach - minX) / cell));
      const j0 = Math.max(0, Math.floor((chapel.z - chapel.reach - minZ) / cell)),
        j1 = Math.min(n - 1, Math.ceil((chapel.z + chapel.reach - minZ) / cell));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++)
          clearGrid[j * n + i] = Math.min(
            clearGrid[j * n + i],
            capAt(minX + (i + 0.5) * cell, minZ + (j + 0.5) * cell),
          );
      return clearGrid;
    };
    if (typeof L.clearance !== 'function') return capGrid();
    const st = Math.max(1, Math.round(2 / cell)),
      m = Math.ceil(n / st) + 1,
      C = new Float32Array(m * m);
    let capped = null;
    if (ST && Array.isArray(ST.zones)) {
      capped = new Uint8Array(m * m);
      const at = (v) => Math.max(0, Math.min(m - 1, v));
      for (const q of ST.zones) {
        if (q.grassCap === undefined) continue;
        const i0 = at(Math.floor((q.box[0] - minX) / cell / st) - 1),
          i1 = at(Math.ceil((q.box[2] - minX) / cell / st) + 1),
          j0 = at(Math.floor((q.box[1] - minZ) / cell / st) - 1),
          j1 = at(Math.ceil((q.box[3] - minZ) / cell / st) + 1);
        for (let j = j0; j <= j1; j++) capped.fill(1, j * m + i0, j * m + i1 + 1);
      }
    }
    for (let j = 0; j < m; j++)
      for (let i = 0; i < m; i++) {
        const k = Math.min(n - 1, j * st) * n + Math.min(n - 1, i * st);
        C[j * m + i] =
          height[k] < -2
            ? Infinity
            : ceilG(minX + (i * st + 0.5) * cell, minZ + (j * st + 0.5) * cell, !capped || capped[j * m + i] === 1);
      }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = (i / st) | 0,
          b = (j / st) | 0,
          k = b * m + a,
          u = i / st - a,
          v = j / st - b;
        const c0 = C[k],
          c1 = C[k + 1],
          c2 = C[k + m],
          c3 = C[k + m + 1];
        let c;
        if (c0 + c1 + c2 + c3 < Infinity) c = (c0 * (1 - u) + c1 * u) * (1 - v) + (c2 * (1 - u) + c3 * u) * v;
        else c = C[(v < 0.5 ? 0 : m) + (u < 0.5 ? 0 : 1) + k];
        if (c < Infinity) clearGrid[j * n + i] = Math.max(0, Math.min(99, c - height[j * n + i]));
      }
    return capGrid();
  };
  const snap = (list) => (list || []).map((s) => ({ ...s, y: heightAt(s.x, s.z) }));
  const G = {
    stage: ST,
    n,
    minX,
    minZ,
    size,
    cell,
    height,
    cover,
    heightAt,
    coverAt,
    normalAt,
    clearAt,
    capAt,
    chapel,
    fine,
    feet,
    fineCover,
    refined: !!src?.coverAt,
    nearAt: nearZone(L, src?.shots),
    heroes: snap(movePlants(L.shrubs)),
    trees: snap(movePlants(L.trees)),
    fromTerrain: !!src,
    baseHeightAt: src?.baseHeight || L.baseHeight || L.height,
  };
  Object.defineProperty(G, 'clear', { get: clear, enumerable: false });
  G.crowns = src?.crowns || [];
  G.underCrown = crownTest(G.crowns);
  G.tracks = tracksOf(L);
  G.trackAt = trackFinder(G.tracks);
  G.narrowPaths = !!src?.coverAt && narrowPaths(G.tracks, coverAt);
  const BL = L.baseLayout || L;
  if (typeof BL.cover === 'function') G.baseCoverAt = L.baseCover || ((x, z, o) => BL.cover(x, z, o));
  return G;
}

export function crownTest(crowns) {
  const C = 12,
    m = new Map(),
    key = (i, j) => (i + 2048) * 4096 + j + 2048;
  for (const c of crowns || []) {
    if (!c || !Number.isFinite(c.x) || !Number.isFinite(c.z)) continue;
    const k = key(Math.floor(c.x / C), Math.floor(c.z / C));
    let a = m.get(k);
    if (!a) m.set(k, (a = []));
    a.push(c);
  }
  return (x, z, r = 1) => {
    const i = Math.floor(x / C),
      j = Math.floor(z / C);
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const l = m.get(key(i + a, j + b));
        if (l) for (const c of l) if (Math.hypot(c.x - x, c.z - z) < (c.r || 1.5) + 0.5 * r) return true;
      }
    return false;
  };
}

const ease01 = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function polyDist(P, x, z) {
  let d = 1e9,
    inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [ax, az] = P[j],
      [bx, bz] = P[i],
      ex = bx - ax,
      ez = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t));
    if (az > z !== bz > z && x < ax + ((z - az) / ez) * ex) inside = !inside;
  }
  return inside ? -d : d;
}

const SHALLOWS = [
  [74, -88],
  [84.5, -88],
  [84.5, -83.5],
  [91, -83.5],
  [94.5, -74.5],
  [89, -71],
  [85, -70.5],
  [83, -67],
  [85.5, -60.5],
  [80, -58],
  [77, -62],
  [74, -68],
  [73, -75],
];
const SHALLOWS_PROBES = [
  [80, -80],
  [86, -78],
  [84, -74],
  [78, -72],
  [90, -78],
];

export function floodedGround(heightAt, baseAt) {
  if (!heightAt || !baseAt) return null;
  let was = 0,
    now = 0;
  for (const [x, z] of SHALLOWS_PROBES)
    if (baseAt(x, z) > 0.05) {
      was++;
      if (heightAt(x, z) < -0.1) now++;
    }
  if (was < 3 || now < was * 0.6) return null;
  const x0 = 62,
    z0 = -98,
    c = 0.5,
    w = 88,
    h = 100,
    N = w * h,
    D = new Float32Array(N).fill(1e3),
    H = new Float32Array(N);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        x = x0 + (i + 0.5) * c,
        z = z0 + (j + 0.5) * c,
        y = (H[k] = heightAt(x, z)),
        d = polyDist(SHALLOWS, x, z);
      if ((d < 0 && y < 0.6) || (d < 8 && y < 0 && baseAt(x, z) > 0.1)) D[k] = 0;
    }
  const a = c,
    b = c * Math.SQRT2;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      let v = D[k];
      if (i > 0) v = Math.min(v, D[k - 1] + a);
      if (j > 0) {
        v = Math.min(v, D[k - w] + a);
        if (i > 0) v = Math.min(v, D[k - w - 1] + b);
        if (i < w - 1) v = Math.min(v, D[k - w + 1] + b);
      }
      D[k] = v;
    }
  for (let j = h - 1; j >= 0; j--)
    for (let i = w - 1; i >= 0; i--) {
      const k = j * w + i;
      let v = D[k];
      if (i < w - 1) v = Math.min(v, D[k + 1] + a);
      if (j < h - 1) {
        v = Math.min(v, D[k + w] + a);
        if (i < w - 1) v = Math.min(v, D[k + w + 1] + b);
        if (i > 0) v = Math.min(v, D[k + w - 1] + b);
      }
      D[k] = v;
    }
  const box = [x0, z0, x0 + w * c, z0 + h * c];
  const inside = (x, z) => x > box[0] && z > box[1] && x < box[2] && z < box[3];
  const at = (A, x, z) => {
    const fx = Math.max(0, Math.min(w - 1.001, (x - x0) / c - 0.5)),
      fz = Math.max(0, Math.min(h - 1.001, (z - z0) / c - 0.5)),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * w + i;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + w] * (1 - u) + A[k + w + 1] * u) * v;
  };
  const dist = (x, z) => (inside(x, z) ? at(D, x, z) : 1e3);
  const keep = (x, z) => {
    if (!inside(x, z)) return 1;
    const d = at(D, x, z);
    if (d > 6) return 1;
    const n = 0.5 * Math.sin(x * 0.9 + z * 0.4) * Math.sin(z * 1.1 - x * 0.3) + 0.25 * Math.sin(x * 2.3 - z * 1.9);
    return ease01(0.5, 1.8, d + n * 0.8) * Math.max(ease01(0.25, 0.6, at(H, x, z) + n * 0.1), ease01(3, 6, d));
  };
  return { box, dist, keep };
}

export function clearFlooded(G) {
  const F = (G.flooded = G.fromTerrain ? floodedGround(G.heightAt, G.baseHeightAt) : null);
  if (!F) return 0;
  let area = 0;
  const grids = [{ n: G.n, data: G.cover }];
  if (G.fineCover && G.fineCover.data !== G.cover) grids.push(G.fineCover);
  grids.forEach(({ n, data }, gi) => {
    const cell = G.size / n;
    const i0 = Math.max(0, Math.floor((F.box[0] - G.minX) / cell)),
      i1 = Math.min(n, Math.ceil((F.box[2] - G.minX) / cell));
    const j0 = Math.max(0, Math.floor((F.box[1] - G.minZ) / cell)),
      j1 = Math.min(n, Math.ceil((F.box[3] - G.minZ) / cell));
    for (let j = j0; j < j1; j++)
      for (let i = i0; i < i1; i++) {
        const o = (j * n + i) * 8,
          x = G.minX + (i + 0.5) * cell,
          z = G.minZ + (j + 0.5) * cell,
          d = F.dist(x, z);
        if (d > 6) continue;
        const k = F.keep(x, z);
        if (d < 4) data[o + 6] = Math.max(data[o + 6], Math.round(255 * (1 - ease01(0.5, 4, d)) * (1 - 0.75 * k)));
        if (k >= 1) continue;
        const a = Math.round(data[o + 1] * (1 - k)),
          b = Math.round(data[o + 3] * (1 - k));
        data[o + 1] -= a;
        data[o + 3] -= b;
        data[o] = Math.min(255, data[o] + a + b);
        if (gi === grids.length - 1) area += ((a + b) / 255) * cell * cell;
      }
  });
  return Math.round(area);
}

const AROUND = [
  [2, 0],
  [-2, 0],
  [0, 2],
  [0, -2],
];
function freeCorridors(G, g, A, soil) {
  if (!G.narrowPaths || !G.baseCoverAt || g.cell > 1) return 0;
  const W = g.w,
    H = g.h,
    N = W * H,
    P = new Float32Array(N),
    o = {};
  let any = false;
  const s2 = 2 / g.cell,
    memo = Number.isInteger(s2) && s2 > 0 && (s2 & (s2 - 1)) === 0,
    MP = memo ? new Float64Array(N).fill(NaN) : null,
    MR = memo ? new Float64Array(N) : null;
  const tap = (i, j, x, z) => {
    if (!memo || i < 0 || j < 0 || i >= W || j >= H) {
      G.baseCoverAt(x, z, o);
      return;
    }
    const k = j * W + i;
    if (MP[k] !== MP[k]) {
      G.baseCoverAt(x, z, o);
      MP[k] = o.path || 0;
      MR[k] = o.rock || 0;
    }
    o.path = MP[k];
    o.rock = MR[k];
  };
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (!A[k * 4]) continue;
      const x = g.x0 + (i + 0.5) * g.cell,
        z = g.z0 + (j + 0.5) * g.cell;
      tap(i, j, x, z);
      let p = o.path || 0,
        rk = o.rock || 0;
      if (rk > 0.7) continue;
      for (let q = 0; q < 4; q++) {
        const a = AROUND[q][0],
          b = AROUND[q][1];
        tap(i + (a / 2) * s2, j + (b / 2) * s2, x + a, z + b);
        p = Math.max(p, (o.path || 0) * 0.6);
        rk += o.rock || 0;
      }
      if (p < 0.03) continue;
      P[k] = ease01(0.03, 0.2, p) * (1 - ease01(0.25, 0.55, rk / 5));
      if (P[k] > 0) any = true;
    }
  if (!any) return 0;
  let area = 0;
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (P[k] <= 0) continue;
      const x = g.x0 + (i + 0.5) * g.cell,
        z = g.z0 + (j + 0.5) * g.cell;
      const c = G.coverAt(x, z, o),
        live = Math.max(soil(x, z), Math.min(1, (c.grass || 0) + (c.path || 0)));
      const f = P[k] * ease01(0.3, 0.7, live);
      if (f <= 0) continue;
      const v = A[k * 4],
        v2 = Math.round(v * (1 - f));
      A[k * 4] = v2 < 6 ? 0 : v2;
      area += ((v - A[k * 4]) / 255) * g.cell * g.cell;
    }
  return area;
}

export function fitPlan(G, json, bytes) {
  const D = new Uint8Array(bytes.buffer ? bytes.buffer : bytes, bytes.byteOffset || 0, bytes.byteLength);
  const F = G.flooded,
    out = { cover: 0, herbs: 0, shrubs: 0 };
  const FC = G.fineCover || { n: G.n, data: G.cover },
    fs = FC.n / G.size;
  const soil = (x, z) => {
    const i = Math.floor((x - G.minX) * fs),
      j = Math.floor((z - G.minZ) * fs);
    if (i < 0 || j < 0 || i >= FC.n || j >= FC.n) return 1;
    const o = (j * FC.n + i) * 8;
    return (FC.data[o + 1] + FC.data[o + 3]) / 255;
  };
  for (const g of json.grids || []) {
    const A = D.subarray(g.offset, g.offset + g.w * g.h * 4),
      m2 = g.cell * g.cell;
    const herbKeep = [];
    const r = Math.max(1, Math.round(0.75 / g.cell)),
      full = (2 * r + 1) * (2 * r + 1);
    const SO = G.refined ? new Float64Array(g.w * g.h).fill(-1) : null;
    const soilAt = (p, q) => {
      const k = q * g.w + p;
      let v = SO[k];
      if (v < 0) v = SO[k] = soil(g.x0 + (p + 0.5) * g.cell, g.z0 + (q + 0.5) * g.cell);
      return v;
    };
    for (let j = 0; j < g.h; j++)
      for (let i = 0; i < g.w; i++) {
        const o = (j * g.w + i) * 4,
          c = A[o],
          hb = A[o + 1];
        if (!c && !hb) continue;
        const x = g.x0 + (i + 0.5) * g.cell,
          z = g.z0 + (j + 0.5) * g.cell;
        let k = ease01(0.12, 0.28, G.heightAt(x, z));
        if (F) k = Math.min(k, F.keep(x, z));
        if (hb && G.refined) {
          let v = 0,
            n = 0;
          for (let b = -r; b <= r && v < 0.31 * full; b++)
            for (let a = -r; a <= r; a++) {
              const p = i + a,
                q = j + b;
              if (p < 0 || q < 0 || p >= g.w || q >= g.h) continue;
              v += Math.min(1, A[(q * g.w + p) * 4] / 255 + soilAt(p, q));
              n++;
            }
          const keep = ease01(0.1, 0.3, v / n);
          if (keep < 1) herbKeep.push(o, keep);
        }
        if (k < 1) {
          const c2 = Math.round(c * k),
            h2 = Math.round(hb * k);
          out.cover += ((c - c2) / 255) * m2;
          out.herbs += ((hb - h2) / 255) * m2;
          A[o] = c2;
          A[o + 1] = h2;
        }
      }
    for (let q = 0; q < herbKeep.length; q += 2) {
      const o = herbKeep[q],
        k = herbKeep[q + 1];
      const h2 = Math.round(A[o + 1] * k);
      out.herbs += ((A[o + 1] - h2) / 255) * m2;
      A[o + 1] = h2;
    }
  }
  if (G.stage && G.stage.has('scrub'))
    for (const g of json.grids || []) {
      const A = D.subarray(g.offset, g.offset + g.w * g.h * 4);
      for (const q of G.stage.zones) {
        if (q.scrub === undefined) continue;
        const i0 = Math.max(0, Math.floor((q.box[0] - g.x0) / g.cell)),
          i1 = Math.min(g.w, Math.ceil((q.box[2] - g.x0) / g.cell)),
          j0 = Math.max(0, Math.floor((q.box[1] - g.z0) / g.cell)),
          j1 = Math.min(g.h, Math.ceil((q.box[3] - g.z0) / g.cell));
        for (let j = j0; j < j1; j++)
          for (let i = i0; i < i1; i++) {
            const o = (j * g.w + i) * 4,
              w = q.w(g.x0 + (i + 0.5) * g.cell, g.z0 + (j + 0.5) * g.cell);
            if (w > 0) {
              const k = 1 + (q.scrub - 1) * w;
              A[o] = Math.round(A[o] * k);
              A[o + 1] = Math.round(A[o + 1] * k);
            }
          }
      }
    }
  if (Array.isArray(json.shrubs)) {
    const n0 = json.shrubs.length;
    if (G.stage)
      json.shrubs = json.shrubs.filter(
        (s) => G.stage.keep('shrubs', s[0], s[1]) >= 0.5 && G.stage.keep('scrub', s[0], s[1]) >= 0.5,
      );
    json.shrubs = json.shrubs.filter(
      (s) => G.heightAt(s[0], s[1]) >= 0.5 && !(F && F.dist(s[0], s[1]) < 1.5 + (s[3] || 1)),
    );
    out.shrubs = n0 - json.shrubs.length;
  }
  let freed = 0;
  for (const g of json.grids || []) freed += freeCorridors(G, g, D.subarray(g.offset, g.offset + g.w * g.h * 4), soil);
  if (freed >= 1) out.corridors = Math.round(freed);
  out.cover = Math.round(out.cover);
  out.herbs = Math.round(out.herbs);
  return out;
}

export function yieldToPlan(G, json, bytes) {
  const D = new Uint8Array(bytes.buffer ? bytes.buffer : bytes, bytes.byteOffset || 0, bytes.byteLength);
  let area = 0;
  const grids = [
    G.cover && { n: G.n, data: G.cover },
    G.fineCover && G.fineCover.data !== G.cover ? G.fineCover : null,
  ].filter(Boolean);
  for (const [gi, { n, data }] of grids.entries()) {
    const cell = G.size / n;
    for (const g of json.grids || []) {
      const i0 = Math.max(0, Math.floor((g.x0 - G.minX) / cell)),
        i1 = Math.min(n, Math.ceil((g.x0 + g.w * g.cell - G.minX) / cell));
      const j0 = Math.max(0, Math.floor((g.z0 - G.minZ) / cell)),
        j1 = Math.min(n, Math.ceil((g.z0 + g.h * g.cell - G.minZ) / cell));
      const PI = new Int32Array(n).fill(-1);
      for (let i = i0; i < i1; i++) {
        const pi = Math.floor((G.minX + (i + 0.5) * cell - g.x0) / g.cell);
        if (pi >= 0 && pi < g.w) PI[i] = pi * 4;
      }
      for (let j = j0; j < j1; j++) {
        const pj = Math.floor((G.minZ + (j + 0.5) * cell - g.z0) / g.cell);
        if (pj < 0 || pj >= g.h) continue;
        const row = g.offset + pj * g.w * 4;
        for (let i = i0; i < i1; i++) {
          const pi = PI[i];
          if (pi < 0) continue;
          const c = D[row + pi];
          if (c < 8) continue;
          const o = (j * n + i) * 8,
            over = data[o + 1] + data[o + 3] - (255 - c);
          if (over <= 12) continue;
          const a = Math.min(data[o + 1], over),
            b = Math.min(data[o + 3], over - a);
          data[o + 1] -= a;
          data[o + 3] -= b;
          data[o] = Math.min(255, data[o] + a + b);
          if (gi === grids.length - 1) area += ((a + b) / 255) * cell * cell;
        }
      }
    }
  }
  return Math.round(area);
}

export function stageGround(G) {
  const ST = G.stage;
  if (!ST) return;
  const grids = [{ n: G.n, data: G.cover }];
  if (G.fineCover && G.fineCover.data !== G.cover) grids.push(G.fineCover);
  for (const q of ST.zones) {
    if (q.grass === undefined && q.fill === undefined && q.dry === undefined) continue;
    for (const { n, data } of grids) {
      const cell = G.size / n;
      const i0 = Math.max(0, Math.floor((q.box[0] - G.minX) / cell)),
        i1 = Math.min(n, Math.ceil((q.box[2] - G.minX) / cell)),
        j0 = Math.max(0, Math.floor((q.box[1] - G.minZ) / cell)),
        j1 = Math.min(n, Math.ceil((q.box[3] - G.minZ) / cell));
      for (let j = j0; j < j1; j++)
        for (let i = i0; i < i1; i++) {
          const w = q.w(G.minX + (i + 0.5) * cell, G.minZ + (j + 0.5) * cell);
          if (w <= 0) continue;
          const o = (j * n + i) * 8;
          if (q.fill !== undefined) {
            const v = Math.round(255 * q.fill * w);
            if (v > data[o + 1]) {
              data[o + 1] = v;
              data[o] = Math.min(data[o], 255 - v);
              data[o + 5] = Math.min(data[o + 5], 255 - v);
            }
          }
          if (q.dry !== undefined) data[o + 2] = Math.round(data[o + 2] + (255 * q.dry - data[o + 2]) * w);
          if (q.grass !== undefined) {
            const k = 1 + (q.grass - 1) * w,
              a = Math.round(data[o + 1] * (1 - k)),
              b = Math.round(data[o + 3] * (1 - k));
            data[o + 1] -= a;
            data[o + 3] -= b;
            data[o] = Math.min(255, data[o] + a + b);
          }
        }
    }
  }
}

export function groundLayout(L, G) {
  const inb = (x, z) => x >= G.minX && z >= G.minZ && x <= G.minX + G.size && z <= G.minZ + G.size;
  const height = (x, z) => (inb(x, z) ? G.heightAt(x, z) : L.height(x, z));
  const M = {
    ...L,
    height,
    baseHeight: G.baseHeightAt || L.height,
    normal: (x, z, e) => G.normalAt(x, z, e),
    shrubs: G.heroes,
    trees: G.trees,
  };
  if (G.refined) {
    M.cover = (x, z, out = {}) => (inb(x, z) ? G.coverAt(x, z, out) : L.cover(x, z, out));
    M.baseCover = L.cover;
    const g = L.coverGrid;
    if (g?.data && g.stride === 8 && g.n) {
      const A = new Uint8Array(g.data),
        c = {};
      for (let j = 0; j < g.n; j++)
        for (let i = 0; i < g.n; i++) {
          G.coverAt(g.minX + i * g.cell, g.minZ + j * g.cell, c);
          const o = (j * g.n + i) * 8;
          A[o + 0] = Math.round(c.rock * 255);
          A[o + 1] = Math.round(c.grass * 255);
          A[o + 2] = Math.round(c.dry * 255);
          A[o + 3] = Math.round(c.shrub * 255);
          A[o + 4] = Math.round(c.forest * 255);
          A[o + 5] = Math.round(c.path * 255);
          A[o + 6] = Math.round(c.shore * 255);
        }
      M.coverGrid = { ...g, data: A };
    }
  }
  if (L.grid?.height && G.fromTerrain && !L.baseLayout) {
    const g = L.grid,
      A = new Float32Array(g.height.length);
    for (let j = 0; j < g.n; j++)
      for (let i = 0; i < g.n; i++) A[j * g.n + i] = height(g.minX + i * g.cell, g.minZ + j * g.cell);
    M.grid = { ...g, height: A };
  }
  if (typeof L.unproject === 'function')
    M.unproject = (view, u, v, maxD = 1500) => {
      const c = typeof view === 'string' ? L.views[view] : view,
        P = c.position;
      let f = [c.target[0] - P[0], c.target[1] - P[1], c.target[2] - P[2]],
        l = Math.hypot(...f);
      f = f.map((q) => q / l);
      let r = [-f[2], 0, f[0]];
      l = Math.hypot(...r) || 1;
      r = r.map((q) => q / l);
      const up = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]],
        t = Math.tan((c.fovY * Math.PI) / 360);
      const a = (u * 2 - 1) * t * (c.aspect || 16 / 9),
        b = (1 - v * 2) * t;
      let d = [0, 1, 2].map((k) => f[k] + r[k] * a + up[k] * b);
      l = Math.hypot(...d);
      d = d.map((q) => q / l);
      for (let s = 0.2; s < maxD; s += Math.max(0.1, s * 0.01)) {
        const p = [P[0] + d[0] * s, P[1] + d[1] * s, P[2] + d[2] * s],
          g = Math.max(0, height(p[0], p[2]));
        if (p[1] <= g) return [p[0], g, p[2]];
      }
      return null;
    };
  if (typeof L.visible === 'function')
    M.visible = (a, b) => {
      const m = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 2);
      for (let i = 1; i < m; i++) {
        const t = i / m;
        if (height(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t) > a[1] + (b[1] - a[1]) * t) return false;
      }
      return true;
    };
  if (L.default && typeof L.default === 'object') M.default = { ...M, default: undefined };
  if (L.layout && typeof L.layout === 'object') M.layout = { ...M, default: undefined, layout: undefined };
  return M;
}
