export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const lerp = (a, b, t) => a + (b - a) * t;
export function rng(seed = 1) {
  let s = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0 || 7;
  const f = () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
  f();
  f();
  f.r = (a = 0, b = 1) => a + (b - a) * f();
  f.i = (a, b) => a + Math.floor(f() * (b - a + 1));
  f.pick = (a) => a[Math.floor(f() * a.length) % a.length];
  f.g = () => (f() + f() + f() - 1.5) * 1.15;
  f.chance = (p) => f() < p;
  return f;
}
export const WOOD = 0,
  METAL = 1,
  CAST = 2,
  GLAZE = 4;
export const OP = {
  RAW: 0,
  SAW: 1,
  PLANE: 2,
  TURN: 3,
  FACE: 4,
  MILL: 5,
  DRILL: 6,
  FILE: 7,
  GRIND: 8,
  KNURL: 9,
  STAMP: 10,
  CAST: 11,
  CUT: 12,
  POLISH: 13,
  REED: 14,
  THREAD: 15,
};
const S = (k, c, r, o = {}) => ({ k, c, r, ...o });
export const STOCK = {
  steel: S(METAL, [0.6, 0.59, 0.57], 0.3),
  hard: S(METAL, [0.42, 0.41, 0.4], 0.34),
  blued: S(METAL, [0.17, 0.19, 0.25], 0.3),
  oldbrass: S(METAL, [0.6, 0.46, 0.29], 0.38),
  gilt: S(METAL, [0.84, 0.66, 0.37], 0.34),
  gold: S(METAL, [0.82, 0.6, 0.32], 0.3),
  polish: S(METAL, [0.62, 0.62, 0.62], 0.26),
  ruby: S(GLAZE, [0.22, 0.015, 0.025], 0.08),
};
export const stock = (m) => (typeof m === 'string' ? STOCK[m] : m);
export const vary = (m, c, r) => {
  const s = stock(m);
  return { ...s, c: c || s.c, r: r ?? s.r };
};
const D = Math.PI / 180;
export const I3 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export const T = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
export const RX = (d) => {
  const c = Math.cos(d * D),
    s = Math.sin(d * D);
  return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0];
};
export const RY = (d) => {
  const c = Math.cos(d * D),
    s = Math.sin(d * D);
  return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0];
};
export const RZ = (d) => {
  const c = Math.cos(d * D),
    s = Math.sin(d * D);
  return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0];
};
export function mul(a, b) {
  const o = new Array(12);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 4; c++)
      o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
  return o;
}
export const cat = (...m) => m.reduce(mul);
export const STRIDE = 16;
export class Piece {
  constructor(seed = 1, tol = 0.5) {
    this.R = rng(seed);
    this.tol = tol;
    this.v = [];
    this.i = [];
    this.g = [];
    this.gi = [];
    this.M = I3();
    this.st = [];
    this.ops = 0;
    this.age = this.R.r(0.4, 1);
    this.glassOn = false;
    this.extra = [];
  }
  get V() {
    return this.glassOn ? this.g : this.v;
  }
  get Ix() {
    return this.glassOn ? this.gi : this.i;
  }
  push(...m) {
    this.st.push(this.M);
    for (const x of m) this.M = mul(this.M, x);
    return this;
  }
  pop() {
    this.M = this.st.pop();
    return this;
  }
  at(m, f) {
    this.push(...(Array.isArray(m[0]) ? m : [m]));
    f();
    return this.pop();
  }
  body(m, o = {}) {
    const s = stock(m),
      R = this.R;
    const j = o.j ?? 0.1,
      k = 1 + (R() - 0.5) * 2 * j;
    this.cur = {
      k: s.k,
      c: s.c.map((v) => clamp(v * k * (1 + (R() - 0.5) * 0.06), 0, 1)),
      r: o.r ?? s.r,
      seed: Math.floor(R() * 500) + Math.floor((o.age ?? this.age) * 9) / 10 + 0.05 + (o.fin || 0) * 1000,
      ax: o.ax ?? 0,
      off: o.off || [0, 0, 0],
      wear: o.wear ?? 1,
    };
    this.glassOn = !!o.glass;
    if (o.glass) {
      this.cur.c = o.glass.c || [0.5, 0.55, 0.52];
      this.cur.ga = o.glass.a ?? 0.05;
    }
    return this.cur;
  }
  vert(x, y, z, nx, ny, nz, op, ao = 1, wear = 0, cav = 0, q = null) {
    const M = this.M,
      c = this.cur,
      V = this.V,
      n = V.length / STRIDE;
    let A = M[0] * nx + M[1] * ny + M[2] * nz,
      B = M[4] * nx + M[5] * ny + M[6] * nz,
      C = M[8] * nx + M[9] * ny + M[10] * nz;
    const l = Math.hypot(A, B, C) || 1;
    let qx = q ? q[0] : x,
      qy = q ? q[1] : y,
      qz = q ? q[2] : z;
    if (!q) {
      if (c.ax === 1) {
        qx = y;
        qy = x;
        qz = z;
      } else if (c.ax === 2) {
        qx = z;
        qy = y;
        qz = x;
      }
    }
    let w = wear * c.wear;
    V.push(
      M[0] * x + M[1] * y + M[2] * z + M[3],
      M[4] * x + M[5] * y + M[6] * z + M[7],
      M[8] * x + M[9] * y + M[10] * z + M[11],
      A / l,
      B / l,
      C / l,
      qx + c.off[0],
      qy + c.off[1],
      qz + c.off[2],
      c.k * 16 + op,
      c.c[0],
      c.c[1],
      c.c[2],
      this.glassOn ? c.ga : ao,
      clamp(w),
      clamp(cav),
    );
    this.X(c);
    return n;
  }
  X(c) {
    (this.glassOn ? (this.gx ||= []) : (this.x ||= [])).push(c.r, c.seed);
  }
  tri(a, b, c) {
    const V = this.V,
      i = a * STRIDE,
      j = b * STRIDE,
      k = c * STRIDE;
    const ux = V[j] - V[i],
      uy = V[j + 1] - V[i + 1],
      uz = V[j + 2] - V[i + 2],
      vx = V[k] - V[i],
      vy = V[k + 1] - V[i + 1],
      vz = V[k + 2] - V[i + 2];
    const cx = uy * vz - uz * vy,
      cy = uz * vx - ux * vz,
      cz = ux * vy - uy * vx;
    if (cx * cx + cy * cy + cz * cz < 1e-14) return;
    const d =
      cx * (V[i + 3] + V[j + 3] + V[k + 3]) +
      cy * (V[i + 4] + V[j + 4] + V[k + 4]) +
      cz * (V[i + 5] + V[j + 5] + V[k + 5]);
    if (d < 0) this.Ix.push(a, c, b);
    else this.Ix.push(a, b, c);
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  get fine() {
    return this.tol < 0.45;
  }
  segs(r, min = 6, max = 48) {
    const e = Math.max(0.03, this.tol * 0.2);
    const n = Math.ceil(Math.PI / Math.acos(clamp(1 - e / Math.max(r, 0.05), -1, 0.9995)));
    return clamp(n, min, max);
  }
  bounds() {
    const mn = [1e9, 1e9, 1e9],
      mx = [-1e9, -1e9, -1e9];
    for (const V of [this.v, this.g])
      for (let i = 0; i < V.length; i += STRIDE)
        for (let k = 0; k < 3; k++) {
          const a = V[i + k];
          if (a < mn[k]) mn[k] = a;
          if (a > mx[k]) mx[k] = a;
        }
    return { mn, mx };
  }
}
export class Bar {
  constructor(P, m, r, L, o = {}) {
    this.P = P;
    this.m = stock(m);
    this.r0 = r;
    this.L = L;
    this.o = o;
    this.n = clamp(Math.ceil(L / clamp(P.tol * 0.5, 0.08, 0.8)), 24, 480);
    this.dy = L / this.n;
    this.ro = new Float32Array(this.n + 1).fill(r);
    this.ri = new Float32Array(this.n + 1);
    this.op = new Uint8Array(this.n + 1).fill(o.raw ?? OP.TURN);
    this.iop = new Uint8Array(this.n + 1).fill(OP.DRILL);
    this.mods = [];
    this.wearF = new Float32Array(this.n + 1);
  }
  each(y0, y1, f) {
    const a = Math.max(0, Math.ceil(y0 / this.dy - 1e-6)),
      b = Math.min(this.n, Math.floor(y1 / this.dy + 1e-6));
    for (let i = a; i <= b; i++) f(i, i * this.dy);
    this.P.ops++;
    return this;
  }
  cut(i, r, op) {
    r = Math.max(r, 0);
    if (r < this.ro[i] - 1e-5) {
      this.ro[i] = r;
      this.op[i] = op;
    }
  }
  turn(y0, y1, r0, r1 = r0, nose = 0) {
    return this.each(y0, y1, (i, y) => {
      let r = lerp(r0, r1, (y - y0) / Math.max(y1 - y0, 1e-6));
      if (nose > 0) {
        const d = Math.min(y0 > 0 ? y - y0 : 1e9, y1 < this.L ? y1 - y : 1e9);
        if (d < nose) r += nose - Math.sqrt(Math.max(0, nose * nose - (nose - d) ** 2));
      }
      this.cut(i, r, OP.TURN);
    });
  }
  form(y0, y1, f, op = OP.TURN) {
    return this.each(y0, y1, (i, y) => this.cut(i, f((y - y0) / (y1 - y0), y), op));
  }
  gouge(y, rad, rmin) {
    return this.each(y - rad, y + rad, (i, yy) =>
      this.cut(i, rmin + rad - Math.sqrt(Math.max(0, rad * rad - (yy - y) ** 2)), OP.TURN),
    );
  }
  vee(y, w, rmin) {
    return this.each(y - w / 2, y + w / 2, (i, yy) =>
      this.cut(i, rmin + (Math.abs(yy - y) / (w / 2)) * (this.r0 - rmin), OP.TURN),
    );
  }
  groove(y, w, rmin) {
    return this.turn(y - w / 2, y + w / 2, rmin);
  }
  bead(y0, y1, rEnd, rMid, rEnd2 = rEnd) {
    return this.form(y0, y1, (t) => {
      const e = lerp(rEnd, rEnd2, t);
      return e + (rMid - e) * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));
    });
  }
  swell(y0, y1, ra, rb) {
    return this.form(y0, y1, (t) => lerp(ra, rb, t * t * (3 - 2 * t)));
  }
  dome(y0, y1, r) {
    return this.form(y0, y1, (t) => r * Math.sqrt(Math.max(0, 1 - t * t)));
  }
  foot(y0, y1, r) {
    return this.form(y0, y1, (t) => r * Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)));
  }
  chamfer(end, c, r) {
    r ??= this.ro[end ? this.n : 0];
    return end
      ? this.each(this.L - c, this.L, (i, y) => this.cut(i, r - (y - (this.L - c)), OP.FILE))
      : this.each(0, c, (i, y) => this.cut(i, r - (c - y), OP.FILE));
  }
  round(end, c, r) {
    r ??= this.ro[end ? this.n : 0];
    const f = (d) => r - c + Math.sqrt(Math.max(0, c * c - (c - d) ** 2));
    return end
      ? this.each(this.L - c, this.L, (i, y) => this.cut(i, f(this.L - y), OP.TURN))
      : this.each(0, c, (i, y) => this.cut(i, f(y), OP.TURN));
  }
  bore(r, depth, o = {}) {
    const top = o.top ?? true,
      pt = o.point ?? 0,
      fil = o.fillet ?? 0;
    const f =
      o.f ||
      ((d) => {
        let q = r;
        if (d > depth - fil) {
          const e = d - (depth - fil);
          q = r - fil + Math.sqrt(Math.max(0, fil * fil - e * e));
        }
        return q;
      });
    const tot = depth + pt;
    const g = (i, d) => {
      const q = d <= depth ? f(d) : r * (1 - (d - depth) / pt);
      if (q > this.ri[i]) {
        this.ri[i] = q;
        this.iop[i] = o.op ?? OP.DRILL;
      }
    };
    return top ? this.each(this.L - tot, this.L, (i, y) => g(i, this.L - y)) : this.each(0, tot, (i, y) => g(i, y));
  }
  through(r) {
    return this.each(0, this.L, (i) => {
      if (r > this.ri[i]) this.ri[i] = r;
    });
  }
  sink(c, top = true) {
    const r = this.ri[top ? this.n : 0];
    return this.bore(r + c, c, { top, f: (d) => r + c - d, op: OP.FILE });
  }
  knurl(y0, y1) {
    return this.each(y0, y1, (i) => {
      this.op[i] = OP.KNURL;
    });
  }
  mark(y0, y1, op) {
    return this.each(y0, y1, (i) => {
      this.op[i] = op;
    });
  }
  flats(y0, y1, n, depth) {
    this.mods.push({ y0, y1, n, depth, kind: 0 });
    return this.mark(y0, y1, OP.MILL);
  }
  flutes(y0, y1, n, depth) {
    this.mods.push({ y0, y1, n, depth, kind: 1 });
    return this.mark(y0, y1, OP.MILL);
  }
  reed(y0, y1, n, depth) {
    this.mods.push({ y0, y1, n, depth, kind: 2 });
    return this.mark(y0, y1, OP.REED);
  }
  grip(y0, y1, a = 0.8) {
    const w = (y1 - y0) * 0.3 + 1;
    return this.each(y0 - w, y1 + w, (i, y) => {
      this.wearF[i] = Math.max(this.wearF[i], a * sstep(y0 - w, y0 + w * 0.5, y) * sstep(y1 + w, y1 - w * 0.5, y));
    });
  }
  done() {
    const P = this.P,
      n = this.n,
      dy = this.dy,
      ro = this.ro,
      ri = this.ri;
    let a = 0,
      b = n;
    while (a < n && ro[a] <= ri[a] + 1e-4 && ro[a] <= 1e-4) a++;
    while (b > a && ro[b] <= 1e-4) b--;
    while (b > a && ri[b] >= ro[b] - 1e-4) b--;
    while (a < b && ri[a] >= ro[a] - 1e-4) a++;
    const tol = clamp(P.tol * 0.12, 0.02, 0.3);
    const simp = (arr, ops, i0, i1) => {
      const keep = new Uint8Array(n + 1);
      keep[i0] = keep[i1] = 1;
      const st = [[i0, i1]];
      for (let i = i0 + 1; i < i1; i++) if (ops[i] !== ops[i - 1]) keep[i] = 1;
      let s0 = i0;
      st.length = 0;
      for (let i = i0 + 1; i <= i1; i++)
        if (keep[i]) {
          st.push([s0, i]);
          s0 = i;
        }
      while (st.length) {
        const [p, q] = st.pop();
        if (q - p < 2) continue;
        let mx = tol,
          at = -1;
        for (let i = p + 1; i < q; i++) {
          const e = Math.abs(arr[i] - lerp(arr[p], arr[q], (i - p) / (q - p)));
          if (e > mx) {
            mx = e;
            at = i;
          }
        }
        if (at > 0) {
          keep[at] = 1;
          st.push([p, at], [at, q]);
        }
      }
      const out = [];
      for (let i = i0; i <= i1; i++) if (keep[i]) out.push([arr[i], i * dy, ops[i], i]);
      for (let k = 0; k < out.length - 1; k++) {
        const u = out[k],
          v = out[k + 1];
        if (v[3] - u[3] === 1 && Math.abs(u[0] - v[0]) > dy * 2.5) {
          const ym = (u[1] + v[1]) / 2;
          if (k > 0) u[1] = ym;
          if (k + 2 < out.length) v[1] = ym;
          else if (k > 0) u[1] = v[1];
          if (k === 0) v[1] = u[1];
        }
      }
      return out;
    };
    const outer = simp(ro, this.op, a, b);
    const reach = Math.max(2, Math.round(Math.min(this.r0, 6) / dy));
    const cavAt = (i) => {
      let m = 0;
      for (let k = Math.max(a, i - reach); k <= Math.min(b, i + reach); k += 1) m = Math.max(m, ro[k]);
      let lo = 1e9,
        hiL = 0,
        hiR = 0;
      for (let k = Math.max(a, i - reach); k < i; k++) hiL = Math.max(hiL, ro[k]);
      for (let k = i + 1; k <= Math.min(b, i + reach); k++) hiR = Math.max(hiR, ro[k]);
      void lo;
      return clamp((Math.min(hiL, hiR) - ro[i]) / Math.max(0.6, reach * dy * 0.5));
    };
    const prof = [];
    const y0 = a * dy,
      y1 = b * dy;
    let botIn = a;
    while (botIn < b && ri[botIn] > 1e-4) botIn++;
    let topIn = b;
    while (topIn > a && ri[topIn] > 1e-4) topIn--;
    const hollow = botIn >= b;
    const depthAO = (d, r) => clamp(1 - 0.75 * sstep(0, Math.max(r * 2.2, 2), d), 0.25, 1);
    if (!hollow) {
      if (botIn > a) {
        const inn = simp(ri, this.iop, a, botIn).reverse();
        for (const p of inn) prof.push([p[0], p[1], p[2], depthAO(p[1] - y0, p[0] + 1), 0, 0.6]);
      } else prof.push([0, y0, OP.FACE, 0.6, 0, 0]);
    } else prof.push([ri[a], y0, OP.FACE, 0.7, 0.3, 0.2]);
    for (const p of outer) {
      const cv = cavAt(p[3]);
      prof.push([p[0], p[1], p[2], 1 - 0.45 * cv, this.wearF[p[3]], cv, 1]);
    }
    if (hollow) {
      const inn = simp(ri, this.iop, a, b).reverse();
      for (const p of inn) {
        const d = Math.min(p[1] - y0, y1 - p[1]);
        prof.push([p[0], p[1], p[2], depthAO(d, p[0]), 0, 0.5]);
      }
      prof.push([ri[a], y0, OP.FACE, 0.7, 0.3, 0.2]);
    } else if (topIn < b) {
      const inn = simp(ri, this.iop, topIn, b).reverse();
      for (const p of inn) prof.push([p[0], p[1], p[2], depthAO(y1 - p[1], Math.max(p[0], ri[b] * 0.7)), 0, 0.6]);
    } else prof.push([0, y1, OP.FACE, 1, this.wearF[b], 0]);
    this.prof = prof;
    P.body(this.m, { ax: 1, ...this.o });
    revolve(P, prof, this.r0, this.mods, this.o);
    P.glassOn = false;
    return this;
  }
}
export function revolve(P, prof, rmax, mods = [], o = {}) {
  const m = prof.length;
  if (m < 2) return;
  let N = o.n ? Math.max(5, Math.round(o.n)) : P.segs(rmax, o.min || 6, o.max || 48);
  const wood = P.cur.k === WOOD;
  const sn = [];
  for (let i = 0; i < m - 1; i++) {
    const dr = prof[i + 1][0] - prof[i][0],
      dy = prof[i + 1][1] - prof[i][1],
      l = Math.hypot(dr, dy) || 1;
    sn.push([dy / l, -dr / l, l]);
  }
  const modAt = (y) => mods.find((q) => y >= q.y0 - 1e-3 && y <= q.y1 + 1e-3);
  const ring = (p, nr, ny, op, wear, md) => {
    const out = [],
      [r, y, , ao, , cav] = p,
      NN = md ? md.N : N;
    for (let k = 0; k <= NN; k++) {
      const t = (k / NN) * TAU,
        c = Math.cos(t),
        s = Math.sin(t);
      let rr = r,
        tx = 0,
        cv = cav;
      if (md && r > 0) {
        const ph = (k / NN) * md.n,
          f = ph - Math.floor(ph);
        if (md.kind === 0) {
          const w = Math.PI / md.n,
            th = (f * 2 - 1) * w,
            rf = (r - md.depth) / Math.cos(th);
          if (rf < r) {
            rr = rf;
            tx = -Math.tan(th);
          }
        } else if (md.kind === 1) {
          const g = Math.sin(f * Math.PI);
          rr = r - md.depth * g * g;
          tx = (-md.depth * Math.sin(2 * f * Math.PI) * md.n * 0.5) / r;
          cv = Math.max(cv, g * 0.6);
        } else {
          const g = 1 - Math.abs(f * 2 - 1);
          rr = r - md.depth * (1 - g);
          tx = (((f < 0.5 ? -1 : 1) * md.depth * md.n) / (Math.PI * r)) * 0.8;
          cv = Math.max(cv, (1 - g) * 0.7);
        }
      }
      if (o.wob) rr *= 1 + o.wob * Math.sin(t * 2 + y * 0.07 + P.cur.seed) + o.wob * 0.6 * Math.sin(t * 3 + 1.3);
      const x = rr * c,
        z = rr * s;
      const nx = nr * c + tx * s * Math.abs(nr),
        nz = nr * s - tx * c * Math.abs(nr);
      const q = wood
        ? [y, x, z]
        : (op === OP.FACE || Math.abs(ny) > 0.8) && op !== OP.KNURL
          ? [x, y, z]
          : [t * rmax, y, r];
      out.push(P.vert(x, y, z, nx, ny, nz, op, ao, wear, cv, q));
    }
    return out;
  };
  for (const md of mods) md.N = md.kind === 0 ? md.n * (P.fine ? 4 : 2) : Math.min(md.n * (P.fine ? 4 : 2), 120);
  const crease = 0.72;
  let prev = null,
    prevKey = '';
  for (let i = 0; i < m - 1; i++) {
    const A = prof[i],
      B = prof[i + 1],
      s = sn[i];
    if (s[2] < 1e-6) {
      prev = null;
      continue;
    }
    let op =
      Math.abs(s[1]) > 0.8
        ? A[2] === OP.FILE && B[2] === OP.FILE
          ? OP.FILE
          : A[6] || B[6] || A[2] === OP.FACE || B[2] === OP.FACE
            ? OP.FACE
            : A[2]
        : B[6] && A[6]
          ? s[1] > 0
            ? A[2]
            : B[2]
          : A[6]
            ? B[2]
            : A[2];
    if (A[6] && B[6] && Math.abs(s[1]) <= 0.8)
      op = A[2] === B[2] ? A[2] : A[2] === OP.KNURL || A[2] === OP.REED ? B[2] : A[2] === OP.TURN ? B[2] : A[2];
    if (op === OP.FACE && (A[2] === OP.CAST || B[2] === OP.CAST)) op = OP.CAST;
    const md = A[6] && B[6] && Math.abs(s[1]) < 0.8 ? modAt((A[1] + B[1]) / 2) : null;
    const nrm = (j, k) => {
      const o2 = sn[k];
      if (!o2 || o2[2] < 1e-6) return [s[0], s[1], 0];
      const d = s[0] * o2[0] + s[1] * o2[1];
      const turn = k < i ? o2[0] * s[1] - o2[1] * s[0] : s[0] * o2[1] - s[1] * o2[0];
      const e = turn > 0.3 ? 0.8 : 0;
      if (d < crease) return [s[0], s[1], e];
      const x = s[0] + o2[0],
        y = s[1] + o2[1],
        l = Math.hypot(x, y) || 1;
      return [x / l, y / l, e * 0.6];
    };
    const na = nrm(i, i - 1),
      nb = nrm(i + 1, i + 1);
    const key = `${op}|${md ? md.N : 0}|${na[0].toFixed(3)}|${na[1].toFixed(3)}`;
    const ra = prev && prevKey === key ? prev : ring(A, na[0], na[1], op, Math.max(A[4], na[2] * (A[6] ? 1 : 0.4)), md);
    const rb = ring(B, nb[0], nb[1], op, Math.max(B[4], nb[2] * (B[6] ? 1 : 0.4)), md);
    const NN = ra.length - 1;
    for (let k = 0; k < NN; k++) P.quad(ra[k], ra[k + 1], rb[k + 1], rb[k]);
    prev = rb;
    prevKey = `${op}|${md ? md.N : 0}|${nb[0].toFixed(3)}|${nb[1].toFixed(3)}`;
  }
}
export const sd = {
  circle: (cx, cz, r) => ({
    rr: [cx, cz, 2 * r, 2 * r, r],
    f: (x, z) => Math.hypot(x - cx, z - cz) - r,
    b: [cx - r, cz - r, cx + r, cz + r],
  }),
  rect: (cx, cz, w, d, r = 0, rot = 0) => {
    const c = Math.cos(rot * D),
      s = Math.sin(rot * D),
      hw = w / 2 - r,
      hd = d / 2 - r,
      e = Math.hypot(w, d) / 2;
    return {
      rr: rot ? null : [cx, cz, w, d, r],
      f: (x, z) => {
        const px = x - cx,
          pz = z - cz,
          qx = Math.abs(px * c + pz * s) - hw,
          qz = Math.abs(-px * s + pz * c) - hd;
        return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - r;
      },
      b: rot ? [cx - e, cz - e, cx + e, cz + e] : [cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2],
    };
  },
  slot: (ax, az, bx, bz, r, r2 = r) => {
    const dx = bx - ax,
      dz = bz - az,
      L2 = dx * dx + dz * dz || 1e-9,
      R = Math.max(r, r2);
    return {
      f: (x, z) => {
        const t = clamp(((x - ax) * dx + (z - az) * dz) / L2);
        return Math.hypot(x - ax - dx * t, z - az - dz * t) - (r + (r2 - r) * t);
      },
      b: [Math.min(ax, bx) - R, Math.min(az, bz) - R, Math.max(ax, bx) + R, Math.max(az, bz) + R],
    };
  },
  ring: (cx, cz, r0, r1) => ({
    f: (x, z) => {
      const d = Math.hypot(x - cx, z - cz);
      return Math.max(d - r1, r0 - d);
    },
    b: [cx - r1, cz - r1, cx + r1, cz + r1],
  }),
  poly: (pts) => {
    const n = pts.length;
    let b = [1e9, 1e9, -1e9, -1e9];
    for (const [x, z] of pts) {
      b[0] = Math.min(b[0], x);
      b[1] = Math.min(b[1], z);
      b[2] = Math.max(b[2], x);
      b[3] = Math.max(b[3], z);
    }
    return {
      b,
      f: (x, z) => {
        let d = 1e18,
          s = 1;
        for (let i = 0, j = n - 1; i < n; j = i++) {
          const [xi, zi] = pts[i],
            [xj, zj] = pts[j];
          const ex = xj - xi,
            ez = zj - zi,
            wx = x - xi,
            wz = z - zi;
          const t = clamp((wx * ex + wz * ez) / (ex * ex + ez * ez || 1e-9));
          const qx = wx - ex * t,
            qz = wz - ez * t;
          d = Math.min(d, qx * qx + qz * qz);
          const c1 = z >= zi,
            c2 = z < zj,
            c3 = ex * wz > ez * wx;
          if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
        }
        return s * Math.sqrt(d);
      },
    };
  },
  ngon: (cx, cz, r, n, rot = 0) => ({
    b: [cx - r, cz - r, cx + r, cz + r],
    f: (x, z) => {
      const a = Math.atan2(z - cz, x - cx) - rot * D,
        w = TAU / n,
        k = (((a % w) + w) % w) - w / 2;
      return Math.hypot(x - cx, z - cz) * Math.cos(k) - r * Math.cos(w / 2);
    },
  }),
  union: (...s) => ({
    f: (x, z) => {
      let d = 1e9;
      for (const q of s) d = Math.min(d, q.f(x, z));
      return d;
    },
    b: [
      Math.min(...s.map((q) => q.b[0])),
      Math.min(...s.map((q) => q.b[1])),
      Math.max(...s.map((q) => q.b[2])),
      Math.max(...s.map((q) => q.b[3])),
    ],
  }),
  blend: (k, ...s) => ({
    f: (x, z) => {
      let d = s[0].f(x, z);
      for (let i = 1; i < s.length; i++) {
        const e = s[i].f(x, z),
          h = clamp(0.5 + (0.5 * (e - d)) / k);
        d = lerp(e, d, h) - k * h * (1 - h);
      }
      return d;
    },
    b: sd.union(...s).b,
  }),
  minus: (a, b) => ({ f: (x, z) => Math.max(a.f(x, z), -b.f(x, z)), b: a.b }),
  and: (a, b) => ({ f: (x, z) => Math.max(a.f(x, z), b.f(x, z)), b: a.b }),
  grow: (a, r) => ({ f: (x, z) => a.f(x, z) - r, b: [a.b[0] - r, a.b[1] - r, a.b[2] + r, a.b[3] + r] }),
  fn: (f, b) => ({ f, b }),
};
export class Block {
  constructor(P, m, shape, h, o = {}) {
    this.P = P;
    this.m = stock(m);
    this.shape = shape;
    this.h = h;
    this.o = o;
    this.cuts = [];
    this.adds = [];
    this.bev = o.bev ?? (this.m.k === WOOD ? 1.0 : 0.35);
    this.topOp = o.topOp ?? (this.m.k === WOOD ? OP.PLANE : this.m.k === CAST ? OP.CAST : OP.GRIND);
    this.sideOp = o.sideOp ?? (this.m.k === WOOD ? OP.SAW : this.m.k === CAST ? OP.CAST : OP.MILL);
    this.dents = [];
    this.rubs = [];
  }
  cut(shape, floor, o = {}) {
    this.cuts.push({
      s: shape,
      y: Math.max(0, floor),
      op: o.op ?? OP.MILL,
      bev: o.bev,
      wall: o.wall ?? o.op ?? OP.MILL,
    });
    this.P.ops++;
    return this;
  }
  mill(shape, depth, o) {
    return this.cut(shape, this.h - depth, o);
  }
  drill(x, z, r, depth = 1e9, o = {}) {
    return this.cut(sd.circle(x, z, r), depth >= this.h ? 0 : this.h - depth, {
      op: OP.DRILL,
      bev: o.bev ?? Math.min(r * 0.3, this.bev * 1.2),
      ...o,
    });
  }
  pierce(shape, o = {}) {
    return this.cut(shape, 0, { op: o.op ?? OP.SAW, ...o });
  }
  boss(shape, y0) {
    return this.cut({ f: (x, z) => -shape.f(x, z), b: this.shape.b }, y0, {
      op: this.topOp === OP.CAST ? OP.CAST : OP.MILL,
    });
  }
  knock(x, z, r, depth) {
    this.dents.push([x, z, r, depth]);
    this.P.ops++;
    return this;
  }
  rub(x, z, r, a = 0.8) {
    this.rubs.push([x, z, r, a]);
    return this;
  }
  height(x, z) {
    if (this.shape.f(x, z) > 0) return 0;
    let y = this.h;
    for (const c of this.cuts) if (c.y < y && inb(c.s.b, x, z, 0) && c.s.f(x, z) < 0) y = c.y;
    return y;
  }
  prism() {
    const P = this.P,
      o = this.o,
      [cx, cz, w, d, r0] = this.shape.rr,
      h = this.h,
      b = this.shape.b;
    const r = Math.min(r0, w / 2, d / 2),
      bv = Math.min(this.bev, h * 0.4, w * 0.2, d * 0.2),
      round = r >= Math.min(w, d) / 2 - 1e-6 && w === d;
    P.body(this.m, { ax: o.ax ?? (w >= d ? 0 : 2), ...o });
    P.ops += 3;
    const k = round ? Math.ceil(P.segs(r) / 4) : r > 3 ? 4 : 2,
      pts = [];
    for (const [sx, sz, a0] of [
      [1, 1, 0],
      [-1, 1, 1],
      [-1, -1, 2],
      [1, -1, 3],
    ])
      for (let i = 0; i <= k; i++) {
        if (round && i === k) continue;
        const a = ((a0 + i / k) * Math.PI) / 2;
        pts.push([cx + sx * (w / 2 - r), cz + sz * (d / 2 - r), Math.cos(a), Math.sin(a)]);
      }
    const Q = (x, y, z) => (o.radial ? [x - o.radial[0], y, z - o.radial[1]] : null);
    const rub = (x, z) => {
      let m = 0;
      for (const [a, c, rr, s] of this.rubs) {
        const q = Math.hypot(x - a, z - c) / rr;
        m = Math.max(m, s * Math.exp(-q * q * 1.5));
      }
      return m;
    };
    const met = this.m.k === METAL,
      ao = o.ao ?? 1;
    const ring = (ins, y, nh, ny, op, a, wr, cv) =>
      pts.map(([x, z, c, s]) => {
        const px = x + c * (r - ins),
          pz = z + s * (r - ins);
        return P.vert(px, y, pz, c * nh, ny, s * nh, op, a, Math.max(wr, rub(px, pz)), cv, Q(px, y, pz));
      });
    const strip = (A, B) => {
      for (let i = 0; i < A.length; i++) {
        const j = (i + 1) % A.length;
        P.quad(A[i], A[j], B[j], B[i]);
      }
    };
    strip(ring(0, 0, 1, 0, this.sideOp, 0.75 * ao, 0, 0.3), ring(0, h - bv, 1, 0, this.sideOp, ao, 0.4, 0.05));
    if (bv > 0.01)
      strip(
        ring(0, h - bv, met ? 0.72 : 0.95, met ? 0.7 : 0.3, OP.FILE, ao, 1, 0),
        ring(bv, h, met ? 0.68 : 0.3, met ? 0.72 : 0.95, OP.FILE, ao, 1, 0),
      );
    const cap = (y, s, ins) => {
      const R = ring(ins, y, 0, s, this.topOp, s > 0 ? ao : 0.6, 0.1, 1 - ao);
      const c = P.vert(cx, y, cz, 0, s, 0, this.topOp, s > 0 ? ao : 0.6, rub(cx, cz), 1 - ao, Q(cx, y, cz));
      for (let i = 0; i < R.length; i++) P.tri(c, R[i], R[(i + 1) % R.length]);
    };
    cap(h, 1, bv);
    if (o.bottom) cap(0, -1, 0);
    P.glassOn = false;
    void b;
    return this;
  }
  done() {
    if (this.shape.rr && !this.cuts.length && !this.o.deform && !this.dents.length && !this.o.grid) return this.prism();
    const P = this.P,
      o = this.o,
      b = this.shape.b;
    const W = b[2] - b[0],
      Dp = b[3] - b[1];
    let cell = (o.cell ?? clamp(P.tol * 3, 0.4, 5)) * (o.cell ? clamp(P.tol / 0.5, 0.6, 2.2) : 1);
    if (o.min) cell = Math.min(cell, o.min * (P.tol > 1 ? 1.8 : 1));
    const maxc = o.maxc ?? (P.tol < 0.45 ? 84 : P.tol < 1 ? 56 : 36);
    cell = Math.max(cell, Math.max(W, Dp) / maxc);
    const nx = Math.ceil(W / cell) + 2,
      nz = Math.ceil(Dp / cell) + 2,
      x0 = b[0] - cell,
      z0 = b[1] - cell;
    const gx = (i) => x0 + i * cell,
      gz = (j) => z0 + j * cell,
      NV = (nx + 1) * (nz + 1);
    const lv = [...new Set([this.h, ...this.cuts.map((c) => c.y)].map((v) => Math.round(v * 1000) / 1000))]
      .filter((v) => v > 0)
      .sort((p, q) => p - q);
    const L = lv.length;
    const F = [],
      own = [];
    const base = new Float32Array(NV);
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) base[j * (nx + 1) + i] = this.shape.f(gx(i), gz(j));
    const cd = this.cuts.map((c) => {
      const a = new Float32Array(NV).fill(1e3),
        bb = c.s.b,
        pad = cell * 2 + 3;
      const i0 = clamp(Math.floor((bb[0] - pad - x0) / cell), 0, nx),
        i1 = clamp(Math.ceil((bb[2] + pad - x0) / cell), 0, nx),
        j0 = clamp(Math.floor((bb[1] - pad - z0) / cell), 0, nz),
        j1 = clamp(Math.ceil((bb[3] + pad - z0) / cell), 0, nz);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) a[j * (nx + 1) + i] = c.s.f(gx(i), gz(j));
      return a;
    });
    for (let k = 0; k < L; k++) {
      const f = Float32Array.from(base),
        w = new Int16Array(NV).fill(-1);
      this.cuts.forEach((c, ci) => {
        if (c.y < lv[k] - 1e-3) {
          const a = cd[ci];
          for (let v = 0; v < NV; v++)
            if (-a[v] > f[v]) {
              f[v] = -a[v];
              w[v] = ci;
            }
        }
      });
      for (let v = 0; v < NV; v++) if (Math.abs(f[v]) < 1e-5) f[v] = 1e-5;
      F.push(f);
      own.push(w);
    }
    const exact = (k, x, z) => {
      let d = this.shape.f(x, z);
      for (const c of this.cuts)
        if (c.y < lv[k] - 1e-3 && inb(c.s.b, x, z, cell * 2 + 3)) d = Math.max(d, -c.s.f(x, z));
      return d;
    };
    const ownerAt = (k, x, z) => {
      let d = this.shape.f(x, z),
        w = -1;
      this.cuts.forEach((c, ci) => {
        if (c.y < lv[k] - 1e-3 && inb(c.s.b, x, z, cell * 2 + 3)) {
          const e = -c.s.f(x, z);
          if (e > d) {
            d = e;
            w = ci;
          }
        }
      });
      return w;
    };
    const fops = lv.map((y, k) => {
      if (k === L - 1) return this.topOp;
      const c = this.cuts.find((c) => Math.abs(c.y - y) < 2e-3);
      return c ? c.op : this.topOp;
    });
    const floorOp = (k) => fops[k];
    const H = new Float32Array(NV);
    for (let v = 0; v < NV; v++) {
      for (let k = L - 1; k >= 0; k--)
        if (F[k][v] < 0) {
          H[v] = lv[k];
          break;
        }
    }
    const Hat = (x, z) => {
      const i = Math.round((x - x0) / cell),
        j = Math.round((z - z0) / cell);
      return i < 0 || j < 0 || i > nx || j > nz ? 0 : H[j * (nx + 1) + i];
    };
    const reachAO = o.aoReach ?? clamp(this.h * 1.2, 3, 18);
    const dirs = Array.from({ length: 8 }, (_, i) => [Math.cos((i * TAU) / 8 + 0.3), Math.sin((i * TAU) / 8 + 0.3)]);
    const aoCache = new Map();
    const aoAt = (x, y, z) => {
      const key = (Math.round(x / cell) * 4096 + Math.round(z / cell)) * 64 + (Math.round(y * 2) % 64);
      let r = aoCache.get(key);
      if (r !== undefined) return r;
      let occ = 0;
      for (const [dx, dz] of dirs) {
        let mx = 0;
        for (let s = 1; s <= 4; s++) {
          const t = Math.max(cell, (reachAO * s * s) / 16);
          const dh = Hat(x + dx * t, z + dz * t) - y;
          if (dh > 0) mx = Math.max(mx, dh / Math.hypot(dh, t));
        }
        occ += mx;
      }
      r = 1 - (0.7 * occ) / 8;
      aoCache.set(key, r);
      return r;
    };
    const dent = (x, z) => {
      let d = 0;
      for (const [a, c, r, dp] of this.dents) {
        const q = Math.hypot(x - a, z - c) / r;
        if (q < 1) d += dp * (1 - q * q);
      }
      return d;
    };
    const rub = (x, z) => {
      let d = 0;
      for (const [a, c, r, s] of this.rubs) {
        const q = Math.hypot(x - a, z - c) / r;
        if (q < 1.5) d = Math.max(d, s * Math.exp(-q * q * 1.5));
      }
      return d;
    };
    const deform = o.deform;
    const Y = (x, y, z) => {
      let yy = y;
      if (deform) yy = deform(x, y, z);
      if (this.dents.length && y > 0) yy -= dent(x, z) * (y / this.h);
      return yy;
    };
    const cur = P.body(this.m, { ax: o.ax ?? (W >= Dp ? 0 : 2), ...o });
    const radial = o.radial;
    const Q = (x, y, z) => (radial ? [x - radial[0], y, z - radial[1]] : null);
    void cur;
    const bevOf = (k, w) => {
      const c = w >= 0 ? this.cuts[w] : null;
      const step = lv[k] - (k ? lv[k - 1] : 0);
      let bv = c && c.bev !== undefined ? c.bev : this.bev;
      if (P.tol > 1.2 && bv < 1) bv = 0;
      return Math.min(bv, step * 0.6, cell * 0.9);
    };
    const stride = nx + 1;
    for (let k = 0; k < L; k++) {
      const f = F[k],
        y = lv[k],
        yb = k ? lv[k - 1] : 0,
        up = k < L - 1 ? F[k + 1] : null;
      const maxB = Math.min(Math.max(this.bev, ...this.cuts.map((c) => c.bev ?? 0)), cell * 0.9);
      const hasB = !(P.tol > 1.2 && maxB < 1) && maxB > 0.01;
      const vcache = new Map();
      const capV = (i, j) => {
        const id = j * stride + i;
        let r = vcache.get(id);
        if (r !== undefined) return r;
        const x = gx(i),
          z = gz(j),
          yy = Y(x, y, z);
        let nx_ = 0,
          ny_ = 1,
          nz_ = 0;
        if (deform || this.dents.length) {
          const e = cell;
          nx_ = -(Y(x + e, y, z) - Y(x - e, y, z)) / (2 * e);
          nz_ = -(Y(x, y, z + e) - Y(x, y, z - e)) / (2 * e);
        }
        const ao = k < L - 1 ? aoAt(x, y, z) : (o.ao ?? 1);
        const edge = hasB ? 0 : sstep(cell * 2, 0, -f[id]) * 0.6;
        r = P.vert(
          x,
          yy,
          z,
          nx_,
          ny_,
          nz_,
          floorOp(k, x, z),
          ao,
          Math.max(edge, rub(x, z), this.dents.length ? dent(x, z) * 2 : 0),
          (1 - ao) * 1.3,
          Q(x, yy, z),
        );
        vcache.set(id, r);
        return r;
      };
      const covered = (i, j) => {
        if (!up) return false;
        const id = j * stride + i;
        return up[id] < 0 && up[id + 1] < 0 && up[id + stride] < 0 && up[id + stride + 1] < 0;
      };
      const full = (i, j) => {
        const id = j * stride + i,
          t = hasB ? -maxB : 0;
        return f[id] < t && f[id + 1] < t && f[id + stride] < t && f[id + stride + 1] < t;
      };
      const merge = deform || k < L - 1 ? 5 : this.dents.length || this.rubs.length ? 8 : 1e9;
      const used = new Uint8Array(nx * nz);
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
          if (used[j * nx + i] || !full(i, j)) continue;
          if (covered(i, j)) {
            used[j * nx + i] = 1;
            continue;
          }
          let w = 1;
          while (i + w < nx && w < merge && !used[j * nx + i + w] && full(i + w, j) && !covered(i + w, j)) w++;
          let h = 1;
          outer: while (j + h < nz && h < merge) {
            for (let q = 0; q < w; q++)
              if (used[(j + h) * nx + i + q] || !full(i + q, j + h) || covered(i + q, j + h)) break outer;
            h++;
          }
          for (let q = 0; q < h; q++) for (let p = 0; p < w; p++) used[(j + h * 0 + q) * nx + i + p] = 1;
          P.quad(capV(i, j), capV(i + w, j), capV(i + w, j + h), capV(i, j + h));
        }
      const ecache = new Map();
      const cross = (ia, ib, t) => {
        const key = Math.min(ia, ib) * 2 + (Math.abs(ia - ib) === 1 ? 0 : 1) + (t ? 1e7 : 0);
        let r = ecache.get(key);
        if (r) return r;
        if (ia > ib) [ia, ib] = [ib, ia];
        const ax = gx(ia % stride),
          az = gz((ia / stride) | 0),
          bx = gx(ib % stride),
          bz = gz((ib / stride) | 0);
        let fa = f[ia] - t,
          fb = f[ib] - t,
          lo = 0,
          hi = 1,
          u = fa / (fa - fb);
        if (!t && P.tol < 1) {
          for (let it = 0; it < 3; it++) {
            const fm = exact(k, lerp(ax, bx, u), lerp(az, bz, u));
            if (fm < 0 === fa < 0) {
              lo = u;
              fa = fm;
            } else {
              hi = u;
              fb = fm;
            }
            u = lo + (hi - lo) * clamp(fa / (fa - fb || 1e-9), 0.02, 0.98);
          }
        }
        const x = lerp(ax, bx, u),
          z = lerp(az, bz, u),
          e = cell * 0.3;
        let nx_ = exact(k, x + e, z) - exact(k, x - e, z),
          nz_ = exact(k, x, z + e) - exact(k, x, z - e);
        const l = Math.hypot(nx_, nz_) || 1;
        nx_ /= l;
        nz_ /= l;
        const w = ownerAt(k, x, z);
        r = { x, z, nx: nx_, nz: nz_, w, bv: hasB ? bevOf(k, w) : 0 };
        ecache.set(key, r);
        return r;
      };
      const wallOp = (w) => (w >= 0 ? this.cuts[w].wall : this.sideOp);
      const wv = (c, which) => {
        if (c[which] !== undefined) return c[which];
        const { x, z, nx: a, nz: d, bv } = c,
          op = wallOp(c.w);
        let r;
        if (which === 'lo') {
          const yy = Y(x, yb, z);
          const ao = k ? aoAt(x + a * cell, yb, z + d * cell) * 0.85 : 0.75;
          r = P.vert(x, yy, z, a, 0, d, op, ao, 0, k ? 0.7 : 0.3, Q(x, yy, z));
        } else if (which === 'hi') {
          const yy = Y(x, y - bv, z);
          const ao = k < L - 1 ? Math.max(aoAt(x + a * cell, y, z + d * cell), 0.5) : 1;
          r = P.vert(x, yy, z, a, 0, d, op, ao, Math.max(0.5, rub(x, z)), 0.1, Q(x, yy, z));
        } else if (which === 'b0') {
          const yy = Y(x, y - bv, z);
          const ao = k < L - 1 ? Math.max(aoAt(x + a * cell, y, z + d * cell), 0.5) : 1;
          const s = this.m.k === METAL ? 0.72 : 0.95;
          r = P.vert(x, yy, z, a * s, 1 - s * 0.4 + (s < 0.8 ? 0.4 : 0), d * s, OP.FILE, ao, 1, 0, Q(x, yy, z));
        } else {
          const px = x - a * bv,
            pz = z - d * bv,
            yy = Y(px, y, pz);
          const ao = k < L - 1 ? Math.max(aoAt(px, y, pz), 0.5) : 1;
          const s = this.m.k === METAL ? 0.68 : 0.3;
          r = P.vert(px, yy, pz, a * s, this.m.k === METAL ? 0.72 : 0.95, d * s, OP.FILE, ao, 1, 0, Q(px, yy, pz));
        }
        return (c[which] = r);
      };
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++) {
          if (used[j * nx + i]) continue;
          const id = j * stride + i,
            ids = [id, id + 1, id + stride + 1, id + stride];
          if (f[ids[0]] >= 0 && f[ids[1]] >= 0 && f[ids[2]] >= 0 && f[ids[3]] >= 0) continue;
          if (covered(i, j)) continue;
          const poly = [];
          for (let e = 0; e < 4; e++) {
            const p = ids[e],
              q = ids[(e + 1) & 3];
            if (f[p] < 0) poly.push({ g: p });
            if (f[p] < 0 !== f[q] < 0) poly.push({ c: cross(p, q, 0) });
          }
          if (poly.length < 3) continue;
          for (let e = 0; e < poly.length; e++) {
            const A = poly[e].c,
              B = poly[(e + 1) % poly.length].c;
            if (!A || !B) continue;
            P.quad(wv(A, 'lo'), wv(B, 'lo'), wv(B, 'hi'), wv(A, 'hi'));
            if (A.bv > 0 || B.bv > 0) P.quad(wv(A, 'b0'), wv(B, 'b0'), wv(B, 'b1'), wv(A, 'b1'));
          }
          const vid = poly.map((v) => {
            if (v.g !== undefined) return capV(v.g % stride, (v.g / stride) | 0);
            const c = v.c;
            if (c.cap !== undefined) return c.cap;
            const px = c.x - c.nx * c.bv,
              pz = c.z - c.nz * c.bv,
              yy = Y(px, y, pz);
            const ao = k < L - 1 ? aoAt(px, y, pz) : (o.ao ?? 1);
            return (c.cap = P.vert(
              px,
              yy,
              pz,
              0,
              1,
              0,
              floorOp(k, px, pz),
              ao,
              Math.max(hasB ? 0.15 : 0.7, rub(px, pz)),
              (1 - ao) * 1.3,
              Q(px, yy, pz),
            ));
          });
          for (let e = 1; e < vid.length - 1; e++) P.tri(vid[0], vid[e], vid[e + 1]);
        }
      if (k === 0 && o.bottom && this.shape.rr) {
        const [cx, cz, w, d] = this.shape.rr;
        const vs = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([a, c]) => P.vert(cx + (a * w) / 2, 0, cz + (c * d) / 2, 0, -1, 0, this.topOp, 0.6, 0, 0.3));
        P.quad(...vs);
      } else if (k === 0 && o.bottom) {
        for (let j = 0; j < nz; j++)
          for (let i = 0; i < nx; i++) {
            const id = j * stride + i,
              ids = [id, id + 1, id + stride + 1, id + stride],
              pts = [];
            for (let e = 0; e < 4; e++) {
              const p = ids[e],
                q = ids[(e + 1) & 3];
              if (f[p] < 0) pts.push([gx(p % stride), gz((p / stride) | 0)]);
              if (f[p] < 0 !== f[q] < 0) {
                const c = cross(p, q, 0);
                pts.push([c.x, c.z]);
              }
            }
            const vs = pts.map(([x, z]) => P.vert(x, Y(x, 0, z), z, 0, -1, 0, this.topOp, 0.6, 0, 0.3, Q(x, 0, z)));
            for (let e = 1; e < vs.length - 1; e++) P.tri(vs[0], vs[e], vs[e + 1]);
          }
      }
    }
    P.glassOn = false;
    return this;
  }
}
const inb = (b, x, z, p) => x > b[0] - p && z > b[1] - p && x < b[2] + p && z < b[3] + p;
export const sec = {
  round: (r, n = 10, rv = r) =>
    Array.from({ length: n }, (_, i) => [r * Math.cos((i / n) * TAU), rv * Math.sin((i / n) * TAU)]),
  flat: (w, t, c = Math.min(w, t) * 0.25) => {
    const a = w / 2,
      b = t / 2;
    c = Math.min(c, a * 0.9, b * 0.9);
    return [
      [a, -b + c, 1],
      [a, b - c, 1],
      [a - c, b, 1],
      [-a + c, b, 1],
      [-a, b - c, 1],
      [-a, -b + c, 1],
      [-a + c, -b, 1],
      [a - c, -b, 1],
    ];
  },
  ngon: (r, n, rot = 0) =>
    Array.from({ length: n }, (_, i) => [r * Math.cos((i / n) * TAU + rot), r * Math.sin((i / n) * TAU + rot), 1]),
  lens: (w, t, n = 10) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU;
      return [(w / 2) * Math.cos(a), (t / 2) * Math.sin(a) * (0.6 + 0.4 * Math.abs(Math.sin(a)))];
    }),
};
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  cr3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  dt3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const nm3 = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export function draw(P, m, path, Sf, o = {}) {
  P.body(m, o);
  P.ops += 2;
  const n = path.length,
    up = o.up || [0, 1, 0],
    op = o.op ?? (P.cur.k === METAL ? OP.GRIND : P.cur.k === WOOD ? OP.PLANE : OP.CUT);
  let side = null,
    acc = 0;
  const rings = [],
    frames = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1),
      tg = nm3(sub3(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]));
    if (!side || o.fixed) {
      side = cr3(tg, up);
      if (Math.hypot(...side) < 1e-3) side = cr3(tg, [1, 0, 0]);
      side = nm3(side);
    } else
      side = nm3(
        sub3(
          side,
          tg.map((v) => v * dt3(side, tg)),
        ),
      );
    const u = cr3(side, tg);
    if (i) acc += Math.hypot(...sub3(path[i], path[i - 1]));
    const sc = typeof Sf === 'function' ? Sf(t, acc) : Sf;
    frames.push({ p: path[i], tg, side, u, sc, acc, t });
  }
  const N = frames[0].sc.length;
  const sharp = !!frames[0].sc[0][2];
  const at = (F, q) => [
    F.p[0] + F.side[0] * q[0] + F.u[0] * q[1],
    F.p[1] + F.side[1] * q[0] + F.u[1] * q[1],
    F.p[2] + F.side[2] * q[0] + F.u[2] * q[1],
  ];
  const dir = (F, a, b) => [F.side[0] * a + F.u[0] * b, F.side[1] * a + F.u[1] * b, F.side[2] * a + F.u[2] * b];
  const en = (sc, k) => {
    const a = sc[k],
      b = sc[(k + 1) % N],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      l = Math.hypot(dx, dy) || 1;
    return [dy / l, -dx / l];
  };
  const wearAt = (t) => (o.wearAt ? o.wearAt(t) : 0),
    aoAt = (t) => (o.aoAt ? o.aoAt(t) : (o.ao ?? 1)),
    opAt = (t, k) => (o.opAt ? o.opAt(t, k) : op);
  for (const F of frames) {
    const r = [];
    for (let k = 0; k < N; k++) {
      const q = F.sc[k],
        a = en(F.sc, (k + N - 1) % N),
        b = en(F.sc, k);
      if (sharp) {
        const q2 = F.sc[(k + 1) % N],
          bev = N === 8 && k % 2 === 1,
          oo = bev ? OP.FILE : opAt(F.t, k),
          w = Math.max(wearAt(F.t), bev ? 0.9 : 0.1),
          nn = dir(F, b[0], b[1]);
        r.push(
          P.vert(...at(F, q), ...nn, oo, aoAt(F.t), w, 0, [F.acc, q[0], q[1]]),
          P.vert(...at(F, q2), ...nn, oo, aoAt(F.t), w, 0, [F.acc, q2[0], q2[1]]),
        );
      } else {
        const nn = dir(F, a[0] + b[0], a[1] + b[1]);
        r.push(P.vert(...at(F, q), ...nn, opAt(F.t, k), aoAt(F.t), wearAt(F.t), 0, [F.acc, q[0], q[1]]));
      }
    }
    rings.push(r);
  }
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < N; k++) {
      if (sharp) P.quad(rings[i][2 * k], rings[i][2 * k + 1], rings[i + 1][2 * k + 1], rings[i + 1][2 * k]);
      else P.quad(rings[i][k], rings[i][(k + 1) % N], rings[i + 1][(k + 1) % N], rings[i + 1][k]);
    }
  if (o.caps !== false)
    for (const [F, s] of [
      [frames[0], -1],
      [frames[n - 1], 1],
    ]) {
      const nn = F.tg.map((v) => v * s),
        c = P.vert(...F.p, ...nn, OP.SAW, aoAt(F.t), 0.3, 0, [F.acc, 0, 0]);
      const r = F.sc.map((q) => P.vert(...at(F, q), ...nn, OP.SAW, aoAt(F.t), 0.5, 0, [F.acc, q[0], q[1]]));
      for (let k = 0; k < N; k++) P.tri(c, r[k], r[(k + 1) % N]);
    }
  P.glassOn = false;
}
export const wire = (P, m, path, r, o = {}) => {
  const n = o.n || P.segs(typeof r === 'number' ? r : r(0.5), 5, 14);
  draw(P, m, path, typeof r === 'number' ? sec.round(r, n) : (t) => sec.round(r(t), n), { op: OP.TURN, ...o });
};
export function wheel(P, m, r, o = {}) {
  const th = o.th ?? clamp(r * 0.13, 0.7, 3),
    n = o.n ?? clamp(Math.round(r * 5), 12, 80),
    dep = o.dep ?? clamp(((TAU * r) / n) * 0.75, 0.35, 3);
  const spokes = o.spokes ?? (r > 4 ? 5 : 0),
    rim = o.rim ?? Math.max(r * 0.17, 1.1),
    hub = o.hub ?? r * 0.26,
    y0 = o.y0 ?? 0;
  const rr = r - dep,
    ri = rr - rim,
    bv = Math.min(th * 0.3, 0.3);
  P.body(m, { r: o.r ?? 0.4, fin: o.fin ?? (o.ratchet ? 3 : 1), age: 0.35, ...o });
  P.ops += 3 + n / 10;
  const V = (x, y, z, nx, ny, nz, op, ao = 1, w = 0, c = 0) =>
    P.vert(x, y + y0, z, nx, ny, nz, op, ao, w, c, [x, y, z]);
  const per = P.tol > 1 ? 2 : P.tol > 0.45 ? 4 : 6,
    nn = Math.min(n, P.tol > 1 ? 20 : P.tol > 0.45 ? 32 : 56);
  const out = [];
  for (let i = 0; i < nn; i++)
    for (let k = 0; k < per; k++) {
      const f = k / per;
      let a, rad;
      if (o.ratchet) {
        const prof =
          per === 2
            ? [
                [0, 0],
                [0.95, 1],
              ]
            : [
                [0, 0],
                [0.5, 0.55],
                [0.92, 1],
                [1, 0.95],
              ].concat(per === 6 ? [] : []);
        const q = prof[k % prof.length];
        if (k >= prof.length) continue;
        a = ((i + q[0]) / nn) * TAU;
        rad = rr + dep * q[1];
      } else {
        const tab =
          per === 2
            ? [
                [0, 0],
                [0.5, 1],
              ]
            : per === 4
              ? [
                  [0.1, 0],
                  [0.32, 0.85],
                  [0.5, 1],
                  [0.68, 0.85],
                ]
              : [
                  [0.05, 0],
                  [0.24, 0.15],
                  [0.32, 0.7],
                  [0.44, 1],
                  [0.56, 1],
                  [0.68, 0.7],
                ];
        a = ((i + tab[k][0]) / nn) * TAU;
        rad = rr + dep * tab[k][1];
      }
      out.push([Math.cos(a), Math.sin(a), rad]);
    }
  const M = out.length,
    inner = spokes ? ri : (o.hole ?? r * 0.12);
  const T0 = [],
    T1 = [],
    B0 = [],
    B1 = [],
    W0 = [],
    W1 = [],
    C0 = [],
    C1 = [];
  for (let i = 0; i < M; i++) {
    const [c, s, rad] = out[i],
      tip = (rad - rr) / dep;
    T0.push(V(c * inner, th, s * inner, 0, 1, 0, OP.FACE, 1, 0.2));
    T1.push(V(c * (rad - bv), th, s * (rad - bv), 0, 1, 0, OP.FACE, 1, 0.3 + tip * 0.4));
    C0.push(V(c * (rad - bv), th, s * (rad - bv), c * 0.7, 0.7, s * 0.7, OP.FILE, 1, 1));
    C1.push(V(c * rad, th - bv, s * rad, c * 0.7, 0.7, s * 0.7, OP.FILE, 1, 1));
    const p = out[(i + M - 1) % M],
      q = out[(i + 1) % M],
      ex = q[0] * q[2] - p[0] * p[2],
      ez = q[1] * q[2] - p[1] * p[2];
    W0.push(V(c * rad, 0, s * rad, ez, 0, -ex, OP.MILL, 0.6 + 0.3 * tip, tip, 0.6 * (1 - tip)));
    W1.push(V(c * rad, th - bv, s * rad, ez, 0, -ex, OP.MILL, 0.8 + 0.2 * tip, tip, 0.4 * (1 - tip)));
    if (o.bottom) {
      B0.push(V(c * inner, 0, s * inner, 0, -1, 0, OP.FACE, 0.6));
      B1.push(V(c * rad, 0, s * rad, 0, -1, 0, OP.FACE, 0.6));
    }
  }
  for (let i = 0; i < M; i++) {
    const j = (i + 1) % M;
    P.quad(T0[i], T1[i], T1[j], T0[j]);
    P.quad(C0[i], C1[i], C1[j], C0[j]);
    P.quad(W0[i], W1[i], W1[j], W0[j]);
    if (o.bottom) P.quad(B0[i], B1[i], B1[j], B0[j]);
  }
  const K = clamp(Math.round(M / 4), 10, 32);
  const ann = (r0, r1, wallIn) => {
    let pa, pb, pc, pd;
    for (let i = 0; i <= K; i++) {
      const a = (i / K) * TAU,
        c = Math.cos(a),
        s = Math.sin(a);
      const A = r0 >= 0 ? V(c * r0, th, s * r0, 0, 1, 0, OP.FACE, 1, 0.2) : 0,
        B = r0 >= 0 ? V(c * r1, th, s * r1, 0, 1, 0, OP.FACE, 1, 0.4) : 0;
      const wr = wallIn ? r1 : r0,
        sg = wallIn ? -1 : 1;
      const C = V(c * wr, 0, s * wr, c * sg, 0, s * sg, OP.SAW, 0.6, 0, 0.5),
        D = V(c * wr, th, s * wr, c * sg, 0.3, s * sg, OP.SAW, 0.9, 0.6, 0.2);
      if (i) {
        if (r0 >= 0) P.quad(pa, pb, B, A);
        P.quad(pc, pd, D, C);
      }
      pa = A;
      pb = B;
      pc = C;
      pd = D;
    }
  };
  ann(-1, inner, true);
  if (spokes) {
    ann(o.hole ?? r * 0.08, hub, false);
    const sw = o.sw ?? Math.max(r * 0.14, 1.0);
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * TAU + 0.3,
        c = Math.cos(a),
        s = Math.sin(a),
        px = -s,
        pz = c;
      const pt = (rad, w) => [c * rad + px * w, s * rad + pz * w];
      const L0 = hub * 0.8,
        L1 = ri + 0.3,
        st =
          P.tol > 0.45
            ? [
                [0, 0.65],
                [1, 0.45],
              ]
            : [
                [0, 0.85],
                [0.14, 0.68],
                [0.3, 0.52],
                [0.78, 0.44],
                [0.92, 0.56],
                [1, 0.8],
              ];
      let prev = null;
      for (const [t, w] of st) {
        const rad = lerp(L0, L1, t),
          hw = sw * w,
          A = pt(rad, -hw),
          B = pt(rad, hw);
        const cur = {
          a: V(A[0], th, A[1], 0, 1, 0, OP.FACE, 1, 0.2),
          b: V(B[0], th, B[1], 0, 1, 0, OP.FACE, 1, 0.2),
          s: [
            [A, -1],
            [B, 1],
          ].map(([q, sg]) => [
            V(q[0], 0, q[1], px * sg, 0, pz * sg, OP.SAW, 0.6, 0, 0.5),
            V(q[0], th, q[1], px * sg, 0.3, pz * sg, OP.SAW, 0.9, 0.6),
          ]),
        };
        if (prev) {
          P.quad(prev.a, cur.a, cur.b, prev.b);
          for (const k of [0, 1]) P.quad(prev.s[k][0], cur.s[k][0], cur.s[k][1], prev.s[k][1]);
        }
        prev = cur;
      }
    }
  }
  if (o.arbor !== false) {
    const ar = Math.max(r * 0.09, 0.5),
      ah = o.ah ?? th + Math.max(r * 0.22, 1.2);
    P.push(T(0, y0, 0));
    const b = new Bar(P, o.arborM || 'steel', ar * 1.5, ah, { max: 16, fin: 4, age: 0.3 });
    b.turn(th + ah * 0.25, ah, ar).chamfer(1, ar * 0.3, ar);
    if (r > 8 && P.tol < 0.45) b.reed(th + 0.2, th + ah * 0.25, 8, ar * 0.35);
    b.done();
    P.pop();
  }
  return th;
}
const __dp = (globalThis.__actTap ||= { on: null, reg: {}, orig: {} });
__dp.reg.shop = {};
__dp.orig.shop = { revolve, wheel, draw };
revolve = (...a) => (__dp.reg.shop.revolve || __dp.orig.shop.revolve)(...a);
wheel = (...a) => (__dp.reg.shop.wheel || __dp.orig.shop.wheel)(...a);
draw = (...a) => (__dp.reg.shop.draw || __dp.orig.shop.draw)(...a);
