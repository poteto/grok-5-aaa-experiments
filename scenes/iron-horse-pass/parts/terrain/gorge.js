//
//
//
//
//
//
import * as L from '../../world/layout0.js';
import { riv, across, warpZ, TA, TB } from './form.js';
import { ss, tileAt } from './range/grid.js';
import { mix, clamp, sat, rand } from './range/rutil.js';

//
//
export const GORGE = { grade: 0.06, rim: 46, talus: 17, room: 6, version: 2 };
export const GZ0 = 10,
  GZ1 = 900,
  UZ0 = -185,
  UZ1 = -12;

const Q0 = L.trackAt(4, 0),
  Q1 = L.trackAt(4, 1),
  Q2 = L.trackAt(5, 0);
const DXn = Q1[0] - Q0[0],
  DZn = Q1[2] - Q0[2],
  AXn = Q2[0] - Q0[0],
  AZn = Q2[2] - Q0[2];
const latAt = (x, z) => (x - Q0[0]) * DXn + (z - Q0[2]) * DZn;
const sAt = (x, z) => 4 + (x - Q0[0]) * AXn + (z - Q0[2]) * AZn;
const n1 = (x, z, m) => tileAt(TA, x / m + 91, z / m + 407),
  n2 = (x, z, m) => tileAt(TB, x / m + 250, z / m + 31),
  n3 = (x, z, m) => tileAt(TB, x / m + 17, z / m + 333);
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a, b, k) => -smin(-a, -b, k);

function keyed(K, s, c) {
  const m = K.length;
  if (s <= K[0][0]) return K[0][c];
  if (s >= K[m - 1][0]) return K[m - 1][c];
  let i = 1;
  while (K[i][0] < s) i++;
  const a = K[i - 1],
    b = K[i],
    p = K[Math.max(0, i - 2)],
    q = K[Math.min(m - 1, i + 1)],
    d = b[0] - a[0],
    t = (s - a[0]) / d;
  const ma = i > 1 ? ((b[c] - p[c]) / (b[0] - p[0])) * d : 0,
    mb = i < m - 1 ? ((q[c] - a[c]) / (q[0] - a[0])) * d : 0,
    t2 = t * t,
    t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * ma + (3 * t2 - 2 * t3) * b[c] + (t3 - t2) * mb;
}

//
const DOWN = [
  [10, 5, 6.5, -28, 31, 40],
  [22, 4, 8.5, -35, 35, 37],
  [38, 4, 10, -39, 41, 33],
  [52, 6, 10.5, -43, 41, 27],
  [68, 9, 9.5, -47, 48, 22],
  [86, 10, 10.5, -52, 50, 18],
  [106, 8, 11, -57, 58, 15],
  [128, 6, 10.5, -62, 60, 13],
  [150, 7, 11, -66, 67, 12],
  [180, 11, 11, -68, 72, 11],
];
//
const UP = [
  [-185, 0, 0, 0, 0],
  [-150, -1, 1, 5, 8],
  [-118, 1.5, 1, 6, 12],
  [-88, 1, 2, 7, 13],
  [-60, -2, 3, 8, 12],
  [-38, -1, 2.5, 8, 11],
  [-24, 0, 1.5, 5, 8],
  [-12, 0, 0, 0, 0],
];

//
//
const STEPS = [
  [19, 0.9, 6, 2.5],
  [27, 0.7, 5, -2.5],
  [34, 0.8, 6, 3],
  [52, 0.6, 5, -3],
  [67, 0.5, 5, 2.5],
  [86, 0.7, 6, -3],
  [112, 0.6, 6, 3],
  [138, 0.7, 6, -2],
  [165, 0.6, 6, 3],
];
const Y0 = riv(GZ0, 1);
const heldAt = (z, o) => {
  const d = Math.max(0, z - GZ0),
    far = Math.max(0, z - 120);
  let f = GORGE.grade * d * 0.75 + 0.0006 * far * far;
  for (const [a, w, r, s] of STEPS) f += w * ss(0, r, z - a - s * clamp(o / 9, -1.3, 1.3));
  return mix(Y0 - f, riv(z, 1), ss(210, 640, z));
};

const T0 = -190,
  TN = 1110,
  TBf = () => new Float32Array(TN),
  TX = TBf(),
  TW = TBf(),
  TF0 = TBf(),
  TF1 = TBf(),
  TR0 = TBf();
