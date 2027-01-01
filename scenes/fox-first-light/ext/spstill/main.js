import { PLAN, planMatches } from '../spboot/fastload-plan.js';
import { TAP, entryOf, mirror, makeModule, makePipe, makeComp } from './tap.js';
import { fns, members, blank, reach, writes, entryOf as fnEntry } from './wgsl.js';
import { PACK, PROBE, MARK, OCC, DIFF, CENSUS, DETAIL, SAME, look, owner, lay, PROBE_GAP, lookLod } from './code.js';
import { isLoose, isScenery } from './names.js';
import { lodOf, watchIndices } from './lod.js';
import { fineProbe } from './fine.js';

const need = (v, w) => {
  if (!v) throw new Error('no ' + w);
  return v;
};
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
const nrm = (a) => {
  const l = len3(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const noop = () => {};
const msg = (e) =>
  String(e?.message || e)
    .split('\n')[0]
    .slice(0, 120);

const mmul = (a, b) => {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
};
function minv(m) {
  const a = [];
  for (let r = 0; r < 4; r++) {
    a.push([0, 1, 2, 3].map((c) => m[c * 4 + r]).concat([0, 1, 2, 3].map((c) => (c === r ? 1 : 0))));
  }
  for (let i = 0; i < 4; i++) {
    let p = i;
    for (let r = i + 1; r < 4; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
    [a[i], a[p]] = [a[p], a[i]];
    const d = a[i][i] || 1e-30;
    for (let c = 0; c < 8; c++) a[i][c] /= d;
    for (let r = 0; r < 4; r++)
      if (r !== i) {
        const k = a[r][i];
        if (k) for (let c = 0; c < 8; c++) a[r][c] -= k * a[i][c];
      }
  }
  const o = new Float64Array(16);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r][4 + c];
  return o;
}
function mlook(eye, fw, up) {
  const z = [-fw[0], -fw[1], -fw[2]];
  let x = cross(up, z);
  if (len3(x) < 1e-6) x = cross([0, 0, 1], z);
  x = nrm(x);
  const y = cross(z, x);
  const m = new Float64Array(16);
  m[0] = x[0];
  m[4] = x[1];
  m[8] = x[2];
  m[1] = y[0];
  m[5] = y[1];
  m[9] = y[2];
  m[2] = z[0];
  m[6] = z[1];
  m[10] = z[2];
  m[12] = -dot3(x, eye);
  m[13] = -dot3(y, eye);
  m[14] = -dot3(z, eye);
  m[15] = 1;
  return m;
}
function mproj(x0, x1, y0, y1, near) {
  const P = new Float64Array(16);
  P[0] = 2 / (x1 - x0);
  P[5] = 2 / (y1 - y0);
  P[8] = (x1 + x0) / (x1 - x0);
  P[9] = (y1 + y0) / (y1 - y0);
  P[11] = -1;
  P[14] = near;
  return P;
}

const QUIET = new Set(['pushDebugGroup', 'popDebugGroup', 'insertDebugMarker']);
function recorder() {
  const R = { list: [], bad: null, g: [null, null, null, null], vb: [], ib: null, ibf: null, ibo: 0, p: null, pre: [] };
  const M = {
    setPipeline(p) {
      R.p = p;
    },
    setBindGroup(i, g, a) {
      if (a !== undefined && (typeof a === 'number' || a.length)) {
        R.bad = 'dynamic offsets';
        return;
      }
      if (i > 3) {
        R.bad = 'group';
        return;
      }
      R.g[i] = g;
    },
    setIndexBuffer(b, f, o = 0, s) {
      R.ib = b;
      R.ibf = f;
      R.ibo = o;
      R.ibs = s;
    },
    setVertexBuffer(i, b, o = 0, s) {
      R.vb[i] = [b, o, s];
      R.vbv = (R.vbv || 0) + 1;
    },
    draw(n, c = 1, f0 = 0, i0 = 0) {
      push(false, n, c, f0, 0, i0);
    },
    drawIndexed(n, c = 1, f0 = 0, bv = 0, i0 = 0) {
      push(true, n, c, f0, bv, i0);
    },
  };
  let snap = null,
    sv = -1;
  function push(ix, n, c, f0, bv, i0) {
    if (!R.p) {
      R.bad = 'draw without pipeline';
      return;
    }
    if (sv !== R.vbv) {
      snap = R.vb.slice();
      sv = R.vbv;
    }
    R.list.push({
      p: R.p,
      g0: R.g[0],
      g1: R.g[1],
      g2: R.g[2],
      g3: R.g[3],
      vb: snap,
      ib: ix ? R.ib : null,
      ibf: R.ibf,
      ibo: R.ibo,
      ibs: R.ibs,
      ix,
      n,
      c,
      f0,
      bv,
      i0,
    });
  }
  R.pass = new Proxy(M, {
    get(o, k) {
      if (typeof k !== 'string') return undefined;
      if (Object.hasOwn(o, k)) return o[k];
      if (QUIET.has(k)) return noop;
      if (k === 'label') return '';
      if (k === 'then' || k === 'toJSON') return undefined;
      return () => {
        R.bad = k;
      };
    },
    has() {
      return true;
    },
    set(o, k) {
      R.bad = String(k);
      return true;
    },
  });
  R.reset = () => {
    R.list = [];
    R.bad = null;
    R.g[0] = R.g[1] = R.g[2] = R.g[3] = null;
    R.vb = [];
    R.vbv = (R.vbv || 0) + 1;
    R.ib = null;
    R.p = null;
    return R;
  };
  return R;
}
function replay(p, list, swap, grp) {
  let cp,
    cg = [null, null, null, null],
    cv,
    ci,
    cio,
    cif;
  for (const d of list) {
    const s = swap ? swap(d.p) : null,
      q = s ? s.p : d.p,
      gi = s ? s.gi : -1;
    if (q !== cp) {
      p.setPipeline(q);
      cp = q;
    }
    if (s && cg[gi] !== grp) p.setBindGroup(gi, (cg[gi] = grp));
    if (d.g0 && d.g0 !== cg[0]) p.setBindGroup(0, (cg[0] = d.g0));
    if (d.g1 && d.g1 !== cg[1] && !(grp && gi === 1)) p.setBindGroup(1, (cg[1] = d.g1));
    if (d.g2 && d.g2 !== cg[2] && !(grp && gi === 2)) p.setBindGroup(2, (cg[2] = d.g2));
    if (d.g3 && d.g3 !== cg[3] && !(grp && gi === 3)) p.setBindGroup(3, (cg[3] = d.g3));
    if (d.vb !== cv) {
      cv = d.vb;
      for (let i = 0; i < cv.length; i++)
        if (cv[i]) {
          const [b, o, s] = cv[i];
          if (s === undefined) p.setVertexBuffer(i, b, o);
          else p.setVertexBuffer(i, b, o, s);
        }
    }
    if (d.ix) {
      if (d.ib !== ci || d.ibo !== cio || d.ibf !== cif) {
        ci = d.ib;
        cio = d.ibo;
        cif = d.ibf;
        if (d.ibs === undefined) p.setIndexBuffer(ci, cif, cio);
        else p.setIndexBuffer(ci, cif, cio, d.ibs);
      }
      p.drawIndexed(d.n, d.c, d.f0, d.bv, d.i0);
    } else p.draw(d.n, d.c, d.f0, d.i0);
  }
}

function offsets(code) {
  const M = need(members(code, 'Frame'), 'frame block'),
    o = {};
  let n = 0;
  const size = (t) => {
    t = t.replace(/\s/g, '');
    if (t === 'mat4x4f') return 16;
    if (t === 'vec4f') return 4;
    const m = /^array<(.+),(\d+)u?>$/.exec(t);
    return m ? size(m[1]) * +m[2] : NaN;
  };
  for (const m of M) {
    o[m.n] = n;
    n += size(m.t);
  }
  need(n > 0, 'plain frame block');
  for (const k of [
    'view',
    'proj',
    'viewProj',
    'invViewProj',
    'viewProjNJ',
    'prevViewProjNJ',
    'camPos',
    'resolution',
    'jitter',
    'camFwd',
  ])
    need(o[k] !== undefined, 'frame.' + k);
  return o;
}

const isStill = (m) => !!(m.staticShadow || m.shadowSource);
const isActor = (m) =>
  !!(
    m.hero ||
    m.fx ||
    /fox|fur|vole|prey|rival|snowair|plume|^fx|^rfx|spray|raven|bird|events|powder|breath/i.test(m.name || '') ||
    /^(events|rfx)$/.test(m.filmSlot || '')
  );
const isGround = (m) => m.name === 'terrain' || /snow|terrain|ground/i.test(m.filmSlot || m.name || '');

function admit(m) {
  if (typeof m.drawOpaque !== 'function' || isActor(m) || isLoose(m)) return null;
  const slot = m.filmSlot && m.filmSlot !== 'camera' && m.filmSlot !== 'light';
  if (!isGround(m) && (isStill(m) || slot)) return 'known';
  if (
    m.name === 'terrain' ||
    /^(r?snow|terrain|ground)$/i.test(m.filmSlot || '') ||
    /terrain|ground/i.test(m.filmSlot || m.name || '')
  )
    return null;
  if (!isScenery(m.name, !!m.staticShadow)) return null;
  if (isStill(m) || slot) return m.staticShadow ? 'known' : 'named';
  return !m.filmSlot && !m.encodePre && !m.encodeSplats ? 'named' : null;
}

const started = new WeakMap();
export function compile(dev) {
  let j = started.get(dev);
  if (!j) {
    const comp = (code, label) =>
      makeComp(dev, { label, layout: 'auto', compute: { module: makeModule(dev, code, label), entryPoint: 'main' } });
    j = Promise.all([
      comp(PACK, 'spstillPack'),
      comp(PROBE, 'spstillProbe'),
      comp(MARK, 'spstillMark'),
      comp(OCC, 'spstillOcc'),
      comp(DIFF, 'spstillDiff'),
      comp(CENSUS, 'spstillCensus'),
      comp(DETAIL, 'spstillDetail'),
    ]);
    j.catch(noop);
    started.set(dev, j);
  }
  return j;
}

const laying = new WeakMap();
export function compileLay(dev, F = ['rgba16float', 'rg16float', 'rgba16float'], Z = 'depth32float') {
  let j = laying.get(dev);
  if (!j) {
    try {
      const m = makeModule(dev, lay, 'spstillLay');
      j = makePipe(dev, {
        label: 'spstillLay',
        layout: 'auto',
        vertex: { module: m, entryPoint: 'vs' },
        fragment: { module: m, entryPoint: 'fs', targets: F.map((format) => ({ format })) },
        depthStencil: { format: Z, depthWriteEnabled: true, depthCompare: 'always' },
      }).catch(() => null);
    } catch {
      j = Promise.resolve(null);
    }
    laying.set(dev, j);
  }
  return j;
}

export async function build(ctx, K, cfg, R, isOn) {
  const r = ctx.renderer,
    W = ctx.world,
    dev = r.device,
    st = W.light?.state;
  const lapT = (R.lap = {});
  let lap0 = performance.now();
  const lap = (k) => {
    const n = performance.now();
    lapT[k] = Math.round((lapT[k] || 0) + n - lap0);
    lap0 = n;
  };
  const opt = (p) => import(p).catch(() => null);
  const [CAM, WL] = await Promise.all([opt('../../world/camera.js'), opt('../../world/layout.js')]);
  const film = W.film || ctx.film;
  const cam0 = CAM?.authoredCamera || st?.CAM?.authoredCamera || (film?.cameraAt && ((t) => film.cameraAt(t)));
  const shots0 = (Array.isArray(WL?.SHOTS) && WL.SHOTS.length ? WL.SHOTS : film?.shots) || [];
  const cut = WL?.CUT || film?.cut;
  need(cam0 && shots0.length && cut, 'shot list');
  need(r.views?.depth && r.hdr && r.vel && r.normal && r.depth && r.frameBuf && r.setupFrame, 'frame targets');
  const O = offsets(r.commonWGSL || '');
  const camAt = (t) => {
    const c = cam0(t);
    return {
      position: [...c.position],
      target: [...c.target],
      fovY: (c.fovY * Math.PI) / 180,
      up: c.up,
      filmFocus: c.focusDist,
      shotId: c.shotId,
      filmStop: c.fStop,
    };
  };
  const FW = r.width,
    FH = r.height,
    ASP = FW / FH,
    NEAR = r.settings.near || 0.05;
  const __flPlan = planMatches(ctx, FW, FH) ? PLAN.spstill : null;
  const FMT = [r.hdr.format, r.vel.format, r.normal.format],
    ZF = r.depth.format;
  need(
    FMT[0] === 'rgba16float' && FMT[1] === 'rg16float' && FMT[2] === 'rgba16float' && ZF === 'depth32float',
    'known frame formats',
  );
  const cands = [];
  const lodOn = !(K.lod <= 0);
  for (const m of r.modules) {
    const H = lodOn ? lodOf(m, 'still', ctx) : null;
    const how =
      admit(m) || (H && m.spLod && typeof m.drawOpaque === 'function' && !isActor(m) && !isGround(m) ? 'named' : null);
    if (!how) continue;
    if (H?.skip) {
      R.note.push(m.name + ' left live: asked by its detail code');
      continue;
    }
    if (cfg.skip?.includes?.(m.name) || PLAN.never?.includes(m.name)) continue;
    cands.push({
      m,
      name: m.name,
      named: how === 'named',
      dr: m.drawOpaque,
      rec: recorder(),
      pipes: new Set(),
      ubufs: new Set(),
      seen: false,
      bad: null,
      H,
      lod: !!H,
    });
  }
  const IW = lodOn ? watchIndices() : { n: () => 0, stop() {} };
  const helpers = !lodOn
    ? []
    : r.modules.filter(
        (m) =>
          typeof m.update === 'function' &&
          !m.drawOpaque &&
          !m.drawTransparent &&
          !m.drawSky &&
          !m.drawShadow &&
          !m.encodeSplats &&
          !isActor(m) &&
          (m.spLod || /lod|detail|cull/i.test(m.name || '')),
      );
  const leanK = K.lean === undefined ? 1 : clamp(Math.round(+K.lean) || 0, 0, 2);
  let leanLook = helpers.length > 0 || cands.some((c) => c.H) || (lodOn && K.lod > 1);
  if (!cands.length) {
    IW.stop();
    R.off = 'no unmoving scenery modules';
    return;
  }
  const f0 = r.frameIndex;
  const undo = [];
  const hold = (o, k, v = noop) => {
    const f = o?.[k];
    if (typeof f !== 'function') return;
    o[k] = v;
    undo.push(() => {
      if (o[k] === v) o[k] = f;
    });
  };
  const release = () => {
    while (undo.length) undo.pop()();
  };
  const candSet = new Set(cands.map((c) => c.m));
  let occl = false,
    hook = null,
    full = false,
    again = false,
    settled = null,
    back = null,
    bare = false;
  const held = [],
    others = [];
  const lean = () => {
    for (const m of r.modules) {
      if (!candSet.has(m) && !isActor(m) && typeof m.drawOpaque === 'function') {
        const f = m.drawOpaque;
        others.push([m, f]);
        hold(m, 'drawOpaque', function (...a) {
          if (back) return back(a[0]);
          if (occl) return f.apply(this, a);
        });
      } else if (candSet.has(m))
        hold(m, 'drawOpaque', function (...a) {
          if (back) back(a[0]);
          if (hook) return hook(m, ...a);
        });
      else hold(m, 'drawOpaque');
      if (!isActor(m) && typeof m.drawSky === 'function') {
        const f = m.drawSky;
        hold(m, 'drawSky', function (...a) {
          if (full && !bare) return f.apply(this, a);
        });
      } else hold(m, 'drawSky');
      for (const k of [
        'drawTransparent',
        'drawTransparentDepth',
        'encodeTransparent',
        'encodeSplats',
        'encodeAfterOpaque',
      ])
        hold(m, k);
      if (isActor(m) || /coat|physic|sim/i.test(m.name || '')) {
        hold(m, 'drawShadow');
        hold(m, 'encodePre');
        hold(m, 'update');
      } else
        for (const k of ['encodePre']) {
          const f = m[k];
          if (typeof f === 'function')
            hold(m, k, function (...a) {
              if (!again) return f.apply(this, a);
            });
        }
    }
    const gate = (o) => {
      const f = o?.encode;
      if (typeof f === 'function' && !held.includes(o)) {
        held.push(o);
        hold(o, 'encode', function (...a) {
          if (full && (!bare || o === r.stages.post)) return f.apply(this, a);
        });
      }
    };
    for (const k in r.stages) gate(r.stages[k]);
    for (const k in r.exStages || {}) if (Array.isArray(r.exStages[k])) for (const s of r.exStages[k]) gate(s);
  };
  const step = (t, cam = camAt(t), occ = false) => {
    r.resetHistory?.();
    r.frameIndex = 0;
    occl = occ;
    settled = null;
    try {
      r.render(cam, t, 1 / 60, { skipPost: noop, jitterIdx: 0 });
    } finally {
      occl = false;
    }
    return r.cur;
  };
  const grab = (c, f) => {
    c.rec.reset();
    c.dr.call(c.m, c.rec.pass, f);
    return c.rec;
  };
  const grabL = (m, f) => {
    const c = m.c;
    if (!m.lite) return grab(c, f);
    c.rec.reset();
    try {
      c.H.draw(c.rec.pass, f, m.lite);
    } catch {
      c.rec.bad = 'draw';
    }
    if (c.rec.bad || !c.rec.list.length || !c.rec.list.every((d) => c.pipes.has(entryOf(d.p)))) {
      m.lite = null;
      return grab(c, f);
    }
    return c.rec;
  };
  const TU = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
  const tex = (w, h, format, label = 'spstill', more = 0) =>
    dev.createTexture({ size: [w, h], format, usage: TU | more, label });
  const target = (w, h, more = 0) => {
    const t = [
      tex(w, h, FMT[0], 'spstill', more),
      tex(w, h, FMT[1], 'spstill', more),
      tex(w, h, FMT[2], 'spstill', more),
      tex(w, h, ZF, 'spstill', more),
    ];
    return {
      w,
      h,
      t,
      v: t.map((x) => x.createView()),
      free() {
        t.forEach((x) => x.destroy());
      },
    };
  };
  const pass = (enc, T) => {
    const p = enc.beginRenderPass({
      colorAttachments: [0, 1, 2].map((i) => ({
        view: T.v[i],
        clearValue: [0, 0, 0, 0],
        loadOp: 'clear',
        storeOp: i === 1 ? 'discard' : 'store',
      })),
      depthStencilAttachment: { view: T.v[3], depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
    });
    p.setBindGroup(0, r.frameBG);
    return p;
  };
  const BPT = 8;
  const compJ = compile(dev),
    layJ = !__flPlan && K.cal > 1 && K.post > 0 ? compileLay(dev, FMT, ZF) : Promise.resolve(null);
  const sameJ =
    !__flPlan && cands.some((c) => c.named)
      ? makeComp(dev, {
          label: 'spstillSame',
          layout: 'auto',
          compute: { module: makeModule(dev, SAME, 'spstillSame'), entryPoint: 'main' },
        })
      : null;
  sameJ?.catch(noop);
  let packP, probeP, markP, occP, diffP, cenP, detP;
  const ubuf = (n, l = 'spstillU') =>
    dev.createBuffer({ size: n, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: l });
  const exposure = (() => {
    const e = st?.exposure;
    return Number.isFinite(e) && e > 0 ? e : r.settings.exposure || 1;
  })();
  const PW = 640,
    PH = 360,
    PBX = PW / 4,
    PBY = PH / 4,
    PN = PBX * PBY * 32;
  let PT = null,
    gapP = null;
  const lanes = [];
  const bgOf0 = (pipe, res) =>
    dev.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: res.map((resource, binding) => ({ binding, resource })),
    });
  const probeT = () =>
    (PT ||= (() => {
      const T = target(PW, PH);
      T.out = dev.createBuffer({ size: PN, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
      T.u = ubuf(16);
      dev.queue.writeBuffer(T.u, 0, new Float32Array([NEAR, exposure, PBX, PBY]));
      const g = (pipe, res) =>
        dev.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: res.map((resource, binding) => ({ binding, resource })),
        });
      T.g = g(probeP, [T.v[0], T.v[3], { buffer: T.out }, { buffer: T.u }]);
      T.og = g(occP, [r.views.depth, { buffer: T.out }, { buffer: T.u }]);
      T.lg = g(occP, [T.v[3], { buffer: T.out }, { buffer: T.u }]);
      return T;
    })());
  const batch = (cap = 8) => {
    const T = probeT();
    let L = lanes.find((l) => !l.busy && l.cap >= cap);
    if (!L)
      lanes.push(
        (L = {
          cap: Math.max(cap, 8),
          rd: dev.createBuffer({
            size: PN * Math.max(cap, 8),
            usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
          }),
        }),
      );
    L.busy = true;
    const enc = dev.createCommandEncoder();
    let n = 0;
    const sum = (pipe, g) => {
      const c = enc.beginComputePass();
      c.setPipeline(pipe);
      c.setBindGroup(0, g);
      c.dispatchWorkgroups(Math.ceil(PBX / 8), Math.ceil(PBY / 8));
      c.end();
      enc.copyBufferToBuffer(T.out, 0, L.rd, n * PN, PN);
      return n++;
    };
    return {
      draw(fn) {
        const p = pass(enc, T);
        fn(p);
        p.end();
        return sum(probeP, T.g);
      },
      gap(fn) {
        const p = pass(enc, T);
        fn(p);
        p.end();
        return sum(gapP, T.gg);
      },
      occ(f) {
        if (!lowOcc) return sum(occP, T.og);
        const p = pass(enc, T);
        for (const [m, d] of others) d.call(m, p, f);
        p.end();
        return sum(occP, T.lg);
      },
      async read() {
        try {
          dev.queue.submit([enc.finish()]);
          if (!n) return [];
          await L.rd.mapAsync(GPUMapMode.READ, 0, n * PN);
          const a = new Float32Array(L.rd.getMappedRange(0, n * PN).slice(0));
          L.rd.unmap();
          return Array.from({ length: n }, (_, i) => a.subarray((i * PN) / 4, ((i + 1) * PN) / 4));
        } finally {
          L.busy = false;
        }
      },
    };
  };
  const occSeen = new Map();
  let lowOcc = false;
  const FS = GPUShaderStage.FRAGMENT;
  const GL = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: FS, buffer: { type: 'uniform' } },
      { binding: 1, visibility: FS, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: FS, buffer: { type: 'read-only-storage' } },
    ],
  });
  const lookMods = {},
    ownMods = {};
  const OL = dev.createBindGroupLayout({ entries: [{ binding: 0, visibility: FS, buffer: { type: 'uniform' } }] });
  const info = new Map();
  const check = (e) => {
    let I = info.get(e);
    if (I) return I;
    I = { e, p: null, gi: 0, bad: null, job: null };
    info.set(e, I);
    try {
      const d = e.d,
        T = [...(d.fragment.targets || [])],
        z = d.depthStencil;
      need(
        T.length === 3 && T.every((t, i) => t && !t.blend && t.format === FMT[i] && (t.writeMask ?? 15) === 15),
        'plain opaque targets',
      );
      need(
        z &&
          z.format === ZF &&
          z.depthWriteEnabled &&
          /^greater/.test(z.depthCompare || '') &&
          !z.stencilFront &&
          (d.multisample?.count || 1) === 1,
        'plain depth state',
      );
      const L = need(TAP.layouts.get(d.layout), 'known layout');
      need(L.length <= 3 && L[0] === r.frameLayout, 'free bind group');
      const fc = need(TAP.code.get(d.fragment.module), 'shader text'),
        vc = need(TAP.code.get(d.vertex.module), 'shader text');
      const F = fns(fc),
        fs = need(fnEntry(F, 'fragment', d.fragment.entryPoint), 'fragment entry');
      const V = vc === fc ? F : fns(vc),
        vs = need(fnEntry(V, 'vertex', d.vertex.entryPoint), 'vertex entry');
      for (const n of reach(F, fs.n)) need(!/\bdiscard\b/.test(blank(F.get(n).body)), 'opaque shading (cut-outs)');
      need(
        !/frag_depth|sample_mask/.test(
          blank(fc.slice(0)).match(new RegExp(`struct\\s+${fs.ret}\\s*\\{[^}]*\\}`))?.[0] + fs.head,
        ),
        'plain outputs',
      );
      need(!writes(fc, F, [fs.n]) && !writes(vc, V, [vs.n]), 'read-only shading');
      const clock = /frame\.(camPos\.[xyzwrgba]*[wa]|wind\.[xyzwrgba]*[wa]|misc\.[xyzwrgba]*[yzgb])/;
      for (const n of reach(F, fs.n)) need(!clock.test(blank(F.get(n).body)), 'still shading');
      I.gi = L.length;
      const mod = leanLook
        ? (leanMods[I.gi] ||= makeModule(dev, lookLod(I.gi, leanK), 'spstillLook'))
        : (lookMods[I.gi] ||= makeModule(dev, look(I.gi), 'spstillLook'));
      I.lean = leanLook;
      I.L = L;
      const om = (ownMods[I.gi] ||= makeModule(dev, owner(I.gi), 'spstillOwner'));
      I.job = Promise.all([
        makePipe(dev, {
          label: 'spstillLook',
          layout: dev.createPipelineLayout({ bindGroupLayouts: [...L, GL] }),
          vertex: d.vertex,
          primitive: d.primitive,
          depthStencil: d.depthStencil,
          fragment: { module: mod, entryPoint: 'skFs', targets: T },
        }),
        makePipe(dev, {
          label: 'spstillOwner',
          layout: dev.createPipelineLayout({ bindGroupLayouts: [...L, OL] }),
          vertex: d.vertex,
          primitive: d.primitive,
          depthStencil: d.depthStencil,
          fragment: { module: om, entryPoint: 'fs', targets: T },
        }),
      ]).then(
        ([p, o]) => {
          I.p = p;
          I.own = { p: o, gi: I.gi };
        },
        (err) => {
          I.bad = 'compile failed: ' + msg(err);
        },
      );
    } catch (err) {
      I.bad = msg(err);
    }
    return I;
  };
  let gapJ = null;
  const leanMods = {};
  const toLean = () => {
    leanLook = true;
    if (!gapJ) {
      gapJ = makeComp(dev, {
        label: 'spstillGap',
        layout: 'auto',
        compute: { module: makeModule(dev, PROBE_GAP, 'spstillGap'), entryPoint: 'main' },
      });
      gapJ.catch(noop);
    }
    for (const I of info.values())
      if (I.job && !I.lean && !I.bad) {
        const d = I.e.d,
          mod = (leanMods[I.gi] ||= makeModule(dev, lookLod(I.gi, leanK), 'spstillLook'));
        I.lean = true;
        const p2 = makePipe(dev, {
          label: 'spstillLook',
          layout: dev.createPipelineLayout({ bindGroupLayouts: [...I.L, GL] }),
          vertex: d.vertex,
          primitive: d.primitive,
          depthStencil: d.depthStencil,
          fragment: { module: mod, entryPoint: 'skFs', targets: [...d.fragment.targets] },
        });
        p2.catch(noop);
        I.job = I.job.then(async () => {
          if (I.bad) return;
          try {
            I.p = await p2;
          } catch (err) {
            I.bad = 'compile failed: ' + msg(err);
          }
        });
      }
    return gapJ;
  };
  if (leanLook) toLean();
  const swap = (p) => {
    const I = info.get(entryOf(p));
    return I?.p && !I.bad ? I : null;
  };
  const ownSwap = (p) => {
    const I = info.get(entryOf(p));
    return I?.p && !I.bad ? I.own : null;
  };
  const can = (d) => {
    const I = info.get(entryOf(d.p));
    return !!I && !I.bad;
  };
  const mine = (list) => (list.every(can) ? list : list.filter(can));
  const accept = (c, rec) => {
    if (rec.bad) {
      c.bad = 'unexpected ' + rec.bad;
      return false;
    }
    let any = false,
      why = null;
    for (const d of rec.list) {
      const e = entryOf(d.p);
      if (!e) {
        why = 'unknown pipeline ' + (d.p.label || '');
        d.k = false;
        continue;
      }
      const I = check(e);
      if (I.bad) {
        why = (e.label ? e.label + ': ' : '') + I.bad;
        d.k = false;
        continue;
      }
      d.k = any = true;
      if (!c.pipes.has(e)) {
        c.pipes.add(e);
        for (const g of [d.g2, d.g3])
          for (const b of TAP.groups.get(g) || [])
            if (b.usage & 64 && b.size <= 16384 && b !== r.frameBuf) c.ubufs.add(mirror(b));
      }
    }
    if (why && !c.pipes.size) {
      c.bad = why;
      return false;
    }
    if (why && !c.part) {
      c.part = why;
      R.note.push(c.name + ' partly live: ' + why);
    }
    return true;
  };
  const aim = (V, P, eye, fw, w, h, dens) => {
    const F = r.frameData,
      VP = mmul(P, V);
    F.set(V, O.view);
    F.set(P, O.proj);
    F.set(VP, O.viewProj);
    F.set(minv(VP), O.invViewProj);
    F.set(VP, O.viewProjNJ);
    F.set(VP, O.prevViewProjNJ);
    F.set(eye, O.camPos);
    F.set(fw, O.camFwd);
    F.set([0, 0, 0, 0], O.jitter);
    F.set([w, h, 1 / w, P[5] / (2 * dens)], O.resolution);
    if (O.misc !== undefined) F[O.misc] = 0;
    dev.queue.writeBuffer(r.frameBuf, 0, F);
    return VP;
  };
  let outT = null,
    outF = r.outFormat || r.swapFormat,
    postOk = !!(outF && r.outW && r.outH && typeof r.stages.post.encode === 'function') && K.post > 0;
  const outView = (i) => {
    outT ||= [0, 1].map(() => {
      const t = dev.createTexture({ size: [r.outW, r.outH], format: outF, usage: TU, label: 'spstillOut' });
      return { t, v: t.createView() };
    });
    return outT[i].v;
  };
  const frame = (t, cam, i, fn, n = 1, how = null) => {
    if (!postOk) return false;
    try {
      r.resetHistory?.();
      r.frameIndex = 100;
      bare = !!how?.bare;
      occl = !bare;
      full = true;
      hook = bare ? null : fn;
      for (let k = 0; k < n; k++) {
        again = (n > 1 || bare) && settled === t;
        if (how?.lay) {
          let laid = false;
          back = (p) => {
            if (!laid) {
              laid = true;
              how.lay(p);
            }
          };
        }
        r.render(cam, t, 1 / 60, { outView: outView(i), jitterIdx: k });
        settled = t;
      }
      return true;
    } catch (e) {
      postOk = false;
      R.note.push('post not probed: ' + msg(e));
      return false;
    } finally {
      occl = full = again = bare = false;
      hook = back = null;
      r.resetHistory?.();
    }
  };
  const byMod = new Map(cands.map((c) => [c.m, c]));
  const hostDraw = (m, p, f) => byMod.get(m).dr.call(m, p, f);
  const tryPost = async (t, cam) => {
    if (!postOk) return;
    for (const fm of [...new Set([outF, 'rgba8unorm', 'bgra8unorm'])]) {
      outF = fm;
      outT?.forEach((o) => o.t.destroy());
      outT = null;
      dev.pushErrorScope('validation');
      const ok = frame(t, cam, 0, hostDraw, 1, { bare: true });
      const err = await dev.popErrorScope();
      if (!ok) return;
      if (!err) {
        delete R.postErr;
        return;
      }
      R.postErr = msg(err);
    }
    postOk = false;
    R.note.push('post not probed: ' + R.postErr);
  };
  const blurAt = (c, t, d) => {
    let l = null;
    try {
      l = r.stages.post.lens?.({
        cam: c,
        time: t,
        dt: 1 / 60,
        renderer: r,
        aspect: ASP,
        fwd: nrm(sub3(c.target, c.position)),
      });
    } catch {}
    if (!l || !(l.focus > 0)) return 0;
    const v = l.cocAt ? l.cocAt(d) : Math.min(l.maxCoc || 20, Math.abs(((l.cocInf || 0) * (d - l.focus)) / d));
    return v > 0 ? v : 0;
  };
  const stretches = [];
  let used = 0;
  const BUDGET = clamp(+K.mb || 64, 8, 400) * 1e6;
  const __b1 = !(
      ctx?.options?.spb1 === false ||
      ctx?.options?.spb1 === 0 ||
      (ctx?.options?.tune?.['spb1.on'] !== undefined && !(+ctx.options.tune['spb1.on'] > 0)) ||
      (ctx?.options?.tune?.['spb1.still'] !== undefined && !(+ctx.options.tune['spb1.still'] > 0))
    ),
    __b1r = (v) => ({ hunt: 0, catch: 1 })[v.S.id] ?? 2,
    __b1m = (v) => BUDGET + (__b1 && __b1r(v) < 2 ? 40e6 : 0);
  try {
    lean();
    const shots = [];
    for (const s of shots0) {
      const a = Math.max(s.t0, cut.t0),
        b = Math.min(s.t1, cut.t1);
      if (!(b - a > 0.3)) continue;
      const n = clamp(Math.ceil((b - a) * 12), 8, 160),
        smp_ = [];
      for (let i = 0; i <= n; i++) {
        const t = i === 0 ? a : a + (b - a) * (0.0005 + (0.999 * i) / n),
          c = camAt(t);
        if (c.shotId !== undefined && c.shotId !== s.id) continue;
        smp_.push({ t, c, f: nrm(sub3(c.target, c.position)) });
      }
      if (smp_.length < 4) continue;
      shots.push({ id: s.id, a, b, smp: smp_, mods: new Map() });
    }
    need(shots.length, 'shots');
    {
      const f = step(shots[0].smp[0].t);
      for (const c of cands) {
        const rec = grab(c, f);
        if (!rec.bad)
          for (const d of rec.list) {
            const e = entryOf(d.p);
            if (e) check(e);
          }
      }
      try {
        const rec = recorder();
        lowOcc = others.every(([m, d]) => {
          rec.reset();
          d.call(m, rec.pass, f);
          return !rec.bad;
        });
      } catch {
        lowOcc = false;
      }
    }
    [packP, probeP, markP, occP, diffP, cenP, detP] = await compJ;
    lap('comp');
    await tryPost(shots[0].smp[0].t, shots[0].smp[0].c);
    lap('first');
    const lightOf = (F) => {
      const o = [];
      for (const k of ['sunDir', 'sunColor']) if (O[k] !== undefined) o.push(F[O[k]], F[O[k] + 1], F[O[k] + 2]);
      return o;
    };
    const drift = (a, b) => {
      let d = 0;
      for (let i = 0; i < a.length; i++) {
        const s = i < 3 ? 1 : Math.max(0.05, Math.abs(a[i]), Math.abs(b[i]));
        d = Math.max(d, (Math.abs(a[i] - b[i]) / s) * (i < 3 ? 4 : 1));
      }
      return d;
    };
    const stepO = (t, cam) => step(t, cam, !lowOcc);
    let mostTris = 0;
    for (const S of shots) {
      S.looks = [];
      for (const u of [0.15, 0.5, 0.85]) {
        const q = S.smp[Math.round(u * (S.smp.length - 1))],
          f = stepO(q.t, q.c),
          jobs = [],
          B = batch(cands.length + 1);
        B.occ(f);
        let tris = 0;
        for (const c of cands) {
          if (c.bad) continue;
          const rec = grab(c, f);
          if (!rec.list.length && !rec.bad) continue;
          if (!accept(c, rec)) continue;
          c.seen = true;
          const list = mine(rec.list);
          jobs.push(c);
          B.draw((p) => replay(p, list));
          if (lodOn) {
            let tri = 0;
            for (const d of list) {
              tri += (d.n * d.c) / 3;
              if (!c.lod && d.ix && IW.n(d.ib) > 1) c.lod = true;
            }
            tris += tri;
          }
        }
        if (tris > mostTris) mostTris = tris;
        if (lodOn && !leanLook && (tris > (+K.heavy || 1) * 1e6 || cands.some((c) => c.lod))) toLean();
        (S.light ||= []).push(lightOf(r.frameData));
        S.looks.push(
          B.read().then(([Z, ...res]) => {
            occSeen.set(q.t, Z);
            return { Z, jobs, res };
          }),
        );
      }
    }
    for (const S of shots) {
      const acc = new Map();
      for (const { Z, jobs, res } of await Promise.all(S.looks)) {
        jobs.forEach((c, i) => {
          const A = res[i];
          let m = acc.get(c);
          if (!m) acc.set(c, (m = { cov: 0, z: [], y0: 1, y1: 0, n: 0, avg: [0, 0, 0] }));
          let cov = 0;
          const N = A.length / 8;
          for (let k = 0; k < N; k++) {
            const w = A[k * 8 + 3];
            if (w > 0 && !(Z[k * 8 + 3] > 0.9 && A[k * 8 + 4] > Z[k * 8 + 5] * 1.02)) {
              cov += w;
              for (let c3 = 0; c3 < 3; c3++) m.avg[c3] += A[k * 8 + c3];
              m.z.push([A[k * 8 + 6], w]);
              const y = ((k / (PW / 4)) | 0) / (PH / 4);
              m.y0 = Math.min(m.y0, y);
              m.y1 = Math.max(m.y1, y + 1 / (PH / 4));
            }
          }
          m.cov += cov / N / 3;
        });
      }
      S.looks = null;
      const mq = S.smp[S.smp.length >> 1];
      let drawn = null;
      if (acc.size && typeof r.stages.post.blurAt === 'function' && frame(mq.t, mq.c, 0, hostDraw, 1, { bare: true })) {
        const sc = 1080 / (r.scale < 1 ? r.outH || FH : FH),
          tab = [];
        let off = false;
        try {
          off = typeof r.stages.post.lens === 'function' && !r.stages.post.lens(r.cur);
        } catch {}
        try {
          for (let i = 0; i <= 64; i++) {
            const z = Math.exp(Math.log(0.5) + (i / 64) * Math.log(40000));
            tab.push(off ? 0 : Math.max(0, +r.stages.post.blurAt(z) || 0) * sc);
          }
        } catch {
          tab.length = 0;
        }
        if (tab.length)
          drawn = (z) => tab[clamp(Math.round((Math.log(Math.max(z, 0.5) / 0.5) / Math.log(40000)) * 64), 0, 64)];
      }
      S.drawn = !!drawn;
      for (const [c, m] of acc) {
        if (c.bad || m.cov < 0.004) continue;
        m.z.sort((x, y) => x[0] - y[0]);
        const tot = m.z.reduce((s, v) => s + v[1], 0);
        const pc = (q) => {
          let s = 0;
          for (const v of m.z) {
            s += v[1];
            if (s >= q * tot) return v[0];
          }
          return m.z[m.z.length - 1][0];
        };
        const mid = S.smp[S.smp.length >> 1],
          dn = pc(0.1),
          dm = pc(0.5);
        const avg = m.avg.map((x) => {
          const l = Math.min(0.95, Math.pow(x / tot, 2.2));
          return l / (1 - l) / exposure;
        });
        const blur = drawn ? Math.min(drawn(dm), drawn(pc(0.25)) + 0.5) : Math.min(blurAt(mid.c, mid.t, dm), 1.5);
        S.mods.set(c, {
          c,
          avg,
          cov: m.cov,
          dn,
          dm,
          df: pc(0.95),
          d0: pc(0.002),
          d1: pc(0.998),
          y0: m.y0,
          y1: m.y1,
          blur,
        });
      }
    }
    const heavy = lodOn && mostTris > (+K.heavy || 1) * 1e6;
    if (lodOn && !cands.some((c) => c.H) && (heavy || helpers.length || K.lod > 1 || cands.some((c) => c.lod)))
      for (const c of cands) c.lod = true;
    for (const c of cands)
      if (c.lod && !c.bad) {
        (R.lod ||= []).push(c.name);
        if (c.H?.ver) c.ver = c.H.ver();
      }
    if (!__flPlan && R.lod) {
      gapP = await toLean();
      const T = probeT();
      T.gg = bgOf0(gapP, [T.v[0], T.v[3], { buffer: T.out }, { buffer: T.u }]);
    }
    lap('survey');
    await Promise.all([...info.values()].map((I) => I.job));
    lap('pipes');
    for (const c of cands) {
      for (const e of c.pipes) if (info.get(e).bad) c.bad ||= info.get(e).bad;
      if (c.bad) R.note.push(c.name + ' left live: ' + c.bad);
    }
    for (const S of shots) for (const c of [...S.mods.keys()]) if (c.bad) S.mods.delete(c);
    R.survey = shots.map(
      (S) =>
        S.id +
        ': ' +
        [...S.mods.values()]
          .map(
            (m) =>
              `${m.c.name} ${(m.cov * 100).toFixed(0)}% ${m.dn.toFixed(0)}-${m.dm.toFixed(0)}m b${m.blur.toFixed(1)}`,
          )
          .join(', '),
    );
    let sameT = null;
    const holds = async (c, smp_, i, j) => {
      try {
        const sameP = await sameJ;
        const w = Math.min(FW, 960),
          h = Math.round(w / ASP);
        if (!sameT) {
          const T = [target(w, h), target(w, h)],
            out = dev.createBuffer({
              size: 16,
              usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
            }),
            rd = dev.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
          sameT = {
            T,
            out,
            rd,
            g: dev.createBindGroup({
              layout: sameP.getBindGroupLayout(0),
              entries: [T[0].v[3], T[1].v[3], { buffer: out }].map((resource, binding) => ({ binding, resource })),
            }),
          };
        }
        const { T, out, rd, g } = sameT,
          ta = smp_[i].t,
          tb = smp_[j].t;
        const n = clamp(Math.ceil((tb - ta) * 4), 6, 16);
        const look = async (cam, n) => {
          let sig0 = null,
            V0 = null;
          const shoot = (f, k) => {
            const rec = grab(c, f);
            if (rec.bad) throw new Error(rec.bad);
            let sig = '';
            if (!c.lod) for (const d of rec.list) if (d.n && d.c) sig += `${d.n}.${d.c}.${d.f0}.${d.bv}.${d.i0};`;
            if (sig0 === null) sig0 = sig;
            else if (sig !== sig0) return false;
            const F = r.frameData;
            if (!V0)
              V0 = [O.view, O.proj, O.viewProj, O.invViewProj, O.viewProjNJ]
                .map((o) => [o, F.slice(o, o + 16)])
                .concat([
                  [O.camPos, F.slice(O.camPos, O.camPos + 3)],
                  [O.jitter, new Float32Array(4)],
                ]);
            for (const [o, v] of V0) F.set(v, o);
            dev.queue.writeBuffer(r.frameBuf, 0, F);
            const e = dev.createCommandEncoder(),
              p = pass(e, T[k]);
            replay(p, rec.list);
            p.end();
            if (k) {
              const q = e.beginComputePass();
              q.setPipeline(sameP);
              q.setBindGroup(0, g);
              q.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
              q.end();
            }
            dev.queue.submit([e.finish()]);
            return true;
          };
          {
            const e = dev.createCommandEncoder();
            e.clearBuffer(out);
            dev.queue.submit([e.finish()]);
          }
          shoot(step(ta, cam), 0);
          for (let k = 1; k <= n; k++)
            if (!shoot(step(k === n ? tb : ta + ((tb - ta) * (k + (k & 1 ? 0.23 : -0.17))) / n, cam), 1)) return null;
          const tm = ta + (tb - ta) * 0.37;
          step(tm, cam);
          for (let k = 1; k <= 4; k++) {
            r.render(cam, Math.min(tb, tm + k / 60), 1 / 60, { skipPost: noop, jitterIdx: 0 });
            if (!shoot(r.cur, 1)) return null;
          }
          {
            const e = dev.createCommandEncoder();
            e.copyBufferToBuffer(out, 0, rd, 0, 16);
            dev.queue.submit([e.finish()]);
          }
          await rd.mapAsync(GPUMapMode.READ);
          const [cov, moved] = new Uint32Array(rd.getMappedRange().slice(0));
          rd.unmap();
          return { cov, still: moved <= Math.max(2, cov * 2e-5) };
        };
        let seen = 0;
        const mid = smp_[(i + j) >> 1],
          apart = (q) =>
            dot3(q.f, mid.f) < Math.cos(mid.c.fovY * 0.15) || len3(sub3(q.c.position, mid.c.position)) > 0.5;
        const views = [[(i + j) >> 1, n]];
        for (const at of [i, j]) if (apart(smp_[at])) views.push([at, 4]);
        for (const [at, k] of views) {
          const q = await look(smp_[at].c, k);
          if (!q || !q.still) return false;
          seen += q.cov;
        }
        return seen > 0;
      } catch {
        return false;
      }
    };
    for (const S of shots)
      for (const [c, m] of [...S.mods])
        if (c.named) {
          if (__flPlan) {
            m.holds = true;
            continue;
          }
          const z = S.smp.length - 1,
            h = z >> 1;
          m.holds = await holds(c, S.smp, 0, z);
          if (!m.holds) {
            const half =
              (c.moves || 0) < 2 &&
              S.b - S.a > 2 * (+K.least || 0.8) &&
              ((await holds(c, S.smp, 0, h)) || (await holds(c, S.smp, h, z)));
            if (!half) {
              c.moves = (c.moves || 0) + 1;
              S.mods.delete(c);
              (R.tried ||= []).push(`${S.id} ${c.name}: geometry moves`);
            }
          }
          lap('holds');
        }
    const fit = (smp_, i, j) => {
      let x0 = 1e9,
        y0 = 1e9,
        z0 = 1e9,
        x1 = -1e9,
        y1 = -1e9,
        z1 = -1e9,
        fx = 0,
        fy = 0,
        fz = 0,
        fov = 9;
      for (let k = i; k <= j; k++) {
        const s = smp_[k],
          p = s.c.position;
        fov = Math.min(fov, s.c.fovY);
        x0 = Math.min(x0, p[0]);
        x1 = Math.max(x1, p[0]);
        y0 = Math.min(y0, p[1]);
        y1 = Math.max(y1, p[1]);
        z0 = Math.min(z0, p[2]);
        z1 = Math.max(z1, p[2]);
        fx += s.f[0];
        fy += s.f[1];
        fz += s.f[2];
      }
      const ctr = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
        fw = nrm([fx, fy, fz]);
      let at = (i + j) >> 1,
        bd = 1e9;
      for (let k = i; k <= j; k++) {
        const d =
          len3(sub3(smp_[k].c.position, ctr)) +
          (1e-4 * Math.abs(k - (i + j) / 2)) / (j - i + 1) +
          0.01 * len3(sub3(smp_[k].f, fw));
        if (d < bd) {
          bd = d;
          at = k;
        }
      }
      const eye = smp_[at].c.position,
        ty = Math.tan(fov / 2);
      let mv = 0,
        cs = 1,
        far = 0;
      for (let k = i; k <= j; k++) {
        const o = sub3(smp_[k].c.position, eye),
          al = dot3(o, fw),
          d2 = dot3(o, o);
        mv = Math.max(mv, Math.sqrt(Math.max(0, d2 - al * al)) + Math.abs(al) * ty);
        far = Math.max(far, Math.sqrt(d2));
        cs = Math.min(cs, dot3(smp_[k].f, fw));
      }
      const dens = FH / (2 * ty);
      return { i, j, at, eye, fw, fov, dens, k: mv * dens, far, ang: Math.acos(clamp(cs, -1, 1)) };
    };
    const allow = (m) => (((+K.move || 24) * FH) / 972) * (0.8 + 0.5 * Math.min(m.blur, 6)) * (m.dn > 150 ? 1.5 : 1);
    const fits = (g, m) => g.k / Math.max(m.dn, 1) <= allow(m);
    const densOf = (b) =>
      (+K.res || 1) * (b < 1 ? 1.25 - 0.1 * b : b < 2 ? 1.15 - 0.15 * (b - 1) : Math.max(0.8, 1 - 0.04 * (b - 2)));
    const sharpOf = (b) => (b < 1.5 ? 1 : 0);
    const resOf = (ms) => densOf(Math.min(...ms.map((m) => m.blur)));
    const extent = (smp_, g, dists) => {
      const up = smp_[g.at].c.up || [0, 1, 0],
        V = mlook(g.eye, g.fw, up);
      let x0 = 1e9,
        x1 = -1e9,
        y0 = 1e9,
        y1 = -1e9;
      const stp = Math.max(1, (g.j - g.i) >> 4);
      for (let k = g.i; ; k = Math.min(g.j, k + stp)) {
        const s = smp_[k],
          rt = nrm(cross(s.f, s.c.up || [0, 1, 0])),
          u = cross(rt, s.f),
          ty = Math.tan(s.c.fovY / 2),
          tx = ty * ASP;
        for (const dist of dists)
          for (const sx of [-1, 1])
            for (const sy of [-1, 1]) {
              const p = [0, 1, 2].map((q) => s.c.position[q] + dist * (s.f[q] + sx * tx * rt[q] + sy * ty * u[q]));
              const vx = V[0] * p[0] + V[4] * p[1] + V[8] * p[2] + V[12],
                vy = V[1] * p[0] + V[5] * p[1] + V[9] * p[2] + V[13],
                vz = -(V[2] * p[0] + V[6] * p[1] + V[10] * p[2] + V[14]);
              if (vz < dist * 0.2) return null;
              x0 = Math.min(x0, vx / vz);
              x1 = Math.max(x1, vx / vz);
              y0 = Math.min(y0, vy / vz);
              y1 = Math.max(y1, vy / vz);
            }
        if (k === g.j) break;
      }
      const mx = (x1 - x0) * 0.015 + 4 / g.dens,
        my = (y1 - y0) * 0.015 + 4 / g.dens;
      return { V, x0: x0 - mx, x1: x1 + mx, y0: y0 - my, y1: y1 + my };
    };
    const weight = (g, S) => {
      const c = S.smp[g.at].c,
        w = 2 * (c.filmFocus > 0 ? c.filmFocus : len3(sub3(c.target, c.position))) * Math.tan(g.fov / 2) * ASP;
      return clamp(Math.pow(6 / Math.max(w, 0.5), 0.6), 0.7, 2);
    };
    const plans = [];
    for (const S of shots) {
      const ms = [...S.mods.values()].sort((x, y) => x.dn - y.dn);
      if (!ms.length) {
        (R.tried ||= []).push(S.id + ': no scenery to keep');
        continue;
      }
      const dl =
        Math.max(drift(S.light[0], S.light[1]), drift(S.light[1], S.light[2]), drift(S.light[0], S.light[2])) / 0.7;
      const span = dl > 0.06 ? Math.max(1, ((S.smp.length - 1) * 0.06) / dl) : Infinity;
      const N = S.smp.length,
        dt = (S.smp[N - 1].t - S.smp[0].t) / (N - 1),
        least = Math.max(2, Math.ceil((+K.least || 0.8) / dt));
      let best = null;
      for (const ref of ms) {
        const ok = (i, j) => {
          if (j - i > span) return false;
          const g = fit(S.smp, i, j);
          return fits(g, ref) && g.ang < g.fov * ASP * 0.35;
        };
        const runs = [];
        let i = 0;
        while (i < N - 1) {
          let j = i + 1;
          if (!ok(i, j)) {
            i++;
            continue;
          }
          while (j < N - 1 && ok(i, j + 1)) j++;
          if (j - i >= least || (i === 0 && j === N - 1)) runs.push([i, j]);
          i = j;
        }
        if (!runs.length) continue;
        const spans = [];
        for (const q of runs) {
          const l = spans[spans.length - 1];
          if (l && l.j === q[0]) {
            l.j = q[1];
            l.n++;
          } else spans.push({ i: q[0], j: q[1], n: 1 });
        }
        const out = [];
        for (const sp of spans) {
          let cutp = null;
          for (let n = sp.n; n <= sp.n + 2 && !cutp; n++) {
            const c = Array.from({ length: n + 1 }, (_, q) => sp.i + Math.round(((sp.j - sp.i) * q) / n));
            if (c.every((v, q) => !q || ok(c[q - 1], v))) cutp = c;
          }
          const list = cutp
            ? cutp.slice(1).map((v, q) => [cutp[q], v])
            : runs.filter((q) => q[0] >= sp.i && q[1] <= sp.j);
          for (const [a, b] of list) {
            const g = fit(S.smp, a, b),
              inc = ms.filter((m) => fits(g, m));
            if (!inc.length) continue;
            const ex = extent(S.smp, g, [Math.max(2, Math.min(...inc.map((m) => m.dn)) * 0.8), 20000]);
            if (!ex) continue;
            const res = resOf(inc);
            let k = g.dens * res;
            k = Math.min(
              k,
              4096 / (ex.x1 - ex.x0),
              4096 / (ex.y1 - ex.y0),
              Math.sqrt((4 * FW * FH) / ((ex.x1 - ex.x0) * (ex.y1 - ex.y0))),
            );
            const w = Math.ceil(((ex.x1 - ex.x0) * k) / 8) * 8,
              h = Math.ceil(((ex.y1 - ex.y0) * k) / 8) * 8;
            const fill = clamp(
              1 / Math.max(1, ((ex.x1 - ex.x0) * (ex.y1 - ex.y0) * g.dens * g.dens) / (FW * FH)),
              0.6,
              1,
            );
            const rows =
              fill *
              clamp(inc.reduce((s, m) => s + m.cov, 0) * 1.15 + 0.08, 0.15, 1.1) *
              (g.k / Math.max(Math.min(...inc.map((q) => q.dn)), 1) > 6 ? 1.15 : 1);
            const dur = (b - a) * dt,
              val = dur * weight(g, S) * inc.reduce((s, m) => s + Math.min(m.cov, 0.5) + 0.05, 0);
            out.push({
              ...g,
              ...ex,
              S,
              inc,
              w,
              h,
              res: k / g.dens,
              dur,
              val,
              bytes: w * h * rows * BPT,
              moving: dl > 0.01,
            });
          }
        }
        const val = out.reduce((s, v) => s + v.val, 0),
          bytes = out.reduce((s, v) => s + v.bytes, 0);
        const merit = val / Math.pow(Math.max(bytes, BUDGET * 0.25) / BUDGET, 0.6);
        if (out.length && (!best || merit > best.merit)) best = { merit, out };
      }
      if (best) plans.push(...best.out);
      else (R.tried ||= []).push(S.id + ': camera or light moves too much');
    }
    plans.sort((x, y) => y.val / Math.sqrt(y.bytes) - x.val / Math.sqrt(x.bytes));
    lap('plan');
    if (__b1) plans.sort((x, y) => __b1r(x) - __b1r(y));
    const NU = 140;
    const U = new Float32Array(NU);
    let marking = false;
    const lobe = (s) =>
      s <= 0 ? [0, 0.5, 0] : s <= 1 ? [s, 0.5, 0.25] : [1, 0.5 + 0.7 * (s - 1), 0.25 + 0.75 * (s - 1)];
    const setU = (buf, G, f, w, h, inv, toV, toP) => {
      let n = 0;
      const put = (v) => {
        U.set(mmul(v.VP, inv), n * 20);
        U.set(v.s, n * 20 + 16);
        n++;
      };
      if (G.fix.length)
        for (const x of G.fix)
          if (f.time >= x.t0 && f.time < x.t1) {
            put(x);
            break;
          }
      const m0 = n;
      for (const v of G.views) put(v);
      U.set(toV, 80);
      U.set(toP, 96);
      const [a, kk, ex] = lobe(G.force ?? (K.sharp >= 0 ? +K.sharp : G.sharp));
      U.set(
        [
          w,
          h,
          1 / w,
          1 / h,
          G.tol,
          1.5,
          n,
          marking ? 100 + G.reach : K.debug > 0 ? -G.reach : G.reach,
          ...G.spare,
          a,
          m0,
          kk,
          ex,
          ...G.q,
          ...G.pal,
        ],
        112,
      );
      dev.queue.writeBuffer(buf, 0, U);
    };
    const ubs = [];
    const ubAt = (i) => (ubs[i] ||= ubuf(NU * 4));
    const setAll = (L, f, w, h) => {
      const inv = minv(f.viewProj),
        toV = mmul(f.viewProjNJ, inv),
        toP = mmul(f.prevViewProjNJ || f.viewProjNJ, inv);
      L.groups.forEach((G, i) => setU(ubAt(i), G, f, w, h, inv, toV, toP));
    };
    const groupFor = (L, buf) =>
      dev.createBindGroup({
        layout: GL,
        entries: [buf, L.tab, L.store].map((buffer, binding) => ({ binding, resource: { buffer } })),
      });
    const SB = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    const TILE = 64 * BPT;
    const hidden = (A, Z, o) => Z[o + 3] > 0.9 && A[o + 4] > Z[o + 5] * 1.02;
    const tmpU = (data) => {
      const b = ubuf(Math.ceil(data.byteLength / 16) * 16);
      dev.queue.writeBuffer(b, 0, data);
      return b;
    };
    const fetch = async (b, n, e = dev.createCommandEncoder()) => {
      const rd = dev.createBuffer({ size: n, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      e.copyBufferToBuffer(b, 0, rd, 0, n);
      dev.queue.submit([e.finish()]);
      await rd.mapAsync(GPUMapMode.READ);
      const a = new Uint32Array(rd.getMappedRange().slice(0));
      rd.unmap();
      rd.destroy();
      return a;
    };
    const pool = [];
    const lend = (w, h) => {
      let T = pool.find((t) => !t.busy && t.w === w && t.h === h);
      if (!T) {
        T = target(w, h);
        T.kill = T.free;
        T.free = () => {
          T.busy = false;
        };
        pool.push(T);
        let px = pool.reduce((s, t) => s + t.w * t.h, 0);
        for (let i = 0; i < pool.length && px > 8e6; i++)
          if (!pool[i].busy && pool[i] !== T) {
            px -= pool[i].w * pool[i].h;
            pool[i].kill();
            pool.splice(i--, 1);
          }
      }
      T.busy = true;
      return T;
    };
    const frameFor = (f, eye, V, P, fw, cam) => {
      const VP = mmul(P, V),
        F32 = (a) => Float32Array.from(a),
        VP32 = F32(VP),
        P32 = F32(P);
      return {
        ...f,
        cam,
        view: F32(V),
        proj: P32,
        projNJ: P32,
        viewProj: VP32,
        viewProjNJ: VP32,
        invViewProj: F32(minv(VP)),
        prevViewProjNJ: VP32,
        fwd: fw,
      };
    };
    const realFrame = (f, q) => {
      const c = q.c,
        fw = nrm(sub3(c.target, c.position)),
        ty = Math.tan(c.fovY / 2),
        tx = ty * ASP;
      return frameFor(f, c.position, mlook(c.position, fw, c.up || [0, 1, 0]), mproj(-tx, tx, -ty, ty, NEAR), fw, {
        ...c,
        position: [c.position[0] + 2e-7, c.position[1], c.position[2]],
      });
    };
    const choose = (c, g, how) => {
      if (c.H?.select) c.H.select(g, how);
      else for (const h of helpers) h.update(g);
      c.m.update?.(g);
    };
    const spread = (v) => {
      if (v.spread) return v.spread;
      const S = v.S.smp,
        n = clamp(Math.ceil((v.ang * 2) / (v.fov * 0.5)) + 2, 2, 5),
        out = [];
      for (let i = 0; i < n; i++) {
        const k = Math.round(v.i + ((v.j - v.i) * i) / (n - 1));
        if (k !== v.at) out.push(S[k]);
      }
      return (v.spread = out);
    };
    const weightOf = (l) => {
      let n = 0;
      for (const d of l) n += d.n * d.c;
      return n;
    };
    const follows = (c, f) => {
      if (c.follows !== undefined) return c.follows;
      if (c.H?.steady || c.H?.select) return (c.follows = true);
      try {
        const cam = f.cam,
          fw = nrm(sub3(cam.target, cam.position)),
          V = mlook(cam.position, fw, cam.up || [0, 1, 0]),
          ty = Math.tan(cam.fovY / 2),
          tx = ty * ASP;
        const at = (k, e) => {
          choose(
            c,
            frameFor(f, cam.position, V, mproj(-tx * k, tx * k, -ty * k, ty * k, NEAR), fw, {
              ...cam,
              position: [cam.position[0] + e, cam.position[1], cam.position[2]],
            }),
            { bake: true, views: [] },
          );
          return grab(c, f).list;
        };
        const a = weightOf(at(0.6, 3e-7)),
          b = weightOf(at(1.6, 4e-7));
        c.follows = b > a * 1.02 || (!a && !b);
      } catch {
        c.follows = false;
      }
      choose(c, f, { bake: false, done: true });
      return c.follows;
    };
    const howOf = (v, more) => ({
      bake: true,
      views: (v.cams ||= spread(v)
        .concat(v.S.smp[v.at])
        .map((q) => ({ position: q.c.position, target: q.c.target, fovY: q.c.fovY, time: q.t }))),
      ...more,
    });
    const stage = (v, inc, eye, V, ex, q, f = step(q.t, q.c)) => {
      const keepF = r.frameData.slice(),
        snapU = new Map(inc.map((m) => [m, [...m.c.ubufs].map((b) => b.f.slice())]));
      const VP32 = Float32Array.from(mmul(mproj(ex.x0, ex.x1, ex.y0, ex.y1, NEAR), V));
      const g = {
        ...f,
        cam: { ...f.cam, position: [eye[0] + 1e-7, eye[1], eye[2]] },
        viewProj: VP32,
        viewProjNJ: VP32,
      };
      const lists = new Map();
      let g2 = null;
      for (const m of inc) {
        if (m.c.lod) {
          if (!g2) {
            const dist = len3(sub3(f.cam.target, f.cam.position)) || 10;
            g2 = frameFor(f, eye, V, mproj(ex.x0, ex.x1, ex.y0, ex.y1, NEAR), v.fw, {
              ...g.cam,
              target: [0, 1, 2].map((i) => eye[i] + v.fw[i] * dist),
            });
          }
          choose(m.c, g2, howOf(v));
          const rec = grab(m.c, g2);
          if (!accept(m.c, rec)) {
            choose(m.c, f, { bake: false, done: true });
            throw new Error(m.c.name + ': ' + m.c.bad);
          }
          lists.set(m, mine(rec.list));
          continue;
        }
        m.c.m.update?.(g);
        const rec = grab(m.c, g);
        if (!accept(m.c, rec)) throw new Error(m.c.name + ': ' + m.c.bad);
        lists.set(m, mine(rec.list));
      }
      const fill = (G, p, T, box) => {
        const ms = G.inc.filter((m) => m.fill);
        if (!ms.length) return;
        const over = (enc, ls) => {
          const ps = enc.beginRenderPass({
            colorAttachments: [0, 1, 2].map((i) => ({
              view: T.v[i],
              loadOp: 'load',
              storeOp: i === 1 ? 'discard' : 'store',
            })),
            depthStencilAttachment: { view: T.v[3], depthLoadOp: 'load', depthStoreOp: 'store' },
          });
          ps.setBindGroup(0, r.frameBG);
          if (box) ps.setScissorRect(...box);
          for (const l of ls) replay(ps, l);
          ps.end();
          dev.queue.submit([enc.finish()]);
        };
        const kept = ms.filter((m) => m.snaps),
          live = ms.filter((m) => !m.snaps);
        if (kept.length)
          over(
            dev.createCommandEncoder(),
            kept.flatMap((m) => m.snaps),
          );
        if (!live.length) return;
        for (const q2 of spread(v)) {
          const g3 = realFrame(f, q2);
          over(
            dev.createCommandEncoder(),
            live.map((m) => {
              choose(m.c, g3, howOf(v, { fill: true }));
              return mine(grab(m.c, g3).list);
            }),
          );
        }
        for (const m of live) choose(m.c, g2, howOf(v));
      };
      return {
        f,
        keepF,
        snapU,
        draw(G, p, box) {
          r.frameData.set(keepF);
          const P = mproj(p.ex.x0, p.ex.x1, p.ex.y0, p.ex.y1, NEAR);
          const T = lend(p.w, p.h),
            VP = aim(p.V, P, eye, v.fw, p.w, p.h, v.dens);
          const enc = dev.createCommandEncoder(),
            ps = pass(enc, T);
          if (box) ps.setScissorRect(...box);
          for (const m of G.inc) replay(ps, lists.get(m));
          ps.end();
          dev.queue.submit([enc.finish()]);
          if (g2) fill(G, p, T, box);
          return { T, VP };
        },
        end() {
          for (const m of inc) {
            if (m.c.lod) choose(m.c, f, { bake: false, done: true });
            else m.c.m.update?.(f);
          }
          r.frameData.set(keepF);
          dev.queue.writeBuffer(r.frameBuf, 0, r.frameData);
        },
      };
    };
    const bgOf = (pipe, res) =>
      dev.createBindGroup({
        layout: pipe.getBindGroupLayout(0),
        entries: res.map((resource, binding) => ({
          binding,
          resource: resource instanceof GPUBuffer ? { buffer: resource } : resource,
        })),
      });
    const enc1 = (enc, pipe, res, x, y) => {
      const c = enc.beginComputePass();
      c.setPipeline(pipe);
      c.setBindGroup(0, bgOf(pipe, res));
      c.dispatchWorkgroups(x, y);
      c.end();
      return enc;
    };
    const run = (pipe, res, x, y) => dev.queue.submit([enc1(dev.createCommandEncoder(), pipe, res, x, y).finish()]);
    const ask = async (pipe, res, n, x, y) => {
      const out = dev.createBuffer({ size: n, usage: SB });
      const M = await fetch(out, n, enc1(dev.createCommandEncoder(), pipe, res(out), x, y));
      out.destroy();
      return M;
    };
    const tiles = (pipe, res, p) => ask(pipe, (out) => [...res, out], p.tx * p.ty * 4, p.tx, p.ty);
    const ownG = Array.from({ length: 8 }, (_, i) =>
      dev.createBindGroup({
        layout: OL,
        entries: [{ binding: 0, resource: { buffer: tmpU(new Float32Array([i + 1, 0, 0, 0])) } }],
      }),
    );
    const deep = (p, l) => replay(p, l, ownSwap, ownG[0]);
    const occIn = (B, q, f) => {
      const Z = occSeen.get(q.t);
      if (Z) return () => Z;
      const i = B.occ(f);
      return (A) => {
        occSeen.set(q.t, A[i]);
        return A[i];
      };
    };
    const dropSnaps = (m, more = []) => {
      for (const x of (m.snaps || []).flat().concat(more)) if (x.own) x.ib.destroy();
      m.snaps = null;
    };
    const snapList = (m, l) => {
      const enc = dev.createCommandEncoder(),
        out = [];
      for (const d of l) {
        if (!d.n) continue;
        const es = d.ibf === 'uint16' ? 2 : 4,
          o = (d.ibo || 0) + d.f0 * es,
          a = o & ~3,
          len = Math.ceil((o - a + d.n * es) / 4) * 4;
        const ok = d.ix && d.c === 1 && !d.i0 && a + len <= d.ib.size && (m.snapB = (m.snapB || 0) + len) <= 160e6;
        if (ok && !IW.n(d.ib)) {
          out.push({ ...d, own: false });
          continue;
        }
        const cpu = ok && !(d.ib.usage & 4) ? IW.keep(d.ib) : null;
        if (!ok || (!(d.ib.usage & 4) && !(cpu && cpu.end >= a + len))) {
          dropSnaps(m, out);
          return;
        }
        const b = dev.createBuffer({
          size: len,
          usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
          label: 'spstillSnap',
        });
        if (cpu) dev.queue.writeBuffer(b, 0, cpu.u, a, len);
        else enc.copyBufferToBuffer(d.ib, a, b, 0, len);
        out.push({ ...d, ib: b, ibo: 0, ibs: undefined, f0: (o - a) / es, own: true });
      }
      dev.queue.submit([enc.finish()]);
      m.snaps.push(out);
    };
    const seen = async (v, groups, meanwhile) => {
      const pts = groups.map(() => []),
        BX = PW / 4,
        BY = PH / 4;
      const dn = Math.min(...groups.flat().map((m) => m.dn)),
        travel = v.k / Math.max(dn, 1) + (v.ang * v.dens) / 8;
      const n = v.k < 1 && v.ang * v.dens < 4 ? 2 : clamp(Math.ceil(travel / 6) + 2, 3, 6);
      const pend = [];
      for (let s = 0; s < n; s++) {
        const k = Math.round(v.i + ((v.j - v.i) * s) / (n - 1)),
          q = v.S.smp[k],
          f = occSeen.has(q.t) ? step(q.t, q.c) : stepO(q.t, q.c);
        const inv = minv(f.viewProj);
        const lists = groups.map((G) => G.map((m) => mine(grab(m.c, f).list)));
        if (s === 0 || s === n - 1 || (n > 4 && s === n >> 1))
          groups.forEach((G, gi) =>
            G.forEach((m, mi) => {
              if (m.fill && m.snaps) snapList(m, lists[gi][mi]);
            }),
          );
        const B = batch(groups.length + 2),
          zf = occIn(B, q, f);
        const ji = groups.length > 1 ? B.draw((p) => lists.forEach((l) => l.forEach((x) => deep(p, x)))) : -1;
        const gi = lists.map((l) => B.draw((p) => l.forEach((x) => deep(p, x))));
        pend.push(B.read().then((A) => take(inv, [zf(A), ji < 0 ? null : A[ji], ...gi.map((i) => A[i])])));
      }
      meanwhile?.();
      await Promise.all(pend);
      return pts;
      function take(inv, [Z, J, ...A]) {
        A.forEach((a, i) => {
          const out = pts[i];
          for (let y = 0; y < BY; y++)
            for (let x = 0; x < BX; x++) {
              const o = (y * BX + x) * 8;
              if (!(a[o + 3] > 0)) continue;
              if (Z[o + 3] > 0.99 && a[o + 4] > Z[o + 5] * 1.03) continue;
              if (J && J[o + 3] > 0.99 && a[o + 4] > J[o + 5] * 1.03) continue;
              const cx = ((x + 0.5) / BX) * 2 - 1,
                cy = 1 - ((y + 0.5) / BY) * 2;
              for (let e = 0; e < 2; e++) {
                const d = a[o + 4 + e];
                if (e && d < a[o + 4] * 1.1) break;
                const cz = NEAR / d,
                  iw = 1 / (inv[3] * cx + inv[7] * cy + inv[11] * cz + inv[15]);
                out.push(
                  (inv[0] * cx + inv[4] * cy + inv[8] * cz + inv[12]) * iw,
                  (inv[1] * cx + inv[5] * cy + inv[9] * cz + inv[13]) * iw,
                  (inv[2] * cx + inv[6] * cy + inv[10] * cz + inv[14]) * iw,
                );
              }
            }
        });
      }
    };
    const maskOf = (pts, VP, p, grow) => {
      const M = new Uint8Array(p.tx * p.ty);
      for (let i = 0; i < pts.length; i += 3) {
        const x = pts[i],
          y = pts[i + 1],
          z = pts[i + 2],
          w = VP[3] * x + VP[7] * y + VP[11] * z + VP[15];
        if (w <= 0) continue;
        const tx = Math.floor((((VP[0] * x + VP[4] * y + VP[8] * z + VP[12]) / w) * 0.5 + 0.5) * p.tx),
          ty = Math.floor((0.5 - ((VP[1] * x + VP[5] * y + VP[9] * z + VP[13]) / w) * 0.5) * p.ty);
        if (tx >= 0 && ty >= 0 && tx < p.tx && ty < p.ty) M[ty * p.tx + tx] = 1;
      }
      const T1 = new Uint8Array(M.length),
        T2 = new Uint8Array(M.length);
      for (let y = 0; y < p.ty; y++) {
        let last = -1e9;
        for (let x = 0; x < p.tx; x++) {
          if (M[y * p.tx + x]) last = x;
          if (x - last <= grow) T1[y * p.tx + x] = 1;
        }
        last = 1e9;
        for (let x = p.tx - 1; x >= 0; x--) {
          if (M[y * p.tx + x]) last = x;
          if (last - x <= grow) T1[y * p.tx + x] = 1;
        }
      }
      for (let x = 0; x < p.tx; x++) {
        let last = -1e9;
        for (let y = 0; y < p.ty; y++) {
          if (T1[y * p.tx + x]) last = y;
          if (y - last <= grow) T2[y * p.tx + x] = 1;
        }
        last = 1e9;
        for (let y = p.ty - 1; y >= 0; y--) {
          if (T1[y * p.tx + x]) last = y;
          if (last - y <= grow) T2[y * p.tx + x] = 1;
        }
      }
      return T2;
    };
    const casAt = (t, d0, d1) => {
      if (typeof r.computeCascades !== 'function') return '';
      let c = null;
      try {
        const cam = camAt(t);
        r.setupFrame(cam, t, 1 / 60, 0);
        c = r.cascades || r.computeCascades(cam, ASP);
      } catch {
        c = null;
      }
      if (!c?.mats || !c.splits) return '';
      let key = '',
        prev = 0;
      for (let i = 0; i < c.mats.length; i++) {
        const far = c.splits[i];
        if (far > d0 && prev * 0.88 < d1) {
          const M = c.mats[i];
          key += M[12].toFixed(4) + ',' + M[13].toFixed(4) + ',' + M[14].toFixed(4) + ',' + (+far).toFixed(1) + ';';
        }
        prev = far;
      }
      return key;
    };
    const spansOf = (v, inc) => {
      const d0 = Math.min(...inc.map((m) => m.d0 ?? m.dn)),
        d1 = Math.max(...inc.map((m) => m.df)),
        smp_ = v.S.smp;
      const ta = smp_[v.i].t,
        tb = smp_[v.j].t,
        tm = smp_[v.at].t,
        len = tb - ta;
      if (!(len > 0)) return [];
      const moment = (t) => ({ t, c: camAt(t) });
      const n = clamp(Math.ceil(len * 60), 2, 600),
        dt = len / n;
      let out = [],
        cur = null;
      for (let k = 0; k <= n; k++) {
        const t = k === n ? tb : ta + k * dt,
          key = v.moving ? Math.min(3, Math.floor((k / (n + 1)) * 4)) : casAt(t, d0, d1);
        if (!cur || cur.key !== key) out.push((cur = { key, a: t, b: t, parts: null }));
        else cur.b = t;
      }
      if (out.length < 2) return [];
      out.forEach((s) => (s.parts = [{ a: s.a, b: s.b }]));
      const dur = (s) => s.b - s.a + dt,
        has = (s) => tm >= s.a - dt / 2 && tm <= s.b + dt / 2;
      const join = (i, j) => {
        const x = out[Math.min(i, j)],
          y = out[Math.max(i, j)];
        x.b = y.b;
        x.parts.push(...y.parts);
        out.splice(Math.max(i, j), 1);
      };
      if (out.length > 24) {
        out = [];
        for (let k = 0; k < 5; k++) {
          const a = ta + (len * k) / 5,
            b = ta + (len * (k + 1)) / 5 - dt;
          out.push({ a, b, parts: [{ a, b }] });
        }
      }
      for (;;) {
        if (out.length < 2) break;
        let w = -1,
          wd = 1e9;
        out.forEach((s, i) => {
          if (has(s)) return;
          const edge = i === 0 || i === out.length - 1,
            d = dur(s) + (edge ? 0.25 : 0);
          if (d < wd) {
            wd = d;
            w = i;
          }
        });
        if (w < 0 || (wd >= 0.3 && out.length <= 5)) break;
        const o = w === 0 ? 1 : w === out.length - 1 ? w - 1 : dur(out[w - 1]) < dur(out[w + 1]) ? w - 1 : w + 1;
        join(w, o);
      }
      return out
        .map((s, i) => ({ s, i }))
        .filter(({ s }) => !has(s))
        .map(({ s, i }) => {
          let p = s.parts[0];
          for (const q of s.parts) if (q.b - q.a > p.b - p.a) p = q;
          return {
            q: moment((p.a + p.b) / 2),
            t0: i === 0 ? -1e9 : (out[i - 1].b + s.a) / 2,
            t1: i === out.length - 1 ? 1e9 : (s.b + out[i + 1].a) / 2,
            edge: i === 0 ? -1 : i === out.length - 1 ? 1 : 0,
          };
        });
    };
    let wideSeen = false,
      grew = false;
    const eBase = Math.floor(Math.log2(1 / exposure)) - 10;
    const census = async (G, T) => {
      const C = await ask(cenP, (out) => [T.v[2], T.v[3], out, T.v[0]], 4352, Math.ceil(T.w / 24), Math.ceil(T.h / 24));
      let tot = 0;
      for (let i = 0; i < 64; i++) tot += C[1024 + i];
      let eb = eBase;
      if (tot > 0) {
        let s = 0,
          top = 0;
        for (let i = 0; i < 64; i++) {
          s += C[1024 + i];
          if (s >= tot * 0.9995) {
            top = i - 32;
            break;
          }
        }
        eb = top - 12;
      }
      const cls = [];
      for (let i = 0; i < 1021; i++) if (C[i]) cls.push([C[i], i / 20]);
      cls.sort((a, b) => b[0] - a[0]);
      const all = cls.reduce((s, c) => s + c[0], 0),
        lostC = cls.slice(8).reduce((s, c) => s + c[0], 0);
      const wide = all > 0 && (lostC > all * 0.02 || C[1021] > all * 0.002);
      if (wide && K.wide > 0 && !wideSeen) {
        wideSeen = true;
        grew = true;
      }
      G.wide = (wide && K.wide > 0) || K.wide > 1;
      G.many = !G.wide && all > 0 && lostC > all * 0.02;
      const pal = cls.slice(0, 8).map((c) => c[1]);
      G.ncls = Math.max(1, pal.length);
      while (pal.length < 8) pal.push(pal[0] || 0);
      G.pal = pal;
      G.spare[3] = pal[0];
      const F = new Float32Array(new Uint32Array([C[1022], ~C[1023] >>> 0]).buffer);
      let hi = F[0] > 0 ? Math.log2(F[0]) + 0.3 : 0,
        lo = F[0] > 0 ? Math.log2(F[1]) - 0.5 : -16;
      if (hi - lo < 4) lo = hi - 4;
      G.q = [lo, 2046 / (hi - lo), eb, G.wide ? 1 : 0];
    };
    const bake = async (v, inc, room) => {
      const smp_ = v.S.smp,
        dn = Math.min(...inc.map((m) => m.dn));
      const sets =
        K.layers > 0 && inc.length > 1
          ? inc
              .slice(0, 6)
              .map((m) => [m])
              .concat(inc.length > 6 ? [inc.slice(6)] : [])
          : [inc];
      const eyes = [v.at];
      const par = v.k / Math.max(dn, 1);
      if (par > 6 && K.views > 1) {
        let A = v.i,
          B = v.j,
          best = -1;
        const idx = [];
        for (let k = v.i; k <= v.j; k += Math.max(1, (v.j - v.i) >> 4)) idx.push(k);
        idx.push(v.j);
        for (const a of idx)
          for (const b of idx) {
            const d = len3(sub3(smp_[a].c.position, smp_[b].c.position));
            if (d > best) {
              best = d;
              A = a;
              B = b;
            }
          }
        for (const e of [A, B])
          if (
            e !== v.at &&
            eyes.length < Math.min(3, K.views) &&
            (len3(sub3(smp_[e].c.position, v.eye)) * v.dens) / dn > 3
          )
            eyes.push(e);
      }
      let spans = [];
      for (const m of inc)
        if (m.c.lod) {
          if (m.c.follows === undefined) follows(m.c, step(smp_[v.at].t, smp_[v.at].c));
          m.fill = !m.c.follows;
          m.snaps = m.fill ? [] : null;
          m.snapB = 0;
          if (m.fill && !m.c.kept) {
            m.c.kept = true;
            const q0 = smp_[v.at],
              q1 = smp_[v.at === v.i ? v.j : v.i];
            for (const d of mine(grab(m.c, step(q0.t, q0.c)).list))
              if (d.ix && !(d.ib.usage & 4) && IW.n(d.ib) > 1 && IW.keep(d.ib)) step(q1.t, q1.c);
          }
          m.lite =
            m.c.H?.draw && !m.c.part && !v.__q?.noLite?.includes(m.c.name)
              ? { scale: +m.c.H.scale || 2, blur: m.blur }
              : null;
        }
      const pts = await seen(v, sets, () => {
        spans = K.fix > 0 ? spansOf(v, inc) : [];
      });
      lap('seen');
      const exs = eyes.map((e, n) => {
        const eye = smp_[e].c.position,
          ex = n ? extent(smp_, { ...v, eye, at: e }, [Math.max(2, dn * 0.8), 20000]) || v : v;
        return { e, eye, ex };
      });
      const groups = sets.map((G, gi) => {
        const d = Math.min(...G.map((m) => m.dn)),
          blur = Math.min(...G.map((m) => m.blur));
        const res = Math.min(v.res, densOf(blur) * (v.scale || 1)) * (v.boost?.get(G[0]) || 1);
        const plan = exs.map(({ e, eye, ex }, n) => {
          const W_ = ex.x1 - ex.x0,
            H_ = ex.y1 - ex.y0;
          const k = Math.min(v.dens * res * (n ? +K.side || 0.7 : 1), 4096 / W_, 4096 / H_);
          const w = Math.ceil((W_ * k) / 8) * 8,
            h = Math.ceil((H_ * k) / 8) * 8;
          return { e, eye, V: ex.V, ex, w, h, tx: w / 8, ty: h / 8 };
        });
        return {
          inc: G,
          gi,
          d,
          blur,
          res,
          plan,
          views: [],
          fix: [],
          sharp: sharpOf(blur),
          tol: d > 150 ? 0.012 : 0.02,
          reach: clamp(v.k / Math.max(d, 1) / 8, 1, 3),
          spare: [...(G[G.length - 1].avg || [0.2, 0.2, 0.25]), 0],
        };
      });
      const ntab = groups.reduce(
        (s, G) => s + G.plan.reduce((t, p) => t + p.tx * p.ty, 0) + spans.length * G.plan[0].tx * G.plan[0].ty,
        0,
      );
      const tab = new Uint32Array(ntab),
        tabB = dev.createBuffer({ size: ntab * 4, usage: SB, label: 'spstillTab' });
      const cap = Math.max(
        64,
        Math.min(
          Math.floor(dev.limits.maxStorageBufferBindingSize / TILE),
          Math.floor(room / TILE),
          Math.floor(
            Math.max(...groups.map((G) => G.plan[0].tx * G.plan[0].ty)) *
              (1 + 0.7 * (sets.length - 1)) *
              (eyes.length > 1 ? 1.6 : 1.3) *
              (K.wide > 1 || wideSeen ? 2 : 1),
          ) + 16,
        ),
      );
      const scratch = dev.createBuffer({ size: cap * TILE, usage: SB, label: 'spstillScratch' });
      let slots = 0,
        off = 0,
        first = null,
        over = false;
      const store_ = (G, p, T, VP, jobs) => {
        const nt = p.tx * p.ty;
        dev.queue.writeBuffer(tabB, off * 4, tab, off, nt);
        const jb = dev.createBuffer({ size: jobs.length * 4, usage: SB });
        dev.queue.writeBuffer(jb, 0, Uint32Array.from(jobs));
        const across = Math.min(jobs.length, 4096),
          u = new ArrayBuffer(64);
        new Uint32Array(u, 0, 4).set([slots, jobs.length, across, G.ncls]);
        new Float32Array(u, 16).set([...G.q, ...G.pal]);
        run(packP, [T.v[0], T.v[2], T.v[3], jb, scratch, tmpU(u)], across, Math.ceil(jobs.length / across));
        const o = { eye: p.eye, VP, s: [p.w, p.h, off, p.tx], tiles: jobs.length * (G.wide ? 2 : 1), slot: slots };
        if (!G.views.length) {
          let x0 = 1e9,
            y0 = 1e9,
            x1 = 0,
            y1 = 0;
          for (const j of jobs) {
            const x = j & 0xffff,
              y = j >>> 16;
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
          o.box = [x0 * 8, y0 * 8, (x1 - x0 + 1) * 8, (y1 - y0 + 1) * 8];
        }
        slots += o.tiles;
        off += nt;
        return o;
      };
      const collect = (keep, p, strict, G) => {
        const jobs = [],
          k = G.wide ? 2 : 1;
        for (let i = 0; i < keep.length; i++)
          if (keep[i]) {
            if (slots + (jobs.length + 1) * k > cap) {
              if (strict) over = true;
              break;
            }
            tab[off + i] = slots + jobs.length * k + 1;
            jobs.push((i % p.tx) | (((i / p.tx) | 0) << 16));
          }
        return jobs;
      };
      try {
        for (let n = 0; n < eyes.length; n++) {
          const live = groups.filter((G) => !n || (G.views.length && v.k / Math.max(G.d, 1) > 6));
          if (!live.length) break;
          const D = stage(
            v,
            live.flatMap((G) => G.inc),
            exs[n].eye,
            exs[n].ex.V,
            exs[n].ex,
            smp_[v.at],
            n && r.cur === first.f ? first.f : undefined,
          );
          if (!n) first = D;
          const drawn = live.map((G) => D.draw(G, G.plan[n]));
          D.end();
          try {
            const Ms = await Promise.all(
              live.map(async (G, li) => {
                const p = G.plan[n],
                  { T, VP } = drawn[li];
                const mu = new Float32Array(48),
                  inv = minv(VP);
                G.views.forEach((o, i) => {
                  mu.set(mmul(o.VP, inv), i * 20);
                  mu.set(o.s, i * 20 + 16);
                });
                mu.set([p.tx, p.ty, G.views.length, G.tol * 0.9, ...(G.q || [0, 0, 0, 0])], 40);
                if (!n)
                  return (await Promise.all([tiles(markP, [T.v[3], tmpU(mu), tabB, scratch], p), census(G, T)]))[0];
                return tiles(markP, [T.v[3], tmpU(mu), tabB, scratch], p);
              }),
            );
            live.forEach((G, li) => {
              const p = G.plan[n],
                { T, VP } = drawn[li],
                M = Ms[li],
                nt = p.tx * p.ty;
              if (G.many) {
                R.tried.push(`${v.S.id} ${G.inc[0].c.name}: too many surface classes`);
                return;
              }
              const grow =
                Math.ceil(((p.w / (p.ex.x1 - p.ex.x0)) * (2 * Math.tan(v.fov / 2))) / (PH / 4) / 8) +
                2 +
                Math.min(6, Math.ceil(par / 7 / 8));
              const vis = pts[G.gi].length > 30 ? maskOf(pts[G.gi], VP, p, grow) : null;
              const keep = new Uint8Array(nt);
              for (let y = 0; y < p.ty; y++)
                for (let x = 0; x < p.tx; x++) {
                  const i = y * p.tx + x,
                    cnt = M[i] & 255;
                  if (cnt < (n ? 3 : 1) || (vis && !vis[i])) continue;
                  keep[i] = 1;
                  if (n)
                    for (let dy = -1; dy <= 1; dy++)
                      for (let dx = -1; dx <= 1; dx++) {
                        const X = x + dx,
                          Y = y + dy;
                        if (X >= 0 && Y >= 0 && X < p.tx && Y < p.ty && M[Y * p.tx + X] & 255) keep[Y * p.tx + X] = 1;
                      }
                }
              const jobs = collect(keep, p, true, G);
              if (jobs.length) G.views.push(store_(G, p, T, VP, jobs));
            });
          } finally {
            drawn.forEach((d) => d.T.free());
          }
          if (over || (!n && !slots)) break;
        }
        if (over && grew) {
          grew = false;
          tabB.destroy();
          return { again: true };
        }
        grew = false;
        if (over || !slots) {
          tabB.destroy();
          return over ? { over: true } : null;
        }
        lap('bake');
        const reachZ = r.cascades?.splits ? Math.max(...r.cascades.splits) : Infinity;
        for (const sp of spans) {
          const live = groups.filter(
            (G) => G.views.length && (v.moving || Math.min(...G.inc.map((m) => m.d0 ?? m.dn)) < reachZ),
          );
          if (!live.length) break;
          const D = stage(
            v,
            live.flatMap((G) => G.inc),
            exs[0].eye,
            exs[0].ex.V,
            exs[0].ex,
            sp.q,
          );
          const drawn = live.map((G) => D.draw(G, G.plan[0], G.views[0].box));
          D.end();
          const Ms = await Promise.all(
            live.map((G, li) =>
              tiles(
                diffP,
                [
                  drawn[li].T.v[0],
                  drawn[li].T.v[3],
                  tmpU(new Float32Array([G.plan[0].tx, G.views[0].s[2], exposure, 0.06, ...G.q])),
                  tabB,
                  scratch,
                ],
                G.plan[0],
              ),
            ),
          );
          live.forEach((G, li) => {
            const p = G.plan[0],
              M = Ms[li],
              base = G.views[0].s[2],
              keep = new Uint8Array(p.tx * p.ty);
            for (let y = 0; y < p.ty; y++)
              for (let x = 0; x < p.tx; x++) {
                const i = y * p.tx + x;
                if ((M[i] & 255) < 6 && M[i] >> 8 < 64 * 6) continue;
                for (let dy = -1; dy <= 1; dy++)
                  for (let dx = -1; dx <= 1; dx++) {
                    const X = x + dx,
                      Y = y + dy;
                    if (X >= 0 && Y >= 0 && X < p.tx && Y < p.ty && tab[base + Y * p.tx + X]) keep[Y * p.tx + X] = 1;
                  }
              }
            const jobs = collect(keep, p, false, G);
            if (!jobs.length) return;
            G.fix.push({ ...store_(G, p, drawn[li].T, drawn[li].VP, jobs), t0: sp.t0, t1: sp.t1 });
          });
          drawn.forEach((d) => d.T.free());
        }
        lap('fix');
        const store = dev.createBuffer({ size: slots * TILE, usage: SB, label: 'spstillStore' });
        const enc = dev.createCommandEncoder();
        enc.copyBufferToBuffer(scratch, 0, store, 0, slots * TILE);
        dev.queue.submit([enc.finish()]);
        tabB.destroy();
        const tabK = dev.createBuffer({ size: off * 4, usage: SB, label: 'spstillTab' });
        dev.queue.writeBuffer(tabK, 0, tab, 0, off);
        const kept = groups.filter((G) => G.views.length);
        const L = {
          spans,
          groups: kept,
          tab: tabK,
          store,
          bytes: slots * TILE + off * 4,
          inc: kept.flatMap((G) => G.inc),
          F: first.keepF,
          w: kept[0].plan[0].w,
          h: kept[0].plan[0].h,
          of: new Map(),
        };
        L.snapU = L.inc.map((m) => first.snapU.get(m));
        kept.forEach((G, i) => {
          G.g = groupFor(L, ubAt(i));
          for (const m of G.inc) L.of.set(m.c, G);
        });
        L.free = () => {
          L.tab.destroy();
          L.store.destroy();
        };
        L.drop = (gone) => {
          const left = L.groups.filter((G) => !gone.has(G)),
            all = left.flatMap((G) => [...G.views, ...G.fix]);
          const ns = all.reduce((s, o) => s + o.tiles, 0),
            nt = all.reduce((s, o) => s + o.s[3] * (o.s[1] / 8), 0);
          const st2 = dev.createBuffer({ size: ns * TILE, usage: SB, label: 'spstillStore' }),
            t2 = new Uint32Array(nt),
            en = dev.createCommandEncoder();
          let s0 = 0,
            t0 = 0;
          for (const o of all) {
            const n = o.s[3] * (o.s[1] / 8),
              sh = s0 - o.slot;
            en.copyBufferToBuffer(L.store, o.slot * TILE, st2, s0 * TILE, o.tiles * TILE);
            for (let i = 0; i < n; i++) {
              const x = tab[o.s[2] + i];
              t2[t0 + i] = x ? x + sh : 0;
            }
            o.s = [o.s[0], o.s[1], t0, o.s[3]];
            o.slot = s0;
            s0 += o.tiles;
            t0 += n;
          }
          dev.queue.submit([en.finish()]);
          L.free();
          tab.set(t2);
          L.tab = dev.createBuffer({ size: nt * 4, usage: SB, label: 'spstillTab' });
          dev.queue.writeBuffer(L.tab, 0, t2);
          L.store = st2;
          L.bytes = ns * TILE + nt * 4;
          L.groups = left;
          L.inc = left.flatMap((G) => G.inc);
          L.snapU = L.inc.map((m) => first.snapU.get(m));
          L.w = left[0].plan[0].w;
          L.h = left[0].plan[0].h;
          L.of = new Map();
          left.forEach((G, i) => {
            G.g = groupFor(L, ubAt(i));
            for (const m of G.inc) L.of.set(m.c, G);
          });
        };
        return L;
      } finally {
        scratch.destroy();
        for (const m of inc) if (m.snaps) dropSnaps(m);
      }
    };
    const patchOf = (gp, BX) => {
      let best = 0;
      const st_ = [];
      for (let i = 0; i < gp.length; i++) {
        if (gp[i] < 0.5) continue;
        let a = 0;
        st_.push(i);
        a += gp[i];
        gp[i] = 0;
        while (st_.length) {
          const k = st_.pop(),
            x = k % BX;
          for (const j of [x > 0 ? k - 1 : -1, x < BX - 1 ? k + 1 : -1, k - BX, k + BX])
            if (j >= 0 && j < gp.length && gp[j] >= 0.5) {
              a += gp[j];
              gp[j] = 0;
              st_.push(j);
            }
        }
        if (a > best) best = a;
      }
      return best;
    };
    const FP =
      !__flPlan && K.fine > 0 && FH > PH
        ? await fineProbe(ctx, dev, { w: FW, h: FH, bx: PBX, by: PBY, near: NEAR, exposure, target, pass })
        : null;
    const sieve = async (v, L, k) => {
      const q = typeof k === 'number' ? v.S.smp[k] : k,
        f = occSeen.has(q.t) ? step(q.t, q.c) : stepO(q.t, q.c);
      const lists = L.inc.map((m) => mine(grab(m.c, f).list));
      const uNow = L.inc.map((m) => [...m.c.ubufs].map((b) => b.f.slice()));
      const keepF = r.frameData.slice();
      marking = !!gapP && L.inc.some((m) => m.c.lod);
      const marked = marking;
      setAll(L, f, PW, PH);
      marking = false;
      const one = L.inc.length === 1,
        Bt = batch(L.inc.length * 2 + 2),
        zf = occIn(Bt, q, f);
      const ji = one ? -1 : Bt.draw((p) => lists.forEach((l) => deep(p, l)));
      let got, i0, AB;
      const fineI = FP ? L.inc.findIndex((m) => FP.is(m.c)) : -1;
      let fineJ = null;
      if (fineI >= 0) {
        const m = L.inc[fineI];
        marking = marked;
        setAll(L, f, FW, FH);
        marking = false;
        fineJ = FP.read([
          (p) => replay(p, lists[fineI]),
          (p) => replay(p, m.lite ? grabL(m, f).list : lists[fineI], swap, L.of.get(m.c).g),
        ]);
        marking = marked;
        setAll(L, f, PW, PH);
        marking = false;
      }
      if (L.inc.some((m) => m.lite)) {
        i0 = L.inc.map((m, i) => Bt.draw((p) => replay(p, lists[i])))[0];
        const A0 = Bt.read();
        const B0 = L.inc.map((m, i) => {
          const l = m.lite ? grabL(m, f).list : lists[i],
            B2 = batch(1);
          B2[marked ? 'gap' : 'draw']((p) => replay(p, l, swap, L.of.get(m.c).g));
          return B2.read();
        });
        got = await A0;
        const bb = await Promise.all(B0);
        AB = L.inc.flatMap((m, i) => [got[i0 + i], bb[i][0]]);
      } else {
        i0 = L.inc.map((m, i) => {
          const a = Bt.draw((p) => replay(p, lists[i]));
          if (marked) Bt.gap((p) => replay(p, lists[i], swap, L.of.get(m.c).g));
          else Bt.draw((p) => replay(p, lists[i], swap, L.of.get(m.c).g));
          return a;
        })[0];
        got = await Bt.read();
        AB = got.slice(i0);
      }
      const Z = zf(got);
      if (fineJ) {
        const [a, b] = await fineJ;
        AB[2 * fineI] = a;
        AB[2 * fineI + 1] = b;
      }
      const J = one ? AB[0] : got[ji];
      const res = [];
      for (let i = 0; i < L.inc.length; i++) {
        const A = AB[2 * i],
          B = AB[2 * i + 1];
        let s = 0,
          n = 0,
          big = 0,
          blot = 0;
        const BX = PW / 4,
          sg = new Float32Array(A.length / 8),
          gp = marked && L.inc[i].c.lod ? new Float32Array(A.length / 8) : null;
        let hole = 0,
          stray = 0;
        const lite = gp && L.inc[i].lite;
        let edge = 0;
        for (let o = 0; o < A.length; o += 8) {
          const w = A[o + 3];
          if (lite && Math.abs(w - B[o + 3]) > 0.5 && !hidden(w > 0 ? A : B, Z, o)) edge++;
          if (w < 0.25) continue;
          if (J[o + 3] > 0 && A[o + 4] > J[o + 5] * 1.02) continue;
          if (hidden(A, Z, o)) continue;
          const d =
            ((Math.abs(A[o] - B[o]) + Math.abs(A[o + 1] - B[o + 1]) + Math.abs(A[o + 2] - B[o + 2])) / 3 / w) * 255;
          s += d * w;
          n += w;
          if (d > 24) big += w;
          sg[o >> 3] = ((B[o] - A[o] + B[o + 1] - A[o + 1] + B[o + 2] - A[o + 2]) / 3) * 255;
          if (gp && B[o + 7] > 0) {
            const h = Math.floor(B[o + 7] / 32),
              q2 = B[o + 7] - h * 32;
            hole += h / 16;
            gp[o >> 3] = h / 16;
            if (d > 12) stray += (h + q2) / 16;
          }
        }
        for (let k2 = BX; k2 < sg.length - 1; k2++) {
          const x = Math.abs(sg[k2] + sg[k2 + 1] + sg[k2 - BX] + sg[k2 - BX + 1]) / 4;
          if (x > blot) blot = x;
        }
        const out = { err: n ? s / n : 0, big: n ? big / n : 0, blot, n: n / (A.length / 8) };
        if (gp)
          out.gap = Math.max(
            patchOf(gp, BX) / 4,
            stray / 4,
            n ? Math.min(hole / n / 0.01, hole / 6) : 0,
            lite ? edge / Math.max(3, n * 0.004) : 0,
          );
        res.push(out);
      }
      return { res, uNow, F: keepF };
    };
    let FT = null,
      BG = null,
      layG = null;
    const detail = async (A, B, own, L, toned) => {
      const u = new Float32Array(12);
      u.set([exposure, L.groups.length, toned ? 1 : 0, 0]);
      if (!toned) L.groups.forEach((G, i) => (u[4 + i] = G.blur < 1 ? 0 : Math.min(4, G.blur * 0.7)));
      const w = toned ? r.outW : FW,
        h = toned ? r.outH : FH;
      const C = await ask(detP, (out) => [A, B, own, tmpU(u), out], 128, Math.ceil(w / 16), Math.ceil(h / 16));
      return L.groups.map((G, i) => ({
        a: C[i * 4],
        b: C[i * 4 + 1],
        ratio: C[i * 4] > 0 ? C[i * 4 + 1] / C[i * 4] : 1,
        err: C[i * 4 + 3] ? (C[i * 4 + 2] / 4096 / C[i * 4 + 3]) * 255 : 0,
        n: C[i * 4 + 3],
      }));
    };
    const slopes = new Map();
    const tune = async (v, L) => {
      if (L.groups.every((G) => G.blur >= 4) && v.S.drawn && !(K.cal > 2)) return;
      FT ||= [null, null, target(FW, FH, GPUTextureUsage.COPY_DST)];
      const k = Math.round(v.at + (v.j - v.at) * 0.5),
        q = v.S.smp[k];
      const f = step(q.t, q.c);
      const lists = L.groups.map((G) => G.inc.map((m) => mine(grab(m.c, f).list)));
      const paint = (T, fn) => {
        const e = dev.createCommandEncoder(),
          p = pass(e, T);
        lists.forEach((l, i) => l.forEach((x) => fn(p, x, i)));
        p.end();
        dev.queue.submit([e.finish()]);
      };
      const soft = v.S.drawn && L.groups.every((G) => G.blur >= 1.5);
      const NF = clamp(Math.round((+K.warm || 6) * (soft ? 0.5 : 1)), 1, 16);
      const viaPost = postOk && K.cal > 1;
      let how = null;
      if (viaPost) {
        const layP = await layJ;
        const e = dev.createCommandEncoder();
        let Z = FT[2];
        if (layP) {
          if (!BG) {
            BG = target(FW, FH, GPUTextureUsage.COPY_SRC);
            layG = bgOf(layP, BG.v);
          }
          Z = BG;
          how = {
            lay: (p) => {
              p.setPipeline(layP);
              p.setBindGroup(0, layG);
              p.draw(3);
              p.setBindGroup(0, r.frameBG);
            },
          };
        }
        const O_ = FT[2];
        const p0 = e.beginRenderPass({
          colorAttachments: [0, 1, 2].map((i) => ({
            view: Z.v[i],
            clearValue: [0, 0, i === 2 ? 1 : 0, i === 0 ? 1 : 0],
            loadOp: 'clear',
            storeOp: layP ? 'store' : 'discard',
          })),
          depthStencilAttachment: { view: Z.v[3], depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
        });
        p0.setBindGroup(0, r.frameBG);
        for (const [m, d] of others) d.call(m, p0, f);
        for (const c of cands) if (!L.of.has(c)) c.dr.call(c.m, p0, f);
        p0.end();
        if (layP) e.copyTextureToTexture({ texture: BG.t[3] }, { texture: O_.t[3] }, [FW, FH]);
        const p1 = e.beginRenderPass({
          colorAttachments: [0, 1, 2].map((i) => ({
            view: O_.v[i],
            clearValue: [0, 0, 0, 0],
            loadOp: 'clear',
            storeOp: i === 0 ? 'store' : 'discard',
          })),
          depthStencilAttachment: { view: O_.v[3], depthLoadOp: 'load', depthStoreOp: 'discard' },
        });
        p1.setBindGroup(0, r.frameBG);
        lists.forEach((l, i) => l.forEach((x) => replay(p1, x, ownSwap, ownG[i])));
        p1.end();
        dev.queue.submit([e.finish()]);
      } else paint(FT[2], (p, x, i) => replay(p, x, ownSwap, ownG[i]));
      const post = viaPost && frame(q.t, q.c, 0, hostDraw, NF, how);
      if (!post) {
        for (const m of L.inc) m.lite = null;
        FT[0] ||= target(FW, FH);
        FT[1] ||= target(FW, FH);
        paint(FT[0], (p, x) => replay(p, x));
      }
      const look_ = (m, p, g) => {
        const c = byMod.get(m),
          G = L.of.get(c);
        if (!G) {
          if (how) return;
          return c.dr.call(m, p, g);
        }
        if (g !== L.at) {
          L.at = g;
          setAll(L, g, FW, FH);
        }
        replay(
          p,
          (c.H?.draw
            ? grabL(
                G.inc.find((x) => x.c === c),
                g,
              )
            : grab(c, g)
          ).list,
          swap,
          G.g,
        );
      };
      const measure = async (s) => {
        L.groups.forEach((G, i) => (G.force = Array.isArray(s) ? s[i] : s));
        let out;
        if (post) {
          L.at = null;
          frame(q.t, q.c, 1, look_, NF, how);
          out = await detail(outView(0), outView(1), FT[2].v[0], L, true);
        } else {
          setAll(L, f, FW, FH);
          paint(FT[1], (p, x, i) => replay(p, x, swap, L.groups[i].g));
          out = await detail(FT[0].v[0], FT[1].v[0], FT[2].v[0], L, false);
        }
        L.groups.forEach((G) => (G.force = undefined));
        return out;
      };
      const aimR = +K.aim || 1,
        real = (d) => d.n > 150 && d.a > d.n * 8;
      const keyOf = (G) => G.inc[0].c.name + (G.blur < 1.5 ? 's' : 'b');
      const s0 = L.groups.map((G) => {
        const m = slopes.get(keyOf(G));
        return m && G.blur < 1.5 ? m.s : sharpOf(G.blur);
      });
      const d0 = await measure(s0);
      const pick = s0.slice();
      let last = d0;
      const off = d0.map((d, i) => real(d) && (s0[i] > 0 ? Math.abs(d.ratio - aimR) > 0.008 : d.ratio < aimR - 0.025));
      d0.forEach((d, i) => {
        const G = L.groups[i],
          m = slopes.get(keyOf(G));
        if (
          off[i] &&
          m &&
          s0[i] === 0 &&
          Math.abs(m.blur - G.blur) < 1 &&
          Math.abs(m.res / G.res - 1) < 0.1 &&
          d.ratio > aimR - 0.06
        ) {
          const r1 = d.ratio + m.k;
          pick[i] = clamp((aimR - d.ratio) / m.k, 0, 1);
          if (pick[i] < 0.2) pick[i] = 0;
          off[i] = false;
          if (last === d0) last = d0.slice();
          last[i] = { ...d, ratio: d.ratio + (r1 - d.ratio) * pick[i] };
          return;
        }
        if (!off[i] || !m || s0[i] <= 0) return;
        const s = s0[i] + (aimR - d.ratio) / m.k;
        if (s >= 0.2 && s <= 2 && Math.abs(d.ratio - aimR) < 0.04) {
          pick[i] = s;
          off[i] = false;
          if (last === d0) last = d0.slice();
          last[i] = { ...d, ratio: aimR };
        }
      });
      if (off.some(Boolean)) {
        const s1 = d0.map((d, i) =>
          !off[i] ? pick[i] : d.ratio > aimR ? Math.max(0, s0[i] - 1) : Math.min(2, s0[i] + 1),
        );
        const d1 = await measure(s1),
          est = d1.slice();
        d0.forEach((d, i) => {
          if (!off[i]) return;
          const [sa, ra, sb, rb] =
            s1[i] > s0[i] ? [s0[i], d.ratio, s1[i], d1[i].ratio] : [s1[i], d1[i].ratio, s0[i], d.ratio];
          const G = L.groups[i];
          if (rb - ra < 0.004 || sb === sa) {
            pick[i] = sa === 0 && ra > aimR - 0.025 ? 0 : s0[i];
            est[i] = pick[i] === s1[i] ? d1[i] : d;
            return;
          }
          pick[i] = clamp(sa + ((sb - sa) * (aimR - ra)) / (rb - ra), sa, sb);
          if (pick[i] < 0.2) pick[i] = 0;
          est[i] = { ...d1[i], ratio: ra + ((rb - ra) * (pick[i] - sa)) / (sb - sa) };
          if (pick[i] > 0) slopes.set(keyOf(G), { s: pick[i], k: (rb - ra) / (sb - sa), blur: G.blur, res: G.res });
        });
        last = est;
      }
      L.groups.forEach((G, i) => {
        G.sharp = +pick[i].toFixed(2);
        G.det = last[i].ratio;
        G.det0 = d0[i].ratio;
        G.ferr = last[i].err;
        G.fn = real(last[i]) ? last[i].n : 0;
      });
      L.at = null;
    };
    const most = clamp(+K.most || 8, 1, 24),
      tolE = +K.err || 1;
    R.tried ||= [];
    const want = plans.reduce((s, v) => s + v.bytes, 0);
    if (want > BUDGET)
      for (const v of plans) {
        const b = Math.min(...v.inc.map((m) => m.blur)),
          sc = clamp(Math.sqrt(BUDGET / want), b > 2 ? 0.8 : 0.85, 1);
        v.scale = sc;
        v.res *= sc;
        v.bytes *= sc * sc;
      }
    const name = (v) => `${v.S.id} ${(v.S.smp[v.i].t - cut.t0).toFixed(2)}-${(v.S.smp[v.j].t - cut.t0).toFixed(2)}`;
    const queue = plans.slice();
    let bakes = 0;
    while (queue.length) {
      const v = queue.shift();
      const __q = __flPlan?.per?.[name(v)];
      if (!__q) {
        if (__flPlan?.dropMods?.[v.S.id]) v.inc = v.inc.filter((m) => !__flPlan.dropMods[v.S.id].includes(m.c.name));
      } else {
        const q = __q;
        {
          v.__q = q;
          v.inc = v.inc.filter((m) => q.keep.includes(m.c.name));
          if (!v.inc.length) continue;
          for (const m of v.inc) if (q.fill?.includes(m.c.name)) m.c.follows = false;
          if (q.halves) {
            for (const [a, b] of q.halves) {
              const g = fit(v.S.smp, a, b),
                ex = extent(v.S.smp, g, [Math.max(2, Math.min(...v.inc.map((m) => m.dn)) * 0.8), 20000]);
              if (ex)
                queue.unshift({
                  ...v,
                  ...g,
                  ...ex,
                  inc: v.inc,
                  half: true,
                  boost: null,
                  spread: null,
                  cams: null,
                  refilled: false,
                  dur: v.dur / 2,
                  bytes: v.bytes * 0.8,
                  __q: null,
                });
            }
            continue;
          }
          if (q.boost) {
            v.boost = new Map(v.inc.filter((m) => q.boost.includes(m.c.name)).map((m) => [m, 1.25]));
            v.res *= 1.25;
          }
        }
      }
      if (stretches.length >= most || bakes > most * 3) {
        R.tried.push(name(v) + ': too many stretches');
        continue;
      }
      if (used + v.bytes * 0.6 > __b1m(v)) {
        R.tried.push(`${name(v)}: no memory left (${(v.bytes / 1e6).toFixed(0)} MB wanted)`);
        continue;
      }
      let inc = v.inc,
        L = null,
        verdict = null;
      if (inc.some((m) => m.c.named && !m.holds)) {
        const ok = [];
        for (const m of inc) {
          if (!m.c.named || m.holds || ((v.i > 0 || v.j < v.S.smp.length - 1) && (await holds(m.c, v.S.smp, v.i, v.j))))
            ok.push(m);
          else R.tried.push(`${name(v)} ${m.c.name}: geometry moves`);
        }
        inc = ok;
        lap('holds');
        if (!inc.length) continue;
      }
      try {
        for (let tries = 0; tries < 3 && inc.length; tries++) {
          bakes++;
          L = await bake(v, inc, __b1m(v) * 1.08 - used);
          if (L?.again) L = await bake(v, inc, __b1m(v) * 1.08 - used);
          if (L?.over) {
            R.tried.push(`${name(v)}: over memory`);
            L = null;
            if ((v.scale || 1) > 0.85) {
              v.scale = (v.scale || 1) * 0.85;
              v.res *= 0.85;
              continue;
            }
            break;
          }
          if (!L) break;
          inc = L.inc;
          const ks = [...new Set([(v.i + v.at) >> 1, (v.j + v.at + 1) >> 1, v.i, v.j].filter((k) => k !== v.at))];
          lap('other');
          let J;
          if (__flPlan) {
            const q0 = v.S.smp[v.at],
              f0 = occSeen.has(q0.t) ? step(q0.t, q0.c) : stepO(q0.t, q0.c);
            const uNow0 = L.inc.map((m) => [...m.c.ubufs].map((b) => b.f.slice()));
            const keepF0 = r.frameData.slice();
            J = ks.map((k) => ({
              k,
              res: inc.map(() => ({ err: 0, big: 0, blot: 0, gap: 0, n: 0.1 })),
              uNow: uNow0,
              F: keepF0,
            }));
          } else {
            J = await Promise.all(ks.map((k) => sieve(v, L, k).then((j) => ((j.k = k), j))));
          }
          lap('sieve');
          const lim = (m) => (5 + 1.2 * Math.min(m.blur, 6)) * tolE;
          const whole_ = (m, x) =>
            !m.c.lod || ((x.gap || 0) <= tolE && x.blot <= (30 + 2 * Math.min(m.blur, 6)) * tolE);
          const fine = (m, x) =>
            x.err <= lim(m) && x.big <= 0.06 * tolE && x.blot <= (40 + 4 * Math.min(m.blur, 6)) * tolE && whole_(m, x);
          const sum = () =>
            inc.map((m, i) => {
              const x = {
                m,
                err: Math.max(0, ...J.map((j) => j.res[i].err)),
                big: Math.max(0, ...J.map((j) => j.res[i].big)),
                blot: Math.max(0, ...J.map((j) => j.res[i].blot)),
              };
              if (m.c.lod) x.gap = Math.max(0, ...J.map((j) => j.res[i].gap || 0));
              return x;
            });
          if (!v.refilled && inc.some((m, i) => m.c.lod && !m.fill && !m.lite && J.some((j) => !whole_(m, j.res[i])))) {
            v.refilled = true;
            for (const [i, m] of inc.entries())
              if (m.c.lod && !m.fill && !m.lite && J.some((j) => !whole_(m, j.res[i]))) {
                m.c.follows = false;
                R.tried.push(`${name(v)} ${m.c.name}: gaps in the baked view, filled from the real cameras`);
              }
            L.free();
            L = null;
            tries--;
            continue;
          }
          v.cutA = v.__q?.cutA;
          v.cutB = v.__q?.cutB;
          const inner = J.filter((j) => j.k !== v.i && j.k !== v.j);
          if (inner.length)
            for (const [k, side] of [
              [v.i, -1],
              [v.j, 1],
            ]) {
              const j = J.find((x) => x.k === k);
              if (!j) continue;
              const __edge = !(
                  ctx?.options?.spb2 === false ||
                  ctx?.options?.spb2 === 0 ||
                  (ctx?.options?.tune?.['spb2.on'] !== undefined && !(+ctx.options.tune['spb2.on'] > 0)) ||
                  (ctx?.options?.tune?.['spb2.edge'] !== undefined && !(+ctx.options.tune['spb2.edge'] > 0))
                ),
                __near = (m, x) => fine(m, x) || (__edge && m.blur > 2 && fine(m, { ...x, blot: x.blot / 1.3 }));
              if (!inc.some((m, i) => !__near(m, j.res[i]) && inner.every((x) => fine(m, x.res[i])))) continue;
              const sp = L.spans.find((s) => s.edge === side),
                ta = v.S.smp[v.i].t,
                tb = v.S.smp[v.j].t;
              let at = side < 0 ? ta + 0.15 : tb - 0.15;
              if (sp) {
                const e2 = side < 0 ? sp.t1 : sp.t0;
                if (Math.abs(e2 - (side < 0 ? ta : tb)) < 0.5) at = e2;
              }
              if (tb - ta < 1) continue;
              const q2 = { t: at + (side < 0 ? 0.01 : -0.01), c: camAt(at + (side < 0 ? 0.01 : -0.01)) },
                j2 = await sieve(v, L, q2);
              j2.at = q2;
              if (!inc.every((m, i) => fine(m, j2.res[i]))) continue;
              if (side < 0) v.cutA = at;
              else v.cutB = at;
              R.tried.push(
                `${name(v)}: ${side < 0 ? 'first' : 'last'} ${Math.abs(at - (side < 0 ? ta : tb)).toFixed(2)} s left live`,
              );
              J = J.filter((x) => x !== j).concat(j2);
            }
          verdict = sum();
          if (!(
            ctx?.options?.spb2 === false ||
            ctx?.options?.spb2 === 0 ||
            (ctx?.options?.tune?.['spb2.on'] !== undefined && !(+ctx.options.tune['spb2.on'] > 0)) ||
            (ctx?.options?.tune?.['spb2.edge'] !== undefined && !(+ctx.options.tune['spb2.edge'] > 0))
          ))
            for (const [i, x] of verdict.entries())
              if (
                !fine(x.m, x) &&
                x.m.blur > 2 &&
                J.every(
                  (j) =>
                    fine(x.m, j.res[i]) ||
                    ((j.k === v.i || j.k === v.j) && fine(x.m, { ...j.res[i], blot: j.res[i].blot / 1.3 })),
                )
              )
                x.blot = Math.max(
                  0,
                  ...J.map((j) => (j.k === v.i || j.k === v.j ? j.res[i].blot / 1.3 : j.res[i].blot)),
                );
          let good = verdict.filter((x) => fine(x.m, x));
          if (verdict.some((x) => x.m.lite && !fine(x.m, x))) {
            for (const x of verdict) if (x.m.lite && !fine(x.m, x)) x.m.lite = null;
            J = await Promise.all(J.map((j) => sieve(v, L, j.k ?? j.at).then((y) => ((y.k = j.k), (y.at = j.at), y))));
            verdict = sum();
            good = verdict.filter((x) => fine(x.m, x));
          }
          if (good.length === inc.length && K.cal > 0) {
            if (
              __flPlan &&
              L.groups.every(
                (G) =>
                  (v.__q ? v.__q.sharp[G.inc[0].c.name] : __flPlan.sharp[v.S.id + ':' + G.inc[0].c.name]) !== undefined,
              )
            ) {
              L.groups.forEach((G) => {
                G.sharp = v.__q ? v.__q.sharp[G.inc[0].c.name] : __flPlan.sharp[v.S.id + ':' + G.inc[0].c.name];
                G.det = 1;
                G.det0 = 1;
                G.ferr = 0;
                G.fn = 0;
              });
            } else {
              lap('other');
              await tune(v, L);
              lap('tune');
            }
            const soft = L.groups.filter((G) => G.fn > 0 && G.det < 0.93);
            if (soft.length && !v.boost && tries < 2) {
              R.tried.push(
                `${name(v)}: soft (${soft.map((G) => G.inc[0].c.name + ' ' + G.det.toFixed(2)).join(' ')}), denser`,
              );
              v.boost = new Map(soft.map((G) => [G.inc[0], 1.25]));
              v.res *= 1.25;
              L.free();
              L = null;
              continue;
            }
            const lost = new Set(soft.filter((G) => G.det < 0.85).flatMap((G) => G.inc));
            if (lost.size) good = good.filter((x) => !lost.has(x.m));
          }
          R.tried.push(
            `${name(v)} ${L.w}x${L.h} ${(L.bytes / 1e6).toFixed(0)}MB: ` +
              verdict
                .map((x) => {
                  const G = L.of.get(x.m.c);
                  return (
                    `${x.m.c.name} ${x.err.toFixed(1)}/${(x.big * 100).toFixed(1)}%/${x.blot.toFixed(0)} r${G.res.toFixed(2)}` +
                    (x.gap > 0.25 ? ` gap${x.gap.toFixed(1)}` : '') +
                    (x.m.lite ? ' lite' : '') +
                    (G.det !== undefined
                      ? ` s${G.sharp} d${G.det0.toFixed(3)}>${G.det.toFixed(3)} e${G.ferr.toFixed(1)}`
                      : '')
                  );
                })
                .join(', '),
          );
          L.J = J;
          if (good.length === inc.length) break;
          const halve =
            !v.half &&
            v.dur > 2 * (+K.least || 0.8) &&
            (v.moving || good.length <= inc.length / 2) &&
            !(
              verdict.some((x) => !whole_(x.m, x)) &&
              verdict.filter((x) => whole_(x.m, x) && !fine(x.m, x)).length * 2 < inc.length
            );
          if (!halve && good.length && L.groups.every((G) => G.inc.length === 1)) {
            const ok = new Set(good.map((x) => x.m)),
              idx = inc.map((m, i) => (ok.has(m) ? i : -1)).filter((i) => i >= 0);
            L.drop(new Set(L.groups.filter((G) => !ok.has(G.inc[0]))));
            for (const j of J) {
              j.res = idx.map((i) => j.res[i]);
              j.uNow = idx.map((i) => j.uNow[i]);
            }
            inc = L.inc;
            verdict = idx.map((i) => verdict[i]);
            if (K.cal > 0 && L.groups.some((G) => G.det === undefined)) {
              if (
                __flPlan &&
                L.groups.every(
                  (G) =>
                    (v.__q ? v.__q.sharp[G.inc[0].c.name] : __flPlan.sharp[v.S.id + ':' + G.inc[0].c.name]) !==
                    undefined,
                )
              ) {
                L.groups.forEach((G) => {
                  G.sharp = v.__q ? v.__q.sharp[G.inc[0].c.name] : __flPlan.sharp[v.S.id + ':' + G.inc[0].c.name];
                  G.det = 1;
                  G.det0 = 1;
                  G.ferr = 0;
                  G.fn = 0;
                });
              } else {
                lap('other');
                await tune(v, L);
                lap('tune');
              }
              const soft = L.groups.filter((G) => G.fn > 0 && G.det < 0.93);
              if (soft.length && !v.boost && tries < 2) {
                R.tried.push(
                  `${name(v)}: soft (${soft.map((G) => G.inc[0].c.name + ' ' + G.det.toFixed(2)).join(' ')}), denser`,
                );
                v.boost = new Map(soft.map((G) => [G.inc[0], 1.25]));
                v.res *= 1.25;
                L.free();
                L = null;
                continue;
              }
              const lost = L.groups.filter((G) => G.fn > 0 && G.det < 0.85);
              if (lost.length === L.groups.length) {
                L.free();
                L = null;
                break;
              }
              if (lost.length) {
                const keepI = inc.map((m, i) => (lost.includes(L.of.get(m.c)) ? -1 : i)).filter((i) => i >= 0);
                L.drop(new Set(lost));
                for (const j of J) {
                  j.res = keepI.map((i) => j.res[i]);
                  j.uNow = keepI.map((i) => j.uNow[i]);
                }
                inc = L.inc;
                verdict = keepI.map((i) => verdict[i]);
              }
              R.tried.push(
                `${name(v)} ${L.w}x${L.h} ${(L.bytes / 1e6).toFixed(0)}MB: ` +
                  L.groups
                    .map(
                      (G) =>
                        `${G.inc[0].c.name} s${G.sharp}` +
                        (G.det !== undefined ? ` d${G.det0.toFixed(3)}>${G.det.toFixed(3)} e${G.ferr.toFixed(1)}` : ''),
                    )
                    .join(', '),
              );
            }
            break;
          }
          L.free();
          L = null;
          if (halve) {
            const mid = (v.i + v.j) >> 1;
            for (const [a, b] of [
              [mid, v.j],
              [v.i, mid],
            ]) {
              const g = fit(v.S.smp, a, b),
                ex = extent(v.S.smp, g, [Math.max(2, Math.min(...inc.map((m) => m.dn)) * 0.8), 20000]);
              if (ex)
                queue.unshift({
                  ...v,
                  ...g,
                  ...ex,
                  inc,
                  half: true,
                  boost: null,
                  spread: null,
                  cams: null,
                  refilled: false,
                  dur: v.dur / 2,
                  bytes: v.bytes * 0.8,
                });
            }
            break;
          }
          inc = good.map((x) => x.m);
        }
      } catch (e) {
        L?.free?.();
        L = null;
        R.why.push(`${v.S.id} left live: ${msg(e)}`);
        console.warn('[spstill] ' + v.S.id + ' left live:', e?.stack || e);
      }
      if (!L) continue;
      L.mods = new Map();
      L.inc.forEach((m, i) => {
        const rng = L.snapU[i].map((a, b) => {
          const lo = a.slice(),
            hi = a.slice();
          for (const j of L.J) {
            const c = j.uNow[i][b];
            for (let x = 0; x < a.length; x++) {
              if (c[x] < lo[x]) lo[x] = c[x];
              if (c[x] > hi[x]) hi[x] = c[x];
            }
          }
          return { lo, hi };
        });
        L.mods.set(m.c, rng);
      });
      const guardI = [];
      for (const k of ['sunDir', 'sunColor']) if (O[k] !== undefined) guardI.push(O[k], O[k] + 1, O[k] + 2);
      L.guard = guardI.map((i) => {
        let lo = L.F[i],
          hi = L.F[i];
        for (const j of L.J) {
          lo = Math.min(lo, j.F[i]);
          hi = Math.max(hi, j.F[i]);
        }
        return [i, lo, hi];
      });
      L.J = L.F = L.snapU = null;
      const N = v.S.smp.length;
      Object.assign(L, {
        v,
        id: v.S.id,
        t0: v.cutA ?? (v.i === 0 ? v.S.a - 1e-3 : v.S.smp[v.i].t),
        t1: v.cutB ?? (v.j === N - 1 ? v.S.b + 1e-3 : v.S.smp[v.j].t),
      });
      used += L.bytes;
      stretches.push(L);
      R.stretches.push({
        shot: L.id,
        t0: +(L.t0 - cut.t0).toFixed(2),
        t1: +(L.t1 - cut.t0).toFixed(2),
        size: [L.w, L.h],
        views: Math.max(...L.groups.map((G) => G.views.length)),
        mb: +(L.bytes / 1e6).toFixed(1),
        mods: L.inc.map((m) => m.c.name).join(' '),
        look: L.groups
          .map(
            (G) =>
              `${G.blur.toFixed(1)}/${G.res.toFixed(2)}/${G.sharp}` +
              (G.det !== undefined ? '/' + G.det.toFixed(3) : ''),
          )
          .join(' '),
        err: +Math.max(...verdict.filter((x) => L.inc.includes(x.m)).map((x) => x.err)).toFixed(1),
      });
    }
    FP?.free();
    FT?.forEach((T) => T?.free());
    BG?.free();
    pool.forEach((T) => T.kill());
    if (sameT) {
      sameT.T.forEach((T) => T.free());
      sameT.out.destroy();
      sameT.rd.destroy();
    }
    R.mb = +(used / 1e6).toFixed(1);
    R.state = 'built';
    var serve = setAll;
  } finally {
    release();
    outT?.forEach((o) => o.t.destroy());
    if (PT) {
      PT.free();
      PT.out.destroy();
      PT.u.destroy();
    }
    for (const l of lanes) l.rd.destroy();
    try {
      r.resetHistory?.();
    } catch {}
    r.frameIndex = f0;
    IW.stop();
  }
  if (!stretches.length) return;
  const setAll = serve;
  let curF = null,
    cur = null;
  const outside = (x, lo, hi) => {
    const e = 0.02 * Math.max(Math.abs(lo), Math.abs(hi), 0.05) + 0.1 * (hi - lo);
    return x < lo - e || x > hi + e;
  };
  const pick = (f) => {
    if (f === curF) return cur;
    curF = f;
    cur = null;
    if (!isOn()) return null;
    const c = f.cam;
    if (
      !c ||
      c.shotId === undefined ||
      f.skipPost ||
      f.reference ||
      r.refSample ||
      r.settings.debugView ||
      st?.metering ||
      globalThis.__spfHooks?.quiet ||
      globalThis.__spfHooks?.mute
    )
      return null;
    const L = stretches.find((s) => s.id === c.shotId && f.time >= s.t0 && f.time < s.t1);
    if (!L) return null;
    if (r.width !== FW || r.height !== FH) {
      R.miss = 'size';
      return (cur = { L, off: true });
    }
    const a = camAt(f.time);
    if (
      len3(sub3(a.position, c.position)) > 1e-3 ||
      len3(sub3(a.target, c.target)) > 1e-3 ||
      Math.abs(a.fovY - c.fovY) > 1e-4
    ) {
      R.miss = 'camera';
      return (cur = { L, off: true });
    }
    for (const [i, lo, hi] of L.guard)
      if (outside(r.frameData[i], lo, hi)) {
        R.miss = 'light';
        return (cur = { L, off: true });
      }
    setAll(L, f, FW, FH);
    return (cur = { L, off: false });
  };
  const served = new Set(stretches.flatMap((L) => [...L.mods.keys()]));
  for (const c of served) {
    const bufs = [...c.ubufs];
    c.m.drawOpaque = function (p, f) {
      let list = null,
        L = null;
      try {
        const s = c.dead ? null : pick(f);
        if (s && s.L.mods.has(c)) {
          R.total++;
          if (!s.off) {
            const rng = s.L.mods.get(c);
            let ok = true;
            if (c.H?.ver && c.H.ver() !== c.ver) {
              ok = false;
              R.miss = c.name + ' detail changed';
            }
            for (let b = 0; b < bufs.length && ok; b++) {
              const x = bufs[b].f,
                { lo, hi } = rng[b];
              for (let i = 0; i < x.length; i++)
                if ((x[i] < lo[i] || x[i] > hi[i]) && outside(x[i], lo[i], hi[i])) {
                  ok = false;
                  R.miss = c.name + ' uniform ' + i;
                  break;
                }
            }
            if (ok) {
              const rec = c.H?.draw
                ? grabL(
                    s.L.of.get(c).inc.find((x) => x.c === c),
                    f,
                  )
                : grab(c, f);
              if (rec.bad) {
                R.miss = rec.bad;
                ok = false;
              } else if (!c.part)
                for (const d of rec.list) {
                  const e = entryOf(d.p);
                  if (!e || !c.pipes.has(e)) {
                    ok = false;
                    R.miss = c.name + ' pipeline';
                    break;
                  }
                }
              if (ok) {
                list = rec.list;
                L = s.L;
              }
            }
          }
        }
      } catch (e) {
        c.dead = true;
        list = null;
        R.why.push(c.name + ' off: ' + msg(e));
        console.warn('[spstill] ' + c.name + ' off:', e?.stack || e);
      }
      if (!list) return c.dr.call(this, p, f);
      R.served++;
      if (!list.length) return;
      replay(p, list, swap, L.of.get(c).g);
    };
  }
  Object.defineProperty(R, 'dev', { value: { stretches, cands }, configurable: true });
}
