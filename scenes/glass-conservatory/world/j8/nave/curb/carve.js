import { clamp, mix, ss, rng, n2, l2, f2, c2 } from './noise.js';

export class Field {
  constructor(a0, b0, a1, b1, cell) {
    this.a0 = a0;
    this.b0 = b0;
    this.c = cell;
    this.ic = 1 / cell;
    this.na = Math.ceil((a1 - a0) / cell) + 1;
    this.nb = Math.ceil((b1 - b0) / cell) + 1;
    this.d = new Float32Array(this.na * this.nb);
  }
  at(a, b) {
    let x = (a - this.a0) * this.ic,
      y = (b - this.b0) * this.ic;
    x = x < 0 ? 0 : x > this.na - 1.001 ? this.na - 1.001 : x;
    y = y < 0 ? 0 : y > this.nb - 1.001 ? this.nb - 1.001 : y;
    const i = x | 0,
      j = y | 0,
      u = x - i,
      v = y - j,
      k = j * this.na + i,
      d = this.d,
      n = this.na;
    const p = d[k] + (d[k + 1] - d[k]) * u,
      q = d[k + n] + (d[k + n + 1] - d[k + n]) * u;
    return p + (q - p) * v;
  }
  each(fn, a0 = -1e9, b0 = -1e9, a1 = 1e9, b1 = 1e9) {
    const i0 = Math.max(0, Math.floor((a0 - this.a0) * this.ic)),
      i1 = Math.min(this.na - 1, Math.ceil((a1 - this.a0) * this.ic));
    const j0 = Math.max(0, Math.floor((b0 - this.b0) * this.ic)),
      j1 = Math.min(this.nb - 1, Math.ceil((b1 - this.b0) * this.ic));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * this.na + i;
        this.d[k] = fn(this.a0 + i * this.c, this.b0 + j * this.c, this.d[k], k);
      }
  }
  like() {
    const f = Object.create(Field.prototype);
    Object.assign(f, this);
    f.d = new Float32Array(this.d.length);
    return f;
  }
}

function scar(F, ca, cb, ra, rb, ang, z0, ga, gb, bend, seed, mask = null, fresh = 0, wall = 3) {
  const c = Math.cos(ang),
    s = Math.sin(ang),
    R = Math.max(ra, rb) * 1.4;
  const Q = rng(seed),
    n = 5 + ((Q() * 3) | 0),
    sides = [];
  for (let i = 0; i < n; i++) {
    const t = ((i + Q.r(-0.3, 0.3)) / n) * 6.2832;
    sides.push([Math.cos(t), Math.sin(t), Q.r(0.8, 1.05)]);
  }
  F.each(
    (a, b, h, k) => {
      const da = a - ca,
        db = b - cb,
        p = (da * c + db * s) / ra,
        q = (-da * s + db * c) / rb;
      let o = -9;
      for (let i = 0; i < n; i++) {
        const e = p * sides[i][0] + q * sides[i][1] - sides[i][2];
        if (e > o) o = e;
      }
      o += 0.12 * l2(a * 160 + seed, b * 160);
      if (o > 0.5) return h;
      let f = z0 + ga * (da * c + db * s) + gb * (-da * s + db * c) + bend * (p * p + q * q);
      if (o > 0) f += o * Math.min(ra, rb) * wall;
      if (f < h) {
        if (mask) mask.d[k] = Math.max(mask.d[k], fresh);
        return f;
      }
      return h;
    },
    ca - R,
    cb - R,
    ca + R,
    cb + R,
  );
}

