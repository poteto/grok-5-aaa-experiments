import { makeEmitters, lum } from './emit.js';
import { layout, f5, v3, MAXK } from './field.js';

let made = 0;
const mk = (d, x, u = 128) => {
  const n = typeof x === 'number' ? x : x.byteLength,
    b = d.createBuffer({ size: Math.max(16, Math.ceil(n / 16) * 16), usage: u | 12, label: 'gi-fire' });
  made += b.size;
  if (typeof x !== 'number' && n >= 4) d.queue.writeBuffer(b, 0, x.buffer, x.byteOffset, n & ~3);
  return b;
};
async function pipe(d, code, label) {
  const m = d.createShaderModule({ code, label: 'gi-fire-' + label });
  const err = (await m.getCompilationInfo()).messages.filter((x) => x.type === 'error');
  if (err.length)
    throw new Error(
      label +
        ': ' +
        err
          .slice(0, 4)
          .map((x) => `${x.lineNum}: ${x.message} | ${code.split('\n')[x.lineNum - 1]}`)
          .join('\n'),
    );
  const p = await d.createComputePipelineAsync({ layout: 'auto', compute: { module: m, entryPoint: 'main' } });
  return {
    p,
    bind: (r) =>
      d.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: r.map((x, i) => ({ binding: i, resource: x instanceof GPUBuffer ? { buffer: x } : x })),
      }),
    g: null,
  };
}

export const LEVELS = [
  { q: 0, near: [4, 4, 4], far: 0, k: 4 },
  { q: 0.5, near: [3, 3, 3], far: [6, 8, 6], k: 8 },
  { q: 1, near: [2, 3, 2], far: [6, 6, 6], k: 16 },
];

export function resources(d, H, D) {
  const Y = layout(H);
  const tex = d.createTexture({
    size: Y.size,
    dimension: '3d',
    format: 'rgba16float',
    usage: 4 | 8 | 2 | 1,
    label: 'gi-fire-field',
  });
  const ub = d.createBuffer({ size: 16 * 92, usage: 64 | 8, label: 'gi-fire-u' });
  const smp = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const U = new Float32Array(368);
  for (let a = 0; a < 16; a++)
    U.set([D.anchors[a * 4], D.anchors[a * 4 + 1], D.anchors[a * 4 + 2], H.aw[a]], 48 + a * 4);
  d.queue.writeBuffer(ub, 0, U);
  const dt = d.createTexture({ size: [H.dres, H.dres, H.K], format: 'r16float', usage: 6, label: 'gi-fire-depth' });
  d.queue.writeTexture({ texture: dt }, D.depth, { bytesPerRow: H.dres * 2, rowsPerImage: H.dres }, [
    H.dres,
    H.dres,
    H.K,
  ]);
  return { tex, view: tex.createView(), ub, smp, Y, U, dt, dview: dt.createView({ dimension: '2d-array' }) };
}

