import { INF, hash01, readMesh, weld, partition, sphereOf, enclose, closest, BARY } from './geom.js';
import { Store, Simplifier } from './simplify.js';
import { prepareAggregateLean as prepareAggregate } from './aggregate.js';

export const DAG = {
  cluster: 128,
  group: 8,
  aggGroup: 4,
  ratio: 0.5,
  maxLevels: 16,
  maxErr: Infinity,
  minTris: 16,
  stall: 0.85,
  samples: 48,
  near: 0,
  morph: false,
  morphOnto: true,
  floor: 0,
  spacing: 1,
  stagger: 0,
};

const GS = { n: 0, e: 0, l: 0 };
function growI(a, n, keep) {
  const b = new Int32Array(n);
  if (keep) b.set(a);
  return b;
}
function groupScratch(n) {
  if (n > GS.n) {
    const c = (GS.n = Math.max(n, GS.n * 2, 256));
    GS.head = new Int32Array(c);
    GS.tail = new Int32Array(c);
    GS.deg = new Int32Array(c);
    GS.C = new Float64Array(c * 3);
    GS.gc = new Int32Array(c * 3);
    GS.gnext = new Int32Array(c);
    GS.ghead = new Int32Array(c);
    GS.gtail = new Int32Array(c);
    GS.gkey = new Float64Array(c);
    let h = 512;
    while (h < c * 2) h *= 2;
    GS.gtab = new Int32Array(h);
    GS.grp = new Int32Array(c);
    GS.seeds = new Int32Array(c);
    GS.slot = new Int32Array(c).fill(-1);
    GS.ck = new Int32Array(c + 1);
    GS.cw = new Float64Array(c + 1);
    GS.where = new Int32Array(c);
    GS.gOf = new Int32Array(c);
    GS.sk = new Int32Array(c);
    GS.sw = new Float64Array(c);
    GS.sslot = new Int32Array(c).fill(-1);
  }
  if (!GS.e) edgeGrow(1024, false);
  return GS;
}
function edgeGrow(n, keep) {
  GS.e = n;
  GS.eto = growI(GS.eto, n, keep);
  GS.enx = growI(GS.enx, n, keep);
  const w = new Float64Array(n);
  if (keep) w.set(GS.ew);
  GS.ew = w;
}
const ND = new Float64Array(6),
  NJ = new Int32Array(6),
  TT = new Int32Array(6);

