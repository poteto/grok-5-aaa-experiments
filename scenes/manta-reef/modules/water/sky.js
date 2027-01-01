export const SKY = { zenith: [0.03, 0.06, 0.15], horizon: [0.105, 0.125, 0.15], mie: 0.02, mieG: 0.8, cloudCover: 0.0 };

export function skyRadianceJS(d, sun, S = SKY) {
  const y = Math.max(d[1], 0.0);
  const t = Math.pow(1 - y, 4.0);
  const mu = d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2];
  const g = S.mieG;
  const hg = (1 - g * g) / Math.pow(1 + g * g - 2 * g * mu, 1.5) / (4 * Math.PI);
  const ray = 0.75 * (1 + mu * mu);
  return [0, 1, 2].map((i) => {
    const base = S.zenith[i] + (S.horizon[i] - S.zenith[i]) * t;
    return base * (0.85 + 0.15 * ray) + S.mie * hg * [1.0, 0.95, 0.88][i] * (1 + 2 * t);
  });
}

export function skyIrradiance(sun, S = SKY) {
  let E = [0, 0, 0];
  const nt = 64,
    np = 128;
  for (let i = 0; i < nt; i++) {
    const th = (((i + 0.5) / nt) * Math.PI) / 2;
    for (let j = 0; j < np; j++) {
      const ph = ((j + 0.5) / np) * Math.PI * 2;
      const d = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
      const L = skyRadianceJS(d, sun, S);
      const w = Math.cos(th) * Math.sin(th) * (Math.PI / 2 / nt) * ((2 * Math.PI) / np);
      for (let k = 0; k < 3; k++) E[k] += L[k] * w;
    }
  }
  return E;
}

export const SKY_WGSL = `
fn skyRadianceBase(d: vec3f, sun: vec3f) -> vec3f {
  let y = max(d.y, 0.0);
  let t = pow(1.0 - y, 4.0);
  let mu = dot(d, sun);
  let g = ${SKY.mieG.toFixed(3)};
  let hg = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5) / (4.0 * PI);
  let ray = 0.75 * (1.0 + mu * mu);
  let zen = vec3f(${SKY.zenith.join(', ')});
  let hor = vec3f(${SKY.horizon.join(', ')});
  let base = mix(zen, hor, t);
  return base * (0.85 + 0.15 * ray) + ${SKY.mie.toFixed(4)} * hg * vec3f(1.0, 0.95, 0.88) * (1.0 + 2.0 * t);
}

//
//
fn skyClouds(d: vec3f, sun: vec3f) -> vec2f {
  if (d.y < 0.03) { return vec2f(0.0); }
  let uv = d.xz / (d.y + 0.15) * 2.2 + vec2f(3.1, 7.7);
  let f = 0.65 * vnoise2(uv) + 0.35 * vnoise2(uv * 2.03 + vec2f(1.7, 9.2));
  let cov = smoothstep(0.35, 0.95, f) * smoothstep(0.03, 0.35, d.y) * (1.0 - smoothstep(0.9, 0.99, dot(d, sun)));
  //
  let lit = 0.75 + 0.25 * max(dot(d, sun), 0.0);
  return vec2f(cov, lit);
}
`;
