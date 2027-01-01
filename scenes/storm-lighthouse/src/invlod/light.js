import CFG from './config.js';
const KEYS = CFG.keys || [
  [-0.926, 0.355],
  [-0.189, -0.973],
];
export function keyFor(cam) {
  const k = cam.pos[2] < 0 ? KEYS[0] : KEYS[1],
    l = Math.hypot(k[0], k[1]) || 1;
  return [k[0] / l, k[1] / l];
}

export function shotCams(cams) {
  const out = [];
  for (const c of cams) if (!out.some((o) => o.shot === c.shot)) out.push(c);
  return out;
}
