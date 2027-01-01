//
const B = {
  duration: 35,
  events: {
    throttle_opens: 0.8,
    drain_cocks_open: [1, 9.5],
    cinders: [0, 0],
    driver_slip: [4.9, 5.9],
    sand_on: 5.5,
    grip_returns: 6.3,
    full_pull_restored: 7.1,
    second_cock_clearing: [16.2, 18],
    front_on_trestle: 16.6,
    front_on_truss: 21.3,
    front_off_truss: 25.1,
    front_off_trestle: 26.2,
  },
  consist: [
    { kind: 'loco', load: '2-8-2 with tender', length: 24, height: 4.6, mass_t: 185 },
    { kind: 'canvas', load: 'machinery under canvas', length: 13, height: 3.4, mass_t: 52 },
    { kind: 'box', load: 'boxcar', length: 13, height: 4.1, mass_t: 50 },
    { kind: 'flat', load: 'logs', length: 13, height: 3, mass_t: 54 },
    { kind: 'box', load: 'boxcar', length: 13, height: 4.1, mass_t: 50 },
    { kind: 'flat', load: 'logs', length: 13, height: 3, mass_t: 52 },
    { kind: 'canvas', load: 'sacked freight under canvas', length: 13, height: 3.4, mass_t: 48 },
    { kind: 'caboose', load: 'caboose', length: 12, height: 4, mass_t: 22 },
  ],
  driver_diameter: 1.5,
  front: [
    [0, -132, 3.8, 86],
    [0.25, -131.09, 3.8, 87],
    [0.5, -130.1, 3.81, 87],
    [0.75, -129.11, 3.81, 87],
    [1, -128.19, 3.82, 108],
    [1.25, -127.27, 3.84, 132],
    [1.5, -126.27, 3.87, 159],
    [1.75, -125.26, 3.91, 185],
    [2, -124.32, 3.96, 210],
    [2.25, -123.36, 4.02, 234],
    [2.5, -122.3, 4.1, 240],
    [2.75, -121.23, 4.17, 240],
    [3, -120.21, 4.24, 240],
    [3.25, -119.19, 4.31, 240],
    [3.5, -118.06, 4.39, 240],
    [3.75, -116.9, 4.46, 240],
    [4, -115.82, 4.53, 240],
    [4.25, -114.73, 4.6, 240],
    [4.5, -113.52, 4.67, 240],
    [4.75, -112.3, 4.75, 240],
    [5, -111.15, 4.78, 65],
    [5.25, -110, 4.77, 65],
    [5.5, -108.77, 4.76, 65],
    [5.75, -107.53, 4.75, 65],
    [6, -106.39, 4.75, 100],
    [6.25, -105.25, 4.75, 100],
    [6.5, -104.01, 4.76, 135],
    [6.75, -102.77, 4.79, 180],
    [7, -101.62, 4.84, 223],
    [7.25, -100.45, 4.9, 240],
    [7.5, -99.16, 4.97, 240],
    [7.75, -97.86, 5.04, 240],
    [8, -96.64, 5.11, 240],
    [8.25, -95.41, 5.17, 240],
    [8.5, -94.05, 5.24, 240],
    [8.75, -92.68, 5.31, 240],
    [9, -91.4, 5.37, 240],
    [9.25, -90.1, 5.44, 240],
    [9.5, -88.68, 5.5, 240],
    [9.75, -87.24, 5.57, 240],
    [10, -85.89, 5.63, 240],
    [10.25, -84.53, 5.69, 240],
    [10.5, -83.04, 5.76, 240],
    [10.75, -81.54, 5.83, 240],
    [11, -80.13, 5.89, 240],
    [11.25, -78.71, 5.95, 240],
    [11.5, -77.15, 6.01, 240],
    [11.75, -75.58, 6.08, 239],
    [12, -74.12, 6.14, 236],
    [12.25, -72.63, 6.19, 234],
    [12.5, -71.02, 6.26, 232],
    [12.75, -69.38, 6.32, 230],
    [13, -67.86, 6.37, 228],
    [13.25, -66.32, 6.42, 226],
    [13.5, -64.64, 6.48, 224],
    [13.75, -62.95, 6.54, 222],
    [14, -61.38, 6.59, 220],
    [14.25, -59.79, 6.63, 219],
    [14.5, -58.06, 6.69, 217],
    [14.75, -56.31, 6.74, 215],
    [15, -54.69, 6.78, 214],
    [15.25, -53.05, 6.82, 179],
    [15.5, -51.28, 6.85, 177],
    [15.75, -49.49, 6.89, 174],
    [16, -47.83, 6.91, 172],
    [16.25, -46.17, 6.94, 170],
    [16.5, -44.36, 6.97, 167],
    [16.75, -42.55, 6.99, 165],
    [17, -40.87, 7.02, 163],
    [17.25, -39.18, 7.04, 162],
    [17.5, -37.34, 7.06, 160],
    [17.75, -35.5, 7.09, 158],
    [18, -33.8, 7.11, 156],
    [18.25, -32.09, 7.13, 155],
    [18.5, -30.24, 7.15, 153],
    [18.75, -28.38, 7.17, 152],
    [19, -26.65, 7.18, 150],
    [19.25, -24.93, 7.2, 149],
    [19.5, -23.05, 7.22, 148],
    [19.75, -21.18, 7.23, 146],
    [20, -19.44, 7.25, 145],
    [20.25, -17.7, 7.26, 144],
    [20.5, -15.81, 7.27, 142],
    [20.75, -13.91, 7.29, 141],
    [21, -12.16, 7.3, 140],
    [21.25, -10.41, 7.31, 139],
    [21.5, -8.51, 7.32, 138],
    [21.75, -6.6, 7.34, 137],
    [22, -4.84, 7.35, 136],
    [22.25, -3.08, 7.36, 135],
    [22.5, -1.16, 7.37, 134],
    [22.75, 0.76, 7.38, 133],
    [23, 2.53, 7.38, 132],
    [23.25, 4.3, 7.39, 131],
    [23.5, 6.22, 7.4, 130],
    [23.75, 8.15, 7.41, 129],
    [24, 9.93, 7.42, 128],
    [24.25, 11.71, 7.42, 128],
    [24.5, 13.64, 7.43, 127],
    [24.75, 15.57, 7.44, 126],
    [25, 17.36, 7.45, 125],
    [25.25, 19.15, 7.45, 125],
    [25.5, 21.09, 7.46, 124],
    [25.75, 23.03, 7.46, 123],
    [26, 24.82, 7.47, 122],
    [26.25, 26.61, 7.47, 122],
    [26.5, 28.56, 7.48, 121],
    [26.75, 30.5, 7.48, 121],
    [27, 32.3, 7.49, 120],
    [27.25, 34.1, 7.49, 120],
    [27.5, 36.05, 7.5, 119],
    [27.75, 38, 7.5, 119],
    [28, 39.8, 7.51, 118],
    [28.25, 41.6, 7.51, 118],
    [28.5, 43.55, 7.51, 118],
    [28.75, 45.51, 7.52, 117],
    [29, 47.31, 7.52, 117],
    [29.25, 49.12, 7.52, 117],
    [29.5, 51.07, 7.53, 116],
    [29.75, 53.03, 7.53, 116],
    [30, 54.84, 7.53, 116],
    [30.25, 56.64, 7.54, 115],
    [30.5, 58.6, 7.54, 115],
    [30.75, 60.56, 7.54, 115],
    [31, 62.37, 7.54, 115],
    [31.25, 64.19, 7.55, 115],
    [31.5, 66.15, 7.55, 114],
    [31.75, 68.11, 7.55, 114],
    [32, 69.92, 7.55, 114],
    [32.25, 71.73, 7.55, 114],
    [32.5, 73.7, 7.56, 114],
    [32.75, 75.66, 7.56, 115],
    [33, 77.48, 7.56, 115],
    [33.25, 79.29, 7.56, 115],
    [33.5, 81.26, 7.56, 115],
    [33.75, 83.22, 7.56, 115],
    [34, 85.04, 7.57, 115],
    [34.25, 86.86, 7.57, 115],
    [34.5, 88.82, 7.57, 115],
    [34.75, 90.79, 7.57, 116],
    [35, 92.61, 7.57, 116],
  ],
};
export const DURATION = B.duration;
export const EVENTS = B.events;
export const CONSIST = B.consist;
export const DRIVER_DIAMETER = B.driver_diameter;
export const FRONT = B.front; //
const row = (t) => {
  const dt = FRONT[1][0] - FRONT[0][0],
    n = FRONT.length;
  if (t <= 0) return { s: FRONT[0][1] + t * FRONT[0][2], v: FRONT[0][2] };
  if (t >= FRONT[n - 1][0]) return { s: FRONT[n - 1][1] + (t - FRONT[n - 1][0]) * FRONT[n - 1][2], v: FRONT[n - 1][2] };
  const x = t / dt,
    i = Math.min(n - 2, x | 0),
    u = x - i;
  return { s: FRONT[i][1] + (FRONT[i + 1][1] - FRONT[i][1]) * u, v: FRONT[i][2] + (FRONT[i + 1][2] - FRONT[i][2]) * u };
};
export const trainFrontS = (t) => row(t).s;
export const trainSpeed = (t) => row(t).v;
export const TRAIN_SPEED = 7;
//
export function trainTimeAt(s) {
  const n = FRONT.length,
    a = FRONT[0],
    z = FRONT[n - 1];
  if (s <= a[1]) return a[0] + (s - a[1]) / Math.max(0.5, a[2]);
  if (s >= z[1]) return z[0] + (s - z[1]) / Math.max(0.5, z[2]);
  let lo = 1,
    hi = n - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (FRONT[m][1] >= s) hi = m;
    else lo = m + 1;
  }
  return (
    FRONT[lo - 1][0] +
    ((s - FRONT[lo - 1][1]) / Math.max(1e-9, FRONT[lo][1] - FRONT[lo - 1][1])) * (FRONT[lo][0] - FRONT[lo - 1][0])
  );
}
//
export function trainEffort(t) {
  const dt = FRONT[1][0] - FRONT[0][0];
  return FRONT[Math.min(FRONT.length - 1, Math.max(0, Math.round(t / dt)))][3] || 0;
}
//
export const PREROLL = 30;
//
//
export const WEATHER = {
  speed: 3,
  turbulence: 0.25,
  roughness: 0.1,
  refHeight: 10,
  seed: 4,
  fallbackDir: [0.39, 0.92],
};

