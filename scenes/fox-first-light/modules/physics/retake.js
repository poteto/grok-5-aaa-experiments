import { solveTake, GENTLE_TAKE } from '../../physics/take.js';
import { add, sub, scale, len, norm, qFromTo } from '../../engine/math.js';
import { LEGS } from '../../engine/rig.js';

export { LEGS };
export const T0 = -0.5,
  HZ = 60;

const xp = (M, b, [x, y, z]) => {
  const o = b * 16;
  return [
    M[o] * x + M[o + 4] * y + M[o + 8] * z + M[o + 12],
    M[o + 1] * x + M[o + 5] * y + M[o + 9] * z + M[o + 13],
    M[o + 2] * x + M[o + 6] * y + M[o + 10] * z + M[o + 14],
  ];
};

export function tailBones(skel) {
  return skel.names.map((n, i) => (/^tail\d+$/.test(n) ? i : -1)).filter((i) => i >= 0);
}

function riders(M, spec) {
  const S = M.skel,
    X = M.matrices(T0),
    out = [];
  for (const c of spec)
    for (const p of [c.a, c.b]) {
      let b = S.index[c.bones[0]],
        d = Infinity;
      const cand = c.bones.map((n) => S.index[n]).filter((v) => v !== undefined);
      for (const q of cand) {
        const h = xp(X, q, S.bones[q].head),
          e = Math.hypot(h[0] - p[0], h[1] - p[1], h[2] - p[2]);
        if (e < d) {
          d = e;
          b = q;
        }
      }
      b ??= 0;
      const o = 16 * b,
        x = p[0] - X[o + 12],
        y = p[1] - X[o + 13],
        z = p[2] - X[o + 14];
      out.push([
        b,
        [
          X[o] * x + X[o + 1] * y + X[o + 2] * z,
          X[o + 4] * x + X[o + 5] * y + X[o + 6] * z,
          X[o + 8] * x + X[o + 9] * y + X[o + 10] * z,
        ],
      ]);
    }
  return out;
}

export function sampleTake(M, duration, caps) {
  const S = M.skel,
    n = Math.round((duration + 1) * HZ) + 1,
    C = M.controls,
    own = M.targets;
  const com = new Float64Array(3 * n),
    head = new Float64Array(n),
    pitch = new Float64Array(n),
    roll = new Float64Array(n);
  const feet = LEGS.map((name) => ({
    name,
    pos: new Float64Array(3 * n),
    planted: new Uint8Array(n),
    heading: new Float64Array(n),
  }));
  if (typeof M.loads === 'function') for (const f of feet) f.load = new Float32Array(n);
  else if (M.source === 'custom' && own && own(0)?.legs?.FL?.loadN !== undefined)
    for (const f of feet) f.load = new Float32Array(n);
  const tb = tailBones(S),
    tail = new Float64Array(n * (tb.length + 1) * 3);
  const evs = LEGS.map((l) => M.contactEvents.filter((e) => e.kind === 'paw' && e.leg === l));
  const spec = caps(T0),
    rides = riders(M, spec),
    K = spec.length,
    cap = new Float32Array(n * K * 6),
    mat = new Float32Array(S.bones.length * 16);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const t = T0 + i / HZ,
      e = M.evaluate(t),
      X = M.matrices(t, mat);
    com.set(e.com, 3 * i);
    const c = C ? C(t) : null,
      g = !c && M.source === 'custom' ? own(t) : null;
    let h = c?.heading ?? Math.atan2(e.fwd[2], e.fwd[0]);
    if (i) h = prev + Math.atan2(Math.sin(h - prev), Math.cos(h - prev));
    head[i] = prev = h;
    if (c) {
      pitch[i] = c.pitch || 0;
      roll[i] = c.roll || 0;
    }
    feet.forEach((f, l) => {
      const G = S.legs[f.name];
      f.pos.set(xp(X, G.chain[G.chain.length - 1], G.sole), 3 * i);
      const k = c?.legs?.[f.name];
      f.planted[i] = k
        ? k.planted > 0.5
          ? 1
          : 0
        : g
          ? g.legs[f.name].planted > 0.5
            ? 1
            : 0
          : evs[l].some((v) => t >= v.t0 - 1e-6 && t < v.t1)
            ? 1
            : 0;
      f.heading[i] = k?.heading ?? h;
      if (f.load)
        f.load[i] = Math.max(
          0,
          (typeof M.loads === 'function' ? M.loads(t, l) : (g || own(t)).legs[f.name].loadN) || 0,
        );
    });
    const o = i * (tb.length + 1) * 3;
    tail.set(xp(X, tb[0], S.bones[tb[0]].head), o);
    tb.forEach((b, k) => tail.set(xp(X, b, S.bones[b].tail), o + 3 * k + 3));
    for (let k = 0; k < 2 * K; k++) {
      const [b, p] = rides[k];
      cap.set(xp(X, b, p), (i * 2 * K + k) * 3);
    }
  }
  for (const f of feet)
    for (let i = 1; i < n - 3; i++)
      if (!f.planted[i] && f.planted[i - 1])
        for (let j = 1; j < 3; j++)
          if (f.planted[i + j]) {
            if (Math.hypot(f.pos[3 * i - 3] - f.pos[3 * (i + j)], f.pos[3 * i - 1] - f.pos[3 * (i + j) + 2]) < 0.02)
              for (let q = 0; q < j; q++) f.planted[i + q] = 1;
            break;
          }
  return { n, hz: HZ, t0: T0, com, head, pitch, roll, feet, tail, tb, cap, spec };
}

