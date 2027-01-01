const AX = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3, 0: 0, 1: 1, 2: 2, 3: 3 };
const KNOWN = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4, ao: 1, sun: 1 };

function hash32(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}
const rnd = (x) => hash32(x) / 4294967296;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

function channels(g, nv) {
  const out = [];
  for (const key of Object.keys(g)) {
    const d = g[key];
    if (key === 'index' || !d || !ArrayBuffer.isView(d) || !nv) continue;
    const size = d.length / nv;
    if (!Number.isInteger(size) || size < 1 || size > 64) continue;
    if (KNOWN[key] && KNOWN[key] !== size && !(key === 'color' && size === 3)) continue;
    out.push({ key, data: d, size });
  }
  return out;
}

function decoder(full, g, nv, I, strict, skinned) {
  const [name, suf0] = String(full).split(':'),
    suf = (suf0 || '').toLowerCase();
  const [key, comp] = name.split('.');
  const D = g[key];
  if (!D || !ArrayBuffer.isView(D) || !nv) return null;
  const st = D.length / nv,
    c = comp === undefined ? 0 : AX[comp];
  if (!Number.isInteger(st) || c === undefined || c >= st) return null;
  const exact = (v) => D[v * st + c];
  const motion = key === 'wind' || key === 'skin' || key === 'bind';
  if (strict || suf === 'exact' || suf === 'id') return { name, f: exact, motion };
  if (key === 'wind' && skinned && st === 4)
    return { name: 'wind.bone', motion: true, f: (v) => (D[v * 4 + 2] >= 0.5 ? D[v * 4] : D[v * 4 + 1]) };
  if ((key === 'bind' || key === 'skin') && (st === 3 || st === 4))
    return { name, motion: true, f: (v) => (D[v * st + 2] >= 0.5 ? D[v * st] : D[v * st + 1]) };
  if (suf === 'int' || suf === 'floor') return { name, motion, f: (v) => Math.floor(D[v * st + c] + 0.005) };
  if (suf === 'round') return { name, motion, f: (v) => Math.round(D[v * st + c]) };
  if (suf === 'air') return { name, motion, f: (v) => (D[v * st + c] >= 3.9 ? 1 : 0) };
  if (suf === 'class')
    return {
      name,
      motion,
      f: (v) => {
        const x = D[v * st + c];
        if (key === 'wind' && st === 4 && c === 3) {
          if (x >= 1.5) return x >= 7.5 ? x + 100 : 100;
          if (!(D[v * 4] > 0 || D[v * 4 + 2] > 0)) return NaN;
        }
        return Math.floor(x * 16);
      },
    };
  if (st !== 4) return { name, f: exact, motion };
  if (key === 'wind') {
    if (c === 1)
      return {
        name,
        motion: true,
        f: (v) => {
          const o = v * 4,
            w = D[o + 3];
          if (w >= 1.5) return Math.round(D[o + 1]);
          return D[o] > 0 || D[o + 2] > 0 ? Math.round(D[o + 1] * 4096) - 1e6 : NaN;
        },
      };
    if (c === 3)
      return {
        name,
        motion: true,
        f: (v) => {
          const o = v * 4,
            w = D[o + 3];
          if (w >= 7.5) return w;
          if (w >= 3.5) return 100;
          if (w >= 1.5) return 101;
          return D[o] > 0 || D[o + 2] > 0 ? Math.floor(clamp(w, 0, 1) * 15.999) : NaN;
        },
      };
    return { name, f: exact, motion: true };
  }
  if (key === 'extra') {
    const varies = (cc, test) => {
      let vary = 0,
        n = 0;
      const step = Math.max(3, ((I.length / 9000) | 0) * 3);
      for (let i = 0; i < I.length; i += step) {
        const a = D[I[i] * 4 + cc];
        if (test && !test(a)) continue;
        n++;
        const b = D[I[i + 1] * 4 + cc],
          d = D[I[i + 2] * 4 + cc];
        if ((a !== b && Math.floor(a) === Math.floor(b)) || (a !== d && Math.floor(a) === Math.floor(d))) vary++;
      }
      return n > 0 && vary > n * 0.03;
    };
    if (c === 0) {
      const fine = !varies(0, (a) => a >= 20);
      return {
        name,
        f: (v) => {
          const x = D[v * 4];
          return fine && x >= 20 ? Math.round(x * 512) / 512 : Math.floor(x + 0.005);
        },
        cls: (v) => Math.floor(D[v * 4] + 0.005),
      };
    }
    if (c === 1) {
      const soft = varies(1, (y) => y >= 1.5 && y < 127.5);
      const f = (v) => {
        const y = D[v * 4 + 1];
        if (y >= 127.5) return 1000 + Math.floor((y - 127.75) / 2);
        if (y < -1.5) return y;
        return y >= 1.5 ? (soft ? Math.floor(y / 4) : Math.floor(y + 0.001)) : 0;
      };
      return {
        name,
        f,
        cls: (v) => {
          const y = D[v * 4 + 1];
          return y >= 127.5 ? 1000 + Math.floor((y - 127.75) / 64) : y < -1.5 ? -1 : soft ? 0 : f(v);
        },
      };
    }
    if (c === 2) {
      const whole = !varies(2, null);
      return {
        name,
        seed: true,
        f: whole ? exact : (v) => Math.floor(D[v * 4 + 2] + 0.0001),
        cls: (v) => {
          const z = D[v * 4 + 2];
          return z >= 32 ? Math.floor((z + 0.0001) / 32) : skinned ? -1 - Math.floor(z + 0.0001) : 0;
        },
      };
    }
    if (c === 3)
      return {
        name,
        f: (v) => {
          const w = D[v * 4 + 3];
          return w > 1.001 || w < -0.001 ? Math.floor(w + 0.02) + 10 : 0;
        },
      };
  }
  return { name, f: exact };
}

function idDecoders(g, nv, I, opts) {
  const list = [],
    seen = new Set(),
    skinned = !!opts.skinned;
  const strict = new Set(opts.exactKeep || []);
  const given = Array.isArray(opts.keep) ? opts.keep : [];
  const names = [...given, ...strict];
  if (opts.defaultKeep !== false) {
    names.push('wind.y', 'wind.w', 'extra.x', 'extra.y', 'extra.z', 'extra.w');
    if (g.skin && ArrayBuffer.isView(g.skin)) names.push('skin.x');
    if (g.bind && ArrayBuffer.isView(g.bind)) names.push('bind.x');
  }
  for (const n of names) {
    if (typeof n !== 'string' || seen.has(n)) continue;
    seen.add(n);
    const d = decoder(n, g, nv, I, strict.has(n), skinned);
    if (!d) continue;
    if (d.name === 'wind.bone' && list.some((e) => e.name === 'wind.bone')) continue;
    list.push(d);
  }
  return list;
}

function vertexIds(decs, nv, I, used) {
  const id = new Int32Array(nv),
    mot = new Int32Array(nv).fill(-1),
    cls = new Int32Array(nv);
  const hard = decs.filter((d) => !d.motion),
    soft = decs.filter((d) => d.motion);
  const intern = (list, out, pick, skipNaN) => {
    if (!list.length) return;
    const fs = list.map((d) => pick(d)),
      k = fs.length,
      last = new Float64Array(k).fill(NaN);
    let lastId = -1,
      next = 0;
    const table = new Map();
    for (let v = 0; v < nv; v++) {
      if (!used[v]) continue;
      let same = lastId >= 0,
        nan = false;
      for (let j = 0; j < k; j++) {
        const x = fs[j](v);
        if (x !== x) {
          nan = true;
          break;
        }
        if (x !== last[j]) same = false;
      }
      if (nan) {
        out[v] = -1;
        continue;
      }
      if (same) {
        out[v] = lastId;
        continue;
      }
      let key;
      if (k === 1) key = last[0] = fs[0](v);
      else {
        key = '';
        for (let j = 0; j < k; j++) {
          last[j] = fs[j](v);
          key += last[j] + ',';
        }
      }
      let r = table.get(key);
      if (r === undefined) table.set(key, (r = next++));
      out[v] = lastId = r;
    }
  };
  intern(hard, id, (d) => d.f, false);
  intern(hard, cls, (d) => d.cls || d.f, false);
  intern(soft, mot, (d) => d.f, true);
  if (!soft.length) mot.fill(0);
  return { id, mot, cls };
}

function weldExact(P, nv, used) {
  const F = P instanceof Float32Array ? P : Float32Array.from(P),
    U = new Uint32Array(F.buffer, F.byteOffset, F.length);
  let cap = 1024;
  while (cap < nv * 2) cap *= 2;
  const tab = new Int32Array(cap).fill(-1),
    mask = cap - 1,
    w = new Int32Array(nv).fill(-1);
  const bits = (i) => (F[i] === 0 ? 0 : U[i]);
  let dup = 0;
  for (let v = 0; v < nv; v++) {
    if (!used[v]) continue;
    const a = bits(v * 3),
      b = bits(v * 3 + 1),
      c = bits(v * 3 + 2);
    let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791);
    h = (h ^ (h >>> 15)) & mask;
    for (;;) {
      const q = tab[h];
      if (q < 0) {
        tab[h] = v;
        w[v] = v;
        break;
      }
      if (F[q * 3] === F[v * 3] && F[q * 3 + 1] === F[v * 3 + 1] && F[q * 3 + 2] === F[v * 3 + 2]) {
        w[v] = q;
        dup++;
        break;
      }
      h = (h + 1) & mask;
    }
  }
  return { w, dup };
}

function find(par, a) {
  while (par[a] !== a) {
    par[a] = par[par[a]];
    a = par[a];
  }
  return a;
}
function join(par, a, b) {
  a = find(par, a);
  b = find(par, b);
  if (a < b) par[b] = a;
  else if (b < a) par[a] = b;
}

function prepare(g, opts) {
  const P = g.position,
    nv = P ? (P.length / 3) | 0 : 0;
  let I = g.index
    ? g.index instanceof Uint32Array
      ? g.index
      : Uint32Array.from(g.index)
    : Uint32Array.from({ length: nv - (nv % 3) }, (_, i) => i);
  const nt = (I.length / 3) | 0;
  const used = new Uint8Array(nv);
  for (let i = 0; i < nt * 3; i++) used[I[i]] = 1;
  const { w, dup } = weldExact(P, nv, used);
  const decs = opts.light && !dup ? [] : idDecoders(g, nv, I, opts);
  const { id, mot, cls } = vertexIds(decs, nv, I, used);
  const par = new Int32Array(nv);
  for (let v = 0; v < nv; v++) par[v] = v;
  for (let i = 0; i < nt * 3; i += 3) {
    join(par, I[i], I[i + 1]);
    join(par, I[i], I[i + 2]);
  }
  const node = new Int32Array(nv).fill(-1);
  if (dup) {
    const E = new Map(),
      M = nv + 1;
    const same = (a, b) => id[a] === id[b] && (mot[a] === mot[b] || mot[a] < 0 || mot[b] < 0);
    const isDup = new Uint8Array(nv);
    for (let v = 0; v < nv; v++) if (used[v] && w[v] !== v) isDup[w[v]] = 1;
    for (let i = 0; i < nt * 3; i += 3)
      for (let k = 0; k < 3; k++) {
        const a = I[i + k],
          b = I[i + ((k + 1) % 3)],
          wa = w[a],
          wb = w[b];
        if (wa === wb || !isDup[wa] || !isDup[wb]) continue;
        const key = wa < wb ? wa * M + wb : wb * M + wa;
        const prev = E.get(key);
        if (prev === undefined) {
          E.set(key, i + k);
          continue;
        }
        const t = prev - (prev % 3),
          c = I[prev],
          d = I[t + ((prev - t + 1) % 3)];
        if (find(par, a) !== find(par, c) && same(a, c)) join(par, a, c);
      }
  }
  let nn = 0;
  const src = new Int32Array(nv);
  if (dup) {
    const head = new Int32Array(nv).fill(-1),
      link = new Int32Array(nv);
    for (let v = 0; v < nv; v++) {
      if (!used[v]) continue;
      const r = find(par, v);
      let n = -1,
        steps = 0;
      for (let q = head[w[v]]; q >= 0 && steps < 16; q = link[q], steps++)
        if (find(par, src[q]) === r) {
          n = q;
          break;
        }
      if (n < 0) {
        n = nn++;
        src[n] = v;
        link[n] = head[w[v]];
        head[w[v]] = n;
      }
      node[v] = n;
    }
  } else
    for (let v = 0; v < nv; v++)
      if (used[v]) {
        src[nn] = v;
        node[v] = nn++;
      }
  let canon = null;
  if (dup) {
    canon = new Int32Array(nv);
    const ch = channels(g, nv).filter((c) => c.key !== 'position');
    for (let v = 0; v < nv; v++) {
      canon[v] = v;
      if (!used[v]) continue;
      const u = src[node[v]];
      if (u === v) continue;
      let eq = true;
      for (const { data, size } of ch) {
        for (let k = 0; k < size; k++)
          if (data[u * size + k] !== data[v * size + k]) {
            eq = false;
            break;
          }
        if (!eq) break;
      }
      if (eq) canon[v] = u;
    }
  }
  const given = opts.pieces && opts.pieces.length >= nv ? opts.pieces : null;
  const tp = new Int32Array(nt),
    map = new Map();
  let np = 0;
  const rootId = new Int32Array(nv).fill(-1);
  for (let t = 0; t < nt; t++) {
    const v = I[t * 3];
    let p;
    if (given) {
      const k = given[v];
      p = map.get(k);
      if (p === undefined) map.set(k, (p = np++));
    } else {
      const r = find(par, v);
      p = rootId[r];
      if (p < 0) p = rootId[r] = np++;
    }
    tp[t] = p;
  }
  const start = new Int32Array(np + 1);
  for (let t = 0; t < nt; t++) start[tp[t] + 1]++;
  for (let p = 0; p < np; p++) start[p + 1] += start[p];
  const fill = start.slice(0, np),
    order = new Int32Array(nt);
  for (let t = 0; t < nt; t++) order[fill[tp[t]]++] = t;
  const pmot = new Int32Array(np).fill(-1);
  for (let p = 0; p < np; p++)
    for (let j = start[p]; j < start[p + 1] && pmot[p] < 0; j++) {
      const t = order[j] * 3;
      for (let k = 0; k < 3; k++)
        if (mot[I[t + k]] >= 0) {
          pmot[p] = mot[I[t + k]];
          break;
        }
    }
  return { g, P, I, nv, nt, used, node, canon, src, nn, id, mot, cls, tp, np, start, order, pmot, decs };
}

function sphereOf(P, I) {
  if (!I.length) return [0, 0, 0, 0];
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let i = 0; i < I.length; i++) {
    const q = I[i] * 3,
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
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2,
    cz = (z0 + z1) / 2;
  let r = 0;
  for (let i = 0; i < I.length; i++) {
    const q = I[i] * 3,
      d = (P[q] - cx) ** 2 + (P[q + 1] - cy) ** 2 + (P[q + 2] - cz) ** 2;
    if (d > r) r = d;
  }
  return [cx, cy, cz, Math.sqrt(r)];
}

export function splitPieces(g, opts = {}) {
  const S = prepare(g, { ...opts, light: true }),
    { P, I, np, start, order, nv } = S;
  if (!np) return [];
  const C = new Float64Array(np * 3),
    Wt = new Float64Array(np);
  for (let p = 0; p < np; p++) {
    let x = 0,
      y = 0,
      z = 0;
    const n = start[p + 1] - start[p];
    for (let j = start[p]; j < start[p + 1]; j++) {
      const q = I[order[j] * 3] * 3;
      x += P[q];
      y += P[q + 1];
      z += P[q + 2];
    }
    C[p * 3] = x / n;
    C[p * 3 + 1] = y / n;
    C[p * 3 + 2] = z / n;
    Wt[p] = n;
  }
  const maxTris = opts.maxTris || (opts.groups ? Math.ceil(S.nt / opts.groups) : opts.size ? Infinity : 20000);
  const idx = Int32Array.from({ length: np }, (_, i) => i),
    groups = [];
  const cut = (lo, hi, want) => {
    let tot = 0;
    const a = [Infinity, Infinity, Infinity],
      b = [-Infinity, -Infinity, -Infinity];
    for (let i = lo; i < hi; i++) {
      const p = idx[i];
      tot += Wt[p];
      for (let k = 0; k < 3; k++) {
        const v = C[p * 3 + k];
        if (v < a[k]) a[k] = v;
        if (v > b[k]) b[k] = v;
      }
    }
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      ax = e[0] >= e[1] && e[0] >= e[2] ? 0 : e[1] >= e[2] ? 1 : 2;
    let n = want || Math.ceil(tot / maxTris);
    if (opts.size && !want) n = Math.max(n, e[ax] > opts.size ? 2 : 1);
    if (n <= 1 || hi - lo < 2) {
      groups.push([lo, hi]);
      return;
    }
    const left = Math.ceil(n / 2),
      goal = (tot * left) / n;
    idx.subarray(lo, hi).sort((i, j) => C[i * 3 + ax] - C[j * 3 + ax] || i - j);
    let m = lo,
      acc = 0;
    while (m < hi - 1 && (m === lo || acc + Wt[idx[m]] * 0.5 < goal)) acc += Wt[idx[m++]];
    cut(lo, m, want ? left : 0);
    cut(m, hi, want ? n - left : 0);
  };
  cut(0, np, opts.groups ? Math.max(1, opts.groups | 0) : 0);
  const ch = channels(g, nv),
    remap = new Int32Array(nv).fill(-1);
  return groups.map(([lo, hi]) => {
    const ps = Array.from(idx.subarray(lo, hi)).sort((a, b) => a - b);
    let ni = 0;
    for (const p of ps) ni += (start[p + 1] - start[p]) * 3;
    const index = new Uint32Array(ni),
      map = [];
    let o = 0;
    for (const p of ps)
      for (let j = start[p]; j < start[p + 1]; j++)
        for (let k = 0; k < 3; k++) {
          const v = I[order[j] * 3 + k];
          if (remap[v] < 0) {
            remap[v] = map.length;
            map.push(v);
          }
          index[o++] = remap[v];
        }
    const geometry = {};
    for (const { key, data, size } of ch) {
      const d = new data.constructor(map.length * size);
      for (let i = 0; i < map.length; i++) for (let k = 0; k < size; k++) d[i * size + k] = data[map[i] * size + k];
      geometry[key] = d;
    }
    geometry.index = index;
    for (const v of map) remap[v] = -1;
    return { geometry, map: Uint32Array.from(map) };
  });
}

