export const REG = { core: null };
export const exSnow = (c, x) => (REG.core ? REG.core.exSnow(c, x) : c);
export const exAir = (G, D) => {
  if (REG.core) REG.core.exAir(G, D);
  else REG.air = [G, D];
};
export const exWood = () => (REG.core ? REG.core.exWood() : []);
