import { coat, tint, shade, blendCoat, PALETTE as C, REGION, noise, ss } from './coat.js';
import { lerp, mix3, clamp, keyed } from '../../engine/math.js';

const scaled = (c, r, t = r) => ({ root: c.root.map((v) => v * r), tip: c.tip.map((v) => v * t) });
const mixC = (a, b, t) => ({ root: mix3(a.root, b.root, t), tip: mix3(a.tip, b.tip, t) });

const cool = (c, g) => {
  const f = (a) => a.map((v, i) => v * g[i]);
  return { root: f(c.root), tip: f(c.tip) };
};
const SOOT = cool(scaled(C.dark, 0.34, 0.34), [0.95, 0.9, 1.3]);
const UMBER = cool(scaled(mixC(C.dark, C.brown, 0.6), 0.38, 0.38), [0.95, 0.9, 1.15]);

const CHESTNUT = scaled(mixC(C.brown, C.deep, 0.3), 0.42, 0.36);

const BRINDLE = scaled(mixC(C.brown, C.deep, 0.45), 0.45, 0.36);
const CREAM = mixC(C.cream || C.white, C.buff, 0.4);

const gmix = (a, b, t) => a.map((v, i) => v * Math.pow(Math.max(b[i], 1e-4) / Math.max(v, 1e-4), t));
const darken = (s, c, t) => {
  if (t <= 0) return s;
  s.root = gmix(s.root, c.root, t);
  s.tip = gmix(s.tip, c.tip, t);
  return s;
};

const FORE_LEN = [
  [-0.2, 0.0384],
  [0.2, 0.0324],
  [0.4, 0.0192],
  [0.55, 0.0148],
  [0.7, 0.0132],
  [0.85, 0.0125],
  [1.0, 0.0145],
  [1.2, 0.014],
  [1.4, 0.013],
  [1.7, 0.012],
  [2.0, 0.011],
  [2.5, 0.01],
  [3, 0.0092],
];
const HIND_LEN = [
  [0.0, 0.0408],
  [0.35, 0.037],
  [0.6, 0.03],
  [0.8, 0.023],
  [1.0, 0.019],
  [1.2, 0.0165],
  [1.4, 0.0165],
  [1.6, 0.0145],
  [1.8, 0.0125],
  [2.05, 0.0115],
  [2.6, 0.0105],
  [3, 0.0098],
];