function eigen(a00, a01, a02, a11, a12, a22, out) {
  const A = [a00, a01, a02, a01, a11, a12, a02, a12, a22],
    V = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let it = 0; it < 12; it++) {
    let p = 0,
      q = 1,
      m = Math.abs(A[1]);
    if (Math.abs(A[2]) > m) {
      p = 0;
      q = 2;
      m = Math.abs(A[2]);
    }
    if (Math.abs(A[5]) > m) {
      p = 1;
      q = 2;
      m = Math.abs(A[5]);
    }
    if (m <= 1e-12 * (Math.abs(A[0]) + Math.abs(A[4]) + Math.abs(A[8])) + 1e-300) break;
    const app = A[p * 4],
      aqq = A[q * 4],
      apq = A[p * 3 + q],
      th = (aqq - app) / (2 * apq);
    const t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)),
      c = 1 / Math.sqrt(t * t + 1),
      s = t * c;
    for (let k = 0; k < 3; k++) {
      const x = A[k * 3 + p],
        y = A[k * 3 + q];
      A[k * 3 + p] = c * x - s * y;
      A[k * 3 + q] = s * x + c * y;
    }
    for (let k = 0; k < 3; k++) {
      const x = A[p * 3 + k],
        y = A[q * 3 + k];
      A[p * 3 + k] = c * x - s * y;
      A[q * 3 + k] = s * x + c * y;
    }
    for (let k = 0; k < 3; k++) {
      const x = V[k * 3 + p],
        y = V[k * 3 + q];
      V[k * 3 + p] = c * x - s * y;
      V[k * 3 + q] = s * x + c * y;
    }
  }
  const o = [0, 1, 2].sort((i, j) => A[j * 4] - A[i * 4] || i - j);
  for (let i = 0; i < 3; i++) {
    const j = o[i];
    out[i * 3] = V[j];
    out[i * 3 + 1] = V[3 + j];
    out[i * 3 + 2] = V[6 + j];
    out[9 + i] = Math.max(0, A[j * 4]);
  }
  return out;
}

function shapes(S, opts = {}) {
  const { g, P, I, np, start, order, nv } = S;
  const C = g.color && g.color.length >= nv * 3 ? g.color : null,
    cs = C ? C.length / nv : 0;
  const E = g.extra && g.extra.length === nv * 4 ? g.extra : null,
    W = !opts.skinned && g.wind && g.wind.length === nv * 4 ? g.wind : null;
  const area = new Float64Array(np),
    ctr = new Float64Array(np * 3),
    col = new Float64Array(np * 4).fill(1);
  const axes = new Float64Array(np * 9),
    ext = new Float64Array(np * 3),
    kind = new Uint8Array(np),
    rep = new Int32Array(np),
    asp = new Float64Array(np).fill(1);
  const ev = new Float64Array(12);
  for (let p = 0; p < np; p++) {
    let A = 0,
      cx = 0,
      cy = 0,
      cz = 0,
      r = 0,
      gg = 0,
      b = 0,
      al = 0,
      nx = 0,
      ny = 0,
      nz = 0,
      fl = 0;
    const o0 = I[order[start[p]] * 3] * 3,
      ox = P[o0],
      oy = P[o0 + 1],
      oz = P[o0 + 2];
    let xx = 0,
      xy = 0,
      xz = 0,
      yy = 0,
      yz = 0,
      zz = 0;
    for (let j = start[p]; j < start[p + 1]; j++) {
      const t = order[j] * 3,
        ia = I[t],
        ib = I[t + 1],
        ic = I[t + 2],
        a = ia * 3,
        bb = ib * 3,
        c = ic * 3;
      const ax = P[a] - ox,
        ay = P[a + 1] - oy,
        az = P[a + 2] - oz,
        bx = P[bb] - ox,
        by = P[bb + 1] - oy,
        bz = P[bb + 2] - oz,
        qx = P[c] - ox,
        qy = P[c + 1] - oy,
        qz = P[c + 2] - oz;
      const ux = bx - ax,
        uy = by - ay,
        uz = bz - az,
        vx = qx - ax,
        vy = qy - ay,
        vz = qz - az;
      const fx = uy * vz - uz * vy,
        fy = uz * vx - ux * vz,
        fz = ux * vy - uy * vx,
        w = 0.5 * Math.sqrt(fx * fx + fy * fy + fz * fz);
      nx += fx;
      ny += fy;
      nz += fz;
      const mx = (ax + bx + qx) / 3,
        my = (ay + by + qy) / 3,
        mz = (az + bz + qz) / 3,
        k = w / 12;
      A += w;
      cx += w * mx;
      cy += w * my;
      cz += w * mz;
      xx += k * (ax * ax + bx * bx + qx * qx + 9 * mx * mx);
      yy += k * (ay * ay + by * by + qy * qy + 9 * my * my);
      zz += k * (az * az + bz * bz + qz * qz + 9 * mz * mz);
      xy += k * (ax * ay + bx * by + qx * qy + 9 * mx * my);
      xz += k * (ax * az + bx * bz + qx * qz + 9 * mx * mz);
      yz += k * (ay * az + by * bz + qy * qz + 9 * my * mz);
      if (C) {
        r += (w * (C[ia * cs] + C[ib * cs] + C[ic * cs])) / 3;
        gg += (w * (C[ia * cs + 1] + C[ib * cs + 1] + C[ic * cs + 1])) / 3;
        b += (w * (C[ia * cs + 2] + C[ib * cs + 2] + C[ic * cs + 2])) / 3;
        al += w;
      }
      if (W && W[ia * 4 + 2] > fl) fl = W[ia * 4 + 2];
    }
    rep[p] = I[order[start[p]] * 3];
    area[p] = A;
    if (!(A > 0)) {
      ctr[p * 3] = ox;
      ctr[p * 3 + 1] = oy;
      ctr[p * 3 + 2] = oz;
      axes[p * 9] = axes[p * 9 + 4] = axes[p * 9 + 8] = 1;
      continue;
    }
    cx /= A;
    cy /= A;
    cz /= A;
    ctr[p * 3] = cx + ox;
    ctr[p * 3 + 1] = cy + oy;
    ctr[p * 3 + 2] = cz + oz;
    if (C) {
      col[p * 4] = r / A;
      col[p * 4 + 1] = gg / A;
      col[p * 4 + 2] = b / A;
      col[p * 4 + 3] = al / A;
    }
    eigen(
      xx / A - cx * cx,
      xy / A - cx * cy,
      xz / A - cx * cz,
      yy / A - cy * cy,
      yz / A - cy * cz,
      zz / A - cz * cz,
      ev,
    );
    for (let k = 0; k < 9; k++) axes[p * 9 + k] = ev[k];
    for (let k = 0; k < 3; k++) ext[p * 3 + k] = 2 * Math.sqrt(ev[9 + k]);
    const e0 = ext[p * 3],
      e1 = ext[p * 3 + 1],
      e2 = ext[p * 3 + 2];
    const facing = Math.sqrt(nx * nx + ny * ny + nz * nz) / (2 * A);
    const tube = facing < 0.3 && e2 > 0.02 * e0;
    const L = 1.8 * e0,
      slender = (asp[p] = Math.max(e0 / Math.max(e1, 1e-9), ((L * L) / (tube ? A / 3 : A)) * 0.8));
    let k = 0;
    if (tube) k = slender > 5 ? 1 : e2 > 0.3 * e1 ? 2 : 0;
    else if (slender > 14) k = 1;
    if (E) {
      const v = rep[p] * 4,
        m = Math.floor(E[v] + 0.005),
        tr = E[v + 3];
      if (m === 6 || m === 63 || m === 64 || m === 65) k = 1;
      else if (m === 3 && tr < 0.42 && slender > 4 && (fl < 0.05 || E[v + 2] >= 32 || tube)) k = 1;
      else if (m === 0 && tr < 0.36 && fl < 0.02 && slender > 6) k = 1;
      else if (k === 1 && (m === 1 || m === 2 || m === 4) && !tube) k = 0;
    }
    kind[p] = k;
  }
  return { area, ctr, col, axes, ext, kind, rep, asp, C, cs };
}

class Heap {
  constructor(n) {
    this.k = new Float64Array(n);
    this.h = new Int32Array(n);
    this.at = new Int32Array(n).fill(-1);
    this.n = 0;
  }
  set(i, k) {
    this.k[i] = k;
    let a = this.at[i];
    if (a < 0) {
      a = this.at[i] = this.n;
      this.h[this.n++] = i;
      this.up(a);
    } else {
      this.up(a);
      this.down(this.at[i]);
    }
  }
  del(i) {
    const a = this.at[i];
    if (a < 0) return;
    this.at[i] = -1;
    const l = this.h[--this.n];
    if (a < this.n) {
      this.h[a] = l;
      this.at[l] = a;
      this.up(a);
      this.down(this.at[l]);
    }
  }
  up(a) {
    const { h, k, at } = this,
      i = h[a],
      ki = k[i];
    while (a > 0) {
      const p = (a - 1) >> 1,
        j = h[p];
      if (k[j] < ki || (k[j] === ki && j < i)) break;
      h[a] = j;
      at[j] = a;
      a = p;
    }
    h[a] = i;
    at[i] = a;
  }
  down(a) {
    const { h, k, at, n } = this,
      i = h[a],
      ki = k[i];
    for (;;) {
      let c = 2 * a + 1;
      if (c >= n) break;
      if (c + 1 < n && (k[h[c + 1]] < k[h[c]] || (k[h[c + 1]] === k[h[c]] && h[c + 1] < h[c]))) c++;
      const j = h[c];
      if (ki < k[j] || (ki === k[j] && i < j)) break;
      h[a] = j;
      at[j] = a;
      a = c;
    }
    h[a] = i;
    at[i] = a;
  }
  top() {
    return this.n ? this.h[0] : -1;
  }
}

function segDist2(px, py, pz, ax, ay, az, bx, by, bz) {
  const ux = bx - ax,
    uy = by - ay,
    uz = bz - az,
    vx = px - ax,
    vy = py - ay,
    vz = pz - az;
  const l = ux * ux + uy * uy + uz * uz;
  let t = l > 0 ? (ux * vx + uy * vy + uz * vz) / l : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = vx - ux * t,
    dy = vy - uy * t,
    dz = vz - uz * t;
  return dx * dx + dy * dy + dz * dz;
}

function triDist2(px, py, pz, X, a, b, c) {
  const ax = X[a],
    ay = X[a + 1],
    az = X[a + 2],
    bx = X[b],
    by = X[b + 1],
    bz = X[b + 2],
    cx = X[c],
    cy = X[c + 1],
    cz = X[c + 2];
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
  let qx, qy, qz;
  if (d1 <= 0 && d2 <= 0) {
    qx = ax;
    qy = ay;
    qz = az;
  } else {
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
        qx = ax + v * abx;
        qy = ay + v * aby;
        qz = az + v * abz;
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
            qx = ax + w * acx;
            qy = ay + w * acy;
            qz = az + w * acz;
          } else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
              const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
              qx = bx + w * (cx - bx);
              qy = by + w * (cy - by);
              qz = bz + w * (cz - bz);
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
  const dx = px - qx,
    dy = py - qy,
    dz = pz - qz;
  return dx * dx + dy * dy + dz * dz;
}

const QK = 1.6;
const NW = 3;

