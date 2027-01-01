//
//
//

//
function planes(a) {
  const B = a.BYTES_PER_ELEMENT,
    n = a.length,
    u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength),
    o = new Uint8Array(u.length);
  for (let i = 0; i < n; i++) for (let j = 0; j < B; j++) o[j * n + i] = u[i * B + j];
  return o;
}
function unplanes(o, T) {
  const B = T.BYTES_PER_ELEMENT,
    n = o.length / B,
    a = new T(n),
    u = new Uint8Array(a.buffer);
  for (let i = 0; i < n; i++) for (let j = 0; j < B; j++) u[i * B + j] = o[j * n + i];
  return a;
}
const zz = (d) => ((d << 1) ^ (d >> 31)) >>> 0,
  unzz = (u) => (u >>> 1) ^ -(u & 1);
function packInts(v, delta) {
  const n = v.length,
    o = new Uint32Array(n);
  let p = 0,
    max = 0;
  for (let i = 0; i < n; i++) {
    const d = delta ? v[i] - p : v[i];
    p = v[i];
    o[i] = zz(d);
    if (o[i] > max) max = o[i];
  }
  const B = max < 256 ? 1 : max < 65536 ? 2 : max < 16777216 ? 3 : 4,
    b = new Uint8Array(n * B);
  for (let i = 0; i < n; i++) for (let j = 0; j < B; j++) b[j * n + i] = (o[i] >>> (8 * j)) & 255;
  return [B, delta ? 1 : 0, b];
}
function unpackInts([B, delta, b]) {
  const n = b.length / B,
    o = new Int32Array(n);
  let p = 0;
  for (let i = 0; i < n; i++) {
    let u = 0;
    for (let j = 0; j < B; j++) u |= b[j * n + i] << (8 * j);
    const d = unzz(u >>> 0);
    p = delta ? p + d : d;
    o[i] = p;
  }
  return o;
}
const packIdx = (v, max) =>
  max < 256 ? ['u8', Uint8Array.from(v)] : max < 65536 ? ['u16', planes(Uint16Array.from(v))] : ['i32', packInts(v, 0)];
const unpackIdx = ([t, b]) => (t === 'u8' ? b : t === 'u16' ? unplanes(b, Uint16Array) : unpackInts(b));

//
const grid = (v, s) => {
  const q = Math.round(v * s);
  return Math.abs(q) < 2 ** 30 && Object.is(q / s + 0, v);
};
function packNums(v) {
  const n = v.length;
  //
  const D = new Map();
  for (let i = 0; i < n && D.size <= 4096; i++) {
    const k = Object.is(v[i], -0) ? '-0' : v[i];
    if (!D.has(k)) D.set(k, D.size);
  }
  if (D.size <= 4096 && (D.size * 4 < n || D.size <= 1)) {
    if (D.size === 1) return { c: v[0] };
    const vals = Float64Array.from(D.keys(), (k) => (k === '-0' ? -0 : k)),
      idx = new Int32Array(n);
    for (let i = 0; i < n; i++) idx[i] = D.get(Object.is(v[i], -0) ? '-0' : v[i]);
    return { d: vals, i: packIdx(idx, D.size) };
  }
  //
  for (let b = 0; b <= 24; b++) {
    const s = 2 ** b;
    let ok = true;
    for (let i = 0; i < n; i++)
      if (!grid(v[i], s)) {
        ok = false;
        break;
      }
    if (!ok) continue;
    const q = Int32Array.from(v, (x) => Math.round(x * s));
    //
    let a = 0,
      c = 0;
    for (let i = 1; i < n; i += 7) {
      a += Math.abs(q[i] - q[i - 1]);
      c += Math.abs(q[i]);
    }
    let big = false;
    if (a < c)
      for (let i = 1; i < n; i++)
        if (Math.abs(q[i] - q[i - 1]) >= 2 ** 30) {
          big = true;
          break;
        }
    return { g: b, q: packInts(q, a < c && !big) };
  }
  return packDraws(v) || { f: planes(Float64Array.from(v)) };
}
//
const U32 = 4294967296,
  DRAWS = [1, 6.2832, 6.283185, 6.283, 6.28, 6.283185307179586];
