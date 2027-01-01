const V = [
  ['establish', [-3.969, 2.576, 13.418], [-1.802, 2.676, 12.548], [-7.926, 3.597, -0.494], 34.2],
  ['stalk', [-2.173, 0.811, 12.952], [-1.773, 0.811, 12.945], [-2.982, 0.77, -0.023], 10.4],
  ['hunt', [-3.75, 0.679, 12.785], [-3.456, 0.679, 12.847], [-1.241, 0.462, 0.031], 6.4],
  ['exit', [0.727, 1.894, 8.451], [-1.773, 1.994, 7.712], [-4.186, 2.398, -1.153], 36.2],
];
export function valeViews() {
  return V.map(([id, a, b, t, fovY]) => {
    const at = (u) => ({ position: a.map((v, i) => v + (b[i] - v) * u), target: t, fovY });
    return {
      id,
      leap: id === 'hunt',
      establish: id === 'establish',
      cam: at(0.5),
      path: Array.from({ length: 17 }, (_, k) => at(k / 16)),
    };
  });
}
