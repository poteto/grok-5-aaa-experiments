const isLeaf = (k) => k === 'foliage' || k === 'leaf' || k === 'petal' || k === 'leaves' || k === 'flower';

function meshOf(g) {
  const P = g.position || g.positions,
    nv = P ? (P.length / 3) | 0 : 0;
  let I = g.index || g.indices;
  if (!I) {
    I = new Uint32Array(nv - (nv % 3));
    for (let i = 0; i < I.length; i++) I[i] = i;
  }
  return { P, I, N: g.normal || g.normals || null, nv, nt: (I.length / 3) | 0 };
}

function bounds(P, I) {
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let t = 0; t < I.length; t++) {
    const p = I[t] * 3,
      x = P[p],
      y = P[p + 1],
      z = P[p + 2];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  return I.length ? [x0, y0, z0, x1, y1, z1] : [0, 0, 0, 0, 0, 0];
}

export function faceNormals(P, I, nv) {
  const N = new Float32Array(nv * 3);
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    N[a] += x;
    N[a + 1] += y;
    N[a + 2] += z;
    N[b] += x;
    N[b + 1] += y;
    N[b + 2] += z;
    N[c] += x;
    N[c + 1] += y;
    N[c + 2] += z;
  }
  for (let i = 0; i < nv * 3; i += 3) {
    const l = Math.sqrt(N[i] * N[i] + N[i + 1] * N[i + 1] + N[i + 2] * N[i + 2]);
    if (l > 0) {
      N[i] /= l;
      N[i + 1] /= l;
      N[i + 2] /= l;
    } else N[i + 1] = 1;
  }
  return N;
}

const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

const BW = new Float64Array(2);
function triNear(px, py, pz, P, a, b, c) {
  const ax = P[a],
    ay = P[a + 1],
    az = P[a + 2],
    abx = P[b] - ax,
    aby = P[b + 1] - ay,
    abz = P[b + 2] - az,
    acx = P[c] - ax,
    acy = P[c + 1] - ay,
    acz = P[c + 2] - az;
  const apx = px - ax,
    apy = py - ay,
    apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz,
    d2 = acx * apx + acy * apy + acz * apz;
  let s = 0,
    t = 0;
  if (!(d1 <= 0 && d2 <= 0)) {
    const bpx = apx - abx,
      bpy = apy - aby,
      bpz = apz - abz,
      d3 = abx * bpx + aby * bpy + abz * bpz,
      d4 = acx * bpx + acy * bpy + acz * bpz;
    const vc = d1 * d4 - d3 * d2;
    if (d3 >= 0 && d4 <= d3) s = 1;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) s = d1 / (d1 - d3);
    else {
      const cpx = apx - acx,
        cpy = apy - acy,
        cpz = apz - acz,
        d5 = abx * cpx + aby * cpy + abz * cpz,
        d6 = acx * cpx + acy * cpy + acz * cpz;
      if (d6 >= 0 && d5 <= d6) t = 1;
      else {
        const vb = d5 * d2 - d1 * d6;
        if (vb <= 0 && d2 >= 0 && d6 <= 0) t = d2 / (d2 - d6);
        else {
          const va = d3 * d6 - d5 * d4;
          if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
            t = (d4 - d3) / (d4 - d3 + (d5 - d6));
            s = 1 - t;
          } else {
            const den = va + vb + vc;
            if (den > 0) {
              s = vb / den;
              t = vc / den;
            }
          }
        }
      }
    }
  }
  if (!(s + t >= 0)) {
    s = 0;
    t = 0;
  }
  BW[0] = s;
  BW[1] = t;
  const x = apx - abx * s - acx * t,
    y = apy - aby * s - acy * t,
    z = apz - abz * s - acz * t;
  return x * x + y * y + z * z;
}

class Tree {
  constructor(P, I) {
    const nt = (I.length / 3) | 0;
    this.P = P;
    this.I = I;
    this.nt = nt;
    const C = new Float32Array(nt * 3),
      TB = new Float32Array(nt * 6),
      ord = new Int32Array(nt);
    for (let t = 0; t < nt; t++) {
      const a = I[t * 3] * 3,
        b = I[t * 3 + 1] * 3,
        c = I[t * 3 + 2] * 3;
      ord[t] = t;
      for (let k = 0; k < 3; k++) {
        const x = P[a + k],
          y = P[b + k],
          z = P[c + k];
        TB[t * 6 + k] = Math.min(x, y, z);
        TB[t * 6 + 3 + k] = Math.max(x, y, z);
        C[t * 3 + k] = (x + y + z) / 3;
      }
    }
    const LEAF = 4,
      cap = Math.max(1, Math.ceil(nt / 2) * 2 + 1);
    const box = new Float32Array(cap * 6),
      kid = new Int32Array(cap * 2);
    let nn = 1;
    const stack = [0, 0, nt];
    while (stack.length) {
      const e = stack.pop(),
        s = stack.pop(),
        n = stack.pop();
      let x0 = Infinity,
        y0 = Infinity,
        z0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity,
        z1 = -Infinity,
        cx0 = Infinity,
        cy0 = Infinity,
        cz0 = Infinity,
        cx1 = -Infinity,
        cy1 = -Infinity,
        cz1 = -Infinity;
      for (let i = s; i < e; i++) {
        const t = ord[i],
          q = t * 6,
          p = t * 3;
        if (TB[q] < x0) x0 = TB[q];
        if (TB[q + 1] < y0) y0 = TB[q + 1];
        if (TB[q + 2] < z0) z0 = TB[q + 2];
        if (TB[q + 3] > x1) x1 = TB[q + 3];
        if (TB[q + 4] > y1) y1 = TB[q + 4];
        if (TB[q + 5] > z1) z1 = TB[q + 5];
        const x = C[p],
          y = C[p + 1],
          z = C[p + 2];
        if (x < cx0) cx0 = x;
        if (x > cx1) cx1 = x;
        if (y < cy0) cy0 = y;
        if (y > cy1) cy1 = y;
        if (z < cz0) cz0 = z;
        if (z > cz1) cz1 = z;
      }
      const q = n * 6;
      box[q] = x0;
      box[q + 1] = y0;
      box[q + 2] = z0;
      box[q + 3] = x1;
      box[q + 4] = y1;
      box[q + 5] = z1;
      if (e - s <= LEAF || nn + 2 + (stack.length / 3) * 2 > cap) {
        kid[n * 2] = s;
        kid[n * 2 + 1] = e - s;
        continue;
      }
      const ex = cx1 - cx0,
        ey = cy1 - cy0,
        ez = cz1 - cz0,
        ax = ex >= ey && ex >= ez ? 0 : ey >= ez ? 1 : 2;
      const mid = ax === 0 ? (cx0 + cx1) / 2 : ax === 1 ? (cy0 + cy1) / 2 : (cz0 + cz1) / 2;
      let i = s,
        j = e - 1;
      while (i <= j) {
        if (C[ord[i] * 3 + ax] < mid) i++;
        else {
          const w = ord[i];
          ord[i] = ord[j];
          ord[j] = w;
          j--;
        }
      }
      const lim = (e - s) >> 3;
      if (i - s <= lim || e - i <= lim) {
        const smp = [];
        for (let k = 0; k < 15; k++) smp.push(C[ord[s + ((((k + 0.5) * (e - s)) / 15) | 0)] * 3 + ax]);
        smp.sort((u, v) => u - v);
        const md = smp[7];
        i = s;
        j = e - 1;
        while (i <= j) {
          if (C[ord[i] * 3 + ax] < md) i++;
          else {
            const w = ord[i];
            ord[i] = ord[j];
            ord[j] = w;
            j--;
          }
        }
        if (i - s <= lim || e - i <= lim) i = (s + e) >> 1;
      }
      const l = nn++,
        r = nn++;
      kid[n * 2] = l;
      kid[n * 2 + 1] = -r;
      stack.push(r, i, e, l, s, i);
    }
    this.box = box;
    this.kid = kid;
    this.ord = ord;
    this.st = new Int32Array(256);
    this.sd = new Float64Array(256);
    this.t = -1;
    this.d2 = Infinity;
    this.s = 0;
    this.u = 0;
  }
  bd(n, x, y, z) {
    const B = this.box,
      q = n * 6;
    const dx = x < B[q] ? B[q] - x : x > B[q + 3] ? x - B[q + 3] : 0,
      dy = y < B[q + 1] ? B[q + 1] - y : y > B[q + 4] ? y - B[q + 4] : 0,
      dz = z < B[q + 2] ? B[q + 2] - z : z > B[q + 5] ? z - B[q + 5] : 0;
    return dx * dx + dy * dy + dz * dz;
  }
  near(x, y, z, hint = -1, cost = null, max2 = Infinity) {
    const { P, I, kid, ord, st, sd } = this;
    let best = max2,
      bt = -1,
      bs = 0,
      bu = 0;
    if (hint >= 0) {
      let d = triNear(x, y, z, P, I[hint * 3] * 3, I[hint * 3 + 1] * 3, I[hint * 3 + 2] * 3);
      if (cost) d = cost(hint, d);
      if (d < best) {
        best = d;
        bt = hint;
        bs = BW[0];
        bu = BW[1];
      }
    }
    if (this.nt && best > 0) {
      let sp = 0;
      st[0] = 0;
      sd[0] = this.bd(0, x, y, z);
      if (sd[0] < best) sp = 1;
      while (sp) {
        sp--;
        if (sd[sp] >= best) continue;
        const n = st[sp],
          k = kid[n * 2 + 1],
          f = kid[n * 2];
        if (k >= 0) {
          for (let i = f; i < f + k; i++) {
            const t = ord[i];
            if (t === hint) continue;
            let d = triNear(x, y, z, P, I[t * 3] * 3, I[t * 3 + 1] * 3, I[t * 3 + 2] * 3);
            if (d < best) {
              if (cost) {
                d = cost(t, d);
                if (d >= best) continue;
              }
              best = d;
              bt = t;
              bs = BW[0];
              bu = BW[1];
            }
          }
        } else {
          const r = -k,
            dl = this.bd(f, x, y, z),
            dr = this.bd(r, x, y, z);
          if (dl < dr) {
            if (dr < best) {
              st[sp] = r;
              sd[sp++] = dr;
            }
            if (dl < best) {
              st[sp] = f;
              sd[sp++] = dl;
            }
          } else {
            if (dl < best) {
              st[sp] = f;
              sd[sp++] = dl;
            }
            if (dr < best) {
              st[sp] = r;
              sd[sp++] = dr;
            }
          }
        }
      }
    }
    this.t = bt;
    this.d2 = best;
    this.s = bs;
    this.u = bu;
    return bt;
  }
}

