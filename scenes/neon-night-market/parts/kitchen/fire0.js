const xf = (M, x, y, z) => [
  M[0] * x + M[1] * y + M[2] * z + M[3],
  M[4] * x + M[5] * y + M[6] * z + M[7],
  M[8] * x + M[9] * y + M[10] * z + M[11],
];

export function fallbackFire(drive) {
  const B = drive.burner,
    pk = 1.8;
  const power = (t) => 0.08 + 0.95 * Math.exp(-(((t - pk) / (t < pk ? 0.2 : 0.3)) ** 2));
  const flick = (t, s) => 0.85 + 0.15 * Math.sin(t * 23 + s) * Math.sin(t * 37.3 + s * 2);
  const col = [1.0, 0.48, 0.16],
    I = (k) => col.map((c) => c * k);
  const centroid = (t) => xf(drive.wok(t), 0, 0.2 + 0.25 * power(t), 0.14);
  return {
    fallback: true,
    power,
    centroid,
    lights(t) {
      const M = drive.wok(t),
        p = Math.max(0, power(t) - 0.1),
        out = [];
      out.push({ pos: xf(M, 0, 0.25, 0.2), r: 0.1, I: I(2.2 * p * flick(t, 1)) });
      out.push({ pos: xf(M, 0.02, 0.42, 0.12), r: 0.16, I: I(2.4 * p * flick(t, 2)) });
      out.push({ pos: xf(M, -0.05, 0.65, 0.1), r: 0.2, I: I(1.4 * p * p * flick(t, 3)) });
      for (let i = 0; i < 3; i++) {
        const a = i * 2.094 + 0.4;
        out.push({
          pos: [B.x + Math.cos(a) * 0.19, B.top + 0.03, B.z + Math.sin(a) * 0.19],
          r: 0.06,
          I: [0.5, 0.32, 0.3].map((c) => c * 0.03 * flick(t, i + 5)),
        });
      }
      return out;
    },
  };
}
