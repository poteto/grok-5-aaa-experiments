import { shader } from '../../engine/gpu.js';

const MIPS = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<storage, read> tiles: array<u32>;
@group(0) @binding(2) var m1: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var m2: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var m3: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var m4: texture_storage_2d<rgba16float, write>;
var<workgroup> S: array<vec4f, 256>;
fn h16(v: vec4f) -> vec4f { return vec4f(unpack2x16float(pack2x16float(v.xy)), unpack2x16float(pack2x16float(v.zw))); }
fn box(i: u32, w: u32) -> vec4f { return 0.25 * (S[i] + S[i + 1u] + S[i + w] + S[i + w + 1u]); }
@compute @workgroup_size(16, 16) fn mips(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_id) l: vec3u) {
  let J = tiles[wg.x]; let t = vec2u(J & 0xffffu, J >> 16u);
  let p = t * 16u + l.xy; let c = p * 2u;
  var v = 0.25 * (textureLoad(src, c, 0) + textureLoad(src, c + vec2u(1, 0), 0) + textureLoad(src, c + vec2u(0, 1), 0) + textureLoad(src, c + vec2u(1, 1), 0));
  textureStore(m1, p, v); S[l.y * 16u + l.x] = h16(v);
  workgroupBarrier();
  let a8 = all(l.xy < vec2u(8u)); if (a8) { v = box(l.y * 32u + l.x * 2u, 16u); textureStore(m2, t * 8u + l.xy, v); }
  workgroupBarrier(); if (a8) { S[l.y * 8u + l.x] = h16(v); } workgroupBarrier();
  let a4 = all(l.xy < vec2u(4u)); if (a4) { v = box(l.y * 16u + l.x * 2u, 8u); textureStore(m3, t * 4u + l.xy, v); }
  workgroupBarrier(); if (a4) { S[l.y * 4u + l.x] = h16(v); } workgroupBarrier();
  if (all(l.xy < vec2u(2u))) { textureStore(m4, t * 2u + l.xy, box(l.y * 8u + l.x * 2u, 4u)); }
}`;
const MIP5 = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<storage, read> tiles: array<u32>;
@group(0) @binding(2) var m5: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(64) fn mip5(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= arrayLength(&tiles)) { return; }
  let J = tiles[g.x]; if (J == 0xffffffffu) { return; }
  let t = vec2u(J & 0xffffu, J >> 16u); let c = t * 2u;
  textureStore(m5, t, 0.25 * (textureLoad(src, c, 0) + textureLoad(src, c + vec2u(1, 0), 0) + textureLoad(src, c + vec2u(0, 1), 0) + textureLoad(src, c + vec2u(1, 1), 0)));
}`;

let pending = null;
export function fieldHook(code) {
  if (!pending) return code;
  const p = pending;
  pending = null;
  p.seen = code;
  p.out = p.fn(code);
  return p.out || code;
}
function late(device, code, label, fn) {
  const p = (pending = { fn, seen: null, out: null });
  try {
    const m = shader(device, code, label);
    return p.out ? { m, src: p.seen } : null;
  } finally {
    pending = null;
  }
}
const KNOWN_F = ['1.6 + 12.5 * pow((f32(q) + 0.5) / 48.0, 0.85)', '// bindings stay live for the automatic layout'],
  KNOWN_L = ['let an = f32(k) * 0.6283 + 0.2;'];

function quarterFilt(src) {
  const a = 'let J = jobs[wg.x >> 4u].x; let s = wg.x & 15u;';
  const b = 'let c = vec2i(vec2u(J & 0xffffu, J >> 16u) * 32u + vec2u(s & 3u, s >> 2u) * 8u + l.xy);';
  if (!src.includes(a) || !src.includes(b)) return null;
  return src
    .replace(a, 'let J = jobs[wg.x >> 2u].x; let s = (J >> 24u); let s2 = wg.x & 3u;')
    .replace(
      b,
      'let c = vec2i(vec2u(J & 0xfffu, (J >> 12u) & 0xfffu) * 32u + vec2u(s & 1u, s >> 1u) * 16u + vec2u(s2 & 1u, s2 >> 1u) * 8u + l.xy);',
    );
}
function tileLight(src) {
  const a = 'let c = vec2i(g.xy) + vec2i(U[1].xy);',
    e = 'fn light(@builtin(global_invocation_id) g: vec3u)';
  if (!src.includes(a) || !src.includes(e) || /@binding\(5\)/.test(src)) return null;
  return (
    '@group(0) @binding(5) var<storage, read> perfTiles: array<u32>;\n' +
    src
      .replace(
        e,
        'fn light(@builtin(global_invocation_id) g: vec3u, @builtin(workgroup_id) pwg: vec3u, @builtin(local_invocation_id) pl: vec3u)',
      )
      .replace(
        a,
        'let J = perfTiles[pwg.x >> 4u]; let s = pwg.x & 15u; let c = vec2i(vec2u(J & 0xffffu, J >> 16u) * 32u + vec2u(s & 3u, s >> 2u) * 8u + pl.xy);',
      )
  );
}

