export { ground } from './spurs.js';
import { seatTrees } from './seat.js';

import { shader, vertexBuffer, indexBuffer, uniformBuffer, generateMips } from '../../engine/gpu.js';
import { OPAQUE_TARGETS, DEPTH_STATE } from '../../engine/renderer.js';
import { build, bake } from './gen.js';
import { lodOf } from '../lod/core.js';
import { fetchLevels, levelsFor } from './levels.js';
import * as FGI from '../fargi/index.js';
import { fetchRelief, relief } from './relief.js';

export const LOOK = {
  k: 1,
  sun: 1.6,
  sky: 0.95,
  rock: 0.04,
  detail: 0.8,
  wood: 0.0,
  warm: 0.5,
  shade: 0.9,
  clear: 0.45,
  swing: 0.3,
  lift: 0.05,
  split: 0.05,
  footWood: 0,
  err: 0.5,
};

const CODE = /* wgsl */ `
@group(2) @binding(0) var<uniform> RU: array<vec4f, 6>;
@group(2) @binding(1) var rA: texture_2d<f32>;
@group(2) @binding(2) var rB: texture_2d<f32>;
@group(2) @binding(3) var rD: texture_2d_array<f32>;
struct RVO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) uv: vec2f };
@vertex fn rvs(@location(0) p: vec3f, @location(1) uv: vec2f) -> RVO { var o: RVO; o.wp = p; o.uv = uv; o.pos = frame.viewProj * vec4f(p, 1.0); return o; }
fn rdec(e: vec2f) -> vec2f { let c = e * 2.0 - 1.0; return c * abs(c) * 4.0; }
fn rdet(q: vec2f, l: i32, s: f32, fp: f32) -> vec4f { return textureSampleLevel(rD, repeatSmp, q / s, l, max(log2(fp * 512.0 / s), 0.0)); }
fn rN(g: vec2f) -> vec3f { let w = RU[0].xy * g.x + RU[0].zw * g.y; return normalize(vec3f(-w.x, 1.0, -w.y)); }
@fragment fn rfs(i: RVO) -> GOut {
  let wp = i.wp; let toC = frame.camPos.xyz - wp; let dist = length(toC); let v = toC / dist;
  let fp = dist * 2.0 * frame.resolution.w / abs(frame.proj[1][1]);
  let lod = max(log2(fp * RU[1].x) - 0.3, 0.0);
  let A = textureSampleLevel(rA, linearSmp, i.uv, lod);
  let B = textureSampleLevel(rB, linearSmp, i.uv, lod);
  let Ab = textureSampleLevel(rA, linearSmp, i.uv, lod + 3.5);
  let g = rdec(A.xy); let gb = rdec(Ab.xy);
  let nG = rN(g); let nB = rN(gb);
  let vh = normalize(wp.xz); let K = normalize(vec3f(-vh.y - vh.x * RU[5].y, RU[5].z, vh.x - vh.y * RU[5].y));
  let cvx = B.y - 0.5;
  // fine relief laid on the face
  let al = dot(wp.xz, RU[0].zw); let ac = dot(wp.xz, RU[0].xy);
  let q = vec2f(ac + al * 0.3, -wp.y - al * 0.2);
  let pq = vec2f(ac + al * 0.35, wp.y);
  let f1 = rdet(vec2f(pq.x * 1.25, pq.y * 0.8), 0, 340.0, fp * 1.1);
  let f2 = rdet(vec2f(pq.x * 0.8 - pq.y * 0.6, pq.y * 0.8 + pq.x * 0.6) + 41.0, 0, 130.0, fp * 1.1);
  let c3 = rdet(vec2f(pq.x + pq.y * 0.25, pq.y * 2.2) + 17.0, 1, 420.0, fp * 1.3);
  let c4 = rdet(vec2f(pq.x - pq.y * 0.3, pq.y * 2.0) + 91.0, 1, 260.0, fp * 1.3);
  let seg = smoothstep(0.42, 0.58, f1.z);
  let ch = mix(c3.xy, c4.xy, seg);
  let q1 = rdet(vec2f(q.x + q.y * 0.18, q.y * 1.3), 4, 640.0, fp * 1.3);
  let q2 = rdet(vec2f(-q.x + q.y * 0.25, q.y * 1.2) + 131.0, 4, 420.0, fp * 1.4);
  let f3 = vec4f(mix(q1.x, 1.0 - q2.x, seg), mix(q1.yzw, q2.yzw, seg));
  let fz = f1.z * 0.6 + f2.z * 0.4; let fwm = f1.w * 0.5 + f2.w * 0.5;
  let brk = (fz - 0.5) * 0.9 + (fwm - 0.5) * 0.6 + (ch.x - 0.5) * 0.7 + (ch.y - 0.5) * 0.5 + (f3.z - 0.5) * 0.35;
  let ew = clamp(0.02 + fp * 0.008, 0.03, 0.08);
  let rk = smoothstep(0.5 - ew, 0.5 + ew, B.x + RU[3].z + brk * 0.14);
  let amt = (0.4 + 0.6 * rk + 0.4 * saturate(cvx * 2.0)) * (1.0 - 0.3 * saturate(-cvx * 3.0)) * RU[3].w;
  let side = (f1.x - 0.5) * 0.6 + (f2.x - 0.5) * 0.4 + (ch.x - 0.5) * 0.5 + (f3.x - 0.5) * 0.7;
  let up = (f1.y - 0.5) * 0.4 + (f2.y - 0.5) * 0.25 + (ch.y - 0.5) * 0.35 + (f3.y - 0.5) * 0.4;
  let n = rN(g + (vec2f(side, 0.0) + g / max(length(g), 0.3) * up) * amt * 1.3);

  let vis = mix(0.4, 1.0, A.z); let ao = A.w;
  let d = dot(n, K); let db = dot(nB, K); let dg = dot(nG, K);
  // the broad face decides, ribs ride on it
  let nm = normalize(mix(nB, nG, 0.45));
  let kh = normalize(K.xz);
  let face = dot(nm.xz, kh) / max(length(nm.xz), 0.25);
  let mass = smoothstep(RU[5].x - 0.2, RU[5].x + 0.25, mix(B.w * 2.0 - 1.0, face, 0.5) + (d - db) * 0.9) * mix(0.55, 1.0, smoothstep(100.0, 700.0, wp.y));
  let x = max(mix(d, db, 0.25) + (d - db) * 1.0 + 0.2, 0.0);
  let gate = smoothstep(-0.3, 0.05, dg + (d - dg) * 0.5);
  let high = smoothstep(300.0, 1400.0, wp.y);
  let lit = vis * gate * mix(0.05, 1.0, mass) * 1.8 * (1.0 - exp(-2.2 * x)) * mix(0.75, 1.25, high) * RU[3].x;
  var sunC = flWideWarm(flP(45).rgb);
  if (flP(44).w <= 0.0) { sunC = frame.sunColor.rgb * 0.25; }
  sunC = mix(vec3f(flLum(sunC)) * vec3f(1.08, 0.98, 0.98), sunC, 0.3 + 0.6 * RU[4].y);
  let away = 1.0 - mass;
  let hol = saturate(-cvx * 2.5);
  let fillD = clamp(0.75 + 1.4 * (d - db) + 0.6 * dot(n, normalize(vec3f(-K.x, 1.2, -K.z))) - 0.15, 0.5, 1.5);
  var amb = landSnow(vec2f(0.0), vec2f(0.0), v, 0.0, 1.0, vec4f(1.0, 1.15, 1.0, 0.6)).amb;
  amb *= ao * fillD * max(0.2, 1.0 - (away * 0.3 + hol * 0.35) * RU[4].z) * RU[3].y * (1.0 - 0.4 * saturate(lit));
  amb *= mix(vec3f(1.0), vec3f(0.88, 0.98, 1.18), away * 0.8);
  var s = sunC * lit * mix(0.8, 1.0, ao);
  // rock, with snow held in its chutes
  let tone = saturate(0.5 + (f1.z - 0.5) * 1.2 + (fwm - 0.5) * 0.8);
  let alb = mix(vec3f(0.13, 0.13, 0.13), vec3f(0.27, 0.26, 0.25), tone);
  let rs0 = flAlpRock(wp, alb, lit * clamp(1.0 + 1.5 * (d - dg), 0.4, 1.6));
  let rs = mix(vec3f(flLum(rs0)), rs0, 0.6) * 0.75;
  let ra = amb * alb * 1.6;
  let rc = rk * (0.94 - 0.2 * smoothstep(0.3, 0.15, f3.z));
  s = mix(s, rs, rc); amb = mix(amb, ra, rc);
  var cls = select(1.0, 4.0, rk > 0.5);
  // conifers on the lower slopes
  let wd = B.z * RU[4].x;
  if (wd > 0.01) {
    let tq = vec2f(ac + al * 0.05, -wp.y - al * 0.12);
    let t3 = rdet(tq, 5, 320.0, fp * 1.1);
    let w3 = clamp(0.04 + fp / 320.0 * 12.0, 0.05, 0.4);
    let dd = wd * 0.85;
    let cov = mix(1.0 - smoothstep(dd - w3, dd + w3, t3.y), dd, smoothstep(5.0, 14.0, fp)) * smoothstep(0.0, 0.1, dd);
    let wa = vec3f(0.07, 0.085, 0.08);
    s = mix(s, s * wa * (0.8 + 2.0 * t3.x), cov * 0.95); amb = mix(amb, amb * wa * (1.6 + 1.2 * t3.z), cov * 0.95);
    if (cov > 0.5) { cls = 0.5; }
  }
  // Resolve the light here, with the gains the post pass gives far snow, and hand it over finished,
  // so the post pass's own relighting of the old range leaves these faces alone.
  let gd = flAlpPost(wp);
  let gs = flP(29).rgb * flPeakShade(wp, dist);
  var seen = flWideFade(s * gd + amb * gs, wp, dist, flAlpW(wp) * 0.7);
  // hold back part of the air laid over these faces, less with distance so the layers still recede
  let air = flAirAt(frame.camPos.xyz, -v, dist);
  let T = clamp(air.T.g, 0.15, 1.0);
  let clr = RU[4].w * mix(1.0, 0.35, smoothstep(4200.0, 7000.0, dist)) * smoothstep(150.0, 700.0, wp.y);
  let T2 = mix(T, 1.0, clr);
  let want = (seen * T2 + air.L / max(1.0 - T, 1e-3) * (1.0 - T2) - air.L) / T;
  seen = max(want, seen * 0.25);
  let D = flP(28); let fa = 0.5;
  gAmbientFrac = fa;
  let tint = mix(vec3f(1.0), mix(D.rgb, flP(29).rgb, fa), D.w);
  let col = seen / max(tint, vec3f(1e-3));
  let ng = normalize(n + v * max(0.05 - dot(n, v), 0.0));
  return gOut(col, staticVelocity(wp), ng, 0.6, 0.0);
}
`;

