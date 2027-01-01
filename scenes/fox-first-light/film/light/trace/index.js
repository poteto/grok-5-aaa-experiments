import { shader, uniformBuffer, storageBuffer } from '../../../engine/gpu.js';
import { E } from '../../../engine/fullscreen.js';
import { toHalf, clamp, lum } from '../gpu.js';
import * as W from './wgsl.js';
import { sps1 as sps1Probes } from '../../../engine/sps1.js';
import { leanBody, overhang } from './probes.js';
import { patchApply, hasHost } from './apply.js';
import { refit, refitLegs } from './proxy.js';
import { createLiveSun, farLand, LS, skyDesign, findBold } from './live.js';
import { sps1 as sps1Keep } from '../../../engine/sps1.js';
import { keeper } from './keep.js';
const { G } = W;

export const TRACE = {
  k: 1,
  sky: 1,
  bounce: 1,
  contact: 2,
  glow: 2.0,
  live: 1,
  keep: 0.7,
  flank: 0.4,
  warm: 1,
  direct: 0.85,
  cast: 0.9,
  seat: 0.55,
  soft: 0.5,
  ground: 1,
  spill: 0.25,
  russet: 0.8,
  spoil: 1,
  air: 1,
  fox: 1,
  cache: 1,
  snow: 1,
  coat: 1,
  view: 0,
  off: 0,
  painted: 1,
};

const GROUND = {
  occ: 1.7,
  touch: 1.9,
  cast: 0.4,
  lit: 1.3,
  deep: 0.7,
  max: 0.84,
  fill: 0.12,
  cool: 1,
  fall: 3.2,
  floor: 0.09,
  hole: 0.62,
  holeR: 1.0,
  holeMax: 0.78,
};
const RUSSET = { gain: 1.22, g: 0.32, b: 0.1, under: 0.3, knee: 0.16, leap: 0.6 };

const MEASURED = { sky: [1.13, 1.13, 1.13], sun: [1.55, 1.43, 1.26] };

const KEY = { lift: 0.8, wide: 0.4 };
function keyOf(r) {
  const fm = r.fm,
    on = fm && fm[3] > 0,
    L = r.sun.dir,
    tn = on ? fm[52] : 0;
  const x = L[0] + (on ? (fm[0] - L[0]) * tn : 0),
    z = L[2] + (on ? (fm[2] - L[2]) * tn : 0),
    h = Math.hypot(x, z) || 1,
    l = on ? fm[49] : KEY.lift,
    n = Math.hypot(1, l);
  return [x / h / n, l / n, z / h / n, on ? fm[50] : KEY.wide];
}
const ALBEDO = [0.9, 0.5, 0.3, 0.35];

const PAINTED = [
  ['tracks', 'legs'],
  ['tracks', 'contact'],
  ['footing', 'touch'],
  ['footing', 'seat'],
  ['contact', 'legs'],
  ['contact', 'body'],
];

const flatIrr = (y) => {
  y = Math.max(y, 0.06);
  return 0.6 * y + (0.4 * (y + 0.3)) / 1.3;
};
const TYPE = {
  u: { buffer: {} },
  s: { sampler: {} },
  t: { texture: {} },
  T: { texture: { viewDimension: '3d' } },
  r: { buffer: { type: 'read-only-storage' } },
  b: { buffer: { type: 'storage' } },
  w: { storageTexture: { format: 'rgba16float' } },
  W: { storageTexture: { format: 'rgba16float', viewDimension: '3d' } },
};

function kern(dev, label, code, spec) {
  const lay = dev.createBindGroupLayout({
    entries: [...('us' + spec)]
      .map((k, binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, ...TYPE[k] }))
      .filter((e, i) => ('us' + spec)[i] !== '-'),
  });
  const pipe = dev.createComputePipeline({
    label,
    layout: dev.createPipelineLayout({ bindGroupLayouts: [lay] }),
    compute: { module: shader(dev, W.HEAD + code, label), entryPoint: 'main' },
  });
  return {
    pipe,
    bind: (res) =>
      dev.createBindGroup({
        layout: lay,
        entries: res
          .map((x, binding) => ({ binding, resource: x instanceof GPUBuffer ? { buffer: x } : x }))
          .filter((e) => e.resource),
      }),
    run(cp, bg, x, y = 1, z = 1) {
      cp.setPipeline(pipe);
      cp.setBindGroup(0, bg);
      cp.dispatchWorkgroups(x, y, z);
    },
  };
}

export function level(q) {
  q = clamp(+q || 0, 0, 1);
  const mix = (a, b) => a + (b - a) * q;
  return {
    res: Math.round(mix(160, 224) / 8) * 8,
    rays: Math.round(mix(32, 48)),
    body: 6,
    wide: Math.round(mix(32, 64)),
    hz: mix(30, 60),
  };
}

function pose(fox, caps, t, out) {
  const M = fox.boneMatrices(t),
    c = [0, 0, 0];
  caps.forEach((q, i) => {
    const o = q.bone * 16,
      d = 16 + i * 8;
    for (let e = 0; e < 8; e += 4) {
      const p = e ? q.b : q.a;
      for (let k = 0; k < 3; k++) {
        const v = M[o + k] * p[0] + M[o + 4 + k] * p[1] + M[o + 8 + k] * p[2] + M[o + 12 + k];
        out[d + e + k] = v;
        c[k] += v / 2 / caps.length;
      }
    }
    out[d + 3] = q.r;
    out[d + 7] = q.skinR + q.fur;
  });
  let R = 0;
  for (let i = 0; i < caps.length; i++)
    for (let e = 0; e < 8; e += 4) {
      const d = 16 + i * 8 + e;
      R = Math.max(R, Math.hypot(out[d] - c[0], out[d + 1] - c[1], out[d + 2] - c[2]) + out[d - e + 3]);
    }
  out.set([c[0], c[1], c[2], R], 0);
  return out;
}

