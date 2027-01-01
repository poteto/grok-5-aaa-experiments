export function follow(E, r, cameraAt, table) {
  const t = E.options?.tune || {};
  if (!table || !Object.keys(table).length || (t.dlod_follow != null && +t.dlod_follow === 0) || !r.frameHooks) return;
  const keys = [...new Set(Object.values(table).flatMap((row) => Object.keys(row)))];
  const base = {};
  const put = (k, o, f, s) => {
    if (!o) return;
    if (base[k] === undefined) base[k] = o[f] ?? 1;
    o[f] = base[k] * s;
  };
  const F = (E.dlodFollow = { table, on: true, scale: 0 });
  let row = null,
    w = 0,
    idle = false;
  const apply = () => {
    if (idle && !F.on) return;
    idle = !F.on;
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i],
        s = row && F.on && row[k] ? 1 + (row[k] - 1) * w : 1,
        N = E.j8nLod;
      if (k === 'nave') put(k, N, 'px', s);
      else if (k === 'botanist') put(k, r.b8lod, 'tau', s);
      else if (k === 'fig') put(k, E.j8fig?.K, 'tau', s);
      else if (N?.scale && k.startsWith('nave.')) put(k, N.scale, k.slice(5), s);
    }
  };
  r.frameHooks.unshift((cam, time) => {
    if (!cam) return;
    try {
      const a = cameraAt(time);
      row = table[a.shot ?? 0] || null;
      w = row ? Math.min(1, Math.max(0, ((cam.fovY || a.fovY) / a.fovY - 0.6) / 0.3)) : 0;
      F.scale = w;
      apply();
    } catch (e) {
      row = null;
    }
  });
  if (keys.includes('botanist') && E.b8live && !r.b8lod) {
    let B;
    Object.defineProperty(r, 'b8lod', {
      configurable: true,
      enumerable: true,
      get: () => B,
      set: (v) => {
        B = v;
        try {
          apply();
        } catch (e) {}
      },
    });
  }
}
