import { add, sub, scale, madd, dot, norm, mix3, makeRng, noise3 } from '../../../gen/plants-flora.js';
import { clamp, mix, ss, ap } from '../../../physics/acts/brush-rig.js';
import { wood, figEnd } from '../../../physics/acts/drop-geo.js';
import { figBuild } from './figbuild.js';
const TAU = Math.PI * 2;

export const FIGSKIN = {
  kind: 'custom',
  name: 'mot-figskin',
  noMerge: true,
  doubleSided: true,
  wgsl: /* wgsl */ `
fn motFigCell(p: vec3f) -> vec2f {
  let i = floor(p); let f = fract(p); var d = 9.0; var id = 0.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec3f(f32(x), f32(y), f32(z)); let r = o + 0.15 + 0.7 * hash33(i + o) - f; let l = dot(r, r);
    if (l < d) { d = l; id = hash13(i + o + 17.0); } } } }
  return vec2f(sqrt(d), id);
}
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let a = si.uv.x * 6.283185; let t = si.uv.y; let sd = si.extra.x; let wear = si.extra.y; let bloomK = si.extra.z; let split = si.extra.w;
  let ring = vec3f(cos(a), t * 2.4, sin(a)); let p = ring + vec3f(sd * 37.0, sd * 11.0, sd * 23.0);
  let n1 = fbm3(p * 1.8); let n2 = vnoise3(p * 6.0); let n3 = vnoise3(p * 22.0); let n4 = vnoise3(p * 60.0);
  let env = smoothstep(0.04, 0.16, t) * (1.0 - smoothstep(0.8, 0.97, t));
  let ribs = 11.0 + floor(sd * 6.0);
  let ph = ribs * a + sd * 20.0 + 0.8 * sin(3.0 * a + sd * 9.0) + (n1 - 0.5) * 4.0;
  let w = 0.5 + 0.5 * cos(ph);
  let streak = vnoise3(vec3f(cos(a) * 9.0, t * 3.0, sin(a) * 9.0) + p * 0.3 + sd * 50.0);
  var c = si.col.rgb * (0.7 + 0.6 * n1) * (0.85 + 0.3 * streak) * (1.0 - 0.1 * (1.0 - w) * env);
  c = mix(c, c * vec3f(1.5, 1.25, 1.15), smoothstep(0.65, 1.0, w) * env * 0.2 * n2);
  c *= mix(vec3f(0.88, 0.86, 1.04), vec3f(1.2, 1.14, 0.9), smoothstep(0.35, 0.65, fbm3(p * 1.3 + 3.0)));
  let rub = smoothstep(0.42, 0.62, fbm3(p * 2.6 + 7.0) + (n3 - 0.5) * 0.25);
  let bloom = bloomK * (1.0 - 0.8 * rub) * (0.6 + 0.6 * n3) * env;
  let lum = dot(c, vec3f(0.3, 0.6, 0.1));
  c = mix(c, mix(c, vec3f(lum), 0.5) * 1.35 + vec3f(0.002, 0.002, 0.004), saturate(bloom) * 0.6);
  let l1 = motFigCell(p * 13.0); let l2 = motFigCell(p * 27.0 + 5.0);
  let len1 = (1.0 - smoothstep(0.12, 0.3, l1.x)) * step(0.55, l1.y) * env;
  let len2 = (1.0 - smoothstep(0.15, 0.35, l2.x)) * step(0.5, l2.y) * env;
  c = mix(c, c * 2.0 + vec3f(0.008, 0.007, 0.008), saturate(len1 * 0.6 + len2 * 0.2));
  let cr = abs(vnoise3(vec3f(cos(a) * 5.0, t * 26.0, sin(a) * 5.0) + sd * 31.0) - 0.5);
  let crack = (1.0 - smoothstep(0.0, 0.035, cr)) * smoothstep(0.5, 0.65, n2) * env * (0.4 + wear);
  c = mix(c, c * 1.8 + vec3f(0.006, 0.004, 0.003), saturate(crack) * 0.6);
  let sa = sd * 6.283185 * 3.0; let da = abs(fract((a - sa) / 6.283185 + 0.5 + 0.02 * (n2 - 0.5)) - 0.5) * 6.283185;
  let along = (t - (0.3 + 0.15 * fract(sd * 7.0))) / 0.16;
  let wid = split * 0.16 * max(0.0, 1.0 - along * along) * (0.7 + 0.6 * n3);
  let sp = (1.0 - smoothstep(wid * 0.6, wid + 0.001, da)) * step(0.01, split);
  let rim = (1.0 - smoothstep(wid, wid + 0.08, da)) * step(abs(along), 1.1) * step(0.01, split);
  c = mix(c, c * vec3f(1.6, 1.1, 0.9), rim * 0.5);
  c = mix(c, mix(vec3f(0.10, 0.045, 0.035), vec3f(0.06, 0.012, 0.014), smoothstep(wid, 0.0, da)) * (0.7 + 0.6 * n4), sp);
  let br = smoothstep(0.58, 0.7, fbm3(p * 3.0 + 13.0)) * wear;
  c = mix(c, vec3f(0.03, 0.018, 0.012) * (0.6 + 0.8 * n3), br * 0.7);
  let wr = sin(a * 23.0 + n2 * 6.0) * smoothstep(0.6, 0.9, t) * (0.3 + wear);
  c *= 1.0 - 0.15 * max(wr, 0.0);
  let e = t + (n2 - 0.5) * 0.012;
  let halo = 1.0 - smoothstep(0.04, 0.08, e); let lip = 1.0 - smoothstep(0.025, 0.035, e); let hole = 1.0 - smoothstep(0.008, 0.016, e + 0.004 * cos(3.0 * a));
  c = mix(c, c * vec3f(1.4, 1.0, 0.9), halo * 0.5);
  c = mix(c, vec3f(0.08, 0.03, 0.025) * (0.6 + 0.6 * (0.5 + 0.5 * cos(7.0 * a))), lip); c = mix(c, vec3f(0.008, 0.003, 0.003), hole);
  let h = (w - 0.5) * 0.00035 * env + (n3 - 0.5) * 0.00018 + (n4 - 0.5) * 0.00008 + (n2 - 0.5) * 0.0006 + len1 * 0.00012 - crack * 0.0002 - sp * 0.0012 + wr * 0.0003;
  s.n = bumpNormal(si.n, si.wp, h, 1.0);
  s.albedo = c; s.roughness = clamp(0.62 + 0.25 * bloom - 0.15 * rub + 0.1 * (n3 - 0.5) - 0.2 * sp, 0.4, 0.95);
  s.specular = -0.3; s.sheen = 0.0; s.ao = si.col.a * (1.0 - 0.4 * sp);
  return s;
}`,
};

