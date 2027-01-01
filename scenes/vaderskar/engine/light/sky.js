import { toHalf } from '../half.js';

const RE = 6360,
  RA = 6460;
const BR = [5.802e-3, 13.558e-3, 33.1e-3],
  BO = [0.65e-3, 1.881e-3, 0.085e-3];
const HR = 8,
  HM = 1.2;
export const SKY_MAP_WGSL = /* wgsl */ `
fn vk_skyUV(d: vec3f) -> vec2f {
  let e = asin(clamp(d.y, -1.0, 1.0)) / 1.5707963;
  return vec2f(atan2(d.z, d.x) / 6.2831853 + 0.5, 0.5 - 0.5 * sign(e) * sqrt(abs(e)));
}
`;
const uvDir = (u, v) => {
  const az = (u - 0.5) * 2 * Math.PI;
  let e = (0.5 - v) * 2;
  e = (Math.sign(e) * e * e * Math.PI) / 2;
  const r = Math.cos(e);
  return [Math.cos(az) * r, Math.sin(e), Math.sin(az) * r];
};

function sphere(o, d, r) {
  const b = o[0] * d[0] + o[1] * d[1] + o[2] * d[2],
    c = o[0] ** 2 + o[1] ** 2 + o[2] ** 2 - r * r,
    q = b * b - c;
  return q < 0 ? -1 : -b + Math.sqrt(q);
}
const ozone = (h) => Math.max(0, 1 - Math.abs(h - 25) / 15);

