import { TS, TAU, rng, stream, cl, mix, ss, wrap, Buf, at } from './gen-util.js';
import { HABIT, CLASS } from './gen-habit.js';
import { dressLimb, dressLeader } from './gen-dress.js';
import { dressFrond, dressSpire } from './gen-frond.js';
import { larchLimbs, dressLarch, larchEnv } from './gen-larch.js';
import { withChar, charPlan } from './gen-char.js';
import { growSnag } from './gen-snag.js';
import { widthOf, project, coverOf, silOf, opacity, nth, outlineOf } from './gen-measure.js';
export { TS, rng };

const FORM = { old: 'old', sparse: 'sparse', deadtop: 'hurt', flagged: 'flag', broken: 'hurt' };

function distinct(S) {
  const k = S.distinct || 0;
  if (!k || (S.sp !== 'fir' && S.sp !== 'spruce')) return S;
  const Hb = HABIT[S.sp],
    m = (f, d, v) => mix(S[f] ?? d, v, k);
  return {
    ...S,
    boughs: m('boughs', Hb.boughs, 95),
    filler: m('filler', Hb.filler, 0.25),
    core: m('core', Hb.core, 0.35),
    thick: m('thick', 1, 0.5),
    sec: m('sec', 1, 0.9),
    lenV: m('lenV', 1, 1.35),
    bigK: m('bigK', 0.12, 0.2),
    reachMax: Math.max(S.reachMax || 0, m('reachMax', Hb.reachMax, 1.45)),
    crisp: m('crisp', Hb.crisp, 2.6),
    mass: m('mass', Hb.mass, 0.5),
    inner: m('inner', 1, 1.5),
    scat: m('scat', 0.9, 0.5),
    toneS: m('toneS', Hb.toneS, 0.22),
    curtain: m('curtain', 1, 0.7),
    habit: { shelfK: mix(Hb.shelfK, 0.85, k), shelf: mix(Hb.shelf, 0.11, k), ...(S.habit || {}) },
    spray: { core: mix(S.showTrunk ? 0.1 : 0.2, 0.13, k), even: mix(0.5, 0.25, k), ...(S.spray || {}) },
  };
}

