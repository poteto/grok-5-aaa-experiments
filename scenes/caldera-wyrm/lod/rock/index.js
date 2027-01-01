import { loadAsset } from '../../engine/util.js';
import { LOD_WGSL } from '../shared.js';
import { makeView } from '../kit/lod.js';
import { picker } from './pick.js';
import { prepRock } from './prep.js';
import { tuneLook, lookRig } from './look.js';
import * as GR from './ground/index.js';
import OPT from './opt.js';
import { worldJob } from '../../fast/world/pool.js';

let pending = null,
  R = null;
function loadBody() {
  const url = new URL('./' + (OPT.file || 'crag.bin'), import.meta.url).href,
    here = () => loadAsset(url).then((b) => prepRock(b, OPT));
  if (typeof Worker === 'undefined' || OPT.aside === 0) return here();
  return worldJob('prepRockUrl', [url, OPT], { prio: 1, local: here });
}
export function loadRock() {
  if (!pending) {
    const t = performance.now();
    const body = OPT.off.includes('body') ? Promise.resolve(null) : loadBody();
    pending = Promise.all([body, GR.loadGround?.()]).then(([d, g]) => ({ d, g, t }));
    pending.catch(() => {});
  }
  return pending;
}

const planesOf = (c, O, k = 1.03) => {
  const e = [c.eye[0] - O[0], c.eye[1] - O[1], c.eye[2] - O[2]],
    tx = c.tx * k,
    ty = c.ty * k,
    out = [];
  const r = c.r.map((v) => v / c.tx),
    u = c.u.map((v) => v / c.ty);
  for (const [ax, t] of [
    [r, tx],
    [u, ty],
  ])
    for (const s of [1, -1]) {
      const n = [0, 1, 2].map((i) => c.f[i] * t + s * ax[i]),
        l = Math.hypot(...n);
      const m = n.map((v) => v / l);
      out.push([...m, -(m[0] * e[0] + m[1] * e[1] + m[2] * e[2])]);
    }
  return { eye: e, planes: out };
};

export async function rockPrepare(ctx) {
  const { E, look } = ctx,
    w0 = performance.now();
  const L = await loadRock();
  pending = null;
  const st = { L, E, on: !!L.d, t0: performance.now(), waitMs: performance.now() - w0 };
  R = st;
  const own = OPT.base ?? L.d?.H.px ?? 0.25,
    sp = OPT.shotPx || L.d?.H.shotPx;
  E.lod.register('rock', {
    px: own,
    shading: 'vertex',
    shadowPx: OPT.shadowPx ?? 3,
    shotPx: sp,
    setPx: OPT.px,
    debug: OPT.debug,
    stats: () => stats(st),
  });
  E.lodRockGroundTau = (f) => {
    const s = sp ? sp[E.lod.shot(f)] || own : own,
      tau = E.lod.px('rock', f);
    return Math.max(
      OPT.groundMin ?? 0.25,
      (tau / s) * (OPT.groundK ?? 1) * ((OPT.groundShot || [])[E.lod.shot(f)] || 1),
    );
  };
  st.debug = E.lod.debug('rock');
  st.aside = st.on && OPT.caster !== 0 ? ctx.nb : 0;
  if (st.on && L.d.baked && !OPT.off.includes('shade')) {
    st.rig = lookRig(E, L.d, {
      ...L.d.H.look,
      ...OPT.look,
      ...(OPT.off.includes('shadow') ? { fine: 0, sw: 16, sh: 16 } : {}),
    });
    look.code = tuneLook(look.code, st.rig.L);
  }
  if (GR.groundLook) look.code = GR.groundLook(look.code, L.g) || look.code;
  if (GR.groundKit) {
    const r = await GR.groundKit({ ...ctx, data: L.g });
    if (r) {
      st.kit = r;
      if (r.meshes) ctx.meshes.splice(0, ctx.meshes.length, ...r.meshes);
      if (r.SC) Object.assign(ctx.SC, r.SC);
    }
  }
  st.SC = ctx.SC;
  st.prepMs = performance.now() - st.t0;
  return st;
}

