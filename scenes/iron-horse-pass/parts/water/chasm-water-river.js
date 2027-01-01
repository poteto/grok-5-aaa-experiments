//
//
import { smooth1, vnoise, rng, toHalf } from './util.js';
//
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
//
function blur(a, nx, nz, rx, rz, w, passes) {
  const t = new Float32Array(nx),
    S = new Float64Array(nx),
    Q = new Float64Array(nx),
    ring = new Float32Array(nx * (rz + 1));
  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < nz; j++) {
      const o = j * nx;
      let s = 0,
        sw = 0;
      for (let i = 0; i <= Math.min(rx, nx - 1); i++) {
        const q = w[o + i];
        s += a[o + i] * q;
        sw += q;
      }
      for (let i = 0; i < nx; i++) {
        t[i] = sw > 1e-6 ? s / sw : a[o + i];
        const ia = i + rx + 1,
          ir = i - rx;
        if (ia < nx) {
          const q = w[o + ia];
          s += a[o + ia] * q;
          sw += q;
        }
        if (ir >= 0) {
          const q = w[o + ir];
          s -= a[o + ir] * q;
          sw -= q;
        }
      }
      a.set(t, o);
    }
    S.fill(0);
    Q.fill(0);
    for (let k = 0, e = (Math.min(rz, nz - 1) + 1) * nx; k < e; k++) {
      const i = k % nx,
        q = w[k];
      S[i] += a[k] * q;
      Q[i] += q;
    }
    for (let j = 0; j < nz; j++) {
      const o = j * nx,
        ia = j + rz + 1,
        ir = j - rz,
        oa = ia * nx,
        orr = ir * nx,
        g = (j % (rz + 1)) * nx,
        gr = ((ir + rz + 1) % (rz + 1)) * nx;
      for (let i = 0; i < nx; i++) {
        let s = S[i],
          sw = Q[i];
        const v = a[o + i];
        ring[g + i] = v;
        a[o + i] = sw > 1e-6 ? s / sw : v;
        if (ia < nz) {
          const q = w[oa + i];
          s += a[oa + i] * q;
          sw += q;
        }
        if (ir >= 0) {
          const q = w[orr + i];
          s -= ring[gr + i] * q;
          sw -= q;
        }
        S[i] = s;
        Q[i] = sw;
      }
    }
  }
  return a;
}
import { ribbon } from './chasm-water-fall.js';
import { sagAt } from '../terrain/scarp4/mix-drop-lip.js';
import { runoffOf, runoffKeep, runoffStep, lipFoam } from '../terrain/scarp4/mix-drop-runoff.js';

export function fromHalf(h) {
  if (typeof Float16Array !== 'undefined') return new Float32Array(new Float16Array(h.buffer, h.byteOffset, h.length));
  const o = new Float32Array(h.length);
  for (let i = 0; i < h.length; i++) {
    const x = h[i],
      e = (x >> 10) & 31,
      m = x & 1023,
      s = x & 0x8000 ? -1 : 1;
    o[i] = s * (e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24);
  }
  return o;
}