export function growTree(S0) {
  if (S0.sp === 'snag') return growSnag(S0);
  const S = distinct(withChar(S0));
  const dead = S.sp === 'snag';
  const sp = dead ? (HABIT[S.was] ? S.was : 'spruce') : HABIT[S.sp] ? S.sp : 'larch';
  const cls = dead
    ? 'snag'
    : CLASS[S.cls]
      ? S.cls
      : FORM[S.form] || (CLASS[S.site] ? S.site : S.H && S.H < 7 ? 'sap' : S.H && S.H < 12 ? 'young' : 'mid');
  const C = CLASS[cls],
    Hb = { ...HABIT[sp], ...(S.habit || {}) };
  const seed = S.seed || 1,
    R = stream(seed);
  const H = S.H || C.H,
    age = S.age ?? C.age,
    detail = cl(S.detail || 1, 0.1, 16);
  const open = S.open ?? 0,
    ox = Math.cos(open),
    oz = Math.sin(open);
  const wind = S.windK ?? (cls === 'flag' ? 1 : 0);
  const top = S.top || (cls === 'hurt' ? (S.form === 'broken' ? 'broken' : 'dead') : 'live');
  const P = (k) => S[k] ?? C[k];
  const rough = cls === 'old' || cls === 'bare' || cls === 'hurt' || cls === 'sparse' || cls === 'veteran';
  const irr = Hb.irr * P('irrK'),
    gnarl = S.gnarl ?? (cls === 'old' ? 0.5 : cls === 'hurt' ? 0.4 : cls === 'sparse' ? 0.3 : 0);
  const T = { S, sp, cls, H, age, detail, Hb, C, R, wind, wx: ox, wz: oz, open, gnarl, irr };
  const coni = sp === 'fir' || sp === 'spruce';
  const frond = !dead && sp !== 'pine',
    larchA = frond && sp === 'larch' && (S.arch ?? Hb.arch);
  const nb = [],
    nN = S.nb ?? C.nb;
  for (let i = 0; i < nN; i++) {
    const a =
      cls === 'edge'
        ? open + Math.PI + (i - (nN - 1) / 2) * 0.9 + R.g() * 0.2
        : open + Math.PI + (i === 0 ? R.g() * 0.3 : i * 2.4 + R.g() * 0.6);
    nb.push({
      a,
      top: cls === 'stand' ? R.r(0.6, 1.0) : cls === 'edge' ? R.r(0.6, 1.0) : R.r(0.4, 0.8),
      k: (cls === 'edge' ? 0.3 : cls === 'stand' ? 0.12 : 0.16) * R.r(0.7, 1.3),
      w: R.r(0.7, 1.1),
    });
  }
  const lop = P('lop');
  const free = (a, u) => {
    let f =
      1 +
      lop *
        Math.cos(a - open) *
        (1 - (S.lopHi ? 0.3 : frond ? 0.45 : 0.6) * ss(0.4, 1, u)) *
        (frond ? 1 - (S.hiRag ? 0.5 : 0.8) * ss(0.75, 0.97, u) : 1);
    for (const n of nb) {
      const d = wrap(a - n.a) / n.w;
      f *= 1 - n.k * Math.exp(-d * d) * (1 - ss(n.top - 0.4, n.top + 0.05, u));
    }
    if (wind) {
      const c = Math.cos(a - open);
      f *= mix(1, c > 0 ? 1 + 0.3 * c : 0.12 + 0.88 * (1 + c) ** 2, wind * ss(0.0, 0.3, u));
    }
    return f;
  };
  const young = age < 0.5;
  const crT = S.cr ?? Math.min(0.95, R.r(C.cr[0], C.cr[1]) + Hb.cr);
  const wrT0 = () =>
    (S.wr ?? Hb.wr * P('wide') * (S.reach || 1)) *
    (S.size || 1) *
    (frond ? mix(1, Hb.grainK || 1, Math.min(1.5, S.grain ?? 1)) : 1);
  const baseF = cl(
    S.base ??
      1 - crT + (dead ? 0 : (frond ? (coni ? 0.1 : 0.08) : sp === 'spruce' ? 0.32 : coni ? 0.25 : 0.2) * wrT0()),
    0.02,
    0.7,
  );
  const yb = baseF * H,
    span = H - yb;
  const wrT = wrT0();
  const Rmax = H * wrT * 0.5 * (wind ? 1.08 : 1.25);
  const shape = Hb.shape * (C.shape || 1) * (S.taper || 1);
  const cone = S.cone ?? Math.min(1, C.cone + (coni ? 0.1 : larchA ? -0.35 : 0)),
    vMax = S.vMax ?? mix(0.7, frond ? 0.9 : 0.92, cone),
    tuck = S.tuck ?? mix(0.35, frond ? 0.18 : 0.08, cone);
  const waistU = S.waistU ?? R.r(0.25, 0.7),
    waistK = S.waist ?? (dead ? 0 : R.r(-0.08, 0.15) * (frond ? 0.8 : 1 - 0.4 * cone)),
    waistW = S.waistW ?? R.r(0.07, 0.14),
    dome = S.dome || 0,
    flare = S.flare || 0;
  const spire = S.spire ?? (coni ? R.r(0, frond ? 0.04 : 0.15) : 0),
    tipF = frond ? (S.tipF ?? Hb.tipF ?? 0) : 0;
  const lenv = larchA ? larchEnv(S, stream(seed + 911), young) : null;
  const env0 = (u) => {
    const v = cl(1 - u, 0, 1),
      q = Math.min(1, v / vMax);
    if (lenv) {
      const wq = (u - waistU) / waistW;
      return Rmax * lenv(cl(u, 0, 1)) * (1 - waistK * Math.exp(-wq * wq)) * (1 + flare * ss(0.6, 1, v));
    }
    const b = mix(
      q * 0.95 + tipF * Math.min(1, 0.3 + q * 14) * (1 - ss(0.05, 0.4, q)),
      Math.pow(q, shape),
      (frond ? ss(0.08, 0.35, v) : ss(0.02, 0.3, v)) * (1 - dome) + dome,
    );
    const wq = (u - waistU) / waistW;
    return (
      Rmax *
      b *
      (1 - tuck * ss(vMax, 1.08, v)) *
      (1 - waistK * Math.exp(-wq * wq)) *
      (1 - spire * (1 - ss(0.1, 0.5, v))) *
      (1 + flare * ss(0.6, 1, v))
    );
  };
  let CS = S;
  if (larchA && !young && S.windows !== 0) {
    const W = stream(seed + 733),
      lo = S.loose ?? 0.6,
      nw = (S.windows ?? (W() < 0.7 ? 1 : 2)) + (lo > 0.5 ? 1 : 0),
      bites = [...(S.bites || [])];
    for (let i = 0; i < nw; i++)
      bites.push([
        0.12 + (0.5 * (i + W())) / nw,
        W.r(0.04, 0.06) * (1 + 0.3 * lo),
        W.r(0.55, 0.8) + 0.15 * lo,
        (i + (W() < 0.5 ? 1 : 0)) & 1 ? 1 : -1,
      ]);
    CS = { ...S, bites, rag: (S.rag ?? 0.6) + 0.3 * lo };
  }
  const plan =
    frond && (CS.rag || CS.bites || CS.arms || CS.bands || CS.upper || CS.neck)
      ? charPlan(CS, stream(seed + 517), open, young)
      : null;
  const body = frond ? (S.body ?? Hb.body ?? 0) : 0,
    bodyK = (u) => 1 + body * ss(0.75, 0.3, u);
  const env = plan ? (u) => env0(u) * plan.envK(u) * bodyK(u) : body ? (u) => env0(u) * bodyK(u) : env0;
  const r0 =
    H *
    Hb.trunk *
    (S.trunk || 1) *
    (cls === 'old' ? 1.25 : cls === 'veteran' ? 1.3 : cls === 'flag' ? 1.3 : young ? 1.1 : cls === 'stand' ? 0.9 : 1);
  const sweepA = S.sweepA ?? (cls === 'edge' || wind ? open : R() * TAU);
  const sweep = (S.sweep ?? (rough || cls === 'flag' ? R.r(0.012, 0.03) : young ? 0.006 : R.r(0.004, 0.016))) * H;
  const lean = (S.lean ?? (wind ? 0.06 : cls === 'edge' ? 0.02 : frond ? R.r(0, 0.025) : R.r(0, 0.012))) * H,
    leanA = S.leanA ?? (wind || cls === 'edge' || S.lean || frond ? open : R() * TAU);
  const bend = (S.bend || 0) * H,
    bendA = S.bendA ?? (plan && S.bend ? open + Math.PI : R() * TAU),
    bendU = S.bendU ?? 0.6;
  const wob = (S.wob ?? gnarl * 0.02 + (sp === 'pine' || cls === 'flag' ? 0.008 : sp === 'larch' ? 0.007 : 0.004)) * H,
    w1 = R() * 6,
    w2 = R() * 6;
  const B = new Buf(dead ? 8000 : Hb.tufts * C.size * detail * 1.3 + 4000);
  Object.assign(T, { B, r0, yb, span, Rmax, env });
  const woodK = dead ? 2 : 1;
  let live = 1,
    cut = 1;
  if (top === 'dead') live = S.cut ?? R.r(0.78, 0.88);
  if (top === 'broken') {
    cut = S.cut ?? R.r(0.76, 0.88);
    live = cut;
  }
  if (top === 'bayonet') cut = S.cut ?? R.r(0.64, 0.78);
  if (dead && S.cut) cut = S.cut;
  const stems = [];
  const mkStem = (y0, y1, fn, rad) => {
    const n = Math.max(6, Math.round(((detail > 1.5 ? 64 : 16) * (y1 - y0)) / H)),
      p = new Float32Array((n + 1) * 4);
    for (let i = 0; i <= n; i++) {
      const y = mix(y0, y1, i / n),
        q = fn(y);
      p.set([q[0], y, q[1], rad(y)], i * 4);
    }
    const s = { y0, y1, fn, rad, p };
    stems.push(s);
    return s;
  };
  const mainXZ = (y) => {
    const u = Math.max(0, y) / H,
      sw = sweep * (1 - Math.exp(-u * 7)) - sweep * 0.6 * u;
    const l = lean * u * u * (wind ? 1.3 : 1);
    const bd = bend ? bend * ss(bendU - 0.08, bendU + 0.12, u) : 0;
    return [
      Math.cos(bendA) * bd +
        Math.cos(sweepA) * sw +
        Math.cos(leanA) * l +
        wob * Math.sin(u * 5 + w1) * Math.min(1, u * 2),
      Math.sin(bendA) * bd +
        Math.sin(sweepA) * sw +
        Math.sin(leanA) * l +
        wob * Math.sin(u * 4.3 + w2) * Math.min(1, u * 2),
    ];
  };
  const taperR = (y) => {
    const u = cl(y / H, 0, 1);
    return r0 * (Math.pow(1 - u, 0.85) * 0.97 + 0.03) * (1 + 0.6 * Math.exp(-Math.max(y, 0) / (H * 0.035)));
  };
  let M0 = mkStem(-0.03 * H, cut * H * (cut < 1 ? 1 : 0.97), mainXZ, taperR);
  M0.top = cut * H;
  M0.scale = 1;
  M0.az = 0;
  M0.from = yb;
  const forks = top === 'fork' ? 1 : top === 'multi' ? S.forks || 3 : 0;
  const forkY = (S.forkAt ?? (top === 'multi' ? R.r(0.3, 0.5) : R.r(0.45, 0.65))) * H,
    fa0 = S.forkA ?? (plan ? open : R() * TAU);
  if (forks) {
    stems.length = 0;
    const a = fa0 + Math.PI,
      off = H * (S.forkW ?? (top === 'multi' ? 0.11 : 0.1)) * 0.5;
    const fn = (y) => {
      const m = mainXZ(y),
        t = cl((y - forkY) / (H - forkY), 0, 1),
        o = off * (1 - Math.exp(-t * 3));
      return [m[0] + Math.cos(a) * o, m[1] + Math.sin(a) * o];
    };
    M0 = Object.assign(
      mkStem(-0.03 * H, H * 0.97, fn, (y) => taperR(y) * (y > forkY ? 0.8 : 1)),
      { top: H, scale: 0.75, az: a, fork: 0.5, from: yb },
    );
  }
  for (let i = 0; i < forks; i++) {
    const a = fa0 + ((i * TAU) / (forks + 0.6)) * (forks > 1 ? 1 : 0) + (forks > 1 ? R.g() * 0.3 : 0),
      y0 = forkY + (i ? R.g() * 0.06 * H : 0);
    const y1 = H * (S.forkH ?? R.r(0.86, 0.97)) - i * 0.05 * H,
      off = H * (S.forkW ?? (top === 'multi' ? 0.12 : 0.1)) * (forks > 1 ? 1 : 0.75) * R.r(0.9, 1.1);
    const b = mainXZ(y0),
      rb = taperR(y0) * 0.75;
    const fn = (y) => {
      const t = cl((y - y0) / (y1 - y0), 0, 1),
        o = (off * (1 - Math.exp(-t * 3.2))) / 0.96,
        m = mainXZ(y);
      return [mix(b[0], m[0], t) + Math.cos(a) * o, mix(b[1], m[1], t) + Math.sin(a) * o];
    };
    Object.assign(
      mkStem(y0, y1, fn, (y) => rb * (Math.pow(cl((y1 - y) / (y1 - y0), 0, 1), 0.8) * 0.96 + 0.04)),
      { top: y1, scale: 0.72, az: a, fork: 1, from: Math.max(yb, y0 + (y1 - y0) * 0.08) },
    );
  }
  if (top === 'bayonet') {
    const a0 = R() * TAU,
      a = S.bayW ? open + (a0 / TAU - 0.5) : a0,
      y0 = cut * H - H * 0.06,
      b = mainXZ(y0),
      off = H * (S.bayW || (frond ? 0.022 : 0.04)),
      rb = taperR(y0) * 0.8;
    const fn = (y) => {
      const t = cl((y - y0) / (H - y0), 0, 1),
        o = off * Math.sin(Math.min(1, t * 2.2) * 1.9) + off * 0.3 * t;
      return [b[0] + Math.cos(a) * o, b[1] + Math.sin(a) * o];
    };
    Object.assign(
      mkStem(y0, H * 0.97, fn, (y) => rb * (Math.pow(cl((H - y) / (H - y0), 0, 1), 0.8) * 0.96 + 0.04)),
      { top: H, scale: 0.9, az: a, bay: 1, from: y0 + H * (frond ? 0.0 : 0.04) },
    );
  }
  for (const s of stems) {
    const p = s.p,
      n = p.length / 4 - 1;
    for (let i = 0; i < n; i++) {
      const o = i * 4,
        y = p[o + 1],
        k =
          dead ||
          (S.grey && y < yb) ||
          (top === 'dead' && y > live * H) ||
          (top === 'bayonet' && s === M0 && y > cut * H - H * 0.06)
            ? 2
            : woodK;
      const hide =
        !dead && k === 1 && coni && !rough && !S.showTrunk
          ? mix(1, 0.6, ss(yb, yb + span * 0.3, y))
          : !dead && k === 2
            ? S.grey && y < yb
              ? 1
              : 2.6
            : 1;
      if (!dead && k === 1 && y > H * 0.9 && !rough && detail <= 1.5 && cut === 1) continue;
      B.seg(p[o], y, p[o + 2], p[o + 4], p[o + 5], p[o + 6], (p[o + 3] + p[o + 7]) * 0.5 * hide, 0.5, k);
    }
  }
  const nRoot = 5 + ((R() * 3) | 0);
  for (let i = 0; i < nRoot; i++) {
    const a = (i / nRoot) * TAU + R.g() * 0.3,
      c = Math.cos(a),
      s = Math.sin(a),
      l = r0 * R.r(1.4, 1.9),
      b = mainXZ(0),
      hgt = r0 * R.r(1.0, 1.8);
    B.seg(
      b[0] + c * r0 * 0.5,
      hgt,
      b[1] + s * r0 * 0.5,
      b[0] + c * l * 0.6,
      r0 * 0.2,
      b[1] + s * l * 0.6,
      r0 * 0.4,
      0.45,
      woodK,
    );
    B.seg(
      b[0] + c * l * 0.6,
      r0 * 0.2,
      b[1] + s * l * 0.6,
      b[0] + c * l,
      -r0 * 0.3,
      b[1] + s * l,
      r0 * 0.25,
      0.45,
      woodK,
    );
  }
  if (cut < 1) {
    const y = cut * H,
      b = M0.fn(y),
      r = taperR(y);
    for (let i = 0; i < 7; i++) {
      const a = R() * TAU,
        l = r * R.r(2, 9);
      B.seg(
        b[0] + Math.cos(a) * r * 0.6,
        y - r,
        b[1] + Math.sin(a) * r * 0.6,
        b[0] + Math.cos(a) * r * 0.8,
        y + l,
        b[1] + Math.sin(a) * r * 0.8,
        r * R.r(0.15, 0.35),
        0.6,
        2,
      );
    }
  }
  const path = (x, y, z, az, len, e0, sag, up, wander, n, kn = 0) => {
    const p = new Float32Array((n + 1) * 3);
    p[0] = x;
    p[1] = y;
    p[2] = z;
    const dl = len / n,
      ph = R() * TAU,
      ph2 = R() * TAU;
    let a = az,
      ke = 0,
      ka = 0;
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n;
      if (kn && R() < 0.35) {
        ke = cl(ke + R.g() * 0.6 * kn, -0.4, 0.6);
        ka = R.g() * 0.5 * kn;
      }
      const e = cl(
        e0 +
          ke * (1 - f * 0.5) -
          sag * Math.sin(Math.PI * Math.min(1, f * 1.2)) +
          up * ss(0.55, 1.0, f) +
          wander * 0.4 * Math.sin(f * 7 + ph2),
        -1.3,
        1.4,
      );
      a += (wander * Math.sin(f * 5 + ph) * 1.5) / n + ka * 0.5;
      ka *= 0.5;
      let dx = Math.cos(a) * Math.cos(e),
        dy = Math.sin(e),
        dz = Math.sin(a) * Math.cos(e);
      if (wind) {
        dx += ox * wind * 0.5 * f;
        dz += oz * wind * 0.5 * f;
        const l = Math.hypot(dx, dy, dz);
        dx /= l;
        dy /= l;
        dz /= l;
      }
      if (y + dy * dl > H * 0.98 && dy > 0) dy *= 0.3;
      x += dx * dl;
      y += dy * dl;
      z += dz * dl;
      if (y < H * 0.02) y = H * 0.02 + (H * 0.02 - y) * 0.05;
      p[i * 3 + 3] = x;
      p[i * 3 + 4] = y;
      p[i * 3 + 5] = z;
    }
    return p;
  };
  const elev = (u) => (u < 0.5 ? mix(Hb.e[0], Hb.e[1], u * 2) : mix(Hb.e[1], Hb.e[2], ((u - 0.5) * 2) ** 1.4));
  const Q = new Float32Array(6);
  const bare = (x, y, z, az, len, e0, r, kind, depth, droop = 0.3) => {
    const n = depth > 1 ? 6 : 3,
      p = path(x, y, z, az, len, e0, droop, R.r(-0.2, 0.6), 0.35 + (dead ? 0.3 : 0), n, gnarl);
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      B.seg(
        p[o],
        p[o + 1],
        p[o + 2],
        p[o + 3],
        p[o + 4],
        p[o + 5],
        Math.max(r * (1 - (0.75 * i) / n), 0.005),
        0.5,
        kind,
      );
    }
    if (depth > 0) {
      const k = depth > 1 ? 3 + ((R() * 4) | 0) : 1 + ((R() * 3) | 0);
      for (let j = 0; j < k; j++) {
        const f = R.r(0.25, 0.9);
        at(p, f, Q);
        bare(
          Q[0],
          Q[1],
          Q[2],
          Math.atan2(Q[5], Q[3]) + (j & 1 ? 1 : -1) * R.r(0.4, 1.0),
          len * (1 - f * 0.7) * R.r(0.35, 0.6),
          Math.asin(cl(Q[4], -1, 1)) + R.r(-0.4, 0.4),
          r * (1 - 0.7 * f) * 0.6,
          kind,
          depth - 1,
          droop,
        );
      }
    }
    return p;
  };
  const groups = [],
    holes = [];
  const nG = S.groups ?? R.i(7, 10);
  let ga = S.az0 ?? (wind || cls === 'edge' ? open : R() * TAU);
  const side0 = R() * TAU,
    side = frond && cls !== 'edge' && !wind ? open + (side0 / TAU - 0.5) * 0.8 : side0;
  for (let i = 0; i < nG; i++) {
    const u = ((i + R.r(-0.3, 1.3)) / nG) * 0.85;
    ga += R.r(1.3, 3.6);
    groups.push({
      id: i,
      az: wind ? open + R.g() * 0.6 : ga,
      u: cl(u, 0.03, 0.88),
      h: R.r(0.05, 0.15),
      half: R.r(0.6, 1.2),
      tilt: R.g() * 0.07,
      w: i === 2 || R() < 0.2 ? R.r(1.0, 1.3) : R.r(0.45, 1.0),
      tone: R.g() * 0.06,
      hang: R.r(0.6, 1.4),
      lift: R.g() * 0.14,
    });
  }
  const notches = [];
  const asym = frond ? (S.asym ?? (C.asym ?? 1) * (larchA ? 0.8 : 1)) : 0;
  const grain = frond ? (S.grain ?? 1) : 0,
    shelfP = (seed % 97) * 0.37;
  if (frond)
    for (let i = 0, nn = S.notch ?? (young ? 2 : 3 + (R() < 0.5 ? 1 : 0)); i < nn; i++)
      notches.push({
        u: 0.1 + (0.62 * (i + R())) / nn,
        a: side + (i & 1 ? Math.PI : 0) + R.g() * 0.6,
        h: R.r(0.05, 0.1),
        k: 1 - R.r(0.3, 0.5) * Math.min(1.2, asym),
      });
  const flanks = [];
  if (asym > 0) {
    const tilt = R.r(0.15, 0.35) * asym * (R() < 0.5 ? 1 : -1),
      ph0 = R() < 0.5 ? 1 : 0;
    for (let i = 0; i < 4; i++) {
      const bul = [];
      for (let j = 0; j < 3; j++)
        bul.push({
          u: 0.08 + (0.7 * (j + R())) / 3,
          h: R.r(0.08, 0.15),
          k: ((j + ph0 + (i >> 1)) % 2 ? 1 : -1) * R.r(0.18, 0.36) * asym,
        });
      flanks.push({ a: side + (i * TAU) / 4, tilt: i & 1 ? tilt * R.r(-0.8, 0.8) : i ? -tilt : tilt, bul });
    }
  }
  const flankAt = (a, u) => {
    let f = 0;
    const fade = 1 - ss(0.65, 0.95, u);
    for (const F of flanks) {
      const c = Math.cos(a - F.a);
      if (c <= 0) continue;
      let g = F.tilt * (0.9 - 2 * u);
      for (const b of F.bul) {
        const d = (u - b.u) / b.h;
        if (d > -2.5 && d < 2.5) g += b.k * Math.exp(-d * d);
      }
      f += g * c * c;
    }
    return 1 + f * fade;
  };
  const notchAt = (a, u) => {
    let k = 1;
    for (const n of notches) {
      const d = Math.abs(u - n.u) / n.h;
      if (d < 1) {
        const c = ss(0.0, 0.6, Math.cos(a - n.a));
        k = Math.min(k, mix(1, mix(n.k, 1, d * d), c));
      }
    }
    return k;
  };
  const nH = P('gaps') * (coni && !rough ? 0.7 : 1);
  for (let i = 0; i < Math.round(nH + (nH % 1 ? R() - 0.5 : 0)); i++) {
    const big = rough ? 1.35 : 1;
    holes.push({
      az: i % 2 ? R() * TAU : side + (i % 4 ? 0 : Math.PI) + R.g() * 0.5,
      u: R.r(0.08, 0.72),
      h: R.r(0.04, 0.09) * big * (cls === 'sparse' ? 1.2 : 1),
      half: R.r(0.5, 0.9) * (rough ? 1.3 : 1) * (S.holeW || 1),
    });
  }
  if (cls === 'hurt' || S.scars)
    for (let i = 0; i < (S.scars ?? 1); i++)
      holes.push({ az: R() * TAU, u: R.r(0.3, 0.6), h: R.r(0.08, 0.12), half: R.r(0.8, 1.1), scar: 1 });
  const field = (a, u) => {
    let best = 0,
      g = null,
      sum = 0;
    for (const G of groups) {
      const da = wrap(a - G.az) / G.half,
        du = (u - G.u - (G.tilt || 0) * da) / G.h,
        v = G.w * Math.exp(-(da * da + du * du) * 1.2);
      sum += v;
      if (v > best) {
        best = v;
        g = G;
      }
    }
    return [Math.min(1.3, sum), best > 0.25 ? g : null];
  };
  const hole = (a, u) => {
    for (const h of holes) {
      const da = wrap(a - h.az) / h.half,
        du = (u - h.u) / h.h;
      if (da * da + du * du < 1) return h;
    }
    return null;
  };
  const limbs = [];
  const addLimb = (st, y, a, len, g, o = {}) => {
    const u = cl((y - yb) / span, 0, 1),
      b = o.at || st.fn(y),
      flex = cl(len / (Rmax * 0.8), 0.2, 1.3);
    const wild = (S.wild ?? (young ? 0.8 : 1)) * (1 - 0.5 * ss(0.65, 1, u));
    let dev = R.g() * (Hb.angV + irr * 0.15) * wild,
      sagK = 0.3 + 1.5 * R(),
      upK = 0.3 + 1.4 * R();
    if (g && g.sagK) {
      dev = R.g() * 0.08;
      sagK = g.sagK * R.r(0.85, 1.15);
      upK = g.upK * R.r(0.85, 1.15);
    } else if (R() < Hb.odd * wild) {
      if (R() < (coni ? 0.7 : 0.45)) {
        dev -= R.r(0.3, 0.55) * wild;
        sagK *= 1.3;
        upK *= R.r(0.2, 0.8);
      } else {
        dev += R.r(0.3, 0.5) * wild;
        sagK *= 0.5;
      }
    }
    let e0 =
      o.e0 ??
      cl(
        elev(u) +
          (g ? g.lift : 0) +
          (o.e || 0) +
          dev +
          ((S.lift || 0) + (young ? (coni ? 0.15 : 0.08) : 0)) * (1 - u * 0.5),
        -0.95,
        1.15,
      );
    const low = coni && o.e0 == null ? 1 - ss(0, frond ? 0.15 : 0.2, u) : 0;
    if (low && e0 < -0.1) e0 = mix(e0, -0.1, low * (frond ? 0.3 : 0.7));
    const sag = Hb.sag * (S.sag || 1) * flex * (1 - 0.7 * u) * sagK * (o.heavy ? 1.3 : 1) * (1 - 0.5 * low);
    const up = Hb.up * (S.up || 1) * flex * upK * (1 - 0.4 * u) * (o.heavy ? 1.3 : 1);
    const n = cl(Math.round(5 + (len / H) * 40), 5, 12);
    const pl = len / Math.max(frond ? 0.55 : 0.65, Math.cos(cl(e0 - sag * 0.5 + up * 0.2, -1.1, 1.1)));
    const p = path(
      b[0],
      y,
      b[1],
      a,
      pl,
      e0,
      sag,
      up,
      Hb.wander * (1 + gnarl) * (young ? 0.6 : 1),
      n,
      gnarl * (o.heavy ? 1.4 : 0.8),
    );
    const lead = o.lead || 0;
    const r =
      o.r ??
      Math.min(
        st.rad(y) * (o.heavy ? 0.6 : 0.45),
        (0.005 * H) / 20 + pl * Hb.wood * (S.wood || 1) * (lead ? (coni ? 1.3 : 1.7) : 1) * (o.heavy ? 2.2 : 1),
      );
    const L = {
      x: b[0],
      y,
      z: b[1],
      az: a,
      len: pl,
      reach: len,
      u,
      p,
      r,
      m: g,
      lead,
      heavy: o.heavy || 0,
      vig: o.vig ?? 1,
      room: o.room || H * 0.05,
      hang: g && g.sagK ? R.r(0.85, 1.15) : 0.6 + 0.9 * R(),
      fill: o.fill || 0,
      seed: (R() * 1e9) | 0,
      tone: 0.5 + (g ? g.tone : 0) + (o.tone || 0) + R.g() * 0.02 + (u - 0.5) * 0.05,
      inner:
        o.inner ?? Hb.inner * (S.inner ?? 1) * (1 - 0.8 * u) * R.r(0.5, 1.6) * (young ? 0.5 : 1) * (o.heavy ? 1.4 : 1),
    };
    limbs.push(L);
    return L;
  };
  const spires = [];
  const boughs = [];
  const lenV = Hb.lenV * (S.lenV || 1) * (young ? 0.8 : 1);
  const nBough = (S.boughs ?? Hb.boughs) * (C.tiersK || 1) * (S.tiers || 1);
  const strip = S.strip
    ? {
        a: S.stripA ?? open + Math.PI,
        u0: S.stripU?.[0] ?? 0,
        u1: S.stripU?.[1] ?? 0.7,
        k: S.strip,
        w: S.stripW ?? 1.3,
      }
    : null;
  const roomAt = (a, u) => {
    let f = free(a, u);
    if (strip) {
      const c = Math.cos(a - strip.a),
        w =
          ss(Math.cos(strip.w), Math.cos(strip.w * 0.4), c) *
          ss(strip.u0 - 0.08, strip.u0 + 0.05, u) *
          (1 - ss(strip.u1 - 0.08, strip.u1 + 0.08, u));
      f *= 1 - strip.k * w;
    }
    if (notches.length) f *= notchAt(a, u);
    if (asym > 0) f *= flankAt(a, u);
    if (plan && plan.on) f *= plan.reach(a, u);
    return cl(f, 0.08, plan ? 1.8 : 1.6);
  };
  for (const st of stems) {
    const end = st === M0 ? (top === 'bayonet' ? cut * H - H * 0.03 : live * H) : st.top;
    const whole = !(st === M0 && top !== 'live' && !forks);
    const blunt = !whole && top !== 'bayonet';
    if (whole) spires.push(st);
    const len = end - st.from;
    if (len <= 0) continue;
    const uOf = (y) => (st === M0 && !forks ? cl((y - yb) / span, 0, 1) : cl(1 - (st.top - y) / span, 0, 1));
    const scaleAt = (a, y) =>
      st.bay
        ? frond
          ? mix(0.6, 1, ss(st.from, st.from + H * 0.08, y)) * mix(1, 0.75, ss(0.7, 0.9, uOf(y)))
          : st.scale
        : st.fork && y > forkY
          ? mix(
              1,
              st.scale * (S.forkK ?? (frond && coni ? 1.0 : 1.15)) * (0.85 + 0.3 * Math.cos(a - st.az)),
              ss(forkY, forkY + H * 0.15, y),
            )
          : 1;
    const nB = Math.max(5, Math.round(((nBough * len) / H) * (st === M0 ? 1 : 0.9)));
    const dh = len / nB;
    const skirt = S.skirt ?? (st === M0 ? R.r(0.03, 0.14) * (frond ? (coni ? 0.8 : 1.1) * asym : 1 - 0.4 * cone) : 0);
    const mine = [];
    st.reach = (y) => env(uOf(y)) * scaleAt(st.az, y);
    let rot = R() * TAU,
      wy = st.from;
    if (larchA)
      larchLimbs(
        { T, S, R, H, yb, span, Rmax, env, roomAt, hole, field, addLimb, bare, boughs, open, wind, r0, plan },
        st,
        end,
        len,
        uOf,
        scaleAt,
        blunt,
      );
    for (let i = 0; i < (larchA ? 0 : nB); i++) {
      const t = cl((i + 0.5 + R.r(-0.9, 0.9) * (S.jit ?? Hb.jit)) / nB, 0, 0.995);
      const tw = frond ? 1 - Math.pow(1 - t, 0.8) : t + 0.25 * t * (1 - t);
      const y = st.from + (frond && t < 0.15 ? tw + R() * 0.05 * (1 - t / 0.15) : tw) * (len - H * 0.03);
      const uu = cl((y - yb) / span, 0, 1),
        ue = uOf(y),
        fade = 1 - (S.hiRag ? 0.6 : 0.85) * ss(0.55, 0.95, ue);
      if (frond) {
        const wh = S.whorl ?? Hb.whorl ?? 0;
        if (wh && i % 3 === 0) {
          wy = y;
          rot += R.r(0.5, 1.5);
        }
        rot += wh ? 2.1 + R.g() * 0.4 : 2.4 + R.g() * 0.45;
        let yy = wh ? mix(y, wy + R.g() * dh * 0.5, wh * (1 - 0.7 * ss(0.5, 0.9, ue)) * ss(0, 0.12, ue)) : y;
        let shelfK = 1;
        if (grain && Hb.shelf) {
          const ph =
              (y - yb) / (H * Hb.shelf) + 0.35 * Math.sin(rot * 1.0 + shelfP) + 0.3 * Math.sin((y / H) * 9 + shelfP),
            fr = ph - Math.floor(ph);
          const pull = (Hb.shelfK || 0.5) * grain * (1 - ss(0.55, 0.85, ue)) * ss(0, 0.1, ue);
          yy -= (fr - 0.5) * H * Hb.shelf * pull;
          shelfK = 1 + pull * 0.18 * (1 - Math.abs(fr - 0.5) * 2);
        }
        const a = rot,
          fr = roomAt(a, uu);
        if (skirt && uu < skirt * (0.5 - 0.5 * Math.cos(a - open)) * R.r(0.6, 1.3)) continue;
        const hl = ue < 0.75 ? hole(a, uu) : null;
        const gone = plan && plan.on ? plan.lost(a, uu) : 0;
        if (
          (gone > 0 && R() < gone) ||
          (hl && (hl.scar || R() < (rough ? 0.8 : 0.35))) ||
          (wind && fr < 0.45) ||
          fr < 0.3
        ) {
          if (R() < (hl && hl.scar ? 0.7 : gone > 0.5 ? 0.15 : 0.25)) {
            const b = st.fn(y);
            bare(
              b[0],
              y,
              b[1],
              a,
              env(ue) * R.r(0.3, 0.6),
              elev(uu) - 0.2,
              r0 * 0.13,
              gone > 0 ? 1 : 2,
              hl && hl.scar ? 1 : 0,
            );
          }
          continue;
        }
        if (R() < (S.skip ?? (cls === 'sparse' ? 0.18 : rough ? 0.06 : 0.02)) * fade) continue;
        const [f, g] = field(a, uu);
        const mass =
          (S.mass ?? (Hb.mass ?? 0) * (young ? 0.5 : cls === 'ruler' ? 0.6 : 1)) * fade * Math.min(1.3, irr / Hb.irr);
        const mk = mass ? mix(1, 0.62 + 0.75 * ss(0.15, 0.85, f), Math.min(1.5, mass)) : 1;
        const k = cl(1 + irr * fade * (f - 0.45) * 0.6, 0.75, 1.25) * mix(1, mk, 0.6);
        const big = R() < (S.bigK ?? 0.12);
        let own = big ? R.r(1.08, Hb.big || 1.28) : 1 + (R() - 0.55) * lenV * 1.6;
        const wear = grain * cl((age - 0.35) * 1.6, 0, 1.2) * (1 - ss(0.3, 0.8, ue)) * (rough ? 1.6 : 1);
        const hurt = !big && R() < 0.12 * wear ? (R() < 0.5 ? 1 : 2) : 0;
        if (hurt === 1) own *= R.r(0.55, 0.75);
        let L =
            env(ue) *
            scaleAt(a, y) *
            fr *
            k *
            shelfK *
            mix(1, cl(own, 0.6, 1.35), 0.45 + 0.55 * fade) *
            (hl ? 0.75 : 1),
          e = 0;
        if (blunt) {
          const q = ss(end - H * 0.2, end, y);
          L = Math.max(L, Rmax * 0.2) * mix(1, (S.blunt ?? 0.75) * 0.8, q);
          e = 0.3 * q;
        }
        const rm = Rmax * (S.reachMax || Hb.reachMax || 1.6);
        if (L > rm * 0.8) L = rm * 0.8 + rm * 0.25 * (1 - Math.exp(-(L - rm * 0.8) / (rm * 0.25)));
        L = Math.max(L, H * 0.006);
        const wild = (S.wild ?? (young ? 0.8 : 1)) * (1 - 0.5 * ss(0.65, 1, uu));
        let dev = R.g() * Hb.angV * wild,
          sagK = 0.5 + 1.0 * R(),
          upK = 0.4 + 1.2 * R();
        if (R() < Hb.odd * wild) {
          if (R() < 0.6) {
            dev -= R.r(0.2, 0.35) * wild * ss(0.05, 0.25, uu);
            sagK *= 1.3;
          } else {
            dev += R.r(0.2, 0.35) * wild;
            sagK *= 0.5;
          }
        }
        if (hurt === 2) {
          dev -= R.r(0.15, 0.3);
          sagK *= 1.4;
          upK *= 0.4;
        }
        const vig =
          cl(1 + irr * fade * (f - 0.45) * 0.6, 0.8, 1.25) *
          (big ? 1.2 : R.r(0.85, 1.15)) *
          (hurt === 2 ? 0.65 : 1) *
          mk *
          mk;
        const bo = {
          id: boughs.length,
          az: a,
          u: uu,
          w: vig,
          tone: (g ? g.tone * (0.5 + mass) : -0.06 * mass) + R.g() * (0.06 + 0.08 * (S.distinct || 0)),
          hang: (g ? g.hang : 1) * R.r(0.8, 1.2),
          lift: (g ? g.lift * (0.5 + mass) : 0) + dev,
          sagK,
          upK,
          roll: R.g() * 0.12,
        };
        boughs.push(bo);
        const M = addLimb(st, Math.max(st.from, yy), a, L, bo, { lead: 1, vig, room: H * 0.04, e });
        M.hurt = hurt;
        if (grain && L > Rmax * 0.55 && ue < 0.6 && R() < (big ? 0.8 : 0.22) * grain) {
          const ff = R.r(0.35, 0.6);
          at(M.p, ff, Q);
          addLimb(
            st,
            Q[1],
            Math.atan2(Q[5], Q[3]) + (R() < 0.5 ? 1 : -1) * R.r(0.45, 0.8),
            L * (1 - ff) * R.r(0.8, 1.15),
            bo,
            {
              at: [Q[0], Q[2]],
              e0: Math.asin(cl(Q[4], -1, 1)) + R.r(-0.15, 0.2),
              r: M.r * 0.5,
              vig: vig * 0.8,
              room: H * 0.04,
              inner: 0.1,
              lead: 1,
            },
          );
        }
        if (S.forks2 && L > Rmax * 0.5 && big)
          for (let c = 0; c < S.forks2; c++) {
            const ff = R.r(0.3, 0.55);
            at(M.p, ff, Q);
            addLimb(
              st,
              Q[1],
              Math.atan2(Q[5], Q[3]) + (c & 1 ? 1 : -1) * R.r(0.4, 0.7),
              L * (1 - ff) * R.r(0.7, 1.0),
              bo,
              {
                at: [Q[0], Q[2]],
                e0: Math.asin(cl(Q[4], -1, 1)) + R.r(-0.05, 0.15),
                r: M.r * 0.45,
                vig: vig * 0.8,
                room: H * 0.04,
                inner: 0.05,
                lead: 1,
              },
            );
          }
        continue;
      }
      rot += 2.4;
      let a = rot,
        best = -1;
      for (let c = 0; c < 4; c++) {
        const ca = c ? R() * TAU : rot + R.g() * 0.5;
        let dm = 9;
        for (let j = Math.max(0, mine.length - 8); j < mine.length; j++) {
          const q = mine[j],
            da = wrap(ca - q.a) * 0.5,
            dy = (y - q.y) / (H * 0.07);
          dm = Math.min(dm, da * da + dy * dy);
        }
        dm *= 0.6 + 0.8 * R();
        if (dm > best) {
          best = dm;
          a = ca;
        }
      }
      if (i < 3 && skirt) a = open + R.g() * 0.8;
      mine.push({ a, y });
      const fr = roomAt(a, uu);
      if (skirt && uu < skirt * (0.5 - 0.5 * Math.cos(a - open)) * R.r(0.6, 1.3)) continue;
      const hl = ue < 0.75 ? hole(a, uu) : null;
      if (hl || (wind && fr < 0.45) || fr < 0.3) {
        if (R() < (hl && hl.scar ? 0.9 : 0.6)) {
          const b = st.fn(y);
          for (let k = 0; k < 2; k++)
            bare(
              b[0],
              y + k * dh,
              b[1],
              a + k * 0.5,
              env(ue) * R.r(0.25, 0.65),
              elev(uu) - 0.2,
              r0 * 0.13,
              2,
              hl && hl.scar ? 1 : 0,
            );
        }
        continue;
      }
      if (R() < (S.skip ?? (rough ? 0.12 : 0.04)) * fade) continue;
      const [f, g] = field(a, uu);
      if (f < 0.12 && R() < (S.thin ?? (rough ? 0.18 : coni ? 0.04 : 0.08)) * fade * Math.min(1, irr * 1.4)) continue;
      const k = cl(1 + irr * fade * (f - 0.45) * 0.7, rough ? 0.55 : 0.7, 1.3);
      const big = R() < 0.22;
      const own = big ? R.r(1.08, 1.25) : Math.exp(R.g() * lenV * 0.6);
      let L = env(ue) * scaleAt(a, y) * fr * k * mix(1, cl(own, 0.6, 1.35), 0.4 + 0.6 * fade);
      let e = 0;
      if (blunt) {
        const q = ss(end - H * 0.14, end, y);
        L = Math.max(L, Rmax * 0.25) * mix(1, S.blunt ?? 0.75, q);
        e = 0.4 * q;
      }
      L = cl(L, H * 0.01, Rmax * 1.7);
      const wild = (S.wild ?? (young ? 0.8 : 1)) * (1 - 0.5 * ss(0.65, 1, uu));
      let dev = R.g() * (Hb.angV + irr * 0.15) * wild,
        sagK = 0.4 + 1.3 * R(),
        upK = 0.4 + 1.2 * R();
      if (R() < Hb.odd * wild) {
        if (R() < (coni ? 0.7 : 0.45)) {
          dev -= R.r(0.25, 0.45) * wild * ss(0.05, 0.25, uu);
          sagK *= 1.3;
          upK *= R.r(0.3, 0.8);
        } else {
          dev += R.r(0.25, 0.45) * wild;
          sagK *= 0.5;
        }
      }
      const vig = cl(1 + irr * fade * (f - 0.45) * 1.1, 0.55, 1.5) * (big ? 1.3 : R.r(0.75, 1.15));
      const bo = {
        id: boughs.length,
        az: a,
        u: uu,
        w: vig,
        tone: (g ? g.tone * 0.6 : 0) + R.g() * 0.05,
        hang: (g ? g.hang : 1) * R.r(0.75, 1.3),
        lift: (g ? g.lift : 0) + dev,
        sagK,
        upK,
        roll: R.g() * 0.25,
      };
      boughs.push(bo);
      const room = H * 0.055;
      const nm = cl(
        Math.round(Hb.per * (S.per || 1) * mix(1.1, 0.6, ss(0.6, 1, ue)) * R.r(0.7, 1.3) * (big ? 1.3 : 1)),
        1,
        6,
      );
      const fan = (S.fan ?? Hb.fan) * R.r(0.7, 1.3);
      for (let j = 0; j < nm; j++) {
        const o = j === 0 ? 0 : (((j + 1) >> 1) * (j & 1 ? 1 : -1)) / Math.max(1, nm / 2);
        const aj = a + o * fan + R.g() * 0.12;
        const yj = cl(y + (j ? R.g() * dh * 0.7 - Math.abs(o) * dh * 0.3 : 0), st.from, end - H * 0.01);
        const Lj = j ? Math.max(H * 0.008, L * R.r(0.7, 0.95) * cl(roomAt(aj, uu) / fr, 0.6, 1.2)) : L;
        const M = addLimb(st, yj, aj, Lj, bo, { lead: j ? 0 : 1, vig: vig * (j ? 0.8 : 1.3), room, e });
        if (!j && S.forks2 && L > Rmax * 0.4)
          for (let c = 0; c < S.forks2; c++) {
            const ff = R.r(0.3, 0.65);
            at(M.p, ff, Q);
            const pe = Math.asin(cl(Q[4], -1, 1));
            addLimb(
              st,
              Q[1],
              Math.atan2(Q[5], Q[3]) + (c & 1 ? 1 : -1) * R.r(0.45, 0.9),
              L * (1 - ff) * R.r(0.7, 1.1),
              bo,
              {
                at: [Q[0], Q[2]],
                e0: Math.max(pe, -0.4) + R.r(-0.05, 0.25),
                r: M.r * 0.45,
                vig: vig,
                room,
                inner: 0.1,
                lead: 1,
              },
            );
          }
      }
    }
    const nF = Math.round(
      nB * (S.filler ?? Hb.filler) * (rough ? 0.5 : 1) * (larchA && !young ? 1 - 0.6 * Math.min(1, S.loose ?? 0.6) : 1),
    );
    for (let i = 0; i < nF; i++) {
      const y = st.from + (len * (frond && blunt ? 0.85 : 0.95) * (i + R())) / nF,
        uu = cl((y - yb) / span, 0, 1),
        ue = uOf(y),
        a = R() * TAU,
        fr = roomAt(a, uu);
      if (
        fr < 0.4 ||
        hole(a, uu) ||
        (plan && plan.on && plan.lost(a, uu) > 0.4) ||
        (skirt && uu < skirt * (0.5 - 0.5 * Math.cos(a - open)))
      )
        continue;
      if (frond) {
        addLimb(st, y, a, Math.max(H * 0.006, env(ue) * scaleAt(a, y) * Math.min(1.2, fr) * R.r(0.45, 0.7)), null, {
          vig: S.core ?? Hb.core ?? 1,
          room: dh * 2,
          tone: -0.14,
          fill: 1,
          inner: 0,
        });
        continue;
      }
      addLimb(st, y, a, Math.max(H * 0.008, env(ue) * scaleAt(a, y) * Math.min(1.2, fr) * R.r(0.4, 0.7)), null, {
        vig: coni ? 0.5 : 0.6,
        room: dh * 2,
        tone: -0.12,
        fill: 1,
      });
    }
  }
  const nLone = young ? 0 : (S.lone ?? (R() < 0.15 && !larchA ? 1 : 0));
  for (let i = 0; i < nLone; i++) {
    const y = yb - span * R.r(0.0, 0.03);
    if (y < H * 0.1) break;
    const a = (i ? side + Math.PI : side) + R.g() * 0.6,
      g = { id: boughs.length, az: a, u: 0, w: 1, tone: 0, hang: 1.1, lift: 0, sagK: 1.1, upK: 1, roll: 0 };
    boughs.push(g);
    addLimb(M0, y, a, Rmax * R.r(0.6, 1.0), g, { lead: 1, vig: 1.6, room: H * 0.05, inner: R.r(0.3, 0.5) });
  }
  const nHeavy = S.heavy ?? (cls === 'old' ? (coni ? 1 : 2) : 0);
  for (let i = 0; i < nHeavy; i++) {
    const a = (S.heavyA ?? open) + i * 2.3 + R.g() * 0.5,
      u = R.r(0.0, 0.15) + i * (S.heavyStep ?? 0.13);
    const g = {
      id: boughs.length,
      az: a,
      u,
      w: 1.3,
      tone: R.g() * 0.05,
      hang: 1.3,
      lift: 0,
      heavy: 1,
      sagK: 1.1,
      upK: 1.1,
      roll: 0,
    };
    boughs.push(g);
    const L = Math.max(env(u), Rmax * 0.9) * (S.heavyL ?? (coni && frond ? 1.05 : 1.2)) * R.r(0.9, 1.1);
    addLimb(M0, yb + u * span, a, L, g, { lead: 1, heavy: 1, vig: 1.5, room: H * 0.08, e: 0.05 });
    for (let j = -1; j <= 1; j += 2)
      addLimb(M0, yb + u * span + H * R.r(0.0, 0.03), a + j * R.r(0.4, 0.7), L * R.r(0.6, 0.8), g, {
        vig: 1.1,
        room: H * 0.07,
        e: 0.1,
      });
  }
  const stick = (y, a, l, e, r, k = 2) => {
    let [x, z] = M0.fn(y);
    const m = l > H * 0.08 ? 3 : 2;
    for (let j = 0; j < m; j++) {
      const q = e - j * 0.15 + (j === 2 ? 0.4 : 0),
        dx = (Math.cos(a) * Math.cos(q) * l) / m,
        dy = (Math.sin(q) * l) / m,
        dz = (Math.sin(a) * Math.cos(q) * l) / m;
      B.seg(x, y, z, x + dx, y + dy, z + dz, r * (1 - 0.15 * j), 0.5, k);
      x += dx;
      y += dy;
      z += dz;
    }
  };
  if (top === 'dead')
    for (let i = 0, n = Math.round(5 + 30 * (1 - live)); i < n; i++) {
      const t = (i + R()) / n;
      stick(
        mix(live * H - H * 0.03, H * 0.92, t),
        open + (i & 1 ? Math.PI : 0) + R.g() * 0.9,
        H * mix(0.11, 0.05, t) * R.r(0.7, 1.2),
        R.r(-0.3, 0.25),
        H * 0.0065,
      );
    }
  for (let i = 0; i < (S.pruned || 0); i++) {
    const t = (i + R()) / S.pruned,
      long = t > 0.35 && R() < 0.7;
    stick(
      mix(H * 0.12, yb + H * 0.02, Math.sqrt(t)),
      open + (i & 1 ? Math.PI : 0) + R.g() * 0.9,
      H * (long ? R.r(0.09, 0.16) : R.r(0.045, 0.07)),
      R.r(-0.55, -0.1),
      H * R.r(0.006, 0.008),
      S.grey ? 2 : 1,
    );
  }
  const nDead = S.pruned
    ? 0
    : Math.round((S.stubs ?? (young ? 2 : cls === 'stand' ? 16 : rough ? 18 : 12)) * cl(baseF / 0.25, 0.3, 1.5));
  for (let i = 0; i < nDead; i++) {
    const t = Math.sqrt(R()),
      y = mix(Math.max(Math.min(yb * 0.8, H * 0.08), yb - H * 0.25), yb + span * 0.05, t),
      b = M0.fn(y);
    const len = Rmax * mix(0.15, 0.7, t) * R.r(0.4, 1.1);
    bare(
      b[0],
      y,
      b[1],
      R() * TAU,
      len,
      R.r(-0.45, 0.05),
      cl(len * 0.016, 0.01, r0 * 0.2),
      2,
      len > Rmax * 0.4 ? 1 : 0,
      0.3,
    );
  }
  if (grain && !young) {
    const nD = Math.round((rough ? 5 : coni ? 2 : larchA ? 2 : 4) * grain),
      rD = Math.max(H * 0.0022, r0 * 0.14);
    for (let i = 0; i < nD; i++) {
      const y = yb + span * R.r(-0.05, rough || !coni ? 0.2 : 0.08);
      if (y < H * 0.04) continue;
      const b = M0.fn(y),
        a = side + (i & 1 ? Math.PI : 0) + R.g() * 0.9,
        snapped = R() < 0.4;
      bare(
        b[0],
        y,
        b[1],
        a,
        env(cl((y - yb) / span, 0, 1)) * (snapped ? R.r(0.2, 0.4) : R.r(0.55, 0.9)),
        elev(0.1) - R.r(0.05, 0.35),
        rD * R.r(0.9, 1.3),
        2,
        snapped ? 0 : 1,
        0.35,
      );
    }
    if (R() < (rough ? 0.6 : 0.1) * grain && cls !== 'ruler') {
      const y = yb + span * R.r(0.15, 0.45),
        b = M0.fn(y);
      bare(b[0], y, b[1], side + Math.PI + R.g() * 0.6, Rmax * R.r(0.6, 0.9), -1.05, rD * 1.3, 2, 1, 0.15);
    }
    for (let i = 0; i < (rough ? 5 : 2); i++) {
      const y = R.r(0.05, Math.max(0.1, baseF + 0.15)) * H,
        b = M0.fn(y),
        r = taperR(y),
        a = R() * TAU;
      B.seg(b[0], y, b[1], b[0] + Math.cos(a) * r * 1.6, y + r * 0.4, b[1] + Math.sin(a) * r * 1.6, r * 0.45, 0.4, 1);
    }
  }
  const scar = holes.find((h) => h.scar);
  if (scar && (cls === 'hurt' || S.hangLimb)) {
    const y = yb + scar.u * span,
      b = M0.fn(y);
    bare(b[0], y, b[1], scar.az, Rmax * 0.9, -1.0, r0 * 0.25, 2, 2, 0.2);
  }
  limbs.sort((p, q) => p.y - q.y);
  let W = 0;
  const [bp, bq] = S.beta || Hb.beta,
    NB = 8,
    have = new Float32Array(NB),
    wantB = new Float32Array(NB);
  const binOf = (L) => cl((L.u * NB) | 0, 0, NB - 1);
  let WB = 0;
  for (let b = 0; b < NB; b++) {
    const x = cl(1 - (b + 0.5) / NB, 0.03, 0.97);
    wantB[b] = Math.pow(x, bp - 1) * Math.pow(1 - x, bq - 1);
    WB += wantB[b];
  }
  const tipW = frond ? Hb.tipW || 0 : 0;
  for (const L of limbs) {
    L.w =
      (frond ? Math.pow((L.len / H) * 10 + 0.4, 0.7) * (1 + tipW * ss(0.7, 0.95, L.u)) : (L.len / H) * 10 + 0.15) *
      L.vig *
      (1 - L.inner * 0.5);
    W += L.w;
    have[binOf(L)] += L.w;
  }
  const pull = frond ? 0 : (1 - cone) * 0.9;
  if (pull > 0 && W > 0 && live === 1) {
    let W2 = 0;
    for (const L of limbs) {
      const b = binOf(L),
        r = wantB[b] / WB / Math.max(have[b] / W, 1e-4);
      L.w *= Math.pow(cl(r, 0.3, 2), pull);
      W2 += L.w;
    }
    W = W2;
  }
  const dens = P('dens') * (S.dens ? 1 : R.r(0.85, 1.15));
  const budget = Hb.tufts * C.size * Math.pow(detail, detail > 1 ? 1.0 : 1.1) * (S.budget || 1) * Math.sqrt(dens);
  T.sk = Math.pow(H / 20, H < 7 ? 0.7 : 0.95) * 1.08 * cl(Math.sqrt(wrT / 0.3), 0.72, 1.2);
  T.fine = Math.sqrt(detail);
  T.hang = Hb.hang * (S.hang ?? 1) * (young ? (cls === 'sap' ? 0.4 : 0.75) : 1);
  T.dress = S.dress || Hb.dress;
  T.dens = dens;
  T.per = budget / Math.max(W, 1e-6);
  T.unit = (H / 20 / T.fine) * 0.8;
  const out = [];
  let rmax = H * 0.05;
  const f0 = B.n,
    shelfOf = new Map();
  limbs.forEach((L, i) => {
    B.limb = i;
    const a = B.n;
    if (S.distinct && !L.fill) {
      const key = Math.round((L.y - yb) / (H * Hb.shelf)) * 8 + Math.floor(((((L.az % TAU) + TAU) % TAU) / TAU) * 5);
      if (shelfOf.has(key)) B.limb = shelfOf.get(key);
      else shelfOf.set(key, i);
    }
    const n = L.p.length / 3 - 1,
      vis = Math.ceil(n * (L.heavy ? 0.95 : L.lead ? (coni ? 0.7 : 0.85) : coni ? 0.5 : 0.7));
    const stp = detail > 1.5 || L.heavy ? 1 : larchA ? Math.ceil(n / 2) : 2;
    if (larchA && !L.fill) {
      if (detail > 1.5 || (!L.sub && (L.main || L.shed < 1)))
        for (let j = 0; j < vis; j += stp) {
          const o = j * 3,
            e = Math.min(n, j + stp) * 3;
          B.seg(
            L.p[o],
            L.p[o + 1],
            L.p[o + 2],
            L.p[e],
            L.p[e + 1],
            L.p[e + 2],
            Math.max(0.004, L.r * (1 - (0.5 * j) / n) * (L.main || L.shed < 1 ? 1.3 : 1)),
            0.45,
            1,
          );
        }
    } else if (
      L.fill || (frond && !L.heavy && !rough && L.u > 0.25 && i % 4) ? false : !coni || L.lead || rough || L.u < 0.3
    )
      for (let j = 0; j < vis; j += stp) {
        const o = j * 3,
          e = Math.min(n, j + stp) * 3;
        B.seg(
          L.p[o],
          L.p[o + 1],
          L.p[o + 2],
          L.p[e],
          L.p[e + 1],
          L.p[e + 2],
          Math.max(0.004, L.r * (1 - (0.7 * j) / n)),
          0.45,
          1,
        );
      }
    (larchA ? dressLarch : frond ? dressFrond : dressLimb)(T, L, L.w * T.per, stream(L.seed));
    const e = n * 3;
    rmax = Math.max(rmax, Math.hypot(L.p[e], L.p[e + 2]));
    out.push({
      x: L.x,
      y: L.y,
      z: L.z,
      az: L.az,
      len: L.len,
      u: L.u,
      a,
      b: B.n,
      ex: L.p[e],
      ey: L.p[e + 1],
      ez: L.p[e + 2],
      r: L.r,
      m: L.m ? L.m.id : -1,
      lead: L.lead,
      path: L.p,
    });
  });
  B.limb = -1;
  for (const s of spires) {
    dressLeader(T, s, stream(seed + 77));
    if (frond && Hb.spireK) dressSpire(T, s, s.reach, stream(seed + 78));
  }
  const d = B.d;
  const c0 = M0.fn(yb + span * 0.4);
  const fitW = (k) => {
    {
      const NC = 32,
        cc = new Float32Array((NC + 1) * 2);
      for (let j = 0; j <= NC; j++) {
        const c = frond ? M0.fn(Math.min((j / NC) * H, M0.y1)) : c0;
        cc[j * 2] = c[0];
        cc[j * 2 + 1] = c[1];
      }
      const ci = (y) => cl(Math.round((y / H) * NC), 0, NC) * 2;
      for (let i = f0; i < B.n; i++) {
        const o = i * TS,
          c = ci(d[o + 1]);
        d[o] = cc[c] + (d[o] - cc[c]) * k;
        d[o + 2] = cc[c + 1] + (d[o + 2] - cc[c + 1]) * k;
        d[o + 3] *= k;
        d[o + 5] *= k;
      }
      for (const L of out) {
        const c = ci(L.y);
        L.ex = cc[c] + (L.ex - cc[c]) * k;
        L.ez = cc[c + 1] + (L.ez - cc[c + 1]) * k;
        L.len *= k;
        for (let j = 0; j < L.path.length; j += 3) {
          L.path[j] = cc[c] + (L.path[j] - cc[c]) * k;
          L.path[j + 2] = cc[c + 1] + (L.path[j + 2] - cc[c + 1]) * k;
        }
      }
      rmax *= k;
    }
  };
  const olT = frond
    ? (S.ol ??
      (Hb.ol
        ? Hb.ol *
          (wrT / Hb.wr) *
          Math.pow(crT / (coni ? 0.93 : 0.82), 0.5) *
          (top === 'broken' || top === 'dead' ? 0.5 + 0.5 * live : 1)
        : 0))
    : 0;
  if (!wind && !S.nofit && !olT) {
    const w0 = widthOf(d, B.n, H, f0);
    if (w0 > 0) fitW(cl(wrT / w0, 0.6, 1.5));
  }
  if (S.base == null && !S.nofit) {
    const y0 = footOf(d, f0, B.n),
      yt = (1 - crT) * H,
      ym = Math.max(y0, yt) + (H - Math.max(y0, yt)) * 0.4;
    if (y0 > -1e8 && ym - y0 > H * 0.1) {
      const k = cl((ym - yt) / (ym - y0), frond ? 0.85 : 0.7, 1.4);
      T.base = (ym - (ym - y0) * k) / H;
      const fl = H * 0.06,
        fy = (y) => {
          if (y >= ym) return y;
          const v = ym - (ym - y) * k;
          return v > fl ? v : fl * Math.exp((v - fl) / fl);
        };
      for (let i = f0; i < B.n; i++) {
        const o = i * TS;
        if (d[o + 1] < ym) {
          d[o + 1] = fy(d[o + 1]);
          d[o + 4] *= k;
        }
      }
      for (const L of out) {
        L.y = fy(L.y);
        L.ey = fy(L.ey);
        for (let j = 1; j < L.path.length; j += 3) L.path[j] = fy(L.path[j]);
      }
    }
  }
  if (olT && !wind && !S.nofit) {
    const o0 = outlineOf(d, B.n, H, f0, (y) => M0.fn(Math.min(y, M0.y1)));
    if (o0 > 0) fitW(cl(olT / o0, 0.6, 1.6));
  }
  if (frond) {
    const Pj = project(d, B.n, H, 1, f0, 96, 2, Math.max(1, Math.round((B.n - f0) / 8000)));
    const want =
      Hb.sil *
      Math.pow(wrT / Hb.wr, 0.85) *
      Math.pow(crT / 0.88, 0.9) *
      Math.pow(dens, 0.6) *
      (S.cover || 1) *
      (top === 'broken' || top === 'dead' ? 0.6 + 0.4 * live : 1) *
      (wind ? 0.8 : 1);
    const A0 = calibrate(d, f0, B.n, 1),
      cap = (Hb.lai * wrT * crT * H * H) / Math.max(A0, 1e-6);
    const fix = cap * Hb.fill * dens;
    let lo = fix * 0.5,
      hi = fix * 2;
    for (let it = 0; it < 8; it++) {
      const m = Math.sqrt(lo * hi);
      if (silOf(Pj, m) < want) lo = m;
      else hi = m;
    }
    let amt = Math.sqrt(Math.sqrt(lo * hi) * fix);
    const g = cl(Math.pow(amt, 0.3), 0.8, 1.4);
    for (let i = f0; i < B.n; i++) {
      const o = i * TS;
      if (!d[o + 8]) {
        d[o + 3] *= g;
        d[o + 4] *= g;
        d[o + 5] *= g;
      }
    }
    amt = (A0 * amt) / calibrate(d, f0, B.n, 1);
    T.area = calibrate(d, f0, B.n, amt);
  } else {
    const Pj = project(d, B.n, H, opacity(sp), f0, 128, 2, B.n - f0 > 24000 ? 2 : 1);
    let lo = 0.1,
      hi = 8;
    for (let it = 0; it < 10; it++) {
      const m = Math.sqrt(lo * hi);
      if (coverOf(Pj, m) < Hb.cover) lo = m;
      else hi = m;
    }
    const A0 = calibrate(d, f0, B.n, 1),
      cap = (Hb.lai * wrT * (1 - baseF) * H * H) / Math.max(A0, 1e-6);
    const fit = cl(Math.sqrt(lo * hi), cap * 0.3, cap);
    let amt = Math.sqrt(fit * cap * Hb.fill) * dens * (S.cover || 1);
    if (detail > 1.2 && amt > 1 && T.dress !== 'clump') {
      const g = Math.min(1.6, Math.pow(amt, 0.4));
      for (let i = f0; i < B.n; i++) {
        const o = i * TS;
        if (!d[o + 8]) {
          d[o + 3] *= g;
          d[o + 4] *= g;
          d[o + 5] *= g;
        }
      }
      amt = (A0 * amt) / calibrate(d, f0, B.n, 1);
    }
    T.area = calibrate(d, f0, B.n, amt);
  }
  T.frond = frond;
  if (larchA) {
    const lo = young ? 0 : Math.min(1, S.loose ?? 0.6);
    T.arch = 'larch';
    T.spray = {
      core: young ? 0.14 : 0.1 - 0.06 * lo,
      own: 0.8,
      even: 0.4 - 0.2 * lo,
      open: 0.4 + 0.15 * lo,
      ...(S.spray || {}),
    };
  } else if (frond) T.spray = { core: S.showTrunk ? 0.1 : 0.2, ...(S.spray || {}) };
  shadeTone(T, f0, out);
  const ms = boughs.map((m) => ({ x: 0, y: 0, z: 0, n: 0, az: m.az, w: m.w, y0: 1e9, y1: -1e9, heavy: !!m.heavy }));
  for (const L of out) {
    if (L.m < 0) continue;
    const m = ms[L.m];
    for (let i = L.a; i < L.b; i += 3) {
      const o = i * TS;
      if (d[o + 8]) continue;
      m.x += d[o];
      m.y += d[o + 1];
      m.z += d[o + 2];
      m.n++;
      if (d[o + 1] < m.y0) m.y0 = d[o + 1];
      if (d[o + 1] > m.y1) m.y1 = d[o + 1];
    }
  }
  for (const m of ms) {
    if (m.n) {
      m.x /= m.n;
      m.y /= m.n;
      m.z /= m.n;
    } else m.y0 = m.y1 = 0;
    m.r = 0;
  }
  for (const L of out) {
    if (L.m < 0) continue;
    const m = ms[L.m];
    for (let i = L.a; i < L.b; i += 3) {
      const o = i * TS;
      if (d[o + 8]) continue;
      m.r += (d[o] - m.x) ** 2 + (d[o + 2] - m.z) ** 2;
    }
  }
  for (const m of ms) {
    m.r = m.n ? Math.sqrt(m.r / m.n) * 1.6 : 0;
    m.h = m.y1 - m.y0;
    m.n *= 3;
  }
  T.rmax = rmax;
  return finish(T, out, mergeMasses(ms, out, S.masses ?? (frond ? 16 : 40)), stems);
}

