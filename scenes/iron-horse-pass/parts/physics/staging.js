//
//

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, u) => a + (b - a) * u;

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/*                                                                                                                                            */
function sideOf(env, t, s) {
  const q = env.shotAt?.(t),
    dflt = env.sideAt?.(t) ?? q?.side ?? 1;
  if (!q?.eye || !Number.isFinite(s)) return dflt;
  const o = env.at(s, 0, 0),
    off = dot3(sub3(q.eye, o), unit(sub3(env.at(s, 1, 0), o)));
  return Math.abs(off) < 1.5 ? dflt : Math.sign(off);
}
/*                                      */
function sideOver(env, a, b, back = 0) {
  let v = 0;
  for (let i = 0; i < 9; i++) {
    const t = mix(a, b, (i + 0.5) / 9);
    v += sideOf(env, t, env.sAt(t) - back);
  }
  return v < 0 ? -1 : 1;
}
/*                                                                                                */
function seenSize(q, p) {
  if (!q?.eye || !q.target) return -1;
  const f = unit(sub3(q.target, q.eye)),
    r = unit(cross3(f, [0, 1, 0])),
    u = cross3(r, f),
    v = sub3(p, q.eye),
    z = dot3(v, f),
    h = Math.tan(((q.fovY || 40) * Math.PI) / 360);
  if (z < 0.5 || Math.abs(dot3(v, u)) > 1.05 * h * z || Math.abs(dot3(v, r)) > 1.9 * h * z) return 0;
  return 0.5 / (h * z);
}

function traction(desc, env) {
  const { E } = env,
    st = desc.train?.staging;
  if (st && E.driver_slip)
    Object.assign(st, {
      gain: 0.86, //
      surge: 0.4, //
      slipHold: 0.02, //
      race: 0.69, //
      inertia: 6200,
      drop: 0.22, //
      patchEnd: -0.01, //
      ease: 0,
      mu: 0.135,
      kinetic: 0.68,
      bite: 0,
      //
      raceSteps: [
        [0, 1.03],
        [0.34, 1.05],
        [0.4, 0.65],
        [0.54, 0.65],
        [0.6, 1.14],
        [0.88, 1.14],
        [1, 0.98],
      ],
      kick: 0.7, //
    });
  if (st && E.driver_slip) {
    desc.train.slew = Math.max(desc.train.slew ?? 5, 12);
    desc.train.ripple = 1.5; //
  }
  if (E.sand_on != null && Array.isArray(desc.train?.sand)) {
    const a = E.sand_on,
      z = (E.full_pull_restored ?? a + 1.6) + 3.5;
    desc.train.sand = [
      [a, 0],
      [a + 0.08, 1],
      [z, 1],
      [z + 0.5, 0],
    ];
  }
  //
  const k = [],
    put = (t, g) => {
      if (Number.isFinite(t) && (!k.length || t > k[k.length - 1][0])) k.push([t, g]);
    };
  const o = E.throttle_opens,
    sl = E.driver_slip;
  let from = o ?? 0;
  if (o != null) {
    put(o - 0.05, 0.8);
    put(o, 1.7);
    put(o + 1.2, 1.35);
    put(Math.min(o + 3, (sl?.[0] ?? o + 3.2) - 0.3), 1.2);
    from = o + 3;
  }
  if (sl) {
    const g = E.grip_returns ?? sl[1] + 0.4,
      back = E.full_pull_restored ?? g + 0.8;
    put(sl[0], 1.3);
    put(g - 0.25, 1.25);
    put(g - 0.15, 1);
    put(g, 1);
    put(g + 0.1, 1.5);
    put(back, 1.3);
    from = back + 1;
  }
  //
  //
  const F = (env.F || []).filter((r) => r[3] > 0),
    full = Math.max(0, ...F.map((r) => r[3]));
  if (F.length && full > 0) {
    const pull = (t) => {
      let i = F.findIndex((r) => r[0] >= t);
      if (i <= 0) return (i ? F[F.length - 1] : F[0])[3] / full;
      return mix(F[i - 1][3], F[i][3], (t - F[i - 1][0]) / (F[i][0] - F[i - 1][0])) / full;
    };
    const a = E.front_on_trestle,
      b = E.front_off_trestle ?? (a != null ? a + 9 : null);
    const lean = (t) => (a == null ? 0 : clamp((t - (a - 1)) / 4, 0, 1) * clamp(1 - (t - b) / 10, 0.5, 1));
    for (let t = from; t <= (env.duration ?? 35) + 0.5; t += 0.5) {
      const p = clamp(pull(t), 0.25, 1.2),
        eff = Math.min(0.95, 1.12 * p),
        want = 0.78 + 0.22 * p + 0.12 * lean(t);
      put(t, +clamp(want / eff, 1, 2.2).toFixed(3));
    }
  }
  if (k.length) desc.staging.exhaust = k;
}

const canvasOf = (desc) => desc.cloth?.find((c) => c.name === 'canvas') || desc.cloth?.[0];

/*                                                                                     */
function canvasView(desc, env, c) {
  const V = desc.train?.vehicles || [],
    side = Math.sign(c.origin?.[2] || 1) || 1,
    none = { side, shot: null };
  if (!(c.carrier >= 0) || !c.origin || !c.u || !c.v || !env.shots?.length) return none;
  let back = -(c.origin[0] + c.u[0] / 2);
  for (let i = 0; i < c.carrier; i++) back += V[i]?.length ?? 13;
  const merit = (q) => {
    const t = (q.t0 + q.t1) / 2,
      s = env.sAt(t) - back;
    return {
      q,
      t,
      s,
      size: sideOf(env, t, s) === side ? seenSize(q, env.at(s, c.origin[2], c.origin[1] + c.v[1] / 2)) : 0,
    };
  };
  const rank = (v) => v.size * Math.min(4, v.q.t1 - v.q.t0),
    best = env.shots.map(merit).sort((a, b) => rank(b) - rank(a))[0];
  return best?.size > 0.01 ? { side, shot: best.q, t: best.t, s: best.s } : none;
}
const flipZ = (v) => [v[0], v[1], 0 - v[2]];
/*                                                                                                         */
function faceOut(c) {
  const side = Math.sign(c.origin?.[2] || 0) || 1;
  if (Array.isArray(c.back) && c.back.length === 3 && c.back[2] * side < 0) c.back = flipZ(c.back);
  return side;
}

