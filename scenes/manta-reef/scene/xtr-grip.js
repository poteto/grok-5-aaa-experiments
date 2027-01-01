import { NOISE_WGSL } from '../engine/shaders.js';

const seen = { wgsl: null, verts: null };
const EARLY = [
  [
    [0.16, 0.27, 0.018, -0.12],
    [-0.17, 0.27, -0.161, 0.14],
    [0.0, 0.25, -0.34, 0.0],
  ],
  2,
];

export function watchManta(ctx) {
  const { engine, device } = ctx;
  try {
    const mk = engine.createShadowPipeline;
    engine.createShadowPipeline = function (desc) {
      if (desc && desc.label === 'mantaShadow' && !desc.buffers) {
        seen.wgsl = desc.wgsl;
        try {
          compile(device, 2 * EARLY[1]);
        } catch {}
      }
      return mk.call(this, desc);
    };
    const make = device.createBuffer;
    device.createBuffer = function (desc) {
      const buf = make.call(this, desc);
      if (desc && desc.label === 'manta.vb' && desc.mappedAtCreation && !seen.verts) {
        const get = buf.getMappedRange,
          un = buf.unmap;
        let r = null;
        buf.getMappedRange = function (...a) {
          return (r = get.apply(this, a));
        };
        buf.unmap = function () {
          if (r) {
            const F = new Float32Array(r),
              keep = [];
            for (let i = 0; i + 16 <= F.length; i += 16)
              if (Math.abs(F[i]) < 0.5 && Math.abs(F[i + 2]) < 0.7 && F[i + 4] < -0.5 && F[i + 8] < 0.5)
                for (let k = 0; k < 16; k++) keep.push(F[i + k]);
            seen.verts = Float32Array.from(keep);
            r = null;
          }
          return un.call(this);
        };
      }
      return buf;
    };
  } catch {}
}

