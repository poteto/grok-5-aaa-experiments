//
//
//
import { noise, clamp, sat, mix, blur, rand } from '../range/rutil.js';
import { ss, noiseTile, tileAt } from '../range/grid.js';
import { upload } from '../range/gpu.js';
import { param } from './cover.js';
import * as L from '../../../layout.js';
import * as D from './plan.js';

export const BANKS = {
  from: -14,
  down: 80,
  to: -400,
  far: -1080,
  reach: 125,
  top: 34,
  gravel: 0.23,
  grass: 1.0,
  fill: 1.0,
  grow: 1.0,
  gain: 1.0,
  ledge: 1.0,
};
const TN = 512,
  nz = noise(8081),
  fin = Number.isFinite;
const f = (v) => (+v).toFixed(4);

//
export function bankRiver(T, z0, z1) {
  const V = T.valley || {},
    rx = V.riverX || D.riverX,
    ry = V.riverY || D.riverY,
    rh = V.riverHalf || D.riverHalf,
    H = T.heightAt;
  const st = 2,
    n = Math.ceil((z1 - z0) / st) + 1,
    A = new Float32Array(n * 8); //
  const X = D.V.CROSSING || {},
    rapids = Array.isArray(X.rapids) ? X.rapids : [-200, 200];
  const wAt = (x, z) => {
    const w = T.waterAt?.(x, z),
      wy = typeof w === 'number' ? w : w?.y;
    return fin(wy) && wy > -1e8 ? wy : NaN;
  };
  for (let i = 0; i < n; i++) {
    const z = z0 + i * st,
      x = rx(z),
      h = Math.max(3, rh(z));
    let y = ry(z),
      live = 0;
    for (const o of [0, -0.4, 0.4]) {
      const wy = wAt(x + o * h, z);
      if (Math.abs(wy - y) < 12) {
        y = wy;
        live = z > rapids[0] - 60;
        break;
      }
    }
    const cs = 1 / Math.hypot(1, (rx(z + 8) - rx(z - 8)) / 16);
    A.set([x, y, h, 0, 0, cs, y, y], i * 8);
    //
    for (const s of [-1, 1]) {
      let e = 0,
        lv = y,
        wet = H(x, z) < y;
      if (!wet)
        for (let q = 1; q < h; q += 1) {
          if (H(x + s * q, z) < y) {
            e = q;
            wet = true;
            break;
          }
        }
      if (!wet) e = (h * 0.8) / cs;
      else
        for (; e < h / cs + 25; e += 0.75) {
          const px = x + s * e,
            g = H(px, z);
          if (live && (g > lv - 1.2 || e % 3 < 0.75)) {
            const wy = wAt(px, z);
            if (Math.abs(wy - y) < 6) lv = wy;
            else if (g > lv - 0.05 || (e > h * 0.5 && !fin(wAt(px + s * 2.5, z)))) break;
          }
          if (g > lv + 0.05) break;
        }
      A[i * 8 + (s < 0 ? 3 : 4)] = e;
      A[i * 8 + (s < 0 ? 6 : 7)] = lv;
    }
  }
  //
  for (const k of [3, 4, 6, 7]) {
    const a = blur(
      Float32Array.from({ length: n }, (_, i) => A[i * 8 + k]),
      n,
      1,
      k < 6 ? 2 : 1,
    );
    for (let i = 0; i < n; i++) A[i * 8 + k] = a[i];
  }
  const g = (z, k) => {
    const q = clamp((z - z0) / st, 0, n - 1.001),
      i = q | 0;
    return mix(A[i * 8 + k], A[i * 8 + 8 + k], q - i);
  };
  const ledges = (Array.isArray(X.ledges) ? X.ledges : []).filter((l) => Array.isArray(l) && fin(l[0]));
  //
  const rapid = (z) => {
    //
    let ph = z / 60 - Math.floor(z / 60);
    if (!ledges.length)
      return {
        k: 0.6 * ss(rapids[0] - 30, rapids[0] + 20, z) * (1 - ss(rapids[1] - 20, rapids[1] + 30, z)),
        lane: 0,
        pool: 0.4,
        ph,
      };
    let k = 0,
      lane = 0,
      pool = 0;
    ledges.forEach(([a, len = 20, , ln = 0], n) => {
      const d = z - a,
        v = ss(-10, 2, d) * (1 - ss(len - 2, len + 12, d));
      if (v > k) {
        k = v;
        lane = ln;
      }
      pool = Math.max(pool, ss(len - 4, len + 10, d) * (1 - ss(len + 25, len + 60, d)));
      const gap = (ledges[n + 1]?.[0] ?? a + 60) - a;
      if (d >= 0 && d < gap) ph = d / gap;
    });
    return { k, lane, pool, ph };
  };
  const blocks = (Array.isArray(X.blocks) ? X.blocks : []).filter((b) => Array.isArray(b) && fin(b[0] + b[1]));
  return {
    wAt,
    x: (z) => g(z, 0),
    west: (z) => g(z, 0) - g(z, 3),
    east: (z) => g(z, 0) + g(z, 4),
    cos: (z) => g(z, 5),
    //
    at: (z, s, e) => g(z, 0) + s * (g(z, s < 0 ? 3 : 4) + e),
    lv: (z, s) => g(z, s < 0 ? 6 : 7),
    lvAt: (x, z) => g(z, x < g(z, 0) ? 6 : 7),
    edge: (x, z) => {
      const c = g(z, 0);
      return (x < c ? c - g(z, 3) - x : x - c - g(z, 4)) * g(z, 5);
    },
    rapid,
    blocks,
  };
}

