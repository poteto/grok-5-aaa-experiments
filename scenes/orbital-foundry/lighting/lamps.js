//
//
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

//
//
export function lampsFromFixtures(fixtures, o = {}) {
  const {
    sun = 6,
    gain = 1,
    merge = 30,
    max = 400,
    cutoff = 0.004,
    far = 0,
    minI = 0,
    maxI = Infinity,
    focus = null,
    weight = () => 1,
    sat = 1,
    soft = 1.5,
  } = o;
  const cl = [],
    pts = [];
  const hue = (c) => {
    const l = lum(c);
    return c.map((v) => Math.max(0, l + (v - l) * sat));
  };
  for (const f of fixtures) {
    const k = gain * weight(f);
    if (k <= 0) continue;
    const E = hue(f.emit).map((v) => v * k);
    if (!f.half) {
      const r = Math.sqrt(f.area / Math.PI) * 0.7,
        d = f.dir && Math.hypot(...f.dir) > 0.5 ? f.dir : null;
      cl.push({ a: f.pos, b: null, c: f.pos, I: E.map((v) => v * f.area * 0.6), rad: r, dir: d });
      continue;
    }
    const ax = [0, 1, 2].sort((i, j) => f.half[j] - f.half[i]),
      H = ax.map((i) => f.half[i]);
    if (o.skipBands && H[1] > merge * 0.4 && H[1] > 4 * H[2]) continue;
    if (H[1] > merge * 0.4 && H[1] > 4 * H[2]) {
      //
      const n = 6,
        raw = E.map((v) => v * (2 * Math.PI * H[0] * 2 * H[2])),
        sc = Math.min(1, (maxI * 2) / lum(raw)) / n,
        I = raw.map((v) => v * sc);
      for (let i = 0; i < n; i++) {
        const an = ((i + 0.5) / n) * 6.2832,
          u = Math.cos(an) * H[0] * 1.12,
          v = Math.sin(an) * H[1] * 1.12;
        pts.push({ c: f.pos.map((x, j) => x + f.ax[ax[0]][j] * u + f.ax[ax[1]][j] * v), I, rad: H[0] * 0.3 });
      }
    } else if (H[0] > 5 * H[1] && H[0] > merge * 0.5) {
      cl.push({
        a: f.pos.map((x, j) => x - f.ax[ax[0]][j] * H[0] * 0.9),
        b: f.pos.map((x, j) => x + f.ax[ax[0]][j] * H[0] * 0.9),
        c: f.pos,
        I: E.map((v) => v * 4 * H[0] * H[1]),
        rad: H[1],
      });
    } else pts.push({ c: f.pos, I: E.map((v) => v * 4 * H[0] * H[1]), rad: H[0] });
  }
  //
  const grid = new Map();
  const gk = (c) => c.map((v) => Math.floor(v / merge));
  pts.sort((x, y) => lum(y.I) - lum(x.I));
  for (const q of pts) {
    const g = gk(q.c);
    let m = null;
    for (let i = -1; i <= 1 && !m; i++)
      for (let j = -1; j <= 1 && !m; j++)
        for (let k = -1; k <= 1 && !m; k++)
          m = (grid.get([g[0] + i, g[1] + j, g[2] + k] + '') || []).find(
            (z) => dist(z.c0, q.c) < merge && Math.abs(z.I[2] / z.I[0] - q.I[2] / q.I[0]) < 0.6,
          );
    if (m) {
      const w0 = lum(m.I),
        w = lum(q.I),
        t = w / (w0 + w);
      m.a = m.c = m.c.map((v, k) => v + (q.c[k] - v) * t);
      m.I = m.I.map((v, k) => v + q.I[k]);
      m.rad = Math.max(m.rad, dist(m.c, q.c) * 0.5);
    } else {
      m = { a: q.c, b: null, c: q.c, c0: q.c, I: q.I.slice(), rad: q.rad };
      cl.push(m);
      const key = g + '';
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(m);
    }
  }
  for (const q of cl) {
    q.w = lum(q.I);
    const s = q.w > 0 ? Math.min(maxI, q.band ? maxI : Math.max(minI, q.w)) / q.w : 0;
    q.I = q.I.map((v) => v * s);
    q.w *= s;
    q.merit =
      q.w /
      (focus
        ? Math.min(
            ...focus.map(
              (F) =>
                (1 + far * Math.max(0, dist(q.c, F.center) / F.radius - 2)) *
                (1 + 0.25 * (dist(q.c, F.center) / F.radius) ** 2),
            ),
          )
        : 1);
  }
  return cl
    .filter((q) => q.w > 0)
    .sort((x, y) => y.merit - x.merit)
    .slice(0, max)
    .map((q) => {
      const rad = Math.max(q.rad, (o.pad ?? 1) * 0.5);
      //
      return {
        kind: 'practical',
        pos: q.a,
        end: q.b,
        color: q.I,
        radius: Math.max(rad, Math.sqrt(q.w / (sun * soft))),
        range: Math.min(o.maxRange || 4000, Math.sqrt(q.w / (sun * cutoff))),
        stop: rad * 2 + (o.pad ?? 1),
        dir: q.dir,
        cone: q.dir ? -0.1 : null,
      };
    });
}