/*                                                                                      */
const DRAPE = {
  density: 1.1,
  damping: 3,
  flutter: 0.25,
  windScale: 0.12,
  bendLength: 0.05,
  slack: 0.035,
  backGap: 0.3,
  thickness: 0.018,
  friction: 0.3,
  drag: 1.1,
  flow: 0.5,
  substeps: 6,
};
const GRID = [25, 17],
  FREE = 0.45;

/*                                                                                                                                                  */
function panel(nu, nv, free) {
  const pins = [],
    held = (a, b) => (2 - a - b) / 2 > free - 1e-9;
  for (let i = 1; i < nu && held(i / (nu - 1), 0); i++) pins.push([i, 0]);
  for (let k = 0; k < nv && (k === 0 || held(0, k / (nv - 1))); k++) pins.push([0, k]);
  return { nu, nv, pinGrid: [nu, nv], pins, freeCorner: free };
}

/* 
                                                                                                                    
                                                                                                                  
                                         
 */
function gusts(t0, t1, dur, { rest = -0.8, lift = 3.2, again = 1.05, press = -8, ease = 0.8 } = {}) {
  const k = [],
    r2 = (x) => +x.toFixed(2),
    put = (t, v) => {
      if (!k.length || r2(t) > k[k.length - 1][0]) k.push([r2(t), r2(v)]);
    };
  const hold = press * ease,
    land = (t, len = 0.45) => {
      put(t + len, press);
      put(t + len + 0.3, press);
      put(t + len + 0.65, hold);
    };
  let i = 0;
  const idle = (a, b) => {
    for (let t = a; t + 2.8 < b; i++) {
      const up = lift * (0.5 + 0.4 * hash(i, 21)),
        len = 0.8 + 0.5 * hash(i, 22),
        down = press * 0.5,
        e = t + len + 0.8;
      put(t, rest);
      put(t + 0.4 * len, up);
      put(t + len, up);
      put(t + len + 0.4, down);
      put(e, down);
      put(e + 0.5, rest);
      t = e + 0.7 + 1.2 * hash(i, 23);
    }
  };
  put(-10, rest);
  idle(-1, t0 - 0.9);
  //
  put(t0 - 0.75, rest);
  put(t0 - 0.35, lift);
  put(t0 + 0.45, lift);
  land(t0 + 0.45);
  if (t1 - t0 >= 3) {
    put(t0 + 1.7, hold);
    put(t0 + 1.9, lift * again);
    put(t0 + 2.2, lift * again);
    land(t0 + 2.2, 0.4);
  }
  const e = Math.max(t1, k[k.length - 1][0]) + 0.1;
  put(e, hold);
  put(e + 0.8, rest);
  idle(e + 1, dur);
  return k;
}

/*                                                                                                                                                                                        */
function bayColliders(c) {
  const [ox, oy, oz] = c.origin;
  if (
    c.carrier !== 2 ||
    !(
      c.u[0] < -0.3 &&
      c.v[1] < -0.3 &&
      Math.abs(c.u[1]) + Math.abs(c.v[0]) < 0.2 &&
      Math.abs(oz - 1.42) < 0.15 &&
      ox < -6.8 &&
      ox + c.u[0] > -12 &&
      oy > 2.2 &&
      oy < 3.6
    )
  )
    return [];
  const x0 = ox + c.u[0] - 0.15,
    x1 = ox + 0.12,
    y0 = 1.27,
    y1 = oy + 0.08,
    z = oz - 0.02,
    W = x1 - x0,
    H = y1 - y0,
    X = (a) => x0 + a * W,
    back = z - 0.7;
  const r3 = (v) => Math.round(v * 1000) / 1000,
    R = (a) => a.map(r3);
  const box = (a, b, d, e, f, g = back) => ({
    center: R([(a + d) / 2, (b + e) / 2, (g + f) / 2]),
    half: R([(d - a) / 2, (e - b) / 2, (f - g) / 2]),
  });
  const cap = (a, b, r) => ({ a: R(a), b: R(b), radius: r3(r) });
  const brace = (a, b) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      h = Math.atan2(b[1] - a[1], b[0] - a[0]) / 2,
      f = z - 0.08;
    return {
      center: R([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (f + back) / 2]),
      half: R([L / 2, 0.035, (f - back) / 2]),
      quaternion: [0, 0, +Math.sin(h).toFixed(5), +Math.cos(h).toFixed(5)],
    };
  };
  const by = y0 + 0.23,
    my = by + 0.14,
    hh = y1 - my,
    tr = Math.min(0.27, hh * 0.2),
    tz = z - 0.2 - tr,
    ty = my + tr + 0.06;
  const face = z - 0.07;
  return [
    cap([X(0.08) + tr * 0.7, ty, tz], [X(0.52) - tr * 0.7, ty, tz], tr + 0.005), //
    box(X(0.06), y0, X(0.94), my, z - 0.135), //
    box(X(0.55), y0, X(0.55) + 0.1, y1, face),
    box(x0, y0, x0 + 0.11, y1, face), //
    brace([x0 + 0.14, y0 + 0.16], [X(0.55) - 0.03, y0 + 0.55 * H]),
  ];
}

const vec3 = (v) =>
  v != null && v.length >= 3 && Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);