let TILE = null;
const tile = () => (TILE ||= [noiseTile(911, 256, 4, 4, 0.5), noiseTile(912, 256, 4, 4, 0.5)]);

//
export function bankField(T, R, box, K = BANKS) {
  const N = box.n || TN,
    NN = N * N,
    H = T.heightAt,
    c = box.size / N,
    [t1, t2] = tile();
  //
  const G0 = T.grids[0].vcover,
    G1 = T.grids[1].vcover,
    C = { rock: 0, scree: 0, gravel: 0 };
  const cov = (x, z) => {
    const P = Math.max(Math.abs(x), Math.abs(z)) < G0.half - 2 ? G0 : G1,
      o = ((((((z + P.half) / P.half) * P.n) / 2) | 0) * P.n + (((((x + P.half) / P.half) * P.n) / 2) | 0)) * 4;
    C.rock = P.A[o] / 255;
    C.scree = P.A[o + 1] / 255;
    C.gravel = P.A[o + 2] / 255;
  };
  const F = () => new Float32Array(NN);
  const hero = F(),
    bar = F(),
    wv = F(),
    h = F(),
    grav = F(),
    rock = F(),
    talus = F(),
    w = F(),
    shrub = F(),
    dry = F(),
    occ = F(),
    above = F(),
    slope = F(),
    edge = F();
  const cp = [w, grav, bar, rock, talus, shrub, hero, dry];
  const X = (i) => box.x0 + (i + 0.5) * c,
    Z = (j) => box.z0 + (j + 0.5) * c;
  const reach = box.far ? 90 : K.reach,
    span = new Int32Array(N * 2);
  for (let j = 0; j < N; j++) {
    const z = Z(j),
      rr = box.down != null && z > box.down + 20 ? 50 : reach + 30,
      a = clamp(Math.floor((R.west(z) - rr - box.x0) / c), 0, N - 1),
      b = clamp(Math.ceil((R.east(z) + rr - box.x0) / c), 0, N - 1);
    span[j * 2] = a;
    span[j * 2 + 1] = b;
    for (let i = a; i <= b; i++) h[j * N + i] = H(X(i), z);
    h.fill(h[j * N + a], j * N, j * N + a);
    h.fill(h[j * N + b], j * N + b + 1, j * N + N);
  }
  const hs = blur(h, N, N, Math.max(1, Math.round(1.5 / c)), 1),
    hb = blur(h, N, N, Math.max(2, Math.round(9 / c)), 2);
  const d = Math.max(1, Math.round(2 / c)),
    steep = F();
  for (let j = d; j < N - d; j++)
    for (let i = Math.max(d, span[j * 2]); i <= Math.min(N - 1 - d, span[j * 2 + 1]); i++) {
      const k = j * N + i;
      const gx = hs[k + d] - hs[k - d],
        gz = hs[k + d * N] - hs[k - d * N];
      slope[k] = Math.sqrt(gx * gx + gz * gz) / (2 * d * c);
      steep[k] = ss(0.7, 1.3, slope[k]);
    }
  const nearWall = blur(steep, N, N, Math.max(2, Math.round(7 / c)), 2),
    wallK = blur(steep, N, N, Math.max(1, Math.round(3 / c)), 1);
  const ham = D.V.CUES?.hamlet;
  const sc = box.far ? 1.8 : 1,
    rows = [];
  const Hb = (x, z) => hb[clamp(((z - box.z0) / c) | 0, 0, N - 1) * N + clamp(((x - box.x0) / c) | 0, 0, N - 1)];
  for (let j = 0; j < N; j++) {
    const z = Z(j),
      cx = R.x(z),
      xw = R.west(z),
      xe = R.east(z),
      cs = R.cos(z),
      rp = R.rapid(z);
    const wz = ss(box.za, box.za + box.fadeA, z) * (1 - ss(box.zb - box.fadeB, box.zb, z));
    if (wz <= 0) continue;
    const bend = clamp(((R.x(z - 70) + R.x(z + 70)) / 2 - cx) / 14, -1, 1),
      up = ss(-230, -420, z);
    const dn = box.down != null ? ss(box.down - 10, box.down + 15, z) : 0,
      rch = mix(reach, 16, dn),
      tp = mix(K.top, 7, dn);
    //
    //
    const alt = nz.n2(z / (48 * sc) + 11.3, 3.7) * 1.8,
      near = box.far ? 0 : 1 - up;
    const side = (rows[j] = [-1, 1].map((s) => {
      const lobe = sat(0.45 + 0.6 * alt * s + 0.9 * nz.n2(z / (31 * sc), s * 9.3) + 0.5 * bend * s),
        inner = sat(0.5 + bend * s);
      const lee = rp.k * sat(-s * rp.lane * 2),
        hit = rp.k * sat(s * rp.lane * 2);
      const open = ss(0.15, 0.85, lobe + 0.25 * lee + 0.15 * rp.pool - 0.35 * hit),
        base = 1 + 19 * open + 3 * rp.pool;
      const nose = sat(
        sat(0.5 + 1.6 * nz.n2(z / 38 + 50, s * 4.1)) * (0.35 + 0.65 * Math.max(hit, rp.k * 0.6)) +
          0.3 * (1 - inner) * (1 - up),
      );
      const o = {
        wide: Math.max(1, mix(base, Math.max(base, D.barW(z, s) * (0.3 + 0.6 * lobe)), up)),
        nose,
        lift: 1.2 + 1.6 * open + 1.2 * up,
        rim: 0.8 + 1.6 * open,
        lv: R.lv(z, s),
        wv: sat(0.5 + 2 * nz.n2(z / 8, s * 31.7)),
        near,
        led: 0,
        grn: 0,
        rub: 0,
        out: 0,
        t: 0.5,
      };
      if (near > 0) {
        //
        //
        const q = rp.ph + (s < 0 ? 0.86 : 0.3) + 0.05 * nz.n2(z / 20, s * 7.3),
          t = (o.t = q - Math.floor(q));
        const rise = (Hb(R.at(z, s, 5), z) + Hb(R.at(z, s, 11), z)) / 2 - o.lv,
          flat = ss(5, 2, rise);
        const amp = clamp(0.8 + 0.7 * nz.n2(z / 70, s * 2.1) + 0.4 * bend * s, 0.5, 1.15);
        const led = ss(0.52, 0.57, t) * (1 - ss(0.7, 0.76, t)),
          grn = ss(0.73, 0.78, t) * (1 - ss(0.9, 0.95, t)) * (1 - dn) * flat;
        const u = sat(((t + 0.08) % 1) / 0.66),
          b = Math.sin(Math.PI * u ** 0.75) ** 0.7 * amp;
        o.led = led * near;
        o.grn = grn * near;
        o.wide = mix(o.wide, mix(3 + 16 * b, 3 + 9 * b, dn), near);
        o.lift = mix(o.lift, 1.8 + 1.2 * b, near);
        o.nose = mix(o.nose, led, near);
        o.rim = mix(o.rim, 1.5 + 2 * rp.k + 1.5 * b, near);
        o.rub = near * (0.5 + 0.6 * b + 0.3 * rp.k + 0.3 * (1 - flat)) * (1 - 0.6 * grn);
        //
        const cove = ss(2, 5, s * (R.at(z, s, 0) - (R.at(z - 14, s, 0) + R.at(z + 14, s, 0)) / 2));
        o.rub *= 1 - 0.25 * cove;
        o.steep = 1 - flat;
        o.out =
          near *
          (1 - cove) *
          Math.min(
            0.22 * (xe - xw),
            Math.max(
              0,
              (3 + 5 * b) * (1 - 0.6 * grn) * (0.6 + 2.6 * nz.n2(z / 11, s * 13.1) + 0.8 * nz.n2(z / 3.1, s * 5.5)),
            ),
          );
      }
      return o;
    }));
    for (let i = span[j * 2]; i <= span[j * 2 + 1]; i++) {
      const k = j * N + i,
        x = X(i),
        s = x < cx ? -1 : 1,
        S = side[s < 0 ? 0 : 1];
      const e = (s < 0 ? xw - x : x - xe) * cs,
        ab = h[k] - S.lv,
        sl = slope[k];
      edge[k] = e;
      above[k] = ab;
      wv[k] = S.wv;
      if (e > rch + 40 || ab > tp + 12) continue;
      //
      if (!box.far && (e > 36 || e < -8) && (i | j) & 1 && i > span[j * 2] && j > 0) {
        const q = k - (i & 1) - (j & 1) * N;
        for (const a of cp) a[k] = a[q];
        continue;
      }
      const wk = Math.max(1 - ss(0.5, 0.75, wallK[k]), 1 - ss(2.5, 4.5, ab)); //
      if (wk <= 0) continue;
      const cv = clamp((hb[k] - hs[k]) / 1.5, -1, 1);
      //
      const u = e / sc,
        v = z / sc,
        o = s * 97;
      const n1 = tileAt(t1, u * 2.2 + o, v * 0.9),
        n3 = tileAt(t1, (x / sc) * 3 + 61, (z / sc) * 3 + 17);
      let wt = wz * wk * (1 - ss(rch * 0.75, rch, e + (14 - 9 * dn) * n1)) * (1 - ss(tp * 0.75, tp, ab + 4 * n3));
      wt *= ss(2, 14, Math.min(i, N - 1 - i, j, N - 1 - j) * c);
      if (ham) wt *= ss(ham.r * 0.5, ham.r * 0.9, Math.hypot(x - ham.x, z - ham.z));
      w[k] = wt;
      if (wt <= 0) continue;
      const n2 = tileAt(t2, u * 5 + o, v * 2.6),
        n4 = tileAt(t2, (x / sc) * 9 + 13, (z / sc) * 9),
        comb = tileAt(t2, (u - 0.4 * v) * 8 + 90 + o, v * 3 + 50);
      cov(x, z);
      //
      const ge = e - S.wide + (1.5 + 0.25 * S.wide) * n1 + 1.8 * n2 + 1.2 * n4 + near * (1 + 0.12 * S.wide) * comb;
      const high = Math.max(0, ab - S.lift - 0.04 * Math.max(e, 0) + 0.4 * n2);
      let gv = 0.5 - ge / 10 - high * 0.5;
      if (S.wide > 14 && near < 0.5) {
        const ch = Math.abs(e - S.wide * (0.62 + 0.12 * n1));
        gv = Math.max(gv, 0.5 + (2.2 - ch) / 5 - Math.max(0, high - 0.8) * 0.6);
      }
      gv -= Math.max(0, sl - 0.35 - 0.15 * near) * 2.5;
      //
      gv -= near * ss(4, 10, e) * 0.6 * ss(0.4, 1.0, comb + 0.4 * n4) + S.grn * 1.5;
      gv = Math.max(
        gv,
        0.5 + (S.rim - e + near * 1.2 * n4) / 3 - Math.max(0, sl - 0.6 - 0.3 * near) * 2 - Math.max(0, ab - 2 - near),
      );
      //
      if (up > 0) {
        const isl = tileAt(t2, (u - 0.2 * v) * 2 + 77 + o, v * 0.5 + 30);
        gv = Math.max(gv, mix(-1, C.gravel * 0.75 + 0.1 * n1, up * (1 - ss(4, 8, ab))));
        gv -= up * ss(8, 18, e) * 0.6 * ss(0.25, 0.9, isl + 0.3 * n2);
      }
      //
      let rk = 0.5 + (sl - 0.8) * 1.6 + 0.1 * n4;
      rk = Math.max(rk, S.nose * (1 + 0.2 * near) - Math.max(e, 0) / (11 + 7 * near) + 0.12 * n2 - 0.15);
      rk = Math.max(
        rk,
        (0.12 - 0.5 * cv + 0.3 * n3 + 0.08 * n4 + 0.15 * C.rock) * K.ledge -
          0.25 * up -
          0.3 * near * (1 - ss(15, 30, e)),
      );
      //
      let tl = nearWall[k] * 2.2 + 0.15 * n2 + 0.3 * C.scree - 0.05 + 0.2 * ss(0.35, 0.6, sl) - 0.2 * up;
      if (dn > 0) {
        tl = mix(tl, 0.5 + 0.3 * n2 + 0.2 * n1 - 0.04 * Math.max(0, e - 4), dn);
        rk = mix(rk, 0.5 + (sl - 0.7) * 1.6 + 0.2 * n2, dn);
      }
      grav[k] = sat(gv - (0.5 + 0.5 * S.led) * sat((rk - 0.5) * 3) * (e < 12 ? 1 : 0.5));
      //
      if (grav[k] > 0.3) {
        const ph = (e - 0.2 * z * up + 6 * Math.sin(z / 23 + s)) / (7.5 + 6 * up) + 0.9 * n1 + 0.25 * n2;
        bar[k] = sat(
          0.55 +
            (0.2 + 0.15 * up) * Math.sin(ph * 6.283) +
            0.13 * tileAt(t2, u * 6 + 33 + o, v * 1.8) +
            0.08 * clamp(ab - 1.2, -1, 1) +
            near * (0.45 * (((S.t + 0.1) % 1) - 0.25) + 0.12 * comb),
        );
      }
      rock[k] = sat(rk);
      talus[k] = sat(tl);
      hero[k] = near * (0.4 + 0.6 * sat(S.t * 2));
      //
      const back = ss(-2, 5, ge) * (1 - ss(14, 34, ge));
      shrub[k] = sat(
        0.22 +
          0.18 * n1 +
          0.26 * tileAt(t2, u * 4 + 140 + o, v * 2.2) +
          0.14 * back +
          0.2 * cv +
          0.1 * n4 -
          0.1 * ss(0.4, 0.7, sl) +
          0.4 * S.grn * (1 - ss(8, 16, e)),
      );
      dry[k] = sat(0.45 + 0.3 * n3 + 0.25 * ss(2, 12, ab) - 0.3 * cv - 0.2 * back + 0.1 * n2);
    }
  }
  const idx = (x, z) => {
    const i = ((x - box.x0) / c) | 0,
      j = ((z - box.z0) / c) | 0;
    return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i;
  };
  return { box, n: N, c, rows, hero, bar, wv, h, hs, grav, rock, talus, w, shrub, dry, occ, above, slope, edge, idx };
}

