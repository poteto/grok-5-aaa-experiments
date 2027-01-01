import { region } from './region.js';
import { clamp } from './util.js';

const list = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const SKIP = /^(leaf|leav|foliag|blade|frond|fern|petal|flower|bloom|glass|water|bark)/i;

export function partMatcher(sel) {
  if (typeof sel === 'function') return sel;
  if (sel instanceof RegExp)
    return (p) => {
      sel.lastIndex = 0;
      return sel.test(p.name || '') || ((sel.lastIndex = 0), sel.test(p.gen || ''));
    };
  if (Array.isArray(sel)) {
    if (sel.some((s) => s && s.geometry)) {
      const S = new Set(sel);
      return (p) => S.has(p);
    }
    const L = sel.map(partMatcher);
    return (p) => L.some((f) => f(p));
  }
  if (sel && typeof sel === 'object') {
    if (sel.geometry) return (p) => p === sel;
    const a = sel.on || sel.name ? partMatcher(sel.on || sel.name) : () => true,
      m = sel.mat ? list(sel.mat) : null,
      no = sel.except ? partMatcher(sel.except) : null;
    return (p) => a(p) && (!m || m.includes(p.mat)) && !(no && no(p));
  }
  const s = String(sel).toLowerCase().trim();
  if (s.includes(','))
    return partMatcher(
      s
        .split(',')
        .map((q) => q.trim())
        .filter(Boolean),
    );
  if (s.includes('*')) {
    const re = new RegExp(
      '^' +
        s
          .split('*')
          .map((q) => q.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
          .join('.*') +
        '$',
      'i',
    );
    return (p) => re.test(p.name || '') || re.test(p.gen || '');
  }
  const hit = (v) => {
    if (!v) return false;
    v = String(v).toLowerCase();
    return v.startsWith(s) || v.includes('-' + s) || v.includes('_' + s);
  };
  return (p) => hit(p.name) || hit(p.gen) || (p.hrGroup != null && String(p.hrGroup).toLowerCase() === s);
}

const loose = (s) => {
  const k = String(s)
    .toLowerCase()
    .replace(/^hr[-_]?/, '');
  if (k.length < 3) return null;
  return (p) => {
    if (p.meta && p.meta[k]) return true;
    const n = String(p.name || '').toLowerCase(),
      g = String(p.gen || '').toLowerCase();
    return n === k || n.startsWith(k + '-') || n.startsWith(k + '_') || g === k || g === 'hr' + k;
  };
};
export function partsFor(parts, sel, o = {}) {
  if (sel && sel.__surface) return sel.parts;
  if (sel && !Array.isArray(sel) && Array.isArray(sel.parts)) sel = sel.parts;
  if (Array.isArray(sel) && sel.some((s) => s && s.geometry)) parts = sel;
  else if (sel && sel.geometry) parts = [sel];
  const mats = o.mat ? list(o.mat) : null,
    no = o.skip ? partMatcher(o.skip) : null;
  const direct = parts === sel || (parts.length === 1 && parts[0] === sel);
  const pick = (f) =>
    parts.filter(
      (p) =>
        p?.geometry?.position &&
        p.geometry.index &&
        f(p) &&
        (mats
          ? mats.includes(p.mat)
          : o.leaves || !(SKIP.test(String(p.mat || '')) || wet(p) || p.hrLedger || (!direct && p.far))) &&
        !(no && no(p)),
    );
  if (typeof sel === 'string' && sel.includes(','))
    sel = sel
      .split(',')
      .map((q) => q.trim())
      .filter(Boolean);
  if (Array.isArray(sel) && sel.length && sel.every((s) => typeof s === 'string' || s instanceof RegExp)) {
    const S = new Set();
    for (const s of sel) for (const p of partsFor(parts, s, o)) S.add(p);
    return [...S];
  }
  let L = pick(partMatcher(sel));
  if (!L.length && typeof sel === 'string' && !sel.includes('*')) {
    const f = loose(sel);
    if (f) L = pick(f);
  }
  if (!direct && !o.all && L.length > 1) {
    const G = L.filter(
      (p) => !(p.hrGroup && OVERHEAD.has(p.hrGroup) && !String(sel).toLowerCase().includes(p.hrGroup)),
    );
    if (G.length) L = G;
  }
  return L;
}
const OVERHEAD = new Set(['gate', 'portal', 'endarch', 'head']);
const wet = (p) => p.trSort != null || p.material?.layer === 'water' || p.material?.layer === 'glass';

export function eachTri(parts, f) {
  for (const p of parts) {
    const P = p.geometry.position,
      I = p.geometry.index,
      M = p.instances,
      N = p.geometry.normal;
    if (!M) {
      for (let t = 0; t + 2 < I.length; t += 3) {
        const a = I[t] * 3,
          b = I[t + 1] * 3,
          c = I[t + 2] * 3;
        f(P[a], P[a + 1], P[a + 2], P[b], P[b + 1], P[b + 2], P[c], P[c + 1], P[c + 2], p, N, a);
      }
      continue;
    }
    const W = new Float32Array(P.length);
    for (let o = 0; o + 15 < M.length; o += 16) {
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i],
          y = P[i + 1],
          z = P[i + 2];
        W[i] = M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3];
        W[i + 1] = M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7];
        W[i + 2] = M[o + 8] * x + M[o + 9] * y + M[o + 10] * z + M[o + 11];
      }
      for (let t = 0; t + 2 < I.length; t += 3) {
        const a = I[t] * 3,
          b = I[t + 1] * 3,
          c = I[t + 2] * 3;
        f(W[a], W[a + 1], W[a + 2], W[b], W[b + 1], W[b + 2], W[c], W[c + 1], W[c + 2], p);
      }
    }
  }
}

