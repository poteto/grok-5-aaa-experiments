import { layRiffles } from './riffles.js';
import { G, clamp, sat, ss, mix, blur, smooth1, vnoise, rng, hash2 } from './util.js';
export const LIFE = { churn: 0.45, bubbles: 3.5, drift: 3.8 };
export function layRapids(E) {
  const { C, P, seed, h, v, wet, bu, bv, Us, jet, loss, absE, white, trail, heapB, carry } = E;
  const { NX, NZ, dx, level } = C,
    N = NX * NZ;
  const F = () => new Float32Array(N),
    R1 = () => new Float64Array(NZ);
  const cells = (m) => Math.max(1, Math.round(m / dx));
  const rj = (j) => clamp(Math.round(j), 0, NZ - 1),
    idx = (i, j) => rj(j) * NX + clamp(Math.round(i), 0, NX - 1);
  const X = (k) => (k % NX) * dx,
    Z = (k) => ((k / NX) | 0) * dx;
  const nz = (k, a, b, s) => vnoise(X(k) / a, Z(k) / b, seed + s);
  const key = (i, j, s) =>
    rng(1 + Math.floor(hash2(Math.floor((i * dx) / 3), Math.floor((j * dx) / 3), seed + s) * 1e6));
  const inFall = (j, a = 6, b = 10) => C.falls.some((f) => j > f.a - cells(a) && j < f.b + cells(b));
  const gS = smooth1(smooth1(P.slope, cells(8)), cells(8));
  const cover = C.coverScale || 1;
  const lo = R1(),
    hi = R1(),
    wid = R1(),
    Um = R1(),
    dis = R1(),
    drop = R1(),
    q = F();
  const T0 = (k) => level[(k / NX) | 0] + C.dl[k] + C.lift[k],
    w2 = cells(2.5),
    w14 = cells(14);
  for (let j = 0; j < NZ; j++) {
    let a = -1,
      b = -1,
      n = 0,
      uu = 0,
      l = 0,
      d = 0;
    const bg = (level[Math.max(0, j - w14)] - level[Math.min(NZ - 1, j + w14)]) / (2 * w14 * dx);
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      if (!wet[k]) continue;
      q[k] = Math.max(v[k], 0) * Math.min(h[k], 2.2);
      if (h[k] > 0.12) {
        if (a < 0) a = i;
        b = i;
      }
      n++;
      uu += Math.max(v[k], 0);
      l += Math.min(loss[k], 30) + 6 * C.stepKick[k];
      if (j >= w2 && j < NZ - w2) d += clamp(T0(k - w2 * NX) - T0(k + w2 * NX) - 0.8 * bg * 2 * w2 * dx, -1, 3);
    }
    lo[j] = a < 0 ? C.lo[j] : a;
    hi[j] = a < 0 ? C.hi[j] : b;
    wid[j] = n * dx;
    if (n) {
      Um[j] = uu / n;
      dis[j] = l / n;
      drop[j] = Math.max(0, d / n);
    }
  }
  const loS = smooth1(smooth1(lo, cells(4)), cells(4)),
    hiS = smooth1(smooth1(hi, cells(4)), cells(4));
  const UmS = smooth1(Um, cells(3)),
    widS = smooth1(wid, cells(3)),
    widL = smooth1(wid, cells(30));
  const span = (j) => Math.max((hiS[j] - loS[j]) * dx, 2);
  const qs = blur(Float32Array.from(q), NX, NZ, cells(1.6), cells(4), null, 2);
  const path = R1();
  {
    const cost = new Float32Array(N),
      from = new Int8Array(N),
      st = 2;
    for (let j = 0; j < NZ; j++) {
      let mx = 1e-3;
      for (let i = 0; i < NX; i++) mx = Math.max(mx, qs[j * NX + i]);
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i,
          f = (i - loS[j]) / Math.max(hiS[j] - loS[j], 1);
        const c = 1 - qs[k] / mx + 1.5 * ss(0.3, 0.5, Math.abs(f - 0.5)) + (wet[k] ? 0 : 2);
        if (!j) {
          cost[k] = c;
          continue;
        }
        let best = 1e30,
          bd = 0;
        for (let d = -1; d <= 1; d++) {
          const m = i + d;
          if (m < 0 || m >= NX) continue;
          const cc = cost[k - NX + d] + (d ? 0.35 * st : 0);
          if (cc < best) {
            best = cc;
            bd = d;
          }
        }
        cost[k] = best + c;
        from[k] = bd;
      }
    }
    let i = 0;
    for (let m = 0; m < NX; m++) if (cost[(NZ - 1) * NX + m] < cost[(NZ - 1) * NX + i]) i = m;
    for (let j = NZ - 1; j >= 0; j--) {
      path[j] = i;
      i += from[j * NX + i];
    }
  }
  const axis = smooth1(smooth1(path, cells(4)), cells(4));
  const obs = [];
  const probe = (i, j, r) => {
    let L = 0,
      Rr = 0,
      nl = 0,
      nr = 0,
      up = 0,
      E0 = 0,
      ne = 0,
      H = 0;
    for (const a of [-0.6, 0, 0.6])
      for (const o of [0.8, 1.6, 2.6]) {
        const kl = idx(i - (r + o) / dx, j + (a * r) / dx),
          kr = idx(i + (r + o) / dx, j + (a * r) / dx);
        if (wet[kl] && h[kl] > 0.15) {
          L += Us[kl];
          nl++;
          E0 += absE(kl);
          H += h[kl];
          ne++;
        }
        if (wet[kr] && h[kr] > 0.15) {
          Rr += Us[kr];
          nr++;
          E0 += absE(kr);
          H += h[kr];
          ne++;
        }
      }
    for (let t = 1; t <= 5; t++) {
      const k = idx(i, j - (r + t * 1.1) / dx);
      if (wet[k]) up = Math.max(up, Us[k], 0.8 * jet[k]);
    }
    if (ne < 3) return null;
    L = nl ? L / nl : 0;
    Rr = nr ? Rr / nr : 0;
    return { L, R: Rr, U: Math.max(up, L, Rr), E: E0 / ne, H: H / ne };
  };
  const addObs = (i, j, r, top, real) => {
    if (j < cells(8) || j > NZ - cells(8) || i < 2 || i > NX - 3 || inFall(j)) return;
    if (obs.some((o) => Math.hypot(o.i - i, o.j - j) * dx < o.r + r * 0.8 + 0.6)) return;
    const p = probe(i, j, r);
    if (!p) return;
    const expo = ss(-0.9, 0.05, top - p.E);
    if (expo < 0.15) return;
    const lee = idx(i, j + (r + 2.5) / dx);
    if (!wet[lee] && !wet[idx(i + (r + 1) / dx, j + (r + 2) / dx)] && !wet[idx(i - (r + 1) / dx, j + (r + 2) / dx)])
      return;
    const R = key(i, j, 1201);
    const side = Math.abs(p.R - p.L) > 0.15 ? Math.sign(p.R - p.L) : R() < 0.5 ? -1 : 1;
    obs.push({
      i,
      j: rj(j),
      r,
      top: top - p.E,
      expo,
      U: p.U,
      H: p.H,
      side,
      R,
      real,
      asym: clamp(0.45 + 0.25 * R() + Math.abs(p.R - p.L) / Math.max(p.U, 0.5), 0.45, 0.9),
      force: expo * ss(0.5, 2.0, p.U) * (0.45 + 0.55 * ss(0.4, 1.6, r)),
    });
  };
  for (const [x, y, z, r] of C.boulders.filter((b) => b[3] >= 0.4).sort((a, b) => b[3] - a[3])) {
    const j = Math.floor((z - C.Z0) / dx);
    if (j < 0 || j >= NZ) continue;
    const i = (x - C.x0[j]) / dx - 0.5;
    let top = -1e9;
    for (let d = -1; d <= 1; d++) for (let e = -1; e <= 1; e++) top = Math.max(top, C.bed[idx(i + d, j + e)]);
    addObs(i, j, clamp(r * 0.9, 0.5, 2.8), Math.min(y + r, top + 0.3), 1);
  }
  {
    const seen = new Uint8Array(N);
    for (let k0 = NX; k0 < N - NX; k0++) {
      if (seen[k0] || (wet[k0] && h[k0] > 0.1)) continue;
      const j0 = (k0 / NX) | 0,
        i0 = k0 % NX;
      if (i0 <= C.lo[j0] + 1 || i0 >= C.hi[j0] - 1) continue;
      const st = [k0];
      seen[k0] = 1;
      let n = 0,
        sx = 0,
        sz = 0,
        edge = false,
        top = -1e9;
      while (st.length) {
        const k = st.pop(),
          i = k % NX,
          j = (k / NX) | 0;
        n++;
        sx += i;
        sz += j;
        top = Math.max(top, C.bed[k]);
        if (i <= C.lo[j] + 1 || i >= C.hi[j] - 1 || j < 1 || j > NZ - 2) {
          edge = true;
          continue;
        }
        for (const o of [1, -1, NX, -NX]) {
          const m = k + o;
          if (!seen[m] && !(wet[m] && h[m] > 0.1)) {
            seen[m] = 1;
            st.push(m);
          }
        }
      }
      const A = n * dx * dx;
      if (!edge && A > 0.6 && A < 30) addObs(sx / n, sz / n, clamp(Math.sqrt(A / 3.14), 0.5, 2.8), top, 1);
    }
  }
  const block = R1();
  for (const o of obs) block[o.j] += o.force * o.r * 2;
  const blockS = smooth1(block, cells(6)),
    disS = smooth1(dis, cells(4)),
    dropS = smooth1(drop, cells(2));
  const norm = (a) => {
    const s = Array.from(a)
      .filter((x) => x > 0)
      .sort((p, r) => p - r);
    const m = s[Math.floor(s.length * 0.9)] || 1;
    return Float64Array.from(a, (x) => Math.min(x / m, 1.5));
  };
  const dn = norm(disS),
    bn = norm(blockS),
    en = R1();
  for (let j = cells(10); j < NZ - cells(10); j++) {
    const dec = Math.max(0, UmS[j - cells(6)] - UmS[j + cells(5)]);
    const pinch = ss(0.95, 0.65, widS[j - cells(3)] / Math.max(widL[j], 1));
    en[j] =
      (0.9 * dn[j] +
        1.3 * Math.min(dropS[j], 1.2) +
        0.5 * Math.min(dec, 1.5) +
        0.6 * pinch +
        0.8 * bn[j] +
        0.25 * hash2(Math.floor((j * dx) / 6), 1, seed + 77)) *
      ss(0.012, 0.035, gS[j]) *
      ss(0.5, 1.2, UmS[j]);
    if (inFall(j, 14, 22)) en[j] = 0;
  }
  const enS = smooth1(en, cells(3)),
    order = [];
  for (let j = 1; j < NZ - 1; j++) if (enS[j] > 0.5 && enS[j] >= enS[j - 1] && enS[j] > enS[j + 1]) order.push(j);
  order.sort((a, b) => enS[b] - enS[a]);
  const rapids = [];
  for (const j of order) {
    const R = key(NX / 2, j, 1300),
      gap = 24 + 12 * R();
    if (rapids.some((o) => Math.abs(o.j - j) * dx < 0.5 * (gap + o.gap))) continue;
    rapids.push({ j, gap, R, e: enS[j], str: clamp(0.7 + 0.25 * enS[j], 0.75, 1.15) * cover });
  }
  for (let j = cells(10); j < NZ - cells(10); j += cells(2)) if (enS[j] > 0.25) order.push(j);
  order.sort((a, b) => enS[b] - enS[a]);
  for (const j of order)
    if (!rapids.some((o) => Math.abs(o.j - j) * dx < 27))
      rapids.push({ j, gap: 27, R: key(NX / 2, j, 1300), e: enS[j], str: 0.85 * cover });
  rapids.sort((a, b) => a.j - b.j);
  const zone = R1();
  for (const r of rapids)
    for (let j = rj(r.j - 14 / dx); j <= rj(r.j + 18 / dx); j++) {
      const d = (j - r.j) * dx;
      zone[j] = Math.max(zone[j], d < 0 ? ss(-14, -6, d) : ss(18, 8, d));
    }
  for (const f of C.falls)
    for (let j = f.b; j < rj(f.b + 45 / dx); j++) zone[j] = Math.max(zone[j], 0.8 * ss(45, 15, (j - f.b) * dx));
  const crest = F(),
    back = F(),
    train = F(),
    tongue = F(),
    stir = F();
  const put = (k, c, hp) => {
    if (!wet[k] || c <= 0.01) return;
    if (c > crest[k]) crest[k] = Math.min(c, 1);
    if (hp > heapB[k]) heapB[k] = hp;
  };
  for (const r of rapids) {
    const { j, R, str } = r,
      W = span(j),
      cz = j * dx;
    const U = clamp(Us[idx(axis[j], j)], 1.3, 3.5);
    const lam = clamp((2 * Math.PI * U * U) / G, 3.0, 5.0);
    const hw = clamp(0.16 * W, 1.6, 3.0),
      nw = 2 + Math.floor(R() * 1.6),
      skew = (R() < 0.5 ? -1 : 1) * (0.3 + 0.35 * R()),
      ph = R() * 50;
    let wsum = 0,
      woff = 0;
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i,
        o = (i - axis[j]) * dx;
      if (wet[k] && Math.abs(o) < 0.35 * W) {
        wsum += white[k];
        woff += white[k] * o;
      }
    }
    const shift = wsum > 0.5 ? (0.6 * woff) / wsum : (R() - 0.5) * 0.2 * W;
    for (let jj = rj((cz - 8) / dx); jj <= rj((cz + lam * nw + 8) / dx); jj++)
      for (let i = 1; i < NX - 1; i++) {
        const k = jj * NX + i;
        if (!wet[k]) continue;
        const b = (i - axis[jj]) * dx - shift,
          e = b / hw;
        if (Math.abs(e) > 1.8) continue;
        const a = jj * dx - cz - skew * b - 0.8 * e * e + 2.4 * (vnoise(b / 3 + ph, 1, seed + 1409) - 0.5);
        const across = Math.exp(-e * e * 1.3) * ss(0.15, 0.5, h[k]);
        for (let n = 0; n < nw; n++) {
          const d = a - n * lam * (1 + 0.1 * n),
            amp = Math.pow(0.68, n);
          const gapN = ss(0.3 + 0.08 * n, 0.55 + 0.08 * n, vnoise(b / 2.6 + ph + n * 7, n, seed + 1410));
          const fing = 0.3 + 1.3 * nz(k, 1.2, 3, 1413);
          const g = Math.exp(-((d < 0 ? d / 1.5 : d / 2.2) ** 2)) * across * fing * (n ? gapN : 0.15 + 0.85 * gapN);
          if (g > 0.04) {
            put(k, 0.62 * str * amp * g, 0.4 * g * amp);
            back[k] = Math.max(back[k], sat(g * 1.5) * amp);
          }
          train[k] += 0.22 * amp * across * Math.exp(-((d / 1.3) ** 2));
        }
      }
  }
  for (const o of obs) {
    const { i, j, r, R, side, U } = o;
    const s = o.expo * ss(0.8, 2.8, U) * (0.45 + 0.55 * ss(0.5, 1.8, r)) * (0.55 + 0.45 * zone[j]) * cover;
    if (s < 0.08) continue;
    const ph = R() * 60,
      L = clamp((2.5 + 2.5 * r) * (0.6 + 0.25 * U), 3, 10),
      th = 0.5 + 0.22 * r;
    let ci = i;
    for (let jj = rj(j - (r + 2 * th) / dx); jj < rj(j + (r + L) / dx); jj++) {
      const a = (jj - j) * dx,
        f = sat((a - r * 0.5) / L),
        kc = idx(ci, jj);
      if (a > r && wet[kc]) ci += clamp(bu[kc] / Math.max(bv[kc], 0.8), -0.4, 0.4);
      const m = Math.ceil((r + 3) / dx);
      for (let c = Math.max(1, Math.floor(ci - m)); c < Math.min(NX - 1, ci + m); c++) {
        const k = jj * NX + c;
        if (!wet[k]) continue;
        const x = (c - ci) * dx,
          wgt = x * side > 0 ? 1 : 1 - 0.5 * o.asym;
        let g;
        if (a < 0) {
          const d = Math.hypot(x, a),
            e = (d - r) / th;
          g = Math.exp(-e * e * (e < 0 ? 0.3 : 1)) * (0.6 + (0.4 * -a) / Math.max(d, 1e-3));
        } else {
          const arm = r * (0.9 - 0.8 * ss(0, 2.5 * r + 1, a)),
            e = (Math.abs(x) - arm) / (th + 0.12 * a);
          g = Math.exp(-e * e) * Math.pow(1 - f, 0.8);
        }
        g *= wgt * (0.7 + 0.6 * vnoise(ph + x / 1.5, a / 2.5, seed + 1501));
        stir[k] = Math.max(stir[k], sat(g * (0.4 + s)));
        put(k, 0.42 * s * g, 0.25 * s * g);
      }
    }
  }
  const rest = R1();
  for (const r of rapids)
    for (let j = rj(r.j - 16 / dx); j <= rj(r.j + 20 / dx); j++) {
      const d = (j - r.j) * dx;
      rest[j] = Math.max(rest[j], d < 0 ? ss(-16, -7, d) : ss(26, 13, d));
    }
  const near = blur(
    Float32Array.from(white, (w, k) => Math.max(w, crest[k])),
    NX,
    NZ,
    cells(3),
    cells(6),
    wet,
    2,
  );
  const quiet = F();
  const pool = (j) => {
    let p = 0;
    for (const f of C.falls) p = Math.max(p, ss(-24, -14, (j - f.a) * dx) * ss(70, 40, (j - f.b) * dx));
    return p;
  };
  const poolR = Float64Array.from({ length: NZ }, (_, j) => pool(j));
  const comb = carry(crest, LIFE.churn, 1, 0.08, 1, 41, 2.5);
  for (let j = 0; j < NZ; j++) {
    const tw = clamp(0.26 * span(j), 2, 5.5);
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      if (!wet[k]) continue;
      const e = ((i - axis[j]) * dx) / tw;
      tongue[k] = Math.exp(-e * e) * (1 - poolR[j]);
      const lull = (1 - rest[j]) * (0.3 + 0.7 * tongue[k]) * (0.7 + 0.6 * nz(k, 6, 10, 1450)) * (1 - poolR[j]);
      const c = Math.max(crest[k], 0.55 * comb[k]) * (0.6 + 0.4 * ss(0.05, 0.3, h[k]));
      white[k] = sat(Math.max(white[k] * mix(1.05 - 0.45 * sat(lull), 1, poolR[j]), c));
      trail[k] = Math.max(trail[k] * (1 - 0.5 * sat(lull)), c);
      quiet[k] =
        Math.max(sat(lull), (1 - ss(0.03, 0.14, near[k])) * 0.8) * (1 - poolR[j]) * (1 - ss(0.2, 0.6, white[k]));
    }
  }
  const mean = (level[0] - level[NZ - 1]) / (NZ * dx);
  if (C.riffles !== 0 && (C.riffles || (!C.falls.length && mean > 0.006 && mean < 0.04))) {
    const z = layRiffles(E, { axis, loS, hiS, obs, back, train, stir, quiet, tongue, poolR, UmS }, C.riffles || {});
    for (let j = 0; j < NZ; j++) P.slope[j] += 0.035 * z[j];
  }
  return {
    back: blur(back, NX, NZ, 1, 1, wet),
    train,
    tongue,
    stir,
    quiet: blur(quiet, NX, NZ, cells(2), cells(4), wet, 1),
    poolR,
  };
}
