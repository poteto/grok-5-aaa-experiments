//
//
import { ALL } from './rig.js';
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
export const circOf = (k) => (2 * Math.PI * (ALL[k].w + ALL[k].h)) / 2;
export const SPLIT_F = 0.017,
  SPLIT_T = 0.018; //
export const capLen = (k) => (k === 0 ? 0.032 : 0.03);
/*                                                 */
export const capBack = (k) => (k === 0 ? 0.027 : 0.025);
//
const HALF = 0.48,
  THUMB_TURN = 0.24;

/*                                                                                                           */
export function digitPad(k, u, s) {
  const C = circOf(k),
    L = ALL[k].len,
    cl = capLen(k),
    cb = capBack(k),
    hc = C / 2;
  const w = u > hc ? u - C : u,
    v = hc - Math.abs(w),
    q = 1 - v / hc;
  const cap = s - (L - cl) - (cl - cb) * Math.min(1, q * 1.15) ** 2;
  let px = w - hc;
  px -= C * Math.round(px / C);
  if (k === 0) {
    px += THUMB_TURN * hc;
    px -= C * Math.round(px / C);
  }
  return Math.max(cap, Math.min(HALF * hc - Math.abs(px), s - (k === 0 ? 0.012 : 0.0)));
}
export const knuckleZ = (x) => 0.103 - 6.0 * (x - 0.012) * (x - 0.012);
//
const TH = { x: 0.085, z: 0.04, r: 0.062 };
export function palmPad(x, z) {
  return smin(smin(smin(z - 0.024 + 0.1 * x, x + 0.062, 0.012), knuckleZ(x) + 0.03 - z, 0.01), 0.07 - x, 0.012);
}

const f = (v) => (+v).toFixed(5);
export const padsWgsl = () => /* wgsl */ `
fn glv_smin(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
fn glv_box(p: vec2f, h: vec2f, r: f32) -> f32 { let q = abs(p) - h + r; return -(length(max(q, vec2f(0.0))) + min(max(q.x, q.y), 0.0) - r); }
//                                        
fn glv_stripX(thumb: bool, px: f32, circ: f32) -> f32 { let a = px + select(0.0, ${f(THUMB_TURN)} * circ * 0.5, thumb); return a - circ * round(a / circ); }
//                        
fn glv_digitPad(thumb: bool, v: f32, sx: f32, s: f32, ex: vec4f) -> vec2f {
  let hc = ex.w * 0.5; let q = 1.0 - v / hc;
  let cl = select(${f(capLen(1))}, ${f(capLen(0))}, thumb); let cb = select(${f(capBack(1))}, ${f(capBack(0))}, thumb);
  let e = min(1.0, q * 1.15);
  let cap = s - (ex.z - cl) - (cl - cb) * e * e;
  return vec2f(cap, min(${f(HALF)} * hc - abs(sx), s - select(0.0, 0.012, thumb)));
}
//                                                                                                                  
fn glv_palmPad(x: f32, z: f32) -> vec3f {
  let kz = 0.103 - 6.0 * (x - 0.012) * (x - 0.012);
  let outer = glv_smin(glv_smin(glv_smin(z - 0.024 + 0.10 * x, x + 0.062, 0.012), kz + 0.03 - z, 0.010), 0.07 - x, 0.012);
  let c2 = length(vec2f(x - ${f(TH.x)}, z - ${f(TH.z)})) - ${f(TH.r)};
  var c: f32;
  if (c2 > 0.0) {
    //                                                                                         
    let k = mix(0.30, 0.05, smoothstep(0.05, 0.10, z));
    c = z + k * x + 1.6 * x * x;
  } else {
    //                
    c = x * 0.93 - z * 0.36 + 0.003 * sin(z * 50.0);
  }
  return vec3f(outer, c, c2);
}
`;
