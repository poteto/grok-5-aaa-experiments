const STAND =
  'tree wood deadwood woodland forest bough branch limb twig trunk log stump snag root bark canopy foliage crown rock boulder stone shrub bush brush scrub bramble undergrowth underbrush fir pine spruce birch willow sapling conifer perch prop dress dressing scenery'.split(
    ' ',
  );

const REST = 'load pillow cap frost rime hoarfrost'.split(' ');

const BESIDE =
  'snow snowy snowed snowbound icy ice hoar frosted frosty capped loaded laden covered white heavy thick deep soft fresh settled resting lying perched static still hero near far mid main extra new old big small low high top upper lower back front on of the and with set layer cover covering mesh geo geometry model shape mass pile'.split(
    ' ',
  );

const LOOSE = /clump|chunk|clod|fall|drop|throw|shed|kick|coat|bod(?:y|ies)|paw/;

const KNOWN = new Set([...STAND, ...REST, ...BESIDE]);
const one = (w) =>
  KNOWN.has(w)
    ? w
    : w.endsWith('es') && KNOWN.has(w.slice(0, -2))
      ? w.slice(0, -2)
      : w.endsWith('s') && KNOWN.has(w.slice(0, -1))
        ? w.slice(0, -1)
        : null;

const parts = (name) =>
  String(name || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);

function split(s) {
  const w = one(s);
  if (w) return [w];
  if (s.length > 48) return null;
  const best = [[]];
  for (let i = 2; i <= s.length; i++)
    for (let j = 0; j <= i - 2; j++) {
      if (!best[j]) continue;
      const x = one(s.slice(j, i));
      if (x && (!best[i] || best[j].length + 1 < best[i].length)) best[i] = [...best[j], x];
    }
  return best[s.length] || null;
}

export const isLoose = (m) =>
  !m.staticShadow &&
  (LOOSE.test(String(m.name || '').toLowerCase()) || LOOSE.test(String(m.filmSlot || '').toLowerCase()));

export function isScenery(name, loose = false) {
  const P = parts(name);
  if (!P.length) return false;
  const all = [];
  for (const p of P) {
    if (p.length === 1 && P.length > 1) continue;
    if (loose && LOOSE.test(p)) {
      all.push('load');
      continue;
    }
    const w = split(p);
    if (!w) return false;
    all.push(...w);
  }
  return all.some((w) => STAND.includes(w) || REST.includes(w));
}
