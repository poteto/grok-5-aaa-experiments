//
//

/* 
                                                                                                                      
                                                                                                                                                                                   
 */
export const FILM = {
  anchor: { id: 'bay', x: 6.5 },
  shots: {
    wide: [
      [[-29.698, 4.291, 31.575], [-7.434, -1.378, -7.111], [0.186, 0.982, -0.037], 44],
      [[-22.061, 5.359, 24.898], [-3.175, -1.071, -3.955], [0.218, 0.973, -0.074], 44.2],
      [[-14.707, 5.685, 18.994], [0.612, -0.423, -0.949], [0.287, 0.955, -0.072], 44.8],
      [[-8.851, 5.158, 14.933], [3.155, 0.676, 1.801], [0.373, 0.927, 0.024], 45.7],
      [[-4.563, 4.085, 11.951], [4.156, 2.393, 4.768], [0.381, 0.889, 0.253], 46.7],
      [[-1.496, 2.987, 9.64], [4.879, 2.89, 5.756], [0.317, 0.806, 0.5], 47.8],
      [[0.745, 2.065, 7.867], [5.696, 2.643, 5.606], [0.236, 0.683, 0.691], 48.7],
      [[2.294, 1.403, 6.636], [6.492, 2.234, 5.134], [0.18, 0.556, 0.812], 49.5],
      [[3.303, 1.053, 5.957], [7.205, 1.96, 4.752], [0.163, 0.459, 0.873], 49.9],
      [[3.958, 1.022, 5.794], [7.858, 1.929, 4.592], [0.176, 0.422, 0.889], 50],
      [[4.3, 1.007, 5.712], [8.2, 1.915, 4.51], [0.176, 0.422, 0.889], 50],
    ],
    lock: [
      [[11.165, 4.336, 3.84], [12.725, 2.692, 3.405], [0, 0.643, 0.766], 37],
      [[11.337, 4.519, 3.763], [12.897, 2.874, 3.328], [0, 0.643, 0.766], 37],
      [[11.227, 4.416, 3.756], [12.787, 2.771, 3.321], [0, 0.643, 0.766], 37],
    ],
    work: [
      [[10.473, 0.973, 5.412], [11.272, 2.347, 4.305], [0, 0.469, 0.883], 50],
      [[10.099, 0.857, 5.553], [10.82, 2.344, 4.372], [0, 0.469, 0.883], 50],
      [[9.49, 0.595, 5.856], [10.016, 2.298, 4.532], [0, 0.469, 0.883], 50],
      [[8.943, 0.258, 6.253], [9.101, 2.232, 4.744], [0, 0.469, 0.883], 50],
      [[8.846, 0.047, 6.537], [8.583, 2.215, 4.886], [0, 0.469, 0.883], 50],
      [[8.771, 0.003, 6.63], [8.39, 2.208, 4.948], [0, 0.469, 0.883], 50],
    ],
    close: [
      [[6.02, 2.215, 5.09], [7.3, 2.8, 4.46], [0.194, 0.695, 0.693], 47],
      [[6.14, 2.26, 5.02], [7.3, 2.81, 4.45], [0.194, 0.695, 0.693], 46],
    ],
    'work-2': [
      [[5.224, 4.83, 3.549], [6.715, 2.341, 4.883], [0.049, 0.495, 0.868], 42],
      [[5.245, 4.795, 3.567], [6.715, 2.341, 4.883], [0.049, 0.495, 0.868], 42],
      [[5.266, 4.76, 3.586], [6.715, 2.341, 4.883], [0.049, 0.495, 0.868], 42],
      [[5.145, 4.806, 3.572], [6.74, 2.386, 4.889], [0.049, 0.502, 0.863], 42],
      [[4.652, 4.927, 3.546], [6.834, 2.552, 4.909], [0.044, 0.527, 0.849], 42],
      [[4.46, 4.943, 3.551], [6.87, 2.615, 4.917], [0.04, 0.536, 0.843], 42],
    ],
  },
};

