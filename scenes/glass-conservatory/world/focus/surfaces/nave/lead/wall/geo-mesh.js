import { BW, BH, PANELS, F, NF, GS, cellU } from './geo-plan.js';
const K = Object.fromEntries(F.map((f, i) => [f, i]));

export function unpack(buf) {
  const A = new Float32Array(buf);
  let o = 0;
  const n = A[o++];
  const grids = [];
  for (const p of PANELS) {
    const nx = A[o++],
      ny = A[o++],
      m = nx * ny;
    const ch = (i) => A.subarray(o + i * m, o + i * m + m);
    grids.push({ nx, ny, d: ch(0), wu: ch(1), wv: ch(2) });
    o += 3 * m;
  }
  return { grids, rec: A.subarray(o, o + n * NF), n };
}
export function sample(p, g, A, u, v) {
  const x = Math.min(Math.max((u - p.u0) / GS, 0), g.nx - 1.001),
    y = Math.min(Math.max((v - p.v0) / GS, 0), g.ny - 1.001);
  const i = x | 0,
    j = y | 0,
    a = x - i,
    b = y - j,
    k = j * g.nx + i;
  return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + g.nx] * (1 - a) + A[k + g.nx + 1] * a) * b;
}

class Mesh {
  constructor(cap = 1 << 16) {
    this.cap = cap;
    this.n = 0;
    this.side = 0;
    this.V = new Float32Array(cap * 20);
    this.I = [];
  }
  v(p, u, y, d, nu, nv, nn, cu, cv, A, rel, chip, mort, mode) {
    if (this.n === this.cap) {
      const W = new Float32Array(this.cap * 40);
      W.set(this.V);
      this.V = W;
      this.cap *= 2;
    }
    const V = this.V,
      o = this.n * 20,
      l = Math.hypot(nu, nv, nn) || 1;
    if (p.axis === 0) {
      V[o] = p.at;
      V[o + 1] = y;
      V[o + 2] = u;
      V[o + 3] = nn / l;
      V[o + 4] = nv / l;
      V[o + 5] = nu / l;
    } else {
      V[o] = u;
      V[o + 1] = y;
      V[o + 2] = p.at;
      V[o + 3] = nu / l;
      V[o + 4] = nv / l;
      V[o + 5] = nn / l;
    }
    V[o + 6] = cu;
    V[o + 7] = cv;
    V[o + 8] = A[0];
    V[o + 9] = A[1];
    V[o + 10] = A[2];
    V[o + 11] = A[3];
    V[o + 12] = d;
    V[o + 13] = mort;
    V[o + 14] = p.i + 8 * mode;
    V[o + 15] = this.side;
    V[o + 16] = rel;
    V[o + 17] = A[4];
    V[o + 18] = A[5];
    V[o + 19] = chip;
    return this.n++;
  }
  t(p, a, b, c) {
    if (p.axis === 0) this.I.push(a, c, b);
    else this.I.push(a, b, c);
  }
  q(p, a, b, c, d) {
    this.t(p, a, b, c);
    this.t(p, a, c, d);
  }
  build() {
    const n = this.n,
      V = this.V,
      cut = (o, w) => {
        const R = new Float32Array(n * w);
        for (let i = 0; i < n; i++) for (let k = 0; k < w; k++) R[i * w + k] = V[i * 20 + o + k];
        return R;
      };
    return {
      position: cut(0, 3),
      normal: cut(3, 3),
      uv: cut(6, 2),
      color: cut(8, 4),
      wind: cut(12, 4),
      extra: cut(16, 4),
      index: Uint32Array.from(this.I),
    };
  }
}

