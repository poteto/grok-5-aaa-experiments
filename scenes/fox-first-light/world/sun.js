export const SUN = { elevationDeg: 7.5, azimuthDeg: 235 };
export function sunDirection(elevDeg = SUN.elevationDeg, azDeg = SUN.azimuthDeg) {
  const e = (elevDeg * Math.PI) / 180,
    a = (azDeg * Math.PI) / 180;
  return [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)];
}
