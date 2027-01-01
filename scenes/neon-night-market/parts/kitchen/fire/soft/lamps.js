export const NLAMP = 4;
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const v3 = (v) => (typeof v === 'number' ? [v, v, v] : Array.from(v || [0, 0, 0]).slice(0, 3));
const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function norm(l) {
  if (!l || !l.pos || l.fire || l.kind === 'fire' || l.I === undefined) return null;
  let dir = l.dir ? v3(l.dir) : null;
  if (dir) {
    const n = Math.hypot(...dir) || 1;
    dir = dir.map((v) => v / n);
  }
  const cone = dir && l.cone ? l.cone : 0;
  return {
    pos: v3(l.pos),
    I: v3(l.I).map((v) => v * (l.vis ?? 1)),
    r: Math.max(0.03, l.r || 0.1),
    reach: l.reach || 0,
    dir,
    co: cone ? Math.cos(cone) : -2,
    ci: cone ? Math.max(Math.cos(l.inner ?? cone * 0.6), Math.cos(cone) + 1e-3) : -1,
  };
}
function fall(l, p) {
  const d = [p[0] - l.pos[0], p[1] - l.pos[1], p[2] - l.pos[2]],
    d2 = Math.max(d[0] ** 2 + d[1] ** 2 + d[2] ** 2, 1e-6);
  let k = 1 / (d2 + l.r * l.r);
  if (l.dir) {
    const c = (d[0] * l.dir[0] + d[1] * l.dir[1] + d[2] * l.dir[2]) / Math.sqrt(d2);
    k *= l.co > -1.5 ? sstep(l.co, l.ci, c) : Math.max(c, 0);
  }
  if (l.reach > 0) {
    const q = d2 / (l.reach * l.reach);
    k /= 1 + q * q;
  }
  return k;
}

export function makeLamps(S, M) {
  const b = M.burner,
    pts = [0.25, 0.5, 0.8].map((h) => [b.x, b.top + h, b.z]);
  let cache = null,
    src = null;
  const rig = () =>
    S && S.lightRig && S.lightRig.on !== false && typeof S.lightRig.lights === 'function' ? S.lightRig : null;
  function build() {
    const R = rig();
    let list = null;
    try {
      list = R
        ? R.lights(0.5)
        : S && S.practicals
          ? Array.isArray(S.practicals)
            ? S.practicals
            : S.practicals.lights
          : null;
    } catch (e) {
      list = null;
    }
    src = R ? R.rig || R : S && S.practicals;
    if (!Array.isArray(list)) return (cache = { lamps: [] });
    const vk = (l) => {
      const q = R && R.rig && R.rig.all && l && R.rig.all.find((a) => a.id === l.id);
      return q && q.src && q.src.vapour !== undefined ? q.src.vapour : 1;
    };
    const L = list
      .map((l) => {
        const k = vk(l);
        return k === 1 ? l : { ...l, vis: (l.vis ?? 1) * k };
      })
      .map(norm)
      .filter(Boolean)
      .map((l) => ({ ...l, w: pts.reduce((s, p) => s + lum(l.I) * fall(l, p), 0) / pts.length }))
      .filter((l) => l.w > 1e-3)
      .sort((a, c) => c.w - a.w);
    const lamps = L.slice(0, NLAMP),
      rest = [0, 0, 0];
    for (const l of L.slice(NLAMP)) {
      const k = pts.reduce((s, p) => s + fall(l, p), 0) / pts.length;
      for (let c = 0; c < 3; c++) rest[c] += l.I[c] * k;
    }
    const E = lamps.reduce((s, l) => s + l.w, 0) + lum(rest);
    const md = [0, 0, 0];
    for (const l of lamps) {
      const d = [0, 1, 2].map((c) => l.pos[c] - pts[1][c]),
        n = Math.hypot(...d) || 1;
      for (let c = 0; c < 3; c++) md[c] += (d[c] / n) * l.w;
    }
    const n = Math.hypot(...md) || 1;
    return (cache = { lamps, rest, E, dir: md.map((v) => v / n) });
  }
  function keyGain(key) {
    const R = rig(),
      G = R && R.rig;
    if (!G || !Array.isArray(G.all) || !G.F || !G.F.burner || R.noStation) return null;
    const C = (G.C && G.C.station) || {};
    if (C.on === 0 || G.C.station === 0) return null;
    if (!key) return [0, 0, 0];
    const l = G.all.find(
      (q) =>
        q.pos &&
        Math.abs(q.pos[0] - key.pos[0]) + Math.abs(q.pos[1] - key.pos[1]) + Math.abs(q.pos[2] - key.pos[2]) < 1e-3,
    );
    if (!l || !l.I) return null;
    const b = G.F.burner,
      dv = [b[0] - l.pos[0], b[1] + 0.5 - l.pos[1], b[2] - l.pos[2]],
      d2 = Math.max(dv[0] ** 2 + dv[1] ** 2 + dv[2] ** 2, 1e-6);
    let k = (R.stationGain ?? 1) * ((l.src && l.src.station) ?? 1) * (C.seen && l !== G.key ? (l.vis ?? 1) : 1);
    if (l.dir) {
      const c = (dv[0] * l.dir[0] + dv[1] * l.dir[1] + dv[2] * l.dir[2]) / Math.sqrt(d2);
      k *= l.co === undefined ? sstep(0, 1, c) : l.co > -1.5 ? sstep(l.co, Math.max(l.ci, l.co + 1e-4), c) : 1;
    }
    if (l.reach > 0) {
      const q = d2 / (l.reach * l.reach);
      k /= 1 + q * q;
    }
    const want = v3(l.I).map((v) => v * k);
    if (lum(want) < 1e-4) return null;
    return want.map((v, c) => Math.min(8, Math.max(0, (key.I[c] || 0) / Math.max(v, 1e-5))));
  }
  return {
    keyGain(key) {
      try {
        return keyGain(key);
      } catch (e) {
        return null;
      }
    },
    get() {
      const R = rig(),
        s = R ? R.rig || R : S && S.practicals;
      return cache && s === src ? cache : build();
    },
    exposure(t) {
      const R = rig();
      try {
        const e = R && R.exposure ? R.exposure(t) : 1;
        return e > 0.05 && e < 20 ? e : 1;
      } catch (e) {
        return 1;
      }
    },
  };
}
