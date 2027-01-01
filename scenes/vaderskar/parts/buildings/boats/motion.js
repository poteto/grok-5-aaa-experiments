const RAD = Math.PI / 180;
export const TUNING = {
  hz: 12,
  pre: 12,
  post: 9,
  sub: 5,
  heave: { T: 1.1, z: 0.5 },
  pitch: { T: 1.15, z: 0.5 },
  roll: { T: 2.3, z: 0.1 },
  surge: { T: 4.6, z: 0.3 },
  sway: { T: 4.0, z: 0.3 },
  yaw: { T: 5.2, z: 0.3 },
  spread: 0.15,
  smooth: 0.12,
  gain: { heave: 2, roll: 2.5, pitch: 2.5 },
  waterLimit: { heave: 0.012, roll: 2.4 * RAD, pitch: 0.9 * RAD },
  swell: {
    strength: 1,
    height: 0.03,
    depth: 3,
    group: 0.5,
    focus: 0.8,
    bound: [0.35, 3],
    target: { heave: 0.016, roll: 3.2 * RAD, pitch: 1.1 * RAD, surge: 0.035, sway: 0.03, yaw: 1.0 * RAD },
    ref: { heave: 0.034, roll: 0.05, pitch: 0.019, surge: 1.1, sway: 1.2, yaw: 1.3 },
  },
  limit: { heave: 0.04, roll: 7.5 * RAD, pitch: 2.8 * RAD, surge: 0.09, sway: 0.08, yaw: 2.6 * RAD },
};

export function waterplane(L, B, na = 9, nc = 5) {
  const pts = [],
    hl = L * 0.44,
    hb = B * 0.42;
  for (let i = 0; i < na; i++) {
    const u = ((i + 0.5) / na) * 2 - 1;
    const w = hb * Math.sqrt(Math.max(0.15, 1 - u * u * (u > 0 ? 0.95 : 0.6)));
    for (let j = 0; j < nc; j++) pts.push([u * hl, (((j + 0.5) / nc) * 2 - 1) * w, w / hb]);
  }
  return pts;
}

export function fitPlanes(data, nPts, first, loc, nT) {
  let sw = 0,
    mu = 0,
    mv = 0;
  for (const [u, v, w] of loc) {
    sw += w;
    mu += u * w;
    mv += v * w;
  }
  mu /= sw;
  mv /= sw;
  let suu = 0,
    svv = 0;
  for (const [u, v, w] of loc) {
    suu += w * (u - mu) ** 2;
    svv += w * (v - mv) ** 2;
  }
  const out = {
    heave: new Float64Array(nT),
    pitch: new Float64Array(nT),
    roll: new Float64Array(nT),
    level: new Float64Array(nT),
    wave: new Float64Array(nT),
  };
  for (let t = 0; t < nT; t++) {
    let a = 0,
      b = 0,
      c = 0,
      l = 0,
      q = 0;
    for (let k = 0; k < loc.length; k++) {
      const o = (t * nPts + first + k) * 2,
        [u, v, w] = loc[k],
        h = data[o] + data[o + 1];
      a += w * h;
      b += w * (u - mu) * h;
      c += w * (v - mv) * h;
      l += w * data[o];
      q += w * data[o + 1];
    }
    out.heave[t] = a / sw;
    out.pitch[t] = b / suu;
    out.roll[t] = c / svv;
    out.level[t] = l / sw;
    out.wave[t] = q / sw;
  }
  return out;
}

export function stats(x, from = 0, to = x.length) {
  let m = 0,
    lo = Infinity,
    hi = -Infinity,
    s = 0;
  const n = Math.max(1, to - from);
  for (let i = from; i < to; i++) {
    m += x[i];
    lo = Math.min(lo, x[i]);
    hi = Math.max(hi, x[i]);
  }
  m /= n;
  for (let i = from; i < to; i++) s += (x[i] - m) ** 2;
  return { mean: m, sd: Math.sqrt(s / n), lo, hi, peak: Math.max(Math.abs(lo), Math.abs(hi)) };
}

function spline(x, f) {
  const n = x.length,
    i = Math.min(n - 1, Math.max(0, Math.floor(f))),
    u = f - i;
  const p0 = x[Math.max(i - 1, 0)],
    p1 = x[i],
    p2 = x[Math.min(i + 1, n - 1)],
    p3 = x[Math.min(i + 2, n - 1)];
  return p1 + 0.5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0)));
}

