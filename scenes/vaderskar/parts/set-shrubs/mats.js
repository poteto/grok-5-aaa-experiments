export const NEEDLE = 0,
  LEAF = 1,
  WOOD = 2,
  TWIG = 3,
  BLADE = 4,
  BUD = 5;
export const NKIND = 6;

export const MATS = [];
export const MAT = {};
function def(name, kind, o) {
  MAT[name] = MATS.length;
  MATS.push({
    name,
    kind,
    R: o.R,
    Y: o.Y || o.R,
    T: o.T || [0, 0, 0],
    Rb: o.Rb || o.R,
    rough: o.rough ?? 0.6,
    spec: o.spec ?? 0.03,
    wrap: o.wrap ?? 0.3,
    vary: o.vary ?? 1,
    sway: o.sway ?? 1,
    sheen: o.sheen ?? 0,
  });
}

def('juniper', NEEDLE, {
  R: [0.078, 0.102, 0.04],
  Y: [0.16, 0.185, 0.058],
  T: [0.085, 0.108, 0.024],
  rough: 0.72,
  spec: 0.02,
  wrap: 0.5,
  sway: 0.6,
});
def('juniperBlue', NEEDLE, {
  R: [0.07, 0.098, 0.044],
  Y: [0.142, 0.178, 0.062],
  T: [0.078, 0.108, 0.026],
  rough: 0.72,
  spec: 0.02,
  wrap: 0.5,
  sway: 0.6,
});
def('juniperOlive', NEEDLE, {
  R: [0.064, 0.094, 0.044],
  Y: [0.124, 0.164, 0.064],
  T: [0.066, 0.1, 0.028],
  rough: 0.72,
  spec: 0.02,
  wrap: 0.5,
  sway: 0.6,
});
def('juniperRust', NEEDLE, {
  R: [0.12, 0.072, 0.034],
  Y: [0.165, 0.105, 0.045],
  T: [0.07, 0.035, 0.008],
  rough: 0.8,
  spec: 0.015,
  wrap: 0.45,
  vary: 0.5,
  sway: 0.4,
});
def('heather', NEEDLE, {
  R: [0.06, 0.07, 0.03],
  Y: [0.105, 0.115, 0.04],
  T: [0.03, 0.035, 0.01],
  rough: 0.75,
  spec: 0.025,
  wrap: 0.45,
  sway: 0.5,
});
def('heatherBloom', NEEDLE, {
  R: [0.15, 0.085, 0.12],
  Y: [0.2, 0.11, 0.16],
  T: [0.06, 0.03, 0.05],
  rough: 0.8,
  spec: 0.02,
  wrap: 0.5,
  vary: 0.4,
  sway: 0.5,
});
def('crowberry', NEEDLE, {
  R: [0.045, 0.07, 0.025],
  Y: [0.1, 0.13, 0.035],
  T: [0.03, 0.04, 0.01],
  rough: 0.6,
  spec: 0.03,
  wrap: 0.45,
  sway: 0.4,
});

def('rose', LEAF, {
  R: [0.09, 0.14, 0.042],
  Rb: [0.12, 0.16, 0.075],
  Y: [0.15, 0.2, 0.05],
  T: [0.11, 0.165, 0.018],
  rough: 0.55,
  spec: 0.03,
  wrap: 0.25,
});
def('alder', LEAF, {
  R: [0.055, 0.09, 0.034],
  Rb: [0.085, 0.118, 0.06],
  Y: [0.095, 0.14, 0.04],
  T: [0.065, 0.105, 0.012],
  rough: 0.45,
  spec: 0.04,
  wrap: 0.15,
});
def('willow', LEAF, {
  R: [0.075, 0.105, 0.05],
  Rb: [0.12, 0.14, 0.095],
  Y: [0.115, 0.145, 0.055],
  T: [0.08, 0.115, 0.018],
  rough: 0.6,
  spec: 0.03,
  wrap: 0.15,
});
def('sloe', LEAF, {
  R: [0.07, 0.088, 0.04],
  Rb: [0.095, 0.11, 0.065],
  Y: [0.11, 0.125, 0.048],
  T: [0.07, 0.09, 0.015],
  rough: 0.6,
  spec: 0.03,
  wrap: 0.15,
});
def('bramble', LEAF, {
  R: [0.1, 0.155, 0.04],
  Rb: [0.12, 0.165, 0.07],
  Y: [0.17, 0.22, 0.05],
  T: [0.12, 0.18, 0.02],
  rough: 0.55,
  spec: 0.03,
  wrap: 0.25,
});
def('scrub', LEAF, {
  R: [0.092, 0.105, 0.055],
  Rb: [0.11, 0.12, 0.075],
  Y: [0.135, 0.15, 0.065],
  T: [0.07, 0.085, 0.02],
  rough: 0.7,
  spec: 0.025,
  wrap: 0.25,
});
def('dryleaf', LEAF, {
  R: [0.16, 0.11, 0.05],
  Rb: [0.17, 0.12, 0.06],
  Y: [0.2, 0.16, 0.05],
  T: [0.1, 0.06, 0.015],
  rough: 0.8,
  spec: 0.02,
  wrap: 0.15,
  vary: 0.5,
});
def('petal', LEAF, {
  R: [0.55, 0.4, 0.44],
  Rb: [0.55, 0.42, 0.45],
  Y: [0.62, 0.52, 0.52],
  T: [0.25, 0.15, 0.17],
  rough: 0.7,
  spec: 0.02,
  wrap: 0.3,
  vary: 0.2,
});

