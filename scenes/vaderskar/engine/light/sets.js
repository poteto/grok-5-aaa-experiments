const TURF =
  /grass|blade|meadow|flower|weed|reed|straw|herb|clover|fern|lawn|turf|sward|tuft|dandelion|litter|decal|moss|lichen|clad|sedum|thrift|chive|umbel|petal|bloom|seed|tussock|stem|stalk|plant/i;
const SHRUB = /shrub|bush|juniper|scrub|hedge|thicket|sapling|bramble|heather|rose/i;
const TREE =
  /tree|pine|spruce|birch|alder|rowan|oak|crown|branch|bough|trunk|bark|foliage|canopy|needle|twig|sprig|leaf|leaves/i;
const ROCK = /rock|stone|boulder|pebble|cobble|outcrop|erratic|stump|driftwood|log|block|chunk|ledge|wall/i;
const FLAT = /ground|terrain|soil|path|slab|patch|surface|sand|gravel|dirt|earth|track|sheet|drape|mud|gravel/i;

export const isSet = (owner) => /^set-/.test(String(owner || ''));

export function setKind(owner, label = '', casts = true) {
  if (!isSet(owner)) return null;
  const who = String(owner).slice(4),
    l = String(label || '');
  if (who === 'build') return TURF.test(l) && !ROCK.test(l) ? 'turf' : 'solid';
  if (who === 'trees')
    return SHRUB.test(l)
      ? 'shrub'
      : TURF.test(l) && !TREE.test(l) && !/needle|twig/i.test(l) && /litter|grass|moss/i.test(l)
        ? 'turf'
        : 'tree';
  if (who === 'shrubs') return /grass|flower|litter|moss/i.test(l) && !SHRUB.test(l) ? 'turf' : 'shrub';
  if (who === 'grass' || who === 'herbs') return SHRUB.test(l) ? 'shrub' : 'turf';
  if (who === 'rock' || who === 'ground') {
    if (SHRUB.test(l)) return 'shrub';
    if (TURF.test(l)) return 'turf';
    if (/boulder|erratic|stump|driftwood|log|block|chunk|pebble|cobble|wall|stone/i.test(l)) return 'solid';
    if (FLAT.test(l) || !casts) return 'ground';
    return who === 'rock' ? 'ground' : 'solid';
  }
  if (SHRUB.test(l)) return 'shrub';
  if (TREE.test(l)) return 'tree';
  if (TURF.test(l)) return 'turf';
  if (FLAT.test(l)) return 'ground';
  return 'solid';
}
