import { toHalf } from '../../../../engine/half.js';
import { LOCAL } from '../../../../engine/light/local.js';
import { bakeLut, LUT_N } from './tone.js';
import * as S from './passes.js';
import { shapeFill } from './fill.js';
import { shapeMass } from './mass.js';
import { brickGains } from './brick.js';
import { drawSky } from '../../../../engine/spd/load/cache-look.js';
import * as LOOKS from './looks.js';
import { timedAt, gradesOf } from './timed.js';
import { filmShots } from '../../../shots.js';
import { refresh } from '../../../camera.js';
import { ZONE_WGSL, packZone } from './local.js';

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const one = [1, 1, 1];
const LIGHT = {
  direct: one,
  leaf: 1,
  fill: one,
  fillSat: 1,
  leafTint: one,
  leafSat: 1,
  slope: 1,
  pivot: 2.5,
  lim: 1.5,
  leafFill: 1,
  dim: one,
  ease: 0,
  bright: one,
  knee: 4,
  out: one,
  sky: 1,
  outSat: 1,
  skySat: 1,
  skyKnee: 30,
  outCon: 1,
  hardTint: one,
  hardSat: 1,
  tree: null,
  treeSat: null,
  spill: 0,
  spillTint: one,
  spillLeaf: 0.5,
  fillEase: 0,
  fillKnee: 1,
  leafEase: null,
  spillOcc: 0,
  limUp: null,
  upHard: 1,
  spareHard: 0,
  brick: 0,
  green: 1,
  greenSun: null,
};
const AIR = {
  sun: 1,
  amb: 1,
  beams: 1,
  stripes: 1,
  near0: 0.5,
  near1: 4.5,
  fwd: 0.6,
  cap: 2.2,
  tint: one,
  sep: 1,
  ext: 0.004,
  glow: 0.03,
  outAmb: 0.3,
  start: 0,
  outTint: one,
  fall: 0,
  hum: 0,
  humSun: 1,
  max: 100,
  humAmb: 1,
  humTint: one,
  mist: 1,
  overOut: 1,
  neutral: 0.4,
  outMax: 1,
};
const LENS = { glare: 0.04, wide: 0, vig: 0.5, grain: 0.003, hold: 0, pivot: 0, lift: 0, gain: 1, tint: one };

const packLight = (o) => {
  const l = { ...LIGHT, ...o };
  return [
    ...l.direct,
    l.leaf,
    ...l.fill,
    l.fillSat,
    ...l.leafTint,
    l.leafSat,
    l.slope,
    l.pivot,
    l.lim,
    l.leafFill,
    ...l.dim,
    l.ease,
    ...l.bright,
    l.knee,
    ...l.out,
    l.sky,
    l.outSat,
    l.skySat,
    l.skyKnee,
    l.outCon,
    0,
    1,
    0,
    0,
    ...l.hardTint,
    l.hardSat,
    ...(l.tree || l.out),
    l.treeSat ?? l.outSat,
    ...l.spillTint,
    l.spill,
    l.spillLeaf,
    l.fillEase,
    l.fillKnee,
    l.leafEase ?? l.ease,
    l.spillOcc,
    l.limUp ?? l.lim,
    l.upHard,
    l.spareHard,
    l.brick,
    l.green,
    l.greenSun ?? l.green,
    0,
  ];
};
const packAir = (o) => {
  const a = { ...AIR, ...o };
  return [
    a.sun,
    a.amb,
    a.beams,
    a.stripes,
    a.near0,
    a.near1,
    a.fwd,
    a.cap,
    ...a.tint,
    a.sep,
    a.ext,
    a.glow,
    a.outAmb,
    a.start,
    ...a.outTint,
    a.fall,
    a.hum,
    a.humSun,
    a.max,
    a.humAmb,
    ...a.humTint,
    a.mist,
    a.overOut,
    a.neutral,
    a.outMax,
    a.hold || 0,
  ];
};
const packLens = (o) => {
  const a = { ...LENS, ...o };
  return [a.glare, a.wide, a.vig, a.grain, a.hold, a.pivot, a.lift, a.gain, ...a.tint, 0];
};