const scale3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
/*                                                             */
const solid = (o) =>
  o && ((vec3(o.a) && vec3(o.b) && Math.hypot(...sub3(o.a, o.b)) > 1e-3) || (vec3(o.center) && vec3(o.half)));

/*                                                                */
function shapeOf(o) {
  if (vec3(o.a) && vec3(o.b)) {
    const a = o.a,
      d = sub3(o.b, a),
      L2 = dot3(d, d) || 1,
      r = o.radius > 0 ? o.radius : 0.15;
    return {
      c: add3(a, scale3(d, 0.5)),
      R: Math.sqrt(L2) / 2 + r,
      f: (x, y, z) => {
        const px = x - a[0],
          py = y - a[1],
          pz = z - a[2],
          u = clamp((px * d[0] + py * d[1] + pz * d[2]) / L2, 0, 1);
        return Math.hypot(px - u * d[0], py - u * d[1], pz - u * d[2]) - r;
      },
    };
  }
  let q =
    o.quaternion != null && o.quaternion.length >= 4 && [0, 1, 2, 3].every((i) => Number.isFinite(o.quaternion[i]))
      ? o.quaternion
      : Number.isFinite(o.yaw)
        ? [0, Math.sin(o.yaw / 2), 0, Math.cos(o.yaw / 2)]
        : [0, 0, 0, 1];
  const ql = Math.hypot(q[0], q[1], q[2], q[3]) || 1,
    [x, y, z, w] = [q[0] / ql, q[1] / ql, q[2] / ql, q[3] / ql];
  const X = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
    Y = [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
    Z = cross3(X, Y);
  const c = o.center,
    h = [0, 1, 2].map((i) => Math.abs(o.half[i]));
  return {
    c,
    R: Math.hypot(...h),
    f: (px, py, pz) => {
      px -= c[0];
      py -= c[1];
      pz -= c[2];
      const a = Math.abs(px * X[0] + py * X[1] + pz * X[2]) - h[0],
        b = Math.abs(px * Y[0] + py * Y[1] + pz * Y[2]) - h[1],
        e = Math.abs(px * Z[0] + py * Z[1] + pz * Z[2]) - h[2];
      return a < 0 && b < 0 && e < 0 ? Math.max(a, b, e) : Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(e, 0));
    },
  };
}

/*                                                                                             */
function frameOf(c) {
  const side = Math.sign(c.origin[2] || 1) || 1;
  let n = unit(cross3(c.u, c.v));
  if (n[2] * side < -0.5) n = scale3(n, -1);
  if (vec3(c.back) && Math.hypot(c.back[0], c.back[1], c.back[2]) > 1e-6) n = unit(c.back);
  return {
    o: c.origin,
    u: unit(c.u),
    v: unit(c.v),
    n,
    lu: Math.hypot(c.u[0], c.u[1], c.u[2]),
    lv: Math.hypot(c.v[0], c.v[1], c.v[2]),
  };
}

/*                                                                                                       */
function strike(F, s, p, hi, lo) {
  for (let h = hi, it = 0; h >= lo && it < 40; it++) {
    const d = s.f(p[0] + F.n[0] * h, p[1] + F.n[1] * h, p[2] + F.n[2] * h);
    if (d < 0.004) return h;
    h -= Math.max(d, 0.012);
  }
  return -Infinity;
}
const onPanel = (F, pu, pv) => add3(F.o, add3(scale3(F.u, pu), scale3(F.v, pv)));

/*                                                                                                                                   */
function reliefMap(F, all, deep, mu = 28, mv = 20) {
  const front = 0.7,
    H = [];
  const shapes = all.filter((s) => s.pn - s.R < front && s.pn + s.R > -deep).sort((a, b) => b.pn + b.R - (a.pn + a.R));
  for (let k = 0; k < mv; k++)
    for (let i = 0; i < mu; i++) {
      const a = (i + 0.5) / mu,
        b = (k + 0.5) / mv,
        pu = a * F.lu,
        pv = b * F.lv,
        p = onPanel(F, pu, pv);
      let best = -Infinity;
      for (const s of shapes) {
        if (s.pn + s.R <= best) break;
        const du = s.pu - pu,
          dv = s.pv - pv;
        if (du * du + dv * dv > s.R * s.R) continue;
        best = Math.max(
          best,
          strike(F, s, p, Math.min(front, s.pn + s.R + 0.01), Math.max(best, -deep, s.pn - s.R - 0.01)),
        );
      }
      H.push({ a, b, h: best });
    }
  return H;
}

const pct = (A, q) => A[clamp(Math.floor(q * A.length), 0, A.length - 1)];

