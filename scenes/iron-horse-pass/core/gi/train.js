//
//
//
//
import * as L from '../../layout.js';
import { OFF, steamChain } from '../lit/ext.js';
import { cloudCode, NOCLOUD } from './train-cloud.js';
import { moveAt } from '../eng/open-spread-cull.js';
import world from './world.js';
import { PROXY } from './train-proxy.js';
import { patchTrain } from './train-patch.js';
import {
  NV,
  NB,
  NW,
  NS,
  PS,
  PH,
  PZ,
  GW,
  GH,
  TW,
  TH,
  TD,
  EC,
  EL,
  RS,
  RL,
  GLAT,
  ELAT,
  VEHF,
  HEADF,
  UN,
  ENVN,
  latOf,
  COMP,
  trace,
} from './train-trace.js';

//
//
//
export const K = {
  on: 1,
  weight: 2,
  ground: 1,
  body: 1,
  dbg: 0,
  run: 1,
  many: 0,
  cull: 1,
  r0: 0.8,
  r1: 0.9,
  fl: 1.0,
  cl: 1,
  ease: 0.8,
  trim: 1,
};

const LAYOUT = [
  { binding: 75, layout: { texture: { viewDimension: '3d' } } },
  { binding: 76, layout: { texture: {} } },
];
let tex = null,
  route = null;

const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer);
function half(v) {
  f32[0] = v;
  const x = u32[0],
    s = (x >>> 16) & 0x8000,
    e = ((x >>> 23) & 255) - 112,
    m = x & 0x7fffff;
  if (e <= 0) return s;
  if (e >= 31) return s | 0x7bff;
  return s | (e << 10) | (m >>> 13);
}
//
const tone = (c) => {
  const m = Math.max(...c),
    k = Math.min(1.25, 0.62 / Math.max(m, 0.1));
  return c.map((x) => x * Math.max(k, 1));
};

//
function buildRoute(eng, s0, len) {
  const ctx = eng.ctx || {},
    T = ctx.terrain,
    W = ctx.works || {},
    A = W.ascent,
    D = W.deck;
  const open = W.track?.open || [L.TRESTLE?.sStart ?? -50, L.TRESTLE?.sEnd ?? 200];
  const bal = W.track?.ballastHalf ?? 2.1;
  const H = new Float32Array(RS * RL),
    C = new Float32Array(RS * RL),
    S = new Float32Array(RS * RL).fill(1);
  const lats = Array.from({ length: RL }, (_, j) => latOf(((j + 0.5) / RL) * 2 - 1, ELAT));
  for (let i = 0; i < RS; i++) {
    const s = s0 + ((i + 0.5) / RS) * len,
      p = L.trackPos(s),
      d = L.trackTangent(s),
      dl = Math.hypot(d[0], d[2]) || 1,
      rx = -d[2] / dl,
      rz = d[0] / dl;
    const trestle = s > open[0] && s < open[1],
      via = A && s > A.s0 - 3 && s < A.s1 + 3;
    for (let j = 0; j < RL; j++) {
      const l = lats[j],
        al = Math.abs(l),
        k = j * RS + i;
      let x = p[0] + rx * l,
        z = p[2] + rz * l;
      let y = T?.heightAt ? T.heightAt(x, z) : p[1] - 0.6;
      if (al > 6) {
        const m = moveAt(x, y, z);
        if (m[0] || m[1] || m[2]) {
          x -= m[0];
          z -= m[2];
          y = T.heightAt(x, z) + m[1];
        }
      }
      let h = Math.max(-60, Math.min(40, y - p[1])),
        cv = 1,
        so = 1;
      if (al > 3 && T?.coverAt && (j % 2 === 0 || i % 2 === 0)) {
        const c = T.coverAt(x, z) || {};
        cv = 1 + Math.min(1, (c.soil || 0) + (c.grass || 0) + (c.forest || 0) * 0.7);
      } else if (al > 3) cv = C[k - 1] || 1;
      if (trestle) {
        const hw = D?.halfWidth ?? 1.55,
          wk = D?.walkway;
        if (al < hw || (wk && Math.abs(l - wk.lat) < wk.halfWidth)) {
          h = D?.top ?? -0.14;
          cv = 3;
          so = 0.65;
        }
      } else if (via) {
        if (al < (A.deckHalf ?? 2.7) + 0.2) {
          h = -0.15;
          cv = al > (A.deckHalf ?? 2.7) - 0.5 ? 1 : 0;
          so = 0.98;
        }
      } else if (h > -4) {
        const bed = -0.15 - Math.max(0, al - bal + 0.5) * 0.6;
        if (bed > h || al < bal) {
          h = Math.max(h, bed);
          if (al < bal + 0.6) cv = 0;
        }
      }
      if (A?.walls)
        for (const w of A.walls) if (s > w.s0 && s < w.s1 && Math.abs(l - w.lat) < 0.6) h = Math.max(h, -0.6);
      H[k] = h;
      C[k] = cv;
      S[k] = so;
    }
  }
  const out = new Uint16Array(RS * RL * 4);
  for (let j = 0; j < RL; j++)
    for (let i = 0; i < RS; i++) {
      const k = j * RS + i,
        a = Math.max(0, j - 1),
        b = Math.min(RL - 1, j + 1);
      let sl = (H[b * RS + i] - H[a * RS + i]) / (lats[b] - lats[a]);
      if (Math.abs(lats[j]) < 2.5 || Math.abs(H[b * RS + i] - H[a * RS + i]) > 3) sl = 0;
      out[k * 4] = half(H[k]);
      out[k * 4 + 1] = half(Math.max(-3, Math.min(3, sl)));
      out[k * 4 + 2] = half(C[k]);
      out[k * 4 + 3] = half(S[k]);
    }
  return out;
}

