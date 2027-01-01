import { wrapB } from '../bkit.js';
import { field, FIELD_HOOK, MAT_HELP, body, FILM } from './clayA-wgsl.js';
import { rebuild, footing } from './clayA-mesh.js';

const GAIN = 'vec3f(1.02, 1.03, 1.03)';
function sub(s, a, b) {
  if (!s.includes(a)) throw new Error('clayA: anchor missing: ' + a.slice(0, 50));
  return s.replace(a, () => b);
}
const opt = (s, a, b) => (s.includes(a) ? s.replace(a, () => b) : s);

function pave(src, help) {
  let s = src;
  s = sub(s, 'let W4 = fwFloor(wp, si.extra, fclay, ffar);', 'let W4 = srfClayAFloor(wp, si.extra, fclay, ffar, fpx);');
  s = sub(
    s,
    'alb = mix(alb, wetAlbedo(alb, 0.5 + 0.3 * fclay), max(fdamp * LB.y - wet * 0.8, 0.0));',
    `var caW = wetAlbedo(alb, 0.5 + 0.3 * fclay);
    if (srfClayAOn > 0.0) { let caP = luma(srfClayAWet(alb, srfClayAS.por, 1.0)) / max(luma(srfClayAWet(alb, 0.5, 1.0)), 1e-4); caW *= mix(1.0, clamp(caP, 0.8, 1.25), srfClayAOn); }
    alb = mix(alb, caW, max(fdamp * LB.y - wet * 0.8, 0.0));`,
  );
  s = sub(
    s,
    'alb *= mix(0.88, 1.0, fdamp) * (1.0 - mix(0.45, 0.65, fclay) * fpool);',
    'alb *= mix(0.88, 1.0, fdamp) * (1.0 - mix(mix(0.45, 0.65, fclay) * fpool, max((0.35 * fpool + 0.3 * srfClayAS.hide * (1.0 - mk)), max(mix(0.12, 0.42, srfClayAS.near), 0.12 + 0.5 * saturate(wet * 2.5 + srfClayAS.B.y)) * srfClayAS.was * (1.0 - mk)), srfClayAOn));',
  );
  s = sub(
    s,
    'let dry = max(rough, 0.62);',
    'let caSkin = mix(skin, skin * mix(0.8, 1.0, max(smoothstep(-10.0, -1.0, srfClayAS.depth), srfClayAS.near)), srfClayAOn);\n    let dry = max(rough, 0.62);',
  );
  s = sub(s, 'skin * saturate(LB.x * 1.6)', 'caSkin * saturate(LB.x * 1.6)');
  s = sub(s, 's.model = vec4f(skin, fpool, 0.0, 5.0);', 's.model = vec4f(caSkin, fpool, 0.0, 5.0);');
  s = sub(
    s,
    'rough = mix(rough, 0.3, fpool);',
    'let caU = mix(fpool, srfClayAS.hide * (1.0 - mk), srfClayAOn);\n    rough = mix(rough, 0.3, caU);',
  );
  s = opt(s, '* 0.5), fpool * (0.9 - 0.3 * pP)));', '* 0.5), caU * (0.9 - 0.3 * pP)));');
  s = sub(
    s,
    'let amt = fcK * top',
    `let wearQ = mix(wearP, mix(wearP * 0.7, 1.0, smoothstep(0.4, 0.9, srfClayAS.A.y + (hA.z - 0.5) * 0.3) * 0.35), srfClayAOn * (1.0 - srfClayAS.near));
    let soilQ = mix(soilP, max(soilP * (1.0 - 0.5 * srfClayAS.A.y), smoothstep(0.1, 0.5, srfClayAS.A.z)), srfClayAOn * (1.0 - srfClayAS.near));
    let amt = fcK * top`,
  );
  s = sub(
    s,
    'let dryK = 1.0 - 0.3 * pool;',
    'let caH = mix(pool, srfClayAS.hide, srfClayAOn); let dryK = 1.0 - (0.3 + 0.2 * srfClayAOn) * caH;',
  );
  const i = s.indexOf('let amt = fcK * top'),
    j = s.indexOf('fsSp = clamp', i),
    k = s.indexOf('\n', j);
  let mid = s
    .slice(i, k)
    .replace(/\bwearP\b/g, 'wearQ')
    .replace(/\bsoilP\b/g, 'soilQ');
  mid = opt(
    mid,
    'c *= 1.0 - 0.5 * joint * min(fcK, 1.3) * (1.0 - 0.2 * pool);',
    'c *= 1.0 - 0.5 * joint * min(fcK, 1.3) * (1.0 - (0.2 + 0.25 * srfClayAOn) * caH) * max(1.0 - srfClayAOn * (1.0 - srfClayAS.near) * (0.2 + 0.25 * srfClayAS.was) - 0.4 * srfClayAOn * srfClayAS.soft, 0.15);',
  );
  mid = opt(
    mid,
    'let rel = amt * (1.0 - pool);',
    'let rel = amt * (1.0 - caH) * max(1.0 - srfClayAOn * (1.0 - srfClayAS.near) * (0.1 + 0.3 * srfClayAS.was) - 0.35 * srfClayAOn * srfClayAS.soft, 0.2) * (1.0 + 0.25 * srfClayAS.near);',
  );
  mid = opt(
    mid,
    'let joint = max(j2.x, j2.y) * saturate(0.8 + nzB.z * 1.5 + (hA.z - 0.5) * 0.5);',
    'let caS = saturate(srfClayAOn * srfClayAS.soft); let joint = max(j2.x, j2.y) * saturate(0.8 + nzB.z * (1.5 + 1.5 * caS) + (hA.z - 0.5) * (0.5 + 0.8 * caS));',
  );
  mid = opt(
    mid,
    'lit * 0.25 - 0.2 * joint * min(fcK, 1.3)',
    '(lit * 0.25 - 0.2 * joint * min(fcK, 1.3)) * (1.0 - 0.6 * caS)',
  );
  mid = opt(mid, '(hB.xy - 0.5) * 0.09 * fcK', '(hB.xy - 0.5) * 0.09 * (1.0 - 0.5 * caS) * fcK');
  s = s.slice(0, i) + mid + s.slice(k);
  return s + help + FIELD_HOOK;
}

