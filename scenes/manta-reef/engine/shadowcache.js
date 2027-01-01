import { uniformBuffer, shaderModule, FULLSCREEN_VS } from './gpu.js';
import * as M from './math.js';

export const CACHE_PAD = 512;
export const CACHE_Z = 16;
const KEEP_EVERY = 20;
const CHANGES_TO_EXCLUDE = 3;

const COPY = `
@group(0) @binding(0) var src: texture_depth_2d;
@group(0) @binding(1) var<uniform> at: vec4i;
@fragment fn fs(i: FSOut) -> @builtin(frag_depth) f32 { return textureLoad(src, vec2i(i.pos.xy) + at.xy, 0); }`;

const watch = {
  still: new WeakSet(),
  written: new WeakSet(),
  moving: new WeakSet(),
  users: new WeakMap(),
  layout: new WeakMap(),
  on: false,
};

export function notePipeline(p, desc) {
  const code = String(desc.wgsl || '').replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '');
  if (
    !desc.fragment &&
    !(desc.bindGroupLayouts || []).length &&
    !/@group|@binding/.test(code) &&
    !/\bshadowView\b/.test(code.replace(/\bshadowView\s*\.\s*viewProj\b/g, ''))
  )
    watch.still.add(p);
  return p;
}
export function exclude(x) {
  if (x && typeof x === 'object') {
    watch.moving.add(x);
    touch(x, true);
  }
}

function touch(o, force) {
  const u = watch.users.get(o);
  if (u)
    for (const k of u) {
      if (force) k.cache.drop(k, 'excluded by a module');
      else k.dirty = true;
    }
}

function hook(obj, name, before) {
  const f = obj[name];
  if (f)
    obj[name] = function (...a) {
      before(...a);
      return f.apply(this, a);
    };
}

function startWatching(device) {
  if (watch.on) return;
  watch.on = true;
  hook(device.queue, 'writeBuffer', (b) => touch(b));
  const E = GPUCommandEncoder.prototype;
  hook(E, 'copyBufferToBuffer', (a, b, c) => touch(c instanceof GPUBuffer ? c : b));
  hook(E, 'clearBuffer', (b) => touch(b));
  const cbl = device.createBindGroupLayout.bind(device),
    cbg = device.createBindGroup.bind(device);
  device.createBindGroupLayout = (d) => {
    const l = cbl(d);
    watch.layout.set(l, new Set([...d.entries].filter((e) => e.buffer?.type === 'storage').map((e) => e.binding)));
    return l;
  };
  device.createBindGroup = (d) => {
    const w = watch.layout.get(d.layout);
    if (!w || w.size)
      for (const e of d.entries) {
        const b = e.resource instanceof GPUBuffer ? e.resource : e.resource?.buffer;
        if (b && b.usage & GPUBufferUsage.STORAGE && (!w || w.has(e.binding))) {
          watch.written.add(b);
          touch(b, true);
        }
      }
    return cbg(d);
  };
}

class Recorder {
  constructor() {
    this.out = [];
    this.ref = null;
    this.n = 0;
    this.same = true;
    for (const name of [
      'setBindGroup',
      'drawIndirect',
      'drawIndexedIndirect',
      'executeBundles',
      'setViewport',
      'setScissorRect',
      'setStencilReference',
      'setBlendConstant',
      'beginOcclusionQuery',
      'endOcclusionQuery',
    ])
      this[name] = () => {
        this.odd = name;
        this.same = false;
      };
    for (const name of ['pushDebugGroup', 'popDebugGroup', 'insertDebugMarker']) this[name] = () => {};
  }
  begin(ref) {
    this.ref = ref;
    this.out = ref ? null : [];
    this.n = 0;
    this.same = true;
    this.odd = '';
    return this;
  }
  end() {
    if (this.ref && this.n !== this.ref.length) this.same = false;
    return this.out;
  }
  put(op, a, b, c, d, e) {
    const r = this.ref,
      n = this.n;
    this.n += 6;
    if (r) {
      if (r[n] !== op || r[n + 1] !== a || r[n + 2] !== b || r[n + 3] !== c || r[n + 4] !== d || r[n + 5] !== e)
        this.same = false;
    } else this.out.push(op, a, b, c, d, e);
  }
  setPipeline(p) {
    if (!watch.still.has(p)) this.odd = 'shader that can animate';
    else if (watch.moving.has(p)) this.odd = 'excluded by a module';
    this.put(0, p);
  }
  setVertexBuffer(s, b, o = 0, z) {
    this.buffer(b);
    this.put(1, s, b, o, z);
  }
  setIndexBuffer(b, f, o = 0, z) {
    this.buffer(b);
    this.put(2, b, f, o, z);
  }
  buffer(b) {
    if (watch.written.has(b)) this.odd = 'buffer written on the GPU';
    else if (watch.moving.has(b)) this.odd = 'excluded by a module';
  }
  draw(n, i = 1, v = 0, f = 0) {
    this.put(3, n, i, v, f);
  }
  drawIndexed(n, i = 1, x = 0, v = 0, f = 0) {
    this.put(4, n, i, x, v, f);
  }
}

