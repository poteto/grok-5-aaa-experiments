// Cameras for interior times asked for before the interior has loaded.
// Samples: [{ t, position, target, up, fovY }] in interior seconds. Interpolation never crosses a cut.
// Sampled from the interior as it stood when this was written: [interior seconds, position, target, fovY].
const KNOWN = [
  [4, [-0.539, 4.782, -2.675], [2.347, 5.768, -0.422], 40.0],
  [5, [-0.772, 4.586, -2.52], [2.231, 5.713, -0.335], 39.6],
  [6, [-1.005, 4.39, -2.364], [1.922, 5.234, 0.187], 39.2],
  [7, [-1.237, 4.194, -2.208], [1.317, 4.245, 1.061], 38.8],
  [8, [-1.47, 3.998, -2.052], [0.468, 3.087, 1.814], 38.4],
  [8.5, [-1.586, 3.9, -1.974], [0.154, 2.734, 2.08], 38.2],
  [9, [0.167, 3.694, 5.1], [-0.434, 2.408, 2.457], 42.21],
  [10, [0.193, 3.696, 5.047], [-0.425, 2.415, 2.451], 41.83],
  [11, [0.217, 3.697, 4.994], [-0.424, 2.417, 2.449], 41.37],
  [12, [0.239, 3.698, 4.941], [-0.424, 2.418, 2.448], 40.87],
  [13, [0.26, 3.698, 4.888], [-0.421, 2.419, 2.445], 40.42],
  [13.999, [0.28, 3.697, 4.835], [-0.412, 2.424, 2.439], 40.06],
].map(([t, position, target, fovY]) => ({ t: t - 4, position, target, up: [0, 1, 0], fovY }));
const mix = (a, b, u) => a.map((x, i) => x + (b[i] - x) * u);
const copy = (c) => ({ position: [...c.position], target: [...c.target], up: [...(c.up || [0, 1, 0])], fovY: c.fovY });

export function sampler(cfg) {
  const cuts = cfg.intCuts || [];
  let list = cfg.cams;
  const shot = (t) => {
    let i = 0;
    while (i < cuts.length && t >= cuts[i]) i++;
    return i;
  };
  if (!list?.length) {
    const inner = cuts.filter((c) => c > cfg.from && c < cfg.from + cfg.len);
    const edges = [cfg.from, ...inner, cfg.from + cfg.len];
    list = [];
    for (let i = 0; i + 1 < edges.length; i++) {
      const a = edges[i],
        b = edges[i + 1],
        k0 = (i % 2) * 5,
        K = KNOWN.filter((c) => c.t >= k0 && c.t < k0 + 5);
      for (const c of K) list.push({ ...c, t: a + ((c.t - k0) / 5) * (b - a) });
    }
  }
  return (t) => {
    const s = shot(t),
      L = list.filter((c) => shot(c.t) === s);
    if (!L.length) return copy(list.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a)));
    if (t <= L[0].t) return copy(L[0]);
    for (let i = 1; i < L.length; i++)
      if (t <= L[i].t) {
        const a = L[i - 1],
          b = L[i],
          u = (t - a.t) / (b.t - a.t || 1);
        return {
          position: mix(a.position, b.position, u),
          target: mix(a.target, b.target, u),
          up: mix(a.up || [0, 1, 0], b.up || [0, 1, 0], u),
          fovY: a.fovY + (b.fovY - a.fovY) * u,
        };
      }
    return copy(L[L.length - 1]);
  };
}
