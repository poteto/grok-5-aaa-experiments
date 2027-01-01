//
//
//
//
//
const obj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const STOCK = ['heading', 'rotation', 'level', 'trim', 'aureole', 'glowCore', 'lowSun', 'taper', 'keep', 'clearRings'];

export function skyFor(sky, given) {
  if (given !== undefined) return { stock: obj(sky) ? sky : undefined, kit: given };
  if (sky === undefined || sky === true) return { stock: undefined, kit: undefined };
  if (sky === false || sky === 'off' || sky === 'black') return { stock: false, kit: false };
  if (sky === 'stock') return { stock: undefined, kit: false };
  if (sky === 'level') return { stock: 'level', kit: false };
  if (typeof sky === 'string') return { stock: undefined, kit: sky };
  if (typeof sky === 'number') return { stock: sky, kit: { exposure: sky } };
  if (!obj(sky)) return { stock: sky, kit: undefined };
  if (sky.stage !== undefined) return { stock: sky, kit: sky.stage };
  if (sky.stock || STOCK.some((k) => k in sky) || sky.horizon === 'level') {
    const { stock, ...s } = sky;
    return { stock: s, kit: false };
  }
  const { horizon, roll, gain, ...kit } = sky;
  if (typeof horizon === 'number') {
    kit.preset ??= kit.rise ? undefined : 'low';
    if (!kit.preset) delete kit.preset;
    kit.planet = { horizon, ...(roll ? { roll } : {}), ...(kit.planet || {}) };
  } else if (roll) kit.planet = { roll, ...(kit.planet || {}) };
  if (gain != null && kit.exposure == null) kit.exposure = gain;
  return { stock: { ...(typeof horizon === 'number' ? { horizon } : {}), ...(gain != null ? { gain } : {}) }, kit };
}
