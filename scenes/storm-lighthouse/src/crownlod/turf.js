export default {
  name: 'turf',
  none: true,
  wgsl: `
fn turfCover(I: LodIn) -> f32 { return 0.0; }
fn turfH(I: LodIn) -> f32 { return 0.0; }
fn turfS(I: LodIn, L: vec3f) -> LodOut { return lodNone(I); }
fn tfTrim() -> f32 { return 1.0; }
`,
};
