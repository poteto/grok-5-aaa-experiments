import { G, clamp, sstep, mix, table, vnoise } from '../solver/common.js';
import { chain, spring } from '../solver/soft.js';
import { cloth } from '../solver/cloth.js';

const F = (m) => new Float64Array(m),
  hyp = (x, y, z) => Math.sqrt(x * x + y * y + z * z),
  len = (a, i) => hyp(a[i], a[i + 1], a[i + 2]);
const dot = (a, i, b, j) => a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2],
  soft = (x, l) => l * Math.tanh(x / l),
  num = (x) => (Number.isFinite(x) ? x : 0);

export function simulateBody(I, { ground, groundNormal, wind, airDensity } = {}) {
  const { n, hz, t0 } = I,
    B = I.body.d,
    mass = I.mass > 0 ? I.mass : 5000,
    o3 = (f) => {
      const a = F(n * 3 * f.length);
      for (let i = 0; i < n; i++)
        f.forEach((k, m) => {
          for (let c = 0; c < 3; c++) a[(i * f.length + m) * 3 + c] = num(B[i * 24 + k + c]);
        });
      return a;
    };
  const T = (i) => t0 + i / hz,
    S = (s) => Math.round(s * hz),
    cut = (i) => clamp(i, 0, n - 1);
  const smooth = (a, s, r, passes = 2) => {
    r = Math.min(r | 0, (n - 1) >> 1);
    if (r < 1) return a;
    const t = F(n + 2 * r + 1),
      k = 1 / (2 * r + 1);
    for (let q = 0; q < passes; q++)
      for (let c = 0; c < s; c++) {
        for (let m = 0; m < t.length; m++) t[m] = a[cut(m - r) * s + c];
        let acc = 0;
        for (let m = 0; m <= 2 * r; m++) acc += t[m];
        for (let i = 0; i < n; i++) {
          a[i * s + c] = acc * k;
          acc += t[i + 2 * r + 1] - t[i];
        }
      }
    return a;
  };
  const pos = o3([0]),
    still = (i) =>
      hyp(pos[i * 3] - pos[i * 3 - 3], pos[i * 3 + 1] - pos[i * 3 - 2], pos[i * 3 + 2] - pos[i * 3 - 1]) < 1e-4;
  let ia = 1;
  while (ia < cut(S(-t0)) && still(ia)) ia++;
  ia = ia >= cut(S(-t0)) || ia === 1 ? 0 : ia + 1;
  const deriv = (P, s, w, lim, a0 = ia) => {
    const d = F(n * s),
      lo = cut(a0 + w),
      hi = Math.max(lo, n - 1 - w - (a0 - ia));
    for (let i = lo; i <= hi; i++)
      for (let k = i * s; k < i * s + s; k++)
        d[k] = num(clamp(((P[k + w * s] - P[k - w * s]) * hz) / (2 * w), -lim, lim));
    for (let i = 0; i < lo; i++) d.copyWithin(i * s, lo * s, lo * s + s);
    for (let i = hi + 1; i < n; i++) d.copyWithin(i * s, hi * s, hi * s + s);
    return d;
  };
  const accel = (P, s, w = 2) => {
    const a = smooth(deriv(deriv(P, s, w, 200), s, w, 60, ia + w), s, 2);
    return [a, smooth(a.slice(), s, S(0.55), 3)];
  };
  const vel = smooth(deriv(pos, 3, 1, 150), 3, 2, 1),
    up = o3([9]),
    right = o3([12]),
    fwd = o3([6]),
    [acc, slow] = accel(pos, 3);
  const W = F(n * 3);
  if (wind)
    for (let i = 0; i < n; i += 3) {
      const w = wind([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], T(i)) || [];
      for (let k = i; k < Math.min(n, i + 3); k++) for (let c = 0; c < 3; c++) W[k * 3 + c] = clamp(num(w[c]), -60, 60);
    }
  smooth(W, 3, 2);
  const lands = Number.isFinite(I.TD),
    TD = lands ? I.TD : 1e9,
    TO = lands ? (Number.isFinite(I.TO) ? I.TO : (I.duration || 30) + 8) : 1e9;
  const sc = Math.cbrt(mass / 5000),
    O = 21,
    out = table(n, hz, t0, O),
    D = out.d;
  const cx = {
    n,
    hz,
    t0,
    dt: 1 / hz,
    T,
    S,
    cut,
    smooth,
    deriv,
    accel,
    ia,
    mass,
    sc,
    B,
    lands,
    TD,
    TO,
    ground,
    groundNormal,
  };
  flesh(I, D, cx, pos, up, fwd);
  wings(I, D, cx, airDensity > 0 ? airDensity : 1, vel, up, right, acc, slow, W);
  const [off, joints, press] = tail(I, cx);
  const tmp = new Float32Array(3),
    g = (t, k, m = 3) => Array.from(out.at(t, tmp, k, m).subarray(0, m));
  return {
    tailOffset: (t) => off.at(t),
    tailJoints: (t) => joints.at(t),
    tailPress: (t) => press.at(t),
    flesh: (t) => g(t, 0),
    fleshRegions: (t) => ({ belly: g(t, 3), throat: g(t, 6), legs: g(t, 9) }),
    membraneLoad: (t) => g(t, 12, 2),
    membraneFlutter: (t) => {
      out.at(t, tmp, 16, 2);
      return clamp(0.5 * (tmp[0] + tmp[1]), 0, 1.2);
    },
    membraneDetail: (t) => ({ pressure: g(t, 14, 2), flutter: g(t, 16, 2), slack: g(t, 18, 2), hz: g(t, 20, 1)[0] }),
    tailTrack: { joints, press, radii: I.tail.radii },
  };
}

