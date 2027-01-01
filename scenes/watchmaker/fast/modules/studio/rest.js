export const REST = {
  matrix: [
    -0.70711, 0, -0.70711, 0, -0.7071, 0.00395, 0.7071, 0, 0.00279, 0.99999, -0.00279, 0, 88.42641, 2.94878, -28.42641,
    1,
  ],
  min: [3.1, 0.7, -31.3],
  max: [91.3, 6.1, 56.9],
  on: 'mat',
};
export const DRIVE = { tip: { matrix: Float64Array.from(REST.matrix) }, opening: 7 };
