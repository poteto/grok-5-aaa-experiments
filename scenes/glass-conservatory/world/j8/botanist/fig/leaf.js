import { sub, add, scale, madd, dot, norm, clamp, mix, ss, rng } from '../lib.js';

export const DEF = {
  form: 1,
  cup: 0.015,
  twist: 0.02,
  sag: 0.02,
  whole: 0.016,
  tone: 1,
  vein: 0.8,
  occ: 1,
  rim: 1,
  keep: 0.5,
};

const GRIDS = {
  72: [4, 3, 3],
  120: [4, 3, 5],
  288: [8, 6, 3],
  480: [8, 6, 5],
  360: [10, 6, 3],
  600: [10, 6, 5],
  768: [16, 8, 3],
  1280: [16, 8, 5],
  648: [12, 9, 3],
  1080: [12, 9, 5],
};

export class Buf {
  constructor(cap = 20000) {
    this.n = 0;
    this.ni = 0;
    this.cap = cap;
    this.P = new Float32Array(cap * 3);
    this.N = new Float32Array(cap * 3);
    this.U = new Float32Array(cap * 2);
    this.C = new Float32Array(cap * 4);
    this.E = new Float32Array(cap * 4);
    this.B = new Float32Array(cap * 3);
    this.G = new Float32Array(cap);
    this.I = new Uint32Array(cap * 6);
  }
  room(nv, ni) {
    if (this.n + nv > this.cap) {
      let c = this.cap * 2;
      while (c < this.n + nv) c *= 2;
      const g = (A, s) => {
        const B = new Float32Array(c * s);
        B.set(A);
        return B;
      };
      this.P = g(this.P, 3);
      this.N = g(this.N, 3);
      this.U = g(this.U, 2);
      this.C = g(this.C, 4);
      this.E = g(this.E, 4);
      this.B = g(this.B, 3);
      this.G = g(this.G, 1);
      this.cap = c;
    }
    if (this.ni + ni > this.I.length) {
      const J = new Uint32Array(Math.max(this.I.length * 2, this.ni + ni));
      J.set(this.I);
      this.I = J;
    }
  }
  t(a, b, c) {
    this.I[this.ni++] = a;
    this.I[this.ni++] = b;
    this.I[this.ni++] = c;
  }
  copy(g, T) {
    const I = g.index,
      n = T ? T.length : I.length / 3;
    const map = T ? new Map() : null;
    if (!T) {
      const nv = g.position.length / 3;
      this.room(nv, I.length);
      this.P.set(g.position, this.n * 3);
      this.N.set(g.normal, this.n * 3);
      this.U.set(g.uv, this.n * 2);
      this.C.set(g.color, this.n * 4);
      this.E.set(g.extra, this.n * 4);
      this.B.set(g.bind, this.n * 3);
      this.G.set(g.gain, this.n);
      for (let i = 0; i < I.length; i++) this.I[this.ni + i] = I[i] + this.n;
      this.n += nv;
      this.ni += I.length;
      return;
    }
    this.room(n * 3, n * 3);
    for (const t of T)
      for (let j = 0; j < 3; j++) {
        const v = I[t + j];
        let w = map.get(v);
        if (w === undefined) {
          w = this.n++;
          map.set(v, w);
          this.P.set(g.position.subarray(v * 3, v * 3 + 3), w * 3);
          this.N.set(g.normal.subarray(v * 3, v * 3 + 3), w * 3);
          this.U.set(g.uv.subarray(v * 2, v * 2 + 2), w * 2);
          this.C.set(g.color.subarray(v * 4, v * 4 + 4), w * 4);
          this.E.set(g.extra.subarray(v * 4, v * 4 + 4), w * 4);
          this.B.set(g.bind.subarray(v * 3, v * 3 + 3), w * 3);
          this.G[w] = g.gain[v];
        }
        this.I[this.ni++] = w;
      }
  }
  done() {
    const n = this.n;
    return {
      position: this.P.subarray(0, n * 3),
      normal: this.N.subarray(0, n * 3),
      uv: this.U.subarray(0, n * 2),
      color: this.C.subarray(0, n * 4),
      extra: this.E.subarray(0, n * 4),
      bind: this.B.subarray(0, n * 3),
      gain: this.G.subarray(0, n),
      wind: new Float32Array(n * 4),
      index: this.I.subarray(0, this.ni),
    };
  }
}

