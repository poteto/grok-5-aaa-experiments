export const COMMON = /* wgsl */ `
struct Detail { color: vec3f, rough: f32, height: f32, cavity: f32, metal: f32, variance: f32 };
fn detailInit() -> Detail { return Detail(vec3f(1.0), 0.0, 0.0, 1.0, 0.0, 0.0); }
struct TxS { color: vec3f, rough: f32, slope: vec2f, cavity: f32, height: f32, variance: f32, metal: f32, shadow: f32, k: f32 };
fn tx_none() -> TxS { return TxS(vec3f(1.0), 0.0, vec2f(0.0), 1.0, 0.0, 0.0, 0.0, 1.0, 0.0); }
`;