function footOf(d, f0, n) {
  const ys = new Float32Array(Math.ceil((n - f0) / 7) + 1);
  let m = 0;
  for (let i = f0; i < n; i += 7) if (!d[i * TS + 8]) ys[m++] = d[i * TS + 1];
  return m < 20 ? -1e9 : nth(ys, m, (m * 0.01) | 0);
}

function calibrate(d, f0, n, s) {
  let p = 0,
    q = 0;
  for (let i = f0; i < n; i++) {
    const o = i * TS;
    if (d[o + 8]) continue;
    const l = 2 * Math.sqrt(d[o + 3] ** 2 + d[o + 4] ** 2 + d[o + 5] ** 2),
      r = d[o + 6];
    p += 2 * l * r;
    q += 3.2 * r * r;
  }
  if (q <= 0) return 0;
  const want = (p + q) * s,
    k = cl((-p + Math.sqrt(p * p + 4 * q * want)) / (2 * q), 0.15, 4);
  for (let i = f0; i < n; i++) {
    const o = i * TS;
    if (!d[o + 8]) d[o + 6] *= k;
  }
  return p * k + q * k * k;
}

function mergeMasses(ms, out, max) {
  const ord = ms
    .map((m, i) => i)
    .filter((i) => ms[i].n > 0)
    .sort((i, j) => ms[j].n - ms[i].n);
  const keep = ord.slice(0, max).sort((i, j) => ms[i].y - ms[j].y),
    map = new Int32Array(ms.length).fill(-1);
  keep.forEach((i, k) => (map[i] = k));
  for (const i of ord.slice(max)) {
    let bd = 1e18;
    keep.forEach((j, k) => {
      const q = (ms[i].x - ms[j].x) ** 2 + 2 * (ms[i].y - ms[j].y) ** 2 + (ms[i].z - ms[j].z) ** 2;
      if (q < bd) {
        bd = q;
        map[i] = k;
      }
    });
  }
  for (const L of out) if (L.m >= 0) L.m = map[L.m];
  return keep.map((i) => ms[i]);
}

