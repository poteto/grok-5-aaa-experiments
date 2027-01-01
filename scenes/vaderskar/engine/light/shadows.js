import { norm, cross, dot, add, mul, sub, len } from '../math.js';
import { fromRows, frustumPlanes } from '../util.js';
import { setKind, isSet } from './sets.js';
import { normalizeCamera, makeView as camView } from '../shell/math.js';

export function createShadows(cfg) {
  const shared = { fits: new Map(), world: null, hooked: false, casters: new WeakMap(), gen: 0, stats: {} };
  let cur = build(cfg, shared);
  const S = {
    setSun(sun) {
      cfg = { ...cfg, sun, reuse: cur };
      cur = build(cfg, shared);
      Object.assign(S, cur);
    },
  };
  return Object.assign(S, cur);
}

const LEGACY = [0.0098, 0.031, 0.098, 0.2, 0.55, 1e9];
const legacyIndex = (t) => {
  let i = 0;
  while (i < 4 && t > Math.sqrt(LEGACY[i] * LEGACY[i + 1])) i++;
  return i;
};
const VEG =
  /shrub|bush|juniper|hedge|thicket|sapling|bramble|heather|tree|forest|foliage|crown|pine|spruce|birch|alder|rowan|canopy|willow|scrub/i;
const TURF = /blade|grass|flower|weed|straw|herb|clover|lawn|turf|sward|tuft|litter|moss|lichen/i;

const crownTexel = (t, n) => Math.max(t, n < 60 ? 0 : n < 250 ? 0.03 : n < 600 ? 0.1 : 0.2);

function buildWorld(E, L, bounds, height, maxY, marks) {
  const n = 512,
    sx = (bounds.maxX - bounds.minX) / n,
    sz = (bounds.maxZ - bounds.minZ) / n,
    H = new Float32Array(n * n);
  let top = -10;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const h = height ? height(bounds.minX + (i + 0.5) * sx, bounds.minZ + (j + 0.5) * sz) : 0;
      H[j * n + i] = Number.isFinite(h) ? h : -10;
      if (h > top) top = h;
    }
  const at = (x, z) => {
    const i = Math.floor((x - bounds.minX) / sx),
      j = Math.floor((z - bounds.minZ) / sz);
    return i < 0 || j < 0 || i >= n || j >= n ? -10 : H[j * n + i];
  };
  const objects = [],
    veg = [],
    crowns = [];
  const num = (v, d) => (Number.isFinite(+v) && +v > 0 ? +v : d);
  const B = L?.buildings || [];
  for (const b of B) {
    if (!Number.isFinite(b.x) || !Number.isFinite(b.z)) continue;
    const h = num(b.h, 4),
      y = Number.isFinite(b.y) ? b.y : Math.max(0, at(b.x, b.z));
    const hero = /light|chapel|church|tower/.test(b.kind || '');
    objects.push({
      c: [b.x, y + h / 2, b.z],
      r: Math.max(1.5, Math.hypot(num(b.w, 5), num(b.d, 5)) / 2),
      h: h / 2,
      k: hero ? 8 : 3,
      box: true,
    });
  }
  const st = L?.stage;
  if (st) {
    for (const a of Object.values(st.anchors || {})) {
      if (!a || !Number.isFinite(a.x) || !Number.isFinite(a.z)) continue;
      const tall = a.owner === 'trees',
        h = tall ? 8 : a.owner === 'shrubs' ? 2 : 1;
      objects.push({ c: [a.x, Math.max(0, at(a.x, a.z)) + h / 2, a.z], r: num(a.r, 2), h: h / 2, k: tall ? 1 : 2 });
    }
    for (const s of Object.values(st.shots || {}))
      if (s?.subject && Number.isFinite(s.subject[0]))
        objects.push({ c: Array.from(s.subject), r: 4, h: 2.5, k: 4, box: true });
  }
  if (!B.length) for (const m of marks) objects.push({ c: m, r: 4, h: 2, k: 3, box: true });
  for (const j of L?.jetties || []) {
    if (![j.x0, j.z0, j.x1, j.z1].every(Number.isFinite)) continue;
    const l = Math.hypot(j.x1 - j.x0, j.z1 - j.z0),
      k = Math.max(1, Math.ceil(l / 5));
    for (let i = 0; i <= k; i++)
      objects.push({
        c: [j.x0 + ((j.x1 - j.x0) * i) / k, (j.y ?? 1) - 0.3, j.z0 + ((j.z1 - j.z0) * i) / k],
        r: Math.max(1.5, l / k / 2),
        h: 0.8,
        k: 3,
      });
  }
  for (const p of L?.props || [])
    if (Number.isFinite(p.x) && Number.isFinite(p.z)) {
      const tall = /flag|pole|mast/.test(p.kind || ''),
        h = num(p.h, tall ? 8 : 1.5);
      objects.push({
        c: [p.x, (Number.isFinite(p.y) ? p.y : Math.max(0, at(p.x, p.z))) + h / 2, p.z],
        r: tall ? 1.5 : 1.2,
        h: h / 2,
        k: 2,
      });
    }
  const addVeg = (x, y, z, r, h, k) => {
    if (Number.isFinite(x + y + z)) veg.push({ c: [x, y, z], r: num(r, 1), h: num(h, 1), k });
  };
  for (const g of E?.occluders || []) {
    const list = Array.isArray(g.list) ? g.list : [];
    const owner = (E.parts || []).find((p) => p.name === g.owner),
      trees = (owner?.slot || g.owner) === 'trees';
    for (const o of list) {
      if (o.center) {
        const R = o.radii || [1, 1, 1];
        addVeg(o.center[0], o.center[1], o.center[2], Math.max(R[0], R[2]), R[1], 0.5);
        if (trees && o.shape !== 'box' && Number.isFinite(o.center[0] + o.center[1] + o.center[2]))
          crowns.push(o.center);
      } else if (Number.isFinite(o.x)) {
        const h = num(o.h, 1);
        addVeg(o.x, (Number.isFinite(o.y) ? o.y : at(o.x, o.z)) + h / 2, o.z, num(o.r, 0.8), h / 2, 1.5);
      }
    }
  }
  if (!crowns.length)
    for (const t of L?.trees || [])
      if (Number.isFinite(t.x + t.z)) crowns.push([t.x, (t.y ?? at(t.x, t.z)) + num(t.h, 8) * 0.6, t.z]);
  if (!veg.length) {
    for (const t of L?.trees || []) {
      const h = num(t.h, 8);
      addVeg(t.x, (t.y ?? at(t.x, t.z)) + h * 0.6, t.z, num(t.r, 3), h * 0.4, 0.5);
    }
    for (const t of L?.shrubs || []) {
      const h = num(t.h, 1);
      addVeg(t.x, (t.y ?? at(t.x, t.z)) + h / 2, t.z, num(t.r, 0.8), h / 2, 1.5);
    }
  }
  return { at, fine: height || at, bounds, top: Math.max(top, Math.min(maxY, top + 10)), objects, veg, crowns };
}