export function oscillate(f, hz, sub, T, z) {
  const w = (2 * Math.PI) / T,
    dt = 1 / (hz * sub),
    n = (f.length - 1) * sub + 1,
    out = new Float64Array(n);
  let x = f[0],
    v = 0;
  out[0] = x;
  const inner = 4,
    h = dt / inner;
  for (let i = 1; i < n; i++) {
    for (let k = 0; k < inner; k++) {
      const u = spline(f, (i - 1 + (k + 0.5) / inner) / sub);
      v += (w * w * (u - x) - 2 * z * w * v) * h;
      x += v * h;
    }
    out[i] = x;
  }
  return out;
}

export function soft(x, lim) {
  const u = x / lim;
  return x / Math.cbrt(1 + Math.abs(u * u * u));
}

function smooth(x, sigma) {
  if (!(sigma > 0.05)) return x;
  const r = Math.ceil(sigma * 3),
    K = [];
  let sum = 0;
  for (let i = -r; i <= r; i++) {
    const w = Math.exp(-0.5 * (i / sigma) ** 2);
    K.push(w);
    sum += w;
  }
  return x.map((_, i) => {
    let a = 0;
    for (let j = -r; j <= r; j++) a += K[j + r] * x[Math.min(x.length - 1, Math.max(0, i + j))];
    return a / sum;
  });
}

function centre(x) {
  const m = stats(x).mean;
  return x.map((v) => v - m);
}

const SWELL = [
  [2.05, -30, 1.0, 0.4, 9.5],
  [2.3, 45, 1.0, 2.1, 12.5],
  [2.55, -75, 1.0, 4.0, 8.0],
  [2.8, 10, 0.9, 5.3, 11.0],
  [2.18, 85, 0.9, 1.2, 10.5],
  [3.3, -5, 0.8, 3.3, 14.0],
  [2.42, 65, 0.8, 0.9, 7.5],
  [3.8, -55, 0.6, 4.7, 13.0],
];

export function wavenumber(w, depth) {
  const k0 = (w * w) / 9.81;
  if (!(depth > 0)) return k0;
  const x = k0 * depth;
  return k0 / Math.pow(Math.tanh(Math.pow(x, 0.75)), 2 / 3);
}

export function swellSet(wind, cfg = TUNING) {
  const a0 = Math.atan2(wind[1], wind[0]),
    S = cfg.swell;
  return SWELL.map(([T, turn, a, ph, G], i) => {
    const w = (2 * Math.PI) / T,
      k = wavenumber(w, S.depth),
      d = a0 + turn * RAD;
    return {
      T,
      w,
      k,
      a: a * S.height,
      dx: Math.cos(d),
      dz: Math.sin(d),
      ph,
      gw: (2 * Math.PI) / G,
      gph: i * 2.4 + 0.7,
      group: S.group,
    };
  });
}

export function swellFit(set, c, ax, loc, times) {
  const n = times.length,
    Z = () => new Float64Array(n);
  const out = { heave: Z(), pitch: Z(), roll: Z(), surge: Z(), sway: Z(), yaw: Z() };
  let sw = 0,
    mu = 0,
    mv = 0;
  for (const [u, v, w] of loc) {
    sw += w;
    mu += u * w;
    mv += v * w;
  }
  mu /= sw;
  mv /= sw;
  let suu = 0,
    svv = 0;
  for (const [u, v, w] of loc) {
    suu += w * (u - mu) ** 2;
    svv += w * (v - mv) ** 2;
  }
  for (const s of set) {
    const cu = s.dx * ax[0] + s.dz * ax[1],
      cv = -s.dx * ax[1] + s.dz * ax[0];
    const H = [0, 0],
      Pi = [0, 0],
      Ro = [0, 0];
    for (const [u, v, w] of loc) {
      const q = s.k * (cu * u + cv * v),
        re = Math.cos(q) * w,
        im = Math.sin(q) * w;
      H[0] += re / sw;
      H[1] += im / sw;
      Pi[0] += (re * (u - mu)) / suu;
      Pi[1] += (im * (u - mu)) / suu;
      Ro[0] += (re * (v - mv)) / svv;
      Ro[1] += (im * (v - mv)) / svv;
    }
    const along = s.dx * c[0] + s.dz * c[2],
      base = s.k * along + s.ph;
    const kg = s.gw / ((0.5 * s.w) / s.k);
    for (let i = 0; i < n; i++) {
      const t = times[i],
        e = 0.5 + 0.5 * Math.cos(kg * along - s.gw * t + s.gph),
        env = 1 - s.group * (1 - e * e);
      const q = base - s.w * t,
        co = Math.cos(q) * s.a * env,
        si = Math.sin(q) * s.a * env;
      out.heave[i] += H[0] * co - H[1] * si;
      out.pitch[i] += Pi[0] * co - Pi[1] * si;
      out.roll[i] += Ro[0] * co - Ro[1] * si;
      const d = s.a * s.a * env * env;
      out.surge[i] += d * cu;
      out.sway[i] += d * cv;
      out.yaw[i] += d * cu * cv;
    }
  }
  return out;
}

