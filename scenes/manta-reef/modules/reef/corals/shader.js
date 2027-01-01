export const SHADOW = `
@vertex fn vsShadow(@location(0) p: vec3f) -> @builtin(position) vec4f { return shadowView.viewProj * vec4f(p, 1.0); }`;
