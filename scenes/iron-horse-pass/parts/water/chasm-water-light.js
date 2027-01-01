//
//
//
//

export const SKY = { nx: 6, ny: 6, nz: 5 };

//
export function skyBox(F) {
  const hw = F.span / 2,
    k = Math.min(1.3, Math.max(0.5, F.H / 30));
  return { x0: -hw - 8 * k, x1: hw + 8 * k, y0: 2, y1: Math.max(F.H + 6, 62 * k), z0: -10, z1: 56 * k };
}

//
//
//
export function traceSky(height, p, sun, nAz = 32, nEl = 8, reach = 900) {
  //
  const steps = [];
  for (let d = 3; d < reach; d *= 1.22) steps.push(d);
  const sunVis = (x, y, z) => {
    for (let d = 4; d < 700; d *= 1.3) if (height(x + sun[0] * d, z + sun[2] * d) > y + sun[1] * d) return 0;
    return 1;
  };
  const lit = (x, z) => {
    const e = 3,
      y = height(x, z),
      gx = (height(x + e, z) - height(x - e, z)) / (2 * e),
      gz = (height(x, z + e) - height(x, z - e)) / (2 * e),
      l = Math.hypot(gx, 1, gz);
    const c = (-gx * sun[0] + sun[1] - gz * sun[2]) / l;
    return c > 0 ? c * sunVis(x, y + 1.5, z) : 0;
  };
  let sx = 0,
    sy = 0,
    sz = 0,
    open = 0,
    wsum = 0,
    bx = 0,
    by = 0,
    bz = 0,
    b = 0,
    bsum = 0;
  for (let a = 0; a < nAz; a++) {
    const az = ((a + 0.5) / nAz) * 6.2832,
      dx = Math.cos(az),
      dz = Math.sin(az);
    const prof = steps.map((d) => (height(p[0] + dx * d, p[2] + dz * d) - p[1]) / d);
    let hor = -9;
    for (const s of prof) hor = Math.max(hor, s);
    for (let e = 0; e < nEl; e++) {
      const el = Math.asin((e + 0.5) / nEl),
        ce = Math.cos(el),
        se = Math.sin(el);
      wsum += 1;
      if (se / ce > hor) {
        open += 1;
        sx += dx * ce;
        sy += se;
        sz += dz * ce;
      }
    }
    for (let e = 0; e < nEl; e++) {
      const se = -0.6 + (1.5 * (e + 0.5)) / nEl,
        ce = Math.sqrt(1 - se * se),
        sl = se / ce;
      bsum += 1;
      if (sl > hor) continue;
      let i = 0;
      while (i < prof.length - 1 && prof[i] < sl) i++;
      const d = steps[i];
      if (d > 400) continue;
      const v = lit(p[0] + dx * d, p[2] + dz * d);
      b += v;
      bx += v * dx * ce;
      by += v * se;
      bz += v * dz * ce;
    }
  }
  const n3 = (x, y, z) => {
    const l = Math.hypot(x, y, z);
    return l > 1e-6 ? [x / l, y / l, z / l] : [0, 1, 0];
  };
  return [...n3(sx, sy, sz), open / wsum, ...n3(bx, by, bz), b / bsum];
}

export function traceBox(height, F, fx, fz, sun, ...q) {
  const B = skyBox(F),
    { nx, ny, nz } = SKY,
    out = [];
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        let x = B.x0 + ((B.x1 - B.x0) * i) / (nx - 1),
          y = B.y0 + ((B.y1 - B.y0) * j) / (ny - 1),
          z = B.z0 + ((B.z1 - B.z0) * k) / (nz - 1);
        const W = () => [F.foot[0] + fz * x + fx * z, F.foot[2] - fx * x + fz * z];
        //
        for (let s = 0; s < 12 && height(...W()) > F.foot[1] + y - 1; s++) {
          x *= 0.85;
          z += (12 - z) * 0.15;
        }
        const [X, Z] = W();
        out.push(...traceSky(height, [X, Math.max(F.foot[1] + y, height(X, Z) + 1.5), Z], sun, ...q));
      }
  return out;
}

