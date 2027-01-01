import { tex, buffer, fullscreenPipeline } from '../gpu.js';
import * as P from '../../world/plan/sun.js';
import { fbm, noise, hash, ss, clamp } from '../../world/plan/lib.js';
import { inside } from '../../world/plan/ground.js';

const FMT = 'depth16unorm';
const CELL = 0.04;
const TILE = 2.6;
const S = P.SUN_DIR,
  U = P.SUN_U,
  V = P.SUN_V;
const G = { collar: 0.85, edge: 0.12, screenIn: 0.5 };
const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
const at = (u, v, t) => [U[0] * u + V[0] * v + S[0] * t, V[1] * v + S[1] * t, U[2] * u + V[2] * v + S[2] * t];

export const gated = (o) => {
  if (o.skin || o.soft || o.dynamic) return false;
  const n = o.material?.name || '';
  if (/floor|pave|stone|brick|iron|figskin/.test(n) || /^phys-/.test(o.name || '')) return false;
  return o.pl.translucent ? !!o.pl.folPipe : /bark/.test(n) && !!o.pl.folPipe;
};

let pattern = null;
function leafPattern() {
  if (pattern) return pattern;
  const N = 512,
    A = new Float32Array(N * N);
  let s = 12345;
  const r = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const wrap = (x, y, f, k) => {
    const i = Math.floor(x),
      j = Math.floor(y);
    let a = x - i,
      b = y - j;
    a = a * a * (3 - 2 * a);
    b = b * b * (3 - 2 * b);
    const h = (p, q) => hash(((p % f) + f) % f, ((q % f) + f) % f, k);
    return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
  };
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = i / N,
        y = j / N;
      A[j * N + i] = 1.6 * wrap(x * 5, y * 5, 5, 3) + 0.8 * wrap(x * 11, y * 11, 11, 4);
    }
  for (let k = 0; k < 1500; k++) {
    const cx = r() * N,
      cy = r() * N,
      len = ((0.05 + 0.07 * r()) / TILE) * N,
      wid = len * (0.35 + 0.2 * r()),
      an = r() * 6.283,
      c = Math.cos(an),
      n = Math.sin(an),
      w = 0.35 + 0.4 * r();
    const R = Math.ceil(len);
    for (let y = -R; y <= R; y++)
      for (let x = -R; x <= R; x++) {
        const a = (x * c + y * n) / len,
          b = (y * c - x * n) / wid,
          q = a * a + b * b * (1 + 0.6 * a);
        if (q < 1)
          A[((((Math.floor(cy) + y) % N) + N) % N) * N + ((((Math.floor(cx) + x) % N) + N) % N)] +=
            w * (0.6 + 0.4 * (1 - q));
      }
  }
  const idx = Uint32Array.from({ length: N * N }, (_, i) => i).sort((a, b) => A[a] - A[b]);
  const out = new Uint8Array(N * N);
  for (let i = 0; i < idx.length; i++) out[idx[i]] = Math.floor((i / idx.length) * 256);
  return (pattern = { N, out });
}

