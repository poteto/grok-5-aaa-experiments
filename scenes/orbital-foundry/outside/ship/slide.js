//
//
import * as k from './kit.js';
const { rod, box, cb, cyl, T, X, Y, Z, collar, bar } = k;

export function guideRails(K, size, lift, m = {}) {
  if (!(lift > 0.01)) return;
  const { body = 'machined', rail = 'ti', dark = 'gun', trim = 'gold' } = m;
  const ux = size[2] / 2,
    top = lift + 0.14,
    gz = size[0] * 0.42;
  for (const s of [-1, 1])
    for (const e of [-1, 1]) {
      const z = e * gz,
        x = s * (ux + (s > 0 ? 0.055 : 0.035));
      //
      const h0 = lift * 0.75 + 0.08;
      cb(K, body, 0.024, h0, 0.06, [x + s * 0.006, h0 / 2, z], 0.004);
      cb(K, dark, 0.05, 0.03, 0.09, [x + s * 0.004, 0.017, z], 0.005);
      //
      const y0 = Math.max(0.05, lift - 0.12);
      cb(K, rail, 0.014, top - y0, 0.036, [x - s * 0.012, (top + y0) / 2, z], 0.003);
      box(K.g('dark'), 0.003, top - y0 - 0.04, 0.01, [x - s * 0.0195, (top + y0) / 2, z]);
      //
      k.plate(
        K.g(rail),
        [
          [-0.007, 0],
          [0.007, 0],
          [0.03, 0.05],
          [0.018, 0.056],
        ].map(([u, v]) => [x - s * 0.012 + s * u, top - 0.004 + v]),
        [0, 0, z],
        X,
        Y,
        0.036,
      );
      //
      cb(K, dark, 0.034, 0.03, 0.07, [x + s * 0.006, h0 - 0.012, z], 0.005);
      cb(K, trim, 0.012, 0.05, 0.02, [x + s * 0.026, h0 - 0.06, z], 0.003);
      if (K.near)
        for (let y = 0.08; y < h0 - 0.1; y += 0.06)
          rod(K.g('void'), [x + s * 0.017, y, z], [x + s * 0.019, y, z], 0.006, 8, true);
    }
  //
  const y = lift - 0.024;
  for (const s of [-1, 1]) cb(K, body, 0.04, 0.024, 2 * gz + 0.04, [s * (ux - 0.01), y, 0], 0.004);
  for (const e of [-1, 1]) {
    cb(K, body, 2 * ux + 0.1, 0.022, 0.04, [0.01, y, e * gz], 0.004);
    for (const s of [-1, 1]) cb(K, dark, 0.06, 0.04, 0.05, [s * (ux + 0.015), y - 0.012, e * gz], 0.006);
  }
  cb(K, dark, 0.03, 0.018, 2 * gz, [0, y - 0.002, 0], 0.003);
}
