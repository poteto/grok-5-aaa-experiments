import { TAU, add, mul, mix, sstep, clamp, gridMesh, norm } from './util.js';

export function profileSpline(keys) {
  const n = keys.length;
  return (u) => {
    const f = clamp(u, 0, 1) * (n - 1);
    const i = Math.min(Math.floor(f), n - 2),
      t = f - i;
    const p0 = keys[Math.max(i - 1, 0)],
      p1 = keys[i],
      p2 = keys[i + 1],
      p3 = keys[Math.min(i + 2, n - 1)];
    const c = (a, b, c_, d) =>
      0.5 * (2 * b + (-a + c_) * t + (2 * a - 5 * b + 4 * c_ - d) * t * t + (-a + 3 * b - 3 * c_ + d) * t * t * t);
    return [c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])];
  };
}

export function makeBody(o) {
  const { H, Rc, Rd } = o;
  const nz = o.noise;
  const sd = o.seed || 0;
  const lobe = (th) => {
    let s = 0;
    for (const [k, a, ph] of o.lobes) s += a * Math.sin(k * th + ph);
    return s;
  };
  const discR = (th) => Rd * (1 + lobe(th));
  const marginY = (th) =>
    H + (o.marginWave || 0) * Rd * (Math.sin(3 * th + sd) * 0.6 + Math.sin(5 * th + sd * 2.3) * 0.4 + lobe(th) * 2);
  const discY = (q, th) => {
    const dome = (o.dome || 0) * Rd * (1 - q * q);
    const cone = (o.cone || 0) * Math.exp(-((q / (o.coneW || 0.12)) ** 2));
    const wave = (marginY(th) - H) * q * q * q;
    const dip = (o.dip || 0) * Rd * Math.exp(-(((q - 0.3) / 0.2) ** 2));
    return H + dome + cone + wave - dip;
  };
  const mL = o.mouthLen,
    mW = o.mouthW;
  const mouthR = (th) => {
    const c = Math.cos(th),
      s = Math.sin(th);
    return 1 / Math.sqrt((c / mL) ** 2 + (s / mW) ** 2);
  };
  return { discR, marginY, discY, mouthR, lobe, nz, sd };
}

