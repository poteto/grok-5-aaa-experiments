import { simulateSchool, defaults } from './school/index.js';
import { TAU, clamp, mix, sstep, num, newManta, readManta, pushOut, cleanKeys, keySampler } from './school/util.js';

const STRIDE = 12;
const wrapT = (t, T) => {
  const u = t % T;
  return u < 0 ? u + T : u;
};

export function pathKeys(guide, t0, t1, step = 0.25) {
  const K = [],
    m = Math.max(1, Math.ceil((t1 - t0) / step - 1e-9));
  for (let i = 0; i <= m; i++) {
    const t = t0 + ((t1 - t0) * i) / m,
      p = guide(t);
    K.push([t, p[0], p[1], p[2]]);
  }
  return K;
}

export function loopPath(points, duration = 36, start = 0) {
  const P = points,
    n = P.length,
    S = [],
    D = [0],
    sub = 24;
  const cr = (a, b, c, d, u) =>
    0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
  for (let i = 0; i < n * sub; i++) {
    const k = (i / sub) | 0,
      u = (i % sub) / sub,
      g = (j) => P[(k + j + n) % n];
    S.push([0, 1, 2].map((c) => cr(g(-1)[c], g(0)[c], g(1)[c], g(2)[c], u)));
  }
  for (let i = 0; i < S.length; i++) {
    const a = S[i],
      b = S[(i + 1) % S.length];
    D.push(D[i] + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  const total = D[S.length];
  return (t) => {
    const s = wrapT((t / duration + start) * total, total);
    let lo = 0,
      hi = S.length;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (D[m] <= s) lo = m;
      else hi = m;
    }
    const a = S[lo],
      b = S[(lo + 1) % S.length],
      u = (s - D[lo]) / (D[lo + 1] - D[lo] || 1);
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
  };
}

export function meetingPath({ at, tMeet = 0, heading = [1, 0, 0], speed = 1, duration = 36, turn = 1 }) {
  const l = Math.hypot(heading[0], heading[2]) || 1,
    hx = heading[0] / l,
    hz = heading[2] / l;
  const R = (speed * duration) / TAU,
    w = TAU / duration;
  return (t) => {
    const a = w * (t - tMeet),
      f = R * Math.sin(a),
      s = turn * R * (1 - Math.cos(a));
    return [at[0] + hx * f + hz * s, at[1], at[2] + hz * f - hx * s];
  };
}

const bodyList = (b) => (!b ? [] : Array.isArray(b) ? b.filter((x) => x && x.pos) : b.pos ? [b] : []);

export function findMeetings(guide, body, duration = 36, within = 3, step = 0.2) {
  const out = [],
    m = Math.round(duration / step);
  const dAt = (t, i) => {
    const b = bodyList(body(t))[i],
      p = guide(t);
    return b ? Math.hypot(b.pos[0] - p[0], b.pos[1] - p[1], b.pos[2] - p[2]) : Infinity;
  };
  let nb = 0;
  for (let k = 0; k < m; k++) nb = Math.max(nb, bodyList(body(k * step)).length);
  for (let i = 0; i < nb; i++) {
    const d = [];
    for (let k = 0; k < m; k++) d.push(dAt(k * step, i));
    for (let k = 0; k < m; k++)
      if (d[k] < within && d[k] <= d[(k + m - 1) % m] && d[k] < d[(k + 1) % m])
        out.push({ t: k * step, distance: d[k], pos: Array.from(guide(k * step)).slice(0, 3), index: i });
  }
  return out.sort((a, b) => a.t - b.t);
}

export function schoolOptions(spec = {}) {
  const n = spec.count ?? 60,
    L = spec.length ?? 0.35,
    u = clamp(num(spec.looseness, 0.6), 0, 1);
  const sc = Math.cbrt((Math.max(n, 8) * (mix(1.4, 2.1, u) * L) ** 3) / 4.19);
  return {
    extent: [1.55 * sc, 0.75 * sc, 1.0 * sc],
    travelFrame: 1,
    spacing: mix(1.0, 1.6, u),
    alignment: mix(1.3, 0.55, u),
    cohesion: mix(1.0, 0.5, u),
    wander: mix(0.6, 2.0, u),
    drift: 0.4,
    sway: 2.2,
    flow: mix(0.6, 1.8, u),
    irregularity: mix(0.3, 1.8, u),
    densityContrast: mix(0.5, 1.5, u),
    clumps: mix(0.3, 1.6, u),
    roam: mix(0.3, 0.9, u),
    ripples: mix(0.1, 0.35, u),
    densityWaves: mix(0.5, 1.2, u),
    clearance: 0.8,
    cavityHeight: 0.5,
    lookahead: 2.6,
    escapeSpeed: 1.6,
    flash: 0.6,
    turnRateEscape: 4.5,
    closeBehind: 1.1,
    keepOutPad: 0.8,
    guard: 0.7,
    lengthVar: 0.14,
    follow: 1.2,
    mantaRadii: [0.56, 0.25, 0.38],
  };
}

export function bakeSchool(spec = {}, env = {}) {
  env = env || {};
  const n = Math.max(0, Math.floor(num(spec.count, 60))),
    T0 = Math.max(0.5, num(spec.duration, 36)),
    loop = spec.loop ?? true;
  const hz0 = num(spec.hz, 10),
    N = Math.max(2, Math.round(T0 * hz0)),
    hz = N / T0,
    T = T0,
    dt = 1 / hz,
    frames = N + 1;
  const kind = spec.kind || 'stream';
  let L = spec.length ?? (kind === 'stream' ? 0.35 : undefined);
  if (Array.isArray(L)) {
    spec = { ...spec, lengthRange: L };
    L = 0.5 * (L[0] + L[1]);
  }
  let guide = typeof spec.path === 'function' ? spec.path : null;
  if (!guide && spec.path) {
    const K = cleanKeys(spec.path);
    if (K.length > 1 && Number.isFinite(K[0][0])) {
      const s = keySampler(K, 0);
      guide = (t) => s(t, [0, 0, 0]);
    } else if (K.length > 2 && loop)
      guide = loopPath(
        K.map((k) => k.slice(1)),
        T,
      );
  }
  const c0 = spec.center || [0, -8, 0];
  if (!guide && kind === 'stream') guide = meetingPath({ at: c0, speed: spec.speed ?? 1, duration: T });
  if (guide && loop) {
    const g0 = guide;
    guide = (t) => g0(wrapT(t, T));
  }
  let plen = 0;
  if (guide)
    for (let k = 0; k < 72; k++) {
      const a = guide((k * T) / 72),
        b = guide(((k + 0.999) * T) / 72);
      plen += Math.hypot(b[0] - a[0], b[2] - a[2]);
    }
  const opt = kind === 'stream' ? schoolOptions({ ...spec, count: n, length: L }) : {};
  const O = { ...(defaults[kind] || defaults.stream), ...opt, ...(spec.options || {}) };
  for (const k of Object.keys(O))
    if (spec[k] !== undefined && !(k === 'avoid' && typeof spec.avoid !== 'number')) O[k] = spec[k];
  if (typeof spec.extent === 'number') O.extent = [1.55, 0.75, 1].map((v) => v * spec.extent);
  if (spec.lengthRange && kind === 'stream') {
    O.lengthVar = 0;
  }
  const bodyFn = typeof env.body === 'function' ? env.body : typeof env.manta === 'function' ? env.manta : null;
  const cache = new Map();
  const bodies = (t) => {
    if (!bodyFn) return [];
    const tw = loop ? wrapT(t, T) : t,
      key = Math.round(tw * 1e4);
    let b = cache.get(key);
    if (!b) {
      b = bodyList(bodyFn(tw)).map((x, i) => {
        if (x.vel) return x;
        const d = loop && tw + 0.05 > T ? -0.05 : 0.05,
          y = bodyList(bodyFn(tw + d))[i];
        return { ...x, vel: y ? [0, 1, 2].map((c) => (y.pos[c] - x.pos[c]) / d) : [0, 0, 0] };
      });
      cache.set(key, b);
    }
    return b;
  };
  let nb = 0;
  if (bodyFn) for (let k = 0; k <= 36; k++) nb = Math.max(nb, bodies((k * T) / 36).length);
  let seam = 0;
  const C = loop ? Math.min(N >> 1, Math.round(num(spec.blend, clamp(T / 6, 2, 6)) * hz)) : 0;
  if (loop && nb && guide) {
    const m = Math.round(T * 4),
      d = new Float64Array(m),
      g = (t) => guide(t);
    for (let k = 0; k < m; k++) {
      const p = g(k / 4);
      let best = 30;
      for (const b of spec.seamLead ? bodies(k / 4).slice(0, 1) : bodies(k / 4))
        best = Math.min(best, Math.hypot(b.pos[0] - p[0], b.pos[1] - p[1], b.pos[2] - p[2]));
      d[k] = best;
    }
    let top = -1;
    for (let k = 0; k < m; k++) {
      let sc = 30,
        sum = 0;
      for (let j = -24; j <= (C * dt + 3) * 4; j++) {
        const v = d[(((k + j) % m) + m) % m];
        sc = Math.min(sc, v + (j < -12 ? 0.15 * (-j - 12) : 0));
        sum += Math.min(v, 20);
      }
      sc = Math.min(sc, 10) + 0.002 * sum;
      if (sc > top + 1e-6) {
        top = sc;
        seam = Math.round((k / 4) * hz) % N;
      }
    }
  }
  if (loop && spec.seam != null) seam = Math.round(wrapT(spec.seam, T) * hz) % N;
  const ts = seam * dt;
  const pre = loop
    ? num(spec.preroll, kind === 'stream' ? 6 : 4)
    : num(spec.preroll ?? spec.options?.preroll, (defaults[kind] || defaults.stream).preroll);
  const sim = {
    ...spec,
    ...O,
    options: undefined,
    kind,
    count: n,
    length: L,
    t0: ts,
    t1: ts + (N + C) * dt,
    fps: hz,
    preroll: pre,
    center: guide ? undefined : spec.center,
  };
  if (guide) {
    sim.path = pathKeys(guide, ts - pre - 20, sim.t1 + 20, 0.2);
    if (kind === 'stream') sim.speed = spec.speed ?? Math.max(0.3, plen / T);
  } else delete sim.path;
  if (typeof O.avoid !== 'number') delete sim.avoid;
  if (loop && kind === 'stream') sim.period = T;
  if (Array.isArray(spec.focus) && loop) {
    const K = cleanKeys(spec.focus);
    if (K.length && Number.isFinite(K[0][0]))
      sim.focus = [-1, 0, 1].flatMap((r) => K.map((k) => [k[0] + r * T, k[1], k[2], k[3]]));
  }
  const fo = [0, 0, 0];
  const senv = {
    floor: env.floor,
    ceiling: env.ceiling ?? 0,
    manta: nb ? (t) => bodies(t)[0] || null : null,
    extraBodies: Array.from({ length: Math.max(0, nb - 1) }, (_, i) => (t) => bodies(t)[i + 1] || null),
  };
  if (typeof env.flow === 'function')
    senv.flow = (x, y, z, t) => {
      fo[0] = fo[1] = fo[2] = 0;
      return env.flow(x, y, z, loop ? wrapT(t, T) : t, fo) || fo;
    };
  const R = simulateSchool(sim, senv);
  const src = R.data,
    F8 = n * 8;
  const S = new Float32Array(frames * F8);
  const lengths = new Float32Array(n),
    seeds = new Float32Array(n);
  let mismatch = 0;
  for (let i = 0; loop && i < n; i++) {
    const p = (C >> 1) * F8 + i * 8,
      q = p + N * F8;
    mismatch += Math.hypot(src[p] - src[q], src[p + 1] - src[q + 1], src[p + 2] - src[q + 2]) / n;
  }
  for (let i = 0; i < n; i++) {
    let l = R.fish[i * 4];
    if (spec.lengthRange && kind === 'stream') l = mix(spec.lengthRange[0], spec.lengthRange[1], R.fish[i * 4 + 3]);
    lengths[i] = l;
    seeds[i] = R.fish[i * 4 + 1];
  }
  if (!loop) S.set(src.subarray(0, S.length));
  else
    for (let k = 0; k < N; k++) {
      const o = ((k + seam) % N) * F8,
        a = k * F8,
        b = (k + N) * F8,
        w = sstep(0, 1, k / C);
      for (let i = 0; i < n; i++) {
        const pa = a + i * 8,
          pb = b + i * 8,
          q = o + i * 8;
        if (k < C) for (let j = 0; j < 8; j++) S[q + j] = src[pb + j] + (src[pa + j] - src[pb + j]) * w;
        else for (let j = 0; j < 8; j++) S[q + j] = src[pa + j];
      }
    }
  if (loop)
    for (let k = 1; k < C; k++) {
      const dw = Math.sin((Math.PI * k) / C);
      const o = ((k + seam) % N) * F8,
        a = ((k + seam + N - 1) % N) * F8,
        c = ((k + seam + 1) % N) * F8;
      for (let j = 0; j < F8; j += 8)
        for (let d = 0; d < 3; d++)
          S[o + j + 3 + d] += 0.7 * dw * ((S[c + j + d] - S[a + j + d]) * 0.5 * hz - S[o + j + 3 + d]);
    }
  if (nb) {
    const M = newManta();
    let cur = null;
    const e1 = { manta: () => cur };
    for (let f = 0; f < (loop ? N : frames); f++)
      for (const b of bodies(f * dt)) {
        cur = b;
        readManta(e1, 0, M, O);
        for (let i = 0; i < n; i++) pushOut(M, S, f * F8 + i * 8, (O.keepOutPad ?? 0.4) * lengths[i]);
      }
  }
  if (loop) S.set(S.subarray(0, F8), N * F8);
  const data = new Float32Array(frames * n * STRIDE);
  const M_ = loop ? N : frames,
    at = (k) => (loop ? ((k % N) + N) % N : clamp(k, 0, frames - 1));
  const bank = num(spec.bank, 0.4),
    ahead = Math.max(1, Math.round(0.1 * hz));
  const yaw = new Float64Array(M_),
    pit = new Float64Array(M_),
    rol = new Float64Array(M_),
    spd = new Float64Array(M_),
    amp = new Float64Array(M_),
    ph = new Float64Array(M_ + 1);
  const tmp = new Float64Array(M_);
  const blur = (A, passes, ang) => {
    for (let p = 0; p < passes; p++) {
      for (let k = 0; k < M_; k++) {
        const c = A[k];
        let l = A[at(k - 1)] - c,
          r = A[at(k + 1)] - c;
        if (ang) {
          l -= TAU * Math.round(l / TAU);
          r -= TAU * Math.round(r / TAU);
        }
        tmp[k] = c + 0.25 * (l + r);
      }
      A.set(tmp);
    }
  };
  const maxF = clamp(hz / 3, 3, 6);
  const cruise = sim.speed ?? 1,
    ends = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let y0 = NaN;
    const Li = lengths[i];
    for (let k = 0; k < M_; k++) {
      const o = (k * n + i) * 8,
        vx = S[o + 3],
        vy = S[o + 4],
        vz = S[o + 5],
        h = Math.hypot(vx, vz);
      if (h > 0.05 || y0 !== y0) y0 = Math.atan2(vz, vx);
      yaw[k] = y0;
      pit[k] = clamp(Math.atan2(vy, Math.max(h, 0.3 * cruise)), -0.6, 0.6);
      spd[k] = Math.hypot(h, vy);
    }
    blur(yaw, 2, true);
    blur(pit, 2);
    for (let k = 0; k < M_; k++) {
      const ka = at(k - ahead),
        kb = at(k + ahead);
      let d = yaw[kb] - yaw[ka];
      d -= TAU * Math.round(d / TAU);
      const span = loop ? 2 * ahead : Math.max(1, kb - ka),
        rate = (d * hz) / span;
      rol[k] = bank * Math.tanh((0.5 * rate * Math.min(spd[k], 2)) / Math.max(bank, 1e-3));
    }
    blur(rol, 3);
    ph[0] = seeds[i] * TAU;
    for (let k = 0; k < M_; k++) {
      const al = clamp(S[(k * n + i) * 8 + 7], 0, 1),
        bl = spd[k] / Li;
      const acc = ((spd[at(k + ahead)] - spd[at(k - ahead)]) * hz) / (2 * ahead);
      const effort = clamp(0.4 * Math.min(1.2, bl / 3) + 0.5 * al + 0.5 * acc + 0.3 * Math.abs(rol[k]), 0.1, 1);
      amp[k] = effort;
      const f = clamp(1.4 * bl * 0.75 + 1.5 * al + acc, 1, Math.max(1, maxF));
      ph[k + 1] = ph[k] + (f * TAU) / hz;
    }
    blur(amp, 2);
    if (loop) {
      const tot = ph[N] - ph[0],
        s = (Math.max(1, Math.round(tot / TAU)) * TAU) / tot;
      for (let k = 1; k <= N; k++) ph[k] = ph[0] + (ph[k] - ph[0]) * s;
    }
    ends[i] = ph[N];
    for (let k = 0; k < M_; k++) {
      const o = (k * n + i) * STRIDE,
        q = (k * n + i) * 8;
      const cy = Math.cos(yaw[k]),
        sy = Math.sin(yaw[k]),
        cp = Math.cos(pit[k]),
        sp = Math.sin(pit[k]),
        cr = Math.cos(rol[k]),
        sr = Math.sin(rol[k]);
      data[o] = S[q];
      data[o + 1] = S[q + 1];
      data[o + 2] = S[q + 2];
      data[o + 3] = cp * cy;
      data[o + 4] = sp;
      data[o + 5] = cp * sy;
      data[o + 6] = -sp * cy * cr - sy * sr;
      data[o + 7] = cp * cr;
      data[o + 8] = -sp * sy * cr + cy * sr;
      data[o + 9] = ph[k];
      data[o + 10] = amp[k];
      data[o + 11] = spd[k];
    }
  }
  if (loop)
    for (let i = 0; i < n; i++) {
      const o = (N * n + i) * STRIDE;
      data.copyWithin(o, i * STRIDE, i * STRIDE + STRIDE);
      data[o + 9] = ends[i];
    }
  return makeSchool({
    count: n,
    lengths,
    seeds,
    duration: T,
    hz,
    frames,
    stride: STRIDE,
    data,
    loop,
    seam: ts,
    mismatch,
  });
}