export function surface(parts, sel = parts, o = {}) {
  const L = partsFor(parts, sel, o),
    R = o.in != null ? region(o.in) : null,
    top = o.below ?? 1e9,
    bot = o.above ?? -1e9;
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9,
    y0 = 1e9,
    y1 = -1e9;
  const T = [];
  eachTri(L, (ax, ay, az, bx, by, bz, cx, cy, cz) => {
    if (Math.min(ay, by, cy) > top || Math.max(ay, by, cy) < bot) return;
    const lx = Math.min(ax, bx, cx),
      hx = Math.max(ax, bx, cx),
      lz = Math.min(az, bz, cz),
      hz = Math.max(az, bz, cz);
    if (R && (hx < R.box[0] - 0.2 || lx > R.box[3] + 0.2 || hz < R.box[2] - 0.2 || lz > R.box[5] + 0.2)) return;
    if (lx < x0) x0 = lx;
    if (hx > x1) x1 = hx;
    if (lz < z0) z0 = lz;
    if (hz > z1) z1 = hz;
    y0 = Math.min(y0, ay, by, cy);
    y1 = Math.max(y1, ay, by, cy);
    T.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  });
  if (R && T.length) {
    x0 = Math.max(x0, R.box[0] - 0.2);
    z0 = Math.max(z0, R.box[2] - 0.2);
    x1 = Math.min(x1, R.box[3] + 0.2);
    z1 = Math.min(z1, R.box[5] + 0.2);
  }
  let cell = o.cell ?? 0.08;
  if (!T.length) {
    x0 = z0 = 0;
    x1 = z1 = 0;
    y0 = y1 = 0;
  }
  const span = Math.max(1e-6, (x1 - x0) * (z1 - z0));
  if (span / (cell * cell) > 1.5e6) cell = Math.sqrt(span / 1.5e6);
  x0 -= cell;
  z0 -= cell;
  const nx = Math.ceil((x1 - x0) / cell) + 2,
    nz = Math.ceil((z1 - z0) / cell) + 2,
    H = new Float32Array(nx * nz).fill(-Infinity),
    off = o.offset || 0;
  const put = (i, j, y) => {
    if (i < 0 || j < 0 || i >= nx || j >= nz || y > top) return;
    const k = j * nx + i;
    if (y > H[k]) H[k] = y;
  };
  for (let t = 0; t < T.length; t += 9) {
    const ax = (T[t] - x0) / cell,
      ay = T[t + 1],
      az = (T[t + 2] - z0) / cell,
      bx = (T[t + 3] - x0) / cell,
      by = T[t + 4],
      bz = (T[t + 5] - z0) / cell,
      cx = (T[t + 6] - x0) / cell,
      cy = T[t + 7],
      cz = (T[t + 8] - z0) / cell;
    const d = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
      i1 = Math.min(nx - 1, Math.floor(Math.max(ax, bx, cx))),
      j0 = Math.max(0, Math.ceil(Math.min(az, bz, cz))),
      j1 = Math.min(nz - 1, Math.floor(Math.max(az, bz, cz)));
    let hit = false;
    if (Math.abs(d) > 1e-9) {
      const id = 1 / d;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const u = ((i - ax) * (cz - az) - (cx - ax) * (j - az)) * id,
            v = ((bx - ax) * (j - az) - (i - ax) * (bz - az)) * id;
          if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
          hit = true;
          const y = ay + (by - ay) * u + (cy - ay) * v,
            k = j * nx + i;
          if (y > H[k] && y <= top) H[k] = y;
        }
    }
    if (!hit) {
      put(Math.round(ax), Math.round(az), ay);
      put(Math.round(bx), Math.round(bz), by);
      put(Math.round(cx), Math.round(cz), cy);
    }
  }
  const F = H.slice();
  for (let j = 1; j < nz - 1; j++)
    for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (H[k] > -Infinity) continue;
      let s = 0,
        n = 0;
      for (const q of [k - 1, k + 1, k - nx, k + nx])
        if (H[q] > -Infinity) {
          s += H[q];
          n++;
        }
      if (n >= 3) F[k] = s / n;
    }
  const step = o.step ?? Math.max(0.12, cell * 2.5);
  const at = (x, z) => {
    const u = (x - x0) / cell,
      v = (z - z0) / cell;
    if (u < 0 || v < 0 || u >= nx - 1 || v >= nz - 1) return NaN;
    const i = u | 0,
      j = v | 0,
      a = u - i,
      b = v - j,
      k = j * nx + i,
      h00 = F[k],
      h10 = F[k + 1],
      h01 = F[k + nx],
      h11 = F[k + nx + 1];
    const lo = Math.min(h00, h10, h01, h11),
      hi = Math.max(h00, h10, h01, h11);
    if (lo > -Infinity && hi - lo <= step)
      return (h00 * (1 - a) + h10 * a) * (1 - b) + (h01 * (1 - a) + h11 * a) * b + off;
    const n = F[k + (a > 0.5 ? 1 : 0) + (b > 0.5 ? nx : 0)];
    return n > -Infinity ? n + off : NaN;
  };
  const fb = o.fallback;
  const f = (x, z) => {
    const h = at(x, z);
    return h === h ? h : fb ? fb(x, z) : NaN;
  };
  const e = Math.max(cell * 1.5, 0.12);
  f.normal = (x, z, r = e) => {
    const c = at(x, z);
    if (c !== c) return [0, 1, 0];
    const g = (dx, dz) => {
      const h = at(x + dx, z + dz);
      return h === h ? h : c;
    };
    const sx = (g(r, 0) - g(-r, 0)) / (2 * r),
      sz = (g(0, r) - g(0, -r)) / (2 * r),
      l = Math.hypot(sx, 1, sz);
    return [-sx / l, 1 / l, -sz / l];
  };
  f.slope = (x, z, r) => Math.acos(clamp(f.normal(x, z, r)[1], -1, 1));
  f.at = at;
  f.has = (x, z) => {
    const h = at(x, z);
    return h === h;
  };
  f.grid = { x0, z0, cell, nx, nz, h: F };
  f.parts = L;
  f.empty = !T.length;
  f.y = [y0, y1];
  f.box = [x0, y0, z0, x0 + (nx - 1) * cell, y1, z0 + (nz - 1) * cell];
  f.region = {
    __region: true,
    flat: true,
    box: [f.box[0], -1e9, f.box[2], f.box[3], 1e9, f.box[5]],
    c: [(x0 + x1) / 2, (z0 + z1) / 2],
    d: (x, y, z) => (f.has(x, z) ? -1 : 1),
    has: (x, y, z) => f.has(x, z),
    area: 0,
  };
  let n = 0;
  for (let k = 0; k < F.length; k++) if (F[k] > -Infinity) n++;
  f.region.area = n * cell * cell;
  f.steep = (s0 = 0.8, floor = () => y0, ok = null) => {
    const k = Math.max(1, Math.round(0.16 / cell)),
      d = k * cell,
      lim = Math.tan(Math.min(1.5, s0)) * d * 0.8;
    let A = 0;
    for (let j = 0; j < nz; j += k)
      for (let i = 0; i < nx; i += k) {
        const a = F[j * nx + i];
        for (const [di, dj] of [
          [k, 0],
          [0, k],
        ]) {
          const i2 = i + di,
            j2 = j + dj;
          if (i2 >= nx || j2 >= nz) continue;
          const b = F[j2 * nx + i2];
          if (a === -Infinity && b === -Infinity) continue;
          const x = x0 + (i + di / 2) * cell,
            z = z0 + (j + dj / 2) * cell,
            g = floor(x, z);
          const ha = Math.max(g, a),
            hb = Math.max(g, b),
            dh = Math.abs(ha - hb);
          if (dh > lim && (!ok || ok(x, (ha + hb) / 2, z))) A += dh * d;
        }
      }
    return A;
  };
  f.inset = (x, z, max = 0.5) => {
    for (let d = max / 4; d <= max + 1e-6; d += max / 4)
      for (let i = 0; i < 8; i++) {
        const a = i * 0.7854;
        if (!f.has(x + Math.cos(a) * d, z + Math.sin(a) * d)) return d - max / 8;
      }
    return max;
  };
  f.__surface = true;
  return f;
}

