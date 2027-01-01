const LENS = { samples: 12, aperture: 0.01, clamp: 10 };

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

export function ext({ S, opts }) {
  const o = (S.opts || opts || {}).lens;
  if (o === 0 || o === false) return null;
  const base = { ...LENS, ...(isObj(o) ? o : {}) };
  const K = S.kitchen,
    own = !!(K && K.fire && K.fireMod && K.fire.power);
  return {
    passes: [
      async () => {
        return {
          name: 'lens',
          capture: (t, cam, api) => {
            const L = cam && cam.lens ? { ...base, ...cam.lens } : null;
            if (own) {
              const lens = {
                ...(L && L.aperture !== undefined ? { aperture: L.aperture } : {}),
                ...((cam && cam.lens) || {}),
              };
              return L && L.own !== 1 ? api.next(t, { ...cam, lens }) : api.next(t, cam);
            }
            return L && L.samples > 1 ? api.accumulate(t, cam, L) : api.next(t, cam);
          },
        };
      },
    ],
  };
}
