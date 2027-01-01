import { clamp, sstep, rng, vnoise } from '../solver/common.js';
import { footprint, footClaws } from '../solver/granular.js';

export const GROUND_TUNE = {
  on: true,
  depth: 0.92,
  soleDepth: 1.05,
  moat: 0.35,
  wall: 0.45,
  rimHeight: 0.3,
  rimWidth: 1.15,
  rimMax: 0.48,
  lead: 0.6,
  lumps: 0.6,
  soft: 0.7,
  rise: 0.25,
  oldHeaps: 0.6,
  furrow: 2.6,
  furrowWidth: 0.75,
  spoil: 0.4,
  dark: 0.85,
  pale: 0.8,
};

export function shapeRims(I, bed, r, seed = 1) {
  const T = GROUND_TUNE;
  if (!T.on || !r?.keys?.length || r.keys.length < 2 || !I?.pads?.length) return r;
  const { n, size, center, depth } = bed,
    cell = size / n,
    ox = center[0] - size / 2,
    oz = center[1] - size / 2;
  const X = (i) => ox + (i + 0.5) * cell,
    Z = (j) => oz + (j + 0.5) * cell;
  const hz = I.hz || 30,
    t0 = I.t0 ?? 0,
    pf = I.perch?.forward || [1, 0, 0];
  const prints = [];
  I.pads.forEach((P, k) => {
    const d = P.track?.d;
    if (!d) return;
    for (let i = 0; i < I.n; i++) {
      if (!d[i * 16 + 15]) continue;
      let e = i;
      while (e + 1 < I.n && d[(e + 1) * 16 + 15]) e++;
      const ta = t0 + i / hz,
        tb = t0 + e / hz,
        o = (i + Math.min(e - i, 6)) * 16;
      const find = (kind, t) =>
        (I.strikes || []).find((s) => s.kind === kind && s.pad === k && Math.abs(s.t - t) < 0.4);
      const on = find('contact', ta),
        off = e < I.n - 1 ? find('release', tb) : null;
      const fl = Math.hypot(d[o + 12], d[o + 14]) || 1;
      const p = {
        x: d[o],
        z: d[o + 2],
        fx: d[o + 12] / fl,
        fz: d[o + 14] / fl,
        A: P.halfLength || 0.9,
        B: P.halfWidth || 0.75,
        k,
        tc: on ? Math.min(on.t, ta) : ta,
        tr: off ? Math.max(off.t, tb) : tb,
        str: on?.eRel !== undefined ? clamp(Math.pow(on.eRel, 0.25), 0.4, 1.15) : on?.gentle ? T.soft : 1,
        launch: !!off && !off.gentle,
      };
      const ix = on?.impulse?.[0] || 0,
        iz = on?.impulse?.[2] || 0,
        il = Math.hypot(ix, iz);
      let lx = p.fx + (il > 1 ? ix / il : 0),
        lz = p.fz + (il > 1 ? iz / il : 0);
      const ll = Math.hypot(lx, lz) || 1;
      p.lx = lx / ll;
      p.lz = lz / ll;
      let gx = off?.impulse?.[0] || 0,
        gz = off?.impulse?.[2] || 0;
      const gl = Math.hypot(gx, gz);
      if (gl < 1e-3 || gx * pf[0] + gz * pf[2] > -0.3 * gl) {
        gx = -pf[0];
        gz = -pf[2];
      }
      const g2 = Math.hypot(gx, gz) || 1;
      p.gx = gx / g2;
      p.gz = gz / g2;
      const sh = {
        x: p.x,
        z: p.z,
        fwdX: p.fx,
        fwdZ: p.fz,
        halfLength: p.A,
        halfWidth: p.B,
        kind: P.kind === 'knuckle' ? 'knuckle' : 'pad',
        side: P.side || 1,
        spread: 0.6,
        claws: P.claws,
      };
      sh.claws = footClaws(sh);
      p.lobes = footprint(sh)
        .filter((l) => l[8] !== 1)
        .map((l) => [l[0], l[1], l[2], l[3], Math.max(l[4], 0.3 * p.B), Math.max(l[5], 0.26 * p.B)]);
      if (p.lobes.length && bed.cover(p.x, p.z) > 0.03) prints.push(p);
      i = e;
    }
  });
  if (!prints.length) return r;
  const sd = (p, x, z) => {
    let m = 1e9;
    for (const l of p.lobes) {
      const bx = l[2] - l[0],
        bz = l[3] - l[1],
        ax = x - l[0],
        az = z - l[1],
        u = clamp((ax * bx + az * bz) / (bx * bx + bz * bz + 1e-9));
      const q = Math.hypot(ax - bx * u, az - bz * u) - (l[4] + (l[5] - l[4]) * u);
      if (q < m) m = q;
    }
    return m;
  };
  for (const [pi, p] of prints.entries()) {
    const sc = clamp(Math.sqrt(p.A * p.B) / 0.86, 0.6, 1.5),
      R = rng(seed * 53 + pi * 17 + 5),
      ph = R() * 50;
    const box =
      Math.max(
        ...p.lobes.map((l) =>
          Math.max(Math.hypot(l[0] - p.x, l[1] - p.z) + l[4], Math.hypot(l[2] - p.x, l[3] - p.z) + l[5]),
        ),
      ) +
      (T.moat + T.wall + T.rimWidth * 1.4) * sc +
      2.8;
    const far = p.launch ? Math.max(0, (T.furrow + 2.2) * sc + p.A - box) : 0;
    const i0 = clamp(Math.floor((p.x - box + Math.min(0, p.gx * far) - ox) / cell), 0, n),
      i1 = clamp(Math.ceil((p.x + box + Math.max(0, p.gx * far) - ox) / cell), 0, n);
    const j0 = clamp(Math.floor((p.z - box + Math.min(0, p.gz * far) - oz) / cell), 0, n),
      j1 = clamp(Math.ceil((p.z + box + Math.max(0, p.gz * far) - oz) / cell), 0, n);
    const w = i1 - i0,
      h = j1 - j0,
      m = w * h;
    Object.assign(p, {
      i0,
      j0,
      w,
      h,
      bowl: new Float32Array(m),
      outer: new Float32Array(m),
      rim: new Float32Array(m),
      zone: new Float32Array(m),
      cut: new Float32Array(m),
      heap: new Float32Array(m),
      core: [],
    });
    const others = prints.filter((q) => q !== p && Math.hypot(q.x - p.x, q.z - p.z) < box + far + 3);
    const ext = Math.max(
      ...p.lobes.map((l) =>
        Math.max(Math.hypot(l[0] - p.x, l[1] - p.z) + l[4], Math.hypot(l[2] - p.x, l[3] - p.z) + l[5]),
      ),
    );
    for (const o of others)
      o.ext ??= Math.max(
        ...o.lobes.map((l) =>
          Math.max(Math.hypot(l[0] - o.x, l[1] - o.z) + l[4], Math.hypot(l[2] - o.x, l[3] - o.z) + l[5]),
        ),
      );
    const span = ext + (T.moat + T.wall + T.rimWidth * 1.4) * sc + 0.3;
    const L = T.furrow * sc,
      FW = T.furrowWidth * p.B;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const c = (j + j0) * n + i + i0,
          q = j * w + i,
          cov = depth[c];
        if (cov < 0.01) continue;
        const x = X(i + i0),
          z = Z(j + j0),
          dx = x - p.x,
          dz = z - p.z,
          rr = Math.hypot(dx, dz) || 1e-3;
        const has = sstep(0.02, 0.12, cov) * sstep(0, 6, Math.min(i + i0, j + j0, n - 1 - i - i0, n - 1 - j - j0));
        if (rr > span) p.zone[q] = 1 - sstep(span, span + 2.5, rr);
        if (rr > span && (!p.launch || dx * p.gx + dz * p.gz < 0 || Math.abs(-dx * p.gz + dz * p.gx) > 3.5 * sc))
          continue;
        let guard = 1;
        for (const o of others)
          if (Math.hypot(x - o.x, z - o.z) < o.ext + 0.8) guard = Math.min(guard, sstep(0.1, 0.8, sd(o, x, z)));
        const ux = dx / rr,
          uz = dz / rr;
        const wob = vnoise(ux * 1.6 + ph, uz * 1.6),
          lump = 0.6 * vnoise(x * 1.3 + ph, z * 1.3) + 0.3 * vnoise(x * 2.7, z * 2.7 + ph);
        const s = (rr > span ? 99 : sd(p, x, z)) + 0.18 * sc * wob;
        if (s < -0.1 && ((i + j) & 3) === 0) p.core.push(c);
        const moat = T.moat * sc * p.str,
          wall = T.wall * sc,
          crest = moat + wall;
        const bowl = 1 - sstep(moat * 0.3, crest - wall * 0.25, s);
        p.outer[q] = sstep(-0.35, 0.15, s);
        p.bowl[q] = bowl * has * p.str;
        const lead = 1 + T.lead * (ux * p.lx + uz * p.lz),
          var_ = clamp(1 + T.lumps * (1.4 * vnoise(ux * 2.3 + ph + 9, uz * 2.3) + 0.7 * lump), 0.2, 1.4);
        const out = s - crest,
          prof =
            out < 0
              ? sstep(-wall * 0.9, 0, out)
              : 1 - sstep(0, T.rimWidth * sc * (0.8 + 0.3 * lead) * (0.5 + 0.5 * p.str), out);
        p.rim[q] = T.rimHeight * sc * prof * lead * var_ * p.str * p.str * has * guard;
        if (rr <= span) p.zone[q] = 1;
        if (p.launch) {
          const a = dx * p.gx + dz * p.gz,
            b = -dx * p.gz + dz * p.gx + 0.25 * vnoise(a * 0.7 + ph, 3.1);
          const u = clamp(a / (L + p.A)),
            half = FW * (1 - 0.35 * u),
            across = Math.abs(b);
          const along = sstep(-0.2, 0.5, a) * (1 - sstep(0.75, 1.0, a / (L + p.A)));
          p.cut[q] = (1 - sstep(half * 0.5, half + 0.35, across)) * along * (1 - 0.4 * u) * has * guard;
          const side = (1 - sstep(0, 0.9 * sc, Math.abs(across - half - 0.55 * sc))) * along * 0.6;
          const ea = (a - (L + p.A + 0.3)) / (0.95 * sc),
            eb = b / (1.5 * sc);
          const end = 1 - sstep(0.1, 1.25, Math.hypot(ea, eb) + 0.2 * lump);
          p.heap[q] = T.spoil * sc * Math.max(side, end) * clamp(0.85 + 0.5 * lump, 0.5, 1.2) * has * guard;
        }
      }
  }
  const mean = (p, K) => {
    let s = 0;
    for (const c of p.core) s += Math.max(0, -K[c * 4]);
    return p.core.length ? s / p.core.length : 0;
  };
  for (const p of prints) {
    p.full = 0;
    r.keys.forEach((K, ki) => {
      if (r.times[ki] > p.tc && r.times[ki] <= p.tr + 0.5) p.full = Math.max(p.full, mean(p, K));
    });
    p.grow = 0;
  }
  const N = n * n,
    grain = new Float32Array(N).fill(-1),
    bw = new Float32Array(N),
    rm = new Float32Array(N),
    zn = new Float32Array(N),
    ct = new Float32Array(N),
    hp = new Float32Array(N),
    fl = new Float32Array(N);
  let c0 = N,
    c1 = 0;
  for (const p of prints)
    if (p.w > 0 && p.h > 0) {
      c0 = Math.min(c0, p.j0 * n);
      c1 = Math.max(c1, (p.j0 + p.h) * n);
    }
  if (c1 <= c0) return r;
  r.keys.forEach((K, ki) => {
    const t = r.times[ki];
    let any = false;
    for (const A of [bw, rm, zn, ct, hp, fl]) A.fill(0, c0, c1);
    for (const p of prints) {
      if (t <= p.tc || p.full < 0.01) continue;
      if (ki > 0 && r.times[ki - 1] < p.tc - 0.6 && t - p.tc < 0.1) continue;
      p.grow = Math.max(p.grow, clamp(mean(p, K) / p.full) * (0.35 + 0.65 * sstep(0, T.rise, t - p.tc)));
      const g = p.grow,
        g2 = p.launch ? sstep(p.tr - 0.3, p.tr + 0.15, t) : 0;
      if (g <= 0) continue;
      any = true;
      const floor = p.full * T.soleDepth;
      for (let j = 0; j < p.h; j++)
        for (let i = 0; i < p.w; i++) {
          const q = j * p.w + i,
            c = (j + p.j0) * n + i + p.i0;
          if (p.zone[q] <= 0 && p.cut[q] <= 0 && p.heap[q] <= 0) continue;
          if (p.bowl[q] * g > bw[c]) {
            bw[c] = p.bowl[q] * g;
            fl[c] = mixf(floor, Math.max(floor, depth[c] * T.depth), p.outer[q]);
          }
          if (p.rim[q] * g > rm[c]) rm[c] = p.rim[q] * g;
          if (p.zone[q] * g > zn[c]) zn[c] = p.zone[q] * g;
          if (g2 > 0) {
            if (p.cut[q] * g2 > ct[c]) ct[c] = p.cut[q] * g2;
            if (p.heap[q] * g2 > hp[c]) hp[c] = p.heap[q] * g2;
          }
        }
    }
    if (!any) return;
    for (let c = c0; c < c1; c++) {
      const b = bw[c],
        rr = rm[c],
        z = zn[c],
        cu = ct[c],
        he = hp[c];
      if (b <= 0 && rr <= 0 && z <= 0 && cu <= 0 && he <= 0) continue;
      const o = c * 4;
      let h = K[o];
      const lim = depth[c] * T.depth;
      if (h > 0) h *= 1 + (T.oldHeaps - 1) * z;
      if (b > 0) h = Math.min(h, -Math.min(lim, fl[c]) * b);
      if (rr > 0 && b < 0.5) h = Math.max(h, rr * (1 - 2 * b) + Math.min(h, 0));
      if (cu > 0) h = Math.min(h, mixf(h, -lim * 0.9, cu));
      if (he > 0 && cu < 0.5) h = Math.max(h, he * (1 - 2 * cu));
      if (h > 0.4)
        h = Math.max(K[o], 0.4 + (T.rimMax - 0.4) * (1 - Math.exp((0.4 - h) / Math.max(0.01, T.rimMax - 0.4))));
      K[o] = h;
      if (grain[c] < 0) grain[c] = 0.85 + 0.2 * vnoise((c % n) * cell * 2.1, ((c / n) | 0) * cell * 2.1);
      const nz = grain[c];
      const pit = Math.max(b, cu),
        up = sstep(0.06, 0.3, h) * Math.max(z, sstep(0, 0.15, he));
      K[o + 1] = Math.max(K[o + 1], clamp(T.dark * sstep(0.1, 0.8, pit) * nz));
      K[o + 2] = Math.max(K[o + 2], clamp(T.pale * up * nz));
    }
  });
  return r;
}
const mixf = (a, b, t) => a + (b - a) * t;
