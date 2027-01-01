import { heightSource } from './heighttex.js';
import { createPlan } from './plan.js';
import { createRush, followRush, watchHands } from './rush.js';

import { createBaker, fetchLayout, BLOCK, CHAIN } from './baker.js';
import { FINE, LOOK } from './layers.js';
import { STATE } from './shade.js';
import { colonyMaps, MAP_N, MAP_COUNT, clumpVolume, volMips, VOL_N } from './macro.js';
import { fitColonies } from './colony.js';
import { seenTable, plainTable } from './seen.js';
import * as WC from '../../water/color.js';
export { STATE };
import { FTCFG } from './config.js';
import { qualityAt, COST, COST_ABS, textureConsumers, registerTextures } from './quality.js';
import { reliefMaps, REL_COUNT } from './relief.js';
import { frustumPlanes } from '../lib/instancer.js';

export const ftConfig = (o) =>
  o === false || o === 0 ? { ...FTCFG, on: false } : { ...FTCFG, ...(o && typeof o === 'object' ? o : {}) };

export function skinOf(raw, LIKE, SKIN0, br) {
  const lay = LIKE[raw];
  if (br) return lay === 6 || lay === 9 || lay === 0 ? SKIN0 + 2 : SKIN0;
  if (raw === 0 || raw === 13) return SKIN0 + 1;
  if (lay === 7) return SKIN0 + 3;
  return raw;
}
export function survey(LAYERS, LIKE, SKIN0, grain) {
  const NL = LAYERS.length,
    map = new Map(),
    rec = [];
  const CELL = 1.0;
  return {
    rec,
    add(buf, bytes = buf.byteLength) {
      const n = Math.floor(bytes / 32);
      if (!n) return;
      const ab = buf.buffer || buf,
        off = buf.byteOffset || 0;
      const F = new Float32Array(ab, off, n * 8),
        U = new Uint32Array(ab, off, n * 8),
        I8 = new Int8Array(ab, off, n * 32),
        I16 = new Int16Array(ab, off, n * 16);
      const step = Math.max(1, Math.min(24, n >> 6));
      for (let v = 0; v < n; v += step) {
        const raw = Math.min((U[v * 8 + 7] >> 16) & 31, NL - 1),
          br = I8[v * 32 + 15] > 0;
        const sk = skinOf(raw, LIKE, SKIN0, br),
          L = LAYERS[sk],
          ux = (I16[v * 16 + 8] / 32767) * 32.767 * L[3];
        const s =
          (ux < 0 ? Math.min(1.4, Math.max(0.3, -ux)) : Math.min(1.4, Math.max(0.75, ux))) / L[1] / (br ? grain : 1);
        const x = F[v * 8],
          y = F[v * 8 + 1],
          z = F[v * 8 + 2];
        const key =
          (((Math.floor(x / CELL) + 512) * 1024 + (Math.floor(z / CELL) + 512)) * 256 + (Math.floor(y / CELL) + 128)) *
            32 +
          sk;
        let r = map.get(key);
        if (r === undefined) {
          r = rec.length;
          map.set(key, r);
          rec.push(x, y, z, x, y, z, sk, s);
        } else {
          if (x < rec[r]) rec[r] = x;
          else if (x > rec[r + 3]) rec[r + 3] = x;
          if (y < rec[r + 1]) rec[r + 1] = y;
          else if (y > rec[r + 4]) rec[r + 4] = y;
          if (z < rec[r + 2]) rec[r + 2] = z;
          else if (z > rec[r + 5]) rec[r + 5] = z;
          if (s < rec[r + 7]) rec[r + 7] = s;
        }
      }
    },
    done() {
      map.clear();
      return Float32Array.from(rec);
    },
  };
}

function mips(src, n) {
  const out = [src];
  let cur = src,
    s = n;
  while (s > 1) {
    const h = s >> 1,
      nx = new Uint8Array(h * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < h; x++) {
        const a = (y * 2 * s + x * 2) * 4,
          b = a + s * 4,
          o = (y * h + x) * 4;
        for (let c = 0; c < 4; c++) nx[o + c] = (cur[a + c] + cur[a + 4 + c] + cur[b + c] + cur[b + 4 + c] + 2) >> 2;
      }
    out.push(nx);
    cur = nx;
    s = h;
  }
  return out;
}

