import { makeSchool } from './schools.js';
import { TAU, clamp, makeRng, hashSeed, sstep, wrapAngle } from './school/util.js';

export const CALM = {
  spacing: 0.8,
  fringe: 0.16,
  wander: 0.35,
  jostle: 0.1,
  shared: 0.4,
  ride: 0.3,
  clearance: 0.45,
  lead: 2.5,
  refill: 6,
  haste: 0.5,
  share: 0.6,
  open: 0.9,
  sink: 0.25,
  part: 0,
  rise: null,
  dip: 0,
  dipReach: 4,
  heap: 0,
  uneven: 0,
  meander: 0,
  roll: 0,
  slant: 1,
  slip: 0.6,
  core: 0,
  bend: 0,
  lean: 0.5,
  weave: 0,
  across: null,
  tilt: 0.18,
  scatter: 0.12,
  idle: 0.5,
  lengthVar: 0.14,
  anchor: 0,
  follow: 0.2,
  radii: [0.55, 0.2, 0.36],
};

const list = (b) => (!b ? [] : Array.isArray(b) ? b : [b]).filter((x) => x && x.pos);

export function footprints(body, t, radii = CALM.radii) {
  return list(body && body(t)).map((b) => {
    const f = b.fwd || [0, 0, -1],
      u = b.up || [0, 1, 0],
      R = b.radii || radii.map((r) => r * (b.span || 3.6)),
      off = b.offset || 0;
    const r = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]],
      g = Math.hypot(f[0], f[2]) || 1,
      hx = f[0] / g,
      hz = f[2] / g;
    const sup = (x, y, z) =>
      Math.hypot(
        R[0] * (x * r[0] + y * r[1] + z * r[2]),
        R[1] * (x * u[0] + y * u[1] + z * u[2]),
        R[2] * (x * f[0] + y * f[1] + z * f[2]),
      );
    return {
      x: b.pos[0] + f[0] * off,
      y: b.pos[1] + f[1] * off,
      z: b.pos[2] + f[2] * off,
      hx,
      hz,
      A: sup(-hz, 0, hx),
      H: sup(0, 1, 0),
      C: sup(hx, 0, hz),
    };
  });
}

export function exitAlong(B, x, y, z, ex, ey, ez, m) {
  const A = B.A + m,
    H = B.H + m,
    C = B.C + m,
    dx = x - B.x,
    dy = y - B.y,
    dz = z - B.z;
  const a = (-dx * B.hz + dz * B.hx) / A,
    b = dy / H,
    c = (dx * B.hx + dz * B.hz) / C,
    q = a * a + b * b + c * c - 1;
  if (q >= 0) return 0;
  const u = (-ex * B.hz + ez * B.hx) / A,
    v = ey / H,
    w = (ex * B.hx + ez * B.hz) / C,
    k = u * u + v * v + w * w,
    d = a * u + b * v + c * w;
  return (-d + Math.sqrt(Math.max(0, d * d - k * q))) / k;
}

