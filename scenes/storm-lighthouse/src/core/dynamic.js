import { createBuffer } from '../engine/gpu.js';

export const GF = ['rgba16float', 'rg32float', 'rgba8unorm', 'rgba8unorm', 'rg16float'];
const ATTR = /* wgsl */ `
struct DA { @location(0) a0: vec4f, @location(1) a1: vec4f, @location(2) uv: vec2f, @location(3) p: vec3f, @location(4) n: vec3f, @location(5) q: vec3f };
struct DM { c: array<vec4f, 3>, o: array<vec4f, 3> };
@group(1) @binding(0) var<uniform> dm: DM;
`;
const VS =
  ATTR +
  /* wgsl */ `
struct VO { @builtin(position) pos: vec4f, @location(0) n: vec3f, @location(1) uv: vec2f, @location(2) a0: vec4f, @location(3) a1: vec4f, @location(4) @interpolate(flat) m: u32, @location(5) cur: vec4f, @location(6) prev: vec4f };
@vertex fn vs(v: DA) -> VO {
  var o: VO; o.m = u32(round(v.a0.x * 255.0)) & 31u;
  let h = vec4f(v.p, 1.0); let g = vec4f(v.q, 1.0);
  let p = vec3f(dot(dm.c[0], h), dot(dm.c[1], h), dot(dm.c[2], h));
  let q = vec3f(dot(dm.o[0], g), dot(dm.o[1], g), dot(dm.o[2], g));
  o.n = normalize(vec3f(dot(dm.c[0].xyz, v.n), dot(dm.c[1].xyz, v.n), dot(dm.c[2].xyz, v.n)) + vec3f(0.0, 1e-7, 0.0));
  o.uv = v.uv; o.a0 = v.a0; o.a1 = v.a1;
  o.pos = frame.viewProj * vec4f(p, 1.0); o.cur = frame.viewProjNJ * vec4f(p, 1.0); o.prev = frame.prevViewProjNJ * vec4f(q, 1.0);
  return o;
}
struct GO { @location(0) a: vec4f, @location(1) b: vec2f, @location(2) c: vec4f, @location(3) d: vec4f, @location(4) e: vec2f };
@fragment fn fs(i: VO, @builtin(front_facing) ff: bool) -> GO {
  var o: GO; o.a = vec4f(normalize(i.n), f32(i.m | select(0u, 64u, !ff))); o.b = i.uv; o.c = vec4f(i.a0.yzw, 0.0); o.d = i.a1; o.e = velocityFromClip(i.cur, i.prev); return o;
}`;
const SH =
  '// #include shadowview\n' +
  ATTR.replace('@group(1)', '@group(2)') +
  `
@vertex fn vs(@location(3) p: vec3f) -> @builtin(position) vec4f { let h = vec4f(p, 1.0); return shadowView.viewProj * vec4f(dot(dm.c[0], h), dot(dm.c[1], h), dot(dm.c[2], h), 1.0); }`;

const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