export async function createFineTex(engine, d, { LAYERS, LIKE, raw, parts, texA, cells, cfg, seen, data }) {
  const NL = LAYERS.length,
    t0 = performance.now();
  let base = new Uint8Array(NL * 256 * 256 * 4);
  let o = 0;
  for (const p of parts) {
    base.set(p.a[0], o);
    o += p.a[0].length;
  }
  const geoP = fetchLayout();
  let maps = colonyMaps(cfg.maps),
    vol = clumpVolume(cfg.maps);
  const sun = engine.sunDirWater ? engine.sunDirWater() : [0.3, 0.9, -0.2];
  let fit = fitColonies(seen, data, LIKE, sun, cfg.tone, maps, vol);
  const geo = await geoP;
  const K = createBaker(d, LAYERS, raw, base, geo);
  await K.ready;
  const BU = GPUBufferUsage,
    TU = GPUTextureUsage;
  const used = new Set();
  for (let i = 6; i < cells.length; i += 8) used.add(cells[i]);
  const list = [...used].sort((a, b) => a - b);
  const RB = 512,
    per = (RB / BLOCK) ** 2;
  const outN = 16;
  const out = d.createBuffer({ label: 'finetex.out', size: outN * CHAIN * 4, usage: BU.STORAGE | BU.COPY_SRC });
  const rd = d.createBuffer({ size: 256 * 256 * 4 * 4, usage: BU.MAP_READ | BU.COPY_DST });
  const stats = { layers: list.length, cells: cells.length / 8, means: {} };
  {
    let l = 0;
    for (const p of parts) {
      const cnt = p.a[0].length / (256 * 256 * 4);
      p.a.forEach((c, m) => {
        const s = 256 >> m;
        d.queue.writeTexture(
          { texture: texA, mipLevel: m, origin: [0, 0, NL + l] },
          c,
          { bytesPerRow: s * 4, rowsPerImage: s },
          [s, s, cnt],
        );
      });
      l += cnt;
    }
  }
  for (let i = 0; i < list.length; i += 4) {
    const grp = list.slice(i, i + 4),
      jobs = [];
    grp.forEach((l, g) => {
      for (let k = 0; k < per; k++)
        jobs.push({
          x: (k & 1) * 256,
          y: (k >> 1) * 256,
          w: 256,
          h: 256,
          res: RB,
          part: l,
          off: (g * 4 + k) * CHAIN,
          stride: 256,
        });
    });
    const enc = d.createCommandEncoder();
    K.reset();
    K.bake(enc, jobs, out, true);
    jobs.forEach((j, q) => enc.copyBufferToBuffer(out, (j.off + 65536) * 4, rd, q * 65536, 65536));
    d.queue.submit([enc.finish()]);
    await rd.mapAsync(GPUMapMode.READ);
    const M = new Uint8Array(rd.getMappedRange());
    grp.forEach((l, g) => {
      const img = new Uint8Array(256 * 256 * 4);
      for (let k = 0; k < 4; k++)
        for (let y = 0; y < 128; y++)
          img.set(
            M.subarray((g * 4 + k) * 65536 + y * 512, (g * 4 + k) * 65536 + y * 512 + 512),
            (((k >> 1) * 128 + y) * 256 + (k & 1) * 128) * 4,
          );
      const ch = mips(img, 256);
      ch.forEach((c, m) => {
        const s = 256 >> m;
        d.queue.writeTexture({ texture: texA, mipLevel: m, origin: [0, 0, NL + l] }, c, { bytesPerRow: s * 4 }, [
          s,
          s,
          1,
        ]);
      });
      stats.means[l] = Array.from(ch[8]);
    });
    rd.unmap();
  }
  rd.destroy();
  K.reset();
  const mid = d.createTexture({
    label: 'finetex.mid',
    size: [MAP_N, MAP_N, MAP_COUNT + REL_COUNT],
    format: 'rgba8unorm',
    mipLevelCount: 9,
    usage: TU.TEXTURE_BINDING | TU.COPY_DST,
  });
  const put = (list) =>
    (list.length === MAP_COUNT && list.relief ? [...list, ...reliefMaps(list)] : list).forEach((img, l) =>
      mips(img, MAP_N).forEach((c, m) => {
        const s = MAP_N >> m;
        d.queue.writeTexture({ texture: mid, mipLevel: m, origin: [0, 0, l] }, c, { bytesPerRow: s * 4 }, [s, s, 1]);
      }),
    );
  put(maps);
  const volT = d.createTexture({
    label: 'finetex.clumps',
    dimension: '3d',
    size: [VOL_N, VOL_N, VOL_N],
    format: 'rgba8unorm',
    mipLevelCount: 7,
    usage: TU.TEXTURE_BINDING | TU.COPY_DST,
  });
  const sendVol = () =>
    volMips(vol, VOL_N).forEach((c, m) => {
      const s = VOL_N >> m;
      d.queue.writeTexture({ texture: volT, mipLevel: m }, c, { bytesPerRow: s * 4, rowsPerImage: s }, [s, s, s]);
    });
  sendVol();
  const colB = d.createBuffer({ label: 'finetex.colonies', size: fit.out.byteLength, usage: BU.STORAGE | BU.COPY_DST });
  d.queue.writeBuffer(colB, 0, fit.out);
  fit = maps = vol = seen = data = parts = null;
  const WD = engine.waterDebug,
    slot = (await import('../../water/common.js').catch(() => null))?.WU?.col;
  let RT = plainTable(),
    rkey = '';
  const respond = (over = cfg.seen) => {
    const W = WD?.W,
      C = WD?.color?.live || WD?.color?.settings;
    if (!W || !C || slot == null || !WC.CAL_X) return;
    const tab = (i) => Array.from(W.subarray((slot + i) * 4, (slot + i) * 4 + 4));
    const key = [
      tab(5)[3],
      ...tab(WC.CAL_X),
      ...tab(WC.CAL_X + 2),
      tab(WC.COL_P + 2 * WC.COL_T + 12)[0],
      C.contrast,
      JSON.stringify(over || 0),
    ].join();
    if (key === rkey || !(tab(5)[3] > 0)) return;
    rkey = key;
    RT = seenTable(tab, { slope: Math.min(3, Math.max(0.8, C.contrast)), shoulder: C.shoulder }, over);
  };
  const tier = (res, n, top) => ({
    res,
    n,
    top,
    levels: 3 - top,
    tex: d.createTexture({
      label: 'finetex.' + res,
      size: [res, res, Math.max(1, n)],
      format: 'rgba8unorm',
      mipLevelCount: 3 - top,
      usage: TU.TEXTURE_BINDING | TU.COPY_DST,
    }),
    slots: Array.from({ length: n }, (_, i) => ({ i, layer: -1, done: 0, total: (res / BLOCK) ** 2, seen: 0 })),
  });
  const HI = tier(2048, cfg.hi, 0),
    LO = tier(1024, cfg.lo, 1);
  for (const T of [HI, LO]) for (const s of T.slots) s.T = T;
  stats.gpuMB = +(
    cfg.hi * 22 +
    cfg.lo * 5.24 +
    NL * 0.35 +
    5.6 +
    10.5 +
    7.7 +
    NL * 0.52 +
    geo.byteLength / 2e6
  ).toFixed(1);
  const MT = new Float32Array(NL * 4);
  for (let l = 0; l < NL; l++) {
    let m = 0,
      h = 0,
      hh = 0,
      mh = 0,
      n = 0;
    const o = l * 65536 * 4;
    for (let i = 0; i < 65536; i += 7) {
      const a = base[o + i * 4 + 2] / 255,
        b = base[o + i * 4 + 3] / 255;
      h += a;
      m += b;
      hh += a * a;
      mh += a * b;
      n++;
    }
    h /= n;
    m /= n;
    const slope = (mh / n - h * m) / Math.max(hh / n - h * h, 1e-4);
    const [pg, sh] = LOOK[FINE[l].kind];
    const lean = FINE[l].kind === 6 ? 0.5 : -1;
    MT.set([m, Math.max(-1.2, Math.min(1.2, slope * lean * 0.8)), pg, sh], l * 4);
  }
  raw = base = null;
  const U = new Float32Array(STATE * 4),
    ub = d.createBuffer({ label: 'finetex.state', size: U.byteLength, usage: BU.UNIFORM | BU.COPY_DST });
  const shown = new Float32Array(NL).fill(3),
    want = new Float32Array(NL),
    held = new Array(NL).fill(null);
  const G = 8,
    grid = new Map();
  for (let i = 0; i < cells.length; i += 8) {
    const k = (Math.floor(cells[i] / G) + 256) * 4096 + Math.floor(cells[i + 2] / G) + 256;
    let a = grid.get(k);
    if (!a) grid.set(k, (a = []));
    a.push(i);
  }
  const pl = new Float32Array(24);
  const tanOf = (cam) => Math.tan(((cam.fovY ?? 50) < Math.PI ? cam.fovY : ((cam.fovY ?? 50) * Math.PI) / 180) / 2);
  let Q = qualityAt(cfg.q),
    credit = 0;
  const TOP = qualityAt(1);
  const nearPx = (q = Q) => cfg.look[15] * q.reach;
  function demand(cam, W, planes, at = Q) {
    W.fill(9);
    if (at.reach <= 0.02 || at.fine <= 0) return;
    const e = cam.position,
      k = ((2 * tanOf(cam)) / engine.height) * 2048 * cfg.sharp * 0.85;
    const nearD = (nearPx(at) * engine.height) / (2 * tanOf(cam));
    const reach = Math.min(60, 16 / (k * 0.6), nearD);
    const g0x = Math.floor((e[0] - reach) / G),
      g1x = Math.floor((e[0] + reach) / G),
      g0z = Math.floor((e[2] - reach) / G),
      g1z = Math.floor((e[2] + reach) / G);
    for (let gx = g0x; gx <= g1x; gx++)
      for (let gz = g0z; gz <= g1z; gz++) {
        const a = grid.get((gx + 256) * 4096 + gz + 256);
        if (!a) continue;
        for (let q = 0; q < a.length; q++) {
          const i = a[q],
            l = cells[i + 6],
            s = cells[i + 7] * k;
          const dx = Math.max(cells[i] - e[0], 0, e[0] - cells[i + 3]),
            dy = Math.max(cells[i + 1] - e[1], 0, e[1] - cells[i + 4]),
            dz = Math.max(cells[i + 2] - e[2], 0, e[2] - cells[i + 5]);
          const dist = Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz), 0.25);
          const lim = W[l] < 9 ? 2 ** W[l] : 16;
          if (dist > nearD) continue;
          if (dist * s >= lim) continue;
          let pen = 0;
          if (planes) {
            const cx = (cells[i] + cells[i + 3]) / 2,
              cy = (cells[i + 1] + cells[i + 4]) / 2,
              cz = (cells[i + 2] + cells[i + 5]) / 2;
            for (let p = 0; p < 16; p += 4)
              if (planes[p] * cx + planes[p + 1] * cy + planes[p + 2] * cz + planes[p + 3] < -1.5) {
                pen = 1.5;
                break;
              }
          }
          const lv = Math.log2(dist * s) + pen + api.bias + at.bias + api.pick;
          if (lv < W[l]) W[l] = lv;
        }
      }
  }
  function plan(W, W2) {
    const order = list
      .filter((l) => Math.min(W[l], W2 ? W2[l] + 0.25 : 9) - cfg.ahead < 3)
      .map((l) => [l, Math.min(W[l], W2 ? W2[l] + 0.25 : 9)])
      .sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    const P = new Map();
    let hi = HI.n,
      lo = LO.n;
    for (const [l, v] of order) {
      if (v - cfg.ahead < 1 && hi > 0) {
        P.set(l, HI);
        hi--;
      } else if (lo > 0) {
        P.set(l, LO);
        lo--;
      } else if (hi > 0) {
        P.set(l, HI);
        hi--;
      }
    }
    return P;
  }
  let frame = 0,
    made = 0;
  const jobs = [];
  function generate(enc, s, count) {
    const T = s.T,
      side = T.res / BLOCK;
    while (count > 0 && s.done < s.total) {
      const n = Math.min(count, outN, s.total - s.done);
      jobs.length = 0;
      for (let k = 0; k < n; k++) {
        const b = s.done + k;
        jobs.push({
          x: (b % side) * BLOCK,
          y: Math.floor(b / side) * BLOCK,
          w: BLOCK,
          h: BLOCK,
          res: T.res,
          part: s.layer,
          off: k * CHAIN,
          stride: BLOCK,
        });
      }
      if (K.room() < 1) return;
      K.bake(enc, jobs, out, true);
      for (const j of jobs) {
        let off = j.off,
          sz = BLOCK;
        for (let m = 0; m < T.levels; m++) {
          enc.copyBufferToTexture(
            { buffer: out, offset: off * 4, bytesPerRow: sz * 4 },
            { texture: T.tex, mipLevel: m, origin: [j.x >> m, j.y >> m, s.i] },
            [sz, sz, 1],
          );
          off += sz * sz;
          sz >>= 1;
        }
      }
      s.done += n;
      count -= n;
      made += n;
      stats.generated += n;
    }
  }
  stats.generated = 0;
  const find = (T, l) => T.slots.find((s) => s.layer === l);
  function claim(T, l, P) {
    let s = find(T, l);
    if (s) return s;
    let best = null;
    for (const c of T.slots) {
      if (c.layer < 0) {
        best = c;
        break;
      }
      if (P.get(c.layer) === T) continue;
      if (held[c.layer] === c && P.has(c.layer) && shown[c.layer] < 3 && !api.syncing) continue;
      if (!best || c.seen < best.seen) best = c;
    }
    if (!best) for (const c of T.slots) if (P.get(c.layer) !== T && (!best || c.seen < best.seen)) best = c;
    if (!best) return null;
    if (best.layer >= 0) {
      if (held[best.layer] === best) {
        held[best.layer] = null;
        shown[best.layer] = 3;
      }
      stats.evicted = (stats.evicted || 0) + 1;
    }
    best.layer = l;
    best.done = 0;
    best.seen = frame;
    return best;
  }
  let lastKey = '',
    lastE = null,
    lastT = -1;
  const cutDemand = new Map();
  function upcoming(t) {
    const tl = engine.timeline;
    if (!tl?.camera || engine.cameraIsOverride || !(cfg.prefetch > 0)) return null;
    const cuts = [...(tl.cuts || []), tl.duration];
    for (const c of cuts) {
      const left = c - t;
      if (!(left > 0 && left <= cfg.prefetch)) continue;
      let w = cutDemand.get(c);
      if (!w) {
        w = new Float32Array(NL);
        demand(tl.camera(c >= tl.duration ? 0 : c), w, null);
        cutDemand.set(c, w);
      }
      return w;
    }
    return null;
  }
  const sent = new Float32Array(U.length).fill(NaN);
  const tiers = { far: 400, rich: 0, home: 0 };
  function write() {
    U.fill(0);
    U[0] = api.on ? 1 : 0;
    U[1] = api.bias + Q.bias;
    U[2] = +api.tint || 0;
    U[3] = cfg.sharp;
    U[4] = cfg.far0;
    U[5] = cfg.far1;
    U[6] = api.force ?? -1;
    U[7] = cfg.macro * api.gain;
    U.set(cfg.look, 8);
    U.set(MT, 40 + 128);
    U.set(RT, 40 + 256);
    const kr = Math.max(Q.reach, 0.01);
    U[22] = cfg.look[14] * kr * (1 - 0.5 * Q.wide);
    U[23] = cfg.look[15] * kr;
    const qo = U.length - 24;
    U.set(cfg.body, qo + 12);
    U[qo] = Q.steps;
    U[qo + 1] = Q.far;
    U[qo + 2] = cfg.contact;
    U[qo + 3] = Q.fine;
    const r0 = Math.max(Q.rich, api.reach);
    U[qo + 4] = r0;
    U[qo + 5] = r0 * 1.6;
    U[qo + 6] = Q.form * (cfg.form ?? 1);
    U[qo + 7] = Q.taps;
    U[qo + 8] = Q.mid;
    tiers.far = Q.far;
    tiers.rich = r0 * 1.6;
    tiers.home = r0 > 14 ? 2 : Q.far < 20 ? 3 : 0;
    api.tiers = api.on && Q.mid > 0 && U[7] > 0 ? tiers : null;
    for (let l = 0; l < NL; l++) {
      const s = held[l],
        o = 40 + l * 4;
      U[o] = s && s.T === HI ? s.i : -1;
      U[o + 1] = s && s.T === LO ? s.i : -1;
      U[o + 2] = s ? Math.max(shown[l], s.T.top) : 3;
      U[o + 3] = used.has(l) ? 1 : 0;
    }
    let same = true;
    for (let i = 0; i < U.length; i++)
      if (U[i] !== sent[i]) {
        same = false;
        break;
      }
    if (same) return;
    sent.set(U);
    d.queue.writeBuffer(ub, 0, U);
  }
  const RU = createRush(),
    HANDS = watchHands(engine.options);
  let heldAt = 0,
    settling = false;
  const OTHERS = followRush(RU, () => ['skinDetail'].map((k) => [globalThis[k], globalThis[k]?.consumer]));
  const HS = heightSource(d, (l, r) => K.bakeHeight(l, r), NL);
  const PL = createPlan(engine, () => textureConsumers(), cfg.fixed ?? null);
  const api = {
    on: true,
    tint: false,
    bias: cfg.bias,
    gain: 1,
    force: null,
    cap: 0,
    pick: 0,
    live: false,
    cfg,
    stats,
    syncing: false,
    entries: [
      { binding: 4, resource: HI.tex.createView({ dimension: '2d-array' }) },
      { binding: 5, resource: LO.tex.createView({ dimension: '2d-array' }) },
      { binding: 6, resource: { buffer: ub } },
      { binding: 7, resource: mid.createView({ dimension: '2d-array' }) },
      { binding: 8, resource: { buffer: colB } },
      { binding: 9, resource: volT.createView() },
    ],
    reach: 0,
    q: cfg.q,
    cost: COST,
    costAbs: COST_ABS,
    tiers: null,
    apply(q) {
      PL.stop();
      api.setQ(q);
    },
    setQ(q) {
      q = Math.min(1, Math.max(-1, +q || 0));
      if (q === api.q) return;
      api.q = q;
      Q = qualityAt(RU.q(q));
      cutDemand.clear();
    },
    rush: cfg.rush !== false,
    get held() {
      return RU.hold;
    },
    hands: HANDS,
    rest() {
      settling = true;
    },
    spare: null,
    height: (part, res = 512) => K.bakeHeight(part, res),
    heightTex: () => HS.get(),
    get plan() {
      return PL;
    },
    get quality() {
      return Q;
    },
    respond(o) {
      cfg.seen = o;
      respond(o);
    },
    get table() {
      return RT;
    },
    update(enc, state) {
      frame++;
      made = 0;
      K.reset();
      PL.step(state.time, frame);
      if (cfg.traced && engine.gi && !api.traced) {
        const T = cfg.traced;
        api.traced = true;
        cfg.body = T.body.slice();
        cfg.look = cfg.look.slice();
        for (const k in T.look) cfg.look[k] = T.look[k];
        cfg.seen = { ...T.seen, ...cfg.seen };
        respond();
      }
      if (frame % 30 === 1 || !rkey) respond();
      const cam = state.camera,
        e = cam.position;
      let live = (engine.clodLive || api.live) && !api.sync;
      const jump =
        !lastE ||
        Math.hypot(e[0] - lastE[0], e[1] - lastE[1], e[2] - lastE[2]) > 1.5 ||
        Math.abs(state.time - lastT) > 0.25;
      lastE = [e[0], e[1], e[2]];
      lastT = state.time;
      const free =
        api.rush &&
        engine.cameraIsOverride &&
        !settling &&
        !api.sync &&
        !(api.budget?.still || globalThis.budget?.still);
      let led = false;
      if (free && live) RU.step(cam, state.dt);
      else if (free && HANDS.on) {
        led = RU.follow(cam, performance.now(), jump);
        live = led;
      } else RU.reset();
      settling = false;
      if (RU.hold !== heldAt && (RU.hold === 0 || Math.abs(RU.hold - heldAt) > 0.02)) {
        heldAt = RU.hold;
        Q = qualityAt(RU.q(api.q));
        OTHERS.push();
      }
      api.reach = api.on && Q.reach > 0.02 && Q.fine > 0 ? (nearPx() * engine.height) / (2 * tanOf(cam)) : 0;
      if (!api.on) {
        write();
        return;
      }
      frustumPlanes(engine.viewProj, pl);
      if (!live || (jump && !api.live)) {
        const key =
          api.reach > 0
            ? [
                e[0],
                e[1],
                e[2],
                cam.target[0],
                cam.target[1],
                cam.target[2],
                cam.fovY,
                engine.height,
                api.bias,
                api.cap,
                api.pick,
              ].join()
            : lastKey;
        if (key !== lastKey) {
          lastKey = key;
          api.syncing = true;
          demand(cam, want, pl, TOP);
          const P = plan(want, null);
          if (api.cap)
            for (const [l, T] of P) {
              if (api.cap > 1) P.delete(l);
              else if (T === HI) P.set(l, LO);
            }
          let own = null;
          for (let l = 0; l < NL; l++) {
            held[l] = null;
            shown[l] = 3;
          }
          for (const [l, T] of P) {
            const s = claim(T, l, P);
            if (!s) continue;
            s.seen = frame;
            while (s.done < s.total) {
              if (!own || K.room() < 2) {
                if (own) d.queue.submit([own.finish()]);
                K.reset();
                own = d.createCommandEncoder();
              }
              generate(own, s, outN);
            }
            held[l] = s;
            shown[l] = T.top;
          }
          if (own) {
            d.queue.submit([own.finish()]);
            K.reset();
          }
          api.syncing = false;
          stats.syncs = (stats.syncs || 0) + 1;
        }
      } else {
        lastKey = '';
        demand(cam, want, pl, led ? TOP : undefined);
        const P = plan(want, upcoming(state.time));
        credit = Math.min(credit + (cfg.perFrame ?? RU.blocks(Q.blocks)), 16);
        let budget = Math.floor(credit);
        credit -= budget;
        if (api.spare != null) budget = Math.min(budget, Math.floor(api.spare / 0.13));
        const step = ((state.dt > 0 ? state.dt : 1 / 60) / cfg.fade) * 3;
        let spare = LO.n;
        for (const T of P.values()) if (T === LO) spare--;
        const P2 = new Map(P);
        for (const [l, T] of P) {
          if (T !== HI || spare <= 0 || held[l]) continue;
          const h = find(HI, l);
          if (h && h.done === h.total) continue;
          P2.set(l, LO);
          spare--;
        }
        for (const [l, T] of P2) {
          let s = find(T, l);
          const h = find(HI, l);
          if (T === LO && h && h.done === h.total && ![...P].some(([q, t]) => t === HI && !find(HI, q))) s = h;
          if (!s) {
            if (budget <= 0) continue;
            s = claim(T, l, P2);
            if (!s) continue;
          }
          s.seen = frame;
          if (s.done < s.total && budget > 0) {
            const b = s.done;
            generate(enc, s, budget);
            budget -= s.done - b;
          }
          if (s.done === s.total && held[l] !== s) {
            if (!held[l]) shown[l] = 3;
            held[l] = s;
          }
        }
        for (let l = 0; l < NL; l++) {
          const s = held[l];
          if (!s) continue;
          const tgt = P.has(l) ? s.T.top : 3;
          if (shown[l] > tgt) shown[l] = Math.max(tgt, shown[l] - step);
          else if (shown[l] < tgt) shown[l] = Math.min(tgt, shown[l] + step);
          if (shown[l] >= 3 && !P.has(l)) held[l] = null;
        }
      }
      stats.made = made;
      let a = 0,
        b = 0;
      const lv = [0, 0, 0];
      for (let l = 0; l < NL; l++)
        if (held[l]) {
          held[l].T === HI ? a++ : b++;
          for (let k = held[l].T.top; k < 3; k++) lv[k]++;
        }
      stats.pool = { hi: a, hiOf: HI.n, lo: b, loOf: LO.n };
      stats.perLevel = { 2048: lv[0], 1024: lv[1], 512: lv[2], 256: list.length };
      write();
    },
    flush() {
      for (const T of [HI, LO])
        for (const s of T.slots) {
          s.layer = -1;
          s.done = 0;
        }
      held.fill(null);
      shown.fill(3);
      lastKey = '';
    },
    want: () => Array.from(want),
    dispose() {
      HANDS.off();
      HS.dispose();
      K.dispose();
      out.destroy();
      ub.destroy();
      mid.destroy();
      volT.destroy();
      colB.destroy();
      HI.tex.destroy();
      LO.tex.destroy();
      if (globalThis.finetex === api) delete globalThis.finetex;
    },
  };
  api.consumers = textureConsumers;
  api.register = (b) => {
    PL.stop();
    api.budget = b;
    OTHERS.join();
    return registerTextures(b);
  };
  api.consumer = {
    name: 'coralTexture',
    kind: 'texture',
    cost: COST,
    weight: 2,
    min: -1,
    max: 1,
    apply: (q) => api.apply(q),
  };
  write();
  stats.loadMs = Math.round(performance.now() - t0);
  globalThis.finetex = api;
  return api;
}
