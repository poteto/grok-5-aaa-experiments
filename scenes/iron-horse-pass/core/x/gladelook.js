export const K = {
  sunW: 0.35,
  sunG: 1.14,
  lift: -0.1,
  con: 1.04,
  shld: 1.0,
  gold: 0.25,
  gk: 0.45,
  green: 0.2,
  vk: 0.25,
  blue: 0.1,
  bk: 0.35,
  ochre: 0.5,
  rich: 0.6,
};
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const f = (x) => (+x).toFixed(4);
export function sunGain(s = 1) {
  const w = K.sunW * s,
    c = [Math.exp(0.16 * w), 1, Math.exp(-0.26 * w)],
    y = lum(c),
    g = 1 + (K.sunG - 1) * s;
  return c.map((v) => (v / y) * g);
}
export const lookWGSL = (src) =>
  src
    .replace('fn gradeLook(', 'fn gradeBase(')
    .replace(
      /([\d.]+) \* wm \* \(1\.0 - smoothstep/,
      (_, r) => `mix(${r}, ${f(r * K.rich)}, G.g2.y) * wm * (1.0 - smoothstep`,
    ) +
  `
fn gradeLook(c0: vec3f, G: GradeU) -> vec3f {
  let s = G.g2.y;
  var c = max(c0, vec3f(0.0));
  let l = L_(c); let ov = max(l - 1.2, 0.0); c *= (min(l, 1.2) + ov / (1.0 + ov * ${f(K.shld)} * s)) / max(l, 1e-5);
  let o = gradeBase(c, G);
  let y = L_(o); let mx = max(o.x, max(o.y, o.z)); let st = (mx - min(o.x, min(o.y, o.z))) / max(mx, 1e-3);
  let gw = smoothstep(0.05, 0.3, o.x - o.z) * smoothstep(-0.1, 0.15, o.y - o.z) * smoothstep(${f(K.gk)}, ${f(K.gk + 0.4)}, st);
  let vw = smoothstep(0.0, 0.08, o.y - o.x) * smoothstep(0.0, 0.1, o.y - o.z) * smoothstep(${f(K.vk)}, ${f(K.vk + 0.35)}, st);
  let bw = smoothstep(0.03, 0.2, o.z - o.x) * smoothstep(${f(K.bk)}, ${f(K.bk + 0.4)}, st);
  let k = 1.0 - s * (${f(K.gold)} * gw + ${f(K.green)} * vw + ${f(K.blue)} * bw);
  let tgt = mix(vec3f(y), y * vec3f(1.058, 0.993, 0.898), gw * ${f(K.ochre)});
  return saturate(tgt + (o - tgt) * k);
}
`;
export function lookInit(eng) {
  if (eng.baking || !eng.params?.watch) return null;
  let s = 1,
    g = sunGain(1);
  eng.params.watch('look.amt', 1, (v) => {
    s = Math.max(0, v);
    g = sunGain(s);
  });
  return {
    frameUniform(U) {
      U[72] *= g[0];
      U[73] *= g[1];
      U[74] *= g[2];
    },
    finalUniform(u) {
      if (u.length < 20) return;
      u[11] *= 1 + (K.con - 1) * s;
      u[16] += K.lift * s;
      u[17] = s;
    },
  };
}