function groupClusters(S, cl, size, owner, level, useTopo) {
  const n = cl.length;
  if (n <= size) return [cl.map((_, i) => i)];
  const gs = groupScratch(n);
  const {
    head,
    tail,
    deg,
    C,
    gc,
    gnext,
    ghead,
    gtail,
    gkey,
    gtab,
    grp,
    seeds,
    slot,
    ck,
    cw,
    where,
    gOf,
    sk,
    sw,
    sslot,
  } = gs;
  head.fill(-1, 0, n);
  deg.fill(0, 0, n);
  let eto = gs.eto,
    enx = gs.enx,
    ew = gs.ew,
    ne = 0;
  const add1 = (a, b, w) => {
    for (let e = head[a]; e >= 0; e = enx[e])
      if (eto[e] === b) {
        ew[e] = (ew[e] || 0) + w;
        return;
      }
    if (ne === gs.e) {
      edgeGrow(ne * 2, true);
      eto = gs.eto;
      enx = gs.enx;
      ew = gs.ew;
    }
    eto[ne] = b;
    ew[ne] = 0 + w;
    enx[ne] = -1;
    if (head[a] < 0) head[a] = ne;
    else enx[tail[a]] = ne;
    tail[a] = ne++;
    deg[a]++;
  };
  const has = (a, b) => {
    for (let e = head[a]; e >= 0; e = enx[e]) if (eto[e] === b) return true;
    return false;
  };
  if (useTopo) {
    let tot = 0;
    for (let i = 0; i < n; i++) tot += cl[i].idx.length;
    if (tot > gs.l) {
      gs.l = Math.max(tot, gs.l * 2);
      gs.nx = new Int32Array(gs.l);
      gs.who = new Int32Array(gs.l);
    }
    const oh = owner,
      nx = gs.nx,
      who = gs.who,
      wid = S.wid;
    let nl = 0;
    for (let i = 0; i < n; i++) {
      const I = cl[i].idx;
      for (let j = 0; j < I.length; j++) {
        const g = wid[I[j]],
          h = oh[g];
        if (h >= 0 && who[h] === i) continue;
        who[nl] = i;
        nx[nl] = h;
        oh[g] = nl++;
      }
    }
    for (let i = 0; i < n; i++) {
      const I = cl[i].idx;
      for (let j = 0; j < I.length; j++) {
        const g = wid[I[j]],
          h = oh[g];
        if (h < 0) continue;
        oh[g] = -1;
        if (nx[h] < 0) continue;
        let tl = 0;
        for (let q = h; q >= 0 && tl < 6; q = nx[q]) TT[tl++] = who[q];
        for (let a = 0; a < tl; a++)
          for (let b = a + 1; b < tl; b++)
            if (TT[a] !== TT[b]) {
              add1(TT[a], TT[b], 1);
              add1(TT[b], TT[a], 1);
            }
      }
    }
  }
  let rad = 0;
  for (let i = 0; i < n; i++) {
    const bx = cl[i].box;
    C[i * 3] = bx[0];
    C[i * 3 + 1] = bx[1];
    C[i * 3 + 2] = bx[2];
    rad += bx[3];
    gOf[i] = cl[i].g;
  }
  rad = rad / n || 1;
  let any = !useTopo;
  if (useTopo)
    for (let i = 0; i < n; i++)
      if (deg[i] < 3) {
        any = true;
        break;
      }
  if (any) {
    const cell = rad * 2.5;
    let hs = 64;
    while (hs < n * 2) hs *= 2;
    const hm = hs - 1;
    gtab.fill(-1, 0, hs);
    const hash = (k) => {
      const lo = k | 0,
        hi = (k / 4294967296) | 0;
      let h = Math.imul(lo ^ Math.imul(hi, 0x9e3779b1), 0x85ebca6b);
      h ^= h >>> 13;
      return h & hm;
    };
    let ncell = 0;
    for (let i = 0; i < n; i++) {
      const x = Math.floor(C[i * 3] / cell),
        y = Math.floor(C[i * 3 + 1] / cell),
        z = Math.floor(C[i * 3 + 2] / cell);
      gc[i * 3] = x;
      gc[i * 3 + 1] = y;
      gc[i * 3 + 2] = z;
      const k = (x + 4096) * 67108864 + (y + 4096) * 8192 + (z + 4096);
      let h = hash(k),
        c;
      for (;;) {
        c = gtab[h];
        if (c < 0) {
          c = gtab[h] = ncell++;
          gkey[c] = k;
          ghead[c] = i;
          break;
        }
        if (gkey[c] === k) {
          gnext[gtail[c]] = i;
          break;
        }
        h = (h + 1) & hm;
      }
      gtail[c] = i;
      gnext[i] = -1;
    }
    const wk = useTopo ? 0.5 : 4;
    for (let i = 0; i < n; i++) {
      if (useTopo && deg[i] >= 3) continue;
      const x = C[i * 3],
        y = C[i * 3 + 1],
        z = C[i * 3 + 2],
        gx = gc[i * 3],
        gy = gc[i * 3 + 1],
        gz = gc[i * 3 + 2];
      let nn = 0,
        lim = Infinity;
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const k = (gx + dx + 4096) * 67108864 + (gy + dy + 4096) * 8192 + (gz + dz + 4096);
            let h = hash(k),
              c;
            while ((c = gtab[h]) >= 0 && gkey[c] !== k) h = (h + 1) & hm;
            if (c < 0) continue;
            for (let j = ghead[c], q = 0; j >= 0 && q < 64; j = gnext[j], q++) {
              if (j === i) continue;
              const ex = x - C[j * 3],
                ey = y - C[j * 3 + 1],
                ez = z - C[j * 3 + 2];
              if (ex * ex + ey * ey + ez * ez > lim) continue;
              const d = Math.hypot(ex, ey, ez);
              if (nn === 6 && !(d < ND[5] || (d === ND[5] && j < NJ[5]))) continue;
              let p = nn < 6 ? nn++ : 5;
              while (p > 0 && (d < ND[p - 1] || (d === ND[p - 1] && j < NJ[p - 1]))) {
                ND[p] = ND[p - 1];
                NJ[p] = NJ[p - 1];
                p--;
              }
              ND[p] = d;
              NJ[p] = j;
              if (nn === 6) lim = ND[5] * ND[5] * 1.000001 + 1e-300;
            }
          }
      for (let q = 0; q < nn; q++) {
        const j = NJ[q];
        if (!has(i, j)) {
          const w = wk / (1 + ND[q] / rad);
          add1(i, j, w);
          add1(j, i, w);
        }
      }
    }
  }
  if (useTopo && level > 0)
    for (let i = 0; i < n; i++) {
      const g = gOf[i];
      if (g >= 0) for (let e = head[i]; e >= 0; e = enx[e]) if (gOf[eto[e]] === g) ew[e] = ew[e] * 0.6;
    }
  const { order } = partition(C.subarray(0, n * 3), n, 1, null, level * 0.9);
  grp.fill(-1, 0, n);
  const groups = [];
  {
    let a = 0,
      b = 0,
      s = 0;
    const sh = -n * 0.5;
    for (;;) {
      while (a < n && deg[order[a]] > 2) a++;
      while (b < n && deg[order[b]] <= 2) b++;
      if (a >= n && b >= n) break;
      if (b >= n || (a < n && (a + sh < b || (a + sh === b && a < b)))) seeds[s++] = order[a++];
      else seeds[s++] = order[b++];
    }
  }
  let nc = 0,
    live = 0;
  const ir2 = (0.15 * 0.999999) / (rad * rad);
  const grow = (c) => {
    for (let e = head[c]; e >= 0; e = enx[e]) {
      const k = eto[e];
      if (grp[k] >= 0) continue;
      let q = slot[k];
      if (q < 0) {
        q = slot[k] = nc++;
        ck[q] = k;
        cw[q] = 0 + ew[e];
        live++;
      } else cw[q] = (cw[q] || 0) + ew[e];
    }
  };
  for (let si = 0; si < n; si++) {
    const s = seeds[si];
    if (grp[s] >= 0) continue;
    const g = [s],
      gi = groups.length;
    grp[s] = gi;
    nc = 0;
    live = 0;
    let cx = C[s * 3],
      cy = C[s * 3 + 1],
      cz = C[s * 3 + 2];
    grow(s);
    while (g.length < size && live) {
      let best = -1,
        bq = -1,
        bw = -1,
        cut = 0;
      const gl = g.length,
        mx = cx / gl,
        my = cy / gl,
        mz = cz / gl;
      for (let q = 0; q < nc; q++) {
        const k = ck[q];
        if (k < 0) continue;
        const w = cw[q],
          ex = C[k * 3] - mx,
          ey = C[k * 3 + 1] - my,
          ez = C[k * 3 + 2] - mz;
        if (best >= 0 && w >= 0 && bw > 0) {
          const d2 = (ex * ex + ey * ey + ez * ez) * ir2;
          if (w < cut * (1 + d2)) continue;
        }
        const d = Math.hypot(ex, ey, ez) / rad;
        const sc = w / (1 + 0.15 * d * d);
        if (sc > bw) {
          bw = sc;
          best = k;
          bq = q;
          cut = bw * 0.999999;
        }
      }
      if (bq >= 0) {
        ck[bq] = -1;
        slot[best] = -1;
        live--;
      }
      grp[best] = gi;
      g.push(best);
      cx += C[best * 3];
      cy += C[best * 3 + 1];
      cz += C[best * 3 + 2];
      grow(best);
    }
    for (let q = 0; q < nc; q++) if (ck[q] >= 0) slot[ck[q]] = -1;
    groups.push(g);
  }
  const out = [],
    loose = [],
    half = Math.ceil(size / 2);
  for (const g of groups) (g.length >= half ? out : loose).push(g);
  where.fill(-1, 0, n);
  for (let i = 0; i < out.length; i++) for (const c of out[i]) where[c] = i;
  const rest = [];
  for (const g of loose) {
    let ns = 0;
    for (const c of g)
      for (let e = head[c]; e >= 0; e = enx[e]) {
        const w = where[eto[e]];
        if (w < 0) continue;
        let q = sslot[w];
        if (q < 0) {
          q = sslot[w] = ns++;
          sk[q] = w;
          sw[q] = 0 + ew[e];
        } else sw[q] = (sw[q] || 0) + ew[e];
      }
    let best = -1,
      bw = 0;
    for (let q = 0; q < ns; q++) {
      const k = sk[q],
        w = sw[q];
      sslot[k] = -1;
      if (out[k].length + g.length <= size * 1.5 && w > bw) {
        bw = w;
        best = k;
      }
    }
    if (best >= 0) {
      for (const c of g) {
        out[best].push(c);
        where[c] = best;
      }
    } else for (const c of g) rest.push(c);
  }
  if (rest.length) {
    const R = new Float64Array(rest.length * 3);
    for (let i = 0; i < rest.length; i++) {
      const c = rest[i] * 3;
      R[i * 3] = C[c];
      R[i * 3 + 1] = C[c + 1];
      R[i * 3 + 2] = C[c + 2];
    }
    const p = partition(R, rest.length, size);
    for (let i = 0; i + 1 < p.cuts.length; i++) {
      const g = [];
      for (let j = p.cuts[i]; j < p.cuts[i + 1]; j++) g.push(rest[p.order[j]]);
      out.push(g);
    }
  }
  return out;
}

