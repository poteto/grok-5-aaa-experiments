import { storageBuffer, uniformBuffer, shader, indexBuffer } from '../../../engine/gpu.js';
import { OPAQUE_TARGETS, DEPTH_STATE } from '../../../engine/renderer.js';
import * as COMPILE from '../../../engine/compile.js';
import { LOD_WGSL } from '../../lod/wgsl.js';
import { clamp, sstep, hash2 } from '../util.js';
import { STRAND } from '../wgsl.js';
import { packBoughs, ERR, LEVELS } from './boughs.js';
import { CHUNK, COMMON, DRAW, cardLight, lightOf } from './wgsl.js';
import { REACH, ROOM, TOL, wanted, knobsOf, lookOf, build, awayFrom } from './controls.js';

const MAXC = 2048,
  MAXK = 8192,
  SW = 12;
const CARD = 'treesStrand';

function cardShader(r, dev, code, label) {
  const hooks = r.keyHooks,
    late = r.keyLate;
  if (!hooks || !late) return shader(dev, code, label);
  const as = (l) => (l === label ? CARD : l);
  r.keyHooks = hooks.map((e) => ({ ...e, name: e.name, shader: (c, l) => e.shader(c, as(l)) }));
  r.keyLate = (c, l) => late(c, as(l));
  try {
    return shader(dev, code, label);
  } finally {
    r.keyHooks = hooks;
    r.keyLate = late;
  }
}

export function nearBoughs(ctx, mod, H) {
  if (!wanted(ctx) || !H.L?.loaded) return null;
  try {
    return mount(ctx, mod, H);
  } catch (e) {
    fail(ctx, e);
    return null;
  }
}
function fail(ctx, e) {
  const m = '[boughs] ' + (e?.stack || e);
  console.warn(m);
  if (ctx.options?.filmStrict) (globalThis.__filmErrors ||= []).push(m);
}

