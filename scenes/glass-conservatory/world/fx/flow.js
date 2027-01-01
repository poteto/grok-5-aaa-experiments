import * as plan from '../layout.js';

const G = 9.81;
function aim(f, from, to = f.to, vy = f.v0[1]) {
  const T = (vy + Math.sqrt(Math.max(0.01, vy * vy + 2 * G * (from[1] - to[1])))) / G;
  return { ...f, from: from.slice(), to: to.slice(), time: T, v0: [(to[0] - from[0]) / T, vy, (to[2] - from[2]) / T] };
}

export function fitFlow(falls, flow = plan.FONT_FLOW) {
  if (!flow) return falls;
  const sp = flow.spouts?.find((s) => s.id === 'spout') || flow.spouts?.[0];
  const sheets = (flow.lips || []).filter((l) => l.kind === 'sheet' && l.pts?.length > 1);
  const lip = sheets.find((l) => l.id === 'overflow') || sheets.sort((a, b) => (b.flow || 0) - (a.flow || 0))[0];
  const basin = flow.basins?.[0];
  return falls.map((f) => {
    if (f.name === 'spout' && sp?.at) {
      const to = [f.to[0], basin?.y ?? f.to[1], f.to[2]],
        h = sp.dir ? Math.hypot(sp.dir[0], sp.dir[2]) : 0;
      let vy = f.v0[1];
      if (h > 1e-3) {
        const L = Math.hypot(to[0] - sp.at[0], to[2] - sp.at[2]),
          k = sp.dir[1] / h,
          s = to[1] - sp.at[1] < k * L ? Math.sqrt((2 * (k * L - (to[1] - sp.at[1]))) / G) : 0;
        if (L > 0.02 && s > 0) vy = (k * L) / s;
      }
      const g = aim(f, sp.at, to, vy),
        k = 0.012 / Math.max(Math.hypot(...g.v0), 0.2);
      return {
        ...aim(
          f,
          sp.at.map((x, i) => x - g.v0[i] * k),
          to,
          vy + G * k,
        ),
        width: sp.radius ? 2 * sp.radius : f.width,
      };
    }
    if (f.name === 'overflow' && lip) {
      const a = lip.pts[0],
        b = lip.pts[lip.pts.length - 1];
      const c = [0, 1, 2].map((k) => (a[k] + b[k]) / 2);
      c[1] += 0.006;
      return { ...aim(f, c), width: Math.hypot(b[0] - a[0], b[2] - a[2]) * 0.85 || f.width };
    }
    if (f.name === 'overflow-edge' && lip) {
      const d = (p) => Math.hypot(p[0] - f.from[0], p[2] - f.from[2]),
        a = lip.pts[0],
        b = lip.pts[lip.pts.length - 1];
      const [e, z] = d(a) < d(b) ? [a, b] : [b, a];
      return aim(f, [e[0] + (z[0] - e[0]) * 0.08, e[1], e[2] + (z[2] - e[2]) * 0.08]);
    }
    return f;
  });
}
