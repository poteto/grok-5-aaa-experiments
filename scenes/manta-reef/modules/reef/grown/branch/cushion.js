import { Rng, noise, hash, clamp, sat, mix, sstep, TAU } from '../../corals/util.js';
import { limb } from '../../corals/limb.js';
import { growBody, detail } from '../../corals/massive.js';

const P = new Float32Array(12),
  Rr = new Float32Array(4),
  Q = new Float32Array(9),
  Qr = new Float32Array(3),
  TT = new Float64Array(4 * 16),
  TP = new Float64Array(8),
  TA = new Float64Array(8);
import { PAT } from '../../corals/species.js';
import { knobLimb } from './knob.js';

const AO0 = [0.38, 0.43, 0.5, 0.62],
  AO1 = [0.74, 0.8, 0.86, 0.92];

const HAB = {
  corymb: { sp: 1.0, r: 1.0, len: 1.0, dome: 0.55, rough: 0.65, forks: 1.1, taper: 0.56, flat: 0.15 },
  digitate: { sp: 1.08, r: 1.15, len: 1.0, dome: 0.75, rough: 0.6, forks: 0.75, taper: 0.66, flat: 0 },
  tangled: { sp: 1.0, r: 1.0, len: 1.0, dome: 0.7, rough: 0.75, forks: 1.15, taper: 0.54, flat: 0 },
  dense: {
    sp: 0.93,
    r: 1.1,
    len: 1.0,
    dome: 0.35,
    rough: 0.5,
    forks: 1.05,
    taper: 0.64,
    flat: 0.35,
    jit: 0.25,
    splay: 0.95,
    wob: 0.35,
    grp: 0.85,
    fan: 0.9,
    clump: 1.3,
    tall: 1.05,
    core: 1.0,
    out: 0.9,
    up: 1.1,
    fl: 1.0,
    one: 1,
    wide: 1.05,
  },
  finger: {
    sp: 1.22,
    r: 1.35,
    len: 1.25,
    dome: 0.85,
    rough: 0.4,
    forks: 0.65,
    taper: 0.74,
    flat: 0.3,
    jit: 0.25,
    splay: 1.25,
    wob: 0.3,
    grp: 0.85,
    fan: 0.95,
    clump: 1.3,
    tall: 1.1,
    core: 0.98,
    out: 1.0,
    up: 0.9,
    fl: 0.9,
    one: 1,
    blunt: 1,
    wide: 1.08,
  },
  tuft: {
    sp: 1.0,
    r: 1.08,
    len: 1.2,
    dome: 0.8,
    rough: 0.5,
    forks: 1.2,
    taper: 0.62,
    flat: 0.2,
    jit: 0.25,
    splay: 1.0,
    wob: 0.35,
    grp: 1.35,
    fan: 1.3,
    clump: 1.3,
    tall: 1.15,
    core: 0.95,
    out: 1.0,
    up: 1.0,
    fl: 1.1,
    wide: 0.97,
  },
  swept: {
    sp: 1.08,
    r: 1.12,
    len: 1.45,
    dome: 0.55,
    rough: 0.55,
    forks: 1.2,
    taper: 0.6,
    flat: 0,
    jit: 0.3,
    splay: 0.8,
    wob: 0.3,
    grp: 1.0,
    fan: 0.9,
    clump: 1.2,
    tall: 1.1,
    core: 1.0,
    out: 1.05,
    up: 0.9,
    fl: 1.2,
    sweep: 0.9,
  },
  brush: {
    sp: 1.35,
    r: 1.25,
    len: 1.5,
    dome: 0.7,
    rough: 0.55,
    forks: 2.0,
    taper: 0.64,
    flat: 0,
    jit: 0.3,
    splay: 1.0,
    wob: 0.35,
    grp: 1.0,
    fan: 1.0,
    clump: 1.2,
    tall: 1.05,
    core: 0.95,
    out: 1.1,
    up: 0.9,
    fl: 0.85,
    brush: 1,
    wide: 1.05,
  },
  infill: { sp: 0.95, r: 1.1, len: 0.9, dome: 0.7, rough: 0.6, forks: 0.8, taper: 0.6, flat: 0 },
};

