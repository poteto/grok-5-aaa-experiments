import { leanShader, leanReady, earlyReturn, trimOff } from './hub.js';
const KEY = 'speedRunoffExit';
export function early(E, S) {
  leanShader(E, S, { key: KEY, labels: /^runoff(Flow|Spray)$/, edit: (c) => earlyReturn(c, 'fs') });
}
export function ready(E, S) {
  leanReady(S, 'early return, dry streams skipped');
}

export function runoffDry(R, t, nq, engine) {
  if (!engine?.off || trimOff(engine, KEY) || !R.q || !(nq > 1)) return false;
  const a = Math.max(0, Math.floor((t - 1.7) * 10) - 1),
    b = Math.min(nq - 1, Math.floor(Math.max(0, t + 0.15) * 10) + 2);
  for (let i = 0; i < R.nS; i++) for (let k = Math.min(a, nq - 1); k <= b; k++) if (R.q[i * nq + k] !== 0) return false;
  return true;
}
