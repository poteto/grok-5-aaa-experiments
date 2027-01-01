import { scale, cross, norm, mix3, makeRng, noise3 } from '../../../gen/plants-flora.js';
import { clamp, mix, ss, ad, mul, rot, move, basis } from '../../../physics/acts/brush-rig.js';
import { drawFig, FIGSKIN, SKINS } from './figlook.js';
import { heroShape } from './figshape.js';
const TAU = Math.PI * 2,
  UP = [0, 1, 0],
  O = [0, 0, 0];

const EDITS = [
  [
    'let streak = vnoise3(vec3f(cos(a) * 9.0, t * 3.0, sin(a) * 9.0)',
    'let streak = vnoise3(vec3f(cos(a) * 4.5, t * 2.2, sin(a) * 4.5)',
  ],
  ['(0.85 + 0.3 * streak) * (1.0 - 0.1 * (1.0 - w) * env);', '(0.8 + 0.4 * streak) * (1.0 - 0.16 * (1.0 - w) * env);'],
  [
    'c = mix(c, c * vec3f(1.5, 1.25, 1.15), smoothstep(0.65, 1.0, w) * env * 0.2 * n2);',
    'c = mix(c, c * vec3f(1.4, 1.3, 1.25), smoothstep(0.6, 1.0, w) * env * 0.3 * n2);\n  // ease the reddest tones toward brown-plum\n  c = mix(c, vec3f(luma(c)) * vec3f(1.25, 0.9, 1.1), 0.45 * smoothstep(1.7, 2.4, c.r / max(c.g, 1e-4)) * smoothstep(1.0, 1.6, c.r / max(c.b, 1e-4)));',
  ],
  ['vec3f(1.2, 1.14, 0.9), smoothstep(0.35, 0.65,', 'vec3f(1.12, 1.1, 0.95), smoothstep(0.3, 0.7,'],
  [
    'let bloom = bloomK * (1.0 - 0.8 * rub) * (0.6 + 0.6 * n3) * env;',
    'let bloom = bloomK * (1.0 - 0.6 * rub) * (0.6 + 0.6 * n3) * env * (0.6 + 0.8 * smoothstep(-0.6, 0.8, cos(a - sd * 17.0)));',
  ],
  ['let l1 = motFigCell(p * 13.0);', 'let l1 = motFigCell(p * 10.0);'],
  ['let wid = split * 0.16 *', 'let wid = split * 0.09 *'],
  ['c = mix(c, c * vec3f(1.6, 1.1, 0.9), rim * 0.5);', 'c = mix(c, c * vec3f(1.25, 1.1, 1.0), rim * 0.35);'],
  [
    'mix(vec3f(0.10, 0.045, 0.035), vec3f(0.06, 0.012, 0.014),',
    'mix(vec3f(0.06, 0.036, 0.03), vec3f(0.04, 0.016, 0.018),',
  ],
  [
    'let br = smoothstep(0.58, 0.7, fbm3(p * 3.0 + 13.0)) * wear;',
    'let br = smoothstep(0.55, 0.75, fbm3(p * 3.0 + 13.0)) * wear;',
  ],
  [
    'vec3f(0.03, 0.018, 0.012) * (0.6 + 0.8 * n3), br * 0.7);',
    'vec3f(0.024, 0.016, 0.014) * (0.7 + 0.6 * n3), br * 0.5);',
  ],
  ['c = mix(c, c * vec3f(1.4, 1.0, 0.9), halo * 0.5);', 'c = mix(c, c * vec3f(1.2, 1.05, 0.95), halo * 0.4);'],
  ['vec3f(0.08, 0.03, 0.025)', 'vec3f(0.055, 0.028, 0.026)'],
  [
    'let lip = 1.0 - smoothstep(0.025, 0.035, e); let hole = 1.0 - smoothstep(0.008, 0.016,',
    'let lip = 1.0 - smoothstep(0.014, 0.022, e); let hole = 1.0 - smoothstep(0.005, 0.01,',
  ],
  ['- sp * 0.0012', '- sp * 0.0006'],
  [
    's.roughness = clamp(0.62 + 0.25 * bloom - 0.15 * rub + 0.1 * (n3 - 0.5) - 0.2 * sp, 0.4, 0.95);',
    's.roughness = clamp(0.74 + 0.18 * bloom - 0.06 * rub + 0.08 * (n3 - 0.5), 0.66, 0.95);',
  ],
  ['s.specular = -0.3;', 's.specular = -0.22;'],
];
let skinMat = null;
export function figMaterial(L) {
  if (!L.skin) return FIGSKIN;
  if (!skinMat) {
    let w = FIGSKIN.wgsl;
    for (const [a, b] of EDITS) if (w.includes(a)) w = w.replace(a, () => b);
    skinMat = { ...FIGSKIN, name: 'mot-figskin2', wgsl: w };
  }
  return skinMat;
}

const RIPE = [null, { ripe: 0.2, skin: 2 }, { ripe: 0.45 }, { ripe: 0.05, skin: 3 }, null];
const GREEN = [0.032, 0.046, 0.013],
  OLIVE = [0.04, 0.04, 0.014];