export function stagedDepth(take, top, win) {
  const d = [];
  for (const f of take.feet)
    for (let i = 0; i < take.n; i += 3)
      if (f.planted[i] && !win.held(T0 + i / HZ)) d.push(top(f.pos[3 * i], f.pos[3 * i + 2]) - f.pos[3 * i + 1]);
  d.sort((a, b) => a - b);
  return d.length ? Math.max(0, d[d.length >> 1]) : null;
}

export function legSpecs(S) {
  const M = S.marks.com;
  return LEGS.map((l) => {
    const g = S.legs[l],
      j = g.fore ? g.joints.shoulder : g.joints.hip;
    return {
      name: l,
      hip: [j[0] - M[0], j[1] - M[1], j[2]],
      length: 0.35,
      area: g.fore ? 0.0026 : 0.0022,
      share: g.fore ? 1.1 : 0.9,
      aspect: 1.25,
    };
  });
}

export function readStances(take, S, ground, win, depth, mass) {
  const R = solveTake({
    ...GENTLE_TAKE,
    weights: { sink: 0.6, swing: 0, body: 0, feasible: 0 },
    mass,
    legs: legSpecs(S),
    ground,
    t0: T0,
    hz: HZ,
    n: take.n,
    com: take.com,
    feet: take.feet,
    authoredSink: depth,
    maxSink: depth + 0.035,
    keep: win.keep,
  });
  for (const s of R.stances) {
    const P = take.feet[s.li].pos;
    let y = Infinity;
    for (let i = s.i0; i <= s.i1; i++) y = Math.min(y, P[3 * i + 1]);
    s.y = y;
    s.depth = Math.max(0, s.top - y);
    const L = take.feet[s.li].load;
    if (L) {
      let pk = 0,
        sum = 0;
      for (let i = s.i0; i <= s.i1; i++) {
        pk = Math.max(pk, L[i]);
        sum += L[i];
      }
      if (pk > 0) {
        s.load = pk;
        s.meanLoad = sum / (s.i1 - s.i0 + 1);
      }
    }
  }
  return {
    stances: R.stances,
    load: R.load,
    events: R.events,
    effort: R.body.effort,
    stats: { stances: R.stats.stances, mu: R.stats.mu, ms: R.stats.ms },
  };
}

function shift(M, b, Q, from, to) {
  const o = b * 16,
    [x, y, z, w] = Q;
  const a0 = 1 - 2 * (y * y + z * z),
    a1 = 2 * (x * y + z * w),
    a2 = 2 * (x * z - y * w),
    a4 = 2 * (x * y - z * w),
    a5 = 1 - 2 * (x * x + z * z),
    a6 = 2 * (y * z + x * w),
    a8 = 2 * (x * z + y * w),
    a9 = 2 * (y * z - x * w),
    a10 = 1 - 2 * (x * x + y * y);
  for (let c = 0; c < 16; c += 4) {
    let X = M[o + c],
      Y = M[o + c + 1],
      Z = M[o + c + 2];
    if (c === 12) {
      X -= from[0];
      Y -= from[1];
      Z -= from[2];
    }
    M[o + c] = a0 * X + a4 * Y + a8 * Z + (c === 12 ? to[0] : 0);
    M[o + c + 1] = a1 * X + a5 * Y + a9 * Z + (c === 12 ? to[1] : 0);
    M[o + c + 2] = a2 * X + a6 * Y + a10 * Z + (c === 12 ? to[2] : 0);
  }
}

export function followTail(M, tb, tailAt) {
  const B = M.skel.bones,
    N = new Float32Array(3 * (tb.length + 1));
  const aim = (X, b, a0, b0, a1, b1) => shift(X, b, qFromTo(sub(b0, a0), sub(b1, a1)), a0, a1);
  return (t, out = new Float32Array(B.length * 16)) => {
    const src = M.matrices(t, out);
    if (src !== out) out.set(src);
    const w = tailAt(t, N);
    if (w <= 0) return out;
    let p = null,
      last = null,
      step = null;
    for (let k = 0; k < tb.length; k++) {
      const b = tb[k],
        a0 = xp(out, b, B[b].head),
        b0 = xp(out, b, B[b].tail),
        own = sub(b0, a0),
        L = len(own);
      if (p && w < 1) p = add(p, scale(sub(sub(a0, last), step), 1 - w));
      p ||= a0;
      const sim = norm([N[3 * k + 3] - N[3 * k], N[3 * k + 4] - N[3 * k + 1], N[3 * k + 5] - N[3 * k + 2]]);
      const dir = w >= 1 ? sim : norm(add(scale(norm(own), 1 - w), scale(sim, w))),
        q = add(p, (step = scale(dir, L)));
      aim(out, b, a0, b0, p, q);
      p = q;
      last = a0;
    }
    return out;
  };
}
