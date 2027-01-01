import { spreadFlow } from './open-tex-flow.js';
import { movedBox } from '../../core/eng/open-spread-cull.js';
import { dressRiver, riverOn } from '../terrain/dress/river.js';
//
import { sampleChannel } from './channel.js';
import { prepare, fallbackFlow } from './solve.js';
import { compileFlow, runFlow } from './gpuflow.js';
import { traceMeshes } from './trace.js';
import { compilePass, waterLayout, KINDS } from './pass.js';
import { fogHook, SPRAY_RANGE } from './shader.js';
import { cascadeOpts, shapeCascade, driveCascade, CASCADE_KNOBS } from './cascade.js';
import { declaredReach, declaredPlan, otherRocks } from './cascadereach.js';
import { drawRocks } from './cascaderocks.js';
import { cascadeLod } from './cascadewgsl.js';
import { chasmWater } from './chasm-water.js';

function worker() {
  let w = null,
    id = 0;
  const pend = new Map();
  const inline = (job) => import('./jobs.js').then((m) => m.runJob(job));
  try {
    w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }) => {
      const p = pend.get(data.id);
      if (!p) return;
      pend.delete(data.id);
      data.err ? p.rej(new Error(data.err)) : p.res(data.out);
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      w?.terminate();
      w = null;
      for (const p of pend.values()) inline(p.job).then(p.res, p.rej);
      pend.clear();
    };
  } catch {
    w = null;
  }
  return {
    run: (job) =>
      w
        ? new Promise((res, rej) => {
            pend.set(++id, { res, rej, job });
            w.postMessage({ id, job });
          })
        : inline(job),
    close() {
      w?.terminate();
      w = null;
    },
  };
}
const visible = (pl, b0, b = movedBox(b0)) =>
  !pl ||
  pl.every(
    (p) =>
      p[0] * (p[0] > 0 ? b[3] : b[0]) + p[1] * (p[1] > 0 ? b[4] : b[1]) + p[2] * (p[2] > 0 ? b[5] : b[2]) + p[3] >= 0,
  );
const boxDist = (c, b) =>
  Math.hypot(
    Math.max(b[0] - c[0], 0, c[0] - b[3]),
    Math.max(b[1] - c[1], 0, c[1] - b[4]),
    Math.max(b[2] - c[2], 0, c[2] - b[5]),
  );
function readWind(ctx) {
  const ok = (v) => {
    if (!v) return null;
    const a = v.length >= 3 ? [v[0], v[2]] : v.length === 2 ? [v[0], v[1]] : [v.x ?? v.vx, v.z ?? v.vz];
    return Number.isFinite(a[0] + a[1]) ? a : null;
  };
  try {
    let w =
      ctx.physics?.wind || (typeof ctx.layout.makeWind === 'function' ? ctx.layout.makeWind(ctx.layout.WIND) : null);
    const v = w && (ok(w) || ok(w.mean) || ok(w.base) || ok(w.velocity) || ok(w.vel));
    if (v) return v;
  } catch {}
  //
  const d = ok(ctx.layout.WIND) || [0, 0],
    l = Math.hypot(d[0], d[1]);
  return l > 1e-6 ? [(d[0] / l) * 3.5, (d[1] / l) * 3.5] : [0, 0];
}