const drawOf = (v, s) => {
  const q = Math.round((v / s) * U32);
  for (let d = -1; d <= 1; d++) {
    const k = q + d;
    if (k >= 0 && k < U32 && Object.is(s === 1 ? k / U32 : (k / U32) * s, v)) return k;
  }
  return -1;
};
function packDraws(v) {
  const n = v.length;
  if (n < 256) return null;
  let best = 0,
    bs = 0;
  for (const s of DRAWS) {
    let c = 0;
    for (let i = 0; i < 128; i++) if (drawOf(v[(i * 7919) % n], s) >= 0) c++;
    if (c > best) {
      best = c;
      bs = s;
    }
  }
  if (best < 40) return null;
  const mask = new Uint8Array(n),
    q = [],
    rest = [];
  for (let i = 0; i < n; i++) {
    const k = drawOf(v[i], bs);
    if (k >= 0) {
      mask[i] = 1;
      q.push(k);
    } else rest.push(v[i]);
  }
  return {
    u: planes(Uint32Array.from(q)),
    s: bs,
    mask: rest.length ? mask : null,
    rest: rest.length ? { f: planes(Float64Array.from(rest)) } : null,
  };
}
function unpackNums(c, n) {
  if (c.u) {
    const q = unplanes(c.u, Uint32Array),
      o = new Float64Array(n),
      s = c.s,
      val = (k) => (s === 1 ? k / U32 : (k / U32) * s);
    if (!c.mask) {
      for (let i = 0; i < n; i++) o[i] = val(q[i]);
      return o;
    }
    const rest = unpackNums(c.rest, n - q.length);
    let a = 0,
      b = 0;
    for (let i = 0; i < n; i++) o[i] = c.mask[i] ? val(q[a++]) : rest[b++];
    return o;
  }
  if ('c' in c) return new Float64Array(n).fill(c.c);
  if (c.d) {
    const i = unpackIdx(c.i),
      o = new Float64Array(n);
    for (let k = 0; k < n; k++) o[k] = c.d[i[k]];
    return o;
  }
  if (c.q) {
    const q = unpackInts(c.q),
      s = 2 ** c.g,
      o = new Float64Array(n);
    for (let k = 0; k < n; k++) o[k] = q[k] / s;
    return o;
  }
  return unplanes(c.f, Float64Array);
}