const EPS = 0.0004;
export function buildBricks(D) {
  const out = PANELS.map(() => new Mesh(4096));
  const R = D.rec,
    rows = new Map();
  for (let b = 0; b < D.n; b++) {
    const o = b * NF,
      k = R[o + K.p] * 1000 + R[o + K.r] + 500;
    if (!rows.has(k)) rows.set(k, []);
    rows.get(k).push({ u0: R[o + K.u0], u1: R[o + K.u1], bed: R[o + K.bed] });
  }
  for (let b = 0; b < D.n; b++) {
    const o = b * NF,
      g = (f) => R[o + K[f]];
    const p = PANELS[g('p')],
      G = D.grids[p.i],
      M = out[p.i];
    const c = g('c'),
      r = g('r'),
      u0 = g('u0'),
      u1 = g('u1'),
      v0 = g('v0'),
      v1 = g('v1');
    const cu0 = cellU(c, r),
      cv0 = r * BH,
      mc = cu0 + BW / 2,
      mv = cv0 + BH / 2;
    const h = g('h'),
      tu = g('tu'),
      tv = g('tv'),
      bed = g('bed'),
      jw = g('jw'),
      chip = g('chip'),
      cs = g('cs'),
      e0 = g('e0'),
      e1 = g('e1'),
      spall = g('spall'),
      roll = g('roll'),
      act = g('act'),
      bev = g('bev'),
      bow = g('bow'),
      seed = g('seed'),
      gap0 = g('gap'),
      wear = g('wear'),
      gap = p.sparse ? 0 : gap0,
      join = p.sparse ? gap0 : 0;
    const A = [g('cr'), g('cg'), g('cb'), g('ca'), g('moss'), g('wet')];
    if (p.sparse && e0 + e1 <= 0) continue;
    M.side = 0;
    const open0 = p.pier && p.open[0] && u0 <= p.u0 + 1e-4,
      open1 = p.pier && p.open[1] && u1 >= p.u1 - 1e-4;
    const push = p.sparse ? e1 * 0.6 : 0;
    const lift = p.pier ? 0.003 - bed : 0,
      broad = (u, v) => sample(p, G, G.d, u, v) + lift + push;
    const W = (u, v) => [u + sample(p, G, G.wu, u, v), v + sample(p, G, G.wv, u, v)];
    const cuv = (u, v) => [
      Math.min(Math.max(u, cu0 + EPS), cu0 + BW - EPS),
      Math.min(Math.max(v, cv0 + EPS), cv0 + BH - EPS),
    ];
    let stepping = false;
    const stepOf = (u) => (!stepping ? 0 : open1 && u > u1 - 0.04 ? e1 : open0 && u < u0 + 0.04 ? -e0 : 0);
    const vert = (u, v, rel, n, mort, mode, ch = 0, abs = null) => {
      const w = W(u, v),
        q = cuv(u, v);
      M.side = stepOf(u);
      return M.v(p, w[0], w[1], abs ?? broad(u, v) + rel, n[0], n[1], n[2], q[0], q[1], A, rel + lift, ch, mort, mode);
    };
    const bu0 = u0,
      bu1 = u1;
    const bn = [0, 0, 1];
    const bv = (u, v) => vert(u, v, bed, bn, 1, 0);
    M.q(p, bv(bu0, v0), bv(bu1, v0), bv(bu1, v1), bv(bu0, v1));
    if (!p.pier) {
      const skirt = (ua, va, ub, vb, low, n) => {
        if (low > bed - 0.0015) return;
        const lo = low - 0.002;
        M.q(
          p,
          vert(ua, va, lo, n, 1, 1),
          vert(ub, vb, lo, n, 1, 1),
          vert(ub, vb, bed, n, 1, 1),
          vert(ua, va, bed, n, 1, 1),
        );
      };
      const seal = (ua, va, ub, vb, n) => {
        const lo = bed - 0.004;
        M.q(
          p,
          vert(ua, va, lo, n, 1, 1),
          vert(ub, vb, lo, n, 1, 1),
          vert(ub, vb, 0.01, n, 1, 1, 0, 0.004),
          vert(ua, va, 0.01, n, 1, 1, 0, 0.004),
        );
      };
      const lowIn = (rr, ua, ub) => {
        let m = 1;
        for (const q of rows.get(p.i * 1000 + rr + 500) || [])
          if (q.u1 > ua + 1e-4 && q.u0 < ub - 1e-4) m = Math.min(m, q.bed);
        return m;
      };
      const nb = (d) => {
        const j = o + d * NF;
        return j >= 0 && j < D.n * NF && R[j + K.p] === p.i && R[j + K.r] === r ? R[j + K.bed] : 1;
      };
      const up = lowIn(r + 1, u0, u1),
        dn = lowIn(r - 1, u0, u1),
        rt = nb(1),
        lf = nb(-1);
      if (up > 0.5) seal(u0, v1, u1, v1, [0, -1, 0.6]);
      else skirt(u1, v1, u0, v1, up, [0, 1, 0.6]);
      if (dn > 0.5) seal(u1, v0, u0, v0, [0, 1, 0.6]);
      else skirt(u0, v0, u1, v0, dn, [0, -1, 0.6]);
      if (rt > 0.5) seal(u1, v1, u1, v0, [-1, 0, 0.6]);
      else skirt(u1, v0, u1, v1, rt, [1, 0, 0.6]);
      if (lf > 0.5) seal(u0, v0, u0, v1, [1, 0, 0.6]);
      else skirt(u0, v1, u0, v0, lf, [-1, 0, 0.6]);
    }
    const a0 = open0 ? u0 - e0 : u0 + jw,
      a1 = open1 ? u1 + e1 : u1 - jw - Math.min(gap, (u1 - u0) * 0.2),
      b0 = join & 1 ? v0 : v0 + jw,
      b1 = join & 2 ? v1 : v1 - jw;
    if (a1 - a0 < 0.01 || b1 - b0 < 0.01) continue;
    stepping = !!p.pier;
    const C = [
      [a0, b0],
      [a1, b0],
      [a1, b1],
      [a0, b1],
    ];
    let O = [];
    const face = (u, v) => Math.max(h + tu * (u - mc) + tv * (v - mv), bed + 0.002);
    for (let k = 0; k < 4; k++) {
      const P = C[k],
        Pp = C[(k + 3) % 4],
        Pn = C[(k + 1) % 4];
      if (k === chip && cs > 0) {
        const toward = (Q, s) => {
          const dx = Q[0] - P[0],
            dy = Q[1] - P[1],
            l = Math.hypot(dx, dy),
            t = Math.min(s * (Math.abs(dx) > 0 ? 1.5 : 0.8), l * 0.45) / l;
          return [P[0] + dx * t, P[1] + dy * t];
        };
        const X = toward(Pp, cs),
          Y = toward(Pn, cs);
        const Z = [
          (X[0] + Y[0]) / 2 + ((X[0] + Y[0]) / 2 - P[0]) * 0.25,
          (X[1] + Y[1]) / 2 + ((X[1] + Y[1]) / 2 - P[1]) * 0.25,
        ];
        O.push([...X, 1], [...Z, 1], [...Y, 1]);
      } else O.push([...P, 0]);
    }
    if (roll) for (const q of O) q[1] += roll * (q[0] - mc);
    const fn = [-tu, -tv, 1];
    const drop = (q) => (q[2] ? cs * 0.35 : 0);
    if (bev > 0 && a1 - a0 > 0.05 && b1 - b0 > 0.03) {
      let sd = Math.floor(seed * 1e6) + 7;
      const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
      const rough = 0.0008 + 0.002 * wear,
        Q = [];
      const rr = () => (0.002 + 0.007 * wear) * (0.5 + rnd());
      const R0 = [];
      for (let k = 0; k < O.length; k++) {
        const P1 = O[k];
        if (P1[2]) {
          R0.push([P1[0], P1[1], 1]);
          continue;
        }
        const A0 = O[(k + O.length - 1) % O.length],
          B0 = O[(k + 1) % O.length],
          s = rr();
        const tw = (T, m) => {
          const dx = T[0] - P1[0],
            dy = T[1] - P1[1],
            l = Math.hypot(dx, dy) || 1,
            t = Math.min(s * m, l * 0.3) / l;
          return [P1[0] + dx * t, P1[1] + dy * t, 0];
        };
        const X = tw(A0, Math.abs(A0[0] - P1[0]) > 0.01 ? 1.4 : 1),
          Y = tw(B0, Math.abs(B0[0] - P1[0]) > 0.01 ? 1.4 : 1);
        R0.push(X, Y);
      }
      for (let k = 0; k < R0.length; k++) {
        const P1 = R0[k],
          P2 = R0[(k + 1) % R0.length];
        Q.push([P1[0], P1[1], P1[2]]);
        const dx = P2[0] - P1[0],
          dy = P2[1] - P1[1],
          l = Math.hypot(dx, dy);
        if (l > 0.07) {
          const n = l > 0.14 ? 3 : 2;
          for (let i = 1; i < n; i++) {
            const t = (i + (rnd() - 0.5) * 0.5) / n,
              off = (rnd() - 0.25) * rough * 2;
            Q.push([P1[0] + dx * t - (dy / l) * off, P1[1] + dy * t + (dx / l) * off, 0]);
          }
        }
      }
      const N = Q.length,
        mu = (a0 + a1) / 2,
        my = (b0 + b1) / 2 + roll * (mu - mc),
        hw = (a1 - a0) / 2,
        hh = (b1 - b0) / 2;
      const nrm = Q.map((q, k) => {
        const A0 = Q[(k + N - 1) % N],
          B0 = Q[(k + 1) % N];
        const e = (s, t) => {
          const x = t[0] - s[0],
            y = t[1] - s[1],
            l = Math.hypot(x, y) || 1;
          return [y / l, -x / l];
        };
        const m1 = e(A0, q),
          m2 = e(q, B0);
        let x = m1[0] + m2[0],
          y = m1[1] + m2[1];
        const l = Math.hypot(x, y) || 1;
        x /= l;
        y /= l;
        return [x, y, 1 / Math.max(x * m1[0] + y * m1[1], 0.7)];
      });
      const ph = rnd() * 6.3,
        ph2 = rnd() * 6.3,
        amp = 0.0006 + 0.0016 * wear,
        su = mu + (rnd() - 0.5) * hw;
      const lump = (u, v) => {
        const x = (u - mu) / hw,
          y = (v - my) / hh,
          dome = Math.max(0, 1 - x * x * x * x) * Math.max(0, 1 - y * y);
        const dish = spall > 0 ? spall * Math.exp(-(((u - su) / (hw * 0.6)) ** 2 + ((v - my) / (hh * 0.8)) ** 2)) : 0;
        return bow * dome + amp * dome * (Math.sin(u * 38 + ph) * 0.6 + Math.sin(u * 23 - v * 60 + ph2) * 0.6) - dish;
      };
      const H = (u, v) => Math.max(face(u, v) + lump(u, v), bed + 0.003);
      const NF2 = (u, v, k = 1.3) => {
        const e = 0.008;
        return [
          -(tu + (k * (lump(u + e, v) - lump(u - e, v))) / (2 * e)),
          -(tv + (k * (lump(u, v + e) - lump(u, v - e))) / (2 * e)),
          1,
        ];
      };
      const ring = Q.map((q, k) => {
        const [nx, ny, s] = nrm[k],
          w = Math.min(bev * (q[2] ? 1.8 : 0.6 + 0.9 * rnd()), hh * 0.4),
          iu = q[0] - nx * w * s,
          iv = q[1] - ny * w * s;
        const hi = Math.max(H(iu, iv) - (q[2] ? cs * 0.15 : 0), bed + 0.003),
          ho = Math.max(hi - w * 0.9 - (q[2] ? cs * 0.25 : 0), bed + 0.0015);
        const fi = NF2(iu, iv);
        const ch = q[2] ? 1 : 0;
        const mu2 = mu + (iu - mu) * 0.62,
          mv2 = my + (iv - my) * 0.45,
          l2 = lump(mu2, mv2);
        return {
          q,
          hi,
          ho,
          inner: vert(iu, iv, hi, fi, 0, 4, ch * 0.6),
          mid:
            spall > 0
              ? vert(mu2, mv2, H(mu2, mv2), NF2(mu2, mv2), 0, 4, Math.min(1, Math.max(0, -l2 / spall) * 1.3))
              : 0,
          outer: vert(q[0], q[1], ho, [fi[0] + nx * 0.8, fi[1] + ny * 0.8, 1], 0, 4, ch),
        };
      });
      const ctr = vert(
        mu,
        my,
        H(mu, my),
        NF2(mu, my),
        0,
        4,
        spall > 0 ? Math.min(1, Math.max(0, -lump(mu, my) / spall) * 1.3) : 0,
      );
      for (let k = 0; k < N; k++) {
        const A1 = ring[k],
          B1 = ring[(k + 1) % N];
        if (spall > 0) {
          M.t(p, A1.mid, B1.mid, ctr);
          M.q(p, A1.inner, B1.inner, B1.mid, A1.mid);
        } else M.t(p, A1.inner, B1.inner, ctr);
        M.q(p, A1.outer, B1.outer, B1.inner, A1.inner);
        let dx = B1.q[0] - A1.q[0],
          dy = B1.q[1] - A1.q[1];
        const l = Math.hypot(dx, dy) || 1;
        dx /= l;
        dy /= l;
        const nu = dy,
          nv = -dx,
          brk = A1.q[2] && B1.q[2] ? 1 : 0;
        if (!brk && nu < -0.9) continue;
        const n = [nu, nv, brk ? 0.9 : 0.55],
          lw = bed - 0.002;
        M.q(
          p,
          vert(A1.q[0], A1.q[1], lw, n, 0, 1, brk),
          vert(B1.q[0], B1.q[1], lw, n, 0, 1, brk),
          vert(B1.q[0], B1.q[1], B1.ho, n, 0, 1, brk),
          vert(A1.q[0], A1.q[1], A1.ho, n, 0, 1, brk),
        );
      }
      continue;
    }
    const top = O.map((q) =>
      vert(q[0], q[1], Math.max(face(q[0], q[1]) - drop(q), bed + 0.002), fn, 0, 0, q[2] ? 1 : 0),
    );
    if (spall > 0 || (chip >= 0 && cs > 0)) {
      const mu = (a0 + a1) / 2 + (spall > 0 ? (cs - 0.015) * 2 : 0),
        my = (b0 + b1) / 2;
      const ctr = vert(mu, my, Math.max(face(mu, my) - spall, bed + 0.002), fn, 0, 0, spall > 0 ? 0.6 : 0);
      for (let k = 0; k < O.length; k++) {
        const k2 = (k + 1) % O.length;
        if (spall > 0) {
          const P1 = O[k],
            P2 = O[k2],
            h1 = face(P1[0], P1[1]) - drop(P1),
            h2 = face(P2[0], P2[1]) - drop(P2),
            h3 = face(mu, my) - spall;
          const e1x = P2[0] - P1[0],
            e1y = P2[1] - P1[1],
            e1z = h2 - h1,
            e2x = mu - P1[0],
            e2y = my - P1[1],
            e2z = h3 - h1;
          const n = [e1y * e2z - e1z * e2y, e1z * e2x - e1x * e2z, e1x * e2y - e1y * e2x];
          M.t(
            p,
            vert(P1[0], P1[1], h1, n, 0, 0, 0.3),
            vert(P2[0], P2[1], h2, n, 0, 0, 0.3),
            vert(mu, my, h3, n, 0, 0, 1),
          );
        } else M.t(p, top[k], top[k2], ctr);
      }
    } else M.q(p, top[0], top[1], top[2], top[3]);
    for (let k = 0; k < O.length; k++) {
      const P1 = O[k],
        P2 = O[(k + 1) % O.length];
      let dx = P2[0] - P1[0],
        dy = P2[1] - P1[1];
      const l = Math.hypot(dx, dy) || 1;
      dx /= l;
      dy /= l;
      const nu = dy,
        nv = -dx,
        brk = P1[2] && P2[2] ? 1 : 0;
      const out1 = open1 && e1 > 0.002 && nu > 0.3 && P1[0] > u1 - 0.03 && P2[0] > u1 - 0.03,
        out0 = open0 && e0 > 0.002 && nu < -0.3 && P1[0] < u0 + 0.03 && P2[0] < u0 + 0.03;
      const ret = out0 || out1;
      if (!ret && !brk && p.axis === 0 && nu < -0.9) continue;
      if ((join & 1 && nv < -0.9) || (join & 2 && nv > 0.9)) continue;
      const h1 = Math.max(face(P1[0], P1[1]) - drop(P1), bed + 0.002),
        h2 = Math.max(face(P2[0], P2[1]) - drop(P2), bed + 0.002);
      if (ret) {
        const lo = -p.pier - 0.01,
          n = [nu < 0 ? -1 : 1, 0, 0];
        const full = (q) => [q[0], Math.abs(q[1] - b0) < 1e-5 ? v0 : Math.abs(q[1] - b1) < 1e-5 ? v1 : q[1]];
        const Q1 = full(P1),
          Q2 = full(P2);
        const AR = [A[0] * 0.85, A[1] * 0.85, A[2] * 0.85, A[3] * 0.95, A[4], A[5]];
        const rv = (q, d) => {
          const w = W(q[0], q[1]);
          M.side = nu < 0 ? -e0 : e1;
          return M.v(p, w[0], w[1], d, n[0], 0, 0, p.at + d, w[1], AR, 0, brk, 0, 3);
        };
        if (!join) M.q(p, rv(Q1, lo), rv(Q2, lo), rv(Q2, lift + push + h2), rv(Q1, lift + push + h1));
        else if (!(join & 1)) {
          const top = v0 + (join >> 2) * BH,
            R1 = [Q1[0], Q1[1] > Q2[1] ? top : v0],
            R2 = [Q2[0], Q2[1] > Q1[1] ? top : v0];
          M.q(p, rv(R1, lo), rv(R2, lo), rv(R2, lift + push + h2), rv(R1, lift + push + h1));
        }
        const inner = nu < 0 ? u0 + 0.01 : u1 - 0.01;
        for (const [q, hh, s] of [
          [Q1[1] > Q2[1] ? Q1 : Q2, Q1[1] > Q2[1] ? h1 : h2, 1],
          [Q1[1] > Q2[1] ? Q2 : Q1, Q1[1] > Q2[1] ? h2 : h1, -1],
        ]) {
          if ((s < 0 && join & 1) || (s > 0 && join & 2)) continue;
          const cv2 = (x, d) => {
            const w = W(x, q[1]);
            M.side = x === inner ? 0 : nu < 0 ? -e0 : e1;
            return M.v(p, w[0], w[1], d, n[0], 0, 0, p.at + d, w[1], AR, 0, 0, 0, 3);
          };
          const i0 = cv2(inner, lo),
            o0 = cv2(q[0], lo),
            o1 = cv2(q[0], lift + push + hh),
            i1 = cv2(inner, lift + push + hh);
          if (s > 0 === nu > 0) M.q(p, i1, o1, o0, i0);
          else M.q(p, i0, o0, o1, i1);
        }
        continue;
      }
      const n = [nu, nv, brk ? 0.9 : 0.45],
        lw = bed - 0.002;
      M.q(
        p,
        vert(P1[0], P1[1], lw, n, 0, 1, brk),
        vert(P2[0], P2[1], lw, n, 0, 1, brk),
        vert(P2[0], P2[1], h2, n, 0, 1, brk),
        vert(P1[0], P1[1], h1, n, 0, 1, brk),
      );
    }
  }
  return out;
}

export function joinMeshes(list) {
  const M = new Mesh(list.reduce((s, m) => s + m.n, 0) || 1);
  for (const m of list) {
    M.V.set(m.V.subarray(0, m.n * 20), M.n * 20);
    for (const i of m.I) M.I.push(i + M.n);
    M.n += m.n;
  }
  return M;
}

export function buildSheet(p, G, tris, M = new Mesh(8192)) {
  const vert = (q) => M.v(p, q[0], q[1], 0, 0, 0, 1, q[0], q[1], q.slice(2), 0, 0, 0, 2);
  for (let i = 0; i < tris.length; i += 3) {
    let [a, b, c] = [tris[i], tris[i + 1], tris[i + 2]];
    if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0) [b, c] = [c, b];
    M.t(p, vert(a), vert(b), vert(c));
  }
  return M;
}
