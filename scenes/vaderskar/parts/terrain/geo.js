import { sat, clamp, mix, ss, rng, hash, boxBlur, camBasis, unproject, project } from './util.js';
import { buildAuthored } from './authored.js';

export const ICE = [0.45, 0.893];

function makeNoise(seed) {
  const R = rng(seed),
    P = new Uint16Array(512),
    G = new Float32Array(512);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = (R() * (i + 1)) | 0;
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
  for (let i = 0; i < 256; i++) {
    const a = ((i + R()) / 256) * 6.2831853;
    G[i * 2] = Math.cos(a);
    G[i * 2 + 1] = Math.sin(a);
  }
  const n2 = (x, y) => {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      fx = x - xi,
      fy = y - yi,
      X = xi & 255,
      Y = yi & 255;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
      v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const p0 = P[X],
      p1 = P[X + 1];
    let g = P[p0 + Y] << 1;
    const a = G[g] * fx + G[g + 1] * fy;
    g = P[p1 + Y] << 1;
    const b = G[g] * (fx - 1) + G[g + 1] * fy;
    g = P[p0 + Y + 1] << 1;
    const c = G[g] * fx + G[g + 1] * (fy - 1);
    g = P[p1 + Y + 1] << 1;
    const d = G[g] * (fx - 1) + G[g + 1] * (fy - 1);
    const ab = a + (b - a) * u;
    return (ab + (c + (d - c) * u - ab) * v) * 1.6;
  };
  const fbm = (x, y, o = 4, gain = 0.5) => {
    let s = 0,
      a = 0.5,
      n = 0;
    for (let i = 0; i < o; i++) {
      s += a * n2(x, y);
      n += a;
      a *= gain;
      const t = 1.62 * x - 1.21 * y + 5.31;
      y = 1.21 * x + 1.62 * y - 2.77;
      x = t;
    }
    return s / n;
  };
  return { n2, fbm };
}

function siteFields(L, ctl, nz, grain) {
  const { n, cell, x0, z0, H, C } = ctl,
    N2 = n * n;
  const Hc = H.map((v) => Math.max(v, -4));
  const B = boxBlur(Hc, n, 8 / cell, 2),
    B2 = boxBlur(Hc, n, 25 / cell, 2);
  const gx = new Float32Array(N2),
    gz = new Float32Array(N2),
    rough = new Float32Array(N2),
    shore = new Float32Array(N2),
    act = new Float32Array(N2),
    rock = new Float32Array(N2),
    corr = new Float32Array(N2);
  const jx = Math.cos(grain),
    jz = Math.sin(grain);
  const land = new Float32Array(N2);
  for (let k = 0; k < N2; k++) land[k] = H[k] > 0 ? 1 : 0;
  const landW = boxBlur(land, n, 30 / cell, 2),
    washed = new Float32Array(N2);
  const e = 2;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        x = x0 + (i + 0.5) * cell,
        z = z0 + (j + 0.5) * cell;
      const a = (B[j * n + Math.min(n - 1, i + e)] - B[j * n + Math.max(0, i - e)]) / (2 * e * cell);
      const b = (B[Math.min(n - 1, j + e) * n + i] - B[Math.max(0, j - e) * n + i]) / (2 * e * cell);
      gx[k] = a;
      gz[k] = b;
      const sl = Math.hypot(a, b),
        h = H[k];
      washed[k] = (1 - ss(0.04, 0.2, landW[k])) * (1 - ss(1.5, 3, h));
      if (h < -8) continue;
      const u = x * jx + z * jz,
        v = -x * jz + z * jx;
      const c = ss(0.05, 0.4, nz.fbm(u / 90 + 7, v / 28, 3));
      corr[k] = c;
      const reg = nz.fbm(x / 70 - 40, z / 70 + 10, 3);
      const lee = sat(-(a * ICE[0] + b * ICE[1]) * 8);
      shore[k] = 1 - ss(1.2, 3.5, h);
      const high = ss(5.5, 9.5, h) * ss(-0.5, 1.5, B[k] - B2[k] + 1);
      rough[k] = sat(0.2 + reg * 0.6 + ss(0.05, 0.16, sl) * 0.4 + lee * 0.15 + high * 0.5 + c * 0.3 + shore[k] * 0.25);
      rock[k] = Math.max(ctl.rockS[k], shore[k]);
      act[k] = ss(0.15, 0.6, rock[k]) * ss(-3, -0.5, h);
    }
  return { B, B2, gx, gz, rough, shore, act, rock, corr, washed };
}