//
const isNumArr = (v) => Array.isArray(v) && v.length > 0 && v.length <= 8 && v.every((e) => typeof e === 'number');
function packGroup(R) {
  const n = R.length,
    shapes = new Map(),
    sh = new Int32Array(n),
    keys = [],
    kset = new Set();
  for (let i = 0; i < n; i++) {
    const ks = Object.keys(R[i]),
      s = ks.join('\u0001');
    let id = shapes.get(s);
    if (id === undefined) {
      shapes.set(s, (id = shapes.size));
      for (const k of ks)
        if (!kset.has(k)) {
          kset.add(k);
          keys.push(k);
        }
    }
    sh[i] = id;
  }
  const S = [...shapes.keys()].map((s) => (s ? s.split('\u0001') : []));
  const cols = [],
    done = [];
  for (const k of keys) {
    const rows = [];
    for (let i = 0; i < n; i++) if (Object.hasOwn(R[i], k)) rows.push(i);
    const v0 = R[rows[0]][k];
    if (rows.every((i) => typeof R[i][k] === 'number')) {
      const v = Float64Array.from(rows, (i) => R[i][k]);
      cols.push([k, 'n', packRel(v, rows, R, done)]);
      done.push(k);
    } else if (isNumArr(v0) && rows.every((i) => isNumArr(R[i][k]) && R[i][k].length === v0.length)) {
      const parts = [];
      for (let e = 0; e < v0.length; e++) {
        const v = Float64Array.from(rows, (i) => R[i][k][e]);
        if (e > 0) {
          const w = Float64Array.from(rows, (i) => R[i][k][0]);
          parts.push(relTo(v, w, 1, { e: 0 }) || packNums(v));
        } else parts.push(packNums(v));
      }
      cols.push([k, 'a', parts]);
    } else {
      const D = new Map(),
        vals = [],
        idx = new Int32Array(rows.length);
      rows.forEach((i, j) => {
        const v = R[i][k],
          s = typeof v + ':' + (typeof v === 'object' ? JSON.stringify(v) : Object.is(v, -0) ? '-0' : String(v));
        let id = D.get(s);
        if (id === undefined) {
          D.set(s, (id = vals.length));
          vals.push(v);
        }
        idx[j] = id;
      });
      cols.push([k, 'v', vals.length === 1 ? { c: vals[0] } : { d: vals, i: packIdx(idx, vals.length) }]);
    }
  }
  return { n, S, sh: packIdx(sh, S.length), cols };
}
//
function relTo(v, w, m, ref) {
  const n = v.length;
  let hit = 0;
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++)
    if (Object.is(m === 1 ? w[i] : w[i] * m, v[i])) {
      mask[i] = 1;
      hit++;
    }
  if (hit < n * 0.3 || n < 64) return null;
  const rest = new Float64Array(n - hit);
  let j = 0;
  for (let i = 0; i < n; i++) if (!mask[i]) rest[j++] = v[i];
  return { r: ref, m, mask: hit === n ? null : mask, rest: hit === n ? null : packNums(rest) };
}
function packRel(v, rows, R, done) {
  if (v.length >= 256)
    for (const k of done) {
      //
      const cnt = new Map();
      let seen = 0;
      for (let s = 0; s < 200; s++) {
        const i = (s * 7919) % v.length,
          w = R[rows[i]][k];
        if (typeof w !== 'number' || w === 0 || Number.isInteger(v[i])) continue;
        seen++;
        const m = v[i] === w ? 1 : +(v[i] / w).toPrecision(6);
        cnt.set(m, (cnt.get(m) || 0) + 1);
      }
      if (seen < 50) continue;
      let best = 0,
        bm = 0;
      for (const [m, c] of cnt)
        if (c > best) {
          best = c;
          bm = m;
        }
      if (best < seen * 0.4 || !bm) continue;
      const w = Float64Array.from(rows, (i) => (typeof R[i][k] === 'number' ? R[i][k] : NaN));
      const r = relTo(v, w, bm, { k });
      if (r) return r;
    }
  return packNums(v);
}
function unpackRel(c, n, get) {
  if (!c.r) return unpackNums(c, n);
  const w = get(c.r),
    o = new Float64Array(n);
  let miss = 0;
  if (c.mask) for (let i = 0; i < n; i++) if (!c.mask[i]) miss++;
  const rest = miss ? unpackNums(c.rest, miss) : null;
  let j = 0;
  for (let i = 0; i < n; i++) o[i] = !c.mask || c.mask[i] ? (c.m === 1 ? w[i] : w[i] * c.m) : rest[j++];
  return o;
}
function unpackGroup(G, out, at) {
  const { n, S } = G,
    sh = unpackIdx(G.sh),
    col = new Map();
  const rowsOf = (k) => {
    const has = S.map((s) => s.includes(k)),
      r = [];
    for (let i = 0; i < n; i++) if (has[sh[i]]) r.push(i);
    return r;
  };
  for (const [k, t, c] of G.cols) {
    const rows = rowsOf(k),
      m = rows.length;
    if (t === 'n') {
      const v = unpackRel(c, m, (ref) => {
        const o = col.get(ref.k).full,
          w = new Float64Array(m);
        for (let i = 0; i < m; i++) w[i] = o[rows[i]];
        return w;
      });
      const full = new Float64Array(n);
      for (let i = 0; i < m; i++) full[rows[i]] = v[i];
      col.set(k, { t, full });
    } else if (t === 'a') {
      const parts = [];
      for (const p of c) parts.push(unpackRel(p, m, () => parts[0]));
      const full = new Array(n);
      for (let i = 0; i < m; i++) {
        const a = new Array(parts.length);
        for (let e = 0; e < parts.length; e++) a[e] = parts[e][i];
        full[rows[i]] = a;
      }
      col.set(k, { t, full });
    } else {
      const full = new Array(n);
      if ('c' in c) for (let i = 0; i < m; i++) full[rows[i]] = c.c;
      else {
        const idx = unpackIdx(c.i);
        for (let i = 0; i < m; i++) full[rows[i]] = c.d[idx[i]];
      }
      col.set(k, { t, full });
    }
  }
  const plan = S.map((s) => s.map((k) => [k, col.get(k).full]));
  for (let i = 0; i < n; i++) {
    const o = {},
      p = plan[sh[i]];
    for (let j = 0; j < p.length; j++) {
      const v = p[j][1][i];
      o[p[j][0]] = v !== null && typeof v === 'object' && col.get(p[j][0]).t === 'v' ? structuredClone(v) : v;
    }
    out[at[i]] = o;
  }
}