function pack(M) {
  const A = new Uint8Array(TN * TN * 4),
    B = new Uint8Array(TN * TN * 4),
    q = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0),
    sh = M.n === TN ? 0 : 1;
  for (let j = 0; j < TN; j++)
    for (let i = 0; i < TN; i++) {
      const k = (j >> sh) * M.n + (i >> sh),
        o = (j * TN + i) * 4,
        ed = M.edge[k],
        ab = M.above[k];
      if (M.w[k] <= 0 && (ed > 40 || ab > 14)) {
        B[o + 3] = 255;
        continue;
      }
      A[o] = q(M.grav[k]);
      A[o + 1] = q(M.rock[k]);
      A[o + 2] = q(M.talus[k]);
      A[o + 3] = q(M.w[k]);
      B[o] = q(M.grav[k] > 0.5 ? M.hero[k] : M.shrub[k]);
      B[o + 1] = q(M.grav[k] > 0.5 ? M.bar[k] : M.dry[k]);
      B[o + 2] = q(M.occ[k]);
      B[o + 3] = q(
        ((ed < 0
          ? Math.min(ab, ed * 0.3)
          : Math.min(Math.max(ab, 0.25 * ed), (0.35 + 0.7 * M.wv[k]) * ed + Math.max(0, ab - 3) * 2)) +
          2) /
          16,
      );
    }
  return [A, B];
}

