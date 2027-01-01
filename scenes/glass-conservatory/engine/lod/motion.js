const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const geoOf = (x) => (x && x.geometry && !x.position ? x.geometry : x);
const nvOf = (g) => (g && g.position ? (g.position.length / 3) | 0 : 0);
const isAir = (w) => w >= 3.5 && w < 7.5;
const moving = (W, o) => W[o] > 0 || W[o + 2] > 0;
const legacyClass = (w) => Math.floor(clamp(w, 0, 1) * 15.999);
const legacyAlong = (w) => {
  const x = clamp(w, 0, 1) * 16;
  return clamp((x - Math.floor(x) - 0.04) / 0.92, 0, 1);
};
const legacyW = (k, s) => (k + 0.04 + 0.92 * clamp(s, 0, 1)) / 16;

const FOLIAGE =
  /^(foliage|leaf|leaves|plant|plants|fern|flower|flowers|bloom|petal|cover|groundcover|ground cover|grass|blade|bladecut|tree|frond|vine|hrbloom|leafbloom|veg|vegetation|aggregate)/i;

function scan(g, key, c) {
  const D = g[key],
    nv = nvOf(g);
  if (!D || !ArrayBuffer.isView(D) || !nv) return null;
  const st = D.length / nv;
  if (!Number.isInteger(st) || c >= st) return null;
  const I = g.index,
    n = I ? (I.length / 3) | 0 : (nv / 3) | 0;
  if (!n) return null;
  const step = Math.max(1, (n / 3000) | 0);
  let lo = Infinity,
    hi = -Infinity,
    cnt = 0,
    vary = 0,
    varyInt = 0,
    ints = 0,
    distinct = 0,
    first;
  for (let t = 0; t < n; t += step) {
    const a = D[(I ? I[t * 3] : t * 3) * st + c],
      b = D[(I ? I[t * 3 + 1] : t * 3 + 1) * st + c],
      d = D[(I ? I[t * 3 + 2] : t * 3 + 2) * st + c];
    if (a < lo) lo = a;
    if (a > hi) hi = a;
    if (cnt === 0) first = a;
    else if (a !== first) distinct++;
    cnt++;
    if (a !== b || a !== d) {
      vary++;
      const f = Math.floor(a + 0.005);
      if (f !== Math.floor(b + 0.005) || f !== Math.floor(d + 0.005)) varyInt++;
    }
    if (Number.isInteger(a)) ints++;
  }
  return { lo, hi, vary: vary / cnt, varyInt: varyInt / cnt, ints: ints / cnt, flat: distinct === 0 && vary === 0, st };
}

function windKind(g) {
  const W = g.wind,
    nv = nvOf(g);
  if (!W || W.length !== nv * 4) return 'none';
  let air = 0,
    leg = 0,
    neg = 0;
  const step = Math.max(1, (nv / 4000) | 0);
  for (let v = 0; v < nv; v += step) {
    const o = v * 4,
      w = W[o + 3];
    if (W[o] < -0.5 || W[o + 2] < -0.5) neg++;
    else if (moving(W, o)) {
      if (w >= 1.5) air++;
      else leg++;
    }
  }
  return air ? 'air' : neg ? 'coded' : leg ? 'legacy' : 'still';
}

function guessKind(g) {
  const k = windKind(g);
  if (k === 'air' || k === 'legacy') {
    const z = scan(g, 'extra', 2),
      x = scan(g, 'extra', 0);
    if (
      z &&
      x &&
      z.hi <= 1 &&
      x.ints === 1 &&
      x.hi <= 4 &&
      scan(g, 'extra', 3)?.vary === 0 &&
      (scan(g, 'wind', 2)?.hi ?? 0) === 0
    )
      return 'bark';
    return 'foliage';
  }
  const z = scan(g, 'extra', 2);
  return z && z.lo >= 32 && z.vary < 0.02 && k !== 'coded' ? 'foliage' : 'hard';
}

export function defaultKeep(geometry, kind, opts = {}) {
  const g = geoOf(geometry);
  if (!g || !nvOf(g)) return [];
  const nv = nvOf(g),
    K = String(kind || (geometry && geometry.mat) || guessKind(g));
  const out = [],
    suf = !!opts.suffix;
  const add = (c, s) => {
    const n = suf && s ? c + ':' + s : c;
    if (!out.some((o) => o.split(':')[0] === c)) out.push(n);
  };
  const has = (k, n) => g[k] && ArrayBuffer.isView(g[k]) && g[k].length === nv * n;
  const wk = windKind(g);
  const skin = () => {
    if (has('skin', 2)) add('skin.x');
    else if (has('skin', 3) || has('skin', 4)) {
      add('skin.x');
      add('skin.y');
    }
    if (has('bind', 3) || has('bind', 4)) {
      add('bind.x');
      add('bind.y');
    }
  };
  const wind = () => {
    if (wk === 'air') {
      add('wind.y');
      add('wind.w', 'air');
    } else if (wk === 'legacy') {
      add('wind.y');
      add('wind.w', 'class');
    }
  };
  if (/^skin/i.test(K) || opts.skinned) {
    if (has('wind', 4)) {
      add('wind.x');
      add('wind.y');
    }
    if (has('extra', 4)) {
      const x = scan(g, 'extra', 0),
        y = scan(g, 'extra', 1),
        z = scan(g, 'extra', 2);
      if (z.hi >= 32 || x.ints > 0.5) {
        add('extra.x', 'int');
        if (y.hi >= 1.5) add('extra.y', 'int');
        add('extra.z');
      } else add('extra.z', 'int');
    }
    skin();
    return out;
  }
  if (FOLIAGE.test(K)) {
    wind();
    if (has('extra', 4)) {
      add('extra.x', 'int');
      const y = scan(g, 'extra', 1),
        z = scan(g, 'extra', 2),
        w = scan(g, 'extra', 3);
      if (y && (y.hi >= 1.5 || y.lo < -1.5)) add('extra.y', 'int');
      if (z && !z.flat) add('extra.z', z.vary > 0.03 ? 'int' : '');
      if (w && (w.hi > 1.001 || w.lo < -0.001) && w.varyInt < 0.02) add('extra.w', 'int');
    }
    skin();
    return out;
  }
  if (/^glass/i.test(K)) {
    if (has('extra', 4)) for (const c of 'xyzw') add('extra.' + c);
    return out;
  }
  if (/^(bark|trunk|stem)/i.test(K)) {
    wind();
    if (has('extra', 4)) {
      add('extra.x', 'int');
      add('extra.w');
    }
    skin();
    return out;
  }
  if (has('extra', 4)) {
    const e = [0, 1, 2, 3].map((c) => scan(g, 'extra', c));
    if (e[0]) {
      if (e[3].vary < 0.02 && !e[3].flat) add('extra.w');
      else if (e[3].hi > 1.001 && e[3].varyInt < 0.02) add('extra.w', 'int');
      if (e[0].hi > 1.001 && e[0].varyInt < 0.02) add('extra.x', 'int');
      else if (e[0].ints === 1 && e[0].vary === 0 && !e[0].flat) add('extra.x', 'int');
      for (const c of [1, 2])
        if ((e[c].hi > 1.001 || e[c].lo < -0.001) && e[c].vary < 0.02 && !e[c].flat)
          add('extra.' + 'xyzw'[c], e[c].ints === 1 ? '' : 'int');
    }
  }
  if (wk === 'air' || wk === 'legacy') wind();
  else if (has('wind', 4)) {
    const w = [0, 1, 2, 3].map((c) => scan(g, 'wind', c));
    if (w[0]) {
      if (w[0].lo < -0.5 && !w[0].flat && w[0].varyInt < 0.02) add('wind.x', w[0].vary < 0.02 ? '' : 'int');
      if (w[2].lo < -0.5 && !w[2].flat && w[2].vary < 0.02) add('wind.z');
      else if (w[2].hi >= 1 && w[2].ints === 1 && w[2].vary === 0 && !w[2].flat) add('wind.z');
      if (w[1].hi > 2 && w[1].vary < 0.02 && !w[1].flat) add('wind.y');
      if ((w[3].hi > 1.001 || w[3].lo < -0.001) && !w[3].flat && w[3].varyInt < 0.02)
        add('wind.w', w[3].vary < 0.02 ? '' : 'int');
    }
  }
  skin();
  return out;
}