function thin(arr, k, salt = 0) {
  if (arr.length <= k) return arr instanceof Uint32Array ? arr.slice() : Uint32Array.from(arr);
  const out = new Uint32Array(k),
    st = arr.length / k;
  for (let i = 0; i < k; i++) out[i] = arr[Math.min(arr.length - 1, Math.floor((i + ((i * 7 + salt) % 5) / 5) * st))];
  return out;
}

function adapt(ext, S) {
  return {
    n: ext.n,
    info: ext.info,
    tris: ext.tris,
    reduce(ids, target, prevErr) {
      const r = ext.reduce(ids, target, prevErr);
      if (!r) return null;
      const I = r.indices || r.i;
      if (!I || !I.length) return null;
      const cnt = r.positions.length / 3,
        map = new Uint32Array(cnt),
        na = S.na;
      let fallback = -1;
      for (let i = 0; i < cnt; i++) {
        if (r.reuse && r.reuse[i] >= 0) {
          map[i] = r.reuse[i];
          continue;
        }
        let f = r.from ? r.from[i] : -1;
        if (f < 0) {
          if (fallback < 0) fallback = 0;
          f = fallback;
        }
        const v = S.add(f);
        map[i] = v;
        S.X[v * 3] = r.positions[i * 3];
        S.X[v * 3 + 1] = r.positions[i * 3 + 1];
        S.X[v * 3 + 2] = r.positions[i * 3 + 2];
        if (S.N && r.normals) {
          S.N[v * 3] = r.normals[i * 3];
          S.N[v * 3 + 1] = r.normals[i * 3 + 1];
          S.N[v * 3 + 2] = r.normals[i * 3 + 2];
        }
        if (na && r.attrs) for (let k = 0; k < na; k++) S.A[v * na + k] = r.attrs[i * na + k];
        if (r.tag) r.tag(v, i);
      }
      const idx = new Uint32Array(I.length);
      for (let i = 0; i < I.length; i++) idx[i] = map[I[i]];
      return { indices: idx, src: r.src, part: r.part, err: r.err, tol: r.tol ?? prevErr };
    },
  };
}

function countBad(X, I, nt) {
  let bad = 0;
  for (let t = 0; t < nt * 3; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    if (
      !Number.isFinite(X[a] + X[a + 1] + X[a + 2]) ||
      !Number.isFinite(X[b] + X[b + 1] + X[b + 2]) ||
      !Number.isFinite(X[c] + X[c + 1] + X[c + 2])
    )
      bad++;
  }
  return bad;
}

