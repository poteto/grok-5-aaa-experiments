export const SLOTS = 6;
export function gather(pts) {
  const M = new Map();
  for (let i = 0; i < pts.length; i += 3) {
    const k = Math.floor(pts[i] / 1.2) * 4096 + Math.floor(pts[i + 1] / 1.2),
      w = pts[i + 2];
    let c = M.get(k);
    if (!c) M.set(k, (c = [0, 0, 0]));
    c[0] += pts[i] * w;
    c[1] += pts[i + 1] * w;
    c[2] += w;
  }
  const out = [];
  for (const c of M.values()) out.push(c[0] / c[2], c[1] / c[2], c[2]);
  return out;
}
const norm = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function quantile(list, q) {
  let tot = 0;
  for (const p of list) tot += p[1];
  let a = 0;
  for (const p of list) {
    a += p[1];
    if (a >= tot * q) return p[0];
  }
  return list[list.length - 1][0];
}
export function lay(faces, cam, o) {
  const out = faces.map((F) =>
    F.steel ? [F.ax / 7, F.az / 7, 0.62 - (F.mx * F.ax + F.mz * F.az) / 7, F.k] : [0, 0, 0, 0],
  );
  if (!cam || !cam.position || !cam.target) return out;
  const P = Array.from(cam.position),
    f = norm([0, 1, 2].map((i) => cam.target[i] - P[i]));
  const R = norm(cross(f, cam.up ? Array.from(cam.up) : [0, 1, 0])),
    U = cross(R, f);
  const th = Math.tan(((cam.fovY || 20) * Math.PI) / 360);
  const fw = norm([f[0], f[2] - 1e-4]),
    rt = [-fw[1], fw[0]];
  const side = rt[0] * o.key[0] + rt[1] * o.key[1] < 0 ? -1 : 1;
  const key = norm([rt[0] * side * 0.75 - fw[0] * 0.65, rt[1] * side * 0.75 - fw[1] * 0.65]);
  const c = Math.cos(o.turn),
    s = Math.sin(o.turn);
  const sd = [rt[0] * c + fw[0] * s, rt[1] * c + fw[1] * s];
  const along = [-sd[1], sd[0]];
  const tc0 = f[1] < -0.05 ? (13 - P[1]) / f[1] : 100,
    cx = P[0] + f[0] * tc0,
    cz = P[2] + f[2] * tc0;
  faces.forEach((F, n) => {
    const vis = [];
    let area = 0;
    for (let i = 0; i < F.pts.length; i += 3) {
      const x = F.pts[i],
        z = F.pts[i + 1],
        d = [x - P[0], F.y - P[1], z - P[2]],
        zz = dot(d, f);
      if (zz <= 1) continue;
      const sx = dot(d, R) / (zz * th * 1.7778),
        sy = dot(d, U) / (zz * th);
      const e = Math.max(Math.abs(sx), Math.abs(sy));
      if (e > 1) continue;
      let w = F.pts[i + 2] * (e > 0.85 ? 0.5 : 1);
      for (const q of o.cover || []) {
        if (q.y <= F.y + 0.2) continue;
        const t = (q.y - F.y) / Math.max(P[1] - F.y, 1);
        if (Math.hypot(x + (P[0] - x) * t - q.x, z + (P[2] - z) * t - q.z) < q.r) w *= q.k;
      }
      if (w > 0) {
        vis.push([x, z, w]);
        area += w;
      }
    }
    if (vis.length < 4 || area < 3) return;
    let mx = 0,
      mz = 0;
    for (const p of vis) {
      mx += p[0] * p[2];
      mz += p[1] * p[2];
    }
    const tc = [(cx - mx / area) / 10, (cz - mz / area) / 10];
    let best = null;
    for (let i = 0; i < 18; i++) {
      const a = (i * Math.PI) / 18;
      let d = [Math.cos(a), Math.sin(a)];
      const kd = d[0] * key[0] + d[1] * key[1];
      const toC = d[0] * tc[0] + d[1] * tc[1];
      if (kd * 0.5 + toC < 0) d = [-d[0], -d[1]];
      const L = vis.map((p) => [p[0] * d[0] + p[1] * d[1], p[2]]).sort((p, q) => p[0] - q[0]);
      const lo = quantile(L, 0.08),
        hi = quantile(L, 0.92),
        span = hi - lo;
      const al = Math.abs(d[0] * along[0] + d[1] * along[1]);
      const sc = span * (F.steel ? 0.7 + 0.5 * Math.abs(kd) : 1 - o.lean + o.lean * al * al + 0.25 * Math.abs(kd));
      if (!best || sc > best.sc) best = { sc, d, lo, hi, span, L };
    }
    const span = Math.min(Math.max(best.span, 3), o.most || 22);
    const at = quantile(best.L, F.steel ? 0.5 : o.crest);
    if (F.steel) {
      const per = Math.min(10, Math.max(6, 0.75 * span));
      out[n] = [best.d[0] / per, best.d[1] / per, 0.56 - at / per, F.k];
    } else out[n] = [best.d[0] / span, best.d[1] / span, -at / span, F.k];
  });
  return out;
}
