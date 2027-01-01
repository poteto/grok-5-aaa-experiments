export function mulberry(a) {
  a = (a >>> 0) + 0x6d2b79f5;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mix = (a, b, t) => a + (b - a) * t;
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const clampT = (x) => Math.max(-1, Math.min(1, x));
const ss = (a, b, x) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const TAU = 6.283185307;
export const K = { CURTAIN: 0, FROND: 1, COMB: 2, TUFT: 3, WOOD: 4, DEAD: 5 };
export const SPEC = {
  larch: {
    kind: K.CURTAIN,
    crownR: 0.148,
    whorl: 0.72,
    nW: [4, 5],
    jit: 0.5,
    prof: 1.02,
    up0: 0.02,
    up1: 0.75,
    sag: 0.32,
    tipUp: 0.5,
    base: [0.07, 0.16, 0.33],
    stem: 0.0125,
    spacing: 0.24,
    density: 1.0,
    ext: 0.3,
  },
  fir: {
    kind: K.FROND,
    crownR: 0.098,
    whorl: 0.74,
    nW: [4, 6],
    jit: 0.22,
    prof: 1.0,
    up0: -0.2,
    up1: 0.45,
    sag: 0.35,
    tipUp: 0.42,
    base: [0.05, 0.16, 0.32],
    stem: 0.011,
    spacing: 0.32,
    density: 1.0,
    ext: 0.5,
  },
  spruce: {
    kind: K.COMB,
    crownR: 0.096,
    whorl: 0.68,
    nW: [5, 6],
    jit: 0.2,
    prof: 1.08,
    up0: -0.38,
    up1: 0.5,
    sag: 0.38,
    tipUp: 0.45,
    base: [0.04, 0.13, 0.28],
    stem: 0.011,
    spacing: 0.36,
    density: 1.0,
    ext: 0.55,
  },
  pine: {
    kind: K.TUFT,
    crownR: 0.145,
    whorl: 0.7,
    nW: [3, 5],
    jit: 0.2,
    prof: 0.6,
    up0: 0.0,
    up1: 0.7,
    sag: 0.3,
    tipUp: 0.75,
    base: [0.06, 0.3, 0.5],
    stem: 0.011,
    spacing: 0.4,
    density: 1.0,
    ext: 0.4,
  },
};
class Out {
  constructor(cap = 4096) {
    this.alloc(cap);
    this.n = 0;
  }
  alloc(cap) {
    const f = new Float32Array(cap * SF),
      nrm = new Float32Array(cap * 3);
    if (this.f) {
      f.set(this.f.subarray(0, this.n * SF));
      nrm.set(this.nrm.subarray(0, this.n * 3));
    }
    this.f = f;
    this.nrm = nrm;
    this.cap = cap;
  }
  o(i, x, y, z) {
    this.nrm[i * 3] = x;
    this.nrm[i * 3 + 1] = y;
    this.nrm[i * 3 + 2] = z;
  }
  add(x, y, z, dx, dy, dz, w, bend, kind, limb, tone, flex, twig) {
    if (this.n === this.cap) this.alloc(this.cap * 2);
    const f = this.f,
      o = this.n++ * SF;
    f[o] = x;
    f[o + 1] = y;
    f[o + 2] = z;
    f[o + 3] = dx;
    f[o + 4] = dy;
    f[o + 5] = dz;
    f[o + 6] = w;
    f[o + 7] = bend;
    f[o + 8] = kind;
    f[o + 9] = limb;
    f[o + 10] = tone;
    f[o + 11] = flex;
    f[o + 12] = twig;
    f[o + 13] = 0;
  }
}
export const SF = 14;
export function grow(o, lay = null) {
  const R = mulberry(o.seed * 7919 + 17);
  const rr = (a, b) => a + (b - a) * R();
  const gs = () => (R() + R() + R() - 1.5) * 1.4;
  const out = new Out(o.H > 10 ? 6000 : 1500);
  const limbs = [];
  const trunks = [];
  const res = { ...o, out, limbs, trunks };
  if (o.species === 'snag' || o.form === 'charred') return growSnag(o, R, res);
  if (o.species === 'log') return growLog(o, R, res);
  const S = SPEC[o.species] || SPEC.fir,
    sp = o.species;
  const H = o.H,
    age = o.age,
    crowd = o.crowd,
    vig = o.vigor ?? 0.85;
  const old = ss(0.62, 1.0, age),
    young = 1 - ss(0.1, 0.5, age);
  const flagged = o.form === 'flagged',
    broken = o.form === 'broken';
  const pineP = sp === 'pine' && (o.var & 1) === 0;
  const spire = sp === 'fir' && (o.hero != null ? H > 15 && (o.var & 1) === 0 : (o.var & 1) === 0);
  const sc = Math.max(0.35, Math.min(1.25, Math.pow(H / 20, 0.55)));
  let Lmax =
    H * S.crownR * rr(0.82, 1.14) * mix(1, 1.8 + 0.6 * (sp === 'larch' ? 1 : 0), young) * mix(1.12, 0.92, crowd);
  if (sp === 'pine') Lmax *= pineP ? 1.1 : 0.8;
  if (spire) Lmax *= 0.8;
  if (flagged) Lmax *= 1.15;
  if (sp === 'larch') Lmax *= mix(1.14, 1.0, ss(8, 20, H));
  if (o.R > 0) Lmax = Math.min(Lmax * 1.08, Math.max(Lmax * 0.85, o.R));
  Lmax = Math.min(Lmax, 4.5);
  let cb = crowd < 0.5 ? mix(S.base[0], S.base[1], crowd * 2) : mix(S.base[1], S.base[2], crowd * 2 - 1);
  cb = mix(cb * rr(0.5, 1.5) + 0.06 * old, 0.06, young);
  if (sp === 'pine' && !pineP) cb += 0.12 * (1 - young);
  if (flagged) cb = 0.08;
  cb = Math.min(cb, 0.68);
  const hero0 = o.hero != null;
  const r0 =
    H *
    S.stem *
    (sp === 'larch' && !hero0 ? 1.04 : 0.95) *
    mix(0.9, 1.3, ss(0.3, 1, age)) *
    rr(0.9, 1.15) *
    (flagged ? 1.5 : 1);
  const leanA = flagged ? 0 : rr(0, TAU),
    lean = ((o.hurt ? rr(0.02, 0.05) : rr(0, sp === 'larch' ? 0.035 : 0.025)) + (flagged ? 0.06 : 0) + 0.015 * old) * H;
  const sweep = rr(0.003, 0.018) * H * (o.var % 3 ? 1 : 0),
    wig = H * (sp === 'larch' ? 0.013 : 0.007) * (0.6 + old) * (o.hurt ? 1.6 : 1);
  const ph1 = rr(0, 6),
    ph2 = rr(0, 6);
  const topCut = broken ? rr(0.62, 0.82) : 1;
  const hero = o.hero != null;
  const deadTop = !broken && (o.deadTop || (!hero && old > 0.6 && R() < 0.05)) ? rr(0.08, 0.22) : 0;
  const Hf = H / topCut;
  const tc = (h) => {
    const u = Math.max(0, h / H);
    const off = lean * u * u * 0.5 + lean * u * 0.5 + sweep * (1 - Math.exp(-h / 1.6));
    return [
      Math.cos(leanA) * off + wig * Math.sin(u * 7 + ph1) * u,
      h,
      Math.sin(leanA) * off + wig * Math.sin(u * 5.3 + ph2) * u,
    ];
  };
  const tr = (h) => {
    const u = sat(h / Hf);
    return Math.max(
      0.008,
      r0 * Math.pow(1 - u, 1.05) * (1 + 0.55 * Math.exp(-Math.max(h, 0) / (0.5 + 1.5 * r0))) + 0.004,
    );
  };
  const wood = (x, y, z, dx, dy, dz, w, kind, limb, flex, flex1) =>
    out.add(x, y, z, dx, dy, dz, w, 0, kind, limb, R(), flex, flex1);
  const mkLimb = (p, len) => {
    limbs.push({
      x: p[0],
      y: p[1],
      z: p[2],
      len,
      phase: R() * TAU,
      freq: Math.min(3, Math.max(0.5, 1.9 * Math.pow(Math.max(len, 0.3), -0.59))),
    });
    return limbs.length - 1;
  };
  mkLimb([0, 0, 0], 1);
  const area = { v: 0 };
  const spray = (x, y, z, dx, dy, dz, w, bend, kind, limb, tone, flex, tw = 1) =>
    out.add(x, y, z, dx, dy, dz, w, bend, kind, limb, tone, flex, tw);
  const asymA = rr(0, TAU),
    asym = flagged ? 1 : o.edge ? 0.6 : o.face ? 0.3 : mix(0.18, 0.4, R()) * (0.6 + crowd);
  const aA = o.edge || flagged || o.face || (sp !== 'pine' && H > 3) ? 0 : asymA;
  const kinkR = mulberry(o.seed * 31 + 5),
    kinkA = kinkR() * TAU;
  const fine = o.fine || 1;
  const gapF1 = rr(5, 11),
    gapP = rr(0, 6),
    gapF2 = rr(13, 21),
    gapP2 = rr(0, 6);
  const shapeK = rr(0.85, 1.2),
    fullK = (o.sparse ? 0.78 : o.hurt ? 0.9 : rr(0.85, 1.25)) * mix(1.15, 1, young);
  const irr =
    mix(0.2, 0.5, ss(0.3, 0.95, age)) *
    (sp === 'spruce' || spire ? 0.75 : sp === 'fir' ? 0.9 : sp === 'pine' && pineP ? 1.2 : 1.05);
  function limb(base, az, L, e0, u, opt = {}) {
    const nseg = L > 1.2 ? 7 : 4;
    const li = mkLimb(base, L);
    const tone = gs() * 0.4 + (opt.tone || 0);
    const heavy = opt.heavy || 0;
    let sag = S.sag * (1 - u * 0.8) * mix(0.8, 1.2, old) * rr(0.7, 1.3) + heavy * 0.1;
    let up = S.tipUp * rr(0.6, 1.4) * (1 - 0.5 * u);
    if (young > 0.5) sag *= 0.4;
    const P = new Float32Array((nseg + 1) * 3);
    let x = base[0],
      y = base[1],
      z = base[2],
      a = az,
      e = e0;
    P[0] = x;
    P[1] = y;
    P[2] = z;
    const sl = L / nseg;
    const wv = gs() * (0.1 + irr * 0.6),
      wp = R() * 6,
      wk = gs() * (0.15 + irr);
    const kink = L > 0.8 && sp !== 'spruce' ? kinkR : null;
    let ke = 0,
      ka = 0;
    for (let i = 1; i <= nseg; i++) {
      if (kink && i > 1) {
        const kk = mix(0.2, 0.5, age) * (sp === 'fir' ? 0.45 : 1);
        ke = ke * 0.4 + (kink() - 0.5) * kk * 1.4;
        ka = ka * 0.5 + (kink() - 0.5) * kk * 1.6;
      }
      const s = (i - 0.5) / nseg;
      e =
        e0 -
        sag * Math.sin(Math.min(1, s * 1.3) * 1.57) +
        up * ss(0.5, 1, s) +
        wv * Math.sin(s * 4.5 + wp) +
        gs() * 0.05 +
        ke;
      a = az + wk * s * 0.6 + wv * Math.sin(s * 5 + wp * 2) + gs() * 0.05 + ka;
      const ce = Math.cos(e);
      x += Math.cos(a) * ce * sl;
      y += Math.sin(e) * sl;
      z += Math.sin(a) * ce * sl;
      if (y < 0.15) y = 0.15;
      P[i * 3] = x;
      P[i * 3 + 1] = y;
      P[i * 3 + 2] = z;
    }
    const rb =
      Math.min(
        tr(base[1]) * 0.6,
        0.008 + L * (0.011 + (sp === 'larch' ? 0.005 : 0.002) + 0.004 * old + 0.005 * heavy),
      ) * (opt.thin || 1);
    const dead = opt.dead,
      cut = dead ? rr(0.4, 1) : 1;
    const nW = Math.max(1, Math.round(nseg * cut));
    for (let i = 0; i < nW; i++) {
      const j = i * 3,
        s = i / nseg;
      const w = rb * (1 - 0.9 * s);
      if (w < 0.007 * Math.max(0.5, sc) && !dead) continue;
      wood(
        P[j],
        P[j + 1],
        P[j + 2],
        P[j + 3] - P[j],
        P[j + 4] - P[j + 1],
        P[j + 5] - P[j + 2],
        w,
        dead ? K.DEAD : K.WOOD,
        li,
        s * L,
        (s + 1 / nseg) * L,
      );
    }
    const at = (s) => {
      const q = Math.min(nseg - 1e-4, Math.max(0, s * nseg)),
        i = q | 0,
        t = q - i,
        j = i * 3;
      return [
        mix(P[j], P[j + 3], t),
        mix(P[j + 1], P[j + 4], t),
        mix(P[j + 2], P[j + 5], t),
        P[j + 3] - P[j],
        P[j + 4] - P[j + 1],
        P[j + 5] - P[j + 2],
      ];
    };
    if (dead) {
      const nt = Math.floor(L * 2.2);
      for (let k = 0; k < nt; k++) {
        const s = (rr(0.25, 1) * nW) / nseg,
          q = at(s),
          ha = Math.atan2(q[5], q[3]) + (k & 1 ? 1 : -1) * rr(0.5, 1.1),
          l = rr(0.15, 0.5) * Math.min(1.5, 0.4 + L * 0.4);
        wood(q[0], q[1], q[2], Math.cos(ha) * l, rr(-0.5, 0.25) * l, Math.sin(ha) * l, 0.008, K.DEAD, li, s * L, s * L);
      }
      return;
    }
    const fill = (opt.fill ?? 1) * vig;
    let s0 =
      sp === 'pine'
        ? (pineP ? 0.3 : 0.15) * (1 - 0.5 * u)
        : sp === 'larch'
          ? Math.max(0, mix(0.08, 0.2, age) - 0.12 * u + (opt.inner || 0))
          : 0.08 + 0.1 * crowd * age;
    s0 *= sp === 'larch' ? ss(0.5, 1.8, L) : ss(0.3, 2.5, L);
    const step = (S.spacing * sc * (o.detail || 1) * (L < 1 ? 0.85 : 1)) / Math.sqrt(fine);
    let n = Math.max(2, Math.round((L * (1 - s0)) / step));
    const hang = mix(0.35, 1.0, ss(0.15, 0.8, age));
    const clP = rr(0, 6),
      clF = rr(4, 9);
    for (let k = 0; k < n; k++) {
      const s = s0 + (1 - s0) * ((k + R()) / n);
      const clump = Math.sin(s * clF + clP);
      const mass = (opt.mass || 1) * (1 + (0.2 + irr) * clump);
      if (R() > fill * (0.7 + 0.45 * mass) + 0.1) continue;
      const q = at(s),
        ha = Math.atan2(q[5], q[3]),
        side = k & 1 ? 1 : -1;
      const rel = (s - s0) / (1 - s0 + 1e-6),
        fl = s * L;
      const tn = tone + gs() * 0.22;
      if (sp === 'larch') {
        const prof0 = 0.7 + 0.5 * Math.sin(Math.PI * Math.min(1, 0.15 + rel * 0.85));
        let l2 = Math.min(1.1 * sc + 0.15, (0.22 + 0.36 * L) * prof0) * rr(0.65, 1.35) * (0.8 + 0.2 * mass);
        l2 = Math.min(l2, L * (1 - s) * 1.3 + 0.3 * sc + 0.1);
        const a2 = ha + side * rr(0.45, 1.1) * (1.15 - 0.5 * rel),
          ca = Math.cos(a2),
          sa = Math.sin(a2);
        const el2 = q[4] / sl,
          rise = el2 * 0.7 + mix(0.1, 0.25, u) + gs() * 0.22;
        const droop = hang * mix(1.0, 0.6, u);
        if ((k % 2 === 0 || rel < 0.35) && l2 > 0.45)
          wood(
            q[0],
            q[1] - 0.02,
            q[2],
            ca * l2 * 0.9,
            (rise * 0.9 - 0.08) * l2,
            sa * l2 * 0.9,
            Math.max(0.012, rb * (1 - s) * 0.6),
            K.WOOD,
            li,
            fl,
            fl + 0.3,
          );
        const u0 = Math.max(0.6, sc),
          unit = u0 / Math.sqrt(Math.min(fine, 1.6)),
          small = Math.min(1, 0.65 + L * 0.4);
        const cnt = Math.max(4, Math.round((l2 / (0.11 * u0) + 1.5) * (0.75 + 0.3 * mass)));
        const tt0 = tn + gs() * 0.25,
          thick = (0.6 + 0.5 * Math.min(1.3, mass)) * rr(0.75, 1.25),
          scal = rr(0.7, 1.3);
        for (let m = 0; m < cnt; m++) {
          if (R() < 0.1) continue;
          const t = 0.05 + (1.0 * (m + R())) / cnt,
            sd = m & 1 ? 1 : -1;
          const an = a2 + sd * rr(0.2, 1.2);
          const cx = q[0] + ca * l2 * t,
            cy = q[1] + rise * l2 * t - 0.1 * l2 * t * t,
            cz = q[2] + sa * l2 * t;
          const oy = R() * 1.4 - 0.8;
          const bl =
            rr(0.36, 0.62) *
            unit *
            small *
            scal *
            (0.7 + 0.5 * Math.sin(Math.PI * Math.min(1, rel * 0.9 + 0.1))) *
            (0.8 + 0.25 * thick);
          const upshot = oy > 0.25;
          const down = (upshot ? rr(-0.5, 0.0) : rr(0.5, 1.2) * (0.7 + 0.45 * droop)) - 0.3 * ss(0.7, 1, u);
          const o2 = bl * (upshot ? 1.0 : 0.75);
          const dx = (Math.cos(an) * 0.6 + ca * 0.7) * o2,
            dy = -bl * Math.max(-0.5, down),
            dz = (Math.sin(an) * 0.6 + sa * 0.7) * o2;
          const n0 = out.n;
          spray(
            cx - dx * 0.15,
            cy + 0.04 * u0 * oy + 0.05,
            cz - dz * 0.15,
            dx,
            dy,
            dz,
            0.062 * unit * small * rr(0.8, 1.3) * (0.85 + 0.2 * thick),
            0.12 * bl,
            K.CURTAIN,
            li,
            tt0 + gs() * 0.1,
            fl + t * 0.3,
            1.05 + 0.15 * oy,
          );
          out.o(n0, Math.cos(an) * 0.5 + ca * 0.4, 0.5 + oy * 0.5, Math.sin(an) * 0.5 + sa * 0.4);
        }
      } else if (sp === 'fir' || sp === 'spruce') {
        const l2 =
          Math.min(1.45, (0.2 + 0.38 * L) * (0.4 + 0.8 * (1 - rel * 0.8))) *
          rr(0.8, 1.2) *
          (spire ? 0.75 : 1) *
          Math.min(1.2, mass);
        const a2 = ha + side * rr(0.6, 1.05),
          ca = Math.cos(a2),
          sa = Math.sin(a2);
        const el = q[4] / sl;
        const dy = l2 * (el * 0.5 - mix(0.2, 0.05, u) + gs() * 0.1);
        const unit = Math.max(0.55, sc);
        const len2 = Math.max(l2, 0.3 * unit);
        const kd = sp === 'fir' ? K.FROND : K.COMB;
        const m2 = len2 > 0.95 ? 3 : len2 > 0.45 ? 2 : 1;
        for (let m = 0; m < m2; m++) {
          const t0 = (m / m2) * 0.85,
            f = 1.3 / m2;
          const lay = (R() - 0.5) * 0.16 * Math.min(1.2, len2 + 0.3);
          spray(
            q[0] + ca * len2 * t0,
            q[1] + dy * t0 + lay * 1.6,
            q[2] + sa * len2 * t0,
            ca * len2 * f + gs() * 0.12 * len2,
            dy * f - len2 * f * rr(0.0, 0.3) * (1.2 - u),
            sa * len2 * f + gs() * 0.12 * len2,
            Math.min(0.17, 0.06 * unit + len2 * 0.14) * rr(0.8, 1.25),
            0.08 * len2 * f,
            kd,
            li,
            tn,
            fl,
            1.05 + 0.3 * (0.7 * rel + 0.3 * t0 + lay),
          );
          if (R() < (sp === 'spruce' ? 0.8 : 0.5)) {
            const hl =
              rr(0.2, 0.42) *
              (sp === 'spruce' ? 1.0 : 0.85) *
              unit *
              (0.6 + 0.5 * hang) *
              (0.7 + Math.min(0.6, L * 0.2));
            const t = t0 + R() * 0.2;
            spray(
              q[0] + ca * len2 * t,
              q[1] + dy * t - 0.03,
              q[2] + sa * len2 * t,
              (ca * 0.45 + gs() * 0.15) * hl,
              -hl * 0.8,
              (sa * 0.45 + gs() * 0.15) * hl,
              0.07 * unit,
              0.03,
              kd,
              li,
              tn - 0.1,
              fl,
              0.85 + 0.35 * rel,
            );
          }
        }
        if ((rel < 0.3 && (k % 3 === 0 || k === 0)) || (u > 0.7 && k === 0)) {
          const a4 = ha + gs() * 1.5,
            l4 = Math.min(0.9, Math.max(spire ? 0.4 : 0.3, (spire ? 0.4 : 0.25) * L)) * rr(0.6, 1);
          spray(
            q[0],
            q[1] + rr(-0.1, 0.3) * unit,
            q[2],
            Math.cos(a4) * l4,
            -l4 * rr(0.5, 1.1),
            Math.sin(a4) * l4,
            0.11 * unit + 0.06 * l4,
            0.05,
            kd,
            li,
            tn - 0.3,
            fl * 0.5,
            0.65,
          );
        }
      } else {
        const unit = Math.max(0.6, Math.min(1.15, sc * 1.1));
        const pad = Math.min(1.4, 0.5 + 0.8 * mass);
        const l2 = (pineP ? rr(0.4, 0.7) : rr(0.3, 0.5)) * unit * pad;
        const a2 = ha + side * rr(0.4, 1.2),
          ext2 = l2 * rr(0.2, 0.8);
        const bx = q[0] + Math.cos(a2) * ext2,
          by = q[1] + ext2 * 0.2,
          bz = q[2] + Math.sin(a2) * ext2;
        const nk = Math.max(3, Math.round(5 * pad));
        const lift = mix(0.1, 0.35, u);
        for (let m = 0; m < nk; m++) {
          const a3 = a2 + (m / nk - 0.5) * 4.5 + gs() * 0.3,
            up2 = lift + rr(-0.45, 0.7),
            c2 = Math.sqrt(Math.max(0.1, 1 - up2 * up2)),
            l3 = l2 * rr(0.8, 1.3);
          const o3 = l2 * 0.5 * R();
          spray(
            bx + Math.cos(a3) * o3 - Math.cos(a3) * 0.2 * l3,
            by + gs() * 0.15 * l2,
            bz + Math.sin(a3) * o3 - Math.sin(a3) * 0.2 * l3,
            Math.cos(a3) * c2 * l3,
            up2 * l3,
            Math.sin(a3) * c2 * l3,
            0.15 * unit * rr(0.85, 1.2),
            -0.05 * l3,
            K.TUFT,
            li,
            tn,
            fl,
            1.001 + 0.25 * Math.max(-1, Math.min(1, up2)),
          );
        }
      }
    }
    const q = at(0.82),
      e3 = nseg * 3,
      tl = 1.25;
    const tdx = (P[e3] - q[0]) * tl,
      tdy = (P[e3 + 1] - q[1]) * tl + 0.05,
      tdz = (P[e3 + 2] - q[2]) * tl;
    {
      const k2 = Math.min(2.2, Math.max(1, (0.35 * sc) / (0.18 * L + 0.01)));
      spray(
        q[0],
        q[1],
        q[2],
        tdx * k2,
        tdy * k2 + (sp === 'pine' ? 0.15 : 0),
        tdz * k2,
        0.09 * Math.max(0.6, sc) * (sp === 'pine' ? 1.4 : sp === 'larch' ? 0.8 : 1.3),
        0.03,
        S.kind,
        li,
        tone,
        0.85 * L,
      );
    }
    return P;
  }
  const isL = sp === 'larch',
    KD = S.kind;
  const ragged = mix(0.8, 1.3, ss(0.2, 1, age)) * (o.sparse || o.hurt ? 1.25 : 1);
  const hangT = mix(0.4, 1, ss(0.2, 0.85, age)) * rr(0.75, 1.2);
  const uS = Math.max(0.5, Math.min(1.3, Math.pow(H / 18, 0.6)));
  const sh1 = (x, y, z, dx, dy, dz, w, li, tone, fl, up, ox, oz) => {
    const n0 = out.n;
    out.add(x, y, z, dx, dy, dz, w, 0.06 * Math.hypot(dx, dy, dz), KD, li, tone, fl, 1.001 + up * 0.3);
    out.o(n0, ox * 0.8, up * 1.3, oz * 0.8);
  };
  function shelf(base, az, L, e0, u, tone, wt, fringe, woodK, fillish) {
    const ns = L > 1.5 ? 6 : 4,
      li = mkLimb(base, L);
    const P = [];
    let x = base[0],
      y = base[1],
      z = base[2],
      ke = 0,
      ka = 0;
    const sag = (isL ? 0.42 : 0.4) * (1 - 0.8 * u) * mix(0.6, 1.2, old + 0.2) * rr(0.5, 1.5),
      lift = (isL ? 0.6 : 0.5) * rr(0.3, 1.5) * (1 - 0.5 * u);
    const wk = gs() * 0.3 * ragged,
      cr = (isL ? 0.45 : 0.25) * ragged,
      sl = L / ns;
    P.push([x, y, z]);
    for (let i = 1; i <= ns; i++) {
      const s = (i - 0.5) / ns;
      ke = ke * 0.45 + (R() - 0.5) * cr;
      ka = ka * 0.5 + (R() - 0.5) * cr * 1.4;
      const e = e0 - sag * Math.sin(Math.min(1, s * 1.4) * 1.57) + lift * ss(0.45, 1, s) + ke,
        a = az + wk * s + ka,
        ce = Math.cos(e);
      x += Math.cos(a) * ce * sl;
      y = Math.max(0.2, y + Math.sin(e) * sl);
      z += Math.sin(a) * ce * sl;
      P.push([x, y, z]);
    }
    if (woodK > 0) {
      const rb = Math.min(tr(base[1]) * 0.6, 0.012 + L * (isL ? 0.017 : 0.012) * (1 + 0.4 * old)) * woodK;
      for (let i = 0; i < ns; i++) {
        const A = P[i],
          B = P[i + 1];
        wood(
          A[0],
          A[1],
          A[2],
          B[0] - A[0],
          B[1] - A[1],
          B[2] - A[2],
          rb * (1 - (0.85 * i) / ns),
          K.WOOD,
          li,
          i * sl,
          (i + 1) * sl,
        );
      }
    }
    const at = (s) => {
      const q = Math.min(ns - 1e-4, Math.max(0, s * ns)),
        i = q | 0,
        t = q - i,
        A = P[i],
        B = P[i + 1];
      return [
        mix(A[0], B[0], t),
        mix(A[1], B[1], t),
        mix(A[2], B[2], t),
        (B[0] - A[0]) / sl,
        (B[1] - A[1]) / sl,
        (B[2] - A[2]) / sl,
      ];
    };
    const s0 = fillish
      ? 0.05
      : (isL ? mix(0.18, 0.35, old) + rr(-0.06, 0.12) : mix(0.1, 0.2, old) + rr(-0.05, 0.08) + (lay ? 0.1 : 0)) *
        ss(0.6, 2.2, L) *
        (1 - 0.6 * u);
    const stepL = (isL ? (hero ? 0.13 : 0.135) : 0.155) * uS * (lay ? 0.85 : 1),
      n = Math.max(3, Math.round((L * (1 - s0)) / stepL));
    const W =
      (lay ? 0.9 : 1) *
      (hero
        ? Math.min(1.5 * uS + 0.2, L * (isL ? 0.42 : 0.55) + 0.12) * rr(0.75, 1.25)
        : Math.min(1.5 * uS + 0.2, L * (isL ? 0.4 : 0.52) + 0.12) * rr(0.8, 1.2) * mix(1, 0.85, ss(0.6, 1, u)));
    const th = (0.1 + 0.07 * L) * uS * (isL ? 1.1 : lay ? 1.2 : 1.0) + 0.04,
      cph = R() * 6,
      cfr = rr(3, 7);
    const tw = 0.045 * uS + 0.015;
    for (let k = 0; k < n; k++) {
      const rel = (k + R()) / n,
        s = s0 + (1 - s0) * rel * 0.97,
        q = at(s),
        ha = Math.atan2(q[5], q[3]),
        sd = k & 1 ? 1 : -1;
      const cl = 0.5 + 0.5 * Math.sin(rel * cfr + cph);
      if (R() > wt * (0.8 + 0.45 * cl) - (lay ? 0.3 * (1 - cl) : 0)) continue;
      const prof = Math.min(1, 0.45 + rel * 3) * Math.pow(1 - rel, hero ? 0.6 : 0.7);
      const l2 = (0.18 * uS + W * prof * 1.15) * (lay ? rr(0.5, 1.55) * (0.8 + 0.4 * cl) : rr(0.65, 1.4));
      const a2 = ha + sd * mix(1.15, 0.5, rel) * rr(0.8, 1.2),
        ca = Math.cos(a2),
        sa = Math.sin(a2);
      const parts = lay ? Math.max(1, Math.ceil(l2 / (0.54 * uS) - 0.3)) : l2 > 0.8 * uS ? 2 : 1,
        pl = l2 / parts;
      const el = q[4] * 0.8 + (isL ? 0.12 : -0.05) + gs() * (lay ? 0.3 : 0.16);
      const tn = tone + (rel - 0.5) * (isL ? 0.35 : 0.9) + gs() * 0.12;
      for (let m = 0; m < parts; m++) {
        const t0 = m * pl,
          bx = q[0] + ca * t0,
          by = q[1] + el * t0,
          bz = q[2] + sa * t0,
          ln = Math.max(pl * (isL ? 1.5 : 1.25), 0.28 * uS);
        sh1(
          bx,
          by + th * 0.5 * R(),
          bz,
          ca * ln,
          el * ln,
          sa * ln,
          tw * 1.5 * (1 - 0.3 * rel),
          li,
          tn,
          s * L,
          0.55 + 0.45 * rel,
          ca,
          sa,
        );
        if (R() < fringe) {
          const fl2 =
            (0.2 + 0.42 * (0.4 + cl) * Math.sin(Math.PI * (0.15 + 0.8 * rel))) *
            uS *
            hangT *
            (isL ? 1.15 : sp === 'spruce' ? 1.1 : 0.8) *
            rr(0.7, 1.3) *
            (1.15 - 0.5 * u) *
            (isL ? 1.2 : 1.15);
          const f = R(),
            g2 = 0.55;
          sh1(
            bx + ca * ln * f,
            by + el * ln * f - th * 0.3,
            bz + sa * ln * f,
            ca * fl2 * g2 + q[3] * fl2 * 0.3,
            -fl2,
            sa * fl2 * g2 + q[5] * fl2 * 0.3,
            tw * (isL ? 1.0 : 1.3),
            li,
            tn - 0.15,
            s * L,
            -0.6 + 0.4 * rel,
            ca,
            sa,
          );
        }
      }
    }
    const q = at(0.8),
      E = P[ns],
      xk = rr(1.25, 1.6),
      ex = (E[0] - q[0]) * xk,
      ey = (E[1] - q[1]) * xk,
      ez = (E[2] - q[2]) * xk;
    for (let i = 0; i < 2; i++)
      sh1(
        q[0],
        q[1],
        q[2],
        ex + gs() * 0.08,
        ey + gs() * 0.06,
        ez + gs() * 0.08,
        tw,
        li,
        tone + 0.3,
        L,
        0.9,
        q[3],
        q[5],
      );
  }
  function shelfCrown(center, h0, h1, R1, sub) {
    const span = h1 - h0;
    if (span < 0.3) return;
    const fam = ((o.var ?? 0) * 5 + 1) % 8;
    const FAMS = [
      [
        [1.05, 1.05, 0.8, 0.52, 0.26, 0.04],
        [0.8, 0.85, 0.68, 0.46, 0.24, 0.04],
      ],
      [
        [0.8, 1.12, 0.92, 0.6, 0.27, 0.04],
        [0.75, 1.0, 0.84, 0.56, 0.26, 0.04],
      ],
      [
        [1.3, 1.1, 0.68, 0.42, 0.22, 0.04],
        [1.1, 0.95, 0.62, 0.4, 0.21, 0.04],
      ],
      [
        [0.9, 0.95, 0.85, 0.6, 0.28, 0.04],
        [0.82, 0.88, 0.8, 0.56, 0.27, 0.04],
      ],
      [
        [1.2, 1.2, 0.95, 0.6, 0.28, 0.04],
        [0.68, 0.72, 0.62, 0.45, 0.24, 0.04],
      ],
      [
        [1.2, 1.05, 0.66, 0.56, 0.27, 0.04],
        [1.0, 0.95, 0.62, 0.52, 0.26, 0.04],
      ],
      [
        [1.2, 1.1, 0.75, 0.5, 0.26, 0.04],
        [0.7, 0.85, 0.85, 0.58, 0.27, 0.04],
      ],
      [
        [1.15, 0.95, 0.72, 0.48, 0.24, 0.04],
        [1.0, 0.85, 0.66, 0.45, 0.23, 0.04],
      ],
    ];
    const CONE = [0.95, 0.95, 0.76, 0.5, 0.25, 0.04];
    const F0 = FAMS[isL ? fam : [0, 2, 4, 7, 6, 7, 2, 0][fam]],
      fk = sub ? 0.3 : (isL ? (hero ? 0.8 : 0.95) : spire ? 0.6 : 0.8) * mix(1, 0.65, young);
    const PR = F0.map((P) => P.map((x, i) => mix(CONE[i], x, fk) * (i < 3 ? rr(0.92, 1.08) : 1)));
    const area6 = (P) => P[0] * 0.5 + P[1] + P[2] + P[3] + P[4] + P[5] * 0.5;
    const norm = Math.pow((area6(CONE) * 2) / (area6(PR[0]) + area6(PR[1])), 0.8);
    const ef = rr(4, 9),
      ep = R() * 6;
    const prof6 = (P, u) => {
      const x = sat(u) * 5,
        i = Math.min(4, x | 0),
        t = x - i;
      return mix(P[i], P[i + 1], t) * (u > 0.9 ? mix(1, 0.6, (u - 0.9) * 10) : 1);
    };
    const env = (u) => {
      u = sat(u);
      return (
        R1 *
        1.04 *
        norm *
        (1 + 0.1 * ragged * Math.sin(u * ef * 1.7 + ep) * (1 - u)) *
        0.5 *
        (prof6(PR[0], u) + prof6(PR[1], u))
      );
    };
    const flankK = (u, c) => {
      const p = prof6(PR[0], u),
        q = prof6(PR[1], u);
      return mix(q, p, sat(0.5 + 0.6 * c)) / Math.max(0.04, 0.5 * (p + q));
    };
    const gap0 =
      (isL ? mix(1.05, 1.27, ss(0.25, 0.9, age)) : spire ? 0.95 : 1.2) * uS * rr(0.85, 1.2) * (o.sparse ? 1.2 : 1);
    const lean2 = R() * TAU,
      fr = rr(1.5, 4),
      ecc = (flagged ? 0.9 : o.edge ? 0.25 : rr(0.04, 0.14)) * (isL ? 1 : 0.8);
    const lift1 = !sub && !flagged && !hero && R() < (isL ? 0.35 : 0.25) ? rr(0.06, 0.16) : 0;
    const wins = [],
      nw = Math.round((hero ? rr(1, 2.2) : isL ? rr(1, 2.6) : rr(0.8, 2.4)) * ragged) + (o.hurt ? 2 : 0);
    for (let i = 0; i < nw; i++)
      wins.push([
        0.12 + (0.55 * (i + R())) / nw,
        (hero ? Math.PI : i % 2 ? 0 : Math.PI) + rr(-0.9, 0.9),
        Math.min(0.1, (rr(0.7, 1.3) * uS) / span) * (o.hurt ? 1.3 : 1),
        rr(0.7, o.hurt ? 1.4 : 1.1),
      ]);
    const open = (u, a) => {
      for (const w of wins) {
        let d = Math.abs(a - w[1]) % TAU;
        if (d > Math.PI) d = TAU - d;
        if (((u - w[0]) / w[2]) ** 2 + (d / w[3]) ** 2 < 1) return true;
      }
      return false;
    };
    const reach = (u, a) => {
      const c = Math.cos(a - aA);
      if (flagged && c < -0.1) return 0;
      return Math.max(
        0.4,
        mix(
          flankK(u, c) * (1 + ecc * (c - 0.2)) + 0.12 * ragged * Math.cos(a - lean2 - u * fr),
          1,
          ss(0.5, 0.95, u) * 0.7,
        ),
      );
    };
    if (lay) return lay({ o, center, h0, h1, span, sub, env, shelf, limb, uS, old, deadTop, sh1 });
    let y = h0 + R() * gap0 * 0.4,
      lead = R() * TAU;
    const topU = 0.84;
    const waist = fam !== 5 && !hero && R() < 0.3 * ragged ? rr(0.25, 0.6) : -1,
      wk2 = rr(0.18, 0.32);
    const stripA = Math.PI + rr(-0.6, 0.6),
      strip = o.hurt ? rr(0.3, 0.5) : -1,
      bare = o.hurt && R() < 0.4 ? rr(0.2, 0.5) : -1;
    const one = (u, a) => (u < strip && Math.cos(a - stripA) > -0.1) || (u < lift1 && Math.cos(a - aA) < -0.2);
    const hold = rr(-0.6, 1) * (isL ? 0.16 : 0.1) * (hero ? 0.5 : 1);
    while (y < h1) {
      const u = (y - h0) / span;
      if (u > topU) break;
      const e = env(u) * (waist > 0 ? 1 - wk2 * Math.exp(-(((u - waist) / 0.08) ** 2)) : 1);
      const gap =
        gap0 * mix(1.05, 0.55, ss(0.35, 0.95, u)) * (isL ? 0.7 + 0.8 * R() * (0.6 + 0.4 * R()) + 0.05 : rr(0.65, 1.45));
      lead += rr(1.3, 3.3);
      const tiltA = R() * TAU,
        tilt = gap * rr(0.15, isL ? 0.7 : 0.4),
        tk = 1 + gs() * (isL ? 0.2 : 0.18) * ragged,
        ttone = gs() * 0.6;
      const cnt = Math.max(3, Math.round((isL ? 4.0 : 4.8) + e * 0.45 + gs() * 0.8));
      for (let i = 0; i < cnt; i++) {
        const a = lead + ((i + gs() * 0.45) * TAU) / cnt,
          yy = Math.max(0.25, y + tilt * Math.cos(a - tiltA) + gs() * gap * (isL ? 0.4 : 0.2)),
          uu = sat((yy - h0) / span);
        if (open(uu, a) || one(uu, a) || Math.abs(uu - bare) < 0.05) {
          if (R() < 0.4) limb(center(yy), a, Math.max(0.4, env(uu) * rr(0.4, 0.9)), rr(-0.35, 0.1), uu, { dead: true });
          continue;
        }
        if (R() < 0.1 * ragged * (1.3 - u) + (o.sparse ? 0.3 : 0)) {
          if (R() < 0.5) limb(center(yy), a, Math.max(0.4, e * rr(0.4, 0.9)), rr(-0.3, 0.1), uu, { dead: true });
          continue;
        }
        let k = tk * reach(uu, a) * (1 + gs() * 0.18 * ragged);
        if (k <= 0) continue;
        const odd = R();
        if (odd < 0.07 * ragged && uu < 0.55) k *= rr(1.12, 1.25);
        const kc = mix(hero ? 1.3 : 1.25, 1.05, ss(0.3, 0.8, uu));
        if (k > kc) k = kc + (k - kc) * 0.3;
        const snap = odd > 1 - (isL ? 0.05 : 0.03) * ragged && e > 1;
        if (snap) k *= rr(0.4, 0.6);
        const L = Math.max(0.3, e * k * 1.05);
        const e0 =
          (isL ? mix(0.1, 0.95, uu * uu) : mix(-0.25, 0.55, Math.pow(uu, 1.2))) +
          hold +
          gs() * (isL ? 0.18 : 0.13) * (0.6 + ragged * 0.5) +
          young * 0.15;
        const tn = ttone * 0.55 + gs() * 0.3;
        shelf(center(yy), a, L, e0, uu, tn, isL ? rr(0.95, 1.2) : 1.1, isL ? rr(0.55, 0.8) : 0.6, 1, false);
        if (snap && R() < 0.5) limb(center(yy), a + 0.1, L * 1.5, e0 - 0.2, uu, { dead: true });
        if (L > 1.2 && R() < (isL ? 0.5 : 0.6))
          shelf(
            center(Math.max(0.2, yy + (R() - 0.3) * 0.25 * gap)),
            a + (R() < 0.5 ? 1 : -1) * rr(0.35, 0.7),
            L * rr(0.6, 0.85),
            e0 + 0.05,
            uu,
            tn,
            0.95,
            0.45,
            0,
            false,
          );
      }
      const hi = ss(0.35, 0.85, u),
        nb = Math.round(
          (isL ? 3.2 + 3.4 * hi : 2.6 + 3.6 * hi) * rr(0.7, 1.3) * (o.sparse ? 0.4 : 1) * (sub ? 0.6 : 1),
        );
      for (let i = 0; i < nb; i++) {
        const a = R() * TAU;
        const yy = y + gap * rr(0.25, 0.95);
        if (yy >= h1) continue;
        const uu = (yy - h0) / span;
        const r = reach(uu, a);
        if (!r || open(uu, a) || one(uu, a) || Math.abs(uu - bare) < 0.07) continue;
        shelf(
          center(yy),
          a,
          Math.max(0.25, env(uu) * r * ((isL ? rr(0.3, 0.6) : rr(0.3, 0.6)) + 0.25 * hi)),
          (isL ? 0.3 : 0.0) + 0.4 * uu + gs() * 0.2,
          uu,
          ttone - 0.3,
          0.9,
          0.5,
          0,
          true,
        );
      }
      y += gap;
    }
    if (!sub && !flagged && !hero && H > 7 && R() < (isL ? 0.45 : 0.35)) {
      const uu = rr(0.08, 0.4),
        yy = h0 + uu * span,
        a0 = (R() < 0.5 ? 0 : Math.PI) + rr(-0.4, 0.4);
      if (!open(uu, a0) && !one(uu, a0))
        shelf(
          center(yy),
          a0,
          Math.min(R1 * 1.25, env(uu) * Math.min(1.2, reach(uu, a0)) * rr(1.12, 1.25)),
          (isL ? mix(0.1, 0.6, uu * uu) : mix(-0.25, 0.3, uu)) + hold,
          uu,
          gs() * 0.4,
          1.0,
          0.6,
          1,
          false,
        );
    }
    let a = R() * TAU;
    for (let yy = h0 + span * topU - 0.1; yy < h1; yy += 0.16 * uS * rr(0.7, 1.3)) {
      a += 2.4 + gs() * 0.5;
      const uu = sat((yy - h0) / span),
        r = reach(uu, a);
      if (!r) continue;
      shelf(
        center(yy),
        a,
        Math.max(0.22 + 0.8 * (1 - uu) * uS, env(uu) * r * rr(0.7, 1.3)),
        mix(0.55, 1.0, (uu - topU) / (1 - topU)) * (isL ? 1 : 0.75),
        uu,
        0.3,
        1,
        0.2,
        0,
        true,
      );
    }
    if (deadTop === 0 || sub) {
      const tp = center(h1 - 0.3);
      sh1(tp[0], tp[1], tp[2], 0.02, 0.8 * uS, 0.01, 0.08 * uS + 0.01, 0, 0.3, 0, 0.8, 0, 0);
    }
  }
  function heroCrown(center, h0, h1, R1, sub) {
    const span = h1 - h0;
    if (span < 0.3) return;
    const fam = [0, 4, 1, 2][(o.var ?? 0) % 4];
    const FAMS = [
      [
        [1.05, 1.05, 0.85, 0.58, 0.3, 0.08],
        [0.75, 0.85, 0.7, 0.48, 0.26, 0.08],
      ],
      [
        [0.5, 1.05, 1.2, 0.9, 0.4, 0.08],
        [0.45, 0.85, 1.0, 0.78, 0.36, 0.08],
      ],
      [
        [1.4, 1.25, 0.6, 0.4, 0.24, 0.08],
        [1.15, 1.05, 0.55, 0.36, 0.22, 0.08],
      ],
      [
        [0.85, 1.0, 0.98, 0.82, 0.44, 0.08],
        [0.75, 0.88, 0.88, 0.72, 0.4, 0.08],
      ],
      [
        [1.15, 1.35, 1.25, 0.95, 0.45, 0.08],
        [0.45, 0.55, 0.5, 0.4, 0.25, 0.08],
      ],
      [
        [1.25, 1.2, 0.5, 0.88, 0.42, 0.08],
        [1.05, 1.05, 0.45, 0.78, 0.38, 0.08],
      ],
      [
        [1.35, 1.3, 0.65, 0.5, 0.3, 0.08],
        [0.5, 0.55, 1.1, 0.95, 0.44, 0.08],
      ],
      [
        [0.5, 0.8, 1.2, 1.0, 0.46, 0.08],
        [0.45, 0.75, 1.05, 0.9, 0.42, 0.08],
      ],
    ];
    const CONE = [0.85, 0.95, 0.8, 0.55, 0.28, 0.08];
    const F0 = FAMS[isL ? fam : [0, 2, 4, 5, 6, 3, 4, 2][fam]],
      fk = sub ? 0.3 : (isL ? (hero ? 0.7 : 0.95) : spire ? 0.55 : 0.75) * mix(1, 0.65, young);
    const PR = F0.map((P) => P.map((x, i) => mix(CONE[i], x, fk) * rr(0.92, 1.08)));
    const area6 = (P) => P[0] * 0.5 + P[1] + P[2] + P[3] + P[4] + P[5] * 0.5;
    const norm = Math.pow((area6(CONE) * 2) / (area6(PR[0]) + area6(PR[1])), 0.8);
    const ef = rr(4, 9),
      ep = R() * 6;
    const prof6 = (P, u) => {
      const x = sat(u) * 5,
        i = Math.min(4, x | 0),
        t = x - i;
      return mix(P[i], P[i + 1], t) * (u > 0.9 ? mix(1, 0.4, (u - 0.9) * 10) : 1);
    };
    const env = (u) => {
      u = sat(u);
      return (
        R1 *
        (hero ? 0.9 : 0.95) *
        norm *
        (1 + 0.1 * ragged * Math.sin(u * ef * 1.7 + ep) * (1 - u * 0.6)) *
        0.5 *
        (prof6(PR[0], u) + prof6(PR[1], u))
      );
    };
    const flankK = (u, c) => {
      const p = prof6(PR[0], u),
        q = prof6(PR[1], u);
      return mix(q, p, sat(0.5 + 0.7 * c)) / Math.max(0.05, 0.5 * (p + q));
    };
    const gap0 =
      (isL ? mix(1.1, 1.35, ss(0.25, 0.9, age)) : spire ? 0.95 : 1.2) * uS * rr(0.85, 1.25) * (o.sparse ? 1.2 : 1);
    const lean2 = R() * TAU,
      fr = rr(1.5, 4),
      ecc = (flagged ? 0.9 : o.edge ? 0.35 : rr(0.05, 0.2)) * (isL ? 1 : 0.8);
    const lift1 = !sub && !flagged && !hero && R() < (isL ? 0.45 : 0.3) ? rr(0.08, 0.24) : 0;
    const wins = [],
      nw = Math.round((hero ? rr(1, 2.2) : isL ? rr(1.2, 3) : rr(1, 2.6)) * ragged) + (o.hurt ? 2 : 0);
    for (let i = 0; i < nw; i++)
      wins.push([
        0.12 + (0.65 * (i + R())) / nw,
        (hero ? Math.PI : R() < 0.6 ? Math.PI : 0) + rr(-0.8, 0.8),
        ((rr(0.9, 1.8) * uS) / span) * (o.hurt ? 1.5 : 1),
        rr(0.8, o.hurt ? 1.9 : 1.4),
      ]);
    const open = (u, a) => {
      for (const w of wins) {
        let d = Math.abs(a - w[1]) % TAU;
        if (d > Math.PI) d = TAU - d;
        if (((u - w[0]) / w[2]) ** 2 + (d / w[3]) ** 2 < 1) return true;
      }
      return false;
    };
    const reach = (u, a) => {
      const c = Math.cos(a - aA);
      if (flagged && c < -0.1) return 0;
      return Math.max(0.3, flankK(u, c) * (1 + ecc * (c - 0.2)) + 0.14 * ragged * Math.cos(a - lean2 - u * fr));
    };
    let y = h0 + R() * gap0 * 0.4,
      lead = R() * TAU;
    const topU = 0.84;
    const waist = fam !== 5 && R() < 0.3 * ragged ? rr(0.25, 0.7) : -1,
      wk2 = rr(0.25, 0.5);
    const stripA = Math.PI + rr(-0.6, 0.6),
      strip = o.hurt ? rr(0.45, 0.8) : -1,
      bare = (o.hurt && R() < 0.6) || (isL && !sub && !hero && R() < 0.1) ? rr(0.2, 0.6) : -1;
    const one = (u, a) => (u < strip && Math.cos(a - stripA) > -0.1) || (u < lift1 && Math.cos(a - aA) < -0.2);
    const hold = rr(-1, 1) * (isL ? 0.18 : 0.1) * (hero ? 0.5 : 1);
    while (y < h1) {
      const u = (y - h0) / span;
      if (u > topU) break;
      const e = env(u) * (waist > 0 ? 1 - wk2 * Math.exp(-(((u - waist) / 0.08) ** 2)) : 1);
      const gap =
        gap0 * mix(1.05, 0.55, ss(0.35, 0.95, u)) * (isL ? 0.55 + 1.0 * R() * (0.6 + 0.4 * R()) + 0.1 : rr(0.6, 1.5));
      lead += rr(1.3, 3.3);
      const tiltA = R() * TAU,
        tilt = gap * rr(0.15, isL ? 0.7 : 0.4),
        tk = 1 + gs() * (isL ? 0.2 : 0.18) * ragged,
        ttone = gs() * 0.6;
      const cnt = Math.max(2, Math.round((isL ? 3.9 : 4.8) + e * 0.45 + gs() * (isL ? 1.0 : 0.8)));
      for (let i = 0; i < cnt; i++) {
        const a = lead + ((i + gs() * 0.45) * TAU) / cnt,
          yy = Math.max(0.25, y + tilt * Math.cos(a - tiltA) + gs() * gap * (isL ? 0.4 : 0.2)),
          uu = sat((yy - h0) / span);
        if (open(uu, a) || one(uu, a) || Math.abs(uu - bare) < 0.05) {
          if (R() < 0.4) limb(center(yy), a, Math.max(0.4, env(uu) * rr(0.4, 0.9)), rr(-0.35, 0.1), uu, { dead: true });
          continue;
        }
        if (R() < (isL ? 0.11 : 0.1) * ragged * (1.3 - u) + (o.sparse ? 0.3 : 0)) {
          if (R() < 0.5) limb(center(yy), a, Math.max(0.4, e * rr(0.4, 0.9)), rr(-0.3, 0.1), uu, { dead: true });
          continue;
        }
        let k = tk * reach(uu, a) * (1 + gs() * 0.18 * ragged);
        if (k <= 0) continue;
        const odd = R();
        if (odd < 0.07 * ragged) k *= rr(1.2, 1.35);
        const kc = hero ? 1.3 : 1.6;
        if (k > kc) k = kc + (k - kc) * 0.4;
        const snap = odd > 1 - (isL ? 0.07 : 0.04) * ragged && e > 1;
        if (snap) k *= rr(0.4, 0.6);
        const L = Math.max(0.3, e * k * 1.05);
        const e0 =
          (isL ? mix(0.05, 0.85, uu * uu) : mix(-0.25, 0.45, Math.pow(uu, 1.2))) +
          hold +
          gs() * (isL ? 0.18 : 0.13) * (0.6 + ragged * 0.5) +
          young * 0.15;
        const tn = ttone * 0.7 + gs() * 0.3;
        shelf(center(yy), a, L, e0, uu, tn, isL ? rr(1.0, 1.3) : 1.1, isL ? rr(0.45, 0.75) : 0.6, 1, false);
        if (snap && R() < 0.5) limb(center(yy), a + 0.1, L * 1.5, e0 - 0.2, uu, { dead: true });
        if (L > 1.2 && R() < (isL ? 0.6 : 0.65))
          shelf(
            center(Math.max(0.2, yy + (R() - 0.3) * 0.25 * gap)),
            a + (R() < 0.5 ? 1 : -1) * rr(0.35, 0.7),
            L * rr(0.6, 0.85),
            e0 + 0.05,
            uu,
            tn,
            0.95,
            0.45,
            0,
            false,
          );
      }
      const hi = ss(0.35, 0.85, u),
        nb = Math.round(
          (isL ? (hero ? 3.0 : 2.6) + 3.6 * hi : 2.6 + 3.8 * hi) *
            rr(0.4, 1.5) *
            (o.sparse ? 0.4 : 1) *
            (sub ? 0.6 : 1),
        );
      for (let i = 0; i < nb; i++) {
        const a = R() * TAU;
        const yy = y + gap * rr(0.25, 0.95);
        if (yy >= h1) continue;
        const uu = (yy - h0) / span;
        const r = reach(uu, a);
        if (!r || open(uu, a) || one(uu, a) || Math.abs(uu - bare) < 0.07) continue;
        shelf(
          center(yy),
          a,
          Math.max(0.25, env(uu) * r * ((isL ? rr(0.3, 0.6) : rr(0.3, 0.6)) + 0.25 * hi)),
          (isL ? 0.3 : 0.0) + 0.4 * uu + gs() * 0.2,
          uu,
          ttone - 0.3,
          0.9,
          0.5,
          0,
          true,
        );
      }
      y += gap;
    }
    let a = R() * TAU;
    for (let yy = h0 + span * topU - 0.1; yy < h1; yy += 0.16 * uS * rr(0.7, 1.3)) {
      a += 2.4 + gs() * 0.5;
      const uu = sat((yy - h0) / span),
        r = reach(uu, a);
      if (!r) continue;
      shelf(
        center(yy),
        a,
        Math.max(0.25 + 0.4 * (1 - uu) * uS, env(uu) * r * rr(0.6, 1.4)),
        mix(0.5, 0.9, (uu - topU) / (1 - topU)) * (isL ? 1 : 0.7),
        uu,
        0.3,
        1,
        0.2,
        0,
        true,
      );
    }
    if (!broken && (deadTop === 0 || sub)) {
      const tp = center(h1 - 0.3);
      sh1(tp[0], tp[1], tp[2], 0.02, 0.7 * uS, 0.01, 0.06 * uS + 0.01, 0, 0.3, 0, 0.8, 0, 0);
    }
  }
  function crown(center, h0, h1, R1, scaleW, nWmul) {
    if (sp === 'larch' && H > 3 && hero && scaleW <= 1) return heroCrown(center, h0, h1, R1, false);
    if (sp !== 'pine' && H > 3) return shelfCrown(center, h0, h1, R1, scaleW > 1);
    const span = h1 - h0;
    if (span < 0.2) return;
    const weak = kinkR() < 0.5 ? (0.15 + 0.25 * kinkR()) * ss(0.4, 0.9, age) : 0;
    let dh = S.whorl * mix(0.75, 1.0, sat(H / 20)) * mix(1, 0.55, young) * scaleW * rr(0.9, 1.1);
    let h = h0 + R() * dh * 0.5,
      wi = 0;
    const mature = ss(0.15, 0.65, age);
    const isl = sp === 'larch' || sp === 'pine',
      slim = spire || sp === 'spruce';
    const r0f = R();
    let fam =
      o.fam ??
      (slim
        ? r0f < 0.3
          ? 0
          : r0f < 0.7
            ? 1
            : 4
        : r0f < 0.15
          ? 0
          : 1 + Math.floor(((r0f - 0.15) / 0.85) * (isl ? 4 : 4)));
    if (fam === 3) fam = 0;
    if (sp === 'larch' && fam === 2 && old < 0.6) fam = 0;
    if (scaleW > 1) fam = 1;
    const domed = false;
    const famK =
      [0, 0.25, 0.25, 0.3, 0.4][fam] *
      mix(0.45, 1, mature) *
      (spire ? 0.6 : sp === 'spruce' ? 0.8 : sp === 'pine' ? 1.0 : 1);
    const driftP = rr(0, 6),
      driftF = rr(2.5, 5.5),
      drift = rr(0.18, 0.36) * mix(0.65, 1, mature) * (slim ? 0.75 : 1);
    const pr = (sp === 'pine' && !pineP ? 0.8 : spire ? 0.95 : S.prof) * mix(1, 0.95, mature) * (0.6 + 0.4 * shapeK);
    const shoulder = rr(0.05, 0.25) + 0.1 * crowd;
    const peak = rr(0.25, 0.5),
      dome = rr(2.2, 4.5),
      notch = rr(0.4, 0.65),
      flip = (R(), false);
    const rag = (isl ? 1.15 : 0.95) * mix(0.8, 1, mature) * (o.sparse ? 1.2 : 1);
    const lobes = [];
    const nl = Math.max(3, Math.round(span / (isl ? 2.6 : 3.0) / Math.max(0.7, sc)));
    const duK = Math.min(2, Math.max(0.8, 12 / span));
    for (let i = 0, m = Math.round(nl * 1.5); i < m; i++)
      lobes.push({
        u: (i + R()) / m,
        a: i * 2.4 + R() * 1.5,
        du: rr(0.1, 0.18) * duK,
        da: rr(1.0, 1.7),
        k: rr(0.65, 1.35),
        t: gs(),
        e: gs(),
      });
    const gaps = [];
    const ng = Math.round(mix(1.5, 3.4, mature) * rag * rr(0.7, 1.3) * (sp === 'larch' ? 0.95 : 0.7));
    for (let i = 0; i < ng; i++)
      gaps.push({ u: rr(0.12, 0.82), a: R() * TAU, du: rr(0.05, 0.11) * duK, da: rr(0.9, 1.6) });
    const envOf = (u0) => {
      const u = sat(u0);
      const taperP = Math.pow(1 - u * u * 0.18 * (0.5 + mature) - u * (1 - 0.18 * (0.5 + mature)), pr);
      const cap = 1 - Math.pow(u, dome + 1);
      let alt = taperP;
      if (fam === 1) alt = Math.pow(cap, 0.8) * (0.82 - 0.15 * u);
      else if (fam === 2) {
        const x =
          u < peak
            ? mix(0.55, 1, Math.sin((1.5708 * u) / peak))
            : Math.pow(Math.max(0, 1 - Math.pow((u - peak) / (1 - peak), isl ? 1.8 : 1.7)), 0.75);
        alt = x * 0.98;
      } else if (fam === 3) alt = Math.pow(1 - Math.pow(u, 5), 0.7) * (0.62 + 0.4 * Math.sin(u * 2.0));
      else if (fam === 4) {
        const st = ss(notch - 0.12, notch + 0.12, u);
        alt =
          flip && sp !== 'larch'
            ? mix(0.62, 1.0, st) * Math.pow(1 - Math.pow(u, 4), 0.8)
            : mix(1.05, 0.6, st) * Math.pow(Math.max(0, 1 - Math.pow(u, slim ? 1.8 : 3)), 0.8);
      }
      return Math.max(0, mix(taperP, alt, famK)) * (0.6 + 0.4 * ss(-0.05, 0.1 + shoulder, u));
    };
    const envAt = (u, az) => {
      const c1 = Math.cos(az - driftP + u * driftF);
      return R1 * envOf(u + 0.08 * c1 * mature * (1 - u));
    };
    const field = (list, u, az, w) => {
      let s = 0;
      for (const g of list) {
        let d = Math.abs(az - g.a) % TAU;
        if (d > Math.PI) d = TAU - d;
        const x = (u - g.u) / g.du,
          y = d / g.da;
        s = Math.max(s, Math.exp(-(x * x + y * y)) * (w ? g.k : 1));
      }
      return s;
    };
    const tierK = sp === 'larch' && !flagged ? mix(0.5, 1.15, mature) * rr(0.8, 1.1) : sp === 'pine' ? 0 : 0.6 * mature;
    const tierH = dh * (sp === 'larch' ? rr(2.0, 3.0) : rr(2.2, 3.5)),
      tierP = rr(0, 6),
      tierS = rr(1.5, 3.5);
    while (h < h1 - dh * 0.3) {
      const u = (h - h0) / span;
      const band = Math.sin(u * gapF1 + gapP) * 0.6 + Math.sin(u * gapF2 + gapP2) * 0.4;
      const env = R1 * envOf(u);
      const dA = driftP + u * driftF;
      const nb = Math.max(2, Math.round(rr(S.nW[0] - 0.4, S.nW[1] + 0.4) * nWmul));
      const az0 = R() * TAU;
      for (let b = 0; b < nb; b++) {
        const az = az0 + ((b + rr(-0.4, 0.4)) / nb) * TAU;
        const tph = (((h - h0) / tierH) * (1 + 0.25 * u) + 0.3 * Math.cos(az - tierP - u * tierS) + 4) % 1;
        const lead = tph < 0.55,
          tk = Math.min(1, tierK) * (1 - 0.6 * ss(0.65, 0.95, u));
        if (sp === 'larch' && !lead && R() < 0.35 * tk) continue;
        const lb = field(lobes, u, az, 1),
          gp = field(gaps, u, az, 0);
        if (R() < 0.03 + (sp === 'pine' ? 0 : irr * 0.4) + (isl ? 0.85 : 0.6) * ss(0.35, 0.8, gp)) continue;
        const hb = h + gs() * S.jit * dh;
        const c = Math.cos(az - aA);
        let k = 1 + asym * c * (flagged ? 0.8 : 0.6) + (flagged ? 0 : drift * Math.cos(az - dA));
        if (flagged && c < 0.1 && R() < 0.85) continue;
        if (o.edge && c < -0.4 && R() < 0.4) continue;
        k *= 1 + gs() * (irr + 0.08) * 0.55 + band * irr * 0.3 + (lb - 0.55) * 0.6 * rag * (1 - 0.4 * ss(0.85, 1, u));
        if (tk > 0) k *= mix(1, lead ? 1.12 : rr(0.55, 0.85), tk);
        let L = Math.max(0.25 * sc + 0.1, envAt(u, az) * Math.max(0.35, Math.min(1.6, k)));
        let lt = 0,
          tilt = 0;
        for (const g of lobes) {
          const x = (u - g.u) / g.du;
          if (Math.abs(x) < 1.2) {
            const q = Math.cos(az - g.a) * (1 - Math.abs(x) / 1.2);
            lt += g.t * q;
            tilt += g.e * q;
          }
        }
        let heavy = 0;
        if (old > 0.3 && u < 0.6 && R() < 0.06 * old && sp !== 'spruce') {
          heavy = 1;
          L *= 1.2;
        } else if (!flagged && u > 0.1 && u < 0.8 && kinkR() < 0.11 * (0.3 + mature)) {
          L *= 1.25 + 0.2 * kinkR();
        }
        const e0 =
          mix(S.up0, S.up1, Math.pow(u, sp === 'larch' ? 1.7 : 1.3)) +
          gs() * (0.1 + (sp === 'larch' ? 0.2 : 0.16) * mature) +
          young * 0.12 +
          (sp === 'larch' ? clampT(tilt) * 0.12 : tilt * 0.2) * rag;
        if (sp !== 'larch' && gp > 0.3) L *= 0.8;
        if (!flagged && !o.edge && weak > 0) {
          const w8 = Math.cos(az - kinkA);
          if (w8 > 0.5) L *= 1 - weak * (w8 - 0.5) * 2 * Math.sin(Math.PI * sat((u - 0.15) / 0.6));
        }
        const isDead =
          (o.sparse && R() < 0.3) ||
          (u < (sp === 'larch' ? 0.3 : 0.2) && R() < (0.02 + 0.09 * old + 0.08 * crowd) * (1 - young));
        const lo2 = {
          heavy,
          dead: isDead && L > 0.6,
          tone: lt * 0.7,
          fill:
            (sp === 'larch' ? mix(0.8, 1.15, ss(0, 0.4, u)) * mix(1, 0.9, ss(0.7, 1, u)) : mix(0.95, 1.1, u)) *
            (1 - 0.4 * gp) *
            (isl ? mix(1, 0.8 + 0.5 * lb, rag) : 1),
          mass: mix(1, isl ? 0.65 + 0.6 * lb : 0.75 + 0.45 * lb, rag),
          inner: heavy ? -0.1 : Math.max(0, 0.8 - lb) * 0.25 * rag,
        };
        if (sp === 'larch' && u < 0.6 && R() < 0.1 * mature) {
          lo2.fill *= 0.6;
          lo2.inner = 0.18;
        }
        if (tk > 0 && lead) {
          lo2.mass *= 1 + 0.2 * tk;
          lo2.fill += 0.2 * tk;
        }
        limb(center(hb), az, L, e0 - heavy * 0.1, u, lo2);
        if (tk > 0.3 && lead && !lo2.dead && R() < 0.6 * tk)
          limb(center(hb + dh * 0.3), az + (R() < 0.5 ? 0.5 : -0.5), L * rr(0.7, 0.9), e0 + 0.08, u, {
            ...lo2,
            heavy: 0,
            thin: 0.7,
          });
      }
      {
        const ni = sp === 'larch' ? (u > 0.45 ? 2 : 1) : sp === 'pine' ? 0 : 1;
        for (let b = 0; b < ni; b++) {
          const az = R() * TAU;
          if (flagged && Math.cos(az) < 0) continue;
          if (field(gaps, u, az, 0) > 0.5) continue;
          limb(
            center(h + R() * dh),
            az,
            Math.max(0.2, env * rr(0.35, 0.6)),
            mix(S.up0, S.up1, u) + 0.1 + gs() * 0.15,
            u,
            { fill: sp === 'larch' ? 0.8 : 0.95, thin: 0.6, inner: sp === 'larch' ? 0 : -0.15 },
          );
        }
      }
      if (sp === 'fir' || sp === 'spruce') {
        const c8 = center(h + dh * 0.6),
          az = kinkR() * TAU,
          l8 = Math.max(0.25, Math.min(0.8, env * 0.6)),
          li = 0;
        spray(
          c8[0] - Math.cos(az) * l8 * 0.3,
          c8[1] + 0.15,
          c8[2] - Math.sin(az) * l8 * 0.3,
          Math.cos(az) * l8,
          -l8 * 0.8,
          Math.sin(az) * l8,
          0.09 * Math.max(0.6, sc) + l8 * 0.2,
          0,
          S.kind,
          li,
          -0.3,
          0.1,
          0.7,
        );
      }
      h += dh * rr(0.55, 1.6) * mix(1, 1.05, old) * mix(1, 0.7, u);
      wi++;
    }
    const tp = center(h1 - 0.5 * sc);
    if (!broken || h1 < H - 0.5)
      if (deadTop === 0) spray(tp[0], tp[1], tp[2], 0.02, 0.9 * sc, 0.01, 0.06 * sc + 0.02, 0, S.kind, 0, 0.3, 0);
  }
  const h0 = cb * Hf,
    h1 = Math.min(H, Hf * (1 - deadTop));
  const tp = [];
  const NT = H > 8 ? 14 : 8;
  tp.push([0, -0.8, 0, tr(0) * 1.15]);
  for (let i = 0; i <= NT; i++) {
    const h = H * Math.pow(i / NT, 1.5);
    const c = tc(h);
    tp.push([c[0], h, c[2], i === NT && !broken ? 0.005 : tr(h) * (broken && i === NT ? 0.8 : 1)]);
  }
  trunks.push({ pts: tp, dead: 0, deadFrom: deadTop > 0 ? h1 : 1e9 });
  crown(tc, h0, h1, Lmax, 1, 1);
  if (
    (broken && R() < 0.3) ||
    (old > 0.5 && sp === 'pine' && pineP) ||
    (o.fork ?? (o.hurt ? R() < 0.3 : old > 0.5 && sp === 'larch' && R() < 0.1))
  ) {
    const nl = pineP ? 2 : 1;
    for (let i = 0; i < nl; i++) {
      const hs = h0 + (h1 - h0) * rr(0.3, 0.5),
        c0 = tc(hs),
        az = aA + rr(-1, 1) * (o.face ? 0.4 : 1) + i * 3,
        len = Math.min(H - hs, (h1 - h0) * rr(0.35, 0.6)) * 0.95;
      const off = Lmax * rr(0.45, 0.6);
      if (len < 1.5) continue;
      const cc = (h) => {
        const t = sat((h - hs) / len),
          r = off * Math.sin(1.5708 * Math.min(1, t * 2.6));
        return [c0[0] + Math.cos(az) * r, h, c0[2] + Math.sin(az) * r];
      };
      const pl = [];
      const rb = tr(hs) * 0.42;
      for (let j = 0; j <= 10; j++) {
        const f = Math.pow(j / 10, 1.4),
          c = cc(hs + len * f);
        pl.push([c[0], c[1], c[2], Math.max(0.01, rb * (1 - f * 0.97))]);
      }
      trunks.push({ pts: pl, dead: 0, deadFrom: 1e9, sub: 1 });
      crown(cc, hs + len * 0.22, hs + len, Lmax * 0.5, 1.1, 0.75);
    }
  }
  if (h0 > 1.5) {
    const zb = Math.max(0.8, h0 - Hf * rr(0.12, 0.35));
    const nd = Math.floor((h0 - zb) / (S.whorl * 0.8));
    for (let i = 0; i < nd; i++) {
      const h = rr(zb, h0),
        t = (h - zb) / (h0 - zb + 1e-3);
      for (let b = 0; b < 2; b++)
        if (R() < 0.15 + 0.45 * t)
          limb(tc(h), R() * TAU, Math.max(0.3, Lmax * rr(0.2, 0.75) * (0.4 + 0.6 * t)), rr(-0.45, -0.05), 0, {
            dead: true,
          });
    }
    const ns = Math.floor(zb * (sp === 'spruce' || sp === 'fir' ? 1.6 : 0.8));
    for (let i = 0; i < ns; i++) {
      const h = rr(1.2, Math.max(1.3, zb)),
        c = tc(h),
        az = R() * TAU,
        l = rr(0.2, 0.9) * sc + tr(h);
      wood(c[0], h, c[2], Math.cos(az) * l, -l * rr(0, 0.4), Math.sin(az) * l, 0.018 * sc + 0.005, K.DEAD, 0, 0, 0);
    }
    if (sp === 'larch' && old > 0.5 && R() < 0.4) {
      const ne = Math.floor(rr(1, 4));
      for (let i = 0; i < ne; i++) {
        const h = rr(Math.max(2.5, h0 * 0.45), h0),
          az = aA + gs(),
          c = tc(h);
        limb(c, az, rr(0.5, 1.1), rr(-0.1, 0.3), 0.1, { fill: 1.1 });
      }
    }
  }
  if (deadTop > 0)
    for (let h = h1; h < H - 0.6; h += 0.45)
      limb(tc(h), R() * TAU, rr(0.4, 1.2) * (1 - (h - h1) / (H - h1)) + 0.2, 0.2, 0.8, { dead: true });
  if (broken) {
    const c = tc(H),
      r = tr(H);
    for (let i = 0; i < 5; i++) {
      const a = R() * TAU;
      wood(
        c[0] + Math.cos(a) * r * 0.6,
        H - 0.1,
        c[2] + Math.sin(a) * r * 0.6,
        gs() * 0.05,
        rr(0.2, 0.9) * (0.5 + r * 3),
        gs() * 0.05,
        r * 0.35,
        K.DEAD,
        0,
        0,
        0,
      );
    }
  }
  {
    const m = tc(h0 + (h1 - h0) * 0.45),
      hm = Math.max(1, m[1]),
      kx = m[0] / hm,
      kz = m[2] / hm,
      f = out.f;
    for (let i = 0; i < out.n * SF; i += SF) {
      const y = Math.max(0, f[i + 1]);
      f[i] -= kx * y;
      f[i + 2] -= kz * y;
      f[i + 3] -= kx * f[i + 4];
      f[i + 5] -= kz * f[i + 4];
    }
    for (const T of trunks)
      for (const p of T.pts)
        if (p[1] > 0) {
          p[0] -= kx * p[1];
          p[2] -= kz * p[1];
        }
    for (const l of limbs) {
      l.x -= kx * l.y;
      l.z -= kz * l.y;
    }
    res.leanK = [kx, kz];
  }
  res.r0 = r0;
  res.Lmax = Lmax;
  res.crownBase = h0;
  res.crownTop = h1;
  res.fullK = fullK;
  return res;
}
function growSnag(o, R, res) {
  const rr = (a, b) => a + (b - a) * R();
  const { out, limbs, trunks } = res,
    H = o.H,
    ch = o.form === 'charred';
  limbs.push({ x: 0, y: 0, z: 0, len: 1, phase: 0, freq: 1 });
  const cut = o.form === 'normal' ? 1 : ch ? rr(0.6, 1) : rr(0.5, 0.75);
  const Hf = H / cut,
    r0 = Hf * (cut < 1 ? 0.012 : 0.014) * rr(0.9, 1.2);
  const la = rr(0, 6),
    lean = rr(0.01, 0.1);
  const tc = (h) => [Math.cos(la) * lean * h + 0.05 * Math.sin(h), h, Math.sin(la) * lean * h];
  const tr = (h) => r0 * Math.pow(1 - sat(h / Hf), 0.8) * (1 + 0.5 * Math.exp(-Math.max(h, 0) / 1)) + 0.01;
  const tp = [[0, -0.8, 0, tr(0) * 1.15]];
  for (let i = 0; i <= 12; i++) {
    const h = H * Math.pow(i / 12, 1.4),
      c = tc(h);
    tp.push([c[0], h, c[2], tr(h)]);
  }
  trunks.push({ pts: tp, dead: 1, char: ch ? 1 : 0, deadFrom: -9 });
  const n = Math.floor(H * (ch ? 2.0 : 4.2) * (o.var % 4 === 2 ? 0.6 : 1));
  for (let i = 0; i < n; i++) {
    const u = rr(0.2, 0.97),
      h = u * H,
      c = tc(h);
    let az = R() * TAU,
      e = rr(-0.4, 0.15) + 0.3 * ss(0.7, 1, u);
    const L = Hf * 0.15 * rr(0.3, 1) * (1.25 - u * 1.0);
    let [x, y, z] = c;
    const w0 = Math.min(tr(h) * 0.7, 0.03 + L * 0.03);
    for (let k = 0; k < 3; k++) {
      const l = L / 3,
        dx = Math.cos(az) * Math.cos(e) * l,
        dy = Math.sin(e) * l,
        dz = Math.sin(az) * Math.cos(e) * l;
      out.add(x, y, z, dx, dy, dz, w0 * (1 - k * 0.3), 0, K.DEAD, 0, R(), 0, 0);
      x += dx;
      y += dy;
      z += dz;
      if (!ch && k > 0 && R() < 0.7) {
        const a2 = az + rr(-1.2, 1.2),
          l2 = l * rr(0.5, 1.2);
        out.add(x, y, z, Math.cos(a2) * l2, rr(-0.5, 0.3) * l2, Math.sin(a2) * l2, w0 * 0.5, 0, K.DEAD, 0, R(), 0, 0);
      }
      az += rr(-0.3, 0.3);
      e += rr(-0.2, 0.3);
    }
  }
  if (cut < 1) {
    const c = tc(H),
      r = tr(H);
    tp.push([c[0] + r * 0.4, H + r * 2.5, c[2], r * 0.25]);
    for (let i = 0; i < 6; i++) {
      const a = R() * TAU;
      out.add(
        c[0] + Math.cos(a) * r * 0.6,
        H - 0.15,
        c[2] + Math.sin(a) * r * 0.6,
        rr(-0.05, 0.05),
        rr(0.3, 1.4),
        rr(-0.05, 0.05),
        r * 0.35,
        0,
        K.DEAD,
        0,
        R(),
        0,
        0,
      );
    }
  }
  res.r0 = r0;
  res.Lmax = 1;
  res.crownBase = 0;
  res.crownTop = H;
  return res;
}
function growLog(o, R, res) {
  const rr = (a, b) => a + (b - a) * R();
  const { out, limbs, trunks } = res,
    H = o.H,
    ch = o.form === 'charred';
  limbs.push({ x: 0, y: 0, z: 0, len: 1, phase: 0, freq: 1 });
  const r0 = Math.min(0.45, 0.08 + H * 0.025) * rr(0.8, 1.3);
  const tp = [],
    wob = rr(-0.3, 0.3);
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    tp.push([(t - 0.5) * H, r0 * 0.7, Math.sin(t * 3) * wob, r0 * (1 - 0.4 * t)]);
  }
  trunks.push({ pts: tp, dead: 1, char: ch ? 1 : 0, deadFrom: -9, log: 1 });
  const n = Math.floor(H * 1.5);
  for (let i = 0; i < n; i++) {
    const t = R(),
      a = rr(-0.3, 3.4),
      l = rr(0.15, 0.9),
      r = r0 * (1 - 0.4 * t);
    out.add(
      (t - 0.5) * H,
      r0 * 0.7 + Math.sin(a) * r * 0.8,
      Math.sin(t * 3) * wob + Math.cos(a) * r * 0.8,
      l * 0.4,
      Math.sin(a) * l,
      Math.cos(a) * l,
      0.02 + l * 0.015,
      0,
      K.DEAD,
      0,
      R(),
      0,
      0,
    );
  }
  for (const sgn of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const r = sgn < 0 ? r0 : r0 * 0.6,
        a = R() * TAU;
      out.add(
        sgn * (H / 2 - 0.1),
        r0 * 0.7 + Math.sin(a) * r * 0.6,
        Math.sin(sgn < 0 ? 0 : 3) * wob + Math.cos(a) * r * 0.6,
        sgn * rr(0.2, 0.7),
        rr(-0.05, 0.05),
        rr(-0.05, 0.05),
        r * 0.3,
        0,
        K.DEAD,
        0,
        R(),
        0,
        0,
      );
    }
  res.r0 = r0;
  res.Lmax = r0;
  res.crownBase = 0;
  res.crownTop = 1;
  return res;
}
