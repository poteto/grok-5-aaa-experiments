import { APPLY } from '../../../../engine/light/local.js';

export const ZONE = {
  pivot: -0.5,
  band: 0.5,
  soft: 0.7,
  low: 0.6,
  high: 0.3,
  up: 1.4,
  down: 1.0,
  edge: 0.6,
  keep0: -7,
  keep1: -5,
};

export const packZone = (o) => {
  const z = { ...ZONE, ...o };
  return new Float32Array([z.pivot, z.band, z.soft, z.edge, z.low, z.high, z.up, z.down, z.keep0, z.keep1, 0, 0]);
};

const FROM = APPLY.indexOf('@fragment'),
  TO = APPLY.indexOf('let base ='),
  KU = 'var<uniform> K: array<vec4f, 2>;';
const BODY = FROM < 0 || TO < FROM ? '' : APPLY.slice(0, TO);

export const ZONE_WGSL =
  !BODY.includes(KU) || !['let c4 =', 'let c =', 'let l =', 'let mean =', 'let bil ='].every((s) => BODY.includes(s))
    ? null
    : BODY.replace(KU, 'var<uniform> K: array<vec4f, 3>;') +
      /* wgsl */ `
  let x = mix(mean, bil, K[0].w) - K[0].x;
  let hi = max(x - K[0].y, 0.0); let lo = max(-x - K[0].y, 0.0);
  var ev = clamp(K[1].x * lo * lo / (lo + K[0].z) - K[1].y * hi * hi / (hi + K[0].z), -K[1].w, K[1].z);
  if (ev > 0.0) { ev *= smoothstep(K[2].x, K[2].y, l); }

  return vec4f(c * exp2(ev * min(P.grade2.z / 0.7, 1.5)), c4.a);
}`;
