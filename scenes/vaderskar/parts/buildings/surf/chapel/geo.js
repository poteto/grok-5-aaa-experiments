const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function paint(P, buf, w, h) {
  if (!P.wall || !P.misc || P.misc[3] !== -7) return;
  const over = P.over ?? P.eave ?? 0.3,
    corners = P.corners || [];
  for (let i = 0; i < w; i++) {
    const x = ((i + 0.5) / w) * P.w,
      top = P.top ? P.top(x) : P.h;
    for (let j = 0; j < h; j++) {
      const y = ((j + 0.5) / h) * P.h,
        k = (j * w + i) * 4 + 3;
      const d = Math.max(top - y, 0.02);
      let occ = 1 - 0.5 * (1 - d / Math.hypot(d, over)) * 1.3;
      for (const c of corners) {
        const e = Math.abs(x - c.x);
        if (y < c.h + 0.5) occ *= 1 - 0.45 * (1 - e / Math.hypot(e + 0.02, c.len)) * (1 - sm(c.h - 0.3, c.h + 0.5, y));
      }
      buf[k] *= Math.max(0.35, occ);
    }
  }
}
