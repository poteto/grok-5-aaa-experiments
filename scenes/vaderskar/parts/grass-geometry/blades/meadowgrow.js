import { rng, gauss, clamp, sat, mix } from './noise.js';
import {
  TILE,
  M_BLADE,
  M_CULM,
  M_HEAD,
  M_NEEDLE,
  M_THATCH,
  M_BRONZE,
  M_STALK,
  M_GLUME,
  M_RUSSET,
  M_AWN,
  M_LEAF,
  M_YOUNG,
  M_BROAD,
} from './swardfmt.js';
export const TAU = 6.283185307;

export class Grower {
  constructor(seed, wrap = 0) {
    this.R = rng(seed);
    this.F = [];
    this.P = new Float32Array(27);
    this.wrap = wrap;
    this.grp = 0;
    this.base = null;
  }
  push(p, w, o) {
    const R = this.R;
    if (this.wrap) {
      const W = this.wrap,
        ox = -Math.floor(p[0] / W) * W,
        oz = -Math.floor(p[2] / W) * W;
      if (ox || oz)
        for (let i = 0; i < 12; i += 3) {
          p[i] += ox;
          p[i + 2] += oz;
        }
    }
    const f = {
      p,
      w,
      mat: o.mat ?? M_LEAF,
      age: o.age ?? 0,
      tone: o.tone ?? 1,
      roll: o.roll ?? R(),
      twist: o.twist ?? (R() - 0.5) * 3,
      burn: o.burn ?? 0,
      flex: o.flex ?? 1,
      pri: o.pri ?? 1,
      sky: [1, 1, 1],
      grp: o.grp ?? this.grp,
      base: this.base,
    };
    this.F.push(f);
    return f;
  }
  add(P, w, o) {
    const p = new Float32Array(12);
    for (let a = 0; a < 3; a++) {
      const A = P[a],
        D = P[24 + a];
      const B = P[6 + a] + (P[9 + a] - P[6 + a]) * (2 / 3),
        C = P[15 + a] + (P[18 + a] - P[15 + a]) * (1 / 3);
      p[a] = A;
      p[9 + a] = D;
      p[3 + a] = (-5 * A + 18 * B - 9 * C + 2 * D) / 6;
      p[6 + a] = (2 * A - 9 * B + 18 * C - 5 * D) / 6;
    }
    return this.push(p, w, o);
  }
  seg(a, b, c, w, o) {
    const p = new Float32Array(12);
    for (let i = 0; i < 3; i++) {
      p[i] = a[i];
      p[3 + i] = a[i] + ((b[i] - a[i]) * 2) / 3;
      p[6 + i] = c[i] + ((b[i] - c[i]) * 2) / 3;
      p[9 + i] = c[i];
    }
    return this.push(p, w, o);
  }
  line(x, y, z, az, tilt, bend, len, curl = 0, kink = 0, kinkAt = 4, pw = 1.3, floor = 0.004) {
    const P = this.P,
      ds = len / 8;
    P[0] = x;
    P[1] = y;
    P[2] = z;
    for (let k = 0; k < 8; k++) {
      const t = (k + 0.5) / 8;
      let a = tilt + bend * Math.pow(t, pw);
      if (kink && k >= kinkAt) a += kink;
      a = clamp(a, -0.6, 2.8);
      const s = Math.sin(a) * ds;
      x += s * Math.cos(az);
      z += s * Math.sin(az);
      y += Math.cos(a) * ds;
      az += curl / 8;
      if (y < floor) y = floor;
      P[k * 3 + 3] = x;
      P[k * 3 + 4] = y;
      P[k * 3 + 5] = z;
    }
    return P;
  }
}
export const pt = (P, k) => [P[k * 3], P[k * 3 + 1], P[k * 3 + 2]];
const ad = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const sb = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const dv = (az, t) => [Math.sin(t) * Math.cos(az), Math.cos(t), Math.sin(t) * Math.sin(az)];
const along = (P, t) => {
  const q = clamp(t, 0, 1) * 8,
    k = Math.min(7, q | 0),
    u = q - k;
  return [0, 1, 2].map((i) => P[k * 3 + i] + (P[k * 3 + 3 + i] - P[k * 3 + i]) * u);
};
const quad = (a, b, c, t) => {
  const u = 1 - t;
  return [0, 1, 2].map((i) => u * u * a[i] + 2 * u * t * b[i] + t * t * c[i]);
};

