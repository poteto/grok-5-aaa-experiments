const R_EARTH = 6360e3,
  R_ATMO = 6460e3;
const BETA_R = [5.802e-6, 13.558e-6, 33.1e-6],
  H_R = 8000;
const BETA_M = 3.996e-6,
  BETA_M_EXT = 4.44e-6,
  H_M = 1200;
const BETA_O = [0.65e-6, 1.881e-6, 0.085e-6];
export const SUN_ILLUMINANCE_TOA = 128;

function raySphere(o, d, r) {
  const b = o[0] * d[0] + o[1] * d[1] + o[2] * d[2];
  const c = o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - r * r;
  const disc = b * b - c;
  if (disc < 0) return -1;
  return -b + Math.sqrt(disc);
}
function raySphereNear(o, d, r) {
  const b = o[0] * d[0] + o[1] * d[1] + o[2] * d[2];
  const c = o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - r * r;
  const disc = b * b - c;
  if (disc < 0) return -1;
  return -b - Math.sqrt(disc);
}
const ozone = (h) => Math.max(0, 1 - Math.abs(h - 25000) / 15000);

function density(h, mie) {
  return [Math.exp(-h / H_R), Math.exp(-h / H_M) * mie, ozone(h)];
}

export function transmittance(o, d, mie = 1, steps = 8) {
  const L = raySphere(o, d, R_ATMO);
  const ds = L / steps;
  let r = 0,
    m = 0,
    oz = 0;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) * ds;
    const h = Math.hypot(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t) - R_EARTH;
    const dd = density(h, mie);
    r += dd[0] * ds;
    m += dd[1] * ds;
    oz += dd[2] * ds;
  }
  return [0, 1, 2].map((k) => Math.exp(-(BETA_R[k] * r + BETA_M_EXT * m + BETA_O[k] * oz)));
}

export function skyRadiance(dir, sunDir, opts = {}) {
  const mie = opts.mie ?? 1.5,
    g = opts.g ?? 0.76;
  const o = [0, R_EARTH + 50, 0];
  let L = raySphere(o, dir, R_ATMO);
  const Lg = raySphereNear(o, dir, R_EARTH);
  let ground = false;
  if (Lg > 0) {
    L = Lg;
    ground = true;
  }
  const steps = 24;
  let tr = 0,
    tm = 0,
    to = 0;
  const sumR = [0, 0, 0],
    sumM = [0, 0, 0];
  const mu = dir[0] * sunDir[0] + dir[1] * sunDir[1] + dir[2] * sunDir[2];
  const phR = (3 / (16 * Math.PI)) * (1 + mu * mu);
  const phM =
    ((3 / (8 * Math.PI)) * ((1 - g * g) * (1 + mu * mu))) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * mu, 1.5));
  let prevT = 0;
  for (let i = 0; i < steps; i++) {
    const t1 = L * ((i + 1) / steps) ** 2;
    const ds = t1 - prevT;
    const t = prevT + ds * 0.5;
    prevT = t1;
    const p = [o[0] + dir[0] * t, o[1] + dir[1] * t, o[2] + dir[2] * t];
    const h = Math.hypot(...p) - R_EARTH;
    const dd = density(h, mie);
    tr += dd[0] * ds;
    tm += dd[1] * ds;
    to += dd[2] * ds;
    const ts = transmittance(p, sunDir, mie, 6);
    for (let k = 0; k < 3; k++) {
      const tv = Math.exp(-(BETA_R[k] * tr + BETA_M_EXT * tm + BETA_O[k] * to));
      sumR[k] += dd[0] * tv * ts[k] * ds;
      sumM[k] += dd[1] * tv * ts[k] * ds;
    }
  }
  const ms = opts.multiScatter ?? 1.0;
  const out = [0, 1, 2].map(
    (k) => SUN_ILLUMINANCE_TOA * (sumR[k] * BETA_R[k] * phR + sumM[k] * BETA_M * phM) * (1 + 0.6 * ms),
  );
  return { rgb: out, ground };
}

export function sunTransmittance(sunDir, mie = 1.5) {
  return transmittance([0, R_EARTH + 50, 0], sunDir, mie, 16);
}

export function bakeSky(sunDir, opts = {}) {
  const W = opts.width || 256,
    H = opts.height || 128;
  const data = new Float32Array(W * H * 4);
  const groundAlb = opts.groundAlbedo || [0.12, 0.14, 0.08];
  const sunT = sunTransmittance(sunDir, opts.mie ?? 1.5);
  const sunE = sunT.map((t) => t * SUN_ILLUMINANCE_TOA);
  for (let j = 0; j < H; j++) {
    const v = (j + 0.5) / H,
      th = v * Math.PI;
    for (let i = 0; i < W; i++) {
      const u = (i + 0.5) / W,
        ph = (u - 0.5) * Math.PI * 2;
      let d = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
      let c;
      if (d[1] < 0) {
        const up = skyRadiance([d[0], Math.max(0.02, -d[1] * 0.2), d[2]], sunDir, opts).rgb;
        const hz = Math.exp(d[1] * 12);
        const gnd = groundAlb.map((a, k) => a * ((sunE[k] * Math.max(sunDir[1], 0)) / Math.PI + up[k] * 0.8));
        c = gnd.map((g, k) => g * (1 - hz) + up[k] * hz);
      } else c = skyRadiance(d, sunDir, opts).rgb;
      data.set([c[0], c[1], c[2], 1], (j * W + i) * 4);
    }
  }
  return { data, W, H, sunE };
}

export function skySH(sky) {
  const { data, W, H } = sky;
  const sh = new Float32Array(9 * 3);
  const basis = (x, y, z) => [
    0.282095,
    0.488603 * y,
    0.488603 * z,
    0.488603 * x,
    1.092548 * x * y,
    1.092548 * y * z,
    0.315392 * (3 * z * z - 1),
    1.092548 * x * z,
    0.546274 * (x * x - y * y),
  ];
  let wsum = 0;
  for (let j = 0; j < H; j++) {
    const th = ((j + 0.5) / H) * Math.PI,
      st = Math.sin(th);
    for (let i = 0; i < W; i++) {
      const ph = ((i + 0.5) / W - 0.5) * Math.PI * 2;
      const d = [st * Math.cos(ph), Math.cos(th), st * Math.sin(ph)];
      const w = st * (Math.PI / H) * ((2 * Math.PI) / W);
      wsum += w;
      const b = basis(d[0], d[1], d[2]);
      for (let k = 0; k < 9; k++) for (let c = 0; c < 3; c++) sh[k * 3 + c] += data[(j * W + i) * 4 + c] * b[k] * w;
    }
  }
  const conv = [1, 2 / 3, 2 / 3, 2 / 3, 1 / 4, 1 / 4, 1 / 4, 1 / 4, 1 / 4];
  for (let k = 0; k < 9; k++) for (let c = 0; c < 3; c++) sh[k * 3 + c] *= conv[k];
  return sh;
}
