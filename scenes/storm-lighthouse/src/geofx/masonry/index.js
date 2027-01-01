import { makeView, boxVisible } from '../../lodcore/select.js';
import { LAYOUT } from '../../station/layout.js';
import { carve, splitBlocks, TUNE, DELTA } from './carve.js';
import { morphShader } from './light.js';
import { SITE } from './zones.js';
import { hostChunks } from './host.js';
import { Fittings } from './hold.js';
import { OPENINGS, opening } from '../../invlod/openings.js';
import { occluderOf, Occlusion, behindGround } from './occlude.js';

const CELL = 5;
const POOL_V = 900000,
  POOL_I = 3400000;
const MAXDRAW = 2048;
const REST = 4000;
const KEEP = 8;

const S = {
  q: 0,
  on: true,
  srcs: [],
  host: [],
  api: null,
  rt: null,
  failed: null,
  early: null,
  tune: {
    reach0: 0.5,
    reach1: 0.8,
    reachLo: 0.25,
    band: 0.6,
    cap: 640000,
    blend: 0.25,
    ease: 0.5,
    fineAt: 0.22,
    mid: 2.2,
    occ: true,
    K: {},
  },
};

const STYLES = {
  tower: { tower: LAYOUT.tower.c, edge: 0.055, rock: 0.2, maxOut: 0.12, maxPer: 3000 },
  annex: { edge: 0.06, rock: 0.45, wear: 0.1, maxOut: 0.11, gain: 1.1, maxPer: 2000 },
  works: {
    edge: 0.08,
    rock: 0.35,
    wear: 0.1,
    jw: 0.8,
    occ: 0.7,
    bev: 0.8,
    heldOnly: true,
    maxOut: 0.13,
    maxPer: 1600,
    maxArea: 8,
    maxSolid: 3,
  },
  wall: {
    edge: 0.07,
    rock: 0.3,
    wear: 0.1,
    occ: 0.8,
    gain: 0.9,
    byTint: false,
    jw: 0.7,
    maxPer: 2000,
    minTris: 8,
    maxOut: 0.1,
  },
};

const DENS = { tower: [340, 1.0], annex: [285, 1.05], works: [140, 1.05], wall: [100, 1.0] };

function siteOf() {
  const T = LAYOUT.tower || {},
    w = LAYOUT.wind || SITE.wind,
    wl = Math.hypot(w[0], w[1]) || 1,
    base = T.base ?? SITE.base,
    A = LAYOUT.annex?.range;
  const open = OPENINGS.map((q) => {
    const o = opening(q, T.doorYaw ?? 1.75, LAYOUT.terrace ? LAYOUT.terrace.sill : base + 4);
    return [o.a, o.y0, o.y0 + o.H, o.W / 2 + 0.4];
  });
  return {
    ...SITE,
    c: T.c || SITE.c,
    base,
    wind: [w[0] / wl, w[1] / wl],
    open,
    house: A ? [A.c[0], A.c[1], A.size[0] / 2, A.size[1] / 2, A.y] : SITE.house,
    deck: LAYOUT.mole?.y ?? SITE.deck,
    wins: [],
  };
}

function windowsOf(f, b, nv) {
  const out = [];
  for (let v = 0; v < nv; v += 3) {
    if ((b[v * 32 + 24] & 31) !== 13) continue;
    const x = f[v * 8],
      y = f[v * 8 + 1],
      z = f[v * 8 + 2];
    let hit = null;
    for (const o of out)
      if (Math.abs(o[0] / o[3] - x) + Math.abs(o[1] / o[3] - y) + Math.abs(o[2] / o[3] - z) < 2.5) {
        hit = o;
        break;
      }
    if (hit) {
      hit[0] += x;
      hit[1] += y;
      hit[2] += z;
      hit[3]++;
    } else if (out.length < 24) out.push([x, y, z, 1]);
  }
  return out.map((o) => [o[0] / o[3], o[1] / o[3], o[2] / o[3]]);
}

function styleOf(r) {
  const g = r.s.group || '',
    m = r.rep?.[0]?.mesh?.name || '';
  if (g === 'invert-rest') return m === 'tw-shaftstone' ? 'tower' : m === 'works-stone' ? 'works' : null;
  if (g === 'invert-pier') return 'wall';
  if (g === 'invert-tower') return 'trim';
  return null;
}
const stoneTris = (b, idx) => {
  let n = 0;
  for (let i = 0; i < idx.length && n < 24; i += 3) {
    const m = b[idx[i] * 32 + 24] & 31;
    if (m === 1 || m === 2) n++;
  }
  return n;
};

export function mxCollect(R, B, h) {
  try {
    S.srcs = [];
    S.host = [];
    S.failed = null;
    S.rt = null;
    S.early = null;
    if (h.ctx.options?.geofxMasonry === false) return;
    const fit = new Fittings();
    const plain = (M) => !M || (M[0] === 1 && M[5] === 1 && M[10] === 1 && !M[3] && !M[7] && !M[11]);
    for (const it of B.items) {
      const r = it.src;
      if (!r || it.inst || it.tree || !r.M || !r.s) continue;
      const st = styleOf(r);
      if (!st && r.M.b && r.M.idx && !(it.box && it.box[1] > fit.top))
        fit.mesh(
          new Float32Array(r.M.buf, 0, r.M.nv * 8),
          r.M.b,
          r.M.idx,
          r.M.idx.length,
          plain(it.rec) ? null : it.rec,
        );
      if (!st || stoneTris(r.M.b, r.M.idx) < 24) continue;
      if (!STYLES[st]) continue;
      S.srcs.push({ it, st, page: it.page, M: { buf: r.M.buf, nv: r.M.nv, idx: r.M.idx, at: r.M.at } });
    }
    const lib = h.ctx.services.perf?.geometry;
    for (const [m, it] of h.host) {
      if (
        !R.hidden.has(m) &&
        m.geo?.b &&
        m.geo.idx &&
        !/rock|stone|console/.test(m.name) &&
        (!m.inst || m.inst.length === 16) &&
        !(m.inst && m.inst[15])
      )
        fit.mesh(
          new Float32Array(m.geo.b.buffer, m.geo.b.byteOffset, m.geo.nv * 8),
          m.geo.b,
          m.geo.idx,
          m.geo.ni,
          plain(m.inst) ? null : m.inst,
        );
      if (!/^annex-(stone|shell)$/.test(m.name) || R.hidden.has(m) || !m.geo?.b || !lib?.build || m.proxyOnly) continue;
      if (m.inst && m.inst.length !== 16) continue;
      const g = m.geo;
      if (m.name === 'annex-shell') {
        S.host.push({
          name: m.name,
          st: 'shell',
          wins: windowsOf(new Float32Array(g.b.buffer, g.b.byteOffset, g.nv * 8), g.b, g.nv),
        });
        continue;
      }
      const buf = new ArrayBuffer(g.nv * 32),
        b = new Uint8Array(buf);
      b.set(new Uint8Array(g.b.buffer, g.b.byteOffset, g.nv * 32));
      const mark = it.wind < 0 ? 128 : it.wind;
      if (mark) for (let v = 0; v < g.nv; v++) b[v * 32 + 24] |= mark;
      const idx = new Uint32Array(g.idx.subarray(0, g.ni));
      const H = {
        name: m.name,
        buf,
        nv: g.nv,
        idx,
        mark,
        vb: it.pg.vb,
        at: it.v0,
        rec: m.inst ? Float32Array.from(m.inst) : null,
        st: 'annex',
      };
      S.host.push(H);
    }
    const site = siteOf();
    for (const H of S.host) if (H.wins) site.wins = H.wins;
    S.early = { site, fit };
  } catch (e) {
    S.failed = String(e);
    S.srcs = [];
    S.host = [];
    console.warn('[masonry] off:', e);
  }
}
const ML = {
  arrayStride: 16,
  attributes: [
    { shaderLocation: 9, offset: 0, format: 'snorm16x4' },
    { shaderLocation: 10, offset: 8, format: 'unorm8x4' },
    { shaderLocation: 11, offset: 12, format: 'snorm8x4' },
  ],
};
const descOf = (ctx, gDesc, code, label) => {
  const mod = ctx.shader(code, label);
  return {
    ...gDesc,
    label,
    vertex: { ...gDesc.vertex, module: mod, buffers: [...gDesc.vertex.buffers, ML] },
    fragment: { ...gDesc.fragment, module: mod },
  };
};
const culled = (desc, k) =>
  k ? { ...desc, primitive: { cullMode: 'back', frontFace: k === 1 ? 'ccw' : 'cw' } } : desc;

