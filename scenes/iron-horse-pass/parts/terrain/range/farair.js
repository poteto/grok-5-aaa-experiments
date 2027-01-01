const f = (v) => (+v).toFixed(4);
const AIR = {
  k: 0.00012,
  start: 1200,
  base: 300,
  fall: 700,
  floor: 0.4,
  max: 0.55,
  gain: 1.0,
  blue: 1.0,
  soft: 0.2,
  pool: 0.8,
  mid: 0.00028,
};
const wgsl = (A) => `
fn faNoise(p: vec2f) -> f32 {
  let i = floor(p); let a = fract(p); let u = a * a * (3.0 - 2.0 * a);
  let h = fract(sin(vec4f(dot(i, vec2f(127.1, 311.7)), dot(i + vec2f(1, 0), vec2f(127.1, 311.7)), dot(i + vec2f(0, 1), vec2f(127.1, 311.7)), dot(i + vec2f(1, 1), vec2f(127.1, 311.7)))) * 43758.5453);
  return mix(mix(h.x, h.y, u.x), mix(h.z, h.w, u.x), u.y);
}
fn farAir(c: vec3f, p: vec3f) -> vec3f {
  if (x_air_on()) { return c; }
  let dv = p - frame.camPos.xyz; let t = length(dv);
  // only the country north of the crossing, which the closing shot looks into
  let sector = smoothstep(-900.0, -1700.0, p.z) * smoothstep(-6500.0, -4500.0, p.x);
  let path = max(t - ${f(A.start)}, 0.0);
  if (sector <= 0.0 || path <= 0.0 || frame.tm.z < 0.5) { return c; }
  let d = dv / t;
  let n = faNoise(p.xz / 1400.0) * 0.65 + faNoise(p.xz / 500.0 + 7.0) * 0.35;
  let y = p.y - ${f(A.base)} - 160.0 * (n - 0.5);
  let dens = ${f(A.floor)} + (1.0 - ${f(A.floor)}) * exp(-max(y, 0.0) / ${f(A.fall)}) + ${f(A.pool)} * exp(-max(y, 0.0) / 250.0) * (0.5 + n);
  // the middle ridges take a lighter veil, kept off the wooded feet where drawn trees stand
  let midK = smoothstep(100.0, 220.0, p.y) * (1.0 - smoothstep(2600.0, 4000.0, t));
  let od = (${A.k.toFixed(7)} * max(t - 2200.0, 0.0) * dens + ${A.mid.toFixed(7)} * path * midK) * sector;
  let T = exp(-od * vec3f(0.85, 1.0, 1.2));
  let Tm = max(T, vec3f(${f(1 - A.max)}));
  let S = mdAir(frame.camPos.xyz, d, t, frame.sunE.rgb, dot(d, frame.sunDir.xyz), 1.0, 0.0).S;
  let L = S * ${f(A.gain)} * mix(vec3f(1.0), vec3f(0.9, 0.98, 1.1), ${f(A.blue)});
  // ease the brightest snow before the haze takes it
  let far = smoothstep(3500.0, 7000.0, t) * sector;
  let lum = dot(c, vec3f(0.3, 0.6, 0.1)); let lref = dot(L, vec3f(0.3, 0.6, 0.1)) + 1e-4;
  let over = max(lum / lref - 1.0, 0.0);
  let cs = c / (1.0 + ${f(A.soft)} * far * over);
  return cs * Tm + L * (1.0 - Tm);
}
`;
export function withFarAir(ctx) {
  if (ctx.baking || !(ctx.param?.('summitfar', 1) ?? 1)) return ctx;
  const A = { ...AIR };
  for (const k in A) A[k] = +(ctx.param?.('fa_' + k, A[k]) ?? A[k]);
  const add = (desc) => {
    const out = 'return makeOut(col, p, p);';
    if (desc.label !== 'land' || !desc.code?.includes(out)) return ctx.addDrawable(desc);
    return ctx.addDrawable({
      ...desc,
      code: wgsl(A) + desc.code.replace(out, 'return makeOut(farAir(col, p), p, p);'),
    });
  };
  return new Proxy(ctx, { get: (o, k) => (k === 'addDrawable' ? add : o[k]) });
}
