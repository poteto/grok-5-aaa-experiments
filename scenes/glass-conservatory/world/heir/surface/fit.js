import * as W from '../../layout.js';
import { LOOK, DAMP } from './navefit.js';
import { applyGround } from './ground.js';

const f = (v) => (+v).toFixed(4);
const NAMES = Object.keys(LOOK);
const SLOT = 168;

function decl(V, live) {
  return (
    '\n' +
    NAMES.map((n, i) =>
      live
        ? `fn heirFit_${n}() -> f32 { return srfBGet(${SLOT + i}); }`
        : `fn heirFit_${n}() -> f32 { return ${f(V[n])}; }`,
    ).join('\n') +
    '\n'
  );
}

const sub = (s) =>
  s.replace(/\$([a-zA-Z]+)/g, (_, n) => {
    if (!(n in LOOK)) throw new Error('fit: unknown ' + n);
    return `heirFit_${n}()`;
  });

class Edits {
  constructor(src, name, miss) {
    this.s = src;
    this.name = name;
    this.miss = miss;
    this.n = 0;
  }
  group(list) {
    const bad = list.find(([a]) => {
      const i = this.s.indexOf(a);
      return i < 0 || this.s.indexOf(a, i + 1) >= 0;
    });
    if (bad) {
      this.miss.push(`${this.name}: ${String(bad[0]).slice(0, 60)}`);
      return false;
    }
    for (const [a, b] of list) this.s = this.s.replace(a, () => sub(b));
    this.n++;
    return true;
  }
  after(a, b) {
    return this.group([[a, a + '\n' + b]]);
  }
  before(a, b) {
    return this.group([[a, b + '\n' + a]]);
  }
  swap(a, b) {
    return this.group([[a, b]]);
  }
}

function landing() {
  const s = (W.SITES || []).find((s) => s.act && s.to && s.to[1] < 0.2);
  return s ? `vec2f(${f(s.to[0])}, ${f(s.to[2])})` : 'vec2f(999.0)';
}

const CLAY = (W.CORRIDOR?.shopZ ?? -20) - 0.17;

const floorHelp = () =>
  sub(/* wgsl */ `
// 1 where the fig lands
fn heirFitCalm(p: vec2f) -> f32 { if (p.y < ${f(CLAY)}) { return 0.0; } return saturate((1.0 - smoothstep(0.12, 0.4, distance(p, ${landing()}))) * $calm); }
//
fn heirFitDamp(p: vec2f, n: f32) -> f32 {
  if (p.y < ${f(CLAY)}) { return 0.0; }
  let nearL = 1.0 - smoothstep(2.5, 3.5, distance(p, ${landing()}));
  var d = 0.0;
  if (nearL > 0.0) {
  ${DAMP.map(([x, z, rx, rz, s]) => `{ let q = (p - vec2f(${f(x)}, ${f(z)})) / vec2f(${f(rx)}, ${f(rz)}); d = max(d, ${f(s)} * exp(-dot(q, q))); }`).join('\n  ')}
  }
  return mix(smoothstep(0.08, 0.3, n) * 0.7, d, nearL);
}
`);