const setOf = (desc, ks, make) => [0, 1, 2].map((k) => (ks.has(k) ? make(culled(desc, k)) : null));
function nearPipes(ctx, gDesc, code) {
  const mcode = morphShader(code);
  if (!mcode) throw new Error('G-buffer shader not recognised');
  const nk = new Set([...S.srcs.map((s) => s.it.cull % 3), ...S.host.filter((H) => H.st === 'annex').map(hostCull)]),
    hk = new Set(nk);
  hk.delete(0);
  const bcode = morphShader(code, true),
    soon = (x) => ctx.device.createRenderPipelineAsync(x);
  const near = Promise.all([
    Promise.all(setOf(descOf(ctx, gDesc, mcode, 'mxGbuf'), nk, soon)),
    bcode ? Promise.all(setOf(descOf(ctx, gDesc, bcode, 'mxBlend'), nk, soon)).catch(() => null) : null,
    Promise.all(setOf({ ...gDesc, label: 'mxPlain' }, hk, soon)),
  ]).catch((e) => {
    console.warn('[masonry] close level off:', e);
    return null;
  });
  return { gDesc, near };
}
const hostCull = (H) => (H.mark === 0 ? 1 : H.mark === 64 ? 2 : 0);

function firstBuf(d) {
  const ab = new ArrayBuffer(256),
    f = new Float32Array(ab),
    b = new Uint8Array(ab),
    u = new Uint32Array(ab);
  [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
  ].forEach((p, i) => {
    f.set(p, i * 8);
    b[i * 32 + 14] = 127;
    b[i * 32 + 24] = 1;
    b.fill(255, i * 32 + 28, i * 32 + 32);
  });
  f.set([1, 0, 0, 0, 0, 1, 0, -9000, 0, 0, 1, 0, -1, -1, 0, 1], 36);
  u.set([0, 1, 2, 2, 1, 0, 0, 0, 0], 52);
  const buf = d.createBuffer({
    label: 'mxFirst',
    size: 256,
    usage: GPUBufferUsage.VERTEX | GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
  });
  d.queue.writeBuffer(buf, 0, ab);
  return buf;
}
function firstDraw(p, A, buf, sets, n = 6) {
  A.fgrp(A.gBG).forEach((g, i) => p.setBindGroup(i, g));
  p.setVertexBuffer(0, buf, 0, 96);
  p.setVertexBuffer(2, buf, 96, 48);
  p.setVertexBuffer(1, buf, 144, 64);
  p.setIndexBuffer(buf, 'uint32', 208, 36);
  for (const set of sets)
    for (const x of set || [])
      if (x) {
        p.setPipeline(x);
        p.drawIndexed(n, 1, n === 6 ? 0 : 6);
      }
}
async function drawAside(d, A, buf, sets) {
  const tex = [],
    view = (format) => {
      const t = d.createTexture({ size: [4, 4], format, usage: GPUTextureUsage.RENDER_ATTACHMENT });
      tex.push(t);
      return t.createView();
    };
  d.pushErrorScope('validation');
  let ok = true;
  try {
    const e = d.createCommandEncoder(),
      p = e.beginRenderPass({
        label: 'mxFirst',
        colorAttachments: [...A.gDesc.fragment.targets].map(
          (t) => t && { view: view(t.format), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] },
        ),
        depthStencilAttachment: {
          view: view(A.gDesc.depthStencil.format),
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
          depthClearValue: 0,
        },
      });
    firstDraw(p, A, buf, sets);
    p.end();
    d.queue.submit([e.finish()]);
  } catch {
    ok = false;
  }
  try {
    if (await d.popErrorScope()) ok = false;
    await d.queue.onSubmittedWorkDone();
  } catch {
    ok = false;
  }
  for (const t of tex) t.destroy();
  return ok;
}

export function mxEarly(h, gDesc, code) {
  try {
    if (h?.ready)
      h.mxPipes = h.ready.then((R) => (R && S.srcs.length ? nearPipes(h.ctx, gDesc, code) : null)).catch(() => null);
  } catch {}
}

