import { FL_ROWS, FL_LEVELS, FL_MAP, FL_N } from './api.js';
import { coatHook, coatLog } from './coat.js';
import { lateHook, spliceLog, nearAir } from './splice.js';
import { bakeWide, wideRows, WIDE_KNOBS } from './wide.js';
import { RL_KNOBS, rlEffective, setupRemaster, rlAirAdd } from './remaster.js';
import { BOLD_TUNE, GI_KNOBS, loadGI, createGI, giBudget } from './gi.js';
import { loadField } from './sunfield.js';
import { atOn, ONE_MIX, oneHaze } from './atmo.js';
import { toHalf, lum, hue, mix3, mul3, sat3, ss, clamp, shBasis, evalSH } from './gpu.js';

export const LIGHT = {
  quality: 1,
  sun: 1,
  sunSat: 1,
  sunWarm: 0.0,
  sky: 1,
  skySat: 1.0,
  skyCool: 0.0,
  skyDir: 0.8,
  ratio: 2.1,
  gold: 1.25,
  blue: 0.8,
  coatSplit: 0.3,
  bounce: 1,
  litShare: 0.55,
  skyBg: 1,
  skyGlow: 1,
  dawn: 1,
  dawnH: 0.07,
  land: 1,
  farWood: 1,
  gobo: 0.8,
  goboCoat: 0,
  breakup: 0.8,
  breakScale: 1,
  bias: 0.15,
  contact: 0.8,
  contactLen: 24,
  contactSnow: 0.2,
  contactOld: 0.5,
  micro: 0.6,
  occ: 0.85,
  ambGain: 1,
  sunGain: 1,
  spec: 1,
  trans: 1,
  oldOcc: 0.8,
  oldBounce: 0.8,
  roll: 1.8,
  farSnow: 1,
  crown: 2.0,
  crownFill: 0.2,
  crownOpen: 0.55,
  crownGlow: 0.5,
  crownVar: 1.0,
  crownWarm: 0.2,
  crownNear: 0.6,
  calm: 0.15,
  farSun: 0.25,
  farAt: 700,
  nearCrown: 0.8,
  air: 1,
  nearAir: 1,
  farAir: 1,
  airLight: 1,
  airH: 1,
  mist: 1,
  mistH: 1,
  airShade: 0.6,
  airGain: 1,
  airCool: 0,
  airWarm: 0.5,
  mistSun: 0.5,
  airFall: 0.5,
  drain: 0.8,
  horizon: 1,
  shafts: 0.6,
  veil: 0.45,
  veilH: 0.8,
  veilSun: 0.3,
  veilPatch: 1,
  veilCap: 0.45,
  coat: 1,
  coatFill: 5.5,
  coatFillSat: 0.5,
  coatBounce: 1,
  coatSat: 1.36,
  coatLeak: 0.4,
  coatRim: 0.65,
  coatSun: 1.5,
  coatCool: -0.08,
  coatForm: 1.3,
  coatKeep: 0.6,
  coatSunSat: 0.7,
  coatEase: 0.4,
  coatTurn: 1.65,
  coatKnee: 0.21,
  coatHold: 0.55,
  coatRich: 0.95,
  coatTurnSat: 0.85,
  coatGriz: 1,
  coatWhite: 1.0,
  coatShape: 0.25,
  coatFace: 1.2,
  barkEase: 1,
  glint: 1,
  crater: 1.3,
  matte: 1,
  crownSplit: 1,
  crownSat: 0.6,
  peak: 1,
  peakSun: 1.15,
  peakShade: 0.95,
  sheen: 0.25,
  glow: 0.5,
  deep: 0.15,
  calmSurf: 0.15,
  alpine: 1,
  alpGain: 1.35,
  alpShare: 0.64,
  alpLow: -0.2,
  alpRock: 0.6,
  alpAir: 0.4,
  spray: 0.8,
  veilNear: 1,
  standSun: 1.8,
  standFar: 2.6,
  standWarm: 0.25,
  standAmb: 1.0,
  standFarAmb: 0.95,
  standCon: 0.4,
  standCool: 0.0,
  woodSun: 3.2,
  woodAmb: 0.9,
  barkSun: 1.3,
  barkAmb: 1.8,
  barkWarm: 0.15,
  heroSun: 0.85,
  sunAir: 0.6,
  ridges: 1,
  ridgeAir: 0.45,
  ridgeLift: 0.15,
  alpRelief: 1.0,
  farHold: 2.6,
  alpDeep: 0.3,
  alpLayers: 0.4,
  alpOwn: 0.8,
  alpFine: 0.6,
  alpBody: 0.7,
  alpShade: 2.0,
  alpRockAmb: 0.75,
  alpCream: 0.4,
  alpMass: 0.7,
  scale: 0,
  alpMist: 0.6,
  alpMistH: 0,
  backdrop: 0,
  haze: 1,
  hazeCap: 0.9,
  backTop: 0,
  backDepth: 0,
  backH: 0,
  winter: 0.5,
  twigWarm: 0,
  twigHold: 1.3,
  frostHold: 1.1,
  sapling: 0.55,
  twigViolet: 0.2,
  skyWarm: 1,
  skyTall: 0.85,
  skyLevel: 1,
  skyCloud: 0.6,
  skyChroma: 0.85,
  coatPale: 0.2,
  coatPaleSlope: 0.7,
  closeAir: 1,
  closeDepth: 1,
  pool: 1,
  poolGain: 1.08,
  poolShade: 1,
  poolCalm: 1,
  poolSize: 1,
  poolCoat: 1.0,
  poolSat: 1.25,
  relief: 1.2,
  crevice: 1.2,
  reliefSnow: 0,
  dapple: 1,
  foxShade: 0.35,
  standDeep: 0.3,
  standForm: 1,
  woodShade: 0.75,
  woodForm: 1,
  woodDeep: 0.3,
  snowHold: 1,
  midShade: 1.15,
  wideGold: 1.1,
  closeGold: 0.6,
  midWarm: 0.6,
  alpClear: 0.25,
  footAir: 0.6,
  steps: 1,
  stepLift: 1.2,
  stepDeep: 0.35,
  stepShade: 1.2,
  stepForm: 0.8,
  stepCrown: 0.9,
  blur: 1,
  hunt: 1,
  ...WIDE_KNOBS,
  ...RL_KNOBS,
  ...GI_KNOBS,
};

const SUN_HUE = [1.36, 0.96, 0.5],
  SKY_HUE = [0.74, 1.01, 1.66];
const GOLD = [1.09, 1.01, 0.73],
  BLUE = [0.92, 1.0, 1.18];
const PEAK = [1.3, 0.95, 0.66],
  PEAK_SH = [0.92, 1.0, 1.2];
const ALP = [1.9, 0.9, 0.24],
  CREAM = [1.6, 0.97, 0.32];
const STAND = [1.12, 1.02, 0.62],
  SUNAIR = [1.25, 0.97, 0.72];
const TWIG = [1.85, 0.87, 0.12];
const DAWN = [1.42, 0.94, 0.58],
  UPPER = [0.62, 1.02, 1.85];

const AIR_WIDE = [0.0, 0.004, 0.01, 0.025, 0.07, 0.15, 0.24, 0.33, 0.45, 0.6, 0.74, 0.82];
const AIR_CLOSE = [0.0, 0.012, 0.035, 0.05, 0.075, 0.11, 0.16, 0.23, 0.36, 0.55, 0.72, 0.82];
const AIR_NEAR = [1.0, 1.0, 1.05],
  AIR_FAR = [0.78, 1.0, 1.54],
  AIR_WARM = [1.22, 0.98, 0.78];

const flatIrr = (y) => {
  y = Math.max(y, 0.06);
  return 0.6 * y + (0.4 * (y + 0.3)) / 1.3;
};

const OLDWOOD = {
  'forest.amb': 1.2,
  'forest.fill': 1.0,
  'forest.wAmb': 1.6,
  'forest.ltPool': 0,
  'forest.ltDepth': 0,
  'forest.ltSnow': 0,
  'forest.ltGlow': 0.6,
};
const TUNE = {
  'ao.canopy': 1,
  'fox.tune.glow': 1.0,
  'fox.tune.rim': 1.0,
  'fox.tune.legGlow': 0.6,
  'fox.tune.coatSat': 1.13,
  'fox.tune.sat': 1.08,
  'form.sunSat': 1.0,
  'form.sunGain': 1.0,
  'form.turn': 0,
  'groom.leg': 0.4,
  'groom.sunSat': 1.0,
  ...BOLD_TUNE,
  'vole.ambient': 2.5,
  'vole.rim': 1.2,
};

const st = { exposure: 1 };
let api_,
  P = (st.P = { ...LIGHT });

