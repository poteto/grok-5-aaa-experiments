//
import {
  MAT,
  SHAPE,
  add,
  sub,
  mul,
  mad,
  nrm,
  mix,
  clamp,
  lerp,
  len,
  UP,
  up,
  flat,
  side,
  turn,
} from './chasm-wild-kit.js';

const trackU = (S, s) => {
  const d = S.L.trackTangent(s);
  return flat([d[0], 0, d[2]]);
};

//
function seat(K, { s0, s1, l0, l1, hu, hv, ds = 4, dl = 3, merit, taken = [], gap = 12, face, hard, sides = [1] }) {
  const S = K.S;
  let best = null;
  for (const sd of sides)
    for (let s = s0; s <= s1; s += ds)
      for (let l = l0; l <= l1; l += dl) {
        const p = S.at(s, sd * l),
          g = S.H(p[0], p[2]);
        if (S.water(p[0], p[2]) != null || S.shore(p[0], p[2]) < 8 || S.ravineD(p[0], p[2]) < 4) continue;
        if (sd > 0 && s + hu > S.clear.s0 && s - hu < S.clear.s1) continue;
        if (l - hv < Math.max(4, S.bridgeHalf(s, g) + (hard ? 0.5 : 2))) continue;
        if (
          taken.some((t) => t && Math.hypot(t.p[0] - p[0], t.p[2] - p[2]) < gap + (t.r || 0)) ||
          S.kept(p[0], p[2], hard ? 3 : Math.max(hu, hv) * 0.8, hard)
        )
          continue;
        if ((K.ctx.works?.footprintAt?.(p[0], p[2]) || 0) > 0.1) continue;
        //
        if (
          S.cams.some((c) => {
            if (c.wide || c.t < 19) return false;
            const v = c.proj(p[0], g + 6, p[2]);
            return v && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.2;
          })
        )
          continue;
        const U = face ? face(s, p) : trackU(S, s),
          F = K.frame(p, U, g),
          r = F.range(hu, hv);
        const sc = merit({ s, l: sd * l, sd, p, g, rel: g - p[1], d: r.hi - r.lo, r, F });
        if (sc != null && (!best || sc > best.sc)) best = { sc, s, l: sd * l, p, g, U, r, rail: p[1] };
      }
  return best;
}

//
//
const HOME = { tank: [10, -11] };

export function planCamp(K) {
  const S = K.S,
    C = S.C,
    W = K.ctx.works || {},
    mouth = (W.portals || []).find((q) => q.kind === 'tunnel' && q.dir > 0)?.mouth ?? C.s1 + 34;
  const fin = S.finale.length ? S.finale : S.look;
  const vis = (p, g, h = 5) => S.seen(p[0], g + h, p[2], fin);
  const away = (q, k) => Math.hypot(q.s - (C.s1 + HOME[k][0]), q.l - HOME[k][1]);
  const gate = S.at(mouth, 0, 4);
  const offGate = (p, y, r) => {
    let m = 1e9;
    for (const c of fin) {
      const a = c.proj(p[0], y, p[2]),
        b = c.proj(gate[0], gate[1], gate[2]);
      if (a && b) m = Math.min(m, Math.abs(a.x - b.x) * c.tw * a.w - r - 5);
    }
    return m;
  };
  const poles = (W.poles || []).filter((q) => q.base).map((q) => q.base);
  const busy = (p, r) => {
    for (const b of poles) if (Math.hypot(b[0] - p[0], b[2] - p[2]) < r + 0.8) return true;
    if (W.footprintAt)
      for (let i = 0; i < 8; i++)
        if (W.footprintAt(p[0] + Math.cos(i * 0.785) * r, p[2] + Math.sin(i * 0.785) * r) > 0.1) return true;
    return false;
  };
  //
  //
  const shows = (p, y) => {
    let v = 0;
    for (const c of fin) for (const h of [3, 8, 12]) if (!S.hidden(c.p, p[0], y + h, p[2], 0)) v += c.w;
    return v;
  };
  const tankIn = (s0, s1, l0, l1, lim, sides) =>
    seat(K, {
      s0,
      s1,
      l0,
      l1,
      ds: 1.5,
      dl: 1,
      hu: 3.4,
      hv: 3.4,
      sides,
      merit: (q) => {
        if (q.d > lim || q.rel + q.r.lo < -lim - 3 || q.rel + q.r.hi > 2.5 || busy(q.p, 3.8)) return null;
        if (q.sd > 0 && S.faceCover(q.p[0], q.p[2], q.g, q.p[1] + 15, 4.5) > 0.05) return null;
        const gap = offGate(q.p, q.p[1] + 9, 4.5);
        return (
          -q.d * 0.6 -
          Math.abs(q.rel + 0.7) * 0.5 -
          away(q, 'tank') * 0.3 -
          Math.max(0, 8 - gap) * 0.8 +
          Math.min(gap, 12) * 0.3 +
          vis(q.p, q.p[1], 10) * 1.5 +
          shows(q.p, q.p[1])
        );
      },
    });
  const tank =
    tankIn(C.s1 + 6, Math.max(C.s1 + 10, mouth - 14), 8.5, 13, 4.5, [-1, 1]) ||
    tankIn(C.s1 + 4, mouth - 8, 8, 16, 6, [-1, 1]) ||
    tankIn(C.s1 + 2, mouth - 6, 8, 22, 10, [-1, 1]);
  if (tank) tank.r = 5;
  return { tank };
}