export function figDrawer(L) {
  let count = 0;
  return (B, S, M, o = {}) => {
    const hanging = !o.hero && !o.fallen && Array.isArray(B.bind) && B.bind[0] > 1,
      i = hanging ? count++ : -1;
    if (!L.skin && !L.ripe) return drawFig(B, S, M, o);
    const q = { ...o };
    if (L.ripe && i >= 0 && RIPE[i]) Object.assign(q, RIPE[i]);
    if (L.skin) {
      if (q.split) q.split *= 0.8;
      if (q.worn && hanging) q.gain = (q.gain ?? 1) * 0.9;
    }
    const g = B.of('skin'),
      v0 = g.n,
      end = drawFig(B, S, M, q);
    if (L.ripe) {
      const T = SKINS[(q.skin || 0) % SKINS.length],
        ripe = q.ripe ?? 1,
        old = !hanging,
        r = makeRng(91 + (o.seed || 0)),
        ph = r() * 30;
      const reach = old ? 0.8 : mix(0.55, 0.74, clamp(ripe)),
        amt = o.fallen ? 0.25 : old ? 0.4 : ripe > 0.5 ? 0.55 : 0.75,
        side = r() * TAU;
      for (let v = v0; v < g.n; v++) {
        const a = g.uv[v * 2] * TAU,
          t = g.uv[v * 2 + 1],
          n = noise3(Math.cos(a) * 1.6 + ph, t * 2.5, Math.sin(a) * 1.6, 3) - 0.5;
        const k = amt * ss(reach, reach + 0.3, t + 0.3 * n + 0.1 * Math.cos(a - side) + 0.05 * Math.sin(7 * a + ph));
        const c = [g.color[v * 4], g.color[v * 4 + 1], g.color[v * 4 + 2]],
          gr = mix3(mix3(T.green, OLIVE, 0.6), GREEN, ss(reach + 0.1, 1, t));
        const out = mix3(c, scale(gr, (q.gain ?? 1) * (q.worn ? 1.3 : 1)), k);
        g.color[v * 4] = out[0];
        g.color[v * 4 + 1] = out[1];
        g.color[v * 4 + 2] = out[2];
      }
    }
    return end;
  };
}

const frame = (y, spin) => {
  y = norm(y);
  const x = norm(cross(y, Math.abs(y[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  return mul(basis(x, y, cross(x, y), O), rot(UP, spin));
};

export const SPOTS = [[-0.2, -0.06, 2.9, 0.5]];
const FALLEN = [
  [
    3.5,
    0.9,
    { lg: 1.4, base: 0.95, sq: 0.84, full: 0.7, lop: 0.12, lean: 0.3, la: 3 },
    { ripe: 0.9, worn: 0.5, skin: 1, bloom: 0.7, split: 0, gain: 0.85 },
  ],
  [
    2.3,
    0.85,
    { lg: 1.9, base: 1.05, sq: 0.86, full: 0.0, lop: 0.1, lean: 0.25, la: 1 },
    { ripe: 1, worn: 0.6, skin: 0, bloom: 0.55, split: 0.6, gain: 0.85 },
  ],
];

export function fallenFig(B, draw, R0, end, trail, ground, gain, [x, z], i) {
  const [hd, k, o, lk] = FALLEN[i % FALLEN.length];
  const q = [x, 0, z];
  for (
    let j = 0;
    j < 12 &&
    (Math.hypot(q[0] - end[0], q[2] - end[2]) < 0.15 ||
      trail.some((c) => c[1] < 0.1 && Math.hypot(q[0] - c[0], q[2] - c[2]) < 0.13));
    j++
  ) {
    q[0] -= 0.015;
    q[2] -= 0.015;
  }
  const S = heroShape(R0 * k, 300 + i, o),
    g0 = ground?.height ? ground.height(q[0], q[2]) : 0,
    pts = [];
  let cy = 0,
    vol = 0;
  for (let a = 0; a <= 24; a++) {
    const t = a / 24,
      rr = S.rad(t),
      c = S.axis(t);
    vol += rr * rr;
    cy += rr * rr * c[1];
    for (let b = 0; b < 12; b++) {
      const an = (b / 12) * TAU,
        kk = rr * S.sect(an, t);
      pts.push([c[0] + Math.cos(an) * kk, c[1], c[2] + Math.sin(an) * kk * S.sq]);
    }
  }
  cy /= vol;
  let best = null;
  for (let e = -0.7; e <= 0.1; e += 0.02) {
    const M = mul(rot(UP, hd), frame([Math.cos(e), Math.sin(e), 0], Math.PI / 2));
    let lo = 1e9;
    for (const p of pts) lo = Math.min(lo, ad(M, p)[1]);
    const h = ad(M, [0, cy, 0])[1] - lo;
    if (!best || h < best.h) best = { h, M, lo };
  }
  const g = B.of('skin'),
    v0 = g.n,
    press = 0.12 * S.R;
  draw(B, S, move(best.M, O, [q[0], g0 - best.lo - 0.08 * S.R, q[2]]), {
    ...lk,
    nu: 48,
    nv: 32,
    seed: 20 + i,
    gain: gain * lk.gain,
    fallen: true,
  });
  for (let v = v0; v < g.n; v++) {
    const y = g.position[v * 3 + 1] - g0;
    if (y < press) g.position[v * 3 + 1] = g0 + 0.0004 + press * Math.exp((-1.5 * (press - y)) / press) * 0.97;
  }
}
