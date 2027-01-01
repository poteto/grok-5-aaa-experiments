export function evalW(s, t, F = s) {
  const w = s.weights,
    hz = s.hz ?? F.hz ?? 30,
    t0 = s.t0 ?? F.t0 ?? -0.5,
    f = Math.min(w.length - 1.0001, Math.max(0, (t - t0) * hz)),
    i = Math.floor(f);
  return w[i] + (w[i + 1] - w[i]) * (f - i);
}