function leaf(all, idx, src, box) {
  const c = {
    idx,
    src,
    box,
    own: box,
    err: 0,
    par: box,
    perr: INF,
    level: 0,
    g: -1,
    pg: -1,
    ids: null,
    tol: 0,
    agg: false,
    smp: null,
    home: null,
  };
  all.push(c);
  return c;
}
function make(all, r, idx, src, box) {
  const c = {
    idx,
    src,
    box,
    own: r.sp,
    err: r.err,
    par: r.sp,
    perr: INF,
    level: r.level,
    g: r.g,
    pg: -1,
    ids: null,
    tol: 0,
    agg: false,
    smp: null,
    home: null,
  };
  all.push(c);
  return c;
}
function sum(cur) {
  let a = 0;
  for (let i = 0; i < cur.length; i++) a += cur[i].src.length;
  return a;
}
function splitPieces(info, cluster, ids, cnt, tilt = 0) {
  const n = ids.length;
  if (!n) return [];
  const C = new Float64Array(n * 3),
    Wt = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = ids[i] * 8;
    C[i * 3] = info[p];
    C[i * 3 + 1] = info[p + 1];
    C[i * 3 + 2] = info[p + 2];
    Wt[i] = cnt(ids[i], i);
  }
  const { order, cuts } = partition(C, n, cluster, Wt, tilt),
    out = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const l = [];
    for (let j = cuts[i]; j < cuts[i + 1]; j++) l.push(ids[order[j]]);
    out.push(l);
  }
  return out;
}
function aggMorph(MB, S, rec, kids, agg, owner, state, T) {
  morphBegin(MB, S.n);
  rec.m0 = MB.n;
  const seen = MB.seen,
    gen = MB.gen;
  for (const c of kids) {
    const ci = c.idx,
      cs = c.src;
    for (let t = 0; t < cs.length; t++)
      for (let e = 0; e < 3; e++) {
        const v = ci[t * 3 + e];
        if (seen[v] === gen) continue;
        seen[v] = gen;
        agg.morph(owner[cs[t]], v, state, T);
        morphAdd(MB, v, T.x, T.y, T.z, T.a, T.b, T.c, T.u, T.v);
      }
  }
  rec.mn = MB.n - rec.m0;
}
function aggParts(S, r, rn, RI, RS, bslot, info, ids, cluster, L, rec, all, next) {
  const keys = [],
    bc = [],
    RP = r.part;
  for (let t = 0; t < rn; t++) {
    const p = RP[t];
    let q = bslot[p];
    if (q < 0) {
      q = bslot[p] = keys.length;
      keys.push(p);
      bc.push(1);
    } else bc[q]++;
  }
  const bstart = new Int32Array(keys.length + 1);
  for (let q = 0; q < keys.length; q++) bstart[q + 1] = bstart[q] + bc[q];
  const fill = bstart.slice(0, keys.length),
    blist = new Int32Array(rn);
  for (let t = 0; t < rn; t++) blist[fill[bslot[RP[t]]]++] = t;
  const parts = splitPieces(info, cluster, keys, (p, i) => bc[i], (L + 1) * 0.7);
  const made = [];
  for (let pi = 0; pi < parts.length; pi++) {
    const ps = parts[pi];
    let mm = 0;
    for (let i = 0; i < ps.length; i++) {
      const q = bslot[ps[i]];
      mm += bstart[q + 1] - bstart[q];
    }
    const idx = new Uint32Array(mm * 3),
      src = new Uint32Array(mm);
    let k = 0;
    for (let i = 0; i < ps.length; i++) {
      const q = bslot[ps[i]];
      for (let j = bstart[q], e = bstart[q + 1]; j < e; j++) {
        const t = blist[j];
        src[k] = RS[t];
        idx[k * 3] = RI[t * 3];
        idx[k * 3 + 1] = RI[t * 3 + 1];
        idx[k * 3 + 2] = RI[t * 3 + 2];
        k++;
      }
    }
    const c = make(all, rec, idx, src, sphereOf(S.X, idx));
    c.ids = ps;
    c.tol = r.tol || 0;
    c.agg = true;
    made.push(c);
  }
  for (let ii = 0; ii < ids.length; ii++) {
    const p = ids[ii];
    if (bslot[p] < 0) {
      let b = 0,
        bd = Infinity;
      const px = info[p * 8],
        py = info[p * 8 + 1],
        pz = info[p * 8 + 2];
      for (let i = 0; i < made.length; i++) {
        const q = made[i].box,
          dx = q[0] - px,
          dy = q[1] - py,
          dz = q[2] - pz,
          d = dx * dx + dy * dy + dz * dz;
        if (d < bd) {
          bd = d;
          b = i;
        }
      }
      made[b].ids.push(p);
    }
  }
  for (let i = 0; i < keys.length; i++) bslot[keys[i]] = -1;
  for (let i = 0; i < made.length; i++) next.push(made[i]);
}
function surfaces(MI, nt, owner, WID, J, JS) {
  let k = 0;
  for (let t = 0; t < nt; t++) {
    if (owner[t] >= 0) continue;
    const a = MI[t * 3],
      b = MI[t * 3 + 1],
      c = MI[t * 3 + 2],
      A = WID[a],
      B = WID[b],
      C = WID[c];
    if (A === B || B === C || A === C) continue;
    J[k * 3] = a;
    J[k * 3 + 1] = b;
    J[k * 3 + 2] = c;
    JS[k++] = t;
  }
  return k;
}
let SC3 = new Float64Array(3 * 2048);
function split(S, cluster, idx, src, tilt = 0) {
  const n = src.length,
    C = n * 3 <= SC3.length ? SC3 : (SC3 = new Float64Array(n * 6)),
    X = S.X;
  for (let t = 0; t < n; t++) {
    const a = idx[t * 3] * 3,
      b = idx[t * 3 + 1] * 3,
      c = idx[t * 3 + 2] * 3;
    C[t * 3] = (X[a] + X[b] + X[c]) / 3;
    C[t * 3 + 1] = (X[a + 1] + X[b + 1] + X[c + 1]) / 3;
    C[t * 3 + 2] = (X[a + 2] + X[b + 2] + X[c + 2]) / 3;
  }
  const { order, cuts } = partition(C, n, cluster, null, tilt),
    out = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const c0 = cuts[i],
      m = cuts[i + 1] - c0,
      r = new Uint32Array(m * 3),
      q = new Uint32Array(m);
    for (let j = 0; j < m; j++) {
      const t = order[c0 + j];
      r[j * 3] = idx[t * 3];
      r[j * 3 + 1] = idx[t * 3 + 1];
      r[j * 3 + 2] = idx[t * 3 + 2];
      q[j] = src[t];
    }
    out.push({ idx: r, src: q, box: sphereOf(X, r) });
  }
  return out;
}
function merge(gs, cur, wid, cnt, multi) {
  return gs.map((g, gi) => {
    let n = 0;
    for (const c of g) n += cur[c].src.length;
    const A = new Uint32Array(n * 3),
      B = new Uint32Array(n);
    n = 0;
    for (const c of g) {
      A.set(cur[c].idx, n * 3);
      B.set(cur[c].src, n);
      n += cur[c].src.length;
    }
    for (let i = 0; i < A.length; i++) {
      const v = wid[A[i]];
      if (cnt[v] < 0) cnt[v] = gi;
      else if (cnt[v] !== gi) multi[v] = 1;
    }
    return [A, B];
  });
}
function unmerge(merged, wid, cnt, multi) {
  for (const [A] of merged)
    for (let i = 0; i < A.length; i++) {
      const v = wid[A[i]];
      cnt[v] = -1;
      multi[v] = 0;
    }
}

