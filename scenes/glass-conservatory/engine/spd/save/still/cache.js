import { anyPositive } from '../../mem/fold.js';
import { shader, tex } from '../../../gpu.js';
import { COMMON_WGSL } from '../../../shaders/common.js';
import { SURFACE_WGSL } from '../../../shaders/surface.js';
import { DEFAULT_VERTEX } from '../../../shaders/materials.js';
import { TARGETS } from '../../../targets.js';
import { VLAYOUT } from '../../../perf/vertex.js';
import { drawOne } from '../../../perf/scene.js';
import { lookAt, perspectiveRevInf, mul, invert } from '../../../math.js';
import { strip, reachable } from '../../../up/defer/rewrite.js';
import { FORMAT, packOn } from '../../../perf/compact.js';
import { BAKE, LOOK, CHECK } from './wgsl.js';
import { movesRest, restOnly } from './rest.js';

export const SHOTS = [0];

export const STILL = {
  scale: 1.25,
  margin: 1.04,
  samples: 6,
  step: 0.4,
  turn: 0.15,
  inset: 0.25,
  maxViews: 3,
  mb: 160,
  tol: 0.01,
  slope: 1.5,
  tone: 1,
  sharp: 0.45,
  reach: 1,
  probes: 6,
  sunMin: 0.012,
  maxErr: 0.02,
  maxMiss: 0.04,
  maxPatch: 0.12,
  shrink: 0.45,
  grow: 1.5,
  floor: 810,
  liveIron: 0,
};

const NV = 3,
  DIAG = 'diagnostic(off, derivative_uniformity);\n';
const BU = () => GPUBufferUsage,
  TU = () => GPUTextureUsage;
const cullOf = (m) => m.cull || (m.doubleSided || m.kind === 'foliage' ? 'none' : 'back');
const fwd = (c) => {
  const f = [0, 1, 2].map((i) => c.target[i] - c.position[i]),
    l = Math.hypot(...f) || 1;
  return f.map((v) => v / l);
};
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));

const mmul = (a, b) => {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
};
function minv(m) {
  const a = [0, 1, 2, 3].map((r) =>
    [0, 1, 2, 3].map((c) => m[c * 4 + r]).concat([0, 1, 2, 3].map((c) => (c === r ? 1 : 0))),
  );
  for (let i = 0; i < 4; i++) {
    let p = i;
    for (let r = i + 1; r < 4; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
    [a[i], a[p]] = [a[p], a[i]];
    const d = a[i][i] || 1e-30;
    for (let c = 0; c < 8; c++) a[i][c] /= d;
    for (let r = 0; r < 4; r++)
      if (r !== i) {
        const k = a[r][i];
        if (k) for (let c = 0; c < 8; c++) a[r][c] -= k * a[i][c];
      }
  }
  const o = new Float64Array(16);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r][4 + c];
  return o;
}
function planes(m) {
  const row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]],
    w = row(3),
    x = row(0),
    y = row(1);
  return [
    w.map((v, i) => v + x[i]),
    w.map((v, i) => v - x[i]),
    w.map((v, i) => v + y[i]),
    w.map((v, i) => v - y[i]),
    row(2),
    w.map((v, i) => v - row(2)[i]),
  ].map((p) => {
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    return p.map((v) => v / l);
  });
}

function offsets() {
  const m = /struct Frame \{([\s\S]*?)\};/.exec(COMMON_WGSL);
  if (!m) return null;
  const o = {};
  let n = 0;
  for (const [, name, t] of strip(m[1]).matchAll(/(\w+)\s*:\s*([^,]+(?:,\s*\d+>)?)/g)) {
    o[name] = n;
    const a = /array<vec4f,\s*(\d+)>/.exec(t);
    if (a) n += 4 * +a[1];
    else if (t.trim() === 'mat4x4f') n += 16;
    else if (t.trim() === 'vec4f') n += 4;
    else return null;
  }
  o.end = n;
  return [
    'view',
    'proj',
    'viewProj',
    'invViewProj',
    'prevVP',
    'curVP',
    'look',
    'jitter',
    'camPos',
    'camFwd',
    'sunDir',
    'sunColor',
    'viewport',
    'misc',
    'ext',
    'ssvU',
  ].every((k) => k in o)
    ? o
    : null;
}

const MOVES_V =
  /\b(vTime|vPrev|windOffset|instances|vInst)\b|\bF\s*\.\s*(camPos|camFwd|wind|gust|view|proj|viewProj|curVP|prevVP|viewport|jitter|ext)\b/;
const MOVES_F =
  /\.\s*time\b|\bF\s*\.\s*camPos\s*\.\s*[wa]\b|\bF\s*\.\s*(gustA|gustB|wind|prevVP|curVP)\b|\b(rainRings|discard)\b/;
const SWAY = [0, 2];
function sways(o) {
  const q = anyPositive(o.geometry, 'wind', SWAY);
  if (q !== null) return q;
  const W = o.geometry?.wind;
  if (!W) return false;
  for (let i = 0; i < W.length; i += 4) if (W[i] > 0 || W[i + 2] > 0) return true;
  return false;
}
function body(src, roots) {
  const { F, seen } = reachable(src, roots);
  let s = '';
  for (const n of seen) {
    const f = F.get(n);
    s += src.slice(f.o, f.c + 1) + '\n';
  }
  return s;
}
const vertexOf = (m) => ((m.kind === 'custom' || m.wgsl) && m.vertexWgsl ? m.vertexWgsl : DEFAULT_VERTEX);

