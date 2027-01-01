import * as W from '../../layout.js';

const f = (v) => (+v).toFixed(4);

export const GROUND = {
  soft: 0,
  quiet: 0.5,
  calm: 0.2,
  damp: 0.8,
  moss: 0.75,
  wear: 0.7,
  wing: 0.92,
  curb: 1.0,
  gap: 0.008,
  deep: 0.85,
  bev: 0.012,
  edge: 0.9,
  vary: 0.14,
  lie: 0.0,
  grain: 0.55,
  warm: 0.3,
  clear: 0.6,
  form: 0.5,
};
const FIT = ['soft', 'quiet', 'calm', 'damp', 'moss', 'wear', 'wing', 'curb'];
const NAMES = Object.keys(GROUND);
const SLOT = 168;

const decl = (V, live) =>
  '\n' +
  NAMES.map((n, i) => `fn hrG_${n}() -> f32 { return ${live ? `srfBGet(${SLOT + i})` : f(V[n])}; }`).join('\n') +
  '\n';
const sub = (s) =>
  s.replace(/@([a-z]+)/g, (_, n) => {
    if (!(n in GROUND)) throw new Error('ground: unknown ' + n);
    return `hrG_${n}()`;
  });

const common = () =>
  sub(/* wgsl */ `
var<private> hrGZ: f32;
//
//
fn hrGZone(wp: vec3f) -> f32 {
  if (wp.z < -19.84 || wp.z > -16.3 || wp.y > 0.2) { return 0.0; }
  return 1.0 - smoothstep(-17.2, -16.3, wp.z);
}
`);

function local(src) {
  return src.replace(/fn heirFit_(\w+)\(\) -> f32 \{ return ([^;]+); \}/g, (m, n, v) =>
    FIT.includes(n) ? `fn heirFit_${n}() -> f32 { return mix(${v}, hrG_${n}(), hrGZ); }` : m,
  );
}
function edit(src, list) {
  for (const [a, b] of list) {
    const i = src.indexOf(a);
    if (i < 0 || src.indexOf(a, i + 1) >= 0) throw new Error('anchor ' + a.slice(0, 50));
    src = src.replace(a, () => sub(b));
  }
  return src;
}
const after = (a, b) => [a, a + '\n' + b];
const before = (a, b) => [a, b + '\n' + a];

