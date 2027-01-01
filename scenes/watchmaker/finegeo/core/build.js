import { Store, Out, mm, I0, inv, xp, LAYOUT } from './mesh.js';

function owners(b, q, calls) {
  const own = new Int32Array(b.n).fill(-1);
  own.set(q.own.subarray(0, Math.min(b.n, q.own.length)));
  for (let pass = 0; pass < 12; pass++) {
    let left = 0;
    for (let t = 0; t < b.m; t += 3) {
      const i = b.I[t],
        j = b.I[t + 1],
        k = b.I[t + 2];
      const o = own[i] >= 0 ? own[i] : own[j] >= 0 ? own[j] : own[k];
      if (o < 0) {
        left++;
        continue;
      }
      if (own[i] < 0) own[i] = o;
      if (own[j] < 0) own[j] = o;
      if (own[k] < 0) own[k] = o;
    }
    if (!left) break;
  }
  return own;
}

function carry(b, q, verts, O, n0, n1 = O.b.n) {
  const S = O.b;
  const src = verts.filter((i) => i < q.own.length && q.own[i] >= 0);
  if (!src.length || n1 <= n0) return;
  let same = true;
  for (const i of src) {
    for (let e = 0; e < 4; e++)
      if (Math.abs(b.C[i * 4 + e] - q.C[i * 4 + e]) > 1e-4 || Math.abs(b.W[i * 4 + e] - q.W[i * 4 + e]) > 1e-4) {
        same = false;
        break;
      }
    if (!same) break;
  }
  if (same) return;
  const step = Math.max(1, Math.floor(src.length / 96)),
    L = [];
  for (let i = 0; i < src.length; i += step) L.push(src[i]);
  const ratio = (i, e) => (q.C[i * 4 + e] > 1e-5 ? b.C[i * 4 + e] / q.C[i * 4 + e] : 1);
  const R = L.map((i) => [ratio(i, 0), ratio(i, 1), ratio(i, 2), ratio(i, 3)]);
  let flat = true;
  for (const r of R) for (let e = 0; e < 4; e++) if (Math.abs(r[e] - R[0][e]) > 0.01) flat = false;
  for (let v = n0; v < n1; v++) {
    let j = 0,
      r = R[0];
    if (!flat) {
      const x = S.P[v * 3],
        y = S.P[v * 3 + 1],
        z = S.P[v * 3 + 2];
      let d1 = Infinity,
        d2 = Infinity,
        j2 = 0;
      for (let k = 0; k < L.length; k++) {
        const i = L[k] * 3,
          dx = b.P[i] - x,
          dy = b.P[i + 1] - y,
          dz = b.P[i + 2] - z;
        const d =
          dx * dx +
          dy * dy +
          dz * dz +
          (1 - (b.N[i] * S.N[v * 3] + b.N[i + 1] * S.N[v * 3 + 1] + b.N[i + 2] * S.N[v * 3 + 2])) * 1e-2;
        if (d < d1) {
          d2 = d1;
          j2 = j;
          d1 = d;
          j = k;
        } else if (d < d2) {
          d2 = d;
          j2 = k;
        }
      }
      const a = Math.sqrt(d1),
        c = Math.sqrt(d2 === Infinity ? d1 : d2),
        w = a + c > 1e-6 ? a / (a + c) : 0;
      r = [0, 1, 2, 3].map((e) => R[j][e] + (R[j2][e] - R[j][e]) * w);
    }
    for (let e = 0; e < 4; e++) S.C[v * 4 + e] *= r[e];
    const i = L[j];
    for (let e = 0; e < 4; e++)
      if (Math.abs(b.W[i * 4 + e] - q.W[i * 4 + e]) > 1e-4)
        S.W[v * 4 + e] = e >= 2 ? b.W[i * 4 + e] : S.W[v * 4 + e] + (b.W[i * 4 + e] - q.W[i * 4 + e]);
  }
}

function boxOf(P, I, from, to, B = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]) {
  for (let t = from; t < to; t++) {
    const i = I[t] * 3;
    for (let e = 0; e < 3; e++) {
      const v = P[i + e];
      if (v < B[e]) B[e] = v;
      if (v > B[e + 3]) B[e + 3] = v;
    }
  }
  return B;
}