export function buildGeology(L, ctl, P = {}, given = null) {
  const t0 = performance.now();
  const grain = P.grain ?? -0.62,
    seed = P.seed || 17,
    nz = makeNoise(seed);
  if (given) return geology(ctl, P, given.S, given.A, nz, grain, seed, t0);
  const S = siteFields(L, ctl, nz, grain);
  const A = authored(L, ctl, S, grain, nz);
  S.calm = new Float32Array(ctl.n * ctl.n);
  S.lift = new Float32Array(ctl.n * ctl.n);
  S.rockB = new Float32Array(ctl.n * ctl.n);
  S.toneB = new Float32Array(ctl.n * ctl.n);
  S.kind = new Float32Array(ctl.n * ctl.n);
  S.lichB = new Float32Array(ctl.n * ctl.n);
  S.ampB = new Float32Array(ctl.n * ctl.n);
  for (const Z of A.zones)
    for (let j = 0; j < ctl.n; j++)
      for (let i = 0; i < ctl.n; i++) {
        const k = j * ctl.n + i,
          x = ctl.x0 + (i + 0.5) * ctl.cell,
          z = ctl.z0 + (j + 0.5) * ctl.cell,
          w = Z.w(x, z, ctl.H[k]);
        if (w <= 0) continue;
        if (Z.rough !== undefined) S.rough[k] = mix(S.rough[k], Z.rough, w);
        if (Z.calm) S.calm[k] = Math.max(S.calm[k], Z.calm * w);
        if (Z.lift) S.lift[k] += Z.lift * w;
        if (Z.rock) S.rockB[k] += Z.rock * w;
        if (Z.tone) S.toneB[k] += Z.tone * w;
        if (Z.lich) S.lichB[k] += Z.lich * w;
        if (Z.amp) S.ampB[k] = Math.max(S.ampB[k], Z.amp * w);
        if (Z.washed) S.washed[k] = Math.max(S.washed[k], Z.washed * w);
        if (Z.kind && w > 0.5) S.kind[k] = Z.kind;
      }
  return geology(ctl, P, S, A, nz, grain, seed, t0);
}

