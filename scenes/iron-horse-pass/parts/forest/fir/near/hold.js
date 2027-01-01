const dir = (c) => {
  const v = [0, 1, 2].map((k) => c.target[k] - c.position[k]),
    l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export function makeHold(n, cam) {
  let paths = null;
  const load = () => {
    paths = [];
    for (let i = 0; i < n; i++)
      try {
        const cs = Array.from({ length: 21 }, (_, k) => cam(i, k / 20));
        if (!cs.every((c) => c?.position && c.target)) continue;
        paths.push({ i, cs, ds: cs.map(dir), tol: Math.max(4, dist(cs[0].position, cs[20].position) * 0.15) });
      } catch {}
  };
  return (c) => {
    if (!c?.position || !c.target) return -1;
    if (!paths) load();
    const d = dir(c);
    let best = -1,
      bd = 1e9;
    for (const P of paths)
      for (let k = 0; k < 21; k++) {
        const e = dist(c.position, P.cs[k].position),
          q = P.ds[k],
          a = 1 - (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]);
        if (e > P.tol || a > 0.15) continue;
        const s = e / P.tol + a * 20 + Math.abs(Math.log((c.fovY || 40) / (P.cs[k].fovY || 40))) * 3;
        if (s < bd) {
          bd = s;
          best = P.i;
        }
      }
    return best;
  };
}
export function faceView(shots, t, n) {
  const cam = shots.filmCamera || shots.shotCamera;
  let best = 0,
    out = { turn: null, front: 1 };
  try {
    (shots.FILM_SHOTS || shots.SHOTS || []).forEach((S, j) => {
      if (j > 3) return;
      const c = cam(S.t0 + (S.t1 - S.t0) * 0.7);
      if (!c?.position || !c.target) return;
      const x = t.x - c.position[0],
        z = t.z - c.position[2],
        fx = c.target[0] - c.position[0],
        fz = c.target[2] - c.position[2],
        fl = Math.hypot(fx, fz) || 1;
      const d = (x * fx + z * fz) / fl,
        th = (Math.tan(((c.fovY || 30) * Math.PI) / 360) * 16) / 9,
        side = (x * -fz + z * fx) / fl / (d * th);
      if (d < 1 || Math.abs(side) > 1.1) return;
      const s = (t.height / (d * th)) * (j ? 1 : 1.5);
      if (s > best) {
        best = s;
        const sg = Math.abs(side) > 0.3 ? -Math.sign(side) : n % 2 ? 1 : -1;
        out = { turn: Math.atan2(z, x) + (sg * Math.PI) / 2, front: sg };
      }
    });
  } catch {}
  return out;
}
export const viewOf = (shots, t, turn) => {
  const v = faceView(shots, t, 0);
  return v.turn == null || turn == null ? null : v.turn + (v.front * Math.PI) / 2 - turn;
};
