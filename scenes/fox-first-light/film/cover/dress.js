import { rng, clamp, sat, lerp, sstep, TAU, Fibers, nearZone } from './util.js';
import { litterKit } from './detail.js';

const gnd = (w, u, d) => [w.p[0] + (w.f[0] + w.r[0] * u * w.tw) * d, w.p[2] + (w.f[2] + w.r[2] * u * w.tw) * d];

export function huntZone(env, P, makeView, proj) {
  const H = env.height;
  if (!(P.middle > 0) || !env.arc?.length) return null;
  for (const HV of env.hunt || []) {
    const va = makeView(HV.after),
      vb = makeView(HV.before);
    const dF = proj(va, va.fox[0], va.fox[1], va.fox[2])[2];
    if (dF < 2 || dF * va.tw > 3.2) continue;
    const A0 = env.arc[0],
      A1 = env.arc[env.arc.length - 1],
      dir = proj(va, A1[0], A1[1], A1[2])[0] >= proj(va, A0[0], A0[1], A0[2])[0] ? 1 : -1;
    const all = HV.move.map(makeView),
      M = [];
    const turn = (p, q) => Math.acos(clamp(p.hx * q.hx + p.hz * q.hz, -1, 1)) / Math.atan(p.tw);
    all.forEach((w, i) => {
      const f = w.fox,
        g = H(f[0], f[2]),
        q = proj(w, f[0], g, f[2]);
      if (q[2] < 1) return;
      const perM = 1 / (q[2] * w.tw);
      const sp = turn(all[Math.max(0, i - 1)], all[Math.min(all.length - 1, i + 1)]) / 0.4;
      const moving = sstep(0.15, 0.5, sp);
      const pre = HV.launch != null ? w.t < HV.launch : w.t < (HV.before.t + HV.after.t) / 2;
      const ahead = pre ? 0.85 : 0.45,
        behind = pre ? 0.55 : 0.5;
      let lo = q[0] - Math.min(0.9, (dir > 0 ? behind : ahead) * perM),
        hi = q[0] + Math.min(0.9, (dir > 0 ? ahead : behind) * perM);
      const c = P.middle * (1 - 0.5 * moving);
      lo = Math.min(lo, -c);
      hi = Math.max(hi, c);
      const last = M[M.length - 1];
      if (
        last &&
        turn(last.w, w) < 0.01 &&
        Math.abs(last.lo - lo) < 0.03 &&
        Math.abs(last.hi - hi) < 0.03 &&
        Math.hypot(last.w.p[0] - w.p[0], last.w.p[2] - w.p[2]) < 0.1
      )
        return;
      M.push({ w, lo, hi, d: q[2], fy: q[1] });
    });
    const F2 = M.map((m) => {
      const w = m.w,
        q = proj(w, w.fox[0], H(w.fox[0], w.fox[2]), w.fox[2]),
        k = 0.5 / (q[2] * w.tw);
      return { w, lo: Math.min(-0.4, q[0] - k), hi: Math.max(0.4, q[0] + k) };
    });
    const reach = dF + (P.middleReach ?? 40);
    const out = (x, y, z, r = 0.1, h = 0.4, soft = false) => {
      let o = 9;
      for (const m of soft ? F2 : M) {
        const w = m.w,
          q = proj(w, x, y, z);
        if (q[2] < 0.5 || q[2] > reach) continue;
        const ru = r / (q[2] * w.tw);
        if (Math.abs(q[0]) - ru > 1.05) continue;
        if (q[1] + h / (q[2] * w.th) < -1.02 || q[1] > 1.1) continue;
        const e = Math.max(m.lo - (q[0] + ru), q[0] - ru - m.hi);
        if (e < o) o = e;
      }
      return o;
    };
    const O = outline(env, HV, makeView, proj);
    return { HV, va, vb, dir, dF, M, out, reach, O, cap: outlineCap(O, proj, P) };
  }
  return null;
}

const NB = 96,
  U0 = -1.5,
  U1 = 1.5,
  binOf = (u) => clamp(Math.floor(((u - U0) / (U1 - U0)) * NB), 0, NB - 1);
function outline(env, HV, makeView, proj) {
  const H = env.height,
    O = [];
  const A0 = env.arc[0],
    A1 = env.arc[env.arc.length - 1];
  let ax = A1[0] - A0[0],
    az = A1[2] - A0[2];
  const al = Math.hypot(ax, az) || 1;
  ax /= al;
  az /= al;
  const imp = HV.impact ?? HV.after.t - 1,
    launch = HV.launch ?? imp - 0.6,
    clr = HV.cleared ?? imp + 1;
  const poses = HV.pose || HV.move,
    last = poses[poses.length - 1].t;
  for (const m of poses) {
    const w = makeView(m),
      f = m.fox,
      g = H(f[0], f[2]),
      dive = m.t > imp - 0.1 && m.t < clr + 0.1;
    let B = m.body;
    if (!B) {
      B = [];
      const hd = [],
        pre = m.t < imp,
        foot = f[1] - g > 0.45 ? f[1] - 0.25 : g + 0.03;
      const put = (s, y, r, h = 0) => {
        B.push(f[0] + ax * s, y, f[2] + az * s, r);
        hd.push(h);
      };
      for (let s = -0.6; s <= (pre ? 0.2 : 0.6); s += 0.1) {
        const torso = Math.abs(s) < 0.25;
        put(s, Math.max(g + 0.05, f[1]), torso ? 0.12 : 0.08);
        if (torso) put(s, foot, 0.04, 2);
      }
      put(0.32, dive ? g + 0.05 : f[1] + 0.1, 0.1, 1);
      if (!pre) put(-0.3, f[1] + 0.1, 0.1, 1);
      B.head = hd;
    }
    const push = m.t > launch - 0.3 && m.t < (HV.lift ?? launch + 0.17) + 0.15,
      lg = push ? new Float32Array(NB).fill(9) : null;
    const lo = new Float32Array(NB).fill(9),
      hi = new Float32Array(NB).fill(-9),
      hd = new Float32Array(NB).fill(9);
    let d = 0,
      n = 0,
      u0 = 9,
      u1 = -9,
      l0 = 9,
      l1 = -9,
      hu = 0,
      hn = 0;
    for (let k = 0; k < B.length; k += 4) {
      const gy = H(B[k], B[k + 2]),
        q = proj(w, B[k], Math.max(B[k + 1], gy), B[k + 2]);
      if (q[2] < 0.5) continue;
      const ru = B[k + 3] / (q[2] * w.tw),
        rv = B[k + 3] / (q[2] * w.th),
        l = Math.max(q[1] - rv, proj(w, B[k], gy, B[k + 2])[1]);
      d += q[2];
      n++;
      u0 = Math.min(u0, q[0] - ru);
      u1 = Math.max(u1, q[0] + ru);
      for (let i = binOf(q[0] - ru); i <= binOf(q[0] + ru); i++) {
        lo[i] = Math.min(lo[i], l);
        hi[i] = Math.max(hi[i], q[1] + rv);
      }
      const part = B.head?.[k >> 2];
      if (part === 1) {
        hu += q[0];
        hn++;
        const hm = (B[k + 3] * 1.5 + 0.03) / (q[2] * w.tw);
        for (let i = binOf(q[0] - hm); i <= binOf(q[0] + hm); i++) hd[i] = Math.min(hd[i], l - 0.03 / (q[2] * w.th));
      } else if (part === 2) {
        l0 = Math.min(l0, q[0]);
        l1 = Math.max(l1, q[0]);
      }
      if (lg && part >= 2) {
        const lm = (B[k + 3] + 0.02) / (q[2] * w.tw),
          g0 = proj(w, B[k], gy, B[k + 2])[1];
        for (let i = binOf(q[0] - lm); i <= binOf(q[0] + lm); i++) lg[i] = Math.min(lg[i], g0);
      }
    }
    if (!n) continue;
    for (let i = 1; i < NB - 1; i++)
      if (lo[i] > 8 && lo[i - 1] < 8 && lo[i + 1] < 8) {
        lo[i] = Math.min(lo[i - 1], lo[i + 1]);
        hi[i] = Math.max(hi[i - 1], hi[i + 1]);
      }
    const air = m.t > launch && m.t < imp - 0.05 && f[1] - g > 0.5;
    const brief = (m.t > launch - 0.35 && m.t < imp - 0.1) || m.t > last - 0.35;
    O.push({
      w,
      lo,
      hi,
      hd,
      lg,
      d: d / n,
      u0,
      u1,
      l0: l1 > l0 ? l0 : lerp(u0, u1, 0.3),
      l1: l1 > l0 ? l1 : lerp(u0, u1, 0.7),
      hu: hn ? hu / hn : null,
      air,
      brief,
      dive,
      gy: proj(w, f[0], g, f[2])[1],
      pre: m.t < launch,
      perM: 1 / ((d / n) * w.tw),
      perV: 1 / ((d / n) * w.th),
    });
  }
  return O;
}