function geology(ctl, P, S, A, nz, grain, seed, t0) {
  const amp = P.geoAmp ?? 1;
  function raster(x0, z0, size, n, base, opt = {}) {
    const N2 = n * n,
      t = size / n,
      R = rng(seed + (opt.salt || 0));
    const rr = (a, b) => a + (b - a) * R(),
      gs = () => (R() + R() + R() + R() - 2) * 1.7;
    const O = new Float32Array(N2),
      JD = new Float32Array(N2).fill(4),
      VEG = new Float32Array(N2),
      TONE = new Float32Array(N2),
      FOOT = new Float32Array(N2),
      LIP = new Float32Array(N2),
      RGH = new Float32Array(N2),
      BIAS = new Float32Array(N2);
    const NT = new Float32Array(8192);
    for (let i = 0; i < 8192; i++) NT[i] = R() * 2 - 1;
    const n1 = (x) => {
      const i = Math.floor(x),
        f = x - i,
        a = NT[i & 8191];
      return a + (NT[(i + 1) & 8191] - a) * f * f * (3 - 2 * f);
    };
    const l1 = (x) => {
      const i = Math.floor(x),
        f = x - i,
        a = NT[i & 8191];
      return a + (NT[(i + 1) & 8191] - a) * f;
    };
    const sets = [
      [grain, 1.0],
      [grain + 1.35, 0.7],
      [grain + 0.65, 0.35],
      [grain - 0.8, 0.2],
    ];
    const bc = new Float32Array(N2);
    for (let k = 0; k < N2; k++) bc[k] = Math.max(base[k], -3);
    const B = boxBlur(bc, n, 2.5 / t, 2);
    const RG = new Float32Array(N2),
      SH = new Float32Array(N2),
      skip = opt.skip;
    const AX = new Float64Array(n);
    for (let i = 0; i < n; i++) AX[i] = i * t;
    const sh = (n & (n - 1)) === 0 ? 31 - Math.clz32(n) : 0,
      lo1 = n - 1;
    const X = sh ? (k) => AX[k & lo1] : (k) => AX[k % n],
      Z = sh ? (k) => AX[k >>> sh] : (k) => AX[(k / n) | 0];
    let cnt = 0;
    const use = new Uint8Array(N2);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        if (base[k] < -2.5) continue;
        const x = x0 + (i + 0.5) * t,
          z = z0 + (j + 0.5) * t;
        if (skip && skip(x, z)) continue;
        RG[k] = ctl.at(S.rough, x, z) * (0.3 + 0.7 * ctl.at(S.act, x, z));
        SH[k] = ctl.at(S.shore, x, z);
        use[k] = 1;
        cnt++;
      }
    const root = new Int32Array(cnt);
    cnt = 0;
    for (let k = 0; k < N2; k++) if (use[k]) root[cnt++] = k;
    const prof = new Float32Array(32768),
      act = new Float32Array(32768),
      wid = new Float32Array(32768),
      rnd = new Float32Array(32768);
    const U = new Float32Array(N2),
      PI = new Int32Array(N2),
      FADE = new Float32Array(N2).fill(1);
    const spare = new Int32Array(cnt),
      ext = new Float64Array(2);
    let leaves = 0;
    const W = { n, t, X, Z, B, RG, SH, O, JD, VEG, TONE, FOOT, LIP, BIAS, U, PI, FADE, prof, act, wid, rnd, spare };
    const stats = (Ls) => cutStats(W, Ls);
    const BRK = new Float32Array(N2);
    const leaf = (Ls, M) => {
      leaves++;
      const bk = M.mass && M.kind === 2 ? 1 : 0;
      for (let q = 0; q < Ls.length; q++) {
        RGH[Ls[q]] = M.rgh;
        BRK[Ls[q]] = bk;
      }
    };
    const minSize = Math.max(opt.minSize || 1.8, t * 8);
    const split = (Ls, M) => {
      const m = Ls.length;
      if (m < 32) return leaf(Ls, M);
      const St = stats(Ls),
        sz = Math.sqrt(m) * t;
      if (!M.mass && sz < M.massAt) {
        const rgh = sat(St.r * 1.1 + gs() * 0.15);
        const forced = ctl.at(S.kind, x0 + St.cx, z0 + St.cz) | 0;
        const kind = forced ? forced - 1 : rgh < 0.3 ? 0 : rgh < 0.62 ? (R() < 0.75 ? 1 : 2) : R() < 0.7 ? 2 : 1;
        const bold = ctl.at(S.ampB, x0 + St.cx, z0 + St.cz);
        M = {
          ...M,
          mass: true,
          rgh,
          kind,
          bold,
          dom: R() < 0.7 ? 0 : R() < 0.8 ? 1 : 2,
          stop: bold > 0.4 ? rr(2.8, 5.5) : kind === 0 ? rr(14, 30) : kind === 1 ? rr(6, 13) : rr(2.6, 5),
          dir: R() < 0.5 ? 1 : -1,
          dip: rr(0.015, 0.04),
          flat: 0,
        };
      }
      if (M.mass && (sz < minSize || sz < M.stop * Math.exp(gs() * 0.6))) return leaf(Ls, M);
      const st = Math.max(1, m >> 8);
      let bs = -1,
        A0 = 0,
        lo = 0,
        hi = 0,
        si = 0;
      for (let s = 0; s < sets.length; s++) {
        const a = sets[s][0] + M.turn + gs() * (M.kind === 2 ? 0.25 : sz < 10 ? 0.16 : 0.1),
          nx = -Math.sin(a),
          nz2 = Math.cos(a);
        extent(W, Ls, st, nx, nz2, ext);
        const l = ext[0],
          h = ext[1];
        let w = sets[s][1];
        if (M.mass && M.kind === 1) w = s === M.dom ? 3 : w * 0.6;
        if (M.mass && M.kind === 2) w = 0.6 + w;
        const sc = w * (h - l) * (0.4 + R());
        if (sc > bs) {
          bs = sc;
          A0 = a;
          lo = l;
          hi = h;
          si = s;
        }
      }
      const span = hi - lo,
        dx = Math.cos(A0),
        dz = Math.sin(A0),
        nx = -dz,
        nz2 = dx;
      if (span < t * 10) return leaf(Ls, M);
      const c = lo + span * (sz > 80 ? rr(0.35, 0.65) : rr(0.22, 0.78)),
        ph = R() * 6000;
      extent(W, Ls, st, dx, dz, ext);
      let smin = ext[0],
        smax = ext[1];
      const clen = smax - smin,
        marg = clen * 0.15 + t * 10;
      smin -= marg;
      smax += marg;
      const np = Math.min(32768, Math.ceil(((smax - smin) / t) * 2) + 2),
        ps = (np - 1) / (smax - smin);
      const wob = Math.min(span * 0.08, 3),
        jogs = [];
      const nj = Math.min(10, (R() * 2.5 + clen / 14) | 0);
      for (let i = 0; i < nj; i++) jogs.push([rr(smin, smax), gs() * Math.min(1.4, span * 0.06), rr(0.8, 2.5)]);
      const rgh = M.mass ? M.rgh : St.r,
        pre = !M.mass,
        kind = M.kind;
      const sc = Math.min(sz, 24);
      let live, step, open, vis, tilt, flat;
      if (pre) {
        live = sz < 120 && R() < 0.75;
        step = live && R() < 0.6 ? rr(0.2, 0.5) * (0.4 + rgh) : 0;
        open = live && R() < 0.3 ? rr(0.2, 0.45) : 0;
        vis = live ? 1 : 0;
        tilt = 0.006;
        flat = 0;
      } else {
        live = R() < (kind === 0 ? 0.6 : kind === 1 ? 0.8 : 0.9);
        const g = kind === 0 ? 0.25 : kind === 1 ? 0.5 : 0.6;
        step = live
          ? g *
            (0.35 + 0.75 * rgh) *
            (0.5 + sc * 0.035) *
            (0.3 + 1.3 * R() * R()) *
            (kind === 1 && si === M.dom ? 1.3 : 0.9)
          : 0;
        if (live && R() < (kind === 2 ? 0.2 : 0.35)) step *= 0.1;
        open = live && R() < (kind === 2 ? 0.4 : sz > 8 ? 0.35 : 0.2) ? rr(0.1, 0.4) * (0.6 + rgh) : 0;
        if (live && St.sh > 0.5 && sz > 8 && R() < 0.1) open = rr(0.5, 0.9);
        vis = live ? (R() < (kind === 2 ? 0.5 : 0.55) ? rr(0.5, 1) : 0.2) : 0;
        tilt = kind === 0 ? 0.008 : kind === 1 ? 0.018 : 0.06;
        flat = M.flat ? 0 : kind === 0 ? 0.25 : 0.45;
      }
      const bold = M.bold || 0;
      if (bold > 0) {
        step *= 1 + bold * 0.9;
        tilt *= 1 + bold * 2.5;
        if (live && R() < 0.35 * bold) open = Math.max(open, rr(0.15, 0.4));
        if (live) vis = Math.max(vis, 0.8);
      }
      step *= amp;
      const full = !pre && (kind === 2 ? R() < 0.6 : sz < 8 ? R() < 0.5 : R() < 0.25);
      const a0 = rr(-0.3, 0.4),
        a1 = a0 + rr(0.5, 1.0),
        segL = rr(10, 24);
      const worn = R() < (kind === 2 ? 0.75 - bold * 0.4 : pre ? 0.6 : 0.45);
      const rise0 = Math.max(t * 3, 0.4 + step * 0.9) * (worn ? rr(1.8, 3.5) : 1);
      const w1 = span * 0.8 + 4,
        w2 = Math.min(9, span * 0.25 + 1),
        wb2 = Math.min(0.5, wob * 0.5),
        cl = Math.max(clen, 1),
        seen = vis > 0.3 || open > 0;
      for (let i = 0; i < np; i++) {
        const s = smin + i / ps;
        let jg = 0;
        for (let q = 0; q < jogs.length; q++) {
          const J = jogs[q];
          jg += J[1] * sat((s - J[0]) / J[2]);
        }
        prof[i] = c + jg + wob * n1(s / w1 + ph) + wb2 * l1(s / w2 + ph + 700);
        if (!live) {
          act[i] = 0;
          continue;
        }
        const f = (s - smin - marg) / cl;
        let e = full ? 1 : ss(a0, a0 + 0.18, f) * ss(a1, a1 - 0.18, f);
        if (pre) e *= ss(0.0, 0.4, n1(s / segL + ph + 1500));
        act[i] = e;
        if (seen) wid[i] = 0.4 + 0.9 * sat(0.5 + 0.7 * n1(s / 3.5 + ph + 3500));
        rnd[i] = rise0 * (0.7 + 0.6 * sat(0.5 + n1(s / 5 + ph + 4500)));
      }
      const na = halve(W, Ls, dx, dz, nx, nz2, smin, ps, np),
        nb = m - na;
      if (na < 16 || nb < 16) return leaf(Ls, M);
      const LA = Ls.subarray(0, na),
        LB = Ls.subarray(na, m);
      const SA = stats(LA),
        SB = stats(LB);
      if (live) {
        const along = nx * ICE[0] + nz2 * ICE[1],
          gAcross = St.gx * nx + St.gz * nz2;
        let hiSide = gAcross * 8 - along * 0.5 + gs() * (kind === 2 ? 0.9 : 0.4) > 0 ? 1 : -1;
        if (kind === 1 && si === M.dom && Math.abs(gAcross) < 0.05) hiSide = M.dir;
        const share = clamp(0.55 - St.co * 0.4, 0.15, 0.9);
        const mk = (Q, sg) => {
          const isHi = sg === hiSide;
          let tx = gs() * tilt,
            tz = gs() * tilt;
          if (kind === 1 && !pre) {
            tx -= nx * hiSide * M.dip * 0.5;
            tz -= nz2 * hiSide * M.dip * 0.5;
          }
          const keep = 0.5;
          return {
            cx: Q.cx,
            cz: Q.cz,
            ch: Q.ch,
            gx: Q.gx * keep,
            gz: Q.gz * keep,
            tx,
            tz,
            lift: (isHi ? share : share - 1) * step,
            tone: gs() * (kind === 2 ? 0.35 + bold * 0.5 : pre ? 0.5 : 0.25),
            bias: gs() * (pre ? 0.6 : 0.35 + bold * 0.6),
          };
        };
        const DA = mk(SA, -1),
          DB = mk(SB, 1);
        const DH = hiSide > 0 ? DB : DA,
          DL = hiSide > 0 ? DA : DB;
        const lim = (pre ? 0.3 : 0.15 + 0.3 * rgh + bold * 0.4) * Math.min(1, 0.4 + sz / 12 + bold * 0.4);
        const soft = Math.max(rise0 * 1.3 + 0.1, Math.min(span * 0.35, 8));
        const grooveD = Math.min(0.9 - bold * 0.4, open * (kind === 2 ? 1.1 : 0.7));
        const vegK = rr(0.3 + bold * 0.4, 1),
          shoulder = kind === 2 && !pre ? Math.min(2.2, 0.5 + sz * 0.12) : 0;
        const shD = shoulder ? (0.1 + 0.25 * rgh) * rr(0.4, 1.3) * amp * (1 + bold * 0.3) : 0;
        carve(
          W,
          Ls,
          na,
          DH,
          DL,
          { hiSide, soft, worn, flat, lim, step, shoulder, shD, vis, open, grooveD, vegK },
          Math.min(4, Math.max(1.2, span * 0.2)),
          step > 0.15 ? 0.8 : 0.3,
        );
      }
      const fw = Math.min(4, Math.max(1.2, span * 0.2));
      if (!live) fade(W, Ls, fw, step > 0.15 ? 0.8 : 0.3);
      const child = () => {
        const C = { ...M, turn: clamp(M.turn + gs() * (pre ? 0.1 : 0.04), -0.3, 0.3) };
        if (pre) {
          C.massAt = rr(16, 55);
          return C;
        }
        if (live && flat) C.flat = 1;
        if (live && kind !== 2 && R() < 0.07) {
          C.kind = 2;
          C.stop = rr(2.4, 4);
          C.rgh = sat(M.rgh + 0.3);
        }
        if (live && kind === 2 && R() < 0.12 && !bold) {
          C.kind = 1;
          C.stop = rr(6, 10);
        }
        return C;
      };
      const CA = child(),
        CB = child();
      split(LA, CA);
      split(LB, CB);
    };
    if (root.length) split(root, { mass: false, massAt: 40, turn: 0, rgh: 0.3, kind: 0, flat: 0 });
    const AU = new Float32Array(N2);
    const out = { O, BRK, A: AU, JD, VEG, TONE, FOOT, LIP, RGH, BIAS, B, base, leaves, x0, z0, size, n, cell: t };
    const tgt = { ...out, O: AU, G: O };
    for (const f of A.features) stampFeature(tgt, f, n1, l1);
    for (const f of A.shapes || []) f(out, nz);
    return out;
  }
  return { S, A, raster, nz, ms: performance.now() - t0 };
}