function pick(x, z) {
  const V = seen.verts;
  let best = -1,
    bd = 1e9;
  for (let i = 0; i < V.length; i += 16) {
    const d = Math.hypot(V[i] - x, V[i + 2] - z);
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  if (best < 0 || bd > 0.08) return null;
  const v = V.slice(best, best + 16);
  v[0] = x;
  v[2] = z;
  return v;
}

function source(wgsl, np) {
  const re = /@group\(\d+\)\s*@binding\(0\)\s*var<uniform>\s*mu:\s*MantaU;/,
    cut = wgsl.lastIndexOf('@vertex');
  if (!re.test(wgsl) || cut < 0 || !/fn mantaDeform\(/.test(wgsl) || !/fn bodyLevel\(/.test(wgsl)) return null;
  const head = wgsl
    .slice(0, cut)
    .replace(re, '@group(0) @binding(0) var<storage, read> g8U: array<MantaU>;\nvar<private> g8i: u32;')
    .replace(/\bmu\./g, 'g8U[g8i].');
  return (
    NOISE_WGSL +
    `
struct VIn { pos: vec3f, normal: vec3f, uv: vec2f, color: vec4f, extra: vec4f };
` +
    head +
    `
@group(0) @binding(1) var<storage, read> g8V: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> g8O: array<vec4f>;
fn g8dir(v: vec3f) -> vec4f { return vec4f(normalize((g8U[g8i].model * vec4f(v, 0.0)).xyz), 0.0); }
@compute @workgroup_size(32) fn g8main(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x / ${np + 1}u; let j = id.x % ${np + 1}u;
  if (k >= arrayLength(&g8U)) { return; }
  g8i = k; let o = id.x * 3u;
  if (j == 0u) {
    let b = bodyLevel(vec3f(0.0), vec3f(0.0, 1.0, 0.0));
    g8O[o] = g8U[g8i].model * vec4f(b.p, 1.0); g8O[o + 1u] = g8dir(b.n); g8O[o + 2u] = g8dir(b.tz);
    return;
  }
  let i = j - 1u; var v: VIn; let a = g8V[4u * i]; let c = g8V[4u * i + 1u];
  v.pos = a.xyz; v.normal = vec3f(a.w, c.xy); v.uv = c.zw; v.color = g8V[4u * i + 2u]; v.extra = g8V[4u * i + 3u];
  let d = mantaDeform(v);
  let l = bodyLevel(vec3f(v.pos.x, 0.0, v.pos.z), vec3f(0.0, 1.0, 0.0));
  g8O[o] = g8U[g8i].model * vec4f(d.p, 1.0); g8O[o + 1u] = g8dir(l.n); g8O[o + 2u] = g8dir(l.tz);
}`
  );
}

function poseSize(wgsl) {
  const m = /struct MantaU \{([^}]*)\}/.exec(wgsl || '');
  if (!m) return Infinity;
  let n = 0;
  for (const f of m[1]
    .replace(/\/\/.*$/gm, '')
    .split(',')
    .join(';')
    .matchAll(/:\s*(mat4x4f|vec4f|array<vec4f\s*;\s*(\d+)u?>)/g))
    n += f[1] === 'mat4x4f' ? 16 : 4 * +(f[2] || 1);
  return n || Infinity;
}

function compile(d, np) {
  if (seen.pipe && seen.np === np) return seen.pipe;
  const code = seen.wgsl && source(seen.wgsl, np);
  if (!code) return null;
  seen.np = np;
  seen.pipe = d.createComputePipelineAsync({
    label: 'xtr.grip',
    layout: 'auto',
    compute: { module: d.createShaderModule({ label: 'xtr.grip', code }), entryPoint: 'g8main' },
  });
  seen.pipe.catch(() => {});
  return seen.pipe;
}

async function probe(ctx, pts, times) {
  const mod = ctx.engine.modules.find((m) => m.name === 'manta'),
    lead = mod && ((mod.cast && mod.cast[0]) || mod);
  if (!lead || typeof lead.setTime !== 'function' || !seen.verts) return null;
  const V = pts.map(([x, z]) => pick(x, z));
  if (V.some((v) => !v)) return null;
  const d = ctx.device,
    q = d.queue,
    write = q.writeBuffer,
    N = times.length,
    ready = compile(d, pts.length);
  if (!ready) return null;
  let size = 0,
    which = null,
    all = null,
    at = 0;
  q.writeBuffer = (buf, off, data, o = 0, n) => {
    if (off !== 0 || !(data instanceof Float32Array)) return;
    if (!which) {
      which = buf;
      size = Math.min(n ?? data.length, poseSize(seen.wgsl));
      return;
    }
    if (buf === which && all) all.set(data.subarray(o, o + size), at * size);
  };
  try {
    lead.setTime(0);
    if (!size) return null;
    all = new Float32Array(size * N);
    for (at = 0; at < N; at++) lead.setTime(times[at]);
  } finally {
    delete q.writeBuffer;
    if (q.writeBuffer !== write) q.writeBuffer = write;
  }
  lead.setTime(0);
  const bytes = 48 * (pts.length + 1) * N,
    bufs = [];
  const mk = (n, usage, data) => {
    const b = d.createBuffer({ size: n, usage: usage | 8 });
    if (data) q.writeBuffer(b, 0, data);
    bufs.push(b);
    return b;
  };
  try {
    const flat = new Float32Array(16 * pts.length);
    V.forEach((v, i) => flat.set(v, 16 * i));
    const ub = mk(all.byteLength, 128, all),
      vb = mk(flat.byteLength, 128, flat),
      ob = mk(bytes, 128 | 4),
      rb = mk(bytes, 1);
    const pipe = await ready;
    const bg = d.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [ub, vb, ob].map((buffer, binding) => ({ binding, resource: { buffer } })),
    });
    const enc = d.createCommandEncoder(),
      p = enc.beginComputePass();
    p.setPipeline(pipe);
    p.setBindGroup(0, bg);
    p.dispatchWorkgroups(Math.ceil((N * (pts.length + 1)) / 32));
    p.end();
    enc.copyBufferToBuffer(ob, 0, rb, 0, bytes);
    q.submit([enc.finish()]);
    await rb.mapAsync(1);
    const out = new Float32Array(rb.getMappedRange().slice(0));
    rb.unmap();
    return out.every(Number.isFinite) ? out : null;
  } finally {
    for (const b of bufs) b.destroy();
  }
}

