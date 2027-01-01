//
//
import { rng, gn, tg } from './fnoise.js';
import { sat, ss } from './noise.js';

//
let JAG = null;
function jag() {
  if (JAG) return JAG;
  const R = rng(911);
  JAG = new Float32Array(4096);
  let v = 0,
    t = 0,
    s = 0;
  for (let i = 0; i < 4096; i++) {
    if (t-- <= 0) {
      t = 3 + ((R() * 12) | 0);
      const to = (R() - 0.5) * 2 - (R() < 0.18 ? 1.5 + R() * 1.5 : 0);
      s = (to - v) / (t + 1);
    }
    v += s;
    JAG[i] = v;
  }
  return JAG;
}
const J = (i) => JAG[((i | 0) + 8192) & 4095];

//
export function enrich(C, o) {
  jag();
  const { w, h, t, W, H, hgt, age, tone, crack, jd } = C,
    N = w * h;
  const R = rng(o.seed * 7 + 13),
    rr = (a, b) => a + (b - a) * R(),
    G = () => (R() + R() + R() + R() - 2) * 1.7;
  const area = o.area;
  const scars = [];
  //
  const pick = () => {
    let x = R() * W,
      y = R() * H;
    if (scars.length && R() < 0.45) {
      const q = scars[(R() * scars.length) | 0],
        a = R() * 6.283,
        d = q[2] * rr(0.6, 1.5);
      x = q[0] + Math.cos(a) * d;
      y = q[1] + Math.sin(a) * d;
      if (o.inside(x, y)) return [x, y];
    }
    for (let i = 0; i < 12 && !o.inside(x, y); i++) {
      x = R() * W;
      y = R() * H;
    }
    return [x, y];
  };
  //
  //
  const pickJ = () => {
    let p = pick();
    if (o.dens)
      for (let i = 0; i < 3; i++) {
        const q = pick();
        if (o.dens(q[0], q[1]) > o.dens(p[0], p[1])) p = q;
      }
    return p;
  };
  const runs = [];
  if (o.long) {
    const nl = Math.floor((o.long * Math.sqrt(area)) / 6 + R());
    //
    for (let m = 0; m < nl; m++) {
      const a = o.sets[0][0] + G() * 0.04,
        dx = Math.cos(a),
        dy = Math.sin(a),
        [x, y] = pickJ(),
        tot = rr(5, 9),
        sg = R() < 0.5 ? 1 : -1,
        tail = rr(1.2, 2.2);
      let s = -tot / 2,
        off = 0;
      while (s < tot / 2) {
        const len = rr(1.0, 2.6),
          c = s + len / 2;
        off = Math.max(-0.5, Math.min(0.5, off + G() * 0.18));
        runs.push({
          a: a + G() * 0.03,
          x: x + dx * c - dy * off,
          y: y + dy * c + dx * off,
          len: len + 0.3,
          wt: rr(0.3, 1),
          k: rr(0.6, 1.6),
          sg,
          tail: tail * rr(0.8, 1.2),
        });
        s += len * rr(0.85, 1.15);
      }
    }
  }
  const joints = () => {
    const nj = Math.floor((o.joints * Math.sqrt(area)) / 3.2 + R());
    for (let m = 0; m < nj + runs.length; m++) {
      const U = runs[m - nj];
      const si = U ? 0 : R() < 0.75 ? 0 : 1,
        a = U ? U.a : o.sets[si][0] + G() * (si ? 0.08 : 0.05),
        dx = Math.cos(a),
        dy = Math.sin(a);
      const [ox, oy] = U ? [U.x, U.y] : pickJ();
      const len = U ? U.len : Math.min(si ? 1.6 : 4, (1.2 + 0.2 * o.calm) * Math.pow(1 - R() * 0.9, -0.55)),
        wt = U ? U.wt : Math.pow(R(), 1.2);
      const stp = (si ? 0.6 : 1) * (0.028 + 0.045 * wt) * o.deep * (U ? U.k : 1),
        tail = U ? U.tail : rr(0.6, 1.6),
        sg = U ? U.sg : R() < 0.5 ? 1 : -1,
        ph = R() * 100;
      const open = R() < 0.2 + 0.35 * wt ? rr(0.006, 0.018) * (0.6 + wt) : 0;
      const tn = Math.ceil(len / t) + 2,
        TO = new Float32Array(tn),
        TW = new Float32Array(tn);
      //
      let q = 0,
        off = 0,
        slope = G() * 0.08;
      while (q < tn) {
        const run = Math.max(2, (rr(0.4, 1.4) / t) | 0);
        slope = slope * 0.4 + G() * 0.08 - off * 0.2;
        let hop = R() < 0.4 ? G() * 0.08 : 0;
        for (let e = 0; e < run && q < tn; e++, q++) {
          const dh = Math.max(-t * 0.5, Math.min(t * 0.5, hop));
          hop -= dh;
          off += slope * t + dh;
          TO[q] = off + J(ph * 30 + q * t * 25) * 0.007;
        }
      }
      for (q = 0; q < tn; q++) {
        const s = q * t;
        TW[q] = sat(0.6 + 1.0 * gn(s * 0.8 + ph, ph));
      }
      const ext = len / 2 + tail + 0.6,
        i0 = Math.max(0, ((ox - ext) / t) | 0),
        i1 = Math.min(w - 1, ((ox + ext) / t) | 0),
        j0 = Math.max(0, ((oy - ext) / t) | 0),
        j1 = Math.min(h - 1, ((oy + ext) / t) | 0);
      const younger = R() < 0.4 ? rr(0.1, 0.3) : 0;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const px = i * t - ox,
            py = j * t - oy,
            s = px * dx + py * dy + len / 2;
          if (s <= 0 || s >= len) continue;
          let u = (-px * dy + py * dx) * sg;
          const qq = (s / t) | 0;
          u -= TO[qq];
          if (u < -0.3 || u > tail) continue;
          const e = ss(0, 0.25, Math.min(s, len - s) / len),
            k = j * w + i,
            sw = e * (0.5 + 0.5 * TW[qq]);
          const f = u > 0 ? 1 - u / tail : 0,
            st = sw * f * sat(u / (t * 1.2));
          hgt[k] -= stp * st;
          if (younger) age[k] = Math.max(0.1, age[k] - younger * st);
          const gw = Math.max(t * 0.9, open * sw * 1.3),
            au = Math.abs(u);
          if (au < gw) {
            const g = (1 - au / gw) * e;
            const c = g * (0.3 + 0.35 * wt) * (0.15 + 1.0 * TW[qq]);
            if (c > crack[k]) crack[k] = Math.min(1, c);
            if (open) hgt[k] -= open * 2.2 * Math.min(1, g * 2) * sw;
          } else if (u < 0 && open) {
            const lip = open * 4 * sat(J(ph * 20 + s * 30) + 0.3);
            if (au - gw < lip) hgt[k] -= open * 0.8 * e * (1 - (au - gw) / lip);
          }
        }
    }
  };
  //
  {
    const FL = new Float32Array(N);
    const flake = (cx, cy, ang, L, Wd, dep, young, tn, slab) => {
      const ca = Math.cos(ang),
        sa = Math.sin(ang),
        lip = R() < 0.5 ? 1 : -1,
        full = R() < 0.1;
      const ex = Math.abs(ca) * L * 1.15 + Math.abs(sa) * Wd * 1.15,
        ey = Math.abs(sa) * L * 1.15 + Math.abs(ca) * Wd * 1.15;
      //
      const cuts = [],
        cutE = (a, d) => {
          const nx = Math.cos(a),
            ny = Math.sin(a);
          cuts.push(nx, ny, d * Math.hypot(nx * L, ny * Wd));
        };
      cuts.push(0, lip, Wd * rr(0.5, 0.75));
      cutE(G() * 0.6, rr(0.6, 0.9));
      cutE(Math.PI + G() * 0.6, rr(0.6, 0.9));
      cutE(-lip * 1.5708 + G() * 0.3, rr(0.5, 0.8));
      const cs = R() < 0.5 ? 1 : -1;
      cutE(lip * 1.5708 + cs * rr(0.3, 1.0), rr(0.65, 0.95));
      cutE(lip * 1.5708 - cs * rr(0.3, 1.0), rr(0.8, 1.1));
      cutE(-lip * 1.5708 + rr(0.3, 1.0), rr(0.65, 1.0));
      cutE(-lip * 1.5708 - rr(0.3, 1.0), rr(0.7, 1.05));
      const o2 = R() * 4000,
        amp = Math.min(0.045, 0.008 + Wd * 0.05),
        jf = slab ? 14 : 30,
        skew = G() * 0.3,
        tilt = G() * 0.15;
      const i0 = Math.max(0, ((cx - ex) / t) | 0),
        i1 = Math.min(w - 1, ((cx + ex) / t) | 0),
        j0 = Math.max(0, ((cy - ey) / t) | 0),
        j1 = Math.min(h - 1, ((cy + ey) / t) | 0);
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const rx = i * t - cx,
            ry = j * t - cy,
            u = rx * ca + ry * sa,
            v = -rx * sa + ry * ca;
          if (v > Wd * 1.2 || v < -Wd * 1.2 || u > L * 1.2 || u < -L * 1.2) continue;
          const vv = v + (skew * u * Wd) / L;
          let d = 9;
          for (let c = 0; c < cuts.length; c += 3) {
            const e =
              cuts[c + 2] -
              (u * cuts[c] + vv * cuts[c + 1]) +
              J(o2 + c * 230 + (u * cuts[c + 1] - vv * cuts[c]) * jf) * amp;
            if (e < d) d = e;
          }
          if (d < -t) continue;
          const cov = sat(d / t + 0.5),
            f = full ? 1 : sat(((v * lip) / Wd + (u / L) * tilt + 0.9) / 1.0);
          const k = j * w + i,
            z = dep * cov * f;
          if (slab) {
            hgt[k] -= z;
            if (d < t * 1.2 && f > 0.6) crack[k] = Math.max(crack[k], 0.4 * sat(J(o2 + u * 30 + v * 25) + 0.1));
            if (d < 0.6 && d / 1.2 < jd[k]) jd[k] = Math.max(0, d) / 1.2;
          } else FL[k] = Math.max(FL[k] + z * 0.4, z);
          if (young) age[k] = Math.max(0.1, age[k] - young * cov * Math.min(1, f * 2.5));
          if (cov > 0.5 && f > 0.3) tone[k] += tn;
        }
    };
    //
    const nf = Math.floor((o.falls * area) / 10 + R()),
      hand = o.seeds;
    for (let n = 0; n < nf + hand.length; n++) {
      const [x, y, sz] = hand[n] || [...pick(), Math.min(2.0, 0.6 * Math.pow(1 - R() * 0.9, -0.6))];
      flake(
        x,
        y,
        o.sets[R() < 0.75 ? 0 : 1][0] + G() * 0.12,
        sz,
        sz / rr(1.4, 2.2),
        Math.min(0.11, sz * rr(0.045, 0.075)) * o.deep,
        rr(0.1, 0.35),
        G() * 0.03,
        true,
      );
      scars.push([x, y, sz]);
    }
    const nc = Math.floor((o.flakes * area) / (9 + 4 * o.calm) + R());
    for (let c = 0; c < nc; c++) {
      const [x, y] = pick(),
        ang = o.sets[R() < 0.7 ? 0 : 1][0] + G() * 0.1,
        cnt = 3 + ((R() * 5) | 0) + ((o.calm * 4) | 0),
        big = 0.3 + R() * R() * 0.9 + 0.15 * o.calm;
      const yg = R() < 0.45 ? rr(0.15, 0.4) : 0.08 * R(),
        tn = G() * 0.03;
      for (let i = 0; i < cnt; i++) {
        const L = Math.max(t * 4, big * (i === 0 ? 1 : rr(0.25, 0.8))),
          Wd = Math.max(t * 2.5, L / rr(1.5, 3.2));
        const a = i ? (R() - 0.5) * big * 2.4 : 0,
          b = i ? (R() - 0.5) * big * 1.4 : 0;
        flake(
          x + Math.cos(ang) * a - Math.sin(ang) * b,
          y + Math.sin(ang) * a + Math.cos(ang) * b,
          ang + G() * 0.1,
          L,
          Wd,
          Math.min(0.07, 0.006 + L * rr(0.045, 0.075)) * o.deep,
          yg * rr(0.6, 1),
          tn + G() * 0.015,
        );
      }
    }
    for (let k = 0; k < N; k++) hgt[k] -= Math.min(0.12, FL[k]);
  }
  joints();
  //
  const Q = rng(o.seed * 3 + 71),
    ns = Math.floor(o.spalls * area),
    ph = Q() * 30;
  for (let n = 0; n < ns; n++) {
    const x = Q() * W,
      y = Q() * H,
      r = 0.06 + 0.2 * Q() * Q(),
      a = o.sets[Q() < 0.7 ? 0 : 1][0] + (Q() - 0.5) * 0.3,
      el = 1.5 + Q() * 1.5,
      sg = Q() < 0.5 ? 1 : -1,
      tn = (Q() - 0.5) * 0.06;
    if (tg(x * 0.6 + ph, y * 0.5) < 0.2 || !o.inside(x, y)) continue;
    const L = Math.max(t * 3, r * el),
      Wd = Math.max(t * 2, r),
      ca = Math.cos(a),
      sa = Math.sin(a),
      dep = (0.008 + r * 0.14) * o.deep,
      m = Math.ceil(L / t),
      i0 = (x / t) | 0,
      j0 = (y / t) | 0;
    for (let j = Math.max(0, j0 - m); j <= Math.min(h - 1, j0 + m); j++)
      for (let i = Math.max(0, i0 - m); i <= Math.min(w - 1, i0 + m); i++) {
        const px = i * t - x,
          py = j * t - y,
          u = (px * ca + py * sa) / L,
          v = ((py * ca - px * sa) / Wd) * sg,
          q = Math.max(Math.abs(u + v * 0.3), Math.abs(v), Math.abs(u) * 0.7 + Math.abs(v) * 0.6);
        if (q >= 1) continue;
        const k = j * w + i,
          f = sat(0.5 + v) * sat(((1 - q) * Wd) / t);
        hgt[k] -= dep * f;
        tone[k] += tn * f;
      }
  }
}