export function incrementalField(device, out, K) {
  const { cache, sun, A, B, C, view, smp, pR, bgR, jobs, jd, jf, state, used, fbind } = K;
  const { nx, nz, tnx, tnz } = cache,
    NT = tnx * tnz;
  const bail = () => {
    K.wake?.();
    return out;
  };
  if (nx !== tnx * 32 || nz !== tnz * 32 || tnx > 4095 || tnz > 4095 || NT * 16 > 65535) return bail();
  const FC = late(device, K.FILT, 'field_filt', quarterFilt),
    LC = FC && late(device, K.LIGHT, 'field_light', tileLight);
  if (!FC || !LC) return bail();
  const pipe = (code, e, l) =>
    device.createComputePipeline({
      layout: 'auto',
      compute: { module: typeof code === 'string' ? shader(device, code, l) : code, entryPoint: e },
    });
  const Q = KNOWN_F.some((k) => FC.src.includes(k)) ? 1 : 2;
  const bg = (p, res) =>
    device.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: res.map((r, i) => ({ binding: i, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
    });
  const list = (n) => {
    const m = Math.ceil(n / 64) * 64;
    return {
      d: new Uint32Array(m),
      b: device.createBuffer({ size: m * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }),
      n: 0,
    };
  };
  const send = (L) => {
    const m = Math.ceil(L.n / 64) * 64;
    L.d.fill(0xffffffff, L.n, m);
    device.queue.writeBuffer(L.b, 0, L.d, 0, m);
  };
  const LA = list(NT),
    LB = list(NT);
  const fb = device.createBuffer({ size: NT * 64, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }),
    fd = new Uint32Array(NT * 16);
  const pM = pipe(MIPS, 'mips', 'perfFieldMips'),
    p5 = pipe(MIP5, 'mip5', 'perfFieldMip5');
  const pF = pipe(FC.m, 'filt'),
    pL = pipe(LC.m, 'light');
  const ub = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const gF = bg(pF, fbind(fb)),
    gL = bg(pL, [view(A), smp, view(B, 0, 1), view(C, 0, 1), ub, LB.b]);
  const chain = (t, L) => [
    bg(pM, [view(t, 0, 1), L.b, view(t, 1, 1), view(t, 2, 1), view(t, 3, 1), view(t, 4, 1)]),
    bg(p5, [view(t, 4, 1), L.b, view(t, 5, 1)]),
  ];
  const cA = chain(A, LA),
    cB = chain(B, LB),
    cC = chain(C, LB);
  const mips = (pass, chs, n) => {
    pass.setPipeline(pM);
    for (const c of chs) {
      pass.setBindGroup(0, c[0]);
      pass.dispatchWorkgroups(n);
    }
    pass.setPipeline(p5);
    for (const c of chs) {
      pass.setBindGroup(0, c[1]);
      pass.dispatchWorkgroups(Math.ceil(n / 64));
    }
  };
  const hl = Math.hypot(sun[0], sun[2]) || 1,
    dx = sun[0] / hl,
    dz = sun[2] / hl,
    reach = 0.5 / cache.cell;
  const span = (s) => Math.min(3, Math.ceil((14 + Math.max(64, reach * Math.max(0, s) + 16)) / 32));
  const full = [
      [-3, 3],
      [-3, 3],
    ],
    tight = [
      [-span(dx), span(-dx)],
      [-span(dz), span(-dz)],
    ];
  const mark = new Int32Array(NT).fill(-1),
    qmark = new Int32Array(NT * 4).fill(-1);
  let stamp = 0,
    first = true;
  const base = out.update;
  out.perf = { on: true, tight: true, step: 0.0004 };
  if (!KNOWN_L.some((k) => LC.src.includes(k))) out.perf.tight = false;
  const steps = new Int32Array(NT),
    sa = new Int32Array(NT).fill(-1),
    sb = new Int32Array(NT);
  let sd = cache.data;
  (globalThis.__perfFields ||= []).push(out.perf);
  out.update = (enc, t) => {
    if (!out.perf.on) {
      K.wake?.();
      first = false;
      return base(enc, t);
    }
    let n = 0,
      nf = 0;
    LA.n = LB.n = 0;
    stamp++;
    const [[xa, xb], [za, zb]] = out.perf.tight ? tight : full;
    for (const ti of used) {
      let [a, b, f] = cache.seek(ti, t);
      if (a !== b && out.perf.step > 0) {
        let n2 = steps[ti];
        if (sa[ti] !== a || sb[ti] !== b || sd !== cache.data) {
          if (sd !== cache.data) {
            sd = cache.data;
            sa.fill(-1);
          }
          const D = cache.data;
          let mx = 0,
            mc = 0;
          for (let i = 0, p = a * 1024, q = b * 1024; i < 1024; i++) {
            const u = D[p + i],
              v = D[q + i];
            if (u === v) continue;
            const d = Math.abs(((u << 16) >> 16) - ((v << 16) >> 16));
            if (d > mx) mx = d;
            const c = Math.max(Math.abs(((u >>> 16) & 255) - ((v >>> 16) & 255)), Math.abs((u >>> 24) - (v >>> 24)));
            if (c > mc) mc = c;
          }
          n2 = steps[ti] = Math.min(512, Math.max(1, Math.ceil(Math.max(mx / 20000 / out.perf.step, mc / 6))));
          sa[ti] = a;
          sb[ti] = b;
        }
        if (n2 < 512) f = Math.round(f * n2) / n2;
      }
      const key = a === b ? a : a * 1e6 + b + Math.round(f * 512) / 1024 + 1e12;
      if (state[ti] === key) continue;
      state[ti] = key;
      const tx = ti % tnx,
        tz = (ti / tnx) | 0;
      jd[n * 4] = tx | (tz << 16);
      jd[n * 4 + 1] = a;
      jd[n * 4 + 2] = b;
      jf[n * 4 + 3] = f;
      n++;
      for (let qz = tz * 2 - Q; qz <= tz * 2 + 1 + Q; qz++)
        for (let qx = tx * 2 - Q; qx <= tx * 2 + 1 + Q; qx++) {
          if (qx < 0 || qz < 0 || qx >= tnx * 2 || qz >= tnz * 2) continue;
          const q = qz * tnx * 2 + qx;
          if (qmark[q] === stamp) continue;
          qmark[q] = stamp;
          const X = qx >> 1,
            Z = qz >> 1;
          fd[nf++ * 4] = (X | (Z << 12) | (((qx & 1) | ((qz & 1) << 1)) << 24)) >>> 0;
          const k = Z * tnx + X;
          if (mark[k] !== stamp) {
            mark[k] = stamp;
            LA.d[LA.n++] = X | (Z << 16);
          }
        }
      for (let Z = Math.max(0, tz + za); Z <= Math.min(tnz - 1, tz + zb); Z++)
        for (let X = Math.max(0, tx + xa); X <= Math.min(tnx - 1, tx + xb); X++) {
          const k = Z * tnx + X;
          if (lmark[k] !== stamp) {
            lmark[k] = stamp;
            LB.d[LB.n++] = X | (Z << 16);
          }
        }
    }
    out.last = n;
    if (first) {
      first = false;
      LA.n = LB.n = 0;
      for (let k = 0; k < NT; k++) LA.d[LA.n++] = LB.d[LB.n++] = (k % tnx) | (((k / tnx) | 0) << 16);
    } else if (!n) return;
    if (n) {
      device.queue.writeBuffer(jobs, 0, jd, 0, n * 4);
      device.queue.writeBuffer(fb, 0, fd, 0, nf * 4);
    }
    send(LA);
    send(LB);
    device.queue.writeBuffer(ub, 0, new Float32Array([sun[0], sun[1], sun[2], cache.cell, 0, 0, out.rise, 0]));
    const pass = enc.beginComputePass();
    if (n) {
      pass.setPipeline(pR);
      pass.setBindGroup(0, bgR);
      pass.dispatchWorkgroups(n * 16);
      pass.setPipeline(pF);
      pass.setBindGroup(0, gF);
      pass.dispatchWorkgroups(nf * 4);
    }
    mips(pass, [cA], LA.n);
    pass.setPipeline(pL);
    pass.setBindGroup(0, gL);
    pass.dispatchWorkgroups(LB.n * 16);
    mips(pass, [cB, cC], LB.n);
    pass.end();
  };
  const lmark = new Int32Array(NT).fill(-1);
  return out;
}
