import { rng, clamp } from '../../engine/math.js';

export const BALANCE = { per: 1.2, slack: 0.6, over: 0.45, cap: 400, keep: 0.4 };

export function balanceCoat(C, api) {
  const K = { ...BALANCE, ...api.P.balance },
    { hz, n, curve, body } = C,
    { emits, emit } = api;
  const raw = (C.raw ||= curve.slice());
  curve.set(raw);
  let stock = 0;
  for (const p of body) stock += C.peak[p];
  if (stock < 2) return;
  const R = rng((api.seed || 1) * 7919 + 17),
    NB = Math.ceil(n / 3),
    bin = (i) => Math.min(NB - 1, (i / 3) | 0);
  const L = new Float64Array(NB),
    E = new Float64Array(NB),
    drop = (A, k) => Math.max(0, A[k - 1] - A[k]);
  const tally = () => {
    L.fill(0);
    let s = 0;
    for (const p of body)
      for (let i = 1; i < n; i++) {
        const d = drop(curve, p * n + i);
        if (d) {
          L[bin(i)] += d;
          s += d;
        }
      }
    return s;
  };
  const lost0 = tally();
  let air = 0;
  for (const e of emits)
    if (e.coat && e[3] >= 0) {
      const w = Math.min(1, e[10]) * e.coat;
      E[Math.min(NB - 1, Math.floor(e[3] * 10))] += w;
      air += w;
    }
  const th = 0.005 * stock,
    busy = (b) => L[b] > th || E[b] / K.per > th,
    spells = [];
  for (let b = 0; b < NB; b++) {
    if (!busy(b)) continue;
    let z = b;
    for (let j = b + 1; j < NB && j - z <= 3; j++) if (busy(j)) z = j;
    const a = Math.max(spells.length ? bin(spells[spells.length - 1].i1) + 1 : 1, b - 1),
      e = Math.min(NB - 2, z + 2);
    b = Math.max(b, e);
    const i0 = a * 3,
      i1 = e * 3 + 2;
    if (i1 - i0 < 2) continue;
    let sl = 0,
      se = 0;
    for (let j = a; j <= e; j++) {
      sl += L[j];
      se += E[j] / K.per;
    }
    const mix = 0.85 * clamp(se / Math.max(sl, 1e-6), 0, 1);
    if (mix < 0.1) continue;
    const share = new Float64Array(i1 - i0 + 1);
    for (let j = a; j <= e; j++) {
      const w = 2 * E[j] + (j > a ? E[j - 1] : 0) + (j < e ? E[j + 1] : 0);
      share.fill(w, (j - a) * 3, (j - a) * 3 + 3);
    }
    const more = Math.max(0, se * K.over - sl);
    let spare = 0;
    if (more > 0) for (const p of body) spare += Math.max(0, raw[p * n + i1] - K.keep * C.peak[p]);
    spells.push({ i0, i1, mix, share, f: spare > 0 ? Math.min(1, more / spare) : 0 });
  }
  for (const p of body) {
    const o = p * n;
    let owe = 0,
      i = 0;
    const copyTo = (end) => {
      for (; i < end; i++) {
        const k = o + i;
        if (owe > 0 && raw[k] > raw[k - 1] + 0.002) owe = 0;
        owe = Math.min(owe, raw[k]);
        curve[k] = Math.max(0, raw[k] - owe);
      }
    };
    for (const S of spells) {
      let s = S.i0,
        gone = 0,
        ss = 0;
      for (let k = S.i0; k <= S.i1; k++) if (raw[o + k] > raw[o + k - 1] + 1e-6) s = k + 1;
      for (let k = s; k <= S.i1; k++) {
        gone += raw[o + k - 1] - raw[o + k];
        ss += S.share[k - S.i0];
      }
      const more = S.f * Math.max(0, raw[o + S.i1] - owe - K.keep * C.peak[p]);
      if (s >= S.i1 || !(ss > 0) || gone + more < 1e-4) continue;
      copyTo(s);
      let v = raw[o + s - 1] - owe;
      for (let k = s; k <= S.i1; k++) {
        const q = S.share[k - S.i0] / ss;
        v -= (1 - S.mix) * (raw[o + k - 1] - raw[o + k]) + (S.mix * gone + more) * q;
        curve[o + k] = Math.max(0, v);
      }
      owe += more;
      curve[o + S.i1] = Math.max(0, raw[o + S.i1] - owe);
      i = S.i1 + 1;
    }
    copyTo(n);
  }
  const lost = tally();
  const need = new Float64Array(NB),
    left = Float64Array.from(E);
  for (let b = 0; b < NB; b++) need[b] = L[b] * K.per * K.slack;
  for (const d of [0, 1, -1, 2, -2, 3, -3])
    for (let b = 0; b < NB; b++) {
      const j = b + d;
      if (j < 0 || j >= NB) continue;
      const x = Math.min(need[b], left[j]);
      need[b] -= x;
      left[j] -= x;
    }
  let all = 0;
  for (const x of need) all += x;
  const thin = Math.min(1, K.cap / Math.max(1, all));
  let acc = 0.5,
    made = 0;
  for (let b = 0; b < NB; b++) {
    acc += need[b] * thin;
    if (acc < 1) continue;
    const m = Math.floor(acc);
    acc -= m;
    const i0 = Math.max(1, b * 3 - 3),
      i1 = Math.min(n - 1, b * 3 + 2),
      cdf = [],
      who = [];
    let s = 0;
    for (const p of body) {
      const d = curve[p * n + i0] - curve[p * n + i1];
      if (d > 0) {
        s += d;
        cdf.push(s);
        who.push(p);
      }
    }
    if (!s) continue;
    const hard = clamp(((L[b] * 10) / stock - 0.15) / 0.6, 0, 1);
    for (let j = 0; j < m; j++) {
      const x = R() * s;
      let lo = 0,
        hi = cdf.length - 1;
      while (lo < hi) {
        const q = (lo + hi) >> 1;
        if (cdf[q] < x) lo = q + 1;
        else hi = q;
      }
      const t = clamp((b + R()) / 10, 0.05, (n - 3) / hz),
        v = C.patches[who[lo]],
        f = clamp(Math.round(t * api.HZ), 2, api.NT - 3),
        o = v * 20;
      const nr = api.skinD(v, f, [api.D[o + 4], api.D[o + 5], api.D[o + 6]]),
        A = api.skinP(v, f - 1, [0, 0, 0]),
        B = api.skinP(v, f + 1, [0, 0, 0]),
        Q = api.skinP(v, f, [0, 0, 0]);
      const p = Q.map((c, k) => c + nr[k] * ((api.D[o + 3] || 0.02) + 0.01)),
        floor = api.S(p[0], p[2], t + 0.2);
      if (p[1] < floor + 0.03) continue;
      const vel = p.map(
        (c, k) =>
          clamp(((B[k] - A[k]) * api.HZ) / 2, -3, 3) * 0.7 +
          nr[k] * (0.25 + R.range(0.8, 1.4) * hard) +
          R.gauss() * (0.07 + 0.35 * hard),
      );
      vel[1] += hard ? 0.35 * hard : -0.1;
      const u = R(),
        am = Math.min(1, (K.slack / thin) * 1.2);
      if (u < 0.35)
        emit(t, p, vel, { mode: 2, spread: 0.12, size: (R() < 0.5 ? -1 : 1) * 0.4, tail: 0.5, amount: am, floor });
      else if (u < 0.5)
        emit(t, p, vel, {
          mode: 4,
          spread: 0.04,
          size: 0.005,
          tail: 0.2,
          amount: 0.22,
          floor: Math.max(floor, p[1] - 0.35),
        });
      else
        emit(t, p, vel, {
          mode: 1,
          spread: 0.09 + 0.08 * hard,
          size: 0.01,
          tail: 0.4,
          amount: am,
          powder: hard > 0.4 && u > 0.9 ? 0.2 : 0,
          floor,
        });
      emits[emits.length - 1].coat = 1;
      made++;
    }
  }
  Object.assign(api.stat, {
    coatLost: +lost.toFixed(1),
    coatExtra: +(lost - lost0).toFixed(1),
    coatAir: Math.round(air),
    coatFill: made,
    coatSpells: spells.length,
  });
}
