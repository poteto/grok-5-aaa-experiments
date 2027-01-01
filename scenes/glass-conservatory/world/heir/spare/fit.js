import { NAVE_PARTS } from '../../focus/surfaces/nave/index.js';

export const BASE = 176;
export const KNOBS = [
  'iron_sep',
  'iron_form',
  'iron_sheen',
  'bark_fibre',
  'bark_moss',
  'bark_mossv',
  'bark_form',
  'bark_depth',
  'wood_door',
  'wood_doorv',
  'wood_barrow',
  'wood_timber',
  'wood_timberv',
];
let VALS = null;
const K = (n) => {
  const i = KNOBS.indexOf(n);
  if (i < 0) throw new Error(n);
  return VALS ? `(${(+VALS[n] || 0).toFixed(4)})` : `srfBGet(${BASE + i})`;
};

const barkPart = NAVE_PARTS.bark?.[0];
if (barkPart && !(barkPart.textures || []).some((t) => t.name === 'heirBark'))
  barkPart.textures = [
    ...(barkPart.textures || []),
    {
      name: 'heirBark',
      h: '../../../../../heir/spare/bark-h.jpg',
      m: '../../../../../heir/spare/bark-m.jpg',
      gain: 8,
      cav: 1.5,
    },
  ];

function edit(src, list) {
  for (const [a, b] of list) {
    const i = src.indexOf(a);
    if (i < 0) throw new Error('anchor missing: ' + a);
    src = src.slice(0, i) + b + src.slice(i + a.length);
  }
  return src;
}
const after = (a, b) => [a, a + '\n' + b];
const before = (a, b) => [a, b + '\n' + a];
function iron(m) {
  const S = K('iron_sep'),
    F = K('iron_form'),
    H = K('iron_sheen');
  return {
    ...m,
    wgsl: edit(m.wgsl, [
      [
        'ind = clamp(dl * 0.8 * kForm, -0.25, 0.6) + 0.12 * kForm;',
        `ind = clamp(dl * 0.8 * kForm * (1.0 + ${F}), -0.25 - 0.3 * saturate(${F}), 0.6) + 0.12 * kForm * (1.0 - 0.6 * saturate(${F}));`,
      ],
      [
        'let ao = si.col.a * (1.0 - 0.35 * occN * min(kForm, 1.6)) * (1.0 - 0.1 * coreL * mid);',
        `let ao = si.col.a * (1.0 - min(0.35 * occN * min(kForm, 1.6) * (1.0 + 0.0 * ${F}), 0.8)) * (1.0 - 0.1 * coreL * mid);`,
      ],
      [
        'let shadow = saturate(occN * 0.3 * kForm + 0.1 * coreL * near);',
        `let shadow = saturate(occN * 0.3 * kForm * (1.0 + ${F}) + 0.1 * coreL * near);`,
      ],
      [
        'alb *= 1.0 + mix(0.05, 0.14, light) * min(kGrime, 1.5);',
        `alb *= (1.0 + mix(0.05, 0.14, light) * min(kGrime, 1.5)) * (1.0 - 0.0 * ${S} * (0.5 + 0.5 * smoothstep(2.0, 5.0, wp.y)));`,
      ],
      [
        'let occ = (1.0 - 0.5 * occN * min(kForm, 1.6)) * (1.0 - 0.25 * zCrowd * min(kForm, 1.6));',
        `let occ = (1.0 - min(0.5 * occN * min(kForm, 1.6) * (1.0 + 0.5 * ${S}), 0.85)) * (1.0 - min(0.25 * zCrowd * min(kForm, 1.6) * (1.0 + 0.8 * ${S}), 0.7));`,
      ],
      [
        'ind = clamp(dl * 1.3 * kForm * steady, -0.5, 0.7) + 0.12 * kForm;',
        `ind = clamp(dl * 1.3 * kForm * steady * (1.0 + 0.5 * ${S}), -0.5 - 0.15 * saturate(${S}), 0.7) + 0.12 * kForm * (1.0 - saturate(${S})) - 0.12 * ${S} * saturate(0.3 - n0.y);`,
      ],
      [
        'let amt = gloss * (1.0 - 0.8 * occN) * body * kSheen * ao;',
        `let amt = gloss * (1.0 - 0.8 * occN) * body * kSheen * ao * max(1.0 + ${H}, 0.0);`,
      ],
    ]),
  };
}