def('bark', WOOD, { R: [0.105, 0.085, 0.07], Y: [0.16, 0.145, 0.13], rough: 0.85, spec: 0.025, wrap: 0, sway: 0.5 });
def('deadwood', WOOD, { R: [0.17, 0.16, 0.145], Y: [0.25, 0.24, 0.22], rough: 0.85, spec: 0.025, wrap: 0, sway: 0.3 });
def('twig', TWIG, { R: [0.11, 0.075, 0.055], Y: [0.15, 0.11, 0.08], rough: 0.8, spec: 0.025, wrap: 0.1, sway: 0.8 });
def('deadtwig', TWIG, { R: [0.15, 0.14, 0.128], Y: [0.23, 0.22, 0.2], rough: 0.85, spec: 0.025, wrap: 0.1, sway: 0.4 });
def('cane', TWIG, { R: [0.1, 0.075, 0.05], Y: [0.12, 0.12, 0.05], rough: 0.7, spec: 0.03, wrap: 0.1, sway: 1 });

def('straw', BLADE, {
  R: [0.24, 0.19, 0.1],
  Y: [0.34, 0.28, 0.15],
  T: [0.14, 0.1, 0.035],
  rough: 0.7,
  spec: 0.03,
  wrap: 0.3,
  vary: 0.6,
  sway: 1.6,
});
def('grass', BLADE, {
  R: [0.075, 0.12, 0.035],
  Y: [0.14, 0.17, 0.05],
  T: [0.09, 0.14, 0.015],
  rough: 0.6,
  spec: 0.03,
  wrap: 0.3,
  vary: 0.8,
  sway: 1.6,
});

def('berry', BUD, {
  R: [0.07, 0.09, 0.14],
  Y: [0.14, 0.18, 0.1],
  rough: 0.5,
  spec: 0.04,
  wrap: 0.3,
  vary: 0.2,
  sway: 0.6,
});
def('hip', BUD, {
  R: [0.3, 0.06, 0.02],
  Y: [0.3, 0.14, 0.03],
  T: [0.1, 0.02, 0.0],
  rough: 0.4,
  spec: 0.04,
  wrap: 0.3,
  vary: 0.2,
});

def('jun2Shore', NEEDLE, {
  R: [0.05, 0.069, 0.033],
  Y: [0.089, 0.114, 0.048],
  T: [0.048, 0.066, 0.019],
  rough: 0.75,
  spec: 0.018,
  wrap: 0.4,
  sway: 0.6,
});
def('jun2Rust', NEEDLE, {
  R: [0.115, 0.082, 0.05],
  Y: [0.15, 0.108, 0.062],
  T: [0.06, 0.035, 0.012],
  rough: 0.8,
  spec: 0.015,
  wrap: 0.45,
  vary: 0.5,
  sway: 0.4,
});
def('bark2', WOOD, { R: [0.15, 0.138, 0.125], Y: [0.21, 0.198, 0.182], rough: 0.85, spec: 0.025, wrap: 0, sway: 0.5 });
def('twig2', TWIG, { R: [0.13, 0.112, 0.098], Y: [0.18, 0.16, 0.14], rough: 0.8, spec: 0.025, wrap: 0.1, sway: 0.8 });
def('jun2Chapel', NEEDLE, {
  R: [0.062, 0.094, 0.042],
  Y: [0.116, 0.158, 0.06],
  T: [0.062, 0.098, 0.026],
  rough: 0.74,
  spec: 0.02,
  wrap: 0.48,
  sway: 0.6,
});
def('bramble2', LEAF, {
  R: [0.09, 0.148, 0.044],
  Rb: [0.112, 0.158, 0.076],
  Y: [0.15, 0.205, 0.054],
  T: [0.1, 0.165, 0.022],
  rough: 0.55,
  spec: 0.03,
  wrap: 0.25,
});
def('brambleAged', LEAF, {
  R: [0.12, 0.14, 0.04],
  Rb: [0.13, 0.15, 0.07],
  Y: [0.165, 0.175, 0.046],
  T: [0.12, 0.13, 0.018],
  rough: 0.6,
  spec: 0.03,
  wrap: 0.25,
  vary: 0.8,
});
