import { KMap, fields, clamp, sat, ss, mix, n3, h3 } from './field.js';
import { VS, XS } from './prep.js';
import { dress } from './parts.js';

export const LEVELS = [0.005, 0.008, 0.013, 0.022];
const SEAM = 0.012;
const u8 = (x) => (x <= 0 ? 0 : x >= 1 ? 255 : (x * 255 + 0.5) | 0);
const s8 = (x) => (x <= -1 ? -127 : x >= 1 ? 127 : Math.round(x * 127));

export class Out {
  constructor(cap = 20000) {
    this.n = 0;
    this.ni = 0;
    this.alloc(cap);
    this.I = new Uint32Array(cap * 6);
  }
  alloc(cap) {
    const v = new ArrayBuffer(cap * VS),
      x = new ArrayBuffer(cap * XS);
    if (this.vb) {
      new Uint8Array(v).set(this.B.subarray(0, this.n * VS));
      new Uint8Array(x).set(this.XB.subarray(0, this.n * XS));
    }
    this.cap = cap;
    this.vb = v;
    this.xb = x;
    this.F = new Float32Array(v);
    this.B = new Uint8Array(v);
    this.S = new Int8Array(v);
    this.U = new Uint32Array(v);
    this.XF = new Float32Array(x);
    this.XB = new Uint8Array(x);
    this.XS = new Int8Array(x);
    this.XU = new Uint32Array(x);
  }
  add() {
    if (this.n >= this.cap) this.alloc(this.cap * 2);
    return this.n++;
  }
  copy(G, i) {
    const o = this.add();
    for (let k = 0; k < 10; k++) this.U[o * 10 + k] = G.U[i * 10 + k];
    for (let k = 0; k < 8; k++) this.XU[o * 8 + k] = G.XU[i * 8 + k];
    return o;
  }
  dup(i) {
    const o = this.add();
    for (let k = 0; k < 10; k++) this.U[o * 10 + k] = this.U[i * 10 + k];
    for (let k = 0; k < 8; k++) this.XU[o * 8 + k] = this.XU[i * 8 + k];
    return o;
  }
  tri(a, b, c) {
    if (this.ni + 3 > this.I.length) {
      const t = new Uint32Array(this.I.length * 2);
      t.set(this.I);
      this.I = t;
    }
    this.I[this.ni++] = a;
    this.I[this.ni++] = b;
    this.I[this.ni++] = c;
  }
  pos(o, x, y, z) {
    this.F[o * 10] = x;
    this.F[o * 10 + 1] = y;
    this.F[o * 10 + 2] = z;
  }
  nrm(o, x, y, z) {
    const l = Math.hypot(x, y, z) || 1,
      a = s8(x / l),
      b = s8(y / l),
      c = s8(z / l);
    this.S[o * VS + 12] = a;
    this.S[o * VS + 13] = b;
    this.S[o * VS + 14] = c;
    this.XS[o * XS + 12] = a;
    this.XS[o * XS + 13] = b;
    this.XS[o * XS + 14] = c;
  }
  done() {
    return {
      vb: this.vb.slice(0, Math.max(1, this.n) * VS),
      xb: this.xb.slice(0, Math.max(1, this.n) * XS),
      I: this.I.slice(0, this.ni),
      nv: this.n,
    };
  }
}

export const packF = (f, k = 0) => (Math.round(sat(k) * 7) << 5) | Math.round(sat(f * 0.5 + 0.5) * 31);
export function mark(O, o, bx, by, bz, f, sh, k = 0, nx, ny, nz) {
  O.XF[o * 8] = bx - O.F[o * 10];
  O.XF[o * 8 + 1] = by - O.F[o * 10 + 1];
  O.XF[o * 8 + 2] = bz - O.F[o * 10 + 2];
  O.XS[o * XS + 15] = Math.round((0.1 + 0.3 * sat(sh)) * 127);
  O.B[o * VS + 38] = packF(f, k);
  if (nx !== undefined) {
    const l = Math.hypot(nx, ny, nz) || 1;
    O.S[o * VS + 12] = s8(nx / l);
    O.S[o * VS + 13] = s8(ny / l);
    O.S[o * VS + 14] = s8(nz / l);
  }
}

const put31 = (lo, hi) => ((0x20000000 + lo) | (hi ? 0x80000000 : 0)) >>> 0;
export function packWays(O, CP, n, X) {
  const q = (v, s, m) => clamp(Math.round(v / s), -m + 1, m - 1) + m;
  for (let o = 0; o < O.n; o++) {
    const s = X && o < n,
      uv = [0, 1, 2, 3].map((c) => q(s ? X[o * 5 + c] : 0, 0.0002, 32)),
      at = s ? X[o * 5 + 4] : 512;
    for (let k = 0; k < 3; k++) {
      const d = O.XF[o * 8 + k],
        c = CP && o < n ? CP[o * 3 + k] - O.F[o * 10 + k] : 0;
      O.F[o * 10 + k] += d;
      const a = q(-d, 0.0004, 2048);
      let lo, hi;
      if (k < 2) {
        const e = (at >> (k * 5)) & 31;
        lo = a | (q(c, 0.0004, 128) << 12) | (uv[k] << 20) | ((e & 15) << 26);
        hi = e >> 4;
      } else {
        lo = a | (q(c, 0.0008, 64) << 12) | (uv[2] << 19) | ((uv[3] & 31) << 25);
        hi = uv[3] >> 5;
      }
      O.XU[o * 8 + k] = put31(lo, hi);
    }
  }
}

