export const TUNE = { d2A: [1.0, 1.0, 0.9, 1.2] };
const DECODE = `
vec4 d2V = vec4(0.0); float d2Drop = 0.0;
`;
const HEAD = `
  {
    float d2m = floor((si.color.x + 0.5) * 0.5);
    float d2x = si.color.x - 2.0 * d2m;
    float d2o = d2x > 0.75 ? 1.0 - d2x : d2x > 0.25 ? d2x - 0.5 : d2x;
    si.color.x = d2x;
    vec2 d2u = vec2(si.uv2.x, abs(si.uv2.y)), d2r = floor(d2u + 0.5);
    si.uv2 = vec2(d2r.x, si.uv2.y < 0.0 ? -d2r.y : d2r.y);
    d2V = vec4(saturate((d2o - 0.03) / 0.15), d2m, (d2u - d2r) * 2.5);
    d2Drop = max(abs(vTangentW.w) - 1.0, 0.0);
  }
`;
const LIB = `
float d2Card(float x, float a, float b, float w) { return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
`;
const FORM = `
  if (d2V.x > 0.0) {
    col *= mix(1.0, uD2A.z, d2V.x);
    //
    float d2k = d2V.x * uD2A.x * (1.0 - smoothstep(0.07, 0.16, mFp * uD2B.x));
    if (d2k > 0.0) {
      float md = d2V.y;
      vec2 h = G.xz; float tl = length(h); vec2 n = h / max(tl, 1e-3);
      //
      float gy = md == 1.0 ? clamp(0.707 + (G.y - 0.707) * 2.2, 0.0, 1.0) : G.y;
      vec2 key = normalize(gAx + e.kx * 0.5);
      float f = dot(n, key);
      //
      vec2 vw = normalize(gV0.xz + 1e-4), rt = vec2(vw.y, -vw.x);
      float sg = dot(key, rt) < 0.0 ? -1.0 : 1.0;
      vec2 ik = normalize(vw * 0.75 + rt * sg * 0.65);
      float fi = dot(n, ik);
      float cav = saturate(si.color.y), l = max(luminance(col), 1e-5);
      float lf = max(luminance(mF0), 0.05);
      float ref = max(e.level * 0.8 * GAIN * max(lf, 0.3), 1e-4);
      float b = clamp(l, 0.8 * ref, 2.0 * ref);
      float aa = clamp(mFp * 2.5, 0.03, 0.2);
      float occ = 1.0 - 0.7 * smoothstep(0.15, 0.95, cav);
      float sh = smoothstep(0.15, 0.6, dot((si.objToWorld * vec3(d2V.z, 0.0, d2V.w)).xz, key)) * 0.8;
      bool gold = mKind > 0.5 && mKind < 1.5, blue = mKind > 2.5;
      vec3 hue = gold ? mix(col / l, mF0 / lf, 0.7) : blue ? mF0 / lf : vec3(0.98, 1.0, 1.03);
      float keep = 0.0, v = 0.0, hot = 0.0; //
      if (md == 1.0) {
        if (mRole == 12 || mRole == 10) {
          v = (0.25 + (0.35 + 2.2 * (smoothstep(0.3, 0.85, fi) + 0.56 * smoothstep(0.5, 0.95, -fi))) * d2Card(gy, 0.3, 0.95, aa)) * occ * 0.8;
          b = min(b, 1.5 * ref); hot = 0.5;
        } else if (mRole == 4 || mRole == 9 || mRole <= 2) {
          float band = d2Card(gy, 0.45, 0.92, aa), gl = saturate(f); gl *= gl;
          keep = mix(0.6, 1.3, band) * occ; v = (0.35 * smoothstep(-0.2, 0.8, f) + gl * gl) * band * occ;
        } else {
          //
          float band = d2Card(gy, 0.52, 0.9, aa);
          float run = 0.5 + 0.5 * sin(dot(P.xz, gAy) * 0.45 + n.x * n.y * 4.0 + 1.0);
          float on = smoothstep(0.2, 0.75, run * 0.6 + 0.4 * (0.5 + 0.5 * f) + 0.1);
          float gl = saturate(f); gl *= gl * gl; gl *= gl;
          v = (0.25 + band * (0.3 + 2.5 * on + 3.0 * gl) + smoothstep(0.9 - aa, 0.9 + aa, gy) * (0.35 + 0.45 * on)) * occ * mix(1.0, 0.6, sh) * 0.8;
          b = clamp(l, 0.9 * ref, 2.4 * ref);
        }
      } else if (md == 2.0 || md == 6.0) {
        //
        float tier = md == 2.0 ? smoothstep(0.32, 0.42, cav) : 0.0;
        float f2 = mix(fi, fi * 0.34 - (n.y * ik.x - n.x * ik.y) * sg * 0.94, tier);
        float band = md == 2.0 ? d2Card(G.y, 0.5, 0.92, aa) : d2Card(G.y, 0.66, 0.9, aa);
        v = md == 2.0
          ? (0.18 + smoothstep(-0.1, 0.75, f2) * (0.45 + 1.45 * band * mix(0.65, 1.25, smoothstep(0.5, 0.9, G.y))) + band * (1.3 * smoothstep(0.6, 0.8, f2) + smoothstep(0.3, 0.9, -f2))) * mix(1.0, 0.85, tier)
          : 0.15 + smoothstep(0.05, 0.35, f2) * (0.5 + 1.4 * band) + 0.56 * smoothstep(0.6, 0.8, -f2) * band;
        v *= 0.95; b = min(b, 1.7 * ref);
      } else if (md == 3.0) {
        //
        float s1 = dot(h, key) * 3.2, s2 = dot(h, vec2(-key.y, key.x)) * 3.2, u = s1 + 0.25 * s2 + 0.35 * s2 * s2;
        v = 0.3 + d2Card(u, -0.15, 0.75, 0.08) * (0.7 + 1.3 * smoothstep(-0.15, 0.7, u)) + 0.4 * (1.0 - smoothstep(-0.7, -0.5, u)) + 1.3 * d2Card(u, 0.5, 0.72, 0.06) * d2Card(s2, -0.7, 0.5, 0.2);
        b = max(ref, e.level * 0.3);
        if (blue) hue = mix(hue, vec3(0.37, 0.92, 3.67), 0.45);
        hot = 0.3;
      } else if (md == 7.0) {
        v = 0.04 + 1.2 * (1.0 - smoothstep(0.3, 0.6, G.y)) * (1.0 - smoothstep(0.4, 0.85, cav)) * smoothstep(-0.2, 0.7, fi);
      } else if (md == 4.0) {
        keep = occ * mix(1.0, 0.33, sh);
      } else if (md == 5.0) {
        float gl = smoothstep(0.25, 0.55, f) * smoothstep(0.03, 0.15, tl);
        keep = mix(0.5, 1.2, gl) * occ; v = (0.25 * smoothstep(0.8, 0.97, G.y) + 1.3 * gl) * occ;
      } else {
        float lit = smoothstep(-0.4, 0.8, f), wall = 1.0 - smoothstep(0.5, 0.95, G.y), o = occ * mix(1.0, 0.45, sh);
        if (mRole == 12) { v = mix(1.1, mix(0.2, 1.6, lit), wall) * o; b = min(b, 1.5 * ref); }
        else keep = mix(1.0, mix(0.45, 1.5, lit), wall) * o;
      }
      //
      v = max(1.0 + (v - 1.0) * uD2A.y, 0.0) * step(0.001, v);
      float lit2 = mix(0.45, 1.0, saturate(SUN));
      hue = mix(hue, vec3(1.0), (gold ? 0.25 : blue ? 0.45 : 0.0) * max(hot, saturate(v - 1.0)));
      col = max(mix(col, col * mix(1.0, keep, 0.75) + hue * (b * v * uD2A.w), d2k * (v > 0.0 ? lit2 : 1.0)), 0.0);
    }
  }
`;
export function patchSurf(S) {
  const at = 'void materialSurface(in SurfaceInput si, inout Surface s) {';
  if (typeof S !== 'string' || !S.includes(at)) return null;
  return S.replace(at, DECODE + at + HEAD);
}
export function patchLight(L) {
  if (typeof L !== 'string' || !/\bgAx\b/.test(L) || !/\bmF0\b/.test(L) || !/FgEnv e\b/.test(L)) return null;
  const i = L.lastIndexOf('return col;');
  if (i < 0) return null;
  const gain = /\bfloat gather\b/.test(L)
    ? 'gather * mGain' + (/\buVmcastC\b/.test(L) ? ' * uVmcastC.y' : '')
    : 'mGain';
  const sun = /\bsunlit = 1\.0/.test(L) ? 'sunlit' : '1.0';
  const head = L.slice(0, i)
    .replace('vec3 L = P - uRtO.xyz;', 'vec3 L = P - uRtO.xyz + vec3(0.0, d2Drop, 0.0);')
    .replace('open = mlOpen(P, G);', 'open = mlOpen(P + vec3(0.0, d2Drop, 0.0), G);');
  return (
    head.replace('vec3 fgBoxLight(', () => LIB + 'vec3 fgBoxLight(') +
    FORM.replace('GAIN', gain).replace('SUN', sun) +
    '  ' +
    L.slice(i)
  );
}
const copies = new Map(),
  fades = new Map();