function shadeTone(T, f0, out) {
  const { B, H, Hb, S } = T,
    d = B.d,
    n = B.n;
  const cs = H / 40,
    G = 32,
    GY = 44,
    occ = new Float32Array(G * G * GY);
  const ci = (v) => cl(Math.floor(v / cs + G / 2), 0, G - 1),
    cj = (v) => cl(Math.floor(v / cs), 0, GY - 1);
  for (let i = f0; i < n; i++) {
    const o = i * TS;
    if (!d[o + 8]) occ[(cj(d[o + 1]) * G + ci(d[o + 2])) * G + ci(d[o])] += 1;
  }
  const inv = 1 / Math.max(1e-6, (n - f0) / 2500);
  const sm = (a, b, c) => (b < 0 || b >= GY ? 0 : occ[(b * G + c) * G + a] * inv);
  const NR = 6,
    raw = new Float32Array(n - f0),
    ring = H * 0.03;
  let nm = 0;
  for (const L of out) if (L.m >= nm) nm = L.m + 1;
  const acc = new Float32Array(Math.max(1, nm) * NR * 3),
    reach = new Float32Array(Math.max(1, nm));
  const key = (m, o) => (m * NR + Math.min(NR - 1, (Math.sqrt(d[o] * d[o] + d[o + 2] * d[o + 2]) / ring) | 0)) * 3;
  for (const L of out) {
    if (L.m < 0) continue;
    for (let i = L.a; i < L.b; i++) {
      const o = i * TS;
      if (d[o + 8]) continue;
      const q = key(L.m, o),
        y = d[o + 1];
      acc[q] += y;
      acc[q + 1] += y * y;
      acc[q + 2]++;
      const r = Math.sqrt(d[o] * d[o] + d[o + 2] * d[o + 2]);
      if (r > reach[L.m]) reach[L.m] = r;
    }
  }
  const crisp = S.crisp ?? Hb.crisp ?? 1;
  for (const L of out) {
    for (let i = L.a; i < L.b; i++) {
      const o = i * TS;
      if (d[o + 8]) continue;
      let v = (d[o + 7] - 0.5) * 3;
      if (L.m >= 0) {
        const q = key(L.m, o),
          mu = acc[q] / acc[q + 2],
          sd = Math.sqrt(Math.max(0, acc[q + 1] / acc[q + 2] - mu * mu)) + H * 0.006;
        const rr = Math.sqrt(d[o] * d[o] + d[o + 2] * d[o + 2]) / Math.max(reach[L.m], 1e-3);
        v = T.frond
          ? v * 1.3 + crisp * (0.25 * cl((d[o + 1] - mu) / sd, -1.6, 1.6) + 0.5 * (rr - 0.6))
          : v * 0.6 + crisp * (0.32 * cl((d[o + 1] - mu) / sd, -1.6, 1.6) + 0.7 * (rr - 0.6));
      } else v -= 0.25 * crisp;
      raw[i - f0] = v;
    }
  }
  const last = out.length ? out[out.length - 1].b : f0;
  for (let i = last; i < n; i++) raw[i - f0] = (d[i * TS + 7] - 0.5) * 3;
  let s1 = 0,
    s2 = 0,
    cnt = 0;
  for (let i = f0; i < n; i++) {
    const o = i * TS;
    if (d[o + 8]) continue;
    const fy = d[o + 1] / cs - 0.5,
      a = ci(d[o]),
      c = ci(d[o + 2]),
      b = cl(Math.floor(fy), 0, GY - 1),
      t = cl(fy - b, 0, 1);
    const up = mix(sm(a, b + 1, c) + 0.6 * sm(a, b + 2, c), sm(a, b + 2, c) + 0.6 * sm(a, b + 3, c), t);
    const v = raw[i - f0] + 0.35 * (Math.exp(-up * 0.8) - 0.5);
    raw[i - f0] = v;
    s1 += v;
    s2 += v * v;
    cnt++;
  }
  if (!cnt) return;
  const mu = s1 / cnt,
    sd = Math.sqrt(Math.max(1e-6, s2 / cnt - mu * mu)),
    M = S.toneM ?? Hb.toneM,
    D = (S.toneS ?? Hb.toneS) / sd;
  for (let i = f0; i < n; i++) {
    const o = i * TS;
    if (!d[o + 8]) d[o + 7] = cl(M + (raw[i - f0] - mu) * D, 0.02, 0.98);
  }
}

function finish(T, limbs, masses, stems) {
  const { B, H, S } = T,
    d = B.d.subarray(0, B.n * TS);
  let rmax = T.rmax || 0;
  if (!rmax) for (let i = 0; i < B.n; i++) rmax = Math.max(rmax, Math.hypot(d[i * TS], d[i * TS + 2]));
  let base = T.yb / H;
  if (limbs.length) base = cl(T.base ?? limbs[Math.floor(limbs.length * 0.03)].y / H, 0, 0.9);
  return {
    d,
    n: B.n,
    H,
    base,
    rmax,
    sp: S.sp,
    limbs,
    masses,
    cls: T.cls,
    open: T.open,
    detail: T.detail,
    area: T.area || 0,
    trunk: stems.map((s) => s.p),
    top: Math.max(...stems.map((s) => s.top)),
    ...(T.arch ? { arch: T.arch } : {}),
    ...(S.airy ? { airy: S.airy } : {}),
    ...(T.spray ? { spray: T.spray } : {}),
    ...(S.char ? { char: S.char } : {}),
  };
}
