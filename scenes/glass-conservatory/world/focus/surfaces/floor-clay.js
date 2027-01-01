import { W, pathX } from '../../gen/arch-wing-plan.js';

const f6 = (v) => (+v).toFixed(6);
const OZ = (W.z0 + W.zt) / 2,
  OX = pathX(OZ),
  U = 0.115;

export const CLAY_HELP = /* wgsl */ `
const srfFloorClayO = vec2f(${f6(OX)}, ${f6(OZ)});
const srfFloorClayU = ${f6(U)};
fn srfFloorClayG(p: vec2f) -> vec2f { return vec2f(p.x + p.y, p.y - p.x) * 0.70710678; }
struct SrfClay { id: vec2f, l: vec2f, e: vec2f, dir: f32 };

fn srfFloorClay(p: vec2f) -> SrfClay {
  let g = srfFloorClayG(p - srfFloorClayO) / srfFloorClayU; let c = floor(g); let d = c.x - c.y;
  let m = d - 4.0 * floor(d / 4.0);
  var o: SrfClay; o.dir = step(1.5, m);
  o.id = c - vec2f(select(0.0, 1.0, m > 0.5 && m < 1.5), select(0.0, 1.0, m > 1.5 && m < 2.5));
  let q = (g - o.id) * srfFloorClayU;
  o.l = select(q, q.yx, o.dir > 0.5);
  o.e = min(o.l, vec2f(2.0, 1.0) * srfFloorClayU - o.l);
  return o;
}
`;

export const clayBody = (L) => /* wgsl */ `
var fsInd = 0.0; var fsSp = 0.0;
let fcK = srfFloorK(k) * clay * (1.0 - saturate(srfD(2))) * (1.0 - smoothstep(0.03, 0.06, si.wp.y));
let fcDx = dpdx(si.wp.xz); let fcDy = dpdy(si.wp.xz);
if (fcK > 0.0) {
  let P = srfFloorClay(si.wp.xz);
  let vert = P.dir > 0.5;
  let gx = srfFloorClayG(fcDx); let gy = srfFloorClayG(fcDy);
  let lx = select(gx, gx.yx, vert); let ly = select(gy, gy.yx, vert);
  let fpl = abs(lx) + abs(ly);
  let hA = hash33(vec3f(P.id, 3.0)); let hB = hash33(vec3f(P.id, 17.0));
  let sc = vec2f(0.6, 0.75);
  let tp = P.l * sc + hB.xy * 3.7;
  let ch = srfFloorAniso(tp, ${L}, lx * sc, ly * sc);
  let cm = srfFloorAniso(tp, ${L + 1}, lx * sc, ly * sc);
  let e = max(0.005, min(length(lx), length(ly)) * 1.5);
  let lod = log2(max(e * 650.0, 1.0));
  let h0 = srfLod(tp, ${L}, lod).z;
  let gl = vec2f(srfLod(tp + vec2f(e * sc.x, 0.0), ${L}, lod).z - h0, srfLod(tp + vec2f(0.0, e * sc.y), ${L}, lod).z - h0) * 6.0;
  let top = smoothstep(0.5, 0.8, si.n.y);
  let fp = f.fp;
  let far = smoothstep(0.003, 0.02, fp);
  let reach = 1.0 - smoothstep(0.05, 0.14, fp);
  let keep = 1.0 - smoothstep(0.05, 0.16, fp);
  let dryK = 1.0 - 0.3 * pool;
  let nzA = tnoise4(si.wp.xz * 0.45 + 0.61) - 0.5;
  let nzB = tnoise4(si.wp.xz * 1.7 + 0.13) - 0.5;
  let walkK = saturate((si.extra.x - 0.15) / 0.65);
  let wearP = smoothstep(-0.05, 0.2, nzA.x * 1.6 + nzB.y * 0.6 + (hA.z - 0.5) * 0.25 + (walkK - 0.3) * 0.3);
  let soilP = smoothstep(0.02, 0.25, nzA.z * 1.6 + nzB.x * 0.7 + (hB.z - 0.5) * 0.2 - (cm.g - 0.5) * 0.6 - (walkK - 0.3) * 0.25);
  let amt = fcK * top * reach * (0.75 + 0.5 * hB.z) * (1.0 - 0.4 * wearP) * (0.8 + 0.6 * far);
  var c = s.albedo * clamp(1.0 + ((cm.r - 0.5) * 1.5 + (cm.g - 0.5) * 1.0) * amt * dryK, 0.5, 1.6);
  let sv = fcK * keep * dryK;
  c *= (1.0 + (hA.x - 0.5) * 0.6 * sv) * (1.0 + vec3f(0.12, 0.0, -0.12) * (hA.y - 0.5) * sv);
  let pk = min(fcK, 1.3) * dryK;
  c = mix(c, mix(c, vec3f(luma(c)), 0.35) * 1.3, wearP * pk * 0.8);
  c = mix(c, c * vec3f(0.7, 0.71, 0.68), soilP * pk * 0.8);
  let jw = vec2f(0.0095) + (cm.r - 0.5) * 0.006;
  let fw = max(fpl * 0.45, vec2f(0.0015));
  let j2 = (1.0 - smoothstep(jw - fw, jw + fw, P.e)) * sqrt(min(jw / max(fw, jw), vec2f(1.0))) * (1.0 - smoothstep(vec2f(0.04), vec2f(0.1), fpl));
  let joint = max(j2.x, j2.y) * saturate(0.8 + nzB.z * 1.5 + (hA.z - 0.5) * 0.5);
  c *= 1.0 - 0.5 * joint * min(fcK, 1.3) * (1.0 - 0.2 * pool);
  s.albedo = c * (1.0 + vec3f(0.28, 0.25, 0.31) * fcK);
  let rel = amt * (1.0 - pool);
  let tl = gl * 0.22 * rel + (hB.xy - 0.5) * 0.09 * fcK * top * keep * (1.0 - pool);
  let tg = select(tl, tl.yx, vert);
  let tw = vec2f(tg.x - tg.y, tg.x + tg.y) * 0.70710678;
  s.n = norm_safe(s.n - vec3f(tw.x, 0.0, tw.y));
  s.roughness = clamp(s.roughness + ((ch.z - 0.5) * 0.35 + (cm.g - 0.5) * 0.3) * rel + ((hA.z - 0.5) * 0.12 - 0.04 * wearP + 0.08 * soilP) * fcK * (1.0 - pool), min(s.roughness, 0.25), 1.0);
  let lit = clamp(dot(tw, vec2f(0.6, 0.8)) * 3.0, -1.0, 1.0);
  fsInd = clamp((cm.g - 0.5) * 0.8 * rel + lit * 0.25 - 0.2 * joint * min(fcK, 1.3), -0.5, 0.5);
  fsSp = clamp((-(ch.z - 0.5) * 1.4 - (cm.g - 0.5) * 1.0) * rel + ((hB.x - 0.5) * 0.6 - 0.3 * soilP - 0.4 * joint) * fcK * (1.0 - 0.6 * pool), -0.7, 0.6);
}
`;