function chunk(M, idx, st) {
  const f = new Float32Array(M.buf),
    b = new Uint8Array(M.buf),
    sg = new Int8Array(M.buf),
    g = { b, f, u: new Uint32Array(M.buf) };
  const runs = splitBlocks(g, idx, idx.length, STYLES[st].byTint !== false),
    cells = new Map();
  for (let r = 0; r < runs.length; r += 2) {
    const a = runs[r] * 3,
      e = runs[r + 1] * 3,
      mt = b[idx[a] * 32 + 24] & 31,
      stone = mt === 1 || mt === 2;
    const step = stone ? e - a : 3;
    for (let i = a; i < e; i += step) {
      const p = idx[i] * 8,
        q = idx[i + step - 1] * 8;
      let nx = 0,
        ny = 0,
        nz = 0,
        area = 0;
      if (stone) {
        const sk = Math.max(1, (step / 3 / 40) | 0) * 3;
        for (let t = i; t < i + step; t += sk) {
          const A = idx[t] * 8,
            B = idx[t + 1] * 8,
            C = idx[t + 2] * 8;
          const ux = f[B] - f[A],
            uy = f[B + 1] - f[A + 1],
            uz = f[B + 2] - f[A + 2],
            vx = f[C] - f[A],
            vy = f[C + 1] - f[A + 1],
            vz = f[C + 2] - f[A + 2];
          const cx = uy * vz - uz * vy,
            cy = uz * vx - ux * vz,
            cz = ux * vy - uy * vx,
            l = Math.sqrt(cx * cx + cy * cy + cz * cz) * 0.5 * (sk / 3),
            o = A * 4 + 12;
          nx += sg[o] * l;
          ny += sg[o + 1] * l;
          nz += sg[o + 2] * l;
          area += l;
        }
      }
      const nl = Math.hypot(nx, ny, nz) || 1;
      const dir =
        !stone || nl / 127 < area * 0.45
          ? 6
          : Math.abs(ny) > 0.7 * nl
            ? ny > 0
              ? 4
              : 5
            : (Math.round(Math.atan2(nz, nx) / (Math.PI / 2)) + 4) & 3;
      const k =
        ((Math.floor((f[p] + f[q]) / 2 / CELL) + 256) * 262144 +
          (Math.floor((f[p + 1] + f[q + 1]) / 2 / CELL) + 256) * 512 +
          Math.floor((f[p + 2] + f[q + 2]) / 2 / CELL) +
          256) *
          8 +
        dir;
      let c = cells.get(k);
      if (!c) cells.set(k, (c = { n: 0, s: 0, L: [], nx: 0, ny: 0, nz: 0, area: 0, occ: [] }));
      c.L.push(i, i + step);
      c.n += step;
      c.ea = (c.ea || 0) + (area < (STYLES[st].maxArea ?? 12) * 1.3 ? area : 0);
      if (stone) {
        c.s += step;
        c.nx += nx;
        c.ny += ny;
        c.nz += nz;
        c.area += area;
        c.occ.push(i, i + step);
      }
    }
  }
  const out = [];
  for (const c of cells.values()) {
    const I = new Uint32Array(c.n);
    let w = 0;
    const box = new Float64Array([1e9, 1e9, 1e9, -1e9, -1e9, -1e9]);
    for (let j = 0; j < c.L.length; j += 2)
      for (let i = c.L[j]; i < c.L[j + 1]; i++) {
        const v = (I[w++] = idx[i]) * 8;
        const x = f[v],
          y = f[v + 1],
          z = f[v + 2];
        if (x < box[0]) box[0] = x;
        if (x > box[3]) box[3] = x;
        if (y < box[1]) box[1] = y;
        if (y > box[4]) box[4] = y;
        if (z < box[2]) box[2] = z;
        if (z > box[5]) box[5] = z;
      }
    for (let a = 0; a < 3; a++) {
      box[a] -= 0.15;
      box[a + 3] += 0.15;
    }
    const nl = Math.hypot(c.nx, c.ny, c.nz) || 1;
    out.push({
      M,
      I,
      box,
      st,
      carve: c.s >= 24 && box[4] > 0 && c.area > 0.3,
      state: 0,
      w: 0,
      used: 0,
      id: 0,
      fp: 0,
      key: 0,
      vis: false,
      fn: [c.nx / nl, c.ny / nl, c.nz / nl],
      spread: c.area ? nl / 127 / c.area : 0,
      area: c.area,
      occ: null,
      runs: c.occ,
      idx,
      est: c.n / 3 + c.ea * DENS[st][0],
      ref: 0.12,
      pri: DENS[st][1],
    });
  }
  return out;
}

function occOf(c) {
  const f = new Float32Array(c.M.buf),
    sg = new Int8Array(c.M.buf),
    o = [];
  for (let i = 0; i < c.runs.length; i += 2) occluderOf(f, sg, c.idx, c.runs[i], c.runs[i + 1], o);
  c.runs = c.idx = null;
  return (c.occ = Float32Array.from(o));
}
let MAP = new Int32Array(0);
function extract(c) {
  if (MAP.length < c.M.nv) MAP = new Int32Array(c.M.nv);
  const src = new Uint32Array(c.M.buf),
    map = MAP,
    I = new Uint32Array(c.I.length);
  let n = 0;
  const list = new Int32Array(Math.min(c.M.nv, I.length));
  for (let i = 0; i < I.length; i++) {
    const v = c.I[i];
    let m = map[v];
    if (!m) {
      list[n] = v;
      m = map[v] = ++n;
    }
    I[i] = m - 1;
  }
  const buf = new ArrayBuffer(n * 32),
    d = new Uint32Array(buf);
  for (let i = 0; i < n; i++) {
    map[list[i]] = 0;
    const v = list[i] * 8;
    for (let k = 0; k < 8; k++) d[i * 8 + k] = src[v + k];
  }
  return { buf, nv: n, idx: I, hold: c.hold || null };
}

class Arena {
  constructor(n) {
    this.free = [[0, n]];
    this.n = n;
    this.used = 0;
  }
  get(k) {
    for (let i = 0; i < this.free.length; i++) {
      const f = this.free[i];
      if (f[1] >= k) {
        const at = f[0];
        f[0] += k;
        f[1] -= k;
        if (!f[1]) this.free.splice(i, 1);
        this.used += k;
        return at;
      }
    }
    return -1;
  }
  put(at, k) {
    this.used -= k;
    const F = this.free;
    let i = 0;
    while (i < F.length && F[i][0] < at) i++;
    F.splice(i, 0, [at, k]);
    if (i + 1 < F.length && F[i][0] + F[i][1] === F[i + 1][0]) {
      F[i][1] += F[i + 1][1];
      F.splice(i + 1, 1);
    }
    if (i > 0 && F[i - 1][0] + F[i - 1][1] === F[i][0]) {
      F[i - 1][1] += F[i][1];
      F.splice(i, 1);
    }
  }
}

export async function mxAttach(h, A, api) {
  try {
    if (!S.failed && api.R.gpu && (S.srcs.length || S.host.length)) await attach(h, A, api);
  } catch (e) {
    S.failed = String(e?.message || e);
    S.rt = null;
    console.warn('[masonry] off:', e);
    for (const s of S.srcs) s.it.mx = null;
  }
  S.srcs = [];
  S.host = [];
  register();
}

