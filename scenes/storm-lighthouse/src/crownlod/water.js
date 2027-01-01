export const WATER_REGIONS = [
  { box: [-56, -49.5, 45, -22.5], what: 'opening-side face: crag and cove strikes' },
  { box: [-10.5, -54.5, 6.5, -48], what: 'main runoff fall' },
  { box: [-40, -30, 11, 24], what: 'low head and core: washed top and walls' },
  { box: [-40, 1, 47.5, 24], what: 'far-side shore: pier and cove strikes' },
  { box: [8, -5.5, 22.5, 5], what: 'slope below the core' },
  { box: [15, -2.5, 31.5, 5], what: 'splash above the far-side shore' },
  { box: [22, -30, 48, -18.5], what: 'gullies toward the foot of the high cliff' },
];
export const WATER_EDGE = 4;
export const WATER_SHORE = [2.0, 5.0];

export const WATER_WGSL = /* wgsl */ `
fn lodWetD(p: vec2f, lo: vec2f, hi: vec2f) -> f32 {
  let q = max(lo - p, p - hi);
  return length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0);
}
fn lodWater(P: vec3f) -> f32 {
  let p = P.xz;
  var d = 1e4;
  d = min(d, lodWetD(p, vec2f(-56.0, -49.5), vec2f(45.0, -22.5)));
  d = min(d, lodWetD(p, vec2f(-10.5, -54.5), vec2f(6.5, -48.0)));
  d = min(d, lodWetD(p, vec2f(-40.0, -30.0), vec2f(11.0, 24.0)));
  d = min(d, lodWetD(p, vec2f(-40.0, 1.0), vec2f(47.5, 24.0)));
  d = min(d, lodWetD(p, vec2f(8.0, -5.5), vec2f(22.5, 5.0)));
  d = min(d, lodWetD(p, vec2f(15.0, -2.5), vec2f(31.5, 5.0)));
  d = min(d, lodWetD(p, vec2f(22.0, -30.0), vec2f(48.0, -18.5)));
  let w = 1.0 - smoothstep(0.0, 4.0, d);
  return max(w, 1.0 - smoothstep(2.0, 5.0, P.y));
}
`;

const lodWetS = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function lodWater(x, y, z) {
  let d = 1e4;
  for (let i = 0; i < WATER_REGIONS.length; i++) {
    const b = WATER_REGIONS[i].box,
      u = Math.max(b[0] - x, x - b[2]),
      v = Math.max(b[1] - z, z - b[3]);
    d = Math.min(d, Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0));
  }
  const w = 1 - lodWetS(0, WATER_EDGE, d);
  return Math.max(w, 1 - lodWetS(WATER_SHORE[0], WATER_SHORE[1], y));
}
export const at = lodWater;
export default { name: 'water', wgsl: WATER_WGSL, at: lodWater, lodWater };
