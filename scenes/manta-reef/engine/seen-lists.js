const FILL = `
@group(0) @binding(0) var<storage, read> src: array<u32>;
@group(0) @binding(1) var<storage, read> rec: array<vec4u>;
@group(0) @binding(2) var<storage, read_write> dst: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u, @builtin(num_workgroups) nw: vec3u) {
  let k = g.x + g.y * nw.x * 64u; if (k >= arrayLength(&rec)) { return; }
  let r = rec[k]; var m = r.z; var o = r.y * 3u;
  for (var i = 0u; i < 32u && m != 0u; i++) {
    let s = (r.x + firstTrailingBit(m)) * 3u; m &= m - 1u;
    dst[o] = src[s]; dst[o + 1u] = src[s + 1u]; dst[o + 2u] = src[s + 2u]; o += 3u;
  }
}`;

export const readable = (d, size) => size <= Math.min(d.limits.maxStorageBufferBindingSize, d.limits.maxBufferSize);

export function maskWriter() {
  let W = new Uint32Array(4 << 16),
    n = 0,
    start = 0,
    at = 0,
    out = 0,
    mask = 0;
  const flush = () => {
    if (!mask) return;
    if (n + 4 > W.length) {
      const B = new Uint32Array(W.length * 2);
      B.set(W);
      W = B;
    }
    W[n] = at;
    W[n + 1] = out;
    W[n + 2] = mask;
    n += 4;
    out += pop(mask);
    mask = 0;
  };
  return {
    seek(o) {
      flush();
      out = o;
    },
    add(t) {
      if (mask && t - at >= 32) flush();
      if (!mask) at = t;
      mask |= 1 << (t - at);
    },
    end() {
      flush();
      const r = { from: start, count: (n - start) / 4 };
      n = Math.ceil(n / 64) * 64;
      if (n > W.length) {
        const B = new Uint32Array(W.length * 2);
        B.set(W);
        W = B;
      }
      start = n;
      return r;
    },
    words: () => W.subarray(0, n),
  };
}
function pop(m) {
  m -= (m >>> 1) & 0x55555555;
  m = (m & 0x33333333) + ((m >>> 2) & 0x33333333);
  return Math.imul((m + (m >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

export async function seenLists(d, src, length) {
  const BU = GPUBufferUsage;
  if (!src || !(src.usage & BU.STORAGE) || src.size !== length * 4 || !readable(d, src.size)) return null;
  try {
    const C = GPUShaderStage.COMPUTE;
    const layout = d.createBindGroupLayout({
      label: 'seen.fill',
      entries: ['read-only-storage', 'read-only-storage', 'storage'].map((type, binding) => ({
        binding,
        visibility: C,
        buffer: { type },
      })),
    });
    const pipe = await d.createComputePipelineAsync({
      label: 'seen.fill',
      layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
      compute: { module: d.createShaderModule({ code: FILL, label: 'seen.fill' }), entryPoint: 'main' },
    });
    return (words, lists) => {
      const most = Math.max(16, ...lists.map((l) => l.n * 4));
      const rec = d.createBuffer({
        label: 'seen.masks',
        size: Math.max(256, words.byteLength),
        usage: BU.STORAGE,
        mappedAtCreation: true,
      });
      new Uint32Array(rec.getMappedRange()).set(words);
      rec.unmap();
      const out = d.createBuffer({ label: 'seen.i', size: most, usage: BU.INDEX | BU.STORAGE });
      let held = null,
        left = lists.length;
      const bytes = most + rec.size;
      return lists.map((l) => {
        const bg = l.count
          ? d.createBindGroup({
              layout,
              entries: [{ buffer: src }, { buffer: rec, offset: l.from * 4, size: l.count * 16 }, { buffer: out }].map(
                (resource, binding) => ({ binding, resource }),
              ),
            })
          : null;
        const groups = Math.ceil(l.count / 64),
          nx = Math.min(groups, 32768),
          ny = Math.ceil(groups / Math.max(nx, 1));
        let gone = false;
        const h = {
          size: Math.max(16, l.n * 4),
          out,
          bytes,
          fill() {
            if (held === h || gone) return out;
            held = h;
            if (bg) {
              const enc = d.createCommandEncoder({ label: 'seen.fill' }),
                c = enc.beginComputePass({ label: 'seen.fill' });
              c.setPipeline(pipe);
              c.setBindGroup(0, bg);
              c.dispatchWorkgroups(nx, ny);
              c.end();
              d.queue.submit([enc.finish()]);
            }
            return out;
          },
          destroy() {
            if (gone) return;
            gone = true;
            if (!--left) {
              rec.destroy();
              out.destroy();
            }
          },
        };
        return h;
      });
    };
  } catch {
    return null;
  }
}