function ungrid(I, T, t0, nu, nv, out, o) {
  const W = nu + 1;
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const t = T[t0 + (j * nu + i) * 2],
        s = T[t0 + (j * nu + i) * 2 + 1];
      const a = I[t],
        c1 = I[t + 1],
        x = I[t + 2],
        c = I[s + 1];
      let A1, C1, C0;
      if (I[s + 1] === I[t + 2]) {
        A1 = c1;
        C1 = x;
        C0 = I[s + 2];
      } else {
        C1 = c1;
        A1 = x;
        C0 = c;
      }
      const k = o + j * W + i;
      out[k] = a;
      out[k + 1] = A1;
      out[k + W] = C0;
      out[k + W + 1] = C1;
    }
}
const qOf = (u) => {
  const q0 = u * 2 - 1;
  return Math.sign(q0) * Math.abs(q0) ** 1.3;
};
const cr = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

export function plan(leaf, o = {}) {
  const K = { ...DEF, ...o },
    g = leaf.geo,
    I = g.index,
    P = g.position,
    U = g.uv,
    G = GRIDS[leaf.blade.length];
  if (!G || leaf.stalk.length !== 20) return null;
  const [nu, nv, nl] = G,
    W = nu + 1,
    per = W * (nv + 1),
    map = new Int32Array(per * nl),
    hm = nu >> 1;
  for (let l = 0; l < nl; l++) ungrid(I, leaf.blade, l * nu * nv * 2, nu, nv, map, l * per);
  const id = (l, i, j) => map[l * per + j * W + i],
    at = (v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
  if (
    Math.abs(U[id(0, 0, nv) * 2] - 0.14) > 0.01 ||
    Math.abs(U[id(0, nu, nv) * 2] - 0.86) > 0.01 ||
    Math.abs(U[id(nl - 1, hm, nv) * 2] - 0.5) > 0.01
  )
    return null;
  const NC = nl * nu + 1,
    R1 = nv + 1,
    S = new Float32Array(NC * R1 * 3),
    SN = new Float32Array(NC * R1 * 3),
    E = new Float32Array(NC);
  for (let c = 0; c < NC; c++) {
    const l = Math.min(nl - 1, (c / nu) | 0),
      i = c - l * nu;
    let e = 0;
    for (let j = 0; j <= nv; j++) {
      const v = id(l, i, j),
        k = (c * R1 + j) * 3;
      for (let a = 0; a < 3; a++) {
        S[k + a] = P[v * 3 + a];
        SN[k + a] = g.normal[v * 3 + a];
      }
      if (j) e += Math.hypot(S[k] - S[k - 3], S[k + 1] - S[k - 2], S[k + 2] - S[k - 1]);
    }
    E[c] = Math.max(e, 0.005);
  }
  const pt = (c, j) => {
    const k = (c * R1 + j) * 3;
    return [S[k], S[k + 1], S[k + 2]];
  };
  let O = [0, 0, 0],
    N = [0, 0, 0];
  for (let c = 0; c < NC; c++) {
    O = madd(O, pt(c, 0), 1 / NC);
    const k = (c * R1 + 1) * 3;
    N = add(N, [SN[k], SN[k + 1], SN[k + 2]]);
  }
  N = norm(N);
  const jm = Math.max(1, Math.round(nv * 0.6)),
    dir = (c) => norm(sub(pt(c, jm), O));
  const ang = (a, b) => Math.acos(clamp(dot(dir(a), dir(b)), -1, 1));
  const v0 = id(0, 0, 0),
    ex = Array.from(g.extra.subarray(v0 * 4, v0 * 4 + 4)),
    bind = Array.from(g.bind.subarray(v0 * 3, v0 * 3 + 3));
  const r = rng(Math.floor((ex[2] % 1) * 1e6) + 17),
    mid = nl >> 1,
    L = E[mid * nu + hm];
  const fm = K.form * (leaf.twig ? K.keep : 1);
  const leafCup = r.range(0.85, 1.15),
    leafSag = r.range(0.8, 1.2),
    hand = r() < 0.5 ? -1 : 1;
  const lobes = [];
  for (let l = 0; l < nl; l++) {
    const c = l * nu + hm,
      ln = E[c],
      d = l - mid;
    const lo = clamp(ang(c, l * nu), 0.2, 1.4),
      hi = clamp(ang(c, l * nu + nu), 0.2, 1.4);
    const sc = clamp(ln / 0.17, 0.6, 1.2) * fm;
    const sg = d === 0 ? hand : (r() < 0.75 ? Math.sign(d) : -Math.sign(d)) * hand;
    lobes.push({
      l,
      ln,
      lo,
      hi,
      w: 0.3 * ln,
      cup: K.cup * sc * leafCup * r.range(0.85, 1.2),
      twist: sg * K.twist * sc * r.range(0.7, 1.2),
      sag: K.sag * sc * leafSag * r.range(0.75, 1.25),
      b: 0,
    });
  }
  for (let l = 1; l < nl; l++) lobes[l].b = lobes[l - 1].b + lobes[l - 1].hi + lobes[l].lo;
  for (const q of lobes) {
    q.c = Math.cos(q.b);
    q.s = Math.sin(q.b);
  }
  for (const q of lobes) {
    let n = [0, 0, 0];
    for (let c = q.l * nu; c <= q.l * nu + nu; c++)
      for (let j = 1; j <= nv; j++) {
        const k = (c * R1 + j) * 3;
        n = add(n, [SN[k], SN[k + 1], SN[k + 2]]);
      }
    q.n = norm(n);
  }
  const ws = clamp(L / 0.17, 0.6, 1.2) * fm,
    whole = {
      b: lobes[mid].b,
      tw: hand * K.whole * ws * r.range(0.6, 1.2),
      cup: K.whole * 0.6 * ws * r.range(0.5, 1.2),
    };
  const t0 = leaf.blade[nu * 2 * Math.min(nv - 1, jm)],
    a0 = id(0, 0, Math.min(nv - 1, jm)),
    a1 = id(0, 1, Math.min(nv - 1, jm));
  const flip = I[t0] === a0 ? I[t0 + 1] !== a1 : false;
  const col = new Float32Array(per * nl * 4),
    vein = new Float32Array(nl * R1 * 3),
    tk = K.tone * (o.comp || 1);
  for (let l = 0; l < nl; l++)
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const k = l * per + j * W + i,
          v = map[k] * 4;
        for (let e = 0; e < 4; e++) {
          let x = g.color[v + e];
          if (i === hm && e < 3) {
            const b = 0.5 * (g.color[id(l, i - 1, j) * 4 + e] + g.color[id(l, i + 1, j) * 4 + e]);
            vein[(l * R1 + j) * 3 + e] = (x - b) * K.vein * tk;
            x = b;
          }
          col[k * 4 + e] = e < 3 ? x * tk : x;
        }
      }
  return {
    vein,
    whole,
    shrink: 0.05 * Math.min(1.5, fm),
    K,
    leaf,
    g,
    nu,
    nv,
    nl,
    W,
    per,
    map,
    NC,
    S,
    SN,
    E,
    col,
    O,
    N,
    L,
    lobes,
    ex,
    bind,
    flip,
    down: N[1] < -0.2 ? -1 : 1,
  };
}