export function head(S, P, kind, hl, len, o) {
  const R = S.R,
    rich = o.rich ?? 0,
    wk = o.wk ?? 1,
    flex = o.flex ?? 1;
  const t0 = clamp(1 - hl / len, 0.4, 0.95);
  const at = (u) => along(P, t0 + (1 - t0) * u),
    dir = (u) => nm(sb(at(Math.min(1, u + 0.1)), at(Math.max(0, u - 0.1))));
  const az0 = R() * TAU,
    lean = o.az ?? az0;
  const H = (p, m, e, w, mat, pri = 0.8, da = 0) =>
    S.seg(p, m, e, w * wk, {
      mat,
      age: (o.age ?? 0) + da + (R() - 0.5) * 0.12,
      tone: (o.tone ?? 1) * (0.85 + 0.3 * R()),
      flex,
      pri,
      twist: 0,
    });
  const mat = o.mat ?? (kind === 'bent' ? M_BRONZE : kind === 'spike' ? (o.russet ? M_RUSSET : M_HEAD) : M_GLUME);
  const mat2 = o.mat2 ?? mat,
    mix2 = o.mix2 ?? 0;
  const pick = () => (mix2 && R() < mix2 ? mat2 : mat);
  if (kind === 'spike') {
    const a = at(0),
      m = at(0.5),
      b = at(1),
      w = o.sw ?? 0.0026;
    H(a, m, b, w, mat, 0.5);
    const n = Math.round(2 + 10 * rich);
    for (let i = 0; i < n; i++) {
      const u = 0.08 + (0.88 * i) / n,
        p = at(u),
        d = dir(u),
        q = dv(az0 + i * 2.4, 1.57);
      const e = ad(ad(p, d, hl * 0.2), q, w * wk * 1.5 + 0.004);
      H(p, ad(ad(p, d, hl * 0.1), q, w * wk * 1.4), e, rich > 0.3 ? 0.0007 : 0.0014, rich > 0.3 ? M_AWN : mat, 1.3);
    }
  } else if (kind === 'oat') {
    const sl = o.sl ?? 0.017,
      sw = o.sw ?? 0.0012,
      open = o.open ?? 0.4,
      droop = o.droop ?? 0.5,
      side = o.side ?? 0.6;
    if (rich > 0.25) {
      const nodes = Math.round(6 + 3 * rich + R() * 1.5);
      for (let i = 0; i < nodes; i++) {
        const u = ((i + R() * 0.5) / nodes) * 0.9,
          p = at(u),
          d = dir(u);
        const nb = u > 0.7 ? 1 + (R() < 0.6) : 2 + (R() < 0.8 * rich);
        const env = Math.sin(Math.PI * (0.28 + 0.72 * u)) * (1.15 - 0.5 * u);
        for (let b = 0; b < nb; b++) {
          const az = R() < side ? lean + gauss(R) * 1.0 : az0 + i * 2.1 + b * 2.6 + gauss(R) * 0.5;
          const q = dv(az, 1.57),
            bl = hl * open * env * (b ? 0.55 + 0.4 * R() : 0.8 + 0.45 * R());
          const rise = 0.7 + 0.5 * R();
          const m = ad(ad(p, d, bl * rise), q, bl * 0.45),
            e = ad(ad(p, d, bl * (rise + 0.25)), q, bl);
          e[1] -= bl * droop * (0.5 + R());
          H(p, m, e, 0.0004, o.bmat ?? M_AWN, 1.5);
          const ns = Math.max(1, Math.round((bl / (sl * 0.95)) * (0.7 + 0.6 * R()) * (0.6 + 0.5 * rich)));
          for (let j = 0; j < Math.min(ns, 4); j++) {
            const tq = 1 - j * (0.65 / Math.max(ns, 2)) * (0.8 + 0.4 * R());
            const s = quad(p, m, e, tq),
              tg = nm(sb(quad(p, m, e, Math.min(1, tq + 0.05)), quad(p, m, e, tq - 0.15)));
            const dd = nm([tg[0] + gauss(R) * 0.45, tg[1] + gauss(R) * 0.35 - droop * 0.5, tg[2] + gauss(R) * 0.45]);
            const l = sl * (0.75 + 0.5 * R()),
              tip = ad(s, dd, l);
            H(s, ad(s, dd, l * 0.5), tip, sw * (0.8 + 0.4 * R()), pick(), j ? 1.0 : 0.5, (u - 0.5) * 0.1);
            if (rich > 0.6 && R() < 0.35) {
              const a2 = nm([dd[0] + q[0] * 0.6, dd[1] + 0.2, dd[2] + q[2] * 0.6]);
              H(ad(s, dd, l * 0.5), tip, ad(tip, a2, l * 0.6), 0.00035, M_AWN, 2);
            }
          }
        }
      }
    } else {
      const nb = 6;
      for (let i = 0; i < nb; i++) {
        const u = ((i + R() * 0.7) / nb) * 0.9,
          p = at(u),
          d = dir(u);
        const q = dv(R() < side ? lean + gauss(R) * 1.1 : az0 + i * 2.4, 1.57),
          r = hl * open * 0.6 * (1 - 0.7 * u) * (0.5 + 0.8 * R());
        const s = ad(ad(p, d, hl * 0.12), q, r),
          dd = nm(ad(ad(d, q, 0.6), [0, -1, 0], 0.3 * droop)),
          l = sl * 1.5;
        H(s, ad(s, dd, l * 0.5), ad(s, dd, l), sw * 1.5, mat, i % 3 ? 0.9 : 0.4);
      }
    }
    const p = at(0.93),
      d = dir(0.95);
    H(p, ad(p, d, sl * 0.5), ad(p, d, sl), sw, mat, 0.6);
  } else if (kind === 'bent') {
    const nb = Math.round(6 + 12 * rich);
    for (let i = 0; i < nb; i++) {
      const u = (i / nb) * 0.9,
        p = at(u),
        d = dir(u),
        q = dv(az0 + i * 2.4 + R() * 0.6, 1.57);
      const r = hl * (o.open ?? 0.42) * Math.sin(Math.PI * (0.3 + 0.65 * u)) * (0.7 + 0.5 * R());
      const m = ad(ad(p, d, hl * 0.3), q, r * 0.55),
        e = ad(ad(p, d, hl * 0.25), q, r);
      e[1] -= r * 0.25;
      if (rich > 0.25) {
        H(p, m, e, 0.0004, M_AWN, 1.5);
        const ns = 2 + Math.round(3 * rich);
        for (let j = 0; j < ns; j++) {
          const s = quad(p, m, e, 0.45 + (0.55 * (j + 1)) / ns),
            dd = nm(ad(sb(e, m), [gauss(R), gauss(R) * 0.5, gauss(R)], 0.02)),
            l = (o.sl ?? 0.01) * (0.8 + 0.5 * R());
          H(s, ad(s, dd, l / 2), ad(s, dd, l), o.sw ?? 0.0011, pick(), j ? 1 : 0.5);
        }
      } else {
        const s = quad(p, m, e, 0.5);
        H(s, quad(p, m, e, 0.75), e, (o.sw ?? 0.0012) * 1.4, mat, i % 3 ? 1.1 : 0.5);
      }
    }
  } else if (kind === 'cock') {
    for (let i = 0; i < 4; i++) {
      const u = i * 0.24,
        p = at(u),
        d = dir(u),
        q = dv(lean + (i % 2 ? 0.7 : -0.5), 1.57),
        r = hl * 0.3 * (1 - i * 0.28);
      const s = ad(ad(p, d, hl * 0.18), q, r);
      if (rich > 0.25 && i < 2) H(p, ad(ad(p, d, hl * 0.1), q, r * 0.5), s, 0.0007, M_CULM, 1.2);
      const n = rich > 0.25 ? 5 : 1;
      for (let j = 0; j < n; j++) {
        const dd = nm(ad(d, [gauss(R), gauss(R), gauss(R)], n > 1 ? 0.5 : 0.1)),
          l = hl * 0.24;
        H(s, ad(s, dd, l / 2), ad(s, dd, l), n > 1 ? 0.002 : 0.0035, pick(), j ? 1 : 0.5);
      }
    }
  }
}

