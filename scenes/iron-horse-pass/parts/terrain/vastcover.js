//
//
//
//
//
import * as L from '../../layout.js';
import { CUES } from '../../world/geo/vast.js';
import { SH, SV } from './range/frame.js';
import { F32, boxBlur, upsample, downsample, ss, sortByHeight } from './range/grid.js';
import { flowMFD } from './range/erode.js';
import { gradients, skyVis } from './range/surface.js';
import { noise, clamp, sat, mix } from './range/rutil.js';
import { vRiverY, vRiverX, vRiverHalf, inRiver } from './vast.js';
import * as D from './dress/plan.js';
import { traceChutes } from './dress/chutes.js';

const N1 = noise(901),
  N2 = noise(902),
  N3 = noise(903);
const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
export const VKEYS = [
  'vw',
  'vrock',
  'vscree',
  'vgrav',
  'vfor',
  'vfl',
  'vlarch',
  'vlock',
  'vstat',
  'vava',
  'vmead',
  'vledge',
  'vcav',
  'vmoist',
];
export const COVER = { rock: 1.12, rockFace: 1.05, meadow: 1.0, larch: 1.0 };

//
export function coverVast(gi, H, F, I, n, half) {
  const N = n * n,
    cell = (2 * half) / n;
  const f = gi === 0 ? 4 : gi === 2 ? 1 : 2,
    m = n / f,
    M = m * m,
    c = cell * f;
  const h = f > 1 ? downsample(H, n, f) : H;
  const dn = (A) => (!A ? F32(M) : f > 1 ? downsample(A, n, f) : A);
  const W = dn(F.w),
    FL = dn(F.floor),
    RK = dn(F.rock),
    BED = dn(F.bed);
  //
  const hs = gi === 0 ? boxBlur(h, m, 2, 2) : h;
  const { gx, gz, sl } = gradients(hs, m, c);
  const sB = boxBlur(sl, m, gi === 0 ? 1 : Math.max(1, Math.round(20 / c)), 1);
  const r1 = Math.max(1, Math.round((gi === 0 ? 8 : gi === 1 ? 24 : 40) / c)),
    r2 = Math.max(2, Math.round((gi === 0 ? 36 : gi === 1 ? 120 : 200) / c));
  const b1 = boxBlur(h, m, r1, 1),
    b2 = boxBlur(h, m, r2, 2);
  const ord = sortByHeight(h),
    A = flowMFD(h, m, c, ord, true);
  //
  const dep = F32(M),
    run = F32(M),
    off = [1, -1, m, -m, m + 1, m - 1, -m + 1, -m - 1];
  const keep = Math.pow(0.97, c / 8),
    shed = (1.2 * c) / 8;
  for (let q = M - 1; q >= 0; q--) {
    const k = ord[q],
      i = k % m;
    if (i < 1 || i > m - 2 || k < m || k > M - m - 1) continue;
    let v = run[k] + (sl[k] > 1.25 ? shed : 0);
    if (v < 0.03) continue;
    let best = k,
      bs = 0;
    for (let o = 0; o < 8; o++) {
      const d = (h[k] - h[k + off[o]]) * (o < 4 ? 1 : 0.707);
      if (d > bs) {
        bs = d;
        best = k + off[o];
      }
    }
    if (sB[k] < 0.85) {
      const put = v * Math.min(1, (0.3 * c) / 8);
      dep[k] = (put * 8) / c;
      v -= put;
    }
    if (best !== k) run[best] += v * keep;
  }
  const depB = boxBlur(dep, m, Math.max(1, Math.round(16 / c)), 2);
  const O = {};
  for (const k of VKEYS) O[k] = F32(M);
  const l0 = Math.log(c * c) + 2.5,
    s1 = 1 / (r1 * c * 0.25),
    s2 = 1 / (r2 * c * 0.2);
  const ham = CUES.hamlet,
    sunL = Math.hypot(L.SUN_DIR[0], L.SUN_DIR[2]) || 1,
    sx = L.SUN_DIR[0] / sunL,
    sz = L.SUN_DIR[2] / sunL;
  const md0 = 0.25 * (COVER.meadow - 1);
  const CH = traceChutes(h, m, c, half);
  for (let j = 0; j < m; j++) {
    const z = -half + (j + 0.5) * c,
      fy = vRiverY(z),
      rx = vRiverX(z),
      rh = vRiverHalf(z),
      cx = D.axisX(z),
      riv = inRiver(z),
      rk0 = D.riverK(z),
      cs = D.riverCos(z);
    for (let i = 0; i < m; i++) {
      const k = j * m + i;
      if (W[k] <= 0.001) continue;
      const x = -half + (i + 0.5) * c,
        y = h[k],
        far = ss(500, 1300, Math.hypot(x, z)),
        s = mix(sl[k], sB[k], 0.5 + 0.4 * far);
      const cav = clamp((b1[k] - y) * s1, -1.5, 1.5),
        cb = clamp((b2[k] - y) * s2, -1.5, 1.5);
      const n1 = N1.fbm(x / 400, z / 400, 3) * 2,
        n2 = N2.fbm(x / 90, z / 90, 3) * 2,
        n3 = N1.n2(x / 900 + 40, z / 900) * 1.5,
        n4 = N3.n2(x / 26, z / 26);
      const fl = sat((Math.log(A[k] + 1) - l0) / 6);
      const sunny = s > 0.03 ? clamp(-(gx[k] * sx + gz[k] * sz) / Math.max(0.35, s), -1, 1) : 0;
      const above = y - fy,
        side = x < cx ? -1 : 1;
      const t = y - D.treeline(x, z) - 50 * sunny - 60 * cb; //
      const high = ss(-80, 280, t);
      const veg = 1 - ss(120, 480, t + 80 * n1);
      const near = 1 - ss(200, 500, Math.hypot(x - 80, z));
      const hill = D.hillAt(x, z),
        face = D.faceAt(x, z),
        fa = D.fallAt(x, z),
        fall = fa[0];
      const HP = hill > 0 ? D.hillPatch(x, z) : D.patch,
        lane = hill > 0 ? HP.lane * hill : 0,
        park = hill > 0 ? HP.open * hill : 0;
      const hl = hill > 0 ? HP.larch : 0,
        hage = hill > 0 ? mix(1, HP.age, hill) : 1;
      const ava = Math.max(CH.core[k] * (1 - hill), fall, lane),
        rim = sat(Math.max(CH.rim[k] * (1 - hill), fa[1]) - ava);
      const fore = near > 0 || gi === 0 ? D.foreAt(x, z) : 0;
      const gorge = D.gorgeAt(x, z);
      //
      const thr = mix(COVER.rock, COVER.rockFace, face) + 0.12 * far + 1.6 * hill - 0.18 * RK[k] - 0.35 * high;
      //
      const fine = 1 - 0.85 * far;
      let rock = ss(
        thr - 0.15,
        thr + 0.2,
        s + 0.16 * n2 * fine - 0.18 * cav * fine - 0.12 * cb + 0.12 * n1 * (1 + far),
      );
      rock = Math.max(rock, ss(1.0, 1.45, -cav * fine - 0.6 * cb + 0.5 * n1 + s) * ss(0.5, 0.8, s) * 0.85 * (1 - hill));
      rock = Math.max(rock, face * ss(0.3, 0.7, RK[k]) * ss(0.9, 1.5, s + 0.4 * n2), fall * ss(0.4, 0.8, RK[k]));
      const ledge =
        D.ledgeAt(x, y + 6 * n2, z) *
        ss(0.75, 1.05, s) *
        (1 - ss(2.4, 3.2, s)) *
        (1 - high) *
        ss(-0.35 - 0.3 * face, 0.15 - 0.3 * face, N3.n2(x / 70 + 9, z / 70 + y / 200)) *
        (1 - hill) *
        (1 - fall) *
        (1 - 0.6 * far);
      rock *= 1 - 0.6 * ledge * (1 - ss(1.6, 2.4, s));
      //
      if (hill > 0)
        rock = Math.max(
          rock,
          hill *
            ss(1.25, 1.6, sl[k] - 0.5 * cav + 0.5 * n2) *
            ss(60, 110, Math.abs(D.alongL(x, z)) + 0.5 * Math.max(0, D.alongS(x, z) - D.CROSS.s1)),
          0.8 * park,
        );
      //
      const grow = face * ss(0.1, 0.5, N2.fbm(x / 30 + 3, z / 45 + y / 35, 2) * 3 + 0.6 * cav - 0.15 * (s - 1.5));
      rock *= 1 - 0.7 * grow;
      let scree = ss(0.12, 0.45, depB[k] + 0.1 * n2) * (1 - rock) * (cav > -0.4 ? 1 : 0.5) * ss(0.12, 0.3, s);
      //
      scree *= mix(0.3 + 0.7 * Math.max(ava, 0.7 * face), 1, ss(-250, 50, t));
      scree = Math.max(
        scree,
        ava * ss(0.3, 0.6, s) * ss(-0.2, 0.4, n2 + 2 * (ava - 0.8) + 0.6 * ss(-300, 0, t)) * (1 - rock) * 0.9,
      );
      scree = Math.max(scree, (1 - veg) * (1 - rock) * ss(-0.5, 0.5, n1 + (t - 300) / 300));
      scree = Math.max(scree, ss(0.7, 0.95, fl) * ss(0.25, 0.45, s) * (1 - rock) * 0.6 * ss(-300, -100, t));
      scree = Math.max(
        scree * (1 - hill),
        fall * 0.8 * (1 - rock) * ss(-0.6, 0.2, n2 + fall),
        lane * (1 - rock) * ss(0.45, 0.8, lane + 0.25 * n2 + 0.2 * n4),
      );
      //
      if (gorge > 0 && x < rx)
        scree = Math.max(
          scree,
          gorge * (1 - rock) * ss(0.25, 0.4, s + 0.1 * n2) * ss(8, 16, above) * ss(0.5, 0.8, n2 + 0.5 * n4 + 0.3),
        );
      rock = Math.max(rock, (1 - veg) * (1 - scree));
      //
      let grav = BED[k] * (1 - 0.6 * rk0),
        ge = 1e3,
        e = 1e3,
        wood = 1;
      if (riv) {
        const d = x - rx;
        e = Math.abs(d) * cs - rh;
        ge = e - D.barW(z, d < 0 ? -1 : 1);
        const soft = Math.max(5, c);
        let g0 = (1 - ss(-soft, soft, ge + 8 * n4 + 10 * n2)) * (1 - ss(5 + 0.3 * c, 10 + 0.4 * c, above));
        if (D.inPlain(x, z)) {
          const pk = D.plainAt(z),
            B = D.braidAt(x, z),
            bd = B.d,
            low = 1 - ss(11, 17, above);
          wood = mix(1, B.wood, pk * low);
          g0 = mix(g0, (1 - ss(-soft * 0.6, soft * 0.6, bd)) * low, pk);
          ge = mix(ge, mix(ge, bd + 6, low), pk);
        }
        grav = Math.max(grav, rk0 * g0, (1 - ss(c * 0.5, c * 1.5 + 4, e)) * (1 - ss(3, 8, above)));
      }
      grav *= 1 - rock * (1 - rk0 * (1 - ss(0, 10, e)));
      rock *= 1 - grav;
      scree *= 1 - grav;
      const grass = Math.max(0, 1 - rock - scree - grav);
      const onFloor = Math.max(FL[k], 1 - ss(8, 30, above)) * (1 - ss(0.2, 0.4, s));
      //
      const mF = N3.fbm(x / 190 + 9, z / 420, 3) * 2.2 + 0.3 * n2 + 0.35 * (1 - ss(10, 150, ge)) * onFloor + md0;
      let md = ss(0.62, 0.82, mF) * onFloor;
      const mS = N3.fbm(x / 280 + 31, z / 220, 3) * 2.2 + 0.25 * n2 + md0;
      md = Math.max(md, ss(1.0, 1.15, mS) * (1 - ss(0.45, 0.75, s))) * (1 - hill) * (1 - near);
      md = Math.max(md, park);
      //
      if (ham) {
        const dz = z - ham.z;
        md = Math.max(
          md,
          ss(
            ham.r * 1.5,
            ham.r * 1.0,
            Math.hypot(x - ham.x, dz > 0 ? Math.max(0, dz - 160) * 0.8 + Math.min(dz, 160) * 0.3 : dz * 0.75) +
              30 * n2 +
              40 * n1,
          ),
        );
      }
      //
      const harsh = ss(-200, 80, t);
      const clump = mix(
        N2.n2(x / 40 + 17, z / 40) * 1.1 + N1.n2(x / 95, z / 95 + 50) * 0.8,
        N2.n2(x / 130 + 17, z / 130) * 1.2 + N1.n2(x / 260, z / 260 + 50) * 1.0,
        far,
      );
      const open = ss(-1.0 + 1.5 * harsh, -0.5 + 1.5 * harsh, clump);
      let forest = grass * mix(1, open, ss(0, 0.5, harsh)) * (1 - ss(20, 130, t));
      forest *= 1 - ss(1.25 + 2.5 * hill, 1.65 + 2.5 * hill, s + 0.1 * n4 * fine);
      forest = Math.max(forest * (1 - face * ss(0.9, 1.4, s) * 0.6), 0.8 * grow * (1 - ss(3, 4, s)));
      forest *= 1 - 0.97 * md;
      //
      if (fore > 0) {
        const keep = ss(28, 36, ge + 30 * N1.n2(x / 60, z / 140 + 3) + 6 * n4);
        forest *= mix(1, keep, fore);
        md = Math.max(md, fore * (1 - keep) * 0.9);
      }
      //
      if (gorge > 0) {
        forest *= mix(1, wood, gorge);
        md = mix(md, 1 - wood, gorge);
      }
      forest *= 1 - ss(0.2, 0.6, ava);
      forest *= ss(0, 10, ge + 5 * n4);
      //
      forest *=
        1 -
        0.85 *
          (1 - Math.max(hill, near)) *
          ss(0.65, 0.8, N3.n2(x / 60 + 70, z / 60) + 0.2 * n2) *
          ss(0, 0.5, n1) *
          (1 - far);
      const moist = sat(
        0.5 -
          0.18 * sunny +
          0.35 * (fl - 0.15) +
          0.15 * cb +
          0.3 * (1 - ss(5, 100, ge)) * (1 - ss(3, 25, above)) +
          0.1 * n2,
      );
      //
      const stat =
        hage *
        mix(1, 0.95, Math.max(gorge, fore)) *
        mix(1, 0.6, ss(-180, 110, t)) *
        mix(1, 0.93, ss(0.9, 1.6, s)) *
        (0.9 + 0.2 * sat(0.5 + 0.7 * n1 + 0.4 * n2)) *
        mix(0.97, 1.03, moist) *
        (1 - 0.12 * rim) *
        mix(0.92, 1, ss(0, 30, ge));
      //
      const grove = mix(
        N3.fbm((x + 300 * side) / 300, z / 200, 2) * 3.0 + 0.2 * N2.n2(x / 60, z / 60 + 90),
        N3.fbm((x + 300 * side) / 420, z / 300, 2) * 3.0,
        far,
      );
      const belt = ss(-330, -110, t) * (1 - ss(60, 160, t));
      const la =
        0.1 +
        0.3 * belt * (1 - near) -
        0.12 * near +
        0.1 * sunny -
        0.2 * (moist - 0.5) +
        0.5 * grove +
        0.25 * rim +
        0.1 * (1 - ss(5, 60, ge)) * onFloor +
        0.1 * n3;
      //
      const larch = sat(
        mix(
          mix(
            mix(mix(0.95 * ss(0.38, 0.48, la), 0.95 * ss(0.4, 0.52, la), far), 0, ss(0.2, 0.7, near)),
            0.9 * ss(0.35, 0.55, hl),
            hill,
          ),
          0,
          ss(0.1, 0.5, gorge),
        ) *
          (1 - fore) *
          COVER.larch,
      );
      O.vw[k] = W[k];
      O.vrock[k] = rock;
      O.vscree[k] = scree;
      O.vgrav[k] = grav;
      O.vfor[k] = forest;
      O.vfl[k] = fl;
      O.vlarch[k] = larch;
      O.vstat[k] = stat;
      O.vava[k] = ava;
      O.vmead[k] = md * grass;
      O.vledge[k] = Math.max(ledge, grow * ss(0.8, 1.3, s));
      O.vcav[k] = 0.5 + 0.25 * cav + 0.2 * cb;
      O.vmoist[k] = moist;
    }
  }
  //
  const rimM = boxBlur(O.vmead, m, Math.max(1, Math.round(20 / c)), 1);
  for (let k = 0; k < M; k++) {
    const r = sat(rimM[k] * 2.5) * (1 - O.vmead[k]);
    if (r > 0) {
      O.vlarch[k] = sat(O.vlarch[k] * (1 + 0.3 * r));
      O.vstat[k] *= 1 - 0.1 * r;
    }
  }
  for (const k of VKEYS) I[k] = k === 'vw' ? F.w : k === 'vlock' ? F.lock : f > 1 ? upsample(O[k], m, f, false) : O[k];
  if (gi === 0) {
    const g = I.vgrav;
    for (let k = 0; k < N; k++) g[k] = Math.max(g[k], F.bed[k] * 0.8);
  }
}