function field(q, x, y, out) {
  const t = clamp(x / q.ln, 0, 1.1),
    yn = 1.2 * Math.tanh(y / q.w / 1.2),
    env = ss(0.15, 0.6, t) * (1 - 0.45 * ss(0.75, 1.05, t));
  const c = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.abs(y) / (q.w * 1.25)));
  out[0] = q.cup * (c - 0.45) * env + q.twist * yn * t * (0.5 + 0.5 * t);
  out[1] = q.sag * (t * t * (0.7 + 0.3 * t) - 0.25 * ss(0, 0.5, t));
  return out;
}

export function emit(F, out, tris, o = {}) {
  const { K, g, nu, nv, nl, W, per, map, NC, S, SN, E, col, lobes } = F,
    R1 = nv + 1,
    hm = nu >> 1;
  const cells = tris / 2 / nl;
  const M = Math.max(4, 2 * Math.round(Math.sqrt(cells * 1.1) / 2)),
    J = Math.max(3, Math.round(cells / M));
  const MC = nl * M + 1,
    J1 = J + 1,
    NV = MC * J1;
  const B0 = new Float32Array(NV * 3),
    B1 = new Float32Array(NV * 3),
    N0 = new Float32Array(NV * 3),
    D = new Float32Array(NV),
    tmp = [0, 0],
    tmp2 = [0, 0];
  const row = new Float32Array(R1 * 6);
  const dn = F.down;
  let dsum = 0,
    wsum = 0;
  for (let m = 0; m < MC; m++) {
    const l = Math.min(nl - 1, (m / M) | 0),
      i = m - l * M,
      u = i / M,
      cf = l * nu + u * nu,
      ci = Math.min(NC - 2, Math.floor(cf + 1e-6)),
      cu = cf - ci;
    const c0 = Math.max(0, ci - 1),
      c3 = Math.min(NC - 1, ci + 2);
    const e = Math.max(0.004, cr(E[c0], E[ci], E[ci + 1], E[c3], cu));
    const q = qOf(u),
      Q = lobes[l],
      a = q * (q < 0 ? Q.lo : Q.hi),
      A = Q.b + a,
      ca = Math.cos(A),
      sa = Math.sin(A);
    const nb = q < 0 ? lobes[l - 1] : lobes[l + 1];
    const bw = nb ? 0.5 * ss(0.1, 1, Math.abs(q)) : 0;
    const DN = norm(add(scale(nb ? add(scale(Q.n, 1 - bw), scale(nb.n, bw)) : Q.n, 0.6), scale(F.N, 0.4)));
    for (let j = 0; j <= nv; j++)
      for (let k = 0; k < 3; k++) {
        row[j * 6 + k] = cr(
          S[(c0 * R1 + j) * 3 + k],
          S[(ci * R1 + j) * 3 + k],
          S[((ci + 1) * R1 + j) * 3 + k],
          S[(c3 * R1 + j) * 3 + k],
          cu,
        );
        row[j * 6 + 3 + k] = mix(SN[(ci * R1 + j) * 3 + k], SN[((ci + 1) * R1 + j) * 3 + k], cu);
      }
    for (let j = 0; j <= J; j++) {
      const v = j / J,
        rf = v * nv,
        rj = Math.min(nv - 1, Math.floor(rf)),
        rv = rf - rj,
        k = (m * J1 + j) * 3;
      const r0 = Math.max(0, rj - 1) * 6,
        ra = rj * 6,
        rb = ra + 6,
        r3 = Math.min(nv, rj + 2) * 6;
      let nx = 0,
        ny = 0,
        nz = 0;
      for (let e3 = 0; e3 < 3; e3++) B0[k + e3] = cr(row[r0 + e3], row[ra + e3], row[rb + e3], row[r3 + e3], rv);
      nx = mix(row[ra + 3], row[rb + 3], rv);
      ny = mix(row[ra + 4], row[rb + 4], rv);
      nz = mix(row[ra + 5], row[rb + 5], rv);
      const nl_ = Math.hypot(nx, ny, nz) || 1;
      nx /= nl_;
      ny /= nl_;
      nz /= nl_;
      N0[k] = nx;
      N0[k + 1] = ny;
      N0[k + 2] = nz;
      const rr = e * v,
        fx = rr * ca,
        fy = rr * sa;
      field(Q, fx * Q.c + fy * Q.s, -fx * Q.s + fy * Q.c, tmp);
      let d = tmp[0],
        s = tmp[1];
      if (bw > 0) {
        const w = bw;
        if (w > 0) {
          field(nb, fx * nb.c + fy * nb.s, -fx * nb.s + fy * nb.c, tmp2);
          d += (tmp2[0] - d) * w;
          s += (tmp2[1] - s) * w;
        }
      }
      const hold = ss(0.05, 0.3, rr / F.L),
        wa = A - F.whole.b,
        wx = (rr / F.L) * Math.cos(wa),
        wy = (rr / F.L) * Math.sin(wa);
      d += F.whole.tw * wx * wy * 2.2 + F.whole.cup * (wy * wy * 1.6 - 0.2);
      d *= hold;
      s *= hold;
      const h = d - 0.6 * s * dn,
        pull = -F.shrink * ss(0.2, 1, rr / F.L);
      B1[k] = B0[k] + DN[0] * h + (B0[k] - F.O[0]) * pull;
      B1[k + 1] = B0[k + 1] + DN[1] * h - 0.4 * s + (B0[k + 1] - F.O[1]) * pull;
      B1[k + 2] = B0[k + 2] + DN[2] * h + (B0[k + 2] - F.O[2]) * pull;
      const dd = h - 0.4 * s * DN[1];
      D[m * J1 + j] = dd;
      dsum += dd * rr;
      wsum += rr;
    }
  }
  const G0 = gridN(B0, MC, J1, N0),
    G1 = gridN(B1, MC, J1, N0);
  const dm = wsum ? dsum / wsum : 0,
    occK = (K.occ * 0.07) / 0.012;
  const sv = MC * J1 + nl * J1;
  out.room(sv + MC * 2, nl * M * J * 6 + MC * 6);
  const base = [];
  for (let l = 0; l < nl; l++) {
    base.push(out.n);
    for (let i = 0; i <= M; i++) {
      const m = l * M + i,
        cf = (i / M) * nu,
        ci = Math.min(nu - 1, Math.floor(cf + 1e-6)),
        cu = cf - ci;
      const vw = Math.max(0, 1 - Math.abs(cf - hm) / Math.max(1, nu / M));
      for (let j = 0; j <= J; j++) {
        const rf = (j / J) * nv,
          rj = Math.min(nv - 1, Math.floor(rf)),
          rv = rf - rj,
          s = m * J1 + j,
          k = s * 3,
          w = out.n++,
          o3 = w * 3,
          o4 = w * 4;
        out.P[o3] = B1[k];
        out.P[o3 + 1] = B1[k + 1];
        out.P[o3 + 2] = B1[k + 2];
        let x = N0[k] + G1[k] - G0[k],
          y = N0[k + 1] + G1[k + 1] - G0[k + 1],
          z = N0[k + 2] + G1[k + 2] - G0[k + 2];
        const n = Math.hypot(x, y, z) || 1;
        out.N[o3] = x / n;
        out.N[o3 + 1] = y / n;
        out.N[o3 + 2] = z / n;
        const A = l * per + rj * W + ci,
          Bc = A + 1,
          C = A + W,
          Dd = C + 1,
          wa = (1 - cu) * (1 - rv),
          wb = cu * (1 - rv),
          wc = (1 - cu) * rv,
          wd = cu * rv;
        const va = map[A],
          vb = map[Bc],
          vc = map[C],
          vd = map[Dd];
        for (let e = 0; e < 2; e++)
          out.U[w * 2 + e] =
            g.uv[va * 2 + e] * wa + g.uv[vb * 2 + e] * wb + g.uv[vc * 2 + e] * wc + g.uv[vd * 2 + e] * wd;
        for (let e = 0; e < 4; e++) {
          out.C[o4 + e] = col[A * 4 + e] * wa + col[Bc * 4 + e] * wb + col[C * 4 + e] * wc + col[Dd * 4 + e] * wd;
          out.E[o4 + e] = F.ex[e];
        }
        if (vw > 0) {
          const q = (l * R1 + rj) * 3;
          for (let e = 0; e < 3; e++)
            out.C[o4 + e] = Math.max(0, out.C[o4 + e] + vw * mix(F.vein[q + e], F.vein[q + 3 + e], rv));
        }
        for (let e = 0; e < 3; e++) out.B[o3 + e] = F.bind[e];
        out.G[w] =
          g.gain[va] * wa +
          g.gain[vb] * wb +
          g.gain[vc] * wc +
          g.gain[vd] * wd +
          clamp((D[s] - dm) * occK * (o.under ? -1 : 1), -0.07, 0.07);
      }
    }
    const b = base[l];
    for (let i = 0; i < M; i++)
      for (let j = 0; j < J; j++) {
        const a = b + i * J1 + j,
          c = a + J1;
        if (F.flip) {
          out.t(a, c + 1, c);
          out.t(a, a + 1, c + 1);
        } else {
          out.t(a, c, c + 1);
          out.t(a, c + 1, a + 1);
        }
      }
  }
  if (o.rim && K.rim > 0) {
    const th = 0.0004 * K.rim;
    let prev = -1;
    for (let m = 0; m < MC; m++) {
      const l = Math.min(nl - 1, (m / M) | 0),
        src = base[l] + (m - l * M) * J1 + J,
        k = (m * J1 + J) * 3;
      let ex = B1[k] - B1[k - 3],
        ey = B1[k + 1] - B1[k - 2],
        ez = B1[k + 2] - B1[k - 1];
      const n = Math.hypot(ex, ey, ez) || 1;
      ex /= n;
      ey /= n;
      ez /= n;
      const w0 = out.n;
      for (let h = 0; h < 2; h++) {
        const w = out.n++;
        for (let e = 0; e < 3; e++) {
          out.P[w * 3 + e] = out.P[src * 3 + e] - h * th * out.N[src * 3 + e];
          out.B[w * 3 + e] = out.B[src * 3 + e];
        }
        out.N[w * 3] = ex;
        out.N[w * 3 + 1] = ey;
        out.N[w * 3 + 2] = ez;
        out.U[w * 2] = out.U[src * 2];
        out.U[w * 2 + 1] = out.U[src * 2 + 1];
        out.G[w] = out.G[src];
        for (let e = 0; e < 4; e++) {
          out.C[w * 4 + e] = out.C[src * 4 + e];
          out.E[w * 4 + e] = out.E[src * 4 + e];
        }
      }
      if (prev >= 0) {
        const P = out.P,
          A = prev * 3,
          Bq = A + 3,
          C = w0 * 3 + 3;
        const ux = P[Bq] - P[A],
          uy = P[Bq + 1] - P[A + 1],
          uz = P[Bq + 2] - P[A + 2],
          vx = P[C] - P[A],
          vy = P[C + 1] - P[A + 1],
          vz = P[C + 2] - P[A + 2];
        if ((uy * vz - uz * vy) * ex + (uz * vx - ux * vz) * ey + (ux * vy - uy * vx) * ez >= 0) {
          out.t(prev, prev + 1, w0 + 1);
          out.t(prev, w0 + 1, w0);
        } else {
          out.t(prev, w0 + 1, prev + 1);
          out.t(prev, w0, w0 + 1);
        }
      }
      prev = w0;
    }
  }
  out.copy(g, F.leaf.stalk);
  return { M, J, D, B0, B1, MC, J1 };
}

