import { WL } from './read.js';
import { ARC } from './seams.js';

export const KNOBS = {
  gain: 0.9,
  level: 1.0,
  spec: 1.0,
  sheen: 1.5,
  seam: 1.05,
  form: 0.0,
  vary: 0.75,
  sat: 0.78,
  warm: 0.0,
  rim: 1.0,
  vein: 1.0,
  bump: 1.1,
  bay: 1.0,
  wide: 1.1,
  trans: 0.7,
  lift: 0.0,
};
const NAMES = Object.keys(KNOBS);
const f = (v) => (+v).toFixed(5);

const CODE = /* wgsl */ `
fn heirLilySeam(e: vec4f, w: vec2f) -> f32 {
  if (e.z < 1.0) { return e.w; }
  let c = u32(e.z);
  var o = vec2f(f32(c & 511u), f32((c >> 9u) & 511u)) * ${f(ARC.period / ARC.steps)} - w;
  o -= ${f(ARC.period)} * round(o / ${f(ARC.period)});
  return length(o) - (${f(ARC.r0)} + ${f(ARC.dr)} * f32(c >> 18u)) + e.w;
}

fn heirLilySky(R: vec3f, k: f32) -> f32 {
  let a = vec4f(dot(R, vec3f(-0.20, 0.42, 0.885)), dot(R, vec3f(-0.50, 0.30, 0.812)), dot(R, vec3f(0.12, 0.40, -0.909)), dot(R, vec3f(-0.22, 0.30, -0.928)));
  let e = exp((a - 1.0) * k);
  return max(max(e.x, e.y * 0.8), max(e.z, e.w * 0.8));
}

fn heirLilySurface(si: SurfaceIn, ux: vec2f, uy: vec2f, wx: vec3f, wy: vec3f) -> Surface {
  var s = defaultSurface(si);
  let K0 = heirLilyK(0); let K1 = heirLilyK(1); let K2 = heirLilyK(2); let K3 = heirLilyK(3);
  let wear = si.extra.x - 7.0;
  let ci = u32(max(-si.extra.y - 2.0, 0.0));
  let rnd = (f32(ci & 127u) + 0.5) / 128.0;
  let gloss = f32((ci >> 7u) & 7u) / 7.0; let wetK = f32((ci >> 10u) & 1u); let upK = f32((ci >> 11u) & 1u);
  let gap = f32((ci >> 12u) & 15u) / 40.0; let tone = f32((ci >> 16u) & 31u) / 15.5 - 1.0;
  let oldK = f32((ci >> 21u) & 1u);
  let H = fract(rnd * vec4f(13.73, 29.31, 3.917, 43.17) + vec4f(0.1, 0.37, 0.71, 0.53));
  let p = si.uv; let r = length(p); let o = vec2f(rnd * 7.1, rnd * 3.3);
  let A = tnoise4(p * 0.16 + o);
  let B = textureSampleGrad(matTex0, repSamp, p * 0.9 + o.yx, ux * 0.9, uy * 0.9);
  let la = length(ux); let lb = length(uy);
  let fs = max(max(la, lb) * 0.4, min(la, lb));
  let dw = max(length(wx), length(wy));
  let h = si.wp.y - (${f(WL)});
  let nz = clamp((A.r - 0.5) * 3.0, -1.0, 1.0);

  let sd = heirLilySeam(si.extra, si.wp.xz);
  let aa = clamp(dw * 0.5, 0.002, 0.015);
  let sw = max(K3.y, 0.2);
  let core = 1.0 - smoothstep(0.006 * sw - aa, 0.026 * sw + aa, sd);
  let soft = 1.0 - smoothstep(0.0, min(0.085 * sw, 0.16), sd);
  let occ = saturate((core * 0.65 + soft * 0.0) * K1.x);

  var alb = max(si.col.rgb, vec3f(0.002));
  alb = max(mix(vec3f(luma(alb)), alb, K1.w), vec3f(0.001)) * exp2(K2.x * vec3f(0.3, 0.0, -0.3));
  let bay = mix(K3.x, 1.0, smoothstep(-1.3, -0.7, si.wp.z));
  let gain = K0.x * bay;
  s.ao = 0.85; s.specular = 0.46; s.transFwd = 0.2;
  folSpec = vec4f(1.0, 0.3, 0.0, 0.0);
  folN = si.n;

  if (wear > 0.93 || !si.front) {
    s.albedo = select(mix(alb, vec3f(0.055, 0.042, 0.028), 0.5), alb, wear > 0.93) * gain;
    s.roughness = 0.7;
    s.transmission = max(select(s.albedo * vec3f(1.2, 1.2, 0.6) * 0.4 * K3.z, vec3f(1e-3), wear > 0.93), vec3f(1e-4));
    s.model = vec4f(0.0, -0.6, 0.6, 10.0);
    s.aux = vec4f(K0.z * 0.5, clamp(K0.y * (1.0 - 0.5 * occ) - 1.0, -0.95, 1.5), 0.5, 1.0);
    return s;
  }

  alb *= (1.0 + nz * 0.05 + (B.g - 0.5) * 0.08) * mix(vec3f(0.97, 0.98, 1.0), vec3f(1.03, 1.02, 0.99), smoothstep(0.1, 0.9, r));

  let ang = atan2(p.x, p.y);
  let nv = 17.0 + floor(H.x * 5.0);
  let side = select(-1.0, 1.0, p.x >= 0.0);
  let q = (ang / TAU + 0.5) * nv + rnd * 3.0 + side * r * r * 1.1 + nz * 0.25;
  let fq = fract(q) - 0.5;
  let dv = abs(abs(fq) - 0.25 * smoothstep(0.55, 0.95, r)) * TAU * max(r, 0.05) / nv;
  let vw = mix(0.011, 0.006, r);
  let va = max(fs, 0.003);
  let vs = 0.35 + 0.65 * fract(sin(floor(q) * 12.9898 + rnd * 78.2) * 437.585);
  let vein = (1.0 - smoothstep(vw, vw + va * 1.5, dv)) * saturate(vw * 2.5 / va) * smoothstep(0.12, 0.4, r) * (1.0 - smoothstep(0.55, 0.9, r)) * vs;
  alb *= 1.0 + vec3f(0.11, 0.10, 0.07) * saturate(vein * K2.z * mix(0.6, 1.1, H.y));

  var yel = 0.0;
  if (oldK > 0.5) {
    let oa = H.z * TAU;
    let yq = r * 0.75 + dot(p, vec2f(cos(oa), sin(oa))) * 0.6 + (A.g - 0.5) * 0.9 + (B.r - 0.5) * 0.12;
    yel = smoothstep(0.75, 1.0, yq);
    alb = mix(alb, vec3f(0.066, 0.064, 0.020), yel * 0.65);
    alb = mix(alb, vec3f(0.048, 0.034, 0.020), smoothstep(1.25, 1.4, yq) * 0.8);
  }

  let edge = min(1.0 - r, max(PI - gap * 0.5 - abs(ang), 0.0) * r + 0.015);
  let ew = max(0.04, fs * 1.5);
  let rim = saturate((1.0 - smoothstep(0.0, ew, edge)) * saturate(0.07 / ew) * K2.y);
  alb *= mix(vec3f(1.0), mix(vec3f(0.8, 0.8, 0.8), vec3f(1.0, 0.74, 0.74), H.z), rim);

  let spot = smoothstep(0.0, 0.04, B.b * 0.7 + (A.b - 0.5) * 0.4 - 0.95 + wear * 0.22) * step(0.05, wear);
  alb = mix(alb, vec3f(0.045, 0.033, 0.022), spot * 0.7);

  let rad = p / max(r, 1e-3);
  let dome = mix(-0.08, 0.17, fract(H.y * 7.3 + H.w));
  let swell = (H.xw - 0.5) * 0.18 - p * dome + vec2f(p.x, -p.y) * (H.z - 0.5) * 0.12;
  var g = (swell + (A.gb - 0.5) * 0.16) * K2.w - rad * smoothstep(0.88, 1.0, r) * 0.18 * min(K2.y, 1.5);

  let wa = H.w * TAU;
  let wet = smoothstep(0.25, 0.34, dot(p, vec2f(cos(wa), sin(wa))) * 0.6 + nz * 0.2 + (B.r - 0.5) * 0.15) * wetK * (1.0 - smoothstep(0.012, 0.025, h));
  g *= 1.0 - wet * 0.7;

  let c2 = cross(wy, si.n); let c1 = cross(si.n, wx); let sg = select(1.0, -1.0, dot(wx, c2) < 0.0);
  let t1 = (c2 * ux.x + c1 * uy.x) * sg; let t2 = (c2 * ux.y + c1 * uy.y) * sg;
  let n = normalize(si.n - t1 * (inverseSqrt(max(dot(t1, t1), 1e-30)) * g.x) - t2 * (inverseSqrt(max(dot(t2, t2), 1e-30)) * g.y));
  s.n = n;

  let key = vec3f(0.66, 0.71, 0.24);
  let lean = tanh((dot(n, key) - key.y) * 3.2);
  let form = lean * select(0.6, 0.75, lean > 0.0) * K1.y;

  let lobe = heirLilySky(reflect(-si.v, n), mix(10.0, 16.0, gloss));
  let fresh = smoothstep(0.3, 0.9, gloss + nz * 0.15);
  let clean = (1.0 - 0.2 * vein) * (1.0 - 0.8 * spot) * (1.0 - 0.5 * yel) * (1.0 - 0.5 * rim) * (1.0 - occ);
  let shine = (lobe * (0.2 + 0.8 * fresh) + wet * (0.25 + 0.6 * lobe)) * clean;

  let ev = tone * 0.55 * K1.z + form + log2(max(1.0 - 0.72 * occ, 0.1));
  let ka = exp2(ev * 0.5);

  let base = alb * gain * ka * mix(1.0, 0.92, wet);
  s.albedo = clamp(base, vec3f(0.0005), vec3f(0.9));
  s.roughness = mix(mix(mix(0.58, 0.46, gloss) + nz * 0.03, 0.42, wet), 0.8, spot);
  let raised = max(smoothstep(0.02, 0.05, h) * smoothstep(0.3, 0.9, r), upK * smoothstep(0.02, 0.06, h));
  let green = saturate((alb.g / alb.r - 1.0) * 3.0);
  s.transmission = clamp(base * vec3f(1.3, 1.2, 0.55) * (0.05 + 0.45 * raised) * K3.z, vec3f(1e-4), vec3f(0.5));
  s.model = vec4f(0.0, -0.4, green, 11.0);
  s.aux = vec4f(max(K0.z * (0.6000 + 0.8000 * fresh + 0.6 * wet) * (1.0 - 0.8 * occ) * (1.0 - 0.6 * spot), 0.0), clamp(K0.y * ka * exp2(shine * K3.w) - 1.0, -0.95, 2.0), green, mix(1.0, 0.7, wet));
  folSpec = vec4f((0.7 + 0.5 * fresh) * 0.06, gloss * 0.6, 0.0, 0.0);
  folN = n;
  return s;
}
`;