function field(fit) {
  const nu = Math.ceil(fit.extU / CELL),
    nv = Math.ceil(fit.extV / CELL),
    F = new Float32Array(nu * nv * 4);
  const { X, Y, Z, extU, extV, range } = fit,
    u0 = -fit.rowU[3] * extU,
    v1 = fit.rowV[3] * extV,
    z0 = -fit.rowZ[3] * range;
  const world = (a, b) => [0, 1, 2].map((k) => X[k] * (u0 + a * extU) + Y[k] * (v1 - b * extV) + Z[k] * z0);
  const depth = (t) => clamp((-t - z0) / range, 0, 0.999);
  const O = P.OPENINGS.map((o) => {
    const k = o.size ?? 1;
    return {
      ...o,
      w: o.w * k,
      h: o.h * k,
      m: o.m * k,
      from: o.from ?? o.clear?.[0] ?? 1.2,
      open: o.open ?? 1 - (o.fleck ?? 0.15) * 0.8,
      R: Math.max(o.w, o.h) * k,
    };
  });
  const C = P.COVER;
  const st = 4,
    mu = Math.ceil(nu / st) + 1,
    mv = Math.ceil(nv / st) + 1,
    exit = new Float32Array(mu * mv).fill(NaN);
  const tFloor = (u, v, y) => (y - V[1] * v) / S[1];
  for (let j = 0; j < mv; j++)
    for (let i = 0; i < mu; i++) {
      const p = world((i * st) / nu, (j * st) / nv),
        u = dot(U, ...p),
        v = dot(V, ...p);
      let t = tFloor(u, v, 0.3),
        hit = false,
        last = t;
      for (let k = 0; k < 90; k++, t += 0.25) {
        const q = at(u, v, t);
        if (inside(q[0], q[1], q[2], 0)) {
          hit = true;
          last = t;
        } else if (hit) break;
      }
      if (hit) exit[j * mu + i] = last;
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const o4 = (j * nu + i) * 4;
      F[o4 + 2] = 1;
      const p = world((i + 0.5) / nu, (j + 0.5) / nv),
        u = dot(U, ...p),
        v = dot(V, ...p);
      const m = Math.round(j / st) * mu + Math.round(i / st),
        ex = exit[m];
      const dist = (o) => {
        const du = u - o.u0,
          dv = v - o.v0;
        return (Math.hypot((du * o.c + dv * o.s) / o.w, (dv * o.c - du * o.s) / o.h) - 1) * o.m;
      };
      let open = 0,
        gate = Infinity,
        shade = 0,
        over = 0,
        scr = -Infinity,
        keep = 0;
      for (const o of O) {
        if (Math.abs(u - o.u0) > o.R + 2.5 || Math.abs(v - o.v0) > o.R + 2.5) continue;
        let d = dist(o);
        const d0 = d;
        if (Math.abs(d) < 2) {
          const s = clamp(o.m, 0.3, 1),
            f = 1.6 / (0.5 + 0.5 * s),
            amp = 1.35 - 0.6 * (o.rim ?? 0.8);
          d += (o.rag || 0) * (fbm(u * 0.8 + 3.1, v * 0.8, 41, 3) - 0.5) * 3;
          d += Math.max(
            ((fbm(u * f + 11.3, v * f, 71, 3) - 0.5) * 0.9 + (noise(u * f * 3.1, v * f * 3.1 + 5, 72) - 0.5) * 0.35) *
              0.55 *
              s *
              amp,
            -0.25 * o.m,
          );
        }
        const e = G.edge,
          k = 1 - ss(-e, e, d);
        if (k > 0) {
          open = Math.max(open, k * o.open);
          gate = Math.min(gate, o.t0 + o.from);
          keep = Math.max(keep, k);
        }
        const r = o.collar ?? (o.rim ?? 0.8) * G.collar;
        if (r > 0) {
          const wd = (o.at[2] < -9 ? 0.5 : 0.3) + 1.3 * (o.rim ?? 0.8) * clamp(o.m + 0.5, 0.9, 1.2);
          const w = r * (1 - ss(wd * 0.65, wd + 0.6, d0));
          if (w > 0.01) {
            shade = Math.max(shade, w);
            scr = Math.max(scr, o.t0 + Math.max(o.from, 1.2));
          }
        }
      }
      for (const o of C) {
        if (Math.abs(u - o.u0) > Math.max(o.w, o.h) + 1 || Math.abs(v - o.v0) > Math.max(o.w, o.h) + 1) continue;
        const d = dist(o) + (noise(u * 1.3, v * 1.3, 33) - 0.5) * 0.5;
        if (d > 0.4) continue;
        const w = (o.k ?? 0.8) * clamp((0.4 - d) / 0.8, 0, 1);
        if (w > 0.01) {
          if (o.over) over = Math.max(over, w);
          else shade = Math.max(shade, w);
          scr = Math.max(scr, o.t0 + (o.from ?? 1.0));
        }
      }
      const has = ex === ex;
      shade = Math.max(shade * (1 - keep), over);
      if (open > 0) {
        F[o4] = depth(gate);
        F[o4 + 1] = open;
      }
      if (shade > 0) {
        F[o4 + 2] = depth(has ? Math.max(scr, ex - G.screenIn) : scr + 3);
        F[o4 + 3] = shade;
      }
    }
  return { nu, nv, F };
}

const CODE = /* wgsl */ `
struct GU { rect: vec4f, a: vec4f, b: vec4f };   // rect in fit uv; a: field size, tile repeats; b: mode, offset
@group(0) @binding(0) var<uniform> g: GU;
@group(0) @binding(1) var<storage, read> F: array<vec4f>;
@group(0) @binding(2) var pat: texture_2d<f32>;
@group(0) @binding(3) var smp: sampler;
fn cell(i: vec2i) -> vec4f { let n = vec2i(g.a.xy); let q = clamp(i, vec2i(0), n - 1); return F[q.y * n.x + q.x]; }
@fragment fn fs(i: FSOut) -> @builtin(frag_depth) f32 {
  let uv = g.rect.xy + i.uv * g.rect.zw;
  let f = uv * g.a.xy - 0.5; let c = vec2i(floor(f)); let w = f - floor(f);
  let A = cell(c); let B = cell(c + vec2i(1, 0)); let C = cell(c + vec2i(0, 1)); let D = cell(c + vec2i(1, 1));
  let k = mix(mix(A, B, w.x), mix(C, D, w.x), w.y);
  let rank = textureSampleLevel(pat, smp, uv * g.a.zw, 0.0).r;
  if (g.b.x < 0.5) {
    if (1.0 - rank >= k.y * 1.001) { return 0.0; }
    return max(max(A.x, B.x), max(C.x, D.x));
  }
  if (rank >= k.w * 1.001) { discard; }
  return min(min(min(A.z, B.z), min(C.z, D.z)) + g.b.y, 1.0);
}`;

