const MANI = 0,
  BORDER = 1,
  SEAM = 2,
  LOCK = 3,
  DEAD = 4;
const MAXF = 48;
const QSCALE = 1.3;
const BORDER_W = 1.0;
const FLIP2 = 0.25;
const NRM_MIN = 0.3;
const NRM_HARD = 0.9;
const MIN_TRIS = 4;
const TINY_TRIS = 16;
const AREA_TINY = 0.03,
  AREA = 0.05;
const AREA_LOCAL = 0.5;
const SUB = 3;

function copyIndex(src) {
  return Uint32Array.from(src);
}
function entry(index, error) {
  return { index, error, tris: (index.length / 3) | 0 };
}

export function buildLods(geometry, options) {
  const errors = options && options.errors ? Array.from(options.errors, Number) : [];
  const src = (geometry && geometry.index) || new Uint32Array(0);
  const out = new Array(errors.length).fill(null);
  let S = null,
    last = null;
  const order = errors.map((_, i) => i).sort((a, b) => (errors[a] || 0) - (errors[b] || 0));
  try {
    let emax = 0;
    let valid = true;
    for (const e of errors) {
      if (!(e >= 0 && e < Infinity)) valid = false;
      else if (e > emax) emax = e;
    }
    if (valid && emax > 0 && geometry && geometry.position && src.length >= 3 * MIN_TRIS && src.length % 3 === 0) {
      S = new Simplifier(geometry, errors, !!options.hard);
      if (!S.ok) S = null;
    }
  } catch (err) {
    S = null;
  }
  let prevLive = -1;
  for (const i of order) {
    const e = errors[i];
    if (S && e > 0 && e < Infinity) {
      try {
        S.sweep(e);
        if (S.live < S.nt && S.live !== prevLive) {
          const o = S.snapshot();
          if (o.length === 0) throw new Error('empty');
          last = entry(o, Math.min(e, Math.sqrt(S.cmax) * QSCALE));
          prevLive = S.live;
          out[i] = last;
          continue;
        }
      } catch (err) {
        S = null;
      }
    }
    out[i] = last ? entry(last.index.slice(), last.error) : entry(copyIndex(src), 0);
  }
  return out;
}

function f32(a, n) {
  return a && a.length === n ? (a instanceof Float32Array ? a : Float32Array.from(a)) : null;
}

function weld(P, nv) {
  const bits = new Int32Array(P.buffer, P.byteOffset, nv * 3);
  let hs = 16;
  while (hs < nv * 2) hs *= 2;
  const mask = hs - 1,
    table = new Int32Array(hs),
    rep = new Int32Array(nv);
  for (let i = 0; i < nv; i++) {
    const o = i * 3,
      x = P[o],
      y = P[o + 1],
      z = P[o + 2];
    if (!(x > -1e30 && x < 1e30 && y > -1e30 && y < 1e30 && z > -1e30 && z < 1e30)) return null;
    const h0 =
      Math.imul(x !== 0 ? bits[o] : 0, 0x2c1b3c6d) ^
      Math.imul(y !== 0 ? bits[o + 1] : 0, 0x297a2d39) ^
      Math.imul(z !== 0 ? bits[o + 2] : 0, 0x1b873593);
    let h = (h0 ^ (h0 >>> 13)) & mask;
    for (;;) {
      const j = table[h] - 1;
      if (j < 0) {
        table[h] = i + 1;
        rep[i] = i;
        break;
      }
      const q = j * 3;
      if (P[q] === x && P[q + 1] === y && P[q + 2] === z) {
        rep[i] = j;
        break;
      }
      h = (h + 1) & mask;
    }
  }
  return rep;
}