function gather(cams, W, { r, u, f }, { nx = 48, ny = 32, grow = 1, maxD = 1400 } = {}) {
  const S = { x: [], y: [], z: [], w: [], px: [], d: [] };
  const B = W.bounds,
    top = W.top + 1,
    cw = 1 / cams.length;
  const push = (x, y, z, d, w, pa) => {
    S.x.push(r[0] * x + r[1] * y + r[2] * z);
    S.y.push(u[0] * x + u[1] * y + u[2] * z);
    S.z.push(f[0] * x + f[1] * y + f[2] * z);
    S.w.push(w);
    S.d.push(d);
    S.px.push(Math.max(d, 1.5) * pa);
  };
  for (const cam of cams) {
    const o = cam.position,
      tx = cam.tanX,
      ty = cam.tanY,
      pa = (2 * ty) / 1080,
      F = cam.fwd,
      Rt = cam.right,
      U = cam.up;
    let land = 0;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const jx = (((i * 7 + j * 13) % 5) / 5 - 0.4) * 0.8,
          jy = (((i * 11 + j * 3) % 5) / 5 - 0.4) * 0.8;
        const sa = ((i + 0.5 + jx) / nx) * 2 - 1,
          sb = ((j + 0.5 + jy) / ny) * 2 - 1,
          a = sa * tx * grow,
          b = sb * ty * grow;
        let dx = F[0] + Rt[0] * a + U[0] * b,
          dy = F[1] + Rt[1] * a + U[1] * b,
          dz = F[2] + Rt[2] * a + U[2] * b;
        const l = Math.hypot(dx, dy, dz);
        dx /= l;
        dy /= l;
        dz /= l;
        let t0 = 0.3,
          t1 = 6000;
        for (const [oo, dd, lo, hi] of [
          [o[0], dx, B.minX, B.maxX],
          [o[2], dz, B.minZ, B.maxZ],
          [o[1], dy, -1, top],
        ]) {
          if (Math.abs(dd) < 1e-9) {
            if (oo < lo || oo > hi) t1 = -1;
            continue;
          }
          let p = (lo - oo) / dd,
            q = (hi - oo) / dd;
          if (p > q) [p, q] = [q, p];
          t0 = Math.max(t0, p);
          t1 = Math.min(t1, q);
        }
        if (t1 < t0) continue;
        t1 = Math.min(t1, t0 + maxD);
        let t = t0,
          prev = t0;
        while (t <= t1) {
          const x = o[0] + dx * t,
            y = o[1] + dy * t,
            z = o[2] + dz * t,
            h = W.at(x, z),
            g = Math.max(h, 0);
          if (y <= g) {
            let lo = prev,
              hi = t;
            for (let k = 0; k < 6; k++) {
              const m = (lo + hi) / 2;
              if (o[1] + dy * m <= Math.max(W.at(o[0] + dx * m, o[2] + dz * m), 0)) hi = m;
              else lo = m;
            }
            const X = o[0] + dx * hi,
              Z = o[2] + dz * hi,
              H = W.at(X, Z),
              d = hi / l;
            const focus = 1.25 - 0.4 * Math.min(1, sa * sa * 0.6 + sb * sb * 0.4);
            if (H > -0.4) {
              push(X, Math.max(H, 0) + 0.25, Z, d, cw * focus, pa);
              land++;
            } else if (H > -3) push(X, 0, Z, d, cw * 0.2, pa);
            break;
          }
          prev = t;
          t += Math.max(0.3, Math.min((y - g) * 0.7, 3 + t * 0.015), t * 0.003);
        }
      }
    const place = (ob, cap) => {
      const vx = ob.c[0] - o[0],
        vy = ob.c[1] - o[1],
        vz = ob.c[2] - o[2];
      const d = vx * F[0] + vy * F[1] + vz * F[2];
      if (d < 0.5 || d > maxD + 1500) return 0;
      const sx = (vx * Rt[0] + vy * Rt[1] + vz * Rt[2]) / (d * tx),
        sy = (vx * U[0] + vy * U[1] + vz * U[2]) / (d * ty);
      const ex = ob.r / (d * tx),
        ey = Math.max(ob.h, ob.r * Math.abs(F[1])) / (d * ty);
      if (Math.abs(sx) > grow + ex || Math.abs(sy) > grow + ey) return 0;
      const wx = Math.min(sx + ex, grow) - Math.max(sx - ex, -grow),
        wy = Math.min(sy + ey, grow) - Math.max(sy - ey, -grow);
      return Math.min((wx * wy * nx * ny) / 4, cap);
    };
    for (const ob of W.objects) {
      const area = place(ob, nx * ny * 0.2);
      if (area < 0.01) continue;
      const d = dot(sub(ob.c, o), F),
        w = cw * ob.k * area;
      if (ob.box)
        for (let k = 0; k < 9; k++) {
          const q = ob.r * 0.65;
          if (k === 8) push(ob.c[0], ob.c[1], ob.c[2], d, w / 9, pa);
          else
            push(
              ob.c[0] + (k & 1 ? q : -q),
              ob.c[1] + (k & 2 ? ob.h : -ob.h),
              ob.c[2] + (k & 4 ? q : -q),
              d,
              w / 9,
              pa,
            );
        }
      else push(ob.c[0], ob.c[1], ob.c[2], d, w, pa);
    }
    const seen = [];
    let sum = 0;
    const step = W.veg.length > 3000 ? 2 : 1;
    for (let i = 0; i < W.veg.length; i += step) {
      const ob = W.veg[i],
        area = place(ob, nx * ny * 0.05);
      if (area < 0.02) continue;
      const w = area * ob.k * step;
      seen.push(ob, w);
      sum += w;
    }
    const norm_ = Math.min(1, (Math.max(land, nx * ny * 0.15) * 0.6) / Math.max(sum, 1e-6));
    const thin = Math.max(1, Math.floor(seen.length / 2 / 500));
    for (let i = 0; i < seen.length; i += 2 * thin) {
      const ob = seen[i];
      push(ob.c[0], ob.c[1], ob.c[2], dot(sub(ob.c, o), F), cw * seen[i + 1] * norm_ * thin, pa);
    }
  }
  return S;
}