const LEG = [0.07, 0.11, 0.2, 0.09, 0.08, 0.06, 0.09, 0.11, 0.17, 0.2, 0.2, 0.1, 0.15, 0.22, 0.26, 0.07];
const LEGP = [0.34, 0.35, 0.12, 0.25, 0.12, 0.22, 0.29, 0.25, 0.4, 0.39, 0.4, 0.22, 0.32, 0.42, 0.44, 0.16];
const TURN = [0.36, 0.32, 0.4, 0.4, 0.24, 0.3, 0.2, 0.15];

export function motionPad(geometry, opts = {}) {
  const g = geoOf(geometry),
    W = g && g.wind,
    nv = nvOf(g);
  if (!W || W.length !== nv * 4 || opts.skinned) return 0.01;
  const I = g.index,
    n = I ? I.length : nv,
    T = opts.table && opts.table.length >= 16 ? opts.table : null;
  let sw = 0,
    fl = 0,
    air = false,
    lily = false,
    pad = 0,
    lastLimb = -1,
    lastK = -1,
    kMax = 0;
  const seen = T ? new Set() : null;
  const flush = () => {
    if (lastK >= 0) pad = Math.max(pad, LEG[lastK] * clamp(kMax / LEGP[lastK], 0.3, 1.6) * 1.6);
  };
  for (let i = 0; i < n; i++) {
    const o = (I ? I[i] : i) * 4,
      x = W[o],
      z = W[o + 2],
      w = W[o + 3];
    if (!(x > 0 || z > 0)) continue;
    if (x > sw) sw = x;
    if (z > fl) fl = z;
    if (w >= 7.5) {
      lily = true;
      continue;
    }
    if (w >= 3.5) {
      air = true;
      if (T) {
        const id = Math.round(W[o + 1]) - 2;
        if (id !== lastLimb) {
          lastLimb = id;
          if (!seen.has(id) && id >= 0 && id * 16 + 15 < T.length) {
            seen.add(id);
            pad = Math.max(pad, limbReach(T, id, 0));
          }
        }
      }
      continue;
    }
    if (w >= 1.5) {
      air = true;
      continue;
    }
    const k = legacyClass(w);
    if (k !== lastK) {
      flush();
      lastK = k;
      kMax = 0;
    }
    if (x > kMax) kMax = x;
  }
  flush();
  if (!(sw > 0 || fl > 0)) return 0.01;
  const s = Math.max(sw, 0.01),
    flutter = fl > 0 ? 0.05 * Math.min(fl * 1.6 + 0.03, 0.6) * 1.6 : 0;
  if (opts.air === false && !air) return Math.min(0.4, 0.1 + s * 0.37);
  if (lily && !air && lastK < 0) return 0.1;
  if (air && !T) return Math.min(0.45, 0.2 + s * 0.6);
  return clamp(Math.max(pad + flutter, air ? 0.03 : Math.min(0.4, 0.1 + s * 0.37)), 0.03, 0.45);
}
function limbReach(T, id, depth) {
  const o = id * 16,
    L = T[o + 3],
    amp = T[o + 7],
    kind = Math.min(7, Math.round(T[o + 8]) >> 3),
    par = Math.round(T[o + 12]) - 1;
  let r = Math.min(amp * 2.2, Math.max(TURN[kind] * Math.max(L, 0.15) * (par >= 0 ? 0.7 : 1), 0.002));
  if (kind === 5) r *= 2;
  if (par >= 0 && depth < 2 && par * 16 + 15 < T.length) r += limbReach(T, par, depth + 1) * (0.4 + 0.6 * T[o + 13]);
  return r;
}

class Grid {
  constructor(P, n, cell) {
    this.P = P;
    this.n = n;
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = P[i * 3],
        y = P[i * 3 + 1],
        z = P[i * 3 + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    const ext = Math.max(x1 - x0, y1 - y0, z1 - z0, 1e-3);
    cell = Math.max(cell, ext / 96);
    this.cell = cell;
    this.o = [x0, y0, z0];
    const d = (this.d = [
      Math.floor((x1 - x0) / cell) + 1,
      Math.floor((y1 - y0) / cell) + 1,
      Math.floor((z1 - z0) / cell) + 1,
    ]);
    const nc = d[0] * d[1] * d[2],
      cnt = (this.start = new Int32Array(nc + 1)),
      ci = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const c = this.at(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      ci[i] = c;
      cnt[c + 1]++;
    }
    for (let c = 0; c < nc; c++) cnt[c + 1] += cnt[c];
    const fill = cnt.slice(0, nc);
    this.items = new Int32Array(n);
    this.Q = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const q = fill[ci[i]]++;
      this.items[q] = i;
      this.Q[q * 3] = P[i * 3];
      this.Q[q * 3 + 1] = P[i * 3 + 1];
      this.Q[q * 3 + 2] = P[i * 3 + 2];
    }
    this.slot = new Int32Array(n);
    for (let q = 0; q < n; q++) this.slot[this.items[q]] = q;
    this.dist = Infinity;
  }
  cx(v, a) {
    return Math.floor((v - this.o[a]) / this.cell);
  }
  at(x, y, z) {
    return (this.cx(z, 2) * this.d[1] + this.cx(y, 1)) * this.d[0] + this.cx(x, 0);
  }
  near(x, y, z, r, hint = -1) {
    const { Q, d, start, cell } = this,
      nx = d[0],
      ny = d[1],
      nz = d[2];
    const fx = (x - this.o[0]) / cell,
      fy = (y - this.o[1]) / cell,
      fz = (z - this.o[2]) / cell;
    const ix = Math.floor(fx),
      iy = Math.floor(fy),
      iz = Math.floor(fz);
    const out = Math.max(0, -ix, ix - nx + 1, -iy, iy - ny + 1, -iz, iz - nz + 1);
    let best = -1,
      bd = r * r;
    if (hint >= 0) {
      const dx = Q[hint * 3] - x,
        dy = Q[hint * 3 + 1] - y,
        dz = Q[hint * 3 + 2] - z,
        dd = dx * dx + dy * dy + dz * dz;
      if (dd < bd) {
        bd = dd;
        best = hint;
      }
    }
    const maxRing = Math.min(Math.ceil(Math.sqrt(bd) / cell) + 1, out + Math.max(nx, ny, nz));
    for (let ring = out; ring <= maxRing; ring++) {
      if (ring > 0) {
        const lim = (ring - 1) * cell;
        if (lim * lim > bd) break;
      }
      const za = Math.max(0, iz - ring),
        zb = Math.min(nz - 1, iz + ring),
        ya = Math.max(0, iy - ring),
        yb = Math.min(ny - 1, iy + ring),
        xa = Math.max(0, ix - ring),
        xb = Math.min(nx - 1, ix + ring);
      for (let k = za; k <= zb; k++) {
        const kz = k === iz - ring || k === iz + ring,
          gz = k > fz ? k - fz : fz > k + 1 ? fz - k - 1 : 0;
        for (let j = ya; j <= yb; j++) {
          const full = kz || j === iy - ring || j === iy + ring,
            row = (k * ny + j) * nx,
            gy = j > fy ? j - fy : fy > j + 1 ? fy - j - 1 : 0,
            gyz = gy * gy + gz * gz;
          if (gyz * cell * cell > bd) continue;
          for (let i = xa; i <= xb; i++) {
            if (!full && i > ix - ring && i < ix + ring) {
              i = ix + ring - 1;
              continue;
            }
            const c = row + i,
              e = start[c + 1];
            let q = start[c];
            if (q === e) continue;
            const gx = i > fx ? i - fx : fx > i + 1 ? fx - i - 1 : 0;
            if ((gyz + gx * gx) * cell * cell > bd) continue;
            for (; q < e; q++) {
              const dx = Q[q * 3] - x,
                dy = Q[q * 3 + 1] - y,
                dz = Q[q * 3 + 2] - z,
                dd = dx * dx + dy * dy + dz * dz;
              if (dd < bd) {
                bd = dd;
                best = q;
              }
            }
          }
        }
      }
    }
    this.dist = Math.sqrt(bd);
    return best;
  }
}

