//
//
//
import { add, sub, mul, madd, dot, cross, len, norm, clamp, ap, apT } from './math.js';
import { ALL, fi, chain, S0, DS, NS } from './rig.js';
import { B_DIG, B_WR } from './mesh.js';
import { gloveBody } from './clear.js';
import { gather } from './wind.js';
import { depthGrid, intoGrid } from './volume.js';

const H0 = { d: 0, x: 0, y: 0, z: 0, t: -1 };
const SQ = (v) => v * v;

/*                                                                        */
export function piecesOf(g, R) {
  if (R.piece) return R.piece;
  const out = new Int8Array(g.n).fill(-1),
    al = new Float32Array(g.n);
  for (const i of R.uniq) {
    const acc = [0, 0, 0, 0, 0],
      at = [0, 0, 0, 0, 0];
    for (let j = 0; j < 4; j++) {
      const b = g.bi[i * 4 + j],
        w = g.bw[i * 4 + j];
      if (w > 0 && b >= B_DIG && b < B_WR) {
        const k = Math.floor((b - B_DIG) / NS);
        acc[k] += w;
        at[k] += w * (S0 + ((b - B_DIG) % NS) * DS);
      }
    }
    let k = 0;
    for (let q = 1; q < 5; q++) if (acc[q] > acc[k]) k = q;
    if (acc[k] < 0.5) continue;
    const s = at[k] / acc[k],
      J = ALL[k].J;
    al[i] = s;
    if (k ? s < 0.004 : s < 0.03) continue;
    out[i] = k * 3 + (s < J[1] ? 0 : s < J[2] ? 1 : 2);
  }
  R.along = al;
  return (R.piece = out);
}

const frames = (ch, H, S) =>
  [0, 1, 2].map((s) => {
    const Q = ch.R[s];
    return [ap(H, Q[0]), ap(H, Q[1]), ap(H, Q[2]), add(S, ap(H, ch.P[s]))];
  });

