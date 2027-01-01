import { TS, TAU, stream, cl, mix, ss, Buf } from './gen-util.js';

export function growSnag(S) {
  const H = S.H || 20,
    R = stream(S.seed || 1),
    B = new Buf(1024),
    open = S.open ?? 0,
    detail = S.detail || 1;
  const cut = S.cut || 1,
    broken = cut < 1,
    top = broken ? 0.88 : 0.98,
    full = broken ? top / cut : 1;
  const r0 = 0.016 * (S.trunk || 1),
    lean = S.lean ?? 0.02,
    la = S.leanA ?? open,
    ph = R() * TAU;
  const larch = S.was === 'larch',
    fir = S.was === 'fir';
  const xz = (y) => {
    const u = Math.max(0, y),
      l = lean * u * (0.5 + 0.5 * u),
      w = 0.012 * Math.sin(u * 7 + ph) * u,
      k = 0.02 * Math.sin(u * 5 + ph * 2) * Math.min(1, u * 3);
    return [Math.cos(la) * (l + k) - Math.sin(la) * w, Math.sin(la) * (l + k) + Math.cos(la) * w];
  };
  const rad = (y) =>
    r0 * (Math.pow(cl(1 - y / full, 0, 1), 0.8) * 0.92 + 0.08) * (1 + 0.5 * Math.exp(-Math.max(y, 0) / 0.04));
  const seg = (a, b, r) => B.seg(a[0] * H, a[1] * H, a[2] * H, b[0] * H, b[1] * H, b[2] * H, r * H, 0.5, 2);
  const on = (y) => {
    const [x, z] = xz(y);
    return [x, y, z];
  };
  const trunk = new Float32Array(21 * 4);
  for (let i = 0; i <= 20; i++) {
    const y = mix(-0.03, top, i / 20),
      p = on(y);
    trunk.set([p[0] * H, y * H, p[2] * H, rad(y) * H], i * 4);
    if (i < 20) seg(p, on(mix(-0.03, top, (i + 1) / 20)), rad(y + 0.025));
  }
  B.limb = 0;
  const limb = (p, az, len, e, sag, up, r, n, end = 0.35) => {
    const pts = [p];
    let [x, y, z] = p,
      a = az;
    const dl = len / n;
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n,
        el = cl(e - sag * Math.sin(Math.PI * Math.min(1, f * 1.1)) + up * ss(0.5, 1, f) + R.g() * 0.12, -1.4, 1.5);
      a += R.g() * 0.18;
      const q = [x, y, z];
      x += Math.cos(a) * Math.cos(el) * dl;
      y = cl(y + Math.sin(el) * dl, 0.03, 1.02);
      z += Math.sin(a) * Math.cos(el) * dl;
      seg(q, [x, y, z], r * mix(1, end, i / Math.max(1, n - 1)));
      pts.push([x, y, z]);
    }
    return pts;
  };
  const branch = (p, az, len, e, r, depth = 1) => {
    const n = cl(Math.round(len / 0.03), 2, 6),
      sag = larch ? 0.4 : 0.35,
      up = larch ? 0.9 : fir ? 0.35 : 0.5;
    const pts = limb(p, az, len, e, sag * R.r(0.5, 1.4), up * R.r(0.3, 1.4), r, n, 0.5);
    if (depth > 0)
      for (let j = 0, k = R.i(1, 3); j < k; j++) {
        const i = R.i(1, n - 1),
          f = i / n,
          l = len * (1 - f * 0.6) * R.r(0.4, 0.65);
        if (l > 0.03)
          limb(pts[i], az + (j & 1 ? 1 : -1) * R.r(0.5, 1.0), l, e + R.r(-0.5, 0.3), 0.25, 0.3, r * 0.7, 2, 0.6);
      }
  };
  const stub = (p, az, len, e, r) => {
    const l = Math.max(0.022, len);
    limb(p, az, l, e, 0.1, 0, r, l > 0.05 ? 2 : 1, 0.8);
    if (l <= 0.05) limb(p, az, l * 0.6, e, 0, 0, r * 1.1, 1);
  };
  const base = S.base ?? 0.22,
    reach = (S.reach || 1) * 0.17,
    keep = S.keep ?? 1,
    snap = S.stubs ?? 0.4,
    droop = S.droopD || 0;
  const sideA = open + R.g() * 0.5,
    lop = S.lop ?? 0.3;
  const nL = Math.round(48 * keep);
  let a = R() * TAU,
    wu = 0,
    wk = 1;
  for (let i = 0; i < nL; i++) {
    if (i % 3 === 0) {
      wu = (i + R() * 4) / nL;
      wk = R.r(0.7, 1.2);
    }
    const u = cl(wu + R.g() * 0.012, 0, 1),
      y = mix(base, top - 0.04, u),
      v = cl((y - base) / (full - base), 0, 1);
    a += 2.4 + R.g() * 0.6;
    const side = 1 + lop * Math.cos(a - sideA);
    if (R() < 0.25 * (1.3 - side)) continue;
    const len =
      reach * (Math.pow(1 - v, 0.85) * 0.85 + 0.15) * side * wk * R.r(0.7, 1.15) * mix(0.75, 1, ss(0, 0.2, v));
    const e = mix(fir ? -0.3 : larch ? -0.15 : -0.55, 0.4, v * v) - droop + R.g() * 0.2;
    const r = cl(Math.min(rad(y) * 0.8, 0.005 + len * 0.045), 0.0055, 0.013) * (S.thick || 1);
    B.limb = i + 1;
    if (R() < snap * (0.8 + 0.5 * v)) stub(on(y), a, len * R.r(0.2, 0.45), e + 0.15, r * 1.15);
    else if (R() < 0.07) limb(on(y), a, len, -1.15, 0.1, 0, r, 3);
    else branch(on(y), a, Math.max(0.04, len), e, r, len > 0.07 ? 1 : 0);
  }
  for (let i = 0; i < (S.arms ?? 2); i++) {
    B.limb = 100 + i;
    const y = mix(base + 0.05, top - 0.15, (i + R.r(0.2, 0.8)) / (S.arms ?? 2)),
      az = open + (i & 1 ? Math.PI : 0) + R.g() * 0.4;
    branch(
      on(y),
      az,
      reach * R.r(0.95, 1.25),
      R.r(-0.35, 0.15) - droop,
      Math.min(rad(y) * 0.85, 0.013) * (S.thick || 1),
    );
  }
  for (let i = 0; i < 6; i++) {
    B.limb = 200 + i;
    stub(on(R.r(0.08, base + 0.05)), R() * TAU, R.r(0.02, 0.045), R.r(-0.4, 0.1), 0.006);
  }
  B.limb = 300;
  if (broken) {
    const p = on(top),
      r = rad(top),
      c = Math.cos(open),
      s = Math.sin(open);
    for (let i = 0; i < 4; i++) {
      const o = i ? R.r(-1, 0.6) : 0.6,
        l = i ? R.r(0.05, 0.08) : 0.12,
        q = [p[0] + c * r * o * 1.2, top - 0.04, p[2] + s * r * o];
      limb(q, open + (o < 0 ? Math.PI : 0), l + 0.04, 1.5 - R.r(0, 0.12), 0, 0, r * (i ? 0.5 : 0.7), i ? 2 : 3, 0.5);
    }
  }
  if (S.fork) {
    const y = S.fork,
      p = on(y),
      pts = limb(p, open, (0.93 - y) * 1.05, 1.3, -0.25, 0.15, rad(y) * 0.75, 6, 0.3);
    for (let i = 1; i < 6; i++) {
      const az = open + R.g() * 1.2;
      if (R() < 0.4) stub(pts[i], az, 0.04, 0, 0.007);
      else branch(pts[i], az, 0.1 * (1.1 - i / 7), 0.1, 0.007);
    }
  }
  B.limb = -1;
  const d = B.d.subarray(0, B.n * TS);
  let rmax = 0;
  for (let i = 0; i < B.n; i++) rmax = Math.max(rmax, Math.hypot(d[i * TS], d[i * TS + 2]));
  return {
    d,
    n: B.n,
    H,
    base,
    rmax,
    sp: 'snag',
    limbs: [],
    masses: [],
    cls: S.cls || 'snag',
    open,
    detail,
    area: 0,
    trunk: [trunk],
    top: H,
  };
}
