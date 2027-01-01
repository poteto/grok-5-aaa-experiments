// Serves data files the interior has in common with the exterior from the exterior's copy.
// Imported first by every interior module that fetches, by scene.js and by known workers, so it works in a page,
// an iframe or any worker, however that worker was started.
// MAP: interior path -> [exterior path, coded]
const MAP = {
  'materials/kit/assets/fields.bin': ['materials/kit/assets/fields.bin', 0],
  'sky/assets/deck.bin': ['sky/assets/deck.bin', 0],
  'sky/assets/rings.bin': ['sky/assets/rings.bin', 0],
  'sky/assets/weather-events.bin': ['sky/assets/weather-events.bin', 0],
  'works/stage/far/assets/weather.bin': ['outside/look/assets/weather.bin', 1],
};
const inside = new URL('../', import.meta.url).href,
  root = new URL('../../', import.meta.url).href;
const table = new Map(Object.entries(MAP).map(([k, [v, z]]) => [inside + k, [root + v, z]]));
const G = globalThis;

if (!G.__joinShareFiles && typeof G.fetch === 'function') {
  const raw = G.fetch.bind(G),
    st = (G.__joinShareFiles = { served: 0 });
  let codec = null;
  const decoded = async (to) => {
    const r = await raw(to);
    if (!r.ok) return r;
    const { unz, isZ } = await (codec ||= import('./codec.js'));
    const b = new Uint8Array(await r.arrayBuffer()),
      d = isZ(b) ? await unz(b) : b;
    return new Response(d, {
      status: 200,
      headers: { 'content-type': 'application/octet-stream', 'content-length': String(d.byteLength) },
    });
  };
  G.fetch = function (u, o) {
    let hit = null;
    try {
      const s = typeof u === 'string' ? u : (u?.href ?? u?.url);
      if (s && /\.(bin|dat)/.test(s)) hit = table.get(new URL(s, G.location?.href || inside).href.split(/[?#]/)[0]);
    } catch {}
    if (!hit) return arguments.length > 1 ? raw(u, o) : raw(u);
    st.served++;
    return hit[1] ? decoded(hit[0]) : o ? raw(hit[0], o) : raw(hit[0]);
  };
}
