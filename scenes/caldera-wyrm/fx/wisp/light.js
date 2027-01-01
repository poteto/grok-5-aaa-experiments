export const LIGHT = {
  wpSun: 1.4,
  wpSky: 1.35,
  wpAlb: 0.33,
  wpMs: 0.8,
  wpMsK: 0.62,
  wpForm: 0.7,
  wpThru: 0.3,
  wpG: 0.55,
  wpFire: 0.65,
  wpFireR: 64,
  wpFireK: 0.55,
  wpKnee: 0.45,
  wpGrey: 0.4,
  wpFloor: 0.15,
  wpDeep: 0.12,
  wpSoftG: 0.05,
  wpFill: 0.05,
};
export const lightWGSL = (K) => /* wgsl */ `
struct wp_In {
  sig: f32, dens: f32, od: f32, odNear: f32, sky: f32, low: f32, fireOD: f32, fireD: vec3f, mu: f32, form: f32, age: f32, R: f32, sunC: vec3f, skyC: vec3f, bounceC: vec3f, fireC: vec3f };
fn wp_hg(mu: f32, g: f32) -> f32 { let d = 1.0 + g * g - 2.0 * g * mu; return (1.0 - g * g) / (d * sqrt(d)); }
fn wp_light(I: wp_In) -> vec3f {
  let alb = mix(vec3f(1.02, 1.0, 1.0), vec3f(1.0, 0.99, 0.99), I.age) * ${K('wpAlb')};
  let thin = 1.0 - smoothstep(0.05, 0.5, I.dens * (1.0 + 2.0 * I.age));
  let ph = min(mix(wp_hg(I.mu, ${K('wpG')}), wp_hg(I.mu, -0.3), 0.35), 3.0);
  let e1 = exp(-I.od);
  let one = ph * e1;
  let many = ${K('wpMs')} * max(exp(-${K('wpMsK')} * I.od) - 0.5 * e1, 0.0) * wp_hg(I.mu, 0.15) + ${K('wpDeep')} * exp(-0.2 * I.od);

  let thru = ${K('wpThru')} * thin * exp(-I.od * 0.45) * (0.2 + 0.8 * wp_hg(I.mu, 0.45));
  let lam = sat(I.form * 0.8 + 0.25);
  let fm = mix(1.0, 0.12 + 1.3 * lam * lam * (2.0 - lam), ${K('wpForm')} * mix(1.0, 0.6, thin));

  let fill = ${K('wpFill')} * exp(-0.6 * I.odNear) * (1.0 - e1) * (0.6 + 0.5 * I.form) * (1.0 - 0.6 * thin);
  var sun = I.sunC * alb * 0.25 * ((one + many) * fm + thru * vec3f(1.08, 1.0, 0.9)) * ${K('wpSun')};
  sun += mix(I.sunC, I.skyC * 14.0, 0.6) * alb * 0.25 * fill;
  sun = mix(sun, vec3f(luma(sun)) * vec3f(1.12, 0.99, 0.86), ${K('wpGrey')});
  let sky = I.skyC * alb * 2.2 * ${K('wpSky')} * (${K('wpFloor')} + (1.0 - ${K('wpFloor')}) * I.sky);
  var c = sun + sky + I.bounceC * alb * 0.05 * I.low;
  let l = luma(c); c /= 1.0 + max(l - ${K('wpKnee')} * 0.5, 0.0) / ${K('wpKnee')};

  let up = max(I.fireD.y - 5.0, 0.0); let rh = length(I.fireD.xz);
  let hz = length(vec2f(max(rh - 20.0, 0.0) * 1.2, up)) / ${K('wpFireR')};
  if hz < 3.5 {
    let fall = exp(-hz * 1.3) / (1.0 + hz * hz);
    let col = mix(vec3f(1.0, 0.66, 0.5), vec3f(0.9, 0.42, 0.6), smoothstep(0.1, 1.6, hz));
    let fo = I.fireOD * ${K('wpFireK')}; let fb = fo / (1.0 + 0.25 * fo);
    let soak = (exp(-fb) * (0.05 + 1.8 * I.low) + 0.03 * exp(-fo * 0.3)) * (1.0 - 0.4 * thin);
    let hs = length(vec2f(max(rh - 20.0, 0.0), up)) / 50.0;
    let diff = ${K('wpSoftG')} / (1.0 + hs * hs * 2.0) * exp(-hs * 0.5) * (1.0 - smoothstep(1.0, 2.2, hs)) * (0.2 + 0.9 * exp(-I.fireOD * 0.1)) * (0.4 + 1.0 * I.low);
    let gl = vec3f(1.0, 0.32, 0.08) * mix(1.0, I.fireC.x, 0.6) * 2.6;
    let scol = mix(vec3f(1.0, 0.3, 0.1), vec3f(1.0, 0.25, 0.14), smoothstep(0.1, 1.0, hs));
    let g = (gl * col * fall * soak + scol / luma(scol) * luma(gl) * diff) * ${K('wpFire')};
    c += g / (1.0 + luma(g) * 0.6);
  }
  return c;
}`;