//
function cobbles() {
  const n = TN,
    m = n - 1,
    R = rand(77),
    h = new Float32Array(n * n),
    t = new Float32Array(n * n).fill(0.3);
  for (const [cnt, r0, r1] of [
    [150, 14, 26],
    [950, 8, 15],
    [1500, 5, 8],
  ])
    for (let s = 0; s < cnt; s++) {
      const cx = R() * n,
        cy = R() * n,
        r = r0 + (r1 - r0) * R() * R(),
        asp = 0.6 + 0.35 * R(),
        an = R() * 3.14,
        ca = Math.cos(an),
        sa = Math.sin(an);
      const top = r * (0.5 + 0.4 * R()) + 4 * R(),
        tone = 0.15 + 0.85 * R(),
        E = Math.ceil(r);
      for (let v = -E; v <= E; v++)
        for (let u = -E; u <= E; u++) {
          const a = (u * ca + v * sa) / r,
            b = (v * ca - u * sa) / (r * asp),
            d = a * a + b * b;
          if (d >= 1) continue;
          const y = top * Math.sqrt(1 - d),
            k = (((cy | 0) + v) & m) * n + (((cx | 0) + u) & m);
          if (y > h[k]) {
            h[k] = y;
            t[k] = tone;
          }
        }
    }
  const o = new Uint8Array(n * n * 4),
    q = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255) | 0);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        gx = h[j * n + ((i + 1) & m)] - h[j * n + ((i - 1) & m)],
        gy = h[((j + 1) & m) * n + i] - h[((j - 1) & m) * n + i];
      o[k * 4] = q(0.5 + gx * 0.25);
      o[k * 4 + 1] = q(0.5 + gy * 0.25);
      o[k * 4 + 2] = q(h[k] / 22);
      o[k * 4 + 3] = q(t[k]);
    }
  return o;
}

