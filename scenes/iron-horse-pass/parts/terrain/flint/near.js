import { mkBuf, fitOrtho, drawDepth, basis } from './gpu.js';
export const NEAR = { near: 1, level: 1.0, key: 0.5, occl: 0.5, form: 0.3, resp: 0.4, fill: 1.0, sat: 0.92 };
export const NEAR_KNOBS = { near: 1, nlevel: 1, nkey: 1, noccl: 1, nform: 1, nresp: 1, nfill: 1, look: 1 };
export const FAR = { near: 1, level: 1.0, key: 0.7, occl: 0.8, form: 0.15, resp: 0.4, fill: 1.0, sat: 0.8 };
export const FAR_RADII = [1.0, 3.5, 12, 60];
const nz = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export function facing(pieces, sun, eye) {
  const all = [0, 0, 0],
    sh = [0, 0, 0];
  let ns = 0,
    na = 0;
  for (const P of pieces) {
    const p = P.pos,
      N = P.nrm;
    if (!N) continue;
    const st = Math.max(1, Math.floor(p.length / 3 / 20000)) * 3;
    for (let i = 0; i < p.length; i += st) {
      const q = [N[i], N[i + 1], N[i + 2]];
      if (q[1] < -0.3 || q[1] > 0.8) continue;
      if (eye && dot(q, nz([eye[0] - p[i], eye[1] - p[i + 1], eye[2] - p[i + 2]])) < 0.1) continue;
      all[0] += q[0];
      all[2] += q[2];
      na++;
      if (dot(q, sun) < 0.1) {
        sh[0] += q[0];
        sh[2] += q[2];
        ns++;
      }
    }
  }
  const A = na && Math.hypot(all[0], all[2]) > 1e-3 ? nz(all) : [0, 0, 1];
  return { all: A, shade: ns > 5 && Math.hypot(sh[0], sh[2]) > ns * 0.2 ? nz(sh) : A };
}
export function skyKey(F, sun, view) {
  const f = view ? nz([view[0], 0, view[2]]) : [-F.all[0], 0, -F.all[2]],
    n = F.shade,
    s = nz([sun[0], 0, sun[2]]);
  let best = n,
    bs = -1e9;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2,
      h = [Math.cos(a), 0, Math.sin(a)],
      g = dot(h, n),
      c = dot(h, f);
    const sc = -4 * (g - 0.3) ** 2 - 1.5 * c * c - 0.4 * dot(h, s) - (c > 0.6 ? 1 : 0);
    if (sc > bs) {
      bs = sc;
      best = h;
    }
  }
  return nz([best[0], 0.8, best[2]]);
}
const OCT = `fn nOct(w: u32) -> vec3f { let e = unpack2x16snorm(w); var n = vec3f(e.x, e.y, 1.0 - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.0); n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0); return normalize(n); }`;
const ACC = (W) => `
struct NU { m: mat4x4f, dir: vec4f, k: vec4f, r: vec4f, n: vec4u };
@group(0) @binding(0) var<uniform> u: NU;
@group(0) @binding(1) var<storage, read> vb: array<u32>;
@group(0) @binding(2) var<storage, read_write> acc: array<vec4f>;
@group(0) @binding(3) var dm: texture_depth_2d;
${OCT}
fn fall(t: f32, r: f32) -> f32 { return smoothstep(0.15 * r, 1.25 * r, t); }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x + g.y * 65535u * 64u; if (i >= u.n.x) { return; }
  let o = i * ${W}u; let n = nOct(vb[o + 3u]); let d = u.dir.xyz; let c = dot(n, d);
  let isKey = u.n.y == 1u;
  if (c < select(0.06, -0.2, isKey)) { return; }
  let p = vec3f(bitcast<f32>(vb[o]), bitcast<f32>(vb[o + 1u]), bitcast<f32>(vb[o + 2u])) + n * u.k.x;
  let q = u.m * vec4f(p, 1.0); let N = vec2f(textureDimensions(dm));
  let uv = vec2f(q.x * 0.5 + 0.5, 0.5 - q.y * 0.5) * N;
  let cc = max(c, 0.15); let slope = u.k.y * min(4.0, sqrt(max(1.0 - cc * cc, 0.0)) / cc);
  var cv = vec3f(0.0); var vis = 0.0;
  for (var t = 0; t < 4; t++) {
    let e = clamp(vec2i(uv + vec2f(f32(t & 1), f32(t >> 1)) - 0.5), vec2i(0), vec2i(N) - 1);
    let dist = (q.z - textureLoad(dm, e, 0)) * u.dir.w - slope;
    if (dist > 0.0) { cv += vec3f(fall(dist, u.r.x), fall(dist, u.r.y), fall(dist, u.r.z)); vis += 0.35 * smoothstep(u.r.z, u.r.w, dist); }
    else { cv += vec3f(1.0); vis += 1.0; }
  }
  cv *= 0.25; vis *= 0.25;
  if (isKey) { acc[i * 3u + 1u].z += vis * u.k.w; return; }
  let cw = 0.3 + 0.7 * c;
  acc[i * 3u] += vec4f(cv * cw, cw);
  acc[i * 3u + 1u] += vec4f(c * vis * u.k.z, c, 0.0, 0.0);
  acc[i * 3u + 2u] += vec4f(d * (c * vis * u.k.z + 0.1 * c * cv.y * cv.z), 0.0);
}`;
const FIN = (W) => `
@group(0) @binding(0) var<uniform> u: vec4u;
@group(0) @binding(1) var<storage, read> vb: array<u32>;
@group(0) @binding(2) var<storage, read> acc: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> res: array<vec2u>;
${OCT}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x + g.y * 65535u * 64u; if (i >= u.x) { return; }
  let n = nOct(vb[i * ${W}u + 3u]); let a = acc[i * 3u]; let b = acc[i * 3u + 1u];
  let cv = select(vec3f(1.0), a.xyz / max(a.w, 1e-4), a.w > 0.0);
  let sky = select(1.0, b.x / max(b.y, 1e-4), b.y > 0.0);
  let bt = normalize(acc[i * 3u + 2u].xyz / max(b.y, 1e-3) + n * 0.06);
  res[i] = vec2u(pack4x8unorm(vec4f(cv, saturate(sky * 0.5))), pack4x8unorm(vec4f(bt * 0.5 + 0.5, saturate(b.z))));
}`;
const pipes = new WeakMap();
export function prepareNear(d, stride) {
  let P = pipes.get(d);
  if (!P) {
    const W = stride / 4,
      mk = (code) =>
        d.createComputePipelineAsync({
          label: 'flint-near',
          layout: 'auto',
          compute: { module: d.createShaderModule({ code }), entryPoint: 'main' },
        });
    pipes.set(d, (P = Promise.all([mk(ACC(W)), mk(FIN(W))]).then(([acc, fin]) => ({ acc, fin }))));
    P.catch(() => {});
  }
  return P;
}
export const nearBuffer = (d, count) => d.createBuffer({ size: Math.max(16, count * 8), usage: 128 | 32 });
export async function bakeNear(d, targets, casters, box, deep, stride, key, F, o = {}) {
  const P = await prepareNear(d, stride);
  const K = o.dirs || 48,
    NK = 12,
    N = o.res || 1024,
    R = o.radii || [0.3, 1.2, 5, 24],
    trash = [];
  const tex = d.createTexture({ size: [N, N], format: 'depth32float', usage: 16 | 4 }),
    view = tex.createView();
  const accs = targets.map((t) => d.createBuffer({ size: t.count * 48, usage: 128 }));
  const disp = (p, n) => {
    const g = Math.ceil(n / 64);
    p.dispatchWorkgroups(Math.min(g, 65535), Math.ceil(g / 65535));
  };
  const dirs = [];
  for (let i = 0; i < K; i++) {
    const y = 1 - (2 * (i + 0.5)) / K,
      r = Math.sqrt(1 - y * y),
      a = i * 2.39996323;
    dirs.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  const skyL = (v) => sm(-0.2, 0.25, v[1]) * (0.5 + 0.8 * Math.max(0, v[1]));
  const ref = nz([F.all[0], 0.5, F.all[2]]);
  let rs = 0,
    rw = 0;
  for (const v of dirs) {
    const w = Math.max(0, dot(v, ref));
    rs += w * skyL(v);
    rw += w;
  }
  const norm = rw / Math.max(rs, 1e-3);
  const B = basis(key),
    keys = [];
  for (let i = 0; i < NK; i++) {
    const r = 0.6 * Math.sqrt((i + 0.5) / NK),
      a = i * 2.39996323;
    keys.push(nz(key.map((v, c) => v + r * (Math.cos(a) * B.x[c] + Math.sin(a) * B.y[c]))));
  }
  let enc = d.createCommandEncoder(),
    cnt = 0;
  const pass = (L, isKey) => {
    const M = fitOrtho(L, [box], deep, N);
    drawDepth(d, enc, view, M.m, casters, stride, trash);
    const p = enc.beginComputePass();
    p.setPipeline(P.acc);
    targets.forEach((t, i) => {
      const u = new ArrayBuffer(128),
        f = new Float32Array(u),
        ui = new Uint32Array(u);
      f.set(M.m, 0);
      f.set([...L, M.range, Math.max(M.ts * 1.5, 0.02), M.ts, skyL(L) * norm, 1 / NK, ...R], 16);
      ui[28] = t.count;
      ui[29] = isKey;
      const ub = mkBuf(d, new Uint8Array(u), 64);
      trash.push(ub);
      p.setBindGroup(
        0,
        d.createBindGroup({
          layout: P.acc.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: ub } },
            { binding: 1, resource: { buffer: t.vb } },
            { binding: 2, resource: { buffer: accs[i] } },
            { binding: 3, resource: view },
          ],
        }),
      );
      disp(p, t.count);
    });
    p.end();
    if (++cnt % 16 === 0) {
      d.queue.submit([enc.finish()]);
      enc = d.createCommandEncoder();
    }
  };
  for (const v of dirs) pass(v, 0);
  for (const v of keys) pass(v, 1);
  const p = enc.beginComputePass();
  p.setPipeline(P.fin);
  targets.forEach((t, i) => {
    const ub = mkBuf(d, new Uint32Array([t.count, 0, 0, 0]), 64);
    trash.push(ub);
    p.setBindGroup(
      0,
      d.createBindGroup({
        layout: P.fin.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: ub } },
          { binding: 1, resource: { buffer: t.vb } },
          { binding: 2, resource: { buffer: accs[i] } },
          { binding: 3, resource: { buffer: t.out } },
        ],
      }),
    );
    disp(p, t.count);
  });
  p.end();
  d.queue.submit([enc.finish()]);
  d.queue.onSubmittedWorkDone().then(() => {
    tex.destroy();
    for (const b of [...trash, ...accs]) b.destroy();
  });
}
export const nearOf = (s, far) => ({
  ...(far ? FAR : NEAR),
  ...(s.skyLight && typeof s.skyLight === 'object' ? s.skyLight : {}),
});
export function nearParams(s, key, L = nearOf(s)) {
  return [L.near, L.level, L.key, L.occl, L.form, L.resp, 0, L.fill, ...key, L.sat];
}
export const NEAR_WGSL = `
fn flNear(amb: vec3f, A: vec4f, B: vec4f, gn: vec3f, n: vec3f, cav: f32) -> vec4f {
  let bt = flSafe(B.xyz * 2.0 - 1.0, gn); let K = fu.g.xyz;
  let ck = fu.e.w * fh.k5.w; let fk = fu.f.x * fh.k6.x; let rk = fu.f.y * fh.k6.y; let kk = fu.e.z * fh.k5.z;
  let cc = saturate((A.xyz - vec3f(0.45, 0.4, 0.3)) / vec3f(0.5, 0.55, 0.6));
  let oc = clamp(mix(1.0, (0.55 + 0.55 * cc.x) * (0.7 + 0.38 * cc.y) * (0.75 + 0.33 * cc.z), ck), 0.4, 1.5);
  let open = clamp(A.w * 2.0, 0.0, 1.6);
  let m = flSafe(mix(gn, n, 0.5) + bt * 0.3, n);
  let up = saturate(m.y * 0.85 + 0.42);
  let form = clamp(mix(1.0, (0.55 + 0.5 * open) * (0.6 + 1.9 * up * up), fk), 0.5, 1.8);
  let src = normalize(bt + K * 0.6 + vec3f(0.0, 0.3, 0.0));
  let resp = clamp(1.0 + dot(n - gn, src) * rk / max(dot(gn, src), 0.5), 0.6, 1.6);
  let kl = saturate((dot(n, K) + 0.2) / 1.2);
  let key = mix(B.w, 0.6, 0.25) * kl * (0.4 + 0.6 * kl);
  let lum = flLum(amb);
  let tint = amb / max(lum, 1e-5);
  let skyC = mix(vec3f(1.0), tint, fu.g.w);
  let keyC = mix(skyC, vec3f(1.04, 1.0, 0.95), 0.5);
  let base = (1.0 - 0.3 * min(kk, 1.5)) * form * resp;
  let c = (skyC * base + keyC * (key * kk * (0.6 + 0.4 * cav))) * (lum * oc * fu.e.y * fh.k5.y);
  return vec4f(c, fu.f.w * fh.k6.z * oc * mix(1.0, resp, 0.5));
}
`;