/*                                                                                                   */
export const TIERS = { fine: 0.0025, mid: 0.0045 };
/* 
                                                                                                             
                                                                                                         
 */
export const RESOLVE = { marks: 0.009, welds: 0.009, roots: 0.014, seal: 0.012, shade: 0.03 };

const D2R = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Accepts [pos, target, up, fov], { position, target, up, fov }, { pos, fwd, fov } or a table of those by shot. */
function viewsFrom(src, dx = 0, shot = 'given') {
  if (!src) return [];
  if (!Array.isArray(src))
    return Object.entries(src.shots || src).flatMap(([k, v]) =>
      viewsFrom(Array.isArray(v) ? v : v?.keys || v?.camera?.keys || [v?.camera || v], dx, k),
    );
  const sh = (p) => [p[0] + dx, p[1], p[2]];
  return src
    .map((v) => {
      if (Array.isArray(v)) v = { position: v[0], target: v[1], up: v[2], fov: v[3] };
      const pos = v?.position || v?.pos;
      if (!pos) return null;
      const p = sh(Array.from(pos)),
        f = nrm(v.target ? sub(sh(Array.from(v.target)), p) : Array.from(v.fwd || [1, 0, 0]));
      const fov = v.fovY || v.fov || 45,
        t = Math.tan((fov * D2R) / 2);
      const o = { shot: v.shot || shot, pos: p, fwd: f, fov, t };
      if (v.up) {
        o.r = nrm(cross(f, v.up));
        o.u = cross(o.r, f);
      } else if (v.right) {
        o.r = Array.from(v.right);
        o.u = cross(o.r, f);
      }
      return o;
    })
    .filter(Boolean);
}

/*                                                                                   */
export function liveViews(cams = globalThis.__filmCameras, n = 8, ctx = null) {
  const out = [];
  const one = (shot, k) => {
    if (k?.position && k.target)
      out.push({
        shot,
        position: Array.from(k.position),
        target: Array.from(k.target),
        up: k.up && Array.from(k.up),
        fov: k.fovY || k.fov,
      });
  };
  try {
    if ((!cams || typeof cams !== 'object') && typeof ctx?.cam === 'function') {
      for (let i = 0; i <= n; i++) one(ctx.shot || 'shot', ctx.cam(((ctx.duration || 5) * i) / n));
      return out.length ? out : null;
    }
    if (!cams || typeof cams !== 'object') return null;
    for (const [shot, c] of Object.entries(cams)) {
      if (typeof c?.at !== 'function') continue;
      for (let i = 0; i <= n; i++) one(shot, c.at(((c.duration || 5) * i) / n));
    }
  } catch {
    return null;
  }
  return out.length ? out : null;
}

/* 
                                            
                                                                                                         
 */
