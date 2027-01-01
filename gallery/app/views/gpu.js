import * as W from './wgsl.js';
import { HASH, LOOK, RANGE, EDGES, ARGS, FULL, SPAN, FILL } from './look.js';

const apply = Reflect.apply;
const GENERIC = ['wireframe', 'clay', 'normals', 'depth', 'overdraw'];
const REC = [
  'setPipeline',
  'setBindGroup',
  'setVertexBuffer',
  'setIndexBuffer',
  'draw',
  'drawIndexed',
  'drawIndirect',
  'drawIndexedIndirect',
  'multiDrawIndirect',
  'multiDrawIndexedIndirect',
  'executeBundles',
  'setViewport',
  'setScissorRect',
  'setBlendConstant',
  'setStencilReference',
  'setImmediates',
];
const isDraw = (k) => k.charCodeAt(0) === 100 || k.startsWith('multiDraw');
const ZF = 'r32float',
  CF = 'rgba16float',
  DF = 'depth32float';

export function replace(code, from, to) {
  if (code == null) return null;
  if (typeof from === 'string') {
    const i = code.indexOf(from);
    return i < 0 ? null : code.slice(0, i) + to + code.slice(i + from.length);
  }
  const re = new RegExp(from.source, from.flags.replace('g', ''));
  return re.test(code) ? code.replace(from, to) : null;
}
export function patch(code, list) {
  for (const [a, b] of list) {
    code = replace(code, a, b);
    if (code == null) return null;
  }
  return code;
}