/*                                                                                                       */
function fitDrape(F, cols) {
  const DEEP = 0.6,
    WRAP = 0.34,
    g = Math.hypot(1 / F.lu, 1 / F.lv);
  const all = cols.slice(0, 64).map((o) => {
    const s = shapeOf(o),
      d = sub3(s.c, F.o);
    return { ...s, o, pu: dot3(d, F.u), pv: dot3(d, F.v), pn: dot3(d, F.n) };
  });
  const H = reliefMap(F, all, DEEP + 0.3),
    keep = (free, gap) => reachable(F, all, free, gap, g);
  const hinge = (s, f) => (s.a + s.b - (2 - 2 * f)) / g; //
  const level = (S) => {
    //
    const A = S.map((s) => s.h).sort((x, y) => y - x),
      hits = A.filter(Number.isFinite);
    return hits.length ? Math.min(hits[0], Math.max(pct(A, 0.05), hits[0] - 0.08)) : -Infinity;
  };
  //
  const M = H.filter((s) => hinge(s, 0.56) > 0);
  const mHits = M.map((s) => s.h)
    .filter(Number.isFinite)
    .sort((x, y) => x - y);
  let free = FREE;
  if (mHits.length >= 0.03 * M.length) {
    const top = pct(mHits, 0.95),
      low = pct(
        M.map((s) => s.h).sort((x, y) => x - y),
        0.3,
      ),
      gain = (f) =>
        M.reduce((sum, s) => {
          if (!Number.isFinite(s.h) || s.h < Math.max(top - 0.12, -DEEP) || s.h < low + 0.05) return sum;
          const d = hinge(s, f),
            w = (clamp((d - 0.15) / 0.35, 0, 1) * clamp(0.3 + 0.6 * d + s.h, 0, 0.3)) / 0.3; //
          return sum + w;
        }, 0);
    const tries = [FREE, 0.5, 0.55].map((f) => [f, gain(f)]),
      most = Math.max(...tries.map((t) => t[1]));
    if (most > 4) free = tries.find((t) => t[1] >= 0.7 * most)[0];
    //
    if (top < -0.18 && top > -0.4) free = Math.max(free, 0.52);
  }
  if (isCurtain(F, H)) {
    const crest = Math.max(...H.map((s) => s.h));
    return { curtain: true, crest, cols: all.length <= 10 ? all.map((s) => s.o) : reachable(F, all, 1, 0.1, g) };
  }
  const S = H.filter((s) => hinge(s, free) > 0.12),
    hits = S.filter((s) => Number.isFinite(s.h));
  if (hits.length < 0.02 * S.length)
    return { free, backGap: 0.1, slack: 0.03, crest: null, relief: 0, cols: keep(free, 0.1) }; //
  const crest = level(S),
    A = S.map((s) => s.h).sort((x, y) => x - y),
    base = pct(A, 0.2);
  //
  let floor = crest - WRAP;
  if (Number.isFinite(base) && base > crest - WRAP - 0.1) floor = Math.min(base, crest - 0.04) - 0.04;
  //
  if (crest < -0.35 && Number.isFinite(base) && crest - base < 0.08) floor = -0.15;
  const backGap = clamp(-floor, 0.06, DEEP),
    relief = clamp(crest + backGap, 0, 0.5);
  return {
    free,
    backGap,
    slack: clamp(0.025 + 0.04 * relief + 0.05 * clamp(Math.min(-crest, backGap), 0, 0.4), 0.03, 0.055),
    crest,
    relief,
    cols: keep(free, backGap),
  };
}

/* 
                                                                                                                
                                                                                                    
 */
function reachable(F, all, free, gap, g) {
  if (all.length <= 10) return all.map((s) => s.o);
  const out = [];
  for (const s of all) {
    if (s.pn + s.R < -gap - 0.03 || s.pn - s.R > 1.2) continue;
    const u0 = Math.max(0, s.pu - s.R),
      u1 = Math.min(F.lu + 0.3, s.pu + s.R),
      v0 = Math.max(0, s.pv - s.R),
      v1 = Math.min(F.lv + 0.3, s.pv + s.R);
    if (u1 < u0 || v1 < v0) continue;
    let n = 0,
      top = -Infinity;
    const N = 7;
    for (let i = 0; i < N; i++)
      for (let k = 0; k < N; k++) {
        const pu = mix(u0, u1, (i + 0.5) / N),
          pv = mix(v0, v1, (k + 0.5) / N);
        if ((pu / F.lu + pv / F.lv - (2 - 2 * free)) / g < -0.1) continue;
        const h = strike(
          F,
          s,
          onPanel(F, pu, pv),
          Math.min(1.2, s.pn + s.R + 0.01),
          Math.max(-gap - 0.03, s.pn - s.R - 0.01),
        );
        if (h > -Infinity) {
          n++;
          top = Math.max(top, h);
        }
      }
    if (n) out.push({ s, rank: (n / (N * N)) * Math.max(0.01, (u1 - u0) * (v1 - v0)) + 0.5 * Math.max(0, top + gap) });
  }
  return out
    .sort((a, b) => b.rank - a.rank)
    .slice(0, 14)
    .map((r) => r.s.o);
}

/* 
                                                                                                                      
                                                                                                                   
                                                                                            
 */
const CURTAIN = {
  density: 1.2,
  damping: 1.3,
  flutter: 0.1,
  windScale: 0.12,
  bendLength: 0.07,
  slack: 0.015,
  gather: 0.12,
  squeeze: 1,
  shear: 60,
  carry: 3,
  thickness: 0.025,
  friction: 0.4,
  drag: 1.1,
  flow: 0.35,
  substeps: 6,
  preroll: 2,
  rippleHz: 1.5,
  rippleLength: 1.2,
};

/*                                                                                                                                                                       */
function curtainPanel(F, cols) {
  const near = cols.map(shapeOf),
    clear = (a, b) => {
      const p = onPanel(F, a * F.lu, b * F.lv);
      return near.every((s) => s.f(p[0], p[1], p[2]) > CURTAIN.thickness + 0.05);
    };
  //
  const k = Math.max(1, Math.sqrt((F.lu * F.lv) / 3.1)),
    nu = clamp(Math.round(F.lu / (0.08 * k)) + 1, 10, 32),
    nv = clamp(Math.round(F.lv / (0.095 * k)) + 1, 8, 24),
    pins = [];
  for (let i = 0; i < nu; i++) pins.push([i, 0]);
  for (let j = 1; j <= Math.max(1, Math.round((0.2 / F.lv) * (nv - 1))) && clear(0, j / (nv - 1)); j++)
    pins.push([0, j]);
  return { nu, nv, pinGrid: [nu, nv], pins, freeCorner: 0 };
}

/*                                                                                                                           */
function isCurtain(F, H) {
  if (F.v[1] > -0.7) return false;
  const proud = Math.min(0.26, 0.16 * F.lv);
  const low = H.filter((s) => s.b > 0.3 && s.h > proud).length;
  //
  const high = H.filter((s) => s.b < 0.15 && s.h > 0.05).length;
  return low >= 0.06 * H.length && high < 0.03 * H.length;
}

