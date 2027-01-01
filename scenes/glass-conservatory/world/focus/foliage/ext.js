import * as J7 from './j7/ext.js';
export const FOL = [
  [1, 1, 0.8, 0.6],
  [1, 0, 1, 0.03],
  [1.4, 0, 0.55, 3],
  [0.8, 0.45, 0.8, 0],
];
export const WGSL =
  J7.WGSL +
  `
fn folKA() -> vec4f { return F.ext[16]; }
fn folKB() -> vec4f { return F.ext[17]; }
fn folKC() -> vec4f { return F.ext[18]; }
fn folKD() -> vec4f { return F.ext[19]; }

var<private> folSpec: vec4f = vec4f(1.0, 0.0, 0.0, 0.0);
var<private> folTilt: vec2f = vec2f(0.0);
var<private> folN: vec3f = vec3f(0.0);
`;
export function bindings(device) {
  return J7.bindings(device);
}
export function write(put, r, cam, t) {
  const K = globalThis.folK || FOL;
  for (let i = 0; i < K.length; i++) put(i, K[i]);
}