export async function createBackend(host, adapter) {
  const keep = host.keep,
    G = adapter.geometry || {};
  const errors = [];
  const log = (e) => {
    if (errors.length < 50) errors.push(String((e && e.message) || e).slice(0, 600));
  };
  const main = keep.canvases.find((c) => c.ctx.canvas === host.canvas) || keep.canvases[0];
  const nat = (win) => (keep.realms.find((r) => r.win === win) || keep.realms[0]).native;
  const N0 = keep.realms[0].native;

  const info = (r) => {
    if (!r || r.seen) return r;
    r.seen = true;
    const d = r.desc;
    r.label = String(d.label || r.pipe.label || '');
    if (r.compute) {
      r.cs = keep.code.get(d.compute.module) || '';
      r.csEntry = d.compute.entryPoint || (W.entry(W.parse(r.cs), 'compute') || {}).name;
      return r;
    }
    r.vs = keep.code.get(d.vertex.module) || '';
    r.fs = d.fragment ? keep.code.get(d.fragment.module) || '' : '';
    r.vsEntry = d.vertex.entryPoint || (W.entry(W.parse(r.vs), 'vertex') || {}).name;
    r.fsEntry = d.fragment ? d.fragment.entryPoint || (W.entry(W.parse(r.fs), 'fragment') || {}).name : null;
    const ds = d.depthStencil || {},
      pr = d.primitive || {};
    r.topo = pr.topology || 'triangle-list';
    r.zcmp = ds.depthCompare || 'always';
    r.zwrite = !!ds.depthWriteEnabled;
    r.zfmt = ds.format || null;
    r.targets = (d.fragment && d.fragment.targets) || [];
    r.blend = r.targets.some((t) => t && t.blend);
    r.samples = (d.multisample && d.multisample.count) || 1;
    r.tri = r.topo === 'triangle-list' || r.topo === 'triangle-strip';
    return r;
  };
  const real = (p) => {
    if (!p || keep.pipes.has(p)) return p;
    try {
      if (adapter.resolve) {
        const q = adapter.resolve(p);
        if (q) return q;
      }
      for (const k of ['real', 'pipe', 'pipeline', 'p']) {
        const q = p[k];
        if (q && typeof q === 'object' && keep.pipes.has(q)) return q;
      }
    } catch {}
    return p;
  };
  const recOf = (p) => info(keep.pipes.get(real(p)));
  const pipes = () => {
    const o = [];
    for (const w of keep.all) {
      const p = w.deref();
      const r = p && recOf(p);
      if (r) o.push(r);
    }
    return o;
  };
  const traitsOf = (r) => {
    if (r.tr !== undefined) return r.tr;
    r.tr = null;
    try {
      if (r.fs) {
        const m = W.parse(r.fs),
          f = W.entry(m, 'fragment', r.fsEntry);
        if (f) r.tr = W.traits(m, f);
      }
    } catch {}
    return r.tr;
  };

  const devs = new Map();
  const texOf = (v) => (!v ? null : v.createView ? v : keep.views.get(v) || null);
  const seenTex = new Map();

  const realDevs = new Map();
  const isReal = (d) => {
    try {
      N0.GPUDevice.pushErrorScope.call(d, 'validation');
      N0.GPUDevice.popErrorScope.call(d).catch(() => {});
      return true;
    } catch {
      return false;
    }
  };
  function realDev(d) {
    if (!d) return d;
    let r = realDevs.get(d);
    if (r) return r;
    r = d;
    if (!isReal(d)) {
      for (const k of [...Object.getOwnPropertySymbols(d), ...Object.keys(d)]) {
        const x = d[k];
        if (x && typeof x === 'object' && x !== d && x.queue && isReal(x)) {
          r = x;
          break;
        }
      }
    }
    realDevs.set(d, r);
    return r;
  }
  function D(dev) {
    dev = realDev(dev);
    let s = devs.get(dev);
    if (s) return s;
    const cv = keep.canvases.find((c) => c.conf.device === dev);
    const N = nat(cv ? cv.win : keep.realms[0].win);
    const n = N.GPUDevice;
    s = {
      dev,
      N,
      q: dev.queue,
      mods: new Map(),
      variants: new Map(),
      looks: new Map(),
      edges: new Map(),
      owned: [],
      T: null,
      sets: new Map(),
      range: null,
      rangeAt: 0,
    };
    const own = (x) => {
      s.owned.push(x);
      return x;
    };
    s.own = own;
    s.src = new Map();
    s.mod = (code) => {
      let m = s.mods.get(code);
      if (!m) {
        s.mods.set(code, (m = n.createShaderModule.call(dev, { code })));
        s.src.set(m, code);
      }
      return m;
    };
    s.buf = (size, usage) => own(n.createBuffer.call(dev, { size, usage }));
    s.tex = (w, h, format, usage = 0x14) => own(n.createTexture.call(dev, { size: [w, h], format, usage }));
    s.view = (t, d) => (d ? N.GPUTexture.createView.call(t, d) : N.GPUTexture.createView.call(t));
    s.group = (layout, entries) => n.createBindGroup.call(dev, { layout, entries });
    s.write = (b, o, d) => N.GPUQueue.writeBuffer.call(s.q, b, o, d);
    s.enc = () => n.createCommandEncoder.call(dev);
    s.submit = (e) => N.GPUQueue.submit.call(s.q, [N.GPUCommandEncoder.finish.call(e)]);
    s.scoped = async (fn) => {
      n.pushErrorScope.call(dev, 'validation');
      let v,
        err = null;
      try {
        v = fn();
      } catch (e) {
        err = e;
      }
      const p = n.popErrorScope.call(dev);
      const e = await p;
      if (err || e) throw err || new Error(e.message);
      return v;
    };
    s.ubuf = s.buf(112, 0x48);
    s.u = new Float32Array(28);
    devs.set(dev, s);
    return s;
  }

  function targets(s, w, h, who) {
    let T = s.sets.get(who);
    if (T && T.w === w && T.h === h) return (s.T = T);
    if (T) free(s, T);
    const mk = (f) => s.N.GPUDevice.createTexture.call(s.dev, { size: [w, h], format: f, usage: 0x14 });
    T = { w, h, z: mk(ZF), c: mk(CF), d: mk(DF) };
    T.zv = s.view(T.z);
    T.cv = s.view(T.c);
    T.dv = s.view(T.d);
    s.sets.set(who, T);
    return (s.T = T);
  }
  const free = (s, T) => {
    for (const t of [T.z, T.c, T.d, T.pre]) if (t) s.N.GPUTexture.destroy.call(t);
  };
  function dropTargets(s) {
    for (const T of s.sets.values()) free(s, T);
    s.sets.clear();
    s.T = null;
  }

  const layoutOf = (r) => (r.desc.layout && r.desc.layout !== 'auto' ? r.desc.layout : null);

  const solid = (r) =>
    r &&
    !r.compute &&
    r.tri &&
    r.zfmt &&
    r.zcmp !== 'always' &&
    r.zcmp !== 'never' &&
    (r.zwrite || r.zcmp === 'equal' || (/equal/.test(r.zcmp) && !r.blend)) &&
    !(r.blend && !r.zwrite);
  const revOf = (r) =>
    G.reverseZ !== undefined ? G.reverseZ : /greater/.test(r.zcmp) ? true : /less/.test(r.zcmp) ? false : null;

  function cutout(r) {
    if (r.cut === undefined) r.cut = !!cutOf(r);
    return r.cut;
  }
  function cutOf(r) {
    const t = traitsOf(r);
    if (!t || t.writes) return false;
    if (G.cutout) {
      const c = G.cutout(r);
      if (c !== undefined) return !!c;
    }
    return t.discard;
  }

  function variant(s, r, kind, rev, early = false) {
    const key = r.id + kind + (rev ? 'r' : '');
    let v = s.variants.get(key);
    if (v) {
      if (v.later && !early) {
        const f = v.later;
        v.later = null;
        f();
      }
      return v;
    }
    v = { pipe: null, done: null, bad: false };
    s.variants.set(key, v);
    const failed = (e) => {
      v.bad = true;
      if (!early) log(`${kind} ${r.label || r.vsEntry}: ${e.message || e}`);
    };
    if (!kind.startsWith('cap:') && layoutOf(r) && cutout(r) && !(kind === 'line' && G.lineCut === 'skip')) {
      const q = {};
      const whole = () => {
        v.full = build(s, r, kind, rev, v).then(
          () => {
            v.whole = true;
            soon();
          },
          (e) => {
            if (!q.pipe) failed(e);
          },
        );
        return v.full;
      };
      if (early) {
        v.full = Promise.resolve();
        v.later = whole;
      } else whole();
      v.done = build(s, r, kind, rev, q, true).then(
        () => {
          if (!v.pipe && kind !== 'line') v.pipe = q.pipe;
        },
        () => {
          v.later = null;
          return early ? whole() : v.full;
        },
      );
    } else v.done = v.full = build(s, r, kind, rev, v).catch(failed);
    return v;
  }

  let soonT = 0;
  const soon = () => {
    if (!soonT)
      soonT = setTimeout(() => {
        soonT = 0;
        if (active && active.kind) host.refresh(2);
      }, 150);
  };
  async function build(s, r, kind, rev, v, plain = false) {
    const L = layoutOf(r);
    if (!L) throw new Error('no layout');
    const capMode = kind.startsWith('cap:') ? byId.get(kind.slice(4)) : null;
    let fsrc = r.fs,
      vsrc = r.vs,
      call = !plain && (kind !== 'line' || G.lineCut !== 'skip') && cutout(r),
      captured = false;
    if (capMode) {
      const c = capMode.capture;
      let out = null;
      if (typeof c === 'function') out = c(r.fs, r, ctx);
      else if (c && r.fs) {
        const re = new RegExp(c.at.source, c.at.flags.replace('g', ''));
        const mm = re.exec(r.fs);
        if (mm)
          out = r.fs.slice(0, mm.index + mm[0].length) + '\n' + c.code + '\n' + r.fs.slice(mm.index + mm[0].length);
      }
      if (out) {
        fsrc = out + '\nvar<private> vmOut: vec3f;\n';
        if (r.fs === r.vs) vsrc = fsrc;
        call = true;
        captured = true;
      } else if (capMode.rest === 'hide') {
        v.skip = true;
        return;
      }
      if (capMode.vertex) {
        const o = capMode.vertex(vsrc, r, ctx);
        if (o) {
          if (fsrc === vsrc) fsrc = o;
          vsrc = o;
        }
      }
    }
    const pre = capMode ? HASH : '';
    const attempt = async (call) => {
      const extra = [];
      const same = call && fsrc === vsrc;
      const vw = W.wrapVertex(vsrc, r.vsEntry, {
        extra,
        keep: call,
        pre,
        nudge:
          kind === 'line'
            ? rev
              ? 'vec4f(vm_pos.xy, vm_pos.z * 1.004 + vm_pos.w * 2e-6, vm_pos.w)'
              : 'vec4f(vm_pos.xy, vm_pos.z - (vm_pos.w - vm_pos.z) * 0.004 - vm_pos.w * 2e-6, vm_pos.w)'
            : '',
      });
      if (!vw || vw.top >= (s.dev.limits.maxInterStageShaderVariables || 16))
        throw new Error('vertex shader not understood');
      let outs, body;
      const t = call ? traitsOf(r) : null;
      if (kind === 'geo') {
        outs = ['vec4f'];
        body = 'vm_o.c0 = vec4f(1.0 / vm_pos.w, 0.0, 0.0, 1.0);';
      } else if (kind === 'line') {
        outs = ['vec4f'];
        body = 'vm_o.c0 = vec4f(1.0);';
      } else if (kind === 'over') {
        outs = ['vec4f'];
        body = 'vm_o.c0 = vec4f(1.0);';
      } else {
        outs = ['vec4f', 'vec4f'];
        body = `vm_o.c0 = vec4f(1.0 / vm_pos.w, 0.0, 0.0, 1.0); vm_o.c1 = vec4f(${captured && call ? 'vmOut' : capMode.restColor ? `vec3f(${capMode.restColor.join(',')})` : 'vec3f(0.18)'}, 1.0);`;
      }
      const fcode = W.wrapFragment(call ? fsrc : '', r.fsEntry, vw, {
        call,
        pre: same ? '' : pre,
        outs,
        body,
        same,
        depth: !!(t && t.fragDepth) && kind !== 'line' && kind !== 'over',
      });
      if (!fcode) throw new Error('fragment shader not understood');
      const d = r.desc,
        pr = d.primitive || {};
      const vm = s.mod(W.prune(vw.code, ['vm_vs'])),
        fm = s.mod(W.prune(fcode, ['vm_fs']));
      const desc = {
        layout: L,
        vertex: {
          module: vm,
          entryPoint: 'vm_vs',
          buffers: d.vertex.buffers || [],
          ...(d.vertex.constants ? { constants: d.vertex.constants } : {}),
        },
        fragment: {
          module: fm,
          entryPoint: 'vm_fs',
          targets: [],
          ...(call && d.fragment.constants ? { constants: d.fragment.constants } : {}),
        },
        primitive: {
          topology: r.topo,
          cullMode: pr.cullMode || 'none',
          frontFace: pr.frontFace || 'ccw',
          ...(pr.stripIndexFormat ? { stripIndexFormat: pr.stripIndexFormat } : {}),
          ...(pr.unclippedDepth ? { unclippedDepth: true } : {}),
        },
      };
      const cmp = rev ? 'greater-equal' : 'less-equal';
      if (kind === 'line') {
        desc.primitive = { topology: 'line-list', ...(pr.unclippedDepth ? { unclippedDepth: true } : {}) };
        desc.fragment.targets = [{ format: CF }];
        desc.depthStencil = { format: DF, depthWriteEnabled: false, depthCompare: cmp };
      } else if (kind === 'over') {
        const add = { srcFactor: 'one', dstFactor: 'one', operation: 'add' };
        desc.fragment.targets = [{ format: CF, blend: { color: add, alpha: add } }];
      } else {
        desc.fragment.targets = kind === 'geo' ? [{ format: ZF }] : [{ format: ZF }, { format: CF }];
        desc.depthStencil = {
          format: DF,
          depthWriteEnabled: true,
          depthCompare: cmp,
          depthBias: rev ? -16 : 16,
          depthBiasSlopeScale: rev ? -1.0 : 1.0,
        };
      }
      try {
        return await s.N.GPUDevice.createRenderPipelineAsync.call(s.dev, desc);
      } catch (e) {
        throw new Error(
          await why(
            s,
            [
              [vm, vw.code],
              [fm, fcode],
            ],
            e,
          ),
        );
      }
    };
    try {
      v.pipe = await attempt(call);
    } catch (e) {
      if (call && !captured) {
        log(`cutout ${r.label}: ${e.message}`);
        v.pipe = await attempt(false);
      } else throw e;
    }
    v.captured = captured;
  }

  async function why(s, mods, e) {
    for (const [m, code] of mods) {
      try {
        const i = (await m.getCompilationInfo()).messages.find((x) => x.type === 'error');
        if (i)
          return `${i.message} | ${(code.split('\n')[i.lineNum - 1] || '').slice(Math.max(0, i.linePos - 60), i.linePos + 80)}`;
      } catch {}
    }
    return String(e.message || e);
  }

  function edgeKit(s) {
    if (s.kit) return s.kit;
    const n = s.N.GPUDevice;
    const mk = (code) =>
      n.createComputePipeline.call(s.dev, { layout: 'auto', compute: { module: s.mod(code), entryPoint: 'main' } });
    const k = (s.kit = { edges: mk(EDGES), args: mk(ARGS), bytes: 0 });
    k.el = s.N.GPUComputePipeline.getBindGroupLayout.call(k.edges, 0);
    k.al = s.N.GPUComputePipeline.getBindGroupLayout.call(k.args, 0);
    const tris = 1 << 18,
      a = new Uint32Array(tris * 6);
    for (let i = 0; i < tris; i++) {
      const b = i * 3,
        o = i * 6;
      a[o] = b;
      a[o + 1] = b + 1;
      a[o + 2] = b + 1;
      a[o + 3] = b + 2;
      a[o + 4] = b + 2;
      a[o + 5] = b;
    }
    k.seq = s.buf(a.byteLength, 0x18);
    k.seqTris = tris;
    s.write(k.seq, 0, a);
    k.pool = new Map();
    k.srcs = new Map();
    return k;
  }
  const readable = (b) => keep.readable.has(b) || !!(b.usage & 4);
  function stale(b) {
    for (const s of devs.values()) {
      const m = s.edges.get(b);
      if (!m) continue;
      for (const k in m) {
        const x = m[k];
        if (x && x.out) {
          x.frame = -1;
          x.again = true;
        }
      }
      const y = s.kit && s.kit.srcs.get(b);
      if (y) y.frame = -1;
    }
  }
  function staleAll() {
    for (const s of devs.values()) {
      for (const m of s.edges.values()) for (const k in m) if (m[k] && m[k].out) m[k].frame = -1;
      if (s.kit) for (const y of s.kit.srcs.values()) y.frame = -1;
    }
  }
  const cached = () => {
    for (const s of devs.values()) if (s.edges.size) return true;
    return false;
  };
  const wrote = (o) =>
    function (b) {
      const r = apply(o, this, arguments);
      try {
        if (cached()) stale(b);
      } catch {}
      return r;
    };
  const copied = (o) =>
    function (a, b, c) {
      const r = apply(o, this, arguments);
      try {
        if (cached()) stale(arguments.length >= 4 ? c : b);
      } catch {}
      return r;
    };
  function ubuf4(s, a) {
    const b = s.N.GPUDevice.createBuffer.call(s.dev, { size: 16, usage: 0x48 });
    s.write(b, 0, new Uint32Array(a));
    return b;
  }
  function dispatch(s, e, pipe, group, n) {
    const C = s.N.GPUComputePassEncoder;
    const p = s.N.GPUCommandEncoder.beginComputePass.call(e);
    C.setPipeline.call(p, pipe);
    C.setBindGroup.call(p, 0, group);
    const g = Math.ceil(n / 64),
      x = Math.min(g, 32768);
    C.dispatchWorkgroups.call(p, x, Math.ceil(g / x));
    C.end.call(p);
  }
  const EDGE_CAP = 384 << 20;
  function edgesOf(s, e, buf, fmt, off) {
    const k = edgeKit(s);
    const key = fmt + off;
    let m = s.edges.get(buf);
    if (!m) s.edges.set(buf, (m = {}));
    let x = m[key];
    const per = fmt === 'uint16' ? 2 : 4;
    if (x === undefined) {
      const count = Math.floor((buf.size - off) / per),
        tris = Math.floor(count / 3);
      const bytes = tris * 24,
        lim = Math.min(s.dev.limits.maxStorageBufferBindingSize, s.dev.limits.maxBufferSize);
      const srcBytes = Math.floor(buf.size / 4) * 4;
      if (!tris || !readable(buf) || srcBytes > lim) return (m[key] = null);
      if (bytes > lim || bytes > 48 << 20 || buf.usage & 0x80 || k.bytes + bytes > EDGE_CAP)
        return (m[key] = { spans: true });
      x = m[key] = {
        out: s.N.GPUDevice.createBuffer.call(s.dev, { size: bytes, usage: 0x90 }),
        tris,
        live: !!(buf.usage & 0x80),
        at: -1,
        frame: -1,
      };
      k.bytes += bytes;
      x.par = ubuf4(s, [off / per, tris, per === 2 ? 1 : 0, 0]);
      x.srcBytes = srcBytes;
    }
    if (!x) return null;
    if (x.frame < 0 || (x.live && x.frame !== frameNo)) {
      const src = x.src || s.N.GPUDevice.createBuffer.call(s.dev, { size: x.srcBytes, usage: 0x88 });
      const g =
        x.group ||
        s.group(k.el, [
          { binding: 0, resource: { buffer: src } },
          { binding: 1, resource: { buffer: x.out } },
          { binding: 2, resource: { buffer: x.par } },
        ]);
      if (x.live || x.again) {
        x.src = src;
        x.group = g;
      } else cur.temp.push([s, src]);
      s.N.GPUCommandEncoder.copyBufferToBuffer.call(e, buf, 0, src, 0, x.srcBytes);
      dispatch(s, e, k.edges, g, x.tris);
      x.frame = frameNo;
    }
    return x;
  }

  const mkb = (s, size, usage) => s.N.GPUDevice.createBuffer.call(s.dev, { size, usage });
  function sourceOf(s, e, buf) {
    const k = s.kit;
    let x = k.srcs.get(buf);
    if (!x) {
      const n = Math.floor(buf.size / 4) * 4;
      k.srcs.set(buf, (x = { b: mkb(s, n, 0x88), n, live: !!(buf.usage & 0x80), frame: -1 }));
      k.bytes += n;
    }
    if (x.frame < 0 || (x.live && x.frame !== frameNo)) {
      s.N.GPUCommandEncoder.copyBufferToBuffer.call(e, buf, 0, x.b, 0, x.n);
      x.frame = frameNo;
    }
    return x;
  }
  const grp = (s, l, list) =>
    s.group(
      l,
      list.map((buffer, binding) => ({ binding, resource: { buffer } })),
    );
  function spans(s, e, list, prep, slot) {
    const k = s.kit,
      n = s.N.GPUDevice;
    if (!k.span) {
      const mk = (code) =>
        n.createComputePipeline.call(s.dev, { layout: 'auto', compute: { module: s.mod(code), entryPoint: 'main' } });
      k.span = mk(SPAN);
      k.fill = mk(FILL);
      k.sl = s.N.GPUComputePipeline.getBindGroupLayout.call(k.span, 0);
      k.fl = s.N.GPUComputePipeline.getBindGroupLayout.call(k.fill, 0);
      k.cap = Math.min(
        4000000,
        Math.floor(Math.min(s.dev.limits.maxStorageBufferBindingSize, s.dev.limits.maxBufferSize) / 24),
      );
      k.lines = s.buf(k.cap * 24, 0x90);
    }
    let base = 0;
    for (const d of list)
      if (d.op === 'drawIndexed') {
        const per = d.ib[1] === 'uint16' ? 2 : 4,
          len = (Math.floor(d.ib[0].size / 4) * 4) / per - d.ib[2] / per;
        d.t = Math.max(0, Math.min(Math.floor(d.a / 3), Math.floor((len - d.f) / 3), k.cap - base));
        d.at = base;
        base += d.t;
      }
    const runs = new Map();
    let any = null;
    for (const d of list)
      if (d.op === 'drawIndexedIndirect') {
        if (!runs.has(d.a)) runs.set(d.a, []);
        runs.get(d.a).push(d);
        any = any || d.a;
      }
    for (const d of list)
      if (d.op === 'drawIndexed') {
        if (!runs.has(any)) runs.set(any, []);
        runs.get(any).push(d);
      }
    let q = 0;
    const share = Math.floor((k.cap - base) / runs.size);
    for (const [ab, ds] of runs) {
      ds.sort((x, y) => (x.ib[0] === y.ib[0] ? 0 : idOf(x.ib[0]) - idOf(y.ib[0])));
      let from = Infinity,
        to = 0;
      if (ab)
        for (const d of ds)
          if (d.op === 'drawIndexedIndirect') {
            from = Math.min(from, d.b);
            to = Math.max(to, d.b + 20);
          }
      const len = ab ? to - from : 32;
      if (len > 16 << 20) continue;
      const groups = [];
      ds.forEach((d, j) => {
        const g = groups[groups.length - 1];
        if (g && g.buf === d.ib[0]) g.n++;
        else groups.push({ buf: d.ib[0], at: j, n: 1 });
      });
      const key = 's' + slot + ':' + q++;
      let A = k.pool.get(key);
      if (!A || A.len < len || A.cnt < ds.length || A.gn < groups.length) {
        if (A) for (const x of A.all) cur.temp.push([s, x]);
        const L = Math.max(len, 1024),
          C = Math.max(ds.length, 64),
          Gn = Math.max(groups.length, 8);
        A = {
          len: L,
          cnt: C,
          gn: Gn,
          tab: mkb(s, C * 32, 0x88),
          src: mkb(s, L, 0x88),
          sp: mkb(s, C * 16, 0x80),
          out: mkb(s, C * 20, 0x180),
          u: mkb(s, 16, 0x48),
          fu: [],
        };
        for (let g = 0; g < Gn; g++) A.fu.push(mkb(s, 16, 0x48));
        A.all = [A.tab, A.src, A.sp, A.out, A.u, ...A.fu];
        A.group = grp(s, k.sl, [A.tab, A.src, A.sp, A.out, A.u]);
        k.pool.set(key, A);
      }
      const tab = new Uint32Array(ds.length * 8);
      ds.forEach((d, j) => {
        const per = d.ib[1] === 'uint16' ? 2 : 4,
          o = j * 8,
          ind = d.op === 'drawIndexedIndirect';
        if (ind) {
          tab[o] = (d.b - from) / 4;
          tab[o + 5] = 1;
        } else {
          tab[o] = d.f;
          tab[o + 1] = d.t * 3;
          tab[o + 2] = d.at;
        }
        if (per === 2) tab[o + 5] |= 2;
        tab[o + 6] = d.ib[2] / per;
        tab[o + 7] = Math.floor((Math.floor(d.ib[0].size / 4) * 4) / per);
        if (ind) prep.args.set(d.i, [A.out, j * 20, k.lines]);
        else if (d.t) prep.args.set(d.i, [null, d.at * 6, k.lines, d.t * 6]);
      });
      s.write(A.tab, 0, tab);
      s.write(A.u, 0, new Uint32Array([ds.length, share, base, 0]));
      if (ab) s.N.GPUCommandEncoder.copyBufferToBuffer.call(e, ab, from, A.src, 0, len);
      dispatch(s, e, k.span, A.group, 1);
      for (const g of groups) g.src = sourceOf(s, e, g.buf);
      const C = s.N.GPUComputePassEncoder;
      const p = s.N.GPUCommandEncoder.beginComputePass.call(e);
      C.setPipeline.call(p, k.fill);
      groups.forEach((g, gi) => {
        const src = g.src;
        s.write(A.fu[gi], 0, new Uint32Array([g.at, g.n, 0, 0]));
        C.setBindGroup.call(p, 0, grp(s, k.fl, [src.b, k.lines, A.sp, A.fu[gi]]));
        const per = Math.max(1, Math.min(256, Math.floor(4096 / g.n)));
        C.dispatchWorkgroups.call(p, Math.min(65535, per * g.n));
      });
      C.end.call(p);
      base += share;
    }
  }
  const ids = new WeakMap();
  let nid = 0;
  const idOf = (o) => {
    let i = ids.get(o);
    if (!i) ids.set(o, (i = ++nid));
    return i;
  };

  let undo = [],
    hooked = false,
    frameNo = 0;
  let cur = null;
  let last = { passes: [] };
  let active = null;
  let plan = null;
  const open = new Map(),
    copen = new Map(),
    toScreen = new WeakMap();
  const nested = () => keep.realms.length > 1;
  function onScreen(t) {
    if (!t || !nested()) return false;
    for (const c of keep.canvases)
      if (c.ctx.canvas === host.canvas) {
        try {
          if (nat(c.win).GPUCanvasContext.getCurrentTexture.call(c.ctx) === t) return true;
        } catch {}
      }
    return false;
  }

  function hook(P, name, make) {
    if (!P) return;
    const d = Object.getOwnPropertyDescriptor(P, name);
    if (!d || typeof d.value !== 'function') return;
    const f = make(d.value);
    Object.defineProperty(P, name, { ...d, value: f });
    undo.push(() => {
      if (P[name] === f) Object.defineProperty(P, name, d);
    });
  }

  function install(realm) {
    const win = realm.win;
    const seat = (c) => (k, make) => {
      const slot = realm.under && realm.under[c];
      if (slot) {
        if (k in slot) {
          slot[k] = make(realm.native[c][k]);
          undo.push(() => {
            slot[k] = null;
          });
        }
      } else hook(win[c].prototype, k, make);
    };
    const E = seat('GPUCommandEncoder'),
      R = seat('GPURenderPassEncoder'),
      C = seat('GPUComputePassEncoder');
    const Q = seat('GPUQueue');
    Q(
      'submit',
      (o) =>
        function (list) {
          if (cur !== null)
            try {
              for (const b of list) {
                const w = toScreen.get(b);
                if (w) cur.screen = w;
              }
            } catch {}
          return apply(o, this, arguments);
        },
    );
    hook(win.GPUQueue && win.GPUQueue.prototype, 'writeBuffer', wrote);
    hook(win.GPUCommandEncoder.prototype, 'copyBufferToBuffer', copied);
    hook(win.GPUCommandEncoder.prototype, 'clearBuffer', wrote);
    E(
      'finish',
      (o) =>
        function () {
          const b = apply(o, this, arguments);
          if (cur !== null) {
            const w = toScreen.get(this);
            if (w) {
              toScreen.delete(this);
              toScreen.set(b, w);
            }
          }
          return b;
        },
    );
    E(
      'copyTextureToTexture',
      (o) =>
        function (a, b) {
          if (cur !== null)
            try {
              if (b && onScreen(b.texture)) toScreen.set(this, win);
            } catch {}
          return apply(o, this, arguments);
        },
    );
    E(
      'beginRenderPass',
      (o) =>
        function (d) {
          const p = apply(o, this, arguments);
          if (cur)
            try {
              begin(win, this, p, d);
            } catch (e) {
              log(e);
            }
          return p;
        },
    );
    for (const k of REC)
      R(
        k,
        (o) =>
          function (a, b, c, d, e) {
            if (cur === null) return apply(o, this, arguments);
            const st = open.get(this);
            if (st === undefined) return apply(o, this, arguments);
            const n = arguments.length;
            if (k === 'setPipeline') {
              st.r = recOf(a);
              if (st.r && st.r.pipe !== a) a = st.r.pipe;
              if (st.rec) st.cmds.push(k, 1, a, 0, 0, 0, 0);
              if (active && active.swap) {
                const w = active.swap.get(a);
                if (w) return o.call(this, w);
                if (w === undefined) lateSwap(a);
              }
              return o.call(this, a);
            }
            if (isDraw(k)) {
              st.draws++;
              const ind = k.endsWith('Indirect');
              if (ind) st.ind++;
              else st.tris += ((a / 3) | 0) * (b === undefined ? 1 : b);
              if (st.r) {
                let q = st.byPipe.get(st.r);
                if (!q) st.byPipe.set(st.r, (q = { n: 0, tris: 0, big: 0 }));
                q.n++;
                if (!ind) q.tris += ((a / 3) | 0) * (b === undefined ? 1 : b);
                if (ind || a > 6 || b > 1) q.big++;
              }
              if (st.rec) st.cmds.push(k, n, a, b, c, d, e);
              if (active && active.skip) {
                try {
                  if (active.skip(drawOf(st, k, a, b, c, d, e))) return;
                } catch {}
              }
              return apply(o, this, arguments);
            }
            if (st.rec) {
              if (k === 'executeBundles') {
                for (const bd of a) expand(st, bd);
                st.bundles++;
              } else if (n > 3 && k === 'setBindGroup')
                st.cmds.push(k, -1, [a, b, Array.from(c).slice(d, d + e)], 0, 0, 0, 0);
              else if (k === 'setViewport') {
                st.vp = [a, b, c, d];
                st.cmds.push(k, -1, Array.from(arguments), 0, 0, 0, 0);
              } else if (k === 'setBindGroup' && c && c.BYTES_PER_ELEMENT)
                st.cmds.push(k, 3, a, b, Array.from(c), 0, 0);
              else st.cmds.push(k, n, a, b, c, d, e);
            } else if (k === 'executeBundles') {
              for (const bd of a) tally(st, bd);
              st.bundles++;
              if (active && active.swap) return o.call(this, Array.from(a, swapBundle));
            } else if (k === 'setViewport') st.vp = [a, b, c, d];
            return apply(o, this, arguments);
          },
      );
    R(
      'end',
      (o) =>
        function () {
          const out = apply(o, this, arguments);
          if (cur !== null) {
            const st = open.get(this);
            if (st) {
              open.delete(this);
              try {
                finish(st);
              } catch (e) {
                log(e);
                if (active) trouble(e);
              }
            }
          }
          return out;
        },
    );
    E(
      'beginComputePass',
      (o) =>
        function (d) {
          const p = apply(o, this, arguments);
          if (cur && active && active.mode.afterCompute)
            copen.set(p, { enc: this, label: String((d && d.label) || ''), win, pipes: [] });
          return p;
        },
    );
    C(
      'end',
      (o) =>
        function () {
          const out = apply(o, this, arguments);
          if (copen.size) {
            const c = copen.get(this);
            if (c) {
              copen.delete(this);
              if (active && active.mode.afterCompute && !active.failed)
                try {
                  active.mode.afterCompute(c, c.enc, ctx);
                } catch (e) {
                  trouble(e);
                }
            }
          }
          return out;
        },
    );
    C(
      'setPipeline',
      (o) =>
        function (a) {
          if (copen.size) {
            const c = copen.get(this);
            if (c) {
              const r = recOf(a);
              if (r) c.pipes.push(r);
            }
          }
          if (active && active.swap && cur !== null) {
            a = real(a);
            const w = active.swap.get(a);
            if (w) return o.call(this, w);
            if (w === undefined) lateSwap(a);
          }
          return o.call(this, a);
        },
    );
  }
  const on = () => {
    if (hooked) return;
    hooked = true;
    staleAll();
    for (const r of keep.realms) if (r.win.GPUDevice) install(r);
    for (const c of keep.canvases)
      try {
        hook(realDev(c.conf.device).queue, 'writeBuffer', wrote);
      } catch {}
  };
  const off = () => {
    for (const u of undo.reverse())
      try {
        u();
      } catch {}
    undo = [];
    hooked = false;
    open.clear();
  };
  keep.onRealm = (r) => {
    if (hooked && r.win.GPUDevice) install(r);
  };

  function drawOf(st, k, a, b, c, d, e) {
    const ind = k.endsWith('Indirect'),
      ix = k === 'drawIndexed';
    return {
      pipe: st.r,
      pass: st,
      kind: k,
      indirect: ind,
      count: ind ? 0 : a,
      instances: ind ? 0 : b === undefined ? 1 : b,
      first: ind ? 0 : c || 0,
      firstInstance: ind ? 0 : (ix ? e : d) || 0,
      n: st.draws,
    };
  }
  function tally(st, bd) {
    const B = keep.bundles.get(bd);
    if (!B) {
      st.unknown = true;
      return;
    }
    if (!B.sum) {
      B.sum = { draws: 0, tris: 0, ind: 0, by: new Map() };
      let r = null;
      for (const c of B.cmds) {
        if (c[0] === 'setPipeline') r = recOf(c[1]);
        else if (isDraw(c[0])) {
          const ind = c[0].endsWith('Indirect'),
            t = ind ? 0 : ((c[1] / 3) | 0) * (c[2] === undefined ? 1 : c[2]);
          B.sum.draws++;
          B.sum.tris += t;
          if (ind) B.sum.ind++;
          if (r) {
            const q = B.sum.by.get(r) || { n: 0, tris: 0, big: 0 };
            q.n++;
            q.tris += t;
            q.big++;
            B.sum.by.set(r, q);
          }
        }
      }
    }
    st.draws += B.sum.draws;
    st.tris += B.sum.tris;
    st.ind += B.sum.ind;
    for (const [r, q] of B.sum.by) {
      const z = st.byPipe.get(r) || { n: 0, tris: 0, big: 0 };
      z.n += q.n;
      z.tris += q.tris;
      z.big += q.big;
      st.byPipe.set(r, z);
    }
  }
  function expand(st, bd) {
    tally(st, bd);
    const B = keep.bundles.get(bd);
    if (!B) return;
    for (const c of B.cmds) {
      if (c[0] === 'setBindGroup' && c.length > 4)
        st.cmds.push(c[0], -1, [c[1], c[2], Array.from(c[3]).slice(c[4], c[4] + c[5])], 0, 0, 0, 0);
      else st.cmds.push(c[0], c.length - 1, c[1], c[2], c[3], c[4], c[5]);
    }
    st.cmds.push('reset', 0, 0, 0, 0, 0, 0);
  }

  function begin(win, enc, p, d) {
    const cols = d.colorAttachments ? Array.from(d.colorAttachments) : [];
    const ds = d.depthStencilAttachment;
    const c0 = cols.find(Boolean);
    const ct = c0 ? texOf(c0.view) : null,
      dt = ds ? texOf(ds.view) : null;
    const t = dt || ct;
    for (const c of cols)
      if (c) {
        const x = texOf(c.view);
        if (x && x.label) seenTex.set(x.label, x);
      }
    if (dt && dt.label) seenTex.set(dt.label, dt);
    const st = {
      index: cur.passes.length,
      label: String(d.label || ''),
      win,
      enc,
      dev: null,
      colors: cols.map((c) => {
        const x = c && texOf(c.view);
        return x ? x.format : c ? '?' : null;
      }),
      colorTex: cols.map((c) => (c ? texOf(c.view) : null)),
      depth: dt ? dt.format : ds ? '?' : null,
      depthTex: dt,
      depthKey: dt || (ds && ds.view) || null,
      w: t ? t.width : 0,
      h: t ? t.height : 0,
      samples: t ? t.sampleCount : 1,
      layers: t ? t.depthOrArrayLayers : 1,
      clear: !!ds && ds.depthLoadOp === 'clear',
      clearZ: ds ? ds.depthClearValue : undefined,
      readOnly: !!ds && !!ds.depthReadOnly,
      draws: 0,
      tris: 0,
      ind: 0,
      bundles: 0,
      byPipe: new Map(),
      r: null,
      vp: null,
      cmds: null,
      rec: false,
      canvas: false,
    };
    if (ct && !ds && nested() && ct.width === host.canvas.width && onScreen(ct)) {
      st.canvas = true;
      toScreen.set(enc, win);
    }
    if (active && active.kind && ds && maybe(st)) {
      st.rec = true;
      st.cmds = [];
    }
    cur.passes.push(st);
    open.set(p, st);
  }

  const weight = (st) => {
    let w = 0;
    for (const [r, q] of st.byPipe) if (solid(r) && (q.big || q.tris > 2 * q.n)) w += q.tris + q.n * 200;
    return w;
  };
  const sig = (st) => `${st.w}x${st.h}|${st.colors.join()}|${st.depth}|${st.label}`;

  function choose(f) {
    const cw = host.canvas.width,
      ch = host.canvas.height,
      asp = cw / ch;
    const groups = new Map();
    for (const st of f.passes) {
      if (!st.depthKey) continue;
      st.pipes = [...st.byPipe.keys()];
      st.indirect = st.ind;
      let forced;
      if (G.pass)
        try {
          forced = G.pass(st, f);
        } catch (e) {
          log(e);
        }
      st.forced = forced;
      if (forced === false) continue;
      const w = weight(st);
      if (!w && !forced) continue;
      let g = groups.get(st.depthKey);
      if (!g) groups.set(st.depthKey, (g = { key: st.depthKey, w: 0, color: false, list: [], st, forced: false }));
      g.w += w;
      g.list.push(st);
      if (st.colors.some(Boolean)) g.color = true;
      if (forced) g.forced = true;
    }
    let best = null,
      bs = -1;
    for (const g of groups.values()) {
      const st = g.st;
      let sc = Math.log10(g.w + 10);
      if (g.color) sc += 6;
      if (st.w) {
        const a = Math.abs(Math.log(st.w / st.h / asp));
        sc -= a * 12;
        if (st.w === st.h) sc -= 4;
        sc += Math.min(1, st.w / cw) * 2;
        if (st.layers > 1) sc -= 3;
      }
      if (g.forced) sc += 100;
      g.sc = sc;
      if (sc > bs) {
        bs = sc;
        best = g;
      }
    }
    if (!best) return null;
    const keys = new Set([best.key]);
    for (const g of groups.values()) if (g.forced) keys.add(g.key);
    if (nested()) {
      const per = new Map();
      for (const g of groups.values()) {
        const o = per.get(g.st.win);
        if (!o || g.sc > o.sc) per.set(g.st.win, g);
      }
      for (const g of per.values()) keys.add(g.key);
      if (plan) for (const k of plan.keys) if (!groups.has(k) && keys.size < 6) keys.add(k);
    }
    let rev = null;
    const sigs = new Set();
    for (const g of groups.values())
      if (keys.has(g.key))
        for (const st of g.list) {
          sigs.add(sig(st));
          if (rev === null) for (const r of st.byPipe.keys()) if (solid(r) && (rev = revOf(r)) !== null) break;
          if (rev === null && st.clear && st.clearZ !== undefined) rev = st.clearZ < 0.5;
        }
    return { keys, sigs, rev: !!rev, w: best.st.w, h: best.st.h, any: !!G.pass };
  }
  function maybe(st) {
    if (!plan) return false;
    if (plan.keys.has(st.depthKey) || plan.sigs.has(sig(st))) return true;
    if (G.pass) return true;
    if (nested() && st.w && Math.abs(st.w / st.h - host.canvas.width / host.canvas.height) < 0.03) return true;
    return (
      !cur.matched &&
      st.w &&
      Math.abs(st.w / st.h - host.canvas.width / host.canvas.height) < 0.03 &&
      st.colors.some(Boolean) &&
      plan.lost
    );
  }

  function finish(st) {
    st.pipes = [...st.byPipe.keys()];
    st.indirect = st.ind;
    if (active && active.mode.afterPass && !active.failed) {
      try {
        active.mode.afterPass(st, st.enc, ctx);
      } catch (e) {
        trouble(e);
      }
    }
    if (!st.rec || !active || !active.kind) return;
    let take = plan.keys.has(st.depthKey) || (plan.lost && plan.sigs.has(sig(st)));
    if (!take && plan.lost && !cur.matched && weight(st) > 0 && st.colors.some(Boolean)) take = true;
    if (G.pass) {
      let f;
      try {
        f = G.pass(st, cur);
      } catch {}
      if (f !== undefined) take = !!f;
    }
    if (!take) {
      st.cmds = null;
      return;
    }
    cur.matched = true;
    if (!st.dev && st.byPipe.size) st.dev = st.byPipe.keys().next().value.dev;
    if (!st.dev) return;
    replay(st);
    st.cmds = null;
  }

  function call(R, p, c, i) {
    const f = R[c[i]];
    switch (c[i + 1]) {
      case -1:
        return apply(f, p, c[i + 2]);
      case 1:
        return f.call(p, c[i + 2]);
      case 2:
        return f.call(p, c[i + 2], c[i + 3]);
      case 3:
        return f.call(p, c[i + 2], c[i + 3], c[i + 4]);
      case 4:
        return f.call(p, c[i + 2], c[i + 3], c[i + 4], c[i + 5]);
      case 5:
        return f.call(p, c[i + 2], c[i + 3], c[i + 4], c[i + 5], c[i + 6]);
      default:
        return apply(f, p, c.slice(i + 2, i + 2 + c[i + 1]));
    }
  }

  function wanted(st, r, c, i, n) {
    let ok = !!solid(r) && !(c[i] === 'draw' && c[i + 2] <= 6 && (c[i + 3] === undefined || c[i + 3] <= 1));
    if (active.kind === 'over' && ok && !r.zwrite && cur.pre) ok = false;
    else if (
      active.kind === 'over' &&
      !ok &&
      r &&
      !(c[i] === 'draw' && c[i + 2] <= 6 && (c[i + 3] === undefined || c[i + 3] <= 1)) &&
      r.tri &&
      r.zfmt &&
      !r.zwrite &&
      G.overdrawAll !== false &&
      r.zcmp !== 'always'
    )
      ok = true;
    const f = (active.mode && active.mode.draw) || G.draw;
    if (f && r) {
      st.r = r;
      const keepN = st.draws;
      st.draws = n;
      try {
        const x = f(drawOf(st, c[i], c[i + 2], c[i + 3], c[i + 4], c[i + 5], c[i + 6]), ctx);
        if (x !== undefined) ok = !!x;
      } catch {}
      st.draws = keepN;
    }
    return ok;
  }

  function sizeFor(st) {
    let w = st.w || (st.vp && st.vp[2]) || host.canvas.width,
      h = st.h || (st.vp && st.vp[3]) || host.canvas.height;
    if (G.size) [w, h] = G.size(st, ctx) || [w, h];
    else if (active && active.kind === 'line') {
      const k = Math.min(2, (2 * host.canvas.width) / w, Math.sqrt(4.2e6 / (w * h)));
      if (k > 1.2) {
        w *= k;
        h *= k;
      }
    }
    return [Math.max(1, Math.round(w)), Math.max(1, Math.round(h))];
  }

  function replay(st) {
    const s = D(st.dev),
      e = st.enc,
      E = s.N.GPUCommandEncoder;
    const who = nested() ? st.win : s;
    const had = cur.drew.get(who);
    const some = weight(st) > 0 || !!G.draw || !!active.mode.draw || (active.kind === 'over' && st.draws > 0);
    if (!some && (had || !st.clear)) return;
    let T = s.sets.get(who);
    if (!had || !T) {
      const [w, h] = plan.w && plan.keys.size > 1 && !G.size ? sizeFor({ w: plan.w, h: plan.h }) : sizeFor(st);
      T = targets(s, w, h, who);
    }
    const rev = plan.rev;
    const first = !had;
    if (first) cur.pre = false;
    let fresh = first ? st.clear || !G.keep : st.clear && st.depthKey === had && some;
    if (G.clear) {
      const x = G.clear(st, ctx, first);
      if (x !== undefined) fresh = !!x;
    }
    if (first) cur.drew.set(who, st.depthKey);
    cur.dev = s;
    cur.who = who;
    const kind = active.kind === 'line' ? 'geo' : active.kind;
    const zc = rev ? 0 : 1;
    const att = (view) => ({ view, loadOp: fresh ? 'clear' : 'load', storeOp: 'store', clearValue: [0, 0, 0, 0] });
    let p;
    if (kind === 'over') p = E.beginRenderPass.call(e, { colorAttachments: [att(T.cv)] });
    else
      p = E.beginRenderPass.call(e, {
        colorAttachments: kind === 'geo' ? [att(T.zv)] : [att(T.zv), att(T.cv)],
        depthStencilAttachment: {
          view: T.dv,
          depthLoadOp: fresh ? 'clear' : 'load',
          depthStoreOp: 'store',
          depthClearValue: zc,
        },
      });
    if (kind === 'over') for (const r of st.byPipe.keys()) if (solid(r) && r.zwrite) cur.pre = true;
    run(s, p, st, kind, rev, T, null);
    s.N.GPURenderPassEncoder.end.call(p);
    if (active.kind === 'line') {
      const prep = prepareLines(s, e, st);
      p = E.beginRenderPass.call(e, {
        colorAttachments: [
          { view: T.cv, loadOp: fresh ? 'clear' : 'load', storeOp: 'store', clearValue: [0, 0, 0, 0] },
        ],
        depthStencilAttachment: { view: T.dv, depthReadOnly: true },
      });
      run(s, p, st, 'line', rev, T, prep);
      s.N.GPURenderPassEncoder.end.call(p);
    }
  }

  function prepareLines(s, e, st) {
    const k = edgeKit(s),
      c = st.cmds;
    const prep = { args: new Map() };
    let r = null,
      ib = null,
      n = 0;
    const spans_ = new Map(),
      part = [];
    for (let i = 0; i < c.length; i += 7) {
      const op = c[i];
      if (op === 'setPipeline') r = recOf(c[i + 2]);
      else if (op === 'setIndexBuffer') ib = [c[i + 2], c[i + 3], c[i + 4] || 0];
      else if (op === 'reset') {
        r = null;
        ib = null;
      } else if (isDraw(op)) {
        n++;
        if (!r || r.topo !== 'triangle-list' || !wanted(st, r, c, i, n) || (G.lineCut === 'skip' && cutout(r)))
          continue;
        const ix = op.includes('Indexed');
        let cap = k.seqTris;
        if (ix) {
          const x = ib && edgesOf(s, e, ib[0], ib[1], ib[2]);
          if (!x) continue;
          cap = x.tris;
          const a = c[i + 2],
            b = c[i + 3];
          if (op === 'drawIndexed' && (x.spans || (c[i + 4] || 0) % 3)) {
            if (a >= 3 && b !== 0)
              part.push({
                i,
                ib,
                op,
                a,
                b: b === undefined ? 1 : b,
                f: c[i + 4] || 0,
                bv: c[i + 5] || 0,
                fi: c[i + 6] || 0,
              });
            continue;
          }
          if (op === 'drawIndexedIndirect' && x.spans) {
            if (indirectReadable(a) && !((b || 0) % 4) && (b || 0) + 20 <= a.size)
              part.push({ i, ib, op, a, b: b || 0 });
            continue;
          }
        }
        if (op === 'drawIndirect' || op === 'drawIndexedIndirect') {
          const b = c[i + 2],
            o = c[i + 3] || 0,
            len = ix ? 20 : 16;
          if (!indirectReadable(b) || o % 4 || o + len > b.size) continue;
          let sp = spans_.get(b);
          if (!sp) spans_.set(b, (sp = { from: o, to: o + len, list: [] }));
          sp.from = Math.min(sp.from, o);
          sp.to = Math.max(sp.to, o + len);
          sp.list.push([i, o, ix, cap]);
        }
      }
    }
    const slot = (cur.slots = (cur.slots || 0) + 1);
    let q = 0;
    if (part.length) spans(s, e, part.slice(0, 16000), prep, slot);
    for (const [b, sp] of spans_) {
      const len = sp.to - sp.from,
        cnt = Math.min(sp.list.length, 16384);
      if (len > 16 << 20) continue;
      const key = slot + ':' + q++;
      let A = k.pool.get(key);
      if (!A || A.len < len || A.cnt < cnt) {
        if (A) for (const x of [A.src, A.out, A.tab]) cur.temp.push([s, x]);
        const L = Math.max(len, 1024),
          Cn = Math.max(cnt, 64),
          mk = (size, usage) => s.N.GPUDevice.createBuffer.call(s.dev, { size, usage });
        A = { len: L, cnt: Cn, src: mk(L, 0x88), out: mk(Cn * 20, 0x180), tab: mk(Cn * 16, 0x88) };
        A.group = s.group(
          k.al,
          [A.src, A.out, A.tab].map((buffer, binding) => ({ binding, resource: { buffer } })),
        );
        k.pool.set(key, A);
      }
      const tab = new Uint32Array(A.cnt * 4);
      for (let j = 0; j < cnt; j++) {
        const [i, o, ix, cap] = sp.list[j];
        tab.set([(o - sp.from) / 4, j * 5, ix ? 1 : 0, cap], j * 4);
        prep.args.set(i, [A.out, j * 20]);
      }
      s.write(A.tab, 0, tab);
      s.N.GPUCommandEncoder.copyBufferToBuffer.call(e, b, sp.from, A.src, 0, len);
      dispatch(s, e, k.args, A.group, cnt);
    }
    return prep;
  }
  const indirectReadable = (b) => !!(b.usage & 0x100) && !(b.usage & 3);

  function run(s, p, st, kind, rev, T, prep) {
    const R = s.N.GPURenderPassEncoder,
      c = st.cmds;
    let r = null,
      v = null,
      ib = null,
      bound = null,
      n = 0,
      setV = null;
    const sx = st.w ? T.w / st.w : 1,
      sy = st.h ? T.h / st.h : 1;
    for (let i = 0; i < c.length; i += 7) {
      const op = c[i];
      switch (op) {
        case 'setPipeline':
          r = recOf(c[i + 2]);
          v = null;
          continue;
        case 'reset':
          r = null;
          v = null;
          ib = null;
          continue;
        case 'setBindGroup':
          call(R, p, c, i);
          continue;
        case 'setIndexBuffer':
          ib = [c[i + 2], c[i + 3], c[i + 4] || 0];
          if (!prep) call(R, p, c, i);
          continue;
        case 'setViewport': {
          const a = c[i + 2];
          R.setViewport.call(
            p,
            a[0] * sx,
            a[1] * sy,
            Math.min(a[2] * sx, T.w - a[0] * sx),
            Math.min(a[3] * sy, T.h - a[1] * sy),
            a[4],
            a[5],
          );
          continue;
        }
        case 'setScissorRect': {
          const x = Math.floor(c[i + 2] * sx),
            y = Math.floor(c[i + 3] * sy);
          R.setScissorRect.call(
            p,
            x,
            y,
            Math.max(0, Math.min(T.w - x, Math.ceil(c[i + 4] * sx))),
            Math.max(0, Math.min(T.h - y, Math.ceil(c[i + 5] * sy))),
          );
          continue;
        }
        case 'setBlendConstant':
        case 'setStencilReference':
          continue;
        case 'setVertexBuffer':
        case 'setImmediates':
          call(R, p, c, i);
          continue;
      }
      n++;
      if (!r || !wanted(st, r, c, i, n)) continue;
      if (prep && (r.topo !== 'triangle-list' || op.startsWith('multi') || (G.lineCut === 'skip' && cutout(r))))
        continue;
      if (!v) v = variant(s, r, kind, rev);
      if (!v.pipe) {
        if (!v.bad && !v.skip) cur.missing.add(v);
        continue;
      }
      if (setV !== v) {
        R.setPipeline.call(p, v.pipe);
        setV = v;
      }
      cur.count++;
      if (!prep) {
        call(R, p, c, i);
        continue;
      }
      const a = c[i + 2],
        b = c[i + 3],
        f = c[i + 4] || 0;
      if (op === 'drawIndexed' || op === 'drawIndexedIndirect') {
        const sp = prep.args.get(i);
        if (sp && sp[2]) {
          if (bound !== sp[2]) {
            R.setIndexBuffer.call(p, sp[2], 'uint32');
            bound = sp[2];
          }
          if (sp[0]) R.drawIndexedIndirect.call(p, sp[0], sp[1]);
          else R.drawIndexed.call(p, sp[3], b === undefined ? 1 : b, sp[1], c[i + 5] || 0, c[i + 6] || 0);
          continue;
        }
        const x = ib && edgesOf(s, st.enc, ib[0], ib[1], ib[2]);
        if (!x || x.spans) continue;
        if (bound !== x.out) {
          R.setIndexBuffer.call(p, x.out, 'uint32');
          bound = x.out;
        }
        if (op === 'drawIndexed')
          R.drawIndexed.call(
            p,
            ((a / 3) | 0) * 6,
            b === undefined ? 1 : b,
            ((f / 3) | 0) * 6,
            c[i + 5] || 0,
            c[i + 6] || 0,
          );
        else {
          const o = prep.args.get(i);
          if (o !== undefined) R.drawIndexedIndirect.call(p, o[0], o[1]);
        }
      } else {
        if (bound !== s.kit.seq) {
          R.setIndexBuffer.call(p, s.kit.seq, 'uint32');
          bound = s.kit.seq;
        }
        if (op === 'draw')
          R.drawIndexed.call(p, Math.min((a / 3) | 0, s.kit.seqTris) * 6, b === undefined ? 1 : b, 0, f, c[i + 5] || 0);
        else {
          const o = prep.args.get(i);
          if (o !== undefined) R.drawIndexedIndirect.call(p, o[0], o[1]);
        }
      }
    }
  }

  const PRE = { clay: 'pre', parts: 'pre', wireframe: 'dens' };
  function look(s, name, format) {
    const key = name + format;
    let l = s.looks.get(key);
    if (!l) {
      const n = s.N.GPUDevice;
      if (!s.lookL) {
        const t = (binding) => ({ binding, visibility: 2, texture: { sampleType: 'unfilterable-float' } });
        s.lookL = n.createBindGroupLayout.call(s.dev, {
          entries: [{ binding: 0, visibility: 2, buffer: { type: 'uniform' } }, t(1), t(2), t(3)],
        });
        s.lookP = n.createPipelineLayout.call(s.dev, { bindGroupLayouts: [s.lookL] });
        s.blank = s.view(s.tex(1, 1, CF));
      }
      const pipe = n.createRenderPipeline.call(s.dev, {
        layout: s.lookP,
        vertex: { module: s.mod(LOOK), entryPoint: 'vs' },
        fragment: { module: s.mod(LOOK), entryPoint: name, targets: [{ format }] },
      });
      s.looks.set(key, (l = { pipe }));
    }
    return l;
  }
  function full(s, e, view, l, g) {
    const R = s.N.GPURenderPassEncoder;
    const p = s.N.GPUCommandEncoder.beginRenderPass.call(e, {
      colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
    });
    R.setPipeline.call(p, l.pipe);
    R.setBindGroup.call(p, 0, g);
    R.draw.call(p, 3);
    R.end.call(p);
  }
  function canvasFor(s) {
    return (
      keep.canvases.find((c) => realDev(c.conf.device) === s.dev && c.ctx.canvas === host.canvas) ||
      keep.canvases.find((c) => realDev(c.conf.device) === s.dev) ||
      null
    );
  }
  function basis(cam) {
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const nz = (a) => {
      const l = Math.hypot(...a) || 1;
      return a.map((x) => x / l);
    };
    const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    if (!cam) return { r: [1, 0, 0], u: [0, 1, 0], b: [0, 0, 1], fov: 0.9, pos: [0, 0, 0] };
    const b = nz(sub(cam.position, cam.target));
    let up = cam.up && cam.up.length >= 3 ? Array.from(cam.up) : [0, 1, 0];
    let r = cr(up, b);
    if (Math.hypot(...r) < 1e-4) r = [1, 0, 0];
    r = nz(r);
    up = cr(b, r);
    return { r, u: up, b, fov: cam.fovY || 0.9, pos: Array.from(cam.position) };
  }
  function measure(s, e) {
    if (s.reading || frameNo - s.rangeAt < (s.range ? 20 : 1)) return;
    s.rangeAt = frameNo;
    if (!s.rk) {
      const pipe = s.N.GPUDevice.createComputePipeline.call(s.dev, {
        layout: 'auto',
        compute: { module: s.mod(RANGE), entryPoint: 'main' },
      });
      s.rk = {
        pipe,
        layout: s.N.GPUComputePipeline.getBindGroupLayout.call(pipe, 0),
        out: s.buf(2304 * 4, 0x84),
        back: s.buf(2304 * 4, 0x9),
      };
    }
    const k = s.rk;
    dispatch(
      s,
      e,
      k.pipe,
      s.group(k.layout, [
        { binding: 0, resource: s.T.zv },
        { binding: 1, resource: { buffer: k.out } },
      ]),
      2304,
    );
    s.N.GPUCommandEncoder.copyBufferToBuffer.call(e, k.out, 0, k.back, 0, 2304 * 4);
    s.reading = true;
    s.after = () => {
      s.after = null;
      const B = s.N.GPUBuffer;
      s.rangeJob = B.mapAsync
        .call(k.back, 1)
        .then(() => {
          const a = Array.from(new Float32Array(B.getMappedRange.call(k.back)))
            .filter((x) => x > 0 && isFinite(x))
            .sort((x, y) => x - y);
          B.unmap.call(k.back);
          if (a.length > 8) {
            const lo = a[Math.floor(a.length * 0.02)] * 0.8,
              hi = Math.max(a[Math.floor(a.length * 0.98)] * 1.25, lo * 4);
            s.cover = a.length / 2304;
            const md = a[a.length >> 1];
            s.mid = s.mid && !s.snap ? s.mid * 0.6 + md * 0.4 : md;
            s.range = s.range && !s.snap ? [s.range[0] * 0.6 + lo * 0.4, s.range[1] * 0.6 + hi * 0.4] : [lo, hi];
            s.snap = false;
          } else s.cover = a.length / 2304;
        })
        .catch(() => {})
        .finally(() => {
          s.reading = false;
        });
    };
  }
  function present(s, f) {
    const cv = canvasFor(s);
    if (!cv || !s.T) return;
    const N = nat(cv.win),
      m = active.mode;
    const tex = N.GPUCanvasContext.getCurrentTexture.call(cv.ctx);
    const format = tex.format;
    const name = active.look,
      T = s.T;
    const l = look(s, name, format);
    const tm = m.tonemap || 'srgb';
    const pre = PRE[name] || (name === 'value' && /^lit/.test(tm) ? 'pre' : null);
    const pw = Math.max(1, Math.floor(tex.width / 2)),
      ph = Math.max(1, Math.floor(tex.height / 2));
    const grp = (x) =>
      s.group(s.lookL, [
        { binding: 0, resource: { buffer: s.ubuf } },
        { binding: 1, resource: T.zv },
        { binding: 2, resource: T.cv },
        { binding: 3, resource: x },
      ]);
    if (!T.g0) T.g0 = grp(s.blank);
    if (pre && (!T.pre || T.pre.width !== pw || T.pre.height !== ph)) {
      if (T.pre) s.N.GPUTexture.destroy.call(T.pre);
      T.pre = s.N.GPUDevice.createTexture.call(s.dev, { size: [pw, ph], format: CF, usage: 0x14 });
      T.pv = s.view(T.pre);
      T.g1 = grp(T.pv);
    }
    const B = basis(f.cam),
      u = s.u,
      ty = Math.tan(B.fov / 2);
    const rg = (G.range && G.range(ctx)) || s.range || [0.5, 500];
    let focus = f.cam
      ? f.cam.focusDistance ||
        f.cam.focusDist ||
        Math.hypot(
          f.cam.position[0] - f.cam.target[0],
          f.cam.position[1] - f.cam.target[1],
          f.cam.position[2] - f.cam.target[2],
        )
      : 0;
    const mid = s.mid || Math.sqrt(rg[0] * rg[1]);
    if (!(focus > 0)) focus = mid;
    focus = Math.min(Math.max(focus, rg[0] * 1.5), Math.max(mid, rg[0] * 1.5) * 1.5);
    u.set([T.w, T.h, tex.width, tex.height, ty * (T.w / T.h), ty, rg[0], rg[1], ...B.r, focus, ...B.u, 0, ...B.b, 0]);
    u.set(
      [
        typeof m.exposure === 'function' ? m.exposure(ctx) : m.exposure || 1,
        { hdr: 2, srgb: 1, lit: 3, 'lit-srgb': 4 }[tm] || 0,
        0,
        0,
      ],
      20,
    );
    s.write(s.ubuf, 0, u);
    const e = s.enc();
    if (active.kind !== 'over') measure(s, e);
    if (pre) full(s, e, T.pv, look(s, pre, CF), T.g0);
    const view = s.view(tex);
    full(s, e, view, l, pre ? T.g1 : T.g0);
    if (m.overlay)
      m.overlay(ctx, {
        encoder: e,
        view,
        format,
        device: s.dev,
        depthView: s.T.zv,
        w: tex.width,
        h: tex.height,
        viewProj: viewProj(B, tex.width / tex.height),
        reverseZ: true,
        near: 0.05,
      });
    s.submit(e);
    if (s.after) s.after();
  }
  function viewProj(B, asp) {
    const { r, u, b, pos } = B,
      fy = 1 / Math.tan(B.fov / 2),
      fx = fy / asp,
      n = 0.05;
    const dot = (a, c) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2];
    const V = [
      r[0],
      u[0],
      b[0],
      0,
      r[1],
      u[1],
      b[1],
      0,
      r[2],
      u[2],
      b[2],
      0,
      -dot(r, pos),
      -dot(u, pos),
      -dot(b, pos),
      1,
    ];
    const P = [fx, 0, 0, 0, 0, fy, 0, 0, 0, 0, 0, -1, 0, 0, n, 0];
    const o = new Float32Array(16);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[i * 4 + j] += P[k * 4 + j] * V[i * 4 + k];
    return o;
  }

  function showTex() {
    const m = active.mode,
      o = m.show(ctx);
    if (!o) return false;
    const dev = o.device || main.conf.device,
      s = D(dev),
      cv = canvasFor(s);
    if (!cv) return false;
    const ins = (o.inputs || [o]).map((x) => {
      const src = x.texture,
        fmt = x.format || (src && src.format) || '';
      if (x.buffer) return { x, buf: true };
      const isDepth = /^depth/.test(fmt),
        ms = (x.samples || (src && src.sampleCount) || 1) > 1;
      const int = /uint$/.test(fmt) ? 'u32' : /sint$/.test(fmt) ? 'i32' : 'f32';
      const dim = x.dim || '2d';
      return {
        x,
        src,
        isDepth,
        int,
        dim,
        type: isDepth
          ? ms
            ? 'texture_depth_multisampled_2d'
            : `texture_depth_${dim}`
          : `texture_${ms ? 'multisampled_' : ''}${dim}<${int}>`,
      };
    });
    const tex = nat(cv.win).GPUCanvasContext.getCurrentTexture.call(cv.ctx);
    const tm = o.tonemap || m.tonemap || 'none';
    const key = [
      'show',
      m.id,
      tex.format,
      tm,
      o.decode || o.body || '',
      o.pre || '',
      o.flipY ? 1 : 0,
      ...ins.map((i) => i.type || i.x.type || 'f32'),
    ].join('|');
    let l = s.looks.get(key);
    if (!l) {
      let decl = '',
        load = '';
      ins.forEach((i, k) => {
        if (i.buf) {
          decl += `@group(0) @binding(${k + 1}) var<storage, read> b${k}: array<${i.x.type || 'u32'}>;\n`;
          return;
        }
        decl += `@group(0) @binding(${k + 1}) var t${k}: ${i.type};\n`;
        if (i.dim !== '2d') return;
        decl += `fn L${k}(q: vec2i) -> vec4<${i.int}> { let d = vec2i(textureDimensions(t${k})); let r = clamp(q, vec2i(0), d - 1); return ${i.isDepth ? `vec4f(textureLoad(t${k}, r, 0))` : `textureLoad(t${k}, r, 0)`}; }\nfn S${k}(uv: vec2f) -> vec4<${i.int}> { return L${k}(vec2i(uv * vec2f(textureDimensions(t${k})))); }\n`;
        load += `let c${k} = S${k}(uv);\n`;
      });
      const one = ins[0] && !ins[0].buf && ins[0].dim === '2d';
      const mine = (k, t) => (new RegExp(`fn\\s+${k}\\s*\\(`).test(o.pre || '') ? '' : t);
      const code = `${FULL}${HASH}
${mine('hash', 'fn hash(v: u32) -> u32 { return vm_hash(v); }')}
${mine('tint', 'fn tint(v: u32) -> vec3f { return vm_tint(v); }')}
${mine('ramp', 'fn ramp(t: f32) -> vec3f { return vm_ramp(t); }')}
@group(0) @binding(0) var<uniform> u: array<vec4f, 4>;
${decl}
fn enc(c: vec3f) -> vec3f { return pow(clamp(c, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2)); }
fn film(x: vec3f) -> vec3f { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0)); }
fn heat(t: f32) -> vec3f {
  var s = array<vec3f, 6>(vec3f(0.063, 0.102, 0.29), vec3f(0.122, 0.435, 0.816), vec3f(0.184, 0.749, 0.561), vec3f(0.949, 0.82, 0.227), vec3f(0.941, 0.392, 0.165), vec3f(1.0, 0.945, 0.878));
  let x = clamp(t, 0.0, 1.0) * 5.0; let i = min(i32(x), 4);
  return mix(s[i], s[i + 1], x - f32(i));
}
${o.pre || ''}
@fragment fn fs(@builtin(position) f: vec4f) -> @location(0) vec4f {
  var uv = f.xy / u[0].xy;
  ${o.flipY ? 'uv.y = 1.0 - uv.y;' : ''}
  ${load}
  ${one ? 'let px = vec2i(uv * vec2f(textureDimensions(t0))); let c = c0;' : ''}
  var o: vec3f;
  ${o.body || `o = ${o.decode || 'vec3f(c.rgb)'};`}
  o = o * u[0].z;
  ${tm === 'hdr' ? 'o = enc(film(max(o, vec3f(0.0))));' : tm === 'srgb' ? 'o = enc(o);' : ''}
  return vec4f(o, 1.0);
}`;
      const mod = s.mod(code);
      const pipe = s.N.GPUDevice.createRenderPipeline.call(dev, {
        layout: 'auto',
        vertex: { module: mod, entryPoint: 'vs' },
        fragment: { module: mod, entryPoint: 'fs', targets: [{ format: tex.format }] },
      });
      const used = ins.map((i, k) =>
        !i.buf && i.dim === '2d'
          ? true
          : new RegExp(`\\b${i.buf ? 'b' : 't'}${k}\\b`).test((o.pre || '') + (o.body || '') + (o.decode || '')),
      );
      s.looks.set(
        key,
        (l = {
          pipe,
          mod,
          code,
          used,
          layout: s.N.GPURenderPipeline.getBindGroupLayout.call(pipe, 0),
          ub: s.buf(64, 0x48),
        }),
      );
    }
    const ex = o.exposure || (typeof m.exposure === 'function' ? m.exposure(ctx) : m.exposure) || 1;
    const U = new Float32Array(16);
    U.set([tex.width, tex.height, ex, host.time || 0]);
    if (o.params) U.set(Array.from(o.params).slice(0, 12), 4);
    s.write(l.ub, 0, U);
    const ent = [{ binding: 0, resource: { buffer: l.ub } }];
    ins.forEach((i, k) => {
      if (!l.used[k]) return;
      const x = i.x;
      const resource = i.buf
        ? { buffer: x.buffer, offset: x.offset || 0, ...(x.size ? { size: x.size } : {}) }
        : x.view ||
          s.view(
            i.src,
            i.dim === '2d'
              ? {
                  dimension: '2d',
                  mipLevelCount: 1,
                  arrayLayerCount: 1,
                  baseArrayLayer: x.layer || 0,
                  ...(i.isDepth ? { aspect: 'depth-only' } : {}),
                }
              : { dimension: i.dim },
          );
      ent.push({ binding: k + 1, resource });
    });
    const e = s.enc();
    const p = s.N.GPUCommandEncoder.beginRenderPass.call(e, {
      colorAttachments: [{ view: s.view(tex), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
    });
    const R = s.N.GPURenderPassEncoder;
    R.setPipeline.call(p, l.pipe);
    R.setBindGroup.call(p, 0, s.group(l.layout, ent));
    R.draw.call(p, 3);
    R.end.call(p);
    if (m.overlay)
      m.overlay(ctx, {
        encoder: e,
        view: s.view(tex),
        format: tex.format,
        device: s.dev,
        depthView: null,
        w: tex.width,
        h: tex.height,
        viewProj: viewProj(basis(safeCam()), tex.width / tex.height),
        reverseZ: true,
        near: 0.05,
      });
    s.submit(e);
    return true;
  }
  function overlayOnly() {
    const s = D(main.conf.device),
      cv = canvasFor(s);
    const tex = nat(cv.win).GPUCanvasContext.getCurrentTexture.call(cv.ctx);
    const e = s.enc();
    active.mode.overlay(ctx, {
      encoder: e,
      view: s.view(tex),
      format: tex.format,
      device: s.dev,
      depthView: null,
      w: tex.width,
      h: tex.height,
      viewProj: viewProj(basis(cur ? cur.cam : host.camera()), tex.width / tex.height),
      reverseZ: true,
      near: 0.05,
    });
    s.submit(e);
  }

  function swapOne(m, r, map) {
    const s = D(r.dev),
      d = r.desc;
    let desc = null;
    const L = () => {
      if (d.layout && d.layout !== 'auto') return d.layout;
      return null;
    };
    try {
      if (r.compute) {
        const c = m.swap(r.cs, r, 'compute', ctx);
        if (c && c !== r.cs) desc = { ...d, compute: { ...d.compute, module: s.mod(c) } };
      } else {
        const v = m.swap(r.vs, r, 'vertex', ctx),
          f = r.fs ? m.swap(r.fs, r, 'fragment', ctx) : null;
        const vc = v && v !== r.vs,
          fc = f && f !== r.fs;
        if (vc || fc) {
          desc = { ...d, vertex: { ...d.vertex } };
          if (d.fragment) desc.fragment = { ...d.fragment };
          if (vc) desc.vertex.module = s.mod(v);
          if (fc) desc.fragment.module = s.mod(f);
        }
      }
    } catch (e) {
      map.set(r.pipe, null);
      return Promise.reject(e);
    }
    if (!desc) {
      map.set(r.pipe, null);
      return null;
    }
    if (!L()) {
      map.set(r.pipe, null);
      return Promise.reject(new Error('auto layout in ' + r.label));
    }
    delete desc.label;
    const job = (r.compute ? s.N.GPUDevice.createComputePipelineAsync : s.N.GPUDevice.createRenderPipelineAsync).call(
      s.dev,
      desc,
    );
    map.set(r.pipe, null);
    return job.then(
      (p) => {
        map.set(r.pipe, p);
        return p;
      },
      async (e) => {
        const ms = [desc.compute, desc.vertex, desc.fragment]
          .filter(Boolean)
          .map((x) => [x.module, s.src.get(x.module) || '']);
        throw new Error(`${r.label || r.fsEntry || r.csEntry}: ${await why(s, ms, e)}`);
      },
    );
  }
  function lateSwap(p, r = recOf(p), a = active) {
    if (!r) {
      a.swap.set(p, null);
      return null;
    }
    const j = swapOne(a.mode, r, a.swap);
    if (!j) return null;
    a.bundles.clear();
    const sw = a.swap;
    const d = j
      .then(
        () => {
          a.bundles.clear();
          setTimeout(() => {
            if (active && active.swap === sw && !sw.jobs.size && !active.trying) {
              reset(active.mode);
              host.refresh();
            }
          });
        },
        (e) => {
          sw.err = e;
          if (active && active.swap === sw) trouble(e);
          else log(e);
        },
      )
      .finally(() => sw.jobs.delete(d));
    sw.jobs.add(d);
    return d;
  }
  function swapBundle(b) {
    const a = active;
    if (a.bundles.has(b)) return a.bundles.get(b);
    const B = keep.bundles.get(b);
    let out = b;
    if (B) for (const c of B.cmds) if (c[0] === 'setPipeline' && !a.swap.has(c[1])) lateSwap(c[1]);
    if (B && B.cmds.some((c) => c[0] === 'setPipeline' && a.swap.get(c[1]))) {
      const N = nat(keep.realms[0].win),
        E = N.GPURenderBundleEncoder;
      const e = N.GPUDevice.createRenderBundleEncoder.call(realDev(B.dev), B.desc);
      for (const c of B.cmds) {
        const args = c.slice(1);
        if (c[0] === 'setPipeline') args[0] = a.swap.get(args[0]) || args[0];
        apply(E[c[0]], e, args);
      }
      out = E.finish.call(e);
    }
    a.bundles.set(b, out);
    return out;
  }

  function trouble(e) {
    if (active && !active.failed) {
      active.failed = true;
      be.fail(e);
    }
  }
  const newFrame = (t, cam) => ({
    passes: [],
    t,
    cam: cam || safeCam(t),
    free: !!cam,
    drew: new Map(),
    dev: null,
    count: 0,
    missing: new Set(),
    temp: [],
    shown: new Set(),
    matched: false,
  });
  const safeCam = (t) => {
    try {
      return host.camera(t);
    } catch {
      return null;
    }
  };
  let lastT = null;

  function endFrame(f) {
    cur = null;
    open.clear();
    copen.clear();
    for (const [s, b] of f.temp) s.N.GPUBuffer.destroy.call(b);
    f.temp = [];
    if (f.passes.length) {
      for (const st of f.passes) {
        st.pipes = st.pipes || [...st.byPipe.keys()];
        st.indirect = st.ind;
        st.enc = null;
        st.cmds = null;
      }
      last = f;
    }
    if (!active || active.failed) return;
    try {
      const m = active.mode;
      if (active.kind) {
        if (f.passes.length && (!f.matched || frameNo % 30 === 0)) {
          const np = choose(f);
          if (
            np &&
            (!plan ||
              ![...np.keys].some((k) => plan.keys.has(k)) ||
              (nested() && [...np.keys].some((k) => !plan.keys.has(k))))
          ) {
            const had = plan;
            plan = np;
            if (had) host.refresh(4);
          } else if (np) for (const sg of np.sigs) plan.sigs.add(sg);
        }
        if (plan) plan.lost = !f.matched;
        if (f.missing.size) {
          const a = active;
          Promise.all([...f.missing].map((v) => v.done)).then(() => {
            if (active === a) {
              for (const v of f.missing) if (v.bad && a.strict) return trouble(new Error('capture failed'));
              host.refresh(4);
            }
          });
        }
        const s = f.dev || active.lastDev;
        if (f.dev) {
          const who =
            nested() && f.screen && f.drew.has(f.screen)
              ? f.screen
              : nested() && active.who && f.drew.has(active.who) && !f.screen
                ? active.who
                : f.who;
          if (active.who && who !== active.who) {
            s.snap = true;
            s.rangeAt = 0;
          }
          active.who = who;
          s.T = s.sets.get(who);
        }
        if (f.dev) active.lastDev = f.dev;
        if (s && s.T && (f.dev || f.passes.length)) present(s, f);
      } else if (m.show) showTex(f);
      else if (m.overlay) {
        cur = f;
        try {
          overlayOnly();
        } finally {
          cur = null;
        }
      }
      if (m.after) m.after(ctx);
    } catch (e) {
      trouble(e);
    }
  }

  function frame(render, t, cam) {
    if (!hooked) return render();
    frameNo++;
    if (active && !active.failed) {
      try {
        if (active.kind && G.before) G.before(ctx);
        if (active.mode.before) active.mode.before(ctx);
        if (lastT !== null && Math.abs(t - lastT) > 0.25)
          for (const s of devs.values()) {
            s.snap = true;
            s.rangeAt = 0;
          }
      } catch (e) {
        trouble(e);
      }
    }
    lastT = t;
    const f = (cur = newFrame(t, cam));
    let r;
    const bail = (e) => {
      cur = null;
      open.clear();
      copen.clear();
      if (!active || active.trying) throw e;
      trouble(e);
      const a = active;
      active = null;
      pending = a;
      try {
        if (a.entered && a.mode.leave) {
          a.entered = false;
          a.mode.leave(ctx);
        }
      } catch {}
      try {
        if (a.gEntered && G.leave) {
          a.gEntered = false;
          G.leave(ctx);
        }
      } catch {}
      a.touched = true;
      off();
      return render();
    };
    try {
      r = render();
    } catch (e) {
      return bail(e);
    }
    if (r && typeof r.then === 'function')
      return r.then((v) => {
        endFrame(f);
        return v;
      }, bail);
    endFrame(f);
    return r;
  }

  const root = host.entry ? new URL('.', host.entry).href : location.href;
  const ctx = {
    host,
    ctrl: host.ctrl,
    win: host.win,
    mod: host.mod,
    device: realDev(main.conf.device),
    keep,
    native: N0,
    wgsl: W,
    pipes,
    find(re, stage) {
      const t = (c) => {
        if (!c) return false;
        re.lastIndex = 0;
        return typeof re === 'string' ? c.includes(re) : re.test(c);
      };
      return pipes().filter((r) =>
        stage === 'compute'
          ? t(r.cs)
          : stage === 'vertex'
            ? t(r.vs)
            : stage === 'fragment'
              ? t(r.fs)
              : t(r.vs) || t(r.fs) || t(r.cs),
      );
    },
    get frame() {
      return cur && cur.passes.length ? cur : last;
    },
    get last() {
      return last;
    },
    get plan() {
      return plan;
    },
    texture(q) {
      if (typeof q === 'string') return seenTex.get(q) || null;
      for (const [k, v] of seenTex) if (q.test(k)) return v;
      return null;
    },
    textures: () => [...seenTex.keys()],
    texOf,
    replace,
    patch,
    log,
    module: (p) => import(new URL(p, root).href),
    state: {},
    gpu: (dev) => D(dev || main.conf.device),
    refresh: (n) => host.refresh(n),
    changed: () => {
      be.dirty = true;
    },
  };

  const modes = [],
    byId = new Map();
  const swaps = new Map();
  const kindOf = (id) => (id === 'wireframe' ? 'line' : id === 'overdraw' ? 'over' : 'geo');

  async function observe() {
    on();
    if (G.before)
      try {
        G.before(ctx);
      } catch (e) {
        log(e);
      }
    await host.redraw(1);
    let p = choose(last);
    if (!p) {
      await host.nudge();
      p = choose(last);
    }
    return p;
  }

  async function guard(fn) {
    const list = [...new Set(keep.canvases.map((c) => realDev(c.conf.device)))];
    for (const d of list) N0.GPUDevice.pushErrorScope.call(d, 'validation');
    let err = null;
    try {
      await fn();
    } catch (e) {
      err = e;
    }
    const res = await Promise.all(list.map((d) => N0.GPUDevice.popErrorScope.call(d).catch(() => null)));
    const e = err || res.find(Boolean);
    if (e) throw new Error(e.message || String(e));
  }

  async function reset(m) {
    try {
      if (m && m.reset) await m.reset(ctx);
      else if (adapter.reset) await adapter.reset(ctx);
      else if (typeof host.ctrl.resetHistory === 'function') host.ctrl.resetHistory();
    } catch (e) {
      log(e);
    }
  }

  async function enter(m) {
    on();
    const a = {
      mode: m,
      kind: null,
      look: null,
      swap: null,
      skip: m.skip || null,
      bundles: new Map(),
      failed: false,
      strict: false,
    };
    if (m.generic) {
      a.kind = kindOf(m.id);
      a.look = m.id;
    } else if (m.capture) {
      a.kind = 'cap:' + m.id;
      a.look = 'value';
      a.strict = true;
    } else if (m.overlay && m.base && m.base !== 'normal') {
      a.look = GENERIC.includes(m.base) ? m.base : 'clay';
      a.kind = kindOf(a.look);
    }
    pending = a;
    if (a.kind && G.enter) {
      a.gEntered = true;
      await G.enter(ctx);
    }
    if (m.enter) {
      a.entered = true;
      await m.enter(ctx);
    }
    if (m.swap) {
      let sw = swaps.get(m.id);
      if (!sw) {
        sw = new Map();
        sw.jobs = new Set();
        if (a.entered || a.gEntered || !last.passes.length) await host.redraw(1);
        const now = new Set();
        for (const st of last.passes) for (const r of st.byPipe.keys()) now.add(r);
        const jobs = [],
          later = [];
        for (const r of pipes()) {
          if (!r.compute && !now.has(r) && now.size) {
            later.push(r);
            continue;
          }
          const j = swapOne(m, r, sw);
          if (j) jobs.push(j);
        }
        if (!jobs.length) {
          while (later.length && !jobs.length) {
            const j = swapOne(m, later.shift(), sw);
            if (j) jobs.push(j);
          }
          if (!jobs.length && !m.enter && !m.skip && !m.lazy) throw new Error('nothing to swap');
        }
        await Promise.all(jobs);
        swaps.set(m.id, sw);
      }
      a.swap = sw;
    }
    if (a.swap || m.enter) await reset(m);
    if (a.kind) {
      const p = await observe();
      if (p) plan = p;
      if (!plan) throw new Error('no geometry found');
      const jobs = [],
        more = [];
      let any = 0;
      for (const st of last.passes) {
        if (!st.depthKey) continue;
        let take = plan.keys.has(st.depthKey);
        if (G.pass) {
          const f = G.pass(st, last);
          if (f !== undefined) take = !!f;
        }
        if (!take) continue;
        for (const r of st.byPipe.keys()) {
          if (!(solid(r) || ((G.draw || m.draw) && r.tri && r.zfmt) || (a.kind === 'over' && r.tri && r.zfmt)))
            continue;
          const s = D(r.dev);
          const v = variant(s, r, a.kind === 'line' ? 'geo' : a.kind, plan.rev);
          more.push(v.full);
          jobs.push(
            v.done.then(() => {
              if (v.pipe && (!a.strict || v.captured)) any++;
              if (v.bad && a.strict && v.tried !== false && captured(m, r)) throw new Error('capture failed');
            }),
          );
          if (a.kind === 'line' && r.topo === 'triangle-list' && (G.lineCut !== 'skip' || !cutout(r))) {
            const l = variant(s, r, 'line', plan.rev);
            jobs.push(l.done);
            more.push(l.full);
          }
        }
      }
      await Promise.all(jobs);
      if (!a.strict) await Promise.race([Promise.all(more), new Promise((ok) => setTimeout(ok, 1200))]);
      if (!any) throw new Error('no pipeline could be rebuilt');
      if (!a.strict && !G.needsFree) ahead(a);
    }
    active = a;
    pending = null;
    a.trying = true;
    for (const s of devs.values()) {
      s.snap = true;
      s.rangeAt = 0;
    }
    const saved = be.fail;
    let failed = null;
    be.fail = (e) => {
      failed = e;
    };
    try {
      await guard(() => host.redraw(1));
      if (failed) throw failed;
      if (a.kind) {
        if (!a.lastDev) {
          await guard(() => host.nudge());
          if (failed) throw failed;
        }
        const s = a.lastDev;
        if (!s) throw new Error('nothing captured');
        if (s.rangeJob) await s.rangeJob;
        await guard(() => host.redraw(1));
        if (failed) throw failed;
      }
    } finally {
      be.fail = saved;
      a.trying = false;
    }
    watchErrors(a);
    if (a.swap) {
      if (a.swap.err) throw a.swap.err;
      if (a.swap.jobs.size) {
        await Promise.all([...a.swap.jobs]);
        if (a.swap.err) throw a.swap.err;
        await host.redraw(1);
      }
    }
    return true;
  }
  function ahead(a) {
    const shape = (r) => r.zfmt + r.samples + r.targets.map((t) => t && t.format).join();
    const kinds = a.kind === 'line' ? ['geo', 'line'] : [a.kind];
    const like = new Set(),
      rev = plan.rev;
    for (const st of last.passes)
      for (const r of st.byPipe.keys())
        if (D(r.dev).variants.has(r.id + kinds[0] + (rev ? 'r' : ''))) like.add(shape(r));
    const todo = pipes()
      .filter(
        (r) =>
          !r.compute &&
          solid(r) &&
          layoutOf(r) &&
          like.has(shape(r)) &&
          !D(r.dev).variants.has(r.id + kinds[0] + (rev ? 'r' : '')),
      )
      .slice(0, 160);
    const next = async () => {
      while (todo.length && !dead && active === a) {
        const r = todo.shift(),
          s = D(r.dev);
        for (const k of kinds)
          if (k !== 'line' || (r.topo === 'triangle-list' && !(G.lineCut === 'skip' && cutout(r))))
            await variant(s, r, k, rev, true).done;
      }
    };
    setTimeout(() => {
      for (let i = 0; i < 4; i++) next().catch(log);
    }, 300);
  }
  function watchErrors(a) {
    const list = [...devs.keys()];
    if (!list.includes(ctx.device)) list.push(ctx.device);
    let n = 0;
    const h = (e) => {
      if (active === a && ++n >= 3) trouble(new Error(String((e.error && e.error.message) || 'device error')));
    };
    for (const d of list)
      try {
        d.addEventListener('uncapturederror', h);
      } catch {}
    a.unwatch = () => {
      for (const d of list)
        try {
          d.removeEventListener('uncapturederror', h);
        } catch {}
    };
  }
  function captured(m, r) {
    try {
      const c = m.capture;
      return typeof c === 'function'
        ? !!c(r.fs, r, ctx)
        : !!(r.fs && new RegExp(c.at.source, c.at.flags.replace('g', '')).test(r.fs));
    } catch {
      return true;
    }
  }
  let pending = null,
    dead = false;
  async function leave() {
    const a = active || pending;
    active = null;
    pending = null;
    if (a && a.unwatch) a.unwatch();
    if (!hooked || !watching) off();
    if (!a) return;
    const m = a.mode;
    try {
      if (a.entered && m.leave) await m.leave(ctx);
    } catch (e) {
      log(e);
    }
    try {
      if (a.gEntered && G.leave) await G.leave(ctx);
    } catch (e) {
      log(e);
    }
    if (a.swap || a.entered || a.gEntered || a.touched || m.reset) await reset(m);
    clearTimeout(idleT);
    idleT = setTimeout(() => {
      if (!active && !pending) release();
    }, 20000);
  }
  let idleT = 0;
  function release() {
    for (const s of devs.values()) {
      dropTargets(s);
      for (const m of s.edges.values())
        for (const x of Object.values(m))
          if (x) for (const b of [x.out, x.src, x.par]) if (b) s.N.GPUBuffer.destroy.call(b);
      s.edges.clear();
      if (s.kit) {
        s.kit.bytes = 0;
        for (const A of s.kit.pool.values())
          for (const b of A.all || [A.src, A.out, A.tab]) s.N.GPUBuffer.destroy.call(b);
        s.kit.pool.clear();
        for (const x of s.kit.srcs.values()) s.N.GPUBuffer.destroy.call(x.b);
        s.kit.srcs.clear();
      }
    }
  }
  const watching = !!adapter.watch;

  const be = {
    ctx,
    errors,
    log,
    frame,
    enter,
    leave,
    modes: () => modes,
    dirty: false,
    fail: log,
    observe,
    get plan() {
      return plan;
    },
    async settled() {
      if (active && active.swap) await Promise.all([...active.swap.jobs]);
      for (const s of devs.values()) await Promise.all([...s.variants.values()].map((v) => v.full));
    },
    dispose() {
      dead = true;
      clearTimeout(idleT);
      const a = active || pending;
      if (a) {
        try {
          if (a.entered && a.mode.leave) a.mode.leave(ctx);
        } catch {}
        try {
          if (a.gEntered && G.leave) G.leave(ctx);
        } catch {}
      }
      active = null;
      pending = null;
      off();
      keep.onRealm = null;
      release();
      for (const s of devs.values())
        for (const x of s.owned)
          try {
            x.destroy();
          } catch {}
      devs.clear();
    },
  };

  if (host.attach) host.attach({ frame, active: false, dispose: be.dispose });
  if (adapter.init)
    try {
      await adapter.init(ctx);
    } catch (e) {
      log(e);
    }
  try {
    plan = await observe();
  } catch (e) {
    log(e);
  }
  if (!watching) off();

  const own = new Set();
  for (const m of adapter.modes || []) {
    let ok = false;
    try {
      ok = m.available ? await m.available(ctx) : true;
    } catch (e) {
      log(e);
      ok = false;
    }
    if (ok) {
      const c = { ...m };
      modes.push(c);
      byId.set(c.id, c);
      own.add(c.id);
    }
  }
  if (plan) {
    let usable = false,
      lines = false;
    for (const st of last.passes)
      if (plan.keys.has(st.depthKey) || st.forced)
        for (const r of st.byPipe.keys())
          if (solid(r) && r.desc.layout && r.desc.layout !== 'auto') {
            usable = true;
            if (r.topo === 'triangle-list') lines = true;
          }
    if (usable)
      for (const id of GENERIC) {
        if (own.has(id) || (G.off || []).includes(id) || (id === 'wireframe' && !lines)) continue;
        const c = {
          id,
          generic: true,
          ...(G.about && G.about[id] ? { about: G.about[id] } : {}),
          ...(G.when ? { when: G.when } : {}),
          ...(G.needsFree ? { needsFree: true } : {}),
          ...(G.wait ? { wait: G.wait } : {}),
        };
        modes.push(c);
        byId.set(id, c);
      }
  } else if (G.needsFree) {
    for (const id of GENERIC)
      if (!own.has(id) && !(G.off || []).includes(id)) {
        const c = { id, generic: true, needsFree: true, ...(G.wait ? { wait: G.wait } : {}) };
        modes.push(c);
        byId.set(id, c);
      }
  }
  return be;
}
