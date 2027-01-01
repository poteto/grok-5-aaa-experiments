const NOISE = `
float tn(vec2 uv, vec2 per, float s) {
  vec2 p = uv * per, i = floor(p), f = p - i; f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 o = vec2(s * 17.0, s * 31.0) + 0.5;
  return mix(mix(hash12(mod(i, per) + o), hash12(mod(i + vec2(1, 0), per) + o), f.x),
             mix(hash12(mod(i + vec2(0, 1), per) + o), hash12(mod(i + 1.0, per) + o), f.x), f.y) - 0.5;
}
float tf(vec2 uv, float per, float s) {
  float a = 0.0, w = 0.5;
  for (int k = 0; k < 5; k++) { a += w * tn(uv, vec2(per), s + float(k)); per *= 2.0; w *= 0.55; }
  return a;
}
void texgen(in TexgenInput ti, inout TexgenOutput to) {
  vec2 uv = ti.uv; float y = floor(uv.y * 512.0);
  float w = saturate(0.5 + 3.0 * tn(uv, vec2(6.0, 48.0), 1.0));
  float r1 = hash11(y + 0.5) - 0.5, r2 = hash11(y + 700.5) - 0.5;
  float st = mix(r1, r2, w) * 0.75 + tn(uv, vec2(8.0, 256.0), 2.0) * 0.6;
  float g = tn(uv, vec2(256.0), 3.0) * 1.3 + tn(uv, vec2(96.0), 4.0) * 0.7;
  to.mask = clamp(0.5 + vec4(st, g, tf(uv, 4.0, 10.0) * 1.9, tf(uv, 16.0, 20.0) * 1.9), 0.0, 1.0);
}`;
export function noiseTexture(ctx) {
  return ctx.texture.generate({
    key: 'ml.noise',
    generator: NOISE,
    size: 512,
    outputs: ['mask'],
    wrap: 'repeat',
    anisotropy: 8,
  }).mask;
}
export const TABLE_W = 8,
  TABLE_H = 512;
export function createTable(ctx) {
  const data = new Float32Array(TABLE_W * TABLE_H * 4);
  let n = 1,
    tex = null;
  return {
    add(rows) {
      if (n >= TABLE_H) throw new Error('material table full');
      rows.forEach((r, i) => data.set([r[0] || 0, r[1] || 0, r[2] || 0, r[3] || 0], (n * TABLE_W + i) * 4));
      if (tex) {
        const gl = ctx.renderer.gl;
        gl.bindTexture(gl.TEXTURE_2D, tex.handle);
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          0,
          n,
          TABLE_W,
          1,
          gl.RGBA,
          gl.FLOAT,
          data.subarray(n * TABLE_W * 4, (n + 1) * TABLE_W * 4),
        );
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      return n++;
    },
    get texture() {
      return (
        tex ||
        (tex = ctx.texture.fromData(data, TABLE_W, TABLE_H, {
          format: 'rgba32f',
          mips: false,
          wrap: 'clamp',
          filter: 'nearest',
        }))
      );
    },
    data,
  };
}
export const LAYOUT = `
struct MlIn { int slot; vec3 albedo; float rough; float rub; float cavity; float age; float seed; int variant; };
vec4 mlRow(int slot, int k) { return texelFetch(tMlTable, ivec2(k, slot), 0); }
float mlLo(float v) { return saturate((fract(v) - 0.1) / 0.8); }
MlIn mlDecode(SurfaceInput si) {
  MlIn m;
  m.albedo = si.color.rgb; m.slot = int(si.color.a); m.rough = mlLo(si.color.a);
  m.variant = int(si.uv2.x); m.rub = mlLo(si.uv2.x); m.seed = float(m.variant & 63) / 64.0;
  m.age = floor(si.uv2.y) / 255.0; m.cavity = mlLo(si.uv2.y);
  return m;
}`;
export const v4 = (d) => ({ type: 'vec4', default: d });
