import * as F from '../../l2/feat-pay.js';
import { springs } from './l2-paygeo-soft.js';
import { PADS } from './cradle.js';
const ss = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  },
  owner = 'paygeo',
  AT = { kind: 9, side: 0 },
  AQ = { kind: 10 },
  AW = { kind: 11 },
  DIRS = PADS.map((P) => [Math.cos(P.a), Math.sin(P.a), P.r, P.lean]);
function pad(x, y, z, nx, ny, nz, at) {
  if (at.v > 0.0673 && at.v < 0.1103) return F.form(at.u, at.v, AW);
  const D = DIRS[Math.min(3, Math.max(0, Math.floor(at.u / 2 + 0.5) - 1))],
    h = Math.min(1, Math.max(0, (y + 0.08) / 0.385)),
    o = x * D[0] + z * D[1] - (D[2] - D[3] * h * h);
  AT.side = 1 - ss(-0.02, 0.02, o);
  const w = (1 - 0.35 * ss(0.2, 0.29, y)) * (0.4 + 0.6 * ss(-0.06, 0.03, o));
  return F.form(at.u, at.v, AT, 0.004) * w;
}
const padAO = (x, y, z, nx, ny, nz, at) =>
    at.v < 0.1103
      ? 1
      : 1 -
        0.12 *
          Math.min(1, Math.max(0, 0.4 - pad(x, y, z, nx, ny, nz, at) / 0.008)) *
          ss(0.1103, 0.14, at.v) *
          (1 - ss(0.2, 0.29, y)),
  quilt = (x, y, z, nx, ny, nz, at) => F.form(at.u, at.v, AQ, 0.006) * (0.75 + 0.25 * ss(-0.3, 0.2, z)),
  quiltAO = (x, y, z, nx, ny, nz, at) =>
    1 - 0.12 * Math.min(1, Math.max(0, 0.4 - quilt(x, y, z, nx, ny, nz, at) / 0.014)),
  rule = (name, model, parts, dense) => ({ name, owner, model, parts, dense: { owner, ...dense } }),
  RULES = [
    rule('pay-pad', 'dep-cradle', ['cradlePad', 'cradleStrap'], {
      reach: 0.012,
      cell: 0.7,
      maxTriangles: 28e4,
      displace: { edge: 0.0038, smooth: 0.8, fn: pad, ao: padAO },
    }),
    rule('pay-spring', 'dep-cradle', 'cradleSpring', {
      farError: 0.003,
      levels: [
        { error: 0, build: (i) => springs(i.base, 32, 12) },
        { error: 0.0013, build: (i) => springs(i.base, 16, 7) },
      ],
    }),
    rule('pay-liner', 'liner', ['linerPad', 'linerPad2'], {
      reach: 0.02,
      cell: 0.7,
      maxTriangles: 12e4,
      displace: { edge: 0.007, smooth: 1, fn: quilt, ao: quiltAO },
    }),
  ];
((globalThis.__lodRules ||= []).push(...RULES),
  globalThis.__lod && (globalThis.__payGeoRelief = { pad: 1, quilt: 1, jacket: 0 }));
export { RULES };