/*                                                                                                   */
export function pieces(X, R, r, only = null, spacing = 0.005) {
  const g = X.g,
    pc = piecesOf(g, R),
    P = X.sk.cP,
    B = gloveBody(g),
    F = B.F,
    { H, S } = r;
  const want = (k) => !only || only.includes(k);
  const out = { palm: [], dig: [[], [], [], [], []], vol: [[], [], [], [], []], pv: null },
    seen = new Set();
  const FR = r.chains.map((ch) => frames(ch, H, S));
  const loc = (f, x, y, z) => {
    const a = x - f[3][0],
      b = y - f[3][1],
      c = z - f[3][2];
    return [
      f[0][0] * a + f[0][1] * b + f[0][2] * c,
      f[1][0] * a + f[1][1] * b + f[1][2] * c,
      f[2][0] * a + f[2][1] * b + f[2][2] * c,
    ];
  };
  const PF = [H[0], H[1], H[2], S];
  const take = (i, x, y, z) => {
    const q = pc[i],
      k = q < 0 ? -1 : (q / 3) | 0;
    if (!want(k) || (q < 0 && R.part[i] === 6)) return;
    const key =
      ((Math.floor(x / spacing) + 500) * 1e6 + (Math.floor(y / spacing) + 500) * 1e3 + Math.floor(z / spacing) + 500) *
        20 +
      q +
      1;
    if (seen.has(key)) return;
    seen.add(key);
    if (q < 0) {
      out.palm.push(loc(PF, x, y, z));
      return;
    }
    const l = loc(FR[k][q % 3], x, y, z);
    out.dig[k].push([q % 3, l[0], l[1], l[2]]);
  };
  for (const i of R.uniq) take(i, P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
  for (let j = 0; j < F.n; j++) {
    const a = F.T[j * 3],
      b = F.T[j * 3 + 1],
      c = F.T[j * 3 + 2],
      u = F.W[j * 2],
      v = F.W[j * 2 + 1],
      w = 1 - u - v;
    take(
      w > u && w > v ? a : u > v ? b : c,
      P[a * 3] * w + P[b * 3] * u + P[c * 3] * v,
      P[a * 3 + 1] * w + P[b * 3 + 1] * u + P[c * 3 + 1] * v,
      P[a * 3 + 2] * w + P[b * 3 + 2] * u + P[c * 3 + 2] * v,
    );
  }
  gather(B.topo, P, B.V);
  B.S.update(B.V);
  const own = (R.tpiece ||= Int8Array.from({ length: B.S.nt }, (_, t) => {
    const v = B.S.I[t * 3];
    return v < B.topo.nv ? pc[g.weld[B.topo.src[v]]] : -1;
  }));
  for (let k = 0; k < 5; k++) {
    if (!want(k)) continue;
    const ch = r.chains[k];
    for (let s = 0; s < 3; s++) {
      const L = len(sub(ch.P[s + 1], ch.P[s])),
        w = k ? 0.022 : 0.026,
        id = k * 3 + s;
      const G = depthGrid(
        B,
        FR[k][s],
        [-w, -w, s ? -0.014 : k ? 0 : 0.02],
        [w, w, L + 0.014],
        0.003,
        (x, y, z, t) => t >= 0 && own[t] === id,
      );
      if (G) out.vol[k].push({ s, G });
    }
  }
  if (want(-1))
    out.pv = depthGrid(B, PF, [-0.08, -0.075, 0.01], [0.1, 0.04, 0.14], 0.003, (x, y, z, t) => t < 0 || own[t] < 0);
  return out;
}

const A = { pen: 0, deep: 0 };
function dig(px, C, k, c, H, S, W, allow, acc) {
  const ch = chain(k, c),
    F = frames(ch, H, S),
    pts = px.dig[k],
    mn = [1, 1, 1];
  let pen = 0,
    deep = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i],
      [a, b, e, o] = F[p[0]],
      x = p[1],
      y = p[2],
      z = p[3];
    const d = W.d(
      o[0] + a[0] * x + b[0] * y + e[0] * z,
      o[1] + a[1] * x + b[1] * y + e[1] * z,
      o[2] + a[2] * x + b[2] * y + e[2] * z,
    );
    if (d < mn[p[0]]) mn[p[0]] = d;
    if (d < -allow) {
      const v = (-allow - d) * 1000;
      pen += v * v;
      if (v > deep) deep = v;
    }
  }
  pen = (pen / Math.max(1, pts.length)) * 60;
  A.pen = 0;
  A.deep = 0;
  for (const q of px.vol[k]) intoGrid(q.G, F[q.s], C, allow, A);
  acc.pen = pen + A.pen * 0.5;
  acc.deep = Math.max(deep, A.deep);
  acc.mn = mn;
  acc.ch = ch;
  return acc;
}
function palm(px, C, H, S, W, allow) {
  let pen = 0,
    deep = 0,
    mn = 1;
  for (const p of px.palm) {
    const d = W.d(
      S[0] + H[0][0] * p[0] + H[1][0] * p[1] + H[2][0] * p[2],
      S[1] + H[0][1] * p[0] + H[1][1] * p[1] + H[2][1] * p[2],
      S[2] + H[0][2] * p[0] + H[1][2] * p[1] + H[2][2] * p[2],
    );
    if (d < mn) mn = d;
    if (d < -allow) {
      const v = (-allow - d) * 1000;
      pen += v * v;
      if (v > deep) deep = v;
    }
  }
  A.pen = 0;
  A.deep = 0;
  if (px.pv) intoGrid(px.pv, [H[0], H[1], H[2], S], C, allow, A);
  deep = Math.max(deep, A.deep);
  return { e: (pen / Math.max(1, px.palm.length)) * 150 + A.pen * 0.5 + 6 * deep * deep, deep, mn };
}