const LEAF_N = 0,
  SOLID_N = 0.85,
  GATHER_V = 0.5,
  SHARPEN = 2,
  HEIRS = 3,
  INHERIT = 1;

const AX = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3, 0: 0, 1: 1, 2: 2, 3: 3 };
const SHADE_CH = ['ao', 'sun', 'cavity', 'occlusion', 'occ', 'rough', 'roughness'];
const isFloat = (v) => v instanceof Float32Array || v instanceof Float64Array;
const idxOf = (l) => l && (l.index || l.indices);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

function channels(g, nv) {
  const out = [];
  for (const k of Object.keys(g)) {
    const v = g[k];
    if (
      k === 'index' ||
      k === 'indices' ||
      !ArrayBuffer.isView(v) ||
      v instanceof DataView ||
      !nv ||
      !v.length ||
      v.length % nv ||
      v.length / nv > 64
    )
      continue;
    out.push([k, v, v.length / nv]);
  }
  return out;
}

const KEYS = {
  '': (v) => v,
  id: (v) => v,
  exact: (v) => v,
  int: (v) => Math.floor(v + 0.005),
  floor: (v) => Math.floor(v + 0.005),
  round: (v) => Math.round(v),
  class: (v) => Math.floor(v * 16),
  air: (v) => (v >= 3.9 ? 1 : 0),
  sign: (v) => (v > 0 ? 1 : v < 0 ? -1 : 0),
};
const keyFn = (s) => {
  if (KEYS[s]) return KEYS[s];
  let m = /^[*x](\d+(?:\.\d+)?)$/.exec(s);
  if (m) {
    const k = +m[1];
    return (v) => Math.floor(v * k);
  }
  m = /^\/(\d+(?:\.\d+)?)$/.exec(s);
  if (m) {
    const k = +m[1];
    return (v) => Math.floor(v / k);
  }
  m = /^>=?(-?\d+(?:\.\d+)?)$/.exec(s);
  if (m) {
    const k = +m[1];
    return (v) => (v >= k ? 1 : 0);
  }
  return null;
};

function leafKey(ch, c, suf, D) {
  if (ch === 'wind') {
    if (c === 3 && suf === 'class')
      return (x, i) =>
        x >= 1.5 ? (x >= 7.5 ? x + 100 : 100) : D[i * 4] > 0 || D[i * 4 + 2] > 0 ? Math.floor(x * 16) : -1;
    if (suf) return null;
    if (c === 1) return (x, i) => (D[i * 4 + 3] >= 1.5 ? Math.round(x) : -1);
    if (c === 3)
      return (x, i) =>
        x >= 7.5
          ? x + 1000
          : x >= 3.5
            ? 100
            : x >= 1.5
              ? 101
              : D[i * 4] > 0 || D[i * 4 + 2] > 0
                ? Math.floor(clamp(x, 0, 1) * 15.999)
                : -1;
  }
  if (ch === 'extra' && !suf) {
    if (c === 0) return (x) => Math.floor(x + 0.005);
    if (c === 1)
      return (y) =>
        y >= 127.5 ? 1000 + Math.floor((y - 127.75) / 64) : y < -1.5 ? -1 : y >= 1.5 ? Math.floor(y / 4) : 0;
    if (c === 2) return (z) => (z >= 32 ? Math.floor((z + 0.0001) / 32) : 0);
    if (c === 3) return (w) => (w > 1.001 || w < -0.001 ? Math.floor(w + 0.02) + 10 : 0);
  }
  return null;
}

function idList(opts, g, nv, leaf) {
  const out = [],
    named = new Set(),
    strict = new Set(opts.exactKeep || []);
  const add = (s) => {
    if (typeof s === 'function') {
      out.push({ fn: s });
      return;
    }
    if (ArrayBuffer.isView(s)) {
      out.push({ v: s, w: 1, c: 0, f: KEYS[''] });
      return;
    }
    const [path, suf0 = ''] = String(s).split(':'),
      suf = strict.has(s) ? 'exact' : suf0.toLowerCase(),
      [ch, ax] = path.split('.'),
      v = g[ch];
    if (!v || !ArrayBuffer.isView(v) || v.length % nv) return;
    const w = v.length / nv,
      cs = ax == null ? [...Array(w).keys()] : [AX[ax] ?? +ax];
    for (const c of cs) {
      if (!(c >= 0 && c < w)) continue;
      const id = ch + '.' + c;
      if (named.has(id)) continue;
      named.add(id);
      out.push({ v, w, c, f: (leaf && w === 4 && leafKey(ch, c, suf, v)) || keyFn(suf) || KEYS[''] });
    }
  };
  for (const s of [].concat(opts.keep || [], opts.exactKeep || [])) add(s);
  if (leaf && opts.defaultKeep !== false) {
    if (g.wind && g.wind.length === nv * 4) {
      add('wind.y');
      add('wind.w');
    }
    if (g.extra && g.extra.length === nv * 4) {
      add('extra.x');
      add('extra.z');
    }
  }
  return out;
}

function classes(ids, nv, pieces) {
  const cls = new Int32Array(nv);
  if (!ids.length && !pieces) return cls;
  const k = ids.length + (pieces ? 1 : 0),
    cur = new Float64Array(k),
    last = new Float64Array(k).fill(NaN),
    map = new Map();
  let lc = -1;
  for (let i = 0; i < nv; i++) {
    let same = lc >= 0;
    for (let j = 0; j < ids.length; j++) {
      const d = ids[j];
      cur[j] = d.fn ? +d.fn(i) : d.f(d.v[i * d.w + d.c], i);
      if (cur[j] !== last[j]) same = false;
    }
    if (pieces) {
      cur[k - 1] = pieces[i];
      if (cur[k - 1] !== last[k - 1]) same = false;
    }
    if (!same) {
      const key = k === 1 ? cur[0] : cur.join(',');
      let c = map.get(key);
      if (c === undefined) map.set(key, (c = map.size));
      lc = c;
      last.set(cur);
    }
    cls[i] = lc;
  }
  return cls;
}

const CODED = {
  dec: (e) => Math.exp((e - 0.5) * 5),
  enc: (g) => clamp(Math.log(Math.max(g, 1e-9)) / 5 + 0.5, 0, 1),
  lo: Math.exp(-2.5),
  hi: Math.exp(2.5),
};

export function isCoded(x) {
  if (!x) return false;
  if (typeof x === 'string') return x.includes('var<private> folOccK');
  if (x.R && 'wrap' in x) return !!x.wrap;
  return !!x.occlCoded || !!x.dlodCoded || isCoded(x.wgsl) || isCoded(x.material) || isCoded(x.part);
}
function coding(cd) {
  if (!cd) return null;
  if (typeof cd === 'object' && typeof cd.dec === 'function' && typeof cd.enc === 'function')
    return { lo: -Infinity, hi: Infinity, ...cd };
  const R = typeof cd === 'object' && (cd.R || cd),
    c = R && R.cls && R.cls[1];
  if (c && c.fromU && c.toU) {
    if (cd.R && !cd.wrap) return null;
    return {
      dec: (e) => Math.exp(c.fromU((e - 0.5) * 5)),
      enc: (g) => clamp(c.toU(Math.log(Math.max(g, 1e-9))) / 5 + 0.5, 0, 1),
      lo: Math.exp(c.fromU(-2.5)),
      hi: Math.exp(c.fromU(2.5)),
    };
  }
  if (typeof cd === 'object' || typeof cd === 'string') return isCoded(cd) ? CODED : null;
  return CODED;
}

function shifter(m, want, F) {
  const { lo, hi, gain } = F;
  if (gain || !(hi < Infinity) || (lo === 0 && want < m)) {
    if (!(m > 1e-12) || !(want > 0)) {
      if (!(hi < Infinity)) return null;
      const d = want - m;
      return (x) => clamp(x + d, lo, hi);
    }
    const k = want / m;
    return (x) => clamp(x * k, lo, hi);
  }
  if (want > m) {
    if (m >= hi) return null;
    const k = Math.max(0, (hi - want) / (hi - m));
    return (x) => hi - (hi - x) * k;
  }
  if (m <= lo) return null;
  const k = Math.max(0, (want - lo) / (m - lo));
  return (x) => lo + (x - lo) * k;
}

function holdMean(val, nf, f, W, free, target, F, limit = Infinity) {
  const n = W.length;
  let wa = 0,
    fixed = 0,
    wf = 0;
  for (let q = 0; q < n; q++) {
    wa += W[q];
    if (free[q]) wf += W[q];
    else fixed += W[q] * val[q * nf + f];
  }
  if (!(wf > 0)) return;
  const mean = () => {
    let s = 0;
    for (let q = 0; q < n; q++) if (free[q]) s += W[q] * val[q * nf + f];
    return s / wf;
  };
  let want = (target * wa - fixed) / wf;
  const m0 = mean();
  want = clamp(want, m0 - limit, m0 + limit);
  for (let it = 0; it < 8; it++) {
    const m = mean();
    if (Math.abs(m - want) <= 1e-5 * Math.max(Math.abs(want), 1e-3)) break;
    const sh = shifter(m, want, F);
    if (!sh) break;
    for (let q = 0; q < n; q++) if (free[q]) val[q * nf + f] = sh(val[q * nf + f]);
  }
}

function concat(list) {
  if (list.length === 1) return list[0];
  let n = 0;
  for (const a of list) n += a.length;
  const o = new Uint32Array(n);
  n = 0;
  for (const a of list) {
    o.set(a, n);
    n += a.length;
  }
  return o;
}
function triArea(P, i, j, k) {
  const a = i * 3,
    b = j * 3,
    c = k * 3;
  const ux = P[b] - P[a],
    uy = P[b + 1] - P[a + 1],
    uz = P[b + 2] - P[a + 2],
    vx = P[c] - P[a],
    vy = P[c + 1] - P[a + 1],
    vz = P[c + 2] - P[a + 2];
  const x = uy * vz - uz * vy,
    y = uz * vx - ux * vz,
    z = ux * vy - uy * vx;
  return Math.sqrt(x * x + y * y + z * z) / 2;
}

function areaInto(P, I, A) {
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2],
      s = triArea(P, a, b, c) / 3;
    A[a] += s;
    A[b] += s;
    A[c] += s;
  }
  return A;
}