function bark(m, L) {
  const help = /* wgsl */ `
var<private> heirBarkQ: vec4f;

fn heirBarkAt(q: vec2f) -> vec2f {
  let u = fract(q.x / srfNaveBarkG.x); let y = (1.0 - srfNaveBarkFold(q.y) / srfNaveBarkG.y) * 1984.0;
  let hf = step(992.0, y);
  return vec2f(hf * 512.0 + 16.0 + u * 480.0, 16.0 + y - hf * 992.0) / 1024.0;
}
`;
  const wgsl =
    edit(m.wgsl, [
      before(
        's.albedo = col * gain;',
        `
let hkF = max(${K('bark_fibre')}, 0.0); let hkM = max(${K('bark_moss')}, 0.0);
var hMoss = 0.0; var hFib = 0.0; var hSl = vec2f(0.0); var hDep = 0.0; var hSl2 = vec2f(0.0);
heirBarkQ = vec4f(0.0);
if (hkF > 0.0 || hkM > 0.0 || ${K('bark_depth')} > 0.0) {
  let hq = heirBarkAt(q);
  let hfp = select(mix(min(length(d1), length(d2)), fp, 0.35), fp, loose);
  let hl = clamp(log2(max(hfp * 700.0, 1.0)) - 0.6, 0.0, 3.5);
  let hA = srfLod(hq, ${L}, hl); let hB = srfLod(hq, ${L + 1}, hl);
  let lo = luma(own);
  hFib = hB.r * 2.0 - 1.0;
  hSl = (hA.xy - 0.5) * 2.0;
  if (hkF > 0.0) {
    let cA = textureSampleLevel(matTex0, linSamp, pa, 4.5).rgb;
    let broad = max(luma(cA * cA * 0.5 / srfNaveBarkMean), 0.2);
    let calmC = col * pow(broad, -0.6 * saturate(hkF));
    let tintF = mix(vec3f(1.03, 0.98, 0.96), vec3f(1.03, 1.0, 0.93), saturate(hFib * 0.8 + 0.5));
    col = calmC * exp(1.05 * hkF * clamp(hFib, -0.85, 0.9) - 0.08 * hkF) * mix(vec3f(1.0), tintF, saturate(hkF));
  }
  let hkD = max(${K('bark_depth')}, 0.0);
  if (hkD > 0.0) {
    let d0 = srfNaveBarkH(q, 3.5) / 0.064; let d1 = srfNaveBarkH(q, 6.0) / 0.064;
    let dU = srfNaveBarkH(q + vec2f(0.0, 0.03), 4.0) / 0.064;
    let dD = srfNaveBarkH(q - vec2f(0.0, 0.03), 4.0) / 0.064;
    let ridge = clamp((d0 - d1) * 7.0 + (d1 - 0.34) * 3.0, -1.0, 1.0);
    let over = clamp((d0 - dU) * 5.0, -1.0, 0.5);
    hDep = clamp(ridge * 0.7 + over * 0.6, -0.7, 1.0);
    col *= exp(0.45 * hkD * hDep + 0.05 * hkD);
    let dL = srfNaveBarkH(q - vec2f(0.02, 0.0), 4.0) / 0.064;
    let dR = srfNaveBarkH(q + vec2f(0.02, 0.0), 4.0) / 0.064;
    hSl2 = vec2f(dL - dR, dD - dU) * 1.8 * hkD;
  }
  if (hkM > 0.0) {
    let cov = 0.26 * hkM; let w = 0.004 + hfp * 1.2;
    let o = hB.g + (clamp(rl, 0.4, 2.5) - 1.0) * 0.04;
    hMoss = (1.0 - smoothstep(cov - w, cov + w, o)) * saturate(kLife);
    let thick = smoothstep(0.0, 0.2, cov - o);
    let cu = hB.b;
    let hue = mix(vec3f(0.75, 1.11, 0.50), vec3f(0.90, 1.08, 0.47), saturate(cu * 1.3 - 0.15));
    let hue2 = hue / luma(hue);
    let mv = 1.1 * (1.0 + ${K('bark_mossv')});
    let mc = lo * mv * hue2 * (0.25 + 1.5 * cu) * (0.75 + 0.35 * thick) * clamp(0.8 + 0.2 * rl, 0.85, 1.2);
    let halo = (1.0 - smoothstep(cov, cov + 0.05, o)) * (1.0 - hMoss);
    col *= 1.0 - 0.3 * halo;
    col = mix(col, mc, hMoss);
  }
}`,
      ),
      before(
        'let tl = length(tn);',
        `tn = tn * (1.0 - 0.15 * saturate(hkF)) + vec2f(-hSl.x, hSl.y) * 0.6 * hkF + hSl2; tn *= 1.0 - 0.4 * hMoss;`,
      ),
      after(
        's.ao = clamp(si.col.a * 0.80 * occ, 0.0, 1.0);',
        `s.ao = clamp((0.5 + 0.5 * si.col.a) * 0.80 * occ, 0.0, 1.0); s.ao = mix(s.ao, clamp((0.5 + 0.5 * si.col.a) * 0.80 * (1.0 + 0.3 * hFib), 0.0, 1.0), saturate(hkF) * 0.5); s.ao = clamp(s.ao * (1.0 + 0.15 * hDep * min(${K('bark_depth')}, 1.5)), 0.0, 1.0); s.ao = mix(s.ao, (0.5 + 0.5 * si.col.a) * 0.8, hMoss);`,
      ),
      before(
        's.model = vec4f(0.0, 0.0, -0.7, 6.0);',
        `
  s.roughness = mix(s.roughness, 0.95, hMoss); s.specular *= 1.0 - 0.5 * hMoss;
  srfNaveBarkT.w *= 1.0 - hMoss;
  srfNaveBarkM.w = mix(srfNaveBarkM.w, clamp(1.0 + 0.4 * hFib, 0.55, 1.35), saturate(hkF) * 0.6);
  srfNaveBarkM.w *= 1.0 + 0.3 * hDep * min(${K('bark_depth')}, 1.5); srfNaveBarkM.w = mix(srfNaveBarkM.w, 0.65, hMoss);
  srfNaveBarkQ.x = mix(srfNaveBarkQ.x, 1.0 + 0.2 * hFib, saturate(hkF) * 0.5);
  srfNaveBarkQ.x *= 1.0 + 0.12 * hDep * min(${K('bark_depth')}, 1.5); srfNaveBarkQ.x = mix(srfNaveBarkQ.x, 1.0 + 0.1 * hDep, hMoss);
  srfNaveBarkQ.z *= 1.0 - hMoss;
  heirBarkQ = vec4f(0.0, hMoss, hFib, 0.0);`,
      ),
    ]) + help;
  const F = K('bark_form');
  const shadeWgsl = edit(m.shadeWgsl, [
    [
      'turn = clamp(1.0 + 0.4 * kTurn * dot(dn, N), 0.65, 1.5);',
      `turn = clamp(1.0 + 0.4 * kTurn * (1.0 + 1.5 * ${F}) * dot(dn, N), 0.65 - 0.25 * saturate(${F}), 1.5 + 0.4 * saturate(${F}));`,
    ],
    [
      'ind += b.diffC * li.amb * rim * 0.25 * min(kF, 1.5) * s.ao;',
      `ind += b.diffC * li.amb * rim * (0.25 * min(kF, 1.5) + 0.1 * heirBarkQ.y + 0.15 * saturate(${K('bark_fibre')}) * saturate(heirBarkQ.z + 0.3)) * s.ao;`,
    ],
  ]);
  return { ...m, wgsl, shadeWgsl };
}

