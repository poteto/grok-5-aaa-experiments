import * as W from '../layout.js';
import * as CAM from '../camera.js';

const BESIDE = { perch: 0.35, drip: 0.4, float: 0.4, gust: 0.5, hang: 0.5, contact: 0.45, event: 0.4 };
const flatDir = (x, z) => {
  const l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
};

function plan() {
  let s = 23;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const out = [],
    sites = (W.SITES || []).filter((q) => q.t0 != null);
  const D = W.DURATION || 30,
    shots = CAM.SHOTS?.length
      ? CAM.SHOTS
      : Array.from({ length: Math.ceil(D / 5) }, (_, i) => ({ t0: i * 5, t1: Math.min(D, i * 5 + 5) }));
  shots.forEach((sh) => {
    const len = sh.t1 - sh.t0;
    if (!(len > 0)) return;
    let c;
    try {
      c = CAM.cameraAt(sh.t0 + len / 2);
    } catch {
      return;
    }
    if (!c?.position || !c.target) return;
    const f = flatDir(c.target[0] - c.position[0], c.target[2] - c.position[2]);
    const depth = Math.min(9, Math.max(1.5, c.focusDistance || 5)),
      half = Math.min(5, Math.max(0.8, depth * Math.tan((c.fovY || 0.6) / 2) * 1.78));
    const site = sites.find((q) => q.kind in BESIDE && q.t0 < sh.t1 - 0.5 && q.t1 > sh.t0 + 0.5);
    const sw = [site?.wind, site?.dir].find((v) => v && Number.isFinite(v[0] + v[2])),
      wd = W.WIND_DIR || [-0.8, -0.6],
      want = sw ? [sw[0], sw[2]] : wd;
    const r = [-f[1], f[0]],
      sg = r[0] * want[0] + r[1] * want[1] >= 0 ? 1 : -1;
    const dir = flatDir(r[0] * sg + f[0] * 0.45, r[1] * sg + f[1] * 0.45);
    const at = [c.position[0] + f[0] * depth, c.position[2] + f[1] * depth];
    const k = site ? (site.air ?? BESIDE[site.kind]) : 0.75;
    const speed = half * 1.3;
    const puffs = [],
      gap = 2.3;
    let t =
      site && (site.kind === 'float' || site.kind === 'contact' || site.kind === 'hang') && site.event != null
        ? Math.max(sh.t0 + 0.3, site.event - 1.2)
        : sh.t0 + 0.45 + 0.4 * rnd();
    if (site?.kind === 'gust' && site.event != null) t = site.event + 1.8;
    for (let n = 0; t < sh.t1 - 1.0 && n < 6; n++, t += gap + 0.8 * rnd())
      puffs.push({ t, k: k * (n ? 0.5 + 0.3 * rnd() : 1) });
    const fw = 2 * depth * Math.tan((c.fovY || 0.6) / 2) * 1.78,
      near = Math.min(1, Math.max(0.3, 0.12 + fw * 0.12)) * (site?.kind === 'perch' ? 0.8 : 1);
    const eye = [...c.position, 2 * Math.tan((c.fovY || 0.6) / 2)],
      held = site && ['perch', 'drip', 'contact', 'float', 'event'].includes(site.kind) ? 0 : 1;
    out.push({
      eye,
      held,
      near,
      t0: sh.t0,
      t1: sh.t1,
      at,
      dir,
      speed: Math.max(1.2, speed),
      reach: half * 2.2 + 3,
      puffs,
    });
  });
  return out;
}
let PLAN = null;
export const currents = () => (PLAN ||= plan());

export function currentsAt(t, o, gain = 1) {
  o.fill(0, 0, 12);
  o[2] = 1;
  o[5] = 1;
  o[11] = 1;
  o.fill(0, 16, 20);
  const P = currents();
  const c = P.find((q) => t >= q.t0 && t < q.t1) || (t >= (P.at(-1)?.t1 ?? 1e9) ? P.at(-1) : null);
  if (!c) return o;
  o[0] = c.at[0];
  o[1] = c.at[1];
  o[2] = c.dir[0];
  o[3] = c.dir[1];
  o[4] = 1 / c.speed;
  o[5] = c.reach;
  o[10] = c.near;
  o[11] = c.held;
  o.set(c.eye, 16);
  const live = c.puffs.filter((p) => t > p.t - 1.3 && t < p.t + 5.6).slice(-2);
  live.forEach((p, i) => {
    o[6 + i] = p.k * gain;
    o[8 + i] = t - p.t;
  });
  return o;
}