export function install(M, E) {
  const m = M.leaf,
    call = 'return folPadSurface(si, ux, uy, wx, wy);';
  if (!m?.wgsl || !m.wgsl.includes(call) || !/s\.aux = vec4f\(even, occl/.test(m.wgsl)) return null;
  if (m.wgsl.includes('heirLilySurface')) return E?.hrLilyK || null;
  const t = E?.options?.tune || {},
    v = NAMES.map((k) => {
      const x = t['hl_' + k];
      return x != null && Number.isFinite(+x) ? +x : KNOBS[k];
    });
  const S = E?.fol7,
    K = S?.knobs,
    b = K?.base?.lily;
  const live =
    b != null &&
    (b + 4) * 4 <= K.v.length &&
    !K.botTaken?.has('lily') &&
    !S.list.some(([n, s]) => n === 'lily' && s.knobs?.length);
  let kn;
  if (live) {
    (K.botTaken ||= new Set()).add('lily');
    K.v.set(v, b * 4);
    K.flush();
    kn = `fn heirLilyK(i: i32) -> vec4f { return folU[${b} + i]; }`;
  } else
    kn = `fn heirLilyK(i: i32) -> vec4f { var a = array<vec4f, 4>(${[0, 1, 2, 3]
      .map(
        (i) =>
          `vec4f(${v
            .slice(i * 4, i * 4 + 4)
            .map(f)
            .join(', ')})`,
      )
      .join(', ')}); return a[clamp(i, 0, 3)]; }`;
  M.leaf = {
    ...m,
    wgsl:
      m.wgsl.replace(call, `if (si.extra.y < -1.5) { return heirLilySurface(si, ux, uy, wx, wy); } ${call}`) +
      '\n' +
      kn +
      CODE,
  };
  const H = {
    live,
    v: Object.fromEntries(NAMES.map((k, i) => [k, v[i]])),
    set(o = {}) {
      if (!live) return false;
      Object.assign(H.v, o);
      NAMES.forEach((k, i) => {
        K.v[b * 4 + i] = H.v[k];
      });
      K.flush();
      return true;
    },
  };
  if (E) E.hrLilyK = H;
  return H;
}