export function makeSchool(r) {
  const { count: n, data, frames, hz, duration, loop } = r,
    F = n * STRIDE,
    N = frames - 1;
  const idx = (k) => (loop ? ((k % N) + N) % N : clamp(k, 0, N)) * F;
  r.stride = STRIDE;
  r.sample = (i, t, out = new Float32Array(STRIDE)) => {
    const s = (loop ? wrapT(t, duration) : clamp(t, 0, duration)) * hz;
    const k = Math.min(N - 1, Math.floor(s)),
      u = s - k,
      o = i * STRIDE;
    const a = idx(k) + o,
      b = (k + 1) * F + o,
      z = idx(k - 1) + o,
      c = idx(k + 2) + o;
    const u2 = u * u,
      u3 = u2 * u;
    for (let j = 0; j < 3; j++) {
      const p0 = data[z + j],
        p1 = data[a + j],
        p2 = data[b + j],
        p3 = data[c + j];
      out[j] = p1 + 0.5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0)));
    }
    for (let j = 3; j < STRIDE; j++) out[j] = data[a + j] + (data[b + j] - data[a + j]) * u;
    let fx = out[3],
      fy = out[4],
      fz = out[5],
      l = Math.hypot(fx, fy, fz) || 1;
    fx /= l;
    fy /= l;
    fz /= l;
    let ux = out[6],
      uy = out[7],
      uz = out[8];
    const d = ux * fx + uy * fy + uz * fz;
    ux -= d * fx;
    uy -= d * fy;
    uz -= d * fz;
    l = Math.hypot(ux, uy, uz) || 1;
    out[3] = fx;
    out[4] = fy;
    out[5] = fz;
    out[6] = ux / l;
    out[7] = uy / l;
    out[8] = uz / l;
    return out;
  };
  return r;
}