export function fitFloor(src, V, live, miss) {
  if (!src.includes('let nfK = srfNaveFloorS();')) return null;
  const i0 = src.indexOf('if (gVary.x < -3.5 && si.n.y > 0.3'),
    i1 = i0 < 0 ? -1 : src.indexOf('} else if (p.y < ', i0);
  if (i0 < 0 || i1 < 0) {
    miss.push('floor: stone flag branch not found');
    return null;
  }
  if (/srfFloorClay|herring/i.test(src.slice(i0, i1))) {
    miss.push('floor: brick found inside the stone flag branch');
    return null;
  }
  const H = new Edits(src.slice(0, i0), 'floor', miss);
  H.swap(
    'gVary.x < -3.5 && gVary.x > -1003.5 && fpx > 0.0);',
    'gVary.x < -3.5 && (gVary.x > -1003.5 || $calm > 0.0) && fpx > 0.0) * select(1.0, heirFitCalm(wp.xz), gVary.x < -1003.5);',
  );
  H.swap(
    'let pbK = clamp(srfPaveBK(), 0.0, 1.5);',
    'let pbK = clamp(srfPaveBK(), 0.0, 1.5) * (1.0 - 0.8 * heirFitCalm(si.wp.xz));',
  );
  H.swap(
    'let saK = saturate(srfSoilAK() * (1.0 + srfSoilAD(3)));',
    'let saK = saturate(srfSoilAK() * (1.0 + srfSoilAD(3))) * (1.0 - 0.8 * heirFitCalm(si.wp.xz));',
  );
  H.group([
    [
      'let d = q.x - x;\n  let reach = abs(o.ck.z);',
      'x += (tnoise(vec2f(t * 0.9, o.id * 0.37)) - 0.5) * 0.1 * $soft;\n  let d = q.x - x;\n  let reach = abs(o.ck.z);',
    ],
    [
      'return vec2f(abs(d) + (1.0 - open) * 0.02, sign(d) * open);',
      'let shut = smoothstep(0.45, 0.65, tnoise(vec2f(t * s.y * 2.2, o.id * 0.71))) * $soft;\n  return vec2f(abs(d) + (1.0 - open) * 0.02 + shut * 0.005, sign(d) * open * (1.0 - 0.7 * $soft));',
    ],
    [
      'h -= (1.0 - smoothstep(0.0, 0.004, C.x)) * 0.004 + max(C.y, 0.0) * 0.0015;',
      'h -= ((1.0 - smoothstep(0.0, 0.004, C.x)) * 0.004 + max(C.y, 0.0) * 0.0015) * (1.0 - 0.6 * $soft);',
    ],
  ]);
  if (V.cheap > 0.5) {
    H.swap(
      'srfTag(&s, srfShadow(f, si.n, 0, 0.32, off, h.z, 0.002) * 0.5 * g, fsInd, fsSp);',
      'var hfS = 0.0; if (!(gVary.x < -3.5 && gVary.x > -1003.5 && srfNaveFloorK() >= 1.0 && si.n.y > 0.8 && si.wp.y < 0.2)) { hfS = srfShadow(f, si.n, 0, 0.32, off, h.z, 0.002) * 0.5 * g; }\n  srfTag(&s, hfS, fsInd, fsSp);',
    );
  }
  const E = new Edits(src.slice(i0, i1), 'floor', miss);
  E.group([
    ['fract(o.h.z * 7.7 + o.h3.x) > 0.8 &&', 'fract(o.h.z * 7.7 + o.h3.x) > 0.8 + 0.08 * $soft &&'],
    ['c *= 1.0 - mix(0.6, 0.55, wg) * crack;', 'c *= 1.0 - mix(0.6, 0.55, wg) * crack * (1.0 - 0.4 * $soft);'],
    [
      'c *= 1.0 + wg * (0.03 * C.y + 0.15 * max(C.y, 0.0)',
      'c *= 1.0 + wg * (1.0 - $soft) * (0.03 * C.y + 0.15 * max(C.y, 0.0)',
    ],
    ['- 0.4 * crack -', '- 0.4 * crack * (1.0 - 0.6 * $soft) -'],
  ]);
  const ok = E.group([
    [
      'let wear = saturate(A.x * (0.8 + 0.4 * o.h3.y) + nA.x * 0.4);',
      'let hfC = heirFitCalm(p); let hfW = $wear; let hfQ = 1.0 - saturate($quiet);\n      let wear = saturate(mix(A.x * (0.8 + 0.4 * o.h3.y) + nA.x * 0.4, 0.3 + 0.7 * A.x + nA.x * 0.3, saturate(hfW)) + hfC * 0.5);',
    ],
    [
      'o.amp = (0.0025 + 0.006 * rough0) * kR * mix(0.4, 1.0, mid);',
      `o.crack *= step(hfC, 0.05); o.spall.w *= (1.0 - 0.4 * $soft) * step(hfC, 0.05); o.bite.z *= 1.0 - 0.3 * $soft;
      o.tool *= 1.0 - hfC; o.dmg *= 1.0 - 0.6 * hfC; rough0 *= 1.0 - 0.6 * hfC;
      o.arris *= 1.0 + 0.4 * hfW;
      o.joint *= 1.0 - 0.4 * $soft;
      o.amp = (0.0025 + 0.006 * rough0) * kR * mix(0.4, 1.0, mid) * (1.0 - 0.5 * hfC) * mix(0.5, 1.0, hfQ);`,
    ],
    [
      'let w = saturate(wear * (0.5 + 0.8 * dish));',
      'let w = saturate(wear * mix(0.5 + 0.8 * dish, 0.3 + 1.2 * dish, saturate(hfW)) + hfC * 0.8);',
    ],
    ['let gamp = 0.0008 * kD', 'let gamp = hfQ * 0.0008 * kD'],
    ['c *= 1.0 + (Gm.r - 0.5) * mix(1.0, 0.6, wg)', 'c *= 1.0 + (Gm.r - 0.5) * hfQ * mix(1.0, 0.6, wg)'],
    ['c *= 1.0 - mix(0.2, 0.12, wg) * Gm.g', 'c *= 1.0 - mix(0.2, 0.12, wg) * hfQ * Gm.g'],
    ['c = mix(c, c * 1.3 + 0.008, scr * 0.5);', 'c = mix(c, c * 1.3 + 0.008, scr * 0.5 * hfQ);'],
    [
      'let form = (tilt + dd * dish * 3.6 * dq * 2.0 / o.sz) * kR;',
      'let form = (tilt * (1.0 - 0.3 * $soft) + dd * dish * 3.6 * dq * 2.0 / o.sz * (1.0 + hfW)) * kR * (1.0 - 0.5 * hfC);',
    ],
    [
      'let calm = 1.0 - mix(0.45, 0.25, wg) * w;',
      'let calm = (1.0 - min(mix(0.45, 0.25, wg) + 0.15 * hfW, 0.8) * w) * (1.0 - 0.5 * hfC);',
    ],
    [
      'c *= mix(vec3f(1.0), vec3f(1.3, 1.26, 1.2) *',
      'c *= mix(vec3f(1.0), vec3f(1.3, 1.26, 1.2) * (1.0 - 0.1 * $soft) *',
    ],
    [
      'c = mix(c, sc, soil * 0.9); r = mix(r, 0.92, soil);',
      'c = mix(c, sc, soil * 0.9 * (1.0 - 0.8 * hfC)); r = mix(r, 0.92, soil);',
    ],
    ['let jw = max(fp * 0.5, 0.0006);', 'let jw = max(fp * 0.5, 0.0006) * (1.0 + $soft);'],
    [
      'c = mix(c, jc * (1.0 - 0.3 * scar), joint * max(mix(0.9, 0.6, fillK), scar * 0.9));',
      'c = mix(c, jc * (1.0 - 0.3 * scar), joint * max(mix(0.9, 0.6, fillK), scar * 0.9) * (1.0 - 0.25 * $soft));',
    ],
    ['g += ge * k1R;', 'g += ge * k1R * (1.0 - 0.35 * $soft);'],
  ]);
  if (!ok) return null;
  E.group([
    [
      'let gv = saturate(B.x * kG) * (0.35 + 0.9 * run);\n      let e2',
      'let hfM = $moss;\n      let gv = max(saturate(B.x * kG) * (0.35 + 0.9 * run), saturate(0.3 + 0.5 * B.x + (jn.z - 0.5) * 2.0 + nA.w * 0.8 - 0.2 * walk) * hfM * step(0.01, kG));\n      let e2',
    ],
    [
      'let reach = (0.006 + 0.07 * gv * gv + 0.06 * corner * gv) * (0.7 + nB.z * 1.2 + 0.3);',
      'let reach = (0.006 + 0.07 * gv * gv + 0.06 * corner * gv + (0.008 + fp) * gv * hfM) * (0.7 + nB.z * 1.2 + 0.3) * (1.0 - 0.6 * hfC);',
    ],
    ['* (0.3 + 0.7 * guard) * step(0.01, kG);', '* (0.3 + 0.7 * guard) * (1.0 - 0.7 * hfC) * step(0.01, kG);'],
    [
      'let gv = saturate(B.x * kG) * (0.35 + 0.9 * run);\n      var c',
      'let gv = max(saturate(B.x * kG) * (0.35 + 0.9 * run), saturate(0.35 + 0.5 * B.x + (jn.z - 0.5) * 2.0) * $moss * (1.0 - heirFitCalm(p)));\n      var c',
    ],
  ]);
  E.group([
    [
      'c *= (1.0 + srfNaveFloorD(6) * 0.1) * mix(0.95, 1.0, wg);',
      `c *= (1.0 + srfNaveFloorD(6) * 0.1) * mix(0.95, 1.0, wg);
      let hfCover = max(moss, joint);

      let hfRim = 1.0 - smoothstep(0.0, 0.07 + 0.08 * o.h.y, E.x + nB.y * 0.08 + (H.z - 0.5) * 0.06);
      let hfMid = smoothstep(0.25, 0.8, dish * (0.6 + 0.6 * A.x));
      c *= mix(vec3f(1.0), vec3f(0.7, 0.68, 0.62), saturate(hfRim * hfW) * (1.0 - hfCover) * (1.0 - 0.6 * hfC));
      c *= 1.0 + 0.06 * hfMid * hfW * (1.0 - hfCover) * (1.0 - hfC);

      let hfP = heirFitDamp(p, nA.y + nA.z * 0.4);
      let hfD0 = hfP + (o.h2.y - 0.5) * 0.4 + (nB.z + nB.x * 0.6) * 0.9 + (0.5 - H.z) * 0.6 + hfRim * 0.2 + (M2.r - 0.5) * 0.7 + (Cv.z - 0.5) * 0.3;
      let hfD = smoothstep(0.42, 0.58, hfD0) * smoothstep(0.05, 0.3, hfP) * (1.0 - hfC) * (1.0 - moss) * srfNaveFloorWet();
      let hfDk = saturate(hfD * $damp);
      c = mix(c, c * vec3f(0.58, 0.55, 0.5), hfDk * (1.0 - 0.4 * damp));
      r = mix(r, 0.45, hfDk * saturate($sheen));
      c *= mix(1.0, mix($house, $wing, wg), 1.0 - 0.5 * moss);`,
    ],
    [
      'let sp = (-0.6 * cover + 0.1 * planed - 0.3 * cav) * dry;',
      'let sp = (-0.6 * cover + 0.1 * planed - 0.3 * cav + 0.6 * hfDk * $sheen * (1.0 - cover)) * dry;',
    ],
    [
      'vec3f(max(max(sh * (1.0 - moss * 0.5), 0.35 * shade), kept.x) * dry,',
      'vec3f(1.0 - (1.0 - max(max(sh * (1.0 - moss * 0.5), 0.35 * shade), kept.x * (1.0 - 0.4 * $soft)) * dry) * (1.0 - saturate(mix($hsun, $sun, wg) + $landsun * hfC)),',
    ],
  ]);
  if (V.cheap > 0.5)
    E.group([
      [
        'if (pk > 0.01) {',
        'if (pk > 0.01) { let hfZ = -srfNaveFloorH(l, w, tk, rimmed && min(e0.x, e0.y) < 0.05); l = nfL - (toL * si.v.xz) / max(si.v.y, 0.22) * pk * (min(hfZ, 0.012) - 0.0018); }\n      if (false) {',
      ],
      [
        'if (kR > 0.0 && mid > 0.0 && dry > 0.05) {',
        'if (kR > 0.0 && mid > 0.0 && dry > 0.05 && sunShadowCheap(si.wp + vec3f(0.0, 0.1, 0.0)) > 0.0) {',
      ],
      [
        'for (var i = 1; i <= 4; i++) { let r = f32(i * i) / 16.0 * 0.01;',
        'for (var i = 1; i <= 2; i++) { let r = select(0.002, 0.007, i == 2);',
      ],
    ]);
  return H.s + E.s + src.slice(i1) + decl(V, live) + floorHelp();
}

