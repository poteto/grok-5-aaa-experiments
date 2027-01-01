const INNER = 120;

export function sheet(name, gen, texel, levels, w, h, extra = {}) {
  const win = Array.from({ length: levels }, (_, l) => Math.ceil(Math.max(w, h) / (texel * INNER * 2 ** l)) + 4);
  return { name, gen, texel, levels, win, size: [w, h], whole: [w, h], ...extra };
}

export function hold(S, name, pts, scale = 1) {
  const c = S.chart(name);
  if (!c) return;
  c.pts = pts;
  c.scale = scale;
}
