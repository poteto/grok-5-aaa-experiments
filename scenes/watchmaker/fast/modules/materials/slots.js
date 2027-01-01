export function externalSlots(mat) {
  const out = new Set(Object.keys(mat.textures || {}).filter((k) => mat.textures[k]));
  const ext = mat.params && mat.params.externalTextures;
  if (Array.isArray(ext)) ext.forEach((k) => out.add(k));
  else if (ext && typeof ext === 'object') Object.keys(ext).forEach((k) => ext[k] && out.add(k));
  return out;
}
