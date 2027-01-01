export const SITE = {
  shot: 'pier',
  span: [10.2, 14],
  simOffset: -9.3,
  dir: [0.862, 0.507],
  strike: { id: 'mole', at: [-28, 40], t: 2.0, r: 24 },
  spine: [
    [-4, 16],
    [-31.6, 52.8],
  ],
  half: 4.8,
  headR: 5.4,
  deck: 6.5,
  sea: [-0.8, -0.6],
  quay: [
    [-7, 12],
    [3, 8],
    [14, 11],
    [16, 21],
    [-1, 21],
  ],
};

const seg = (x, z, a, b) => {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    u = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a[0] - u * dx, z - a[1] - u * dz);
};

export function builtDist(x, z) {
  const [a, b] = SITE.spine,
    Q = SITE.quay;
  let d = Math.min(seg(x, z, a, b) - SITE.half, Math.hypot(x - b[0], z - b[1]) - SITE.headR),
    e = 1e9,
    inside = false;
  for (let i = 0, j = Q.length - 1; i < Q.length; j = i++) {
    e = Math.min(e, seg(x, z, Q[i], Q[j]));
    if (Q[i][1] > z !== Q[j][1] > z && x < ((Q[j][0] - Q[i][0]) * (z - Q[i][1])) / (Q[j][1] - Q[i][1]) + Q[i][0])
      inside = !inside;
  }
  return Math.min(d, inside ? -e : e);
}

export const SITE_WGSL = /* wgsl */ `
fn seamSeg(p: vec2f, a: vec2f, b: vec2f) -> f32 { let d = b - a; return length(p - a - d * clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0)); }
fn seamBuilt(p: vec2f) -> f32 {
  let a = vec2f(${SITE.spine[0].map((v) => v.toFixed(1))}); let b = vec2f(${SITE.spine[1].map((v) => v.toFixed(1))});
  let q = (p - vec2f(4.5, 14.5)); let e = abs(q) - vec2f(11.5, 6.5);
  let quay = length(max(e, vec2f(0.0))) + min(max(e.x, e.y), 0.0);
  return min(min(seamSeg(p, a, b) - ${SITE.half.toFixed(1)}, length(p - b) - ${SITE.headR.toFixed(1)}), quay);
}
`;