function facetNet(F, rows, R, mode = 0) {
  const tri = (p, q, r) => {
    const det = (q.b - r.b) * (p.a - r.a) + (r.a - q.a) * (p.b - r.b);
    if (Math.abs(det) < 1e-12) return;
    F.each(
      (a, b, h) => {
        const w0 = ((q.b - r.b) * (a - r.a) + (r.a - q.a) * (b - r.b)) / det,
          w1 = ((r.b - p.b) * (a - r.a) + (p.a - r.a) * (b - r.b)) / det,
          w2 = 1 - w0 - w1;
        if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) return h;
        const v = w0 * p.h + w1 * q.h + w2 * r.h;
        return mode ? h + v : v;
      },
      Math.min(p.a, q.a, r.a),
      Math.min(p.b, q.b, r.b),
      Math.max(p.a, q.a, r.a),
      Math.max(p.b, q.b, r.b),
    );
  };
  for (let k = 0; k < rows.length - 1; k++) {
    const A = rows[k],
      B = rows[k + 1];
    let i = 0,
      j = 0;
    while (i < A.length - 1 || j < B.length - 1) {
      const adv = j >= B.length - 1 || (i < A.length - 1 && A[i + 1].a + R.g() * 0.004 < B[j + 1].a);
      if (adv) {
        tri(A[i], A[i + 1], B[j]);
        i++;
      } else {
        tri(A[i], B[j + 1], B[j]);
        j++;
      }
    }
  }
}
function netRow(R, a0, a1, sp, fb, fh) {
  const r = [{ a: a0, b: fb(a0), h: fh(a0) }];
  let a = a0 + sp * R.r(0.3, 1.2);
  while (a < a1 - sp * 0.4) {
    r.push({ a, b: fb(a), h: fh(a) });
    a += sp * R.r(0.55, 1.5);
  }
  r.push({ a: a1, b: fb(a1), h: fh(a1) });
  return r;
}

function beds(R, span) {
  const B = [];
  let y = -0.05;
  while (y < span + 0.1) {
    const t = clamp(0.011 * Math.exp(R.g() * 0.6), 0.004, 0.03);
    B.push({ y0: y, y1: y + t, hard: R(), tone: R.g() });
    y += t;
  }
  return B;
}

function cut(planes, box, o = {}) {
  return {
    planes: Float64Array.from(planes.flat()),
    n: planes.length,
    box,
    fresh: o.fresh ?? 1,
    rough: o.rough ?? 0.0006,
    bend: o.bend || null,
    kind: o.kind || 1,
    soft: o.soft || 0,
  };
}
const pl = (n, p) => {
  const l = Math.hypot(n[0], n[1], n[2]);
  const m = [n[0] / l, n[1] / l, n[2] / l];
  return [m[0], m[1], m[2], m[0] * p[0] + m[1] * p[1] + m[2] * p[2]];
};

export function notch(E, t, n, len, d, w, R, o = {}) {
  const at = (u, i, j) => [0, 1, 2].map((k) => E[k] + t[k] * u - n[k] * i - (k === 1 ? j : 0));
  const dir = (u, i, j) => [0, 1, 2].map((k) => t[k] * u - n[k] * i - (k === 1 ? j : 0));
  const fall = o.fall ?? 0.25,
    run = o.run ?? 0.8,
    turn = o.turn ?? 0.25,
    lean = o.lean ?? 0.3,
    step = o.step ?? 0.35;
  const g = d / (len * run);
  const floor = pl(dir(g, -fall, 1), at(0, 0, d));
  const floor2 = pl(dir(g * 0.35, -fall * 1.6, 1), at(len * 0.12, 0, d * 0.92));
  const wall = pl(dir(-1, turn, lean), at(0, 0, 0));
  const back = pl(dir(((o.taper ?? 0.5) * w) / len, 1, step), at(0, w, 0));
  const P = [floor, wall, back];
  if (o.facet !== false) P.push(floor2);
  const A = at(-0.03, -0.04, -0.03),
    B = at(len * 1.3 + 0.02, w + 0.03, d * 1.6 + 0.02);
  const box = [0, 1, 2].map((k) => Math.min(A[k], B[k])).concat([0, 1, 2].map((k) => Math.max(A[k], B[k])));
  return cut(P, box, { fresh: o.fresh ?? 1, rough: o.rough ?? 0, kind: 2 });
}

export function wedge(floor, walls, box, o = {}) {
  const [x, y, z, gx, gz] = floor;
  const P = [pl([gx, -1, gz], [x, y, z])];
  for (const [wx, wz, nx, nz, lean] of walls) {
    const l = Math.hypot(nx, nz);
    P.push(pl([nx / l, -(lean ?? 0.5), nz / l], [wx, y, wz]));
  }
  return cut(P, box, { fresh: o.fresh ?? 1, rough: o.rough ?? 0, kind: 2 });
}

