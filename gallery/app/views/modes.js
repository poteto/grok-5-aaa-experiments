export const MODES = {
  wireframe: ['Wireframe', 'Every triangle edge the engine draws'],
  clay: ['Clay', 'Shape alone, in plain gray material'],
  lighting: ['Lighting only', 'The light falling on surfaces, without their color'],
  albedo: ['Surface color', 'The color of each surface before any light'],
  bounce: ['Bounced light', 'Only light that has bounced off other surfaces'],
  normals: ['Normals', 'Which way each surface faces'],
  depth: ['Depth', 'Distance from the camera'],
  lod: ['Level of detail', 'How finely each part of the scene is drawn'],
  clusters: ['Mesh clusters', 'The small groups of triangles the engine picks from'],
  parts: ['Objects', 'A separate color for each piece the engine draws'],
  overdraw: ['Overdraw', 'How many layers are drawn over each pixel'],
  colliders: ['Collision shapes', 'The simple shapes that keep things apart'],
  motion: ['Motion', 'How far each pixel moved since the last frame'],
};
export const ORDER = Object.keys(MODES);
ORDER.splice(ORDER.indexOf('lod') + 1, 0, 'density');

export const HEAT = ['#101a4a', '#1f6fd0', '#2fbf8f', '#f2d13a', '#f0642a', '#fff1e0'];
export const RAMP = ['#e8452c', '#f59a23', '#e8d53a', '#5cc46a', '#2f9fd8', '#5b5bd6'];
export const LEGENDS = {
  lod: { stops: RAMP, from: 'Finest', to: 'Coarsest' },
  depth: { stops: ['#f4f4f4', '#8a8a8a', '#1c1c1c'], from: 'Near', to: 'Far' },
  overdraw: { stops: HEAT, from: '1 layer', to: '32+' },
};

export function describe(m, ctx) {
  const d = MODES[m.id] || [m.id, ''];
  const o = { id: m.id, label: m.label || d[0], about: m.about || d[1] };
  const l = m.legend === undefined ? LEGENDS[m.id] : m.legend;
  if (l) o.legend = l;
  if (m.needsFree) o.needsFree = true;
  let w = m.wait;
  try {
    if (typeof w === 'function') w = w(ctx);
  } catch {
    w = '';
  }
  if (w) o.wait = /[a-z]$/i.test(w) ? w + '\u2026' : w;
  return o;
}
export function sorted(list) {
  const k = (m) => {
    const i = ORDER.indexOf(m.id);
    return i < 0 ? 50 : i;
  };
  return list.slice().sort((a, b) => k(a) - k(b));
}