//
function trimRim(B) {
  const ST = 12,
    CV = 10,
    cut = 0.02,
    V = B.V,
    I = B.I,
    more = [],
    nv0 = V.length / ST,
    edge = new Map();
  const at = (i, j) => {
    if (i > j) {
      const q = i;
      i = j;
      j = q;
    }
    const key = i * 4194304 + j;
    let m = edge.get(key);
    if (m !== undefined) return m;
    const u = (cut - V[i * ST + CV]) / (V[j * ST + CV] - V[i * ST + CV]);
    m = nv0 + more.length / ST;
    for (let k = 0; k < ST; k++) more.push(V[i * ST + k] + (V[j * ST + k] - V[i * ST + k]) * u);
    edge.set(key, m);
    return m;
  };
  const out = new Uint32Array(I.length * 2),
    seen = new Map();
  let w = 0;
  for (const c of B.chunks)
    c.trim = c.lods.map(([s, n]) => {
      let r = seen.get(s);
      if (r) return r;
      const s0 = w;
      for (let o = s; o < s + n; o += 3) {
        const a = I[o],
          b = I[o + 1],
          d = I[o + 2];
        if (V[a * ST + CV] >= cut && V[b * ST + CV] >= cut && V[d * ST + CV] >= cut) {
          out[w++] = a;
          out[w++] = b;
          out[w++] = d;
          continue;
        }
        const t = [a, b, d],
          on = t.map((i) => V[i * ST + CV] >= cut);
        if (!on[0] && !on[1] && !on[2]) continue;
        const P = [];
        for (let e = 0; e < 3; e++) {
          const f = (e + 1) % 3;
          if (on[e]) P.push(t[e]);
          if (on[e] !== on[f]) P.push(at(t[e], t[f]));
        }
        for (let e = 2; e < P.length; e++) {
          out[w++] = P[0];
          out[w++] = P[e - 1];
          out[w++] = P[e];
        }
      }
      seen.set(s, (r = [s0, w - s0]));
      return r;
    });
  const W = new Float32Array(V.length + more.length);
  W.set(V);
  W.set(more, V.length);
  return { V: W, I: out.slice(0, w) };
}