export function buildFamily(fam, rec, K, F, ctx) {
  const { calls } = rec,
    out = [],
    report = { name: fam.name, used: {}, errs: {}, pieces: 0, base: 0, dense: 0, mid: 0, skipped: 0 };
  const H = fam.handlers || {};
  const handled = (c) => !!H[c.fn];
  if (fam.prepare) fam.prepare({ ...ctx, calls, K, F });
  let spent = 0;
  const keys = [...K.bufs.keys()].filter((k) => fam.groups.test(k) && K.bufs.get(k).m);
  if (fam.order) keys.sort(fam.order);
  for (const key of keys) {
    const b = K.bufs.get(key),
      q = rec.info.get(b);
    if (!q) continue;
    const own = owners(b, q, calls);
    const placeOf = new Int32Array(b.n).fill(-1);
    q.places.forEach((p, i) => {
      placeOf.fill(i, p.n0, Math.min(p.n1, b.n));
      p.dy = b.n > p.n0 ? b.P[p.n0 * 3 + 1] - q.Y[p.n0] : 0;
    });
    const twice = (i) => q.twice && q.twice.some(([a, z]) => i >= a && i < z);
    const srcTwice = (i) => {
      const p = q.places[placeOf[i]];
      if (!p) return twice(i);
      const sq = rec.info.get(p.src);
      const k = i - p.n0;
      return sq && sq.twice && sq.twice.some(([a, z]) => k >= a && k < z);
    };
    const topMemo = new Map();
    const top = (id) => {
      let r = topMemo.get(id);
      if (r !== undefined) return r;
      r = -1;
      for (let c = calls[id]; c; c = c.up) if (handled(c)) r = c.id;
      topMemo.set(id, r);
      return r;
    };
    const groups = new Map(),
      rest = [];
    for (let t = 0; t < b.m; t += 3) {
      const i = b.I[t];
      if (i === b.I[t + 1]) continue;
      const o = own[i];
      const g = o >= 0 && !srcTwice(i) ? top(o) : -1;
      if (g < 0) {
        rest.push(t);
        continue;
      }
      const k = g * 4096 + (placeOf[i] + 1);
      let G = groups.get(k);
      if (!G) groups.set(k, (G = { c: calls[g], place: q.places[placeOf[i]] || null, tris: [] }));
      G.tris.push(t);
    }
    const S = new Store(1 << 16),
      pieces = [];
    const O = new Out(S);
    O.fam = fam;
    O.key = key;
    O.ctx = ctx;
    O.F = F;
    O.src = b;
    for (const G of groups.values()) {
      const pl = G.place;
      let W = pl ? pl.M.slice() : I0;
      if (pl && pl.dy) ((W = W.slice()), (W[7] += pl.dy));
      const byCall = new Map();
      for (const t of G.tris) {
        const o = own[b.I[t]];
        let l = byCall.get(o);
        if (!l) byCall.set(o, (l = []));
        l.push(t);
      }
      const trisOf = (c, acc = []) => {
        const l = byCall.get(c.id);
        if (l) for (const t of l) acc.push(t);
        if (c.kids) for (const k of c.kids) trisOf(k, acc);
        return acc;
      };
      const vertsOf = (tris) => {
        const s = new Set();
        for (const t of tris) {
          s.add(b.I[t]);
          s.add(b.I[t + 1]);
          s.add(b.I[t + 2]);
        }
        return [...s];
      };
      const B = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (const t of G.tris) boxOf(b.P, b.I, t, t + 3, B);
      const piece = {
        c: G.c,
        key,
        box: B,
        center: [(B[0] + B[3]) / 2, (B[1] + B[4]) / 2, (B[2] + B[5]) / 2],
        size: Math.hypot(B[3] - B[0], B[4] - B[1], B[5] - B[2]),
        tris: G.tris.length,
        place: pl,
        name: '',
      };
      piece.px = ctx.footprint(piece.center, piece.size / 2);
      if (pl && pl.item === undefined) {
        const it = F.items && F.items.find((it) => Math.abs(it.x - pl.M[3]) < 0.01 && Math.abs(it.z - pl.M[11]) < 0.01);
        pl.item = it || null;
      }
      piece.name = (pl && pl.item && pl.item.name) || '';
      piece.item = pl && pl.item;
      if ((fam.accept && !fam.accept(piece)) || spent > (fam.budget || 4e6)) {
        for (const t of G.tris) rest.push(t);
        report.skipped++;
        continue;
      }
      const tol = typeof fam.tol === 'function' ? fam.tol(piece) : fam.tol;
      const levels = [],
        errs = [];
      let any = false;
      const n0p = S.n,
        m0p = S.m;
      const copy = (tris) => {
        if (!tris || !tris.length) return;
        flush();
        const map = new Map();
        for (const t of tris)
          for (let e = 0; e < 3; e++) {
            const i = b.I[t + e];
            let j = map.get(i);
            if (j === undefined) map.set(i, (j = S.copy(b, i, i + 1)));
            if (S.m >= S.I.length) {
              S.tri(0, 0, 0);
              S.m -= 3;
            }
            S.I[S.m++] = j;
          }
        mark = S.n;
      };
      let mark = 0,
        curTris = null,
        curV = null;
      const flush = () => {
        if (curTris && S.n > mark) {
          curV ||= vertsOf(curTris);
          carry(b, q, curV, O, mark, S.n);
        }
        mark = S.n;
      };
      O.piece = piece;
      O.trisOf = (c) => trisOf(c);
      O.keep = (c) => copy(trisOf(c));
      O.keepOwn = (c) => copy(byCall.get(c.id));
      O.orig = (c = O.c) => {
        const tris = trisOf(c),
          vs = vertsOf(tris),
          Mi = inv(mm(W, c.M)),
          idx = new Map(vs.map((v, i) => [v, i]));
        return {
          n: vs.length,
          src: vs,
          P: vs.map((v) => xp(Mi, b.P[v * 3], b.P[v * 3 + 1], b.P[v * 3 + 2])),
          N: vs.map((v) => {
            const x = b.N[v * 3],
              y = b.N[v * 3 + 1],
              z = b.N[v * 3 + 2];
            return [
              Mi[0] * x + Mi[1] * y + Mi[2] * z,
              Mi[4] * x + Mi[5] * y + Mi[6] * z,
              Mi[8] * x + Mi[9] * y + Mi[10] * z,
            ];
          }),
          U: vs.map((v) => [b.U[v * 2], b.U[v * 2 + 1]]),
          V: vs.map((v) => [b.V[v * 2], b.V[v * 2 + 1]]),
          C: vs.map((v) => Array.from(b.C.subarray(v * 4, v * 4 + 4))),
          W: vs.map((v) => Array.from(b.W.subarray(v * 4, v * 4 + 4))),
          I: tris.flatMap((t) => [idx.get(b.I[t]), idx.get(b.I[t + 1]), idx.get(b.I[t + 2])]),
        };
      };
      O.stateAt = (i, st = O.s) => {
        const sq = rawOf(i);
        return {
          ...st,
          id: b.V[i * 2],
          seed: b.V[i * 2 + 1],
          c: sq
            ? [sq.C[sq.i * 4], sq.C[sq.i * 4 + 1], sq.C[sq.i * 4 + 2]]
            : [b.C[i * 4], b.C[i * 4 + 1], b.C[i * 4 + 2]],
          pol: sq ? sq.W[sq.i * 4 + 2] : b.W[i * 4 + 2],
          x: sq ? sq.W[sq.i * 4 + 3] : b.W[i * 4 + 3],
        };
      };
      const rawOf = (i) => (i < q.own.length && q.own[i] >= 0 ? { C: q.C, W: q.W, i } : null);
      O.first = (c = O.c) => {
        const t = trisOf(c)[0];
        return t === undefined ? -1 : b.I[t];
      };
      O.like = (i, x, y, z, nx, ny, nz, u, w) => {
        flush();
        const j = O.v(x, y, z, nx, ny, nz, 0, 0);
        mark = S.n;
        S.U[j * 2] = u ?? b.U[i * 2];
        S.U[j * 2 + 1] = w ?? b.U[i * 2 + 1];
        S.V[j * 2] = b.V[i * 2];
        S.V[j * 2 + 1] = b.V[i * 2 + 1];
        for (let e = 0; e < 4; e++) {
          S.C[j * 4 + e] = b.C[i * 4 + e];
          S.W[j * 4 + e] = b.W[i * 4 + e];
        }
        return j;
      };
      const walk = (c) => {
        const f = H[c.fn];
        if (f) {
          const tris = trisOf(c);
          if (!tris.length) return;
          flush();
          const keep = [O.M, O.s, O.c, O.uvf, O.err, O.stepErr, curTris, curV, O.raw];
          const n0 = S.n,
            m0 = S.m;
          O.M = mm(W, c.M);
          O.s = c.st;
          O.c = c;
          O.uvf = null;
          O.err = 0;
          O.stepErr = 0;
          O.raw = false;
          curTris = tris;
          curV = null;
          mark = n0;
          let r;
          try {
            r = f(O, c, ...c.a);
          } catch (e) {
            report.errs[c.fn] = String((e && e.message) || e);
            r = false;
          }
          const ok = r !== false && S.m > m0;
          let e0 = keep[4],
            e1 = keep[5];
          if (ok) {
            flush();
            if (!(O.err > 0)) O.err = tol[tol.length - 1] * 4;
            any = true;
            if (O.level === 0) report.used[c.fn] = (report.used[c.fn] || 0) + (S.m - m0) / 3;
            e0 = Math.max(e0, O.err);
            e1 = Math.max(e1, O.stepErr || Math.min(O.err * 0.5, (tol[O.level + 1] || O.tol) * 2));
          } else {
            S.n = n0;
            S.m = m0;
          }
          [O.M, O.s, O.c, O.uvf, , , curTris, curV, O.raw] = keep;
          O.err = e0;
          O.stepErr = e1;
          mark = S.n;
          if (ok) return;
        }
        inner(c);
      };
      const inner = (c) => {
        copy(byCall.get(c.id));
        if (c.kids) for (const k of c.kids) walk(k);
      };
      O.kids = (c = O.c) => inner(c);
      O.walk = walk;
      for (let l = 0; l < tol.length; l++) {
        O.level = l;
        O.levels = tol.length;
        O.tol = tol[l];
        O.err = 0;
        O.stepErr = 0;
        O.fine = l === 0;
        const m0 = S.m;
        walk(G.c);
        levels.push([m0, S.m - m0]);
        errs.push(l === tol.length - 1 ? O.err : O.stepErr);
        if (!any) break;
      }
      if (!any) {
        S.n = n0p;
        S.m = m0p;
        for (const t of G.tris) rest.push(t);
        continue;
      }
      for (const [m0, n] of levels) boxOf(S.P, S.I, m0, m0 + n, B);
      spent += levels[0][1] / 3;
      report.pieces++;
      report.base += G.tris.length;
      report.dense += levels[0][1] / 3;
      if (levels[1]) report.mid += levels[1][1] / 3;
      pieces.push({ levels, errs, tris: G.tris, B, group: pl });
    }
    if (pieces.length) {
      const n = cluster(key, fam, b, S, pieces, rest);
      if (ctx && ctx.pack) ctx.pack(n);
      out.push(n);
    }
    if (ctx && ctx.pack) S.free();
  }
  return { nodes: out, report };
}