export function growCushion(M, s, F, rng, g, name) {
  const K = HAB[name] || HAB.corymb;
  const small = name === 'infill',
    N = K.jit ? K : null,
    nk = (v, d = 1) => (N && v !== undefined ? v : d);
  const e = detail(s),
    R = s.rmean;
  const kin = new Rng(N ? hash(g.kin || 1, 78, 1) : hash(Math.floor((g.habit || 0) * 65536), 77, 1));
  const habit = clamp(mix(rng.next(), kin.next(), s.clone ? 0.6 : 0), 0, 1);
  const lod = e < 0.02 ? 0 : e < 0.04 ? 1 : e < 0.07 ? 2 : 3;
  const near = s.dist < 6 && !small,
    fine = small ? 0 : 1 - sstep(6, 10, s.dist);
  const sp0 = 0.043 * K.sp * rng.range(0.9, 1.15);
  let sp = Math.max(sp0 * [1.06, 1.05, 1, 1][lod], e * [2.1, 2.1, 1.9, 2.0][lod] * (N ? K.sp : 1 + (K.sp - 1) * 0.5));
  const r0 = 0.0095 * K.r * (sp / sp0) ** 0.9 * rng.range(0.9, 1.1) * [1, 1.06, 1.15, 1.15][lod];
  if (small) sp = clamp(sp, R * 0.22, Math.max(R * 0.5, sp * 0.8));
  const rise = Math.max(0, Math.min(R, 0.9) - 0.15) * mix(0.16, 0.3, habit);
  let H = Math.min(
    s.hmax,
    (0.08 + 0.04 * habit + rise) *
      rng.range(0.85, 1.15) *
      mix(0.9, 1.2, kin.next()) *
      mix(0.8, 1.12, sstep(0.1, 0.8, s.life)) +
      Math.min(R, 0.3) * 0.08,
  );
  if (N) H = Math.min(Math.max(H, s.hmax), H * N.tall);
  if (small) H = clamp((g.H || 0.15) * 0.75, 0.06, Math.max(0.08, H * 1.2));
  const wear = sat(g.wear ?? 0.3),
    fuse = sat(g.fuse || 0);
  const dome = K.dome + 0.15 * (habit - 0.5);
  const mat0 = M.mat,
    uv0 = M.uvs;
  M.mat = PAT.TUFT;
  M.uvs = 1 / 0.4;
  const base = growBody(M, s, F, rng, {
    scale: small ? 0.85 : 0.97,
    h:
      Math.max((H / R) * 0.8, (H - 0.09) / R) *
      (small ? [0.6, 0.65, 0.75, 0.85] : [0.8, 0.85, 0.92, 0.95])[lod] *
      nk(K.core),
    lobe: 1.4,
    clean: true,
    coarse: 2,
    minA: 8,
    maxA: small ? 12 : 28,
    minR: 2,
    maxR: small ? 3 : 8,
    ao: [0.42, 0.5, 0.6, 0.7][lod],
    edge: 0.05,
  });
  M.mat = mat0;
  M.uvs = uv0;
  const ph = rng.range(0, 100);
  const L = [s.lx, s.ly, s.lz];
  const sides = (small ? [4, 3, 3, 3] : [5, 4, 3, 3])[lod] + (K.blunt && lod < 3 ? 1 : 0);
  const splay = rng.range(0.55, 0.95) * nk(K.splay),
    rough = K.rough * rng.range(0.85, 1.15) * mix(1, 0.75, sstep(0.1, 0.35, H));
  const taper = K.taper + rng.sym(0.05);
  const forks =
    [rng.range(1.8, 2.4), rng.range(1.0, 1.5) + 0.25 * fine, rng.range(0.65, 0.95), small ? 0.4 : 0][lod] *
    mix(1, K.forks, lod < 2 || N ? 1 : 0.5);
  const scarA = rng.range(0, TAU),
    scar = !small && rng.chance(0.1 + 0.4 * sstep(0.3, 0.9, wear)),
    scarR = rng.range(0.2, 0.6) * R;
  const su = Math.cos(scarA) * scarR,
    sv = Math.sin(scarA) * scarR;
  const cr = Math.max(rng.range(0.12, 0.18), R * 0.55),
    nC = K.one && R < 0.5 ? 1 : clamp(Math.round((R / cr) ** 2 * 0.7), 1, 5),
    C = [];
  const a00 = rng.range(0, TAU);
  for (let c = 0; c < nC; c++) {
    const a = a00 + c * 2.4 + rng.sym(0.4),
      r = nC === 1 ? 0 : s.r(a) * Math.sqrt((c + 0.4) / nC) * 0.75;
    C.push({
      x: Math.cos(a) * r,
      z: Math.sin(a) * r,
      r: nC === 1 ? R : (R / Math.sqrt(nC)) * rng.range(1.05, 1.4),
      h: nC === 1 ? 1 : rng.range(0.8, 1.1),
      lx: rng.sym(0.4),
      lz: rng.sym(0.4),
      tone: rng.next(),
    });
  }
  const n = Math.ceil((s.rmax * 1.2 * nk(K.wide)) / (sp * 0.86));
  const rot = rng.range(0, TAU),
    rc = Math.cos(rot),
    rs = Math.sin(rot);
  const segs =
    (near && R < 0.45) || (N && K.len > 1.4 && lod < 2)
      ? 3
      : lod === 2 || (small && lod)
        ? N && lod === 2
          ? 2
          : 1
        : 2;
  const tipMax = [0.7, 0.62, 0.5, 0.4][lod],
    ao0 = AO0[lod],
    aoL = AO1[lod];
  const tr = new Rng(s.seed + 3301),
    gk = [0.8, 0.85, 0.8, 0.65][lod] * nk(K.grp),
    tR = clamp(0.4 * R, Math.max(0.07, sp * 1.8), 0.24) * nk(K.clump);
  const nT = clamp(Math.round((R / tR) ** 2 * 1.3), 2, 14),
    T = TT;
  for (let q = 0; q < nT; q++) {
    const a = q * 2.4 + tr.sym(0.6),
      r = s.r(a) * Math.sqrt((q + 0.5) / nT) * 0.85;
    T[q * 4] = Math.cos(a) * r;
    T[q * 4 + 1] = Math.sin(a) * r;
    T[q * 4 + 2] = tR * tr.range(0.8, 1.25);
    T[q * 4 + 3] = tr.range(0.58, 1.12);
  }
  let top = 0;
  M.canopy = [0.55, 0.7, 0.8, 0.8][lod];
  const shoot = (0.11 + 0.04 * habit) * K.len * (small ? clamp((g.H || 0.15) / 0.2, 0.6, 1) : 1);
  const ceilY = small
    ? (g.H || 0.15) * 1.1 + 0.02
    : g.kind === 'reef' && g.H > 0
      ? g.H * 1.03 * Math.max(1, nk(K.tall))
      : 1e9;
  const swA = N ? kin.range(0, TAU) : 0,
    swK = N ? K.sweep || 0 : 0,
    wb = 0.5 * nk(K.wob, 0.5),
    jt = nk(K.jit, 0.35);
  const reachMax = Math.max(0.01, s.rmax * 1.3) * nk(K.wide) * 1.16,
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
      if (r > sr * nk(K.wide) * 1.16 - r0 * 1.5) continue;
      const lim =
        sr *
        nk(K.wide) *
        mix(1.13 - 0.14 * (0.5 + 0.5 * noise(Math.cos(a) * 2 + ph, Math.sin(a) * 2, 0)), 1.1 + 0.05 * fuse, ct);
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
      const gd = s.groundAF(a, r / sr),
        yb = base.heightAtAR(x, z, a, r);
      const y0 = Math.max(gd - 0.01, yb - 0.02);
      const ceil =
        H *
        cl.h *
        (1 - dome * (1 - 0.35 * ct) * f * f) *
        Math.max(0.45, 1 + rough * (noise(x * 7 + ph, 1, z * 7) * 1.1 + noise(x * 16, 2 + ph, z * 16) * 0.6));
      const want = ceil * (1 - Math.exp(-(age * 4 + 1.6))) - (y0 - gd);
      let len =
        clamp(Math.max(want, Math.min(shoot, ceil) * 0.8), sp * 0.6, Math.max(shoot * 1.3, sp * 2)) *
        (N ? 0.97 + rng.sym(jt) : rng.range(0.6, 1.3));
      if (K.flat)
        len = mix(
          len,
          N
            ? Math.max(shoot * 1.1, sp * 1.8, len * 0.8) * (1 + rng.sym(jt))
            : Math.min(shoot, Math.max(shoot, sp * 1.6)),
          K.flat,
        );
      if (y0 + len > ceilY) len = Math.max(len * 0.7, ceilY - y0);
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
      const lean = (0.15 + 0.85 * f * f) * splay * (1 - 0.25 * ct * fe);
      const qx = x - cl.x + x * 0.4,
        qz = z - cl.z + z * 0.4,
        ql = Math.hypot(qx, qz) + 0.02,
        ox = (qx / ql) * lean,
        oz = (qz / ql) * lean;
      const swx = noise(x * 9, 3 + ph, z * 9) * 0.55,
        swz = noise(x * 9 + 7, 5 + ph, z * 9) * 0.55;
      let dx = ox + swx + cl.lx * 0.5 + L[0] * 0.4 + rng.sym(wb) + Math.cos(swA) * swK,
        dy = 0.65 + L[1] * 0.4 + (N && K.one ? 0.15 : 0),
        dz = oz + swz + cl.lz * 0.5 + L[2] * 0.4 + rng.sym(wb) + Math.sin(swA) * swK;
      const bend = (rng.range(0.25, 0.6) * 1.0) / Math.max(1, segs - 1);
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
          const u = 1 / (segs - 1);
          dx += L[0] * bend + rng.sym(0.12) - ox * 0.3 * u;
          dy += (L[1] + 0.3) * bend;
          dz += L[2] * bend + rng.sym(0.12) - oz * 0.3 * u;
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
      const hk = Math.max(
          N ? 0.4 : 0.5,
          mix(1 - 0.55 * gk, Math.min(1.05, th + 0.08) * (N && K.grp > 1 ? 1.15 : 1), sstep(-0.1, 0.6, gv)),
        ),
        fan = 0.75 * len * gk * nk(K.fan);
      for (let k = 1; k <= segs; k++) {
        const t = k / segs;
        P[k * 3 + 1] = y0 + (P[k * 3 + 1] - y0) * hk;
        P[k * 3] += tx * fan * t;
        P[k * 3 + 2] += tz * fan * t;
      }
      const rr = r0 * rng.range(0.8, 1.2) * mix(1, rk, grp);
      for (let k = 0; k <= segs; k++)
        Rr[k] =
          rr *
          mix(1.3, broken ? 1.0 : lod >= 2 && !N ? 0.6 : taper, TP[k]) *
          (near && k > 0 && k < segs ? rng.range(0.92, 1.1) : 1);
      const lift = sat(0.5 + (y0 + len - gd - H * 0.7) / (H * 0.8));
      ao1 = Math.min(1, (aoL + (1 - aoL) * lift) * mix(1 - 0.08 * gk, 1.25, grp));
      tone = sat(0.5 + (cl.tone * 0.5 + rng.next() * 0.5 - 0.5) * (1 - 0.3 * lod));
      tipK = broken ? 0 : rng.range(0.6, 1.1) * tipMax * mix(0.7, 1.1, grp);
      if (K.blunt && !broken && lod < 2) knobLimb(M, s, P, Rr, segs + 1, sides, attr, 0.9, tone * 6, 1, 0.15);
      else if (near && !broken) knobLimb(M, s, P, Rr, segs + 1, sides, attr, 1.1, tone * 6, lod === 0 ? 1 : 0, 0.14);
      else limb(M, s, P, Rr, segs + 1, sides, attr, broken ? 0.1 : lod >= 2 ? 1.0 : 1.1, tone * 6, 0);
      if (!broken) {
        const nb = Math.floor(forks + rng.next()),
          b0 = rng.range(0, TAU);
        for (let b = 0; b < nb; b++) {
          const w = (K.brush ? 0.2 + (0.7 * (b + rng.next())) / nb : rng.range(0.3, 0.65)) * segs,
            kk = Math.min(segs - 1, w | 0),
            ww = w - kk,
            m = kk * 3;
          const bx = mix(P[m], P[m + 3], ww),
            by = mix(P[m + 1], P[m + 4], ww),
            bz = mix(P[m + 2], P[m + 5], ww);
          const ba = b0 + (K.brush ? b * 2.4 : (b / nb) * TAU) + rng.sym(0.5),
            ca = Math.cos(ba),
            sa = Math.sin(ba);
          const bl = clamp(len * rng.range(0.42, 0.75), sp * 0.5, sp * 1.7) * mix(0.85, 1.1, grp) * nk(K.fl),
            out = rng.range(0.5, 1.0) * nk(K.out),
            up = nk(K.up);
          Q[0] = bx;
          Q[1] = by;
          Q[2] = bz;
          nq = 3;
          if (lod === 0 && !small) {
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
            Q[3] = bx + (ca * out + dx * 0.7 * up) * bl;
            Q[4] = by + (dy * 0.7 * up + 0.1) * bl;
            Q[5] = bz + (sa * out + dz * 0.7 * up) * bl;
            Qr[0] = rr * 1.1;
            Qr[1] = rr * 0.7;
          }
          tp = tipK * rng.range(0.6, 1);
          qa = mix(ao0, ao1, 0.45);
          limb(M, s, Q, Qr, nq, nq === 3 ? 4 : 3, attrQ, 0.8, ba);
        }
      }
      if (y0 + len > top) top = y0 + len;
    }
  M.canopy = 0;
  return { H: Math.max(top, 0.05) };
}
