import { META } from './meta.js';
import { unpackU8 } from '../../engine/zstd.js';

const [GX, GY, GZ] = META.grid;
const S = META.strikes;
let total = 0;
const BASE = S.map((s) => {
  const b = total;
  total += s.n;
  return b;
});
const COLS = 2,
  ROWS = Math.ceil(total / COLS),
  TX = GX * COLS,
  TY = GY * ROWS + 1,
  HY = GY * ROWS;
const f = (v) => (+v).toFixed(5);
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
const v4 = (a) => `vec4f(${a.map(f).join(', ')})`;

export const AIR = {
  crag: { gain: 1.2, direct: 0.2, amb: 0.4, surf: 0.8, grain: 0.9, front: 1.0 },
  pier: { gain: 0.1, direct: 0.2, amb: 0.4, surf: 0.8, grain: 1.2, front: 0.0, ev: -0.3 },
  cove: { gain: 1.2, direct: 0.2, amb: 0.4, surf: 0.8, grain: 0.9, front: 1.0 },
};

const pick = (fn) =>
  `select(select(${fn(S[2], 2)}, ${fn(S[1], 1)}, frame.stage.x < 1.5), ${fn(S[0], 0)}, frame.stage.x < 0.5)`;

export const GAIR_WGSL = /* wgsl */ `
@group(0) @binding(13) var gairTex: texture_3d<f32>;
fn gairHead(i: i32) -> vec4f { return textureLoad(gairTex, vec3i(i, ${HY}, 0), 0); }
fn gairOn() -> bool { return frame.stage2.x > 0.5 && gairHead(0).x > 0.5; }
fn gairLive() -> bool { return gairOn(); }
fn gairK() -> vec4f { let k = gairHead(1); return vec4f(k.x * 4.0 - 2.0, k.y, k.z, k.w); }
fn gairK2() -> vec4f { let h = gairHead(2); return vec4f(h.xy * 2.0, h.z * 4.0 - 1.0, h.w); }
fn gairKey() -> vec3f { return select(vec3f(-0.3627, 0.5743, -0.7456), vec3f(-0.8146, 0.5732, 0.0905), frame.stage2.w < 0.5); }
fn gairUv(p: vec3f) -> vec3f { return (p - ${pick((s) => v3(s.lo))}) * ${pick((s) => v3(s.size.map((v) => 1 / v)))}; }
fn gairStep(c: vec3f, i: f32) -> vec4f {
  let row = floor(i / ${COLS}.0); let col = i - row * ${COLS}.0;
  return textureSampleLevel(gairTex, sampClamp, vec3f((c.x + col * ${GX}.0) / ${TX}.0, (c.y + row * ${GY}.0) / ${TY}.0, c.z / ${GZ}.0), 0.0);
}
fn gairRaw(u: vec3f) -> vec4f {
  let D = vec3f(${GX}.0, ${GY}.0, ${GZ}.0);
  let c = clamp(u * D, vec3f(0.5), D - 0.5);
  let tm = ${pick((s, i) => v4([s.clock + s.t0, 1 / s.dt, s.n - 1, BASE[i]]))};
  var t = frame.camPos.w - tm.x; t -= 24.0 * round((t - 3.0) / 24.0);
  let x = clamp(t * tm.y, 0.0, tm.z); let i = min(floor(x), tm.z - 1.0);
  return mix(gairStep(c, tm.w + i), gairStep(c, tm.w + i + 1.0), x - i);
}
fn gairPhase(mu: f32, g: f32) -> f32 { let h = (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * mu, 1e-3), 1.5); return h / (1.0 + h / 6.0); }
fn gairLobe(mu: f32) -> f32 { return mix(gairPhase(mu, 0.65), gairPhase(mu, -0.2), 0.2); }
fn gairAt(p: vec3f) -> vec4f {
  let r = gairRaw(gairUv(p)); let wd = gairK().y;
  let dif = exp2(r.x * 5.0 - 3.0) * (1.0 - wd); let dir = r.y * r.y * 4.0;
  let K = gairKey(); let mu = dot(normalize(p - frame.camPos.xyz), K);
  let norm = 0.5 * gairLobe(dot(frame.camFwd.xyz, K)) + 0.45;
  let d = wd * dir * mix(gairLobe(mu) / norm, 1.0, 0.3 + 0.6 * saturate(r.w * 1.4));
  let t = dif + d;
  return vec4f(t, saturate(d / max(t, 1e-3) + 0.15), dir, r.w);
}
fn gairFront(p: vec3f, V: vec3f) -> f32 {
  let k = gairK2().y * frame.stage2.y;
  if (k <= 0.0) { return 1.0; }
  let a = gairRaw(gairUv(p + V * 0.8)).x; let b = gairRaw(gairUv(p + V * 3.5)).x;
  return clamp(exp2((a - b) * 2.5 * k), 0.7, 1.4);
}
fn gairFade(u: vec3f) -> f32 { return saturate(1.0 - length(max(max(-u, u - 1.0), vec3f(0.0))) * 6.0); }
fn gilStrike(p: vec3f) -> vec3f {
  if (!gairOn()) { return vec3f(0.0); }
  let u = gairUv(p); let k = gairFade(u); if (k <= 0.0) { return vec3f(0.0); }
  return gairRaw(u).z * 0.35 * frame.stage2.z * k * vec3f(0.95, 0.98, 1.0);
}
fn gilStrikeShade(p: vec3f) -> f32 {
  if (!gairOn()) { return 1.0; }
  let u = gairUv(p); let k = gairFade(u); if (k <= 0.0) { return 1.0; }
  let r = gairRaw(u);
  return 1.0 - 0.6 * k * saturate(r.w * 1.8) * (1.0 - 0.5 * saturate(r.y * r.y * 2.0));
}
`;

