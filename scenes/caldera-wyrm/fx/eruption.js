export const SURGES = [
  { shot: 'first-light', at: 0.3, t: 1.2, strength: 0.7, rise: 2.0, fall: 1.6 },
  { shot: 'crossing', at: 0.9, t: 7.15, strength: 1.0, rise: 1.8, fall: 2.0, staged: true },
  { shot: 'approach', at: 0.5, t: 11.75, strength: 0.8, rise: 1.8, fall: 2.2 },
  { shot: 'holding', at: 0.95, t: 20.9, strength: 1.0, rise: 1.7, fall: 2.6, staged: true },
  { shot: 'departure', at: 0.8, t: 29.4, strength: 1.0, rise: 1.9, fall: 3.0, staged: true },
];

const BEFORE = [
  [62, 0.7, 2, 4],
  [50, 0.5, 2, 3.5],
  [41, 0.9, 2, 4],
  [30, 0.55, 2, 3],
  [22, 0.9, 2, 3.5],
  [14, 0.6, 2, 3],
  [7, 0.85, 2, 2.8],
];

export const BASE = { level: 0.15, growth: 0.05 };
const MIN_WIDTH = 1.6;

let list = [],
  span = 30;

export function ventSeen(film, vent, t) {
  const c = film.camera(t),
    p = c.position,
    sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    nrm = (a) => {
      const l = Math.hypot(...a) || 1;
      return a.map((v) => v / l);
    };
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const f = nrm(sub(c.target, p)),
    r = nrm(cr(f, [0, 1, 0])),
    u = cr(r, f),
    ty = Math.tan((c.fovY * Math.PI) / 360);
  const v = sub([vent[0], vent[1] + 30, vent[2]], p),
    z = dot(v, f);
  return z > 1 && Math.abs(dot(v, r) / z / ty / (16 / 9)) < 1.05 && Math.abs(dot(v, u) / z / ty) < 1.05;
}

function window_(film, vent, sh) {
  let best = null,
    a = null;
  const dt = 0.2;
  for (let t = sh.start + 0.05; t < sh.end; t += dt) {
    if (ventSeen(film, vent, t)) {
      if (a === null) a = t;
      if (!best || t - a > best[1] - best[0]) best = [a, t];
    } else a = null;
  }
  return best;
}

export function schedule(film, vent) {
  const shots = film?.shots || [];
  span = shots.length ? shots[shots.length - 1].end : 30;
  const see =
    vent && typeof film?.camera === 'function'
      ? (sh) => {
          try {
            return window_(film, vent, sh);
          } catch {
            return null;
          }
        }
      : null;
  let src = film?.surges || SURGES;
  if (!film?.surges && shots.length && !SURGES.some((s) => shots.some((q) => q.name === s.shot))) {
    src = [];
    let last = -10;
    for (const q of shots) {
      const w = see ? see(q) : [q.start, q.end];
      if (!w || w[1] - w[0] < 0.8) continue;
      const t = w[0] + 0.7 * (w[1] - w[0]);
      if (t - last < 5.5) continue;
      src.push({ t, strength: 0.7 + 0.3 * (t / span), rise: 1.8, fall: 2.4, staged: src.length > 0 });
      last = t;
    }
  }
  list = src
    .map((s) => {
      const sh = s.shot && shots.find((q) => q.name === s.shot);
      let t = sh ? sh.start + (s.at ?? 0.8) * (sh.end - sh.start) : s.t;
      if (sh && see && s.staged && !s.pin && !film.surges) {
        const w = see(sh);
        if (w && (t < w[0] || t > w[1] + 0.3)) t = w[0] + (t > w[1] ? 0.6 : 0.3) * (w[1] - w[0]);
      }
      return {
        t,
        strength: s.strength ?? 0.8,
        rise: Math.max(s.rise ?? 2, MIN_WIDTH),
        fall: Math.max(s.fall ?? 2.6, MIN_WIDTH),
        staged: !!s.staged,
      };
    })
    .filter((s) => Number.isFinite(s.t))
    .sort((a, b) => a.t - b.t);
  return list;
}
schedule(null);

export const surges = () => list;

export function erupt(t) {
  let s = 0;
  const add = (t0, a, up, dn) => {
    const x = (t - t0) / (t < t0 ? up : dn);
    if (x > -2.5 && x < 2.5) s = Math.max(s, a * Math.exp(-x * x));
  };
  if (t < 2) for (const [b, a, up, dn] of BEFORE) add(-b, a, up, dn);
  for (const q of list) add(q.t, q.strength, q.rise, q.fall);
  add(span + 8, 0.6, 2, 3);
  return BASE.level + BASE.growth * Math.min(1, Math.max(0, t / span)) + s;
}

export const RISE = { v0: 55, L: 600 };

export const ventLight = (t) => 0.65 + 1.0 * erupt(t - 0.2) + 0.05 * Math.sin(3.1 * t + 1.0) + 0.03 * Math.sin(5.3 * t);

const g = (x) => x.toFixed(3);

export const ET0 = -80,
  EN = 256;
export function eruptTable() {
  const a = new Float32Array(EN);
  for (let i = 0; i < EN; i++) a[i] = erupt(ET0 + i / 2);
  return a;
}
export const ERUPT_WGSL = /* wgsl */ `
@in uniform er_tab: array<vec4f, 64>;
fn er_s(i: i32) -> f32 { let k = clamp(i, 0, 255); return er_tab[k >> 2][k & 3]; }
fn eruptAt(t: f32) -> f32 { let x = clamp((t - (${g(ET0)})) * 2.0, 0.0, 254.99); let i = i32(x); return mix(er_s(i), er_s(i + 1), fract(x)); }
fn eruptRise(s: f32) -> f32 { let q = max(s, 0.0); return (q + q * q / ${g(2 * RISE.L)}) / ${g(RISE.v0)}; }
`;