function film(src, help, L) {
  let s = sub(src, 'fn transparentShade(si: SurfaceIn) -> vec4f {', 'fn srfClayAPrevT(si: SurfaceIn) -> vec4f {');
  return (
    s +
    help +
    FILM(L) +
    `
fn transparentShade(si: SurfaceIn) -> vec4f {
  let k = srfClayAStr();
  if (k > 0.0 && fwClay(si.wp) > 0.5) {
    let c = srfClayAFilm(si); if (k >= 1.0) { return c; }
    return mix(srfClayAPrevT(si), c, k);
  }
  return srfClayAPrevT(si);
}`
  );
}

export default {
  textures: [{ name: 'clayA', h: 'clayA-h.png', m: 'clayA-m.png', gain: 1, cav: 1 }],
  materials(M, { engine, tex, K, tune }) {
    const L = tex.clayA;
    if (L == null || !M.pave?.wgsl) return;
    const help = K.wgsl + field(L);
    const m = { ...M.pave, wgsl: pave(M.pave.wgsl, help + MAT_HELP) };
    M.pave = wrapB(m, body(GAIN), '', 'srfClayA');
    const add = engine.addObject;
    engine.addObject = (o) => {
      if (o?.name === 'puddles' && o.material?.wgsl?.includes('fn srfRefl(')) {
        try {
          o = { ...o, material: { ...o.material, wgsl: film(o.material.wgsl, help, L) } };
        } catch (e) {
          console.error('clayA film: ' + e);
          if (tune?.strict) throw e;
        }
      }
      return add(o);
    };
  },
  late(parts, { engine }) {
    let held = null;
    return parts.map((p) => {
      if (p.mat !== 'pave' || p.instances || !p.geometry?.extra || !/wing/.test(p.name || '')) return p;
      const r = rebuild(p.geometry, (held ||= footing(parts)));
      if (!r) return p;
      const { perf, ...rest } = p;
      const F = engine?.paveA?.film;
      if (F?.has?.(p.geometry)) {
        F.set(r.geometry, F.get(p.geometry));
        F.delete(p.geometry);
      }
      return { ...rest, geometry: r.geometry };
    });
  },
};