function descend(c, dof, lo, hi, cost, steps, pairs = []) {
  let best = cost();
  for (const s of steps)
    for (let it = 0; it < 8; it++) {
      let mv = false;
      for (let i = 0; i < dof.length; i++) {
        const j = dof[i],
          v0 = c[j];
        for (const sg of [-1, 1]) {
          c[j] = clamp(v0 + sg * s, lo[i], hi[i]);
          if (c[j] === v0) continue;
          const e = cost();
          if (e < best - 1e-6) {
            best = e;
            mv = true;
            break;
          }
          c[j] = v0;
        }
      }
      for (const [a, b, m] of pairs) {
        const ja = dof[a],
          jb = dof[b],
          va = c[ja],
          vb = c[jb];
        for (const sg of [-1, 1]) {
          c[ja] = clamp(va + sg * s, lo[a], hi[a]);
          c[jb] = clamp(vb + sg * s * m, lo[b], hi[b]);
          const e = cost();
          if (e < best - 1e-6) {
            best = e;
            mv = true;
            break;
          }
          c[ja] = va;
          c[jb] = vb;
        }
      }
      if (!mv) break;
    }
  return best;
}

/*                                                                     */
export function measure(X, R, C, W) {
  const g = X.g,
    pc = piecesOf(g, R),
    P = X.sk.cP,
    B = gloveBody(g),
    S = B.S,
    F = B.F;
  gather(B.topo, P, B.V);
  S.update(B.V);
  const own = (R.tpiece ||= Int8Array.from({ length: S.nt }, (_, t) => {
    const v = S.I[t * 3];
    return v < B.topo.nv ? pc[g.weld[B.topo.src[v]]] : -1;
  }));
  const per = [0, 0, 0, 0, 0, 0],
    sum = [0, 0, 0, 0, 0, 0],
    gap = [1, 1, 1, 1, 1, 1];
  const put = (q, d) => {
    const k = q < 0 ? 5 : (q / 3) | 0,
      v = d * 1000;
    if (v > per[k]) per[k] = v;
    sum[k] += v * v;
  };
  const b = S.box(),
    { pts, st, c, n } = C;
  for (let j = 0; j < n; j++) {
    const x = c[j * 4],
      y = c[j * 4 + 1],
      z = c[j * 4 + 2],
      r = c[j * 4 + 3];
    if (x + r < b[0] || y + r < b[1] || z + r < b[2] || x - r > b[3] || y - r > b[4] || z - r > b[5]) continue;
    if (st[j + 1] - st[j] > 4 && S.near(x, y, z, r, H0, 0).t < 0 && !S.inside(x, y, z)) continue;
    for (let i = st[j] * 3; i < st[j + 1] * 3; i += 3) {
      if (!S.inside(pts[i], pts[i + 1], pts[i + 2])) continue;
      const h = S.near(pts[i], pts[i + 1], pts[i + 2], 0.05, H0, 0);
      if (h.t >= 0) put(own[h.t], h.d);
    }
  }
  const vd = (R.vd2 ||= new Float32Array(g.n));
  for (const i of R.uniq) {
    const d = (vd[i] = W.d(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])),
      q = pc[i],
      k = q < 0 ? 5 : (q / 3) | 0;
    if (d < gap[k] && (q < 0 || q % 3)) gap[k] = d;
    if (d < 0) put(q, -d);
  }
  for (let j = 0; j < F.n; j += 2) {
    const a = F.T[j * 3],
      bb = F.T[j * 3 + 1],
      cc = F.T[j * 3 + 2];
    if (vd[a] > 0.012 && vd[bb] > 0.012 && vd[cc] > 0.012) continue;
    const u = F.W[j * 2],
      v = F.W[j * 2 + 1],
      w = 1 - u - v,
      d = W.d(
        P[a * 3] * w + P[bb * 3] * u + P[cc * 3] * v,
        P[a * 3 + 1] * w + P[bb * 3 + 1] * u + P[cc * 3 + 1] * v,
        P[a * 3 + 2] * w + P[bb * 3 + 2] * u + P[cc * 3 + 2] * v,
      );
    const q = pc[a],
      k = q < 0 ? 5 : (q / 3) | 0;
    if (d < gap[k] && (q < 0 || q % 3)) gap[k] = d;
    if (d < 0) put(q, -d);
  }
  return { per, sum, gap, deep: Math.max(...per) };
}

/* 
                                                                                  
                                                    
 */
