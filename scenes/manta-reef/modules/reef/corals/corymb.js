import { Rng, noise, clamp, sat, mix, sstep, TAU } from './util.js';
import { limb } from './limb.js';
import { knobLimb } from '../grown/branch/knob.js';
import { growBody, detail } from './massive.js';

const P = new Float32Array(12),
  Rr = new Float32Array(4),
  Q = new Float32Array(9),
  Qr = new Float32Array(3),
  TT = new Float64Array(4 * 16),
  TP = new Float64Array(8),
  TA = new Float64Array(8);
import { PAT } from './species.js';

const AO0 = [0.38, 0.43, 0.5, 0.62],
  AO1 = [0.74, 0.8, 0.86, 0.92];

const PLAIN = {
  sp: 1,
  r: 1,
  len: 1,
  dome: 1,
  forks: 1,
  taper: 0,
  jit: 1,
  splay: 1,
  wob: 1,
  grp: 1,
  fan: 1,
  clump: 1,
  core: 1,
  out: 1,
  fl: 1,
  knob: 0,
  segs: 0,
  sides: 0,
};

export function growCorymb(M, s, F, rng, o) {
  const V = o?.build ? { ...PLAIN, ...o.build } : PLAIN;
  const e = detail(s),
    R = s.rmean;
  const habit = clamp(mix(rng.next(), ((s.clone * 40503) % 89) / 88, s.clone ? 0.6 : 0), 0, 1);
  const digit = rng.chance(0.3);
  const lod = e < 0.02 ? 0 : e < 0.04 ? 1 : e < 0.07 ? 2 : 3;
  const sp0 = (digit ? 0.05 : 0.043) * rng.range(0.9, 1.15);
  const sp = Math.max(sp0 * [1, 1.05, 1, 1][lod], e * [2.1, 2.0, 1.8, 1.9][lod]) * V.sp;
  const r0 = (digit ? 0.0115 : 0.0095) * (sp / sp0) ** 0.9 * rng.range(0.9, 1.1) * [1, 1.06, 1.15, 1.15][lod] * V.r;
  const rise = Math.max(0, Math.min(R, 0.9) - 0.15) * mix(0.16, 0.3, habit);
  const H = Math.min(
    s.hmax,
    ((digit ? 0.095 : 0.08 + 0.04 * habit) + rise) *
      rng.range(0.8, 1.25) *
      mix(0.85, 1.3, (((s.clone * 2654435761) >>> 0) % 97) / 96) *
      mix(0.8, 1.12, sstep(0.1, 0.8, s.life)) +
      Math.min(R, 0.3) * 0.08,
  );
  const old = sstep(0.4, 0.9, s.life);
  const dome = mix(0.5, 0.85, habit) * V.dome;
  const mat0 = M.mat,
    uv0 = M.uvs;
  const far = lod === 3 && s.dist > 26;
  M.mat = PAT.TUFT;
  M.uvs = 1 / (far ? 0.55 : 0.4);
  const base = growBody(M, s, F, rng, {
    scale: far ? 1.0 : 0.95,
    h: far ? (H / R) * 1.1 : Math.max((H / R) * 0.8, (H - 0.09) / R) * [0.8, 0.85, 0.92, 0.95][lod] * V.core,
    lobe: far ? 2.6 : 1.4,
    clean: !far,
    coarse: far ? 1.3 : 2,
    minA: 8,
    maxA: 28,
    minR: 2,
    maxR: 8,
    ao: far ? 0.9 : [0.42, 0.5, 0.6, 0.7][lod],
    edge: far ? 0.25 : 0.05,
  });
  M.mat = mat0;
  M.uvs = uv0;
  if (far) return { H: base.H };
  const ph = rng.range(0, 100);
  const L = [s.lx, s.ly, s.lz];
  const sides = [5, 4, 3, 3][lod] + (lod < 3 ? V.sides : 0);
  const splay = rng.range(0.55, 1.0) * V.splay,
    rough = rng.range(0.5, 0.85) * mix(1, 0.75, sstep(0.1, 0.35, H));
  const taper = (digit ? rng.range(0.62, 0.72) : rng.range(0.5, 0.62)) + V.taper;
  const forks = [rng.range(1.8, 2.6), rng.range(1.0, 1.6), rng.range(0.7, 1.0), 0][lod] * (digit ? 0.7 : 1) * V.forks;
  const scarA = rng.range(0, TAU),
    scar = old > 0.2 && rng.chance(0.35),
    scarR = rng.range(0.2, 0.6) * R;
  const su = Math.cos(scarA) * scarR,
    sv = Math.sin(scarA) * scarR;
  const cr = Math.max(rng.range(0.12, 0.18), R * 0.55),
    nC = clamp(Math.round((R / cr) ** 2 * 0.7), 1, 5),
    C = [];
  const a00 = rng.range(0, TAU);
  for (let c = 0; c < nC; c++) {
    const a = a00 + c * 2.4 + rng.sym(0.4),
      r = nC === 1 ? 0 : s.r(a) * Math.sqrt((c + 0.4) / nC) * 0.75;
    C.push({
      x: Math.cos(a) * r,
      z: Math.sin(a) * r,
      r: nC === 1 ? R : (R / Math.sqrt(nC)) * rng.range(1.05, 1.4),
      h: nC === 1 ? 1 : rng.range(0.7, 1.2),
      lx: rng.sym(0.5),
      lz: rng.sym(0.5),
      tone: rng.next(),
    });
  }
  const n = Math.ceil((s.rmax * 1.12) / (sp * 0.86));
  const rot = rng.range(0, TAU),
    rc = Math.cos(rot),
    rs = Math.sin(rot);
  const segs = (lod === 2 ? 1 : 2) + (lod < 3 ? V.segs : 0);
  const tipMax = [0.7, 0.62, 0.5, 0.4][lod],
    ao0 = AO0[lod],
    aoL = AO1[lod];
  const tr = new Rng(s.seed + 3301),
    gk = [0.8, 0.85, 0.8, 0.65][lod] * V.grp,
    tR = clamp(0.4 * R, Math.max(0.07, sp * 1.8), 0.24) * V.clump;
  const nT = clamp(Math.round((R / tR) ** 2 * 1.3), 2, 14),
    T = TT;
  for (let q = 0; q < nT; q++) {
    const a = q * 2.4 + tr.sym(0.6),
      r = s.r(a) * Math.sqrt((q + 0.5) / nT) * 0.85;
    T[q * 4] = Math.cos(a) * r;
    T[q * 4 + 1] = Math.sin(a) * r;
    T[q * 4 + 2] = tR * tr.range(0.8, 1.25);
    T[q * 4 + 3] = tr.range(0.55, 1.15);
  }
  let top = 0;
  M.canopy = [0.55, 0.7, 0.8, 0.8][lod];
  const shoot = (0.11 + 0.04 * habit) * V.len;
  const reachMax = Math.max(0.01, s.rmax * 1.3) * 1.09,
    reach2 = reachMax * reachMax,
    rk = [1.1, 1.15, 1.2, 1.15][lod];
  for (let k = 0; k <= segs; k++) {
    TP[k] = (k / segs) ** 1.1;
    TA[k] = (k / segs) ** 0.8;
  }
  let ao1 = 0,
    tipK = 0,
    dead = 0,
    tone = 0,
    qa = 0,
    tp = 0,
    nq = 3;
  const attr = (k, A) => {
    A[0] = mix(ao0, ao1, TA[k]);
    A[1] = k === segs ? tipK : 0;
    A[2] = dead;
    A[3] = tone;
  };
  const attrQ = (k, A) => {
    A[0] = mix(qa, ao1 * 0.95, k / (nq - 1));
    A[1] = k === nq - 1 ? tp : 0;
    A[2] = dead;
    A[3] = tone;
  };
  for (let gi = -n; gi <= n; gi++)
    for (let gj = -n; gj <= n; gj++) {
      const gx = (gi + (gj & 1) * 0.5 + rng.sym(0.45)) * sp,
        gz = (gj * 0.866 + rng.sym(0.45)) * sp;
      const x = gx * rc - gz * rs,
        z = gx * rs + gz * rc;
      if (x * x + z * z > reach2) continue;
      const a = Math.atan2(z, x),
        r = Math.hypot(x, z),
        ct = s.contact(a),
        sr = s.r(a);
      if (r > sr * 1.09 - r0 * 1.5) continue;
      const lim = sr * mix(1.08 - 0.16 * (0.5 + 0.5 * noise(Math.cos(a) * 2 + ph, Math.sin(a) * 2, 0)), 1.08, ct);
      if (r > lim - r0 * 1.5) continue;
      let cl = C[0],
        fd = 9;
      if (nC !== 1)
        for (let q = 0; q < C.length; q++) {
          const c = C[q],
            d = Math.hypot(x - c.x, z - c.z) / c.r;
          if (d < fd) {
            fd = d;
            cl = c;
          }
        }
      const fe = r / lim,
        f = nC === 1 ? fe : Math.min(1, Math.max(fd * 0.7, fe ** 2));
      const age = 1 - f * 0.9;
      const g = s.groundAF(a, r / sr),
        yb = base.heightAtAR(x, z, a, r);
      const y0 = Math.max(g - 0.01, yb - 0.02);
      const ceil =
        H *
        cl.h *
        (1 - dome * (1 - 0.35 * ct) * f * f) *
        Math.max(0.4, 1 + rough * (noise(x * 7 + ph, 1, z * 7) * 1.1 + noise(x * 16, 2 + ph, z * 16) * 0.6));
      const want = ceil * (1 - Math.exp(-(age * 4 + 1.6))) - (y0 - g);
      let len =
        clamp(Math.max(want, Math.min(shoot, ceil) * 0.8), sp * 0.6, Math.max(shoot * 1.3, sp * 2)) *
        (0.975 + (rng.range(0.6, 1.35) - 0.975) * V.jit);
      dead = 0;
      let broken = false;
      if (scar) {
        const d = Math.hypot(x - su, z - sv) / (R * 0.3) + noise(x * 12, z * 12, ph) * 0.4;
        if (d < 1) {
          if (rng.chance(0.5)) {
            broken = true;
            len *= rng.range(0.3, 0.6);
            dead = 1;
          } else {
            len *= 0.6;
          }
        }
      }
      const lean = (0.15 + 0.9 * f * f) * splay * (1 - 0.25 * ct * fe);
      const qx = x - cl.x + x * 0.4,
        qz = z - cl.z + z * 0.4,
        ql = Math.hypot(qx, qz) + 0.02,
        ox = (qx / ql) * lean,
        oz = (qz / ql) * lean;
      const swx = noise(x * 9, 3 + ph, z * 9) * 0.55,
        swz = noise(x * 9 + 7, 5 + ph, z * 9) * 0.55;
      let dx = ox + swx + cl.lx * 0.6 + L[0] * 0.4 + rng.sym(0.5) * V.wob,
        dy = 0.6 + L[1] * 0.4,
        dz = oz + swz + cl.lz * 0.6 + L[2] * 0.4 + rng.sym(0.5) * V.wob;
      const bend = rng.range(0.25, 0.6) / Math.max(1, segs - 1);
      P[0] = x;
      P[1] = y0;
      P[2] = z;
      for (let k = 1; k <= segs; k++) {
        const l = Math.hypot(dx, dy, dz);
        dx /= l;
        dy /= l;
        dz /= l;
        const st = len / segs;
        P[k * 3] = P[k * 3 - 3] + dx * st;
        P[k * 3 + 1] = P[k * 3 - 2] + dy * st;
        P[k * 3 + 2] = P[k * 3 - 1] + dz * st;
        if (k < segs) {
          const u = 0.3 / (segs - 1);
          dx += L[0] * bend + rng.sym(0.12) - ox * u;
          dy += (L[1] + 0.3) * bend;
          dz += L[2] * bend + rng.sym(0.12) - oz * u;
        }
      }
      let gv = -9,
        tx = 0,
        tz = 0,
        th = 1;
      for (let q = 0; q < nT * 4; q += 4) {
        const ux = T[q],
          uz = T[q + 1],
          ur = T[q + 2],
          ex = x - ux,
          ez = z - uz,
          lim2 = (1 - gv) * ur;
        if (ex * ex + ez * ez > lim2 * lim2 * 1.000001 + 1e-12) continue;
        const v = 1 - Math.hypot(ex, ez) / ur;
        if (v > gv) {
          gv = v;
          tx = ex / ur;
          tz = ez / ur;
          th = T[q + 3];
        }
      }
      gv += 0.15 * noise(x * 11, ph, z * 11);
      const grp = sstep(-0.1, 0.55, gv) * Math.min(1, th + 0.15);
      const hk = Math.max(0.5, mix(1 - 0.55 * gk, Math.min(1.05, th + 0.08), sstep(-0.1, 0.6, gv))),
        fan = 0.8 * len * gk * V.fan;
      for (let k = 1; k <= segs; k++) {
        const t = k / segs;
        P[k * 3 + 1] = y0 + (P[k * 3 + 1] - y0) * hk;
        P[k * 3] += tx * fan * t;
        P[k * 3 + 2] += tz * fan * t;
      }
      const rr = r0 * rng.range(0.8, 1.2) * mix(1, rk, grp);
      for (let k = 0; k <= segs; k++)
        Rr[k] = rr * mix(1.3, broken ? 1.0 : lod >= 2 ? 0.6 + V.taper : digit ? taper + 0.04 : taper, TP[k]);
      const lift = sat(0.5 + (y0 + len - g - H * 0.7) / (H * 0.8));
      ao1 = Math.min(1, (aoL + (1 - aoL) * lift) * mix(1 - 0.08 * gk, 1.25, grp));
      tone = sat(0.5 + (cl.tone * 0.5 + rng.next() * 0.5 - 0.5) * (1 - 0.3 * lod));
      tipK = broken ? 0 : rng.range(0.6, 1.1) * tipMax * mix(0.7, 1.1, grp);
      if (V.knob && !broken && lod < 3)
        knobLimb(M, s, P, Rr, segs + 1, sides, attr, 1.0, tone * 6, lod === 0 ? 1 : 0, V.knob);
      else
        limb(
          M,
          s,
          P,
          Rr,
          segs + 1,
          sides,
          attr,
          broken ? 0.1 : lod === 0 ? 1.1 : digit ? 0.9 : lod >= 2 ? 1.0 : 1.1,
          tone * 6,
          lod === 0 && !broken ? 1 : 0,
        );
      if (!broken) {
        const nb = Math.floor(forks + rng.next()),
          b0 = rng.range(0, TAU);
        for (let b = 0; b < nb; b++) {
          const w = rng.range(0.3, 0.65) * segs,
            kk = Math.min(segs - 1, w | 0),
            ww = w - kk,
            m = kk * 3;
          const bx = mix(P[m], P[m + 3], ww),
            by = mix(P[m + 1], P[m + 4], ww),
            bz = mix(P[m + 2], P[m + 5], ww);
          const ba = b0 + (b / nb) * TAU + rng.sym(0.5),
            ca = Math.cos(ba),
            sa = Math.sin(ba);
          const bl = clamp(len * rng.range(0.45, 0.8), sp * 0.5, sp * 1.8) * mix(0.85, 1.1, grp) * V.fl,
            out = rng.range(0.5, 1.0) * V.out;
          Q[0] = bx;
          Q[1] = by;
          Q[2] = bz;
          nq = 3;
          if (lod === 0) {
            Q[3] = bx + (ca * out * 0.6 + dx * 0.3) * bl;
            Q[4] = by + (dy * 0.3 + 0.05) * bl;
            Q[5] = bz + (sa * out * 0.6 + dz * 0.3) * bl;
            Q[6] = Q[3] + (ca * out * 0.25 + dx * 0.45) * bl;
            Q[7] = Q[4] + (dy * 0.45 + 0.1) * bl;
            Q[8] = Q[5] + (sa * out * 0.25 + dz * 0.45) * bl;
            Qr[0] = rr * 0.95;
            Qr[1] = rr * 0.8;
            Qr[2] = rr * taper * 0.95;
          } else {
            nq = 2;
            Q[3] = bx + (ca * out + dx * 0.7) * bl;
            Q[4] = by + (dy * 0.7 + 0.1) * bl;
            Q[5] = bz + (sa * out + dz * 0.7) * bl;
            Qr[0] = rr * 1.1;
            Qr[1] = rr * 0.7;
          }
          tp = tipK * rng.range(0.6, 1);
          qa = mix(ao0, ao1, 0.45);
          limb(M, s, Q, Qr, nq, lod ? 3 : 4, attrQ, 0.8, ba);
        }
      }
      if (y0 + len > top) top = y0 + len;
    }
  M.canopy = 0;
  return { H: Math.max(top, 0.05) };
}