function follow(S, parts, smp, home, partOf, samples, L, rec, all, next) {
  const SW = S.wid,
    np = parts.length;
  for (let j = 0; j < np; j++) {
    const pi = parts[j].idx;
    for (let i = 0; i < pi.length; i++) {
      const w = SW[pi[i]];
      if (partOf[w] < 0) partOf[w] = j;
    }
  }
  const bs = new Int32Array(np + 1),
    which = new Int32Array(smp.length);
  for (let i = 0; i < smp.length; i++) {
    const j = partOf[home[i]];
    which[i] = j;
    if (j >= 0) bs[j + 1]++;
  }
  for (let j = 0; j < np; j++) bs[j + 1] += bs[j];
  const bl = new Int32Array(bs[np]),
    bf = bs.slice(0, np);
  for (let i = 0; i < smp.length; i++) {
    const j = which[i];
    if (j >= 0) bl[bf[j]++] = i;
  }
  for (let j = 0; j < np; j++) {
    const p = parts[j],
      b0 = bs[j],
      len = bs[j + 1] - b0,
      kk = samples,
      salt = j + L;
    const cn = len <= kk ? len : kk,
      cs = new Uint32Array(cn),
      ch = new Int32Array(cn),
      st = len / kk;
    for (let i = 0; i < cn; i++) {
      const q = bl[b0 + (len <= kk ? i : Math.min(len - 1, Math.floor((i + ((i * 7 + salt) % 5) / 5) * st)))];
      cs[i] = smp[q];
      ch[i] = home[q];
    }
    const c = make(all, rec, p.idx, p.src, p.box);
    c.smp = cs;
    c.home = ch;
    next.push(c);
    const pi = p.idx;
    for (let i = 0; i < pi.length; i++) partOf[SW[pi[i]]] = -1;
  }
}

function buildAggregates(o, M, S, agg, owner, all, MB, makeGroup) {
  const info = agg.info;
  const ids0 = new Array(agg.n);
  for (let i = 0; i < agg.n; i++) ids0[i] = i;
  let cur = splitPieces(info, o.cluster, ids0, (p) => info[p * 8 + 4]).map((ids) => {
    let m = 0;
    const lists = ids.map((p) => agg.tris(p));
    for (const l of lists) m += l.length;
    const idx = new Uint32Array(m * 3),
      src = new Uint32Array(m);
    let k = 0;
    for (let i = 0; i < lists.length; i++) {
      const l = lists[i],
        id = ids[i];
      for (let j = 0; j < l.length; j++) {
        const t = l[j];
        owner[t] = id;
        src[k] = t;
        idx[k * 3] = M.I[t * 3];
        idx[k * 3 + 1] = M.I[t * 3 + 1];
        idx[k * 3 + 2] = M.I[t * 3 + 2];
        k++;
      }
    }
    const c = leaf(all, idx, src, sphereOf(S.X, idx));
    c.ids = ids;
    c.tol = 0;
    c.agg = true;
    return c;
  });
  const n0 = sum(cur);
  const bslot = new Int32Array(agg.n).fill(-1);
  const T = { x: 0, y: 0, z: 0, a: 0, b: 0, c: 0, u: 0, v: 0 };
  for (let L = 0; L < o.maxLevels && cur.length; L++) {
    if (o.floor && sum(cur) * o.ratio < n0 * o.floor) break;
    const gs = groupClusters(S, cur, o.aggGroup, null, L, false);
    const next = [];
    let before = 0,
      after = 0;
    for (const g of gs) {
      const kids = g.map((c) => cur[c]);
      let m = 0,
        pe = 0,
        pt = 0;
      const ids = [];
      for (const c of kids) {
        m += c.src.length;
        pe = Math.max(pe, c.err);
        pt = Math.max(pt, c.tol);
        const ci = c.ids;
        for (let i = 0; i < ci.length; i++) ids.push(ci[i]);
      }
      before += m;
      if (m < o.minTris || pe > o.maxErr) {
        after += m;
        continue;
      }
      const r = agg.reduce(ids, Math.max(3, Math.floor(m * o.ratio)), pe, pt);
      if (!r || !r.indices.length || r.indices.length / 3 > m * o.stall || r.err > o.maxErr) {
        after += m;
        for (const c of kids) next.push(c);
        continue;
      }
      after += r.indices.length / 3;
      const rec = makeGroup(kids, r.err, L + 1);
      if (o.morph && agg.morph && r.state) {
        aggMorph(MB, S, rec, kids, agg, owner, r.state, T);
      }
      const rn = r.src.length,
        RI = r.indices,
        RS = r.src;
      if (!r.internal) {
        const by = new Map();
        for (let t = 0; t < rn; t++) {
          const p = r.part ? r.part[t] : owner[RS[t]];
          let l = by.get(p);
          if (!l) by.set(p, (l = []));
          l.push(t);
        }
        const parts = splitPieces(info, o.cluster, [...by.keys()], (p) => by.get(p).length, (L + 1) * 0.7);
        const made = parts.map((ps) => {
          let mm = 0;
          for (const p of ps) mm += by.get(p).length;
          const idx = new Uint32Array(mm * 3),
            src = new Uint32Array(mm);
          let k = 0;
          for (const p of ps)
            for (const t of by.get(p)) {
              src[k] = RS[t];
              idx[k * 3] = RI[t * 3];
              idx[k * 3 + 1] = RI[t * 3 + 1];
              idx[k * 3 + 2] = RI[t * 3 + 2];
              k++;
            }
          const c = make(all, rec, idx, src, sphereOf(S.X, idx));
          c.ids = ps;
          c.tol = r.tol || 0;
          c.agg = true;
          return c;
        });
        for (const p of ids)
          if (!by.has(p)) {
            let b = 0,
              bd = Infinity;
            for (let i = 0; i < made.length; i++) {
              const q = made[i].box,
                d = (q[0] - info[p * 8]) ** 2 + (q[1] - info[p * 8 + 1]) ** 2 + (q[2] - info[p * 8 + 2]) ** 2;
              if (d < bd) {
                bd = d;
                b = i;
              }
            }
            made[b].ids.push(p);
          }
        next.push(...made);
        continue;
      }
      aggParts(S, r, rn, RI, RS, bslot, info, ids, o.cluster, L, rec, all, next);
    }
    cur = next;
    if (after > before * 0.9 || cur.length <= 1) break;
  }
  let owned = 0;
  for (let t = 0; t < M.nt; t++) if (owner[t] >= 0) owned++;
  return owned;
}

