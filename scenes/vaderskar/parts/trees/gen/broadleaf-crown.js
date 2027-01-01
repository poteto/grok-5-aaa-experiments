import {
  rng,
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
  qrot,
  quatFrom,
} from './util.js';
import { UP, DOWN, TAU, GOLD, jit, rolesOf } from './broadleaf-leaf.js';
import { Skeleton, seedOf, path, finish, pruneBare, stemPath } from './broadleaf-grow.js';
import { makeVolume, fillCrown } from './broadleaf-fill.js';

export const horiz = (v) => {
  const l = Math.hypot(v[0], v[2]);
  return l < 1e-5 ? [1, 0, 0] : [v[0] / l, 0, v[2] / l];
};

export function allometry(A, H, crowd, exposure) {
  const e = ss(0.2, 1, exposure) * 0.55;
  crowd = sat(crowd) * 0.8;
  const k = Math.exp(mix(mix(Math.log(A.k[1]), Math.log(A.k[0]), crowd), Math.log(A.k[2]), e));
  const m = mix(mix(A.m[1], A.m[0], crowd), A.m[2], e);
  const cr = mix(mix(A.cr[1], A.cr[0], crowd), A.cr[2], e);
  const dbh = k * Math.pow(H, 1.25);
  const W = clamp(m * A.a * Math.pow(dbh, A.c), H * (A.wMin || 0.3), H * (A.wMax || 0.75));
  return { dbh: dbh / 100, W, cr };
}

export const profile = (xm, a, b) => (u) => {
  const x = clamp(1 - u, 0, 1);
  return x < xm ? Math.pow(x / xm, a) : 1 - b * Math.pow((x - xm) / (1 - xm), 1.5);
};