export default {
  name: 'water',
  startEarly: 'terrain', //
  async init(ctx) {
    if (ctx.baking || !ctx.terrain) return {};
    const dev = ctx.device,
      L = ctx.layout,
      T = ctx.terrain,
      ref = ctx.quality === 'ref',
      seed = 1;
    const P_ = (k, d) => (ctx.param ? ctx.param(k, d) : d);
    const stats = {};
    let t0 = performance.now();
    const tStart = t0;
    const lap = (n) => {
      const t = performance.now();
      stats[n] = Math.round(t - t0);
      t0 = t;
    };
    let cT = 0,
      fT = 0;
    const fP = compileFlow(dev)
      .finally(() => {
        fT = performance.now() - tStart;
      })
      .catch((e) => {
        console.warn('water: flow solver unavailable', e);
        return null;
      });
    const bgl = waterLayout(dev),
      lists = KINDS(ref);
    const cw = chasmWater(ctx, lists);
    const passP =
      P_('waterPost', 1) && ctx.frameBGL && ctx.commonWGSL
        ? compilePass(
            ctx,
            dev,
            bgl,
            lists,
            (l) => l.label === 'water-falls' || l.group === 'water-falls' || (l.label === 'water-far' && riverOn(ctx)),
          )
            .finally(() => {
              cT = performance.now() - tStart;
            })
            .catch((e) => {
              console.warn('water: falling back to opaque draw', e);
              return null;
            })
        : Promise.resolve(null);
    const wk = worker(),
      wk2 = worker();
    const detP = wk.run({ kind: 'detail', seed });
    detP.catch(() => {});
    let C = null;
    try {
      const v = P_('waterVirtual', -1);
      C = sampleChannel(T, L, {
        seed,
        cells: 100000,
        /*                                                         */ virtual: v < 0 ? undefined : v,
        cascade: cascadeOpts(P_, declaredReach(L, T)),
      });
    } catch (e) {
      console.warn('water: could not read the river from terrain', e);
    }
    if (!C) {
      wk.close();
      wk2.close();
      return { stats: { empty: true } };
    }
    lap('sample');
    shapeCascade(C, seed, { ...cascadeOpts(P_, declaredPlan(L, T)), drawn: await otherRocks(P_) });
    //
    if (C.falls?.length !== 0 && !cw?.owns(C))
      passP.then((f) => f?.need((l) => l.label === 'water-falls' || l.group === 'water-falls')).catch(() => {});
    const P = prepare(C, seed);
    driveCascade(C, P);
    lap('prep');
    let S;
    try {
      const F = await fP;
      S = F ? await runFlow(F, C, P) : fallbackFlow(C, P);
    } catch (e) {
      console.warn('water: flow solve failed', e);
      S = fallbackFlow(C, P);
    }
    lap('solve');
    const B = await wk2.run({ kind: 'build', C, P, S, seed });
    lap('build');
    //
    const G = (T.grids || [])
      .filter((g) => g.heights)
      .map((g) => {
        const n = Math.min(256, g.n),
          st = g.n / n,
          h = new Float32Array(n * n);
        for (let j = 0; j < n; j++)
          for (let i = 0; i < n; i++)
            h[j * n + i] = g.heights[Math.floor((j + 0.5) * st) * g.n + Math.floor((i + 0.5) * st)];
        return { n, half: g.half, h };
      });
    const hzP = G.length
      ? wk2.run({ kind: 'env', st: B.stations, G, sun: Array.from(L.SUN_DIR || [0, 1, 0]) })
      : Promise.resolve(new Uint16Array(48 * 64 * 4));
    const [det, hz] = await Promise.all([detP, hzP]);
    wk.close();
    wk2.close();
    lap('wait');
    await cw?.build(C, B, det);
    const owned = [];
    const own = (o) => (owned.push(o), o);
    const tex = (w, h, layers, mips = 1) =>
      own(dev.createTexture({ size: [w, h, layers], format: 'rgba16float', mipLevelCount: mips, usage: 6 }));
    const put = (t, d, w, h, layer, mipLevel = 0) =>
      dev.queue.writeTexture({ texture: t, mipLevel, origin: [0, 0, layer] }, d, { bytesPerRow: w * 8 }, [w, h]);
    const DN = 1 << (det[0].length - 1);
    const field = tex(C.NX, C.NZ, B.layers.length);
    B.layers.forEach((l, i) => put(field, l, C.NX, C.NZ, i));
    const detail = tex(DN, DN, det.length, det[0].length);
    det.forEach((ms, i) => ms.forEach((m, k) => put(detail, m, DN >> k, DN >> k, i, k)));
    const env = tex(48, 64, 1);
    put(env, hz, 48, 64, 0);
    //
    let brA = [0, 0, 0, 1],
      brB = [0, 0, 0, 0],
      grade = 0;
    if (L.TRESTLE && L.trackAt && L.trackPos) {
      const sp = L.SPANS?.[0] || { s0: L.TRESTLE.sStart, s1: L.TRESTLE.sEnd, depth: 4 },
        sc = (sp.s0 + sp.s1) / 2,
        o = L.trackPos(sc),
        a = L.trackPos(sc - 5),
        b = L.trackPos(sc + 5),
        l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      brA = [...o, (b[0] - a[0]) / l];
      brB = [(b[2] - a[2]) / l, L.TRESTLE.sStart - sc, L.TRESTLE.sEnd - sc, (sp.depth || 3.5) + 1];
      grade = (b[1] - a[1]) / l;
    }
    await ctx.afterPhysics;
    const wind = readWind(ctx);
    //
    const U = new Float32Array([
      0.29,
      0.17,
      0.3,
      0.8,
      0.11,
      0.115,
      0.11,
      0,
      1,
      1,
      1.3,
      0.3,
      1,
      1,
      0,
      1,
      ...brA,
      ...brB,
      0.13,
      0.125,
      0.12,
      0,
      wind[0],
      wind[1],
      C.dx,
      B.lookup[4],
      C.W,
      C.NZ * C.dx,
      grade,
      0,
      ...B.lookup.slice(0, 4),
    ]);
    const knobs = [
      ...(C.cascade ? CASCADE_KNOBS(C, U) : []),
      ['waterRough', 8],
      ['waterFoam', 9],
      ['waterLight', 10],
      ['waterRefl', 11],
      ['waterDisp', 12],
      ['waterWet', 13],
      ['waterDebug', 14],
    ];
    const defs = knobs.map(([, i]) => U[i]);
    const ubo = own(dev.createBuffer({ size: U.byteLength, usage: 64 | 8 }));
    const sync = (force) => {
      let ch = force;
      knobs.forEach(([k, i], n) => {
        const v = P_(k, defs[n]);
        if (Number.isFinite(v) && Math.fround(v) !== U[i]) {
          U[i] = v;
          ch = true;
        }
      });
      if (ch) dev.queue.writeBuffer(ubo, 0, U);
    };
    sync(true);
    const buf = (d, u) =>
      own(
        ctx.buffer
          ? ctx.buffer(d, u)
          : (() => {
              const b = dev.createBuffer({ size: d.byteLength, usage: u, mappedAtCreation: true });
              new Uint8Array(b.getMappedRange()).set(new Uint8Array(d.buffer, d.byteOffset, d.byteLength));
              b.unmap();
              return b;
            })(),
      );
    const rowsB = buf(B.rows, 128),
      litTex = own(dev.createTexture({ size: [8, 256, 3], format: 'rgba16float', usage: 16 | 4 })),
      litBuf = buf(B.cache, 128);
    const lin = { minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat' };
    const bind = dev.createBindGroup({
      layout: bgl,
      entries: [
        { buffer: ubo },
        ...[field, detail, env].map((t) => t.createView({ dimension: '2d-array' })),
        dev.createSampler({ ...lin, addressModeV: 'repeat', maxAnisotropy: ref ? 8 : 4 }),
        dev.createSampler({ ...lin, addressModeV: 'clamp-to-edge' }),
        { buffer: rowsB },
        litTex.createView({ dimension: '2d-array' }),
      ].map((resource, binding) => ({ binding, resource })),
    });
    const byName = Object.fromEntries(lists.map((l) => [l.label, l]));
    const add = (label, draw) => {
      byName[label].draw = draw;
    };
    spreadFlow(C, B.V);
    const vb = buf(B.V, 32),
      ib = buf(B.I, 16);
    if (byName['water-mirror'])
      add('water-mirror', (pass, view) => {
        pass.setVertexBuffer(0, vb);
        pass.setIndexBuffer(ib, 'uint32');
        for (const c of B.chunks)
          if (visible(view.planes, c.b)) {
            const [s, k] = c.lods[2];
            if (k) pass.drawIndexed(k, 1, s);
          }
      });
    const T_ = byName['water-surface'].trim ? trimRim(B) : null,
      tv = T_ ? buf(T_.V, 32) : null,
      ti = T_ ? buf(T_.I, 16) : null;
    add('water-surface', (pass, view) => {
      const L_ = T_ && view.own; //
      pass.setVertexBuffer(0, L_ ? tv : vb);
      pass.setIndexBuffer(L_ ? ti : ib, 'uint32');
      const ps = ((view.pxScale || 1300) / C.dx) * (ref ? 2 : 1); //
      for (const c of B.chunks) {
        if (!visible(view.planes, c.b)) continue;
        const bd = Math.max(boxDist(view.camPos, c.b), 1),
          px = (ps / bd) * (B.cascade ? cascadeLod(bd, ref) : 1);
        const [s, k] = (L_ ? c.trim : c.lods)[px > 6 ? 0 : px > 3 ? 1 : px > 1.8 ? 2 : 3];
        if (k) pass.drawIndexed(k, 1, s);
      }
    });
    if (B.FI.length) {
      const fv = buf(B.FV, 32),
        fi = buf(B.FI, 16);
      const d = (pass) => {
        pass.setVertexBuffer(0, fv);
        pass.setIndexBuffer(fi, 'uint32');
        pass.drawIndexed(B.FI.length);
      };
      add('water-falls', d);
      add('water-fallsoft', d);
    }
    if (B.far.I.length) {
      const fv = buf(B.far.V, 32),
        fi = buf(B.far.I, 16);
      add('water-far', (pass, view) => {
        pass.setVertexBuffer(0, fv);
        pass.setIndexBuffer(fi, 'uint32');
        for (const c of B.far.chunks) if (visible(view.planes, c.b)) pass.drawIndexed(c.l[1], 1, c.l[0]);
      });
    }
    if (dressRiver(ctx, C) && byName['water-far']) add('water-far', null);
    drawRocks(ctx, B.rocks, own);
    add('water-wet', (pass) => {
      if (U[13] > 0) pass.draw(3);
    });
    if (B.spray.length) {
      const sb = buf(B.spray, 32);
      add('water-spray', (pass, view) => {
        pass.setVertexBuffer(0, sb);
        for (const c of B.sch)
          if (boxDist(view.camPos, c.b) < (c.far ? 500 : SPRAY_RANGE) && visible(view.planes, c.b))
            pass.draw(6, c.n, 0, c.s);
      });
    }
    //
    let post = null;
    let mkP = await passP;
    if (mkP?.need)
      try {
        await mkP.need((l) => !!l.draw);
      } catch (e) {
        console.warn('water: falling back to opaque draw', e);
        mkP = null;
      }
    if (mkP) post = mkP(bind, U, [...B.chunks, ...B.far.chunks, ...(cw?.chunks || [])], { tex: litTex, buf: litBuf });
    if (cw)
      post = await cw.attach(post, litTex, own, async (v, i, n) => {
        const d = (p) => {
          p.setVertexBuffer(0, v);
          p.setIndexBuffer(i, 'uint32');
          p.drawIndexed(n);
        };
        add('water-falls', d);
        add('water-fallsoft', d);
        await mkP?.need?.((l) => !!l.draw);
      });
    lap('pipes');
    if (!post)
      for (const l of lists
        .filter((l) => l.draw && !l.postOnly)
        .sort((x, y) => (x.kind === 'spray') - (y.kind === 'spray')))
        ctx.addDrawable({
          label: l.label,
          code: fogHook(ctx.commonWGSL) + l.mk(false),
          bindGroupLayout: bgl,
          bindGroup: bind,
          vertexBuffers: l.vb,
          layer: l.kind === 'solid' ? 'opaque' : 'transparent',
          order: l.kind === 'wet' ? -10 : -5,
          cullMode: l.cullMode,
          draw: l.draw,
        });
    Object.assign(stats, {
      compile: Math.round(cT),
      flowCompile: Math.round(fT),
      gen: B.ms,
      total: Math.round(performance.now() - tStart),
      Q: +P.Q.toFixed(1),
      grid: [C.NX, C.NZ, +C.dx.toFixed(2)],
      stride: C.stride,
      flatBed: C.flatBed,
      fallback: C.fallback,
      structure: +C.structure.toFixed(3),
      virtual: +C.virt.toFixed(2),
      white: +B.whiteMean.toFixed(2),
      tris: B.chunks.reduce((a, c) => a + c.lods[1][1], 0) / 3,
      spray: B.spray.length / 8,
      falls: B.falls.length,
      post: !!post,
      boulders: C.boulders.length,
      cascade: B.cascade,
    });
    if (ctx.dev !== false) console.log('water', JSON.stringify(stats));
    //
    const fr = C.fr;
    const find = (x, z) => {
      let bj = 0,
        b = 1e18;
      for (let j = 0; j < C.NZ; j += 12) {
        const d = (fr[4 * j] - x) ** 2 + (fr[4 * j + 1] - z) ** 2;
        if (d < b) {
          b = d;
          bj = j;
        }
      }
      const j0 = bj;
      for (let j = Math.max(0, j0 - 12); j <= Math.min(C.NZ - 1, j0 + 12); j++) {
        const d = (fr[4 * j] - x) ** 2 + (fr[4 * j + 1] - z) ** 2;
        if (d < b) {
          b = d;
          bj = j;
        }
      }
      const ex = x - fr[4 * bj],
        ez = z - fr[4 * bj + 1];
      if (Math.abs(ex * fr[4 * bj + 2] + ez * fr[4 * bj + 3]) > 1) return -1;
      const i = Math.floor((ex * fr[4 * bj + 3] - ez * fr[4 * bj + 2] + C.W / 2) / C.dx);
      return i < 0 || i >= C.NX ? -1 : bj * C.NX + i;
    };
    const api = (ctx.water = {
      falls: B.falls,
      discharge: P.Q,
      stats,
      at(x, z) {
        const k = find(x, z);
        return k >= 0 && B.extra[4 * k] > 0
          ? { y: B.surface[k], depth: B.extra[4 * k], flow: [B.vel[2 * k], B.vel[2 * k + 1]], white: B.white[k] }
          : null;
      },
      //
      along(s) {
        const j = Math.max(0, Math.min(C.NZ - 1, Math.floor((s + C.mid) / C.dx)));
        return { pos: [fr[4 * j], B.rows[8 * j + 4], fr[4 * j + 1]], dir: [fr[4 * j + 2], fr[4 * j + 3]] };
      },
    });
    await import('./riverrocks.js')
      .then((m) => (cw ? cw.rocks(m.riverRocks, ctx, { own, water: api }) : m.riverRocks(ctx, { own, water: api })))
      .catch((e) => console.warn('river rocks failed', e));
    return {
      ...api,
      traceInput: (t) => ({ meshes: traceMeshes(C, B, B.extra, t || 0) }),
      ...(post
        ? { [ctx.features?.preTransparent ? 'preTransparent' : 'post']: post.run, resize: post.warm, lazyCopy: true }
        : {}),
      update() {
        if (ctx.features?.liveParams) sync(false);
      },
      dispose() {
        post?.dispose();
        for (const o of owned) o.destroy();
      },
    };
  },
};