function outlineCap(O, proj, P) {
  const pad = P.outlinePad ?? 0.08,
    graze = P.graze ?? 0.05,
    under = P.under ?? 0.1;
  return (x, y, z, r = 0.08, h = 2, legs = 0, r2 = r, sx = 0, sz = 0) => {
    for (const o of O) {
      const w = o.w,
        q = proj(w, x, y, z);
      if (q[2] < 0.5 || q[2] > o.d + 30) continue;
      const ru = r / (q[2] * w.tw),
        toM = q[2] * w.th;
      if (Math.abs(q[0]) - Math.max(ru, r2 / (q[2] * w.tw)) > 1.05) continue;
      const front = q[2] < o.d - 0.2;
      const m = (front ? pad : pad * 1.5) * o.perM * (o.brief ? 0.3 : 1),
        reach = m + 0.8 * o.perM;
      const fl = sx * w.r[0] + sz * w.r[2] < 0,
        ru2 = r2 / (q[2] * w.tw),
        a = q[0] - (fl ? ru : ru2),
        b = q[0] + (fl ? ru2 : ru);
      if (b < o.u0 - reach || a > o.u1 + reach) continue;
      for (let i = binOf(a - reach); i <= binOf(b + reach); i++) {
        if (o.lo[i] > 8) continue;
        const u = U0 + ((i + 0.5) / NB) * (U1 - U0),
          off = (Math.max(0, a - u, u - b) - m) / o.perM;
        let lim;
        if (front) {
          let top = o.lo[i] + (o.air ? -0.03 : o.dive ? graze * 0.5 : o.brief ? graze + 0.05 : graze) * o.perV;
          if (legs > 0) top = Math.max(top, Math.min(o.gy + (legs + (o.brief ? 0.1 : 0)) * o.perV, o.hd[i]));
          if (o.hd[i] < 8) top = Math.min(top, o.hd[i]);
          lim = Math.max(0, (top - q[1]) * toM);
          if (off > 0) lim += off * 1.5;
          if (o.hd[i] < 8) {
            const e = Math.max(0, Math.max(a - u, u - b)) / o.perM;
            lim = Math.min(lim, Math.max(0, (o.hd[i] - q[1]) * toM) + e * 1.5);
          }
          if (o.lg && o.lg[i] < 8) {
            const e = Math.max(0, Math.max(a - u, u - b)) / o.perM;
            lim = Math.min(lim, Math.max(0, (o.lg[i] + 0.02 * o.perV - q[1]) * toM) + e * 3);
          }
        } else {
          if (q[1] > o.hi[i] + 0.06) continue;
          lim = Math.max(0, (o.lo[i] + (under + (o.brief ? 0.06 : 0)) * o.perV - q[1]) * toM);
          if (off > 0) lim += off * 0.9;
        }
        if (lim < h) {
          h = lim;
          if (h < 0.03) return 0;
        }
      }
    }
    return h;
  };
}

function hiddenBy(H, w, u, d, y, d0) {
  let m = -1e9;
  for (let e = Math.max(2, d0); e < d - 0.2; e += 0.35) {
    const [x, z] = gnd(w, u, e);
    m = Math.max(m, (H(x, z) - w.p[1]) / e);
  }
  return Math.max(0, w.p[1] + m * d - y);
}

export function huntEdges(K) {
  const { Z, H, R, P, put, pickA, proj, room, routeD, kept, ok, foreCap, stats, behindExit } = K;
  const { va, vb, dir, dF } = Z;
  let got = 0;
  const spots = [];
  let crossed = 0;
  const one = (w, u, d, h, g, sd, lean, k, b0) => {
    const [x, z] = gnd(w, u, d),
      y = H(x, z);
    if (routeD(x, z) < Math.max(1.2, P.clear) || kept(x, z, 0.3) || !ok(x, z)) return false;
    if (spots.some((p) => Math.hypot(p[0] - x, p[1] - z) < 0.16)) return false;
    const under = hiddenBy(H, w, u, d, y, dF);
    if (under > 0.2) return false;
    const bx = behindExit ? behindExit(x, y, z) : 0;
    if (bx && h > 0.25) {
      if (g === 'tangle') g = 'tuft';
      if ((k < 3 && !(b0 < 6 && crossed < 4)) || crossed >= 9) return false;
      if (g === 'tuft' && crossed % 3 === 2) g = 'fray';
      h = Math.min(h, 0.55);
    }
    let hh = Math.min(h + under, room(x, y, z, h), foreCap(x, y, z, 2, w.id), Z.cap(x, y, z, 0.04, 2) * 2.2);
    if (hh < Math.max(0.16, h * 0.55)) return false;
    let A = pickA(g, hh);
    if (!A) {
      g = g === 'tangle' ? 'tuft' : 'stalk';
      A = pickA(g, hh);
    }
    if (!A) return false;
    const s = clamp(hh / A.top, 0.65, 1.4),
      sy = clamp(hh / (A.top * s), 0.8, 1.25);
    if (
      Z.out(x, y, z, g === 'brush' || g === 'tangle' ? A.foot * s * 0.6 : Math.min(0.1, A.foot * s * 0.4), hh) < -0.12
    )
      return false;
    const rot = Math.atan2(-sd * w.r[2], -sd * w.r[0]) + R.g() * 0.7;
    const v = R.range(0.92, 1.1);
    if (
      !put(g, x, z, {
        A,
        s,
        sy,
        force: true,
        edge: true,
        rot,
        lx: -sd * w.r[0] * lean,
        lz: -sd * w.r[2] * lean,
        tint: [v * 1.02, v, v * 0.97],
        sink: 0,
      })
    )
      return false;
    spots.push([x, z]);
    got++;
    crossed += bx && hh > 0.25 ? 1 : 0;
    return true;
  };
  const plan = [
    [0.03, 5.2, 0.6, 'tuft'],
    [0.12, 6.4, 0.52, 'tuft'],
    [-0.04, 4.0, 0.45, 'tuft'],
    [0.2, 5.6, 0.42, 'fray'],
    [0.07, 7.6, 0.66, 'tangle'],
    [0.27, 6.8, 0.34, 'fray'],
    [0.14, 3.4, 0.32, 'tuft'],
    [0.32, 4.6, 0.26, 'fray'],
    [0.0, 8.6, 0.7, 'tangle'],
    [0.22, 8.2, 0.46, 'tuft'],
    [0.38, 7.4, 0.3, 'fray'],
    [0.28, 2.4, 0.26, 'brush'],
    [0.42, 3.0, 0.24, 'forb'],
    [0.36, 2.0, 0.14, 'mat'],
    [0.1, 4.4, 0.36, 'brush'],
  ];
  for (const [w, sd, n, hk] of [
    [vb, -dir, 15, 1],
    [va, dir, 15, 1.05],
  ]) {
    for (const [a, b, h, g] of plan.slice(0, Math.round(n * Math.min(1, P.edges)))) {
      for (let k = 0; k < 12; k++) {
        const u = sd * (1 - a * (1 - k * 0.04) + R.g() * 0.03),
          d = dF + b + (k > 0 && k < 6 ? k * 0.8 : 0) + R.g() * (0.3 + k * 0.1);
        if (one(w, u, d, h * hk * R.range(0.88, 1.12), g, sd, R.range(0, 0.08), k, b)) break;
      }
    }
  }
  stats.edges = got;
  return spots;
}