export function packSchools(list) {
  const head = [list.length],
    chunks = [];
  for (const r of list) {
    head.push(r.count, r.frames, r.duration, r.loop ? 1 : 0, r.seam ?? 0);
    const C = r.count * STRIDE,
      rng = new Float32Array(C * 2),
      q = new Uint16Array(r.data.length);
    for (let c = 0; c < C; c++) {
      let lo = Infinity,
        hi = -Infinity;
      for (let o = c; o < r.data.length; o += C) {
        lo = Math.min(lo, r.data[o]);
        hi = Math.max(hi, r.data[o]);
      }
      rng[2 * c] = lo;
      rng[2 * c + 1] = (hi - lo) / 65535;
      const s = rng[2 * c + 1] || 1;
      for (let o = c; o < r.data.length; o += C) q[o] = Math.min(65535, Math.round((r.data[o] - rng[2 * c]) / s));
    }
    chunks.push(r.lengths, r.seeds, rng, new Uint16Array(Math.ceil(q.length / 2) * 2));
    chunks[chunks.length - 1].set(q);
  }
  chunks.unshift(Float64Array.from(head));
  const out = new Uint8Array(chunks.reduce((a, c) => a + c.byteLength, 0));
  let o = 0;
  for (const c of chunks) {
    out.set(new Uint8Array(c.buffer, c.byteOffset, c.byteLength), o);
    o += c.byteLength;
  }
  return out.buffer;
}
export function unpackSchools(ab) {
  const cnt = new Float64Array(ab, 0, 1)[0],
    H = new Float64Array(ab, 0, 1 + 5 * cnt),
    list = [];
  let o = H.byteLength;
  const take = (Ty, m) => {
    const a = new Ty(ab, o, m).slice();
    o += m * Ty.BYTES_PER_ELEMENT;
    return a;
  };
  for (let k = 0; k < cnt; k++) {
    const [count, frames, duration, loop, seam] = H.subarray(1 + 5 * k, 6 + 5 * k),
      C = count * STRIDE;
    const lengths = take(Float32Array, count),
      seeds = take(Float32Array, count),
      rng = take(Float32Array, 2 * C);
    const m = frames * C,
      q = take(Uint16Array, Math.ceil(m / 2) * 2),
      data = new Float32Array(m);
    for (let j = 0; j < m; j++) {
      const c = 2 * (j % C);
      data[j] = rng[c] + rng[c + 1] * q[j];
    }
    list.push(
      makeSchool({
        count,
        lengths,
        seeds,
        duration,
        hz: (frames - 1) / duration,
        frames,
        stride: STRIDE,
        data,
        loop: !!loop,
        seam,
      }),
    );
  }
  return list;
}

