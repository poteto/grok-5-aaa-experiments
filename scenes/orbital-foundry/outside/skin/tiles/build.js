import { cellHash, r4, pcg, CORNER, ACROSS, odd, jOf } from '../tiles.js';
import { s8, identity, fieldAt, jointAt, spreadOf } from './field.js';
import { MARK, MIDMARK } from './handover.js';
export const SUB = { near: 1, far: 2, wall: 3, felt: 4, chip: 5, rim: 6, cutfar: 7, cutnear: 8 };
export const CODE0 = 256;
const qn = (v, n) => Math.max(0, Math.min(n - 1, Math.floor((v * 0.5 + 0.5) * n)));
const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const area = (p) => {
  let a = 0;
  for (let k = 0; k < p.length; k++) {
    const A = p[k],
      B = p[(k + 1) % p.length];
    a += A[0] * B[1] - B[0] * A[1];
  }
  return a / 2;
};

export function edgeKey(u, v) {
  return [Math.round(u * 40), Math.round(v * 40)];
}
export const edgeRand = (u, v, seed) => r4(cellHash(...edgeKey(u, v), seed + 31));

const halfGap = (S, t, e, er) => S.gap * 0.5 * (1 + S.gapVary * (2 * er[0] - 1)) + (e[0] * t.su + e[1] * t.sv);
const feltDepth = (S, er) => S.feltDepth * (0.7 + 0.7 * er[1]) * (0.6 + 0.4 * S.relief);

const feltBright = (S, er, u, v, seed) =>
  Math.max(0, Math.min(1, jointAt(er, fieldAt(u, v, seed).felt, S.feltVary) / 2));
/*                                                                                                                           */
export function taperT(d, tw, ease) {
  const e = Math.min(ease, tw * 0.3),
    W = tw - e;
  if (e <= 1e-5 || d <= W - e) return Math.min(1, Math.max(0, d / W));
  if (d >= W + e) return 1;
  const s = d - (W - e);
  return (W - e + s - (s * s) / (4 * e)) / W;
}
const isChipped = (S, R) =>
  R[8] <= S.wear * 100 + 30 && R[8] < 255 && S.chips > 0 && (S.chips >= 1 || R[10] / 255 < S.chips);
const chipOf = (S, R) => ({
  corner: R[9] & 7,
  size: (0.007 + 0.013 * ((R[9] >> 3) / 31) ** 1.5) * (0.8 + 0.2 * Math.min(S.wear, 2)),
  angle: ((R[9] & 7) * Math.PI) / 3 + (R[11] / 255 - 0.5) * 0.5,
});
function clip(poly, nu, nv, d) {
  const out = [];
  for (let k = 0; k < poly.length; k++) {
    const A = poly[k],
      B = poly[(k + 1) % poly.length],
      da = A[0] * nu + A[1] * nv - d,
      db = B[0] * nu + B[1] * nv - d;
    if (da <= 0) out.push(A);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]);
    }
  }
  return out.filter((p, k) => {
    const q = out[(k + 1) % out.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 2e-4;
  });
}
const outN = (A, B) => {
  const eu = B[0] - A[0],
    ev = B[1] - A[1],
    l = Math.hypot(eu, ev) || 1;
  return [ev / l, -eu / l, l];
};
/*                                                                                     */
function inset(P, N, ins) {
  const n = P.length,
    out = [];
  for (let k = 0; k < n; k++) {
    const a = (k + n - 1) % n,
      na = N[a],
      nb = N[k];
    const da = na[0] * P[a][0] + na[1] * P[a][1] - ins[a],
      db = nb[0] * P[k][0] + nb[1] * P[k][1] - ins[k];
    const det = na[0] * nb[1] - na[1] * nb[0];
    if (Math.abs(det) < 0.05) {
      out.push([P[k][0] - nb[0] * ins[k], P[k][1] - nb[1] * ins[k]]);
      continue;
    }
    out.push([(da * nb[1] - db * na[1]) / det, (na[0] * db - nb[0] * da) / det]);
  }
  for (let k = 0; k < n; k++) {
    const A = P[k],
      B = P[(k + 1) % n],
      C = out[k],
      D = out[(k + 1) % n];
    if ((B[0] - A[0]) * (D[0] - C[0]) + (B[1] - A[1]) * (D[1] - C[1]) <= 0) return null;
  }
  return out;
}
/* 
                                                                                                                  
                                                                                                                    
                                                                                                                      
                                                     
                                                                                                         
 */