export function calmSchool(spec, env = {}) {
  const O = { ...CALM, ...spec },
    n = Math.max(0, Math.floor(spec.count)),
    L = spec.length || 0.3,
    T = spec.duration || 36,
    N = Math.round(T * (spec.hz || 8)),
    dt = T / N;
  const rng = makeRng(hashSeed(spec.seed + ':calm')),
    ext = spec.extent || [4 * L, 1.5 * L, 3 * L],
    travel = typeof spec.path === 'function';
  const fc = spec.facing || [1, 0, 0],
    fl = Math.hypot(fc[0], fc[2]) || 1;
  const W = (k) => (k >= N ? (k < 2 * N ? k - N : k % N) : k < 0 ? (k >= -N ? k + N : ((k % N) + N) % N) : k),
    cyc = (s) => (TAU * Math.max(1, Math.round(T / s))) / T;
  const SUB = 4,
    M = N * SUB,
    GF = new Float64Array(M * 5);
  let speed = 1;
  if (travel) {
    const pts = Array.from({ length: M }, (_, k) => Array.from(spec.path((k / M) * T)).slice(0, 3)),
      lag = Math.max(1, Math.round(0.6 / (dt / SUB)));
    let len = 0;
    for (let k = 0; k < M; k++) {
      const a = pts[(k - lag + M) % M],
        b = pts[(k + lag) % M],
        g = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1,
        c = pts[(k + 1) % M];
      GF.set([pts[k][0], pts[k][1], pts[k][2], (b[0] - a[0]) / g, (b[2] - a[2]) / g], k * 5);
      len += Math.hypot(c[0] - pts[k][0], c[2] - pts[k][2]);
    }
    speed = Math.max(0.05, len / T);
  } else
    for (let k = 0; k < M; k++) GF.set([spec.center[0], spec.center[1], spec.center[2], fc[0] / fl, fc[2] / fl], k * 5);
  const g = new Float64Array(5);
  const frame = (t) => {
    const u = ((((t / T) % 1) + 1) % 1) * M,
      i = Math.floor(u) % M,
      j = (i + 1) % M,
      w = u - Math.floor(u);
    for (let c = 0; c < 5; c++) g[c] = GF[i * 5 + c] + (GF[j * 5 + c] - GF[i * 5 + c]) * w;
    return g;
  };
  frame(O.anchor);
  const A0 = Array.from(g);
  const S = new Float64Array(n * 3),
    lobeOf = new Int8Array(n).fill(-1),
    nl = n < 30 ? 3 : 5;
  const lobes = Array.from({ length: nl }, (_, i) => ({
    a: (i / (nl - 1) - 0.5) * 1.2 + rng.gauss() * 0.15,
    b: rng.gauss() * 0.3,
    c: rng.gauss() * 0.35,
    w: 0.4 + 1.6 * rng() ** 2,
    r: i % 2 ? 0.42 : 0.27,
    yaw: rng.gauss() * 0.6,
  }));
  if (O.heap > 0) {
    const sg = rng() < 0.5 ? 1 : -1,
      up = rng() < 0.5 ? 1 : -1,
      H = O.heap,
      mx = (x, y) => x + (y - x) * H;
    lobes.forEach((l, i) => {
      const lead = i === 0,
        u = (i - 1) / Math.max(1, nl - 2);
      l.a = mx(l.a, (travel ? 1 : sg) * (lead ? 0.3 : -0.05 - 0.75 * u + rng.gauss() * 0.1));
      l.b = mx(l.b, up * (lead ? -0.15 : (i % 2 ? 0.55 : -0.55) * rng.range(0.6, 1.1)));
      l.c = mx(l.c, sg * (lead ? -0.3 : (i % 2 ? 0.15 : 0.6) + rng.gauss() * 0.2));
      l.w = mx(l.w, lead ? 2.2 : 0.95 - 0.4 * u + 0.3 * rng());
      l.r = mx(l.r, lead ? 0.36 : 0.26 + 0.18 * u);
    });
    for (let i = lobes.length - 1; i > 0; i--) lobes[i].yaw *= 1 + H;
    lobes[0].yaw *= 0.5;
  }
  const wsum = lobes.reduce((s, l) => s + l.w, 0);
  for (let i = 0; i < n; i++) {
    let a, b, c;
    if (rng() < O.fringe) {
      a = (travel ? -0.4 : 0) + rng.gauss() * 1.0;
      b = rng.gauss() * 0.7;
      c = rng.gauss() * 0.9;
    } else {
      let u = rng() * wsum,
        q = 0;
      while (q < nl - 1 && (u -= lobes[q].w) > 0) q++;
      lobeOf[i] = q;
      const l = lobes[q];
      a = l.a + rng.gauss() * l.r;
      b = l.b + rng.gauss() * l.r * 1.2;
      c = l.c + rng.gauss() * l.r * 1.2;
      const e = Math.hypot(a, b, c);
      if (e > 1.2) {
        a *= 1.2 / e;
        b *= 1.2 / e;
        c *= 1.2 / e;
      }
    }
    if (O.core > 0 && lobeOf[i] >= 0) {
      const e = Math.hypot(a, b, c) || 1,
        f = 1 - O.core + O.core * Math.pow(e / 1.1, 0.6);
      a *= f;
      b *= f;
      c *= f;
    }
    S[i * 3] = clamp(a, -1.9, 1.5) * ext[0];
    S[i * 3 + 1] = clamp(b, -1.25, O.part > 0 ? 1.0 : 1.25) * ext[1];
    const wc = O.bend > 0 ? 1.15 : 1.6;
    S[i * 3 + 2] = clamp(c, -wc, wc) * ext[2];
  }
  const md = O.spacing * L * (1 + 0.5 * O.uneven),
    MD =
      O.uneven > 0
        ? Float64Array.from({ length: n }, () => O.spacing * L * (1 + O.uneven * (rng() * 1.2 - 0.6)))
        : null;
  for (let it = 0; it < (MD ? 24 : 10); it++)
    for (let p = 0; p < n * 3; p += 3)
      for (let q = p + 3; q < n * 3; q += 3) {
        const x = S[q] - S[p],
          y = S[q + 1] - S[p + 1],
          z = S[q + 2] - S[p + 2];
        if (x > md || x < -md) continue;
        const d = Math.sqrt(0.6 * x * x + 2.2 * y * y + z * z);
        const m1 =
          O.uneven > 0
            ? 0.5 *
              (MD[p / 3] + MD[q / 3]) *
              (0.85 + 0.4 * Math.min(1.3, Math.hypot(S[p] / ext[0], S[p + 1] / ext[1], S[p + 2] / ext[2])))
            : md;
        if (d < m1 && d > 1e-6) {
          const w = 0.5 * (m1 / d - 1);
          S[p] -= x * w;
          S[q] += x * w;
          S[p + 1] -= y * w;
          S[q + 1] += y * w;
          S[p + 2] -= z * w;
          S[q + 2] += z * w;
        }
      }
  const wave = (lo, hi) => [cyc(rng.range(lo, hi)), rng() * TAU];
  const waves = () => [wave(9, 15), wave(5, 7.5)],
    fine = () => [wave(3.2, 4.5), wave(2.4, 3)];
  const nz = (w, t) => (Math.sin(w[0][0] * t + w[0][1]) + 0.5 * Math.sin(w[1][0] * t + w[1][1])) / 1.5;
  const lengths = new Float32Array(n),
    seeds = new Float32Array(n),
    F = [];
  for (let i = 0; i < n; i++) {
    lengths[i] = L * (1 + O.lengthVar * clamp(rng.gauss(), -2, 2));
    seeds[i] = rng();
    F.push({
      w: [waves(), waves(), waves()],
      j: fine(),
      h: waves(),
      v: [wave(6, 9), wave(4, 5)],
      u: [wave(6, 9), wave(4, 5)],
      k: 0.5 + (travel ? 0.8 : 1.6) * rng() ** 2,
      yo: (clamp(rng.gauss(), -2, 2) + (lobeOf[i] < 0 ? rng.gauss() * 0.8 : lobes[lobeOf[i]].yaw)) * O.scatter,
      po: clamp(rng.gauss(), -2, 2) * 0.04 * O.slant,
      ld: rng.range(0.8, 1.25),
      r: rng.range(0.8, 1.2),
    });
  }
  const sw = [0, 1, 2, 3].map(() => [wave(14, 20), wave(10, 13)]),
    lw = lobes.map(() => [
      [wave(16, 20), wave(11, 14)],
      [wave(16, 20), wave(11, 14)],
    ]);
  const bendW = (lo, hi, v) => {
      const w = cyc(rng.range(lo, hi));
      return [w, rng() * TAU, Math.min(0.6 * ext[2] + L, (v * speed) / w)];
    },
    sn1 = (w, t) => w[2] * Math.sin(w[0] * t + w[1]),
    sn2 = (w, t) => w[2] * Math.cos(w[0] * t + w[1]);
  const LM =
    travel && O.meander > 0
      ? lobes.map((l, i) => {
          const q = [bendW(9, 12.5, O.meander), bendW(6, 7.5, 0.45 * O.meander)];
          q[0][1] = (i / nl) * TAU + q[0][1] * 0.15;
          return q;
        })
      : null;
  if (LM) for (const f of F) f.m = [bendW(6, 9.5, 0.5 * O.meander * f.k), bendW(9, 14, 0.2 * O.meander * f.k)];
  const LD = new Float64Array(nl * 2);
  const DR = new Float64Array((N + 1) * 3);
  if (env.flow && O.ride > 0) {
    const o = [0, 0, 0],
      d = [0, 0, 0];
    for (let k = -N; k <= N; k++) {
      const q = W(k) * SUB * 5;
      const v = env.flow(GF[q], GF[q + 1], GF[q + 2], W(k) * dt, o) || o;
      if (k >= 0) for (let c = 0; c < 3; c++) DR[k * 3 + c] = d[c];
      for (let c = 0; c < 3; c++) d[c] += (v[c] - 0.4 * d[c]) * dt;
    }
    const miss = [0, 1, 2].map((c) => DR[N * 3 + c] - DR[c]);
    for (let k = 0; k < N; k++)
      for (let c = 0; c < 3; c++) DR[k * 3 + c] = O.ride * (DR[k * 3 + c] - (miss[c] * k) / N);
  }
  const P = new Float64Array(N * n * 3),
    HD = new Float64Array(N * n * 2);
  for (let k = 0; k < N; k++) {
    const t = k * dt,
      grow = 1 + (O.shared * L * nz(sw[0], t)) / Math.max(ext[0], 0.5),
      wide = 1 + (O.shared * L * nz(sw[3], t)) / Math.max(ext[2], 0.5),
      lift = 0.3 * O.shared * L * nz(sw[1], t),
      side = travel ? 0 : O.shared * L * nz(sw[2], t);
    for (let q = 0; q < nl; q++) {
      LD[q * 2] = O.shared * L * nz(lw[q][0], t);
      LD[q * 2 + 1] = O.shared * L * 0.8 * nz(lw[q][1], t) + (LM ? sn1(LM[q][0], t) + sn1(LM[q][1], t) : 0);
      if (LM) LD[q * 2] += 0.25 * sn2(LM[q][0], t);
    }
    for (let i = 0; i < n; i++) {
      const f = F[i],
        m = O.wander * L * f.k,
        jj = O.jostle * L * f.k * nz(f.j, t),
        q = lobeOf[i],
        da = q < 0 ? 0 : LD[q * 2],
        dc = q < 0 ? 0 : LD[q * 2 + 1];
      const a = S[i * 3] * grow + da + nz(f.w[0], t) * m * 1.4 + jj;
      const b = S[i * 3 + 1] + lift + nz(f.w[1], t) * m * 0.4,
        c = S[i * 3 + 2] * wide + dc + side + nz(f.w[2], t) * m * 0.9 + 0.4 * jj;
      const o = (k * n + i) * 3;
      let x, z;
      if (travel) {
        const ahead = O.follow * S[i * 3];
        frame(O.anchor + ahead / speed);
        const ox = g[0] - A0[0],
          oz = g[2] - A0[2];
        const wv = O.weave * L * Math.min(f.k, 1.2),
          along = a - ahead + wv * 0.9 * nz(f.v, t) + (LM ? sn1(f.m[1], t) : 0),
          wide2 = c + wv * nz(f.u, t) + (LM ? sn1(f.m[0], t) : 0);
        frame(t + ahead / speed);
        let px = A0[3] * along - ox - A0[4] * wide2,
          pz = A0[4] * along - oz + A0[3] * wide2;
        if (O.bend > 0) {
          px += (g[3] * along - g[4] * wide2 - px) * O.bend;
          pz += (g[4] * along + g[3] * wide2 - pz) * O.bend;
        }
        x = g[0] + px;
        z = g[2] + pz;
      } else {
        frame(t);
        x = g[0] + A0[3] * a - A0[4] * c;
        z = g[2] + A0[4] * a + A0[3] * c;
      }
      P[o] = x + DR[k * 3] * f.r;
      P[o + 1] = g[1] + b + (travel ? 0.1 : 0.3) * DR[k * 3 + 1] * f.r;
      P[o + 2] = z + DR[k * 3 + 2] * f.r;
      HD[(k * n + i) * 2] = g[3];
      HD[(k * n + i) * 2 + 1] = g[4];
    }
  }
  if (env.floor) {
    const top = travel ? new Map() : null;
    const gnd = (x, z) => {
      if (!top) return env.floor(x, z);
      const i = Math.round(x * 4),
        j = Math.round(z * 4),
        key = i * 4096 + j;
      let v = top.get(key);
      if (v === undefined) top.set(key, (v = env.floor(i / 4, j / 4)));
      return v;
    };
    for (let i = 0; i < n; i++) {
      let up = 0;
      for (let k = 0; k < N; k += travel ? 1 : 8) {
        const o = (k * n + i) * 3;
        up = Math.max(up, gnd(P[o], P[o + 2]) + (travel ? 0.4 : 0.25) + 0.3 * L - P[o + 1]);
      }
      if (up > 0) for (let k = 0; k < N; k++) P[(k * n + i) * 3 + 1] += up;
    }
  }
  let peak = 0,
    peakAt = -1,
    dipped = 0,
    nearPk = 0;
  const nearK = (k) => Math.abs(wrapAngle((TAU * (k * dt - (O.meet ?? O.anchor))) / T)) * (T / TAU) < 3;
  const bodies =
    env.footprints || (env.body ? Array.from({ length: N }, (_, k) => footprints(env.body, k * dt, O.radii)) : null);
  if (bodies && n && O.clearance >= 0) {
    const cl = O.clearance,
      R = Math.max(ext[0], ext[2]) * 2.5 + 6,
      D = new Float64Array(N * n * 3),
      live = new Array(N);
    const hit = new Uint8Array(N);
    for (let k = 0; k < N; k++) {
      const q = k * SUB * 5;
      live[k] = bodies[k].filter(
        (B) =>
          (B.x - GF[q]) ** 2 + (B.z - GF[q + 2]) ** 2 < R * R &&
          Math.abs(B.y - GF[q + 1]) < B.H + cl + ext[1] * 2 + 0.5,
      );
      if (live[k].length)
        for (let i = 0; i < n && !hit[k]; i++) {
          const o = (k * n + i) * 3;
          for (const B of live[k])
            if (exitAlong(B, P[o], P[o + 1], P[o + 2], 1, 0, 0, cl) > 0) {
              hit[k] = 1;
              break;
            }
        }
    }
    const gapK = Math.round((O.part > 0 ? 2.5 : 4) / dt),
      runs = [];
    const first = hit.indexOf(1);
    if (first >= 0) {
      let cut = first,
        best = 0,
        run = 0;
      for (let j = 1; j <= N + first; j++) {
        if (hit[W(first + j)]) {
          if (run > best) {
            best = run;
            cut = first + j - (run >> 1);
          }
          run = 0;
        } else run++;
      }
      let a = -1,
        b = -1;
      for (let j = 0; j < N; j++) {
        if (hit[W(cut + j)]) {
          if (a < 0) a = j;
          b = j;
        } else if (a >= 0 && j - b >= gapK) {
          runs.push([cut + a, cut + b]);
          a = -1;
        }
      }
      if (a >= 0) runs.push([cut + a, cut + b]);
    }
    const need = (k, i, e) => {
      const o = (k * n + i) * 3;
      let s = 0;
      for (let pass = 0; pass < 2; pass++)
        for (const B of live[k])
          s += exitAlong(B, P[o] + e[0] * s, P[o + 1] + e[1] * s, P[o + 2] + e[2] * s, e[0], e[1], e[2], cl);
      return s;
    };
    const hold = Math.max(1, Math.round(0.4 / dt)),
      sm = Math.max(1, Math.round(0.6 / dt));
    const rise = O.rise ?? (travel ? Math.min(0.22 * speed, 0.5 * L) : 0.15);
    const ramps = (cap, e, k = 1) => {
      const lead = Math.min(10, Math.max(O.lead, (1.75 * cap) / O.haste, (1.75 * cap * Math.abs(e[1])) / rise));
      return [
        Math.max(2, Math.round((lead * Math.max(k, 1)) / dt)),
        Math.max(2, Math.round((Math.min(10, Math.max(O.refill, 1.15 * lead)) * k) / dt)),
      ];
    };
    const ease = (src, a, b, up, dn, out) => {
      out.fill(0);
      const tmp = new Float64Array(N),
        FL = new Float64Array(N);
      for (let q = a; q <= b; q++) {
        const v = src[q - a];
        if (v <= 0) continue;
        if (q > a && q < b && v < src[q - a - 1] && v < src[q - a + 1]) continue;
        for (let j = Math.max(0, q - up - hold); j <= Math.min(N - 1, q + dn + hold); j++) {
          const d = j - q,
            e =
              d < -hold
                ? 0.5 + 0.5 * Math.cos((Math.PI * (-d - hold)) / up)
                : d > hold
                  ? sstep(1, 0, (d - hold) / dn)
                  : 1;
          if (v * e > tmp[j]) tmp[j] = v * e;
        }
      }
      const edge = Math.round(1.5 / dt);
      for (let j = 0; j < N; j++) {
        let s = 0;
        for (let q = -sm; q <= sm; q++) s += tmp[clamp(j + q, 0, N - 1)];
        out[j] = (s / (2 * sm + 1)) * sstep(0, edge, j) * sstep(N - 1, N - 1 - edge, j);
      }
    };
    const push = (o, e, s) => {
      for (let c = 0; c < 3; c++) {
        const d = e[c] * s;
        D[o + c] = D[o + c] * d > 0 ? (Math.abs(d) > Math.abs(D[o + c]) ? d : D[o + c]) : D[o + c] + d;
      }
    };
    for (const [r0, r1] of runs) {
      const len = r1 - r0,
        a = Math.max(0, Math.floor((N - len) * 0.46)),
        b = a + len,
        base = r0 - a;
      const km = W((r0 + r1) >> 1),
        mid = km * SUB * 5,
        gx = GF[mid],
        gy = GF[mid + 1],
        gz = GF[mid + 2];
      const unit = (x, y, z) => {
        const l = Math.hypot(x, y, z) || 1;
        return [x / l, y / l, z / l];
      };
      if (O.part > 0) {
        const ways = [unit(0, -1, 0), unit(0, 1, 0)];
        for (let h = 0; h < 8; h++) {
          const c = Math.cos((h / 8) * TAU),
            s = Math.sin((h / 8) * TAU);
          ways.push(unit(c, -0.35, s), unit(c, -1, s), unit(c, 0.6, s));
        }
        const price = ways.map(
          (e) =>
            (e[1] > 0 ? 2.2 - O.part : 1 + 0.3 * -e[1]) +
            (travel ? 0.25 * Math.abs(e[0] * GF[mid + 3] + e[2] * GF[mid + 4]) : 0),
        );
        const got = [],
          E = new Float64Array(N),
          big = new Float64Array(N);
        for (let i = 0; i < n; i++) {
          let k1 = -1;
          for (let j = 0; j <= len; j++)
            if (hit[W(r0 + j)] && need(W(r0 + j), i, ways[0]) > 0) {
              k1 = W(r0 + j);
              break;
            }
          if (k1 < 0) continue;
          let be = null,
            bc = 1e9;
          const o = (k1 * n + i) * 3;
          ways.forEach((e, w) => {
            let m = 0;
            for (let j = 0; j <= len && m * price[w] < bc; j += 2) m = Math.max(m, need(W(r0 + j), i, e));
            let cst = m * price[w];
            if (cst >= bc) return;
            if (
              env.floor &&
              env.floor(P[o] + e[0] * m * 1.2, P[o + 2] + e[2] * m * 1.2) > P[o + 1] + e[1] * m * 1.2 - 0.3
            )
              cst += 3;
            if (cst < bc) {
              bc = cst;
              be = e;
            }
          });
          const m = new Float64Array(len + 1);
          let top = 0;
          for (let j = 0; j <= len; j++) {
            m[j] = need(W(r0 + j), i, be);
            top = Math.max(top, m[j]);
            if (m[j] > nearPk && nearK(r0 + j)) nearPk = m[j];
            if (m[j] > peak) {
              peak = m[j];
              peakAt = W(r0 + j) * dt;
            }
          }
          got.push({ i, e: be, m, top });
        }
        for (const G1 of got) {
          const f = F[G1.i];
          ease(G1.m, a, b, ...ramps(G1.top * 1.1, G1.e, f.r), E);
          for (let j = 0; j < N; j++) {
            const s = E[j] * 1.1;
            if (s <= 0) continue;
            push((W(base + j) * n + G1.i) * 3, G1.e, s);
          }
        }
        if (got.length && O.open > 0) {
          const src = new Float64Array(len + 1);
          for (const G1 of got)
            for (let j = 0; j <= len; j++) src[j] = Math.max(src[j], Math.min(O.open, G1.m[j] * O.share));
          ease(src, a, b, ...ramps(O.open, [0, 0.5, 0.86]), big);
          let who = null,
            wd = 1e9;
          const g0 = got[0],
            kk = W(r0 + g0.m.indexOf(g0.top)),
            po = (kk * n + g0.i) * 3;
          const L0 = bodies[kk];
          L0.forEach((B) => {
            const d = Math.hypot(B.x - P[po], B.y - P[po + 1], B.z - P[po + 2]);
            if (d < wd) {
              wd = d;
              who = B;
            }
          });
          const own = new Set(got.map((q) => q.i));
          for (let i = 0; i < n; i++) {
            if (own.has(i) || !who) continue;
            const f = F[i],
              q = (kk * n + i) * 3,
              x = P[q] - who.x,
              y = (P[q + 1] - who.y) * 1.5,
              z = P[q + 2] - who.z,
              d = Math.hypot(x, y, z);
            const w = sstep(4.5, 1.8, d) * f.ld;
            if (w <= 0.02) continue;
            const e = unit(x, clamp(y / (Math.hypot(x, z) || 1), -0.8, 0.35), z),
              lagK = Math.round(((f.ld - 1) * 3) / dt);
            for (let j = 0; j < N; j++) {
              const s = big[clamp(j - lagK, 0, N - 1)] * w;
              if (s <= 0) continue;
              push((W(base + j) * n + i) * 3, e, s);
            }
          }
        }
        continue;
      }
      const axes = [];
      for (let h = 0; h < 8; h++) {
        const c = Math.cos((h / 8) * Math.PI),
          s = Math.sin((h / 8) * Math.PI);
        axes.push([unit(c, -O.sink, s), unit(-c, -O.sink, -s)]);
      }
      const sample = [];
      for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 40))) sample.push(i);
      let pick = null;
      for (const E2 of axes) {
        let cost = 0,
          mx = 0;
        for (const i of sample) {
          let s1 = 0,
            s2 = 0;
          for (let j = r0; j <= r1; j += 2) {
            const k = W(j);
            s1 = Math.max(s1, need(k, i, E2[0]));
            s2 = Math.max(s2, need(k, i, E2[1]));
          }
          const s = Math.min(s1, s2),
            e = E2[s1 <= s2 ? 0 : 1],
            o = (km * n + i) * 3,
            reach = Math.max(s, 0.8);
          cost += s * s;
          mx = Math.max(mx, s);
          if (env.floor && env.floor(P[o] + e[0] * reach, P[o + 2] + e[2] * reach) > P[o + 1] + e[1] * reach - 0.3)
            cost += 3;
        }
        const e = E2[0],
          hz = Math.hypot(e[0], e[2]);
        if (travel) cost *= 1 + (0.8 * Math.abs(e[0] * GF[mid + 3] + e[2] * GF[mid + 4])) / hz;
        if (O.across) cost *= 1.6 - (0.6 * Math.abs(e[0] * O.across[0] + e[2] * O.across[2])) / hz;
        if (env.floor)
          for (const q of E2)
            if (env.floor(gx + q[0] * (mx + ext[2]), gz + q[2] * (mx + ext[2])) > gy - ext[1]) cost *= 3;
        if (!pick || cost < pick.cost) pick = { cost, E2 };
      }
      const E2 = pick.E2,
        u = E2[0],
        v = E2[1],
        ax = unit(u[0] - v[0], u[1] - v[1], u[2] - v[2]);
      const all = [new Float64Array(len + 1), new Float64Array(len + 1)],
        per = [],
        sideOf = new Int8Array(n).fill(-1),
        cx = [0, 0];
      const k0 = W(r0);
      const off = (i) => {
        const o = (k0 * n + i) * 3,
          q = k0 * SUB * 5;
        return (P[o] - GF[q]) * ax[0] + (P[o + 1] - GF[q + 1]) * ax[1] + (P[o + 2] - GF[q + 2]) * ax[2];
      };
      const most = (i, e) => {
        let m = 0;
        for (let j = 0; j <= len; j++) m = Math.max(m, need(W(r0 + j), i, e));
        return m;
      };
      for (let i = 0; i < n; i++) {
        const s1 = most(i, u);
        if (!s1) {
          per.push(null);
          continue;
        }
        const s2 = most(i, v),
          sd = s1 <= s2 ? 0 : 1,
          m = new Float64Array(len + 1);
        sideOf[i] = sd;
        cx[sd] += off(i);
        for (let j = 0; j <= len; j++) {
          m[j] = need(W(r0 + j), i, E2[sd]);
          if (m[j] > all[sd][j]) all[sd][j] = m[j];
          if (m[j] > nearPk && nearK(r0 + j)) nearPk = m[j];
          if (m[j] > peak) {
            peak = m[j];
            peakAt = W(r0 + j) * dt;
          }
        }
        per.push(m);
      }
      const n0 = sideOf.filter((q) => q === 0).length,
        n1 = sideOf.filter((q) => q === 1).length;
      const c0 = n0 ? cx[0] / n0 : 0,
        c1 = n1 ? cx[1] / n1 : 0;
      const line = n0 && n1 ? 0.5 * (c0 + c1) : n0 ? c0 - ext[0] * 0.6 : c1 + ext[0] * 0.6;
      const G = [new Float64Array(N), new Float64Array(N)],
        E = new Float64Array(N);
      for (let sd = 0; sd < 2; sd++) {
        const amp = (q) => (q > 0 ? clamp(q * O.share, O.open * 0.4, O.open) : 0),
          src = Float64Array.from(all[sd], amp),
          top = Math.max(...src);
        if (top > 0) ease(src, a, b, ...ramps(top, E2[sd]), G[sd]);
      }
      for (let i = 0; i < n; i++) {
        const f = F[i],
          sd = per[i] ? sideOf[i] : off(i) > line ? 0 : 1,
          e = E2[sd];
        if (per[i]) ease(per[i], a, b, ...ramps(Math.max(...per[i]) * 1.1, e, f.r), E);
        else E.fill(0);
        const lagK = Math.round(((f.ld - 1) * 3) / dt),
          mine = clamp(1.15 - (0.4 * Math.abs(off(i) - line)) / Math.max(ext[0], 1), 0.6, 1.15);
        for (let j = 0; j < N; j++) {
          const s = Math.max(G[sd][clamp(j - lagK, 0, N - 1)] * f.ld * mine, E[j] * 1.1);
          if (s <= 0) continue;
          const o = (W(base + j) * n + i) * 3;
          D[o] += e[0] * s;
          D[o + 1] += e[1] * s;
          D[o + 2] += e[2] * s;
        }
      }
    }
    if (env.floor && peak > 0)
      for (let i = 0; i < n; i++) {
        let cut = 1;
        for (let k = 0; k < N; k += 2) {
          const o = (k * n + i) * 3;
          if (!D[o] && !D[o + 1] && !D[o + 2]) continue;
          while (
            cut > 0 &&
            env.floor(P[o] + D[o] * cut, P[o + 2] + D[o + 2] * cut) > P[o + 1] + D[o + 1] * cut - (travel ? 0.35 : 0.2)
          )
            cut = Math.max(0, cut - 0.25);
        }
        if (cut < 1)
          for (let k = 0; k < N; k++) {
            const o = (k * n + i) * 3;
            D[o] *= cut;
            D[o + 1] *= cut;
            D[o + 2] *= cut;
          }
      }
    for (let i = 0; i < P.length; i++) {
      P[i] += D[i];
      if (i % 3 === 1) dipped = Math.max(dipped, Math.abs(D[i]));
    }
  }
  if (!travel && O.dip > 0 && bodies && n) {
    const raw = new Float64Array(N);
    for (let k = 0; k < N; k++)
      for (const B of bodies[k])
        raw[k] = Math.max(
          raw[k],
          sstep(
            O.dipReach + 1,
            O.dipReach - 1.5,
            Math.hypot(B.x - spec.center[0], B.y - spec.center[1], B.z - spec.center[2]),
          ),
        );
    const up = Math.round(3.5 / dt),
      dn = Math.round(7 / dt),
      sm = new Float64Array(N);
    for (let k = 0; k < N; k++)
      if (raw[k] > 0)
        for (let j = -up; j <= dn; j++) {
          const w = raw[k] * (j < 0 ? sstep(-up, 0, j) : sstep(dn, 0, j)),
            q = W(k + j);
          if (w > sm[q]) sm[q] = w;
        }
    for (let i = 0; i < n; i++) {
      const f = F[i],
        lagK = Math.round(((f.ld - 1) * 3) / dt),
        d = O.dip * (0.6 + 0.4 * f.r + 0.3 * clamp(S[i * 3 + 1] / Math.max(ext[1], 0.1), -1, 1));
      let m = d;
      if (env.floor) {
        const o = i * 3;
        m = clamp(P[o + 1] - env.floor(P[o], P[o + 2]) - 0.2, 0, d);
      }
      for (let k = 0; k < N; k++) P[(k * n + i) * 3 + 1] -= m * sm[W(k - lagK)];
    }
  }
  const data = new Float32Array((N + 1) * n * 12),
    yaw = new Float64Array(N),
    pit = new Float64Array(N),
    sp = new Float64Array(N),
    tmp = new Float64Array(N),
    FL = new Float64Array(N);
  const blur = (A, m) => {
    for (let r = 0; r < m; r++) {
      for (let k = 0; k < N; k++)
        tmp[k] = A[k] + 0.25 * (wrapAngle(A[W(k - 1)] - A[k]) + wrapAngle(A[W(k + 1)] - A[k]));
      A.set(tmp);
    }
  };
  const beats = TAU * Math.max(1, Math.round(T * 2));
  for (let i = 0; i < n; i++) {
    const f = F[i],
      Li = lengths[i];
    for (let k = 0; k < N; k++) {
      const ka = W(k - 2),
        kb = W(k + 2),
        a = (ka * n + i) * 3,
        b = (kb * n + i) * 3,
        s = 1 / (4 * dt),
        hx0 = HD[(k * n + i) * 2],
        hz0 = HD[(k * n + i) * 2 + 1];
      const vx = (P[b] - P[a] - (DR[kb * 3] - DR[ka * 3]) * f.r) * s,
        vy = (P[b + 1] - P[a + 1] - (travel ? 0.1 : 0.3) * (DR[kb * 3 + 1] - DR[ka * 3 + 1]) * f.r) * s,
        vz = (P[b + 2] - P[a + 2] - (DR[kb * 3 + 2] - DR[ka * 3 + 2]) * f.r) * s,
        h = Math.hypot(vx, vz);
      const off = f.yo + (travel ? 0.04 + 0.7 * O.scatter : 0.1 + 0.6 * O.scatter) * nz(f.h, k * dt),
        co = Math.cos(off),
        si = Math.sin(off),
        bias = travel ? (O.meander ? 0.15 : O.weave ? 0.3 : 0.5) * speed : 1.3 * L,
        wl = travel ? 1 : 0.6;
      yaw[k] =
        Math.atan2(wl * vz + (si * hx0 + co * hz0) * bias, wl * vx + (co * hx0 - si * hz0) * bias) +
        (travel ? O.slip * off : 0);
      pit[k] =
        O.slant > 1
          ? O.tilt * Math.tanh((f.po + O.lean * Math.atan2(vy, Math.max(h, 1.2 * Li))) / O.tilt)
          : clamp(f.po + O.lean * Math.atan2(vy, Math.max(h, 1.2 * Li)), -O.tilt, O.tilt);
      sp[k] = Math.hypot(h, vy);
    }
    blur(yaw, 8);
    blur(pit, 4);
    if (O.roll > 0) {
      f.ro = (rng() - 0.5) * O.roll;
      FL.fill(0);
      for (let e = Math.round((rng() * 7 * T) / 36); e > 0; e--) {
        const k0 = Math.floor(rng() * N),
          d = Math.round(rng.range(0.9, 1.6) / dt),
          am = (rng() < 0.5 ? -1 : 1) * O.roll * rng.range(0.8, 1.6);
        for (let j = 0; j < d; j++) FL[W(k0 + j)] += am * Math.sin((Math.PI * j) / d) ** 2;
      }
    }
    for (let k = 0; k < N; k++) {
      const o = (k * n + i) * 12,
        q = (k * n + i) * 3,
        cy = Math.cos(yaw[k]),
        sy = Math.sin(yaw[k]),
        cp = Math.cos(pit[k]),
        sn = Math.sin(pit[k]),
        ac = (sp[W(k + 3)] - sp[W(k - 3)]) / (6 * dt);
      data[o] = P[q];
      data[o + 1] = P[q + 1];
      data[o + 2] = P[q + 2];
      data[o + 3] = cp * cy;
      data[o + 4] = sn;
      data[o + 5] = cp * sy;
      data[o + 6] = -sn * cy;
      data[o + 7] = cp;
      data[o + 8] = -sn * sy;
      data[o + 9] = seeds[i] * TAU + (beats * k) / N;
      data[o + 10] = 0.55 + 0.3 * clamp(ac / Li, 0, 1);
      if (O.roll > 0) {
        const ro = FL[k] + f.ro,
          cr = Math.cos(ro),
          sr = Math.sin(ro);
        data[o + 6] = -sn * cy * cr - sy * sr;
        data[o + 7] = cp * cr;
        data[o + 8] = -sn * sy * cr + cy * sr;
      }
      data[o + 11] = travel ? sp[k] : Math.max(sp[k], O.idle * Li);
    }
  }
  data.set(data.subarray(0, n * 12), N * n * 12);
  if (n) for (let i = 0; i < n; i++) data[(N * n + i) * 12 + 9] += beats;
  const r = makeSchool({
    count: n,
    lengths,
    seeds,
    duration: T,
    hz: N / T,
    frames: N + 1,
    stride: 12,
    data,
    loop: true,
    seam: 0,
    mismatch: 0,
  });
  r.shift = peak;
  r.shiftAt = peakAt;
  r.shiftNear = nearPk;
  r.dip = dipped;
  return r;
}
