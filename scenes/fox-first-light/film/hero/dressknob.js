export function dressKnob(W, F) {
  const T = (W.tunables ||= {});
  if (!T.dress) {
    const c = F?.layout?.heroWood?.dress || {};
    T.dress = { strength: c.strength ?? 1, wood: c.wood ?? 1, grass: c.grass ?? 1 };
  }
  return T.dress;
}
