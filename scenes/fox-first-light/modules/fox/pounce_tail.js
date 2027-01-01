import { lerp, smoothstep, clamp, qRot } from '../../engine/math.js';
import { wander } from './motion.js';
import { curve, win, soft, TAU } from './pounce_curves.js';

const N = 8,
  HZ = 240;

export function buildTail(env, o) {
  const { skel, handover, H, solver } = env;
  const {
    trunkAt,
    headingAt,
    wave,
    shakeQ,
    tH,
    tC,
    tL,
    tA,
    tI,
    tE,
    tS,
    tOut,
    tGo,
    tEnd,
    gaitPhase,
    camSide,
    kickPhase,
  } = o;
  const bones = Array.from({ length: N }, (_, i) => skel.bones[skel.index['tail' + i]]);
  const seg = bones.map((b) => [b.tail[0] - b.head[0], b.tail[1] - b.head[1], b.tail[2] - b.head[2]]);
  const L = bones.map((b) => b.len),
    rest = Math.atan2(seg[0][1], -seg[0][0]);
  const pel = skel.index.pelvis;
  const rootC = curve(
    [
      [tH, -0.6],
      [tH + 0.45, -0.2],
      [tC, -0.18],
      [tC + 0.12, -0.25],
      [tL, -0.38],
      [tL + 0.1, -0.3],
      [tA, 0.2],
      [tA + 0.13, 0.65],
      [tI, 0.9],
      [tI + 0.12, 1.05],
      [tI + 0.25, 0.95],
      [tI + 0.45, 0.65],
      [tI + 0.7, 0.45],
      [tOut, 0.3],
      [tOut + 0.4, 0.0],
      [tE, -0.2],
      [tE + 0.45, -0.22],
      [tS - 0.2, -0.24],
      [tS + 0.7, -0.42],
      [tGo, -0.42],
      [tGo + 0.7, -0.14],
    ],
    0.3,
  );
  const tipC = curve(
    [
      [tH, -0.4],
      [tH + 0.45, -0.1],
      [tC, -0.05],
      [tC + 0.12, -0.1],
      [tL, -0.4],
      [tL + 0.1, -0.45],
      [tA, -0.4],
      [tA + 0.13, 0.05],
      [tI, 0.35],
      [tI + 0.12, 0.45],
      [tI + 0.25, 0.15],
      [tI + 0.45, -0.45],
      [tI + 0.7, -0.75],
      [tOut, -0.8],
      [tOut + 0.4, -0.8],
      [tE, -0.78],
      [tE + 0.45, -0.7],
      [tS - 0.2, -0.7],
      [tS + 0.7, -0.72],
      [tGo, -0.7],
      [tGo + 0.7, -0.5],
    ],
    0.3,
  );
  const flickC = curve([
    [tH, 0.3],
    [tC, 0.25],
    [tL + 0.1, 0.1],
    [tI + 0.3, 0.0],
    [tOut, 0.0],
    [tE + 0.5, 0.15],
    [tS + 0.7, 0.4],
    [tGo, 0.4],
    [tGo + 0.7, 0.2],
  ]);
  const sideC = curve([
    [tH, 0],
    [tC, 0.12],
    [tA, -0.15],
    [tI, 0.05],
    [tI + 0.5, -0.2],
    [tOut, 0.15],
    [tE, -0.1],
    [tS + 0.5, 0.1 * camSide],
    [tGo, 0.05],
    [tGo + 0.8, 0],
  ]);
  const toneC = curve([
    [tH, 1],
    [tC, 1],
    [tL, 1.3],
    [tI + 0.3, 1.3],
    [tI + 0.8, 0.9],
    [tE, 1],
    [tGo + 0.7, 1.1],
  ]);
  const n = Math.ceil((tEnd - tH) * HZ) + 2,
    dt = 1 / HZ;
  const EL = new Float32Array(n * N),
    HD = new Float32Array(n * N),
    TW = new Float32Array(n * N);
  const T0 = solver.solve(handover);
  const x = [],
    vx = new Array(N).fill(0),
    y = [],
    vy = new Array(N).fill(0);
  for (let i = 0; i < N; i++) {
    const d = qRot(T0[skel.index['tail' + i]].q, seg[i]);
    x.push(Math.atan2(d[1], Math.hypot(d[0], d[2])));
    let h = Math.atan2(-d[2], -d[0]);
    while (h - handover.heading > Math.PI) h -= TAU;
    while (h - handover.heading < -Math.PI) h += TAU;
    y.push(h);
  }
  const x0 = x.slice(),
    y0 = y.map((v) => v - handover.heading);
  let prev = null,
    vel = [0, 0, 0],
    acc = [0, 0, 0];
  const smax = (a, b, k) => {
    const h = clamp(0.5 + (0.5 * (a - b)) / k, 0, 1);
    return lerp(b, a, h) + k * h * (1 - h);
  };
  const smin = (a, b, k) => -smax(-a, -b, k);
  for (let s = 0; s < n; s++) {
    const t = tH + s * dt,
      c = trunkAt(t),
      T = solver.trunk(c);
    const root = solver.carry(T, pel, bones[0].head),
      h = headingAt(t);
    const bx = -Math.cos(h),
      bz = -Math.sin(h),
      rx = -Math.sin(h),
      rz = Math.cos(h);
    const back = qRot(T[pel].q, [-1, 0, 0]);
    const line = Math.atan2(back[1], back[0] * bx + back[2] * bz) + rest;
    if (prev) {
      const v = [0, 1, 2].map((k) => (root[k] - prev[k]) / dt);
      if (s > 1) {
        let a = [0, 1, 2].map((k) => (v[k] - vel[k]) / dt);
        const al = Math.hypot(...a);
        if (al > 35) a = a.map((q) => (q * 35) / al);
        acc = acc.map((q, k) => lerp(q, a[k], 0.12));
      }
      vel = v;
    }
    prev = root;
    const aB = acc[0] * bx + acc[2] * bz,
      aR = acc[0] * rx + acc[2] * rz;
    const live = smoothstep(tH, tH + 0.4, t);
    const tone = toneC(t);
    const wig = win(tH + 0.4, tH + 0.55, tC, tC + 0.12, t);
    const dig = 0.6 * win(tI + 0.3, tI + 0.55, tOut - 0.1, tOut + 0.3, t);
    const tr = smoothstep(tGo + 0.1, tGo + 0.8, t);
    const idle = smoothstep(tS - 0.2, tS + 0.6, t) * (1 - tr);
    const shk = win(tE + 0.3, tE + 0.5, tS - 0.1, tS + 0.2, t);
    const gp = TAU * gaitPhase(t);
    let lagE = 0,
      lagY = 0,
      p = root,
      pe = line,
      py = h;
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N,
        td = t - 0.16 * u;
      const sh = u * (1.5 - 0.5 * u);
      let e =
        lerp(rootC(td), tipC(td), sh) +
        flickC(td) * u ** 3 -
        0.08 * Math.sin(Math.PI * u) * (1 - win(tL, tA, tI + 0.3, tOut, t));
      let w = h + sideC(td) * (0.3 + u);
      e = lerp(x0[i], e, live);
      w = lerp(h + y0[i], w, live);
      w += wig * 0.3 * Math.sin(TAU * 4.2 * (t - tH) - 2.4 * u) * (0.3 + u);
      w += dig * 0.4 * Math.sin(kickPhase(t) * 0.5 - 2.6 * u) * (0.2 + u);
      e += dig * 0.16 * Math.sin(kickPhase(t) * 0.5 + 1.2 - 2.6 * u) * u;
      w += tr * (0.26 * Math.sin(gp - 2.8 * u) + 0.1 * wander(t * 1.1 - 0.4 * u, 3)) * (0.25 + u);
      e += tr * 0.1 * Math.sin(2 * gp - 2.8 * u) * u;
      w += idle * 0.22 * wander(t * 1.2 - 0.3 * u, 7) * (0.3 + u);
      const om = TAU * lerp(6, 2.6, u) * tone,
        z = 0.55;
      const gain = (3 + 9 * u) * (1 - 0.9 * shk) * live;
      const fe = -gain * (acc[1] * Math.cos(x[i]) - aB * Math.sin(x[i]));
      const ge = e + 0.5 * lagE,
        gy = w + 0.5 * lagY;
      vx[i] += (om * om * (ge - x[i]) - 2 * z * om * vx[i] + fe) * dt;
      x[i] += vx[i] * dt;
      vy[i] += (om * om * (gy - y[i]) - 2 * z * om * vy[i] + gain * aR) * dt;
      y[i] += vy[i] * dt;
      lagE = soft(x[i] - e, 0.6);
      lagY = soft(y[i] - w, 0.6);
      let oe = e + lagE,
        oy = w + lagY,
        tw = 0;
      if (shk > 0) {
        const lag = 0.15 + 0.07 * u,
          wv = wave(t, lag);
        oy += (0.2 + 0.35 * u) * wv;
        oe += (0.08 + 0.22 * u) * shakeQ(t, lag);
        tw = 0.7 * wv;
      }
      const lim = i ? lerp(0.22, 0.36, u) : 0.75;
      oe = pe + smin(smax(oe - pe, -lim, 0.12), lim, 0.12);
      oe = smin(oe, 1.4, 0.2);
      const ylim = i ? 0.3 : 0.6;
      oy = py + smin(smax(oy - py, -ylim, 0.1), ylim, 0.1);
      const hx = -Math.cos(oy),
        hz = -Math.sin(oy),
        l = L[i];
      const clear = 0.045 + 0.03 * Math.sin(Math.PI * Math.min(1, u * 1.1));
      const g = H(p[0] + hx * l, p[2] + hz * l) + clear;
      const lo = Math.asin(clamp((g - p[1]) / l, -1, 0.7)) - Math.max(0, -1 - (g - p[1]) / l);
      oe = smax(oe, lo, 0.25);
      const k = s * N + i;
      EL[k] = oe;
      HD[k] = oy;
      TW[k] = tw;
      pe = oe;
      py = oy;
      p = [p[0] + hx * Math.cos(oe) * l, p[1] + Math.sin(oe) * l, p[2] + hz * Math.cos(oe) * l];
    }
  }
  return (c, t) => {
    const f = clamp((t - tH) * HZ, 0, n - 1.001),
      s = Math.floor(f),
      a = f - s;
    const get = (A) => {
      const r = new Array(N);
      for (let i = 0; i < N; i++) r[i] = lerp(A[s * N + i], A[(s + 1) * N + i], a);
      return r;
    };
    c.tailLift = handover.tailLift;
    c.tailCurl = handover.tailCurl;
    c.tailSide = handover.tailSide;
    c.tailYaw = handover.tailYaw;
    c.tailP = handover.tailP.slice();
    c.tailY = handover.tailY.slice();
    c.tailW = { w: smoothstep(tH, tH + 0.25, t), el: get(EL), hd: get(HD), tw: get(TW) };
    c.tailFloor = handover.tailFloor * 0.8;
  };
}