function stats(st) {
  const g = (GR.groundStats && GR.groundStats()) || {},
    a = st.s || {};
  const levels = (a.levels || []).slice();
  (g.levels || []).forEach((v, i) => {
    levels[i] = (levels[i] || 0) + v;
  });
  return {
    active: st.on || !!g.sourceTris,
    sourceTris: (a.sourceTris || 0) + (g.sourceTris || 0),
    tris: (a.tris || 0) + (g.tris || 0),
    shadowTris: (a.shadowTris || 0) + (g.shadowTris || 0),
    levels: Array.from(levels, (v) => v || 0),
    clusters: (a.clusters || 0) + (g.clusters || 0),
    memMB: +((a.memMB || 0) + (g.memMB || 0)).toFixed(1),
    loadMs: Math.round((a.loadMs || 0) + (g.loadMs || 0)),
    overflow: (a.overflow || 0) + (g.overflow || 0),
    body: st.on
      ? {
          sourceTris: a.sourceTris,
          tris: a.tris,
          levels: (a.levels || []).slice(),
          clusters: a.clusters,
          selectMs: a.selectMs,
          bakedShadowTris: a.bakedShadowTris,
          loadMs: a.loadMs,
          prepMs: a.prepMs,
          memMB: a.memMB,
        }
      : null,
    ...(g.sourceTris ? { ground: g } : {}),
  };
}

