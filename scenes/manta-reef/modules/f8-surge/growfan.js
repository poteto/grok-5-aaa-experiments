import { clamp, mix, noise } from './geo.js';
export function growFan(R, H, wide = 1.1, pitch = 0.03, shape = null) {
  const trunk = H * (shape?.trunk ?? R.r(0.05, 0.08)),
    lean = R.g() * 0.2 + (shape?.lean ?? 0),
    seed = R.r(0, 90);
  const W = H * wide * 0.5,
    cy = trunk + (H - trunk) * 0.5,
    ry = (H - trunk) * 0.52;
  const nl = shape?.nl ?? R.i(5, 8),
    lobes = [],
    lr = shape?.lr ?? 1;
  for (let i = 0; i < nl; i++) {
    const a = mix(-2.0, 2.0, (i + R.r(0.3, 0.7)) / nl) + lean,
      d = R.r(0.62, 0.85),
      r = R.r(0.16, 0.27) * H * lr;
    lobes.push([Math.sin(a) * W * d + lean * H * 0.4, cy + Math.cos(a) * ry * d, r * R.r(0.8, 1.1), r]);
  }
  if (shape) shape.lobes(lobes, { H, W, cy, ry, trunk, lean });
  const inside = (x, y) => {
    if (shape && !shape.keep(x, y, { H, W, cy, ry, trunk, lean })) return false;
    const u = (x - lean * H * 0.4) / W,
      v = (y - cy) / ry;
    const ang = Math.atan2(x, y - trunk * 0.8);
    if (Math.abs(ang - lean) > (shape?.spread ?? 1.3)) return false;
    if (u * u + v * v < (shape ? shape.core : 0.55) + 0.3 * (noise((x * 5) / H + seed, (y * 5) / H, 2) - 0.5))
      return true;
    if (y > trunk + 0.04 && y < cy && Math.abs(x - lean * y) < (y - trunk) * 1.1) return true;
    for (const [lx, ly, a, b] of lobes) {
      const q = ((x - lx) / a) ** 2 + ((y - ly) / b) ** 2;
      if (q < 1.3 && q < 1 + 0.5 * (noise((x * 9) / H + seed, (y * 9) / H, 5) - 0.5)) return true;
    }
    return false;
  };
  const N = [],
    key = (i, j) => (i + 500) * 2000 + j + 500;
  const mk = (x, y, par) => {
    const n = { x, y, par, kids: [], w: 1, id: N.length, ax: 0, ay: 0, c: 0 };
    N.push(n);
    if (par) par.kids.push(n);
    return n;
  };
  const fill = (p, step, infl, kill, keep, outK) => {
    const A = [],
      G = new Map(),
      cell = infl;
    for (let y = trunk; y < H * 1.15; y += p)
      for (let x = -W * 1.4; x < W * 1.4; x += p) {
        const px = x + R.r(-0.45, 0.45) * p,
          py = y + R.r(-0.45, 0.45) * p;
        if (!inside(px, py)) continue;
        const a = { x: px, y: py, best: null, d: infl, dead: false };
        A.push(a);
        const k = key(Math.floor(px / cell), Math.floor(py / cell));
        let L = G.get(k);
        if (!L) G.set(k, (L = []));
        L.push(a);
      }
    const touch = (n) => {
      const i0 = Math.floor(n.x / cell),
        j0 = Math.floor(n.y / cell);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const L = G.get(key(i0 + i, j0 + j));
          if (!L) continue;
          for (let m = 0; m < L.length; m++) {
            const a = L[m];
            if (a.dead) continue;
            const ex = a.x - n.x,
              ey = a.y - n.y,
              lim = a.d > kill ? a.d : kill;
            if (ex * ex + ey * ey > lim * lim * 1.0001) continue;
            const d = Math.hypot(ex, ey);
            if (d < kill) a.dead = true;
            else if (d < a.d) {
              a.d = d;
              a.best = n;
            }
          }
        }
    };
    for (const n of N) if (n.y > trunk * 0.8) touch(n);
    let live = A;
    for (let it = 0; it < 200; it++) {
      const act = [];
      live = live.filter((a) => !a.dead);
      for (const a of live) {
        const n = a.best;
        if (!n) continue;
        if (!n.c) act.push(n);
        n.ax += (a.x - n.x) / a.d;
        n.ay += (a.y - n.y) / a.d;
        n.c++;
      }
      if (!act.length) break;
      for (const n of act) {
        let dx = n.ax / n.c,
          dy = n.ay / n.c;
        n.ax = n.ay = n.c = 0;
        if (n.par) {
          const px = n.x - n.par.x,
            py = n.y - n.par.y,
            pl = Math.hypot(px, py) || 1;
          dx += (px / pl) * keep;
          dy += (py / pl) * keep;
        }
        const ox = n.x,
          oy = n.y + H * 0.05,
          ol = Math.hypot(ox, oy) || 1;
        dx += (ox / ol) * outK;
        dy += (oy / ol) * outK + 0.1;
        const l = Math.hypot(dx, dy) || 1,
          x = n.x + (dx / l) * step,
          y = n.y + (dy / l) * step;
        if (n.kids.some((k) => Math.hypot(k.x - x, k.y - y) < step * 0.5)) {
          const k = n.kids.find((q) => Math.hypot(q.x - x, q.y - y) < step * 0.5);
          n.st = (n.st || 0) + 1;
          for (const a of live)
            if (a.best === n) {
              if (n.st > 6) a.dead = true;
              else if (Math.hypot(a.x - k.x, a.y - k.y) < a.d) {
                a.best = k;
                a.d = Math.hypot(a.x - k.x, a.y - k.y);
              } else a.dead = true;
            }
          continue;
        }
        touch(mk(x, y, n));
      }
    }
  };
  let cur = mk(0, -0.15, null);
  const nt = Math.ceil((trunk + 0.15) / (pitch * 0.8));
  for (let i = 1; i <= nt; i++) {
    const y = mix(-0.15, trunk, i / nt);
    cur = mk(lean * Math.max(0, y), y, cur);
  }
  const cp = pitch * 5;
  for (let i = 0; i < 4; i++) cur = mk(cur.x + lean * pitch, cur.y + pitch, cur);
  fill(cp, pitch * 1.2, cp * 6, cp * 1.0, 0.9, 0.35);
  fill(pitch * 2.2, pitch, pitch * 10, pitch * 2.0, 0.9, 0.7);
  fill(pitch, pitch * 0.8, pitch * 5, pitch * 0.75, 0.9, 1.0);
  for (let i = N.length - 1; i > 0; i--) N[i].par.w += N[i].kids.length ? N[i].w : 1;
  for (const n of N) if (n.kids.length > 1) n.kids.sort((a, b) => b.w - a.w);
  for (let s = 0; s < 6; s++)
    for (const n of N)
      if (n.par && n.kids.length) {
        const k = n.kids[0];
        n.x = n.x * 0.5 + (n.par.x + k.x) * 0.25;
        n.y = n.y * 0.5 + (n.par.y + k.y) * 0.25;
      }
  const walk = (n, id) => {
    n.limb = id;
    n.kids.forEach((k, i) => walk(k, i ? k.id : id));
  };
  walk(N[0], 0);
  const H2 = new Map(),
    c2 = pitch * 1.8,
    links = [];
  for (const n of N) {
    const k = key(Math.floor(n.x / c2), Math.floor(n.y / c2));
    let L = H2.get(k);
    if (!L) H2.set(k, (L = []));
    L.push(n);
  }
  for (const n of N) {
    if (!n.par || n.w > 12 || R.n() > (n.kids.length ? 0.8 : 0.95) * (shape?.link ?? 1)) continue;
    let dx = n.x - n.par.x,
      dy = n.y - n.par.y;
    const l = Math.hypot(dx, dy) || 1;
    dx /= l;
    dy /= l;
    const s = R.n() < 0.5 ? 1 : -1,
      qx = n.x + (-dy * s + dx * 0.6) * pitch * 1.2,
      qy = n.y + (dx * s + dy * 0.6) * pitch * 1.2;
    const i0 = Math.floor(qx / c2),
      j0 = Math.floor(qy / c2);
    let best = null,
      bd = pitch * 1.0;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const m of H2.get(key(i0 + i, j0 + j)) || []) {
          if (m.limb === n.limb || m.par === n || n.par === m || m.w > 20) continue;
          const d = Math.hypot(m.x - qx, m.y - qy);
          if (d < bd) {
            bd = d;
            best = m;
          }
        }
    if (best) links.push([n, best]);
  }
  return { N, links, trunk, seed, cy, W };
}
