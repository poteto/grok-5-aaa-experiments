//
//
//
//

const zz = (d) => ((d << 1) ^ (d >> 31)) >>> 0,
  unzz = (u) => (u >>> 1) ^ -(u & 1);
function getInts([B, b, delta]) {
  const n = b.length / B,
    o = new Int32Array(n);
  let p = 0;
  for (let i = 0; i < n; i++) {
    let u = b[i];
    for (let j = 1; j < B; j++) u |= b[j * n + i] << (8 * j);
    const d = unzz(u >>> 0);
    o[i] = delta ? (p = (p + d) | 0) : d;
  }
  return o;
}
function unplanes(o, T) {
  const B = T.BYTES_PER_ELEMENT,
    n = o.length / B,
    a = new T(n),
    u = new Uint8Array(a.buffer);
  for (let j = 0; j < B; j++) for (let i = 0; i < n; i++) u[i * B + j] = o[j * n + i];
  return a;
}
const TYPES = {
  f32: Float32Array,
  f64: Float64Array,
  i32: Int32Array,
  u32: Uint32Array,
  i16: Int16Array,
  u16: Uint16Array,
  u8: Uint8Array,
  i8: Int8Array,
  u8c: Uint8ClampedArray,
};

//
//
const LIM = 2 ** 28;
const fitsCol = (v, sc) => Math.abs(v * sc) < LIM;
const qi = (v, sc, fl) => (fl ? Math.floor(v * sc) : Math.round(v * sc));

//
const lvl = (v, [n, a, o]) => Math.floor(Math.min(1, Math.max(0, v * a + o)) * n + 0.5);
const unlvl = (l, [n, a, o]) => (l / n - o) / a;
//
const idv = (i, [m, cap]) => Math.fround(Math.min((i * m) % 1, cap));
const pred = (q, i, w) => (i >= w ? (i % w ? q[i - 1] + q[i - w] - q[i - w - 1] : q[i - w]) : i ? q[i - 1] : 0);
function unpackCols({ r, n, cols, tail }, o) {
  const s = r.s,
    rows = Math.floor(n / s);
  for (let c = 0; c < s; c++) {
    const C = cols[c];
    if (C.id) {
      const q = getInts(C.id),
        spec = r.id[c];
      for (let i = 0; i < rows; i++) o[i * s + c] = idv(q[i], spec);
      if (C.xi) {
        const xi = getInts(C.xi);
        for (let i = 0; i < xi.length; i++) o[xi[i] * s + c] = C.xv[i];
      }
      continue;
    }
    if (r.g?.[c]) {
      const q = getInts(C.q),
        g = r.g[c];
      for (let i = 0; i < rows; i++) o[i * s + c] = unlvl(q[i], g);
      continue;
    }
    if (C.f) {
      const f = unplanes(C.f, TYPES[C.t]);
      for (let i = 0; i < rows; i++) o[i * s + c] = f[i];
      continue;
    }
    const q = getInts(C.q),
      inv = 2 ** -r.b[c],
      w = C.w;
    if (w) for (let i = 0; i < rows; i++) q[i] += pred(q, i, w);
    for (let i = 0, k = c; i < rows; i++, k += s) o[k] = q[i] * inv;
    if (C.xi) {
      const xi = getInts(C.xi);
      for (let i = 0; i < xi.length; i++) o[xi[i] * s + c] = typeof C.xv === 'number' ? C.xv : C.xv[i];
    }
  }
  for (let i = 0; i < tail.length; i++) o[rows * s + i] = tail[i];
  return o;
}
function roundCols(get, set, n, r) {
  const s = r.s,
    rows = Math.floor(n / s);
  for (let c = 0; c < s; c++) {
    const b = r.b[c],
      g = r.g?.[c];
    if (g) {
      for (let i = 0; i < rows; i++) set(i * s + c, unlvl(lvl(get(i * s + c), g), g));
      continue;
    }
    if (b === null || b === undefined) continue;
    const sc = 2 ** b,
      fl = r.f?.[c];
    for (let i = 0; i < rows; i++) {
      const k = i * s + c,
        v = get(k);
      if (fitsCol(v, sc)) set(k, qi(v, sc, fl) / sc + 0);
    }
  }
}
function roundTyped(a, r) {
  const s = r.s,
    n = a.length - (a.length % s);
  for (let c = 0; c < s; c++) {
    const b = r.b[c],
      g = r.g?.[c];
    if (g) {
      for (let k = c; k < n; k += s) a[k] = unlvl(lvl(a[k], g), g);
      continue;
    }
    if (b === null || b === undefined) continue;
    const sc = 2 ** b,
      fl = r.f?.[c];
    for (let k = c; k < n; k += s) {
      const v = a[k] * sc;
      if (v < LIM && v > -LIM) a[k] = (fl ? Math.floor(v) : Math.round(v)) / sc + 0;
    }
  }
}

