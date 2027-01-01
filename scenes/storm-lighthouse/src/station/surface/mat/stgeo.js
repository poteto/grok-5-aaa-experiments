import { GEO_WGSL } from '../../../stonefx/geology.js';

export default {
  name: 'stgeo',
  knobs: { stGeo: 1, stClay: 0, stDbg: 0, stGExp: 0.9 },
  build: () => ({ prep: true }),
  code: () =>
    GEO_WGSL +
    /* wgsl */ `
struct StRock {
  on: f32,     //
  //
  flow: f32,   //
  expo: f32,   //
  fresh: f32,  //
  wear: f32,   //
  cav: f32,    //
  key: f32,    //
  dmg: f32,    //
  turf: f32,   //
  sky: f32,    //
  q: vec3f,    //
  bed: StBed,
  //
  wet: f32,    //
  film: f32,   //
  filmR: f32,  //
  cover: f32,  //
  run: f32,    //
};
var<private> gRock: StRock;

fn stgeo_prep(I: MatIn) {
  gRock.on = 0.0;
  if (I.m != 0 || I.uv.x < 900.0 || su.stGeo < 0.5) { return; }
  gRock.on = 1.0;
  gRock.flow = saturate(I.uv.x - 1000.0); gRock.expo = saturate(I.uv.y);
  gRock.fresh = I.seed; gRock.wear = I.wear; gRock.cav = saturate(I.cav / 0.8);
  let t = I.tint * 0.5;
  gRock.key = mix(t.g, t.r, stKeySel(frame.keyDir.xyz)); gRock.turf = t.b; gRock.dmg = 0.4; gRock.sky = saturate((I.vao - 0.45) / 0.75);
  gRock.q = stGeo(I.P - gN * 0.12);
  gRock.bed = stBed(gRock.q.y);
  gRock.wet = 0.0; gRock.film = 0.0; gRock.filmR = 0.25; gRock.cover = 0.0; gRock.run = 0.0;
}

//
fn stgeo_mat(M: Mat, I: MatIn) -> Mat {
  if (gRock.on < 0.5) { return M; }
  let y = I.P.y; let E = 6.0 + 6.0 * gRock.expo;
  gRock.wet = saturate(0.6 + 0.4 * max(1.0 - smoothstep(E * 0.6, E * 1.6, y), gRock.flow));
  gRock.film = saturate(0.25 + 0.6 * gRock.wear + 0.4 * gRock.flow - 0.2 * gRock.dmg);
  gRock.filmR = mix(0.35, 0.18, gRock.wear);
  gRock.run = smoothstep(0.55, 0.9, gRock.flow) * (1.0 - smoothstep(8.0, 14.0, y));
  return M;
}

//
struct StLit { ind: vec3f, dir: vec3f, glaze: vec3f, wgt: vec3f };
fn stLight0(H: StLit, M: Mat, P: vec3f, N: vec3f, V: vec3f, aoS: f32) -> StLit { return H; }

//
fn stClay(N: vec3f, aoS: f32) -> vec3f {
  let L = stKey(frame.keyDir.xyz);
  let occ = mix(0.3, 1.0, saturate(gRock.sky / 0.7)) * mix(1.0, aoS, 0.5) * (1.0 - 0.4 * gRock.cav);
  return vec3f(0.14) * ((0.08 + 0.25 * saturate(N.y * 0.5 + 0.5)) * occ + 0.9 * saturate(dot(N, L)) * gRock.key) * su.stGExp;
}
fn stDebug(N: vec3f) -> vec3f {
  switch (i32(su.stDbg)) {
    case 1: { return vec3f(gRock.flow, gRock.expo, gRock.fresh); }
    case 2: { return vec3f(gRock.wear, gRock.cav, gRock.turf); }
    case 3: { return vec3f(gRock.key); }
    case 4: { return vec3f(gRock.sky); }
    case 5: { return vec3f(gRock.bed.tone, gRock.bed.hard, gRock.bed.warm); }
    case 6: { return N * 0.5 + 0.5; }
    case 7: { return vec3f(gRock.wet, gRock.film, gRock.run); }
    case 8: { let c = floor(gRock.q); return vec3f(fract((c.x + c.y + c.z) * 0.5) * 2.0 * 0.8 + 0.1); }
    case 10: { return vec3f(0.0, 4.0, 0.0); }
    default: { return vec3f(gRock.cover); }
  }
}
`,
};