export const GAIR_FIELD = /* wgsl */ `
fn gairField(p: vec3f) -> vec3f {
  let r = gairHead(3);
  return mix(vec3f(1.0), gilSlab(p, 0.0).rgb * r.xyz * 4.0, gilCover(p));
}
fn gairAmb(p: vec3f, k: f32) -> vec3f { return mix(vec3f(1.0), clamp(gairField(p + vec3f(0.0, 1.0, 0.0)), vec3f(0.4), vec3f(1.4)), k); }
fn gairSpray(p: vec3f, amb: vec3f, level: f32) -> vec3f {
  let l = gairAt(p); let k = gairK();
  let sky = amb / max(luminance(amb), 1e-4);
  let key = frame.keyColor.rgb / max(luminance(frame.keyColor.rgb), 1e-4);
  return mix(sky * gairAmb(p, k.z), key, l.y) * l.x * level * k.x;
}
fn gairSurf(p: vec3f) -> vec2f {
  let u = gairUv(p); let r = gairRaw(u); let k = gairK().w * gairFade(u);
  let l = exp2(r.x * 5.0 - 3.0) * 0.8 + 0.2 * r.y * r.y * 4.0;
  return vec2f(mix(1.0, clamp(l, 0.35, 2.0), k) * luminance(gairAmb(p, 0.5)), saturate(r.y * r.y * 1.6));
}
fn gairMist(p: vec3f) -> vec2f {
  let u = gairUv(p); let k = gairFade(u) * 0.5;
  var m = vec2f(1.0);
  if (k > 0.0) { let r = gairRaw(u); m = mix(m, vec2f(clamp(exp2(r.x * 5.0 - 3.0) * 0.9, 0.5, 1.3), clamp(0.4 + r.y * r.y * 2.2, 0.4, 1.2)), k); }
  return vec2f(m.x * luminance(gairAmb(p, 0.6)), m.y);
}
fn gairShore(p: vec3f, n: vec3f) -> vec4f {
  if (!gairOn()) { return vec4f(1.0); }
  let q = p + vec3f(0.0, 1.5, 0.0) + n * 1.0;
  let cv = gilCover(q); if (cv <= 0.0) { return vec4f(1.0); }
  let a = clamp(gairField(q), vec3f(0.3), vec3f(1.3));
  let d = mix(vec4f(0.0, 0.5, 0.0, 1.0), gilSlab(q, 1.0), cv);
  let face = clamp(1.0 + 0.8 * (dot(d.xyz, n) - 0.6 * d.y), 0.7, 1.3);
  return vec4f(mix(vec3f(1.0), a * 1.1, 0.7) * face, mix(0.6, 1.0, d.w));
}
fn gairFog(p: vec3f, V: vec3f) -> vec3f {
  let u = gilUv(p);
  if (any(u < vec3f(0.0)) || any(u > vec3f(1.0)) || !gairOn()) { return vec3f(1.0); }
  let cv = gilCover(p); let d = gilSlab(p, 1.0).xyz * cv;
  let lobe = 1.0 + 0.4 * dot(d, V);
  return mix(vec3f(1.0), clamp(gairField(p), vec3f(0.35), vec3f(1.3)) * lobe, 0.8);
}
`;