const STANDIN = `struct GiSplit { sky: vec3f, full: vec3f, shot: vec3f, held: f32, vis: f32, w: f32 };
fn giSplit(p: vec3f, n: vec3f) -> GiSplit { return GiSplit(vec3f(0.0), vec3f(0.0), vec3f(0.0), 1.0, 1.0, 0.0); }`;

export default {
  assets: [],
  layout: LAYOUT,
  comp: COMP,
  patch: (code, label, swap) => (code.includes('fn bd_apply(') ? code : patchTrain(code, swap)),
  bindings(dev) {
    tex = dev.createTexture({
      label: 'gi-train',
      size: [TW, TH, TD],
      dimension: '3d',
      format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC,
    });
    route = dev.createTexture({
      label: 'gi-train-route',
      size: [RS, RL],
      format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    return [
      { ...LAYOUT[0], resource: tex.createView() },
      { ...LAYOUT[1], resource: route.createView() },
    ];
  },
  async init(eng, GI) {
    const dev = eng.device,
      common = eng.ctx?.commonWGSL;
    if (!common || !eng.light?.ub || !tex) return null;
    GI.train = K;
    const ub = dev.createBuffer({ size: UN * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const eb = dev.createBuffer({ size: ENVN * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const U = new Float32Array(UN * 4);
    //
    const wt = dev.createTexture({
      size: [TW, TH, TD],
      dimension: '3d',
      format: 'rgba16float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC,
    });
    const V = GPUShaderStage.COMPUTE;
    const e0 = { binding: 0, visibility: V, buffer: {} },
      e1 = { binding: 1, visibility: V, texture: {} },
      e5 = { binding: 5, visibility: V, buffer: {} };
    const HEAD =
      '\n@group(0) @binding(72) var<uniform> giU: array<vec4f, 64>;\nfn giOn() -> bool { return giU[0].x > 0.5; }\nfn giQ() -> f32 { return giU[0].y; }\n';
    const make = async (split, cloud) => {
      const layA = dev.createBindGroupLayout({
        entries: [e0, e1, { binding: 2, visibility: V, buffer: { type: 'storage' } }, ...(cloud ? [e5] : [])],
      });
      const layB = dev.createBindGroupLayout({
        entries: [
          e0,
          e1,
          { binding: 3, visibility: V, buffer: { type: 'read-only-storage' } },
          {
            binding: 4,
            visibility: V,
            storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' },
          },
        ],
      });
      const plA = dev.createPipelineLayout({ bindGroupLayouts: [eng.bgl, layA] }),
        plB = dev.createPipelineLayout({ bindGroupLayouts: [eng.bgl, layB] });
      const module = dev.createShaderModule({
        code: common + HEAD + trace(split, cloud || NOCLOUD),
        label: 'train-gi',
      });
      const mk = (layout, entryPoint) =>
        dev.createComputePipelineAsync({ label: 'gi-' + entryPoint, layout, compute: { module, entryPoint } });
      return {
        layA,
        layB,
        cloud: !!cloud,
        P: await Promise.all([mk(plA, 'csEnv'), mk(plB, 'csGround'), mk(plB, 'csProbe'), mk(plA, 'csFar')]),
      };
    };
    let M = null,
      split = !!world.comp;
    const cl = eng.bold ? await cloudCode(common) : null;
    const tries = [[world.comp, cl], ...(cl ? [[world.comp, null]] : []), [null, null]].filter(
      (t, i, a) => t[0] || i === a.length - 1,
    );
    for (const [sp, c] of tries) {
      try {
        M = await make(sp || STANDIN, c);
        split = !!sp;
        break;
      } catch (e) {
        console.warn('gi train: ' + (e?.message || e));
      }
    }
    if (!M) return null;
    const { P, layA, layB } = M;
    const live = split && /@binding/.test(world.comp);
    const r0 = { binding: 0, resource: { buffer: ub } },
      r1 = { binding: 1, resource: route.createView() };
    let bgA = null,
      fogU = null;
    const groupA = () => {
      if (!bgA || (M.cloud && fogU !== eng.fogU)) {
        fogU = eng.fogU;
        bgA = dev.createBindGroup({
          layout: layA,
          entries: [
            r0,
            r1,
            { binding: 2, resource: { buffer: eb } },
            ...(M.cloud ? [{ binding: 5, resource: { buffer: fogU } }] : []),
          ],
        });
      }
      return bgA;
    };
    const bgB = dev.createBindGroup({
      layout: layB,
      entries: [r0, r1, { binding: 3, resource: { buffer: eb } }, { binding: 4, resource: wt.createView() }],
    });
    GI.trainRes = { tex, eb, U, split: live, cloud: M.cloud };
    GI.mb = (GI.mb || 0) + (TW * TH * TD * 16 + RS * RL * 8 + eb.size) / 1e6;
    const dur = L.DURATION || 35,
      total = PROXY.reduce((a, v) => a + v.len, 0);
    const rs0 = Math.max(L.TRACK_S_MIN ?? -1e4, L.trainFrontS(0) - total - 30),
      rs1 = Math.min(L.TRACK_S_MAX ?? 1e4, L.trainFrontS(dur) + 30),
      rlen = rs1 - rs0;
    let built = false,
      active = false,
      nx = 128,
      ny = 16,
      nv = 0,
      g0 = 0,
      g1 = 0,
      layers = 3,
      v0 = 0,
      v1 = 0;
    const shape = PROXY.map((X) => {
      const bx = X.boxes.slice(0, NB),
        bd = bx.filter((x) => x[6] > 0.5 && x[1] - x[0] > 1.2),
        B2 = bd.length ? bd : bx;
      return {
        bx,
        s0: Math.min(...B2.map((x) => x[0])),
        s1: Math.max(...B2.map((x) => x[1])),
        top: Math.max(...bx.map((x) => x[3])),
        hw: Math.max(...B2.map((x) => x[4])),
      };
    });
    const build = () => {
      if (built) return;
      built = true;
      const t0 = performance.now();
      dev.queue.writeTexture({ texture: route }, buildRoute(eng, rs0, rlen), { bytesPerRow: RS * 8 }, [RS, RL]);
      GI.stats.trainRouteMs = performance.now() - t0;
    };
    return {
      ready() {
        build();
      },
      frameUniform(FU, fr) {
        const lt = eng.light,
          G = GI.U;
        active = !!(K.on && GI.live !== 0 && eng.train?.bodies && FU[173] > 0 && lt.u[OFF.dyn] > 0);
        G[96] = active ? 1 : 0;
        if (!active) return;
        build();
        //
        lt.u[OFF.tune] = 0;
        lt.u[OFF.tune + 1] = 0;
        lt.u[OFF.tune + 3] = 0;
        dev.queue.writeBuffer(lt.ub, OFF.tune * 4, lt.u, OFF.tune, 4);
        const B = eng.train.bodies(fr.t);
        nv = Math.min(B.length, NV, PROXY.length);
        const q = GI.q,
          si = G[2],
          tight = si === 1 || si === 7,
          trim = K.trim > 0;
        v0 = nv;
        v1 = 0;
        nx = Math.min(GW, Math.round(((160 + 128 * q) * (tight ? 0.8 : 1.05)) / 8) * 8);
        ny = q > 0.4 || si === 1 ? 24 : 16;
        const hiq = K.many > 0;
        if (hiq) {
          nx = GW;
          ny = GH;
        }
        const grid = hiq ? 32 : Math.round((5 + 2 * q) * (tight ? 0.8 : 1)),
          rays = hiq ? 1024 : Math.round((24 + 32 * q) * (tight ? 0.75 : 1)),
          steps = hiq ? 32 : Math.round(7 + 3 * q);
        let off = 0,
          lo = 1e9,
          hi = -1e9;
        const bl = [1e9, 1e9, 1e9],
          bh = [-1e9, -1e9, -1e9];
        const VP = FU.subarray(32, 48);
        for (let i = 0; i < nv; i++) {
          const b = B[i],
            X = PROXY[i],
            Y = shape[i],
            len = b.halfLen * 2,
            ax = (eng.train.vehicles?.[i]?.axles || []).slice(0, NW);
          const sf = L.trackProject(b.pos[0], b.pos[2])[0] + b.halfLen;
          const o = (HEADF + i * VEHF) * 4;
          U.set(
            [
              sf,
              len,
              ax.length,
              Y.bx.length,
              ...tone(X.alb),
              0.2126 * X.alb[0] + 0.7152 * X.alb[1] + 0.0722 * X.alb[2],
              ...tone(X.low),
              0,
              sf - Y.s1,
              sf - Y.s0,
              Y.top,
              Y.hw,
            ],
            o,
          );
          //
          Y.bx.forEach((x, m) => {
            const gear = x[2] < 0.05 && ax.length;
            U.set(
              [
                sf - x[1],
                sf - x[0],
                gear ? 0.25 : x[2],
                x[3],
                gear ? Math.min(x[4], 1.05) : x[4],
                gear ? x[5] * 0.75 : x[5],
                x[6],
                0,
              ],
              o + 16 + m * 8,
            );
          });
          ax.forEach((a, m) => U.set([sf - a.station, a.radius], o + 16 + NB * 8 + m * 2));
          G[(29 + i) * 4] = len;
          G[(29 + i) * 4 + 1] = sf;
          off = sf - len;
          //
          const c = [0, 1, 3].map((r) => VP[r] * b.pos[0] + VP[4 + r] * b.pos[1] + VP[8 + r] * b.pos[2] + VP[12 + r]);
          const m = (b.halfLen + 14) * Math.max(1, Math.hypot(VP[0], VP[4], VP[8]), Math.hypot(VP[1], VP[5], VP[9]));
          if (!K.cull || (c[2] > -m && Math.abs(c[0]) < c[2] + m && Math.abs(c[1]) < c[2] + m)) {
            v0 = Math.min(v0, i);
            v1 = Math.max(v1, i + 1);
            lo = Math.min(lo, off - 16);
            hi = Math.max(hi, sf + 16);
            const e = b.halfLen + (tight ? 18 : 26);
            for (let k = 0; k < 3; k++) {
              bl[k] = Math.min(bl[k], b.pos[k] - (k === 1 ? 14 : e));
              bh[k] = Math.max(bh[k], b.pos[k] + (k === 1 ? 9 : e));
            }
          }
        }
        const s0 = off - 14,
          top = U[HEADF * 4] + 14,
          span = top - s0;
        g0 = Math.max(0, Math.floor((((lo - s0) / span) * nx) / 8) * 8);
        g1 = Math.min(nx, Math.ceil(((hi - s0) / span) * nx));
        if (hi < lo) g0 = g1 = 0;
        //
        if (trim && v1 > v0) {
          v0 = Math.max(0, v0 - 1);
          v1 = Math.min(nv, v1 + 1);
        } else {
          v0 = 0;
          v1 = nv;
        }
        //
        let ns = 0;
        {
          //
          let ch = [];
          try {
            const src = eng.parts?.find(
              (p) => !p.failed && typeof p.steamShadow === 'function' && !eng.skip.has(p.name),
            );
            ch =
              (eng.lighting?.steam
                ? eng.lighting.steam(fr.t)
                : src
                  ? src.steamShadow(fr.t)
                  : src === undefined && eng.parts?.some((p) => p.name === 'plume')
                    ? steamChain(eng, fr.t)
                    : []) || [];
          } catch {
            ch = [];
          }
          for (const c of ch) {
            if (ns >= NS) break;
            if (!c?.a || !c?.b || !(c.rb > 0)) continue;
            const m = [0, 1, 2].map((k) => (c.a[k] + c.b[k]) / 2),
              tp = L.trackProject(m[0], m[2]),
              ty = L.trackPos(tp[0])[1];
            const r = Math.max(
              0.8,
              (c.ra + c.rb) * 0.5 + Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]) * 0.3,
            );
            U.set([tp[0], m[1] - ty, tp[1], r, Math.min(1, (c.density ?? 0.4) * 1.2), 0, 0, 0], (8 + ns * 2) * 4);
            ns++;
          }
        }
        //
        const look = GI.LK?.blue != null;
        U.set(
          [
            s0,
            span,
            nv,
            nx,
            ny,
            grid,
            rays,
            GLAT,
            GI.K.bounce,
            K.weight * K.ground,
            K.fl,
            0.5,
            rs0,
            1 / rlen,
            off - 16,
            span + 16,
            0,
            0,
            steps,
            v0,
            look ? GI.LK.warm : 0,
            look ? GI.LK.blue : 0,
            K.ease,
            0,
            look ? K.cl : 0,
            live ? 1 : 0,
            ns,
            0,
            g0,
            g1,
            ns ? 0.5 : 0,
            0,
          ],
          0,
        );
        G.set(
          [
            1,
            s0,
            1 / span,
            K.dbg,
            nx,
            ny,
            GLAT,
            nv,
            g1 > g0 ? K.weight * K.ground : 0,
            K.body,
            bl[0],
            bl[1],
            rs0,
            1 / rlen,
            bl[2],
            bh[0],
            off,
            bh[1],
            bh[2],
            0,
          ],
          96,
        );
        const Wk = eng.ctx?.works || {},
          op = Wk.track?.open || [L.TRESTLE?.sStart ?? -50, L.TRESTLE?.sEnd ?? 200];
        G[122] = K.r0;
        G[123] = K.r1;
        G[126] = trim ? 1 : 0;
        G.set([0, 0, op[0], op[1]], 156);
        layers = top > op[0] && s0 < op[1] ? 3 : 2;
        G[118] = Wk.ascent?.s0 ?? 1e5;
        G[119] = Wk.ascent?.s1 ?? 1e5;
        dev.queue.writeBuffer(ub, 0, U);
      },
      beforeMain(e) {
        if (!active || !K.run) return;
        const c = e.beginComputePass({ label: 'gi-train' });
        c.setBindGroup(0, eng.mainView.bg);
        c.setBindGroup(1, groupA());
        c.setPipeline(P[0]);
        c.dispatchWorkgroups(1, EC);
        c.setPipeline(P[3]);
        c.dispatchWorkgroups(v1);
        c.setBindGroup(1, bgB);
        if (K.ground > 0 && g1 > g0) {
          c.setPipeline(P[1]);
          c.dispatchWorkgroups(Math.ceil((g1 - g0) / 8), Math.ceil(ny / 8), layers);
        }
        c.setPipeline(P[2]);
        c.dispatchWorkgroups(Math.ceil(((v1 - v0) * PS * PH * PZ) / 16));
        c.end();
        if (g1 > g0)
          e.copyTextureToTexture({ texture: wt, origin: [g0, 0, 0] }, { texture: tex, origin: [g0, 0, 0] }, [
            g1 - g0,
            GH * layers,
            1,
          ]);
        e.copyTextureToTexture({ texture: wt, origin: [0, 0, 1] }, { texture: tex, origin: [0, 0, 1] }, [
          TW,
          PH * 2,
          TD - 1,
        ]);
      },
      dispose() {
        ub.destroy();
        wt.destroy();
        eb.destroy();
        tex?.destroy();
        route?.destroy();
        tex = route = null;
      },
    };
  },
};