function flesh(I, D, { n, hz, t0, dt, T, S, cut, accel, mass, sc, lands, TD, TO }, pos, up, fwd) {
  const kick = F(n * 3),
    m = Math.max(1, S(0.2));
  for (const s of I.strikes || [])
    if (s.velocity && Math.abs(s.t - t0) < 1e6) {
      const w = clamp(((s.mass || mass / 3) / mass) * 3, 0.3, 1.5) * (s.kind === 'contact' ? -1.25 : 0.4),
        a = Math.ceil((s.t - t0) * hz);
      for (let i = Math.max(0, a); i < Math.min(n, a + m); i++)
        for (let c = 0; c < 3; c++)
          kick[i * 3 + c] += 4 * w * Math.sin((Math.PI * (i - a + 0.5)) / m) * num(s.velocity[c]);
    }
  [
    [1.5, 0.4, 0.0075, 0, 0, 1.2, 0],
    [1.3, 0.36, 0.009, -0.5, -1.3, 1.2, 0],
    [2.2, 0.36, 0.007, 3.5, 0.3, 1.1, 0.07],
    [2.8, 0.45, 0.0052, -2.5, -1.5, 1.8, 0],
  ].forEach(([f, z, gn, fw, u, sh, lag], r) => {
    f = clamp(f / Math.sqrt(sc), 0.6, 6);
    const [a, s] = accel(
        pos.map((x, k) => x + sc * (fw * fwd[k] + u * up[k])),
        3,
      ),
      sp = spring({ hz: f, damping: z, gain: gn * (2 * Math.PI * f) ** 2 }),
      d = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const t = T(i),
        br = lands
          ? 0.42 +
            0.58 *
              Math.max(
                sstep(TD - 0.3, TD, t) * (1 - sstep(TD + 1.2, TD + 2, t)),
                0.25 * sstep(TO - 1, TO - 0.5, t) * (1 - sstep(TO + 0.2, TO + 0.8, t)),
              )
          : 0.5;
      for (let c = 0; c < 3; c++) {
        const k = cut(i - S(lag)) * 3 + c;
        d[c] = br * soft(a[k] - 0.6 * s[k], 14) + sh * kick[k];
      }
      const x = sp.step(d, dt),
        l = len(x, 0) + 1e-12,
        k = soft(l, 0.148) / l;
      for (let c = 0; c < 3; c++) D[i * 21 + r * 3 + c] = x[c] * k;
    }
  });
}