function steady(r, m, seen) {
  let s = seen.get(m);
  if (s) return s;
  s = { ok: false, vs: vertexOf(m) };
  try {
    const src = strip(r._srcOf(m) + '\n' + (m.shadeWgsl || ''));
    const vs = s.vs === DEFAULT_VERTEX ? '' : body(src, ['materialVertex']);
    s.ok = !MOVES_F.test(body(src, ['materialSurface', 'xShade'])) && !MOVES_V.test(vs) && !/@group/.test(src);
    s.own = s.vs !== DEFAULT_VERTEX;
    s.rest = s.ok && movesRest(src);
  } catch (e) {
    s.ok = false;
  }
  seen.set(m, s);
  return s;
}
const IRON = /iron/;
function pick(r, G, seen, K = STILL) {
  const out = [];
  for (const o of r.objects) {
    const pl = o.pl,
      m = o.material;
    if (
      !pl?.pipe ||
      !m ||
      pl.transparent ||
      pl.translucent ||
      pl.cutout ||
      !pl.pre?.prePipe ||
      pl.pre.cut ||
      m.alphaTest != null
    )
      continue;
    if (
      !o.cull ||
      o.dynamic ||
      o.soft ||
      o.skin ||
      o.dynShadow ||
      o.vertexWgsl ||
      m.depthWrite ||
      m.sceneCopy ||
      o.spdStill === false ||
      m.spdStill === false
    )
      continue;
    if (o.dlod || o.dlodFast || o.dlodHide || o.dlodRest || (K.liveIron && IRON.test(o.name || ''))) continue;
    if (o.gs ? o.gs !== G || o.gdraws.some((D) => D.eng) : (o.rig && !o.inertRig) || o.geometry?.skin) continue;
    const s = steady(r, m, seen);
    if (!s.ok || (!s.own && sways(o))) continue;
    o.spdS = s;
    out.push(o);
  }
  return out;
}

function shotsOf(path, duration) {
  const out = [],
    dt = 0.05;
  let cur = null;
  for (let t = 0; t < duration; t += dt) {
    const c = path(t),
      id = c.shot ?? 0;
    if (!cur || cur.id !== id) {
      let a = t;
      if (cur) {
        let lo = t - dt,
          hi = t;
        for (let k = 0; k < 12; k++) {
          const m = (lo + hi) / 2;
          if ((path(m).shot ?? 0) === id) hi = m;
          else lo = m;
        }
        a = hi;
        cur.t1 = lo;
      }
      out.push((cur = { id, t0: a, t1: duration }));
    }
  }
  if (cur) cur.t1 = duration - 1e-3;
  return out;
}
function eyesOf(S, path, K) {
  const n = 48,
    ts = [],
    acc = [0];
  let prev = null;
  for (let i = 0; i <= n; i++) {
    const t = S.t0 + ((S.t1 - S.t0) * i) / n,
      c = path(t),
      f = fwd(c);
    if (prev)
      acc.push(
        acc[i - 1] + gap(prev.p, c.position) / K.step + (angle(prev.f, f) + Math.abs(c.fovY - prev.fov)) / K.turn,
      );
    ts.push(t);
    prev = { p: c.position, f, fov: c.fovY };
  }
  const total = acc[n],
    count = Math.max(1, Math.min(K.maxViews, NV, total < 0.5 ? 1 : Math.ceil(total) + 1));
  const at = (u) => {
    const x = u * total;
    let i = 1;
    while (i < n && acc[i] < x) i++;
    const w = acc[i] - acc[i - 1];
    return ts[i - 1] + (ts[i] - ts[i - 1]) * (w > 1e-9 ? (x - acc[i - 1]) / w : 0);
  };
  if (count === 1 || total < 1e-6) return [{ t: total < 1e-6 ? (S.t0 + S.t1) / 2 : at(0.5), a: S.t0, b: S.t1 }];
  const inset = K.inset / count,
    us = Array.from({ length: count }, (_, i) => inset + ((1 - 2 * inset) * i) / (count - 1));
  return us.map((u, i) => ({ t: at(u), a: i ? at(us[i - 1]) : S.t0, b: i < count - 1 ? at(us[i + 1]) : S.t1 }));
}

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