/* 
                                                                                                                             
                                                                                                                                          
 */
const BEATS = [
  [-0.5, 1.05, 0.05, 0.72, 1, 0.17],
  [1.3, 2.0, 0.1, 0.6, 0.7, 0.16],
  [2.6, 3.8, 0.1, 0.65, 0.75, 0.2],
];
/* 
                                                                                                                    
                                                                                                                     
                                                                                    
                                                                                                           
 */
function curtainGusts(t0, t1, dur, lift, gust, aft, rest = -1.3) {
  const r2 = (x) => +x.toFixed(2),
    curve = () => {
      const k = [];
      return [
        k,
        (t, v) => {
          if (!k.length || r2(t) > k[k.length - 1][0]) k.push([r2(t), r2(v)]);
        },
      ];
    };
  const [push, put] = curve(),
    [ripple, stir] = curve(),
    [carry, drag] = curve(),
    calm = 1.2,
    held = CURTAIN.carry * aft;
  let i = 0;
  const idle = (a, b) => {
    for (let t = a + 1.5 * hash(i, 35); t + 2 < b; i++) {
      const len = 0.9 + 0.4 * hash(i, 31),
        up = lift * (0.26 + 0.07 * hash(i, 32));
      put(t, rest);
      put(t + 0.6 * len, up);
      put(t + len, up * 0.8);
      put(t + len + 0.6, rest);
      t += len + 2.8 + 2 * hash(i, 33);
    }
  };
  put(-10, rest);
  stir(-10, calm);
  drag(-10, held);
  idle(0.8, t0 - 1.2);
  const len = clamp(t1 - t0, 1.5, 4),
    s = Math.min(1, len / 3.5),
    at = (t) => t0 + t * s;
  //
  for (const [t, v] of [
    [-0.6, rest],
    [-0.2, -0.4],
    [0.7, -0.4],
    [0.87, rest],
    [0.97, -3.8],
    [1.15, -2.6],
    [1.32, rest],
    [1.55, rest],
    [1.8, -0.6],
    [3.45, -0.6],
  ])
    put(at(t), v);
  for (const [t, v] of [
    [-0.55, calm],
    [-0.05, 1.2],
    [0.65, 1.5],
    [1.05, 1.3],
    [1.25, 0.9],
    [1.6, 1.6],
    [2.1, 1.2],
    [2.5, 1.9],
    [2.9, 1.3],
    [3.5, 1.8],
    [4.4, calm],
  ])
    stir(at(t), v);
  const sweep = BEATS.map(([a, b, u0, u1, k, w], n) => {
    const d = b - a,
      more = held + aft * 2.5 * k,
      next = BEATS[n + 1]?.[0] ?? Infinity;
    drag(at(a + 0.1), held);
    drag(at(a + 0.45 * d + 0.1), more);
    drag(at(a + 0.85 * d + 0.1), more);
    drag(at(Math.min(b + 0.35, next + 0.1)), held);
    //
    return [at(a), at(b), aft > 0 ? u0 : 1 - u0, aft > 0 ? u1 : 1 - u1, gust * k, w].map(r2);
  });
  const e = Math.max(t1 + 0.2, at(3.9) + 0.2);
  put(e, rest);
  idle(e + 1, dur);
  return { push, ripple, carry, sweep };
}

function hangCurtain(desc, env, c, F, cols, fit, t0, t1) {
  const r3 = (x) => Math.round(x * 1000) / 1000;
  //
  const size = (1.6 / F.lv) ** 0.5 * (1.8 / F.lu) ** 0.25,
    lift = clamp(2.95 * size, 2.4, 3.6);
  c.colliders = cols;
  //
  const aft = F.u[0] > 0 ? -1 : 1;
  //
  //
  const gain = [
    [0, 2.1],
    [0.4, 1.3],
    [0.75, 0.85],
    [1, 0.4],
  ];
  Object.assign(c, CURTAIN, curtainPanel(F, cols), {
    backGap: 0.07,
    ...curtainGusts(t0, t1, env.duration ?? 35, lift, clamp(5.2 * size, 4.4, 6.6), aft),
    pushLag: -0.25,
    sweepShape: [0.65, 0.3, 0.3],
    sweepGain: aft > 0 ? gain : gain.map(([u, g]) => [r3(1 - u), g]).reverse(),
    pushDir: unit(add3(add3(F.n, scale3(F.v, -0.1)), scale3(F.u, -0.15 * aft))).map(r3),
    pressDir: unit(add3(add3(scale3(F.n, -1), scale3(F.v, 0.15)), scale3(F.u, 0.5 * aft))).map(r3),
  });
  desc.staging.contact = {
    on: 'contributed',
    mode: 'curtain',
    members: cols.length,
    backGap: c.backGap,
    free: 0,
    crest: r3(fit.crest),
    relief: r3(fit.crest),
  };
}

/* 
                                                                                                         
                                                                                                            
 */
