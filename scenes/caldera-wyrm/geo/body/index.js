import { prepBody } from './prep.js';
import { bakeRelief, makeMaps, quiet, GAIN, ALONE } from './bake.js';
import { adopt } from './shared.js';
import * as SH from './shaders.js';
import { spanAt, groundGrid, GROUND_CELL } from './clear.js';

export const CFG = {
  px: 1.0,
  err: 0.04,
  kerr: 0.012,
  edgePx: 6,
  sil: 1.8,
  relief: 1,
  shade: 0.95,
  near: 0.7,
  cav: 0.2,
  fill: 0.75,
  hold: 0.99,
  lift: 0.32,
  cover: 0.75,
  boost: 0.9,
  farGain: 0.7,
  farGeo: 0.3,
  bend: 2.5,
  fold: 1,
  plate: 1.0,
  fine: 0.6,
  ker: 1,
  calm: 0.2,
  tone: 0.42,
  far: 0.09,
  maxTris: 280000,
  filmTris: 180000,
  cull: 0.35,
  close: 0.014,
  margin: 0.05,
  ground: 1,
};
export const COST = [
  [0, 0],
  [0.15, 0.15],
  [1, 0.2],
];
const CAP0 = 400000,
  MAXV0 = 460000;
const STEPS = ['CLEAR', 'LEVELS', 'HIST', 'FIT', 'COUNT', 'SCAN', 'FILLJ', 'PLACE'];
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

export function create(E) {
  const Q = { geo: 1 };
  let sys = null;
  const claimed = new Set();
  const api = {
    name: 'body',
    kind: 'geometry',
    weight: 3,
    min: 0,
    max: 1,
    cost: COST,
    closeCost: [
      [0, 0],
      [0.1, 1.2],
      [0.3, 1.4],
      [0.5, 1.8],
      [1, 2.7],
    ],
    cfg: CFG,
    live: { mode: 0, force: -9, whole: null },
    apply(v) {
      Q.geo = v;
    },
    tris: () => (sys ? sys.st.tris : 0),
    added: () => (sys ? sys.st.added : 0),
    stats: () => (sys ? { ...sys.st, levels: sys.st.levels.slice(), q: Q.geo } : { active: false, tris: 0 }),
    read: () => sys?.read(),
    active: () => !!sys?.on(),
    claim(kinds) {
      for (const k of kinds) claimed.add(k);
    },
    release() {
      claimed.clear();
    },
    dispose() {
      sys?.dispose();
      sys = null;
    },
    attach(body, M, LOD, DL, origin, pre, mem, after) {
      try {
        sys = attach(E, api, Q, claimed, body, M, LOD, DL, pre, origin, mem, after);
      } catch (e) {
        console.warn('geo body: off:', e.message);
        sys = null;
      }
    },
  };
  return api;
}