const STILL = 0,
  AIR = 1,
  LEGACY = 2,
  RAW = 3,
  FIXED = 4,
  BONE = 5;

function gather(source) {
  const list = (Array.isArray(source) ? source : [source])
    .filter(Boolean)
    .map((p) => {
      const g = geoOf(p);
      if (!g || !g.position) return null;
      const skin = g.skin && g.skin !== true ? g.skin : p !== g && p.skin && p.skin !== true ? p.skin : null;
      const bind = g.bind || (p !== g ? p.bind : null);
      return { g, skin, bind: ArrayBuffer.isView(bind) ? bind : null, inst: !!(p !== g && p.instances) };
    })
    .filter(Boolean);
  if (!list.length) return null;
  let nv = 0,
    ni = 0;
  for (const { g } of list) {
    const n = nvOf(g);
    nv += n;
    ni += g.index ? g.index.length : n;
  }
  const P = new Float32Array(nv * 3),
    I = new Uint32Array(ni);
  const W = list.some((e) => e.g.wind && e.g.wind.length === nvOf(e.g) * 4) ? new Float32Array(nv * 4) : null;
  const E = list.every((e) => e.g.extra && e.g.extra.length === nvOf(e.g) * 4) ? new Float32Array(nv * 4) : null;
  const cat = (key) => {
    const f = list.find((e) => ArrayBuffer.isView(e[key]));
    if (!f) return null;
    const st = f[key].length / nvOf(f.g);
    if (!Number.isInteger(st) || st < 1) return null;
    const A = new Float32Array(nv * st);
    if (st === 2) for (let i = 0; i < nv; i++) A[i * 2] = -1;
    let o = 0;
    for (const e of list) {
      const n = nvOf(e.g);
      if (e[key] && e[key].length === n * st) A.set(e[key], o * st);
      o += n;
    }
    return { A, st, type: f[key].constructor };
  };
  let v = 0,
    i = 0;
  for (const { g } of list) {
    const n = nvOf(g);
    P.set(g.position, v * 3);
    if (W && g.wind && g.wind.length === n * 4) W.set(g.wind, v * 4);
    if (E) E.set(g.extra, v * 4);
    if (g.index) {
      for (let j = 0; j < g.index.length; j++) I[i + j] = g.index[j] + v;
      i += g.index.length;
    } else {
      for (let j = 0; j < n; j++) I[i + j] = v + j;
      i += n;
    }
    v += n;
  }
  const objSkin =
    list.length === 1 && list[0].skin && !ArrayBuffer.isView(list[0].skin) && typeof list[0].skin === 'object'
      ? list[0].skin
      : null;
  return { P, I, W, E, nv, skin: cat('skin'), bind: cat('bind'), objSkin, inst: list.some((e) => e.inst) };
}

function isRaw(W, nv) {
  const seen = new Map();
  let n = 0,
    odd = 0,
    mixed = 0;
  const step = Math.max(1, (nv / 20000) | 0);
  for (let v = 0; v < nv; v += step) {
    const o = v * 4;
    if (!moving(W, o) || W[o + 3] >= 1.5) continue;
    const w = W[o + 3],
      x = w * 16,
      k = Math.floor(x),
      f = x - k;
    n++;
    if (w <= 0 || w >= 1 || f < 0.035 || f > 0.965) odd++;
    const key = Math.round(W[o + 1] * 4096),
      e = seen.get(key);
    if (e === undefined) seen.set(key, k);
    else if (e !== k) mixed++;
  }
  return n > 0 && (odd > n * 0.02 || mixed > n * 0.05);
}

function groupsOf(S, opts) {
  const { W, nv, skin, bind } = S;
  const grp = new Int32Array(nv),
    s = new Float32Array(nv),
    G = [];
  const index = new Map();
  const get = (key, make) => {
    let i = index.get(key);
    if (i === undefined) {
      i = G.length;
      index.set(key, i);
      G.push({ i, ...make() });
    }
    return i;
  };
  get('still', () => ({ mode: STILL, id: -1, rep: -1 }));
  const raw = W && !opts.skinned && (opts.raw ?? isRaw(W, nv));
  const bySkin = (!W || !anyMoving(W, nv)) && (skin || bind) ? skin || bind : null;
  let lastKey = NaN,
    lastG = 0,
    lastMode = -1;
  for (let v = 0; v < nv; v++) {
    let mode = STILL,
      key = 0,
      id = -1,
      val = 0;
    if (bySkin) {
      const { A, st } = bySkin,
        o = v * st;
      if (st === 2) {
        id = A[o];
        if (id !== -1) {
          mode = FIXED;
          key = id;
          val = A[o + 1];
        }
      } else if (st >= 3) {
        id = A[o + 2] >= 0.5 ? A[o] : A[o + 1];
        mode = BONE;
        key = id;
      } else {
        id = A[o];
        mode = FIXED;
        key = id;
      }
    } else if (W) {
      const o = v * 4,
        x = W[o],
        y = W[o + 1],
        z = W[o + 2],
        w = W[o + 3];
      if (opts.skinned) {
        mode = BONE;
        id = key = z >= 0.5 ? x : y;
      } else if (x > 0 || z > 0) {
        if (isAir(w)) {
          mode = AIR;
          id = key = Math.round(y) - 2;
          val = clamp((w - 4) * 5, 0, 1);
        } else if (w >= 1.5) {
          mode = FIXED;
          key = y * 33554432 + w;
          id = y;
        } else if (raw) {
          mode = RAW;
          id = key = Math.round(y * 4096);
          val = w;
        } else {
          mode = LEGACY;
          const k = legacyClass(w);
          id = Math.round(y * 4096);
          key = id * 16 + k;
          val = legacyAlong(w);
        }
      }
    }
    let gi = 0;
    if (mode !== STILL) {
      if (key === lastKey && mode === lastMode) gi = lastG;
      else {
        const kk = mode === AIR ? key : mode + ':' + key;
        gi = get(kk, () => ({
          mode,
          id,
          rep: v,
          cls: mode === LEGACY ? legacyClass(W[v * 4 + 3]) : 0,
          y: W ? W[v * 4 + 1] : 0,
        }));
        lastKey = key;
        lastMode = mode;
        lastG = gi;
      }
    } else if (G[0].rep < 0) G[0].rep = v;
    grp[v] = gi;
    s[v] = val;
  }
  return { grp, s, G, raw, bySkin: !!bySkin };
}
function anyMoving(W, nv) {
  for (let v = 0; v < nv; v++) if (moving(W, v * 4)) return true;
  return false;
}