export function makeGaps(Sh) {
  const d = Sh.d,
    fit = Sh.fit,
    t0 = performance.now();
  Sh.gaps?.dispose();
  const U_ = GPUTextureUsage,
    trash = [],
    keep = (x) => (trash.push(x), x);
  Sh.gapPipes ||= {
    gate: fullscreenPipeline(d, CODE, [], {
      label: 'sun-gaps',
      depthStencil: { format: FMT, depthWriteEnabled: true, depthCompare: 'always' },
    }),
    screen: fullscreenPipeline(d, CODE, [], {
      label: 'sun-screen',
      depthStencil: { format: FMT, depthWriteEnabled: true, depthCompare: 'less-equal' },
    }),
  };
  const { nu, nv, F } = field(fit),
    pat = leafPattern();
  const fb = keep(buffer(d, F, GPUBufferUsage.STORAGE));
  const pt = keep(tex(d, pat.N, pat.N, 'r8unorm', U_.TEXTURE_BINDING | U_.COPY_DST));
  d.queue.writeTexture({ texture: pt }, pat.out, { bytesPerRow: pat.N }, [pat.N, pat.N]);
  const pv = pt.createView(),
    smp = d.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear' });
  const later = [],
    tmp = [],
    all = [0, 0, 1, 1];
  const vals = (rect, mode, off) =>
    new Float32Array([...rect, nu, nv, fit.extU / TILE, fit.extV / TILE, mode, off, 0, 0]);
  const bind = (pipe, ub) =>
    d.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: ub } },
        { binding: 1, resource: { buffer: fb } },
        { binding: 2, resource: pv },
        { binding: 3, resource: smp },
      ],
    });
  const draw = (enc, pipe, bg, view, clear, cv) => {
    const p = enc.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: {
        view,
        depthClearValue: cv,
        depthLoadOp: clear ? 'clear' : 'load',
        depthStoreOp: 'store',
      },
    });
    p.setPipeline(pipe);
    p.setBindGroup(0, bg);
    p.draw(3);
    p.end();
  };
  const run = (enc, pipe, view, rect, mode, off, clear, cv = 0) => {
    const ub = buffer(d, vals(rect, mode, off), GPUBufferUsage.UNIFORM);
    later.push(ub);
    draw(enc, pipe, bind(pipe, ub), view, clear, cv);
  };
  const sum = new Int32Array((nu + 1) * (nv + 1));
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++)
      sum[(j + 1) * (nu + 1) + i + 1] =
        (F[(j * nu + i) * 4 + 1] > 0 ? 1 : 0) +
        sum[j * (nu + 1) + i + 1] +
        sum[(j + 1) * (nu + 1) + i] -
        sum[j * (nu + 1) + i];
  let mover = null;
  const api = {
    ms: 0,
    gate(enc, w, h, rect = all, view = null) {
      view ||= api.target(w, h, true);
      run(enc, Sh.gapPipes.gate, view, rect, 0, 0, true);
      return view;
    },
    follow(enc, rect, view) {
      if (!mover) {
        const ub = keep(d.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
        mover = { ub, bg: bind(Sh.gapPipes.gate, ub) };
      }
      d.queue.writeBuffer(mover.ub, 0, vals(rect, 0, 0));
      draw(enc, Sh.gapPipes.gate, mover.bg, view, true, 0);
    },
    screen(enc, view, rect = all, off = 0, clear = false) {
      run(enc, Sh.gapPipes.screen, view, rect, 1, off, clear, 1);
    },
    target(w, h, held = false) {
      const t = tex(d, w, h, FMT, U_.RENDER_ATTACHMENT | U_.TEXTURE_BINDING, { label: 'sun-gate' });
      (held ? trash : tmp).push(t);
      if (held) api.held = t;
      return t.createView();
    },
    any(a0, b0, a1, b1) {
      const i0 = clamp(Math.floor(a0 * nu) - 1, 0, nu),
        i1 = clamp(Math.ceil(a1 * nu) + 1, 0, nu),
        j0 = clamp(Math.floor(b0 * nv) - 1, 0, nv),
        j1 = clamp(Math.ceil(b1 * nv) + 1, 0, nv),
        n = nu + 1;
      return sum[j1 * n + i1] - sum[j0 * n + i1] - sum[j1 * n + i0] + sum[j0 * n + i0] > 0;
    },
    trim() {
      for (const x of [...tmp, ...later]) x.destroy();
      tmp.length = later.length = 0;
    },
    dispose() {
      api.trim();
      for (const x of trash) x.destroy();
      trash.length = 0;
    },
  };
  api.ms = Math.round(performance.now() - t0);
  return (Sh.gaps = api);
}
