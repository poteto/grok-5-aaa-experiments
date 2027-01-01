const LIB = /* wgsl */ `
fn m_hash(x: u32) -> u32 {
  var s = x * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w;
}
fn m_h(c: vec2i, s: i32) -> u32 {
  return m_hash((bitcast<u32>(c.x) * 1597334677u) ^ m_hash(bitcast<u32>(c.y) + u32(s) * 3812015801u));
}
fn m_r1(c: vec2i, s: i32) -> f32 { return f32(m_h(c, s) >> 8u) / 16777216.0; }
fn m_r2(c: vec2i, s: i32) -> vec2f { let h = m_h(c, s); return vec2f(f32(h & 65535u), f32(h >> 16u)) / 65535.0; }
fn m_r4(c: vec2i, s: i32) -> vec4f {
  let h = m_h(c, s); let g = m_hash(h);
  return vec4f(f32(h & 65535u), f32(h >> 16u), f32(g & 65535u), f32(g >> 16u)) / 65535.0;
}
fn m_wrap(c: vec2i, p: vec2i) -> vec2i { return ((c % p) + p) % p; }
fn m_grad(c: vec2i, s: i32) -> vec2f { let a = m_r1(c, s) * 6.2831853; return vec2f(cos(a), sin(a)); }

fn m_gn(q: vec2f, per: vec2i, s: i32) -> f32 {
  let i = floor(q); let f = q - i; let c = vec2i(i); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let a = m_wrap(c, per); let b = m_wrap(c + 1, per);
  return 1.5 * mix(mix(dot(m_grad(a, s), f), dot(m_grad(vec2i(b.x, a.y), s), f - vec2f(1, 0)), u.x),
                   mix(dot(m_grad(vec2i(a.x, b.y), s), f - vec2f(0, 1)), dot(m_grad(b, s), f - 1.0), u.x), u.y);
}
fn m_fbm(uv: vec2f, p0: vec2i, oct: i32, s: i32) -> f32 { var r = 0.0; var a = 0.5; var p = p0;
  for (var i = 0; i < min(oct, 10); i++) {
    r += a * m_gn(uv * vec2f(p) + f32(i) * 0.37, p, s + i); p *= 2; a *= 0.5;
  }
  return r;
  }
fn m_ridge(uv: vec2f, p0: vec2i, oct: i32, s: i32) -> f32 { var r = 0.0; var a = 0.5; var p = p0; var w = 1.0;
  for (var i = 0; i < min(oct, 10); i++) {
    var n = 1.0 - min(abs(m_gn(uv * vec2f(p) + f32(i) * 0.61, p, s + i)), 1.0); n *= n; r += n * a * w;
    w = clamp(n * 1.6, 0.2, 1.0); p *= 2; a *= 0.5;
  }
  return r;
  }

struct MCell { e: f32, d: f32, o: vec2f, c: vec2i };
fn m_vor(q: vec2f, per: vec2i, s: i32, j: f32) -> MCell {
  let i = vec2i(floor(q)); let f = q - floor(q); var md = 9.0; var mr = vec2f(0); var mc = vec2i(0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let o = vec2i(x, y); let r = vec2f(o) + 0.5 + (m_r2(m_wrap(i + o, per), s) - 0.5) * j - f; let d = dot(r, r);
      if (d < md) { md = d; mr = r; mc = o; }
    }
  }
  var e = 9.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let o = mc + vec2i(x, y); let r = vec2f(o) + 0.5 + (m_r2(m_wrap(i + o, per), s) - 0.5) * j - f; let df = r - mr;
      if (dot(df, df) > 1e-5) { e = min(e, dot(0.5 * (mr + r), normalize(df))); }
    }
  }
  return MCell(e, sqrt(md), -mr, m_wrap(i + mc, per));
}
`;

