import { FRAME as FR } from '../gen/arch-frame-plan.js';
import { inside, pathSD, poolSD, inMain, inWing, FONT, COLUMNS, COLUMN_R, PROPS } from './ground.js';
import { spaceDist } from './views.js';

export function blocked(x, y, z, pad = 0.1) {
  if (!inside(x, y, z, pad + 0.05)) return true;
  if (spaceDist(x, y, z) < pad) return true;
  if (y < 2.1 && pathSD(x, z) < -0.1 + pad * 0.5) return true;
  for (const c of COLUMNS) if (Math.hypot(x - c[0], z - c[1]) < COLUMN_R + pad) return true;
  for (const c of FR.columns) if (Math.hypot(x - c[0], z - c[1]) < (c[2] || 0.1) + pad) return true;
  for (const b of FR.solid)
    if (x > b[0] - pad && x < b[3] + pad && y > b[1] - pad && y < b[4] + pad && z > b[2] - pad && z < b[5] + pad)
      return true;
  if (FR.solidD && FR.solidD(x, y, z) < pad) return true;
  return false;
}
export function plantable(x, z, pad = 0.1) {
  if (!(inMain(x, z, 0.3) || inWing(x, z, 0.3))) return false;
  if (pathSD(x, z) < pad || poolSD(x, z) < 0.3 + pad) return false;
  if (Math.hypot(x - FONT.pier[0], z - FONT.pier[1]) < FONT.pierR + 0.2 + pad) return false;
  for (const c of COLUMNS) if (Math.hypot(x - c[0], z - c[1]) < 0.35 + pad) return false;
  for (const c of FR.columns) if (Math.hypot(x - c[0], z - c[1]) < (c[2] || 0.1) + 0.2 + pad) return false;
  for (const p of PROPS) if (p.r > 0 && Math.hypot(x - p.x, z - p.z) < p.r + pad) return false;
  return true;
}
