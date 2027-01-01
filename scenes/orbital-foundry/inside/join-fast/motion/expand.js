// Expands stored shapes into frames on the GPU, so only the shapes are uploaded.
import { unpackRows } from './basis.js';
const CODE = `
struct U { np: u32, K: u32, F: u32, nfix: u32, fq: i32, pad0: u32, pad1: u32, pad2: u32 };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> rows: array<u32>;
@group(0) @binding(2) var<storage, read> w: array<f32>;
@group(0) @binding(3) var<storage, read_write> o: array<u32>;
@group(0) @binding(4) var<storage, read> fix: array<i32>;
fn r(i: u32) -> f32 { let v = rows[i >> 1u]; return f32(extractBits(bitcast<i32>(v), (i & 1u) * 16u, 16u)); }
fn q(v: f32) -> u32 { return bitcast<u32>(clamp(i32(floor(v + 0.5)), -32767, 32767)) & 0xffffu; }
@compute @workgroup_size(64) fn expand(@builtin(global_invocation_id) g: vec3u) {
  let c = g.x; let f = g.y; if (c >= u.np || f >= u.F) { return; }
  let N = u.np * 3u; let i = c * 3u;
  var a = vec3f(r(i), r(i + 1u), r(i + 2u));
  for (var k = 0u; k < u.K; k++) { let b = (k + 1u) * N + i; a += w[f * u.K + k] * vec3f(r(b), r(b + 1u), r(b + 2u)); }
  let p = (f * u.np + c) * 2u; o[p] = q(a.x) | (q(a.y) << 16u); o[p + 1u] = q(a.z);
}
fn s16(v: u32) -> i32 { return extractBits(bitcast<i32>(v), 0u, 16u); }
@compute @workgroup_size(64) fn correct(@builtin(global_invocation_id) g: vec3u) {
  let c = g.x; let f = g.y; if (c >= u.np || f >= u.F) { return; }
  let s = fix[c]; let e = fix[c + 1u]; if (s == e) { return; }
  let p = (f * u.np + c) * 2u; let lo = o[p];
  var v = vec3i(s16(lo), s16(lo >> 16u), s16(o[p + 1u]));
  let base = i32(u.np) + 1;
  for (var j = s; j < e; j++) { let ax = fix[base + j]; v[ax] = clamp(v[ax] + fix[base + i32(u.nfix) + j * i32(u.F) + i32(f)] * u.fq, -32767, 32767); }
  o[p] = (bitcast<u32>(v.x) & 0xffffu) | ((bitcast<u32>(v.y) & 0xffffu) << 16u); o[p + 1u] = bitcast<u32>(v.z) & 0xffffu;
}`;

export async function expander(device) {
  const module = device.createShaderModule({ code: CODE, label: 'motion expand' });
  const st = (b, type) => ({ binding: b, visibility: 4, buffer: { type } });
  const L = device.createBindGroupLayout({
    entries: [
      st(0, 'uniform'),
      st(1, 'read-only-storage'),
      st(2, 'read-only-storage'),
      st(3, 'storage'),
      st(4, 'read-only-storage'),
    ],
  });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [L] });
  const [p1, p2] = await Promise.all(
    ['expand', 'correct'].map((entryPoint) =>
      device.createComputePipelineAsync({ label: 'motion_' + entryPoint, layout, compute: { module, entryPoint } }),
    ),
  );
  const tmp = [];
  const up = (a, usage = GPUBufferUsage.STORAGE) => {
    const b = device.createBuffer({
      size: Math.max(32, Math.ceil(a.byteLength / 16) * 16),
      usage,
      mappedAtCreation: true,
    });
    new Uint8Array(b.getMappedRange()).set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
    b.unmap();
    tmp.push(b);
    return b;
  };
  return {
    run(B, np, F, into) {
      const N = np * 3,
        rows = B.un || unpackRows(B.rows, B.K + 1, N),
        nf = B.fix ? B.fix.length : 0;
      const fix = new Int32Array(np + 1 + nf * (1 + F));
      if (nf) {
        const L2 = nf * F,
          o = B.res;
        let j = 0;
        for (let c = 0; c < np; c++) {
          fix[c] = j;
          while (j < nf && ((B.fix[j] / 3) | 0) === c) {
            fix[np + 1 + j] = B.fix[j] % 3;
            let p = 0;
            for (let f = 0; f < F; f++) {
              const i = j * F + f,
                e = o[i] | (o[L2 + i] << 8);
              p = ((p + ((e >>> 1) ^ -(e & 1))) << 16) >> 16;
              fix[np + 1 + nf + j * F + f] = p;
            }
            j++;
          }
        }
        fix[np] = j;
      }
      const U = new Int32Array([np, B.K, F, nf, B.fq || 0, 0, 0, 0]);
      const out =
        into ||
        device.createBuffer({
          label: 'chars deformer cache',
          size: Math.max(256, Math.ceil((F * np * 8) / 16) * 16),
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
        });
      const bg = device.createBindGroup({
        layout: L,
        entries: [up(U, GPUBufferUsage.UNIFORM), up(rows), up(B.w), out, up(fix)].map((buffer, binding) => ({
          binding,
          resource: { buffer },
        })),
      });
      const enc = device.createCommandEncoder(),
        pass = enc.beginComputePass({ label: 'motion expand' });
      pass.setBindGroup(0, bg);
      pass.setPipeline(p1);
      pass.dispatchWorkgroups(Math.ceil(np / 64), F);
      if (nf) {
        pass.setPipeline(p2);
        pass.dispatchWorkgroups(Math.ceil(np / 64), F);
      }
      globalThis.__mf?.(!B.un && rows, fix);
      pass.end();
      device.queue.submit([enc.finish()]);
      return out;
    },
    done() {
      for (const b of tmp) b.destroy();
      tmp.length = 0;
    },
  };
}
