import { ShaderLib } from '../../engine/gpu.js';

const ON = 'frame.shadowParams.w > 0.5';

const WATER_KEY = 0.22,
  SPRAY_KEY = 0.27,
  SPRAY_FLASH = 0.35,
  RAIN_KEY = 1.0,
  ROCK_FILL = 2.6;
const SEA_OLD = 'if (length(i.world.xz) < 160.0) { shadow = keyShadow(i.world, vec3f(0, 1, 0)); }';
const SEA_NEW = `if (${ON}) { shadow = keyShadow(i.world, vec3f(0, 1, 0)) * ${WATER_KEY}; } else ${SEA_OLD}`;
const SPRAY = '* ph * (0.6 + 0.4 * dot(n, frame.keyDir.xyz)) * occ * ';
const SPRAY_NEW = `${SPRAY}0.6 * select(1.0, ${SPRAY_KEY}, ${ON});`;

const EDITS = [
  [
    'if (frame.shadowParams.w > 0.5) { shadow = keyShadow(i.world, vec3f(0, 1, 0)) * 0.16; }',
    `if (${ON}) { shadow = keyShadow(i.world, vec3f(0, 1, 0)) * ${WATER_KEY}; }`,
  ],
  [` else ${SEA_OLD}`, ' else __SEAMARK'],
  [SEA_OLD, SEA_NEW],
  [' else __SEAMARK', ` else ${SEA_OLD}`],
  [`${SPRAY}select(0.6, 0.12, frame.shadowParams.w > 0.5);`, SPRAY_NEW],
  [`${SPRAY}0.6;`, SPRAY_NEW],
  ['* INV_PI * u.look2.z * occ * fk;', `* INV_PI * u.look2.z * occ * fk * select(1.0, ${SPRAY_FLASH}, ${ON});`],
  [
    'rainPhase(dot(-frame.keyDir.xyz, V)) * rp.light.w;',
    `rainPhase(dot(-frame.keyDir.xyz, V)) * rp.light.w * select(1.0, ${RAIN_KEY}, ${ON});`,
  ],
  [
    'col += alb * sky * ao * ao * 1.3 * cv * dirOcc * upK * wu.k1.w;',
    `if (${ON}) { let fl0 = lookSkyFill(n); let far0 = smoothstep(200.0, 700.0, distance(p, frame.camPos.xyz)); col += alb * (sky - lookSkyFill(na)) * ao * ao * 1.3 * cv * dirOcc * upK * wu.k1.w + alb * fl0 * mix(0.4 * (1.0 - far0), 1.0, ao * ao) * cv * mix(1.0, dirOcc, 0.6 + 0.4 * far0) * mix(1.15, 0.6, far0) * ${ROCK_FILL} * wu.k1.w; } else { col += alb * sky * ao * ao * 1.3 * cv * dirOcc * upK * wu.k1.w; }`,
  ],
  [
    'c += (s.albedo * kd * ambientDiffuse(s.normal) + spec * mix(1.0, s.ao, 0.7)) * s.ao;\n  return c;\n}\n\n// ---------- materials',
    `c += (s.albedo * kd * (ambientDiffuse(s.normal) + select(vec3f(0.0), lookSkyFill(s.normal) * 0.45, ${ON})) + spec * mix(1.0, s.ao, 0.7)) * s.ao;\n  return c;\n}\n\n// ---------- materials`,
  ],
  [
    'c += directLight(s, v, frame.keyDir.xyz, frame.keyColor.rgb * sh);\n  }\n  if (frame.flashPos.w > 0.0) {\n    let fl = flashLight(wp);',
    `if (${ON}) { c += lookSoftLight(s.albedo, s.metallic, s.normal, v, frame.keyDir.xyz, frame.keyColor.rgb * sh * frame.opt3.z) + directLight(s, v, frame.keyDir.xyz, frame.keyColor.rgb * sh * frame.opt3.z) * 0.35; } else { c += directLight(s, v, frame.keyDir.xyz, frame.keyColor.rgb * sh); }\n  }\n  if (frame.flashPos.w > 0.0) {\n    let fl = flashLight(wp);`,
  ],
];

const orig = ShaderLib.prototype.resolve;
if (!orig.lookAdapted) {
  const patched = function (code, seen) {
    let src = orig.call(this, code, seen);
    if (!seen) for (const [a, b] of EDITS) if (src.includes(a)) src = src.replaceAll(a, b);
    return src;
  };
  patched.lookAdapted = true;
  ShaderLib.prototype.resolve = patched;
}
