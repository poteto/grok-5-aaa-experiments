export const OPTICS_WGSL = /* wgsl */ `
// Snow optics fitted to a volumetric Monte Carlo tracer of snow grains. comp 0 = fresh (125 kg/m3, r 75 um),
// comp 1 = compacted (300 kg/m3, r 120 um). All lengths in meters. Needs "const PI: f32" declared first.

// Diffuse (sky) albedo.
fn optAlbedo(comp: f32) -> vec3f { return mix(vec3f(0.97296, 0.98185, 0.98779), vec3f(0.9658, 0.97676, 0.98386), saturate(comp)); }

// BRDF (1/sr): multiply by E * NdotL. l and v point away from the surface.
// rough 0 = flat, 1 = cm-scale bumps with rms slope 0.25 per axis (about 8 mm rms height).
fn optBrdf(n: vec3f, l: vec3f, v: vec3f, comp: f32, rough: f32) -> vec3f {
  let optDi = dot(n, l); let optDo = dot(n, v); let optLv = dot(l, v);
  let optI = clamp(optDi, 0.04, 1.0); let optO = clamp(optDo, 0.04, 1.0);
  let optH = clamp(optLv - optDi * optDo, -1.0, 1.0);
  let optT = max(1.0 + optH + optI * optO, 0.0);
  let optW = saturate(rough);
  // flat half-space: two forward lobes plus separable multiple scattering
  let optD1 = 0.0214583 + optT;
  let optR = 1.0 - 0.853689 / (1.0 + vec2f(optI, optO) * (1.55898 + 6.79719 * vec2f(optI, optO)));
  let optS = optI + optO;
  let optNf = (-0.0566573) / (optI + 0.1) + 1.37313 + optI * ((-0.562924) + 0.308677 * optI);
  let optF = optNf * ((0.0946763 * inverseSqrt(optD1) / optD1 + 0.269462 / (0.103356 + optT)) / (optS + 0.188658) + 1.15 * optR.x * optR.y);
  // bumpy surface
  let optH2 = optH * optH;
  let optG = (0.944918 + 0.127841 * optI) * (0.937358 + (0.478442 * optI + (-0.220266)) * (optO - 0.6667)
    + optH * ((0.0682704 * optH2 * optH - (-0.258476)) / (optS + 0.063806) + (-0.485782) / (0.3 + optT)));
  // absorption loss, distributed over view angle with unit mean
  let optL = (0.499938 + optI + 0.196985 * optW * (1.0 - optI)) * (0.428571 + 0.857143 * optO) * (1.0 + 0.289059 * saturate(comp));
  return max(vec3f(mix(optF, optG, optW)) - vec3f(0.0224834, 0.0151269, 0.0103259) * optL, vec3f(0.0)) * (1.0 / PI);
}

// Diffuse transmittance of a slab of thickness thick (m), lit 40 deg above the lit face (equals the diffuse average).
fn optTrans(thick: f32, comp: f32) -> vec3f {
  let optC = saturate(comp); let optT = clamp(thick, 0.0, 2.0);
  let optV = optT * (1.0 + 0.92534 * optC) * vec3f(3.72069, 2.45752, 1.70195); let optV2 = optV * optV;
  return 0.974692 / ((1.0 + optT * (362.602 + 186.549 * optC)) * (1.0 + optV2 * (1.0 + 0.806021 * optV2)));
}
// Optional multiplier on optTrans for cosine of incidence mu on the LIT face.
fn optTransGain(mu: f32) -> f32 { return (0.532944 + saturate(mu)) * 0.850535; }

fn optCavLoss(vis: f32, aspect: f32, comp: f32) -> vec3f {
  let optO = 1.0 - vis;
  return (optO * optO * optO * (0.896927 + aspect) * (1.0 + 0.213783 * comp)) * vec3f(0.0877199, 0.0648364, 0.0480055);
}
// Sky-lit cavity radiance relative to open flat snow under the same sky. vis = cosine-weighted sky visibility.
fn optCavity(vis: f32, aspect: f32, comp: f32) -> vec3f {
  let optX = optCavLoss(saturate(vis), clamp(aspect, 0.0, 8.0), saturate(comp));
  return 1.0 / (1.0 + optX * (1.0 + 0.5 * optX));
}
// Sunlight bounced and diffused into the directly shadowed part of a cavity, relative to open flat sunlit snow
// when the opening is sunlit. mu = cosine of the sun on the plane of the opening (0.131 at 7.5 deg elevation).
// Add as: optCavitySun(..) * optAlbedo(comp) * E * mu / PI * (1 - shadow) .
fn optCavitySun(vis: f32, aspect: f32, comp: f32, mu: f32) -> vec3f {
  let optV = saturate(vis); let optA = clamp(aspect, 0.0, 6.0); let optM = saturate(mu);
  let optX = 1.00106 * optCavLoss(optV, optA, saturate(comp));
  let optG = 0.551706 + (-0.351323) * optM + (1.48243 * optM + (-0.298717)) * optA / (optA + 1.0);
  return optG * saturate(4.0 - 4.0 * optV) / (1.0 + optX * (1.0 + 0.5 * optX));
}

// Single-Gaussian standard deviation (m) that best matches how cm-scale relief is softened.
fn optDiffuseRadius(comp: f32) -> vec3f { return vec3f(0.00496726, 0.00501715, 0.00505127) / (1.0 + 0.530206 * saturate(comp)); }
// Three-Gaussian lateral diffusion kernel: sigma_i (m) and weight_i, i = 0..2. Weights sum to 1.
fn optGaussSigma(i: u32, comp: f32) -> vec3f {
  let optS = select(select(vec3f(0.0315937, 0.0325991, 0.0333084), vec3f(0.00496244, 0.00512036, 0.00523177), i == 1u), vec3f(0.000900297, 0.000928946, 0.000949158), i == 0u);
  return optS / (1.0 + 0.530206 * saturate(comp));
}
fn optGaussWeight(i: u32) -> vec3f { return vec3f(select(select(0.144028, 0.536652, i == 1u), 0.31932, i == 0u)); }
// Softened visibility across a sharp shadow edge. x = signed distance (m) from the edge, positive on the lit side.
fn optEdge(x: f32, comp: f32) -> vec3f {
  let optX = clamp(x, -0.5, 0.5) * (1.0 + 0.530206 * saturate(comp));
  return 0.31932 / (1.0 + exp2(clamp(optX * vec3f((-2727.99), (-2643.86), (-2587.56)), vec3f(-40.0), vec3f(40.0)))) + 0.536652 / (1.0 + exp2(clamp(optX * vec3f((-494.917), (-479.654), (-469.44)), vec3f(-40.0), vec3f(40.0)))) + 0.144028 / (1.0 + exp2(clamp(optX * vec3f((-77.737), (-75.3395), (-73.7352)), vec3f(-40.0), vec3f(40.0))));
}
`;