export function swellClock(set, hulls, cfg = TUNING) {
  if (!hulls.length) return 0;
  const hz = 6,
    sub = 4,
    rate = hz * sub,
    tries = 16,
    step = 5.3,
    lead = 10;
  const merit = new Float64Array(tries).fill(Infinity);
  for (const h of hulls) {
    const len = h.seen[1] - h.seen[0],
      total = lead + len + tries * step,
      n = Math.ceil(total * hz);
    const times = Array.from({ length: n }, (_, i) => h.seen[0] - lead + i / hz);
    const sw = swellFit(set, h.c, h.ax, h.loc, times);
    for (const [ax, w] of [
      ['roll', 1],
      ['heave', 0.6],
      ['pitch', 0.6],
    ]) {
      const r = oscillate(sw[ax], hz, sub, h.T[ax], cfg[ax].z),
        all = rms(r, lead * rate, r.length) || 1;
      for (let j = 0; j < tries; j++) {
        const a = Math.round((lead + j * step) * rate),
          b = Math.min(r.length, a + Math.round(len * rate));
        const mid = (a + b) >> 1,
          q = Math.min(rms(r, a, mid), rms(r, mid, b)) / all;
        merit[j] = Math.min(merit[j], 1 - w * (1 - q));
      }
    }
  }
  let best = 0;
  for (let j = 1; j < tries; j++) if (merit[j] > merit[best]) best = j;
  return best * step;
}

const rms = (x, a, b) => {
  let s = 0;
  for (let i = a; i < b; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, b - a));
};

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

export function periodsFor(name, size, cfg = TUNING, wood = false) {
  const sc = Math.sqrt(Math.max(size, 1) / 4.5) * (wood ? 1.05 : 0.97),
    out = {};
  const f = (k) => 1 + cfg.spread * (2 * hash(name + '/' + k) - 1);
  for (const ax of ['heave', 'roll', 'pitch', 'surge', 'sway', 'yaw']) out[ax] = cfg[ax].T * sc * f(ax);
  return out;
}

export function ease(x, lim, knee = 0.75) {
  const a = Math.abs(x) / lim;
  if (a <= knee) return x;
  const e = (a - knee) / (1 - knee);
  return Math.sign(x) * lim * (knee + (1 - knee) * Math.tanh(e));
}

export function respond(fit, size, cfg = TUNING, swell = null, o = {}) {
  const T = o.T || periodsFor('', size, { ...cfg, spread: 0 }),
    res = {},
    raw = {},
    level = {};
  const S = cfg.swell,
    on = !!swell && !!S && S.strength > 0,
    big = on ? Math.max(1, S.strength) : 1;
  const gainFor = (r, ax, lim) => {
    const [a, b] = o.span || [0, r.length],
      all = rms(r, a, b);
    const [c, d] = o.seen && o.seen[1] > o.seen[0] ? o.seen : [a, b];
    const fo = ax === 'surge' || ax === 'sway' || ax === 'yaw' ? 0.5 * S.focus : S.focus;
    const l = Math.max(1e-12, (1 - fo) * all + fo * rms(r, c, d));
    const k = Math.min(S.bound[1], Math.max(S.bound[0], S.ref[ax] / l));
    let g = ((S.target[ax] * S.strength) / S.ref[ax]) * k,
      pk = 0;
    for (let i = c; i < d; i++) pk = Math.max(pk, Math.abs(r[i]));
    if (pk * g > lim * 0.9) g = (lim * 0.9) / pk;
    level[ax] = k;
    return g;
  };
  for (const ax of ['heave', 'roll', 'pitch']) {
    const lim = cfg.limit[ax] * big,
      run = (f) => oscillate(f, cfg.hz, cfg.sub, T[ax], cfg[ax].z);
    let water = null;
    if (fit) {
      const f = smooth(centre(fit[ax]), (cfg.smooth || 0) * cfg.hz),
        g = cfg.gain[ax],
        wl = (cfg.waterLimit || cfg.limit)[ax];
      water = f.map((v) => soft(v * g, wl * (ax === 'roll' ? 0.4 : 0.9)));
    }
    let f = water;
    if (on) {
      const g = gainFor(run(swell[ax]), ax, lim);
      f = swell[ax].map((v, i) => v * g + (water ? water[i] : 0));
    }
    if (!f) throw new Error('no forcing');
    const r = run(f);
    raw[ax] = r;
    res[ax] = r.map((v) => ease(v, lim));
  }
  const n = res.heave.length;
  for (const ax of ['surge', 'sway', 'yaw']) {
    if (!on) {
      res[ax] = new Float64Array(n);
      continue;
    }
    const tilt = swell[ax === 'surge' ? 'pitch' : 'roll'],
      push = centre(swell[ax]);
    const ps = stats(push).sd || 1,
      ts = stats(tilt).sd || 1;
    const f = push.map((v, i) => v / ps + ((ax === 'yaw' ? 0.3 : 0.6) * tilt[i]) / ts);
    const r = oscillate(f, cfg.hz, cfg.sub, T[ax], cfg[ax].z);
    const [a, b] = o.span || [0, n];
    const m = o.seen && o.seen[1] > o.seen[0] ? stats(r, o.seen[0], o.seen[1]).mean : stats(r, a, b).mean,
      c = r.map((v) => v - m);
    const room = o.room ? o.room[ax] : 1;
    const lim = cfg.limit[ax] * big * room;
    if (!(lim > 0)) {
      res[ax] = new Float64Array(n);
      continue;
    }
    const g = gainFor(c, ax, lim);
    res[ax] = c.map((v) => ease(v * g, lim));
  }
  return { res, raw, level, T };
}