function paint(m, DA) {
  const D = K('wood_door'),
    B = K('wood_barrow');
  return {
    ...m,
    wgsl: edit(m.wgsl, [
      [
        'c = mix(c, vec3f(luma(c)) * 1.05, saturate(ch * 2.0)) * (1.0 + ch * 0.5);',
        `c = mix(c, vec3f(luma(c)) * 1.05, saturate(ch * 2.0)) * (1.0 + ch * (0.5 + 0.8 * ${D}));
      let hwide = srfNaveWoodDoor(t, ${DA}, lod + 2.5);
      grime = saturate(grime * (1.0 + 1.0 * ${D}) + 0.6 * ${D} * hwide.g);
      damp = saturate(damp * (1.0 + 1.2 * ${D}) + ${D} * 0.7 * (1.0 - smoothstep(0.1, 0.7, p.y + (srfNaveWoodDoor(t, ${DA}, 4.0).g - 0.2) * 0.8)));`,
      ],
      [
        'var o = c * vec3f(1.18, 1.18, 1.2) * lift;',
        `var o = c * vec3f(1.18, 1.18, 1.2) * lift * (1.0 + ${K('wood_doorv')});

    o *= 1.0 + ${D} * 0.0 * clamp(si.n.y + si.n.x * 0.5, -1.0, 1.0);`,
      ],
      [
        'o *= 1.0 - gk * vec3f(0.34, 0.37, 0.43) * (1.0 - 0.4 * u1) * (1.0 - 0.5 * saturate(damp));',
        `o *= 1.0 - gk * vec3f(0.34, 0.37, 0.43) * (1.0 + 0.5 * saturate(${D})) * (1.0 - 0.4 * u1) * (1.0 - 0.5 * saturate(damp));`,
      ],
      [
        'o *= 1.0 - dk * vec3f(0.36, 0.38, 0.44);',
        `o *= 1.0 - dk * vec3f(0.36, 0.38, 0.44) * (1.0 + 0.4 * saturate(${D}));`,
      ],
      [
        'let u1 = smoothstep(0.4 - w, 0.4 + w, depth); let u2 = smoothstep(0.75 - w, 0.75 + w, depth);',
        `let hbw = ${B}; depth -= 0.2 * hbw;
    let u1 = smoothstep(0.4 - w, 0.4 + w, depth); let u2 = smoothstep(0.75 - w, 0.75 + w, depth);`,
      ],
      [
        'var film = mix(vec3f(0.035, 0.066, 0.055), vec3f(0.12, 0.155, 0.135), tone) * (1.0 + (gm.r - 0.5) * 0.4);',
        `var film = mix(mix(vec3f(0.035, 0.066, 0.055), vec3f(0.12, 0.155, 0.135), tone), mix(vec3f(0.032, 0.085, 0.064), vec3f(0.10, 0.185, 0.148), tone), saturate(hbw)) * (1.0 + (gm.r - 0.5) * 0.4);`,
      ],
      ['let under = vec3f(0.21, 0.195, 0.16) * gt;', `let under = vec3f(0.21, 0.195, 0.16) * gt * (1.0 + 0.4 * hbw);`],
      ['o *= 1.0 - 0.6 * seam;', `o *= 1.0 - min(0.6 + 0.25 * hbw, 0.9) * seam;`],
    ]),
  };
}

