import * as camMod from '../../world/camera.js';

const SENSOR_H = (camMod.SENSOR_HEIGHT_MM || 20.25) / 1000;

export function lensInfo(f, renderer, world) {
  if (renderer.lens) return renderer.lens(f);
  const cam = f.cam;
  const H = renderer.height || 1080;
  const focal = SENSOR_H / 2 / Math.tan(cam.fovY / 2);
  const post = renderer.stages?.post;
  const pp = post?.params;
  if (pp && pp.dof === false) return null;
  let focus = null,
    fStop = 4.0;
  let authored = false;
  if (camMod.authoredCamera) {
    try {
      const ac = camMod.authoredCamera(f.time);
      if (
        ac &&
        ac.focusDist &&
        Math.abs(ac.position[0] - cam.position[0]) +
          Math.abs(ac.position[1] - cam.position[1]) +
          Math.abs(ac.position[2] - cam.position[2]) <
          1e-3 &&
        Math.abs((ac.fovY * Math.PI) / 180 - cam.fovY) < 1e-3
      ) {
        focus = ac.focusDist;
        fStop = ac.fStop || 4;
        authored = true;
      }
    } catch (e) {
      focus = null;
    }
  }
  if (!authored) {
    const t = cam.target;
    focus = Math.hypot(t[0] - cam.position[0], t[1] - cam.position[1], t[2] - cam.position[2]);
    const fox = world?.fox?.evaluate?.(f.time);
    if (fox?.head) {
      const h = fox.head,
        d = [h[0] - cam.position[0], h[1] - cam.position[1], h[2] - cam.position[2]];
      const z = d[0] * f.fwd[0] + d[1] * f.fwd[1] + d[2] * f.fwd[2];
      if (z > 0.1 && z / Math.hypot(...d) > Math.cos(cam.fovY * 0.9)) focus = z;
    }
    if (focal < 0.05) fStop = 5.6;
  }
  if (authored && pp?.fStopScale) fStop *= pp.fStopScale;
  if (pp?.fStopOverride) fStop = pp.fStopOverride;
  if (pp?.focusOverride) focus = pp.focusOverride;
  if (!post || !pp) return null;
  const s = Math.max(focus, focal * 1.5);
  const cocInf = ((0.5 * focal * focal) / (fStop * (s - focal)) / SENSOR_H) * H;
  const maxCoc = (pp.maxCoc || 0.03) * H;
  return { focus: s, cocInf, maxCoc };
}

export function cocAt(L, z) {
  if (!L) return 0;
  if (L.cocAt) return L.cocAt(z);
  return Math.min(L.maxCoc, Math.abs((L.cocInf * (z - L.focus)) / Math.max(z, 1e-3)));
}