async function attach(h, A, api) {
  const t0 = performance.now();
  const { ctx } = h,
    d = ctx.device,
    E = ctx.engine,
    geo = A.geo;
  let FP = await h.mxPipes;
  if (!FP || FP.gDesc !== A.gDesc) FP = nearPipes(ctx, A.gDesc, A.code);
  const groups = [],
    all = [],
    hosts = S.host.filter((H) => H.st === 'annex' && H.vb && geo?.scene);
  let plainN = 0,
    capN = 0;
  const addGroup = (G) => {
    G.chunks = [];
    G.hide = false;
    G.want = false;
    G.near = false;
    G.slot = MAXDRAW + groups.length;
    capN += G.src.length;
    groups.push(G);
    return G;
  };
  const fill = (G, chunks) => {
    G.chunks = chunks;
    for (const c of chunks) {
      c.G = G;
      c.id = all.length;
      c.first = plainN;
      c.ni = c.I.length;
      plainN += c.ni;
      all.push(c);
      c.cur = null;
      c.mix = 0;
      c.t = 0;
      c.shown = -9;
      if (c.carve)
        c.L = [0, 1].map((l) => ({
          c,
          l,
          state: 0,
          used: 0,
          key: 0,
          full: 0,
          id: c.id * 2 + l,
          est: l ? c.I.length / 3 + (c.est - c.I.length / 3) * 0.32 : c.est,
        }));
    }
  };
  for (const s of S.srcs) {
    const it = s.it;
    addGroup({
      it,
      M: s.M,
      src: s.M.idx,
      st: s.st,
      page: s.page,
      vb: api.R.gpu.vbs[it.page],
      at: s.M.at,
      cull: it.cull % 3,
      rec: Float32Array.from(it.rec),
      box: it.box,
    });
  }
  const { site, fit } = S.early;
  S.early = null;
  for (const G of groups) if (G.it) G.it.mx = G;
  const mk = (label, size, usage) => d.createBuffer({ label, size, usage: usage | GPUBufferUsage.COPY_DST });
  let nearSet = null,
    aside = null,
    pib = null,
    pipes = null,
    ppipes = null,
    bpipes = null;
  const o = ctx.options || {};
  let broken = typeof Worker === 'undefined',
    asked = !!o.capture;
  try {
    const u = new URLSearchParams(globalThis.location?.search || '').get('capture');
    if (u !== null && u !== '0' && u !== 'false') asked = true;
  } catch {}
  const wantSync = () => broken || !!(o.geofxMasonrySync ?? (asked || globalThis.GEOFX?.capture === true));
  const rt = {
    groups,
    all,
    cand: [],
    frame: 0,
    drawn: 0,
    replaced: 0,
    plain: 0,
    lim: 0,
    list: [],
    inst: null,
    ib: null,
    pool: null,
    resident: new Set(),
    queue: [],
    workers: [],
    pending: 0,
    genMs: 0,
    gen: 0,
    near: 0,
    live: [],
    seen: 0,
    edge: 0,
    stats: { carvedSrc: 0, carvedTris: 0, area: 0, blocks: 0 },
    sync: wantSync(),
    calls: 0,
    snap: false,
    dirty: true,
    key: new Float64Array(20).fill(NaN),
    fading: false,
    epoch: 0,
  };
  const env = api.R.provs[0]?.env,
    memo = new Map(),
    filmed = !!(env?.view && env.cameras?.length);
  const refOf = (b) => {
    if (!filmed) return 0.12;
    const x = Math.floor((b[0] + b[3]) / 20),
      y = Math.floor((b[1] + b[4]) / 20),
      z = Math.floor((b[2] + b[5]) / 20),
      k = (x + 512) * 1048576 + (y + 512) * 1024 + z + 512;
    let r = memo.get(k);
    if (r === undefined) {
      const v = env.view([x * 10, y * 10, z * 10], [x * 10 + 10, y * 10 + 10, z * 10 + 10]);
      r = v.seen ? Math.min(0.16, Math.max(0.07, v.footprint)) : 0.12;
      memo.set(k, r);
    }
    return r;
  };
  for (const H of hosts) {
    const plan = hostChunks(new Float32Array(H.buf), H.idx);
    const hg = geo.scene.compiled.groups.filter((g) => g.tag?.name === H.name);
    if (hg.length !== plan.length || hg.some((g, i) => !g.single || g.maxDist || g.lv[0].count !== plan[i].idx.length))
      continue;
    const rec = H.rec || Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -1, -1, 0, 0);
    plan.forEach((p, i) =>
      addGroup({
        hg: hg[i],
        M: H,
        src: p.idx,
        st: H.st,
        page: -1,
        vb: H.vb,
        at: H.at,
        cull: hostCull(H),
        rec,
        box: Float64Array.from([...p.lo, ...p.hi]),
      }),
    );
  }
  for (const G of groups) {
    fill(G, chunk(G.M, G.src, G.st));
    G.src = null;
    for (const c of G.chunks) {
      occOf(c);
      if (c.carve) c.ref = refOf(c.box);
    }
  }
  const upload = (G) => {
    if (!G.chunks.length) return;
    const c0 = G.chunks[0].first,
      c1 = G.chunks[G.chunks.length - 1],
      PI = new Uint32Array(c1.first + c1.I.length - c0);
    for (const c of G.chunks) for (let i = 0; i < c.I.length; i++) PI[c.first - c0 + i] = c.I[i] + G.at;
    d.queue.writeBuffer(pib, c0 * 4, PI);
  };
  pib = mk('mxPlain', Math.max(4, capN) * 4, GPUBufferUsage.INDEX);
  for (const G of groups) upload(G);
  hosts.length = 0;
  memo.clear();
  for (const G of groups) {
    G.M.idx = null;
    let any = false;
    for (const c of G.chunks)
      if (c.carve) any = true;
      else {
        c.I = null;
        c.M = null;
      }
    if (!any) G.M.buf = null;
  }
  rt.inst = new Float32Array((MAXDRAW + groups.length) * 16);
  rt.ib = mk('mxInst', rt.inst.byteLength, GPUBufferUsage.VERTEX);
  for (const G of groups) rt.inst.set(G.rec, G.slot * 16);
  if (groups.length) d.queue.writeBuffer(rt.ib, MAXDRAW * 64, rt.inst, MAXDRAW * 16, groups.length * 16);
  const pool = () =>
    rt.pool ||
    (rt.pool = {
      vb: mk('mxVerts', POOL_V * 32, GPUBufferUsage.VERTEX),
      mb: mk('mxMorph', POOL_V * 16, GPUBufferUsage.VERTEX),
      ib: mk('mxIdx', POOL_I * 4, GPUBufferUsage.INDEX),
      V: new Arena(POOL_V),
      I: new Arena(POOL_I),
    });
  const evict = (c) => {
    rt.pool.V.put(c.v, c.nv);
    rt.pool.I.put(c.i, c.ni);
    rt.resident.delete(c);
    c.state = 0;
  };
  const clearRun = (at, len, A, k) => {
    const L = [...rt.resident].sort((a, b) => a[at] - b[at]);
    let best = null,
      bs = Infinity;
    for (let i = 0; i < L.length; i++) {
      if (L[i].used >= rt.keep) continue;
      const s0 = i ? L[i - 1][at] + L[i - 1][len] : 0;
      let cost = 0;
      for (let j = i; j < L.length && L[j].used < rt.keep; j++) {
        cost += 1 / (1 + rt.frame - L[j].used);
        if (cost >= bs) break;
        const e = j + 1 < L.length ? L[j + 1][at] : A.n;
        if (e - s0 >= k) {
          bs = cost;
          best = [i, j];
          break;
        }
      }
    }
    if (!best) return false;
    for (let j = best[0]; j <= best[1]; j++) evict(L[j]);
    return true;
  };
  const spare = () => {
    let n = 0;
    for (const x of rt.resident) if (x.used < rt.keep) n += x.nv;
    return n + POOL_V - rt.pool.V.used;
  };
  const store = (c, r, late) => {
    if (!r.st.carved) {
      c.state = 3;
      return;
    }
    const P = pool(),
      ni = r.idx.length;
    let v = P.V.get(r.nv),
      i = v < 0 ? -1 : P.I.get(ni);
    if (v < 0 || i < 0) {
      if (v >= 0) P.V.put(v, r.nv);
      v = i = -1;
      for (const keep of c.extra ? [KEEP] : [KEEP, 0]) {
        rt.keep = rt.frame - keep;
        if (c.extra && spare() < POOL_V * 0.3) break;
        const old = [...rt.resident].filter((x) => x.used < rt.keep).sort((a, b) => a.used - b.used || a.id - b.id);
        let k = 0,
          freed = 0;
        while (k < old.length && freed < POOL_V * 0.15) {
          freed += old[k].nv;
          evict(old[k++]);
        }
        v = P.V.get(r.nv);
        if (v < 0 && clearRun('v', 'nv', P.V, r.nv)) v = P.V.get(r.nv);
        if (v >= 0) {
          i = P.I.get(ni);
          if (i < 0 && clearRun('i', 'ni', P.I, ni)) i = P.I.get(ni);
          if (i >= 0) break;
          P.V.put(v, r.nv);
          v = -1;
        }
      }
      if (v < 0 || i < 0) {
        if (v >= 0) P.V.put(v, r.nv);
        c.state = 0;
        c.full = rt.frame;
        if (!c.extra) rt.full = rt.frame;
        return;
      }
    }
    for (let k = 0; k < ni; k++) r.idx[k] += v;
    d.queue.writeBuffer(P.vb, v * 32, r.buf);
    d.queue.writeBuffer(P.mb, v * 16, r.morph);
    d.queue.writeBuffer(P.ib, i * 4, r.idx);
    c.v = v;
    c.i = i;
    c.nv = r.nv;
    c.ni = ni;
    c.state = 2;
    c.full = 0;
    c.st2 = r.st;
    rt.resident.add(c);
    rt.gen++;
    for (const k of ['carvedSrc', 'carvedTris', 'area']) rt.stats[k] += r.st[k];
    rt.stats.blocks += r.st.carved;
    if (late) rt.dirty = true;
  };
  const opts = (L) => ({
    ...STYLES[L.c.st],
    ...(S.tune.styles?.[L.c.st] || {}),
    K: S.tune.K,
    site,
    lod: L.l ? S.tune.mid : 1,
  });
  const lodMod = E.modules.find((m) => m.modId === 'lod');
  let done = null;
  const busy = () => {
    if (!lodMod) return;
    if (rt.pending && !done) lodMod.busy = new Promise((ok) => (done = ok));
    else if (!rt.pending && done) {
      const f = done;
      done = null;
      lodMod.busy = null;
      f();
    }
  };
  let gate = false;
  const pumpSoon = () => {
    if (gate) return;
    if (rt.workers.some((W) => W.job)) {
      pump();
      return;
    }
    gate = true;
    let open = false;
    const go = () => {
      if (open) return;
      open = true;
      gate = false;
      if (!rt.dead) pump();
    };
    setTimeout(() => {
      setTimeout(go, 1000);
      d.queue.onSubmittedWorkDone().then(go, go);
    }, 0);
  };
  let rest = 0;
  const restSoon = () => {
    clearTimeout(rest);
    rest = setTimeout(() => {
      if (rt.pending || gate) {
        if (!rt.dead) restSoon();
        return;
      }
      for (const W of rt.workers) W.w.terminate();
      rt.workers = [];
    }, REST);
  };
  const pump = () => {
    if (gate) return;
    if (rt.queue.length && !rt.workers.length) {
      startWorkers();
      if (!rt.workers.length) {
        for (const c of rt.queue) {
          c.state = 0;
          rt.pending--;
        }
        rt.queue = [];
        rt.dirty = true;
        busy();
        return;
      }
    }
    let sorted = false;
    for (const W of rt.workers) {
      if (W.job || !rt.queue.length) continue;
      if (!sorted) {
        rt.queue.sort((a, b) => b.key - a.key);
        sorted = true;
      }
      const c = rt.queue.pop();
      W.job = c;
      W.t = performance.now();
      W.epoch = rt.epoch;
      const src = extract(c.c);
      W.w.postMessage({ id: c.id, src, o: opts(c) }, [src.buf, src.idx.buffer]);
    }
  };
  const startWorkers = () => {
    if (rt.workers.length || rt.sync) return;
    try {
      const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2));
      for (let i = 0; i < n; i++) {
        const W = { w: new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), job: null };
        W.w.onmessage = (e) => {
          const c = W.job;
          W.job = null;
          rt.pending--;
          rt.genMs += performance.now() - W.t;
          if (rt.dead) return;
          if (W.epoch !== rt.epoch) {
            c.state = 0;
            rt.dirty = true;
          } else if (e.data.error) {
            c.state = 3;
            console.warn('[masonry]', e.data.error);
          } else store(c, e.data.r, true);
          pump();
          busy();
          if (!rt.pending) restSoon();
        };
        W.w.onerror = (e) => {
          e.preventDefault?.();
          broken = true;
          rt.sync = true;
          if (W.job) {
            W.job.state = 0;
            rt.pending--;
            W.job = null;
          }
          for (const c of rt.queue) {
            c.state = 0;
            rt.pending--;
          }
          rt.queue = [];
          rt.workers = rt.workers.filter((x) => x !== W);
          rt.dirty = true;
          busy();
        };
        rt.workers.push(W);
      }
    } catch {
      broken = true;
      rt.sync = true;
    }
  };
  const request = (c) => {
    if (c.c.hold === undefined) c.c.hold = fit.near(c.c.box);
    if (!rt.sync) startWorkers();
    if (rt.sync) {
      const t = performance.now();
      try {
        store(c, (S.carve || carve)(extract(c.c), opts(c)), false);
      } catch (e) {
        c.state = 3;
        console.warn('[masonry]', e);
      }
      rt.genMs += performance.now() - t;
      return;
    }
    c.state = 1;
    rt.pending++;
    rt.queue.push(c);
  };
  const occ = new Occlusion(),
    gr = ctx.services.station?.ground,
    groundAt = gr?.at ? (x, z) => gr.at(x, z) : null;
  const reach = () => {
    const T = S.tune,
      q = S.q;
    return q >= 0 ? T.reach0 + (T.reach1 - T.reach0) * q : T.reach0 + (T.reach0 - T.reachLo) * q;
  };
  rt.reach = reach;
  const depthOf = (W, b) => {
    const z = b[W.ax > 0 ? 0 : 3] * W.ax + b[1 + (W.ay > 0 ? 0 : 3)] * W.ay + b[2 + (W.az > 0 ? 0 : 3)] * W.az + W.aw;
    return z > 0.5 ? z : 0.5;
  };
  const release = () => {
    for (const G of groups)
      if (G.hide) {
        G.hide = false;
        if (G.hg) G.hg.maxDist = 0;
      }
    api.R.gpu.invalidate();
    if (geo?.scene) geo.scene.version++;
  };
  rt.release = release;
  const show = (c, t, f) => {
    const w = t * t * (3 - 2 * t);
    if (w <= 0.002) {
      c.w = 0;
      c.t = 0;
      return;
    }
    c.w = w;
    c.t = t;
    c.G.want = true;
    c.cur = c.L[f > 0 ? 0 : 1];
    c.mix = f;
    c.shown = rt.frame;
    if (f > 0) c.L[0].used = rt.frame;
    if (f < 1) c.L[1].used = rt.frame;
  };
  const follow = () => {
    const s = wantSync();
    if (s === rt.sync) return;
    rt.sync = s;
    rt.dirty = true;
    rt.live.length = 0;
    rt.seen = 0;
    if (!s) return;
    for (const c of rt.queue) {
      c.state = 0;
      rt.pending--;
    }
    rt.queue = [];
    rt.epoch++;
    for (const W of rt.workers) if (W.job) W.job.state = 0;
    for (const c of all) if (c.L) for (const L of c.L) L.full = 0;
    rt.full = 0;
    busy();
    if (!rt.pending && rt.workers.length) restSoon();
  };
  rt.select = (fr) => {
    follow();
    rt.calls++;
    rt.fr = fr;
    const f = fr.frame.views,
      m = f.viewProjNJ || f.viewProj,
      H = E.outH || fr.height,
      R1 = S.on && h.ctl.enabled() && !(h.ctl.debug > 0.5) ? reach() : 0;
    const pre = !rt.sync && !Number.isFinite(fr.cam?.editT);
    let same = !rt.dirty && !rt.fading && rt.pre === pre;
    const K = rt.key;
    rt.pre = pre;
    for (let i = 0; i < 16; i++)
      if (K[i] !== m[i]) {
        K[i] = m[i];
        same = false;
      }
    if (K[16] !== R1 || K[17] !== H || K[18] !== api.version || K[19] !== S.q) {
      K[16] = R1;
      K[17] = H;
      K[18] = api.version;
      K[19] = S.q;
      same = false;
    }
    const now = rt.sync ? 0 : performance.now(),
      dt = Math.min(0.05, Math.max(0.004, (now - (rt.last || now - 16)) / 1000));
    rt.last = now;
    if (same) return;
    rt.dirty = false;
    rt.fading = false;
    rt.frame++;
    let changed = false,
      hchanged = false,
      n = 0;
    rt.list.length = 0;
    rt.drawn = rt.replaced = rt.plain = rt.fine = rt.lim = rt.blending = 0;
    const cand = rt.cand;
    cand.length = 0;
    if (R1 > 0) {
      const W = makeView(m, H, 1, { cull: !A.info.noCull, margin: 0.01 });
      const focal = (W.focal * 1080) / H,
        eye = f.camPos,
        ahead = pre ? 1.3 : 1,
        band = S.tune.band;
      const centre = (b) => {
        const x = (b[0] + b[3]) / 2,
          y = (b[1] + b[4]) / 2,
          z = (b[2] + b[5]) / 2,
          cw = Math.max(0.5, m[3] * x + m[7] * y + m[11] * z + m[15]);
        const sx = (m[0] * x + m[4] * y + m[8] * z + m[12]) / cw,
          sy = (m[1] * x + m[5] * y + m[9] * z + m[13]) / cw;
        return 0.8 + 0.3 * Math.min(1.2, Math.hypot(sx, sy));
      };
      if (rt.near < 4)
        for (const G of groups) {
          G.want = false;
          G.near = false;
          if (!G.chunks.length) continue;
          const live = G.it ? G.it.src.P.on && !(G.it.maxDist && G.it.maxDist < 0.01) : geo.on();
          if (!live || depthOf(W, G.box) / focal >= R1 * ahead * 0.16 || !boxVisible(W, G.box)) continue;
          G.near = true;
          for (const c of G.chunks) {
            c.w = 0;
            c.vis = boxVisible(W, c.box);
            if (!c.carve || !c.vis) continue;
            const fp = (c.fp = depthOf(W, c.box) / focal);
            c.key = (fp / c.ref) * c.pri;
            if (c.key > R1 * ahead) continue;
            c.key *= centre(c.box);
            if (c.spread > 0.5 && eye) {
              const b = c.box,
                dx = eye[0] - (b[0] + b[3]) / 2,
                dy = eye[1] - (b[1] + b[4]) / 2,
                dz = eye[2] - (b[2] + b[5]) / 2;
              if ((dx * c.fn[0] + dy * c.fn[1] + dz * c.fn[2]) / (Math.hypot(dx, dy, dz) || 1) < -0.3) continue;
            }
            cand.push(c);
          }
        }
      const ease = !rt.sync && !rt.snap && fr.historyValid !== false && rt.seen > 0 && S.tune.ease > 0,
        st = ease ? dt / S.tune.ease : 1;
      rt.seen = 1;
      if (cand.length) {
        if (S.tune.occ) {
          occ.begin(m);
          for (const G of groups) if (G.near) for (const c of G.chunks) if (c.vis && c.occ.length) occ.add(c.occ);
        }
        cand.sort(byKey);
        const q = S.q,
          T = S.tune,
          cap = T.cap * 0.82 * (q >= 0 ? 0.55 + 0.45 * q : 0.55 + 0.3 * q),
          fineAt = T.fineAt * (q >= 0 ? 0.7 + 0.5 * q : 0.7 + 0.4 * q);
        const span = R1 * (1 - band);
        let lim = R1,
          nC = 0,
          nv = 0,
          rest = 0;
        for (let i = 0; i < cand.length && rest < cap * 1.6; i++) {
          const c = cand[i];
          if (T.occ && (occ.hidden(c.box) || (groundAt && eye && behindGround(groundAt, eye, c.box)))) continue;
          cand[nv++] = c;
          c.t0 = sat((R1 - c.key) / span);
          rest += c.L[1].est * c.t0;
        }
        cand.length = nv;
        const canBlend = !!bpipes;
        const share = Math.max(cap * 0.45, Math.min(cap * 0.8, cap - rest * 0.6));
        const bw = canBlend ? fineAt * T.blend : 0;
        let n0 = 0,
          acc = 0;
        while (n0 < nv && acc < share * 1.6 && cand[n0].key < fineAt) {
          cand[n0].cost = cand[n0].L[0].est;
          acc += cand[n0++].cost;
        }
        spentBefore(cand, n0);
        rt.edge = fineAt;
        acc = 0;
        let n1 = 0;
        for (; n1 < nv && acc < cap * 1.5; n1++) {
          const c = cand[n1];
          let f = 0;
          if (n1 < n0) {
            f =
              bw > 0
                ? Math.min(sat((fineAt - c.key) / bw), sat((1.15 * share - c.u) / (0.5 * share)))
                : c.u < share
                  ? 1
                  : 0;
            if (f < 0.5 && rt.edge === fineAt) rt.edge = c.key;
          }
          c.f = f;
          c.cost = c.L[1].est + (c.L[0].est - c.L[1].est) * f + c.L[1].est * Math.min(1, 6 * f * (1 - f));
          acc += c.cost;
        }
        spentBefore(cand, n1);
        rt.keep = rt.frame - KEEP;
        const roomy = !rt.sync && !rt.full && (rt.pool.V.used < POOL_V * 0.7 || spare() > POOL_V * 0.4);
        for (let i = 0; i < n1; i++) {
          const c = cand[i],
            t = Math.min(c.t0, sat((1.15 * cap - c.u) / (0.6 * cap)));
          if (t <= 0 && c.key < R1) {
            lim = c.key;
            break;
          }
          let f = c.f;
          f = sat((f - 0.03) / 0.94);
          c.f = f;
          c.t0 = t < 0.03 ? 0 : t;
          const L = (c.pick = c.L[f > 0 ? 0 : 1]);
          if (!pre && c.t0 <= 0) continue;
          L.key = c.key;
          L.used = rt.frame;
          L.extra = false;
          cand[nC++] = c;
          if (f > 0 && f < 1) {
            c.L[1].key = c.key;
            c.L[1].used = rt.frame;
            c.L[1].extra = false;
          } else if (
            !rt.sync &&
            (f === 0 ? c.key < fineAt * 1.1 : f === 1 && (c.key > fineAt - bw * 2 || c.u > cap * 0.3))
          ) {
            const O = c.L[1 - L.l];
            O.key = c.key + 1;
            if (roomy && O.state === 0 && (!O.full || rt.frame - O.full > 120)) {
              O.used = rt.frame;
              O.extra = true;
              request(O);
            }
          }
        }
        cand.length = nC;
        rt.lim = lim;
        if (!rt.sync)
          for (const c of rt.live) {
            if (c.mix > 0) c.L[0].used = rt.frame;
            if (c.mix < 1) c.L[1].used = rt.frame;
          }
        rt.keep = rt.frame;
        let shut = false;
        if (rt.full) {
          const free = spare(),
            cut = fr.historyValid === false;
          shut = !(cut ? free > POOL_V * 0.1 : rt.frame - rt.full >= 60 && free > POOL_V * 0.25);
          if (!shut) rt.full = 0;
        }
        const ask = (L) => {
          L.used = rt.frame;
          L.extra = false;
          if (L.state === 0 && !shut && !(rt.full && rt.full === rt.frame)) request(L);
          return L.state === 2;
        };
        for (const c of cand) {
          const F0 = c.L[0],
            F1 = c.L[1];
          let f = c.f,
            t = c.t0;
          const seen = c.cur && c.shown === rt.frame - 1,
            held = seen && !rt.sync;
          let has0 = f > 0 ? ask(F0) : held && c.mix > 0 && F0.state === 2,
            has1 = f < 1 ? ask(F1) : held && c.mix < 1 && F1.state === 2;
          if (!has0 && f === 1 && !has1 && (F0.state === 3 || shut || rt.full || (!rt.sync && F1.state === 2)))
            has1 = ask(F1);
          if (!has0 && !has1) continue;
          if (!has0) f = 0;
          else if (!has1) {
            if (seen && c.mix === 1) ask(F1);
            f = 1;
          }
          if (!rt.sync) {
            if (seen) {
              if (has0 && has1 && bpipes) f = toward(c.mix, f, st);
              t = toward(c.t, t, st);
            } else if (ease) t = toward(0, t, st);
            if (t !== c.t0 || (f !== c.f && has0 && has1)) rt.fading = true;
            if (t > 0 && t < 0.03) t = c.t0 > 0 ? 0.03 : 0;
            if (f > 0 && f < 1 && !bpipes) f = f < 0.5 ? 0 : 1;
          }
          show(c, t, f);
        }
      }
      if (ease)
        for (const c of rt.live) {
          if (c.shown === rt.frame || c.shown !== rt.frame - 1) continue;
          const G = c.G;
          if (!(G.it ? G.it.src.P.on && !(G.it.maxDist && G.it.maxDist < 0.01) : geo.on())) continue;
          if (!G.near) {
            G.near = true;
            for (const k of G.chunks) {
              k.w = 0;
              k.vis = boxVisible(W, k.box);
            }
          }
          if (!c.vis || (c.mix > 0 && c.L[0].state !== 2) || (c.mix < 1 && c.L[1].state !== 2)) continue;
          rt.fading = true;
          show(c, toward(c.t, 0, st), c.mix);
        }
      rt.live.length = 0;
    } else {
      for (const G of groups) G.want = false;
      rt.live.length = 0;
      rt.seen = 0;
    }
    for (const G of groups) {
      const want = G.want;
      if (want !== G.hide) {
        G.hide = want;
        if (G.it) changed = true;
        else {
          G.hg.maxDist = want ? 1e-4 : 0;
          hchanged = true;
        }
      }
      if (!want) continue;
      for (const c of G.chunks) {
        if (!c.vis) continue;
        if (c.w > 0 && n < MAXDRAW - 1) {
          const q = n * 16;
          rt.inst.set(G.rec, q);
          rt.inst[q + 15] = c.w;
          c.slot = n++;
          rt.drawn += c.cur.ni / 3;
          rt.replaced += c.ni / 3;
          if (!c.cur.l) rt.fine += c.cur.ni / 3;
          if (c.mix > 0 && c.mix < 1) {
            const f = c.mix * c.mix * (3 - 2 * c.mix);
            rt.inst[q + 14] = -(1 + f);
            rt.inst.set(G.rec, q + 16);
            rt.inst[q + 30] = -(3 + f);
            rt.inst[q + 31] = c.w;
            n++;
            rt.drawn += c.L[1].ni / 3;
            rt.blending++;
          }
        } else {
          c.w = 0;
          rt.plain += c.ni / 3;
        }
        rt.list.push(c);
        if (c.w > 0 && !rt.sync) rt.live.push(c);
      }
    }
    rt.snap = false;
    if (rt.queue.length) {
      let k = 0;
      for (const c of rt.queue) {
        if (c.used === rt.frame) rt.queue[k++] = c;
        else {
          c.state = 0;
          rt.pending--;
        }
      }
      rt.queue.length = k;
      if (k) pumpSoon();
      else if (!rt.pending && rt.workers.length) restSoon();
    }
    busy();
    if (n) d.queue.writeBuffer(rt.ib, 0, rt.inst, 0, n * 16);
    rt.list.sort(byDraw);
    if (changed) api.R.gpu.invalidate();
    if (hchanged) geo.scene.version++;
  };
  rt.draw = (p) => {
    if (aside) {
      firstDraw(p, A, aside, nearSet, 3);
      aside = null;
      p.setPipeline(A.G);
    }
    if (!rt.list.length || A.info.hide || !rt.pool) return;
    A.fgrp(A.gBG).forEach((g, i) => p.setBindGroup(i, g));
    p.setVertexBuffer(1, rt.ib);
    let mode = -1,
      vb = null,
      dense = false,
      run = 0,
      at = 0,
      slot = 0;
    for (const c of rt.list) {
      const G = c.G;
      if (c.w > 0) {
        if (!dense) {
          if (run) {
            p.drawIndexed(run, 1, at, 0, slot);
            run = 0;
          }
          dense = true;
          mode = -1;
          p.setVertexBuffer(0, rt.pool.vb);
          p.setVertexBuffer(2, rt.pool.mb);
          p.setIndexBuffer(rt.pool.ib, 'uint32');
        }
        if (c.mix > 0 && c.mix < 1) {
          if (mode !== G.cull + 3) {
            p.setPipeline(bpipes[G.cull]);
            mode = G.cull + 3;
          }
          p.drawIndexed(c.L[0].ni, 1, c.L[0].i, 0, c.slot);
          p.drawIndexed(c.L[1].ni, 1, c.L[1].i, 0, c.slot + 1);
          continue;
        }
        if (mode !== G.cull) {
          p.setPipeline(pipes[G.cull]);
          mode = G.cull;
        }
        p.drawIndexed(c.cur.ni, 1, c.cur.i, 0, c.slot);
        continue;
      }
      if (!vb) p.setIndexBuffer(pib, 'uint32');
      if (run && (c.first !== at + run || G.slot !== slot)) {
        p.drawIndexed(run, 1, at, 0, slot);
        run = 0;
      }
      if (vb !== G.vb) {
        vb = G.vb;
        p.setVertexBuffer(0, vb);
      }
      if (mode !== G.cull) {
        p.setPipeline(ppipes[G.cull]);
        mode = G.cull;
      }
      if (!run) {
        at = c.first;
        slot = G.slot;
      }
      run += c.ni;
    }
    if (run) p.drawIndexed(run, 1, at, 0, slot);
    p.setPipeline(A.G);
  };
  rt.reset = () => {
    for (const c of [...rt.resident]) evict(c);
    for (const c of all)
      if (c.L)
        for (const L of c.L) {
          if (L.state === 3) L.state = 0;
          L.full = 0;
        }
    rt.epoch++;
    rt.full = 0;
    rt.dirty = true;
    rt.stats = { carvedSrc: 0, carvedTris: 0, area: 0, blocks: 0 };
  };
  rt.idle = async () => {
    while (rt.pending > 0 && !rt.dead) await new Promise((r) => setTimeout(r, 10));
  };
  rt.owed = () => !rt.sync && !rt.dead && (rt.pending > 0 || rt.fading || rt.dirty);
  rt.ready = async () => {
    for (let i = 0; i < 12 && !rt.dead; i++) {
      await rt.idle();
      if (!rt.fr || rt.dead) return;
      if (!rt.dirty && !rt.fading && wantSync() === rt.sync) return;
      rt.snap = true;
      rt.dirty = true;
      mxFrame(rt.fr);
      rt.snap = false;
      if (!rt.pending && !rt.dirty) return;
    }
  };
  rt.dispose = () => {
    rt.dead = true;
    clearTimeout(rest);
    for (const W of rt.workers) W.w.terminate();
    rt.workers = [];
    for (const b of [...(pib ? [pib, rt.ib] : []), ...(rt.pool ? [rt.pool.vb, rt.pool.mb, rt.pool.ib] : [])])
      b.destroy();
    rt.pending = 0;
    busy();
    if (S.rt === rt) S.rt = null;
  };
  rt.bytes = () => (pib ? pib.size + rt.ib.size : 0) + (rt.pool ? POOL_V * 48 + POOL_I * 4 : 0);
  rt.styles = STYLES;
  rt.site = site;
  if (lodMod) {
    const prev = lodMod.dispose;
    lodMod.dispose = function () {
      rt.dispose();
      return prev?.call(this);
    };
  }
  nearSet = await FP.near;
  if (!nearSet) rt.near = 4;
  else {
    [pipes, bpipes] = nearSet;
    ppipes = nearSet[2].map((x, k) => (k ? x : A.G));
    rt.near = 3;
    pool();
    startWorkers();
    const wb = firstBuf(d);
    rt.primed = await drawAside(d, A, wb, nearSet);
    if (rt.primed) wb.destroy();
    else aside = wb;
  }
  rt.loadMs = performance.now() - t0;
  S.rt = rt;
  S.api = api;
}