export function fitHold(X, R, st, skin, C, W, o = {}) {
  const c0 = Float64Array.from(o.ref || st.c),
    most = o.most ?? 0.022,
    allow = o.allow ?? 0.0012,
    prior = o.prior ?? 0.12,
    pa = o.palm ?? allow;
  const G = st.contact,
    F = G.F,
    axis = F.R[0],
    over = norm(cross(axis, [0, 1, 0])),
    up = cross(over, axis);
  const r0 = skin(c0, [0, 0, 0]),
    H = r0.H,
    S = r0.S.slice();
  const shiftOf = (l) => ap(H, l); //
  const acc = {};
  //
  let px = o.px;
  if (!px) {
    const co = Float64Array.from(c0);
    for (let i = 0; i < 4; i++) {
      const q = fi(i);
      co[q] = [14, 4, -4, -14][i];
      co[q + 1] = 35;
      co[q + 2] = 15;
      co[q + 3] = 10;
    }
    co[0] = 50;
    co[1] = 40;
    co[3] = 10;
    co[4] = 10;
    co[5] = 0;
    px = pieces(X, R, skin(co, [0, 0, 0]));
  }
  const base = px;
  const pull = (m, w) => (m <= 0 ? 0 : w * (m < 6 ? m * m : 36 + 12 * (Math.min(m, 40) - 6)));
  const barAt = (t) => sub(F.o, apT(H, t)); //
  const fLim = (k) => {
    const q = fi(k - 1),
      a = c0[q + 1],
      b = c0[q + 2],
      e = c0[q + 3];
    if (k === 1 && o.index)
      return {
        dof: [q + 1, q + 2, q + 3, q],
        lo: [a - o.index, b - o.index, e - o.index, c0[q] - 3],
        hi: [a + 20, b + 20, e + 10, c0[q] + 4],
      };
    return {
      dof: [q + 1, q + 2, q + 3, q],
      lo: [
        Math.min(a, Math.max(o.mcpLo ?? 0, a - 60)),
        Math.min(b, Math.max(10, b - 60)),
        Math.min(e, Math.max(5, e - 40)),
        c0[q] - (o.spread ?? 6),
      ],
      hi: [
        Math.max(a, Math.min(100, a + 30)),
        Math.max(b, Math.min(115, b + 35)),
        Math.max(e, Math.min(85, e + 25)),
        c0[q] + (o.spread ?? 6),
      ],
    };
  };
  const TR = [30, 25, 20, 50, 50, 30],
    tLim = {
      dof: [0, 1, 2, 3, 4, 5],
      lo: [-5, 5, 15, -10, -10, -40].map((v, i) => Math.min(Math.max(v, c0[i] - TR[i]), c0[i])),
      hi: [70, 80, 85, 75, 85, 40].map((v, i) => Math.max(Math.min(v, c0[i] + TR[i]), c0[i])),
    };
  //
  const form = (c, q) => {
    const a = c[q + 1],
      b = c[q + 2],
      e = c[q + 3],
      top = Math.max(0.9 * b, c0[q + 3] - c0[q + 2] + b);
    let k = 0.2 * SQ(e - 0.7 * b) + 3 * SQ(Math.max(0, e - top));
    if (o.curl)
      k +=
        o.curl * (SQ(Math.max(0, c0[q + 1] + c0[q + 2] + c0[q + 3] - a - b - e)) + SQ(Math.max(0, c0[q + 1] - 10 - a)));
    return k;
  };
  const fingerCost = (P, k, c, t, nb) => {
    const q = fi(k - 1),
      Sx = add(S, t),
      O = barAt(t),
      L = fLim(k);
    return () => {
      const ix = k === 1 && o.index;
      dig(P, C, k, c, H, Sx, W, ix ? o.give : allow, acc);
      let e = acc.pen * 4 + 8 * SQ(acc.deep);
      e += pull(acc.mn[1] * 1000, 2) + pull(acc.mn[2] * 1000, 3) + pull(acc.mn[0] * 1000, 0.7);
      for (let i = 0; i < 4; i++) e += prior * (i === 3 ? 3 : 1) * SQ(c[L.dof[i]] - c0[L.dof[i]]);
      const f1 = dot(sub(acc.ch.P[1], O), over);
      if (f1 < 0.004) e += 2000 + 10 * SQ((0.004 - f1) * 1000);
      e += form(c, q);
      if (nb) for (let i = 0; i < 3; i++) e += 0.06 * SQ(c[q + 1 + i] - c0[q + 1 + i] - nb[i]);
      return e;
    };
  };
  const fitFinger = (P, k, c, t, nb, wide) => {
    const L = fLim(k),
      cost = fingerCost(P, k, c, t, nb),
      [ja, jb, je] = L.dof;
    let best = { e: cost(), v: [c[ja], c[jb], c[je]] };
    if (wide) {
      const st = wide === 2 ? 14 : 9;
      for (let a = L.lo[0]; a <= L.hi[0] + 1; a += st)
        for (let b = L.lo[1]; b <= L.hi[1] + 1; b += st * 1.3)
          for (const m of [0.55, 0.85]) {
            c[ja] = a;
            c[jb] = b;
            c[je] = clamp(b * m, L.lo[2], L.hi[2]);
            const e = cost();
            if (e < best.e) best = { e, v: [a, b, c[je]] };
          }
      [c[ja], c[jb], c[je]] = best.v;
    }
    return descend(c, L.dof, L.lo, L.hi, cost, wide === 2 ? [7, 3.5] : wide ? [6, 3, 1.5, 0.75] : [4, 2, 1], [
      [0, 1, -1],
      [0, 1, 1],
      [1, 2, -1],
      [1, 2, 1],
    ]);
  };
  const tip0 = chain(0, c0).P[3];
  const thumbCost = (P, c, t) => {
    const Sx = add(S, t),
      goal = sub(tip0, apT(H, t)),
      others = [];
    for (const k of [1, 2]) {
      const ch = chain(k, c);
      for (let s = 1; s < 3; s++)
        for (const u of [0.3, 0.7, 1]) others.push(add(ch.P[s], mul(sub(ch.P[s + 1], ch.P[s]), u)));
    }
    return () => {
      dig(P, C, 0, c, H, Sx, W, allow, acc);
      let e = acc.pen * 4 + 8 * SQ(acc.deep) + pull(Math.min(acc.mn[1], acc.mn[2]) * 1000, 3);
      for (let i = 0; i < 6; i++) e += prior * 0.5 * SQ(c[i] - c0[i]);
      const ch = acc.ch;
      e += 0.15 * SQ(len(sub(ch.P[3], goal)) * 1000);
      for (const p of [ch.P[2], madd(ch.P[2], ch.R[2][2], 0.018)]) {
        let h = 0;
        for (const f of others) h = Math.min(h, (len(sub(p, f)) - 0.022) * 1000);
        e += 2 * h * h;
      }
      return e;
    };
  };
  const fitThumb = (P, c, t, wide) => {
    const cost = thumbCost(P, c, t),
      pairs = [
        [0, 5, -1],
        [1, 3, -1],
        [3, 4, 1],
        [3, 4, -1],
        [0, 1, 1],
        [0, 1, -1],
      ];
    if (!wide) return descend(c, tLim.dof, tLim.lo, tLim.hi, cost, [5, 2.5, 1.2], pairs);
    const x0 = Array.from(c.subarray(0, 6)),
      starts = [x0];
    const off =
      wide === 2
        ? [
            [0, -15, 0, -20, -20, 0],
            [10, -10, 0, -30, 0, 0],
            [-15, 0, 0, -20, -20, 0],
            [0, 10, 0, -30, -30, 0],
          ]
        : [
            [0, -15, 0, -20, -20, 0],
            [10, -10, 0, -30, 0, 0],
            [-15, 0, 0, -20, -20, 0],
            [0, 10, 0, -30, -30, 0],
            [15, 0, 0, -10, -20, -20],
            [-10, -15, 15, -30, -10, 15],
            [0, 0, -15, -40, 0, 20],
            [20, -20, 0, 0, -30, 0],
            [-20, 10, 0, -20, -40, -20],
            [5, 5, 20, -20, -20, 20],
          ];
    for (const d of off) starts.push(x0.map((v, i) => clamp(v + d[i], tLim.lo[i], tLim.hi[i])));
    let best = null;
    for (const x of starts) {
      c.set(x, 0);
      const e = descend(c, tLim.dof, tLim.lo, tLim.hi, cost, wide === 2 ? [10, 5] : [10, 5, 2.5], pairs);
      if (!best || e < best.e) best = { e, x: Array.from(c.subarray(0, 6)) };
    }
    c.set(best.x, 0);
    return wide === 2 ? best.e : descend(c, tLim.dof, tLim.lo, tLim.hi, cost, [2, 1], pairs);
  };
  const fitAll = (P, c, t, wide) => {
    let e = 0;
    const dl = {};
    for (const k of [2, 3, 1, 4]) {
      const nb = dl[k - 1] || dl[k + 1];
      e += fitFinger(P, k, c, t, nb, wide);
      const q = fi(k - 1);
      dl[k] = [1, 2, 3].map((i) => c[q + i] - c0[q + i]);
    }
    return e + fitThumb(P, c, t, wide);
  };
  const moveCost = (t) => (o.moveW ?? 1.5) * SQ(len(t) * 1000);
  const real = (cc, tt) => {
    skin(cc, tt);
    return measure(X, R, C, W);
  };
  const merit = (m, tt, c) => {
    let e = moveCost(tt) * 0.3;
    for (let i = 0; i < 4; i++) e += 0.5 * form(c, fi(i));
    for (let k = 0; k < 6; k++) {
      const ix = k === 1 && o.index,
        d = Math.max(0, m.per[k] - (ix ? o.give : k === 5 ? pa : allow) * 1000);
      e += 8 * d * d + (ix ? 0 : m.sum[k] * 0.05);
      if (k < 5) e += pull(m.gap[k] * 1000 - 1, 1.5);
    }
    return e;
  };
  //
  const settle = (c, t, rounds) => {
    c = Float64Array.from(c);
    t = t.slice();
    const m = real(c, t);
    let best = { c: Float64Array.from(c), t: t.slice(), s: merit(m, t, c), m };
    for (let round = 0; round < rounds; round++) {
      const P = pieces(X, R, skin(c, t));
      const tot = (v) => {
        if (len(v) > most) return 1e12;
        let e = palm(P, C, H, add(S, v), W, pa).e + moveCost(v);
        const Sx = add(S, v);
        for (let k = 0; k < 5; k++) {
          dig(P, C, k, c, H, Sx, W, allow, acc);
          e += acc.pen * 4 + 8 * SQ(acc.deep) + pull(Math.min(acc.mn[1], acc.mn[2]) * 1000, 2);
        }
        return e;
      };
      let v = t.slice(),
        bv = tot(v);
      for (const s of [0.004, 0.002, 0.001])
        for (let it = 0; it < 4; it++) {
          let mv = false;
          for (const d of [up, over, axis])
            for (const sg of [1, -1]) {
              const w = add(v, shiftOf(mul(d, s * sg))),
                e = tot(w);
              if (e < bv - 1e-6) {
                bv = e;
                v = w;
                mv = true;
                break;
              }
            }
          if (!mv) break;
        }
      t = v;
      fitAll(P, c, t, !o.seed && round === 0 && best.m.deep > 4 ? 1 : 0);
      const mm = real(c, t),
        sc = merit(mm, t, c);
      if (sc < best.s) best = { c: Float64Array.from(c), t: t.slice(), s: sc, m: mm };
      else {
        c = Float64Array.from(best.c);
        t = best.t.slice();
        if (round > 0) break;
      }
    }
    return best;
  };
  let best;
  if (o.seed) {
    const c = Float64Array.from(o.seed.c);
    fitAll(base, c, o.seed.t, 0);
    best = settle(c, o.seed.t, 1);
  } else {
    //
    const cand = [];
    const al = o.along ?? 0.008;
    for (let a = -al; a <= al + 1e-4; a += al / 2 || 1)
      for (let u = -0.006; u <= most; u += 0.003)
        for (let f = -0.018; f <= 0.0181; f += 0.003) {
          const v = shiftOf(add(mul(axis, a), add(mul(up, u), mul(over, f))));
          if (len(v) > most) continue;
          const p = palm(base, C, H, add(S, v), W, pa);
          cand.push({ v, e: p.e + moveCost(v) + pull(p.mn * 1000 - 3, 0.5) });
        }
    cand.sort((p, q) => p.e - q.e);
    const pick = [];
    for (const q of cand) {
      if (pick.length >= (o.tries ?? 10)) break;
      if (pick.every((p) => len(sub(p.v, q.v)) > 0.0055)) pick.push(q);
    }
    const tried = pick
      .map((q) => {
        const cc = Float64Array.from(c0);
        return { e: q.e + fitAll(base, cc, q.v, 2), c: cc, t: q.v };
      })
      .sort((p, q) => p.e - q.e);
    for (const q of tried.slice(0, 4)) {
      fitAll(base, q.c, q.t, 1);
      const b = settle(q.c, q.t, 3);
      if (!best || b.s < best.s) best = b;
      if (best.m.deep < 2.5) break;
    }
  }
  //
  if (!o.quick) {
    const c = Float64Array.from(best.c);
    let t = best.t.slice();
    const tryIt = () => {
      const mm = real(c, t),
        s = merit(mm, t, c);
      if (s < best.s - 1e-3) {
        best = { c: Float64Array.from(c), t: t.slice(), s, m: mm };
        return true;
      }
      c.set(best.c);
      t = best.t.slice();
      return false;
    };
    for (const s of o.seed ? [3, 1.5] : [8, 4, 2, 1]) {
      for (let it = 0; it < 3; it++) {
        let mv = false;
        if (best.m.per[5] > 1.5 || it === 0)
          for (const d of [up, over, axis])
            for (const sg of [1, -1]) {
              const w = add(t, shiftOf(mul(d, s * 0.0005 * sg)));
              if (len(w) > most) continue;
              t = w;
              if (tryIt()) {
                mv = true;
                break;
              }
            }
        for (let k = 0; k < 5; k++) {
          if (best.m.per[k] < 1.6 && best.m.gap[k] < 0.003) continue;
          const L = k ? fLim(k) : tLim;
          for (let i = 0; i < (k ? 3 : 6); i++)
            for (const sg of [-1, 1]) {
              const j = L.dof[i];
              c[j] = clamp(c[j] + sg * s, L.lo[i], L.hi[i]);
              if (c[j] !== best.c[j] && tryIt()) {
                mv = true;
                break;
              }
            }
        }
        if (!mv) break;
      }
    }
  }
  return { c: best.c, t: best.t, deep: best.m.deep, per: best.m.per, px: base };
}

