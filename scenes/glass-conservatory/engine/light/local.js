import { U, B } from '../frame/base.js';

export const LOCAL = { high: 0.35, low: 0.25, pivot: 0, edge: 0.75, down: 1.0, up: 1.0 };
const EXPO = `fn expo() -> f32 { return P.fr.z * textureLoad(gain, vec2i(0), 0).r; }
`;
const C = /* wgsl */ `
const LC = vec4f(-3.5, -1.5, 0.5, 2.5);
fn llog(c: vec3f) -> f32 { return clamp(log2(max(lum(c), 1e-5) / 0.18), -7.0, 6.0); }
fn lband(l: f32) -> vec4f { let d = (vec4f(l) - LC) / 1.3; return exp(-0.5 * d * d); }
`;
const PIN =
  U(0) +
  B(['src', 'sm:s', 'gain']) +
  EXPO +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let t = 2.0 / vec2f(textureDimensions(src)); var s = 0.0;
  for (var k = 0; k < 4; k++) { let o = vec2f(f32(k & 1), f32(k >> 1)) * 2.0 - 1.0;
    s += clamp(log2(max(lum(textureSampleLevel(src, sm, i.uv + o * t, 0.0).rgb * expo()), 1e-5) / 0.18), -7.0, 6.0);
  }
  return vec4f(s * 0.25, 0.0, 0.0, 1.0);
}`;
const GRID =
  U(0) +
  B(['src', 'sm:s']) +
  C +
  /* wgsl */ `
struct O { @location(0) s: vec4f, @location(1) w: vec4f };
@fragment fn fs(i: FSOut) -> O {
  let t = 1.0 / vec2f(textureDimensions(src));
  var s = vec4f(0.0); var w = vec4f(0.0);
  for (var y = -2; y < 2; y++) { for (var x = -2; x < 2; x++) {
      let l = textureSampleLevel(src, sm, i.uv + (vec2f(f32(x), f32(y)) + 0.5) * t, 0.0).r;
      let b = lband(l); s += b * l; w += b;
    }
  }
  return O(s / 16.0, w / 16.0);
}`;
const BLUR =
  U(0) +
  B(['a', 'b', 'sm:s', 'K:vec4f']) +
  /* wgsl */ `
struct O { @location(0) s: vec4f, @location(1) w: vec4f };
@fragment fn fs(i: FSOut) -> O {
  let t = K.xy / vec2f(textureDimensions(a)); var s = vec4f(0.0); var w = vec4f(0.0); var n = 0.0;
  for (var k = -4; k <= 4; k++) { let g = exp(-f32(k * k) / 8.0); let uv = i.uv + t * f32(k);
    s += g * textureSampleLevel(a, sm, uv, 0.0); w += g * textureSampleLevel(b, sm, uv, 0.0); n += g;
  }
  return O(s / n, w / n);
}`;
export const APPLY =
  U(0) +
  B(['src', 'a', 'b', 'sm:s', 'K:array<vec4f, 2>', 'gain']) +
  C +
  EXPO +
  /* wgsl */ `
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let c4 = textureLoad(src, vec2i(i.pos.xy), 0); let c = c4.rgb;
  let l = llog(c * expo());
  let s = textureSampleLevel(a, sm, i.uv, 0.0); let w = textureSampleLevel(b, sm, i.uv, 0.0);
  let mean = dot(s, vec4f(1.0)) / max(dot(w, vec4f(1.0)), 1e-4);
  let d = lband(l); let d2 = d * d;
  let bil = (dot(d2, s) + l * 0.002) / (dot(d2, w) + 0.002);
  let base = mix(mean, bil, K[0].w) - K[0].z;
  var ev = -base * select(K[0].x, K[0].y, base < 0.0);
  ev = clamp(ev, -K[1].x, K[1].y);
  return vec4f(c * exp2(ev), c4.a);
}`;
export function localInit(pc, mk, K, HDR) {
  mk('le0', PIN, 'r16float');
  mk('le1', GRID, [HDR, HDR]);
  mk('le2', BLUR, [HDR, HDR]);
  mk('le3', APPLY, HDR);
  pc.leX = K(1, 0, 0, 0);
  pc.leY = K(0, 1, 0, 0);
  pc.leU = { buffer: pc.d.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }) };
}
export function localResize(pc, T, w, h) {
  pc.le0 = T(256, 144, 'r16float');
  pc.leA = [T(64, 36), T(64, 36)];
  pc.leB = [T(64, 36), T(64, 36)];
  pc.leOut = T(w, h);
}

export function localRun(pc, e, gain) {
  const L = pc.localSet || LOCAL,
    k = pc.set.local,
    key = [k, L.high, L.low, L.pivot, L.edge, L.down, L.up].join();
  if (key !== pc.leKey) {
    pc.leKey = key;
    pc.d.queue.writeBuffer(
      pc.leU.buffer,
      0,
      new Float32Array([L.high * k, L.low * k, L.pivot, L.edge, L.down, L.up, 0, 0]),
    );
  }
  if (!pc.heirSave || pc.heirSave.due('mLocal', pc.meterOn ? pc.u[8] : Math.round(pc.u[10] * 200))) {
    pc.pass(e, 'le0', pc.le0, { src: pc.leOut, gain });
    pc.pass(e, 'le1', pc.leA, { src: pc.le0 });
    pc.pass(e, 'le2', pc.leB, { a: pc.leA[0], b: pc.leA[1], K: pc.leX });
    pc.pass(e, 'le2', pc.leA, { a: pc.leB[0], b: pc.leB[1], K: pc.leY });
  }
  pc.pass(e, 'le3', pc.lit, { src: pc.leOut, a: pc.leA[0], b: pc.leA[1], K: pc.leU, gain });
}
