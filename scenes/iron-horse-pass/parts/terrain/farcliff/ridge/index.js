//
import { buildChart, LOOK } from './build.js';
import { layout } from './layout.js';
import { sampleChart, wrapChart, unpackChart, refine } from './chart.js';
import { detailTile, DETAIL_N } from './detail.js';
import { GEO } from './geology.js';
import * as C9 from '../alps9-wall.js';

export const DATA = 'farcliff-ridge-plan.bin';
const f = (v) => (+v).toFixed(4);
const IX = { x0: -2560, z0: -4800, c: 16, nx: 320, nz: 352 };

//
function run(jobs) {
  const here = (j) => (j.detail ? detailTile() : buildChart(j.S, j.data, j.sun, j.P));
  const n = Math.min(jobs.length, Math.max(2, Math.min(6, (globalThis.navigator?.hardwareConcurrency || 4) - 1)));
  if (typeof Worker === 'undefined') return Promise.resolve(jobs.map(here));
  const out = new Array(jobs.length);
  let next = 0;
  const lane = () =>
    new Promise((res) => {
      let w;
      try {
        w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      } catch {
        res();
        return;
      }
      let cur = -1;
      const go = () => {
        if (next >= jobs.length) {
          w.terminate();
          res();
          return;
        }
        cur = next++;
        w.postMessage(jobs[cur]);
      };
      w.onmessage = ({ data }) => {
        if (data.err) console.warn('farcliff worker: ' + data.err);
        else out[cur] = data.r;
        go();
      };
      w.onerror = (e) => {
        e.preventDefault?.();
        w.terminate();
        res();
      };
      go();
    });
  return Promise.all(Array.from({ length: n }, lane)).then(() => jobs.map((j, i) => out[i] || here(j)));
}

