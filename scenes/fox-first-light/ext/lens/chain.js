import { texture, uniformBuffer } from '../../engine/gpu.js';
import { HDR_FORMAT } from '../../engine/renderer.js';
import { blurSpans } from '../../modules/post/blurspans.js';
import { authoredCamera, foxMotionPoints, SENSOR_HEIGHT_MM } from '../../world/camera.js';
import { BEATS, TIMELINE } from '../../world/layout.js';
import { makePass, B } from '../../modules/post/pass.js';
import { remap } from '../../modules/post/perf_upscale.js';
import { MB_TILE, MB_TILE_WGSL, MB_NEIGH_WGSL, MB_GATHER_WGSL } from '../../modules/post/mblur.js';
import { BLOOM_DOWN_WGSL, BLOOM_UP_WGSL, SUNVIS_WGSL } from '../../modules/post/bloom.js';
import { GRADE_VEC4S, packGrade } from '../../modules/post/grade.js';
import { lensTaa, COV_WGSL } from './taa.js';
import { TILE, PRE_WGSL, MIP_WGSL, TILE_WGSL, TILEX_WGSL, TILEY_WGSL, gatherWGSL, POST_WGSL } from './dof.js';
import { lensFinal } from './final.js';
import { withLut, makeLut } from './lut.js';

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function keyedStops(t) {
  return 0;
}

const TRIM_IDX = {
  ev: 58,
  farEv: 68,
  midEv: 69,
  fill: 75,
  toe: 64,
  shoulder: 65,
  hazeContrast: 48,
  midContrast: 57,
  snowLift: 31,
  coatLift: 41,
  coatSat: 42,
};

