export const STUB = `
var<private> clodK: f32; var<private> clodF: f32; var<private> clodSunk: f32;
fn clodMatP(P: vec3f) -> vec3f { return P; }
fn clodSlope() -> vec4f { return vec4f(0.0); }
fn clodSurf() -> vec2f { return vec2f(1.0, 0.0); }
fn clodBend(N: vec3f, V: vec3f) -> vec3f { return N; } var<private> clodOn: f32; struct ClodStub { P: vec3f, cover: f32 }; var<private> clodI: ClodStub;
fn clodOpen(g: vec4f, uv: vec2f, q: vec2i, P: vec3f, fpx: f32) -> vec2f { return uv; }
fn clodLight(o: StLit, M: Mat, V: vec3f) -> StLit { return o; }
fn clodClay(N0: vec3f, aoS: f32) -> vec3f { return stClay(N0, aoS); }
fn clodDebug(c: vec3f, N: vec3f) -> vec3f { return c; }
`;
