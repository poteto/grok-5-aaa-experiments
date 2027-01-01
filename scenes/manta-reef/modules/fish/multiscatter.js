const N = 16;

function radicalInverse(i) {
  let r = 0,
    f = 0.5;
  while (i) {
    if (i & 1) r += f;
    i >>= 1;
    f *= 0.5;
  }
  return r;
}

function ggxAlbedo(mu, a, n) {
  const vx = Math.sqrt(Math.max(1 - mu * mu, 0)),
    vz = mu,
    a2 = a * a;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const u1 = (i + 0.5) / n,
      u2 = radicalInverse(i);
    const phi = 2 * Math.PI * u1;
    const ct = Math.sqrt((1 - u2) / (1 + (a2 - 1) * u2));
    const st = Math.sqrt(1 - ct * ct);
    const vh = vx * st * Math.cos(phi) + vz * ct;
    if (vh <= 0) continue;
    const lz = 2 * vh * ct - vz;
    if (lz <= 0) continue;
    const V = 0.5 / (lz * Math.sqrt(vz * vz * (1 - a2) + a2) + vz * Math.sqrt(lz * lz * (1 - a2) + a2));
    sum += (4 * V * lz * vh) / ct;
  }
  return Math.min(sum / n, 1);
}

let table = null;
export function albedoTable() {
  if (table) return table;
  table = new Float32Array(N * N);
  for (let j = 0; j < N; j++) {
    const rough = (j + 0.5) / N,
      a = Math.max(rough * rough, 0.002);
    for (let i = 0; i < N; i++) table[j * N + i] = ggxAlbedo((i + 0.5) / N, a, 1024);
  }
  return table;
}

export function multiscatterWGSL() {
  const t = Array.from(albedoTable(), (v) => v.toFixed(4)).join(',');
  return `
const MS_N: i32 = ${N};
const MS_E = array<f32, ${N * N}>(${t});
fn ggxDirAlbedo(nv: f32, rough: f32) -> f32 {
  let x = clamp(nv * f32(MS_N) - 0.5, 0.0, f32(MS_N - 1));
  let y = clamp(rough * f32(MS_N) - 0.5, 0.0, f32(MS_N - 1));
  let x0 = i32(floor(x)); let y0 = i32(floor(y));
  let x1 = min(x0 + 1, MS_N - 1); let y1 = min(y0 + 1, MS_N - 1);
  let fx = x - f32(x0); let fy = y - f32(y0);
  let a = mix(MS_E[y0 * MS_N + x0], MS_E[y0 * MS_N + x1], fx);
  let b = mix(MS_E[y1 * MS_N + x0], MS_E[y1 * MS_N + x1], fx);
  return mix(a, b, fy);
}
`;
}
