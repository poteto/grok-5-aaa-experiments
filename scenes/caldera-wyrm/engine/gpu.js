export const COMMON = /* wgsl */ `
const PI = 3.14159265;
const TAU = 6.2831853;
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn sat3(x: vec3f) -> vec3f { return clamp(x, vec3f(0), vec3f(1)); }
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn remap(v: f32, a: f32, b: f32, c: f32, d: f32) -> f32 { return c + (v - a) / (b - a) * (d - c); }
fn remapc(v: f32, a: f32, b: f32) -> f32 { return sat((v - a) / (b - a)); }
fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w;
}
fn h21(p: vec2i) -> f32 {
  return f32(pcg(bitcast<u32>(p.x) ^ pcg(bitcast<u32>(p.y) + 1013904223u)) >> 8u) / 16777216.0;
}
fn h22(p: vec2i) -> vec2f {
  let a = pcg((bitcast<u32>(p.x) * 1597334673u) ^ pcg(bitcast<u32>(p.y))); let b = pcg(a);
  return vec2f(f32(a >> 8u), f32(b >> 8u)) / 16777216.0;
}
fn h33(p: vec3i) -> vec3f {
  let a = pcg(bitcast<u32>(p.x) ^ pcg(bitcast<u32>(p.y) ^ pcg(bitcast<u32>(p.z)))); let b = pcg(a); let c = pcg(b);
  return vec3f(f32(a >> 8u), f32(b >> 8u), f32(c >> 8u)) / 16777216.0;
}
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
fn wrapi(i: vec2i, per: i32) -> vec2i { if (per == 0) { return i; } return ((i % per) + per) % per; }
fn vnoise(p: vec2f, per: i32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(wrapi(i, per)), h21(wrapi(i + vec2i(1, 0), per)), u.x), mix(h21(wrapi(i + vec2i(0, 1), per)), h21(wrapi(i + vec2i(1, 1), per)), u.x), u.y);
}
fn grad2(i: vec2i, per: i32) -> vec2f { let a = h21(wrapi(i, per)) * TAU; return vec2f(cos(a), sin(a)); }

fn gnoised(p: vec2f, per: i32) -> vec3f {
  let i = vec2i(floor(p)); let f = p - floor(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); let du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  let ga = grad2(i, per); let gb = grad2(i + vec2i(1, 0), per); let gc = grad2(i + vec2i(0, 1), per);
  let gd = grad2(i + vec2i(1, 1), per);
  let va = dot(ga, f); let vb = dot(gb, f - vec2f(1, 0)); let vc = dot(gc, f - vec2f(0, 1));
  let vd = dot(gd, f - vec2f(1, 1));
  let k = va - vb - vc + vd;
  return vec3f(va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * k,
    ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * k + vec2f(vb - va, vc - va)));
}
fn gnoise(p: vec2f, per: i32) -> f32 { return gnoised(p, per).x; }
fn fbm(p0: vec2f, oct: i32) -> f32 {
  var p = p0; var a = 0.5; var s = 0.0;
  for (var i = 0; i < min(oct, 16); i++) {
    s += a * gnoise(p, 0); p = mat2x2f(1.6, 1.2, -1.2, 1.6) * p + 17.3; a *= 0.5;
  }
  return s;
}
fn fbmT(p0: vec2f, per0: i32, oct: i32) -> f32 {
  var p = p0; var per = per0; var a = 0.5; var s = 0.0;
  for (var i = 0; i < min(oct, 16); i++) { s += a * gnoise(p, per); p = p * 2.0 + 3.0; per *= 2; a *= 0.5; }
  return s;
}

fn worley(p: vec2f, per: i32) -> vec3f {
  let i = vec2i(floor(p)); let f = fract(p); var d1 = 9.0; var d2 = 9.0; var id = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2i(x, y); let c = wrapi(i + o, per); let r = vec2f(o) + h22(c) * 0.85 + 0.075 - f; let d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = h21(c + 911); } else if (d < d2) { d2 = d; } } }
  return vec3f(sqrt(d1), sqrt(d2), id);
}
fn octEnc(n: vec3f) -> vec2f {
  var p = n.xz / (abs(n.x) + abs(n.y) + abs(n.z));
  if (n.y < 0.0) { p = (1.0 - abs(p.yx)) * select(vec2f(-1), vec2f(1), p >= vec2f(0)); } return p;
}
fn octDec(e: vec2f) -> vec3f {
  var n = vec3f(e.x, 1.0 - abs(e.x) - abs(e.y), e.y); let t = max(-n.y, 0.0); n.x += select(t, -t, n.x >= 0.0);
  n.z += select(t, -t, n.z >= 0.0); return normalize(n);
}
`;

