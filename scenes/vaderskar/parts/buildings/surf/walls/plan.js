import { makeRng, clamp, lerp, smooth, noise2 } from '../../core/geo.js';
import { bh, boardLayout } from '../../core/boards.js';
import { weatherPlan } from './weather.js';

export const SHEETS = 3,
  PER_SHEET = 5,
  NLIB = SHEETS * PER_SHEET;

export function severity(P, house) {
  const age = P.age ?? 0.5,
    wx = Math.min(P.weather || 0, 1.2);
  const kind = house?.kind || 'cottage';
  const k = kind === 'cottage' ? 0 : kind === 'boathouse' ? 0.12 : 0.08;
  return clamp((0.12 + (age - 0.4) * 1.3 + wx * 0.38 + k) * (kind === 'cottage' ? 0.8 : 1), 0.08, 1.15);
}

export function facadePlan(P, house, wx = 0) {
  if (P.wplan) {
    if (wx > 0 && P.wplan.W === undefined) weatherPlan(P, house, P.wplan, wx);
    return P.wplan;
  }
  const [pitch, bw, dep, sty] = P.prof,
    misc = P.misc || [0, 1, 1, 1];
  const nb = Math.max(1, Math.round(P.w / pitch));
  const amt = misc[0],
    seed = misc[1] || Math.floor(P.seed * 60000) + 1;
  const J = boardLayout(pitch, bw, dep, nb, amt, seed);
  const R = makeRng(seed * 7 + 13);
  const sev = severity(P, house),
    humble = house && house.kind !== 'cottage' ? 1 : 0;
  const footAt = (x) => (P.footAt ? P.footAt(clamp(x, 0, P.w)) : 0);
  const top = (x) => (P.top ? P.top(clamp(x, 0, P.w)) : P.h);
  const X = P.wx || {};
  const ragged = X.ragged ?? 0.015,
    ragged2 = X.ragged2 || 0;
  const ns = (seed % 997) * 0.731;
  const centred = (f) => {
    let m = 0;
    for (let i = 0; i < 16; i++) m += f((P.w * (i + 0.5)) / 16) / 16;
    return (x) => clamp((f(x) - m) * 1.5 + 0.5);
  };
  const zone = centred((x) => noise2(x * 0.6 + ns, 3.1, 5) * 0.6 + noise2(x * 1.5 + ns, 8.3, 6) * 0.4);
  const wet = centred((x) => noise2(x * 0.8 + ns, 17.1, 9) * 0.6 + noise2(x * 2.3 + ns, 1.3, 4) * 0.4);
  const members = [];
  const n = sty === 2 ? nb : nb * 2 + 1;
  let prev = -1;
  const lib = () => {
    let l = Math.floor(R() * NLIB);
    if (l === prev) l = (l + 4) % NLIB;
    prev = l;
    return l;
  };
  for (let i = 0; i < n; i++) {
    const cover = i >= nb,
      k = cover ? i - nb : i;
    const cx = cover ? k * pitch : (k + 0.5) * pitch;
    const f0 = footAt(cx);
    let foot;
    if (!cover) foot = f0 - ragged * bh(k, 12, seed) * amt + (ragged2 ? ragged2 * (bh(k, 16, seed) - 0.4) : 0);
    else
      foot =
        f0 +
        (X.battenFoot ?? 0) +
        (bh(k, 8, seed) - 0.5) * 0.016 * amt +
        (ragged2 ? ragged2 * (bh(k, 17, seed) - 0.2) : 0);
    const z = zone(cx) - 0.5,
      w = wet(cx) - 0.5;
    const g1 = R.gauss(),
      g2 = R.gauss(),
      g3 = R.gauss(),
      g4 = R.gauss();
    const m = {
      i,
      k,
      cover,
      cx,
      foot,
      top: top(cx),
      lib: lib(),
      off: R(),
      flip: R() < 0.5 ? -1 : 1,
      val: clamp(g1, -2.2, 2.2) * 0.11 + z * 0.05,
      fade: g2 * 0.2 + z * 0.7,
      wear: clamp(0.7 + g3 * 0.5 + z * 1.0 + (cover ? 0.3 : sty === 1 ? -0.3 : 0), 0, 2.2),
      damp: clamp(0.9 + g4 * 0.25 + w * 0.5, 0.5, 1.35),
      fresh: 0,
      splice: -1,
      low: null,
      tilt: R.gauss() * 0.06,
      cup: R.range(-0.5, 0.8),
      bow: R.range(0.8, 2.2),
      ph: R() * 6.28,
      r: R(),
      notch: R(),
    };
    members.push(m);
  }
  const nBad = Math.floor(nb * 0.04 * sev + R());
  for (let j = 0; j < nBad; j++) {
    const m = members[Math.floor(R() * n)];
    m.wear += 1.4;
    m.fade += 0.25;
    m.val += 0.03;
  }
  const groups = sev > 0.3 ? Math.floor((P.w / 6) * sev * (humble ? 0.8 : 0.25) + R() * 0.7) : 0;
  for (let j = 0; j < groups; j++) {
    const k0 = Math.floor(R() * nb),
      len = 1 + Math.floor(R() * R() * 4),
      full = R() < 0.4,
      h = R.range(0.3, 1.0),
      fr = R.range(0.55, 1);
    const bare = humble && sev > 0.6 && R() < 0.15;
    for (let q = 0; q < len; q++)
      for (const c of [0, 1]) {
        const i = k0 + q + c * nb;
        if (k0 + q >= nb || i >= n) continue;
        if (c && R() < 0.6) continue;
        const m = members[i];
        const st = bare
          ? { fresh: 0, wear: 2.6, fade: 0.3, val: 0.02, damp: 0.8 }
          : { fresh: fr, wear: 0.05, fade: -0.4 * fr - 0.05, val: R.gauss() * 0.03 - 0.03, damp: 0.4 };
        if (full) Object.assign(m, st);
        else {
          const y = m.foot + h + (R() < 0.5 ? 0 : R.range(-0.15, 0.25));
          if (y > m.top - 0.4) {
            Object.assign(m, st);
            continue;
          }
          m.splice = y;
          m.low = { ...st, lib: lib(), off: R(), flip: R() < 0.5 ? -1 : 1 };
        }
      }
  }
  for (const m of members) {
    const L = m.top - m.foot;
    if (m.splice < 0 && L > 3.6 && R() < 0.08 * (0.4 + sev)) {
      m.splice = m.foot + L * R.range(0.3, 0.7);
      m.low = {
        fresh: 0,
        wear: clamp(m.wear + R.gauss() * 0.4, 0, 2),
        fade: m.fade + R.gauss() * 0.1,
        val: m.val + R.gauss() * 0.03,
        damp: m.damp,
        lib: lib(),
        off: R(),
        flip: -m.flip,
      };
    }
  }
  for (const key of ['val', 'fade']) {
    let s = 0;
    for (const m of members) s += m[key];
    s /= n;
    for (const m of members) {
      m[key] -= s;
      if (m.low) m.low[key] -= s;
    }
  }
  P.wplan = { nb, n, pitch, bw, dep, sty, amt, seed, J, members, sev, humble, footAt, top };
  if (wx > 0) weatherPlan(P, house, P.wplan, wx);
  return P.wplan;
}