function timber(m) {
  return {
    ...m,
    wgsl: edit(m.wgsl, [
      [
        'let Lb = mix(L0 * 1.25, Lo, 0.4) * (0.7 + 0.9 * bh.y) * (1.0 + stretch.y * 0.7);',
        `let hwing = step(wp.z, -9.25); let htw = ${K('wood_timber')} * hwing;
    let Lb = mix(L0 * 1.25, Lo, 0.4) * max(1.15 + (bh.y - 0.5) * 0.9 * (1.0 + 0.4 * htw), 0.4) * (1.0 + stretch.y * (0.7 + 0.6 * htw)) * (1.0 + ${K('wood_timberv')} * hwing);`,
      ],
      [
        'let silv = smoothstep(0.2, 0.8, expo + (0.5 - warm) * 0.6);',
        `let silv = smoothstep(0.2, 0.8, expo + (0.5 - warm) * 0.6 + 0.3 * htw * (1.0 - fresh));`,
      ],
      [
        'damp = saturate(damp * (1.0 + more * 0.4));',
        `damp = saturate(damp * (1.0 + more * 0.4 + 0.4 * htw));
    if (kind == 1) { c *= 1.0 - 0.5 * saturate(htw) * (1.0 - smoothstep(0.0, max(0.012, fp * 1.5), de)); }`,
      ],
      [
        'c *= mix(vec3f(1.0), vec3f(0.45, 0.43, 0.41), damp);',
        `c *= mix(vec3f(1.0), vec3f(0.45, 0.43, 0.41) * (1.0 - 0.2 * saturate(htw)), damp);`,
      ],
    ]),
  };
}

export function apply(M, e, vals = null) {
  VALS = vals;
  const t = e.options?.tune || {},
    done = (e.heirFit2 = {});
  const tex = e.srf?.tex || {};
  const run = (name, key, mark, fn) => {
    const m = M[key];
    if (!e.naveK?.[name] || !m?.wgsl?.includes(mark)) return;
    try {
      M[key] = fn(m);
      done[key] = 1;
    } catch (err) {
      if (t.hstrict) throw err;
      console.warn(`heir spare ${key}: ${err.message}`);
      done[key] = String(err.message);
    }
  };
  run('iron', 'iron', 'fn srfNaveIronColumn(', iron);
  if (tex.heirBark != null) run('bark', 'bark', 'fn srfNaveBarkSurf(', (m) => bark(m, tex.heirBark));
  run('wood', 'paint', 'fn srfNaveWoodDoor(', (m) => paint(m, tex.naveWoodDoorA + 1));
  run('wood', 'wood', 'fn srfNaveWoodBenchAt(', timber);
}