const CLAY = /* wgsl */ `
@group(2) @binding(0) var<uniform> RU: array<vec4f, 6>;
struct CVO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) @interpolate(flat) lv: f32 };
@vertex fn cvs(@location(0) p: vec3f, @builtin(instance_index) ii: u32) -> CVO { var o: CVO; o.wp = p; o.lv = max(f32(ii) - 1.0, 0.0); o.pos = frame.viewProj * vec4f(p, 1.0); return o; }
@fragment fn cfs(i: CVO) -> GOut {
  let V = normalize(frame.camPos.xyz - i.wp);
  var n = normalize(cross(dpdx(i.wp), dpdy(i.wp))); if (dot(n, V) < 0.0) { n = -n; }
  gAmbientFrac = 0.5;
  return gOut(lodShade(RU[1].y, i.lv, i.wp, n, 1.0, vec3f(0.0)), staticVelocity(i.wp), n, 0.8, 4.0);
}
`;

const stillAir = (head) => head.replace(/frame\.camPos\.w/g, '8.0');

export function early(ctx) {
  FGI.early(ctx);
  const O = ctx.options?.brange;
  if (O !== false && O !== 0 && lodOf(ctx).loaded) fetchLevels();
  if (O !== false && O !== 0) fetchRelief();
}

function tex(dev, n, data) {
  const t = dev.createTexture({
    size: [n, n],
    format: 'rgba8unorm',
    mipLevelCount: Math.floor(Math.log2(n)) + 1,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  dev.queue.writeTexture({ texture: t }, data, { bytesPerRow: n * 4 }, [n, n]);
  generateMips(dev, t);
  return t;
}

export async function create(ctx) {
  try {
    return await create0(ctx);
  } finally {
    await FGI.finish(ctx);
  }
}
async function create0(ctx) {
  const O = ctx.options?.brange;
  if (O === false || O === 0) return null;
  const r = ctx.renderer,
    dev = r.device,
    G = ctx.film?.ground,
    M = G?.farMesh;
  if (
    !M ||
    !M.head.includes('fn flAlpRock(') ||
    !M.head.includes('fn flDrainW(') ||
    !M.head.includes('fn flWideFade(') ||
    !M.head.includes('fn flAirAt(')
  )
    return null;
  const t0 = performance.now(),
    L = lodOf(ctx);
  const P = ((ctx.world.tunables ||= {}).brange = { ...LOOK, ...(typeof O === 'object' ? O : {}) });
  const KC = 100,
    KN = 200,
    KM = new Float32Array(KN * KN);
  try {
    const { load } = await import('../rpeaks/rock-baked.js');
    const all = await load();
    for (let q = 0; q < all.list.n; q++)
      for (const c of all['maps' + q].cells) {
        const x = M.V[c * M.ST],
          y = M.V[c * M.ST + 1],
          z = M.V[c * M.ST + 2];
        if (y < 450) continue;
        const i = Math.floor(x / KC) + KN / 2,
          j = Math.floor(z / KC) + KN / 2;
        for (let b = -4; b <= 4; b++)
          for (let a = -4; a <= 4; a++) {
            const w = Math.min(1, Math.max(0, 1.6 - Math.hypot(a, b) / 2.6)),
              o = (j + b) * KN + i + a;
            if (o >= 0 && o < KM.length && w > KM[o]) KM[o] = w;
          }
      }
  } catch (e) {
    console.warn('[brange] no rock footprint', e);
  }
  const keep = (x, z) => {
    const i = Math.floor(x / KC) + KN / 2,
      j = Math.floor(z / KC) + KN / 2;
    return i < 0 || j < 0 || i >= KN || j >= KN ? 0 : KM[j * KN + i];
  };
  const k0 = ctx.world.light?.alpKey || r.sun.dir;
  const T = build(G.farAt, keep, k0);
  const { F, n, st, H, W } = T;
  let key = [F.rx - F.fx * (P.swing - 0.3), 0.5 + P.lift, F.rz - F.fz * (P.swing - 0.3)];
  const kl = Math.hypot(...key);
  key = key.map((v) => v / kl);
  const { A, Bm } = bake(T, key);
  const step = 1,
    m = n / step;
  const map = new Int32Array(m * m).fill(-1),
    idx = [],
    verts = [];
  const vid = (i, j) => {
    const c = j * m + i;
    if (map[c] >= 0) return map[c];
    const k = j * step * n + i * step;
    const u = T.G.u0 + (i * step + 0.5) * st,
      v = T.G.v0 + (j * step + 0.5) * st;
    const [x, z] = F.toW(u, v);
    map[c] = verts.length / 5;
    verts.push(x, H[k], z, (i * step + 0.5) / n, (j * step + 0.5) / n);
    return map[c];
  };
  for (let j = 0; j < m - 1; j++)
    for (let i = 0; i < m - 1; i++) {
      const k = j * step * n + i * step,
        k1 = k + step,
        k2 = k + step * n,
        k3 = k2 + step;
      if (W[k] + W[k1] + W[k2] + W[k3] <= 0) continue;
      const a = vid(i, j),
        b = vid(i + 1, j),
        c = vid(i, j + 1),
        d = vid(i + 1, j + 1);
      if (Math.abs(H[k] - H[k3]) < Math.abs(H[k1] - H[k2])) idx.push(a, c, d, a, d, b);
      else idx.push(a, c, b, b, c, d);
    }
  const V2 = new Float32Array(M.V);
  for (let q = 0; q < V2.length; q += M.ST) {
    const [u, v] = F.toL(V2[q], V2[q + 2]);
    const i = Math.floor((u - T.G.u0) / st),
      j = Math.floor((v - T.G.v0) / st);
    if (i < 0 || j < 0 || i >= n || j >= n) continue;
    const k = j * n + i;
    if (T.O[k] > 0.05) V2[q + 1] = Math.min(V2[q + 1], H[k] - 60 * Math.min(1, T.O[k] * 2.5) - 8);
  }
  const vb2 = vertexBuffer(dev, V2, 'brangeHostVB');
  seatTrees(T, G.farAt);
  const swap = (p) =>
    new Proxy(p, {
      get(t, key) {
        if (key === 'setVertexBuffer') return (s, b, ...a) => t.setVertexBuffer(s, b === M.vb ? vb2 : b, ...a);
        const f = t[key];
        return typeof f === 'function' ? f.bind(t) : f;
      },
    });
  const VF = new Float32Array(verts),
    vb = vertexBuffer(dev, VF, 'brangeVB'),
    IF = new Uint32Array(idx),
    ib = indexBuffer(dev, IF, 'brangeIB');
  const tA = tex(dev, n, A),
    tB = tex(dev, n, Bm);
  const X = await relief(dev, P, O, CODE, n);
  X.arm();
  const ub = uniformBuffer(dev, 96),
    U = new Float32Array(24);
  const FG = FGI.range(ctx, T, A, Bm, P, CODE, M.head);
  const lay = dev.createBindGroupLayout({
    entries: [
      ...FG.lay,
      { binding: 0, visibility: 3, buffer: {} },
      { binding: 1, visibility: 2, texture: {} },
      { binding: 2, visibility: 2, texture: {} },
      { binding: 3, visibility: 2, texture: { viewDimension: '2d-array' } },
    ],
  });
  const bg = dev.createBindGroup({
    layout: lay,
    entries: [{ buffer: ub }, tA.createView(), tB.createView(), M.bgE[5].resource]
      .map((resource, binding) => ({ binding, resource }))
      .concat(FG.bg),
  });
  const head = stillAir(M.head),
    layout = r.pipelineLayout([lay]);
  const mk = (label, mod, vs, fs) =>
    dev.createRenderPipeline({
      label,
      layout,
      vertex: {
        module: mod,
        entryPoint: vs,
        buffers: [
          {
            arrayStride: 20,
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x3' },
              { shaderLocation: 1, offset: 12, format: 'float32x2' },
            ],
          },
        ],
      },
      fragment: { module: mod, entryPoint: fs, targets: OPAQUE_TARGETS },
      depthStencil: DEPTH_STATE,
      primitive: { cullMode: 'none' },
    });
  const pipe = mk('brange', shader(dev, head + FG.code, 'brange'), 'rvs', 'rfs');
  let mode = 0;
  X.disarm();
  const write = () => {
    U.set([
      F.rx,
      F.rz,
      F.fx,
      F.fz,
      1 / st,
      mode,
      0,
      0,
      ...key,
      0,
      P.sun,
      P.sky,
      P.rock,
      P.detail,
      P.wood,
      P.warm,
      P.shade,
      P.clear,
      P.split,
      P.swing,
      0.25 + P.lift,
    ]);
    dev.queue.writeBuffer(ub, 0, U);
    X.write();
  };
  write();
  const L0 = G.look,
    w0 = L0?.pkWoodDens;
  const foot = (on) => {
    if (L0) L0.pkWoodDens = on ? P.footWood : w0;
  };
  foot(P.k > 0);
  const prev = G.dense;
  let dead = false;
  const tl = performance.now();
  const h = L.loaded ? await levelsFor(VF, IF, n) : null;
  const cut = h ? L.cut(h, { label: 'brangeCut', cap: h.sourceTriangles }) : null;
  const stats = (ctx.world.brange = {
    ms: Math.round(performance.now() - t0),
    tris: idx.length / 3,
    drawn: idx.length / 3,
    key,
    relief: X.on,
  });
  if (cut) {
    L.params.range ??= 1;
    L.part('range', { err: P.err });
    L.report('range', {
      source: h.sourceTriangles,
      buildMs: Math.round(performance.now() - tl),
      mb: +((VF.byteLength + h.indices.byteLength + h.data.byteLength) / 1048576).toFixed(1),
    });
  }
  let live = false,
    clay = null;
  const clayPipe = () => (clay ||= mk('brangeClay', shader(dev, head + L.wgsl + CLAY, 'brangeClay'), 'cvs', 'cfs'));
  const mine = {
    update(f) {
      prev?.update(f);
      foot(!dead && P.k > 0);
      const s0 = performance.now();
      mode = cut ? L.mode() : 0;
      live = !!cut && !dead && P.k > 0 && L.on('range');
      write();
      if (live) {
        const v = L.view(f, 'range');
        cut.update(v, { debug: mode === 1 });
        stats.drawn = cut.tris;
        L.report('range', {
          drawn: cut.tris,
          clusters: cut.clusters,
          draws: cut.runs ? cut.runs.length : cut.n ? 1 : 0,
          thr: +v.threshold.toFixed(2),
          ms: +(performance.now() - s0).toFixed(3),
        });
      } else {
        stats.drawn = P.k > 0 ? idx.length / 3 : 0;
        if (cut) L.report('range', { drawn: stats.drawn, clusters: 0, draws: 1, ms: 0 });
      }
    },
    draw(p, vis) {
      if (dead || !(P.k > 0)) return prev ? prev.draw(p, vis) : false;
      let done = prev ? prev.draw(swap(p), vis) : false;
      if (!done) {
        p.setPipeline(M.pipe);
        p.setBindGroup(1, r.emptyBG);
        p.setBindGroup(2, M.bg);
        p.setVertexBuffer(0, vb2);
        p.setIndexBuffer(M.ib, 'uint32');
        for (const c of vis) p.drawIndexed(c.cnt, 1, c.s0);
      }
      if (live && !cut.n) return true;
      p.setPipeline(mode ? clayPipe() : pipe);
      p.setBindGroup(1, r.emptyBG);
      p.setBindGroup(2, bg);
      p.setVertexBuffer(0, vb);
      if (live) cut.draw(p);
      else {
        p.setIndexBuffer(ib, 'uint32');
        p.drawIndexed(idx.length);
      }
      return true;
    },
  };
  G.dense = mine;
  return {
    order: 502,
    staticShadow: true,
    stats,
    dispose() {
      dead = true;
      foot(false);
      G.dense = prev;
    },
  };
}