class Simplifier {
  constructor(S, H, opts) {
    const { P, I, nt, nn, node, src, start, order, np, id, mot } = S;
    this.S = S;
    this.H = H;
    this.nt = nt;
    this.nn = nn;
    const o0 = nt ? I[0] * 3 : 0,
      ox = P[o0],
      oy = P[o0 + 1],
      oz = P[o0 + 2];
    const X = (this.X = new Float64Array(nn * 3));
    for (let n = 0; n < nn; n++) {
      const q = src[n] * 3;
      X[n * 3] = P[q] - ox;
      X[n * 3 + 1] = P[q + 1] - oy;
      X[n * 3 + 2] = P[q + 2] - oz;
    }
    this.poses = (opts.poses || [])
      .map((q) => q.position || q.positions || q)
      .filter((q) => q && q.length >= S.nv * 3)
      .map((q) => {
        const Y = new Float64Array(nn * 3);
        for (let n = 0; n < nn; n++) for (let k = 0; k < 3; k++) Y[n * 3 + k] = q[src[n] * 3 + k] - q[o0 + k];
        return Y;
      });
    const T = (this.T = new Int32Array(nt * 3)),
      A = (this.A = new Int32Array(nt * 3));
    const head = (this.head = new Int32Array(nn).fill(-1)),
      next = (this.next = new Int32Array(nt * 3));
    const piece = (this.piece = new Int32Array(nn).fill(-1)),
      lock = (this.lock = new Uint8Array(nn));
    this.dead = new Uint8Array(nt);
    this.live = new Int32Array(np);
    this.alive = nt;
    for (let p = 0; p < np; p++) {
      this.live[p] = start[p + 1] - start[p];
      for (let j = start[p]; j < start[p + 1]; j++)
        for (let k = 0; k < 3; k++) {
          let v = I[order[j] * 3 + k];
          if (S.canon) v = S.canon[v];
          const n = node[v],
            c = j * 3 + k;
          T[c] = n;
          A[c] = v;
          next[c] = head[n];
          head[n] = c;
          if (piece[n] < 0) piece[n] = p;
          else if (piece[n] !== p) lock[n] = 1;
        }
    }
    this.nid = new Int32Array(nn);
    this.nmot = new Int32Array(nn);
    for (let c = 0; c < nt * 3; c++) {
      const n = T[c],
        v = A[c];
      this.nid[n] = id[v];
      this.nmot[n] = mot[v] >= 0 ? mot[v] : S.pmot[piece[n]];
    }
    for (let c = 0; c < nt * 3; c++) {
      const n = T[c],
        v = A[c];
      if (id[v] !== this.nid[n] || (mot[v] >= 0 && mot[v] !== this.nmot[n])) lock[n] = 1;
    }
    const open = (this.open = new Uint8Array(nt)),
      border = (this.border = new Uint8Array(nn));
    this.mark = new Int32Array(nn);
    this.bc = new Int32Array(nn);
    this.tick = 0;
    const cnt = new Int32Array(nn),
      nb = [];
    for (let n = 0; n < nn; n++) {
      nb.length = 0;
      for (let c = head[n]; c >= 0; c = next[c]) {
        const t = c - (c % 3);
        for (let k = 0; k < 3; k++) {
          const m = T[t + k];
          if (m !== n) {
            if (cnt[m]++ === 0) nb.push(m);
          }
        }
      }
      let deg = 0;
      for (const m of nb) {
        if (cnt[m] === 1) deg++;
        else if (cnt[m] > 2) lock[n] = 1;
      }
      if (deg) {
        border[n] = 1;
        if (deg !== 2) lock[n] = 1;
      }
      for (let c = head[n]; c >= 0; c = next[c]) {
        const t = c - (c % 3),
          k = c - t,
          m = T[t + ((k + 1) % 3)];
        if (cnt[m] === 1) open[t / 3] |= 1 << k;
      }
      for (const m of nb) cnt[m] = 0;
      if (T.length && head[n] >= 0 && nb.length > 40) lock[n] = 1;
    }
    for (let t = 0; t < nt; t++) {
      const a = T[t * 3],
        b = T[t * 3 + 1],
        c = T[t * 3 + 2];
      if (a === b || b === c || a === c) {
        lock[a] = lock[b] = lock[c] = 1;
      }
    }
    if (opts.lockBorder) for (let n = 0; n < nn; n++) if (border[n]) lock[n] = 1;
    const shapesX = [X, ...this.poses];
    this.shapesX = shapesX;
    this.Q = shapesX.map((Y) => {
      const Q = new Float64Array(nn * 11);
      for (let t = 0; t < nt; t++) {
        const a = T[t * 3] * 3,
          b = T[t * 3 + 1] * 3,
          c = T[t * 3 + 2] * 3;
        const ux = Y[b] - Y[a],
          uy = Y[b + 1] - Y[a + 1],
          uz = Y[b + 2] - Y[a + 2],
          vx = Y[c] - Y[a],
          vy = Y[c + 1] - Y[a + 1],
          vz = Y[c + 2] - Y[a + 2];
        let nx = uy * vz - uz * vy,
          ny = uz * vx - ux * vz,
          nz = ux * vy - uy * vx;
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (!(l > 1e-20)) continue;
        nx /= l;
        ny /= l;
        nz /= l;
        const d = -(nx * Y[a] + ny * Y[a + 1] + nz * Y[a + 2]),
          w = l * 1e3;
        for (let k = 0; k < 3; k++) {
          const q = T[t * 3 + k] * 11;
          Q[q] += nx * nx * w;
          Q[q + 1] += nx * ny * w;
          Q[q + 2] += nx * nz * w;
          Q[q + 3] += nx * d * w;
          Q[q + 4] += ny * ny * w;
          Q[q + 5] += ny * nz * w;
          Q[q + 6] += ny * d * w;
          Q[q + 7] += nz * nz * w;
          Q[q + 8] += nz * d * w;
          Q[q + 9] += d * d * w;
          Q[q + 10] += w;
        }
      }
      return Q;
    });
    this.wit = new Int32Array(nn * NW).fill(-1);
    this.wd = new Float32Array(nn * NW);
    this.into = new Int32Array(nn).fill(-1);
    this.dA = new Float64Array(np);
    this.curA = Float64Array.from(H.area);
    this.perim = new Float64Array(np);
    for (let t = 0; t < nt; t++)
      if (open[t])
        for (let k = 0; k < 3; k++)
          if (open[t] & (1 << k)) {
            const a = T[t * 3 + k] * 3,
              b = T[t * 3 + ((k + 1) % 3)] * 3;
            this.perim[piece[T[t * 3]]] += Math.hypot(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2]);
          }
    const g = S.g;
    this.N = g.normal && g.normal.length === S.nv * 3 ? g.normal : null;
    this.C = H.C;
    this.cs = H.cs;
    this.U = g.uv && g.uv.length === S.nv * 2 ? g.uv : null;
    this.attrW = opts.attrWeight ?? 1;
    const one = (k) => (g[k] && g[k].length === S.nv ? g[k] : null),
      ao = one('ao'),
      sun = one('sun');
    this.SH = ao && sun ? Float32Array.from(ao, (x, i) => x * (0.4 + 0.6 * sun[i])) : ao || sun;
    this.shW = opts.shadeWeight ?? 0.5;
    this.minTris = opts.minTris ?? 2;
    this.areaTol = opts.areaTol ?? 0.3;
    this.to = new Int32Array(nn).fill(-1);
    this.heap = new Heap(nn);
    this.stale = new Uint8Array(nn);
    this.base = new Float64Array(nn);
    this.tried = new Uint8Array(nn);
    this.fan = new Int32Array(256);
    this.nbs = new Int32Array(256);
    this.from = new Int32Array(8);
    this.dest = new Int32Array(8);
    this.scale = new Float64Array(np).fill(1);
    this.worst = 0;
    this.lastDA = 0;
    this.totA = 0;
    this.totC = [0, 0, 0];
    this.gA = 0;
    this.gC = [0, 0, 0];
    this.lastDC = [0, 0, 0];
    for (let p = 0; p < np; p++) {
      this.totA += H.area[p];
      for (let k = 0; k < 3; k++) this.totC[k] += H.area[p] * H.col[p * 4 + k];
    }
    this.hold = opts.hold ?? 1;
    this.pen = 0;
    this.cw = new Int32Array(NW * 2 + 1);
    this.cd = new Float64Array(NW * 2 + 1);
    for (let n = 0; n < nn; n++) if (!lock[n] && this.live[piece[n]] > this.minTris) this.offer(n);
  }
  quad(a, b) {
    if (this.Q.length === 1) {
      const Q = this.Q[0],
        Y = this.X,
        p = a * 11,
        q = b * 11,
        x = Y[b * 3],
        y = Y[b * 3 + 1],
        z = Y[b * 3 + 2],
        w = Q[p + 10] + Q[q + 10];
      if (w <= 0) return 0;
      const e =
        (x * ((Q[p] + Q[q]) * x + 2 * ((Q[p + 1] + Q[q + 1]) * y + (Q[p + 2] + Q[q + 2]) * z + Q[p + 3] + Q[q + 3])) +
          y * ((Q[p + 4] + Q[q + 4]) * y + 2 * ((Q[p + 5] + Q[q + 5]) * z + Q[p + 6] + Q[q + 6])) +
          z * ((Q[p + 7] + Q[q + 7]) * z + 2 * (Q[p + 8] + Q[q + 8])) +
          Q[p + 9] +
          Q[q + 9]) /
        w;
      return e > 0 ? Math.sqrt(e) * QK : 0;
    }
    let worst = 0;
    for (let s = 0; s < this.Q.length; s++) {
      const Q = this.Q[s],
        Y = this.shapesX[s],
        p = a * 11,
        q = b * 11,
        x = Y[b * 3],
        y = Y[b * 3 + 1],
        z = Y[b * 3 + 2];
      const w = Q[p + 10] + Q[q + 10];
      if (w <= 0) continue;
      const e =
        ((Q[p] + Q[q]) * x * x +
          2 * (Q[p + 1] + Q[q + 1]) * x * y +
          2 * (Q[p + 2] + Q[q + 2]) * x * z +
          2 * (Q[p + 3] + Q[q + 3]) * x +
          (Q[p + 4] + Q[q + 4]) * y * y +
          2 * (Q[p + 5] + Q[q + 5]) * y * z +
          2 * (Q[p + 6] + Q[q + 6]) * y +
          (Q[p + 7] + Q[q + 7]) * z * z +
          2 * (Q[p + 8] + Q[q + 8]) * z +
          Q[p + 9] +
          Q[q + 9]) /
        w;
      if (e > worst) worst = e;
    }
    return Math.sqrt(worst) * QK;
  }
  shared(a, b) {
    const { T, head, next } = this;
    let s = 0;
    for (let c = head[a]; c >= 0; c = next[c]) {
      const t = c - (c % 3);
      if (T[t] === b || T[t + 1] === b || T[t + 2] === b) s++;
    }
    return s;
  }
  other(a, b) {
    const { T, head, next, fan, bc } = this;
    let m = 0,
      sb = 0;
    for (let c = head[a]; c >= 0 && m < 250; c = next[c]) {
      const t = c - (c % 3),
        k = c - t;
      fan[m++] = T[t + ((k + 1) % 3)];
      fan[m++] = T[t + ((k + 2) % 3)];
    }
    let o = -1;
    for (let i = 0; i < m; i++) bc[fan[i]]++;
    sb = bc[b];
    for (let i = 0; i < m; i++) {
      const x = fan[i];
      if (bc[x] === 1 && x !== b) o = x;
      bc[x] = 0;
    }
    return sb === 1 ? o : -1;
  }
  cost(a, b) {
    const X = this.X,
      A = a * 3,
      B = b * 3;
    const dx = X[A] - X[B],
      dy = X[A + 1] - X[B + 1],
      dz = X[A + 2] - X[B + 2],
      len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    let e = this.quad(a, b);
    if (this.border[a]) {
      const o = this.other(a, b);
      if (o < 0) return Infinity;
      const O = o * 3;
      let d = segDist2(X[A], X[A + 1], X[A + 2], X[O], X[O + 1], X[O + 2], X[B], X[B + 1], X[B + 2]);
      let ob = -2;
      for (let i = 0; i < NW; i++) {
        const w = this.wit[a * NW + i];
        if (w < 0) break;
        if (!this.border[w]) continue;
        const W = w * 3;
        let d2 = segDist2(X[W], X[W + 1], X[W + 2], X[O], X[O + 1], X[O + 2], X[B], X[B + 1], X[B + 2]);
        if (d2 > d) {
          if (ob === -2) ob = this.other(b, a);
          if (ob >= 0) {
            const e = segDist2(
              X[W],
              X[W + 1],
              X[W + 2],
              X[ob * 3],
              X[ob * 3 + 1],
              X[ob * 3 + 2],
              X[B],
              X[B + 1],
              X[B + 2],
            );
            if (e < d2) d2 = e;
          }
          if (d2 > d) d = d2;
        }
      }
      for (let s = 0; s < this.poses.length; s++) {
        const Y = this.poses[s];
        const d2 = segDist2(Y[A], Y[A + 1], Y[A + 2], Y[O], Y[O + 1], Y[O + 2], Y[B], Y[B + 1], Y[B + 2]);
        if (d2 > d) d = d2;
      }
      d = Math.sqrt(d);
      if (d > e) e = d;
    } else {
      for (let i = 0; i < NW; i++) {
        if (this.wit[a * NW + i] < 0) break;
        const d = this.wd[a * NW + i];
        if (d > e) e = d;
      }
    }
    let pen = 0;
    const va = this.S.src[a],
      vb = this.S.src[b];
    if (this.N) {
      const N = this.N,
        dt = N[va * 3] * N[vb * 3] + N[va * 3 + 1] * N[vb * 3 + 1] + N[va * 3 + 2] * N[vb * 3 + 2];
      pen += 0.08 * Math.max(0, 1 - dt);
    }
    if (this.C) {
      const C = this.C,
        s = this.cs,
        i = va * s,
        j = vb * s;
      const l = C[i] + C[i + 1] + C[i + 2] + C[j] + C[j + 1] + C[j + 2] + 0.02;
      pen += (0.15 * (Math.abs(C[i] - C[j]) + Math.abs(C[i + 1] - C[j + 1]) + Math.abs(C[i + 2] - C[j + 2]))) / l;
      if (s === 4) pen += 0.2 * Math.abs(C[i + 3] - C[j + 3]);
    }
    if (this.SH) pen += this.shW * Math.abs(this.SH[va] - this.SH[vb]);
    return (e + len * (0.01 + pen * this.attrW)) * this.scale[this.piece[a]];
  }
  offer(a) {
    const { T, head, next, mark, nbs, lock, nid, nmot, border } = this;
    this.stale[a] = 0;
    if (lock[a] || head[a] < 0 || this.live[this.piece[a]] <= this.minTris) {
      this.heap.del(a);
      this.to[a] = -1;
      return;
    }
    const tk = ++this.tick;
    let m = 0;
    for (let c = head[a]; c >= 0; c = next[c]) {
      const t = c - (c % 3);
      for (let k = 0; k < 3; k++) {
        const b = T[t + k];
        if (b !== a && mark[b] !== tk && m < 256) {
          mark[b] = tk;
          nbs[m++] = b;
        }
      }
    }
    let best = Infinity,
      bb = -1;
    if (m > 3 && !border[a]) {
      const X = this.X,
        ax = X[a * 3],
        ay = X[a * 3 + 1],
        az = X[a * 3 + 2];
      let d0 = Infinity,
        d1 = Infinity,
        d2 = Infinity,
        i0 = -1,
        i1 = -1,
        i2 = -1;
      for (let i = 0; i < m; i++) {
        const b = nbs[i],
          dx = X[b * 3] - ax,
          dy = X[b * 3 + 1] - ay,
          dz = X[b * 3 + 2] - az,
          d = dx * dx + dy * dy + dz * dz;
        if (d < d0) {
          d2 = d1;
          i2 = i1;
          d1 = d0;
          i1 = i0;
          d0 = d;
          i0 = b;
        } else if (d < d1) {
          d2 = d1;
          i2 = i1;
          d1 = d;
          i1 = b;
        } else if (d < d2) {
          d2 = d;
          i2 = b;
        }
      }
      nbs[0] = i0;
      nbs[1] = i1;
      nbs[2] = i2;
      m = 3;
    }
    for (let i = 0; i < m; i++) {
      const b = nbs[i];
      if (nid[a] !== nid[b] || nmot[a] !== nmot[b] || (border[a] && !border[b]) || this.piece[a] !== this.piece[b])
        continue;
      const c = this.cost(a, b);
      if (c < best) {
        best = c;
        bb = b;
      }
    }
    this.to[a] = bb;
    this.base[a] = best;
    this.tried[a] = 0;
    if (bb < 0) this.heap.del(a);
    else this.heap.set(a, best);
  }
  check(a, b) {
    const { T, A, head, next, X, mark } = this;
    let nm = 0,
      sh = 0,
      deg = 0;
    for (let c = head[a]; c >= 0; c = next[c]) {
      deg++;
      const t = c - (c % 3);
      for (let k = 0; k < 3; k++)
        if (T[t + k] === b) {
          sh++;
          const f = A[c],
            g = A[t + k];
          let j = 0;
          while (j < nm && this.from[j] !== f) j++;
          if (j < nm) {
            if (this.dest[j] !== g) return -1;
          } else if (nm < 8) {
            this.from[nm] = f;
            this.dest[nm++] = g;
          } else return -1;
        }
    }
    if (!sh || deg > 40) return -1;
    const p = this.piece[a];
    if (this.live[p] - sh < this.minTris) return -1;
    this.nm = nm;
    const B = b * 3,
      Aa = a * 3;
    let dA = 0,
      nf = 0,
      cr = 0,
      cg = 0,
      cb = 0;
    const C = this.C,
      cs = this.cs;
    for (let c = head[a]; c >= 0; c = next[c]) {
      const t = c - (c % 3),
        k = c - t,
        u = T[t + ((k + 1) % 3)],
        v = T[t + ((k + 2) % 3)],
        U = u * 3,
        V = v * 3;
      const ox = X[U] - X[Aa],
        oy = X[U + 1] - X[Aa + 1],
        oz = X[U + 2] - X[Aa + 2],
        px = X[V] - X[Aa],
        py = X[V + 1] - X[Aa + 1],
        pz = X[V + 2] - X[Aa + 2];
      const mx = oy * pz - oz * py,
        my = oz * px - ox * pz,
        mz = ox * py - oy * px,
        m2 = mx * mx + my * my + mz * mz;
      const a0 = Math.sqrt(m2) * 0.5;
      dA -= a0;
      let tr = 0,
        tg = 0,
        tb = 0;
      if (C) {
        const i = A[t + ((k + 1) % 3)] * cs,
          j = A[t + ((k + 2) % 3)] * cs,
          h = A[c] * cs;
        tr = C[i] + C[j];
        tg = C[i + 1] + C[j + 1];
        tb = C[i + 2] + C[j + 2];
        const w = a0 / 3;
        cr -= w * (tr + C[h]);
        cg -= w * (tg + C[h + 1]);
        cb -= w * (tb + C[h + 2]);
      }
      if (u === b || v === b) continue;
      let jm = 0;
      if (nm > 1 || this.from[0] !== A[c]) {
        while (jm < nm && this.from[jm] !== A[c]) jm++;
        if (jm === nm) return -1;
      }
      const ux = X[U] - X[B],
        uy = X[U + 1] - X[B + 1],
        uz = X[U + 2] - X[B + 2],
        vx = X[V] - X[B],
        vy = X[V + 1] - X[B + 1],
        vz = X[V + 2] - X[B + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx,
        n2 = nx * nx + ny * ny + nz * nz,
        dd = nx * mx + ny * my + nz * mz;
      if (m2 > 1e-24 && (dd <= 0 || dd * dd < 0.15 * n2 * m2)) return -1;
      const a1 = Math.sqrt(n2) * 0.5;
      dA += a1;
      if (C) {
        const h = this.dest[jm] * cs,
          w = a1 / 3;
        cr += w * (tr + C[h]);
        cg += w * (tg + C[h + 1]);
        cb += w * (tb + C[h + 2]);
      }
      this.fan[nf++] = U;
      this.fan[nf++] = V;
    }
    if (!nf) return -1;
    for (const Y of this.poses)
      for (let i = 0; i < nf; i += 2) {
        const U = this.fan[i],
          V = this.fan[i + 1];
        const ux = Y[U] - Y[B],
          uy = Y[U + 1] - Y[B + 1],
          uz = Y[U + 2] - Y[B + 2],
          vx = Y[V] - Y[B],
          vy = Y[V + 1] - Y[B + 1],
          vz = Y[V + 2] - Y[B + 2];
        const ox = Y[U] - Y[Aa],
          oy = Y[U + 1] - Y[Aa + 1],
          oz = Y[U + 2] - Y[Aa + 2],
          px = Y[V] - Y[Aa],
          py = Y[V + 1] - Y[Aa + 1],
          pz = Y[V + 2] - Y[Aa + 2];
        if (
          (uy * vz - uz * vy) * (oy * pz - oz * py) +
            (uz * vx - ux * vz) * (oz * px - ox * pz) +
            (ux * vy - uy * vx) * (ox * py - oy * px) <=
          0
        )
          return -1;
      }
    const tk = ++this.tick;
    for (let c = head[b]; c >= 0; c = next[c]) {
      const t = c - (c % 3);
      mark[T[t]] = mark[T[t + 1]] = mark[T[t + 2]] = tk;
    }
    let common = 0;
    const tk2 = ++this.tick;
    for (let c = head[a]; c >= 0; c = next[c]) {
      const t = c - (c % 3);
      for (let k = 0; k < 3; k++) {
        const w = T[t + k];
        if (w !== a && w !== b && mark[w] === tk) {
          mark[w] = tk2;
          common++;
        }
      }
    }
    if (common > sh) return -1;
    const A0 = this.H.area[p],
      before = this.dA[p],
      after = before + dA;
    if (Math.abs(after) > this.areaTol * A0 && Math.abs(after) > Math.abs(before)) return -1;
    this.lastDA = dA;
    this.lastDC[0] = cr;
    this.lastDC[1] = cg;
    this.lastDC[2] = cb;
    let pen = 0;
    if (this.hold > 0 && this.totA > 0) {
      const g0 = this.gA / this.totA,
        g1 = (this.gA + dA) / this.totA;
      if (Math.abs(g1) > Math.abs(g0))
        pen += Math.min(0.6, Math.abs(g1) / 0.01) * Math.min(1, Math.abs(dA) / (A0 * 0.05 + 1e-20));
      const l0 = Math.abs(before) / A0,
        l1 = Math.abs(after) / A0;
      if (l1 > l0 && l1 > 0.1) pen += (l1 - 0.1) * 2;
      if (C) {
        let worstC = 0;
        for (let k = 0; k < 3; k++) {
          const T0 = this.totC[k];
          if (!(T0 > 0)) continue;
          const mean = T0 / this.totA;
          const e0 = (this.gC[k] - this.gA * mean) / T0,
            e1 = (this.gC[k] + this.lastDC[k] - (this.gA + dA) * mean) / T0;
          if (Math.abs(e1) > Math.abs(e0)) {
            const mag = Math.abs(this.lastDC[k] - dA * mean) / (A0 * mean * 0.03 + 1e-20);
            worstC = Math.max(worstC, Math.min(0.6, Math.abs(e1) / 0.01) * Math.min(1, mag));
          }
        }
        pen += worstC;
      }
    }
    this.pen = pen * this.hold;
    let n = 0;
    this.cw[n++] = a;
    for (let i = 0; i < NW; i++) {
      const w = this.wit[a * NW + i];
      if (w < 0) break;
      this.cw[n++] = w;
    }
    let worst = 0;
    const o = this.border[a] ? this.otherB(a, b) : -1,
      ob = o >= 0 && n > 1 ? this.otherB(b, a) : -1;
    for (let i = 0; i < n; i++) {
      const w = this.cw[i],
        W = w * 3;
      let d = Infinity;
      if (o >= 0 && this.border[w]) {
        d = segDist2(X[W], X[W + 1], X[W + 2], X[o * 3], X[o * 3 + 1], X[o * 3 + 2], X[B], X[B + 1], X[B + 2]);
        if (w !== a && ob >= 0) {
          const e = segDist2(
            X[W],
            X[W + 1],
            X[W + 2],
            X[ob * 3],
            X[ob * 3 + 1],
            X[ob * 3 + 2],
            X[B],
            X[B + 1],
            X[B + 2],
          );
          if (e < d) d = e;
        }
      } else
        for (let f = 0; f < nf; f += 2) {
          const e = triDist2(X[W], X[W + 1], X[W + 2], X, B, this.fan[f], this.fan[f + 1]);
          if (e < d) d = e;
        }
      for (const Y of this.poses) {
        let e2 = Infinity;
        for (let f = 0; f < nf; f += 2) {
          const e = triDist2(Y[W], Y[W + 1], Y[W + 2], Y, B, this.fan[f], this.fan[f + 1]);
          if (e < e2) e2 = e;
        }
        if (e2 > d) d = e2;
      }
      d = Math.sqrt(d);
      this.cd[i] = d;
      if (d > worst) worst = d;
    }
    this.ncw = n;
    return worst;
  }
  otherB(a, b) {
    const f = this.fan;
    this.fan = this.nbs;
    const o = this.other(a, b);
    this.fan = f;
    return o;
  }
  unlink(w, c) {
    const { head, next } = this;
    let pr = -1;
    for (let q = head[w]; q >= 0; pr = q, q = next[q])
      if (q === c) {
        if (pr < 0) head[w] = next[q];
        else next[pr] = next[q];
        return;
      }
  }
  apply(a, b, dev) {
    const { T, A, head, next } = this,
      p = this.piece[a];
    for (let c = head[a]; c >= 0;) {
      const nx = next[c],
        t = c - (c % 3);
      if (T[t] === b || T[t + 1] === b || T[t + 2] === b) {
        this.dead[t / 3] = 1;
        this.alive--;
        this.live[p]--;
        for (let k = 0; k < 3; k++) if (T[t + k] !== a) this.unlink(T[t + k], t + k);
      } else {
        T[c] = b;
        let j = 0;
        while (this.from[j] !== A[c]) j++;
        A[c] = this.dest[j];
        next[c] = head[b];
        head[b] = c;
      }
      c = nx;
    }
    head[a] = -1;
    this.into[a] = b;
    this.heap.del(a);
    this.to[a] = -1;
    for (const Q of this.Q) for (let k = 0; k < 11; k++) Q[b * 11 + k] += Q[a * 11 + k];
    this.dA[p] += this.lastDA;
    this.gA += this.lastDA;
    for (let k = 0; k < 3; k++) this.gC[k] += this.lastDC[k];
    let n = this.ncw;
    for (let i = 0; i < NW; i++) {
      const w = this.wit[b * NW + i];
      if (w < 0) break;
      this.cw[n] = w;
      this.cd[n++] = this.wd[b * NW + i];
    }
    for (let i = 0; i < NW; i++) {
      let bi = -1;
      for (let j = 0; j < n; j++) if (this.cw[j] >= 0 && (bi < 0 || this.cd[j] > this.cd[bi])) bi = j;
      if (bi < 0) {
        this.wit[b * NW + i] = -1;
        break;
      }
      this.wit[b * NW + i] = this.cw[bi];
      this.wd[b * NW + i] = this.cd[bi];
      this.cw[bi] = -1;
    }
    const tk = ++this.tick;
    let m = 0;
    const list = this.nbs2 || (this.nbs2 = new Int32Array(512));
    for (let c = head[b]; c >= 0; c = next[c]) {
      const t = c - (c % 3);
      for (let k = 0; k < 3; k++) {
        const w = T[t + k];
        if (this.mark[w] !== tk && m < 512) {
          this.mark[w] = tk;
          list[m++] = w;
        }
      }
    }
    for (let i = 0; i < m; i++) {
      const w = list[i];
      if (w === b || this.to[w] === a || (this.border[w] && this.to[w] === b)) this.offer(w);
      else if (this.to[w] >= 0) this.stale[w] = 1;
    }
  }
  peek() {
    for (let guard = 0; guard < 100000; guard++) {
      const a = this.heap.top();
      if (a < 0) return Infinity;
      if (this.stale[a]) {
        this.offer(a);
        continue;
      }
      const b = this.to[a],
        k = this.heap.k[a],
        dev = this.check(a, b);
      if (dev < 0) {
        this.reject(a, b);
        continue;
      }
      const real = Math.max(dev * this.scale[this.piece[a]], this.base[a]) * (1 + Math.max(0, this.pen));
      if (real > k * 1.5 + 1e-9) {
        if (this.pen > 0.5 && !this.tried[a]) {
          this.tried[a] = 1;
          this.reject(a, b, real);
          continue;
        }
        this.heap.set(a, real);
        continue;
      }
      this.dev = dev;
      return k;
    }
    return Infinity;
  }
  reject(a, b, keep = Infinity) {
    const { T, head, next, mark, nid, nmot, border } = this,
      cand = [];
    const tk = ++this.tick;
    for (let c = head[a]; c >= 0; c = next[c]) {
      const t = c - (c % 3);
      for (let k = 0; k < 3; k++) {
        const x = T[t + k];
        if (x === a || x === b || mark[x] === tk) continue;
        mark[x] = tk;
        if (nid[a] !== nid[x] || nmot[a] !== nmot[x] || (border[a] && !border[x]) || this.piece[a] !== this.piece[x])
          continue;
        cand.push(x);
      }
    }
    let best = keep,
      bb = keep < Infinity ? b : -1,
      bc = this.base[a];
    for (const x of cand) {
      const c = this.cost(a, x);
      if (c >= best) continue;
      const d = this.check(a, x);
      if (d < 0) continue;
      const r = Math.max(c, d * this.scale[this.piece[a]]) * (1 + Math.max(0, this.pen));
      if (r < best) {
        best = r;
        bb = x;
        bc = c;
      }
    }
    this.to[a] = bb;
    this.base[a] = bc;
    if (bb < 0) this.heap.del(a);
    else this.heap.set(a, best);
  }
  step() {
    const a = this.heap.top(),
      b = this.to[a];
    this.apply(a, b, this.dev);
    return this.dev;
  }
  remove(p) {
    const { start } = this.S,
      { T, head, dead } = this;
    for (let t = start[p]; t < start[p + 1]; t++) {
      if (dead[t]) continue;
      dead[t] = 1;
      this.alive--;
      for (let k = 0; k < 3; k++) {
        const n = T[t * 3 + k];
        if (this.piece[n] === p) {
          head[n] = -1;
          this.heap.del(n);
        }
      }
    }
    this.live[p] = 0;
    this.gA -= this.dA[p];
    if (this.C) for (let k = 0; k < 3; k++) this.gC[k] -= this.dA[p] * this.H.col[p * 4 + k];
  }
  rescale(p, s) {
    if (Math.abs(s - this.scale[p]) < 0.05) return;
    const r = s / this.scale[p];
    this.scale[p] = s;
    const { start } = this.S,
      tk = ++this.tick;
    for (let t = start[p]; t < start[p + 1]; t++) {
      if (this.dead[t]) continue;
      for (let k = 0; k < 3; k++) {
        const n = this.T[t * 3 + k];
        if (this.mark[n] !== tk) {
          this.mark[n] = tk;
          if (this.heap.at[n] >= 0) {
            this.base[n] *= r;
            this.heap.set(n, this.heap.k[n] * r);
          }
        }
      }
    }
  }
}

