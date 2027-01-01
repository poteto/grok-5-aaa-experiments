export const TABLE_ON = (() => {
  try {
    return new URLSearchParams(location.search).get('t.spd_table') !== '0';
  } catch (e) {
    return true;
  }
})();

export const tableDecl = (name, binding, W, H) =>
  !TABLE_ON
    ? `@group(0) @binding(${binding}) var ${name}: texture_2d<f32>;`
    : `@group(0) @binding(${binding}) var<storage, read> ${name}: array<vec2u, ${W * H}>;
fn spdTabAt(i: i32) -> vec4f { let v = ${name}[i]; return vec4f(unpack2x16float(v.x), unpack2x16float(v.y)); }
fn spdTabRow(v: f32) -> i32 { return clamp(i32(floor(v * ${H}.0)), 0, ${H - 1}) * ${W}; }
fn spdTabClamp(uv: vec2f) -> vec4f {
  let x = clamp(uv.x * ${W}.0 - 0.5, 0.0, ${W - 1}.0); let i = min(i32(x), ${W - 2}); let r = spdTabRow(uv.y);
  return mix(spdTabAt(r + i), spdTabAt(r + i + 1), x - f32(i));
}
fn spdTabWrap(uv: vec2f) -> vec4f {
  let x = fract(uv.x) * ${W}.0 - 0.5; let f = floor(x); let i = (i32(f) + ${W}) % ${W}; let r = spdTabRow(uv.y);
  return mix(spdTabAt(r + i), spdTabAt(r + (i + 1) % ${W}), x - f);
}`;

export function tableReads(src, name) {
  if (!TABLE_ON) return src;
  const re = new RegExp(`textureSampleLevel\\(\\s*${name}\\s*,\\s*(linSamp|repSamp)\\s*,`, 'g');
  let out = '',
    at = 0,
    m;
  while ((m = re.exec(src))) {
    let i = re.lastIndex,
      depth = 0;
    for (; i < src.length; i++) {
      const c = src[i];
      if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (c === ',' && depth === 0) break;
    }
    const end = src.indexOf(')', i);
    out +=
      src.slice(at, m.index) +
      (m[1] === 'linSamp' ? 'spdTabClamp(' : 'spdTabWrap(') +
      src.slice(re.lastIndex, i).trim() +
      ')';
    at = re.lastIndex = end + 1;
  }
  return out + src.slice(at);
}

export const tableBuffer = (device, W, H, label) =>
  device.createBuffer({ size: W * H * 8, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label });
export const tableBinding = (binding, buffer) => ({
  binding,
  layout: { buffer: { type: 'read-only-storage' } },
  resource: { buffer },
});