const settings = (r, over = {}) => {
  const K = { ...STILL, ...over },
    tune = r.opts?.tune || {};
  for (const k in K) if (tune['spd_still_' + k] != null) K[k] = +tune['spd_still_' + k];
  return K;
};
const wanted = (r) => {
  const t = r.opts?.tune || {};
  return !!(t.spd_still ?? 1) && !t.only && !t.draft && !t.dbg && r.opts?.prepass !== false && (r.samples || 1) === 1;
};
const fits = () =>
  /fn liveApply\(/.test(COMMON_WGSL) &&
  /fn dynShadow\(/.test(COMMON_WGSL) &&
  /F\.ext\[32\]\.x/.test(COMMON_WGSL) &&
  /var<private> shadowRest/.test(COMMON_WGSL);

function compiler(r, K) {
  const d = r.device,
    raw = r.broker?.o;
  const C = GPUShaderStage.COMPUTE,
    FR = GPUShaderStage.FRAGMENT;
  const KIND = {
    t: { texture: {} },
    a: { texture: { sampleType: 'uint', viewDimension: '2d-array' } },
    u: { buffer: { type: 'uniform' } },
    r: { buffer: { type: 'read-only-storage' } },
    w: { buffer: { type: 'storage' } },
    A: { storageTexture: { access: 'write-only', format: 'rg32uint' } },
    S: { storageTexture: { access: 'write-only', format: 'r32uint' } },
  };
  const lay = (vis, kinds) =>
    d.createBindGroupLayout({ entries: [...kinds].map((k, binding) => ({ binding, visibility: vis, ...KIND[k] })) });
  const make = (kind, desc) => {
    let p;
    try {
      p = r.broker?.direct
        ? r.broker.direct(kind, desc)
        : raw && globalThis.__fastRec
          ? globalThis.__fastRec.direct(r.broker, kind, desc)
          : raw
            ? raw[kind](desc)
            : d[kind](desc);
    } catch (e) {
      p = Promise.reject(e);
    }
    p.catch(() => {});
    return p;
  };
  const quiet = (code, label) => {
    d.pushErrorScope('validation');
    try {
      return d.createShaderModule({ code, label });
    } finally {
      d.popErrorScope().catch(() => {});
    }
  };
  const BL = lay(C, 'utttttttwwAS'),
    LL = lay(FR, 'uaar'),
    KL = lay(C, 'ttuw');
  const bmod = shader(d, COMMON_WGSL + BAKE, 'spdStillBake'),
    bpl = d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, BL] });
  const comp = (layout, module, entryPoint) =>
    make('createComputePipelineAsync', { label: 'spdStill-' + entryPoint, layout, compute: { module, entryPoint } });
  const shared = Promise.all([
    ...['first', 'more', 'probe', 'pack'].map((n) => comp(bpl, bmod, n)),
    comp(d.createPipelineLayout({ bindGroupLayouts: [KL] }), shader(d, CHECK, 'spdStillCheck'), 'main'),
  ]);
  shared.catch(() => {});
  const fmod = shader(d, DIAG + COMMON_WGSL + LOOK(NV), 'spdStillLook');
  const lpl = d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, r.matLayout, r.instLayout, LL] });
  const rpl = d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, r.matLayout, r.instLayout] });
  const DS = { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'greater-equal' };
  const jobs = new Map(),
    mods = new Map();
  const headOf = (vf, src) =>
    (vf ? vf.patch(SURFACE_WGSL) : SURFACE_WGSL)
      .replace('//__MATERIAL__', () => src)
      .replace(/struct FOut[\s\S]*$/, '');
  const once = (key, f) => {
    let j = jobs.get(key);
    if (!j) {
      try {
        j = f().catch((e) => {
          console.warn('spd still: ' + (e?.message || e));
          return null;
        });
      } catch (e) {
        j = Promise.resolve(null);
      }
      jobs.set(key, j);
    }
    return j;
  };
  const vkey = (vf, vs) => (vf ? vf.base || vf.key : '') + '|' + vs;
  const look = (vf, vs, cm) =>
    once('L' + cm + '|' + vkey(vf, vs), () => {
      const vk = vkey(vf, vs);
      if (!mods.has(vk)) {
        const head = headOf(vf, vs),
          m = /@vertex\s+fn\s+vs\s*\(([\s\S]*?)\)\s*->\s*VOut\s*\{([\s\S]*?)\n\}/.exec(head);
        if (!m) throw new Error('vertex entry not found');
        const bare = m[1].replace(/@\w+\(\w+\)\s*/g, ''),
          args = bare
            .split(',')
            .map((a) => a.split(':')[0].trim())
            .filter(Boolean)
            .join(', ');
        mods.set(
          vk,
          quiet(
            DIAG +
              COMMON_WGSL +
              head +
              `struct SpdVO { @builtin(position) @invariant clip: vec4f };
fn spdBody(${bare}) -> VOut {${m[2]}\n}
@vertex fn spdVs(${m[1]}) -> SpdVO { return SpdVO(spdBody(${args}).clip); }`,
            'spdStillVs',
          ),
        );
      }
      return make('createRenderPipelineAsync', {
        label: 'spdStill',
        layout: lpl,
        vertex: { module: mods.get(vk), entryPoint: 'spdVs', buffers: vf ? vf.buffers : [VLAYOUT] },
        fragment: { module: fmod, entryPoint: 'spdFs', targets: TARGETS.map((format) => ({ format })) },
        primitive: { cullMode: cm },
        depthStencil: DS,
      });
    });
  const rest = (vf, m, kind) => {
    const cm = cullOf(m),
      key =
        'R' +
        cm +
        '|' +
        (kind === 2 ? (vf?.key || '') + '|' + r._srcOf(m) + '|' + (m.shadeWgsl || '') : vkey(vf, vertexOf(m)));
    return once(key, () => {
      const X = kind === 2 ? restOnly(r._srcOf(m), m.shadeWgsl) : { src: vertexOf(m), call: '' };
      if (!X) throw new Error('unclear');
      const mod = quiet(
        DIAG +
          COMMON_WGSL +
          headOf(vf, X.src) +
          `@fragment fn spdRestFs(i: VOut, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let hp = F.invViewProj * vec4f(i.clip.xy * F.viewport.zw * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), i.clip.z, 1.0);
  let si = surfaceInAt(i, front, hp.xyz / hp.w); ${X.call} return vec4f(shadowRest, 1.0); }`,
        'spdStillRest',
      );
      return make('createRenderPipelineAsync', {
        label: 'spdStillRest',
        layout: rpl,
        vertex: { module: mod, entryPoint: 'vs', buffers: vf ? vf.buffers : [VLAYOUT] },
        fragment: { module: mod, entryPoint: 'spdRestFs', targets: [{ format: TARGETS[0] }] },
        primitive: { cullMode: cm },
        depthStencil: DS,
      });
    });
  };
  return { BL, LL, KL, shared, look, rest, seen: new Map() };
}

export function warmStill(engine, r) {
  try {
    if (!wanted(r) || !fits() || r.spdStillWarm || r.broker?.direct || globalThis.__fastRec) return;
    const W = (r.spdStillWarm = compiler(r, settings(r)));
    W.look(null, DEFAULT_VERTEX, 'back');
    if (packOn(r)) W.look(FORMAT, DEFAULT_VERTEX, 'back');
    let at = 0;
    const done = new Set();
    const scan = () => {
      try {
        for (; at < r.objects.length; at++) {
          const o = r.objects[at],
            pl = o.pl,
            m = o.material;
          if (
            !pl ||
            !m ||
            done.has(pl) ||
            pl.transparent ||
            pl.translucent ||
            pl.cutout ||
            pl.id < 0 ||
            o.dynamic ||
            o.soft ||
            o.skin ||
            o.dynShadow ||
            o.vertexWgsl ||
            m.depthWrite ||
            m.sceneCopy
          )
            continue;
          done.add(pl);
          const s = steady(r, m, W.seen);
          if (!s.ok) continue;
          W.look(pl.vfmt, s.vs, cullOf(m));
          if (s.rest || s.own) W.rest(pl.vfmt, m, s.rest ? 2 : 1);
        }
      } catch (e) {}
    };
    const prev = engine.onModuleBuilt;
    engine.onModuleBuilt = (n) => {
      prev?.(n);
      scan();
    };
  } catch (e) {
    r.spdStillWarm = null;
  }
}

let why = '';
const no = (w) => {
  why = w;
  return null;
};
export const refusal = () => why;
export async function installStill(engine, r, path, duration, over = {}, gate = null) {
  why = '';
  if (!wanted(r)) return no('off for this mode');
  try {
    return await build(engine, r, path, duration, settings(r, over), gate);
  } catch (e) {
    why = 'failed: ' + (e?.message || e);
    console.warn('spd still off:', e?.message || e);
    try {
      r.spdStill?.dispose?.();
    } catch (x) {
      /* gone */
    }
    r.spdStill = null;
    return null;
  } finally {
    r.spdStillWarm = null;
  }
}