export async function rockAttach(st, { batch, nb, O, sink, draws, tab }) {
  const E = st.E,
    { g, device } = E;
  st.batch = batch;
  if (GR.groundAttach) await GR.groundAttach({ E, batch, nb, O, draws, data: st.L.g, kit: st.kit });
  const frame1 = batch.frame.bind(batch);
  if (!st.on) {
    batch.frame = (f) => {
      frame1(f);
      E.lod.px('rock', f);
      GR.groundUpdate?.(f);
    };
    return null;
  }
  const t0 = performance.now(),
    D = st.L.d,
    { h } = D,
    nv = D.verts;
  let { geo, shIdx, fIdx, cIdx } = D;
  const nCast = cIdx.length;
  h.u32 = new Uint32Array(h.data.buffer);
  {
    const gf = new Float32Array(geo.buffer),
      G = E.W?._?.gD,
      hs = G ? G.size / 2 : 1e9,
      cx = G ? G.cx - O[0] : 0,
      cz = G ? G.cz - O[2] : 0;
    for (let o = 0; o < nv * 4; o += 4)
      if (Math.abs(gf[o] - cx) <= hs + 0.01 && Math.abs(gf[o + 2] - cz) <= hs + 0.01) sink(gf, o);
  }
  E.fine?.crag?.(geo, cIdx, O, st.SC, nb);
  const cap = Math.max(Math.min(Math.ceil(h.sourceTriangles * 1.1), OPT.cap || 4e6) * 3 + 3, shIdx.length, fIdx.length);
  const B = {
    geo: g.sbo(geo.byteLength, geo),
    idx: g.buf(cap * 4, GPUBufferUsage.INDEX | GPUBufferUsage.STORAGE),
    vis: g.sbo(16, Uint32Array.of(0, 0xffff0000, 0, 0)),
    cl: g.sbo(D.C.byteLength, D.C),
    tab: g.sbo(D.tab.byteLength, D.tab),
    job: g.sbo(h.count * 8 + 64),
  };
  const gp = await g.compute(
    'lod-rock/gather',
    `@in ro lr_cl: array<vec4u>; @in ro lr_tab: array<u32>; @in ro lr_job: array<vec2u>; @in rw lr_out: array<u32>;
fn lr_get(w: u32, b: u32, k: u32) -> u32 {
  let i = w + (b >> 5u); let s = b & 31u; var v = lr_tab[i] >> s; if (s + k > 32u) { v |= lr_tab[i + 1u] << (32u - s); }
  return v & ((1u << k) - 1u);
}
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) nw: vec3u, @builtin(local_invocation_index) li: u32) {
  let j = wg.x + wg.y * nw.x; if (j >= arrayLength(&lr_job)) { return; }
  let J = lr_job[j]; if (J.y == 0xffffffffu) { return; } let c = lr_cl[J.x];
  let a = c.w & 31u; let b = (c.w >> 5u) & 31u; let o = (c.w >> 10u) * a;
  for (var i = li; i < c.z; i += 64u) { lr_out[J.y + i] = c.y + lr_get(c.x, lr_get(c.x, o + i * b, b) * a, a); } }`,
  );
  const gbg = gp.bind({ lr_cl: B.cl, lr_tab: B.tab, lr_job: B.job, lr_out: B.idx });
  if (st.rig) {
    device.queue.writeBuffer(B.idx, 0, fIdx);
    const sp = await g.render(
      'lod-rock/shadow',
      `struct lr_U { m: mat4x4f, k: array<vec4f, 5>, s: vec4f, t: vec4f }; @in uniform lr_u: lr_U; @in ro geo: array<vec4u>; @in ro ins: array<vec4f>; @in ro tab: array<u32>;
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f { let q = vec4f(bitcast<vec3f>(geo[vi].xyz), 1); let o = tab[ii] * 5u; return lr_u.m * vec4f(dot(ins[o], q), dot(ins[o + 1u], q), dot(ins[o + 2u], q), 1); }`,
      { targets: null },
    );
    const SC = st.SC,
      cast = OPT.cast ?? 0.2,
      tb = [0],
      dr = [];
    if (SC) {
      const by = new Map();
      for (let i = nb; i < SC.n; i++) {
        const o = i * 16,
          M = SC.M;
        const r = Math.max(
          Math.hypot(M[o], M[o + 1], M[o + 2]),
          Math.hypot(M[o + 4], M[o + 5], M[o + 6]),
          Math.hypot(M[o + 8], M[o + 9], M[o + 10]),
        );
        if (r < cast || Math.abs(M[o + 12] - O[0] + 14) > 45 || Math.abs(M[o + 14] - O[2] + 6) > 45) continue;
        let l = by.get(SC.I[i]);
        if (!l) by.set(SC.I[i], (l = []));
        l.push(i);
      }
      const used = [...new Set(SC.I)].sort((a, b) => a - b);
      used.forEach((m, pi) => {
        const l = by.get(m),
          p = batch.parts[pi];
        if (!l || !p) return;
        const lv = p.L[Math.min(1, p.L.length - 1)];
        dr.push([lv.indices.length, l.length, lv.first, tb.length]);
        for (const i of l) tb.push(i);
      });
    }
    const T = g.sbo(tb.length * 4, Uint32Array.from(tb));
    g.run((e) => {
      const rp = e.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: {
          view: st.rig.sh.view,
          depthLoadOp: 'clear',
          depthClearValue: 0,
          depthStoreOp: 'store',
        },
      });
      rp.setPipeline(sp.pipe);
      rp.setBindGroup(0, sp.bind({ geo: batch.B.geo, ins: batch.B.ins, tab: T }));
      rp.setIndexBuffer(batch.B.idx, 'uint32');
      for (const d of dr) rp.drawIndexed(d[0], d[1], d[2], 0, d[3]);
      rp.setBindGroup(0, sp.bind({ geo: B.geo, ins: batch.B.ins, tab: T }));
      rp.setIndexBuffer(B.idx, 'uint32');
      rp.drawIndexed(fIdx.length, 1, 0, 0, 0);
      rp.end();
    });
    T.destroy();
  }
  const jobs = new Uint32Array(h.count * 2),
    nL = D.nL;
  st.s = {
    sourceTris: h.sourceTriangles,
    tris: 0,
    shadowTris: 0,
    bakedShadowTris: (shIdx.length + fIdx.length + cIdx.length) / 3,
    levels: new Array(nL).fill(0),
    clusters: 0,
    overflow: 0,
    selectMs: 0,
    prepMs: Math.round(D.ms),
    memMB: +(
      (Object.values(B).reduce((a, b) => a + b.size, 0) + cIdx.byteLength + (st.rig?.bytes || 0)) /
      1048576
    ).toFixed(1),
  };
  const muted = [];
  for (let i = 0; i < nb; i++) {
    const p = batch.parts[i];
    p.L.forEach((l, k) => muted.push([p.slot + k, l.indices.length]));
  }
  const mute = (on) => {
    for (const [s, n] of muted) device.queue.writeBuffer(batch.B.tmpl, s * 20, Uint32Array.of(on ? 0 : n));
  };
  mute(true);
  const firsts = new Set();
  for (let i = 0; i < nb; i++) for (const l of batch.parts[i].L) firsts.add(l.first);
  for (let i = draws.length - 1; i >= 0; i--) if (firsts.has(draws[i][2])) draws.splice(i, 1);
  const ci = (E.casters || []).findIndex((c) => /(^|\/)basalt$/.test(c.name));
  if (ci >= 0 && OPT.caster !== 0) {
    const c0 = E.casters[ci],
      d0 = c0.draw;
    const proxy = (rp) => ({
      setIndexBuffer: (...x) => rp.setIndexBuffer(...x),
      drawIndexed: (n, k, f, b, i) => {
        if (!firsts.has(f)) rp.drawIndexed(n, k, f, b, i);
      },
    });
    E.casters[ci] = {
      ...c0,
      draw(rp, f, view) {
        return d0.call(this, proxy(rp), f, view);
      },
    };
    B.cidx = g.buf(cIdx.byteLength, GPUBufferUsage.INDEX, cIdx);
    const back = OPT.casterBack ?? 0.25,
      sn = E.lightConfig.sun.map((v) => v),
      off = [0, 1, 2].map((k) => (O[k] - sn[k] * back - (k === 1 ? 0.1 : 0)).toFixed(3)).join(', ');
    E.caster({
      name: 'lod-rock',
      wgsl: `@in ro lr_cg: array<vec4u>;
@vertex fn vsCaster(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { return casterClip(bitcast<vec3f>(lr_cg[vi].xyz) + vec3f(${off})); }`,
      bind: { lr_cg: B.geo },
      draw(rp) {
        rp.setIndexBuffer(B.cidx, 'uint32');
        rp.drawIndexed(nCast);
      },
    });
  }
  let dbg = null;
  if (st.debug) {
    const pipe = await E.surface(
      'lod-rock/debug',
      E.wgsl() +
        LOD_WGSL +
        `@in ro lr_geo: array<vec4u>; @in uniform lr_u: vec4f;
struct LRO { @builtin(position) c: vec4f, @location(0) n: vec3f, @location(1) @interpolate(flat) l: f32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> LRO {
  let x = lr_geo[vi]; let e = unpack2x16snorm(x.w); var n = vec3f(e.x, 1.0 - abs(e.x) - abs(e.y), e.y);
  let t = max(-n.y, 0.0);
  n.x += select(t, -t, n.x >= 0.0); n.z += select(t, -t, n.z >= 0.0); var o: LRO;
  o.c = toClip(bitcast<vec3f>(x.xyz) + lr_u.xyz); o.n = normalize(n); o.l = f32(ii); return o; }
@fragment fn fs(i: LRO) -> SurfaceOut { let n = normalize(i.n); let c = lodColor(i.l) * (0.35 + 0.65 * max(dot(n, SUN), 0.0) + 0.15 * n.y); return surfaceOut(c, 1.0, vec4f(0), 5.0, n, c, 1.0); }`,
      { cull: 'back' },
    );
    const u = g.ubo(16);
    device.queue.writeBuffer(u, 0, Float32Array.of(O[0], O[1], O[2], 0));
    dbg = { pipe, bg: pipe.bind({ lr_geo: B.geo, lr_u: u }), ranges: [] };
  }
  let prev = null,
    count = 0,
    nj = 0,
    dirty = false,
    bg = null,
    live = true;
  const bx = D.box,
    bc = [0, 1, 2].map((k) => (bx[k] + bx[k + 3]) / 2),
    br = Math.hypot(bx[3] - bx[0], bx[4] - bx[1], bx[5] - bx[2]) / 2;
  const pick = picker(h),
    none = { clusters: new Uint32Array(0), triangles: 0 };
  const update = (f) => {
    const tau = E.lod.px('rock', f);
    if (!live) return;
    const a = performance.now(),
      { eye, planes } = planesOf(f.cam, O);
    const away = planes.some((q) => q[0] * bc[0] + q[1] * bc[1] + q[2] * bc[2] + q[3] < -br - 1);
    const sel = away ? none : pick(makeView({ eye, pixelsPerUnit: E.lod.k(f), threshold: tau, planes, pad: 0.3 })),
      C = sel.clusters;
    let same = prev && prev.length === C.length;
    if (same)
      for (let i = 0; i < C.length; i++)
        if (prev[i] !== C[i]) {
          same = false;
          break;
        }
    if (!same) {
      prev = C.slice();
      let n = 0;
      nj = 0;
      const lv = st.s.levels;
      lv.fill(0);
      st.s.overflow = 0;
      if (dbg) dbg.ranges = [];
      const put = (c) => {
        const k = h.u32[c * 16 + 15];
        if (n + k > cap) {
          st.s.overflow++;
          return;
        }
        jobs[nj * 2] = c;
        jobs[nj * 2 + 1] = n;
        nj++;
        const l = h.level[c];
        lv[l] += k / 3;
        if (dbg) {
          const r = dbg.ranges[dbg.ranges.length - 1];
          if (r && r[0] === l) r[2] += k;
          else dbg.ranges.push([l, n, k]);
        }
        n += k;
      };
      if (dbg) {
        for (let l = 0; l < nL; l++) for (let i = 0; i < C.length; i++) if (h.level[C[i]] === l) put(C[i]);
      } else for (let i = 0; i < C.length; i++) put(C[i]);
      count = n;
      dirty = nj > 0;
      st.s.tris = n / 3;
      st.s.clusters = C.length;
    }
    st.s.selectMs = +(performance.now() - a).toFixed(3);
  };
  E.pass({
    stage: 'pre',
    name: 'lod-rock/gather',
    order: 51,
    prof: { skip: false },
    run(enc) {
      if (!nj || (!dirty && !st.always)) return;
      dirty = false;
      const x = Math.min(nj, 65535),
        y = Math.ceil(nj / x),
        m = x * y;
      for (let i = nj; i < m; i++) jobs[i * 2 + 1] = 0xffffffff;
      device.queue.writeBuffer(B.job, 0, jobs, 0, m * 2);
      const p = enc.beginComputePass();
      p.setPipeline(gp.pipe);
      p.setBindGroup(0, gbg);
      p.dispatchWorkgroups(x, y);
      p.end();
    },
  });
  batch.frame = (f) => {
    frame1(f);
    update(f);
    GR.groundUpdate?.(f);
  };
  const draw = (rp) => {
    if (!live || !count || !batch.enabled || !batch.pipe) return;
    if (dbg) {
      rp.setPipeline(dbg.pipe.pipe);
      rp.setBindGroup(0, dbg.bg);
      rp.setIndexBuffer(B.idx, 'uint32');
      for (const [l, s, k] of dbg.ranges) rp.drawIndexed(k, 1, s, 0, l);
      return;
    }
    bg ||= batch.pipe.bind({ ...batch.map, p_geo: B.geo, p_vis: B.vis });
    rp.setPipeline(batch.pipe.pipe);
    rp.setBindGroup(0, bg);
    rp.setIndexBuffer(B.idx, 'uint32');
    rp.drawIndexed(count, 1, 0, 0, 0);
  };
  const pass = E.passes.find((p) => p.kind === 'draw' && /(^|\/)basalt$/.test(p.name));
  if (pass) {
    const d0 = pass.draw;
    pass.draw = function (rp, f) {
      draw(rp);
      return d0.call(this, rp, f);
    };
  } else E.draw({ stage: 'opaque', name: 'lod-rock/body', order: -2, draw });
  E.lodRock = {
    st,
    h,
    B,
    nb,
    set(on) {
      live = !!on;
      mute(live);
      batch.showAside?.(!live);
      prev = null;
      E.shadeCache?.reset?.();
    },
    look: (v) => st.rig?.set(v),
    rig: st.rig,
  };
  st.dispose = () => {
    for (const b of Object.values(B)) b.destroy();
    st.rig?.dispose();
  };
  st.s.loadMs = Math.round(performance.now() - t0 + st.waitMs + st.prepMs);
  st.s.verts = nv;
  D.geo = D.tab = D.C = D.fIdx = D.shIdx = D.cIdx = null;
  device.queue.writeBuffer(B.idx, 0, shIdx);
  const nSh = shIdx.length;
  geo = shIdx = fIdx = cIdx = null;
  tab.push(0);
  return { geo: B.geo, idx: B.idx, first: 0, count: nSh, inst: tab.length - 1 };
}
export function rockLoaded() {
  if (R) R.kit = R.SC = null;
  GR.groundLoaded?.();
}
export function rockDispose() {
  R?.dispose?.();
  GR.groundDispose?.();
  R = null;
}
