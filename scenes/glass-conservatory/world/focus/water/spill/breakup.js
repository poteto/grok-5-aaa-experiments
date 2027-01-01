export const KAP = 0.072 / 1000,
  G = 9.81;
export const PHYS = { Q: 0.0016, core: 0.7, duty: 1.6, d0: 0.08, d0c: 0.12, surge: 0.35, stretch: 1.6 };
export const TUNE = { phys: 1, neck: 1, bound: 1 };

export const rayleigh = (R, x = 0.697) => Math.sqrt(KAP / (2 * R ** 3)) * Math.sqrt(x * x - x ** 4);
export const radius = (Q, v) => Math.sqrt(Q / (Math.PI * v));

export const airRatio = (x) => Math.min(3, 2 * x + x * x);

const speed = (v0, t) => Math.hypot(v0[0], v0[1] - G * t, v0[2]);

export function attach(out, mains, P = PHYS) {
  const list = [];
  for (const { S, m, big } of mains) {
    const core = out[m],
      ligs = out.filter((s) => s !== core && s.T === S.time && s.gate > 0);
    const share = big ? P.core : 0.85,
      wsum = ligs.reduce((a, s) => a + s.r * s.r, 0) || 1;
    for (const s of [core, ...ligs]) {
      const isCore = s === core,
        Q = P.Q * (isCore ? share : (((1 - share) * s.r * s.r) / wsum) * P.duty);
      const t0 = isCore ? 0 : s.em * s.T,
        d0 = isCore ? P.d0c : P.d0;
      let tb = s.T,
        acc = 0;
      const n = 200,
        dt = (s.T - t0) / n;
      let broke = false;
      for (let i = 0; i < n; i++) {
        acc += rayleigh(radius(Q, speed(s.v0, t0 + (i + 0.5) * dt))) * dt;
        if (!broke && d0 * Math.exp(acc) >= 1) {
          tb = t0 + (i + 1) * dt;
          broke = true;
        }
      }
      const tm = t0 + 0.5 * (tb - t0),
        vm = speed(s.v0, tm),
        Rm = radius(Q, vm);
      const period = (2 * Math.PI * Rm) / 0.697 / vm;
      const vEnd = speed(s.v0, s.T);
      s.ph = [Q, t0, isCore ? -d0 : d0, period * P.stretch];
      s.info = {
        big,
        core: isCore,
        Q,
        t0,
        tb: broke ? tb : null,
        lg: acc,
        period,
        Rm,
        Rend: radius(Q, vEnd),
        vEnd,
        drop: 3.78 * Rm,
        drawn: s.r,
      };
      list.push(s);
    }
  }
  return list;
}

const pcg = (v) => {
  const s = (Math.imul(v, 747796405) + 2891336453) >>> 0;
  const w = Math.imul((s >>> ((s >>> 28) + 4)) ^ s, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
};
const h1 = (i, s) => (pcg((Math.imul(i, 1597334677) ^ Math.imul(s, 3812015801)) >>> 0) >>> 8) / 16777216;
const nz = (x, s) => {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * (3 - 2 * f);
  return (h1(i, s) * (1 - u) + h1(i + 1, s) * u) * 2 - 1;
};
const agit = (b) => Math.max(-1.2, Math.min(1.2, nz(b * 1.9, 71) * 0.9 + nz(b * 5.3, 72) * 0.8 + nz(b * 12, 73) * 0.4));
const surge = (b) => nz(b * 3.1, 7) * 0.6 + nz(b * 11.3, 8) * 0.4;

export const swing = (b, P = PHYS) => P.surge * Math.tanh((0.6 * surge(b) + 0.5 * nz(b * 8, 65) + 0.4 * agit(b)) * 1.5);

export function arrival(core, t, P = PHYS) {
  const I = core.info,
    b = t - core.T,
    ag = agit(b);
  const d0 = P.d0c * Math.max(0.3, 1 + 0.6 * ag);
  const q = 1 + swing(b, P);
  const ratio = Math.min(1, d0 * Math.exp(I.lg * q ** -0.75));
  const R = I.Rend * Math.sqrt(q),
    air = airRatio(ratio),
    beta = air / (1 + air);
  return { e: ratio * R, R, ratio, air, void: Math.min(0.65, 0.86 * beta), speed: I.vEnd, Q: I.Q * q };
}

const f = (v) => Number(v).toFixed(5);
export const WGSL = /* wgsl */ `
fn phGam(a: f32, b: f32, c: f32) -> f32 { return -log(max(a, 2e-3) * max(b, 2e-3) * max(c, 2e-3)) / 3.0; }
fn phSwing(b: f32) -> f32 { return ${f(PHYS.surge)} * tanh((0.6 * surge(b) + 0.5 * nz(b * 8.0, 65.0) + 0.4 * agit(b)) * 1.5); }

fn phTurn(b: f32, sd: f32) -> f32 {
  let g = floor(h1(sd, 91.0) * 3.0);
  let x = vec3f(nz(b * 2.7, 92.0), nz(b * 2.7, 93.0), nz(b * 2.7, 94.0));
  let mine = select(select(x.x, x.y, g > 0.5), x.z, g > 1.5);
  return 0.22 * (mine - (x.x + x.y + x.z) / 3.0);
}

fn phGrow(S: ST, t: f32) -> f32 {
  let t0 = S.h.y; if (t <= t0) { return 0.0; }
  let k = 0.343 * sqrt(${KAP.toExponential(4)}) * pow(3.14159 / S.h.x, 0.75);
  let vh = length(S.v.xz);
  var s = 0.0; let dt = (t - t0) / 6.0;
  for (var i = 0; i < 6; i++) {
    let vy = S.v.y - 9.81 * (t0 + (f32(i) + 0.5) * dt); s += pow(vh * vh + vy * vy, 0.375);
  }
  return k * s * dt;
}

fn phNeck(x: f32, s: f32, A: f32) -> f32 {
  let Al = A * (1.0 + 0.5 * nz(x * 0.45, s + 5.0));
  let i = floor(x); let q = x - i;
  let wave = 1.0 - min(Al, 0.9) * 0.55 * cos(6.2832 * q);
  if (Al < 0.55) { return wave; }
  let br = smoothstep(0.55, 1.4, Al);
  let sz = clamp(phGam(h1(i, s), h1(i, s + 1.0), h1(i, s + 2.0)), 0.55, 1.5);
  let c = 0.5 + (h1(i, s + 3.0) - 0.5) * 0.3 * br;
  let room = select(c, 1.0 - c, q > c);
  let len = min(mix(0.5, 0.22 + 0.16 * sz, br), room);
  let d = (q - c) / len;
  let drop = pow(max(1.0 - d * d, 0.0), 0.7) * mix(1.0, 1.15 * sz, br);
  let bridge = 0.35 * (1.0 - smoothstep(0.8, 1.6, Al));
  return mix(wave, max(drop, bridge), br);
}
`;