export function faces(parts, sel = parts, o = {}) {
  const L = partsFor(parts, sel, o),
    R = o.in != null ? region(o.in) : null,
    [s0, s1] = o.slope || [0.8, 1.9];
  const c0 = Math.cos(s0),
    c1 = Math.cos(Math.min(Math.PI, s1)),
    T = [],
    A = [];
  let area = 0;
  const face = o.facing ? norm3(o.facing) : null;
  eachTri(L, (ax, ay, az, bx, by, bz, cx, cy, cz, part, VN, vi) => {
    const mx = (ax + bx + cx) / 3,
      my = (ay + by + cy) / 3,
      mz = (az + bz + cz) / 3;
    if (R) {
      const b = R.box,
        e = Math.max(
          Math.abs(ax - bx),
          Math.abs(ax - cx),
          Math.abs(az - bz),
          Math.abs(az - cz),
          Math.abs(ay - by),
          Math.abs(ay - cy),
        );
      if (mx < b[0] - e || mx > b[3] + e || mz < b[2] - e || mz > b[5] + e || my < b[1] - e || my > b[4] + e) return;
    }
    const ux = bx - ax,
      uy = by - ay,
      uz = bz - az,
      vx = cx - ax,
      vy = cy - ay,
      vz = cz - az;
    let nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-10) return;
    nx /= l;
    ny /= l;
    nz /= l;
    if (VN && nx * VN[vi] + ny * VN[vi + 1] + nz * VN[vi + 2] < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    if (face && nx * face[0] + ny * face[1] + nz * face[2] < 0) {
      if (o.flip === false) return;
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    if (ny > c0 || ny < c1) return;
    area += l / 2;
    A.push(area);
    T.push(ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz);
  });
  return {
    area,
    n: A.length,
    parts: L,
    sample(r) {
      if (!A.length) return null;
      const q = r() * area;
      let lo = 0,
        hi = A.length - 1;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (A[m] < q) lo = m + 1;
        else hi = m;
      }
      const t = lo * 12;
      let u = r(),
        v = r();
      if (u + v > 1) {
        u = 1 - u;
        v = 1 - v;
      }
      const p = [0, 1, 2].map((k) => T[t + k] + (T[t + 3 + k] - T[t + k]) * u + (T[t + 6 + k] - T[t + k]) * v);
      return { p, n: [T[t + 9], T[t + 10], T[t + 11]] };
    },
  };
}