function replay(pass, cmd) {
  for (let i = 0; i < cmd.length; i += 6) {
    const a = cmd[i + 1],
      b = cmd[i + 2],
      c = cmd[i + 3],
      d = cmd[i + 4],
      e = cmd[i + 5];
    switch (cmd[i]) {
      case 0:
        pass.setPipeline(a);
        break;
      case 1:
        if (d === undefined) pass.setVertexBuffer(a, b, c);
        else pass.setVertexBuffer(a, b, c, d);
        break;
      case 2:
        if (d === undefined) pass.setIndexBuffer(a, b, c);
        else pass.setIndexBuffer(a, b, c, d);
        break;
      case 3:
        pass.draw(a, b, c, d);
        break;
      default:
        pass.drawIndexed(a, b, c, d, e);
    }
  }
}

function touches(cmd) {
  const out = [],
    seen = new Set();
  let pipe = null,
    vb = [],
    ib = null,
    fresh = true;
  for (let i = 0; i < cmd.length; i += 6) {
    const op = cmd[i];
    if (op === 0) {
      pipe = cmd.slice(i, i + 6);
      fresh = true;
    } else if (op === 1) {
      vb = vb.filter((v) => v[1] !== cmd[i + 1]);
      vb.push(cmd.slice(i, i + 6));
      fresh = true;
    } else if (op === 2) {
      ib = cmd.slice(i, i + 6);
      fresh = true;
    } else if (fresh && pipe && cmd[i + 1] >= 3) {
      fresh = false;
      const key = op === 4 && ib ? ib[1] : vb[0]?.[2];
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(...pipe);
      for (const v of vb) out.push(...v);
      if (op === 4) {
        if (ib) out.push(...ib);
        out.push(4, 3, 1, cmd[i + 3], cmd[i + 4], cmd[i + 5]);
      } else out.push(3, 3, 1, cmd[i + 3], cmd[i + 4], 0);
    }
  }
  return out;
}

