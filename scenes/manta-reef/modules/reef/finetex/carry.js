const MID = 1.375,
  HALF = 0.15625,
  MAX = 1.25;

export const FT_CARRY = `fn ftCarry(s: f32) -> f32 { return ${(1 + MID).toFixed(5)} + ${HALF.toFixed(5)} * clamp(s / ${MAX.toFixed(3)}, -1.0, 1.0); }`;

export const FT_CARRY_IN = `
fn ftCarried(a: f32) -> bool { return a > 1.28 && a < 2.58; }
fn ftCarriedGain(a: f32) -> vec3f {
  if (!ftCarried(a)) { return vec3f(1.0); }
  let e = a - 1.0;
  let w = clamp(round(e * ${(4 / MID).toFixed(4)}) * 0.25, 0.25, 1.0);
  let s = clamp((e / w - ${MID.toFixed(5)}) / ${HALF.toFixed(5)}, -1.0, 1.0) * ${MAX.toFixed(3)} * w;
  return exp2(s * vec3f(0.9, 1.0, 1.04) - abs(s) * vec3f(0.03, 0.0, -0.01));
}
`;
