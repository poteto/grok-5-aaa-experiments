export function quiet(g, fn) {
  if (g.defer?.active || !g.d?.pushErrorScope) return fn();
  g.d.pushErrorScope('validation');
  try {
    return fn();
  } finally {
    g.d.popErrorScope().catch(() => {});
  }
}

export const kernel = (g, label, code) => quiet(g, () => g.compute(label, code));

export function guardDraw(g, code, plain, note) {
  if (code === plain || g.defer?.active || typeof g.render !== 'function') return;
  const own = Object.prototype.hasOwnProperty.call(g, 'render'),
    prev = g.render;
  const w = (label, c, o) => {
    if (c !== code) return prev.call(g, label, c, o);
    if (g.render === w) {
      if (own) g.render = prev;
      else delete g.render;
    }
    return quiet(g, () => prev.call(g, label, c, o)).catch((e) => {
      note(e);
      return prev.call(g, label, plain, o);
    });
  };
  g.render = w;
}
