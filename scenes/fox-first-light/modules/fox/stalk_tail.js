import { N, HZ, bake, sample, blur, spring, track, drift, clamp, ramp, hold, tOf } from './stalk_curves.js';

const accel = (a) => {
  const s = blur(a, 0.1);
  return bake((t, i) => (i < 1 || i > N - 2 ? 0 : (s[i + 1] - 2 * s[i] + s[i - 1]) * HZ * HZ));
};

export function bakeTail({ sway, hipY, dist, hipYaw, moving, G }) {
  const ay = accel(hipY),
    ax = accel(dist),
    aw = accel(hipYaw);
  const S = G.stop;
  const carriage = track(0.0, [
    [S - 0.1, S + 0.6, -0.05],
    [S + 0.8, S + 1.5, 0.03],
    [S + 1.7, S + 2.3, -0.02],
  ]);
  const gesture = track(0, [
    [S + 0.1, S + 0.8, 0.2],
    [S + 0.9, S + 1.6, -0.14],
    [S + 1.7, S + 2.3, 0.0],
  ]);
  const frozen = (t) => G.freezes.reduce((v, f) => Math.max(v, hold(f.a, f.held + 0.1, f.release, f.b + 0.2, t)), 0);
  const lean = (t) =>
    G.freezes.reduce((v, f, k) => v + (k % 2 ? -1 : 1) * 0.14 * hold(f.a, f.held + 0.15, f.release, f.b + 0.3, t), 0);
  const act = blur(
    bake((t, i) => Math.max(moving[i], 0) * (1 - ramp(S - 0.3, S + 0.3, t))),
    0.15,
  );
  const yawT = bake((t, i) => {
    const ph = 2 * Math.PI * G.phase(t);
    return act[i] * (0.28 * Math.sin(ph) + 0.05 * sway[i]) + lean(t) + gesture(t) + 0.05 * drift(t, 3);
  });
  const pitT = bake((t, i) => {
    const ph = 2 * Math.PI * G.phase(t);
    return (
      carriage(t) -
      0.07 * frozen(t) +
      act[i] * (0.05 + 0.1 * Math.sin(ph + 1.4) + 0.04 * Math.sin(2 * ph + 0.6)) +
      0.025 * drift(t, 8)
    );
  });
  const fP = bake((t, i) => clamp(-3 * ay[i] - 0.7 * ax[i], -12, 12));
  const fY = bake((t, i) => 0.4 * aw[i]);
  const y0 = spring(yawT, 2.2, 0.6, fY),
    p0 = spring(pitT, 2.2, 0.6, fP);
  const Y = [y0],
    P = [p0];
  for (let k = 1; k < 8; k++) {
    const d = 0.022 + 0.004 * k;
    Y.push(
      blur(
        bake((t) => sample(Y[k - 1], t - d)),
        0.02,
      ),
    );
    P.push(
      blur(
        bake((t) => sample(P[k - 1], t - d)),
        0.02,
      ),
    );
  }
  const gy = (k) => 0.45 + 0.13 * k,
    gp = (k) => 0.5 + 0.15 * k;
  return (c, t, w) => {
    let py = 0,
      pp = 0;
    for (let k = 0; k < 8; k++) {
      const yk = gy(k) * sample(Y[k], t),
        pk = gp(k) * sample(P[k], t);
      c.tailY[k] += w * (yk - py);
      c.tailP[k] += w * (pk - pp);
      py = yk;
      pp = pk;
    }
  };
}

export function bakeHang({ skel, H, solver }, trunkAt, clear) {
  const links = Array.from({ length: 8 }, (_, k) => skel.bones[skel.index['tail' + k]]);
  const rest = links.map((b) => Math.atan2(b.head[1] - b.tail[1], b.head[0] - b.tail[0]));
  const len = links.reduce((s, b) => s + b.len, 0);
  const droop = [0.7, 0.95, 1.1, 1.12, 1.0, 0.8, 0.58, 0.4];
  const fall = (s) => links.reduce((a, b, k) => a + b.len * Math.sin(droop[k] * s), 0);
  const pel = skel.bones[skel.index.pelvis];
  const K = new Float64Array(N),
    R = new Float64Array(N);
  for (let i = 0; i < N; i += 3) {
    const t = tOf(i),
      c = trunkAt(t);
    const root = solver.point(c, 'pelvis', links[0].head);
    const back = solver.point(c, 'pelvis', [pel.head[0] - 0.1, pel.head[1], pel.head[2]]),
      at = solver.point(c, 'pelvis', pel.head);
    const rise = Math.asin(clamp((back[1] - at[1]) / 0.1, -1, 1));
    const gx = root[0] - Math.cos(c.heading) * len * 0.75,
      gz = root[2] - Math.sin(c.heading) * len * 0.75;
    const want = root[1] - H(gx, gz) - clear(t);
    let lo = 0.3,
      hi = 1.4;
    for (let j = 0; j < 14; j++) {
      const m = 0.5 * (lo + hi);
      if (fall(m) < want) lo = m;
      else hi = m;
    }
    for (let j = 0; j < 3 && i + j < N; j++) {
      K[i + j] = lo;
      R[i + j] = rise;
    }
  }
  const Ks = blur(K, 0.18),
    Rs = blur(R, 0.1);
  return (c, t) => {
    const s = sample(Ks, t),
      r = sample(Rs, t);
    c.tailCurl = 0;
    c.tailLift = 0;
    let prev = 0;
    for (let k = 0; k < 8; k++) {
      const up = -(droop[k] * s - rest[k]) - r;
      if (k === 0) {
        c.tailLift = up;
        c.tailP[k] = 0;
      } else c.tailP[k] = up - prev;
      prev = up;
    }
  };
}
