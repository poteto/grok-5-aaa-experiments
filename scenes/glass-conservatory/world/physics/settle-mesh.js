const sq = (x) => x * x;
const LEAFY =
  /^(leaf|leav|foliag|blade|frond|fern|petal|flower|bloom|blossom|flor|plant|grass|needle|veget|vine|canopy)/i;
const WOODY = /^(bark|trunk|branch|twig|stem|stalk|petiole|liana)/i;
const ATLAS = /blade|atlas/i;
const GROWN = /^(canopy|understory|undergrowth|plant|flora|foliage|tree|vine|fern|veg)/i;
const BUILT = /^(arch|struct|ground|prop|blind|build|terrain|ext|wing|fount)/i;
const OTHER = /^(fx|effect|phys|anim|life|sim|light|cam|perf)/i;
const HARD = /^(iron|brick|stone|pave|rock|soil|wood|clay|metal|glass|water|concrete|tile|ceramic|rope|twine|wicker)/i;
const f32 = (a, n) => a instanceof Float32Array && a.length === n;
const isIdx = (a) => a instanceof Uint32Array || a instanceof Uint16Array || a instanceof Int32Array;
export const matOf = (p) => String((typeof p.mat === 'string' && p.mat) || p.material?.name || '');
export const isWood = (p) => p.settle === 'wood' || (p.settle !== 'plant' && WOODY.test(matOf(p)));
export const hasModes = (p) => !ATLAS.test(matOf(p));
export function shapeOf(p) {
  if (!p || typeof p !== 'object') return null;
  let g = p.geometry;
  if (!(g && isIdx(g.index) && g.index.length >= 3)) g = p.previewGeometry;
  if (
    !g ||
    !(g.position instanceof Float32Array) ||
    g.position.length < 9 ||
    g.position.length % 3 ||
    !isIdx(g.index) ||
    g.index.length < 3 ||
    g.index.length % 3
  )
    return null;
  if (
    p.instances != null &&
    (!(p.instances instanceof Float32Array) || p.instances.length < 16 || p.instances.length % 16)
  )
    return null;
  return g;
}
export function locked(p) {
  const g = p.geometry || {};
  return !!(
    p.keep ||
    p.rig ||
    p.skin ||
    p.bind ||
    g.skin ||
    p.dynamic ||
    p.dynamicShadow ||
    p.dynShadow ||
    p.soft ||
    p.flow ||
    p.records != null ||
    g !== shapeOf(p) ||
    p.instanceCount != null ||
    p.vertexWgsl ||
    p.transform
  );
}
export function roleOf(p) {
  const g = shapeOf(p);
  if (!g || p.far) return 'ignore';
  const o = p.settle,
    m = p.material || {};
  if (o === 'ignore' || o === 'fixed' || o === 'solid' || o === 'soft' || o === 'support') return o;
  if (o === 'plant' || o === 'wood') return locked(p) ? 'fixed' : 'plant';
  const mat = matOf(p),
    gen = typeof p.gen === 'string' ? p.gen : '',
    layer = p.layer || m.layer || (m.kind === 'water' || m.kind === 'glass' ? m.kind : '');
  if (layer === 'water' || /^(water|liquid|puddle|pond)/i.test(mat)) return 'support';
  if (layer && layer !== 'opaque' && layer !== 'cutout' && layer !== 'glass') return 'ignore';
  const leafy = LEAFY.test(mat) || (p.giMode || m.giMode) === 'foliage',
    woody = WOODY.test(mat);
  if (OTHER.test(gen)) return leafy || woody || p.rig || g.skin ? 'fixed' : 'ignore';
  const E = f32(g.extra, (g.position.length / 3) * 4) ? g.extra : null,
    mode = E ? Math.floor(E[0] + 0.005) : -1;
  if (leafy || woody || p.rig || g.skin) {
    const canvas =
      leafy &&
      hasModes(p) &&
      mode === 5 &&
      E[2] < 1 &&
      (gen ? BUILT.test(gen) : Math.floor(E[E.length - 4] + 0.005) === 5);
    if (canvas) return 'solid';
    if (BUILT.test(gen) && !GROWN.test(gen)) return 'ignore';
    return locked(p) ? 'fixed' : 'plant';
  }
  if (/^(soil|dirt|mulch|earth|moss|mud|litter|sand|gravel|compost|peat)/i.test(mat)) return 'support';
  if (/^(rock|tufa|boulder)/i.test(mat)) return 'soft';
  if (GROWN.test(gen) && !HARD.test(mat) && g.wind && g.wind.length >= 4 && g.wind[g.wind.length - 4] > 0)
    return 'fixed';
  return 'solid';
}
export function ptTri2(px, py, pz, T, o) {
  const ax = T[o],
    ay = T[o + 1],
    az = T[o + 2],
    bx = T[o + 3],
    by = T[o + 4],
    bz = T[o + 5],
    cx = T[o + 6],
    cy = T[o + 7],
    cz = T[o + 8];
  const abx = bx - ax,
    aby = by - ay,
    abz = bz - az,
    acx = cx - ax,
    acy = cy - ay,
    acz = cz - az,
    apx = px - ax,
    apy = py - ay,
    apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  let qx = ax,
    qy = ay,
    qz = az;
  if (!(d1 <= 0 && d2 <= 0)) {
    const bpx = px - bx,
      bpy = py - by,
      bpz = pz - bz,
      d3 = abx * bpx + aby * bpy + abz * bpz,
      d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) {
      qx = bx;
      qy = by;
      qz = bz;
    } else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) {
        const v = d1 / (d1 - d3);
        qx = ax + abx * v;
        qy = ay + aby * v;
        qz = az + abz * v;
      } else {
        const cpx = px - cx,
          cpy = py - cy,
          cpz = pz - cz,
          d5 = abx * cpx + aby * cpy + abz * cpz,
          d6 = acx * cpx + acy * cpy + acz * cpz;
        if (d6 >= 0 && d5 <= d6) {
          qx = cx;
          qy = cy;
          qz = cz;
        } else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) {
            const w = d2 / (d2 - d6);
            qx = ax + acx * w;
            qy = ay + acy * w;
            qz = az + acz * w;
          } else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
              const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
              qx = bx + (cx - bx) * w;
              qy = by + (cy - by) * w;
              qz = bz + (cz - bz) * w;
            } else {
              const den = 1 / (va + vb + vc),
                v = vb * den,
                w = vc * den;
              qx = ax + abx * v + acx * w;
              qy = ay + aby * v + acy * w;
              qz = az + abz * v + acz * w;
            }
          }
        }
      }
    }
  }
  const x = px - qx,
    y = py - qy,
    z = pz - qz;
  return x * x + y * y + z * z;
}
export class Mask {
  constructor(Vs, m) {
    this.Vs = Vs;
    this.m = m;
    const U = (this.U = unionBox(
      Vs.map((v) => v.box),
      m,
    ));
    let c = 0.3;
    const span = (U[3] - U[0] + c) * (U[4] - U[1] + c) * (U[5] - U[2] + c);
    if (span / (c * c * c) > 8e4) c = Math.cbrt(span / 8e4) * 1.1;
    while (((U[3] - U[0]) / c + 1) * ((U[4] - U[1]) / c + 1) * ((U[5] - U[2]) / c + 1) > 1.5e5) c *= 1.3;
    this.c = c;
    this.k = 1 / c;
    this.x0 = U[0];
    this.y0 = U[1];
    this.z0 = U[2];
    const nx = (this.nx = Math.floor((U[3] - U[0]) / c) + 1),
      ny = (this.ny = Math.floor((U[4] - U[1]) / c) + 1),
      nz = (this.nz = Math.floor((U[5] - U[2]) / c) + 1);
    const A = (this.A = new Uint8Array(nx * ny * nz)),
      R = c * 0.87 + m;
    for (const V of Vs) {
      const b = V.box,
        lo = (k) => Math.max(0, Math.floor((b[k] - R - U[k]) / c)),
        hi = (k, N) => Math.min(N - 1, Math.floor((b[k + 3] + R - U[k]) / c));
      const x0 = lo(0),
        x1 = hi(0, nx),
        y0 = lo(1),
        y1 = hi(1, ny),
        z1 = hi(2, nz);
      for (let z = lo(2); z <= z1; z++)
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const i = (z * ny + y) * nx + x;
            if (!A[i] && volD(V, U[0] + (x + 0.5) * c, U[1] + (y + 0.5) * c, U[2] + (z + 0.5) * c) < R) A[i] = 1;
          }
    }
    this.seal();
  }
  seal() {
    const { A, nx, ny, nz } = this;
    const sx = nx + 1,
      sy = (this.sy = (ny + 1) * sx),
      S = (this.S = new Int32Array(sy * (nz + 1)));
    this.sx = sx;
    for (let z = 0; z < nz; z++)
      for (let y = 0; y < ny; y++) {
        let row = 0;
        for (let x = 0; x < nx; x++) {
          row += A[(z * ny + y) * nx + x];
          const i = (z + 1) * sy + (y + 1) * sx + x + 1;
          S[i] = row + S[i - sx] + S[i - sy] - S[i - sx - sy];
        }
      }
    return this;
  }
  has(x, y, z) {
    const k = this.k,
      fx = (x - this.x0) * k,
      fy = (y - this.y0) * k,
      fz = (z - this.z0) * k;
    return (
      fx >= 0 &&
      fy >= 0 &&
      fz >= 0 &&
      fx < this.nx &&
      fy < this.ny &&
      fz < this.nz &&
      this.A[((fz | 0) * this.ny + (fy | 0)) * this.nx + (fx | 0)] === 1
    );
  }
  box(x0, y0, z0, x1, y1, z1) {
    const U = this.U,
      k = this.k;
    let a = Math.floor((x0 - U[0]) * k),
      b = Math.floor((y0 - U[1]) * k),
      c = Math.floor((z0 - U[2]) * k);
    let d = Math.floor((x1 - U[0]) * k),
      e = Math.floor((y1 - U[1]) * k),
      f = Math.floor((z1 - U[2]) * k);
    if (!(d >= 0 && e >= 0 && f >= 0 && a < this.nx && b < this.ny && c < this.nz)) return false;
    if (a < 0) a = 0;
    if (b < 0) b = 0;
    if (c < 0) c = 0;
    d = d >= this.nx ? this.nx : d + 1;
    e = e >= this.ny ? this.ny : e + 1;
    f = f >= this.nz ? this.nz : f + 1;
    const S = this.S,
      sx = this.sx,
      sy = this.sy,
      p = c * sy,
      q = f * sy;
    b *= sx;
    e *= sx;
    return (
      S[q + e + d] -
        S[q + e + a] -
        S[q + b + d] +
        S[q + b + a] -
        S[p + e + d] +
        S[p + e + a] +
        S[p + b + d] -
        S[p + b + a] >
      0
    );
  }
}
const grown = (x, n) => {
  const y = new Int32Array(n);
  y.set(x);
  return y;
};
export function runsOf(g) {
  const I = g.index,
    nv = g.position.length / 3,
    n3 = I.length - (I.length % 3);
  let cap = 256 + (n3 >> 3),
    V0 = new Int32Array(cap),
    V1 = new Int32Array(cap),
    T0 = new Int32Array(cap + 1),
    n = 0,
    a = I[0] | 0,
    b = a,
    t0 = 0;
  for (let t = 0; t < n3; t += 3) {
    let lo = I[t],
      hi = lo;
    const j = I[t + 1],
      l = I[t + 2];
    if (j < lo) lo = j;
    else if (j > hi) hi = j;
    if (l < lo) lo = l;
    else if (l > hi) hi = l;
    if (lo > b) {
      if (n >= cap) {
        cap *= 2;
        V0 = grown(V0, cap);
        V1 = grown(V1, cap);
        T0 = grown(T0, cap + 1);
      }
      V0[n] = a;
      V1[n] = b;
      T0[n++] = t0;
      a = lo;
      b = hi;
      t0 = t;
    } else {
      if (hi > b) b = hi;
      if (lo < a) {
        a = lo;
        while (n > 0 && V1[n - 1] >= a) {
          n--;
          t0 = T0[n];
          if (V0[n] < a) a = V0[n];
        }
      }
    }
  }
  V0[n] = a;
  V1[n] = b;
  T0[n++] = t0;
  T0[n] = n3;
  return { n, V0, V1, T0, ok: V0[0] >= 0 && b < nv };
}
function selectRuns(g, wood, mask, R) {
  const P = g.position,
    W = g.wind;
  if (!R.ok) return null;
  let sel = null;
  {
    const n = R.n;
    sel = new Uint8Array(n);
    let any = false;
    const seed = mask.seed,
      { V0, V1 } = R;
    mask.use(g, R);
    for (let i = 0; i < n; i++) {
      const a = V0[i],
        span = V1[i] - a;
      let q = a * 3,
        hit;
      if (span > 4000) hit = true;
      else if (span <= 12) hit = mask.has(P[q], P[q + 1], P[q + 2]);
      else {
        hit = mask.has(P[q], P[q + 1], P[q + 2]);
        const st = Math.max(8, (span / 12) | 0);
        for (let v = a + span; !hit && v > a; v -= st) {
          q = v * 3;
          hit = mask.has(P[q], P[q + 1], P[q + 2]);
        }
      }
      if (hit && seed(P, a, a + span, (R.T0[i + 1] - R.T0[i]) / 3, i)) {
        sel[i] = 1;
        any = true;
      }
    }
    if (!any) return null;
    const back = mask.back,
      fwd = mask.fwd,
      far = sq(mask.far),
      ph = (i) => (W ? W[V0[i] * 4 + 1] : 0),
      T0 = R.T0;
    for (const dir of [1, -1]) {
      let from = -1,
        left = 0,
        fp = 0,
        q = 0;
      const full = dir > 0 ? fwd : back;
      for (let i = dir > 0 ? 0 : n - 1; i >= 0 && i < n; i += dir) {
        const v = V0[i];
        if (sel[i] === 1) {
          from = i;
          left = full;
          fp = ph(i);
          q = v * 3;
          continue;
        }
        if (from < 0 || left <= 0) continue;
        if (
          Math.abs(i - from) > 3 &&
          (ph(i) !== fp ||
            (V1[i] - v <= 150 &&
              sq(P[v * 3] - P[q]) + sq(P[v * 3 + 1] - P[q + 1]) + sq(P[v * 3 + 2] - P[q + 2]) >= far))
        ) {
          from = -1;
          continue;
        }
        if (!sel[i]) sel[i] = 2;
        left -= (T0[i + 1] - T0[i]) / 3 + 10;
      }
    }
  }
  return { R, sel };
}
const root_ = (up, a) => {
  while (up[a] !== a) {
    up[a] = up[up[a]];
    a = up[a];
  }
  return a;
};
const join_ = (up, a, b) => {
  a = root_(up, a);
  b = root_(up, b);
  if (a < b) up[b] = a;
  else if (b < a) up[a] = b;
};
function unite(I, s0, s1, a, span) {
  const par = new Int32Array(span),
    used = new Uint8Array(span);
  for (let k = 0; k < span; k++) par[k] = k;
  for (let k = s0; k < s1; k += 3) {
    const x = I[k] - a,
      y = I[k + 1] - a,
      z = I[k + 2] - a;
    used[x] = used[y] = used[z] = 1;
    join_(par, x, y);
    join_(par, x, z);
  }
  for (let k = 0; k < span; k++)
    if (used[k]) {
      let q = k;
      while (par[q] !== q) q = par[q];
      par[k] = q;
    }
  return { par, used };
}
function uRange(U, LV, isl, nv, umin, umax) {
  for (let k = 0; k < nv; k++) {
    const i = isl[k],
      u = U[LV[k] * 2];
    if (u < umin[i]) umin[i] = u;
    if (u > umax[i]) umax[i] = u;
  }
}
function tails(W, LV, isl, nv, last, flop) {
  for (let k = 0; k < nv; k++) {
    const i = isl[k];
    last[i] = LV[k];
    if (W && W[LV[k] * 4 + 2] > flop[i]) flop[i] = W[LV[k] * 4 + 2];
  }
}
function seams(P, U, LV, isl, nv, act, H0, ID, umax, mid, mid2, up, tab, pairK) {
  const size = tab.length,
    ni = up.length;
  for (let k = 0; k < nv; k++) {
    const i = isl[k];
    if (!act[i]) continue;
    const w0 = LV[k],
      u = U[w0 * 2];
    if (u > 0.499 && u < 0.501) {
      const w = U[w0 * 2 + 1];
      if (mid[i] < 0 || w < U[mid[i] * 2 + 1]) mid[i] = w0;
      if (mid2[i] < 0 || w > U[mid2[i] * 2 + 1]) mid2[i] = w0;
    }
    if (act[i] === 1) continue;
    const qx = ((P[w0 * 3] + 256) * 2000) | 0,
      qy = ((P[w0 * 3 + 1] + 256) * 2000) | 0,
      qz = ((P[w0 * 3 + 2] + 256) * 2000) | 0;
    const h = (Math.imul(qx, 73856093) ^ Math.imul(qy, 19349663) ^ Math.imul(qz, 83492791)) & (size - 1),
      wk = tab[h];
    if (wk >= 0 && vd2(P, w0, LV[wk]) < 4e-8) {
      const j = isl[wk];
      if (j === i) continue;
      const same = ID ? ID[i] === ID[j] && Math.abs(i - j) < 200 : Math.abs(i - j) < 4,
        halves = H0[i] && H0[j];
      if (root_(up, i) !== root_(up, j) && (same || (halves && umax[i] < 0.6 !== umax[j] < 0.6 && i - j < 40))) {
        if (halves) {
          join_(up, i, j);
          continue;
        }
        const key = j * ni + i,
          prev = pairK.get(key);
        if (prev === undefined) pairK.set(key, LV[wk]);
        else if (vd2(P, prev, LV[wk]) > 1e-6) join_(up, i, j);
        continue;
      }
      if (same) continue;
    }
    tab[h] = k;
  }
}
function gather(C, L, isl, cid, start, out) {
  const f = start.slice(0, start.length - 1);
  for (let k = 0; k < C; k++) out[f[cid[isl[k]]]++] = L[k];
}
function splitComponents(g, wood, mask, tufts, modes = true, pre = null) {
  const P = g.position,
    I = g.index,
    U = g.uv,
    W = g.wind,
    E = wood ? null : g.extra;
  const { R, sel } = pre || { R: runsOf(g), sel: null };
  let ri = 0,
    nv = 0,
    nt = 0;
  const list = sel ? new Int32Array(R.n) : null;
  for (let i = 0; i < R.n; i++)
    if (!sel || sel[i]) {
      if (list) list[ri] = i;
      ri++;
      nv += R.V1[i] - R.V0[i] + 1;
      nt += (R.T0[i + 1] - R.T0[i]) / 3;
    }
  const LV = new Int32Array(nv),
    LT = new Int32Array(nt),
    isl = new Int32Array(nv),
    tisl = new Int32Array(nt),
    first = [],
    isize = [];
  let v = 0,
    t = 0,
    ni = 0;
  for (let r = 0; r < ri; r++) {
    const i = list ? list[r] : r,
      a = R.V0[i],
      b = R.V1[i],
      s0 = R.T0[i],
      s1 = R.T0[i + 1],
      span = b - a + 1;
    if (span <= 300) {
      first.push(a);
      isize.push((s1 - s0) / 3);
      for (let k = a; k <= b; k++) {
        isl[v] = ni;
        LV[v++] = k;
      }
      for (let k = s0; k < s1; k += 3) {
        tisl[t] = ni;
        LT[t++] = k;
      }
      ni++;
      continue;
    }
    const { par, used } = unite(I, s0, s1, a, span);
    const id = new Int32Array(span);
    let live = null;
    if (mask && span > 4000) {
      live = new Uint8Array(span);
      for (let k = 0; k < span; k += 3) {
        const o = (a + k) * 3;
        if (used[k] && !live[par[k]] && mask.has(P[o], P[o + 1], P[o + 2])) live[par[k]] = 1;
      }
      for (let k = 0; k < span; k++)
        if (used[k] && par[k] === k && !live[k]) {
          const o = (a + k) * 3;
          if (mask.has(P[o], P[o + 1], P[o + 2])) live[k] = 1;
        }
    }
    for (let k = 0; k < span; k++) {
      id[k] = -1;
      if (!used[k] || (live && !live[par[k]])) continue;
      const q = par[k];
      if (q === k) {
        id[k] = ni++;
        first.push(a + k);
        isize.push(0);
      } else id[k] = id[q];
      isl[v] = id[k];
      LV[v++] = a + k;
    }
    for (let k = s0; k < s1; k += 3) {
      const d = id[I[k] - a];
      if (d < 0) continue;
      isize[d]++;
      tisl[t] = d;
      LT[t++] = k;
    }
  }
  nv = v;
  nt = t;
  const up = new Int32Array(ni);
  for (let i = 0; i < ni; i++) up[i] = i;
  let tuft = null;
  if (U && ni > 1 && !wood) {
    const umin = new Float32Array(ni).fill(1e9),
      umax = new Float32Array(ni).fill(-1e9);
    uRange(U, LV, isl, nv, umin, umax);
    const H0 = new Uint8Array(ni),
      ID = new Float32Array(ni);
    for (let i = 0; i < ni; i++) {
      if (E) ID[i] = E[first[i] * 4 + 2];
      const lo = umin[i],
        hi = umax[i];
      if (modes && isize[i] > 4 && ((hi < 0.502 && hi > 0.498 && lo < 0.45) || (lo > 0.498 && lo < 0.502 && hi > 0.55)))
        H0[i] = 1;
    }
    const mode = (i) => Math.floor(E[first[i] * 4] + 0.005);
    const act = new Uint8Array(ni);
    let nact = 0;
    for (let i = 0; i < ni; i++) {
      if (umax[i] - umin[i] < 1e-4) continue;
      if (!E || (i > 0 && ID[i] === ID[i - 1]) || (i < ni - 1 && ID[i] === ID[i + 1])) {
        act[i] = 2;
        nact++;
      } else if (H0[i]) {
        act[i] = 1;
        nact++;
      }
    }
    if (nact > 1) {
      const mid = new Int32Array(ni).fill(-1),
        mid2 = new Int32Array(ni).fill(-1);
      let size = 4096;
      while (size < nv * 2 && size < 1 << 18) size *= 2;
      const tab = new Int32Array(size).fill(-1),
        pairK = new Map();
      seams(P, U, LV, isl, nv, act, H0, E ? ID : null, umax, mid, mid2, up, tab, pairK);
      for (let i = 1; i < ni; i++) {
        if (up[i] !== i || mid[i] < 0 || !H0[i]) continue;
        for (let j = i - 1; j >= 0 && j >= i - 40; j--) {
          if (mid[j] < 0 || !H0[j] || ID[i] !== ID[j]) break;
          const li = Math.sqrt(vd2(P, mid[i], mid2[i])),
            lj = Math.sqrt(vd2(P, mid[j], mid2[j])),
            tol = Math.max(0.004, (E ? 0.15 : 0.03) * Math.min(li, lj)),
            t2 = tol * tol;
          if (
            vd2(P, mid[i], mid[j]) < t2 ||
            vd2(P, mid2[i], mid2[j]) < t2 ||
            vd2(P, mid[i], mid2[j]) < t2 ||
            vd2(P, mid2[i], mid[j]) < t2 ||
            (E &&
              umax[i] < 0.6 !== umax[j] < 0.6 &&
              (segD2(P, mid[i], mid[j], mid2[j]) < t2 || segD2(P, mid[j], mid[i], mid2[i]) < t2))
          ) {
            join_(up, i, j);
            break;
          }
        }
      }
    }
    if (E && modes) {
      for (let i = 1; i < ni; i++) {
        if (ID[i] !== ID[i - 1]) continue;
        const r = root_(up, i - 1),
          m0 = mode(r),
          m1 = mode(i);
        if (vd2(P, first[i], first[r]) > 9) continue;
        if (isize[i] <= 24 && umax[i] - umin[i] < 1e-4) join_(up, r, i);
        else if (
          m0 <= 2 &&
          ID[r] >= 1 &&
          isize[r] >= 150 &&
          (m1 === 3 || isize[i] <= 4) &&
          vd2(P, first[i], first[r]) < 1
        )
          join_(up, r, i);
      }
    }
  }
  if (tufts && !wood && ni > 8) {
    tuft = new Int32Array(ni);
    let head = -1;
    const tied = new Uint8Array(ni),
      last = new Int32Array(ni),
      flop = new Float32Array(ni);
    for (let i = 0; i < ni; i++) if (up[i] !== i) tied[root_(up, i)] = 1;
    tails(W, LV, isl, nv, last, flop);
    const lim = 0.25,
      lim2 = lim * lim;
    const close = (e) => {
      if (head < 0) return;
      const cnt = e - head;
      if (cnt >= 5) {
        for (let j = head + 1; j < e; j++) up[j] = head;
        tuft[head] = cnt;
      }
      head = -1;
    };
    let tris = 0;
    for (let i = 0; i < ni; i++) {
      const f = first[i],
        md = E && modes ? Math.floor(E[f * 4] + 0.005) : -1,
        sz = isize[i] <= 48 ? Math.max(vd2(P, f, last[i]), vd2(P, f, (f + last[i]) >> 1)) : 1e9;
      const small =
        sz < lim2 &&
        up[i] === i &&
        !tied[i] &&
        md !== 6 &&
        md !== 7 &&
        !(isize[i] > 8 && W && flop[i] === 0 && narrow(g, f, last[i]));
      if (
        head >= 0 &&
        !(
          small &&
          tris < 500 &&
          (!W || W[f * 4 + 1] === W[first[head] * 4 + 1]) &&
          vd2(P, f, first[i - 1]) < lim2 &&
          vd2(P, f, first[head]) < 4 * lim2
        )
      )
        close(i);
      if (small) {
        if (head < 0) {
          head = i;
          tris = 0;
        }
        tris += isize[i];
      }
    }
    close(ni);
  }
  const cid = new Int32Array(ni).fill(-1);
  let n = 0;
  for (let i = 0; i < ni; i++) if (up[i] === i) cid[i] = n++;
  for (let i = 0; i < ni; i++) {
    cid[i] = cid[root_(up, i)];
  }
  const vs = new Int32Array(n + 1),
    ts = new Int32Array(n + 1),
    parts = new Int32Array(n);
  for (let k = 0; k < nv; k++) vs[cid[isl[k]] + 1]++;
  for (let i = 0; i < ni; i++) {
    ts[cid[i] + 1] += isize[i];
    if (up[i] === i) parts[cid[i]] = tuft && tuft[i] ? tuft[i] : 0;
  }
  for (let c = 0; c < n; c++) {
    vs[c + 1] += vs[c];
    ts[c + 1] += ts[c];
  }
  const V = new Int32Array(nv),
    Tr = new Int32Array(nt);
  gather(nv, LV, isl, cid, vs, V);
  gather(nt, LT, tisl, cid, ts, Tr);
  return { n, vs, V, ts, T: Tr, tuft: parts };
}
const vd2 = (P, a, b) => sq(P[a * 3] - P[b * 3]) + sq(P[a * 3 + 1] - P[b * 3 + 1]) + sq(P[a * 3 + 2] - P[b * 3 + 2]);
function narrow(g, f, l) {
  const N = g.normal,
    U = g.uv;
  if (!N || !U) return false;
  let lo = 1,
    ua = U[f * 2],
    ub = ua;
  for (let v = f + 1; v <= l && v < f + 16 && U[v * 2 + 1] === U[f * 2 + 1]; v++) {
    const d = N[f * 3] * N[v * 3] + N[f * 3 + 1] * N[v * 3 + 1] + N[f * 3 + 2] * N[v * 3 + 2];
    if (d < lo) lo = d;
    const u = U[v * 2];
    if (u < ua) ua = u;
    if (u > ub) ub = u;
    if (v === l) break;
  }
  return lo < -0.3 || ua === ub;
}
function segD2(P, p, a, b) {
  const dx = P[b * 3] - P[a * 3],
    dy = P[b * 3 + 1] - P[a * 3 + 1],
    dz = P[b * 3 + 2] - P[a * 3 + 2],
    x = P[p * 3] - P[a * 3],
    y = P[p * 3 + 1] - P[a * 3 + 1],
    z = P[p * 3 + 2] - P[a * 3 + 2];
  let t = (x * dx + y * dy + z * dz) / (dx * dx + dy * dy + dz * dz || 1);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = x - dx * t,
    ey = y - dy * t,
    ez = z - dz * t;
  return ex * ex + ey * ey + ez * ez;
}
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a) => Math.sqrt(sq(a[0]) + sq(a[1]) + sq(a[2]));
export const norm = (a) => {
  const l = Math.sqrt(sq(a[0]) + sq(a[1]) + sq(a[2]));
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
};
export const dist = (a, b) => Math.sqrt(sq(a[0] - b[0]) + sq(a[1] - b[1]) + sq(a[2] - b[2]));
export class Hash {
  constructor(cell) {
    this.cell = cell;
    this.m = new Map();
  }
  key(x, y, z) {
    return ((x + 512) & 1023) * 1048576 + ((y + 512) & 1023) * 1024 + ((z + 512) & 1023);
  }
  addBox(x0, y0, z0, x1, y1, z1, v) {
    const c = 1 / this.cell;
    if (!(((x1 - x0) * c + 1) * ((y1 - y0) * c + 1) * ((z1 - z0) * c + 1) < 2000)) return;
    for (let i = Math.floor(x0 * c); i <= Math.floor(x1 * c); i++)
      for (let j = Math.floor(y0 * c); j <= Math.floor(y1 * c); j++)
        for (let k = Math.floor(z0 * c); k <= Math.floor(z1 * c); k++) {
          const K = this.key(i, j, k),
            a = this.m.get(K);
          if (a) a.push(v);
          else this.m.set(K, [v]);
        }
  }
  at(i, j, k) {
    return this.m.get(this.key(i, j, k));
  }
}
export const LEAF = 0,
  STEM = 1,
  WOOD = 2,
  CLUMP = 3;