export function carve(S) {
  const { L, W, y0 } = S,
    R = rng(S.seed),
    K = S.K ?? 1,
    cell = S.cell || 0.001;
  const ox = R() * 50,
    oz = R() * 50;
  let tmin = 9,
    tmax = -9;
  for (let i = 0; i <= 8; i++)
    for (let j = 0; j <= 2; j++) {
      const t = S.top((L * i) / 8, (W * j) / 2);
      tmin = Math.min(tmin, t);
      tmax = Math.max(tmax, t);
    }
  const H = tmax - y0,
    B = beds(R, H),
    dip = R.r(-0.03, 0.03);
  const bedAt = (x, y, z) => {
    const q = y - y0 + dip * x + 0.004 * n2(x * 9 + ox, z * 9 + y * 20);
    let i = 0;
    while (i < B.length - 1 && B[i].y1 < q) i++;
    return [B[i], (q - B[i].y0) / (B[i].y1 - B[i].y0), i];
  };
  const pad = 0.02,
    T = new Field(-pad, -pad, L + pad, W + pad, cell),
    TW = T.like(),
    TF = T.like(),
    TT = T.like();
  const toolA = R.r(0.5, 1.1) * (R() < 0.5 ? 1 : -1),
    tc = Math.cos(toolA),
    ts = Math.sin(toolA),
    pitch = R.r(0.01, 0.014);
  const hold = S.hold || (() => 0);
  T.each((x, z, _, k) => {
    const w = clamp(S.wear(x, z));
    TW.d[k] = w;
    let h = S.top(x, z);
    h += 0.001 * f2(x * 12 + ox, z * 12 + oz, 2) * (1 - 0.6 * w);
    h -= (S.dish ?? 0.002) * w * w;
    return h;
  });
  {
    const D = T.like(),
      rr = [];
    for (let k = 0; k <= 4; k++)
      rr.push(
        netRow(
          R,
          -pad - 0.01,
          L + pad + 0.01,
          0.07,
          () => -pad - 0.01 + ((W + 2 * pad + 0.02) * k) / 4 + (k && k < 4 ? R.g() * 0.008 : 0),
          () => R.g() * 0.0022 * (S.hewn ?? 1) * K,
        ),
      );
    facetNet(D, rr, R);
    for (let k = 0; k < T.d.length; k++) T.d[k] += D.d[k] * (1 - 0.75 * TW.d[k]);
  }
  if ((S.tool ?? 1) > 0) {
    const passes = S.passes || Math.max(2, Math.round(L / 0.16));
    for (let pi = 0; pi < passes; pi++) {
      let px = 0,
        pz = 0,
        best = 9;
      for (let i = 0; i < 8; i++) {
        const x = R.r(0.03, L - 0.03),
          z = R.r(0.02, W - 0.02),
          w = S.wear(x, z) + R() * 0.3;
        if (w < best) {
          best = w;
          px = x;
          pz = z;
        }
      }
      const ang0 = toolA + R.g() * 0.25,
        rows = 5 + ((R() * 5) | 0),
        c0 = Math.cos(ang0),
        s0_ = Math.sin(ang0);
      for (let r = 0; r < rows; r++)
        for (let q = 0; q < 3; q++) {
          if (R() < 0.25) continue;
          const a = (r - rows / 2 + R.g() * 0.15) * pitch,
            b = (q - 1.5) * 0.028 + R.g() * 0.008 + (r % 2) * 0.01;
          const cx = px + a * c0 - b * s0_,
            cz = pz + a * s0_ + b * c0;
          const keep = ss(0.8, 0.3, S.wear(cx, cz)) * (S.tool ?? 1) * (1 - (0.8 * Math.abs(r - rows / 2)) / rows);
          if (keep < 0.1) continue;
          const ang = ang0 + R.g() * 0.08,
            c = Math.cos(ang),
            sn_ = Math.sin(ang);
          const len = R.r(0.015, 0.032),
            wid = pitch * R.r(0.35, 0.55),
            dep = R.r(0.0012, 0.0022) * keep * K,
            ext = len;
          T.each(
            (x, z, h, k) => {
              const dx = x - cx,
                dz = z - cz,
                u = (dx * c + dz * sn_) / wid,
                v = (-dx * sn_ + dz * c) / len;
              if (u < -1 || u > 1 || v < 0 || v > 1) return h;
              const g = dep * (u < -0.4 ? (u + 1) / 0.6 : (1 - u) / 1.4) * ss(0, 0.15, v) * (1 - v * v);
              const o = TT.d[k] * 0.004;
              if (g > o) {
                TT.d[k] = g / 0.004;
                return h + o - g;
              }
              return h;
            },
            cx - ext,
            cz - ext,
            cx + ext,
            cz + ext,
          );
        }
    }
  }
  T.each((x, z, h, k) => {
    const w = TW.d[k];
    h += 0.00012 * c2(x * 300 + ox, z * 300, 2) * (1 - 0.8 * w);
    return h;
  });
  for (const f of S.flakes || []) {
    const c = Math.cos(f.ang || 0),
      sn_ = Math.sin(f.ang || 0),
      D = T.like(),
      rr = [];
    for (let k = 0; k <= 6; k++)
      rr.push(
        netRow(
          R,
          f.x - f.ra * 1.5,
          f.x + f.ra * 1.5,
          f.ra * 0.4,
          () => f.z - f.rb * 2 + (f.rb * 4 * k) / 6,
          () => R.g() * 0.0007,
        ),
      );
    facetNet(D, rr, R);
    T.each(
      (x, z, h, k) => {
        const dx = x - f.x,
          dz = z - f.z,
          p = (dx * c + dz * sn_) / f.ra,
          q = (-dx * sn_ + dz * c) / f.rb;
        const e =
          Math.max(Math.abs(p) * 0.9 + Math.abs(q) * 0.4, Math.abs(q) + Math.abs(p) * 0.3) +
          0.25 * c2(x * 40 + 3, z * 40, 3);
        const dep = f.d * K * clamp(0.55 - 0.6 * q + 0.2 * p) * ss(1.0, 0.93, e);
        if (dep <= 0) return h;
        TF.d[k] = 0.45 * ss(0, 0.001, dep);
        return h - dep + D.d[k] * ss(0, 0.001, dep);
      },
      f.x - f.ra * 1.5,
      f.z - f.ra,
      f.x + f.ra * 1.5,
      f.z + f.ra,
    );
  }
  const sides = [];
  for (let s = 0; s < 4; s++) {
    const len = s < 2 ? L : W,
      cfg = (S.sides && S.sides[s]) || { boss: s < 2 ? 0.006 : 0.002, rough: s < 2 ? 1 : 0.4 };
    const F = new Field(-pad, y0 - 0.01, len + pad, tmax + 0.01, s === 0 || cfg.fine ? cell : cell * 2),
      M = F.like();
    const topE = (a) => (s === 0 ? S.top(a, 0) : s === 1 ? S.top(a, W) : s === 2 ? S.top(0, a) : S.top(L, a));
    const boss = cfg.boss * K,
      rough = cfg.rough,
      yb = cfg.foot ?? 0;
    const lean = cfg.lean ?? R.r(-0.02, 0.05);
    const bedK = (cfg.bed ?? S.bed ?? 0.5) * K,
      sc = cfg.scale || 1;
    const tE = (a) => topE(clamp(a, 0, len)),
      vis = (a) => Math.max(0.025, tE(a) - yb);
    const a0 = -pad - 0.01,
      a1 = len + pad + 0.01,
      sp = (cfg.span || 0.075) * sc;
    if (rough > 0) {
      const V = vis(len / 2),
        endK = (a) => 0.3 + 0.7 * ss(-0.005, 0.04, Math.min(a, len - a));
      const crest = netRow(
        R,
        a0,
        a1,
        sp,
        (a) => yb + vis(a) * R.r(0.35, 0.7),
        (a) => boss * (0.15 + 1.2 * Math.pow(R(), 1.3)) * endK(a) * (cfg.gain ? cfg.gain(a) : 1),
      );
      const lip = netRow(
        R,
        a0,
        a1,
        sp * 1.6,
        (a) => tE(a) + 0.001,
        (a) => -boss * (R() < 0.2 ? R.r(0.3, 0.6) : R.r(0, 0.12)) * (cfg.wander ?? 1),
      );
      const foot = netRow(
        R,
        a0,
        a1,
        sp * 1.2,
        (a) => yb - 0.004,
        (a) => boss * R.r(-0.2, 0.8) * endK(a),
      );
      const rows = [foot.map((p) => ({ ...p, b: y0 - 0.02 })), foot];
      if (V > 0.06)
        rows.push(
          netRow(
            R,
            a0,
            a1,
            sp,
            (a) => yb + vis(a) * R.r(0.15, 0.25),
            (a) => boss * R.r(0.2, 1.1) * endK(a),
          ),
        );
      rows.push(
        crest,
        lip,
        lip.map((p) => ({ ...p, b: tmax + 0.02 })),
      );
      facetNet(F, rows, R);
      for (const [q, amp] of [
        [0.4, 0.22],
        [0.18, 0.09],
      ]) {
        if (sp * q < cell * 5) break;
        const rr = [],
          n = Math.max(2, Math.round((tmax - y0 + 0.03) / (sp * q * 0.5)));
        for (let k = 0; k <= n; k++) {
          const y = y0 - 0.015 + ((tmax - y0 + 0.03) * k) / n;
          rr.push(
            netRow(
              R,
              a0,
              a1,
              sp * q,
              () => y + (k && k < n ? R.g() * sp * q * 0.12 : 0),
              () => R.g() * boss * amp,
            ),
          );
        }
        facetNet(F, rr, R, 1);
      }
      const nS = Math.round((len / 0.14) * (0.5 + R()));
      for (let j = 0; j < nS; j++) {
        const a = R.r(0.03, len - 0.03),
          V_ = vis(a),
          y = yb + V_ * R.r(0.25, 0.7),
          r = R.r(0.015, 0.03);
        scar(
          F,
          a,
          y,
          r * 1.6,
          r * 0.6,
          R.g() * 0.3,
          F.at(a, y) - R.r(0.0015, 0.003) * K,
          R.r(0.08, 0.16) * (R() < 0.5 ? 1 : -1),
          R.g() * 0.1,
          0.0005,
          S.seed * 7 + s * 100 + j,
          M,
          0.25,
          2.2,
        );
      }
    }
    F.each((a, y, h) => {
      const t = tE(a),
        dn = Math.max(0, t - y);
      h *= rough;
      if (bedK > 0) {
        const [bd, f, bi] = bedAt(s < 2 ? a : a + s, y, s * 0.3);
        const show = ss(0.0, 0.25, n2(a * 6 + ox + s * 3 + bi * 0.21, 7.7 + bi * 0.13)) * ss(0.006, 0.014, dn);
        if (bd.hard < 0.5) h -= bedK * show * (0.0015 + 0.006 * (0.5 - bd.hard)) * (0.5 + 0.5 * f);
      }
      h +=
        (0.00006 + 0.0001 * rough) * c2(a * 300 + s * 7, y * 300, 2) +
        lean * dn +
        (cfg.off || 0) +
        (cfg.skew || 0) * (a / len - 0.5);
      if (s === 0) {
        const hd = hold(a);
        if (hd > 0) h = mix(h, Math.min(0, h * 0.8 - boss * 0.9), hd);
      }
      return h;
    });
    sides.push({ F, M, cfg });
  }
  const rF = new Field(-pad, 0, L + pad, 1, 0.005),
    rB = rF.like();
  rF.nb = rB.nb = 2;
  rF.d = new Float32Array(rF.na * 2);
  rB.d = new Float32Array(rF.na * 2);
  for (let i = 0; i < rF.na; i++) {
    const x = -pad + i * 0.005;
    const w = clamp(S.wear(x, 0.005)),
      wb = clamp(S.wear(x, W - 0.005));
    rF.d[i] = rF.d[i + rF.na] = mix(S.r0 ?? 0.0025, S.r1 ?? 0.009, w) * (0.85 + 0.3 * n2(x * 15 + ox, 3));
    rB.d[i] = rB.d[i + rB.na] = mix(0.0025, 0.007, wb);
  }
  const rE = S.rE ?? 0.003;
  const ctx = { L, W, y0, top: (x, z) => T.at(x, z), R, K, tmin, tmax };
  const cuts = S.cuts ? S.cuts(ctx) : [];
  const nbk = Math.ceil((L + 0.2) / 0.02),
    bk = Array.from({ length: nbk }, () => []);
  for (const c of cuts)
    for (
      let i = Math.max(0, Math.floor((c.box[0] + 0.1) / 0.02));
      i <= Math.min(nbk - 1, Math.floor((c.box[3] + 0.1) / 0.02));
      i++
    )
      bk[i].push(c);
  const [s0, s1, s2, s3] = sides.map((s) => s.F);
  const out = { fresh: 0, kind: 0, face: 0 };
  const faces = [null];
  for (const c of cuts) {
    c.f0 = faces.length;
    for (let j = 0; j < c.n; j++) faces.push([-c.planes[j * 4], -c.planes[j * 4 + 1], -c.planes[j * 4 + 2], c]);
  }
  const rmax = (a, b, r) => {
    if (r <= 1e-5) return a > b ? a : b;
    const u = a + r,
      v = b + r;
    if (u > 0 && v > 0) return Math.sqrt(u * u + v * v) - r;
    return a > b ? a : b;
  };
  const RF = rF.d,
    RB = rB.d,
    rn = rF.na - 1,
    hw = W / 2,
    hl = L / 2;
  function sdf(x, y, z) {
    const dt = y - T.at(x, z),
      front = z < hw;
    const dz = front ? -z - s0.at(x, y) : z - W - s1.at(x, y);
    let dx = x < hl ? -x : x - L;
    if (dx > -0.06) dx -= x < hl ? s2.at(z, y) : s3.at(z, y);
    let ri = ((x + pad) * 200) | 0;
    ri = ri < 0 ? 0 : ri > rn ? rn : ri;
    const r = front ? RF[ri] : RB[ri];
    let d = rmax(dt, dz, r);
    const e1 = rmax(dt, dx, rE),
      e2 = rmax(dz, dx, rE);
    if (e1 > d) d = e1;
    if (e2 > d) d = e2;
    out.fresh = 0;
    out.kind = 0;
    out.face = 0;
    const list = bk[clamp(Math.floor((x + 0.1) / 0.02), 0, nbk - 1)];
    for (let i = 0; i < list.length; i++) {
      const c = list[i],
        b = c.box;
      if (x < b[0] || x > b[3] || y < b[1] || y > b[4] || z < b[2] || z > b[5]) continue;
      const p = c.planes;
      let v = p[0] * x + p[1] * y + p[2] * z - p[3],
        fj = 0;
      if (c.bend) {
        const q = c.bend,
          t = (x - q[0]) * q[3] + (y - q[1]) * q[4] + (z - q[2]) * q[5];
        v += q[6] * t * t;
      }
      for (let j = 4; j < c.n * 4; j += 4) {
        const e = p[j] * x + p[j + 1] * y + p[j + 2] * z - p[j + 3];
        if (e > v) {
          v = e;
          fj = j >> 2;
        }
      }
      if (v > 0.004) continue;
      if (c.rough > 0 && v > -0.004)
        v += c.rough * (l2(x * 70 + z * 35 + ox, y * 70 + z * 47) + 0.6 * l2(x * 190 - z * 90, y * 190 + z * 130 + oz));
      const e = -v;
      if (c.soft > 0) {
        const m = rmax(d, e, c.soft);
        if (e > d - c.soft * 0.5) {
          out.fresh = c.fresh;
          out.kind = c.kind;
        }
        d = m;
      } else if (e > d) {
        d = e;
        out.fresh = c.fresh;
        out.kind = c.kind;
        out.face = c.f0 + fj;
      }
    }
    return d;
  }
  return {
    top0: (x, z) => S.top(clamp(x, 0, L), clamp(z, 0, W)),
    L,
    W,
    y0,
    tmin,
    tmax,
    T,
    TW,
    TF,
    TT,
    sides,
    sdf,
    out,
    cuts,
    faces,
    bedAt,
    S,
  };
}
