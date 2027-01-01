import { lookAt, orthoRev, mul, sub, norm, dot } from '../../engine/math.js';
import { clamp } from './gpu.js';

const q = (x, k = 4) => Math.pow(2, Math.ceil(Math.log2(x) * k - 1e-6) / k);

export function planCascades(fovY, focus, o = {}) {
  const tanY = Math.tan(fovY / 2);
  const F = clamp(focus, 1, 400);
  const tele = clamp((0.3 - tanY) / 0.2, 0, 1);
  const far = clamp(o.far || 160, 90, 900);
  const wide = [7, 17, 42, far];
  const k = clamp(F / 13, 0.6, 12);
  const long = [6.4 * k, 15.5 * k, Math.max(36 * k, 36), Math.max(90 * k, Math.min(far, 110 * Math.sqrt(k)))];
  const sp = wide.map((w, i) => Math.round(Math.exp(Math.log(w) + (Math.log(long[i]) - Math.log(w)) * tele) * 2) / 2);
  for (let i = 1; i < 4; i++) sp[i] = Math.max(sp[i], sp[i - 1] * 1.6);
  const n0 = tele > 0.5 && k > 1.5 ? Math.pow(2, Math.floor(Math.log2(sp[0] * 0.5) * 4) / 4) : 0.5;
  return { n0, splits: sp };
}

export function makeCascades(r, getFocus, o = {}, getShot = () => null) {
  const plans = new Map();
  return (cam, aspect) => {
    const s = getShot(cam),
      far = typeof o.far === 'function' ? o.far() : o.far;
    let plan;
    if (s) {
      const key = s.key + '|' + far + '|' + aspect;
      plan = plans.get(key);
      if (!plan) {
        plan = { ...planCascades(s.fovY, s.focus, { far }), fovY: s.fovY };
        plans.set(key, plan);
      }
      if (cam.fovY > plan.fovY * 1.001) plan = { ...planCascades(cam.fovY, getFocus(cam), { far }), fovY: cam.fovY };
    } else plan = { ...planCascades(cam.fovY, getFocus(cam), { far }), fovY: cam.fovY };
    const { n0, splits } = plan;
    const fwd = norm(sub(cam.target, cam.position));
    const tanY = Math.tan(plan.fovY / 2),
      tanX = tanY * aspect,
      L = r.sun.dir;
    const lv = lookAt([0, 0, 0], [-L[0], -L[1], -L[2]], Math.abs(L[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0]);
    const ax = [lv[0], lv[4], lv[8]],
      ay = [lv[1], lv[5], lv[9]],
      az = [lv[2], lv[6], lv[10]];
    const mats = [],
      texels = [],
      depths = [];
    let prev = n0;
    for (let c = 0; c < 4; c++) {
      const far = splits[c],
        a = c ? prev * 0.88 : prev;
      const k2 = tanX * tanX + tanY * tanY;
      const zc = Math.min(far, 0.5 * (a + far) * (1 + k2));
      let rad = Math.sqrt((far - zc) ** 2 + far * far * k2);
      rad = Math.ceil(rad * 4) / 4;
      if (rad > 20) rad = q(rad, 12);
      const ctr = [0, 1, 2].map((i) => cam.position[i] + fwd[i] * zc);
      const texel = (2 * rad) / r.shadowSize;
      const cx = Math.floor(dot(ctr, ax) / texel) * texel,
        cy = Math.floor(dot(ctr, ay) / texel) * texel,
        cz = dot(ctr, az);
      const back = 120;
      const zn = -cz - rad - back,
        zf = -cz + rad;
      mats.push(mul(orthoRev(cx - rad, cx + rad, cy - rad, cy + rad, zn, zf), lv));
      texels.push(texel);
      depths.push(zf - zn);
      prev = far;
    }
    return { mats, splits, texels, depths };
  };
}
