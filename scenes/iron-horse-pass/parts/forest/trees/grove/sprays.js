import { TS, growTree } from './grow.js';

export const NS = 4096;
export const NS0 = 2560;
export const SW = 12;
export const NT = 10;
const cl = (x, a, b) => (x < a ? a : x > b ? b : x),
  mix = (a, b, t) => a + (b - a) * t;
const b8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const pk = (a, b, c, d) => (b8(a) | (b8(b) << 8) | (b8(c) << 16) | (b8(d) << 24)) >>> 0;
function rng(seed) {
  let a = (Math.imul(seed | 0, 2654435761) ^ 0x5bd1e995) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const quant = (a, f) => {
  if (!a.length) return 0;
  const s = Float64Array.from(a).sort();
  return s[Math.min(s.length - 1, (s.length * f) | 0)];
};

export const FILL = { larch: 3.5, conifer: 4.5, refL: 8, refC: 14, rk: 1.6 };

export function buildSprays(S, sunEl, opt = {}) {
  const T = opt.tree || growTree({ ...S, detail: opt.detail || 0.5 });
  const d = T.d,
    n = Math.max(0, T.n | 0),
    H = T.H > 0 ? T.H : S.H || 15,
    ih = 1 / H;
  const sp = T.sp || S.sp,
    larch = sp === 'larch',
    dead = sp === 'snag',
    pine = sp === 'pine';
  const turn = opt.turn || 0,
    tc = Math.cos(turn),
    ts = Math.sin(turn);
  const R = rng((S.seed || 1) * 7 + ((turn * 100) | 0)),
    sg = () => R() * 2 - 1;
  const P = new Float32Array(n * 3),
    A = new Float32Array(n * 3),
    AR = new Float32Array(n),
    TN = new Float32Array(n),
    KD = new Uint8Array(n),
    LB = new Int32Array(n),
    RD = new Float32Array(n);
  let tot = 0,
    nf = 0,
    t1s = 0,
    t2s = 0;
  for (let i = 0; i < n; i++) {
    const o = i * TS;
    let x = d[o] * ih,
      y = d[o + 1] * ih,
      z = d[o + 2] * ih,
      ax = d[o + 3] * ih || 0,
      ay = d[o + 4] * ih || 0,
      az = d[o + 5] * ih || 0;
    if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z))) {
      x = y = z = 0;
    }
    if (turn) {
      let q = x;
      x = tc * q - ts * z;
      z = ts * q + tc * z;
      q = ax;
      ax = tc * q - ts * az;
      az = ts * q + tc * az;
    }
    const r = Math.max((d[o + 6] || 0) * ih, 1e-5),
      l = Math.sqrt(ax * ax + ay * ay + az * az),
      k = d[o + 8] | 0;
    P[i * 3] = x;
    P[i * 3 + 1] = y;
    P[i * 3 + 2] = z;
    A[i * 3] = ax;
    A[i * 3 + 1] = ay;
    A[i * 3 + 2] = az;
    RD[i] = r;
    KD[i] = k > 0 ? Math.min(k, 2) : 0;
    LB[i] = Number.isFinite(d[o + 9]) ? d[o + 9] | 0 : -1;
    TN[i] = cl(d[o + 7] || 0, 0, 1);
    AR[i] = (2 * l + 1.6 * r) * 2 * r;
    if (!KD[i]) {
      tot += AR[i];
      nf++;
      t1s += TN[i];
      t2s += TN[i] * TN[i];
    }
  }
  const leafy = nf > 50 && !dead;
  const tm = nf ? t1s / nf : 0.5,
    tsd = nf ? Math.max(0.04, Math.sqrt(Math.max(0, t2s / nf - tm * tm))) : 0.2;
  const NB = 24,
    reach = new Float32Array(NB),
    cxb = new Float32Array(NB * 3);
  let y0 = 0.2,
    y1 = 1;
  if (leafy) {
    const ys = [],
      st = Math.max(1, (n / 2500) | 0);
    for (let i = 0; i < n; i += st) if (!KD[i]) ys.push(P[i * 3 + 1]);
    y0 = cl(quant(ys, 0.01), 0, 0.8);
    y1 = cl(quant(ys, 0.998), y0 + 0.15, 1.3);
  }
  const span = y1 - y0,
    bandOf = (y) => cl((((y - y0) / span) * NB) | 0, 0, NB - 1);
  for (let i = 0; i < n; i++)
    if (KD[i] && LB[i] < 0 && Math.abs(A[i * 3 + 1]) > 2 * Math.hypot(A[i * 3], A[i * 3 + 2]) && RD[i] > 0.002) {
      const b = bandOf(P[i * 3 + 1]) * 3,
        w = RD[i] * RD[i];
      cxb[b] += P[i * 3] * w;
      cxb[b + 1] += P[i * 3 + 2] * w;
      cxb[b + 2] += w;
    }
  {
    let lx = 0,
      lz = 0;
    for (let b = 0; b < NB; b++) {
      if (cxb[b * 3 + 2] > 0) {
        lx = cxb[b * 3] / cxb[b * 3 + 2];
        lz = cxb[b * 3 + 1] / cxb[b * 3 + 2];
      }
      cxb[b * 3] = lx;
      cxb[b * 3 + 1] = lz;
    }
  }
  let outline = 0,
    rmax = 0.05;
  if (leafy) {
    const m2 = new Float32Array(NB * 2);
    for (let i = 0; i < n; i++) {
      if (KD[i]) continue;
      const b = bandOf(P[i * 3 + 1]),
        dx = P[i * 3] - cxb[b * 3],
        dz = P[i * 3 + 2] - cxb[b * 3 + 1];
      m2[b * 2] += (dx * dx + dz * dz) * AR[i];
      m2[b * 2 + 1] += AR[i];
    }
    const raw = new Float32Array(NB);
    for (let b = 0; b < NB; b++) raw[b] = m2[b * 2 + 1] > 0 ? Math.sqrt(m2[b * 2] / m2[b * 2 + 1]) * 1.45 : 0;
    for (let b = 0; b < NB; b++) {
      const a = raw[Math.max(0, b - 1)],
        c = raw[Math.min(NB - 1, b + 1)];
      reach[b] = Math.max(0.015, 0.5 * raw[b] + 0.25 * (a + c));
      outline += (2 * reach[b] * span) / NB;
      rmax = Math.max(rmax, reach[b]);
    }
  }
  const E = [];
  const add = (x, y, z, ax, ay, az, w, kind, tone, pri, limb) => {
    const e = { x, y, z, ax, ay, az, w, kind, tone, pri, limb, area: w };
    E.push(e);
    return e;
  };
  const wood = [];
  for (let i = 0; i < n; i++) if (KD[i]) wood.push(i);
  const lenOf = (i) => Math.hypot(A[i * 3], A[i * 3 + 1], A[i * 3 + 2]);
  const trunk = wood.filter(
    (i) => LB[i] < 0 && Math.abs(A[i * 3 + 1]) > 1.5 * Math.hypot(A[i * 3], A[i * 3 + 2]) && RD[i] > 0.0015,
  );
  {
    let top = 0;
    for (const i of trunk) top = Math.max(top, P[i * 3 + 1] + Math.abs(A[i * 3 + 1]));
    if (top > 0.1) {
      const sl = new Array(NT).fill(-1);
      for (const i of trunk) {
        const a = Math.max(0, Math.floor(((P[i * 3 + 1] - Math.abs(A[i * 3 + 1])) / top) * NT)),
          b = Math.min(NT - 1, Math.floor(((P[i * 3 + 1] + Math.abs(A[i * 3 + 1])) / top) * NT));
        for (let s = a; s <= b; s++) if (sl[s] < 0 || RD[i] > RD[sl[s]]) sl[s] = i;
      }
      let last = sl.find((i) => i >= 0);
      const at = (i, y) => {
        const k = A[i * 3 + 1] ? (y - P[i * 3 + 1]) / A[i * 3 + 1] : 0;
        return [P[i * 3] + A[i * 3] * cl(k, -2, 2), P[i * 3 + 2] + A[i * 3 + 2] * cl(k, -2, 2)];
      };
      for (let s = 0; s < NT; s++) {
        const i = sl[s] >= 0 ? (last = sl[s]) : last,
          ya = s ? (s / NT) * top : -0.03,
          yb = ((s + 1) / NT) * top,
          a = at(i, ya),
          b = at(i, yb);
        add(
          (a[0] + b[0]) / 2,
          (ya + yb) / 2,
          (a[1] + b[1]) / 2,
          (b[0] - a[0]) / 2,
          ((yb - ya) / 2) * 1.04,
          (b[1] - a[1]) / 2,
          cl(RD[i] * 0.9, 0.0022, 0.02),
          KD[i] > 1 || dead ? 3 : 1,
          R(),
          -1,
          -1,
        );
      }
    }
  }
  const isTrunk = new Set(trunk);
  const limbsW = wood
    .filter((i) => !isTrunk.has(i) && lenOf(i) > 0.006)
    .sort((a, b) => RD[b] * lenOf(b) - RD[a] * lenOf(a));
  const nW = Math.min(limbsW.length, leafy ? (larch ? 160 : 80) : 900);
  for (let j = 0; j < nW; j++) {
    const i = limbsW[j],
      k = leafy ? 1 : 1.15;
    add(
      P[i * 3],
      P[i * 3 + 1],
      P[i * 3 + 2],
      A[i * 3] * k,
      A[i * 3 + 1] * k,
      A[i * 3 + 2] * k,
      Math.max(RD[i] * 1.2, 0.0028),
      KD[i] > 1 || dead ? 3 : 2,
      R(),
      leafy ? 0.05 + j / nW : (j / nW) * 0.8 + R() * 0.2,
      LB[i],
    );
  }
  const airy = cl(+(T.airy ?? S.airy) || 0, 0, 1);
  const hint = T.spray || S.spray || {},
    arch = T.arch === 'larch' || S.arch === 'larch',
    grown = !!(T.spray || S.spray || T.arch);
  const hv = (k, d, a, b) => (Number.isFinite(hint[k]) ? cl(hint[k], a, b) : d);
  const keep = arch ? Math.max(airy, 0.6) : airy;
  let area = 0,
    fillK = 1;
  if (leafy) {
    const core = (opt.core ?? hv('core', larch ? 0.1 : 0.16, 0, 0.3)) * (1 - airy);
    const want = Math.round((NS - E.length - 24) * (1 - core));
    const rel = tot / Math.max(outline, 0.02) / (larch ? FILL.refL : FILL.refC);
    fillK =
      (S.dens > 0 ? cl(S.dens, larch ? 0.5 : 0.7, 1.1) : cl(Math.pow(rel, 0.3), 0.8, 1.1)) *
      (S.cls === 'sparse' ? 0.85 : 1);
    area = (larch ? FILL.larch : FILL.conifer) * outline * fillK * (opt.fill || 1);
    const per = tot / Math.min(want, nf);
    const share = new Float32Array(NB).fill(1);
    if (!pine) {
      const have = new Float32Array(NB);
      for (let i = 0; i < n; i++) if (!KD[i]) have[bandOf(P[i * 3 + 1])] += AR[i];
      let ws = 0;
      const goal = new Float32Array(NB);
      for (let b = 0; b < NB; b++)
        if (have[b] > 0) {
          goal[b] = reach[b] + 0.03;
          ws += goal[b];
        }
      const even = (opt.even ?? hv('even', 0.5, 0, 1)) * (1 - airy);
      for (let b = 0; b < NB; b++) if (have[b] > 0) share[b] = cl(mix(1, goal[b] / ws / (have[b] / tot), even), 0.6, 4);
    }
    let acc = 0,
      sx = 0,
      sy = 0,
      sz = 0,
      sw = 0,
      dx = 0,
      dy = 0,
      dz = 0,
      stn = 0,
      fx = 0,
      fy = 0,
      fz = 0,
      lx = 0,
      ly = 0,
      lz = 0,
      lb = -2,
      cnt = 0,
      made = 0;
    const flush = () => {
      if (sw <= 0) return;
      const x = sx / sw,
        y = sy / sw,
        z = sz / sw;
      let ex = lx - fx,
        ey = ly - fy,
        ez = lz - fz;
      if (ex * dx + ey * dy + ez * dz < 0) {
        ex = -ex;
        ey = -ey;
        ez = -ez;
      }
      let ax = dx + ex * sw * 20,
        ay = dy + ey * sw * 20,
        az = dz + ez * sw * 20;
      const e = add(x, y, z, ax, ay, az, cl(sw / per, 0.5 - 0.25 * keep, 1.6 + 0.4 * keep), 0, stn / sw, 0, lb);
      e.cnt = cnt;
      made++;
      sx = sy = sz = sw = dx = dy = dz = stn = 0;
      cnt = 0;
    };
    for (let i = 0; i < n; i++) {
      if (KD[i]) continue;
      const x = P[i * 3],
        y = P[i * 3 + 1],
        z = P[i * 3 + 2],
        w = AR[i] * share[bandOf(y)];
      if (cnt && (LB[i] !== lb || (x - lx) ** 2 + (y - ly) ** 2 + (z - lz) ** 2 > 0.0006)) {
        if (acc > per * 0.35) {
          acc -= per;
          flush();
        } else if (cnt) {
          /*                                                       */ if (
            (x - lx) ** 2 + (y - ly) ** 2 + (z - lz) ** 2 >
            0.0006
          ) {
            acc -= per;
            flush();
          }
        }
      }
      if (!cnt) {
        fx = x;
        fy = y;
        fz = z;
        lb = LB[i];
      }
      let ax = A[i * 3],
        ay = A[i * 3 + 1],
        az = A[i * 3 + 2];
      const il = 1 / (Math.sqrt(ax * ax + ay * ay + az * az) || 1);
      if (cnt && ax * dx + ay * dy + az * dz < 0) {
        ax = -ax;
        ay = -ay;
        az = -az;
      }
      sx += x * w;
      sy += y * w;
      sz += z * w;
      sw += w;
      dx += ax * il * w;
      dy += ay * il * w;
      dz += az * il * w;
      stn += TN[i] * w;
      lx = x;
      ly = y;
      lz = z;
      cnt++;
      acc += w;
      if (acc >= per) {
        acc -= per;
        flush();
      }
    }
    if (acc > 0) flush();
    let F = E.filter((e) => !e.kind);
    if (F.length > want) {
      const keep = want / F.length;
      let c = R();
      for (const e of F) {
        c += keep;
        if (c >= 1) c -= 1;
        else e.drop = 1;
      }
      let w = 0;
      for (const e of E) if (!e.drop) E[w++] = e;
      E.length = w;
      F = E.filter((e) => !e.kind);
    }
    const limbs = T.limbs || [];
    for (const e of F) {
      const b = bandOf(e.y),
        rx = e.x - cxb[b * 3],
        rz = e.z - cxb[b * 3 + 1],
        rl = Math.hypot(rx, rz) || 1e-4,
        u = cl((e.y - y0) / span, 0, 1),
        rad = rl / reach[b];
      let ax = e.ax,
        ay = e.ay,
        az = e.az,
        l = Math.hypot(ax, ay, az) || 1;
      ax /= l;
      ay /= l;
      az /= l;
      let ox = rx / rl,
        oz = rz / rl,
        oy = larch
          ? -0.12 + 0.5 * cl((u - 0.65) / 0.35, 0, 1)
          : pine
            ? 0.5
            : -0.3 + 0.18 * u + 0.4 * cl((u - 0.67) / 0.33, 0, 1);
      const L = limbs[e.limb];
      if (L && Number.isFinite(L.ex) && Number.isFinite(L.x)) {
        let qx = (L.ex - L.x) * ih,
          qy = (L.ey - L.y) * ih,
          qz = (L.ez - L.z) * ih;
        if (turn) {
          const q = qx;
          qx = tc * q - ts * qz;
          qz = ts * q + tc * qz;
        }
        const ql = Math.hypot(qx, qy, qz);
        if (ql > 1e-3) {
          ox = mix(ox, qx / ql, 0.6);
          oz = mix(oz, qz / ql, 0.6);
          oy = mix(oy, cl(qy / ql, -0.5, 0.8) - 0.1, 0.25);
        }
      }
      const own = mix(opt.own ?? hv('own', pine ? 0.3 : 0.8, 0, 1), 1, airy),
        up = cl((u - 0.9) / 0.1, 0, 1);
      const hang = arch && ay < -0.55;
      if (ax * ox + az * oz < -0.2 && !hang) {
        ax = -ax;
        az = -az;
      }
      const jit = (larch ? 0.16 : 0.12) * (1 - 0.6 * keep);
      if (hang) {
        e.hang = 1;
        ax += sg() * 0.08;
        az += sg() * 0.08;
      } else {
        ax = mix(ox, ax, own) * (1 - 0.6 * up) + sg() * jit;
        ay = mix(oy, cl(ay, -0.9, 0.85), own) + up * 0.9 + sg() * (larch ? 0.2 : 0.1);
        az = mix(oz, az, own) * (1 - 0.6 * up) + sg() * jit;
      }
      l = Math.hypot(ax, ay, az) || 1;
      e.ax = ax / l;
      e.ay = ay / l;
      e.az = az / l;
      const rim = cl((rad - 0.6) / 0.5, 0, 1);
      e.w =
        Math.pow(e.w, 0.5 + 0.3 * keep) *
        (1.2 - 0.55 * rim) *
        (0.65 + 0.35 * Math.min(1, (1 - u) * 2.5)) *
        (0.8 + 0.4 * R());
      e.gt = cl((e.tone - tm) / tsd, -2.5, 2.5);
      e.tone = cl(0.46 + ((e.tone - tm) / tsd) * 0.15 + sg() * (grown ? 0.1 : 0.16), 0.03, 0.97);
      e.pri = R();
    }
    const nc = Math.min(NS - E.length - 20, Math.round((F.length * core) / (1 - core)));
    const cw = new Float32Array(NB);
    for (const e of F) cw[bandOf(e.y)] += 1;
    let cs = 0;
    for (let b = 0; b < NB; b++) {
      cw[b] = (arch ? cw[b] / 20 : Math.sqrt(cw[b])) * reach[b];
      cs += cw[b];
    }
    const sec = new Float32Array(NB * 8),
      secOf = (x, z, b) =>
        b * 8 + (Math.floor(((Math.atan2(z - cxb[b * 3 + 1], x - cxb[b * 3]) + 3.1416) / 6.2832) * 8) & 7);
    let secM = 0;
    if (grown) {
      for (const e of F) sec[secOf(e.x, e.z, bandOf(e.y))]++;
      secM = F.length / (NB * 8);
    }
    for (let j = 0; j < nc && cs > 0; j++) {
      let q = ((j + R()) / nc) * cs,
        b = 0;
      while (b < NB - 1 && q > cw[b]) q -= cw[b++];
      const y = y0 + ((b + R()) / NB) * span * 0.97 + span * 0.01,
        a = R() * 6.2832,
        r = reach[b] * (larch ? 0.5 : 0.6) * Math.sqrt(R());
      if (grown && b < NB - 4) {
        const s8 = secOf(cxb[b * 3] + Math.cos(a), cxb[b * 3 + 1] + Math.sin(a), b);
        if (sec[s8] + 0.5 * (sec[Math.max(0, s8 - 8)] + sec[s8 + 8]) < secM * (arch ? 0.6 : 0.3)) continue;
      }
      add(
        cxb[b * 3] + Math.cos(a) * r,
        y,
        cxb[b * 3 + 1] + Math.sin(a) * r,
        Math.cos(a) * 0.85,
        -0.5 + 0.4 * sg(),
        Math.sin(a) * 0.85,
        0.95,
        0,
        0.25 + 0.3 * R(),
        R(),
        -1,
      ).core = 1;
    }
    if (!pine) {
      const b = (NB - 1) * 3;
      for (let j = 0; j < 20 && E.length < NS; j++) {
        const a = R() * 6.283,
          r = 0.008 * R();
        add(
          cxb[b] + Math.cos(a) * r,
          y1 - R() * 0.08,
          cxb[b + 1] + Math.sin(a) * r,
          Math.cos(a) * 0.3,
          1,
          Math.sin(a) * 0.3,
          0.6,
          0,
          0.68,
          R() * 0.3,
          -1,
        );
      }
    }
    F = E.filter((e) => !e.kind);
    let wq = 0;
    for (const e of F) wq += e.w;
    const aspect0 = opt.aspect ?? (arch ? 0.29 : larch ? 0.33 : 0.31);
    for (const e of F) {
      const aspect = e.hang ? aspect0 * 0.75 : aspect0;
      e.area = (area * e.w) / wq;
      const hl = Math.sqrt(e.area / aspect),
        l = Math.hypot(e.ax, e.ay, e.az) || 1;
      e.ax *= hl / l;
      e.ay *= hl / l;
      e.az *= hl / l;
      e.w = hl * aspect;
    }
  }
  for (const e of E) if (e.kind) e.area = Math.hypot(e.ax, e.ay, e.az) * 2 * e.w;
  const GX = 20,
    GY = 56,
    ext = Math.max(0.12, rmax * 1.5),
    cs = (2 * ext) / GX,
    cy = 1.1 / GY,
    NC = GX * GX * GY,
    SY = GX * GX;
  const D = new Float32Array(NC);
  const cellOf = (x, y, z) => {
    const i = Math.floor((x + ext) / cs),
      j = Math.floor((y + 0.02) / cy),
      k = Math.floor((z + ext) / cs);
    return i < 0 || j < 0 || k < 0 || i >= GX || j >= GY || k >= GX ? -1 : (j * GX + k) * GX + i;
  };
  for (const e of E) {
    if (e.kind === 1 || (e.kind === 3 && e.pri < 0)) continue;
    const c = cellOf(e.x, e.y, e.z);
    if (c >= 0) D[c] += (e.area / (cs * cs * cy)) * 0.5;
  }
  const step = Math.min(cs, cy) * 0.8;
  const ic = 1 / cs,
    iy = 1 / cy;
  const trace = (x, y, z, dx, dy, dz, max = 80) => {
    let t = 0,
      fx = (x + ext) * ic + dx * 0.8 * step * ic,
      fy = (y + 0.02) * iy + dy * 0.8 * step * iy,
      fz = (z + ext) * ic + dz * 0.8 * step * ic;
    const sx = dx * step * ic,
      sy = dy * step * iy,
      sz = dz * step * ic;
    for (let s = 0; s < max; s++) {
      if (fx < 0 || fy < 0 || fz < 0 || fx >= GX || fy >= GY || fz >= GX) break;
      t += D[((fy | 0) * GX + (fz | 0)) * GX + (fx | 0)];
      fx += sx;
      fy += sy;
      fz += sz;
    }
    return t * step;
  };
  const el = Math.max(sunEl, 0.3),
    Lx = Math.cos(el),
    Ly = Math.sin(el);
  const sky = [[0, 1, 0, 1.3]];
  for (let q = 0; q < 6; q++) {
    const a = q * 1.0472 + 0.4,
      e2 = q & 1 ? 0.75 : 0.35;
    sky.push([Math.cos(a) * Math.cos(e2), Math.sin(e2), Math.sin(a) * Math.cos(e2), 1]);
  }
  const memo = new Map(),
    taus = [],
    aos = [];
  for (const e of E) {
    const k =
      (Math.floor(e.x / (cs * 0.75)) + 64) * 65536 +
      (Math.floor(e.y / (cy * 0.8)) + 8) * 256 +
      Math.floor(e.z / (cs * 0.75)) +
      64;
    let m = memo.get(k);
    if (!m) {
      m = { tau: trace(e.x, e.y, e.z, Lx, Ly, 0), s: sky.map((q) => trace(e.x, e.y, e.z, q[0], q[1], q[2], 52)) };
      memo.set(k, m);
    }
    e.m = m;
    if (!e.kind) taus.push(m.tau);
  }
  const kt = leafy ? 1.0 / Math.max(0.05, quant(taus, 0.5)) : 1;
  for (const m of memo.values()) {
    let v = 0,
      ws = 0,
      nx = 0,
      ny = 0,
      nz = 0;
    sky.forEach((q, i) => {
      const t = Math.exp(-m.s[i] * kt * 1.2) * q[3];
      v += t;
      ws += q[3];
      nx += q[0] * t;
      ny += q[1] * t;
      nz += q[2] * t;
    });
    m.ao = v / ws;
    m.n = [nx, ny, nz];
  }
  for (const e of E) if (!e.kind) aos.push(e.m.ao);
  const alo = quant(aos, 0.05),
    ahi = Math.max(alo + 0.1, quant(aos, 0.97));
  const J = new Float32Array(NC);
  if (leafy) {
    const src = new Float32Array(NC),
      wsum = new Float32Array(NC);
    for (const e of E)
      if (!e.kind) {
        const c = cellOf(e.x, e.y, e.z);
        if (c >= 0) {
          src[c] += Math.exp(-e.m.tau * kt * 1.5) * e.area;
          wsum[c] += e.area;
        }
      }
    for (let c = 0; c < NC; c++) src[c] = wsum[c] ? (src[c] / wsum[c]) * (1 - Math.exp(-D[c] * kt * cs * 2)) : 0;
    let a = src.slice(),
      b = new Float32Array(NC);
    const om = larch ? 0.85 : 0.6;
    let j0 = GY,
      j1 = 0;
    for (let c = 0; c < NC; c++)
      if (src[c] > 0) {
        const j = (c / SY) | 0;
        if (j < j0) j0 = j;
        j1 = j;
      }
    j0 = Math.max(1, j0 - 4);
    j1 = Math.min(GY - 2, j1 + 4);
    for (let it = 0; it < 8; it++) {
      for (let j = j0; j <= j1; j++)
        for (let k = 1; k < GX - 1; k++)
          for (let i = 1, c = (j * GX + k) * GX + 1; i < GX - 1; i++, c++) {
            const g = (a[c - 1] + a[c + 1] + a[c - GX] + a[c + GX] + a[c - SY] + a[c + SY]) / 6;
            b[c] = src[c] + g * om;
            J[c] = g;
          }
      [a, b] = [b, a];
    }
  }
  const js = [];
  for (const e of E) {
    const c = cellOf(e.x, e.y, e.z);
    e.j = c >= 0 ? J[c] : 0;
    if (!e.kind) js.push(e.j);
  }
  const jn = 1 / Math.max(1e-4, quant(js, 0.95));
  const limbs = T.limbs || [],
    grp = new Map();
  for (const e of E) {
    if (e.kind || e.core) continue;
    const L = limbs[e.limb];
    const g = e.limb >= 0 ? e.limb : -1;
    e.g = g;
    if (g < 0) continue;
    let q = grp.get(g);
    if (!q) grp.set(g, (q = [0, 0, 0, 0, 0, 0]));
    q[0] += e.x;
    q[1] += e.y;
    q[2] += e.z;
    q[3] += e.y * e.y;
    q[4]++;
    q[5] = Math.max(q[5], Math.hypot(e.x, e.z));
  }
  const body = opt.body ?? 0.7,
    rk = opt.rk ?? FILL.rk;
  for (const e of E) {
    const b = bandOf(e.y),
      rr = leafy ? Math.max(0.02, (reach[b] * rk) / 1.45) : 0.1,
      u = cl((e.y - y0) / span, 0, 1);
    e.fx = (e.x - cxb[b * 3]) / rr;
    e.fz = (e.z - cxb[b * 3 + 1]) / rr;
    const rad = Math.min(1.2, Math.hypot(e.fx, e.fz));
    let tau = Math.min(6, e.m.tau * kt * 0.8),
      ao = cl(0.12 + (0.8 * (e.m.ao - alo)) / (ahi - alo), 0, 1);
    let [nx, ny, nz] = e.m.n;
    nx += e.fx;
    nz += e.fz;
    ny += 0.2;
    let l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    let ex = 0;
    const q = grp.get(e.g);
    if (q && q[4] > 3) {
      const my = q[1] / q[4],
        sd = Math.sqrt(Math.max(0, q[3] / q[4] - my * my)) + 0.006,
        out = Math.hypot(e.x, e.z) / Math.max(q[5], 0.01);
      const c1 = cellOf(e.x, e.y + 0.035, e.z),
        c2 = cellOf(e.x * 1.1, e.y + 0.07, e.z * 1.1),
        over = ((c1 >= 0 ? D[c1] : 0) + 0.6 * (c2 >= 0 ? D[c2] : 0)) * kt * cy;
      ex = cl(
        0.3 * cl((e.y - my) / sd, -1.5, 1.5) + 1.3 * (out - 0.62) + 0.9 * (Math.exp(-over * 1.5) - 0.5) - 0.05,
        -1,
        1,
      );
    } else if (e.core) ex = -0.4;
    e.t0 = tau;
    e.a0 = ao;
    if (!e.kind) {
      const dk = 0.62 * Math.min(1.1, fillK) * (1.25 - 0.6 * u);
      tau = mix(tau, Math.max(0, dk * (1.05 - 1.3 * e.fx)), body);
      ao = mix(ao, Math.min(1, 0.05 + 0.55 * rad + 0.2 * u), body);
      const ir = 1 / Math.max(rad, 0.2);
      nx = mix(nx, e.fx * ir, body);
      ny = mix(ny, 0.5 + 0.3 * ex, body);
      nz = mix(nz, e.fz * ir, body);
      l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
    }
    e.tau = tau;
    e.ao = ao;
    e.n = [nx, ny, nz];
    e.ex = ex;
    e.ms = cl(0.35 * Math.exp(-tau * 0.5) + 0.7 * Math.min(1, e.j * jn), 0, 1);
  }
  if (leafy) {
    const S1 = new Float32Array(NC),
      S2 = new Float32Array(NC);
    const pass = (a, b, st, n) => {
      for (let c = 0, q = 0, o = 0; c < NC; c++) {
        b[c] = (a[c] + (q ? a[c - st] : 0) + (q < n - 1 ? a[c + st] : 0)) / 3;
        if (++o === st) {
          o = 0;
          if (++q === n) q = 0;
        }
      }
    };
    pass(D, S1, 1, GX);
    pass(S1, S2, GX, GX);
    pass(S2, S1, SY, GY);
    const at = (x, y, z) => {
      const c = cellOf(x, y, z);
      return c >= 0 ? S1[c] : 0;
    };
    const NSEC = 8,
      secR = new Float32Array(NB * NSEC),
      secW = new Float32Array(NB * NSEC);
    const secI = (x, z) => Math.floor(((Math.atan2(z, x) + 3.1416) / 6.2832) * NSEC) & 7;
    for (const e of E) {
      if (e.kind || e.core) continue;
      const b = bandOf(e.y),
        dx = e.x - cxb[b * 3],
        dz = e.z - cxb[b * 3 + 1],
        k = b * NSEC + secI(dx, dz);
      secR[k] += dx * dx + dz * dz;
      secW[k]++;
    }
    const reachAt = (b, s) => {
      let r = 0,
        w = 0;
      for (let q = -1; q <= 1; q++) {
        const k = cl(b, 0, NB - 1) * NSEC + ((s + q + 8) & 7),
          f = q ? 0.5 : 1;
        r += secR[k] * f;
        w += secW[k] * f;
      }
      return w > 0 ? Math.sqrt(r / w) : 0;
    };
    const prot = new Float32Array(NB * NSEC);
    for (let b = 0; b < NB; b++)
      for (let s = 0; s < NSEC; s++) {
        const r = reachAt(b, s);
        let m = 0,
          w = 0;
        for (let q = -4; q <= 4; q++) {
          if (b + q < 0 || b + q >= NB) continue;
          m += reachAt(b + q, s);
          w++;
        }
        prot[b * NSEC + s] = m > 0 ? cl((r / (m / w) - 1) * 4, -1.5, 1.5) : 0;
      }
    const mass = new Map(),
      keyOf = (e) => {
        const L = limbs[e.limb];
        if (L && L.m >= 0 && T.masses) return L.m;
        const q = grp.get(e.g);
        const x = q ? q[0] / q[4] : e.x,
          y = q ? q[1] / q[4] : e.y,
          z = q ? q[2] / q[4] : e.z;
        return 1000 + Math.floor(y * 9) * 4 + (Math.floor(((Math.atan2(z, x) + 3.1416) / 6.2832) * 4) & 3);
      };
    for (const e of E) {
      if (e.kind || e.core || e.limb < 0) continue;
      e.mk = keyOf(e);
      let q = mass.get(e.mk);
      if (!q) mass.set(e.mk, (q = [0, 0, 0, 0, R() * 2 - 1]));
      q[0] += e.y;
      q[1] += e.y * e.y;
      q[2]++;
      q[3] += e.gt || 0;
    }
    let s1 = 0,
      s2 = 0,
      cnt = 0;
    for (const e of E) {
      if (e.kind) continue;
      const b = bandOf(e.y),
        dx = e.x - cxb[b * 3],
        dz = e.z - cxb[b * 3 + 1];
      const up = at(e.x * 1.05, e.y + 0.05, e.z * 1.05) + 0.7 * at(e.x * 1.1, e.y + 0.09, e.z * 1.1),
        dn = at(e.x, e.y - 0.05, e.z) + 0.7 * at(e.x, e.y - 0.09, e.z);
      const over = (dn - up) / (dn + up + 1e-3);
      let v = 1.6 * over + 0.6 * prot[b * NSEC + secI(dx, dz)] + 0.45 * (e.gt || 0) + 0.5 * e.ex;
      const q = mass.get(e.mk);
      if (q && q[2] > 8) {
        const my = q[0] / q[2],
          sd = Math.sqrt(Math.max(0, q[1] / q[2] - my * my)) + 0.01;
        v += 0.45 * cl((e.y - my) / sd, -1.5, 1.5) + 0.35 * q[4];
      } else if (e.core) v -= 0.8;
      e.rel = v;
      if (!e.core) {
        s1 += v;
        s2 += v * v;
        cnt++;
      }
    }
    const mu = s1 / Math.max(1, cnt),
      sd = Math.max(0.1, Math.sqrt(Math.max(0, s2 / Math.max(1, cnt) - mu * mu)));
    for (const e of E) if (!e.kind) e.rel = cl(((e.rel - mu) / sd) * 0.6, -1.5, 1.5);
  }
  if (leafy) {
    const cells = new Map();
    for (const e of E) {
      if (e.kind) continue;
      const c = Math.floor(cl(e.y, 0, 1.2) * 16) * 8 + (Math.floor(((Math.atan2(e.z, e.x) + 3.1416) / 6.2832) * 6) % 6);
      let l = cells.get(c);
      if (!l) cells.set(c, (l = []));
      l.push(e);
    }
    for (const l of cells.values()) {
      l.sort((p, q) => p.pri - q.pri);
      const o = R();
      l.forEach((e, i) => (e.pri = (i + o) / l.length));
    }
  }
  E.sort((a, b) => a.pri - b.pri);
  const N = Math.min(E.length, NS),
    buf = new ArrayBuffer(NS * SW * 4),
    f = new Float32Array(buf),
    w = new Uint32Array(buf);
  for (let i = 0; i < N; i++) {
    const e = E[i],
      o = i * SW;
    f[o] = e.x;
    f[o + 1] = e.y;
    f[o + 2] = e.z;
    f[o + 3] = e.w;
    f[o + 4] = e.ax;
    f[o + 5] = e.ay;
    f[o + 6] = e.az;
    f[o + 7] = e.rel || 0;
    w[o + 8] = pk(e.tau / 4, e.ao, e.tone, e.ms);
    w[o + 9] = pk(e.n[0] * 0.5 + 0.5, e.n[1] * 0.5 + 0.5, e.n[2] * 0.5 + 0.5, e.ex * 0.5 + 0.5);
    w[o + 10] = (pk((e.fx + 1.5) / 3, (e.fz + 1.5) / 3, R(), 0) | (e.kind << 24)) >>> 0;
    w[o + 11] = pk(
      e.t0 / 4,
      e.a0,
      e.g >= 0 ? ((Math.imul(e.g + 1, 2654435761) >>> 8) & 255) / 255 : R(),
      e.core ? 1 : 0,
    );
  }
  let hw = 0.05,
    top = 1;
  const xs = [];
  for (let i = 0; i < N; i++) {
    const e = E[i],
      r = Math.hypot(e.x, e.z) + Math.hypot(e.ax, e.ay, e.az) * 1.05 + e.w * 0.5;
    if (!(i & 3)) xs.push(r);
    top = Math.max(top, Math.min(1.25, e.y + Math.abs(e.ay) + e.w));
  }
  hw = cl(quant(xs, 0.99) + 0.005, 0.08, 0.6);
  const yc = (top - 0.02) / 2,
    hh = (top + 0.02) / 2 + hw * 0.2,
    wid = new Array(9).fill(0.06);
  for (let i = 0; i < N; i++) {
    const e = E[i],
      r = (Math.hypot(e.x, e.z) + Math.hypot(e.ax, e.ay, e.az) * 1.1 + e.w) / hw,
      v = (((e.y - yc) / hh) * 0.5 + 0.5) * 8,
      m = 0.2 + ((r * hw * 0.35) / hh) * 4;
    for (let k = Math.max(0, Math.floor(v - m)); k <= Math.min(8, Math.ceil(v + m)); k++)
      wid[k] = Math.max(wid[k], Math.min(1, r + 0.05));
  }
  let cw = 0.1;
  if (leafy) {
    const cnt = new Uint16Array(NB);
    for (const e of E) {
      if (e.kind) continue;
      const b = bandOf(e.y);
      cnt[b]++;
    }
    const acc = new Float32Array(NB * 2);
    for (const e of E) {
      if (e.kind) continue;
      const b = bandOf(e.y),
        dx = e.x - cxb[b * 3],
        dz = e.z - cxb[b * 3 + 1];
      acc[b * 2] += dx * dx + dz * dz;
      acc[b * 2 + 1] += Math.hypot(e.ax, e.az) + e.w * 0.5;
    }
    const ws = [];
    for (let b = 0; b < NB; b++)
      if (cnt[b] > 8) ws.push(2 * (Math.sqrt(acc[b * 2] / cnt[b]) * 1.25 + (0.6 * acc[b * 2 + 1]) / cnt[b]));
    if (ws.length) cw = quant(ws, 0.9);
  }
  return {
    buf,
    cw,
    hw,
    hh,
    yc,
    ext: wid,
    n: N,
    H,
    sp,
    base: leafy ? y0 : cl(T.base || 0.2, 0, 0.8),
    top: leafy ? y1 : 1,
    r: Math.max(rmax, 0.05),
    outline: leafy ? outline : 0.05,
    area,
    fill: fillK,
    airy,
    grown,
    arch,
    own: grown && (arch || !!(T.char || S.char)) ? 1 : 0,
    opens: arch ? hv('open', 0.4, 0, 1.5) : -1,
    stem: !larch && (S.showTrunk || hv('core', 1, 0, 1) <= 0.12) ? 1 : 0,
    tufts: n,
    open: (T.open ?? S.open ?? 0) + turn,
    ...(opt.keep ? { E } : {}),
  };
}
