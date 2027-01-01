import { planLocomotion, makePlanner, summarize, tableAt } from './locomotion.js';
import { makeFeasible } from './feasible.js';
import { G, clamp, lerp, smooth } from './util.js';

const clock = () => (globalThis.performance ? performance.now() : Date.now());
const dist2 = (A, i, j) => Math.hypot(A[3 * i] - A[3 * j], A[3 * i + 2] - A[3 * j + 2]);
const median = (a) => {
  if (!a.length) return 0;
  const s = a.slice().sort((p, q) => p - q);
  return s[s.length >> 1];
};

function blur(A, r) {
  r = Math.round(r);
  const n = A.length;
  if (r < 1 || n < 3) return A;
  const T = new Float64Array(n),
    at = (i) => A[i < 0 ? 0 : i >= n ? n - 1 : i];
  for (let p = 0; p < 3; p++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += at(i);
    for (let i = 0; i < n; i++) {
      T[i] = s / (2 * r + 1);
      s += at(i + r + 1) - at(i - r);
    }
    A.set(T);
  }
  return A;
}

export function findStances(planted, n = planted.length) {
  const out = [];
  let s = -1;
  for (let i = 0; i <= n; i++) {
    const on = i < n && planted[i] > 0.5;
    if (on && s < 0) s = i;
    else if (!on && s >= 0) {
      out.push([s, i - 1]);
      s = -1;
    }
  }
  return out;
}

function nominalGait(speed, L) {
  const fr = (speed * speed) / (G * L);
  return { stride: 2.3 * Math.pow(Math.max(fr, 0.01), 0.3) * L, duty: clamp(0.8 - 0.5 * Math.sqrt(fr), 0.3, 0.75) };
}

export function readTake(doc, ground) {
  const flat = (a) => (a.length && typeof a[0] !== 'number' ? Float64Array.from(a.flat()) : Float64Array.from(a));
  const com = flat(doc.com),
    n = doc.n || com.length / 3,
    hz = doc.hz || 60,
    t0 = doc.t0 || 0;
  const feet = doc.feet.map((f, l) => {
    const pos = flat(f.pos);
    let planted;
    if (f.planted) planted = Uint8Array.from(f.planted, (v) => (v > 0.5 ? 1 : 0));
    else if (f.contacts) {
      planted = new Uint8Array(n);
      for (const [a, b] of f.contacts)
        for (let i = 0; i < n; i++) {
          const t = t0 + i / hz;
          if (t >= a - 1e-9 && t <= b + 1e-9) planted[i] = 1;
        }
    } else planted = detectContacts(pos, hz, ground, doc.authoredSink || 0, doc.legs?.[l]?.length);
    return { ...f, pos, planted };
  });
  return { ...doc, com, n, hz, t0, feet, ground: ground || doc.ground };
}

export function detectContacts(pos, hz, ground, authoredSink = 0, L = 0.35) {
  const n = pos.length / 3,
    out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1),
      b = Math.min(n - 1, i + 1),
      v = b > a ? (Math.hypot(dist2(pos, a, b), pos[3 * b + 1] - pos[3 * a + 1]) * hz) / (b - a) : 0;
    const top = ground ? (ground.height ? ground.height(pos[3 * i], pos[3 * i + 2]) : 0) : 0;
    out[i] = v < 0.4 * L && pos[3 * i + 1] < top - authoredSink + 0.08 * L ? 1 : 0;
  }
  for (const [a, b] of findStances(out)) if (b - a < 0.04 * hz) out.fill(0, a, b + 1);
  return out;
}

export const GENTLE_TAKE = {
  weights: { sink: 1, swing: 0.5, body: 0.6, feasible: 1 },
  swingShape: 0.1,
  swingScale: [0.85, 1.35],
  maxDrop: 0.025,
  maxShift: 0.03,
  enter: 0.8,
  minLoad: 0.6,
  bedding: 2.2,
};