function wgsl(n, box, mode) {
  return /*wgsl*/ `
@group(1) @binding(0) var<uniform> fcU: array<vec4f, ${4 + n * 6}>;
@group(1) @binding(1) var fcT: texture_2d_array<f32>;
@group(1) @binding(2) var fcS: sampler;
@group(1) @binding(3) var fcIx: texture_2d<u32>;
@group(1) @binding(4) var fcD: texture_2d<f32>;
var<private> fcCv: vec4f; var<private> fcT0: vec4f; var<private> fcId: i32;
fn fcTry(id: i32, p: vec3f, fw: f32) {
  let b = id * 6 - 2;
  let U = fcU[b]; let V = fcU[b + 1]; let N = fcU[b + 2]; let M = fcU[b + 3]; let R = fcU[b + 4];
  let q = vec3f(dot(p, U.xyz) + U.w, dot(p, V.xyz) + V.w, dot(p, N.xyz) + N.w);
  if (q.x < 0.0 || q.y < 0.0 || q.x > R.z || q.y > R.w || abs(q.z) > R.y) { return; }
  let t = M.xy + q.xy * M.zw; let lod = max(log2(fw * R.x * 0.6), 0.0);
  let B = textureSampleLevel(fcT, fcS, t, 1, lod);
  if (B.z > fcT0.w) { fcCv = B; fcT0 = vec4f(t, lod, B.z); fcId = b; }
}
// Finds the chart under p and reads its cover. fcT0: atlas uv, lod, weight.
fn fcFind(p: vec3f, fw: f32) {
  fcT0 = vec4f(0.0);
  if (p.x < ${f(box[0])} || p.z < ${f(box[1])} || p.x > ${f(box[2])} || p.z > ${f(box[3])}) { return; }
  let id = vec2i(textureLoad(fcIx, vec2i((p.xz - vec2f(${f(IX.x0)}, ${f(IX.z0)})) / ${f(IX.c)}), 0).xy);
  if (id.x == 0) { return; }
  fcTry(id.x, p, fw);
  if (id.y > 0 && fcT0.w < 0.9) { fcTry(id.y, p, fw); }
}
fn farCover(p: vec3f, n: vec3f, fw: f32, bare: f32) -> f32 {
  fcFind(p, fw); if (fcT0.w <= 0.0) { return bare; }
  let s = fcU[1].w + 0.1 * fw;
  return mix(bare, smoothstep(0.5 - s, 0.5 + s, fcCv.x), fcT0.w * fcU[1].z);
}
fn farWeight(p: vec3f) -> f32 { return fcT0.w; }
fn farShade(I: DgRockIn) -> DgRockOut {
  let U = fcU[fcId]; let V = fcU[fcId + 1]; let K = fcU[fcId + 5]; let M = fcU[fcId + 3].zw * fcU[0].w;
  let da = vec2f(dot(I.dx, U.xyz), dot(I.dx, V.xyz)); let db = vec2f(dot(I.dy, U.xyz), dot(I.dy, V.xyz));
  let A = textureSampleGrad(fcT, fcS, fcT0.xy, 0, da * M, db * M);
  var e = A.x * 2.5; var ao = A.y * 1.5; var al = A.z * 2.5;
  let q = vec2f(dot(I.p, U.xyz), dot(I.p, V.xyz));
  // contrast eases with distance
  let fk = 1.0 - fcU[3].w * smoothstep(1300.0, 3200.0, distance(I.p, frame.camPos.xyz));
  let far = K.y * smoothstep(1240.0, 1480.0, distance(frame.camPos.xyz, vec3f(640.0, 150.0, -900.0)));
  let tl = fcCv.y;
  // two scales of fine structure: broken facets where damage gathers, sparse flakes and filaments on calm faces
  let sh = mat2x2f(1.0, 0.0, 0.2, 1.0) * (K.z / fcU[2].y);
  let D1 = (textureSampleGrad(fcD, rgRep, sh * q, sh * da * 0.8, sh * db * 0.8) - 0.5) * 6.25;
  let s2 = K.z / fcU[3].y;
  let D2 = (textureSampleGrad(fcD, rgRep, q * s2 + vec2f(0.37, 0.61), da * s2 * 0.8, db * s2 * 0.8) - 0.5) * 6.25;
  let bk = saturate(fcCv.w) * (1.0 - tl);
  let calm = (D1.y * 0.6 + D2.y * 0.85) * fcU[3].z;
  let brk = (D1.x * 0.8 + D2.x * 0.7) * fcU[2].x;
  let dl = (mix(calm, brk, bk) * (1.0 - tl) + D2.x * 0.7 * fcU[3].z * tl) * fk * K.x;
  // from afar the broad extremes close in; fine detail stays
  if (far > 0.0) { let L = textureSampleLevel(fcT, fcS, fcT0.xy, 0, 3.5); let eb = L.x * 2.5 - 1.0; let ab = L.z * 2.5 - 1.0;
    e = max(e - eb * far * select(0.7, 1.0, eb < 0.0), 0.0); al -= ab * far * 0.8; }
  e *= clamp(1.0 + dl, 0.25, 1.8);
  let fil = (D2.w * 0.8 + D1.w * 0.5) * fcU[2].w * K.x * (1.0 - 0.6 * bk);
  al *= max(1.0 + (fil + (D1.z + D2.z) * 0.08 + 0.25 * dl) * fk, 0.35);
  ao *= 1.0 - 0.3 * saturate(-dl);
  // neutral fresh granite, faintly cool coating, warm rind and iron on middle-aged faces
  let wm = (A.w - 0.5) * 2.6 + fcU[2].z;
  let tint = vec3f(1.0) + vec3f(0.07, 0.0, -0.09) * wm - vec3f(0.0, 0.07, 0.14) * max(wm - 0.3, 0.0);
  ${mode ? `let ck = fract(q / 20.0); let cb = step(0.5, fract((floor(q.x / 20.0) + floor(q.y / 20.0)) * 0.5)); return DgRockOut(I.base * mix(vec3f(0.4, 0.6, 1.6), vec3f(1.8, 1.4, 0.5), cb) * (0.7 + 0.6 * ck.x), I.n, 0.9, 1.0, 1.0);` : ''}
  return DgRockOut(vec3f(${f(GEO.mean)}) * max(1.0 + (al - 1.0) * fk, 0.2) * tint * fcU[0].x, I.n, 0.88, max(1.0 + (ao - 1.0) * fcU[0].z * fk, 0.1) * fcU[1].y, max(1.0 + (e - 1.0) * fcU[0].y * fk, 0.0) * fcU[1].x * K.w);
}
`;
}