const tap = (A, z) => {
  const f = clamp(z - T0, 0, TN - 1.001),
    i = f | 0;
  return A[i] + (A[i + 1] - A[i]) * (f - i);
};
for (let i = 0; i < TN; i++) {
  const z = T0 + i,
    rx = riv(z, 0),
    rw = riv(z, 2) / across(z, 1);
  if (z >= 0) {
    let sm = 0;
    for (let q = -40; q <= 40; q += 10) sm += riv(z + q, 0) / 9;
    const w = ss(GZ0, GZ0 + 12, z) * (1 - ss(300, 520, z)),
      back = ss(150, 300, z),
      e = DOWN[DOWN.length - 1];
    const cx = mix(keyed(DOWN, z, 1), sm - 6 * (1 - ss(300, 520, z)), back);
    TX[i] = mix(rx, cx, w);
    TW[i] = mix(rw, keyed(DOWN, z, 2), w);
    TF0[i] = mix(cx - keyed(DOWN, z, 3), Math.min(e[1] - e[3], 60), back);
    TF1[i] = mix(keyed(DOWN, z, 4) - cx, Math.min(e[4] - e[1], 55), back);
    TR0[i] = keyed(DOWN, z, 5);
  } else {
    TX[i] = rx + keyed(UP, z, 1);
    TW[i] = rw + Math.max(0, keyed(UP, z, 2));
    TF0[i] = Math.max(0, keyed(UP, z, 3));
    TF1[i] = Math.max(0, keyed(UP, z, 4));
  }
}
export const gorgeX = (z) => (z > T0 && z < GZ1 ? tap(TX, z) : riv(z, 0));
export const gorgeHalf = (z) => (z > T0 && z < GZ1 ? tap(TW, z) : riv(z, 2) / across(z, 1));
export const inGorge = (z) => (z > GZ0 && z < GZ1 - 1) || (z > UZ0 && z < UZ1);

//
const OQ = 33,
  OZ = (GZ1 - GZ0) * 2,
  LV = new Float32Array(OQ * OZ);
for (let c = 0; c < OQ; c++) {
  const o = c - 16;
  let p = 1e9;
  for (let i = 0; i < OZ; i++) {
    const z = GZ0 + i * 0.5,
      old = riv(warpZ(z, across(z, o)), 1);
    const held = heldAt(z, o);
    p = Math.min(p, mix(old, Math.min(held, Y0), ss(GZ0, GZ0 + 4, z)));
    LV[c * OZ + i] = p;
  }
}
export function gorgeLevel(x, z) {
  if (z < GZ0 || z >= GZ1 - 1) return riv(warpZ(z, across(z, clamp(x - riv(z, 0), -14, 14))), 1);
  const f = clamp(x - gorgeX(z), -16, 15.999) + 16,
    c = f | 0,
    u = f - c,
    g = (z - GZ0) * 2,
    i = g | 0,
    v = g - i,
    a = c * OZ + i,
    b = a + OZ;
  return (LV[a] * (1 - v) + LV[a + 1] * v) * (1 - u) + (LV[b] * (1 - v) + LV[b + 1] * v) * u;
}