const windowFor = (R, za, zb, size, o) => {
  let lo = 1e9,
    hi = -1e9;
  for (let z = za; z <= zb; z += 10) {
    lo = Math.min(lo, R.west(z));
    hi = Math.max(hi, R.east(z));
  }
  return {
    x0: (lo + hi) / 2 - size / 2 + (o.shift || 0),
    z0: zb + 4 - size,
    size,
    za: Math.max(za, zb + 8 - size),
    zb,
    ...o,
  };
};

//
export async function dressBanks(ctx, land, r, dg) {
  if (!param(ctx, 'dressbanks', 1) || ctx.baking || !ctx.device || !ctx.terrain?.heightAt) return dg;
  try {
    const t0 = performance.now(),
      K = { ...BANKS };
    for (const k in K) K[k] = param(ctx, 'bk_' + k, K[k]);
    K.room = sat(+ctx.param('headroom', 1) || 0); //
    const T = ctx.terrain,
      cz = L.trackAt ? L.trackAt(D.CROSS.river, 0, 0)[2] : 0;
    const R = bankRiver(T, cz + K.far - 100, cz + K.down + 100);
    const near = bankField(
      T,
      R,
      windowFor(R, cz + K.to - 50, cz + K.down + 15, 560, { fadeA: 50, fadeB: 25, shift: 30, down: cz + K.from }),
      K,
    );
    const far = bankField(
      T,
      R,
      windowFor(R, cz + K.far, cz + K.to + 20, 768, { far: 1, n: 256, fadeA: 160, fadeB: 30 }),
      K,
    );
    const t1 = performance.now();
    let stats = {};
    if (K.grow > 0)
      try {
        stats = await (await import('./bankgrow.js')).growBanks(ctx, R, [near, far], K, cz);
      } catch (err) {
        console.warn('dress banks grow:', err?.stack || err);
      }
    const view = upload(ctx.device, 'dressBanks', TN, [...pack(near), ...pack(far), cobbles()], 8);
    const used = new Set((dg.hook.bindings || []).map((b) => b.binding));
    let b = 17;
    while (used.has(b)) b++;
    const hook = {
      ...dg.hook,
      bindings: [
        ...(dg.hook.bindings || []),
        {
          binding: b,
          layout: { visibility: 2, texture: { sampleType: 'float', viewDimension: '2d-array' } },
          resource: view,
        },
      ],
    };
    T.dressBanks = { ...stats, fieldMs: Math.round(t1 - t0), ms: Math.round(performance.now() - t0) };
    if (ctx.dev) globalThis.__banks = { R, near, far };
    const code = wgsl(K, near.box, far.box, b);
    const wrap = (c) => {
      const add = (desc) => {
        if (desc.label !== 'land' || !desc.code) return c.addDrawable(desc);
        const at = 'let own = smoothstep(-pen, pen, M.clr + 0.6 * pen);',
          pre = 'if (dgW > 0.0) {';
        if (!desc.code.includes(at) || !desc.code.includes(pre) || !desc.code.includes('var dgFill')) {
          console.warn('dress banks: land shader changed');
          return c.addDrawable(desc);
        }
        const cm = desc.code.includes('fn cfMap(') ? 'cfMap(p.xz)' : 'vec4f(0.0)';
        //
        return c.addDrawable({
          ...desc,
          code:
            desc.code
              .replace(
                pre,
                `let bkF = bkFetch(p, N0, dx, dy);
  if (dgW > 0.0 && bkF.w < 0.995) {`,
              )
              .replace(
                at,
                `if (bkF.w > 0.0) {
    let Q = bkSurface(bkF, p, N0, dx, dy, ${cm}, alb, N, ao, micro, dgFill);
    alb = Q.alb; N = Q.n; ao = Q.ao; micro = Q.vis; dgFill = Q.fill; wrap = mix(wrap, Q.wrap, bkF.w); rough = mix(rough, Q.rough, bkF.w); high *= 1.0 - bkF.w;
  }
  ${at}`,
              ) + code,
        });
      };
      return dg.wrap(new Proxy(c, { get: (o, k) => (k === 'addDrawable' ? add : o[k]) }));
    };
    return { ...dg, hook, wrap };
  } catch (err) {
    console.warn('dress banks:', err?.stack || err);
    return dg;
  }
}