export class Gen {
  constructor(device) {
    this.d = device;
    this.bytes = 0;
    this.all = [];
  }
  ubo(size) {
    const b = this.d.createBuffer({ size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.all.push(b);
    return b;
  }
  sbo(a) {
    const b = this.d.createBuffer({
      size: Math.ceil(a.byteLength / 16) * 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.d.queue.writeBuffer(b, 0, a);
    this.all.push(b);
    this.bytes += a.byteLength;
    return b;
  }
  dispose() {
    for (const t of this.all) t.destroy();
    this.all = [];
  }
  tex(w, h, format, { layers = 1, mips = 1, storage = true } = {}) {
    const U = GPUTextureUsage;
    let usage = U.TEXTURE_BINDING | U.COPY_SRC | U.COPY_DST;
    if (storage) usage |= U.STORAGE_BINDING;
    const t = this.d.createTexture({ size: [w, h, layers], format, mipLevelCount: mips, usage });
    const bpp = { rgba32float: 16, rgba16float: 8, rg16float: 4, r32float: 4, rgba8unorm: 4, r8unorm: 1 }[format] || 4;
    const b = w * h * layers * bpp * (mips > 1 ? 1.34 : 1);
    this.bytes += b;
    this.all.push(t);
    const dim = layers > 1 ? '2d-array' : '2d';
    return {
      t,
      w,
      h,
      format,
      mips,
      layers,
      view: t.createView({ dimension: dim }),
      mip: (m) => t.createView({ dimension: dim, baseMipLevel: m, mipLevelCount: 1 }),
      destroy: () => {
        t.destroy();
        this.bytes -= b;
      },
    };
  }
  async kernel(label, decl, body, ws = '8,8,1') {
    let src = LIB;
    const entries = [];
    decl.forEach(([n, ty], b) => {
      const pre = `@group(0) @binding(${b}) `,
        e = { binding: b, visibility: GPUShaderStage.COMPUTE };
      if (ty === 'tex3') {
        src += `${pre}var ${n}: texture_3d<f32>;\n`;
        e.texture = { viewDimension: '3d' };
      } else if (ty === 'tex' || ty === 'arr') {
        src += `${pre}var ${n}: texture_2d${ty === 'arr' ? '_array' : ''}<f32>;\n`;
        e.texture = { viewDimension: ty === 'arr' ? '2d-array' : '2d' };
      } else if (ty === 'raw') {
        src += `${pre}var ${n}: texture_2d<f32>;\n`;
        e.texture = { sampleType: 'unfilterable-float' };
      } else if (ty === 'smp') {
        src += `${pre}var ${n}: sampler;\n`;
        e.sampler = {};
      } else if (ty.startsWith('buf')) {
        src += `${pre}var<storage, read_write> ${n}: array<${ty.slice(4)}>;\n`;
        e.buffer = { type: 'storage' };
      } else {
        const a = ty.startsWith('[]'),
          fm = a ? ty.slice(2) : ty;
        src += `${pre}var ${n}: texture_storage_2d${a ? '_array' : ''}<${fm}, write>;\n`;
        e.storageTexture = { format: fm, viewDimension: a ? '2d-array' : '2d' };
      }
      entries.push(e);
    });
    src += body.replace('@main', `@compute @workgroup_size(${ws}) fn main(@builtin(global_invocation_id) id: vec3u)`);
    const m = this.d.createShaderModule({ label, code: src });
    const bgl = this.d.createBindGroupLayout({ entries });
    try {
      var p = await this.d.createComputePipelineAsync({
        label: 'materials/' + label,
        layout: this.d.createPipelineLayout({ bindGroupLayouts: [bgl] }),
        compute: { module: m, entryPoint: 'main' },
      });
    } catch (err) {
      const info = (await m.getCompilationInfo()).messages.filter((x) => x.type === 'error').slice(0, 3);
      throw new Error(
        `${label}: ${info.map((x) => x.message + ' >> ' + src.split('\n')[x.lineNum - 1]).join('\n') || err.message}`,
      );
    }
    return {
      run: (res, x, y = 1, z = 1, pass) => {
        const bg = this.d.createBindGroup({
          layout: bgl,
          entries: res.map((r, b) => ({
            binding: b,
            resource:
              r instanceof GPUBuffer
                ? { buffer: r }
                : r.view
                  ? decl[b][1].includes('float') || decl[b][1].includes('unorm')
                    ? r.mip(0)
                    : r.view
                  : r,
          })),
        });
        const go = (ps) => {
          ps.setPipeline(p);
          ps.setBindGroup(0, bg);
          ps.dispatchWorkgroups(Math.ceil(x / 8), Math.ceil(y / 8), z);
        };
        if (pass) go(pass);
        else {
          const e = this.d.createCommandEncoder(),
            ps = e.beginComputePass();
          go(ps);
          ps.end();
          this.d.queue.submit([e.finish()]);
        }
      },
    };
  }
  async mips(t) {
    const arr = t.layers > 1,
      k = t.format + arr;
    this.mk = this.mk || {};
    this.mk[k] =
      this.mk[k] ||
      (await this.kernel(
        'mip',
        [
          ['S', arr ? 'arr' : 'tex'],
          ['D', (arr ? '[]' : '') + t.format],
        ],
        arr
          ? `@main { let d = textureDimensions(D); if (id.x >= d.x || id.y >= d.y) { return; } let c = vec2i(id.xy) * 2; let l = i32(id.z);
         textureStore(D, id.xy, l, 0.25 * (textureLoad(S, c, l, 0) + textureLoad(S, c + vec2i(1, 0), l, 0) + textureLoad(S, c + vec2i(0, 1), l, 0) + textureLoad(S, c + vec2i(1, 1), l, 0))); }`
          : `@main { let d = textureDimensions(D); if (id.x >= d.x || id.y >= d.y) { return; } let c = vec2i(id.xy) * 2;
         textureStore(D, id.xy, 0.25 * (textureLoad(S, c, 0) + textureLoad(S, c + vec2i(1, 0), 0) + textureLoad(S, c + vec2i(0, 1), 0) + textureLoad(S, c + vec2i(1, 1), 0))); }`,
      ));
    const e = this.d.createCommandEncoder(),
      p = e.beginComputePass();
    for (let m = 1; m < t.mips; m++)
      this.mk[k].run([t.mip(m - 1), t.mip(m)], Math.max(1, t.w >> m), Math.max(1, t.h >> m), t.layers, p);
    p.end();
    this.d.queue.submit([e.finish()]);
  }
  upload(t, data, bpp, layer = 0) {
    this.d.queue.writeTexture(
      { texture: t.t, origin: [0, 0, layer] },
      data,
      { bytesPerRow: t.w * bpp, rowsPerImage: t.h },
      [t.w, t.h, 1],
    );
  }
  async readHalf(t, mip) {
    const w = Math.max(1, t.w >> mip),
      bpr = Math.ceil((w * 8) / 256) * 256,
      b = this.d.createBuffer({ size: bpr * w, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const e = this.d.createCommandEncoder();
    e.copyTextureToBuffer({ texture: t.t, mipLevel: mip }, { buffer: b, bytesPerRow: bpr }, [w, w]);
    this.d.queue.submit([e.finish()]);
    await b.mapAsync(GPUMapMode.READ);
    const s = new Uint16Array(b.getMappedRange()),
      o = new Float32Array(w * w * 4);
    const h = (x) => {
      const ex = (x >> 10) & 31,
        m = x & 1023,
        sg = x & 32768 ? -1 : 1;
      return ex ? sg * (1 + m / 1024) * 2 ** (ex - 15) : (sg * m) / 16777216;
    };
    for (let y = 0; y < w; y++) for (let i = 0; i < w * 4; i++) o[y * w * 4 + i] = h(s[(y * bpr) / 2 + i]);
    b.destroy();
    return o;
  }
  done() {
    return this.d.queue.onSubmittedWorkDone();
  }
}