function buildSurfaces(o, M, S, W, owner, nrest, all, MB, makeGroup) {
  const simp = new Simplifier(S, W.count, M.aw, { keepMap: !!o.morph, ...(o.simplify || {}) });
  const flatMap = simp.o.keepMap === true && !!o.morph;
  if (flatMap) simp.flatMap = new Int32Array(W.count).fill(-1);
  const J = new Uint32Array(nrest * 3),
    JS = new Uint32Array(nrest),
    WID = W.id,
    k = surfaces(M.I, M.nt, owner, WID, J, JS);
  let cur = split(S, o.cluster, J.subarray(0, k * 3), JS.subarray(0, k)).map((c, i) => {
    const smp = thin(c.idx, o.samples, i),
      home = new Int32Array(smp.length);
    for (let j = 0; j < smp.length; j++) home[j] = WID[smp[j]];
    const l = leaf(all, c.idx, c.src, c.box);
    l.smp = smp;
    l.home = home;
    return l;
  });
  const own = new Int32Array(W.count).fill(-1),
    cnt = new Int32Array(W.count).fill(-1),
    multi = new Uint8Array(W.count),
    partOf = new Int32Array(W.count).fill(-1);
  const locked = (v) => multi[v] === 1;
  const MS = o.morph
    ? {
        slot: new Int32Array(W.count).fill(-1),
        multi,
        start: new Int32Array(1024),
        list: new Int32Array(4096),
        used: new Int32Array(1024),
      }
    : null;
  for (let L = 0; L < o.maxLevels && cur.length; L++) {
    if (o.floor && sum(cur) * o.ratio < k * o.floor * 0.5) break;
    const gs = groupClusters(S, cur, o.group, own, L, true);
    const merged = merge(gs, cur, S.wid, cnt, multi);
    const next = [];
    let before = 0,
      after = 0;
    for (let gi = 0; gi < gs.length; gi++) {
      const g = gs[gi],
        A = merged[gi][0],
        B = merged[gi][1],
        m = B.length;
      before += m;
      const kids = g.map((c) => cur[c]);
      let pe = 0;
      for (const c of kids) pe = Math.max(pe, c.err);
      if (m < o.minTris || pe > o.maxErr) {
        after += m;
        continue;
      }
      const target = Math.max(4, Math.floor(m * o.ratio)),
        mark = S.n;
      let ns = 0;
      for (const c of kids) ns += c.smp.length;
      const smp = new Uint32Array(ns),
        home = new Int32Array(ns);
      ns = 0;
      for (const c of kids) {
        smp.set(c.smp, ns);
        home.set(c.home, ns);
        ns += c.smp.length;
      }
      let r = simp.run(A, target, locked, false, smp, home),
        kept = r.kept,
        idx = r.idx,
        map = r.map,
        me = r.me;
      if (idx.length / 3 > m * o.stall && idx.length) {
        if (flatMap) map = simp.takeMap();
        const f = simp.run(idx, target, locked, true, smp, home);
        me = { err: Math.max(me.err, f.me.err), geo: Math.max(me.geo, f.me.geo) };
        const k0 = kept;
        kept = new Uint32Array(f.kept.length);
        for (let i = 0; i < kept.length; i++) kept[i] = k0[f.kept[i]];
        idx = f.idx;
        const fm = flatMap ? simp.takeMap() : f.map;
        if (map && fm) {
          for (const [a, b] of map) if (fm.has(b)) map.set(a, fm.get(b));
          for (const [a, b] of fm) map.set(a, b);
        }
      }
      if (!idx.length || idx.length / 3 > m * o.stall) {
        if (flatMap) simp.clearMap();
        S.n = mark;
        after += m;
        next.push(...kids);
        continue;
      }
      const err = Math.max(me.err, r.qerr * 0.5);
      if (err > o.maxErr) {
        if (flatMap) simp.clearMap();
        S.n = mark;
        after += m;
        continue;
      }
      after += idx.length / 3;
      const rec = makeGroup(kids, err, L + 1);
      rec.geo = me.geo;
      if (o.morph) {
        rec.m0 = MB.n;
        surfaceMorph(S, A, idx, map, flatMap ? simp.flatMap : null, MS, MB, !o.morphOnto, rec.err * 2);
        rec.mn = MB.n - rec.m0;
        if (flatMap) simp.clearMap();
      }
      const src = new Uint32Array(kept.length);
      for (let i = 0; i < kept.length; i++) src[i] = B[kept[i]];
      const parts = split(S, o.cluster, idx, src, (L + 1) * 0.7);
      follow(S, parts, smp, home, partOf, o.samples, L, rec, all, next);
    }
    unmerge(merged, S.wid, cnt, multi);
    cur = next;
    if (after > before * 0.9 || cur.length <= 1) break;
  }
}