function costOf(c) {
  return c > 0 ? c * (1 + 0.15 * c) : 0.12 * Math.max(c, -2);
}

const GN = 16;
class Savings {
  constructor(X, Y, Q, W, x0, y0, x1, y1) {
    const n = X.length;
    this.X = X;
    this.Y = Y;
    this.Q = Q;
    this.W = W;
    this.x = new Float64Array(n);
    this.y = new Float64Array(n);
    this.g = new Float64Array(n);
    this.n = 0;
    this.x0 = x0;
    this.y0 = y0;
    this.kx = GN / Math.max(x1 - x0, 1e-6);
    this.ky = GN / Math.max(y1 - y0, 1e-6);
    this.sum = new Float64Array((GN + 1) * (GN + 1));
    this.cell = new Int32Array(n);
    for (let i = 0; i < n; i++) this.cell[i] = (this.cy(Y[i]) + 1) * (GN + 1) + this.cx(X[i]) + 1;
    this.bounded = W.every((w) => w >= 0);
  }
  fill(l, ref) {
    const X = this.X,
      Y = this.Y,
      Q = this.Q,
      W = this.W,
      sx = this.x,
      sy = this.y,
      sg = this.g,
      S = this.sum,
      C = this.cell,
      P = GN + 1;
    let m = 0;
    S.fill(0);
    for (let i = 0; i < X.length; i++) {
      const c = costOf(l + Q[i]);
      if (c < ref[i]) {
        const g = (ref[i] - c) * W[i];
        if (g === 0) continue;
        sx[m] = X[i];
        sy[m] = Y[i];
        sg[m++] = g;
        S[C[i]] += g;
      }
    }
    for (let j = 1; j <= GN; j++)
      for (let i = 1; i <= GN; i++) {
        const k = j * P + i;
        S[k] += S[k - 1] + S[k - P] - S[k - P - 1];
      }
    this.n = m;
  }
  cx(x) {
    const i = Math.floor((x - this.x0) * this.kx);
    return i < 0 ? 0 : i >= GN ? GN - 1 : i;
  }
  cy(y) {
    const j = Math.floor((y - this.y0) * this.ky);
    return j < 0 ? 0 : j >= GN ? GN - 1 : j;
  }
  most(cx, cy, e) {
    const S = this.sum,
      P = GN + 1,
      a = this.cx(cx - e - 1e-6),
      b = this.cx(cx + e + 1e-6) + 1,
      c = this.cy(cy - e - 1e-6) * P,
      d = (this.cy(cy + e + 1e-6) + 1) * P;
    return (S[d + b] - S[c + b] - S[d + a] + S[c + a]) * 1.000001 + S[P * P - 1] * 1e-9;
  }
  gain(cx, cy, e, beat) {
    if (this.bounded && this.most(cx, cy, e) < beat) return -Infinity;
    const sx = this.x,
      sy = this.y,
      sg = this.g,
      n = this.n;
    let g = 0;
    for (let i = 0; i < n; i++) {
      const dx = sx[i] - cx;
      if (dx > e || dx < -e) continue;
      const dy = sy[i] - cy;
      if (dy > e || dy < -e) continue;
      g += sg[i];
    }
    return g;
  }
}
function gainOf(n, X, Y, Q, W, ref, l, cx, cy, e) {
  let g = 0;
  for (let i = 0; i < n; i++) {
    const dx = X[i] - cx;
    if (dx > e || dx < -e) continue;
    const dy = Y[i] - cy;
    if (dy > e || dy < -e) continue;
    const c = costOf(l + Q[i]);
    if (c < ref[i]) g += (ref[i] - c) * W[i];
  }
  return g;
}

