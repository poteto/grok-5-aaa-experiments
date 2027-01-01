import { storedSeen, runReader, eachRun, hostSets, hostMasks } from '../modules/fast/seen.js';
import { seenLists, maskWriter } from './seen-lists.js';

export const SEEN = {
  on: true,
  span: 5,
  rate: 8,
  least: 8,
  height: 1620,
  grow: 2,
  margin: 1.05,
  wide: 1.15,
  near: 0.1,
  turn: 1.0,
  zoom: 0.5,
  step: 0.12,
  far: 16,
  every: 4,
  pull: 1.06,
  free: 2,
  from: 0,
  to: 1e9,
  plain: 2,
};

const IDS = `
struct U { view: mat4x4f, k: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> pos: array<f32>;
@group(0) @binding(2) var<storage, read> idx: array<u32>;
struct V { @builtin(position) p: vec4f, @location(0) @interpolate(flat) id: u32 };
@vertex fn vs(@builtin(vertex_index) k: u32) -> V { let v = idx[k] * 3u; let p = u.view * vec4f(pos[v], pos[v + 1u], pos[v + 2u], 1.0); return V(vec4f(p.xy, min(p.z * u.k.x, p.w), p.w), k / 3u + 1u); }
@fragment fn fs(i: V) -> @location(0) u32 { return i.id; }`;

const IDS2 = `
struct U { view: mat4x4f, k: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> pos: array<f32>;
@group(0) @binding(2) var<storage, read> idx: array<u32>;
struct V { @builtin(position) p: vec4f, @location(0) @interpolate(flat) id: u32 };
@vertex fn vs(@builtin(vertex_index) k: u32, @builtin(instance_index) off: u32) -> V { let v = idx[k] * 8u; let p = u.view * vec4f(pos[v], pos[v + 1u], pos[v + 2u], 1.0); return V(vec4f(p.xy, min(p.z * u.k.x, p.w), p.w), k / 3u + off + 1u); }
@fragment fn fs(i: V) -> @location(0) u32 { return i.id; }`;
const MARK = `
@group(0) @binding(0) var vis: texture_2d<u32>;
@group(0) @binding(1) var<storage, read_write> bits: array<atomic<u32>>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let s = textureDimensions(vis); if (g.x >= s.x || g.y >= s.y) { return; }
  let v = textureLoad(vis, vec2i(g.xy), 0).x; if (v == 0u) { return; }
  let i = v - 1u; let w = i >> 5u; let b = 1u << (i & 31u);
  if ((atomicLoad(&bits[w]) & b) == 0u) { atomicOr(&bits[w], b); }
}`;

const UNPACK = `
@group(0) @binding(0) var a: texture_2d<f32>;
@group(0) @binding(1) var b: texture_2d<f32>;
@group(0) @binding(2) var<uniform> u: array<mat4x4f, 2>;
@group(0) @binding(3) var<storage, read_write> pos: array<f32>;
@group(0) @binding(4) var<storage, read_write> moved: atomic<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let k = g.x + g.y * 65536u * 4u; if (k * 3u + 2u >= arrayLength(&pos)) { return; }
  let w = textureDimensions(a).x; let c = vec2i(i32(k % w), i32(k / w));
  let p = u[0] * textureLoad(a, c, 0); let q = u[1] * textureLoad(b, c, 0);
  let P = p.xyz / p.w; let Q = q.xyz / q.w;
  if (distance(P, Q) > 0.01) { atomicAdd(&moved, 1u); }
  pos[k * 3u] = P.x; pos[k * 3u + 1u] = P.y; pos[k * 3u + 2u] = P.z;
}`;

