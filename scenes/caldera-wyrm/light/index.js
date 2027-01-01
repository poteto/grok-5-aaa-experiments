import { makeKeylight } from './keylight.js';

import { compileBake, bakeGrid, SURGE_WGSL, sliced } from './bake.js';
import { makeCache, cacheWgsl } from './cache.js';
import { bakeSun, bakeForm, formMaps, sunMaps, sunWgsl } from './sun.js';
import { skyGen, SKY_W, SKY_H } from './sky.js';
import { shadeWgsl, surfaceWgsl, NU, FIELDS } from './shade.js';
import * as HZ from './haze.js';
import { aoWgsl, aoBlur, compWgsl, AO_GROUP } from './composite.js';
import * as MD from './media.js';
import * as CT from './contact.js';
import { LOOK } from './look.js';
import { postShaders } from './post.js';
import * as AT from './atmo.js';
import { ventLight, ERUPT_WGSL } from '../fx/eruption.js';
const dirOf = (el, az) => {
  const e = (el * Math.PI) / 180,
    a = (az * Math.PI) / 180;
  return [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)];
};
const SUN = dirOf(LOOK.el, LOOK.az);
export const config = {
  sun: SUN,
  sunColor: LOOK.sunColor,
  skyColor: LOOK.skyColor,
  exposure: 1.0,
  timeOfDay: 'dusk',
  sharedSurge: true,
  groundedDebris: true,
  trueEmission: true,
};

const DEF = {
  lava: [6, 0, 30],
  air: [4, 0, 30],
  bounce: [1.5, 0, 6],
  soft: [0.6, 0, 4],
  glow: [4, 0, 20],
  sky: [1, 0.2, 3],
  shape: [0.8, 0, 2],
  airSoft: [2.2, 0, 6],
  sun: [1, 0, 4],
  csky: [1.2, 0, 6],
  msun: [0.5, 0, 2],
  trim: [0.06, 0, 1],
  focus: [0.6, 0, 1],
  trans: [1, 0, 4],
  contact: [1, 0, 2],
  emit: [1, 0, 6],
  vent: [0.25, 0, 2],
  haze: [1, 0, 4],
  mist: [1, 0, 4],
  shafts: [0.35, 0, 5],
  glare: [0.04, 0, 0.4],
  contrast: [1.0, 0.7, 1.4],
  sat: [0.92, 0.5, 1.5],
  blurScale: [1, 0, 8],
  motion: [1, 0, 3],
  exposure: [1, 0.3, 3],
  debug: [0, 0, 2],
  hold: [0.4, 0, 1],
  ramp: [0.8, 0, 1],
  ramp0: [-0.5, -3, 4],
  colsun: [0.75, 0, 2],
  clava: [1.8, 0, 8],
  form: [1, 0, 2],
  relief: [1, 0, 2],
  csel: [0.008, 0.0005, 0.1],
  core: [0, 0, 1],
  gsun: [0.75, 0, 3.5],
  low: [0.6, 0, 1.5],
  fume: [0.5, 0, 1],
  cloud: [0.5, 0, 1],
  csun: [1, 0, 3],
  sheen: [1, 0, 4],
  depth: [1, 0, 4],
  split: [1, 0, 2],
  bloom: [1, 0, 4],
  stage: [0.9, 0, 1.5],
  band0: [120, -200, 2000],
  band1: [560, 0, 4000],
  veilc: [1, 0, 4],
  ctr: [1, 0, 6],
  spill: [1, 0, 6],
  high: [1.25, 0, 2.5],
  afwd: [0.15, 0, 2],
  encl: [0.6, 0, 2],
  ease: [2, 0, 10],
  ashade: [0.3, 0, 1],
  mglow: [0.35, 0, 2],
  gfill: [1, 0, 5],
  nfill: [0, 0, 4],
  body: [0, 0, 1],
  toeo: [0.03, 0.02, 0.15],
  key: [-3.6, -8, 0],
  adapt: [0, 0, 1],
  ltint: [1, 0, 3],
  toe: [0.002, 0, 0.02],
  touch: [1, 0, 1.5],
  cshape: [1, 0, 1.5],
  cbounce: [1, 0, 3],
  wingresp: [1, 0, 1],
  holdfill: [0.8, 0, 1],
  airmix: [0.5, 0, 1],
  airwarm: [0.3, 0, 2],
  massk: [0.5, 0, 2],
  oren: [0.5, 0, 2],
  crim: [0.5, 0, 2],
  cspec: [1, 0, 3],
  aoK: [1, 0, 2],
  shK: [0.6, 0, 1],
  clar: [0.3, -1, 2],
  vig: [0.35, 0, 1.5],
  grain: [0.008, 0, 0.05],
  sharp: [0.25, 0, 1],
  wb: [0, -1, 1],
  vibr: [0, -1, 1],
  shad: [0, -1, 1],
  hil: [0, -1, 1],
  warmg: [0, 0, 2],
  lin: [0, 0, 1],
  cwb: [0, 0, 1],
  nwb: [0, 0, 1],
  rimsh: [0, 0, 0.3],
  farg: [1, 0.3, 2],
};
for (const k in LOOK.def) DEF[k][0] = LOOK.def[k];
export const params = Object.fromEntries(
  Object.entries(DEF).map(([k, [value, min, max]]) => ['light.' + k, { value, min, max }]),
);
for (const [k, [value, min, max]] of Object.entries(AT.ADEF))
  params['atmo.' + k] = { value: LOOK.atmo?.[k] ?? value, min, max };