const BPP = {
  r8unorm: 1,
  r16float: 2,
  rgba8unorm: 4,
  r32float: 4,
  rg16float: 4,
  rg32float: 8,
  rgba16float: 8,
  rgba32float: 16,
  depth32float: 4,
  rg11b10ufloat: 4,
  rg8unorm: 2,
  r32uint: 4,
  rg32uint: 8,
  rgba32uint: 16,
  rgb10a2unorm: 4,
  r16uint: 2,
  rg16unorm: 4,
  r16unorm: 2,
  rgba16unorm: 8,
  rg16uint: 4,
  rgba16uint: 8,
  r8uint: 1,
  rgba8uint: 4,
  'rgba8unorm-srgb': 4,
};

export class GPU {
  constructor(d, errors) {
    this.d = d;
    this.errors = errors;
    this.bytes = 0;
    this.lin = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    this.rep = d.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      addressModeW: 'repeat',
    });
    this.aniso = d.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      maxAnisotropy: 4,
    });
    this.named = { sLin: this.lin, sRep: this.rep, sAniso: this.aniso };
  }
  tex(w, h, format, o = {}) {
    const mips = o.mips || 1,
      layers = o.layers || 1,
      depth3 = o.d3 || 1;
    let usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST;
    if (format.startsWith('depth')) usage |= GPUTextureUsage.RENDER_ATTACHMENT;
    else if (o.usage !== undefined) usage = o.usage;
    else if (format.endsWith('-srgb')) usage |= o.render ? GPUTextureUsage.RENDER_ATTACHMENT : 0;
    else {
      usage |= GPUTextureUsage.STORAGE_BINDING;
      if (!o.d3 && o.render) usage |= GPUTextureUsage.RENDER_ATTACHMENT;
    }
    const t = this.d.createTexture({
      size: [w, h, o.d3 || layers],
      mipLevelCount: mips,
      format,
      usage,
      dimension: o.d3 ? '3d' : '2d',
      label: o.label,
    });
    const bytes = w * h * layers * depth3 * (BPP[format] || 4) * (mips > 1 ? 1.34 : 1);
    this.bytes += bytes;
    const dim = o.d3 ? '3d' : layers > 1 || o.array ? '2d-array' : '2d';
    return {
      t,
      w,
      h,
      format,
      mips,
      layers,
      view: t.createView({ dimension: dim }),
      mip: (m, layer) =>
        layer === undefined
          ? t.createView({ baseMipLevel: m, mipLevelCount: 1, dimension: dim })
          : t.createView({
              baseMipLevel: m,
              mipLevelCount: 1,
              baseArrayLayer: layer,
              arrayLayerCount: 1,
              dimension: '2d',
            }),
      destroy: () => {
        t.destroy();
        this.bytes -= bytes;
      },
    };
  }
  buf(size, usage, data) {
    const b = this.d.createBuffer({
      size: Math.max(16, Math.ceil(size / 16) * 16),
      usage: usage | GPUBufferUsage.COPY_DST,
    });
    this.bytes += size;
    if (data) {
      if (data.byteLength % 4) {
        const c = new Uint8Array(data.byteLength + 2);
        c.set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
        data = c;
      }
      this.d.queue.writeBuffer(b, 0, data);
    }
    return b;
  }
  ubo(size) {
    return this.buf(size, GPUBufferUsage.UNIFORM);
  }
  sbo(size, data, extra = 0) {
    return this.buf(size, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | extra, data);
  }
  static prune(src) {
    const re = /\bfn\s+(\w+)\s*\(/g,
      attr = /@\w+\s*(\((?:[^()]|\([^()]*\))*\))?\s*$/,
      fns = [];
    let m;
    while ((m = re.exec(src))) {
      let k = src.indexOf('{', re.lastIndex),
        d = 0;
      if (k < 0) return src;
      for (; k < src.length; k++) {
        const c = src[k];
        if (c === '{') d++;
        else if (c === '}' && --d === 0) break;
      }
      let a = m.index,
        entry = false,
        am;
      while ((am = attr.exec(src.slice(Math.max(0, a - 200), a)))) {
        a -= am[0].length;
        if (/^@(vertex|fragment|compute)\b/.test(am[0])) entry = true;
      }
      fns.push({ name: m[1], a, b: k + 1, entry });
      re.lastIndex = k;
    }
    if (!fns.some((f) => f.entry)) return src;
    const by = new Map(fns.map((f) => [f.name, f])),
      todo = fns.filter((f) => f.entry),
      live = new Set(todo);
    while (todo.length) {
      const f = todo.pop();
      for (const w of src.slice(f.a, f.b).match(/\b[A-Za-z_]\w*(?=\s*[(<])/g) || []) {
        const q = by.get(w);
        if (q && !live.has(q)) {
          live.add(q);
          todo.push(q);
        }
      }
    }
    let out = '',
      at = 0;
    for (const f of fns)
      if (!live.has(f)) {
        out += src.slice(at, f.a) + src.slice(f.a, f.b).replace(/[^\n]/g, '');
        at = f.b;
      }
    return out + src.slice(at);
  }
  static parse(code) {
    const out = [],
      seen = new Set();
    let i = 0;
    let src = GPU.prune(code.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, (c) => c.replace(/[^\n]/g, '')));
    const IN = /[ \t]*@in\s+(uniform|ro|rw|tex|tex3|texA|texD|smp|smpC|texU)\s+(\w+)\s*(?::\s*([^;]+))?;/g;
    const used = new Set(src.replace(IN, '').match(/[A-Za-z_]\w*/g));
    const res = src
      .replace(IN, (_, k, name, ty) => {
        if (seen.has(name) || !used.has(name)) return '';
        seen.add(name);
        const b = i++;
        out.push({ name, b, k, ty });
        const pre = `@group(0) @binding(${b}) var`;
        return {
          uniform: `${pre}<uniform> ${name}: ${ty};`,
          ro: `${pre}<storage, read> ${name}: ${ty};`,
          rw: `${pre}<storage, read_write> ${name}: ${ty};`,
          tex: `${pre} ${name}: texture_2d<f32>;`,
          texU: `${pre} ${name}: texture_2d<u32>;`,
          tex3: `${pre} ${name}: texture_3d<f32>;`,
          texA: `${pre} ${name}: texture_2d_array<f32>;`,
          texD: `${pre} ${name}: texture_depth_2d;`,
          smp: `${pre} ${name}: sampler;`,
          smpC: `${pre} ${name}: sampler_comparison;`,
        }[k];
      })
      .replace(/[ \t]*@out\s+(tex|tex3|texA)\s+(\w+)\s*:\s*(\w+);/g, (_, k, name, f) => {
        const b = i++;
        out.push({ name, b, k: 'out' + k, f });
        return `@group(0) @binding(${b}) var ${name}: texture_storage_${{ tex: '2d', tex3: '3d', texA: '2d_array' }[k]}<${f}, write>;`;
      });
    return { code: COMMON + res, binds: out };
  }
  layout(binds, vis) {
    return this.d.createBindGroupLayout({
      entries: binds.map(({ b, k, f }) => {
        const e = { binding: b, visibility: vis };
        if (k === 'rw' && vis !== GPUShaderStage.COMPUTE) e.visibility = GPUShaderStage.FRAGMENT;
        if (k === 'uniform') e.buffer = { type: 'uniform' };
        else if (k === 'ro') e.buffer = { type: 'read-only-storage' };
        else if (k === 'rw') e.buffer = { type: 'storage' };
        else if (k === 'smp') e.sampler = { type: 'filtering' };
        else if (k === 'smpC') e.sampler = { type: 'comparison' };
        else if (k === 'texU') e.texture = { sampleType: 'uint' };
        else if (k === 'tex') e.texture = { sampleType: 'float' };
        else if (k === 'tex3') e.texture = { sampleType: 'float', viewDimension: '3d' };
        else if (k === 'texA') e.texture = { sampleType: 'float', viewDimension: '2d-array' };
        else if (k === 'texD') e.texture = { sampleType: 'depth' };
        else
          e.storageTexture = {
            access: 'write-only',
            format: f,
            viewDimension: { outtex: '2d', outtex3: '3d', outtexA: '2d-array' }[k],
          };
        return e;
      }),
    });
  }
  async module(label, code) {
    const P = GPU.parse(code);
    const m = this.d.createShaderModule({ label, code: P.code });
    if (this.defer?.active) return { ...P, m };
    await this.check(label, m, P.code);
    return { ...P, m };
  }
  async check(label, m, code) {
    const P = { code };
    const info = await m.getCompilationInfo();
    const errs = info.messages.filter((x) => x.type === 'error');
    if (errs.length) {
      const lines = P.code.split('\n');
      const msg = (
        `${label}: ` +
        errs
          .slice(0, 4)
          .map((x) => `${x.lineNum}: ${x.message} >> ${lines[x.lineNum - 1]}`)
          .join('\n')
      ).replace(/\n\s*\n[\s\S]*?(?=\n\d+:|$)/g, '');
      console.error('SHADER ' + msg);
      throw new Error(msg);
    }
  }
  wrap(pipe, bgl, binds, label) {
    const w = {
      pipe,
      label,
      bind: (map = {}) =>
        this.d.createBindGroup({
          label,
          layout: bgl,
          entries: binds.map(({ name, b, k }) => {
            const r = map[name] ?? this.named[name];
            if (!r) throw new Error(`${label}: missing ${name}`);
            return {
              binding: b,
              resource:
                r instanceof GPUBuffer ? { buffer: r } : k.startsWith('out') && r.mips > 1 ? r.mip(0) : r.view || r,
            };
          }),
        }),
    };
    if (this.defer?.active && pipe.ready)
      pipe.ready.then(() => {
        if (pipe.real) w.pipe = pipe.real;
      });
    return w;
  }
  async compute(label, code, o = {}) {
    const { m, binds } = await this.module(label, code);
    const bgl = this.layout(binds, GPUShaderStage.COMPUTE);
    const pipe = await this.d
      .createComputePipelineAsync({
        label,
        layout: this.d.createPipelineLayout({ bindGroupLayouts: [bgl] }),
        compute: { module: m, entryPoint: o.entry || 'main' },
      })
      .catch((e) => {
        throw new Error(label + ': ' + e.message);
      });
    return this.wrap(pipe, bgl, binds, label);
  }
  async render(label, code, o = {}) {
    const { m, binds } = await this.module(label, code);
    const bgl = this.layout(binds, GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT);
    const desc = {
      label,
      layout: this.d.createPipelineLayout({ bindGroupLayouts: [bgl] }),
      vertex: { module: m, entryPoint: o.vs || 'vs', ...(o.buffers && { buffers: o.buffers }) },
      primitive: { topology: o.topology || 'triangle-list', cullMode: o.cull || 'none' },
      fragment: {
        module: m,
        entryPoint: o.fs || 'fs',
        targets: (o.targets || ['rgba16float']).map((f) => (typeof f === 'string' ? { format: f } : f)),
      },
    };
    if (o.targets === null) delete desc.fragment;
    if (o.desc) Object.assign(desc, o.desc);
    if (o.depth !== false)
      desc.depthStencil = {
        format: 'depth32float',
        depthWriteEnabled: o.depthWrite ?? true,
        depthCompare: o.cmp || 'greater',
      };
    const pipe = await this.d.createRenderPipelineAsync(desc).catch((e) => {
      throw new Error(label + ': ' + e.message);
    });
    return this.wrap(pipe, bgl, binds, label);
  }
  disp(p, pipe, b, x, y, z = 1) {
    p.setPipeline(pipe.pipe);
    p.setBindGroup(0, b);
    p.dispatchWorkgroups(Math.ceil(x / 8), Math.ceil(y / 8), z);
  }
  upload(w, h, data, format = 'rgba32float', o) {
    if (!BPP[format]) throw new Error(`g.upload: unsupported format ${format}`);
    const t = this.tex(w, h, format, o);
    this.d.queue.writeTexture({ texture: t.t }, data, { bytesPerRow: w * BPP[format], rowsPerImage: h }, [
      w,
      h,
      o?.d3 || o?.layers || 1,
    ]);
    return t;
  }
  run(fn) {
    const e = this.d.createCommandEncoder();
    fn(e);
    this.d.queue.submit([e.finish()]);
  }
  dispatch(pipe, map, x, y = 1, z = 1) {
    const bg = pipe.bind(map);
    this.run((e) => {
      const p = e.beginComputePass();
      p.setPipeline(pipe.pipe);
      p.setBindGroup(0, bg);
      p.dispatchWorkgroups(x, y, z);
      p.end();
    });
  }
  async read(buf, n) {
    const r = this.d.createBuffer({ size: n, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    this.run((e) => e.copyBufferToBuffer(buf, 0, r, 0, n));
    await r.mapAsync(GPUMapMode.READ);
    const a = new Float32Array(r.getMappedRange().slice(0));
    r.destroy();
    return a;
  }
}
