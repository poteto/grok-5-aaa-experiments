const TAU = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const wrapA = (a) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};

export function makeSchedule(sites, duration, seedPhase = 0) {
  let total = 0;
  for (const s of sites) total += s.dwell + s.dart;
  const k = duration / total;
  const segs = [];
  let t = 0;
  for (let i = 0; i < sites.length; i++) {
    const s = sites[i];
    const dwell = s.dwell * k,
      dart = s.dart * k;
    segs.push({ ...s, t0: t, dwell, dart, i });
    t += dwell + dart;
  }
  return { segs, duration, seedPhase };
}

function segAt(S, t) {
  const T = S.duration;
  t = t + (S.shift || 0);
  t = ((t % T) + T) % T;
  for (let i = S.segs.length - 1; i >= 0; i--) if (t >= S.segs[i].t0) return { i, lt: t - S.segs[i].t0 };
  return { i: 0, lt: 0 };
}

const ease = (u) => {
  const x = clamp(u, 0, 1);
  return x * x * x * (10 + x * (-15 + 6 * x));
};
const easeBurst = (u) => {
  const x = clamp(u, 0, 1);
  const y = 1 - Math.pow(1 - x, 1.6);
  return ease(y) * 0.35 + ease(x) * 0.65;
};

function hoverOff(S, t, amp, ph) {
  const w = TAU / S.duration;
  return [
    amp * (Math.sin(w * 7 * t + ph) * 0.6 + Math.sin(w * 13 * t + ph * 2.1) * 0.4),
    amp * 0.5 * (Math.sin(w * 9 * t + ph * 1.3) * 0.7 + Math.sin(w * 17 * t + ph) * 0.3),
    amp * (Math.sin(w * 5 * t + ph * 0.7) * 0.6 + Math.sin(w * 11 * t + ph * 1.9) * 0.4),
  ];
}

function dartYaw(A, B) {
  const d = Math.hypot(B.p[0] - A.p[0], B.p[1] - A.p[1], B.p[2] - A.p[2]);
  return d < 0.03 ? A.yaw : Math.atan2(B.p[0] - A.p[0], B.p[2] - A.p[2]);
}

export function samplePath(S, t) {
  const { i, lt } = segAt(S, t);
  const A = S.segs[i],
    B = S.segs[(i + 1) % S.segs.length];
  let p,
    yaw,
    speed = 0,
    nest,
    dartU = 0,
    moving = 0,
    tilt = A.tilt || 0,
    trim = A.trim || 0;
  const offA = hoverOff(S, t, mix(0.01, 0.005, A.nest), A.i * 1.7 + S.seedPhase);
  const toB = dartYaw(A, B);
  if (lt < A.dwell) {
    p = [A.p[0] + offA[0], A.p[1] + offA[1], A.p[2] + offA[2]];
    const look =
      0.35 * Math.sin(((TAU * lt) / Math.max(A.dwell, 1e-3)) * 0.5) * (A.i % 2 ? -1 : 1) * mix(1, 0.5, A.nest);
    const turn = Math.abs(wrapA(toB - A.yaw));
    const pre = sstep(A.dwell - Math.min(Math.max(0.45, turn / 3.5), A.dwell * 0.6), A.dwell, lt);
    yaw = A.yaw + look * (1 - pre);
    yaw = yaw + wrapA(toB - yaw) * pre;
    nest = A.nest;
  } else {
    const u = (lt - A.dwell) / A.dart;
    dartU = u;
    const e = easeBurst(u);
    const offB = hoverOff(S, t, mix(0.01, 0.005, B.nest), B.i * 1.7 + S.seedPhase);
    const pa = [A.p[0] + offA[0], A.p[1] + offA[1], A.p[2] + offA[2]];
    const pb = [B.p[0] + offB[0], B.p[1] + offB[1], B.p[2] + offB[2]];
    const lift = (A.arc ?? 0.03) * Math.sin(Math.PI * e);
    p = [mix(pa[0], pb[0], e), mix(pa[1], pb[1], e) + lift, mix(pa[2], pb[2], e)];
    const d = Math.hypot(B.p[0] - A.p[0], B.p[1] - A.p[1], B.p[2] - A.p[2]);
    const turnB = Math.abs(wrapA(B.yaw - toB));
    const arrive = sstep(1 - clamp(turnB / 3.5 / A.dart, 0.4, 0.75), 1.0, u);
    yaw = toB + wrapA(B.yaw - toB) * arrive;
    const de = (easeBurst(Math.min(u + 0.01, 1)) - easeBurst(Math.max(u - 0.01, 0))) / 0.02;
    speed = (de * d) / A.dart;
    moving = Math.sin(Math.PI * clamp(u, 0, 1));
    nest = mix(A.nest, B.nest, e) * (1 - 0.7 * moving);
    tilt = mix(tilt, B.tilt || 0, e);
    trim = mix(trim, B.trim || 0, e);
  }
  return { p, yaw, speed, nest, moving, dartU, tilt, trim };
}

export function fishState(S, t, L) {
  const h = 1 / 60;
  const a = samplePath(S, t - h),
    b = samplePath(S, t),
    c = samplePath(S, t + h);
  const v = [(c.p[0] - a.p[0]) / (2 * h), (c.p[1] - a.p[1]) / (2 * h), (c.p[2] - a.p[2]) / (2 * h)];
  const sp = Math.hypot(v[0], v[1], v[2]);
  const yawRate = wrapA(c.yaw - a.yaw) / (2 * h);
  const hs = Math.hypot(v[0], v[2]);
  let pitch = sp > 0.02 ? clamp(-Math.atan2(v[1], Math.max(hs, 0.05)) * 0.7, -0.3, 0.3) * sstep(0.02, 0.1, sp) : 0;
  pitch += -0.06 + b.trim * (1 - b.moving) + 0.05 * Math.sin(((t * TAU * 3) / S.duration) * 4 + S.seedPhase);
  const roll = clamp(-yawRate * 0.06, -0.35, 0.35) * sstep(0.05, 0.3, sp) + b.tilt * (1 - b.moving);
  return { ...b, v, sp, yawRate, pitch, roll };
}
