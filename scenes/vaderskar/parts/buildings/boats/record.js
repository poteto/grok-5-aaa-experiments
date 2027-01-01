export function boatBegin(g, ctx, o) {
  if (!g.obj || g.obj.ctx !== ctx || o.aground) return;
  const ax = [o.m[0], o.m[2]],
    l = Math.hypot(ax[0], ax[1]) || 1;
  g.boatRec = {
    a: g.nv,
    hull: g.nv,
    end: g.nv,
    c: [o.m[12], o.wy, o.m[14]],
    ax: [ax[0] / l, ax[1] / l],
    L: o.L,
    B: o.B,
    D: o.D,
    draft: o.draft,
    wy: o.wy,
    G: o.G,
    lines: [],
    buoys: [],
  };
}

export function boatHull(g) {
  const r = g.boatRec;
  if (!r) return;
  r.hull = g.nv;
  const tube = g.tube;
  g.tube = function (pts, rad, opt = {}) {
    const a = this.nv;
    const out = tube.call(this, pts, rad, opt);
    r.lines.push({
      a,
      b: this.nv,
      pts: pts.map((p) => [p[0], p[1], p[2]]),
      r: typeof rad === 'number' ? rad : 0.011,
      ring: (opt.seg || 8) + 1,
      caps: opt.caps !== false,
    });
    return out;
  };
}

export function boatEnd(g) {
  const r = g.boatRec;
  if (!r) return;
  delete g.tube;
  r.end = g.nv;
  let k = r.hull;
  const gap = (a, b) => {
    if (b > a) r.buoys.push({ a, b });
  };
  for (const l of r.lines) {
    gap(k, l.a);
    k = l.b;
  }
  gap(k, r.end);
  const ctx = g.obj.ctx;
  r.g = g;
  (ctx.boatRecs || (ctx.boatRecs = []))[g.obj.level] = r;
}