export function wallFaces(W, o = {}) {
  let a, b, y0, y1, n;
  if (Array.isArray(W)) {
    a = [W[0], W[1]];
    b = [W[2], W[3]];
    y0 = W[4] ?? 0;
    y1 = W[5] ?? 2;
    n = o.facing || o.normal;
  } else {
    a = W.a.length === 3 ? [W.a[0], W.a[2]] : W.a;
    b = W.b.length === 3 ? [W.b[0], W.b[2]] : W.b;
    [y0, y1] = W.y || [W.a[1] ?? 0, W.b[1] ?? 2];
    n = W.n || W.normal || o.facing || o.normal;
  }
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    L = Math.hypot(dx, dz) || 1;
  let N = [dz / L, 0, -dx / L];
  if (n) {
    const q = norm3(n);
    if (q[0] * N[0] + q[2] * N[2] < 0) N = [-N[0], 0, -N[2]];
  } else {
    const cx = (a[0] + b[0]) / 2,
      cz = (a[1] + b[1]) / 2,
      mx = cz < -9.5 ? -2.5 : 0;
    if ((mx - cx) * N[0] + ((cz < -9.5 ? -18 : 0) - cz) * N[2] < 0) N = [-N[0], 0, -N[2]];
  }
  const lean = W.lean || 0;
  if (lean) N = norm3([N[0] * Math.cos(lean), Math.sin(lean), N[2] * Math.cos(lean)]);
  return {
    area: L * (y1 - y0),
    n: 1,
    sample(r) {
      const u = r(),
        v = r() * (y1 - y0),
        back = Math.tan(lean) * v;
      return { p: [a[0] + dx * u - N[0] * back, y0 + v, a[1] + dz * u - N[2] * back], n: N };
    },
  };
}

export function norm3(v) {
  const a = v.length === 2 ? [v[0], 0, v[1]] : v,
    l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