function hook(code, label) {
  if (!code.includes('// keylight begin')) return code;
  const e = code.indexOf('// keylight end'),
    dup = code.indexOf('fn flP(i: i32) -> vec4f {', e);
  if (e > 0 && dup > 0) {
    const end = 'return gOut(color, vel, n, rough, cls + select(0.0, 8.0, flOn() > 0.0));\n}',
      z = code.indexOf(end, dup);
    if (z > 0) code = code.slice(0, dup) + code.slice(z + end.length);
  }
  if (code.includes('return ltSnowVis(o, wp);'))
    code = code.replace(
      'return ltSnowVis(o, wp);',
      `o = ltSnowVis(o, wp);
  if (flP(92).x > 0.0) {
    var rm = rlMap(wp);
    rm.y = max(rm.y, rm.z * flP(115).x * flP(115).y);
    if (o.sharp < 0.99 && rm.y > 0.0) {
      let fo = flOwnShade(wp);
      let mine = fo.x * (1.0 - smoothstep(fo.y + 0.8, fo.y + 2.0, o.thick));
      let kp = flP(105).z;
      let op = max(rm.y * smoothstep(kp, kp * 1.8, o.thick), flHunt(wp) * smoothstep(3.0, 6.0, o.thick)) * (1.0 - mine);
      o.sharp = max(o.sharp, op); o.soft = max(o.soft, op);
    }
    let ra = flLandF(wp.xz);
    let rk = mix(1.0, flCeil(ra, max(wp.y, ra.x), flP(17).x + 0.002 * max(abs(wp.x), abs(wp.z))), flP(0).y * flP(0).x);
    o.sharp *= rk * rm.x; o.soft *= rk * max(rm.x, rm.w);
    return o;
  }
  if (o.thick > 0.8 || o.sharp < 0.99) {
    let fo = flOwnShade(wp);
    // shade cast by the body itself, wherever it runs
    let mine = fo.x * (1.0 - smoothstep(fo.y + 0.8, fo.y + 2.0, o.thick));
    if (o.thick > 0.8) {
      let flq = flPool(wp); let flh = max(flHunt(wp) * smoothstep(3.0, 6.0, o.thick), flq * 0.94 * smoothstep(0.8, 2.5, o.thick)) * (1.0 - mine);
      o.sharp = max(o.sharp, flh); o.soft = max(o.soft, flh);
    }
    let ease = mine * flP(74).w * smoothstep(1.5, 7.0, o.thick);
    o.sharp = mix(o.sharp, 1.0, ease); o.soft = mix(o.soft, 1.0, ease);
    // flecks of sun through the twigs of distant casters
    let dp = flP(72).x * smoothstep(6.0, 16.0, o.thick) * (1.0 - smoothstep(30.0, 60.0, length(wp - frame.camPos.xyz)));
    if (dp > 0.0 && o.sharp < 0.95) {
      let q = wp - flP(9).xyz; let uv = vec2f(dot(q, flP(35).xyz), dot(q, flP(36).xyz));
      let n1 = textureSampleLevel(noiseTex, repeatSmp, uv / vec2f(5.0, 3.5) + 0.17, 0.0).r;
      let n2 = textureSampleLevel(noiseTex, repeatSmp, uv / vec2f(17.0, 11.0) + 0.53, 0.0).g;
      let f = dp * (0.08 + 0.55 * smoothstep(0.5, 0.68, n1 * 0.65 + n2 * 0.35));
      o.sharp = mix(o.sharp, 1.0, f); o.soft = mix(o.soft, 1.0, f);
    }
  }
  let flk = flKeyFast(wp); o.sharp *= flk; o.soft *= flk;
  let feb = flEdgeBreak(wp);
  if (feb.x > 0.0 || feb.y < 1.0) {
    let fm = flOwnShade(wp).x;
    let fo2 = feb.x * (1.0 - fm);
    o.sharp = max(o.sharp, fo2) * feb.y; o.soft = max(o.soft, fo2) * feb.y;
  }
  return o;`,
    );
  code = coatHook(code);
  return code;
}

async function loadLayout() {
  try {
    return await import('../layout.js');
  } catch (e) {
    return null;
  }
}
const norm3 = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const isC = (c) => Array.isArray(c) && c.length >= 3 && c.every(Number.isFinite) && lum(c) > 0;
const tint = (c, w) => hue([c[0] * (1 + w), c[1], c[2] * Math.max(0.05, 1 - w)]);

function coverOf(fn) {
  if (typeof fn !== 'function') return null;
  return (x, z) => {
    const c = fn(x, z);
    if (typeof c === 'number') return c;
    if (!c) return 0;
    return clamp(
      (c.birch || 0) * 0.55 +
        (c.spruce || 0) +
        (c.pine || 0) * 0.8 +
        (c.larch || 0) * 0.45 +
        (c.dead || 0) * 0.2 +
        (c.brush || 0) * 0.08,
      0,
      1,
    );
  };
}

async function buildSky(ctx) {
  const r = ctx.renderer,
    { createSky } = await import('./sky.js'),
    L = r.sun.dir,
    lay = st.layout?.sun || {};
  const t0 = performance.now();
  const sky = await createSky(ctx, { ...(st.layout?.light?.sky || {}), ...(ctx.options.light?.sky || {}) }, (Tg) => {
    let h = hue(mix3(SUN_HUE, hue(Tg), 0.15));
    if (isC(lay.color)) h = hue(mix3(h, hue(lay.color), 0.2));
    st.sunHue0 = h;
    const sunE = mul3(h, 4.6);
    const skyL = (((4.6 * flatIrr(L[1])) / Math.PI) * 1.06) / 1.15 / (P.ratio - 1);
    const sh = isC(lay.sky) ? hue(lay.sky) : hue(SKY_HUE);
    const skyUp = mul3(sh, skyL);
    const bounce = [0, 1, 2].map((i) => 0.9 * (skyUp[i] + ((sunE[i] * L[1]) / Math.PI) * P.litShare));
    return { sunE, skyUp, bounce };
  });
  st.sky = sky;
  st.skyMs = performance.now() - t0;
  st.sunHue = hue(sky.rig.sunE);
  st.skyL = lum(sky.rig.skyUp);
  st.skyHue = hue(isC(lay.sky) ? mix3(SKY_HUE, hue(lay.sky), 0.2) : SKY_HUE);
  sky.set([1, 1, 1]);
  r.sun.angularRadius = 0.00465;
  const sunH = (4.6 * flatIrr(L[1])) / Math.PI;
  st.litSnow = 1.0 * (sunH * 1.06 + st.skyL * 1.15);
  st.exposure = (0.18 * 2 ** 1.4) / st.litSnow;
  const measure = () => {
    const raw = evalSH(sky.shUp, [0, 1, 0]);
    st.rawSky = raw;
    const k = 1 / Math.max(lum(raw), 1e-6);
    st.shN = Float32Array.from(sky.shUp, (v) => v * k);
    st.skyK = clamp((0.55 * st.litSnow) / Math.max(lum(sky.band || sky.horizon), 1e-4), 0.3, 1.5);
    applyRig(r);
  };
  measure();
  st.probed = sky.probed.then(measure);
  deferLoad(st.probed);
  return sky;
}

function applyRig(r) {
  const P = st.E || st.P;
  const L = r.sun.dir;
  const sunE = mul3(tint(hue(sat3(st.sunHue, P.sunSat)), P.sunWarm), 4.6 * P.sun);
  const skyUp = mul3(tint(hue(sat3(st.skyHue, P.skySat)), -P.skyCool), st.skyL * P.sky);
  const share = st.litShare ?? P.litShare;
  const bounce = [0, 1, 2].map(
    (i) => [0.88, 0.91, 0.95][i] * (skyUp[i] + ((sunE[i] * Math.max(L[1], 0.03)) / Math.PI) * share),
  );
  const sh = new Float32Array(36),
    conv = [1, 2 / 3, 2 / 3, 2 / 3, 0.25, 0.25, 0.25, 0.25, 0.25];
  const rawH = hue(st.rawSky);
  for (let k = 0; k < 9; k++) {
    const c = [st.shN[k * 4], st.shN[k * 4 + 1], st.shN[k * 4 + 2]],
      l = lum(c);
    for (let j = 0; j < 3; j++)
      sh[k * 4 + j] = (l * skyUp[j] + (c[j] - l * rawH[j]) * st.skyL * P.sky * 0.3 * P.skySat) * (k > 1 ? P.skyDir : 1);
  }
  const dn = shBasis([0, -1, 0]),
    wts = [2 * Math.PI, Math.PI, 0, 0, 0, 0, 0, 0, 0];
  for (let k = 0; k < 2; k++)
    for (let j = 0; j < 3; j++) sh[k * 4 + j] += dn[k] * wts[k] * conv[k] * bounce[j] * P.bounce;
  st.sunE = sunE;
  st.skyUp = skyUp;
  st.bounce = mul3(bounce, P.bounce);
  r.rig0 = { color: sunE.slice(), sh };
  r.sun.color = sunE.slice();
  r.sh.set(sh);
}

