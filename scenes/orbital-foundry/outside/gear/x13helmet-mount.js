export function x13wrists(all, { gearPart, pose, fit, D, id, shot, lod, list }) {
  if (shot === 'wide' || !shot) return;
  for (const [s, N, col] of [
    [1, 'L', 'x13blue'],
    [-1, 'R', 'x13red'],
  ]) {
    const n = 'wrist' + N;
    if (list.includes(n)) continue;
    const at = [D.shoulder[0] * s, D.shoulder[1] - D.upper - D.fore + 0.095, D.shoulder[2]];
    const near = shot === 'close';
    const p = gearPart(n, {
      lod,
      dense: false,
      fit: { [n]: { at, axis: [0, -1, 0] } },
      [n]: { x13: col, x13hi: near },
    });
    all.push({ id: id + '.x13ring' + N, model: p.model, pose: (t) => pose('forearm' + N, t, n) });
  }
}
