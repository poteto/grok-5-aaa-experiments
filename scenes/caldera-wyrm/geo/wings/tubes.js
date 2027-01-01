import { sat, mix, clamp, ss, p16, p8, TAU, wrapA } from './util.js';
import { fingerField } from './form.js';
import { shapeClaw } from './claw.js';

const RING = 13,
  NR = 73,
  PER = 4 * RING * NR + 15 * 17;

export function findTubes(A, I, n, nH, nI) {
  const tubes = [];
  let first = -1;
  for (let i = nH; i < n; i++)
    if (A[i * 20 + 11] === 20) {
      first = i;
      break;
    }
  const owner = new Int32Array(n).fill(-1);
  if (first >= 0 && first + 2 * PER <= n) {
    let ok = true;
    for (let f = 0; f < 8 && ok; f++) {
      const b = first + (f >> 2) * PER + (f & 3) * RING * NR;
      ok =
        A[b * 20 + 11] === 20 &&
        Math.abs(A[b * 20 + 12]) < 1e-3 &&
        Math.abs(A[(b + 72 * RING) * 20 + 12] - 1) < 1e-3 &&
        Math.round(A[b * 20 + 15]) === f;
    }
    if (ok)
      for (let f = 0; f < 8; f++) {
        const b = first + (f >> 2) * PER + (f & 3) * RING * NR,
          V = new Int32Array(NR * RING);
        for (let i = 0; i < V.length; i++) {
          V[i] = b + i;
          owner[b + i] = tubes.length;
        }
        tubes.push({ fam: 'finger', f, rows: NR, cols: 12, V, seam: true, tris: [] });
      }
  }
  const isC = (i) => i >= nH && (A[i * 20 + 11] === 11 || A[i * 20 + 11] === 15) && A[i * 20 + 10] > 3.5;
  const par = new Map(),
    find = (i) => {
      let r = i;
      while (par.has(r) && par.get(r) !== r) r = par.get(r);
      while (i !== r) {
        const q = par.get(i);
        par.set(i, r);
        i = q;
      }
      return r;
    };
  const ct = [];
  for (let t = nI; t < I.length; t += 3)
    if (isC(I[t]) && isC(I[t + 1]) && isC(I[t + 2])) {
      ct.push(t);
      for (let e = 0; e < 3; e++) if (!par.has(I[t + e])) par.set(I[t + e], I[t + e]);
      const a = find(I[t]);
      par.set(find(I[t + 1]), a);
      par.set(find(I[t + 2]), a);
    }
  const comps = new Map();
  for (const i of par.keys()) {
    const r = find(i);
    let c = comps.get(r);
    if (!c) comps.set(r, (c = []));
    c.push(i);
  }
  const adj = new Map();
  const link = (a, b) => {
    let l = adj.get(a);
    if (!l) adj.set(a, (l = new Set()));
    l.add(b);
  };
  for (const t of ct)
    for (let e = 0; e < 3; e++) {
      link(I[t + e], I[t + ((e + 1) % 3)]);
      link(I[t + ((e + 1) % 3)], I[t + e]);
    }
  const key = (i) => Math.round(A[i * 20 + 12] * 2000);
  let ci = 0;
  for (const C of comps.values()) {
    const byT = new Map();
    for (const i of C) {
      const k = key(i);
      let r = byT.get(k);
      if (!r) byT.set(k, (r = []));
      r.push(i);
    }
    const keys = [...byT.keys()].sort((a, b) => a - b),
      rings = keys.map((k) => byT.get(k));
    if (rings.length < 5) continue;
    const cols = rings[rings.length >> 1].length;
    if (cols < 6 || cols > 60) continue;
    const clean = rings.map((r, j) =>
      r.length === cols + 1 ? r.filter((i) => [...adj.get(i)].some((o) => key(o) !== keys[j])) : r,
    );
    if (clean.some((r) => r.length !== cols)) continue;
    const ang = (i) => Math.atan2(A[i * 20 + 15], A[i * 20 + 13]);
    let ok = true;
    const walk = (set, s0, s1) => {
      const out = [s0, s1],
        used = new Set(out);
      while (out.length < cols) {
        let nx = -1;
        for (const o of adj.get(out[out.length - 1]))
          if (set.has(o) && !used.has(o)) {
            nx = o;
            break;
          }
        if (nx < 0) return null;
        out.push(nx);
        used.add(nx);
      }
      return out;
    };
    const sets = clean.map((r) => new Set(r)),
      mid = clean.length >> 1;
    {
      const r = clean[mid].slice().sort((a, b) => ang(a) - ang(b));
      const nb = [...adj.get(r[0])].filter((o) => sets[mid].has(o));
      if (nb.length !== 2) continue;
      if (wrapA(ang(nb[0]) - ang(r[0])) < 0) nb.reverse();
      const w = walk(sets[mid], r[0], nb[0]);
      if (!w) continue;
      clean[mid] = w;
    }
    const carry = (from, to) => {
      const prev = clean[from],
        set = sets[to];
      for (const s0 of adj.get(prev[0])) {
        if (!set.has(s0)) continue;
        for (const s1 of adj.get(s0)) {
          if (!set.has(s1)) continue;
          const w = walk(set, s0, s1);
          if (!w) continue;
          let good = true;
          for (let c = 0; c < cols && good; c++) {
            const c1 = (c + 1) % cols;
            good = adj.get(prev[c]).has(w[c]) && (adj.get(prev[c]).has(w[c1]) || adj.get(prev[c1]).has(w[c]));
          }
          if (good) {
            clean[to] = w;
            return;
          }
        }
      }
      ok = false;
    };
    for (let r = mid + 1; r < clean.length && ok; r++) carry(r - 1, r);
    for (let r = mid - 1; r >= 0 && ok; r--) carry(r + 1, r);
    if (!ok) continue;
    const V = new Int32Array(clean.length * (cols + 1));
    for (let r = 0; r < clean.length; r++)
      for (let c = 0; c <= cols; c++) {
        const i = clean[r][c % cols];
        V[r * (cols + 1) + c] = i;
        owner[i] = tubes.length;
      }
    const i0 = V[0];
    tubes.push({
      fam: 'claw',
      f: ci++,
      rows: clean.length,
      cols,
      V,
      seam: false,
      tris: [],
      caps: [],
      all: C,
      foot: A[i0 * 20 + 1] < -3,
      left: A[i0 * 20] < 0,
    });
  }
  const at = new Int32Array(n).fill(-1);
  for (const T of tubes)
    for (let r = 0; r < T.rows; r++)
      for (let c = 0; c < (T.seam ? T.cols + 1 : T.cols); c++) at[T.V[r * (T.cols + 1) + c]] = r * 64 + c;
  for (const T of tubes) {
    T.diag = new Uint8Array((T.rows - 1) * T.cols);
    T.flip = 0;
    T.cells = 0;
  }
  for (const T of tubes) if (T.all) for (const i of T.all) owner[i] = tubes.indexOf(T);
  for (let t = nI; t < I.length; t += 3) {
    const o = owner[I[t]];
    if (o < 0 || owner[I[t + 1]] !== o || owner[I[t + 2]] !== o) continue;
    const T0 = tubes[o];
    if (at[I[t]] < 0 || at[I[t + 1]] < 0 || at[I[t + 2]] < 0) {
      T0.caps.push(t);
      continue;
    }
    const T = tubes[o],
      q = [at[I[t]], at[I[t + 1]], at[I[t + 2]]],
      r = q.map((v) => v >> 6),
      c = q.map((v) => v & 63);
    if (!T.seam && Math.max(...c) - Math.min(...c) > 1) for (let e = 0; e < 3; e++) if (c[e] === 0) c[e] = T.cols;
    const r0 = Math.min(...r),
      c0 = Math.min(...c);
    if (Math.max(...r) - r0 !== 1 || Math.max(...c) - c0 !== 1) continue;
    const has = (dr, dc) =>
      (r[0] === r0 + dr && c[0] === c0 + dc) ||
      (r[1] === r0 + dr && c[1] === c0 + dc) ||
      (r[2] === r0 + dr && c[2] === c0 + dc);
    T.diag[r0 * T.cols + c0] = has(0, 0) && has(1, 1) ? 1 : 0;
    const w = (c[1] - c[0]) * (r[2] - r[0]) - (r[1] - r[0]) * (c[2] - c[0]);
    T.flip += w > 0 ? 1 : -1;
    T.tris.push(t);
  }
  return tubes.filter((T) => T.tris.length === (T.rows - 1) * T.cols * 2);
}

