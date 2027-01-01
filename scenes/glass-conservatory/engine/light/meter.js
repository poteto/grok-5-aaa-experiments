import { U, B } from '../frame/base.js';

const CELLS =
  B(['cz', 'sm:s'], 0, 0) +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  var s = vec2f(0.0);
  for (var k = 0; k < 16; k++) {
    let uv = i.uv + ((vec2f(f32(k & 3), f32(k >> 2)) - 1.5) / 4.0) / vec2f(32.0, 18.0);
    let c = textureSampleLevel(cz, sm, uv, 0.0);
    let Y = dot(c.rgb, vec3f(0.2126, 0.7152, 0.0722)); let q = uv * 2.0 - 1.0;
    let w = (1.5 - 0.6 * dot(q, q)) * select(1.0, 0.3, c.a > 40.0);
    s += vec2f(w * log2(clamp(Y, 0.03, 12.0)), w);
  }
  return vec4f(s / 16.0, 0.0, 1.0);
}`;
const GAIN =
  U(0) +
  B(['src', 'old', 'K:vec4f']) +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  var s = vec2f(0.0);
  for (var y = 0; y < 18; y++) { for (var x = 0; x < 32; x++) { s += textureLoad(src, vec2i(x, y), 0).rg; } }
  var ev = clamp((K.x - s.x / max(s.y, 1e-3)) * K.y, K.z, K.w);
  let o = textureLoad(old, vec2i(0), 0);
  if (P.fr.y < 0.5 && P.fr.x > 0.5) { ev = mix(o.g + o.b, ev, 0.1); }
  let g = floor(ev * 64.0) / 64.0;
  return vec4f(exp2(ev), g, ev - g, 1.0);
}`;
const APPLY =
  B(['src'], 0, 0) +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f { return vec4f(vec3f(textureLoad(src, vec2i(0), 0).r), 1.0); }`;

const ONE = `@fragment fn fs(i: FSOut) -> @location(0) vec4f { return vec4f(1.0); }`;
export function meterInit(pc, r, mk, HDR) {
  mk('meter0', CELLS, HDR);
  mk('meter1', GAIN, HDR);
  mk('meterOne', ONE, HDR);
  mk('meter2', APPLY, HDR, {
    color: { srcFactor: 'zero', dstFactor: 'src' },
    alpha: { srcFactor: 'zero', dstFactor: 'one' },
  });
  pc.meterK = { buffer: pc.d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }) };
  r.features.push({
    after_vol(e, r, pc) {
      if (pc.meterOn) pc.pass(e, 'meter2', pc.comb, { src: pc.meterH[pc.k] }, true);
    },
  });
}
export function meterResize(pc, T) {
  pc.meterC = T(32, 18);
  pc.meterH = [T(1, 1), T(1, 1)];
  pc.meterOne = T(1, 1);
  pc.meterSet = false;
}

export function meterRun(pc, r, e) {
  const M = r.meter,
    a = pc.k,
    cur = pc.meterH[a];
  pc.meterOn = !!(M && r.meterLive && !pc.set.giDebug);
  if (!pc.meterOn) {
    if (!pc.meterSet) {
      pc.pass(e, 'meterOne', pc.meterOne);
      pc.meterSet = true;
    }
    return pc.meterOne;
  }
  const k = [M.ref, M.kappa, M.lo, M.hi].join();
  if (k !== pc.meterKey) {
    pc.meterKey = k;
    pc.d.queue.writeBuffer(pc.meterK.buffer, 0, new Float32Array([M.ref, M.kappa, M.lo, M.hi]));
  }
  pc.pass(e, 'meter0', pc.meterC, { cz: pc.cz });
  pc.pass(e, 'meter1', cur, { src: pc.meterC, old: pc.meterH[a ^ 1], K: pc.meterK });
  return cur;
}
