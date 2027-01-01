//
export const SUN_AZ_DEG = 132;
export const SUN_ELEV_DEG = 14;
const SA = (SUN_AZ_DEG * Math.PI) / 180,
  SE = (SUN_ELEV_DEG * Math.PI) / 180;
//
export const SUN_DIR = [Math.cos(SE) * Math.cos(SA), Math.sin(SE), Math.cos(SE) * Math.sin(SA)];
export const SUN_ANGULAR_RADIUS = 0.00465 * 1.6;