const W_ = (K, a, b, w, d, hint, o) => K.W.beam(a, b, w, d, hint, K.o(o));

//
//
export function buildTank(K, q) {
  const S = K.S,
    R = K.seed('tank', q.s);
  K.era = 'worn';
  const F = K.frame(q.p, q.U, q.p[1], q.l < 0 ? mul(side(q.U), -1) : undefined),
    { P, U, V } = F; //
  const rad = 3.6,
    y0 = 5.8,
    th = 4.9,
    o = { era: 'worn', tone: 0.7, soot: 0.3, patina: 0.6 };
  const ring = (a, r, y) => P(Math.cos(a) * r, Math.sin(a) * r, y);
  const gnd = (p) => K.H(p[0], p[2]) - F.y0;
  //
  const xs = [-2.7, -0.95, 0.95, 2.7],
    zs = [-2.3, 0, 2.3],
    capY = y0 - 0.75;
  const postAt = (u, v) => (Math.hypot(u, v) > 3.6 ? [u * 0.85, v * 0.9] : [u, v]);
  for (const v of zs) {
    const row = xs.map((u) => postAt(u, v));
    for (const [u, w] of row) {
      const g = gnd(P(u, w)),
        top = Math.max(g + 0.5, Math.min(-0.1, g + 1.2));
      K.block(P(u, w, (top + g - 1) / 2), U, 0.85, top - g + 1, 0.85, { tone: R.r(0.7, 0.95), gnd: F.y0 + g });
      K.T(P(u, w, top), P(u, w, capY), 0.32, 0.32, U, { ...o, wet: 0.5, gnd: F.y0 + top });
    }
    K.T(P(row[0][0] - 0.3, row[0][1], capY + 0.15), P(row[3][0] + 0.3, row[3][1], capY + 0.15), 0.34, 0.32, UP, o);
    const gy = Math.max(gnd(P(0, v)) + 0.9, 0.2);
    K.T(P(row[0][0], row[0][1], gy), P(row[3][0], row[3][1], capY - 0.1), 0.24, 0.1, UP, o);
    K.T(P(row[3][0], row[3][1], gy), P(row[0][0], row[0][1], capY - 0.1), 0.24, 0.1, UP, o);
    K.T(P(row[0][0], row[0][1], (gy + capY) / 2), P(row[3][0], row[3][1], (gy + capY) / 2), 0.22, 0.12, UP, o);
  }
  for (const i of [0, 1, 2, 3]) {
    const [u, w] = postAt(xs[i], zs[0]),
      gy = Math.max(gnd(P(u, 0)) + 0.9, 0.2);
    K.T(P(u, w, gy), P(u, -w, capY - 0.1), 0.24, 0.1, UP, o);
    K.T(P(u, -w, gy), P(u, w, capY - 0.1), 0.24, 0.1, UP, o);
    K.T(P(u, w, (gy + capY) / 2), P(u, -w, (gy + capY) / 2), 0.22, 0.12, UP, o);
  }
  //
  {
    const g = gnd(P(0, 0)) - 0.5;
    K.T(P(0, 0, g), P(0, 0, y0), 1.5, 1.5, U, {
      era: 'old',
      tone: 0.6,
      wet: 0.8,
      gnd: F.y0 + g + 0.5,
      warp: 0,
      soot: 0.4,
    });
  }
  //
  for (let i = -5; i <= 5; i++) {
    const u = i * 0.7,
      h = Math.sqrt(Math.max(1, (rad + 0.25) ** 2 - u * u));
    K.T(P(u, -h, y0 - 0.25), P(u, h, y0 - 0.25), 0.36, 0.16, UP, { era: 'old', tone: 0.8, warp: 0 });
  }
  K.part(SHAPE.ROD, MAT.WOOD, P(0, 0, y0 - 0.1), UP, U, 0.15, rad + 0.1, rad + 0.1, {
    taper: 0,
    patina: 0.6,
    young: 0,
    age: 1,
  });
  //
  const NS = 56,
    sw = (6.2832 * rad) / NS;
  K.part(SHAPE.ROD, MAT.WOOD, P(0, 0, y0), UP, U, th, rad - 0.06, rad - 0.06, {
    taper: 0.03,
    patina: 0.2,
    young: 0,
    age: 1,
    wet: 0.8,
  });
  let leak = 0.4;
  for (let i = 0; i < NS; i++) {
    const a = (i / NS) * 6.2832,
      rd = nrm(sub(ring(a, 1, 0), P(0, 0, 0)));
    const toTrack = Math.max(0, -Math.sin(a)) ** 2,
      sunny = Math.max(0, rd[0] * S.sun[0] + rd[2] * S.sun[1]);
    leak = clamp(leak * 0.75 + R.r(-0.15, 0.4));
    K.T(ring(a, rad, y0 - 0.05), ring(a, rad * 0.97, y0 + th), 0.12, sw + 0.01, rd, {
      era: 'warm',
      patina: 0.3 + 0.2 * sunny + R() * 0.1,
      shade: (1.15 + 0.25 * sunny) * (1 - 0.15 * toTrack) * R.r(0.93, 1.07),
      young: 0,
      creo: 0,
      soot: 0.3 + 0.3 * toTrack,
      wet: 1,
      splash: 1,
      gnd: F.y0 + y0 + 0.6 + 1.6 * leak + 1.8 * toTrack,
      rot: 0.3,
      warp: 0,
      shadow: false,
    });
  }
  //
  for (let k = 0, y = 0.25; y < th - 0.2; k++, y += 0.26 + k * 0.06) {
    const r = (rad * (1 - (0.03 * y) / th) + 0.08) / Math.cos(Math.PI / 24);
    for (let i = 0; i < 24; i++)
      K.paint(ring((i / 24) * 6.2832, r, y0 + y), ring(((i + 1) / 24) * 6.2832, r, y0 + y), 0.085, 0.05, 3, UP, {
        shadow: false,
        still: 1,
      });
  }
  //
  const ry = y0 + th,
    rr = rad + 0.4,
    rise = 1.9,
    apex = P(0, 0, ry + rise),
    NR = 8;
  K.part(SHAPE.ROD, MAT.WOOD, P(0, 0, ry - 0.12), UP, U, rise + 0.05, rr - 0.4, rr - 0.4, {
    taper: 1,
    patina: 0.3,
    young: 0,
    age: 1,
    soot: 0.8,
  });
  for (let i = 0; i < NR; i++) {
    const a0 = (i / NR) * 6.2832,
      a1 = ((i + 1) / NR) * 6.2832,
      am = (a0 + a1) / 2,
      rd = nrm(sub(ring(am, 1, 0), P(0, 0, 0))),
      n = nrm(add(mul(rd, rise / (rr * Math.cos(Math.PI / NR))), UP));
    for (const [t0, t1] of [
      [0, 0.45],
      [0.45, 0.8],
    ]) {
      const tm = (t0 + t1) / 2,
        at = (a) => mad(mix(ring(a, rr, ry - 0.15), apex, tm), n, 0.05),
        L = len(sub(ring(am, rr * Math.cos(Math.PI / NR), ry - 0.15), apex)) * (t1 - t0);
      const nrmOf = (a) => {
        const q = nrm(sub(ring(a, 1, 0), P(0, 0, 0)));
        return [-q[2], 0, q[0]];
      };
      W_(K, at(a0), at(a1), 0.08, L + 0.02, n, { mat: MAT.CLAD, roof: 1, gnd: F.y0, cut0: nrmOf(a0), cut1: nrmOf(a1) });
    }
  }
  K.part(SHAPE.ROD, MAT.WOOD, up(apex, -0.5), UP, U, 0.6, rr * 0.27, rr * 0.27, {
    taper: 1,
    patina: 0.3,
    young: 0,
    age: 1,
    soot: 0.8,
  });
  K.part(SHAPE.ROD, MAT.WOOD, up(apex, -0.2), UP, U, 0.8, 0.16, 0.16, { taper: 0.6, patina: 0.5, young: 0, age: 1 });
  //
  const reach = Math.abs(q.l) - 1.2;
  const spout = (v, len) => {
    const sp = P(0, v, y0 + 0.5),
      tip = P(0, v - len * 0.8, y0 + 0.5 + len * 0.6);
    K.iron(sp, tip, 0.2, { taper: 0.25 });
    const mast = P(0, v - 0.6, ry + 0.6);
    K.T(P(0, v + 0.2, ry - 0.1), mast, 0.16, 0.16, U, o);
    K.wire(tip, mast, 0.03, 0.05);
    K.block(P(0.4, v - 0.3, y0 + 2.6), U, 0.3, 0.5, 0.3, { tone: 0.4 });
  };
  if (reach - rad <= 5.2) spout(-rad, clamp(reach - rad, 2.5, 5));
  else {
    const v = -(reach - 2.8),
      g = gnd(P(0, v));
    K.iron(P(0, 0, gnd(P(0, 0)) + 0.3), P(0, v, g + 0.3), 0.18);
    K.iron(P(0, v, g - 0.5), P(0, v, y0 + 0.6), 0.2);
    K.iron(P(0, v, y0 + 0.5), P(0, v - 2.6, y0 + 1.6), 0.18, { taper: 0.25 });
    K.iron(P(0, v, y0 + 0.5), P(0, v + 1.0, y0 + 0.2), 0.12);
    K.block(P(0, v + 1.1, y0 + 0.2), U, 0.5, 0.5, 0.5, { tone: 0.4 });
    K.block(P(0, v, g), U, 1.0, 0.8, 1.0, { tone: 0.8 });
  }
  //
  for (const e of [-0.25, 0.25])
    K.T(P(e + 1.6, -rad + 0.25, gnd(P(1.6, -rad))), P(e + 1.6, -rad + 0.3, ry + 0.4), 0.08, 0.08, U, o);
  K.T(P(-1.4, -rad + 0.2, y0 + 0.6), P(-1.4, -rad + 0.3, ry - 0.3), 0.06, 0.3, nrm(sub(P(-1.4, -rad + 0.3), P(0, 0))), {
    era: 'grey',
    tone: 1.0,
    warp: 0,
    shadow: false,
  });
  //
  K.apron(F, 0, -1, 3.2, 4, 3, { kind: 0.5, foul: 0.8, lift: 0.1, bank: 0.2, ok: (p) => S.track(p[0], p[2]).d > 3.2 });
  for (let i = 0; i < 18; i++) {
    const a = R() * 6.283,
      d = R.r(2.5, 5.2),
      r = R.r(0.15, 0.45);
    const p = F.G(Math.cos(a) * d, Math.sin(a) * d, 0);
    if (Math.sin(a) * d > -4) K.rock(p, r, { tone: R.r(0.5, 0.8) });
  }
  K.claim(F, 0, 0, rad + 0.6, rad + 0.6);
  S.reserve(F.o[0], F.o[2], 6, apex[1], 10);
  S.glade(F.o[0], F.o[2], 6.5, F.y0 + 3, 5, 80);
  (S.works.skirts ||= []).push([F.o[0], F.o[2], 5.5, 0.8]);
  return { F, top: apex, base: P(0, 0, gnd(P(0, 0))) };
}
