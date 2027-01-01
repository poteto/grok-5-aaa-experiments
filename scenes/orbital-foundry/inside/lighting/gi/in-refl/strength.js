export const GI_STRENGTH = 1;
export const giReflK = () => {
  const v = globalThis.__cfg?.giStrength;
  return typeof v === 'number' ? v : GI_STRENGTH;
};