//
//
//
function sideAt(z, side, yc, out) {
  const s0 = side * 300,
    hw = tap(TW, z),
    cx = tap(TX, z);
  const turn = clamp((gorgeX(z + 18) + gorgeX(z - 18) - 2 * cx) / 6, -1, 1);
  const sway = Math.sin(z / 23 + side * 2) * 1.2 + Math.sin(z / 11.3 + side) * 0.5;
  const vary = 0.6 * Math.sin(z / 31 + 1 + side * 3) + 0.4 * Math.sin(z / 14 + side * 5);
  out.turn = turn;
  out.laid = false;
  if (z > 0) {
    const foot = tap(side < 0 ? TF0 : TF1, z) + 1.5 * sway;
    const open = ss(30, 110, z);
    const talW = Math.min(Math.max(4, foot - hw - 3), side > 0 ? GORGE.talus + 3 * vary : mix(10, 18, open) + 3 * vary);
    out.foot = foot;
    out.toe = foot - talW;
    if (side > 0) {
      const al = Math.abs(latAt(cx + foot, z));
      out.tal = 0.66;
      out.steep = 3.0;
      out.r1 = 40;
      out.ledge = 0;
      out.rim = smin(yc + GORGE.rim + 3 * vary, -9 + 0.08 * Math.max(0, al - 10) - 0.08 * Math.max(0, al - 90), 5);
    } else {
      out.laid = true;
      out.tal = mix(0.6, 0.4, open);
      out.steep = mix(1.7, 1.0, open);
      out.r1 = mix(8, 3.5, open) + vary;
      out.ledge = mix(7, 16, open) + 2 * vary;
      out.rim = smin(yc + tap(TR0, z) + 2 * vary, -2, 4);
    }
  } else {
    const inside = sat(0.5 + 0.6 * side * turn),
      floor = tap(side < 0 ? TF0 : TF1, z);
    const m = Math.max(1, floor * (0.85 + 0.3 * inside) + 1.2),
      talW = (side > 0 ? 11 : 13) + 3 * vary;
    out.toe = hw + m;
    out.foot = hw + m + talW;
    out.rim = 1e3;
    if (side > 0) {
      out.tal = 0.62;
      out.steep = 2.6;
      out.r1 = 40;
      out.ledge = 0;
    } else {
      out.tal = 0.58;
      out.steep = 1.8;
      out.r1 = 10;
      out.ledge = 5;
    }
  }
  out.base = out.tal * (out.foot - out.toe);
  return out;
}
const barAt = (e) => 0.1 + 1.6 * (1 - Math.exp(-0.06 * e)) + 0.02 * e;

function profile(S, a, hw) {
  const bar = barAt(Math.max(0, Math.min(a, S.toe) - hw));
  if (a < S.toe) return bar;
  if (a < S.foot) return bar + (a - S.toe) * S.tal;
  let d = a - S.foot;
  if (S.laid) {
    //
    const run = S.r1 / S.steep,
      per = run + S.ledge,
      q = Math.floor(d / per),
      u = d - q * per;
    return bar + S.base + q * (S.r1 + 0.18 * S.ledge) + Math.min(u, run) * S.steep + Math.max(0, u - run) * 0.18;
  }
  let h = S.base + d * S.steep;
  const top1 = S.base + S.r1;
  if (h > top1) {
    const dl = (h - top1) / S.steep;
    h = top1 + Math.min(dl, S.ledge) * 0.4 + Math.max(0, dl - S.ledge) * S.steep;
  }
  return bar + h;
}

const reachAt = (z) => (z > 0 ? 300 : 85);
//
const wzAt = (z) => (z > 0 ? ss(GZ0, GZ0 + 3, z) * (1 - ss(560, 760, z)) : ss(UZ0, UZ0 + 25, z));
//
const inShoulder = (x, z) => z > -30 && z <= GZ0 && x > 40;
const latW = (x, z) => ss(9, 22, Math.abs(latAt(x, z)));

export const gorgeWeight = (x, z) => {
  if (inShoulder(x, z)) return latW(x, z) * ss(40, 60, x) * (1 - ss(220, 300, x - gorgeX(GZ0)));
  if (!inGorge(z)) return 0;
  const r = reachAt(z);
  return (
    wzAt(z) *
    latW(x, z) *
    (1 - (z > 0 ? ss(r - 80, r, Math.abs(x - gorgeX(z))) : ss(r - 20, r, Math.abs(x - gorgeX(z)))))
  );
};

//
const CL = {};
export const gorgeClear = (x, z) => {
  if (!(z > GZ0 && z < GZ1 - 1)) return 0;
  const cx = gorgeX(z),
    o = x - cx,
    ao = Math.abs(o);
  if (ao > 100) return 0;
  const S = sideAt(z, o < 0 ? -1 : 1, gorgeLevel(cx, z), CL);
  return (1 - ss(S.foot - 1, S.foot + 3, ao)) * latW(x, z) * wzAt(z);
};