export function atmosphere(sun, o = {}) {
  const mie = (o.mie ?? 1.6) * 3.996e-3,
    g = o.g ?? 0.78,
    oz = o.ozone ?? 1.2,
    ms = o.multi ?? 1;
  const ext = (r, m, z, k) => BR[k] * r + mie * 1.11 * m + BO[k] * oz * z;
  const trans = (p, d, n = 8) => {
    const L = Math.min(sphere(p, d, RA), 600) / n;
    let r = 0,
      m = 0,
      z = 0;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) * L,
        h = Math.max(0, Math.hypot(p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t) - RE);
      r += Math.exp(-h / HR) * L;
      m += Math.exp(-h / HM) * L;
      z += ozone(h) * L;
    }
    return [0, 1, 2].map((k) => Math.exp(-ext(r, m, z, k)));
  };
  const NT = 64,
    tab = [];
  for (let i = 0; i < NT; i++) tab.push(trans([0, RE + 60 * (i / (NT - 1)) ** 2 + 0.01, 0], sun, 12));
  const tAt = (h) => {
    const x = Math.min(NT - 1.001, Math.sqrt(Math.max(h, 0) / 60) * (NT - 1)),
      i = x | 0,
      w = x - i;
    return [0, 1, 2].map((k) => tab[i][k] * (1 - w) + tab[i + 1][k] * w);
  };
  const radiance = (d, n = 16) => {
    const org = [0, RE + 0.05, 0],
      L = Math.min(sphere(org, d, RA), 500);
    const mu = d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2];
    const pr = (3 / (16 * Math.PI)) * (1 + mu * mu);
    const pm = Math.min(
      4,
      ((3 / (8 * Math.PI)) * ((1 - g * g) * (1 + mu * mu))) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * mu, 1.5)),
    );
    const T = [1, 1, 1],
      out = [0, 0, 0];
    let tp = 0;
    for (let i = 0; i < n; i++) {
      const t1 = L * ((i + 1) / n) ** 2,
        dt = t1 - tp,
        t = tp + dt / 2;
      tp = t1;
      const h = Math.max(0, Math.hypot(d[0] * t, org[1] + d[1] * t, d[2] * t) - RE);
      const r = Math.exp(-h / HR),
        m = Math.exp(-h / HM),
        z = ozone(h),
        ts = tAt(h);
      for (let k = 0; k < 3; k++) {
        const e = ext(r, m, z, k) + 1e-9,
          st = Math.exp(-e * dt),
          sc = BR[k] * r + mie * m;
        const S =
          (BR[k] * r * pr + mie * m * pm) * ts[k] + sc * ms * 0.09 * (0.4 + 0.6 * ts[k]) * Math.max(sun[1], 0.05);
        out[k] += (T[k] * (S - S * st)) / e;
        T[k] *= st;
      }
    }
    return out;
  };
  return { radiance, sunT: tab[0], extinction: [0, 1, 2].map((k) => ext(1, 1, 0, k) / 1000) };
}

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export function buildSky(sun, o = {}) {
  const A = atmosphere(sun, o);
  let sunLevel = o.sunLevel ?? 3.2;
  const wb = o.whiteBalance ?? 0.6,
    tl = lum(A.sunT);
  const ref = o.refSun ? atmosphere(o.refSun, o).sunT : A.sunT,
    rl = lum(ref);
  if (o.refSun) sunLevel *= Math.pow(tl / rl, 0.5);
  const bal = ref.map((t) => Math.pow(rl / t, wb));
  const K = (o.sunLevel ?? 3.2) / rl;
  const sunColor = A.sunT.map((t, k) => t * bal[k] * (sunLevel / tl));
  const skyGain = (o.skyGain ?? 1.2) * Math.PI * K,
    sat = o.skySat ?? 0.96,
    tint = o.tint || [0.81, 1, 1.5];
  const grade = (c) => {
    const s = c.map((v, k) => v * bal[k] * skyGain * tint[k]),
      l = lum(s);
    return s.map((v) => Math.max(0, l + (v - l) * sat));
  };
  const W = 256,
    H = 128,
    cw = 64,
    ch = 32,
    coarse = new Float32Array(cw * ch * 3);
  for (let j = 0; j < ch; j++)
    for (let i = 0; i < cw; i++) {
      let d = uvDir((i + 0.5) / cw, (j + 0.5) / ch);
      if (d[1] < 0.01) {
        const l = Math.hypot(d[0], d[2]) || 1;
        d = [d[0] / l, 0.01, d[2] / l];
      }
      coarse.set(grade(A.radiance(d)), (j * cw + i) * 3);
    }
  const irr = [0, 0, 0];
  const sampleC = (u, v) => {
    const x = u * cw - 0.5,
      y = Math.min(ch - 1, Math.max(0, v * ch - 0.5)),
      i = Math.floor(x),
      j = Math.min(ch - 2, Math.floor(y)),
      fx = x - i,
      fy = y - j;
    const at = (a, b, k) => coarse[(b * cw + ((a + cw) % cw)) * 3 + k];
    return [0, 1, 2].map(
      (k) =>
        (at(i, j, k) * (1 - fx) + at(i + 1, j, k) * fx) * (1 - fy) +
        (at(i, j + 1, k) * (1 - fx) + at(i + 1, j + 1, k) * fx) * fy,
    );
  };
  const toUV = (d) => {
    const e = Math.asin(Math.max(-1, Math.min(1, d[1]))) / (Math.PI / 2);
    return [Math.atan2(d[2], d[0]) / (2 * Math.PI) + 0.5, 0.5 - 0.5 * Math.sign(e) * Math.sqrt(Math.abs(e))];
  };
  const NS = 512,
    dirs = [];
  for (let i = 0; i < NS; i++) {
    const y = 1 - (2 * (i + 0.5)) / NS,
      r = Math.sqrt(1 - y * y),
      a = i * 2.39996;
    dirs.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  for (const d of dirs)
    if (d[1] > 0) {
      const c = sampleC(...toUV(d));
      for (let k = 0; k < 3; k++) irr[k] += (c[k] * d[1] * 4) / NS;
    }
  const gAlb = o.groundAlbedo || [0.11, 0.105, 0.08];
  const ground = gAlb.map((a, k) => a * (sunColor[k] * Math.max(sun[1], 0) * 0.85 + irr[k]));
  const full = (d) => {
    if (d[1] >= 0) return sampleC(...toUV(d));
    const hz = sampleC(toUV(d)[0], 0.49),
      w = Math.exp(d[1] * 14);
    return ground.map((g, k) => g * (1 - w) + hz[k] * w);
  };
  const data = new Uint16Array(W * H * 4),
    one = toHalf(1);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const c = full(uvDir((i + 0.5) / W, (j + 0.5) / H)),
        q = (j * W + i) * 4;
      data[q] = toHalf(c[0]);
      data[q + 1] = toHalf(c[1]);
      data[q + 2] = toHalf(c[2]);
      data[q + 3] = one;
    }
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
  const sh = new Float32Array(36),
    conv = [1, 2 / 3, 2 / 3, 2 / 3, 0.25, 0.25, 0.25, 0.25, 0.25];
  for (const d of dirs) {
    const c = full(d),
      b = basis(...d);
    for (let i = 0; i < 9; i++) for (let k = 0; k < 3; k++) sh[i * 4 + k] += (c[k] * b[i] * conv[i] * 4 * Math.PI) / NS;
  }
  return { radiance: full, W, H, data, sh, sunColor, skyColor: irr, groundColor: ground, extinction: A.extinction };
}