function fitMaps(
  S,
  K,
  size,
  fallback,
  { target = 0.5, floor = 0.004, maxR = 450, use = 0.93, pad = 0.6, budget = 2000 } = {},
) {
  let n = S.x.length;
  if (!n) return [];
  let idx = [];
  if (n > budget) {
    const mean = S.w.reduce((a, b) => a + b, 0) / n,
      stride = n / budget;
    for (let i = 0; i < n; i++)
      if (S.w[i] > mean * 4 || Math.floor((i + 1) / stride) > Math.floor(i / stride)) idx.push(i);
  } else idx = [...Array(n).keys()];
  n = idx.length;
  const X = new Float64Array(n),
    Y = new Float64Array(n),
    Z = new Float64Array(n),
    W = new Float64Array(n),
    Q = new Float64Array(n),
    D = new Float64Array(n);
  let x0 = 1e9,
    x1 = -1e9,
    y0 = 1e9,
    y1 = -1e9,
    total = 0;
  idx.forEach((s, i) => {
    X[i] = S.x[s];
    Y[i] = S.y[s];
    Z[i] = S.z[s];
    W[i] = S.w[s];
    D[i] = S.d[s];
    total += W[i];
    Q[i] = -Math.log2(Math.max(S.px[s] * target, floor));
    x0 = Math.min(x0, X[i]);
    x1 = Math.max(x1, X[i]);
    y0 = Math.min(y0, Y[i]);
    y1 = Math.max(y1, Y[i]);
  });
  const minR = (floor * size) / 2;
  const lt = (R) => Math.log2((2 * R) / size);
  const cost = (l, i) => costOf(l + Q[i]);
  const lf = Math.log2(fallback);
  const base = new Float64Array(n);
  for (let i = 0; i < n; i++) base[i] = cost(lf, i);
  const inside = (m, i) => Math.abs(X[i] - m.cx) < m.R * use && Math.abs(Y[i] - m.cy) < m.R * use;
  const tmp = new Float64Array(n);
  const evalSet = (maps, out = tmp) => {
    let tot = 0;
    out.set(base);
    for (const m of maps) {
      const l = lt(m.R),
        e = m.R * use,
        cx = m.cx,
        cy = m.cy;
      for (let i = 0; i < n; i++)
        if (Math.abs(X[i] - cx) < e && Math.abs(Y[i] - cy) < e) {
          const q = costOf(l + Q[i]);
          if (q < out[i]) out[i] = q;
        }
    }
    for (let i = 0; i < n; i++) tot += out[i] * W[i];
    return tot;
  };
  const bbox = (list) => {
    let a = 1e9,
      b = -1e9,
      c = 1e9,
      d = -1e9;
    for (const i of list) {
      if (X[i] < a) a = X[i];
      if (X[i] > b) b = X[i];
      if (Y[i] < c) c = Y[i];
      if (Y[i] > d) d = Y[i];
    }
    return { cx: (a + b) / 2, cy: (c + d) / 2, R: Math.max(minR, (Math.max(b - a, d - c) / 2 + pad) / use) };
  };
  const all = [...Array(n).keys()],
    whole = bbox(all);
  const rMax = Math.max(minR, Math.min(maxR, whole.R, (fallback * size) / 2 / 1.4));
  const gain = (m, ref) => gainOf(n, X, Y, Q, W, ref, lt(m.R), m.cx, m.cy, m.R * use);
  const SV = new Savings(X, Y, Q, W, x0, y0, x1, y1);
  const radii = [];
  for (let R = rMax; R >= minR * 0.99; R /= 1.3) radii.push(R);
  const order = all.slice().sort((a, b) => D[a] - D[b]);
  const MOVES = [
    [0, 0],
    [0.2, 0],
    [-0.2, 0],
    [0, 0.2],
    [0, -0.2],
    [0.1, 0.1],
    [-0.1, -0.1],
    [0.1, -0.1],
    [-0.1, 0.1],
  ];
  const refine = (m, ref) => {
    let best = { ...m },
      bg = gain(best, ref);
    for (let it = 0; it < 3; it++) {
      const from = best;
      for (const s of [0.88, 1, 1.12]) {
        const R = Math.min(rMax, Math.max(minR, from.R * s));
        SV.fill(lt(R), ref);
        for (const [ox, oy] of MOVES) {
          if (s === 1 && !ox && !oy) continue;
          const cx = from.cx + ox * from.R,
            cy = from.cy + oy * from.R;
          const g = SV.gain(cx, cy, R * use, bg * 1.003);
          if (g > bg * 1.003) {
            bg = g;
            best = { cx, cy, R };
          }
        }
      }
      if (best === from) break;
    }
    const l = lt(best.R),
      served = all.filter((i) => inside(best, i) && cost(l, i) < ref[i]);
    if (served.length) {
      const b = bbox(served);
      if (b.R < best.R) best = b;
    }
    return best;
  };
  const cur = new Float64Array(n),
    key = new Float64Array(n),
    top = new Int32Array(240);
  const heaviest = (count) => {
    let m = 0;
    for (let i = 0; i < n; i++) {
      const v = (key[i] = W[i] * (cur[i] + 0.3));
      if (m === count && !(v > key[top[m - 1]])) continue;
      let q = m < count ? m++ : m - 1;
      while (q > 0 && v > key[top[q - 1]]) {
        top[q] = top[q - 1];
        q--;
      }
      top[q] = i;
    }
    return top;
  };
  const greedy = (seed) => {
    const maps = seed.map((m) => ({ ...m }));
    evalSet(maps, cur);
    while (maps.length < K) {
      let best = null,
        bg = total * 0.004;
      const cs = [],
        M = 24;
      for (let k = 0; k < M; k++) cs.push(order[Math.floor(((k + 0.5) / M) * n)]);
      const heavy = heaviest(Math.min(n, 240));
      for (let k = 0; k < Math.min(n, 240); k += 12) cs.push(heavy[k]);
      for (const R of radii) {
        SV.fill(lt(R), cur);
        if (SV.bounded && SV.most(whole.cx, whole.cy, 1e12) < bg) continue;
        const offer = (cx, cy) => {
          const g = SV.gain(cx, cy, R * use, bg);
          if (g > bg) {
            bg = g;
            best = { cx, cy, R };
          }
        };
        for (const i of cs) offer(X[i], Y[i]);
        offer(whole.cx, whole.cy);
        if (R < whole.R * 0.8)
          for (const sx of [-1, 0, 1])
            for (const sy of [-1, 0, 1])
              if (sx || sy)
                offer(
                  whole.cx + sx * Math.max(0, (x1 - x0) / 2 - R * use),
                  whole.cy + sy * Math.max(0, (y1 - y0) / 2 - R * use),
                );
      }
      if (!best) break;
      maps.push(refine(best, cur));
      evalSet(maps, cur);
    }
    return maps;
  };
  const polish = (maps) => {
    maps = maps.map((m) => ({ ...m }));
    for (let it = 0; it < 2; it++)
      for (let k = 0; k < maps.length; k++) {
        evalSet(
          maps.filter((_, j) => j !== k),
          cur,
        );
        maps[k] = refine(maps[k], cur);
      }
    return maps;
  };
  const bands = () => {
    const NB = Math.min(36, n),
      cuts = [0];
    let acc = 0,
      k = 0;
    for (let b = 1; b < NB; b++) {
      while (k < n && acc < (total * b) / NB) acc += W[order[k++]];
      if (k > cuts[cuts.length - 1] && k < n) cuts.push(k);
    }
    cuts.push(n);
    const nb = cuts.length - 1,
      seg = [],
      OQ = Float64Array.from(order, (i) => Q[i]),
      OW = Float64Array.from(order, (i) => W[i]);
    for (let a = 0; a < nb; a++) {
      seg.push([]);
      let A = 1e9,
        Bx = -1e9,
        C = 1e9,
        Dd = -1e9;
      for (let b = a; b < nb; b++) {
        for (let q = cuts[b]; q < cuts[b + 1]; q++) {
          const i = order[q];
          A = Math.min(A, X[i]);
          Bx = Math.max(Bx, X[i]);
          C = Math.min(C, Y[i]);
          Dd = Math.max(Dd, Y[i]);
        }
        const m = { cx: (A + Bx) / 2, cy: (C + Dd) / 2, R: Math.max(minR, (Math.max(Bx - A, Dd - C) / 2 + pad) / use) };
        let c = 0;
        const l = Math.min(lf, lt(m.R));
        for (let q = cuts[a], e = cuts[b + 1]; q < e; q++) c += costOf(l + OQ[q]) * OW[q];
        seg[a].push({ m, c });
      }
    }
    const tail = new Float64Array(nb + 1);
    for (let b = nb - 1; b >= 0; b--) {
      tail[b] = tail[b + 1];
      for (let q = cuts[b]; q < cuts[b + 1]; q++) tail[b] += base[order[q]] * W[order[q]];
    }
    const dp = [new Float64Array(nb + 1).fill(1e18)],
      from = [[]];
    dp[0][0] = 0;
    let best = tail[0],
      bk = 0,
      bb = 0;
    for (let k = 1; k <= K; k++) {
      dp.push(new Float64Array(nb + 1).fill(1e18));
      from.push([]);
      for (let b = k; b <= nb; b++) {
        for (let a = k - 1; a < b; a++) {
          const v = dp[k - 1][a] + seg[a][b - 1 - a].c;
          if (v < dp[k][b]) {
            dp[k][b] = v;
            from[k][b] = a;
          }
        }
        if (dp[k][b] + tail[b] < best) {
          best = dp[k][b] + tail[b];
          bk = k;
          bb = b;
        }
      }
    }
    const maps = [];
    for (let k = bk, b = bb; k > 0; k--) {
      const a = from[k][b],
        m = seg[a][b - 1 - a].m;
      if (m.R <= rMax) maps.push(m);
      b = a;
    }
    return maps;
  };
  const tiles = () => {
    const w = x1 - x0 || 1,
      h = y1 - y0 || 1;
    let best = null,
      bc = 1e18;
    for (const [gx, gy] of [
      [2, 2],
      [2, 1],
      [1, 2],
      [3, 1],
      [1, 3],
      [3, 2],
      [2, 3],
    ]) {
      if (gx * gy > K) continue;
      const cells = Array.from({ length: gx * gy }, () => []);
      for (const q of all)
        cells[
          Math.min(gx - 1, Math.floor(((X[q] - x0) / w) * gx)) +
            gx * Math.min(gy - 1, Math.floor(((Y[q] - y0) / h) * gy))
        ].push(q);
      const maps = cells.filter((c) => c.length).map(bbox);
      if (maps.some((m) => m.R > rMax)) continue;
      const c = evalSet(maps);
      if (c < bc) {
        bc = c;
        best = maps;
      }
    }
    return best;
  };
  const tries = [greedy([]), greedy(bands())],
    T = tiles();
  if (T) tries.push(greedy(T));
  let best = [],
    bc = evalSet([]);
  const done = new Map();
  for (const t of tries) {
    const id = t.map((m) => `${m.cx},${m.cy},${m.R}`).join();
    let d = done.get(id);
    if (!d) {
      const p = polish(t);
      done.set(id, (d = { p, c: evalSet(p) }));
    }
    if (d.c < bc) {
      bc = d.c;
      best = d.p;
    }
  }
  for (let k = best.length - 1; k >= 0; k--) {
    const rest = best.filter((_, j) => j !== k),
      c = evalSet(rest);
    if (c <= bc + total * 0.002) {
      best = rest;
      bc = c;
    }
  }
  best.sort((a, b) => a.R - b.R);
  for (const m of best) {
    let s = 0,
      w = 0,
      d = 0,
      px = 0;
    for (let i = 0; i < n; i++)
      if (inside(m, i)) {
        s += Z[i] * W[i];
        d += D[i] * W[i];
        px += S.px[idx[i]] * W[i];
        w += W[i];
      }
    m.cz = w ? s / w : 0;
    m.d = w ? d / w : 50;
    m.px = w ? px / w : 0.05;
  }
  return best;
}

