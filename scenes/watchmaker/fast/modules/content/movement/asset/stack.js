export const STACK = {
  Ro: 9.0,
  rim0: 12.55,
  rim1: 13.25,
  arm: 12.9,
  web: 0.3,
  screw: 0.27,
  cock0: 14.55,
  cock1: 15.25,
  grip: 12.75,
};
export function seatBlur(motion, n) {
  const h = (STACK.rim0 + STACK.rim1) / 2;
  motion.halfHeight = 0.2 + (STACK.rim1 - STACK.rim0) / 2;
  if (!motion.center)
    Object.defineProperty(motion, 'center', {
      configurable: true,
      enumerable: true,
      get() {
        const w = n.worldMatrix;
        return [w[12] + w[4] * h, w[13] + w[5] * h, w[14] + w[6] * h];
      },
    });
}
