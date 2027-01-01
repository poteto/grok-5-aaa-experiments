export const SUN = { azimuth: 278, elevation: 16 };

export const SHOTS = [
  {
    name: 'water',
    added: true,
    kind: 'establish',
    dur: 5,
    subject: 'lighthouse',
    up: 3.6,
    az: 312,
    d: 55,
    y: 1.6,
    fov: 21,
    u: 0.64,
    v: 0.44,
    move: [4, 1.5, 0.1],
    slide: -0.02,
  },
  {
    name: 'shore',
    dur: 4.5,
    subject: 'boathouse-red',
    up: 1.6,
    az: 174,
    d: 24,
    h: 2.0,
    fov: 31,
    u: 0.63,
    v: 0.4,
    move: [1.3, 0.5, 0.05],
    slide: -0.015,
  },
  {
    name: 'harbour',
    added: true,
    dur: 4.5,
    subject: 'boathouse-h1',
    up: 1.8,
    az: 211,
    d: 26,
    y: 2.1,
    fov: 30,
    u: 0.5,
    v: 0.46,
    move: [1.4, 0.6, 0],
    slide: -0.015,
  },
  {
    name: 'meadow',
    dur: 4.5,
    subject: 'cottage-east',
    up: 1.8,
    az: 184,
    d: 36,
    h: 1.5,
    fov: 26,
    u: 0.62,
    v: 0.4,
    move: [-1.4, 0.6, 0],
    slide: 0.015,
  },
  {
    name: 'chapel',
    dur: 5,
    subject: 'chapel',
    up: 2.2,
    az: 337,
    d: 29,
    h: 1.7,
    fov: 27,
    u: 0.62,
    v: 0.48,
    move: [1.1, 0.6, 0.05],
    slide: -0.012,
  },
  {
    name: 'island',
    added: true,
    kind: 'establish',
    dur: 5.5,
    at: [40, 0, -42],
    az: 326,
    d: 250,
    y: 54,
    fov: 30,
    u: 0.5,
    v: 0.58,
    move: [14, -30, 9],
    slide: 0,
    ease: 0.3,
    easeMode: 'out',
  },
];

export const INTERIOR_SLOT = { name: 'interior', after: 'chapel', before: 'island', dur: 5 };

const RAD = Math.PI / 180;
export function solve(L, s) {
  let S = s.at;
  if (!S) {
    const b = L.buildings.find((q) => q.id === s.subject);
    S = [b.x, (b.y ?? L.height(b.x, b.z)) + s.up, b.z];
  }
  const x = S[0] + Math.sin(s.az * RAD) * s.d,
    z = S[2] - Math.cos(s.az * RAD) * s.d;
  const y = s.y ?? Math.max(0, L.height(x, z)) + s.h;
  return { S, P: [x, y, z] };
}

export default function shots(k) {
  return SHOTS.map((s) => {
    const { S, P } = solve(k.L, s);
    let fx = S[0] - P[0],
      fz = S[2] - P[2];
    const l = Math.hypot(fx, fz);
    fx /= l;
    fz /= l;
    const [r, f, up] = s.move;
    const at = (t) => [P[0] - fz * r * t + fx * f * t, P[1] + up * t, P[2] + fx * r * t + fz * f * t];
    const o = {
      name: s.name,
      dur: s.dur,
      ease: s.ease ?? 0.1,
      clear: false,
      minHeight: 0.6,
      from: k.frame(at(-0.5), S, s.fov, s.u - s.slide / 2, s.v),
      to: k.frame(at(0.5), S, s.fov, s.u + s.slide / 2, s.v),
    };
    if (s.kind) o.kind = s.kind;
    if (s.easeMode) o.easeMode = s.easeMode;
    return o;
  });
}
