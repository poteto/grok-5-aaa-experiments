import { solve, BIND } from './skel.js';
import { sub, mad, norm, mix, smooth, clamp, qmul, qinv, qaxis, qrot, qslerp, qfromto, QI } from './util.js';
const SIDE = 'R',
  HZ = 30,
  SPAN = 10;

function gap(p, r) {
  const x = p[0],
    y = p[1],
    z = p[2];
  const hw = 0.185 + 0.015 * smooth(1.2, 1.4, y),
    hd = z > 0 ? 0.15 : 0.14;
  const e = Math.pow(Math.pow(Math.abs(x) / (hw + r), 2.6) + Math.pow(Math.abs(z) / (hd + r), 2.6), 1 / 2.6);
  const g = (e - 1) * (hd + r);
  return g + Math.max(0, 0.85 - y) * 2 + Math.max(0, y - 1.5) * 2;
}
function frameOf(pose) {
  const S = solve(pose),
    J = S.joint;
  const into = (j) => {
    const iq = qinv(J[j].quat),
      o = J[j].pos,
      b = BIND[j];
    return (p) => {
      const v = qrot(iq, sub(p, o));
      return [v[0] + b[0], v[1] + b[1], v[2] + b[2]];
    };
  };
  return {
    chest: into('chest'),
    spine: into('spine'),
    sh: J['arm' + SIDE].pos,
    el: J['fore' + SIDE].pos,
    wr: J['hand' + SIDE].pos,
  };
}

function clear(f, p, r) {
  const c = f.chest(p);
  return gap(mix(f.spine(p), c, smooth(1.1, 1.3, c[1])), r);
}
function clearance(f, ang) {
  const ax = norm(sub(f.wr, f.sh)),
    el = mad(f.sh, qrot(qaxis(ax, ang), sub(f.el, f.sh)), 1);
  let g = 1;
  for (const u of [0.6, 0.8, 1]) g = Math.min(g, clear(f, mix(f.sh, el, u), u < 0.7 ? 0.04 : u < 0.9 ? 0.06 : 0.07));
  for (const u of [0.25, 0.5, 0.75]) g = Math.min(g, clear(f, mix(el, f.wr, u), 0.06));
  return g;
}

function need(f, sg) {
  let prev = clearance(f, 0);
  if (prev >= 0) return 0;
  let best = prev,
    ba = 0;
  const st = 0.05;
  for (let a = st; a <= 2.0; a += st) {
    const g = clearance(f, sg * a);
    if (g >= 0) return sg * (a - st + st * (-prev / (g - prev)));
    if (g > best + 1e-4) {
      best = g;
      ba = a;
    }
    prev = g;
  }
  return sg * ba;
}

function cost(F, sg) {
  let c = 0;
  for (const f of F) {
    const a = need(f, sg);
    c += Math.abs(a) + 20 * Math.max(0, -clearance(f, a));
  }
  return c;
}
const held = (r) => (r.contacts || []).some((c) => c.who === 'b' && c.hand === SIDE);
/*                                                                                */
export function elbowFix(sample) {
  let fix = null;
  return (t) => leftFix((fix ||= solveTrack(sample))(sample(t), t), t);
}
function solveTrack(sample) {
  const n = SPAN * HZ,
    raw = new Float32Array(n + 1),
    hold = new Uint8Array(n + 1);
  const F = [];
  for (let i = 0; i <= n; i++) {
    const r = sample(i / HZ);
    F.push(r?.b ? frameOf(r.b) : null);
    if (r?.b && held(r)) hold[i] = 1;
  }
  for (let i = 0; i <= n;) {
    if (hold[i] || !F[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j <= n && !hold[j] && F[j]) j++;
    const span = F.slice(i, j),
      sg = cost(span, 1) <= cost(span, -1) ? 1 : -1;
    for (let k = i; k < j; k++) raw[k] = need(F[k], sg);
    i = j;
  }
  const far = new Float32Array(n + 1).fill(1e9);
  for (let i = 0, l = -1e9; i <= n; i++) {
    if (hold[i]) l = i;
    far[i] = (i - l) / HZ;
  }
  for (let i = n, l = 1e9; i >= 0; i--) {
    if (hold[i]) l = i;
    far[i] = Math.min(far[i], (l - i) / HZ);
  }
  const W = 9,
    dil = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) {
    let m = 0;
    for (let k = -W; k <= W; k++) {
      const v = raw[clamp(i + k, 0, n)];
      if (Math.abs(v) > Math.abs(m)) m = v;
    }
    dil[i] = m;
  }
  let cur = dil;
  for (let p = 0; p < 2; p++) {
    const nx = new Float32Array(n + 1),
      w = 5;
    for (let i = 0; i <= n; i++) {
      let s = 0;
      for (let k = -w; k <= w; k++) s += cur[clamp(i + k, 0, n)];
      nx[i] = s / (2 * w + 1);
    }
    cur = nx;
  }
  const A = new Float32Array(n + 1),
    G = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) {
    A[i] = cur[i] * smooth(0, 0.5, far[i]);
    G[i] = smooth(0.15, 0.6, far[i]);
  }
  const at = (C, t) => {
    const u = clamp(t * HZ, 0, n - 1e-3),
      i = Math.floor(u);
    return C[i] + (C[i + 1] - C[i]) * (u - i);
  };
  return (r, t) => {
    const a = at(A, t);
    if (!r?.b || Math.abs(a) < 1e-4) return r;
    const pose = r.b,
      S = solve(pose),
      J = S.joint;
    const ax = norm(sub(J['hand' + SIDE].pos, J['arm' + SIDE].pos));
    const q = qaxis(ax, a),
      qa = qmul(q, J['arm' + SIDE].quat),
      qf = qmul(q, J['fore' + SIDE].quat);
    const fd = norm(sub(J['hand' + SIDE].pos, J['fore' + SIDE].pos)),
      swing = qfromto(fd, qrot(q, fd));
    const roll = qmul(q, qinv(swing)),
      g = at(G, t);
    const qh = qmul(qslerp(QI, qmul(qslerp(QI, swing, 0.6), roll), g), J['hand' + SIDE].quat);
    const rot = {
      ...pose.rot,
      ['arm' + SIDE]: qmul(qinv(J['clav' + SIDE].quat), qa),
      ['hand' + SIDE]: qmul(qinv(qf), qh),
    };
    return { ...r, b: { ...pose, rot } };
  };
}

const LEFT = 0.18;
function leftFix(r, t) {
  const a = LEFT * smooth(7.9, 8.22, t) * smooth(8.72, 8.36, t);
  if (!r?.b || Math.abs(a) < 1e-4) return r;
  const pose = r.b,
    J = solve(pose).joint,
    q = qaxis(norm(sub(J.handL.pos, J.armL.pos)), a);
  const qa = qmul(q, J.armL.quat),
    qf = qmul(q, J.foreL.quat);
  const rot = { ...pose.rot, armL: qmul(qinv(J.clavL.quat), qa), handL: qmul(qinv(qf), J.handL.quat) };
  return { ...r, b: { ...pose, rot } };
}