export function moverBody(hist, shapes, duration, samples = 90) {
  const A = new Float64Array(9),
    B = new Float64Array(9);
  const frameAt = (t) => {
    hist(0, t, A);
    let fx = A[3],
      fy = A[4],
      fz = A[5],
      l = Math.hypot(fx, fy, fz) || 1;
    fx /= l;
    fy /= l;
    fz /= l;
    let rx = fy * A[8] - fz * A[7],
      ry = fz * A[6] - fx * A[8],
      rz = fx * A[7] - fy * A[6];
    l = Math.hypot(rx, ry, rz) || 1;
    rx /= l;
    ry /= l;
    rz /= l;
    return {
      p: [A[0], A[1], A[2]],
      ax: [
        [rx, ry, rz],
        [ry * fz - rz * fy, rz * fx - rx * fz, rx * fy - ry * fx],
        [fx, fy, fz],
      ],
    };
  };
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity],
    pts = [];
  for (let s = 0; s < samples; s++) {
    const t = (duration * s) / samples,
      F = frameAt(t);
    shapes.forEach((q, i) => {
      hist(i, t, B);
      const f = [B[3], B[4], B[5]],
        r = [f[1] * B[8] - f[2] * B[7], f[2] * B[6] - f[0] * B[8], f[0] * B[7] - f[1] * B[6]],
        u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
      const d = [B[0] - F.p[0], B[1] - F.p[1], B[2] - F.p[2]],
        hf = q.kind === 0 ? q.hf + q.hr : q.hf,
        dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const c = [0, 1, 2].map((k) => dot(d, F.ax[k])),
        e = [0, 1, 2].map(
          (k) => Math.abs(dot(r, F.ax[k])) * q.hr + Math.abs(dot(u, F.ax[k])) * q.hu + Math.abs(dot(f, F.ax[k])) * hf,
        );
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], c[k] - e[k]);
        hi[k] = Math.max(hi[k], c[k] + e[k]);
      }
      if (s % 6 === 0)
        for (let k = 0; k < 3; k++)
          for (const sg of [-1, 1]) {
            const p = c.slice();
            p[k] += sg * e[k] * (q.shape === 'wing' ? 0.9 : 1);
            pts.push(p);
          }
    });
  }
  const c = lo.map((v, k) => (v + hi[k]) / 2),
    rad = lo.map((v, k) => Math.max(0.05, (hi[k] - v) / 2));
  let g = 1;
  for (const p of pts)
    g = Math.max(g, Math.hypot((p[0] - c[0]) / rad[0], (p[1] - c[1]) / rad[1], (p[2] - c[2]) / rad[2]));
  g = Math.min(g, 1.3);
  const radii = rad.map((v) => v * g);
  const at = (t) => {
    const F = frameAt(t),
      pos = [0, 1, 2].map((k) => F.p[k] + F.ax[0][k] * c[0] + F.ax[1][k] * c[1] + F.ax[2][k] * c[2]);
    return { pos, fwd: F.ax[2], up: F.ax[1], span: 2 * radii[0], radii };
  };
  at.radii = radii;
  return at;
}