const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const toward = (a, b, st) => (b > a ? Math.min(b, a + st) : Math.max(b, a - st));

const PRE = new Float64Array(8192);
function spentBefore(L, n) {
  n = Math.min(n, PRE.length - 1);
  PRE[0] = 0;
  for (let i = 0; i < n; i++) PRE[i + 1] = PRE[i] + L[i].cost;
  let j0 = 0;
  for (let i = 0; i < n; i++) {
    const k = L[i].key,
      h = k * 0.06 + 1e-6;
    while (L[j0].key < k - h) j0++;
    let u = PRE[j0];
    for (let j = j0; j < n && L[j].key < k + h; j++) u += L[j].cost * (0.5 + (k - L[j].key) / (2 * h));
    L[i].u = u;
  }
}
const byKey = (a, b) => a.key - b.key || a.id - b.id;
const byDraw = (a, b) => (a.w > 0) - (b.w > 0) || a.G.cull - b.G.cull || a.G.slot - b.G.slot || a.first - b.first;
export function mxFrame(fr) {
  if (S.rt)
    try {
      S.rt.select(fr);
    } catch (e) {
      fail(e);
    }
}
export function mxDraw(p) {
  if (S.rt)
    try {
      S.rt.draw(p);
    } catch (e) {
      fail(e);
    }
}

