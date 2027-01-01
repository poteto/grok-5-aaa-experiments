import { rng, clamp, nearZone } from './util.js';
import { makeView, proj } from './place.js';

const FORE = [
  [0.86, -0.86, 0.24, 3, ['feather', 'comb', 'feather'], -1],
  [-0.9, -0.92, 0.17, 2, ['feather', 'fold'], 1],
  [-0.3, -0.97, 0.12, 2, ['feather', 'comb'], -1],
];

const MID = [
  [-0.78, 3.0, 0.3, 2, ['feather', 'comb']],
  [0.86, 3.4, 0.26, 2, ['feather', 'comb']],
];

export function denseTufts(lib, I, env, guard, id = 'catch') {
  const out = [];
  const M = env.moves?.[id],
    forms = lib.groups?.form;
  if (!M?.length || !forms?.length) return out;
  const H = env.height,
    R = rng((env.seed || 1) * 97 + 13);
  const views = M.map((m) => {
    const w = makeView(m),
      f = m.fox,
      g = H(f[0], f[2]);
    return { w, q: proj(w, f[0], g, f[2]) };
  }).filter((v) => v.q[2] > 1);
  if (!views.length) return out;
  const { w, q: fq } = views[views.length >> 1],
    dF = fq[2];
  for (const v of views) v.brief = Math.hypot(v.w.fox[0] - w.fox[0], v.w.fox[2] - w.fox[2]) > 0.35;
  const why = (out.why = {
    kept: 0,
    route: 0,
    cap: 0,
    hid: 0,
    fox: views.map((v) => [+v.q[0].toFixed(2), +v.q[1].toFixed(2), +v.q[2].toFixed(1)]),
  });
  const gnd = (u, d) => [w.p[0] + (w.f[0] + w.r[0] * u * w.tw) * d, w.p[2] + (w.f[2] + w.r[2] * u * w.tw) * d];
  const kept = (x, z) => (env.keepOut || []).some((k) => !k.calm && Math.hypot(x - k.x, z - k.z) < k.r);
  const free = (x, z, r = 1.0) => {
    if (guard.routeD(x, z) <= r) {
      why.route++;
      return false;
    }
    if (kept(x, z)) {
      why.kept++;
      return false;
    }
    return true;
  };
  const cap = (x, y, z, r, h) => {
    for (const v of views) {
      const q = proj(v.w, x, y, z);
      if (q[2] < 0.5) continue;
      const perM = 1 / (v.q[2] * v.w.tw),
        du = (q[0] - v.q[0]) / perM,
        off = Math.abs(du) - r - (v.brief ? 0.3 : du > 0 ? 0.5 : 0.35);
      const below = (v.q[1] + (v.brief ? 0.12 : 0.02) - q[1]) * v.w.th * q[2];
      h = Math.min(h, Math.max(0, below) + Math.max(0, off) * 2.5);
      if (off < 0 && q[2] >= v.q[2]) return 0;
    }
    return h;
  };
  const seen = (u, d) => {
    let m = -9;
    for (let e = Math.max(2, d - 8); e < d - 0.05; e += 0.12) {
      const [x, z] = gnd(u, e);
      m = Math.max(m, proj(w, x, H(x, z), z)[1]);
    }
    return m;
  };
  const formOf = (kind, h) => {
    let b = null,
      bv = 9;
    for (const A of forms)
      if (A.form === kind) {
        const v = Math.abs(Math.log(A.top / h));
        if (v < bv) {
          bv = v;
          b = A;
        }
      }
    return b;
  };
  const put = (kind, u, d, h, lean, front) => {
    const [x, z] = gnd(u, d),
      y = H(x, z);
    if (!free(x, z, front ? 1.2 : 0.9)) return false;
    const A0 = formOf(kind, h);
    if (!A0) return false;
    const c = cap(x, y, z, 0.03 + h * 0.2, h);
    if (c < 0.06 || c < h * 0.4) {
      why.cap++;
      return false;
    }
    h = Math.min(h, c);
    const A = formOf(kind, h),
      s = clamp(h / A.top, 0.7, 1.4),
      sy = clamp(h / (A.top * s), 0.75, 1.3);
    const e = 0.3,
      gx = (H(x + e, z) - H(x - e, z)) / (2 * e),
      gz = (H(x, z + e) - H(x, z - e)) / (2 * e);
    const rot = Math.atan2(lean * w.r[2], lean * w.r[0]) + R.g() * 0.35,
      v = R.range(0.92, 1.08);
    I.add(A, x, y - 0.02 * s, z, s, rot, {
      sx: gx * 0.6,
      sz: gz * 0.6,
      sy,
      tint: [v, v * 0.99, v * 0.96],
      seed: R(),
      tag: front ? 2 : 1,
    });
    out.push({ x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2), h: +(A.top * s * sy).toFixed(2), kind, front });
    return true;
  };
  const dMin = nearZone(w.fov, dF) + 0.2;
  const depthAt = (u, yv) => {
    for (let d = dMin; d < dF - 0.6; d += 0.08) {
      const [x, z] = gnd(u, d);
      if (proj(w, x, H(x, z), z)[1] > yv) return d;
    }
    return dF - 0.8;
  };
  for (const [u0, yv, rise, n, kinds, lean] of FORE) {
    let got = 0;
    for (let j = 0; j < 24 && got < n; j++) {
      const u = clamp(u0 + lean * got * R.range(0.06, 0.13) + (j > n ? R.g() * 0.04 : R.g() * 0.02), -0.95, 0.95),
        d = depthAt(u, yv + (got ? 0.04 : 0)) + (j > 8 ? R() * 0.6 : R() * 0.3);
      const [x, z] = gnd(u, d),
        y = H(x, z),
        q = proj(w, x, y, z);
      const base = Math.max(q[1], -1, seen(u, d)),
        top = base + 2 * rise * (got ? R.range(0.45, 0.8) : 1);
      const h = clamp((top - q[1]) * w.th * q[2], 0.07, 0.45);
      if (put(kinds[got % kinds.length], u, d, h, got === 2 ? -lean : lean, 1)) got++;
    }
  }
  for (const [u0, back, h0, n, kinds] of MID) {
    let got = 0;
    for (let j = 0; j < 30 && got < n; j++) {
      const u = clamp(u0 + R.g() * (0.04 + j * 0.006), -0.95, 0.95),
        d = dF + back + R.g() * (0.3 + j * 0.05);
      const [x, z] = gnd(u, d),
        y = H(x, z),
        q = proj(w, x, y, z);
      const hid = Math.max(0, (seen(u, d) - q[1]) * w.th * q[2]);
      if (hid > 0.12) {
        why.hid++;
        continue;
      }
      if (put(kinds[got % kinds.length], u, d, Math.min(0.45, h0 * (got ? 0.75 : 1) + hid), u0 < 0 ? 1 : -1, 0)) got++;
    }
  }
  return out;
}