function coatOf(fox, caps) {
  const R = fox.rest,
    D = R.data,
    st = fox.skin?.stride || 20,
    lay = fox.skin?.layout || {},
    oc = lay.furColor ?? 12,
    ot = lay.tipColor ?? 16;
  const acc = caps.map(() => [0, 0, 0, 0]),
    all = [0, 0, 0],
    red = [0, 0, 0];
  let n = 0,
    nr = 0;
  const byBone = new Map();
  caps.forEach((c, i) => {
    if (!byBone.has(c.bone)) byBone.set(c.bone, []);
    byBone.get(c.bone).push(i);
  });
  for (let v = 0; v < R.vertexCount; v += 2) {
    const L = byBone.get(R.skinIndex[v * 4]);
    if (!L) continue;
    const o = v * st;
    let best = L[0],
      bd = 1e9;
    if (L.length > 1)
      for (const i of L) {
        const c = caps[i];
        const d = Math.hypot(
          D[o] - (c.a[0] + c.b[0]) / 2,
          D[o + 1] - (c.a[1] + c.b[1]) / 2,
          D[o + 2] - (c.a[2] + c.b[2]) / 2,
        );
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
    const a = acc[best];
    for (let k = 0; k < 3; k++) {
      const x = (D[o + oc + k] + D[o + ot + k]) / 2;
      a[k] += x;
      all[k] += x;
    }
    a[3]++;
    n++;
    const c3 = [0, 1, 2].map((k) => (D[o + oc + k] + D[o + ot + k]) / 2);
    if (c3[0] > 1.6 * c3[2] && c3[0] > 0.15) {
      for (let k = 0; k < 3; k++) red[k] += c3[k];
      nr++;
    }
  }
  const mean = n ? all.map((x) => clamp(x / n, 0.02, 0.9)) : [0.27, 0.16, 0.11];
  const hueR = nr > n * 0.2 ? red.map((x) => x / nr) : mean,
    kr = lum(mean) / Math.max(lum(hueR), 1e-3);
  return {
    mean,
    russet: hueR.map((x) => x * kr),
    each: acc.map((a) => (a[3] ? lum(a.map((x) => x / a[3])) : lum(mean))),
  };
}

function skyOf(st) {
  const sh = st.shN,
    dir = st.E?.skyDir ?? st.P?.skyDir ?? 0.8;
  const c = [0, 1, 2, 3].map((k) =>
    sh ? lum([sh[k * 4], sh[k * 4 + 1], sh[k * 4 + 2]]) * (k ? dir * 1.5 * 0.488603 : 0.282095) : k ? 0 : 1,
  );
  let s = 0;
  const N = 256;
  for (let i = 0; i < N; i++) {
    const q = (i + 0.5) / N,
      r = Math.sqrt(q),
      a = i * 2.399963;
    s += Math.max(c[0] + c[3] * r * Math.cos(a) + c[1] * Math.sqrt(1 - q) + c[2] * r * Math.sin(a), 0.1) / N;
  }
  return [c[0] / s, c[3] / s, c[1] / s, c[2] / s];
}

function woodCaps(world, box) {
  const out = [],
    inside = (x, z) => x > box[0] - 3 && x < box[2] + 3 && z > box[1] - 3 && z < box[3] + 3;
  const H = world.terrain.height;
  for (const it of world.heroWood?.items || []) {
    if (!inside(it.x, it.z)) continue;
    const lying = it.kind === 'log' || it.kind === 'tangle';
    const cs = (it.capsules || []).filter((c) => [...c.a, ...c.b, c.r].every(Number.isFinite));
    const kind = it.kind === 'tangle' ? 2 : lying || it.kind === 'snag' ? 1 : 0;
    if (cs.length) for (const c of kind === 2 ? cs : refit(cs, it.low, H)) out.push([...c.a, c.r, ...c.b, kind]);
    else if (!lying) out.push([it.x, it.y - 0.3, it.z, it.radius, it.x, it.y + 3, it.z, 0]);
  }
  const T = world.trees;
  if (T?.trees && T.lib)
    for (const t of T.trees) {
      if (!inside(t.x, t.z)) continue;
      const A = T.lib[t.a];
      if (!A || A.stand || t.valley) continue;
      const r = A.r * t.s * (t.girth || 1);
      if (r < 0.02) continue;
      const h = Math.min(3, A.h * t.s),
        y = t.y ?? H(t.x, t.z);
      out.push([t.x, y - 0.3, t.z, r, t.x + (t.tx || 0) * h, y + h, t.z + (t.tz || 0) * h, 0]);
    }
  return out;
}

export function createTrace(r, ctx, applySrc, entries, makePass) {
  const dev = r.device,
    world = ctx.world,
    opt = ctx.options?.trace;
  const P = { ...TRACE, ...(typeof opt === 'object' ? opt : {}) };
  const tun = (world.tunables ||= {});
  tun.trace = P;
  const GI0 = { on: 1, quality: 0, view: 0, sky: 1, bounce: 1 };
  const gi = () => {
    const g = (tun.gi ||= {});
    for (const k in GI0) if (!(k in g)) g[k] = GI0[k];
    return g;
  };
  gi();
  const stats = { bytes: 0, frames: 0, on: false };
  const api = (world.trace = { params: P, stats, level });
  const SPB = sps1Probes(world, ctx.options, 'probes');
  let spbK = null,
    spb0 = null,
    spbO = null;
  let code;
  try {
    code = patchApply(applySrc);
  } catch (e) {
    stats.why = String(e.message);
    console.warn('[trace] ' + stats.why);
    return { P, stats, on: false, arm() {}, reset() {} };
  }
  const host = hasHost(applySrc);
  stats.host = host;
  let levels = null;
  if (host)
    import('../giwgsl.js')
      .then((m) => {
        levels = m.GI_LEVELS;
      })
      .catch(() => {});
  const ents = [
    ...entries.filter((e) => e.binding !== 1 && e.binding !== 5),
    E.ubo(8),
    E.tex(9),
    E.tex(10),
    E.tex(11, 'float', '3d'),
    E.tex(12),
    E.tex(13, 'float', '3d'),
    E.tex(14),
    E.tex(15, 'float', '3d'),
    E.tex(16),
  ];
  const keepAO = /\baoTex\b/.test(code.replace(/var aoTex[^;]*;/, ''));
  if (keepAO) ents.push(...entries.filter((e) => e.binding === 1));
  const pass = makePass(code, ents);
  const NU = 20 + G.MAXC * 3,
    U = new Float32Array(NU * 4),
    ubo = uniformBuffer(dev, NU * 16, 'traceU');
  const A = new Float32Array(120),
    aubo = uniformBuffer(dev, 480, 'traceA');
  let bold = null,
    design = null,
    designAt = '';
  const setSky = () => {
    const L = r.sun.dir,
      k = L.join() + !!bold;
    if (k === designAt) return;
    designAt = k;
    design = skyDesign(L, bold || {});
    U.set([...design.w, ...design.K], 68);
    stats.sky = { key: +design.share.toFixed(2), bold: !!bold };
  };
  if (host)
    findBold(world)
      .then((b) => {
        bold = b;
        lastSig = '';
      })
      .catch(() => {});
  const liveSun = createLiveSun(r);
  const KP = keeper(r, sps1Keep(world, ctx.options, 'keep'), stats, W.WIDE);
  stats.bytes += liveSun.bytes;
  const smp = r.linearSmp;
  const K = {
    sun: kern(dev, 'traceSun', W.BAKE + W.BAKE_SUN, 'ttrrw'),
    gnd: kern(dev, 'traceGround', W.BAKE + W.BAKE_GROUND, 'ttrrtww'),
    mean: kern(dev, 'traceMean', W.BAKE_MEAN, 'tw'),
    out: kern(dev, 'traceOut', W.BAKE_OUT, 'tttwtw'),
    vol: kern(dev, 'traceVol', W.BAKE + W.BAKE_VOL, 'ttrrtW'),
    cp: kern(dev, 'traceCaps', W.LIVE + W.CAPS, 'ttttb-t'),
    fg: kern(dev, 'traceFoxG', W.LIVE + W.FOX_GROUND, 'ttttwrt'),
    bl: kern(dev, 'traceBlur', W.BLUR, 'tw'),
    body:
      (spbK =
        SPB() && leanBody(W.BODY, G, code)
          ? kern(dev, 'traceBody', W.LIVE + leanBody(W.BODY, G, code), 'ttttWtt')
          : null) || (spb0 = kern(dev, 'traceBody', W.LIVE + W.BODY, 'ttttWtt')),
    bbl: kern(dev, 'traceBodyBlur', W.BODY_BLUR, 'TW'),
    own: kern(dev, 'traceOwn', W.LIVE + W.OWN, 'ttttwtt'),
    wide: kern(dev, 'traceWide', W.LIVE + W.WIDE, 'ttttW-t'),
    snow: kern(dev, 'traceSnow', W.LIVE + W.SNOW, 'ttttwrt'),
  };
  const tex = (w, h, d, label, tmp) => {
    if (!tmp) stats.bytes += w * h * (d || 1) * 8;
    const t = dev.createTexture({
      label,
      size: [w, h, d || 1],
      dimension: d ? '3d' : '2d',
      format: 'rgba16float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    return { t, v: t.createView() };
  };
  let S = null,
    bgs = new Map(),
    lastT = -1e9,
    lastSig = '';
  let saved = null;
  const painted = (off) => {
    if (off && !saved) {
      saved = [];
      for (const [g, k] of PAINTED) {
        const o = tun[g];
        if (o && typeof o[k] === 'number') {
          saved.push([o, k, o[k]]);
          o[k] = 0;
        }
      }
    } else if (!off && saved) {
      for (const [o, k, v] of saved) o[k] = v;
      saved = null;
    }
  };
  function build(caps) {
    const t0 = performance.now();
    const T = world.terrain,
      F = world.snow?.field,
      C = world.snow?.cache,
      L = r.sun.dir,
      light = world.light,
      st = light?.state;
    if (!T?.heightTex || !F || !C || !caps.length || !light) {
      stats.why = 'missing inputs';
      return false;
    }
    caps = refitLegs(world.fox, caps.slice(0, G.MAXC), G.MAXC);
    const cut = world.film?.cut || { t0: 0, t1: 17 };
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9,
      vx = 0,
      vz = 0;
    for (let t = cut.t0; t <= cut.t1; t += 0.25) {
      const c = world.fox.evaluate(t).com;
      x0 = Math.min(x0, c[0]);
      x1 = Math.max(x1, c[0]);
      z0 = Math.min(z0, c[2]);
      z1 = Math.max(z1, c[2]);
      try {
        const cam = st.CAM.authoredCamera(t);
        const dx = cam.target[0] - cam.position[0],
          dz = cam.target[2] - cam.position[2],
          l = Math.hypot(dx, dz) || 1;
        vx += dx / l;
        vz += dz / l;
      } catch {}
    }
    const vl = Math.hypot(vx, vz) || 1;
    vx /= vl;
    vz /= vl;
    const rw = G.RN * G.RC,
      rh = G.RM * G.RC,
      NI = T.heightTex.nearInfo,
      lim = NI.size / 2 - 1;
    const rx = clamp((x0 + x1) / 2 + vx * 10 - rw / 2, NI.cx - lim, NI.cx + lim - rw),
      rz = clamp((z0 + z1) / 2 + vz * 14 - rh / 2, NI.cz - lim, NI.cz + lim - rh);
    const box = [rx, rz, rx + rw, rz + rh];
    const sw = G.RN / 2,
      sh = G.RM / 2,
      sc = G.RC * 2,
      src = new Float32Array(sw * sh * 4);
    for (let i = 0; i < sw * sh; i++) src[i * 4] = 1;
    // brush as a thin medium over its footprint
    let plants = [];
    try {
      plants = world.cover?.plants?.(rx + rw / 2, rz + rh / 2, Math.hypot(rw, rh) / 2) || [];
    } catch {}
    let np = 0;
    for (const p of plants) {
      if (!(p.h > 0.08) || p.group === 'debris') continue;
      const R = clamp(p.r, 0.08, 2.5),
        h = Math.min(p.h, 3);
      np++;
      const ext =
        (/grass|tuft|fray|feather|sward|wisp|mat|stalk|form|forb|low|bent|lodged|sprig|umbel|wormwood/i.test(p.group)
          ? 0.15
          : 0.3) /
        (2 * R);
      const ci = (p.x - rx) / sc,
        cj = (p.z - rz) / sc,
        e = Math.ceil(R / sc);
      for (let j = Math.max(0, Math.floor(cj - e)); j < Math.min(sh, cj + e); j++)
        for (let i = Math.max(0, Math.floor(ci - e)); i < Math.min(sw, ci + e); i++) {
          const d = Math.hypot(i + 0.5 - ci, j + 0.5 - cj) * sc,
            o = (j * sw + i) * 4;
          if (d < R) {
            const q = d / R,
              prof = Math.sqrt(1 - q * q);
            src[o + 1] = Math.max(src[o + 1], h * (0.4 + 0.6 * prof));
            src[o + 2] = Math.min(src[o + 2] + ext * prof * 1.5, 6);
          }
        }
    }
    const srcT = tex(sw, sh, 0, 'traceSrc', 1);
    dev.queue.writeTexture({ texture: srcT.t }, toHalf(src), { bytesPerRow: sw * 8 }, [sw, sh]);
    const wood = woodCaps(world, box);
    stats.wood = wood.length;
    stats.plants = np;
    const gx_ = Math.ceil(rw / G.CELL),
      gz_ = Math.ceil(rh / G.CELL),
      cells = Array.from({ length: gx_ * gz_ }, () => []);
    wood.forEach((c, id) => {
      const e = c[3] + G.REACH + 0.5;
      const i0 = Math.floor((Math.min(c[0], c[4]) - e - rx) / G.CELL),
        i1 = Math.floor((Math.max(c[0], c[4]) + e - rx) / G.CELL);
      const j0 = Math.floor((Math.min(c[2], c[6]) - e - rz) / G.CELL),
        j1 = Math.floor((Math.max(c[2], c[6]) + e - rz) / G.CELL);
      for (let j = Math.max(0, j0); j <= Math.min(gz_ - 1, j1); j++)
        for (let i = Math.max(0, i0); i <= Math.min(gx_ - 1, i1); i++) cells[j * gx_ + i].push(id);
    });
    const grid = new Uint32Array(cells.length + 1 + cells.reduce((a, c) => a + c.length, 0));
    let w_ = 0;
    cells.forEach((c, k) => {
      grid[k] = w_;
      grid.set(c, cells.length + 1 + w_);
      w_ += c.length;
    });
    grid[cells.length] = w_;
    const woodB = storageBuffer(dev, new Float32Array(wood.length ? wood.flat() : new Array(8).fill(0)), 'traceWood'),
      gridB = storageBuffer(dev, grid, 'traceGrid');
    let i0 = 1e9,
      i1 = -1,
      j0 = 1e9,
      j1 = -1;
    const tiles = [];
    for (let ti = 0; ti < C.tnx * C.tnz; ti++)
      if (C.tileOff[ti + 1] > C.tileOff[ti]) {
        tiles.push(ti);
        const i = ti % C.tnx,
          j = (ti / C.tnx) | 0;
        i0 = Math.min(i0, i);
        i1 = Math.max(i1, i);
        j0 = Math.min(j0, j);
        j1 = Math.max(j1, j);
      }
    if (i1 < 0) {
      i0 = j0 = 0;
      i1 = j1 = 0;
    }
    const tm = 32 * C.cell,
      sx = C.x0 + i0 * tm - 0.2,
      sz = C.z0 + j0 * tm - 0.2;
    const snx = Math.ceil(((i1 - i0 + 1) * tm + 0.4) / G.SC / 8) * 8,
      snz = Math.ceil(((j1 - j0 + 1) * tm + 0.4) / G.SC / 8) * 8;
    const coat = coatOf(world.fox, caps),
      sky = skyOf(st),
      fi = flatIrr(L[1]);
    U.set([L[0], L[1], L[2], 1], 0);
    U.set(
      [
        rx,
        rz,
        1 / rw,
        1 / rh,
        C.x0,
        C.z0,
        1 / (C.nx * C.cell),
        1 / (C.nz * C.cell),
        NI.cx,
        NI.cz,
        1 / NI.size,
        caps.length,
        sx,
        sz,
        G.SC,
        wood.length,
      ],
      16,
    );
    const fine = light.gi ? levels?.[0] : null;
    stats.fine = !!fine;
    U.set(
      [
        1,
        8,
        8,
        lum(coat.mean),
        ...ALBEDO,
        ...sky,
        ...(fine ? [fine.x0, fine.z0, fine.size, 0.8] : [0, 0, 0, 1]),
        1.2,
        fi,
        2.0,
        0.5,
        ...keyOf(r),
      ],
      36,
    );
    const sub = (fn) => {
      dev.queue.writeBuffer(ubo, 0, U);
      const e = dev.createCommandEncoder(),
        cp = e.beginComputePass();
      fn(cp);
      cp.end();
      dev.queue.submit([e.finish()]);
    };
    const H0 = [ubo, smp],
      nearV = T.heightTex.near.createView(),
      B0 = [...H0, nearV, srcT.v, woodB, gridB];
    const sunT = tex(G.RN, G.RM, 0, 'tSun', 1),
      g0 = tex(G.RN, G.RM, 0, 'tG0', 1),
      g1 = tex(G.RN, G.RM, 0, 'tG1', 1),
      mn = tex(192, 256, 0, 'tMean', 1);
    const cache = tex(G.RN, G.RM, 0, 'tCache'),
      cache1 = tex(G.RN, G.RM, 0, 'tCache1'),
      vol = tex(G.VN * 2, G.VY, G.VM, 'tVol');
    sub((cp) => {
      K.sun.run(cp, K.sun.bind([...B0, sunT.v]), G.RN / 8, G.RM / 8);
      K.gnd.run(cp, K.gnd.bind([...B0, sunT.v, g0.v, g1.v]), G.RN / 8, G.RM / 8);
      K.mean.run(cp, K.mean.bind([...H0, g0.v, mn.v]), 24, 32);
      K.out.run(cp, K.out.bind([...H0, g0.v, mn.v, sunT.v, cache.v, g1.v, cache1.v]), G.RN / 8, G.RM / 8);
      K.vol.run(cp, K.vol.bind([...B0, sunT.v, vol.v]), G.VN / 8, 1, G.VM / 8);
    });
    dev.queue.onSubmittedWorkDone().then(() => {
      stats.bakeMs = Math.round(performance.now() - t0);
      for (const t of [srcT, sunT, g0, g1, mn]) t.t.destroy();
      woodB.destroy();
      gridB.destroy();
    });
    const live = [nearV, F.A.createView(), F.B.createView(), cache.v];
    liveSun.bind(
      live[0],
      live[1],
      live[2],
      [NI.cx, NI.cz, 1 / NI.size, 0],
      [C.x0, C.z0, 1 / (C.nx * C.cell), 1 / (C.nz * C.cell)],
      fi,
    );
    const wide = tex(LS.GN, 4, LS.GN, 'tWide'),
      ownS = tex(LS.NN, LS.NN, 0, 'tOwn'),
      lv = liveSun.view;
    const f0 = tex(G.FN * 2, G.FN, 0, 'tf0'),
      f1 = tex(G.FN * 2, G.FN, 0, 'tf1');
    const body = tex(G.BX * 2, G.BY, G.BZ, 'tbody'),
      body0 = tex(G.BX * 2, G.BY, G.BZ, 'tbody0'),
      s0 = tex(snx, snz, 0, 'ts0');
    A.set([rx, rz, 1 / rw, 1 / rh, sx, sz, 1 / (snx * G.SC), 1 / (snz * G.SC)], 8);
    A.set(coat.mean, 32);
    A.set(coat.russet, 88);
    Object.assign(stats, {
      caps: caps.length,
      snow: [snx, snz],
      box: box.map((v) => +v.toFixed(1)),
      coat: coat.mean.map((v) => +v.toFixed(3)),
    });
    const gx = snx / 8,
      gz = snz / 8,
      gm8 = G.SC * 8,
      reach = 0.6;
    const span = (a, o, n) => [
      clamp(Math.floor((a - reach - o) / gm8), 0, n - 1),
      clamp(Math.floor((a + tm + reach - o) / gm8), 0, n - 1),
    ];
    const dirty = tiles.map((ti) => ({
      ti,
      key: -1,
      x: span(C.x0 + (ti % C.tnx) * tm, sx, gx),
      z: span(C.z0 + ((ti / C.tnx) | 0) * tm, sz, gz),
    }));
    const jobs = new Uint32Array(gx * gz),
      jobB = dev.createBuffer({
        label: 'traceJobs',
        size: jobs.byteLength,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
    stats.bytes += jobs.byteLength;
    const litB = dev.createBuffer({ label: 'traceLit', size: G.MAXC * 16, usage: GPUBufferUsage.STORAGE });
    S = {
      caps,
      coat,
      FC: new Float32Array(16 + caps.length * 8),
      snx,
      snz,
      dirty,
      jobs,
      jobB,
      mark: new Uint32Array(gx * gz),
      stamp: 0,
      cp: K.cp.bind([...H0, ...live, litB, null, lv]),
      fg: K.fg.bind([...H0, ...live, f0.v, litB, lv]),
      bl: K.bl.bind([...H0, f0.v, f1.v]),
      body: K.body.bind([...H0, ...live, body0.v, ownS.v, lv]),
      bbl: K.bbl.bind([...H0, body0.v, body.v]),
      own: K.own.bind([...H0, ...live, ownS.v, f1.v, lv]),
      wide: K.wide.bind([...H0, ...live, wide.v, null, lv]),
      snow: K.snow.bind([...H0, ...live, s0.v, jobB, lv]),
      res: [
        [8, { buffer: aubo }],
        [9, f1.v],
        [10, cache.v],
        [11, body.v],
        [12, s0.v],
        [13, vol.v],
        [14, cache1.v],
        [15, wide.v],
        [16, lv],
      ],
    };
    if (spbK) {
      spbO = overhang(world.fox, caps);
      if (spbO) stats.probes = 1;
    } else if (SPB()) console.warn('[sps1] probes: unknown shape, left as is');
    stats.buildMs = Math.round(performance.now() - t0);
    stats.on = true;
    return true;
  }
  let zone;
  function spoilZone() {
    const s = world.sharedSnow,
      o = ctx.options?.sharedSnow;
    if (!s?.cache || o?.shade === false || s.info?.shade?.length) return [0, 0, 1, 0];
    if (zone === undefined) {
      zone = s.rec?.zone || s.zone || null;
      const C = s.cache,
        B = s.base;
      if (!zone && B?.tileOff && C.tileOff?.length === B.tileOff.length) {
        let i0 = 1e9,
          i1 = -1,
          j0 = 1e9,
          j1 = -1;
        for (let ti = 0; ti < C.tnx * C.tnz; ti++) {
          const a = C.tileOff[ti],
            b = C.tileOff[ti + 1],
            c = B.tileOff[ti],
            d = B.tileOff[ti + 1];
          if (b - a === d - c && (b === a || C.keyI[b - 1] === B.keyI[d - 1])) continue;
          const i = ti % C.tnx,
            j = (ti / C.tnx) | 0;
          i0 = Math.min(i0, i);
          i1 = Math.max(i1, i);
          j0 = Math.min(j0, j);
          j1 = Math.max(j1, j);
        }
        if (i1 >= 0) zone = [C.x0 + (i0 + i1 + 1) * 16 * C.cell, C.z0 + (j0 + j1 + 1) * 16 * C.cell, 0.9];
      }
      const H = world.pwwild?.hole;
      if (!zone && H) zone = [H[0], H[1], 0.9];
      stats.spoil = zone && zone.map((v) => +v.toFixed(2));
    }
    return zone
      ? [zone[0], zone[1], zone[2], clamp(+(o?.shade?.open ?? 0.85), 0, 1) * clamp(+P.spoil, 0, 1)]
      : [0, 0, 1, 0];
  }
  function solve(enc, f, FC) {
    const Q = level(gi().quality),
      t = f.time;
    const cam = f.cam?.position || [0, 0, 0];
    const sig = [
      t,
      Q.res,
      Q.rays,
      Q.body,
      cam[0],
      cam[1],
      cam[2],
      r.sun.dir[0],
      r.sun.dir[1],
      f.cam?.target?.[0],
      f.cam?.target?.[2],
      P.spoil,
    ].join();
    if (sig === lastSig) return;
    const full = !S.done || Math.abs(t - lastT) > 0.25 || S.spoil !== P.spoil;
    S.spoil = P.spoil;
    lastSig = sig;
    lastT = t;
    S.done = true;
    const tick = Q.hz >= 59.5 ? t : Math.floor(t * Q.hz + 1e-4),
      slow = full || !f.historyValid || tick !== S.tick;
    S.tick = tick;
    FC = pose(world.fox, S.caps, t, S.FC);
    U[55] = 1;
    U.set(keyOf(r), 56);
    const caps = S.caps,
      n = caps.length,
      cx = FC[0],
      cy = FC[1],
      cz = FC[2];
    const L = r.sun.dir;
    U.set([L[0], L[1], L[2], 1, cx, cy, cz, FC[3]], 0);
    U[53] = flatIrr(L[1]);
    const dx = cx - cam[0],
      dz = cz - cam[2],
      dl = Math.hypot(dx, dz) || 1,
      lean = f.cam ? 12 : 0;
    const NI = world.terrain.heightTex.nearInfo,
      lim = Math.max(NI.size / 2 - LS.WSIZE / 2, 0);
    let wx = cx + (dx / dl) * lean,
      wz = cz + (dz / dl) * lean;
    let far = 0;
    const tg =
      f.cam?.target && f.cam.shotId === undefined && world.light.state?.lensOf?.(f.cam, t)?.authored === false
        ? f.cam.target
        : null;
    if (tg) {
      const tx = tg[0] - cam[0],
        tz = tg[2] - cam[2],
        tl = Math.hypot(tx, tz) || 1,
        fd = Math.min(f.cam.focusDist || tl, 30);
      const ax = cam[0] + (tx / tl) * fd,
        az = cam[2] + (tz / tl) * fd;
      if (Math.max(Math.abs(ax - wx), Math.abs(az - wz)) > LS.WSIZE * 0.3) {
        wx = ax + (tx / tl) * 6;
        wz = az + (tz / tl) * 6;
        far = farLand ? 1 : 0;
      }
    }
    const edge = far ? 70 : lim;
    liveSun.place(cx, cz, clamp(wx, NI.cx - edge, NI.cx + edge), clamp(wz, NI.cz - edge, NI.cz + edge), far);
    U.set(spoilZone(), 76 + G.MAXC * 12);
    U.set([...liveSun.near, ...liveSun.wide], 60);
    setSky();
    const size = G.FSIZE,
      cell = size / Q.res,
      snap = cell * 4;
    const ox = Math.round(cx / snap) * snap - size / 2,
      oz = Math.round(cz / snap) * snap - size / 2;
    U.set([ox, oz, size, cell], 8);
    const bs = G.BS,
      bx = Math.round(cx / bs) * bs - (G.BX * bs) / 2,
      by = Math.round(cy / bs) * bs - (G.BY * bs) / 2 + bs,
      bz = Math.round(cz / bs) * bs - (G.BZ * bs) / 2;
    U.set([bx, by, bz, bs], 12);
    U.set([full ? 1 : 0, Q.wide, Q.res, Q.rays, Q.body, 12, 10], 32);
    for (let i = 0; i < n; i++) {
      const s = 16 + i * 8,
        d = 76 + i * 12;
      const sh = Math.max(Math.abs(FC[s + 7]) - FC[s + 3], 0);
      U.set(FC.subarray(s, s + 7), d);
      U[d + 3] += sh * 0.5;
      liveSun.cap(
        i,
        (FC[s] + FC[s + 4]) / 2,
        (FC[s + 1] + FC[s + 5]) / 2,
        (FC[s + 2] + FC[s + 6]) / 2,
        FC[s + 3] + 0.01,
      );
      U[d + 7] = S.coat.each[i];
      U[d + 8] = sh * 0.5;
      if (spbO) U[d + 9] = spbO[i];
    }
    const C = world.snow.cache,
      gx = S.snx / 8;
    let nj = 0;
    const stamp = ++S.stamp;
    if (slow)
      for (const d of S.dirty) {
        const q = C.seek(d.ti, t),
          key = !q ? -2 : q[0] === q[1] ? q[0] : q[0] * 1e6 + q[1] + Math.round(q[2] * 512) / 1024 + 1e12;
        if (d.key === key) continue;
        d.key = key;
        if (!full)
          for (let z = d.z[0]; z <= d.z[1]; z++)
            for (let x = d.x[0]; x <= d.x[1]; x++) {
              const m = z * gx + x;
              if (S.mark[m] !== stamp) {
                S.mark[m] = stamp;
                S.jobs[nj++] = x | (z << 16);
              }
            }
      }
    dev.queue.writeBuffer(ubo, 0, U);
    const hold = KP.hold(f, liveSun.wide, Q.wide, full, liveSun.spFar);
    liveSun.hold = hold;
    if (liveSun.encode(enc)) {
      KP.drop();
      lastSig = '';
      S.done = false;
      return;
    }
    const cp = enc.beginComputePass({ label: 'trace' });
    K.cp.run(cp, S.cp, 1);
    K.fg.run(cp, S.fg, Q.res / 8, Q.res / 8);
    K.bl.run(cp, S.bl, Q.res / 8, Q.res / 8);
    K.own.run(cp, S.own, LS.NN / 8, LS.NN / 8);
    (spbO && SPB() ? spbK : (spb0 ||= kern(dev, 'traceBody', W.LIVE + W.BODY, 'ttttWtt'))).run(
      cp,
      S.body,
      G.BX,
      G.BY,
      G.BZ,
    );
    K.bbl.run(cp, S.bbl, G.BX / 4, G.BY / 2, G.BZ / 4);
    if (!hold) K.wide.run(cp, S.wide, LS.GN / 8, 1, LS.GN / 2);
    if (full) K.snow.run(cp, S.snow, gx, S.snz / 8);
    else if (nj) {
      dev.queue.writeBuffer(S.jobB, 0, S.jobs, 0, nj);
      K.snow.run(cp, S.snow, nj);
    }
    stats.snowGroups = full ? (gx * S.snz) / 8 : nj;
    stats.level = Q;
    cp.end();
    A.set([ox, oz, size, Q.res / G.FN], 0);
    A.set(U.subarray(12, 16), 4);
    A.set([cx, cy, cz, FC[3]], 16);
    A[35] = Q.res;
    stats.frames++;
  }
  const live = () => !!S && !P.off && +(gi().on ?? 1) > 0 && !(host && world.light.gi && !world.light.gi.on);
  const self = {
    P,
    stats,
    arm(getCaps) {
      if (r.addModule)
        r.addModule({
          name: 'traceBake',
          order: -2000,
          listed: false,
          update() {
            painted(live() && !P.painted && P.k > 0 && P.fox > 0);
          },
          encodePre() {
            if (S === null) {
              self.ready(getCaps());
              painted(live() && !P.painted && P.k > 0 && P.fox > 0);
            }
          },
        });
    },
    get on() {
      return live();
    },
    ready(caps) {
      if (S === null) {
        try {
          if (!build(caps)) S = false;
        } catch (e) {
          S = false;
          stats.why = String(e.stack || e);
          console.error('[trace] ' + stats.why);
        }
      }
      return !!S;
    },
    reset() {
      bgs = new Map();
    },
    encode(enc, f, io, FC, res) {
      solve(enc, f, FC);
      const st = world.light.state,
        g = gi(),
        p2 = r.settings.params2 || [1.06, 1.15],
        fi = flatIrr(r.sun.dir[1]);
      const wt = (v) => clamp(+(v ?? 1), 0.5, 2),
        H = host && world.light.gi?.on ? world.light.gi : null;
      A.set(
        [
          (r.settings.aoStrength ?? 1) * P.k,
          (H ? 1 : wt(g.sky)) * P.sky,
          (H ? 1 : wt(g.bounce)) * P.bounce,
          P.view || +(g.view || 0),
        ],
        20,
      );
      A.set([P.cast, P.seat, fi, 0], 40);
      if (H) {
        for (let i = 0; i < 3; i++) {
          A[24 + i] = H.skyC[i];
          A[28 + i] = H.sunC[i] * fi;
        }
        if (H.raw) {
          const q = H.raw(A[16], A[18], Math.max(A[17] - world.terrain.height(A[16], A[18]), 0.3));
          for (let i = 0; i < 4; i++) {
            A[44 + i] = q[i];
            A[48 + i] = q[5 + i] / fi;
          }
          A[52] = q[4];
          A[53] = q[9] / fi;
          A[43] = 1;
        }
      } else
        for (let i = 0; i < 3; i++) {
          A[24 + i] = st.skyUp[i] * p2[1] * MEASURED.sky[i];
          A[28 + i] = (((st.sunE || r.sun.color)[i] * fi) / Math.PI) * p2[0] * MEASURED.sun[i];
        }
      const wb = H ? clamp(+(H.wb ?? 1), 0.5, 2) : 1,
        cs = clamp(+(world.light.params?.giCoatSat ?? 1), 0, 2);
      const lc = (c, s = cs) => {
        const l = lum(c);
        return c.map((v) => Math.max(0, l + (v - l) * s));
      };
      const sunC = H ? H.sunC : [A[28] / fi, A[29] / fi, A[30] / fi];
      const gw = (wt(wt(P.glow) * wt(g.bounce)) * P.bounce) / wb,
        gl = sunC.map((v) => v * gw);
      setSky();
      A.set(
        [
          ...liveSun.near,
          ...liveSun.wide,
          ...gl,
          clamp(+P.live, 0, 1) * (H ? 1 : 0.8),
          ...lc([A[24], A[25], A[26]]),
          clamp(+P.keep, 0, 1),
          ...lc(sunC),
          clamp(+P.soft, 0, 1),
          ...lc(gl, clamp(+P.warm, 0, 2)),
          1 - clamp(+P.flank, 0.3, 1),
          ...design.hue,
          design.share,
          H ? +(H.view || 0) : 0,
          ...gl.map((v) => v * fi),
        ],
        56,
      );
      A[91] = Math.min(1, 0.6 / wb);
      A[27] = 0.8;
      A[31] = 0;
      A[54] = wt(P.contact);
      A[55] = clamp(P.direct, 0, 1);
      A.set([P.fox, P.cache, P.snow, P.coat], 36);
      const Q = GROUND,
        R = RUSSET;
      A.set(
        [
          clamp(+P.ground, 0, 2),
          Q.occ,
          Q.touch,
          Q.cast,
          Q.lit,
          Q.deep,
          Q.max,
          Q.fill,
          Q.cool,
          R.gain,
          clamp(+P.russet, 0, 1),
          R.g,
          R.under,
          clamp(+P.air, 0, 1),
          R.b,
          R.knee,
          Q.fall,
          Q.floor,
          Math.max(+P.spill, 0),
          Q.holeMax,
        ],
        92,
      );
      const hole = world.pwwild?.hole,
        dug = hole && hole[3] > 0 ? clamp((f.time - (world.fox?.impact?.t ?? 10.75) + 0.6) / 0.5, 0, 1) : 0;
      const up = clamp((A[17] - world.terrain.height(A[16], A[18]) - 0.35) / 0.3, 0, 1);
      A.set([...(dug > 0 ? [hole[0], hole[1], Q.holeR, (1 - Q.hole) * dug] : [0, 0, 1, 0]), R.leap * up, 0, 0, 0], 112);
      dev.queue.writeBuffer(aubo, 0, A);
      const key = keepAO ? res[1] : res[6];
      let m = bgs.get(key);
      if (!m) bgs.set(key, (m = new Map()));
      let bg = m.get(io.src());
      if (!bg)
        m.set(
          io.src(),
          (bg = dev.createBindGroup({
            layout: pass.layout1,
            entries: [
              ...res
                .map((resource, binding) => ({ binding, resource }))
                .filter((e) => e.binding !== 5 && (keepAO || e.binding !== 1)),
              ...S.res.map(([binding, resource]) => ({ binding, resource })),
            ],
          })),
        );
      pass.run(enc, bg, [io.dst()], [0, 0, 0, 1]);
    },
  };
  return self;
}
