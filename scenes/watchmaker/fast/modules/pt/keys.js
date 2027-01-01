const ALIAS = {
  '10uq3zg.8yq:1v73qyu.3gzl': 'dcz5fr.6tf:1333azs.2yhx',
  'x4ugyd.8um:irivdf.1qcj': '1qb8364.6pb:18adlqh.1ent',
};
export function alias(t) {
  for (const k in ALIAS) {
    const o = ALIAS[k];
    if (t.dead.has(o)) t.dead.add(k);
    if (t.map[o] && !t.map[k]) t.map[k] = t.map[o];
  }
  return t;
}