export const ext = {
  name: 'light',
  order: -100,
  data: FL_ROWS,
  tune: TUNE,
  shader: hook,
  async early(ctx, api) {
    api_ = api;
    const r = ctx.renderer,
      W = ctx.world;
    const GS = ((W.tunables ||= {}).gi ||= { on: 1, quality: 0, view: 0, sky: 1, bounce: 1 });
    if (ctx.options.gi === false) GS.on = 0;
    else if (ctx.options.gi && typeof ctx.options.gi === 'object') Object.assign(GS, ctx.options.gi);
    st.giBudget = giBudget(W, GS, ctx.options);
    st.giLoad = loadGI().catch((e) => {
      console.warn('[gi] ' + e);
      return null;
    });
    st.fieldLoad = loadField().catch((e) => {
      console.warn('[field] ' + e);
      return null;
    });
    r.keyLate = lateHook;
    try {
      const [core, stat] = await Promise.all([import('../../ext/core.js'), import('../../ext/static.js')]);
      if (stat.EX_WGSL === core.EX_WGSL && stat.EX_FIELDS === core.EX_FIELDS)
        r.keyHooks = core.EXTS.filter((e) => e.shader);
    } catch {}
    Object.assign(P, ctx.options.light?.k || {});
    W.lightInput ||= {};
    const [CAM, WL, C] = await Promise.all([
      import('../../world/camera.js'),
      import('../../world/layout.js'),
      import('./cascades.js'),
    ]);
    st.CAM = CAM;
    st.WL = WL;
    st.layout = await loadLayout();
    st.r = r;
    st.W = W;
    if (st.layout?.sun?.dir) r.sun.dir = norm3(st.layout.sun.dir);
    if (!st.layout) Object.assign(TUNE, OLDWOOD);
    const lk = { ...(st.layout?.meta?.light || {}), ...(st.layout?.light?.k || {}) };
    st.layK = {};
    st.layCam = {};
    st.layGrade = {};
    for (const k0 in lk) {
      const k = k0.replace(/^light\./, ''),
        v = lk[k0];
      if (Number.isFinite(v) && k in LIGHT) P[k] = st.layK[k] = v;
      else if (Number.isFinite(v) && /^(flcam|cam)\./.test(k0)) st.layCam[k0.split('.')[1]] = v;
      else if (Number.isFinite(v) && /^(flgrade|grade)\./.test(k0)) st.layGrade[k0.split('.')[1]] = v;
      else console.warn(`[light] layout light.k.${k0} ignored`);
    }
    st.ready = () => {
      const P = st.P;
      if (st.ownBal)
        for (const k in st.ownBal)
          if (
            Math.abs(P[k] - LIGHT[k]) < 1e-4 &&
            !Number.isFinite(ctx.options.tune?.['light.' + k]) &&
            !Number.isFinite(ctx.options.light?.k?.[k])
          )
            P[k] = st.ownBal[k];
      for (const k in st.layK) {
        const o = ctx.options.tune?.['light.' + k];
        P[k] = Number.isFinite(o)
          ? o
          : Number.isFinite(ctx.options.light?.k?.[k])
            ? ctx.options.light.k[k]
            : st.layK[k];
      }
    };
    {
      const far = (a) =>
        (Array.isArray(a) ? a : []).some(
          (h) =>
            h &&
            !h.inHeight &&
            !/massif|peak|range/i.test(h.kind || h.type || '') &&
            Math.hypot(h.x || 0, h.z || 0) > 70,
        );
      const on = !!st.layout && ctx.options.light?.nearAir !== false;
      nearAir.events = on && !far(st.layout.eventSites);
      nearAir.hero = on && !far(st.layout.heroes);
    }
    Object.assign(P, ctx.options.light?.k || {});
    let now = 0,
      memo = null;
    st.lensOf = (cam, t) => {
      if (memo && memo.cam === cam && memo.t === t) return memo.v;
      let ac = null;
      try {
        ac = CAM.authoredCamera(t);
      } catch {}
      const own =
        ac &&
        (cam.shotId !== undefined ||
          (Math.abs(ac.position[0] - cam.position[0]) +
            Math.abs(ac.position[1] - cam.position[1]) +
            Math.abs(ac.position[2] - cam.position[2]) <
            1e-3 &&
            Math.abs((ac.fovY * Math.PI) / 180 - cam.fovY) < 1e-3));
      const d = [0, 1, 2].map((i) => cam.target[i] - cam.position[i]);
      let focus = Math.hypot(...d) || 10;
      const fw = d.map((v) => v / focus);
      let fStop = 0,
        ev = 0;
      if (own) {
        focus = ac.focusDist || focus;
        fStop = ac.fStop || 0;
        const s = WL.shotAt?.(t),
          ls = W.film ? null : st.layout?.shots?.find?.((q) => t >= q.t0 && t < q.t1);
        ev = (ac.ev ?? s?.ev ?? ls?.ev ?? 0) + (W.film ? r.stages.post?.params?.shots?.[ac.shotId]?.ev || 0 : 0);
        if (W.coverage?.shots?.some?.((q) => q?.match)) ev = s?.ev ?? ls?.ev ?? 0;
      } else {
        const h = W.fox?.evaluate?.(t)?.head;
        if (h) {
          const e = [0, 1, 2].map((i) => h[i] - cam.position[i]),
            z = e[0] * fw[0] + e[1] * fw[1] + e[2] * fw[2];
          if (z > 0.1 && z / Math.hypot(...e) > Math.cos(cam.fovY * 0.9)) focus = z;
        }
      }
      if (cam.focusDist > 0) focus = cam.focusDist;
      if (cam.fStop > 0) fStop = cam.fStop;
      memo = {
        cam,
        t,
        v: { focus, fStop, ev: Number.isFinite(ev) ? ev : 0, authored: !!own, exact: !!(own && ac.explicitStop) },
      };
      return memo.v;
    };
    st.focusOf = (cam) => st.lensOf(cam, now).focus;
    const setup = r.setupFrame.bind(r);
    let lastShot;
    r.setupFrame = (cam, t, dt, j) => {
      if (cam.shotId !== undefined && lastShot !== undefined && cam.shotId !== lastShot && r.historyValid)
        r.resetHistory();
      lastShot = cam.shotId;
      now = t;
      st.sync?.(cam, t);
      return setup(cam, t, dt, j);
    };
    const shotPlan = (st.shotPlan = new Map());
    const getShot = (cam) => {
      if (cam.shotId === undefined || !WL.shotAt) return null;
      const s = WL.shotAt(now);
      if (!s) return null;
      let p = shotPlan.get(s);
      if (!p || p.t0 !== s.t0) {
        const a = Math.max(s.t0, WL.CUT?.t0 ?? 0),
          b = Math.min(s.t1, WL.CUT?.t1 ?? s.t1);
        let fov = 0,
          foc = 0;
        for (let i = 0; i <= 8; i++) {
          const c = CAM.authoredCamera(a + ((b - a) * (i + 0.5)) / 9);
          fov = Math.max(fov, (c.fovY * Math.PI) / 180);
          foc += (c.focusDist || Math.hypot(...c.target.map((v, k) => v - c.position[k]))) / 9;
        }
        shotPlan.set(s, (p = { key: s.id + '@' + s.t0, t0: s.t0, fovY: fov * 1.03, focus: foc }));
      }
      return p;
    };
    const far0 = ctx.options.light?.far || st.layout?.meta?.shadowDistance || 140;
    r.settings.shadowDistance = far0;
    r.computeCascades = C.makeCascades(
      r,
      st.focusOf,
      { far: () => (P.quality < 0.75 ? Math.min(far0, 110) : far0) },
      (cam) => {
        try {
          return getShot(cam);
        } catch {
          return null;
        }
      },
    );
    {
      const fit = r.computeCascades,
        REST = 0.4;
      r.computeCascades = (cam, aspect) => {
        const cas = fit(cam, aspect);
        if (cam.shotId === undefined || !WL.shotAt) return cas;
        try {
          const s = WL.shotAt(now);
          if (!s || s.id !== cam.shotId) return cas;
          const a = Math.max(s.t0, WL.CUT?.t0 ?? 0),
            b = Math.min(s.t1, WL.CUT?.t1 ?? s.t1),
            e = Math.min(REST, (b - a) / 3);
          const t = Math.min(Math.max(now, a + e), b - e);
          if (t === now) return cas;
          const c = CAM.authoredCamera(t);
          const held = fit(
            {
              ...cam,
              position: c.position,
              target: c.target,
              fovY: (c.fovY * Math.PI) / 180,
              up: c.up,
              filmFocus: c.focusDist,
              filmStop: c.fStop,
            },
            aspect,
          );
          for (let i = 0; i < cas.mats.length; i++) {
            const m = cas.mats[i],
              h = held.mats[i];
            if (
              Math.abs(cas.texels[i] - held.texels[i]) > 1e-4 * cas.texels[i] ||
              Math.abs(cas.depths[i] - held.depths[i]) > 1e-3
            )
              continue;
            if (
              Math.abs(m[12] - h[12]) > 0.25 ||
              Math.abs(m[13] - h[13]) > 0.25 ||
              Math.abs(m[14] - h[14]) * cas.depths[i] > 30
            )
              continue;
            cas.mats[i] = h;
          }
        } catch {}
        return cas;
      };
    }
    const R = await import('../../modules/registry.js');
    const i = R.MODULES.findIndex((m) => m[0] === 'sky');
    if (i >= 0) R.MODULES[i] = ['sky', async () => ({ create: buildSky })];
    const il = R.MODULES.findIndex((m) => m[0] === 'land');
    if (il >= 0 && P.alpFine > 0) {
      const load = R.MODULES[il][1];
      R.MODULES[il] = [
        'land',
        async () => {
          const m = await load();
          return {
            ...m,
            create: async (c) => {
              const G = c.film?.ground,
                TL = G?.S?.tile,
                E = G?.eroded,
                q = c.renderer.device.queue;
              if (!TL?.h || !E || Object.hasOwn(q, 'writeTexture')) return m.create(c);
              const put = q.writeTexture;
              try {
                q.writeTexture = function (dst, data, ...rest) {
                  const t = dst?.texture;
                  if (
                    !st.tile &&
                    t &&
                    t.width === TL.n &&
                    t.height === TL.n &&
                    t.format === 'rgba8unorm' &&
                    t.mipLevelCount > 1 &&
                    t.depthOrArrayLayers === 1 &&
                    data instanceof Uint8Array &&
                    data !== E.M
                  )
                    st.tile = { tex: t, data, H: TL.h, n: TL.n, st: E.S / TL.n, x0: E.x0, z0: E.z0 };
                  return put.call(q, dst, data, ...rest);
                };
              } catch {}
              try {
                return await m.create(c);
              } finally {
                delete q.writeTexture;
              }
            },
          };
        },
      ];
    }
  },
  replace: {
    ao: async (r, ctx) => (await import('./ao.js')).createAO(r, ctx, { ...(ctx.options.light?.ao || {}) }, st.focusOf),
    volumetric: async (r, ctx) =>
      (await import('./air.js')).createAir(r, ctx, { ...(ctx.options.light?.vol || {}) }, st.focusOf),
    post: async (r, ctx) => (await import('./post.js')).createPost(r, ctx, st),
  },
  async create(ctx, api) {
    const r = ctx.renderer,
      W = ctx.world,
      dev = r.device;
    if (!st.sky) {
      const m = await buildSky(ctx);
      for (const o of r.modules) if (o.drawSky) o.drawSky = null;
      r.addModule(m);
    }
    await st.probed;
    const [
      {
        bakeLand,
        bakeLandAsync,
        bakeGobo,
        bakeCasters,
        bakeAlpine,
        findRidges,
        findBackdrop,
        bakeGaps,
        bakeFine,
        bakePool,
      },
      { findHunt },
    ] = await Promise.all([import('./bake.js'), import('./hunt.js')]);
    const li = W.lightInput || {},
      lay = st.layout || {},
      L = r.sun.dir,
      F = W.film;
    const near = W.terrain?.height || (() => 0);
    const far = li.height || lay.height || near;
    const height = li.height
      ? li.height
      : lay.height
        ? (x, z) => {
            const d = Math.max(Math.abs(x), Math.abs(z));
            return d < 20 ? near(x, z) : d > 40 ? far(x, z) : near(x, z) + (far(x, z) - near(x, z)) * ss(20, 40, d);
          }
        : near;
    for (let i = 0; i < 200; i++) height(i * 3.1 - 300, i * 2.3 - 200);
    let t0 = performance.now();
    for (let i = 0; i < 400; i++) height(i * 7.3 - 1400, i * 5.1 - 900);
    const us = Math.max(0.2, ((performance.now() - t0) * 1000) / 400),
      budget = 400e3 / us / 3;
    const S = clamp(Math.floor(Math.sqrt(budget) / 32) * 32, 128, FL_N);
    const tl =
      F?.trees?.length || li.trees?.length
        ? [...new Set([...(F?.trees || []), ...(li.trees || [])])]
        : W.forest?.trees || [];
    const trees = tl
      .filter((t) => Number.isFinite(t.x))
      .map((t) => ({ x: t.x, z: t.z, r: t.r, h: t.h, dense: t.dense }));
    let reach = 0;
    for (const t of trees) reach = Math.max(reach, Math.hypot(t.x, t.z));
    const hs = trees
      .map((t) => t.h || 12)
      .filter((h) => h > 5)
      .sort((a, b) => a - b);
    const canopyH = li.canopyH || (hs.length > 10 ? clamp(hs[Math.floor(hs.length * 0.7)], 8, 26) : 14);
    const coverFn = li.cover || (F?.mask && F.ground ? F.mask : lay.cover);
    const LV = (st.levels = FL_LEVELS.slice()),
      hunt0 = () => ((F?.cut?.t0 ?? 0) + (F?.cut?.t1 ?? 10)) / 2;
    if (st.layout)
      try {
        let reachE = 0;
        const g0 = near(0, 0),
          c = st.CAM.authoredCamera(hunt0()),
          az = Math.atan2(c.target[2] - c.position[2], c.target[0] - c.position[0]);
        for (let a = -8; a <= 8; a++)
          for (let d = 6000; d <= 12000; d += 400) {
            const x = Math.cos(az + a * 0.08) * d,
              z = Math.sin(az + a * 0.08) * d,
              e = Math.max(Math.abs(x), Math.abs(z));
            if (e >= 6000 && height(x, z) - g0 > 500) reachE = Math.max(reachE, e);
          }
        if (reachE > 6000) LV[2] = clamp(Math.ceil((reachE * 2.1) / 1000) * 1000, 12800, 20000);
      } catch {}
    const land = (st.land = await bakeLandAsync({
      levels: LV,
      height,
      cover: coverOf(coverFn),
      trees,
      treeMix: trees.length ? 0.85 : 0,
      treeReach: reach,
      sun: L,
      canopyH,
      samples: [Math.min(S, 256), S, S],
      coverSamples: F?.mask ? 128 : 96,
      marchN: 128,
      ...(ctx.options.light?.bake || {}),
    }));
    st.litShare = (clamp(land.stats[1] * 0.6 + 0.25, 0.3, 0.8) * P.litShare) / 0.55;
    const tp = F?.slots?.trees?.params;
    const ownCalm = tp && tp.calm > 0 ? 0.3 : 1;
    const hunt = (st.hunt = findHunt(W));
    st.shotPlan?.clear();
    const s0 = land.at(hunt.p1[0], hunt.p1[2]);
    st.stageClear = s0.h - s0.ceil;
    if (s0.ceil > s0.h - Math.min(s0.pen, 1) && ctx.options.light?.guard !== false && lay.sun?.keepStageLit !== false) {
      const drop = s0.ceil - s0.h + s0.pen * 1.5 + 0.5,
        Wd = FL_N * 2;
      for (let k = 0; k < 3; k++)
        for (let j = 0; j < FL_N; j++)
          for (let i = 0; i < FL_N; i++) {
            const x = ((i + 0.5) / FL_N - 0.5) * LV[k] - hunt.p1[0],
              z = ((j + 0.5) / FL_N - 0.5) * LV[k] - hunt.p1[2];
            const w = 1 - ss(40, 400, Math.hypot(x, z));
            if (w > 0) land.data[((k * FL_N + j) * Wd + i) * 4 + 1] -= drop * w;
          }
      st.guard = drop;
    }
    const ax = norm3([-L[2], 0, L[0]]),
      ay = [ax[1] * L[2] - ax[2] * L[1], ax[2] * L[0] - ax[0] * L[2], ax[0] * L[1] - ax[1] * L[0]];
    const O = [hunt.p1[0], hunt.p1[1], hunt.p1[2]],
      hw = st.layout ? 18 : 28,
      hh = st.layout ? 4.5 : 7;
    const uvOf = (p) => {
      const q = [p[0] - O[0], p[1] - O[1], p[2] - O[2]];
      return [q[0] * ax[0] + q[2] * ax[2], q[0] * ay[0] + q[1] * ay[1] + q[2] * ay[2]];
    };
    const open = [];
    const ev = W.fox?.evaluate;
    const T0 = F?.cut?.t0 ?? 0,
      T1 = F?.cut?.t1 ?? (st.WL.DURATION || 15);
    if (ev) {
      for (let t = hunt.push - 0.6; t <= hunt.settle; t += 0.1) {
        const c = ev(t).com,
          [u, v] = uvOf(c);
        open.push([u, v, 0.9, 0.5, 1]);
      }
      const [u, v] = uvOf([O[0], O[1] + 0.4, O[2]]);
      open.push([u, v, 1.3, 0.6, 1]);
      for (let t = T0; t <= T1; t += 0.25) {
        const c = ev(t).com,
          [u2, v2] = uvOf([c[0], near(c[0], c[2]) + 0.2, c[2]]);
        open.push([u2, v2, 0.55, 0.3, 1]);
      }
    }
    let wide = null;
    if (st.layout && ev)
      try {
        const fs = F?.shots || [],
          ws = st.WL.SHOTS || [];
        const s =
          fs.find((q) => q.establish) ||
          (!fs.length && ws[0] && /establ|wide|vista|open/i.test(ws[0].id) ? ws[0] : null);
        if (s) {
          const a = Math.max(s.t0, T0),
            b = Math.min(s.t1, T1),
            c = st.CAM.authoredCamera((a + b) / 2);
          const pts = [...Array(9)].map((_, i) => ev(a + ((b - a) * (i + 0.5)) / 9).com);
          const mx = pts.reduce((v, p) => v + p[0], 0) / 9,
            mz = pts.reduce((v, p) => v + p[2], 0) / 9;
          let fx = mx - c.position[0],
            fz = mz - c.position[2];
          const fl = Math.hypot(fx, fz) || 1;
          fx /= fl;
          fz /= fl;
          let ha = 0,
            hd = 0;
          for (const p of pts) {
            ha = Math.max(ha, Math.abs(-(p[0] - mx) * fz + (p[2] - mz) * fx));
            hd = Math.max(hd, Math.abs((p[0] - mx) * fx + (p[2] - mz) * fz));
          }
          const fw = (2 * fl * Math.tan((c.fovY * Math.PI) / 360) * 16) / 9;
          if (b > a && fw > 7 && fw < 80) {
            wide = {
              t0: s.t0,
              t1: s.t1,
              x: mx,
              z: mz,
              fx,
              fz,
              ha: clamp(ha + 0.6, 1.5, fw * 0.25),
              hd: clamp(hd + 1.6, 2.0, 6),
            };
            const cp = lay.calmPatch;
            if (
              cp &&
              Number.isFinite(cp.x) &&
              Number.isFinite(cp.z) &&
              cp.rx > 0 &&
              Math.hypot(cp.x - mx, cp.z - mz) < 6
            ) {
              const rz = cp.rz || cp.rx;
              const ox = (cp.x - mx) * 0.5,
                oz = (cp.z - mz) * 0.5;
              Object.assign(wide, {
                x: mx + ox,
                z: mz + oz,
                ha: Math.max(Math.hypot(cp.rx * fz, rz * fx) * 0.8, ha + Math.abs(-ox * fz + oz * fx) + 0.8, 1.5),
                hd: Math.max(Math.hypot(cp.rx * fx, rz * fz) * 0.8, hd + Math.abs(ox * fx + oz * fz) + 1.2, 1.8),
              });
            }
            const eye = Math.max(c.position[1] - near(mx, mz), 0.6),
              behind = clamp((fl * 0.5) / Math.max(eye - 0.5, 0.35), 2, 9);
            const front = Math.max(wide.hd, 2.2),
              back = Math.max(wide.hd, behind + hd),
              sh = (back - front) / 2;
            Object.assign(wide, {
              x: wide.x + fx * sh,
              z: wide.z + fz * sh,
              hd: ((front + back) / 2) * 1.15,
              ha: Math.max(wide.ha, ha + 2.0) * 1.1,
            });
          }
        }
      } catch (e) {
        console.warn('[light] pool: ' + e);
      }
    st.wide = wide;
    let wood = 0;
    {
      const hl = Math.hypot(L[0], L[2]) || 1;
      for (let d = 10; d <= 80; d += 10)
        for (let c = -20; c <= 20; c += 10)
          wood += land.at(O[0] + (L[0] / hl) * d + ax[0] * c, O[2] + (L[2] / hl) * d + ax[2] * c).canopy / 40;
    }
    st.wood = wood;
    const seen = [];
    if (st.layout && ev)
      try {
        for (let i = 0; i < 12; i++) {
          const t = T0 + ((T1 - T0) * (i + 0.5)) / 12,
            c = st.CAM.authoredCamera(t),
            fp = ev(t).com;
          let dx = c.position[0] - fp[0],
            dz = c.position[2] - fp[2];
          const l = Math.hypot(dx, dz) || 1;
          dx /= l;
          dz /= l;
          const half = (l * Math.tan((c.fovY * Math.PI) / 360) * 16) / 9;
          for (const k of [0.08, 0.2, 0.35])
            for (const s of [-0.8, -0.4, 0, 0.4, 0.8]) {
              const x = fp[0] + dx * l * k - dz * s * half * (1 - k),
                z = fp[2] + dz * l * k + dx * s * half * (1 - k);
              seen.push([x, near(x, z), z]);
            }
        }
      } catch {}
    let cast = 0;
    if (seen.length) {
      const casters = trees
        .filter((t) => (t.h || 12) > 5 && Math.hypot(t.x - O[0], t.z - O[2]) < 200)
        .map((t) => {
          const g = land.at(t.x, t.z).h,
            h = t.h || 12,
            a = uvOf([t.x, g, t.z]),
            b = uvOf([t.x, g + h, t.z]);
          return {
            u: a[0],
            v0: a[1],
            v1: b[1],
            cr: h * 0.16,
            d: t.dense ?? 0.35,
            al: (t.x - O[0]) * L[0] + (t.z - O[2]) * L[2],
          };
        });
      for (const p of seen) {
        const [u, v] = uvOf(p),
          al = (p[0] - O[0]) * L[0] + (p[2] - O[2]) * L[2];
        let tr = 1;
        for (const c of casters) {
          if (c.al < al + 1) continue;
          const y = (v - c.v0) / Math.max(c.v1 - c.v0, 0.1);
          if (y < 0 || y > 1) continue;
          const w = y < 0.3 ? 0.25 : c.cr;
          if (Math.abs(u - c.u) < w) tr *= 1 - (y < 0.3 ? 0.8 : c.d * 0.6);
        }
        cast += (1 - tr) / seen.length;
      }
    }
    st.cast = cast;
    const goboK = ctx.options.light?.gobo
      ? 1
      : st.layout
        ? ctx.options.light?.gobo === false || lay.meta?.meadowShade === 0
          ? 0
          : 1 - ss(0.25, 0.5, cast)
        : ss(0.08, 0.25, wood);
    st.goboK = goboK;
    let u0 = 1e9,
      u1 = -1e9,
      v0 = 1e9,
      v1 = -1e9;
    const grow = (p, m = 0.45) => {
      const [u, v] = uvOf(p);
      u0 = Math.min(u0, u - m);
      u1 = Math.max(u1, u + m);
      v0 = Math.min(v0, v - m);
      v1 = Math.max(v1, v + m);
    };
    if (ev) {
      for (let t = hunt.push - 0.4; t <= hunt.impact + 0.2; t += 0.04) grow(ev(t).com, 0.5);
      for (let t = hunt.impact; t <= Math.min(hunt.settle, hunt.impact + 3); t += 0.1) grow(ev(t).com, 0.5);
    }
    grow([O[0], O[1] + 0.1, O[2]], 0.7);
    grow([O[0], O[1] + 0.9, O[2]], 0.7);
    grow([hunt.p0[0], hunt.p0[1] + 0.1, hunt.p0[2]], 0.55);
    grow([hunt.pa[0], hunt.p1[1] + hunt.top, hunt.pa[2]], 0.3);
    const win = [(u0 + u1) / 2, (v0 + v1) / 2, ((u1 - u0) / 2) * 1.15, ((v1 - v0) / 2) * 1.15];
    const huntR = 5 + Math.max(0, hunt.length - 0.8) * 1.5;
    const shade = [];
    let patches;
    if (st.layout && seen.length) {
      patches = [];
      for (let i = 0; i < seen.length && patches.length < 16; i++) {
        const [u, v] = uvOf(seen[(i * 37 + 3) % seen.length]);
        if (
          patches.some((q) => Math.hypot(q[0] - u, (q[1] - v) * 3) < 2.6) ||
          open.some((q) => Math.hypot((q[0] - u) / 0.9, (q[1] - v) / 0.35) < 1)
        )
          continue;
        patches.push([u, v, 1.0 + (i % 3) * 0.4, 0.4 + (i % 2) * 0.2, 5]);
      }
    } else
      try {
        const hc = st.CAM.authoredCamera(hunt.impact),
          fx = O[0] - hc.position[0],
          fz = O[2] - hc.position[2],
          fl = Math.hypot(fx, fz) || 1;
        for (let i = -3; i <= 3; i++) {
          const d = 5 + (i & 1) * 1.5,
            x = O[0] + (fx / fl) * d - (fz / fl) * i * 1.1,
            z = O[2] + (fz / fl) * d + (fx / fl) * i * 1.1;
          const [u, v] = uvOf([x, near(x, z), z]);
          shade.push([u, v, 0.9, 0.35, 0.75]);
        }
      } catch {}
    if (patches && (goboK > 0 || ctx.options.light?.goboBake) && !ctx.options.light?.gobo) {
      st.casters = bakeCasters(land.data, {
        O,
        L,
        ax,
        ay,
        hw,
        hh,
        open,
        seed: 11,
        near: 22,
        far: 42,
        cover: 0.3,
        dapple: clamp(P.dapple, 0, 1.5),
        lead: patches,
        ground: (x, z) => (Math.max(Math.abs(x), Math.abs(z)) < 28 ? near(x, z) : land.at(x, z).h),
        ...(ctx.options.light?.casters || {}),
      });
    } else if (goboK > 0 || ctx.options.light?.goboBake)
      bakeGobo(land.data, { hw, hh, seed: 11, gap: 4, open, shade, patches, ...(ctx.options.light?.gobo || {}) });
    let poolG = 0;
    if (
      wide &&
      P.pool > 0 &&
      !ctx.options.light?.gobo &&
      ctx.options.light?.gobo !== false &&
      lay.meta?.meadowShade !== 0
    ) {
      if (!(goboK > 0)) for (let q = FL_N * 3 * FL_N * 2 * 4; q < land.data.length; q++) land.data[q] = 1;
      else if (goboK < 1)
        for (let q = FL_N * 3 * FL_N * 2 * 4; q < land.data.length; q += 4)
          land.data[q] = 1 + (land.data[q] - 1) * goboK;
      bakePool(land.data, {
        O,
        L,
        ax,
        ay,
        hw,
        hh,
        pool: wide,
        ground: near,
        depth: P.poolShade,
        dapple: clamp(P.dapple, 0, 1.5),
      });
      poolG = 1;
    }
    const goboS = poolG ? 1 : goboK;
    let alp = null;
    const views = [];
    if (st.layout && P.alpine > 0)
      try {
        for (let i = 0; i < 8; i++) {
          const c = st.CAM.authoredCamera(T0 + ((T1 - T0) * (i + 0.5)) / 8),
            az = Math.atan2(c.target[2] - c.position[2], c.target[0] - c.position[0]);
          const half = Math.atan((Math.tan((c.fovY * Math.PI) / 360) * 16) / 9);
          if (
            !views.some((v) => Math.abs(Math.atan2(Math.sin(v.az - az), Math.cos(v.az - az))) < 0.1 && v.half >= half)
          )
            views.push({ az, half });
        }
        alp = bakeAlpine(land, { O, L, views, want: P.alpShare, ...(ctx.options.light?.alp || {}) });
      } catch (e) {
        console.warn('[light] alpine: ' + e);
      }
    st.alp = alp;
    st.fine = null;
    st.ownBal = null;
    if (alp && spliceLog.includes('ownBalance'))
      try {
        const txt = await (await fetch(new URL('../core/peaks.js', import.meta.url))).text();
        const b = {};
        for (const k of ['alpRock', 'alpDeep']) {
          const m = txt.match(new RegExp(`['"]light\\.${k}['"]\\s*:\\s*\\[\\s*([\\d.]+)\\s*,\\s*([\\d.]+)`));
          if (m && Math.abs(+m[1] - LIGHT[k]) < 1e-4) b[k] = +m[2];
        }
        if (Object.keys(b).length) {
          st.ownBal = b;
          for (const k in b) if (Math.abs(P[k] - LIGHT[k]) < 1e-4 && !(k in st.layK)) P[k] = b[k];
        }
      } catch {}
    if (alp?.swung && st.tile && spliceLog.includes('alpFine'))
      try {
        const cut = Math.max(O[1] + alp.rise * 0.12, alp.lo + Math.min(P.alpLow, 0) * (alp.top - O[1]) - 40);
        const f = bakeFine(st.tile, { K: alp.K, O, cut, ...(ctx.options.light?.fine || {}) });
        if (f) {
          const { generateMips } = await import('../../engine/gpu.js');
          dev.queue.writeTexture({ texture: st.tile.tex }, f.out, { bytesPerRow: st.tile.n * 4 }, [
            st.tile.n,
            st.tile.n,
          ]);
          generateMips(dev, st.tile.tex);
          st.fine = { cut, share: f.share };
        }
      } catch (e) {
        console.warn('[light] fine shadows: ' + e);
      }
    st.tile = null;
    st.gaps = null;
    if (st.layout && P.alpMist > 0)
      try {
        if (!views.length) {
          const c = st.CAM.authoredCamera(hunt0());
          views.push({ az: Math.atan2(c.target[2] - c.position[2], c.target[0] - c.position[0]), half: 0.4 });
        }
        const rise = alp ? alp.rise : Math.max(land.top - O[1], 150);
        st.gaps = bakeGaps(land, {
          O,
          views: views.filter((v) => v.half > 0.15).concat(views.some((v) => v.half > 0.15) ? [] : views),
          rise,
          high: O[1] + rise * 0.4,
          lift: P.alpMistH * 4,
        });
      } catch (e) {
        console.warn('[light] mist: ' + e);
      }
    dev.queue.writeTexture({ texture: r.keyMap }, toHalf(land.data), { bytesPerRow: FL_MAP.size[0] * 8 }, [
      FL_MAP.size[0],
      FL_N * 4,
    ]);
    let WD = null;
    if (st.layout && ctx.options.light?.wide !== false)
      try {
        const cams = [];
        for (const s of st.WL.SHOTS || []) {
          const a = Math.max(s.t0, T0),
            b = Math.min(s.t1, T1);
          if (b - a < 0.05) continue;
          const k = st.CAM.authoredCamera((a + b) / 2);
          if (Math.tan((k.fovY * Math.PI) / 360) > 0.15 || /establ|wide|vista|open/i.test(s.id || '')) cams.push(k);
        }
        if (cams.length) {
          WD = bakeWide(land, { O, L, cams, alp, P });
          dev.queue.writeTexture(
            { texture: r.keyMap, origin: [0, FL_N * 4, 0] },
            toHalf(WD.data),
            { bytesPerRow: FL_MAP.size[0] * 8 },
            [FL_MAP.size[0], FL_N],
          );
        }
      } catch (e) {
        console.warn('[light] wide: ' + (e.stack || e));
        WD = null;
      }
    st.wideAir = WD && { ...WD, data: null };
    const A = lay.air || {},
      FA = F?.air;
    let dens = 0.0003,
      fall = 0.0025,
      base = 0;
    let low = 0;
    {
      const H = land.levels[1].H;
      const a = Array.from({ length: 2000 }, (_, i) => H[(i * 7919) % H.length]).sort((p, q) => p - q);
      low = a[100];
    }
    const vol = r.stages.volumetric?.params;
    const given = Number.isFinite(A.pvDensity) ? A.pvDensity : A.density;
    let airAsk = 1,
      nearAsk = 1;
    if (given > 0) {
      dens = given;
      const fo = Number.isFinite(A.pvDensity) ? (A.pvFalloff ?? A.falloff) : A.falloff;
      if (fo > 0) fall = clamp(fo > 1 ? 1 / fo : fo, 0.0004, 0.02);
      base = Number.isFinite(A.pvDensity) ? (A.pvBase ?? A.base ?? 0) : Number.isFinite(A.base) ? A.base : 0;
      let at0 = dens * Math.exp(clamp(-fall * (O[1] - base), -6, 3));
      if (given > 0.02) at0 = 0.0001 + 0.0006 * Math.min(1, given);
      airAsk = clamp((at0 / 0.0003) ** 0.7, 0.25, 3);
    } else if (given === 0) airAsk = 0;
    else base = Math.min(0, low);
    if (A.haze?.density >= 0) nearAsk = clamp((A.haze.density / 0.0012) ** 0.7, 0, 3);
    else if (A.near?.haze >= 0) nearAsk = clamp((A.near.haze / 0.0009) ** 0.5, 0, 2.5);
    let mist = low < -8 ? 0.0012 : 0,
      mistF = 0.05,
      mistB = low;
    const M = A.mist;
    if (M && typeof M === 'object' && M.density > 0) {
      mist = clamp(M.density, 0, 0.01);
      if (M.falloff > 0) mistF = M.falloff > 1 ? 1 / M.falloff : M.falloff;
      if (Number.isFinite(M.base)) mistB = M.base;
      else if (Number.isFinite(M.top)) {
        mistB = Math.min(low, M.top - 5);
        mistF = 1.5 / Math.max(5, M.top - mistB);
      }
    } else if (typeof M === 'number') mist = clamp(M, 0, 0.01);
    const airT = isC(A.color) ? hue(mix3([1, 1, 1], hue(A.color), 0.25)) : [1, 1, 1];
    let veil = 0,
      veilB = O[1] - 10,
      veilF = 1 / 14,
      drop = 0,
      hv = [0, -1],
      edge0 = 1.5,
      lip = 5;
    if (st.layout) {
      try {
        const hc = st.CAM.authoredCamera(hunt.impact);
        let fx = O[0] - hc.position[0],
          fz = O[2] - hc.position[2];
        const fl = Math.hypot(fx, fz) || 1;
        fx /= fl;
        fz /= fl;
        hv = [fx, fz];
        const g = [];
        for (let d = 50; d <= 300; d += 25)
          for (let s = -0.3; s <= 0.31; s += 0.15)
            g.push(land.at(O[0] + (fx - fz * s) * d, O[2] + (fz + fx * s) * d).h - O[1]);
        g.sort((a, b) => a - b);
        drop = -g[g.length >> 1];
        veil = 0.003 * (0.4 + 0.6 * ss(2, 12, drop));
        veilB = O[1] - clamp(drop, 4, 40) * 0.6;
        veilF = 1 / clamp(drop * 0.8, 10, 24);
      } catch {}
      if (A.veil) {
        veil = A.veil.density ?? veil;
        veilB = A.veil.base ?? veilB;
        veilF = A.veil.falloff ?? veilF;
      }
      try {
        let m = 0.4;
        for (let t = hunt.gather - 2; t <= hunt.settle; t += 0.2) {
          const c = ev?.(t)?.com;
          if (c) m = Math.max(m, (c[0] - O[0]) * hv[0] + (c[2] - O[2]) * hv[1]);
        }
        edge0 = clamp(m + 0.7, 1.0, 3.5);
        const hc = st.CAM.authoredCamera(hunt.impact).position,
          back = Math.max(-((hc[0] - O[0]) * hv[0] + (hc[2] - O[2]) * hv[1]), 3),
          lips = [];
        for (let s_ = -2; s_ <= 2; s_++) {
          let best = -1e9,
            at = 0;
          for (let d = 1; d < 30; d += 0.25) {
            const e = (near(O[0] + hv[0] * d - hv[1] * s_, O[2] + hv[1] * d + hv[0] * s_) - hc[1]) / (back + d);
            if (e > best) {
              if (at > 2.5 && d > at + 3) {
                lips.push(at);
                break;
              }
              best = e;
              at = d;
            }
          }
        }
        lips.sort((x, y) => x - y);
        lip = clamp(lips.length >= 2 ? lips[lips.length >> 1] : 5, edge0 + 1.5, 10);
      } catch {}
      st.edge = { edge0, lip };
    }
    let ridges = [300, 850, 1500];
    if (st.layout)
      try {
        ridges = findRidges(land, O, hv[0], hv[1]);
      } catch {}
    st.ridges = ridges;
    let back = null;
    if (st.layout)
      try {
        let hc = st.CAM.authoredCamera(hunt.impact),
          ty = Math.tan((hc.fovY * Math.PI) / 360),
          pitch = 0,
          m = 0;
        const s = st.WL.shotAt?.(hunt.impact);
        if (s)
          for (let i = 0; i < 7; i++) {
            const a = Math.max(s.t0, T0),
              b = Math.min(s.t1, T1),
              c = st.CAM.authoredCamera(a + ((b - a) * (i + 0.5)) / 7);
            pitch +=
              (c.target[1] - c.position[1]) /
              (Math.hypot(c.target[0] - c.position[0], c.target[2] - c.position[2]) || 1);
            m++;
          }
        const tg = hc.target.slice();
        if (m) tg[1] = hc.position[1] + (pitch / m) * Math.hypot(tg[0] - hc.position[0], tg[2] - hc.position[2]);
        back = findBackdrop(land, O, hc.position, tg, ty, L);
      } catch (e) {
        console.warn('[light] backdrop: ' + e);
      }
    st.back = back;
    const glare = back ? ss(0.25, 0.6, back.bright) : 0;
    const capped = () => spliceLog.includes('standSun');
    st.air = { dens, fall, base, mist, mistF, mistB, low, veil, veilB, veilF, drop, ask: airAsk, nearAsk };
    const vis = (x, y, z) => {
      const a = land.at(x, z);
      return ss(-a.pen, a.pen, Math.max(y, a.h) + P.bias - a.ceil);
    };
    W.light = {
      alpKey: alp ? alp.K.slice() : null,
      params: P,
      cam: st.cam,
      grade: st.grade,
      at: land.at,
      sunVis: vis,
      hunt,
      state: st,
      coatLog,
      spliceLog,
      stats: {
        bakeMs: land.ms,
        skyMs: st.skyMs,
        lit: land.stats,
        samples: S,
        clear: st.stageClear,
        guard: st.guard || 0,
        cast: +cast.toFixed(2),
        gobo: +goboK.toFixed(2),
        trees: trees.length,
        casters: st.casters?.length || 0,
        ridges: ridges.map(Math.round),
        back: back && { near: Math.round(back.near), bright: +back.bright.toFixed(2) },
        alp: alp && {
          mid: +alp.mid.toFixed(2),
          swing: Math.round(alp.swing * 57.3),
          before: +alp.before.toFixed(2),
          after: +alp.after.toFixed(2),
          fine: st.fine ? +st.fine.share.toFixed(2) : 0,
          lo: Math.round(alp.lo),
          hi: Math.round(alp.hi),
        },
      },
    };
    W.tunables.light = P;
    W.tunables.flcam = st.cam;
    W.tunables.flgrade = st.grade;
    const peak0 = O[1] + Math.max(50, (land.top - O[1]) * 0.25),
      peakR = Math.max(100, (land.top - O[1]) * 0.5);
    const lh = Math.hypot(L[0], L[2]) || 1,
      lx = L[0] / lh,
      lz = L[2] / lh;
    const turnRaw = (E, cp) => {
      if (!E?.fwd || !cp) return 0;
      let vx = cp[0] - E.com[0],
        vz = cp[2] - E.com[2];
      const vl = Math.hypot(vx, vz) || 1;
      vx /= vl;
      vz /= vl;
      const fl = Math.hypot(E.fwd[0], E.fwd[2]) || 1,
        fx = E.fwd[0] / fl,
        fz = E.fwd[2] / fl;
      const sx = fz,
        sz = -fx,
        side = clamp((sx * vx + sz * vz) * 2, -1, 1) * (sx * lx + sz * lz);
      const back = ss(-0.5, -0.95, fx * lx + fz * lz) * ss(-0.2, 0.4, fx * vx + fz * vz);
      return Math.max(ss(-0.45, 0.2, side), back * 0.6);
    };
    const HZ = 30,
      curve = new Float32Array(Math.max(2, Math.ceil((T1 - T0) * HZ) + 2));
    if (ev)
      try {
        const raw = curve.map((_, i) => {
          const t = Math.min(T0 + i / HZ, T1);
          return turnRaw(ev(t), st.CAM.authoredCamera(t).position);
        });
        const shot = curve.map((_, i) => st.WL.shotIndex?.(Math.min(T0 + i / HZ, T1 - 1e-3)) ?? 0);
        const R = 12;
        for (let i = 0; i < raw.length; i++) {
          let a = 0,
            w = 0;
          for (let k = -R; k <= R; k++) {
            const j = i + k + 2;
            if (j < 0 || j >= raw.length || shot[j] !== shot[i]) continue;
            const g = Math.exp(-(k * k) / 50);
            a += raw[j] * g;
            w += g;
          }
          curve[i] = a / w;
        }
        st.turnCurve = curve;
      } catch (e) {
        console.warn('[light] turn: ' + e);
      }
    const turnAt = (cam, t, E) => {
      if (!cam?.position) return 0;
      if (st.turnCurve && st.lensOf(cam, t).authored) {
        const x = clamp((t - T0) * HZ, 0, curve.length - 1.001),
          i = x | 0;
        return curve[i] + (curve[i + 1] - curve[i]) * (x - i);
      }
      return turnRaw(E, cam.position);
    };
    st.turnAt = (t) => turnAt(st.CAM.authoredCamera(t) && { ...st.CAM.authoredCamera(t), shotId: 'x' }, t, ev?.(t));
    const shotK = new Map(),
      shotV = new Map();
    const lensK = (cam, t, own) => {
      const ty = Math.tan(cam.fovY / 2);
      if (!own || !st.WL.shotAt) return ty;
      const s = st.WL.shotAt(t);
      if (!s) return ty;
      let k = shotK.get(s);
      if (k === undefined) {
        k = 0;
        try {
          const a = Math.max(s.t0, T0),
            b = Math.min(s.t1, T1),
            tm = (a + b) / 2,
            c = st.CAM.authoredCamera(tm),
            fp = ev?.(tm)?.com;
          const dist = fp ? Math.hypot(fp[0] - c.position[0], fp[2] - c.position[2]) : c.focusDist || 14;
          const t0_ = Math.tan((c.fovY * Math.PI) / 360);
          k = Math.max(t0_, (dist * t0_ * 32) / 9 / 50);
          if (/establ|wide|vista|open/i.test(s.id || '') || (/exit|leave|depart/i.test(s.id || '') && k > 0.12))
            k = Math.max(k, 0.2);
          const dx = c.target[0] - c.position[0],
            dz = c.target[2] - c.position[2],
            dl = Math.hypot(dx, dz) || 1;
          const eye = fp ? Math.max(c.position[1] - near(fp[0], fp[2]), 0.2) : 1;
          shotV.set(s, {
            id: String(s.id || ''),
            axis: [dx / dl, dz / dl],
            w: (dist * t0_ * 32) / 9,
            stretch: 2 ** Math.round(Math.log2(clamp(dist / eye, 2, 16))),
          });
        } catch {}
        shotK.set(s, k);
      }
      return Math.max(ty, k);
    };
    const U_ = P;
    P = rlEffective(U_);
    st.E = P;
    st.field = await st.fieldLoad;
    if (st.layout)
      setupRemaster({ r, W, F, st, P: U_, O, L, ax, ay, near, land, hunt, T0, T1, ev, alp, FL_N, trees, WD });
    const GD = await st.giLoad;
    const GS = W.tunables.gi;
    st.gi = GD ? createGI(r, GD, ctx.options.light?.gi || {}, GS) : null;
    W.light.gi = st.gi;
    let last = '',
      gen = 0,
      curveKey = '';
    const airCurve = (close, rc = close, one = 0) => {
      const out = [];
      close += (ONE_MIX - close) * one;
      for (let i = 0; i < 12; i++) {
        const d = 10 * 2 ** i,
          far = ss(250, 2000, d),
          high = ss(1200, 4000, d);
        const c = AIR_WIDE[i] + (AIR_CLOSE[i] - AIR_WIDE[i]) * close * P.closeDepth;
        const kN = P.nearAir * P.veilNear * nearAsk,
          kF = P.farAir * Math.max(0.2, 1 + (P.alpAir - 0.4) * 0.8 * high);
        const add = st.rl
          ? rlAirAdd(i, rc, clamp(P.remaster, 0, 1.5) * P.rlAir) * (1 - one) +
            oneHaze(i, one * P.rlHaze * P.air * P.nearAir)
          : 0;
        out.push(
          Math.max(
            0,
            c * (kN + (kF - kN) * far) * P.air * airAsk * P.haze * (1 + (P.closeAir - 1) * close * (1 - one)),
          ) + add,
        );
      }
      return out;
    };
    st.airCurve = airCurve;
    const D = (i, a, b, c, d) => api.data(i, [a, b, c, d]);
    st.sync = (cam, t) => {
      const key = Object.values(U_).join() + spliceLog.length + GS.on + ',' + GS.view + ',' + GS.sky + ',' + GS.bounce;
      if (key !== last) {
        rlEffective(U_, P);
        last = key;
        gen++;
        applyRig(r);
        const sk = st.skyK * P.skyBg,
          tall = P.skyTall * (alp ? clamp(alp.rise / Math.max(alp.near, 1000) / 0.3, 1, 1.5) : 1);
        st.sky.set(
          [sk, sk, sk],
          200,
          0.4 * P.skyGlow,
          st.layout ? P.skyWarm : 0,
          tall,
          P.skyLevel,
          P.skyCloud,
          P.skyChroma,
        );
        {
          const L0 = (0.3 / st.exposure) * P.airLight * P.airGain,
            T0 = tint(airT, -P.airCool);
          const col = (h, k) => hue(hue(h).map((v, i) => v * T0[i])).map((v) => v * L0 * k);
          D(67, ...col(AIR_NEAR, 0.9), Math.max(P.hazeCap, 0.05));
          D(68, ...col(AIR_FAR, 1.05), clamp(P.airFall, 0, 1));
          D(69, ...hue(AIR_WARM), clamp(P.airWarm * (0.5 + 0.8 * P.sunAir), 0, 1.5));
          D(
            70,
            P.drain,
            alp ? clamp(P.alpMass, 0, 1) : 0,
            clamp(0.35 * ((P.veil / 0.45) * 0.6 + P.mist * 0.4), 0, 1.5),
            st.layout && P.skyWarm > 0 ? P.horizon * Math.min(P.skyWarm, 1) : 0,
          );
          D(72, P.dapple, P.standDeep, P.standForm, st.layout ? P.woodShade : 0);
          D(73, st.layout ? P.skyWarm : 0, tall, P.skyLevel, P.skyChroma);
          D(75, P.shafts, P.snowHold, 0, 0);
        }
        D(0, 1, P.land, P.farWood, P.gobo * goboS);
        D(1, ...LV, canopyH);
        D(2, 1, P.bounce, P.occ, P.micro);
        D(3, ...st.skyUp, P.ambGain);
        D(4, ...st.bounce, P.sunGain);
        D(5, dens * P.air, fall / Math.max(P.airH, 0.05), base, mist * P.mist);
        D(6, mistF / P.mistH, mistB, P.airShade, P.airGain);
        D(7, ...tint(airT, -P.airCool), wide ? wide.fx : 0);
        D(8, back ? back.near : 500, P.alpShade, clamp(P.alpBody, 0, 1), st.layout ? 40 : 60);
        D(9, ...O, wide ? wide.fz : -1);
        D(11, P.coatLeak, P.coatRim, P.coatSun, st.gaps ? P.alpMist : 0);
        D(13, P.coatForm, P.coatKeep, P.coatSunSat, P.coatEase);
        D(14, P.contact, P.contactLen, P.contactSnow, P.contactOld);
        D(15, P.coatGriz, P.coatWhite, P.coatShape, clamp(6.3 / Math.max(P.coatFill, 0.5), 0.5, 3) * 0.9 + 0.1);
        D(16, P.breakup, P.breakScale, P.spec, P.trans);
        D(17, P.bias, P.twigViolet, P.goboCoat, 0);
        D(18, ...win);
        D(19, ...O, P.hunt);
        D(20, huntR, 0, P.deep, 0);
        const hosted = st.layout ? 1 : 0;
        D(21, hosted ? P.crown : 1, P.crownFill * hosted, P.crownOpen * hosted, P.crownGlow * hosted);
        D(22, veil * P.veil, veilF / P.veilH, veilB, P.crater);
        D(23, P.glint, P.veilPatch, P.veilSun, Math.max(0.05, P.veilCap));
        D(24, O[0], O[2], O[1], P.crownNear);
        D(25, P.roll, P.farSnow, P.crownVar, st.fine ? st.fine.cut : 0);
        const shadeAir = mul3(hue(mix3(hue(st.skyUp), [1, 1, 1], 0.25)), lum(st.skyUp) * 0.75);
        D(26, ...shadeAir, Math.max(0.05, st.skyK * P.skyBg * 0.8));
        D(27, P.crownWarm, P.barkEase, P.matte, P.mistSun);
        D(28, ...hue(mix3([1, 1, 1], GOLD, P.gold)), P.coatSplit);
        D(29, ...hue(mix3([1, 1, 1], BLUE, P.blue).map((v) => Math.max(v, 0.3))), lum(st.sky.band || st.sky.horizon));
        D(30, ...hue(DAWN), P.dawn);
        D(31, ...hue(UPPER), P.dawnH);
        D(32, P.calm * hosted * ownCalm, P.farSun * hosted, P.farAt, hosted ? P.nearCrown : 1);
        const mx = (hunt.p0[0] + hunt.p1[0]) / 2 - O[0],
          mz = (hunt.p0[2] + hunt.p1[2]) / 2 - O[2];
        D(33, hv[0], hv[1], -hv[1] * mx + hv[0] * mz, 0.5 + hunt.length * 0.4);
        D(34, P.quality, P.airWarm, P.crownSplit * hosted, hosted ? P.crownSat : 1);
        D(35, ...ax, 0.5 / hw);
        D(36, ...ay, 0.5 / hh);
        D(37, ...mul3(hue(PEAK), P.peakSun), peak0);
        D(38, ...mul3(hue(PEAK_SH), P.peakShade), peakR);
        D(39, P.sheen, P.glow * hosted, P.calmSurf * hosted * ownCalm, P.peak * hosted);
        const litS = 0.8 * st.litSnow;
        if (alp) {
          const post = mul3(hue(PEAK), P.peakSun * (1 + P.farSun * hosted)),
            gd = hue(mix3([1, 1, 1], GOLD, P.gold));
          D(44, ...alp.K, P.alpine);
          D(
            45,
            ...mul3(
              hue(mix3(hue(ALP), hue(CREAM), P.alpCream)),
              litS * P.alpGain * (1 + 0.15 * Math.min(P.farAir * P.air * airAsk, 2) + 0.12 * clamp(P.scale, 0, 1.5)),
            ).map((v, i) => v / (post[i] * gd[i])),
            alp.lo + P.alpLow * (alp.top - O[1]),
          );
        } else D(44, 0, 1, 0, 0);
        D(
          46,
          alp ? Math.max((alp.hi - alp.lo) * (1 - 0.25 * clamp(P.alpBody, 0, 1)), 50) : 100,
          P.alpRock,
          litS,
          alp ? alp.near * 0.8 : 2000,
        );
        {
          const fi = (flatIrr(L[1]) / Math.PI) * 1.06,
            lit = hue(
              [0, 1, 2].map(
                (i) => (st.sunE[i] * fi * 1.1 + st.skyUp[i] * 1.15) * hue(mix3([1, 1, 1], GOLD, P.gold))[i],
              ),
            );
          D(49, ...lit, P.spray);
        }
        D(
          56,
          alp && !alp.swung ? P.alpOwn : st.fine ? -Math.max(P.alpFine, 1e-3) : 0,
          P.alpRelief,
          alp ? 1 / (clamp(alp.mid, 0.2, 0.65) + 0.04) : 2.5,
          alp ? alp.far * 1.1 : 5000,
        );
        {
          const warm = hue(mix3([1, 1, 1], STAND, P.standWarm * 2.5));
          const on = hosted && capped();
          const fh = (hosted * P.farHold * litS) / ((1 + P.farSun) * P.peakSun);
          const own =
            tp && tp.crownSun > 0 && !spliceLog.includes('standOwn') ? clamp((2 / tp.crownSun) ** 0.8, 0.7, 1.8) : 1;
          const held = spliceLog.includes('twig') || spliceLog.includes('twig2');
          const tw = hue(tint(TWIG, P.twigWarm));
          const pre = held ? warm : hue(mix3(warm, [tw[0] / 1.9, tw[1] / 0.85, tw[2] / 0.45], P.winter * 0.8));
          const win_ = hosted * P.winter * (spliceLog.includes('standMuted') ? 0.7 : 1);
          if (on) {
            D(47, ...mul3(pre, P.standSun * own), P.standAmb);
            D(50, ...mul3(pre, P.standFar * own), P.standCon);
            D(54, ...mul3(tint([1, 1, 1], -P.standCool), P.standFarAmb), P.ridgeAir);
            D(57, win_, P.alpDeep, P.barkAmb, fh);
            D(59, ...mul3(tint([1, 1, 1], P.barkWarm), P.barkSun), P.heroSun / own);
          } else {
            D(47, 0, 0, 0, 1);
            D(50, 1, 1, 1, P.standCon);
            D(54, 1, 1, 1, P.ridgeAir);
            D(57, win_, P.alpDeep, 1, fh);
            D(59, 1, 1, 1, hosted ? P.heroSun : 0);
          }
          D(60, ...tw, Math.max(0.01, P.frostHold * litS));
          if (wide) D(63, wide.x, wide.z, wide.ha * P.poolSize, wide.hd * P.poolSize);
          if (hosted) D(51, ...mul3(warm, P.woodSun), P.woodAmb);
          else D(51, 0, 0, 0, 1);
          D(52, ...hue(SUNAIR), P.sunAir * hosted);
          D(53, P.ridges * hosted, ...ridges);
          const q = P.quality < 0.75 ? 0 : 1;
          D(55, P.relief * q, P.crevice * q, 0, P.reliefSnow * q);
          D(58, alp ? P.alpLayers : 0, P.ridgeLift, hosted * P.twigHold * litS, P.sapling);
        }
        st.quality = P.quality;
        st.glintRef = st.litSnow;
        if (st.gi) {
          st.gi.shape(P, st);
          st.gi.rows(D, P);
          if (st.gi.on) D(13, 0, st.gi.K.coatKeep, P.coatSunSat, P.coatEase);
        } else D(52, 0, 0, 0, 0);
      }
      st.giBudget.frame(t);
      const E = ev?.(t),
        c = E?.com || [0, 0.3, 0],
        a = land.at(c[0], c[2]);
      const turn = turnAt(cam, t, E);
      st.turn = turn;
      {
        const own = cam ? st.lensOf(cam, t).authored : true;
        const pw = wide && own && t >= wide.t0 && t < wide.t1 ? P.pool : 0;
        D(61, pw, P.coatFace * (1 + 0.12 * turn), P.alpRockAmb, P.poolCalm);
        D(17, P.bias, P.twigViolet, P.goboCoat, pw * poolG);
        D(
          62,
          st.layout ? P.coatPale / st.exposure : 0,
          P.coatPaleSlope,
          1 + (P.poolCoat - 1) * pw,
          1 + (P.poolSat - 1) * pw,
        );
        const ty = cam ? lensK(cam, t, own) : 0.3;
        const close = cam && own && st.layout ? ss(0.2, 0.11, ty) * (pw > 0 ? 0 : 1) : 0;
        const open_ = cam && own && st.layout ? ss(0.12, 0.19, ty) : 0;
        st.open = open_;
        const sv_ = cam && own ? shotV.get(st.WL.shotAt?.(t)) : null;
        st.close = pw > 0 ? 0 : close;
        st.closeW = sv_ ? sv_.w : 0;
        st.closeId = sv_ ? sv_.id : '';
        st.axis = sv_ ? sv_.axis : null;
        st.stretch = sv_ ? sv_.stretch : 8;
        const sc = alp ? P.scale * open_ : 0;
        st.scale = sc;
        const bk = cam && own && st.layout ? ss(0.1, 0.065, ty) : 0;
        D(10, P.coat, 0, P.hazeCap, P.coatSat);
        {
          const one = atOn(st, U_);
          const ww = st.metering && P.wideMeter <= 0 ? 0 : open_ + (1 - open_) * one;
          wideRows(
            D,
            WD,
            P,
            ww,
            (0.3 / st.exposure) * P.airLight * P.airGain,
            clamp(P.air * airAsk * P.haze, 0.5, 1.6) * (0.5 + 0.5 * P.farAir),
          );
          const eb =
            close > 0.5 &&
            sv_ &&
            !st.metering &&
            (/hunt|pounce|leap/i.test(sv_.id) || (!/stalk|walk|approach/i.test(sv_.id) && sv_.w < 3.2))
              ? P.edgeBreak
              : 0;
          D(87, eb, lip, edge0, lip + 45);
        }
        D(20, huntR, P.farAir, P.deep, sc);
        const rc = st.rl && cam && own ? Math.max(close, st.rl.closeAt(t)) : close;
        const one = atOn(st, U_);
        const ck = gen + '|' + close.toFixed(3) + '|' + rc.toFixed(3) + '|' + one;
        if (ck !== curveKey) {
          curveKey = ck;
          const cv = airCurve(close, rc, one);
          for (let i = 0; i < 3; i++) D(64 + i, ...cv.slice(i * 4, i * 4 + 4));
        }
        D(71, c[0], c[1], c[2], E ? 1 : 0);
        const foc = cam ? st.lensOf(cam, t).focus : 14;
        D(74, st.skyK * P.skyBg, close, foc, P.foxShade);
        const cb = (st.cam?.closeBlur ?? 24) * P.blur;
        D(
          76,
          st.layout ? P.woodForm : 0,
          clamp(P.woodDeep, 0, 0.8),
          close > 0.5 && cb > 10 && r.stages.post?.params?.dof !== false ? foc + clamp(240 / cb, 8, 20) : 0,
          st.layout ? Math.max(1 + (P.midShade - 1) * open_, 0.1) : 1,
        );
        D(
          77,
          ...hue(mix3([1, 1, 1], [1.06, 1.0, 0.84], clamp(P.wideGold * open_ + P.closeGold * close, 0, 2))),
          st.layout ? clamp(P.midWarm, 0, 1.5) : 0,
        );
        const stp = clamp(P.steps, 0, 1) * close * (1 - one);
        D(78, stp, P.stepLift, clamp(P.stepDeep, -1, 0.8), P.stepShade);
        D(
          79,
          P.stepForm,
          alp ? clamp(P.alpClear, 0, 0.8) : 0,
          st.layout ? Math.max(P.footAir, 0.01) : 0,
          stp > 0 ? 1 + (P.stepCrown - 1) * stp : 0,
        );
        const qq = P.quality < 0.75 ? 0 : st.gi?.on ? st.gi.K.relief : 1;
        D(55, P.relief * qq, P.crevice * qq, clamp(P.backdrop, 0, 1) * bk, P.reliefSnow * qq);
        if (back) {
          const sh = P.backH * back.span;
          D(
            12,
            P.backTop * bk * (1 - 0.7 * glare) * (spliceLog.includes('ownCatch') ? 0.75 : 1),
            back.e0 + sh,
            back.e1 + sh,
            P.backDepth * bk * (1 - 0.5 * glare) * (spliceLog.includes('ownVeil') ? 0.7 : 1),
          );
        }
        D(48, 1 + (P.coatTurnSat - 1) * turn, st.gi?.on ? st.gi.K.kick : 1, 1, st.layout ? P.alpAir : 0);
        st.rl?.rows(D, P, { close: st.close, open: open_, focus: foc, id: st.closeId, t, own: !!cam && own });
      }
      D(43, 2 ** (-P.coatTurn * turn), P.coatKnee / st.exposure, P.coatHold, P.coatRich);
      const sv = 1 + (a.sky - 1) * P.occ;
      const lit = Math.max(Math.min(a.bounce, 1.2), 0.6 * P.hunt) * vis(c[0], c[1], c[2]);
      const b = [0, 1, 2].map(
        (i) =>
          [0.88, 0.91, 0.95][i] * (((st.sunE[i] * Math.max(L[1], 0.03)) / Math.PI) * lit + st.skyUp[i] * sv) * P.bounce,
      );
      const cw = P.coatCool,
        ct = hue([1 - cw, 1, 1 + cw * 1.2]),
        hl = Math.hypot(L[0], L[2]) || 1;
      const small = st.closeW > 0 ? ss(3, 8, st.closeW) : 0,
        fillK = P.coatFill * (1 + (Math.max(1, 6.0 / Math.max(P.coatFill, 1)) - 1) * 0.6 * small);
      const env = (n) => {
        const w = 0.5 + 0.5 * n[1],
          sh = evalSH(r.sh, n),
          hid = (1 - sv) * w;
        const e = [0, 1, 2].map((i) => {
          const bo = b[i] * P.coatBounce;
          return (
            Math.max(sh[i] - (1 - w) * st.bounce[i], st.skyUp[i] * w * 0.35) * sv +
            bo * (1 - w) +
            hid * (bo * 0.45 + st.skyUp[i] * 0.1)
          );
        });
        return sat3(e, P.coatFillSat).map((v, i) => Math.max(v, 0) * ct[i] * fillK);
      };
      const side = [0, 1, 2].map((i) => 0);
      for (const n of [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 0, 1],
        [0, 0, -1],
      ])
        env(n).forEach((v, i) => (side[i] += v / 4));
      if (st.gi?.on) st.gi.coat(D, P, st, c, c[1] - near(c[0], c[2]), lum(st.skyUp) * P.coatFill, ct);
      else {
        D(40, ...env([0, 1, 0]), P.coatForm * 0.35);
        D(41, ...side, L[0] / hl);
        D(42, ...env([0, -1, 0]), L[2] / hl);
      }
    };
    st.sync(null, 0);
    return { name: 'light', order: -1100 };
  },
  off(on) {
    api_.data(0, [on ? 1 : 0, P.land, P.farWood, 0]);
  },
};

export const ownsLight = true;
export function early(ctx) {
  if (!api_) console.warn('[light] ext/light/ext.js is missing; install the whole light part');
}

import { deferLoad } from '../../engine/compile.js';
