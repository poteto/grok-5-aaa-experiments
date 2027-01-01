//
//
//
export const FIT = {
  larch: { pivot: 0.1, e: 0.92, k: [0.64, 0.72, 1.05], sky: [1.2, 1.3, 1.8] },
  conifer: { pivot: 0.008, e: 0.55, k: [1.3, 1.25, 1.14], sky: [2.6, 2.6, 2.3] },
  share: 0.85,
};
export function seamWGSL(ctx) {
  const G = (k, d) => +(ctx.param?.(k, d) ?? d),
    k = G('smnear', FIT.share).toFixed(3);
  const v3 = (a, m = 1) => `vec3f(${a.map((x) => (x * m).toFixed(4)).join(',')})`;
  const L = FIT.larch,
    C = FIT.conifer,
    p = (a, b) => `select(${(+a).toFixed(4)}, ${(+b).toFixed(4)}, larch)`;
  return `
fn seamSun(D: vec3f, larch: bool, w: f32, E: f32) -> vec3f {
  if (w <= 0.0) { return D; }
  let pv = ${p(C.pivot, L.pivot)} * max(E, 1e-3); let e = ${p(G('smce', C.e), L.e)};
  let y = max(lum(D), pv * 0.05);
  let o = D * (pow(y / pv, e) * pv / y) * select(${v3(C.k, G('smcs', 1))}, ${v3(L.k, G('smls', 1))}, larch);
  return mix(D, o, w * ${k});
}
fn seamSky(larch: bool, w: f32) -> vec3f { return mix(vec3f(1.0), select(${v3(C.sky, G('smca', 1))}, ${v3(L.sky, G('smla', 1))}, larch), w * ${k}); }
`;
}