function cutStats(G, Ls) {
  const { B, RG, SH, O, X, Z } = G;
  const m = Ls.length,
    st = Math.max(1, m >> 7);
  let cx = 0,
    cz = 0,
    ch = 0,
    r = 0,
    sh = 0,
    c = 0,
    co = 0;
  for (let q = 0; q < m; q += st) {
    const k = Ls[q];
    cx += X(k);
    cz += Z(k);
    ch += B[k];
    r += RG[k];
    sh += SH[k];
    co += O[k];
    c++;
  }
  cx /= c;
  cz /= c;
  ch /= c;
  r /= c;
  sh /= c;
  co /= c;
  let sxx = 0,
    sxz = 0,
    szz = 0,
    sxh = 0,
    szh = 0;
  for (let q = 0; q < m; q += st) {
    const k = Ls[q],
      x = X(k) - cx,
      z = Z(k) - cz,
      h = B[k] - ch;
    sxx += x * x;
    sxz += x * z;
    szz += z * z;
    sxh += x * h;
    szh += z * h;
  }
  const det = sxx * szz - sxz * sxz + 1e-3;
  let gx = (sxh * szz - szh * sxz) / det,
    gz = (szh * sxx - sxh * sxz) / det;
  const gl = Math.hypot(gx, gz);
  if (gl > 0.5) {
    gx *= 0.5 / gl;
    gz *= 0.5 / gl;
  }
  return { cx, cz, ch, r, sh, gx, gz, co };
}

