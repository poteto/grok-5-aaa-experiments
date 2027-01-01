const GW = 480,
  GH = 216,
  V0 = 0.55;
const CAP = /* wgsl */ `
@group(0) @binding(0) var<uniform> capInv: mat4x4f;
@group(0) @binding(1) var capD: texture_depth_2d;
@group(0) @binding(2) var capA: texture_2d<f32>;
@group(0) @binding(3) var<storage, read_write> capO: array<vec4f>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${GW}u || id.y >= ${GH}u) { return; }
  let sz = vec2f(textureDimensions(capD));
  let uv0 = vec2f((f32(id.x) + 0.5) / ${GW}.0, ${V0} + (1.0 - ${V0}) * (f32(id.y) + 0.5) / ${GH}.0);
  let px = vec2i(uv0 * sz);
  let uv = (vec2f(px) + 0.5) / sz;
  let d = textureLoad(capD, px, 0);
  let w = capInv * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, max(d, 1e-7), 1.0);
  let cls = floor(textureLoad(capA, px, 0).z / 4.0 + 0.01);
  capO[id.y * ${GW}u + id.x] = vec4f(w.xyz / w.w, select(cls, -1.0, d <= 0.0));
}`;

export async function makeCapture(ctx, shot) {
  const dev = ctx.device;
  const mod = dev.createShaderModule({ code: CAP });
  const pipe = await dev.createComputePipelineAsync({ layout: 'auto', compute: { module: mod, entryPoint: 'main' } });
  const bytes = GW * GH * 16;
  const ub = dev.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const ob = dev.createBuffer({ size: bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const rb = dev.createBuffer({ size: bytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const C = { taken: false, cam: null };
  C.hook = ctx.addPass({
    stage: 'afterOpaque',
    label: 'surface',
    run(enc, f) {
      if (C.taken || f.bake || !f.depthView || !f.auxView || !f.invViewProj) return;
      const P = shot.cam.position;
      if (Math.hypot(f.camPos[0] - P[0], f.camPos[2] - P[2]) > 3) return;
      if (f.camFwd[0] * shot.f[0] + f.camFwd[2] * shot.f[2] < 0.9) return;
      C.taken = true;
      C.cam = Array.from(f.camPos);
      dev.queue.writeBuffer(ub, 0, new Float32Array(f.invViewProj));
      const bg = dev.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: ub } },
          { binding: 1, resource: f.depthView },
          { binding: 2, resource: f.auxView },
          { binding: 3, resource: { buffer: ob } },
        ],
      });
      const p = enc.beginComputePass();
      p.setPipeline(pipe);
      p.setBindGroup(0, bg);
      p.dispatchWorkgroups(Math.ceil(GW / 8), Math.ceil(GH / 8));
      p.end();
      enc.copyBufferToBuffer(ob, 0, rb, 0, bytes);
      C.hook.enabled = false;
    },
  });
  C.read = async () => {
    await rb.mapAsync(GPUMapMode.READ);
    const a = new Float32Array(rb.getMappedRange().slice(0));
    rb.unmap();
    return a;
  };
  C.dispose = () => {
    ub.destroy();
    ob.destroy();
    rb.destroy();
  };
  return C;
}