export function makeLegCoat({ foreChain, hindChain, pawF, pawH, k }) {
  const streakAt = (x, y, z) => noise.fbm3(x * 70 + 7.7, y * 16, z * 70, 2);
  const broadAt = (x, y, z) => noise.fbm3(x * 22 + 3.1, y * 22, z * 22, 2);
  const pawTone = (x, y, z) => mixC(SOOT, UMBER, clamp(0.25 + 0.8 * streakAt(x, y, z) + 0.4 * broadAt(x, y, z), 0, 1));
  function paint(p, n, isFore, base) {
    const [x, y, z] = p;
    const c = (isFore ? foreChain : hindChain)(x, y, z);
    const s = isFore ? c.s - 1 : c.s;
    const front = c.u,
      out = c.w;
    const paw = isFore ? pawF : pawH;
    const ph = (y - paw.sole) / paw.H,
      pa = (x - paw.ball[0]) / paw.L;
    const onPaw = ss(2.4, 1.2, ph);
    const broad = broadAt(x, y, z),
      streak = streakAt(x, y, z);
    let L = keyed(isFore ? FORE_LEN : HIND_LEN, s);
    const ang = Math.atan2(out, front),
      ox = isFore ? 11 : 31;
    const lick = noise.fbm3(Math.cos(ang) * 1.6 + ox, s * 2.2, Math.sin(ang) * 1.6, 2);
    const fleck = noise.fbm3(Math.cos(ang) * 2.6 + ox + 5, s * 5, Math.sin(ang) * 2.6, 2);
    const breech = isFore ? 0 : ss(0.0, -0.8, front) * ss(1.5, 1.15, s);
    if (isFore) L += 0.0055 * ss(0.1, -0.8, front) * ss(0.6, 1.0, s) * ss(2.6, 1.3, s) * (1 + 0.5 * lick);
    else
      L = Math.max(
        L + 0.003 * ss(0.0, -0.8, front) * ss(2.4, 1.2, s),
        lerp(L, lerp(0.058, 0.036, ss(0.2, 1.2, s)), breech),
      );
    const flank = isFore ? 0 : ss(-0.2, 0.7, front) * ss(1.45, 0.9, s);
    const under = ss(-0.3, -0.8, n[1]);
    L = lerp(L * (1 + 0.08 * broad * ss(1.6, 0.8, s)), lerp(isFore ? 0.009 : 0.0094, 0.007, under), onPaw) * k;
    const low = ss(0.8, 1.8, s);
    let comb = [c.t[0] - lerp(0.5, 0.12, low) - 0.25 * fleck * low, c.t[1], 0.08 * out + 0.3 * lick * low];
    const bc = base ? [base.comb[0], base.comb[1], Math.abs(base.comb[2])] : [-1, -0.7, 0.15];
    const turn = isFore ? ss(1.1, 0.2, s) : Math.max(flank, ss(1.6, 0.5, s));
    comb = mix3(comb, bc, turn);
    comb[2] += 1.2 * flank * ss(0.2, 0.9, n[0]) * (out < -0.3 ? -0.5 : 1);
    comb = mix3(comb, [1, -0.6, ((z - paw.ball[2]) / paw.W) * 0.15], ss(2.6, 1.0, ph) * ss(-0.6, 0.3, pa + 0.3));
    const smp = coat(C.russet, {
      len: L,
      density: lerp(1.15, 1.4, low),
      clump: lerp(0.5, 0.4, low),
      stiff: lerp(0.65, 0.75, low),
      comb,
      region: REGION.leg,
    });
    if (isFore) {
      tint(smp, C.buff, 0.25 * ss(0.5, 1.2, s));
      tint(smp, CREAM, 0.7 * ss(-0.2, -0.9, out + 0.15 * broad - 0.25 * ss(0.3, -0.8, front)) * ss(2.0, 1.2, s));
    } else {
      tint(smp, C.grizzle, 0.35 * ss(0.9, 0.2, s));
      tint(smp, C.buff, 0.4 * ss(0.2, 0.9, front) * ss(1.8, 1.2, s));
      tint(smp, CREAM, 0.7 * ss(-0.35, -0.9, out + 0.1 * broad) * ss(1.8, 1.2, s));
    }
    shade(smp, 1 + 0.12 * broad);
    const root = Math.max(ss(0.8, 0.2, s), ss(0.04 * k, 0.07 * k, c.d) * ss(1.3, 1.0, s) * ss(0.2, 0.7, front));
    let res = smp;
    if (base && root > 0) {
      const pale = ss(0.2, 0.45, base.tip[2]) * ss(-0.4, 0.4, out);
      const amt = root * 0.85 * (1 - 0.8 * pale);
      res = blendCoat(smp, { ...base, comb: bc, region: REGION.leg }, amt);
      res.comb = comb;
      res.len = lerp(L, Math.max(L, Math.min(base.len, 0.05 * k) * 0.85), isFore ? ss(0.55, 0.1, s) : ss(0.85, 0.2, s));
    }
    if (s < (isFore ? 0.3 : 0.45) || breech > 0.6) res.region = REGION.body;
    const tongue = 0.1 * Math.sin(3 * ang + ox) + 0.06 * Math.sin(5 * ang + 1.7 * ox);
    const edge = 0.12 * broad + 0.35 * lick + 0.12 * streak + tongue;
    let top, up, down;
    if (isFore) {
      top = lerp(1.78, 1.3, ss(-0.9, 0.5, front)) + 0.15 * ss(0, -1, out);
      up = 0.32;
      down = 0.18;
    } else {
      top = lerp(2.26, 1.92, ss(-0.9, 0.6, front)) + 0.1 * ss(0, -1, out);
      up = 0.28;
      down = 0.17;
    }
    const e = s - top + edge * (isFore ? 1 : 0.8);
    tint(res, C.deep, 0.5 * ss(-up * 1.8, 0.0, e));
    tint(res, C.brown, 0.55 * ss(-up * 1.4, 0.05, e));
    const m = Math.max(ss(-up, down, e), onPaw);
    if (m > 0) {
      const back = ss(0.25, -0.85, front + 0.35 * lick);
      const v = clamp(0.25 + 0.8 * streak + 0.9 * lick + 0.4 * broad, 0, 1);
      const warm = clamp((1 - ss(-0.05, 0.4 + 0.5 * back, e)) * (0.6 + 1.1 * fleck + 0.6 * lick), 0, 1) * (1 - onPaw);
      const rear = clamp(back * (0.85 + 0.7 * fleck) * lerp(1, 0.45, ss(0.3, 1.3, e)), 0, 1) * (1 - onPaw);
      const ridge = ss(0.55, 1.0, out) * (isFore ? ss(1.3, 1.6, s) : ss(1.9, 2.2, s)) * (1 - onPaw);
      let col = mixC(SOOT, UMBER, clamp(v + 0.6 * ridge, 0, 1));
      col = {
        root: gmix(col.root, CHESTNUT.root, 0.6 * Math.max(rear, 0.2 * ridge)),
        tip: gmix(col.tip, CHESTNUT.tip, Math.max(rear, 0.2 * ridge)),
      };
      col = mixC(col, UMBER, 0.5 * onPaw * ss(-0.2, 0.8, n[1]));
      darken(res, { root: gmix(col.root, BRINDLE.root, warm), tip: gmix(col.tip, BRINDLE.tip, warm) }, m);
      if (m > 0.3) res.region = REGION.leg;
    }
    return res;
  }
  function paintToe(p, n, isFore, m, base) {
    const top = ss(-0.7, 0.8, m.crown),
      lobe = ss(0.3, 1.8, m.u),
      tipward = ss(2.2, 3.3, m.u);
    const s = base;
    const col = mixC(mixC(pawTone(p[0], p[1], p[2]), SOOT, 0.6), mixC(UMBER, CHESTNUT, 0.4), ss(0.25, 1, top));
    tint(s, col, 0.9 * lobe);
    const len = lerp(0.003, 0.0068, top) * lerp(1, 0.6, tipward);
    s.len = lerp(s.len, (len + 0.0012 * m.under * ss(1.0, 2.2, m.u)) * k, lobe);
    s.comb = mix3(s.comb, [m.d[0], m.d[1] - 0.3, m.d[2] * 0.6], lobe);
    s.ao = lerp(1, lerp(0.5, 1, top), lobe);
    return shade(s, lerp(1, lerp(0.55, 1.25, top), lobe));
  }
  return { paint, paintToe };
}