const cr = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

export function buildTubes(M, nH, nI, opt = {}) {
  const A = M.att,
    srcU = new Uint32Array(M.src.buffer, M.src.byteOffset, M.src.length);
  const tubes = findTubes(A, M.idx, M.n, nH, nI);
  let nv = 0,
    ni = 0,
    nodes = 0;
  for (const T of tubes) {
    if (T.fam === 'finger') {
      T.su = 2;
      T.sv = 2;
      T.span = 8;
    } else {
      T.su = 4;
      T.sv = 4;
      T.span = T.rows - 1;
    }
    T.nl = T.su === 4 ? 2 : 1;
    T.W = T.cols * T.su + 1;
    T.H = (T.rows - 1) * T.sv + 1;
    T.v0 = nv;
    nv += T.W * T.H;
    T.c0 = nv;
    T.ncaps = T.caps ? T.caps.length * 3 : 0;
    nv += T.ncaps;
    T.nc = Math.ceil((T.rows - 1) / T.span);
    T.n0 = nodes;
    nodes += T.nc + 1;
    ni += (T.rows - 1) * T.cols * 6 * (T.su === 4 ? 21 : 5) + (T.caps ? T.caps.length * 9 : 0);
  }
  const rec = new Uint32Array(nv * 12),
    att = new Float32Array(nv * 20),
    idx = new Uint32Array(ni);
  let q = 0;
  const clusters = [];
  const gainF = opt.finger ?? 1,
    gainC = opt.claw ?? 1;
  for (const T of tubes) {
    const { rows, cols, V, su, sv, W, H } = T,
      C1 = cols + 1;
    const P = (r, c, d) => A[V[clamp(r, 0, rows - 1) * C1 + (((c % cols) + cols) % cols)] * 20 + d];
    const cen = [],
      arc = [0],
      gir = [];
    for (let r = 0; r < rows; r++) {
      const m = [0, 0, 0];
      let g = 0;
      for (let c = 0; c < cols; c++) {
        for (let d = 0; d < 3; d++) m[d] += P(r, c, d) / cols;
        g += Math.hypot(P(r, c, 0) - P(r, c + 1, 0), P(r, c, 1) - P(r, c + 1, 1), P(r, c, 2) - P(r, c + 1, 2));
      }
      cen.push(m);
      gir.push(g);
      if (r) arc.push(arc[r - 1] + Math.hypot(m[0] - cen[r - 1][0], m[1] - cen[r - 1][1], m[2] - cen[r - 1][2]));
    }
    const L = arc[rows - 1],
      sm = gir.map((_, r) => {
        let a = 0;
        for (let k = -3; k <= 3; k++) a += gir[clamp(r + k, 0, rows - 1)];
        return a / 7;
      });
    const along = (arr) => (u) => {
      let lo = 1,
        hi = rows - 1;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (arc[m] < u) lo = m + 1;
        else hi = m;
      }
      return mix(arr[lo - 1], arr[lo], sat((u - arc[lo - 1]) / Math.max(1e-6, arc[lo] - arc[lo - 1])));
    };
    let F,
      turn,
      claw = null;
    if (T.fam === 'finger') {
      F = fingerField(T.f & 3, L, [arc[24], arc[48]], along(sm.map((g) => Math.max(g, 0.12))), 977 + T.f * 7919);
      const flip = A[V[0] * 20 + 19] < 0;
      turn = (r, x) => (flip ? 1 - x / cols : x / cols);
    } else {
      const i0 = V[C1 * (rows >> 1)] * 20,
        e1 = A[i0 + 7];
      const tt = Array.from({ length: rows }, (_, r) => A[V[r * C1] * 20 + 12]);
      const broken = tt[rows - 1] < 0.95,
        spur = A[i0 + 11] === 15;
      claw = {
        s: A[i0 + 14],
        seed: 31 + T.f * 101,
        broken: broken || e1 > 9,
        from: spur ? 0.45 : broken ? 0.55 : T.foot ? 0.3 : 0.44,
        floor: T.foot ? Math.min(...cen.map((c) => c[1])) : undefined,
        gain: gainC,
      };
      const an = new Float32Array(rows * C1);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = V[r * C1 + c] * 20;
          let a = Math.atan2(A[i + 15], A[i + 13]);
          if (c) a = an[r * C1 + c - 1] + wrapA(a - an[r * C1 + c - 1]);
          an[r * C1 + c] = a;
        }
        an[r * C1 + cols] = an[r * C1] + TAU * Math.sign(an[r * C1 + cols - 1] - an[r * C1] || 1);
      }
      an.copyWithin(0, C1, 2 * C1);
      an.copyWithin((rows - 1) * C1, (rows - 2) * C1, (rows - 1) * C1);
      turn = (r, x) => {
        const c = Math.min(cols - 1, x | 0);
        return mix(an[r * C1 + c], an[r * C1 + c + 1], x - c) / TAU;
      };
    }
    const N = W * H,
      base = new Float32Array(N * 3),
      pos = new Float32Array(N * 3),
      nrm = new Float32Array(N * 3),
      hh = new Float32Array(N),
      wear = new Float32Array(N),
      ang = new Float32Array(claw ? N : 0),
      rowArc = new Float32Array(H);
    const gain = T.fam === 'finger' ? gainF : gainC;
    for (let j = 0; j < H; j++) {
      const r = Math.min(rows - 2, (j / sv) | 0),
        fy = (j - r * sv) / sv,
        u = mix(arc[r], arc[r + 1], fy);
      rowArc[j] = u;
      for (let i = 0; i < W; i++) {
        const c = Math.min(cols - 1, (i / su) | 0),
          fx = (i - c * su) / su,
          v = j * W + i,
          o = (T.v0 + v) * 12;
        const a = V[r * C1 + c],
          b = V[r * C1 + c + 1],
          cc = V[(r + 1) * C1 + c],
          d = V[(r + 1) * C1 + c + 1];
        let p0, p1, p2, w1, w2;
        if (!T.diag[r * cols + c]) {
          if (fx + fy <= 1) {
            p0 = a;
            p1 = b;
            p2 = cc;
            w1 = fx;
            w2 = fy;
          } else {
            p0 = d;
            p1 = cc;
            p2 = b;
            w1 = 1 - fx;
            w2 = 1 - fy;
          }
        } else if (fx >= fy) {
          p0 = a;
          p1 = b;
          p2 = d;
          w1 = fx - fy;
          w2 = fy;
        } else {
          p0 = a;
          p1 = d;
          p2 = cc;
          w1 = fx;
          w2 = fy - fx;
        }
        const w0 = 1 - w1 - w2;
        rec[o] = p0;
        rec[o + 1] = p1;
        rec[o + 2] = p2;
        rec[o + 3] = (Math.round(w1 * 65535) | (Math.round(w2 * 65535) << 16)) >>> 0;
        const ao = (T.v0 + v) * 20;
        for (let k = 0; k < 20; k++) att[ao + k] = A[p0 * 20 + k] * w0 + A[p1 * 20 + k] * w1 + A[p2 * 20 + k] * w2;
        att[ao + 11] = A[p0 * 20 + 11];
        for (let k = 0; k < 3; k++) {
          base[v * 3 + k] = att[ao + k];
          const row = (rr) => cr(P(rr, c - 1, k), P(rr, c, k), P(rr, c + 1, k), P(rr, c + 2, k), fx);
          const m1 = row(r),
            m2 = row(r + 1),
            m0 = r > 0 ? row(r - 1) : 2 * m1 - m2,
            m3 = r + 2 < rows ? row(r + 2) : 2 * m2 - m1;
          pos[v * 3 + k] = cr(m0, m1, m2, m3, fy);
        }
        let nl = Math.hypot(att[ao + 4], att[ao + 5], att[ao + 6]) || 1;
        for (let k = 0; k < 3; k++) nrm[v * 3 + k] = att[ao + 4 + k] / nl;
        const x = i / su,
          tc = turn(r, x),
          tc2 = turn(r + 1, x),
          tcur = tc + (wrapA((tc2 - tc) * TAU) / TAU) * fy;
        if (claw) {
          ang[v] = tcur * TAU;
          const k = ss(0, 0.1, u / L) * ss(1, 0.94, u / L);
          for (let e = 0; e < 3; e++) pos[v * 3 + e] = mix(base[v * 3 + e], pos[v * 3 + e], k);
          continue;
        }
        const sm_ = ss(0, 0.04, u / L) * ss(1, 0.96, u / L);
        for (let k = 0; k < 3; k++) pos[v * 3 + k] = mix(base[v * 3 + k], pos[v * 3 + k], sm_);
        hh[v] = F.at(F.h, u, tcur) * gain;
        wear[v] = F.at(F.wear, u, tcur);
      }
    }
    const dir = new Float32Array(N * 3);
    let shaped = null;
    if (claw) {
      shaped = shapeClaw({ ...claw, pos, ang, arc: rowArc, W, H });
      hh.set(shaped.hh);
      wear.set(shaped.wear);
    } else
      for (let j = 0; j < H; j++) {
        const m = [0, 0, 0];
        for (let i = 0; i < W - 1; i++) for (let k = 0; k < 3; k++) m[k] += pos[(j * W + i) * 3 + k] / (W - 1);
        for (let i = 0; i < W; i++) {
          const v = (j * W + i) * 3;
          let x = pos[v] - m[0],
            y = pos[v + 1] - m[1],
            z = pos[v + 2] - m[2];
          const l = Math.hypot(x, y, z) || 1;
          x = x / l + nrm[v];
          y = y / l + nrm[v + 1];
          z = z / l + nrm[v + 2];
          const l2 = Math.hypot(x, y, z) || 1;
          dir[v] = x / l2;
          dir[v + 1] = y / l2;
          dir[v + 2] = z / l2;
        }
      }
    const id = (i, j) => clamp(j, 0, H - 1) * W + (((i % (W - 1)) + (W - 1)) % (W - 1));
    const cav = new Float32Array(N),
      R1 = su;
    for (let j = 0; j < H; j++) {
      const sc =
        T.fam === 'finger'
          ? 1 / (0.012 + (0.07 * gir[Math.min(rows - 1, (j / sv) | 0)]) / Math.PI)
          : 1 / (0.004 + (0.14 * gir[Math.min(rows - 1, (j / sv) | 0)]) / TAU);
      for (let i = 0; i < W; i++) {
        let s = 0;
        for (let k = 1; k <= 2; k++) {
          const e = k * R1;
          s +=
            hh[id(i - e, j)] +
            hh[id(i + e, j)] +
            hh[id(i, j - e)] +
            hh[id(i, j + e)] +
            hh[id(i - e, j - e)] +
            hh[id(i + e, j + e)] +
            hh[id(i - e, j + e)] +
            hh[id(i + e, j - e)];
        }
        const e = (hh[j * W + i] - s / 16) * sc + (claw ? Math.min(0, hh[j * W + i]) * sc * 0.5 : 0);
        cav[j * W + i] = e / (1 + 0.5 * Math.abs(e));
      }
    }
    const fin = shaped ? shaped.fin : new Float32Array(N * 3);
    if (!shaped)
      for (let v = 0; v < N * 3; v++) {
        const w = (v / 3) | 0;
        fin[v] = pos[v] + dir[v] * hh[w];
      }
    const gn = (S, i, j, out) => {
      const a = id(i - 1, j) * 3,
        b = id(i + 1, j) * 3,
        c = id(i, j - 1) * 3,
        d = id(i, j + 1) * 3;
      const ux = S[b] - S[a],
        uy = S[b + 1] - S[a + 1],
        uz = S[b + 2] - S[a + 2],
        vx = S[d] - S[c],
        vy = S[d + 1] - S[c + 1],
        vz = S[d + 2] - S[c + 2];
      let x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      const l = Math.hypot(x, y, z) || 1;
      out[0] = x / l;
      out[1] = y / l;
      out[2] = z / l;
    };
    const g0 = [0, 0, 0],
      g1 = [0, 0, 0],
      slope = opt.slopeF ?? 1.3;
    let csg = 0;
    if (claw) {
      for (let i = 0; i < W; i++) {
        const v3 = ((H >> 1) * W + i) * 3;
        gn(pos, i, H >> 1, g0);
        csg += g0[0] * nrm[v3] + g0[1] * nrm[v3 + 1] + g0[2] * nrm[v3 + 2];
      }
      csg = csg < 0 ? -1 : 1;
    }
    const smoothN = (S, hard) => {
      const CN = new Float32Array(N * 3);
      for (let j = 0; j < H; j++)
        for (let i = 0; i < W; i++) {
          gn(S, hard ? i + shaped.ridge[i] : i, j, g1);
          for (let e = 0; e < 3; e++) CN[(j * W + i) * 3 + e] = csg * g1[e];
        }
      const sd = (v) => shaped.sideOf[v % W];
      for (let it = 0; it < 2; it++) {
        const o = CN.slice();
        for (let j = 0; j < H; j++)
          for (let i = 0; i < W; i++) {
            const v = j * W + i,
              acc = [0, 0, 0];
            const ra = it ? 0 : 1;
            for (let b = -2; b <= 2; b++)
              for (let a = -ra; a <= ra; a++) {
                const w = id(i + a, j + b);
                if (hard && a && sd(w) !== sd(v) && Math.abs(wrapA(ang[v])) < 1.5) continue;
                const wt = (3 - Math.abs(b)) * (2 - Math.abs(a));
                for (let e = 0; e < 3; e++) acc[e] += wt * o[w * 3 + e];
              }
            const l = Math.hypot(acc[0], acc[1], acc[2]) || 1;
            for (let e = 0; e < 3; e++) CN[v * 3 + e] = acc[e] / l;
          }
      }
      return CN;
    };
    const CN = claw ? smoothN(fin, true) : null,
      C0 = claw ? smoothN(pos, false) : null;
    const err1 = new Float32Array(T.nc),
      err0 = new Float32Array(T.nc),
      cnt = new Float32Array(T.nc);
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const v = j * W + i,
          o = (T.v0 + v) * 12,
          v3 = v * 3;
        gn(pos, i, j, g0);
        gn(fin, i, j, g1);
        const sg = claw ? csg : g0[0] * nrm[v3] + g0[1] * nrm[v3 + 1] + g0[2] * nrm[v3 + 2] < 0 ? -1 : 1;
        let nx = nrm[v3] + sg * (g1[0] - g0[0]) * slope,
          ny = nrm[v3 + 1] + sg * (g1[1] - g0[1]) * slope,
          nz = nrm[v3 + 2] + sg * (g1[2] - g0[2]) * slope;
        if (claw) {
          const k = ss(0, 0.3, shaped.share[v]) * 1.4;
          nx = nrm[v3] + (CN[v3] - C0[v3]) * k;
          ny = nrm[v3 + 1] + (CN[v3 + 1] - C0[v3 + 1]) * k;
          nz = nrm[v3 + 2] + (CN[v3 + 2] - C0[v3 + 2]) * k;
        }
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l;
        ny /= l;
        nz /= l;
        const ax = nrm[v3 + 1] * nz - nrm[v3 + 2] * ny,
          ay = nrm[v3 + 2] * nx - nrm[v3] * nz,
          az = nrm[v3] * ny - nrm[v3 + 1] * nx,
          aw = 1 + nrm[v3] * nx + nrm[v3 + 1] * ny + nrm[v3 + 2] * nz,
          al = Math.hypot(ax, ay, az, aw) || 1;
        const ox = fin[v3] - base[v3],
          oy = fin[v3 + 1] - base[v3 + 1],
          oz = fin[v3 + 2] - base[v3 + 2];
        rec[o + 4] = p16(ox, oy);
        rec[o + 5] = p16(oz, cav[v]);
        rec[o + 6] = p8(ax / al, ay / al, az / al, wear[v]);
        let m0 = v,
          m1 = v;
        const oi = i & 1,
          oj = j & 1;
        if (T.nl < 2) {
        } else if (oi && !oj) {
          m0 = v - 1;
          m1 = v + 1;
        } else if (!oi && oj) {
          m0 = v - W;
          m1 = v + W;
        } else if (oi && oj) {
          m0 = v - W + 1;
          m1 = v + W - 1;
        }
        rec[o + 7] = T.v0 + m0;
        rec[o + 8] = T.v0 + m1;
        const rr = j / sv,
          k = Math.min(T.nc - 1, (rr / T.span) | 0);
        rec[o + 9] = T.n0 + k;
        rec[o + 10] = p16((rr - k * T.span) / Math.min(T.span, rows - 1 - k * T.span), T.fam === 'finger' ? 1 : 0);
        const e1 = claw ? 2 * Math.abs(hh[v]) + 0.3 * Math.hypot(ox, oy, oz) : Math.hypot(ox, oy, oz);
        err1[k] += e1 * e1;
        cnt[k]++;
        if (m0 !== m1) {
          let e = 0;
          for (let d = 0; d < 3; d++) {
            const z =
              fin[v3 + d] -
              0.5 * (fin[m0 * 3 + d] + fin[m1 * 3 + d]) -
              (base[v3 + d] - 0.5 * (base[m0 * 3 + d] + base[m1 * 3 + d]));
            e += z * z;
          }
          err0[k] += e * 1.33;
        }
      }
    const ccw = T.flip > 0;
    const quad = (i, j, s, dg) => {
      const a = T.v0 + j * W + i,
        b = a + s,
        c = a + s * W,
        d = c + s;
      const tri = (x, y, z) => {
        idx[q++] = x;
        if (ccw) {
          idx[q++] = y;
          idx[q++] = z;
        } else {
          idx[q++] = z;
          idx[q++] = y;
        }
      };
      if (dg) {
        tri(a, b, d);
        tri(a, d, c);
      } else {
        tri(a, b, c);
        tri(b, d, c);
      }
    };
    if (T.caps)
      T.caps.forEach((t, c) => {
        for (let e = 0; e < 3; e++) {
          const v = T.c0 + c * 3 + e,
            o = v * 12,
            i = M.idx[t + e];
          rec[o] = rec[o + 1] = rec[o + 2] = i;
          rec[o + 7] = rec[o + 8] = v;
          rec[o + 9] = T.n0;
          att.set(A.subarray(i * 20, i * 20 + 20), v * 20);
        }
      });
    for (let k = 0; k < T.nc; k++) {
      const r0 = k * T.span,
        r1 = Math.min(rows - 1, r0 + T.span),
        lv = [];
      for (let l = 0; l <= T.nl; l++) {
        const s = 1 << l,
          f0 = q;
        for (let j = r0 * sv; j < r1 * sv; j += s)
          for (let i = 0; i < W - 1; i += s) quad(i, j, s, l === T.nl ? T.diag[(j / sv) * cols + i / su] : 0);
        if (T.caps) for (let c = 0; c < T.caps.length * 3; c++) idx[q++] = T.c0 + c;
        lv.push({ first: f0, n: q - f0 });
      }
      const e1 = Math.sqrt(err1[k] / cnt[k]) * 2,
        e0 = Math.sqrt(err0[k] / cnt[k]) * 2;
      clusters.push({
        tube: tubes.indexOf(T),
        fam: T.fam,
        k,
        lv,
        e: [T.nl < 2 ? 0 : Math.min(e0, e1), e1],
        n0: T.n0 + k,
        r0,
        r1,
      });
    }
    T.nodes = [];
    for (let k = 0; k <= T.nc; k++) {
      const r = Math.min(rows - 1, k * T.span),
        i = V[r * C1];
      T.nodes.push({ r, p: cen[r], b: srcU[i * 16 + 8] & 255, rad: gir[r] / TAU });
    }
    T.hide = T.all ? Int32Array.from(T.all) : V.slice();
    T.L = L;
    T.arc = arc;
    T.rad = Math.max(...gir) / TAU;
  }
  return {
    tubes: tubes.map(({ V, diag, tris, caps, all, ...t }) => ({ ...t, coarse: tris.length })),
    rec,
    att,
    idx: idx.subarray(0, q),
    nv,
    nodes,
    clusters,
  };
}
