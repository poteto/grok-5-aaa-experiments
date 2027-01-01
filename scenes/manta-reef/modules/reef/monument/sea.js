export const SEA = 8.0;
export const KNEE = 8.0;
export const SEA_WGSL = `const SEA = 8.00;
fn seaZ(y: f32) -> f32 { let z = -y; return select(max(8.00 - (8.00 - z) * 0.50000, 0.0), z, z > 8.00); }
`;
export const seaZ = (y) => {
  const z = -y;
  return z > KNEE ? z : Math.max(KNEE - (KNEE - z) * (KNEE / (KNEE + SEA)), 0);
};