function classify(d, E) {
  const slot = d.slot || E.parts?.find((p) => p.name === d.owner)?.slot || d.owner || '';
  const label =
    String(d.name || d.label || '')
      .split('/')
      .slice(1)
      .join('/') || String(d.label || '');
  let kind = 'other';
  if (isSet(d.owner)) {
    const k = d.contactClass || setKind(d.owner, label);
    return { slot, label, set: true, kind: k === 'shrub' || k === 'tree' ? 'veg' : k === 'turf' ? 'turf' : 'solid' };
  }
  if (d.contactClass === 'shrub' || d.contactClass === 'tree') kind = 'veg';
  else if (slot === 'trees') kind = 'veg';
  else if (slot === 'buildings') kind = 'solid';
  else if (VEG.test(label) || VEG.test(slot)) kind = 'veg';
  else if (slot === 'grass') kind = d.contactClass === 'turf' || TURF.test(label) ? 'turf' : 'veg';
  else if (slot === 'terrain') kind = /terrain-shadow|ground/.test(label) ? 'ground' : 'scatter';
  return { slot, label, kind };
}

function hookCasters(E, shared) {
  if (shared.hooked || !E?.drawList || !E.cullFor) return;
  shared.hooked = true;
  const drawList = E.drawList,
    cullFor = E.cullFor;
  const allowed = (d, v) => {
    const C = shared.casters.get(d);
    if (!C) return true;
    const c = v.vkMap;
    if (!c) return true;
    if (v.vkDyn) return d.shadow === 'dynamic' && (C.max === undefined || C.max >= 0);
    if (d.shadow === 'dynamic' && c.live) return false;
    if (C.max === undefined) return true;
    if (C.set && C.max >= 0 && !c.fixed && (C.kind !== 'turf' || c.texel <= 0.06)) return true;
    if (C.kind === 'veg') return true;
    if (C.max < 0) return false;
    if (c.fixed) return C.max >= 3 || (C.kind === 'solid' && C.max >= 2);
    const lim = LEGACY[Math.min(5, Math.floor(C.max))];
    if (C.kind === 'scatter') return c.texel <= lim * 1.3 || (c.i <= C.max && c.texel <= lim * 3);
    if (C.kind === 'turf') return c.texel <= Math.max(lim, 0.04) * 1.3 || c.i <= C.max;
    return c.i <= C.max || c.texel <= lim * 2.5 || C.max >= 2;
  };
  shared.allowed = allowed;
  const describe = (d, v) => {
    const C = shared.casters.get(d),
      c = v.vkMap;
    if (!C || !c) return v;
    if (C.view?.src === v) return C.view.v;
    const out = {
      ...v,
      biased: null,
      mapTexel: c.texel,
      mapRadius: c.R,
      fitted: !c.fixed,
      keepCasters: !c.fixed || C.kind === 'veg',
      legacyIndex: legacyIndex(c.texel),
    };
    if (!c.fixed) {
      out.fixed = false;
      out.index = Math.min(c.i, legacyIndex(c.texel));
      if (C.kind === 'solid')
        out.texel =
          c.texel < 0.05
            ? Math.min(c.texel, 0.019)
            : c.texel < 0.16
              ? Math.min(c.texel, 0.059)
              : Math.min(c.texel, 0.19);
      else if (C.kind === 'veg') {
        const t = c.texel;
        if (C.slot === 'trees') out.texel = C.mass ? crownTexel(t, c.crowns || 0) : t;
        else out.texel = t * 0.6;
      } else out.texel = c.texel * 0.7;
      out.lodScale = (v.lodScale || 1) * 0.6;
    } else if (C.kind === 'veg' && C.slot === 'trees') out.texel = Math.max(c.texel, 0.16);
    C.view = { src: v, v: out };
    return out;
  };
  shared.prepare = (d, C) => {
    const own = d.beforeView;
    if (C.slot !== 'trees' || typeof own !== 'function' || C.prep) return;
    C.mass = true;
    C.prep = d.beforeView = function (enc, v, F) {
      return own.call(this, enc, v?.vkMap ? describe(d, v) : v, F);
    };
  };
  shared.prepareAll = (enc, v, items) => {
    for (const d of items) if (d.beforeView) E.beforeView(enc, shared.casters.get(d)?.prep ? v : describe(d, v), [d]);
  };
  E.drawList = (rp, v, items, kind) => {
    if (kind !== 'depth' || !v.vkMap) return drawList(rp, v, items, kind);
    const c = v.vkMap;
    for (const d of items) {
      if (!allowed(d, v)) continue;
      const C = shared.casters.get(d),
        dv = describe(d, v);
      if (C && C.tiled && !c.fixed) {
        const want = c.texel < 0.012 ? 19 : c.texel < 0.07 ? 59 : 0;
        if (want && c.R > want) {
          const k = Math.ceil(c.R / (want + 4)),
            half = c.R / k,
            R = Math.max(0.5, Math.min(want, half - 4 + 0.01));
          if (k <= 6 && R + 4 >= half) {
            for (let i = 0; i < k; i++)
              for (let j = 0; j < k; j++) {
                const ox = -c.R + half * (2 * i + 1),
                  oy = -c.R + half * (2 * j + 1);
                drawList(
                  rp,
                  { ...dv, radius: R, center: add(add(v.center, mul(v.right, ox)), mul(v.up, oy)) },
                  [d],
                  kind,
                );
              }
            continue;
          }
        }
      }
      drawList(rp, dv, [d], kind);
    }
  };
  E.cullFor = (enc, vs, filter = () => true) => {
    if (!vs.some((v) => v.vkMap)) return cullFor(enc, vs, filter);
    if (E.F?.main && !E.F.bake) E.shadows.enc = enc;
    for (const v of vs) {
      const c = v.vkMap;
      if (!c) {
        cullFor(enc, [v], filter);
        continue;
      }
      const groups = { keep: new Set(), near: new Set(), rest: new Set() };
      for (const s of E.culler.sets) {
        if (!filter(s)) continue;
        const d = shared.bySet.get(s),
          C = d && shared.casters.get(d);
        if (d && !allowed(d, v)) continue;
        const o = s.o || {};
        if (!c.fixed && (C?.kind === 'veg' || C?.kind === 'solid' || (!C && VEG.test(s.owner || ''))))
          groups.keep.add(s);
        else if (!c.fixed && o.shadowDistance !== undefined) groups.near.add(s);
        else groups.rest.add(s);
      }
      if (groups.rest.size) cullFor(enc, [v], (s) => groups.rest.has(s));
      if (groups.near.size)
        cullFor(enc, [{ ...v, lodScale: ((v.lodScale || 1) / 1.5) * 0.8 }], (s) => groups.near.has(s));
      if (groups.keep.size) {
        const saved = [];
        for (const s of groups.keep) {
          const o = s.o;
          saved.push([s, o]);
          s.o = { ...o, maxDistance: undefined, shadowDistance: undefined, minDistance: undefined };
        }
        try {
          cullFor(enc, [{ ...v, lodEye: v.lodEye, lodScale: (v.lodScale || 1) * 0.5 }], (s) => groups.keep.has(s));
        } finally {
          for (const [s, o] of saved) s.o = o;
        }
      }
    }
  };
  shared.bySet = new Map();
}

