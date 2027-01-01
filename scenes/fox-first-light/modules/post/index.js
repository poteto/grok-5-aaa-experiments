import { texture, uniformBuffer } from '../../engine/gpu.js';
import { HDR_FORMAT } from '../../engine/renderer.js';
import { blurSpans } from './blurspans.js';
import { authoredCamera, setCameraWorld, foxMotionPoints, SENSOR_HEIGHT_MM } from '../../world/camera.js';
import { BEATS } from '../../world/layout.js';
import { PLAN } from '../../world/camera_plan.js';
import { makePass as makePass0, B } from './pass.js';
import { upscalePasses } from './perf_upscale.js';
import { TAA_WGSL } from './taa.js';
import { MB_TILE, MB_TILE_WGSL, MB_NEIGH_WGSL, MB_GATHER_WGSL } from './mblur.js';
import {
  DOF_TILE,
  DOF_PRE_WGSL,
  DOF_MIP_WGSL,
  DOF_TILE_WGSL,
  DOF_GATHER_WGSL,
  DOF_POST_WGSL,
  DOF_COV_WGSL,
} from './dof.js';
import { BLOOM_DOWN_WGSL, BLOOM_UP_WGSL, SUNVIS_WGSL } from './bloom.js';
import { FINAL_WGSL } from './final.js';
import { GRADE, GRADE_VEC4S, packGrade } from './grade.js';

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
export const DEFAULTS = {
  exposure: 0.7,
  baseExposure: null,
  bloom: 0.03,
  sharpen: 0.5,
  taaBlend: 0.07,
  chromatic: 0.5,
  veil: 0.006,
  glareCap: 0.8,
  shutter: 0.5,
  shutterCalm: 0.5,
  mbMaxCalm: 6,
  mbMax: 20,
  mbThreshold: 4.0,
  dof: true,
  motionBlur: true,
  fStopOverride: 0,
  fStopScale: 1,
  fStopWide: 1,
  nearBlur: 1,
  nearCoc: 0,
  shots: Object.fromEntries(
    [...new Set([])].map((i) => [i, Object.fromEntries(Object.keys(TRIM_IDX).map((k) => [k, 0]))]),
  ),
  focusOverride: 0,
  maxCoc: 0.022,
  catEye: 0.5,
};