export function coverage(o = {}) {
  const dx = Number.isFinite(o.anchorX) ? o.anchorX - FILM.anchor.x : 0;
  const given = o.views || globalThis.__skinFeatures?.views;
  const live = given ? null : liveViews(o.cameras || undefined, 8, o.ctx);
  const views = [
    ...(given ? viewsFrom(given) : live ? viewsFrom(live) : viewsFrom(FILM.shots, dx)),
    ...viewsFrom(o.moreViews, 0, 'more'),
  ];
  const all = o.cover === 'all' || !views.length;
  const H = o.height || 1080,
    M = o.margin ?? 0.05,
    slack = o.slack ?? 0.15; //
  const radius = o.radius || (() => 4.5),
    x0 = o.x0 ?? -26,
    x1 = o.x1 ?? 26;
  const tiers = { ...TIERS, ...(o.tiers || {}) };
  const hidden = (c, p) => {
    for (let i = 1; i < 10; i++) {
      const t = i / 10,
        x = c[0] + (p[0] - c[0]) * t;
      if (x > x0 && x < x1 && Math.hypot(c[1] + (p[1] - c[1]) * t, c[2] + (p[2] - c[2]) * t) < radius(x) - 0.05)
        return true;
    }
    return false;
  };
  /*                                                                                                                  */
  const look = (p, r = 0, n = null) => {
    if (all) return { pixel: 0.0015, foot: 0.0015, dist: 2, shot: 'all', face: 1 };
    let best = null;
    for (const v of views) {
      const d = sub(p, v.pos),
        dist = Math.hypot(d[0], d[1], d[2]) || 1e-3,
        z = dot(d, v.fwd),
        e = r + slack;
      if (z < -e) continue;
      const zz = Math.max(z, 0.05),
        face = n ? -dot(n, d) / dist : 1;
      if (n && face * dist < -r - 0.05) continue;
      //
      const px = (2 * Math.max(dist, 0.05) * v.t) / H,
        foot = px / Math.sqrt(Math.max(0.1, face));
      if (best && foot >= best.foot) continue;
      const lim = zz * v.t * (1 + M);
      if (v.r) {
        if (Math.abs(dot(d, v.r)) > (lim * 16) / 9 + e || Math.abs(dot(d, v.u)) > lim + e) continue;
      } else if (Math.sqrt(Math.max(0, dist * dist - z * z)) > lim * 2.05 + e) continue;
      if (dist > 1 && hidden(v.pos, n ? [p[0] + n[0] * 0.05, p[1] + n[1] * 0.05, p[2] + n[2] * 0.05] : p)) continue;
      best = { pixel: px, foot, dist, shot: v.shot, face: Math.max(0, face) };
    }
    return best;
  };
  const tierOf = (px) => (px <= tiers.fine ? 'fine' : px <= tiers.mid ? 'mid' : 'base');
  //
  const eff = (q) => Math.sqrt(q.pixel * q.foot);
  /* 
                                                                             
                                                                                                                    
                                            
   */
  const rate = (samples) => {
    let best = null;
    for (const s of samples) {
      const q = look(s.p || s, s.r || 0, s.n || null);
      if (q && (!best || q.foot < best.foot)) best = q;
    }
    if (!best)
      return {
        seen: false,
        pixel: Infinity,
        foot: Infinity,
        dist: Infinity,
        shot: null,
        tier: 'base',
        dense: false,
        edge: Infinity,
      };
    const tier = tierOf(eff(best));
    return {
      seen: true,
      pixel: best.pixel,
      foot: best.foot,
      dist: best.dist,
      shot: best.shot,
      tier,
      dense: tier !== 'base',
      edge: best.pixel * 4,
    };
  };
  return {
    views,
    all,
    tiers,
    look,
    rate,
    tierOf,
    /*                                                                                     */
    loose: (more = []) =>
      all
        ? coverage(o)
        : coverage({
            ...o,
            views: [...views.map((v) => ({ pos: v.pos, fwd: v.fwd, right: v.r, fov: v.fov, shot: v.shot })), ...more],
            moreViews: null,
            margin: 0.2,
            slack: 0.6,
          }),
    /*                                                                                                 */
    eff,
    /*                                                                                      */
    forShot: (d) => {
      const S2 = d?.sight || d || {},
        list = Array.isArray(S2) ? S2 : S2.views || [];
      const open = d?.lod?.cover === 'all' || d?.open === true || typeof d?.lod?.force === 'number' || !list.length;
      return coverage({ ...o, views: list.length ? list : [{}], moreViews: null, cover: open ? 'all' : 'film' });
    },
    tierAt: (p, r = 0, n = null) => {
      const q = look(p, r, n);
      return q ? { pixel: q.pixel, tier: tierOf(eff(q)) } : { pixel: Infinity, tier: 'base' };
    },
    pixelAt: (p, r = 0, n = null) => look(p, r, n)?.pixel ?? Infinity,
    /*                                                                                     */
    resolves: (p, size, pixels = 1, r = 0, n = null) => size / (look(p, r, n)?.pixel ?? Infinity) >= pixels,
  };
}
