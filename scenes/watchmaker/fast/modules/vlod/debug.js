export const COLORS = [
  [0.9, 0.12, 0.1],
  [0.95, 0.5, 0.08],
  [0.9, 0.85, 0.1],
  [0.2, 0.75, 0.2],
  [0.1, 0.65, 0.85],
  [0.25, 0.3, 0.95],
  [0.65, 0.25, 0.9],
  [0.5, 0.5, 0.5],
];
export function painter(r) {
  const cache = new Map();
  const get = (key, color, src) => {
    const side = (src && src.side) || 'front',
      k = key + side;
    let m = cache.get(k);
    if (!m) {
      m = r.materials.create({
        model: 'standard',
        name: 'vlod.' + key,
        side,
        params: { baseColor: [...color, 1], roughness: 0.75, metallic: 0, specular: 0.3 },
      });
      cache.set(k, m);
    }
    return m;
  };
  return {
    tint: (key, color, src) => get('l9' + key, color, src),
    clay: (src) => get('clay', [0.42, 0.41, 0.4], src),
    level: (l, src) => {
      const i = Math.min(COLORS.length - 1, Math.max(0, l | 0));
      return get('l' + i, COLORS[i], src);
    },
  };
}
export const SOURCES = {
  live: [0.2, 0.7, 0.3],
  shot: [0.2, 0.45, 0.95],
  far: [0.95, 0.6, 0.1],
  blend: [0.9, 0.2, 0.6],
  away: [0.4, 0.4, 0.4],
  off: [0.4, 0.4, 0.4],
};
export function panel(r) {
  let el = null,
    last = 0;
  return (on, stats) => {
    if (!on) {
      if (el) {
        el.remove();
        el = null;
      }
      return;
    }
    if (typeof document === 'undefined') return;
    const now = performance.now();
    if (el && now - last < 250) return;
    last = now;
    if (!el) {
      el = document.createElement('pre');
      el.style.cssText =
        'position:fixed;left:8px;top:8px;margin:0;padding:8px 10px;background:rgba(0,0,0,.7);color:#eee;font:12px/1.35 monospace;z-index:99999;pointer-events:none';
      document.body.appendChild(el);
    }
    const s = stats(),
      k = (v) => (v >= 1e4 ? Math.round(v / 1e3) + 'k' : String(Math.round(v || 0)));
    const rows = s.assets
      .filter((a) => a.drawn || !a.far)
      .sort((a, b) => b.drawn - a.drawn)
      .slice(0, 24);
    el.textContent = [
      `vlod ${s.shot || 'free'} tau ${s.tau} cpu ${s.cpuMs} ms`,
      `main ${k(s.drawn.main)} prepass ${k(s.drawn.prepass)} shadow ${k(s.drawn.shadow)} culled ${k(s.culled.frustum)}/${k(s.culled.cone)}/${k(s.culled.hidden)}`,
      Object.entries(s.passMs || {})
        .map(([p, v]) => `${p} ${v}`)
        .join('  '),
      ...rows.map(
        (a) => `${a.id.padEnd(28)} L${a.level} ${k(a.drawn).padStart(6)} / ${k(a.source).padEnd(6)} ${a.how || ''}`,
      ),
    ].join('\n');
  };
}