function mount(ctx, mod, H) {
  const t0 = performance.now(),
    r = ctx.renderer,
    dev = r.device,
    W = ctx.world,
    L = H.L,
    P = knobsOf(ctx),
    { S, lib, ID, IW, list } = H;
  const SU = new Uint32Array(S.buffer, S.byteOffset, S.length);
  const models = lib.map((A) => {
    if (!A || A.kind === 'birch' || A.crown || A.stand || A.valley || !A.fine?.[1]) return null;
    const cards = [];
    let len = 0;
    for (let k = A.s0 + A.fine[0]; k < A.s0 + A.fine[0] + A.fine[1]; k++) {
      const o = k * SW,
        tile = (SU[o + 9] & 255) - 1;
      if (tile < 10 || tile > 15) continue;
      const l = Math.hypot(S[o + 4] - S[o], S[o + 5] - S[o + 1], S[o + 6] - S[o + 2]);
      len += l;
      cards.push({
        s: k,
        tile,
        c: [(S[o] + S[o + 4]) / 2, (S[o + 1] + S[o + 5]) / 2, (S[o + 2] + S[o + 6]) / 2],
        l,
        rank: ((SU[o + 9] >> 16) & 255) / 255,
      });
    }
    return cards.length ? { cards, len: Math.sqrt((len / cards.length) * (A.h || 5) * 0.12) } : null;
  });
  if (!models.some(Boolean)) return null;
  const tu = /struct TU \{[^}]*\};?/.exec(H.HEAD)?.[0];
  if (!tu) throw new Error('tree uniforms not found');
  const lay = (vis, es) =>
    dev.createBindGroupLayout({
      entries: es.map(([binding, type]) => ({ binding, visibility: vis, buffer: { type } })),
    });
  const RO = 'read-only-storage',
    UN = 'uniform';
  const lC = lay(4, [
    [0, UN],
    [1, RO],
    [3, RO],
    [7, RO],
    [10, RO],
    [12, UN],
    [13, RO],
    [14, 'storage'],
  ]);
  const lD = lay(3, [
    [0, UN],
    [12, UN],
    [14, RO],
    [15, RO],
    [16, RO],
  ]);
  const own = [],
    keep = (b) => (own.push(b), b);
  const mk = (size, label) =>
    keep(dev.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label }));
  const ub = keep(uniformBuffer(dev, 32, 'boughU')),
    inB = mk(MAXC * 32, 'boughIn'),
    cB = mk(MAXC * 192, 'boughCards'),
    kB = mk(MAXK * 16, 'boughChunks');
  const bind = (layout, es) =>
    dev.createBindGroup({ layout, entries: es.map(([binding, buffer]) => ({ binding, resource: { buffer } })) });
  const gC = bind(lC, [
    [0, H.ubo],
    [1, H.insts],
    [3, H.strands],
    [7, H.archs],
    [10, H.twigs],
    [12, ub],
    [13, inB],
    [14, cB],
  ]);
  const Q = new Uint32Array(CHUNK * 6);
  for (let i = 0; i < CHUNK; i++) {
    const v = i * 4;
    Q.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], i * 6);
  }
  const qb = keep(indexBuffer(dev, Q, 'boughQ'));
  const st = {
    drawn: 0,
    base: 0,
    trees: 0,
    source: 0,
    draws: 0,
    buildMs: 0,
    mb: 0,
    levels: [0, 0, 0, 0],
    ready: 0,
    shared: 0,
  };
  const body = cardLight(STRAND);
  const lightPipe = (b) =>
    dev.createComputePipelineAsync({
      label: 'boughLight',
      layout: r.pipelineLayout([lC]),
      compute: {
        module: cardShader(r, dev, H.HEAD + LOD_WGSL + COMMON + lightOf(b), 'boughLight'),
        entryPoint: 'bgPrep',
      },
    });
  const md = shader(dev, H.common + tu + '\n@group(2) @binding(0) var<uniform> U: TU;\n' + COMMON + DRAW, 'bough');
  const drawPipe = dev.createRenderPipelineAsync({
    label: 'bough',
    layout: r.pipelineLayout([lD]),
    vertex: { module: md, entryPoint: 'bgVs' },
    fragment: {
      module: md,
      entryPoint: 'bgFs',
      targets: [
        {
          format: OPAQUE_TARGETS[0].format,
          blend: {
            color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
            alpha: { srcFactor: 'zero', dstFactor: 'one' },
          },
        },
        { format: OPAQUE_TARGETS[1].format, writeMask: 0 },
      ],
    },
    depthStencil: { format: DEPTH_STATE.format, depthWriteEnabled: false, depthCompare: 'greater' },
  });
  st.shared = body ? 1 : 0;
  const litPipe = body
    ? lightPipe(body).catch((e) => {
        console.warn('[boughs] card light not taken: ' + (e?.message || e));
        st.shared = 0;
        return lightPipe(null);
      })
    : lightPipe(null);
  let B = null,
    gD = null,
    pC = null,
    pD = null,
    dead = false,
    sig = '';
  const job = build(new URL('./worker.js', import.meta.url), packBoughs);
  const ready = Promise.all([job.done, litPipe, drawPipe])
    .then(([b, c, d]) => {
      if (dead) return;
      const eB = keep(storageBuffer(dev, b.data, 'boughE'));
      gD = bind(lD, [
        [0, H.ubo],
        [12, ub],
        [14, cB],
        [15, eB],
        [16, kB],
      ]);
      B = b;
      pC = c;
      pD = d;
      st.ready = 1;
      st.buildMs = Math.round(performance.now() - t0);
      st.mb = +((b.data.byteLength + MAXC * 224 + MAXK * 16) / 1048576).toFixed(1);
      for (let i = 0; i < H.N0; i++) {
        const m = models[H.trees[i].a];
        if (m && Math.hypot(H.TX[i], H.TZ[i]) < 110) st.source += m.cards.length * b.list[0].levels[0].n * 2;
      }
      tell();
    })
    .catch((e) => {
      if (!dead) fail(ctx, e);
    });
  try {
    COMPILE.deferLoad(ready);
  } catch {}
  const inF = new Float32Array(MAXC * 8),
    inU = new Uint32Array(inF.buffer),
    K = new Uint32Array(MAXK * 4),
    U = new Float32Array(8);
  const on = () => !!B && P.on > 0 && L.on('crown');
  const world = (i, p) => {
    const o = i * IW,
      s = ID[o + 3],
      g = ID[o + 10],
      x = p[0] * g,
      z = p[2] * g,
      y = p[1] * s,
      h = Math.max(y, 0);
    return [
      (ID[o + 4] * x - ID[o + 5] * z) * s + ID[o + 6] * h + ID[o],
      y + ID[o + 1],
      (ID[o + 5] * x + ID[o + 4] * z) * s + ID[o + 7] * h + ID[o + 2],
    ];
  };
  const seen = (v, c, rr) => {
    if (v.planes) for (const p of v.planes) if (p[0] * c[0] + p[1] * c[1] + p[2] * c[2] + p[3] < -rr) return false;
    return true;
  };
  const behind = (i, V) => {
    const z = (H.TX[i] - V.eye[0]) * V.fwd[0] + (H.TY[i] - V.eye[1]) * V.fwd[1] + (H.TZ[i] - V.eye[2]) * V.fwd[2];
    return 1 - sstep(1.5, 2.7, (z - 1.5) / Math.max(V.focus, 3));
  };
  const O = {};
  function choose(geo, v, room, V, away) {
    const reach = Math.max(0.05, +P.reach || 1) / Math.max(0.01, +P.lodScale || 1),
      cand = [],
      trees = [];
    for (const e of geo) {
      const M = models[e.a];
      if (!M) continue;
      const s = ID[e.i * IW + 3],
        x = e.d / v.ppu / (M.len * s) / reach;
      if (x > REACH) continue;
      const w = (1 - sstep(REACH * 0.4, REACH, x)) * behind(e.i, V) * away;
      if (w < 0.01) continue;
      const i = e.i,
        rr = H.TR[i] + 0.5;
      let m = 1e9;
      for (const p of v.planes || []) m = Math.min(m, p[0] * H.TX[i] + p[1] * H.TY[i] + p[2] * H.TZ[i] + p[3]);
      const edge = sstep(-rr, -rr * 0.4, m);
      const T = { e, w, cards: [], n3: 0 };
      trees.push(T);
      const band = 0.25 * e.keep + 0.02;
      for (const c of M.cards) {
        if (e.keep < 0.999 && c.rank > e.keep + band * 0.5) continue;
        const p = world(e.i, c.c),
          l = c.l * s,
          vis = seen(v, p, l * 0.7);
        const d = Math.max(0.2, Math.hypot(p[0] - v.eye[0], p[1] - v.eye[1], p[2] - v.eye[2]));
        V.at(p[0], p[1], p[2], l * 0.6, O);
        let wt = O.soft * edge;
        if (e.keep < 0.999) wt *= clamp((e.keep - c.rank) / band + 0.5, 0, 1);
        if (!vis && wt <= 0) continue;
        const ids = B.byTile[c.tile],
          tp = B.list[ids[Math.floor(hash2(c.s, e.i, 3) * ids.length)]];
        const b = { c, tp, d, x: (d / v.ppu / l / reach) * (1.5 - 0.7 * O.mid), T, wt, vis };
        T.cards.push(b);
        cand.push(b);
        T.n3 += tp.levels[LEVELS - 1].n * wt * sstep(0, 0.6, w);
      }
      if (trees.length >= 16) break;
    }
    const out = new Map();
    if (!cand.length) return out;
    let base = 0;
    for (const T of trees) {
      const k = base <= 0 ? 1 : 1 - sstep(room * 0.55, room * 1.0, base + T.n3 * 0.5) * sstep(0, room * 0.3, base);
      base += T.n3 * (T.e.fade ?? 1);
      T.w *= k;
      const c = sstep(0, 0.6, T.w);
      for (const b of T.cards) b.wt *= c;
    }
    const live = cand.filter((b) => b.T.w > 0.01);
    if (!live.length) return out;
    const lvAt = (x) => {
      let l = 0;
      for (let i = 1; i < LEVELS; i++) {
        const r = Math.log2((x * TOL) / ERR[i]);
        l += sstep(-0.7, 0.3, r);
      }
      return l;
    };
    let x0 = 1e9,
      xs = 0,
      xw = 0;
    for (const b of live) {
      x0 = Math.min(x0, b.x);
      const w = b.wt / (b.x * b.x * b.x * b.x + 1e-16);
      xs += b.x * w;
      xw += w;
    }
    if (xw > 0) x0 = xs / xw;
    for (const b of live) b.pk = 0.6 + 1.2 * sstep(x0 * 0.8, x0 * 2.5, b.x);
    const xk = (b, k) => b.x * Math.exp(k * b.pk);
    const cost = (k) => {
      let n = 0;
      for (const b of live) {
        if (b.wt <= 0) continue;
        const l = lvAt(xk(b, k)),
          i = Math.min(LEVELS - 2, Math.floor(l)),
          L2 = b.tp.levels,
          m = l - i;
        n +=
          (L2[i].n * (1 - m) +
            L2[i + 1].n * m +
            0.3 * Math.min(L2[i].n - L2[i + 1].n, L2[i].n + L2[i + 1].n) * Math.sin(m * 3.1416)) *
          b.wt;
      }
      return n;
    };
    let k = 0;
    if (cost(0) > room) {
      let a = 0,
        z = 6;
      for (let i = 0; i < 16; i++) {
        const m = (a + z) / 2;
        if (cost(m) > room) a = m;
        else z = m;
      }
      k = z;
    }
    for (const T of trees) {
      if (T.w <= 0.01) continue;
      T.cards = T.cards.filter((b) => b.vis);
      for (const b of T.cards) {
        const l = lvAt(xk(b, k));
        b.lv = Math.min(LEVELS - 1, Math.floor(l));
        b.mix = b.lv < LEVELS - 1 ? l - b.lv : 0;
      }
      T.cards.sort((a, b) => b.d - a.d);
      out.set(T.e.i, T);
    }
    return out;
  }
  let nc = 0,
    nk = 0,
    els = 0,
    runs = [],
    emitted = false;
  const put = (b, lv, lo, hi) => {
    const e = b.T.e,
      o = nc * 8,
      R = b.tp.levels[lv];
    inU[o] = e.i;
    inU[o + 1] = b.c.s;
    inF[o + 2] = e.keep;
    inF[o + 3] = (e.fade ?? 1) * b.T.w;
    inF[o + 4] = lo;
    inF[o + 5] = hi;
    inF[o + 6] = lv;
    inF[o + 7] = b.tp.hw;
    const span = (a, z) => {
      for (let j = a; j < z && nk < MAXK; j += CHUNK, nk++) {
        K[nk * 4] = nc;
        K[nk * 4 + 1] = R.at + j;
        K[nk * 4 + 2] = Math.min(CHUNK, z - j);
      }
      els += z - a;
    };
    if (lo < 0 && hi > 1) span(0, R.n);
    else {
      const h = ((Math.imul(b.c.s, 2654435761) + Math.imul(e.i, 40503)) >>> 16) / 65536;
      let a = -1;
      for (let g = 0; g <= 16; g++) {
        let held = false;
        if (g < 16) {
          const f = g * 0.618034 + h,
            gs = (f - Math.floor(f)) * 0.75,
            g0 = 0.15 + gs * 0.7,
            g1 = g0 + 0.175;
          held = lo >= 0 ? lo < g1 + 0.15 : hi > g0 - 0.15;
        }
        if (held && a < 0) a = R.g[g];
        else if (!held && a >= 0) {
          span(a, R.g[g]);
          a = -1;
        }
      }
    }
    nc++;
    st.levels[lv]++;
  };
  const take = (T) => {
    const k0 = nk;
    st.trees++;
    for (const b of T.cards) {
      if (nc + 2 > MAXC) break;
      st.base += 2;
      if (b.mix > 0.002 && b.mix < 0.998) {
        put(b, b.lv, b.mix, 2);
        put(b, b.lv + 1, -1, b.mix);
      } else put(b, b.mix >= 0.998 ? b.lv + 1 : b.lv, -1, 2);
    }
    if (nk > k0) runs.push({ at: list.cmds.length, k0, n: nk - k0 });
  };
  const tell = () =>
    L.report('boughs', {
      drawn: st.drawn,
      base: st.base,
      source: st.source,
      clusters: nc,
      draws: st.draws,
      buildMs: st.buildMs,
      mb: st.mb,
    });
  const clear = () => {
    nc = nk = els = 0;
    runs = [];
    st.levels = [0, 0, 0, 0];
    st.trees = st.drawn = st.base = st.draws = 0;
  };
  function emit(f, geo, groups, one) {
    emitted = true;
    clear();
    const away = on() ? awayFrom(H.shots?.(), f) : 0;
    const cur =
      away > 0.01
        ? choose(geo, L.view(f, 'crown', 0.05), Math.max(1000, +P.room || ROOM) / 2.2, lookOf(r, f), away)
        : null;
    for (const s of groups) {
      const c0 = list.cmds.length;
      one(s);
      if (!cur?.size || !s.b.some((e) => cur.has(e.i))) continue;
      let n = -1;
      for (let k = c0; k < list.cmds.length; k++) {
        const d = list.cmds[k];
        if (d.core) continue;
        if (n < 0) {
          n = 0;
          for (let j = 0; j < d.n; j++) {
            const o = (d.s0 + j) * 4,
              T = cur.get(list.u[o]);
            if (T && T.w >= 0.99) continue;
            const to = (d.s0 + n++) * 4;
            if (to !== o) list.u.copyWithin(to, o, o + 4);
            if (T) list.f[to + 1] *= 1 - T.w;
          }
        }
        d.n = n;
      }
      for (const e of s.b) {
        const T = cur.get(e.i);
        if (T) take(T);
      }
    }
    if (nc) {
      U.set([nc, +P.gain || 1, +P.cover || 1, P.snow, L.mode(), P.form, P.dust, 0]);
      dev.queue.writeBuffer(ub, 0, U);
      dev.queue.writeBuffer(inB, 0, inF, 0, nc * 8);
      dev.queue.writeBuffer(kB, 0, K, 0, nk * 4);
    }
    st.drawn = els * 2;
    st.draws = runs.length;
    tell();
  }
  const update = mod.update,
    draw = mod.drawTransparent,
    dispose = mod.dispose;
  mod.update = function (f) {
    const now = on() ? [P.lodScale, P.room, P.reach, P.gain, P.cover, P.snow, P.form, P.dust].join() : '';
    if (now !== sig) {
      sig = now;
      H.key('');
    }
    emitted = false;
    const key = H.key();
    const res = update.call(this, f);
    if (!emitted && st.trees && H.key() !== key) {
      clear();
      tell();
    }
    if (nc) {
      const enc = dev.createCommandEncoder(),
        cp = enc.beginComputePass();
      cp.setPipeline(pC);
      cp.setBindGroup(0, r.frameBG);
      cp.setBindGroup(1, r.emptyBG);
      cp.setBindGroup(2, gC);
      cp.dispatchWorkgroups(Math.ceil(nc / 64));
      cp.end();
      dev.queue.submit([enc.finish()]);
    }
    return res;
  };
  mod.drawTransparent = function (p, ...a) {
    if (!runs.length || !shown) return draw.call(this, p, ...a);
    const cmds = list.cmds;
    list.cmds = [];
    try {
      draw.call(this, p, ...a);
    } finally {
      list.cmds = cmds;
    }
    let j = 0,
      mine = -1;
    const set = (m) => {
      if (mine === m) return;
      mine = m;
      p.setBindGroup(1, r.emptyBG);
      p.setPipeline(m ? pD : H.pipe);
      p.setBindGroup(2, m ? gD : list.bg);
      p.setIndexBuffer(m ? qb : H.idx, 'uint32');
    };
    const flush = (upto) => {
      while (j < runs.length && runs[j].at <= upto) {
        set(1);
        p.drawIndexed(CHUNK * 6, runs[j].n, 0, 0, runs[j].k0);
        j++;
      }
    };
    for (let i = 0; i < cmds.length; i++) {
      flush(i);
      const d = cmds[i];
      if (!d.n) continue;
      set(0);
      p.drawIndexed(d.cnt * 6, d.n, (d.first / 4) * 6, 0, d.s0);
    }
    flush(1e9);
  };
  const api = { emit, stats: st, params: P };
  const setOn = mod.setOn;
  let shown = true;
  if (setOn)
    mod.setOn = function (v) {
      shown = !!v;
      return setOn.call(this, v);
    };
  mod.dispose = function () {
    dead = true;
    job.stop();
    clear();
    B = gD = pC = pD = null;
    for (const b of own) b.destroy();
    own.length = 0;
    if (W.boughs === api) delete W.boughs;
    if (W.tunables?.boughs === P) delete W.tunables.boughs;
    return dispose?.call(this);
  };
  (W.tunables ||= {}).boughs = P;
  W.boughs = api;
  return api;
}
