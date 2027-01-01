import { SCENE } from './sceneDesc.js';
import { OPTICS } from './optics.js';
import { flashSource } from './modules/look/look.js';
import { norm, sub } from './lib/math.js';

export const LOOK = {
  keyIntensity: 1.5,
  ambient: 1.2,
  beamIntensity: 80.0,
  flashIntensity: 5.0,
  flashColor: [0.75, 0.82, 1.0],
  fogDensity: 0.0006,
  rain: 0.65,
  gobo: 0.6,
  goboPhase: 0.0,
  pool: 0.14,
  poolX: 0,
  lid: 260,
  poolW: 220,
  fill: 0.15,
  flashShadow: 1,
  flashRadius: 900,
  haze: [0.06, 0.07, 0.085],
  seaFill: 0.0,
  rockKey: 0.8,
  towerKey: 0.3,
  rockFill: 1.0,
  skyFill: 1.0,
  exposure: 2.55,
  tint: [0.95, 1.0, 1.12],
  skyKey: SCENE.key.color.slice(),
  skyGain: 0.9,
  viewMeter: 0.8,
};

export function lampPosition(engine) {
  const s = engine.services.lighthouse;
  if (s?.lampPosition) return s.lampPosition;
  const b = SCENE.lighthouse.base;
  return [b[0], b[1] + SCENE.lighthouse.height, b[2]];
}

export function writeFrameState(f, engine, tl, t) {
  const L = (engine.look ||= { ...LOOK });
  const w = SCENE.wind;
  f.set4('wind', w.dir[0], w.dir[1], w.speed, tl.gust);
  let kd = norm(SCENE.key.dir);
  const EV = engine.evo;
  const ky = (((engine.staging?.keyYaw ?? L.keyYaw ?? 0) + (EV ? EV.yaw : 0)) * Math.PI) / 180;
  engine.keyYaw = ky;
  if (ky) {
    const c = Math.cos(ky),
      s = Math.sin(ky);
    kd = [kd[0] * c - kd[2] * s, kd[1], kd[0] * s + kd[2] * c];
  }
  if (EV) {
    EV.write(f);
    if (EV.elev) {
      const e = Math.min(1.2, Math.max(0.06, Math.asin(kd[1]) + EV.elev)),
        h = Math.hypot(kd[0], kd[2]) || 1;
      kd = [(kd[0] / h) * Math.cos(e), Math.sin(e), (kd[2] / h) * Math.cos(e)];
    }
  }
  f.set4('keyDir', kd[0], kd[1], kd[2], 1);
  f.set4(
    'keyColor',
    SCENE.key.color[0] * L.keyIntensity * L.tint[0],
    SCENE.key.color[1] * L.keyIntensity * L.tint[1],
    SCENE.key.color[2] * L.keyIntensity * L.tint[2],
    L.ambient,
  );
  const fp = tl.flashEvent ? flashSource(tl.flashEvent) : tl.flashPos;
  f.set4('flashPos', fp[0], fp[1], fp[2], tl.flash * L.flashIntensity);
  f.set4('flashColor', L.flashColor[0], L.flashColor[1], L.flashColor[2], L.flashRadius);
  const fd = norm(sub(fp, [0, 30, 0]));
  f.set4('flashDir', fd[0], fd[1], fd[2], tl.flash);
  const lp = lampPosition(engine);
  const B = SCENE.beam;
  f.set4('beamOrigin', lp[0], lp[1], lp[2], L.beamIntensity);
  const ct = Math.cos(B.tilt),
    st = Math.sin(B.tilt);
  const a0 = tl.beamAngle,
    a1 = tl.beamAngle + Math.PI;
  f.set4('beamDir0', Math.cos(a0) * ct, st, Math.sin(a0) * ct, Math.cos(B.outerAngle));
  f.set4('beamDir1', Math.cos(a1) * ct, st, Math.sin(a1) * ct, Math.cos(B.innerAngle));
  f.set4('beamColor', B.color[0], B.color[1], B.color[2], B.range);
  f.set4('fog', L.fogDensity, SCENE.fog.falloff, SCENE.fog.base, SCENE.fog.g);
  f.set4('fogColor', L.haze[0], L.haze[1], L.haze[2], L.rain);
  f.set4('opt3', L.seaFill, L.rockKey, L.towerKey, L.rockFill);
  f.set4('opt', L.gobo, L.goboPhase, L.flashShadow, L.pool);
  if (engine.off.has('sungate')) f.views.opt[0] = 0;
  if (engine.off.has('flashshadow')) f.views.opt[2] = 0;
  f.set4('opt2', engine.staging?.poolX ?? L.poolX, L.lid, L.poolW, L.fill);
  const P = engine.post.settings;
  const toward =
    Math.pow(
      Math.max(0, 0.5 + 0.5 * (f.views.camFwd[0] * kd[0] + f.views.camFwd[1] * kd[1] + f.views.camFwd[2] * kd[2])),
      3,
    ) - 0.6;
  P.manualExposure =
    L.exposure * Math.pow(2, (engine.staging?.ev || engine.cam?.ev || 0) - L.viewMeter * toward + 0.15);
  const cam = engine.cam || { position: [0, 0, 100], target: [0, 0, 0], fovY: 0.7 };
  const fd0 =
    cam.focusDistance ||
    Math.hypot(cam.target[0] - cam.position[0], cam.target[1] - cam.position[1], cam.target[2] - cam.position[2]);
  f.set4(
    'lens',
    fd0,
    cam.fStop || 2.8,
    cam.focalMm || OPTICS.sensorHeightMm / 2 / Math.tan(cam.fovY / 2),
    cam.shutter || OPTICS.shutter,
  );
  f.set4('seaState', SCENE.sea.significantHeight, SCENE.sea.peakWavelength, SCENE.sea.choppiness, SCENE.sea.foam);
  f.set4('misc', L.skyFill, tl.phase, engine.options.seed ?? 1, engine.debugView || 0);
  f.views.shadowParams[3] = engine.services?.look?.enabled ? 1 : 0;
  const x = engine.staging?.shader;
  f.set4('stage', engine.frameInfo?.shot?.index ?? 0, engine.frameInfo?.filmT ?? t, x?.[0] || 0, x?.[1] || 0);
  f.set4('stage2', x?.[2] || 0, x?.[3] || 0, x?.[4] || 0, x?.[5] || 0);
  engine.tlState = tl;
}
