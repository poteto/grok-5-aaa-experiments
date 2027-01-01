import { wrapB, f4, loadTex } from '../bkit.js';
import { MAP } from './soilA-data.js';
import { ATLAS } from './soilA-atlas.js';
import { FM } from '../floor-map.js';
import { assemble } from './soilA-gen.js';
import { fit, clearSites } from './soilA-fit.js';
import { SITES } from '../../../layout.js';
import { GEN_OWNER } from './gens.js';
const SIBLING = /^(pave|clay|brick|stone|rock|bark|iron|wood|glass|soil|dress|misc)[A-C]-/;

const TIER = 1;

const CELL = /* wgsl */ `
fn srfSoilACell(si: SurfaceIn) -> vec2f {
  let c = floor(si.extra.w + 0.5) + floor(si.iparams.x);
  let g = vec2f(${ATLAS.cols}.0, ${ATLAS.rows}.0);
  let o = vec2f(c % g.x, floor(c / g.x));
  return (o + ${f4(ATLAS.pad)} + clamp(si.uv, vec2f(0.0), vec2f(1.0)) * ${f4(1 - 2 * ATLAS.pad)}) / g;
}`;
const ALPHA =
  CELL.replace('srfSoilACell', 'srfSoilACellA') +
  /* wgsl */ `
fn materialAlpha(si: SurfaceIn) -> f32 {
  if (si.extra.w > 30.5) { return 1.0; }
  let uv = srfSoilACellA(si); let k = vec2f(1.0 / ${ATLAS.cols}.0, 1.0 / ${ATLAS.rows}.0);
  let dx = dpdx(si.uv) * k; let dy = dpdy(si.uv) * k;
  let lod = log2(max(max(length(dx), length(dy)) * 1024.0, 1.0));
  return textureSampleGrad(matTex0, anisoSamp, uv, dx, dy).a * (1.0 + 0.06 * lod);
}`;

const LITTER =
  CELL +
  /* wgsl */ `
fn srfSoilAEon(n: vec3f, v: vec3f, r: f32) -> f32 {
  let L = F.sunDir.xyz; let mi = max(dot(n, L), 0.05); let mo = max(dot(n, v), 0.05);
  let s = dot(L, v) - mi * mo; let st = select(s, s / max(mi, mo), s > 0.0);
  let A = 1.0 / (1.0 + 0.287793 * r);
  return clamp(A * (1.0 + r * st) * (1.0 + 0.12 * r), 0.75, 1.3);
}
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let kf = floor(si.extra.x + 0.01); let kind = i32(kf);
  let seed = fract(fract(si.iparams.x) + si.extra.y);
  let h1 = fract(seed * 7.31); let h2 = fract(seed * 13.17 + 0.3); let h3 = fract(seed * 29.7 + 0.1);
  let dec = saturate((si.extra.x - kf) / 0.95 + si.iparams.y + (h3 - 0.5) * 0.15 + srfSoilAD(5));
  let wet = saturate(si.extra.z + si.iparams.z);
  let iao = select(1.0, si.iparams.w, si.iparams.w > 0.0);
  let uv = srfSoilACell(si); let ck = vec2f(1.0 / ${ATLAS.cols}.0, 1.0 / ${ATLAS.rows}.0);
  let dx = dpdx(si.uv) * ck; let dy = dpdy(si.uv) * ck;
  let T = textureSampleGrad(matTex0, anisoSamp, uv, dx, dy);
  let Nm = textureSampleGrad(matTex1, anisoSamp, uv, dx, dy);
  let lod = log2(max(max(length(dx), length(dy)) * 1024.0, 1.0));
  var alb = si.col.rgb; var rough = 0.75; var spec = 0.25; var film = -0.7; var n = si.n; var tn = vec3f(0.0, 0.0, 1.0);
  let tone = T.r * 2.0; let vein = Nm.b;

  if (kind >= 4 && kind <= 6) {
    let q = si.wp.xz * 40.0 + si.wp.y * 23.0 + h1 * 9.0;
    let g = vnoise(q) * 0.6 + vnoise(q * 3.1) * 0.4;
    alb *= (0.75 + 0.5 * h1) * (0.7 + 0.6 * g);
    if (kind < 6) { alb = mix(alb, vec3f(luma(alb)) * 1.15, 0.3 * h2); }
    rough = 0.88; spec = 0.2; film = -0.8;
  } else if (kind == 3) {
    let t = dec * 0.9 + (T.b - 0.5) * 0.9 - 0.05;
    alb = mix(alb, vec3f(luma(alb)), 0.25) * (0.75 + 0.35 * h1) * tone;
    alb = mix(alb, vec3f(0.15, 0.085, 0.06) * tone, smoothstep(0.4, 0.9, t) * 0.8);
    rough = 0.6; tn = vec3f(-(Nm.xy - 0.5) * 0.8, 1.0);
  } else {
    let base = alb * (0.68 + 0.64 * h1);
    var hue = mix(vec3f(1.08, 0.9, 0.86), vec3f(1.05, 1.04, 0.86), h2);
    hue = mix(hue, vec3f(0.95, 0.98, 1.1), smoothstep(0.75, 0.95, fract(seed * 3.77)) * 0.7);
    let dry = base * hue * mix(vec3f(0.98, 1.0, 1.05), vec3f(1.06, 0.97, 0.9), T.g);
    let fresh = dry * vec3f(1.12, 1.1, 0.8);
    let old = dry * vec3f(0.55, 0.5, 0.52);
    let t = dec * 1.1 + (T.b - 0.5) * 1.1 + 0.05;
    alb = mix(fresh, dry, smoothstep(0.05, 0.3, t));
    alb = mix(alb, old, smoothstep(0.7, 1.15, t));
    alb *= max(1.0 + (tone - 1.0) * 1.3, 0.3);
    alb = mix(alb, alb * 1.25 + 0.01, vein * 0.35);
    if (!si.front) { alb = mix(alb, vec3f(luma(alb)), 0.15) * 1.08; }
    rough = mix(0.6, 0.85, smoothstep(0.1, 0.6, dec)) + (0.5 - T.r) * 0.3;
    tn = vec3f(-(Nm.xy - 0.5) * 2.0 * (0.9 + srfSoilAD(6)), 1.0);
  }
  n = applyTangentNormal(si.n, si.wp, si.uv, tn);
  let w = wet * (0.6 + 0.4 * T.g);
  alb = mix(alb, wetAlbedo(alb, 0.5), w * 0.6);
  rough = mix(rough, 0.45, w * 0.6);
  film = mix(film, -0.35, w);

  let gain = 1.55 + srfSoilAD(1); let satK = 1.0 + srfSoilAD(2);
  alb = max(mix(vec3f(luma(alb)), alb, satK), vec3f(0.0)) * gain;
  s.n = n;
  s.albedo = alb * mix(1.0, srfSoilAEon(n, si.v, 0.6), 0.5);
  s.roughness = clamp(rough, 0.3, 1.0); s.specular = spec; s.ao = si.col.a * iao;
  s.alpha = select(T.a * (1.0 + 0.06 * lod), 1.0, si.extra.w > 30.5);
  s.model = vec4f(0.0, 0.0, film, 6.0);
  s.aux = vec4f((1.0 - si.col.a) * 0.5, 0.0, -0.4 * (1.0 - w), 2.0);
  return s;
}`;