const SETS = [
  ['comb', 'umbel', 'fold', 'pods', 'bow', 'feather', 'comb'],
  ['umbel', 'comb', 'bow', 'fold', 'pods', 'feather'],
  ['pods', 'fold', 'comb', 'feather', 'umbel'],
];
export function huntFore(K) {
  const { Z, H, R, P, put, pickA, proj, routeD, kept, foreCap, stats, windAx = 0.6, env } = K;
  const ok = K.okFore || K.ok,
    forms = K.forms || [];
  const { dF, dir, O } = Z;
  const imp = env.impact || [0, 0];
  const dMin = Math.max(nearZone(Z.va.fov, dF) + 0.3, dF * (P.foreNear ?? 0.64));
  const depthAt = (w, u, yv) => {
    for (let d = dMin; d < dF; d += 0.1) {
      const [x, z] = gnd(w, u, d);
      if (proj(w, x, H(x, z), z)[1] > yv) return d;
    }
    return Math.max(dMin, dF * 0.75);
  };
  const seenFrom = (w, u, d, yv) => {
    let m = Math.max(yv, -1);
    for (let e = Math.max(2.5, d - 3); e < d - 0.05; e += 0.1) {
      const [x, z] = gnd(w, u, e);
      m = Math.max(m, proj(w, x, H(x, z), z)[1]);
    }
    return m;
  };
  const free = (x, z) => routeD(x, z) > 1.0 && Math.hypot(x - imp[0], z - imp[1]) > 1.4 && !kept(x, z, 0.3) && ok(x, z);
  const spots = [],
    clusters = [],
    report = [];
  const capAt = (w, x, y, z, r, h, legs, r2 = r, sx = 0, sz = 0) =>
    Math.min(Z.cap(x, y, z, r, h, legs, r2, sx, sz), foreCap(x, y, z, h, w.id) + 0.3);
  const riseOf = (w, x, y, z, h) => (proj(w, x, y + h, z)[1] + 1) / 2;
  const formOf = (kind, h) => {
    let b = null,
      bv = 9;
    for (const A of forms)
      if (A.form === kind) {
        const v = Math.abs(Math.log(A.top / h));
        if (v < bv) {
          bv = v;
          b = A;
        }
      }
    return b;
  };
  const one = (w, u, d, rise, g, legs = 0, o = {}) => {
    const [x, z] = gnd(w, u, d),
      y = H(x, z),
      q = proj(w, x, y, z);
    if (d < dMin - 0.05 || !free(x, z) || spots.some((p) => Math.hypot(p[0] - x, p[1] - z) < (o.gap ?? 0.07))) return 0;
    const want = Math.max(o.min ?? 0.08, (-1 + 2 * rise - q[1]) * w.th * q[2]);
    const base = seenFrom(w, u, d, q[1]);
    let A = g && formOf(g, want),
      h,
      s,
      sy,
      rot;
    const sd = o.sd ?? 1,
      sx = sd * w.r[0],
      sz = sd * w.r[2];
    if (A) {
      const k0 = want / A.top,
        r1 = A.reach * k0 * 0.85,
        r2 = Math.max(0.025, A.back * k0 * 0.8);
      h = capAt(w, x, y, z, r1, want, legs, r2, sx, sz);
      if (h < (o.min ?? 0.08) || h < want * (o.keep ?? 0.5)) return 0;
      A = formOf(g, h);
      s = clamp(h / A.top, 0.65, 1.4);
      sy = clamp(h / (A.top * s), 0.8, 1.25);
      rot = Math.atan2(sz, sx) + R.g() * (o.turn ?? 0.3);
      g = 'form';
    } else {
      h = capAt(w, x, y, z, o.r ?? clamp(want * 0.3, 0.05, 0.12), want, legs);
      if (h < (o.min ?? 0.08) || h < want * (o.keep ?? 0.5)) return 0;
      g = g || (h < 0.16 ? 'mat' : h < 0.3 ? 'stalk' : 'tuft');
      A = pickA(g, h);
      if (!A) {
        g = 'fray';
        A = pickA(g, h);
      }
      if (!A) return 0;
      s = clamp(h / A.top, 0.6, 1.5);
      sy = clamp(h / (A.top * s), 0.7, 1.35);
      rot = (o.rot ?? windAx) + R.g() * (o.turn ?? 0.5);
    }
    const hh = A.top * s * sy;
    if (hh > h * 1.1) return 0;
    if (g === 'form' && (q[1] + hh / (w.th * q[2]) - base) * w.th * q[2] < hh * 0.4) return 0;
    const v = (o.v ?? 1) * R.range(0.9, 1.1);
    if (
      !put(g, x, z, {
        A,
        s,
        sy,
        force: true,
        edge: true,
        sink: -0.015,
        rot,
        blur: o.soft,
        tint: [v, v * 0.99, v * 0.96],
      })
    )
      return 0;
    spots.push([x, z]);
    return riseOf(w, x, y, z, hh);
  };
  const inFront = (C) =>
    O.some((o) => {
      const q = proj(o.w, C.x, H(C.x, C.z), C.z);
      return q[2] > 2.5 && q[2] < o.d - 1 && Math.abs(q[0]) < 1.2 && q[1] > -2.2;
    });
  const clumps = (env.clumps || []).filter((C) => !C.done && inFront(C));
  for (const C of clumps) C.done = 'fore';
  const plan = (env.forePlan || []).filter(inFront).map((C) => ({ ...C, planned: 1 }));
  const marks = plan.length ? plan : clumps;
  const markNear = (w, uc, span) => {
    let b = null,
      bd = span;
    for (const C of marks) {
      if (C.used) continue;
      const q = proj(w, C.x, H(C.x, C.z), C.z);
      if (q[2] < 2.5 || q[1] < -1.9 || q[1] > -0.7 || Math.abs(q[0]) > 1.15) continue;
      const e = Math.abs(q[0] - uc);
      if (e < bd) {
        bd = e;
        b = { C, u: q[0], d: q[2] };
      }
    }
    if (b) b.C.used = true;
    return b;
  };
  const group = (w, uc, inward, rise, n, width, soft, legs, span = 0.4, set = 0, wide = 0, lim = null) => {
    const M = markNear(w, uc, span);
    if (M?.C.planned) {
      rise = clamp(lerp(rise, M.C.h || rise, 0.5), 0.18, 0.35);
      n = Math.round(n * clamp((M.C.cover || 0.2) / 0.2, 0.8, 1.15));
    }
    if (M)
      uc = soft
        ? -inward * clamp(-inward * M.u, 0.84, 0.95)
        : wide
          ? lerp(uc, clamp(M.u, -0.9, 0.9), 0.3)
          : clamp(M.u, -0.9, 0.9);
    let best = null,
      bs = -1e9;
    for (let i = 0; i < 70; i++) {
      const u = clamp(
        i === 0 ? uc : wide ? uc + R.range(-wide, wide) : uc + R.g() * (i < 40 ? 0.08 : 0.2),
        -1.02,
        1.02,
      );
      const d0 = depthAt(w, u, -1.1),
        d1 = Math.min(d0 + 0.9, Math.max(d0 + 0.15, depthAt(w, u, -0.88)));
      const d = M && !wide && i < 30 ? clamp(M.d + (i ? R.g() * 0.25 : 0), d0, d1) : R.range(d0, d1);
      const [x, z] = gnd(w, u, d),
        y = H(x, z),
        q = proj(w, x, y, z);
      if (!free(x, z) || clusters.some((c) => Math.abs(proj(w, c.x, y, c.z)[0] - u) < 0.75)) continue;
      if (wide && lim && (u < lim[0] || u > lim[1])) continue;
      const want = (-1 + 2 * rise - q[1]) * w.th * q[2];
      if (want < 0.1) continue;
      const c = riseOf(w, x, y, z, capAt(w, x, y, z, clamp(want * 0.25, 0.05, 0.1), want, legs));
      const sc =
        Math.min(1, c / rise) * 2 +
        R() * 0.12 -
        Math.abs(u - uc) * (M && !wide ? 2 : 0.6) -
        (seenFrom(w, u, d, q[1]) - Math.max(q[1], -1)) * 4;
      if (sc > bs) {
        bs = sc;
        best = { u, d, d0, d1, x, z, c };
      }
    }
    if (!best) return;
    const top = clamp(best.c, 0.1, rise),
      b0 = (seenFrom(w, best.u, best.d, proj(w, best.x, H(best.x, best.z), best.z)[1]) + 1) / 2;
    const perM = 1 / (best.d * w.tw),
      rot = Math.atan2(inward * w.r[2], inward * w.r[0]),
      v = R.range(0.95, 1.05),
      S = SETS[set % 3];
    let got = 0,
      hi = 0;
    n = Math.round(n * P.huntFore);
    const used = [];
    let tries = 0;
    for (let j = 0; j < n * 10 && got < n; j++) {
      const t =
          got === 0
            ? j
              ? R.g() * 0.06
              : 0
            : (R() < (soft ? 0.7 : 0.6) ? 1 : soft ? -0.7 : -0.8) * (0.12 + 0.88 * R() ** 1.3) * width,
        fall = 1 - 0.4 * sat(Math.abs(t) / width);
      const gap = j > n * 5 ? 0.03 : 0.05;
      if (used.some((e) => Math.abs(e - t) < gap)) continue;
      const rr = got
          ? b0 + Math.max(0.07, (top - b0) * fall * (got % 2 ? R.range(0.65, 0.85) : R.range(0.82, 1.02)))
          : top,
        u = best.u + inward * t * perM;
      const d = clamp(best.d + (got ? R.g() * 0.12 + Math.abs(t) * 0.2 : 0), best.d0, best.d1 + 0.15);
      const kind = forms.length
        ? S[(got + (tries > 4 ? j : 0)) % S.length]
        : soft && got < n * 0.55
          ? 'corner'
          : got % 2
            ? 'fray'
            : null;
      const e = one(w, u, d, rr, kind, legs, {
        rot,
        v,
        sd: got % 3 === 2 ? -inward : inward,
        soft: 1,
        gap: 0.05,
        keep: got ? (j > n * 4 ? 0.5 : 0.65) : 0.3,
      });
      tries++;
      if (e) {
        got++;
        tries = 0;
        used.push(t);
        hi = Math.max(hi, e);
      }
    }
    if (got && forms.length)
      one(w, best.u + inward * 0.06 * perM, best.d + 0.1, b0 + Math.max(0.05, (top - b0) * 0.35), 'mat', 0, {
        rot,
        v,
        keep: 0.3,
        min: 0.06,
      });
    if (got) {
      clusters.push({ x: best.x, z: best.z, k: clamp(rise / 0.3, 0.4, 1), got, w, u: best.u, d: best.d, inward });
      report.push(Math.round(hi * 100));
    }
  };
  const held = (pre) => {
    let L = O.filter((o) => o.pre === pre && !o.brief && !o.air && !o.dive);
    if (!pre && L.length > 4) L = L.slice(1, Math.ceil(L.length * 0.7));
    return L.length
      ? L.reduce((a, b) => (b.l1 - b.l0 > a.l1 - a.l0 + 0.02 ? b : a), L[L.length >> 1])
      : O[pre ? 0 : O.length - 1];
  };
  const ob = held(true),
    oa = held(false);
  const wb = ob.w,
    wa = oa.w;
  let cross = 0;
  const nCross = P.cross ?? 2;
  for (const o of [ob, oa]) {
    const w = o.w,
      C = [];
    for (let i = 0; i < 48; i++) {
      const u = lerp(
        Math.max(o.u0 + 0.05, o.l0 - 0.25 * o.perM),
        Math.min(o.u1 - 0.05, o.l1 + 0.25 * o.perM),
        (i + R()) / 48,
      );
      if (o.hu != null && Math.abs(u - o.hu) < 0.16 * o.perM) continue;
      const d0 = depthAt(w, u, -1.05),
        d = R.range(d0, Math.min(d0 + 1.0, Math.max(d0 + 0.2, depthAt(w, u, -0.85)))),
        [x, z] = gnd(w, u, d),
        y = H(x, z),
        q = proj(w, x, y, z);
      if (!free(x, z)) continue;
      const want = (o.gy + R.range(0.13, 0.2) * o.perV - q[1]) * w.th * q[2],
        h = capAt(w, x, y, z, 0.04, want, 0.22);
      const over = (q[1] + h / (w.th * q[2]) - o.gy) / o.perV;
      if (over > 0.08) C.push({ u, d, over, sc: over + R() * 0.05 - (Math.max(0, o.l0 - u, u - o.l1) / o.perM) * 0.4 });
    }
    C.sort((a, b) => b.sc - a.sc);
    const took = [];
    for (const gap of [0.12, 0.08, 0.06])
      for (const c of C) {
        if (took.length >= nCross) break;
        if (took.some((u) => Math.abs(u - c.u) < gap * o.perM)) continue;
        const away = o.hu != null && o.hu > c.u ? -1 : 1,
          rot = Math.atan2(away * w.r[2] + w.hx * 0.8, away * w.r[0] + w.hz * 0.8);
        if (
          one(w, c.u, c.d, (o.gy + c.over * o.perV + 1) / 2, forms.length ? 'slim' : 'single', 0.22, {
            r: 0.05,
            keep: 0.8,
            gap: 0.04,
            rot,
            sd: away,
            turn: 0.25,
          })
        )
          took.push(c.u);
      }
    cross += took.length;
  }
  group(wb, -dir * 0.9, dir, 0.3, 5, 0.32, true, 0.2, 0.4, 0);
  group(wa, dir * 0.88, -dir, 0.27, 5, 0.26, true, 0.18, 0.4, 1);
  const edgeB = dir > 0 ? ob.u1 : ob.u0,
    edgeA = dir > 0 ? oa.u0 : oa.u1;
  const [bx, bz] = gnd(wb, edgeB, dF),
    ub = proj(wa, bx, H(bx, bz), bz)[0];
  const open3 = dir > 0 ? [-0.92, Math.max(-0.6, edgeA - 0.3)] : [Math.min(0.6, edgeA + 0.3), 0.92];
  group(
    wa,
    clamp((ub + edgeA) / 2, open3[0] + 0.15, open3[1] - 0.15),
    dir,
    0.22,
    4,
    0.2,
    false,
    0.17,
    0.9,
    2,
    0.45,
    open3,
  );
  let extra = 0;
  for (const C of marks) {
    if (C.used || extra >= 2) continue;
    const w = Math.abs(proj(wb, C.x, H(C.x, C.z), C.z)[0]) < Math.abs(proj(wa, C.x, H(C.x, C.z), C.z)[0]) ? wb : wa,
      q = proj(w, C.x, H(C.x, C.z), C.z);
    if (Math.abs(q[0]) > 1.05 || clusters.some((c) => Math.hypot(c.x - C.x, c.z - C.z) < 0.6)) continue;
    const d0 = clamp(q[2], depthAt(w, q[0], -1.15), dF - 1.5);
    let got = 0;
    for (let i = 0; i < 10 && got < 3; i++)
      if (
        one(
          w,
          q[0] + (R.g() * 0.12) / (d0 * w.tw),
          d0 + R.g() * 0.3,
          Math.max(0.1, (q[1] + 1) / 2 + 0.08) + (got ? R.range(0, 0.06) : 0.1),
          forms.length ? SETS[2][got] : null,
          0.06,
          { keep: 0.3 },
        )
      )
        got++;
    if (got) {
      extra++;
      clusters.push({ x: C.x, z: C.z, k: 0.4, got });
    }
  }
  stats.huntFore = spots.length;
  stats.cross = cross;
  stats.rise = report.join('/');
  stats.live = !!Z.HV.live;
  return clusters;
}