const norm3 = (x, y, z) => {
  const l = Math.sqrt(x * x + y * y + z * z);
  return l > 1e-12 ? [x / l, y / l, z / l] : [0, 1, 0];
};
class Comp {
  constructor(id, m, k) {
    this.id = id;
    this.m = m;
    this.k = k;
    this.kind = LEAF;
    this.box = null;
    this.cen = null;
    this.nrm = null;
    this.area = 0;
    this.base = null;
    this.tip = null;
    this.len = 0;
    this.axis = null;
    this.parent = -1;
    this.t = 0;
    this.kids = null;
    this.ph = -1;
    this.still = false;
    this.petal = false;
    this.disc = false;
    this.sure = false;
    this.grp = -1;
    this.dead = false;
    this.gap = 0;
    this.r = 0;
    this.prev = -1;
    this.loose = false;
    this.sub = 0;
    this.nleaf = 0;
    this.flex = false;
    this.leaflet = false;
    this.wrapped = false;
    this.frond = false;
    this.mv = null;
    this.v0 = 0;
    this.v1 = 0;
    this.t0 = 0;
    this.t1 = 0;
    this.ch = null;
    this.cnt = 1;
    this.tuft = false;
    this.fixed = false;
    this.oid = -1;
    this.inst = false;
    this.link = null;
    this.anch = null;
    this.open = false;
  }
}
export function tubeAxis(g, V, s, e, wood, mode, tagged) {
  const P = g.position,
    N = g.normal,
    U = g.uv,
    W = g.wind,
    n = e - s;
  let K = 0;
  const forced = mode === 6;
  if (U && n >= 6) {
    const v0 = U[V[s] * 2 + 1];
    K = 1;
    while (K < n && K < 64 && U[V[s + K] * 2 + 1] === v0) K++;
    if (K < 3 || K >= n || n % K) K = 0;
    if (K && !wood && !forced) {
      const ring = n > 2 * K && tagged ? K : 0,
        a = V[s + ring] * 3;
      let lo = 1,
        ua = 1e9,
        ub = -1e9,
        mx = 0,
        my = 0,
        mz = 0,
        wid = 0;
      for (let k = 0; k < K; k++) {
        const w = V[s + ring + k] * 3,
          u = U[V[s + k] * 2];
        if (u < ua) ua = u;
        if (u > ub) ub = u;
        const d = N[a] * N[w] + N[a + 1] * N[w + 1] + N[a + 2] * N[w + 2];
        if (d < lo) lo = d;
        mx += N[w] / K;
        my += N[w + 1] / K;
        mz += N[w + 2] / K;
        wid = Math.max(wid, sq(P[w] - P[a]) + sq(P[w + 1] - P[a + 1]) + sq(P[w + 2] - P[a + 2]));
      }
      const a0 = V[s] * 3,
        z = V[e - 1] * 3,
        L2 = sq(P[z] - P[a0]) + sq(P[z + 1] - P[a0 + 1]) + sq(P[z + 2] - P[a0 + 2]),
        fl = W ? W[V[e - 1] * 4 + 2] : 0;
      const round = lo < -0.3 && mx * mx + my * my + mz * mz < 0.09;
      if (!(
        ub - ua < 1e-4 ||
        (lo < -0.6 && W && fl === 0) ||
        (round && (fl === 0 || (W && fl < 0.15)) && L2 > 9 * wid) ||
        (round && tagged && mode === 3)
      ))
        K = 0;
    }
  }
  const generic = !K && (wood || forced);
  if (!K && !generic) return null;
  if (generic && forced && n > 1500) return null;
  let rings, R;
  if (K) {
    const all = n / K;
    rings = Math.min(all, 24);
    R = new Float32Array(rings * 4);
    const a = V[s] * 3,
      z = V[s + K - 1] * 3,
      KK = Math.abs(P[a] - P[z]) + Math.abs(P[a + 1] - P[z + 1]) + Math.abs(P[a + 2] - P[z + 2]) < 1e-4 ? K - 1 : K;
    const dw = W ? W[V[e - 1] * 4] - W[V[s] * 4] : 0,
      flip = (U[V[e - 1] * 2 + 1] < U[V[s] * 2 + 1] && !(dw > 0.02)) || dw < -0.05;
    for (let i = 0; i < rings; i++) {
      let x = 0,
        y = 0,
        zz = 0;
      const o0 = s + Math.round((i * (all - 1)) / (rings - 1)) * K;
      for (let k = 0; k < KK; k++) {
        const v = V[o0 + k] * 3;
        x += P[v];
        y += P[v + 1];
        zz += P[v + 2];
      }
      x /= KK;
      y /= KK;
      zz /= KK;
      let r = 0;
      for (let k = 0; k < KK; k++) {
        const v = V[o0 + k] * 3;
        r += Math.sqrt(sq(P[v] - x) + sq(P[v + 1] - y) + sq(P[v + 2] - zz));
      }
      const o = (flip ? rings - 1 - i : i) * 4;
      R[o] = x;
      R[o + 1] = y;
      R[o + 2] = zz;
      R[o + 3] = r / KK;
    }
    return R;
  }
  const st = Math.max(1, (n / 400) | 0),
    at = (i) => [P[V[i] * 3], P[V[i] * 3 + 1], P[V[i] * 3 + 2]];
  const A = at(s);
  let B = A,
    far = -1;
  let order = null;
  if (U && n >= 4 && !wood && U[V[e - 1] * 2 + 1] !== U[V[s] * 2 + 1]) order = (i) => U[V[i] * 2 + 1];
  else if (W && Math.abs(W[V[e - 1] * 4] - W[V[s] * 4]) > 1e-3) order = (i) => W[V[i] * 4];
  if (!order) {
    for (let i = s; i < e; i += st) {
      const v = V[i] * 3,
        d = sq(P[v] - A[0]) + sq(P[v + 1] - A[1]) + sq(P[v + 2] - A[2]);
      if (d > far) {
        far = d;
        B = at(i);
      }
    }
  }
  rings = n < 40 ? 3 : 10;
  R = new Float32Array(rings * 4);
  const c = new Float32Array(rings),
    bin = new Int8Array(n);
  let lo = 1e18,
    hi = -1e18;
  const ch = sub(B, A),
    f =
      order ||
      ((i) => (P[V[i] * 3] - A[0]) * ch[0] + (P[V[i] * 3 + 1] - A[1]) * ch[1] + (P[V[i] * 3 + 2] - A[2]) * ch[2]);
  for (let i = s; i < e; i++) {
    const x = f(i);
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  const dw = W ? W[V[e - 1] * 4] - W[V[s] * 4] : 0,
    df = order ? order(e - 1) - order(s) : 0,
    flip = dw * df < 0 && Math.abs(dw) > 0.05;
  const k = rings / (hi - lo || 1);
  for (let i = s; i < e; i++) {
    const v = V[i] * 3;
    let b = Math.min(rings - 1, ((f(i) - lo) * k) | 0);
    if (b < 0) b = 0;
    if (flip) b = rings - 1 - b;
    bin[i - s] = b;
    R[b * 4] += P[v];
    R[b * 4 + 1] += P[v + 1];
    R[b * 4 + 2] += P[v + 2];
    c[b]++;
  }
  for (let b = 0; b < rings; b++) if (c[b]) for (let q = 0; q < 3; q++) R[b * 4 + q] /= c[b];
  for (let i = s; i < e; i++) {
    const v = V[i] * 3,
      o = bin[i - s] * 4;
    R[o + 3] += Math.sqrt(sq(P[v] - R[o]) + sq(P[v + 1] - R[o + 1]) + sq(P[v + 2] - R[o + 2]));
  }
  const out = [];
  for (let b = 0; b < rings; b++) if (c[b]) out.push(R[b * 4], R[b * 4 + 1], R[b * 4 + 2], R[b * 4 + 3] / c[b]);
  if (out.length < 8) {
    if (!wood) return null;
    out.push(...out);
  }
  return Float32Array.from(out);
}
export function onAxis(R, x, y, z, out) {
  let best = 1e18;
  const n = R.length / 4 - 1;
  for (let i = 0; i < n; i++) {
    const o = i * 4,
      ax = R[o],
      ay = R[o + 1],
      az = R[o + 2],
      dx = R[o + 4] - ax,
      dy = R[o + 5] - ay,
      dz = R[o + 6] - az;
    let t = ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz || 1);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + dx * t,
      qy = ay + dy * t,
      qz = az + dz * t,
      d = sq(x - qx) + sq(y - qy) + sq(z - qz);
    if (d < best) {
      best = d;
      out[1] = (i + t) / n;
      out[2] = qx;
      out[3] = qy;
      out[4] = qz;
      out[5] = R[o + 3] + (R[o + 7] - R[o + 3]) * t;
    }
  }
  out[0] = Math.sqrt(best);
  return out;
}
export function xformAll(P, M, q, out) {
  out = out || new Float32Array(P.length);
  const a = M[q],
    b = M[q + 1],
    c = M[q + 2],
    d = M[q + 3],
    e = M[q + 4],
    f = M[q + 5],
    g = M[q + 6],
    h = M[q + 7],
    i = M[q + 8],
    j = M[q + 9],
    k = M[q + 10],
    l = M[q + 11];
  for (let v = 0; v < P.length; v += 3) {
    const x = P[v],
      y = P[v + 1],
      z = P[v + 2];
    out[v] = a * x + b * y + c * z + d;
    out[v + 1] = e * x + f * y + g * z + h;
    out[v + 2] = i * x + j * y + k * z + l;
  }
  return out;
}
export function boundsOf(P) {
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9;
  for (let v = 0; v < P.length; v += 3) {
    const x = P[v],
      y = P[v + 1],
      z = P[v + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return [x0, y0, z0, x1, y1, z1];
}
export function instBounds(lb, M, q) {
  const b = [0, 0, 0, 0, 0, 0],
    cx = (lb[0] + lb[3]) / 2,
    cy = (lb[1] + lb[4]) / 2,
    cz = (lb[2] + lb[5]) / 2,
    ex = (lb[3] - lb[0]) / 2,
    ey = (lb[4] - lb[1]) / 2,
    ez = (lb[5] - lb[2]) / 2;
  for (let k = 0; k < 3; k++) {
    const o = q + k * 4,
      c = M[o] * cx + M[o + 1] * cy + M[o + 2] * cz + M[o + 3],
      e = Math.abs(M[o]) * ex + Math.abs(M[o + 1]) * ey + Math.abs(M[o + 2]) * ez;
    b[k] = c - e;
    b[k + 3] = c + e;
  }
  return b;
}
export function meshArea(P, I, n = 1) {
  let area = 0;
  for (let t = 0; t < I.length; t += 3 * n) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3,
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    area += Math.sqrt(sq(uy * vz - uz * vy) + sq(uz * vx - ux * vz) + sq(ux * vy - uy * vx));
  }
  return area * 0.5 * n;
}
function channels(g) {
  const n = g.position.length / 3;
  return {
    position: g.position,
    index: g.index,
    normal: f32(g.normal, n * 3) ? g.normal : null,
    uv: f32(g.uv, n * 2) ? g.uv : null,
    wind: f32(g.wind, n * 4) ? g.wind : null,
    extra: f32(g.extra, n * 4) ? g.extra : null,
  };
}
const joins = (p) =>
  !(p.dynamic || p.dynamicShadow || p.dynShadow || p.soft || p.instanceCount != null || p.vertexWgsl || p.transform);
function singleBlade(g, R, area) {
  const P = g.position,
    N = g.normal;
  if (!N || R.n > 6 || area < 0.004) return null;
  const S = splitComponents(g, false);
  if (!S || S.n !== 1) return null;
  let x = 0,
    y = 0,
    z = 0,
    near = 1e9,
    far = 0;
  const n = P.length / 3;
  for (let v = 0; v < P.length; v += 3) {
    x += N[v];
    y += N[v + 1];
    z += N[v + 2];
    const d = P[v] * P[v] + P[v + 1] * P[v + 1] + P[v + 2] * P[v + 2];
    if (d < near) near = d;
    if (d > far) far = d;
  }
  const l = Math.sqrt(x * x + y * y + z * z);
  return l > 0.7 * n && near < 0.01 * far ? [x / l, y / l, z / l] : null;
}
const ST = new Float64Array(17);
function stats(g, S, k) {
  const P = g.position,
    N = g.normal,
    U = g.uv,
    W = g.wind,
    I = g.index,
    V = S.V,
    s = S.vs[k],
    e = S.vs[k + 1];
  let x0 = 1e9,
    y0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    y1 = -1e9,
    z1 = -1e9,
    cx = 0,
    cy = 0,
    cz = 0,
    nx = 0,
    ny = 0,
    nz = 0,
    wmin = 1e9,
    wmax = -1e9,
    vmin = 1e9,
    vmax = -1e9;
  for (let i = s; i < e; i++) {
    const v = V[i],
      q = v * 3,
      x = P[q],
      y = P[q + 1],
      z = P[q + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
    cx += x;
    cy += y;
    cz += z;
    if (N) {
      nx += N[q];
      ny += N[q + 1];
      nz += N[q + 2];
    }
    if (W) {
      const w = W[v * 4] + W[v * 4 + 2];
      if (w < wmin) wmin = w;
      if (w > wmax) wmax = w;
    }
    if (U) {
      const w = U[v * 2 + 1];
      if (w < vmin) vmin = w;
      if (w > vmax) vmax = w;
    }
  }
  let area = 0;
  const t1 = S.ts[k + 1],
    t0 = S.ts[k],
    st = t1 - t0 > 1200 ? 4 : t1 - t0 > 300 ? 2 : 1;
  for (let j = t0; j < t1; j += st) {
    const t = S.T[j],
      a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const qx = uy * vz - uz * vy,
      qy = uz * vx - ux * vz,
      qz = ux * vy - uy * vx;
    area += Math.sqrt(qx * qx + qy * qy + qz * qz);
  }
  ST[0] = x0;
  ST[1] = y0;
  ST[2] = z0;
  ST[3] = x1;
  ST[4] = y1;
  ST[5] = z1;
  ST[6] = cx;
  ST[7] = cy;
  ST[8] = cz;
  ST[9] = nx;
  ST[10] = ny;
  ST[11] = nz;
  ST[12] = wmin;
  ST[13] = wmax;
  ST[14] = vmin;
  ST[15] = vmax;
  ST[16] = area * 0.5 * st;
}
function basePoint(g, V, s, e, windOK, uvOK, disc, wmin, wr, vmin, vr, y0, c0) {
  const P = g.position,
    U = g.uv,
    W = g.wind;
  let best = 1e18,
    sx = 0,
    sy = 0,
    sz = 0,
    sn = 0;
  for (let i = s; i < e; i++) {
    const v = V[i];
    let sc = 0;
    if (windOK) sc += (W[v * 4] + W[v * 4 + 2] - wmin) * wr;
    if (sc > best + 1e-6) continue;
    if (uvOK) sc += vr * (U[v * 2 + 1] - vmin) + 1.2 * Math.abs(U[v * 2] - 0.5);
    else if (!windOK) sc += P[v * 3 + 1] - y0;
    if (disc && !windOK) sc = sq(P[v * 3] - c0[0]) + sq(P[v * 3 + 1] - c0[1]) + sq(P[v * 3 + 2] - c0[2]);
    if (sc < best - 1e-6) {
      best = sc;
      sx = P[v * 3];
      sy = P[v * 3 + 1];
      sz = P[v * 3 + 2];
      sn = 1;
    } else if (sc < best + 1e-6) {
      sx += P[v * 3];
      sy += P[v * 3 + 1];
      sz += P[v * 3 + 2];
      sn++;
    }
  }
  return sn ? [sx / sn, sy / sn, sz / sn] : c0.slice();
}
export function planModel(parts, mask) {
  const roles = parts.map(roleOf),
    list = [];
  let carries = false;
  const all = [];
  for (let pi = 0; pi < parts.length; pi++) {
    const p = parts[pi],
      role = roles[pi];
    if (!(role === 'plant' || (role === 'fixed' && joins(p))) || p.instances) continue;
    if (role === 'fixed' && (p.rig || (shapeOf(p) || {}).skin)) continue;
    const src = shapeOf(p),
      g = channels(src);
    all.push({ p, pi, fixed: role === 'fixed', src, g, wood: isWood(p), R: role === 'fixed' ? null : runsOf(g) });
  }
  for (const e of all) {
    const chosen = e.R && selectRuns(e.g, e.wood, mask, e.R);
    if (chosen) list.push({ ...e, chosen });
  }
  if (mask && mask.byPlant && list.length) {
    const phases = new Map(),
      byPi = new Map(list.map((e) => [e.pi, e]));
    for (const e of list) {
      const W = e.g.wind,
        P = e.g.position,
        { R, sel } = e.chosen;
      if (!W) continue;
      for (let i = 0; i < R.n; i++) {
        if (sel[i] !== 1) continue;
        const q = mask.byPlant(e, R.V0[i], R.V1[i]);
        if (!q) continue;
        const v = R.V0[i],
          f = W[v * 4 + 1];
        let o = phases.get(f);
        if (!o) phases.set(f, (o = { pi: e.pi, w: 1e9, b: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] }));
        if (o.pi !== e.pi) o.pi = -1;
        o.w = Math.min(o.w, W[v * 4] - 0.02);
        const mr = typeof q === 'number' ? q : 2;
        for (const u of [v, R.V1[i]])
          for (let k = 0; k < 3; k++) {
            o.b[k] = Math.min(o.b[k], P[u * 3 + k] - mr);
            o.b[k + 3] = Math.max(o.b[k + 3], P[u * 3 + k] + mr);
          }
      }
    }
    carries = phases.size > 0;
    if (carries) {
      list.length = 0;
      for (const e of all) {
        let it = byPi.get(e.pi);
        const W = e.g.wind,
          P = e.g.position,
          R = e.R || (e.R = runsOf(e.g));
        if (W && R.ok) {
          let last = NaN,
            o = null;
          const { V0 } = R;
          for (let i = 0; i < R.n; i++) {
            const v = V0[i],
              f = W[v * 4 + 1];
            if (f !== last) {
              last = f;
              o = phases.get(f);
              if (o && o.pi === e.pi) o = null;
            }
            if (!o || W[v * 4] < o.w) continue;
            const b = o.b,
              x = P[v * 3],
              y = P[v * 3 + 1],
              z = P[v * 3 + 2];
            if (x < b[0] || x > b[3] || y < b[1] || y > b[4] || z < b[2] || z > b[5]) continue;
            if (!it) it = { ...e, chosen: { R, sel: new Uint8Array(R.n) } };
            if (it.chosen.sel[i]) continue;
            it.chosen.sel[i] = 2;
          }
        }
        if (it) list.push(it);
      }
    }
  }
  return { roles, list, carries };
}
function makeComp({ g, S, wood, fixed }, modes, mi, id, k) {
  const P = g.position,
    N = g.normal,
    U = g.uv,
    W = g.wind,
    E = g.extra;
  const s = S.vs[k],
    e = S.vs[k + 1],
    V = S.V,
    nv = e - s,
    tuft = S.tuft[k];
  stats(g, S, k);
  const x0 = ST[0],
    y0 = ST[1],
    z0 = ST[2],
    x1 = ST[3],
    y1 = ST[4],
    z1 = ST[5],
    wmin = ST[12],
    wmax = ST[13],
    vmin = ST[14],
    vmax = ST[15],
    area = ST[16],
    V0 = V[s];
  const c = new Comp(id, mi, k);
  c.box = [x0, y0, z0, x1, y1, z1];
  c.cen = [ST[6] / nv, ST[7] / nv, ST[8] / nv];
  c.nrm = norm3(ST[9], ST[10], ST[11]);
  c.area = area;
  c.fixed = fixed;
  c.cnt = tuft || 1;
  if (!(x1 - x0 < 1e6 && Number.isFinite(c.cen[0] + c.cen[1] + c.cen[2] + area))) {
    c.box = [0, 0, 0, 0, 0, 0];
    c.cen = [0, 0, 0];
    c.area = 0;
    c.fixed = true;
  }
  if (W) {
    c.ph = W[V0 * 4 + 1];
    c.still = wmax === 0;
  }
  const mode = !wood && E && modes ? Math.floor(E[V0 * 4] + 0.005) : -1,
    tag = !wood && E ? Math.floor(E[V0 * 4 + 2]) : 0;
  if (!wood && E) c.oid = E[V0 * 4 + 2];
  c.petal = mode === 4;
  const R = !tuft && (N || wood) ? tubeAxis(g, V, s, e, wood, mode, tag >= 1) : null;
  if (R) {
    c.kind = wood ? WOOD : STEM;
    c.axis = R;
    let L = 0;
    for (let i = 4; i < R.length; i += 4)
      L += Math.sqrt(sq(R[i] - R[i - 4]) + sq(R[i + 1] - R[i - 3]) + sq(R[i + 2] - R[i - 2]));
    c.len = L;
    c.base = [R[0], R[1], R[2]];
    const z = R.length - 4;
    c.tip = [R[z], R[z + 1], R[z + 2]];
    c.r = R[3];
    c.sure = true;
  } else if (tuft) {
    c.tuft = true;
    c.base = [P[V0 * 3], P[V0 * 3 + 1], P[V0 * 3 + 2]];
    c.sure = true;
  } else {
    const windOK = W && wmax - wmin > 1e-4,
      uvOK = U && modes && vmax - vmin > 0.05 && vmax <= 1.1 && vmin >= -0.1;
    c.disc =
      mode === 7 ||
      tag >> 5 === 22 ||
      !!(modes && U && Math.abs(U[V0 * 2] - 0.5) < 1e-3 && Math.abs(U[V0 * 2 + 1] - 0.5) < 1e-3 && nv > 12);
    c.base = basePoint(
      g,
      V,
      s,
      e,
      windOK,
      uvOK,
      c.disc,
      wmin,
      4 / (wmax - wmin || 1),
      vmin,
      (c.disc ? 0 : windOK ? 0.5 : 2) / (vmax - vmin || 1),
      y0,
      c.cen,
    );
    c.sure = !!(windOK || uvOK);
  }
  return c;
}
function addInstances(parts, roles, mask, C, meshes) {
  const shared = new Map();
  for (let pi = 0; pi < parts.length; pi++) {
    const p = parts[pi];
    const role = roles[pi];
    if (!(role === 'plant' || (role === 'fixed' && joins(p))) || !p.instances) continue;
    const src = shapeOf(p),
      g = channels(src),
      P = g.position,
      I = g.index,
      M = p.instances,
      lb = boundsOf(P),
      wood = isWood(p);
    let rad = 0;
    for (let c = 0; c < 8; c++) rad = Math.max(rad, len([lb[c & 1 ? 3 : 0], lb[c & 2 ? 4 : 1], lb[c & 4 ? 5 : 2]]));
    let m = null,
      area = 0,
      loc = null;
    for (let q = 0; q < M.length; q += 16) {
      const sc = Math.sqrt(sq(M[q]) + sq(M[q + 4]) + sq(M[q + 8]));
      if (!(sc > 1e-6) || !Number.isFinite(M[q + 3] + M[q + 7] + M[q + 11])) continue;
      const r = rad * sc,
        x = M[q + 3],
        y = M[q + 7],
        z = M[q + 11];
      if (!mask.inst.box(x - r, y - r, z - r, x + r, y + r, z + r)) continue;
      if (!m) {
        area = meshArea(P, I);
        let cx = 0,
          cy = 0,
          cz = 0;
        const n = P.length / 3;
        for (let v = 0; v < P.length; v += 3) {
          cx += P[v];
          cy += P[v + 1];
          cz += P[v + 2];
        }
        loc = new Float32Array([cx / n, cy / n, cz / n]);
        const RR = runsOf(g);
        if (!RR.ok) break;
        m = {
          pi,
          part: p,
          g,
          src,
          inst: true,
          wood,
          M,
          lb,
          c0: C.length,
          gen: p.gen,
          fixed: role === 'fixed',
          single: wood ? null : singleBlade(g, RR, area),
        };
        meshes.push(m);
      }
      const w = xformAll(loc, M, q),
        base = [x, y, z],
        cen = [w[0], w[1], w[2]],
        up = norm([M[q + 1], M[q + 5], M[q + 9]]);
      const c = new Comp(C.length, meshes.length - 1, q / 16);
      c.kind = m.single ? LEAF : CLUMP;
      c.inst = true;
      c.fixed = m.fixed;
      c.box = instBounds(lb, M, q);
      c.cen = cen;
      c.nrm = up;
      c.area = area * sc * sc;
      c.base = base;
      c.tip = cen;
      c.len = r;
      c.ph = -2;
      c.sure = true;
      if (m.single) {
        const n = m.single;
        c.nrm = norm([0, 1, 2].map((k) => M[q + k * 4] * n[0] + M[q + k * 4 + 1] * n[1] + M[q + k * 4 + 2] * n[2]));
        c.tip = add(cen, sub(cen, base));
      }
      c.disc = !m.single && lb[4] - lb[1] < 0.45 * (lb[3] - lb[0]) && lb[4] < 0.3;
      C.push(c);
      {
        const key =
          Math.round(x * 2000) + ',' + Math.round(y * 2000) + ',' + Math.round(z * 2000) + ',' + Math.round(M[q] * 500);
        const h = shared.get(key);
        if (h && h.m !== c.m) {
          (h.link ||= [h.id]).push(c.id);
          c.link = h.link;
        } else if (!h) shared.set(key, c);
      }
    }
  }
  for (const c of C)
    if (c.link && c.link[0] === c.id) {
      const f = c.link.some((i) => C[i].fixed);
      for (const i of c.link) {
        const d = C[i];
        d.kind = CLUMP;
        d.fixed = f;
        d.disc = C[c.id].disc;
      }
    }
}
function findStem(C, H, c, p, tol, prev, test) {
  const l = H.at(Math.floor(p[0] / 0.15), Math.floor(p[1] / 0.15), Math.floor(p[2] / 0.15));
  if (!l) return null;
  let bs = 1e9,
    bi = -1,
    bt = 0,
    bx = 0,
    by = 0,
    bz = 0,
    bd = 0,
    br = 0,
    bg = 0;
  for (let j = 0; j < l.length; j++) {
    const id = (l[j] / 32) | 0;
    if (id === c.id) continue;
    const s = C[id],
      R = s.axis,
      o = (l[j] & 31) * 4;
    const ax = R[o],
      ay = R[o + 1],
      az = R[o + 2],
      dx = R[o + 4] - ax,
      dy = R[o + 5] - ay,
      dz = R[o + 6] - az;
    let t = ((p[0] - ax) * dx + (p[1] - ay) * dy + (p[2] - az) * dz) / (dx * dx + dy * dy + dz * dz || 1);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + dx * t,
      qy = ay + dy * t,
      qz = az + dz * t,
      d = Math.sqrt(sq(p[0] - qx) + sq(p[1] - qy) + sq(p[2] - qz)),
      r = R[o + 3] + (R[o + 7] - R[o + 3]) * t;
    const gap = Math.max(0, d - r);
    if (gap > tol) continue;
    const T = (o / 4 + t) / (R.length / 4 - 1);
    let merit = gap + 0.1 * d;
    if (id === prev) merit -= 0.03;
    if (s.ph === c.ph && c.ph >= 0) merit -= 0.015;
    if (s.kind === WOOD && c.kind === LEAF) merit += 0.005;
    if (merit >= bs || (test && !test(s, T, c, C))) continue;
    bs = merit;
    bi = id;
    bt = T;
    bx = qx;
    by = qy;
    bz = qz;
    bd = d;
    br = r;
    bg = gap;
  }
  return bi < 0 ? null : { s: bi, t: bt, q: [bx, by, bz], d: bd, r: br, gap: bg };
}
function stemOK(s, T, c, C) {
  if (T * s.len < Math.max(0.012, s.r * 1.2) && !(T > 0.8)) return false;
  if (c.kind === WOOD && s.kind === STEM) return false;
  if (s.kind === c.kind) {
    const earlier = s.m === c.m && s.k < c.k,
      thick = s.r > c.r * 1.4;
    if (T > 0.9) return (earlier || thick || s.r >= c.r) && !above(C, s.parent, c.id);
    if (!thick && T < 0.2 && c.len > 0.5 * s.len) return false;
    if (!earlier && !thick) return false;
    if (earlier && c.kind === STEM && !thick && c.len > s.len * 1.1) return false;
    if (earlier && s.r < c.r * 0.6 && c.kind === WOOD) return false;
  }
  return !above(C, s.parent, c.id);
}
const above = (C, a, b) => {
  for (let i = 0; a >= 0 && i < 500; i++) {
    if (a === b) return true;
    a = C[a].parent;
  }
  return false;
};
export function buildModel(parts, mask = null, o = {}) {
  const meshes = [],
    C = [],
    plan = o.plan,
    roles = plan.roles;
  let anyWind = false;
  for (const { p, pi, fixed, src, g, wood, chosen } of plan.list) {
    const modes = hasModes(p);
    const S = splitComponents(g, wood, mask, true, modes, chosen);
    if (!S.n) continue;
    const m = { pi, part: p, g, src, S, wood, fixed, c0: C.length, gen: p.gen };
    meshes.push(m);
    for (let k = 0; k < S.n; k++) {
      C.push(makeComp(m, modes, meshes.length - 1, C.length, k));
      if (ST[13] > 0) anyWind = true;
    }
  }
  addInstances(parts, roles, mask, C, meshes);
  const H = new Hash(0.15),
    out = new Float64Array(6),
    stems = [];
  for (const c of C)
    if (c.axis) {
      stems.push(c);
      const R = c.axis,
        pad = 0.05;
      for (let i = 4; i < R.length; i += 4) {
        const r = Math.max(R[i - 1], R[i + 3]) + pad;
        H.addBox(
          Math.min(R[i - 4], R[i]) - r,
          Math.min(R[i - 3], R[i + 1]) - r,
          Math.min(R[i - 2], R[i + 2]) - r,
          Math.max(R[i - 4], R[i]) + r,
          Math.max(R[i - 3], R[i + 1]) + r,
          Math.max(R[i - 2], R[i + 2]) + r,
          c.id * 32 + (i / 4 - 1),
        );
      }
    }
  const find = (c, p, tol, prev, test) => findStem(C, H, c, p, tol, prev, test);
  const model = { parts, meshes, C, stems, H, anyWind };
  let prevStem = -1;
  const crowns = new Map();
  for (const s of stems)
    if (s.kind === WOOD && s.ph >= 0 && s.r > 0.008) {
      if (!crowns.has(s.ph)) crowns.set(s.ph, []);
      crowns.get(s.ph).push(s);
    }
  for (const c of C) {
    if (c.kind === CLUMP) continue;
    if (c.k === 0) prevStem = -1;
    c.prev = prevStem;
    if (c.axis) {
      const a = findStem(C, H, c, c.base, 0.04, -1, stemOK);
      let b = a;
      if (!b && c.kind === STEM && c.len > 0.4)
        for (const s of crowns.get(c.ph) || []) {
          if (s.r < c.r) continue;
          const e = c.base[1] - s.tip[1],
            d = dist(c.base, s.tip);
          if (d < 0.15 + s.r + 0.3 * (c.len / 3) && e > -0.5 && (!b || d < b.d) && !above(C, s.id, c.id))
            b = { s: s.id, t: 1, d, gap: d };
        }
      if (b) {
        c.parent = b.s;
        c.t = b.t;
        c.gap = b.gap;
      }
      prevStem = c.id;
    }
  }
  const onPrev = (c, s) => {
    const b = s.box,
      p = c.base;
    if (
      p[0] < b[0] - 0.02 ||
      p[0] > b[3] + 0.02 ||
      p[1] < b[1] - 0.02 ||
      p[1] > b[4] + 0.02 ||
      p[2] < b[2] - 0.02 ||
      p[2] > b[5] + 0.02
    )
      return null;
    onAxis(s.axis, p[0], p[1], p[2], out);
    const gap = Math.max(0, out[0] - out[5]);
    return gap < 0.015 ? { s: s.id, t: out[1], q: [out[2], out[3], out[4]], d: out[0], r: out[5], gap } : null;
  };
  for (const c of C) {
    if (c.inst) {
      const a = c.disc ? null : find(c, c.base, 0.05, -1, (s, T) => T * s.len > 0.1);
      if (a) {
        c.parent = a.s;
        c.t = a.t;
        c.gap = a.gap;
      }
      continue;
    }
    if (c.kind !== LEAF) continue;
    if (c.tuft) {
      const a = (c.prev >= 0 && onPrev(c, C[c.prev])) || find(c, c.base, 0.04, c.prev, null);
      if (a) {
        c.parent = a.s;
        c.t = a.t;
        c.gap = a.gap;
        (C[a.s].kids ||= []).push(c.id);
      }
      continue;
    }
    const m = meshes[c.m],
      P = m.g.position,
      S = m.S,
      s0 = S.vs[c.k],
      e0 = S.vs[c.k + 1];
    const span = Math.sqrt(sq(c.box[3] - c.box[0]) + sq(c.box[4] - c.box[1]) + sq(c.box[5] - c.box[2]));
    const ps = c.prev >= 0 ? C[c.prev] : null;
    let a = null;
    if (ps && c.id - ps.id < 200) a = onPrev(c, ps);
    if (!a) a = find(c, c.base, 0.03, c.prev, null);
    if (ps && ps.kind === STEM && (!a || a.s !== ps.id || a.d > a.r + 0.004)) {
      const e = ps.tip,
        mg = 0.01 + 0.06 * span;
      if (
        e[0] > c.box[0] - mg &&
        e[0] < c.box[3] + mg &&
        e[1] > c.box[1] - mg &&
        e[1] < c.box[4] + mg &&
        e[2] > c.box[2] - mg &&
        e[2] < c.box[5] + mg &&
        (c.id - ps.id < 3 || !ps.kids)
      ) {
        let bd = 1e9;
        const st = Math.max(1, ((e0 - s0) / 300) | 0);
        for (let i = s0; i < e0; i += st) {
          const v = S.V[i] * 3,
            d = sq(P[v] - e[0]) + sq(P[v + 1] - e[1]) + sq(P[v + 2] - e[2]);
          if (d < bd) bd = d;
        }
        bd = Math.sqrt(bd);
        const er = ps.axis[ps.axis.length - 1];
        const onSpine = a && a.s === ps.id && a.t < 0.85 && a.gap < 0.01;
        if (
          !onSpine &&
          bd < Math.max(0.012, er + 0.01, (c.id - ps.id === 1 ? 0.12 : 0.04) * span) &&
          (c.id - ps.id === 1 || dist(e, c.base) < 0.35 * span + 0.01)
        ) {
          a = { s: ps.id, t: 1, q: e, d: bd, r: er, gap: 0 };
          c.base = e.slice();
        }
      } else if (!a && c.id - ps.id === 1) {
        let bd = 1e9,
          bt = 0,
          bq = null;
        const st = Math.max(1, ((e0 - s0) / 60) | 0);
        for (let i = s0; i < e0; i += st) {
          const v = S.V[i] * 3;
          onAxis(ps.axis, P[v], P[v + 1], P[v + 2], out);
          const g = out[0] - out[5];
          if (g < bd - 0.002 || (g < 0.01 && out[1] < bt)) {
            bd = Math.max(g, 0);
            bt = out[1];
            bq = [out[2], out[3], out[4]];
          }
        }
        if (bq && bd < Math.max(0.015, 0.05 * span)) {
          a = { s: ps.id, t: bt, q: bq, d: 0, r: 0, gap: 0 };
          c.base = bq.slice();
        }
      }
    }
    if (!a && !c.sure) {
      let bd = 1e9;
      const st = Math.max(1, ((e0 - s0) / 24) | 0);
      for (let i = s0; i < e0; i += st) {
        const v = S.V[i] * 3,
          p = [P[v], P[v + 1], P[v + 2]],
          b = find(c, p, 0.02, c.prev, null);
        if (b && b.d < bd) {
          bd = b.d;
          a = b;
          c.base = p;
        }
      }
    }
    if (a) {
      c.parent = a.s;
      c.t = a.t;
      c.gap = a.gap;
      (C[a.s].kids ||= []).push(c.id);
      if (a.gap > 0 && a.d < Math.max(0.02, 0.1 * span)) c.base = a.q.slice();
    }
  }
  for (const c of C) if (c.parent >= 0 && (c.kind !== LEAF || c.inst)) (C[c.parent].kids ||= []).push(c.id);
  for (const c of C)
    if (c.kind === LEAF && !c.inst) {
      const m = meshes[c.m],
        P = m.g.position,
        S = m.S,
        s0 = S.vs[c.k],
        e0 = S.vs[c.k + 1],
        b = c.base;
      let bd = -1,
        bv = 0;
      const st = Math.max(1, ((e0 - s0) / 200) | 0);
      for (let i = s0; i < e0; i += st) {
        const v = S.V[i] * 3,
          d = sq(P[v] - b[0]) + sq(P[v + 1] - b[1]) + sq(P[v + 2] - b[2]);
        if (d > bd) {
          bd = d;
          bv = v;
        }
      }
      c.tip = [P[bv], P[bv + 1], P[bv + 2]];
      c.len = Math.sqrt(bd);
    }
  let runStem = -1,
    last = null;
  for (const c of C) {
    if (c.inst) break;
    if (c.k === 0) {
      runStem = -1;
      last = null;
    }
    if (c.axis) {
      runStem = c.kind === STEM && c.len > 0.2 ? c.id : -1;
      last = null;
      continue;
    }
    if (c.disc) {
      last = c;
      continue;
    }
    if (c.parent >= 0) {
      last = c;
      if (C[c.parent].kind === STEM) runStem = c.parent;
      else runStem = -1;
      continue;
    }
    if (runStem >= 0) {
      const s = C[runStem];
      if (s.ph === c.ph && last && last.parent === runStem && (c.tuft || c.len < 0.35 * s.len + 0.05)) {
        const lim = Math.max(0.03 + 0.25 * s.len, 1.6 * c.len, 1.2 * last.len);
        onAxis(s.axis, c.base[0], c.base[1], c.base[2], out);
        if (dist(c.base, last.base) < lim && out[0] < 0.6 * s.len + 0.05 && out[1] > 0.1) {
          c.parent = runStem;
          c.t = out[1];
          c.loose = true;
          c.gap = out[0];
          (s.kids ||= []).push(c.id);
          last = c;
          continue;
        }
      }
      if (s.ph === c.ph && !last && c.prev === runStem) {
        onAxis(s.axis, c.base[0], c.base[1], c.base[2], out);
        if (out[0] < 0.3 * s.len + 0.05 && (c.tuft || c.len < 0.4 * s.len)) {
          c.parent = runStem;
          c.t = out[1];
          c.loose = true;
          c.gap = out[0];
          (s.kids ||= []).push(c.id);
          last = c;
          continue;
        }
      }
    }
    runStem = -1;
    last = c;
  }
  tieOrgans(model);
  groupModel(model, o);
  tieAnchors(model, mask);
  return model;
}
function tieOrgans(model) {
  const { C } = model,
    byId = new Map(),
    A6 = new Float64Array(6);
  const under = (a, b) => {
    for (let i = 0; a >= 0 && i < 200; i++) {
      if (a === b) return true;
      a = C[a].parent;
    }
    return false;
  };
  const adopt = (k, p, t = 1) => {
    if (under(p.id, k.id)) return false;
    if (k.parent >= 0) {
      const l = C[k.parent].kids;
      if (l) {
        const i = l.indexOf(k.id);
        if (i >= 0) l.splice(i, 1);
      }
    }
    k.parent = p.id;
    k.t = t;
    (p.kids ||= []).push(k.id);
    return true;
  };
  for (const c of C) {
    if (c.tuft || c.oid < 0 || c.ph < 0) continue;
    const key = c.oid;
    let L = byId.get(key);
    if (!L) {
      byId.set(key, [c]);
      continue;
    }
    for (let i = L.length - 1; i >= 0 && i >= L.length - 3; i--) {
      const d = L[i];
      if (d.ph !== c.ph || (d.m === c.m && c.id - d.id > 80) || otherGen(model, c, d) || !boxHit(c.box, d.box, 0.03))
        continue;
      const [big, sm] = c.area >= d.area ? [c, d] : [d, c];
      const stem = c.kind === STEM && d.kind === LEAF ? c : d.kind === STEM && c.kind === LEAF ? d : null,
        leaf = stem === c ? d : c;
      if (c.oid >= 1) {
        if (stem && !leaf.petal) {
          if (leaf.parent !== stem.id && (leaf.parent < 0 || C[leaf.parent].oid !== c.oid)) {
            onAxis(stem.axis, leaf.base[0], leaf.base[1], leaf.base[2], A6);
            if (A6[0] - A6[5] < 0.1 + 0.3 * leaf.len && adopt(leaf, stem, A6[1]))
              if (A6[0] > 0.02) leaf.base = [A6[2], A6[3], A6[4]];
          }
        } else if (c.kind === LEAF && d.kind === LEAF && (sm.area < 0.4 * big.area || big.petal)) {
          if (sm.parent < 0 || sm.parent === big.parent) {
            if (adopt(sm, big)) sm.wrapped = true;
          }
        } else if (c.kind === LEAF && d.kind === LEAF && sm.parent < 0) {
          if (adopt(sm, big)) sm.wrapped = true;
        }
      } else if (
        c.parent < 0 &&
        c.kind === LEAF &&
        d.kind === LEAF &&
        c.m === d.m &&
        c.id - d.id <= 2 &&
        !isLarge(c, 0.05) &&
        dist(c.cen, d.cen) < 0.6 * Math.max(c.len, d.len)
      ) {
        if (adopt(c, d)) c.wrapped = true;
      }
    }
    if (L.length < 40) L.push(c);
    else L[L.length - 1] = c;
  }
}
const otherGen = (model, c, d) => c.m !== d.m && model.meshes[c.m].gen !== model.meshes[d.m].gen;
function tieAnchors(model, mask) {
  const { C, parts } = model;
  model.ties = [];
  const list = [];
  parts.forEach((p, pi) => {
    if (!p || typeof p !== 'object') return;
    if (Array.isArray(p.anchors))
      p.anchors.forEach((a, i) => {
        const q = a && (a.pos || a.at || a.position || a.center);
        if (!isV(q) || a.rig || (mask && !mask.has(q[0], q[1], q[2]))) return;
        list.push({
          pi,
          key: 'anchors',
          i,
          q,
          r: typeof a.r === 'number' ? Math.min(a.r, 0.15) : 0.04,
          ph: a.phase ?? a.wind?.[1],
        });
      });
    if (Array.isArray(p.hosts))
      p.hosts.forEach((h, i) => {
        if (!h || !Array.isArray(h.pts) || h.pts.length < 2) return;
        const q = h.pts[h.pts.length >> 1];
        if (!isV(q) || (mask && !mask.has(q[0], q[1], q[2]))) return;
        const r = Array.isArray(h.r) ? h.r[0] : h.r;
        list.push({ pi, key: 'hosts', i, q, r: Math.min(typeof r === 'number' ? r : 0.05, 0.5), ph: null, host: true });
      });
  });
  if (!list.length || !C.length) return;
  const H = new Hash(0.25);
  list.forEach((a, i) => {
    const r = a.host ? 0.05 : 0.04;
    a.best = sq(r + (a.host ? a.r : 0) + 0.03);
    a.c = -1;
    H.addBox(a.q[0] - r, a.q[1] - r, a.q[2] - r, a.q[0] + r, a.q[1] + r, a.q[2] + r, i);
  });
  const A6 = new Float64Array(6),
    seen = new Int32Array(list.length).fill(-1);
  for (const c of C) {
    const b = c.box,
      r = 0.07,
      m = model.meshes[c.m],
      P = m.g.position,
      S = m.S;
    if (b[3] - b[0] > 30 || b[5] - b[2] > 30) continue;
    for (let x = Math.floor((b[0] - r) * 4); x <= Math.floor((b[3] + r) * 4); x++)
      for (let y = Math.floor((b[1] - r) * 4); y <= Math.floor((b[4] + r) * 4); y++)
        for (let z = Math.floor((b[2] - r) * 4); z <= Math.floor((b[5] + r) * 4); z++) {
          const L = H.at(x, y, z);
          if (!L) continue;
          for (const i of L) {
            if (seen[i] === c.id) continue;
            seen[i] = c.id;
            const a = list[i],
              q = a.q;
            if (
              q[0] < b[0] - r ||
              q[0] > b[3] + r ||
              q[1] < b[1] - r ||
              q[1] > b[4] + r ||
              q[2] < b[2] - r ||
              q[2] > b[5] + r
            )
              continue;
            if (a.ph != null && c.ph >= 0 && Math.abs(a.ph - c.ph) > 1e-4) continue;
            let d;
            if (c.axis) {
              onAxis(c.axis, q[0], q[1], q[2], A6);
              d = a.host ? sq(A6[0]) : sq(Math.max(0, A6[0] - A6[5])) + 1e-4;
            } else if (a.host) continue;
            else if (c.inst) d = sq(Math.max(0, dist(q, c.cen) - 0.5 * c.len)) + 4e-4;
            else {
              d = 1e9;
              const s0 = S.vs[c.k],
                e0 = S.vs[c.k + 1],
                st = Math.max(1, ((e0 - s0) / 120) | 0);
              for (let v = s0; v < e0; v += st) {
                const o = S.V[v] * 3,
                  e = sq(P[o] - q[0]) + sq(P[o + 1] - q[1]) + sq(P[o + 2] - q[2]);
                if (e < d) d = e;
              }
            }
            if (d < a.best) {
              a.best = d;
              a.c = c.id;
            }
          }
        }
  }
  for (const a of list)
    if (a.c >= 0) {
      const c = C[a.c];
      (c.anch ||= []).push(a);
      if (c.grp >= 0) model.G[c.grp].anch = true;
      model.ties.push(a);
    }
}
export function isLarge(c, minA = 0.02) {
  return (
    c.kind === LEAF &&
    !c.tuft &&
    !c.disc &&
    !c.petal &&
    !c.loose &&
    c.area >= minA &&
    c.area / (c.len || 1) >= Math.sqrt(minA) * 0.7
  );
}
function groupModel(model, o) {
  const { C } = model,
    minA = 0.02,
    G = [],
    A6 = new Float64Array(6);
  const order = [];
  const stack = [];
  for (const c of C)
    if (c.parent < 0) {
      stack.push(c.id);
      while (stack.length) {
        const i = stack.pop();
        order.push(i);
        const k = C[i].kids;
        if (k) for (const j of k) stack.push(j);
      }
    }
  model.order = order;
  for (let oi = order.length - 1; oi >= 0; oi--) {
    const c = C[order[oi]];
    c.nleaf = c.kind === LEAF ? c.cnt : 0;
    if (!c.axis) continue;
    let leaves = 0,
      big = 0,
      stemsK = 0,
      clump = 0,
      wrapped = false,
      spread = 0;
    for (const j of c.kids || []) if (C[j].fixed) c.fixed = true;
    if (c.kind === WOOD) continue;
    for (const j of c.kids || []) {
      const k = C[j];
      c.nleaf += k.nleaf;
      if (k.kind === LEAF && !k.inst) {
        leaves += k.cnt;
        spread = Math.max(spread, k.len);
        if (isLarge(k, minA)) {
          big++;
          if (k.t < 0.85) {
            onAxis(c.axis, k.cen[0], k.cen[1], k.cen[2], A6);
            if (A6[0] < 0.25 * k.len && A6[1] > k.t + 0.05 && c.len * (1 - k.t) > 0.5 * k.len) {
              wrapped = true;
              k.wrapped = true;
            }
          }
        }
      } else if (k.kind === STEM) {
        if (k.wrapped || !k.flex || k.len > 0.25 || k.nleaf > 1) stemsK++;
        spread = Math.max(spread, k.len);
      } else clump++;
    }
    for (const j of c.kids || []) {
      const k = C[j];
      if (k.kind === LEAF && k.t < 0.85 && !k.wrapped && leaves <= 2) {
        onAxis(c.axis, k.cen[0], k.cen[1], k.cen[2], A6);
        if (A6[0] < 0.3 * k.len && c.len * (1 - k.t) > 0.5 * k.len) {
          wrapped = true;
          k.wrapped = true;
        }
      }
    }
    c.frond = !wrapped && leaves >= 12 && spread < 0.6 * c.len && c.len > 3 * c.r;
    c.flex = !clump && !stemsK && c.len < 5 && c.r < 0.07 && (c.frond || big <= 2 || wrapped);
    if (c.flex && !wrapped && ((c.len < 5 * c.r && leaves > 2) || (!c.frond && c.nleaf > 30))) c.flex = false;
    if (c.flex && c.nleaf > 2 && c.still && c.len > 0.25 && !wrapped) c.flex = false;
    if (c.flex && c.len > 0.5 && !wrapped && (c.kids || []).filter((j) => C[j].kind === STEM && C[j].kids).length > 2)
      c.flex = false;
  }
  for (const i of order) {
    const c = C[i];
    let g = c.parent >= 0 ? C[c.parent].grp : -1;
    if (g < 0 && (c.kind === LEAF || c.kind === CLUMP || (c.kind === STEM && c.flex))) {
      g = G.length;
      G.push({
        id: g,
        root: i,
        members: [],
        area: 0,
        len: 0,
        n: 0,
        kind: c.kind,
        base: null,
        box: null,
        cen: null,
        nrm: null,
        dir: null,
        rest: false,
        fixed: false,
        open: false,
        anch: false,
        body: null,
        rec: null,
        dirty: false,
      });
    }
    if (g >= 0) {
      c.grp = g;
      G[g].members.push(i);
      G[g].n += c.cnt;
      if (c.fixed) G[g].fixed = true;
    }
  }
  let bloom = null;
  for (const c of C) {
    if (!c.petal || c.grp < 0) continue;
    const r = C[G[c.grp].root];
    if (
      bloom &&
      r === c &&
      c.grp !== bloom.g.id &&
      c.parent < 0 &&
      dist(bloom.cen, c.base) < Math.max(0.05, bloom.size)
    ) {
      G[c.grp].members = [];
      G[c.grp].n = 0;
      c.grp = bloom.g.id;
      bloom.g.members.push(c.id);
      bloom.g.n++;
      if (c.fixed) bloom.g.fixed = true;
    } else if (!bloom || c.grp !== bloom.g.id) bloom = { g: G[c.grp], cen: c.base, size: c.len * 1.2 };
  }
  model.G = G;
  return model;
}
export const isV = (a) =>
  a != null &&
  typeof a === 'object' &&
  a.length >= 3 &&
  Number.isFinite(a[0]) &&
  Number.isFinite(a[1]) &&
  Number.isFinite(a[2]);
const v3 = (a) => [a[0], a[1], a[2]];
const num = (...a) => {
  for (const x of a) if (typeof x === 'number' && Number.isFinite(x)) return x;
  return undefined;
};
export function toVolumes(list) {
  if (!list || typeof list !== 'object') return [];
  if (!Array.isArray(list))
    list =
      isV(list.center) || isV(list.a) || isV(list.from) || isV(list.min) || isV(list.c)
        ? [list]
        : typeof list[Symbol.iterator] === 'function'
          ? [...list]
          : Object.values(list);
  const out = [];
  for (const v of list) {
    if (!v || typeof v !== 'object') continue;
    if (isV(v.min) && isV(v.max)) {
      const mn = [0, 1, 2].map((k) => Math.min(v.min[k], v.max[k])),
        mx = [0, 1, 2].map((k) => Math.max(v.min[k], v.max[k]));
      if (Math.max(...mn.map(Math.abs), ...mx.map(Math.abs)) < 1e5)
        out.push({ box: [...mn, ...mx], min: mn, max: mx, src: v });
      continue;
    }
    const sph = isV(v.center),
      A = sph ? v.center : v.a || v.from || v.c,
      B = sph ? A : v.b || v.to || A;
    if (!isV(A) || !isV(B)) continue;
    const a = v3(A),
      b = v3(B),
      r0 = num(v.radius, v.radius0, v.r, v.r0),
      r1 = num(v.radius1, v.r1, r0);
    if (r0 === undefined || !(Math.max(r0, r1) > 0)) continue;
    const d = sub(b, a),
      l2 = dot(d, d),
      R = Math.max(r0, r1);
    if (
      !(R < 1e4) ||
      Math.max(Math.abs(a[0]), Math.abs(a[1]), Math.abs(a[2]), Math.abs(b[0]), Math.abs(b[1]), Math.abs(b[2])) > 1e5
    )
      continue;
    out.push({
      a,
      b,
      d,
      l2,
      r0: Math.max(0, r0),
      r1: Math.max(0, r1),
      src: v,
      box: [
        Math.min(a[0], b[0]) - R,
        Math.min(a[1], b[1]) - R,
        Math.min(a[2], b[2]) - R,
        Math.max(a[0], b[0]) + R,
        Math.max(a[1], b[1]) + R,
        Math.max(a[2], b[2]) + R,
      ],
      taper: r0 !== r1,
    });
  }
  return out;
}
export function volD(V, x, y, z) {
  if (V.min) {
    const qx = Math.max(V.min[0] - x, x - V.max[0]),
      qy = Math.max(V.min[1] - y, y - V.max[1]),
      qz = Math.max(V.min[2] - z, z - V.max[2]);
    return qx < 0 && qy < 0 && qz < 0
      ? Math.max(qx, qy, qz)
      : Math.sqrt(sq(Math.max(qx, 0)) + sq(Math.max(qy, 0)) + sq(Math.max(qz, 0)));
  }
  const px = x - V.a[0],
    py = y - V.a[1],
    pz = z - V.a[2];
  if (V.l2 < 1e-12) return Math.sqrt(px * px + py * py + pz * pz) - Math.max(V.r0, V.r1);
  const D = V.d;
  let t = (px * D[0] + py * D[1] + pz * D[2]) / V.l2;
  const f = t < 0 ? 0 : t > 1 ? 1 : t;
  let best = Math.sqrt(sq(px - D[0] * f) + sq(py - D[1] * f) + sq(pz - D[2] * f)) - (V.r0 + (V.r1 - V.r0) * f);
  if (V.taper) {
    const L = Math.sqrt(V.l2),
      k = (V.r1 - V.r0) / L;
    if (Math.abs(k) < 0.95) {
      const perpD = Math.sqrt(Math.max(0, px * px + py * py + pz * pz - sq(t * L)));
      let u = t + (perpD * k) / Math.sqrt(1 - k * k) / L;
      u = u < 0 ? 0 : u > 1 ? 1 : u;
      best = Math.min(
        best,
        Math.sqrt(sq(px - D[0] * u) + sq(py - D[1] * u) + sq(pz - D[2] * u)) - (V.r0 + (V.r1 - V.r0) * u),
      );
    } else
      best = Math.min(
        best,
        Math.sqrt(px * px + py * py + pz * pz) - V.r0,
        Math.sqrt(sq(px - D[0]) + sq(py - D[1]) + sq(pz - D[2])) - V.r1,
      );
  }
  return best;
}
export const boxHit = (a, b, m = 0) =>
  a[0] - m <= b[3] && a[3] + m >= b[0] && a[1] - m <= b[4] && a[4] + m >= b[1] && a[2] - m <= b[5] && a[5] + m >= b[2];
export function unionBox(boxes, m = 0) {
  const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (const q of boxes)
    for (let k = 0; k < 3; k++) {
      b[k] = Math.min(b[k], q[k] - m);
      b[k + 3] = Math.max(b[k + 3], q[k + 3] + m);
    }
  return b;
}
export function killComp(model, c) {
  if (c.fixed) return 0;
  const st = [c.id];
  let n = 0;
  while (st.length) {
    const k = model.C[st.pop()];
    if (k.dead || k.fixed) continue;
    k.dead = true;
    n += k.cnt;
    if (k.kids) for (const j of k.kids) st.push(j);
    if (k.link) for (const j of k.link) st.push(j);
  }
  return n;
}
const PLAIN = new Set(['name', 'mat', 'material', 'geometry', 'instances', 'gen', 'settle', 'layer', 'giMode', 'kind']);
const CARRIED = new Set(['anchors', 'hosts']);
const isArr = (a) => (ArrayBuffer.isView(a) && !(a instanceof DataView)) || Array.isArray(a);
function payload(p, n) {
  const r = { keep: false, stable: false, side: [] };
  for (const k in p) {
    const a = p[k];
    if (PLAIN.has(k) || a == null || a === false) continue;
    if (CARRIED.has(k)) {
      r.keep = true;
      continue;
    }
    if (typeof a !== 'object') continue;
    r.keep = true;
    if (
      k !== 'perf' &&
      k !== 'lod' &&
      k !== 'lods' &&
      k !== 'meta' &&
      n > 1 &&
      isArr(a) &&
      a.length >= n &&
      (a.length === n || (!Array.isArray(a) && a.length % n === 0 && a.length / n <= 16))
    )
      r.side.push([k, a.length / n]);
    else if (k !== 'meta' || holdsData(a, 0)) r.stable = true;
  }
  return r;
}
const holdsData = (a, d) =>
  isArr(a)
    ? a.length > 16 || a.some((x) => x && typeof x === 'object')
    : !!a &&
      typeof a === 'object' &&
      (d > 3 || Object.values(a).some((x) => x && typeof x === 'object' && holdsData(x, d + 1)));
function pick(a, s, map, n) {
  if (Array.isArray(a)) return a.filter((_, i) => map[i] >= 0);
  const B = new a.constructor(n * s);
  for (let i = 0, L = map.length; i < L;) {
    if (map[i] < 0) {
      i++;
      continue;
    }
    let e = i + 1;
    while (e < L && map[e] >= 0) e++;
    if ((e - i) * s > 200) B.set(a.subarray(i * s, e * s), map[i] * s);
    else for (let j = i * s, w = map[i] * s; j < e * s; j++, w++) B[w] = a[j];
    i = e;
  }
  return B;
}
function deadTris(C, a, b, S) {
  let n = 0;
  for (let i = a; i < b; i++) if (C[i].dead && !C[i].fixed) n += S.ts[C[i].k + 1] - S.ts[C[i].k];
  const D = new Int32Array(n);
  n = 0;
  for (let i = a; i < b; i++)
    if (C[i].dead && !C[i].fixed) {
      const s = S.ts[C[i].k],
        e = S.ts[C[i].k + 1];
      for (let j = s; j < e; j++) D[n++] = S.T[j];
    }
  return D.sort();
}
function dropTris(I, D) {
  const J = new I.constructor(I.length - D.length * 3);
  let w = 0,
    t = 0;
  for (let i = 0; i <= D.length; i++) {
    const e = i < D.length ? D[i] : I.length,
      n = e - t;
    if (n > 600) {
      J.set(I.subarray(t, e), w);
      w += n;
    } else for (let k = t; k < e; k++) J[w++] = I[k];
    t = e + 3;
  }
  return J;
}
export function writeBack(model) {
  const out = new Map(),
    C = model.C;
  model.meshes.forEach((m, mi) => {
    if (m.fixed) return;
    const end = mi + 1 < model.meshes.length ? model.meshes[mi + 1].c0 : C.length;
    let anyDead = false;
    for (let i = m.c0; i < end; i++)
      if (!C[i].fixed && C[i].dead) {
        anyDead = true;
        break;
      }
    if (!anyDead) return;
    const part = { ...m.part };
    if (m.inst) {
      const M = m.M.slice(),
        n = M.length / 16;
      let gone = 0;
      const dead = [];
      for (let i = m.c0; i < end; i++) {
        const c = C[i];
        if (!c.fixed && c.dead) {
          dead.push(c.k);
          gone++;
        }
      }
      part.instances = M;
      if (gone) {
        const L = payload(m.part, n);
        if (!L.keep && gone === n) {
          out.set(m.pi, null);
          return;
        }
        if (L.stable || gone === n)
          for (const k of dead) for (const j of [0, 1, 2, 4, 5, 6, 8, 9, 10]) M[k * 16 + j] = 0;
        else {
          const map = new Int32Array(n);
          for (const k of dead) map[k] = -1;
          let w = 0;
          for (let k = 0; k < n; k++) if (map[k] >= 0) map[k] = w++;
          part.instances = pick(M, 16, map, w);
          for (const [k, s] of L.side) part[k] = pick(m.part[k], s, map, w);
        }
      }
      out.set(m.pi, part);
      return;
    }
    const g = { ...m.src },
      S = m.S,
      nv = g.position.length / 3;
    part.geometry = g;
    if (anyDead) {
      const L = payload(m.part, nv),
        I = g.index;
      const D = deadTris(C, m.c0, end, S);
      const ni = I.length - D.length * 3;
      if (L.stable || !ni) {
        g.position = g.position.slice();
        for (let i = m.c0; i < end; i++) {
          const c = C[i];
          if (!c.dead || c.fixed) continue;
          const f = S.V[S.vs[c.k]] * 3,
            P = g.position;
          for (let j = S.vs[c.k]; j < S.vs[c.k + 1]; j++) {
            const s = S.V[j] * 3;
            P[s] = P[f];
            P[s + 1] = P[f + 1];
            P[s + 2] = P[f + 2];
          }
        }
      }
      if (ni) g.index = dropTris(I, D);
    }
    out.set(m.pi, part);
  });
  const edits = new Map();
  for (const a of model.ties || []) {
    const c = C[a.c];
    if (c.fixed || !c.dead) continue;
    const k = a.pi + a.key;
    let e = edits.get(k);
    if (!e) {
      const p = out.get(a.pi) || { ...model.parts[a.pi] };
      if (out.get(a.pi) === null) continue;
      out.set(a.pi, p);
      p[a.key] = p[a.key].slice();
      edits.set(k, (e = p[a.key]));
    }
    e[a.i] = null;
  }
  for (const [k, e] of edits) {
    const pi = parseInt(k),
      key = k.slice(String(pi).length);
    out.get(pi)[key] = e.filter((x) => x !== null);
  }
  const res = [];
  model.parts.forEach((p, i) => {
    if (!out.has(i)) res.push(p);
    else if (out.get(i)) res.push(out.get(i));
  });
  return res;
}