export function create(r, ctx) {
  if (!globalThis.__perfSpareOn) return create0(r, ctx);
  globalThis.__perfSpareOn(true);
  try {
    return create0(r, ctx);
  } finally {
    globalThis.__perfSpareOn(false);
  }
}
function create0(r, ctx) {
  const device = r.device;
  const world = ctx?.world;
  if (world) setCameraWorld(world);
  const params = {
    ...DEFAULTS,
    shots: structuredClone(DEFAULTS.shots),
    grade: { ...GRADE, ...(ctx?.options?.grade || {}) },
  };
  const ubo = uniformBuffer(device, 15 * 16, 'postU');
  const gbo = uniformBuffer(device, GRADE_VEC4S * 16, 'postGrade');
  const U = new Float32Array(60);
  const G = new Float32Array(GRADE_VEC4S * 4);
  const T = HDR_FORMAT;
  const { up, uo, makePass } = upscalePasses(r, ctx, makePass0, TAA_WGSL, [DOF_PRE_WGSL, DOF_COV_WGSL, FINAL_WGSL]);
  const taaP = makePass(
    r,
    'taa',
    TAA_WGSL,
    [B.tex(0), B.tex(1), B.utex(2), B.tex(3), B.depth(4), B.tex(5), B.ubo(6), B.nsmp(7)],
    [T, 'rgba16float'],
  );
  const gatherSmp = device.createSampler({ magFilter: 'nearest', minFilter: 'nearest' });
  const mbTileP = makePass(r, 'mbTile', MB_TILE_WGSL, [B.tex(0), B.ubo(1)], ['rg16float']);
  const mbNeighP = makePass(r, 'mbNeigh', MB_NEIGH_WGSL, [B.tex(0), B.ubo(1)], ['rg16float']);
  const mbP = makePass(r, 'mbGather', MB_GATHER_WGSL, [B.tex(0), B.tex(1), B.depth(2), B.tex(3), B.ubo(4)], [T]);
  const covP = makePass(r, 'dofCov', DOF_COV_WGSL, [B.tex(0), B.depth(1), B.nsmp(2), B.ubo(7)], [T]);
  const dofPreP = makePass(r, 'dofPre', DOF_PRE_WGSL, [B.tex(0), B.depth(1), B.nsmp(2), B.ubo(7)], [T, T, 'rg16float']);
  const dofMipP = makePass(r, 'dofMip', DOF_MIP_WGSL, [B.tex(0), B.tex(1), B.tex(2), B.ubo(7)], [T, T, 'rg16float']);
  const dofTileP = makePass(r, 'dofTile', DOF_TILE_WGSL, [B.tex(0), B.ubo(7)], ['r16float']);
  const dofGatherP = makePass(
    r,
    'dofGather',
    DOF_GATHER_WGSL,
    [B.tex(0), B.tex(1), B.tex(2), B.tex(3), B.ubo(7)],
    [T, T],
  );
  const dofPostP = makePass(r, 'dofPost', DOF_POST_WGSL, [B.tex(0), B.tex(1), B.ubo(7)], [T, T]);
  const addBlend = {
    color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
    alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
  };
  const bloomDownP = makePass(r, 'bloomDown', BLOOM_DOWN_WGSL, [B.tex(0), B.ubo(1), B.ubo(2)], [T]);
  const bloomUpP = makePass(
    r,
    'bloomUp',
    BLOOM_UP_WGSL,
    [B.tex(0), B.ubo(1), B.ubo(2)],
    [{ format: T, blend: addBlend }],
  );
  const sunVisP = makePass(r, 'sunVis', SUNVIS_WGSL, [B.depth(0), B.tex(1), B.ubo(2)], [T]);
  const finalP = makePass(
    r,
    'final',
    FINAL_WGSL,
    [B.tex(0), B.depth(1), B.tex(2), B.tex(3), B.tex(4), B.tex(5), B.ubo(6), B.ubo(8), B.nsmp(9), B.tex(10)],
    [r.outFormat || r.swapFormat],
  );
  const NB = 6;
  const lvlBufs = [];
  for (let k = 0; k < NB; k++) {
    const b = uniformBuffer(device, 16);
    device.queue.writeBuffer(b, 0, new Float32Array([k === 0 ? 1 : 0, 0, 0, 0]));
    lvlBufs.push(b);
  }
  const UP_W = [1.0, 1.0, 0.95, 0.9, 0.85, 0.8];
  const upBufs = UP_W.map((w) => {
    const b = uniformBuffer(device, 16);
    device.queue.writeBuffer(b, 0, new Float32Array([w, 1.0, 0, 0]));
    return b;
  });
  let W = 0,
    H = 0,
    V = {};
  const all = [];
  const mk = (name, w, h, fmt = T, mips = 1) => {
    const t = texture(device, w, h, fmt, GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, {
      label: name,
      mips,
    });
    all.push(t);
    V[name] = t.createView();
    if (mips > 1)
      for (let m = 0; m < mips; m++) V[name + '_m' + m] = t.createView({ baseMipLevel: m, mipLevelCount: 1 });
    return t;
  };
  let cache = new Map();
  const bg = (key, fn) => {
    let b = cache.get(key);
    if (!b) {
      b = fn();
      cache.set(key, b);
    }
    return b;
  };
  let idx = 0,
    valid = false;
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
      mk('aux' + k, w, h, 'rgba16float');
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
    mk('dTile', Math.ceil(hw / DOF_TILE), Math.ceil(hh / DOF_TILE), 'r16float');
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
    fStop *= params.fStopScale;
    if (same && ac.frameWidth)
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
  const api = {
    params,
    lens(f) {
      if (!params.dof) return null;
      const L = lensState(f),
        h = H || r.height,
        s = Math.max(L.focus, L.focal * 1.5);
      return {
        focus: s,
        cocInf: ((0.5 * L.focal * L.focal) / (L.fStop * (s - L.focal)) / L.sensorH) * h,
        maxCoc: params.maxCoc * h,
        fStop: L.fStop,
      };
    },
    resize,
    get rigExposure() {
      return rigExposure;
    },
    async prepare() {},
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
      const L = lensState(f);
      const fl = L.focal,
        s = Math.max(L.focus, fl * 1.5);
      const cocInf = ((0.5 * fl * fl) / (L.fStop * (s - fl)) / L.sensorH) * H;
      const sun = sunScreen(f);
      const t = f.time;
      const dt = f.dt ?? 1 / 60;
      const pounce = Math.max(
        smooth(BEATS.launch - 0.3, BEATS.launch, t) * (1 - smooth(BEATS.impact + 0.1, BEATS.impact + 0.5, t)),
        extraBlur(t),
      );
      const motion = params.motionBlur && !reference && dt > 0 ? motionEstimate(f) : 0;
      const mbOn = params.motionBlur && !reference && dt > 0 && (params.mbAlways || motion > params.mbThreshold);
      api.motion = motion;
      api.mbOn = mbOn;
      const shutter =
        params.shutter *
        (params.shutterCalm + (1 - params.shutterCalm) * pounce) *
        Math.min(2, 1 / 60 / Math.max(dt, 1e-4));
      const mbMax = params.mbMaxCalm + (params.mbMax - params.mbMaxCalm) * pounce;
      const tr = L.cv && params.shots?.[L.cv.shotId];
      const exposure =
        base *
        params.exposure *
        Math.pow(2, keyedStops(t) + (L.cv?.ev || 0) + (tr?.ev || 0)) *
        (r.settings.exposure ?? 1);
      const sc = r.sun.color,
        sl = Math.max(sc[0], sc[1], sc[2], 1e-3);
      const seed = reference ? 0 : ((Math.round(t * 60) % 4096) + 4096) % 4096;
      const sd0 = r.sun.dir;
      const glareOn = smooth(0.86, 0.97, sd0[0] * f.fwd[0] + sd0[1] * f.fwd[1] + sd0[2] * f.fwd[2]);
      U.set([exposure, params.bloom, params.glareCap > 0 ? glareOn : 0, params.glareCap], 0);
      U.set([s, cocInf, params.maxCoc * H, L.fStop], 4);
      U.set([histValid ? 1 : 0, params.taaBlend, params.sharpen, seed], 8);
      U.set([shutter, (mbMax * H) / 1080, t, reference ? 1 : 0], 12);
      U.set([sun.uv[0], sun.uv[1], sun.on, 0], 16);
      const slope = (cocInf * s) / (r.settings.near || 0.05);
      const c0 = (0.6 * H) / 1080,
        c1 = (3.2 * H) / 1080,
        inv = 1 / (c1 - c0);
      const hz = Math.max(s, 10);
      U.set([slope * inv, (c1 - cocInf) * inv, hz * 1.25, hz * 2.2], 20);
      const sd = r.sun.dir,
        hl = Math.hypot(sd[0], sd[2]) * Math.hypot(f.fwd[0], f.fwd[2]);
      const intoSun = hl > 1e-3 ? (sd[0] * f.fwd[0] + sd[2] * f.fwd[2]) / hl : 1;
      U.set([params.chromatic, 1 - smooth(0.1, 0.55, intoSun), taaOn ? 1 : 0, params.dof ? 1 : 0], 24);
      U.set([mbOn ? 1 : 0, 0, 0, params.catEye], 28);
      const hw = Math.ceil(W / 2),
        hh = Math.ceil(H / 2);
      U.set([hw, hh, 1 / hw, 1 / hh], 32);
      U.set(
        [SENSOR_HEIGHT_MM, fl * 1000, 1 - params.nearBlur, Math.min((params.nearCoc * H) / 1080, params.maxCoc * H)],
        36,
      );
      U.set([sc[0] / sl, sc[1] / sl, sc[2] / sl, params.veil * sl], 40);
      U.set([slope, 0.5, 0, 0], 44);
      {
        const jx = f.jitter ? f.jitter[0] : 0,
          jy = f.jitter ? f.jitter[1] : 0;
        for (let y = -1; y <= 1; y++)
          for (let x = -1; x <= 1; x++)
            U[48 + (y + 1) * 3 + (x + 1)] = Math.exp(-2.29 * ((x - jx) ** 2 + (y - jy) ** 2));
      }
      if (up) {
        U[46] = W;
        U[47] = H;
        U[58] = f.jitter?.[0] || 0;
        U[59] = f.jitter?.[1] || 0;
        U[10] = params.sharpen * (uo.sharpen ?? 1.3);
      }
      device.queue.writeBuffer(ubo, 0, U);
      packGrade(params.grade, G);
      if (tr) for (const k in TRIM_IDX) G[TRIM_IDX[k]] += tr[k];
      const bal = L.cv?.bal;
      if (bal) for (let i = 0; i < 12; i++) if ((i & 3) < 3) G[i] *= bal[i & 3];
      if (reference) {
        G[29] = 0;
        G[30] = 0;
      }
      device.queue.writeBuffer(gbo, 0, G);
      const srcKey = io.color();
      const src = io.src();
      let cur, curKey;
      if (reference || !taaOn) {
        covP.run(
          enc,
          bg('cov_' + srcKey, () => covP.bind({ 0: src, 1: r.views.depth, 2: gatherSmp, 7: ubo })),
          [V.hist0],
        );
        valid = false;
        cur = V.hist0;
        curKey = 'hist0';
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
              7: gatherSmp,
            }),
          ),
          [V['hist' + ho], V['aux' + ho]],
        );
        idx = ho;
        valid = taaOn;
        cur = V['hist' + ho];
        curKey = 'hist' + ho;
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
        dofPreP.run(
          enc,
          bg('dpre_' + ck, () => dofPreP.bind({ 0: cv, 1: r.views.depth, 2: gatherSmp, 7: ubo })),
          [V.dFar_m0, V.dNear_m0, V.dNc_m0],
        );
        for (let m = 1; m < 3; m++)
          dofMipP.run(
            enc,
            bg('dmip' + m, () =>
              dofMipP.bind({ 0: V['dFar_m' + (m - 1)], 1: V['dNear_m' + (m - 1)], 2: V['dNc_m' + (m - 1)], 7: ubo }),
            ),
            [V['dFar_m' + m], V['dNear_m' + m], V['dNc_m' + m]],
          );
        dofTileP.run(
          enc,
          bg('dtile', () => dofTileP.bind({ 0: V.dNc_m2, 7: ubo })),
          [V.dTile],
        );
        dofGatherP.run(
          enc,
          bg('dgat', () => dofGatherP.bind({ 0: V.dFar, 1: V.dNear, 2: V.dNc, 3: V.dTile, 7: ubo })),
          [V.gFar, V.gNear],
        );
        dofPostP.run(
          enc,
          bg('dpost', () => dofPostP.bind({ 0: V.gFar, 1: V.gNear, 7: ubo })),
          [V.pFar, V.pNear],
        );
      }
      for (let k = 0; k < NB; k++) {
        const sv = k === 0 ? cv : V['b' + (k - 1)];
        bloomDownP.run(
          enc,
          bg(`bd${k}_${k === 0 ? ck : ''}`, () => bloomDownP.bind({ 0: sv, 1: ubo, 2: lvlBufs[k] })),
          [V['b' + k]],
        );
      }
      for (let k = NB - 1; k > 0; k--)
        bloomUpP.run(
          enc,
          bg('bu' + k, () => bloomUpP.bind({ 0: V['b' + k], 1: ubo, 2: upBufs[k] })),
          [V['b' + (k - 1)]],
          true,
        );
      sunVisP.run(
        enc,
        bg('sunvis_' + srcKey, () => sunVisP.bind({ 0: r.views.depth, 1: src, 2: ubo })),
        [V.sunVis],
      );
      finalP.run(
        enc,
        bg('final_' + ck, () =>
          finalP.bind({
            0: cv,
            1: r.views.depth,
            2: V.pFar,
            3: V.pNear,
            4: V.b0,
            5: V.sunVis,
            6: ubo,
            8: gbo,
            9: gatherSmp,
            10: V.dFar_m0,
          }),
        ),
        [outView],
      );
    },
  };
  return api;
}