/*                                                                      */
export function packTable(R, group = () => 0) {
  const gs = new Map();
  R.forEach((_, i) => {
    const g = group(i);
    let l = gs.get(g);
    if (!l) gs.set(g, (l = []));
    l.push(i);
  });
  const gid = new Uint8Array(R.length),
    groups = [];
  for (const l of gs.values()) {
    for (const i of l) gid[i] = groups.length;
    groups.push(packGroup(l.map((i) => R[i])));
  }
  return { n: R.length, gid, groups };
}
export function unpackTable(T) {
  const out = new Array(T.n),
    at = T.groups.map(() => []);
  for (let i = 0; i < T.n; i++) at[T.gid[i]].push(i);
  T.groups.forEach((G, g) => unpackGroup(G, out, at[g]));
  return out;
}

/*                                                                                                  */
export function packLike(L, base) {
  const at = new Map();
  base.forEach((o, i) => at.set(o.x + ',' + o.z, i));
  const ref = new Int32Array(L.length),
    rest = [];
  L.forEach((o, i) => {
    const j = at.get(o.x + ',' + o.z);
    ref[i] = j ?? -1;
    const r = {};
    for (const k in o) r[k] = j !== undefined && Object.is(base[j][k], o[k]) ? SAME : o[k];
    rest.push(r);
  });
  //
  const shapes = new Map(),
    sh = [],
    cols = new Map();
  for (const r of rest) {
    const ks = Object.keys(r),
      s = ks.join('\u0001');
    if (!shapes.has(s)) shapes.set(s, shapes.size);
    sh.push(shapes.get(s));
    for (const k of ks) {
      let c = cols.get(k);
      if (!c) cols.set(k, (c = { m: [], v: [] }));
      if (r[k] === SAME) c.m.push(1);
      else {
        c.m.push(0);
        c.v.push({ v: r[k] });
      }
    }
  }
  return {
    ref: packInts(ref, true),
    S: [...shapes.keys()].map((s) => s.split('\u0001')),
    sh: packIdx(sh, shapes.size),
    cols: [...cols].map(([k, c]) => [k, Uint8Array.from(c.m), c.v.length ? packGroup(c.v) : null]),
  };
}
const SAME = Symbol();
export function unpackLike(P, base) {
  const ref = unpackInts(P.ref),
    sh = unpackIdx(P.sh),
    cols = new Map();
  for (const [k, m, g] of P.cols) {
    const v = [];
    if (g)
      unpackGroup(
        g,
        v,
        Array.from({ length: g.n }, (_, i) => i),
      );
    cols.set(k, { m, v, i: 0, j: 0 });
  }
  const out = new Array(ref.length);
  for (let i = 0; i < ref.length; i++) {
    const o = {},
      b = base[ref[i]];
    for (const k of P.S[sh[i]]) {
      const c = cols.get(k);
      o[k] = c.m[c.i++] ? b[k] : c.v[c.j++].v;
    }
    out[i] = o;
  }
  return out;
}

/*                            */
export const packF32 = (a) => planes(a);
export const unpackF32 = (b) => unplanes(b, Float32Array);
export { packInts, unpackInts };