export function fitCurb(src, V, live, miss) {
  const E = new Edits(src, 'curb', miss);
  E.swap(
    'sh *= 1.0 - moss * 0.6;\n  } else if',
    'sh *= 1.0 - moss * 0.6;\n    c *= mix(1.0, $curb, 1.0 - 0.5 * moss); sh = 1.0 - (1.0 - sh) * (1.0 - saturate($sun));\n  } else if',
  );
  return E.n ? E.s + decl(V, live) : null;
}

export function fitStone(src, V, live, miss) {
  const E = new Edits(src, 'stone', miss);
  if (!src.includes('let nsFont =')) return null;
  E.swap(
    'let base = mix(vc, vec3f(luma(vc)), 0.4) * 0.62',
    'let base = mix(vc, vec3f(luma(vc)), 0.4 * (1.0 - saturate($warm))) * mix(vec3f(1.0), vec3f(1.08, 1.0, 0.86), $warm) * 0.62',
  );
  E.swap(
    'c = mix(c, vec3f(luma(c)) * 1.05, arr * 0.3 * min(formK, 1.0));',
    'c = mix(c, vec3f(luma(c)) * 1.05, arr * 0.3 * min(formK, 1.0) * select(1.0, 1.0 - 0.8 * saturate($warm), nsFont));',
  );
  E.group([
    [
      'c *= mix(1.0, gain, k1);',
      'c *= mix(1.0, gain, k1);\nif (nsFont) { c *= mix(1.0, $lift, mix(0.5, 1.0, smoothstep(0.5, 1.4, nsP.y))); }',
    ],
    [
      'c *= mix(vec3f(1.0), select(vec3f(0.52, 0.50, 0.46), vec3f(0.56, 0.52, 0.46), saDoor), saturate(grime));',
      'if (nsFont) { grime *= mix(1.0, $grime, smoothstep(0.9, 1.8, nsP.y)); stain *= mix(1.0, $grime, smoothstep(1.8, 2.2, nsP.y)); }\nc *= mix(vec3f(1.0), select(vec3f(0.52, 0.50, 0.46), vec3f(0.56, 0.52, 0.46), saDoor), saturate(grime));',
    ],
    [
      'alb = mix(alb, c, ns1);',
      'if (nsFont) { c *= mix(vec3f(1.0), vec3f(1.04, 1.0, 0.93), $warm * (1.0 - alg)); }\nalb = mix(alb, c, ns1);',
    ],
  ]);
  E.swap(
    'c *= 1.0 - 0.25 * upw * k1 * (0.5 + thr);',
    'c *= 1.0 - 0.25 * upw * k1 * (0.5 + thr) * select(1.0, $grime, nsFont);',
  );
  return E.n ? E.s + decl(V, live) : null;
}