export function fieldFrom(pts, cam, base, cx, cz, half = 9, cell = 0.08) {
  const n = Math.ceil((2 * half) / cell),
    x0 = cx - half,
    z0 = cz - half;
  const sum = new Float32Array(n * n),
    cnt = new Float32Array(n * n),
    veg = new Float32Array(n * n),
    lo = new Float32Array(n * n).fill(1e9);
  let tagged = 0;
  for (let i = 0; i < pts.length; i += 4) if (pts[i + 3] === 1) tagged++;
  const useTag = tagged > 500;
  for (let i = 0; i < pts.length; i += 4) {
    const x = pts[i],
      y = pts[i + 1],
      z = pts[i + 2],
      c = pts[i + 3];
    if (c < 0) continue;
    const a = Math.floor((x - x0) / cell),
      b = Math.floor((z - z0) / cell);
    if (a < 0 || b < 0 || a >= n || b >= n) continue;
    const k = b * n + a;
    if (useTag && (c === 2 || c === 3 || c === 5)) {
      veg[k]++;
      continue;
    }
    sum[k] += y;
    cnt[k]++;
    if (y < lo[k]) lo[k] = y;
  }
  const H = new Float32Array(n * n),
    known = new Uint8Array(n * n),
    off = new Float32Array(n * n);
  let any = 0;
  for (let b = 0; b < n; b++)
    for (let a = 0; a < n; a++) {
      const k = b * n + a;
      H[k] = base(x0 + (a + 0.5) * cell, z0 + (b + 0.5) * cell);
      if (cnt[k]) {
        const y = useTag ? sum[k] / cnt[k] : lo[k];
        off[k] = y - H[k];
        known[k] = 1;
        any++;
      }
    }
  let K = known.slice();
  for (let it = 0; it < 12; it++) {
    const K2 = K.slice();
    for (let b = 1; b < n - 1; b++)
      for (let a = 1; a < n - 1; a++) {
        const k = b * n + a;
        if (K[k]) continue;
        let s = 0,
          m = 0;
        for (const q of [k - 1, k + 1, k - n, k + n])
          if (K[q]) {
            s += off[q];
            m++;
          }
        if (m) {
          off[k] = s / m;
          K2[k] = 2;
        }
      }
    K = K2;
  }
  for (let k = 0; k < n * n; k++) H[k] += off[k];
  const seen = new Float32Array(n * n),
    green = new Float32Array(n * n);
  for (let b = 2; b < n - 2; b++)
    for (let a = 2; a < n - 2; a++) {
      let s = 0,
        v = 0,
        t = 0;
      for (let j = -2; j <= 2; j++)
        for (let i = -2; i <= 2; i++) {
          const k = (b + j) * n + a + i;
          s += known[k];
          v += veg[k];
          t += cnt[k] + veg[k];
        }
      seen[b * n + a] = s / 25;
      green[b * n + a] = t ? v / t : 0;
    }
  const at = (A, x, z, d) => {
    const fx = (x - x0) / cell - 0.5,
      fz = (z - z0) / cell - 0.5;
    if (fx < 0 || fz < 0 || fx >= n - 1 || fz >= n - 1) return d;
    const a = fx | 0,
      b = fz | 0,
      u = fx - a,
      v = fz - b,
      k = b * n + a;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + n] * (1 - u) + A[k + n + 1] * u) * v;
  };
  return {
    any,
    height: (x, z) => at(H, x, z, null) ?? base(x, z),
    seen: (x, z) => at(seen, x, z, 0),
    green: (x, z) => at(green, x, z, 0),
    cam,
  };
}

export async function loadSeams(ctx) {
  try {
    const r = await fetch(new URL('../terrain/data/form.bin', ctx.url('./index.js')));
    if (!r.ok) return null;
    const buf = await new Response(
      new Blob([await r.arrayBuffer()]).stream().pipeThrough(new DecompressionStream('deflate-raw')),
    ).arrayBuffer();
    const ml = new Uint32Array(buf, 0, 1)[0],
      m = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, ml))),
      U = new Uint8Array(buf);
    const M = m.mw * m.mh,
      N = m.gw * m.gh,
      C = U.subarray(4 + ml + M * 3 + N * 2, 4 + ml + M * 3 + N * 6);
    if (!(N > 0) || C.length < N * 4 || !m.gc) return null;
    const at = (x, z, out = [0, 0, 0, 0]) => {
      const fi = (x - m.gx) / m.gc,
        fj = (z - m.gz) / m.gc;
      if (fi < 0 || fj < 0 || fi >= m.gw - 1 || fj >= m.gh - 1) {
        out[0] = out[1] = out[2] = out[3] = 0;
        return out;
      }
      const i = fi | 0,
        j = fj | 0,
        u = fi - i,
        v = fj - j,
        k = (j * m.gw + i) * 4,
        w = m.gw * 4;
      for (let c = 0; c < 4; c++)
        out[c] =
          ((C[k + c] * (1 - u) + C[k + 4 + c] * u) * (1 - v) + (C[k + w + c] * (1 - u) + C[k + w + 4 + c] * u) * v) /
          255;
      return out;
    };
    return { at, cell: m.gc };
  } catch (e) {
    return null;
  }
}
