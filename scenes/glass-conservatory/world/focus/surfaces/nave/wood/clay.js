import { insert, lib } from './common.js';

const FIRE = [
  [0.27, 0.115, 0.062],
  [0.2, 0.09, 0.055],
  [0.3, 0.165, 0.105],
  [0.15, 0.072, 0.05],
  [0.25, 0.14, 0.095],
  [0.185, 0.105, 0.072],
  [0.31, 0.135, 0.07],
  [0.135, 0.075, 0.058],
];

const HIST = [
  [
    [0.06, 0.5, 0.0, 0.0],
    [0.05, 0.1, 0.2, 0.0],
  ],
  [
    [1.0, 0.82, 0.0, 0.05],
    [0.05, 0.0, 0.8, 0.3],
  ],
  [
    [0.95, 0.45, 0.15, 0.1],
    [0.2, 0.3, 0.6, 0.2],
  ],
  [
    [0.5, 0.7, 0.8, 0.05],
    [0.1, 0.2, 0.4, 0.0],
  ],
  [
    [0.25, 0.6, 0.0, 1.0],
    [0.1, 0.1, 0.7, 0.3],
  ],
  [
    [0.4, 0.5, 0.0, 0.15],
    [0.8, 0.4, 1.0, 0.5],
  ],
  [
    [0.25, 0.4, 0.0, 0.0],
    [0.25, 1.0, 0.5, 0.1],
  ],
  [
    [0.6, 0.6, 0.25, 0.45],
    [0.4, 0.4, 0.8, 0.5],
  ],
];
const v = (a) => `vec${a.length}f(${a.map((x) => x.toFixed(3)).join(', ')})`;

