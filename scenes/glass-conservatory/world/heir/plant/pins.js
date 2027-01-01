const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
const SAME = [
  ['kentia', 'howea', 'forsteriana', 'sentry'],
  ['areca', 'dypsis', 'chrysalidocarpus', 'lutescens', 'butterflypalm', 'golden'],
  ['lady', 'athyrium', 'filixfemina'],
  ['male', 'dryopteris', 'filixmas'],
  ['maid', 'maidenhair', 'adiantum'],
  ['climber', 'climbing', 'climb', 'vine', 'creeper'],
  ['hanging', 'hang', 'trailer', 'trailing', 'trail', 'basket', 'pendant'],
];
const AGE = /young|old|mature|juvenile|small|large|tall/;
const group = (s) => {
  const n = norm(s);
  return SAME.findIndex((g) => g.some((w) => n.includes(w)));
};
const age = (s) => (AGE.exec(norm(s)) || [''])[0].replace('juvenile', 'young').replace('mature', '');
const kin = (k) =>
  /fern/.test(k) && !/tree/.test(k)
    ? 'fern'
    : /palm/.test(k)
      ? 'palm'
      : /maid/.test(k)
        ? 'maidenhair'
        : /climb|vine/.test(k)
          ? 'climber'
          : /hang|trail/.test(k)
            ? 'hanging'
            : k;

export function stand(id, [kind, h], list, to = {}, pinned = {}) {
  const by = (n) => list.find((s) => s.id === n);
  if (to[id] && by(to[id])) return [by(to[id]), 'named'];
  if (by(id)) return [by(id), 'same'];
  const free = list.filter((s) => !pinned[s.id]),
    pool = free.length ? free : list;
  const near = (L) =>
    L.slice().sort((a, b) => Math.abs(Math.log((a.height || h) / h)) - Math.abs(Math.log((b.height || h) / h)))[0];
  const text = (s) => `${s.id} ${s.name || ''} ${s.taxon || ''} ${s.species || ''}`;
  let s = list.find((s) => norm(s.id) === norm(id) || [].concat(s.was || s.alias || s.aliases || []).includes(id));
  if (s) return [s, 'renamed'];
  const g = group(id),
    A = age(id);
  if (g >= 0) {
    const L = pool.filter((s) => group(s.id) === g || group(text(s)) === g);
    const M = list.filter((s) => group(s.id) === g || group(text(s)) === g);
    s = near(L.filter((s) => age(s.id) === A)) || near(M.filter((s) => age(s.id) === A)) || near(L) || near(M);
    if (s) return [s, 'renamed'];
  }
  s = near(pool.filter((s) => kin(s.kind) === kin(kind))) || near(list.filter((s) => kin(s.kind) === kin(kind)));
  if (s) return [s, 'nearest'];
  s = near(list);
  return s ? [s, 'nearest'] : null;
}

export function pin(kit, P) {
  if (!P?.ids || !Array.isArray(kit?.SPECIES)) return kit;
  const list = kit.SPECIES.filter((s) => s && s.id != null),
    out = [],
    map = new Map(),
    moved = {};
  for (const [id, v] of Object.entries(P.ids)) {
    const r = stand(id, v, list, P.to, P.ids);
    if (!r) continue;
    const [s, how] = r;
    map.set(id, s.id);
    if (how !== 'same') moved[id] = s.id;
    out.push(s.id === id && s.kind === v[0] && s.height === v[1] ? s : { ...s, id, kind: v[0], height: v[1] });
  }
  for (const s of list) if (!P.ids[s.id]) out.push(s);
  return { ...kit, SPECIES: out, moved, grow: (id, a) => kit.grow(map.get(id) ?? id, a) };
}