export function mxHost(E, ctrl) {
  const settle = ctrl?.settle;
  if (typeof settle !== 'function' || typeof requestAnimationFrame !== 'function') return;
  let gen = 0;
  ctrl.settle = function (n = 16) {
    const r = settle.call(this, n),
      rt = S.rt,
      mine = ++gen;
    if (!rt || !rt.owed()) return r;
    let seen = rt.calls;
    const t0 = performance.now();
    const tick = async () => {
      if (mine !== gen || S.rt !== rt || rt.dead || rt.calls !== seen || ctrl.isPlaying?.()) return;
      try {
        if (rt.dirty || rt.fading) {
          ctrl.renderFrame();
          seen = rt.calls;
          await E.device.queue.onSubmittedWorkDone();
        }
        if (mine !== gen || rt.calls !== seen) return;
        if (rt.owed() && performance.now() - t0 < 8000) {
          requestAnimationFrame(tick);
          return;
        }
        if (rt.fading || rt.dirty) {
          rt.snap = true;
          rt.dirty = true;
        }
        settle.call(ctrl, n);
      } catch (e) {
        console.warn('[masonry]', e);
      }
    };
    requestAnimationFrame(tick);
    return r;
  };
}
function fail(e) {
  console.warn('[masonry] off:', e);
  S.failed = String(e);
  const rt = S.rt;
  S.rt = null;
  try {
    rt.release();
  } catch {}
}