function drape(desc, env, c) {
  if (!vec3(c.origin) || !vec3(c.u) || !vec3(c.v) || !(Math.hypot(...c.u) > 0.05 && Math.hypot(...c.v) > 0.05)) return;
  const given = Array.isArray(c.colliders) ? c.colliders.filter(solid) : [];
  const cols = given.length ? given : bayColliders(c);
  if (!cols.length) return;
  faceOut(c);
  const F = frameOf(c),
    r3 = (x) => Math.round(x * 1000) / 1000;
  c.ownTuning = true;
  c.back = F.n.map(r3);
  //
  const view = canvasView(desc, env, c),
    t0 =
      view.shot?.t0 ??
      desc.staging.canvas?.t0 ??
      (() => {
        throw new ReferenceError('fallbackWindow is not defined');
      })();
  const t1 = view.shot?.t1 ?? desc.staging.canvas?.t1 ?? t0 + 3.5;
  if (view.shot) desc.staging.canvas = { ...(desc.staging.canvas || {}), side: view.side, t0, t1 };
  const fit = given.length
    ? fitDrape(F, given)
    : { free: FREE, backGap: DRAPE.backGap, slack: DRAPE.slack, crest: -0.1, relief: 0.2, cols };
  if (fit.curtain) return hangCurtain(desc, env, c, F, fit.cols, fit, t0, t1);
  c.colliders = fit.cols;
  //
  const lever = clamp((fit.free * Math.hypot(F.lu, F.lv)) / (FREE * 2.88), 0.6, 1.6),
    sunk = clamp(Math.min(-(fit.crest ?? 0), fit.backGap), 0, 0.4);
  Object.assign(c, DRAPE, panel(GRID[0], GRID[1], fit.free), { backGap: r3(fit.backGap), slack: r3(fit.slack) });
  //
  const dir = unit(add3(F.n, scale3(F.u, 0.25)));
  Object.assign(c, {
    pushDir: dir.map(r3),
    push: gusts(t0, t1, env.duration ?? 35, {
      again: 0.95 + 0.8 * sunk,
      lift: clamp(3.5 / Math.sqrt(lever) + sunk, 2.6, 4.4),
      press: -clamp(8.5 + 5 * sunk, 8.5, 10.5),
      ease: clamp(0.8 + 0.4 * sunk, 0.8, 0.95),
    }),
  });
  desc.staging.contact = {
    on: given.length ? 'contributed' : 'bay',
    members: c.colliders.length,
    backGap: c.backGap,
    free: fit.free,
    crest: fit.crest == null ? null : r3(fit.crest),
    relief: r3(fit.relief),
  };
}

function canvas(desc, env) {
  const c = canvasOf(desc);
  if (!c) return;
  //
  //
  Object.assign(c, {
    ...panel(GRID[0], GRID[1], FREE),
    density: 2.0,
    bendLength: 0.047,
    flutter: 0.7,
    flow: 0.9,
    slack: 0.03,
    drag: 1.0,
    damping: 2.1,
    friction: 0.5,
    preroll: 2,
  });
  const view = canvasView(desc, env, c),
    home = faceOut(c); //
  if (!view.shot) return;
  desc.staging.canvas = { side: home, t0: view.shot.t0, t1: view.shot.t1 };
  //
  const w = desc.wind?.direction,
    o = env.at(view.s, 0, 0),
    r = unit(sub3(env.at(view.s, 1, 0), o));
  const onto = w ? -(w[0] * r[0] + w[1] * r[2]) * view.side * (desc.wind.speed ?? 3) : 0;
  desc.staging.canvas.windOn = +onto.toFixed(2);
  const u = clamp((onto - 0.6) / 1.8, 0, 1);
  if (u > 0)
    Object.assign(c, {
      flutter: mix(c.flutter, 1.6, u),
      damping: mix(c.damping, 2.2, u),
      drag: mix(c.drag, Math.max(1.4, c.drag), u),
      flow: mix(c.flow, Math.max(1.0, c.flow), u),
    });
}

function clearing(enter, t0, t1) {
  const a = clamp(enter - 0.15, t0, t0 + 0.9);
  return [a, clamp(Math.max(t1, a + 1.25), a + 0.6, Math.max(a + 0.6, t1 + 0.5))];
}

//
function aim(x, down, z) {
  const k = clamp(down / Math.hypot(x, down, z), 0.5, 0.53);
  return [x, (-Math.hypot(x, z) * k) / Math.sqrt(1 - k * k), z];
}

/*                                                                                    */
const cockWindow = (t0, t1) => [
  [t0 - 0.3, 0],
  [t0 - 0.15, 1],
  [t1, 1],
  [t1 + 0.3, 0],
];

function air(desc, env) {
  const { E } = env,
    jets = desc.jets || [];
  if (desc.train) desc.train.slipstream = { ...(desc.train.slipstream || {}), gappiness: 1, nose: 1.6 };
  const side = (j) => Math.sign(j.position?.[2] || j.direction?.[2] || 1);
  const cocks = E.drain_cocks_open,
    deckW = E.second_cock_clearing;
  //
  const seenCocks = cocks ? sideOver(env, cocks[0], cocks[1], 4) : 1,
    seenDeck = deckW ? sideOver(env, deckW[0], deckW[1] + 0.5, 4) : 1;
  let fall = 0.85;
  if (cocks && typeof env.dropAt === 'function') {
    const p = jets.find((j) => /^cock/.test(j.name))?.position;
    if (p) {
      let acc = 0;
      for (let i = 1; i <= 4; i++) acc += env.dropAt(env.sAt(mix(cocks[0], cocks[1], i / 5)), seenCocks * 2.2);
      fall = clamp(p[1] + acc / 4, 0.3, 1.6);
    }
  }
  for (const j of jets) {
    const z = side(j),
      near = z === (/^deck/.test(j.name) ? seenDeck : seenCocks) ? 1 : 0;
    if (/^cock/.test(j.name) && cocks) {
      const front = /front/i.test(j.name),
        reachOut = Math.max(1, 2.4 - Math.abs(j.position[2]));
      const [t0, t1] = cocks;
      Object.assign(j, {
        //
        //
        //
        direction: aim(front ? 0.1 : -0.4, fall / reachOut, z),
        speed: 190,
        diameter: 0.044,
        open: cockWindow(t0, t1),
        steam: (front ? 26 : 16) * (near ? 1 : 0.6),
        reach: 1.0,
        drift: 0.35,
        life: 1.3,
        linger: 1.3,
        buoyancy: 2.5,
        spread: 0.9,
      });
    } else if (/^deck/.test(j.name) && deckW) {
      //
      const [t0, t1] = deckW,
        enter = env.tAt(env.trestle[0] - j.position[0]);
      //
      const [a, b] = clearing(enter, t0, t1);
      Object.assign(j, {
        direction: [0.244, -0.5, z * 0.85],
        speed: 200,
        diameter: 0.045,
        steam: near ? 40 : 24,
        life: 1.2,
        drift: 0.95,
        buoyancy: 0.8,
        spread: 0.7,
        reach: 3.5,
      });
      setClearing(j, a, b);
    } else if (j.kind === 'stack' || j.name === 'stack') {
      Object.assign(j, { steam: 28, life: 5.5, speed: 32, diameter: 0.45, puffiness: 0.75, buoyancy: 1, spread: 0.9 });
    }
  }
  //
  for (const l of desc.litter || []) if (l.kind === 'straw' && l.side) l.side = seenCocks;
}

