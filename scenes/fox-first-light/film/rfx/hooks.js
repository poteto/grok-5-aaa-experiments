export const BARK_IO = /* wgsl */ `
// what the host has at this pixel. tn is added to the normal as T*tn.x + B*tn.y (so tn = -slope).
struct TxHost { alb: vec3f, ao: f32, rough: f32, vis: f32, shade: f32, snow: f32, frost: f32, h: f32, foot: f32, lt: vec3f, vt: vec3f, hag: f32, dead: f32, wp: vec3f, soft: vec3f };
// soft: alb with the fine contrast of the host's grown texture taken out (same space as alb).
struct TxOut { alb: vec3f, ao: f32, rough: f32, vis: f32, shade: f32, tn: vec2f, hostN: f32 };
// hostN scales the host's normal-map detail (default 1, 0 removes it).
fn tx_out(h: TxHost) -> TxOut { return TxOut(h.alb, h.ao, h.rough, h.vis, h.shade, vec2f(0.0), 1.0); }
`;
export const SNOW_IO = /* wgsl */ `
// gDet, gDetSoft, gLm, gb0 are slopes (dh/dx, dh/dz). keep 1 on open snow. dist01 1 on disturbed snow.
// the snow's own relief (film/rsnow/shade.js): bw weight 0..1; bd = (sun deviation about -1..1, light through crests, sky deviation, convexity + on crests);
// bf = the snow's fine grain (sun, sky deviation); lane = metres from the fox's path.
struct TxSnow { gDet: vec2f, gDetSoft: vec2f, gLm: vec2f, gb0: vec2f, lvis: f32, keep: f32, dist01: f32, foot: f32, l: vec3f, v: vec3f, p: vec2f, aux: vec4f, bw: f32, bd: vec4f, bf: vec2f, lane: f32, px: f32 };
// px: analytic pixel size in metres, dist * 2 / frame height / abs(frame.proj[1][1]). foot is built from px and the broad ground slope, so it does not jump between mesh cells.
// gain multiplies ambient at the end, sunGain multiplies sunlight at the end (after the snow's relief).
// fine scales the snow's fine grain, so yours can replace it.
struct TxSnowOut { gDet: vec2f, gDetSoft: vec2f, lvis: f32, gain: f32, sunGain: f32, fine: f32 };
fn tx_snow_out(h: TxSnow) -> TxSnowOut { return TxSnowOut(h.gDet, h.gDetSoft, h.lvis, 1.0, 1.0, 1.0); }
`;