export function createChain(r, ctx, params, K) {
  const device = r.device;
  const world = ctx?.world;
  const ubo = uniformBuffer(device, 15 * 16, 'lensPostU');
  const gbo = uniformBuffer(device, GRADE_VEC4S * 16, 'lensGrade');
  const xbo = uniformBuffer(device, 8 * 16, 'lensU');
  const U = new Float32Array(60),
    G = new Float32Array(GRADE_VEC4S * 4),
    X = new Float32Array(32);
  const T = HDR_FORMAT;
  const up = r.scale < 1,
    uo = ctx?.options?.upscale || {};
  const rm = (c) => (up ? remap(c) : c);
  const pass = (label, code, entries, targets) => {
    const P = makePass(r, 'lens_' + label, code, [...entries, B.ubo(7), B.ubo(11)], targets);
    return { bind: (res) => P.bind({ ...res, 7: ubo, 11: xbo }), run: P.run };
  };
  const taaP = makePass(
    r,
    'taa',
    lensTaa(up),
    [B.tex(0), B.tex(1), B.utex(2), B.tex(3), B.depth(4), B.tex(5), B.ubo(6), B.nsmp(7)],
    [T, T],
  );
  const covP = pass('cov', COV_WGSL, [B.tex(0), B.depth(1), B.tex(2)], [T, T]);
  const gsmp = device.createSampler({ magFilter: 'nearest', minFilter: 'nearest' });
  const mbTileP = makePass(r, 'mbTile', rm(MB_TILE_WGSL), [B.tex(0), B.ubo(1)], ['rg16float']);
  const mbNeighP = makePass(r, 'mbNeigh', rm(MB_NEIGH_WGSL), [B.tex(0), B.ubo(1)], ['rg16float']);
  const mbP = makePass(r, 'mbGather', rm(MB_GATHER_WGSL), [B.tex(0), B.tex(1), B.depth(2), B.tex(3), B.ubo(4)], [T]);
  const preP = pass('pre', PRE_WGSL, [B.tex(0), B.depth(1)], [T, T, 'rg16float']);
  const mipP = pass('mip', MIP_WGSL, [B.tex(0), B.tex(1), B.tex(2)], [T, T, 'rg16float']);
  const tileP = pass('tile', TILE_WGSL, [B.tex(0), B.tex(1)], [T]);
  const tileX = pass('tileX', TILEX_WGSL, [B.tex(0)], [T]),
    tileY = pass('tileY', TILEY_WGSL, [B.tex(0)], [T]);
  const gatP = pass(
    'gather',
    gatherWGSL(K.taps || 20, K.ntaps || 12, K.lodk || 1.25),
    [B.tex(0), B.tex(1), B.tex(2), B.tex(3), B.nsmp(4)],
    [T, T],
  );
  const postP = pass('post', POST_WGSL, [B.tex(0), B.tex(1)], [T, T]);
  const addBlend = {
    color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
    alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
  };
  const bloomDownP = makePass(r, 'bloomDown', rm(BLOOM_DOWN_WGSL), [B.tex(0), B.ubo(1), B.ubo(2)], [T]);
  const bloomUpP = makePass(
    r,
    'bloomUp',
    rm(BLOOM_UP_WGSL),
    [B.tex(0), B.ubo(1), B.ubo(2)],
    [{ format: T, blend: addBlend }],
  );
  const sunVisP = makePass(r, 'sunVis', rm(SUNVIS_WGSL), [B.depth(0), B.tex(1), B.ubo(2)], [T]);
  const FS = lensFinal();
  const LS = K.lut ? withLut(FS) : null;
  const lut = LS && makeLut(r, LS.bake, ubo, gbo, xbo);
  const finalP = makePass(
    r,
    'final',
    rm(LS ? LS.final : FS),
    [
      B.tex(0),
      B.depth(1),
      B.tex(2),
      B.tex(3),
      B.tex(4),
      B.tex(5),
      B.ubo(6),
      B.ubo(8),
      B.nsmp(9),
      B.tex(10),
      B.ubo(11),
      B.tex(12),
      ...(lut
        ? [{ binding: 13, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float', viewDimension: '3d' } }]
        : []),
    ],
    [r.outFormat || r.swapFormat],
  );
  const NB = 6;
  const lvl = (a, b) => {
    const x = uniformBuffer(device, 16);
    device.queue.writeBuffer(x, 0, new Float32Array([a, b, 0, 0]));
    return x;
  };
  const lvlBufs = [...Array(NB)].map((_, k) => lvl(k === 0 ? 1 : 0, 0));
  const upBufs = [1.0, 1.0, 0.95, 0.9, 0.85, 0.8].map((w) => lvl(w, 1));
  let W = 0,
    H = 0,
    V = {},
    cache = new Map(),
    idx = 0,
    valid = false;
  const all = [];
  const mk = (name, w, h, fmt = T, mips = 1) => {
    const t = texture(device, w, h, fmt, GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, {
      label: 'lens_' + name,
      mips,
    });
    all.push(t);
    V[name] = t.createView();
    if (mips > 1)
      for (let m = 0; m < mips; m++) V[name + '_m' + m] = t.createView({ baseMipLevel: m, mipLevelCount: 1 });
  };
  const bg = (key, fn) => {
    let b = cache.get(key);
    if (!b) {
      b = fn();
      cache.set(key, b);
    }
    return b;
  };
  function resize(w, h, ow = w, oh = h) {
    if (up) {
      w = ow;
      h = oh;
    }
    W = w;
    H = h;
    all.forEach((t) => t.destroy());
    all.length = 0;
    V = {};
    cache = new Map();
    for (const k of [0, 1]) {
      mk('hist' + k, w, h);
      mk('aux' + k, w, h);
    }
    mk('mb', w, h);
    const tw = Math.ceil(w / MB_TILE),
      th = Math.ceil(h / MB_TILE);
    mk('mbTile', tw, th, 'rg16float');
    mk('mbNeigh', tw, th, 'rg16float');
    const hw = Math.ceil(w / 2),
      hh = Math.ceil(h / 2);
    mk('dFar', hw, hh, T, 3);
    mk('dNear', hw, hh, T, 3);
    mk('dNc', hw, hh, 'rg16float', 3);
    for (const n of ['dTile', 'dT0', 'dT1']) mk(n, Math.ceil(hw / TILE), Math.ceil(hh / TILE));
    mk('gFar', hw, hh);
    mk('gNear', hw, hh);
    mk('pFar', hw, hh);
    mk('pNear', hw, hh);
    let bw = hw,
      bh = hh;
    for (let k = 0; k < NB; k++) {
      mk('b' + k, bw, bh);
      bw = Math.max(1, bw >> 1);
      bh = Math.max(1, bh >> 1);
    }
    mk('sunVis', 1, 1);
    valid = false;
  }
  let rigExposure = null;
  function deriveExposure() {
    const sh = r.rig0?.sh || r.sh,
      s = { dir: r.sun.dir, color: r.rig0?.color || r.sun.color };
    const skyUp = [0, 1, 2].map((k) =>
      Math.max(0, 0.282095 * sh[k] + 0.488603 * sh[4 + k] - 0.315392 * sh[24 + k] - 0.546274 * sh[32 + k]),
    );
    const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    const sunL = (lum(s.color) * Math.max(s.dir[1], 0.05)) / Math.PI;
    const skyL = lum(skyUp);
    const lit = 0.85 * (sunL + skyL);
    const shade = 0.85 * skyL;
    const key = Math.sqrt(lit * Math.max(shade, 1e-3)) * 1.15;
    return 0.36 / Math.max(key, 1e-3);
  }
  function motionEstimate(f) {
    const dt = f.dt ?? 1 / 60;
    if (!f.prevViewProjNJ || f.historyValid === false || dt <= 0) return 0;
    const m0 = f.viewProjNJ,
      m1 = f.prevViewProjNJ;
    const proj = (m, p) => {
      const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
      const y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
      const w = Math.max(m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15], 1e-3);
      return [x / w, y / w];
    };
    let best = 0;
    const test = (p, q, s = 1) => {
      const a = proj(m0, p),
        b = proj(m1, q);
      best = Math.max(best, s * Math.hypot((a[0] - b[0]) * W * 0.5, (a[1] - b[1]) * H * 0.5));
    };
    const c = f.cam.position,
      fw = f.fwd;
    const rl = Math.hypot(fw[0], fw[2]) || 1,
      rx = -fw[2] / rl,
      rz = fw[0] / rl;
    const tanY = Math.tan(f.cam.fovY * 0.5),
      tanX = (tanY * W) / H;
    const fd = Math.max(2, f.cam.focusDist || lensState(f).focus);
    for (const [sx, sy, k] of [
      [0, 0, 3],
      [-0.8, 0.5, 3],
      [0.8, 0.5, 3],
      [-0.8, -0.8, 0.75],
      [0.8, -0.8, 0.75],
      [0, -0.8, 0.75],
    ]) {
      const d = fd * k;
      const p = [
        c[0] + (fw[0] + rx * sx * tanX) * d,
        c[1] + (fw[1] + sy * tanY) * d,
        c[2] + (fw[2] + rz * sx * tanX) * d,
      ];
      test(p, p);
    }
    const p0 = foxMotionPoints(f.time),
      p1 = p0 && foxMotionPoints(f.time - dt);
    if (p0 && p1) {
      for (let k = 0; k < p0.length; k += 9) test([p0[k], p0[k + 1], p0[k + 2]], [p1[k], p1[k + 1], p1[k + 2]]);
    } else if (world?.fox?.evaluate) {
      const e0 = world.fox.evaluate(f.time),
        e1 = world.fox.evaluate(f.time - dt);
      for (const k of ['head', 'nose']) if (e0?.[k] && e1?.[k]) test(e0[k], e1[k]);
      if (e0?.root && e1?.root) test(e0.root, e1.root, 1.6);
    }
    const prey = world?.fox?.prey || world?.motion?.prey,
      q0 = prey?.at?.(f.time),
      q1 = q0?.p && prey.at(f.time - dt);
    if (q1?.p && (q0.v ?? 1) > 0.3) {
      const d = Math.hypot(q0.p[0] - q1.p[0], q0.p[1] - q1.p[1], q0.p[2] - q1.p[2]);
      if (d < 0.3) test(q0.p, q1.p);
    }
    return (best * (1 / 60)) / dt;
  }
  const extraBlur = blurSpans(world);
  let lastCam = null;
  function lensState(f) {
    const cam = f.cam;
    const t = f.time;
    const ac = authoredCamera(t);
    const same =
      Math.abs(ac.position[0] - cam.position[0]) +
        Math.abs(ac.position[1] - cam.position[1]) +
        Math.abs(ac.position[2] - cam.position[2]) <
        1e-4 && Math.abs((ac.fovY * Math.PI) / 180 - cam.fovY) < 1e-4;
    const sensorH = SENSOR_HEIGHT_MM / 1000;
    const focal = sensorH / 2 / Math.tan(cam.fovY / 2);
    let focus, fStop;
    if (same) {
      focus = ac.focusDist;
      fStop = ac.fStop;
    } else {
      const fwd = f.fwd,
        tgt = cam.target;
      focus = Math.hypot(tgt[0] - cam.position[0], tgt[1] - cam.position[1], tgt[2] - cam.position[2]);
      fStop = 4.0;
      const fox = world?.fox?.evaluate?.(t);
      if (fox?.head) {
        const h = fox.head;
        const d = [h[0] - cam.position[0], h[1] - cam.position[1], h[2] - cam.position[2]];
        const z = d[0] * fwd[0] + d[1] * fwd[1] + d[2] * fwd[2];
        if (z > 0.1 && z / Math.hypot(...d) > Math.cos(cam.fovY * 0.9)) focus = z;
      }
      if (focal < 0.05) fStop = 5.6;
    }
    if (cam.focusDist > 0) focus = cam.focusDist;
    if (cam.fStop > 0) fStop = cam.fStop;
    if (!(same && ac.explicitStop)) fStop *= params.fStopScale;
    if (same && ac.frameWidth && !ac.explicitStop)
      fStop *= 1 + (params.fStopWide - 1) * Math.min(1, Math.max(0, (ac.frameWidth - 2.3) / 1.2));
    if (params.fStopOverride) fStop = params.fStopOverride;
    if (params.focusOverride) focus = params.focusOverride;
    return { focal, focus, fStop, sensorH, cv: same ? ac : null };
  }
  function sunScreen(f) {
    const s = r.sun.dir,
      m = f.viewProjNJ;
    const p = [f.cam.position[0] + s[0] * 1e4, f.cam.position[1] + s[1] * 1e4, f.cam.position[2] + s[2] * 1e4];
    const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12];
    const y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13];
    const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    const facing = s[0] * f.fwd[0] + s[1] * f.fwd[1] + s[2] * f.fwd[2];
    if (w <= 0 || facing <= 0.05) return { uv: [-10, -10], on: 0 };
    return { uv: [(x / w) * 0.5 + 0.5, 0.5 - (y / w) * 0.5], on: smooth(0.05, 0.5, facing) };
  }
  const cues = TIMELINE.cues || {};
  const sc = (v) => 1 + (v - 1) * K.k;
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  let beatsFor, B8;
  function beats() {
    const own = world?.fox?.beats,
      M = world?.coverage?.moments;
    const key = M || own || cues;
    if (key !== beatsFor) {
      beatsFor = key;
      const mine = own?.moments && Object.keys(own.moments).length ? own.moments : null;
      const C = mine || cues,
        num = (...v) => v.find(Number.isFinite);
      const sb = Array.isArray(own?.beats) ? own.beats.find((b) => b.id === 'shake') : null;
      const launch = num(M?.launch, C.liftOff, C.liftoff, C.launch, C.flight, BEATS.launch),
        impact = num(M?.impact, C.impact, C.land, BEATS.impact);
      let s0 = num(M?.shake0, C.shakeStart, sb?.t0, mine ? NaN : BEATS.shakeEnd - 0.8),
        s1 = num(M?.shake1, C.shakeStop, C.shakeEnd, sb?.t1, mine ? NaN : BEATS.shakeEnd);
      if (M?.hasShake === false || !(s1 > s0)) s0 = s1 = -10;
      B8 = { launch, impact, s0, s1 };
    }
    return B8;
  }
  const shotAt = (t) => {
    const S = world?.coverage?.shots;
    if (!S) return null;
    for (const q of S) if (q && t >= q.a && t < q.b) return q;
    return null;
  };
  function aperture(L, t) {
    const sh = L.cv ? shotAt(t) : null;
    if (sh?.q?.fStop > 0 && K.explicit > 0.5) return [1, 1];
    const fw = sh?.width || L.cv?.frameWidth || (36 / (L.focal * 1000)) * L.focus;
    const wide = clamp01((fw - 2.3) / 1.0);
    const tele = smooth(0.05, 0.1, L.focal);
    let g = Math.max(0.3, 1 + (K.aperture - 1 + (K.apertureWide - K.aperture) * wide) * tele * K.k);
    if (!params.fStopOverride && g > 1) {
      const ext = (1.25 / params.fStopScale) * ((1 + 0.25 * wide) / (1 + (params.fStopWide - 1) * wide));
      if (ext > 1) g = Math.max(1, g / Math.sqrt(ext));
    }
    const gn = g > 1 ? 1 + (g - 1) * clamp01(K.mid + (K.midWide - K.mid) * wide) : g;
    return [gn, g];
  }
  const cocOf = (L, h) => {
    const s = Math.max(L.focus, L.focal * 1.5);
    return { s, c: ((0.5 * L.focal * L.focal) / (L.fStop * (s - L.focal)) / L.sensorH) * h };
  };
  const maxC = () => params.maxCoc * sc(K.maxCoc);
  const zone = (s) => {
    const a = (Math.max(0.1, K.zone0) * s) / 13,
      b = (Math.max(K.zone0 + 0.5, K.zone1) * s) / 13;
    return [a / (s + a), b / (s + b)];
  };
  const api = {
    get rigExposure() {
      return rigExposure;
    },
    lens(f) {
      if (!params.dof) return null;
      const L = lensState(f),
        h = H || r.height,
        { s, c } = cocOf(L, h),
        [gn, g] = aperture(L, f.time),
        [u0, u1] = zone(s),
        mx = maxC() * h;
      const gl = 1 + (gn - 1) * K.lod;
      return {
        focus: s,
        cocInf: c * gl,
        maxCoc: mx,
        fStop: L.fStop / g,
        cocAt: (z) => {
          const u = (z - s) / Math.max(z, 1e-3);
          return Math.min(mx, Math.abs(c * u) * (u > 0 ? gn + (g - gn) * smooth(u0, u1, u) : 1));
        },
      };
    },
    resize,
    resetHistory() {
      valid = false;
      lastCam = null;
    },
    encode(enc, f, io, outView) {
      if (!W) resize(r.width, r.height, r.outW, r.outH);
      const reference = !!f.reference;
      const taaOn = !!r.settings.taa && !reference;
      if (rigExposure === null) rigExposure = deriveExposure();
      const base = params.baseExposure ?? rigExposure;
      const cam = f.cam;
      if (lastCam && valid) {
        const dp = Math.hypot(
          cam.position[0] - lastCam.p[0],
          cam.position[1] - lastCam.p[1],
          cam.position[2] - lastCam.p[2],
        );
        const dd = f.fwd[0] * lastCam.f[0] + f.fwd[1] * lastCam.f[1] + f.fwd[2] * lastCam.f[2];
        if (dp > 1.0 || dd < 0.97 || Math.abs(f.time - lastCam.t) > 0.25) valid = false;
      }
      lastCam = { p: [...cam.position], f: [...f.fwd], t: f.time };
      const histValid = valid && f.historyValid !== false && taaOn;
      const L = lensState(f),
        fl = L.focal,
        { s, c: coc0 } = cocOf(L, H),
        [gn, g] = aperture(L, f.time),
        [u0, u1] = zone(s);
      const cocInf = coc0 * g;
      const sun = sunScreen(f),
        t = f.time,
        dt = f.dt ?? 1 / 60,
        s1 = H / 1080;
      const k = K.k,
        k1 = Math.min(1, k);
      const bt = beats();
      const pounce = Math.max(
        smooth(bt.launch - 0.3, bt.launch, t) * (1 - smooth(bt.impact + 0.1, bt.impact + 0.5, t)),
        extraBlur(t),
      );
      const keep = clamp01(K.keep),
        off = 1 - keep;
      const shake = smooth(bt.s0 - 0.15, bt.s0 + 0.05, t) * (1 - smooth(bt.s1 - 0.1, bt.s1 + 0.15, t));
      const motion = params.motionBlur && !reference && dt > 0 ? motionEstimate(f) : 0;
      const mbOn = params.motionBlur && !reference && dt > 0 && (params.mbAlways || motion > params.mbThreshold);
      api.motion = motion;
      api.mbOn = mbOn;
      const shutter =
        params.shutter *
        (params.shutterCalm + (1 - params.shutterCalm) * pounce) *
        (1 + (K.shutter - 1) * pounce * k1) *
        (1 + (K.shake - 1) * shake * k1) *
        Math.min(2, 1 / 60 / Math.max(dt, 1e-4));
      const mbMax = params.mbMaxCalm + (params.mbMax - params.mbMaxCalm) * pounce;
      const tr = L.cv && params.shots?.[L.cv.shotId];
      const exposure =
        base *
        params.exposure *
        Math.pow(2, keyedStops(t) + (L.cv?.ev || 0) + (tr?.ev || 0) + K.ev * k) *
        (r.settings.exposure ?? 1);
      const sun0 = r.sun.color,
        sl = Math.max(sun0[0], sun0[1], sun0[2], 1e-3);
      const seed = reference ? 0 : ((Math.round(t * 60) % 4096) + 4096) % 4096;
      const sd = r.sun.dir;
      const glareOn = smooth(0.86, 0.97, sd[0] * f.fwd[0] + sd[1] * f.fwd[1] + sd[2] * f.fwd[2]);
      U.set([exposure, params.bloom, params.glareCap > 0 ? glareOn : 0, params.glareCap], 0);
      U.set([s, cocInf, maxC() * H, L.fStop / g], 4);
      U.set([histValid ? 1 : 0, params.taaBlend, Math.max(0, params.sharpen * sc(K.sharpen)), seed], 8);
      U.set([shutter, mbMax * s1, t, reference ? 1 : 0], 12);
      U.set([sun.uv[0], sun.uv[1], sun.on, 0.7 + 0.3 * k1 * s1], 16);
      const hold = Math.max(0.01, ((coc0 * gn * K.hold) / s) * k1);
      const slope = (cocInf * s) / (r.settings.near || 0.05);
      const rr = g / gn,
        c0 = (hold * 0.7 + 0.6 * s1) * rr,
        c1 = (hold * 0.7 + 3.2 * s1) * rr,
        inv = 1 / (c1 - c0);
      const hz = Math.max(s, 10);
      U.set([slope * inv, (c1 - cocInf) * inv, hz * 1.25, hz * 2.2], 20);
      const hl = Math.hypot(sd[0], sd[2]) * Math.hypot(f.fwd[0], f.fwd[2]);
      const intoSun = hl > 1e-3 ? (sd[0] * f.fwd[0] + sd[2] * f.fwd[2]) / hl : 1;
      U.set([params.chromatic, 1 - smooth(0.1, 0.55, intoSun), taaOn ? 1 : 0, params.dof ? 1 : 0], 24);
      const nS = Math.max(0, params.nearBlur * sc(K.near)) / g,
        nCap = params.nearCoc * s1,
        n0 = U[19],
        nMax = maxC() * H;
      const lnear = (m) => {
        let v = Math.max(m - hold * smooth(0, hold * 2 + 1e-3, m), 0);
        v += (m - v) * smooth(hold * 2, hold * 8 + 1e-3, m);
        v *= nS;
        if (nCap > 0) v /= Math.sqrt(1 + (v * v) / (nCap * nCap));
        return Math.min(v, nMax);
      };
      const solve = (y) => {
        if (lnear(1e4) < y) return -1;
        let a = 0,
          b = 1e4;
        for (let i = 0; i < 40; i++) {
          const m = 0.5 * (a + b);
          if (lnear(m) < y) a = m;
          else b = m;
        }
        return b;
      };
      const m0 = solve(n0);
      let m1 = solve(n0 * 2.8);
      if (m0 < 0) {
        U[19] = 0;
        U[30] = 0;
      } else {
        if (m1 < 0) m1 = m0 * 4;
        const q = slope / Math.max(m1 - m0, 1e-3);
        U[19] = q;
        U[30] = -(cocInf + m0) / Math.max(m1 - m0, 1e-3);
      }
      U[28] = mbOn ? 1 : 0;
      U[29] = hold;
      U[31] = params.catEye;
      const hw = Math.ceil(W / 2),
        hh = Math.ceil(H / 2);
      U.set([hw, hh, 1 / hw, 1 / hh], 32);
      U.set([SENSOR_HEIGHT_MM, fl * 1000, 1 - nS, nCap], 36);
      U.set([sun0[0] / sl, sun0[1] / sl, sun0[2] / sl, params.veil * sl], 40);
      U.set([slope, 0.5, 0, 0], 44);
      const jx = f.jitter ? f.jitter[0] : 0,
        jy = f.jitter ? f.jitter[1] : 0;
      for (let y = -1; y <= 1; y++)
        for (let x = -1; x <= 1; x++) U[48 + (y + 1) * 3 + (x + 1)] = Math.exp(-2.29 * ((x - jx) ** 2 + (y - jy) ** 2));
      if (up) {
        U[46] = W;
        U[47] = H;
        U[58] = jx;
        U[59] = jy;
        U[10] *= uo.sharpen ?? 1.3;
      }
      device.queue.writeBuffer(ubo, 0, U);
      packGrade(params.grade, G);
      if (tr) for (const n in TRIM_IDX) G[TRIM_IDX[n]] += tr[n];
      const bal = L.cv?.bal;
      if (bal) for (let i = 0; i < 12; i++) if ((i & 3) < 3) G[i] *= bal[i & 3];
      if (reference) {
        G[29] = 0;
        G[30] = 0;
      }
      const cl = Math.max(0, sc(K.clarity)),
        cb = Math.max(0, sc(K.bgClarity));
      if (G[66] < 0) G[66] = G[40];
      G[40] *= cl;
      G[66] *= cl;
      G[49] *= cb;
      G[56] *= cb;
      device.queue.writeBuffer(gbo, 0, G);
      X.set([
        k,
        K.toe * k,
        K.shoulder * k1,
        K.soft * k1,
        K.calm * k,
        K.diffusion * k,
        sc(K.grain),
        K.vignette * k,
        W,
        H,
        1 / W,
        1 / H,
        K.bokeh * k,
        K.layers * k1,
        K.glow * k,
        K.onset * k1,
        K.presence * k * off,
        K.rim * k1,
        hold,
        K.debug,
        K.bgEv * k,
        K.bgChroma * k,
        K.subjChroma * k,
        K.legs * k * off,
        1 + (1 / Math.max(0.05, sc(K.sharpen)) - 1) * keep,
        keep,
        K.lodk,
        clamp01(K.depth),
        gn / g,
        u0,
        u1,
        clamp01(K.fill),
      ]);
      device.queue.writeBuffer(xbo, 0, X);
      lut?.update(enc, G, U, X);
      const srcKey = io.color(),
        src = io.src();
      let cur, curKey, aux;
      if (!taaOn) {
        covP.run(
          enc,
          bg('cov_' + srcKey, () => covP.bind({ 0: src, 1: r.views.depth, 2: r.views.normal })),
          [V.hist0, V.aux0],
        );
        valid = false;
        curKey = 'hist0';
        cur = V.hist0;
        aux = 'aux0';
      } else {
        const hi = idx,
          ho = idx ^ 1;
        taaP.run(
          enc,
          bg(`taa_${srcKey}_${hi}`, () =>
            taaP.bind({
              0: src,
              1: V['hist' + hi],
              2: V['aux' + hi],
              3: r.views.vel,
              4: r.views.depth,
              5: r.views.normal,
              6: ubo,
              7: gsmp,
            }),
          ),
          [V['hist' + ho], V['aux' + ho]],
        );
        idx = ho;
        valid = true;
        curKey = 'hist' + ho;
        cur = V[curKey];
        aux = 'aux' + ho;
      }
      if (mbOn) {
        mbTileP.run(
          enc,
          bg('mbTile', () => mbTileP.bind({ 0: r.views.vel, 1: ubo })),
          [V.mbTile],
        );
        mbNeighP.run(
          enc,
          bg('mbNeigh', () => mbNeighP.bind({ 0: V.mbTile, 1: ubo })),
          [V.mbNeigh],
        );
        const ck = curKey,
          cv = cur;
        mbP.run(
          enc,
          bg('mb_' + ck, () => mbP.bind({ 0: cv, 1: r.views.vel, 2: r.views.depth, 3: V.mbNeigh, 4: ubo })),
          [V.mb],
        );
        cur = V.mb;
        curKey = 'mb';
      }
      const ck = curKey,
        cv = cur;
      if (params.dof) {
        preP.run(
          enc,
          bg('pre_' + ck, () => preP.bind({ 0: cv, 1: r.views.depth })),
          [V.dFar_m0, V.dNear_m0, V.dNc_m0],
        );
        for (let m = 1; m < 3; m++)
          mipP.run(
            enc,
            bg('mip' + m, () =>
              mipP.bind({ 0: V['dFar_m' + (m - 1)], 1: V['dNear_m' + (m - 1)], 2: V['dNc_m' + (m - 1)] }),
            ),
            [V['dFar_m' + m], V['dNear_m' + m], V['dNc_m' + m]],
          );
        tileP.run(
          enc,
          bg('tile', () => tileP.bind({ 0: V.dNc_m2, 1: V.dFar_m2 })),
          [V.dT0],
        );
        tileX.run(
          enc,
          bg('tileX', () => tileX.bind({ 0: V.dT0 })),
          [V.dT1],
        );
        tileY.run(
          enc,
          bg('tileY', () => tileY.bind({ 0: V.dT1 })),
          [V.dTile],
        );
        gatP.run(
          enc,
          bg('gat', () => gatP.bind({ 0: V.dFar, 1: V.dNear, 2: V.dNc, 3: V.dTile, 4: gsmp })),
          [V.gFar, V.gNear],
        );
        postP.run(
          enc,
          bg('post', () => postP.bind({ 0: V.gFar, 1: V.gNear })),
          [V.pFar, V.pNear],
        );
      }
      for (let i = 0; i < NB; i++) {
        const sv = i === 0 ? cv : V['b' + (i - 1)];
        bloomDownP.run(
          enc,
          bg(`bd${i}_${i === 0 ? ck : ''}`, () => bloomDownP.bind({ 0: sv, 1: ubo, 2: lvlBufs[i] })),
          [V['b' + i]],
        );
      }
      for (let i = NB - 1; i > 0; i--)
        bloomUpP.run(
          enc,
          bg('bu' + i, () => bloomUpP.bind({ 0: V['b' + i], 1: ubo, 2: upBufs[i] })),
          [V['b' + (i - 1)]],
          true,
        );
      sunVisP.run(
        enc,
        bg('sunvis_' + srcKey, () => sunVisP.bind({ 0: r.views.depth, 1: src, 2: ubo })),
        [V.sunVis],
      );
      finalP.run(
        enc,
        bg(`final_${ck}_${aux}`, () =>
          finalP.bind({
            0: cv,
            1: r.views.depth,
            2: V.pFar,
            3: V.pNear,
            4: V.b0,
            5: V.sunVis,
            6: ubo,
            8: gbo,
            9: gsmp,
            10: V.dFar_m0,
            11: xbo,
            12: V[aux],
            ...(lut ? { 13: lut.view } : {}),
          }),
        ),
        [outView],
      );
    },
  };
  return api;
}
