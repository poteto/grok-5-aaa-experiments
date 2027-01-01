const cache = new WeakMap();

export function globalWithAniso(E, aniso = 1) {
  if (!E.makeGlobalBG || !E.samplers?.repeat || !E.keyShadow || !E.beamShadow) return null;
  let M = cache.get(E);
  if (!M) cache.set(E, (M = new Map()));
  let c = M.get(aniso);
  if (c && c.of === E.globalBG) return c.g;
  const s =
    c?.s ||
    E.device.createSampler({
      minFilter: 'linear',
      magFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      addressModeW: 'repeat',
      maxAnisotropy: aniso,
    });
  const keep = E.samplers.repeat;
  let g;
  try {
    E.samplers.repeat = s;
    g = E.makeGlobalBG(E.keyShadow.createView(), E.beamShadow.createView({ dimension: '2d-array' }));
  } finally {
    E.samplers.repeat = keep;
  }
  M.set(aniso, { of: E.globalBG, s, g });
  return g;
}
