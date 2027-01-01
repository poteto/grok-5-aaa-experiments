export const GEO = {
  sets: [
    [-30, 75, 0.45],
    [40, 65, 0.25],
    [165, 30, 0.2],
    [-65, 50, 0.1],
  ],
  mean: 0.135,
  fresh: 0.22,
  old: 0.1,
  scree: 0.145,
  screeFresh: 0.2,
  screeOld: 0.11,
  stain: 0.5,
};
const rad = (d) => (d * Math.PI) / 180;
export const planeN = ([az, dip]) => [
  Math.sin(rad(dip)) * Math.cos(rad(az)),
  Math.cos(rad(dip)),
  Math.sin(rad(dip)) * Math.sin(rad(az)),
];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const cl = (v, m) => Math.max(-m, Math.min(m, v));
export function forFrame(F, faceDip, turn) {
  const faz = (Math.atan2(F.dz, F.dx) * 180) / Math.PI;
  let T = turn ?? 0;
  if (turn == null) {
    const lim = Math.min(60, Math.max(0, (Math.hypot(F.O[0], F.O[2]) - 600) / 20));
    const merit = (t) => {
      let s = Math.abs(t) / 150;
      const q = GEO.sets.map(([az, dip]) => {
        const c = cross(planeN([az + t, dip]), F.N),
          l = Math.hypot(...c) || 1;
        return [Math.abs(dot(c, F.U)) / l, l];
      });
      const m = q[0][1] > 0.7 ? q[0] : q[1];
      s += Math.abs(m[0] - 0.2) * 3 + Math.max(0, 0.7 - m[1]) * 4 + Math.max(0, 0.95 - q[2][0]) * 3;
      return s;
    };
    let b = 1e9;
    for (let t = -lim; t <= lim; t += 5) {
      const s = merit(t);
      if (s < b) {
        b = s;
        T = t;
      }
    }
  }
  const sets = GEO.sets.map(([az, dip, w]) => [az + T, dip, w]);
  const tr = sets.map((s, i) => {
    const n = planeN(s),
      t = cross(n, F.N),
      l = Math.hypot(...t);
    let a = Math.atan2(dot(t, F.V), dot(t, F.U));
    if (a < 0) a += Math.PI;
    return { a, w: s[2], l, i };
  });
  let mode = 'stable',
    best = 0;
  for (const [az, dip] of sets) {
    const d = (Math.abs(wrap(rad(az - faz))) * 180) / Math.PI;
    if (d < 35 && dip > 25 && dip < faceDip + 5 && 1 > best) {
      mode = 'slide';
      best = 1;
    }
    if (d > 145 && dip > 50 && 90 - dip + 30 <= faceDip + 10 && 0.8 > best) {
      mode = 'topple';
      best = 0.8;
    }
  }
  if (mode === 'stable') {
    let t = cross(planeN(sets[0]), planeN(sets[1]));
    const l = Math.hypot(...t);
    t = t.map((v) => (v / l) * (t[1] > 0 ? -1 : 1));
    const pl = (Math.asin(-t[1]) * 180) / Math.PI,
      d = Math.abs(wrap(Math.atan2(t[2], t[0]) - rad(faz)));
    if (pl > 25 && d < 1.2 && pl < (Math.atan(Math.cos(d) * Math.tan(rad(faceDip))) * 180) / Math.PI + 10)
      mode = 'wedge';
  }
  const lead = tr[0].l > 0.7 || tr[0].l > tr[1].l ? tr[0] : tr[1],
    other = lead === tr[0] ? tr[1] : tr[0];
  const lean = cl(1 / Math.tan(lead.a), 0.36);
  const flat = (a) => (a > Math.PI / 2 ? a - Math.PI : a);
  const crs = cl(Math.tan(flat(tr[2].a)), 0.35);
  const traces = [
    { a: Math.atan2(1, lean), w: 0.45, sp: 0.12, kind: 0, set: lead.i },
    { a: Math.atan(crs), w: 0.2, sp: 0.14, kind: 1, set: 2 },
  ];
  const free = (a) => traces.every((s) => Math.abs(Math.sin(s.a - a)) > 0.3);
  for (const t of [other, tr[3]])
    if (t.l > 0.6 && free(t.a)) traces.push({ a: t.a, w: t === other ? 0.25 : 0.1, sp: 0.14, kind: 2, set: t.i });
  if (!traces.some((s) => s.set === other.i)) {
    const a = Math.atan2(1, lean) + (lean < 0 ? 0.75 : -0.75);
    if (free(a)) traces.push({ a, w: 0.15, sp: 0.16, kind: 2, set: other.i });
  }
  return { lean, cross: crs, traces, mode, turn: T };
}