export function keepWet(keel, P) {
  let q = 0;
  for (let i = 0; i < keel.length; i++) {
    const k = keel[i],
      u = (P[0] + P[2] * k[0] + P[1] * k[1]) / k[2];
    if (u > q) q = u;
  }
  const knee = 0.75;
  if (q > knee) {
    const e = (q - knee) / (1 - knee),
      s = (knee + (1 - knee) * Math.tanh(e)) / q;
    P[0] *= s;
    P[1] *= s;
    P[2] *= s;
  }
  return P;
}

export const AXES = ['heave', 'roll', 'pitch', 'surge', 'sway', 'yaw'];

export function poseAt(tl, t, out = [0, 0, 0, 0, 0, 0]) {
  const n = tl.res.heave.length;
  let f = (t - tl.t0) * tl.rate;
  if (f > n - 1) {
    const span = n - 1 - tl.skip,
      q = (f - (n - 1)) % (2 * span);
    f = n - 1 - (q < span ? q : 2 * span - q);
  }
  f = Math.max(0, f);
  const i = Math.min(n - 2, Math.floor(f)),
    u = f - i;
  for (let k = 0; k < 6; k++) {
    const a = tl.res[AXES[k]];
    out[k] = a ? a[i] + (a[i + 1] - a[i]) * u : 0;
  }
  return out;
}

export function eyeFor(shots, p) {
  let best = null,
    any = null;
  for (const s of shots || [])
    for (const c of [s.mid, s.from, s.to]) {
      if (!c || !c.position || !c.target) continue;
      const e = c.position,
        f = [c.target[0] - e[0], c.target[1] - e[1], c.target[2] - e[2]],
        fl = Math.hypot(...f) || 1;
      const d = [p[0] - e[0], p[1] - e[1], p[2] - e[2]];
      const m = (s.mid || c).position;
      const rec = {
        eye: [m[0], m[1], m[2]],
        lodY: (s.lodEye || m)[1],
        shot: s.name,
        dist: Math.hypot(p[0] - m[0], p[1] - m[1], p[2] - m[2]),
        t0: s.t0,
        t1: s.t1,
        seen: false,
      };
      if (!any || rec.dist < any.dist) any = rec;
      const F = f.map((v) => v / fl),
        rl = Math.hypot(F[0], F[2]) || 1,
        R = [-F[2] / rl, 0, F[0] / rl];
      const U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
      const dot = (a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2],
        z = dot(F);
      const ty = Math.tan(((c.fovY || 40) * Math.PI) / 360),
        tx = ty * (c.aspect || 16 / 9);
      if (z > 0 && Math.abs(dot(R)) < z * tx + 3 && Math.abs(dot(U)) < z * ty + 3 && (!best || rec.dist < best.dist))
        best = { ...rec, seen: true };
    }
  return best || any || { eye: [p[0] + 20, 3, p[2] + 20], lodY: 3, shot: null, dist: 28, seen: false };
}