export async function makeSolver(d, D, L, R) {
  made = 0;
  const H = D.H,
    K = H.K,
    NG = H.NG,
    A = D.anchors;
  let E = makeEmitters(H.F, D.em, L, A, H.grp);
  const maxE = E.maxCount(LEVELS[2].near),
    BG = H.bgrid;
  const emB = [mk(d, maxE * 32), mk(d, maxE * 32)],
    clB = mk(d, K * 32);
  const emC = [new Float32Array(maxE * 8), new Float32Array(maxE * 8)],
    clC = new Float32Array(K * 8),
    grC = new Float32Array(64),
    cen = [0, 0, 0, 0];
  const nb = BG.n[0] * BG.n[1] * BG.n[2];
  const btB = mk(d, D.bounce),
    boB = mk(d, nb * 16);
  const pBw = pipe(
    d,
    `struct P { n: vec4u, m: vec4f, g: array<vec4f, 14> }; @group(0) @binding(0) var<uniform> P_: P;
@group(0) @binding(1) var<storage, read> T: array<u32>; @group(0) @binding(2) var<storage, read_write> O: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) { let i = gid.x; if (i >= ${nb}u) { return; } var s = vec3f(0);
  for (var g = 0u; g < ${NG}u; g++) { let t = unpack4x8unorm(T[i * ${NG}u + g]).rgb; s += t * t * P_.g[g].rgb; }
  O[i] = vec4f(s * P_.m.x, 0); }`,
    'bounce',
  );
  const grids = await Promise.all(
    [0, 1].map(async (gi) => {
      const G = H.grids[gi],
        act = D['act' + gi],
        vis = D['vis' + gi],
        n = act.length;
      const actB = mk(d, act),
        visB = mk(d, vis),
        refB = mk(d, n * 16),
        pu = mk(d, 256, 64);
      const code = (mode) => /* wgsl */ `
struct P { n: vec4u, m: vec4f, g: array<vec4f, 14> }; @group(0) @binding(0) var<uniform> P_: P;
@group(0) @binding(1) var<storage, read> EM: array<vec4f>;
@group(0) @binding(2) var<storage, read> ACT: array<u32>;
@group(0) @binding(3) var<storage, read> VIS: array<u32>;
@group(0) @binding(4) var<storage, read> BO: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> REF: array<vec4f>;
${mode ? '' : '@group(0) @binding(6) var OUT: texture_storage_3d<rgba16float, write>;'}
var<workgroup> sh: array<vec4f, 128>;
fn gfLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
//
fn gfUp(l: vec3f) -> f32 { return mix(1.0, P_.m.x, smoothstep(0.0, 0.8, -l.y)) * mix(1.0, P_.g[0].x, smoothstep(0.0, 0.8, l.y)); }
//
fn gfToneK(E: f32) -> f32 { let x = max(E - P_.m.y, 0.0); return select(1.0, (P_.m.y + x / (1.0 + x * P_.m.z)) / max(E, 1e-6), E > P_.m.y); }
fn bounce(p: vec3f) -> vec3f { let N = vec3i(${BG.n.join(',')}); let q = clamp((p - ${v3(BG.lo)}) / ${f5(BG.cell)} - 0.5, vec3f(0), vec3f(N - 1) - 0.001); let b = vec3i(q); let fr = q - vec3f(b); var s = vec3f(0);
  for (var j = 0; j < 8; j++) { let o = vec3i(j & 1, (j >> 1) & 1, j >> 2); let w = select(1.0 - fr, fr, o == vec3i(1)); let c = b + o; s += BO[c.x + N.x * (c.y + N.y * c.z)].rgb * (w.x * w.y * w.z); } return s; }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u, @builtin(local_invocation_index) li: u32) {
  let i = min(gid.x, ${n - 1}u); let id = ACT[i]; let N = vec3u(${G.n.join('u,')}u); let c = vec3u(id % N.x, (id / N.x) % N.y, id / (N.x * N.y));
  let p = ${v3(G.lo)} + (vec3f(c) + 0.5) * ${f5(G.cell)};
  var vv: array<vec4f, ${K / 4}>; for (var k = 0u; k < ${K / 4}u; k++) { vv[k] = unpack4x8unorm(VIS[i * ${K / 4}u + k]); }
  var F = vec3f(0); var V = vec3f(0); var un = 0.0; var sw = 0.0; let ne = P_.n.x;
  for (var b = 0u; b < ne; b += 64u) {
    workgroupBarrier(); let e0 = min(b + li, ne - 1u); sh[li * 2u] = EM[e0 * 2u]; sh[li * 2u + 1u] = EM[e0 * 2u + 1u]; workgroupBarrier();
    let m = min(64u, ne - b);
    for (var e = 0u; e < m; e++) { let a4 = sh[e * 2u]; let I = sh[e * 2u + 1u]; let dv = a4.xyz - p; let d2 = dot(dv, dv); let l = dv * inverseSqrt(max(d2, 1e-8));
      let at = gfUp(l) / (d2 + a4.w * a4.w); let k = u32(I.w); let v = vv[k >> 2u][k & 3u]; let w0 = gfLum(I.rgb) * at; let w = w0 * v;
      F += I.rgb * (at * v); V += l * w; un += w0; sw += w; } }
  if (gid.x >= ${n}u) { return; }
  F *= P_.m.w; let s = min(1.0, length(V) / max(sw, 1e-9)); let dir = V / max(sw, 1e-9);
  var B = bounce(p); let tk = gfToneK(un * P_.m.w * ${f5(0.8)} + gfLum(B)); B *= tk;
  let tot = gfLum(F) * tk * 0.5 + gfLum(B) + 1e-4;
  ${
    mode
      ? 'REF[i][P_.n.y] = tot;'
      : `let o = vec3i(c) + vec3i(${R.Y.off[gi]}, 0, 0); let z = vec3i(0, 0, ${R.Y.nz});
  textureStore(OUT, o, vec4f(F, tk)); textureStore(OUT, o + z, vec4f(dir, sw / max(un, 1e-9)));
  textureStore(OUT, o + z * 2, vec4f(B, 1));
  textureStore(OUT, o + z * 3, min(vec4f(tot) / max(REF[i], vec4f(1e-4)), vec4f(8)));`
  }
}`;
      const [live, ref] = await Promise.all([pipe(d, code(0), 'solve' + gi), pipe(d, code(1), 'ref' + gi)]);
      const src = gi === 0 ? [emB[0]] : [clB, emB[1]];
      return {
        G,
        n,
        pu,
        live,
        ref,
        U: new ArrayBuffer(256),
        gl: src.map((s) => live.bind([pu, s, actB, visB, boB, refB, R.view])),
        gr: src.map((s) => ref.bind([pu, s, actB, visB, boB, refB])),
        own: [actB, visB, refB, pu],
      };
    }),
  );
  const pB = await pBw;
  const bu = mk(d, 256, 64),
    bU = new Float32Array(64);
  pB.g = pB.bind([bu, btB, boB]);
  let lvl = LEVELS[0],
    last = { t: NaN, l: null },
    keys = [],
    nE = 0;
  function encode(e, t, slot) {
    const s = E.grid(t),
      n0 = E.gather(lvl.near, emC[0], s, clC, grC, cen);
    nE = n0;
    if (!n0) return false;
    d.queue.writeBuffer(emB[0], 0, emC[0], 0, n0 * 8);
    d.queue.writeBuffer(clB, 0, clC);
    let n1 = K;
    if (lvl.far) {
      n1 = E.gather(lvl.far, emC[1], s);
      d.queue.writeBuffer(emB[1], 0, emC[1], 0, n1 * 8);
    }
    bU[4] = H.bmax * L.bounce;
    bU.set(grC.subarray(0, NG * 4), 8);
    d.queue.writeBuffer(bu, 0, bU);
    const c = e.beginComputePass();
    c.setPipeline(pB.p);
    c.setBindGroup(0, pB.g);
    c.dispatchWorkgroups(Math.ceil(nb / 64));
    grids.forEach((g, i) => {
      const u = new Uint32Array(g.U);
      u[0] = i ? n1 : n0;
      u[1] = slot ?? 0;
      new Float32Array(g.U).set([L.up, L.knee, L.roll, L.direct, L.down], 4);
      d.queue.writeBuffer(g.pu, 0, g.U);
      const v = i && lvl.far ? 1 : 0;
      c.setPipeline(slot === undefined ? g.live.p : g.ref.p);
      c.setBindGroup(0, slot === undefined ? g.gl[v] : g.gr[v]);
      c.dispatchWorkgroups(Math.ceil(g.n / 64));
    });
    c.end();
    return true;
  }
  const submit = (fn) => {
    const e = d.createCommandEncoder();
    const r = fn(e);
    d.queue.submit([e.finish()]);
    return r;
  };
  const tint = () => {
    const c = [0, 0, 0];
    for (let a = 0; a < K; a++) for (let k = 0; k < 3; k++) c[k] += clC[a * 8 + 4 + k];
    const l = lum(c) || 1;
    return c.map((x) => x / l);
  };
  let keyTint = [],
    scale = [],
    scaled = false;
  const four = new Float32Array(32);
  function merge(n, U, at) {
    const per = K / n,
      r = 0.1 * Math.sqrt(4 / n);
    for (let q = 0; q < n; q++) {
      let w = 0;
      const m = [0, 0, 0, 0, 0, 0, 0];
      for (let a = q * per; a < (q + 1) * per; a++) {
        const o = a * 8,
          l = 0.2126 * clC[o + 4] + 0.7152 * clC[o + 5] + 0.0722 * clC[o + 6];
        w += l;
        for (let k = 0; k < 3; k++) {
          m[k] += clC[o + k] * l;
          m[4 + k] += clC[o + 4 + k];
        }
      }
      const o = at + q * 8;
      if (w > 0)
        U.set([m[0] / w, m[1] / w, m[2] / w, r, m[4] * L.direct, m[5] * L.direct, m[6] * L.direct, w * L.direct], o);
      else U.fill(0, o, o + 8);
    }
  }
  const S = {
    bytes: made + R.Y.size.reduce((a, b) => a * b) * 8 + H.dres * H.dres * K * 2,
    kspec: 1,
    steamK: 1,
    get E() {
      return E;
    },
    R,
    cen,
    tune(o) {
      Object.assign(L, o);
      E = makeEmitters(H.F, D.em, L, A, H.grp);
      const k = keys;
      keys = [];
      last.t = NaN;
      if (k.length) S.keys(k);
    },
    clusters: clC,
    four,
    get count() {
      return nE;
    },
    get level() {
      return lvl;
    },
    quality(q) {
      let l = LEVELS[0];
      for (const x of LEVELS) if (q >= x.q - 1e-6) l = x;
      if (l !== lvl) {
        lvl = l;
        const k = keys;
        keys = [];
        if (k.length) S.keys(k);
      }
    },
    keys(T, fx) {
      T = T.slice(0, MAXK);
      const same = T.length === keys.length && T.every((t, i) => t === keys[i]);
      if (fx && (!same || !scaled)) {
        scale = T.map((t) => Math.max(fx(t).x, 0.05));
        scaled = true;
        last.t = NaN;
      }
      if (same) return;
      if (!fx) {
        scale = [];
        scaled = false;
      }
      keys = T.slice();
      keyTint = [];
      keys.forEach((t, i) => {
        submit((e) => encode(e, t, i));
        keyTint.push(tint());
      });
      last.t = NaN;
    },
    get keyTimes() {
      return keys;
    },
    solve(t) {
      if (t === last.t && last.l === lvl) return last.on;
      const on = E.level(t) > 1e-4 && submit((e) => encode(e, t));
      last = { t, l: lvl, on };
      const U = R.U;
      U.set([cen[0], cen[1], cen[2], on ? E.level(t) : 0], 0);
      const tn = on ? tint() : [1, 1, 1];
      U.set([...tn, cen[3]], 4);
      for (let i = 0; i < MAXK; i++) {
        const k = keyTint[i] || [1, 1, 1],
          z = scale[i] ?? 1;
        U.set(
          [
            (z * tn[0]) / k[0],
            (z * tn[1]) / k[1],
            (z * tn[2]) / k[2],
            i < keys.length ? Math.min(8, E.level(t) / Math.max(E.level(keys[i]), 1e-3)) : 0,
          ],
          16 + i * 4,
        );
      }
      let sp = 0;
      if (on)
        for (let a = 0; a < K; a++)
          sp +=
            lum([clC[a * 8 + 4], clC[a * 8 + 5], clC[a * 8 + 6]]) *
            ((clC[a * 8] - cen[0]) ** 2 + (clC[a * 8 + 1] - cen[1]) ** 2 + (clC[a * 8 + 2] - cen[2]) ** 2);
      U.set([on ? Math.sqrt(sp / cen[3]) + 0.05 : 0.2, L.spec, L.steam * S.steamK, t], 8);
      U[43] = L.spec * S.kspec;
      U[47] = lvl.k;
      if (on) {
        U.set(clC, 112);
        merge(lvl.k, U, 240);
        merge(4, four, 0);
      }
      U[13] = L.up;
      U[14] = L.down;
      U[15] = L.direct;
      U[35] = L.knee;
      U[39] = L.roll;
      d.queue.writeBuffer(R.ub, 0, U);
      return on;
    },
    dispose() {
      for (const b of [...emB, clB, btB, boB, bu, ...grids.flatMap((g) => g.own)]) b.destroy();
    },
  };
  return S;
}