export function fitRock(src, V, live, miss) {
  if (!src.includes('let nrK =')) return null;
  const E = new Edits(src, 'rock', miss);
  E.swap(
    'alb *= 1.0 - 0.25 * nrBand - 0.08 * dampz;',
    'alb *= max(1.0 - (0.25 * nrBand + 0.08 * dampz) * (1.0 + 0.6 * $rock), 0.3);',
  );
  E.swap(
    'let amt = saturate((topn * (0.25 + 0.35 * own2 + 0.5 * moss) + moss * 0.15 - 0.05) * kM',
    'let amt = saturate((topn * (0.25 + 0.35 * own2 + 0.5 * moss) + moss * 0.15 - 0.05) * kM * (1.0 + 0.4 * $rock)',
  );
  E.swap(
    'alb *= 1.0 + 0.08 * k1;',
    'alb *= (1.0 + 0.08 * k1) * mix(vec3f(1.0), vec3f(1.05, 1.0, 0.93), saturate($rock) * k1);',
  );
  return E.n ? E.s + decl(V, live) : null;
}

export function spanOf(k, src) {
  const cut = (a, b) => {
    const i = src.indexOf(a);
    if (i < 0) return src;
    const j = b ? src.indexOf(b, i) : -1;
    return src.slice(i, j < 0 ? src.length : j);
  };
  const s =
    k === 'pave'
      ? cut('fn srfNaveFloor', '} else if (p.y < ')
      : k === 'stone'
        ? cut('let nsK =', 'alb = mix(alb, c, ns1);')
        : k === 'rock'
          ? cut('let nrK =', 's.aux = srfNaveStoneAux')
          : src;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16);
}
const KNOWN = { pave: '990ff237', nave_floor: 'f378cabb', stone: '69921158', rock: '77306885' };

