//
import { rand, clamp, mix } from './rutil.js';
import { F32, boxBlur, downsample, upsample, ss } from './grid.js';
import { buildMassifs, KINDS } from './massif.js';
import { sunCeil } from './site.js';

//
export function outerWeight(x, z) {
  const r = Math.sqrt(x * x + z * z) || 1;
  return ss(-0.1, -0.45, -z / r) * ss(3200, 4200, r);
}
export function outerField(n, x0, cell) {
  const f = 4,
    m = n / f,
    o = F32(m * m);
  for (let j = 0; j < m; j++)
    for (let i = 0; i < m; i++) o[j * m + i] = outerWeight(x0 + i * cell * f, x0 + j * cell * f);
  return upsample(o, m, f, false);
}

function along(L) {
  const S = [0];
  for (let s = 1; s < L.length; s++) S.push(S[s - 1] + Math.hypot(L[s][0] - L[s - 1][0], L[s][1] - L[s - 1][1]));
  return {
    len: S[S.length - 1],
    at: (d) => {
      let s = 0;
      while (s < L.length - 2 && S[s + 1] < d) s++;
      const a = L[s],
        b = L[s + 1],
        l = S[s + 1] - S[s] || 1,
        u = clamp((d - S[s]) / l, 0, 1);
      return [mix(a[0], b[0], u), mix(a[1], b[1], u), mix(a[2], b[2], u), (b[0] - a[0]) / l, (b[1] - a[1]) / l];
    },
  };
}

//
//
function restructure(m, R) {
  const K = { ...KINDS[m.kind], ...m },
    lines = [],
    cirques = (m.cirques || []).slice();
  const sAvg = Math.min(1.6, 0.5 * (K.s + K.s2));
  (m.lines || []).forEach((L, li) => {
    if (li === 0 && m.cirques) {
      lines.push(L);
      return;
    }
    const C = along(L),
      P = [L[0].slice()];
    let d = 150 + 400 * R(),
      fwd = R() < 0.7;
    const spurs = [],
      cols = [];
    while (d < C.len - 350) {
      const [x, z, y, tx, tz] = C.at(d);
      let ix = -tz,
        iz = tx;
      if (ix * x + iz * z > 0) {
        ix = -ix;
        iz = -iz;
      } //
      const end = ss(0, 700, Math.min(d, C.len - d));
      if (fwd) {
        const o = (150 + 350 * R()) * end,
          p = [x + ix * o, z + iz * o, y + 80 + 260 * R()];
        P.push(p);
        spurs.push([p, ix, iz, 1]);
        if (R() < 0.6) spurs.push([p, -ix, -iz, 0.8]);
      } else {
        const o = -(150 + 350 * R()) * end,
          p = [x + ix * o, z + iz * o, y - 150 - 250 * R()];
        P.push(p);
        if (end > 0.5) cols.push([p, ix, iz]);
      }
      fwd = !fwd;
      d += 550 + 900 * R() * R() + 250 * R();
    }
    P.push(L[L.length - 1].slice());
    lines.push(P);
    for (const [p, ix, iz, k] of spurs) {
      let a = Math.atan2(iz, ix) + (R() < 0.5 ? -1 : 1) * (0.25 + 0.65 * R()),
        x = p[0],
        z = p[1],
        y = p[2] - 30;
      const len = (1100 + 1100 * R()) * k,
        Q = [[x, z, y]];
      for (let q = 0; q < 4; q++) {
        const l = (len / 4) * (0.7 + 0.6 * R());
        a += (R() - 0.5) * 0.9;
        const f = q === 3 ? 0.85 : 0.22 + 0.45 * R();
        x += Math.cos(a) * l;
        z += Math.sin(a) * l;
        y -= f * l;
        Q.push([x, z, y]);
      }
      lines.push({ spur: Q });
      //
      if (R() < 0.5) {
        let [fx, fz, fy] = Q[1],
          fa = a + (R() < 0.5 ? -1 : 1) * (0.7 + 0.4 * R());
        const Fq = [[fx, fz, fy]];
        for (let q = 0; q < 2; q++) {
          const l = len * 0.28;
          fa += (R() - 0.5) * 0.5;
          fx += Math.cos(fa) * l;
          fz += Math.sin(fa) * l;
          fy -= (0.5 + 0.4 * q) * l;
          Fq.push([fx, fz, fy]);
        }
        lines.push({ spur: Fq });
      }
    }
    for (const [p, ix, iz] of cols) {
      if (R() < 0.3) continue;
      const rad = 300 + 250 * R(),
        a = Math.atan2(iz, ix) + (R() - 0.5) * 0.8,
        ox = Math.cos(a),
        oz = Math.sin(a);
      cirques.push([p[0] + ox * rad * 1.15, p[1] + oz * rad * 1.15, rad, p[2] - 380 - 250 * R(), ox, oz]);
    }
  });
  const main = lines.filter((l) => !l.spur),
    spurs = lines.filter((l) => l.spur).map((l) => l.spur);
  return {
    ...m,
    lines: main,
    spurs,
    cirques,
    spurS: sAvg * 0.95,
    knee: 750,
    low: Math.min(K.low, 0.72),
    rib: K.rib * 1.7,
    ribFall: K.ribFall * 0.9,
    irregular: 1,
    tooth: K.tooth * 0.8,
  };
}
const restructured = (m, seed, i) => {
  if (m.aretes || m.fixed) return m;
  const p = m.peaks ? m.peaks[0] : m.lines[0][m.lines[0].length >> 1];
  return outerWeight(p[0], p[1]) > 0.3 ? restructure(m, rand(seed * 17 + 500 + i * 13)) : m;
};

//
//
export function reshape(list, seed, MS, warp, cap, base, W) {
  const n = 512,
    N = n * n,
    x0 = -8192,
    cell = 32;
  const L2 = list.map((m, i) => restructured(m, seed, i));
  const S = buildMassifs(
    L2.map((m, i) => (m === list[i] ? null : m)),
    n,
    x0,
    cell,
    seed,
    warp,
    MS,
    (i) => L2[i] === list[i],
  );
  const H = S.H,
    ex = F32(N),
    lim = F32(N);
  for (let k = 0; k < N; k++) {
    lim[k] = cap[k] + 0.25 * Math.max(0, cap[k] - base[k]);
    if (H[k] > lim[k] && H[k] > 300) ex[k] = H[k] - lim[k];
  }
  const eb = upsample(boxBlur(downsample(ex, n, 4), n / 4, 4, 2), n / 4, 4, false);
  const out = F32(N),
    cir = F32(N);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        old = Math.min(MS.H[k], lim[k]);
      cir[k] = mix(MS.cir[k], S.cir[k], W[k]);
      if (W[k] <= 0) {
        out[k] = old;
        continue;
      }
      let v = H[k] - eb[k] * ss(300, 900, H[k]);
      const e = v - lim[k];
      if (e > 0) v = lim[k] + e * mix(0.15, 0.7, ss(200, 1200, lim[k] - base[k]));
      const c = sunCeil(x0 + i * cell, x0 + j * cell),
        cl = c + 0.25 * Math.max(0, c - base[k]);
      if (v > cl) v = cl;
      out[k] = mix(old, v, W[k]);
    }
  return { H: out, cir };
}
