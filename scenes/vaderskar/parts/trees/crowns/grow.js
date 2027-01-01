import {
  rng,
  hash,
  clamp,
  sat,
  mix,
  ss,
  vnoise3,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  perp,
  rot,
  cone,
  ortho,
  lerp3,
  quatFrom,
  qrot,
  TreeBuilder,
} from '../gen/util.js';
import { Skeleton, toward, finish, pruneBare } from '../gen/broadleaf-grow.js';

const UP = [0, 1, 0],
  TAU = Math.PI * 2,
  GOLD = 2.39996323;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const horiz = (v) => {
  const l = Math.hypot(v[0], v[2]);
  return l < 1e-5 ? [1, 0, 0] : [v[0] / l, 0, v[2] / l];
};
const jit = (R, d, a) => norm([d[0] + R.g() * a, d[1] + R.g() * a, d[2] + R.g() * a]);

export const seedOf = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h | 0;
};

export const profile = (xm, a, b) => (u) => {
  const x = clamp(1 - u, 0, 1);
  return x < xm ? Math.pow(x / xm, a) : 1 - b * Math.pow((x - xm) / (1 - xm), 1.5);
};

export const curve = (P) => (u) => {
  if (u <= P[0][0]) return P[0][1];
  for (let i = 1; i < P.length; i++)
    if (u <= P[i][0]) return mix(P[i - 1][1], P[i][1], (u - P[i - 1][0]) / (P[i][0] - P[i - 1][0]));
  return P[P.length - 1][1];
};

function charPlan(S, R, side) {
  const rag = S.rag ?? 0.8,
    nS = S.steps || R.i(3, 5),
    flanks = [];
  for (let f = 0; f < 4; f++) {
    const cuts = [0];
    for (let i = 1; i < nS; i++) cuts.push((i + R.r(-0.3, 0.3)) / nS);
    cuts.push(1.2);
    const seg = [];
    let prev = R() < 0.5 ? 1 : -1;
    for (let i = 0; i < nS; i++) {
      if (R() < 0.75) prev = -prev;
      seg.push({ u0: cuts[i], u1: cuts[i + 1], k: 1 + prev * R.r(0.1, 0.3) * rag, slope: R.r(-0.25, 0.25) * rag });
    }
    flanks.push({ a: side + (f * TAU) / 4, seg });
  }
  const mark = ([u, h, k, s]) => ({ u, h, k, a: Math.abs(s) === 1 ? side + (s < 0 ? Math.PI : 0) : s });
  const bites = (S.bites || []).map(mark),
    arms = (S.arms || []).map(mark);
  const segAt = (F, u) => {
    for (const s of F.seg) if (u < s.u1) return s;
    return F.seg[F.seg.length - 1];
  };
  const reach = (a, u) => {
    let f = 0,
      w = 0;
    for (const F of flanks) {
      const c = Math.cos(a - F.a);
      if (c > 0) {
        const s = segAt(F, u);
        f += (s.k + s.slope * ((u - s.u0) / (s.u1 - s.u0) - 0.5)) * c * c;
        w += c * c;
      }
    }
    let k = w ? mix(1, f / w, 1 - 0.6 * ss(0.75, 1, u)) : 1;
    for (const b of bites) {
      const d = Math.abs(u - b.u) / b.h;
      if (d < 1.4) k *= 1 - b.k * (1 - ss(0.6, 1.4, d)) * ss(-0.3, 0.5, Math.cos(a - b.a));
    }
    for (const b of arms) {
      const d = (u - b.u) / b.h;
      if (d > -2.5 && d < 2.5) k *= 1 + b.k * Math.exp(-d * d) * ss(-0.2, 0.7, Math.cos(a - b.a));
    }
    return k;
  };
  const lost = (a, u) => {
    let p = 0;
    for (const b of bites) {
      const d = Math.abs(u - b.u) / b.h;
      if (d < 1) p = Math.max(p, b.k * 1.3 * ss(-0.2, 0.5, Math.cos(a - b.a)));
    }
    return p;
  };
  return { reach, lost };
}

function limbAE(R, p0, o) {
  const n = o.n || clamp(Math.round(o.len / 0.35), 3, 9),
    st = o.len / n;
  const e0 = o.e0,
    e1 = o.e1 ?? e0,
    em = o.em ?? (e0 + e1) / 2,
    tm = o.tm ?? 0.5,
    wob = o.wob ?? 0.08,
    bend = o.bend || 0;
  let az = o.az,
    de = 0,
    [x, y, z] = p0;
  const pts = [[x, y, z]];
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    let el = t < tm ? mix(e0, em, ss(0, tm, t)) : mix(em, e1, ss(tm, 1, t));
    de = de * 0.5 + R.r(-1, 1) * wob;
    el = clamp(el + de, -1.5, 1.55);
    az += R.r(-1, 1) * wob * 1.4 + bend / n;
    if (o.wind) az += wrap(-az) * Math.min(1, (o.wind * (0.5 + t)) / n);
    const c = Math.cos(el);
    x += Math.cos(az) * c * st;
    y += Math.sin(el) * st;
    z += Math.sin(az) * c * st;
    if (y < (o.floor ?? 0.25)) y = o.floor ?? 0.25;
    pts.push([x, y, z]);
  }
  return pts;
}

function limbTo(R, a, b, o = {}) {
  const d = sub(b, a),
    L = len(d) || 1e-3,
    dn = mul(d, 1 / L),
    n = o.n || clamp(Math.ceil(L / (o.seg || 0.4)), 3, o.maxN || 10);
  const side = ortho(R.dir(), dn),
    bow = o.bow ?? 0.08,
    sw = (o.sw ?? 0.06) * R.g(),
    wob = o.wob ?? 0.03,
    kink = o.kink || 0;
  let c1;
  if (o.d0) c1 = mad(a, norm(o.d0), L * (o.lead ?? 0.4));
  else c1 = mad(a, d, 0.4);
  c1 = mad(mad(c1, UP, bow * L * 2), side, sw * L * 2);
  const c2 = o.d1 ? mad(b, norm(o.d1), -L * 0.3) : mad(mad(a, d, 0.75), UP, bow * L);
  const out = [];
  let w = [0, 0, 0];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      s = 1 - t;
    const p = [0, 1, 2].map((k) => s * s * s * a[k] + 3 * s * s * t * c1[k] + 3 * s * t * t * c2[k] + t * t * t * b[k]);
    if (i && i < n) {
      w = mad(mul(w, 0.5), R.dir(), wob * Math.min(L, 4) * 0.6);
      if (kink && R() < 0.3) w = mad(w, R.dir(), kink * Math.min(L, 4));
      const e = Math.sin(t * Math.PI);
      p[0] += w[0] * e;
      p[1] += w[1] * e;
      p[2] += w[2] * e;
    }
    out.push(p);
  }
  return out;
}

function measure(cands, mods, B) {
  let H = 0.5,
    cx = 0,
    cz = 0,
    cw = 0;
  const pts = [];
  for (const c of cands)
    for (const t of mods[c.mod].parts) {
      const q = qrot(c.q, t.c),
        x = c.p[0] + q[0] * c.scale,
        y = c.p[1] + q[1] * c.scale,
        z = c.p[2] + q[2] * c.scale,
        r = t.r * c.scale,
        w = t.sil * c.scale * c.scale;
      H = Math.max(H, y + r);
      cx += x * w;
      cz += z * w;
      cw += w;
      pts.push(x, y, z, r, w);
    }
  let Hw = 0;
  for (const b of B) if (!b.drop) for (const p of b.pts) Hw = Math.max(Hw, p[1]);
  cx /= cw || 1;
  cz /= cw || 1;
  const ds = [];
  for (let i = 0; i < pts.length; i += 5) ds.push(Math.hypot(pts[i] - cx, pts[i + 2] - cz) + pts[i + 3] * 0.5);
  ds.sort((a, b) => a - b);
  return { H: Math.max(H, Hw), Hf: H, cr: ds[Math.floor(ds.length * 0.92)] || 1, cx, cz, pts };
}

function limbCurve(R, a, b, o) {
  const d = sub(b, a),
    L = len(d) || 1e-3,
    az = Math.atan2(d[2], d[0]),
    el = Math.asin(clamp(d[1] / L, -1, 1));
  const n = o.n || clamp(Math.round(L / 0.4), 3, 9);
  const pts = limbAE(R, a, {
    az,
    len: L,
    n,
    e0: el + (o.d0 || 0),
    em: el + (o.dm || 0),
    e1: el + (o.d1 || 0),
    tm: o.tm ?? 0.5,
    wob: o.wob ?? 0.08,
    bend: o.bend || 0,
    floor: -5,
  });
  const err = sub(b, pts[n]);
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    pts[i] = mad(pts[i], err, t * (0.6 + 0.4 * t));
  }
  if (o.kink) {
    for (let k = 0; k < 2; k++)
      if (R() < 0.7) {
        const c = R.r(0.25, 0.75),
          off = mul(ortho(R.dir(), norm(d)), o.kink * L * R.r(0.5, 1.2));
        for (let i = 1; i < n; i++) {
          const t = i / n,
            w = t < c ? t / c : (1 - t) / (1 - c);
          pts[i] = mad(pts[i], off, w);
        }
      }
  }
  return pts;
}
const longTail = (R, v = 0.35) => clamp(Math.exp(R.g() * v), 0.45, 2.2);
const pair = (v, u, d) => (v == null ? d : Array.isArray(v) ? mix(v[0], v[1], u) : v);

function envMask(stems, envC, envR, y0, y1, RAD, H) {
  const cs = 0.3,
    ext = RAD * 2.6 + 1,
    n = Math.ceil((2 * ext) / cs),
    m = Math.ceil((H * 1.2) / cs) + 2;
  const M = [new Uint8Array(n * m), new Uint8Array(n * m)];
  for (const st of stems) {
    const a0 = y0 ?? st.base,
      a1 = y1 ?? st.crownTop;
    for (let j = Math.max(0, Math.floor(a0 / cs)); j < m && (j + 0.5) * cs < a1; j++) {
      const y = (j + 0.5) * cs,
        c = envC(st, y);
      for (let v = 0; v < 2; v++) {
        let lo = 0,
          hi = 0;
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * TAU,
            r = envR(st, a, y),
            x = (v ? Math.sin(a) : Math.cos(a)) * r;
          lo = Math.min(lo, x);
          hi = Math.max(hi, x);
        }
        const o = c[v ? 2 : 0];
        for (
          let i = Math.max(0, Math.round((o + lo + ext) / cs));
          i < Math.min(n, Math.round((o + hi + ext) / cs));
          i++
        )
          M[v][j * n + i] = 1;
      }
    }
  }
  let cnt = 0;
  for (const A of M) for (let i = 0; i < A.length; i++) cnt += A[i];
  return { cs, ext, n, m, M, cnt, area: (cnt * cs * cs) / 2, kx: 1, ky: 1 };
}