function samples(S, grp, spacing) {
  const { P, I, nv } = S;
  const used = new Uint8Array(nv);
  for (let i = 0; i < I.length; i++) used[I[i]] = 1;
  let n = 0;
  for (let v = 0; v < nv; v++) n += used[v];
  if (!n) {
    used.fill(1);
    n = nv;
  }
  if (n > 20000) {
    const inv = 1 / (spacing * 0.35),
      seen = new Set();
    n = 0;
    for (let v = 0; v < nv; v++) {
      if (!used[v]) continue;
      const k =
        (((Math.floor(P[v * 3] * inv) & 4095) * 4096 + (Math.floor(P[v * 3 + 1] * inv) & 4095)) * 4096 +
          (Math.floor(P[v * 3 + 2] * inv) & 4095)) *
          16384 +
        (grp[v] & 16383);
      if (seen.has(k)) used[v] = 0;
      else {
        seen.add(k);
        n++;
      }
    }
  }
  const extra = [];
  const cap = Math.max(20000, n);
  for (let t = 0; t + 2 < I.length && extra.length < cap * 4; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    if (grp[a] !== grp[b] || grp[a] !== grp[c]) continue;
    const A = a * 3,
      B = b * 3,
      C = c * 3;
    const l = Math.max(
      Math.hypot(P[A] - P[B], P[A + 1] - P[B + 1], P[A + 2] - P[B + 2]),
      Math.hypot(P[A] - P[C], P[A + 1] - P[C + 1], P[A + 2] - P[C + 2]),
      Math.hypot(P[C] - P[B], P[C + 1] - P[B + 1], P[C + 2] - P[B + 2]),
    );
    if (l <= spacing * 1.5) continue;
    const k = Math.min(4, Math.ceil(l / spacing));
    for (let i = 0; i <= k; i++)
      for (let j = 0; j <= k - i; j++) {
        if ((i === 0 || i === k) && (j === 0 || j === k)) continue;
        if ((i === 0 && a > b) || (j === 0 && a > c) || (i + j === k && b > c)) continue;
        extra.push(t, i / k, j / k, 0);
      }
  }
  const m = n + extra.length / 4;
  const Q = new Float32Array(m * 3),
    va = new Int32Array(m),
    vb = new Int32Array(m),
    vc = new Int32Array(m),
    wb = new Float32Array(m),
    wc = new Float32Array(m),
    g = new Int32Array(m);
  let o = 0;
  for (let v = 0; v < nv; v++)
    if (used[v]) {
      Q[o * 3] = P[v * 3];
      Q[o * 3 + 1] = P[v * 3 + 1];
      Q[o * 3 + 2] = P[v * 3 + 2];
      va[o] = vb[o] = vc[o] = v;
      g[o++] = grp[v];
    }
  for (let e = 0; e < extra.length; e += 4) {
    const t = extra[e],
      u = extra[e + 1],
      w = extra[e + 2],
      a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    for (let k = 0; k < 3; k++) Q[o * 3 + k] = P[a * 3 + k] * (1 - u - w) + P[b * 3 + k] * u + P[c * 3 + k] * w;
    va[o] = a;
    vb[o] = b;
    vc[o] = c;
    wb[o] = u;
    wc[o] = w;
    g[o++] = grp[a];
  }
  return { Q, va, vb, vc, wb, wc, g, m };
}

function piecesOf(g, nv, given) {
  const I = g.index,
    P = g.position,
    par = new Int32Array(nv);
  for (let v = 0; v < nv; v++) par[v] = v;
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  const join = (a, b) => {
    a = find(a);
    b = find(b);
    if (a < b) par[b] = a;
    else if (b < a) par[a] = b;
  };
  if (given && given.length >= nv) {
    const first = new Map();
    for (let v = 0; v < nv; v++) {
      const k = given[v],
        f = first.get(k);
      if (f === undefined) first.set(k, v);
      else join(f, v);
    }
  } else if (I) {
    for (let i = 0; i + 2 < I.length; i += 3) {
      join(I[i], I[i + 1]);
      join(I[i], I[i + 2]);
    }
    const F = P instanceof Float32Array ? P : Float32Array.from(P),
      U = new Uint32Array(F.buffer, F.byteOffset, F.length);
    let cap = 1024;
    while (cap < nv * 1.5) cap *= 2;
    const tab = new Int32Array(cap).fill(-1),
      w = new Int32Array(nv),
      mask = cap - 1;
    let dup = false;
    const isD = new Uint8Array(nv);
    for (let v = 0; v < nv; v++) {
      let h = Math.imul(U[v * 3], 73856093) ^ Math.imul(U[v * 3 + 1], 19349663) ^ Math.imul(U[v * 3 + 2], 83492791);
      h = (h ^ (h >>> 15)) & mask;
      for (;;) {
        const q = tab[h];
        if (q < 0) {
          tab[h] = v;
          w[v] = v;
          break;
        }
        if (U[q * 3] === U[v * 3] && U[q * 3 + 1] === U[v * 3 + 1] && U[q * 3 + 2] === U[v * 3 + 2]) {
          w[v] = q;
          isD[q] = 1;
          dup = true;
          break;
        }
        h = (h + 1) & mask;
      }
    }
    if (dup) {
      const E = new Map(),
        M = nv + 1;
      for (let i = 0; i + 2 < I.length; i += 3)
        for (let k = 0; k < 3; k++) {
          const a = I[i + k],
            b = I[i + ((k + 1) % 3)],
            wa = w[a],
            wb = w[b];
          if (wa === wb || !isD[wa] || !isD[wb]) continue;
          const key = wa < wb ? wa * M + wb : wb * M + wa,
            p = E.get(key);
          if (p === undefined) E.set(key, a);
          else join(a, p);
        }
    }
  }
  const id = new Int32Array(nv),
    root = new Int32Array(nv).fill(-1);
  let np = 0;
  for (let v = 0; v < nv; v++) {
    const r = find(v);
    if (root[r] < 0) root[r] = np++;
    id[v] = root[r];
  }
  const start = new Int32Array(np + 1);
  for (let v = 0; v < nv; v++) start[id[v] + 1]++;
  for (let p = 0; p < np; p++) start[p + 1] += start[p];
  const fill = start.slice(0, np),
    verts = new Int32Array(nv);
  for (let v = 0; v < nv; v++) verts[fill[id[v]]++] = v;
  return { id, np, start, verts };
}