export function growCrown(kit, V, seed, P) {
  if (V.p) P = { ...P, ...V.p };
  if (P.swap) {
    const place = P.place,
      [role, share] = P.swap;
    P = {
      ...P,
      place(c, x) {
        place(c, x);
        if (x.roles[role] && x.R() < share) {
          c.mod = x.R.pick(x.roles[role]);
          c.scale *= P.swapScale ?? 1;
        }
      },
    };
  }
  const R = rng(seedOf(V, V.fixSeed ?? seed)),
    S = new Skeleton(R);
  const H = V.height,
    age = sat(V.age ?? 0.6),
    ex = sat(V.exposure ?? 0.2),
    cr = sat(V.crowd ?? 0.2);
  const al = allometry(P.allo, H, cr, ex);
  const ctx = { R, S, V, H, age, ex, cr, kit, P, al, roles: rolesOf(kit) };
  const nSt = Math.max(1, Math.round(V.stems ?? P.stems(ctx)));
  const crownBase = H * clamp(V.base ?? 1 - al.cr + (P.baseAdd || 0), 0.04, 0.7);
  const Rc = V.radius ?? (V.r ?? (V.width ? H * V.width : (al.W / 2) * mix(1, 0.8, cr))) * (P.widthK ?? 1);
  const crownH = H - crownBase,
    wk = ss(0.25, 1, ex);
  Object.assign(ctx, { nSt, crownBase, Rc, crownH, wk });
  const asymA = V.leanAz ?? R() * TAU,
    asym = (V.asym ?? P.asym ?? 0.15) * R.r(0.7, 1.3) * (1 + cr * 0.6);
  ctx.asymDir = [Math.cos(asymA), 0, Math.sin(asymA)];
  const stems = [],
    a0 = P.stemAz ?? R() * TAU,
    leanM = V.lean ?? (P.lean ?? 0.05) * R.r(0.4, 1.4);
  const pad = P.pad ?? 0.35;
  for (let i = 0; i < nSt; i++) {
    const main = i === 0,
      az = P.stemAzs ? P.stemAzs[i % nSt] : a0 + (i / nSt) * TAU + R.r(-0.35, 0.35) * (P.stemJit ?? 1);
    let hs = P.stemH ? P.stemH[i % P.stemH.length] : main ? 1 : R.r(P.stemMin ?? 0.78, 0.97);
    if (wk > 0 && !main) hs *= 1 - wk * 0.15 * sat(-Math.cos(az));
    const off = nSt === 1 ? 0 : (P.stemOff ?? al.dbh * (0.25 + 0.12 * nSt)) * R.r(0.8, 1.2);
    let out =
      nSt === 1
        ? 0
        : P.splays
          ? P.splays[i % nSt]
          : (V.splay ?? P.splay ?? 0.22) * R.r(0.7, 1.3) * (main ? (P.mainSplay ?? 0.5) : 1);
    const top = (H - pad) * hs * (P.leader ?? 1);
    const pts = stemPath(R, [Math.cos(az) * off, 0, Math.sin(az) * off], top, {
      az,
      out,
      lean: [ctx.asymDir[0] * leanM, ctx.asymDir[2] * leanM],
      recover: (P.recover ?? 0.35) * H,
      recK: P.recK ?? 0.4,
      windX: wk * (P.windLean ?? 0.22),
      sway: P.sway ?? 0.04,
      wob: P.wob ?? 0.02,
      freq: R.r(0.7, 1.5),
    });
    stems.push(
      S.add(pts, -1, 0, 0, { az, top, keep: true, selfW: 0.05, rk: P.stemR ? P.stemR[i % P.stemR.length] : 1 }),
    );
  }
  ctx.stems = stems;
  const AX = 16,
    axis = [];
  for (let i = 0; i <= AX; i++) {
    const y = (H * i) / AX;
    let x = 0,
      z = 0;
    for (const s of stems) {
      const p = S.at(s, S.tAtY(s, y)).p;
      x += p[0];
      z += p[2];
    }
    axis.push([x / nSt, z / nSt]);
  }
  const axisAt = (y) => {
    const f = clamp(y / H, 0, 1) * AX,
      i = Math.min(AX - 1, f | 0),
      t = f - i;
    return [mix(axis[i][0], axis[i + 1][0], t), mix(axis[i][1], axis[i + 1][1], t)];
  };
  ctx.axisAt = axisAt;
  const env = P.env,
    nz = R() * 50;
  const nLobe = typeof P.lobes === 'number' ? P.lobes : P.lobes ? P.lobes(ctx) : 7,
    lobes = [];
  for (let i = 0; i < nLobe; i++)
    lobes.push({
      a: a0 + i * GOLD + R.r(-0.4, 0.4),
      u: (i + R.r(0.2, 0.8)) / nLobe,
      s: R.r(0.7, 1.3),
      w: R.r(0.7, 1.2),
      tone: R.g() * 0.07,
      vigor: R.r(0.8, 1.2),
    });
  const lobeAmp = (P.lobeAmp ?? 0.18) * mix(0.6, 1.3, age);
  const gaps = [];
  const nGap = Math.round((P.gaps ?? 2) * mix(0.5, 1.5, age) + R() * 0.6 - 0.3);
  for (let i = 0; i < nGap; i++) gaps.push({ a: R() * TAU, u: R.r(0.1, 0.75), w: R.r(0.45, 0.8), h: R.r(0.1, 0.2) });
  const angD = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
  const lobeW = (l, a, u) => {
    const da = angD(a, l.a) / (1.1 * l.w),
      du = (u - l.u) / ((0.9 / Math.sqrt(nLobe)) * 0.75 * l.w + 0.06);
    return Math.exp(-(da * da + du * du));
  };
  const NA = 32,
    NU = 16,
    mod = new Float32Array(NA * (NU + 1)),
    gapT = new Float32Array(NA * (NU + 1));
  for (let j = 0; j <= NU; j++)
    for (let i = 0; i < NA; i++) {
      const a = (i / NA) * TAU,
        u = j / NU,
        c = Math.cos(a),
        s = Math.sin(a);
      let lb = 0;
      for (const l of lobes) lb = Math.max(lb, lobeW(l, a, u) * l.s);
      let k =
        1 +
        asym * Math.cos(a - asymA) +
        lobeAmp * (lb * 1.6 - 0.75) +
        0.16 * (vnoise3(c * 1.5 + nz, s * 1.5, u * 2.5) - 0.5);
      k *= 1 + wk * (c > 0 ? 0.3 * c : 0.6 * c);
      mod[j * NA + i] = clamp(k, 0.3, 1.5);
      let g = 0;
      for (const q of gaps) {
        const da = angD(a, q.a) / q.w,
          du = (u - q.u) / q.h;
        g = Math.max(g, Math.exp(-(da * da + du * du) * 1.5));
      }
      gapT[j * NA + i] = g;
    }
  const tab = (T, a, u) => {
    let fa = (a / TAU) * NA;
    fa = ((fa % NA) + NA) % NA;
    const i = fa | 0,
      i1 = (i + 1) % NA,
      ta = fa - i;
    const fu = sat(u) * NU,
      j = Math.min(NU - 1, fu | 0),
      tu = fu - j;
    return mix(mix(T[j * NA + i], T[j * NA + i1], ta), mix(T[(j + 1) * NA + i], T[(j + 1) * NA + i1], ta), tu);
  };
  const woodR = Math.max(0.4, Rc - pad * 0.8),
    woodTop = H - pad * 0.8;
  const own = P.ownCrown || 0;
  const rho = (p, st) => {
    const [ax, az] = axisAt(p[1]);
    let dx = p[0] - ax - wk * Rc * 0.12,
      dz = p[2] - az;
    const r = Math.hypot(dx, dz),
      a = Math.atan2(dz, dx);
    let top = woodTop;
    if (wk > 0) top -= wk * crownH * 0.4 * sat(0.5 - dx / (Rc * 1.8));
    const u = (p[1] - crownBase) / (top - crownBase);
    const m = tab(mod, a, u);
    let g;
    if (u > 1) g = 1 + (u - 1) * 8 + r / Rc;
    else g = r / Math.max(Math.max(0.1, env(Math.max(u, 0))) * woodR * m, 0.12) + (u < -0.08 ? (-0.08 - u) * 6 : 0);
    if (own && st) {
      const q = st.pts[st.pts.length - 1],
        su = (p[1] - crownBase) / (st.top + 0.1 - crownBase);
      const c = S.at(st, S.tAtY(st, p[1])).p,
        sr = Math.hypot(p[0] - mix(c[0], q[0], 0.3), p[2] - mix(c[2], q[2], 0.3));
      const o = su > 1 ? 1 + (su - 1) * 8 : sr / Math.max(0.1, Math.max(0.08, env(Math.max(su, 0))) * woodR * own * m);
      g = mix(g, Math.max(o, g * 0.85), ss(0.2, 0.7, u));
    }
    return g;
  };
  const where = (p) => {
    const [ax, az] = axisAt(p[1]);
    const dx = p[0] - ax,
      dz = p[2] - az;
    return { a: Math.atan2(dz, dx), u: (p[1] - crownBase) / crownH, r: Math.hypot(dx, dz), out: horiz([dx, 0, dz]) };
  };
  const lobeAt = (a, u) => {
    let b = lobes[0],
      bw = -1;
    for (const l of lobes) {
      const w = lobeW(l, a, u);
      if (w > bw) {
        bw = w;
        b = l;
      }
    }
    return b;
  };
  Object.assign(ctx, { rho, where, env });
  const cell = clamp(Rc / 7, 0.18, 0.5),
    occ = new Map();
  const keyOf = (p) =>
    ((Math.floor(p[0] / cell) + 512) * 1024 + Math.floor(p[1] / cell) + 512) * 1024 + Math.floor(p[2] / cell) + 512;
  const seg = clamp(H / 40, 0.1, 0.28);
  const grow = (p0, d0, o) => {
    const n = clamp(Math.ceil(o.L / (o.seg || seg)), 3, o.maxN || 14),
      ds = o.L / n;
    const pts = [p0];
    let p = p0,
      d = norm(d0),
      w = [0, 0, 0];
    const id = o.id;
    for (let i = 1; i <= n; i++) {
      const t = (i - 0.5) / n;
      w = mad(mul(w, 0.8), R.dir(), o.wob * 0.9);
      if (o.kink && R() < o.kink) w = mad(w, R.dir(), 0.5);
      const kk = Math.min(ds, 0.3) * 1.6;
      let f = [
        (w[0] + wk * (o.windK ?? 0.5) * (0.4 + t)) * kk,
        w[1] * 0.6 * kk + (o.up * (1 - t * (o.upFade ?? 0.5)) - o.sag * t * t * 2) * ds,
        w[2] * kk,
      ];
      if (o.out) f = mad(f, o.out, o.outK * ds);
      d = norm(add(d, f));
      const q = mad(p, d, ds);
      if (i > 2) {
        const r = rho(q, o.st);
        if (r > o.limit) {
          if (pts.length < 3) pts.push(q);
          break;
        }
        if (o.compete && t > 0.3) {
          const c = occ.get(keyOf(q));
          if (c !== undefined && c !== id && R() < o.compete) break;
        }
      }
      p = q;
      pts.push(p);
    }
    if (o.mark) for (let i = 2; i < pts.length; i++) occ.set(keyOf(pts[i]), id);
    for (let s = 0; s < 2; s++)
      for (let i = 1; i < pts.length - 1; i++) pts[i] = lerp3(pts[i], lerp3(pts[i - 1], pts[i + 1], 0.5), 0.5);
    return pts;
  };
  const lenOf = (pts) => {
    let l = 0;
    for (let i = 1; i < pts.length; i++) l += len(sub(pts[i], pts[i - 1]));
    return l;
  };
  const limbs = [];
  const perM = P.perM * (P.perMK ? P.perMK(ctx) : 1);
  const slots = [];
  for (const st of stems) {
    const y0 = Math.max(0.25, crownBase + 0.1 - (P.under ?? 0.3) * Math.min(1.5, Rc / 2)),
      y1 = st.top - 0.15;
    const cnt = Math.max(3, Math.round(((y1 - y0) * perM) / Math.pow(nSt, P.shareK ?? 0.6)));
    let az = R() * TAU;
    for (let i = 0; i < cnt; i++) {
      const f = (i + R.r(0.1, 0.9)) / cnt;
      az += (P.phyllo || GOLD) + R.r(-0.4, 0.4);
      let y = mix(y0, y1, f);
      if (P.tier) y = mix(y, y0 + Math.round((y - y0) / P.tier) * P.tier + R.r(-0.08, 0.08), 0.6);
      slots.push({ st, y: Math.min(y, y1), az, f });
    }
  }
  slots.sort((a, b) => b.y - a.y);
  let id = 0;
  for (const sl of slots) {
    const { st } = sl,
      t = S.tAtY(st, sl.y),
      A = S.at(st, t);
    let a = sl.az;
    const w0 = where(A.p);
    if (nSt > 1) {
      const outward = w0.r > 0.15 ? w0.a : st.az;
      a = outward + angD(a, outward) * (P.clumpFan ?? 0.55);
    }
    const u = sat((sl.y - crownBase) / crownH);
    if (R() < tab(gapT, a, u + 0.08) * 0.95) continue;
    if (R() < (P.skip ?? 0.1)) continue;
    const lb = lobeAt(a, u + 0.1);
    const hd = [Math.cos(a), 0, Math.sin(a)];
    const expo = wk * sat(-hd[0]);
    const ang = mix(P.angle[0], P.angle[1], Math.pow(u, P.anglePow || 1)) + R.g() * (P.angleSD ?? 0.14);
    const d0 = norm(add(mul(hd, Math.sin(ang)), mul(A.d, Math.cos(ang))));
    const reach = woodR * Math.max(0.25, env(sat(u + 0.15))) * tab(mod, a, u + 0.1);
    const L = clamp((reach / Math.max(0.35, Math.sin(ang))) * (P.reachK ?? 1.25) + 0.3, 0.4, H * 0.75) * R.r(0.85, 1.1);
    const dom = R() < (P.dominant ?? 0.3);
    const vig = lb.vigor * (dom ? R.r(1.0, 1.15) : R.r(P.weak ?? 0.7, 1.0));
    const pts = grow(A.p, d0, {
      L,
      up: (P.up ?? 0.2) * mix(0.8, 1.3, u),
      upFade: P.upFade,
      sag: (P.sag ?? 0.2) * mix(1.5, 0.4, u) * R.r(0.6, 1.4),
      wob: P.limbWob ?? 0.12,
      kink: P.kink ?? 0.06,
      limit: (P.limit ?? 1.0) * vig,
      compete: P.compete ?? 0.5,
      mark: true,
      id: ++id,
      maxN: 18,
      st,
    });
    const l = lenOf(pts);
    if (l < Math.min(0.5, L * 0.3) || pts.length < 3) continue;
    const b = S.add(pts, st.i, t, 1, { lobe: lb, id, u, vig, dom, st });
    if (expo > 0.45 && R() < expo) {
      b.dead = 1;
      b.extraW = 0.3;
      if (R() < 0.5) {
        S.truncate(b, 0.5);
        b.broken = true;
      } else deadTwigs(S, R, b, 3, 0.4);
      continue;
    }
    limbs.push(b);
  }
  const nDead = Math.floor((P.deadLimbs ?? 1.2) * ss(0.4, 1, age) + R() * 0.8);
  for (let i = 0; i < nDead && limbs.length > 8; i++) {
    const k = limbs.length - 1 - R.i(0, Math.min(5, limbs.length >> 2)),
      b = limbs.splice(k, 1)[0];
    b.dead = 1;
    b.extraW = 0.6 * (H / 10) ** 2 * 2;
    if (i === 0 || R() < 0.4) {
      S.truncate(b, R.r(0.3, 0.55));
      b.broken = true;
    } else deadTwigs(S, R, b, 5, 0.4);
  }
  const maxOrder = P.orders ?? 3;
  const levels = P.levels;
  let total = 0;
  for (const b of limbs) total += b.len;
  const expect = total * levels[0].perM * (1 + (levels[1] ? levels[1].perM * 0.5 : 0));
  const thin = Math.min(1, (P.maxKids ?? 650) / Math.max(1, expect));
  const branchOut = (b, lvl) => {
    const Lv = levels[lvl];
    if (!Lv || b.order >= maxOrder) return;
    const from = Lv.from ?? 0.25,
      cnt = b.len * (1 - from) * Lv.perM * thin * (b.dom ? 1.35 : 0.85);
    const n = Math.floor(cnt + R());
    let az = R() * TAU,
      side = R() < 0.5 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      if (S.B.length > 1300) return;
      const t = mix(from, 0.93, (i + R.r(0.1, 0.9)) / n),
        A = S.at(b, t);
      az += (P.phyllo || GOLD) + R.r(-0.4, 0.4);
      side = -side;
      const ang = Lv.angle + R.g() * 0.15;
      let d;
      const sd = cross(A.d, UP);
      if (Lv.flat && len(sd) > 0.2 && R() < Lv.flat) {
        const s = mul(norm(sd), side);
        d = norm(add(add(mul(A.d, Math.cos(ang)), mul(s, Math.sin(ang))), [0, (Lv.rise ?? 0.1) + R.g() * 0.25, 0]));
      } else {
        d = cone(A.d, ang, az);
        if (d[1] < -0.2 && !Lv.hang) d = norm([d[0], -d[1] * 0.5 + 0.1, d[2]]);
      }
      const L = clamp(b.len * Lv.len * (1 - (Lv.taper ?? 0.6) * t) * R.r(0.7, 1.25), Lv.minL ?? 0.25, Lv.maxL ?? 3);
      const pts = grow(A.p, d, {
        L,
        up: Lv.up ?? 0.2,
        upFade: Lv.upFade,
        sag: (Lv.sag ?? 0.2) * R.r(0.6, 1.4) * mix(1.3, 0.6, b.u ?? 0.5),
        wob: Lv.wob ?? 0.18,
        kink: Lv.kink ?? 0.05,
        limit: (Lv.limit ?? 1.08) * mix(1, b.vig || 1, 0.7),
        seg: Lv.seg || seg * 0.8,
        maxN: 8,
        id: b.id,
        st: b.st,
        compete: Lv.compete || 0,
        mark: !!Lv.compete,
        windK: 0.7,
      });
      if (pts.length < 3) continue;
      const c = S.add(pts, b.i, t, b.order + 1, { lobe: b.lobe, id: b.id, u: b.u, vig: b.vig, dom: b.dom, st: b.st });
      branchOut(c, lvl + 1);
    }
  };
  for (const b of limbs) branchOut(b, 0);
  const nStub = Math.round((P.stubs ?? 3) * (0.2 + age) * (0.6 + cr));
  for (let i = 0; i < nStub; i++) {
    const st = R.pick(stems),
      y = R.r(Math.max(0.5, crownBase * 0.45), crownBase + crownH * 0.15);
    const t = S.tAtY(st, y),
      A = S.at(st, t),
      a = R() * TAU,
      long = R() < 0.4,
      L = (long ? R.r(0.5, 1.2) : R.r(0.1, 0.35)) * clamp(H / 9, 0.5, 1.3);
    const b = S.add(
      path(A.p, [Math.cos(a), R.r(0.1, 0.8), Math.sin(a)], L, 0.2, (t, d) => jit(R, mad(d, DOWN, 0.06), 0.1), 6),
      st.i,
      t,
      1,
      { dead: 1, broken: !long, extraW: (long ? 0.25 : 0.15) * (H / 10) ** 2 * 2 },
    );
    if (long) deadTwigs(S, R, b, 3, 0.45);
  }
  if (P.extraWood) P.extraWood(ctx);
  const inset =
    P.inset0 ??
    (P.clumpR ?? 0.7) * clamp(H / 9, 0.6, 1.3) * (1 - (P.clumpIn ?? 0.62)) * 0.5 - (V.radius ? 0.06 * Rc : 0);
  const bodies = [];
  const radG = (a, u) => Math.max(0.05, env(u)) * (Rc - inset) * tab(mod, a, u);
  const shiftX = wk * Rc * 0.12;
  if (own) {
    for (const st of stems) {
      const q = st.pts[st.pts.length - 1],
        top = st.top + pad;
      const cache = [];
      for (let i = 0; i <= 24; i++) cache.push(S.at(st, S.tAtY(st, mix(crownBase, top, i / 24))).p);
      bodies.push({
        st,
        y0: crownBase,
        y1: top,
        at: (y) => {
          const c = cache[Math.round(sat((y - crownBase) / (top - crownBase)) * 24)];
          const k = P.ownK ?? 0.3;
          return [mix(c[0], q[0], k), mix(c[2], q[2], k)];
        },
        rad: (a, u) => Math.max(0.06, env(u)) * (Rc - inset) * own * tab(mod, a, u) * (st.rk || 1),
      });
    }
  } else if (wk > 0.05) {
    bodies.push({
      y0: crownBase,
      y1: H - inset,
      at: (y) => {
        const c = axisAt(y);
        return [c[0] + shiftX + wk * Rc * 0.25 * sat((y - crownBase) / crownH), c[1]];
      },
      rad: (a, u) => {
        const c = Math.cos(a),
          cut = wk * 0.22 * sat(0.5 - c * 0.5);
        const uu = Math.min(1, u / (1 - cut));
        return Math.max(0.04, Math.min(env(uu), Math.sqrt(Math.max(0, 1 - uu)) * 1.6)) * (Rc - inset) * tab(mod, a, u);
      },
    });
  } else bodies.push({ y0: crownBase, y1: H - inset * 0.7, at: axisAt, rad: radG });
  for (const b of S.B) if (b.order === 0) b.st = b;
  const vol = makeVolume(bodies);
  ctx.vol = vol;
  const chosen = fillCrown(ctx, vol, { gap: (p, a, u) => tab(gapT, a, u), lobeAt });
  const sideA = ctx.sideA || 1;
  let perInst = 0;
  for (const c of chosen) perInst += c.area;
  perInst = perInst / Math.max(1, chosen.length) || 0.3;
  const treeTone = R.g() * 0.04 + (V.tone || 0);
  for (const c of chosen) {
    c.tone =
      (P.tone ?? 0.5) +
      treeTone +
      (c.light - 0.6) * 0.6 +
      c.lobe.tone +
      (c.cl ? c.cl.tone * (P.clumpTone ?? 1.5) : -0.05) +
      (c.lump - 0.5) * (P.lumpTone ?? 0.3) +
      (c.h - 0.5) * 0.15 +
      R.g() * 0.08 +
      (c.toneAdd || 0);
    c.flex = c.flex ?? clamp(0.3 + 0.12 * c.b.order + 0.3 * c.t, 0, 1);
  }
  if (P.after) P.after(chosen, ctx);
  pruneBare(S, chosen, P.bareKeep ?? 0.05);
  const last = new Float32Array(S.B.length);
  for (const c of chosen) last[c.b.i] = Math.max(last[c.b.i], c.t);
  for (const b of S.B) if (!b.drop && b.parent >= 0) last[b.parent] = Math.max(last[b.parent], b.t);
  for (const b of S.B) {
    if (b.drop || b.dead || (b.keep && b.order > 0) || last[b.i] <= 0 || last[b.i] > 0.97) continue;
    const f = Math.max(last[b.i], b.order === 0 ? (P.stemKeep ?? (wk > 0.05 ? 0.5 : 0.7)) : 0.05);
    if (f * b.len < 0.05 || f > 0.97) continue;
    S.truncate(b, f);
    b.loads.length = 0;
    for (const k of b.kids) k.t = Math.min(1, k.t / f);
    b.rescale = f;
  }
  for (const c of chosen) if (c.b.rescale) c.t = Math.min(1, c.t / c.b.rescale);
  const dbh = Math.max(al.dbh, Math.min((2 * Rc) / 24, al.dbh * 1.8));
  const rBase = (dbh / 2) * (P.dbhK ?? 1) * Math.sqrt(1 + 0.45 * (nSt - 1)) * (nSt > 1 && dbh > al.dbh ? 0.8 : 1);
  const bb = fitBounds(S, kit, chosen, H, V.radius ?? V.r ?? 0, ctx);
  return finish(S, kit, kit.species, chosen, {
    rBase,
    exp: P.exp || 2.2,
    crownBase,
    rMin: P.rMin || 0.004,
    flare: P.flare ?? 0.3,
    lenW: perInst * 0.05,
    tipW: perInst * 0.12,
    extra: { sideArea: sideA, cover: ctx.coverEst, height: bb.top, radius: bb.r, crownBase: bb.base },
  });
}

