export const DEG = Math.PI / 180;
export function thinLensCocScale(f, N, S) {
  const s = Math.max(S, f * 1.0001);
  return (f * f) / (N * (s - f));
}
export function cocScaleFromApertureDiameter(A, S, tanHalfFovY, heightPx) {
  const frameH = 2 * S * tanHalfFovY;
  return (A * heightPx) / frameH;
}
export function depthOfField(K, S, c0) {
  const r = c0 / Math.max(K, 1e-9);
  const near = S / (1 + r);
  const far = r < 1 ? S / (1 - r) : Infinity;
  return { near, far, total: far - near };
}
export function cocScaleFromTargetDof(dof, S, c0) {
  const D = Math.max(dof, 1e-6);
  const r = (Math.sqrt(S * S + D * D) - S) / D;
  return c0 / r;
}
export function apertureDiameterFromCocScale(K, S, tanHalfFovY, heightPx) {
  return (K * 2 * S * tanHalfFovY) / heightPx;
}
export function focusPlane(S, tiltDeg = 0, swingDeg = 0, worldTilt = 0, upView = [0, 1, 0]) {
  const t = tiltDeg * DEG,
    s = swingDeg * DEG;
  let n = [Math.sin(s) * Math.cos(t), Math.sin(t), Math.cos(s) * Math.cos(t)];
  if (worldTilt > 0) {
    let u = upView.slice();
    if (u[2] < 0) u = u.map((v) => -v);
    const w = Math.min(worldTilt, 1);
    n = [n[0] + (u[0] - n[0]) * w, n[1] + (u[1] - n[1]) * w, n[2] + (u[2] - n[2]) * w];
  }
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  n = [n[0] / l, n[1] / l, n[2] / l];
  if (n[2] < 0.05) {
    n[2] = 0.05;
    const l2 = Math.hypot(n[0], n[1], n[2]);
    n = n.map((v) => v / l2);
  }
  const d = -S * n[2];
  return [n[0], n[1], n[2], d];
}
export function apertureBoundary(blades, rotation, curvature) {
  const n = Math.round(blades);
  if (!(n >= 3)) return () => 1;
  const sector = (2 * Math.PI) / n;
  const half = sector / 2;
  const h = Math.cos(half);
  const l = Math.sin(half);
  const cv = Math.min(Math.max(curvature, 0), 1);
  const sag = cv * (1 - h);
  let arcR = 0,
    arcC = 0;
  if (sag > 1e-5) {
    arcR = (l * l + sag * sag) / (2 * sag);
    arcC = h + sag - arcR;
  }
  return (theta) => {
    let a = (theta - rotation) % sector;
    if (a < 0) a += sector;
    const phi = a - half;
    if (sag <= 1e-5) return h / Math.cos(phi);
    const b = arcC * Math.cos(phi);
    const disc = b * b - (arcC * arcC - arcR * arcR);
    return b + Math.sqrt(Math.max(disc, 0));
  };
}
export function apertureArea(boundary) {
  const N = 2048;
  let a = 0;
  for (let i = 0; i < N; i++) {
    const r = boundary(((i + 0.5) / N) * 2 * Math.PI);
    a += 0.5 * r * r;
  }
  return (a * 2 * Math.PI) / N;
}
export function buildKernel(opts = {}) {
  const { blades = 7, rotation = 0, curvature = 0.3, rings = 3, perRing = 8, layout = 'rings' } = opts;
  const boundary = apertureBoundary(blades, rotation, curvature);
  const area = apertureArea(boundary);
  const norm = Math.sqrt(Math.PI / area);
  let maxR = 0;
  for (let i = 0; i < 1024; i++) maxR = Math.max(maxR, boundary((i / 1024) * 2 * Math.PI) * norm);
  const taps = [];
  taps.push([0, 0, 0, 0]);
  if (layout === 'spiral') {
    const count = (perRing * rings * (rings + 1)) / 2;
    const ga = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i++) {
      const u = Math.sqrt((i + 0.5) / count);
      const th = i * ga + rotation;
      const r = u * boundary(th) * norm;
      taps.push([Math.cos(th) * r, Math.sin(th) * r, u, 0]);
    }
  } else if (layout === 'hex') {
    const n = (perRing * rings * (rings + 1)) / 2 + 1;
    const sp = Math.sqrt((2 * Math.PI) / (Math.sqrt(3) * n)) * (opts.hexScale || 1);
    taps.length = 0;
    const ext = Math.ceil(1.2 / sp) + 1;
    for (let j = -ext; j <= ext; j++)
      for (let i = -ext; i <= ext; i++) {
        let x = (i + (j & 1) * 0.5) * sp,
          y = (j * sp * Math.sqrt(3)) / 2;
        const rr = Math.hypot(x, y);
        if (rr > 1.0) continue;
        const th = Math.atan2(y, x) + (opts.hexRotate || 0);
        const b = boundary(th) * norm;
        const r = rr * b;
        taps.push([Math.cos(th) * r, Math.sin(th) * r, rr, 0, b * b]);
      }
  } else if (layout === 'poly') {
    const nb = blades >= 3 ? Math.round(blades) : 6;
    let m = nb;
    while (m < perRing) m += nb;
    if (blades >= 5) m = nb;
    if (opts.ringMul) m = opts.ringMul;
    const all = 1 + (m * rings * (rings + 1)) / 2;
    let before = 1;
    for (let k = 1; k <= rings; k++) {
      const cnt = m * k;
      const u = Math.sqrt((before + cnt * 0.5) / all);
      before += cnt;
      const off = (k % 2) * 0.5;
      for (let j = 0; j < cnt; j++) {
        const th = rotation + ((j + off) / cnt) * 2 * Math.PI;
        const b = boundary(th) * norm;
        taps.push([Math.cos(th) * u * b, Math.sin(th) * u * b, u, k, b * b]);
      }
    }
  } else {
    const total = rings;
    for (let k = 1; k <= total; k++) {
      const cnt = perRing * k;
      const before = (perRing * (k - 1) * k) / 2 + 0.5;
      const all = (perRing * total * (total + 1)) / 2 + 1;
      const uMid = Math.sqrt((before + cnt * 0.5) / all);
      const u = k === total ? Math.min(uMid + (1 - uMid) * 0.35, 0.97) : uMid;
      const off = (k % 2) * 0.5;
      for (let j = 0; j < cnt; j++) {
        const th = rotation + ((j + off) / cnt) * 2 * Math.PI;
        const r = u * boundary(th) * norm;
        taps.push([Math.cos(th) * r, Math.sin(th) * r, u, k]);
      }
    }
  }
  let wsum = 0;
  for (const t of taps) {
    if (t[4] === undefined) t[4] = 1;
    wsum += t[4];
  }
  for (const t of taps) t[4] *= taps.length / wsum;
  return { taps, count: taps.length, maxRadius: maxR, norm, boundary };
}
export function smooth01(x) {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * (3 - 2 * t);
}
