import { prepare, GW } from './mesh.js';
import { MAP, TESS } from './gpu.js';

const NVT = [3, 6, 15, 45],
  NTT = [1, 4, 16, 64];

const D0 = {
  amp: 1,
  map: 0,
  param: 0,
  light: 0.5,
  cav: 0.3,
  shadow: 0,
  bump: 0.8,
  bias: 0,
  comp: 1.03,
  contact: 0,
  direct: 0.4,
  err: 1.6,
  edge: 0.0016,
  maxL: 2,
  smooth: 0.7,
};
const KINDS = {
  7: {
    name: 'chillies',
    mode: 1,
    closed: 1,
    param: 1,
    amp: 1.3,
    wrap: 1,
    tube: 0.004,
    edge: 0.0016,
    maxL: 3,
    px: 13,
    err: 4,
    cav: 0.35,
    light: 0.8,
    bump: 1.1,
    direct: 0.3,
    comp: 1.03,
    keepOpen: 1,
    buried: 0.17,
  },
  8: {
    name: 'chilli stems',
    mode: 2,
    wrap: 1,
    edge: 0.001,
    maxL: 3,
    px: 8,
    err: 3,
    cav: 0.3,
    bump: 0.7,
    comp: 1.04,
    keepOpen: 1,
    smooth: 0.8,
    buried: 0.17,
  },
  5: { name: 'eggs', mode: 3, closed: 1, wrap: 1, fit: 1, maxL: 1, still: 1, keepOpen: 1, buried: 0 },
  4: {
    name: 'wicker',
    mode: 4,
    map: 0.0001,
    amp: 1.1,
    edge: 0.0016,
    maxL: 3,
    px: 13,
    err: 3,
    cav: 0.6,
    light: 0.8,
    bump: 1.2,
    comp: 1.12,
    smooth: 0.6,
    seamW: 1,
    openW: 1,
    creaseW: 1,
  },
};

const off = (v) => v === 0 || v === false || v === '0' || v === 'off';
const ss = (a, b, x) => {
  const q = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return q * q * (3 - 2 * q);
};
const sbuf = (d, data, usage = 128) => {
  const b = d.createBuffer({ size: Math.max(16, Math.ceil(data.byteLength / 4) * 4), usage: usage | 8 });
  d.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength & ~3);
  return b;
};
async function cpipe(d, code, label) {
  const module = d.createShaderModule({ code, label });
  const e = (await module.getCompilationInfo()).messages.filter((x) => x.type === 'error');
  if (e.length)
    throw new Error(
      label +
        ': ' +
        e
          .slice(0, 4)
          .map((x) => `${x.lineNum}: ${x.message}`)
          .join('\n'),
    );
  return d.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'main' } });
}

export function setup(S) {
  const g = S.opts && S.opts.geo;
  if (off(g)) return;
  const O = g && typeof g === 'object' && g.produce !== undefined ? g.produce : {};
  if (off(O) || !S.stall2Props) return;
  const Q = (globalThis.__geoQ ||= { list: [], q: {} });
  const had = globalThis.__denseProduce;
  if (had && had.S === S && had.Q === Q) return had;
  const st = {
    q: Q.q.produce ?? 1,
    drawn: 0,
    dense: 0,
    replaced: 0,
    mb: 0,
    ms: 0,
    loadMs: 0,
    parts: {},
    source: 0,
    base: 0,
  };
  const api = { S, Q, st, O: typeof O === 'object' ? { ...O } : {}, attach: null };
  api.attach = async (ctx) => {
    try {
      return (api.client = await client(ctx, api));
    } catch (e) {
      console.warn('dense produce off: ' + (e.stack || e));
      return null;
    }
  };
  const R = (globalThis.__lodstall ||= { packs: [] });
  R.packs = (R.packs || []).filter((p) => p.name !== 'produce');
  R.packs.push({ name: 'produce', area: 'props', attach: api.attach });
  Q.list = Q.list.filter((c) => c.name !== 'produce');
  Q.list.push({
    name: 'produce',
    kind: 'geometry',
    cost: [
      [0, 0],
      [0.25, 0.5],
      [0.5, 1.0],
      [1, 1.8],
    ],
    filmCost: [
      [0, 0],
      [1, 0],
    ],
    weight: 3,
    min: 0,
    max: 1,
    rate: 0.25,
    floor: 0.25,
    apply(q) {
      st.q = q;
    },
    tris: () => st.dense,
  });
  globalThis.__denseProduce = api;
  return api;
}