function setClearing(j, a, b) {
  j.open = [
    [a - 0.1, 0],
    [a, 1],
    [b - 0.2, 1],
    [b, 0],
  ];
  j.staged = String(j.open);
}
/*                                                     */
function steamedTo(desc, env) {
  let s = -1e9;
  for (const j of desc.jets || [])
    if (/^deck/.test(j.name || '') && Array.isArray(j.open) && j.open.length && j.position)
      s = Math.max(s, env.sAt(j.open[j.open.length - 1][0] - 0.2) + j.position[0]);
  return s;
}
/*                                 */
function closedAt(desc, env) {
  let t = null;
  for (const j of desc.jets || [])
    if (/^deck/.test(j.name || '') && Array.isArray(j.open) && j.open.length)
      t = Math.max(t ?? -1e9, j.open[j.open.length - 1][0]);
  t ??= env.E.second_cock_clearing?.[1];
  return t;
}

function dust(desc, env) {
  const W = env.E.second_cock_clearing,
    shut = closedAt(desc, env);
  //
  desc.staging.dust = {
    ...(desc.staging.dust || {}),
    bentDelay: W ? Math.max(1.7, shut - W[0]) : 1.7,
    bentLife: 1.5,
    bentGap: 1.1,
    bentOverrun: 0.25,
    bentLength: 0.7,
    bentSpan: 0.9,
    chordLife: 2.5,
    chordReach: 0.8,
    chordLag: -0.4,
    scale: 1,
    amount: 1.8,
    throw: 1.25,
    bentRadius: 0.5,
    chordRadius: 0.62,
  };
}

export function stage(desc, env) {
  desc.staging ||= {};
  traction(desc, env);
  canvas(desc, env);
  air(desc, env);
  dust(desc, env);
}

/*                                                                                         */
export function adjust(desc, env) {
  const W = env.E.second_cock_clearing,
    first = desc.trestle?.bents?.length ? Math.min(...desc.trestle.bents.map((b) => b.s)) : env.trestle[0];
  if (W)
    for (const j of desc.jets || [])
      if (/^deck/.test(j.name || '') && j.staged && Array.isArray(j.open) && String(j.open) === j.staged) {
        const [a, b] = clearing(env.tAt(first - j.position[0]), W[0], W[1]);
        setClearing(j, a, b);
      }
  const c = canvasOf(desc);
  if (c?.origin && !c.ownTuning && desc.staging) {
    if (desc.staging.canvas && vec3(c.origin)) desc.staging.canvas.side = faceOut(c);
    drape(desc, env, c);
  }
}

const hash = (i, k = 0) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};
//