const T5 = (+MAP.t).toFixed(5);
const mapLib = (L) => /* wgsl */ `
fn srfSoilAMap(p: vec2f, fp: f32) -> vec3f {
  let second = p.y >= ${f4(MAP.zs)};
  let o = select(vec2f(${f4(MAP.x[0])}, ${f4(MAP.z[0])}), vec2f(${f4(MAP.x[1])}, ${f4(MAP.z[1])}), second);
  let t = (p - o) / ${T5};
  if (t.x < 1.0 || t.y < 1.0 || t.x > 511.0 || t.y > 1023.0) { return vec3f(0.0); }
  return srfLod((t + vec2f(select(0.0, 512.0, second), 0.0)) / 1024.0, ${L + 1}, min(log2(max(fp / ${T5}, 1.0)), 3.0)).rgb;
}
`;

const PAVE = (L) => /* wgsl */ `
let saFp = length(fwidth(si.wp));
let saK = saturate(srfSoilAK() * (1.0 + srfSoilAD(3)));
if (saFp > 0.0 && saK > 0.0 && si.n.y > 0.5) {
  let M3 = srfSoilAMap(si.wp.xz, saFp);
  if (M3.x + M3.y + M3.z > 0.01) {
    let nz = tnoise4(si.wp.xz * 2.3 + 0.4) - 0.5;
    s.albedo *= mix(vec3f(1.0), vec3f(0.8, 0.76, 0.7), saturate(M3.z * (0.8 + nz.z)) * saK * 0.6);
    var cov = 0.0;
    if (M3.y > 0.02) {
      let cr = srfLod(si.wp.xz * 2.2 + nz.xy * 0.15, ${L}, log2(max(saFp * 2250.0, 1.0)));
      let fine = srfLod(si.wp.zx * 6.1 + 0.3, ${L}, log2(max(saFp * 6250.0, 1.0)));
      let fl = textureSampleLevel(srfFloorTex, linSamp, (si.wp.xz - vec2f(${f4(FM.x0)}, ${f4(FM.z0)})) / vec2f(${f4(Math.ceil((FM.x1 - FM.x0) / FM.c) * FM.c)}, ${f4(Math.ceil((FM.z1 - FM.z0) / FM.c) * FM.c)}), 0.0);
      let grain = cr.z * 0.55 + fine.z * 0.45;
      cov = saturate((M3.y * 1.25 - 0.62 + (grain - 0.5) * 1.7 + nz.x * 0.5 + (1.0 - smoothstep(0.0, 0.25, fl.g)) * 0.35) * 4.0) * saK;
      s.albedo = mix(s.albedo, vec3f(0.05, 0.037, 0.027) * (0.45 + 1.1 * grain) * (0.6 + 0.65 * cr.w) * (1.0 + nz.y * 0.5), cov * 0.95);
      let g = (cr.xy - 0.5) * 2.4 + (fine.yx - 0.5) * 1.6;
      s.n = norm_safe(mix(s.n, norm_safe(si.n - vec3f(g.x, 0.0, g.y)), cov));
      s.roughness = mix(s.roughness, 0.92, cov);
    }
    let sh = saturate(M3.x * saK);
    s.ao *= 1.0 - 0.6 * sh;
    srfAdd(&s, 0.45 * sh, 0.0, -0.7 * max(sh, cov));
    if (s.model.w == 5.0) { s.model.x *= 1.0 - max(cov, sh); }
  }
}`;

