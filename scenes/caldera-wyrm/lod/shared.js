export const LOD_VERSION = 1;
export const LOD_ORDER = ['land', 'rock', 'trees', 'dragon'];

const half = { land: 0.4, rock: 0.65, trees: 0.4, dragon: 0.35 },
  full = { land: 0.8, rock: 1.3, trees: 0.8, dragon: 0.7 };
const S = (start, end, baseMs, ms) => ({ start, end, baseMs, ms });
export const LOD_SHOTS = [
  S(0, 2.5, 7.4, half),
  S(2.5, 5.5, 8.1, half),
  S(5.5, 8.5, 7.8, half),
  S(8.5, 10.5, 8.3, half),
  S(10.5, 15.5, 10.6, full),
  S(15.5, 17.5, 10.1, full),
  S(17.5, 19.5, 10.1, full),
  S(19.5, 24, 9.8, full),
  S(24, 27, 8.7, half),
  S(27, 30, 8.6, half),
];
export const lodShot = (t) => {
  for (let i = LOD_SHOTS.length - 1; i > 0; i--) if (t >= LOD_SHOTS[i].start) return i;
  return 0;
};

export const LOD_COLORS = [
  [1, 0.08, 0.06],
  [1, 0.45, 0.04],
  [0.95, 0.9, 0.08],
  [0.15, 0.85, 0.15],
  [0.05, 0.8, 0.85],
  [0.12, 0.3, 1],
  [0.6, 0.2, 1],
  [1, 0.2, 0.75],
];
const GAIN = 0.4;
export const lodColor = (level) => LOD_COLORS[Math.min(7, Math.max(0, Math.floor(level)))].map((v) => v * GAIN);
const v3 = (c) => `vec3f(${c.map((v) => (v * GAIN).toFixed(3)).join(', ')})`;
export const LOD_WGSL = `
//
fn lodColor(level: f32) -> vec3f {
  var c = array<vec3f, 8>(${LOD_COLORS.map(v3).join(', ')});
  return c[u32(clamp(floor(level), 0.0, 7.0))];
}
//
fn lodPx(e: f32, d: f32, k: f32) -> f32 { return e * k / max(d, 0.01); }
`;

export const LOD_PARAMS = {
  'lod.scale': { value: 1, min: 0, max: 8 },
  'lod.debug': { value: 0, min: 0, max: 1, step: 1 },
};
for (const t of LOD_ORDER) {
  LOD_PARAMS[t + '.px'] = { value: 0, min: 0, max: 8, label: t + '.px (0 = team default)' };
  LOD_PARAMS[t + '.debug'] = { value: 0, min: 0, max: 1, step: 1 };
}
export const LOD_MIN_PX = 0.05;

export const LOD_SHADING = { vertex: 0.25, map: 1, splitMap: 2 };

export function createLod(E, ctx = E.ctx) {
  const P = ctx.params.values,
    teams = {};
  let last = null;
  const shotOf = (f) => (typeof f === 'number' ? lodShot(f) : f ? lodShot(f.t) : last ? lodShot(last.t) : 0);
  const L = {
    version: LOD_VERSION,
    teams,
    shots: LOD_SHOTS,
    register(team, part = {}) {
      if (!LOD_ORDER.includes(team)) throw new Error(`lod: unknown team '${team}'`);
      if (part.shotPx && part.shotPx.length !== LOD_SHOTS.length)
        throw new Error(`lod: ${team}.shotPx needs ${LOD_SHOTS.length} values`);
      if (part.shading !== undefined && !(part.shading in LOD_SHADING))
        throw new Error(`lod: unknown shading '${part.shading}'`);
      teams[team] = { debug: 0, ...part, px: part.px > 0 ? part.px : LOD_SHADING[part.shading] || 1 };
      return teams[team];
    },
    shot: shotOf,
    scale: () => Math.max(0, +P['lod.scale'] || 0),
    px(team, f) {
      if (f && typeof f === 'object') last = f;
      const T = teams[team] || { px: 1 },
        own = T.px > 0 ? T.px : 1,
        want = +P[team + '.px'] > 0 ? +P[team + '.px'] : +T.setPx > 0 ? +T.setPx : own;
      const s = T.shotPx ? T.shotPx[shotOf(f)] : own;
      return Math.max(LOD_MIN_PX, (s > 0 ? s : own) * (want / own) * L.scale());
    },
    shadowPx(team, f, mult = 2.5) {
      const T = teams[team] || { px: 1 },
        own = T.px > 0 ? T.px : 1,
        tau = L.px(team, f);
      return T.shadowPx > 0 ? Math.max(LOD_MIN_PX, T.shadowPx * (tau / own)) : tau * mult;
    },
    k(f) {
      last = f;
      const H = f.T?.outH || E.T?.outH || f.height;
      return H / (2 * (f.cam?.ty ?? f.view.tanY));
    },
    debug: (team) => (+P['lod.debug'] > 0 || +P[team + '.debug'] > 0 || teams[team]?.debug > 0 ? 1 : 0),
    budget: (team, f) => LOD_SHOTS[shotOf(f)].ms[team] ?? 0,
    stats(extra) {
      const o = { version: LOD_VERSION, scale: L.scale(), debug: +P['lod.debug'] > 0 ? 1 : 0, shot: shotOf(null) };
      for (const t of LOD_ORDER) {
        const T = teams[t];
        if (!T) continue;
        let s;
        try {
          s = { ...(T.stats ? T.stats() : {}), ...(extra && extra[t]) };
        } catch (e) {
          s = { active: false, error: String(e?.message || e) };
        }
        o[t] = {
          active: true,
          overflow: 0,
          ...s,
          px: +L.px(t, null).toFixed(3),
          ownPx: T.px,
          ...(T.shading && { shading: T.shading }),
          debug: L.debug(t),
        };
      }
      return o;
    },
    async read() {
      const extra = {};
      for (const t of LOD_ORDER) if (teams[t]?.read) extra[t] = (await teams[t].read()) || {};
      return L.stats(extra);
    },
  };
  return L;
}