export function growCrown(kit, K, V, P, seed) {
  const R = rng(seed),
    mods = kit.modules;
  const H = V.height,
    RAD = V.radius * (P.rk ?? 0.8);
  const S = new Skeleton(R);
  const side = P.side ?? 0.6;
  const plan = charPlan(P, rng(seed + 517), side);
  const mkEnv = (e) => (typeof e === 'function' ? e : Array.isArray(e[0]) ? curve(e) : profile(...e));
  const env = mkEnv(P.env);
  const yb = (P.base ?? 0.25) * H,
    span = H - yb;
  const ms = P.ms ?? clamp(0.75 + H * 0.04, 0.8, 1.2);
  const ns = seed & 1023;
  let msK = 1;
  const inset = (P.inset ?? 0.3) * ms;
  const stems = [];
  const lean = (P.lean || 0) * H,
    leanA = P.leanA ?? side;
  const mkStem = (o, i) => {
    const top = o.top * H,
      b = o.b || [0, 0],
      e = o.e || [0, 0];
    const n = clamp(Math.round(top / 0.45), 8, 22),
      pts = [];
    const ph = R() * TAU,
      ph2 = R() * TAU,
      wob = (P.wob ?? 0.012) * H,
      sw = (o.sweep ?? P.sweep ?? 0.01) * H,
      swA = R() * TAU;
    const kinks = [];
    for (let k = 0; k < (P.kinks || 0); k++)
      kinks.push({ t: R.r(0.3, 0.75), a: (P.kinkA || 0.02) * H * R.r(0.6, 1.3), az: R() * TAU });
    const y0 = o.from ? o.from.p[1] : -0.3;
    for (let k = 0; k <= n; k++) {
      const t = k / n,
        y = mix(y0, top, k === 1 && !o.from ? 0.3 / (top + 0.3) : t);
      const tt = sat((y - Math.max(y0, 0)) / (top - Math.max(y0, 0)));
      const f = o.rec ? (1 - Math.exp(-tt * o.rec)) / (1 - Math.exp(-o.rec)) : Math.pow(tt, o.pw ?? P.leanPw ?? 1.3);
      let x = mix(b[0], e[0], f),
        z = mix(b[1], e[1], f);
      const s1 = sw * (1 - Math.exp(-tt * 7)) - sw * 0.6 * tt;
      x += Math.cos(swA) * s1 + wob * Math.sin(tt * 5 + ph) * Math.min(1, tt * 2);
      z += Math.sin(swA) * s1 + wob * Math.sin(tt * 4.3 + ph2) * Math.min(1, tt * 2);
      for (const q of kinks) {
        const g = q.a * ss(q.t - 0.05, q.t + 0.05, tt) * (1 - 0.4 * ss(q.t, 1, tt));
        x += Math.cos(q.az) * g;
        z += Math.sin(q.az) * g;
      }
      pts.push([x, y, z]);
    }
    if (o.from) pts[0] = o.from.p;
    const br = S.add(pts, o.from ? o.from.b.i : -1, o.from ? o.from.t : 0, o.from ? 1 : 0, { keep: true, stem: true });
    const st = {
      ...o,
      i,
      b: br,
      top,
      y0,
      crownTop: o.ctop * H,
      r: (o.r ?? 1) * RAD,
      base: o.base != null ? o.base * H : Math.max(yb, y0 + 0.2),
      tone: (o.tone || 0) + R.g() * (P.stemTone ?? 0.1),
      env: o.env ? mkEnv(o.env) : env,
    };
    st.at = (y) => S.at(br, S.tAtY(br, y)).p;
    st.ax = [];
    for (let k = 0; k <= 16; k++) st.ax.push(st.at(mix(st.base, st.crownTop, k / 16)));
    stems.push(st);
    return st;
  };
  const lx = Math.cos(leanA) * lean,
    lz = Math.sin(leanA) * lean;
  const lead = P.lead ?? 0.93;
  const spec = P.stems || [{ top: 1 }];
  spec.forEach((o, i) => {
    const top = o.top * (o.lead ?? lead);
    if (o.fork != null) {
      const par = stems[o.of || 0],
        t = S.tAtY(par.b, o.fork * H),
        p = S.at(par.b, t).p;
      mkStem(
        {
          ...o,
          top,
          ctop: o.top,
          from: { b: par.b, t, p },
          b: [p[0], p[2]],
          e: [(o.x || 0) * RAD + lx, (o.z || 0) * RAD + lz],
          rec: o.rec ?? 2.2,
        },
        i,
      );
    } else {
      const bx = (o.bx ?? (o.x || 0) * 0.12) * RAD,
        bz = (o.bz ?? (o.z || 0) * 0.12) * RAD;
      mkStem({ ...o, top, ctop: o.top, b: [bx, bz], e: [(o.x || 0) * RAD + lx, (o.z || 0) * RAD + lz] }, i);
    }
  });
  const multi = stems.length > 1;
  const lop = P.lop ?? 0.15;
  const room = (a, u) =>
    clamp((1 + lop * Math.cos(a - side) * (1 - 0.5 * ss(0.5, 1, u))) * plan.reach(a, u), 0.25, 1.7);
  const axisAt = (st, y) => st.ax[Math.round(sat((y - st.base) / (st.crownTop - st.base)) * 16)];
  const shared = P.shared;
  const gAxis = (y) => {
    const f = Math.pow(sat(y / H), P.leanPw ?? 1.3);
    return [lx * f + (P.cx || 0) * RAD, y, lz * f + (P.cz || 0) * RAD];
  };
  const lobes = (P.lobes || []).map(([a, u, h, w, k]) => ({ a: side + a, u, h, w, k }));
  for (let i = 0, n = P.nLobes || 0, a0 = R() * TAU; i < n; i++) {
    a0 += GOLD + R.g() * 0.3;
    lobes.push({
      a: a0,
      u: mix(0.15, 0.85, (i + R()) / n),
      h: R.r(0.1, 0.22),
      w: R.r(0.5, 1.0),
      k: (P.lobeK ?? 0.3) * R.r(0.5, 1.4),
    });
  }
  const lobeAt = (a, u) => {
    let k = 0;
    for (const l of lobes) {
      const du = (u - l.u) / l.h;
      if (du > 2 || du < -2) continue;
      const da = wrap(a - l.a) / l.w;
      k += l.k * Math.exp(-(du * du + da * da));
    }
    return k;
  };
  const envR = (st, a, y) => {
    if (shared) {
      const u = (y - yb) / span;
      if (u > 1) return 0;
      return env(sat(u)) * RAD * clamp(room(a, sat(u)) + lobeAt(a, u), 0.2, 1.8) * (u < 0 ? sat(1 + u * 5) : 1);
    }
    const u = (y - st.base) / (st.crownTop - st.base);
    if (u > 1) return 0;
    const gu = sat((y - yb) / span);
    let k = clamp(room(a, gu) + lobeAt(a, gu), 0.2, 1.8);
    if (multi) {
      const off = Math.hypot(st.e[0], st.e[1]);
      if (off > 0.2) k *= 1 + (P.own ?? 0.25) * Math.cos(a - Math.atan2(st.e[1], st.e[0]));
    }
    return st.env(sat(u)) * st.r * k * (u < 0 ? sat(1 + u * 5) : 1);
  };
  const envC = (st, y) => (shared ? gAxis(y) : axisAt(st, y));
  const outside = (st, p) => {
    const c = envC(st, p[1]),
      dx = p[0] - c[0],
      dz = p[2] - c[2];
    const r = envR(st, Math.atan2(dz, dx), p[1]);
    return Math.hypot(dx, dz) / Math.max(r, 0.15);
  };
  const roofAt = (x) => (P.roof ? H * (1 - P.roof * sat(0.5 - x / (2 * RAD))) : 1e9);
  const limbs = [];
  const addLimb = (o) => {
    o.id = limbs.length;
    o.tone = (o.tone ?? 0) + o.st.tone + R.g() * (P.toneV ?? 0.25);
    o.vig = o.vig ?? longTail(R, P.vigV ?? 0.35);
    o.lift = R.g() * (P.liftV ?? 0.15);
    limbs.push(o);
    return o;
  };
  for (const st of stems) {
    const b0 = st.base,
      top = st.crownTop,
      sp = top - b0;
    const nL = st.n ?? Math.max(5, Math.round((P.limbs ?? 4) * sp * (multi ? clamp((st.r / RAD) * 1.5, 0.4, 1) : 1)));
    let az = R() * TAU;
    const placed = [];
    const outA = Math.atan2(st.e[1], st.e[0]),
      off = Math.hypot(st.e[0], st.e[1]);
    const whorl = P.whorl || 1;
    let wu = 0;
    const tiers = [];
    for (const [tu, tn, tk, tv, ta] of st.tiers || P.tiers || [])
      for (let k = 0; k < tn; k++)
        tiers.push({
          u: tu + R.g() * 0.015,
          a: side + (ta || 0) + (k / tn) * TAU * (tn > 2 ? 1 : 0.8) + R.g() * 0.25,
          k: tk * R.r(0.85, 1.1),
          v: (tv || 1) * R.r(0.85, 1.15),
        });
    for (let i = 0; i < (tiers.length || nL); i++) {
      let u;
      if (tiers.length) {
        const T = tiers[i],
          y = b0 + T.u * sp,
          c = envC(st, y),
          r = Math.max(0.15, envR(st, T.a, y) * T.k - inset);
        const tip = [c[0] + Math.cos(T.a) * r, y, c[2] + Math.sin(T.a) * r];
        tip[1] = Math.min(tip[1], roofAt(tip[0]) - 0.2 - R() * 0.4);
        addLimb({ st, tip, u: T.u, az: T.a, vig: T.v });
        continue;
      }
      if (whorl > 1) {
        if (i % whorl === 0) {
          wu = (i + R.r(0, whorl * 0.8)) / nL;
          az += GOLD * 0.7 + R();
        } else az += TAU / whorl + R.g() * 0.4;
        u = wu + R.g() * 0.012;
      } else {
        u = (i + R.r(0.05, 0.95)) / nL;
        let best = -1,
          ba = az;
        for (let c = 0; c < 4; c++) {
          const ca = c ? R() * TAU : az + GOLD;
          let dm = 9;
          for (const q of placed) {
            const da = wrap(ca - q.a) * 0.7,
              du = ((u - q.u) * sp) / Math.max(st.r, 0.5);
            dm = Math.min(dm, da * da + du * du);
          }
          dm = dm * (0.4 + R()) + (multi && off > 0.2 ? (P.outBias ?? 0.5) * Math.cos(ca - outA) : 0);
          if (dm > best) {
            best = dm;
            ba = ca;
          }
        }
        az = ba;
      }
      placed.push({ a: az, u });
      u = mix(P.u0 ?? 0.04, P.u1 ?? 0.93, Math.pow(sat(u), P.uPw ?? 1));
      const y = b0 + u * sp,
        gu = sat((y - yb) / span);
      const vig = longTail(R, P.vigV ?? 0.35);
      const c = envC(st, y),
        ax = st.at(Math.min(y, st.top));
      let a = az,
        r;
      const jitL = 1 + R.g() * (P.lenV ?? 0.12) + (vig - 1) * (P.vigL ?? 0.2);
      let tip;
      if (shared) {
        let d = 0.2;
        const ca = Math.cos(a),
          sa = Math.sin(a);
        while (d < RAD * 2.5 && outside(st, [ax[0] + ca * d, y, ax[2] + sa * d]) < 1) d += 0.15;
        r = Math.max(0.2, Math.min(d, P.maxL ?? 9) * jitL - inset);
        tip = [ax[0] + ca * r, y, ax[2] + sa * r];
      } else {
        r = Math.max(0.15, envR(st, a, y) * jitL - inset);
        tip = [c[0] + Math.cos(a) * r, y, c[2] + Math.sin(a) * r];
      }
      tip[1] = Math.min(tip[1], roofAt(tip[0]) - 0.2 - R() * 0.4);
      const ga = multi ? Math.atan2(tip[2], tip[0]) : a;
      const lost = Math.max(plan.lost(ga, gu), (P.skip || 0) * (1 - ss(0.6, 0.9, u)));
      addLimb({ st, tip, u, az: Math.atan2(tip[2] - ax[2], tip[0] - ax[0]), vig, dead: R() < lost });
    }
  }
  for (const [x, u, z, vig, o] of P.add || []) {
    const y = yb + u * span;
    let st = stems[0],
      bd = 1e9;
    const rel = P.addRel ? stems[0].at(Math.min(y, stems[0].top)) : [0, 0, 0];
    const tip = [x * RAD + rel[0], y, z * RAD + rel[2]];
    for (const q of stems) {
      const a = q.at(Math.min(y, q.top)),
        d = Math.hypot(a[0] - tip[0], a[2] - tip[2]) + (y > q.top + 1 ? 5 : 0);
      if (d < bd) {
        bd = d;
        st = q;
      }
    }
    if (o && o.st != null) st = stems[o.st];
    const a = st.at(Math.min(y, st.top));
    addLimb({ st, tip, u, az: Math.atan2(tip[2] - a[2], tip[0] - a[0]), vig, free: 1, ...(o || {}) });
  }
  const cands = [],
    kinds = K.kinds;
  const pickMod = (kind, tone) => {
    const l = kinds[kind] || kinds.mid;
    if (l.length === 1) return l[0];
    let best = l[0],
      bs = 1e9;
    for (const m of l) {
      const e = Math.abs((mods[m].tone - 0.5) * 2.2 - tone) + R() * 0.3;
      if (e < bs) {
        bs = e;
        best = m;
      }
    }
    return best;
  };
  let gx = 0,
    gz = 0;
  if (P.spires)
    for (const st of stems) {
      gx += st.e[0] / stems.length;
      gz += st.e[1] / stems.length;
    }
  const holes = (P.holes || []).map(([x, u, z, r, ax, sy]) => ({
    c: [gx + x * RAD, yb + u * span, gz + z * RAD],
    r: r * RAD,
    ax: ax ?? 0,
    sy,
  }));
  for (let i = 0; i < (P.nHoles || 0); i++) {
    const st = stems[i % stems.length],
      y = mix(st.base, st.crownTop, R.r(0.15, 0.45)),
      c = st.at(y),
      a = side + 1.6 + i * 2.4 + R.g() * 0.5;
    holes.push({
      c: [c[0] + Math.cos(a) * 0.3, y, c[2] + Math.sin(a) * 0.3],
      r: clamp(RAD * 0.2, 0.35, 0.6) * (P.holeK ?? 1),
      ax: a,
      one: 1,
    });
  }
  const notches = [];
  if (P.notches) {
    let mx = 0,
      mz = 0;
    for (const st of stems) {
      mx += st.e[0] / stems.length;
      mz += st.e[1] / stems.length;
    }
    const reach = RAD * (P.notchReach ?? 0.75);
    for (let k = 0; k < 2; k++) {
      const ax = (k * Math.PI) / 2 + R.g() * 0.2,
        n = P.notches;
      for (let i = 0; i < n; i++) {
        const off = mix(-reach, reach, (i + R.r(0.25, 0.75)) / n);
        notches.push({
          ca: Math.cos(ax),
          sa: Math.sin(ax),
          off: off + mx * Math.cos(ax) + mz * Math.sin(ax),
          y: H - span * (P.notchD ?? 0.3) * R.r(0.6, 1.3),
          w: (P.notchW ?? 0.5) * R.r(0.7, 1.3),
          sl: R.g() * 0.25,
        });
      }
    }
  }
  const inNotch = (p) => {
    for (const q of notches) {
      const up = p[1] - q.y;
      if (up < 0) continue;
      const x = p[0] * q.ca + p[2] * q.sa - q.off - q.sl * up;
      if (Math.abs(x) > q.w * 2 + 0.5) continue;
      const w = q.w * Math.min(1.6, 0.25 + up / 1.2) * (0.6 + 0.8 * vnoise3(p[0] * 1.5, p[1] * 1.5, p[2] * 1.5, ns));
      if (Math.abs(x) < w) return true;
    }
    return false;
  };
  const inHole = (p) => {
    if (notches.length && inNotch(p)) return true;
    for (const h of holes) {
      const ca = Math.cos(h.ax),
        sa = Math.sin(h.ax),
        dx = p[0] - h.c[0],
        dz = p[2] - h.c[2];
      let x, y;
      if (h.one) {
        if (dx * ca + dz * sa < -0.3) continue;
        x = (dz * ca - dx * sa) * 1.3;
        y = (p[1] - h.c[1]) * 0.7;
      } else {
        x = dx * ca - dz * sa;
        y = (p[1] - h.c[1]) * (h.sy ?? 1.3);
      }
      const d = Math.hypot(x, y) / h.r;
      if (d < 1.5 && d + (vnoise3(p[0] * 2.5, p[1] * 2.5, p[2] * 2.5, ns) - 0.5) * 1.2 < 0.85) return true;
    }
    return false;
  };
  const minY = P.minY ?? Math.max(0.25, yb - (P.below ?? 0.5));
  const hOf = (y) => sat((y - yb) / span);
  const emit = (b, t, A, B, dir, kind, o) => {
    const tone = B.tone + o.grp.tone + (o.tone || 0);
    const mod = pickMod(kind, tone),
      M = mods[mod];
    const h = hOf(A.p[1]);
    const scale = clamp(ms * msK * (o.k || 1) * R.r(0.85, 1.15) * mix(1, P.topS ?? 0.8, ss(0.65, 1, h)), 0.6, 1.45);
    const out = horiz(sub(A.p, B.axis));
    const up = norm(add(mad([0, 1, 0], out, P.face ?? 0.45), mul(R.dir(), 0.2)));
    const q = quatFrom(dir, up, R.g() * 0.3);
    const mc = mul(qrot(q, M.center), scale);
    const p = mad(A.p, mc, -(o.back ?? 0.3));
    const c = add(p, mc);
    if (c[1] < minY || c[1] > roofAt(c[0]) + 0.1) return;
    if ((holes.length || notches.length) && inHole(c)) return;
    cands.push({
      b,
      t,
      p,
      c,
      q,
      dir,
      mod,
      scale,
      B,
      tone,
      merit: o.merit || 0,
      flex: o.flex ?? P.flex ?? 0.7,
      sil: M.silA * scale * scale,
      grp: o.grp,
    });
    return cands[cands.length - 1];
  };
  const jobs = [];
  let jobLen = 0,
    perM = 4;
  const fringeG = { w: P.fringeW ?? 2.5, tone: 0.1 };
  const dress = (b, B, ll, grp, o = {}) => {
    const L = Math.min(b.len, ll);
    jobs.push([b, B, L, grp, o]);
    jobLen += L * (o.dens ?? 1);
  };
  const dressNow = (b, B, L, grp, o) => {
    const t0 = 1 - L / b.len;
    const n = Math.floor(L * perM * (o.dens ?? 1) + R() + (o.tip ? 1 : 0.15));
    if (!n) return;
    const tuft = P.tuft || 0,
      nodes = tuft ? Math.max(1, Math.round(n / tuft)) : 0;
    let roll = R() * TAU,
      sg = R() < 0.5 ? 1 : -1,
      nodeT = 1;
    for (let i = 0; i < n; i++) {
      let u,
        first = i === 0;
      if (tuft) {
        const j = Math.floor((i * nodes) / n);
        if (i === Math.ceil((j * n) / nodes)) {
          nodeT = j === 0 ? 1 : 1 - (j + R() * 0.5) / nodes;
          first = true;
        }
        u = sat(nodeT - R() * 0.12);
      } else u = i === 0 ? 1 : 1 - Math.pow((i + R() * 0.7) / n, P.bias ?? 1.2);
      const t = mix(t0, 1, u),
        A = S.at(b, t),
        d = A.d;
      let sdv = perp(d);
      if (Math.abs(d[1]) < 0.95) sdv = norm([-d[2], 0, d[0]]);
      const uv = cross(sdv, d);
      let v = d;
      if (!first) {
        const sp = (P.spread ?? 0.9) * R.r(0.65, 1.3);
        if (P.flat) {
          sg = -sg;
          v = mad(mad(d, sdv, sg * sp), uv, R.g() * (P.vert ?? 0.3) + (P.flatUp || 0));
        } else {
          roll += GOLD + R.g() * 0.4;
          v = mad(mad(d, sdv, Math.cos(roll) * sp), uv, Math.sin(roll) * sp);
        }
      }
      v = norm(v);
      const h = hOf(A.p[1]),
        rad = horiz(sub(A.p, B.axis));
      let kind = 'mid',
        dir,
        back = first ? 0.45 : 0.25,
        flex;
      const droop = (P.droop || 0) * mix(1.2, P.droopTop ?? 0.3, ss(0.45, 1, h)) * B.droopK;
      if (droop > 0 && R() < droop * (first ? 0.8 : 1)) {
        kind = 'hang';
        back = 0.1;
        flex = 1;
        dir = jit(R, norm([rad[0] * 0.4 + v[0] * 0.4 + (P.wind || 0) + B.sway, -1, rad[2] * 0.4 + v[2] * 0.4]), 0.15);
      } else {
        if (first && (o.tip || (h > (P.tipFrom ?? 0.7) && R() < (P.tipP ?? 0.6)))) kind = 'tip';
        else if (i === 0 && o.fringe && R() < o.fringe) {
          kind = 'wisp';
          back = 0.15;
        }
        const lift = (P.lift ?? 0.25) + B.lift + (P.liftTop ?? 0.3) * h + (kind === 'tip' ? (P.tipLift ?? 0.5) : 0);
        dir = jit(
          R,
          norm([
            v[0] + rad[0] * (P.outK ?? 0.15) + (P.wind || 0),
            v[1] + lift * (0.7 + 0.6 * u),
            v[2] + rad[2] * (P.outK ?? 0.15),
          ]),
          first ? 0.1 : (P.jit ?? 0.22),
        );
      }
      if (kind === 'wisp')
        dir = jit(
          R,
          norm([
            v[0] + rad[0] * 0.4 + (P.wind || 0),
            v[1] + (P.wispLift ?? 0.3) + (P.liftTop ?? 0.3) * h,
            v[2] + rad[2] * 0.4,
          ]),
          0.15,
        );
      emit(b, t, A, B, dir, kind, {
        grp: kind === 'wisp' ? fringeG : grp,
        merit: (o.merit || 0) + (i === 0 ? 0.4 : 0) + u * (P.outerW ?? 0.5),
        tone: (u - 0.5) * 0.15,
        back,
        flex,
        k: (o.k || 1) * (i === 0 ? 1.05 : 1),
      });
    }
  };
  const maxDepth = P.depth ?? 3;
  let wood = 0;
  for (const B of limbs) if (!B.dead) wood += len(sub(B.tip, B.st.at(Math.min(B.tip[1], B.st.top)))) + 0.5;
  const gapK = clamp(wood / (RAD * span * (P.woodK ?? 1.6)), 0.8, 4);
  const branch = (b, B, from, depth, grp, vig) => {
    const leafy = b.len * (1 - from);
    const gap = ((depth === 1 ? (P.gap ?? 0.35) : (P.gap2 ?? 0.3)) * gapK) / Math.sqrt(clamp(vig, 0.5, 2));
    const nk = depth < maxDepth && b.len > (P.minBranch ?? 0.5) ? Math.floor(leafy / gap + R() * 0.8) : 0;
    let sg = R() < 0.5 ? 1 : -1,
      roll = R() * TAU;
    let centers = null;
    if (P.clusters && depth === 1 && leafy > 1) {
      const nc = Math.max(1, Math.round(P.clusters * clamp(leafy / 2, 0.5, 1.5) + R.r(-0.5, 0.5)));
      centers = [];
      for (let i = 0; i < nc; i++)
        centers.push({
          c: nc === 1 ? 0.8 : mix(0.2, 0.9, i / (nc - 1)) + R.g() * 0.06,
          g: { w: longTail(R, P.grpV ?? 0.4) * vig, tone: R.g() * 0.1 },
        });
    }
    for (let i = 0; i < nk; i++) {
      let rel = (i + R()) / nk,
        g;
      if (centers) {
        const C = centers[i % centers.length];
        rel = clamp(C.c + R.g() * (P.clusterW ?? 0.13), 0, 1);
        g = C.g;
      } else g = depth === 1 ? { w: longTail(R, P.grpV ?? 0.4) * vig, tone: R.g() * 0.1 } : grp;
      if (R() < (P.kskip ?? 0.08)) continue;
      const t = mix(from, 0.93, rel),
        A = S.at(b, t);
      const az0 = Math.atan2(A.d[2], A.d[0]),
        el0 = Math.asin(clamp(A.d[1], -1, 1));
      sg = -sg;
      const ang = (P.ang ?? 0.8) * R.r(0.7, 1.3);
      let az, el;
      if (P.flat || (Math.abs(el0) < 0.5 && (P.flatK ?? 0.5) > R())) {
        az = az0 + sg * ang * (1 + Math.max(0, el0));
        el = el0 * (P.elKeep ?? 0.8) + R.r(-0.25, 0.3) + (P.kRise ?? 0.1);
      } else {
        roll += (P.phyllo || GOLD) + R.g() * 0.4;
        let d = cone(A.d, ang, roll);
        const rad = horiz(sub(A.p, B.axis));
        d = norm([
          d[0] + rad[0] * (P.kOut ?? 0.35),
          d[1] + (P.kRise ?? 0.1) + (d[1] < 0 ? -d[1] * (P.noDown ?? 0.6) : 0),
          d[2] + rad[2] * (P.kOut ?? 0.35),
        ]);
        az = Math.atan2(d[2], d[0]);
        el = Math.asin(clamp(d[1], -1, 1));
      }
      const rem = b.len * (1 - t);
      let L = clamp(
        (rem * (P.ratio ?? 0.8) + (P.kMin ?? 0.3)) * longTail(R, P.kV ?? 0.35) * Math.sqrt(g.w),
        0.25,
        (depth === 1 ? (P.kMax ?? 1.8) : (P.kMax2 ?? 0.9)) * Math.sqrt(clamp(g.w, 0.6, 1.8)),
      );
      const h = hOf(A.p[1]);
      const end = pair(P.kEnd, h, 0.3) * R.r(0.5, 1.5),
        sag = (P.kSag ?? 0) * R.r(0.5, 1.5);
      const o = {
        az,
        e0: el + (P.kE0 || 0),
        em: el - sag,
        e1: clamp(el + end, -1.4, 1.5),
        tm: P.kTm ?? 0.45,
        len: L,
        n: L > 1 ? 4 : L > 0.5 ? 3 : 2,
        wob: P.kwob ?? 0.12,
        wind: P.kwind || 0,
        floor: minY,
      };
      let pts = limbAE(R, A.p, o);
      const over =
        (P.over ?? 1.08) *
        (R() < (P.strayP ?? 0.12) ? R.r(1.15, P.stray ?? 1.35) : R.r(0.92, 1.06)) *
        (B.free ? 1.3 : 1);
      const tipP = pts[pts.length - 1],
        q = outside(B.st, tipP);
      const ceil = (shared ? H : B.st.crownTop) + (P.overTop ?? 0.1);
      if (q > over || tipP[1] > ceil) {
        const q0 = outside(B.st, A.p);
        let k = q > over ? clamp((over - Math.min(q0, over * 0.8)) / Math.max(0.05, q - q0), 0.3, 1) : 1;
        if (tipP[1] > ceil) k = Math.min(k, clamp((ceil - A.p[1]) / (tipP[1] - A.p[1]), 0.3, 1));
        k = mix(1, k, P.hold ?? 0.8);
        pts = pts.map((p) => lerp3(A.p, p, k));
        L *= k;
      }
      if (L < 0.18) continue;
      const c = S.add(pts, b.i, t, b.order + 1);
      branch(c, B, P.kFrom ?? 0.25, depth + 1, g, vig);
    }
    const ll = (depth === 1 ? (P.leaf1 ?? 1.0) : (P.leaf ?? 0.9)) * R.r(0.7, 1.3) * Math.sqrt(clamp(vig, 0.6, 1.6));
    dress(b, B, Math.min(ll, leafy + 0.1), centers ? centers[centers.length - 1].g : grp, {
      dens: depth === 1 && nk > 2 ? 0.8 : 1,
      tip: B.lead,
      fringe: outside(B.st, b.pts[b.pts.length - 1]) > 0.6 ? (P.fringe ?? 0.5) : 0,
    });
  };
  for (const B of limbs) {
    const st = B.st;
    const ax = st.at(Math.min(B.tip[1], st.top));
    B.axis = shared ? gAxis(B.tip[1]) : [ax[0], B.tip[1], ax[2]];
    B.sway = R.g() * 0.2;
    B.droopK = R.r(0.6, 1.4);
    const hd = Math.hypot(B.tip[0] - ax[0], B.tip[2] - ax[2]);
    const el = (B.el ?? pair(P.el, Math.pow(B.u, P.elPw ?? 1), 0.5)) + R.g() * (P.elV ?? 0.12);
    const ya = clamp(
      B.tip[1] - Math.tan(clamp(el, -0.6, 1.35)) * hd,
      Math.max(st.y0 + 0.15, Math.min(st.base, yb) * (P.lowAttach ?? 0.75), 0.2),
      st.top - 0.1,
    );
    const ta = S.tAtY(st.b, ya),
      pa = S.at(st.b, ta).p;
    const cv = P.curve || [0.2, 0, 0.2],
      ck = R.r(0.5, 1.5) * (B.ck ?? 1);
    const co = {
      d0: cv[0] * ck,
      dm: cv[1] * ck,
      d1: pair(cv[2], B.u, 0.2) * ck,
      tm: P.tm ?? 0.5,
      wob: P.lwob ?? 0.08,
      bend: R.g() * (P.bend ?? 0.3),
      kink: P.lkink || 0,
    };
    if (B.dead) {
      if (R() < (P.deadKeep ?? 0.4)) {
        const end = lerp3(pa, B.tip, R.r(0.45, 0.8));
        const db = S.add(limbCurve(R, pa, end, { ...co, wob: 0.15 }), st.b.i, ta, st.b.order + 1, {
          dead: 1,
          extraW: P.deadW ?? 1.2,
        });
        for (let k = 0; k < 3; k++) {
          const t = R.r(0.4, 0.9),
            A = S.at(db, t);
          S.add(
            limbAE(R, A.p, {
              az: B.az + R.r(-1.2, 1.2),
              e0: R.r(-0.2, 0.6),
              e1: R.r(-0.4, 0.6),
              len: db.len * R.r(0.2, 0.4),
              n: 3,
              wob: 0.2,
            }),
            db.i,
            t,
            db.order + 1,
            { dead: 1, extraW: 0.3 },
          );
        }
      }
      continue;
    }
    if (len(sub(B.tip, pa)) < 0.2) continue;
    const limb = S.add(limbCurve(R, pa, B.tip, co), st.b.i, ta, st.b.order + 1, B.heavy ? { extraW: B.heavy } : {});
    B.limb = limb;
    const from = B.from ?? pair(P.bare, B.u, 0.3) * R.r(0.8, 1.2);
    branch(limb, B, clamp(from, 0.05, 0.9), 1, { w: B.vig, tone: 0 }, B.vig);
    const ni = Math.floor(limb.len * from * (P.inner ?? 1.5) * R.r(0.5, 1.5) + R());
    if (ni > 0) {
      const g = { w: 0.6, tone: -0.3, inner: 1 };
      for (let i = 0; i < ni; i++) {
        const t = R.r(0.15, Math.max(0.3, from + 0.1)),
          A = S.at(limb, t);
        emit(limb, t, A, B, norm(add(cone(A.d, 1.0, R() * TAU), [0, 0.6, 0])), 'mid', { grp: g, merit: -1.5 });
      }
    }
  }
  for (const st of stems) {
    if (st.cap === 0) continue;
    const B = {
      st,
      tone: st.tone + 0.1,
      lift: 0.2,
      axis: st.at(st.top),
      sway: 0,
      droopK: 0.4,
      u: 1,
      vig: 1.3,
      lead: 1,
      id: -1,
    };
    const g = { w: 1.6, tone: 0.1, keep: 1 };
    const ll = (P.leadL ?? 1.0) * (st.cap ?? 1);
    dress(st.b, B, ll, g, { dens: P.leadD ?? 1.3, merit: 1.5, tip: 1 });
    const nl = Math.round(ll * (P.leadK ?? 6));
    let a = R() * TAU;
    for (let i = 0; i < nl; i++) {
      const f = (i + R() * 0.6) / nl,
        t = 1 - (ll * (0.15 + 0.85 * f)) / st.b.len,
        A = S.at(st.b, t);
      a += GOLD;
      const L = (P.leadW ?? 0.5) * (0.4 + f) * R.r(0.7, 1.3),
        e = P.leadE ?? 0.8;
      const c = S.add(
        limbAE(R, A.p, { az: a, e0: e, e1: e + pair(P.kEnd, 1, 0.3) * 0.6, len: L, n: 2, wob: 0.1 }),
        st.b.i,
        t,
        st.b.order + 1,
      );
      dress(c, B, L, g, { dens: 1, merit: 1, tip: 1 });
    }
  }
  if (P.extra) P.extra({ S, R, stems, limbs, H, RAD, yb, span, limbAE, limbTo, limbCurve, emit, dress, branch });
  const live = limbs.filter((B) => B.limb);
  const coreK = P.core ?? 0.5;
  let avg = 0,
    avgT = 0;
  for (const m of kinds.mid) {
    avg += mods[m].silA / kinds.mid.length;
    avgT += mods[m].tufts / kinds.mid.length;
  }
  const bumpK = P.bump ?? 0.25,
    bumpR = P.bumpR ?? 0.8;
  const bodies = (shared ? [stems[0]] : stems).map((st) => {
    const y0 = shared ? yb : st.base,
      y1 = shared ? H : st.crownTop,
      NA = 32,
      NU = 24,
      T = new Float32Array((NU + 1) * NA),
      C = [],
      cdf = [0];
    const own = live.filter((B) => shared || B.st === st);
    for (let j = 0; j <= NU; j++) {
      const y = mix(y0, y1, j / NU),
        c = envC(st, y);
      C.push(c);
      let mean = 0;
      for (let i = 0; i < NA; i++) {
        const a = (i / NA) * TAU;
        let r = envR(st, a, Math.min(y, y1 - 1e-3));
        if (bumpK && own.length) {
          const px = c[0] + Math.cos(a) * r,
            pz = c[2] + Math.sin(a) * r;
          let bump = 0;
          for (const B of own) {
            const d2 = ((B.tip[0] - px) ** 2 + (B.tip[1] - y) ** 2 + (B.tip[2] - pz) ** 2) / (bumpR * bumpR);
            if (d2 < 5) bump += (B.vig - 0.9) * Math.exp(-d2);
          }
          r = Math.max(0.05, r + clamp(bump, -1, 1.5) * bumpK * Math.min(1, r));
        }
        T[j * NA + i] = r;
        mean += r / NA;
      }
      if (j) {
        const prev = cdf.m;
        cdf.push(cdf[j - 1] + ((mean + prev) / 2) * Math.hypot((y1 - y0) / NU, mean - prev) + 1e-4);
      }
      cdf.m = mean;
    }
    const rad = (a, u) => {
      let fa = (a / TAU) * NA;
      fa = ((fa % NA) + NA) % NA;
      const i = fa | 0,
        i1 = (i + 1) % NA,
        ta = fa - i,
        fu = sat(u) * NU,
        j = Math.min(NU - 1, fu | 0),
        tu = fu - j;
      return mix(mix(T[j * NA + i], T[j * NA + i1], ta), mix(T[(j + 1) * NA + i], T[(j + 1) * NA + i1], tu), tu);
    };
    const at = (u) => C[Math.round(sat(u) * NU)];
    const surf = (a, u) => {
      const r = rad(a, u),
        e = 0.06,
        sl = (rad(a, u + e) - rad(a, u - e)) / ((Math.min(1, u + e) - Math.max(0, u - e)) * (y1 - y0)),
        c = at(u),
        ca = Math.cos(a),
        sa = Math.sin(a);
      return {
        p: [c[0] + ca * r, mix(y0, y1, u), c[2] + sa * r],
        n: norm([ca, -sl + (u > 0.95 ? 1 : 0), sa]),
        r,
        c,
        out: [ca, 0, sa],
      };
    };
    const pickU = (x) => {
      const t = x * cdf[NU];
      let j = 0;
      while (j < NU - 1 && cdf[j + 1] < t) j++;
      return (j + (t - cdf[j]) / (cdf[j + 1] - cdf[j])) / NU;
    };
    const depth = (p) => {
      const u = (p[1] - y0) / (y1 - y0);
      if (u < 0 || u > 1) return -1;
      const c = at(u),
        dx = p[0] - c[0],
        dz = p[2] - c[2];
      return rad(Math.atan2(dz, dx), u) - Math.hypot(dx, dz);
    };
    return { st, y0, y1, rad, at, surf, pickU, depth, area: cdf[NU] * TAU };
  });
  const bodyOf = (st) => (shared ? bodies[0] : bodies[st.i]);
  let areaSum = 0;
  for (const b of bodies) areaSum += b.area;
  const pickBody = () => {
    let t = R() * areaSum;
    for (const b of bodies) {
      t -= b.area;
      if (t <= 0) return b;
    }
    return bodies[0];
  };
  const buried = (bd, p) => bodies.length > 1 && bodies.some((o) => o !== bd && o.depth(p) > 0.3);
  const mask = envMask(
    bodies.map((b) => b.st),
    (st, y) => {
      const b = bodyOf(st);
      return b.at((y - b.y0) / (b.y1 - b.y0));
    },
    (st, a, y) => {
      const b = bodyOf(st);
      return b.rad(a, (y - b.y0) / (b.y1 - b.y0));
    },
    shared ? yb : null,
    shared ? H : null,
    RAD,
    H,
  );
  const fill = P.fill ?? 3;
  const maxT = V.maxTufts || 2400,
    wantT = ((fill * mask.area * (P.areaK ?? 1)) / (avg * ms * ms)) * avgT;
  if (wantT > maxT * 0.95) msK = Math.min(1.3, Math.sqrt(wantT / (maxT * 0.95)));
  const need = (fill * mask.area) / (avg * (ms * msK) ** 2);
  const massK = P.massK ?? 0;
  for (const B of live) {
    const c = S.at(B.limb, 0.75).p;
    B.mass = { c, r: clamp(B.limb.len * 0.45, 0.6, 1.8) * (P.massR ?? 1) * Math.sqrt(B.vig) };
  }
  const anchors = [];
  for (const B of live)
    for (let t = 0.25; t <= 1.01; t += 0.15) anchors.push({ B, b: B.limb, t: Math.min(t, 1), p: S.at(B.limb, t).p });
  for (const j of jobs)
    if (j[1].mass && j[0].order > 1 && R() < 0.5) anchors.push({ B: j[1], b: j[0], t: 0.7, p: S.at(j[0], 0.7).p });
  const nearest = (p, st) => {
    let best = null,
      bd = 1e9,
      own = null;
    if (massK > 0) {
      let m = 1e9;
      for (const B of live) {
        const M = B.mass;
        let d = ((p[0] - M.c[0]) ** 2 + (p[1] - M.c[1]) ** 2 + (p[2] - M.c[2]) ** 2) / (M.r * M.r);
        if (!shared && B.st !== st) d += 1;
        if (d < m) {
          m = d;
          own = B;
        }
      }
    }
    for (const A of anchors) {
      let d = (A.p[0] - p[0]) ** 2 + (A.p[1] - p[1]) ** 2 + (A.p[2] - p[2]) ** 2;
      if (!shared && A.B.st !== st) d += 2;
      if (own && A.B !== own) d += 1.5;
      if (d < bd) {
        bd = d;
        best = A;
      }
    }
    return best;
  };
  const bR = P.bough || 0,
    boughs = [];
  const bTall = P.bTall ?? 1,
    bTaper = P.bTaper ?? 0;
  const bDist = (M, p) => {
    const dy = (p[1] - M.c[1]) / M.ry,
      k = dy > 0 ? 1 - bTaper * Math.min(dy, 1.2) * 0.6 : 1;
    const dx = (p[0] - M.c[0] - M.tx * dy * M.ry) / (M.r * k),
      dz = (p[2] - M.c[2] - M.tz * dy * M.ry) / (M.r * k);
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  };
  const bNear = (p) => {
    let m = 9,
      q = null;
    for (const M of boughs) {
      const d = bDist(M, p);
      if (d < m) {
        m = d;
        q = M;
      }
    }
    return [m, q];
  };
  if (bR > 0 && live.length) {
    const sep = P.bSep ?? 0.85,
      ins = P.bIn ?? 0.6,
      ceilY = H - (P.bHead ?? 0.3);
    const mk = (c, k, A, o = {}) => {
      const r = bR * k,
        ry = r * bTall * R.r(0.85, 1.15) * (o.tall || 1) * mix(P.bLow ?? 1, 1, ss(0.3, 0.7, hOf(c[1])));
      const out = horiz([c[0] - A.B.axis[0], 0, c[2] - A.B.axis[2]]),
        tilt = (P.bTilt ?? 0.25) * R.r(0.5, 1.3) * (o.cap ? 0.3 : 1);
      const M = {
        c: [c[0], o.spire ? c[1] : Math.min(c[1], ceilY - ry * 0.8), c[2]],
        r,
        ry,
        spire: o.spire,
        tx: out[0] * tilt,
        tz: out[2] * tilt,
        A,
        k,
        cap: o.cap,
        ph: R() * 50,
        g: {
          w: (P.bW ?? 2) * Math.pow(k, 1.2) * (o.spire ? 1.4 : 1),
          tone: R.g() * (P.bTone ?? 0.35) - A.B.tone * 0.7 + (A.B.st.tone || 0),
          core: 1,
        },
      };
      boughs.push(M);
      return M;
    };
    const room2 = (c, r, ry, s) => {
      for (const M of boughs) {
        const d = Math.hypot((M.c[0] - c[0]) / (M.r + r), (M.c[1] - c[1]) / (M.ry + ry), (M.c[2] - c[2]) / (M.r + r));
        if (d < s) return false;
      }
      return true;
    };
    const size = (h, v) =>
      clamp(Math.pow(v, 0.7) * longTail(R, P.bV ?? 0.25), 0.6, 1.6) * mix(1, P.bTop ?? 0.85, ss(0.5, 1, h));
    const spires = P.spires || [],
      shY = yb + (P.shoulder ?? 0.55) * span;
    spires.forEach(([x, z, top, k0], i) => {
      const tall = P.spireTall ?? 1.2,
        k = k0 * (P.spireK ?? 1),
        ry = bR * k * bTall * tall;
      const px = gx + x * RAD,
        pz = gz + z * RAD,
        y1 = yb + top * span - ry * 0.7,
        y0 = Math.min(y1 - 0.1, shY);
      const n = Math.max(2, Math.ceil((y1 - y0) / (ry * 0.85)) + 1),
        out = horiz([x + 1e-3, 0, z]);
      let bd = bodies[0],
        bdd = 1e9;
      for (const b of bodies) {
        const c = b.at(0.5),
          d = Math.hypot(c[0] - px, c[2] - pz);
        if (d < bdd) {
          bdd = d;
          bd = b;
        }
      }
      const A = nearest([px, y0, pz], bd.st),
        lean = (P.spireLean ?? 0.12) * R.r(0.5, 1.5);
      let g0 = null;
      for (let j = 0; j < n; j++) {
        const t = j / (n - 1),
          y = mix(y0, y1, t),
          kk = k * mix(P.spireFoot ?? 1.35, 0.85, t) * R.r(0.88, 1.12),
          w = j < n - 1 ? 0.2 * bR : 0.05;
        const M = mk([px + out[0] * lean * (y - y0) + R.g() * w, y, pz + out[2] * lean * (y - y0) + R.g() * w], kk, A, {
          tall,
          cap: 1,
          spire: i + 1,
        });
        M.g = g0 ||= M.g;
      }
    });
    if (!spires.length)
      for (const bd of bodies) {
        const k = size(1, 1) * (P.bCap ?? 1),
          ry = bR * k * bTall,
          y = bd.y1 - ry * 0.9,
          c = bd.at((y - bd.y0) / (bd.y1 - bd.y0));
        const p = [c[0] + R.g() * 0.15, y, c[2] + R.g() * 0.15];
        if (room2(p, bR * k, ry, sep * 0.7)) mk(p, k, nearest(p, bd.st), { cap: 1 });
      }
    const maxB = 120;
    const tryAt = (bd, a, u, k, A) => {
      const s = bd.surf(a, u);
      if (buried(bd, mad(s.p, s.n, 0.2))) return;
      const r = bR * k,
        ry = r * bTall,
        back = Math.min(r * ins, s.r * 0.9);
      if (spires.length && s.p[1] > shY + ry * R.r(0.2, 1.0)) return;
      const p = [
        s.p[0] - s.out[0] * back,
        Math.max(bd.y0 + ry * 0.5, s.p[1] - Math.max(0, s.n[1]) * ry * ins),
        s.p[2] - s.out[2] * back,
      ];
      if (!room2(p, r, ry, sep * mix(1, P.bSepTop ?? 1, ss(0.35, 0.8, hOf(p[1]))))) return;
      if (plan.lost(Math.atan2(p[2], p[0]), hOf(p[1])) > 0.3 || (notches.length && inNotch(p))) return;
      mk(p, k, A || nearest(p, bd.st));
    };
    for (const B of live.slice().sort((p, q) => q.vig - p.vig)) {
      if (boughs.length >= maxB) break;
      const bd = bodyOf(B.st),
        u = clamp((B.tip[1] - bd.y0) / (bd.y1 - bd.y0), 0.05, 0.97),
        c = bd.at(u);
      tryAt(bd, Math.atan2(B.tip[2] - c[2], B.tip[0] - c[0]), u, size(hOf(B.tip[1]), B.vig), {
        B,
        b: B.limb,
        t: 0.8,
        p: S.at(B.limb, 0.8).p,
      });
    }
    for (let i = 0; i < 400 && boughs.length < maxB; i++) {
      const bd = pickBody(),
        u = mix(0.05, 0.97, bd.pickU(R()));
      tryAt(bd, R() * TAU, u, size(hOf(mix(bd.y0, bd.y1, u)), 1));
    }
    let sumA = 0;
    for (const M of boughs) {
      M.area = M.r * (M.r + 2 * M.ry);
      sumA += M.area;
    }
    const backK = P.bBack ?? 0,
      nB = need * (P.bOver ?? 1.7) * (1 - backK);
    const ragK = P.bRag ?? 0.3,
      shell = P.bShell ?? 0.45;
    for (const M of boughs) {
      const n = Math.round((nB * M.area) / sumA),
        A = M.A,
        B = A.B;
      const lean = norm([M.tx, 1, M.tz]);
      for (let i = 0, tries = 0; i < n && tries < n * 4; tries++) {
        const d = R.dir();
        if (d[1] < -0.5 && R() < (P.bUnder ?? 0.5)) continue;
        const nz = 1 + (vnoise3(d[0] * 1.6 + M.ph, d[1] * 1.6, d[2] * 1.6, ns) - 0.5) * 2 * ragK;
        const f = (1 - shell * Math.pow(R(), 1.5)) * nz - (0.12 * ms) / M.r;
        const tp = d[1] > 0 ? 1 - bTaper * d[1] * 0.6 : 1;
        const p = [
          M.c[0] + d[0] * M.r * tp * f + M.tx * d[1] * M.ry * f,
          Math.min(M.c[1] + d[1] * M.ry * f, H - 0.25 * ms),
          M.c[2] + d[2] * M.r * tp * f + M.tz * d[1] * M.ry * f,
        ];
        let hid = false;
        for (const o of boughs)
          if (o !== M && bDist(o, p) < (o.spire && o.spire === M.spire ? 0.85 : 0.7)) {
            hid = true;
            break;
          }
        if (hid) continue;
        const h = hOf(p[1]);
        let kind = 'mid',
          dir;
        if (P.droop && d[1] < 0.5 && R() < P.droop * mix(1.1, P.droopTop ?? 0.3, ss(0.45, 1, h))) {
          kind = 'hang';
          dir = jit(R, norm([d[0] * 0.45 + (P.wind || 0), -1, d[2] * 0.45]), 0.15);
        } else {
          dir = jit(
            R,
            norm([
              d[0] + lean[0] + (P.wind || 0),
              d[1] * 0.7 + (P.lift ?? 0.25) + (P.bLift ?? 0.3) + (P.liftTop ?? 0.3) * h,
              d[2] + lean[2],
            ]),
            P.bJit ?? 0.35,
          );
          if (d[1] > 0.6 && f > 0.7 && R() < (P.bTip ?? 0.3)) kind = 'tip';
        }
        const c = emit(A.b, A.t, { p, d: dir }, B, dir, kind, {
          grp: M.g,
          back: 1,
          tone: d[1] * (P.bShade ?? 0.25) - (1 - f) * 0.4,
          merit: f + d[1] * 0.2,
          k: mix(1.15, 0.9, sat((f - 0.5) / 0.6)),
        });
        if (c) {
          c.tie = A;
          i++;
        }
      }
      const nF = Math.round((P.bFing ?? 3) * (M.r / bR) ** 2 * R.r(0.5, 1.5));
      const fg = { w: P.fringeW ?? 2.5, tone: M.g.tone + 0.05, fringe: 1 };
      for (let i = 0; i < nF; i++) {
        let d = R.dir();
        if (d[1] < -0.2) d = norm([d[0], -d[1] * 0.6, d[2]]);
        const tp = d[1] > 0 ? 1 - bTaper * d[1] * 0.6 : 1;
        const s = [
          M.c[0] + d[0] * M.r * tp * 0.85 + M.tx * d[1] * M.ry,
          M.c[1] + d[1] * M.ry * 0.85,
          M.c[2] + d[2] * M.r * tp * 0.85 + M.tz * d[1] * M.ry,
        ];
        const h = hOf(s[1]),
          hang = P.droop && d[1] < 0.4 && R() < P.droop * mix(1.1, P.droopTop ?? 0.3, ss(0.45, 1, h));
        const dir = hang
          ? jit(R, norm([d[0] * 0.5 + (P.wind || 0), -1, d[2] * 0.5]), 0.15)
          : jit(R, norm([d[0] + (P.wind || 0), d[1] * 0.5 + pair(P.fUp, h, mix(0.2, 0.9, h)), d[2]]), P.fJit ?? 0.28);
        const L = (P.fLen ?? 0.6) * longTail(R, 0.35),
          p = mad(s, dir, L * 0.45);
        if (boughs.some((o) => o !== M && bDist(o, p) < 0.9) || p[1] > H - 0.2 * ms) continue;
        const c = emit(A.b, A.t, { p, d: dir }, B, dir, hang ? 'hang' : h > (P.tipFrom ?? 0.7) ? 'tip' : 'wisp', {
          grp: fg,
          back: 0.8,
          k: (P.fK ?? 1) * clamp(0.75 + L * 0.4, 0.8, 1.3),
          flex: 1,
        });
        if (c) c.tie = A;
      }
    }
    if (backK > 0) {
      const n = Math.round(need * 1.7 * backK),
        gs = new Map(),
        dep0 = P.bBackD ?? bR * 0.9;
      for (let i = 0, tries = 0; i < n && tries < n * 4; tries++) {
        const bd = pickBody(),
          u = mix(0.03, 0.97, bd.pickU(R())),
          s = bd.surf(R() * TAU, u);
        if (buried(bd, mad(s.p, s.n, 0.2))) continue;
        const h = hOf(s.p[1]);
        if (R() > pair(P.bBackU ?? 1, ss(0.35, 0.8, h), 1)) continue;
        if (spires.length && s.p[1] > shY + 0.3) continue;
        const dep = Math.min(dep0 + R() * 0.6, s.r + 0.1);
        let p = mad(s.p, s.n, -dep);
        if (R() < (P.bDeep ?? 0.3)) {
          const f = R.r(0.1, 0.7);
          p = [mix(s.c[0], s.p[0], f), s.p[1] - 0.4, mix(s.c[2], s.p[2], f)];
        }
        if (p[1] < bd.y0) p[1] = bd.y0 + R() * 0.3;
        const A = nearest(p, bd.st);
        let g = gs.get(A.B);
        if (!g) gs.set(A.B, (g = { w: 1.5, tone: -0.5, core: 1 }));
        const dir = jit(R, norm([s.n[0], s.n[1] * 0.6 + 0.5, s.n[2]]), 0.4);
        const c = emit(A.b, A.t, { p, d: dir }, A.B, dir, 'mid', { grp: g, back: 1, k: 1.2 });
        if (c) {
          c.tie = A;
          i++;
        }
      }
    }
    if (P.teeth) {
      const open = boughs.filter(
        (M) =>
          hOf(M.c[1]) > (P.teethFrom ?? 0.45) &&
          !boughs.some((o) => o !== M && o.c[1] > M.c[1] && Math.hypot(o.c[0] - M.c[0], o.c[2] - M.c[2]) < o.r * 0.9),
      );
      const tg = { w: 4, tone: 0.05, keep: 1 };
      const tops = [];
      for (let i = 0, tries = 0; i < P.teeth && tries < P.teeth * 12 && open.length; tries++) {
        const M = R.pick(open),
          a = R() * TAU,
          q = R.r(0, 0.6);
        const root = [
          M.c[0] + Math.cos(a) * q * M.r + M.tx * M.ry * 0.6,
          M.c[1] + M.ry * 0.55,
          M.c[2] + Math.sin(a) * q * M.r + M.tz * M.ry * 0.6,
        ];
        if (tops.some((t) => Math.hypot(t[0] - root[0], t[2] - root[2]) < (P.teethGap ?? 0.8))) continue;
        tops.push(root);
        i++;
        const out = horiz([root[0] - M.A.B.axis[0], 0, root[2] - M.A.B.axis[2]]),
          sl = R.r(0.05, P.teethLean ?? 0.4);
        const dir = jit(R, norm([out[0] * sl + (P.wind || 0), 1, out[2] * sl]), 0.12);
        const L = Math.min((P.teethL ?? 1.2) * R.r(0.6, 1.4), Math.max(0.4, H + 0.1 - root[1]));
        if (
          (holes.length || notches.length) &&
          (inHole(root) || inHole(mad(root, dir, L * 0.5)) || inHole(mad(root, dir, L)))
        )
          continue;
        const A = M.A,
          nseg = Math.max(2, Math.round(L / 0.4));
        for (let j = 0; j < nseg; j++) {
          const t = (j + 0.5) / nseg,
            p = mad(root, dir, L * t);
          const per = j < nseg - 1 ? (P.teethW ?? 2) : 1;
          for (let e = 0; e < per; e++) {
            const dd = e === 0 ? jit(R, dir, 0.15) : norm(cone(dir, R.r(0.4, 0.8), R() * TAU));
            const c = emit(
              A.b,
              A.t,
              { p: mad(p, dd, e ? 0.3 * (1.2 - t) : 0), d: dd },
              A.B,
              dd,
              j === nseg - 1 || e ? 'tip' : 'mid',
              { grp: tg, back: 1, k: mix(P.teethK ?? 1.2, 0.95, t) * (e ? 0.95 : 1), flex: 0.9 },
            );
            if (c) c.tie = A;
          }
        }
      }
    }
  }
  if (coreK > 0 && live.length && !boughs.length) {
    const nCore = Math.round(need * coreK * 1.8),
      gs = new Map();
    const shellD = P.shellD ?? 0.8,
      ins = P.coreIns ?? 0.25;
    for (let i = 0, tries = 0; i < nCore && tries < nCore * 6; tries++) {
      const bd = pickBody(),
        u = mix(0.02, 0.99, bd.pickU(R())),
        s = bd.surf(R() * TAU, u);
      if (buried(bd, mad(s.p, s.n, 0.2))) continue;
      let dep = ins * ms + -Math.log(1 - R() * 0.95) * shellD,
        p;
      if (R() < (P.deep ?? 0.25)) {
        const f = R.r(0.2, 0.75);
        p = [mix(s.c[0], s.p[0], f), s.p[1] - 0.3, mix(s.c[2], s.p[2], f)];
        dep = 1.5;
      } else {
        dep = Math.min(dep, s.r + 0.1);
        p = mad(s.p, s.n, -dep);
      }
      if (p[1] < bd.y0) p[1] = bd.y0 + R() * 0.3;
      const A = nearest(p, bd.st);
      const M = A.B.mass,
        md = Math.hypot(p[0] - M.c[0], (p[1] - M.c[1]) * (P.massFlat ?? 1.2), p[2] - M.c[2]) / M.r;
      if (massK > 0 && R() < massK * ss(0.7, 1.5, md)) continue;
      let g = gs.get(A.B);
      if (!g) gs.set(A.B, (g = { w: (P.coreW ?? 1.5) * Math.pow(A.B.vig, P.coreV ?? 0.6), tone: 0, core: 1 }));
      const h = hOf(p[1]);
      let kind = 'mid',
        dir;
      if (P.droop && dep < 0.8 && R() < P.droop * 0.7 * mix(1.1, P.droopTop ?? 0.3, ss(0.45, 1, h))) {
        kind = 'hang';
        dir = jit(R, norm([s.out[0] * 0.4 + (P.wind || 0), -1, s.out[2] * 0.4]), 0.15);
      } else
        dir = jit(
          R,
          norm([s.n[0] + (P.wind || 0), s.n[1] * 0.6 + (P.lift ?? 0.25) + 0.3 + (P.liftTop ?? 0.3) * h, s.n[2]]),
          0.4,
        );
      const c = emit(A.b, A.t, { p, d: dir }, A.B, dir, kind, {
        grp: g,
        back: 1,
        tone: -0.2 * sat(dep / 1.5) + clamp((p[1] - M.c[1]) / M.r, -1, 1) * (P.massTone ?? 0.15),
        merit: -dep * 0.3,
        k: mix(0.95, P.deepK ?? 1.2, sat(dep)),
      });
      if (c) {
        c.tie = A;
        i++;
      }
    }
  }
  if ((P.fingers ?? 1) > 0 && live.length && !boughs.length) {
    const nF = Math.round(((P.fingers ?? 1) * areaSum) / 3),
      g = { w: P.fringeW ?? 3, tone: 0.12, fringe: 1 };
    const fan = P.fan ?? 3;
    let fb = null,
      fa = 0,
      fu = 0,
      fk = 1,
      left = 0;
    for (let i = 0, tries = 0; i < nF && tries < nF * 3; tries++) {
      if (left <= 0) {
        fb = pickBody();
        fu = mix(P.fFrom ?? 0.1, 1, fb.pickU(R()));
        fa = R() * TAU;
        fk = longTail(R, 0.35);
        left = Math.max(1, Math.round(fan * R.r(0.4, 1.6)));
        if (P.fLimb !== 0 && R() < (P.fLimb ?? 0.6)) {
          const B = R.pick(live);
          if (B.vig > 0.8) {
            fb = bodyOf(B.st);
            fu = clamp((B.tip[1] - fb.y0) / (fb.y1 - fb.y0), P.fFrom ?? 0.1, 1);
            const c = fb.at(fu);
            fa = Math.atan2(B.tip[2] - c[2], B.tip[0] - c[0]);
          }
        }
      }
      left--;
      const bd = fb,
        sp = P.fanR ?? 0.35,
        u = clamp(fu + (R.g() * sp) / (bd.y1 - bd.y0), 0.02, 1),
        s = bd.surf(fa + (R.g() * sp) / Math.max(0.5, bd.rad(fa, u)), u);
      if (buried(bd, mad(s.p, s.n, 0.3))) continue;
      const A = nearest(s.p, bd.st),
        h = hOf(s.p[1]);
      if (R() > clamp(0.5 + 0.5 * A.B.vig, 0.4, 1)) continue;
      i++;
      const hang = P.droop && R() < P.droop * mix(1.1, P.droopTop ?? 0.3, ss(0.45, 1, h));
      const up = pair(P.fUp, h, mix(0.2, 0.9, h));
      const d = hang
        ? jit(R, norm([s.out[0] * 0.5 + (P.wind || 0), -1, s.out[2] * 0.5]), 0.15)
        : jit(R, norm([s.n[0] + (P.wind || 0), s.n[1] * 0.5 + up, s.n[2]]), P.fJit ?? 0.28);
      const L = (P.fLen ?? 0.6) * fk * longTail(R, 0.3);
      const kind = hang ? 'hang' : h > (P.tipFrom ?? 0.7) ? 'tip' : 'wisp';
      const k = (P.fK ?? 1) * clamp(0.7 + L * 0.45, 0.75, 1.3);
      const root = mad(s.p, d, -0.45 * ms);
      const c = emit(A.b, A.t, { p: mad(root, d, L * 0.5), d }, A.B, d, kind, { grp: g, back: 0.6, k, flex: 1 });
      if (c) c.tie = A;
      if (L > 0.8 && !hang) {
        const c2 = emit(A.b, A.t, { p: mad(root, d, L * 0.5 - 0.1), d }, A.B, jit(R, d, 0.55), kind, {
          grp: g,
          back: 0.3,
          k: k * 0.85,
          flex: 1,
        });
        if (c2) c2.tie = A;
      }
    }
  }
  {
    perM = clamp(
      (need * Math.max(0.25, 1 - (boughs.length ? 1 : coreK) * 0.7) * (P.over2 ?? 2.2)) / Math.max(jobLen, 1),
      0.5,
      P.perM ?? 12,
    );
    const n0 = cands.length;
    for (const j of jobs) dressNow(...j);
    if (boughs.length) {
      let w = n0;
      const cut = P.bCut ?? 0.9;
      for (let i = n0; i < cands.length; i++) {
        const c = cands[i],
          [d, M] = bNear(c.c);
        if (c.c[1] > H) continue;
        if (P.spires && c.c[1] > yb + (P.shoulder ?? 0.55) * span + 0.5 && d > 1.1) continue;
        if (
          d > 1.05 &&
          R() < pair(cut, ss(0.35, 0.8, hOf(c.c[1])), 1) * ss(1.05, 1.5, d) * (c.grp.keep ? (P.bCutLead ?? 0.5) : 1)
        )
          continue;
        if (d <= 1.2) c.tone = c.tone * 0.4 + M.g.tone * 0.8;
        cands[w++] = c;
      }
      cands.length = w;
    }
    const lim = P.stray2 ?? (boughs.length ? -1.2 : coreK >= 1 ? -0.5 : -9);
    if (lim > -9) {
      let w = n0;
      for (let i = n0; i < cands.length; i++) {
        const c = cands[i];
        let d = -9;
        for (const b of bodies) {
          const u = (c.c[1] - b.y0) / (b.y1 - b.y0);
          const q = u > 1 ? -(u - 1) * (b.y1 - b.y0) : u < 0 ? u * (b.y1 - b.y0) : b.depth(c.c);
          d = Math.max(d, q);
        }
        if (d > lim || (c.grp.keep && d > lim - 0.4)) cands[w++] = c;
      }
      cands.length = w;
    }
  }
  for (let i = 0; i < (P.stubs || 0); i++) {
    const st = stems[0],
      y = mix(Math.max(0.8, yb * 0.45), yb + span * 0.1, Math.sqrt(R())),
      t = S.tAtY(st.b, y),
      p = S.at(st.b, t).p;
    const L = R.r(0.3, 1.0) * (P.stubL || 1) * Math.min(1.5, RAD * 0.6);
    const db = S.add(
      limbAE(R, p, { az: R() * TAU, e0: R.r(-0.2, 0.3), em: -0.2, e1: R.r(-0.4, 0.3), len: L, n: 3, wob: 0.15 }),
      st.b.i,
      t,
      1,
      { dead: 1, extraW: P.deadW ?? 1.2 },
    );
    if (L > 0.7) {
      const A = S.at(db, 0.6);
      S.add(limbAE(R, A.p, { az: R() * TAU, e0: 0.2, e1: 0.3, len: L * 0.4, n: 2 }), db.i, 0.6, 2, {
        dead: 1,
        extraW: 0.3,
      });
    }
  }
  return settle(kit, K, V, P, S, cands, R, {
    yb,
    span,
    ms,
    stems,
    mask,
    axis: (y) => {
      const f = Math.pow(sat(y / H), P.leanPw ?? 1.3);
      return [lx * f, y, lz * f];
    },
  });
}

