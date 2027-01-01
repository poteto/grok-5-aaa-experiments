import { survey } from '../../../../anim/survey.js';

export function finalWind(parts) {
  const out = parts.map((p) => ({ ...p, geometry: { ...p.geometry, wind: p.geometry.wind.slice() } }));
  survey(out);
  return out;
}