export class ShadowCache {
  constructor(engine, size, format) {
    const d = engine.device;
    this.e = engine;
    this.size = size;
    this.full = size + CACHE_PAD;
    startWatching(d);
    this.known = new Map();
    this.legacy = new Map();
    this.rec = new Recorder();
    this.live = [];
    this.active = false;
    const mod = shaderModule(d, FULLSCREEN_VS + COPY, 'shadowCopy');
    this.pipe = d.createRenderPipeline({
      label: 'shadowCopy',
      layout: 'auto',
      vertex: { module: mod, entryPoint: 'vsFull' },
      fragment: { module: mod, entryPoint: 'fs', targets: [] },
      depthStencil: { format, depthWriteEnabled: true, depthCompare: 'always' },
    });
    this.idle = 0;
    this.rest = d.createTexture({
      size: [4, 4],
      format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
      label: 'shadowKeep',
    });
    this.restView = this.rest.createView();
    this.layers = [0, 1].map((c) => {
      const tex = d.createTexture({
        size: [this.full, this.full],
        format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
        label: 'shadowCache' + c,
      });
      const view = tex.createView(),
        at = uniformBuffer(d, 16, 'shadowAt'),
        ub = uniformBuffer(d, 80, 'shadowCacheView');
      return {
        tex,
        view,
        at,
        ub,
        key: '',
        held: [],
        bg: d.createBindGroup({
          layout: this.pipe.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: view },
            { binding: 1, resource: { buffer: at } },
          ],
        }),
        vbg: d.createBindGroup({ layout: engine.shadowViewBGL, entries: [{ binding: 0, resource: { buffer: ub } }] }),
      };
    });
  }
  invalidate() {
    for (const l of this.layers) l.key = '';
  }
  refresh() {
    this.invalidate();
    for (const k of this.known.values()) k.dirty = false;
  }
  drop(k, why) {
    if (k.out) return;
    k.out = why;
    this.invalidate();
    (this.e.uncachedShadows ||= {})[k.name] = why;
    console.info(`shadow cache: ${k.name} is redrawn every frame (${why})`);
  }
  holds(part) {
    const k = this.known.get(part);
    return !!k && !k.out;
  }
  begin(modules) {
    this.live = [];
    this.active = false;
    const add = (m, part, name) => {
      this.active = true;
      if (!part?.drawShadow) return;
      let k = this.known.get(part);
      if (!k)
        this.known.set(
          part,
          (k = { cache: this, part, name, out: '', dirty: false, changes: 0, frame: -1, born: this.e.frameIndex }),
        );
      if (watch.moving.has(m) || watch.moving.has(part) || part.moves || m.moves) this.drop(k, 'marked as moving');
      if (!k.out) this.live.push(k);
    };
    for (const m of modules) {
      if (m.staticCaster) add(m, m, m.name);
      if (m.drawStaticShadow) {
        let w = this.legacy.get(m);
        if (!w) this.legacy.set(m, (w = { drawShadow: (p, c, s) => m.drawStaticShadow(p, c, s) }));
        w.moves = m.moves || watch.moving.has(w);
        add(m, w, m.name);
      }
      if (m.staticCasters) for (const s of m.staticCasters) add(m, s.part, s.name);
    }
  }
  changed(k) {
    const f = this.e.frameIndex;
    if (k.frame === f) return;
    k.frame = f;
    if (f - k.born > 2 && ++k.changes >= CHANGES_TO_EXCLUDE) this.drop(k, 'geometry keeps changing');
    else this.invalidate();
  }
  record(k, c, state, ref) {
    this.rec.begin(ref);
    try {
      k.part.drawShadow(this.rec, c, state);
    } catch (err) {
      this.rec.odd = 'unsupported draw command';
      this.rec.same = false;
    }
    return this.rec.end();
  }
  dependsOnView(k, c, state, cmd) {
    const e = this.e,
      D = e.duration || 30,
      cam = state.camera || e.camera,
      keep = [e.time, e.camera];
    try {
      for (const [f, o] of [
        [0.13, [2, 0, 1]],
        [0.29, [7, 1.5, -6]],
        [0.47, [-1, -1, 3]],
        [0.63, [-5, 3, 8]],
        [0.81, [9, 2, 9]],
        [0.97, [-0.1, 0, 0.2]],
      ]) {
        const s = {
          ...state,
          time: (state.time + f * D) % D,
          frameIndex: state.frameIndex + 997,
          camera: {
            ...cam,
            position: cam.position.map((v, i) => v + o[i]),
            target: cam.target.map((v, i) => v - o[i]),
          },
        };
        e.time = s.time;
        e.camera = s.camera;
        this.record(k, c, s, cmd);
        if (!this.rec.same) return true;
      }
    } finally {
      [e.time, e.camera] = keep;
    }
    this.record(k, c, state, cmd);
    return false;
  }
  update(enc, mats, state) {
    for (const k of this.live)
      if (k.dirty) {
        k.dirty = false;
        this.changed(k);
      }
    const geo = mats.map((s, c) => {
      const g = s.grid;
      const ax = Math.floor((g.x + CACHE_PAD / 2) / CACHE_PAD) * CACHE_PAD - CACHE_PAD / 2;
      const ay = Math.floor((g.y + CACHE_PAD / 2) / CACHE_PAD) * CACHE_PAD - CACHE_PAD / 2;
      const key = `${ax},${ay},${g.radius},${g.z},${g.key}`,
        l = this.layers[c];
      if (l.key !== key) l.key = '';
      if (l.key) l.mat = l.heldMat;
      else {
        const h = (this.full / 2) * s.texel,
          cx = ax * s.texel,
          cy = ay * s.texel;
        l.mat = { ...s, mat: M.mul(M.ortho(cx - h, cx + h, cy - h, cy + h, g.near, g.far), g.view) };
      }
      return { ax, ay, key, g };
    });
    const within = (c, fn) => {
      const s = mats[c];
      mats[c] = this.layers[c].mat;
      try {
        fn();
      } finally {
        mats[c] = s;
      }
    };
    for (let c = 0; c < 2; c++) {
      const l = this.layers[c];
      if (l.key !== geo[c].key) continue;
      if (l.held.length !== this.live.length || l.held.some((h, i) => h.k !== this.live[i])) {
        this.invalidate();
        break;
      }
      within(c, () => {
        for (const h of l.held) {
          this.record(h.k, c, state, h.cmd);
          if (!this.rec.same) this.changed(h.k);
        }
      });
    }
    if (this.layers[0].key === geo[0].key && this.layers[1].key === geo[1].key) {
      this.place(0, geo[0]);
      this.place(1, geo[1]);
      if (++this.idle >= KEEP_EVERY) this.keep(enc);
      return;
    }
    this.idle = 0;
    const cmds = [0, 1].map((c) => {
      const out = [];
      within(c, () => {
        for (const k of this.live) {
          if (k.out) continue;
          const cmd = this.record(k, c, state);
          if (this.rec.odd) this.drop(k, this.rec.odd);
          else if (!k.probed && this.dependsOnView(k, c, state, cmd))
            this.drop(k, 'draw calls depend on time or camera');
          else out.push({ k, cmd });
        }
      });
      return out;
    });
    this.live.forEach((k) => {
      k.probed = true;
      k.dirty = false;
    });
    this.live = this.live.filter((k) => !k.out);
    for (let c = 0; c < 2; c++) {
      if (this.layers[c].key === geo[c].key) {
        this.place(c, geo[c]);
        continue;
      }
      const l = this.layers[c];
      l.key = geo[c].key;
      l.heldMat = l.mat;
      l.held = cmds[c].filter((h) => !h.k.out);
      for (const h of l.held) h.touch = touches(h.cmd);
      const u = new Float32Array(20);
      u.set(l.mat.mat);
      u[16] = c;
      u[17] = l.mat.texel;
      this.e.device.queue.writeBuffer(l.ub, 0, u);
      const pass = enc.beginRenderPass({
        label: 'shadowCache' + c,
        colorAttachments: [],
        depthStencilAttachment: { view: l.view, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
      });
      pass.setBindGroup(0, l.vbg);
      for (const h of l.held) {
        for (let i = 0; i < h.cmd.length; i += 6)
          for (let j = 1; j < 3; j++) {
            const o = h.cmd[i + j];
            if (o && typeof o === 'object') {
              let set = watch.users.get(o);
              if (!set) watch.users.set(o, (set = new Set()));
              set.add(h.k);
            }
          }
        replay(pass, h.cmd);
      }
      pass.end();
      this.place(c, geo[c]);
    }
  }
  keep(enc) {
    this.idle = 0;
    const pass = enc.beginRenderPass({
      label: 'shadowKeep',
      colorAttachments: [],
      depthStencilAttachment: {
        view: this.restView,
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'discard',
      },
    });
    for (const l of this.layers) {
      pass.setBindGroup(0, l.vbg);
      for (const h of l.held) if (h.touch && !h.k.out) replay(pass, h.touch);
    }
    pass.end();
  }
  place(c, { ax, ay, g }) {
    this.e.device.queue.writeBuffer(
      this.layers[c].at,
      0,
      new Int32Array([CACHE_PAD / 2 + g.x - ax, CACHE_PAD / 2 - (g.y - ay), 0, 0]),
    );
  }
  copy(pass, c) {
    pass.setPipeline(this.pipe);
    pass.setBindGroup(0, this.layers[c].bg);
    pass.draw(3);
  }
  dispose() {
    this.rest.destroy();
    for (const k of this.known.values()) k.out = k.out || 'disposed';
    for (const l of this.layers) {
      l.tex.destroy();
      l.at.destroy();
      l.ub.destroy();
    }
  }
}