export class DynamicMeshes {
  constructor(engine) {
    this.e = engine;
    this.list = [];
    this.ready = null;
  }
  get casters() {
    return this.list.some((m) => m.shadow && m.visible);
  }
  init() {
    if (this.ready) return this.ready;
    const d = this.e.device,
      V = GPUShaderStage.VERTEX;
    this.lay = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: V, buffer: {} }] });
    const cur = {
      arrayStride: 32,
      attributes: [
        { shaderLocation: 3, offset: 0, format: 'float32x3' },
        { shaderLocation: 4, offset: 16, format: 'float32x3' },
      ],
    };
    const g = this.e.shader('// #include common\n' + VS, 'dynGbuf');
    const depth = { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' };
    this.ready = Promise.all([
      d.createRenderPipelineAsync({
        label: 'dynGbuf',
        layout: this.e.pipelineLayout(this.lay),
        fragment: { module: g, entryPoint: 'fs', targets: GF.map((format) => ({ format })) },
        depthStencil: depth,
        vertex: {
          module: g,
          entryPoint: 'vs',
          buffers: [
            {
              arrayStride: 16,
              attributes: [
                { shaderLocation: 0, offset: 0, format: 'unorm8x4' },
                { shaderLocation: 1, offset: 4, format: 'unorm8x4' },
                { shaderLocation: 2, offset: 8, format: 'float32x2' },
              ],
            },
            cur,
            { arrayStride: 32, attributes: [{ shaderLocation: 5, offset: 0, format: 'float32x3' }] },
          ],
        },
      }),
      d.createRenderPipelineAsync({
        label: 'dynShadow',
        layout: this.e.pipelineLayout(this.e.viewLayout, this.lay),
        depthStencil: depth,
        vertex: {
          module: this.e.shader(SH, 'dynShadow'),
          entryPoint: 'vs',
          buffers: [{ arrayStride: 32, attributes: [{ shaderLocation: 3, offset: 0, format: 'float32x3' }] }],
        },
      }),
    ]).then(([a, b]) => {
      this.pg = a;
      this.ps = b;
    });
    return this.ready;
  }
  async addMesh(geo, { name = 'dyn', shadow = true, deform = true, update = null, matrix = ID, owner = null } = {}) {
    await this.init();
    const d = this.e.device,
      n = geo.nv,
      B = GPUBufferUsage;
    const attr = new ArrayBuffer(n * 16),
      au = new Uint32Array(attr);
    const pos = new Float32Array(n * 8);
    for (let i = 0; i < n; i++) {
      au[i * 4] = geo.u[i * 8 + 6];
      au[i * 4 + 1] = geo.u[i * 8 + 7];
      au[i * 4 + 2] = geo.u[i * 8 + 4];
      au[i * 4 + 3] = geo.u[i * 8 + 5];
      for (let k = 0; k < 3; k++) {
        pos[i * 8 + k] = geo.f[i * 8 + k];
        pos[i * 8 + 4 + k] = geo.s[i * 32 + 12 + k] / 127;
      }
    }
    const idx = geo.idx.slice(0, geo.ni),
      use = B.VERTEX | B.STORAGE | B.COPY_SRC;
    const bufs = [createBuffer(d, pos, use, name), createBuffer(d, pos, use, name + '.prev')];
    const U = new Float32Array(24);
    U.set(matrix, 0);
    U.set(matrix, 12);
    const ub = createBuffer(d, U, B.UNIFORM, name + '.xf');
    const m = {
      name,
      owner,
      shadow,
      deform,
      update,
      count: n,
      indices: geo.ni,
      visible: true,
      verts: pos,
      index: idx,
      matrix: Array.from(matrix),
      _cur: 0,
      _dirty: false,
      _fresh: true,
      _attr: createBuffer(d, new Uint32Array(attr), B.VERTEX),
      _ib: createBuffer(d, idx, B.INDEX),
      _ub: ub,
      _U: U,
      _bufs: bufs,
      _bg: d.createBindGroup({ layout: this.lay, entries: [{ binding: 0, resource: { buffer: ub } }] }),
      get buffer() {
        return this._bufs[this._next];
      },
      gpuWritten() {
        this._gpu = true;
      },
      write() {
        this._dirty = true;
      },
      setVertex(i, x, y, z) {
        const o = i * 8;
        pos[o] = x;
        pos[o + 1] = y;
        pos[o + 2] = z;
        this._dirty = true;
      },
      recomputeNormals() {
        for (let i = 0; i < n; i++) {
          pos[i * 8 + 4] = pos[i * 8 + 5] = pos[i * 8 + 6] = 0;
        }
        for (let t = 0; t < idx.length; t += 3) {
          const a = idx[t] * 8,
            b = idx[t + 1] * 8,
            c = idx[t + 2] * 8;
          const ux = pos[b] - pos[a],
            uy = pos[b + 1] - pos[a + 1],
            uz = pos[b + 2] - pos[a + 2],
            vx = pos[c] - pos[a],
            vy = pos[c + 1] - pos[a + 1],
            vz = pos[c + 2] - pos[a + 2];
          const nx = uy * vz - uz * vy,
            ny = uz * vx - ux * vz,
            nz = ux * vy - uy * vx;
          for (const o of [a, b, c]) {
            pos[o + 4] += nx;
            pos[o + 5] += ny;
            pos[o + 6] += nz;
          }
        }
        for (let i = 0; i < n; i++) {
          const o = i * 8 + 4,
            l = Math.hypot(pos[o], pos[o + 1], pos[o + 2]) || 1;
          pos[o] /= l;
          pos[o + 1] /= l;
          pos[o + 2] /= l;
        }
        this._dirty = true;
      },
      remove: () => {
        const k = this.list.indexOf(m);
        if (k >= 0) this.list.splice(k, 1);
        [m._attr, m._ib, ub, ...bufs].forEach((b) => b.destroy());
      },
    };
    m._next = 1;
    this.list.push(m);
    return m;
  }
  on(m) {
    return m.visible && !(m.owner && this.e.hidden.has(m.owner));
  }
  anyCaster() {
    return !!this.ps && this.list.some((m) => m.shadow && this.on(m));
  }
  prepare(enc, fr) {
    const q = this.e.device.queue;
    for (const m of this.list) {
      if (m.owner && this.e.hidden.has(m.owner)) continue;
      m._next = m._cur ^ 1;
      m._gpu = false;
      m._dirty = false;
      m.update?.(fr, m, enc);
      const keep = fr.historyValid && !m._fresh;
      if (m._dirty) {
        q.writeBuffer(m._bufs[m._next], 0, m.verts);
        m._cur = m._next;
        m._prev = m._next ^ 1;
      } else if (m._gpu) {
        m._cur = m._next;
        m._prev = m._next ^ 1;
      } else m._prev = m._cur;
      if (!keep) m._prev = m._cur;
      if (keep) m._U.copyWithin(12, 0, 12);
      else m._U.set(m.matrix, 12);
      m._U.set(m.matrix, 0);
      q.writeBuffer(m._ub, 0, m._U);
      m._fresh = false;
    }
  }
  draw(pass) {
    if (!this.pg) return;
    let set = false;
    for (const m of this.list) {
      if (!this.on(m)) continue;
      if (!set) {
        pass.setPipeline(this.pg);
        set = true;
      }
      pass.setBindGroup(1, m._bg);
      pass.setVertexBuffer(0, m._attr);
      pass.setVertexBuffer(1, m._bufs[m._cur]);
      pass.setVertexBuffer(2, m._bufs[m._prev]);
      pass.setIndexBuffer(m._ib, 'uint32');
      pass.drawIndexed(m.indices);
    }
  }
  drawShadow(pass) {
    if (!this.ps) return;
    let set = false;
    for (const m of this.list) {
      if (!m.shadow || !this.on(m)) continue;
      if (!set) {
        pass.setPipeline(this.ps);
        set = true;
      }
      pass.setBindGroup(2, m._bg);
      pass.setVertexBuffer(0, m._bufs[m._cur]);
      pass.setIndexBuffer(m._ib, 'uint32');
      pass.drawIndexed(m.indices);
    }
  }
}