//
export function layRiver(C, B, falls, scope, rocks, side) {
  const { NX, NZ, dx, W } = C,
    N = NX * NZ,
    Rb = ribbon(C),
    { A, Z, ci, cj, world } = Rb;
  const L = B.layers.map(fromHalf),
    [L0, L1, L2, L3, L4, L5] = L;
  const cells = (m) => Math.max(1, Math.round(m / dx)),
    F32 = () => new Float32Array(N);
  const wet = F32();
  for (let k = 0; k < N; k++) wet[k] = B.extra[4 * k] > 0.02 ? 1 : 0;
  const K = new Float32Array(NZ);
  for (let j = 0; j < NZ; j++) K[j] = scope(C.fr[4 * j], C.fr[4 * j + 1]) * ss(10, 40, Math.min(j, NZ - 1 - j) * dx);
  //
  const lo = new Float64Array(NZ),
    hi = new Float64Array(NZ);
  for (let j = 0; j < NZ; j++) {
    let a = -1,
      b = -1;
    for (let i = 0; i < NX; i++)
      if (wet[j * NX + i]) {
        if (a < 0) a = i;
        b = i;
      }
    lo[j] = a < 0 ? -5 : A(a);
    hi[j] = a < 0 ? 5 : A(b);
  }
  const loS = smooth1(lo, cells(6)),
    hiS = smooth1(hi, cells(6));
  //
  const ru = F32(),
    rv = F32();
  for (let j = 0; j < NZ; j++) {
    const fx = C.fr[4 * j + 2],
      fz = C.fr[4 * j + 3];
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i,
        x = L0[4 * k],
        z = L0[4 * k + 1];
      ru[k] = x * fz - z * fx;
      rv[k] = x * fx + z * fz;
    }
  }
  const churn = F32(),
    trail = F32(),
    plume = F32(),
    own = F32(),
    heap = F32(),
    fresh = F32(),
    eddy = F32(),
    eu = F32(),
    ev = F32(),
    clear = F32();
  const basin = new Float32Array(NZ);
  falls.forEach((F, fi) => {
    const R = rng(777 + fi * 31),
      big = F.big,
      next = falls[fi + 1],
      RO = runoffOf(F);
    const s0 = F.landS,
      sEnd = next ? Z(next.f.a) - 6 : Z(NZ - 1),
      len = Math.min(sEnd - s0, mix(75, 120, big)) * RO.len;
    const j0 = cj(s0 - 14),
      j1 = cj(s0 + len);
    const hold = mix(5, 12, big); //
    //
    const land = new Float64Array(NX),
      gain = new Float64Array(NX);
    for (let i = 0; i < NX; i++) {
      const [s, g] = F.landAt(A(i));
      land[i] = s;
      gain[i] = g;
    }
    const gS = smooth1(gain, cells(3)),
      gW = smooth1(gain, cells(8));
    //
    //
    const tr = [],
      main = F.strands.reduce((a, b) => (b.g * b.w > a.g * a.w ? b : a));
    for (const S of F.strands) {
      const hero = S === main,
        k = (hero ? 1 : 0.45 + 0.5 * S.g) * mix(0.8, 1, big);
      tr.push({
        a: S.c + (R() - 0.5) * S.w * 0.2,
        w: clamp(S.w * (hero ? 0.24 : 0.22), 2, 4.2) * mix(0.7, 1, big),
        life: (hero ? 1.05 : 0.45 + 0.4 * S.g) * len,
        k,
        ph: R() * 50,
        amp: 2 + 1.5 * R(),
      });
    }
    for (const sg of [-1, 1])
      tr.push({
        a: main.c + sg * main.w * 0.55,
        w: 1.6 + 0.5 * R(),
        life: (sg < 0 ? 0.85 : 0.55) * len,
        k: 0.7,
        ph: R() * 50,
        amp: 1.5 + 1.2 * R(),
      });
    const nT = tr.length;
    for (const t of tr) {
      t.w *= RO.trail;
      t.life *= RO.life;
      t.k *= RO.k;
    }
    const hw0 = (hiS[cj(s0 + 6)] - loS[cj(s0 + 6)]) / 2,
      c0 = (hiS[cj(s0 + 6)] + loS[cj(s0 + 6)]) / 2;
    //
    const eddies = [-1, 1].map((sg) => ({
      sg,
      s: s0 + mix(9, 16, big) * (sg > 0 ? 1.25 : 1),
      r: mix(5, 8, big) * (sg > 0 ? 0.8 : 1),
    }));
    for (const e of eddies) {
      const j = cj(e.s);
      e.a = e.sg < 0 ? loS[j] + e.r * 0.9 : hiS[j] - e.r * 0.9;
    }
    const tw = new Float64Array(nT),
      tk = new Float64Array(nT);
    for (let j = j0; j <= j1; j++) {
      const s = Z(j),
        d0 = s - s0,
        c = (hiS[j] + loS[j]) / 2,
        hw = Math.max(4, (hiS[j] - loS[j]) / 2);
      basin[j] = Math.max(basin[j], ss(-10, 0, d0) * (1 - ss(len * 0.6, len, d0)));
      const fade = 1 - ss(len * (next ? 0.9 : 0.75), len, d0);
      const tpos = tr.map((t) => {
        const f = (t.a - c0) / hw0;
        const conv = 1 - 0.3 * ss(0, 50, d0);
        return c + f * hw * conv + t.amp * ss(5, 50, d0) * (2 * vnoise(d0 / 30 + t.ph, 1.7, 91) - 1) * 1.6;
      });
      for (let n = 0; n < nT; n++) {
        const t = tr[n],
          q = d0 / t.life;
        tw[n] = q > 1.2 ? -1 : t.w * (1.4 - 0.7 * sat(q)) * (0.75 + 0.5 * vnoise(d0 / 14 + t.ph, 7.7, 93));
        tk[n] = 1 - ss(0.4, 1.15, q);
      }
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        if (!wet[k] || B.surface[k] > F.yBot + 2.5) continue;
        const a = A(i),
          d = s - land[i],
          g = Math.max(gS[i] * gS[i] * 1.1, 0.5 * gW[i] + 0.1);
        own[k] = Math.max(own[k], fade);
        const nz = vnoise(a / 5, s / 7, 301 + fi),
          nz2 = vnoise(a / 2.2, s / 3.5, 311 + fi);
        const reach = hold * (0.35 + 1.0 * g) * (0.75 + 0.5 * nz);
        let ch = ss(reach * 1.8, reach * 0.4, d + 0.8 * (nz2 - 0.5)) * sat(0.6 + 0.6 * g);
        if (d < -1) ch = Math.max(ch, 0.8);
        let tl = 0;
        for (let n = 0; n < nT; n++) {
          const w = tw[n];
          if (w < 0) continue;
          const e = (a - tpos[n]) / w;
          if (Math.abs(e) > 3) continue;
          const t = tr[n];
          tl = Math.max(tl, t.k * Math.exp(-e * e) * tk[n] * (0.8 + 0.3 * vnoise(d0 / 14 + t.ph, a / 6, 94)));
        }
        //
        ch = Math.max(ch, tl * 0.7 * (1 - ss(hold, hold * 2.6, d0)));
        //
        for (const e of eddies) {
          const ex = a - e.a,
            es = s - e.s,
            r = Math.hypot(ex, es * 0.75) / e.r;
          if (r > 1.6) continue;
          const w = ss(1.6, 0.6, r),
            an = Math.atan2(es * 0.75, ex);
          const ring =
            Math.exp(-(((r - 0.75 - 0.15 * Math.sin(an * 2 + e.sg)) / 0.22) ** 2)) *
            (0.5 + 0.5 * Math.sin(an * 3 * e.sg + r * 5));
          tl = Math.max(tl, 0.55 * ring * w + 0.1 * w);
          ch *= 1 - 0.6 * w * ss(hold * 0.5, hold, d0);
          //
          const sp = 1.6 * e.sg * -1;
          eddy[k] = Math.max(eddy[k], w);
          eu[k] += (-es / e.r) * sp * w * 0.75;
          ev[k] += (ex / e.r) * sp * w;
        }
        const pl = sat(
          1.1 * Math.exp(-Math.max(0, d - hold * 0.5) / (mix(16, 34, big) * RO.plume)) * (0.6 + 0.5 * gW[i] + 0.2) +
            0.35 * tl,
        );
        churn[k] = Math.max(churn[k], sat(ch) * fade);
        trail[k] = Math.max(trail[k], sat(tl) * fade);
        plume[k] = Math.max(plume[k], pl * fade);
        heap[k] = Math.max(heap[k], ch * mix(0.8, 1.6, big) * ss(-2, 3, d));
        fresh[k] = Math.max(fresh[k], ss(reach * 1.2, 0, d));
      }
    }
    //
    const ja = cj(Z(F.f.a) - 30),
      jb = Math.min(NZ - 1, F.f.b + cells(4));
    for (let j = ja; j <= jb; j++)
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        if (!wet[k] || B.surface[k] < F.yTop - 2) continue;
        const d = F.takeAt(A(i)) - Z(j);
        clear[k] = Math.max(clear[k], ss(28, 8, d) * RO.clear);
      }
    lipFoam(F, { NX, A, Z, cj, wet, B, churn, trail, plume, clear });
  });
  //
  if (side)
    for (let j = cj(side.s - 6); j <= cj(side.s + 40); j++)
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        if (!wet[k]) continue;
        const d = Z(j) - side.s,
          bank = side.a > 0 ? hiS[j] : loS[j],
          e = Math.abs(A(i) - bank) - 1.5 - Math.max(d, 0) * 0.08;
        const w = Math.exp(-((e / 3.2) ** 2)) * ss(-5, 0, d) * (1 - ss(8, 40, d));
        churn[k] = Math.max(churn[k], w * (1 - ss(0, 12, d)));
        trail[k] = Math.max(trail[k], w * 0.8);
        plume[k] = Math.max(plume[k], w * 0.6);
      }
  //
  for (const r of rocks) {
    if (r.top < -0.4 || r.r < 1.2) continue;
    const j = cj(r.s);
    if (K[j] < 0.05) continue;
    const ku = cj(r.s - r.r - 2) * NX + ci(r.a),
      sp = Math.max(1.5, rv[ku]);
    const src = Math.max(churn[ku], trail[ku], plume[ku] * 0.6, L1[4 * ku + 2] * (1 - own[ku]), 0.3 * ss(2, 4, sp));
    if (src < 0.15) continue;
    const len = r.r * (7 + 3 * ss(1.5, 4, sp)),
      R = rng(Math.floor(r.s * 10) + 5),
      lop = R() < 0.5 ? -1 : 1,
      ph = R() * 30;
    const q1 = cj(r.s + len),
      ia = ci(r.a - r.r * 4),
      ib = ci(r.a + r.r * 4),
      g1 = sat(0.4 + src),
      g2 = sat(0.3 + 0.8 * src);
    for (let q = cj(r.s - r.r * 1.8); q <= q1; q++) {
      const ds = Z(q) - r.s,
        up = ss(0.6, -0.4, ds / r.r),
        u = ds / len,
        half = r.r * (0.9 + (0.12 * ds) / r.r);
      const wob = ds > 0 ? (vnoise(ds / 16 + ph, 2, 55) - 0.5) * r.r * u : 0,
        kc = 1 - ss(0, 0.35, u),
        kw = 1 - ss(0.3, 1, u),
        kh = 1 - ss(0, r.r * 4, ds);
      for (let i = ia; i <= ib; i++) {
        const k = q * NX + i;
        if (!wet[k]) continue;
        const da = A(i) - r.a;
        //
        const cush = up > 0 ? ss(1.7, 1.0, Math.hypot(ds, da) / r.r) * up * g1 : 0;
        let w = 0;
        if (ds > 0) {
          const e = (da - wob) / half,
            arm = Math.exp(-(((Math.abs(e) - 0.85) / 0.35) ** 2)) * (Math.sign(e) === lop ? 1 : 0.6);
          const core = Math.exp(-e * e * 1.5) * kc;
          w =
            Math.max(arm * 0.8, core, 0.6 * Math.exp(-e * e * 1.2)) *
            kw *
            g2 *
            (0.85 + 0.25 * vnoise(ds / 8 + ph, da / 3, 56));
        }
        churn[k] = Math.max(churn[k], cush * 0.9, w * 0.7 * kh);
        trail[k] = Math.max(trail[k], w * 0.85);
        fresh[k] = Math.max(fresh[k], cush);
        heap[k] = Math.max(heap[k], cush * 0.8);
      }
    }
  }
  const chB = blur(churn.slice(), NX, NZ, 1, 1, wet, 1),
    trB = blur(trail.slice(), NX, NZ, 1, cells(4), wet, 1),
    plB = blur(plume.slice(), NX, NZ, cells(2), cells(4), wet, 2);
  const hpB = blur(heap.slice(), NX, NZ, cells(1.5), cells(2), wet, 2);
  //
  const X = new Float32Array(N * 4),
    X2 = new Float32Array(N * 4);
  const lift = F32(),
    disp = F32();
  const anyW = F32();
  for (let j = 0; j < NZ; j++) {
    const kk = K[j];
    if (kk <= 0) continue;
    const fx = C.fr[4 * j + 2],
      fz = C.fr[4 * j + 3],
      rk = B.rows[8 * j + 7],
      keepR = runoffKeep(C.fr[4 * j + 1]),
      stepR = runoffStep(C.fr[4 * j + 1]);
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i,
        o = 4 * k;
      if (!wet[k]) continue;
      const w = own[k] * kk * (1 - stepR),
        cl = clear[k] * kk;
      let white = L1[o + 2] * keepR,
        foam = L2[o] * keepR,
        air = L2[o + 1] * keepR,
        turb = L1[o + 3];
      //
      white = mix(white, chB[k], w);
      foam = mix(foam, Math.max(trB[k], chB[k] * 0.8), w);
      air = mix(air, Math.max(plB[k] * 0.5, chB[k]), w);
      turb = mix(turb, sat(0.2 + 0.7 * Math.max(chB[k], plB[k] * 0.6)), w);
      white = Math.max(white, chB[k] * kk);
      foam = Math.max(foam, trB[k] * kk);
      L4[o] *= 1 - 0.7 * w;
      //
      const keep = 1 - 0.85 * cl;
      white *= keep;
      air *= 1 - 0.7 * cl;
      foam *= 1 - 0.5 * cl;
      turb *= 1 - 0.5 * cl;
      L4[o] *= 1 - 0.6 * cl;
      L1[o + 2] = white;
      L2[o] = foam;
      L2[o + 1] = air;
      L1[o + 3] = turb;
      if (eddy[k] > 0.01) {
        const e = eddy[k] * kk * 0.85,
          u = mix(ru[k], eu[k], e),
          v = mix(rv[k], ev[k], e);
        L0[o] = fz * u + fx * v;
        L0[o + 1] = -fx * u + fz * v;
      }
      if (rk > 0) {
        L5[o + 2] = Math.max(mix(L5[o + 2], fresh[k], w), fresh[k] * 0.8);
        L5[o + 3] = mix(L5[o + 3], sat(plB[k] + chB[k]), w);
        L5[o] *= 1 - w;
        L5[o + 1] *= 1 - w;
      } else {
        L5[o + 2] = mix(L5[o + 2], 0.5 * fresh[k], w);
      }
      lift[k] = hpB[k] * 0.7 * kk;
      disp[k] = sat(hpB[k]) * kk;
      B.white[k] = white;
      B.extra[o + 1] = air;
      B.extra[o + 2] = foam;
      anyW[k] = white;
    }
  }
  const halo = blur(anyW, NX, NZ, cells(2.5), cells(5), wet, 2);
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i,
        o = 4 * k;
      X[o] = K[j];
      X[o + 1] = basin[j];
      X[o + 2] = Math.max(plB[k], 0.6 * sat(halo[k] * 1.8));
      X[o + 3] = sat(hpB[k]);
      X2[o] = chB[k];
      X2[o + 1] = trB[k];
      X2[o + 2] = clear[k];
      X2[o + 3] = own[k];
    }
  //
  for (const arr of [X, X2])
    for (let c = 2 - (arr === X2 ? 2 : 0); c < 4; c++) {
      const t = F32();
      for (let k = 0; k < N; k++) t[k] = arr[4 * k + c];
      blur(t, NX, NZ, 3, 3, wet, 1);
      for (let k = 0; k < N; k++) if (!wet[k]) arr[4 * k + c] = t[k];
    }
  //
  const V = B.V,
    nv = V.length / 12;
  for (let v = 0; v < nv; v++) {
    const o = v * 12,
      i = clamp(Math.round(V[o + 4] * NX - 0.5), 0, NX - 1),
      j = clamp(Math.round(V[o + 5] * NZ - 0.5), 0, NZ - 1),
      k = j * NX + i;
    if (K[j] <= 0) continue;
    if (own[k] > 0) V[o + 3] = mix(V[o + 3], disp[k], own[k]);
    V[o + 3] = Math.max(V[o + 3], disp[k]);
    V[o + 1] += lift[k];
    if (clear[k] > 0) V[o + 3] *= 1 - clear[k];
    for (const F of falls) {
      if (j < F.ja - 20 || j > F.jb) continue;
      const a = A(i),
        s = Z(j);
      if (V[o + 1] > F.yTop - 3 && a > F.a0 - 3 && a < F.a1 + 3) {
        const d = s - F.takeAt(a);
        if (d > -4) V[o + 1] = Math.min(V[o + 1], F.yTop + 0.05 - 0.5 * ss(-3, 0.5, d) - 2 * ss(0.5, 2.5, d));
        if (d > -6 && F.name === 'lower')
          V[o + 1] = Math.min(V[o + 1], F.yTop + 0.1 - (sagAt(V[o]) + 0.5) * ss(-6, 0, d));
      }
    }
  }
  for (let k = 0; k < N; k++) B.surface[k] += lift[k];
  B.layers = L.map(toHalf);
  B.layers.push(toHalf(X), toHalf(X2));
  //
  const keepS = [];
  for (let q = 0; q < B.spray.length; q += 8) {
    const j = Math.floor(B.spray[q + 3]);
    if (falls.some((F) => j > F.f.a - cells(12) && j < F.f.b + cells(mix(10, 25, F.big)))) continue;
    for (let c = 0; c < 8; c++) keepS.push(B.spray[q + c]);
  }
  B.spray = new Float32Array(keepS);
  B.sch = [];
  for (let s0 = 0; s0 < keepS.length / 8; s0 += 128) {
    const n = Math.min(128, keepS.length / 8 - s0),
      b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    let far = false;
    for (let q = s0; q < s0 + n; q++) {
      for (let t = 0; t < 3; t++) {
        b[t] = Math.min(b[t], keepS[8 * q + t] - 6);
        b[t + 3] = Math.max(b[t + 3], keepS[8 * q + t] + 6);
      }
      if (keepS[8 * q + 7] > 2.5) far = true;
    }
    B.sch.push({ s: s0, n, b, far });
  }
  return { K };
}