const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const HZ = 15;
const layoutOf = (T, grips, count) => ({
  n: Math.round(T * HZ) + 1,
  pts: [0, 0.28].flatMap((back) =>
    Array.from({ length: count }, (_, i) => {
      const g = grips[i % grips.length];
      return [g[0], g[2] + 0.35 * (0.52 - 0.06 * i) - back];
    }),
  ),
});
function start(ctx, T, grips, count) {
  const key = JSON.stringify([T, grips, count]);
  if (ctx.shared.xtrgripJob?.key !== key) {
    const { n, pts } = layoutOf(T, grips, count);
    const job = probe(
      ctx,
      pts,
      Array.from({ length: n }, (_, k) => Math.min(k / HZ, T - 1e-3)),
    );
    job.catch(() => {});
    ctx.shared.xtrgripJob = { key, job };
  }
  return ctx.shared.xtrgripJob.job;
}
const off = (ctx) => ctx.options?.xtradapt === false || ctx.options?.xtrgrip === false;

export function earlyGrip(ctx) {
  if (off(ctx) || ctx.shared.xtrgripJob || !EARLY[1] || !ctx.engine.modules.some((m) => m.name === 'manta')) return;
  try {
    start(ctx, ctx.layout.DURATION, EARLY[0], ctx.options?.lifeEscortCfg?.remora ?? EARLY[1]);
  } catch {}
}

export async function drawnGrip(ctx, host, T, grips, count) {
  if (off(ctx) || !count) return null;
  const t0 = performance.now();
  try {
    const { n, pts } = layoutOf(T, grips, count),
      O = await start(ctx, T, grips, count);
    ctx.shared.xtrgripJob = null;
    seen.verts = seen.pipe = null;
    if (!O) return null;
    const W = 12 * (pts.length + 1),
      s = host(1).s;
    const get = (k, j) => {
      const o = k * W + 12 * j;
      return [O[o], O[o + 1], O[o + 2], O[o + 4], O[o + 5], O[o + 6], O[o + 8], O[o + 9], O[o + 10]];
    };
    for (const k of [HZ, n >> 1]) {
      const a = get(k, 0),
        h = host(k / HZ).p;
      if (!(Math.hypot(a[0] - h[0], a[1] - h[1], a[2] - h[2]) < 3)) return null;
    }
    const cuts = (ctx.shared.xtrlate?.timeline || ctx.shared.timeline || ctx.timeline)?.cuts || [];
    const read = (t, j) => {
      const x = Math.min(Math.max(t * HZ, 0), n - 1.0001),
        k = x | 0,
        a = get(k, j),
        b = get(k + 1, j);
      const cut = cuts.find((c) => c > k / HZ + 1e-6 && c <= (k + 1) / HZ + 1e-6);
      const jump = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > (cut === undefined ? 1 : 0.3),
        u = jump ? (cut !== undefined && t >= cut - 1e-6 ? 1 : 0) : x - k,
        m = a.map((v, i) => v + (b[i] - v) * u);
      const f = unit(m.slice(6, 9)),
        r = unit(cross(m.slice(3, 6), f));
      return { p: m.slice(0, 3), f, u: cross(f, r), r, s };
    };
    ctx.shared.xtrgrip = { ms: Math.round(performance.now() - t0), at: (i, t) => read(t, i + 1) };
    return {
      host: (t) => ({ ...read(t, 0), v: host(t).v }),
      grip: (i, t) => {
        const F = read(t, i + 1),
          g = grips[i % grips.length],
          dz = pts[i][1],
          B = read(t, i + 1 + count).p;
        const al = unit([F.p[0] - B[0], F.p[1] - B[1], F.p[2] - B[2]]),
          side = F.r[0] * al[0] + F.r[1] * al[1] + F.r[2] * al[2];
        F.f = unit([al[0] - F.r[0] * side, al[1] - F.r[1] * side, al[2] - F.r[2] * side]);
        F.u = cross(F.f, F.r);
        F.p = [0, 1, 2].map((c) => F.p[c] + F.u[c] * 0.012);
        F.p = [0, 1, 2].map((c) => F.p[c] - F.r[c] * g[0] * s - F.f[c] * (g[2] * s + (dz - g[2])));
        return F;
      },
    };
  } catch (e) {
    console.warn('xtrgrip skipped:', e && e.message);
    return null;
  }
}