function extent({ X, Z }, Ls, st, nx, nz2, out) {
  const m = Ls.length;
  let l = 1e9,
    h = -1e9;
  for (let q = 0; q < m; q += st) {
    const k = Ls[q],
      u = X(k) * nx + Z(k) * nz2;
    if (u < l) l = u;
    if (u > h) h = u;
  }
  out[0] = l;
  out[1] = h;
}

function halve({ X, Z, U, PI, prof, spare }, Ls, dx, dz, nx, nz2, smin, ps, np) {
  const m = Ls.length;
  let na = 0,
    nb = 0;
  for (let q = 0; q < m; q++) {
    const k = Ls[q],
      x = X(k),
      z = Z(k),
      s = x * dx + z * dz;
    const pi = Math.max(0, Math.min(np - 1, ((s - smin) * ps) | 0));
    const u = x * nx + z * nz2 - prof[pi];
    U[k] = u;
    PI[k] = pi;
    if (u < 0) Ls[na++] = k;
    else spare[nb++] = k;
  }
  for (let q = 0; q < nb; q++) Ls[na + q] = spare[q];
  return na;
}

function ev(D, x, z, b, flat, lim) {
  const ex = x - D.cx,
    ez = z - D.cz;
  let v = D.tx * ex + D.tz * ez;
  if (flat) v += (D.ch + D.gx * ex + D.gz * ez - b) * flat;
  return D.lift + lim * Math.tanh(v / lim);
}