const halton = (i, b) => {
  let f = 1,
    r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const UP = [0, 1, 0];

function extra(a, b) {
  const A = new Map(),
    B = new Set(),
    add = [];
  for (let i = 0; i < a.length; i += 2) A.set(a[i], a[i + 1]);
  for (let i = 0; i < b.length; i += 2) {
    B.add(b[i]);
    if (A.get(b[i]) !== b[i + 1]) add.push(b[i], b[i + 1]);
  }
  for (const k of A.keys()) if (!B.has(k)) return { whole: true, add: b };
  return { whole: false, add };
}

function viewProj(cam, aspect, margin = 1, jx = 0, jy = 0) {
  const e = cam.position,
    z = nrm(sub(e, cam.target)),
    x = nrm(crs(cam.up || [0, 1, 0], z)),
    y = crs(z, x);
  const f = 1 / Math.tan((cam.fovY * Math.PI) / 360) / margin,
    fx = f / aspect;
  const tx = -dot(x, e),
    ty = -dot(y, e),
    tz = -dot(z, e),
    m = new Float32Array(16);
  for (let i = 0; i < 3; i++) {
    m[i * 4] = fx * x[i] + jx * z[i];
    m[i * 4 + 1] = f * y[i] + jy * z[i];
    m[i * 4 + 3] = -z[i];
  }
  m[12] = fx * tx + jx * tz;
  m[13] = f * ty + jy * tz;
  m[14] = 0.05;
  m[15] = -tz;
  return m;
}

const VRE = /@vertex\s+fn\s+(\w+)\s*\(\s*(\w+)\s*:\s*(\w+)\s*\)\s*->\s*(\w+)/;
const strip = (s) => s.replace(/\/\/[^\n]*/g, '');
const structOf = (src, n) => new RegExp(`struct\\s+${n}\\s*\\{([^}]*)\\}`).exec(src)?.[1];

export function motion(wgsl) {
  const src = strip(wgsl),
    v = VRE.exec(src);
  if (!v) return null;
  const pos = /@builtin\(position\)\s*(\w+)\s*:/.exec(structOf(src, v[4]) || '')?.[1];
  if (!pos) return null;
  const w = [...src.matchAll(new RegExp(`\\.${pos}(?:\\.\\w+)?\\s*[-+*/]?=\\s*([^;]*);`, 'g'))];
  return w.length === 1 && /^frame\.viewProj\s*\*\s*vec4f\(\s*\w+\.pos\s*,\s*1(\.0)?\s*\)$/.test(w[0][1].trim())
    ? 'fixed'
    : 'moved';
}

function captureWGSL(wgsl, W, H) {
  const src = strip(wgsl),
    v = VRE.exec(src),
    IN = structOf(src, v[3]);
  const pos = /@builtin\(position\)\s*(\w+)\s*:/.exec(structOf(src, v[4]))[1];
  const own = IN && /@builtin\(vertex_index\)\s*(\w+)\s*:/.exec(IN)?.[1];
  return (
    src.replace(VRE, `fn seenVs0(${v[2]}: ${v[3]}) -> ${v[4]}`) +
    `
struct SeenV { @builtin(position) at: vec4f, @location(0) @interpolate(flat) c: vec4f };
@vertex fn seenVs(v: ${v[3]}${own ? '' : ', @builtin(vertex_index) sk: u32'}) -> SeenV {
  let o = seenVs0(v); let k = ${own ? 'v.' + own : 'sk'};
  let x = (f32(k % ${W}u) + 0.5) / ${W}.0 * 2.0 - 1.0; let y = 1.0 - (f32(k / ${W}u) + 0.5) / ${H}.0 * 2.0;
  return SeenV(vec4f(x, y, 0.5, 1.0), o.${pos});
}
@fragment fn seenFs(i: SeenV) -> @location(0) vec4f { return i.c; }`
  );
}

export function createSeen(engine, { P, I, Lb, draw, descOf, groupOf }, opt = {}) {
  const o = { ...SEEN, ...opt },
    d = engine.device,
    BU = GPUBufferUsage,
    TU = GPUTextureUsage;
  const api = {
    o,
    sets: [],
    stats: { ms: 0, mb: 0, kept: 0, all: 0, sets: 0, samples: 0, mode: '' },
    cur: null,
    why: 'not built',
    off: 0,
    pipe: null,
  };
  let tl = null,
    path = null,
    aspect = 0,
    stale = false,
    watched = null,
    bufs = [];
  let lists = null;
  const src = engine.seenSource,
    shared = () => (lists ||= seenLists(d, src, I.length));
  const record = (t, cam, vp, free = false) => {
    const r = { pipe: null, groups: [], vbs: [], list: [], mixed: false };
    const H = {
      setPipeline(p) {
        if (r.pipe && r.pipe !== p) r.mixed = true;
        r.pipe = p;
      },
      setBindGroup(i, g) {
        if (i >= 2) r.groups[i] = g;
      },
      setVertexBuffer(i, b) {
        r.vbs[i] = b;
      },
      setIndexBuffer(b) {
        r.ib = b;
      },
      drawIndexed(count, inst = 1, first = 0, base = 0) {
        if (inst !== 1 || base) r.mixed = true;
        else if (count) r.list.push(first, count);
      },
    };
    const vp0 = engine.viewProj,
      t0 = engine.time,
      f0 = engine.cameraIsOverride,
      c0 = engine.camera,
      s0 = engine.shotIndex;
    if (api.shotIndex) engine.shotIndex = api.shotIndex;
    engine.viewProj = vp;
    engine.time = t;
    engine.cameraIsOverride = free;
    engine.camera = cam;
    try {
      draw(new Proxy(H, { get: (h, k) => h[k] || (() => {}) }), {
        time: t,
        dt: 1 / 60,
        camera: cam,
        engine,
        frameIndex: 0,
      });
    } finally {
      engine.viewProj = vp0;
      engine.time = t0;
      engine.cameraIsOverride = f0;
      engine.camera = c0;
      if (api.shotIndex) engine.shotIndex = s0;
    }
    return r;
  };
  async function capture(desc, r, nv, keep) {
    const W = 4096,
      H = Math.ceil(nv / W);
    const mod = d.createShaderModule({
      code: engine.sharedWGSL() + '\n' + captureWGSL(desc.wgsl, W, H),
      label: 'seen.capture',
    });
    const layout = d.createPipelineLayout({
      bindGroupLayouts: [engine.frameBGL, engine.lightBGL, ...(desc.bindGroupLayouts || [])],
    });
    const pipe = await d.createRenderPipelineAsync({
      label: 'seen.capture',
      layout,
      vertex: { module: mod, entryPoint: 'seenVs', buffers: desc.buffers, constants: desc.constants },
      fragment: { module: mod, entryPoint: 'seenFs', targets: [{ format: 'rgba32float' }], constants: desc.constants },
      primitive: { topology: 'point-list' },
    });
    const un = await d.createComputePipelineAsync({
      label: 'seen.unpack',
      layout: 'auto',
      compute: { module: d.createShaderModule({ code: UNPACK }), entryPoint: 'main' },
    });
    const U = new Float32Array(32),
      views = [],
      cam0 = engine.camera,
      t0 = engine.time;
    for (let k = 0; k < 2; k++) {
      const tex = keep(
        d.createTexture({ size: [W, H], format: 'rgba32float', usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING }),
      ).createView();
      views.push(tex);
      engine.time = path.duration * (k ? 0.7 : 0.45);
      engine.camera = path.camera(engine.time);
      engine.packFrame(1 / 60);
      const c = engine.camera.position,
        sc = 1 / 64;
      d.queue.writeBuffer(
        engine.frameUB,
        128,
        new Float32Array([sc, 0, 0, 0, 0, sc, 0, 0, 0, 0, sc, 0, -c[0] * sc, -c[1] * sc, -c[2] * sc, 1]),
      );
      U.set([64, 0, 0, 0, 0, 64, 0, 0, 0, 0, 64, 0, c[0], c[1], c[2], 1], k * 16);
      const enc = d.createCommandEncoder(),
        p = enc.beginRenderPass({
          colorAttachments: [{ view: tex, loadOp: 'clear', clearValue: [0, 0, 0, 1], storeOp: 'store' }],
        });
      p.setPipeline(pipe);
      p.setBindGroup(0, engine.frameBG);
      p.setBindGroup(1, engine.lightBG);
      r.groups.forEach((g, i) => g && p.setBindGroup(i, g));
      r.vbs.forEach((b, i) => b && p.setVertexBuffer(i, b));
      p.draw(nv);
      p.end();
      d.queue.submit([enc.finish()]);
    }
    engine.camera = cam0;
    engine.time = t0;
    engine.packFrame(1 / 60);
    const ub = keep(d.createBuffer({ size: 128, usage: BU.UNIFORM | BU.COPY_DST }));
    d.queue.writeBuffer(ub, 0, U);
    const pb = keep(d.createBuffer({ size: nv * 12, usage: BU.STORAGE })),
      mb = keep(d.createBuffer({ size: 16, usage: BU.STORAGE | BU.COPY_SRC })),
      rb = keep(d.createBuffer({ size: 16, usage: BU.MAP_READ | BU.COPY_DST }));
    const g = d.createBindGroup({
      layout: un.getBindGroupLayout(0),
      entries: [views[0], views[1], { buffer: ub }, { buffer: pb }, { buffer: mb }].map((resource, binding) => ({
        binding,
        resource,
      })),
    });
    const enc = d.createCommandEncoder(),
      c = enc.beginComputePass();
    c.setPipeline(un);
    c.setBindGroup(0, g);
    c.dispatchWorkgroups(4096, Math.ceil(nv / 262144));
    c.end();
    enc.copyBufferToBuffer(mb, 0, rb, 0, 16);
    d.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const moved = new Uint32Array(rb.getMappedRange())[0];
    rb.unmap();
    if (moved > nv * 0.001) throw new Error('vertices move with time or view');
    return pb;
  }
  const trackOf = (w, path) => {
    const m = Math.max(2, Math.ceil((w.t1 - w.t0) * 30));
    w.track = [];
    for (let k = 0; k <= m; k++) {
      const t = Math.min(w.s1 - 1e-4, w.t0 + ((w.t1 - w.t0) * k) / m),
        c = path.camera(t);
      w.track.push({ t, p: c.position, f: nrm(sub(c.target, c.position)), u: c.up ? nrm(c.up) : UP, fov: c.fovY });
    }
  };
  let ready = null;
  const prepare = (film) =>
    (ready ||= (async () => {
      try {
        if (!o.on || !I.length || Object.keys(opt).length) return null;
        const duration = film?.duration || engine.timeline?.duration,
          cam0 = film?.camera || engine.timeline?.camera;
        if (typeof cam0 !== 'function' || !(duration > 0)) return null;
        const path = pathFrom(cam0, duration),
          wins = winsOf(film?.shots?.length ? film.shots : engine.timeline?.shots, duration, o);
        if (!wins.length) return null;
        const asp = engine.width / engine.height;
        for (const w of wins) trackOf(w, path);
        const S = await storedSeen({ I, P, Lb, wins, o, aspect: asp, engine });
        if (!S || S.ranges.length !== wins.length) return null;
        const make = await shared();
        let sets = null;
        if (make)
          try {
            sets = hostMasks(S, I, Lb, maskWriter(), make);
          } catch {
            sets = null;
          }
        sets ||= hostSets(S, I, Lb, (A) => {
          const buf = d.createBuffer({
            label: 'seen.i',
            size: Math.max(16, A.length * 4),
            usage: BU.INDEX,
            mappedAtCreation: true,
          });
          new Uint32Array(buf.getMappedRange()).set(A);
          buf.unmap();
          return buf;
        });
        return { S, sets, wins, asp, tl: film.tl };
      } catch {
        return null;
      }
    })());
  api.prepare = prepare;
  const drop = () => {
    ready?.then((g) => {
      if (g) for (const s of g.sets) s.buf.destroy();
    });
    ready = null;
  };
  api.build = async (film) => {
    tl = film?.tl || engine.timeline;
    if (!o.on || !I.length) {
      drop();
      return;
    }
    const t0 = performance.now(),
      own = [],
      keep = (r) => (own.push(r), r);
    const up = (a) => {
      const b = keep(d.createBuffer({ size: a.byteLength, usage: BU.STORAGE, mappedAtCreation: true }));
      new Uint8Array(b.getMappedRange()).set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
      b.unmap();
      return b;
    };
    let X = engine.lodSeen || null;
    try {
      const duration = film?.duration || tl?.duration,
        cam0 = film?.camera || tl?.camera;
      if (typeof cam0 !== 'function' || !(duration > 0)) throw new Error('no camera path');
      path = pathFrom(cam0, duration);
      aspect = engine.width / engine.height;
      const wins = winsOf(film?.shots?.length ? film.shots : tl?.shots, duration, o);
      const got = await prepare(film);
      ready = null;
      if (got) {
        const { S } = got;
        let xs = null,
          r1 = null;
        try {
          const t1 = (wins[0].t0 + wins[0].t1) / 2,
            c1 = path.camera(t1);
          r1 = record(t1, c1, viewProj(c1, aspect, o.margin));
          const d1 = r1.pipe && !r1.mixed && descOf(r1.pipe);
          if (
            d1 &&
            motion(d1.wgsl) === 'fixed' &&
            (d1.cullMode || 'back') === S.cull &&
            got.asp === aspect &&
            (!got.sets[0]?.buf.fill || r1.ib === src) &&
            (!got.tl || got.tl === tl) &&
            got.wins.length === wins.length &&
            X &&
            X.key &&
            S.dense &&
            X.key() === S.xkey
          ) {
            const RX = runReader(S.xoff, S.xon),
              runs = (n, fn) => eachRun(RX, n, fn);
            xs = got.wins.map((w, wi) => X.replay(S.dense[wi], runs));
            if (!RX.done()) throw new Error('seen: long');
          }
        } catch {
          xs = null;
          X?.undo?.();
        }
        if (xs) {
          got.wins.forEach((w, wi) => {
            const { buf, map, n, all } = got.sets[wi];
            api.sets.push({ t0: w.t0, t1: w.t1, track: w.track, buf, map, x: xs[wi] });
            api.stats.all += all;
            api.stats.mb += (n * 4) / 1e6;
            api.stats.kept += n / 3;
          });
          api.stats.mode = 'fixed';
          api.stats.samples = S.samples;
          api.stats.stored = true;
          api.stats.sets = api.sets.length;
          api.stats.mb = +(api.sets[0]?.buf.bytes ? api.sets[0].buf.bytes / 1e6 : api.stats.mb).toFixed(1);
          api.pipe = r1.pipe;
          bufs = r1.vbs.slice();
          X.done(api);
          return;
        }
        for (const g of got.sets) g.buf.destroy();
      }
      let first = null;
      const mid = new Map();
      const isNear = (f, cnt, cam) => {
        let m = mid.get(f);
        if (!m) {
          m = [0, 0, 0];
          const st = Math.max(3, Math.floor(cnt / 24) * 3);
          let c = 0;
          for (let i = f; i < f + cnt; i += st) {
            const v = I[i] * 3;
            m[0] += P[v];
            m[1] += P[v + 1];
            m[2] += P[v + 2];
            c++;
          }
          m = m.map((v) => v / c);
          mid.set(f, m);
        }
        const p = cam.position;
        return Math.hypot(m[0] - p[0], m[1] - p[1], m[2] - p[2]) < o.far;
      };
      const take = (t, cam, free) => {
        const r = record(t, cam, viewProj(cam, aspect, o.margin), free);
        if (r.mixed) throw new Error('mixed draws');
        if (r.pipe) {
          if (!first) first = r;
          else if (first.pipe !== r.pipe) throw new Error('pipeline changes');
        }
        return r.list;
      };
      const plan = wins.map((w) => {
        let len = 0,
          prev = null;
        for (let k = 0; k <= 20; k++) {
          const p = path.camera(Math.min(w.s1 - 1e-3, w.t0 + ((w.t1 - w.t0) * k) / 20)).position;
          if (prev) len += Math.min(1, Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]));
          prev = p;
        }
        const n = Math.max(
            o.least,
            Math.min(
              Math.round((w.t1 - w.t0) * o.rate),
              Math.max(Math.round((w.t1 - w.t0) * 3), Math.ceil(len / o.step)),
            ),
          ),
          pad = 0.1,
          S = [];
        const at = (x) => Math.min(w.s1 - 1e-3, Math.max(w.s0, w.t0 - pad + ((w.t1 - w.t0 + 2 * pad) * x) / (n - 1)));
        const main = [];
        for (let k = 0; k < n; k++) {
          const t = at(k),
            cam = path.camera(t);
          const list = take(t, cam, false),
            smp = { cam, list, add: null, ext: [], has: new Set() };
          if (X)
            try {
              smp.x = X.select(t, cam, viewProj(cam, aspect, o.wide));
              smp.xh = new Set();
              for (let i = 0; i < smp.x.list.length; i += 2) smp.xh.add(smp.x.list[i]);
              smp.xe = [];
            } catch (err) {
              console.warn('seen: dense meshes left out,', err?.message || err);
              X.fail?.();
              X = null;
            }
          for (let i = 0; i < list.length; i += 2) smp.has.add(list[i]);
          S.push(smp);
          main.push(smp);
          if (o.free && (k % (o.every * o.free) === 0 || k === n - 1)) {
            const x = extra(list, take(t, cam, true));
            if (x.whole) S.push({ cam, list: x.add, add: null, ext: [] });
            else if (x.add.length) smp.add = x.add;
          }
        }
        const full = (k) => k % o.every === 0 || k === n - 1;
        main.forEach((smp, k) => {
          const got = new Set(smp.has),
            whole = full(k);
          const reach = whole ? o.every : 1,
            L2 = [];
          for (let j = 1; j <= reach; j++) L2.push(main[k - j]?.list || [], main[k + j]?.list || []);
          if (X && smp.x) {
            const gx = new Set(smp.xh);
            for (const nb of [main[k - 1], main[k + 1]])
              if (nb?.x)
                for (let i = 0; i < nb.x.list.length; i += 2)
                  if (!gx.has(nb.x.list[i])) {
                    gx.add(nb.x.list[i]);
                    smp.xe.push(nb.x.list[i], nb.x.list[i + 1]);
                  }
            smp.k = k;
          }
          for (const L of L2)
            for (let i = 0; i < L.length; i += 2)
              if (!got.has(L[i]) && (whole || isNear(L[i], L[i + 1], smp.cam))) {
                got.add(L[i]);
                smp.ext.push(L[i], L[i + 1]);
              }
          if (!whole) {
            const keepN = [];
            for (let i = 0; i < smp.list.length; i += 2)
              if (isNear(smp.list[i], smp.list[i + 1], smp.cam)) keepN.push(smp.list[i], smp.list[i + 1]);
            smp.draw = keepN;
          }
        });
        trackOf(w, path);
        return S;
      });
      const desc = first && descOf(first.pipe),
        mode = desc && motion(desc.wgsl);
      if (!mode) throw new Error('vertex stage not recognised');
      api.stats.mode = mode;
      const pb = mode === 'fixed' ? up(P) : await capture(desc, first, P.length / 3, keep);
      const H = Math.round(Math.min(2160, Math.max(o.height, engine.height * 1.25))),
        W = Math.min(4096, Math.round(H * aspect));
      api.stats.samples = plan.reduce((s, S) => s + S.length, 0);
      const mod = d.createShaderModule({ code: IDS, label: 'seen.ids' });
      const [pipe, mark] = await Promise.all([
        d.createRenderPipelineAsync({
          label: 'seen.ids',
          layout: 'auto',
          vertex: { module: mod, entryPoint: 'vs' },
          fragment: { module: mod, entryPoint: 'fs', targets: [{ format: 'r32uint' }] },
          primitive: { cullMode: desc.cullMode || 'back' },
          depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
        }),
        d.createComputePipelineAsync({
          label: 'seen.mark',
          layout: 'auto',
          compute: { module: d.createShaderModule({ code: MARK, label: 'seen.mark' }), entryPoint: 'main' },
        }),
      ]);
      const vis = keep(
        d.createTexture({ size: [W, H], format: 'r32uint', usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING }),
      ).createView();
      const zb = keep(
        d.createTexture({ size: [W, H], format: 'depth32float', usage: TU.RENDER_ATTACHMENT }),
      ).createView();
      const pass = {
        colorAttachments: [{ view: vis, loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store' }],
        depthStencilAttachment: { view: zb, depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'discard' },
      };
      const held = {
        colorAttachments: pass.colorAttachments,
        depthStencilAttachment: { ...pass.depthStencilAttachment, depthStoreOp: 'store' },
      };
      const over = {
        colorAttachments: pass.colorAttachments,
        depthStencilAttachment: { view: zb, depthLoadOp: 'load', depthStoreOp: 'store' },
      };
      const ib = up(I),
        nb = Math.ceil(I.length / 3 / 32) * 4;
      const x0 = nb * 8;
      let pipe2 = null,
        nb2 = 0;
      if (X)
        try {
          const mod2 = d.createShaderModule({ code: IDS2, label: 'seen.ids2' });
          pipe2 = await d.createRenderPipelineAsync({
            label: 'seen.ids2',
            layout: 'auto',
            vertex: { module: mod2, entryPoint: 'vs' },
            fragment: { module: mod2, entryPoint: 'fs', targets: [{ format: 'r32uint' }] },
            primitive: { cullMode: desc.cullMode || 'back' },
            depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
          });
          nb2 = Math.ceil(X.tris / 32) * 4;
        } catch (err) {
          console.warn('seen: dense meshes left out,', err?.message || err);
          X.fail?.();
          X = null;
        }
      const without = (L, hide) => {
        if (!hide.size) return L;
        const r = [];
        for (let i = 0; i < L.length; i += 2) if (!hide.has(L[i])) r.push(L[i], L[i + 1]);
        return r;
      };
      const total = Math.max(1, 2 * plan.reduce((s, S) => s + S.length, 0));
      const ub = keep(d.createBuffer({ size: 256 * total, usage: BU.UNIFORM | BU.COPY_DST })),
        U = new Float32Array(64 * total);
      let q = 0;
      const reads = plan.map((S, wi) => {
        const bits = keep(d.createBuffer({ size: nb + nb2, usage: BU.STORAGE | BU.COPY_SRC })),
          rb = keep(d.createBuffer({ size: nb + nb2, usage: BU.MAP_READ | BU.COPY_DST }));
        const mg = d.createBindGroup({
          layout: mark.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: vis },
            { binding: 1, resource: { buffer: bits } },
          ],
        });
        const enc = d.createCommandEncoder(),
          ranges = new Map();
        const xr = new Map();
        const shoot = (desc, g, list, xl, g2) => {
          const p = enc.beginRenderPass(desc);
          p.setPipeline(pipe);
          p.setBindGroup(0, g);
          for (let i = 0; i < list.length; i += 2) {
            p.draw(list[i + 1], 1, list[i]);
            ranges.set(list[i], list[i + 1]);
          }
          if (xl && xl.length) {
            p.setPipeline(pipe2);
            let cur = -1;
            for (let i = 0; i < xl.length; i += 2) {
              const f = xl[i],
                q = X.pageOf(f),
                pg = X.pages[q];
              if (q !== cur) {
                p.setBindGroup(0, g2()[q]);
                cur = q;
              }
              p.draw(xl[i + 1], 1, f - pg.at * 3, x0 + pg.at);
              xr.set(f, xl[i + 1]);
            }
          }
          p.end();
          const c = enc.beginComputePass();
          c.setPipeline(mark);
          c.setBindGroup(0, mg);
          c.dispatchWorkgroups(Math.ceil(W / 8), Math.ceil(H / 8));
          c.end();
        };
        let jn = wi * 7;
        for (const { cam, list: all, draw, add, ext, x, xe, k } of S) {
          const list = draw || all;
          const j = (jn++ % 32) + 1,
            M4 = viewProj(
              cam,
              aspect,
              draw ? o.wide : o.margin,
              ((halton(j, 2) - 0.5) * 2) / W,
              ((halton(j, 3) - 0.5) * 2) / H,
            );
          let slot = 0;
          const bind = (pull) => {
            U.set(M4, q * 64);
            U[q * 64 + 16] = pull;
            slot = q;
            return d.createBindGroup({
              layout: pipe.getBindGroupLayout(0),
              entries: [
                { binding: 0, resource: { buffer: ub, offset: q++ * 256, size: 80 } },
                { binding: 1, resource: { buffer: pb } },
                { binding: 2, resource: { buffer: ib } },
              ],
            });
          };
          const g = bind(1);
          if (X && x) {
            const two = (s) => {
              let G = null;
              return () =>
                (G ||= X.pages.map((pg) =>
                  d.createBindGroup({
                    layout: pipe2.getBindGroupLayout(0),
                    entries: [
                      { binding: 0, resource: { buffer: ub, offset: s * 256, size: 80 } },
                      { binding: 1, resource: { buffer: pg.vb } },
                      { binding: 2, resource: { buffer: pg.ib } },
                    ],
                  }),
                ));
            };
            const g2 = two(slot);
            shoot(add || ext.length || xe.length ? held : pass, g, without(list, x.hide), x.list, g2);
            if (add) shoot(over, g, without(add, x.hide));
            if (ext.length || xe.length) {
              const ge = bind(o.pull);
              shoot(over, ge, without(ext, x.hide), xe, two(slot));
            }
            if (x.hide.size && (!draw || k % o.plain === 0)) shoot(pass, g, list);
          } else {
            shoot(add || ext.length ? held : pass, g, list);
            if (add) shoot(over, g, add);
            if (ext.length) shoot(over, bind(o.pull), ext);
          }
        }
        enc.copyBufferToBuffer(bits, 0, rb, 0, nb + nb2);
        return { enc, rb, ranges, xr, w: wins[wi] };
      });
      d.queue.writeBuffer(ub, 0, U);
      d.queue.submit(reads.map((r) => r.enc.finish()));
      await Promise.all(reads.map((r) => r.rb.mapAsync(GPUMapMode.READ)));
      const g = o.grow;
      let out = new Uint32Array(1 << 20),
        ids = new Uint32Array(1 << 16);
      const make = first.ib === src ? await shared() : null,
        masks = make && maskWriter(),
        spans = [];
      for (const { rb, ranges, xr, w } of reads) {
        const u = new Uint32Array(rb.getMappedRange()),
          map = new Map();
        let n = 0;
        for (const [f, count] of ranges) {
          const a = f / 3,
            cnt = count / 3;
          let m = 0,
            next = 0;
          if (ids.length < cnt) ids = new Uint32Array(cnt);
          if (out.length < n + count) {
            const b = new Uint32Array(Math.max(out.length * 2, n + count));
            b.set(out.subarray(0, n));
            out = b;
          }
          for (let i = 0; i < cnt; i++) {
            const t = a + i,
              word = u[t >>> 5];
            if (word === 0) {
              i += 31 - (t & 31);
              continue;
            }
            if (!((word >>> (t & 31)) & 1)) continue;
            const hi = Math.min(cnt, i + g + 1);
            for (let j = Math.max(next, i - g); j < hi; j++) ids[m++] = (a + j) * 3;
            if (hi > next) next = hi;
          }
          const at = n;
          let nl;
          if (masks) {
            masks.seek(n / 3);
            for (let k = 0; k < m; k++) {
              const t = ids[k];
              if (Lb[I[t]]) {
                masks.add(t / 3);
                n += 3;
              }
            }
            nl = n - at;
            masks.seek(n / 3);
            for (let k = 0; k < m; k++) {
              const t = ids[k];
              if (!Lb[I[t]]) {
                masks.add(t / 3);
                n += 3;
              }
            }
          } else {
            for (let k = 0; k < m; k++) {
              const t = ids[k];
              if (Lb[I[t]]) {
                out[n++] = I[t];
                out[n++] = I[t + 1];
                out[n++] = I[t + 2];
              }
            }
            nl = n - at;
            for (let k = 0; k < m; k++) {
              const t = ids[k];
              if (!Lb[I[t]]) {
                out[n++] = I[t];
                out[n++] = I[t + 1];
                out[n++] = I[t + 2];
              }
            }
          }
          map.set(f, [at, nl, n - at - nl, count]);
          api.stats.all += cnt;
        }
        let xs = null;
        if (X)
          try {
            xs = X.keep(u.subarray(nb / 4), xr, w);
          } catch (err) {
            console.warn('seen: dense meshes left out,', err?.message || err);
            X.fail?.();
            X = null;
          }
        rb.unmap();
        let buf = null;
        if (masks) spans.push({ ...masks.end(), n });
        else {
          buf = d.createBuffer({ label: 'seen.i', size: Math.max(16, n * 4), usage: BU.INDEX, mappedAtCreation: true });
          new Uint32Array(buf.getMappedRange()).set(out.subarray(0, n));
          buf.unmap();
        }
        api.sets.push({ t0: w.t0, t1: w.t1, track: w.track, buf, map, x: xs });
        api.stats.mb += (n * 4) / 1e6;
        api.stats.kept += n / 3;
      }
      if (masks) make(masks.words(), spans).forEach((h, k) => (api.sets[k].buf = h));
      api.stats.sets = api.sets.length;
      api.stats.mb = +(api.sets[0]?.buf.bytes ? api.sets[0].buf.bytes / 1e6 : api.stats.mb).toFixed(1);
      api.pipe = first.pipe;
      bufs = first.vbs.slice();
      if (X)
        try {
          X.done(api);
        } catch (err) {
          console.warn('seen: dense meshes left out,', err?.message || err);
          X.fail?.();
        }
      if (mode === 'moved') {
        watched = new Set(first.vbs.filter(Boolean));
        for (const bg of first.groups)
          for (const e of (bg && groupOf(bg)?.entries) || []) if (e.resource?.buffer) watched.add(e.resource.buffer);
        const wb = d.queue.writeBuffer;
        d.queue.writeBuffer = function (b, ...a) {
          if (watched?.has(b)) stale = true;
          return wb.call(this, b, ...a);
        };
      }
    } catch (err) {
      console.warn('seen: off,', err?.message || err);
      api.stats.mode = 'off: ' + (err?.message || err);
      api.dispose();
      api.why = api.stats.mode;
    } finally {
      if (engine.lodSeen) {
        engine.lodSeen.release?.();
        engine.lodSeen = null;
      }
      for (const r of own) r.destroy();
      P = I = Lb = null;
      lists = null;
      api.stats.ms = Math.round(performance.now() - t0);
    }
  };
  const fit = (s, c, f, u, t) => {
    const T = s.track,
      n = T.length - 1,
      lim = Math.cos((o.turn * Math.PI) / 180),
      p = c.position;
    const k0 = Math.min(n - 1, Math.max(0, Math.floor(((t - s.t0) / (s.t1 - s.t0)) * n)));
    let best = -1;
    for (let k = Math.max(0, k0 - 3); k <= Math.min(n - 1, k0 + 3); k++) {
      const A = T[k],
        B = T[k + 1];
      const ex = B.p[0] - A.p[0],
        ey = B.p[1] - A.p[1],
        ez = B.p[2] - A.p[2],
        L = ex * ex + ey * ey + ez * ez;
      let w =
        L > 1e-12
          ? Math.min(1, Math.max(0, ((p[0] - A.p[0]) * ex + (p[1] - A.p[1]) * ey + (p[2] - A.p[2]) * ez) / L))
          : 0;
      if (L > 1) w = w < 0.5 ? 0 : 1;
      else if (L < 1e-6) w = Math.min(1, Math.max(0, (t - A.t) / Math.max(1e-6, B.t - A.t)));
      const dist = Math.hypot(p[0] - A.p[0] - ex * w, p[1] - A.p[1] - ey * w, p[2] - A.p[2] - ez * w);
      if (dist > o.near || (best >= 0 && dist >= best)) continue;
      const g = nrm([A.f[0] + (B.f[0] - A.f[0]) * w, A.f[1] + (B.f[1] - A.f[1]) * w, A.f[2] + (B.f[2] - A.f[2]) * w]);
      if (dot(f, g) < lim || Math.abs(c.fovY - (A.fov + (B.fov - A.fov) * w)) > o.zoom || dot(u, A.u) < lim) continue;
      best = dist;
    }
    return best;
  };
  api.pick = (state) => {
    api.cur = null;
    api.off = 0;
    const no = (why) => {
      api.why = why;
      return null;
    };
    if (!api.sets.length) return no(api.stats.mode.startsWith('off') ? api.stats.mode : 'not built');
    if (!o.on) return no('switched off');
    if (stale) return no('mesh data changed');
    if (engine.timeline !== tl) return no('timeline replaced');
    if (Math.abs(engine.width / engine.height - aspect) > 0.01) return no('other aspect ratio');
    const t = state.time,
      c = state.camera;
    if (!c?.position || !c.target) return no('no camera');
    let s = null;
    for (let i = 0; i < api.sets.length; i++) {
      const w = api.sets[i],
        end = i + 1 < api.sets.length ? w.t1 - 1e-9 : w.t1;
      if (t >= w.t0 - 1e-9 && t < end) {
        s = w;
        break;
      }
    }
    if (!s) return no('outside the sampled part');
    const dist = fit(s, c, nrm(sub(c.target, c.position)), c.up ? nrm(c.up) : UP, t);
    if (dist < 0) return no('off the path');
    api.why = '';
    api.off = dist;
    return (api.cur = s);
  };
  api.fits = (pipe) => pipe === api.pipe;
  api.fitsBuffer = (i, b) => !watched || bufs[i] === b;
  api.dispose = () => {
    drop();
    for (const s of api.sets) s.buf?.destroy();
    api.sets = [];
    api.cur = null;
    watched = null;
  };
  return api;
}

const pathFrom = (cam0, duration) => ({
  duration,
  camera: (t) => {
    const c = cam0(t);
    return {
      ...c,
      position: [...c.position],
      target: [...c.target],
      fovY: c.fovY == null ? 50 : c.fovY < Math.PI ? (c.fovY * 180) / Math.PI : c.fovY,
    };
  },
});
function winsOf(shots, duration, o) {
  const wins = [];
  for (const s of shots || [{ start: 0, end: duration }]) {
    const a = Math.max(s.start, o.from),
      b = Math.min(s.end, o.to);
    if (b - a < 0.05) continue;
    const n = Math.ceil((b - a) / o.span - 1e-6);
    for (let k = 0; k < n; k++)
      wins.push({ t0: a + ((b - a) * k) / n, t1: a + ((b - a) * (k + 1)) / n, s0: s.start, s1: s.end });
  }
  return wins;
}