export function bindMotion(dense, source, opts = {}) {
  opts = opts || {};
  const g = geoOf(dense),
    nv = nvOf(g);
  if (!nv) return dense;
  if (dense !== g) {
    if (dense.air && typeof dense.air === 'object') {
      const { from, ...rest } = dense.air;
      opts = { ...rest, ...opts };
      if (!source) source = from;
    }
    if (!source && dense.j8src) source = dense.j8src;
  }
  if (opts.binder && typeof opts.binder.bind === 'function') {
    const r = opts.binder.bind(g, opts);
    if (opts.stats && r) Object.assign(opts.stats, r);
    return dense;
  }
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  const S = gather(source);
  if (!S || !S.nv || (!S.W && !S.skin && !S.bind && !S.objSkin)) {
    if (opts.stats) Object.assign(opts.stats, { verts: nv, bound: 0, missed: nv, pieces: 0, limbs: 0, ms: 0 });
    return dense;
  }
  const { grp, s: SS, G, bySkin } = groupsOf(S, opts);
  const P = g.position,
    reach = opts.reach ?? 0.3,
    rigid = opts.rigid !== false;
  const src = opts.src && opts.src.length >= nv ? opts.src : null;
  const limbIn =
    typeof opts.limb === 'number'
      ? new Int32Array(nv).fill(opts.limb)
      : opts.limb && opts.limb.length >= nv
        ? opts.limb
        : null;
  const sIn =
    typeof opts.s === 'number' ? new Float32Array(nv).fill(opts.s) : opts.s && opts.s.length >= nv ? opts.s : null;
  const limbs = limbTable(opts);
  let order = null;
  if (limbIn) {
    const byId = new Map(),
      hasAir = G.some((e) => e.mode === AIR) || !!(opts.limbs && opts.limbs.length);
    for (const q of G) if (q.mode === AIR || (!hasAir && q.mode !== STILL)) byId.set(q.id, q.i);
    if (opts.limbs && opts.limbs.length)
      order = opts.limbs.map((l) => {
        const id = typeof l === 'number' ? l : l.id;
        let i = byId.get(id);
        if (i === undefined && id >= 0) {
          i = G.length;
          G.push({ i, mode: AIR, id, rep: -1, y: 2 + id, cls: 0 });
          byId.set(id, i);
        }
        return i ?? 0;
      });
    else {
      const ok = new Set(byId.values()),
        used = new Uint8Array(S.nv),
        seen = new Set();
      order = [];
      for (let i = 0; i < S.I.length; i++) used[S.I[i]] = 1;
      for (let v = 0; v < S.nv; v++) {
        const q = grp[v];
        if (used[v] && ok.has(q) && !seen.has(q)) {
          seen.add(q);
          order.push(q);
        }
      }
    }
  }
  const pc = piecesOf(g, nv, opts.pieces);
  const vg = new Int32Array(nv),
    A = new Int32Array(nv).fill(-1),
    B = new Int32Array(nv),
    C = new Int32Array(nv),
    WB = new Float32Array(nv),
    WC = new Float32Array(nv),
    vs = new Float32Array(nv);
  let bound = 0,
    missed = 0;
  let smp = null,
    grid = null,
    perGroup = null;
  const spacing = clamp(reach / 8, 0.01, 0.05);
  const lookup = () => {
    if (grid) return;
    smp = samples(S, grp, spacing);
    grid = new Grid(smp.Q, smp.m, Math.max(spacing * 0.8, 0.015));
  };
  const nearG = (x, y, z, r, h = -1) => {
    const q = grid.near(x, y, z, r, h >= 0 ? grid.slot[h] : -1);
    return q < 0 ? -1 : grid.items[q];
  };
  const groupGrid = (gi) => {
    perGroup ||= new Map();
    let e = perGroup.get(gi);
    if (e) return e;
    if (!perGroup.has(-1)) {
      const cnt = new Int32Array(G.length + 1);
      for (let i = 0; i < smp.m; i++) cnt[smp.g[i] + 1]++;
      for (let i = 0; i < G.length; i++) cnt[i + 1] += cnt[i];
      const f = cnt.slice(0, G.length),
        L = new Int32Array(smp.m);
      for (let i = 0; i < smp.m; i++) L[f[smp.g[i]]++] = i;
      perGroup.set(-1, { cnt, L });
    }
    const { cnt, L } = perGroup.get(-1);
    if (gi >= G.length || gi + 1 >= cnt.length || cnt[gi + 1] === cnt[gi]) {
      perGroup.set(gi, (e = { none: true }));
      return e;
    }
    const ids = L.subarray(cnt[gi], cnt[gi + 1]),
      Q = new Float32Array(ids.length * 3);
    for (let i = 0; i < ids.length; i++) for (let k = 0; k < 3; k++) Q[i * 3 + k] = smp.Q[ids[i] * 3 + k];
    perGroup.set(gi, (e = { ids, hint: -1, cache: new Map(), grid: new Grid(Q, ids.length, Math.max(spacing, 0.02)) }));
    return e;
  };
  const take = (v, i) => {
    A[v] = smp.va[i];
    B[v] = smp.vb[i];
    C[v] = smp.vc[i];
    WB[v] = smp.wb[i];
    WC[v] = smp.wc[i];
    vg[v] = smp.g[i];
    vs[v] = SS[A[v]] * (1 - WB[v] - WC[v]) + SS[B[v]] * WB[v] + SS[C[v]] * WC[v];
  };
  const exact = (v, u) => {
    A[v] = B[v] = C[v] = u;
    WB[v] = WC[v] = 0;
    vg[v] = grp[u];
    vs[v] = SS[u];
  };
  const inv = 1 / (spacing * 0.4);
  const inGroup = (v, gi, cached) => {
    lookup();
    const e = groupGrid(gi);
    if (e.none) {
      vg[v] = gi;
      A[v] = -1;
      return false;
    }
    const x = P[v * 3],
      y = P[v * 3 + 1],
      z = P[v * 3 + 2];
    if (cached) {
      const ix = Math.floor(x * inv),
        iy = Math.floor(y * inv),
        iz = Math.floor(z * inv),
        k = ((ix & 0x3ffff) * 262144 + (iy & 0x3ffff)) * 131072 + (iz & 0x1ffff);
      let j = e.cache.get(k);
      if (j === undefined) {
        j = e.hint = e.grid.near((ix + 0.5) / inv, (iy + 0.5) / inv, (iz + 0.5) / inv, 1e9, e.hint);
        e.cache.set(k, j);
      }
      take(v, e.ids[e.grid.items[j]]);
      return true;
    }
    const j = e.grid.near(x, y, z, 1e9, e.hint);
    e.hint = j;
    take(v, e.ids[e.grid.items[j]]);
    return true;
  };
  const smooth = new Uint8Array(pc.np);
  const known = new Uint8Array(nv).fill(1);
  const far = opts.missed === 'still' ? 0 : 1e9;
  if (src) {
    for (let v = 0; v < nv; v++) {
      const u = src[v];
      if (u >= 0 && u < S.nv) {
        exact(v, u);
        bound++;
      } else missed++;
    }
    if (missed) {
      lookup();
      for (let v = 0; v < nv; v++)
        if (A[v] < 0) {
          const i = nearG(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], reach);
          if (i >= 0) take(v, i);
        }
    }
  } else if (limbIn) {
    for (let v = 0; v < nv; v++) {
      const l = limbIn[v],
        gi = l >= 0 && l < order.length ? order[l] : 0;
      vg[v] = gi;
      bound++;
      if (gi === 0) {
        if (G[0].rep >= 0) exact(v, G[0].rep);
        continue;
      }
      if (sIn && G[gi].rep >= 0 && !S.skin && !S.bind) exact(v, G[gi].rep);
      else inGroup(v, gi, nv > 50000);
    }
    if (!sIn) smooth.fill(1);
  } else {
    lookup();
    const votes = new Map(),
      hit = new Int32Array(nv).fill(-1);
    let hint = -1;
    for (let p = 0; p < pc.np; p++) {
      const a = pc.start[p],
        b = pc.start[p + 1],
        n = b - a;
      let stride = rigid && n > 48 ? Math.ceil(n / 48) : 1;
      votes.clear();
      let any = false;
      const vote = (st) => {
        for (let j = a; j < b; j += st) {
          const v = pc.verts[j],
            i = nearG(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], reach, hint);
          hit[j] = i;
          if (i < 0) continue;
          any = true;
          hint = i;
          if (rigid) {
            const q = smp.g[i];
            votes.set(q, (votes.get(q) || 0) + 1 / (1 + grid.dist / spacing));
          }
        }
      };
      if (rigid && n > 96) {
        const st0 = Math.ceil(n / 12);
        vote(st0);
        let tot = 0,
          top = 0;
        for (const w of votes.values()) {
          tot += w;
          if (w > top) top = w;
        }
        if (votes.size === 1 || top > 0.75 * tot) stride = st0;
        else {
          votes.clear();
          hit.fill(-1, a, b);
          stride = Math.ceil(n / 32);
          vote(stride);
        }
      } else vote(stride);
      let gi = -1;
      if (!any) {
        missed += n;
        if (!far) {
          for (let j = a; j < b; j++) {
            const v = pc.verts[j];
            vg[v] = 0;
            if (G[0].rep >= 0) exact(v, G[0].rep);
          }
          continue;
        }
        const v = pc.verts[a + (n >> 1)],
          i = nearG(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], far);
        gi = smp.g[i];
      } else {
        bound += n;
        if (rigid) {
          let best = -1;
          for (const [q, w] of votes)
            if (w > best || (w === best && q < gi)) {
              best = w;
              gi = q;
            }
        }
      }
      smooth[p] = 1;
      const one =
        gi >= 0 &&
        !(G[gi].mode === BONE && opts.rigid !== true && any) &&
        !(bySkin && opts.rigid !== true && any && G[gi].mode === FIXED && votes.size > 1 && n > 64);
      let prev = -1,
        sub = 1;
      if (one && n > 96) {
        let x0 = Infinity,
          y0 = Infinity,
          z0 = Infinity,
          x1 = -Infinity,
          y1 = -Infinity,
          z1 = -Infinity;
        for (let j = a; j < b; j += 3) {
          const q = pc.verts[j] * 3,
            x = P[q],
            y = P[q + 1],
            z = P[q + 2];
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
          if (z < z0) z0 = z;
          if (z > z1) z1 = z;
        }
        const ext = Math.hypot(x1 - x0, y1 - y0, z1 - z0),
          want = clamp(64 + (1500 * ext * ext) / (spacing * spacing * 20), 64, 1500);
        if (n > want * 1.5) sub = Math.floor(n / want) | 1;
        if (sub === 1) sub = 0;
      }
      for (let j = a; j < b; j++) {
        const v = pc.verts[j];
        if (one) {
          if (G[gi].mode === STILL || (G[gi].mode === FIXED && !bySkin)) {
            const i = hit[j];
            if (i >= 0 && smp.g[i] === gi) take(v, i);
            else if (G[gi].rep >= 0) exact(v, G[gi].rep);
            else vg[v] = gi;
            continue;
          }
          if (n > 96 && sub > 1) {
            if ((j - a) % sub !== 0 && j !== b - 1) {
              known[v] = 0;
              vg[v] = gi;
              continue;
            }
            inGroup(v, gi, true);
            continue;
          }
          if (n > 96) {
            inGroup(v, gi, true);
            continue;
          }
          const i = hit[j];
          if (i >= 0 && smp.g[i] === gi) take(v, i);
          else inGroup(v, gi);
        } else {
          let i = (j - a) % stride === 0 ? hit[j] : nearG(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], reach, prev);
          if (i < 0) i = prev >= 0 ? prev : nearG(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], 1e9);
          prev = i;
          take(v, i);
        }
      }
    }
  }
  if (!src && !limbIn) spread(g, P, nv, known, A, B, C, WB, WC, vs, pc);
  if (sIn) for (let v = 0; v < nv; v++) vs[v] = clamp(sIn[v], 0, 1);
  else {
    if (limbs)
      for (let v = 0; v < nv; v++) {
        const q = G[vg[v]];
        if (q.mode !== AIR || (A[v] >= 0 && !opts.alongAxis)) continue;
        const L = limbs.get(q.id);
        if (L)
          vs[v] = clamp(
            ((P[v * 3] - L.root[0]) * L.axis[0] +
              (P[v * 3 + 1] - L.root[1]) * L.axis[1] +
              (P[v * 3 + 2] - L.root[2]) * L.axis[2]) /
              (L.length || 1),
            0,
            1,
          );
      }
    if (opts.smooth !== false) smoothAlong(g, P, nv, pc, smooth, vg, vs, G, opts.smooth ?? 1, known);
  }
  const mix = (D, st, c, v) =>
    D[A[v] * st + c] * (1 - WB[v] - WC[v]) + D[B[v] * st + c] * WB[v] + D[C[v] * st + c] * WC[v];
  const nearest = (v) =>
    WB[v] > 0.5 || (WB[v] > WC[v] && WB[v] > 1 - WB[v] - WC[v]) ? B[v] : WC[v] > 1 - WB[v] - WC[v] ? C[v] : A[v];
  if (S.W && !bySkin) {
    const W = S.W,
      own = opts.flutter === 'own' && g.wind && g.wind.length === nv * 4 ? g.wind : null,
      O = new Float32Array(nv * 4);
    const inst = !!(opts.instanced ?? (dense !== g && dense.instances));
    let nAir = 0;
    const usedG = new Set();
    for (let v = 0; v < nv; v++) usedG.add(vg[v]);
    for (const q of usedG) if (G[q].mode === AIR) nAir++;
    let steps = opts.steps || (inst ? (nAir * 40 > 3000 ? 12 : 24) : 48);
    const write = (steps, fq) => {
      for (let v = 0; v < nv; v++) {
        const o = v * 4,
          q = G[vg[v]],
          has = A[v] >= 0;
        if (src && has && !sIn && !limbIn) {
          const u = A[v] * 4;
          O[o] = W[u];
          O[o + 1] = W[u + 1];
          O[o + 2] = own ? own[o + 2] : W[u + 2];
          O[o + 3] = W[u + 3];
          continue;
        }
        switch (q.mode) {
          case AIR: {
            const s = Math.round(clamp(vs[v], 0, 1) * steps) / steps;
            let sw = has && !(sIn && limbIn) ? mix(W, 4, 0, v) : 0.004 + (q.top ?? (q.top = topSway(W, grp, q.i))) * s;
            let fl = own ? own[o + 2] : has ? mix(W, 4, 2, v) : 0;
            if (inst || fq) {
              sw = 0.004 + (q.top ?? (q.top = topSway(W, grp, q.i))) * s;
              const f = fq || 8;
              fl = fl > 0 ? Math.max(1, Math.round(fl * f)) / f : 0;
            }
            O[o] = Math.max(0.004, sw);
            O[o + 1] = 2 + q.id;
            O[o + 2] = fl;
            O[o + 3] = 4 + 0.2 * s;
            break;
          }
          case LEGACY: {
            let sw = mix(W, 4, 0, v),
              fl = own ? own[o + 2] : mix(W, 4, 2, v),
              s = vs[v];
            if (fq) {
              s = Math.round(s * steps) / steps;
              sw = Math.max(sw > 0 ? 1 / 256 : 0, Math.round(sw * 256) / 256);
              fl = fl > 0 ? Math.max(1, Math.round(fl * fq)) / fq : 0;
            }
            O[o] = sw;
            O[o + 1] = q.y;
            O[o + 2] = fl;
            O[o + 3] = legacyW(q.cls, s);
            break;
          }
          case RAW:
            O[o] = mix(W, 4, 0, v);
            O[o + 1] = q.y;
            O[o + 2] = own ? own[o + 2] : mix(W, 4, 2, v);
            O[o + 3] = vs[v];
            break;
          case BONE:
            blendBones(W, 4, A[v], B[v], C[v], WB[v], WC[v], O, o);
            O[o + 3] = W[nearest(v) * 4 + 3];
            break;
          default:
            if (has) {
              const u = nearest(v) * 4;
              O[o] = q.mode === FIXED ? mix(W, 4, 0, v) : W[u];
              O[o + 1] = W[u + 1];
              O[o + 2] = W[u + 2];
              O[o + 3] = W[u + 3];
            }
        }
      }
    };
    if (inst || (sIn && limbIn) || limbs) {
      for (const q of G) q.top = 0;
      for (let v = 0; v < S.nv; v++) {
        const q = G[grp[v]];
        if (W[v * 4] > q.top) q.top = W[v * 4];
      }
      for (const q of G) if (!q.top) q.top = 0.3;
    }
    write(steps, 0);
    if (inst && !src) {
      let fq = 8;
      while (distinct(O) >= 4096 && steps > 3) {
        write(steps, fq);
        if (distinct(O) < 4096) break;
        steps = Math.max(3, steps >> 1);
        fq = Math.max(2, fq >> 1);
        if (steps === 3) {
          write(steps, fq);
          break;
        }
      }
    }
    g.wind = O;
  } else if (S.W && bySkin && !g.wind) g.wind = new Float32Array(nv * 4);
  const carry = (K, isSkin) => {
    const { A: D, st } = K,
      O = new (K.type === Float64Array ? Float64Array : Float32Array)(nv * st);
    let pick = null;
    if (st === 2 && rigid && !bySkin && !src) {
      pick = new Int32Array(pc.np).fill(-1);
      for (let p = 0; p < pc.np; p++) {
        const cnt = new Map();
        let first = -1,
          mixedN = false;
        for (let j = pc.start[p]; j < pc.start[p + 1]; j++) {
          const v = pc.verts[j];
          if (A[v] < 0) continue;
          const u = nearest(v),
            id = D[u * 2];
          if (first < 0) first = u;
          else if (D[first * 2] !== id) mixedN = true;
          const e = cnt.get(id);
          if (e) e.n++;
          else cnt.set(id, { n: 1, u });
        }
        if (mixedN) {
          let b = null;
          for (const e of cnt.values()) if (!b || e.n > b.n) b = e;
          pick[p] = b.u;
        }
      }
    }
    for (let v = 0; v < nv; v++) {
      if (A[v] < 0) {
        if (st === 2) O[v * 2] = -1;
        else if (st >= 3) O[v * st + 2] = 1;
        continue;
      }
      const u = nearest(v),
        o = v * st;
      if (st === 2) {
        let id = D[u * 2];
        const f = pick ? pick[pc.id[v]] : -1;
        if (f >= 0 && D[f * 2] !== id) id = D[f * 2];
        O[o] = id;
        if (bySkin && isSkin === (K === (S.skin || S.bind)) && G[vg[v]].mode === FIXED) O[o + 1] = vs[v];
        else if (D[A[v] * 2] === id && D[B[v] * 2] === id && D[C[v] * 2] === id) O[o + 1] = mix(D, 2, 1, v);
        else O[o + 1] = D[u * 2] === id ? D[u * 2 + 1] : D[f * 2 + 1];
      } else if (st === 3 || st === 4) {
        blendBones(D, st, A[v], B[v], C[v], WB[v], WC[v], O, o);
        if (st === 4) O[o + 3] = D[u * 4 + 3];
      } else for (let k = 0; k < st; k++) O[o + k] = D[u * st + k];
    }
    return O;
  };
  const put = (key, val) => {
    const from = Array.isArray(source) ? source[0] : source;
    if (dense !== g && from && from !== geoOf(from) && from[key] && !geoOf(from)[key]) dense[key] = val;
    else g[key] = val;
  };
  if (S.skin) put('skin', carry(S.skin, true));
  if (S.bind) put('bind', carry(S.bind, false));
  if (S.objSkin) {
    const O = {};
    for (const [k, D] of Object.entries(S.objSkin)) {
      const st = ArrayBuffer.isView(D) ? D.length / S.nv : 0;
      if (!Number.isInteger(st) || st < 1) {
        O[k] = D;
        continue;
      }
      const R = new D.constructor(nv * st);
      for (let v = 0; v < nv; v++) {
        const u = A[v] >= 0 ? nearest(v) : 0;
        for (let c = 0; c < st; c++) R[v * st + c] = D[u * st + c];
      }
      O[k] = R;
    }
    put('skin', O);
  }
  if (opts.phase && S.E) {
    const E = g.extra && g.extra.length === nv * 4 ? Float32Array.from(g.extra) : new Float32Array(nv * 4);
    for (let p = 0; p < pc.np; p++) {
      let z = NaN;
      for (
        let j = pc.start[p] + ((pc.start[p + 1] - pc.start[p]) >> 1), k = 0;
        k < pc.start[p + 1] - pc.start[p];
        k++, j = j + 1 < pc.start[p + 1] ? j + 1 : pc.start[p]
      ) {
        const v = pc.verts[j];
        if (A[v] >= 0) {
          z = S.E[nearest(v) * 4 + 2];
          break;
        }
      }
      if (z === z) for (let j = pc.start[p]; j < pc.start[p + 1]; j++) E[pc.verts[j] * 4 + 2] = z;
    }
    g.extra = E;
  }
  if (opts.stats) {
    const L = new Set();
    for (let v = 0; v < nv; v++) if (vg[v]) L.add(vg[v]);
    Object.assign(opts.stats, {
      verts: nv,
      bound,
      missed,
      pieces: pc.np,
      limbs: L.size,
      ms: t0 ? performance.now() - t0 : 0,
    });
  }
  return dense;
}