function colourBucket(r, g, b) {
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b);
  if (mx <= 1e-6) return 0;
  const s = (mx - mn) / mx;
  if (s < 0.3) return mx > 0.25 ? 1 : 0;
  let h = mx === r ? ((g - b) / (mx - mn) + 6) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4;
  h *= 60;
  if (h >= 62 && h < 170) return 2;
  return 3 + Math.floor(((h + 20) % 360) / 40);
}

function spread(x) {
  x &= 1023;
  x = (x | (x << 16)) & 0x030000ff;
  x = (x | (x << 8)) & 0x0300f00f;
  x = (x | (x << 4)) & 0x030c30c3;
  return (x | (x << 2)) & 0x09249249;
}

function thinCost(av, as, d, k) {
  const rv = Math.sqrt(av / Math.PI),
    rs = Math.sqrt(as / Math.PI),
    rn = Math.sqrt((av + as) / Math.PI);
  const grow = rn - rs,
    gap = Math.max(0, d - rv - rs);
  return k * (Math.max(grow, 0.6 * rv) + 0.35 * Math.min(gap, 4 * rv) + 0.1 * Math.max(0, gap - 4 * rv));
}

function thinOrder(S, H, opts) {
  const { np, cls, pmot } = S,
    { area, ctr, col, kind, rep, ext } = H;
  const seed = (opts.seed ?? 1) | 0,
    K = opts.thinError ?? 1.4;
  const prio = new Float64Array(np);
  for (let p = 0; p < np; p++) {
    const n = S.start[p + 1] - S.start[p];
    prio[p] =
      (Math.pow(area[p] + 1e-12, 0.35) / Math.pow(Math.max(n, 4), 0.5)) *
      (0.4 + rnd(hash32(Math.imul(p, 0x9e3779b1) + seed)));
  }
  const ca = Float64Array.from(area),
    cc = Float64Array.from(ctr),
    ccol = Float64Array.from(col),
    ccost = new Float64Array(np);
  const slim = new Float64Array(np);
  for (let p = 0; p < np; p++) slim[p] = 1 / Math.sqrt(Math.sqrt(clamp(H.asp[p] / 2.5, 1, 16)));
  const triW = new Float64Array(np);
  {
    let la = 0;
    for (let p = 0; p < np; p++) la += Math.log(S.start[p + 1] - S.start[p]);
    la = Math.exp(la / np);
    for (let p = 0; p < np; p++) triW[p] = clamp(Math.pow(la / (S.start[p + 1] - S.start[p]), 0.25), 0.6, 1.6);
  }
  const seqV = [],
    seqH = [],
    seqC = [],
    seqE = [];
  let lastE = 0;
  const groups = new Map();
  const across = opts.thinAcrossLimbs !== false,
    limbPen = opts.limbPenalty ?? (opts.skinned ? 2 : 1.4);
  for (let p = 0; p < np; p++) {
    const key = cls[rep[p]] * 64 + kind[p] * 16 + (H.C ? colourBucket(col[p * 4], col[p * 4 + 1], col[p * 4 + 2]) : 0);
    const k2 = across ? key : key + ':' + pmot[p];
    let L = groups.get(k2);
    if (!L) groups.set(k2, (L = []));
    L.push(p);
  }
  const pairCost = (i, j, pen) => {
    const d = Math.hypot(cc[i * 3] - cc[j * 3], cc[i * 3 + 1] - cc[j * 3 + 1], cc[i * 3 + 2] - cc[j * 3 + 2]);
    const v = prio[i] < prio[j] || (prio[i] === prio[j] && i > j) ? i : j,
      s = v === i ? j : i;
    let c = (lastE = thinCost(ca[v] * slim[v] * slim[v], ca[s] * slim[s] * slim[s], d, K));
    if (H.C) {
      const a = v * 4,
        b = s * 4,
        l = ccol[a] + ccol[a + 1] + ccol[a + 2] + ccol[b] + ccol[b + 1] + ccol[b + 2] + 0.02;
      c *=
        1 +
        (1.5 *
          (Math.abs(ccol[a] - ccol[b]) + Math.abs(ccol[a + 1] - ccol[b + 1]) + Math.abs(ccol[a + 2] - ccol[b + 2]))) /
          l;
    }
    if (pmot[v] !== pmot[s]) c *= limbPen;
    c *= triW[v];
    if (kind[v] === 1) c *= opts.stemKeep ?? 2;
    return Math.max(c * pen, ccost[v], ccost[s]);
  };
  const merge = (i, j, c) => {
    pairCost(i, j, 1);
    const e = lastE;
    const v = prio[i] < prio[j] || (prio[i] === prio[j] && i > j) ? i : j,
      s = v === i ? j : i;
    const t = ca[v] + ca[s],
      f = t > 0 ? ca[v] / t : 0.5;
    for (let k = 0; k < 3; k++) cc[s * 3 + k] += (cc[v * 3 + k] - cc[s * 3 + k]) * f;
    for (let k = 0; k < 4; k++) ccol[s * 4 + k] += (ccol[v * 4 + k] - ccol[s * 4 + k]) * f;
    ca[s] = t;
    ccost[s] = c;
    slim[s] += (1 - slim[s]) * 0.3;
    seqV.push(v);
    seqH.push(s);
    seqC.push(c);
    seqE.push(e);
    return v;
  };
  const agglomerate = (list, pen) => {
    let L = Int32Array.from(list);
    if (L.length < 2) return L[0];
    const lo = [Infinity, Infinity, Infinity],
      hi = [-Infinity, -Infinity, -Infinity];
    for (const p of L)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], cc[p * 3 + k]);
        hi[k] = Math.max(hi[k], cc[p * 3 + k]);
      }
    const sc = 1000 / (Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1);
    let round = 0;
    while (L.length > 1) {
      const n = L.length,
        off = (round++ % 4) * 5,
        code = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const p = L[i] * 3;
        code[i] =
          (spread((cc[p] - lo[0]) * sc + off) |
            (spread((cc[p + 1] - lo[1]) * sc + off) << 1) |
            (spread((cc[p + 2] - lo[2]) * sc + off) << 2)) *
            2097152 +
          i;
      }
      code.sort();
      const M = new Int32Array(n);
      for (let i = 0; i < n; i++) M[i] = L[code[i] % 2097152];
      const W = n <= 48 ? n : 10,
        best = new Int32Array(n).fill(-1),
        bc = new Float64Array(n).fill(Infinity);
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < Math.min(n, i + W); j++) {
          const c = pairCost(M[i], M[j], pen);
          if (c < bc[i]) {
            bc[i] = c;
            best[i] = j;
          }
          if (c < bc[j]) {
            bc[j] = c;
            best[j] = i;
          }
        }
      const ord = Int32Array.from({ length: n }, (_, i) => i).sort((a, b) => bc[a] - bc[b] || a - b);
      const gone = new Uint8Array(n),
        taken = new Uint8Array(n);
      const limit = n > 8 ? bc[ord[Math.floor(n * 0.75)]] : Infinity;
      let merged = 0;
      for (const i of ord) {
        if (taken[i]) continue;
        if (bc[i] > limit && merged) break;
        let j = best[i],
          c = bc[i];
        if (taken[j]) {
          c = Infinity;
          j = -1;
          for (let q = Math.max(0, i - W); q < Math.min(n, i + W); q++)
            if (q !== i && !taken[q]) {
              const e = pairCost(M[i], M[q], pen);
              if (e < c) {
                c = e;
                j = q;
              }
            }
          if (j < 0 || (c > limit * 1.5 && merged)) continue;
        }
        taken[i] = taken[j] = 1;
        const v = merge(M[i], M[j], c);
        gone[v === M[i] ? i : j] = 1;
        merged++;
      }
      const N = new Int32Array(n - merged);
      let m = 0;
      for (let i = 0; i < n; i++) if (!gone[i]) N[m++] = M[i];
      L = N;
    }
    return L[0];
  };
  const roots = [];
  for (const L of groups.values()) roots.push(agglomerate(L, 1));
  if (opts.thinAcross !== false && roots.length > 1) {
    if (across) agglomerate(roots, 3);
    else {
      const by = new Map();
      for (const r of roots) {
        const k = pmot[r];
        (by.get(k) || by.set(k, []).get(k)).push(r);
      }
      for (const L of by.values()) agglomerate(L, 3);
    }
  }
  const idx = Int32Array.from({ length: seqV.length }, (_, i) => i).sort((a, b) => seqC[a] - seqC[b] || a - b);
  return {
    v: Int32Array.from(idx, (i) => seqV[i]),
    h: Int32Array.from(idx, (i) => seqH[i]),
    c: Float64Array.from(idx, (i) => seqC[i]),
    e: Float64Array.from(idx, (i) => seqE[i]),
    n: idx.length,
  };
}