function install(r, want) {
  const pc = r.post,
    d = r.device,
    R = S.route(pc),
    n0 = pc.jobs.length;
  const ub = (n) => ({
    buffer: d.createBuffer({ size: n * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
  });
  const G = (r.grade = {
    R,
    uL: ub(S.NL),
    uA: ub(8),
    uF: ub(3),
    uZ: ub(3),
    look: null,
    own: [],
    cam: new Float32Array(4),
    held: null,
    now: {},
  });
  if (want.light) pc.mk('gradeLight', S.LIGHT, 'rgba16float', S.MULTIPLY);
  if (want.air && pc.P.vol) pc.mk('gradeAir', S.AIR, 'rgba16float');
  if (want.zone && pc.P.le3 && ZONE_WGSL) pc.mk('heirZone', ZONE_WGSL, 'rgba16float');
  if (want.tone && pc.P.film) pc.mk('gradeFilm', S.FILM, r.format);
  G.ready = Promise.all(
    pc.jobs.splice(n0).map((j) => j.catch((e) => console.warn('grade: pass unavailable:', e?.message || e))),
  );
  r.frameHooks.push((cam, t) => {
    const k = G.look;
    if (!k) return;
    if (k.untrim && r.trims) r.trims = null;
    const H = G.held;
    if (H) {
      const v = timedAt(k.timed, t, G.now),
        s = pc.set;
      r.env.exposure = H.exposure * 2 ** v.ev;
      s.contrast = H.contrast * v.contrast;
      s.sat = H.sat * v.sat;
      s.warm = H.warm + v.warm;
      const Z = H.zone;
      if (Z && (Z.high !== v.high || Z.low !== v.low || Z.pivot !== v.pivot || Z.band !== v.band)) {
        Z.high = v.high;
        Z.low = v.low;
        Z.pivot = v.pivot;
        Z.band = v.band;
        const u = Z.now;
        u.set(Z.base);
        u[0] += v.pivot;
        u[1] = Math.max(0, u[1] + v.band);
        u[4] = Math.max(0, u[4] + v.low);
        u[5] = Math.max(0, u[5] + v.high);
        d.queue.writeBuffer(G.uZ.buffer, 0, u);
      }
    }
    if (k.light) {
      G.cam.set(cam.position);
      G.cam[3] = 0;
      d.queue.writeBuffer(G.uL.buffer, 128, G.cam);
    }
    if (k.rain != null) r.rainGain = k.rain;
  });
  r.features.push({
    after_gi(e) {
      if (G.look?.light && pc.P.gradeLight?.pipe && !r.env.debugView && !pc.set.giDebug)
        pc.pass(e, 'gradeLight', pc.lit, { col: r.hdrTex, ind: r.indTex, alb: r.albTex, G: G.uL }, true);
    },
  });
  return G;
}

export async function apply(engine, r, look) {
  const G = r.grade || install(r, look || {}),
    pc = r.post,
    d = r.device;
  const b = (G.base ||= {
    sunE: [...r.sunE],
    set: { ...pc.set },
    env: {
      exposure: r.env.exposure,
      giStrength: r.env.giStrength,
      giSat: r.env.giSat,
      farDim: r.env.farDim,
      glassSun: r.env.glassSun,
    },
    sky: r.skyTex,
    probes: r.probeTex,
  });
  await G.ready;
  for (const k in G.R) delete G.R[k];
  for (const t of G.own) t.destroy();
  G.own = [];
  if (G.look?.rain != null) r.rainGain = 1;
  Object.assign(pc.set, b.set);
  Object.assign(r.env, b.env);
  r.sunE = [...b.sunE];
  pc.localSet = null;
  r.skyTex = b.sky;
  r.probeTex = b.probes;
  G.look = look;
  G.held = null;
  G.grades = [];
  if (look) {
    if (look.sun) {
      const y = lum(b.sunE),
        c = look.sun.color || b.sunE,
        k = look.sun.mix ?? 1,
        cy = lum(c);
      r.sunE = b.sunE.map((v, i) => (v / y + (c[i] / cy - v / y) * k) * y * (look.sun.gain ?? 1));
    }
    Object.assign(pc.set, look.set);
    Object.assign(r.env, look.env);
    if (look.exp) r.env.exposure = b.env.exposure * look.exp;
    if (look.local) pc.localSet = { ...LOCAL, ...look.local };
    if (look.meter) {
      if (r.meter) Object.assign(r.meter, look.meter);
      else engine.meterOptions = { ...engine.meterOptions, ...look.meter };
    }
    const pre = b.probes && r.bakes?.graded?.tex === b.probes ? r.bakes.graded : null;
    if (!pre && look.fill && r.probeInfo) {
      r.probeTex = await shapeFill(r, look.fill, b.probes);
      G.own.push(r.probeTex);
    }
    if (!pre && look.mass && r.probeInfo && engine.options.tune?.['grade.mass'] !== 0) {
      r.probeTex = await shapeMass(r, look.mass, r.probeTex);
      G.own.push(r.probeTex);
    }
    if (look.sky) {
      r.skyTex = drawSky(r, look.sky);
      G.own.push(r.skyTex);
    }
    const T = engine.options.tune || {};
    if (look.light) {
      const l = {
        ...look.light,
        ...(T['grade.spill'] === 0 ? { spill: 0 } : {}),
        ...(T['grade.spread'] === 0 ? { slope: 1 } : {}),
        ...(T['grade.brick'] === 0 || !r.probeInfo ? { brick: 0 } : {}),
        ...(T['grade.green'] === 0 ? { green: 1, greenSun: 1 } : {}),
      };
      const u = packLight(l);
      d.queue.writeBuffer(G.uL.buffer, 0, new Float32Array(u));
      G.brick = l.brick > 0 ? (pre ? pre.brick : await brickGains(r, { ...LIGHT, ...l })) : null;
      if (G.brick) d.queue.writeBuffer(G.uL.buffer, u.length * 4, G.brick);
    }
    const zone = look.zone && T['grade.zone'] !== 0 ? packZone(look.zone) : null;
    if (zone) {
      d.queue.writeBuffer(G.uZ.buffer, 0, zone);
      G.R.le3 = { to: 'heirZone', res: { K: G.uZ } };
    }
    if (look.timed?.length && T['grade.timed'] !== 0) {
      G.held = {
        exposure: r.env.exposure,
        contrast: pc.set.contrast,
        sat: pc.set.sat,
        warm: pc.set.warm || 0,
        zone: zone && { base: zone, now: new Float32Array(zone), high: 0, low: 0, pivot: 0, band: 0 },
      };
      G.grades = gradesOf(look.timed);
    }
    if (look.air) {
      d.queue.writeBuffer(G.uA.buffer, 0, new Float32Array(packAir(look.air)));
      G.R.vol = { to: 'gradeAir', res: { G: G.uA } };
    }
    if (look.tone) {
      const t = d.createTexture({
        size: [LUT_N, LUT_N, LUT_N],
        dimension: '3d',
        format: 'rgba16float',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
      d.queue.writeTexture(
        { texture: t },
        bakeLut(look.tone, toHalf),
        { bytesPerRow: LUT_N * 8, rowsPerImage: LUT_N },
        [LUT_N, LUT_N, LUT_N],
      );
      G.own.push(t);
      d.queue.writeBuffer(G.uF.buffer, 0, new Float32Array(packLens(look.lens)));
      G.R.film = { to: 'gradeFilm', res: { lut: t, G: G.uF } };
    }
  }
  r._rebuildFrameBG();
}

export function merge(parts) {
  const o = {};
  for (const p of parts)
    for (const k in p) o[k] = p[k] && typeof p[k] === 'object' && !Array.isArray(p[k]) ? { ...o[k], ...p[k] } : p[k];
  return o;
}
const pick = (engine) => {
  const t = engine.options.tune?.grade;
  if (t === 0) return null;
  const parts = Object.entries(LOOKS)
    .filter(([k, v]) => v && typeof v === 'object' && engine.options.tune?.['grade.' + k] !== 0)
    .map((x) => x[1]);
  return parts.length ? merge(parts) : null;
};
export default {
  env(engine, r) {
    const k = pick(engine);
    if (k && r.post?.mk && r.post.P) {
      install(r, k);
      r.grade.preKey = JSON.stringify([k.fill, k.mass, k.light, k.env]);
    }
  },
  async afterLoad(engine, r) {
    for (const s of filmShots()) refresh(s);
    const k = pick(engine);
    if (r.grade && k) await apply(engine, r, k);
  },
};