/*                                        */
export function finish(list, desc, env) {
  const { E, tAt } = env,
    P = desc.staging?.dust || {};
  const src = (
    Array.isArray(desc.ledges) && desc.ledges.length
      ? desc.ledges
      : list.map(({ s, lat, drop, where }) => ({ s, lat, drop, where }))
  ).filter((l) => l && Number.isFinite(l.s));
  const uniq = (a) =>
    a
      .filter(
        (l, i) =>
          a.findIndex(
            (m) =>
              Math.abs(m.s - l.s) < 0.3 &&
              Math.abs((m.lat ?? 0) - (l.lat ?? 0)) < 0.3 &&
              Math.abs((m.drop ?? 0) - (l.drop ?? 0)) < 0.3,
          ) === i,
      )
      .sort((a, b) => a.s - b.s);
  const B = desc.trestle?.bents || [],
    sp = (desc.trestle?.spans || []).findIndex((q) => q?.kind === 'truss');
  const q = sp >= 0 && B[sp + 1] ? { s0: B[sp].s, s1: B[sp + 1].s } : env.spans[0];
  const onTr = E.front_on_trestle ?? tAt(env.trestle[0]),
    on = E.front_on_truss ?? tAt(q?.s0 ?? 0);
  const cut = env.cutAfter(onTr + 1.5, on - 0.3),
    out = [];
  const room = (l) => (env.dropAt ? env.dropAt(l.s, l.lat ?? 1.8) : 20) - (l.drop ?? 1);
  const mk = (l, o, g = 1) => out.push({ s: l.s, lat: l.lat ?? 1.8 * g, drop: l.drop ?? 1, moved: true, ...o });
  //
  const drivers = (desc.train?.vehicles?.[0]?.axles || []).filter((a) => a.driven).map((a) => a.station),
    lead = drivers.length ? Math.min(...drivers) : 5;
  const crossed = (l) => tAt(l.s + lead * 0.6 - 1.5);
  const shut = closedAt(desc, env),
    end = cut + (P.bentOverrun ?? 0.25),
    last = cut - (P.bentGap ?? 1.1);
  const start = clamp((shut ?? cut - 3.3) + 0.4, cut - 3.5, last - 1);
  const bs = sideOf(env, (start + cut) / 2, env.sAt(start)),
    near = (l) => (l.lat ?? bs) * bs > 0,
    face = (l, g) => ((l.lat ?? g) * g >= 0 ? l : { ...l, lat: -l.lat });
  const known = uniq(src.filter((l) => l.where !== 'chord' && (!q || l.s <= q.s0 + 0.5)));
  const ok = (l) => crossed(l) <= last + 0.1 && room(l) > 3,
    fore = steamedTo(desc, env) + 1.5;
  //
  const marks = B.filter((b) => b.s > env.trestle[0] - 1 && (!q || b.s <= q.s0 - 1)).sort((a, b) => a.s - b.s);
  const at_ = (x) =>
    known
      .filter((l) => Math.abs(l.s - x) < 1)
      .sort((a, b) => near(b) - near(a) || Math.abs(a.s - x) - Math.abs(b.s - x))[0];
  let bent = marks
    .map((b) => {
      const l = at_(b.s);
      return l
        ? near(l)
          ? l
          : { ...face(l, bs), s: b.s }
        : known.length || !(b.height > 3)
          ? null
          : { s: b.s, lat: 1.7 * bs, drop: 1 };
    })
    .filter((l) => l && ok(l) && l.s >= fore);
  if (bent.length < 3) {
    //
    const more = known
      .map((l) => face(l, bs))
      .filter((l) => ok(l) && l.s >= fore)
      .concat(bent)
      .sort((a, b) => a.s - b.s);
    bent = [];
    for (const l of more) if (!bent.length || l.s - bent[bent.length - 1].s > 2.5) bent.push(l);
  }
  if (bent.length < 2) bent = known.map((l) => face(l, bs)).filter(ok);
  if (bent.length > 4) bent = bent.slice(0, 4);
  //
  const BP = [
    [0, 0.95],
    [0.62, 0.45],
    [0.88, 1.15],
    [1.4, 0.6],
  ];
  bent.forEach((l, i) => {
    const [off, g] = BP[i % BP.length],
      t = Math.min(Math.max(crossed(l) + 0.06 * i, start + off), Math.max(last, start));
    const life = Math.max(0.9, Math.min((P.bentLife ?? 1.5) * (0.8 + 0.25 * g), (end - t) / 1.4));
    mk(
      l,
      {
        name: 'bent' + i,
        where: 'bent',
        t,
        length: (P.bentLength ?? 0.7) * (0.6 + 0.6 * g),
        span: (P.bentSpan ?? 0.9) * (0.5 + 0.6 * g),
        life,
        strength: l.strength ?? g,
      },
      bs,
    );
  });
  //
  //
  if (q) {
    const c0 = Math.max(cut, on - 0.3),
      c1 = env.cutAfter(c0 + 1, E.front_off_truss ?? c0 + 4),
      len = q.s1 - q.s0;
    let chord = uniq(
      src.filter(
        (l) => l.where === 'chord' && l.s >= q.s0 - 1 && l.s <= q.s1 + 1 && (l.s - q.s0) / len < (P.chordReach ?? 0.8),
      ),
    );
    //
    const cs = sideOf(env, (c0 + c1) / 2, (q.s0 + q.s1) / 2),
      onSide = chord.filter((l) => (l.lat ?? cs) * cs > 0);
    chord = onSide.length >= Math.min(3, chord.length) && onSide.length ? onSide : uniq(chord.map((l) => face(l, cs)));
    //
    const eye = env.shotAt?.((c0 + c1) / 2),
      shown = chord.filter((l) => seenSize(eye, env.at(l.s, l.lat ?? 1.8 * cs, -(l.drop ?? 1) - 1.5)) !== 0);
    if (shown.length >= Math.min(3, chord.length)) chord = shown;
    if (chord.length > 7) chord = Array.from({ length: 7 }, (_, i) => chord[Math.round((i * (chord.length - 1)) / 6)]);
    const n = chord.length,
      t0 = n ? clamp(tAt(chord[0].s) + (P.chordLag ?? -0.4), c0 + 0.1, c0 + 0.6) : c0 + 0.2;
    const pitch = n > 1 ? (chord[n - 1].s - chord[0].s) / (n - 1) : 3.5,
      lo = q.s0 + 1.5,
      hi = q.s1 - 1.5;
    //
    const PAT = [
      [-0.3, 0, 0.85],
      [0.05, 0.02, 0.3],
      [0.0, -0.1, 0.6],
      [0.3, 0.1, 1],
      [-0.15, 0.0, 0.2],
      [0.0, 0, 0.9],
      [0.2, -0.08, 0.5],
    ];
    const S = chord.map((l, i) => l.s + (n > 2 ? PAT[i % PAT.length][0] * pitch : 0)),
      at = (x) => clamp(x, Math.min(lo, chord[0].s), Math.max(hi, chord[n - 1].s));
    const t1 = clamp(n ? tAt(at(S[n - 1]) + lead) - 0.7 : c1, Math.min(c1 - 1.6, t0 + 0.45 * n), c1 - 1.5);
    let prev = -1e9;
    chord.forEach((l, i) => {
      const [, dt, g] = PAT[i % PAT.length],
        x = at(S[i]),
        u = n > 1 ? (x - at(S[0])) / Math.max(1, at(S[n - 1]) - at(S[0])) : 0;
      const t = (prev = Math.max(prev + 0.12, mix(t0, t1, u) + (n > 2 && i < n - 1 ? dt : 0)));
      //
      mk(
        { ...l, s: x },
        {
          name: `chord${i}`,
          where: 'chord',
          t,
          length: mix(0.7, 2.0, g),
          span: mix(0.9, 3.8, g * g * 0.6 + g * 0.4),
          life: Math.max(1.2, Math.min((P.chordLife ?? 2.5) * mix(0.85, 1.1, g), (c1 + 1.2 - t) / 1.25)),
          strength: l.strength ?? mix(0.35, 1.5, g),
        },
        cs,
      );
    });
  } else out.push(...list.filter((r) => r.where === 'chord'));
  return out.length ? out.sort((a, b) => a.t - b.t) : list;
}