//
//
export const PACK = [
  'vrock',
  'vscree',
  'vgrav',
  'vfor',
  'vlarch',
  'vstat',
  'vava',
  'vmead',
  'vw',
  'vledge',
  'vcav',
  'vmoist',
];
export function packCover(I, n, half) {
  if (!I.vstat) return null;
  const f = half > 4000 ? 1 : 2,
    m = n / f,
    out = [0, 1, 2].map(() => new Uint8Array(m * m * 4));
  PACK.forEach((key, q) => {
    const src = I[key],
      o = out[q >> 2],
      ch = q & 3,
      sc = key === 'vstat' ? 0.8 : 1;
    for (let j = 0; j < m; j++)
      for (let i = 0; i < m; i++) {
        const k = j * f * n + i * f;
        o[(j * m + i) * 4 + ch] = u8(
          (f > 1 ? 0.25 * (src[k] + src[k + 1] + src[k + n] + src[k + n + 1]) : src[k]) * sc,
        );
      }
  });
  return { n: m, half, A: out[0], B: out[1], C: out[2] };
}

//
//
export function paintRange(R, src) {
  const pick = (x, z) => {
    const m = Math.max(Math.abs(x), Math.abs(z));
    return m < src[0].half - 8 ? src[0] : src[1];
  };
  const idx = (g, x, z) => {
    const c = (2 * g.half) / g.n;
    return clamp(Math.floor((z + g.half) / c), 0, g.n - 1) * g.n + clamp(Math.floor((x + g.half) / c), 0, g.n - 1);
  };
  const bil = (g, x, z) => {
    const c = (2 * g.half) / g.n,
      fx = clamp((x + g.half) / c - 0.5, 0, g.n - 1.001),
      fz = clamp((z + g.half) / c - 0.5, 0, g.n - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * g.n + i,
      A = g.heights;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + g.n] * (1 - u) + A[k + g.n + 1] * u) * v;
  };
  //
  const B = [1e9, 1e9, -1e9, -1e9];
  for (const g of src) {
    const c = (2 * g.half) / g.n;
    for (let j = 0; j < g.n; j += 2)
      for (let i = 0; i < g.n; i += 2)
        if (g.I.vw[j * g.n + i] > 0.001) {
          const x = -g.half + i * c,
            z = -g.half + j * c;
          B[0] = Math.min(B[0], x - 2 * c);
          B[1] = Math.min(B[1], z - 2 * c);
          B[2] = Math.max(B[2], x + 3 * c);
          B[3] = Math.max(B[3], z + 3 * c);
        }
  }
  for (const [G, isMid] of [
    [R.far, false],
    [R.mid, true],
  ]) {
    const n = G.nx,
      N = n * n,
      cell = G.cell,
      h = G.h.slice(),
      Wt = F32(N),
      Q = new Int32Array(N),
      S = new Uint8Array(N);
    let any = false;
    for (let j = 0; j < n; j++) {
      const z = (G.z0 + j * cell) * SH;
      if (z < B[1] || z > B[3]) continue;
      for (let i = 0; i < n; i++) {
        const x = -(G.x0 + i * cell) * SH;
        if (x < B[0] || x > B[2]) continue;
        const g = pick(x, z),
          q = idx(g, x, z),
          w = g.I.vw[q];
        if (w <= 0.001) continue;
        const k = j * n + i;
        Wt[k] = w;
        Q[k] = q;
        S[k] = g === src[0] ? 0 : 1;
        any = true;
        h[k] = mix(h[k], bil(g, x, z) / SV, sat(w * 3));
      }
    }
    if (!any) continue;
    const { gx, gz, sl } = gradients(h, n, cell);
    const b1 = boxBlur(h, n, isMid ? 5 : 2, 1),
      h4 = downsample(h, n, 4),
      b2 = upsample(boxBlur(h4, n / 4, isMid ? 8 : 3, 2), n / 4, 4, false);
    const hg = gradients(h4, n / 4, cell * 4),
      sv = upsample(skyVis(h4, n / 4, cell * 4, hg.gx, hg.gz, 6, 2400), n / 4, 4, false);
    const ic1 = 1 / (isMid ? 3.5 : 9),
      ic2 = 1 / (isMid ? 22 : 45);
    const { m0, m1, g0, g1, g2 } = G;
    for (let k = 0; k < N; k++) {
      const w = Wt[k];
      if (w <= 0) continue;
      const I = src[S[k]].I,
        q = Q[k],
        o = k * 4,
        set = (A, c, v) => {
          A[o + c] = A[o + c] + (u8(v) - A[o + c]) * w;
        };
      const il = 127.5 / Math.sqrt(sl[k] * sl[k] + 1),
        cav = (b1[k] - h[k]) * ic1,
        cb = clamp((b2[k] - h[k]) * ic2, -1, 1),
        cc = clamp(cav, -1, 1);
      g0[o] = (128 + gx[k] * il) | 0;
      g0[o + 1] = (128 + gz[k] * il) | 0;
      set(g0, 3, sv[k] * (1 - 0.12 * sat(cav)));
      const y = h[k] * SV,
        fl = I.vfl[q],
        grav = I.vgrav[q];
      const x = -(G.x0 + (k % n) * cell) * SH,
        z = (G.z0 + ((k / n) | 0) * cell) * SH,
        outer = Math.hypot(x, z) > 1250;
      set(m0, 0, I.vrock[q]);
      set(m0, 1, outer ? Math.max(I.vscree[q], grav) : I.vscree[q]);
      set(m0, 2, outer ? 0 : grav);
      set(m0, 3, I.vfor[q]);
      const pot = (y - 900) / 150 + 0.5 * cc + 0.4 * cb - 1.5 * ss(0.9, 1.6, sl[k]);
      const p = Math.min(pot, 1.5);
      set(m1, 0, ss(-0.5, 0.5, p));
      set(m1, 1, fl);
      set(m1, 2, 0.55 + 0.2 * cc + 0.2 * cb + 0.3 * fl - 0.25 * ss(200, 700, y));
      set(m1, 3, 0.5 * ss(0.6, 1, fl));
      if (g1) {
        set(g1, 0, 0.5 + Math.max(p, -3) / 6);
        set(g1, 1, 0.45 + 0.2 * N1.n2(x / 500, z / 500));
        set(g1, 2, 0.5 + 0.4 * cav);
        set(g1, 3, I.vlarch[q]);
      }
      if (g2) {
        set(g2, 1, 0.5 + 0.25 * N2.n2(x / 300, z / 300));
        set(g2, 3, 0.5 + 0.4 * cb);
      }
    }
    G.h = h;
  }
}
