export function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36) + '.' + s.length.toString(36);
}
export function modelHash(m, getInclude) {
  const ext = (m.externalIncludes || []).map((n) => getInclude(n) || '');
  return hash(
    [
      m.surface,
      m.lighting,
      m.vertex,
      m.vertexNeedsParams,
      ...Object.entries(m.includes || {}).flat(),
      ...ext,
      ...Object.entries(m.defines || {}).flat(),
      ...Object.entries(m.extraParams || {}).map(([k, p]) => k + p.type + p.count),
      ...Object.keys(m.textures || {}),
    ].join('\u0001'),
  );
}
export async function decode(b64) {
  if (!b64) return null;
  const p =
    typeof b64 === 'object'
      ? b64
      : await new Response(
          new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))])
            .stream()
            .pipeThrough(new DecompressionStream('gzip')),
        ).json();
  if (p.v !== 1) throw new Error('unknown program pack version ' + p.v);
  return p;
}
export function unpack(p, texts) {
  const ok = p.dicts.map(([, h], i) => typeof texts[i] === 'string' && hash(texts[i]) === h);
  const lines = p.dicts.map((_, i) => (ok[i] ? texts[i].split('\n') : null));
  const lit = p.lit.split('\n');
  const shaders = p.shaders.map((r) => {
    const out = [];
    for (let i = 0; i < r.length; i += 3) {
      const L = r[i] < 0 ? lit : lines[r[i]];
      if (!L) return null;
      for (let k = r[i + 1]; k < r[i + 1] + r[i + 2]; k++) out.push(L[k]);
    }
    return out.join('\n');
  });
  const list = [];
  p.progs.forEach(([v, f, g, model, mh, name, hard, rw], i) => {
    if (shaders[v] == null || shaders[f] == null) return;
    list.push({
      i,
      vs: shaders[v],
      fs: shaders[f],
      model,
      mh,
      name,
      rw,
      trusted: (g || []).every((x) => ok[x]),
      noGate: !(hard || []).every((x) => ok[x]),
    });
  });
  return { list, stale: p.progs.length - list.length, changed: p.dicts.filter((_, i) => !ok[i]).map(([n]) => n) };
}
