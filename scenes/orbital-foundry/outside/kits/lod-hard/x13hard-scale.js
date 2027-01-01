export function x13hardScale(k, r, y0) {
  if (!k.mats.black) return;
  const at = (a, y, d = 0) => [(r + d) * Math.cos(a), y, (r + d) * Math.sin(a)],
    up = [0, -1, 0];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2,
      n = [Math.cos(a), 0, Math.sin(a)],
      major = i % 3 === 0,
      l = major ? 0.0062 : 0.0038;
    k.quad('black', at(a, y0 + 0.0032 + l / 2, 0.0004), n, major ? 0.0026 : 0.0018, l, up);
    if (major) k.text('black', String(i / 3 + 1), at(a, y0 + 0.0134, -0.0004), n, 0.0058, up, 0.22);
  }
}