const prm = (f, k) => f?.params?.['light.' + k] ?? DEF[k][0];

function inView(cam, A) {
  const v = [A.c[0] - cam.eye[0], A.y - cam.eye[1], A.c[1] - cam.eye[2]],
    R = A.size * 0.71 + 16,
    dot = (a) => v[0] * a[0] + v[1] * a[1] + v[2] * a[2];
  const z = dot(cam.f);
  if (z < -R) return false;
  for (const ax of [cam.r, cam.u]) {
    const t = Math.hypot(...ax);
    if (Math.abs(dot(ax)) / t - z * t > R * Math.hypot(1, t)) return false;
  }
  return true;
}

function lavaBox(W) {
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  const L = W.layers.lava,
    n = W.n,
    e = W.extent;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++)
      if (L[j * n + i] > 0.3) {
        const x = ((i + 0.5) / n - 0.5) * e,
          z = ((j + 0.5) / n - 0.5) * e;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
  if (x0 > x1) {
    x0 = W.vent[0] - 300;
    x1 = x0 + 600;
    z0 = W.vent[2] - 300;
    z1 = z0 + 600;
  }
  return { c: [Math.round((x0 + x1) / 2), Math.round((z0 + z1) / 2)], size: Math.max(x1 - x0, z1 - z0) };
}
export async function init(E) {
  const { g, W, device } = E,
    core = E.wgsl(),
    sb = E.wgsl('surfaceBake'),
    SUNW = sunWgsl(E.film?.perch?.position || W.perch?.position || [0, 0, 0]);
  const has = (src, n) => new RegExp(`fn\\s+${n}\\s*\\(`).test(src);
  const hfn = has(sb, 'worldOccluder') ? 'worldOccluder' : 'worldHeightCoarse';
  const hm = E.world.heightMap,
    fm = E.world.farMap;
  const main = { c: hm?.center || [0, 0], size: hm?.size || W.extent },
    far = fm ? { c: fm.center, size: fm.size } : { c: [0, 0], size: 40960 };
  let media = '';
  if (E.fx?.wgsl) {
    try {
      media = E.wgsl('media');
    } catch {
      media = E.fx.wgsl;
    }
  }
  const fxExt = has(media, 'fxExtinction'),
    fxVis = has(media, 'fxSunVisibility');
  const hasVol = has(media, 'fxMedium') && !E.fx.column && !fxExt && !fxVis;
  const postP = Promise.all(
    Object.entries(postShaders(core, E.perf?.features?.motion)).map(async ([k, c]) => [
      k,
      await E.compute('post.' + k, c),
    ]),
  );
  const intP = E.compute('hazeInt', HZ.integrateWgsl(core)),
    skyP = E.compute('sky', skyGen(core, { ...LOOK.sky, dir: SUN }));
  [postP, intP, skyP].forEach((p) => p.catch(() => {}));
  const box = lavaBox(W),
    opt = E.ctx.options?.lightBake || {};
  const lava = has(sb, 'worldLava')
    ? 'fn l_lava(xz: vec2f) -> vec2f { let l = worldLava(xz); return vec2f(l.x, l.z); }'
    : 'fn l_lava(xz: vec2f) -> vec2f { let l = worldLayers(xz); return vec2f(l.lavaDist, l.flowS); }';
  const probeP =
    /fn\s+surfaceEmissionMean\s*\(/.test(sb) || E.materials.emissionIncludesCoverage !== undefined
      ? Promise.resolve(null)
      : E.compute(
          'probeCov',
          sb +
            lava +
            `@in rw o: array<vec4f>;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) { var e = vec4f(0);
  for (var k = 0; k < 16; k++) {
    let q = (vec2f(id.xy) * 4.0 + vec2f(f32(k & 3), f32(k >> 2))) / 512.0 - 0.5;
    let xz = vec2f(${box.c[0]}.0, ${box.c[1]}.0) + q * ${(box.size + 100).toFixed(1)}; let d = l_lava(xz).x;
    if (d > 8.0 && d < 14.0) { e.x += luma(surfaceEmission(xz, 2.0, 0.0)); e.y += 1.0; } else if (d < -8.0) { e.z += luma(surfaceEmission(xz, 2.0, 0.0)); e.w += 1.0; }
    }
  o[id.y * 128u + id.x] = e; }`,
        );
  probeP.catch(() => {});
  const t0 = performance.now();
  const perch = E.film?.perch?.position || W.perch?.position,
    wm = E.world.nearMap,
    cm = E.world.coreMap;
  const midC = cm?.center || box.c,
    nearC = wm?.center || (perch ? [perch[0], perch[2]] : midC);
  const SL = [
    { c: nearC, size: Math.min(wm?.size || 400, 512) },
    { c: midC, size: 2048 },
    { c: main.c, size: 20480 },
  ];
  g.named.l_tSun = await bakeSun(
    g,
    sb + SUNW + `\nfn l_sh(xz: vec2f, fp: f32) -> f32 { return ${hfn}(xz, fp); }\n`,
    SL,
  );
  g.named.l_tForm = await bakeForm(
    g,
    sb +
      `fn l_sh(xz: vec2f, fp: f32) -> f32 { return ${has(sb, 'worldHeightCoarse') ? 'worldHeightCoarse(xz, fp)' : `${hfn}(xz, fp)`}; }\n`,
    SL,
  );
  const mean = /fn\s+surfaceEmissionMean\s*\(([^)]*)\)/.exec(sb),
    efn = mean ? 'surfaceEmissionMean' : 'surfaceEmission',
    ecall = `${efn}(xz, fp${!mean || mean[1].split(',').length > 2 ? ', 0.0' : ''})`;
  let needCov = mean
    ? false
    : E.materials.emissionIncludesCoverage === undefined
      ? null
      : !E.materials.emissionIncludesCoverage;
  if (needCov === null) {
    const b = g.sbo(128 * 128 * 16);
    g.dispatch(await probeP, { o: b }, 16, 16);
    const r = await g.read(b, 128 * 128 * 16);
    b.destroy();
    const s = [0, 0, 0, 0];
    for (let i = 0; i < r.length; i++) s[i & 3] += r[i];
    needCov = s[1] > 0 && s[0] / s[1] > 0.3 * (s[2] / Math.max(s[3], 1));
  }
  const N = opt.n || 1024;
  const wide = { c: box.c, size: 5120, n: N },
    coreG = { c: box.c, size: Math.min(2400, Math.max(800, Math.round(box.size + 400))), n: N };
  const volG = { c: box.c, size: 3072, n: 128 };
  const esk = E.materials.emissionMean > 0 ? 1 : 0.35;
  const adapter =
    sb +
    SUNW +
    sunMaps(SL) +
    lava +
    `
fn l_srcH(xz: vec2f, fp: f32) -> f32 { return ${hfn}(xz, fp); }
fn l_srcE(xz: vec2f, fp: f32) -> vec3f { ${needCov ? 'let c = sat(0.5 - l_lava(xz).x / max(fp, 1.0)); if (c <= 0.0) { return vec3f(0); } return (c * (0.5 * surfaceEmission(xz, fp, 2.0) + 0.5 * surfaceEmission(xz, fp, 9.0)))' : `return (${ecall})`} * ${esk.toFixed(3)}; }
fn l_srcA(xz: vec2f, fp: f32) -> vec3f { return surfaceAlbedo(xz, fp); }
fn l_srcS(xz: vec2f) -> f32 { return l_lava(xz).y; }
fn l_srcSun(p: vec3f) -> f32 { let sh = l_shadowAt(p.xz); return l_sunRaw(sh, p.y + 2.0, 2.0) * ${(LOOK.def.gsun * 0.85).toFixed(3)}; }
`;
  const BP = await compileBake(g, adapter, core, {
    proud: 0.12,
    proudH: 3,
    reach: LOOK.reach,
    reachAir: LOOK.reachAir,
    ...opt,
  });
  const A = await bakeGrid(g, BP, wide, null, { batches: 4, vol: volG, keepDirect: opt.keep });
  const B = await bakeGrid(g, BP, coreG, A, { batches: 4 });
  const cache = await makeCache(g, [A, B], A.vol);
  if (!opt.keep)
    for (const L of [A, B]) {
      for (const t of [L.N, L.A, L.B, L.C, L.S, L.D]) t.destroy();
      L.acc.destroy();
    }
  const bakeMs = performance.now() - t0;
  const UB = g.ubo(NU * 4),
    u = new Float32Array(NU),
    PU = g.ubo(144),
    pu = new Float32Array(36);
  const hazeA = g.tex(HZ.FX, HZ.FY, 'rgba16float', { d3: HZ.FZ }),
    haze = g.tex(HZ.FX, HZ.FY, 'rgba16float', { d3: HZ.FZ });
  const c0 = g.tex(2048, 2048, 'depth32float'),
    c1 = g.tex(2048, 2048, 'depth32float');
  const sky = g.tex(SKY_W, SKY_H, 'rgba16float'),
    rowU = g.ubo(16),
    skyK = await skyP;
  await sliced(g, SKY_H, 8, (y, c) => {
    device.queue.writeBuffer(rowU, 0, new Float32Array([y, 0, 0, 0]));
    g.dispatch(skyK, { l_osky: sky, l_row: rowU }, SKY_W / 8, c / 8);
  });
  Object.assign(g.named, {
    l_tG: cache.G,
    l_tV: cache.V,
    l_tBase: A.vol.base,
    l_u: UB,
    l_tHaze: haze,
    l_tCast0: c0,
    l_tCast1: c1,
    l_tSky: sky,
    PU,
    l_sCmp: device.createSampler({ compare: 'greater-equal', magFilter: 'linear', minFilter: 'linear' }),
    l_sSky: device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat' }),
  });
  let fxSun = '\nfn l_fxSun(p: vec3f) -> f32 { return 1.0; }\n',
    od = null,
    odSrc = null;
  const AG = AT.atmoConfig(W, { ...LOOK.gasfield });
  if (fxExt || fxVis || hasVol) {
    let c = [W.vent[0] + W.wind[0] * 400, W.vent[1] + 1000, W.vent[2] + W.wind[1] * 400],
      R = 1600;
    const col = E.fx.column;
    if (col?.min && col?.max) {
      c = col.min.map((v, i) => (v + col.max[i]) / 2);
      R = Math.min(3500, 0.55 * Math.max(...col.max.map((v, i) => v - col.min[i])));
    }
    const fnx = fxVis
      ? 'fn l_odAt(p: vec3f) -> f32 { return -2.0 * log(max(fxSunVisibility(p), 1e-4)); }'
      : fxExt
        ? 'fn l_ext(p: vec3f) -> f32 { return fxExtinction(p); }'
        : 'fn l_ext(p: vec3f) -> f32 { return fxMedium(p, l_shadowAt(p.xz).z, 3000.0, false).extinction; }';
    g.named.l_tOD = g.tex(MD.OD, MD.OD, 'r32float', { d3: MD.ODS });
    fxSun = '\n' + MD.odLookup(c, R);
    odSrc = () =>
      E.compute('od', MD.odBuild(E.wgsl('media') + '\n' + SUNW + sunMaps(SL) + fnx + '\n', c, R, fxVis, fxExt ? 4 : 1));
  }
  const pre =
    SURGE_WGSL +
    SUNW +
    '\n' +
    sunMaps(SL) +
    formMaps +
    cacheWgsl([A, B], volG) +
    HZ.hazeLookup +
    fxSun +
    AT.atmoShared(AG) +
    'const l_HOR = SKYC * 1.1;\nfn l_extraSun(p: vec3f) -> f32 { return mix(0.3, 1.0, l_fxSun(p)); }\n';
  let con = null;
  if (perch && has(sb, 'worldHeight') && !opt.noContact) {
    const da = E.physics?.deformArea,
      c2 = da?.center || [perch[0], perch[2]],
      size = Math.min(64, Math.max(40, (da?.size || 40) + 4));
    try {
      con = await CT.makeContact(
        E,
        { c: c2, size, y: perch[1], lean: [SUN[0], SUN[2]].map((v) => v / (Math.hypot(SUN[0], SUN[2]) || 1)) },
        'worldHeight(xz)',
        has(sb, 'worldOccluder') ? 'worldOccluder(xz, 0.3)' : 'worldHeight(xz)',
      );
      g.named.l_tCon = con.out;
    } catch (e) {
      console.warn('light: no contact map:', e.message);
      con = null;
    }
  }
  if (!opt.keep) {
    E.materials.releaseBake?.();
    E.world.releaseBake?.();
  }
  const wgsl = shadeWgsl({ pre }) + (con ? CT.contactLookup(con.A) : CT.noContact) + HZ.hazeFn + surfaceWgsl,
    head = core + wgsl;
  const atmoP = AT.makeAtmo(E, AG, E.wgsl('media') + wgsl.replace(ERUPT_WGSL, ''), LOOK.atmo || {});
  atmoP.catch(() => {});
  const pABP = E.compute('aoBlur', aoBlur);
  const [pInj, pInt, pAO, pComp, pVol, post, pAB] = await Promise.all([
    E.compute('haze', HZ.injectWgsl(head, '')),
    intP,
    E.compute('ao', aoWgsl(head)),
    E.compute('comp', compWgsl(head, hasVol ? MD.mediaUp : '', hasVol)),
    hasVol ? E.compute('media', MD.marchWgsl(E.wgsl('media') + wgsl, E.capture)) : null,
    postP,
    pABP,
  ]);
  const atmo = await atmoP;
  let conOn = false;
  const O = Object.fromEntries(FIELDS.map((k, i) => [k, i * 4])),
    M0 = FIELDS.length * 4;
  let statOn = false;
  const SR = 260,
    SD = 1600,
    rng = 1200;
  const keylight = makeKeylight(E, SUN, LOOK.sunColor);
  const snapped = (c, R) => {
    const f = SUN.map((v) => -v),
      l = Math.hypot(f[0], f[2]) || 1,
      r = [-f[2] / l, 0, f[0] / l],
      w = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]],
      tx = (2 * R) / 2048;
    const dt = (a) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2],
      x = dt(r),
      y = dt(w),
      z = dt(f),
      X = Math.round(x / tx) * tx,
      Y = Math.round(y / tx) * tx;
    return E.casterView({
      center: [0, 1, 2].map((i) => r[i] * X + w[i] * Y + f[i] * z),
      dir: f,
      radius: R,
      depth: rng,
    });
  };
  const PP = Object.fromEntries(post),
    bInj = pInj.bind({ o: hazeA }),
    bInt = pInt.bind({ a: hazeA, o: haze });
  let R,
    sr = null,
    views = null,
    useDof = false,
    useMb = false;
  const self = {
    wgsl,
    atmo,
    atmoMerge: AT.atmoMerge,
    castReach: () => (views ? views[0] : null),
    contactArea: con ? { c: con.A.c, size: con.A.size, y: con.A.y } : null,
    sharedSurge: true,
    groundedDebris: true,
    probeHasFxShadow: false,
    mediaMultiScatter: true,
    bakeMs,
    dev: opt.keep ? { A, B, BP, adapter, cache, head, needCov, volG } : undefined,
    stats: () => ({ bakeMs: Math.round(bakeMs), coverageApplied: needCov }),
    async ready() {
      if (odSrc) {
        const P = await odSrc();
        od = { P, b: P.bind({ o: g.named.l_tOD }) };
      }
      const cs = E.castersFrom('creature'),
        deb = E.castersFrom('physics'),
        rocks = E.castersFrom('world');
      if (cs.length) sr = await E.shadowRenderer({ count: 3, casters: cs, name: 'cast' });
      const srC = con && deb.length ? await E.shadowRenderer({ count: 3, casters: deb, name: 'debris' }) : null;
      const srR = rocks.length ? await E.shadowRenderer({ count: 1, casters: rocks, name: 'rocks' }) : null;
      const fc = perch || [nearC[0], W.height(nearC[0], nearC[1]), nearC[1]];
      const sv = E.casterView({ center: fc, dir: SUN.map((v) => -v), radius: SR, depth: SD });
      u.set(sv.viewProj, M0 + 16);
      statOn = !!srR;
      let drawn = 0;
      if (sr || srR)
        E.pass({
          stage: 'light',
          name: 'shadows',
          run(enc, f) {
            if (srR && drawn < 3) {
              srR.render(enc, f, 0, c1, sv);
              drawn++;
            }
            if (views) sr.render(enc, f, 0, c0, views[0]);
          },
        });
      const both =
        sr && srC
          ? {
              render(e, fr, i, t, v) {
                sr.render(e, fr, i, t, v, true, srC);
              },
            }
          : sr || srC;
      if (con)
        E.pass({
          stage: 'light',
          name: 'contact',
          run(enc, f) {
            if (conOn) con.encode(enc, f, both);
          },
        });
      E.pass({
        stage: 'light',
        name: 'relight',
        run(enc) {
          const p = enc.beginComputePass();
          cache.encode(p);
          if (od) g.disp(p, od.P, od.b, MD.OD, MD.OD);
          p.end();
        },
      });
      E.pass({
        stage: 'light',
        name: 'gasCache',
        run(enc) {
          atmo.cache(enc);
        },
      });
      E.pass({
        stage: 'volume',
        name: 'gasMarch',
        run(enc) {
          atmo.march(enc);
        },
      });
      E.pass({
        stage: 'light',
        name: 'haze',
        run(enc) {
          const p = enc.beginComputePass();
          g.disp(p, pInj, bInj, HZ.FX, HZ.FY, HZ.FZ);
          g.disp(p, pInt, bInt, HZ.FX, HZ.FY);
          p.end();
        },
      });
      E.pass({
        stage: 'volume',
        name: 'occlusion',
        run(enc) {
          const p = enc.beginComputePass();
          g.disp(p, pAO, R.ao, (R.hw * 8) / AO_GROUP, (R.hh * 8) / AO_GROUP);
          g.disp(p, pAB, R.ab, R.hw, R.hh);
          p.end();
        },
      });
      if (pVol)
        E.pass({
          stage: 'volume',
          name: 'fx/light-march',
          run(enc, f) {
            const p = enc.beginComputePass();
            g.disp(p, pVol, R.b[f.ping].vol, R.hw, R.hh);
            p.end();
          },
        });
      E.pass({
        stage: 'composite',
        name: 'composite',
        run(enc, f) {
          const p = enc.beginComputePass();
          g.disp(p, pComp, R.b[f.ping].comp, f.T.w, f.T.h);
          p.end();
        },
      });
      E.pass({
        stage: 'post',
        name: 'post',
        run(enc, f) {
          const B = R.b[f.ping],
            p = enc.beginComputePass(),
            W2 = f.T.outW,
            H2 = f.T.outH;
          if (useDof || useMb) {
            if (R.mot) g.disp(p, PP.mot, R.mot, f.T.w, f.T.h);
            g.disp(p, PP.tile, R.tile, R.tw, R.th);
            g.disp(p, PP.neigh, R.neigh, R.tw, R.th);
          }
          if (useDof) {
            g.disp(p, PP.prep, B.prep, R.pw, R.ph);
            g.disp(p, PP.dof, R.dof, R.pw, R.ph);
          }
          R.down.forEach((t, i) => g.disp(p, PP.down, B.bd[i], t.w, t.h));
          g.disp(p, PP.meter, R.meter, 8, 8);
          for (let i = 3; i >= 0; i--) g.disp(p, PP.up, R.bu[i], R.down[i].w, R.down[i].h);
          const o = E.output(f);
          if (B.out !== o.t) {
            B.out = o.t;
            B.fin = PP.final.bind({ ...B.in, o });
          }
          g.disp(p, PP.final, B.fin, W2, H2);
          p.end();
        },
      });
    },
    resize(T) {
      atmo.resize(T);
      const { tex, w, h, outW, outH } = T,
        hw = Math.ceil(w / 2),
        hh = Math.ceil(h / 2),
        tv = { tVel: T.vel, tDepth: T.depth };
      const ao = tex(hw, hh, 'rgba16float'),
        ao2 = tex(hw, hh, 'rgba16float'),
        tw = Math.ceil(outW / 16),
        th = Math.ceil(outH / 16),
        t0 = tex(tw, th, 'rgba16float'),
        tiles = tex(tw, th, 'rgba16float');
      const pw = Math.ceil(outW / 2),
        ph = Math.ceil(outH / 2),
        dof = tex(pw, ph, 'rgba16float'),
        hc = tex(pw, ph, 'rgba16float');
      const pm = E.perf?.features?.motion && E.perf.motion,
        tMot = pm || tex(w, h, 'rgba16float');
      const vol = pVol ? [tex(hw, hh, 'rgba16float'), tex(hw, hh, 'rgba16float')] : [],
        vz = pVol ? tex(hw, hh, 'r32float') : null;
      const down = [],
        up = [];
      let bw = outW >> 1,
        bh = outH >> 1;
      for (let i = 0; i < 5; i++) {
        bw = Math.max(1, bw >> 1);
        bh = Math.max(1, bh >> 1);
        down.push(tex(bw, bh, 'rgba16float'));
        up.push(tex(bw, bh, 'rgba16float'));
      }
      const meter = tex(1, 1, 'rgba16float');
      R = {
        meter: PP.meter.bind({ a: down[2], o: meter }),
        hw,
        hh,
        tw,
        th,
        pw,
        ph,
        dof: PP.dof.bind({ a: hc, tiles, o: dof }),
        down,
        ao: pAO.bind({ tDepth: T.depth, o: ao }),
        ab: pAB.bind({ a: ao, o: ao2 }),
        mot: pm ? null : PP.mot.bind({ ...tv, o: tMot }),
        tile: PP.tile.bind({ tMot, o: t0 }),
        neigh: PP.neigh.bind({ a: t0, o: tiles }),
        bu: down.slice(0, 4).map((t, i) => PP.up.bind({ a: i === 3 ? down[4] : up[i + 1], b: t, o: up[i] })),
        b: [0, 1].map((k) => {
          const a = T.resolved[k];
          return {
            vol: pVol && pVol.bind({ tDepth: T.depth, tPrevV: vol[k ^ 1], o: vol[k], oZ: vz, oM: T.fxMask }),
            comp: pComp.bind({ tHdr: T.hdr, tDepth: T.depth, tAO: ao2, tVolC: vol[k], tVolZ: vz, o: T.color }),
            prep: PP.prep.bind({ tMot, a, o: hc }),
            bd: down.map((t, i) => PP.down.bind({ a: i ? down[i - 1] : a, o: t })),
            in: { tMot, a, tiles, tDof: dof, tGlare: up[0], tMeter: meter },
          };
        }),
      };
    },
    update(f) {
      const q = (k) => prm(f, k);
      cache.set(f.t, 1, q('bounce'));
      atmo.update(f, E.fx?.cutAt ? E.fx.cutAt(f.cam.eye) : 1e9, ventLight(f.t));
      const b = E.creature?.bounds;
      views = null;
      const rad = b ? 2 * Math.ceil(Math.max(8, b.radius * 1.1) / 2) : 1;
      if (b && sr) {
        views = [snapped(b.center, rad)];
        u.set(views[0].viewProj, M0);
      }
      conOn =
        !!con &&
        q('contact') > 0 &&
        Math.hypot(f.cam.eye[0] - con.A.c[0], f.cam.eye[1] - con.A.y, f.cam.eye[2] - con.A.c[1]) < 1500 &&
        inView(f.cam, con.A);
      const set = (k, ...v) => u.set(v, O[k]);
      set('gain', q('lava'), q('bounce'), q('soft'), q('glow'));
      set('amb', q('sky'), q('shape'), q('airSoft'), q('debug'));
      set('cs', views ? 1 : 0, rng, rad, statOn ? 1 : 0);
      set('hz', q('haze'), q('mist'), q('shafts'), q('glow'));
      set('vd', 1.0, 0.32, 0.08, q('vent'));
      set('x0', q('air'), q('trans'), conOn ? q('contact') : 0, q('focus'));
      set('x1', q('sun'), q('csky'), q('msun'), q('trim'));
      set('x2', SD, SR, q('emit'), q('colsun'));
      set('x3', q('clava'), q('form'), q('relief'), q('csel'));
      set('x4', q('gsun'), q('low'), q('fume'), q('cloud'));
      set('x5', q('csun'), q('sheen'), q('depth'), q('stage'));
      set('x6', q('band0'), q('band1'), q('veilc'), q('ctr'));
      set('x7', q('spill'), q('high'), q('afwd'), q('ltint'));
      set('x9', q('gfill'), q('nfill'), q('body'), 1);
      set('x8', q('encl'), q('ease'), q('ashade'), q('mglow'));
      set('y0', q('touch'), q('cshape'), q('cbounce'), q('wingresp'));
      set('y1', q('holdfill'), ventLight(f.t), q('rimsh'), q('farg'));
      set('z0', q('airmix'), q('airwarm'), q('massk'), q('oren'));
      set('z1', q('crim'), q('cspec'), q('aoK'), q('shK'));
      set('z2', q('warmg'), q('lin'), q('cwb'), q('nwb'));
      keylight(f, set);
      device.queue.writeBuffer(UB, 0, u);
      const { outW: ow, outH: oh } = f.T,
        v = f.view,
        S = f.shotInfo,
        own = (k, d) => (f.lens ? (f.lens[k] ?? d) : f.override ? d : (v[k] ?? S[k] ?? d));
      const focus = f.lens ? f.lens.focus : v.hasFocus ? v.focusDistance : own('focus', f.cam.dist),
        N2 = own('fStop', 0),
        ap = own('aperture', 0);
      let coc = 0;
      const fl = 0.012 / f.cam.ty;
      if (N2 > 0) coc = ((0.5 * ((fl / N2) * fl)) / Math.max(focus - fl, 0.1) / 0.024) * oh * q('blurScale');
      else if (ap > 0) coc = (ap * oh) / 90;
      useDof = coc > 0.8;
      const exp = config.exposure * own('exposure', 1) * q('exposure');
      const ms =
        f.continuous && f.dt > 1e-4 && !f.still ? Math.min(2.5, own('shutter', 0.5) / 30 / f.dt) * q('motion') : 0;
      useMb = ms > 0;
      pu.set([
        ow,
        oh,
        1 / ow,
        1 / oh,
        focus,
        useDof ? coc : 0,
        oh / 70,
        exp,
        ms,
        oh / 50,
        q('glare'),
        Math.floor(f.t * 24),
        q('contrast'),
        q('sat'),
        q('vig'),
        LOOK.lift,
        q('ramp'),
        q('ramp0'),
        q('core'),
        q('key'),
        q('sharp'),
        q('grain'),
        q('hold'),
        q('adapt'),
        q('split'),
        q('bloom'),
        q('toeo'),
        q('toe'),
        q('clar'),
        q('wb'),
        q('vibr'),
        0,
        q('shad'),
        q('hil'),
        0,
        0,
      ]);
      device.queue.writeBuffer(PU, 0, pu);
    },
  };
  return self;
}