const wgsl = (K, A, B, b) => /*wgsl*/ `
@group(1) @binding(${b}) var bkMaps: texture_2d_array<f32>;
struct BkOut { alb: vec3f, n: vec3f, ao: f32, vis: f32, fill: f32, wrap: f32, rough: f32 };
struct BkF { M: vec4f, Q: vec4f, w: f32, far: f32 };
const BK_A = vec3f(${f(A.x0)}, ${f(A.z0)}, ${f(A.size)}); const BK_B = vec3f(${f(B.x0)}, ${f(B.z0)}, ${f(B.size)});
fn bkUv(xz: vec2f, W: vec3f) -> vec2f { return (xz - W.xy) / W.z; }
fn bkInside(u: vec2f) -> bool { return all(u > vec2f(0.0)) && all(u < vec2f(1.0)); }
fn bkT(q: vec2f, a: vec2f, b: vec2f, s: f32, l: i32) -> vec4f { return textureSampleGrad(rgDet, lSharp, q / s, l, a / s, b / s); }
fn bkFetch(p: vec3f, N0: vec3f, dx: vec3f, dy: vec3f) -> BkF {
  var F = BkF(vec4f(0.0), vec4f(0.0), 0.0, 0.0);
  let ua = bkUv(p.xz, BK_A); let ub = bkUv(p.xz, BK_B);
  let ia = bkInside(ua); let ib = bkInside(ub);
  if (!(ia || ib)) { return F; }
  let pix = sqrt(max(length(dx.xz) * length(dy.xz), 1e-8));
  if (ia) { let l = clamp(log2(pix / (BK_A.z / 512.0)), 0.0, 4.0); F.M = textureSampleLevel(bkMaps, rgClamp, ua, 0, l); if (F.M.w > 0.0) { F.Q = textureSampleLevel(bkMaps, rgClamp, ua, 1, l); } }
  if (F.M.w < 0.99 && ib) {
    let l = clamp(log2(pix / (BK_B.z / 512.0)), 0.0, 4.0);
    let M2 = textureSampleLevel(bkMaps, rgClamp, ub, 2, l);
    if (M2.w > 0.0) {
      let Q2 = textureSampleLevel(bkMaps, rgClamp, ub, 3, l);
      F.far = 1.0 - F.M.w / max(F.M.w + M2.w * (1.0 - F.M.w), 1e-3);
      F.M = vec4f(mix(F.M.xyz, M2.xyz, F.far), max(F.M.w, M2.w)); F.Q = mix(F.Q, Q2, F.far);
    }
  }
  // a narrow seam, so few pixels pay for both shadings
  let ab = F.Q.w * 16.0 - 2.0;
  F.w = smoothstep(0.3, 0.6, F.M.w) * max(smoothstep(0.3, 0.45, N0.y), 1.0 - smoothstep(2.0, 3.5, ab));
  return F;
}
fn bkC(q: vec2f, a: vec2f, b: vec2f, s: f32) -> vec4f { return textureSampleGrad(bkMaps, lSharp, q / s, 4, a / s, b / s); }
fn bkSurface(F: BkF, p: vec3f, N0: vec3f, dx: vec3f, dy: vec3f, cm: vec4f, alb0: vec3f, n0: vec3f, ao0: f32, vis0: f32, fill0: f32) -> BkOut {
  let deepK = 1.0 - smoothstep(250.0, 600.0, length(p.xz));
  let gk = deepK * (1.0 - smoothstep(-60.0, 30.0, p.z - ${f(A.down + 14)}));
  let px0 = sqrt(max(length(dx.xz) * length(dy.xz), 1e-8));
  if (px0 > 0.42 || F.far > 0.5) {
    // from afar: the same zones with two taps
    let M = F.M; let Q = F.Q; let ab = Q.w * 16.0 - 2.0; let st = vec2f(1.0, 0.3);
    let nz = (bkT(p.xz * st, dx.xz * st, dy.xz * st, 150.0, 3).zw - 0.5) * 4.0;
    let Cr = bkT(p.xz + 21.0, dx.xz, dy.xz, 110.0, 1);
    let brk = 0.1 * nz.y + (Cr.z - 0.4) * 0.3;
    let gv = smoothstep(0.42, 0.58, M.x + brk); let rk = smoothstep(0.42, 0.58, M.y + brk) * (1.0 - gv); let tl = smoothstep(0.4, 0.6, M.z + brk) * (1.0 - gv) * (1.0 - rk);
    let soil = max(1.0 - gv - rk - tl, 0.0); let sh = smoothstep(0.4, 0.6, Q.x * (1.0 - step(0.5, M.x)) + brk);
    let crest = smoothstep(-1.0, 1.0, nz.x + 1.2 * (Q.y - 0.5));
    let gcol = mix(vec3f(0.78, 0.73, 0.67), vec3f(1.3, 1.2, 1.05), crest) * ${f(K.gravel)} * (1.0 + 0.12 * Q.x * step(0.5, M.x));
    var scol = mix(vec3f(0.098, 0.108, 0.060), vec3f(0.180, 0.158, 0.100), smoothstep(0.2, 0.85, Q.y + 0.15 * nz.y)) * ${f(K.grass)};
    scol = mix(scol, mix(vec3f(0.042, 0.058, 0.028), vec3f(0.10, 0.088, 0.038), smoothstep(0.45, 0.7, Cr.w)) * (0.6 + 0.8 * Cr.z), sh);
    scol = mix(scol, vec3f(0.065, 0.058, 0.038), 0.6 * smoothstep(0.3, 0.75, cm.z));
    let wet = (1.0 - smoothstep(0.3, 1.0, ab + 0.3 * nz.x)) * (1.0 - 0.5 * soil);
    let c = (gcol * gv + vec3f(0.14, 0.138, 0.134) * (1.0 + 0.2 * nz.x) * rk + vec3f(0.16, 0.155, 0.148) * tl + scol * soil) * mix(1.0, 0.55, wet) * (1.0 - 0.3 * Q.z);
    let ao = (1.0 - 0.25 * cm.y * soil - sh * soil * (0.4 - 0.5 * Cr.z)) * (1.0 - 0.6 * Q.z);
    let cg = (Cr.xy * 2.0 - 1.0) * sh * soil;
    let w = F.w;
    return BkOut(mix(alb0, c, w), normalize(mix(n0, normalize(N0 - vec3f(cg.x, 0.0, cg.y)), w)), mix(ao0, ao * (1.0 + 0.8 * deepK), w), mix(vis0, (1.0 - 0.8 * cm.x) * (1.0 - 0.5 * Q.z), w), mix(fill0, ${f(0.03 * K.fill)} * gk * ao, w), 0.2 * soil, 0.95);
  }
  // cut banks are textured from the side so nothing stretches down them
  var U = vec3f(1.0, 0.0, 0.0); var W = vec3f(0.0, 0.0, 1.0);
  let face = 1.0 - smoothstep(0.7, 0.84, N0.y);
  if (N0.y < 0.78) { let an = round(atan2(N0.z, N0.x) / 1.5707963) * 1.5707963; let dn = vec3f(cos(an), 0.0, sin(an)); U = vec3f(-dn.z, 0.0, dn.x); W = normalize(vec3f(0.0, 1.0, 0.0) - dn * 0.6); }
  let da = vec2f(dot(dx, U), dot(dx, W)); let db = vec2f(dot(dy, U), dot(dy, W));
  let la = max(length(da), 1e-4); let lb = max(length(db), 1e-4); let lim = max(la, lb) / 4.0;
  let a = da * max(1.0, lim / la) * 0.8; let b = db * max(1.0, lim / lb) * 0.8;
  let pix = sqrt(la * lb);
  let M = F.M; let Q = F.Q; let far = F.far; let q = vec2f(dot(p, U), dot(p, W));
  let ab = Q.w * 16.0 - 2.0;
  let upk = smoothstep(220.0, 480.0, -p.z);
  let lod = smoothstep(0.25, 0.5, px0);
  let s1 = 10.0 + 10.0 * step(0.5, far);
  let G1 = bkT(q, a, b, s1, 11);
  let C1 = bkC(q, a, b, 15.0);
  let st = vec2f(1.0, 0.3);
  let nz = (bkT(q * st, a * st, b * st, 80.0 + 100.0 * upk, 3).zw - 0.5) * 4.0;
  let nz2 = (bkT(q.yx + 40.0, a.yx, b.yx, 29.0, 3).zw - 0.5) * 4.0;
  let cw = 0.035 + 0.1 * smoothstep(0.1, 1.5, pix);
  let brk = (G1.z - 0.4) * 0.5 + 0.08 * nz2.x + 0.05 * nz.y;
  let hero = Q.x * step(0.5, M.x);

  let gv = smoothstep(0.5 - cw, 0.5 + cw, M.x + brk * 1.4 + (C1.z - 0.3) * 0.5 + 0.06 * nz2.y) * (1.0 - face * (1.0 - 0.7 * hero));
  let rk = max(smoothstep(0.5 - cw, 0.5 + cw, M.y + (C1.z - 0.3) * 0.4 + 0.1 * nz2.y), face) * (1.0 - gv);
  let tl = smoothstep(0.5 - cw * 1.5, 0.5 + cw * 1.5, M.z + (C1.w - 0.5) * 0.4 + brk * 0.6) * (1.0 - gv) * (1.0 - rk);
  let soil = max(1.0 - gv - rk - tl, 0.0);
  let sh = smoothstep(0.5 - cw * 2.0, 0.5 + cw * 2.0, Q.x * (1.0 - step(0.5, M.x)) + brk);

  var c = vec3f(0.0); var g = vec2f(0.0); var ao = 0.0; var vis = 0.0; var wr = 0.0;
  if (gv > 0.01) {
    // sorted gravel: pale dry crests and darker swales drawn out along the flow, cobble near the water
    let rel = select(0.5, Q.y, M.x > 0.5);
    let crest = smoothstep(0.2, 0.7, rel + 0.12 * nz.x + 0.1 * (C1.z - 0.3) + 0.1 * hero);
    let swale = 1.0 - smoothstep(0.2, 0.42, rel + 0.08 * nz2.x);
    let coarse = smoothstep(-0.6, 0.8, nz2.y + 1.0 * (1.0 - smoothstep(1.0, 2.4, ab)) + 0.8 * (crest - 0.5));
    var k = mix(vec3f(0.80, 0.77, 0.73), vec3f(1.2, 1.15, 1.07), crest) * ${f(K.gravel)} * (1.0 + 0.15 * hero);
    var gg = vec2f(0.0); var ga = 0.92 + 0.15 * crest;
    let C2 = bkC(q.yx + 3.0, a.yx, b.yx, 24.0);
    let ck = (0.45 + 0.5 * coarse) * (1.0 - 0.6 * lod);
    let gap = smoothstep(0.02, 0.3, C1.z);
    let big = smoothstep(0.45, 0.7, C2.z) * step(0.55, C2.w) * coarse;
    k *= mix(1.0, mix(0.8, 0.9 + 0.35 * C1.w, gap), ck) * (1.0 - 0.25 * big * (1.0 - lod));
    gg = ((C1.xy - 0.5) * 1.3 + (C2.yx - 0.5) * 1.5 * big) * ck; ga *= mix(1.0, mix(0.78, 1.05, gap), ck);
    k *= 1.0 - 0.18 * swale; ga *= 1.0 - 0.08 * swale;
    let old = (1.0 - smoothstep(0.5, 0.85, M.x + 0.1 * nz.y)) * smoothstep(0.8, 1.8, ab);
    k = mix(k, vec3f(0.13, 0.118, 0.088) * (1.0 + 0.4 * (G1.z - 0.4)), 0.6 * old);
    c += k * gv; g += gg * gv; ao += ga * (1.0 - 0.12 * swale) * gv; vis += mix(1.0, ga, 0.7) * gv;
  }
  if (rk > 0.01) {
    // fractured granite in broad slabs, moss in the hollows
    let rot = mat2x2f(0.86, 0.51, -0.51, 0.86);
    let R1 = bkT(rot * q, rot * a, rot * b, 44.0, 7) - 0.5;
    let R2 = bkT(q + 17.0, a, b, 17.0, 4) - 0.5;
    var k = vec3f(0.150, 0.148, 0.144) * clamp(1.0 + 1.3 * R1.z + 1.0 * R1.w + 0.8 * R2.z + 0.1 * nz.x, 0.5, 1.5);
    let moss = smoothstep(0.3, 0.7, nz2.x * 0.5 + (G1.z - 0.4) * 1.5 - 1.5 * R1.z + 0.5 * (N0.y - 0.8) + 0.1);
    k = mix(k, vec3f(0.070, 0.092, 0.030), 0.8 * moss);
    c += k * rk; g += (transpose(rot) * R1.xy * 1.8 + R2.xy * 1.0) * rk;
    ao += clamp(1.0 + 1.5 * R1.z + R2.z, 0.55, 1.1) * rk; vis += clamp(1.0 + 1.2 * R1.z, 0.6, 1.05) * rk;
  }
  if (tl > 0.01) {
    let T1 = bkT(q, a, b, 24.0, 5) - 0.5;
    let k = vec3f(0.160, 0.155, 0.148) * clamp(1.0 + 1.0 * T1.z + 0.4 * T1.w + 0.15 * nz2.x, 0.6, 1.4);
    c += k * tl; g += T1.xy * 1.4 * tl; ao += clamp(0.95 + 1.2 * T1.z, 0.65, 1.1) * tl; vis += clamp(1.0 + 1.2 * T1.z, 0.65, 1.1) * tl;
  }
  if (soil > 0.01) {
    // grass: an even sward of fine blades, greener in the damp and straw on the dry rises
    let hgt = (G1.z - 0.4) * 2.5;
    let dryk = saturate(Q.y + 0.15 * nz.y + 0.25 * (G1.w - 0.45));
    var k = mix(vec3f(0.098, 0.108, 0.060), vec3f(0.180, 0.158, 0.100), smoothstep(0.2, 0.85, dryk)) * ${f(K.grass)};
    k *= clamp(1.0 + 0.32 * hgt + 0.1 * nz2.y, 0.72, 1.28);
    var gg = (G1.xy - 0.5) * 2.0; var ga = clamp(0.97 + 0.25 * hgt, 0.78, 1.1);
    var gvis = clamp(1.0 + 0.2 * hgt, 0.8, 1.1);
    if (sh > 0.01) {
      // litter in the shade of the thickets; farther off the crowns themselves
      let pk = max(far, lod);
      var top = vec3f(0.05, 0.06, 0.03); var cr = 0.5; var cg = vec2f(0.0);
      if (pk > 0.0) {
        let Cr = bkT(q + 21.0, a, b, 110.0, 1); cr = Cr.z; cg = (Cr.xy * 2.0 - 1.0) * 1.2;
        top = mix(vec3f(0.042, 0.058, 0.028), vec3f(0.10, 0.088, 0.038), smoothstep(0.45, 0.7, Cr.w + 0.3 * (Q.y - 0.5))) * (0.6 + 0.8 * cr);
      }
      k = mix(k, mix(k * 0.85, top, pk), sh);
      gg = mix(gg, cg * pk + gg * (1.0 - pk), sh);
      ga = mix(ga, mix(0.92, 0.6 + 0.5 * cr, pk), sh); gvis = mix(gvis, mix(0.9, 0.65 + 0.5 * cr, pk), sh);
    }
    let fl = smoothstep(0.3, 0.75, cm.z + 0.15 * nz2.x);
    k = mix(k, vec3f(0.065, 0.058, 0.038) * (1.0 + 0.3 * hgt), 0.6 * fl);
    ga *= 1.0 - 0.25 * cm.y;
    c += k * soil; g += gg * soil; ao += ga * soil; vis += gvis * soil; wr = 0.25 * soil;
  }
  // dark wet band along the waterline, with a damp fringe above it
  let wa = ab + 0.3 * nz2.x + 0.2 * nz.x + 0.35 * (C1.z - 0.3);
  let wet = (1.0 - smoothstep(0.35, 1.0, wa)) * (1.0 - 0.5 * soil);
  let damp = 1.0 - smoothstep(0.8, 1.6, wa);
  c *= mix(1.0, 0.92, damp * (1.0 - soil)) * mix(1.0, 0.55, wet);
  let oc = Q.z;
  let g3 = U * g.x + W * g.y;
  let nn = normalize(N0 - (g3 - N0 * dot(g3, N0)));
  // in shade, relief still reads by the sky each facet sees
  let skyk = clamp(1.0 + 0.8 * dot(nn - N0, normalize(vec3f(0.3, 0.6, 0.75))), 0.65, 1.35);
  let w = F.w; let sh2 = ao * skyk * (1.0 - 0.6 * oc);
  var o: BkOut;
  o.alb = mix(alb0, c * (1.0 - 0.3 * oc), w);
  o.n = normalize(mix(n0, nn, w));
  o.ao = mix(ao0, sh2 * (1.0 + 0.8 * deepK), w);
  o.vis = mix(vis0, vis * (1.0 - 0.8 * cm.x) * (1.0 - 0.5 * oc), w);
  o.fill = mix(fill0, ${f(0.03 * K.fill)} * gk * sh2, w);
  o.wrap = wr; o.rough = mix(0.95, 0.45, wet);
  return o;
}
`;
