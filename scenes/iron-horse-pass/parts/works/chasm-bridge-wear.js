//
//
//
import { MAT, SHAPE, CL, sub, mul, mad, dot, rng, UP } from './kit.js';
import { timberLib } from './timber.js';

const KEEP = [0.16, 0.9];
export const wearZone = (K) => ({ s0: K.D.wear0 ?? K.T0 - 23, s1: K.D.wear1 ?? K.T1 - 4, down: K.D.wearDown ?? -20 });

const LAP = new Set(['brace', 'girt', 'raker', 'sway', 'sash']);
const POST = new Set(['post', 'batter', 'endpost']);
const WEB = new Set(['diagonal', 'strut', 'counter']);

/*                     */
export function wearClose(K) {
  const { W, D } = K;
  if (D.wear === 0) return;
  const Z = wearZone(K),
    R = rng(5150);
  const list = [];
  for (const p of W.parts) {
    if (
      p.mat !== MAT.WOOD ||
      !p.role ||
      p.of ||
      p.lam ||
      p.inner ||
      p.cl !== CL.MAIN ||
      p.s < Z.s0 - 8 ||
      p.s > Z.s1 + 8
    )
      continue;
    const [s, l, up] = K.proj(p.c);
    if (s < Z.s0 || s > Z.s1 || up < Z.down || l < 1.5 || p.L < 1.6) continue;
    list.push({ p, s, l, up });
  }
  const face = (p, dir) => {
    const a = dot(p.ay, dir),
      b = dot(p.az, dir);
    return Math.abs(a) >= Math.abs(b)
      ? { n: mul(p.ay, Math.sign(a) || 1), h: p.hy, w: p.hz, t: p.az }
      : { n: mul(p.az, Math.sign(b) || 1), h: p.hz, w: p.hy, t: p.ay };
  };
  const at = (p, x) => mad(p.o, p.ax, x);
  const iron = (host, c, A, N, l, t, w) =>
    W.part(SHAPE.TIE, MAT.IRON, mad(c, A, -l / 2), A, N, l, t / 2, w / 2, {
      cl: CL.MID,
      keep: KEEP,
      small: 1,
      s: host.s,
      vis1: 1,
      seed: R(),
      host,
      cast: 1,
      shadow: false,
      still: 1,
      quiet: 1,
      flex: host.flex,
    });
  const wood = (host, role, a, b, w, d, hint, o = {}) =>
    K.M(role, a, b, w, d, hint, {
      s: host.s,
      env: host.env,
      lot: host.lot,
      skip: 1,
      flex: host.flex,
      seed: R(),
      cl: CL.MID,
      keep: KEEP,
      onto: 1,
      era: host.era,
      ...o,
    });
  const plate = (p, x, f, l, w) => iron(p, mad(at(p, x), f.n, f.h + 0.015), p.ax, f.n, l, 0.04, Math.max(0.11, w));
  const band = (p, x, w = 0.12) => iron(p, at(p, x), p.ax, p.ay, w, p.hy * 2 + 0.05, p.hz * 2 + 0.05);
  const scab = (p, x, f, l, w, era) => {
    const t = 0.08,
      c = mad(at(p, x), f.n, f.h + t / 2 - 0.005);
    return wood(p, 'block', mad(c, p.ax, -l / 2), mad(c, p.ax, l / 2), t, w, f.n, {
      flat: 1,
      era: era || p.era,
      open: 3,
    });
  };
  //
  const splinter = (p, end, f) => {
    const sg = end ? 1 : -1,
      x = end ? p.L : 0,
      side = R() < 0.5 ? -1 : 1;
    const c = mad(at(p, x - sg * 0.5), f.t, side * f.w * 0.6);
    const tip = mad(mad(at(p, x + sg * R.r(0.08, 0.22)), f.t, side * (f.w + R.r(0.0, 0.05))), f.n, R.r(0.0, 0.05));
    wood(p, 'block', c, tip, f.h * 1.2, f.w * 0.45, f.n, { open: 2, shape: SHAPE.TIE, gain: 1.1 });
  };
  //
  const spots = [];
  for (let i = 0; i < 12; i++) spots.push([Z.s0 + ((Z.s1 - Z.s0) * (i + R())) / 12, -2 - R() * (i % 2 ? 4 : 10)]);
  const nearSpot = (s, up) => spots.some(([a, b]) => Math.hypot(a - s, b - up) < 5);
  let n = 0,
    renewed = 0;
  const used = [];
  const free = (c) => !used.some((q) => Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]) < 1.6);
  for (const { p, s, up } of list) {
    const Rt = K.R_(s),
      f = face(p, Rt),
      r = R(),
      hot = nearSpot(s, up);
    if (p.floor3) {
      //
      if (r < 0.08) band(p, p.L - R.r(0.12, 0.2), 0.08);
      if (r > 0.88) splinter(p, 1, face(p, K.H_(s)));
      continue;
    }
    if (p.ply3) {
      //
      if (r < 0.15 && p.L > 5) {
        const pw = K.span.pw,
          s0 = s - p.L / 2,
          j = Math.ceil((s0 + 1.2 - K.T0) / pw - 0.5),
          x = K.T0 + (j + 0.5) * pw - s0;
        if (x > 1 && x < p.L - 1) {
          scab(p, x, f, R.r(1.3, 1.9), f.w * 1.5);
          n++;
        }
      }
      continue;
    }
    if (dot(f.n, Rt) < 0.6 && !POST.has(p.role) && p.role !== 'sill') continue;
    //
    const long = p.pri && p.role === 'raker'; //
    if ((LAP.has(p.role) || WEB.has(p.role)) && !p.era && !p.rib && !long && r < (hot ? 0.06 : 0.01)) {
      p.era = 'mend';
      renewed++;
      continue;
    }
    //
    if ((LAP.has(p.role) || WEB.has(p.role) || POST.has(p.role)) && !p.era && !p.rib && !long && r > 0.8)
      p.era = 'worn';
    if (!free(p.c)) continue;
    const odds = hot ? 0.25 : 0.06;
    if (R() > odds) continue;
    const u = R();
    if (LAP.has(p.role) && p.flat && p.L > 2.2) {
      const x = p.L * R.r(0.25, 0.75);
      if (u < 0.8) scab(p, x, f, R.r(1.1, 1.8), f.w * 1.7);
      else plate(p, x, f, R.r(0.9, 1.4), f.w * 1.1);
      if (R() < 0.5) splinter(p, R() < 0.5 ? 0 : 1, f);
    } else if (POST.has(p.role) && !p.ply && p.L > 2.4 && !p.rib) {
      if (u < 0.3) band(p, 0.9, 0.09);
      else plate(p, p.L * 0.5, f, 1.5, Math.min(0.2, f.w * 1.2));
    } else if (WEB.has(p.role) && p.L > 2) {
      if (u < 0.7) scab(p, p.L * R.r(0.3, 0.7), f, 1.3, f.w * 1.5);
      else band(p, p.L * 0.5, 0.09);
    } else if ((p.role === 'sill' || p.role === 'cap' || p.role === 'strain') && p.open & 2) {
      const g = face(p, UP);
      if (u < 0.6) {
        band(p, p.L - 0.35);
        splinter(p, 1, face(p, K.H_(s)));
      } else scab(p, p.L - 1.0, g, 1.2, g.w * 1.6);
    } else continue;
    used.push(p.c);
    n++;
  }
  //
  const split = new Map();
  for (const p of W.parts.slice()) {
    if (p.role !== 'stringer' || p.inner || p.s < Z.s0 || p.s > Z.s1 || p.L < 4) continue;
    if (K.proj(p.c)[1] < 0) continue;
    const f = face(p, K.R_(p.s)),
      h = p.hy - 0.012,
      made = [];
    for (const sg of [1, -1]) {
      const cuts = sg > 0 ? [0, p.L] : [0, p.L * R.r(0.4, 0.6), p.L];
      for (let i = 0; i + 1 < cuts.length; i++) {
        const r = R(),
          a = mad(at(p, cuts[i] + 0.008), UP, (sg * p.hy) / 2),
          b = mad(at(p, cuts[i + 1] - 0.008), UP, (sg * p.hy) / 2);
        const m = K.M('stringer', a, b, h, p.hz * 2, UP, {
          s: p.s,
          lot: p.lot,
          skip: 1,
          flex: p.flex,
          seed: R(),
          cl: p.cl,
          tone: p.tone,
          soot: p.soot,
          ply3: 1,
          gain: R.r(0.84, 1.12),
          ...(r < 0.04 ? { era: 'mend' } : r < 0.28 ? { era: 'worn' } : r < 0.38 ? { era: 'dark' } : {}),
        });
        if (m) made.push(m);
      }
      if (sg < 0) iron(p, mad(mad(at(p, cuts[1]), UP, -p.hy / 2), f.n, f.h + 0.015), p.ax, f.n, 1.0, 0.04, 0.12);
    }
    split.set(p, made[0]);
    const m = made[0];
    if (m && R() < 0.4) {
      scab(m, m.L * R.r(0.3, 0.7), face(m, f.n), R.r(1.3, 1.9), m.hy * 1.4, R() < 0.4 ? 'mend' : undefined);
      n++;
    }
  }
  W.parts = W.parts.filter((p) => !split.has(p));
  for (const p of W.parts) {
    if (split.has(p.of)) p.of = split.get(p.of);
    if (split.has(p.host)) {
      p.host = split.get(p.host);
      if (p.mat === MAT.IRON && p.hz > 0.08) {
        p.hz = 0.06;
        p.o = mad(p.o, UP, 0.15);
        p.c = mad(p.c, UP, 0.15);
      }
    }
  }
  K.wearStats = { members: list.length, repairs: n, renewed };
}

