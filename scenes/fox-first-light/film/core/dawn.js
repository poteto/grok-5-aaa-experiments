const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const hue = (c) => {
  const l = lum(c) || 1;
  return c.map((v) => v / l);
};
const blend = (ref, hint, k) => {
  if (!hint || !(lum(hint) > 1e-6)) return ref.slice();
  const a = hue(ref),
    b = hue(hint),
    l = lum(ref);
  return a.map((v, i) => (v + (b[i] - v) * k) * l);
};

const SUN = [7.4, 4.1, 1.55],
  SKY = [0.118, 0.152, 0.245];

export function dawnSun(sun) {
  const c = blend(SUN, sun.given.color, 0.15),
    g = Math.min(1.45, Math.max(0.9, Math.pow(0.15 / Math.max(sun.dir[1], 0.05), 0.5)));
  return c.map((v) => v * g);
}
export const dawnSky = (sun) => blend(SKY, sun.given.sky, 0.3);

export const SKY_OPTS = {
  dawn: 1,
  dawnWarm: 1.0,
  dawnPale: 0.5,
  dawnGlow: 0.8,
  dawnLift: 1.1,
  cirrusCover: 0.38,
  cirrusDensity: 0.28,
};

export const TUNE = {
  'lens.o.shutter': 0.6,
  'post.grade.wbKelvin': 5300,
  'post.grade.snowWarm': 0.62,
  'post.grade.snowGreen': -0.02,
  'post.grade.snowLift': 0.45,
  'post.grade.shadeWarm': 0.03,
  'post.grade.shadeGreen': 0,
  'post.grade.snowShadeTint': [0.85, 0.98, 1.14],
  'post.grade.snowContrast': 0.4,
  'post.grade.highlightDesat': 0.05,
  'post.grade.highTint': [1.04, 1.0, 0.96],
  'post.grade.hazeGlowTint': [1.16, 0.99, 0.86],
  'post.grade.hazeGlowStrength': 0.5,
  'post.grade.orangeSat': 0.25,
  'post.grade.coatSat': 0,
  'form.snowWarm': 0.8,
  'form.snowCool': 0.8,
  'form.sunSat': 1.0,
  'rig.snowSun': 1.05,
  'rig.snowSky': 1.0,
};

export const PART_TUNE = { rock: { 'rock.ambient': 2.2 }, hero: { 'herowood.amb': 1.6 } };