async function compiles(engine, m, wgsl) {
  const r = engine.renderer,
    d = engine.device || r?.device;
  if (!d || !r?._srcOf) return false;
  const [{ COMMON_WGSL }, { SURFACE_WGSL }] = await Promise.all([
    import('../../../engine/shaders/common.js'),
    import('../../../engine/shaders/surface.js'),
  ]);
  let code =
    'diagnostic(off, derivative_uniformity);\n' +
    COMMON_WGSL +
    SURFACE_WGSL.replace('//__MATERIAL__', () => r._srcOf({ ...m, wgsl }));
  if (m.shadeWgsl)
    code = code
      .replace('struct FOut', () => m.shadeWgsl + '\nstruct FOut')
      .replace('let c = shade(si, s);', 'let c = xShade(si, s);');
  d.pushErrorScope('validation');
  const mod = d.createShaderModule({ code, label: 'hrsurface-fit' });
  const scope = d.popErrorScope();
  const info = await mod.getCompilationInfo();
  await scope;
  return !info.messages.some((x) => x.type === 'error');
}

export async function applyFit(M, engine) {
  try {
    await fitAll(M, engine);
  } catch (e) {
    console.warn('heir.surface fit skipped: ' + e);
  }
}
async function fitAll(M, engine) {
  const t = engine.options?.tune || {};
  if (t.hrfit === 0 || !engine.naveK) return;
  const V = { ...LOOK };
  for (const n of NAMES) if (t['hrfit_' + n] != null) V[n] = +t['hrfit_' + n];
  const live = !!t.hrfitlive,
    miss = [],
    done = [];
  const r = engine.srf?.r;
  if (live && r?.srfSet) {
    const set = (o = {}) => NAMES.forEach((n, i) => r.srfSet(SLOT + i, o[n] ?? V[n]));
    set();
    engine.heirFit = { set, miss, done };
  } else engine.heirFit = { miss, done };
  const spans = (engine.heirFit.spans = {}),
    orig = (engine.heirFit.orig = {});
  await Promise.all(
    [
      ['pave', fitFloor],
      ['nave_floor', fitCurb],
      ['stone', fitStone],
      ['rock', fitRock],
    ].map(async ([k, fn]) => {
      if (typeof M[k]?.wgsl !== 'string') return;
      try {
        const w = fn(M[k].wgsl, V, live, miss);
        if (!w) return;
        spans[k] = spanOf(k, M[k].wgsl);
        if ((spans[k] !== KNOWN[k] || t.hrfitcheck) && !(await compiles(engine, M[k], w))) {
          miss.push(`${k}: edited shader does not compile`);
          return;
        }
        orig[k] = M[k].wgsl;
        M[k] = { ...M[k], wgsl: w };
        done.push(k);
      } catch (e) {
        miss.push(`${k}: ${e.message || e}`);
      }
    }),
  );
  if (miss.length) (engine.loadLog ||= []).push('heir.surface fit skipped: ' + miss.join('; '));
  await applyGround(M, engine, (e, m, w, k) =>
    spans[k] === KNOWN[k] && !t.hrfitcheck && !miss.length ? true : compiles(e, m, w),
  );
}
