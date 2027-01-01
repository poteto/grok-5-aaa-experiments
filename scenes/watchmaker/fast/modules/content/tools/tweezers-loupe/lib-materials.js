export function hasLibraryMaterial(ctx, name) {
  if (!ctx) return false;
  if (ctx.options && ctx.options.libraryMaterials !== undefined) return !!ctx.options.libraryMaterials;
  if (ctx.wmMaterials && ctx.wmMaterials.has && ctx.wmMaterials.has(name)) return true;
  const lib = ctx.materials;
  const d = lib && lib.resolve ? lib.resolve(name) : null;
  return !!(d && (d.library || d.wm || (d.model && d.model !== 'standard')));
}