export function shotEdges(K) {
  const { env, H, R, P, put, pickA, proj, makeView, room, routeD, kept, ok, foreCap, Z, stats, quiet } = K;
  let got = 0;
  const spots = [];
  for (const id in env.moves || {}) {
    if ((Z && Z.HV.id === id) || K.skip?.has(id)) continue;
    const mv = env.moves[id].map(makeView);
    if (!mv.length) continue;
    const w = mv[mv.length >> 1],
      f = proj(w, w.fox[0], H(w.fox[0], w.fox[2]), w.fox[2]);
    if (f[2] < 3 || f[2] > 40) continue;
    const fw = f[2] * w.tw,
      sc = clamp(fw / 3, 0.8, 1.8),
      wide = fw > 5.5;
    const main = f[0] > 0 ? -1 : 1;
    const groups = [
      [main, 0.86, 1.15, 9],
      [main, 0.66, 0.6, 4],
      [-main, 0.9, 0.9, 7],
    ];
    for (const [sd, uc, hk, n] of groups) {
      let best = null,
        bs = 0;
      for (let i = 0; i < 24; i++) {
        const u = sd * (uc + R.g() * 0.06),
          d = f[2] + (i % 3 === 2 && !(w.fov < 0.4 && fw < 4.5) ? -R.range(2.5, f[2] * 0.4) : R.range(1.5, 9) * sc);
        const [x, z] = gnd(w, u, d),
          y = H(x, z),
          q = proj(w, x, y, z);
        if (q[1] < -1.05 || q[1] > 0.3 || routeD(x, z) < 1.5 || kept(x, z, 0.5) || !ok(x, z)) continue;
        if ((Z && Z.out(x, y, z, 0.3, 0.5) < 9) || (K.claim && K.claim(x, y, z, 3))) continue;
        if (spots.some((p) => Math.hypot(p[0] - x, p[1] - z) < 1.2 * sc)) continue;
        if (hiddenBy(H, w, u, d, y, Math.max(3, d - 10)) > 0.15) continue;
        const front = d < f[2];
        const rm = Math.min(front ? 0.4 * sc : room(x, y, z, 0.6), foreCap(x, y, z, 2));
        const s = Math.min(rm, 0.7 * sc) * R.range(0.7, 1.2);
        if (rm > 0.2 && s > bs) {
          bs = s;
          best = { u, d, front, rm };
        }
      }
      if (!best) continue;
      const top = (wide ? 0.75 : 0.55) * hk * (best.front ? 0.7 : 1),
        cnt = Math.round(n * Math.min(1.5, P.edges) * (wide ? 1.3 : 1));
      for (let k = 0; k < cnt * 2 && k < 30; k++) {
        if (k >= cnt && R() < 0.5) continue;
        const core = k < cnt * 0.5,
          spread = core ? 0.25 : 0.7;
        const du = ((R.g() * spread - (core ? 0 : 0.3)) * sc) / (best.d * w.tw);
        const u = best.u + sd * du,
          d = best.d + R.g() * spread * 1.5 * sc;
        const [x, z] = gnd(w, u, d),
          y = H(x, z);
        if (routeD(x, z) < Math.max(1.2, P.clear) || kept(x, z, 0.3) || !ok(x, z)) continue;
        if (Z && Z.out(x, y, z, 0.3, 0.5) < 9) continue;
        const want = top * (core ? R.range(0.8, 1.15) : R.range(0.45, 0.8));
        const h = Math.min(want, best.front ? 9 : room(x, y, z, want) * 0.95, foreCap(x, y, z, 2));
        if (h < 0.14) continue;
        const g =
            !best.front && (k === 0 || k === 3) && h > 0.35 && pickA('tangle', h)
              ? 'tangle'
              : k === 1 && h > 0.2 && h < 0.6 && pickA('brush', h)
                ? 'brush'
                : h < 0.16
                  ? 'mat'
                  : h < 0.28
                    ? 'stalk'
                    : core
                      ? 'tuft'
                      : 'fray',
          A = pickA(g, h);
        const s = clamp(h / A.top, 0.7, 1.5),
          sy = clamp(h / (A.top * s), 0.75, 1.3),
          v = R.range(0.92, 1.1);
        if (put(g, x, z, { A, s, sy, force: true, edge: true, tint: [v, v, v * 0.97] })) {
          got++;
          spots.push([x, z]);
        }
      }
    }
  }
  stats.edges2 = got;
}