export function makeRelief(G) {
  const FL = fields(),
    dead = G.dead,
    lying = G.lying,
    sd = (G.src.seed || 1) * 3.17;
  const sun = G.src.sun || [0.8, 0.1, -0.5];
  const R = { h: 0, f: 0, dx: 0, dy: 0, dz: 0, m: 0, sh: 0 };
  const woodH = (C, u, v, ch) => {
    let h = 0;
    if (dead) {
      const bare = C.bare,
        cr = C.crust * (1 - bare),
        pa = 1 - bare - cr;
      if (G.keepBark) {
        if (bare > 0.01) h += FL.wood.at(ch, u, v) * bare * (ch ? 1.1 : 1.4);
        if (cr > 0.01) h += FL.crust.at(ch, u, v * 0.5) * 0.6 * cr;
        if (pa > 0.01)
          h += (FL.paper.at(ch, u, v) * (ch ? 0.5 : 1.6) + (ch ? 0 : n3(u * 5 + sd, v * 14, 1.7) * 0.004)) * pa;
        if (!ch) h += (1 - bare) * 0.005;
        return h;
      }
      if (bare > 0.01) h += FL.wood.at(ch, u, v) * bare * (ch ? 1.2 : 1.6);
      if (cr > 0.01) h += (FL.crust.at(ch, u, v * 0.25) * 0.4 + FL.wood.at(ch, u + 0.3, v) * 1.4) * cr;
      if (pa > 0.01) h += FL.wood.at(ch, u, v + 0.7) * (ch ? 1.0 : 1.2) * pa;
      if (!ch) h += (1 - bare) * 0.004 - bare * 0.002;
    } else {
      const cr = C.crust,
        pa = 1 - cr;
      if (cr > 0.01) h += FL.crust.at(ch, u, v) * cr * (ch ? 0.85 : C.deep * 1.3);
      if (pa > 0.01) h += FL.paper.at(ch, u, v) * pa;
      if (!ch) h += pa * 0.003;
    }
    return h;
  };
  const snowAt = (C, ch) =>
    lying
      ? FL.snow.at(ch, C.s + sd, Math.sin(C.ang) * C.rad * 1.2 + Math.cos(C.ang) * C.rad * 0.5 + 0.4)
      : FL.snow.at(ch, C.x + sd, C.z);
  const masses =
    lying && G.LIP
      ? G.stems.map((st, k) => {
          const L = [],
            Lp = G.LIP[k];
          let i = 0;
          const r = (n) => h3(i, k, n + (G.src.seed || 1) * 7);
          let a = -1,
            b = -1;
          for (let j = 0; j < Lp.n; j++)
            if (Lp.A[j * 8] > 0 || Lp.A[j * 8 + 4] > 0) {
              if (a < 0) a = j;
              b = j;
            }
          if (a < 0) return L;
          let s = Lp.s0 + a * Lp.ds;
          const end = Lp.s0 + b * Lp.ds;
          while (s < end + 0.2) {
            const hl = 0.2 + 0.14 * r(1),
              tall = i % 2 === 0;
            const sl = i % 3 === 1 ? 0 : i % 3 === 2 ? 1 : -1;
            L.push([
              s + hl * 0.7,
              hl,
              tall ? 0.06 + 0.03 * r(2) : 0.035 + 0.02 * r(2),
              sl,
              sl >= 0 ? 0.85 + 0.3 * r(5) : 0,
              i % 4 === 3 ? 0.6 + 0.4 * r(7) : 0,
              (r(8) - 0.5) * 0.5,
              r(9) < 0.5 ? 0 : 1,
            ]);
            s += hl * 1.35;
            i++;
          }
          return L;
        })
      : null;
  function evalW(C, out = R, full = true) {
    out.dx = out.dy = out.dz = 0;
    out.h = 0;
    out.f = 0;
    out.sh = 0;
    out.m = 0;
    out.brk = 0;
    const w = C.w;
    if (w <= 0.001) return out;
    if (C.mat === 2) {
      const up = C.ny,
        amp = (0.35 + 0.65 * ss(0.05, 0.5, C.cover)) * (dead ? 1 : 0.4) * w * ss(-0.4, 0.5, up);
      let h = snowAt(C, 0) * amp * (lying ? 0.45 : 1),
        cav = 0;
      out.dx = 0;
      out.dy = 0;
      out.dz = 0;
      if (lying && G.LIP) {
        const Lp = G.LIP[C.sid],
          st = G.stems[C.sid],
          sx = Math.sin(C.ang) * C.rad,
          sy = Math.cos(C.ang) * C.rad,
          side = sx > 0 ? 1 : 0;
        const fi = clamp((C.s - Lp.s0) / Lp.ds, 0, Lp.n - 1.001),
          i = fi | 0,
          t = fi - i,
          o0 = (i * 2 + side) * 4,
          o1 = o0 + 8,
          A = Lp.A;
        const X = A[o0] > 0 && A[o1] > 0 ? mix(A[o0], A[o1], t) : 0,
          Y = mix(A[o0 + 1], A[o1 + 1], t),
          rr = mix(A[o0 + 2], A[o1 + 2], t),
          ax = Math.abs(sx);
        const lat = X > 0 ? sat(ax / X) : 0.5,
          body = ss(-0.5, 0.4, up) * w * (0.6 + 0.4 * ss(0, 0.4, C.cover));
        let mass = 0,
          mx = 0,
          my = 0;
        const MS_ = masses[C.sid];
        for (let m = 0; m < MS_.length; m++) {
          const M = MS_[m],
            hl = M[1],
            d = (C.s - M[0]) / hl;
          if (d < -1.4 || d > 1.4) continue;
          const q = d * d + (lat - 0.1) * (lat - 0.1) * 0.45;
          const dome = Math.pow(sat(1 - q * 0.8), 0.8),
            mm = dome * M[2];
          mass = Math.sqrt(mass * mass + mm * mm);
          if (X <= 0) continue;
          const edge = ss(0.4, 0.95, lat) * ss(rr * 0.6, rr * 0.95, X) * w,
            dy = sy - Y;
          const round_ = Math.exp(-(dy * dy) / 0.006) * edge;
          mx += (side ? 1 : -1) * 0.045 * dome * round_;
          if (M[4] > 0 && M[3] === side) {
            const along = Math.pow(sat(1 - d * d * 1.1), 1.3),
              e = along * M[4] * edge,
              low = Math.exp(-((dy + 0.02) ** 2) / 0.01);
            mx += (side ? 1 : -1) * 0.12 * e * low;
            my -= 0.1 * e * (0.4 + 0.6 * low);
            my -= 0.03 * along * M[4] * ss(0.1, 0.6, lat) * (1 - ss(0.7, 1, lat)) * w;
            cav = Math.max(cav, e * ss(0.0, -0.06, dy) * 0.8);
          }
          if (M[5] > 0 && M[7] === side) {
            const c =
                C.s -
                M[0] -
                hl * 0.7 -
                M[6] * 1.6 * sy +
                0.025 * n3(sy * 9 + ax * 5, m, 2.0) +
                0.008 * n3(sy * 30, m, 5.0),
              wd = 0.02 + 0.012 * M[5];
            const k =
              sat(1 - Math.abs(c) / wd) *
              M[5] *
              ss(0.35, 0.8, lat) *
              ss(-0.05, 0.02, dy) *
              ss(-0.6, 0.2, n3(sy * 7, m, 9.0));
            h -= 0.016 * k * k * (3 - 2 * k) * w;
            cav = Math.max(cav, k * 0.8);
          }
        }
        h += (mass - 0.03) * body;
        out.dx = st.v[0] * mx + st.u[0] * my;
        out.dy = st.v[1] * mx + st.u[1] * my;
        out.dz = st.v[2] * mx + st.u[2] * my;
        out.f = clamp((mass - 0.035) * 18 * body, -0.8, 0.7);
      }
      out.h = h;
      out.dx += C.nx * h;
      out.dy += C.ny * h;
      out.dz += C.nz * h;
      out.m = cav;
      if (full) out.f = clamp(out.f + snowAt(C, 1) * Math.min(1, amp * 1.5) * 0.4 - cav * 0.9, -1, 1);
      return out;
    }
    const amp = w * (dead ? 1 - 0.4 * ss(0.6, 1, C.cover) : 1);
    if (amp <= 0.001) return out;
    const h0 = woodH(C, C.u, C.v, 0) * amp;
    let h = h0;
    if (!dead) h += n3(C.x * 5 + sd, C.y * 3.5, C.z * 5) * 0.005 * amp;
    out.h = h;
    const rk = dead ? 0.3 : 0.7;
    let ex = mix(C.nx, C.rx, rk),
      ey = mix(C.ny, C.ry, rk),
      ez = mix(C.nz, C.rz, rk);
    const el = Math.hypot(ex, ey, ez) || 1;
    out.dx = (ex / el) * h;
    out.dy = (ey / el) * h;
    out.dz = (ez / el) * h;
    if (full) {
      out.f = clamp(woodH(C, C.u, C.v, 1) * Math.min(1, amp), -1, 1);
      const lu = sun[0] * C.tx + sun[1] * C.ty + sun[2] * C.tz,
        lv = sun[0] * C.bx + sun[1] * C.by + sun[2] * C.bz,
        ln = sun[0] * C.nx + sun[1] * C.ny + sun[2] * C.nz;
      if (ln > -0.1 && (dead || C.crust > 0.05)) {
        const run = Math.hypot(lu, lv) || 1,
          rise = Math.max(ln, 0.12) / run;
        let occ = 0;
        for (let i = 1; i <= 4; i++) {
          const d = 0.003 * i * i + 0.003;
          const hh = woodH(C, C.u + (lu / run) * d, C.v + (lv / run) * d, 0) * amp;
          occ = Math.max(occ, sat((hh - h0 - d * rise) / 0.004));
        }
        out.sh = occ * (dead ? 0.8 * (0.35 + (0.65 * Math.abs(lu)) / run) : 0.45);
      }
    }
    return out;
  }
  function slope(C, e, o) {
    const amp = C.w * (dead ? 1 - 0.4 * ss(0.6, 1, C.cover) : 1);
    o[0] = ((woodH(C, C.u + e, C.v, 0) - woodH(C, C.u - e, C.v, 0)) * amp) / (2 * e);
    o[1] = ((woodH(C, C.u, C.v + e, 0) - woodH(C, C.u, C.v - e, 0)) * amp) / (2 * e);
    return o;
  }
  return { evalW, slope, woodH, R };
}

