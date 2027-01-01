let PATHS = null,
  MOD = null,
  TR = null;
export async function loadPaths() {
  if (!MOD)
    try {
      MOD = await import('../../../../shots.js');
    } catch {}
}
function paths(train) {
  if (PATHS && TR === train) return PATHS;
  PATHS = [];
  TR = train;
  const m = MOD;
  if (!m) return PATHS;
  try {
    const cam = (t) => (m.filmCamera ? m.filmCamera(t, train) : m.shotCamera(t, train));
    (m.FILM_SHOTS || m.SHOTS).forEach((S, i) => {
      const a = cam(S.t0 + 0.02),
        b = cam(S.t1 - 0.02);
      if (!a?.position) return;
      const span = Math.hypot(
        a.position[0] - b.position[0],
        a.position[1] - b.position[1],
        a.position[2] - b.position[2],
      );
      const n = Math.max(6, Math.min(24, Math.ceil(span / 6))),
        cams = [];
      for (let k = 0; k <= n; k++) {
        const c = cam(S.t0 + 0.02 + ((S.t1 - S.t0 - 0.04) * k) / n),
          p = Array.from(c.position),
          q = Array.from(c.target);
        let f = q.map((v, j) => v - p[j]);
        const l = Math.hypot(...f) || 1;
        f = f.map((v) => v / l);
        const rl = Math.hypot(f[0], f[2]) || 1,
          r = [-f[2] / rl, 0, f[0] / rl],
          u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
        cams.push({ p, f, r, u, th: Math.tan(((c.fovY || 40) * Math.PI) / 360) });
      }
      PATHS.push({ i, t0: S.t0, t1: S.t1, late: S.t0 >= 16, cams });
    });
  } catch {}
  return PATHS;
}
export const allPaths = () => paths(TR);
export function shotOf(fr, train) {
  if (!paths(train).length) return null;
  const m = fr.viewProj,
    p = fr.camPos,
    fl = Math.hypot(m[3], m[7], m[11]) || 1,
    f = [m[3] / fl, m[7] / fl, m[11] / fl];
  const th = fl / (Math.hypot(m[1], m[5], m[9]) || 1);
  let best = null,
    bs = 1e9;
  for (const S of PATHS) {
    const C = S.cams;
    for (let k = 0; k < C.length - 1; k++) {
      const a = C[k],
        b = C[k + 1],
        dx = b.p[0] - a.p[0],
        dy = b.p[1] - a.p[1],
        dz = b.p[2] - a.p[2],
        L = dx * dx + dy * dy + dz * dz;
      const ex = p[0] - a.p[0],
        ey = p[1] - a.p[1],
        ez = p[2] - a.p[2],
        u = L > 1e-6 ? Math.min(1, Math.max(0, (ex * dx + ey * dy + ez * dz) / L)) : 0;
      const d = Math.hypot(ex - dx * u, ey - dy * u, ez - dz * u);
      if (d > 8) continue;
      const c = Math.max(f[0] * a.f[0] + f[1] * a.f[1] + f[2] * a.f[2], f[0] * b.f[0] + f[1] * b.f[1] + f[2] * b.f[2]);
      if (c < 0.97) continue;
      const tf = Math.abs(Math.log(th / a.th));
      if (tf > 0.15) continue;
      const s = d + (1 - c) * 200 + tf * 40;
      if (s < bs) {
        bs = s;
        best = S;
      }
    }
  }
  return best;
}
export function shotView(S, F, hidden, aspect = 16 / 9) {
  const N = F.length / 24,
    k = new Float32Array(N),
    dsum = new Float32Array(N),
    dn = new Float32Array(N);
  let nc = 0;
  const step = Math.max(1, Math.floor(S.cams.length / 8));
  for (
    let c = 0;
    c < S.cams.length;
    c += c + step >= S.cams.length && c < S.cams.length - 1 ? S.cams.length - 1 - c : step
  ) {
    const C = S.cams[c],
      hid = hidden ? hidden.at({ camPos: C.p }) : null;
    nc++;
    for (let i = 0; i < N; i++) {
      if (hid && hid[i]) continue;
      const o = i * 24,
        H = F[o + 3],
        rad = H / 2 + F[o + 6] + 2;
      const x = F[o] - C.p[0],
        y = F[o + 1] + H / 2 - C.p[1],
        z = F[o + 2] - C.p[2];
      const d = x * C.f[0] + y * C.f[1] + z * C.f[2];
      if (d < -rad) continue;
      const sx = x * C.r[0] + z * C.r[2],
        sy = x * C.u[0] + y * C.u[1] + z * C.u[2];
      const tx = C.th * aspect * 1.05,
        ty = C.th * 1.05;
      if (Math.abs(sx) - d * tx > rad * Math.sqrt(1 + tx * tx) || Math.abs(sy) - d * ty > rad * Math.sqrt(1 + ty * ty))
        continue;
      const dist = Math.max(1, Math.hypot(x, y, z));
      k[i] = Math.max(k[i], 1 / dist / C.th);
      dsum[i] += dist;
      dn[i]++;
    }
  }
  for (let i = 0; i < N; i++)
    if (dn[i]) {
      dsum[i] /= dn[i];
      dn[i] /= nc;
    }
  return { k, dist: dsum, share: dn };
}