async function openAir(E, g) {
  const d = E.device,
    N = 64;
  const code = `// #include math
@group(0) @binding(0) var t: texture_3d<f32>;
@group(0) @binding(1) var<storage, read_write> o: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; let r = i32(i / 64u); let k = i % 64u;
  let D = vec3i(textureDimensions(t)); let sy = D.y / 8;
  let q = vec3i(i32(f32(D.x) * (0.08 + 0.84 * (f32(k % 8u) + 0.5) / 8.0)), i32(f32(sy) * 0.2), i32(f32(D.z) * (0.1 + 0.8 * (f32(k / 8u) + 0.5) / 8.0)));
  o[i * 2u] = textureLoad(t, q + vec3i(0, r * 4 * sy, 0), 0);
  o[i * 2u + 1u] = textureLoad(t, q + vec3i(0, (r * 4 + 2) * sy, 0), 0);
}`;
  const pipe = await d.createComputePipelineAsync({
    layout: 'auto',
    compute: { module: d.createShaderModule({ code: E.lib.resolve(code) }), entryPoint: 'main' },
  });
  const size = N * 2 * 32;
  const b = d.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }),
    rb = d.createBuffer({ size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const bg = d.createBindGroup({
    layout: pipe.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: g.field.createView() },
      { binding: 1, resource: { buffer: b } },
    ],
  });
  const e = d.createCommandEncoder(),
    c = e.beginComputePass();
  c.setPipeline(pipe);
  c.setBindGroup(0, bg);
  c.dispatchWorkgroups(2);
  c.end();
  e.copyBufferToBuffer(b, 0, rb, 0, size);
  d.queue.submit([e.finish()]);
  await rb.mapAsync(GPUMapMode.READ);
  const A = new Float32Array(rb.getMappedRange().slice(0));
  b.destroy();
  rb.destroy();
  return [0, 1].map((r) => {
    const L = [];
    for (let k = 0; k < N; k++) {
      const i = (r * N + k) * 8;
      L.push([0.2126 * A[i] + 0.7152 * A[i + 1] + 0.0722 * A[i + 2], A[i], A[i + 1], A[i + 2], A[i + 3]]);
    }
    L.sort((x, y) => y[4] - x[4] || y[0] - x[0]);
    const top = L.slice(0, 16);
    const m = [1, 2, 3].map((j) => top.reduce((s, v) => s + v[j], 0) / top.length);
    return m.map((v) => (v > 0.05 && Number.isFinite(v) ? 1 / v : 1));
  });
}

async function load(E, g) {
  const d = E.device;
  const st = { on: !E.off.has('gilAir'), ok: false, last: '' };
  const q = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  st.inv = [
    [1, 1, 1],
    [1, 1, 1],
  ];
  const head = (k, rig = 0) => {
    const on = st.on && st.ok ? 255 : 0,
      iv = st.inv[rig] || st.inv[0];
    const h = new Uint8Array([
      on,
      0,
      0,
      0,
      q((k.gain + 2) / 4),
      q(k.direct),
      q(k.amb),
      q(k.surf),
      q(k.grain / 2),
      q(k.front / 2),
      q(((k.ev || 0) + 1) / 4),
      0,
      q(iv[0] / 4),
      q(iv[1] / 4),
      q(iv[2] / 4),
      0,
    ]);
    const key = h.join();
    if (key === st.last) return;
    st.last = key;
    d.queue.writeTexture({ texture: g.air, origin: [0, HY, 0] }, h, { bytesPerRow: 16 }, [4, 1, 1]);
  };
  head(AIR.crag);
  const open = openAir(E, g).catch(() => st.inv);
  g.parts.air = {
    set(on) {
      st.on = !!on;
    },
    look: AIR,
    state: st,
  };
  let raw;
  try {
    const r = await fetch(new URL('../../../assets/gil/air/strikes.zst', import.meta.url));
    if (!r.ok) throw new Error('missing');
    raw = await unpackU8(await r.arrayBuffer());
  } catch (e) {
    console.warn('[gilair] strike light unavailable:', e);
    return;
  }
  const n = GX * GY * GZ,
    Q = [255 / 63, 255 / 15, 255 / 15, 255 / 7];
  const lut = Q.map((s) => Uint8Array.from({ length: 256 }, (_, i) => Math.min(255, Math.round(i * s))));
  const out = new Uint32Array(n);
  let o = 0;
  S.forEach((s, si) => {
    const plane = s.n * n;
    for (let k = 0; k < s.n; k++) {
      out.fill(0);
      for (let c = 0; c < 4; c++) {
        const b0 = o + c * plane + k * n,
          sh = c * 8,
          L = lut[c];
        for (let r = 0; r < n; r += GX) {
          let v = 0;
          for (let x = 0; x < GX; x++) {
            v = (v + raw[b0 + r + x]) & 255;
            out[r + x] |= L[v] << sh;
          }
        }
      }
      const i = BASE[si] + k;
      d.queue.writeTexture(
        { texture: g.air, origin: [(i % COLS) * GX, Math.floor(i / COLS) * GY, 0] },
        out,
        { bytesPerRow: GX * 4, rowsPerImage: GY },
        [GX, GY, GZ],
      );
    }
    o += plane * 4;
  });
  st.inv = await open;
  st.ok = true;
  st.bytes = TX * TY * GZ * 4;
  g.hooks.push((fr) => head(AIR[S[Math.max(0, Math.min(2, Math.round(fr.views.stage[0])))].name], g.rig));
}

export default {
  size: [TX, TY, GZ],
  format: 'rgba8unorm',
  wgsl: '// #include gilfield\n' + GAIR_WGSL + GAIR_FIELD,
  load,
};