//
export function gridHeight(T) {
  const G = (T.grids || []).filter((g) => g.heights && g.n && g.half);
  if (!G.length) return (x, z) => T.heightAt(x, z);
  return (x, z) => {
    const m = Math.max(Math.abs(x), Math.abs(z));
    let g = G[G.length - 1];
    for (const q of G)
      if (m < q.half * 0.98) {
        g = q;
        break;
      }
    const n = g.n,
      c = n / (2 * g.half),
      u = Math.min(n - 1.001, Math.max(0, (x + g.half) * c - 0.5)),
      v = Math.min(n - 1.001, Math.max(0, (z + g.half) * c - 0.5));
    const i = u | 0,
      j = v | 0,
      a = u - i,
      b = v - j,
      o = j * n + i,
      H = g.heights;
    return (H[o] * (1 - a) + H[o + 1] * a) * (1 - b) + (H[o + n] * (1 - a) + H[o + n + 1] * a) * b;
  };
}

//
export function skyAt(tab, B, x, y, z) {
  const { nx, ny, nz } = SKY,
    f = (v, a, b, n) => Math.min(n - 1.001, Math.max(0, ((v - a) / (b - a)) * (n - 1)));
  const u = f(x, B.x0, B.x1, nx),
    v = f(y, B.y0, B.y1, ny),
    w = f(z, B.z0, B.z1, nz),
    i = u | 0,
    j = v | 0,
    k = w | 0,
    o = new Array(8).fill(0);
  for (let c = 0; c < 8; c++) {
    const di = c & 1,
      dj = (c >> 1) & 1,
      dk = c >> 2,
      wt = (di ? u - i : 1 - u + i) * (dj ? v - j : 1 - v + j) * (dk ? w - k : 1 - w + k),
      q = 8 * (((k + dk) * ny + j + dj) * nx + i + di);
    for (let e = 0; e < 8; e++) o[e] += tab[q + e] * wt;
  }
  return o;
}

//
//
export const LY = 6,
  LZ = 4,
  LROWS = LY * LZ,
  LSIDE = 48;
export function lattice(frames, side, T, sun, tab) {
  const rows = frames.length * LROWS + LSIDE / 8,
    pos = new Float32Array(rows * 32),
    sky = new Float32Array(rows * 64);
  const same = tab && tab.sun.every((v, i) => Math.abs(v - sun[i]) < 0.01);
  let height = null;
  const H = () => (height ||= gridHeight(T));
  frames.forEach(({ F, fx, fz }, f) => {
    const B = skyBox(F),
      hit =
        same &&
        tab.falls.find((q) => Math.hypot(q.foot[0] - F.foot[0], q.foot[1] - F.foot[1], q.foot[2] - F.foot[2]) < 4);
    const tb = hit ? hit.tab : traceBox(H(), F, fx, fz, sun, 12, 4, 500);
    for (let k = 0; k < LZ; k++)
      for (let j = 0; j < LY; j++)
        for (let i = 0; i < 8; i++) {
          const o = (f * LROWS + k * LY + j) * 8 + i;
          let x = B.x0 + ((B.x1 - B.x0) * i) / 7,
            y = B.y0 + ((B.y1 - B.y0) * j) / (LY - 1),
            z = B.z0 + ((B.z1 - B.z0) * k) / (LZ - 1);
          sky.set(skyAt(tb, B, x, y, z), o * 8);
          const W = () => [F.foot[0] + fz * x + fx * z, F.foot[2] - fx * x + fz * z];
          for (let s = 0; s < 10 && T.heightAt(...W()) > F.foot[1] + y - 1; s++) {
            x *= 0.88;
            z += (12 - z) * 0.15;
          }
          const [X, Z] = W();
          pos.set([X, F.foot[1] + y - 1, Z, 0], o * 4);
        }
  });
  for (let i = 0; i < LSIDE; i++) {
    const o = frames.length * LROWS * 8 + i;
    if (!side) {
      const q = frames[0].F.foot;
      pos.set([q[0], q[1], q[2], 0], o * 4);
      sky.set([0, 1, 0, 0.7, 0, 1, 0, 0.1], o * 8);
      continue;
    }
    const P = side.path,
      u = (i / (LSIDE - 1)) * (P.length - 1),
      a = Math.min(P.length - 2, u | 0),
      w = u - a,
      p = [0, 1, 2].map((c) => P[a][c] + (P[a + 1][c] - P[a][c]) * w);
    pos.set([p[0], p[1] + 0.5, p[2], 0], o * 4);
    let best = null,
      bd = 400;
    if (same)
      for (const q of tab.side) {
        const d = (q[0] - p[0]) ** 2 + (q[1] - p[2]) ** 2;
        if (d < bd) {
          bd = d;
          best = q;
        }
      }
    sky.set(best ? best.slice(2) : traceSky(H(), [p[0], p[1] + 2, p[2]], sun, 8, 3, 400), o * 8);
  }
  return { rows, pos, sky };
}