function gridN(P, MC, J1, ref) {
  const N = new Float32Array(P.length);
  for (let m = 0; m < MC; m++) {
    const m0 = Math.max(0, m - 1),
      m1 = Math.min(MC - 1, m + 1);
    for (let j = 0; j < J1; j++) {
      const jj = Math.max(1, j),
        a = (m0 * J1 + jj) * 3,
        b = (m1 * J1 + jj) * 3,
        c = (m * J1 + Math.max(0, jj - 1)) * 3,
        d = (m * J1 + Math.min(J1 - 1, jj + 1)) * 3,
        o = (m * J1 + j) * 3;
      const ux = P[b] - P[a],
        uy = P[b + 1] - P[a + 1],
        uz = P[b + 2] - P[a + 2],
        vx = P[d] - P[c],
        vy = P[d + 1] - P[c + 1],
        vz = P[d + 2] - P[c + 2];
      let x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      let l = Math.hypot(x, y, z);
      if (l < 1e-12) {
        N[o] = ref[o];
        N[o + 1] = ref[o + 1];
        N[o + 2] = ref[o + 2];
        continue;
      }
      if (x * ref[o] + y * ref[o + 1] + z * ref[o + 2] < 0) l = -l;
      N[o] = x / l;
      N[o + 1] = y / l;
      N[o + 2] = z / l;
    }
  }
  return N;
}