const COST = {
  default: [
    [-1, 0],
    [0, 0],
    [1, 0],
  ],
  opening: [
    [-1, 0],
    [0, 0],
    [1, 0],
  ],
  pier: [
    [-1, 0],
    [0, 0],
    [1, 0],
  ],
  cove: [
    [-1, 0],
    [0, 0],
    [1, 0],
  ],
  close: [
    [-1, -0.22],
    [-0.5, -0.11],
    [0, 0],
    [0.5, 0.3],
    [1, 0.43],
  ],
};
function register() {
  (globalThis.GEOFX ||= {}).parts ||= {};
  globalThis.GEOFX.parts.masonry = {
    name: 'masonry',
    kind: 'geometry',
    weight: 1,
    min: -1,
    max: 1,
    cost: COST,
    replaces: 'structures',
    apply(q) {
      q = Math.max(-1, Math.min(1, +q || 0));
      if (q !== S.q) {
        S.q = q;
        if (S.rt) S.rt.dirty = true;
      }
    },
    setOn(b) {
      S.on = !!b;
      if (S.rt) S.rt.dirty = true;
    },
    async stats() {
      const rt = S.rt;
      if (!rt) return { source: 0, drawn: 0, off: S.failed || 'no masonry' };
      const st = rt.stats;
      let src = 0,
        base = 0;
      for (const c of rt.all)
        if (c.carve) {
          src += c.est;
          base += c.ni / 3;
        }
      return {
        source: Math.round(src),
        base,
        drawn: rt.drawn + rt.plain,
        dense: rt.drawn,
        fine: rt.fine,
        blending: rt.blending,
        replaced: rt.replaced,
        chunks: rt.all.length,
        resident: rt.resident.size,
        pending: rt.pending,
        edge: st.carvedTris ? +Math.sqrt((2 * st.area) / st.carvedTris).toFixed(4) : TUNE.edge,
        gpuMB: +(rt.bytes() / 1048576).toFixed(1),
        loadMs: Math.round(rt.loadMs),
        primed: !!rt.primed,
        genMs: Math.round(rt.genMs),
        gen: rt.gen,
        q: S.q,
        reach: rt.reach(),
        limit: rt.lim,
      };
    },
    async ready() {
      if (S.rt)
        try {
          await S.rt.ready();
        } catch (e) {
          fail(e);
        }
    },
    tune: S.tune,
    dev: S,
  };
}