export function groundFloor(src, V = GROUND, live = false) {
  const head = /fn materialSurface\s*\(\s*(\w+)\s*:\s*SurfaceIn\s*\)\s*->\s*Surface\s*\{/;
  if (!head.test(src)) throw new Error('no entry');
  const i0 = src.indexOf('if (gVary.x < -3.5 && si.n.y > 0.3'),
    i1 = src.indexOf('} else if (p.y >=', i0);
  if (i0 < 0 || i1 < 0) throw new Error('no flag branch');
  const B = edit(src.slice(i0, i1), [
    before(
      'srfNaveFloorF0 = o;',
      `var hrOpen = 0.0;
if (hrGZ > 0.0) {
  // joints lie open in short runs and are packed shut between them; both neighbours read one world field
  let hrN = tnoise4(p * 2.3 + 0.41);
  hrOpen = smoothstep(0.36, 0.54, hrN.x * 0.65 + jn.x * 0.35 + (nB.w) * 0.3);
  let hrE0 = min(nfL, o.sz - nfL);
  let hrO0 = select(vec2f(nfF.B.x, nfF.B.z), vec2f(nfF.T.x, nfF.T.z), hrE0.x < hrE0.y);
  let hrAcross = abs(dot(hrO0, normalize(si.v.xz + 1e-4)));
  o.gap = mix(o.gap, (@gap * (0.55 + 0.85 * hrOpen) + 0.0015 * o.h.y + (hrN.y - 0.5) * 0.004) * mix(0.7, 1.3, hrAcross), hrGZ);
  o.arris = mix(o.arris, @bev * (0.7 + 0.6 * o.h3.x), hrGZ);
  o.joint = mix(o.joint, 0.008 + 0.006 * hrOpen, hrGZ);
  o.dmg *= mix(1.0, 0.8, hrGZ); o.bite.z *= mix(1.0, 0.75, hrGZ);
  o.amp *= mix(1.0, @grain, hrGZ);
}
     `,
    ),
    [
      'c *= 1.0 + ((M.r - 0.5) * 1.2 + (M2.r - 0.5) * mix(0.8, 1.2, wg)) * kd',
      'c *= 1.0 + ((M.r - 0.5) * 1.2 + (M2.r - 0.5) * mix(0.8, 1.2, wg)) * mix(1.0, @grain, hrGZ) * kd',
    ],
    ['c *= 1.0 - (0.2 * cav + 0.1 * low) * dry;', 'c *= 1.0 - (0.2 * cav + 0.1 * low) * dry * mix(1.0, @grain, hrGZ);'],
    before('let jw = max(fp * 0.5, 0.0006)', 'let hrC = c;'),
    [
      'let joint = (1.0 - smoothstep(-jw, jw, E.x)) * k1R;',
      'let joint = (1.0 - smoothstep(-jw, jw, E.x)) * k1R;\n      let hrJ = joint * hrGZ;',
    ],
    before(
      'var gw = toW * g;',
      `var hrSh = 0.0; var hrInd = 0.0;
if (hrGZ > 0.0) {
  let hrE = min(l, o.sz - l); let hrX = hrE.x < hrE.y;
  let hrO = select(vec2f(0.0, select(-1.0, 1.0, l.y > o.sz.y * 0.5)), vec2f(select(-1.0, 1.0, l.x > o.sz.x * 0.5), 0.0), hrX);
  let hrOw = toW * hrO; let hrS = normalize(sun.xz + 1e-4);
  let hrCut = select(select(nfCut.x, nfCut.y, l.x > o.sz.x * 0.5), select(nfCut.z, nfCut.w, l.y > o.sz.y * 0.5), !hrX);
  let hrBare = (1.0 - moss) * dry * hrGZ;
  c *= 1.0 + (fract(o.h.x * 5.3 + o.h3.y) - 0.5) * 2.0 * @vary * hrBare;
  c *= mix(vec3f(1.0), vec3f(1.07, 1.0, 0.88), saturate(hrGZ * @warm) * (1.0 - moss));
  let hrW = max(@bev * (0.7 + 0.6 * o.h3.x), jw * 2.5);
  let hrB = (1.0 - smoothstep(hrW - jw, hrW + jw, E.x)) * (1.0 - joint) * (1.0 - 0.6 * hrCut) * @edge * hrBare * (0.75 + 0.25 * hrOpen);
  let hrF = dot(hrOw, hrS);
  g -= hrO * 0.6 * hrB;
  c *= 1.0 + hrB * (0.14 + 0.22 * hrF);
  hrInd += hrB * 0.45 * hrF;
  let hrV = dot(hrOw, normalize(si.v.xz + 1e-4));
  let hrWall = smoothstep(0.1, 0.6, hrV) * (1.0 - smoothstep(0.002, 0.008, -E.x)) * (1.0 - 0.5 * hrCut) * hrOpen;
  let hrBed = mix(vec3f(0.075, 0.062, 0.047), vec3f(0.036, 0.03, 0.023), hrOpen) * (0.7 + 0.8 * crumb) * (0.85 + 0.3 * fillK);
  let hrSide = hrC * (0.5 + 0.2 * saturate(hrF));
  let hrK = hrJ * (1.0 - moss * (1.0 - 0.5 * hrOpen)) * dry * saturate(@deep) * (0.8 + 0.2 * hrOpen);
  c = mix(c, mix(hrBed, hrSide, hrWall * 0.7), hrK);
  let hrLip = (1.0 - smoothstep(0.0, 0.008, E.x)) * saturate(-hrF * 1.5) * (1.0 - 0.5 * hrCut) * hrOpen;
  hrSh = max(hrJ * mix(0.6, 0.92, hrOpen) * (1.0 - 0.5 * hrWall * saturate(hrF)), hrLip * 0.8) * saturate(@deep) * dry * (1.0 - 0.5 * moss);
  hrInd -= mix(0.3, 0.55, hrOpen) * hrK * (1.0 - 0.5 * hrWall) + 0.1 * (1.0 - smoothstep(0.0, 0.03, E.x)) * (1.0 - joint) * hrGZ * @deep * (0.5 + 0.5 * hrOpen);
  let hrT = (o.h2.xy - 0.5) * 0.16 * @lie * hrGZ * dry;
  g += hrT;
  hrInd += clamp(-dot(toW * hrT, hrS) * 2.5, -0.2, 0.2) + (o.h3.z - 0.5) * 0.12 * @lie * hrGZ;
}`,
    ),
    ['s.aux = vec4f(mix(a0, vec3f(', 'sh = max(sh, hrSh); ind += hrInd;\n      s.aux = vec4f(mix(a0, vec3f('],
  ]);
  let s = local(src.slice(0, i0) + B + src.slice(i1)).replace(head, 'fn hrGPrev($1: SurfaceIn) -> Surface {');
  return (
    s +
    decl(V, live) +
    common() +
    /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface {
  hrGZ = hrGZone(si.wp);
  return hrGPrev(si);
}
`
  );
}

export function groundCurb(src, V = GROUND, live = false) {
  let s = edit(local(src), [
    after('fn materialSurface(si: SurfaceIn) -> Surface {', 'hrGZ = hrGZone(si.wp);'),
    [
      'let soil = smoothstep(0.5, 0.75, si.extra.z +',
      `//
    let hrLow = (1.0 - smoothstep(0.0, 0.022, si.wp.y + nz.x * 0.02)) * hrGZ;
    let hrKeep = 1.0 - @clear * hrGZ * (1.0 - hrLow);
    let soil = smoothstep(0.5, 0.75, si.extra.z * hrKeep + 0.25 * hrLow +`,
    ],
    [
      'si.extra.y * kG + (Cv.z - 0.5) * 0.6',
      'si.extra.y * kG * hrKeep + 0.25 * hrLow * smoothstep(-0.15, 0.15, nz.w) + (Cv.z - 0.5) * 0.6',
    ],
    ['smoothstep(0.25, 0.55, si.extra.y * kG)', 'smoothstep(0.25, 0.55, si.extra.y * kG * hrKeep)'],
    ['let amp = 0.007 * (1.0 + chip);', 'let amp = 0.007 * (1.0 + chip) * (1.0 - 0.3 * hrGZ);'],
    before(
      'c *= mix(1.0, heirFit_curb(), 1.0 - 0.5 * moss);',
      `if (hrGZ > 0.0) {
      let hrK = @form * hrGZ * (1.0 - 0.6 * moss);
      let hrTop = smoothstep(0.75, 0.95, si.n.y);
      let hrLip = smoothstep(0.3, 0.6, si.n.y) * (1.0 - hrTop);
      let hrFoot = 1.0 - smoothstep(0.0, 0.035, si.wp.y);
      c *= mix(1.0, mix(0.75, 1.05, hrTop) * (1.0 + 0.4 * hrLip) * (1.0 - 0.3 * hrFoot), saturate(hrK));
      c *= mix(vec3f(1.0), vec3f(1.06, 1.0, 0.9) * (1.0 - 0.15 * smoothstep(0.05, 0.3, nz.z)), saturate(hrGZ * @warm) * (1.0 - moss));
      ind += (0.1 * hrTop + 0.3 * hrLip - 0.15 * (1.0 - hrTop) - 0.25 * hrFoot) * hrK;
      n = norm_safe(mix(n, norm_safe(vec3f(n.x, n.y + select(-0.25, 0.6, si.n.y > 0.8), n.z)), 0.6 * saturate(hrK)));
    }`,
    ),
  ]);
  return s + decl(V, live) + common();
}

const NEAR = [
  [-2.983, -19.823],
  [-3.085, -19.1],
];
export function clearCurb(parts, share = 0.75) {
  const [a, b] = NEAR,
    dx = b[0] - a[0],
    dz = b[1] - a[1],
    L = Math.hypot(dx, dz);
  let cut = 0;
  const out = parts.map((p) => {
    const g = p.geometry;
    if (!/^nave_floor-litter/.test(p.name || '') || !g?.index || !g.extra) return p;
    const P = g.position,
      I = g.index,
      E = g.extra,
      par = new Map(),
      T = [];
    const root = (i) => {
      while (par.get(i) !== i) i = par.get(i);
      return i;
    };
    for (let t = 0; t < I.length; t += 3) {
      const v = I[t],
        k = Math.round(E[v * 4]);
      if (Math.abs(P[v * 3] + 3.05) > 0.4 || Math.abs(P[v * 3 + 2] + 19.45) > 0.6 || k === 3 || k === 5) continue;
      T.push(t);
      for (let e = 0; e < 3; e++) if (!par.has(I[t + e])) par.set(I[t + e], I[t + e]);
      const r = root(v);
      par.set(root(I[t + 1]), r);
      par.set(root(I[t + 2]), r);
    }
    if (!T.length) return p;
    const C = new Map();
    for (const v of par.keys()) {
      const r = root(v);
      let c = C.get(r);
      if (!c) C.set(r, (c = [0, 0, 0]));
      c[0] += P[v * 3];
      c[1] += P[v * 3 + 2];
      c[2]++;
    }
    const gone = new Set();
    for (const t of T) {
      const c = C.get(root(I[t])),
        cx = c[0] / c[2],
        cz = c[1] / c[2],
        x = cx - a[0],
        z = cz - a[1];
      const u = (x * dx + z * dz) / L,
        w = -(x * dz - z * dx) / L;
      if (u > 0.06 && u < L && w > -0.08 && w < 0.11 && W.noise(cx * 7, cz * 7, 77) < share) gone.add(t);
    }
    if (!gone.size) return p;
    cut += gone.size;
    const J = new Uint32Array(I.length - gone.size * 3);
    let j = 0;
    for (let t = 0; t < I.length; t += 3)
      if (!gone.has(t)) {
        J[j++] = I[t];
        J[j++] = I[t + 1];
        J[j++] = I[t + 2];
      }
    return { ...p, geometry: { ...g, index: J } };
  });
  return { parts: out, cut };
}

export const isOn = (t) => t.hrground == null || +t.hrground !== 0;

export async function applyGround(M, engine, compiles) {
  const t = engine.options?.tune || {},
    H = engine.heirFit;
  if (!isOn(t) || !H?.done?.includes('pave')) return;
  const V = { ...GROUND };
  for (const n of NAMES) if (t['hrground_' + n] != null) V[n] = +t['hrground_' + n];
  const live = !!t.hrgroundlive,
    r = engine.srf?.r,
    G = (engine.heirGround = { done: [], was: {} });
  if (live && r?.srfSet) {
    G.set = (o = {}) => NAMES.forEach((n, i) => r.srfSet(SLOT + i, o[n] ?? V[n]));
    G.set();
  }
  await Promise.all(
    [
      ['pave', groundFloor],
      ['nave_floor', groundCurb],
    ].map(async ([k, fn]) => {
      if (!H.done.includes(k)) return;
      try {
        const w = fn(M[k].wgsl, V, live && !!G.set);
        if (!(await compiles(engine, M[k], w, k))) {
          H.miss.push(k + ': ground edits do not compile');
          return;
        }
        G.was[k] = M[k].wgsl;
        M[k] = { ...M[k], wgsl: w };
        G.done.push(k);
      } catch (e) {
        H.miss.push(`${k}: ground ${e.message || e}`);
      }
    }),
  );
  if (G.done.length < 2) (engine.loadLog ||= []).push('heir.surface ground skipped: ' + H.miss.join('; '));
}