export function shotFore(K) {
  const { env, H, R, P, put, pickA, proj, makeView, routeD, ok, Z, stats, windAx = 0.6 } = K;
  let got = 0;
  const centres = [];
  for (const id in env.moves || {}) {
    if (Z && Z.HV.id === id) continue;
    const cl = K.keptC && K.closeIds.has(id),
      kept = cl ? K.keptC : K.kept,
      foreCap = cl ? K.foreCapC : K.foreCap;
    const mv = env.moves[id].map(makeView);
    if (!mv.length) continue;
    const w = mv[mv.length >> 1],
      f = proj(w, w.fox[0], H(w.fox[0], w.fox[2]), w.fox[2]);
    if (f[2] < 3 || f[2] > 40) continue;
    const fw = f[2] * w.tw,
      sc = clamp(fw / 3, 0.8, 1.7),
      nz = nearZone(w.fov, f[2]);
    const way = Math.cos(windAx) * w.r[0] + Math.sin(windAx) * w.r[2] >= 0 ? 1 : -1;
    const main = f[0] > 0 ? -1 : 1;
    const plan = [
      [main * R.range(0.6, 0.85), 1, 6],
      [-main * R.range(0.65, 0.9), 0.65, 4],
    ];
    for (const [uc, k, n] of plan) {
      let best = null,
        bs = 0;
      for (let i = 0; i < 40; i++) {
        const u = uc + R.g() * 0.12,
          yv = lerp(-0.98, Math.min(-0.7, f[1] - 0.15), R() ** 1.5);
        let d = 0,
          x = 0,
          z = 0,
          y = 0;
        for (let dd = Math.max(3.5, nz + 0.6); dd < f[2] - 1.2; dd += 0.2) {
          [x, z] = gnd(w, u, dd);
          y = H(x, z);
          if (proj(w, x, y, z)[1] > yv) {
            d = dd;
            break;
          }
        }
        if (!d || routeD(x, z) < 1.3 || kept(x, z, 0.4) || !ok(x, z)) continue;
        if (Z && Z.out(x, y, z, 0.3, 0.4) < 9) continue;
        if (centres.some((p) => Math.hypot(p[0] - x, p[1] - z) < 1.0 * sc)) continue;
        const c = foreCap(x, y, z, 0.6 * sc) + 0.04;
        const s = Math.min(c, 0.4 * sc) * R.range(0.7, 1.2);
        if (c > 0.12 && s > bs) {
          bs = s;
          best = { x, z, c };
        }
      }
      if (!best) continue;
      centres.push([best.x, best.z]);
      const tele = w.fov < 0.4 && fw < 4.5,
        top = Math.min(best.c, (0.2 + 0.25 * k) * sc * (tele ? 0.8 : 1)),
        cnt = Math.round(n * Math.min(1.5, P.fore) * (tele ? 0.6 : 1));
      let m = 0;
      for (let j = 0; j < cnt * 3 && m < cnt; j++) {
        const core = m < Math.ceil(cnt * 0.45),
          t = (core ? R.g() * 0.13 : (R() < 0.75 ? 1 : -0.6) * way * R.range(0.2, 0.35 + 0.35 * k)) * sc,
          e = R.g() * (core ? 0.25 : 0.5) * sc;
        const x = best.x + w.r[0] * t + w.hx * e,
          z = best.z + w.r[2] * t + w.hz * e,
          y = H(x, z);
        if (
          proj(w, x, y, z)[2] < nz + 0.3 ||
          routeD(x, z) < 1.2 ||
          kept(x, z, 0.3) ||
          !ok(x, z) ||
          (Z && Z.out(x, y, z, 0.3, 0.4) < 9)
        )
          continue;
        const want = Math.max(0.1, top * (core ? (m ? R.range(0.6, 1.0) : 1) : R.range(0.35, 0.7)));
        const h = Math.min(want, foreCap(x, y, z, want) + 0.04);
        if (h < 0.09) continue;
        const g =
            tele && h >= 0.17
              ? 'fray'
              : m === cnt - 1 && h > 0.15
                ? 'forb'
                : h < 0.17
                  ? 'mat'
                  : h < 0.32
                    ? 'stalk'
                    : core
                      ? 'tuft'
                      : 'fray',
          A = pickA(g, h);
        const s = clamp(h / A.top, 0.7, 1.5),
          sy = clamp(h / (A.top * s), 0.7, 1.3),
          v = R.range(0.9, 1.12);
        if (
          put(g, x, z, {
            A,
            s,
            sy,
            force: true,
            edge: true,
            blur: tele ? 1 : 0,
            sink: -0.015,
            rot: windAx + R.g() * 0.6,
            tint: [v, v, v * 0.97],
          })
        ) {
          m++;
          got++;
        }
      }
    }
  }
  stats.fore = got;
}

