export const UPSCALE_DETAIL = false;
const FULL = { grass: 1, twigs: 1, ground: 1 };
export function detailHeight(r, part) {
  let d = r.opts?.upscale?.detail ?? UPSCALE_DETAIL;
  if (!d || !r.outH || r.outH === r.height) return r.height;
  if (d === true) d = FULL;
  return r.height + (r.outH - r.height) * (d[part] ?? FULL[part]);
}
