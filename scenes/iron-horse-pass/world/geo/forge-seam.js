//
//
//
//
export const SEAM = [
  [-700, -2400],
  [-520, -1600],
  [-400, -1200],
  [-300, -800],
  [-213, -600],
  [-169.3, -400],
  [-125.6, -200],
  [-103.7, -100],
  [-78.7, 14.3],
  [-70.9, 50],
  [-70, 100],
  [-80, 200],
  [-120, 400],
  [-220, 700],
  [-450, 1100],
  [-600, 1600],
  [-700, 2400],
];
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/*                                      */
export function seamX(z) {
  const S = SEAM;
  if (z <= S[0][1]) return S[0][0];
  for (let i = 1; i < S.length; i++)
    if (z <= S[i][1]) {
      const a = S[i - 1],
        b = S[i];
      return a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]);
    }
  return S[S.length - 1][0];
}
/*                                               */
export const seamDist = (x, z) => x - seamX(z);
/*                                                                                            */
export const seamBand = (z) => 10 + 0.2 * Math.max(0, Math.abs(z - 14) - 60);
/*                                                                          */
export const westW = (x, z) => ss(0, seamBand(z), -seamDist(x, z));
/*                                                                         */
export const eastW = (x, z) => ss(0, seamBand(z), seamDist(x, z));