//
//
//
export function gorgeAt(z, heightAt) {
  if (!inGorge(z)) return null;
  const x = gorgeX(z),
    y = gorgeLevel(x, z),
    hw = gorgeHalf(z);
  const one = (side) => {
    const S = sideAt(z, side, y, {});
    let a = S.foot;
    if (z > 0) {
      while (a < S.foot + 70 && y + profile(S, a, hw) < S.rim) a += 0.5;
    } else if (heightAt) {
      for (a += 4; a < S.foot + 45; a += 1) {
        const h1 = heightAt(x + side * a, z),
          h2 = heightAt(x + side * (a + 8), z);
        if (h2 - h1 < 3) break;
      }
    } else while (a < S.foot + 45 && y + profile(S, a, hw) < 0) a += 0.5;
    const rx = x + side * a;
    return {
      waterX: x + side * hw,
      toeX: x + side * S.toe,
      footX: x + side * S.foot,
      footY: y + profile(S, S.foot, hw),
      rimX: rx,
      rimY: heightAt ? heightAt(rx, z) : y + Math.min(profile(S, a, hw), S.rim - y),
      room: GORGE.room,
      slope: S.steep,
      laid: S.laid,
    };
  };
  return {
    z,
    x,
    y,
    half: hw,
    dir: [(gorgeX(z + 4) - gorgeX(z - 4)) / 8, 1],
    weight: wzAt(z) * ss(9, 14, Math.abs(latAt(x, z))),
    down: z > 0,
    left: one(-1),
    right: one(1),
  };
}