function halve(src, w, h) {
  const W = w >> 1,
    H = h >> 1,
    out = new Uint8Array(W * H * 4),
    row = w * 4;
  for (let j = 0, o = 0; j < H; j++)
    for (let i = 0; i < W; i++, o += 4) {
      const k = j * 2 * row + i * 8;
      out[o] = (src[k] + src[k + 4] + src[k + row] + src[k + row + 4] + 2) >> 2;
      out[o + 1] = (src[k + 1] + src[k + 5] + src[k + row + 1] + src[k + row + 5] + 2) >> 2;
      out[o + 2] = (src[k + 2] + src[k + 6] + src[k + row + 2] + src[k + row + 6] + 2) >> 2;
      out[o + 3] = (src[k + 3] + src[k + 7] + src[k + row + 3] + src[k + row + 7] + 2) >> 2;
    }
  return out;
}

export function packAtlas(list) {
  const al = (v) => Math.ceil((v + 16) / 32) * 32;
  let W = 1024;
  const area = list.reduce((s, r) => s + al(r.C.nu) * al(r.C.nv), 0);
  while ((W * W < area * 1.2 && W < 4096) || list.some((r) => al(r.C.nu) > W)) W *= 2;
  let x = 0,
    y = 0,
    rowh = 0;
  for (const r of [...list].sort((a, b) => b.C.nv - a.C.nv)) {
    const w = al(r.C.nu),
      h = al(r.C.nv);
    if (x + w > W) {
      x = 0;
      y += rowh;
      rowh = 0;
    }
    r.at = { x: x + 8, y: y + 8 };
    x += w;
    rowh = Math.max(rowh, h);
  }
  const H = Math.ceil((y + rowh) / 64) * 64;
  const L = [new Uint8Array(W * H * 4), new Uint8Array(W * H * 4)];
  for (const r of list) {
    const { nu, nv } = r.C;
    [r.A, r.Bm].forEach((src, l) => {
      const s32 = new Uint32Array(src.buffer),
        d32 = new Uint32Array(L[l].buffer);
      for (let j = -8; j < nv + 8; j++) {
        const sj = Math.min(nv - 1, Math.max(0, j)) * nu,
          dj = (r.at.y + j) * W + r.at.x;
        d32.set(s32.subarray(sj, sj + nu), dj);
        for (let i = 1; i <= 8; i++) {
          d32[dj - i] = s32[sj];
          d32[dj + nu - 1 + i] = s32[sj + nu - 1];
        }
      }
    });
  }
  return { W, H, L };
}

export const TUNE = {
  alb: 0.86,
  con: 1.2,
  ao: 1.0,
  grad: 0.8,
  sun: 0.7,
  amb: 1.15,
  cov: 1.0,
  soft: 0.18,
  det: 1.35,
  dsize: 130,
  warm: 0.2,
  det0: 0.12,
  soil: 1,
  gsize: 66,
  grain: 0.36,
  ease: 0.35,
};

const lookOf = (ctx) => {
  const P = { ...LOOK };
  for (const k in P) P[k] = +(ctx.param?.('rk_' + k, P[k]) ?? P[k]);
  return P;
};
const plain = ({ inside, ...S }) => S;