export function culm(S, x, y, z, az, len, o) {
  const R = S.R;
  const tilt = (o.tilt ?? 0.1) * (0.4 + 1.2 * R()),
    bend = (o.bend ?? 0.4) * (0.5 + R());
  const P = Float32Array.from(
    S.line(
      x,
      y - 0.01,
      z,
      az,
      tilt,
      bend,
      len,
      gauss(R) * 0.3,
      R() < (o.kink ?? 0.03) ? 0.9 : 0,
      4,
      o.pw ?? 2.0,
      y + 0.004,
    ),
  );
  const age = (o.age ?? 0.1) + (R() - 0.5) * 0.12,
    tone = (o.tone ?? 1) * (0.9 + 0.2 * R()),
    flex = o.flex ?? 1;
  S.add(P, (o.w ?? 0.0011) * (o.wk ?? 1), { mat: M_CULM, age, tone, pri: 0.4, flex, twist: 0 });
  head(S, P, o.kind, o.hl * (0.8 + 0.4 * R()), len, { ...o, age: age + (o.hage ?? 0), tone, az });
  if (o.leaf && R() < o.leaf) {
    const q = along(P, 0.25 + 0.2 * R());
    S.add(
      S.line(
        q[0],
        q[1],
        q[2],
        az + 1 + R() * 3.5,
        0.4,
        1.2 + 0.7 * R(),
        len * (0.28 + 0.15 * R()),
        0.4,
        0,
        4,
        1.4,
        y + 0.004,
      ),
      o.lw ?? 0.0028,
      { age: age - 0.15, burn: 0.5 * R(), tone, flex: 0.99, pri: 1.2 },
    );
  }
  return P;
}