function cluster(key, fam, b, S, pieces, rest) {
  const C = { tris: 6000, size: 400, ...(fam.cluster || {}) };
  const cl = [];
  let cur = null;
  for (const p of pieces) {
    if (cur) {
      const B = cur.B.map((v, i) => (i < 3 ? Math.min(v, p.B[i]) : Math.max(v, p.B[i])));
      const size = Math.hypot(B[3] - B[0], B[4] - B[1], B[5] - B[2]);
      const same = p.group && cur.group === p.group && !C.split;
      if (cur.n + p.levels[0][1] / 3 > C.tris * (same ? 2 : 1) || (!same && size > C.size)) cur = null;
      else cur.B = B;
    }
    if (!cur) cl.push((cur = { B: p.B.slice(), n: 0, list: [], group: p.group }));
    cur.list.push(p);
    cur.n += p.levels[0][1] / 3;
  }
  const L = pieces[0].levels.length;
  let total = 0;
  for (const p of pieces) for (const l of p.levels) total += l[1];
  const dense = new Uint32Array(total),
    base = [];
  let dn = 0;
  const stride = 4 + L * 3 + 2,
    tab = new Float32Array(cl.length * stride);
  for (const t of rest) base.push(b.I[t], b.I[t + 1], b.I[t + 2]);
  const restN = base.length;
  cl.forEach((c, i) => {
    const o = i * stride,
      B = c.B;
    tab[o] = (B[0] + B[3]) / 2;
    tab[o + 1] = (B[1] + B[4]) / 2;
    tab[o + 2] = (B[2] + B[5]) / 2;
    tab[o + 3] = Math.hypot(B[3] - B[0], B[4] - B[1], B[5] - B[2]) / 2;
    let prev = 0;
    for (let l = 0; l < L; l++) {
      const f = dn;
      let e = 0;
      for (const p of c.list) {
        const [m0, n] = p.levels[l];
        dense.set(S.I.subarray(m0, m0 + n), dn);
        dn += n;
        e = Math.max(e, p.errs[l]);
      }
      e = Math.max(e, prev * 1.25);
      prev = e;
      tab[o + 4 + l * 3] = f;
      tab[o + 5 + l * 3] = dn - f;
      tab[o + 6 + l * 3] = e;
    }
    const f = base.length;
    for (const p of c.list) for (const t of p.tris) base.push(b.I[t], b.I[t + 1], b.I[t + 2]);
    tab[o + 4 + L * 3] = f;
    tab[o + 5 + L * 3] = base.length - f;
  });
  return {
    key,
    node: 'fgset.' + key.replace('|', '.'),
    fam: fam.name,
    levels: L,
    stride,
    count: cl.length,
    tab,
    restN,
    dense,
    base: Uint32Array.from(base),
    mesh: S.view(),
    verts: b.n,
    count0: b.m,
    sig: [b.P[0], b.P[1], b.P[b.n * 3 - 1]],
  };
}
