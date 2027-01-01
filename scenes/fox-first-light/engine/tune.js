export function groups(r, world) {
  const g = { render: r.settings, sun: r.sun };
  for (const [k, s] of Object.entries(r.stages)) if (s?.params) g[k] = s.params;
  for (const m of r.modules) if (m.params && typeof m.params === 'object') g[m.name] = m.params;
  for (const [k, v] of Object.entries(world)) if (v && typeof v.params === 'object' && v.params) g[k] = v.params;
  return Object.assign(g, world.tunables || {});
}
export function applyTune(r, world, o) {
  const miss = [];
  if (!o) return miss;
  const g = groups(r, world);
  for (const [path, v] of Object.entries(o)) {
    const f = find(g, path);
    if (f) f[0][f[1]] = v;
    else miss.push(path);
  }
  if (miss.length) console.warn('unknown tuning keys: ' + miss.join(', '));
  return miss;
}
function find(g, path) {
  const ks = path.split('.'),
    last = ks.pop();
  let o = g;
  for (const k of ks) o = o?.[k];
  return o && last in o ? [o, last] : null;
}
