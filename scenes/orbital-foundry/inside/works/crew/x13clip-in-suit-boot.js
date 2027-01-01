const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/*                                                                                            */
export const instep = (h, f) => ss(0.07, 0.12, f) * ss(0.16, 0.08, h);
