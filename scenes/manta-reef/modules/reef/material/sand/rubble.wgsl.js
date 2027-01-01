import { nums } from './floor.wgsl.js';

export function rubbleWGSL(P, base) {
  const K = nums(P.rub);
  let s = base;
  const hook = (a, b) => {
    s = s.replace(a, b);
  };
  hook(
    'plateSand = (1.0 - smoothstep(0.0, 0.8, ext.x + (k2 - 0.5) * 0.8)) * 0.55;',
    `plateSand = saturate((1.0 - smoothstep(0.0, ${K.bankH}, ext.x + (k2 - 0.5) * 0.8)) * ${K.bank});`,
  );
  hook(
    'if (kind == 1) { alb *= mix(0.66, 1.1, smoothstep(-0.3, 0.85, n.y)); }',
    `alb = mix(alb, vec3f(0.52, 0.47, 0.38), ${K.dust} * smoothstep(0.2, 0.9, n.y));
    if (kind == 1) { alb *= mix(${K.flank}, 1.1, smoothstep(-0.3, 0.85, n.y)); }`,
  );
  return s;
}