export function fitSamples(E0, u1, P) {
  const NE = E0.length - 1,
    runs = [];
  for (let k = 0; k <= NE;) {
    let m = k;
    while (m < NE && Math.abs(E0[m + 1] - E0[k]) < 1e-3) m++;
    if (((m - k) / NE) * u1 > 1.5)
      runs.push({ a: k, b: m, e: E0[k], to: Math.ceil((E0[k] - 0.012) / (P / 2)) * (P / 2) });
    k = m + 1;
  }
  if (!runs.some((r) => Math.abs(r.to - r.e) > 0.005)) return null;
  const EW = Array.from(E0);
  for (let k = 0; k <= NE; k++) {
    const inR = runs.find((r) => k >= r.a && k <= r.b);
    if (inR) {
      EW[k] = inR.to;
      continue;
    }
    const A = runs.filter((r) => r.b < k).pop(),
      B = runs.find((r) => r.a > k);
    const da = A ? A.to - A.e : B.to - B.e,
      db = B ? B.to - B.e : da;
    let t = 0;
    if (A && B)
      t = Math.abs(B.e - A.e) > 1e-3 ? Math.min(1, Math.max(0, (E0[k] - A.e) / (B.e - A.e))) : (k - A.b) / (B.a - A.b);
    EW[k] = E0[k] + da + (db - da) * t;
  }
  return EW;
}
/*                                                                                                     */
export function edgeLines(plan, S) {
  const out = [],
    { M, P } = plan;
  for (const bd of plan.B) {
    if (bd.full) continue;
    const NE = bd.cols * 2,
      E0 = [];
    for (let k = 0; k <= NE; k++) {
      const x = M.xOf(bd.sOf((k / NE) * bd.u1));
      E0.push(
        ((Math.min(180, plan.inner(Math.min(M.xOf(bd.s1) - 1e-3, Math.max(M.xOf(bd.s0) + 1e-3, x)))) * Math.PI) / 180) *
          bd.Rb,
      );
    }
    const EW = (S.fit && !plan.swA && fitSamples(E0, bd.u1, P)) || E0;
    const pts = EW.map((e, k) => [(k / NE) * bd.u1, e]);
    let tol = 0.002,
      L;
    do {
      L = [pts[0]];
      let a = 0;
      for (let k = 2; k <= NE; k++) {
        let ok = true;
        for (let m = a + 1; m < k && ok; m++) {
          const t = (m - a) / (k - a);
          if (Math.abs(pts[a][1] + (pts[k][1] - pts[a][1]) * t - pts[m][1]) > tol) ok = false;
        }
        if (!ok) {
          a = k - 1;
          L.push(pts[a]);
        }
      }
      L.push(pts[NE]);
      tol *= 1.6;
    } while (L.length > 24);
    out.push({ seed: bd.seed, pts: L });
  }
  return out;
}
export function fitEdge(bd, S, near) {
  const { P, du, u1, cells } = bd,
    tw = S.taper / bd.sc,
    NE = bd.cols * 2;
  if (bd.full || !cells.length) return null;
  const E0 = Array.from({ length: NE + 1 }, (_, k) => bd.ew(Math.min(u1 - 1e-6, (k / NE) * u1)));
  const EW = fitSamples(E0, u1, P);
  if (!EW) return null;
  const ew = (u) => {
    const f = Math.min(NE - 1e-9, Math.max(0, (u / u1) * NE)),
      k = Math.floor(f);
    return EW[k] + (EW[k + 1] - EW[k]) * (f - k);
  };
  const key = (i, j) => (i + 8) * 4096 + j + 2048,
    had = new Map(cells.map((c) => [key(c.i, c.j), c]));
  const has = new Map(),
    out = [],
    NC = bd.cols;
  const eminAll = Math.min(...EW) - P;
  for (const c of cells)
    if (Math.abs(c.v) + P < eminAll && !c.cut) {
      has.set(key(c.i, c.j), c);
      out.push(c);
    }
  for (let i = 0; i <= NC; i++) {
    const u = i * du,
      ua = Math.max(0, u - (du * 2) / 3),
      ub = Math.min(u1, u + (du * 2) / 3);
    const ea = ew(ua),
      eb = ew(ub),
      emin = Math.min(ea, eb, ew(u)),
      ehi = Math.max(ea, eb, ew(u));
    const jm = Math.ceil(ehi / P) + 1;
    for (let j = -jm; j <= jm; j++) {
      if (has.has(key(i, j))) continue;
      const v = (j + 0.5 * odd(i)) * P;
      if (Math.abs(v) - P / 2 > ehi) continue;
      const old = had.get(key(i, j));
      if (!old && Math.abs(v) + P / 2 < Math.min(bd.ew(ua), bd.ew(ub)) - P) continue;
      let poly = CORNER.map(([ca, cb]) => [((3 * i + ca) * du) / 3, ((2 * j + odd(i) + cb) * P) / 2]);
      if (i <= 1) poly = clip(poly, -1, 0, 0);
      if (i >= NC - 1) poly = clip(poly, 1, 0, u1);
      let cut = null;
      if (Math.abs(v) + P / 2 > emin - tw) {
        const sg = v >= 0 ? 1 : -1,
          m = (eb - ea) / (ub - ua),
          l = Math.hypot(m, 1),
          nu = -m / l,
          nv = sg / l,
          d = (ea - m * ua) / l;
        cut = { nu, nv, d, sg, dist: (q) => d - nu * q[0] - nv * q[1] };
        const a0 = area(poly);
        poly = clip(poly, nu, nv, d);
        if (poly.length < 3) continue;
        cut.share = area(poly) / a0;
        if (cut.share < 0.01) continue;
      }
      if (poly.length < 3) continue;
      const [x, th] = bd.at(u, v);
      const c = { i, j, u, v, x, a: old ? old.a : th - bd.thOf(0), poly, cut, solid: old ? old.solid : near(x, th) };
      has.set(key(i, j), c);
      out.push(c);
    }
  }
  const nb = (c, k) => {
    const i = c.i + ACROSS[k][0],
      vs = 2 * c.j + odd(c.i) + ACROSS[k][1];
    if (i < 0 || i > NC) return 'cut';
    return has.get(key(i, jOf(i, vs))) || null;
  };
  return { cells: out, nb, ew };
}
export function tileBuilder(G, S, get) {
  const { Buf, top, base, thick } = G,
    P = G.plan.P;
  const du = (P * Math.sqrt(3)) / 2,
    RC = P / Math.sqrt(3);
  const rel = S.relief;
  const stats = { near: 0, fine: 0, far: 0, chips: 0, edge: 0, tris: 0 };
  const bufs = [];
  const part = (kind, name, tag, o = {}) => {
    const b = G.part(kind, { name: 'tiles-' + name, tag, ...o });
    bufs.push(b);
    return b;
  };
  const ex = [thick, 0, 0, 1];
  const wall = part(G.K.wall, 'walls', SUB.wall, { seed: 7, extra: ex }),
    felt = part(G.K.felt, 'felt', SUB.felt, { seed: 101, extra: ex });
  const chip = part(G.K.wall, 'chips', SUB.chip, { seed: 7, extra: ex }),
    rim = part(G.K.wall, 'rim', SUB.rim, { seed: 7, extra: ex });
  const TW = S.taper,
    LOW = base + thick * S.edgeLow,
    EZ = Math.min(S.ease, TW * 0.3);
  function band(bd, ctx) {
    const { pt, nm, dirOf, cells, nb } = ctx;
    const nearB = part('tiles', 'near-' + bd.idx, SUB.near, { band: bd }),
      farB = part('tiles', 'far-' + bd.idx, SUB.far, { band: bd }),
      cutB = part('tiles', 'edge-' + bd.idx, SUB.cutfar, { band: bd }),
      cutN = part('tiles', 'near-edge-' + bd.idx, SUB.cutnear, { band: bd });
    const byKey = new Map();
    for (const c of cells) {
      const R = get(bd.idx, c.i, c.j, c.x, c.v);
      const t = {
        R,
        tu: s8(R[4]),
        tv: s8(R[5]),
        dz: s8(R[6]) * S.step * rel,
        su: s8(R[12]) * S.shift,
        sv: s8(R[13]) * S.shift,
      };
      t.code =
        CODE0 +
        (qn(s8(R[0]), 16) |
          (qn(s8(R[1]), 16) << 4) |
          (qn(s8(R[2]), 8) << 8) |
          (qn(s8(R[3]), 32) << 11) |
          (qn(s8(R[15]), 8) << 16) |
          ((isChipped(S, R) ? 1 : 0) << 19));
      t.near = !!c.solid;
      t.fine = t.near && !!S.fineAt && S.fineAt(c.x, bd.thOf(c.v));
      t.lot = (qn(s8(R[3]), 32) | (qn(s8(R[1]), 8) << 5) | (qn(s8(R[2]), 4) << 8)) * 512;
      t.gt = S.tilt * S.geoTilt * rel;
      t.hand = S.handAt && bd.idx === 0 ? S.handAt(c.x, bd.thOf(c.v)) || (t.near ? 2 : 0) : 0;
      c.t = t;
      byKey.set(c.i * 4096 + c.j, t);
    }
    const seat = (c, q) => c.t.dz + (c.t.tu * (q[0] - c.u) + c.t.tv * (q[1] - c.v)) * c.t.gt;
    function cell(c, outer) {
      const t = (c.t ||= byKey.get(c.i * 4096 + c.j)),
        R = t.R;
      const cu = Math.min(bd.u1, Math.max(0, c.u));
      const n0 = nm(cu, c.v),
        [T, Bt] = dirOf(cu, c.v);
      const cut = c.cut;
      const rampT = (q) => (cut ? taperT(cut.dist(q), TW, EZ) : 1);
      const H = (q) => (cut ? LOW + (top - LOW) * rampT(q) : top) + seat(c, q);
      const faceN = (q) => {
        const nh = nm(q[0], q[1]),
          k = S.curve;
        return norm([n0[0] + (nh[0] - n0[0]) * k, n0[1] + (nh[1] - n0[1]) * k, n0[2] + (nh[2] - n0[2]) * k]);
      };
      const lines = !cut ? [] : t.near && EZ > 1e-4 ? [TW - 2 * EZ, TW - EZ, TW] : [TW - EZ];
      const dir3 = (a, b) => [T[0] * a + Bt[0] * b, T[1] * a + Bt[1] * b, T[2] * a + Bt[2] * b];
      const pieces = (poly) => {
        if (!cut) return [poly];
        const out = [];
        let rest = poly;
        for (const l of lines) {
          const b = clip(rest, -cut.nu, -cut.nv, -(cut.d - l));
          if (b.length >= 3 && area(b) > 1e-7) out.push(b);
          rest = clip(rest, cut.nu, cut.nv, cut.d - l);
          if (rest.length < 3) return out;
        }
        if (area(rest) > 1e-7) out.push(rest);
        return out;
      };
      const rimWall = (A, C, hA, hC) => {
        const e = outN(A, C),
          n = dir3(e[0], e[1]),
          lo = base - 0.004;
        rim.quad(
          rim.vert(pt(A[0], A[1], hA), n, 0, hA - base, 2, 1),
          rim.vert(pt(C[0], C[1], hC), n, e[2], hC - base, 2, 1),
          rim.vert(pt(C[0], C[1], lo), n, e[2], 0, 2, 0.55),
          rim.vert(pt(A[0], A[1], lo), n, 0, 0, 2, 0.55),
        );
      };
      if (cut) stats.edge++;
      const mk = t.hand ? MARK : S.midFar && bd.idx === 0 && !t.near ? MIDMARK : 0;
      const codeAt = (q) =>
        mk + (cut ? CODE0 + t.lot + Math.round(Math.min(510, Math.max(0, cut.dist(q)) * 500)) : t.code);
      const FB = cut ? cutN : nearB;
      const far = (to) => {
        if (to) stats.offered = (stats.offered || 0) + 1;
        else stats.far++;
        const B = to || (cut ? cutB : farB);
        for (const pp of pieces(c.poly)) {
          const ids = pp.map((q) => B.vert(pt(q[0], q[1], H(q) - seat(c, q)), faceN(q), q[0], q[1], codeAt(q), 1));
          for (let k = 1; k < ids.length - 1; k++) B.tri(ids[0], ids[k], ids[k + 1]);
        }
        for (let k = 0; k < c.poly.length; k++)
          if (outer[k] === 2) {
            const A = c.poly[k],
              C = c.poly[(k + 1) % c.poly.length],
              h = (q) => H(q) - seat(c, q);
            rimWall(A, C, h(A), h(C));
          }
      };
      if (t.hand) return far(t.hand === 2 ? FB : null);
      if (!t.near) return far();
      let Q = [],
        O = [];
      for (let k = 0; k < c.poly.length; k++) {
        const A = c.poly[k],
          C = c.poly[(k + 1) % c.poly.length];
        if (Math.hypot(C[0] - A[0], C[1] - A[1]) < 0.004) continue;
        Q.push(A);
        O.push(outer[k] === 2 ? 2 : 0);
        if (cut) {
          const da = cut.dist(A),
            dc = cut.dist(C),
            L = Math.hypot(C[0] - A[0], C[1] - A[1]);
          const ss = lines
            .filter((l) => (da - l) * (dc - l) < 0)
            .map((l) => (l - da) / (dc - da))
            .sort((p, q) => p - q);
          let prev = 0;
          for (const s of ss)
            if ((s - prev) * L > 0.006 && (1 - s) * L > 0.006) {
              prev = s;
              Q.push([A[0] + (C[0] - A[0]) * s, A[1] + (C[1] - A[1]) * s]);
              O.push(outer[k] === 2 ? 2 : 0);
            }
        }
      }
      if (Q.length < 3) return far();
      const full = !cut && Q.length === 6 && Math.abs(area(Q) - du * P) < 1e-5;
      const E = Q.map((A, k) => {
        const C = Q[(k + 1) % Q.length],
          e = outN(A, C),
          mu = (A[0] + C[0]) / 2,
          mv = (A[1] + C[1]) / 2;
        const onHex = Math.abs((mu - c.u) * e[0] + (mv - c.v) * e[1] - P / 2) < 1e-3;
        const mu2 = onHex ? c.u + (e[0] * P) / 2 : mu,
          mv2 = onHex ? c.v + (e[1] * P) / 2 : mv;
        const er = edgeRand(mu2, mv2, bd.seed);
        let other = null;
        if (onHex) {
          const ek = ((Math.round(((Math.atan2(e[1], e[0]) * 180) / Math.PI - 30) / 60) % 6) + 6) % 6;
          other = nb(c, ek);
          if (other === 'cut') other = null;
        }
        const mid = [mu2, mv2];
        return { e, er, other, mu: mu2, mv: mv2, step: other ? seat(other, mid) - seat(c, mid) : 0 };
      });
      const gap = E.map((q, k) => (O[k] ? 0 : halfGap(S, t, q.e, q.er)));
      let W = inset(
        Q,
        E.map((q) => q.e),
        gap,
      );
      if (!W) return far();
      const isKnot = (p) =>
        (Math.abs(p[0] - c.u - RC) < 1e-3 && Math.abs(p[1] - c.v) < 1e-3) ||
        (Math.abs(p[0] - c.u + RC / 2) < 1e-3 && Math.abs(Math.abs(p[1] - c.v) - P / 2) < 1e-3);
      let chipped = null,
        WQ = W,
        WE = E.map((q, k) => ({ ...q, k, kind: O[k] }));
      const WE0 = WE;
      const ease = (W1, E1) => {
        if (!(S.corner > 0) || cut) return [W1, E1];
        const W2 = [],
          E2 = [],
          m = W1.length,
          segs = t.fine ? 4 : 2;
        for (let k = 0; k < m; k++) {
          const p = W1[k],
            A = E1[(k + m - 1) % m],
            B = E1[k];
          const an = Math.atan2(p[1] - c.v, p[0] - c.u),
            ci = Math.round(an / (Math.PI / 3));
          const turn = Math.acos(Math.max(-1, Math.min(1, A.e[0] * B.e[0] + A.e[1] * B.e[1])));
          if (A.kind || B.kind || turn < 0.5 || Math.hypot(p[0] - c.u, p[1] - c.v) < RC - 0.01) {
            W2.push(p);
            E2.push(B);
            continue;
          }
          const isK = ((ci % 6) + 6) % 2 === 0 && S.knot > 0;
          const th = Math.tan(turn / 2),
            tl = Math.min((isK ? S.knotCorner : S.corner) * th, A.e[2] * 0.35, B.e[2] * 0.35),
            r = tl / th;
          const p0 = [p[0] + A.e[1] * tl, p[1] - A.e[0] * tl],
            cx = p0[0] - A.e[0] * r,
            cy = p0[1] - A.e[1] * r,
            a0 = Math.atan2(A.e[1], A.e[0]);
          for (let s = 0; s <= segs; s++) {
            const aa = a0 + (turn * s) / segs,
              am = a0 + (turn * (s + 0.5)) / segs;
            W2.push([cx + Math.cos(aa) * r, cy + Math.sin(aa) * r]);
            E2.push(
              s === segs
                ? B
                : {
                    ...(s < segs / 2 ? A : B),
                    e: [Math.cos(am), Math.sin(am), 2 * r * Math.sin(turn / segs / 2)],
                    kind: 4,
                  },
            );
          }
        }
        return [W2, E2];
      };
      if (full && isChipped(S, R)) {
        const { corner: k, size: sz, angle: ang } = chipOf(S, R),
          cn = [Math.cos(ang), Math.sin(ang)];
        const corner = W[k],
          d = corner[0] * cn[0] + corner[1] * cn[1] - sz;
        const W2 = clip(W, cn[0], cn[1], d);
        if (W2.length >= 5) {
          const WE2 = W2.map((A, m) => {
            const C = W2[(m + 1) % W2.length],
              on = Math.abs(A[0] * cn[0] + A[1] * cn[1] - d) < 1e-6 && Math.abs(C[0] * cn[0] + C[1] * cn[1] - d) < 1e-6;
            if (on) return { e: outN(A, C), er: [0.5, 0.5, 0.5, 0.5], kind: 3, step: 0 };
            const e = outN(A, C);
            let best = WE[0],
              bv = -2;
            for (const q of WE) {
              const v = q.e[0] * e[0] + q.e[1] * e[1];
              if (v > bv) {
                bv = v;
                best = q;
              }
            }
            return { ...best, e };
          });
          chipped = { cn, d, sz, lost: clip(W, -cn[0], -cn[1], -d), corner };
          WQ = W2;
          WE = WE2;
        }
      }
      const bw = S.bevel,
        bdp = S.bevelDepth * Math.min(1.6, 0.5 + 0.5 * rel);
      const insOf = (L) => L.map((q) => (q.kind === 3 ? bw * 0.3 : q.kind === 2 ? bw * 1.8 : bw));
      [WQ, WE] = ease(WQ, WE);
      let F = inset(
        WQ,
        WE.map((q) => q.e),
        insOf(WE),
      );
      if (!F && chipped) {
        chipped = null;
        [WQ, WE] = ease(W, WE0);
        F = inset(
          WQ,
          WE.map((q) => q.e),
          insOf(WE),
        );
      }
      if (!F) {
        chipped = null;
        WQ = W;
        WE = WE0;
        F = inset(
          WQ,
          WE.map((q) => q.e),
          insOf(WE),
        );
      }
      if (!F) return far();
      stats.near++;
      if (t.fine) stats.fine++;
      const n = WQ.length;
      const occ = WE.map((q) => (q.kind === 2 ? 1 : 1 - Math.min(0.25, Math.max(0, q.step) * 120)));
      const shared = new Map();
      for (const pp of pieces(F)) {
        const ids = pp.map((q) => {
          const m = F.indexOf(q);
          const ao = m >= 0 ? 0.5 * (occ[m] + occ[(m + n - 1) % n]) : 1;
          const id = FB.vert(pt(q[0], q[1], H(q)), faceN(q), q[0], q[1], codeAt(q), ao);
          if (m >= 0) shared.set(m, id);
          return id;
        });
        for (let k = 1; k < ids.length - 1; k++) FB.tri(ids[0], ids[k], ids[k + 1]);
      }
      const feltH = (q) => feltDepth(S, q.er);
      for (const q of E) q.felt = feltBright(S, q.er, q.mu, q.mv, bd.seed);
      const feltOf = (q) => q.felt ?? 0.5;
      const lowAt = (q, p) => (cut ? LOW + (top - LOW) * rampT(p) : top) - feltH(q);
      const vdir = (k) => {
        const a = WE[(k + n - 1) % n].e,
          b = WE[k].e;
        const x = a[0] + b[0],
          y = a[1] + b[1],
          l = Math.hypot(x, y) || 1;
        return [x / l, y / l];
      };
      const roll = (k, s) => {
        const d = dir3(...vdir(k)),
          f = faceN(F[k]);
        return norm([f[0] + d[0] * s, f[1] + d[1] * s, f[2] + d[2] * s]);
      };
      const ringO = WQ.map((q, k) => FB.vert(pt(q[0], q[1], H(q) - bdp), roll(k, S.roll), q[0], q[1], codeAt(q), 0.85));
      const ringF = F.map((q, k) => shared.get(k) ?? FB.vert(pt(q[0], q[1], H(q)), faceN(q), q[0], q[1], codeAt(q), 1));
      let ringM = null;
      if (S.bevelSegs > 1 || t.fine)
        ringM = WQ.map((q, k) => {
          const m = [F[k][0] + (q[0] - F[k][0]) * 0.62, F[k][1] + (q[1] - F[k][1]) * 0.62];
          return FB.vert(pt(m[0], m[1], H(m) - bdp * 0.3), roll(k, S.roll * 0.4), m[0], m[1], codeAt(m), 0.95);
        });
      for (let k = 0; k < n; k++) {
        const k2 = (k + 1) % n,
          q = WE[k];
        if (ringM) {
          FB.quad(ringF[k], ringF[k2], ringM[k2], ringM[k]);
          FB.quad(ringM[k], ringM[k2], ringO[k2], ringO[k]);
        } else FB.quad(ringF[k], ringF[k2], ringO[k2], ringO[k]);
        const A = WQ[k],
          C = WQ[k2],
          hA = H(A) - bdp,
          hC = H(C) - bdp;
        if (q.kind === 2) {
          rimWall(A, C, hA, hC);
          continue;
        }
        if (q.kind === 3) continue;
        const lA = Math.min(hA - 0.0005, lowAt(q, A)) - 0.001,
          lC = Math.min(hC - 0.0005, lowAt(q, C)) - 0.001;
        const L = q.e[2],
          wc = Math.round(feltOf(q) * 255);
        const wn = (j) => {
          const w = dir3(...vdir(j));
          return norm([w[0] + n0[0] * 0.5, w[1] + n0[1] * 0.5, w[2] + n0[2] * 0.5]);
        };
        const na = wn(k),
          nc = wn(k2);
        wall.quad(
          wall.vert(pt(A[0], A[1], hA), na, 0, 0, wc, 0.8),
          wall.vert(pt(C[0], C[1], hC), nc, L, 0, wc, 0.8),
          wall.vert(pt(C[0], C[1], lC), nc, L, hC - lC, wc, 0.45),
          wall.vert(pt(A[0], A[1], lA), na, 0, hA - lA, wc, 0.45),
        );
      }
      for (let k = 0; k < Q.length; k++) {
        if (O[k]) continue;
        const q = E[k],
          k2 = (k + 1) % Q.length,
          A = Q[k],
          C = Q[k2];
        const a = W[k],
          b = W[k2];
        const ext = cut ? 0.0015 : 0.0015 + Math.max(S.corner, S.knotCorner) * 0.2,
          ai = [a[0] - q.e[0] * ext, a[1] - q.e[1] * ext],
          bi = [b[0] - q.e[0] * ext, b[1] - q.e[1] * ext];
        const bright = q.felt;
        const code = Math.round(bright * 255) | (Math.round(q.er[3] * 255) << 8);
        const dep = feltH(q),
          wid = gap[k] * 2,
          vis = Math.max(0.35, Math.min(1, 0.45 + ((0.5 * wid) / (dep + wid)) * 1.6));
        const segs = t.fine ? S.feltSegs + 2 : S.feltSegs;
        let prev = null;
        const flip = q.e[0] < -1e-3 || (Math.abs(q.e[0]) < 1e-3 && q.e[1] < 0);
        for (let s = 0; s <= segs; s++) {
          const f = s / segs,
            fs = flip ? 1 - f : f;
          const o = [A[0] + (C[0] - A[0]) * f, A[1] + (C[1] - A[1]) * f],
            i2 = [ai[0] + (bi[0] - ai[0]) * f, ai[1] + (bi[1] - ai[1]) * f];
          const wr = r4(pcg(Math.round(fs * 97) + Math.round(q.er[3] * 9999)));
          const wob = s > 0 && s < segs ? (wr[0] - 0.5) * dep * 0.6 : 0;
          const run = 0.8 + 0.2 * wr[1];
          const kn = (s === 0 && isKnot(A)) || (s === segs && isKnot(C)) ? 1 : 0;
          const h = lowAt(q, o) + wob + kn * dep * 0.4;
          const nf = cut ? faceN(o) : n0;
          const cur = [
            felt.vert(pt(i2[0], i2[1], h - 0.0008), nf, i2[0], i2[1], code, vis * 0.8 * run),
            felt.vert(pt(o[0], o[1], h), nf, o[0], o[1], code, Math.min(1, vis * 1.15 * run)),
          ];
          if (prev) felt.quad(prev[0], cur[0], cur[1], prev[1]);
          prev = cur;
        }
      }
      if (S.knot > 0 && full) {
        const kc = [c.u + RC, c.v],
          kr = S.knot,
          hr = r4(pcg(R[10] * 977 + R[11]));
        const hk = top - S.feltDepth * 0.3 + (hr[0] - 0.5) * 0.0006;
        const code = Math.round((0.3 + 0.4 * hr[1]) * 255) | (R[10] << 8) | (1 << 16);
        const ctr = felt.vert(pt(kc[0], kc[1], hk + 0.0006), n0, kc[0], kc[1], code, 1);
        const ring = [],
          NK = t.fine ? 12 : 6;
        for (let m = 0; m < NK; m++) {
          const an = (m * 2 * Math.PI) / NK,
            rr = kr * (2.05 + 0.55 * Math.cos(3 * an)) * (0.85 + 0.3 * hr[m & 3]);
          const p = [kc[0] + Math.cos(an) * rr, kc[1] + Math.sin(an) * rr],
            d = dir3(Math.cos(an), Math.sin(an));
          ring.push(
            felt.vert(
              pt(p[0], p[1], hk - S.feltDepth * 0.8),
              norm([n0[0] + d[0] * 0.5, n0[1] + d[1] * 0.5, n0[2] + d[2] * 0.5]),
              p[0],
              p[1],
              code,
              0.8,
            ),
          );
        }
        for (let m = 0; m < NK; m++) felt.tri(ctr, ring[m], ring[(m + 1) % NK]);
      }
      if (chipped && chipped.lost.length >= 3) {
        stats.chips++;
        const { cn, d, sz, lost } = chipped,
          tg = [-cn[1], cn[0]];
        const on = lost.filter((p) => Math.abs(p[0] * cn[0] + p[1] * cn[1] - d) < 1e-6);
        if (on.length === 2) {
          const [A, C] = on,
            M = [(A[0] + C[0]) / 2, (A[1] + C[1]) / 2],
            half = Math.hypot(C[0] - A[0], C[1] - A[1]) / 2;
          const rnd = (m) => r4(pcg(R[10] * 131 + R[11] * 7 + m));
          const out3 = dir3(cn[0], cn[1]);
          const nf = (s) => norm([n0[0] + out3[0] * s, n0[1] + out3[1] * s, n0[2] + out3[2] * s]);
          const N = 9,
            lip = [],
            brk = [],
            foot = [];
          const tip = chipped.corner,
            deep = 0.003 + sz * 0.15;
          for (let m = 0; m <= N; m++) {
            const f = m / N,
              r = rnd(m),
              p = [A[0] + (C[0] - A[0]) * f, A[1] + (C[1] - A[1]) * f];
            const back = m === 0 || m === N ? 0.001 : sz * (0.35 + 0.7 * r[0]) * Math.sin(f * Math.PI) ** 0.5 + 0.001;
            const l = [
              p[0] - cn[0] * back + tg[0] * (r[1] - 0.5) * half * 0.2,
              p[1] - cn[1] * back + tg[1] * (r[1] - 0.5) * half * 0.2,
            ];
            const g = [p[0] + (tip[0] - p[0]) * (0.75 + 0.2 * r[2]), p[1] + (tip[1] - p[1]) * (0.75 + 0.2 * r[2])];
            const jit = dir3(tg[0] * (r[3] - 0.5), tg[1] * (r[3] - 0.5));
            const nj = (s) => {
              const v = nf(s);
              return norm([v[0] + jit[0] * 0.6, v[1] + jit[1] * 0.6, v[2] + jit[2] * 0.6]);
            };
            lip.push(chip.vert(pt(l[0], l[1], H(l) + 0.00025), nj(0.25), l[0], l[1], 0, 1));
            const pb = [p[0] - cn[0] * 0.0015, p[1] - cn[1] * 0.0015];
            brk.push(chip.vert(pt(pb[0], pb[1], H(pb) + 0.0002), nj(0.6), pb[0], pb[1], 0.5, 0.9));
            foot.push(chip.vert(pt(g[0], g[1], H(g) - deep - r[1] * 0.002), nj(1.2), g[0], g[1], 1, 0.6));
          }
          for (let m = 0; m < N; m++) {
            chip.quad(lip[m], lip[m + 1], brk[m + 1], brk[m]);
            chip.quad(brk[m], brk[m + 1], foot[m + 1], foot[m]);
          }
          const hb = top - S.feltDepth - 0.001,
            code = 110 | (R[10] << 8);
          const ids = lost.map((p) => {
            const e = [p[0] + cn[0] * 0.004, p[1] + cn[1] * 0.004];
            return felt.vert(pt(e[0], e[1], hb), n0, e[0], e[1], code, 0.6);
          });
          const ids2 = lost.map((p) =>
            felt.vert(pt(p[0] - cn[0] * 0.002, p[1] - cn[1] * 0.002, hb), n0, p[0], p[1], code, 0.6),
          );
          for (let m = 1; m < ids.length - 1; m++) {
            felt.tri(ids[0], ids[m], ids[m + 1]);
            felt.tri(ids2[0], ids2[m], ids2[m + 1]);
          }
        }
      }
    }
    function describe(c, outer) {
      const t = (c.t ||= byKey.get(c.i * 4096 + c.j)),
        R = t.R,
        cut = c.cut;
      const full = !cut && c.poly.length === 6 && Math.abs(area(c.poly) - du * P) < 1e-5;
      const edges = c.poly.map((A, k) => {
        const C = c.poly[(k + 1) % c.poly.length],
          e = outN(A, C),
          mu = (A[0] + C[0]) / 2,
          mv = (A[1] + C[1]) / 2;
        const onHex = Math.abs((mu - c.u) * e[0] + (mv - c.v) * e[1] - P / 2) < 1e-3;
        const m = onHex ? [c.u + (e[0] * P) / 2, c.v + (e[1] * P) / 2] : [mu, mv],
          er = edgeRand(m[0], m[1], bd.seed),
          open = outer[k] === 2;
        const side = onHex ? ((Math.round(((Math.atan2(e[1], e[0]) * 180) / Math.PI - 30) / 60) % 6) + 6) % 6 : -1;
        const o = side >= 0 ? nb(c, side) : null;
        return {
          a: A,
          b: C,
          n: [e[0], e[1]],
          len: e[2],
          mid: m,
          side,
          open,
          nb: o && o !== 'cut' ? [o.i, o.j] : null,
          gap: open ? 0 : halfGap(S, t, e, er),
          feltDepth: feltDepth(S, er),
          felt: feltBright(S, er, m[0], m[1], bd.seed),
          rnd: er,
        };
      });
      const I = identity(c.i, c.j, bd.seed),
        Fd = fieldAt(c.u, c.v, bd.seed);
      const height = (q) => (cut ? LOW + (top - LOW) * taperT(cut.dist(q), TW, EZ) : top) + seat(c, q);
      return {
        band: bd.idx,
        i: c.i,
        j: c.j,
        u: c.u,
        v: c.v,
        x: c.x,
        th: bd.thOf(c.v),
        poly: c.poly,
        full,
        cut,
        solid: t.hand ? t.hand === 2 : t.near,
        offered: t.hand === 2,
        edges,
        height,
        seat: t.dz,
        shift: [t.su, t.sv],
        lean: [t.tu * S.tilt * rel, t.tv * S.tilt * rel],
        geoLean: [t.tu * t.gt, t.tv * t.gt],
        tone: I.tone,
        rough: I.rough,
        sheen: I.sheen,
        odd: I.odd,
        rnd: I.r,
        felt: s8(R[7]),
        lot: { tone: s8(R[0]), rough: s8(R[1]), felt: s8(R[2]), broad: s8(R[3]), ring: s8(R[15]), id: R[14] },
        chip: full && isChipped(S, R) ? chipOf(S, R) : null,
        knot: full && S.knot > 0 ? [c.u + RC, c.v] : null,
        code: t.code,
        bytes: R,
        patch: Fd.patch,
        spread: spreadOf(Fd.patch, S),
        bias: Fd.bias,
        fine: t.fine,
        corner: S.corner,
      };
    }
    return { cell, describe };
  }
  function finish() {
    stats.tris = bufs.reduce((s, b) => s + b.m / 3, 0);
    stats.verts = bufs.reduce((s, b) => s + b.n, 0);
    return stats;
  }
  return { band, finish, stats };
}