export const SKINS = [
  { green: [0.032, 0.038, 0.013], body: [0.017, 0.0085, 0.016], blush: [0.011, 0.0055, 0.013] },
  { green: [0.036, 0.04, 0.014], body: [0.024, 0.011, 0.013], blush: [0.016, 0.007, 0.01] },
  { green: [0.036, 0.042, 0.014], body: [0.028, 0.019, 0.012], blush: [0.021, 0.01, 0.011] },
  { green: [0.03, 0.038, 0.013], body: [0.015, 0.009, 0.019], blush: [0.01, 0.006, 0.016] },
  { green: [0.034, 0.038, 0.013], body: [0.026, 0.012, 0.024], blush: [0.018, 0.008, 0.02] },
];

export function drawFig(
  B,
  S,
  M,
  {
    ripe = 1,
    worn = 0,
    skin = 0,
    nu = 48,
    nv = 32,
    look = 1,
    split = 0,
    bloom = 0.7,
    gain = 1,
    seed = 1,
    hero = false,
  } = {},
) {
  const r = makeRng(seed * 977 + 13),
    T = SKINS[skin % SKINS.length],
    ph = r() * 40,
    R = S.R;
  const cheek = norm([r.range(-1, 1), r.range(-0.6, 0.2), r.range(-1, 1)]);
  const dents = Array.from({ length: 2 + Math.round(worn * 3) }, () => ({
    d: norm([r.range(-1, 1), r.range(-0.7, 0.6), r.range(-1, 1)]),
    s: r.range(0.86, 0.95),
  }));
  const ribs = 11 + Math.floor(r() * 6),
    rp = r() * 6,
    g = gain * r.range(0.9, 1.12);
  const ex = [r(), worn, bloom, split];
  const nz = (d, f, s) => noise3(d[0] * f + ph, d[1] * f + s, d[2] * f, s) - 0.5;
  const c0 = ap(M, [0, 0, 0]),
    FB = figBuild(S, T, hero, worn);
  B.grid(
    'skin',
    nu,
    nv,
    (u, v) => {
      const t = v < 0.5 ? 0.5 * (v * 2) ** 1.3 : v,
        a = (u % 1) * TAU,
        ca = Math.cos(a),
        sa = Math.sin(a);
      const d = norm([ca, (t - S.belly) * 2.6, sa]),
        m = nz(d, 1.5, 3),
        f = nz(d, 4, 5),
        st = nz([ca * 1.5, t * 0.7, sa * 1.5], 4, 21);
      let dent = 0;
      for (const q of dents) dent = Math.max(dent, ss(q.s - 0.08, q.s + 0.05, dot(d, q.d) + 0.3 * f));
      const env = ss(0.03, 0.15, t) * (1 - ss(0.8, 0.97, t)),
        rib = Math.cos(ribs * a + rp + 2 * m) * env;
      const k =
        S.sect(a, t) *
        (1 + (FB.shape(t, a) - 1) * look) *
        (1 + look * (0.07 * m + 0.02 * f + 0.007 * rib - (0.03 + 0.1 * worn) * dent));
      const ax = S.axis(t),
        q = Math.max(0.0004, S.rad(t) * k) * (t > 0.97 ? 1 - (t - 0.97) * 25 : 1);
      const p = [ax[0] + ca * q, ax[1] + 0.06 * R * ss(0.04, 0, t), ax[2] + sa * q * S.sq];
      const ripen = clamp(
        ripe * 1.5 + 0.15 + 0.8 * m + 0.5 * st + 0.3 * dot(d, cheek) - 1.1 * ss(0.6, 0.98, t) - (ripe < 0.3 ? 0.6 : 0),
      );
      let c = mix3(T.green, T.body, ripen);
      c = mix3(c, T.blush, clamp(ripe * 1.3 - 0.2) * ss(-0.6, 0.7, 0.7 * dot(d, cheek) + 1.6 * m + st));
      c = FB.tint(c, t, a, d);
      c = scale(c, g * (1 - 0.3 * dent) * (worn ? 1.6 : 1));
      return [ap(M, p), c, 0.95 - 0.25 * ss(0.88, 1, t) - 0.1 * dent, [u, t]];
    },
    ex,
    { wrap: true, hint: (p) => sub(p, c0) },
  );
  const top = S.top,
    end = figEnd(S);
  wood(
    B,
    [madd(top, [0, -1, 0], 0.2 * R), top, mix3(top, end, 0.5), end].map((p) => ap(M, p)),
    (t) => R * mix(0.16, 0.11, ss(0, 0.5, t)) * (t > 0.9 ? 1.3 : 1),
    { col: mix3([0.05, 0.055, 0.02], [0.045, 0.03, 0.018], worn), seg: 7, mat: 'leaf', ex: [3, 0.4, 0.3, 0.1] },
  );
  return ap(M, end);
}
