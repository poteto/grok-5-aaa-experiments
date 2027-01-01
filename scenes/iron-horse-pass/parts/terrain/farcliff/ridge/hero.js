import { clamp, sat, mix, sstep, rand, blur, coarseField } from '../../range/rutil.js';
import { forFrame } from './geology.js';
import { tiles, tb } from './tiles.js';
const F32 = (n) => new Float32Array(n);
export function sculptHero(C, sunDir, O = {}) {
  const { nu, nv, NN, cell, cu, cv, cc, K } = C,
    S = C.S,
    Q = S.hero;
  let R = rand(S.seed || 1);
  const T = tiles(),
    reseed = (n) => {
      R = rand((S.seed || 1) * 31 + n);
    };
  const rr = (a, b) => a + (b - a) * R();
  const ox = (R() * 256) | 0,
    oy = (R() * 256) | 0;
  const nA = (u, v, w) => tb(T.a, (u / w) * 64 + ox, (v / w) * 64 + oy);
  const nB = (u, v, w) => tb(T.b, (u / w) * 16 + ox, (v / w) * 16 + oy);
  const W = nu * cell,
    Hh = nv * cell;
  const geo = forFrame(C.F, 100 - S.tilt, S.turn);
  const lean = Q.lean ?? geo.lean,
    cross = geo.cross;
  const bare = F32(C.CN);
  for (let k = 0; k < C.CN; k++) bare[k] = sat(K.rock[k] + K.scree[k] * 0.7) * K.zone[k];
  const nyS = C.cblur(K.ny, 12);
  const foot = F32(cu).fill(-1),
    top = F32(cu).fill(-1);
  for (let c = 0; c < cu; c++) {
    let best = 0,
      b0 = -1,
      b1 = -1,
      r0 = -1,
      gap = 0,
      sum = 0;
    for (let r = 0; r <= cv; r++) {
      const on = r < cv && K.rock[r * cu + c] * K.zone[r * cu + c] > 0.4 && nyS[r * cu + c] < (S.nyMax ?? 0.72);
      if (on) {
        if (r0 < 0) {
          r0 = r;
          sum = 0;
        }
        gap = 0;
        sum++;
      } else if (r0 >= 0 && (++gap > 3 || r === cv)) {
        if (sum > best) {
          best = sum;
          b0 = r0;
          b1 = r - gap;
        }
        r0 = -1;
      }
    }
    if (best > 1) {
      foot[c] = b0 * cc;
      top[c] = b1 * cc;
    }
  }
  const fillc = (A) => {
    let last = -1;
    for (let c = 0; c < cu; c++)
      if (A[c] >= 0) {
        if (last < 0) A.fill(A[c], 0, c);
        else for (let q = last + 1; q < c; q++) A[q] = mix(A[last], A[c], (q - last) / (c - last));
        last = c;
      }
    if (last < 0) A.fill(Hh / 2);
    else A.fill(A[last], last);
    return blur(A, cu, 1, Math.max(1, Math.round(20 / cc)), 2);
  };
  const FT = fillc(foot),
    TP = fillc(top);
  const colAt = (A, u) => {
    const f = clamp(u / cc, 0, cu - 1.001),
      c = f | 0;
    return A[c] + (A[c + 1] - A[c]) * (f - c);
  };
  const footAt = (u) => colAt(FT, u),
    topAt = (u) => colAt(TP, u),
    vq = (u, q) => mix(footAt(u), topAt(u), q);
  const each = (u0, v0, u1, v1, f) => {
    const i0 = Math.max(0, Math.floor(u0 / cell)),
      i1 = Math.min(nu - 1, Math.ceil(u1 / cell)),
      j0 = Math.max(0, Math.floor(v0 / cell)),
      j1 = Math.min(nv - 1, Math.ceil(v1 / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * nu + i, i * cell, j * cell);
  };
  const kAt = (u, v) => clamp(Math.round(v / cell), 0, nv - 1) * nu + clamp(Math.round(u / cell), 0, nu - 1);
  const onRock = (u, v) => C.at(bare, u / cell, v / cell);
  let rockA = 0;
  for (let k = 0; k < C.CN; k++) rockA += bare[k] * cc * cc;
  rockA /= 1e4;
  const D = F32(NN).fill(Q.base ?? -6),
    ID = new Int32Array(NN).fill(-1),
    tone = F32(NN),
    warm = F32(NN),
    fresh = F32(NN),
    age = F32(NN).fill(0.8),
    dmg = F32(NN),
    gap = F32(NN),
    env = F32(NN).fill(1),
    ledge = F32(NN),
    gul = F32(NN),
    scarM = F32(NN),
    line = F32(NN),
    edge = F32(NN).fill(1e3),
    brnd = F32(NN),
    facet = new Int16Array(NN);
  const bodies = [];
  const pl = (A, v) => {
    if (v <= A[0][0]) return A[0][1];
    for (let i = 1; i < A.length; i++)
      if (v <= A[i][0]) {
        const a = A[i - 1],
          b = A[i];
        return a[1] + ((b[1] - a[1]) * (v - a[0])) / Math.max(1e-3, b[0] - a[0]);
      }
    return A[A.length - 1][1];
  };
  const edgeLine = (v0, v1, x0, amp, run = 50) => {
    const A = [];
    let v = v0,
      x = x0;
    A.push([v, x]);
    while (v < v1) {
      const r = R();
      if (r < 0.6) {
        v += run * rr(0.6, 1.6);
        x = clamp(x + rr(-0.35, 0.35) * amp, x0 - amp, x0 + amp);
      } else {
        const dx = (x > x0 ? -1 : 1) * rr(0.4, 1) * amp * (R() < 0.8 ? 1 : -0.6);
        v += Math.abs(dx) * rr(0.7, 1.8) + 2;
        x = clamp(x + dx, x0 - amp * 1.2, x0 + amp * 1.2);
      }
      A.push([v, x]);
    }
    return A;
  };
  const tab = (A, a, b, st = 1) => {
    const n = Math.ceil((b - a) / st) + 2,
      o = F32(n);
    for (let i = 0; i < n; i++) o[i] = pl(A, a + i * st);
    return (x) => {
      const f = clamp((x - a) / st, 0, n - 1.001),
        i = f | 0;
      return o[i] + (o[i + 1] - o[i]) * (f - i);
    };
  };
  const slab = (b) => {
    const id = bodies.length;
    bodies.push(b);
    const ln = b.ln ?? lean,
      h = b.v1 - b.v0,
      vm = (b.v0 + b.v1) / 2,
      hw = b.w / 2,
      irr = b.irr ?? 1,
      hh = h / 2;
    b.r = R();
    b.ln = ln;
    b.vm = vm;
    b.hw = hw;
    const run = b.run ?? clamp(h * 0.25, 14, 70),
      amp = hw * (b.amp ?? 0.25) * irr;
    const mk = (E) => (E ? E.map(([t, x]) => [(t - 0.5) * h, x * hw]) : edgeLine(-hh - hw, hh + hw, 0, amp, run));
    const L = tab(mk(b.L), -hh - hw, hh + hw),
      Rt = tab(mk(b.R), -hh - hw, hh + hw);
    const t0 = b.t0 ?? 1.05,
      t1 = b.t1 ?? 0.85;
    const topS = b.top ?? rr(-0.3, 0.3),
      topX = (b.tx ?? rr(-0.5, 0.5)) * hw,
      tdl = b.tdl ?? rr(0.2, 0.7),
      tdr = b.tdr ?? rr(0.15, 0.6);
    const botS = b.bot ?? rr(-0.5, 0.5);
    const jagT = tab(
      edgeLine(-hw * 2.5, hw * 2.5, 0, Math.min(8, hw * 0.15) * (b.jag ?? 1) * irr, Math.max(6, hw * 0.35)),
      -hw * 2.5,
      hw * 2.5,
    );
    const P = [];
    const fs = b.fs ?? -0.07,
      fv = b.fv ?? 0;
    P.push(0, 0, b.d, fs, fv);
    const zf = (x, y) => b.d + fs * x + fv * y;
    const shx = -hw + 2 * hw * (b.sh ?? 0.3),
      shl = (b.shl ?? 0.5) * (O.shl ?? 1);
    const Ar = tab(
      b.A
        ? b.A.map(([t, x]) => [(t - 0.5) * h, x * hw])
        : edgeLine(-hh - hw, hh + hw, 0, hw * (b.aamp ?? 0.15), run * 1.8),
      -hh - hw,
      hh + hw,
    );
    const Sh = tab(
      b.S ? b.S.map(([t, x]) => [(t - 0.5) * h, x]) : edgeLine(-hh - hw, hh + hw, 1, 0.45, run * 1.2),
      -hh - hw,
      hh + hw,
    );
    if (b.lt) {
      const lx = hw - 2 * hw * b.lt;
      P.push(lx, 0, zf(lx, 0), -(b.ltl ?? 0.45), b.lty ?? rr(-0.08, 0.08));
    }
    for (const f of b.f || []) {
      const x = f[0] * hw,
        y = f[1] * hh;
      P.push(x, y, zf(x, y) + (f[4] || 0), fs + f[2], fv + f[3]);
    }
    for (let n = 0; n < (b.nf ?? 2); n++) {
      const sx = R() < 0.5 ? -1 : 1,
        x = sx * hw * rr(0.3, 0.8),
        y = hh * rr(-0.7, 0.8),
        s = rr(0.12, 0.3),
        a = rr(-0.9, 0.9);
      P.push(x, y, zf(x, y), fs - sx * s * Math.cos(a), fv - s * Math.sin(a));
    }
    const A = Float64Array.from(P),
      np = A.length;
    const cr = b.cr ?? Math.min(14, hw * 0.4),
      crl = b.crl ?? 0.45,
      wallS = b.wall ?? 2.2,
      btl = b.btl ?? 2.5,
      wl = b.wl ?? wallS;
    const ext = hw * 1.8 + Math.abs(ln) * hh + 10;
    const i0 = Math.max(0, Math.floor((b.u - ext) / cell)),
      i1 = Math.min(nu - 1, Math.ceil((b.u + ext) / cell));
    const j0 = Math.max(0, Math.floor((b.v0 - hw) / cell)),
      j1 = Math.min(nv - 1, Math.ceil((b.v1 + hw * 0.6) / cell));
    const mg = 8;
    for (let j = j0; j <= j1; j++) {
      const y = j * cell - vm,
        t = sat((y + hh) / h),
        c = b.u + ln * y,
        w = hw * (t0 + (t1 - t0) * t);
      const xl = -w + L(y),
        xr = w + Rt(y),
        xa = -w + 2 * w * (b.sh ?? 0.3) + Ar(y),
        sl = shl * Sh(y),
        ch = hw * 0.12 * (2 - Sh(y)),
        za = b.d + fs * xa + fv * y;
      const ia = Math.max(i0, Math.floor((c + xl - mg) / cell)),
        ib = Math.min(i1, Math.ceil((c + xr + mg) / cell));
      for (let i = ia; i <= ib; i++) {
        const x = i * cell - c,
          k = j * nu + i,
          cur = D[k];
        const dx = x - topX,
          yt = hh + topS * x - (dx < 0 ? -dx * tdl : dx * tdr) + jagT(x),
          yb = -hh + botS * x,
          et = yt - y;
        let z = 1e9,
          f = 0;
        for (let q = 0; q < np; q += 5) {
          const e = A[q + 2] + A[q + 3] * (x - A[q]) + A[q + 4] * (y - A[q + 1]);
          if (e < z) {
            z = e;
            f = q;
          }
        }
        if (x < xa) {
          const q = xa - x,
            e = za - (q < ch ? q * sl * 0.45 : ch * sl * 0.45 + (q - ch) * sl);
          if (e < z) {
            z = e;
            f = 90;
          }
        }
        if (et < cr) z -= (cr - et) * crl;
        const ol = xl - x,
          orr = x - xr,
          ob = yb - y;
        if (ol > 0) z -= ol * wl;
        if (orr > 0) z -= orr * wallS;
        if (ob > 0) z -= ob * btl;
        if (et < 0) z += et * 2;
        if (z > cur) {
          D[k] = z;
          ID[k] = id;
          facet[k] = f / 5;
        }
      }
    }
    return b;
  };
  const base = Q.base ?? -4;
  const gul0 = (Q.gullies || []).map((g) => ({ ...g, X: tab(g.path, g.path[0][0], g.path[g.path.length - 1][0]) }));
  const bn = coarseField(
    nu,
    nv,
    Math.max(1, Math.round(8 / cell)),
    (i, j) => 3 * nA(i * cell * 1.5, j * cell * 0.5, 120),
  );
  for (let j = 0; j < nv; j++) {
    const v = j * cell;
    const gx = gul0.map((g) => g.X(v));
    for (let i = 0; i < nu; i++) {
      const u = i * cell;
      let d = base + bn[j * nu + i];
      for (let n = 0; n < gul0.length; n++) {
        const g = gul0[n],
          x = Math.abs(u - gx[n]) / (g.w * 3);
        if (x < 1) d -= (g.d ?? 6) * 0.6 * (1 - x);
      }
      D[j * nu + i] = d;
    }
  }
  for (const b of Q.back || []) slab({ back: 1, nf: 3, sh: 0.35, shl: 0.35, fs: -0.1, ...b });
  for (const b of Q.slabs) slab({ ...b });
  const nMain = bodies.length;
  {
    const fill = C.up(C.cblur(C.down(D), 16)),
      dp = O.hgap ?? 7;
    for (let k = 0; k < NN; k++) {
      const lo = fill[k] - dp;
      if (D[k] < lo) D[k] = lo + (D[k] - lo) * 0.25;
    }
  }
  for (let k = 0; k < NN; k++) {
    const b = bodies[ID[k]];
    if (!b) {
      age[k] = 0.85;
      tone[k] = -0.3;
      continue;
    }
    age[k] = b.age ?? 0.75;
    tone[k] = b.tone ?? 0;
    warm[k] = b.warm ?? 0;
    brnd[k] = b.r * 2 - 1;
    dmg[k] = b.dmg ?? 0;
  }
  const cuts = [],
    gref = C.up(C.cblur(C.down(D), 8));
  for (const g of gul0) {
    const v0 = g.path[0][0],
      v1 = g.path[g.path.length - 1][0];
    const Wd = tab(edgeLine(v0, v1, 1, 0.45, 40), v0, v1),
      Dp = tab(edgeLine(v0, v1, 1, 0.4, 50), v0, v1);
    const jg = tab(edgeLine(v0, v1, 0, g.w * 0.4, 22), v0, v1);
    for (let j = Math.max(0, (v0 / cell) | 0); j < Math.min(nv, v1 / cell); j++) {
      const v = j * cell,
        t = (v - v0) / (v1 - v0),
        e = sstep(0, g.e0 ?? 0.12, t) * sstep(1, 1 - (g.e1 ?? 0.12), t);
      if (e <= 0) continue;
      const xc = g.X(v) + jg(v),
        w = g.w * Wd(v),
        dw = (g.dw ?? g.w * 1.3) * clamp(0.5 + 0.5 * Wd(v) + 0.7 * nA(v, g.w * 37, 70), 0.25, 2),
        dep = (g.d ?? 6) * Dp(v) * e;
      const fl = gref[kAt(xc, v)] - dep,
        ext = Math.max(w * 2.5, dw * 1.3);
      for (let i = Math.max(0, ((xc - ext) / cell) | 0); i <= Math.min(nu - 1, (xc + ext) / cell); i++) {
        const k = j * nu + i,
          x = i * cell - xc,
          ax = Math.abs(x);
        const sl = x < 0 ? (g.sl ?? 0.9) : (g.sr ?? 1.2);
        const z = fl + (Math.max(0, ax - w * (g.flat ?? 0.2)) * sl * dep) / w + (1 - e) * 10;
        if (z < D[k]) D[k] = Math.max(z, D[k] - dep * 1.2);
        const q = sat(1 - ax / w) * e;
        if (g.kind !== 'cleft') gul[k] = Math.max(gul[k], q);
        gap[k] = Math.max(gap[k], q * (g.kind === 'cleft' ? 0.6 : 0.15));
        const dm = (g.dmg ?? 0.8) * sstep(dw * 1.2, dw * 0.6, ax) * e;
        if (dm > dmg[k]) dmg[k] = dm;
      }
    }
    const um = g.X((v0 + v1) / 2);
    cuts.push({ u: um, kind: g.kind || 'gully', width: g.w, talus: g.talus ?? 0, spill: g.spill, X: g.X });
  }
  const cutAt = (c, v) => c.X(v);
  for (const r of Q.recess || []) {
    for (let j = 0; j < nv; j++) {
      const v = j * cell,
        uc = r.u + (r.lean || 0) * (v - 220),
        q = (v - r.v0) / (r.v1 - r.v0),
        e = sstep(-0.2, 0.1, q) * (1 - sstep(0.95, 1.4, q));
      if (e <= 0) continue;
      const hw = r.w * mix(1.15, 0.8, sat(q));
      for (let i = Math.max(0, ((uc - hw) / cell) | 0); i < Math.min(nu, (uc + hw) / cell); i++) {
        const k = j * nu + i,
          ax = Math.abs(i * cell - uc) / hw;
        D[k] -= r.d * (ax < r.flat ? 1 : 1 - (ax - r.flat) / (1 - r.flat)) * e;
      }
    }
  }
  const cors = [];
  for (const z of Q.zones || []) {
    const [u, v, w, h, s] = z;
    cors.push({ u, q0: 0, q1: 1 });
    each(u - w * 1.5 - h * 0.4, v - h * 1.3, u + w * 1.5 + h * 0.4, v + h * 1.3, (k, U, V) => {
      const r = Math.hypot((U - u - lean * (V - v)) / w, (V - v) / h) + 0.25 * nA(U, V, 40);
      const e = s * sstep(1.1, 0.6, r);
      if (e > dmg[k]) dmg[k] = e;
    });
  }
  for (let i = 0; i < nu; i++) {
    const u = i * cell,
      f0 = footAt(u),
      t0 = topAt(u);
    for (let j = 0; j < nv; j++) {
      const v = j * cell,
        k = j * nu + i,
        e = sstep(f0 - 90, f0 - 10, v) * (1 - 0.8 * sstep(t0 + 10, t0 + 110, v));
      env[k] = e;
      D[k] *= e * (O.hrel ?? 1);
    }
  }
  const M0 = D.slice();
  const steps = (A, thr) => {
    const o = new Uint8Array(NN);
    for (let j = 1; j < nv - 1; j++)
      for (let i = 1; i < nu - 1; i++) {
        const k = j * nu + i;
        if (Math.abs(A[k + 1] - A[k - 1]) + Math.abs(A[k + nu] - A[k - nu]) > thr * cell * 2) o[k] = 1;
      }
    return o;
  };
  const dist = (m) => {
    const o = F32(NN);
    for (let k = 0; k < NN; k++) o[k] = m[k] ? 0 : 1e3;
    for (let j = 1; j < nv; j++)
      for (let i = 1; i < nu - 1; i++) {
        const k = j * nu + i;
        o[k] = Math.min(
          o[k],
          o[k - 1] + cell,
          o[k - nu] + cell,
          o[k - nu - 1] + cell * 1.41,
          o[k - nu + 1] + cell * 1.41,
        );
      }
    for (let j = nv - 2; j >= 0; j--)
      for (let i = nu - 2; i > 0; i--) {
        const k = j * nu + i;
        o[k] = Math.min(
          o[k],
          o[k + 1] - 0 + cell,
          o[k + nu] + cell,
          o[k + nu + 1] + cell * 1.41,
          o[k + nu - 1] + cell * 1.41,
        );
      }
    return o;
  };
  const traces = [],
    ledges = [],
    share = geo.traces.map(() => 0);
  let ncarve = 0,
    nchip = 0,
    nfine = 0,
    nface = nMain;
  const sets = geo.traces.map((s, i) => ({ ...s, i, a: s.kind === 0 ? Math.atan2(1, lean) : s.a }));
  const ref = D.slice();
  const carve = (u, v, w, h, dep, o = {}) => {
    const k0 = kAt(u, v),
      d0 = (o.ref || ref)[k0];
    const ln = (o.ln ?? lean) + rr(-0.1, 0.1),
      ts = cross + rr(-0.35, 0.35);
    const P = [];
    const tu = o.tu ?? rr(-0.2, 0.2),
      tv = o.tv ?? rr(-0.12, 0.12);
    P.push(tu, tv, d0 - dep);
    const wl = (nx, ny, r, s) => {
      const l = Math.hypot(nx, ny);
      nx /= l;
      ny /= l;
      const zb = d0 - dep + (tu * nx + tv * ny) * r;
      P.push(nx * s, ny * s, zb - s * r);
    };
    const sg = o.sg ?? (R() < 0.5 ? 1 : -1),
      hard = o.hard ?? 2.2,
      soft = dep / Math.max(2, w * (o.soft ?? 0.9));
    wl(sg, -ln * sg, w, hard * rr(0.7, 1.3));
    wl(-sg, ln * sg, w * rr(0.7, 1.1), R() < (o.both ?? 0.4) ? hard * rr(0.6, 1.2) : soft);
    wl(-ts + rr(-0.3, 0.3), 1, h, R() < (o.roof ?? 0.75) ? hard * rr(0.6, 1.2) : dep / (h * 0.6));
    wl(ts + rr(-0.4, 0.4), -1, h * rr(0.6, 1), R() < (o.sill ?? 0.3) ? rr(0.8, 1.6) : dep / (h * 0.7));
    for (let n = 0; n < 2; n++) {
      const an = rr(0, 6.283),
        nx = Math.cos(an),
        ny = Math.sin(an);
      wl(nx, ny, (1 / Math.hypot(nx / w, ny / h)) * rr(0.75, 1.05), rr(0.5, 2.2));
    }
    const A = Float64Array.from(P),
      np = A.length,
      ex = w * 1.8 + Math.abs(ln) * h + dep * 2,
      ey = h * 1.6 + w;
    const lim = dep * (o.lim ?? 1.6),
      ag = o.age,
      tn = o.tone ?? rr(-0.4, 0.4),
      r0 = R() * 2 - 1,
      only = o.only;
    ncarve++;
    nface++;
    const i0 = Math.max(0, Math.floor((u - ex) / cell)),
      i1 = Math.min(nu - 1, Math.ceil((u + ex) / cell)),
      j0 = Math.max(0, Math.floor((v - ey) / cell)),
      j1 = Math.min(nv - 1, Math.ceil((v + ey) / cell));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = i * cell - u,
          y = j * cell - v,
          k = j * nu + i,
          cur = D[k];
        let d = -1e9;
        for (let q = 0; q < np; q += 3) {
          const e = A[q] * x + A[q + 1] * y + A[q + 2];
          if (e > d) {
            d = e;
            if (d >= cur) break;
          }
        }
        if (d >= cur) continue;
        if (only != null && ID[k] !== only) continue;
        const c = Math.min(cur - d, lim);
        D[k] = cur - c;
        const m = sat(c / (dep * 0.5));
        if (m > 0.5) {
          brnd[k] = r0;
          if (ag != null) age[k] = mix(age[k], ag, m);
          tone[k] += (tn - tone[k]) * 0.35 * m;
          if (o.scar) {
            scarM[k] = 1;
            fresh[k] = 1 - ag;
            dmg[k] = 0.1;
            ledge[k] = 0;
          }
        }
      }
    if (o.sill > 0.5 || o.ledge) ledges.push({ u: u - ln * h * 0.8, v: v - h * 0.8, d: dep });
  };
  reseed(2);
  for (const c of Q.carves || []) carve(c[0], c[1], c[2], c[3], c[4], c[5] || {});
  for (const b of bodies) {
    if (b.back && !b.nc) continue;
    const n = b.nc ?? Math.round((b.v1 - b.v0) / 70);
    for (let i = 0; i < n; i++) {
      const v = mix(b.v0, b.v1, rr(0.15, 0.9)),
        sd = R() < 0.55 ? 1 : -1,
        u = b.u + b.ln * (v - b.vm) + sd * b.hw * rr(0.75, 1.0);
      const w = b.hw * rr(0.2, 0.4),
        h = w * rr(1.5, 3);
      carve(u, v, w, h, rr(2, 4.5), { sg: -sd, both: 0.1, age: (b.age ?? 0.75) - rr(0, 0.2), ref: M0, lim: 2 });
    }
  }
  ref.set(D);
  reseed(3);
  const scars = [];
  for (const s of Q.scars || []) {
    const ln = s.ln ?? lean,
      hw = s.w / 2,
      h = s.h,
      dep = s.dep ?? 3;
    const O0 = s.poly || [
      [-0.4, 0],
      [-0.55, 0.18],
      [-0.45, 0.3],
      [-0.85, 0.38],
      [-0.8, 0.55],
      [-1.0, 0.62],
      [-0.75, 0.78],
      [-0.5, 0.8],
      [-0.45, 0.93],
      [-0.15, 1.04],
      [0.1, 0.95],
      [0.15, 0.84],
      [0.55, 0.8],
      [0.6, 0.66],
      [0.9, 0.58],
      [0.85, 0.42],
      [0.55, 0.36],
      [0.62, 0.16],
      [0.4, -0.03],
    ];
    const P0 = O0.map(([x, y]) => [s.u + x * (s.flip ? -1 : 1) * hw + ln * y * h, s.v + y * h]),
      poly = [];
    for (let i = 0; i < P0.length; i++) {
      const [ax, ay] = P0[i],
        [bx, by] = P0[(i + 1) % P0.length],
        l = Math.hypot(bx - ax, by - ay),
        m = Math.max(1, Math.round(l / 6));
      poly.push([ax, ay]);
      let o = 0;
      for (let q = 1; q < m; q++) {
        const t = (q + rr(-0.25, 0.25)) / m;
        o = clamp(o + rr(-3.2, 3.2), -4.5, 4.5);
        poly.push([mix(ax, bx, t) - ((by - ay) / l) * o, mix(ay, by, t) + ((bx - ax) / l) * o]);
      }
    }
    const n = poly.length,
      PX = Float64Array.from(poly, (p) => p[0]),
      PY = Float64Array.from(poly, (p) => p[1]);
    let u0 = 1e9,
      u1 = -1e9,
      v0 = 1e9,
      v1 = -1e9;
    for (const [a, b] of poly) {
      u0 = Math.min(u0, a);
      u1 = Math.max(u1, a);
      v0 = Math.min(v0, b);
      v1 = Math.max(v1, b);
    }
    const nf = s.n ?? 4,
      falls = [],
      a0 = s.age ?? O.sage ?? 0.06;
    for (let i = 0; i < nf; i++) {
      const cols = [],
        nc = 2 + (R() < 0.6 ? 1 : 0);
      for (let c = 0; c < nc; c++)
        cols.push({
          x: c ? mix(-0.7, 0.7, (c + rr(-0.3, 0.3)) / nc) * hw : -1e9,
          dep: dep * (0.6 + 0.12 * i) * rr(0.8, 1.15),
          tu: rr(-0.14, 0.12),
          tv: rr(-0.12, 0.12),
          age: a0 + (nf - 1 - i) * 0.04 + (R() < 0.25 ? rr(0.1, 0.2) : rr(0, 0.05)),
          r: R() * 2 - 1,
          keep: i < nf - 1 && c > 0 && R() < 0.15,
        });
      falls.push({ y: i / nf + (i ? rr(-0.06, 0.06) : -1), sl: rr(-0.4, 0.4), cols });
    }
    each(u0 - 2, v0 - 2, u1 + 2, v1 + 2, (k, U, V) => {
      let ins = false,
        dm = 64;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const ax = PX[j],
          ay = PY[j],
          bx = PX[i],
          by = PY[i];
        if (ay > V !== by > V && U < ((bx - ax) * (V - ay)) / (by - ay) + ax) ins = !ins;
      }
      if (!ins) return;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const ax = PX[j],
          ay = PY[j],
          ex = PX[i] - ax,
          ey = PY[i] - ay;
        const t = sat(((U - ax) * ex + (V - ay) * ey) / (ex * ex + ey * ey)),
          qx = U - ax - ex * t,
          qy = V - ay - ey * t,
          d = qx * qx + qy * qy;
        if (d < dm) dm = d;
      }
      dm = Math.sqrt(dm);
      const y = (V - s.v) / h,
        x = U - s.u - ln * (V - s.v);
      let f = falls[0];
      for (const q of falls) if (y + (q.sl * x) / h > q.y) f = q;
      let c0 = f.cols[0];
      for (const q of f.cols) if (x > q.x) c0 = q;
      const open = sstep(-0.05, 0.2, y),
        rim = sat(dm / 3.5);
      const c =
        Math.max(
          0.3,
          c0.dep + c0.tu * (x - Math.max(c0.x, -hw) - hw * 0.4) + c0.tv * (V - s.v - Math.max(0, f.y) * h - h / nf / 2),
        ) *
        open *
        (0.25 + 0.75 * rim);
      D[k] = ref[k] - c;
      if (open > 0.1) {
        scarM[k] = 1;
        age[k] = sat(c0.age + (c0.keep ? 0.25 : 0) + 0.25 * (1 - open) + 0.08 * (1 - sat(dm / 5)));
        fresh[k] = 1 - age[k];
        dmg[k] = 0.2;
        brnd[k] = c0.r;
        tone[k] = c0.r * 0.6;
        gap[k] = 0;
        gul[k] = 0;
        ledge[k] = 0;
      }
    });
    const parts = falls.map((f, i) => ({
      u: s.u + (ln * h * (i + 0.5)) / nf,
      v0: s.v + (h * i) / nf,
      v1: s.v + (h * (i + 1)) / nf,
      w: s.w * (0.5 + (0.4 * i) / nf),
    }));
    scars.push({ ...s, top: s.v + h, parts, age: a0, ln });
  }
  ref.set(D);
  for (const s of scars)
    for (let n = 0; n < 26; n++) {
      const p = s.parts[(R() * s.parts.length) | 0],
        sd = R() < 0.5 ? -1 : 1,
        w = 1.5 + 5 * R() ** 1.5;
      if (n < 9)
        carve(p.u + rr(-0.5, 0.5) * p.w, rr(p.v0, p.v1), w, w * rr(1.5, 3), rr(0.5, 1.3), {
          both: 0.3,
          tone: rr(-0.5, 0.4),
          hard: 1.4,
          tu: rr(-0.22, 0.2),
          lim: 1.2,
        });
      else if (n >= 16)
        carve(p.u + sd * p.w * rr(0.45, 0.75), rr(p.v0, p.v1), w, w * rr(1.2, 2.2), rr(0.8, 1.8), {
          age: rr(0.3, 0.55),
          both: 0.4,
          hard: 1.5,
          lim: 1.2,
        });
    }
  reseed(4);
  const joint = (u, v, an, len, amp, o = {}) => {
    const sg = o.sg ?? (R() < 0.5 ? 1 : -1),
      reach = o.reach ?? clamp(len * 0.3, 4, 30),
      open = o.open ?? 0,
      lnS = o.line ?? 0.5,
      cw = Math.max(cell * 1.3, o.cw ?? 1.2);
    const tilt = o.tilt ?? 0,
      segL = o.seg ?? rr(18, 45),
      kind = o.kind ?? 0,
      only = o.only;
    const du = Math.cos(an),
      dv = Math.sin(an),
      nx = -dv * sg,
      ny = du * sg;
    const n = Math.ceil(len) + 2,
      off = F32(n),
      gn = F32(n);
    let t = 0,
      y = 0;
    const lim = Math.min(reach * 0.5, 8);
    while (t < n) {
      let l = segL * rr(0.6, 1.6),
        sl = rr(-0.04, 0.04);
      if (t > 0 && R() < (o.jog ?? 0.15)) {
        sl = (y > 0 ? -1 : 1) * rr(0.4, 0.8);
        l = rr(1.5, 4) / Math.abs(sl);
      }
      const g = R() < 0.15 ? 0.35 : rr(0.65, 1.3);
      for (let q = 0; q < l && t < n; q++, t++) {
        y = clamp(y + sl, -lim, lim);
        off[t] = y;
        gn[t] = g;
      }
    }
    const gs = blur(gn, n, 1, 5, 1);
    const tot = len,
      f0 = rr(0.1, 0.3),
      f1 = rr(0.15, 0.4),
      ex = (Math.abs(du) * len) / 2 + Math.abs(nx) * (reach + lim),
      ey = (Math.abs(dv) * len) / 2 + Math.abs(ny) * (reach + lim);
    const i0 = Math.max(0, Math.floor((u - ex) / cell)),
      i1 = Math.min(nu - 1, Math.ceil((u + ex) / cell)),
      j0 = Math.max(0, Math.floor((v - ey) / cell)),
      j1 = Math.min(nv - 1, Math.ceil((v + ey) / cell));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = i * cell - u,
          py = j * cell - v,
          s = px * du + py * dv + len / 2;
        if (s < 0 || s >= len) continue;
        const si = s | 0,
          d = px * nx + py * ny - off[si] - (off[si + 1] - off[si]) * (s - si),
          ad = d < 0 ? -d : d;
        if (ad > reach) continue;
        const k = j * nu + i;
        if (only != null && (ID[k] !== only || scarM[k])) continue;
        const q = s / len,
          e = Math.min(1, q / f0, (1 - q) / f1) * gs[si],
          fall = 1 - ad / reach;
        const st = clamp(d / (cell * 1.5), -1, 1);
        D[k] += amp * 0.5 * e * st * fall * fall + (d > 0 ? tilt * e * d * fall : 0);
        if (open && ad < cw * 1.5) {
          const c = (1 - ad / (cw * 1.5)) * e;
          D[k] -= c * open * cw;
          if (c * 0.6 > gap[k]) gap[k] = c * 0.6;
        }
        if (ad < cw) {
          const c = Math.min(1, 1.6 * (1 - ad / cw)) * lnS * Math.min(1, e);
          if (c > line[k]) line[k] = c;
        }
      }
    const si = o.set ?? 0;
    share[si] += tot;
    if (amp > 0.6)
      traces.push({ u, v, du: Math.cos(an), dv: Math.sin(an), len: tot, amp: amp * sg, kind, dm: o.dm ?? 0 });
    if (kind !== 0 && o.ledge) ledges.push({ u, v, d: amp });
  };
  const pickSet = (wc = 1) => {
    let tot = 0;
    for (const s of sets) tot += s.w * (s.kind === 1 ? wc : 1);
    let r = R() * tot;
    for (const s of sets) {
      r -= s.w * (s.kind === 1 ? wc : 1);
      if (r <= 0) return s;
    }
    return sets[0];
  };
  for (const j of Q.joints || []) {
    const [u0, v0, u1, v1, amp, open] = j;
    joint((u0 + u1) / 2, (v0 + v1) / 2, Math.atan2(v1 - v0, u1 - u0), Math.hypot(u1 - u0, v1 - v0), amp, {
      open: open ?? 0.8,
      cw: 1.6,
      line: 0.8,
      reach: 30,
      kind: Math.abs(v1 - v0) > Math.abs(u1 - u0) ? 0 : 1,
      set: Math.abs(v1 - v0) > Math.abs(u1 - u0) ? 0 : 1,
      ledge: 1,
    });
  }
  for (const s of scars)
    for (let n = 0; n < 5; n++) {
      const y = rr(0.15, 0.9),
        u = s.u + s.ln * y * s.h + rr(-0.35, 0.35) * s.w,
        st = n < 3 ? sets[0] : pickSet(1.5);
      joint(
        u,
        s.v + y * s.h,
        st.a + rr(-0.12, 0.12),
        st.kind === 0 ? s.h * rr(0.3, 0.6) : s.w * rr(0.4, 0.8),
        rr(0.5, 1.1),
        { kind: st.kind, set: st.i, open: 0, line: rr(0.35, 0.6), reach: 10, seg: 20, jog: 0.3 },
      );
    }
  for (let id = 0; id < nMain; id++) {
    const b = bodies[id],
      h = b.v1 - b.v0,
      calm = b.calm ?? 1;
    const nm = Math.round(((b.w / 45) * (b.nj ?? 1.2)) / calm + R() * 0.6);
    for (let n = 0; n < nm; n++) {
      const v = mix(b.v0, b.v1, rr(0.25, 0.8)),
        u = b.u + b.ln * (v - b.vm) + rr(-0.6, 0.8) * b.hw;
      joint(u, v, sets[0].a + rr(-0.1, 0.1), h * rr(0.3, 0.7), rr(0.8, 2.4), {
        open: R() < 0.5 ? rr(0.5, 1.2) : 0,
        cw: rr(1, 1.8),
        line: rr(0.4, 0.8),
        only: id,
        tilt: rr(-0.04, 0.04),
        seg: 50,
      });
    }
    const nc = Math.round(h / 110 / calm + R() * 0.7);
    for (let n = 0; n < nc; n++) {
      const v = mix(b.v0, b.v1, rr(0.15, 0.9)),
        u = b.u + b.ln * (v - b.vm) + rr(-0.5, 0.7) * b.hw;
      let s = pickSet(1.5);
      if (s.kind === 0) s = sets[1 + ((R() * (sets.length - 1)) | 0)];
      joint(u, v, s.a + rr(-0.25, 0.25), b.w * rr(0.3, 0.75), rr(0.8, 2.2), {
        kind: s.kind,
        set: s.i,
        open: R() < 0.3 ? 0.6 : 0,
        line: rr(0.4, 0.7),
        only: id,
        sg: Math.cos(s.a) > 0 ? -1 : 1,
        reach: 14,
        seg: 30,
        jog: 0.2,
        ledge: 1,
      });
    }
  }
  reseed(5);
  const sheet = (u, v, w, h, th, o = {}) => {
    const ln = lean + rr(-0.15, 0.15),
      n = 5 + ((R() * 2) | 0),
      P = [],
      r0 = R() * 2 - 1,
      ag = o.age ?? 0.15;
    const rot = rr(0, 1);
    for (let i = 0; i < n; i++) {
      const a = ((i + rot * 0.5 + rr(-0.2, 0.2)) / n) * 6.2832 + (n === 6 ? 0 : 0.3),
        nx = Math.cos(a),
        ny = Math.sin(a),
        r = (1 / Math.hypot(nx / w, ny / h)) * rr(0.7, 1.05);
      const lip = ny > 0.1 ? (R() < 0.75 ? 1 : 0) : R() < 0.3 ? 1 : 0;
      P.push(nx, ny, r, lip ? 1 / Math.max(cell * 1.4, th * 1.0) : 1 / (r * rr(0.6, 1.1)));
    }
    const A = Float64Array.from(P),
      ex = w * 1.3 + Math.abs(ln) * h * 1.3,
      ey = h * 1.3;
    ncarve++;
    nface++;
    each(u - ex, v - ey, u + ex, v + ey, (k, U, V) => {
      if (scarM[k] && !o.scar) return;
      const y = V - v,
        x = U - u - ln * y;
      let m = 1;
      for (let q = 0; q < A.length; q += 4) {
        const e = (A[q + 2] - A[q] * x - A[q + 1] * y) * A[q + 3];
        if (e <= 0) return;
        if (e < m) m = e;
      }
      D[k] -= th * m * (1 + (0.3 * x) / w);
      if (m > 0.5) {
        age[k] = Math.max(0.05, age[k] - ag * m);
        brnd[k] = r0;
        tone[k] += r0 * 0.2;
      }
    });
  };
  for (const s of Q.sheets || []) sheet(s[0], s[1], s[2], s[3], s[4] ?? 1.5, { age: s[5] ?? 0.2 });
  const onFace = (u, v) => {
    const k = kAt(u, v);
    return ID[k] >= 0 && env[k] > 0.7 && onRock(u, v) > 0.4;
  };
  const any = (f) => {
    for (let t = 0; t < 12; t++) {
      const u = R() * W,
        v = mix(footAt(u), topAt(u), R());
      if (onFace(u, v) && f(kAt(u, v), u, v)) return [u, v];
    }
    return null;
  };
  const calmAt = (k) => bodies[ID[k]]?.calm ?? 1;
  for (let n = 0; n < rockA * (O.sheets ?? 5); n++) {
    const p = any((k) => !scarM[k] && R() < 0.8 / calmAt(k));
    if (!p) continue;
    const w = 4 + 14 * R() ** 2;
    sheet(p[0], p[1], w, w * rr(1.3, 2.4), 0.6 + w * rr(0.07, 0.14), { age: rr(0.05, 0.25) });
  }
  for (let n = 0; n < rockA * (O.hmed ?? 2); n++) {
    const p = any((k) => !scarM[k] && R() < 0.7 / calmAt(k));
    if (!p) continue;
    const w = rr(3, 8);
    carve(p[0], p[1], w, w * rr(1.4, 2.6), rr(1, 2.2), {
      age: age[kAt(p[0], p[1])] - rr(0.05, 0.3),
      both: 0.3,
      ref: D,
    });
  }
  reseed(6);
  const held = new Uint8Array(NN),
    calmB = F32(NN);
  const blockAt = (u, v, s, g) => {
    const k0 = kAt(u, v),
      d0 = ref[k0],
      ln = lean + rr(-0.2, 0.2),
      ts = cross + rr(-0.5, 0.5);
    const w = s * rr(0.35, 0.85),
      h = s * rr(0.8, 2.4),
      lift = Math.min(s, 10) * rr(-0.2, 0.15) * g;
    const tu = rr(-0.45, 0.3) * g,
      tv = rr(-0.15, 0.3) * g;
    const P = [tu, tv, d0 + lift];
    const wl = (nx, ny, r, sl) => {
      const l = Math.hypot(nx, ny);
      nx /= l;
      ny /= l;
      P.push(-nx * sl, -ny * sl, d0 + lift + (tu * nx + tv * ny) * r + sl * r);
    };
    wl(1, -ln, w, rr(1.2, 2.5));
    wl(-1, ln, w, rr(0.8, 2));
    wl(-ts, 1, h, rr(0.8, 2));
    wl(ts, -1, h, rr(1.2, 2.5));
    for (let c = 0; c < 2; c++) {
      const an = rr(0, 6.283),
        nx = Math.cos(an),
        ny = Math.sin(an);
      wl(nx, ny, Math.min(w, h) * rr(0.8, 1.2), rr(0.7, 1.8));
    }
    const A = Float64Array.from(P),
      ex = Math.max(w, h) * 1.4,
      r0 = R() * 2 - 1,
      ag = R() < 0.06 ? rr(0.3, 0.45) : rr(0.6, 0.95),
      cut = Math.min(5, s * 0.3) * g,
      big = s > 14 && R() < 0.75;
    nface++;
    const i0 = Math.max(0, Math.floor((u - ex) / cell)),
      i1 = Math.min(nu - 1, Math.ceil((u + ex) / cell)),
      j0 = Math.max(0, Math.floor((v - ex) / cell)),
      j1 = Math.min(nv - 1, Math.ceil((v + ex) / cell));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = i * cell - u,
          y = j * cell - v,
          k = j * nu + i;
        if (scarM[k] || (held[k] && s < 9)) continue;
        let d = 1e9;
        for (let q = 0; q < 21; q += 3) {
          const e = A[q] * x + A[q + 1] * y + A[q + 2];
          if (e < d) d = e;
        }
        const lo = ref[k] - cut;
        if (d < lo) continue;
        const m = sat(dmg[k] * 1.5);
        const z = mix(D[k], clamp(d, ref[k] - cut, ref[k] + cut), m);
        D[k] = z;
        if (m > 0.4) {
          age[k] = ag;
          tone[k] = r0 * 0.5;
          brnd[k] = r0;
          if (big && d > lo + cut * 0.5) {
            held[k] = 1;
            calmB[k] = 0.6;
          }
        }
      }
  };
  {
    const st = Math.max(1, Math.round(6 / cell)),
      sw = coarseField(nu, nv, st, (i, j) => sstep(-0.7, 0.8, nA(i * cell + 2100, j * cell * 0.8, 60)));
    const lo = O.brec ?? 0.35;
    for (let k = 0; k < NN; k++) if (dmg[k] > 0 && !scarM[k]) dmg[k] *= lo + (1.1 - lo) * sw[k];
  }
  let dA = 0;
  for (let k = 0; k < NN; k += 5) if (dmg[k] > 0.3 && env[k] > 0.6) dA += 5 * cell * cell;
  const bs = O.block ?? 5;
  for (const [s, dens, g] of [
    [bs * 4.5, 1.6, 0.9],
    [bs * 2.4, 0.9, 0.95],
    [bs * 1.2, 0.6, 1],
    [bs * 0.65, 0.4, 1],
  ]) {
    const want = (dA / (s * s * 2.2)) * dens * (O.blocks ?? 1);
    for (let n = 0, t = 0; n < want && t < want * 40; t++) {
      const u = R() * W,
        v = R() * Hh,
        k = kAt(u, v);
      if (dmg[k] < 0.3 || env[k] < 0.6 || scarM[k]) continue;
      const fine = nA(u + 400, v + 800, 40);
      if (s < bs * 1.5 ? R() > 0.4 + 1.2 * fine : R() > 0.85 - 0.6 * fine) continue;
      n++;
      blockAt(u, v, s * rr(0.6, 1.6), (O.bgain ?? 1) * g * rr(0.6, 1.2));
    }
  }
  reseed(7);
  ref.set(D);
  const E1 = dist(steps(D, 1.2));
  for (let k = 0; k < NN; k++) edge[k] = E1[k];
  const nC = rockA * (O.hchips ?? 60);
  for (let n = 0, t = 0; n < nC && t < nC * 30; t++) {
    const u = R() * W,
      v = mix(footAt(u), topAt(u) + 10, R()),
      k = kAt(u, v);
    if (E1[k] > 2.5 || env[k] < 0.7 || scarM[k] || R() > 0.1 + dmg[k] + 0.5 * nA(u, v, 50)) continue;
    n++;
    nchip++;
    const w = 1.2 + 3.5 * R() ** 2.5;
    carve(u, v, w, w * rr(1, 2), w * rr(0.3, 0.6), {
      age: R() < 0.3 ? age[k] - 0.3 : null,
      both: 0.2,
      roof: 0.5,
      hard: 1.4,
      lim: 1.5,
    });
  }
  const clus = (u, v) => sstep(0.3, 1.2, nA(u + 1300, v * 0.7, 70));
  for (let n = 0; n < rockA * (O.hfine ?? 40); n++) {
    const p = any((k, u, v) => R() < ((0.06 + 1.2 * clus(u, v) + dmg[k]) / calmAt(k)) * (scarM[k] ? 0.9 : 1));
    if (!p) continue;
    const s = pickSet(0.8),
      len = Math.min(28, 4 * Math.pow(1 - R() * 0.95, -0.77));
    nfine++;
    joint(p[0], p[1], s.a + rr(-0.15, 0.15), len, 0.25 + len * rr(0.05, 0.11), {
      kind: s.kind,
      set: s.i,
      reach: Math.max(2, len * 0.25),
      line: rr(0.4, 0.9),
      cw: 0.8,
      seg: 30,
      jog: 0,
    });
  }
  for (let n = 0; n < rockA * (O.hflake ?? 25); n++) {
    const p = any((k, u, v) => R() < (0.08 + 1.2 * clus(u, v) + 0.3 * scarM[k]) / calmAt(k));
    if (!p) continue;
    const w = 1 + 3.5 * R() * R();
    sheet(p[0], p[1], w, w * rr(1.2, 2.2), 0.3 + w * rr(0.12, 0.25), { age: rr(0, 0.2) });
  }
  for (const l of Q.turf || []) {
    const [u, v, w, h, s] = l;
    each(u - w * 1.5, v - h * 3 - w, u + w * 1.5, v + h * 3 + w, (k, U, V) => {
      const x = (U - u) / w,
        y = (V - v - (l[5] ?? cross) * (U - u)) / h;
      const e = sstep(1.2, 0.6, Math.hypot(x, y) + 0.3 * nB(U, V, 8));
      ledge[k] = Math.max(ledge[k], e * (s ?? 1));
    });
  }
  {
    const st = Math.max(1, Math.round(6 / cell)),
      wv = coarseField(nu, nv, st, (i, j) => 0.25 * nA(i * cell, j * cell, 60)),
      cl = coarseField(nu, nv, st, (i, j) => (O.hcl ?? 0.45) * clus(i * cell, j * cell));
    for (let k = 0; k < NN; k++) {
      D[k] += wv[k] * env[k];
      if (!scarM[k]) {
        const c = cl[k] / calmAt(k);
        if (c > dmg[k]) dmg[k] = c;
        dmg[k] *= 1 - calmB[k];
      }
    }
  }
  return {
    D,
    M0,
    brnd,
    ID,
    tone,
    warm,
    fresh,
    age,
    dmg,
    gap,
    env,
    ledge,
    gul,
    scarM,
    line,
    edge,
    F: { traces, leaves: { length: nface }, share },
    cuts,
    masses: bodies,
    scars,
    ledges,
    arches: [],
    cors,
    nchip,
    ncarve,
    nfine,
    footAt,
    topAt,
    vq,
    bare,
    lean,
    cross,
    cutAt,
    side: 1,
    each,
    kAt,
    onRock,
    R: rand((S.seed || 1) * 31 + 9),
    nA,
    nB,
    wander: () => () => 0,
    mask: null,
    mode: geo.mode,
    rockA,
    geo,
    bodies,
  };
}
