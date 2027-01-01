const pcg = (v) => {
  const s = (Math.imul(v, 747796405) + 2891336453) >>> 0,
    w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
};
const hu = (x, y) =>
  pcg(
    (Math.imul(Math.floor(x * 8 + 0.5) + (1 << 20), 1597334677) ^
      pcg((Math.floor(y * 8 + 0.5) + (1 << 20) + 374761393) >>> 0)) >>>
      0,
  );
const h2 = (x, y) => (hu(x, y) >>> 8) / 16777216,
  h1 = (p) => h2(p, 17);
const vn = (x, y) => {
  const i = Math.floor(x),
    j = Math.floor(y);
  let f = x - i,
    g = y - j;
  f = f * f * (3 - 2 * f);
  g = g * g * (3 - 2 * g);
  const a = h2(i, j),
    b = h2(i + 1, j),
    c = h2(i, j + 1),
    d = h2(i + 1, j + 1);
  return (a + (b - a) * f) * (1 - g) + (c + (d - c) * f) * g;
};
const KNOWN = [
  'float sp=per/3.6+1.6*vn(vec2(per/22.0,side));',
  'r1=h1(si_+11.0), r2=h1(si_+57.0)',
  'float line=4.0+(vn(vec2(per/30.0,side+3.0))-0.5)*2.0;',
  'float u=(st-0.1-0.15*r1)/(0.45+0.25*r2);',
  'float sd=abs(ed-line-(u-0.5)*(r2-0.5)*1.0);',
  'step(0.15,r1)',
  'float per=(vert?p.y:p.x)+side*300.0;',
];
export function stitches(F, fs) {
  if (!KNOWN.every((k) => fs.includes(k))) return null;
  const C = F.C,
    out = [];
  for (const side of [1, 2, 3, 4]) {
    const vert = side < 3,
      sgn = side === 1 || side === 3 ? 1 : -1,
      half = (vert ? C.d : C.w) / 2;
    const pt = (t, e) => {
      let lo = 0,
        hi = (vert ? C.w : C.d) / 2 + 5;
      for (let k = 0; k < 22; k++) {
        const m = (lo + hi) / 2,
          d = vert ? F.inset(sgn * m, t) : F.inset(t, sgn * m);
        if (d > e) lo = m;
        else hi = m;
      }
      return vert ? [sgn * lo, t] : [t, sgn * lo];
    };
    const sp = (t) => {
      const per = t + side * 300;
      return per / 3.6 + 1.6 * vn(per / 22, side);
    };
    const find = (s) => {
      let lo = -half - 20,
        hi = half + 20;
      for (let k = 0; k < 30; k++) {
        const m = (lo + hi) / 2;
        if (sp(m) < s) lo = m;
        else hi = m;
      }
      return lo;
    };
    for (let si = Math.floor(sp(-half)); si <= sp(half); si++) {
      const r1 = h1(si + 11),
        r2 = h1(si + 57);
      if (r1 < 0.15) continue;
      const t0 = find(si + 0.1 + 0.15 * r1),
        t1 = find(si + 0.1 + 0.15 * r1 + 0.45 + 0.25 * r2);
      if (t1 < -half || t0 > half) continue;
      const pts = [];
      let ok = true;
      for (let k = 0; k <= 6; k++) {
        const u = k / 6,
          t = t0 + (t1 - t0) * u,
          e = 4 + (vn((t + side * 300) / 30, side + 3) - 0.5) * 2 + (u - 0.5) * (r2 - 0.5);
        const p = pt(t, e);
        pts.push(p);
        if (Math.abs(p[0]) / C.w > Math.abs(p[1]) / C.d !== vert) ok = false;
      }
      if (ok) out.push({ pts, r2 });
    }
  }
  return out;
}
