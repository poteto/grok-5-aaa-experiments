import { TAU, clamp, ss } from './ironA-cast.js';

const NA = 120,
  DY = 0.04;

export function exposure(m, o) {
  const d = m.d,
    N = m.n,
    NY = Math.ceil((o.top - o.g) / DY) + 1,
    M = NA * NY;
  const R = new Float32Array(M),
    U = new Float32Array(M),
    cell = new Int32Array(N),
    rad = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const q = i * 20,
      x = d[q],
      y = d[q + 1],
      z = d[q + 2],
      r = Math.hypot(x, z);
    const a = Math.floor((Math.atan2(z, x) / TAU + 1) * NA) % NA,
      j = clamp(Math.floor((y - o.g) / DY), 0, NY - 1),
      c = j * NA + a;
    cell[i] = c;
    rad[i] = r;
    if (r > R[c]) R[c] = r;
    U[c] = Math.max(U[c], d[q + 4]);
  }
  for (let a = 0; a < NA; a++) {
    let last = -1;
    for (let j = 0; j < NY; j++)
      if (R[j * NA + a] > 0) {
        if (last >= 0)
          for (let k = last + 1; k < j; k++)
            R[k * NA + a] = R[last * NA + a] + ((R[j * NA + a] - R[last * NA + a]) * (k - last)) / (j - last);
        last = j;
      }
  }
  for (let j = 0; j < NY; j++) {
    let s = 0,
      n = 0;
    for (let a = 0; a < NA; a++)
      if (R[j * NA + a] > 0) {
        s += R[j * NA + a];
        n++;
      }
    if (n) for (let a = 0; a < NA; a++) if (!R[j * NA + a]) R[j * NA + a] = s / n;
  }
  const at = (a, j) => clamp(j, 0, NY - 1) * NA + ((a + NA) % NA);
  const C = new Float32Array(M),
    E = new Float32Array(M),
    side = new Float32Array(NA);
  for (let a = 0; a < NA; a++)
    side[a] = (1 + 0.7 * o.reach * Math.cos(((a + 0.5) / NA) * TAU - o.face)) * (0.6 + 0.6 * o.reach);
  const JC = Math.min(NY, Math.ceil(1.9 / DY));
  for (let j = 0; j < JC; j++) {
    const h = (j + 0.5) * DY,
      rate = Math.exp(-((h - 0.25) ** 2) / 0.04) + 0.8 * Math.exp(-((h - 1.15) ** 2) / 0.12);
    for (let a = 0; a < NA; a++) C[j * NA + a] = rate * side[a];
  }
  for (let i = 0; i < 6; i++) {
    const ha = o.face + o.rng.gauss() * (2.2 - 1.4 * o.reach),
      hh = i < 3 ? o.rng.range(0.08, 0.45) : o.rng.range(0.85, 1.5),
      hr = o.rng.range(0.06, 0.14);
    for (let j = Math.max(0, Math.floor((hh - 2 * hr) / DY)); j < Math.min(JC, (hh + 2 * hr) / DY); j++)
      for (let a = 0; a < NA; a++) {
        const c = j * NA + a;
        let da = (((a + 0.5) / NA) * TAU - ha) % TAU;
        if (da > Math.PI) da -= TAU;
        else if (da < -Math.PI) da += TAU;
        da *= R[c];
        const dh = (j + 0.5) * DY - hh;
        C[c] += 1.5 * Math.exp(-(da * da + dh * dh) / (hr * hr));
      }
  }
  for (let j = 0; j < Math.min(NY, JC + 3); j++) {
    const rs = j * DY < 0.6 ? 0.06 : 0.04,
      arc = (TAU * Math.max(R[j * NA], 0.05)) / NA,
      ka = Math.min(12, Math.floor(rs / arc));
    for (let a = 0; a < NA; a++) {
      let env = R[j * NA + a];
      for (let u = 1; u <= ka; u++) {
        const sag = rs - Math.sqrt(rs * rs - u * u * arc * arc),
          l = R[j * NA + ((a + NA - u) % NA)] - sag,
          r = R[j * NA + ((a + u) % NA)] - sag;
        if (l > env) env = l;
        if (r > env) env = r;
      }
      E[j * NA + a] = env;
    }
  }
  for (let j = 0; j < JC; j++) {
    const rs = j * DY < 0.6 ? 0.06 : 0.04,
      kj = Math.floor(rs / DY);
    for (let a = 0; a < NA; a++) {
      const c = j * NA + a;
      let env = E[c];
      for (let v = 1; v <= kj; v++) {
        const sag = rs - Math.sqrt(rs * rs - v * v * DY * DY);
        env = Math.max(env, E[at(a, j - v)] - sag, E[Math.min(at(a, j + v), M - NA + a)] - sag);
      }
      C[c] *= Math.exp(-Math.max(0, env - R[c] - 0.004) / 0.012);
    }
  }
  const F = new Float32Array(NA),
    G = new Float32Array(NA),
    Wt = new Float32Array(M);
  const feed = Float32Array.from({ length: NA }, () => 0.3 + 1.4 * o.rng() ** 2);
  for (let j = NY - 1; j >= 0; j--) {
    for (let a = 0; a < NA; a++) {
      const c = j * NA + a,
        ledge = Math.max(0, R[c] - R[at(a, j + 1)]);
      F[a] += o.supply * (0.004 + 0.02 * U[c] + ledge * 2) * feed[a] + (j === NY - 1 ? o.supply * feed[a] : 0);
      const hold = clamp(ledge / 0.03 + 0.3 * U[c]);
      Wt[c] = F[a] * (1 + 3 * hold);
    }
    for (let a = 0; a < NA; a++) {
      const r0 = R[at(a, j - 1)],
        rl = R[at(a - 1, j - 1)],
        rr = R[at(a + 1, j - 1)];
      const l = clamp((r0 - rl) * 80, 0, 0.45),
        r = clamp((r0 - rr) * 80, 0, 0.45),
        f = F[a] * 0.98;
      G[(a + NA - 1) % NA] += f * l;
      G[(a + 1) % NA] += f * r;
      G[a] += f * (1 - l - r);
    }
    F.set(G);
    G.fill(0);
  }
  let mean = 0;
  for (let c = 0; c < M; c++) mean += Wt[c];
  mean = mean / M || 1;
  const touch = new Float32Array(N),
    wet = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const c = cell[i],
      q = i * 20,
      h = d[q + 1] - o.g,
      cav = d[q + 15];
    const sink = Math.max(Math.max(0, R[c] - rad[i] - 0.004), 0.025 * cav);
    touch[i] = C[c] > 0 ? C[c] * Math.exp(-sink / 0.01) : 0;
    wet[i] = Math.min(3, Wt[c] / mean) * (0.45 + 0.6 * cav) + 0.8 * o.supply * (1 - ss(0, 0.4, h));
  }
  return { touch, wet };
}