function spread(g, P, nv, known, A, B, C, WB, WC, vs, pc) {
  let left = 0;
  for (let v = 0; v < nv; v++) if (!known[v]) left++;
  if (!left) return;
  const I = g.index,
    done = Uint8Array.from(known);
  const copy = (v, u) => {
    A[v] = A[u];
    B[v] = B[u];
    C[v] = C[u];
    WB[v] = WB[u];
    WC[v] = WC[u];
    vs[v] = vs[u];
    done[v] = 1;
    left--;
  };
  for (let pass = 0; pass < 64 && left; pass++) {
    let moved = 0;
    const fwd = !(pass & 1);
    for (let q = 0; q + 2 < I.length; q += 3) {
      const i = fwd ? q : I.length - 3 - q,
        a = I[i],
        b = I[i + 1],
        c = I[i + 2],
        k = done[a] + done[b] + done[c];
      if (k === 0 || k === 3) continue;
      const u = done[a] ? a : done[b] ? b : c;
      if (!done[a]) copy(a, u);
      if (!done[b]) copy(b, u);
      if (!done[c]) copy(c, u);
      moved++;
    }
    if (!moved && pass > 1) break;
  }
  if (left)
    for (let p = 0; p < pc.np; p++) {
      let u = -1;
      for (let j = pc.start[p]; j < pc.start[p + 1]; j++)
        if (done[pc.verts[j]]) {
          u = pc.verts[j];
          break;
        }
      if (u >= 0)
        for (let j = pc.start[p]; j < pc.start[p + 1]; j++) {
          const v = pc.verts[j];
          if (done[v]) u = v;
          else copy(v, u);
        }
    }
}