function farSide(W, Ls, q0, q1, D, flat, lim, reach) {
  const { X, Z, B, O, TONE, BIAS, U, FADE } = W;
  const { cx, cz, ch, gx, gz, tx, tz, lift, tone, bias } = D;
  if (flat)
    for (let q = q0; q < q1; q++) {
      const k = Ls[q];
      if (Math.abs(U[k]) <= reach) continue;
      const ex = X(k) - cx,
        ez = Z(k) - cz,
        fd = FADE[k];
      let v = tx * ex + tz * ez;
      v += (ch + gx * ex + gz * ez - B[k]) * flat;
      O[k] += (lift + lim * Math.tanh(v / lim)) * fd;
      TONE[k] += tone * fd;
      BIAS[k] += bias * fd;
    }
  else
    for (let q = q0; q < q1; q++) {
      const k = Ls[q];
      if (Math.abs(U[k]) <= reach) continue;
      const fd = FADE[k],
        v = tx * (X(k) - cx) + tz * (Z(k) - cz);
      O[k] += (lift + lim * Math.tanh(v / lim)) * fd;
      TONE[k] += tone * fd;
      BIAS[k] += bias * fd;
    }
}

function carve(W, Ls, na, DH, DL, K, fw, keep) {
  const { t, X, Z, B, O, JD, VEG, TONE, FOOT, LIP, BIAS, U, PI, FADE, act, wid, rnd } = W;
  const { hiSide, soft, worn, flat, lim, step, shoulder, shD, vis, open, grooveD, vegK } = K;
  const m = Ls.length,
    seen = vis > 0.3 || open > 0,
    reach = soft < 1e9 ? Math.max(soft, 5, fw) : Infinity;
  farSide(W, Ls, 0, na, hiSide < 0 ? DH : DL, flat, lim, reach);
  farSide(W, Ls, na, m, hiSide > 0 ? DH : DL, flat, lim, reach);
  for (let q = 0; q < m; q++) {
    const k = Ls[q],
      u = U[k];
    if (Math.abs(u) > reach) continue;
    const pi = PI[k],
      ad = u < 0 ? -u : u,
      fm = act[pi];
    const s = u * hiSide,
      rise = rnd[pi];
    let w;
    if (ad > soft) w = s > 0 ? 1 : 0;
    else {
      const r = sat((s + rise * 0.25) / rise);
      const hard = worn ? 1 - (1 - r) * (1 - r) : r * r * (3 - 2 * r);
      w = fm >= 1 ? hard : mix(ss(-soft, soft, s), hard, fm);
    }
    const x = X(k),
      z = Z(k),
      b = B[k];
    let v, tn, bi;
    if (w >= 1) {
      v = ev(DH, x, z, b, flat, lim);
      tn = DH.tone;
      bi = DH.bias;
    } else if (w <= 0) {
      v = ev(DL, x, z, b, flat, lim);
      tn = DL.tone;
      bi = DL.bias;
    } else {
      v = mix(ev(DL, x, z, b, flat, lim), ev(DH, x, z, b, flat, lim), w);
      tn = mix(DL.tone, DH.tone, w);
      bi = mix(DL.bias, DH.bias, w);
    }
    const fd = FADE[k];
    O[k] += v * fd;
    TONE[k] += tn * fd;
    BIAS[k] += bi * fd;
    if (ad < fw) {
      const f = Math.max(ss(0, fw, ad), fm * keep);
      if (f < fd) FADE[k] = f;
    }
    if (fm <= 0.01 || ad > 5) continue;
    const sk = sat(step * fm * 2);
    if (shoulder && ad < shoulder) {
      const e = 1 - ad / shoulder;
      O[k] -= shD * fm * fd * e * e * (s > 0 ? 1 : 0.6);
    }
    if (s > 0) {
      const lp = sat(s / rise) * (1 - ss(rise, rise + 1.5, s)) * sk;
      if (lp > LIP[k]) LIP[k] = lp;
    } else {
      const ft = (1 - ss(0, 0.8 + step * 3, ad)) * sk;
      if (ft > FOOT[k]) FOOT[k] = ft;
    }
    if (seen) {
      const hw = open * fm * wid[pi] * 0.5;
      const dd = ad - hw + (1 - fm) * 1.5 + (1 - vis) * 0.08;
      if (dd < JD[k]) JD[k] = dd;
      if (ad < 3) {
        const cw = Math.max(hw, t * 0.7);
        O[k] -= grooveD * fm * fd * (1 - ss(cw * 0.3, cw + t * 2.5 + hw, ad)) * Math.min(1, 0.3 + hw / t);
        if (open > 0) {
          const vg = vegK * fm * sat(hw * 5) * (1 - ss(hw, hw + 0.25 + t, ad));
          if (vg > VEG[k]) VEG[k] = vg;
        }
      }
    }
  }
}