const PREF = 260,
  panel = (damping) =>
    cloth({
      nu: 5,
      nv: 5,
      positions: Array.from({ length: 25 }, (_, k) => [k % 5, 0, -1.25 * ((k / 5) | 0)]),
      pinned: (i, j) => !i || i === 4 || !j,
      arealDensity: 3,
      addedMass: 3.5,
      stretch: 2000,
      shear: 600,
      bend: 50,
      pretension: 0.5,
      gravity: 0,
      damping,
      substeps: 4,
    });

function wings(
  I,
  D,
  { n, hz, dt, T, S, cut, smooth, deriv, ia, mass, sc, B, lands, TD, TO },
  rho,
  vel,
  up,
  right,
  acc,
  slow,
  W,
) {
  const fold = (i) => clamp(num(B[i * 24 + 23])),
    air = (i) => fold(i) < 0.02 && !(B[i * 24 + 21] > 0.05),
    WD = I.wing && I.wing.d,
    vs = 1 / Math.sqrt(sc);
  let area = 180 * sc * sc;
  const open = [];
  for (let i = ia; i < n; i += 5) if (air(i)) open.push(i);
  try {
    if (I.membrane?.index && open.length) {
      const M = I.membrane,
        x = M.index;
      let top = 0;
      for (const f of [0.15, 0.6]) {
        const m = M.sample(T(open[(f * open.length) | 0]));
        let A = 0;
        for (let k = 0; k + 2 < x.length; k += 3) {
          const a = x[k] * 3,
            b = x[k + 1] * 3,
            c = x[k + 2] * 3,
            ux = m[b] - m[a],
            uy = m[b + 1] - m[a + 1],
            uz = m[b + 2] - m[a + 2],
            vx = m[c] - m[a],
            vy = m[c + 1] - m[a + 1],
            vz = m[c + 2] - m[a + 2];
          A += hyp(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
        }
        if (A > top) top = A;
      }
      if (top > 0.4 * area && top < 2.5 * area) area = top;
    }
  } catch (e) {}
  const unit = (mass * G) / area,
    wake = 2 * Math.sqrt(unit / (2 * rho));
  const cal = panel(20),
    hold = (g) => {
      for (let k = 0; k < 45; k++) cal.step(dt, { pressure: g * PREF });
      return cal.meanDeflection();
    },
    d1 = hold(1),
    ex = Math.log(hold(3) / d1) / Math.log(3);
  const rel = F(n * 6),
    nrm = F(n * 6),
    ext = F(n * 2),
    sup = F(n),
    req = F(n),
    asym = F(n),
    wn = F(n * 2),
    kc = F(n * 5),
    brake = F(n);
  for (let i = 0; i < n; i++) {
    const j = Math.max(i, ia),
      b = j * 24,
      o = j * 3,
      fl = clamp(num(B[b + 22]), 0, 1.3);
    for (let s = 0; s < 2; s++) {
      const w = i * 6 + s * 3,
        m = j * 12 + s * 6,
        ph = I.beat ? I.beat[j] : 0,
        e = ph < 0.52 ? ph / 0.52 : 1 - (ph - 0.52) / 0.48;
      const h = 4.5 * sc * Math.cos(Math.PI * e) * fl * (1 - fold(j)),
        r =
          7.5 *
          sc *
          (s ? 1 : -1) *
          (1 - 0.6 * fold(j)) *
          (1 - 0.3 * fl * (ph > 0.5 ? Math.sin(2 * Math.PI * (ph - 0.5)) : 0));
      for (let c = 0; c < 3; c++) {
        rel[w + c] = WD ? WD[m + c] - B[b + c] : right[o + c] * r + up[o + c] * h;
        nrm[w + c] = up[o + c] + (WD ? 2 * WD[m + 3 + c] : 0);
      }
      const l = len(nrm, w) || 1;
      for (let c = 0; c < 3; c++) nrm[w + c] /= l;
      ext[i * 2 + s] = len(rel, w);
    }
    if (lands) {
      let f = 0;
      for (const P of I.pads || []) f -= num(P.track.d[i * 16 + 7]);
      sup[i] =
        (I.pads?.length ? clamp((1.1 * f) / (mass * G)) : +(T(i) > TD && T(i) < TO - 0.2)) *
        sstep(TD + 0.2, TD + 0.8, T(i));
    }
  }
  smooth(sup, 1, S(0.1));
  const sp = open.map((i) => ext[i * 2]).sort((a, b) => a - b),
    full = sp.length ? sp[(sp.length * 0.85) | 0] || 1 : 1;
  const rv = smooth(deriv(rel, 6, 1, 60), 6, 2, 1);
  for (let k = 0; k < n * 2; k++) wn[k] = -dot(rv, k * 3, nrm, k * 3);
  const amp = smooth(
      wn.map((x) => clamp((Math.abs(x) * vs) / 6)),
      2,
      S(0.45),
    ),
    inc = F(n * 2);
  for (let i = 0; i < n; i++) {
    const o = i * 3,
      f = [0, 1, 2].map((c) => mix(slow[o + c], acc[o + c], 0.1) + (c === 1 ? G : 0)),
      U = hyp(vel[o] - W[o], vel[o + 1] - W[o + 1], vel[o + 2] - W[o + 2]);
    const sp0 = len(vel, o),
      dec = -dot(slow, o, vel, o) / (sp0 + 1),
      pre = lands ? sstep(TD - 3.2, TD - 2.2, T(i)) * (T(i) < TD + 1 ? 1 : 0) : 0;
    const bk = (brake[i] = Math.max(
      sstep(3, 7, dec) * (lands ? 0.6 : 1),
      pre * sstep(1.5, 4.5, T(i) > TD - 0.8 ? 9 : dec),
    ));
    const mag = len(f, 0) / G;
    req[i] = mix(
      1 + 0.6 * (clamp(mix(dot(f, 0, up, o), mag * G, 0.75) / G, 0.2, 2.2) - 1),
      1.0 + 0.5 * clamp(mag - 1, 0, 1) + 0.04 * clamp(dec, 0, 8),
      bk,
    );
    asym[i] = 0.1 * clamp(dot(f, 0, right, o) / G, -0.5, 0.5);
    for (let s = 0; s < 2; s++)
      inc[i * 2 + s] = Math.asin(
        clamp((dot(W, o, nrm, i * 6 + s * 3) - dot(vel, o, nrm, i * 6 + s * 3)) / (U + 1), -1, 1),
      );
  }
  smooth(inc, 2, S(0.15));
  smooth(brake, 1, S(0.2));
  smooth(req, 1, S(0.15));
  const roll = smooth(
    deriv(
      deriv(
        F(n).map((_, i) => right[i * 3 + 1]),
        1,
        4,
        5,
      ),
      1,
      6,
      5,
      ia + 4,
    ),
    1,
    4,
  );
  for (let s = 0; s < 2; s++) {
    const pc = panel(s ? 7.5 : 8),
      sg = s ? 1 : -1;
    let sl = 0,
      fl = 0;
    for (let i = 0; i < n; i++) {
      const t = T(i),
        o = i * 3,
        k = i * 2 + s,
        fd = fold(i),
        free = 1 - sup[i],
        U = hyp(vel[o] - W[o], vel[o + 1] - W[o + 1], vel[o + 2] - W[o + 2]),
        x = clamp(ext[k] / full, 0.3, 1.15);
      const flare = brake[i];
      const w = wn[k] + 0.02 * hz * (wn[cut(i + 2) * 2 + s] - wn[cut(i - 2) * 2 + s]),
        lift = (1.6 * rho * w * hyp(0.6 * U, wake, 0)) / unit;
      const stroke =
        w > 0 ? lift * (0.65 + 0.35 * clamp(x * x)) : lift * 0.4 * (1 - flare) * (t > TO - 0.3 && t < TO + 1 ? 0.4 : 1);
      const gust = vnoise(t * 1.1 + s * 31, 3.3) * (0.07 + 0.015 * Math.min(30, len(W, o))) * clamp(U / 15 + 0.3);
      let p =
        free *
        (req[i] * (1 - 0.2 * amp[k] * (1 - flare)) +
          stroke +
          gust +
          sg * (asym[i] + clamp(0.3 * roll[i], -0.12, 0.12))) *
        (1 - sstep(0.05 + 0.3 * brake[i], 0.9, fd));
      p = p < 0 ? soft(p, 0.6) : p < 1.3 ? p : 1.3 + soft(p - 1.3, 2.4);
      const drv = { pressure: p * PREF, accel: [0, -clamp(dot(acc, o, up, o), -15, 15) * free, 0] };
      if (!i) for (let m = 0; m < 90; m++) pc.step(dt, drv);
      pc.step(dt, drv);
      const d = pc.meanDeflection() / d1,
        lq = 0.4 * Math.sign(d) * Math.abs(d) ** (1 / ex),
        load = clamp(lq < 1 ? lq : 1 + soft(lq - 1, 0.45), -1, 1.5) * sstep(1, 0.85, fd),
        a = i ? 0.2 : 1;
      sl +=
        a *
        (mix(
          clamp(Math.max(1.5 * (0.85 - x) * (1 - 0.6 * brake[i]), 0.45 * (1 - sstep(-0.1, 0.3, load))), 0, 0.65),
          0.5,
          fd,
        ) -
          sl);
      const q = 0.5 * rho * U * U,
        loose = 1 - sstep(0.25, 0.8, ((Math.abs(load) / 0.4) * unit) / (q + 60)),
        sep = Math.max(sstep(0.3, 0.75, inc[k]) * sstep(3, 9, U), 0.75 * brake[i] * free * (1 - sstep(14, 20, U * vs)));
      const f = mix(
        0.2 +
          0.3 * loose * sstep(12, 34, U * vs) +
          0.75 * sep +
          0.75 * sl +
          0.08 * (1 + vnoise(t * 2.1 + s * 17, 8.1)) * clamp(U / 20 + 0.2),
        0.03 + 0.1 * sstep(2, 15, U),
        fd,
      );
      fl += (i ? 0.25 : 1) * (Math.min(1.2, f) - fl);
      D[i * 21 + 12 + s] = load;
      D[i * 21 + 14 + s] = p * unit;
      kc[i * 5 + s] = fl;
      kc[i * 5 + 2 + s] = sl;
      kc[i * 5 + 4] += 0.5 * clamp(2 + 0.08 * (U + Math.abs(w)) * vs + clamp(load), 2, 7);
    }
  }
  smooth(kc, 5, 1);
  for (let k = 0; k < n * 5; k++) D[((k / 5) | 0) * 21 + 16 + (k % 5)] = Math.max(0, kc[k]);
}

function beam(h, lo, wt, kb, s0) {
  const M = F(225),
    rhs = F(15),
    fix = new Uint8Array(15);
  fix[0] = 1;
  for (let it = 0; it < 16; it++) {
    M.fill(0);
    for (let k = 0; k < 15; k++) rhs[k] = -wt[k];
    for (let j = 0; j < 14; j++) {
      const id = [j - 1, j, j + 1],
        co = [1, -2, 1];
      for (let p = 0; p < 3; p++) {
        const a = id[p];
        if (a < 0) continue;
        if (!j) rhs[a] -= kb[j] * co[p] * (h[0] - s0);
        for (let q = 0; q < 3; q++) if (id[q] >= 0) M[a * 15 + id[q]] += kb[j] * co[p] * co[q];
      }
    }
    const G0 = rhs.slice(),
      M0 = M.slice();
    for (let k = 0; k < 15; k++)
      if (fix[k]) {
        const v = k ? lo[k] : h[0];
        for (let m = 0; m < 15; m++) {
          rhs[m] -= M[m * 15 + k] * v;
          M[m * 15 + k] = M[k * 15 + m] = 0;
        }
        M[k * 16] = 1;
        rhs[k] = v;
      }
    for (let k = 1; k < 15; k++) {
      for (let m = k + 1; m < Math.min(15, k + 3); m++) {
        const f = M[m * 15 + k] / M[k * 16];
        if (!f) continue;
        M[m * 16] -= f * M[k * 15 + m];
        for (let e = k + 1; e < 15 && e < k + 3; e++) if (e !== m) M[m * 15 + e] -= f * M[k * 15 + e];
        rhs[m] -= f * rhs[k];
      }
    }
    for (let k = 14; k > 0; k--) {
      let v = rhs[k];
      for (let m = k + 1; m < Math.min(15, k + 3); m++) v -= M[k * 15 + m] * h[m];
      h[k] = v / M[k * 16];
    }
    let ch = 0,
      worst = -1e-4,
      rel = 0;
    for (let k = 1; k < 15; k++) {
      if (!fix[k] && h[k] < lo[k] - 1e-6) fix[k] = ch = 1;
      else if (fix[k] && it < 12) {
        let r = -G0[k];
        for (let m = Math.max(0, k - 2); m < Math.min(15, k + 3); m++) r += M0[k * 15 + m] * h[m];
        if (r < worst) {
          worst = r;
          rel = k;
        }
      }
    }
    if (!ch) {
      if (!rel) break;
      fix[rel] = 0;
    }
  }
  for (let k = 1; k < 15; k++) h[k] = Math.max(lo[k], h[k]);
}

function tail(I, { n, hz, t0, dt, T, S, smooth, accel, ia, lands, TD, TO, ground, groundNormal }) {
  const A = I.tail.joints.d,
    R = I.tail.radii,
    gH = (x, z) => {
      const g = ground(x, z);
      return Number.isFinite(g) ? g : -1e6;
    };
  const lift = (k) => 0.86 * R[k] + 0.02,
    floorAt = (x, z, k) => gH(x, z) + lift(k),
    dist = (a, i, j) => hyp(a[i] - a[j], a[i + 1] - a[j + 1], a[i + 2] - a[j + 2]);
  const pick = F(n * 9);
  for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) pick[i * 9 + k] = A[i * 45 + ((k / 3) | 0) * 21 + (k % 3)];
  const [raw, slowA] = accel(smooth(pick, 9, 1, 1), 9, 3);
  for (let k = 0; k < n * 9; k++) raw[k] = clamp(raw[k] - 0.5 * slowA[k], -20, 20);
  const flatY = (x, z) => {
    const q = groundNormal?.(x, z);
    return q && Number.isFinite(q[1])
      ? q[1]
      : 0.8 / hyp(gH(x + 0.4, z) - gH(x - 0.4, z), 0.8, gH(x, z + 0.4) - gH(x, z - 0.4));
  };
  let L = 0;
  for (let k = 1; k < 15; k++) L += dist(A, ia * 45 + k * 3, ia * 45 + k * 3 - 3) / 14;
  L = L || 1;
  const sq = clamp((TO - TD) / 8, 0.35, 1),
    near = new Uint8Array(n),
    clr = F(n * 15).fill(99),
    drop = F(n * 15),
    lying = F(n),
    grip = F(n);
  const h = F(15),
    lo = F(15),
    ok = F(15),
    ref = F(15),
    kb = F(15).map((_, k) => 60 * (0.45 + 1.6 * (1 - k / 14) ** 2)),
    wt = F(15).map((_, k) => (0.6 + 1.6 * (1 - k / 14) ** 2) * L * 1.1);
  for (let i = 0; ground && i < n; i++) {
    const t = T(i),
      b = i * 15,
      q = i * 45;
    if (Math.min(A[q + 1], A[q + 22], A[q + 43]) - gH(A[q + 21], A[q + 23]) > 25 * Math.max(1, L)) continue;
    near[i] = 1;
    for (let k = 0; k < 15; k++) clr[b + k] = A[q + k * 3 + 1] - floorAt(A[q + k * 3], A[q + k * 3 + 2], k);
    const env = lands ? sstep(TD + 0.2 * sq, TD + 1.3 * sq, t) * (1 - sstep(TO - 1.8 * sq, TO - 0.6 * sq, t)) : 0;
    if (env <= 0) continue;
    let any = 0,
      last = 0;
    for (let k = 1; k < 15; k++) {
      const c = clr[b + k],
        s = sstep(0.72, 0.86, flatY(A[q + k * 3], A[q + k * 3 + 2]));
      ok[k] = s * (1 - sstep(1.6, 2.6, c));
      if (ok[k] > 0.5) last = k;
      if (k >= 7) any = Math.max(any, s * (1 - sstep(1.2, 1.7, c)));
    }
    if (any <= 0) continue;
    lying[i] = env * any;
    grip[i] = lying[i] * sstep(TD + 1.2 * sq, TD + 2.2 * sq, t);
    h[0] = clr[b];
    let g0 = A[q + 1] - clr[b] - lift(0);
    for (let k = 1; k < 15; k++) {
      const y = A[q + k * 3 + 1],
        c = clr[b + k];
      if (k <= last && (ok[k] > 0.5 || c < 5)) g0 = y - c - lift(k);
      ref[k] = y - g0 - lift(k);
      lo[k] = Math.min(ref[k], Math.max(k > last ? mix(ref[k], 0, ok[k]) : 0, ref[k] - 1.5, h[0] - 0.7 * L * k));
    }
    beam(h, lo, wt, kb, clr[b + 1] - clr[b]);
    for (let k = 1; k < 15; k++)
      drop[b + k] =
        Math.min(0.25, h[k] - ref[k]) * lying[i] * (k > last ? Math.max(ok[k], 1 - sstep(last, last + 4, k)) : 1);
  }
  smooth(drop, 15, 3);
  smooth(lying, 1, 3);
  smooth(grip, 1, 4);
  const st = F(15),
    damp = F(15),
    grav = F(15),
    lim = F(15),
    iner = F(15);
  for (let k = 0; k < 15; k++) {
    lim[k] = mix(0.1, 1.1, k / 14);
    iner[k] = sstep(0, 12, k);
  }
  const tg = Float64Array.from(A.subarray(ia * 45, ia * 45 + 45)),
    aa = F(45),
    fl = F(15).fill(-1e6);
  let cur = ia;
  const C = chain({
    points: tg,
    radii: Array.from(R, (_, k) => lift(k)),
    stiffness: st,
    damping: damp,
    maxOffset: lim,
    gravity: grav,
    inertia: iner,
    coupling: 60,
    friction: 0.6,
    rigid: 0,
    substeps: 2,
    ground: (x, z, k) => (near[cur] ? fl[k] : null),
  });
  const of = F(n * 45),
    on = F(15);
  for (let i = ia; i < n; i++) {
    cur = i;
    const q = i * 45,
      b = i * 15,
      g = clamp(grip[i] / (lying[i] + 1e-6));
    for (let k = 0; k < 15; k++) {
      const u = k / 14,
        c = clr[b + k],
        s0 = i * 9 + (k < 7 ? 0 : 3),
        f = (k < 7 ? k : k - 7) / 7,
        m = (on[k] = lying[i] * (1 - sstep(0.02, 0.2, c + drop[b + k])));
      tg[k * 3] = A[q + k * 3];
      tg[k * 3 + 1] = A[q + k * 3 + 1] + drop[b + k];
      tg[k * 3 + 2] = A[q + k * 3 + 2];
      fl[k] = A[q + k * 3 + 1] - lift(k) - Math.max(0, c);
      st[k] = mix(mix(9, 5, u), 5, m);
      damp[k] = mix(mix(0.7, 0.45, u), 1.2, m);
      grav[k] = m * G;
      for (let e = 0; e < 3; e++)
        aa[k * 3 + e] = (1 - m) * mix(raw[i * 9 + e], mix(raw[s0 + e], raw[s0 + 3 + e], f), 0.6);
    }
    C.step(tg, dt, aa);
    let top = 1e-6;
    for (let k = 3; k < 45; k += 3)
      top = Math.max(top, hyp(C.p[k] - tg[k], C.p[k + 1] - tg[k + 1], C.p[k + 2] - tg[k + 2]));
    const cap = soft(top, 0.7) / top;
    for (let k = 3; k < 45; k++) {
      const m = on[(k / 3) | 0];
      of[q + k] = (C.p[k] - tg[k]) * (k % 3 === 1 ? mix(cap, 0, m) : mix(cap, g, clamp(3 * lying[i])));
    }
  }
  for (let i = 0; i < ia; i++) of.copyWithin(i * 45, ia * 45, ia * 45 + 45);
  smooth(of, 45, 2);
  const off = table(n, hz, t0, 42),
    J = table(n, hz, t0, 45),
    press = table(n, hz, t0, 14),
    pr = F(n * 14),
    P = F(45),
    gap = F(15);
  for (let i = 0; i < n; i++) {
    const q = i * 45,
      b = i * 15;
    for (let e = 0; e < 3; e++) P[e] = A[q + e];
    gap[0] = clr[b];
    for (let k = 1; k < 15; k++) {
      const j = k * 3,
        a = q + j,
        l = dist(A, a, a - 3),
        sx = A[a] - A[a - 3] + of[a] - of[a - 3],
        sz = A[a + 2] - A[a - 1] + of[a + 2] - of[a - 1];
      let dy = A[a + 1] - A[a - 2] + of[a + 1] - of[a - 2] + drop[b + k] - drop[b + k - 1];
      const hl = Math.sqrt(sx * sx + sz * sz),
        hx = hl > 1e-6 ? sx / hl : 1,
        hz_ = hl > 1e-6 ? sz / hl : 0;
      const put = () => {
        const r = Math.sqrt(Math.max(0, l * l - dy * dy));
        P[j] = P[j - 3] + hx * r;
        P[j + 1] = P[j - 2] + dy;
        P[j + 2] = P[j - 1] + hz_ * r;
      };
      dy = clamp(dy, -0.98 * l, 0.98 * l);
      put();
      if (near[i]) {
        const fy = floorAt(P[j], P[j + 2], k),
          low = fy + Math.min(0, clr[b + k]);
        if (P[j + 1] < low) {
          dy = Math.min(0.98 * l, low - P[j - 2]);
          put();
        }
        gap[k] = P[j + 1] - fy;
        pr[i * 14 + k - 1] =
          (1 - sstep(0.04, 0.2, 0.5 * (Math.max(0, gap[k - 1]) + Math.max(0, gap[k])))) *
          clamp(0.55 + 0.65 * (R[k - 1] + R[k]));
      }
    }
    for (let k = 0; k < 45; k++) J.d[q + k] = P[k];
    for (let k = 0; k < 42; k++) off.d[i * 42 + k] = 0.5 * (P[k] + P[k + 3] - A[q + k] - A[q + k + 3]);
  }
  smooth(pr, 14, 3);
  for (let k = 0; k < n * 14; k++) press.d[k] = clamp(pr[k]);
  return [off, J, press];
}
