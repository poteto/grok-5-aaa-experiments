import { TAU, cl, mix, ss, at } from './gen-util.js';

const P = new Float32Array(6),
  Q = new Float32Array(6);

export function larchEnv(S, R, young) {
  const pk = S.peak ?? (young ? R.r(0.06, 0.14) : R.r(0.14, 0.26)),
    foot = S.foot ?? (young ? 0.92 : R.r(0.75, 0.88));
  const sh = (S.taper || 1) * (young ? 1.1 : 0.95),
    lead = S.leader ?? (young ? 0.05 : R.r(0.1, 0.25));
  return (u) => {
    if (u < pk) return mix(foot, 1, Math.sin(cl(u / pk, 0, 1) * 1.5708));
    const v = cl((1 - u) / (1 - pk), 0, 1);
    return Math.pow(v, sh) * (1 - lead * (1 - ss(0.04, 0.35, v)));
  };
}

export function larchLimbs(K, st, end, len, uOf, scaleAt, blunt) {
  const { T, S, R, H, yb, span, Rmax, env, roomAt, hole, field, addLimb, bare, boughs, open, wind, r0, plan } = K;
  const young = T.age < 0.5,
    lo = (S.loose ?? 0.6) * (young ? 0.4 : 1),
    air = (S.air ?? 1) * (young ? 0.5 : 1) * (1 + 0.3 * lo);
  const sweep = S.sweepUp ?? 1,
    weep = S.weep ?? 0.7;
  const dens = ((S.boughs ?? T.Hb.boughs) / 80) * (T.C.tiersK || 1) * (S.tiers || 1);
  const top = len - H * 0.025;
  const pitch = ((H * (S.pitch || 0.065) * (1 + 0.2 * lo)) / Math.sqrt(dens)) * (0.85 + 0.15 * air);
  let y = st.from + R() * pitch * 0.4,
    rot = R() * TAU;
  while (y < st.from + top) {
    const ue0 = uOf(y),
      hi = ss(0.45, 0.95, ue0);
    const step = pitch * mix(1, 0.5, hi) * (R() < 0.2 * air ? R.r(1.35, 1.7 + 0.2 * lo) : R.r(0.8 - 0.15 * lo, 1.2));
    const per = Math.max(
      2,
      Math.round((S.per ?? 5) * (1 - 0.15 * lo) * Math.sqrt(dens) * mix(1, 0.75, hi) * R.r(0.75, 1.25)),
    );
    const tierK = R.r(0.85 - 0.1 * lo, 1.12 + 0.06 * lo),
      tierV = R.r(0.85 - 0.2 * lo, 1.15 + 0.15 * lo),
      tiltA = R() * TAU,
      tilt = R.r(0.15, 0.4 + 0.2 * lo) * step,
      spread = mix(0.32, 0.5, hi) * (S.jit ?? 1) * (1 - 0.3 * lo);
    const lopA = open + (R() < 0.6 ? 0 : Math.PI) + R.g() * 0.6,
      lopK = R.r(0.08, 0.25) * (S.tierLop ?? 1) * (1 + 0.6 * lo);
    const tierLift = R.g() * (0.08 + 0.06 * lo);
    rot += R.r(0.6, 2.4);
    for (let j = 0; j < per; j++) {
      const a = rot + ((j + R.g() * 0.25) / per) * TAU;
      const yy = cl(y + tilt * Math.cos(a - tiltA) + R.g() * step * spread, st.from, st.from + top);
      const uu = cl((yy - yb) / span, 0, 1),
        ue = uOf(yy),
        fade = 1 - 0.6 * ss(0.6, 0.95, ue);
      const fr = roomAt(a, uu),
        skirt = S.skirt ?? 0.08;
      if (uu < skirt * (0.5 - 0.5 * Math.cos(a - open)) * R.r(0.6, 1.3)) continue;
      const hl = ue < 0.8 ? hole(a, uu) : null,
        b = st.fn(yy);
      const reach = env(ue) * scaleAt(a, yy),
        gone = plan && plan.on ? plan.lost(a, uu) : 0;
      if (
        (gone > 0 && R() < gone) ||
        (hl && R() < 0.75) ||
        (wind && fr < 0.45) ||
        fr < 0.3 ||
        R() < (S.skip ?? 0.06 * air) * fade
      ) {
        if (R() < 0.2 + 0.15 * lo)
          bare(b[0], yy, b[1], a, reach * R.r(0.4, 0.8), R.r(-0.3, 0.1), Math.max(H * 0.0025, r0 * 0.2), 1, 0, 0.3);
        continue;
      }
      const [fv, grp] = field(a, uu);
      const big = R() < (S.bigK ?? 0.1) + 0.06 * lo;
      const own = big ? R.r(1.1, 1.22 + 0.1 * lo) : R.r(0.74 - 0.12 * lo, 1.1);
      let L =
        reach *
        fr *
        mix(1, own * tierK * (1 + lopK * Math.cos(a - lopA)) * (0.92 + 0.16 * Math.min(1, fv)), 0.4 + 0.6 * fade);
      if (blunt) L = Math.max(L, Rmax * 0.25) * mix(1, 0.6, ss(end - H * 0.2, end, yy));
      L = cl(L, H * 0.01, Rmax * (S.reachMax || 1.25 + 0.15 * lo));
      const shed = R() < (S.shed ?? 0.1 + 0.08 * lo) * air * (1.4 - ue) ? R.r(0.5, 0.7) : 1;
      const vig = (big ? 1.25 : R.r(0.85, 1.15)) * shed * tierV * (0.9 + 0.2 * Math.min(1, fv));
      const wild = (S.wild ?? 1) * (1 - 0.5 * ss(0.6, 1, uu));
      let dev = tierLift + (grp ? grp.lift * 0.6 : 0) + R.g() * (0.12 + 0.06 * lo) * wild;
      if (R() < 0.08 * wild) dev += (R() < 0.5 ? -1 : 1) * R.r(0.18, 0.3);
      const bo = {
        id: boughs.length,
        az: a,
        u: uu,
        w: vig,
        tone: (grp ? grp.tone : 0) + R.g() * 0.06,
        hang: (grp ? grp.hang : 1) * R.r(0.8, 1.2),
        lift: dev - weep * 0.08,
        sagK: R.r(0.7, 1.3) * (1 + weep * 0.4),
        upK: R.r(0.6, 1.4) * sweep * (1 - 0.3 * weep),
        roll: R.g() * 0.12,
      };
      boughs.push(bo);
      const inner = cl(
        T.Hb.inner * (S.inner ?? 1) * (1 + 0.5 * lo) * (1.3 - 1.2 * ue) * R.r(0.6, 1.4) * (young ? 0.5 : 1),
        0.02,
        0.5,
      );
      const M = addLimb(st, yy, a, L, bo, { lead: 1, vig, room: step, inner });
      M.shed = shed;
      M.main = big || R() < 0.25 + 0.3 * lo;
      if (L > Rmax * 0.6 && R() < (big ? 0.7 : 0.15)) {
        const ff = R.r(0.4, 0.65);
        at(M.p, ff, Q);
        const F = addLimb(
          st,
          Q[1],
          Math.atan2(Q[5], Q[3]) + (R() < 0.5 ? 1 : -1) * R.r(0.35, 0.7),
          L * (1 - ff) * R.r(0.8, 1.1),
          bo,
          {
            at: [Q[0], Q[2]],
            e0: Math.asin(cl(Q[4], -1, 1)) + R.r(0.0, 0.3),
            r: M.r * 0.55,
            vig: vig * 0.8,
            room: step,
            inner: 0.15,
            lead: 1,
          },
        );
        F.shed = shed;
        F.sub = 1;
      }
    }
    y += step;
  }
}