function topSway(W, grp, gi) {
  let m = 0;
  for (let v = 0; v < grp.length; v++) if (grp[v] === gi && W[v * 4] > m) m = W[v * 4];
  return m || 0.3;
}

function distinct(O) {
  const U = new Uint32Array(O.buffer, O.byteOffset, O.length),
    set = new Set();
  for (let i = 0; i < U.length; i += 4) {
    set.add(
      (Math.imul(U[i], 31) ^
        Math.imul(U[i + 1], 0x9e3779b1) ^
        Math.imul(U[i + 2], 0x85ebca6b) ^
        Math.imul(U[i + 3], 0xc2b2ae35)) |
        0,
    );
    if (set.size >= 4096) return 4096;
  }
  return set.size;
}

function limbTable(opts) {
  const m = new Map();
  if (opts.table && opts.table.length >= 16)
    for (let i = 0; i * 16 + 15 < opts.table.length; i++) {
      const T = opts.table,
        o = i * 16;
      m.set(i, { root: [T[o], T[o + 1], T[o + 2]], length: T[o + 3], axis: [T[o + 4], T[o + 5], T[o + 6]] });
    }
  if (opts.limbs) for (const l of opts.limbs) if (l && l.root && l.axis) m.set(l.id, l);
  return m.size ? m : null;
}

const _bi = new Float64Array(6),
  _bw = new Float64Array(6);