export function shapeGorge(gi, H, I, n, half, cell, boulders) {
  if (gi > 1) return;
  const X = (i) => -half + (i + 0.5) * cell,
    sides = [{}, {}];
  //
  const K0 = -160,
    KN = 360,
    KE = [new Float32Array(KN), new Float32Array(KN)];
  const hat = (x, z) =>
    H[clamp(Math.floor((z + half) / cell), 0, n - 1) * n + clamp(Math.floor((x + half) / cell), 0, n - 1)];
  for (let e = 0; e < 2; e++) {
    const raw = new Float32Array(KN),
      sg = e ? 1 : -1;
    for (let q = 0; q < KN; q++) {
      const s = K0 + q - 4;
      raw[q] = hat(Q0[0] + AXn * s + DXn * 8.5 * sg, Q0[2] + AZn * s + DZn * 8.5 * sg);
    }
    for (let q = 0; q < KN; q++) {
      let t = 0;
      for (let d = -4; d <= 4; d++) t += raw[clamp(q + d, 0, KN - 1)];
      KE[e][q] = t / 9;
    }
  }
  const RN = 400,
    RT = new Float32Array(RN);
  {
    const raw = new Float32Array(RN);
    for (let q = 0; q < RN; q++) {
      const p = L.trackAt(q, 10);
      raw[q] = hat(p[0], p[2]);
    }
    for (let q = 0; q < RN; q++) {
      let t = 0;
      for (let d = -8; d <= 8; d++) t += raw[clamp(q + d, 0, RN - 1)];
      RT[q] = t / 17;
    }
  }
  for (let jj = 0; jj < 2 * n; jj++) {
    const j = jj >> 1,
      z = X(j),
      fwd = (jj & 1) === 1;
    if (fwd ? !(z > -30 && z <= GZ0) : !inGorge(z) || (gi === 1 && z < GZ0)) continue;
    const down = fwd || z > 0,
      zq = fwd ? GZ0 + 0.5 : z,
      cx = gorgeX(zq),
      hw0 = gorgeHalf(zq),
      yc = gorgeLevel(cx, zq),
      reachE = reachAt(zq),
      wz = wzAt(zq);
    sideAt(zq, -1, yc, sides[0]);
    sideAt(zq, 1, yc, sides[1]);
    const turn = sides[0].turn,
      grade = (gorgeLevel(cx, z - 5) - gorgeLevel(cx, z + 5)) / 10;
    for (
      let i = Math.max(0, Math.floor(((fwd ? 40.01 : cx - reachE) + half) / cell));
      i < n && X(i) < cx + reachE;
      i++
    ) {
      const x = X(i),
        k = j * n + i,
        o = x - cx,
        side = o < 0 ? -1 : 1,
        ao = Math.abs(o),
        S = sides[side < 0 ? 0 : 1];
      const lat = latAt(x, z),
        al = Math.abs(lat);
      if (al <= 9 || (down && lat < 0)) continue;
      const h0 = H[k],
        y = mix(gorgeLevel(x, zq), yc, ss(hw0, hw0 + 8, ao));
      const A = n1(x, z, 2.2),
        B = n2(x, z, 1.0),
        C = n3(x, z, 0.3);
      const hw = hw0 + 0.6 * B,
        e = ao - hw;
      let v,
        rk = 0,
        sc = 0,
        top = 0,
        w;
      if (e < 0 && !fwd) {
        w = wz * ss(9, 14, al);
        const q = ao / hw,
          th = clamp((o + 0.35 * hw * turn) / hw, -1.2, 1.2);
        const dep =
          (1.7 - 0.4 * sat(grade * 2.5)) * Math.sqrt(Math.max(0, 1 - q * q * q)) * (1 - 0.3 * sat(Math.abs(th))) +
          0.22 * C * (1 - q);
        v = y - Math.max(0.12, dep);
      } else {
        const on = ss(0, 4, e),
          a = ao + (0.9 * A + 0.5 * B) * on;
        const raw = y + profile(S, Math.max(a, hw), hw0) + 0.25 * C * on + (a > S.toe && a < S.foot ? 0.5 * B : 0);
        v = raw;
        rk = a >= S.foot ? 1 : 0;
        sc = 1 - rk;
        if (S.laid && a >= S.foot) {
          const run = S.r1 / S.steep,
            u = (a - S.foot) % (run + S.ledge);
          if (u > run) {
            rk = 0;
            sc = 0;
            top = 0.9;
          }
        }
        if (down) {
          const behind = Math.max(0, ao - S.foot);
          const rim = S.rim + 1.5 * A + 0.04 * Math.min(behind, 80) * ss(10, 30, behind);
          if (v > rim - 2) {
            const c = ss(-1, 1, v - rim);
            v = smin(v, rim, 2.5);
            rk *= 1 - c;
            sc *= 1 - c;
            top = Math.max(top, c);
          }
          //
          const fill = v - Math.max(0, behind - 45) * (side > 0 ? 0.25 : 0.3);
          let t;
          if (a < S.foot) t = raw;
          else if (side > 0) {
            let f = fill;
            if (lat < 260 && x > 20) {
              //
              const [ts, tl] = L.trackProject(x, z),
                ke = RT[clamp(Math.round(ts), 0, RN - 1)],
                d = Math.max(0, tl - 10);
              f = smin(
                f,
                ke +
                  d * mix(0.32, 0.1, ss(50, 150, ts)) +
                  80 * (1 - ss(26, 60, ts)) +
                  60 * Math.max(ss(180, 250, tl), ss(190, 260, lat), ss(280, 340, ts)),
                4,
              );
              if (fill - f > 1) {
                rk = 0;
                top = Math.max(top, ss(10, 20, behind));
              }
            }
            t = Math.max(f, h0);
          } else {
            //
            const keep = 1 - ss(38, 70, z + 8 * A);
            t = mix(fill, Math.max(fill, Math.min(h0, raw)), keep);
            t = mix(t, Math.max(h0, fill), Math.max(ss(25, 45, behind) * keep, ss(50, 110, behind)));
            if (h0 > rim + 0.5 && keep > 0.5) {
              top = 0;
              rk = 1;
            }
          }
          t = mix(t, h0, ss(reachE - 80, reachE, ao));
          if (fwd) t = mix(h0, Math.max(h0, t), ss(40, 60, x) * ss(-30, -15, z) * ss(12, 20, L.trackProject(x, z)[1]));
          v = t;
        } else {
          if (I.bay && I.bay[k] > 0) I.bay[k] *= 1 - wz * ss(9, 14, al) * ss(1, 6, h0 - v);
          v = Math.min(h0, mix(v, Math.max(v, h0), ss(reachE - 20, reachE, ao)));
        }
        //
        w = wz * ss(9, 12, al);
        if (al < 90 && e > 0) {
          const s = sAt(x, z),
            fq = clamp(s - K0, 0, KN - 1.01),
            qi = fq | 0,
            E = KE[lat > 0 ? 1 : 0],
            ke = mix(E[qi], E[qi + 1], fq - qi);
          const lobe = Math.sin(s / 9 + (lat > 0 ? 0 : 2)) + 0.6 * Math.sin(s / 4.7 + 1.3);
          const d = Math.max(0, al - 9 - 2 * sat(0.5 + 0.5 * lobe) - Math.max(0, A) * 1.2);
          //
          const lo =
            ke -
            (d < 10 ? d * (1.35 + 0.3 * lobe) : 10 * (1.35 + 0.3 * lobe) + (d - 10) * 0.8) -
            Math.max(0, d - 30) * 0.8;
          const hi = ke + d * (1.6 + 0.3 * lobe);
          if (e > 2 || !down) {
            const b = ss(1, 8, e),
              lim = clamp(v, lo, hi);
            const nv = mix(v, lim, b * (1 - ss(60, 90, al)));
            if (Math.abs(nv - v) > 0.5 && Math.abs(ke - v) > 3) {
              const c = ss(0.5, 3, Math.abs(nv - v));
              rk = mix(rk, 0.4, c);
              sc = mix(sc, 0.6, c);
              top *= 1 - c;
            }
            v = nv;
          }
          v = down ? v : Math.min(v, h0);
        }
      }
      //
      if (down && side < 0 && x < -50 && z < 400) {
        const g = ss(8, 28, Math.hypot(Math.max(0, x + 66), z - 28)) * ss(16, 40, L.trackProject(x, z)[1]);
        v = mix(h0, v, g);
      }
      if (!down && Math.abs(o) > 50 && v < h0) v = mix(h0, v, ss(10, 20, Math.abs(L.trackProject(x, z)[1])));
      const nh = mix(h0, v, w),
        mv = sat(Math.abs(nh - h0) * 0.5);
      if ((!down || fwd) && Math.abs(nh - h0) < 0.01) continue;
      H[k] = nh;
      if (e < 0) {
        I.rock[k] = 0.5;
        I.scree[k] = 0.5;
        I.turf[k] = 0;
        I.lock[k] = 0;
        continue;
      }
      const inK = down && ao < S.foot && !fwd ? w : mv;
      I.rock[k] = mix(I.rock[k], rk, inK);
      I.scree[k] = mix(I.scree[k], sc, inK);
      I.lock[k] *= 1 - inK;
      I.earth[k] *= 1 - inK;
      I.gully[k] *= 1 - inK;
      I.turf[k] = mix(I.turf[k], top, inK);
    }
  }
  if (gi !== 0) return;
  //
  for (let i = boulders.length - 1; i >= 0; i--) {
    const z = boulders[i].pos[2];
    if (z > GZ0 + 6 || (z > UZ0 + 20 && z < UZ1 - 10)) boulders.splice(i, 1);
  }
  const put = (z, q, r, up, idx) => {
    const x = gorgeX(z) + q * gorgeHalf(z),
      y = gorgeLevel(x, z) + up,
      an = rand(5200 + idx)() * 3.14;
    if (Math.abs(latAt(x, z)) < 14) return;
    const i0 = Math.floor((x + half) / cell),
      j0 = Math.floor((z + half) / cell),
      E = Math.ceil((r * 1.5) / cell);
    if (H[j0 * n + i0] > y - 0.3) return;
    boulders.push({ pos: [x, y - r, z], r });
    for (let j = j0 - E; j <= j0 + E; j++)
      for (let i = i0 - E; i <= i0 + E; i++) {
        const a = X(i) - x,
          b = X(j) - z,
          u = (a * Math.cos(an) + b * Math.sin(an)) / (r * 1.3),
          t = (b * Math.cos(an) - a * Math.sin(an)) / (r * 0.9);
        const qq = Math.max(Math.abs(u), Math.abs(t), (Math.abs(u) + Math.abs(t)) * 0.75),
          k = j * n + i,
          tp = y - Math.max(0, qq - 0.45) * r * 1.8;
        if (up > 0.1) {
          if (tp > H[k]) {
            H[k] = tp;
            I.rock[k] = 1;
            I.lock[k] = 1;
          }
        } else H[k] = Math.max(H[k], Math.min(tp, gorgeLevel(X(i), X(j)) - 0.1));
      }
  };
  for (let z = UZ0 + 24, idx = 0; z < 200; idx++) {
    const R = rand(6100 + idx * 13),
      q0 = (R() * 2 - 1) * 0.75,
      r0 = 1.3 + 1.2 * R() * R(),
      cnt = 1 + ((R() * 3.4) | 0),
      proud = R() < 0.3;
    for (let c = 0; c < cnt; c++)
      put(
        z + c * (r0 * 1.6 + 2 * R()),
        clamp(q0 + (c ? (R() - 0.5) * 0.5 : 0), -0.85, 0.85),
        c ? r0 * (0.55 + 0.25 * R()) : r0,
        proud && !c ? 0.5 + 0.6 * R() : -0.12 - 0.15 * R(),
        idx * 5 + c,
      );
    z += 5 + 20 * R() * R();
    if (z > UZ1 - 12 && z < GZ0) z = GZ0 + 8;
  }
}