export function frameAt(G, C, a, b, c, wa, wb, wc) {
  const { Q, SN, FR, AX, MS } = G;
  const L3 = (A, k) => A[a * 3 + k] * wa + A[b * 3 + k] * wb + A[c * 3 + k] * wc;
  const L6 = (k) => MS[a * 6 + k] * wa + MS[b * 6 + k] * wb + MS[c * 6 + k] * wc;
  const L8 = (k) => FR[a * 8 + k] * wa + FR[b * 8 + k] * wb + FR[c * 8 + k] * wc;
  C.x = L3(Q, 0);
  C.y = L3(Q, 1);
  C.z = L3(Q, 2);
  let x = L3(SN, 0),
    y = L3(SN, 1),
    z = L3(SN, 2),
    l = Math.hypot(x, y, z) || 1;
  C.nx = x / l;
  C.ny = y / l;
  C.nz = z / l;
  C.mat = G.WM[a];
  C.w = L6(4);
  const st = G.stems[(C.sid = G.SID[a])];
  C.s = L8(0);
  C.rad = L8(2);
  const a0 = FR[a * 8 + 1];
  let a1 = FR[b * 8 + 1] - a0,
    a2 = FR[c * 8 + 1] - a0;
  a1 -= 6.2831853 * Math.round(a1 / 6.2831853);
  a2 -= 6.2831853 * Math.round(a2 / 6.2831853);
  const ang = (C.ang = a0 + a1 * wb + a2 * wc);
  C.cover = L6(2);
  if (C.mat === 2) return C;
  C.rx = L8(3);
  C.ry = L8(4);
  C.rz = L8(5);
  const rep = st.rep || (st.rep = Math.max(1, Math.round((6.2832 * st.R) / 0.8)));
  C.u = ((((ang / 6.2831853) % 1) + 1) % 1) * rep * 0.8;
  C.v = C.s + C.sid * 0.61 + (G.src.seed || 0) * 0.37;
  const ax = L3(AX, 0),
    ay = L3(AX, 1),
    az = L3(AX, 2);
  const tx = ay * C.rz - az * C.ry,
    ty = az * C.rx - ax * C.rz,
    tz = ax * C.ry - ay * C.rx;
  l = Math.hypot(tx, ty, tz) || 1;
  C.tx = tx / l;
  C.ty = ty / l;
  C.tz = tz / l;
  C.bx = ax;
  C.by = ay;
  C.bz = az;
  const cr = L6(0),
    br = L6(1);
  if (G.dead) {
    const j = n3(C.u * 30, C.v * 6, 3.3) * 0.25 + n3(C.u * 110, C.v * 9, 7.3) * 0.22;
    C.bare =
      C.mat === 1
        ? 1
        : G.keepBark
          ? ss(0.3, 0.5, br + j * 0.6 * ss(0.05, 0.3, br))
          : ss(0.4, 0.52, br + j * ss(0.05, 0.3, br));
    C.crust = ss(0.35, 0.55, cr + j * 0.5);
    C.raw = br;
  } else {
    const j = (n3(C.u * 30, C.v * 10, 5.1) + 0.5 * n3(C.u * 80, C.v * 40, 2.1)) * 0.1;
    C.crust = ss(0.38, 0.58, cr + j);
    C.raw = cr;
    C.bare = 0;
    C.deep = mix(1.0, 0.7, ss(0.6, 1.8, C.y - G.src.seat.y));
  }
  return C;
}