export function buildDag(mesh, options = {}) {
  const o = { ...DAG, ...options };
  const M = readMesh(mesh),
    I = M.I,
    nt = M.nt;
  let clean = I,
    cleanSrc = null;
  {
    const MX = M.X,
      ok = (v) => Number.isFinite(MX[v * 3] + MX[v * 3 + 1] + MX[v * 3 + 2]);
    const bad = countBad(MX, I, nt);
    if (bad) {
      clean = new Uint32Array((nt - bad) * 3);
      cleanSrc = new Uint32Array(nt - bad);
      let k = 0;
      for (let t = 0; t < nt; t++)
        if (ok(I[t * 3]) && ok(I[t * 3 + 1]) && ok(I[t * 3 + 2])) {
          clean.set([I[t * 3], I[t * 3 + 1], I[t * 3 + 2]], k * 3);
          cleanSrc[k++] = t;
        }
      M.I = clean;
      M.nt = k;
      for (let i = 0; i < M.X.length; i++) if (!Number.isFinite(M.X[i])) M.X[i] = 0;
    }
  }
  const S = new Store(M);
  S.K = M.K;
  S.nk = M.nk;
  const W = weld(M.X, M.I, M.nv, M.sep, mesh.weldTolerance ?? -1);
  S.wid.set(W.id);
  const all = [],
    G = [];
  const MB = o.morph ? morphBuf(M.nt) : null;
  const makeGroup = (kids, err, level) => {
    let ce = 0;
    const sph = [];
    for (const c of kids) {
      ce = Math.max(ce, c.err);
      sph.push(c.g >= 0 ? c.own : c.box);
    }
    if (o.stagger) err *= 1 + o.stagger * hash01(G.length * 7919 + 13);
    err = Math.fround(Math.max(err, ce * Math.max(1, o.spacing), 1e-7));
    const sp = enclose(sph);
    for (let i = 0; i < sp.length; i++) sp[i] = Math.fround(sp[i]);
    const g = G.length;
    const rec = { sp, err, ce, level, m0: 0, mn: -1, geo: undefined, g };
    G.push(rec);
    for (const c of kids) {
      c.par = sp;
      c.perr = err;
      c.pg = g;
    }
    return rec;
  };
  let agg = null;
  const ag = mesh.aggregate ?? o.aggregate ?? true;
  if (ag && M.nt) {
    if (ag.reduce) {
      if (!cleanSrc) agg = adapt(ag, S);
    } else
      agg = prepareAggregate(M, S, W, {
        ...(typeof ag === 'object' ? ag : {}),
        ...(typeof o.aggregate === 'object' ? o.aggregate : {}),
      });
    if (agg && !agg.n) agg = null;
  }
  const owner = new Int32Array(M.nt).fill(-1);
  let owned = 0;
  if (agg) {
    owned = buildAggregates(o, M, S, agg, owner, all, MB, makeGroup);
  }
  const nrest = M.nt - owned;
  if (nrest) {
    buildSurfaces(o, M, S, W, owner, nrest, all, MB, makeGroup);
  }
  const H = assemble(all, G, S, nt, cleanSrc, o, MB);
  H.broken = cleanSrc ? nt - cleanSrc.length : 0;
  return H;
}

function morphBuf(cap) {
  cap = Math.max(1024, cap);
  return {
    n: 0,
    cap,
    vert: new Uint32Array(cap),
    to: new Float32Array(cap * 3),
    ref: new Uint32Array(cap * 3),
    w: new Float32Array(cap * 2),
    seen: new Int32Array(0),
    gen: 0,
  };
}
function morphBegin(B, nv) {
  if (B.seen.length < nv) {
    B.seen = new Int32Array(Math.max(nv, B.seen.length * 2));
    B.gen = 0;
  }
  B.gen++;
}
function morphGrow(B) {
  B.cap *= 2;
  for (const [f, k] of [
    ['vert', 1],
    ['to', 3],
    ['ref', 3],
    ['w', 2],
  ]) {
    const g = new B[f].constructor(B.cap * k);
    g.set(B[f]);
    B[f] = g;
  }
}
function morphAdd(B, v, x, y, z, a, b, c, u, q) {
  if (B.n === B.cap) morphGrow(B);
  const i = B.n++,
    i3 = i * 3;
  B.vert[i] = v;
  B.to[i3] = x;
  B.to[i3 + 1] = y;
  B.to[i3 + 2] = z;
  B.ref[i3] = a;
  B.ref[i3 + 1] = b;
  B.ref[i3 + 2] = c;
  B.w[i * 2] = u;
  B.w[i * 2 + 1] = q;
}