class Simplifier {
  constructor(g, errors, hard) {
    this.ok = false;
    const P = (this.P = g.position instanceof Float32Array ? g.position : Float32Array.from(g.position));
    const I = g.index instanceof Uint32Array ? g.index : Uint32Array.from(g.index);
    const nv = (this.nv = (P.length / 3) | 0),
      nt0 = (I.length / 3) | 0;
    if (!nv) return;
    this.N = f32(g.normal, nv * 3);
    this.W = f32(g.wind, nv * 4);
    this.hard = !!hard;
    this.tol = 0;
    if (this.hard) {
      this.acc = new Float32Array(nv);
      this.C = f32(g.color, nv * 4);
      this.E = f32(g.extra, nv * 4);
      if (this.W) {
        let moves = false;
        for (let i = 0; i < nv * 4; i += 4)
          if (this.W[i] > 0 || this.W[i + 2] > 0) {
            moves = true;
            break;
          }
        if (!moves) {
          this.S = this.W;
          this.W = null;
        }
      }
    }
    const rep = weld(P, nv);
    if (!rep) return;
    this.T = new Int32Array(nt0 * 4);
    this.V = new Int32Array(nt0 * 4);
    this.NX = new Int32Array(nt0 * 4);
    this.head = new Int32Array(nv).fill(-1);
    this.par = new Int32Array(nv);
    this.cnt = new Int32Array(nv);
    this.nt = this.topo(I, rep, nt0);
    if (this.nt <= 0) return;
    this.live = this.nt;
    this.kind = new Uint8Array(nv).fill(DEAD);
    this.l0 = new Int32Array(nv).fill(-1);
    this.l1 = new Int32Array(nv).fill(-1);
    this.fk = new Int32Array(MAXF);
    this.fb = new Int32Array(MAXF);
    this.fc = new Int32Array(MAXF);
    this.nbr = new Int32Array(2 * MAXF);
    this.classify();
    this.Q = new Float64Array(nv * 11);
    this.cdel = new Float64Array(nv);
    this.cbud = new Float64Array(nv);
    this.X = new Float64Array(nv * 3);
    this.setup();
    this.mark = new Int32Array(nv);
    this.stamp = 0;
    this.R = new Float64Array(2);
    this.w0 = 0;
    this.w1 = 0;
    this.w2 = 0;
    this.w3 = 0;
    this.cmax = 0;
    const lv = [...new Set(errors.filter((e) => e > 0 && e < Infinity))].sort((a, b) => a - b);
    const th = [0];
    let prev = lv[0] / 8;
    for (const e of lv) {
      for (let s = 1; s < SUB; s++) th.push(prev * Math.pow(e / prev, s / SUB));
      th.push(e);
      prev = e;
    }
    this.th = Float64Array.from(th);
    this.th2 = Float64Array.from(th, (e) => (e / QSCALE) * (e / QSCALE) + 1e-24);
    this.lim2 = this.th2[th.length - 1];
    this.bv = new Int32Array(nv).fill(-1);
    this.bc = new Float64Array(nv);
    this.ban = new Int32Array(nv).fill(-1);
    this.inB = new Int32Array(nv).fill(-1);
    this.bh = new Int32Array(th.length).fill(-1);
    this.qU = new Int32Array(nv * 2 + 1024);
    this.qN = new Int32Array(nv * 2 + 1024);
    this.qn = 0;
    for (let u = 0; u < nv; u++)
      if (this.kind[u] < LOCK) {
        this.rank(u);
        this.push(u);
      }
    this.ok = true;
  }
  topo(I, rep, nt0) {
    const { T, V, NX, head, par, cnt, nv } = this;
    for (let i = 0; i < nv; i++) par[i] = i;
    let nt = 0;
    for (let s = 0; s < nt0 * 3; s += 3) {
      const a = I[s],
        b = I[s + 1],
        c = I[s + 2];
      if (a >= nv || b >= nv || c >= nv) return -1;
      const A = rep[a],
        B = rep[b],
        C = rep[c];
      if (A === B || B === C || A === C) continue;
      const k = nt << 2;
      T[k] = a;
      T[k + 1] = b;
      T[k + 2] = c;
      T[k + 3] = 1;
      V[k] = A;
      V[k + 1] = B;
      V[k + 2] = C;
      NX[k] = head[A];
      head[A] = k;
      NX[k + 1] = head[B];
      head[B] = k + 1;
      NX[k + 2] = head[C];
      head[C] = k + 2;
      nt++;
      let ra = A,
        rb = B,
        rc = C;
      while (par[ra] !== ra) {
        par[ra] = par[par[ra]];
        ra = par[ra];
      }
      while (par[rb] !== rb) {
        par[rb] = par[par[rb]];
        rb = par[rb];
      }
      if (ra !== rb) par[rb] = ra;
      while (par[rc] !== rc) {
        par[rc] = par[par[rc]];
        rc = par[rc];
      }
      if (ra !== rc) par[rc] = ra;
    }
    for (let i = 0; i < nv; i++) {
      let r = par[i];
      if (r !== i) {
        while (par[r] !== r) r = par[r];
        par[i] = r;
      }
    }
    for (let t = 0; t < nt; t++) cnt[par[V[t << 2]]]++;
    return nt;
  }
  fill(u) {
    const V = this.V,
      NX = this.NX,
      fk = this.fk,
      fb = this.fb,
      fc = this.fc;
    let n = 0;
    for (let k = this.head[u]; k >= 0; k = NX[k]) {
      if (n === MAXF) return -1;
      const c = k & 3;
      fk[n] = k;
      fb[n] = V[c === 2 ? k - 2 : k + 1];
      fc[n] = V[c === 0 ? k + 2 : k - 1];
      n++;
    }
    return n;
  }
  classify() {
    const { nv, head, kind, l0, l1, fk, fb, fc, T, par, cnt } = this;
    const tw = new Int32Array(MAXF);
    for (let u = 0; u < nv; u++) {
      if (head[u] < 0) continue;
      kind[u] = LOCK;
      if (cnt[par[u]] < MIN_TRIS) continue;
      const n = this.fill(u);
      if (n < 2) continue;
      let bad = false,
        nopen = 0,
        nseam = 0,
        oi = -1,
        s0 = -1,
        s1 = -1;
      for (let i = 0; i < n; i++) {
        const b = fb[i];
        let t = -1;
        for (let j = 0; j < n; j++) {
          if (fc[j] === b) {
            if (t >= 0) bad = true;
            t = j;
          } else if (fb[j] === b && j !== i) bad = true;
        }
        if (bad) break;
        tw[i] = t;
        if (t < 0) {
          nopen++;
          oi = i;
          continue;
        }
        const ki = fk[i],
          kj = fk[t];
        if (T[ki] !== T[kj] || T[(ki & 3) === 2 ? ki - 2 : ki + 1] !== T[(kj & 3) === 0 ? kj + 2 : kj - 1]) {
          if (nseam === 0) s0 = b;
          else s1 = b;
          nseam++;
        }
      }
      if (bad || nopen > 1 || (nopen && nseam) || nseam === 1 || nseam > 2) continue;
      let start = 0;
      if (nopen) {
        for (let i = 0; i < n; i++) {
          let has = false;
          for (let j = 0; j < n; j++)
            if (tw[j] === i) {
              has = true;
              break;
            }
          if (!has) {
            start = i;
            break;
          }
        }
      }
      let cur = start,
        steps = 1;
      while (tw[cur] >= 0 && tw[cur] !== start && steps <= n) {
        cur = tw[cur];
        steps++;
      }
      if (steps !== n) continue;
      if (nopen) {
        kind[u] = BORDER;
        l0[u] = fc[start];
        l1[u] = fb[oi];
      } else if (nseam === 0) kind[u] = MANI;
      else {
        kind[u] = SEAM;
        l0[u] = s0;
        l1[u] = s1;
      }
    }
  }
  setup() {
    const { P, X, V, nt, nv, par, Q, kind, l0, l1, head, cbud, cnt } = this;
    for (let i = 0; i < nv; i++) {
      if (head[i] < 0 || cnt[par[i]] < MIN_TRIS) continue;
      const r = 3 * par[i],
        o = 3 * i;
      X[o] = P[o] - P[r];
      X[o + 1] = P[o + 1] - P[r + 1];
      X[o + 2] = P[o + 2] - P[r + 2];
    }
    for (let t = 0; t < nt; t++) {
      const k = t << 2,
        a = V[k],
        b = V[k + 1],
        c = V[k + 2],
        r = par[a];
      if (cnt[r] < MIN_TRIS) continue;
      const ax = X[3 * a],
        ay = X[3 * a + 1],
        az = X[3 * a + 2];
      const ux = X[3 * b] - ax,
        uy = X[3 * b + 1] - ay,
        uz = X[3 * b + 2] - az;
      const vx = X[3 * c] - ax,
        vy = X[3 * c + 1] - ay,
        vz = X[3 * c + 2] - az;
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (!(l > 0)) continue;
      const w = l * 0.5;
      cbud[r] += w;
      nx /= l;
      ny /= l;
      nz /= l;
      const d = -(nx * ax + ny * ay + nz * az);
      addQ(Q, a * 11, nx, ny, nz, d, w, w);
      addQ(Q, b * 11, nx, ny, nz, d, w, w);
      addQ(Q, c * 11, nx, ny, nz, d, w, w);
      if (kind[a] !== BORDER && kind[b] !== BORDER && kind[c] !== BORDER) continue;
      for (let e = 0; e < 3; e++) {
        const p = V[k + e],
          q = V[k + (e === 2 ? 0 : e + 1)];
        if ((kind[p] === BORDER && l1[p] === q) || (kind[q] === BORDER && l0[q] === p)) {
          const ex = X[3 * q] - X[3 * p],
            ey = X[3 * q + 1] - X[3 * p + 1],
            ez = X[3 * q + 2] - X[3 * p + 2];
          let mx = ey * nz - ez * ny,
            my = ez * nx - ex * nz,
            mz = ex * ny - ey * nx;
          const ml = Math.sqrt(mx * mx + my * my + mz * mz);
          if (!(ml > 0)) continue;
          mx /= ml;
          my /= ml;
          mz /= ml;
          const md = -(mx * X[3 * p] + my * X[3 * p + 1] + mz * X[3 * p + 2]);
          const bw = (ex * ex + ey * ey + ez * ez) * BORDER_W;
          addQ(Q, p * 11, mx, my, mz, md, bw, 0);
          addQ(Q, q * 11, mx, my, mz, md, bw, 0);
        }
      }
    }
    for (let i = 0; i < nv; i++) if (cbud[i] > 0) cbud[i] *= cnt[i] <= TINY_TRIS ? AREA_TINY : AREA;
  }
  rank(u) {
    let best = this.lim2,
      bv = -1,
      bk = Infinity;
    const Q = this.Q,
      X = this.X,
      V = this.V,
      NX = this.NX,
      o = u * 11,
      ou = 3 * u;
    const w = Q[o + 10];
    if (!(w > 0)) {
      this.bv[u] = -1;
      return;
    }
    const q0 = Q[o],
      q1 = Q[o + 1] * 2,
      q2 = Q[o + 2] * 2,
      q3 = Q[o + 3] * 2,
      q4 = Q[o + 4],
      q5 = Q[o + 5] * 2,
      q6 = Q[o + 6] * 2,
      q7 = Q[o + 7],
      q8 = Q[o + 8] * 2,
      q9 = Q[o + 9];
    const inv = 1 / w,
      lim = this.lim2,
      ban = this.ban[u],
      mani = this.kind[u] === MANI;
    const ux = X[ou],
      uy = X[ou + 1],
      uz = X[ou + 2];
    let k = mani ? this.head[u] : 0;
    while (k >= 0) {
      let v;
      if (mani) {
        v = V[(k & 3) === 2 ? k - 2 : k + 1];
        k = NX[k];
      } else {
        v = k === 0 ? this.l0[u] : this.l1[u];
        k = k === 0 ? 1 : -1;
      }
      if (v === ban || v < 0) continue;
      const ov = 3 * v,
        x = X[ov],
        y = X[ov + 1],
        z = X[ov + 2];
      let c = (x * (q0 * x + q1 * y + q2 * z + q3) + y * (q4 * y + q5 * z + q6) + z * (q7 * z + q8) + q9) * inv;
      if (c > lim) continue;
      if (c < 0) c = 0;
      const dx = x - ux,
        dy = y - uy,
        dz = z - uz;
      const key = c + 1e-6 * (dx * dx + dy * dy + dz * dz);
      if (key < bk) {
        bk = key;
        best = c;
        bv = v;
      }
    }
    this.bv[u] = bv;
    this.bc[u] = best;
  }
  cost(u, v) {
    const Q = this.Q,
      X = this.X,
      o = u * 11,
      x = X[3 * v],
      y = X[3 * v + 1],
      z = X[3 * v + 2];
    const c =
      (x * (Q[o] * x + 2 * (Q[o + 1] * y + Q[o + 2] * z + Q[o + 3])) +
        y * (Q[o + 4] * y + 2 * (Q[o + 5] * z + Q[o + 6])) +
        z * (Q[o + 7] * z + 2 * Q[o + 8]) +
        Q[o + 9]) /
      Q[o + 10];
    return c > 0 ? c : 0;
  }
  validate(u, v, n) {
    const X = this.X,
      V = this.V,
      T = this.T,
      NX = this.NX,
      fk = this.fk,
      fb = this.fb,
      fc = this.fc;
    const isB = this.kind[u] === BORDER;
    let au0 = -1,
      av0 = -1,
      au1 = -1,
      av1 = -1,
      shared = 0;
    for (let i = 0; i < n; i++) {
      const b = fb[i] === v;
      if (!b && fc[i] !== v) continue;
      shared++;
      const k = fk[i],
        c = k & 3,
        ou = T[k];
      const ov = b ? T[c === 2 ? k - 2 : k + 1] : T[c === 0 ? k + 2 : k - 1];
      if (au0 < 0) {
        au0 = ou;
        av0 = ov;
      } else if (ou !== au0) {
        if (ov === av0) return false;
        au1 = ou;
        av1 = ov;
      } else if (ov !== av0) return false;
    }
    if (shared !== (isB ? 1 : 2)) return false;
    if (!this.attrOk(au0, av0) || (au1 >= 0 && !this.attrOk(au1, av1))) return false;
    const ou = 3 * u,
      ux = X[ou],
      uy = X[ou + 1],
      uz = X[ou + 2];
    const dx = X[3 * v] - ux,
      dy = X[3 * v + 1] - uy,
      dz = X[3 * v + 2] - uz;
    let aOld = 0,
      aNew = 0;
    for (let i = 0; i < n; i++) {
      const b = fb[i],
        c = fc[i],
        ob = 3 * b,
        oc = 3 * c;
      const bx = X[ob] - ux,
        by = X[ob + 1] - uy,
        bz = X[ob + 2] - uz;
      const cx = X[oc] - ux,
        cy = X[oc + 1] - uy,
        cz = X[oc + 2] - uz;
      const mx = by * cz - bz * cy,
        my = bz * cx - bx * cz,
        mz = bx * cy - by * cx;
      const m2 = mx * mx + my * my + mz * mz;
      aOld += Math.sqrt(m2);
      if (b === v || c === v) continue;
      const t0 = T[fk[i]];
      if (t0 !== au0 && t0 !== au1) return false;
      const qx = bx - dx,
        qy = by - dy,
        qz = bz - dz,
        rx = cx - dx,
        ry = cy - dy,
        rz = cz - dz;
      const nx = qy * rz - qz * ry,
        ny = qz * rx - qx * rz,
        nz = qx * ry - qy * rx;
      const n2 = nx * nx + ny * ny + nz * nz;
      if (!(n2 > 0)) return false;
      const dt = mx * nx + my * ny + mz * nz;
      if (m2 > 0 && (dt <= 0 || dt * dt < FLIP2 * m2 * n2)) return false;
      aNew += Math.sqrt(n2);
    }
    if (this.hard && aNew > 0) {
      let near = Infinity;
      for (let i = 0; i < n; i++) {
        const b = fb[i],
          c = fc[i];
        if (b === v || c === v) continue;
        const ob = 3 * b,
          oc = 3 * c;
        const ax = dx,
          ay = dy,
          az = dz,
          ux1 = X[ob] - ux - ax,
          uy1 = X[ob + 1] - uy - ay,
          uz1 = X[ob + 2] - uz - az,
          vx1 = X[oc] - ux - ax,
          vy1 = X[oc + 1] - uy - ay,
          vz1 = X[oc + 2] - uz - az;
        const nx = uy1 * vz1 - uz1 * vy1,
          ny = uz1 * vx1 - ux1 * vz1,
          nz = ux1 * vy1 - uy1 * vx1,
          nn = nx * nx + ny * ny + nz * nz;
        if (!(nn > 0)) continue;
        const pd = ax * nx + ay * ny + az * nz,
          dd = (pd * pd) / nn;
        if (dd < near) near = dd;
      }
      near = Math.max(near, this.acc[u]);
      if (near > this.lim * 1.7) return false;
      this.gn = near;
    }
    if (Math.abs(aNew - aOld) > AREA_LOCAL * aOld) return false;
    const del = 0.5 * (aNew - aOld),
      r = this.par[u],
      cd = this.cdel[r],
      nd = Math.abs(cd + del);
    if (nd > this.cbud[r] && nd > Math.abs(cd)) return false;
    const mark = this.mark,
      st = ++this.stamp;
    for (let i = 0; i < n; i++) {
      mark[fb[i]] = st;
      mark[fc[i]] = st;
    }
    let common = 0,
      dv = 0;
    for (let k = this.head[v]; k >= 0; k = NX[k]) {
      dv++;
      const c0 = k & 3,
        b = V[c0 === 2 ? k - 2 : k + 1],
        c = V[c0 === 0 ? k + 2 : k - 1];
      if (mark[b] === st && b !== u) {
        common++;
        mark[b] = 0;
      }
      if (mark[c] === st && c !== u) {
        common++;
        mark[c] = 0;
      }
    }
    if (common !== shared || dv + n - 2 * shared > MAXF - 8) return false;
    this.R[0] = del;
    this.w0 = au0;
    this.w1 = av0;
    this.w2 = au1;
    this.w3 = av1;
    return true;
  }
  attrOk(a, b) {
    const N = this.N,
      W = this.W;
    if (N !== null) {
      const i = 3 * a,
        j = 3 * b;
      const d = N[i] * N[j] + N[i + 1] * N[j + 1] + N[i + 2] * N[j + 2];
      if (d < (this.hard ? NRM_HARD : NRM_MIN) && (N[i] !== 0 || N[i + 1] !== 0 || N[i + 2] !== 0)) return false;
    }
    if (this.hard) {
      const i = 4 * a,
        j = 4 * b,
        C = this.C,
        E = this.E,
        S = this.S,
        k = this.tol;
      if (
        C &&
        (Math.abs(C[i] - C[j]) > k * (0.1 + C[i]) ||
          Math.abs(C[i + 1] - C[j + 1]) > k * (0.1 + C[i + 1]) ||
          Math.abs(C[i + 2] - C[j + 2]) > k * (0.1 + C[i + 2]) ||
          Math.abs(C[i + 3] - C[j + 3]) > k * 0.6)
      )
        return false;
      if (E) {
        if (
          E[i + 3] !== E[j + 3] ||
          Math.abs(E[i] - E[j]) > k ||
          Math.abs(E[i + 1] - E[j + 1]) > k ||
          Math.abs(E[i + 2] - E[j + 2]) > k
        )
          return false;
        if ((E[i] > 1 || E[j] > 1) && Math.floor(E[i] + 0.001) !== Math.floor(E[j] + 0.001)) return false;
      }
      if (S && (Math.abs(S[i + 1] - S[j + 1]) > k || Math.abs(S[i + 3] - S[j + 3]) > k * 0.6)) return false;
    }
    if (W !== null) {
      const i = 4 * a,
        j = 4 * b;
      if (Math.abs(W[i + 1] - W[j + 1]) > 0.01 || Math.abs(W[i + 3] - W[j + 3]) > 0.1) return false;
    }
    return true;
  }
  unlink(v, k) {
    const NX = this.NX;
    let c = this.head[v];
    if (c === k) {
      this.head[v] = NX[k];
      return;
    }
    while (NX[c] !== k) c = NX[c];
    NX[c] = NX[k];
  }
  apply(u, v, n) {
    const V = this.V,
      T = this.T,
      NX = this.NX,
      fk = this.fk,
      fb = this.fb,
      fc = this.fc,
      head = this.head,
      l0 = this.l0,
      l1 = this.l1;
    const other = this.kind[u] === MANI ? -1 : l0[u] === v ? l1[u] : l0[u];
    head[u] = -1;
    this.kind[u] = DEAD;
    this.bv[u] = -1;
    for (let i = 0; i < n; i++) {
      const k = fk[i],
        b = fb[i],
        c = fc[i];
      if (b === v || c === v) {
        const m = k & 3;
        this.unlink(b, m === 2 ? k - 2 : k + 1);
        this.unlink(c, m === 0 ? k + 2 : k - 1);
        T[(k & ~3) + 3] = 0;
        this.live--;
      } else {
        V[k] = v;
        T[k] = T[k] === this.w0 ? this.w1 : this.w3;
        NX[k] = head[v];
        head[v] = k;
      }
    }
    if (other >= 0) {
      if (l0[other] === u) l0[other] = v;
      else if (l1[other] === u) l1[other] = v;
      if (l0[v] === u) l0[v] = other;
      else if (l1[v] === u) l1[v] = other;
    }
    if (this.hard && this.gn > this.acc[v]) this.acc[v] = this.gn;
    this.cdel[this.par[u]] += this.R[0];
    const Q = this.Q,
      o = u * 11,
      p = v * 11;
    for (let j = 0; j < 11; j++) Q[p + j] += Q[o + j];
    const c = this.bc[u];
    if (c > this.cmax) this.cmax = c;
  }
  push(u) {
    if (this.bv[u] < 0) {
      this.inB[u] = -1;
      return 1 << 20;
    }
    const th = this.th2,
      c = this.bc[u];
    let lo = 0,
      hi = th.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (th[m] < c) lo = m + 1;
      else hi = m;
    }
    if (this.qn === this.qU.length) {
      const a = new Int32Array(this.qn * 2);
      a.set(this.qU);
      this.qU = a;
      const b = new Int32Array(this.qn * 2);
      b.set(this.qN);
      this.qN = b;
    }
    const q = this.qn++;
    this.qU[q] = u;
    this.qN[q] = this.bh[lo];
    this.bh[lo] = q;
    this.inB[u] = lo;
    return lo;
  }
  tryCollapse(u, lim) {
    this.lim = lim * QSCALE * QSCALE;
    this.gn = 0;
    const n = this.fill(u);
    if (n < 0) return -1;
    const first = this.bv[u];
    if (this.validate(u, first, n)) return n;
    this.ban[u] = first;
    const mani = this.kind[u] === MANI,
      nc = mani ? n : 2;
    let bc = lim,
      alt = -1;
    for (let i = 0; i < nc; i++) {
      const w = mani ? this.fb[i] : i ? this.l1[u] : this.l0[u];
      if (w === first) continue;
      const c = this.cost(u, w);
      if (c <= bc) {
        bc = c;
        alt = w;
      }
    }
    if (alt >= 0) {
      this.bv[u] = alt;
      this.bc[u] = bc;
      if (this.validate(u, alt, n)) return n;
    }
    return -1;
  }
  refresh(w) {
    this.ban[w] = -1;
    this.inB[w] = -1;
    this.rank(w);
    return this.push(w);
  }
  sweep(E) {
    if (this.hard) {
      const s = Math.min(1, Math.sqrt(E / 0.012));
      this.tol = 0.12 + 0.3 * s;
      if (this.swept) for (let u = 0; u < this.nv; u++) if (this.kind[u] < LOCK && this.bv[u] < 0) this.refresh(u);
      this.swept = true;
    }
    const th = this.th,
      kind = this.kind,
      bv = this.bv,
      inB = this.inB,
      mark = this.mark,
      nbr = this.nbr,
      fb = this.fb,
      fc = this.fc,
      ban = this.ban;
    let b = 0;
    while (b < th.length && th[b] <= E) {
      const q = this.bh[b];
      if (q < 0) {
        b++;
        continue;
      }
      this.bh[b] = this.qN[q];
      const u = this.qU[q];
      if (inB[u] !== b || kind[u] >= LOCK) continue;
      inB[u] = -1;
      const lim = this.th2[b];
      const n = this.tryCollapse(u, lim);
      if (n < 0) {
        this.rank(u);
        if (bv[u] >= 0 && this.bc[u] > lim) this.push(u);
        else bv[u] = -1;
        continue;
      }
      const v = bv[u];
      this.apply(u, v, n);
      let nn = 0;
      const st = ++this.stamp;
      mark[v] = st;
      for (let i = 0; i < n; i++) {
        const x = fb[i],
          y = fc[i];
        if (mark[x] !== st) {
          mark[x] = st;
          nbr[nn++] = x;
        }
        if (mark[y] !== st) {
          mark[y] = st;
          nbr[nn++] = y;
        }
      }
      let low = b,
        r;
      if (kind[v] < LOCK) {
        r = this.refresh(v);
        if (r < low) low = r;
      }
      for (let i = 0; i < nn; i++) {
        const w = nbr[i];
        if (kind[w] >= LOCK) continue;
        if (bv[w] === u || bv[w] === v || ban[w] >= 0) {
          r = this.refresh(w);
          if (r < low) low = r;
        }
      }
      b = low;
    }
  }
  snapshot() {
    const o = new Uint32Array(this.live * 3),
      T = this.T;
    let w = 0;
    for (let k = 0, e = this.nt * 4; k < e; k += 4)
      if (T[k + 3]) {
        o[w++] = T[k];
        o[w++] = T[k + 1];
        o[w++] = T[k + 2];
      }
    return o;
  }
}

function addQ(Q, o, a, b, c, d, w, wn) {
  const wa = w * a,
    wb = w * b,
    wc = w * c;
  Q[o] += wa * a;
  Q[o + 1] += wa * b;
  Q[o + 2] += wa * c;
  Q[o + 3] += wa * d;
  Q[o + 4] += wb * b;
  Q[o + 5] += wb * c;
  Q[o + 6] += wb * d;
  Q[o + 7] += wc * c;
  Q[o + 8] += wc * d;
  Q[o + 9] += w * d * d;
  Q[o + 10] += wn;
}
