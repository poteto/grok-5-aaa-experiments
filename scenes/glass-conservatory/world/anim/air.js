import { WIND_DIR, SQUALLS, SHELTERS } from '../plan/wind.js';

const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const sm = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export const SHAPES = [
  { rise: 0.4, fall: 0.6 },
  { rise: 0.3, fall: 0.42 },
];
export function makeGust(g) {
  g = { peak: 1.5, frontSpeed: 3, decay: 8, halfAngle: 1.2, width: 1, rise: 0.4, fall: 1.2, turbulence: 0.25, ...g };
  g.dir = unit(g.dir);
  const fall = Math.max(g.fall, 0.05),
    rise = cl(g.rise, 0.02, fall * 0.8),
    a = 1 / fall;
  let lo = a * 1.01,
    hi = a * 1000;
  for (let i = 0; i < 40; i++) {
    const m = Math.sqrt(lo * hi);
    if (Math.log(m / a) / (m - a) > rise) lo = m;
    else hi = m;
  }
  const b = Math.sqrt(lo * hi);
  g.a = a;
  g.b = b;
  g.nrm = 1 / (Math.exp(-a * rise) - Math.exp(-b * rise));
  g.cosHalf = Math.cos(Math.min(g.halfAngle, 2.8));
  g.halfAngle = Math.min(g.halfAngle, 2.8);
  g.end = g.start + 9 * fall;
  g.gone = g.start + (g.id === 'main' ? 8.5 : Math.min(3, (2 * g.decay) / g.frontSpeed) + 3.5);
  g.shape = fall > 0.5 ? 0 : 1;
  return g;
}

export function gusts() {
  return SQUALLS.map((g) => {
    const o = makeGust({ ...SHAPES[0], turbulence: 0.3, ...g });
    o.gone = o.start + (g.lasts ?? 8.5);
    return o;
  }).sort((p, q) => p.start - q.start);
}
export const GUSTS = gusts();

export function calmAt(t) {
  return 1;
}

export function reach(g, p) {
  const r = [p[0] - g.origin[0], p[1] - g.origin[1], p[2] - g.origin[2]],
    s = dot(r, g.dir),
    w = g.width;
  if (s < -w) return [0, 0, ...g.dir];
  const lat = [r[0] - g.dir[0] * s, r[1] - g.dir[1] * s, r[2] - g.dir[2] * s],
    ll = Math.hypot(...lat);
  const ex = Math.max(ll - w, 0),
    al = Math.max(s, 0),
    dist = Math.hypot(al, ex),
    c = dist > 1e-4 ? al / dist : 1;
  const cone = g.cosHalf <= -0.99 ? 1 : sm(g.cosHalf, g.cosHalf + 0.6 * (1 - g.cosHalf), c);
  const back = s < 0 ? sm(-w, 0, s) : 1;
  const f = ex > 0 ? unit([0, 1, 2].map((i) => g.dir[i] * (al + w) + (lat[i] * ex) / Math.max(ll, 1e-6))) : g.dir;
  const q = dist / g.decay;
  return [dist / g.frontSpeed, g.peak * Math.exp(-q) * (1 - sm(2, 3, q)) * cone * back, ...f];
}
export const envelope = (g, x) => (x <= 0 || x * g.a > 9 ? 0 : g.nrm * (Math.exp(-g.a * x) - Math.exp(-g.b * x)));

export function airAt(p, t, list = GUSTS) {
  const o = [0, 0, 0];
  for (const g of list) {
    if (t < g.start || t > (g.snap ? g.gone : g.end + 15)) continue;
    const [d, u, x, y, z] = reach(g, p);
    if (u <= 1e-4) continue;
    const e = envelope(g, t - g.start - d) * u;
    o[0] += x * e;
    o[1] += y * e;
    o[2] += z * e;
  }
  let k = 0.12;
  for (const [x, z, a, b] of SHELTERS) k = Math.min(k, 0.12 * sm(a, b, Math.hypot(p[0] - x, p[2] - z)));
  o[0] += WIND_DIR[0] * k;
  o[2] += WIND_DIR[1] * k;
  return o;
}