//
function unpackBytes({ ch, w, o }, T) {
  const a = new T(o.length),
    n = o.length / ch,
    W = w * ch;
  for (let c = 0; c < ch; c++)
    for (let i = 0; i < n; i++) {
      const k = i * ch + c,
        pr = w && i >= w ? (i % w ? a[k - ch] + a[k - W] - a[k - W - ch] : a[k - W]) : i ? a[k - ch] : 0;
      a[k] = (o[c * n + i] + pr) & 255;
    }
  return a;
}
const roundBytes = (a, st) => {
  if (st > 1) for (let i = 0; i < a.length; i++) a[i] = Math.min(255, Math.round(a[i] / st) * st);
};

//
const plain = (v) => {
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};
const isF = (v) => v instanceof Float32Array || v instanceof Float64Array;
const isU8 = (v) => v instanceof Uint8Array || v instanceof Uint8ClampedArray;
const nums = (r) => {
  for (let i = 0; i < r.length; i++) if (typeof r[i] !== 'number') return false;
  return true;
};
const isRows = (v) =>
  Array.isArray(v) &&
  v.length >= 64 &&
  Array.isArray(v[0]) &&
  v[0].length > 0 &&
  v.every((r) => Array.isArray(r) && r.length === v[0].length && nums(r));
const isNums = (v) => Array.isArray(v) && v.length >= 256 && nums(v);
const isRecs = (v) => Array.isArray(v) && v.length >= 64 && v.every((r) => r && typeof r === 'object' && plain(r));
const isInst = (v) => {
  const n = v.constructor?.name;
  return !!n && n !== 'Object' && Object.prototype.toString.call(v) === '[object Object]';
};
const flat = (R, keys) => {
  //
  const cols = [];
  for (const k of keys) {
    const v0 = R[0][k];
    if (typeof v0 === 'number' && R.every((r) => typeof r[k] === 'number')) cols.push([k, -1]);
    else if (
      Array.isArray(v0) &&
      v0.length &&
      R.every((r) => Array.isArray(r[k]) && r[k].length === v0.length && nums(r[k]))
    )
      for (let e = 0; e < v0.length; e++) cols.push([k, e]);
  }
  return cols;
};
const recGet = (v, cols) => {
  const s = cols.length;
  return (i) => {
    const [k, e] = cols[i % s],
      r = v[(i / s) | 0];
    return e < 0 ? r[k] : r[k][e];
  };
};
const sub = (path, k) => (path ? path + '.' + k : k);
const named = (v) => {
  const o = [];
  for (const k of Object.getOwnPropertyNames(v)) if (k !== 'length' && !(+k >= 0)) o.push(k);
  return o;
};

/*                                                                                      */
function each(v, f, path = '', seen = new Set()) {
  if (!v || typeof v !== 'object' || seen.has(v)) return;
  seen.add(v);
  if (ArrayBuffer.isView(v)) {
    if (isF(v) && v.length >= 256)
      f(
        path,
        'f',
        (i) => v[i],
        (i, x) => {
          v[i] = x;
        },
        v.length,
        v,
      );
    else if (isU8(v) && v.length >= 4096) f(path, 'u8', null, null, v.length, v);
    for (const k of named(v)) each(v[k], f, sub(path, k), seen);
    return;
  }
  if (isNums(v))
    return f(
      path,
      'f',
      (i) => v[i],
      (i, x) => {
        v[i] = x;
      },
      v.length,
      v,
    );
  if (isRows(v)) {
    const s = v[0].length;
    return f(
      path,
      'f',
      (i) => v[(i / s) | 0][i % s],
      (i, x) => {
        v[(i / s) | 0][i % s] = x;
      },
      v.length * s,
      v,
      s,
    );
  }
  if (isRecs(v)) {
    const cols = flat(v, Object.keys(v[0])),
      s = cols.length;
    if (!s) return;
    return f(
      path,
      'f',
      recGet(v, cols),
      (i, x) => {
        const [k, e] = cols[i % s],
          r = v[(i / s) | 0];
        if (e < 0) r[k] = x;
        else r[k][e] = x;
      },
      v.length * s,
      v,
      s,
    );
  }
  if (Array.isArray(v)) {
    for (const x of v) each(x, f, path + '[]', seen);
    return;
  }
  if (plain(v) || isInst(v)) for (const k of Object.keys(v)) each(v[k], f, sub(path, k), seen);
}
export function round(v, R) {
  if (!R) return v;
  each(v, (p, kind, get, set, n, a, s) => {
    const r = R[p];
    if (!r) return;
    if (kind === 'u8') roundBytes(a, r.st);
    else if (r.b && (!s || s === r.s) && n % r.s === 0) {
      if (ArrayBuffer.isView(a)) roundTyped(a, r);
      else roundCols(get, set, n, r);
    }
  });
  return v;
}