export function clay(m, T, K) {
  const CL = T.naveWoodClay;
  const help =
    lib(K) +
    /* wgsl */ `
var<private> srfNaveWoodMoss: f32;
const srfNaveWoodFire = array<vec3f, 8>(${FIRE.map(v).join(', ')});
const srfNaveWoodH1 = array<vec4f, 8>(${HIST.map((h) => v(h[0])).join(', ')});
const srfNaveWoodH2 = array<vec4f, 8>(${HIST.map((h) => v(h[1])).join(', ')});
`;
  const body = /* wgsl */ `
srfNaveWoodMoss = 1.0;
let nf = bsFrame(si);
let kC = srfNaveWoodS(2);
if (nf.fp > 0.0 && kC > 0.0 && gVary.x < -4.0) {
  let k1 = saturate(kC); let more = srfNaveWoodD(6) + (kC - k1);
  let rel = max(srfNaveWoodS(5), 0.0);
  let ca = floor((-gVary.xz - 7.0) / 4.0); let fa = -gVary.xz - 8.0 - ca * 4.0;
  let code = i32(ca.x); let hist = clamp(code / 8, 0, 7); let fire = code % 8;
  let t = saturate(fa.x); let d = vec2f(gVary.y, fa.y - 1.5);
  let pk = floor((gVary.w + 0.5) / 4.0); let hc = floor(pk / 64.0); let H = hc * 0.01;
  let R = (pk - hc * 64.0) * 0.01; let rs = gVary.w - pk * 4.0;
  let sd = hash33(vec3f(ca.y * 1.37, f32(code) * 0.71, hc));
  let h1 = srfNaveWoodH1[hist]; let h2 = srfNaveWoodH2[hist];
  let rad = length(d); let dir = d / max(rad, 1e-4);
  let ang = atan2(d.y, d.x);
  let facing = dot(si.n.xz, dir);
  let inner = 1.0 - smoothstep(-0.3, 0.0, facing);
  let fp = nf.fp; let far = smoothstep(0.004, 0.015, fp);
  let circ = 6.2832 * R; let reps = max(1.0, round(circ / 0.45)); let ts = circ / reps;
  let q = vec2f(ang / 6.2832 * reps, t * H / ts) + sd.xy;
  let lod = log2(max(fp / ts * 1024.0, 1.0));
  let cm = srfLod(q, ${CL + 1}, lod); let chh = srfLod(q, ${CL}, lod);
  let cm2 = srfLod(q * 2.0 + 0.37, ${CL + 1}, lod + 1.0);
  let w = 0.03 + fp / ts * 8.0;
  let ring = srfNaveWoodN(dir * 0.35 + sd.yz * 3.0 + vec2f(0.0, t * 0.3));
  let side = vec2f(cos(sd.z * 6.2832), sin(sd.z * 6.2832));
  let one = dot(dir, side);

  var c = srfNaveWoodFire[fire] * 1.15 * (1.0 + (cm.b - 0.5) * 1.4 + (cm2.b - 0.5) * 0.8);
  c = mix(c, vec3f(luma(c)) * vec3f(1.15, 0.97, 0.85) * 1.1, h2.w * 0.5);
  let flash = smoothstep(0.1, 0.9, one + ring.x * 1.2 + (t - 0.5) * 0.6) * h2.y;
  c *= mix(vec3f(1.0), vec3f(0.55, 0.5, 0.52), flash);
  c *= clamp(0.75 + 0.25 * luma(si.col.rgb) / 0.12, 0.8, 1.15);

  let jit = (sd.x - 0.5) * 0.2;
  let tt = t + ring.y * 0.35 + (cm.g - 0.5) * 0.12;
  let wl = h1.z * (0.85 + 0.25 * sd.y);
  let wfront = wl - tt + (cm.g - 0.5) * 0.1;
  let wetk = smoothstep(-0.06, 0.08, wfront) * step(0.01, h1.z);
  let sl = h1.y + jit;
  var sz: f32;
  if (hist == 1) {
    sz = (0.86 - 0.5 * smoothstep(sl - 0.25, sl + 0.1, tt)) * (0.8 + 0.2 * smoothstep(0.0, 0.15, tt));
  }
  else if (hist == 3) { sz = srfNaveWoodBell((tt - wl - 0.07) / 0.06); }
  else if (hist == 2) {
    sz = srfNaveWoodBell((tt - sl) / 0.16) + 0.7 * srfNaveWoodBell((tt - sl + 0.25) / 0.07) + 0.6 * srfNaveWoodBell((tt - 0.77) / 0.05);
  }
  else { sz = (1.0 - smoothstep(sl - 0.25, sl + 0.1, tt)) * 0.8 + 0.6 * srfNaveWoodBell((tt - 0.77) / 0.05); }
  sz = saturate(sz * h1.x * (1.0 + more * 0.4) * (0.95 + 0.2 * one + ring.z));
  let urn = step(0.26, R);
  let big = srfNaveWoodN(dir * 0.9 + sd.xy * 5.0 + vec2f(t * 1.1, -t * 0.8));
  let cu = srfLod(q * 0.5 + vec2f(0.21, 0.4), ${CL + 1}, max(lod - 1.0, 0.0));
  let patches = smoothstep(0.38, 0.62, 0.5 + big.x * 1.6 + (0.5 - cu.r) * 0.7);
  sz = mix(sz, sz * (0.12 + 0.62 * patches) * (1.0 - 0.6 * smoothstep(0.5, 0.75, tt)), urn);
  let order = saturate(mix(cm.r, cm2.r, 0.4) + (0.5 - chh.z) * 0.3);
  let salt = srfNaveWoodCov(order, sz, w * 4.0) * (1.0 - wetk * 0.8) * (0.7 + 0.3 * saturate((sz - order) * 4.0 + 0.3));
  let haze = saturate(sz * 1.5 - 0.1) * mix(0.45, 0.25, urn);
  let saltc = mix(vec3f(0.60, 0.555, 0.49), c * 2.0, mix(0.14, 0.35, urn)) * (0.8 + 0.4 * cm2.b) * (0.85 + 0.25 * (1.0 - cm.r));
  c = mix(c, saltc, saturate(salt * mix(0.92, 0.72, urn) + haze * (1.0 - wetk)));
  let gz = h2.x * (0.35 + 0.65 * (1.0 - smoothstep(0.0, 0.5, tt)) + 0.4 * smoothstep(0.85, 1.0, tt));
  let grime = srfNaveWoodCov(cm2.g * 0.6 + cm.g * 0.4, gz * 0.8, w * 2.0);
  c = mix(c, c * vec3f(0.5, 0.47, 0.45), grime * 0.8);
  c = mix(c, wetAlbedo(c, 0.8) * vec3f(1.0, 0.88, 0.85), wetk);
  let az = h1.w * (1.0 + more * 0.4) * saturate(select(0.75 - 0.5 * one, 0.95 - 0.25 * one, hist == 4) + ring.w * 1.2) * (1.0 - 0.55 * smoothstep(0.45, 1.15, tt));
  let ao2 = mix(cm.g, cm2.g, 0.4);
  let alg = srfNaveWoodCov(ao2, saturate(az * 1.15), w * 5.0) * (0.65 + 0.35 * saturate((az * 1.2 - ao2) * 3.0));
  let algc = mix(vec3f(0.065, 0.095, 0.035), vec3f(0.135, 0.17, 0.07), saturate(cm2.b * 3.0 - 1.0));
  c = mix(c, c * vec3f(0.6, 0.7, 0.45), saturate(az * 1.5) * 0.5);
  c = mix(c, algc, alg * 0.9);

  let chip = smoothstep(0.45, 0.6, rs + (cm2.r - 0.5) * 0.25) * step(0.05, rs);
  let chipE = srfNaveWoodBell((rs - 0.42) / 0.08) * step(0.05, rs);
  c = mix(c, srfNaveWoodFire[fire] * vec3f(1.3, 1.25, 1.2) * (1.0 + (cm2.b - 0.5) * 2.0), chip);
  c *= 1.0 - 0.3 * chipE * (1.0 - chip);
  c = mix(c, mix(c, vec3f(0.09, 0.065, 0.048), 0.45 + 0.3 * grime), inner);

  alb = mix(alb, c, k1);
  let r0 = 0.85 + salt * 0.1 - wetk * 0.35 - alg * 0.1;
  rough = mix(rough, r0, k1);
  wet = mix(wet, wet * 0.3, k1);
  let T3 = vec3f(-dir.y, 0.0, dir.x);
  let sg = (chh.xy - 0.5) * 2.0 * rel * (1.0 - 0.5 * far);
  let e1 = srfLod(q + vec2f(0.004, 0.0), ${CL + 1}, lod); let e2 = srfLod(q + vec2f(0.0, 0.004), ${CL + 1}, lod);
  let crust = vec2f(e1.r - cm.r, e2.r - cm.r) * 2.5 * saturate(sz * 2.0) * rel * (1.0 - far);
  let g = sg + clamp(crust, vec2f(-0.5), vec2f(0.5));
  n = norm_safe(mix(n, srfNaveWoodTilt(si.n, si.n, T3 * g.x + vec3f(0.0, g.y, 0.0) - vec3f(0.0, -0.5, 0.0) * chip), k1));
  ao = mix(ao, saturate(1.0 + (chh.w - 0.56) * 0.8 - 0.2 * chip), k1);
  s.model = vec4f(chh.z, chh.w, salt, 0.0);
  srfNaveWoodMoss = 1.0 - k1;
}`;
  return insert(m, body, help, '', 'srfNaveWoodMoss');
}