const mine = (p) => p.meta && p.meta.soilA;

export default {
  textures: [{ name: 'soilA', h: 'soilA-crumb.jpg', m: 'soilA-map.jpg', gain: 5, cav: 1.4 }],
  materials(M, { K, engine, tex }) {
    const m = (M.soilAMat = {
      kind: 'custom',
      name: 'soilAMat',
      wgsl: K.wgsl + LITTER,
      alphaWgsl: ALPHA,
      alphaTest: 0.5,
      tex0: M.matte?.tex0,
      tex1: M.matte?.tex0,
      doubleSided: true,
      translucentShadow: false,
      noGI: true,
      noMerge: true,
    });
    engine.soilATex = Promise.all([
      loadTex(engine.device, 'soilA-leaf.jpg', { alpha: 'soilA-leafa.jpg' }),
      loadTex(engine.device, 'soilA-leafn.jpg'),
    ]).then(
      ([a, b]) => {
        m.tex0 = a;
        m.tex1 = b;
        return true;
      },
      (e) => {
        console.warn('soilA: ' + e);
        return false;
      },
    );
    if (tex.soilA == null) return;
    if (M.pave) M.pave = wrapB(M.pave, PAVE(tex.soilA), K.wgsl + mapLib(tex.soilA), 'srfSoilA');
  },
  prepare(parts, { engine }) {
    const held = parts.filter(mine);
    engine.soilA = { held, others: parts.filter((p) => GEN_OWNER[p.gen] && GEN_OWNER[p.gen] !== 'soilA') };
    return parts.filter((p) => !mine(p));
  },
  async late(parts, { engine, tune }) {
    const S = engine.soilA;
    if (!S || !engine.mats?.soilAMat || !(await engine.soilATex)) return parts;
    const tier = TIER + (tune.soilA_d || 0),
      all = !!tune.soilA_all;
    let add = S.held.filter((p) => all || p.meta.tier <= tier);
    const carry = S.held.find((p) => p.soilACarry)?.soilACarry;
    if (carry) {
      const { D, protos } = carry,
        items = clearSites(
          D.items.filter((it) => all || it.tier <= tier),
          SITES,
        );
      const others = S.others.filter((p) => !(/-more-/.test(p.name || '') && !tune[GEN_OWNER[p.gen] + '_full']));
      const isNew = (p) => (GEN_OWNER[p.gen] && GEN_OWNER[p.gen] !== 'soilA') || SIBLING.test(p.name || '');
      let res = { items };
      if (tune.soilA_fit !== 0)
        try {
          res = fit(items, parts, others, isNew);
          S.stats = res.stats;
        } catch (e) {
          console.warn('soilA fit: ' + e);
        }
      add = assemble({ ...D, all: D.items, items: res.items }, protos, { split: all, fit: res.H ? res : null });
    }
    S.held = S.others = null;
    S.tier = tier;
    return parts.concat(add.map((p) => (p.meta.soilA === 1 ? { ...p, mat: 'soilAMat' } : p)));
  },
  object(p, o) {
    if (mine(p)) {
      o.noGI = true;
      o.soilATier = p.meta.tier;
      o.soilAKind = p.meta.soilA;
    }
    return o;
  },
  build({ engine, r, K, tune }) {
    const S = engine.soilA;
    if (!S) return null;
    const objs = r.objects.filter((o) => o.soilAKind);
    let last = '';
    return {
      update() {
        const d = K.get(0),
          hide = K.get(4) > 0.5,
          off = K.get(-1) < -0.5,
          key = [d, hide, off].join();
        if (key === last) return;
        last = key;
        for (const o of objs)
          o.visible = !off && (!tune.soilA_all || o.soilATier <= S.tier + d) && !(hide && o.soilAKind === 2);
      },
    };
  },
};