export function solveTake(o) {
  const started = clock();
  const { ground } = o;
  if (!ground) throw new Error('solveTake: ground is required');
  if (!o.com?.length || !o.feet?.length) throw new Error('solveTake: com and feet are required');
  if (typeof o.com[0] !== 'number' || o.feet.some((f) => !f.planted || typeof f.pos[0] !== 'number'))
    o = readTake(o, ground);
  const mass = o.mass ?? 5.5,
    hz = o.hz || 60,
    t0 = o.t0 || 0,
    dt = 1 / hz;
  const com0 = Float64Array.from(o.com),
    n = o.n || com0.length / 3,
    T1 = t0 + (n - 1) * dt;
  const W = {
    sink: 1,
    swing: 1,
    body: 1,
    feasible: 1,
    ...(typeof o.weights === 'number'
      ? { sink: o.weights, swing: o.weights, body: o.weights, feasible: o.weights }
      : o.weights),
  };
  for (const k in W) W[k] = clamp(+W[k] || 0, 0, 1);
  const retime = clamp(o.retime || 0, 0, 1);
  const src = o.feet.map((f, l) => {
    if (f.pos.length < 3 * n) throw new Error(`solveTake: foot ${l} has fewer than n=${n} samples`);
    return {
      pos: Float64Array.from(f.pos),
      planted: f.planted
        ? Uint8Array.from(f.planted, (v) => (v > 0.5 ? 1 : 0))
        : detectContacts(f.pos, hz, ground, o.authoredSink || 0),
      heading: f.heading,
    };
  });
  const T = (i) => t0 + i * dt,
    I = (t) => clamp(Math.round((t - t0) * hz), 0, n - 1);
  const topAt = (x, z) => (ground.height ? ground.height(x, z) : ground.sample(x, z, {}).h0);
  const keep = o.keep || [],
    free = new Float64Array(n).fill(1),
    kept = new Uint8Array(n);
  for (const w of keep) {
    const fade = Math.max(w.fade ?? 0.25, 0);
    for (let i = 0; i < n; i++) {
      const t = T(i),
        d = Math.max(w.t0 - t, t - w.t1, 0);
      const f = t >= w.t0 && t <= w.t1 ? 0 : fade > 0 ? smooth(0, fade, d) : 1;
      if (f === 0) kept[i] = 1;
      free[i] = Math.min(free[i], f);
    }
  }
  const touches = (a, b) => keep.some((w) => T(a) <= w.t1 && T(b) >= w.t0);
  const head = new Float64Array(n).fill(NaN);
  {
    const r = Math.max(1, Math.round(0.15 * hz));
    let last = NaN;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - r),
        b = Math.min(n - 1, i + r);
      if (dist2(com0, a, b) / Math.max(dt, (b - a) * dt) > 0.08)
        last = Math.atan2(com0[3 * b + 2] - com0[3 * a + 2], com0[3 * b] - com0[3 * a]);
      head[i] = last;
    }
    const f0 = head.find((v) => v === v) ?? 0;
    for (let i = 0; i < n; i++) if (head[i] !== head[i]) head[i] = f0;
  }
  const headOf = (l, i) => {
    const h = src[l].heading;
    return typeof h === 'number' ? h : h ? h[i] : head[i];
  };
  const comSpeed = (a, b) => {
    a = clamp(a, 0, n - 1);
    b = clamp(b, 0, n - 1);
    return b > a ? dist2(com0, a, b) / ((b - a) * dt) : 0;
  };
  const legs = src.map((f, l) => {
    const g = { ...(o.legs?.[l] || {}) },
      P = f.pos;
    if (!g.hip || !g.length) {
      const xs = [],
        zs = [],
        ys = [];
      for (let i = 0; i < n; i += Math.max(1, (n / 200) | 0))
        if (f.planted[i]) {
          const c = Math.cos(head[i]),
            s = Math.sin(head[i]),
            dx = P[3 * i] - com0[3 * i],
            dz = P[3 * i + 2] - com0[3 * i + 2];
          xs.push(dx * c + dz * s);
          zs.push(-dx * s + dz * c);
          ys.push(com0[3 * i + 1] - P[3 * i + 1]);
        }
      g.hip ||= [median(xs), 0, median(zs)];
      g.length ||= ys.length ? clamp(1.25 * median(ys), 0.1, 3) : 0.35;
    }
    g.name ??= o.feet[l].name ?? 'leg' + l;
    return g;
  });
  const planner = makePlanner({ ground, mass, legs }),
    L = planner.L;
  const maxDrop = o.maxDrop ?? 0.25 * L,
    maxShift = o.maxShift ?? 0.1 * L;
  const runs = src.map((f) => findStances(f.planted, n));
  let authoredSink = o.authoredSink;
  if (authoredSink === undefined) {
    const d = [];
    runs.forEach((R, l) =>
      R.forEach(([a, b]) => {
        if (touches(a, b)) return;
        const m = 3 * ((a + b) >> 1),
          P = src[l].pos;
        d.push(topAt(P[m], P[m + 2]) - P[m + 1]);
      }),
    );
    authoredSink = Math.max(0, median(d));
  }
  const cache = new Map();
  const gaitAt = (x, z, v, stride, duty) => {
    const key = [Math.round(x * 10), Math.round(z * 10), Math.round(stride * 20), Math.round(duty * 20)].join();
    let g = cache.get(key);
    if (!g)
      cache.set(
        key,
        (g = planner.gait({
          x,
          z,
          speed: v,
          stride,
          duty,
          nominalSink: authoredSink,
          fixedSpeed: true,
          dutyMax: 0.12,
        })),
      );
    return g;
  };
  const outRuns = runs.map((R) => R.map((r) => r.slice()));
  if (retime > 0)
    runs.forEach((R, l) => {
      const P = src[l].pos;
      R.forEach(([a, b], k) => {
        const nx = R[k + 1],
          pv = R[k - 1],
          cyc = nx ? nx[0] - a : pv ? a - pv[0] : 0;
        if (!cyc || (b - a) * dt > 1.2 || touches(pv ? pv[1] : a, nx ? nx[0] : b)) return;
        const stride = nx ? dist2(P, b, nx[0]) : dist2(P, pv[1], a),
          v = comSpeed(a, a + cyc);
        if (stride < 0.4 * L || v < 0.1) return;
        const duty = clamp((b - a + 1) / cyc, 0.2, 0.8),
          g = gaitAt(P[3 * b], P[3 * b + 2], v, stride, duty);
        const ext = Math.round(0.5 * retime * Math.max(0, g.duty - duty) * cyc);
        if (pv) outRuns[l][k][0] = a - Math.min(ext, Math.floor(0.12 * (a - pv[1])));
        if (nx) outRuns[l][k][1] = b + Math.min(ext, Math.floor(0.12 * (nx[0] - b)));
      });
    });
  const base = src.map((f, l) => {
    const P = Float64Array.from(f.pos);
    if (!(retime > 0)) return { pos: P, planted: f.planted.slice() };
    const on = new Uint8Array(n),
      R = runs[l],
      Q = outRuns[l];
    Q.forEach(([a, b], k) => {
      on.fill(1, a, b + 1);
      for (let i = a; i < R[k][0]; i++) P.copyWithin(3 * i, 3 * R[k][0], 3 * R[k][0] + 3);
      for (let i = R[k][1] + 1; i <= b; i++) P.copyWithin(3 * i, 3 * R[k][1], 3 * R[k][1] + 3);
      if (k && (a !== R[k][0] || Q[k - 1][1] !== R[k - 1][1])) {
        const s0 = Q[k - 1][1],
          r0 = R[k - 1][1],
          r1 = R[k][0];
        for (let i = s0 + 1; i < a; i++) {
          const u = r0 + ((i - s0) / (a - s0)) * (r1 - r0),
            j = Math.floor(u);
          for (let c = 0; c < 3; c++) P[3 * i + c] = lerp(f.pos[3 * j + c], f.pos[3 * j + 3 + c], u - j);
        }
      }
    });
    return { pos: P, planted: on };
  });
  const list = [],
    maxGap = o.maxGap ?? 1.6;
  let longFlight = false;
  for (let i = 0, c = 0; i < n; i++) {
    c = base.some((f) => f.planted[i]) ? 0 : c + 1;
    if (c * dt > 0.45) {
      longFlight = true;
      break;
    }
  }
  outRuns.forEach((R, l) =>
    R.forEach(([a, b], k) => {
      const P = base[l].pos,
        m = 3 * ((a + b) >> 1),
        x = P[m],
        z = P[m + 2];
      if (kept[a] && kept[b] && kept[(a + b) >> 1]) return;
      const nx = R[k + 1],
        gap = nx ? (nx[0] - b) * dt : 0;
      const sliding = dist2(P, a, b) > (o.maxSlide ?? 0.2 * L);
      list.push({
        leg: l,
        i0: a,
        i1: b,
        k,
        x,
        z,
        heading: headOf(l, a),
        sliding,
        t0: a === 0 ? t0 - 1 : T(a),
        t1: b === n - 1 ? T1 + 1 : T(b) + 0.25 * dt,
        noSwing: !nx || gap > maxGap || touches(b, nx[0]),
        nextK: nx ? k + 1 : -1,
      });
      const F = o.feet[l].load;
      if (F && F.length >= n) {
        let any = 0;
        for (let i = a; i <= b; i++) any = Math.max(any, +F[i] || 0);
        if (any > 0)
          list[list.length - 1].load = (t) => Math.max(0.05 * any, +F[clamp(Math.round((t - t0) * hz), a, b)] || 0);
      }
    }),
  );
  {
    const has = new Set(list.map((q) => q.leg + ':' + q.k));
    for (const q of list) if (!has.has(q.leg + ':' + q.nextK)) q.noSwing = true;
  }
  const phz = o.solveHz || 120;
  const plan = planLocomotion({
    ground,
    mass,
    legs,
    stances: list,
    t0,
    t1: T1 + dt,
    hz: phz,
    nominalSink: authoredSink,
    minLoad: o.minLoad ?? 0.3,
    flightBoost: o.flightBoost ?? !longFlight,
    bedding: o.bedding,
    effortSpan: o.effortSpan ?? 1.5,
    surprise: o.surprise,
    weight: o.loadScale,
    maxSink: o.maxSink ?? 0.45 * L,
    mutate: !!o.mutate,
  });
  const feet = base.map((f, l) => {
    const P = f.pos,
      Y = new Float64Array(n),
      Q = plan.byLeg[l];
    for (let i = 0; i < n; i++) Y[i] = P[3 * i + 1];
    for (const q of Q) {
      const a = q.i0,
        b = q.i1,
        len = b - a + 1,
        z = new Float64Array(len);
      const early = o.enter && q.breakT === null ? clamp(o.enter, 0, 1) * q.sink : 0;
      for (let j = 0; j < len; j++) z[j] = Math.max(plan.sinkAt(q, T(a + j)), early, j ? z[j - 1] : 0);
      if (len > 6) {
        const e0 = z[0],
          e1 = z[len - 1];
        blur(z, 0.012 * hz);
        for (let j = 0; j < len; j++) {
          const e = Math.max(2, Math.round(0.05 * hz));
          z[j] = lerp(lerp(e0, z[j], Math.min(1, j / e)), e1, smooth(len - 1 - e, len - 1, j));
        }
      }
      for (let j = 0; j < len; j++) {
        const i = a + j,
          top = q.h0;
        Y[i] += W.sink * (top - z[j] - P[3 * i + 1]);
      }
    }
    const off = (i) => Y[i] - P[3 * i + 1],
      tail = Math.max(1, Math.round(0.2 * hz));
    const ease = (from, s, lim) => {
      const d = off(from);
      for (let j = 1; j <= Math.min(tail, lim); j++) Y[from + s * j] += d * (1 - smooth(0, Math.min(tail, lim + 1), j));
    };
    for (let k = 0; k < Q.length; k++) {
      const q = Q[k],
        a = q.i0;
      if (k === 0 && a > 0) ease(a, -1, a);
      const nx = Q[k + 1];
      if (!nx) {
        if (q.i1 < n - 1) ease(q.i1, 1, n - 1 - q.i1);
        continue;
      }
      const s0 = q.i1,
        s1 = nx.i0,
        d0 = off(s0),
        d1 = off(s1),
        D = s1 - s0;
      const sw = q.next;
      if (!sw) {
        const lim = Math.min(tail, (D - 1) >> 1);
        if (lim > 0) {
          ease(s0, 1, lim);
          ease(s1, -1, lim);
        }
        continue;
      }
      const chord = (u) => lerp(P[3 * s0 + 1], P[3 * s1 + 1], u);
      let peak = 0,
        pmax = 0;
      for (let i = s0 + 1; i < s1; i++) {
        const u = (i - s0) / D;
        peak = Math.max(peak, P[3 * i + 1] - chord(u));
        pmax = Math.max(pmax, tableAt(sw.lift, u));
      }
      const cmid = 0.5 * (Y[s0] + Y[s1]),
        want = Math.max(0, Math.max(sw.apex, Math.max(Y[s0], Y[s1])) - cmid);
      const amt = W.swing * smooth(0.1, 0.4, sw.dist / L),
        shape = (o.swingShape ?? 0.4) * amt;
      const scale =
        peak > 1e-3 ? lerp(1, clamp(want / peak, o.swingScale?.[0] ?? 0.3, o.swingScale?.[1] ?? 4), amt) : 1;
      sw.authoredRise = peak;
      sw.adaptedRise = 0;
      for (let i = s0 + 1; i < s1; i++) {
        const u = (i - s0) / D,
          h = P[3 * i + 1] - chord(u);
        const own = h > 0 ? h * scale : h,
          planned = want * (pmax > 1e-4 ? Math.max(0, tableAt(sw.lift, u)) / pmax : 0);
        const lift = peak > 1e-3 ? lerp(own, planned, shape) : lerp(own, planned, amt);
        Y[i] =
          amt === 0
            ? d0 || d1
              ? P[3 * i + 1] + lerp(d0, d1, smooth(0, 1, u))
              : P[3 * i + 1]
            : chord(u) + lerp(d0, d1, smooth(0, 1, u)) + lift;
        sw.adaptedRise = Math.max(sw.adaptedRise, Y[i] - Y[s0]);
      }
    }
    const out = Float64Array.from(P);
    for (let i = 0; i < n; i++)
      if (free[i] > 0 && Y[i] !== P[3 * i + 1]) out[3 * i + 1] = P[3 * i + 1] + free[i] * (Y[i] - P[3 * i + 1]);
    return out;
  });
  const B = {
    dy: new Float64Array(n),
    pitch: new Float64Array(n),
    roll: new Float64Array(n),
    lean: new Float64Array(n),
    lurch: new Float64Array(n),
    effort: new Float64Array(n),
  };
  const lim = (v, m) => (m > 0 ? m * Math.tanh(v / m) : 0),
    tmp = {};
  for (let i = 0; i < n; i++) {
    plan.body(T(i), tmp);
    for (const k in B) B[k][i] = tmp[k];
  }
  blur(B.dy, 0.02 * hz);
  blur(B.pitch, 0.02 * hz);
  const angLim = 0.8 * Math.atan2(maxDrop, L);
  const com = Float64Array.from(com0),
    any = plan.stances.length > 0;
  for (let i = 0; i < n; i++) {
    const w = any ? W.body * free[i] : 0;
    B.dy[i] = w * (B.dy[i] < 0 ? lim(B.dy[i], maxDrop) : lim(B.dy[i], 0.5 * maxDrop));
    for (const k of ['pitch', 'roll']) B[k][i] = w * lim(B[k][i], angLim);
    B.lean[i] *= w;
    B.lurch[i] *= w;
    B.effort[i] *= any ? free[i] : 0;
    if (B.dy[i]) com[3 * i + 1] += B.dy[i];
  }
  const support = new Uint8Array(n),
    support0 = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    for (let l = 0; l < src.length; l++) {
      support[i] += base[l].planted[i];
      support0[i] += src[l].planted[i];
    }
    if (o.support?.[i]) {
      support[i] ||= 1;
      support0[i] ||= 1;
    }
  }
  const mus = plan.stances.map((q) => q.mu);
  const mu = o.mu ?? (mus.length ? clamp(median(mus), 0.2, 1.2) : 0.7),
    fo = { hz, mass, mu, maxForce: o.maxForce ?? 6 };
  let r0 = 0,
    r1 = 0,
    cnt = 0,
    p0 = 0,
    p1 = 0,
    sh = 0;
  for (let i = 0; i < n;) {
    if (kept[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < n && !kept[j]) j++;
    const m = j - i;
    if (m > 4) {
      const bef = makeFeasible({
        ...fo,
        t0: T(i),
        n: m,
        com: com0.subarray(3 * i, 3 * j),
        support: support0.subarray(i, j),
        maxShift: 0,
      }).stats;
      const F = makeFeasible({
        ...fo,
        t0: T(i),
        n: m,
        com: com.subarray(3 * i, 3 * j),
        support: support.subarray(i, j),
        maxShift: W.feasible > 0 ? maxShift : 0,
      });
      let aft = F.stats;
      if (W.feasible > 0) {
        for (let k = 0; k < m; k++) {
          const w = W.feasible * free[i + k];
          let e = 0;
          for (let c = 0; c < 3; c++) {
            const d = w * F.shift[3 * k + c];
            if (d) com[3 * (i + k) + c] += d;
            e += d * d;
          }
          sh = Math.max(sh, Math.sqrt(e));
        }
        aft = makeFeasible({
          ...fo,
          t0: T(i),
          n: m,
          com: com.subarray(3 * i, 3 * j),
          support: support.subarray(i, j),
          maxShift: 0,
        }).stats;
      }
      r0 += bef.residualBefore * (m - 2);
      r1 += aft.residualBefore * (m - 2);
      cnt += m - 2;
      p0 = Math.max(p0, bef.peakBefore);
      p1 = Math.max(p1, aft.peakBefore);
    }
    i = j;
  }
  const load = planner.legs.map(() => new Float32Array(n)),
    stances = [],
    events = [];
  const ev = (type, q, i, extra, F) => {
    const P = feet[q.li];
    events.push({
      type,
      t: T(i),
      i,
      leg: q.leg.name,
      li: q.li,
      pos: [P[3 * i], P[3 * i + 1], P[3 * i + 2]],
      load: F ?? q.peak,
      depth: Math.max(0, q.h0 - P[3 * i + 1]),
      material: q.material,
      ...extra,
    });
  };
  for (const q of plan.stances) {
    for (let i = q.i0; i <= q.i1; i++) load[q.li][i] = plan.loadOf(q, T(i));
    stances.push({
      leg: q.leg.name,
      li: q.li,
      t0: T(q.i0),
      t1: T(q.i1),
      i0: q.i0,
      i1: q.i1,
      x: q.x,
      y: q.y,
      z: q.z,
      top: q.h0,
      heading: q.heading,
      radius: q.leg.r,
      material: q.material,
      depth: q.sink,
      prior: q.prior,
      load: q.peak,
      meanLoad: q.mean,
      work: q.work,
      mu: q.mu,
      breakT: q.breakT,
      sliding: q.sliding,
      effort: q.effort,
      stride: q.next ? q.next.dist : null,
      stepHeight: q.next ? q.next.adaptedRise : null,
    });
    if (q.i0 > 0) ev('touchdown', q, q.i0, { depth: q.sink });
    if (q.i1 < n - 1) ev('liftoff', q, q.i1, {});
    if (q.next) q.next.rise = q.next.adaptedRise;
  }
  for (const e of plan.events) {
    const i = I(e.t),
      q = plan.byLeg[e.li].find((s) => s.i0 <= i && s.i1 + 2 >= i) || plan.byLeg[e.li][0];
    if (!q || kept[i]) continue;
    ev(
      e.type,
      q,
      i,
      e.type === 'break' ? { depth: q.sink, pressure: e.pressure, pos: e.pos.slice() } : { drop: e.drop },
      e.type === 'break' ? q.breakLoad : undefined,
    );
  }
  events.sort((a, b) => a.t - b.t);
  let drop = 0;
  for (const v of B.dy) drop = Math.max(drop, -v);
  const stats = {
    residualBefore: cnt ? r0 / cnt : 0,
    residualAfter: cnt ? r1 / cnt : 0,
    peakBefore: p0,
    peakAfter: p1,
    maxShift: sh,
    maxDrop: drop,
    mu,
    authoredSink,
    stances: stances.length,
    breaks: events.filter((e) => e.type === 'break').length,
    gait: summarize(plan, undefined, null, true),
    ms: clock() - started,
  };
  const planted = base.map((f) => f.planted);
  const at = (t) => {
    const f = clamp((t - t0) * hz, 0, Math.max(0, n - 1)),
      i = Math.max(0, Math.min(n - 2, Math.floor(f))),
      j = Math.min(n - 1, i + 1),
      u = j > i ? f - i : 0;
    const p3 = (A) => [
        lerp(A[3 * i], A[3 * j], u),
        lerp(A[3 * i + 1], A[3 * j + 1], u),
        lerp(A[3 * i + 2], A[3 * j + 2], u),
      ],
      body = {};
    for (const k in B) body[k] = lerp(B[k][i], B[k][j], u);
    return {
      t,
      com: p3(com),
      feet: feet.map(p3),
      planted: planted.map((A) => A[Math.round(f)]),
      load: load.map((A) => lerp(A[i], A[j], u)),
      ...body,
    };
  };
  return { com, feet, planted, load, events, stances, stats, at, body: B, support, t0, hz, n, plan };
}