function scanCasters(E, shared) {
  if (!shared.hooked) return false;
  let dyn = false;
  for (const d of E.draws) {
    if (!d.shadowPipeline || d.pass !== 'opaque') continue;
    let C = shared.casters.get(d);
    if (!C) {
      C = classify(d, E);
      C.max = d.maxCascade;
      C.tiled =
        !!d.shim &&
        C.kind === 'veg' &&
        !!d.drawShadow &&
        /^shrubs?$/i.test(C.label) &&
        /shPlace|ShSO/.test(d.code || '');
      shared.casters.set(d, C);
      if (d.cullSet) shared.bySet.set(d.cullSet, d);
    } else if (d.maxCascade !== undefined) C.max = d.maxCascade;
    shared.prepare(d, C);
    d.maxCascade = undefined;
    if (d.shadow === 'dynamic' && d.enabled !== false && !E.disabled.has(d.owner)) dyn = true;
  }
  return dyn;
}

function build(
  {
    E,
    layout,
    device,
    sun,
    reuse,
    bounds,
    minY,
    maxY,
    size = 4096,
    fitted = 4,
    land = null,
    height = null,
    marks = [],
    target = 0.5,
    floor = 0.004,
    dynamicSize = 2048,
    bias,
    slopeBias,
  },
  shared,
) {
  const L = layout || E?.layout;
  size = Math.min(size, device.limits?.maxTextureDimension2D || 8192);
  const K = Math.max(1, Math.min(5, fitted));
  const f = mul(norm(sun), -1);
  const r = norm(cross(f, Math.abs(f[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0])),
    u = cross(r, f);
  const y0 = Math.max(minY, -5) - 2,
    y1 = maxY + 40;
  const extent = (b, a0 = y0, a1 = y1) => {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const x of [b.minX, b.maxX])
      for (const y of [a0, a1])
        for (const z of [b.minZ, b.maxZ])
          [r, u, f].forEach((a, k) => {
            const d = dot(a, [x, y, z]);
            lo[k] = Math.min(lo[k], d);
            hi[k] = Math.max(hi[k], d);
          });
    return {
      lo,
      hi,
      cx: (lo[0] + hi[0]) / 2,
      cy: (lo[1] + hi[1]) / 2,
      R: Math.max(hi[0] - lo[0], hi[1] - lo[1]) / 2 + 4,
      c: [(b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2],
    };
  };
  const W = extent(bounds),
    A = land ? extent(land) : W;
  const zNear = W.lo[2] - 10,
    range = W.hi[2] - W.lo[2] + 20;
  const n = K + 1,
    sunKey = f.map((v) => v.toFixed(4)).join();
  const usage =
    GPUTextureUsage.RENDER_ATTACHMENT |
    GPUTextureUsage.TEXTURE_BINDING |
    GPUTextureUsage.COPY_SRC |
    GPUTextureUsage.COPY_DST;
  const tex = reuse
    ? reuse.tex
    : device.createTexture({ label: 'shadows', size: [size, size, n], format: 'depth32float', usage });
  const dynTex = reuse
    ? reuse.dyn.tex
    : device.createTexture({
        label: 'shadows.dynamic',
        size: [dynamicSize, dynamicSize, 1],
        format: 'depth32float',
        usage,
      });
  const layer = (t, i) => t.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 });
  const cascades = Array.from({ length: n }, (_, i) => {
    const fx = i === K,
      R = fx ? A.R : 10 * 3 ** i;
    return {
      i,
      R,
      e: fx ? A : undefined,
      fixed: fx,
      texel: (2 * R) / size,
      range,
      key: '',
      dirty: true,
      live: reuse ? reuse.cascades[i].live : layer(tex, i),
      stat: null,
      hadDynamic: false,
      view: null,
      enabled: fx,
      at: [0, 0],
      gen: 0,
      dyn: false,
    };
  });
  const dyn = {
    tex: dynTex,
    size: dynamicSize,
    layer: reuse ? reuse.dyn.layer : layer(dynTex, 0),
    array: reuse ? reuse.dyn.array : dynTex.createView({ dimension: '2d-array' }),
    on: false,
    view: null,
    R: 20,
    at: [0, 0],
    texel: 0.02,
    mask: 0,
  };
  const makeView = (c, cx, cy, cz, res = size) => {
    const R = c.R;
    const X = [...mul(r, 1 / R), -cx / R],
      Y = [...mul(u, 1 / R), -cy / R],
      Z = [...mul(f, -1 / range), 1 + zNear / range];
    const vp = fromRows(X, Y, Z, [0, 0, 0, 1]);
    const axis = add(mul(r, cx), mul(u, cy)),
      center = add(axis, mul(f, cz));
    const map = { i: c.i, R, texel: (2 * R) / res, fixed: !!c.fixed, live: !!c.dyn, crowns: c.crowns || 0 };
    return {
      kind: 'shadow',
      index: c.i,
      fixed: !!c.fixed,
      viewProj: vp,
      planes: frustumPlanes(vp, true),
      camPos: add(axis, mul(f, zNear)),
      fwd: f,
      right: r,
      up: u,
      texel: map.texel,
      radius: R,
      center,
      width: res,
      height: res,
      ortho: true,
      vkMap: map,
    };
  };
  const world = () => (shared.world ||= buildWorld(E, L, bounds, height, maxY, marks));
  const basis = { r, u, f, zNear, range };
  const fallback = (2 * A.R) / size;
  const toCam = (c, aspect) => {
    const k = normalizeCamera(c, 'deg');
    return k && camView(k, 1080 * aspect, 1080);
  };
  function fitFor(key, cams, loose) {
    const id = sunKey + '|' + key;
    let fit = shared.fits.get(id);
    if (fit) return fit;
    const t0 = performance.now();
    const many = cams.length > 1;
    const S = gather(
      cams,
      world(),
      basis,
      many ? { nx: 36, ny: 22, grow: 1.04 } : { nx: 60, ny: 40, grow: loose ? 1.35 : 1.03 },
    );
    const maps = fitMaps(S, K, size, fallback, {
      target: loose ? target * 1.4 : target,
      floor,
      pad: loose ? 2 : 0.6,
      budget: loose ? 1200 : 2000,
    });
    if (loose)
      for (const m of maps) {
        m.R = 2 ** (Math.ceil(Math.log2(m.R) * 4) / 4);
        const st = m.R / 8;
        m.cx = Math.round(m.cx / st) * st;
        m.cy = Math.round(m.cy / st) * st;
      }
    const crowns = world().crowns;
    for (const m of maps) {
      let k = 0;
      const e = m.R + 5;
      for (const p of crowns)
        if (
          Math.abs(r[0] * p[0] + r[1] * p[1] + r[2] * p[2] - m.cx) < e &&
          Math.abs(u[0] * p[0] + u[1] * p[1] + u[2] * p[2] - m.cy) < e
        )
          k++;
      m.crowns = k;
    }
    let dm = null,
      mask = 0;
    if (maps.length) {
      let a = 1e9,
        b = -1e9,
        c = 1e9,
        d = -1e9,
        z = 0;
      const cap = Math.max(maps[0].R * 1.01, Math.min(140, Math.max(40, maps[0].R * 4)));
      for (let i = 0; i < maps.length; i++) {
        const m = maps[i],
          A0 = Math.min(a, m.cx - m.R),
          B0 = Math.max(b, m.cx + m.R),
          C0 = Math.min(c, m.cy - m.R),
          D0 = Math.max(d, m.cy + m.R);
        if (Math.max(B0 - A0, D0 - C0) / 2 > cap) break;
        a = A0;
        b = B0;
        c = C0;
        d = D0;
        z += m.cz;
        mask |= 1 << i;
      }
      const cnt = maps.filter((_, i) => mask & (1 << i)).length;
      dm = { cx: (a + b) / 2, cy: (c + d) / 2, R: Math.max(b - a, d - c) / 2, cz: z / cnt };
    }
    let ds = 0,
      ws = 0;
    for (let i = 0; i < S.d.length; i++) {
      ds += S.d[i] * S.w[i];
      ws += S.w[i];
    }
    fit = { maps, dm, mask, dist: ws ? ds / ws : 50, ms: performance.now() - t0 };
    if (shared.fits.size > 64) shared.fits.delete(shared.fits.keys().next().value);
    shared.fits.set(id, fit);
    shared.stats.fitMs = (shared.stats.fitMs || 0) + fit.ms;
    shared.stats.fits = (shared.stats.fits || 0) + 1;
    return fit;
  }
  const shotFit = (shot, aspect) => {
    const key = `shot${shot.index}:${aspect.toFixed(2)}`;
    const hit = shared.fits.get(sunKey + '|' + key);
    if (hit) return hit;
    const cams = [],
      N = 6;
    for (let i = 0; i < N; i++) {
      const c = toCam(L.flight(shot.t0 + (shot.t1 - shot.t0) * Math.min(i / (N - 1), 0.9995)), aspect);
      if (c) cams.push(c);
    }
    return fitFor(key, cams, false);
  };
  const camKey = (c) =>
    [
      ...c.position.map((v) => v.toFixed(2)),
      ...c.fwd.map((v) => v.toFixed(4)),
      c.tanY.toFixed(4),
      c.tanX.toFixed(3),
      c.up.map((v) => v.toFixed(2)),
    ].join();
  let held = null;
  const same = (a, b) =>
    len(sub(a.position, b.position)) < 1e-3 &&
    dot(a.fwd, b.fwd) > 0.999999 &&
    Math.abs(a.tanY - b.tanY) < 1e-5 &&
    Math.abs(a.tanX - b.tanX) < 1e-4;
  const snap = (c) => ({
    position: Array.from(c.position),
    fwd: Array.from(c.fwd),
    up: Array.from(c.up),
    right: Array.from(c.right),
    tanX: c.tanX || c.tanY * 1.78,
    tanY: c.tanY || 0.47,
  });
  function choose(cam, F) {
    const c = snap(cam),
      aspect = c.tanX / c.tanY;
    let shot = F?.shot || null;
    if (!shot && F && L?.shotAt && E?.look?.holdLod !== false) {
      const p = toCam(L.flight(F.t), aspect);
      if (
        p &&
        len(sub(p.position, c.position)) < 0.05 &&
        dot(p.fwd, c.fwd) > 0.9999 &&
        Math.abs(p.tanY - c.tanY) < 1e-3
      )
        shot = L.shotAt(F.t);
    }
    if (shot && shot.t1 > shot.t0) {
      if (!held || held.shot !== shot || Math.abs(held.aspect - aspect) > 0.01)
        held = { shot, aspect, fit: shotFit(shot, aspect), cam: c };
      return held.fit;
    }
    const exact = () => (held = { cam: c, prev: c, fit: fitFor(camKey(c), [c], false), loose: false, still: 0 });
    if (!held || held.shot) return exact().fit;
    const moving = !same(c, held.prev);
    held.prev = c;
    if (F?.reset) {
      if (held.loose || !same(c, held.cam)) exact();
      return held.fit;
    }
    if (!moving) {
      if (held.loose && ++held.still > 20) exact();
      return held.fit;
    }
    held.still = 0;
    const reach = Math.max(4, held.fit.dist);
    const moved = len(sub(c.position, held.cam.position)) / reach;
    const turn = Math.acos(Math.min(1, dot(c.fwd, held.cam.fwd))) / c.tanY;
    const zoom = Math.abs(Math.log(c.tanY / held.cam.tanY));
    const lim = held.loose ? 1 : 0.25;
    if (moved > 0.3 * lim || turn > 0.3 * lim || zoom > 0.25 * lim)
      held = { cam: c, prev: c, fit: fitFor('L' + camKey(c), [c], true), loose: true, still: 0 };
    return held.fit;
  }
  const S = {
    tex,
    cache: null,
    size,
    cascades,
    count: n,
    moving: cascades.slice(0, K).map((c) => c.R),
    nFixed: 1,
    nDyn: 0,
    dyn,
    stats: shared.stats,
    view: reuse ? reuse.view : tex.createView({ dimension: '2d-array' }),
    basis,
    bias: bias ?? -2,
    slopeBias: slopeBias ?? -1.5,
    redrawn: [],
    invalidate() {
      for (const c of cascades) c.dirty = true;
    },
    terrainChanged() {
      shared.world = null;
      shared.fits.clear();
      held = null;
    },
    prefit(aspect = 16 / 9) {
      hookCasters(E, shared);
      if (L?.shotAt) for (const s of L.shots || []) shotFit(s, aspect);
    },
    update(cam, groundY, focusDist = 0) {
      const moved = [],
        F = E?.F;
      if (E?.shadows) E.shadows.enc = null;
      const priming = E ? !F?.main : focusDist === 0;
      hookCasters(E, shared);
      const hasDyn = E ? scanCasters(E, shared) : false;
      const fit = priming ? null : choose(cam, F);
      const mask = fit && hasDyn && fit.dm ? fit.mask : 0;
      for (const c of cascades) {
        let cx,
          cy,
          cz,
          R,
          crowns = 0;
        if (c.fixed) {
          cx = A.cx;
          cy = A.cy;
          cz = dot(f, A.c);
          R = A.R;
          c.enabled = true;
        } else {
          const m = fit?.maps[c.i];
          c.enabled = !!m;
          if (!m) continue;
          R = m.R;
          crowns = m.crowns || 0;
          const t = (2 * R) / size;
          cx = Math.round(m.cx / t) * t;
          cy = Math.round(m.cy / t) * t;
          cz = m.cz;
        }
        const live = !c.fixed && !!(mask & (1 << c.i));
        const key = `${cx},${cy},${R},${live}`;
        if (key !== c.key) {
          c.key = key;
          c.at = [cx, cy];
          c.R = R;
          c.texel = (2 * R) / size;
          c.dyn = live;
          c.crowns = crowns;
          c.view = makeView(c, cx, cy, cz);
          c.dirty = true;
        }
        if (c.dirty) {
          moved.push(c);
          c.gen++;
        }
      }
      S.redrawn = moved;
      dyn.on = !!mask;
      if (mask) {
        const m = fit.dm;
        dyn.R = m.R;
        dyn.texel = (2 * m.R) / dynamicSize;
        dyn.at = [m.cx, m.cy];
        dyn.mask = mask;
        if (dyn.fit !== fit) {
          dyn.fit = fit;
          dyn.view = {
            ...makeView({ i: 0, R: m.R, fixed: false }, m.cx, m.cy, m.cz, dynamicSize),
            vkDyn: true,
            key: 'shadowdyn',
          };
        }
      }
      return moved;
    },
    drawDynamic(enc, F, draws) {
      if (!dyn.on || !dyn.view) return;
      const items = draws.filter((d) => d.shadow === 'dynamic' && d.shadowPipeline);
      const v = Object.assign(dyn.view, { lodEye: F.lodEye || F.cam.position, lodScale: F.lodScale, frame: F });
      E.writeView(v, F);
      const sets = new Set(items.map((d) => d.cullSet).filter(Boolean));
      if (sets.size || E.culler.sets.some((s) => s.external)) E.cullFor(enc, [v], (s) => sets.has(s) || s.external);
      if (shared.prepareAll) shared.prepareAll(enc, v, items);
      else E.beforeView(enc, v, items);
      const rp = E.depthPass(enc, dyn.layer, true);
      E.drawList(rp, v, items, 'depth');
      rp.end();
    },
    dispose() {
      tex.destroy();
      dynTex.destroy();
    },
  };
  return S;
}
