import { hmOn, hmCost } from '../x13hm-q.js';
export const on = () => {
  if (hmOn) hmCost('more-steel2', { lock: 0.05, work: 0.05, close: 0.05, 'work-2': 0.1, '*': 0.05 });
  return hmOn;
};
export function wrap(code) {
  const A = 'var T = wx_midAt(c.h, c.hgx, c.hgy);',
    Z = 's.n = normalize(s.n - (g3 - s.n * dot(g3, s.n)));';
  if (!code.includes(A) || !code.includes(Z)) return code;
  return code
    .replace(
      A,
      `${A}
    let xmsT = T;`,
    )
    .replace(
      Z,
      `${Z}
    let xmsE = min(q, 1.0 - q) * vec2f(12.0, 4.0);
    let xmsK = saturate(tx_qRelief()) * smoothstep(0.0008, 0.0014, c.fp) * smoothstep(0.0, 0.25, min(xmsE.x, xmsE.y)) * k;
    if (xmsK > 0.0) {
      let xmsB = wx_midAt(c.h, c.hgx * 4.0 + vec2f(0.03, 0.0), c.hgy * 4.0 + vec2f(0.0, 0.03));
      //                                                                                                              
      let xmsW = min(abs(s0.aux.x), abs(s0.aux.y));
      let xmsN = 1.0 - smoothstep(0.06, 0.1, xmsW);
      let xmsC = 1.0 - smoothstep(0.01, 0.04, xmsW);
      //                                                                                              
      let xmsF = mix(1.0, 0.600, xmsC * saturate(dot(xmsT.gb, key) * 8.0));
      let xmsS = xmsT.gb * (0.800 * mix(0.200, 1.0, xmsN) * xmsF / (1.0 + length(xmsT.gb) / 0.3)) * xmsK;
      let xmsG = vec3f(xmsS.x, 0.0, 0.0) + tg * xmsS.y;
      s.n = normalize(s.n - (xmsG - s.n * dot(xmsG, s.n)));
      //                                                                   
      let xmsD = clamp(xmsT.r - xmsB.r, -0.2, 0.4);
      let xmsA = select(xmsD * 0.2, xmsD * 0.7, xmsD > 0.0);
      s.albedo *= 1.0 + xmsA * xmsK;
      s.rough = max(0.06, s.rough - xmsA * 0.6 * xmsK);
    }`,
    );
}