function attach(E, api, Q, claimed, body, M, LOD, DL, pre, origin, mem, after) {
  if (!DL || !DL.hook || !E.device) return null;
  const H = DL.hook;
  const P = pre?.geoBody || (H.rest && prepBody(body, M, H.rest, H.taken, H.soft));
  H.rest = H.taken = H.soft = null;
  if (!P) return null;
  const g = E.g,
    dev = E.device,
    t0 = performance.now();
  const big = E.ctx?.options?.geoDev === 'whole',
    CAP = big ? 1600000 : CAP0,
    MAXV = big ? 1800000 : MAXV0;
  const st = {
    active: false,
    path: 'off',
    tris: 0,
    added: 0,
    source: P.nT * 64,
    carrier: P.nT,
    levels: [0, 0, 0, 0],
    bias: 0,
    memMB: 0,
    prepMs: Math.round(P.ms),
    loadMs: 0,
  };
  const shared = E.fine
    ? Promise.all([import('../../fine/pages.js'), import('../../fine/hide-gen.js')])
        .then(([a, b]) => adopt(a.COMMON_GEN + b.HIDE_GEN))
        .catch(() => null)
    : Promise.resolve(null);
  const into = makeMaps(g);
  const baking = ((B, m, s, p) =>
    shared.then((sh) => {
      st.shared = !!sh;
      return bakeRelief(E, B, m, s, p, sh ? GAIN : { ...GAIN, ...ALONE }, sh, into, after);
    }))(body.bake, P.masks, P.scales, P.prof);
  baking.catch(() => {});
  const { nW, nT, kinds } = P,
    nG = Math.ceil(nT / 64);
  const bufs = [];
  let bytes = 0;
  const sb = (n, d, x) => {
    const b = g.sbo(n, d, x);
    bufs.push(b);
    bytes += n;
    return b;
  };
  const B = {
    gb_w: sb(P.W.byteLength, P.W),
    gb_t: sb(P.TR.byteLength, P.TR),
    gb_l: sb(nW * 4),
    gb_p: sb(nT * 8),
    gb_r: sb(nT * 4),
    gb_j: sb(nT * 4),
    gb_s: sb((128 + nG * 4) * 4),
    gb_o: sb(MAXV * 48),
    gb_i: sb(CAP * 12, null, GPUBufferUsage.INDEX),
    gb_u: g.ubo(240),
  };
  B.gb_h = B.gb_s;
  bufs.push(B.gb_u);
  const ind = g.buf(64, GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_SRC);
  bufs.push(ind);
  const GR = groundGrid(E.W),
    CU = new Float32Array(12 + GR.a.length);
  CU.set([GR.x0, GR.z0, 1 / GROUND_CELL, GR.on], 4);
  CU.set(GR.a, 12);
  B.gb_c = g.ubo(CU.byteLength);
  bufs.push(B.gb_c);
  dev.queue.writeBuffer(B.gb_c, 0, CU);
  const rest = new Uint32Array(P.other.length + P.taken.length);
  rest.set(P.other);
  rest.set(P.taken, P.other.length);
  const nOther = P.other.length,
    nTaken = P.taken.length;
  const rib = g.buf(Math.max(16, rest.byteLength), GPUBufferUsage.INDEX, rest);
  bufs.push(rib);
  for (const k of ['masks', 'scales', 'W', 'TR', 'other', 'taken']) P[k] = null;
  const U = new Float32Array(60),
    UU = new Uint32Array(U.buffer);
  let mode = 0,
    ready = false,
    maps = null,
    pipes = null,
    binds = null,
    ds,
    db,
    ls,
    lb,
    pass = null,
    R_,
    code_,
    cull_;
  function select(f) {
    mode = 0;
    const qv = Math.min(1, Q.geo),
      cam = f?.cam;
    const off = () => {
      st.tris = st.added = 0;
      st.path = 'off';
      if (U[1] !== 0) {
        U[1] = 0;
        dev.queue.writeBuffer(B.gb_u, 0, U);
      }
    };
    if (!ready || !cam || qv <= 0.001 || DL.live.mode || DL.live.off) return off();
    const k = E.lod.k(f),
      e = cam.eye,
      res = (f.T?.outH || E.T?.outH || 1080) / 1080;
    const b = E.creature?.bounds;
    let mpp = 0.02;
    const whole = api.live.whole;
    if (b) {
      const d = Math.hypot(b.center[0] - e[0], b.center[1] - e[1], b.center[2] - e[2]);
      mpp = (d / k) * res;
      if (mpp > CFG.far * 1.5 && !whole) return off();
    }
    const K = CFG;
    const pres = ss(0, 0.2, qv),
      dens = ss(0.2, 1, qv);
    const near = 1 - ss(K.close * 0.8, K.close * 1.25, mpp);
    const geo = whole ? 1 : near * ss(0.03, 0.2, qv);
    const tau = Math.pow(2, (1 - dens) * 1.5);
    const rl = Math.hypot(...cam.r),
      ul = Math.hypot(...cam.u);
    U.set([
      K.relief * geo,
      pres,
      K.shade,
      api.live.mode,
      K.cav,
      0,
      K.fill,
      1 + (K.hold - 1) * near,
      K.fold,
      K.plate,
      K.fine,
      K.ker,
      K.calm,
      api.live.force,
      K.tone,
      0,
    ]);
    UU[16] = nT;
    UU[17] = nW;
    UU[18] = nG;
    U.set(
      [
        K.px * tau,
        K.err,
        K.kerr,
        K.edgePx * Math.sqrt(tau),
        K.sil,
        (K.far * 0.75) / res,
        (K.far * 1.2) / res,
        cull_ === 'back' ? K.cull : 0,
        e[0],
        e[1],
        e[2],
        k,
        cam.f[0],
        cam.f[1],
        cam.f[2],
        cam.tx,
        cam.r[0] / rl,
        cam.r[1] / rl,
        cam.r[2] / rl,
        cam.ty,
        cam.u[0] / ul,
        cam.u[1] / ul,
        cam.u[2] / ul,
        K.near,
      ],
      20,
    );
    const cap = mix(K.maxTris, K.filmTris, ss(0.008, 0.016, mpp));
    UU[44] = Math.min(CAP - 100000, cap * (0.25 + 0.75 * dens));
    if (whole) {
      U[25] = 1e3;
      U[26] = 2e3;
      U[27] = -1;
      UU[44] = CAP - 100000;
      CU.set(whole, 8);
    }
    U.set([K.lift, K.cover, K.boost, 0, 0, 0, 0, 0, geo, K.farGain, K.farGeo, K.bend], 48);
    dev.queue.writeBuffer(B.gb_u, 0, U);
    CU.set([...spanAt(f.t, E.duration || 30), K.margin]);
    CU[7] = GR.on && K.ground ? 1 : 0;
    dev.queue.writeBuffer(B.gb_c, 0, CU, 0, 12);
    mode = geo > 0 || api.live.mode || !ls ? 2 : 1;
    st.path = mode === 2 ? 'dense' : 'shaded';
    if (mode === 1) st.tris = st.added = 0;
  }
  const take = (a) => {
    const u = new Uint32Array(a.buffer);
    let t = 0,
      c = 0;
    for (let l = 0; l < 4; l++) {
      st.levels[l] = u[33 + l] << (2 * l);
      t += st.levels[l];
      c += u[33 + l];
    }
    st.tris = t;
    st.added = t - c;
    st.bias = +a[32].toFixed(2);
    return st;
  };
  const read = async () => (mode === 2 ? { ...take(await g.read(B.gb_s, 256)) } : { ...st });
  const rb = dev.createBuffer({ size: 256, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  bufs.push(rb);
  let busy = false,
    tick = 0;
  const map = () => ({ ...R_, ...B, gb_H: maps.H, gb_S: maps.S });
  const up = async (S) => {
    const [m, d, l, ...ps] = await Promise.all([
      maps || baking,
      quiet(g, () => E.surface('geo/body', S.bodyShader(code_, { debug: false }), { cull: cull_ })),
      quiet(g, () => E.surface('geo/bodyLean', S.bodyShader(code_, { dense: false }), { cull: cull_ })),
      ...STEPS.map((n) => quiet(g, () => E.compute('geo/body' + n[0] + n.slice(1).toLowerCase(), S[n]))),
    ]);
    maps = m;
    ds = d;
    ls = l;
    pipes = ps;
    bind();
  };
  const bind = () => {
    const M_ = map();
    binds = pipes.map((p) => p.bind(M_));
    db = ds.bind(M_);
    lb = ls.bind(M_);
  };
  const run = (enc) => {
    let c = enc.beginComputePass({ label: 'geo/body' });
    const go = (i, n) => {
      c.setPipeline(pipes[i].pipe);
      c.setBindGroup(0, binds[i]);
      c.dispatchWorkgroups(n);
    };
    go(0, 1);
    go(1, Math.ceil(nW / 64));
    go(2, nG);
    go(3, 1);
    go(4, nG);
    go(5, 1);
    go(6, nG);
    c.end();
    enc.copyBufferToBuffer(B.gb_s, 256, ind, 32, 12);
    enc.copyBufferToBuffer(B.gb_s, 224, ind, 0, 20);
    c = enc.beginComputePass({ label: 'geo/bodyPlace' });
    c.setPipeline(pipes[7].pipe);
    c.setBindGroup(0, binds[7]);
    c.dispatchWorkgroupsIndirect(ind, 32);
    c.end();
  };
  const ready0 = DL.ready,
    draw0 = DL.draw;
  const fail = (e) => {
    console.warn('geo body: off:', e?.message || e);
    st.error = String(e?.message || e);
    st.active = false;
    ready = false;
    mode = 0;
  };
  DL.ready = async (L, code, R, cull) => {
    R_ = R;
    code_ = code;
    cull_ = cull;
    const mine = up(SH).then(
      () => true,
      (e) => {
        fail(e);
        return false;
      },
    );
    H.bind = { gb_u: B.gb_u, gb_S: into.S, gb_H: into.H };
    H.shade = (c) => {
      let s;
      try {
        s = SH.patchShader(c);
      } catch {
        return c;
      }
      if (!g.defer?.active && typeof g.render === 'function') {
        const own = Object.prototype.hasOwnProperty.call(g, 'render'),
          prev = g.render;
        const w = (label, code2, o) => {
          if (code2 !== s) return prev.call(g, label, code2, o);
          if (g.render === w) {
            if (own) g.render = prev;
            else delete g.render;
          }
          return quiet(g, () => prev.call(g, label, code2, o)).catch(() => prev.call(g, label, c, o));
        };
        g.render = w;
      }
      return s;
    };
    await ready0(L, code, R, cull);
    if (!(await mine)) return;
    for (const p of [ds, ls, ...pipes, ...(into.pipes || [])]) {
      const s = p.pipe;
      if (s?.ready && !s.real)
        s.ready.then(() => {
          if (!s.real) fail('pipeline ' + p.label);
        });
    }
    pass = E.pass({
      stage: 'pre',
      name: 'geo/bodyPlace',
      order: -7,
      run(enc, f) {
        select(f);
        if (mode !== 2) return;
        run(enc);
        if (!busy && ++tick % 30 === 1) {
          busy = true;
          enc.copyBufferToBuffer(B.gb_s, 0, rb, 0, 256);
          setTimeout(() => {
            if (!ready) return;
            rb.mapAsync(GPUMapMode.READ).then(
              () => {
                if (mode === 2) take(new Float32Array(rb.getMappedRange().slice(0)));
                rb.unmap();
                busy = false;
              },
              () => {
                busy = false;
              },
            );
          }, 0);
        }
      },
    });
    ready = true;
    st.active = true;
    st.memMB = Math.round((bytes + maps.bytes) / 1048576);
    st.loadMs = Math.round(performance.now() - t0);
  };
  DL.draw = (rp, f, pipe, bind_, lv) => {
    if (mode === 0) return draw0(rp, f, pipe, bind_, lv);
    if (mode === 1) {
      rp.setPipeline(ls.pipe);
      rp.setBindGroup(0, lb);
      return draw0(rp, f, ls.pipe, lb, lv);
    }
    rp.setIndexBuffer(rib, 'uint32');
    if (!claimed.size) {
      if (nOther) rp.drawIndexed(nOther, 1, 0);
    } else for (const [k, a, n] of kinds) if (!claimed.has(k)) rp.drawIndexed(n, 1, a);
    if (H.any()) {
      H.skip = true;
      try {
        draw0(rp, f, pipe, bind_, lv);
      } finally {
        H.skip = false;
      }
    } else if (nTaken) rp.drawIndexed(nTaken, 1, nOther);
    rp.setPipeline(ds.pipe);
    rp.setBindGroup(0, db);
    rp.setIndexBuffer(B.gb_i, 'uint32');
    rp.drawIndexedIndirect(ind, 0);
    return true;
  };
  const dispose = () => {
    ready = false;
    mode = 0;
    if (pass) pass.enabled = false;
    DL.draw = draw0;
    bufs.forEach((b) => b.destroy());
    into.S.destroy();
    into.H.destroy();
  };
  return { st, dispose, read, on: () => mode === 2 };
}
