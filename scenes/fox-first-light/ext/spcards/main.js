import { PLAN, planMatches } from '../spboot/fastload-plan.js';
import { lodOf, watchIndices } from './lod.js';
import { isLoose, isScenery } from './names.js';
import { TAP, entryOf, mirror, makeModule, makePipe, makeComp } from './tap.js';
import { members } from './wgsl.js';
import {
  analyse,
  placeCode,
  onlyPlace,
  bakeCode,
  BOUNDS,
  MOVE,
  look,
  PROBE,
  hostPlaced,
  frameBytes,
  cleaned,
} from './code.js';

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
function replay(p, list, swap, gi, grp) {
  let cp,
    cg = [null, null, null, null],
    cv,
    ci,
    cio,
    cif;
  for (const d of list) {
    const q = swap ? swap(d.p) : d.p;
    if (q !== cp) {
      p.setPipeline(q);
      cp = q;
    }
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
    /fox|fur|vole|prey|rival|snowair|plume|^fx|rfx|spray|raven|bird|events|powder|breath/i.test(m.name || '')
  );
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

const started = new WeakMap();
export function compile(dev, clean = false) {
  let j = started.get(dev);
  if (!j) {
    const comp = (code, label) =>
      makeComp(dev, { label, layout: 'auto', compute: { module: makeModule(dev, code, label), entryPoint: 'main' } });
    j = Promise.all([comp(clean ? cleaned(BOUNDS) : BOUNDS, 'spcardsBounds'), comp(PROBE, 'spcardsProbe')]);
    j.catch(noop);
    started.set(dev, j);
  }
  return j;
}

function shelves(items, maxW) {
  const area = items.reduce((s, i) => s + i.w * i.h, 0),
    wide = Math.max(1, ...items.map((i) => i.w));
  const W = Math.min(maxW, Math.max(wide, Math.ceil(Math.sqrt(area * 1.1) / 64) * 64));
  const order = items.slice().sort((a, b) => b.h - a.h || b.w - a.w);
  let x = 0,
    y = 0,
    sh = 0;
  for (const i of order) {
    if (x + i.w > W) {
      x = 0;
      y += sh;
      sh = 0;
    }
    i.x = x;
    i.y = y;
    x += i.w;
    sh = Math.max(sh, i.h);
  }
  return { W, H: Math.max(1, y + sh) };
}

function clipPoly(P, x0, y0, x1, y1) {
  const edge = (P, ax, v, s) => {
    const o = [];
    for (let i = 0; i < P.length; i++) {
      const a = P[i],
        b = P[(i + 1) % P.length],
        ia = (a[ax] - v) * s >= 0,
        ib = (b[ax] - v) * s >= 0;
      if (ia) o.push(a);
      if (ia !== ib) {
        const t = (v - a[ax]) / (b[ax] - a[ax]);
        o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
      }
    }
    return o;
  };
  P = edge(P, 0, x0, 1);
  if (P.length) P = edge(P, 0, x1, -1);
  if (P.length) P = edge(P, 1, y0, 1);
  if (P.length) P = edge(P, 1, y1, -1);
  return P;
}

function* moments(S, cam, step) {
  const ta = S.smp[0].t,
    tb = S.smp[S.smp.length - 1].t,
    n = clamp(Math.ceil((tb - ta) * 4), 6, 16);
  for (let k = 0; k <= n; k++)
    yield step(k === 0 ? ta : k === n ? tb : ta + ((tb - ta) * (k + (k & 1 ? 0.23 : -0.17))) / n, cam, false);
  const tm = ta + (tb - ta) * 0.37;
  step(tm, cam, false);
  for (let k = 1; k <= 4; k++) yield step(Math.min(tb, tm + k / 60), cam, true);
}

function samePlace(A, B, st, tol) {
  let bad = 0,
    n = 0;
  for (let o = 0, q = 0; o < A.length; o += 4, q += st) {
    const x = A[o],
      y = A[o + 1],
      z = A[o + 2],
      w = A[o + 3],
      x2 = B[q],
      y2 = B[q + 1],
      z2 = B[q + 2],
      w2 = B[q + 3];
    n++;
    if (w === w2 && x === x2 && y === y2 && z === z2) continue;
    if (w !== w && w2 !== w2) continue;
    if (
      !(w > 0 && w2 > 0) ||
      !(Math.abs(w - w2) <= 1e-4 * w && Math.abs(x / w - x2 / w2) <= tol && Math.abs(y / w - y2 / w2) <= tol)
    )
      bad++;
  }
  return n > 0 && bad <= n * 1e-4;
}

function drawSig(rec, inst) {
  if (rec.bad) return null;
  let s = '',
    h = 2166136261;
  for (const d of rec.list) {
    if (!d.n || !d.c) continue;
    s += `${d.n}.${d.c}.${d.f0}.${d.bv}.${d.i0};`;
    const q = inst(d);
    if (q) {
      const [w, o, n] = q;
      for (let i = o, e = Math.min(w.length, o + n); i < e; i++) h = Math.imul(h ^ w[i], 16777619);
    }
  }
  return s + (h >>> 0);
}

export async function build(ctx, K, cfg, R, isOn, between) {
  const r = ctx.renderer,
    W = ctx.world,
    dev = r.device,
    st = W.light?.state;
  const opt = (p) => import(p).catch(() => null);
  const [CAM, WL] = await Promise.all([opt('../../world/camera.js'), opt('../../world/layout.js')]);
  const film = W.film || ctx.film;
  const cam0 = CAM?.authoredCamera || st?.CAM?.authoredCamera || (film?.cameraAt && ((t) => film.cameraAt(t)));
  const shots0 = (Array.isArray(WL?.SHOTS) && WL.SHOTS.length ? WL.SHOTS : film?.shots) || [];
  const cut = WL?.CUT || film?.cut;
  need(cam0 && shots0.length && cut, 'shot list');
  need(r.hdr && r.vel && r.depth && r.frameBuf && r.views?.depth, 'frame targets');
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
  const __flPlan = planMatches(ctx, FW, FH) ? PLAN.spcards : null;
  const FMT = [r.hdr.format, r.vel.format],
    ZF = r.depth.format;
  need(FMT[0] === 'rgba16float', 'known frame format');
  const cands = [];
  const lodOn = !(K.lod <= 0);
  for (const m of r.modules) {
    if (typeof m.drawTransparent !== 'function' || isActor(m) || isLoose(m) || m.name === 'terrain') continue;
    if (/^(events|rfx|r?snow)$/.test(m.filmSlot || '')) continue;
    const H = lodOn ? lodOf(m, 'cards', ctx) : null;
    if (H?.skip) {
      R.note.push(m.name + ' left live: asked by its detail code');
      continue;
    }
    const named = !(isStill(m) || m.filmSlot);
    if (named && !(isScenery(m.name) && !m.encodePre && !m.encodeTransparent && !m.encodeSplats)) continue;
    if (cfg.skip?.includes?.(m.name)) continue;
    cands.push({ m, name: m.name, named, dr: m.drawTransparent, rec: recorder(), ubufs: new Set(), H });
  }
  const IW = lodOn ? watchIndices() : { n: () => 0, stop() {} };
  if (!cands.length) {
    IW.stop();
    R.off = 'no unmoving scenery with see-through draws';
    R.mb = 0;
    return;
  }
  const f0 = r.frameIndex,
    undo = [];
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
  let occl = false,
    full = false,
    hook = null;
  const lean = () => {
    for (const m of r.modules) {
      const actor = isActor(m) || /coat|physic|sim/i.test(m.name || '');
      if (!actor && typeof m.drawOpaque === 'function') {
        const f = m.drawOpaque;
        hold(m, 'drawOpaque', function (...a) {
          if (occl) return f.apply(this, a);
        });
      } else hold(m, 'drawOpaque');
      if (!actor && typeof m.drawSky === 'function') {
        const f = m.drawSky;
        hold(m, 'drawSky', function (...a) {
          if (full) return f.apply(this, a);
        });
      } else hold(m, 'drawSky');
      if (!actor && typeof m.drawTransparent === 'function') {
        const f = m.drawTransparent;
        hold(m, 'drawTransparent', function (...a) {
          if (hook) return hook(m, f, ...a);
        });
      } else hold(m, 'drawTransparent');
      for (const k of ['drawTransparentDepth', 'encodeTransparent', 'encodeSplats', 'encodeAfterOpaque']) hold(m, k);
      if (actor) {
        hold(m, 'drawShadow');
        hold(m, 'encodePre');
        hold(m, 'update');
      }
    }
    const gate = (o) => {
      const f = o?.encode;
      if (typeof f === 'function')
        hold(o, 'encode', function (...a) {
          if (full) return f.apply(this, a);
        });
    };
    for (const k in r.stages) gate(r.stages[k]);
    for (const k in r.exStages || {}) if (Array.isArray(r.exStages[k])) for (const s of r.exStages[k]) gate(s);
  };
  const step = (t, cam = camAt(t), occ = false, on = false) => {
    if (!on) {
      r.resetHistory?.();
      r.frameIndex = 0;
    }
    occl = occ;
    try {
      r.render(cam, t, 1 / 60, { skipPost: noop, jitterIdx: 0 });
    } finally {
      occl = false;
    }
    return r.cur;
  };
  const glance = (t, cam) => {
    if (typeof r.setupFrame !== 'function') return step(t, cam);
    const f = r.setupFrame(cam, t, 1 / 60, 0);
    f.renderer = r;
    f.historyValid = false;
    f.skipPost = noop;
    f.jitterIdx = 0;
    for (const m of r.modules) m.update?.(f);
    return f;
  };
  const grab = (c, f) => {
    c.rec.reset();
    c.dr.call(c.m, c.rec.pass, f);
    return c.rec;
  };
  const SB = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
  const buf = (data, usage = SB, label = 'spcards') => {
    const b = dev.createBuffer({
      size: Math.max(64, Math.ceil(data.byteLength / 4) * 4),
      usage: usage | GPUBufferUsage.COPY_DST,
      label,
    });
    if (data.byteLength >= 4)
      dev.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, Math.floor(data.byteLength / 4) * 4);
    return b;
  };
  const read = async (b, off, n) => {
    n = Math.max(4, Math.floor(n / 4) * 4);
    const rd = dev.createBuffer({ size: n, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const e = dev.createCommandEncoder();
    e.copyBufferToBuffer(b, off, rd, 0, n);
    dev.queue.submit([e.finish()]);
    await rd.mapAsync(GPUMapMode.READ);
    const a = rd.getMappedRange().slice(0);
    rd.unmap();
    rd.destroy();
    return a;
  };
  const exposure = (() => {
    const e = st?.exposure;
    return Number.isFinite(e) && e > 0 ? e : r.settings.exposure || 1;
  })();
  const TU = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
  const trash = [],
    keep = (x) => (trash.push(x), x);
  const tex = (w, h, format, extra = {}) =>
    dev.createTexture({ size: [w, h], format, usage: TU, label: 'spcards', ...extra });
  const bgOf = (layout, res) =>
    dev.createBindGroup({
      layout,
      entries: res.map((resource, binding) => ({
        binding,
        resource: resource instanceof GPUBuffer ? { buffer: resource } : resource,
      })),
    });
  const VS = GPUShaderStage.VERTEX,
    FS = GPUShaderStage.FRAGMENT;
  const OVER = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' };
  const tm = {};
  let tl = performance.now();
  const lap = (k) => {
    const n = performance.now();
    tm[k] = Math.round((tm[k] || 0) + n - tl);
    tl = n;
  };
  const info = new Map();
  let nid = 0;
  const PL = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VS, buffer: { type: 'uniform' } },
      { binding: 1, visibility: VS, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: FS, buffer: { type: 'storage' } },
    ],
  });
  const BL = dev.createBindGroupLayout({
    entries: [{ binding: 0, visibility: VS, buffer: { type: 'read-only-storage' } }],
  });
  const check = (e) => {
    let I = info.get(e);
    if (I) return I;
    I = { e, id: nid++, bad: null, job: null };
    info.set(e, I);
    try {
      const d = e.d,
        T = [...(d.fragment.targets || [])],
        z = d.depthStencil,
        b = T[0]?.blend;
      need(T.length === 2 && T[0] && T[0].format === FMT[0] && (!T[1] || T[1].writeMask === 0), 'colour-only targets');
      need(
        b?.color &&
          b.color.srcFactor === 'one' &&
          b.color.dstFactor === 'one-minus-src-alpha' &&
          (b.color.operation || 'add') === 'add',
        'premultiplied blending',
      );
      need(
        z &&
          z.format === ZF &&
          !z.depthWriteEnabled &&
          /^greater/.test(z.depthCompare || '') &&
          (d.multisample?.count || 1) === 1,
        'read-only depth',
      );
      need((d.primitive?.topology || 'triangle-list') === 'triangle-list', 'triangle list');
      const L = need(TAP.layouts.get(d.layout), 'known layout');
      need(L.length <= 3 && L[0] === r.frameLayout, 'free bind group');
      const vc = need(TAP.code.get(d.vertex.module), 'shader text'),
        fc = need(TAP.code.get(d.fragment.module), 'shader text');
      need(vc === fc, 'one shader module');
      I.A = analyse(vc, d.vertex.entryPoint, d.fragment.entryPoint);
      I.gi = L.length;
      I.L = L;
      I.T = T;
    } catch (err) {
      I.bad = msg(err);
    }
    return I;
  };
  const bakeTarget = [{ format: 'rgba16float', blend: { color: OVER, alpha: OVER } }];
  const bakePipe = (I) =>
    (I.bakeJob ||= (async () => {
      const d = I.e.d,
        bm = makeModule(dev, bakeCode(I.A, I.gi), 'spcardsBake');
      const bl = dev.createPipelineLayout({ bindGroupLayouts: [...I.L, BL] });
      return (I.bake = await makePipe(dev, {
        label: 'spcardsBake',
        layout: bl,
        vertex: { module: bm, entryPoint: 'scBakeV', constants: d.vertex.constants },
        primitive: { ...d.primitive, topology: 'triangle-list' },
        fragment: { module: bm, entryPoint: 'scBakeF', constants: d.fragment.constants, targets: bakeTarget },
      }));
    })());
  const frameOf = (g) => {
    const G = g && TAP.groups.get(g);
    const x = G && G.entries.find((q) => q.resource?.buffer === r.frameBuf);
    return x && x.binding === 0 && !x.resource.offset && G.layout === r.frameLayout ? G : null;
  };
  const reusable = (I) => {
    if (!(K.reuse > 0) || !frameOf(r.frameBG)) return false;
    const n = frameBytes(I.A.code);
    if (!(n > 0) || n > r.frameBuf.size || n > r.frameData.byteLength) return false;
    I.fb = n;
    try {
      return hostPlaced(I.A);
    } catch {
      return false;
    }
  };
  const pipesFor = (I) =>
    (I.job ||= (async () => {
      try {
        const d = I.e.d,
          vc = d.vertex.constants;
        const pl = dev.createPipelineLayout({ bindGroupLayouts: [...I.L, PL] });
        const place = (src) => {
          const pm = makeModule(dev, placeCode(I.A, I.gi, src), 'spcardsPlace');
          return makePipe(dev, {
            label: 'spcardsPlace',
            layout: pl,
            vertex: { module: pm, entryPoint: 'scPlaceV', constants: vc },
            primitive: { topology: 'point-list' },
            fragment: { module: pm, entryPoint: 'scPlaceF', targets: [{ format: 'rgba8unorm' }] },
          });
        };
        let short = null;
        try {
          short = onlyPlace(I.A);
        } catch {}
        const same = reusable(I)
          ? makePipe(dev, {
              label: 'spcardsBakeSame',
              layout: d.layout,
              vertex: d.vertex,
              primitive: { ...d.primitive, topology: 'triangle-list' },
              fragment: { ...d.fragment, targets: bakeTarget },
            }).then(
              (p) => (I.same = p),
              () => bakePipe(I),
            )
          : bakePipe(I);
        [I.place] = await Promise.all([short ? place(short).catch(() => place(null)) : place(null), same]);
      } catch (err) {
        I.bad = 'compile failed: ' + msg(err);
        R.note.push((I.e.label || '?') + ' left live: ' + I.bad);
      }
    })());
  let pool = null;
  const framesFor = (src, n, fb) => {
    if (!pool || pool.src !== src || pool.n < n || pool.fb < fb) {
      if (pool) pool.b.destroy();
      const cap = Math.max(n, 256),
        stride = Math.ceil(fb / 256) * 256;
      const b = dev.createBuffer({
        size: cap * stride,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        label: 'spcardsFrames',
      });
      pool = { src, n: cap, fb, stride, b, a: new Float32Array((cap * stride) / 4), g: [] };
    }
    const G = frameOf(src),
      Q = pool;
    while (Q.g.length < n) {
      const offset = Q.g.length * Q.stride;
      Q.g.push(
        dev.createBindGroup({
          layout: G.layout,
          entries: G.entries.map((x) => ({
            binding: x.binding,
            resource:
              x.binding === 0
                ? { buffer: Q.b, offset, size: Math.ceil(Q.fb / 16) * 16 }
                : x.resource?.buffer
                  ? Object.fromEntries(Object.entries(x.resource).filter(([, v]) => v !== undefined))
                  : x.resource,
          })),
        }),
      );
    }
    return Q;
  };
  const MAXI = clamp(+K.most || 48, 3, 600);
  const meshy = new Set();
  const card = (d) => {
    if (d.n > MAXI || !d.n) return null;
    const e = entryOf(d.p),
      I = e && info.get(e);
    return I && I.want && !I.bad ? I : null;
  };
  const groupAt = (d, g) => d['g' + g];
  const instBuf = (I, d) => {
    const e = TAP.groups.get(groupAt(d, I.A.inst.g))?.entries.find((x) => x.binding === I.A.inst.b);
    return e?.resource?.buffer ? e.resource : null;
  };
  const groupsFor = (I, d, instB) => {
    const out = [];
    for (let k = 1; k < I.gi; k++) {
      let g = groupAt(d, k);
      if (k === I.A.inst.g) {
        const G = need(TAP.groups.get(g), 'known bind group');
        g = dev.createBindGroup({
          layout: G.layout,
          entries: G.entries.map((x) =>
            x.binding === I.A.inst.b
              ? { binding: x.binding, resource: { buffer: instB } }
              : {
                  binding: x.binding,
                  resource: x.resource?.buffer
                    ? Object.fromEntries(Object.entries(x.resource).filter(([, v]) => v !== undefined))
                    : x.resource,
                },
          ),
        });
      }
      out[k] = g;
    }
    return out;
  };
  const idxCache = new Map();
  const indices = async (d) => {
    if (!d.ix) return Array.from({ length: d.n }, (_, i) => d.f0 + i);
    let a = idxCache.get(d.ib);
    if (!a) {
      need(d.ib.usage & 4, 'readable index buffer');
      a = { raw: await read(d.ib, 0, d.ib.size) };
      idxCache.set(d.ib, a);
    }
    const k = d.ibf + d.ibo,
      ix = (a[k] ||=
        d.ibf === 'uint16'
          ? new Uint16Array(a.raw, d.ibo, (a.raw.byteLength - d.ibo) >> 1)
          : new Uint32Array(a.raw, d.ibo));
    return Array.from(ix.subarray(d.f0, d.f0 + d.n), (v) => v + d.bv);
  };
  const keyOf = (I, d, w, o) => {
    let h =
      Math.imul(Math.imul(Math.imul(2166136261 ^ I.id, 16777619) ^ d.f0, 16777619) ^ (d.n + d.bv * 31), 16777619) >>> 0;
    const n = I.A.inst.stride >> 2;
    for (let i = 0; i < n; i++) h = Math.imul(h ^ w[o + i], 16777619) >>> 0;
    return h + ':' + w[o] + ':' + (n > 1 ? w[o + n - 1] : 0) + ':' + (n > 2 ? w[o + 1] : 0);
  };
  const compJ = compile(dev, K.reuse > 0);
  const eight = !(K.bits > 8);
  const AF = eight ? 'rgba8unorm' : 'rgba16float',
    AV = eight ? 'rgba8unorm-srgb' : 'rgba16float';
  const LL = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VS | FS, buffer: { type: 'uniform' } },
      { binding: 1, visibility: FS, texture: { sampleType: 'float' } },
      { binding: 2, visibility: FS, sampler: { type: 'filtering' } },
    ],
  });
  const VSTR = 6;
  const ownJ = (async () => {
    const mm = makeModule(dev, K.reuse > 0 ? cleaned(MOVE) : MOVE, 'spcardsMove');
    const lm = [makeModule(dev, look(false), 'spcardsLook'), makeModule(dev, look(true), 'spcardsLookC')];
    const lay = dev.createPipelineLayout({ bindGroupLayouts: [LL] });
    const vbuf = [
      {
        arrayStride: VSTR * 4,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'float32x2' },
          { shaderLocation: 2, offset: 20, format: 'float32' },
        ],
      },
    ];
    const mk = (i, targets) =>
      makePipe(dev, {
        label: 'spcardsLook',
        layout: lay,
        vertex: { module: lm[i], entryPoint: 'vs', buffers: vbuf },
        primitive: { topology: 'triangle-list' },
        depthStencil: { format: ZF, depthWriteEnabled: false, depthCompare: 'greater' },
        fragment: { module: lm[i], entryPoint: 'fs', targets },
      });
    const probeT = [
      { format: FMT[0], blend: { color: OVER, alpha: OVER } },
      { format: FMT[1], writeMask: 0 },
    ];
    const [move, p0, p1] = await Promise.all([
      makePipe(dev, {
        label: 'spcardsMove',
        layout: 'auto',
        vertex: { module: mm, entryPoint: 'vs' },
        primitive: { topology: 'triangle-strip' },
        fragment: { module: mm, entryPoint: 'fs', targets: [{ format: AF }] },
      }),
      mk(0, probeT),
      mk(1, probeT),
    ]);
    const live = new Map();
    const liveFor = (T) => {
      const k = JSON.stringify(T);
      if (!live.has(k)) live.set(k, Promise.all([mk(0, T), mk(1, T)]));
      return live.get(k);
    };
    return { move, probe: [p0, p1], liveFor };
  })();
  ownJ.catch(noop);
  const shots = [];
  let used = 0;
  const __b1 = !(
    ctx?.options?.spb1 === false ||
    ctx?.options?.spb1 === 0 ||
    (ctx?.options?.tune?.['spb1.on'] !== undefined && !(+ctx.options.tune['spb1.on'] > 0)) ||
    (ctx?.options?.tune?.['spb1.cards'] !== undefined && !(+ctx.options.tune['spb1.cards'] > 0))
  );
  const BUDGET =
    clamp(
      __b1 && +K.mb === 40
        ? !(
            ctx?.options?.spb2 === false ||
            ctx?.options?.spb2 === 0 ||
            (ctx?.options?.tune?.['spb2.on'] !== undefined && !(+ctx.options.tune['spb2.on'] > 0)) ||
            (ctx?.options?.tune?.['spb2.cards'] !== undefined && !(+ctx.options.tune['spb2.cards'] > 0))
          )
          ? 100
          : 72
        : +K.mb || 40,
      4,
      200,
    ) * 1e6;
  const BPT = eight ? 4 : 8;
  const U = new Float32Array(24);
  const setU = (C, vp, sharp = C.sharp) => {
    U.set(vp, 0);
    const s = K.sharp >= 0 && sharp === C.sharp ? +K.sharp : sharp;
    U.set([1 / C.W, 1 / C.H, clamp(s, 0, 1), s <= 1 ? 0.5 : 0.5 + 0.7 * (s - 1), C.W, C.H, 0, 0], 16);
    dev.queue.writeBuffer(C.u, 0, U);
  };
  const draw = (p, C, pipe) => {
    p.setPipeline(pipe);
    p.setBindGroup(0, C.g);
    p.setVertexBuffer(0, C.vb);
    p.draw(C.n);
  };
  let outT = null;
  try {
    lean();
    const list = [];
    for (const s of shots0) {
      const a = Math.max(s.t0, cut.t0),
        b = Math.min(s.t1, cut.t1);
      if (!(b - a > 0.3)) continue;
      const n = clamp(Math.ceil((b - a) * 4), 8, 20),
        smp = [];
      for (let i = 0; i <= n; i++) {
        const t = i === 0 ? a : a + (b - a) * (0.001 + (0.998 * i) / n),
          c = camAt(t);
        if (c.shotId !== undefined && c.shotId !== s.id) continue;
        smp.push({ t, c, f: nrm(sub3(c.target, c.position)) });
      }
      if (smp.length >= 3) list.push({ id: s.id, a, b, smp });
    }
    need(list.length, 'shots');
    step(list[0].smp[0].t);
    const least = +K.least || 24;
    const found = [];
    const tally = new Map(),
      few = [];
    for (const S of list) {
      const q = S.smp[S.smp.length >> 1],
        f = step(q.t, q.c);
      S.n = 0;
      for (const c of cands) {
        const rec = grab(c, f);
        if (rec.bad) {
          c.bad = 'unexpected ' + rec.bad;
          continue;
        }
        let n = 0;
        const seq = [],
          cnt = new Map();
        for (const d of rec.list) {
          if (!d.n || !d.c) continue;
          let I = null;
          if (lodOn) {
            const e = entryOf(d.p);
            if (e) {
              let t = tally.get(e);
              if (!t) tally.set(e, (t = [0, 0]));
              t[d.n > MAXI ? 1 : 0] += d.n * d.c;
            }
          }
          if (d.n <= MAXI) {
            const e = entryOf(d.p);
            I = e ? check(e) : null;
            if (I?.bad) I = null;
          }
          if (I) {
            const ib = instBuf(I, d);
            if (!ib || !(ib.buffer.usage & 4) || ib.buffer.size > 8e6) {
              I.bad = 'no readable instance buffer';
              I = null;
            } else mirror(ib.buffer);
          }
          const l = seq[seq.length - 1];
          if (l && l[0] === I) l[1] += d.c;
          else seq.push([I, d.c]);
          if (!I) continue;
          n += d.c;
          cnt.set(I, (cnt.get(I) || 0) + d.c);
          for (const g of [d.g1, d.g2])
            for (const x of TAP.groups.get(g)?.entries || []) {
              const b = x.resource?.buffer;
              if (b && b.usage & 64 && b.size <= 16384 && b !== r.frameBuf) c.ubufs.add(mirror(b));
            }
        }
        if (n >= least) found.push({ S, c, n, seq, cnt });
      }
    }
    for (const [e, [a, b]] of tally)
      if (a && b > a * 4) {
        meshy.add(e);
        const I = info.get(e);
        if (I) {
          I.bad ||= 'draws mostly long meshes';
          few.push(I);
        }
      }
    if (few.length)
      for (let i = found.length - 1; i >= 0; i--) {
        const F = found[i];
        if (!few.some((I) => F.cnt.has(I))) continue;
        for (const I of few) {
          F.n -= F.cnt.get(I) || 0;
          F.cnt.delete(I);
        }
        F.seq = F.seq.map(([I, k]) => [I && few.includes(I) ? null : I, k]);
        if (F.n < least) found.splice(i, 1);
      }
    const whole = (seq, on) => {
      let s = 0;
      for (const [I] of seq) {
        if (I && on.has(I)) {
          if (s === 2) return false;
          s = 1;
        } else if (s === 1) s = 2;
      }
      return true;
    };
    const use = [];
    for (const F of found) {
      if (whole(F.seq, new Set(F.cnt.keys()))) use.push(F);
      else {
        F.S.apart = true;
        R.tried.push(`${F.S.id} ${F.c.name}: cards drawn apart`);
      }
    }
    const most = new Map(),
      sum = new Map();
    for (const F of use)
      for (const [I, n] of F.cnt) {
        most.set(I, Math.max(most.get(I) || 0, n));
        sum.set(I, (sum.get(I) || 0) + n);
      }
    const all = [...sum.values()].reduce((a, b) => a + b, 0),
      on = new Set(sum.keys());
    const minor = [...on]
      .filter((I) => most.get(I) < least && sum.get(I) <= all * 0.05)
      .sort((a, b) => sum.get(a) - sum.get(b));
    if (minor.length && on.size > 1) {
      const seqs = use.map((F) => F.seq);
      for (const F of use)
        for (const q of [F.S.smp[0], F.S.smp[F.S.smp.length - 1]]) {
          const rec = grab(F.c, glance(q.t, q.c));
          seqs.push(
            rec.list
              .filter((d) => d.n && d.c)
              .map((d) => [d.n <= MAXI && !meshy.has(entryOf(d.p)) ? info.get(entryOf(d.p)) || null : null, d.c]),
          );
        }
      for (const I of minor) {
        if (on.size < 2) break;
        on.delete(I);
        if (seqs.every((s) => whole(s, on) || !whole(s, new Set([...on, I]))))
          R.note.push((I.e.label || '?') + ' left live: few cards');
        else on.add(I);
      }
    }
    for (const F of use) {
      let n = 0;
      for (const [I, k] of F.cnt)
        if (on.has(I)) {
          n += k;
          I.want = true;
          pipesFor(I);
        }
      if (n >= least) {
        F.c.want = true;
        F.S.n += n;
      }
    }
    lap('find');
    if (between) {
      release();
      try {
        r.resetHistory?.();
      } catch {}
      r.frameIndex = f0;
      const w0 = performance.now();
      await between();
      R.waited = Math.round(performance.now() - w0);
      tl = performance.now();
      need(r.width === FW && r.height === FH, 'steady frame size');
      for (const c of cands) c.dr = c.m.drawTransparent;
      lean();
    }
    for (const S of list) if (!S.n && !S.apart) R.tried.push(`${S.id}: few cards`);
    const todo = list
      .filter((S) => S.n)
      .sort((x, y) => (__b1 ? (y.id === 'hunt') - (x.id === 'hunt') : 0) || y.n - x.n);
    if (todo.length) {
      const [boundsP, probeP] = await compJ,
        own = await ownJ;
      await Promise.all([...info.values()].map((I) => I.job));
      const liveP = new Map();
      for (const I of info.values()) if (I.want && !I.bad) liveP.set(I, await own.liveFor(I.T));
      lap('compile');
      const smp_ = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
      const BS = 8,
        BX = Math.ceil(FW / BS),
        BY = Math.ceil(FH / BS),
        grey = 0.5 / exposure;
      const pu = keep(buf(new Float32Array([exposure, BS, BX, BY]), GPUBufferUsage.UNIFORM));
      const pv = keep(tex(FW, FH, FMT[1])).createView();
      const pA = keep(tex(FW, FH, FMT[0])).createView(),
        pB = keep(tex(FW, FH, FMT[0])).createView();
      const pn = BX * BY * 32,
        pout = keep(dev.createBuffer({ size: pn, usage: SB })),
        prds = [0, 1, 2].map(() =>
          keep(dev.createBuffer({ size: pn, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST })),
        );
      const pg = bgOf(probeP.getBindGroupLayout(0), [pA, pB, pout, pu]);
      const tpass = (e, view) => {
        const p = e.beginRenderPass({
          colorAttachments: [
            { view, clearValue: [grey, grey, grey, 0], loadOp: 'clear', storeOp: 'store' },
            { view: pv, clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'discard' },
          ],
          depthStencilAttachment: { view: r.views.depth, depthReadOnly: true },
        });
        p.setBindGroup(0, r.frameBG);
        return p;
      };
      const probe = async (fa, fb, slot = 0) => {
        const prd = prds[slot];
        const e = dev.createCommandEncoder();
        if (fa) {
          const p = tpass(e, pA);
          fa(p);
          p.end();
        }
        {
          const p = tpass(e, pB);
          fb(p);
          p.end();
        }
        const c = e.beginComputePass();
        c.setPipeline(probeP);
        c.setBindGroup(0, pg);
        c.dispatchWorkgroups(Math.ceil(BX / 8), Math.ceil(BY / 8));
        c.end();
        e.copyBufferToBuffer(pout, 0, prd, 0, pn);
        dev.queue.submit([e.finish()]);
        await prd.mapAsync(GPUMapMode.READ);
        const A = new Float32Array(prd.getMappedRange().slice(0));
        prd.unmap();
        let s = 0,
          n = 0,
          big = 0,
          ea = 0,
          eb = 0,
          blot = 0;
        for (let o = 0; o < A.length; o += 8) {
          const w = Math.min(1, A[o + 2]),
            d = A[o] * 255;
          s += d;
          if (w < 0.01) continue;
          n += w;
          if (d > 16) big += w;
          ea += A[o + 4];
          eb += A[o + 5];
        }
        for (let k = BX; k < BX * BY - 1; k++) {
          const o = k * 8 + 1,
            x = (Math.abs(A[o] + A[o + 8] + A[o - BX * 8] + A[o - BX * 8 + 8]) / 4) * 255;
          if (x > blot) blot = x;
        }
        return {
          err: n > 1 ? s / n : 0,
          big: n > 1 ? big / n : 0,
          blot,
          cov: n / (BX * BY),
          det: ea > 0 ? eb / ea : 1,
          mean: s / (BX * BY),
        };
      };
      const costOf = async (fn) => {
        const run = async (k) => {
          const e = dev.createCommandEncoder(),
            p = tpass(e, pB);
          for (let i = 0; i < k; i++) fn(p);
          p.end();
          const t = performance.now();
          dev.queue.submit([e.finish()]);
          await dev.queue.onSubmittedWorkDone();
          return performance.now() - t;
        };
        {
          const e = dev.createCommandEncoder(),
            p = tpass(e, pB);
          fn(p);
          p.end();
          dev.queue.submit([e.finish()]);
        }
        await dev.queue.onSubmittedWorkDone();
        let best = Infinity;
        for (let i = 0; i < 2; i++) {
          const a = await run(0),
            b = await run(4);
          best = Math.min(best, (b - a) / 4);
          if (i === 0 && best > 2 * K.cost) break;
        }
        return Math.max(0, best);
      };
      let outF = r.outFormat || r.swapFormat,
        postOk =
          !!(
            outF &&
            r.outW &&
            r.outH &&
            typeof r.stages.post.encode === 'function' &&
            typeof r.stages.post.blurAt === 'function'
          ) && K.post > 0,
        postTried = false;
      const blurOf = async (q, z) => {
        if (!postOk) return -1;
        const go = () => {
          r.resetHistory?.();
          r.frameIndex = 100;
          occl = full = true;
          try {
            r.render(q.c, q.t, 1 / 60, { outView: outT.v, jitterIdx: 0 });
          } finally {
            occl = full = false;
            r.resetHistory?.();
          }
        };
        try {
          if (!postTried) {
            postTried = true;
            let ok = false;
            for (const fm of [...new Set([outF, 'rgba8unorm', 'bgra8unorm'])]) {
              outT?.t.destroy();
              const t = tex(r.outW, r.outH, fm);
              outT = { t, v: t.createView() };
              dev.pushErrorScope('validation');
              let good = true;
              try {
                go();
              } catch {
                good = false;
              }
              const err = await dev.popErrorScope();
              if (good && !err) {
                ok = true;
                break;
              }
            }
            if (!ok) {
              postOk = false;
              return -1;
            }
          } else go();
          let off = false;
          try {
            off = typeof r.stages.post.lens === 'function' && !r.stages.post.lens(r.cur);
          } catch {}
          const sc = 1080 / (r.scale < 1 ? r.outH || FH : FH);
          return off ? 0 : Math.max(0, +r.stages.post.blurAt(z) || 0) * sc;
        } catch {
          postOk = false;
          return -1;
        }
      };
      const PW_ = 2048,
        placeT = keep(tex(PW_, 512, 'rgba8unorm')).createView();
      const maxDim = Math.min(8192, dev.limits.maxTextureDimension2D || 8192);
      for (const S of todo) {
        if (used > BUDGET * 0.92) {
          R.tried.push(`${S.id}: no memory left`);
          continue;
        }
        const N = S.smp.length;
        let lo3 = [1e9, 1e9, 1e9],
          hi3 = [-1e9, -1e9, -1e9],
          fs = [0, 0, 0],
          fov = 9;
        for (const q of S.smp) {
          fov = Math.min(fov, q.c.fovY);
          for (let i = 0; i < 3; i++) {
            lo3[i] = Math.min(lo3[i], q.c.position[i]);
            hi3[i] = Math.max(hi3[i], q.c.position[i]);
            fs[i] += q.f[i];
          }
        }
        const ctr = lo3.map((v, i) => (v + hi3[i]) / 2),
          fw = nrm(fs);
        let at = N >> 1,
          bd = 1e9;
        S.smp.forEach((q, k) => {
          const d = len3(sub3(q.c.position, ctr)) + (1e-3 * Math.abs(k - N / 2)) / N + 0.01 * len3(sub3(q.f, fw));
          if (d < bd) {
            bd = d;
            at = k;
          }
        });
        const mid = S.smp[at],
          eye = mid.c.position,
          ty = Math.tan(fov / 2),
          dens = FH / (2 * ty);
        let mv = 0,
          cs = 1;
        for (const q of S.smp) {
          const o = sub3(q.c.position, eye),
            al = dot3(o, fw),
            d2 = dot3(o, o);
          mv = Math.max(mv, Math.sqrt(Math.max(0, d2 - al * al)) + Math.abs(al) * ty);
          cs = Math.min(cs, dot3(q.f, fw));
        }
        if (Math.acos(clamp(cs, -1, 1)) > fov * ASP * 0.5) {
          R.tried.push(`${S.id}: camera turns too far`);
          continue;
        }
        const per = new Map(
          cands
            .filter((c) => !c.bad && c.want)
            .map((c) => [c, { items: [], byKey: new Map(), u: [], bad: null, maxN: 0 }]),
        );
        const frames = [];
        step(mid.t, mid.c);
        for (const q of S.smp) {
          const f = glance(q.t, q.c);
          frames.push(r.frameData.slice(0, 256));
          for (const [c, M] of per) {
            if (M.bad) continue;
            const rec = grab(c, f);
            if (rec.bad) {
              M.bad = rec.bad;
              continue;
            }
            M.u.push([...c.ubufs].map((b) => b.f.slice()));
            const cur = [];
            let state = 0;
            for (const d of rec.list) {
              if (!d.n || !d.c) continue;
              const I = card(d);
              if (!I) {
                if (state === 1) state = 2;
                continue;
              }
              if (state === 2) {
                M.bad = 'cards drawn apart';
                break;
              }
              if (d.ix && IW.n(d.ib) > 1) {
                M.bad = 'index list rewritten per frame';
                break;
              }
              state = 1;
              const ib = instBuf(I, d),
                m = ib && TAP.mir.get(ib.buffer);
              if (!m) {
                M.bad = 'instance buffer not readable';
                break;
              }
              if (M.ibuf && M.ibuf.buffer !== ib.buffer) {
                M.bad = 'several instance buffers';
                break;
              }
              if (!m.n) {
                m.u.set(new Uint8Array(await read(ib.buffer, 0, ib.buffer.size)));
                m.n = 1;
              }
              M.ibuf = ib;
              const sw = I.A.inst.stride >> 2,
                base = (ib.offset || 0) >> 2;
              for (let k = 0; k < d.c; k++) {
                const o = base + (d.i0 + k) * sw,
                  key = keyOf(I, d, m.w, o);
                let it = M.byKey.get(key);
                if (!it) {
                  it = { key, I, d, rec: m.w.slice(o, o + sw), fresh: true };
                  M.byKey.set(key, it);
                }
                cur.push(it);
              }
            }
            if (!M.items.length) {
              M.items = cur.slice();
              cur.forEach((it) => (it.fresh = false));
            } else if (cur.some((it) => it.fresh)) {
              const pos = new Map(M.items.map((it, i) => [it, i])),
                ins = new Map();
              let a_ = -1;
              for (const it of cur) {
                if (it.fresh) {
                  it.fresh = false;
                  let l = ins.get(a_);
                  if (!l) ins.set(a_, (l = []));
                  l.push(it);
                } else a_ = pos.get(it);
              }
              const out = [...(ins.get(-1) || [])];
              M.items.forEach((it, i) => {
                out.push(it);
                const l = ins.get(i);
                if (l) for (const x of l) out.push(x);
              });
              M.items = out;
            }
            M.maxN = Math.max(M.maxN, cur.length);
          }
        }
        lap('gather');
        const guardI = [];
        for (const k of ['sunDir', 'sunColor'])
          if (O[k] !== undefined && O[k] < 250) guardI.push(O[k], O[k] + 1, O[k] + 2);
        const guard = guardI.map((i) => {
          let lo = Infinity,
            hi = -Infinity;
          for (const F of frames) {
            lo = Math.min(lo, F[i]);
            hi = Math.max(hi, F[i]);
          }
          return [i, lo, hi];
        });
        const SH = { id: S.id, t0: S.a - 1e-3, t1: S.b + 1e-3, guard, mods: new Map() };
        for (const [c, M] of per) {
          if (M.bad) {
            R.tried.push(`${S.id} ${c.name}: ${M.bad}`);
            continue;
          }
          if (M.items.length < least) continue;
          if (__flPlan?.mods && __flPlan.mods[S.id] !== c.name) {
            R.tried.push(`${S.id} ${c.name}: left out by the plan`);
            continue;
          }
          const made = [],
            tmp = [];
          try {
            need(M.items.length <= M.maxN * 3 + 16, 'steady draw list');
            const pipes = new Set(M.items.map((it) => it.I.e));
            const mine = (l) => l.filter((d) => pipes.has(entryOf(d.p)));
            let f = step(mid.t, mid.c, true);
            const hostL = mine(grab(c, f).list);
            const cost =
              __flPlan && __flPlan.keepShots.includes(S.id)
                ? 1
                : K.cost > 0
                  ? await costOf((p) => replay(p, hostL))
                  : 1;
            lap('cost');
            need(
              cost >= (+K.cost || 0) ||
                (!(
                  ctx?.options?.spb2 === false ||
                  ctx?.options?.spb2 === 0 ||
                  (ctx?.options?.tune?.['spb2.on'] !== undefined && !(+ctx.options.tune['spb2.on'] > 0)) ||
                  (ctx?.options?.tune?.['spb2.cards'] !== undefined && !(+ctx.options.tune['spb2.cards'] > 0))
                ) &&
                  /^(catch|listen)$/.test(S.id)),
              `cheap cards (${cost.toFixed(2)} ms)`,
            );
            const byI = new Map();
            for (const it of M.items) {
              let G = byI.get(it.I);
              if (!G) byI.set(it.I, (G = { I: it.I, items: [], d: it.d }));
              it.slot = G.items.length;
              it.G = G;
              G.items.push(it);
            }
            const triCache = new Map();
            for (const G of byI.values()) {
              const sw = G.I.A.inst.stride >> 2,
                rec = new Uint32Array(G.items.length * sw);
              G.items.forEach((it, i) => rec.set(it.rec, i * sw));
              G.instB = buf(rec);
              tmp.push(G.instB);
              G.gs = groupsFor(G.I, G.d, G.instB);
              for (const it of G.items) {
                const k = it.d.f0 + ':' + it.d.n + ':' + it.d.bv + ':' + it.d.ix;
                let T = triCache.get(k);
                if (!T) {
                  const ix = await indices(it.d),
                    vs = [...new Set(ix)],
                    at_ = new Map(vs.map((v, i) => [v, i]));
                  triCache.set(k, (T = { ix, vs, tri: ix.map((v) => at_.get(v)) }));
                }
                it.T = T;
              }
            }
            const V = mlook(eye, fw, mid.c.up || [0, 1, 0]);
            const keepF = r.frameData.slice();
            const aim = (P) => {
              const F = r.frameData,
                VP = mmul(P, V);
              F.set(keepF);
              F.set(V, O.view);
              F.set(P, O.proj);
              F.set(VP, O.viewProj);
              F.set(minv(VP), O.invViewProj);
              F.set(VP, O.viewProjNJ);
              F.set(VP, O.prevViewProjNJ);
              F.set(eye, O.camPos);
              F.set(fw, O.camFwd);
              F.set([0, 0, 0, 0], O.jitter);
              dev.queue.writeBuffer(r.frameBuf, 0, F);
              return VP;
            };
            const unaim = () => {
              r.frameData.set(keepF);
              dev.queue.writeBuffer(r.frameBuf, 0, r.frameData);
            };
            const bind = (p, G, g) => {
              p.setBindGroup(0, G.d.g0 || r.frameBG);
              for (let k = 1; k < G.I.gi; k++) if (G.gs[k]) p.setBindGroup(k, G.gs[k]);
              p.setBindGroup(G.I.gi, g);
            };
            const P0 = mproj(-1, 1, -1, 1, NEAR);
            try {
              aim(P0);
              for (const G of byI.values()) {
                let n = 0;
                for (const it of G.items) {
                  it.v0 = n;
                  n += it.T.vs.length;
                }
                need(n <= PW_ * 512, 'bounded card count');
                const jobs = new Uint32Array(n * 2);
                for (const it of G.items)
                  it.T.vs.forEach((v, i) => {
                    jobs[(it.v0 + i) * 2] = v;
                    jobs[(it.v0 + i) * 2 + 1] = it.slot;
                  });
                const u = buf(new Uint32Array([PW_, 512, 0, 0]), GPUBufferUsage.UNIFORM),
                  jb = buf(jobs),
                  out = dev.createBuffer({ size: n * 16, usage: SB });
                tmp.push(u, jb, out);
                const e = dev.createCommandEncoder(),
                  p = e.beginRenderPass({ colorAttachments: [{ view: placeT, loadOp: 'clear', storeOp: 'discard' }] });
                p.setPipeline(G.I.place);
                bind(p, G, bgOf(PL, [u, jb, out]));
                p.draw(n);
                p.end();
                dev.queue.submit([e.finish()]);
                G.pos = read(out, 0, n * 16).then((a) => {
                  G.P = new Float32Array(a);
                });
                if (c.named) {
                  const pg_ = bgOf(PL, [u, jb, out]);
                  G.place = () => {
                    const e2 = dev.createCommandEncoder(),
                      p2 = e2.beginRenderPass({
                        colorAttachments: [{ view: placeT, loadOp: 'clear', storeOp: 'discard' }],
                      });
                    p2.setPipeline(G.I.place);
                    bind(p2, G, pg_);
                    p2.draw(n);
                    p2.end();
                    dev.queue.submit([e2.finish()]);
                    return read(out, 0, n * 16).then((a) => new Float32Array(a));
                  };
                }
              }
              await Promise.all([...byI.values()].map((G) => G.pos));
            } finally {
              unaim();
            }
            if (c.named) {
              const sigOf = (g) =>
                drawSig(grab(c, g), (d) => {
                  const I = card(d),
                    ib = I && instBuf(I, d),
                    m = ib && TAP.mir.get(ib.buffer);
                  if (!m) return null;
                  const sw = I.A.inst.stride >> 2;
                  return [m.w, ((ib.offset || 0) >> 2) + d.i0 * sw, d.c * sw];
                });
              const sig0 = sigOf(step(mid.t, mid.c)),
                pend = [];
              need(sig0 !== null, 'still geometry');
              for (const g of moments(S, mid.c, (t, cm, on) => step(t, cm, false, on))) {
                if (sigOf(g) !== sig0) {
                  pend.push(false);
                  break;
                }
                keepF.set(r.frameData);
                aim(P0);
                try {
                  for (const G of byI.values())
                    pend.push(
                      G.place().then(
                        (D) => samePlace(G.P, D, 4, 0.25 / dens),
                        () => false,
                      ),
                    );
                } finally {
                  unaim();
                }
              }
              const held_ = (await Promise.all(pend)).every(Boolean);
              lap('holds');
              need(held_, 'still geometry');
            }
            const depths = [];
            for (const it of M.items) {
              const D = it.G.P,
                vs = it.T.vs.map((_, i) => {
                  const o = (it.v0 + i) * 4,
                    x = D[o],
                    y = D[o + 1],
                    z = D[o + 2],
                    w = D[o + 3];
                  if (!Number.isFinite(x + y + z + w) || w === 0 || (x === 0 && y === 0 && (z < 0 || z > w)))
                    return null;
                  need(w > NEAR * 2, 'cards in front of the eye');
                  return [x / w, y / w, 1 / w];
                });
              it.tris = [];
              let x0 = 1e9,
                y0 = 1e9,
                x1 = -1e9,
                y1 = -1e9,
                ws = 0;
              for (let i = 0; i + 2 < it.T.tri.length; i += 3) {
                const t = [vs[it.T.tri[i]], vs[it.T.tri[i + 1]], vs[it.T.tri[i + 2]]];
                if (t.some((v) => !v)) {
                  if (t.some((v) => v)) it.mixed = true;
                  continue;
                }
                const ar = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[2][0] - t[0][0]) * (t[1][1] - t[0][1]);
                if (Math.abs(ar) < 1e-14) continue;
                it.tris.push(t);
                for (const v of t) {
                  x0 = Math.min(x0, v[0]);
                  x1 = Math.max(x1, v[0]);
                  y0 = Math.min(y0, v[1]);
                  y1 = Math.max(y1, v[1]);
                  ws += 1 / v[2];
                }
              }
              if (it.tris.length) {
                it.bb = [x0, y0, x1, y1];
                it.z = ws / (it.tris.length * 3);
                depths.push(it.z);
              }
            }
            need(depths.length, 'visible cards');
            depths.sort((a, b) => a - b);
            const dn = depths[Math.floor(depths.length * 0.02)],
              dm = depths[depths.length >> 1];
            const par = (mv * dens) / dn;
            need(par <= ((+K.move || 40) * FH) / 972, `little travel (${par.toFixed(0)} px)`);
            let ex0 = 1e9,
              ex1 = -1e9,
              ey0 = 1e9,
              ey1 = -1e9;
            for (const q of S.smp) {
              const rt = nrm(cross(q.f, q.c.up || [0, 1, 0])),
                u = cross(rt, q.f),
                t_y = Math.tan(q.c.fovY / 2),
                t_x = t_y * ASP;
              for (const dist of [Math.max(1, depths[0] * 0.8), 30000])
                for (const sx of [-1, 1])
                  for (const sy of [-1, 1]) {
                    const p = [0, 1, 2].map(
                      (i) => q.c.position[i] + dist * (q.f[i] + sx * t_x * rt[i] + sy * t_y * u[i]),
                    );
                    const vx = V[0] * p[0] + V[4] * p[1] + V[8] * p[2] + V[12],
                      vy = V[1] * p[0] + V[5] * p[1] + V[9] * p[2] + V[13],
                      vz = -(V[2] * p[0] + V[6] * p[1] + V[10] * p[2] + V[14]);
                    need(vz > dist * 0.2, 'views that overlap');
                    ex0 = Math.min(ex0, vx / vz);
                    ex1 = Math.max(ex1, vx / vz);
                    ey0 = Math.min(ey0, vy / vz);
                    ey1 = Math.max(ey1, vy / vz);
                  }
            }
            const mg = 6 / dens;
            ex0 -= mg;
            ex1 += mg;
            ey0 -= mg;
            ey1 += mg;
            lap('place');
            const blur = await blurOf(mid, dm);
            lap('blur');
            const b_ = Math.max(0, blur);
            let res =
              (+K.res || 1) * (b_ < 1 ? 1.3 : b_ < 3 ? 1.3 - 0.15 * (b_ - 1) : Math.max(0.75, 1 - 0.06 * (b_ - 3)));
            let est = 0;
            for (const it of M.items)
              if (it.bb)
                est +=
                  Math.max(0, Math.min(it.bb[2], ex1) - Math.max(it.bb[0], ex0)) *
                  Math.max(0, Math.min(it.bb[3], ey1) - Math.max(it.bb[1], ey0));
            est *= dens * dens;
            const room = Math.min(BUDGET - used, BUDGET * 0.6);
            const wantB = est * res * res * 0.8 * BPT;
            if (wantB > room) {
              const s = Math.sqrt(room / wantB);
              need(s > 0.75, `room in memory (${(wantB / 1e6).toFixed(0)} MB)`);
              res *= s;
            }
            const k = dens * res;
            const PAD = 2;
            const GW = (ex1 - ex0) * k,
              GH = (ey1 - ey0) * k;
            const live = [];
            for (const it of M.items) {
              if (!it.bb) continue;
              const gx0 = Math.max(0, Math.floor((it.bb[0] - ex0) * k)),
                gx1 = Math.min(Math.ceil(GW), Math.ceil((it.bb[2] - ex0) * k));
              const gy0 = Math.max(0, Math.floor((ey1 - it.bb[3]) * k)),
                gy1 = Math.min(Math.ceil(GH), Math.ceil((ey1 - it.bb[1]) * k));
              if (gx1 <= gx0 || gy1 <= gy0) continue;
              Object.assign(it, { gx: gx0, gy: gy0, w: gx1 - gx0, h: gy1 - gy0 });
              need(it.w <= maxDim && it.h <= maxDim, 'cards of bounded size');
              live.push(it);
            }
            need(live.length, 'cards in view');
            const SA = shelves(live, maxDim);
            need(SA.H <= maxDim && SA.W * SA.H <= 40e6, `bounded atlas (${SA.W}x${SA.H})`);
            let same = live.length <= 6000 && [...byI.keys()].every((I) => I.same) && !!frameOf(r.frameBG);
            if (same)
              for (const G of byI.values()) {
                if (G.d.g0 && G.d.g0 !== r.frameBG) same = false;
                for (const it of G.items)
                  if (it.w && it.mixed) {
                    same = false;
                    break;
                  }
                if (!same) break;
              }
            if (!same) await Promise.all([...byI.keys()].map(bakePipe));
            else R.same = (R.same || 0) + 1;
            f = step(mid.t, mid.c);
            keepF.set(r.frameData);
            const sc = tex(SA.W, SA.H, 'rgba16float');
            tmp.push(sc);
            const scv = sc.createView();
            try {
              const VP = aim(P0);
              if (same) {
                const fb = Math.max(...[...byI.keys()].map((I) => I.fb)),
                  Q = framesFor(r.frameBG, live.length, fb),
                  S4 = Q.stride / 4,
                  F4 = r.frameData.subarray(0, fb / 4);
                const M4 = new Float64Array(16);
                M4[11] = 0;
                M4[14] = 0.5;
                M4[15] = 1;
                live.forEach((it, i) => {
                  const ox = it.x - it.gx - ex0 * k,
                    oy = it.y - it.gy + ey1 * k;
                  M4[0] = (2 * k) / SA.W;
                  M4[5] = (2 * k) / SA.H;
                  M4[12] = (2 * ox) / SA.W - 1;
                  M4[13] = 1 - (2 * oy) / SA.H;
                  Q.a.set(F4, i * S4);
                  Q.a.set(mmul(M4, VP), i * S4 + O.viewProj);
                });
                dev.queue.writeBuffer(Q.b, 0, Q.a, 0, live.length * S4);
                const e = dev.createCommandEncoder(),
                  p = e.beginRenderPass({
                    colorAttachments: [{ view: scv, clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store' }],
                  });
                let cur = null,
                  ci = null,
                  cio = -1,
                  cif = null;
                live.forEach((it, i) => {
                  const G = it.G,
                    d = it.d;
                  if (G !== cur) {
                    cur = G;
                    p.setPipeline(G.I.same);
                    for (let q = 1; q < G.I.gi; q++) if (G.gs[q]) p.setBindGroup(q, G.gs[q]);
                  }
                  p.setBindGroup(0, Q.g[i]);
                  p.setScissorRect(it.x, it.y, it.w, it.h);
                  if (d.ix) {
                    if (d.ib !== ci || d.ibo !== cio || d.ibf !== cif) {
                      ci = d.ib;
                      cio = d.ibo;
                      cif = d.ibf;
                      if (d.ibs === undefined) p.setIndexBuffer(ci, cif, cio);
                      else p.setIndexBuffer(ci, cif, cio, d.ibs);
                    }
                    p.drawIndexed(d.n, 1, d.f0, d.bv, it.slot);
                  } else p.draw(d.n, 1, d.f0, it.slot);
                });
                p.end();
                dev.queue.submit([e.finish()]);
              } else {
                for (const G of byI.values()) {
                  const A = new Float32Array(G.items.length * 8);
                  G.items.forEach((it, i) => {
                    if (!it.w) {
                      A.set([0, 0, 5, 5, 0, 0, 0, 0], i * 8);
                      return;
                    }
                    const ox = it.x - it.gx - ex0 * k,
                      oy = it.y - it.gy + ey1 * k;
                    A.set(
                      [
                        (2 * k) / SA.W,
                        (2 * k) / SA.H,
                        (2 * ox) / SA.W - 1,
                        1 - (2 * oy) / SA.H,
                        it.x,
                        it.y,
                        it.x + it.w,
                        it.y + it.h,
                      ],
                      i * 8,
                    );
                  });
                  const rb = buf(A);
                  tmp.push(rb);
                  G.bg = bgOf(BL, [rb]);
                  G.runs = [];
                  for (const it of G.items) {
                    if (!it.w) continue;
                    const l = G.runs[G.runs.length - 1];
                    if (l && l.T === it.T && l.s + l.n === it.slot) l.n++;
                    else G.runs.push({ T: it.T, d: it.d, s: it.slot, n: 1 });
                  }
                }
                const e = dev.createCommandEncoder();
                {
                  const p = e.beginRenderPass({
                    colorAttachments: [{ view: scv, clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'store' }],
                  });
                  for (const G of byI.values()) {
                    p.setPipeline(G.I.bake);
                    bind(p, G, G.bg);
                    for (const q of G.runs) {
                      const d = q.d;
                      if (d.ix) {
                        if (d.ibs === undefined) p.setIndexBuffer(d.ib, d.ibf, d.ibo);
                        else p.setIndexBuffer(d.ib, d.ibf, d.ibo, d.ibs);
                        p.drawIndexed(d.n, q.n, d.f0, d.bv, q.s);
                      } else p.draw(d.n, q.n, d.f0, q.s);
                    }
                  }
                  p.end();
                }
                dev.queue.submit([e.finish()]);
              }
            } finally {
              unaim();
            }
            const rects = new Uint32Array(live.length * 4);
            live.forEach((it, i) => rects.set([it.x, it.y, it.w, it.h], i * 4));
            const rcb = buf(rects),
              bo = dev.createBuffer({ size: live.length * 32, usage: SB });
            tmp.push(rcb, bo);
            {
              const e = dev.createCommandEncoder(),
                p = e.beginComputePass();
              p.setPipeline(boundsP);
              p.setBindGroup(0, bgOf(boundsP.getBindGroupLayout(0), [scv, rcb, bo]));
              p.dispatchWorkgroups(Math.min(1024, live.length), Math.ceil(live.length / 1024));
              p.end();
              dev.queue.submit([e.finish()]);
            }
            const raw = await read(bo, 0, live.length * 32),
              BU = new Uint32Array(raw),
              BF = new Float32Array(raw);
            lap('bake');
            const fin = [];
            live.forEach((it, i) => {
              const o = i * 8;
              if (!BU[o + 5]) return;
              const q = {
                it,
                sx: it.x,
                sy: it.y,
                sw: it.w,
                sh: it.h,
                bx: BU[o],
                by: BU[o + 1],
                bw: BU[o + 2] - BU[o],
                bh: BU[o + 3] - BU[o + 1],
                max: BF[o + 4],
              };
              q.w = q.bw + 2 * PAD;
              q.h = q.bh + 2 * PAD;
              fin.push(q);
            });
            need(fin.length, 'cards that show');
            const FA = shelves(fin, maxDim);
            need(FA.H <= maxDim, 'bounded atlas');
            const bytes = FA.W * FA.H * BPT;
            need(used + bytes <= BUDGET * 1.1, `room in memory (${(bytes / 1e6).toFixed(1)} MB)`);
            const J = new ArrayBuffer(fin.length * 64),
              JI = new Int32Array(J),
              JF = new Float32Array(J);
            const verts = [],
              outline = [];
            const invV = minv(V);
            for (let i = 0; i < fin.length; i++) {
              const q = fin[i],
                it = q.it;
              q.g = eight ? Math.max(q.max, 1e-4) : 1;
              JI.set([q.sx, q.sy, q.sw, q.sh, q.x, q.y, q.w, q.h], i * 16);
              JF.set([q.bx - PAD, q.by - PAD, 1 / q.g, eight ? 1 : 0], i * 16 + 8);
              JI.set([outline.length / 6, it.tris.length], i * 16 + 12);
              const cx0 = Math.max(0, q.bx - 1),
                cy0 = Math.max(0, q.by - 1),
                cx1 = Math.min(q.sw, q.bx + q.bw + 1),
                cy1 = Math.min(q.sh, q.by + q.bh + 1);
              for (const t of it.tris) {
                let P = t.map((v) => [(v[0] - ex0) * k - it.gx, (ey1 - v[1]) * k - it.gy, v[2]]);
                for (const v of P) outline.push(v[0], v[1]);
                if (P.some((v) => v[0] < cx0 || v[0] > cx1 || v[1] < cy0 || v[1] > cy1))
                  P = clipPoly(P, cx0, cy0, cx1, cy1);
                if (P.length < 3) continue;
                const out = P.map((v) => {
                  const w = 1 / v[2],
                    X = ((v[0] + it.gx) / k + ex0) * w,
                    Y = (ey1 - (v[1] + it.gy) / k) * w,
                    Z = -w;
                  return [
                    invV[0] * X + invV[4] * Y + invV[8] * Z + invV[12],
                    invV[1] * X + invV[5] * Y + invV[9] * Z + invV[13],
                    invV[2] * X + invV[6] * Y + invV[10] * Z + invV[14],
                    (q.x + PAD + v[0] - q.bx) / FA.W,
                    (q.y + PAD + v[1] - q.by) / FA.H,
                    q.g,
                  ];
                });
                for (let j = 1; j + 1 < out.length; j++) verts.push(...out[0], ...out[j], ...out[j + 1]);
              }
            }
            need(verts.length, 'geometry');
            const at_ = tex(FA.W, FA.H, AF, eight ? { viewFormats: [AV] } : {});
            made.push(at_);
            {
              const jb = buf(new Uint8Array(J)),
                ob = buf(new Float32Array(outline)),
                mu = buf(new Float32Array([FA.W, FA.H, 0, 0]), GPUBufferUsage.UNIFORM);
              tmp.push(jb, ob, mu);
              const e = dev.createCommandEncoder(),
                p = e.beginRenderPass({
                  colorAttachments: [
                    {
                      view: at_.createView({ format: AF }),
                      clearValue: [0, 0, 0, 0],
                      loadOp: 'clear',
                      storeOp: 'store',
                    },
                  ],
                });
              p.setPipeline(own.move);
              p.setBindGroup(0, bgOf(own.move.getBindGroupLayout(0), [scv, ob, jb, mu]));
              p.draw(4, fin.length);
              p.end();
              dev.queue.submit([e.finish()]);
            }
            const VD = new Float32Array(verts);
            const C = {
              W: FA.W,
              H: FA.H,
              n: verts.length / VSTR,
              vb: buf(VD, GPUBufferUsage.VERTEX),
              u: dev.createBuffer({ size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
              sharp: b_ < 1.5 ? 1 : 0,
              pipes,
              keys: new Set(M.items.map((it) => it.key)),
              ibuf: M.ibuf,
            };
            made.push(C.vb, C.u);
            C.g = bgOf(LL, [C.u, at_.createView({ format: AV }), smp_]);
            C.bytes = bytes + VD.byteLength;
            lap('pack');
            const tolE = +K.err || 1;
            const ok = (w) => w.err <= 6 * tolE && w.big <= 0.04 * tolE && w.blot <= 40 * tolE;
            let worst = { err: 1, big: 0, blot: 0, cov: 0.1, mean: 0.1 },
              d0 = 1,
              d1 = 1;
            if (__flPlan && __flPlan.sharp[S.id] !== undefined) {
              C.sharp = __flPlan.sharp[S.id];
            } else {
              const lookP = (s) => own.probe[s > 0 ? 1 : 0];
              const sieveAt = (kk, slot) => {
                const q = S.smp[kk],
                  g = step(q.t, q.c, true),
                  dl = mine(grab(c, g).list),
                  vp = g.viewProj.slice();
                setU(C, vp, C.sharp);
                return probe(
                  (p) => replay(p, dl),
                  (p) => draw(p, C, lookP(C.sharp)),
                  slot,
                ).then((j) => {
                  j.vp = vp;
                  return j;
                });
              };
              const again = (j, s) => {
                setU(C, j.vp, s);
                return probe(null, (p) => draw(p, C, lookP(s)));
              };
              const ks = [...new Set([0, N - 1, Math.round(N * 0.75)])].filter((x) => x !== at);
              if (!ks.length) ks.push(at);
              worst = { err: 0, big: 0, blot: 0, cov: 0, mean: 0 };
              let cal = null;
              for (const j of await Promise.all(ks.map(sieveAt))) {
                cal = j;
                for (const x in worst) worst[x] = Math.max(worst[x], j[x]);
              }
              lap('sieve');
              d0 = cal.det;
              d1 = cal.det;
              if (ok(worst) && K.cal > 0 && cal.cov > 0.002 && b_ < 3) {
                const aimR = +K.aim || 1,
                  s0 = C.sharp,
                  r0 = cal.det;
                if (Math.abs(r0 - aimR) > 0.01 && !(s0 === 0 && r0 > aimR)) {
                  const s1 = r0 < aimR ? Math.min(2, s0 + 1) : 0;
                  const r1 = (await again(cal, s1)).det;
                  const [sa, ra, sb, rb] = s1 > s0 ? [s0, r0, s1, r1] : [s1, r1, s0, r0];
                  if (rb - ra > 0.005) {
                    C.sharp = clamp(sa + ((sb - sa) * (aimR - ra)) / (rb - ra), sa, sb);
                    if (C.sharp < 0.15) C.sharp = 0;
                    d1 = ra + ((rb - ra) * (C.sharp - sa)) / (sb - sa);
                  }
                }
              }
              lap('tune');
            }
            R.tried.push(
              `${S.id} ${c.name}: ${M.items.length}->${fin.length} cards ${cost.toFixed(2)}ms ${dn.toFixed(0)}-${dm.toFixed(0)}m p${par.toFixed(1)} b${blur.toFixed(1)} r${res.toFixed(2)} ${FA.W}x${FA.H} ${(C.bytes / 1e6).toFixed(1)}MB cov ${(worst.cov * 100).toFixed(0)}% err ${worst.err.toFixed(1)}/${(worst.big * 100).toFixed(1)}%/${worst.blot.toFixed(0)} m${worst.mean.toFixed(2)} s${C.sharp.toFixed(2)} d${d0.toFixed(3)}>${d1.toFixed(3)}`,
            );
            need(ok(worst), 'close match');
            need(worst.cov > 0.003, 'cards in sight');
            C.live = liveP.get(M.items[0].I);
            C.rng = M.u[0].map((a, b) => {
              const lo = a.slice(),
                hi = a.slice();
              for (const u of M.u) {
                const x = u[b];
                for (let i = 0; i < a.length; i++) {
                  if (x[i] < lo[i]) lo[i] = x[i];
                  if (x[i] > hi[i]) hi[i] = x[i];
                }
              }
              return { lo, hi };
            });
            C.params =
              c.m.params && typeof c.m.params === 'object'
                ? Object.entries(c.m.params).filter(([, v]) => typeof v === 'number')
                : [];
            used += C.bytes;
            SH.mods.set(c, C);
            R.stretches.push({
              shot: S.id,
              t0: +(S.a - cut.t0).toFixed(2),
              t1: +(S.b - cut.t0).toFixed(2),
              mod: c.name,
              pipes: [...byI.keys()].map((I) => I.e.label).join(' '),
              cards: fin.length,
              mb: +(C.bytes / 1e6).toFixed(1),
              err: +worst.err.toFixed(1),
              look: `${b_.toFixed(1)}/${res.toFixed(2)}/${C.sharp.toFixed(2)}/${d1.toFixed(3)}`,
            });
          } catch (e) {
            made.forEach((b) => b.destroy());
            if (!/close match/.test(msg(e))) R.tried.push(`${S.id} ${c.name}: ${msg(e)}`);
          } finally {
            tmp.forEach((b) => b.destroy());
          }
        }
        if (SH.mods.size) shots.push(SH);
      }
    }
    for (const I of info.values())
      if (I.bad && !/compile/.test(I.bad)) R.note.push((I.e.label || '?') + ' left live: ' + I.bad);
    R.mb = +(used / 1e6).toFixed(1);
    R.state = 'built';
    R.lap = tm;
  } finally {
    release();
    trash.forEach((x) => x.destroy());
    outT?.t.destroy();
    pool?.b.destroy();
    try {
      r.resetHistory?.();
    } catch {}
    r.frameIndex = f0;
    IW.stop();
  }
  if (!shots.length) return;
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
    const S = shots.find((s) => s.id === c.shotId && f.time >= s.t0 && f.time < s.t1);
    if (!S) return null;
    if (r.width !== FW || r.height !== FH) {
      R.miss = 'size';
      return (cur = { S, off: true });
    }
    const a = camAt(f.time);
    if (
      len3(sub3(a.position, c.position)) > 1e-3 ||
      len3(sub3(a.target, c.target)) > 1e-3 ||
      Math.abs(a.fovY - c.fovY) > 1e-4
    ) {
      R.miss = 'camera';
      return (cur = { S, off: true });
    }
    for (const [i, lo, hi] of S.guard)
      if (outside(r.frameData[i], lo, hi)) {
        R.miss = 'light';
        return (cur = { S, off: true });
      }
    for (const C of S.mods.values()) setU(C, f.viewProj);
    return (cur = { S, off: false });
  };
  const served = new Set(shots.flatMap((S) => [...S.mods.keys()]));
  for (const c of served) {
    const bufs = [...c.ubufs],
      ver = c.H?.ver ? c.H.ver() : 0;
    c.m.drawTransparent = function (p, f) {
      let C = null,
        dl = null;
      try {
        const s = c.dead ? null : pick(f),
          V = s && s.S.mods.get(c);
        if (V) {
          R.total++;
          if (!s.off) {
            let ok = true;
            for (let b = 0; b < bufs.length && ok; b++) {
              const x = bufs[b].f,
                { lo, hi } = V.rng[b];
              for (let i = 0; i < x.length; i++)
                if ((x[i] < lo[i] || x[i] > hi[i]) && outside(x[i], lo[i], hi[i])) {
                  ok = false;
                  R.miss = c.name + ' uniform ' + i;
                  break;
                }
            }
            if (ok)
              for (const [k, v] of V.params)
                if (c.m.params[k] !== v) {
                  ok = false;
                  R.miss = c.name + ' param ' + k;
                  break;
                }
            if (ok && c.H?.ver && c.H.ver() !== ver) {
              ok = false;
              R.miss = c.name + ' detail changed';
            }
            if (ok) {
              const rec = grab(c, f);
              if (rec.bad) {
                ok = false;
                R.miss = rec.bad;
              } else {
                dl = rec.list;
                const m = TAP.mir.get(V.ibuf.buffer);
                let sig = m.n * 7919 + dl.length;
                for (const d of dl) sig = (sig * 31 + d.n + d.c * 7 + d.f0) % 1e9;
                if (sig !== V.sig) {
                  V.sig = sig;
                  V.ok = true;
                  let state = 0;
                  outer: for (const d of dl) {
                    if (!d.n || !d.c) continue;
                    const e = entryOf(d.p);
                    if (!V.pipes.has(e)) {
                      if (state === 1) state = 2;
                      continue;
                    }
                    if (state === 2) {
                      V.ok = false;
                      break;
                    }
                    state = 1;
                    const I = info.get(e),
                      sw = I.A.inst.stride >> 2,
                      base = (instBuf(I, d).offset || 0) >> 2;
                    for (let k = 0; k < d.c; k++)
                      if (!V.keys.has(keyOf(I, d, m.w, base + (d.i0 + k) * sw))) {
                        V.ok = false;
                        break outer;
                      }
                  }
                }
                if (!V.ok) {
                  ok = false;
                  R.miss = c.name + ' draws';
                }
              }
              if (ok) C = V;
            }
          }
        }
      } catch (e) {
        c.dead = true;
        C = null;
        R.why.push(c.name + ' off: ' + msg(e));
        console.warn('[spcards] ' + c.name + ' off:', e?.stack || e);
      }
      if (!C) return c.dr.call(this, p, f);
      R.served++;
      let i = 0;
      while (i < dl.length && !C.pipes.has(entryOf(dl[i].p))) i++;
      if (i === dl.length) return c.dr.call(this, p, f);
      if (i) replay(p, dl.slice(0, i));
      const s = K.sharp >= 0 ? +K.sharp : C.sharp;
      draw(p, C, C.live[s > 0 ? 1 : 0]);
      p.setBindGroup(0, dl[i].g0 || r.frameBG);
      const rest = dl.slice(i).filter((d) => !C.pipes.has(entryOf(d.p)));
      if (rest.length) replay(p, rest);
    };
  }
  Object.defineProperty(R, 'dev', { value: { shots, cands, info }, configurable: true });
}