async function build(engine, r, path, duration, K, gate) {
  const K0 = K,
    more = (id) => (K0.more && !SHOTS.includes(id) ? { ...K0, ...K0.more, ...(K0.more.shots?.[id] || {}) } : K0);
  const d = r.device,
    G = r.gs,
    t00 = performance.now();
  const O = offsets();
  if (!O || !G?.on || !G.objs || !G.uf || r.env.debugView || !r._frameEntries || !fits() || typeof path !== 'function')
    return no('engine layout does not fit');
  const P0 = r.spdStillWarm || compiler(r, K);
  const objs = pick(r, G, P0.seen, K);
  if (!objs.length) return no('no still objects');
  const own = [],
    scratch = [];
  const keep = (x) => (own.push(x), x),
    tmp = (x) => (scratch.push(x), x);
  const drop = (L) => {
    for (const x of L) x.destroy();
    L.length = 0;
  };
  const api = (r.spdStill = {
    on: true,
    K,
    shots: [],
    bytes: 0,
    objs: objs.length,
    served: 0,
    frames: 0,
    dispose() {
      api.on = false;
      drop(own);
      drop(scratch);
      if (r.spdStill === api) r.spdStill = null;
    },
  });
  const shots = shotsOf(path, duration).filter(
    (s) => s.t1 - s.t0 > 0.2 && (SHOTS.includes(s.id) || engine.dense?.stillShots?.includes(s.id)),
  );
  if (!shots.length) {
    api.dispose();
    return no('no shot to keep');
  }
  for (const s of shots) s.eyes = eyesOf(s, path, K);
  let nViews = shots.reduce((a, s) => a + s.eyes.length, 0);
  const lw = r.w,
    lh = r.h,
    near = Math.abs(lw / lh / (16 / 9) - 1) <= 0.01;
  const bh = Math.max(lh, K.floor),
    bw = near && bh === lh ? lw : Math.round((bh * 16) / 9);
  const bytesAt = (sc) => nViews * bw * bh * (sc * K.margin) ** 2 * 13.5;
  while (bytesAt(Math.min(K.scale, 1)) > K.mb * 1e6 && shots.some((s) => s.eyes.length > 2)) {
    const s = shots.reduce((a, b) => (b.eyes.length > a.eyes.length ? b : a));
    s.eyes = eyesOf(s, path, { ...K, maxViews: s.eyes.length - 1 });
    nViews--;
  }
  const lim = Math.min(d.limits.maxStorageBufferBindingSize, d.limits.maxBufferSize);
  let scale = Math.max(
    0.5,
    Math.min(K.scale, Math.sqrt((K.mb * 1e6) / bytesAt(1)), (Math.sqrt(lim / 64 / (bw * bh)) / K.margin) * 0.99),
  );
  let W = Math.round(bw * scale * K.margin),
    H = Math.round(bh * scale * K.margin),
    TW = Math.ceil(W / 8),
    TH = Math.ceil(H / 8),
    NT = TW * TH;
  Object.assign(api, { w: W, h: H, scale, rw: bw, rh: bh });
  const grp = (layout, res) =>
    d.createBindGroup({
      layout,
      entries: res.map((x, binding) => ({ binding, resource: x instanceof GPUBuffer ? { buffer: x } : x })),
    });
  const sunOn = !!(r.shadows.fit && (r.shadows.live?.ready || r.dyn)) && K.probes > 0 && r.env.shadowStrength > 0;
  const got = await Promise.all(
    objs.map(async (o) => {
      const s = o.spdS,
        vf = o.pl.vfmt,
        kind = !sunOn ? 0 : s.rest ? 2 : s.own ? 1 : 0;
      const [a, b] = await Promise.all([
        P0.look(vf, s.vs, cullOf(o.material)),
        kind ? P0.rest(vf, o.material, kind) : 0,
      ]);
      o.spdPipe = a;
      o.spdRPipe = b || null;
      return a && (!kind || b) ? o : null;
    }),
  );
  const [pFirst, pMore, pProbe, pPack, pCheck] = await P0.shared;
  const set = new Set(got.filter(Boolean)),
    list = [...set],
    plain = new Set(list.filter((o) => !o.gs));
  api.objs = set.size;
  if (!set.size) {
    api.dispose();
    return no('no pipelines');
  }
  api.waitMs = performance.now() - t00;
  const RT = TU().RENDER_ATTACHMENT | TU().TEXTURE_BINDING;
  const target = (w, h, like) => {
    const g = TARGETS.map((f, i) => (i && like ? like.g[i] : tmp(tex(d, w, h, f, RT, { label: 'spd-still' })))),
      z = like ? like.z : tmp(tex(d, w, h, 'depth32float', RT)),
      v = g.map((t) => t.createView());
    return {
      w,
      h,
      g,
      z,
      v,
      zv: z.createView(),
      att: v.map((view, i) => ({
        view,
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: i === 1 ? [0.5, 0.5, 0.5, 1] : [0, 0, 0, 0],
      })),
    };
  };
  const sbuf = (n, u = 0) =>
    d.createBuffer({
      size: Math.max(64, Math.ceil(n / 16) * 16),
      usage: BU().STORAGE | BU().COPY_DST | u,
      label: 'spd-still',
    });
  const ubuf = (n) => d.createBuffer({ size: n, usage: BU().UNIFORM | BU().COPY_DST });
  const KEEP = [
    'w',
    'h',
    'viewProj',
    'invViewProj',
    'view',
    'camFwd',
    'near',
    'jit',
    'uvp',
    'prevUvp',
    'time',
    'opts',
    'liveFrame',
    '_gsMain',
  ];
  const GKEEP = ['ids', 'idv', 'bgM', 'fresh', 'now', 'warm', 'marking', 'active', 'planes', 'seeded'];
  const visSet = r.visibleSet;
  const aside = (fn) => {
    const sv = KEEP.map((k) => r[k]),
      gv = GKEEP.map((k) => G[k]),
      T = r.temporal,
      tv = { ...T },
      F0 = r.frameData.slice(),
      uf = G.uf.slice();
    const frames = G.objs.map((o) => o.gframe),
      mv = r.engMove?.live,
      cull = r.shadows.live?.cull;
    Object.assign(T, { reset: true, frames: 0, dt: 0, still: false });
    r.opts = { ...r.opts, jitter: false };
    r.uvp = null;
    Object.assign(G, { ids: null, fresh: true });
    try {
      return fn();
    } finally {
      G.ids?.destroy();
      KEEP.forEach((k, i) => (r[k] = sv[i]));
      GKEEP.forEach((k, i) => (G[k] = gv[i]));
      Object.assign(T, tv);
      G.objs.forEach((o, i) => (o.gframe = frames[i]));
      G.uf.set(uf);
      d.queue.writeBuffer(G.ub, 0, G.uf);
      r.frameData.set(F0);
      d.queue.writeBuffer(r.frameBuf, 0, r.frameData);
      if (r.engMove) r.engMove.live = mv;
      if (r.shadows.live) r.shadows.live.cull = cull;
    }
  };
  const pose = (t, cam = path(t)) => {
    for (const u of engine.updaters) u(t, engine);
    r.time = t;
    for (const h of r.frameHooks) h(cam, t);
    return cam;
  };
  const F = r.frameData,
    up = () => d.queue.writeBuffer(r.frameBuf, 0, F, 0, O.end);
  const noSun = () => {
    F.fill(0, O.ext, O.ext + 4);
    F.fill(0, O.look + 4, O.look + 8);
    F.fill(0, O.ext + 172, O.ext + 176);
  };
  const project = (cam, w, h, wide, jx = 0, jy = 0) => {
    const near = cam.near || 0.05,
      fov = 2 * Math.atan(Math.tan(cam.fovY / 2) * wide),
      view = lookAt(cam.position, cam.target, cam.up || [0, 1, 0]);
    const P = perspectiveRevInf(fov, w / h, near, jx, jy),
      vp = mul(P, view),
      ivp = invert(vp),
      uvp = mul(perspectiveRevInf(fov, w / h, near, 0, 0), view);
    F.set(view, O.view);
    F.set(P, O.proj);
    F.set(vp, O.viewProj);
    F.set(ivp, O.invViewProj);
    F.set(uvp, O.prevVP);
    F.set(uvp, O.curVP);
    F.set([jx, jy], O.jitter);
    F.set([w, h, 1 / w, 1 / h], O.viewport);
    r.viewProj = vp;
    r.invViewProj = ivp;
    r.view = view;
    return { vp, uvp, near };
  };
  const acts = (engine.acts || r.spdActs || []).filter((a) => a?.focus?.center);
  const eventAt = (c, t) => {
    for (const a of acts) {
      if (t < a.start - 0.5 || t > a.end + 0.5) continue;
      const p = a.focus.center,
        l = gap(p, c.position),
        rad = a.focus.radius || 0.6;
      if (
        l <= 8 &&
        angle(fwd(c), fwd({ position: c.position, target: p })) <= c.fovY * 0.9 + Math.atan(rad / Math.max(l, 1e-3))
      )
        return { c: p, r: rad + 0.3 };
    }
    return r.dyn && r.dyn.radius < 2 ? { c: r.dyn.center, r: r.dyn.radius } : null;
  };
  const mover = r.features.find((f) => f.name === 'mover contact' && f.prepare);
  const liveShadows = (cam, t, enc) => {
    r._gsMain = true;
    r._writeFrame(cam, t);
    r._gsMain = false;
    mover?.prepare(enc, r);
    r._drawDynShadows(enc);
  };
  const stillFrame = (cam, t) => {
    r._gsMain = false;
    r._writeFrame(cam, t);
    r.liveFrame = null;
    noSun();
  };
  const cullFor = (enc, lod) => {
    r._gsMain = true;
    const vis = visSet.call(r, planes(r.viewProj)).filter((o) => plain.has(o));
    r._gsMain = false;
    for (const o of G.objs) if (!set.has(o)) o.gframe = -1;
    const k0 = G.cfg.keep,
      p0 = G.cfg.px;
    G.cfg.keep = 0;
    G.cfg.px = p0 * lod;
    G.fresh = true;
    try {
      G.cull(enc);
    } finally {
      G.cfg.keep = k0;
      G.cfg.px = p0;
    }
    return { vis, list: G.draws.filter((D) => D.o.gframe === G.frame) };
  };
  const each = (p, L, pipe) => {
    for (const o of L.vis) {
      p.setPipeline(pipe(o));
      p.setBindGroup(1, o.matBG);
      drawOne(p, o);
    }
    let last = null;
    for (const D of L.list) {
      const o = D.o;
      if (o !== last) {
        p.setPipeline(pipe(o));
        p.setBindGroup(1, o.matBG);
        p.setVertexBuffer(0, o.vb);
        last = o;
      }
      G._draw(p, D);
    }
  };
  const depth = (enc, T, L) => {
    const p = enc.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: { view: T.zv, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
    });
    p.setBindGroup(0, r.frameBG);
    each(p, L, (o) => o.pl.pre.prePipe);
    p.end();
  };
  const shade = (enc, T, L, bg = r.frameBG, look = null) => {
    const p = enc.beginRenderPass({
      colorAttachments: T.att,
      depthStencilAttachment: { view: T.zv, depthLoadOp: 'load', depthStoreOp: 'store' },
    });
    p.setBindGroup(0, bg);
    if (look) p.setBindGroup(3, look);
    each(p, L, look ? (o) => o.spdPipe : (o) => o.pl.pipe);
    p.end();
  };
  const submit = (enc) => d.queue.submit([enc.finish()]);
  const read = async (b, n) => {
    const o = d.createBuffer({ size: n, usage: BU().MAP_READ | BU().COPY_DST }),
      e = d.createCommandEncoder();
    e.copyBufferToBuffer(b, 0, o, 0, n);
    submit(e);
    await o.mapAsync(GPUMapMode.READ);
    const a = o.getMappedRange().slice(0);
    o.destroy();
    return a;
  };
  const NU = NV * 20 + 12,
    uf = new Float32Array(NU),
    uu = new Uint32Array(uf.buffer),
    ub = keep(ubuf(NU * 4));
  const fill = (S, t, vp, dbg = 0) => {
    const V = S.views,
      order = V.map((v, i) => i)
        .sort((a, b) => Math.abs(V[a].t - t) - Math.abs(V[b].t - t))
        .slice(0, NV);
    const inv = minv(vp);
    order.forEach((i, k) => {
      uf.set(mmul(V[i].vp, inv), k * 20);
      uu[k * 20 + 16] = i;
      uu[k * 20 + 17] = V[i].sun;
    });
    uf.set([K.tol, K.slope, order.length, 0, S.w, S.h, S.tw, K.tone, K.reach, dbg, S.mean, 0], NV * 20);
    d.queue.writeBuffer(ub, 0, uf);
  };
  let A,
    Bf,
    Bz,
    Br,
    acc,
    mark,
    bu,
    made = [];
  const bakeAt = () => {
    for (const x of made) {
      x.destroy();
      scratch.splice(scratch.indexOf(x), 1);
    }
    const n0 = scratch.length;
    A = target(W, H);
    const twin = () => {
      const t = tmp(tex(d, W, H, TARGETS[0], RT, { label: 'spd-still' })),
        v = t.createView();
      return { ...A, v: [v, ...A.v.slice(1)], att: [{ ...A.att[0], view: v }, ...A.att.slice(1)] };
    };
    Bf = twin();
    Bz = twin();
    Br = twin();
    acc = tmp(sbuf(W * H * 64));
    mark = tmp(sbuf(NT * 4 + NT * 512, BU().COPY_SRC));
    bu = tmp(ubuf(128));
    made = scratch.slice(n0);
  };
  bakeAt();
  const SU = TU().STORAGE_BINDING | TU().TEXTURE_BINDING;
  const bf = new Float32Array(32),
    bi = new Uint32Array(bf.buffer);
  const run = (enc, pipe, g) => {
    const p = enc.beginComputePass();
    p.setPipeline(pipe);
    p.setBindGroup(0, r.frameBG);
    p.setBindGroup(1, g);
    p.dispatchWorkgroups(TW, TH);
    p.end();
  };
  const bgroup = (T, l) =>
    grp(P0.BL, [
      bu,
      A.v[0],
      A.v[1],
      A.v[2],
      A.v[3],
      Bf.v[0],
      Bz.v[0],
      Br.v[0],
      acc,
      mark,
      ...T.map((t) => t.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1 })),
    ]);
  const dark = d.createBindGroup({
    layout: r.frameLayout,
    entries: r._frameEntries(true).map((e) => (e.binding === 16 ? { binding: 16, resource: r.shadows.noDepth } : e)),
  });
  const exposure = (cam, t) => {
    const M = r.meter;
    let e = r.env.exposure || 1;
    try {
      if (M?.shots?.[cam.shot] != null) e *= M.gain(M.shots[cam.shot]);
    } catch (x) {
      /* keep */
    }
    return e;
  };
  const sigAt = (j) => (j === O.ext + 28 && F[j] > 128 ? F[j] - 128 : F[j]);
  const same = (g) => {
    let k = 0;
    for (const [o, n] of SIG)
      for (let i = 0; i < n; i++) {
        const v = sigAt(o + i);
        if (Math.abs(v - g[k++]) > 1e-4 * (1 + Math.abs(v))) return false;
      }
    return true;
  };
  const shown = () => Uint8Array.from(list, (o) => (o.visible !== false && o.instCount > 0 ? 1 : 0));
  const sameShown = (g) => {
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if ((o.visible !== false && o.instCount > 0 ? 1 : 0) !== g[i]) return false;
    }
    return true;
  };
  const sig = () => {
    const s = [];
    for (const [o, n] of SIG) for (let i = 0; i < n; i++) s.push(sigAt(o + i));
    return s;
  };
  const SIG = [
    [O.look, 4],
    [O.sunDir, 3],
    [O.sunColor, 8],
    [O.sunColor + 8, 4],
    [O.misc + 1, 3],
    [O.ext + 4, 28],
    [O.ext + 80, 16],
    [O.ext + 176, 16],
    [O.ssvU, 12],
  ];
  const cw = Math.round(bw / 2),
    ch = Math.round(bh / 2),
    qw = Math.ceil(cw / 4),
    qh = Math.ceil(ch / 4);
  let CA, CB, cu, cres, cg;
  for (const s of shots) {
    K = more(s.id);
    scale = Math.max(0.5, Math.min(api.scale, K.scale));
    W = Math.round(bw * scale * K.margin);
    H = Math.round(bh * scale * K.margin);
    TW = Math.ceil(W / 8);
    TH = Math.ceil(H / 8);
    NT = TW * TH;
    if (A.w !== W || A.h !== H) bakeAt();
    if (engine.fine) engine.fine.bakeFor = H;
    const S = { id: s.id, t0: s.t0, t1: s.t1, views: [], on: false, mean: 0.2, why: '', w: W, h: H, tw: TW };
    api.shots.push(S);
    const nV = s.eyes.length,
      T2 = ['rg32uint', 'r32uint'].map((f) => keep(tex(d, W, H, f, SU, { depth: nV, label: 'spd-still' })));
    const per = Math.ceil(NT / 2),
      tab = new Uint32Array(nV * per * 2),
      suns = [];
    let nSun = 0,
      odd = 0,
      drift = false;
    for (let vi = 0; vi < nV; vi++) {
      const E = s.eyes[vi],
        cam = path(E.t),
        ex = exposure(cam, E.t),
        g0 = bgroup(T2, vi);
      const view = aside(() => {
        pose(E.t, cam);
        if (engine.fine) engine.fine.bakeView = true;
        try {
          stillFrame(cam, E.t);
        } finally {
          if (engine.fine) engine.fine.bakeView = false;
        }
        if (!S.sig) {
          S.sig = sig();
          S.shown = shown();
        } else if (!same(S.sig) || !sameShown(S.shown)) drift = true;
        r.w = W;
        r.h = H;
        const P = project(cam, W, H, K.margin);
        up();
        let e = d.createCommandEncoder();
        const L = cullFor(e, scale);
        depth(e, A, L);
        shade(e, A, L);
        bf.fill(0, 28);
        bf.set(invert(P.uvp), 0);
        bi.set([W, H, TW, NT], 16);
        bf.set([K.tone, 0.03, K.sunMin, ex, sunOn ? 1 : 0, P.near, K.sharp, 0], 20);
        d.queue.writeBuffer(bu, 0, bf);
        if (sunOn) {
          const p = e.beginRenderPass({
            colorAttachments: [Br.att[0]],
            depthStencilAttachment: { view: A.zv, depthLoadOp: 'load', depthStoreOp: 'store' },
          });
          p.setBindGroup(0, r.frameBG);
          each(
            p,
            { vis: L.vis.filter((o) => o.spdRPipe), list: L.list.filter((D) => D.o.spdRPipe) },
            (o) => o.spdRPipe,
          );
          p.end();
        }
        e.clearBuffer(mark, 0, NT * 4);
        submit(e);
        if (sunOn) {
          const sw = F[O.sunColor + 3];
          F[O.sunColor + 3] = 0;
          up();
          e = d.createCommandEncoder();
          shade(e, Bf, L);
          submit(e);
          F.set([-4, -4, 0.1, 0.1], O.look + 4);
          up();
          e = d.createCommandEncoder();
          shade(e, Bz, L, dark);
          run(e, pFirst, g0);
          submit(e);
          F[O.sunColor + 3] = sw;
          noSun();
        } else {
          e = d.createCommandEncoder();
          run(e, pFirst, g0);
          run(e, pProbe, g0);
          submit(e);
        }
        for (let k = 1; k < K.samples; k++) {
          project(cam, W, H, K.margin, ((halton(k, 2) - 0.5) * 2) / W, ((halton(k, 3) - 0.5) * 2) / H);
          F[O.camFwd + 3] = k * 7;
          up();
          e = d.createCommandEncoder();
          depth(e, A, L);
          shade(e, A, L);
          run(e, pMore, g0);
          submit(e);
        }
        if (sunOn)
          for (let k = 0; k < K.probes; k++) {
            const t = E.a + ((E.b - E.a) * (k + 0.5)) / K.probes,
              c = pose(t);
            r.w = lw;
            r.h = lh;
            if (r.shadows.live) r.shadows.live.cull = false;
            e = d.createCommandEncoder();
            liveShadows(c, t, e);
            const ev = eventAt(c, t);
            bf.set(ev ? [...ev.c, ev.r] : [0, 0, 0, 0], 28);
            d.queue.writeBuffer(bu, 112, bf, 28, 4);
            run(e, pProbe, g0);
            submit(e);
          }
        return { t: E.t, vp: Float64Array.from(P.uvp), sun: 0xffffffff, cam };
      });
      const M = new Uint32Array(await read(mark, NT * 4));
      for (let i = 0; i < NT; i++) {
        odd += M[i] >>> 16;
        M[i] &= 0xffff;
      }
      const t1 = new Uint32Array(NT);
      let n1 = 0;
      if (sunOn)
        for (let y = 0; y < TH; y++)
          for (let x = 0; x < TW; x++) {
            let m = 0;
            for (let b = -1; b <= 1 && !m; b++)
              for (let a = -1; a <= 1; a++) {
                const X = x + a,
                  Y = y + b;
                if (X >= 0 && Y >= 0 && X < TW && Y < TH && M[Y * TW + X] >= 2) {
                  m = 1;
                  break;
                }
              }
            if (m) {
              tab[vi * per * 2 + y * TW + x] = nV * per + (nSun + n1) * 64;
              t1[y * TW + x] = ++n1;
            }
          }
      d.queue.writeBuffer(mark, 0, t1);
      const e = d.createCommandEncoder();
      run(e, pPack, g0);
      if (n1) {
        const sb = sbuf(n1 * 512, BU().COPY_SRC);
        e.copyBufferToBuffer(mark, NT * 4, sb, 0, n1 * 512);
        suns.push({ sb, n: n1 });
        view.sun = vi * per;
      }
      submit(e);
      nSun += n1;
      S.views.push(view);
    }
    if (s === shots[shots.length - 1]) {
      drop(scratch);
      CA = null;
    }
    if (!CA) {
      CA = target(cw, ch);
      CB = target(cw, ch, CA);
      cu = tmp(ubuf(16));
      cres = tmp(sbuf(qw * qh * 16, BU().COPY_SRC));
      cg = grp(P0.KL, [CA.v[0], CB.v[0], cu, cres]);
    }
    const sun = keep(sbuf(nSun ? (nV * per + nSun * 64) * 8 : 64));
    if (nSun) {
      d.queue.writeBuffer(sun, 0, tab);
      const e = d.createCommandEncoder();
      let at = nV * per * 8;
      for (const q of suns) {
        e.copyBufferToBuffer(q.sb, 0, sun, at, q.n * 512);
        at += q.n * 512;
      }
      submit(e);
      for (const q of suns) q.sb.destroy();
    }
    S.bytes = nV * W * H * 12 + sun.size;
    S.sun = nSun / (NT * nV);
    S.odd = odd / (nV * W * H);
    S.bg = grp(P0.LL, [ub, ...T2.map((t) => t.createView({ dimension: '2d-array' })), sun]);
    const V = S.views,
      tests = V.length > 1 ? [(V[0].t + V[1].t) / 2 + 0.01, s.t1 - 0.02] : [s.t0 + 0.02, s.t1 - 0.02];
    let err = 0,
      miss = 0,
      worst = 0,
      patch = 0;
    for (const t of tests) {
      const cam = path(t);
      d.queue.writeBuffer(cu, 0, new Float32Array([exposure(cam, t), qw, qh, 0]));
      aside(() => {
        pose(t, cam);
        r.w = cw;
        r.h = ch;
        const e = d.createCommandEncoder();
        if (sunOn) {
          r.w = lw;
          r.h = lh;
          liveShadows(cam, t, e);
          r.w = cw;
          r.h = ch;
        } else stillFrame(cam, t);
        if (!same(S.sig) || !sameShown(S.shown)) drift = true;
        const P = project(cam, cw, ch, 1);
        up();
        const L = cullFor(e, 0.5);
        depth(e, CA, L);
        shade(e, CA, L);
        fill(S, t, P.vp, 1);
        depth(e, CB, L);
        shade(e, CB, L, r.frameBG, S.bg);
        const p = e.beginComputePass();
        p.setPipeline(pCheck);
        p.setBindGroup(0, cg);
        p.dispatchWorkgroups(Math.ceil(qw / 8), Math.ceil(qh / 8));
        p.end();
        submit(e);
      });
      const R = new Float32Array(await read(cres, qw * qh * 16));
      let n = 0,
        a = 0,
        m = 0,
        l = 0;
      for (let i = 0; i < R.length; i += 4) {
        const w = R[i + 1];
        if (!w) continue;
        n += w;
        a += R[i] * w;
        m += R[i + 2];
        l += R[i + 3] * w;
        if (w > 0.9) worst = Math.max(worst, R[i]);
      }
      const PB = 8;
      for (let y = 0; y + PB <= qh; y += PB / 2)
        for (let x = 0; x + PB <= qw; x += PB / 2) {
          let e = 0,
            w = 0;
          for (let j = 0; j < PB; j++)
            for (let i = 0; i < PB; i++) {
              const q = ((y + j) * qw + x + i) * 4;
              e += R[q] * R[q + 1];
              w += R[q + 1];
            }
          if (w > (PB * PB) / 2) patch = Math.max(patch, e / w);
        }
      if (n > 0) {
        err = Math.max(err, a / n);
        miss = Math.max(miss, m / n);
        const v = (l / n) ** 2.2;
        S.mean = v / Math.max(1 - v, 0.05) / exposure(cam, t);
      }
      S.cover = n / (qw * qh);
    }
    Object.assign(S, { err, miss, worst, patch });
    S.why = drift
      ? 'light or scenery changes within the shot'
      : S.odd > 0.01
        ? 'surfaces the format cannot hold'
        : !(S.cover > 0.02)
          ? 'nothing still in view'
          : patch > K.maxPatch
            ? `a patch differs ${(patch * 255).toFixed(1)}`
            : err > K.maxErr || miss > K.maxMiss
              ? `differs ${(err * 255).toFixed(1)}, uncovered ${(miss * 100).toFixed(1)}%`
              : '';
    S.on = !S.why;
    if (!S.on) {
      for (const x of [...T2, sun]) {
        x.destroy();
        own.splice(own.indexOf(x), 1);
      }
    } else api.bytes += S.bytes;
  }
  drop(scratch);
  K = K0;
  aside(() => {
    pose(r.time);
  });
  if (!api.shots.some((s) => s.on)) {
    engine.loadLog?.push('spd still: off, ' + api.shots.map((s) => s.why).join('; '));
    api.dispose();
    return no(api.shots.map((s) => s.why).join('; '));
  }
  let cam = null,
    cur = null,
    vis = [];
  const hook = (c) => {
    cam = c;
  };
  r.frameHooks.push(hook);
  const shadowKey = r._shadowKey,
    nObj = r.objects.length,
    fit = r.shadows.fit,
    knobs = r.srfB?.slice?.();
  const sameKnobs = () => {
    if (!knobs) return true;
    const b = r.srfB;
    if (!b) return false;
    for (let i = 0; i < knobs.length; i++) if (b[i] !== knobs[i]) return false;
    return true;
  };
  const aside2 = (w) => {
    api.why = w;
    return null;
  };
  const choose = () => {
    if (!api.on) return aside2('switched off');
    if (!cam) return aside2('no camera');
    const t = r.time;
    let S = null;
    for (let i = 0; i < api.shots.length; i++) {
      const s = api.shots[i];
      if (s.on && t >= s.t0 - 1e-3 && t <= s.t1 + 1e-3) {
        S = s;
        break;
      }
    }
    if (!S) return aside2('shot not kept');
    if (r.w !== api.rw || r.h !== api.rh) {
      if (Math.abs(r.w / r.h / (api.rw / api.rh) - 1) > 0.01) return aside2('other aspect');
      if (r.h > api.rh * K.grow || r.h < api.rh * K.shrink) return aside2('other frame size');
    }
    if (gate) {
      if (!gate(cam, t)) return aside2('camera off the path');
    } else {
      const c = path(t);
      if (
        cam.free ||
        gap(c.position, cam.position) > 0.02 ||
        angle(fwd(c), fwd(cam)) > 0.01 ||
        Math.abs(c.fovY - cam.fovY) > 0.005 * c.fovY
      )
        return aside2('camera off the path');
    }
    if (
      !G.active ||
      r.env.debugView ||
      r._shadowKey !== shadowKey ||
      r.shadows.fit !== fit ||
      r.objects.length !== nObj ||
      r.gs !== G
    )
      return aside2('scene changed');
    if (!same(S.sig) || !sameKnobs()) return aside2('light changed');
    if (!sameShown(S.shown)) return aside2('scenery changed');
    api.why = '';
    return S;
  };
  const cover0 = G.engCover,
    draw0 = G.drawOpaque;
  const undo = [
    [r, 'visibleSet'],
    [G, 'engCover'],
    [G, 'drawOpaque'],
  ].map(([o, k]) => {
    const had = Object.prototype.hasOwnProperty.call(o, k),
      f = o[k];
    return () => {
      if (had) o[k] = f;
      else delete o[k];
    };
  });
  r.visibleSet = function (P) {
    const v = visSet.call(this, P);
    if (!this._gsMain) return v;
    cur = choose();
    api.frames++;
    api.live = !!cur;
    api.frame?.(api);
    if (!cur) return v;
    api.served++;
    vis = [];
    return v.filter((o) => (plain.has(o) ? (vis.push(o), false) : true));
  };
  const feat = {
    name: 'spd still',
    drawPrepass(p) {
      if (!cur || !r._gsMain) return;
      each(p, { vis, list: [] }, (o) => o.pl.pre.prePipe);
    },
    dispose: () => api.dispose(),
  };
  r.features.push(feat);
  G.engCover = function (enc) {
    cover0.call(this, enc);
    if (cur) fill(cur, r.time, r.viewProj, api.debug ? 1 : 0);
  };
  G.drawOpaque = function (p) {
    if (!cur || !this.active || !r._gsMain) return draw0.call(this, p);
    const X = this.engOn ? this.eng : null,
      L = [];
    let last = null;
    for (const D of this.draws) {
      const o = D.o;
      if (o.gframe !== this.frame || (X && D.eng)) continue;
      if (set.has(o)) {
        L.push(D);
        continue;
      }
      if (o !== last) {
        p.setPipeline(o.pl.pipe);
        p.setBindGroup(1, o.matBG);
        p.setVertexBuffer(0, o.vb);
        last = o;
      }
      this._draw(p, D);
      r.stats.drawCalls++;
    }
    p.setBindGroup(3, cur.bg);
    each(p, { vis, list: L }, (o) => o.spdPipe);
    if (X) X.resolve(p);
    r.stats.triangles += this.tris || 0;
    if (!this.polling && (this.frame & 31) === 8) {
      this.polling = true;
      setTimeout(
        () =>
          this.stats().then(
            (s) => {
              this.tris = s.tris;
              this.polling = false;
            },
            () => {},
          ),
        0,
      );
    }
  };
  const free = api.dispose;
  api.dispose = () => {
    cur = null;
    for (const u of undo) u();
    const i = r.features.indexOf(feat);
    if (i >= 0) r.features.splice(i, 1);
    const j = r.frameHooks.indexOf(hook);
    if (j >= 0) r.frameHooks.splice(j, 1);
    free();
  };
  api.ms = performance.now() - t00;
  engine.loadLog?.push(
    `spd still: ${api.shots.filter((s) => s.on).length}/${api.shots.length} shots, ${Math.round(api.bytes / 1e6)} MB, ${Math.round(api.ms)} ms` +
      api.shots
        .filter((s) => !s.on)
        .map((s) => `; shot ${s.id}: ${s.why}`)
        .join(''),
  );
  return api;
}