function blendBones(D, st, a, b, c, wb, wc, O, o) {
  if (wb === 0 && wc === 0) {
    O[o] = D[a * st];
    O[o + 1] = D[a * st + 1];
    O[o + 2] = D[a * st + 2];
    return;
  }
  let n = 0;
  const add = (id, w) => {
    if (w <= 0) return;
    for (let i = 0; i < n; i++)
      if (_bi[i] === id) {
        _bw[i] += w;
        return;
      }
    _bi[n] = id;
    _bw[n++] = w;
  };
  const vs = [a, b, c],
    ws = [1 - wb - wc, wb, wc];
  for (let k = 0; k < 3; k++) {
    const q = vs[k] * st,
      w = D[q + 2];
    add(D[q], ws[k] * w);
    add(D[q + 1], ws[k] * (1 - w));
  }
  if (!n) {
    O[o] = D[a * st];
    O[o + 1] = D[a * st + 1];
    O[o + 2] = D[a * st + 2];
    return;
  }
  let i0 = 0;
  for (let i = 1; i < n; i++) if (_bw[i] > _bw[i0]) i0 = i;
  let i1 = -1;
  for (let i = 0; i < n; i++) if (i !== i0 && (i1 < 0 || _bw[i] > _bw[i1])) i1 = i;
  O[o] = _bi[i0];
  if (i1 < 0) {
    O[o + 1] = _bi[i0];
    O[o + 2] = 1;
  } else {
    O[o + 1] = _bi[i1];
    O[o + 2] = _bw[i0] / (_bw[i0] + _bw[i1]);
  }
}

function smoothAlong(g, P, nv, pc, smooth, vg, vs, G, amount, known) {
  const relax = new Uint8Array(nv);
  let anyRelax = false;
  for (let p = 0; p < pc.np; p++) {
    if (!smooth[p]) continue;
    const a = pc.start[p],
      b = pc.start[p + 1],
      n = b - a;
    if (n < 2) continue;
    const g0 = vg[pc.verts[a]],
      mode = G[g0].mode;
    let same = true;
    for (let j = a + 1; j < b; j++)
      if (vg[pc.verts[j]] !== g0) {
        same = false;
        break;
      }
    if (same && (mode === STILL || mode === BONE)) continue;
    if (!same) {
      for (let j = a; j < b; j++) relax[pc.verts[j]] = 1;
      anyRelax = true;
      continue;
    }
    let mx = 0,
      my = 0,
      mz = 0,
      ms = 0,
      lo = Infinity,
      hi = -Infinity;
    let nk = 0;
    for (let j = a; j < b; j++) {
      const v = pc.verts[j];
      if (!known[v]) continue;
      nk++;
      mx += P[v * 3];
      my += P[v * 3 + 1];
      mz += P[v * 3 + 2];
      ms += vs[v];
      if (vs[v] < lo) lo = vs[v];
      if (vs[v] > hi) hi = vs[v];
    }
    if (hi - lo < 1e-6 || !nk) continue;
    mx /= nk;
    my /= nk;
    mz /= nk;
    ms /= nk;
    let xx = 0,
      xy = 0,
      xz = 0,
      yy = 0,
      yz = 0,
      zz = 0,
      bx = 0,
      by = 0,
      bz = 0,
      ss = 0;
    for (let j = a; j < b; j++) {
      const v = pc.verts[j];
      if (!known[v]) continue;
      const x = P[v * 3] - mx,
        y = P[v * 3 + 1] - my,
        z = P[v * 3 + 2] - mz,
        s = vs[v] - ms;
      xx += x * x;
      xy += x * y;
      xz += x * z;
      yy += y * y;
      yz += y * z;
      zz += z * z;
      bx += x * s;
      by += y * s;
      bz += z * s;
      ss += s * s;
    }
    const ext = Math.sqrt((xx + yy + zz) / nk) * 3.4;
    const r = (xx + yy + zz) * 0.02 + 1e-12;
    xx += r;
    yy += r;
    zz += r;
    const c00 = yy * zz - yz * yz,
      c01 = xz * yz - xy * zz,
      c02 = xy * yz - xz * yy,
      det = xx * c00 + xy * c01 + xz * c02;
    const c11 = xx * zz - xz * xz,
      c12 = xy * xz - xx * yz,
      c22 = xx * yy - xy * xy;
    const kx = (c00 * bx + c01 * by + c02 * bz) / det,
      ky = (c01 * bx + c11 * by + c12 * bz) / det,
      kz = (c02 * bx + c12 * by + c22 * bz) / det;
    const fit = (kx * bx + ky * by + kz * bz) / (ss || 1);
    if (ext < 0.35 || fit > 0.85 || !g.index) {
      for (let j = a; j < b; j++) {
        const v = pc.verts[j];
        const f = clamp(ms + kx * (P[v * 3] - mx) + ky * (P[v * 3 + 1] - my) + kz * (P[v * 3 + 2] - mz), lo, hi);
        vs[v] += (f - vs[v]) * amount;
      }
    } else {
      for (let j = a; j < b; j++) relax[pc.verts[j]] = 1;
      anyRelax = true;
    }
  }
  if (!anyRelax || !g.index) return;
  const I = g.index,
    acc = new Float32Array(nv),
    cnt = new Float32Array(nv);
  let el = 0,
    ne = 0;
  for (let i = 0; i + 2 < I.length && ne < 2000; i += 3 * Math.max(1, (I.length / 60000) | 0)) {
    const u = I[i],
      v = I[i + 1];
    if (!relax[u]) continue;
    el += Math.hypot(P[u * 3] - P[v * 3], P[u * 3 + 1] - P[v * 3 + 1], P[u * 3 + 2] - P[v * 3 + 2]);
    ne++;
  }
  if (!ne) return;
  const cell = Math.max((el / ne) * 2, 0.04),
    key = new Map(),
    cid = new Int32Array(nv).fill(-1);
  const sum = [],
    num = [];
  for (let v = 0; v < nv; v++) {
    if (!relax[v]) continue;
    const k =
      ((Math.floor(P[v * 3] / cell) & 2047) * 2048 + (Math.floor(P[v * 3 + 1] / cell) & 2047)) * 2048 +
      (Math.floor(P[v * 3 + 2] / cell) & 2047);
    const kk = k * 16384 + (vg[v] & 16383);
    let c = key.get(kk);
    if (c === undefined) {
      c = sum.length;
      key.set(kk, c);
      sum.push(0);
      num.push(0);
    }
    cid[v] = c;
    sum[c] += vs[v];
    num[c]++;
  }
  const mean = sum.map((s, i) => s / num[i]);
  for (let v = 0; v < nv; v++) {
    if (!relax[v]) continue;
    const fx = P[v * 3] / cell - 0.5,
      fy = P[v * 3 + 1] / cell - 0.5,
      fz = P[v * 3 + 2] / cell - 0.5,
      ix = Math.floor(fx),
      iy = Math.floor(fy),
      iz = Math.floor(fz),
      tx = fx - ix,
      ty = fy - iy,
      tz = fz - iz;
    let s = 0,
      w = 0;
    for (let c = 0; c < 8; c++) {
      const dx = c & 1,
        dy = (c >> 1) & 1,
        dz = c >> 2;
      const k = (((ix + dx) & 2047) * 2048 + ((iy + dy) & 2047)) * 2048 + ((iz + dz) & 2047),
        q = key.get(k * 16384 + (vg[v] & 16383));
      if (q === undefined) continue;
      const ww = (dx ? tx : 1 - tx) * (dy ? ty : 1 - ty) * (dz ? tz : 1 - tz);
      s += mean[q] * ww;
      w += ww;
    }
    acc[v] = w > 1e-6 ? s / w : mean[cid[v]];
  }
  for (let v = 0; v < nv; v++) if (relax[v]) vs[v] += (acc[v] - vs[v]) * amount;
  for (let it = 0; it < 4; it++) {
    acc.fill(0);
    cnt.fill(0);
    for (let i = 0; i + 2 < I.length; i += 3) {
      if (!relax[I[i]]) continue;
      for (let k = 0; k < 3; k++) {
        const u = I[i + k],
          v = I[i + ((k + 1) % 3)];
        if (vg[u] !== vg[v] || !relax[v]) continue;
        acc[u] += vs[v];
        cnt[u]++;
        acc[v] += vs[u];
        cnt[v]++;
      }
    }
    for (let v = 0; v < nv; v++) if (cnt[v]) vs[v] = 0.5 * vs[v] + (0.5 * acc[v]) / cnt[v];
  }
}
