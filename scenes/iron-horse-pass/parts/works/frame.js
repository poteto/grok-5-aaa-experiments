//
//
import { IN, FT, ALLOW, pierReaction, sizePost, sizeBrace, sizeStrut, colAllow } from './eng.js';
import { TIE_TOP } from './dims.js';
import { CROSS, TRUSS } from './site.js';
import { MAT, SHAPE, CL, add, sub, mul, mad, dot, cross, len, nrm, mix, clamp, lerp, rng, keyOf, UP } from './kit.js';

export const FRAME = {
  pitch: 3.9,
  splay: 0.12,
  post: 0.3,
  plies: 4,
  plyW: 0.18,
  gap: 0.04,
  strD: 0.55,
  corbD: 0.26,
  corbL: 1.9,
  bolt: 0.045,
  over: 0.4,
  lift: 1.25,
};

//
//
export const SWITCH = { frame: 1, timber: 1, tone: 1, stone: 1, track: 1 };

export function reframe(W, E, rebuild = true) {
  const { C, Y, HD, RD } = E;
  const keepR = W.R;
  W.R = rng(1888);
  const R = rng(4242);
  const F = FRAME;
  const oldCap = E.capBot,
    U0 = 54 * IN,
    BAT = 0.25;
  const ub = (y) => U0 + BAT * Math.max(0, oldCap - y);
  const STR_TOP = E.strTop,
    SD = F.strD,
    STR_BOT = STR_TOP - SD;
  const CAP_TOP = STR_BOT - F.corbD,
    CAP_D = 0.36,
    CAP_BOT = CAP_TOP - CAP_D;
  const A = F.post,
    SILL = 0.32;
  const SN = F.plies,
    SW = F.plyW,
    GAP = F.gap,
    SCW = SN * SW + (SN - 1) * GAP,
    SC = 0.78;
  const TW = E.tower,
    tw0 = TW.s0,
    tw1 = TW.s1,
    TG = TRUSS.halfGauge,
    TOP = E.truss.top,
    BOT = E.truss.bot,
    SEAT = E.truss.seat;
  const tL = TRUSS.s1 - TRUSS.s0;
  const O = C(0, 0, 0),
    sc = Math.hypot(...sub(C(1, 0, 0), O).map((v, i) => (i === 1 ? 0 : v)));
  const sOf = (p) => ((p[0] - O[0]) * HD[0] + (p[2] - O[2]) * HD[2]) / sc;
  const lOf = (p) => (p[0] - O[0]) * RD[0] + (p[2] - O[2]) * RD[2];
  const uOf = (p) => p[1] - Y(sOf(p));
  if (!rebuild) {
    for (const p of W.parts)
      if (p.mat === MAT.WOOD && p.role && p.shape !== SHAPE.BARREL) {
        p.hero = 1;
        p.camp = 0;
        p.lot = (p.scope || 'x').replace(/\+.*/, '');
      }
    W.frame = { sOf, lOf, uOf, old: 1 };
    return W.frame;
  }
  //
  const drop = new Set();
  const gone = new Set(['stringer', 'chock']);
  for (const p of W.parts) {
    if (p.mat !== MAT.WOOD && p.mat !== MAT.IRON) continue;
    const sc_ = p.scope || '';
    if (p.role === 'decktie' || p.shape === SHAPE.BARREL || p.shape === SHAPE.BUCKET) continue;
    if (p.role === 'proxy') {
      const r = p.of?.role;
      if (r === 'stringer') drop.add(p);
      continue;
    }
    if (p.mat === MAT.WOOD) {
      if (gone.has(p.role) || /^(bent|bay|tower|pony|tie|underdeck)/.test(sc_)) drop.add(p);
      continue;
    }
    if (p.host && p.host.role) {
      if (gone.has(p.host.role) || /^(bent|bay|tower|pony|tie)/.test(p.host.scope || '')) drop.add(p);
      continue;
    }
    if (p.shape === SHAPE.TIE || p.shape === SHAPE.SPIKE) continue;
    const s = sOf(p.c),
      u = uOf(p.c);
    if (
      s < tw1 + 0.8 &&
      u < E.strBot - 0.02 &&
      (s < tw0 - 0.3 || u < SEAT - 0.1 || (p.shape === SHAPE.BOLT && s < tw1 - 0.7))
    )
      drop.add(p);
  }
  W.parts = W.parts.filter((p) => !drop.has(p));
  E.plates = E.plates.filter((q) => !drop.has(q.host));
  const first = W.parts.length;
  //
  let camp = 0,
    lot = '';
  //
  const streams = new Map(),
    streamOf = (k) => streams.get(k) || streams.set(k, rng(keyOf(k))).get(k);
  const M = (role, a, b, w, d, hint = UP, o = {}) =>
    W.beam(a, b, w, d, hint, { role, hero: 1, camp, lot, scope: 'new', seed: streamOf(lot + role)(), ...o });
  const pin = (c, n, m, r = F.bolt) =>
    W.bolt(c, n, m, r, { keep: [0.09, 0.85], hero: 1, seed: R(), shape: SHAPE.HBOLT });
  const iron = (a, b, w, d, hint = UP, o = {}) =>
    W.beam(a, b, w, d, hint, { mat: MAT.IRON, cl: CL.MID, small: 1, keep: [0.2, 0.8], ...o });
  const proxy = (a, b, w, d, hint, of) =>
    of && W.beam(a, b, w, d, hint, { role: 'proxy', cl: CL.FARONLY, of, mat: of.mat, hero: 1 });
  //
  function lap(role, P, N, u0, v0, u1, v1, t, w, posts, o = {}) {
    const du = u1 - u0,
      dv = v1 - v0,
      L = Math.hypot(du, dv);
    if (L < 0.6) return null;
    const eu = du / L,
      ev = dv / L,
      e0 = o.e0 ?? 0.3,
      e1 = o.e1 ?? e0;
    const m = M(role, P(u0 - eu * e0, v0 - ev * e0), P(u1 + eu * e1, v1 + ev * e1), t, w, N, {
      flat: 1,
      ...(o.opt || {}),
    });
    if (!m) return null;
    for (const [a0, b0, a1, b1, pm] of posts) {
      const pu = a1 - a0,
        pv = b1 - b0,
        den = du * pv - dv * pu;
      if (Math.abs(den) < 1e-6) continue;
      const q = ((a0 - u0) * pv - (b0 - v0) * pu) / den,
        r = ((a0 - u0) * dv - (b0 - v0) * du) / den;
      if (q < -0.08 || q > 1.08 || r < -0.2 || r > 1.2) continue;
      const end = q < 0.06 || q > 0.94,
        cu = u0 + du * q,
        cv = v0 + dv * q;
      const ks = end && o.pair !== false ? [-1, 1] : [0];
      for (const k of ks) {
        const sh = end ? (q < 0.5 ? 1 : -1) * (o.inset ?? 0) : 0;
        const c = P(cu + eu * (k * 0.085 + sh) - ev * k * 0.06, cv + ev * (k * 0.085 + sh) + eu * k * 0.06);
        pin(mad(c, N, t / 2), N, m);
      }
      if (pm && o.back) pin(mad(P(cu, cv), N, -(t / 2 + o.back)), mul(N, -1), pm);
      if (o.fill) {
        //
        const c = mad(P(cu, cv), N, -(t / 2 + o.fill / 2)),
          d = nrm(sub(P(a1, b1), P(a0, b0)));
        M('block', mad(c, d, -0.2), mad(c, d, 0.2), o.fill, 0.26, N, { cl: CL.MID, keep: [0.2, 0.8] });
      }
    }
    return m;
  }
  //
  const near = E.frames.filter((b) => b.s < tw0 && !b.masonry && b.stories);
  const nb = near.length;
  const bayL = nb > 1 ? near[1].s - near[0].s : 14 * FT;
  //
  let PITCH = F.pitch;
  {
    const hs = near
      .map((b) => CAP_BOT - b.base - SILL)
      .filter((h) => h > 9)
      .sort((a, b) => a - b);
    if (hs.length) {
      const h = hs[Math.max(0, hs.length - 2)];
      PITCH = h / Math.max(1, Math.round(h / F.pitch));
    }
  }
  const live = pierReaction(bayL, bayL);
  const line = (k) => CAP_BOT - k * PITCH;
  const plan = (base) => {
    const foot = base + SILL,
      L = [CAP_BOT],
      H = CAP_BOT - foot,
      k = Math.floor((H + 0.25) / PITCH),
      rem = H - k * PITCH;
    for (let i = 1; i <= k; i++) L.push(line(i));
    if (k && rem < (k === 1 ? 1.3 : 2.2)) L[k] = foot;
    else L.push(foot);
    return L;
  };
  //
  const isTower = (i) => i >= 0 && i < nb - 1 && (nb - 1 - i) % 2 === 1;
  const campOf = (i, k, what) => {
    if (what === 'bay' && i === nb - 4 && k <= 1) return 2;
    if (what === 'bent' && i === nb - 4 && k === 1) return 2;
    if (what === 'bay' && i === nb - 6) return 1;
    return 0;
  };
  const ref = E.refuges[0];
  const bents = near.map((b, i) => ({ s: b.s, i, base: b.base, L: plan(b.base), kind: b.kind, flex: b.flex, H: b.H }));
  //
  for (const b of bents) {
    const dir = isTower(b.i) ? 1 : isTower(b.i - 1) ? -1 : 0,
      o = bents[b.i + dir];
    const H = dir && o ? Math.min(CAP_BOT - b.base, CAP_BOT - o.base) : 0;
    const held = ref && Math.abs(ref.s - b.s) < 0.1,
      pairHeld = ref && o && Math.abs(ref.s - o.s) < 0.1;
    const lean = H > 6 && !held ? Math.min(F.splay, H / 22) * (pairHeld ? 1.5 : 1) : 0,
      foot = CAP_BOT - H;
    b.lean = lean;
    b.S = (y) => b.s + dir * lean * clamp((y - foot) / Math.max(H, 1));
  }
  const UP_ = SC;
  const BT = 0.1,
    BW = 0.21;
  function frameBent(b) {
    const n = b.L.length - 1,
      H = CAP_BOT - b.base,
      s = b.S(CAP_BOT);
    W.flex = b.flex || [Y(s, b.base), 1 / (H + 1)];
    camp = 0;
    lot = 'b' + b.i;
    const cl = 2.45,
      cr = ub(CAP_BOT) + A / 2 + F.over;
    const cap = M('cap', C(s, -cl, CAP_TOP - CAP_D / 2), C(s, cr, CAP_TOP - CAP_D / 2), CAP_D, A + 0.02, UP, {
      open: 3,
    });
    b.cap = cap;
    b.st = [];
    for (const sd of [-1, 1]) {
      const half = F.corbL / 2,
        a0 = b.i === 0 ? s - 0.3 : s - half;
      for (let j = 0; j < 3; j++) {
        const cw = SCW / 3,
          l = sd * SC + (j - 1) * cw;
        const m = M(
          'corbel',
          C(a0, l, STR_BOT - F.corbD / 2),
          C(s + half, l, STR_BOT - F.corbD / 2),
          F.corbD,
          cw - 0.012,
          UP,
          { form: 'corbel', cl: CL.NEAR, inner: j !== (sd > 0 ? 2 : 0) },
        );
        if (j === (sd > 0 ? 2 : 0)) {
          proxy(
            C(a0, sd * SC, STR_BOT - F.corbD / 2),
            C(s + half, sd * SC, STR_BOT - F.corbD / 2),
            F.corbD,
            SCW,
            UP,
            m,
          );
          for (const d of [-0.5, 0.5])
            if (s + d > a0 + 0.1) pin(C(s + d, l + (sd * cw) / 2, STR_BOT - F.corbD / 2 + 0.02), mul(RD, sd), m);
        }
      }
    }
    const gapB = ub(b.L[n]) - UP_;
    const fr = gapB > 2.4 ? [0, 0.5, 1] : [0, 1];
    const U = (f, sd, y) => sd * lerp(UP_, ub(y), f);
    for (let k = 0; k < n; k++) {
      camp = campOf(b.i, k, 'bent');
      lot = 'b' + b.i + '.' + k;
      const yT = b.L[k] - (k ? SILL : 0),
        yB = b.L[k + 1],
        hh = yT - yB,
        bottom = k === n - 1;
      const out = ub(yB - SILL) + A / 2;
      const ext = bottom ? Math.min(out + 0.25, ub(b.base) + 0.45) : out + F.over;
      const sB = b.S(yB),
        sT = b.S(yT);
      const sill = M('sill', C(sB, -ext, yB - SILL / 2), C(sB, ext, yB - SILL / 2), SILL, A, UP, {
        open: 3,
        creo: bottom ? 0.35 : 0,
        foot: bottom ? 1 : 0,
      });
      const posts = [];
      for (const sd of [-1, 1])
        for (const f of fr) {
          if (f > 0 && f < 1 && ub(yT) - UP_ < 1.5) continue;
          const u0 = U(f, sd, yB),
            u1 = U(f, sd, yT);
          const P = live * (f === 0 ? 0.36 : f === 1 ? 0.14 : 0.12) + 14 * (CAP_BOT - yB + 2) * 0.3;
          const sz = sizePost(P * 1.6, hh, 12) || { a: 16 * IN };
          const wide = f === 0 ? Math.min(Math.max(sz.a, 0.32), k > 1 ? 0.38 : 0.34) : f === 1 ? A : 0.28;
          const m = M(f ? 'batter' : 'post', C(sB, u0, yB), C(sT, u1, yT), A, wide, HD, {
            cut0: UP,
            cut1: UP,
            foot: bottom ? 1 : 0.5,
            inner: f < 1,
          });
          posts.push([u0, yB, u1, yT, m, f, sd]);
          if (!k && f === 1) pin(C(s, u1 + sd * 0.05, CAP_TOP), UP, cap);
        }
      if (k >= 1 && 2 * ub(yB) > 7) {
        const m = M('post', C(sB, 0, yB), C(sT, 0, yT), A, 0.32, HD, {
          cut0: UP,
          cut1: UP,
          inner: 1,
          foot: bottom ? 1 : 0.5,
        });
        posts.push([0, yB, 0, yT, m, -1, 0]);
      }
      b.st.push({ yT, yB, posts, sill, k, bottom });
      if (hh < 1.2) continue;
      const P2 = (sg, t) => (u, v) => C(b.S(v) + sg * (A / 2 + t / 2), u, v);
      const eT = yT - 0.3,
        eB = yB + 0.3,
        flip = b.i % 2 ? 1 : -1;
      const ratio = (2 * ub((yB + yT) / 2)) / (eT - eB),
        hasC = posts.some((p) => p[5] === -1);
      const spans =
        ratio < 1.6
          ? [[-1, 1]]
          : hasC
            ? [
                [-1, 0],
                [0, 1],
              ]
            : [
                [-1, 0.01],
                [-0.01, 1],
              ];
      const at = (c, y) => (c === 0 ? 0 : Math.abs(c) < 0.5 ? Math.sign(c) * UP_ : c * ub(y));
      const bw = k > 1 ? BW + 0.03 : BW;
      for (const [c0, c1] of spans) {
        const e0 = Math.abs(c0) === 1 ? 0.3 : 0.15,
          e1 = Math.abs(c1) === 1 ? 0.3 : 0.15;
        lap('sway', P2(flip, BT), mul(HD, flip), at(c0, eB), eB, at(c1, eT), eT, BT, bw, posts, {
          e0,
          e1,
          pair: false,
        });
        lap('sway', P2(-flip, BT), mul(HD, -flip), at(c1, eB), eB, at(c0, eT), eT, BT, bw, posts, {
          e0: e1,
          e1: e0,
          pair: false,
        });
      }
      //
      if (bottom && k >= 1)
        for (const sg of [-1, 1]) {
          const y = b.L[k] - SILL / 2,
            w = ub(y) + 0.1;
          lap('sash', P2(sg, BT), mul(HD, sg), -w, y, w, y, BT, 0.22, posts, { e0: 0.2, pair: false });
        }
    }
    W.flex = null;
  }
  bents.forEach(frameBent);
  //
  const GT = 0.12,
    GW = 0.24;
  const flank = (sd, out) => (s, y) => C(s, sd * (ub(y) + out), y);
  const nrmF = (sd) => nrm(add(mul(RD, sd), [0, BAT, 0]));
  const bays = [];
  for (let i = 0; i + 1 < nb; i++) bays.push({ i, A: bents[i], B: bents[i + 1], tower: isTower(i) });
  for (const q of bays) {
    q.P = [];
    for (let k = 0; k < Math.min(q.A.st.length, q.B.st.length); k++) {
      const sa = q.A.st[k],
        sb = q.B.st[k];
      if (Math.abs(sa.yT - sb.yT) > 0.05) break;
      q.P.push({ k, yT: sa.yT, yB: Math.max(sa.yB, sb.yB), shared: Math.abs(sa.yB - sb.yB) < 0.05 });
    }
  }
  const leg = (S, k, sd) => {
    const st = S.st[k];
    return [S.S(st.yB), st.yB, S.S(st.yT), st.yT, st.posts.find((o) => o[5] === 1 && o[6] === sd)?.[4]];
  };
  //
  function cross2(role, P, N, a, b, c, d, t, w, ps, e = 0.3) {
    //
    const m = lap(role, P, N, a[0], a[1], b[0], b[1], t, w, ps, { e0: e, pair: false });
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    //
    const r = [b[0] - a[0], b[1] - a[1]],
      s2 = [d[0] - c[0], d[1] - c[1]],
      den = r[0] * s2[1] - r[1] * s2[0];
    const u = ((c[0] - a[0]) * s2[1] - (c[1] - a[1]) * s2[0]) / den;
    mid[0] = a[0] + r[0] * u;
    mid[1] = a[1] + r[1] * u;
    const L2 = Math.hypot(...s2),
      g = (w * 0.5) / Math.max(0.5, Math.abs(den) / (Math.hypot(...r) * L2));
    const ex = s2[0] / L2,
      ey = s2[1] / L2;
    const cutN = nrm(cross(sub(P(b[0], b[1]), P(a[0], a[1])), N));
    const seed = streamOf(lot + 'x')();
    for (const [p0, sg] of [
      [c, -1],
      [d, 1],
    ]) {
      const q0 = [mid[0] + ex * g * sg, mid[1] + ey * g * sg];
      const h = lap(role, P, N, p0[0], p0[1], q0[0], q0[1], t, w, ps, {
        e0: e,
        e1: 0,
        pair: false,
        opt: { cut1: cutN, seed: seed },
      });
      if (h) h.twin = seed;
    }
    if (m) pin(mad(P(mid[0], mid[1]), N, t / 2), N, m);
    return m;
  }
  const girtY = (yB) => yB + GW / 2 + 0.01;
  const braced = (p) => p && p.yT - p.yB >= 1.8;
  //
  for (const sd of [-1, 1]) {
    const N = nrmF(sd),
      P = flank(sd, A / 2 + GT / 2),
      maxK = Math.max(0, ...bays.map((q) => q.P.length));
    for (let k = 0; k < maxK; k++) {
      const ok = (j) => j < bays.length && braced(bays[j].P[k]) && bays[j].P[k].shared;
      for (let i = 0; i < bays.length;) {
        if (!ok(i)) {
          i++;
          continue;
        }
        let j = i;
        while (ok(j) && Math.abs(bays[j].P[k].yB - bays[i].P[k].yB) < 0.05) j++;
        const y = girtY(bays[i].P[k].yB);
        for (let a = i; a < j;) {
          const b = Math.min(j, a + (a === i && (k + (sd > 0 ? 1 : 0)) % 2 ? 1 : 2));
          W.flex = bays[a].B.flex;
          camp = 0;
          lot = 'g' + k + '.' + sd + '.' + a;
          const x0 = bays[a].A.S(y) + (a === i ? -0.38 : 0.005),
            x1 =
              bays[b - 1].B.S(y) +
              (b === j ? (b === bays.length && k > 0 && !bays[b - 1].B.st[k].bottom ? 0 : 0.38) : -0.005);
          const g = M('girt', P(x0, y), P(x1, y), GT, GW, N, { flat: 1 });
          for (let e = a; e <= b; e++) {
            const S = bents[e];
            pin(mad(P(S.S(y) + (e === a && a > i ? 0.08 : e === b && b < j ? -0.08 : 0), y), N, GT / 2), N, g);
          }
          a = b;
        }
        i = j;
      }
    }
  }
  //
  const knees = (xa, xb, sd) => {
    const N = nrmF(sd),
      P = flank(sd, 0),
      y0 = CAP_BOT - 1.3,
      y1 = CAP_BOT - 0.11,
      r = 1.25;
    M('strain', P(xa, y1), P(xb, y1), 0.22, 0.22, N);
    for (const [x, d] of [
      [xa, 1],
      [xb, -1],
    ])
      M('knee', P(x, y0), P(x + d * r, y1 - 0.11), 0.2, 0.2, N, { cut0: HD, cut1: UP });
  };
  for (const q of bays) {
    W.flex = q.B.flex || q.A.flex;
    camp = 0;
    lot = 'k' + q.i;
    if (!q.tower && braced(q.P[0])) for (const sd of [-1, 1]) knees(q.A.S(CAP_BOT) + A / 2, q.B.S(CAP_BOT) - A / 2, sd);
    const nP = q.P.filter(braced).length;
    for (const p of q.P) {
      const { k, yT, yB } = p,
        hh = yT - yB;
      if (hh < 1.8) continue;
      W.flex = q.B.flex || q.A.flex;
      camp = campOf(q.i, k, 'bay');
      lot = 'y' + q.i + '.' + k;
      for (const sd of [-1, 1]) {
        const N = nrmF(sd),
          ps = [leg(q.A, k, sd), leg(q.B, k, sd)];
        const xa = (y) => q.A.S(y),
          xb = (y) => q.B.S(y),
          gy = girtY(yB);
        const lo = gy + GW / 2 + 0.24,
          hi = yT - 0.26,
          w = k > 1 ? BW + 0.03 : BW;
        if (q.tower) {
          if (!p.shared)
            lap('girt', flank(sd, A / 2 + GT / 2), N, xa(gy), gy, xb(gy), gy, GT, GW, ps, { e0: 0.38, pair: false });
          cross2(
            'brace',
            flank(sd, A / 2 + BT / 2),
            N,
            [xa(lo), lo],
            [xb(hi), hi],
            [xb(lo), lo],
            [xa(hi), hi],
            BT,
            w,
            ps,
            0.28,
          );
        } else if (k >= 1 && p.shared) {
          //
          const I = flank(sd, -(A / 2 + 0.045)),
            Ni = mul(N, -1),
            fl = (q.i >> 1) % 2;
          const [u0, u1] = fl ? [xb, xa] : [xa, xb];
          if (k === nP - 1 && nP >= 3)
            cross2('brace', I, Ni, [xa(lo), lo], [xb(hi), hi], [xb(lo), lo], [xa(hi), hi], 0.09, 0.17, ps, 0.25);
          else lap('brace', I, Ni, u0(lo), lo, u1(hi), hi, 0.09, 0.18, ps, { e0: 0.25, pair: false, back: A });
        }
      }
      //
      if (q.tower)
        for (const sd of [-1, 1]) {
          const l = sd * UP_,
            x0 = q.A.S(yB) + A / 2,
            x1 = q.B.S(yB) - A / 2;
          M('girt', C(x0, l, yB + 0.12), C(x1, l, yB + 0.12), 0.24, 0.16, UP, { inner: 1 });
          const y0 = yB + 0.45,
            y1 = yT - 0.25,
            d = (k + (sd > 0 ? 1 : 0)) % 2;
          M(
            'strut',
            C(d ? q.A.S(y0) + A / 2 : q.B.S(y0) - A / 2, l, y0),
            C(d ? q.B.S(y1) - A / 2 : q.A.S(y1) + A / 2, l, y1),
            0.14,
            0.2,
            RD,
            { cut0: HD, cut1: HD, inner: 1 },
          );
        }
    }
  }
  W.flex = null;
  //
  buildTower();
  function buildTower() {
    const capD = 0.42,
      head = SEAT - capD,
      base = TW.base,
      sillD = 0.38,
      foot = base + sillD;
    //
    const TWU = TG + 0.15,
      TWB = 1 / 5.8,
      RAKE0 = 1 / 9,
      RAKE1 = 1 / 28,
      head0 = SEAT - 16 * IN;
    const dep = (y) => Math.max(0, head0 - y);
    const fS = (e, y) => (e ? tw1 - 0.15 + RAKE1 * dep(y) : tw0 - RAKE0 * dep(y));
    const fL = (sd, y) => sd * (TWU + TWB * dep(y));
    const at = (e, sd, y, ds = 0, dl = 0) => C(fS(e, y) + ds, fL(sd, y) + dl, y);
    W.flex = [Y(tw0, base), 1 / (TW.H + 4)];
    camp = 0;
    lot = 'tower';
    //
    const L = [head];
    for (let k = 1; line(k) > foot + 1.8; k++) if (line(k) < head - 2.4) L.push(line(k));
    L.push(foot);
    const la = 0.38,
      pr = 0.21,
      oL = pr + la / 2,
      oT = la / 2;
    const TS = 0.4;
    //
    for (const sd of [-1, 1])
      for (const q of [-1, 1])
        M(
          'sill',
          at(0, sd, foot - sillD / 2, -0.45, q * pr),
          at(1, sd, foot - sillD / 2, 0.4, q * pr),
          sillD * 0.97,
          la * 0.97,
          UP,
          { creo: 0.35, foot: 1 },
        );
    for (const e of [0, 1]) {
      const lc = fL(1, head) + oL + 0.4;
      M('cap', C(fS(e, head), -lc, SEAT - capD / 2), C(fS(e, head), lc, SEAT - capD / 2), capD, la + 0.06, UP, {
        open: 3,
      });
    }
    for (let k = 0; k + 1 < L.length; k++) {
      lot = 't' + k;
      camp = 0;
      const yT = L[k] - (k ? TS : 0),
        yB = L[k + 1],
        bottom = k + 2 === L.length,
        hh = yT - yB;
      for (const e of [0, 1]) {
        const d = bottom ? sillD : TS,
          ext = fL(1, yB - d) + oL + (bottom ? 0.12 : 0.42),
          s = fS(e, yB);
        M('sill', C(s, -ext, yB - d / 2), C(s, ext, yB - d / 2), d, la + 0.06, UP, {
          open: 3,
          creo: bottom ? 0.35 : 0,
          foot: bottom ? 1 : 0,
        });
        const posts = [];
        for (const sd of [-1, 1]) {
          for (const q of [-1, 1]) {
            const m = M('batter', at(e, sd, yB, 0, q * pr), at(e, sd, yT, 0, q * pr), la, la, HD, {
              cut0: UP,
              cut1: UP,
              foot: bottom ? 1 : 0.5,
              inner: q !== sd,
            });
            if (q === sd) posts.push([fL(sd, yB), yB, fL(sd, yT), yT, m]);
          }
          //
          for (let y = yB + 0.8; y < yT - 0.5; y += 1.4)
            M('block', at(e, sd, y - 0.2), at(e, sd, y + 0.2), la * 0.9, 0.06, HD, { cl: CL.MID });
          const m = M('post', C(fS(e, yB), sd * UP_, yB), C(fS(e, yT), sd * UP_, yT), la, 0.4, HD, {
            cut0: UP,
            cut1: UP,
            inner: 1,
          });
          posts.push([sd * UP_, yB, sd * UP_, yT, m]);
        }
        //
        const sg = e ? 1 : -1,
          t = 0.12,
          lo = yB + 0.35,
          hi = yT - 0.35;
        const P = (io) => (u, v) => C(fS(e, v) + io * (oT + t / 2), u, v);
        lap('sway', P(sg), mul(HD, sg), fL(-1, lo), lo, fL(1, hi), hi, t, 0.24, posts, {
          e0: 0.45,
          e1: 0.45,
          pair: false,
        });
        lap('sway', P(-sg), mul(HD, -sg), fL(1, lo), lo, fL(-1, hi), hi, t, 0.24, posts, { e0: 0.4, pair: false });
      }
      for (const sd of [-1, 1]) {
        const N = nrm(add(mul(RD, sd), [0, TWB, 0]));
        const P = (out) => (s, y) => C(s, fL(sd, y) + sd * out, y);
        const gy = yB + 0.15,
          G = P(oL + 0.07);
        const ps = [0, 1].map((e) => [fS(e, yB), yB, fS(e, yT), yT, null]);
        lap('girt', G, N, fS(0, gy), gy, fS(1, gy), gy, 0.14, 0.28, ps, { e0: 0.45, pair: false });
        const lo = gy + 0.42,
          hi = yT - 0.3;
        cross2(
          'brace',
          P(oL + 0.06),
          N,
          [fS(0, lo), lo],
          [fS(1, hi), hi],
          [fS(1, lo), lo],
          [fS(0, hi), hi],
          0.12,
          0.24,
          ps,
          0.35,
        );
        //
        M(
          'strut',
          C(fS(1, lo) - oT, fL(sd, lo) - sd * pr, lo),
          C(fS(0, hi) + oT, fL(sd, hi) - sd * pr, hi),
          0.16,
          0.22,
          RD,
          { cut0: HD, cut1: HD, inner: 1 },
        );
      }
    }
    //
    //
    lot = 'pony';
    const rear = fS(0, head),
      fore = E.towerHead;
    const BOLD = BOT - SEAT,
      PU = TG;
    for (const sd of [-1, 1]) {
      for (const q of [-1, 1])
        M(
          'bolster',
          C(rear + A / 2 + 0.02, sd * TG + q * 0.24, BOT - BOLD / 2),
          C(tw1 + 0.45, sd * TG + q * 0.24, BOT - BOLD / 2),
          BOLD,
          0.44,
          UP,
          { creo: 0.3, open: 2 },
        );
      M(
        'bolster',
        C(rear + A / 2 + 0.02, sd * UP_, BOT - BOLD / 2),
        C(fore + 0.4, sd * UP_, BOT - BOLD / 2),
        BOLD,
        0.4,
        UP,
        { creo: 0.3, inner: 1 },
      );
    }
    for (const s of [rear, fore]) {
      const isR = s === rear,
        y0 = isR ? SEAT : BOT,
        ou = isR ? TWU : PU;
      M('cap', C(s, -2.75, CAP_TOP - CAP_D / 2), C(s, 2.75, CAP_TOP - CAP_D / 2), CAP_D, A + 0.02, UP, { open: 3 });
      for (const sd of [-1, 1]) {
        const a0 = s - (isR ? 1.2 : 0.7),
          a1 = s + (isR ? 1.0 : 0.8);
        let m;
        for (let j = 0; j < 3; j++) {
          const cw = SCW / 3;
          const c = M(
            'corbel',
            C(a0, sd * SC + (j - 1) * cw, STR_BOT - F.corbD / 2),
            C(a1, sd * SC + (j - 1) * cw, STR_BOT - F.corbD / 2),
            F.corbD,
            cw - 0.012,
            UP,
            { form: 'corbel', cl: CL.NEAR, inner: j !== (sd > 0 ? 2 : 0) },
          );
          if (j === (sd > 0 ? 2 : 0)) m = c;
        }
        proxy(C(a0, sd * SC, STR_BOT - F.corbD / 2), C(a1, sd * SC, STR_BOT - F.corbD / 2), F.corbD, SCW, UP, m);
        for (const d of [-0.6, 0.6])
          pin(C(s + d * (isR ? 1 : 0.7), sd * (SC + SCW / 2), STR_BOT - F.corbD / 2 + 0.03), mul(RD, sd), m);
      }
      const posts = [];
      for (const sd of [-1, 1]) {
        const m = M('post', C(s, sd * UP_, y0), C(s, sd * UP_, CAP_BOT), A, 0.4, HD, { inner: 1 });
        posts.push([sd * UP_, y0, sd * UP_, CAP_BOT, m]);
        if (isR) {
          for (const q of [-1, 1]) {
            const c = M('batter', C(s, sd * ou + q * pr, y0), C(s, sd * ou + q * pr, CAP_BOT), A, la, HD, {
              inner: q !== sd,
            });
            if (q === sd) posts.push([sd * ou, y0, sd * ou, CAP_BOT, c]);
          }
        } else {
          const c = M('post', C(s, sd * ou, y0), C(s, sd * ou, CAP_BOT), A, 0.4, HD);
          posts.push([sd * ou, y0, sd * ou, CAP_BOT, c]);
        }
      }
      const t = 0.1,
        P = (sg) => (u, v) => C(s + sg * (A / 2 + t / 2), u, v);
      lap('sway', P(-1), mul(HD, -1), -ou, y0 + 0.4, ou, CAP_BOT - 0.4, t, 0.22, posts, { e0: 0.35, pair: false });
      if (isR) lap('sway', P(1), HD, ou, BOT + 0.4, -ou, CAP_BOT - 0.4, t, 0.22, posts, { e0: 0.35, pair: false });
    }
    for (const sd of [-1, 1]) {
      //
      const x0 = rear + A / 2,
        x1 = fore - A / 2,
        lo = BOT + 0.3,
        hi = CAP_BOT - 0.3;
      M('strut', C(x0, sd * (PU + 0.08), lo), C(x1, sd * (PU + 0.08), hi), 0.14, 0.22, RD, { cut0: HD, cut1: HD });
      M('strut', C(x1, sd * (PU - 0.08), lo), C(x0, sd * (PU - 0.08), hi), 0.14, 0.22, RD, { cut0: HD, cut1: HD });
    }
    //
    const last = bents[bents.length - 1];
    if (last && last.st.length > 1) {
      lot = 'link';
      camp = 0;
      W.flex = last.flex;
      for (const sd of [-1, 1]) {
        const N = nrmF(sd),
          xa = last.S(CAP_BOT) + A / 2,
          xb = rear - A / 2,
          lo = CAP_BOT - 1.7,
          hi = CAP_BOT - 0.12;
        const P = (x, y) => C(x, sd * lerp(ub(y), TWU + pr, (x - xa) / (xb - xa)), y);
        M('girt', P(xa, lo), P(xb, lo), 0.26, 0.28, N);
        M('web', P(xa, hi), P(xb, hi), 0.26, 0.24, N);
        const n = 3,
          st = (xb - xa) / n,
          y0 = lo + 0.14,
          y1 = hi - 0.12;
        for (let i = 0; i < n; i++) {
          const x0 = xa + i * st + 0.15,
            x1 = xa + (i + 1) * st - 0.15,
            up = i !== 1;
          M('web', P(x0, up ? y0 : y1), P(x1, up ? y1 : y0), 0.2, 0.2, N, { cut0: UP, cut1: UP });
          if (i) M('web', P(xa + i * st, y0), P(xa + i * st, y1), 0.2, 0.2, N);
        }
        for (const s_ of last.st) {
          if (s_.bottom || s_.k === 0) continue;
          const y = girtY(s_.yB);
          const g0 = C(last.S(y), sd * (ub(y) + A / 2 + GT / 2), y),
            g1 = at(0, sd, y, 0, sd * (oL + 0.07)),
            ax = nrm(sub(g1, g0));
          const g = M('girt', g0, g1, GT, GW, N, { flat: 1 });
          pin(mad(mad(g1, ax, -0.1), N, GT / 2), N, g);
        }
      }
    }
    W.flex = null;
  }
  //
  camp = 0;
  lot = 'refuge';
  if (ref) {
    const b = bents.find((b) => Math.abs(b.s - ref.s) < 0.1);
    if (b && b.st[0]) {
      W.flex = b.flex;
      const yf = Math.max(b.st[0].yB + 0.5, CAP_BOT - 2.4);
      for (const d of [-1, 1]) {
        const a = C(b.s + d * 0.12, ub(yf) + 0.1, yf),
          z = C(b.s + d * 1.0, 3.2, STR_TOP - 0.28);
        M('knee', a, z, 0.2, 0.24, HD, { cut1: UP });
      }
      W.flex = null;
    }
  }
  //
  W.flex = [-1e3, 1];
  const d0 = E.deck.s0,
    d1 = E.deck.s1;
  const nodes = [d0, ...bents.slice(1).map((b) => b.S(CAP_BOT)), tw0, E.towerHead];
  const nT = Math.ceil((TRUSS.s1 - E.towerHead) / 4.8);
  for (let i = 1; i <= nT; i++) nodes.push(lerp(E.towerHead, TRUSS.s1, i / nT));
  const nF = Math.max(1, Math.ceil((d1 - TRUSS.s1) / 4.8));
  for (let i = 1; i <= nF; i++) nodes.push(lerp(TRUSS.s1, d1, i / nF));
  for (const sd of [-1, 1]) {
    const outer = [];
    for (let i = 0; i < SN; i++) {
      const l = sd * SC + (i - (SN - 1) / 2) * (SW + GAP),
        isOut = i === (sd > 0 ? SN - 1 : 0);
      for (let k = 0; k < nodes.length - 1;) {
        const n = Math.min(nodes.length - 1, k + (k === 0 && (i + (sd > 0 ? 1 : 0)) % 2 ? 1 : 2));
        const overT = nodes[k] >= E.towerHead - 0.01;
        const D = overT ? E.strD : SD,
          y = STR_TOP - D / 2;
        //
        let nn = n;
        if (!overT && nodes[n] > E.towerHead + 0.01) nn = nodes.indexOf(E.towerHead);
        camp = 0;
        lot = 's' + (k >> 2) + sd;
        const m = M('stringer', C(nodes[k] + 0.006, l, y), C(nodes[nn] - 0.006, l, y), D, SW, UP, {
          cl: CL.NEAR,
          inner: !isOut,
          soot: 0.2,
        });
        if (isOut) outer.push(m);
        k = nn;
      }
    }
    camp = 0;
    lot = 'pack';
    for (const m of outer) {
      const c = mad(m.c, RD, -sd * (SCW / 2 - SW / 2));
      proxy(mad(c, m.ax, -m.L / 2), mad(c, m.ax, m.L / 2), m.hy * 2, SCW, UP, m);
    }
    const hostAt = (s) => outer.find((m) => Math.abs(sOf(m.c) - s) <= m.L / 2 + 0.01) || outer[0];
    for (let k = 0; k + 1 < nodes.length; k++) {
      const a = nodes[k],
        b = nodes[k + 1];
      if (b - a < 1.5) continue;
      const D = a >= E.towerHead - 0.01 ? E.strD : SD,
        y = STR_TOP - D / 2;
      for (const f of [0.1, 0.36, 0.64, 0.9]) {
        const s = lerp(a, b, f);
        for (let i = 1; i < SN; i++) {
          if (a > E.towerHead && f > 0.2 && f < 0.8) continue;
          const l = sd * SC + (i - SN / 2) * (SW + GAP);
          M('block', C(s, l, y - D / 2 + 0.03), C(s, l, y + D / 2 - 0.03), 0.24, GAP, HD, {
            cl: CL.DETAIL,
            keep: [0.12, 0.8],
            inner: 1,
            shadow: false,
          });
        }
        const h = hostAt(s),
          lf = sd * (SC + SCW / 2);
        for (const d of f > 0.2 && f < 0.8 ? [0] : [-1, 1]) pin(C(s + d * 0.07, lf, y + d * D * 0.24), mul(RD, sd), h);
      }
    }
  }
  //
  camp = 0;
  lot = 'x';
  for (let k = 0; k + 1 < nodes.length; k++) {
    const a = nodes[k],
      b = nodes[k + 1];
    if (a >= E.towerHead - 0.01 || b - a < 2.5) continue;
    const iw = SC - SCW / 2,
      m = (a + b) / 2;
    M('chock', C(m, -iw, STR_BOT + SD / 2), C(m, iw, STR_BOT + SD / 2), SD * 0.7, 0.12, UP, { inner: 1 });
  }
  //
  for (let k = 0; k < nodes.length - 1; k += 2) {
    const e = nodes[Math.min(nodes.length - 1, k + 2)],
      D = E.strD;
    M('jack', C(nodes[k], -2.1, STR_TOP - D / 2), C(e, -2.1, STR_TOP - D / 2), D, 0.18, UP);
  }
  for (const s of [...bents.map((b) => b.S(CAP_BOT)), tw0, E.towerHead])
    M('block', C(s, -2.1, CAP_TOP), C(s, -2.1, E.strBot), 0.36, 0.3, HD);
  W.flex = null;
  //
  {
    const ties = W.parts
      .filter((p) => p.role === 'decktie')
      .map((p) => sOf(p.c))
      .sort((a, b) => a - b);
    const guards = W.parts.filter((p) => p.role === 'guard');
    for (const g of guards) {
      const a = sOf(g.o),
        b = a + g.L / sc,
        l = lOf(g.c),
        yb = uOf(g.c) - g.hy;
      for (let i = 0; i + 1 < ties.length; i++) {
        const x0 = ties[i] + 0.1,
          x1 = ties[i + 1] - 0.1;
        if (x0 < a || x1 > b || x1 - x0 < 0.05) continue;
        W.beam(C(x0, l, yb - 0.02), C(x1, l, yb - 0.02), 0.045, g.hz * 2 - 0.004, UP, {
          role: 'dap',
          of: g,
          cl: CL.DETAIL,
          keep: [0.1, 0.8],
          hero: 1,
          flex: g.flex,
          shadow: false,
        });
      }
    }
  }
  for (const p of W.parts)
    if (p.mat === MAT.WOOD && p.role && p.shape !== SHAPE.BARREL) {
      p.hero = 1;
      if (p.camp === undefined) {
        p.camp = 0;
        p.lot = p.scope || 'x';
      }
    }
  for (const p of W.parts) if (p.role === 'proxy') p.hero = 1;
  W.R = keepR;
  W.frame = {
    C,
    lift: F.lift,
    bents,
    bays,
    PITCH,
    CAP_BOT,
    STR_BOT,
    SC,
    SCW,
    ub,
    sOf,
    lOf,
    uOf,
    added: W.parts.length - first,
  };
  return W.frame;
}
