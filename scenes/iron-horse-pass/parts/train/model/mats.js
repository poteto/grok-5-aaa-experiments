//
export const MAT = {
  JACKET: 0, //
  SMOKEBOX: 1, //
  PAINT: 2, //
  STEEL: 3, //
  TIRE: 4, //
  BRASS: 5, //
  COAL: 6,
  WOOD: 7, //
  PLATE: 8, //
  GLASS: 9, //
  ROOF: 10, //
  RUBBER: 11,
  LAMP: 12, //
  BARE: 13, //
  BARK: 14, //
  INTERIOR: 15, //
  COPPER: 16,
  IRON: 17, //
  SOOT: 18, //
  LOGEND: 19,
  CLOTH: 20, //
  GALV: 21, //
  GLOW: 22, //
};

export const MAT_WGSL = Object.entries(MAT)
  .map(([k, v]) => `const M_${k}: u32 = ${v}u;`)
  .join('\n');