const BARY = [0.7, 0.15, 0.15, 0.7, 0.15, 0.15, 1 / 3, 1 / 3, 0.45, 0.45, 0.45, 0.1, 0.1, 0.45];
const NB = 16;

function profile(S, H, tris, c, A) {
  const { P, I } = S,
    C = H.C,
    cs = H.cs,
    nt = tris.length;
  const cnt = Math.min(nt, 160),
    stepT = nt / cnt,
    m = cnt > 100 ? 3 : cnt > 40 ? 4 : 7;
  const cap = cnt * m,
    Q = new Float64Array(cap * 4);
  let n = 0;
  let lo = Infinity,
    hi = -Infinity,
    area = 0,
    proj = 0,
    face = 0;
  const L = new Float64Array(cnt * 10);
  for (let i = 0; i < cnt; i++) {
    const t = tris[Math.min(nt - 1, Math.floor((i + 0.5) * stepT))] * 3,
      o = i * 10;
    for (let k = 0; k < 3; k++) {
      const v = I[t + k] * 3,
        x = P[v] - c[0],
        y = P[v + 1] - c[1],
        z = P[v + 2] - c[2];
      const a = x * A[0] + y * A[1] + z * A[2];
      L[o + k * 3] = a;
      L[o + k * 3 + 1] = x * A[3] + y * A[4] + z * A[5];
      L[o + k * 3 + 2] = x * A[6] + y * A[7] + z * A[8];
      if (a < lo) lo = a;
      if (a > hi) hi = a;
    }
    L[o + 9] = t;
  }
  if (!(hi > lo)) return null;
  const len = hi - lo,
    B = new Float64Array(NB * 9);
  for (let i = 0; i < cnt; i++) {
    const o = i * 10,
      t = L[o + 9];
    const ux = L[o + 3] - L[o],
      uy = L[o + 4] - L[o + 1],
      uz = L[o + 5] - L[o + 2],
      vx = L[o + 6] - L[o],
      vy = L[o + 7] - L[o + 1],
      vz = L[o + 8] - L[o + 2];
    const fx = uy * vz - uz * vy,
      fy = uz * vx - ux * vz,
      fz = ux * vy - uy * vx,
      w = 0.5 * Math.sqrt(fx * fx + fy * fy + fz * fz) * stepT;
    if (!(w > 0)) continue;
    const pw = 0.5 * Math.abs(fz) * stepT;
    area += w;
    proj += pw;
    face += fz;
    for (let s = 0; s < m; s++) {
      const b0 = BARY[s * 2],
        b1 = BARY[s * 2 + 1],
        b2 = 1 - b0 - b1,
        q = n * 4,
        ws = w / m;
      for (let a = 0; a < 3; a++) Q[q + a] = b0 * L[o + a] + b1 * L[o + 3 + a] + b2 * L[o + 6 + a];
      Q[q + 3] = ws;
      n++;
      const b = Math.min(NB - 1, (((Q[q] - lo) / len) * NB) | 0) * 9;
      B[b] += ws;
      B[b + 1] += ws * Q[q + 1];
      B[b + 2] += ws * Q[q + 2];
      B[b + 3] += ws * Q[q + 1] * Q[q + 1];
      B[b + 7] += ws * Q[q + 2] * Q[q + 2];
      B[b + 8] += pw / m;
      if (C)
        for (let a = 0; a < 3; a++)
          B[b + 4 + a] += ws * (b0 * C[I[t] * cs + a] + b1 * C[I[t + 1] * cs + a] + b2 * C[I[t + 2] * cs + a]);
    }
  }
  if (!(area > 0)) return null;
  const Sm = new Float64Array(NB * 9),
    sm = n < 200 ? 0.5 : 0.25;
  for (let k = 0; k < NB; k++)
    for (let a = 0; a < 9; a++)
      Sm[k * 9 + a] = B[k * 9 + a] + sm * (B[Math.max(0, k - 1) * 9 + a] + B[Math.min(NB - 1, k + 1) * 9 + a]);
  const y = new Float64Array(NB),
    z = new Float64Array(NB),
    hw = new Float64Array(NB),
    wt = new Float64Array(NB),
    col = new Float64Array(NB * 3);
  let tot = 0;
  for (let k = 0; k < NB; k++) tot += Sm[k * 9];
  const ok = new Uint8Array(NB);
  for (let k = 0; k < NB; k++) {
    const o = k * 9,
      w = Sm[o];
    if (!(w > 0)) continue;
    ok[k] = 1;
    y[k] = Sm[o + 1] / w;
    z[k] = Sm[o + 2] / w;
    wt[k] = (w / tot) * area;
    const spreadW = Math.sqrt(Math.max(0, Sm[o + 3] / w - y[k] * y[k])) * 1.732,
      areaW = wt[k] / (len / NB) / 2;
    hw[k] = 0.5 * (spreadW + Math.min(areaW, spreadW * 2 + 1e-12));
    for (let a = 0; a < 3; a++) col[k * 3 + a] = Sm[o + 4 + a] / w;
  }
  for (let k = 0; k < NB; k++)
    if (!ok[k]) {
      let j = -1;
      for (let d = 1; d < NB && j < 0; d++) {
        if (k - d >= 0 && ok[k - d]) j = k - d;
        else if (k + d < NB && ok[k + d]) j = k + d;
      }
      y[k] = y[j];
      z[k] = z[j];
      hw[k] = 0;
      for (let a = 0; a < 3; a++) col[k * 3 + a] = col[j * 3 + a];
    }
  let mx = 0,
    mz = 0,
    sxy = 0,
    sxx = 0,
    wmax = 0;
  for (let k = 0; k < NB; k++) if (hw[k] > wmax) wmax = hw[k];
  for (let i = 0; i < n; i++) {
    const k = Math.min(NB - 1, (((Q[i * 4] - lo) / len) * NB) | 0),
      w = Q[i * 4 + 3] / area;
    mx += w * Math.abs(Q[i * 4 + 1] - y[k]);
    mz += w * (Q[i * 4 + 2] - z[k]);
  }
  for (let i = 0; i < n; i++) {
    const k = Math.min(NB - 1, (((Q[i * 4] - lo) / len) * NB) | 0),
      w = Q[i * 4 + 3],
      dx = Math.abs(Q[i * 4 + 1] - y[k]) - mx;
    sxy += w * dx * (Q[i * 4 + 2] - z[k] - mz);
    sxx += w * dx * dx;
  }
  const slope = sxx > 0 ? clamp(sxy / sxx, -1.2, 1.2) : 0;
  return { Q, n, lo, len, area, proj, face, c, A, y, z, hw, wt, col, slope, mx, wmax };
}

function fitStations(xs, f, wt, fixed) {
  const K = xs.length,
    M = new Float64Array(K * K),
    r = new Float64Array(K);
  for (let b = 0; b < NB; b++) {
    const x = (b + 0.5) / NB;
    let k = 0;
    while (k < K - 2 && x > xs[k + 1]) k++;
    const t = clamp((x - xs[k]) / (xs[k + 1] - xs[k]), 0, 1),
      w = wt ? wt[b] : 1,
      u = 1 - t;
    M[k * K + k] += w * u * u;
    M[(k + 1) * K + k + 1] += w * t * t;
    M[k * K + k + 1] += w * u * t;
    M[(k + 1) * K + k] += w * u * t;
    r[k] += w * u * f[b];
    r[k + 1] += w * t * f[b];
  }
  let tr = 0;
  for (let k = 0; k < K; k++) tr += M[k * K + k];
  const eps = (tr / K) * 0.02 + 1e-30;
  for (let k = 0; k < K; k++) {
    const b = clamp((xs[k] * NB) | 0, 0, NB - 1);
    M[k * K + k] += eps;
    r[k] += eps * f[b];
    if (fixed && fixed[k]) {
      M[k * K + k] += tr * 100;
      r[k] += 0;
    }
  }
  for (let i = 0; i < K; i++) {
    const d = M[i * K + i];
    for (let j = i + 1; j < K; j++) {
      const q = M[j * K + i] / d;
      if (!q) continue;
      for (let k = i; k < K; k++) M[j * K + k] -= q * M[i * K + k];
      r[j] -= q * r[i];
    }
  }
  const out = new Float64Array(K);
  for (let i = K - 1; i >= 0; i--) {
    let s = r[i];
    for (let k = i + 1; k < K; k++) s -= M[i * K + k] * out[k];
    out[i] = s / M[i * K + i];
  }
  return out;
}

function ribbon(S, H, T, budget, fold) {
  const { Q, n, lo, len, area, proj, face, hw, wmax } = T;
  if (!(wmax > 0)) return null;
  const tip0 = hw[0] < 0.55 * wmax,
    tip1 = hw[NB - 1] < 0.6 * wmax;
  const per = fold ? 4 : 2;
  let K = Math.max(1, Math.round((budget + (tip0 ? per / 2 : 0) + (tip1 ? per / 2 : 0)) / per));
  if ((tip0 || tip1) && K < 2) K = 2;
  const xs = new Float64Array(K + 1),
    fixed = new Uint8Array(K + 1);
  for (let j = 0; j <= K; j++) xs[j] = j / K;
  if (K === 2 && (tip0 || tip1)) {
    let s = 0,
      w = 0;
    for (let b = 0; b < NB; b++) {
      s += (hw[b] * hw[b] * (b + 0.5)) / NB;
      w += hw[b] * hw[b];
    }
    xs[1] = clamp(s / w, 0.3, 0.7);
  }
  fixed[0] = tip0 ? 1 : 0;
  fixed[K] = tip1 ? 1 : 0;
  const sw = fitStations(xs, hw, null, fixed);
  for (let j = 0; j <= K; j++) sw[j] = fixed[j] ? 0 : clamp(sw[j], 0.15 * wmax, 1.6 * wmax);
  const wts = T.wt.map((w) => w / area + 0.002);
  const sy = fitStations(xs, T.y, wts),
    sz = fitStations(xs, T.z, wts);
  sy[0] = clamp(sy[0], T.y[0] - wmax, T.y[0] + wmax);
  sy[K] = clamp(sy[K], T.y[NB - 1] - wmax, T.y[NB - 1] + wmax);
  sz[0] = clamp(sz[0], T.z[0] - wmax, T.z[0] + wmax);
  sz[K] = clamp(sz[K], T.z[NB - 1] - wmax, T.z[NB - 1] + wmax);
  const slope = fold ? T.slope : 0,
    lift = -slope * T.mx;
  const want = Math.min(area, proj + (area - proj) * 0.8);
  let have = 0;
  for (let k = 0; k < K; k++) have += (sw[k] + sw[k + 1]) * (xs[k + 1] - xs[k]) * len;
  if (!(have > 0)) return null;
  const sc = (fold ? want / Math.sqrt(1 + slope * slope) : want) / have;
  for (let j = 0; j <= K; j++) sw[j] *= sc;
  const across = fold ? 3 : 2,
    first = new Int32Array(K + 1),
    cnt = new Int32Array(K + 1);
  let nvR = 0;
  for (let j = 0; j <= K; j++) {
    first[j] = nvR;
    cnt[j] = fixed[j] ? 1 : across;
    nvR += cnt[j];
  }
  const R = new Float64Array(nvR * 3),
    st = new Int32Array(nvR);
  for (let j = 0; j <= K; j++)
    for (let i = 0; i < cnt[j]; i++) {
      const u = cnt[j] === 1 ? 0 : (i / (across - 1)) * 2 - 1,
        q = first[j] + i,
        o = q * 3;
      st[q] = j;
      R[o] = lo + xs[j] * len;
      R[o + 1] = sy[j] + u * sw[j];
      R[o + 2] = sz[j] + lift + slope * Math.abs(u) * sw[j];
    }
  const idx = [],
    segEnd = new Int32Array(K + 1);
  const tri = (a, b, c) => {
    if (face >= 0) idx.push(a, b, c);
    else idx.push(a, c, b);
  };
  for (let j = 0; j < K; j++) {
    const a = first[j],
      b = first[j + 1];
    if (cnt[j] === 1) for (let i = 0; i < across - 1; i++) tri(a, b + i, b + i + 1);
    else if (cnt[j + 1] === 1) for (let i = 0; i < across - 1; i++) tri(a + i, b, a + i + 1);
    else
      for (let i = 0; i < across - 1; i++) {
        tri(a + i, b + i, a + i + 1);
        tri(a + i + 1, b + i, b + i + 1);
      }
    segEnd[j + 1] = idx.length;
  }
  let ra = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3,
      b = idx[t + 1] * 3,
      d = idx[t + 2] * 3;
    const ux = R[b] - R[a],
      uy = R[b + 1] - R[a + 1],
      uz = R[b + 2] - R[a + 2],
      vx = R[d] - R[a],
      vy = R[d + 1] - R[a + 1],
      vz = R[d + 2] - R[a + 2];
    ra += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
  }
  if (!(ra > 0)) return null;
  let pa = 0;
  for (let b = 0; b < NB; b++) pa += (2 * hw[b] * len) / NB;
  const ps = (have * sc) / pa,
    E = new Float64Array(NB);
  for (let b = 0, k = 0; b < NB; b++) {
    const x = (b + 0.5) / NB;
    while (k < K - 1 && x > xs[k + 1]) k++;
    const t = (x - xs[k]) / (xs[k + 1] - xs[k]),
      w = sw[k] + (sw[k + 1] - sw[k]) * t,
      y = sy[k] + (sy[k + 1] - sy[k]) * t,
      z = sz[k] + (sz[k + 1] - sz[k]) * t;
    const e = Math.abs(w - hw[b] * ps) + (T.wt[b] > 0 ? Math.abs(y - T.y[b]) : 0),
      ez = T.wt[b] > 0 ? z - T.z[b] : 0;
    E[b] = Math.sqrt(e * e + ez * ez);
  }
  E.sort();
  const nd = Math.min(n, 48),
    ds = new Float64Array(nd);
  for (let s = 0; s < nd; s++) {
    const i = Math.floor((s * n) / nd) * 4,
      x = (Q[i] - lo) / len;
    let k = 0;
    while (k < K - 1 && x > xs[k + 1]) k++;
    let d = Infinity;
    for (let t = segEnd[k]; t < segEnd[k + 1]; t += 3) {
      const e = triDist2(Q[i], Q[i + 1], Q[i + 2], R, idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3);
      if (e < d) d = e;
    }
    ds[s] = d;
  }
  ds.sort();
  const eo = E[NB - 3],
    ed = Math.sqrt(ds[Math.floor(0.9 * (nd - 1))]);
  return { R, st, xs, idx: Uint32Array.from(idx), K, area: ra, eo, ed, n: nvR, tris: idx.length / 3, T, done: false };
}