export const OPTICS_DIFFUSION = {
  weights: [0.3193, 0.5367, 0.144],
  sigma: [
    [0.0009003, 0.0009289, 0.0009492],
    [0.004962, 0.00512, 0.005232],
    [0.03159, 0.0326, 0.03331],
  ],
  compScale: 0.5302,
};

export const OPT_BOUNCE = /* wgsl */ `
fn snowCavity(V: f32, asp: f32, comp: f32, k: f32) -> vec3f {
  let a = max(asp, sqrt(1.0 / max(V, 0.03) - 1.0));
  let f = optCavity(V, a, comp);
  // k scales the extra optical path loss; loss per channel follows the fitted hue
  let loss = -log(max(f, vec3f(0.05)));
  return exp(-loss * (1.0 + 2.0 * k) - vec3f(1.0, 0.7, 0.4) * (1.0 - V) * 0.5 * k);
}
// Sunlight that has bounced and diffused through the walls of a cavity loses red on the way.
fn snowBounce(E: vec3f, comp: f32) -> vec3f {
  let t = optTrans(0.12, comp); return mix(E, vec3f(dot(E, vec3f(0.2126, 0.7152, 0.0722))), 0.5) * (t / max(t.b, 1e-4)) * 0.8;
}
// Share of ambient light left to screen-space occlusion; the cavity model already holds most of it.
fn snowAoShare(inCav: f32) -> f32 { return mix(0.8, 0.55, inCav) ; }
`;
