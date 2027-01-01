const TAU = Math.PI * 2;
export const WIND_MODES = 16;

export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const fl = (x) => (+x).toExponential(7);

export class WindField {
  constructor(o = {}) {
    const d = o.dir || [1, 0],
      dl = Math.hypot(d[0], d[d.length === 3 ? 2 : 1]) || 1;
    this.dx = d[0] / dl;
    this.dz = d[d.length === 3 ? 2 : 1] / dl;
    this.speed = o.speed ?? 27;
    this.intensity = o.intensity ?? 0.16;
    this.loop = o.loop ?? 24;
    this.refHeight = o.refHeight ?? 10;
    this.shearExp = o.shear ?? 1 / 7;
    this.minShear = o.minShear ?? 0.45;
    this.maxShear = o.maxShear ?? 1.5;
    this.seed = o.seed ?? 1;
    this.modes = o.modes ?? WIND_MODES;
    const L = o.lengthScale ?? 60,
      conv = (o.advection ?? 0.8) * Math.max(this.speed, 1);
    const U = Math.max(this.speed, 1),
      R = rng(this.seed),
      n = this.modes;
    this.m = new Float64Array(n * 8);
    const f0 = 1 / this.loop,
      f1 = Math.max(2 * f0, o.maxFreq ?? 1.6);
    const used = new Set();
    let var0 = 0;
    for (let i = 0; i < n; i++) {
      let cyc = Math.max(1, Math.round(f0 * (f1 / f0) ** (i / Math.max(1, n - 1)) * this.loop));
      while (used.has(cyc)) cyc++;
      used.add(cyc);
      const f = cyc / this.loop,
        df = (f * Math.log(f1 / f0)) / n;
      const S = (4 * L) / U / (1 + (6 * f * L) / U) ** (5 / 3),
        A = Math.sqrt(2 * S * df);
      const a = 12 * Math.sqrt((f / U) ** 2 + (0.12 / L) ** 2),
        xi = ((i * 0.618034 + R()) % 1) * 0.8 + 0.1;
      const kx = (TAU * f) / conv,
        kz = Math.max(-kx * 1.2 - 0.02, Math.min(kx * 1.2 + 0.02, a * Math.tan(Math.PI * (xi - 0.5))));
      this.m.set([kx, kz, TAU * f, A, R() * TAU, 0.8, 0.5, R() * TAU], i * 8);
      var0 += 0.5 * A * A;
    }
    const sc = (this.intensity * this.speed) / Math.sqrt(var0 || 1);
    for (let i = 0; i < n; i++) this.m[i * 8 + 3] *= sc;
    this.sample = (x, y, z, t, out = [0, 0, 0]) => this.at(x, y, z, t, out);
  }
  shear(y) {
    const s = Math.pow(Math.max(y, 0.3) / this.refHeight, this.shearExp);
    return s < this.minShear ? this.minShear : s > this.maxShear ? this.maxShear : s;
  }
  phase(i, s, c, t) {
    const m = this.m,
      o = i * 8;
    return m[o + 2] * t - m[o] * s - m[o + 1] * c + m[o + 4];
  }
  at(x, y, z, t, out) {
    const s = x * this.dx + z * this.dz,
      c = -x * this.dz + z * this.dx,
      m = this.m,
      ph = y * 0.01;
    let u = 0,
      v = 0,
      w = 0;
    for (let o = 0; o < m.length; o += 8) {
      const p = m[o + 2] * t - m[o] * s - m[o + 1] * c + m[o + 4] + ph,
        A = m[o + 3],
        cu = A * Math.cos(p),
        c2 = A * Math.cos(p + m[o + 7]);
      u += cu;
      v += c2;
      w += -0.4 * cu + 0.9165 * A * Math.sin(p + m[o + 7]);
    }
    const k = this.shear(y),
      U = (this.speed + u) * k,
      V = 0.8 * v * k;
    out[0] = U * this.dx - V * this.dz;
    out[1] = 0.5 * w * k;
    out[2] = U * this.dz + V * this.dx;
    return out;
  }
  gust(x, z, t) {
    const s = x * this.dx + z * this.dz,
      c = -x * this.dz + z * this.dx;
    let u = 0;
    for (let i = 0; i < this.modes; i++) u += this.m[i * 8 + 3] * Math.cos(this.phase(i, s, c, t));
    return u;
  }
  uniforms() {
    const u = new Float32Array(8 + this.modes * 8);
    u.set([this.dx, this.dz, this.speed, this.refHeight, this.shearExp, this.minShear, this.maxShear, this.modes]);
    u.set(this.m, 8);
    return u;
  }
  wgsl() {
    const N = this.modes,
      a = [],
      b = [];
    for (let i = 0; i < N; i++) {
      const m = Array.from(this.m.subarray(i * 8, i * 8 + 8));
      a.push(`vec4f(${m.slice(0, 4).map(fl).join(', ')})`);
      b.push(`vec4f(${[m[4], m[5], m[6], m[7]].map(fl).join(', ')})`);
    }
    return `const PHYS_WIND_A = array<vec4f, ${N}>(${a.join(', ')});
const PHYS_WIND_B = array<vec4f, ${N}>(${b.join(', ')});
const PHYS_WIND_DIR = vec2f(${fl(this.dx)}, ${fl(this.dz)});
const PHYS_WIND_MEAN = ${fl(this.speed)};
fn physWindSC(xz: vec2f) -> vec2f { return vec2f(dot(xz, PHYS_WIND_DIR), dot(xz, vec2f(-PHYS_WIND_DIR.y, PHYS_WIND_DIR.x))); }
fn physGust(xz: vec2f, t: f32) -> f32 {
  var A = PHYS_WIND_A; var B = PHYS_WIND_B; let sc = physWindSC(xz); var u = 0.0;
  for (var i = 0; i < ${N}; i++) { u += A[i].w * cos(A[i].z * t - dot(A[i].xy, sc) + B[i].x); }
  return u;
}
fn physWind(p: vec3f, t: f32) -> vec3f {
  var A = PHYS_WIND_A; var B = PHYS_WIND_B; let sc = physWindSC(p.xz); var f = vec3f(0.0);
  for (var i = 0; i < ${N}; i++) {
    let ph = A[i].z * t - dot(A[i].xy, sc) + B[i].x + p.y * 0.01;
    let cu = A[i].w * cos(ph);
    f += vec3f(cu, 0.8 * A[i].w * cos(ph + B[i].w), 0.5 * (-0.4 * cu + 0.9165 * A[i].w * sin(ph + B[i].w)));
  }
  let k = clamp(pow(max(p.y, 0.3) / ${fl(this.refHeight)}, ${fl(this.shearExp)}), ${fl(this.minShear)}, ${fl(this.maxShear)});
  let h = (PHYS_WIND_DIR * (PHYS_WIND_MEAN + f.x) + vec2f(-PHYS_WIND_DIR.y, PHYS_WIND_DIR.x) * f.y) * k;
  return vec3f(h.x, f.z * k, h.y);
}
`;
  }
}
