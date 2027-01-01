import { VF, clamp } from '../core/geo.js';

const NR = 40;
const DIRS = new Float32Array(NR * 3);
for (let i = 0; i < NR; i++) {
  const r = Math.sqrt((i + 0.5) / NR),
    a = i * 2.39996323;
  DIRS[i * 3] = r * Math.cos(a);
  DIRS[i * 3 + 1] = r * Math.sin(a);
  DIRS[i * 3 + 2] = Math.sqrt(1 - r * r);
}
const SKY = 1,
  GROUND = 0.3,
  CR = 0.1;

export function towerOcclusion(slabs) {
  const top = Math.max(...slabs.map((s) => s.y1)),
    rmax = Math.max(...slabs.map((s) => Math.max(s.r0, s.r1)));
  const step = 0.02,
    y00 = Math.min(...slabs.map((s) => s.y0)),
    nb = Math.ceil((top - y00) / step) + 1;
  const rad = new Float32Array(nb),
    back = new Float32Array(nb);
  for (const s of slabs)
    for (let b = Math.max(0, Math.floor((s.y0 - y00) / step)); b < nb && y00 + (b + 0.5) * step < s.y1; b++) {
      const y = y00 + (b + 0.5) * step;
      if (y < s.y0) continue;
      const r = s.r0 + ((s.r1 - s.r0) * (y - s.y0)) / (s.y1 - s.y0);
      if (r > rad[b]) {
        rad[b] = r;
        back[b] = s.alb;
      }
    }
  const bin = (y) => Math.floor((y - y00) / step);
  const cache = new Map();
  function trace(r, y, nr, ny, nt) {
    let tx = -ny,
      ty = nr,
      tz = 0;
    let l = Math.hypot(tx, ty);
    if (l < 1e-3) {
      tx = 1;
      ty = 0;
      l = 1;
    }
    tx /= l;
    ty /= l;
    const bx = ny * tz - nt * ty,
      by = nt * tx - nr * tz,
      bz = nr * ty - ny * tx;
    let ox = r + nr * 0.03,
      oy = y + ny * 0.03,
      oz = nt * 0.03;
    const inside = (px, py) => {
      const b = bin(py);
      return b >= 0 && b < nb && Math.hypot(px, oz) < rad[b];
    };
    if (inside(ox, oy)) {
      let up = 0,
        dn = 0;
      const out = rad[bin(oy)] + 0.03 - ox;
      while (up < 0.4 && inside(ox, oy + up)) up += step;
      while (dn < 0.4 && inside(ox, oy - dn)) dn += step;
      if ((ny > 0.5 && up < 0.4) || (up < out && up < 0.2)) oy += up + 0.02;
      else if ((ny < -0.5 && dn < 0.4) || (dn < out && dn < 0.2)) oy -= dn + 0.02;
      else ox += Math.min(out, 0.4);
    }
    let open = 0,
      got = 0;
    for (let i = 0; i < NR; i++) {
      const a = DIRS[i * 3],
        b = DIRS[i * 3 + 1],
        c = DIRS[i * 3 + 2];
      const dx = tx * a + bx * b + nr * c,
        dy = ty * a + by * b + ny * c,
        dz = tz * a + bz * b + nt * c;
      const w = dy > 0 ? SKY : GROUND;
      open += w;
      let hit = -1,
        t = 0.03;
      while (t < 4) {
        const px = ox + dx * t,
          py = oy + dy * t,
          pz = oz + dz * t;
        if (py > top || py < y00) break;
        const pr = Math.sqrt(px * px + pz * pz);
        if (pr > rmax && px * dx + pz * dz > 0) break;
        const q = bin(py);
        if (pr < rad[q]) {
          hit = q;
          break;
        }
        t += clamp((pr - rad[q]) * 0.6, 0.04, 0.3);
      }
      got += hit < 0 ? w : back[hit] * (dy > 0.3 ? GROUND * 1.3 : 0.4);
    }
    return open > 0 ? got / open : 1;
  }
  const cell = (ir, iy, a, b, c) => {
    const key = ((((iy + 200) * 128 + ir) * 8 + a + 4) * 8 + b + 4) * 4 + c;
    let v = cache.get(key);
    if (v === undefined) {
      const l = Math.hypot(a, b, c) || 1;
      v = trace(ir * CR, iy * CR, a / l, b / l, c / l);
      cache.set(key, v);
    }
    return v;
  };
  return function vis(r, y, nr, ny, nt) {
    let a = Math.round(nr * 2),
      b = Math.round(ny * 2),
      c = Math.round(Math.abs(nt) * 2);
    if (!a && !b && !c) a = 1;
    const fr = Math.max(r, 0) / CR,
      fy = y / CR,
      ir = Math.floor(fr),
      iy = Math.floor(fy),
      u = fr - ir,
      w = fy - iy;
    const lo = cell(ir, iy, a, b, c) * (1 - u) + cell(ir + 1, iy, a, b, c) * u;
    const hi = cell(ir, iy + 1, a, b, c) * (1 - u) + cell(ir + 1, iy + 1, a, b, c) * u;
    return lo * (1 - w) + hi * w;
  };
}

export function applyOcclusion(g, from, vis, m) {
  const V = g.v,
    sw = Math.hypot(m[0], m[2]),
    sc = m[5],
    c = m[0] / sw,
    s = -m[2] / sw;
  for (let k = from; k < g.nv; k++) {
    const o = k * VF,
      X = V[o] - m[12],
      Z = V[o + 2] - m[14];
    const x = (X * c - Z * s) / sw,
      z = (X * s + Z * c) / sw,
      y = (V[o + 1] - m[13]) / sc;
    const nx = V[o + 3] * c - V[o + 5] * s,
      nz = V[o + 3] * s + V[o + 5] * c,
      ny = V[o + 4];
    const r = Math.hypot(x, z),
      ux = r > 1e-4 ? x / r : 1,
      uz = r > 1e-4 ? z / r : 0;
    const v = vis(r, y, nx * ux + nz * uz, ny, -nx * uz + nz * ux);
    V[o + 17] *= clamp(v, 0.3, 1);
  }
}
