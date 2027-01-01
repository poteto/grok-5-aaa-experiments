import * as plan from '../../plan/light.js';

const SCALE = { lai: [3.2, 0.55], wingLai: [3.8, 0.4] };
const TOWARD = { ambient: [0.7, 0.3], collar: [1, 0], close: [1.25, 1.0], fleck: [1, 0], wall: [1, 0.6] };

const WINDOWS = [
  { at: [-0.6, 0.8, -5.0], w: 2.4, h: 3.2, edge: 0.3, from: 1.5 },
  { at: [0.0, 0.8, 2.8], w: 3.6, h: 3.2, edge: 0.3, from: 1.5 },
  { at: [-3.0, 0.8, -22.5], w: 3.8, h: 2.2, edge: 0.3, from: 1.2 },
];

export function shapeLayout(layout) {
  const k = plan.SHAPE ?? 1;
  if (!(k < 1) || !Array.isArray(layout) || layout.some((e) => e?.type === 'canopy' && e.shape != null)) return layout;
  const u = 1 - Math.max(0, k),
    mix = (a, b) => a + (b - a) * u;
  const out = layout.map((e) => {
    if (e?.type !== 'canopy') return e;
    const o = { ...e };
    for (const f in SCALE) {
      const v = e[f] ?? SCALE[f][0];
      o[f] = mix(v, v * SCALE[f][1]);
    }
    for (const f in TOWARD) o[f] = mix(e[f] ?? TOWARD[f][0], TOWARD[f][1]);
    return o;
  });
  out.push({ type: 'openings', list: WINDOWS.map((o) => ({ ...o, w: o.w * u, h: o.h * u })) });
  return out;
}