function triSet(I) {
  const nt = (I.length / 3) | 0;
  let cap = 16;
  while (cap < nt * 2) cap *= 2;
  const mask = cap - 1,
    H = new Int32Array(cap).fill(-1);
  const h = (a, b, c) =>
    ((Math.imul(a + b + c, 0x9e3779b1) ^
      Math.imul(a ^ b ^ c, 0x85ebca77) ^
      Math.imul(Math.min(a, b, c), 0x27d4eb2f)) >>>
      7) &
    mask;
  for (let t = 0; t < nt; t++) {
    let s = h(I[t * 3], I[t * 3 + 1], I[t * 3 + 2]);
    while (H[s] >= 0) s = (s + 1) & mask;
    H[s] = t;
  }
  return {
    has(a, b, c) {
      let s = h(a, b, c);
      while (H[s] >= 0) {
        const t = H[s] * 3,
          x = I[t],
          y = I[t + 1],
          z = I[t + 2];
        if (
          (x === a && y === b && z === c) ||
          (x === b && y === c && z === a) ||
          (x === c && y === a && z === b) ||
          (x === a && y === c && z === b) ||
          (x === b && y === a && z === c) ||
          (x === c && y === b && z === a)
        )
          return true;
        s = (s + 1) & mask;
      }
      return false;
    },
  };
}
const bitsOf = (A) => {
  const F = A instanceof Float32Array ? A : Float32Array.from(A);
  return new Int32Array(F.buffer, F.byteOffset, F.length);
};

function origins(chans, nv, in0, used, given) {
  const org = new Int32Array(nv).fill(-1);
  let extra = 0;
  for (let v = 0; v < nv; v++)
    if (in0[v]) org[v] = v;
    else if (used[v]) extra++;
  if (!extra) return { org, extra, found: 0 };
  if (given) {
    let found = 0;
    for (let v = 0; v < nv; v++)
      if (org[v] < 0 && used[v]) {
        const o = given[v];
        if (o >= 0 && o < nv && in0[o]) {
          org[v] = o;
          found++;
        }
      }
    return { org, extra, found };
  }
  const pick = ['normal', 'uv', 'extra', 'wind'].map((k) => chans.find((c) => c[0] === k)).filter(Boolean);
  const col = chans.find((c) => c[0] === 'color');
  const keys = pick.map(([, v, w]) => [bitsOf(v), w, 0, w]);
  if (col && col[2] === 4) keys.push([bitsOf(col[1]), 4, 3, 4]);
  if (!keys.length)
    for (const [k, v, w] of chans) if (k !== 'position' && k !== 'color') keys.push([bitsOf(v), w, 0, w]);
  if (!keys.length) return { org, extra, found: 0 };
  let cap = 64;
  while (cap < nv * 2) cap *= 2;
  const mask = cap - 1,
    head = new Int32Array(cap).fill(-1),
    next = new Int32Array(nv);
  const hash = (v) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < keys.length; i++) {
      const K = keys[i],
        B = K[0],
        o = v * K[1];
      for (let c = K[2]; c < K[3]; c++) h = Math.imul(h ^ B[o + c], 0x01000193) ^ (h >>> 13);
    }
    return (Math.imul(h, 0x9e3779b1) >>> 8) & mask;
  };
  const eq = (a, b) => {
    for (let i = 0; i < keys.length; i++) {
      const K = keys[i],
        B = K[0],
        w = K[1];
      for (let c = K[2]; c < K[3]; c++) if (B[a * w + c] !== B[b * w + c]) return false;
    }
    return true;
  };
  for (let v = nv - 1; v >= 0; v--)
    if (in0[v]) {
      const h = hash(v);
      next[v] = head[h];
      head[h] = v;
    }
  const P = chans.find((c) => c[0] === 'position')[1];
  let found = 0,
    last = -1;
  for (let v = 0; v < nv; v++) {
    if (in0[v] || !used[v]) continue;
    let best = -1,
      bd = Infinity,
      n = 0;
    for (let q = head[hash(v)]; q >= 0 && n < 256; q = next[q], n++) {
      if (!eq(q, v)) continue;
      const dx = P[q * 3] - P[v * 3],
        dy = P[q * 3 + 1] - P[v * 3 + 1],
        dz = P[q * 3 + 2] - P[v * 3 + 2];
      let d = dx * dx + dy * dy + dz * dz;
      if (q === last + 1) d *= 0.25;
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    if (best >= 0) {
      org[v] = best;
      last = best;
      found++;
    }
  }
  return { org, extra, found };
}

function piecesOf(P, I, nv, cls, given) {
  const pc = new Int32Array(nv).fill(-1);
  if (given) {
    const m = new Map();
    for (let t = 0; t < I.length; t++) {
      const v = I[t];
      if (pc[v] >= 0) continue;
      let p = m.get(given[v]);
      if (p === undefined) m.set(given[v], (p = m.size));
      pc[v] = p;
    }
    return { pc, np: m.size };
  }
  const par = new Int32Array(nv);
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
  for (let t = 0; t + 2 < I.length; t += 3) {
    join(I[t], I[t + 1]);
    join(I[t], I[t + 2]);
    pc[I[t]] = pc[I[t + 1]] = pc[I[t + 2]] = 0;
  }
  const B = bitsOf(P);
  let cap = 64;
  while (cap < nv * 2) cap *= 2;
  const mask = cap - 1,
    H = new Int32Array(cap).fill(-1),
    W = new Int32Array(nv);
  let dup = false;
  for (let v = 0; v < nv; v++) {
    if (pc[v] < 0) continue;
    const a = B[v * 3],
      b = B[v * 3 + 1],
      c = B[v * 3 + 2];
    let h = ((Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) >>> 3) & mask;
    for (;;) {
      const q = H[h];
      if (q < 0) {
        H[h] = v;
        W[v] = v;
        break;
      }
      if (B[q * 3] === a && B[q * 3 + 1] === b && B[q * 3 + 2] === c && cls[q] === cls[v]) {
        W[v] = q;
        dup = true;
        break;
      }
      h = (h + 1) & mask;
    }
  }
  if (dup) {
    const isD = new Uint8Array(nv);
    for (let v = 0; v < nv; v++) if (pc[v] >= 0 && W[v] !== v) isD[W[v]] = 1;
    const E = new Map();
    for (let t = 0; t + 2 < I.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const a = W[I[t + e]],
          b = W[I[t + ((e + 1) % 3)]];
        if (a === b || !isD[a] || !isD[b]) continue;
        const key = a < b ? a * nv + b : b * nv + a,
          o = E.get(key);
        if (o === undefined) E.set(key, I[t]);
        else join(o, I[t]);
      }
  }
  let np = 0;
  const id = new Int32Array(nv).fill(-1);
  for (let v = 0; v < nv; v++)
    if (pc[v] >= 0) {
      const r = find(v);
      if (id[r] < 0) id[r] = np++;
      pc[v] = id[r];
    }
  return { pc, np };
}

