export async function load(which = 'surf') {
  const [t, s, a] = await Promise.all([
    import(`./${which}/texgen.js`),
    import(`./${which}/shade.wgsl.js`),
    import(`./${which}/atlas.js`),
  ]);
  return { makeTextures: t.makeTextures, SURF_WGSL: s.SURF_WGSL, drawAtlas: a.drawAtlas };
}

export async function open(which = 'surf') {
  const atlas = import(`./${which}/atlas.js`).then((a) => a.drawAtlas);
  atlas.catch(() => {});
  const [t, s] = await Promise.all([import(`./${which}/texgen.js`), import(`./${which}/shade.wgsl.js`)]);
  return { makeTextures: t.makeTextures, SURF_WGSL: s.SURF_WGSL, atlas };
}