function bounds(kit, chosen) {
  let top = 0,
    cx = 0,
    cz = 0,
    w = 0;
  const P = [],
    ys = [];
  for (const c of chosen) {
    const m = kit.modules[c.mod],
      q = quatFrom(c.dir, c.up || UP, c.roll || 0);
    for (const t of m.parts) {
      const p = mad(c.p, qrot(q, t.c), c.scale),
        r = t.r * c.scale;
      top = Math.max(top, p[1] + r);
      ys.push(p[1]);
      cx += p[0] * t.sil;
      cz += p[2] * t.sil;
      w += t.sil;
      P.push([p[0], p[2], r]);
    }
  }
  cx /= w;
  cz /= w;
  const ds = P.map((p) => Math.hypot(p[0] - cx, p[1] - cz) + p[2] * 0.5).sort((a, b) => a - b);
  ys.sort((a, b) => a - b);
  return { top, r: ds[Math.floor(ds.length * 0.92)], base: Math.max(0, ys[Math.floor(ys.length * 0.02)]) };
}

function fitBounds(S, kit, chosen, H, Rt, ctx) {
  if (!chosen.length) return { top: H, r: 1, base: 0 };
  const b0 = bounds(kit, chosen);
  const fy = clamp(H / b0.top, 0.85, 1.18),
    fx = Rt ? clamp(Rt / b0.r, 0.8, 1.35) : 1;
  if (Math.abs(fy - 1) < 0.01 && Math.abs(fx - 1) < 0.01) return b0;
  const T = (p) => [p[0] * fx, p[1] > 0 ? p[1] * fy : p[1], p[2] * fx];
  for (const b of S.B) b.pts = b.pts.map(T);
  for (const c of chosen) {
    const p = T(c.p);
    c.c = add(c.c, sub(p, c.p));
    c.p = p;
  }
  return bounds(kit, chosen);
}

export function deadTwigs(S, R, b, n, k) {
  for (let i = 0; i < n; i++) {
    const t = R.r(0.35, 0.95),
      A = S.at(b, t),
      L = Math.max(0.15, b.len * k * R.r(0.5, 1.1) * (1.2 - t * 0.6));
    const d = cone(A.d, R.r(0.5, 0.9), R() * TAU);
    const c = S.add(
      path(A.p, d, L, 0.18, (t, d) => jit(R, d, 0.16), 6),
      b.i,
      t,
      b.order + 1,
      { dead: 1 },
    );
    if (L > 0.5 && b.order < 3) deadTwigs(S, R, c, 2, 0.5);
  }
}