export default {
  name: 'ridge',
  async preload(ctx) {
    let pre = null;
    try {
      const b = await ctx.loadAsset?.(DATA, true);
      pre = b ? ctx.unpack(b) : null;
    } catch {
      pre = null;
    }
    const P = lookOf(ctx),
      out = { pre, P };
    const n9 = await C9.preload(ctx, pre, P);
    if (n9) return n9;
    //
    if (pre?.charts && pre.g0 && !ctx.query?.get?.('rkonly') && +(ctx.param?.('rklive', 0) ?? 0) === 0) {
      const rf = layout(null, pre, ctx).map((S, i) => refine(S, unpackChart(S, pre['g' + i]))),
        list = rf.map((r) => r[0]),
        data = rf.map((r) => r[1]);
      out.list = list;
      out.data = data;
      out.jobs = run([...list.map((S, i) => ({ S: plain(S), data: data[i], sun: pre.sun, P })), { detail: 1 }]);
    }
    return out;
  },
  async build(ctx, land, pre0, api) {
    const t0 = performance.now();
    const P = pre0?.P || lookOf(ctx);
    let list = pre0?.list,
      data = pre0?.data,
      jobs = pre0?.jobs,
      src = 'shipped';
    if (jobs && !matches(api, list, data)) jobs = null;
    if (jobs && pre0?.c9 && (!(await jobs) || (!api.baking && ctx.device && !C9.ready()))) jobs = null;
    if (!jobs) {
      src = 'live';
      const rf = layout(api, pre0?.pre, ctx).map((S) => refine(S, sampleChart(api, S, S.inside)));
      list = rf.map((r) => r[0]);
      data = rf.map((r) => r[1]);
      jobs = run([...list.map((S, i) => ({ S: plain(S), data: data[i], sun: api.sunDir, P })), { detail: 1 }]);
    }
    const res = await jobs,
      det = res.pop();
    list = list.map((S, i) => ({ ...res[i], C: wrapChart(S, data[i]) }));
    const t1 = performance.now();
    const q = [0, 0, 0];
    const find = (r, x, y, z) => {
      const C = r.C;
      C.proj(x, y, z, q);
      const i = (q[0] - C.u0) / C.cell,
        j = (q[1] - C.v0) / C.cell;
      return i < 0 || j < 0 || i >= C.nu || j >= C.nv || q[2] < C.S.d[0] || q[2] > C.S.d[1] ? null : [i, j];
    };
    const box = [1e9, 1e9, -1e9, -1e9];
    for (const r of list) {
      const b = r.C.S.box;
      box[0] = Math.min(box[0], b[0]);
      box[1] = Math.min(box[1], b[1]);
      box[2] = Math.max(box[2], b[2]);
      box[3] = Math.max(box[3], b[3]);
    }
    const moved = list.filter((r) => (r.C.S.geo ?? 1) > 0);
    if (P.geo > 0 && api.reshape && moved.length)
      for (const r of moved)
        api.reshape((x, z, h, c) => {
          if (c > 8 !== !!r.C.S.far) return null;
          const t = find(r, x, h, z);
          if (!t) return null;
          let dy = (r.C.at(r.geoC, t[0], t[1]) * (r.C.S.geo ?? 1)) / Math.max(r.C.at(r.C.K.ny, t[0], t[1]), 0.4);
          if (Math.abs(dy) < 0.05) return null;
          if (api.falls) {
            const [s, b] = api.falls.local(x, z);
            if (s > -150 && s < 250) dy *= Math.min(1, Math.max(0, (Math.abs(b) - 60) / 80));
          }
          return Math.abs(dy) < 0.05 ? null : h + dy;
        }, r.C.S.box);
    //
    const stats = {
      build: Math.round(t1 - t0),
      src,
      charts: list.map((r) => `${r.C.S.name} ${r.C.nu}x${r.C.nv} shade ${r.shade.toFixed(2)}`),
    };
    const claimAt = (x, z) => {
      let m = 0;
      for (const r of moved) {
        const b = r.C.S.box;
        if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
        const t = find(r, x, api.H(x, z), z);
        if (t) m = Math.max(m, r.C.at(r.clrC || r.talC, t[0], t[1]));
      }
      return m > 0.2 ? Math.min(1, m * 1.5) : 0;
    };
    if (api.baking || !ctx.device) return { stats, claimAt };
    const n9 = src === 'shipped' && pre0?.c9 && C9.ready() ? C9.chart() : null;
    if (n9) list = [{ A: n9.L0, Bm: n9.L1, C: n9.C }];
    const at = packAtlas(list);
    stats.atlas = [at.W, at.H];
    const dev = ctx.device,
      mips = 5;
    const tex = dev.createTexture({
      label: 'ridge-cliffs',
      size: [at.W, at.H, 2],
      format: 'rgba8unorm',
      mipLevelCount: mips,
      usage: 4 | 2,
    });
    at.L.forEach((px, l) => {
      let a = px,
        w = at.W,
        h = at.H;
      for (let m = 0; m < mips; m++) {
        dev.queue.writeTexture({ texture: tex, mipLevel: m, origin: [0, 0, l] }, a, { bytesPerRow: w * 4 }, [w, h, 1]);
        if (m < mips - 1) {
          a = halve(a, w, h);
          w >>= 1;
          h >>= 1;
        }
      }
    });
    if (n9)
      return C9.finish(ctx, stats, claimAt, tex, C9.detail(dev, det, halve), [
        list[0].at.x / at.W,
        list[0].at.y / at.H,
        n9.C.nu / at.W,
        n9.C.nv / at.H,
      ]);
    //
    const idx = new Uint8Array(IX.nx * IX.nz * 2),
      best = new Float32Array(IX.nx * IX.nz * 2),
      h = IX.c / 2;
    list.forEach((r, n) => {
      const b = r.C.S.box;
      for (let j = Math.max(0, ((b[1] - IX.z0) / IX.c) | 0); j < Math.min(IX.nz, (b[3] - IX.z0) / IX.c); j++)
        for (let i = Math.max(0, ((b[0] - IX.x0) / IX.c) | 0); i < Math.min(IX.nx, (b[2] - IX.x0) / IX.c); i++) {
          const x = IX.x0 + i * IX.c + h,
            z = IX.z0 + j * IX.c + h;
          let w = 0;
          for (let q2 = 0; q2 < 5; q2++) {
            const X = x + [0, -h, h, -h, h][q2],
              Z = z + [0, -h, -h, h, h][q2],
              t = find(r, X, api.H(X, Z), Z);
            if (t)
              w += r.C.S.slope ? 0.02 * r.C.at(r.gc, t[0], t[1]) : r.C.at(r.gc, t[0], t[1]) + 0.05 * r.C.S.inside(X, Z);
          }
          if (w <= 0) continue;
          const k = (j * IX.nx + i) * 2;
          if (w > best[k]) {
            best[k + 1] = best[k];
            idx[k + 1] = idx[k];
            best[k] = w;
            idx[k] = n + 1;
          } else if (w > best[k + 1]) {
            best[k + 1] = w;
            idx[k + 1] = n + 1;
          }
        }
    });
    const itex = dev.createTexture({ size: [IX.nx, IX.nz], format: 'rg8uint', usage: 4 | 2 });
    dev.queue.writeTexture({ texture: itex }, idx, { bytesPerRow: IX.nx * 2 }, [IX.nx, IX.nz]);
    const dtex = dev.createTexture({
      label: 'ridge-detail',
      size: [DETAIL_N, DETAIL_N],
      format: 'rgba8unorm',
      mipLevelCount: 10,
      usage: 4 | 2,
    });
    {
      let a = det,
        w = DETAIL_N;
      for (let m = 0; m < 10; m++) {
        dev.queue.writeTexture({ texture: dtex, mipLevel: m }, a, { bytesPerRow: w * 4 }, [w, w, 1]);
        if (w > 1) {
          a = halve(a, w, w);
          w >>= 1;
        }
      }
    }
    const U = new Float32Array(16 + list.length * 24);
    const names = Object.keys(TUNE);
    names.forEach((n, i) => (U[i] = TUNE[n]));
    list.forEach((r, n) => {
      const { C } = r,
        F = C.F,
        dot = (a) => a[0] * F.O[0] + a[1] * F.O[1] + a[2] * F.O[2],
        dm = (C.S.d[0] + C.S.d[1]) / 2;
      U.set(
        [
          ...F.U,
          -dot(F.U) - C.u0,
          ...F.V,
          -dot(F.V) - C.v0,
          ...F.N,
          -dot(F.N) - dm,
          (r.at.x + 0.5) / at.W,
          (r.at.y + 0.5) / at.H,
          1 / C.cell / at.W,
          1 / C.cell / at.H,
          1 / C.cell,
          (C.S.d[1] - C.S.d[0]) / 2 + 20,
          C.nu * C.cell,
          C.nv * C.cell,
          C.S.det ?? 1,
          C.S.slope ? 0 : P.farE,
          1 / (C.S.dscale || 1),
          C.S.sun ?? 1,
        ],
        16 + n * 24,
      );
    });
    const ub = ctx.buffer(U, 64 | 8);
    names.forEach((n, i) =>
      ctx.watch?.('rku_' + n, U[i], (v) => {
        U[i] = +v;
        dev.queue.writeBuffer(ub, 0, U);
      }),
    );
    const samp = dev.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      maxAnisotropy: 4,
    });
    return {
      stats,
      claimAt,
      //
      landCode: (code) =>
        code
          .replace(
            'let lu = moist + 0.25 * n1.z + 0.2 * n2.z + 0.2 * cav;',
            'let lu = mix(moist + 0.25 * n1.z + 0.2 * n2.z + 0.2 * cav, 0.3 + 0.5 * fcCv.w + 0.15 * n2.z, fcT0.w * fcU[3].x);',
          )
          .replace(
            'let shr = smoothstep(0.1, 0.6, 0.25 + 0.5 * n2.w + 0.4 * h +',
            'let shr = smoothstep(0.1, 0.6, 0.25 + mix(0.5 * n2.w, 1.4 * (fcCv.w - 0.55), fcT0.w * fcU[3].x) + 0.4 * h +',
          )
          .replace(
            'o.model = clamp(-0.7 * cav - 0.35 * rel * rock, -1.2, 1.0);',
            'o.model = clamp(-0.7 * cav * (1.0 - 0.7 * fcT0.w * rock) - 0.35 * rel * rock * (1.0 - fcT0.w), -1.2, 1.0);',
          )
          .replace(
            '{ let con = ',
            '{ let fcK = fcT0.w * fcU[3].x; c *= mix(1.0, 1.25 - 0.55 * fcCv.w, fcK); v *= mix(1.0, 1.12 - 0.25 * fcCv.w, fcK); let con = (1.0 + 0.12 * fcK) * ',
          ),
      shade: {
        wgsl: wgsl(list.length, box, +(ctx.param?.('rkcheck', 0) ?? 0)),
        scree: true,
        bindings: [
          { binding: 0, layout: { visibility: 2, buffer: { type: 'uniform' } }, resource: { buffer: ub } },
          {
            binding: 1,
            layout: { visibility: 2, texture: { sampleType: 'float', viewDimension: '2d-array' } },
            resource: tex.createView({ dimension: '2d-array' }),
          },
          { binding: 2, layout: { visibility: 2, sampler: { type: 'filtering' } }, resource: samp },
          { binding: 3, layout: { visibility: 2, texture: { sampleType: 'uint' } }, resource: itex.createView() },
          { binding: 4, layout: { visibility: 2, texture: { sampleType: 'float' } }, resource: dtex.createView() },
        ],
      },
    };
  },
};

//
function matches(api, list, data) {
  let bad = 0,
    n = 0;
  const o = [0, 0, 0];
  list.forEach((S, i) => {
    const C = wrapChart(S, data[i]);
    for (let k = 0; k < C.CN; k += 97) {
      if (!C.hit[k]) continue;
      C.world(C.u0 + (k % C.cu) * C.cc, C.v0 + ((k / C.cu) | 0) * C.cc, C.D[k], o);
      n++;
      if (Math.abs(api.H(o[0], o[2]) - o[1]) > 6 + api.cell(o[0], o[2])) bad++;
    }
  });
  return n > 0 && bad < n * 0.1;
}