function windRng(seed) {
  const M = (1n << 64n) - 1n,
    G = 0x9e3779b97f4a7c15n;
  let s = ((BigInt(seed) * G) & M) ^ 0xd1b54a32d192ed03n;
  const next = () => {
    s = (s + G) & M;
    let z = ((s ^ (s >> 30n)) * 0xbf58476d1ce4e5b9n) & M;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & M;
    return z ^ (z >> 31n);
  };
  next();
  return () => Number(next() >> 11n) / 9007199254740992;
}
/*                                                                                                */
export function windTable(dx, dz, speed = WEATHER.speed, turb = WEATHER.turbulence) {
  const r = windRng(WEATHER.seed ^ 0xa11e),
    TAU = 2 * Math.PI,
    adv = Math.max(1.5, speed * 0.85),
    f0 = 0.07 * Math.max(0.5, speed / 8),
    T = new Float32Array(248),
    raw = [];
  T.set([dx, dz, speed, 24, WEATHER.roughness, WEATHER.refHeight]);
  let v = 0;
  for (let i = 0; i < 24; i++) {
    const f = 0.04 * 80 ** ((i + 0.15 + 0.7 * r()) / 24),
      n = f / f0,
      a = Math.sqrt((0.164 * n) / (1 + 0.164 * n ** (5 / 3)));
    v += (a * a) / 2;
    raw.push([f, a]);
  }
  const sc = turb / Math.sqrt(v);
  raw.forEach(([f, a], i) => {
    const th = (i % 2 ? -1 : 1) * (0.15 + 0.6 * r()),
      c = Math.cos(th),
      s = Math.sin(th),
      k = TAU / Math.max(1, (adv / f) * c),
      cr = -0.9 + 1.8 * r(),
      amp = a * sc * 1.15,
      nl = Math.hypot(1, cr),
      x = amp / nl,
      y = (cr / nl) * amp;
    T.set(
      [
        (dx * c - dz * s) * k,
        (dx * s + dz * c) * k,
        TAU * f,
        r() * TAU,
        dx * x - dz * y,
        dz * x + dx * y,
        (f > 0.2 ? 0.35 : 0.14) * amp,
        0,
      ],
      56 + i * 8,
    );
  });
  for (let k = 0; k < 4; k++) T.set([0, 0, 0, 0, 0.2, 0.1, 10, 1.6, 0.3, 1, 0, 0], 8 + k * 12);
  return T;
}
export const GUST_WGSL = /* wgsl */ `
// Needs fn phWindTexel(i: u32) -> vec4f. 0 = lull, 0.5 = average, 1 = strong gust. Pass wind.turbulence.
fn phGustAt(xz: vec2f, t: f32, turb: f32) -> f32 {
  let d = phWindTexel(0u).xy; var f = vec2f(0.0);
  for (var i = 0u; i < 6u; i++) { let k = phWindTexel(14u + 2u * i); f += phWindTexel(15u + 2u * i).xy * cos(dot(k.xy, xz) - k.z * t + k.w); }
  return clamp(0.5 + dot(f, d) / max(0.05, 2.5 * turb), 0.0, 1.0);
}
`;
/*                                                         */
export function windFromTable(table, turb = WEATHER.turbulence, ground = null) {
  const W = table,
    dx = W[0],
    dz = W[1],
    U = W[2],
    z0 = W[4],
    href = W[5],
    lref = Math.log((href + z0) / z0),
    g0 = 1 / Math.max(0.05, 2.5 * turb);
  const speedAt = (h) => (U * Math.log((Math.min(120, Math.max(0.3, h)) + z0) / z0)) / lref;
  const f = [0, 0, 0];
  const fluct = (x, z, t, m) => {
    let a = 0,
      b = 0,
      c = 0;
    for (let i = 0; i < m; i++) {
      const o = 56 + i * 8,
        p = W[o] * x + W[o + 1] * z - W[o + 2] * t + W[o + 3],
        q = Math.cos(p);
      a += W[o + 4] * q;
      b += W[o + 6] * Math.sin(p);
      c += W[o + 5] * q;
    }
    f[0] = a;
    f[1] = b;
    f[2] = c;
    return f;
  };
  const vec = [dx * U, 0, dz * U];
  const atHeight = (x, z, h, t, out = [0, 0, 0]) => {
    fluct(x, z, t, 24);
    const u = speedAt(h);
    out[0] = (dx + f[0]) * u;
    out[1] = f[1] * u;
    out[2] = (dz + f[2]) * u;
    return out;
  };
  return {
    mean: vec,
    velocity: vec,
    direction: [dx, dz],
    speed: U,
    turbulence: turb,
    refHeight: href,
    table: W,
    vec4s: 62,
    gustWgsl: GUST_WGSL,
    speedAt,
    atHeight,
    /*                                                                                                      */
    at(x, y, z, t, h) {
      if (typeof x !== 'number') {
        [x, y, z, t, h] = [x[0], x[1], x[2], y, z];
      }
      return atHeight(x, z, h ?? (ground ? y - ground(x, z) : href), t);
    },
    /*                                                       */
    gust(x, z, t) {
      fluct(x, z, t, 6);
      return Math.min(1, Math.max(0, 0.5 + (f[0] * dx + f[2] * dz) * g0));
    },
  };
}
/*                                                                                                                    */
export function makeWind(dir, o = {}) {
  let x = +dir?.[0] || 0,
    z = +(dir?.length > 2 ? dir[2] : dir?.[1]) || 0,
    l = Math.hypot(x, z);
  if (l < 1e-6) {
    [x, z] = WEATHER.fallbackDir;
    l = Math.hypot(x, z);
  }
  return windFromTable(
    windTable(x / l, z / l, o.speed ?? WEATHER.speed, o.turbulence ?? WEATHER.turbulence),
    o.turbulence ?? WEATHER.turbulence,
    o.ground || null,
  );
}