function dress(S, H, r, donor) {
  if (r.done) return r;
  r.done = true;
  const { P, g } = S,
    C = H.C,
    U = g.uv && g.uv.length === S.nv * 2 ? g.uv : null;
  const { R, K, xs, st } = r,
    T = r.T,
    { c, A } = T,
    nvR = r.n;
  const pos = (r.pos = new Float64Array(nvR * 3)),
    src = (r.src = new Int32Array(nvR)),
    col = (r.col = C ? new Float32Array(nvR * 3) : null);
  const uv = (r.uv = U ? new Float32Array(nvR * 2) : null);
  const nd = donor.length,
    DL = new Float64Array(nd * 4);
  for (let i = 0; i < nd; i++) {
    const v = donor[i],
      x = P[v * 3] - c[0],
      y = P[v * 3 + 1] - c[1],
      z = P[v * 3 + 2] - c[2];
    DL[i * 4] = x * A[0] + y * A[1] + z * A[2];
    DL[i * 4 + 1] = x * A[3] + y * A[4] + z * A[5];
    DL[i * 4 + 2] = x * A[6] + y * A[7] + z * A[8];
    DL[i * 4 + 3] = v;
  }
  const fitU = U ? uvFit(U, DL) : null;
  const sc = new Float64Array((K + 1) * 3);
  if (C)
    for (let j = 0; j <= K; j++) {
      const x0 = j ? (xs[j - 1] + xs[j]) / 2 : 0,
        x1 = j < K ? (xs[j] + xs[j + 1]) / 2 : 1;
      let w = 0;
      const b0 = Math.min(NB - 1, (x0 * NB) | 0),
        b1 = Math.min(NB - 1, Math.max(b0, Math.ceil(x1 * NB) - 1));
      for (let b = b0; b <= b1; b++) {
        const q = T.wt[b] + 1e-6 * T.area;
        w += q;
        for (let a = 0; a < 3; a++) sc[j * 3 + a] += q * T.col[b * 3 + a];
      }
      for (let a = 0; a < 3; a++) sc[j * 3 + a] /= w;
    }
  for (let i = 0; i < nvR; i++) {
    const o = i * 3,
      j = st[i];
    for (let a = 0; a < 3; a++) pos[o + a] = c[a] + R[o] * A[a] + R[o + 1] * A[3 + a] + R[o + 2] * A[6 + a];
    let best = Infinity,
      bv = donor[0];
    for (let q = 0; q < DL.length; q += 4) {
      const d = (DL[q] - R[o]) ** 2 + (DL[q + 1] - R[o + 1]) ** 2 + (DL[q + 2] - R[o + 2]) ** 2;
      if (d < best) {
        best = d;
        bv = DL[q + 3];
      }
    }
    src[i] = bv;
    if (C) for (let a = 0; a < 3; a++) col[o + a] = sc[j * 3 + a];
    if (U) {
      const f = fitU(R[o], R[o + 1], xs[j]);
      uv[i * 2] = f[0];
      uv[i * 2 + 1] = f[1];
    }
  }
  return r;
}

function uvFit(U, DL) {
  const n = DL.length / 4;
  let mx = 0,
    my = 0,
    mu = 0,
    mv = 0,
    u0 = Infinity,
    u1 = -Infinity,
    v0 = Infinity,
    v1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (let q = 0; q < DL.length; q += 4) {
    const u = U[DL[q + 3] * 2],
      v = U[DL[q + 3] * 2 + 1];
    mx += DL[q];
    my += DL[q + 1];
    mu += u;
    mv += v;
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
    y0 = Math.min(y0, DL[q + 1]);
    y1 = Math.max(y1, DL[q + 1]);
  }
  mx /= n;
  my /= n;
  mu /= n;
  mv /= n;
  if (u1 - u0 + v1 - v0 < 1e-6) return () => [mu, mv];
  let xx = 0,
    xy = 0,
    yy = 0,
    xu = 0,
    yu = 0,
    xv = 0,
    yv = 0,
    uu = 0,
    vv = 0;
  for (let q = 0; q < DL.length; q += 4) {
    const x = DL[q] - mx,
      y = DL[q + 1] - my,
      u = U[DL[q + 3] * 2] - mu,
      v = U[DL[q + 3] * 2 + 1] - mv;
    xx += x * x;
    xy += x * y;
    yy += y * y;
    xu += x * u;
    yu += y * u;
    xv += x * v;
    yv += y * v;
    uu += u * u;
    vv += v * v;
  }
  const det = xx * yy - xy * xy;
  if (det > 1e-30) {
    const a = (yy * xu - xy * yu) / det,
      b = (xx * yu - xy * xu) / det,
      c = (yy * xv - xy * yv) / det,
      d = (xx * yv - xy * xv) / det;
    const r2 = (a * xu + b * yu + c * xv + d * yv) / (uu + vv || 1);
    if (r2 > 0.7)
      return (x, y) => [
        clamp(mu + a * (x - mx) + b * (y - my), u0, u1),
        clamp(mv + c * (x - mx) + d * (y - my), v0, v1),
      ];
  }
  return (x, y, s) => [u0 + (u1 - u0) * clamp((y - y0) / (y1 - y0 || 1), 0, 1), v0 + (v1 - v0) * (xv < 0 ? 1 - s : s)];
}

const VIEWS = [
  [0.2, 1, 0.1],
  [1, 0.25, 0.15],
  [-0.45, 0.3, 0.85],
  [-0.5, 0.2, -0.85],
  [0.6, 0.75, -0.5],
  [-0.7, -0.35, 0.4],
];

const MORE = Array.from({ length: 12 }, (_, i) => {
  const y = -0.3 + (1.25 * (i + 0.5)) / 12,
    r = Math.sqrt(1 - y * y),
    a = i * 2.39996 + 0.4;
  return [r * Math.cos(a), y, r * Math.sin(a)];
});