function fade({ U, PI, FADE, act }, Ls, fw, keep) {
  const m = Ls.length;
  for (let q = 0; q < m; q++) {
    const k = Ls[q],
      ad = Math.abs(U[k]);
    if (ad < fw) {
      const f = Math.max(ss(0, fw, ad), act[PI[k]] * keep);
      if (f < FADE[k]) FADE[k] = f;
    }
  }
}

function stampFeature(G, f, n1, l1) {
  const { n, cell: t, x0, z0, O, JD, VEG, FOOT, LIP } = G;
  const P = f.pts,
    m = P.length - 1;
  let total = 0;
  const acc = [0];
  for (let s = 0; s < m; s++) {
    total += Math.hypot(P[s + 1][0] - P[s][0], P[s + 1][1] - P[s][1]);
    acc.push(total);
  }
  const reach = Math.max(f.reach || 0, (f.w || 0) * 2 + 3, f.front || 0);
  let bx0 = 1e9,
    bz0 = 1e9,
    bx1 = -1e9,
    bz1 = -1e9;
  for (const [x, z] of P) {
    bx0 = Math.min(bx0, x);
    bx1 = Math.max(bx1, x);
    bz0 = Math.min(bz0, z);
    bz1 = Math.max(bz1, z);
  }
  const i0 = Math.max(0, ((bx0 - reach - x0) / t) | 0),
    i1 = Math.min(n - 1, ((bx1 + reach - x0) / t) | 0),
    j0 = Math.max(0, ((bz0 - reach - z0) / t) | 0),
    j1 = Math.min(n - 1, ((bz1 + reach - z0) / t) | 0);
  const ph = f.ph ?? ((P[0][0] * 7.1 + P[0][1] * 3.3) % 1000) + 2000,
    rise = Math.max(f.rise || 0.4, t * 1.3);
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const x = x0 + (i + 0.5) * t,
        z = z0 + (j + 0.5) * t;
      let bd = 1e9,
        bu = 0,
        side = 1;
      for (let s = 0; s < m; s++) {
        const ax = P[s][0],
          az = P[s][1],
          ex = P[s + 1][0] - ax,
          ez = P[s + 1][1] - az,
          L2 = ex * ex + ez * ez,
          Ls = acc[s + 1] - acc[s];
        const q = sat(((x - ax) * ex + (z - az) * ez) / L2),
          d = Math.hypot(x - ax - ex * q, z - az - ez * q);
        if (d < bd) {
          bd = d;
          bu = acc[s] + q * Ls;
          side = ex * (z - az) - ez * (x - ax) > 0 ? 1 : -1;
        }
      }
      if (bd > reach) continue;
      const u = bu / total,
        k = j * n + i;
      const env = ss(0, f.t0 ?? 0.2, u) * ss(1, 1 - (f.t1 ?? 0.2), u);
      const sd = bd * side * (f.side || 1) - (f.jog ?? 0.4) * l1(bu / 3 + ph) * 1.5;
      const hv = 1 + 0.25 * n1(bu / 6 + ph + 500);
      if (f.clear) G.G[k] *= 1 - f.clear * env * (1 - ss(reach * 0.5, reach, bd));
      if (f.h) {
        const h = f.h * env * hv;
        if (sd > 0) {
          const e = sat(1 - sd / f.reach),
            r = sat(sd / rise);
          O[k] += h * r * (f.flat ? mix(1, f.flat, 1 - e) * ss(0, 0.3, e) : e);
          const lp = r * (1 - ss(rise, rise + 1.5, sd)) * sat(h * 2);
          if (lp > LIP[k]) LIP[k] = lp;
        } else {
          const fr = f.front || 3,
            e = sat(1 + sd / fr);
          O[k] -= h * (f.cut ?? 0.3) * e * e;
          const ft = e * sat(h * 2);
          if (ft > FOOT[k]) FOOT[k] = ft;
        }
        if (Math.abs(sd) < JD[k] && env > 0.3) JD[k] = Math.abs(sd);
      }
      if (f.w) {
        const w = f.w * 0.5 * env * (0.6 + 0.6 * sat(0.5 + n1(bu / 4 + ph + 900))),
          d = Math.abs(sd),
          cw = Math.max(w, t * 0.5);
        O[k] -= f.d * env * (1 - ss(cw * 0.6, cw + Math.max(t * 1.3, f.w * 0.5), d));
        const jd = d - w + (1 - env) * 1.5;
        if (jd < JD[k]) JD[k] = jd;
        const vg = (f.veg ?? 0.5) * env * (1 - ss(w, w + 0.3 + t, d));
        if (vg > VEG[k]) VEG[k] = vg;
      }
    }
}

function authored(L, ctl, S, grain, nz) {
  return buildAuthored(L, ctl, nz, grain);
}