let SCALE = 1,
  STRENGTH = 1,
  TRIM = TUNE.d2A[2],
  LIFT = TUNE.d2A[3];
function values() {
  let w = fades.size ? 0 : 1;
  for (const f of fades.values()) if (f > w) w = f;
  return [Math.min(STRENGTH, 1) * w, Math.max(STRENGTH, 1), TRIM, LIFT];
}
function push() {
  const v = values();
  for (const C of copies.values()) {
    if (C.v && C.v[0] === v[0] && C.v[1] === v[1] && C.v[2] === v[2] && C.v[3] === v[3]) continue;
    C.v = v;
    C.mat.set({ d2A: v });
  }
}
export function strength(k) {
  if (k === undefined || !Number.isFinite(+k)) return STRENGTH;
  STRENGTH = Math.min(2, Math.max(0, +k));
  push();
  return STRENGTH;
}
export function fade(id, w) {
  if (fades.get(id) === w) return;
  fades.set(id, w);
  push();
}
export function lines(h) {
  const u = h > 0 && h < 1080 ? Math.round((100 * h) / 1080) / 100 : 1;
  if (u === SCALE) return;
  SCALE = u;
  for (const C of copies.values()) C.mat.set({ d2B: [u, 0, 0, 0] });
}
export function trim(k, lift) {
  if (Number.isFinite(k)) TRIM = k;
  if (Number.isFinite(lift)) LIFT = lift;
  push();
}
export function formMaterial(host, env) {
  let C = copies.get(host);
  if (C) return C;
  const M = host.model,
    L = M && patchLight(M.lighting),
    S = L && patchSurf(M.surface);
  if (!L || !S) return null;
  const v = values(),
    params = { ...M.extraParams, d2A: { type: 'vec4', default: v }, d2B: { type: 'vec4', default: [SCALE, 0, 0, 0] } };
  const lib = env.ctx.materials,
    name = M.name + '.dense2';
  const desc = {
    surface: S,
    vertex: M.vertex,
    vertexNeedsParams: M.vertexNeedsParams,
    lighting: L,
    params,
    textures: M.textures,
    includes: M.includes,
    defines: M.defines,
    features: M.features,
    defaults: M.defaults,
  };
  const proto = Object.getPrototypeOf(lib);
  const model = (proto && typeof proto.defineModel === 'function' ? proto.defineModel : lib.defineModel).call(
    lib,
    name,
    desc,
  );
  const mat = host.clone();
  mat.model = model;
  mat.name = name;
  const keys = Object.keys(host.params),
    tex = Object.keys(host.textures);
  let ver = -1;
  const follow = () => {
    if (host.version === ver) return;
    ver = host.version;
    for (let i = 0; i < keys.length; i++) mat.params[keys[i]] = host.params[keys[i]];
    for (let i = 0; i < tex.length; i++) mat.textures[tex[i]] = host.textures[tex[i]];
    Object.assign(mat.defines, host.defines);
    mat.version++;
  };
  follow();
  mat.params.d2A = v.slice();
  mat.params.d2B = [SCALE, 0, 0, 0];
  C = { mat, follow, host: M.name, v, set: (o) => mat.set(o), strength };
  copies.set(host, C);
  return C;
}