const VIEWS = [
  [0.3, 1, 0.2],
  [1, 0.3, 0.3],
  [-0.6, 0.35, 0.8],
  [-0.5, 0.3, -0.9],
  [0.5, 0.6, -0.7],
  [-0.8, 0.55, 0.1],
];
class Sight {
  constructor(B, res, views = VIEWS) {
    this.c = [(B[0] + B[3]) / 2, (B[1] + B[4]) / 2, (B[2] + B[5]) / 2];
    const r = Math.hypot(B[3] - B[0], B[4] - B[1], B[5] - B[2]) / 2 || 1;
    this.R = res;
    this.s = res / 2 / (r * 1.1);
    this.z = new Float32Array(res * res);
    this.id = new Int32Array(res * res);
    this.bw = new Float32Array(res * res * 2);
    this.V = views.map((d) => {
      const f = unit(d),
        up = Math.abs(f[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
      const a = unit([up[1] * f[2] - up[2] * f[1], up[2] * f[0] - up[0] * f[2], up[0] * f[1] - up[1] * f[0]]);
      return Float64Array.from([
        ...a,
        f[1] * a[2] - f[2] * a[1],
        f[2] * a[0] - f[0] * a[2],
        f[0] * a[1] - f[1] * a[0],
        ...f,
      ]);
    });
  }
  see(P, I, list, slot, W) {
    const { R, s, z, id, bw, c } = this,
      h = R / 2,
      n = list.length,
      X = this.X && this.X.length >= n * 3 ? this.X : (this.X = new Float32Array(n * 3));
    let cover = 0;
    const L = new Int32Array(I.length);
    for (let t = 0; t < I.length; t++) L[t] = slot[I[t]];
    for (const V of this.V) {
      const v0 = V[0] * s,
        v1 = V[1] * s,
        v2 = V[2] * s,
        v3 = V[3] * s,
        v4 = V[4] * s,
        v5 = V[5] * s,
        v6 = V[6],
        v7 = V[7],
        v8 = V[8],
        c0 = c[0],
        c1 = c[1],
        c2 = c[2];
      for (let i = 0; i < n; i++) {
        const p = list[i] * 3,
          x = P[p] - c0,
          y = P[p + 1] - c1,
          w = P[p + 2] - c2;
        X[i * 3] = h - 0.5 + x * v0 + y * v1 + w * v2;
        X[i * 3 + 1] = h - 0.5 + x * v3 + y * v4 + w * v5;
        X[i * 3 + 2] = x * v6 + y * v7 + w * v8;
      }
      z.fill(-Infinity);
      id.fill(-1);
      for (let t = 0; t + 2 < L.length; t += 3) {
        const a = L[t] * 3,
          b = L[t + 1] * 3,
          d = L[t + 2] * 3;
        const ax = X[a],
          ay = X[a + 1],
          bx = X[b] - ax,
          by = X[b + 1] - ay,
          cx = X[d] - ax,
          cy = X[d + 1] - ay;
        let x0 = Math.ceil(ax + (bx < cx ? (bx < 0 ? bx : 0) : cx < 0 ? cx : 0)),
          x1 = Math.floor(ax + (bx > cx ? (bx > 0 ? bx : 0) : cx > 0 ? cx : 0));
        if (x1 < x0) continue;
        let y0 = Math.ceil(ay + (by < cy ? (by < 0 ? by : 0) : cy < 0 ? cy : 0)),
          y1 = Math.floor(ay + (by > cy ? (by > 0 ? by : 0) : cy > 0 ? cy : 0));
        if (y1 < y0) continue;
        const ar = bx * cy - by * cx;
        if (ar === 0) continue;
        const inv = 1 / ar,
          az = X[a + 2],
          bz = X[b + 2] - az,
          cz = X[d + 2] - az;
        if (x0 < 0) x0 = 0;
        if (y0 < 0) y0 = 0;
        if (x1 >= R) x1 = R - 1;
        if (y1 >= R) y1 = R - 1;
        const e1 = cy * inv,
          f1 = -cx * inv,
          e2 = -by * inv,
          f2 = bx * inv;
        for (let y = y0; y <= y1; y++) {
          const py = y - ay,
            g1 = py * f1,
            g2 = py * f2;
          for (let x = x0; x <= x1; x++) {
            const px = x - ax;
            const w1 = px * e1 + g1;
            if (w1 < 0) continue;
            const w2 = px * e2 + g2;
            if (w2 < 0 || w1 + w2 > 1) continue;
            const zz = az + bz * w1 + cz * w2,
              o = y * R + x;
            if (zz > z[o]) {
              z[o] = zz;
              id[o] = t;
              bw[o * 2] = w1;
              bw[o * 2 + 1] = w2;
            }
          }
        }
      }
      for (let o = 0; o < R * R; o++) {
        const t = id[o];
        if (t < 0) continue;
        cover++;
        const w1 = bw[o * 2],
          w2 = bw[o * 2 + 1];
        W[L[t]] += 1 - w1 - w2;
        W[L[t + 1]] += w1;
        W[L[t + 2]] += w2;
      }
    }
    return cover;
  }
}

class Near {
  constructor(C, list) {
    this.C = C;
    const A = (this.A = Int32Array.from(list)),
      ax = (this.ax = new Uint8Array(A.length)),
      todo = [0, A.length];
    this.todo = new Int32Array(256);
    this.td = new Float64Array(128);
    while (todo.length) {
      const e = todo.pop(),
        s = todo.pop();
      if (e - s <= 1) continue;
      let x0 = Infinity,
        y0 = Infinity,
        z0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity,
        z1 = -Infinity;
      for (let i = s; i < e; i++) {
        const q = A[i] * 3,
          x = C[q],
          y = C[q + 1],
          z = C[q + 2];
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
      const ex = x1 - x0,
        ey = y1 - y0,
        ez = z1 - z0,
        k = ex >= ey && ex >= ez ? 0 : ey >= ez ? 1 : 2,
        m = (s + e) >> 1;
      let l = s,
        r = e - 1;
      while (l < r) {
        const pv = C[A[(l + r) >> 1] * 3 + k];
        let i = l,
          j = r;
        while (i <= j) {
          while (C[A[i] * 3 + k] < pv) i++;
          while (C[A[j] * 3 + k] > pv) j--;
          if (i <= j) {
            const w = A[i];
            A[i] = A[j];
            A[j] = w;
            i++;
            j--;
          }
        }
        if (m <= j) r = j;
        else if (m >= i) l = i;
        else break;
      }
      ax[m] = k;
      todo.push(s, m, m + 1, e);
    }
  }
  find(x, y, z, bi, bd) {
    const K = bi.length,
      A = this.A,
      C = this.C,
      ax = this.ax,
      S = this.todo,
      D = this.td;
    bi.fill(-1);
    bd.fill(Infinity);
    let sp = 1;
    S[0] = 0;
    S[1] = A.length;
    D[0] = 0;
    while (sp) {
      sp--;
      if (D[sp] >= bd[K - 1]) continue;
      let s = S[sp * 2],
        e = S[sp * 2 + 1];
      while (e > s) {
        const m = (s + e) >> 1,
          it = A[m],
          q = it * 3,
          dx = x - C[q],
          dy = y - C[q + 1],
          dz = z - C[q + 2],
          d = dx * dx + dy * dy + dz * dz;
        if (d < bd[K - 1]) {
          let i = K - 1;
          while (i > 0 && bd[i - 1] > d) {
            bd[i] = bd[i - 1];
            bi[i] = bi[i - 1];
            i--;
          }
          bd[i] = d;
          bi[i] = it;
        }
        const k = ax[m],
          df = k === 0 ? dx : k === 1 ? dy : dz;
        if (df * df < bd[K - 1] && sp < 127) {
          if (df < 0) {
            S[sp * 2] = m + 1;
            S[sp * 2 + 1] = e;
          } else {
            S[sp * 2] = s;
            S[sp * 2 + 1] = m;
          }
          D[sp++] = df * df;
        }
        if (df < 0) e = m;
        else s = m + 1;
      }
    }
  }
}

class Walker {
  constructor(Q, TI, TS, n, TN, leaf) {
    this.Q = Q;
    this.TI = TI;
    this.TS = TS;
    this.TN = TN;
    this.leaf = leaf;
    this.tree = null;
    const st = new Int32Array(n + 1);
    for (let i = 0; i < TS.length; i++) st[TS[i] + 1]++;
    for (let i = 0; i < n; i++) st[i + 1] += st[i];
    const fill = st.slice(0, n),
      L = new Int32Array(TS.length);
    for (let i = 0; i < TS.length; i++) L[fill[TS[i]]++] = (i / 3) | 0;
    this.st = st;
    this.L = L;
    this.seen = new Int32Array(n);
    this.tseen = new Int32Array(TI.length / 3);
    this.stamp = 0;
    this.t = -1;
    this.d = Infinity;
    this.s = 0;
    this.u = 0;
    this.cost = null;
  }
  test(t, x, y, z) {
    const TI = this.TI,
      i = t * 3;
    let d = triNear(x, y, z, this.Q, TI[i] * 3, TI[i + 1] * 3, TI[i + 2] * 3);
    if (d < this.d) {
      if (this.cost) {
        d = this.cost(t, d);
        if (d >= this.d) return;
      }
      this.d = d;
      this.t = t;
      this.s = BW[0];
      this.u = BW[1];
    }
  }
  walk(q, x, y, z) {
    const { st, L, TS, Q, TI, seen } = this;
    this.t = -1;
    this.d = Infinity;
    const stamp = ++this.stamp;
    let cur = q;
    for (let step = 0; step < 32 && cur >= 0; step++) {
      seen[cur] = stamp;
      const ts = this.tseen;
      for (let i = st[cur]; i < st[cur + 1]; i++) {
        const t = L[i];
        if (ts[t] !== stamp) {
          ts[t] = stamp;
          this.test(t, x, y, z);
        }
      }
      if (this.t < 0 || this.d === 0) break;
      let nq = -1,
        nw = -1;
      const w0 = 1 - this.s - this.u;
      for (let k = 0; k < 3; k++) {
        const c = TS[this.t * 3 + k];
        if (seen[c] === stamp) continue;
        const w = k === 0 ? w0 : k === 1 ? this.s : this.u;
        if (w > nw) {
          nw = w;
          nq = c;
        }
      }
      if (nw < 0.05 || (nw < 0.98 && this.s > 0.01 && this.u > 0.01 && w0 > 0.01)) break;
      cur = nq;
    }
    return this.t;
  }
  scan(list, a, b, x, y, z) {
    this.t = -1;
    this.d = Infinity;
    for (let i = a; i < b; i++) this.test(list[i], x, y, z);
    return this.t;
  }
  global(x, y, z, hint, max2 = Infinity) {
    const T = this.tree || (this.tree = new Tree(this.Q, this.TI));
    const t = T.near(x, y, z, hint, this.cost, max2);
    if (t >= 0) {
      this.t = t;
      this.d = T.d2;
      this.s = T.s;
      this.u = T.u;
    }
    return t;
  }
}

function sharpen(val, n, nf, acc, S, pick, ns, RI, RW, iters) {
  const lo = Float64Array.from(val),
    hi = Float64Array.from(val),
    gr = new Float64Array(n * nf),
    gw = new Float64Array(n);
  for (let j = 0; j < ns; j++) {
    const a = RI[j * 3];
    if (a < 0) continue;
    const o = pick[j] * S,
      iw = 1 / acc[o],
      w = RW[j * 4 + 3];
    for (let e = 0; e < 3; e++) {
      const bw = RW[j * 4 + e];
      if (bw <= 0) continue;
      const q = RI[j * 3 + e];
      gw[q] += bw * w;
      if (bw > 0.15)
        for (let f = 0; f < nf; f++) {
          const x = acc[o + 4 + f] * iw,
            i = q * nf + f;
          if (x < lo[i]) lo[i] = x;
          else if (x > hi[i]) hi[i] = x;
        }
    }
  }
  for (let it = 0; it < iters; it++) {
    if (it) gr.fill(0);
    for (let j = 0; j < ns; j++) {
      const a = RI[j * 3];
      if (a < 0) continue;
      const o = pick[j] * S + 4,
        iw = 1 / acc[o - 4];
      const A1 = a * nf,
        B1 = RI[j * 3 + 1] * nf,
        C1 = RI[j * 3 + 2] * nf,
        ra = RW[j * 4],
        rb = RW[j * 4 + 1],
        rc = RW[j * 4 + 2],
        w = RW[j * 4 + 3];
      for (let f = 0; f < nf; f++) {
        const e = (acc[o + f] * iw - (ra * val[A1 + f] + rb * val[B1 + f] + rc * val[C1 + f])) * w;
        gr[A1 + f] += e * ra;
        gr[B1 + f] += e * rb;
        gr[C1 + f] += e * rc;
      }
    }
    for (let q = 0; q < n; q++) {
      if (!(gw[q] > 0)) continue;
      const kq = 1.6 / gw[q];
      for (let f = 0, i = q * nf; f < nf; f++, i++) {
        const x = val[i] + gr[i] * kq;
        val[i] = x < lo[i] ? lo[i] : x > hi[i] ? hi[i] : x;
      }
    }
  }
}

function flood(seed, queue, qt, nb, nbl) {
  let qh = 0;
  while (qh < qt) {
    const j = queue[qh++],
      sd = seed[j];
    for (let i = nb[j]; i < nb[j + 1]; i++) {
      const m = nbl[i];
      if (seed[m] < 0) {
        seed[m] = sd;
        queue[qt++] = m;
      }
    }
  }
}

export function carryShade(chain, opts = {}) {
  opts = opts || {};
  const gk = chain && (chain.geometry ? 'geometry' : chain.geo ? 'geo' : null);
  if (!gk || chain.carried) return chain;
  const grouped = !chain.levels && Array.isArray(chain.groups);
  const sets = grouped ? chain.groups.map((G) => (G && G.levels) || []) : [chain.levels || []];
  if (!sets.some((L) => L.length > 1)) return chain;
  const g = { ...chain[gk] };
  if (opts.ao) g.ao = opts.ao;
  if (opts.sun) g.sun = opts.sun;
  const P = g.position;
  if (!P || !P.length) return chain;
  const nv = (P.length / 3) | 0,
    leaf = isLeaf(opts.kind);
  const from = Math.max(1, opts.from || 1),
    nk = opts.normals === false ? 0 : (opts.normals ?? (leaf ? LEAF_N : SOLID_N)),
    match = opts.match !== false;
  const tol = opts.tolerance ?? 0.02,
    slack = opts.slack ?? 0.005;
  const chans = channels(g, nv),
    ids = idList(opts, g, nv, leaf),
    cls = classes(ids, nv, leaf ? null : opts.pieces);
  let ncls = 1;
  for (let i = 0; i < nv; i++) if (cls[i] >= ncls) ncls = cls[i] + 1;
  const users = new Int32Array(nv),
    in0 = new Uint8Array(nv);
  let lid = 0,
    n0 = 0;
  for (const L of sets)
    for (let l = 0; l < L.length; l++) {
      const I = idxOf(L[l]);
      if (!I) continue;
      lid++;
      if (l === 0) n0 += I.length;
      for (let t = 0; t < I.length; t++) {
        const v = I[t],
          u = users[v];
        if (l === 0) in0[v] = 1;
        if (l < from) users[v] = -1;
        else if (u === 0) users[v] = lid;
        else if (u !== lid) users[v] = -1;
      }
    }
  const GI = g.index || g.indices;
  const whole = !GI || GI.length === n0 || grouped;
  if (GI && !whole)
    for (let t = 0; t < GI.length; t++) {
      users[GI[t]] = -1;
      in0[GI[t]] = 1;
    }
  const inPlace = opts.inPlace ?? whole;
  const all0 = concat(sets.map((L) => idxOf(L[0])).filter(Boolean));
  const N = g.normal || faceNormals(P, all0, nv);
  const O = origins(chans, nv, in0, users, opts.origin || chain.origin);
  const org = O.org;
  let Q = P;
  if (O.found) {
    Q = Float32Array.from(P);
    for (let v = 0; v < nv; v++) {
      const o = org[v];
      if (o >= 0 && o !== v) {
        Q[v * 3] = P[o * 3];
        Q[v * 3 + 1] = P[o * 3 + 1];
        Q[v * 3 + 2] = P[o * 3 + 2];
      }
    }
  }
  const refitted = (v, w, c) => {
    if (!O.found) return false;
    let d = 0;
    for (let i = 0; i < nv; i++) {
      const o = org[i];
      if (o >= 0 && o !== i && Math.abs(v[i * w + c] - v[o * w + c]) > 1e-6 && ++d > 2) return true;
    }
    return false;
  };
  const F = [],
    skip = new Set([].concat(opts.skip || []));
  const coded = coding(opts.coded ?? chain.coded ?? chain.occlCoded ?? g.occlCoded);
  const addF = (name, only, asked) => {
    const v = g[name];
    if (!isFloat(v) || !v.length || v.length % nv || skip.has(name)) return;
    const w = v.length / nv;
    for (let c = 0; c < w; c++) {
      if (only != null && only !== c) continue;
      const label = w === 1 ? name : name + '.' + (name === 'color' ? 'rgba' : 'xyzw')[c];
      if (skip.has(label) || skip.has(name + '.' + 'xyzw'[c])) continue;
      if (ids.some((d) => d.v === v && d.c === c) || F.some((f) => f.v === v && f.c === c)) continue;
      let lo = Infinity,
        hi = -Infinity;
      for (let i = c; i < v.length; i += w) {
        const x = v[i];
        if (x < lo) lo = x;
        if (x > hi) hi = x;
      }
      if (!(hi - lo > 1e-6) || !Number.isFinite(lo + hi)) continue;
      if (!asked && opts.refit !== true && refitted(v, w, c)) continue;
      const f = { name, label, v, w, c, lo: -Infinity, hi: Infinity, scale: 1 };
      if (name === 'color' && c === 3 && coded)
        Object.assign(f, { dec: coded.dec, enc: coded.enc, lo: coded.lo, hi: coded.hi, gain: true });
      else if (lo >= 0 && hi <= 1) {
        f.lo = 0;
        f.hi = 1;
        if (name === 'color' && c < 3) f.scale = Math.max(0.05, hi);
      } else {
        f.scale = Math.max(1e-6, hi - lo);
        if (lo >= 0) f.lo = 0;
      }
      if (name === 'color' && c === 3 && !coded && hi > 1) {
        f.lo = Math.min(lo, 0);
        f.hi = hi;
      }
      F.push(f);
    }
  };
  for (const k of SHADE_CH) addF(k);
  if (opts.color !== false) addF('color', null, opts.color === true);
  for (const s of [].concat(opts.channels || [])) {
    const [ch, ax] = s.split('.');
    addF(ch, ax == null ? null : (AX[ax] ?? +ax), true);
  }
  const nf = F.length,
    S = nf + 4;
  const read = (f, i) => {
    const x = f.v[i * f.w + f.c];
    return f.dec ? f.dec(x) : x;
  };
  let main = F.findIndex((f) => f.name === 'ao');
  if (main < 0) main = F.findIndex((f) => f.name === 'color' && f.c === 3);
  if (main < 0 && nf) main = 0;
  const roughF = opts.widen ? F.findIndex((f) => f.name === 'rough' || f.name === 'roughness') : -1;
  const unitOf = (f) => (F[f].gain ? 1 : F[f].scale);
  const NL = new Float32Array(nv),
    U = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) {
    const x = N[i * 3],
      y = N[i * 3 + 1],
      z = N[i * 3 + 2],
      l = Math.sqrt(x * x + y * y + z * z);
    NL[i] = l;
    if (l > 1e-8) {
      U[i * 3] = x / l;
      U[i * 3 + 1] = y / l;
      U[i * 3 + 2] = z / l;
    }
  }
  const keepN = O.found && g.normal && opts.normals == null && refitted(g.normal, 3, 0);
  const nK = keepN ? 0 : nk;
  const slot = new Int32Array(nv).fill(-1),
    plans = [],
    copies = [];
  const prevCopy = new Int32Array(nv).fill(-1),
    at = O.found ? new Int32Array(nv).fill(-1) : null,
    seed = new Int32Array(nv).fill(-1),
    queue = new Int32Array(nv),
    s0 = new Int32Array(nv).fill(-1),
    area0 = new Float32Array(nv),
    area1 = new Float32Array(nv);
  const outSets = sets.map((L) => L.slice());
  const ntol = 1 - Math.cos(((opts.normalTolerance ?? (tol > 0 ? 5 : 0)) * Math.PI) / 180);
  let nUsed = 0;
  for (let v = 0; v < nv; v++) nUsed += in0[v];
  const maxExtra = opts.maxExtra ?? 0.25,
    budget = maxExtra >= 0 ? Math.floor(maxExtra * nUsed) : Infinity,
    rooms = new Map();
  if (budget < Infinity) {
    const all = [];
    for (const L of sets) for (let l = from; l < L.length; l++) if (idxOf(L[l])) all.push(L[l]);
    all.sort((a, b) => (b.error || 0) - (a.error || 0) || idxOf(a).length - idxOf(b).length);
    let left = budget;
    for (const lv of all) {
      const r = Math.min(left, Math.ceil(new Set(idxOf(lv)).size * 0.5));
      rooms.set(lv, r);
      left -= r;
    }
  }
  const useSight = (opts.visible ?? true) && nf > 0 && match;
  lid = 0;
  sets.forEach((L, si) => {
    const base = lid;
    lid += L.filter((l) => idxOf(l)).length;
    if (L.length <= from || !idxOf(L[0])) return;
    const I0 = idxOf(L[0]),
      A0 = areaInto(P, I0, area0);
    let cnt = 0;
    for (let t = 0; t < I0.length; t++) if (slot[I0[t]] < 0) slot[I0[t]] = cnt++;
    const src0 = new Int32Array(cnt);
    for (let t = 0; t < I0.length; t++) src0[slot[I0[t]]] = I0[t];
    let sight = useSight
      ? new Sight(bounds(P, I0), opts.sightRes || (I0.length > 150000 ? 192 : 128), opts.views)
      : null;
    const V0 = new Float64Array(cnt);
    if (sight && sight.see(P, I0, src0, slot, V0) < 400) sight = null;
    for (let j = 0; j < cnt; j++) slot[src0[j]] = -1;
    let w0 = 0,
      v0 = 0;
    for (let j = 0; j < cnt; j++) {
      w0 += A0[src0[j]];
      v0 += V0[j];
    }
    if (!(w0 > 0)) {
      for (let j = 0; j < cnt; j++) A0[src0[j]] = 0;
      return;
    }
    const acc0 = new Float64Array(cnt * S),
      target = new Float64Array(nf);
    let wt = 0;
    const mixV = sight ? (opts.gatherVisible ?? GATHER_V) : 0,
      vk = v0 > 0 ? w0 / v0 : 0;
    for (let j = 0; j < cnt; j++) {
      const v = src0[j],
        a = A0[v],
        w = a * (1 - mixV) + V0[j] * vk * mixV,
        o = j * S,
        tw = sight ? V0[j] : a;
      acc0[o] = w;
      wt += tw;
      acc0[o + 1] = U[v * 3] * w;
      acc0[o + 2] = U[v * 3 + 1] * w;
      acc0[o + 3] = U[v * 3 + 2] * w;
      for (let f = 0; f < nf; f++) {
        const x = read(F[f], v);
        acc0[o + 4 + f] = x * w;
        target[f] += x * tw;
      }
    }
    for (let f = 0; f < nf; f++) target[f] /= wt;
    let pc = null,
      np = 0,
      PC = null;
    if (leaf) {
      ({ pc, np } = piecesOf(P, I0, nv, cls, opts.pieces && opts.pieces.length >= nUsed ? opts.pieces : null));
      PC = new Float64Array(np * 4);
      for (let j = 0; j < cnt; j++) {
        const v = src0[j],
          p = pc[v] * 4,
          a = A0[v] + 1e-20;
        PC[p] += P[v * 3] * a;
        PC[p + 1] += P[v * 3 + 1] * a;
        PC[p + 2] += P[v * 3 + 2] * a;
        PC[p + 3] += a;
      }
      const C3 = new Float32Array(np * 3);
      for (let p = 0; p < np; p++) for (let k = 0; k < 3; k++) C3[p * 3 + k] = PC[p * 4 + k] / PC[p * 4 + 3];
      PC = C3;
    }
    const tri0 = leaf ? null : triSet(I0);
    const nb = new Int32Array(cnt + 1);
    for (let j = 0; j < cnt; j++) s0[src0[j]] = j;
    for (let t = 0; t < I0.length; t++) nb[s0[I0[t]] + 1]++;
    for (let j = 0; j < cnt; j++) nb[j + 1] += nb[j];
    const nbl = new Int32Array(I0.length);
    {
      const fl = nb.slice(0, cnt);
      for (let t = 0; t + 2 < I0.length; t += 3)
        for (let e = 0; e < 3; e++) nbl[fl[s0[I0[t + e]]]++] = s0[I0[t + ((e + 1) % 3)]];
    }
    const src = src0,
      acc = acc0,
      pick = new Int32Array(cnt);
    let k = base;
    for (let l = 0; l < L.length; l++) {
      const I = idxOf(L[l]);
      if (!I) continue;
      k++;
      if (l < from || I.length < 3) continue;
      const nt = (I.length / 3) | 0,
        A = areaInto(P, I, area1),
        list = [];
      let total = 0;
      for (let t = 0; t < nt * 3; t++) {
        const v = I[t];
        if (slot[v] < 0) {
          slot[v] = list.length;
          list.push(v);
        }
      }
      const T = Int32Array.from(list),
        n = T.length,
        sum = new Float64Array(n * S),
        W = new Float64Array(n);
      for (let q = 0; q < n; q++) {
        W[q] = A[T[q]];
        total += W[q];
      }
      let M = W;
      if (sight) {
        M = new Float64Array(n);
        if (sight.see(P, I, T, slot, M) < 100) M = W;
      }
      let foreign = 0;
      for (let q = 0; q < n; q++) {
        const o = org[T[q]];
        if (o < 0) foreign++;
        else if (o !== T[q]) at[o] = q;
      }
      const slotOf = (v) => (slot[v] >= 0 ? slot[v] : at ? at[v] : -1);
      const byPiece = leaf && foreign <= n * 0.05 && np > 1;
      const pieceOf = (v) => {
        const o = org[v];
        return o >= 0 ? pc[o] : -1;
      };
      const moved = new Uint8Array(n),
        kept = new Float64Array(n),
        J = new Uint32Array(nt * 3),
        TS = new Int32Array(nt * 3);
      let tn = 0;
      for (let t = 0; t < nt; t++) {
        const a = I[t * 3],
          b = I[t * 3 + 1],
          c = I[t * 3 + 2];
        if (tri0 && tri0.has(a, b, c)) {
          const ar = triArea(P, a, b, c) / 3;
          kept[slot[a]] += ar;
          kept[slot[b]] += ar;
          kept[slot[c]] += ar;
          continue;
        }
        for (let e = 0; e < 3; e++) {
          const v = I[t * 3 + e],
            q = slot[v];
          moved[q] = 1;
          J[tn * 3 + e] = v;
          TS[tn * 3 + e] = q;
        }
        tn++;
      }
      const TI = J.subarray(0, tn * 3),
        TL = TS.subarray(0, tn * 3),
        TN = new Float32Array(tn * 3);
      for (let t = 0; t < tn; t++) {
        const a = TI[t * 3] * 3,
          b = TI[t * 3 + 1] * 3,
          c = TI[t * 3 + 2] * 3;
        const x = U[a] + U[b] + U[c],
          y = U[a + 1] + U[b + 1] + U[c + 1],
          z = U[a + 2] + U[b + 2] + U[c + 2],
          len = Math.sqrt(x * x + y * y + z * z) || 1;
        TN[t * 3] = x / len;
        TN[t * 3 + 1] = y / len;
        TN[t * 3 + 2] = z / len;
      }
      const Wk = new Walker(Q, TI, TL, n, TN, leaf);
      let nx = 0,
        ny = 0,
        nz = 0,
        c0 = 0,
        sc = 0,
        pen = 0;
      const hasC = (t) => cls[TI[t * 3]] === c0 || cls[TI[t * 3 + 1]] === c0 || cls[TI[t * 3 + 2]] === c0;
      Wk.cost = (t, d) => {
        let dt = nx * TN[t * 3] + ny * TN[t * 3 + 1] + nz * TN[t * 3 + 2];
        if (leaf && dt < 0) dt = -dt;
        return d + sc * (1 - dt) + (pen > 0 && !hasC(t) ? pen : 0);
      };
      const present = new Uint8Array(ncls);
      for (let q = 0; q < n; q++) present[cls[T[q]]] = 1;
      const cap = Math.floor(
          Math.max(
            opts.minSamples ?? 8000,
            Math.min(n * (opts.perVertex ?? 8), Math.max(n * 3, opts.maxSamples ?? 60000)),
          ),
        ),
        stride = cnt > cap ? cnt / cap : 1,
        ns = stride > 1 ? cap : cnt;
      for (let i = 0; i < ns; i++)
        pick[i] = stride > 1 ? Math.min(cnt - 1, Math.floor((i + ((i * 0.618034) % 1)) * stride)) : i;
      const RI = new Int32Array(ns * 3).fill(-1),
        RW = new Float32Array(ns * 4);
      const splat = (q, o, w) => {
        const m = q * S,
          u = T[q] * 3,
          r = w / acc[o];
        const fl = leaf && acc[o + 1] * U[u] + acc[o + 2] * U[u + 1] + acc[o + 3] * U[u + 2] < 0 ? -r : r;
        sum[m] += w;
        sum[m + 1] += acc[o + 1] * fl;
        sum[m + 2] += acc[o + 2] * fl;
        sum[m + 3] += acc[o + 3] * fl;
        for (let f = 4; f < S; f++) sum[m + f] += acc[o + f] * r;
      };
      for (let j = 0; j < cnt; j++) seed[j] = -1;
      let qt = 0;
      for (let q = 0; q < n; q++) {
        const o = org[T[q]];
        if (o >= 0 && s0[o] >= 0 && Wk.st[q + 1] > Wk.st[q]) {
          seed[s0[o]] = q;
          queue[qt++] = s0[o];
        }
      }
      flood(seed, queue, qt, nb, nbl);
      let pst = null,
        plist = null,
        pseed = null,
        lost = null;
      if (byPiece) {
        pst = new Int32Array(np + 1);
        pseed = new Int32Array(np).fill(-1);
        lost = new Float64Array(np * S);
        for (let t = 0; t < tn; t++) {
          const p = pieceOf(TI[t * 3]);
          if (p >= 0) {
            pst[p + 1]++;
            pseed[p] = TL[t * 3];
          }
        }
        for (let p = 0; p < np; p++) pst[p + 1] += pst[p];
        const fl = pst.slice(0, np);
        plist = new Int32Array(pst[np]);
        for (let t = 0; t < tn; t++) {
          const p = pieceOf(TI[t * 3]);
          if (p >= 0) plist[fl[p]++] = t;
        }
      }
      let hint = -1;
      const wavg = w0 / Math.max(1, cnt),
        far2 = (total / Math.max(1, nt)) * 0.4;
      for (let j = 0; j < ns; j++) {
        const jj = pick[j],
          v = src[jj],
          o = jj * S;
        let w = acc[o] * stride;
        if (!(w > 0)) continue;
        const ov = org[v] >= 0 ? org[v] : v,
          q = slotOf(ov);
        if (q >= 0 && (kept[q] > 0 || !moved[q])) {
          const kw = Math.min(w, (kept[q] / Math.max(A0[v], 1e-30)) * acc[o] * stride);
          if (kw > 0) {
            splat(q, o, kw);
            w -= kw;
          }
          if (!moved[q] || w <= acc[o] * stride * 1e-3) {
            if (w > 0) splat(q, o, w);
            continue;
          }
        }
        if (!tn) {
          if (q >= 0) splat(q, o, w);
          continue;
        }
        if (q >= 0 && seed[jj] === q && kept[q] === 0) {
          const t = Wk.L[Wk.st[q]],
            e = TL[t * 3] === q ? 0 : TL[t * 3 + 1] === q ? 1 : 2;
          splat(q, o, w);
          RI[j * 3] = TL[t * 3];
          RI[j * 3 + 1] = TL[t * 3 + 1];
          RI[j * 3 + 2] = TL[t * 3 + 2];
          RW[j * 4 + e] = 1;
          RW[j * 4 + 3] = w;
          continue;
        }
        nx = acc[o + 1];
        ny = acc[o + 2];
        nz = acc[o + 3];
        const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nx /= nl;
        ny /= nl;
        nz /= nl;
        c0 = cls[v];
        sc = Math.min(acc[o], 4 * wavg) * 2;
        pen = 0;
        const px = Q[v * 3],
          py = Q[v * 3 + 1],
          pz = Q[v * 3 + 2];
        let t = -1;
        if (byPiece) {
          const p = pieceOf(v);
          if (p >= 0) {
            const a = pst[p],
              b = pst[p + 1];
            if (a === b) {
              const m = p * S;
              for (let f = 0; f < S; f++) lost[m + f] += acc[o + f] * stride;
              continue;
            }
            if (ncls > 1 && present[c0]) pen = sc * 8;
            t =
              b - a <= 16 ? Wk.scan(plist, a, b, px, py, pz) : Wk.walk(seed[jj] >= 0 ? seed[jj] : pseed[p], px, py, pz);
          }
        }
        if (t < 0) {
          const sd = seed[jj];
          if (sd >= 0) {
            t = Wk.walk(sd, px, py, pz);
            if (t >= 0 && Wk.d > far2 + sc) t = -1;
          }
          if (t < 0) {
            t = Wk.global(px, py, pz, hint);
            if (t < 0) continue;
          }
          hint = t;
          if (ncls > 1 && present[c0] && !hasC(t)) {
            const d0 = Wk.d;
            pen = d0 * 3 + sc * 8 + 1e-12;
            Wk.global(px, py, pz, t, d0 + pen + sc * 2);
            t = Wk.t;
          }
        }
        if (t < 0) continue;
        let s = Wk.s,
          u = Wk.u,
          r = Math.max(0, 1 - s - u);
        const qa = TL[t * 3],
          qb = TL[t * 3 + 1],
          qc = TL[t * 3 + 2];
        if (ncls > 1) {
          const ka = cls[T[qa]] === c0,
            kb = cls[T[qb]] === c0,
            kc = cls[T[qc]] === c0;
          if ((ka || kb || kc) && !(ka && kb && kc)) {
            r = ka ? r + 1e-3 : 0;
            s = kb ? s + 1e-3 : 0;
            u = kc ? u + 1e-3 : 0;
            const z = 1 / (r + s + u);
            r *= z;
            s *= z;
            u *= z;
          }
        }
        if (r > 1e-4) splat(qa, o, w * r);
        if (s > 1e-4) splat(qb, o, w * s);
        if (u > 1e-4) splat(qc, o, w * u);
        RI[j * 3] = qa;
        RI[j * 3 + 1] = qb;
        RI[j * 3 + 2] = qc;
        RW[j * 4] = r;
        RW[j * 4 + 1] = s;
        RW[j * 4 + 2] = u;
        RW[j * 4 + 3] = w;
      }
      const val = new Float64Array(n * nf),
        nor = new Float32Array(n * 3),
        spr = new Float32Array(n);
      for (let q = 0; q < n; q++) {
        const u = T[q],
          m = q * S,
          p = u * 3;
        if (!(sum[m] > 0)) {
          const w = Math.max(A[u], 1e-20);
          sum[m] = w;
          for (let c = 0; c < 3; c++) sum[m + 1 + c] = U[p + c] * w;
          for (let f = 0; f < nf; f++) sum[m + 4 + f] = read(F[f], u) * w;
        }
        const w = sum[m];
        for (let f = 0; f < nf; f++) val[q * nf + f] = sum[m + 4 + f] / w;
        let x = sum[m + 1] / w,
          y = sum[m + 2] / w,
          z = sum[m + 3] / w;
        const len = Math.sqrt(x * x + y * y + z * z);
        nor[q * 3] = U[p];
        nor[q * 3 + 1] = U[p + 1];
        nor[q * 3 + 2] = U[p + 2];
        if (!moved[q] || !(NL[u] > 1e-8)) continue;
        spr[q] = clamp(1 - len, 0, 1);
        if (len > 1e-3 && nK > 0) {
          x /= len;
          y /= len;
          z /= len;
          const dt = x * U[p] + y * U[p + 1] + z * U[p + 2];
          const kk = nK * clamp((dt - 0.2) / 0.4, 0, 1);
          x = U[p] + (x - U[p]) * kk;
          y = U[p + 1] + (y - U[p + 1]) * kk;
          z = U[p + 2] + (z - U[p + 2]) * kk;
          const l2 = Math.sqrt(x * x + y * y + z * z) || 1;
          nor[q * 3] = x / l2;
          nor[q * 3 + 1] = y / l2;
          nor[q * 3 + 2] = z / l2;
        }
      }
      const iters = opts.sharpen ?? SHARPEN;
      if (iters > 0 && nf) sharpen(val, n, nf, acc, S, pick, ns, RI, RW, iters);
      if (byPiece && nf) {
        const own = new Float64Array(np * S),
          got = new Float64Array(np * S),
          pcls = new Int32Array(np),
          live = [];
        for (let q = 0; q < n; q++) {
          const p = pieceOf(T[q]);
          if (p < 0) continue;
          pcls[p] = cls[T[q]];
          for (let f = 0; f < S; f++) own[p * S + f] += sum[q * S + f];
        }
        let anyLost = false;
        for (let p = 0; p < np; p++) {
          if (own[p * S] > 0) live.push(p);
          else if (lost[p * S] > 0) anyLost = true;
        }
        if (anyLost && live.length) {
          const lcls = new Int32Array(np);
          for (let j = 0; j < cnt; j++) lcls[pc[src[j]]] = cls[src[j]];
          const K = opts.heirs ?? HEIRS,
            bi = new Int32Array(K),
            bd = new Float64Array(K),
            byC = new Map();
          let any = null;
          for (const p of live) {
            let a = byC.get(pcls[p]);
            if (!a) byC.set(pcls[p], (a = []));
            a.push(p);
          }
          const trees = new Map();
          for (let p = 0; p < np; p++) {
            if (own[p * S] > 0 || !(lost[p * S] > 0)) continue;
            const cc = lcls[p];
            let G = trees.get(cc);
            if (!G) {
              const a = byC.get(cc);
              G = a ? new Near(PC, a) : any || (any = new Near(PC, live));
              trees.set(cc, G);
            }
            G.find(PC[p * 3], PC[p * 3 + 1], PC[p * 3 + 2], bi, bd);
            let tw = 0;
            const eps = bd[0] * 0.25 + 1e-10;
            for (let i = 0; i < K; i++) if (bi[i] >= 0) tw += 1 / (bd[i] + eps);
            for (let i = 0; i < K; i++)
              if (bi[i] >= 0) {
                const r = 1 / (bd[i] + eps) / tw,
                  m = bi[i] * S;
                for (let f = 0; f < S; f++) got[m + f] += lost[p * S + f] * r;
              }
          }
          const share = opts.inherit ?? INHERIT;
          for (let q = 0; q < n; q++) {
            const p = pieceOf(T[q]);
            if (p < 0) continue;
            const m = p * S,
              gw = got[m] * share;
            if (!(gw > 0)) continue;
            const ow = own[m],
              a = gw / (ow + gw);
            for (let f = 0; f < nf; f++) {
              const mo = own[m + 4 + f] / ow,
                mg = got[m + 4 + f] / got[m],
                want = mo + (mg - mo) * a,
                i = q * nf + f;
              val[i] =
                F[f].gain || (F[f].name === 'color' && F[f].c < 3)
                  ? clamp(val[i] * clamp(want / Math.max(mo, 1e-9), 0.5, 2), F[f].lo, F[f].hi)
                  : clamp(val[i] + (want - mo), F[f].lo, F[f].hi);
            }
          }
        }
      }
      let wa = 0;
      for (let q = 0; q < n; q++) wa += M[q];
      const mean = (f) => {
        let s = 0;
        for (let q = 0; q < n; q++) s += M[q] * val[q * nf + f];
        return wa > 0 ? s / wa : 0;
      };
      const report = { channel: main >= 0 ? F[main].label : null, target: 0, before: 0, after: 0 };
      if (main >= 0) {
        let s = 0;
        for (let q = 0; q < n; q++) s += M[q] * read(F[main], T[q]);
        report.target = target[main];
        report.before = wa > 0 ? s / wa : 0;
      }
      const free = new Uint8Array(n),
        dst = new Int32Array(n),
        own0 = new Float64Array(n * nf);
      for (let q = 0; q < n; q++) for (let f = 0; f < nf; f++) own0[q * nf + f] = read(F[f], T[q]);
      const itol = tol > 0 ? 1 / tol : 1e9,
        intol = ntol > 0 ? 1 / ntol : 1e9,
        useN = !!g.normal && nK > 0;
      const gap = (q, other, oo, Mn, mo) => {
        let d = 0;
        for (let f = 0; f < nf; f++) {
          const a = val[q * nf + f],
            b = other[oo + f],
            e = (F[f].gain ? Math.abs(Math.log(a / b)) / 1.5 : Math.abs(a - b) / F[f].scale) * itol;
          if (e > d) d = e;
        }
        if (useN) {
          const e = (1 - (nor[q * 3] * Mn[mo] + nor[q * 3 + 1] * Mn[mo + 1] + nor[q * 3 + 2] * Mn[mo + 2])) * intol;
          if (e > d) d = e;
        }
        return d;
      };
      const close = (q, other, oo, Mn, mo) => gap(q, other, oo, Mn, mo) <= cut;
      let cut = tol > 0 ? 1 : -1;
      const want = val.slice();
      const prevOf = (u) => prevCopy[org[u] >= 0 ? org[u] : u];
      const room = budget < Infinity ? Math.max(0, Math.min(budget - copies.length, rooms.get(L[l]) ?? 0)) : Infinity;
      if (room === 0 && !(inPlace && O.extra)) {
        for (let q = 0; q < n; q++) {
          slot[T[q]] = -1;
          if (at && org[T[q]] >= 0) at[org[T[q]]] = -1;
          A[T[q]] = 0;
        }
        continue;
      }
      const choose = (strict) => {
        val.set(want);
        cut = tol > 0 ? 1 : -1;
        if (strict === 1 && match) {
          for (let q = 0; q < n; q++) free[q] = moved[q];
          for (let f = 0; f < nf; f++) holdMean(val, nf, f, M, free, target[f], F[f]);
        }
        if (room < n) {
          const D = [];
          for (let q = 0; q < n; q++) {
            if (!moved[q] || (inPlace && users[T[q]] === k)) continue;
            const d = gap(q, own0, q * nf, U, T[q] * 3);
            if (d > cut || strict >= 2) D.push(d);
          }
          if (D.length > room) {
            D.sort((a, b) => b - a);
            cut = room > 0 ? D[room] : Infinity;
            strict = 1;
          }
        }
        for (let q = 0; q < n; q++) {
          const u = T[q],
            pc0 = prevOf(u),
            same = pc0 >= 0 && copies[pc0].src === u;
          free[q] = 0;
          dst[q] = u;
          if (opts.share && same) {
            dst[q] = nv + pc0;
            continue;
          }
          if (!moved[q] && strict < 3) continue;
          if ((tol > 0 || cut > 0) && strict < 2) {
            if (close(q, own0, q * nf, U, u * 3)) continue;
            if (same && close(q, copies[pc0].val, 0, copies[pc0].nor, 0)) {
              dst[q] = nv + pc0;
              continue;
            }
          }
          free[q] = 1;
        }
        for (let q = 0; q < n; q++)
          if (!free[q]) {
            const d = dst[q];
            for (let f = 0; f < nf; f++) val[q * nf + f] = d >= nv ? copies[d - nv].val[f] : own0[q * nf + f];
          }
        if (match)
          for (let f = 0; f < nf; f++)
            holdMean(
              val,
              nf,
              f,
              M,
              free,
              target[f],
              F[f],
              strict < 2 && room === Infinity ? 0.1 * (F[f].gain ? target[f] : unitOf(f)) : Infinity,
            );
      };
      choose(0);
      if (match && !opts.share && (tol > 0 || room < n))
        for (let s = 1; s < (room < n ? 3 : 4); s++) {
          let off = false;
          for (let f = 0; f < nf; f++)
            if (Math.abs(mean(f) - target[f]) > slack * (F[f].gain ? target[f] : unitOf(f))) off = true;
          if (!off) break;
          choose(s);
        }
      if (roughF >= 0)
        for (let q = 0; q < n; q++) if (free[q]) val[q * nf + roughF] = widenRoughness(val[q * nf + roughF], spr[q]);
      if (main >= 0) report.after = mean(main);
      for (let q = 0; q < n; q++) {
        const u = T[q];
        if (free[q]) {
          const rec = { src: u, val: val.slice(q * nf, q * nf + nf), nor: nor.slice(q * 3, q * 3 + 3), spr: spr[q] };
          if (inPlace && users[u] === k && !opts.share) {
            rec.at = u;
            plans.push(rec);
            dst[q] = u;
          } else {
            prevCopy[org[u] >= 0 ? org[u] : u] = copies.length;
            dst[q] = nv + copies.length;
            rec.at = dst[q];
            copies.push(rec);
          }
        }
        slot[u] = dst[q];
      }
      const OI = new Uint32Array(I.length);
      for (let t = 0; t < I.length; t++) OI[t] = slot[I[t]];
      for (let q = 0; q < n; q++) {
        slot[T[q]] = -1;
        if (at && org[T[q]] >= 0) at[org[T[q]]] = -1;
      }
      for (let q = 0; q < n; q++) A[T[q]] = 0;
      outSets[si][l] = { ...L[l], [L[l].index ? 'index' : 'indices']: OI, shade: report };
    }
    for (let j = 0; j < cnt; j++) {
      A0[src0[j]] = 0;
      s0[src0[j]] = -1;
    }
  });
  const extraN = copies.length,
    n2 = nv + extraN,
    source = new Uint32Array(extraN),
    out = { ...g };
  for (let i = 0; i < extraN; i++) source[i] = copies[i].src;
  const touched = new Set(F.map((f) => f.name));
  if (g.normal && nK > 0) touched.add('normal');
  const grow = (v, w) => {
    const o = new v.constructor(n2 * w);
    o.set(v);
    for (let i = 0; i < extraN; i++) {
      const s = source[i] * w,
        d = (nv + i) * w;
      for (let c = 0; c < w; c++) o[d + c] = v[s + c];
    }
    return o;
  };
  for (const [k, v, w] of chans) if (extraN || (plans.length && touched.has(k))) out[k] = grow(v, w);
  if (extraN)
    for (const k of Object.keys(g)) {
      const v = g[k];
      if (
        !v ||
        typeof v !== 'object' ||
        ArrayBuffer.isView(v) ||
        Array.isArray(v) ||
        Object.getPrototypeOf(v) !== Object.prototype
      )
        continue;
      const sub = channels(v, nv);
      if (sub.length) {
        out[k] = { ...v };
        for (const [s, a, w] of sub) out[k][s] = grow(a, w);
      }
    }
  for (const X of [].concat(opts.also || []))
    if (X && extraN) for (const [s, a, w] of channels(X, nv)) X[s] = grow(a, w);
  const spread =
    opts.spread !== true
      ? null
      : isFloat(g.spread) && g.spread.length === nv
        ? out.spread === g.spread
          ? g.spread.slice()
          : out.spread
        : new Float32Array(n2);
  if (spread) out.spread = spread;
  for (const r of plans.concat(copies)) {
    const d = r.at;
    for (let f = 0; f < nf; f++) {
      const c = F[f];
      let x = clamp(r.val[f], c.lo, c.hi);
      if (c.enc) x = c.enc(x);
      out[c.name][d * c.w + c.c] = x;
    }
    if (g.normal && nK > 0 && NL[r.src] > 1e-8) {
      const l = Math.abs(NL[r.src] - 1) < 1e-3 ? 1 : NL[r.src];
      for (let c = 0; c < 3; c++) out.normal[d * 3 + c] = r.nor[c] * l;
    }
    if (spread) spread[d] = Math.max(spread[d], r.spr);
  }
  chain[gk] = out;
  if (grouped) chain.groups = chain.groups.map((G, i) => (G && G.levels ? { ...G, levels: outSets[i] } : G));
  else chain.levels = outSets[0];
  chain.carried = { base: nv, source };
  return chain;
}

export function widenRoughness(rough, spread) {
  const a = rough * rough,
    s = Math.min(0.95, Math.max(0, spread)),
    v = s / Math.max(1e-3, 1 - s);
  return Math.sqrt(Math.sqrt(Math.min(1, a * a + Math.min(0.5, v))));
}

function samplePoints(P, I, count) {
  const nt = (I.length / 3) | 0;
  if (!nt) return new Float32Array(0);
  const cum = new Float64Array(nt);
  let tot = 0;
  for (let t = 0; t < nt; t++) {
    tot += triArea(P, I[t * 3], I[t * 3 + 1], I[t * 3 + 2]);
    cum[t] = tot;
  }
  const n1 = Math.min(count >> 1, nt * 2),
    n2 = tot > 0 ? Math.min(count - n1, Math.max(nt * 2, 256)) : 0,
    n = n1 + n2,
    out = new Float32Array(n * 3);
  let cur = 0;
  for (let i = 0; i < n; i++) {
    let t;
    if (i < n1) t = Math.min(nt - 1, Math.floor(((i + 0.5) * nt) / n1));
    else {
      const x = ((i - n1 + 0.5) / n2) * tot;
      while (cur < nt - 1 && cum[cur] < x) cur++;
      t = cur;
    }
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3,
      m = i % 6;
    const u = m === 1 ? 1 : m === 3 ? 1 / 3 : m === 4 ? 0.5 : m === 5 ? 0.2 : 0,
      v = m === 2 ? 1 : m === 3 ? 1 / 3 : m === 4 ? 0.5 : m === 5 ? 0.2 : 0;
    for (let k = 0; k < 3; k++) out[i * 3 + k] = P[a + k] + (P[b + k] - P[a + k]) * u + (P[c + k] - P[a + k]) * v;
  }
  return out;
}

const trees = new WeakMap();
function treeFor(P, I) {
  if (!ArrayBuffer.isView(I)) return new Tree(P, I);
  const sig = P.length ? P[0] + P[P.length >> 1] + P[P.length - 1] + I[0] + I[I.length - 1] : 0;
  let e = trees.get(I);
  if (!e || e.P !== P || e.n !== I.length || e.sig !== sig) {
    e = { P, n: I.length, sig, tree: new Tree(P, I) };
    trees.set(I, e);
  }
  return e.tree;
}

function sameIds(A, B) {
  const na = (A.P.length / 3) | 0,
    nb = (B.P.length / 3) | 0,
    UA = bitsOf(A.P),
    UB = bitsOf(B.P);
  let cap = 64;
  while (cap < na * 2) cap *= 2;
  const mask = cap - 1,
    H = new Int32Array(cap).fill(-1),
    ia = new Int32Array(na).fill(-1),
    ib = new Int32Array(nb).fill(-1);
  const hs = (U, v) =>
    ((Math.imul(U[v * 3], 73856093) ^ Math.imul(U[v * 3 + 1], 19349663) ^ Math.imul(U[v * 3 + 2], 83492791)) >>> 3) &
    mask;
  const eq = (a, U, b) => UA[a * 3] === U[b * 3] && UA[a * 3 + 1] === U[b * 3 + 1] && UA[a * 3 + 2] === U[b * 3 + 2];
  for (let t = 0; t < A.I.length; t++) {
    const v = A.I[t];
    if (ia[v] >= 0) continue;
    let h = hs(UA, v);
    for (;;) {
      const q = H[h];
      if (q < 0) {
        H[h] = v;
        ia[v] = v;
        break;
      }
      if (eq(q, UA, v)) {
        ia[v] = q;
        break;
      }
      h = (h + 1) & mask;
    }
  }
  let hits = 0;
  for (let t = 0; t < B.I.length; t++) {
    const v = B.I[t];
    if (ib[v] >= 0) continue;
    let h = hs(UB, v);
    ib[v] = na + v;
    for (;;) {
      const q = H[h];
      if (q < 0) break;
      if (eq(q, UB, v)) {
        ib[v] = q;
        hits++;
        break;
      }
      h = (h + 1) & mask;
    }
  }
  if (hits < 3) return null;
  return [Uint32Array.from(A.I, (v) => ia[v]), Uint32Array.from(B.I, (v) => ib[v])];
}

export function measureError(dense, level, opts = {}) {
  opts = opts || {};
  const D = meshOf(dense),
    res = (error, mean = error, max = error, p95 = error) => (opts.detail ? { error, mean, max, p95 } : error);
  if (!level) return res(0);
  const C =
    ArrayBuffer.isView(level) || Array.isArray(level)
      ? { P: D.P, I: level }
      : level.position || level.positions
        ? meshOf(level)
        : level.geometry
          ? meshOf(level.geometry)
          : { P: D.P, I: idxOf(level) || [] };
  if (D.I.length < 3) return res(0);
  {
    const nvC = (C.P.length / 3) | 0;
    let bad = false;
    for (let t = 0; t < C.I.length; t++)
      if (!(C.I[t] < nvC)) {
        bad = true;
        break;
      }
    if (bad) {
      const o = [];
      for (let t = 0; t + 2 < C.I.length; t += 3)
        if (C.I[t] < nvC && C.I[t + 1] < nvC && C.I[t + 2] < nvC) o.push(C.I[t], C.I[t + 1], C.I[t + 2]);
      C.I = Uint32Array.from(o);
    }
  }
  if (C.I.length < 3) {
    const B = bounds(D.P, D.I);
    return res(Math.hypot(B[3] - B[0], B[4] - B[1], B[5] - B[2]) / 2);
  }
  let DI = D.I,
    CI = C.I;
  const ids = opts.changed === false ? null : C.P === D.P ? [D.I, C.I] : sameIds(D, C);
  if (ids) {
    const sc = triSet(ids[1]),
      sd = triSet(ids[0]),
      diff = (I, K, S) => {
        const o = new Uint32Array(I.length);
        let n = 0;
        for (let t = 0; t + 2 < I.length; t += 3)
          if (!S.has(K[t], K[t + 1], K[t + 2])) {
            o[n++] = I[t];
            o[n++] = I[t + 1];
            o[n++] = I[t + 2];
          }
        return o.subarray(0, n);
      };
    DI = diff(D.I, ids[0], sc);
    CI = diff(C.I, ids[1], sd);
    if (!DI.length && !CI.length) return res(0);
  }
  const leaf = isLeaf(opts.kind),
    n = opts.samples || 8000,
    q = opts.quantile ?? (leaf ? 0.95 : 0.995),
    guard = opts.quantile != null || leaf ? 0 : 0.25;
  const run = (P, I, tree, m) => {
    const S = samplePoints(P, I, m),
      d = new Float32Array(S.length / 3);
    let h = -1;
    for (let i = 0; i < d.length; i++) {
      h = tree.near(S[i * 3], S[i * 3 + 1], S[i * 3 + 2], h);
      d[i] = Math.sqrt(tree.d2);
    }
    return d.sort();
  };
  const f = DI.length ? run(D.P, DI, new Tree(C.P, C.I), n) : new Float32Array(0),
    b = CI.length ? run(C.P, CI, treeFor(D.P, D.I), Math.max(500, n >> 1)) : new Float32Array(0);
  const at = (d, x) => (d.length ? d[Math.min(d.length - 1, Math.floor(x * d.length))] : 0);
  const top = (d) => (d.length ? d[Math.max(0, d.length - 1 - Math.min(2, d.length >> 10))] : 0);
  const error = Math.max(at(f, q), at(b, q), guard * Math.max(top(f), top(b)));
  if (!opts.detail) return error;
  let s = 0;
  for (const v of f) s += v;
  return res(error, f.length ? s / f.length : 0, Math.max(at(f, 1), at(b, 1)), Math.max(at(f, 0.95), at(b, 0.95)));
}