function surfaceMorph(S, A, J, map, fmap, MS, MB, snap, lim = Infinity) {
  const X = S.X,
    W = S.wid,
    slot = MS.slot,
    multi = MS.multi,
    jn = J.length;
  if (MS.start.length < jn + 1) {
    MS.start = new Int32Array(jn * 2 + 1);
    MS.used = new Int32Array(jn * 2);
  }
  if (MS.list.length < jn) MS.list = new Int32Array(jn * 2);
  const start = MS.start,
    list = MS.list,
    used = MS.used;
  let nu = 0;
  for (let i = 0; i < jn; i++) {
    const g = W[J[i]];
    let s = slot[g];
    if (s < 0) {
      s = slot[g] = nu;
      used[nu++] = g;
      start[s + 1] = 0;
    }
    start[s + 1]++;
  }
  start[0] = 0;
  for (let s = 0; s < nu; s++) start[s + 1] += start[s];
  for (let i = jn - 1; i >= 0; i--) list[--start[slot[W[J[i]]] + 1]] = i;
  for (let s = 0; s < nu; s++) start[s] = start[s + 1];
  start[nu] = jn;
  morphBegin(MB, S.n);
  const seen = MB.seen,
    gen = MB.gen;
  const stay = (v, t) => morphAdd(MB, v, X[t * 3], X[t * 3 + 1], X[t * 3 + 2], t, t, t, 0, 0);
  const lim2 = lim * lim;
  for (let i = 0; i < A.length; i++) {
    const v = A[i];
    if (seen[v] === gen) continue;
    seen[v] = gen;
    const g = W[v];
    let h;
    if (map) {
      h = map.get(g);
      if (h === undefined) h = -1;
    } else h = fmap[g];
    const s = slot[h < 0 ? g : h];
    if (s < 0) {
      stay(v, v);
      continue;
    }
    const l0 = start[s],
      l1 = start[s + 1];
    if (h < 0) {
      let t = J[list[l0]];
      for (let q = l0; q < l1; q++) {
        const c = J[list[q]];
        if (c === v) {
          t = v;
          break;
        }
        if (S.from[c] === S.from[v]) t = c;
      }
      stay(v, multi[g] === 1 ? v : t);
      continue;
    }
    if (snap) {
      let t = J[list[l0]];
      if (S.N && l1 - l0 > 1) {
        let bd = -2;
        for (let q = l0; q < l1; q++) {
          const w = J[list[q]];
          if (w === t && q !== l0) continue;
          const d = S.N[w * 3] * S.N[v * 3] + S.N[w * 3 + 1] * S.N[v * 3 + 1] + S.N[w * 3 + 2] * S.N[v * 3 + 2];
          if (d > bd) {
            bd = d;
            t = w;
          }
        }
      }
      stay(v, t);
      continue;
    }
    const x = X[v * 3],
      y = X[v * 3 + 1],
      z = X[v * 3 + 2];
    let best = Infinity,
      bt = 0,
      bu = 0,
      bv = 0;
    for (let q = l0; q < l1; q++) {
      const c = list[q],
        t = c - (c % 3),
        d = closest(X, J[t] * 3, J[t + 1] * 3, J[t + 2] * 3, x, y, z);
      if (d < best) {
        best = d;
        bt = t;
        bu = BARY[0];
        bv = BARY[1];
        if (d === 0) break;
      }
    }
    if (best > lim2)
      for (let hop = 0, from = bt; hop < 8; hop++, from = bt) {
        for (let e = 0; e < 3; e++) {
          const s2 = slot[W[J[from + e]]];
          for (let q = start[s2], e2 = start[s2 + 1]; q < e2; q++) {
            const c = list[q],
              t = c - (c % 3),
              d = closest(X, J[t] * 3, J[t + 1] * 3, J[t + 2] * 3, x, y, z);
            if (d < best) {
              best = d;
              bt = t;
              bu = BARY[0];
              bv = BARY[1];
            }
          }
        }
        if (bt === from) break;
      }
    const a = J[bt] * 3,
      b = J[bt + 1] * 3,
      c = J[bt + 2] * 3,
      w0 = 1 - bu - bv;
    morphAdd(
      MB,
      v,
      X[a] * w0 + X[b] * bu + X[c] * bv,
      X[a + 1] * w0 + X[b + 1] * bu + X[c + 1] * bv,
      X[a + 2] * w0 + X[b + 2] * bu + X[c + 2] * bv,
      J[bt],
      J[bt + 1],
      J[bt + 2],
      bu,
      bv,
    );
  }
  for (let s = 0; s < nu; s++) slot[used[s]] = -1;
}

function assemble(all, G, S, nt, cleanSrc, o, MB) {
  const key = (c) => (c.pg < 0 ? Infinity : c.pg);
  all.sort((a, b) => key(b) - key(a) || b.g - a.g);
  let total = 0;
  for (const c of all) total += c.idx.length;
  const n = all.length,
    indices = new Uint32Array(total),
    src = new Uint32Array(total / 3),
    buf = new ArrayBuffer(n * 64),
    F = new Float32Array(buf),
    U = new Uint32Array(buf);
  const level = new Uint8Array(n),
    group = new Int32Array(n),
    pgroup = new Int32Array(n),
    kind = new Uint8Array(n);
  let at = 0,
    rsum = 0,
    rn = 0;
  const levels = [];
  all.forEach((c, i) => {
    const p = i * 16;
    F.set(c.box, p);
    F.set(c.own, p + 4);
    F.set(c.par, p + 8);
    F[p + 12] = c.err;
    F[p + 13] = c.perr;
    U[p + 14] = at;
    U[p + 15] = c.idx.length;
    indices.set(c.idx, at);
    if (cleanSrc) for (let t = 0; t < c.src.length; t++) src[at / 3 + t] = cleanSrc[c.src[t]];
    else src.set(c.src, at / 3);
    at += c.idx.length;
    level[i] = c.level;
    group[i] = c.g;
    pgroup[i] = c.pg;
    kind[i] = c.agg ? 1 : 0;
    levels[c.level] = (levels[c.level] || 0) + c.src.length;
    if (c.g < 0) {
      rsum += c.box[3];
      rn++;
    }
  });
  const gtab = new Float32Array(G.length * 8);
  for (let i = 0; i < G.length; i++) {
    const g = G[i],
      q = i * 8;
    gtab[q] = g.sp[0];
    gtab[q + 1] = g.sp[1];
    gtab[q + 2] = g.sp[2];
    gtab[q + 3] = g.sp[3];
    gtab[q + 4] = g.err;
    gtab[q + 5] = g.ce;
    gtab[q + 6] = g.level;
    gtab[q + 7] = g.geo ?? g.err;
  }
  const nv = S.nv,
    xn = S.n - nv;
  const H = {
    count: n,
    data: F,
    u32: U,
    indices,
    level,
    nv,
    src,
    group,
    pgroup,
    groups: G.length,
    gtab,
    kind,
    sourceTriangles: nt,
    near: Math.fround(o.near || Math.max(rn ? (rsum / rn) * 0.25 : 0, 1e-6)),
    levels,
    extra: {
      count: xn,
      from: Uint32Array.from(S.from.subarray(nv, S.n)),
      positions: S.X.slice(nv * 3, S.n * 3),
      normals: S.N ? S.N.slice(nv * 3, S.n * 3) : null,
      attrs: S.A ? S.A.slice(nv * S.na, S.n * S.na) : null,
      attrCount: S.na,
      scale: S.scale.slice(nv, S.n),
    },
  };
  if (o.morph) {
    const tot = MB.n,
      range = new Uint32Array(G.length * 2);
    let k = 0;
    for (let i = 0; i < G.length; i++) {
      range[i * 2] = k;
      const c = G[i].mn;
      if (c < 0) continue;
      range[i * 2 + 1] = c;
      k += c;
    }
    const vert = MB.vert.slice(0, tot),
      to = MB.to.slice(0, tot * 3),
      ref = MB.ref.slice(0, tot * 3),
      w = MB.w.slice(0, tot * 2);
    H.morph = { range, vert, to, ref, w };
  }
  return H;
}
