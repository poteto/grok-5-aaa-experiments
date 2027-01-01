import { HVERT, HFRAG, HSHADE } from '../../focus/creature/kit/creature/hero-wgsl.js';
import { GRAD } from './form.js';

function patch(src, list) {
  for (const [a, b] of list) {
    if (!src.includes(a)) throw new Error('wing shader: missing ' + a);
    src = src.replace(a, () => b);
  }
  return src;
}

export function shaders(L) {
  const f = (v) => (+v).toFixed(4);
  const vert = patch(HVERT, [
    [
      'if (hind) { P -= nn * mix(.011, .006, W.w); }',
      `//
    let w8h = v.wind.x * inst.params.w * (1. - .7 * smoothstep(1.1, 1.5, W.x)) * (1. - .3 * saturate(abs(W.y)));
    P += nn * w8h;
    if (hind) { P -= nn * mix(.011, .006, W.w); }`,
    ],
  ]);
  const frag = patch(HFRAG, [
    ['let bfoot = length(fwidth(si.lp));', 'let bfoot = length(fwidth(si.lp)); let w8s = F.viewport.y / 810.;'],
    [
      'let bot = srgbToLinear(textureSampleGrad(matTex1, anisoSamp, crtU(uv), gx * h2, gy * h2).rgb);',
      'let w8u = textureSampleGrad(matTex1, anisoSamp, crtU(uv), gx * h2, gy * h2); let bot = srgbToLinear(w8u.rgb);',
    ],
    [
      'let dat = textureSampleGrad(matTex1, anisoSamp, crtD(uv), gx * h2, gy * h2).rgb;',
      `let w8d = textureSampleGrad(matTex1, anisoSamp, crtD(uv), gx * h2, gy * h2); let dat = w8d.rgb;
    let w8k = si.iparams.w * mix(.35, 1., calm);
    let w8g = (vec2f(w8u.a, w8d.g) * 2. - 1.) * ${f(GRAD)} * M.p[3].x * w8k;
    let w8c = (w8d.a * 2. - 1.) * sgn * w8k;`,
    ],
    [
      'gc = clamp(vec2f(cx, -cy) / .04 * .05, vec2f(-.2), vec2f(.2)) * rk;',
      'gc = clamp(vec2f(cx, -cy) / .04 * .05, vec2f(-.2), vec2f(.2)) * rk * (1. - .5 * w8k);',
    ],
    ['let gp = g + gc + dish + perp * pleat +', 'let gp = g + gc + dish + perp * pleat * (1. - w8k) +'],
    [
      'let alb = select(bot, top.rgb, dors) * (1. + streak.z * .06 + grain * .15);',
      `let w8n = normalize(n0 - (T1 * (gp.x + w8g.x) + T2 * (gp.y + w8g.y)) * sgn);
let w8o = s.n; s.n = w8n;

let w8hk = (1. - smoothstep(.004, .008, foot * w8s)) * calm * si.iparams.w * (1. - smoothstep(.1, select(.2, .3, part == 1), rad)) * (1. - over);
var w8hr = 0.;
if (w8hk > 0.) { w8hr = (tnoise4(fc * vec2f(5., 40.) + off * 5. + vec2f(0., streak.x * .05)).x - .5) * w8hk; }
let alb = select(bot, top.rgb, dors) * (1. + streak.z * .06 + grain * .15 + w8hr * .3);`,
    ],
    [
      'select(1., 1. - .35 * over, dors && part == 1);',
      `select(1., 1. - .35 * over, dors && part == 1) * clamp(1. + ${f(L.aoTrim)} * w8k - w8c * M.p[3].z, .75, 1.1);`,
    ],
    [
      's.emissive = vec3f(lean + dot(s.n - n0, key) * 2.2, 0., 0.);',
      `
    //
    let w8a = T1 * perp.x + T2 * perp.y;
    let w8key = normalize(key + w8a * clamp(dot(key, w8a) * 6. + .5, -1., 1.) * ${f(L.across)});
    let w8e = dot(w8n - w8o, w8key) * M.p[3].y;
    s.emissive = vec3f(lean + dot(w8o - n0, key) * 2.2, ${f(L.limit)} * w8e * inverseSqrt(${f(L.limit * L.limit)} + w8e * w8e) + ${f(L.trim)} * w8k, dot(w8n - w8o, F.sunDir.xyz));`,
    ],
    [
      's.sheen = select(.7, .7 + 1.2 * min(top.a, .4), dors);',
      `// the fringe is finer than a pixel here, so the margin only keeps a little sheen in its own colour
    s.sheen = select(.7, .7 + 1.2 * min(top.a, .4), dors) * (1. + ${f(L.edge)} * (1. - smoothstep(0., .12, si.col.b)) * w8k * (1. - over));`,
    ],
    [
      'mix(1., mix(.8, 1.08, smoothstep(0., .7, seg)), isA * tk);',
      'mix(1., mix(.8 - .1 * w8b, 1.08 + .03 * w8b, smoothstep(0., .7, seg)), isA * tk);',
    ],
    [
      'let near = 1. - smoothstep(.004, .016, bfoot);',
      'let near = 1. - smoothstep(.004, .016, bfoot); let w8b = si.iparams.w * (1. - smoothstep(.006, .012, bfoot * w8s));',
    ],
    [
      'c *= mix(.55, 1.25, si.uv.x) * (.7 + .6 * si.uv.y); s.ao = mix(.5, 1., si.uv.x);',
      'c *= mix(.55, 1.25, si.uv.x) * (.7 + .6 * si.uv.y) * mix(1., mix(.85, 1.05, smoothstep(0., .6, seg)), onA * w8b); s.ao = mix(.5, 1., si.uv.x);',
    ],
  ]);
  const shade = patch(HSHADE, [
    [
      'let form = clamp(1. + 1.05 * s.emissive.x, .45, 1.7);',
      `let form0 = clamp(1. + 1.05 * s.emissive.x, .45, 1.7);

    let form = form0 * (1. + s.emissive.y * mix(${f(L.shade)}, 1., sl.shadow)); let w8f = 1. + s.emissive.y;`,
    ],
    [
      'col += crtSun(b.diffC, b.T, dark, sl.col, NoL, dot(v, -L)) * mix(1., form, .85) * mix(.75, 1., s.ao);',
      `//
    let w8l = NoL - s.emissive.z;
    col += crtSun(b.diffC, b.T, dark, sl.col, w8l + clamp(s.emissive.z * .4, -.15, .15) * smoothstep(0., .3, abs(w8l)), dot(v, -L)) * mix(1., form0, .85) * w8f * mix(.75, 1., min(s.ao, 1.));`,
    ],
    [
      'if (si.iparams.w > 0.) { col = mix(col, vec3f(luma(col)), .2) * .8; ind = mix(ind, vec3f(luma(ind)), .2) * .85; }',
      '',
    ],
  ]);
  return { vert, frag, shade };
}