function settle(kit, K, V, P, S, cands, R, X) {
  const mods = kit.modules,
    H = V.height,
    RAD = V.radius;
  const fit = (list, its) => {
    for (let it = 0; it < its; it++) {
      const m = measure(list, mods, []);
      const ky = clamp((H - 0.15) / (m.H - 0.15), 0.7, 1.4),
        kx = clamp((RAD - 0.1) / (m.cr - 0.1), 0.7, 1.4);
      if (Math.abs(ky - 1) < 0.01 && Math.abs(kx - 1) < 0.01) break;
      const f = (p) => {
        const a = X.axis(p[1]);
        return [a[0] + (p[0] - a[0]) * kx, p[1] > 0 ? p[1] * ky : p[1], a[2] + (p[2] - a[2]) * kx];
      };
      X.mask.kx *= kx;
      X.mask.ky *= ky;
      for (const b of S.B) b.pts = b.pts.map(f);
      for (const c of list) {
        c.p = f(c.p);
        c.c = f(c.c);
      }
    }
  };
  fit(cands, 2);
  const cs = 0.5;
  let ext = 1,
    top = 1;
  for (const c of cands) {
    ext = Math.max(ext, Math.abs(c.c[0]), Math.abs(c.c[2]));
    top = Math.max(top, c.c[1]);
  }
  ext += 1;
  const NX = Math.ceil((2 * ext) / cs) + 2,
    NY = Math.ceil(top / cs) + 3,
    G = new Float32Array(NX * NX * NY);
  const id = (i, j, k) => (j * NX + k) * NX + i;
  const ci = (v) => clamp(Math.floor((v + ext) / cs) + 1, 1, NX - 2),
    cj = (v) => clamp(Math.floor(v / cs), 0, NY - 2);
  let tot = 0;
  for (const c of cands) {
    c.g = id(ci(c.c[0]), cj(c.c[1]), ci(c.c[2]));
    G[c.g] += c.sil / (cs * cs);
    tot += c.sil;
  }
  const guess = Math.min(1, ((P.fill ?? 3) * X.mask.area * X.mask.kx * X.mask.ky) / Math.max(tot, 1e-3));
  const Sh = new Float32Array(G.length);
  for (let j = NY - 2; j >= 0; j--)
    for (let k = 1; k < NX - 1; k++)
      for (let i = 1; i < NX - 1; i++) {
        const u = id(i, j + 1, k),
          g = (q) => Sh[q] + G[q] * guess;
        Sh[id(i, j, k)] = (g(u) * 0.5 + 0.125 * (g(u - 1) + g(u + 1) + g(u - NX) + g(u + NX))) * 0.85;
      }
  const D4 = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const sideOpen = (c) => {
    let o = 0;
    const i = ci(c.c[0]),
      j = cj(c.c[1]),
      k = ci(c.c[2]);
    for (const [a, b] of D4) {
      let s = 0;
      for (let q = 1; q < 8; q++) {
        const ii = i + a * q,
          kk = k + b * q;
        if (ii < 0 || kk < 0 || ii >= NX || kk >= NX) break;
        s += G[id(ii, j, kk)];
      }
      o = Math.max(o, Math.exp(-s * guess * 0.8));
    }
    return o;
  };
  const lw = P.lightW ?? 1.0,
    gw = P.grpW ?? 1.0;
  const groups = new Map();
  for (const c of cands) {
    c.light = Math.max(Math.exp(-0.6 * Sh[c.g]), 0.8 * sideOpen(c));
    const h = sat((c.c[1] - X.yb) / X.span);
    let w = Math.pow(0.25 + c.light, lw) * Math.pow(c.grp.w, gw);
    if (P.thinTop) w *= 1 - P.thinTop * ss(P.thinFrom ?? 0.6, 1, h);
    if (P.thinLow) w *= 1 - P.thinLow * (1 - ss(0, 0.3, h));
    if (P.rank) w *= P.rank(c, h);
    c.w = Math.max(0.02, w);
    c.rank = c.merit + R() * (P.randW ?? 0.8);
    let g = groups.get(c.grp);
    if (!g) groups.set(c.grp, (g = { l: [], w: 0 }));
    g.l.push(c);
    g.w += c.w;
  }
  const burst = P.burst ?? 0.5;
  for (const [G0, g] of groups) {
    g.l.sort((a, b) => b.rank - a.rank);
    const share = g.w / g.l.length,
      ph = R();
    g.l.forEach((c, i) => {
      c.key = G0.keep
        ? ((i + ph) / g.l.length) * 0.35
        : G0.inner
          ? 1e3 + R()
          : (((i + ph) / g.l.length) ** (1 - burst * 0.5) / share) * (1 + (R() - 0.5) * 0.3);
    });
  }
  cands.sort((a, b) => a.key - b.key);
  const order = [];
  let rest = cands;
  const used = new Float32Array(G.length);
  for (let r = 0; r < 4 && rest.length; r++) {
    const allow = r === 3 ? 1e9 : (P.allow ?? 2) * (1 + r) * cs * cs,
      next = [];
    for (const c of rest) {
      if (used[c.g] > allow && !c.grp.keep) {
        next.push(c);
        continue;
      }
      used[c.g] += c.sil;
      order.push(c);
    }
    rest = next;
  }
  const maxT = V.maxTufts || 2400;
  const cum = [0];
  for (const c of order) cum.push(cum[cum.length - 1] + mods[c.mod].tufts);
  let hiN = order.length;
  while (hiN > 1 && cum[hiN] > maxT) hiN--;
  const tc = 0.45,
    TN = Math.ceil((2 * ext) / tc) + 2,
    ti = (v) => clamp(Math.floor((v + ext) / tc) + 1, 0, TN - 1);
  const closeTop = (n) => {
    const chosen = order.slice(0, n);
    if ((P.close ?? 1) <= 0 || n >= order.length) return chosen;
    const T = new Float32Array(TN * TN),
      put = (c) => {
        T[ti(c.c[2]) * TN + ti(c.c[0])] += c.sil / (tc * tc);
      };
    chosen.forEach(put);
    const inside = (i, k) => {
      let s = 0;
      for (const [a, b] of D4)
        for (let q = 1; q < 6; q++) {
          const ii = i + a * q,
            kk = k + b * q;
          if (ii < 0 || kk < 0 || ii >= TN || kk >= TN) break;
          if (T[kk * TN + ii] > 0.5) {
            s++;
            break;
          }
        }
      return s >= 3;
    };
    let tufts = cum[n];
    const lim = (P.close ?? 1) * 1.3,
      cap = Math.max(6, n * 0.25);
    let added = 0;
    const spare = order.slice(n).sort((a, b) => b.c[1] - a.c[1]);
    for (const c of spare) {
      if (tufts + mods[c.mod].tufts > maxT || added > cap) break;
      const i = ti(c.c[0]),
        k = ti(c.c[2]);
      if (T[k * TN + i] < lim && inside(i, k)) {
        chosen.push(c);
        put(c);
        tufts += mods[c.mod].tufts;
        added++;
      }
    }
    return chosen;
  };
  const goal = (P.fill ?? 3) * X.mask.area * X.mask.kx * X.mask.ky;
  const cs2 = [0];
  for (const c of order) cs2.push(cs2[cs2.length - 1] + c.sil);
  let n = 0;
  while (n < hiN && cs2[n] < goal * 0.93) n++;
  let chosen = closeTop(n),
    cv = 0;
  for (const c of chosen) cv += c.sil;
  if (cv < goal * 0.95) {
    const k = clamp(Math.sqrt(goal / cv), 1, 1.25);
    for (const c of chosen) c.scale = Math.min(1.5, c.scale * k);
  }
  {
    const O = new Uint16Array(G.length);
    for (const c of chosen) O[c.g]++;
    const keep = chosen.filter((c) => {
      if (O[c.g] > 1) return true;
      const i = ci(c.c[0]),
        j = cj(c.c[1]),
        k = ci(c.c[2]);
      let n = 0;
      for (let b = -1; b <= 1; b++)
        for (let e = -1; e <= 1; e++)
          for (let a = -1; a <= 1; a++) {
            if (j + b < 0) continue;
            n += O[id(i + a, j + b, k + e)] || 0;
          }
      return n > (P.lone ?? 2);
    });
    if (keep.length > chosen.length * 0.9) chosen = keep;
    if (P.bough) {
      const lab = new Int32Array(G.length).fill(-1),
        size = [],
        st = [];
      O.fill(0);
      for (const c of chosen) O[c.g]++;
      for (const c of chosen) {
        if (lab[c.g] >= 0) continue;
        const L = size.length;
        let n = 0;
        lab[c.g] = L;
        st.push(c.g);
        while (st.length) {
          const g = st.pop();
          n += O[g];
          const i = g % NX,
            k = ((g / NX) | 0) % NX,
            j = (g / (NX * NX)) | 0;
          for (let b = -1; b <= 1; b++)
            for (let e = -1; e <= 1; e++)
              for (let a = -1; a <= 1; a++) {
                if (j + b < 0 || j + b >= NY || i + a < 0 || i + a >= NX || k + e < 0 || k + e >= NX) continue;
                const q = id(i + a, j + b, k + e);
                if (O[q] && lab[q] < 0) {
                  lab[q] = L;
                  st.push(q);
                }
              }
        }
        size.push(n);
      }
      if (size.length > 1) {
        const lim = Math.min(chosen.length * 0.08, 30);
        const k2 = chosen.filter((c) => size[lab[c.g]] >= lim);
        if (k2.length > chosen.length * 0.85) chosen = k2;
      }
    }
  }
  let mu = 0,
    sd = 0;
  let mx = 0,
    mz = 0;
  for (const c of chosen) {
    mx += c.c[0];
    mz += c.c[2];
  }
  mx /= chosen.length || 1;
  mz /= chosen.length || 1;
  for (const c of chosen) {
    c.tv = c.tone + (c.light - 0.5) * (P.toneL ?? 0.4);
    if (P.rim)
      c.tv -=
        P.rim *
        (ss(0.4, 1.1, Math.hypot(c.c[0] - mx, c.c[2] - mz) / RAD) * 0.6 +
          (1 - ss(0.2, 0.9, (c.c[1] - X.yb) / X.span)) * 0.6);
    mu += c.tv;
  }
  mu /= chosen.length || 1;
  for (const c of chosen) sd += (c.tv - mu) ** 2;
  sd = Math.sqrt(sd / (chosen.length || 1)) || 1;
  for (const c of chosen) c.tone = clamp((P.tone ?? 0.5) + ((c.tv - mu) / sd) * (P.toneS ?? 0.28), 0.02, 0.98);
  {
    const tied = chosen.filter((c) => c.tie).sort((a, b) => Math.hypot(a.c[0], a.c[2]) - Math.hypot(b.c[0], b.c[2]));
    const near = new Map();
    for (const c of tied) {
      let A = c.tie,
        bd = len(sub(c.p, A.p));
      const l = near.get(c.B) || [];
      for (const e of l) {
        const d = len(sub(c.p, e.p));
        if (d < bd) {
          bd = d;
          A = e;
        }
      }
      if (bd < 0.45 || S.B.length > 1300) {
        c.b = A.b;
        c.t = A.t;
        continue;
      }
      const p0 = S.at(A.b, A.t).p,
        b = S.add([p0, mad(lerp3(p0, c.p, 0.5), UP, 0.08 * bd), c.p], A.b.i, A.t, A.b.order + 1);
      c.b = b;
      c.t = 1;
      l.push({ b, t: 1, p: c.p });
      near.set(c.B, l);
    }
  }
  pruneBare(S, chosen, P.keepBare ?? 0.05);
  const last = new Map(),
    cut = new Map();
  for (const c of chosen) last.set(c.b, Math.max(last.get(c.b) || 0, c.t));
  for (let i = S.B.length - 1; i >= 0; i--) {
    const b = S.B[i];
    if (b.drop) continue;
    let t = last.get(b) || 0;
    if (!b.dead && !b.keep && b.order > 0 && t > 0 && t < 0.97) {
      t = Math.max(t, 0.1);
      S.truncate(b, t);
      cut.set(b, t);
    }
    if (b.parent >= 0) {
      const p = S.B[b.parent];
      last.set(p, Math.max(last.get(p) || 0, b.t));
    }
  }
  for (const c of chosen) if (cut.has(c.b)) c.t /= cut.get(c.b);
  fit(chosen, 4);
  const nSt = S.B.filter((b) => b.parent < 0).length;
  const rBase = (P.trunk ?? 0.011) * H * Math.sqrt(Math.max(1, nSt * 0.8)) * (P.trunkK || 1);
  for (const c of chosen) {
    c.up = UP;
    c.roll = 0;
  }
  const T = finish(S, kit, kit.species, chosen, {
    rBase,
    crownBase: X.yb,
    flare: P.flare ?? 0.4,
    rMin: P.rMin ?? 0.005,
    exp: P.exp || 2.2,
    maxRatio: P.maxRatio ?? 0.8,
    lenW: 0.02,
  });
  chosen.forEach((c, i) => {
    T.inst.set(c.q, i * 12 + 3);
  });
  T.ncand = cands.length;
  T.dbg = { hiN, fill: cv / goal, n: order.length, kx: X.mask.kx, ky: X.mask.ky };
  return T;
}