async function client(ctx, api) {
  const t0 = performance.now(),
    { d, D, v0, i0 } = ctx,
    st = api.st,
    O = api.O,
    pack = ctx.pack;
  if (!pack || !pack.F || !pack.I || pack.nv !== 327883 || !ctx.pipes || !ctx.tex) return null;
  const code = ctx.S.stall2Props.wgsl || '';
  const tab = [
    ...(/const pp_T: array<vec4f, \d+> = array<vec4f, \d+>\((.*?)\);/.exec(code) || [null, ''])[1].matchAll(
      /vec4f\(([^)]*)\)/g,
    ),
  ].map((m) => m[1].split(',').map(Number));
  if (tab.length < 580) return null;
  const kinds = {};
  let slot = 0;
  for (const s in KINDS) {
    if (O.only && !O.only.includes(+s)) continue;
    const k = { ...D0, ...KINDS[s], ...((O.kinds || {})[s] || {}), id: +s, slot: slot++ };
    k.layer = Math.round(tab[s * 10][3]);
    k.tile = (tab[s * 10 + 5][3] | 0) & 1;
    if (k.layer < 0 || (tab[s * 10 + 5][3] | 0) & 2) k.map = 0;
    kinds[s] = k;
  }
  const pipes = Promise.all([cpipe(d, TESS, 'dense-produce'), cpipe(d, MAP, 'dense-produce-map')]);
  pipes.catch(() => {});
  const shared = await sharedForm(ctx, kinds);
  const M = prepare(pack, D.U, v0, kinds, O);
  if (!M) return null;
  const [cp, mp] = await pipes;
  const mapped = M.specs.filter((k) => k.map > 0.001);
  const HM = d.createTexture({ size: [512, 512, Math.max(2, mapped.length)], format: 'rgba16float', usage: 2 | 4 | 8 });
  const rep = d.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
  });
  const clp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const mu = new ArrayBuffer(256 * Math.max(1, mapped.length)),
    mU = new Uint32Array(mu),
    mF = new Float32Array(mu),
    mub = d.createBuffer({ size: mu.byteLength, usage: 72 });
  {
    const e = d.createCommandEncoder(),
      p = e.beginComputePass();
    p.setPipeline(mp);
    mapped.forEach((k, i) => {
      k.hl = i;
      mU.set([k.layer, k.tile], i * 64);
      mF.set([k.fine ?? 1.0, k.wide ?? 4.5, k.mgain ?? 2.5, 1], i * 64 + 2);
      p.setBindGroup(
        0,
        d.createBindGroup({
          layout: mp.getBindGroupLayout(0),
          entries: [
            { buffer: mub, offset: i * 256, size: 32 },
            ctx.tex.C,
            k.tile ? rep : clp,
            HM.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }),
          ].map((resource, binding) => ({ binding, resource })),
        }),
      );
      p.dispatchWorkgroups(64, 64);
    });
    p.end();
    d.queue.writeBuffer(mub, 0, mu);
    d.queue.submit([e.finish()]);
  }
  if (shared)
    try {
      await shared(d, HM, M.specs);
      st.shared = true;
    } catch (e) {
      console.warn('dense produce: own form kept (' + e.message + ')');
      for (const k of M.specs) if (k.undo) Object.assign(k, k.undo);
    }
  const SF = new Float32Array(M.specs.length * 12);
  const fill = () =>
    M.specs.forEach((k, i) =>
      SF.set(
        [k.amp, k.map, k.hl || 0, k.param, k.light, k.cav, k.shadow, k.bump, k.contact, k.direct, k.bias, k.comp],
        i * 12,
      ),
    );
  fill();
  const bSV = sbuf(d, M.SV),
    bTR = sbuf(d, M.TR),
    bSF = sbuf(d, SF);
  const jb = d.createBuffer({ size: M.count * 16, usage: 136 }),
    ub = d.createBuffer({ size: 1024, usage: 72 });
  const J = new Uint32Array(M.count * 4),
    JF = new Float32Array(J.buffer),
    U = new ArrayBuffer(1024),
    UU = new Uint32Array(U),
    UF = new Float32Array(U);
  const hv = HM.createView({ dimension: '2d-array' }),
    lay = cp.getBindGroupLayout(0);
  const capV = Math.round((O.cap ?? (globalThis.__geoQ && globalThis.__geoQ.baking ? 0.8 : 0.4)) * 1e6),
    fixed = (M.SV.byteLength + M.TR.byteLength + M.count * 16 + mapped.length * 2.1e6) / 1e6;
  const live = (D.H.live && D.H.live[0] && D.H.live[0].pos) || [-1.45, 2.15, -3.95];
  let pool = null,
    draws = [],
    ver = 0,
    gone = false,
    tick = 0,
    held = st.q,
    heldAt = -9;
  const ensure = (need) => {
    if (pool && pool.cv >= need) return pool;
    if (pool) {
      const o = pool;
      setTimeout(() => {
        o.ov.destroy();
        o.oi.destroy();
      }, 1000);
    }
    const cv = Math.min(capV, Math.max(need, Math.ceil(need * 1.15), 65536)),
      ct = Math.ceil(cv * 1.43) + 64;
    const ov = d.createBuffer({ size: cv * GW * 4, usage: 128 }),
      oi = d.createBuffer({ size: ct * 12, usage: 144 });
    const bgs = [0, 1, 2, 3].map((i) =>
      d.createBindGroup({
        layout: lay,
        entries: [
          { buffer: ub, offset: i * 256, size: 48 },
          { buffer: bSV },
          { buffer: bTR },
          { buffer: jb },
          { buffer: bSF },
          { buffer: ov },
          { buffer: oi },
          hv,
          rep,
        ].map((resource, binding) => ({ binding, resource })),
      }),
    );
    const g0 = d.createBindGroup({
      layout: ctx.G.L0,
      entries: [
        { binding: 0, resource: { buffer: ctx.ub } },
        { binding: 1, resource: { buffer: ov } },
      ],
    });
    st.mb = fixed + (cv * 56 + ct * 12) / 1e6;
    return (pool = { cv, ov, oi, bgs, g0, key: '' });
  };
  const byCh = new Map();
  for (const [ci, L] of M.byCh) byCh.set(pack.H.chunks[ci].i0 + i0, { c: pack.H.chunks[ci], L });
  const CL = M.clusters,
    lvl = new Float32Array(CL.length);
  for (const c of CL) {
    const k = c.p.k,
      e = k.err / 1000,
      g = c.p.edge / (k.px || 12);
    c.e = [e, Math.min(e * 0.7, g / 2), Math.min(e * 0.4, g / 4)];
    if (!c.L) {
      c.L = 1;
      c.flat = 1;
    }
    c.ctr = c.lo.map((x, i) => (x + c.hi[i]) / 2);
    c.r = 0.5 * Math.hypot(c.hi[0] - c.lo[0], c.hi[1] - c.lo[1], c.hi[2] - c.lo[2]) + 0.01;
  }
  st.source = CL.reduce((a, c) => a + (c.p.k.still ? 0 : c.n * NTT[c.L]), 0);
  st.base = CL.reduce((a, c) => a + (c.p.k.still ? 0 : c.n), 0);
  st.mb = fixed;
  st.clusters = CL.length;
  if (ctx.lod && ctx.lod.report)
    ctx.lod.report('produce', () => ({
      source: st.source,
      drawn: st.drawn,
      base: st.base,
      mb: +st.mb.toFixed(1),
      ms: +st.ms.toFixed(3),
      loadMs: Math.round(st.loadMs),
      parts: st.parts,
    }));
  const level = (c, s, fine = 1, top = 3) => {
    if (c.p.k.still) return 0;
    if (c.flat) return ss(0.55, 1.1, c.e[0] * s);
    let l = 0;
    for (let i = 0; i < c.L; i++) {
      const m = ss(0.55, 1.1, c.e[i] * s * (i ? fine : 1));
      l += m;
      if (m < 1) break;
    }
    return Math.min(l, top);
  };
  const topOf = (c, w) => {
    const a = c.p.seed * 0.2;
    return 1 + ss(a, a + 0.5, w) + ss(a + 0.25, a + 0.8, w);
  };
  const ease = (c, l, on) => (l <= 0.001 ? 0 : c.flat ? l : Math.max(0.002, on < 1 ? Math.min(l, 1) * on : l));
  const lv = (c, l) => (c.flat || l <= 0.003 ? 0 : Math.ceil(l - 1e-3));
  const verts = (c, l) => (l <= 0.001 ? 0 : c.n * NVT[lv(c, l)]);
  const sel = [];
  M.SV = null;
  for (const p of M.pieces) p.tris = null;
  st.loadMs = performance.now() - t0;
  let built = null;
  const cut = (chunks) => {
    const keep = [];
    for (const ch of chunks) {
      let at = ch.i0;
      const end = ch.i0 + ch.ni;
      if (ch.ni)
        for (const [k0, B] of byCh) {
          if (Math.min(end, k0 + B.c.ni) <= Math.max(ch.i0, k0)) continue;
          for (const r of B.L) {
            if (!lvl[r.id]) continue;
            const s0 = i0 + r.t * 3;
            if (s0 < at || s0 + r.len * 3 > end) continue;
            if (s0 > at) keep.push({ ...ch, i0: at, ni: s0 - at });
            at = s0 + r.len * 3;
            st.replaced += r.len;
          }
        }
      if (end > at) keep.push(at === ch.i0 ? ch : { ...ch, i0: at, ni: end - at });
    }
    return keep;
  };
  return {
    M,
    kinds,
    dropsMesh: true,
    tune(id, v) {
      Object.assign(kinds[id], v);
      fill();
      d.queue.writeBuffer(bSF, 0, SF);
      ver++;
    },
    set(v) {
      Object.assign(O, v);
      ver++;
    },
    frame(e, f) {
      if (gone || (e && typeof e.lpNone === 'function')) return null;
      const t1 = performance.now(),
        c = f.c;
      let q = Math.max(0, Math.min(1, st.q));
      tick++;
      const G = globalThis.__geoQ;
      if (G && G.live && Math.abs(q - held) < 0.12 && q > 0.001 && held > 0.001 && tick - heldAt < 3) q = held;
      if (q !== held) {
        held = q;
        heldAt = tick;
      }
      const P = f.shot && f.shot.path && f.shot.path.length ? f.shot.path : null,
        cam = P ? P[P.length >> 1] : f.cam,
        eye = P ? cam.position : f.eye || f.cam.position;
      const fk = P ? (f.shot.H || f.H) / (2 * Math.tan(cam.fovY / 2)) : f.k;
      let pad = P ? 0.5 : 0;
      const on = ss(0, 0.25, q);
      const sig = `${ver},${q},${c.err},${c.pin}`;
      let moving = false;
      if (!P && !O.rebuild && c.pin < 0 && built && pool && built.sig === sig && on > 0 && !O.off) {
        const A = built,
          E1 = cam.position,
          T1 = cam.target;
        let gx = T1[0] - E1[0],
          gy = T1[1] - E1[1],
          gz = T1[2] - E1[2];
        const gl = Math.hypot(gx, gy, gz) || 1;
        const mv = Math.hypot(E1[0] - A.E[0], E1[1] - A.E[1], E1[2] - A.E[2]),
          turn = Math.acos(Math.min(1, (gx * A.f[0] + gy * A.f[1] + gz * A.f[2]) / gl)),
          zoomed = Math.abs(Math.log(fk / A.fk));
        const still = mv === 0 && turn < 1e-7 && zoomed === 0;
        const rest =
          !still &&
          A.last &&
          A.last[0] === E1[0] &&
          A.last[1] === E1[1] &&
          A.last[2] === E1[2] &&
          A.last[3] === T1[0] &&
          A.last[4] === fk
            ? ++A.idle
            : (A.idle = 0);
        A.last = [E1[0], E1[1], E1[2], T1[0], fk];
        if (still || (A.wide && mv < A.tol && turn < 0.03 && zoomed < 0.04 && rest < 3)) {
          st.replaced = 0;
          const keep = cut(f.chunks);
          st.ms = performance.now() - t1;
          return keep;
        }
        moving = !A.idle && mv < 0.5;
      }
      built = null;
      draws = [];
      lvl.fill(0);
      sel.length = 0;
      st.parts = {};
      st.drawn = 0;
      st.dense = 0;
      st.replaced = 0;
      if (q <= 0.001 || O.off) return null;
      const broad = Math.round(ss(0, 0.25, q) * 400) / 400;
      const reach = (O.reach ?? 1) / Math.max(0.25, c.err),
        fine = (0.6 + 0.6 * ss(0.25, 1, q)) * (P ? 1.3 : 1),
        wq = Math.max(0, Math.min(1, (q - 0.25) / 0.75));
      const E = cam.position;
      let fx = cam.target[0] - E[0],
        fy = cam.target[1] - E[1],
        fz = cam.target[2] - E[2];
      const fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl;
      fy /= fl;
      fz /= fl;
      const tv = Math.tan(cam.fovY / 2),
        th = tv * (P ? (f.shot.W || f.W) / (f.shot.H || f.H) : f.W / f.H);
      let rx = -fz,
        rz = fx;
      const rl = Math.hypot(rx, rz) || 1;
      rx /= rl;
      rz /= rl;
      const ux = -rz * fy,
        uy = rz * fx - rx * fz,
        uz = rx * fy;
      const vis = [];
      for (const ch of f.chunks) {
        if (!ch.ni) continue;
        for (const [k0, B] of byCh) {
          const a = Math.max(ch.i0, k0),
            b = Math.min(ch.i0 + ch.ni, k0 + B.c.ni);
          if (b > a) vis.push([ch, B, a, b]);
        }
      }
      const seen = new Set();
      for (const [, B, a, b] of vis)
        for (const r of B.L) {
          const s0 = i0 + r.t * 3;
          if (s0 < a || s0 + r.len * 3 > b || seen.has(r.id)) continue;
          seen.add(r.id);
          const C = CL[r.id],
            cx = C.ctr[0] - E[0],
            cy = C.ctr[1] - E[1],
            cz = C.ctr[2] - E[2],
            z = cx * fx + cy * fy + cz * fz;
          const rr = C.r + pad + (moving ? 0.06 * Math.max(0, z) + 0.03 : 0);
          if (z < -rr) continue;
          if (
            (Math.abs(cx * rx + cz * rz) - z * th) / Math.hypot(1, th) > rr ||
            (Math.abs(cx * ux + cy * uy + cz * uz) - z * tv) / Math.hypot(1, tv) > rr
          )
            continue;
          const dist = Math.max(
            0.02,
            Math.hypot(
              Math.max(C.lo[0] - eye[0], 0, eye[0] - C.hi[0]),
              Math.max(C.lo[1] - eye[1], 0, eye[1] - C.hi[1]),
              Math.max(C.lo[2] - eye[2], 0, eye[2] - C.hi[2]),
            ),
          );
          const s = (fk / dist) * reach,
            zc = z,
            l = c.pin >= 0 ? (C.p.k.still ? 0 : Math.max(0, C.L - c.pin)) : level(C, s, fine, topOf(C, wq));
          if (l > 0.001) {
            C.z = zc;
            C.far = c.pin >= 0 ? 127 : Math.round(Math.min(1, l) * 127);
            sel.push({ C, s, l: c.pin >= 0 ? l : ease(C, l, on) });
          }
        }
      if (!sel.length) {
        st.ms = performance.now() - t1;
        return null;
      }
      const load = () => {
        let n = 0;
        for (const x of sel) n += verts(x.C, x.l);
        return n;
      };
      st.fit = 1;
      if (load() > capV) {
        let a = 0.02,
          b = 1;
        const at = (m) => {
          for (const x of sel) {
            const l = level(x.C, x.s * Math.sqrt(m), fine * m, topOf(x.C, wq));
            x.l = ease(x.C, l, on);
            x.C.far = Math.round(Math.min(1, l) * 127);
          }
          return load();
        };
        for (let i = 0; i < 10; i++) {
          const m = Math.sqrt(a * b);
          if (at(m) > capV) b = m;
          else a = m;
        }
        at(a);
        st.fit = a;
        if (load() > capV) return null;
      }
      for (const x of sel) {
        if (x.l <= 0.001) continue;
        lvl[x.C.id] = x.l;
        const L = lv(x.C, x.l),
          n = x.C.p.k.name,
          p = (st.parts[n] ||= { level: 9, levels: 4, source: 0, drawn: 0, base: 0 });
        p.level = Math.min(p.level, x.C.L - L);
        p.source += x.C.n * NTT[x.C.L];
        p.drawn += x.C.n * NTT[L];
        p.base += x.C.n;
      }
      const need = load();
      if (!need) return null;
      const Pl = ensure(need);
      const cnt = [0, 0, 0, 0],
        act = [];
      for (const ch of f.chunks) {
        let at = ch.i0;
        const end = ch.i0 + ch.ni;
        for (const [c2, B] of vis) {
          if (c2 !== ch) continue;
          for (const r of B.L) {
            const l = lvl[r.id];
            if (!l) continue;
            const s0 = i0 + r.t * 3;
            if (s0 < at || s0 + r.len * 3 > end) continue;
            at = s0 + r.len * 3;
            const L = lv(CL[r.id], l);
            cnt[L] += r.len;
            act.push(r, l, L);
          }
        }
      }
      const keep = cut(f.chunks);
      const cj = [0, 0, 0, 0];
      let jn = 0,
        inn = 0;
      for (let L = 0; L < 4; L++) {
        cj[L] = jn;
        UU.set([jn, cnt[L], L, 0], L * 64);
        UF.set(
          [O.gain ?? 1, O.shade ?? 1, O.comp ?? 1, c.pin >= 0 ? 1 : broad, live[0], live[1], live[2], 0],
          L * 64 + 4,
        );
        jn += cnt[L];
        inn += cnt[L] * NTT[L] * 3;
      }
      draws = [{ n: inn }];
      st.dense = st.drawn = inn / 3;
      const key = `${ver},${q},${broad},${moving},${E},${cam.target},${fk},${c.err},${c.pin},${jn},${inn},${f.chunks.length}`;
      if (key !== Pl.key) {
        Pl.key = key;
        const ord = [];
        for (let a = 0; a < act.length; a += 3) ord.push(a);
        ord.sort((x, y) => CL[act[x].id].z - CL[act[y].id].z || x - y);
        let vn = 0,
          io = 0;
        const TR = M.TR,
          TC = M.TC,
          cull = !f.shot && !O.nocull;
        for (const a of ord) {
          const r = act[a],
            l = act[a + 1],
            L = act[a + 2];
          for (let i = 0; i < r.len; i++) {
            const t = r.k + i,
              o = cj[L]++ * 4;
            let w = (t | (CL[r.id].far << 24)) >>> 0;
            if (cull && TR[t * 4 + 3] & 65536) {
              const b = t * 6,
                x = E[0] - TC[b],
                y = E[1] - TC[b + 1],
                z = E[2] - TC[b + 2];
              if (
                x * TC[b + 3] + y * TC[b + 4] + z * TC[b + 5] <
                (moving ? -0.45 : -0.35) * Math.sqrt(x * x + y * y + z * z)
              )
                w = (t | 0x80000000) >>> 0;
            }
            J[o] = w;
            J[o + 1] = vn;
            J[o + 2] = io;
            JF[o + 3] = l;
            vn += NVT[L];
            io += NTT[L] * 3;
          }
        }
        d.queue.writeBuffer(jb, 0, J.buffer, 0, jn * 16);
        d.queue.writeBuffer(ub, 0, U);
        const inl = !!e && typeof e.beginComputePass === 'function' && (Pl.n = (Pl.n || 0) + 1) > 3,
          ce = inl ? e : d.createCommandEncoder(),
          p = ce.beginComputePass();
        p.setPipeline(cp);
        for (let L = 0; L < 4; L++)
          if (cnt[L]) {
            const w = Math.ceil((cnt[L] * NVT[L]) / 64),
              wx = Math.min(w, 32768);
            p.setBindGroup(0, Pl.bgs[L]);
            p.dispatchWorkgroups(wx, Math.ceil(w / wx));
          }
        p.end();
        if (!inl) d.queue.submit([ce.finish()]);
      }
      if (!P) {
        let near = 9;
        for (const x of sel) near = Math.min(near, Math.max(0.1, x.C.z));
        built = {
          sig,
          wide: moving,
          E: [E[0], E[1], E[2]],
          f: [fx, fy, fz],
          fk,
          tol: Math.min(0.05, 0.04 * near),
          idle: 0,
          last: null,
        };
      }
      st.ms = performance.now() - t1;
      return keep;
    },
    draw(p, mode, f, pz) {
      if (!pool || !draws.length) return;
      p.setBindGroup(0, pool.g0);
      p.setIndexBuffer(pool.oi, 'uint32');
      if (mode === 'depth') p.setPipeline(pz || ctx.G.pZ);
      else {
        p.setBindGroup(1, ctx.g1());
        p.setPipeline(ctx.pipes.pS);
      }
      p.drawIndexed(draws[0].n, 1, 0);
      p.setBindGroup(0, ctx.g0);
      if (ctx.ib) p.setIndexBuffer(ctx.ib, 'uint32');
    },
    dispose() {
      const all = [bSV, bTR, bSF, jb, ub, mub, HM];
      if (pool) all.push(pool.ov, pool.oi);
      pool = null;
      draws = [];
      gone = true;
      d.queue.onSubmittedWorkDone().then(
        () => {
          for (const b of all) b.destroy();
        },
        () => {},
      );
    },
  };
}

async function sharedForm(ctx, kinds) {
  if (!globalThis.__fineProduce) return null;
  try {
    return await (await import('./shared.js')).shared(ctx, kinds);
  } catch (e) {
    return null;
  }
}