let U = 1,
  FLOOR = 0;
function shoot(B, R, x, y, z, dx, dy, dz, len, m, g, lift, k, t0, t1) {
  let l = 1 / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1);
  dx *= l;
  dy *= l;
  dz *= l;
  const dl = len / m,
    h = dl * 0.65,
    sx = (R() - 0.5) * 0.5,
    sz = (R() - 0.5) * 0.5;
  for (let i = 0; i < m; i++) {
    const f = (i + 0.5) / m;
    dy += (lift * f * f * 2.5 - g) / m;
    if (y + dy * dl < FLOOR && dy < 0) {
      if (i > 0) break;
      dy *= 0.3;
    }
    l = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
    dx *= l;
    dy *= l;
    dz *= l;
    B.add(
      x + dx * dl * 0.5,
      y + dy * dl * 0.5,
      z + dz * dl * 0.5,
      (dx + sx) * h,
      dy * h,
      (dz + sz) * h,
      Math.sqrt(dl * U) * 0.2 * k * (1.2 - 0.5 * f),
      t0 + (t1 - t0) * f + (R() - 0.5) * 0.08,
      0,
    );
    x += dx * dl;
    y += dy * dl;
    z += dz * dl;
  }
}

export function dressLarch(T, L, budget, R) {
  const { B, H, S } = T,
    m = L.m,
    lo = (S.loose ?? 0.6) * (T.age < 0.5 ? 0.4 : 1);
  U = (H * 0.025) / T.fine;
  FLOOR = Math.max(H * 0.03, T.yb - H * R.r(0.05, 0.1));
  const inner = cl(L.inner, 0, 0.6),
    leafy = L.len * (1 - inner),
    hi = ss(0.6, 0.95, L.u);
  const sizeK = cl(L.len / (H * 0.12), 0.3, 1.4),
    weep = S.weep ?? 0.7,
    tipK = cl(L.len / (H * 0.05), 0.5, 1);
  const hang = cl(T.hang * (m ? m.hang : 1) * (S.curtain || 1), 0.2, 2);
  const per = T.fine > 1.3 ? 3 : 2,
    nS = Math.max(4, Math.round(budget / per));
  const wx = T.wind * T.wx * 0.7,
    wz = T.wind * T.wz * 0.7,
    tone0 = L.tone;
  const thick = H * 0.01 * (S.thick || 1) * (1 - 0.25 * lo) * (0.6 + 0.5 * sizeK) * (L.fill ? 1.8 : 1),
    sl = S.shootL || 1;
  const wid = L.len * 0.42 * (S.sec || 1) * (L.fill ? 1.3 : 1) + H * 0.008 * tipK;
  const shareH = L.fill
    ? 0
    : cl((0.18 + 0.3 * weep) * (1 - 0.25 * lo) * hang * (1 - 0.8 * hi) * (0.6 + 0.4 * sizeK), 0, 0.6);
  const nH = Math.round(nS * shareH),
    nT = nS - nH;
  const runs = [];
  const nR = cl(Math.round(leafy / (H * 0.04)), 1, 5);
  let W = 0;
  for (let i = 0; i < nR; i++) {
    const w = R.r(0.6 - 0.35 * lo, 1.4 + 0.3 * lo) * (i === nR - 1 ? 1.2 + 0.3 * lo : 1);
    W += w;
    runs.push({ t: (i + R.r(0.3, 0.7)) / nR, w, tone: R.g() * 0.07, out: R.r(0.7, 1.3) });
  }
  const side0 = R() < 0.5 ? 1 : -1;
  let i0 = 0;
  for (let j = 0; j < nR; j++) {
    const r = runs[j],
      k = j === nR - 1 ? nT - i0 : Math.round((nT * r.w) / W);
    for (let i = 0; i < k; i++, i0++) {
      const t = cl(mix((i0 + R()) / nT, r.t + (R() + R() - 1) / nR, 0.5 + 0.3 * lo) * 0.98, 0, 0.98);
      at(L.p, inner + (1 - inner) * t, P);
      let px = -P[5],
        pz = P[3];
      const pl = Math.sqrt(px * px + pz * pz) || 1;
      px /= pl;
      pz /= pl;
      const sd = (i0 & 1 ? 1 : -1) * side0,
        prof = (0.6 + 0.4 * ss(0, 0.25, t)) * (1 - (0.8 * Math.max(0, t - 0.25)) / 0.75);
      const w = wid * prof * r.out,
        o = w * R() * 0.75,
        v = R() + R() - 1;
      const len = Math.max(
        H * 0.016 * tipK,
        Math.min((H * 0.028 * tipK + w * 0.35) * sl * R.r(0.7, 1.3), leafy * (1 - t) + H * 0.018 * tipK),
      );
      const tn = tone0 + r.tone + (t - 0.55) * 0.2 + v * 0.1 + R.g() * 0.08,
        sp = R.r(0.25, 0.8),
        back = len * 0.35;
      shoot(
        B,
        R,
        P[0] + px * sd * o - P[3] * back,
        P[1] + v * thick * (0.5 + 0.6 * prof) - P[4] * back,
        P[2] + pz * sd * o - P[5] * back,
        P[3] * 1.2 + px * sd * sp + wx,
        P[4] * 1.2 - (0.12 + 0.2 * weep) * (1 - hi) + R.g() * 0.2,
        P[5] * 1.2 + pz * sd * sp + wz,
        len,
        per,
        (0.35 + 0.4 * weep) * (1 - 0.7 * hi) * R.r(0.6, 1.4),
        R.r(0.2, 0.8),
        1.15 - 0.4 * ss(0.5, 1, t),
        tn - 0.05,
        tn + 0.1,
      );
    }
  }
  const cl0 = Math.min(
    H * (S.hangL || 0.055) * (0.6 + 0.5 * sizeK) * (0.6 + 0.5 * hang) * (0.8 + 0.5 * weep),
    Math.max(H * 0.02, L.room * (S.hangRoom || 1.0) * (1 - 0.2 * lo)),
  );
  const segs = cl(Math.round(2.5 * T.fine + 0.5), 3, 8),
    nStr = Math.round((nH * per) / segs);
  let bt = 0,
    bl = 1;
  for (let s = 0; s < nStr; s++) {
    if (s % 3 === 0) {
      const r1 = R();
      bt = R.r(0.15, 0.92);
      bl = cl0 * (0.5 + 0.9 * r1 * r1 + 0.2 * r1);
    }
    const t = cl(bt + R.g() * 0.08, 0.05, 0.97);
    at(L.p, inner + (1 - inner) * t, P);
    const len = Math.min(bl * R.r(0.6, 1.15), Math.max(H * 0.008, P[1] - FLOOR));
    const o = (R() - 0.5) * 1.3 * wid * (1 - 0.6 * t),
      tn = tone0 + (t - 0.55) * 0.18 - 0.03;
    shoot(
      B,
      R,
      P[0] - P[5] * o,
      P[1] - thick * 0.5,
      P[2] + P[3] * o,
      P[3] * 0.7 + wx + (R() - 0.5) * 0.4,
      -0.5 - R() * 0.5,
      P[5] * 0.7 + wz + (R() - 0.5) * 0.4,
      len,
      segs,
      R.r(1.2, 2.2),
      0,
      0.9,
      tn + 0.04,
      tn - 0.08,
    );
  }
  at(L.p, 0.85, P);
  shoot(
    B,
    R,
    P[0],
    P[1],
    P[2],
    P[3],
    P[4] + 0.15,
    P[5],
    L.len * 0.15 + H * 0.012 * tipK * R.r(0.6, 1.5),
    3,
    0.3,
    0.7,
    0.85,
    tone0 + 0.1,
    tone0 + 0.2,
  );
}