/*                                                           */
export function unpack(v, classes = {}) {
  const seen = new Map();
  const go = (v) => {
    if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return v;
    if (seen.has(v)) return seen.get(v);
    let o = v;
    switch (v.__p) {
      case 'c':
        o = unpackCols(v.c, new TYPES[v.t](v.c.n));
        break;
      case 'b':
        o = unpackBytes(v.c, TYPES[v.t]);
        break;
      case 'r':
        o = unplanes(v.c, TYPES[v.t]);
        break;
      case 'i':
        o = TYPES[v.t].from(getInts(v.c));
        break;
      case 'x':
        o = go(v.v);
        for (const k in v.x) o[k] = go(v.x[k]);
        break;
      case 'n':
        o = Array.from(unpackCols(v.c, new Float64Array(v.c.n)));
        break;
      case 'w': {
        const s = v.c.r.s,
          F = unpackCols(v.c, new Float64Array(v.c.n));
        o = new Array(F.length / s);
        for (let i = 0; i < o.length; i++) {
          const r = new Array(s);
          for (let j = 0; j < s; j++) r[j] = F[i * s + j];
          o[i] = r;
        }
        break;
      }
      case 'o': {
        const { keys, cols, c, rest } = v,
          s = cols.length,
          n = c.n / s,
          F = unpackCols(c, new Float64Array(c.n));
        const at = new Map();
        cols.forEach(([k, e], j) => {
          if (!at.has(k)) at.set(k, [j, 0]);
          if (e >= 0) at.get(k)[1]++;
        });
        const R = rest.map(([k, col, has]) => [k, col.map(go), has]),
          byK = new Map(R.map((r) => [r[0], r]));
        const plan = keys.map((k) => (at.has(k) ? [k, at.get(k)[0], at.get(k)[1]] : [k, -1, byK.get(k)]));
        const more = R.filter((r) => !keys.includes(r[0]));
        o = new Array(n);
        for (let i = 0; i < n; i++) {
          const q = {},
            base = i * s;
          for (let j = 0; j < plan.length; j++) {
            const [k, a, m] = plan[j];
            if (a < 0) {
              if (!m[2] || m[2][i]) q[k] = m[1][i];
            } else if (!m) q[k] = F[base + a];
            else {
              const l = new Array(m);
              for (let e = 0; e < m; e++) l[e] = F[base + a + e];
              q[k] = l;
            }
          }
          for (const m of more) if (!m[2] || m[2][i]) q[m[0]] = m[1][i];
          o[i] = q;
        }
        break;
      }
      case 'k': {
        const K = classes[v.n];
        if (!K) throw new Error('unknown class ' + v.n);
        o = Object.create(K.prototype);
        seen.set(v, o);
        for (const k in v.x) o[k] = go(v.x[k]);
        return o;
      }
      default:
        if (Array.isArray(v)) {
          o = new Array(v.length);
          seen.set(v, o);
          for (let i = 0; i < v.length; i++) o[i] = go(v[i]);
          return o;
        }
        if (v instanceof Map) {
          o = new Map();
          seen.set(v, o);
          for (const [k, x] of v) o.set(go(k), go(x));
          return o;
        }
        if (plain(v)) {
          o = {};
          seen.set(v, o);
          for (const k in v) o[k] = go(v[k]);
          return o;
        }
    }
    seen.set(v, o);
    return o;
  };
  return go(v);
}

export const inner = {
  zz,
  unzz,
  TYPES,
  LIM,
  fitsCol,
  qi,
  lvl,
  unlvl,
  idv,
  pred,
  plain,
  isF,
  isU8,
  isRows,
  isNums,
  isRecs,
  isInst,
  flat,
  recGet,
  sub,
  named,
  each,
};