class Probe {
  constructor(sphere, res, views) {
    this.res = res;
    this.c = sphere;
    this.s = res / 2 / (sphere[3] * 1.08 || 1);
    this.V = (views || VIEWS).map((d) => {
      const l = Math.hypot(d[0], d[1], d[2]),
        f = d.map((x) => x / l);
      const up = Math.abs(f[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
      let r = [up[1] * f[2] - up[2] * f[1], up[2] * f[0] - up[0] * f[2], up[0] * f[1] - up[1] * f[0]];
      const rl = Math.hypot(...r);
      r = r.map((x) => x / rl);
      const u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
      return [...r, ...u, ...f];
    });
    this.z = new Float32Array(res * res);
    this.id = new Int32Array(res * res);
    this.seen = new Int32Array(res * res * this.V.length);
    this.nseen = 0;
    this.Q = new Float32Array(0);
  }
  measure(P, I, n, C, cs, tag, ntag) {
    const R = this.res,
      z = this.z,
      id = this.id,
      h = R / 2,
      s = this.s,
      [cx, cy, cz] = this.c;
    if (this.Q.length < P.length) this.Q = new Float32Array(P.length);
    const Q = this.Q,
      nvq = P.length,
      per = [],
      bary = this.bary;
    let ns = 0;
    let vi = 0;
    for (const V of this.V) {
      z.fill(-Infinity);
      id.fill(-1);
      const v0 = V[0] * s,
        v1 = V[1] * s,
        v2 = V[2] * s,
        v3 = V[3] * s,
        v4 = V[4] * s,
        v5 = V[5] * s,
        v6 = V[6],
        v7 = V[7],
        v8 = V[8];
      for (let i = 0; i < nvq; i += 3) {
        const x = P[i] - cx,
          y = P[i + 1] - cy,
          w = P[i + 2] - cz;
        Q[i] = h + x * v0 + y * v1 + w * v2;
        Q[i + 1] = h + x * v3 + y * v4 + w * v5;
        Q[i + 2] = x * v6 + y * v7 + w * v8;
      }
      let bx0 = R,
        bx1 = -1,
        by0 = R,
        by1 = -1;
      for (let t = 0; t < n; t += 3) {
        const a = I[t] * 3,
          b = I[t + 1] * 3,
          c = I[t + 2] * 3;
        const ax = Q[a],
          ay = Q[a + 1],
          bx = Q[b],
          by = Q[b + 1],
          qx = Q[c],
          qy = Q[c + 1];
        let lo = ax,
          hi = ax;
        if (bx < lo) lo = bx;
        else hi = bx;
        if (qx < lo) lo = qx;
        else if (qx > hi) hi = qx;
        let x0 = (lo + 1024.5) | 0,
          x1 = (hi + 1024.5) | 0;
        if (x0 === x1) continue;
        x0 -= 1024;
        x1 -= 1025;
        lo = hi = ay;
        if (by < lo) lo = by;
        else hi = by;
        if (qy < lo) lo = qy;
        else if (qy > hi) hi = qy;
        let y0 = (lo + 1024.5) | 0,
          y1 = (hi + 1024.5) | 0;
        if (y0 === y1) continue;
        y0 -= 1024;
        y1 -= 1025;
        const ar = (bx - ax) * (qy - ay) - (by - ay) * (qx - ax);
        if (ar === 0) continue;
        const inv = 1 / ar,
          az = Q[a + 2],
          bz = Q[b + 2],
          qz = Q[c + 2];
        if (x0 < 0) x0 = 0;
        if (y0 < 0) y0 = 0;
        if (x1 >= R) x1 = R - 1;
        if (y1 >= R) y1 = R - 1;
        if (x1 < x0 || y1 < y0) continue;
        if (x0 < bx0) bx0 = x0;
        if (x1 > bx1) bx1 = x1;
        if (y0 < by0) by0 = y0;
        if (y1 > by1) by1 = y1;
        const e0x = (by - qy) * inv,
          e0y = (qx - bx) * inv,
          e1x = (qy - ay) * inv,
          e1y = (ax - qx) * inv;
        for (let py = y0; py <= y1; py++) {
          const sy = py + 0.5,
            r0 = e0y * (sy - by),
            r1 = e1y * (sy - qy),
            row = py * R;
          for (let px = x0; px <= x1; px++) {
            const sx = px + 0.5;
            const w0 = e0x * (sx - bx) + r0;
            if (w0 < 0) continue;
            const w1 = e1x * (sx - qx) + r1;
            if (w1 < 0) continue;
            const w2 = 1 - w0 - w1;
            if (w2 < 0) continue;
            const d = w0 * az + w1 * bz + w2 * qz,
              o = row + px;
            if (d > z[o]) {
              z[o] = d;
              id[o] = t;
              if (bary) {
                bary[o * 2] = w0;
                bary[o * 2 + 1] = w1;
              }
            }
          }
        }
      }
      const n0 = ns;
      for (let py = by0; py <= by1; py++)
        for (let o = py * R + bx0, e = py * R + bx1; o <= e; o++) if (id[o] >= 0) this.seen[ns++] = id[o];
      per.push(ns - n0);
      if (this.keep) {
        const off = vi++ * R * R,
          K = this.ic,
          ks = this.ics,
          img = this.img;
        this.keep.set(id, off);
        if (K)
          for (let o = 0; o < R * R; o++) {
            const t = id[o];
            if (t < 0) continue;
            const a = I[t] * ks,
              b = I[t + 1] * ks,
              c = I[t + 2] * ks,
              w0 = bary[o * 2],
              w1 = bary[o * 2 + 1],
              w2 = 1 - w0 - w1;
            for (let k = 0; k < 3; k++) img[(off + o) * 3 + k] = w0 * K[a + k] + w1 * K[b + k] + w2 * K[c + k];
          }
      }
    }
    this.nseen = ns;
    this.per = per;
    this.I = I;
    return this.shade(C, cs, tag, ntag);
  }
  image(P, I, C, cs) {
    const n = this.res * this.res * this.V.length;
    this.keep = new Int32Array(n);
    this.bary = new Float32Array(this.res * this.res * 2);
    this.img = new Float32Array(n * 3);
    this.ic = C;
    this.ics = cs;
    this.measure(P, I, I.length, null, 0, null, 0);
    const o = { id: this.keep, img: this.img };
    this.keep = this.bary = this.img = null;
    return o;
  }
  shade(C, cs, tag, ntag) {
    const I = this.I,
      seen = this.seen,
      cover = this.nseen,
      byTag = tag ? new Float64Array(ntag * 4) : null;
    let r = 0,
      g = 0,
      b = 0;
    for (let i = 0; i < cover; i++) {
      const t = seen[i];
      if (C) {
        const a = I[t] * cs,
          bb = I[t + 1] * cs,
          c = I[t + 2] * cs,
          cr = C[a] + C[bb] + C[c],
          cg = C[a + 1] + C[bb + 1] + C[c + 1],
          cb = C[a + 2] + C[bb + 2] + C[c + 2];
        r += cr;
        g += cg;
        b += cb;
        if (byTag) {
          const q = tag[t / 3] * 4;
          byTag[q] += cr;
          byTag[q + 1] += cg;
          byTag[q + 2] += cb;
          byTag[q + 3]++;
        }
      } else if (byTag) byTag[tag[t / 3] * 4 + 3]++;
    }
    const k = cover ? 1 / (3 * cover) : 0;
    return { cover, col: [r * k, g * k, b * k, 0], per: this.per, byTag };
  }
}

function percentile(a, q) {
  const n = a.length;
  if (!n) return 0;
  let mx = 0;
  for (let i = 0; i < n; i++) if (a[i] > mx) mx = a[i];
  if (!(mx > 0)) return 0;
  const B = 1024,
    h = new Int32Array(B),
    bin = (x) => Math.min(B - 1, (Math.sqrt(x / mx) * B) | 0);
  for (let i = 0; i < n; i++) h[bin(a[i])]++;
  let k = Math.min(n - 1, Math.floor(q * n)),
    b = 0;
  while (k >= h[b]) k -= h[b++];
  const L = [];
  for (let i = 0; i < n; i++) if (bin(a[i]) === b) L.push(a[i]);
  L.sort((x, y) => x - y);
  return L[k];
}

function bulk(a, w, total) {
  const n = a.length;
  if (!n) return 0;
  const e = n > 20 ? percentile(a, 0.95) : percentile(a, 1);
  let over = 0;
  for (let i = 0; i < n; i++) if (a[i] >= e) over += w[i];
  if (over >= 0.01 * total) return e;
  const o = Array.from({ length: n }, (_, i) => i).sort((i, j) => a[j] - a[i] || i - j);
  let acc = 0;
  for (const i of o) {
    acc += w[i];
    if (acc >= 0.01 * total) return a[i];
  }
  return 0;
}

export function measureSteps(chain, opts = {}) {
  const g = chain.geometry,
    P = g.position,
    nv = P.length / 3,
    C = g.color && g.color.length >= nv * 3 ? g.color : null,
    cs = C ? C.length / nv : 0;
  const views = opts.views || [VIEWS[1], VIEWS[2], VIEWS[4]],
    cap = opts.res || 192,
    th = opts.threshold ?? 0.2,
    sp = chain.sphere,
    out = [];
  const lum = (X, i) => 0.2126 * X[i * 3] + 0.7152 * X[i * 3 + 1] + 0.0722 * X[i * 3 + 2];
  for (const px of [].concat(opts.px || [1, 4]))
    for (let l = 1; l < chain.levels.length; l++) {
      const A = chain.levels[l - 1].index,
        B = chain.levels[l].index,
        err = chain.levels[l].error,
        pix = err / px;
      if (!(pix > 0)) continue;
      const full = Math.ceil((2.16 * sp[3]) / pix),
        res = clamp(full, 16, cap) & ~3;
      const wins = [];
      if (full <= cap * 1.5) wins.push([sp[0], sp[1], sp[2], Math.max(sp[3], (res * pix) / 2.16)]);
      else
        for (let i = 0; i < 3; i++) {
          const v = A[Math.floor((A.length / 3) * (0.2 + 0.3 * i)) * 3] * 3;
          wins.push([P[v], P[v + 1], P[v + 2], (res * pix) / 2.16]);
        }
      let na = 0,
        nb = 0,
        uni = 0,
        chg = 0,
        fl = 0,
        cd = 0,
        cn = 0;
      const ca = [0, 0, 0],
        cb = [0, 0, 0];
      wins.forEach((w, wi) => {
        const pr = new Probe(w, res, wins.length > 1 ? [views[wi % views.length]] : views);
        const IA = pr.image(P, A, C, cs),
          IB = pr.image(P, B, C, cs),
          a = IA.id,
          b = IB.id;
        for (let i = 0; i < a.length; i++) {
          const s = a[i],
            t = b[i];
          if (s < 0 && t < 0) continue;
          uni++;
          if (s >= 0) {
            na++;
            for (let k = 0; k < 3; k++) ca[k] += IA.img[i * 3 + k];
          }
          if (t >= 0) {
            nb++;
            for (let k = 0; k < 3; k++) cb[k] += IB.img[i * 3 + k];
          }
          if (s < 0 || t < 0) {
            chg++;
            fl++;
          } else if (C) {
            const x = lum(IA.img, i),
              y = lum(IB.img, i);
            if (Math.abs(x - y) > th * Math.max(x, y, 1e-3)) chg++;
          }
        }
        for (let y = 0; y < res * pr.V.length; y += 4)
          for (let x = 0; x < res; x += 4) {
            let p = 0,
              q = 0;
            for (let j = 0; j < 4; j++)
              for (let i = 0; i < 4; i++) {
                const o = (y + j) * res + x + i;
                if (a[o] >= 0) p++;
                if (b[o] >= 0) q++;
              }
            if (p || q) {
              cd += Math.abs(p - q) / 16;
              cn++;
            }
          }
      });
      let color = 0;
      if (C && na && nb)
        for (let k = 0; k < 3; k++) {
          const d = (cb[k] / nb + 1e-4) / (ca[k] / na + 1e-4) - 1;
          if (Math.abs(d) > Math.abs(color)) color = d;
        }
      out.push({
        level: l,
        error: err,
        px,
        changed: uni ? chg / uni : 0,
        flipped: uni ? fl / uni : 0,
        cover: na ? nb / na - 1 : 0,
        color,
        cell: cn ? cd / cn : 0,
      });
    }
  return out;
}

function planSteps(A, B, n, root, when, area) {
  const units = new Map();
  for (const p of A.span.keys()) {
    const r = root(p);
    let u = units.get(r);
    if (!u) units.set(r, (u = { r, ps: [], w: 0, t: Infinity, s: 0 }));
    u.ps.push(p);
    if (p !== r) {
      u.w += area[p];
      if (when[p] < u.t) u.t = when[p];
    }
  }
  const U = [...units.values()],
    W = [],
    rest = [];
  for (const u of U) {
    if (when[u.r] >= 0) {
      u.w += area[u.r] * 0.5;
      if (when[u.r] < u.t) u.t = when[u.r];
    }
    if (u.t !== Infinity) {
      W.push(u);
      continue;
    }
    const qa = A.span.get(u.r),
      qb = B.span.get(u.r);
    if (qb && (qb[1] - qb[0] < qa[1] - qa[0] || B.moved.has(u.r) || A.moved.has(u.r))) rest.push(u);
  }
  const e0 = A.error > 0 ? A.error : B.error / 2;
  n = Math.min(n, Math.floor(W.length / 2), Math.floor(Math.log(B.error / e0) / Math.log(1.06)));
  if (n < 2) return null;
  const spreadOver = (L, wt) => {
    let t = 0,
      c = 0;
    for (const u of L) t += wt(u);
    for (const u of L) {
      const w = wt(u);
      u.s = Math.min(n - 1, Math.floor(((c + w / 2) / (t || 1)) * n));
      c += w;
    }
  };
  W.sort((a, b) => a.t - b.t || a.r - b.r);
  spreadOver(W, (u) => u.w);
  rest.sort((a, b) => rnd(a.r + 77) - rnd(b.r + 77) || a.r - b.r);
  spreadOver(rest, (u) => area[u.r]);
  const a = [],
    b = [];
  for (const u of U) {
    for (const p of u.ps) {
      const q = A.span.get(p);
      a.push(q[0], q[1], u.s);
    }
    const q = B.span.get(u.r);
    if (q) b.push(q[0], q[1], u.s);
  }
  return { n, a: Uint32Array.from(a), b: Uint32Array.from(b) };
}

function cutSteps(A, B, plan) {
  const { n, a, b } = plan,
    out = [],
    e0 = A.error > 0 ? A.error : B.error / 2;
  for (let s = 0; s < n - 1; s++) {
    let len = 0;
    for (let i = 0; i < a.length; i += 3) if (a[i + 2] > s) len += a[i + 1] - a[i];
    for (let i = 0; i < b.length; i += 3) if (b[i + 2] <= s) len += b[i + 1] - b[i];
    if (len >= (out.length ? out[out.length - 1].index.length : A.index.length) || len <= B.index.length) continue;
    const index = new Uint32Array(len);
    let o = 0;
    for (let i = 0; i < b.length; i += 3)
      if (b[i + 2] <= s) {
        index.set(B.index.subarray(b[i], b[i + 1]), o);
        o += b[i + 1] - b[i];
      }
    for (let i = 0; i < a.length; i += 3)
      if (a[i + 2] > s) {
        index.set(A.index.subarray(a[i], a[i + 1]), o);
        o += a[i + 1] - a[i];
      }
    out.push({ index, error: e0 * Math.pow(B.error / e0, (s + 1) / n), tris: len / 3, step: true });
  }
  return out;
}

export function addSteps(chain) {
  const L = chain.levels,
    out = [L[0]];
  for (let l = 1; l < L.length; l++) {
    const { plan, ...B } = L[l];
    if (plan) {
      for (const s of cutSteps(L[l - 1], B, plan)) {
        if (B.kept !== undefined) s.kept = B.kept;
        out.push(s);
      }
      out.push(B);
    } else out.push(L[l]);
  }
  chain.levels = out;
  return chain;
}

export function foliageChain(g, opts = {}) {
  opts = opts || {};
  const S = prepare(g, opts),
    { P, I, nv, nt, np } = S;
  const sphere = sphereOf(P, I);
  const levels = [{ index: I, error: 0, tris: nt }];
  if (opts.stats) levels[0].kept = np;
  const ratios = (opts.ratios || [0.5, 0.25, 0.12, 0.05]).filter((r) => r > 0 && r < 1);
  if (nt < 4 || !ratios.length) return { geometry: { ...g, index: I }, levels, sphere };
  const H = shapes(S, opts),
    { area, col, kind, C, cs } = H;
  const M = new Simplifier(S, H, opts);
  const R = opts.thin !== false && np > 1 ? thinOrder(S, H, opts) : { n: 0 };
  const maxGrow = opts.maxGrow ?? 3.5,
    maxF = maxGrow * maxGrow;
  const { ctr, axes, ext, asp } = H,
    baseA = area;
  const prox = new Array(np).fill(null);
  const ca = Float64Array.from(area),
    cc = Float64Array.from(H.ctr),
    ccol = Float64Array.from(col),
    gone = new Uint8Array(np),
    cn = new Int32Array(np).fill(1);
  const when = new Int32Array(np).fill(-1);
  let tick = 0,
    moved = 0;
  let ri = 0,
    thinErr = 0,
    kept = np;
  const thins = [],
    thinW = [],
    ribW = [];
  const devs = [],
    ribErr = [];
  const minKept = opts.minPieces ?? 1;
  const totA = [0, 0, 0],
    ownA = [0, 0, 0];
  for (let p = 0; p < np; p++) {
    totA[kind[p]] += area[p];
    ownA[kind[p]] += area[p];
  }
  const heir = new Int32Array(np).fill(-1);
  const root = (p) => {
    while (heir[p] >= 0) p = heir[p];
    return p;
  };
  let capped = false;
  const nextThin = () => {
    while (ri < R.n && kept > minKept) {
      const v = root(R.v[ri]),
        s = root(R.h[ri]),
        k = kind[v];
      if (
        v !== s &&
        totA[k] / Math.max(1e-20, ownA[k] - baseA[v]) <= maxF * 1.3 &&
        (ca[v] + ca[s]) / Math.max(1e-20, baseA[s]) <= maxF * 4
      )
        return R.c[ri];
      if (v !== s) capped = true;
      ri++;
    }
    return Infinity;
  };
  const absorb = (v, s) => {
    heir[v] = s;
    const t = ca[v] + ca[s],
      f = t > 0 ? ca[v] / t : 0;
    for (let k = 0; k < 3; k++) {
      cc[s * 3 + k] += (cc[v * 3 + k] - cc[s * 3 + k]) * f;
      ccol[s * 4 + k] += (ccol[v * 4 + k] - ccol[s * 4 + k]) * f;
    }
    ca[s] = t;
    cn[s] += cn[v];
    gone[v] = 1;
    kept--;
    ownA[kind[v]] -= baseA[v];
    if (kind[v] !== kind[s]) {
      totA[kind[v]] -= ca[v];
      totA[kind[s]] += ca[v];
    }
    when[v] = tick++;
    moved += ca[v];
    drop(v);
  };
  const drop = (p) => {
    if (prox[p]) {
      M.alive -= prox[p].tris;
      prox[p] = null;
    } else M.remove(p);
  };
  const liveT = (p) => (prox[p] ? prox[p].tris : M.live[p]);
  const useR =
    opts.ribbons !== false &&
    !opts.lockBorder &&
    !(opts.poses && opts.poses.length) &&
    !opts.skinned &&
    !g.skin &&
    !g.bind;
  const RK = opts.ribbonError ?? 1.4;
  const events = [],
    evHeap = new Heap(useR ? np : 1);
  if (useR) {
    const E = g.extra && g.extra.length === nv * 4 ? g.extra : null,
      U = g.uv && g.uv.length === nv * 2 ? g.uv : null,
      W = g.wind && g.wind.length === nv * 4 ? g.wind : null;
    const any = opts.ribbons === true;
    for (let p = 0; p < np; p++) {
      const n = S.start[p + 1] - S.start[p];
      if (kind[p] !== 0 || !(area[p] > 0) || n < 8) continue;
      const r0 = H.rep[p],
        id0 = S.id[r0];
      let ok = true;
      if (E && !any) {
        const m = Math.floor(E[r0 * 4] + 0.005),
          y = E[r0 * 4 + 1];
        if (m < 0 || m > 4 || y >= 127.5 || y < -1.5) continue;
      }
      if (W && W[r0 * 4 + 3] >= 7.5) continue;
      for (let j = S.start[p]; ok && j < S.start[p + 1]; j++)
        for (let k = 0; k < 3; k++) {
          const v = I[S.order[j] * 3 + k];
          if (S.id[v] !== id0 || (S.mot[v] >= 0 && S.mot[v] !== S.pmot[p])) {
            ok = false;
            break;
          }
          if (U && !any && (U[v * 2] < -0.05 || U[v * 2] > 1.05 || U[v * 2 + 1] < -0.05 || U[v * 2 + 1] > 1.05)) {
            ok = false;
            break;
          }
        }
      if (!ok) continue;
      const thick = ext[p * 3 + 2] / Math.max(ext[p * 3 + 1], 1e-9);
      const L = [];
      if (n >= 60) L.push([16, thick > 0.15]);
      if (n >= 24) L.push([8, thick > 0.25]);
      if (n >= 10) L.push([4, false]);
      L.push([2, false]);
      const ev = { p, L, at: 0, i: events.length, r: null, T: null, cost: 0, e: 0, sc: 1 };
      events.push(ev);
      evHeap.set(ev.i, (n > 100 ? 0.3 : 0.15) * ext[p * 3 + 1] * RK + 1e-6 * sphere[3]);
    }
  }
  const advance = (ev) => {
    ev.r = null;
    ev.at++;
    ev.sc = 1;
    if (ev.at >= ev.L.length) evHeap.del(ev.i);
    else evHeap.set(ev.i, ev.cost);
  };
  const nextRibbon = (limit) => {
    for (;;) {
      const i = evHeap.top();
      if (i < 0) return Infinity;
      const ev = events[i],
        k = evHeap.k[i],
        p = ev.p;
      if (k >= limit) return Infinity;
      if (gone[p]) {
        evHeap.del(i);
        continue;
      }
      const [bud, fold] = ev.L[ev.at],
        live = liveT(p);
      if (bud > live * 0.65) {
        ev.cost = k;
        advance(ev);
        continue;
      }
      if (!ev.r) {
        if (!ev.T)
          ev.T = profile(
            S,
            H,
            S.order.subarray(S.start[p], S.start[p + 1]),
            [ctr[p * 3], ctr[p * 3 + 1], ctr[p * 3 + 2]],
            Array.from(axes.subarray(p * 9, p * 9 + 9)),
          );
        if (!ev.T) {
          evHeap.del(i);
          continue;
        }
        ev.r = ribbon(S, H, ev.T, bud, fold && Math.abs(ev.T.slope) > 0.15);
        if (!ev.r) {
          evHeap.del(i);
          continue;
        }
        ev.e = Math.max(ev.r.eo, ev.r.ed * 1.8) * RK;
        ev.cost = Math.max(k, ev.e);
        if (ev.cost > k) {
          evHeap.set(i, ev.cost);
          continue;
        }
      }
      if (ev.r.tris > live * 0.75) {
        ev.cost = k;
        advance(ev);
        continue;
      }
      const s = Math.sqrt(Math.min(maxF, ca[p] / area[p]));
      if (s > ev.sc * 1.1) {
        ev.sc = s;
        evHeap.set(i, ev.cost * s);
        continue;
      }
      return k;
    }
  };
  const takeRibbon = () => {
    const ev = events[evHeap.top()],
      r = ev.r,
      p = ev.p;
    if (!ev.donor) {
      const n = S.start[p + 1] - S.start[p],
        m = Math.min(150, n * 3),
        seen = new Set();
      for (let i = 0; i < m; i++) {
        const c = Math.floor((i * n * 3) / m);
        seen.add(I[S.order[S.start[p] + ((c / 3) | 0)] * 3 + (i % 3)]);
      }
      ev.donor = [...seen];
    }
    dress(S, H, r, ev.donor);
    drop(p);
    prox[p] = r;
    M.alive += r.tris;
    M.dA[p] = 0;
    ribErr.push(ev.e);
    ribW.push(ca[p]);
    if (when[p] < 0) moved += ca[p] * 0.5;
    when[p] = tick++;
    advance(ev);
  };
  const fam = new Int32Array(np);
  let nfam = 0;
  {
    const m = new Map();
    for (let p = 0; p < np; p++) {
      const k =
        (kind[p] === 1 ? 100 : 0) +
        (C ? colourBucket(col[p * 4], col[p * 4 + 1], col[p * 4 + 2]) : 0) +
        1000 * (S.cls[H.rep[p]] % 997);
      let f = m.get(k);
      if (f === undefined) m.set(k, (f = nfam++));
      fam[p] = f;
    }
  }
  let probe = null,
    ref = null,
    wide = null;
  const res = opts.probe || (nt > 20000 ? 192 : 160),
    tag0 = new Int32Array(opts.fit !== false ? nt : 0);
  if (opts.fit !== false) {
    probe = new Probe(sphere, res, opts.views);
    for (let t = 0; t < nt; t++) tag0[t] = fam[S.tp[t]];
    ref = probe.measure(P, I, nt * 3, C, cs, tag0, nfam);
    if (ref.cover < 200) probe = null;
  }
  const ch = channels(g, nv);
  let cMax = Infinity;
  if (C) {
    cMax = 1;
    for (let v = 0; v < nv && cMax === 1; v++)
      if (C[v * cs] > 1 || C[v * cs + 1] > 1 || C[v * cs + 2] > 1) cMax = Infinity;
  }
  const out = [];
  let appended = 0,
    prevErr = 0,
    prevTris = nt;
  const remap = new Int32Array(nv).fill(-1);
  const shiftK = opts.shift ?? 0.8,
    local = opts.local ?? 0.7;
  const F = new Float64Array(np),
    grow = new Uint8Array(np),
    X9 = new Float64Array(np * 13),
    tint = new Float64Array(np * 3);
  const steps =
    opts.steps === undefined
      ? opts.gradual === false
        ? 1
        : 3
      : opts.steps === true
        ? 3
        : Math.max(1, Math.min(8, opts.steps | 0));
  let prev = null;
  if (steps > 1) {
    let whole = true;
    for (let p = 0; p < np && whole; p++)
      if (S.order[S.start[p + 1] - 1] - S.order[S.start[p]] !== S.start[p + 1] - S.start[p] - 1) whole = false;
    if (whole) {
      prev = { span: new Map(), error: 0, moved: new Set() };
      for (let p = 0; p < np; p++) prev.span.set(p, [S.order[S.start[p]] * 3, S.order[S.start[p + 1] - 1] * 3 + 3]);
    }
  }
  for (const ratio of ratios) {
    const target = Math.max(2, Math.floor(nt * ratio));
    while (M.alive > target) {
      const c = M.peek(),
        r = nextThin(),
        q = useR ? nextRibbon(Math.min(c, r)) : Infinity;
      if (q < Infinity) {
        takeRibbon();
        continue;
      }
      if (c === Infinity && r === Infinity) break;
      if (c <= r) {
        devs.push(M.step());
        continue;
      }
      const v = root(R.v[ri]),
        s = root(R.h[ri]),
        e = R.e[ri];
      ri++;
      absorb(v, s);
      thins.push(e);
      thinW.push(ca[v]);
      if (baseA[s] > 0 && !prox[s]) M.rescale(s, Math.sqrt(Math.min(maxF, ca[s] / baseA[s])));
    }
    if (M.alive === 0) break;
    if (M.alive > prevTris * (capped ? 0.8 : 0.9)) {
      if (capped) break;
      continue;
    }
    const live = [];
    let m = 0,
      nprox = 0;
    const cap = M.alive * 3 + 64;
    const srcL = new Int32Array(cap),
      ownerL = new Int32Array(cap),
      idx = new Uint32Array(M.alive * 3),
      tag = new Int32Array(M.alive);
    let ni = 0;
    const BP = new Float64Array(cap * 3),
      BC = C ? new Float32Array(cap * cs) : null,
      side = new Map();
    const span = steps > 1 ? new Map() : null;
    for (let p = 0; p < np; p++) {
      if (gone[p]) continue;
      live.push(p);
      const r = prox[p];
      if (span) span.set(p, [ni, ni + liveT(p) * 3]);
      if (r) {
        nprox++;
        side.set(p, m);
        for (let j = 0; j < r.n; j++) {
          const v = r.src[j];
          srcL[m + j] = v;
          ownerL[m + j] = p;
          for (let k = 0; k < 3; k++) BP[(m + j) * 3 + k] = r.pos[j * 3 + k];
          if (C) {
            for (let k = 0; k < 3; k++) BC[(m + j) * cs + k] = r.col[j * 3 + k];
            if (cs === 4) BC[(m + j) * 4 + 3] = C[v * 4 + 3];
          }
        }
        for (let j = 0; j < r.idx.length; j++) {
          if (j % 3 === 0) tag[ni / 3] = fam[p];
          idx[ni++] = m + r.idx[j];
        }
        m += r.n;
        continue;
      }
      for (let t = S.start[p]; t < S.start[p + 1]; t++) {
        if (M.dead[t]) continue;
        tag[ni / 3] = fam[p];
        for (let k = 0; k < 3; k++) {
          const v = M.A[t * 3 + k];
          if (remap[v] < 0) {
            remap[v] = m;
            srcL[m] = v;
            ownerL[m] = p;
            BP[m * 3] = P[v * 3];
            BP[m * 3 + 1] = P[v * 3 + 1];
            BP[m * 3 + 2] = P[v * 3 + 2];
            if (C) for (let q = 0; q < cs; q++) BC[m * cs + q] = C[v * cs + q];
            m++;
          }
          idx[ni++] = remap[v];
        }
      }
    }
    for (let i = 0; i < m; i++) remap[srcL[i]] = -1;
    const LP = new Float32Array(m * 3),
      LC = C ? new Float32Array(m * cs) : null;
    const curA = (p) => Math.max(baseA[p] * 0.5, baseA[p] + M.dA[p]);
    const exT = [0, 0, 0],
      exO = [0, 0, 0],
      lost = [0, 0, 0];
    let any = false;
    for (const p of live) {
      const k = kind[p];
      F[p] = 1;
      grow[p] = 0;
      if (ca[p] > baseA[p] * 1.0001 && baseA[p] > 0) {
        grow[p] = 1;
        any = true;
        exT[k] += ca[p];
        exO[k] += baseA[p];
      } else {
        lost[k] += baseA[p] - curA(p);
        if (prox[p]) grow[p] = 2;
      }
    }
    if (any) {
      for (const p of live)
        if (grow[p] === 1) {
          const k = kind[p],
            gl = exT[k] / exO[k],
            lo = ca[p] / baseA[p];
          F[p] = (clamp(Math.exp(local * Math.log(lo) + (1 - local) * Math.log(gl)), 1, maxF) * baseA[p]) / curA(p);
        }
      for (let it = 0; it < 3; it++) {
        const got = [0, 0, 0];
        for (const p of live) if (grow[p] === 1) got[kind[p]] += F[p] * curA(p);
        for (const p of live)
          if (grow[p] === 1) {
            const k = kind[p];
            F[p] = clamp((F[p] * (exT[k] + lost[k])) / got[k], 0.8, maxF * 1.2);
          }
      }
    }
    let resp = 0,
      tot = 0;
    for (const p of live) {
      tot += ca[p];
      if (grow[p]) resp += ca[p];
    }
    let all = false;
    const enlist = (need, f) => {
      all = true;
      const cand = live.filter((p) => !grow[p] && area[p] > 0),
        val = (p) => (area[p] / (M.live[p] + 2)) * (0.5 + Math.min(2, (Math.abs(M.dA[p]) / area[p]) * 10));
      cand.sort((a, b) => val(b) - val(a) || a - b);
      for (const p of cand) {
        if (resp >= need) break;
        grow[p] = 3;
        resp += ca[p];
        F[p] = f(p);
      }
    };
    const place = (gain) => {
      for (const p of live) {
        const on = grow[p],
          o = p * 13;
        if (!on) {
          X9[o + 12] = 0;
          continue;
        }
        const f = clamp(F[p] * gain, 0.7, maxF * 1.6);
        const e0 = ext[p * 3],
          as = asp[p];
        const k = kind[p] === 1 ? 0 : kind[p] === 2 ? 0.5 : 0.5 - 0.3 * clamp((as - 2.5) / 6, 0, 1);
        const s0 = Math.pow(f, k),
          s1 = f / s0,
          s2 = kind[p] === 0 ? 1 + 0.5 * (Math.sqrt(f) - 1) : s1;
        const A = p * 9;
        for (let i = 0; i < 3; i++)
          for (let j = 0; j < 3; j++)
            X9[o + i * 3 + j] =
              s0 * axes[A + i] * axes[A + j] +
              s1 * axes[A + 3 + i] * axes[A + 3 + j] +
              s2 * axes[A + 6 + i] * axes[A + 6 + j];
        const dx = cc[p * 3] - ctr[p * 3],
          dy = cc[p * 3 + 1] - ctr[p * 3 + 1],
          dz = cc[p * 3 + 2] - ctr[p * 3 + 2];
        const dl = Math.sqrt(dx * dx + dy * dy + dz * dz),
          lim = Math.max(e0, Math.sqrt(ca[p] / Math.PI)),
          sk = (kind[p] === 1 ? 0 : shiftK) * (dl > lim ? lim / dl : 1);
        X9[o + 9] = ctr[p * 3] + dx * sk;
        X9[o + 10] = ctr[p * 3 + 1] + dy * sk;
        X9[o + 11] = ctr[p * 3 + 2] + dz * sk;
        X9[o + 12] = f;
      }
      for (let i = 0; i < m; i++) {
        const v = i * 3,
          p = ownerL[i],
          o = p * 13;
        if (!X9[o + 12]) {
          LP[v] = BP[v];
          LP[v + 1] = BP[v + 1];
          LP[v + 2] = BP[v + 2];
          continue;
        }
        const x = BP[v] - ctr[p * 3],
          y = BP[v + 1] - ctr[p * 3 + 1],
          z = BP[v + 2] - ctr[p * 3 + 2];
        LP[i * 3] = X9[o + 9] + X9[o] * x + X9[o + 1] * y + X9[o + 2] * z;
        LP[i * 3 + 1] = X9[o + 10] + X9[o + 3] * x + X9[o + 4] * y + X9[o + 5] * z;
        LP[i * 3 + 2] = X9[o + 11] + X9[o + 6] * x + X9[o + 7] * y + X9[o + 8] * z;
      }
    };
    const doTint = !!C && opts.tint !== false;
    for (const p of live) {
      tint[p * 3] = tint[p * 3 + 1] = tint[p * 3 + 2] = 1;
    }
    const own = new Float64Array(doTint ? np * 4 : 0);
    if (doTint) {
      for (let i = 0; i < ni; i += 3) {
        const a = idx[i],
          b = idx[i + 1],
          c = idx[i + 2],
          p = ownerL[a],
          P = BP,
          C = BC;
        const ux = P[b * 3] - P[a * 3],
          uy = P[b * 3 + 1] - P[a * 3 + 1],
          uz = P[b * 3 + 2] - P[a * 3 + 2],
          vx = P[c * 3] - P[a * 3],
          vy = P[c * 3 + 1] - P[a * 3 + 1],
          vz = P[c * 3 + 2] - P[a * 3 + 2];
        const fx = uy * vz - uz * vy,
          fy = uz * vx - ux * vz,
          fz = ux * vy - uy * vx,
          w = Math.sqrt(fx * fx + fy * fy + fz * fz) / 6,
          o = p * 4;
        own[o] += (w * (C[a * cs] + C[b * cs] + C[c * cs])) / 3;
        own[o + 1] += (w * (C[a * cs + 1] + C[b * cs + 1] + C[c * cs + 1])) / 3;
        own[o + 2] += (w * (C[a * cs + 2] + C[b * cs + 2] + C[c * cs + 2])) / 3;
        own[o + 3] += w;
      }
      for (const p of live) {
        const w = own[p * 4 + 3];
        if (!(w > 0)) continue;
        for (let k = 0; k < 3; k++)
          tint[p * 3 + k] = clamp((ccol[p * 4 + k] + 0.002) / (own[p * 4 + k] / w + 0.002), 0.6, 1.6);
      }
    }
    const fg = new Float64Array(nfam * 3).fill(1);
    const paint = () => {
      if (!C) return;
      for (let i = 0; i < m; i++) {
        const v = i * cs,
          p = ownerL[i],
          on = doTint && grow[p],
          f = fam[p] * 3;
        for (let k = 0; k < 3; k++)
          LC[v + k] = on ? Math.min(cMax, BC[v + k] * tint[p * 3 + k] * fg[f + k]) : BC[v + k];
        if (cs === 4) LC[v + 3] = BC[v + 3];
      }
    };
    let gain = 1,
      fit = null;
    if (probe && !wide && !opts.views && M.alive <= 0.15 * nt && M.alive < 60000) {
      wide = probe = new Probe(sphere, Math.min(res, 160), MORE);
      ref = probe.measure(P, I, nt * 3, C, cs, tag0, nfam);
    }
    const measure = () => probe.measure(LP, idx, ni, LC, cs, tag, nfam);
    place(1);
    paint();
    let quiet = !any && !nprox && Math.abs(lost[0] + lost[1] + lost[2]) < 0.008 * tot;
    if (quiet && doTint) {
      const d = [0, 0, 0],
        s0 = [0, 0, 0];
      for (const p of live) {
        const w = own[p * 4 + 3];
        if (!(w > 0)) continue;
        for (let k = 0; k < 3; k++) {
          d[k] += (own[p * 4 + k] / w) * area[p];
          s0[k] += col[p * 4 + k] * area[p];
        }
      }
      for (let k = 0; k < 3; k++) if (Math.abs(d[k] - s0[k]) > 0.008 * s0[k] + 1e-12) quiet = false;
    }
    if (probe && !quiet) {
      let r = measure();
      const off = () => Math.abs(r.cover / ref.cover - 1);
      any = any || nprox > 0;
      if (resp < 0.3 * tot && off() > 0.015) {
        enlist(Math.min(tot, Math.max(0.3, off() * 8) * tot), (p) => area[p] / curA(p));
        place(1);
        paint();
        r = measure();
      }
      if ((any || all) && off() > 0.01) {
        const share = clamp(resp / tot, 0.2, 1),
          lo = any ? 0.6 : 0.8,
          hi = any ? 2.5 : 1.3;
        let g0 = 1,
          c0 = r.cover,
          slope = 0.8 * share;
        for (let it = 0; it < 3 && off() > 0.01; it++) {
          const g1 = clamp(g0 * Math.pow(ref.cover / Math.max(1, c0), 1 / slope), lo, hi);
          if (Math.abs(g1 - g0) < 1e-4) break;
          place(g1);
          const r1 = measure();
          const sl = Math.log(Math.max(1, r1.cover) / Math.max(1, c0)) / Math.log(g1 / g0);
          slope = clamp(sl > 0.05 ? sl : slope * 0.7, 0.15, 1.3);
          if (Math.abs(r1.cover - ref.cover) < Math.abs(r.cover - ref.cover)) {
            r = r1;
            gain = g1;
          }
          g0 = g1;
          c0 = r1.cover;
        }
        if (g0 !== gain) {
          place(gain);
          if (doTint) r = measure();
        }
      }
      if (doTint) {
        const drift = () => Math.max(...[0, 1, 2].map((k) => Math.abs((ref.col[k] + 1e-4) / (r.col[k] + 1e-4) - 1)));
        if (drift() > 0.02 && resp < 0.6 * tot) {
          enlist(Math.min(0.8, Math.max(0.4, drift() * 12)) * tot, () => 1 / gain);
          place(gain);
          paint();
          r = probe.shade(LC, cs, tag, nfam);
        }
        if ((any || all) && drift() > 0.004) {
          const fResp = new Float64Array(nfam),
            fTot = new Float64Array(nfam);
          for (const p of live) {
            fTot[fam[p]] += ca[p];
            if (grow[p]) fResp[fam[p]] += ca[p];
          }
          for (let it = 0; it < 2; it++) {
            const est = [0, 0, 0];
            for (let f = 0; f < nfam; f++) {
              const q = f * 4,
                n0 = ref.byTag[q + 3],
                n1 = r.byTag[q + 3];
              if (!n1) continue;
              const sh = fTot[f] > 0 ? fResp[f] / fTot[f] : 0;
              for (let k = 0; k < 3; k++) {
                let w = 1;
                if (it === 0 && n0 > 150 && n1 > 150 && sh > 0.2) {
                  const want = (ref.byTag[q + k] / n0 + 3e-4) / (r.byTag[q + k] / n1 + 3e-4);
                  const conf = Math.min(1, Math.min(n0, n1) / 1500);
                  w = clamp(1 + (conf * (want - 1)) / sh, 0.8 / fg[f * 3 + k], 1.25 / fg[f * 3 + k]);
                  fg[f * 3 + k] *= w;
                }
                est[k] += r.byTag[q + k] * (1 + (w - 1) * sh);
              }
            }
            const shAll = clamp(resp / tot, 0.3, 1);
            for (let k = 0; k < 3; k++) {
              const want = (ref.col[k] + 1e-4) / (est[k] / (3 * r.cover) + 1e-4),
                w = 1 + (want - 1) / shAll;
              for (let f = 0; f < nfam; f++) fg[f * 3 + k] = clamp(fg[f * 3 + k] * w, 0.7, 1.4);
              r.col[k] = (est[k] / (3 * r.cover)) * (1 + (clamp(w, 0.7, 1.4) - 1) * shAll);
            }
            paint();
            r = probe.shade(LC, cs, tag, nfam);
            if (nfam === 1) break;
            if (drift() < 0.006) break;
          }
        }
      }
      fit = { cover: r.cover / ref.cover, color: C ? [0, 1, 2].map((k) => r.col[k] / (ref.col[k] || 1)) : [1, 1, 1] };
    }
    const geo = percentile(devs, 0.98);
    thinErr = bulk(thins, thinW, M.totA);
    const rib = bulk(ribErr, ribW, M.totA);
    let err = Math.max(geo, thinErr, rib, prevErr);
    if (!(err > prevErr)) err = prevErr > 0 ? prevErr * 1.05 : sphere[3] * 1e-4;
    prevErr = err;
    prevTris = M.alive;
    const index = new Uint32Array(ni),
      base = nv + appended,
      slot = new Int32Array(m);
    let na = 0;
    for (let i = 0; i < m; i++) {
      const p = ownerL[i];
      slot[i] = grow[p] && X9[p * 13 + 12] ? base + na++ : srcL[i];
    }
    for (let i = 0; i < ni; i++) index[i] = slot[idx[i]];
    if (na) {
      const a = {
        src: new Int32Array(na),
        pos: new Float32Array(na * 3),
        col: C ? new Float32Array(na * cs) : null,
        uv: null,
      };
      if (nprox && g.uv && g.uv.length === nv * 2) a.uv = new Float32Array(na * 2);
      for (let i = 0, j = 0; i < m; i++)
        if (slot[i] >= base) {
          a.src[j] = srcL[i];
          for (let k = 0; k < 3; k++) a.pos[j * 3 + k] = LP[i * 3 + k];
          if (C) for (let k = 0; k < cs; k++) a.col[j * cs + k] = LC[i * cs + k];
          if (nprox) {
            const r = prox[ownerL[i]],
              q = r ? i - side.get(ownerL[i]) : 0,
              v = srcL[i];
            if (a.uv) for (let k = 0; k < 2; k++) a.uv[j * 2 + k] = r ? r.uv[q * 2 + k] : g.uv[v * 2 + k];
          }
          j++;
        }
      out.push(a);
      appended += na;
    }
    const L = { index, error: err, tris: ni / 3 };
    if (opts.stats) {
      L.kept = kept;
      L.fit = fit;
      L.geo = geo;
      L.thin = thinErr;
      L.proxies = nprox;
      L.rib = rib;
    }
    if (span) {
      const cur = { span, error: err, moved: new Set(live.filter((p) => grow[p])) };
      const share = moved / M.totA,
        ns = share > 0.25 ? steps : share > 0.1 ? Math.min(steps, 2) : 1;
      const plan = prev && ns > 1 ? planSteps(prev, cur, ns, root, when, area) : null;
      if (plan) L.plan = plan;
      prev = cur;
      when.fill(-1);
      moved = 0;
    }
    levels.push(L);
    if (capped && M.alive > target * 1.1) break;
  }
  const geometry = { ...g, index: I };
  if (appended)
    for (const { key, data, size } of ch) {
      const d = new data.constructor((nv + appended) * size);
      d.set(data);
      let o = nv;
      for (const a of out) {
        if (key === 'position') d.set(a.pos, o * 3);
        else if (key === 'color' && a.col) d.set(a.col, o * size);
        else if (key === 'uv' && a.uv) d.set(a.uv, o * 2);
        else
          for (let j = 0; j < a.src.length; j++) {
            const s = a.src[j] * size,
              t = (o + j) * size;
            for (let k = 0; k < size; k++) d[t + k] = data[s + k];
          }
        o += a.src.length;
      }
      geometry[key] = d;
    }
  if (appended) {
    let r2 = sphere[3] ** 2;
    const Q = geometry.position;
    for (let v = nv; v < nv + appended; v++) {
      const d = (Q[v * 3] - sphere[0]) ** 2 + (Q[v * 3 + 1] - sphere[1]) ** 2 + (Q[v * 3 + 2] - sphere[2]) ** 2;
      if (d > r2) r2 = d;
    }
    sphere[3] = Math.sqrt(r2);
  }
  const chain = { geometry, levels, sphere };
  if (steps > 1 && !opts.deferSteps) addSteps(chain);
  if (opts.measure) chain.steps = measureSteps(chain, opts.measure === true ? {} : opts.measure);
  return chain;
}