/* 
                                                                                                           
                                                                                                      
 */
export function release(X, R, fr, f0, held, px, cloudOf, o = {}) {
  const most = o.most ?? 0.04,
    allow = 0.001,
    acc = {};
  const skin = (st, c, t) =>
    X.skin({ ...st, c: Float64Array.from(c), key: null, fit: { t, raw: true, post: () => {} } });
  const sm = (a, b, v) => {
    const u = clamp((v - a) / (b - a));
    return u * u * (3 - 2 * u);
  };
  const cH = held.c.map((v, j) => v + f0.dc[j]),
    cE = fr[Math.min(fr.length - 1, 6)].st.c;
  //
  const open = (mcp, th) => {
    const c = Float64Array.from(cE);
    for (let i = 0; i < 4; i++) {
      const q = fi(i);
      c[q + 1] = mcp;
      c[q + 2] = 12;
      c[q + 3] = 8;
    }
    c[0] = clamp(cE[0] + th[0], -5, 70);
    c[1] = clamp(cE[1] + th[1], 5, 80);
    c[3] = Math.min(cE[3], 5);
    c[4] = Math.min(cE[4], 10);
    c[26] = 0.1;
    return c;
  };
  const poseAt = (k, O, lead) => {
    const u = (k + 1) / 10,
      a = sm(0, lead, u),
      b = sm(until, until + 0.55, u),
      c0 = fr[k].st.c;
    return Float64Array.from(c0, (v, j) => {
      const w = cH[j] + (O[j] - cH[j]) * a;
      return w + (v - w) * b;
    });
  };
  const K = Math.min(fr.length, o.k || 6),
    F = [],
    until = o.until || 0.45;
  for (let k = 0; k < K; k++) {
    const { st, W } = fr[k];
    const r = skin(st, st.c, [0, 0, 0]);
    F.push({ st, W, H: r.H, S: r.S.slice(), C: W ? cloudOf(X.sk.cP, W) : null });
  }
  const hit = (k, c, t) => {
    const q = F[k];
    if (!q.W) return 0;
    const Sx = add(q.S, t);
    let e = palm(px, q.C, q.H, Sx, q.W, allow).e;
    for (let d = 0; d < 5; d++) {
      dig(px, q.C, d, c, q.H, Sx, q.W, allow, acc);
      e += acc.pen * 4 + 8 * SQ(acc.deep);
    }
    return e;
  };
  //
  const path = (k, D, peak) => {
    const u = (k + 1) / 10,
      w = u < peak ? sm(0, peak, u) : 1 - sm(peak, Math.min(1.5, peak + 0.85), u);
    return add(mul(f0.t, 1 - sm(0, 0.5, u)), mul(D, w));
  };
  let best = null;
  const dirs = [[0, 0, 0]];
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) if (x || y || z) dirs.push(norm([x, y, z]));
  for (const lead of o.leads || [0.2])
    for (const mcp of [-15, 5])
      for (const th of [
        [0, 0],
        [15, -20],
        [-15, -20],
        [0, -30],
      ]) {
        const O = open(mcp, th),
          cs = F.map((_, k) => poseAt(k, O, lead));
        for (const peak of o.peaks || [0.25])
          for (const d of dirs)
            for (const m of d[0] || d[1] || d[2] ? [0.4, 0.7, 1] : [0]) {
              const D = mul(d, m * most);
              let e =
                0.6 * SQ(m * most * 1000) + 0.1 * SQ(mcp - 20) + 0.1 * (SQ(th[0]) + SQ(th[1])) + (lead < 0.2 ? 60 : 0);
              for (let k = 0; k < K && (!best || e < best.e); k++) e += hit(k, cs[k], path(k, D, peak));
              if (!best || e < best.e) best = { e, D, peak, O, lead, cs };
            }
      }
  //
  const tot = (D, cs) => {
    let e = 0.6 * SQ(len(D) * 1000);
    for (let k = 0; k < K; k++) e += hit(k, cs[k], path(k, D, best.peak));
    return e;
  };
  let be = tot(best.D, best.cs);
  for (const s of [0.008, 0.004])
    for (let it = 0; it < 4; it++) {
      let mv = false;
      for (let a = 0; a < 3; a++)
        for (const sg of [-1, 1]) {
          const D = best.D.slice();
          D[a] += sg * s;
          if (len(D) > most) continue;
          const e = tot(D, best.cs);
          if (e < be - 1e-6) {
            be = e;
            best.D = D;
            mv = true;
            break;
          }
        }
      if (!mv) break;
    }
  const O = best.O,
    O0 = Float64Array.from(O);
  for (let d = 0; d < 5; d++) {
    const q = d ? fi(d - 1) : 0,
      dof = d ? [q + 1, q + 2, q + 3, q] : [0, 1, 2, 3, 4, 5],
      rg = d ? [25, 25, 20, 8] : [25, 25, 20, 30, 30, 25];
    const lo = dof.map((j, i) => O0[j] - rg[i]),
      hi = dof.map((j, i) => O0[j] + rg[i]);
    const cost = () => {
      let e = 0;
      for (const j of dof) e += 0.15 * SQ(O[j] - O0[j]);
      for (let k = 0; k < K; k++) {
        const f = F[k];
        if (!f.W) continue;
        dig(px, f.C, d, poseAt(k, O, best.lead), f.H, add(f.S, path(k, best.D, best.peak)), f.W, allow, acc);
        e += acc.pen * 4 + 8 * SQ(acc.deep);
      }
      return e;
    };
    descend(O, dof, lo, hi, cost, [12, 6, 3]);
  }
  return fr.map(({ st }, k) => {
    const c = poseAt(k, O, best.lead);
    let t = path(k, best.D, best.peak);
    if (k === fr.length - 1) return { dc: c.map(() => 0), t: [0, 0, 0] };
    return { dc: c.map((v, j) => v - st.c[j]), t };
  });
}
