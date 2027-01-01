export const GI_STRENGTH = 1;
export const strength = () => +(globalThis.__cfg?.giStrength ?? GI_STRENGTH) || 0;