export function bodyMesh(B, o, rig, mats, groundY) {
  const { H, Rc, Rd } = o;
  const sides = o.sides || 96;
  const colRows = o.colRows || 28,
    discRows = o.discRows || 22;
  const fl = o.flareStart ?? 0.72;
  const foot = o.foot ?? 1.1;
  const keys = o.profile
    ? o.profile(Rc, Rd, H)
    : [
        [Rc * foot, -0.02],
        [Rc * (1 + (foot - 1) * 0.5), H * 0.05],
        [Rc * 0.99, H * 0.18],
        [Rc * 0.96, H * 0.36],
        [Rc * 0.97, H * 0.52],
        [Rc * 1.0, H * fl],
        [Rc * 1.06 + (Rd - Rc) * 0.1, H * (fl + (1 - fl) * 0.4)],
        [Rc + (Rd - Rc) * 0.42, H * (fl + (1 - fl) * 0.72)],
        [Rc + (Rd - Rc) * 0.78, H * (fl + (1 - fl) * 0.9)],
        [Rd * 0.985, H * 0.985],
        [Rd, H],
      ];
  const prof0 = profileSpline(keys);
  const tab = [];
  let acc = 0;
  let prev = prof0(0);
  for (let i = 0; i <= 200; i++) {
    const p = prof0(i / 200);
    acc += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    tab.push([acc, i / 200]);
    prev = p;
  }
  const prof = (u) => {
    const L = u * acc;
    let i = 1;
    while (i < 200 && tab[i][0] < L) i++;
    const t = (L - tab[i - 1][0]) / Math.max(tab[i][0] - tab[i - 1][0], 1e-9);
    return prof0(mix(tab[i - 1][1], tab[i][1], t));
  };
  const rows = [];
  for (let i = 0; i <= colRows; i++) rows.push({ kind: 0, u: o.rowMap ? o.rowMap(i / colRows) : i / colRows });
  for (let i = 1; i <= discRows; i++) rows.push({ kind: 1, u: i / discRows });
  rows.push({ kind: 2, u: 0.5 });
  rows.push({ kind: 2, u: 1 });
  const verr = o.verrucae || 0;
  const vCols = o.verrCols || 40,
    vRows = o.verrRows || 8;
  const v0 = o.verrStart ?? 0.5,
    v1 = o.verrEnd ?? 0.92;
  const colCache = [];
  for (let j = 0; j < sides; j++) {
    const th = (j / sides) * TAU,
      c = Math.cos(th),
      s = Math.sin(th);
    colCache.push({ dR: B.discR(th) / Rd, mY: B.marginY(th) - H, g: null, c, s });
  }
  const profN = (u) => {
    const e = 0.004;
    const a = prof(Math.max(u - e, 0)),
      b = prof(Math.min(u + e, 1));
    const dr = b[0] - a[0],
      dy = b[1] - a[1],
      l = Math.hypot(dr, dy) || 1;
    return [dy / l, -dr / l];
  };
  const rowProf = rows.map((R) => (R.kind === 0 ? [...prof(R.u), ...profN(R.u)] : null));
  const groundAt = (j, r) => {
    const cc = colCache[j];
    if (!cc.g || Math.abs(cc.gr - r) > 0.004) {
      cc.g = groundY(cc.c * r, cc.s * r);
      cc.gr = r;
    }
    return cc.g;
  };
  const mesh = gridMesh(
    rows.length,
    sides,
    (i, j, th) => {
      const R = rows[i];
      const cc = colCache[j];
      const c = cc.c,
        s = cc.s;
      const dR = cc.dR;
      let r,
        y,
        along,
        mat,
        ao = 1,
        radMM = 6,
        v = 0.5;
      if (R.kind === 0) {
        const [pr, py, nr, ny] = rowProf[i];
        const topness = sstep(0.55, 1.0, R.u);
        r = pr * mix(1, dR, topness) * (1 + (o.colLobe || 0.04) * Math.sin(2 * th + B.sd) * (1 - topness));
        y = py + cc.mY * topness * topness;
        const rib = Math.sin(th * (o.ribN || 24) + B.nz.noise3(c * 2, py * 8, s * 2) * 2) * sstep(0.1, 0.5, R.u);
        let disp = (o.rib || 0.012) * pr * rib;
        let bump = 0,
          vz = 0;
        if (verr > 0) {
          vz = sstep(v0, v0 + 0.12, R.u) * (1 - sstep(v1 - 0.05, v1, R.u));
          if (vz > 0) {
            const a = (th / TAU) * vCols;
            const ci = Math.floor(a);
            const fa = a - ci - 0.5;
            const vq = ((R.u - v0) / (v1 - v0)) * vRows + (ci % 2) * 0.5;
            const fv = vq - Math.floor(vq) - 0.5;
            const d2 = (fa * fa) / 0.16 + (fv * fv) / 0.2;
            bump = d2 < 1 ? Math.sqrt(1 - d2) : 0;
            bump *= vz * (0.75 + 0.25 * Math.sin(ci * 12.9898 + Math.floor(vq) * 78.233));
            disp += verr * bump;
          }
        }
        r += nr * disp;
        y += ny * disp;
        if (R.u < 0.3) {
          const g = groundAt(j, r);
          const k = 1 - sstep(0.0, 0.3, R.u);
          y += Math.min(g, o.seatLift ?? 0.03) * k * k;
          if (i === 0) y = Math.min(g, y) - 0.03;
        }
        along = R.u;
        mat = mats.column;
        const aoBase = o.colAO ?? 0.55;
        ao = mix(aoBase, 1, sstep(0.0, 0.3, R.u)) * mix(1, o.colTopAO ?? 0.55, sstep(0.75, 1.0, R.u));
        ao *= 1 - 0.25 * vz * (1 - bump);
        radMM = o.colRadMM ?? 8;
        if (o.colRadTop !== undefined) radMM = mix(radMM, o.colRadTop, sstep(0.5, 1.0, R.u));
        v = 0.5 + 0.3 * B.nz.noise3(c * 1.5, py * 6 + B.sd, s * 1.5);
        if (verr > 0) v = clamp(v + (o.verrTint ?? 0.5) * (bump - 0.3 * vz), 0, 1);
      } else if (R.kind === 1) {
        const q = 1 - R.u;
        const qq = Math.pow(q, 1.15);
        const mr = B.mouthR(th) * 1.6;
        r = mix(mr, B.discR(th), qq);
        const qn = r / B.discR(th);
        y = B.discY(qn, th);
        const lip = Math.exp(-(((r - mr) / (mr * 0.8 + 0.004)) ** 2)) * (o.lip || 0.003);
        y += lip;
        along = qn;
        mat = mats.disc;
        ao = o.discAO ? o.discAO(qn, th) : 0.6;
        radMM = 5;
        v = 0.5 + 0.35 * B.nz.noise3(c * 3 * qn, B.sd, s * 3 * qn);
      } else {
        const mr = B.mouthR(th) * 1.6;
        r = mr * (1 - R.u * 0.85);
        y = B.discY(mr / B.discR(th), th) + (o.lip || 0.003) - R.u * (o.mouthDepth || 0.012);
        along = 0;
        mat = mats.mouth;
        ao = mix(0.5, 0.08, R.u);
        radMM = 5;
      }
      const p = [c * r, y, s * r];
      const bind = rig.bind(R.kind === 0 ? y : H + 1);
      return { p, along, mat, ao, radMM, var: v, uv: [th / TAU, R.kind === 0 ? R.u : 1 + R.u], ...bind };
    },
    false,
  );
  return mesh;
}