export function scatterLitter(K) {
  const { env, H, P, proj, makeView, routeD, kept, ok, src, N, Z, stats, windAz, seed, clusters = [] } = K;
  const R = rng(seed * 131 + 17),
    amt = P.debris;
  const imp = env.impact || [0, 0];
  const L = [];
  for (const id in env.moves || {}) {
    const mv = env.moves[id];
    if (!mv?.length) continue;
    const n = Math.min(mv.length, 5);
    for (let i = 0; i < n; i++) {
      const w = makeView(mv[Math.round((i * (mv.length - 1)) / Math.max(1, n - 1))]);
      const q = proj(w, w.fox[0], w.fox[1], w.fox[2]);
      if (q[2] > 2 && q[2] < 45) L.push({ w, d: q[2], id, fy: q[1] });
    }
  }
  if (!L.length) return [];
  const mpp = (x, y, z) => {
    let b = 1e9;
    for (const l of L) {
      const q = proj(l.w, x, y, z);
      if (q[2] < 1.5 || q[2] > l.d + 14 || Math.abs(q[0]) > 1.08 || q[1] < -1.05 || q[1] > 0.6) continue;
      b = Math.min(b, (q[2] * l.w.th) / 540);
    }
    return b > 0.012 ? 0 : b;
  };
  const free = (x, z) => routeD(x, z) > 0.55 && Math.hypot(x - imp[0], z - imp[1]) > 1.3 && !kept(x, z, 0) && ok(x, z);
  const wx = Math.cos(windAz),
    wz = Math.sin(windAz);
  const cells = new Map();
  let total = 0;
  const CAP = 26000 * Math.min(1.5, amt);
  const cellAt = (x, z) => {
    const k = Math.floor(x / 1.0) * 4096 + Math.floor(z / 1.0);
    let c = cells.get(k);
    if (!c) cells.set(k, (c = { F: new Fibers(256), n: 0 }));
    return c;
  };
  const settle = (x, z, s) => {
    let y = H(x, z);
    for (let i = 0; i < 3; i++) {
      const a = R() * TAU,
        r = 0.25 * s,
        px = x + Math.cos(a) * r,
        pz = z + Math.sin(a) * r,
        py = H(px, pz);
      if (py < y - 0.004) {
        x = px;
        z = pz;
        y = py;
      }
    }
    return [x, z];
  };
  const calmAt = (x, y, z) => {
    if (!Z) return 1;
    let c = 1;
    for (const w of [Z.va, Z.vb]) {
      const q = proj(w, x, y, z);
      if (q[2] < 1 || Math.abs(q[0]) > 1.1 || q[1] < -1.1) continue;
      if (q[2] > Z.dF - 0.8)
        c = Math.min(
          c,
          q[2] > Z.dF + 1.5 ? lerp(0.12, 0.5, sstep(0.3, 1.0, Math.abs(q[0]))) * (q[2] > Z.dF + 7 ? 0.6 : 1) : 0.4,
        );
    }
    return c;
  };
  const drop = (kind, x, z, a, o = {}) => {
    if (total > CAP || !free(x, z)) return false;
    const y = H(x, z),
      m = mpp(x, y, z);
    if (!m) return false;
    if (!o.keep && R() > calmAt(x, y, z)) return false;
    if (
      kind === 'stubs' &&
      Z &&
      (Z.cap(x, y, z, 0.05, 0.2) < 0.08 || proj(Z.va, x, y, z)[2] < nearZone(Z.va.fov, Z.dF))
    )
      kind = 'straw';
    const s = clamp(m / 0.0018, 1, 2.0) * (o.s || 1);
    if (
      m > 0.004 &&
      (kind === 'seeds' ||
        kind === 'scales' ||
        kind === 'needles' ||
        kind === 'catkin' ||
        kind === 'leaf' ||
        kind === 'plumes')
    ) {
      if (R() < 0.75) return false;
      kind = kind === 'seeds' ? 'straw' : 'twig';
    }
    const c = cellAt(x, z),
      kit = litterKit(c.F, R, H, s),
      n0 = c.F.n;
    if (kind === 'needles') kit.needles(x, z);
    else if (kind === 'seeds') kit.seeds(x, z, a, R.int(3, 7));
    else if (kind === 'twig' && o.L) kit.twig(x, z, a, o.L * s, o.trio, o.big);
    else kit[kind](x, z, a);
    total += c.F.n - n0;
    c.n++;
    return true;
  };
  const pick = (mix) => {
    let t = 0;
    for (const k in mix) t += mix[k];
    let u = R() * t;
    for (const k in mix) {
      u -= mix[k];
      if (u <= 0) return k;
    }
    return 'straw';
  };
  const MIX = {
    grass: { straw: 2.5, seeds: 3.5, fallen: 0.8, stubs: 0.7 },
    birch: { scales: 5, catkin: 1.2, twig: 0.6, bark: 0.6 },
    wood: { twig: 2.5, leaf: 1.2, seeds: 1.2, straw: 1.5, bark: 0.5, plumes: 0.6 },
    tree: { twig: 2, bark: 2.5, catkin: 1.5, scales: 2, leaf: 0.6 },
    conifer: { needles: 5, twig: 2, bark: 0.8 },
    log: { bark: 4, twig: 2.5, scales: 1.5 },
    drift: {
      seeds: 2.5,
      scales: 2,
      straw: 2.5,
      bark: 0.6,
      twig: 0.6,
      leaf: 0.3,
      catkin: 0.6,
      fallen: 0.4,
      plumes: 0.5,
    },
    woody: { twig: 1.4, bark: 0.8, catkin: 1, scales: 3, leaf: 0.4, straw: 1 },
  };
  const drift = (x, z, mix, n, len, wid, o = {}) => {
    const a = o.a ?? windAz + R.g() * 0.35,
      ca = Math.cos(a),
      sa = Math.sin(a);
    const knots = [0];
    for (let i = R.int(1, 3); i > 0; i--) knots.push(R() * 0.8);
    const dom = pick(mix);
    for (let i = 0; i < n; i++) {
      const t = R() < 0.7 ? knots[(R() * R() * knots.length) | 0] + R.g() * 0.08 : -Math.log(1 - R() * 0.95) * 0.4;
      const al = t * len,
        ac = R.g() * wid * (0.6 + Math.max(0, t));
      let px = x + ca * al - sa * ac,
        pz = z + sa * al + ca * ac;
      if (R() < 0.5) [px, pz] = settle(px, pz, o.s || 1);
      const kind = R() < 0.35 ? dom : pick(mix);
      drop(kind, px, pz, R() < 0.6 ? a + R.g() * 0.6 : R() * TAU, o);
    }
  };
  const order = [...new Set(L.map((l) => l.id))].sort((p, q) => (Z && q === Z.HV.id) - (Z && p === Z.HV.id));
  const done = [];
  const spaced = (x, z, r) => !done.some((p) => Math.hypot(p[0] - x, p[1] - z) < r);
  for (const C of clusters) {
    const n = Math.round((5 + 9 * C.k) * amt),
      deep = Math.atan2(Z.va.hz, Z.va.hx) + R.g() * 0.3;
    drift(C.x + Z.va.hx * 0.5, C.z + Z.va.hz * 0.5, MIX.grass, n, 0.8 + 0.6 * C.k, 0.15, { keep: 1, a: deep });
    if (C.k > 0.4) {
      const ix = C.x + Z.va.hx * 1.2,
        iz = C.z + Z.va.hz * 1.2;
      drift(ix, iz, MIX.woody, Math.round(3 + 4 * C.k), 0.7, 0.15, { keep: 1, a: deep });
    }
    done.push([C.x, C.z]);
  }
  if (Z && amt > 0) {
    const big = [];
    const show = (w, u, yv) => {
      let m = -9;
      for (let d = Math.max(2.5, Z.dF * 0.4); d < Z.dF - 1.1; d += 0.08) {
        const [x, z] = gnd(w, u, d),
          q = proj(w, x, H(x, z), z);
        if (q[1] > m) {
          m = q[1];
          if (m > yv && d > nearZone(w.fov, Z.dF)) return [x, z];
        }
      }
      return null;
    };
    const kinds = ['twig', 'dryLeaf', 'drift5', 'cane', 'twig', 'drift5', 'dryLeaf', 'cane'];
    let ki = 0;
    for (const w of [Z.vb, Z.va]) {
      const fy = proj(w, w.fox[0], H(w.fox[0], w.fox[2]), w.fox[2])[1];
      const near3 = clusters.filter((c) => Math.abs(proj(w, c.x, H(c.x, c.z), c.z)[0]) < 1.1);
      let got = 0;
      const want = Math.round(4 * Math.min(1.5, amt));
      for (let i = 0; i < 80 && got < want; i++) {
        let u;
        if (near3.length && i % 3 !== 2) {
          const c = near3[i % near3.length],
            cu = proj(w, c.x, H(c.x, c.z), c.z)[0];
          u = cu + (c.inward || -Math.sign(cu) || 1) * R.range(0.15, 0.6);
        } else u = R.range(-0.9, 0.9);
        if (Math.abs(u) > 0.95) continue;
        const p = show(w, u, lerp(-0.93, Math.max(-0.85, fy - 0.04), R()));
        if (!p) continue;
        const [x, z] = p;
        if (
          big.some((b) => {
            const q = proj(w, b[0], H(b[0], b[1]), b[1]),
              e = proj(w, x, H(x, z), z);
            return Math.abs(q[0] - e[0]) < 0.3 && Math.abs(q[1] - e[1]) < 0.14;
          })
        )
          continue;
        const kind = kinds[ki % kinds.length];
        const a = Math.atan2(w.r[2], w.r[0]) + (R() < 0.5 ? 0 : Math.PI) + R.g() * 0.7;
        if (
          drop(
            kind,
            x,
            z,
            a,
            kind === 'twig' ? { keep: 1, L: R.range(0.14, 0.22), trio: ki % 4 ? 0 : 3, big: 1 } : { keep: 1, s: 1 },
          )
        ) {
          big.push(p);
          got++;
          ki++;
        }
      }
    }
    stats.bigLitter = big.length;
  }
  const near = src.filter((s) => Math.hypot(s.x - imp[0], s.z - imp[1]) < 30);
  for (const s of near) {
    const y = H(s.x, s.z);
    s.m = mpp(s.x, y, s.z) || mpp(s.x + wx * 1.5, y, s.z + wz * 1.5);
  }
  near.sort((p, q) => (p.m || 9) - (q.m || 9));
  const shed = [];
  for (const s of near) {
    if (!s.m) continue;
    const big = s.kind === 'tree' || s.kind === 'conifer' || s.kind === 'log';
    if (
      !big &&
      (shed.some((p) => Math.hypot(p[0] - s.x, p[1] - s.z) < 1.0) ||
        clusters.some((c) => Math.hypot(c.x - s.x, c.z - s.z) < 0.8))
    )
      continue;
    shed.push([s.x, s.z]);
    const k = clamp(0.003 / s.m, 0.4, 1.3) * amt,
      sc = clamp(s.m / 0.0016, 1, 2.6);
    if (big) {
      const r0 = (s.r || 0.2) + 0.2;
      drift(s.x + wx * r0, s.z + wz * r0, MIX[s.kind], Math.round(16 * k), 2.5, 0.5, { s: 1 });
      for (let i = 0; i < 5 * k; i++) {
        const a = R() * TAU,
          d = r0 + Math.abs(R.g()) * 1.2;
        drop(pick(MIX[s.kind]), s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, R() * TAU);
      }
    } else {
      const rich = 0.4 + R() * 1.2;
      drift(
        s.x + wx * 0.1,
        s.z + wz * 0.1,
        MIX[s.kind],
        Math.round((3 + 7 * Math.min(1, s.h * 1.6)) * k * rich),
        (0.5 + s.h * 1.5) * Math.sqrt(sc),
        0.12 * sc,
      );
    }
  }
  const srcNear = (x, z) => {
    let b = null,
      bd = 12;
    for (const s of near) {
      const dx = x - s.x,
        dz = z - s.z,
        al = dx * wx + dz * wz,
        d = Math.hypot(dx, dz) * (al > 0 ? 0.7 : 1.3);
      if (d < bd) {
        bd = d;
        b = s;
      }
    }
    return b;
  };
  for (const id of order) {
    const ls = L.filter((l) => l.id === id),
      l0 = ls[ls.length >> 1];
    const m0 = (l0.d * l0.w.th) / 540,
      sc = clamp(m0 / 0.0016, 1, 2.6),
      close = m0 < 0.0022;
    const want = Math.round((close ? 8 : 5) * amt);
    let got = 0;
    for (let i = 0; i < want * 8 && got < want; i++) {
      const l = ls[i % ls.length],
        w = l.w;
      let u = R.range(-1, 1);
      if (close && i % 5 >= 4) u = Math.sign(u) * R.range(0.3, 1);
      const yv =
        i % 5 < (close ? 4 : 3)
          ? lerp(close ? -0.92 : -0.97, l.fy - 0.06, R())
          : lerp(l.fy + 0.05, l.fy + 0.4, R() * R() * 0.6 + R() * 0.4);
      let d = 0,
        x = 0,
        z = 0;
      for (let dd = Math.max(3, l.d * 0.4); dd < l.d + 10; dd += 0.3) {
        [x, z] = gnd(w, u, dd);
        if (proj(w, x, H(x, z), z)[1] > yv) {
          d = dd;
          break;
        }
      }
      if (!d || !free(x, z) || !spaced(x, z, (close ? 0.55 : 0.8) * sc)) continue;
      const y = H(x, z),
        e = 0.6 * sc,
        hol = (H(x + e, z) + H(x - e, z) + H(x, z + e) + H(x, z - e)) / 4 - y;
      const calm = N.simplex2(x / (3 * sc) + 71, z / (3 * sc));
      if (R() > 0.55 + calm * 0.8 + hol * 15) continue;
      done.push([x, z]);
      got++;
      const s = srcNear(x, z),
        mix =
          close && got % 4 === 1
            ? MIX.birch
            : s
              ? s.kind === 'grass'
                ? R() < 0.6
                  ? MIX.grass
                  : MIX.drift
                : MIX[s.kind]
              : R() < 0.5
                ? MIX.woody
                : MIX.drift;
      const n = Math.round(R.logn(close ? 7 : 5, 0.5, 3, 12));
      const gx = H(x + e, z) - H(x - e, z),
        gz = H(x, z + e) - H(x, z - e);
      let a = windAz + R.g() * 0.4;
      if (Math.hypot(gx, gz) > 0.08 * e) {
        let c = Math.atan2(gx, -gz);
        if (Math.cos(c - a) < 0) c += Math.PI;
        a = Math.atan2(Math.sin(a) + Math.sin(c), Math.cos(a) + Math.cos(c));
      }
      const keep = close ? 1 : 0;
      if (close) a = Math.atan2(w.hz, w.hx) + R.g() * 0.6;
      drift(x, z, mix, keep && d > l.d ? Math.ceil(n * 0.5) : n, R.range(0.3, 0.6) * sc, R.range(0.06, 0.12) * sc, {
        a,
        keep,
      });
      if (mix === MIX.birch) drop('twig', x, z, a + R.g() * 0.8, { L: R.range(0.1, 0.16), keep, trio: 3 });
      else if (R() < 0.2)
        drop('twig', x + R.g() * 0.2 * sc, z + R.g() * 0.2 * sc, a + R.g() * 0.5, { L: R.range(0.1, 0.18), keep });
      for (let k = R.int(0, 1); k > 0; k--) drop(pick(mix), x + R.g() * 0.7 * sc, z + R.g() * 0.9 * sc, R() * TAU);
    }
  }
  const out = [];
  for (const c of cells.values()) {
    if (!c.F.n) continue;
    let x = 0,
      y = 0,
      z = 0;
    const d = c.F.d,
      n = c.F.n;
    for (let i = 0; i < n; i++) {
      x += d[i * 18];
      y += d[i * 18 + 1];
      z += d[i * 18 + 2];
    }
    out.push({ F: c.F, x: x / n, y: y / n, z: z / n });
  }
  stats.debris = total;
  stats.debrisCells = out.length;
  return out;
}
