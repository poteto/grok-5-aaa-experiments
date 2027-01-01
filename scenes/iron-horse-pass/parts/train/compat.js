//
export const CORE = /* wgsl */ `
fn rlClip(p: vec3f) -> vec4f { return frame.viewProj * vec4f(p, 1.0); }
fn rlCam() -> vec3f { return frame.camPos.xyz; }
fn rlSunDir() -> vec3f { return frame.sunDir.xyz; }
fn rlSunE() -> vec3f { return frame.sunE.rgb; }
fn rlTime() -> f32 { return frameTime(); }
fn rlShadowClip(p: vec3f) -> vec4f { return shadowClip(p); }
fn rlSpec(n: vec3f, v: vec3f, l: vec3f, r: f32, f0: vec3f) -> vec3f { return ggxSpec(n, v, l, r, f0); }
fn rlDiffuseOnly() -> bool { return frame.tm.w > 0.5 && frame.tm.w < 1.5; }
fn rlNoGI() -> bool { return frame.tm.w > 1.5; }
`;
