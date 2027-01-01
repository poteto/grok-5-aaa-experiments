export function viewBasis(V) {
  let X;
  if (Math.abs(V[1]) > 0.995) X = [1, 0, 0];
  else {
    const l = Math.hypot(V[0], V[2]);
    X = [V[2] / l, 0, -V[0] / l];
  }
  const Y = [V[1] * X[2] - V[2] * X[1], V[2] * X[0] - V[0] * X[2], V[0] * X[1] - V[1] * X[0]];
  return { V, X, Y };
}