export function buildTile(G, tid, level) {
  const edgeOf = (l) => LEVELS[l] * (G.dead && l === 0 ? 1.25 : 1);
  const T = G.tiles[tid],
    E = edgeOf(level),
    KC = level < 2 ? edgeOf(level + 1) / E : 0;
  G.U ||= new Uint32Array(G.src.vb);
  G.XU ||= new Uint32Array(G.src.xb);
  G.rel ||= makeRelief(G);
  const rel = G.rel,
    { I, wid, Q, N, SN, P, MS, mat, B, S8, XB, XI, XF, UV } = G;
  const O = new Out(Math.min(200000, Math.max(2000, (T.area / (E * E)) | 0)));
  const C = {},
    R = {},
    sl = [0, 0];
  const vmap = new KMap(T.tris.length),
    emap = new KMap(T.tris.length * 2);
  let BN = new Float32Array(O.cap * 3),
    GK = new Int32Array(O.cap),
    gkey = 0;
  const gmap = new KMap(T.tris.length * 4);
  const grow = () => {
    if (BN.length < O.cap * 3) {
      const a = new Float32Array(O.cap * 3);
      a.set(BN);
      BN = a;
      const b = new Int32Array(O.cap);
      b.set(GK);
      GK = b;
    }
  };
  let AN = new Float32Array(O.cap * 4),
    WAS = new Float32Array(O.cap * 5);
  const growA = () => {
    grow();
    if (WAS.length < O.cap * 5) {
      const a = new Float32Array(O.cap * 5);
      a.set(WAS);
      WAS = a;
    }
    if (AN.length < O.cap * 4) {
      const a = new Float32Array(O.cap * 4);
      a.set(AN);
      AN = a;
    }
  };
  const emit = (ia, ib, ic, wa, wb, wc, gk) => {
    const a = wid[ia],
      b = wid[ib],
      c = wid[ic],
      near = wa >= wb && wa >= wc ? ia : wb >= wc ? ib : ic;
    const o = O.copy(G, near);
    growA();
    GK[o] = gk;
    const m = mat[ia];
    if (wa < 1 && wb < 1 && wc < 1) {
      for (let k = 24; k < 32; k++)
        O.B[o * VS + k] = B[ia * VS + k] * wa + B[ib * VS + k] * wb + B[ic * VS + k] * wc + 0.5;
      for (let k = 36; k < 39; k++)
        O.B[o * VS + k] = B[ia * VS + k] * wa + B[ib * VS + k] * wb + B[ic * VS + k] * wc + 0.5;
      for (let k = 16; k < 24; k++)
        O.XB[o * XS + k] = XB[ia * XS + k] * wa + XB[ib * XS + k] * wb + XB[ic * XS + k] * wc + 0.5;
      for (let k = 32; k < 35; k++)
        O.S[o * VS + k] = Math.round(S8[ia * VS + k] * wa + S8[ib * VS + k] * wb + S8[ic * VS + k] * wc);
      const sg = S8[near * VS + 35] < 0 ? -1 : 1;
      O.S[o * VS + 35] =
        sg *
        Math.round(Math.abs(S8[ia * VS + 35]) * wa + Math.abs(S8[ib * VS + 35]) * wb + Math.abs(S8[ic * VS + 35]) * wc);
    }
    const F0 = G.F,
      mix0 = (A, s, c) => A[ia * s + c] * wa + A[ib * s + c] * wb + A[ic * s + c] * wc;
    O.F[o * 10 + 4] = UV[ia * 4] * wa + UV[ib * 4] * wb + UV[ic * 4] * wc;
    O.F[o * 10 + 5] = UV[ia * 4 + 1] * wa + UV[ib * 4 + 1] * wb + UV[ic * 4 + 1] * wc;
    O.XF[o * 8 + 6] = UV[ia * 4 + 2] * wa + UV[ib * 4 + 2] * wb + UV[ic * 4 + 2] * wc;
    O.XF[o * 8 + 7] = UV[ia * 4 + 3] * wa + UV[ib * 4 + 3] * wb + UV[ic * 4 + 3] * wc;
    WAS[o * 5] = mix0(F0, 10, 4) - O.F[o * 10 + 4];
    WAS[o * 5 + 1] = mix0(F0, 10, 5) - O.F[o * 10 + 5];
    WAS[o * 5 + 2] = mix0(XF, 8, 6) - O.XF[o * 8 + 6];
    WAS[o * 5 + 3] = mix0(XF, 8, 7) - O.XF[o * 8 + 7];
    WAS[o * 5 + 4] = 512;
    let nx = 0,
      ny = 0,
      nz = 0;
    for (let q = 0; q < 3; q++) {
      const i = q === 0 ? ia : q === 1 ? ib : ic,
        w = q === 0 ? wa : q === 1 ? wb : wc;
      nx += (S8[i * VS + 12] * 0.3 + XI[i * XS + 12] * 0.7) * w;
      ny += (S8[i * VS + 13] * 0.3 + XI[i * XS + 13] * 0.7) * w;
      nz += (S8[i * VS + 14] * 0.3 + XI[i * XS + 14] * 0.7) * w;
    }
    let l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    frameAt(G, C, a, b, c, wa, wb, wc);
    const bx = mix0(F0, 10, 0),
      by = mix0(F0, 10, 1),
      bz = mix0(F0, 10, 2);
    let px = C.x,
      py = C.y,
      pz = C.z;
    const rk =
      (m === 2 ? 0.8 : m === 0 ? 0.6 : m === 3 ? 0.7 : 0) * (m === 3 ? 1 : Math.min(1, C.w * 2 + (G.dead ? 0.5 : 0)));
    if (rk > 0 && wa < 1 && wb < 1 && wc < 1) {
      let ox = 0,
        oy = 0,
        oz = 0;
      for (let q = 0; q < 3; q++) {
        const g = (q === 0 ? a : q === 1 ? b : c) * 3,
          w = q === 0 ? wa : q === 1 ? wb : wc;
        if (!w) continue;
        const d = (px - Q[g]) * N[g] + (py - Q[g + 1]) * N[g + 1] + (pz - Q[g + 2]) * N[g + 2];
        ox -= d * N[g] * w;
        oy -= d * N[g + 1] * w;
        oz -= d * N[g + 2] * w;
      }
      px += ox * rk;
      py += oy * rk;
      pz += oz * rk;
    }
    BN[o * 3] = nx;
    BN[o * 3 + 1] = ny;
    BN[o * 3 + 2] = nz;
    if (m > 2) {
      O.pos(o, px, py, pz);
      mark(O, o, bx, by, bz, 0, 0);
      AN[o * 4] = nx;
      AN[o * 4 + 1] = ny;
      AN[o * 4 + 2] = nz;
      AN[o * 4 + 3] = m === 3 ? 0.5 : 0;
      return o;
    }
    rel.evalW(C, R, true);
    O.pos(o, px + R.dx, py + R.dy, pz + R.dz);
    const w = C.w;
    if (m === 2) {
      mark(O, o, bx, by, bz, R.f, 0, 0);
      AN[o * 4] = nx;
      AN[o * 4 + 1] = ny;
      AN[o * 4 + 2] = nz;
      AN[o * 4 + 3] = G.dead ? 0.85 : 0.6 * w;
      return o;
    }
    const kb = (G.keepBark ? 0.3 : G.dead ? 0.5 : 0.2) * w * (m === 1 ? 0.3 : 1);
    nx = mix(nx, C.nx, kb);
    ny = mix(ny, C.ny, kb);
    nz = mix(nz, C.nz, kb);
    if (w > 0.001) {
      rel.slope(C, 0.0035, sl);
      const gx = clamp(sl[0], -2, 2),
        gy = G.keepBark
          ? clamp(sl[1] * mix(0.8, 0.5, C.bare), -0.8, 0.8)
          : G.dead
            ? clamp(sl[1] * 0.5, -0.5, 0.5)
            : clamp(sl[1], -2, 2);
      nx -= C.tx * gx + C.bx * gy;
      ny -= C.ty * gx + C.by * gy;
      nz -= C.tz * gx + C.bz * gy;
    }
    AN[o * 4] = nx;
    AN[o * 4 + 1] = ny;
    AN[o * 4 + 2] = nz;
    AN[o * 4 + 3] = 0;
    mark(
      O,
      o,
      bx,
      by,
      bz,
      R.f,
      G.keepBark ? R.sh * mix(0.4, 0.8, C.bare) : R.sh,
      G.keepBark
        ? (m === 1 ? 0.7 : C.bare) * Math.min(1, w * 1.5)
        : G.dead
          ? (m === 1 ? 0.7 : 0.55 + 0.45 * C.bare) * Math.min(1, w * 1.5)
          : m === 0
            ? (1 - C.crust) * w
            : 0,
    );
    if (m === 0 && w > 0.01) {
      const shift = (d) => 512 + clamp(Math.round(d * 1000), -511, 511);
      if (G.keepBark)
        WAS[o * 5 + 4] = shift(
          mix(C.raw, C.bare > 0.5 ? Math.max(C.raw, 0.5 + 0.4 * C.bare) : C.raw, w * 0.5) - O.B[o * VS + 29] / 255,
        );
      else if (G.dead) WAS[o * 5 + 4] = Math.round(sat(w) * 511);
      else if (O.XF[o * 8 + 6] > 400) {
        const e0 = O.B[o * VS + 36] / 255;
        WAS[o * 5 + 4] = shift(mix(e0, C.crust, w * 0.25 * ss(0.15, 0.4, C.raw)) - e0);
      }
    }
    return o;
  };
  const gkOf = (key) => {
    let g = gmap.get(key);
    if (g === undefined) {
      g = gkey++;
      gmap.set(key, g);
    }
    return g;
  };
  const corner = (i) => {
    let o = vmap.get(i);
    if (o === undefined) {
      o = emit(i, i, i, 1, 0, 0, gkOf(wid[i]));
      vmap.set(i, o);
    }
    return o;
  };
  const elen = (a, b) => Math.hypot(Q[a * 3] - Q[b * 3], Q[a * 3 + 1] - Q[b * 3 + 1], Q[a * 3 + 2] - Q[b * 3 + 2]);
  const edgeTarget = (ia, ib, seam) => {
    const a = wid[ia],
      b = wid[ib],
      m = mat[ia];
    if (m === 5 || m === 4) return 1e9;
    let e = seam ? SEAM : E;
    if (m === 3) e *= 1.3;
    else if (m === 2) e *= 1.8;
    else if (m === 1) e *= 1.1;
    else if (Math.max(MS[a * 6], MS[b * 6], MS[a * 6 + 1], MS[b * 6 + 1]) < 0.3) e *= G.dead ? 1.15 : 1.5;
    const w = Math.max(MS[a * 6 + 4], MS[b * 6 + 4]);
    if (m !== 3) {
      if (w < 0.02) e = Math.max(e, 0.03);
      else if (G.dead && m < 2 && Math.min(MS[a * 6 + 2], MS[b * 6 + 2]) > 0.9) e *= 3;
    }
    return e;
  };
  const lev = (len, e) => (len <= e * 1.4 ? 0 : Math.min(5, Math.round(Math.log2(len / e))));
  const BW = new Float64Array(4096 * 2),
    BO = new Int32Array(4096);
  let nb = 0;
  let V0,
    V1,
    V2,
    EN = [0, 0, 0],
    EA = [null, null, null],
    inner = 0,
    innerMap = new Map();
  const w0 = (i) => 1 - BW[i * 2] - BW[i * 2 + 1];
  const onE = (i, j) =>
    BW[i * 2 + 1] === 0 && BW[j * 2 + 1] === 0
      ? 0
      : BW[i * 2] === 0 && BW[j * 2] === 0
        ? 2
        : w0(i) === 0 && w0(j) === 0
          ? 1
          : -1;
  const node = (o, b, c) => {
    BW[nb * 2] = b;
    BW[nb * 2 + 1] = c;
    BO[nb] = o;
    return nb++;
  };
  const PA = KC ? [] : null;
  const mid = (i, j, e) => {
    const b = (BW[i * 2] + BW[j * 2]) / 2,
      c = (BW[i * 2 + 1] + BW[j * 2 + 1]) / 2,
      key = b * 65536 * 131072 + c * 65536;
    let m = innerMap.get(key);
    if (m !== undefined) return m;
    let o;
    if (e === 0) o = EA[0][b * EN[0] - 1];
    else if (e === 1) o = EA[1][c * EN[1] - 1];
    else if (e === 2) o = EA[2][(1 - c) * EN[2] - 1];
    else {
      o = emit(V0, V1, V2, 1 - b - c, b, c, gkey++);
      if (PA && segLen(i, j) <= inner * KC * 1.4) PA.push(o, BO[i], BO[j], 0.5);
    }
    m = node(o, b, c);
    innerMap.set(key, m);
    return m;
  };
  let ex = [0, 0, 0],
    ey = [0, 0, 0];
  const segLen = (i, j) => {
    const db = BW[j * 2] - BW[i * 2],
      dc = BW[j * 2 + 1] - BW[i * 2 + 1];
    return Math.hypot(ex[0] * db + ey[0] * dc, ex[1] * db + ey[1] * dc, ex[2] * db + ey[2] * dc);
  };
  const span = (i, j, e) =>
    e === 0
      ? Math.abs(BW[j * 2] - BW[i * 2]) * EN[0]
      : e === 1
        ? Math.abs(BW[j * 2 + 1] - BW[i * 2 + 1]) * EN[1]
        : Math.abs(BW[j * 2 + 1] - BW[i * 2 + 1]) * EN[2];
  const need = (i, j) => {
    const e = onE(i, j);
    if (e >= 0) return span(i, j, e) > 1 ? segLen(i, j) + 1e-6 : 0;
    const l = segLen(i, j);
    return l > inner * 1.4 ? l : 0;
  };
  const split = (i, j, k, depth) => {
    if (depth < 14 && nb < 4000) {
      const a = need(i, j),
        b = need(j, k),
        c = need(k, i);
      if (a + b + c > 0) {
        if (a >= b && a >= c) {
          const m = mid(i, j, onE(i, j));
          split(i, m, k, depth + 1);
          split(m, j, k, depth + 1);
        } else if (b >= c) {
          const m = mid(j, k, onE(j, k));
          split(i, j, m, depth + 1);
          split(i, m, k, depth + 1);
        } else {
          const m = mid(k, i, onE(k, i));
          split(i, j, m, depth + 1);
          split(m, j, k, depth + 1);
        }
        return;
      }
    }
    LF[nl++] = i;
    LF[nl++] = j;
    LF[nl++] = k;
  };
  const LF = new Int32Array(4096 * 6);
  let nl = 0;
  const has = (i, j) =>
    innerMap.get(((BW[i * 2] + BW[j * 2]) / 2) * 65536 * 131072 + ((BW[i * 2 + 1] + BW[j * 2 + 1]) / 2) * 65536);
  const close = (i, j, k) => {
    let m;
    if ((m = has(i, j)) !== undefined) {
      close(i, m, k);
      close(m, j, k);
    } else if ((m = has(j, k)) !== undefined) {
      close(i, j, m);
      close(i, m, k);
    } else if ((m = has(k, i)) !== undefined) {
      close(i, j, m);
      close(m, j, k);
    } else O.tri(BO[i], BO[j], BO[k]);
  };
  for (let ti = 0; ti < T.tris.length; ti++) {
    const t = T.tris[ti],
      v = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]],
      g = [wid[v[0]], wid[v[1]], wid[v[2]]];
    if (g[0] === g[1] || g[1] === g[2] || g[0] === g[2]) continue;
    const c0 = corner(v[0]),
      c1 = corner(v[1]),
      c2 = corner(v[2]);
    let any = 0;
    inner = 1e9;
    for (let k = 0; k < 3; k++) {
      const p = v[k],
        q = v[(k + 1) % 3],
        e = edgeTarget(p, q, G.seam[t * 3 + k]);
      EN[k] = 1 << lev(elen(g[k], g[(k + 1) % 3]), e);
      any |= EN[k] - 1;
      inner = Math.min(inner, G.seam[t * 3 + k] ? edgeTarget(p, q, 0) : e);
    }
    if (!any) {
      O.tri(c0, c1, c2);
      continue;
    }
    for (let k = 0; k < 3; k++) {
      const p = v[k],
        q = v[(k + 1) % 3],
        m = EN[k];
      if (m === 1) {
        EA[k] = null;
        continue;
      }
      const lo = Math.min(p, q),
        hi = Math.max(p, q),
        key = lo * G.nv + hi;
      let arr = emap.get(key);
      if (!arr) {
        arr = new Int32Array(m - 1);
        const gl = Math.min(wid[lo], wid[hi]),
          gh = Math.max(wid[lo], wid[hi]),
          flip = wid[lo] !== gl;
        const A = flip ? hi : lo,
          Bv = flip ? lo : hi;
        for (let s = 1; s < m; s++) {
          const u = s / m,
            o = emit(A, Bv, Bv, 1 - u, u, 0, gkOf(G.nw + (gl * G.nw + gh) * 32 + s));
          arr[flip ? m - 1 - s : s - 1] = o;
        }
        if (PA && !G.seam[t * 3 + k]) {
          const st = m >> lev(elen(gl, gh), edgeTarget(p, q, 0) * KC);
          if (st > 1) {
            const at = (s) => (s === 0 ? corner(A) : s === m ? corner(Bv) : arr[flip ? m - 1 - s : s - 1]);
            for (let s = 1; s < m; s++) {
              const r0 = s % st;
              if (r0) PA.push(at(s), at(s - r0), at(s - r0 + st), r0 / st);
            }
          }
        }
        emap.set(key, arr);
      }
      EA[k] = p === lo ? arr : Int32Array.from(arr).reverse();
    }
    V0 = v[0];
    V1 = v[1];
    V2 = v[2];
    nb = 0;
    innerMap.clear();
    for (let k = 0; k < 3; k++) {
      ex[k] = Q[g[1] * 3 + k] - Q[g[0] * 3 + k];
      ey[k] = Q[g[2] * 3 + k] - Q[g[0] * 3 + k];
    }
    nl = 0;
    split(node(c0, 0, 0), node(c1, 1, 0), node(c2, 0, 1), 0);
    for (let q = 0; q < nl; q += 3) close(LF[q], LF[q + 1], LF[q + 2]);
  }
  const acc = new Float32Array(gkey * 3),
    F = O.F;
  for (let t = 0; t < O.ni; t += 3) {
    const a = O.I[t],
      b = O.I[t + 1],
      c = O.I[t + 2];
    if (AN[a * 4 + 3] === 0) continue;
    const ux = F[b * 10] - F[a * 10],
      uy = F[b * 10 + 1] - F[a * 10 + 1],
      uz = F[b * 10 + 2] - F[a * 10 + 2],
      vx = F[c * 10] - F[a * 10],
      vy = F[c * 10 + 1] - F[a * 10 + 1],
      vz = F[c * 10 + 2] - F[a * 10 + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (const q of [a, b, c]) {
      const g = GK[q] * 3;
      acc[g] += x;
      acc[g + 1] += y;
      acc[g + 2] += z;
    }
  }
  for (let o = 0; o < O.n; o++) {
    let x = AN[o * 4],
      y = AN[o * 4 + 1],
      z = AN[o * 4 + 2];
    const k = AN[o * 4 + 3];
    if (k > 0) {
      const g = GK[o] * 3,
        l = Math.hypot(acc[g], acc[g + 1], acc[g + 2]);
      if (l > 0) {
        x = mix(x, acc[g] / l, k);
        y = mix(y, acc[g + 1] / l, k);
        z = mix(z, acc[g + 2] / l, k);
      }
    }
    O.nrm(o, x, y, z);
    const l = Math.hypot(BN[o * 3], BN[o * 3 + 1], BN[o * 3 + 2]) || 1;
    O.S[o * VS + 12] = s8(BN[o * 3] / l);
    O.S[o * VS + 13] = s8(BN[o * 3 + 1] / l);
    O.S[o * VS + 14] = s8(BN[o * 3 + 2] / l);
  }
  const surf = O.ni / 3;
  let CP = null;
  if (PA && PA.length) {
    CP = new Float32Array(O.n * 3);
    for (let o = 0; o < O.n; o++) {
      CP[o * 3] = F[o * 10];
      CP[o * 3 + 1] = F[o * 10 + 1];
      CP[o * 3 + 2] = F[o * 10 + 2];
    }
    for (let i = 0; i < PA.length; i += 4) {
      const o = PA[i] * 3,
        a = PA[i + 1] * 3,
        b = PA[i + 2] * 3,
        u = PA[i + 3];
      for (let k = 0; k < 3; k++) CP[o + k] = CP[a + k] + (CP[b + k] - CP[a + k]) * u;
    }
  }
  const nsurf = O.n;
  dress(G, T, O, 0.009);
  packWays(O, CP, nsurf, WAS);
  const r = O.done();
  r.surf = surf;
  r.level = level;
  r.tile = tid;
  return r;
}