/*                                                                        */
export function dressClose(W, K) {
  const lib = timberLib();
  if (!lib || !W.frame || K.D.wear === 0 || K.D.sticks === 0) return;
  const T = lib.kinds,
    Z = wearZone(K);
  if (!T.heavy || !T.plank || !T.beam) return;
  //
  const eye = K.C(K.T0 + 31, 26.5, -5.8);
  const away = (w) => Math.hypot(Math.max(0, K.T0 - 4 - w.s, w.s - (K.T0 + 34)), 26.5 - w.l, w.up + 5.8);
  const cand = [];
  let n = 0;
  for (const p of W.parts) {
    if (p.mat !== MAT.WOOD || p.skin === undefined || !p.eraK) continue;
    if (
      p.shape !== SHAPE.BOX ||
      (p.cl !== CL.MAIN && !(p.ply3 && p.cl === CL.NEAR)) ||
      p.lam ||
      p.inner ||
      p.ply ||
      p.onto ||
      p.L < 1.5 ||
      p.L > 11 ||
      Math.max(p.hy, p.hz) < 0.11
    )
      continue;
    if (!(
      LAP.has(p.role) ||
      POST.has(p.role) ||
      WEB.has(p.role) ||
      p.role === 'sill' ||
      p.role === 'thrust' ||
      p.role === 'strain' ||
      p.role === 'jack' ||
      p.ply3
    ))
      continue;
    const w = p.wx;
    if (!w || w.s < Z.s0 || w.s > Z.s1 || w.up < Z.down || (w.l < 1.5 && !p.floor3 && !p.ply3)) continue;
    const d = away(w);
    if (d > 35 || w.up < -13) continue;
    const r = p.hy / p.hz;
    const kind = p.ply3
      ? 'heavy'
      : Math.min(p.hy, p.hz) > 0.13 && r > 0.6 && r < 1.65
        ? 'heavy'
        : r < 1
          ? 'plank'
          : 'beam';
    const R = rng(Math.floor(p.seed * 1e6) + 23);
    p.tpl = R.pick(T[kind]);
    p.lite = d > 27 || w.up < -8;
    p.kind = kind;
    n++;
    if (d < 31 && p.L > 2.4 && T[kind + 'X'] && !p.cut.some((v) => v) && p.eraK !== 'mend' && p.role !== 'stringer')
      cand.push([R() + (p.floor3 ? 0.6 : p.ply3 ? 0.5 : 0) - d / 40, p]);
  }
  cand.sort((a, b) => b[0] - a[0]);
  const chosen = [];
  for (const [, p] of cand) {
    if (chosen.length >= (K.D.damaged ?? 22)) break;
    if (chosen.some((q) => Math.hypot(...sub(q.c, p.c)) < 3)) continue;
    chosen.push(p);
    p.tpl = T[p.kind + 'X'][0];
    p.lite = false;
    p.dmg = 1;
  }
  //
  const at = eye;
  W.frame.dress = () => {
    W.heroAt = at;
    W.heroEye = eye;
    W.damaged = chosen.length;
  };
  return n;
}
