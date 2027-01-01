const f = (v) => (Math.round(v * 1000) / 1000).toFixed(3);

export const SKIN = { bump: 0.7, fold: 0.5, streak: 0.85, svein: 0.8, gloss: 1, comp: 1.32, rib: 0.7, fill: 0 };

export function retune(src, o = {}) {
  const K = { ...SKIN, ...o };
  if (typeof src !== 'string' || src.includes('b8fig') || !src.includes('let figL = tag == 7u;')) return null;
  let s = src,
    n = 0;
  const sub = (a, b) => {
    const t = s.replace(a, typeof a === 'string' ? () => b : b);
    if (t !== s) {
      s = t;
      n++;
    }
  };
  const on = (k) => `select(1.0, ${f(k)}, b8fig)`;
  sub(
    'let q = vec2f(si.uv.x * 2.0 - 1.0, saturate(si.uv.y));',
    'let b8fig = tag == 7u && mode == 1; let q = vec2f(si.uv.x * 2.0 - 1.0, saturate(si.uv.y));',
  );
  if (!n) return null;
  sub('select(2.8, 5.0, tag == 7u)', `select(2.8, ${f(5 * K.streak)}, tag == 7u)`);
  sub(
    'gq += vec2f(sx * (folG.x - folG.y * shr), folG.y) * rk * tipK;',
    `gq += vec2f(sx * (folG.x - folG.y * shr), folG.y) * rk * tipK * ${on(K.bump)};`,
  );
  sub(
    '* select(0.2, 0.08, folPar) * folNear * FOL_K;',
    `* select(0.2, 0.08, folPar) * folNear * FOL_K * ${on(K.fold)};`,
  );
  sub(/(let cup = [0-9.]+ \* plain)/, `$1 * ${on(K.fold)}`);
  sub('gq.x += q.x * fold * plain * k;', `gq.x += q.x * fold * plain * k * ${on(K.fold)};`);
  sub('* (folH.w - 0.5) * 0.4) * plain * k;', `* (folH.w - 0.5) * 0.4) * plain * k * ${on(K.fold)};`);
  sub('folTilt = ph3.xy * 0.28 * pk * gb;', `folTilt = ph3.xy * 0.28 * pk * gb * ${on(K.bump)};`);
  sub('0.5, folPar), 1.25, figL)', `0.5, folPar), ${f(1.25 * K.svein)}, figL)`);
  sub(
    'let vcol = mix(alb * 1.6, vec3f(luma(alb)) * vec3f(1.9, 2.0, 1.35), 0.35);',
    'let vcol = select(mix(alb * 1.6, vec3f(luma(alb)) * vec3f(1.9, 2.0, 1.35), 0.35), mix(alb * vec3f(1.7, 1.6, 1.5), vec3f(luma(alb)) * vec3f(1.8, 2.1, 1.25), 0.3), b8fig);',
  );
  sub(
    'let rib2 = (1.0 - smoothstep(ribW * 0.5, ribW * 1.2 + fu, a)) * plain * live / (1.0 + fu * 6.0);',
    `let rib2 = select((1.0 - smoothstep(ribW * 0.5, ribW * 1.2 + fu, a)) * plain * live / (1.0 + fu * 6.0), (1.0 - smoothstep(ribW * ${f(0.7 * K.rib)}, ribW * ${f(1.0 * K.rib)} + fu, a)) * plain * live / (1.0 + fu * 4.0) * 1.2, b8fig);`,
  );
  sub(
    'alb *= 1.0 + KC.y;',
    `alb *= 1.0 + KC.y;
    if (b8fig) { folSpec.x *= ${f(K.gloss)}; alb *= vec3f(1.03, 1.0, 1.06) * ${f(K.comp)}; T *= ${f(K.comp)}; folOcc += ${f(K.fill)}; }`,
  );
  return n >= 8 ? s : null;
}
