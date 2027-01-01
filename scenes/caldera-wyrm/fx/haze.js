import { f } from '../engine/util.js';
export const HW = 640,
  HH = 360;

export function buildHeat(g, W) {
  const flow = [...(W.flow || []), ...(W.flowBranches || []).flat()];
  if (!flow.length) flow.push([...W.vent, 40]);
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (const q of flow) {
    x0 = Math.min(x0, q[0]);
    x1 = Math.max(x1, q[0]);
    z0 = Math.min(z0, q[2]);
    z1 = Math.max(z1, q[2]);
  }
  x0 -= 120;
  z0 -= 120;
  x1 += 120;
  z1 += 120;
  const N = 128,
    sx = (x1 - x0) / N,
    sz = (z1 - z0) / N,
    a = new Float32Array(N * N),
    y = new Float32Array(N * N).fill(-1e4);
  let ymin = 1e9,
    ymax = -1e9;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      let hv = 0,
        hy = 0;
      for (let k = 0; k < 4; k++) {
        const x = x0 + (i + 0.25 + 0.5 * (k & 1)) * sx,
          z = z0 + (j + 0.25 + 0.5 * (k >> 1)) * sz,
          l = W.sample('lava', x, z);
        if (l > 0.05) {
          hv += (l * (0.4 + 0.6 * Math.min(1, W.sample('open', x, z)))) / 4;
          hy = Math.max(hy, W.height(x, z));
        }
      }
      if (hv > 0) {
        a[j * N + i] = Math.min(1, hv * 2);
        y[j * N + i] = hy;
        ymin = Math.min(ymin, hy);
        ymax = Math.max(ymax, hy);
      }
    }
  if (ymax < ymin) {
    ymin = ymax = W.vent[1];
  }
  const R = Math.max(1, Math.round(30 / Math.max(sx, sz))),
    out = new Float32Array(N * N * 4);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      let s = 0,
        ws = 0,
        hs = 0;
      for (let v = -R; v <= R; v++)
        for (let u = -R; u <= R; u++) {
          const I = i + u,
            J = j + v;
          if (I < 0 || J < 0 || I >= N || J >= N) continue;
          const c = a[J * N + I];
          if (!c) continue;
          const w = c * Math.exp(-(u * u + v * v) / (R * R * 0.7));
          s = Math.max(s, w);
          ws += w;
          hs += w * y[J * N + I];
        }
      out.set([s, ws ? hs / ws : ymin, 0, 0], 4 * (j * N + i));
    }
  const tex = g.upload(N, N, out, 'rgba32float', { usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  const wgsl = /* wgsl */ `
@in tex fx_hot;
fn fx_heat(uv: vec2f, rd: vec3f, far: f32) -> vec2f {
  let gain = fx_u0.b.y * (1.0 - smoothstep(0.0009, 0.0014, F.prm.y)); if gain <= 0.0 { return vec2f(0); }
  var lo = 0.0; var hi = min(far - 2.0, 1600.0);
  if abs(rd.y) > 1e-4 {
    let a = (${f(ymin - 25)} - F.eye.y) / rd.y; let b = (${f(ymax + 60)} - F.eye.y) / rd.y; lo = max(lo, min(a, b)); hi = min(hi, max(a, b));
  }
  else if F.eye.y > ${f(ymax + 60)} { return vec2f(0); }
  if hi <= lo { return vec2f(0); }
  var heat = 0.0; var at = 0.0;
  for (var i = 0; i < 12; i++) {
    let t = mix(lo, hi, (f32(i) + 0.5) / 12.0); let p = F.eye.xyz + rd * t;
    let m = (p.xz - vec2f(${f(x0)}, ${f(z0)})) / vec2f(${f(x1 - x0)}, ${f(z1 - z0)});
    if any(m <= vec2f(0)) || any(m >= vec2f(1)) { continue; }
    let H = textureSampleLevel(fx_hot, sLin, m, 0.0).xy; let dz = p.y - H.y;

    let e = H.x * exp(-max(dz, 0.0) / 18.0) * smoothstep(-20.0, -4.0, dz) * (0.2 + 0.8 * sat((far - t) / max(t * 0.6, 1.0)));
    heat += e; at += e * t;
  }
  if heat < 0.02 { return vec2f(0); }
  let t = at / heat; let p = F.eye.xyz + rd * t;
  let sc = log2(max(t * F.prm.y * 110.0, 3.0)); let l = floor(sc); let s0 = exp2(l);
  let mv = vec3f(WIND.x * 0.04, 0.12, WIND.y * 0.04) * F.eye.w;
  let n = mix(textureSampleLevel(fx_det, sRep, p / s0 - mv, 0.0), textureSampleLevel(fx_det, sRep, p / (s0 * 2.0) - mv + 0.3, 0.0), sc - l) - 0.5;
  let amp = min(0.0006 / F.prm.y, 2.5) * sat(heat * 0.6) * gain;
  return (n.xy + n.zw * 0.5) * vec2f(3.0, 4.0) * amp * F.res.zw;
}
@in tex3 fx_det; @in texD fx_depth; @out tex fx_ho: rgba16float;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let D = textureDimensions(fx_ho); if any(id.xy >= D) { return; }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(D); let rd = viewRay(uv);
  let d = textureLoad(fx_depth, vec2i(uv * F.res.xy), 0); let zl = select(min(linZ(d), 60000.0), 60000.0, d <= 0.0);
  textureStore(fx_ho, id.xy, vec4f(fx_heat(uv, rd, zl / dot(rd, F.fwd.xyz)), zl / 1000.0, 0));
}`;
  const apply = `@in tex fx_hoff;
fn fx_hoffAt(uv: vec2f, z: f32) -> vec2f {
  let h = textureSampleLevel(fx_hoff, sLin, uv, 0.0);
  return h.xy * (1.0 - smoothstep(0.05, 0.2, (h.z * 1000.0 - z) / max(z, 1.0)));
}
`;
  return { tex, wgsl, apply };
}