export function packLights(list, out = new Float32Array(Math.max(1, list.length) * 16), o = 0, origin = [0, 0, 0]) {
  list.forEach((l, i) => {
    const a = l.pos || l.position,
      b = l.end || a,
      d = l.dir;
    out.set(
      [
        a[0] - origin[0],
        a[1] - origin[1],
        a[2] - origin[2],
        l.range,
        b[0] - origin[0],
        b[1] - origin[1],
        b[2] - origin[2],
        l.radius || 0.5,
        ...l.color,
        l.stop ?? (l.radius || 0.5),
        ...(d && l.cone != null ? [...d, l.cone] : [0, 1, 0, l.kind === 'melt' ? -3 : l.kind === 'weld' ? -4 : -2]),
      ],
      o + i * 16,
    );
  });
  return out;
}

//
export function easedLights(fn, span = 0.18, n = 7, keep = 0.35) {
  return (t) => {
    const cur = fn(t) || [],
      acc = new Map();
    const key = (l, i) => l.id ?? i;
    for (let k = 0; k < n; k++) {
      const s = fn(t + (k / (n - 1) - 0.5) * span) || [];
      s.forEach((l, i) => {
        const id = key(l, i);
        let A = acc.get(id);
        if (!A) acc.set(id, (A = { l, c: [0, 0, 0] }));
        for (let j = 0; j < 3; j++) A.c[j] += l.color[j] / n;
      });
    }
    const now = new Map(cur.map((l, i) => [key(l, i), l]));
    return [...acc].map(([id, A]) => {
      const l = now.get(id);
      return { ...(l || A.l), id, color: A.c.map((v, j) => v * (1 - keep) + (l ? l.color[j] * keep : 0)) };
    });
  };
}

//
export function groupEmitters(fn, t0, t1, { n = 24, radius = 60, max = 16, active = false } = {}) {
  const G = [];
  for (let s = 0; s < n; s++) {
    const per = new Map(); //
    (fn(t0 + ((t1 - t0) * (s + 0.5)) / n) || []).forEach((l, i) => {
      const id = l.group ?? l.id ?? i,
        m = per.get(id);
      if (!m) per.set(id, { ...l, id, color: l.color.slice() });
      else {
        m.color = m.color.map((v, k) => v + l.color[k]);
        m.range = Math.max(m.range, l.range);
        if (l.end && m.end) m.end = l.end;
      }
    });
    for (const [id, l] of per) {
      let g = G.find((q) => q.id === id);
      if (!g)
        G.push(
          (g = {
            id,
            pos: [0, 0, 0],
            end: [0, 0, 0],
            I: [0, 0, 0],
            n: 0,
            radius: l.radius || 1,
            range: l.range,
            line: !!l.end,
            kind: l.kind,
          }),
        );
      const e = l.end || l.pos;
      for (let k = 0; k < 3; k++) {
        g.pos[k] += l.pos[k];
        g.end[k] += e[k];
        g.I[k] += l.color[k];
      }
      g.n++;
      (g.track ||= []).push(l.pos);
    }
  }
  //
  return G.map((g) => {
    const pos = g.pos.map((v) => v / g.n),
      end = g.end.map((v) => v / g.n),
      I = g.I.map((v) => v / (active ? g.n : n));
    return {
      ...g,
      pos,
      end: g.line ? end : null,
      mean: lum(I),
      hue: I.map((v) => v / (lum(I) || 1)),
      spread: Math.max(...g.track.map((p) => dist(p, pos))),
    };
  })
    .filter((g) => g.mean > 0 && g.spread < Math.max(radius, g.range * 0.15))
    .sort((a, b) => b.mean * b.range - a.mean * a.range)
    .slice(0, max)
    .map((g) => ({ ...g, color: [1, 1, 1].map(() => g.mean) }));
}
export const groupOf = (groups, l, i) => groups.findIndex((g) => g.id === (l.group ?? l.id ?? i));
export { lum as luminance };
