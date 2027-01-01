import * as V from '../../../world/geo/vast.js';
import { SUN_DIR } from '../../../world/sun.js';
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const LIMITS = { rMin: 500, rFade: 80, wall: 15, cliff: 10, strip: 1.5, stripHalf: 16, stripFade: 30 };
export function fallsOf() {
  const c = V.CUES?.falls?.[0];
  if (!c) return null;
  const l = Math.hypot(c.dir[0], c.dir[1]) || 1,
    d = [c.dir[0] / l, c.dir[1] / l];
  return {
    lip: c.lip.slice(),
    foot: c.foot.slice(),
    d,
    side: [-d[1], d[0]],
    drop: c.drop,
    half: c.halfWidth || 10,
    run: 48,
  };
}
export function makeSite(grids, o = {}) {
  const L = { ...LIMITS, ...(o.limits || {}) };
  const inner = grids.map((g) => g.half - g.half / g.n);
  const pick = (x, z) => {
    const m = Math.max(Math.abs(x), Math.abs(z));
    for (let i = 0; i < grids.length - 1; i++) if (m < inner[i]) return i;
    return grids.length - 1;
  };
  const H = (x, z) => {
    const g = grids[pick(x, z)],
      n = g.n,
      c = n / (2 * g.half),
      a = g.heights;
    const fx = clamp((x + g.half) * c - 0.5, 0, n - 1.001),
      fz = clamp((z + g.half) * c - 0.5, 0, n - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * n + i;
    return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + n] * (1 - u) + a[k + n + 1] * u) * v;
  };
  const cell = (x, z) => {
    const g = grids[pick(x, z)];
    return (2 * g.half) / g.n;
  };
  const N = (x, z, e = Math.max(4, cell(x, z))) => {
    const a = H(x - e, z) - H(x + e, z),
      b = H(x, z - e) - H(x, z + e),
      l = 1 / Math.hypot(a, 2 * e, b);
    return [a * l, 2 * e * l, b * l];
  };
  const geo = (x, z, ch) => {
    const g = grids[pick(x, z)];
    if (!g.geo) return 1;
    const n = g.n,
      c = n / (2 * g.half),
      a = g.geo;
    const fx = clamp((x + g.half) * c - 0.5, 0, n - 1.001),
      fz = clamp((z + g.half) * c - 0.5, 0, n - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = (j * n + i) * 4 + ch,
      k2 = k + n * 4;
    return ((a[k] * (1 - u) + a[k + 4] * u) * (1 - v) + (a[k2] * (1 - u) + a[k2 + 4] * u) * v) / 255;
  };
  const clear = (x, z) => {
    const g = grids[pick(x, z)];
    return (geo(x, z, 2) - 0.5) * 2 * (g.clearRange || 18);
  };
  const landSun = (x, z) => {
    const pen = pick(x, z) < 2 ? 2.5 : 4;
    return ss(-pen, pen, clear(x, z) + 0.6 * pen);
  };
  const landOcc = (x, z) => geo(x, z, 3);
  const NAMES = [
    'rock',
    'scree',
    'gravel',
    'forest',
    'larch',
    'stature',
    'ava',
    'meadow',
    'w',
    'ledge',
    'cav',
    'moist',
  ];
  const P = grids.map((g) => g.vcover),
    lim = P.map((p) => (p ? p.half - (4 * p.half) / p.n : -1)),
    out = {};
  for (const k of NAMES) out[k] = 0;
  const cover = (x, z) => {
    const m = Math.max(Math.abs(x), Math.abs(z)),
      p = P[m < lim[0] ? 0 : m < lim[1] ? 1 : 2];
    if (!p) return out;
    const n = p.n,
      fx = clamp((((x + p.half) / p.half) * n) / 2 - 0.5, 0, n - 1.001),
      fz = clamp((((z + p.half) / p.half) * n) / 2 - 0.5, 0, n - 1.001);
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = (j * n + i) * 4,
      k2 = k + n * 4;
    const a = ((1 - u) * (1 - v)) / 255,
      b = (u * (1 - v)) / 255,
      c = ((1 - u) * v) / 255,
      d = (u * v) / 255;
    for (let l = 0; l < 3; l++) {
      const A = l === 0 ? p.A : l === 1 ? p.B : p.C;
      for (let q = 0; q < 4; q++)
        out[NAMES[l * 4 + q]] = A[k + q] * a + A[k + 4 + q] * b + A[k2 + q] * c + A[k2 + 4 + q] * d;
    }
    out.stature *= 1.25;
    out.cav = out.cav * 2 - 1;
    return out;
  };
  const F = fallsOf();
  const CS = 8,
    C0 = -720,
    NC = 150;
  if (F) {
    F.at = (s, b) => [F.lip[0] + F.d[0] * s + F.side[0] * b, F.lip[2] + F.d[1] * s + F.side[1] * b];
    F.local = (x, z) => {
      const px = x - F.lip[0],
        pz = z - F.lip[2];
      return [px * F.d[0] + pz * F.d[1], px * F.side[0] + pz * F.side[1]];
    };
    const G = (s, b = 0) => H(F.lip[0] + F.d[0] * s + F.side[0] * b, F.lip[2] + F.d[1] * s + F.side[1] * b);
    let run = 10;
    while (run < 200 && G(run) > F.lip[1] - F.drop * 0.9) run += 2;
    F.run = Math.max(run + 20, F.drop * 0.22);
    const C = Array.from({ length: NC }, (_, i) => ({ s: C0 + i * CS, b: 0, y: 0, w: 0 }));
    const i0 = Math.round(-C0 / CS);
    const follow = (from, step, up) => {
      let x = 0,
        top = G(C[from].s),
        end = from,
        alive = 1;
      for (let i = from; i >= 0 && i < NC; i += step) {
        const c = C[i];
        let bx = x,
          bs = 1e9;
        const far = Math.abs(c.s - C[from].s);
        const bed = (s, q) => G(s, q) + 0.35 * (G(s, q - 14) + G(s, q + 14));
        for (let k = -10; k <= 10; k += 2) {
          const v =
            bed(c.s, x + k) + 0.5 * bed(c.s + step * 24, x + k * 2) + Math.abs(k) * 0.3 + Math.abs(x + k) * 0.01;
          if (v < bs) {
            bs = v;
            bx = x + k;
          }
        }
        x = clamp(bx, -220, 220) * ss(0, 40, far);
        c.b = x;
        c.y = G(c.s, x);
        if (up ? c.y < top - 8 : c.y > top + 8) alive = 0;
        top = up ? Math.max(top, c.y) : Math.min(top, c.y);
        if (alive) end = i;
      }
      return C[end].s;
    };
    const head = follow(i0 - 1, -1, true),
      tail = follow(i0 + Math.ceil(run / CS), 1, false);
    for (let it = 0; it < 5; it++) for (let i = 1; i < NC - 1; i++) C[i].b = (C[i - 1].b + 2 * C[i].b + C[i + 1].b) / 4;
    const reach = Math.max(100, Math.min(650, -head)),
      outl = Math.max(120, Math.min(300, tail - run));
    for (const c of C) {
      c.y = G(c.s, c.b);
      c.w = c.s < 0 ? 1 - ss(reach * 0.7, reach, -c.s) : c.s > run ? 1 - ss(outl * 0.7, outl, c.s - run) : 1;
      const q = F.at(c.s, c.b);
      c.x = q[0];
      c.z = q[1];
    }
    F.course = C;
    F.strip = (x, z) => {
      const px = x - F.lip[0],
        pz = z - F.lip[2];
      if (Math.abs(px) > 900 || Math.abs(pz) > 900) return 0;
      const s = px * F.d[0] + pz * F.d[1],
        b = px * F.side[0] + pz * F.side[1];
      const q = clamp((s - C0) / CS, 0, NC - 1.001),
        i = q | 0,
        t = q - i,
        cb = mix(C[i].b, C[i + 1].b, t),
        w = mix(C[i].w, C[i + 1].w, t);
      const onFace = ss(-40, -20, s) * (1 - ss(run + 30, run + 60, s));
      const half = mix(L.stripHalf * 0.75, L.stripHalf + 6 * ss(run - 10, run + 20, s), onFace);
      return Math.max(w, onFace) * (1 - ss(half, half + L.stripFade, Math.abs(b - cb)));
    };
    F.cliff = (x, z) => 1 - ss(450, 650, Math.hypot(x - F.lip[0], z - F.lip[2]));
  }
  const ham = V.CUES?.hamlet;
  const claim = (x, z) => (V.valleyClaim ? V.valleyClaim(x, z) : 1);
  const riverGap = (x, z) => {
    if (!V.riverX || z < -4800 || z > 1700) return 1e9;
    return Math.abs(x - V.riverX(z)) - V.riverHalf(z);
  };
  const zone = (x, z) => {
    const r = Math.hypot(x, z);
    if (r <= L.rMin) return 0;
    let k = ss(L.rMin, L.rMin + L.rFade, r) * ss(0.3, 0.8, claim(x, z));
    if (k <= 0) return 0;
    if (ham) k *= ss(ham.r, ham.r + 60, Math.hypot(x - ham.x, z - ham.z));
    return k * ss(10, 40, riverGap(x, z));
  };
  const room = (x, z) => {
    const k = zone(x, z);
    if (k <= 0) return 0;
    if (!F) return L.wall * k;
    return mix(mix(L.wall, L.cliff, F.cliff(x, z)), L.strip, F.strip(x, z)) * k;
  };
  const off = (x, y, z) => {
    const n = N(x, z, 6);
    return (y - H(x, z)) * n[1];
  };
  const hl = Math.hypot(SUN_DIR[0], SUN_DIR[2]),
    sx = SUN_DIR[0] / hl,
    sz = SUN_DIR[2] / hl,
    rise = SUN_DIR[1] / hl;
  const sun = (x, y, z, h = H, max = 4000, soft = 0.012) => {
    let m = 1e9;
    for (let d = 3; d < max; d *= 1.15) {
      const c = (y + rise * d - h(x + sx * d, z + sz * d)) / d;
      if (c < m) m = c;
      if (m < -soft) return 0;
    }
    return ss(-soft, soft, m);
  };
  return {
    limits: L,
    grids,
    H,
    N,
    cell,
    cover,
    clear,
    landSun,
    landOcc,
    sun,
    sunDir: SUN_DIR.slice(),
    falls: F,
    claim,
    zone,
    room,
    off,
    plan: V,
  };
}
export function camsOf(FILM_SHOTS, per = 4) {
  const out = [];
  (FILM_SHOTS || []).forEach((S, i) => {
    const K = S.keys || [],
      st = Math.max(1, Math.floor(K.length / per));
    K.forEach((k, j) => {
      if (j % st && j !== K.length - 1) return;
      const p = [k[1], k[2], k[3]],
        q = [k[4], k[5], k[6]];
      let f = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      const fl = Math.hypot(...f);
      f = f.map((v) => v / fl);
      let r = [-f[2], 0, f[0]];
      const rl = Math.hypot(r[0], r[2]);
      r = [r[0] / rl, 0, r[2] / rl];
      const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
      const fov = S.fov > 3.2 ? S.fov : (S.fov * 180) / Math.PI,
        ty = Math.tan((fov * Math.PI) / 360);
      out.push({ shot: i + 1, t: k[0], p, q, f, r, u, fov, ty, tx: (ty * 16) / 9, px: (2 * ty) / 1080 });
    });
  });
  return out;
}
export function footprint(cams, x, y, z, pad = 0, shots = null) {
  let best = Infinity;
  for (const c of cams) {
    if (shots && !shots.includes(c.shot)) continue;
    const dx = x - c.p[0],
      dy = y - c.p[1],
      dz = z - c.p[2],
      d = dx * c.f[0] + dy * c.f[1] + dz * c.f[2];
    if (d < 1) continue;
    if (
      Math.abs(dx * c.r[0] + dz * c.r[2]) > d * c.tx + pad ||
      Math.abs(dx * c.u[0] + dy * c.u[1] + dz * c.u[2]) > d * c.ty + pad
    )
      continue;
    const m = Math.hypot(dx, dy, dz) * c.px;
    if (m < best) best = m;
  }
  return best;
}