export function suggestGait({
  ground,
  legs,
  mass = 5.5,
  path,
  speed,
  stride,
  duty,
  nominalSink = 0,
  every = 0.5,
  fixedSpeed = false,
}) {
  const P = makePlanner({ ground, mass, legs }),
    L = P.L,
    timed = path[0].length > 2;
  const pts = path.map((p) => (timed ? { t: p[0], x: p[1], z: p[2], s: 0 } : { t: 0, x: p[0], z: p[1], s: 0 }));
  pts.forEach((p, i) => {
    if (i) {
      const d = Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      p.s = pts[i - 1].s + d;
    }
  });
  const moving = [];
  for (let i = 1; i < pts.length; i++) {
    const v = (pts[i].s - pts[i - 1].s) / Math.max(1e-6, pts[i].t - pts[i - 1].t);
    if (timed && v > 0.05) moving.push(v);
  }
  const v0 = speed ?? (median(moving) || Math.sqrt(0.08 * G * L));
  const total = pts[pts.length - 1].s,
    rows = [];
  let k = 1,
    t = 0;
  for (let s = 0; s <= total + 1e-9; s += every) {
    while (k < pts.length - 1 && pts[k].s < s) k++;
    const a = pts[k - 1] || pts[0],
      b = pts[k] || a,
      seg = b.s - a.s,
      u = seg > 0 ? clamp((s - a.s) / seg, 0, 1) : 0;
    const x = lerp(a.x, b.x, u),
      z = lerp(a.z, b.z, u),
      own = timed && b.t > a.t ? seg / (b.t - a.t) : 0,
      v = speed ?? (own > 0.05 ? own : v0);
    const N0 = nominalGait(v, L),
      g = P.gait({ x, z, speed: v, stride: stride ?? N0.stride, duty: duty ?? N0.duty, nominalSink, fixedSpeed });
    rows.push({
      t: timed ? lerp(a.t, b.t, u) : t,
      s,
      x,
      z,
      material: g.material,
      sink: g.sink,
      stride: g.stride,
      period: g.period,
      cadence: g.cadence,
      duty: g.duty,
      dwell: g.dwell,
      swing: g.swingTime,
      stepHeight: g.stepHeight,
      clearance: g.stepHeight - g.sink,
      speed: g.speed,
      effort: g.effort,
      wade: g.wade > 0.5,
      work: g.work,
    });
    t += every / g.speed;
  }
  return rows;
}
