//
//
//
//
import * as WG from './wgsl.js';
import * as HK from './hooks.js';
import { NE, NS, AW, AH, PG, NL, T0 } from './wgsl.js';
import { MANAGE, MAXM, BATCH, NB, NBLK, FW, FH, CTL, FIT, NFIT, WORDS, FITS } from './manage.js';
import { genCode, deriveCode, spans } from './bake.js';
import { hookEngine, kindOf, patched } from './hooks.js';
import * as shots from '../../shots.js';

//
const opt = (u) => import(u).catch(() => null);
const mods = Promise.all([
  opt('./gen/granite.js'),
  opt('./gen/ground.js'),
  opt('../../vista/open-cam.js'),
  opt('../eng/open-spread-cull.js'),
]);

const DEF = {
  on: 1,
  gain: 1,
  bias: 0.6,
  debug: 0,
  cap: 12,
  every: 3,
  fade: 14,
  blend: 0.7,
  margin: 0.06,
  ahead: 1.2,
  pre: 16,
  skipPast: 1,
  preLod: 1,
  direct: 16,
  settleFills: 2,
  cull: 1,
  fit: 1,
  late: 0.3,
  freeCap: 40,
  freeFade: 8,
  exact: 1,
  plain: 1,
  rest: 1,
  pace: 1,
  parts: 2,
  knob: [1, 1, 1, 1],
  knob2: [1, 1, 1, 1],
};
const U_ = GPUBufferUsageC();
function GPUBufferUsageC() {
  return { MAP: 1, SRC: 4, DST: 8, UNI: 64, STO: 128, IND: 256 };
}

let R = null;
const enabled = (eng) => !eng.baking && +(eng.query?.get?.('tex') ?? 1) !== 0;

function invert(m) {
  const a = [];
  for (let r = 0; r < 4; r++) {
    a.push([m[r], m[4 + r], m[8 + r], m[12 + r], 0, 0, 0, 0]);
    a[r][4 + r] = 1;
  }
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    const d = a[c][c] || 1e-30;
    for (let k = 0; k < 8; k++) a[c][k] /= d;
    for (let r = 0; r < 4; r++)
      if (r !== c) {
        const f = a[r][c];
        if (f) for (let k = 0; k < 8; k++) a[r][k] -= f * a[c][k];
      }
  }
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r][4 + c];
  return o;
}
function planes(m) {
  const r = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const R4 = [r(0), r(1), r(2), r(3)];
  const c = (a, b, s) => {
    const p = a.map((v, i) => v + s * b[i]);
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    return p.map((v) => v / l);
  };
  return [c(R4[3], R4[0], 1), c(R4[3], R4[0], -1), c(R4[3], R4[1], 1), c(R4[3], R4[1], -1), c(R4[3], R4[2], -1)];
}

const OWNED = [
  'atlas',
  'ub',
  'tab',
  'req',
  'slots',
  'ctl',
  'miss',
  'jobs',
  'args',
  'ind',
  'scr',
  'seen',
  'mu',
  'stg',
  'bu',
];
function release(r) {
  for (const k of OWNED)
    try {
      r[k]?.destroy();
    } catch {}
  for (const t of r.fb || [])
    try {
      t.destroy();
    } catch {}
}
function alloc(dev, eng) {
  const L = dev.limits;
  if (!FITS) throw new Error('layout out of range');
  if (
    L.maxTextureDimension2D < Math.max(AW, AH) ||
    L.maxStorageBuffersPerShaderStage < 8 ||
    L.maxStorageBufferBindingSize < NE * 8 ||
    L.maxComputeWorkgroupStorageSize < NS * 4 + 4200
  )
    throw new Error('device limits too low');
  const buf = (size, usage, label) => dev.createBuffer({ label, size, usage });
  const S = U_.STO | U_.DST | U_.SRC;
  const atlas = dev.createTexture({ label: 'tex-pool', size: [AW, AH, 2], format: 'rgba8unorm', usage: 4 | 8 | 2 | 1 });
  const view = atlas.createView({ dimension: '2d-array' });
  return {
    dev,
    eng,
    atlas,
    view,
    ub: buf(64, U_.UNI | U_.DST, 'tex-u'),
    tab: buf((Math.max(FIT, NE) + 1) * 8, S, 'tex-table'),
    seen: buf(NFIT * WORDS * 4, S, 'tex-seen'),
    req: buf(NE * 8, S, 'tex-req'),
    slots: buf(NS * 16, S, 'tex-slots'),
    ctl: buf(CTL.size * 4, S, 'tex-ctl'),
    miss: buf((NBLK * 4 + MAXM) * 4, S, 'tex-miss'),
    jobs: buf(NS * 16, S, 'tex-jobs'),
    args: buf(NB * 48, S, 'tex-args'),
    ind: buf(NB * 48, U_.IND | U_.DST, 'tex-ind'),
    scr: buf(BATCH * PG * PG * 4, S, 'tex-scratch'),
    bytes: AW * AH * 8 + NE * 16 + NFIT * WORDS * 4 + BATCH * PG * PG * 4 + (NBLK * 4 + MAXM) * 4,
  };
}

//
const native = (dev, k) => (globalThis.GPUDevice?.prototype?.[k] || dev[k]).bind(dev);
async function pipe(dev, code, entry, layout, label) {
  const module = native(dev, 'createShaderModule')({ code, label });
  try {
    return await native(dev, 'createComputePipelineAsync')({ label, layout, compute: { module, entryPoint: entry } });
  } catch (e) {
    const i = await module.getCompilationInfo();
    const L = code.split('\n');
    throw new Error(
      label +
        ': ' +
        (i.messages
          .filter((m) => m.type === 'error')
          .slice(0, 4)
          .map((m) => `${m.message} @ ${L[m.lineNum - 1]}`)
          .join(' | ') || e.message),
    );
  }
}

async function build(r) {
  const d = r.dev,
    C = 4;
  const [granite, ground] = await mods;
  const st = (binding, type = 'storage') => ({ binding, visibility: C, buffer: { type } });
  r.mL = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: C, buffer: { hasDynamicOffset: true } },
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((b) => st(b)),
    ],
  });
  r.fL = d.createBindGroupLayout({
    entries: [0, 1].map((binding) => ({ binding, visibility: C, texture: { sampleType: 'unfilterable-float' } })),
  });
  r.gL = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: C, buffer: { hasDynamicOffset: true } },
      st(1, 'read-only-storage'),
      st(2, 'read-only-storage'),
      st(3),
      {
        binding: 4,
        visibility: C,
        storageTexture: { access: 'write-only', format: 'rgba8unorm', viewDimension: '2d-array' },
      },
    ],
  });
  const L1 = d.createPipelineLayout({ bindGroupLayouts: [r.mL] }),
    L2 = d.createPipelineLayout({ bindGroupLayouts: [r.mL, r.fL] }),
    LG = d.createPipelineLayout({ bindGroupLayouts: [r.gL] });
  const soft = (p, i) =>
    p.catch((e) => {
      r.errors.push(String(e.message));
      console.warn('tex: generator ' + i + ' off: ' + e.message);
      return null;
    });
  const HR = spans([granite, ground]);
  const gen = (m, i, n) =>
    soft(
      (async () => {
        if (!m?.WGSL) throw new Error(n + ' missing');
        return pipe(d, genCode(m.WGSL, i, HR), 'txMain', LG, 'tex-gen-' + n);
      })(),
      i,
    );
  const mm = native(d, 'createShaderModule')({ code: MANAGE, label: 'tex-manage' }),
    mkc = native(d, 'createComputePipelineAsync');
  const mp = (entry, layout = L1) =>
    mkc({ label: 'tex-' + entry, layout, compute: { module: mm, entryPoint: entry } }).catch(() =>
      pipe(d, MANAGE, entry, layout, 'tex-' + entry),
    );
  const [demand0, demand, choose, decode, reset, gather, scan, emit, assign, count, derive, g0, g1] = await Promise.all(
    [
      mp('demand0', L2),
      mp('demand', L2),
      mp('choose'),
      mp('decode', L2),
      mp('reset'),
      mp('gather'),
      mp('scan'),
      mp('emit'),
      mp('assign'),
      mp('count'),
      pipe(d, deriveCode(), 'txMain', LG, 'tex-derive'),
      gen(granite, 0, 'granite'),
      gen(ground, 1, 'ground'),
    ],
  );
  r.off = (g0 ? 0 : 1) | (g1 ? 0 : 2);
  if (r.off === 3) throw new Error('no generator');
  r.P = { demand0, demand, choose, decode, reset, gather, scan, emit, assign, count, derive, g: [g0, g1] };
  const mk = (format, usage = 16 | 4 | 1) => d.createTexture({ label: 'tex-fb', size: [FW, FH], format, usage });
  r.fb = [mk('rgba16float'), mk('rg16float'), mk('depth32float', 16)];
  r.fbv = r.fb.map((t) => t.createView());
  r.mu = d.createBuffer({ size: 256 * 8, usage: U_.UNI | U_.DST });
  r.stg = d.createBuffer({ size: 4096 * 5, usage: U_.SRC | U_.DST });
  const E = (b, i) => ({ binding: i, resource: { buffer: b } });
  r.mG = d.createBindGroup({
    layout: r.mL,
    entries: [
      { binding: 0, resource: { buffer: r.mu, size: 64 } },
      ...[r.tab, r.req, r.slots, r.ctl, r.miss, r.jobs, r.args, r.seen].map((b, i) => E(b, i + 1)),
    ],
  });
  r.fG = d.createBindGroup({ layout: r.fL, entries: [0, 1].map((i) => ({ binding: i, resource: r.fbv[i] })) });
  //
  r.strides = [BATCH, 8, 16, 32];
  r.bu = d.createBuffer({ size: 256 * NB * r.strides.length, usage: U_.UNI | U_.DST });
  const bu = new Uint32Array(64 * NB * r.strides.length);
  r.strides.forEach((z, i) => {
    for (let b = 0; b < NB; b++) {
      bu[(i * NB + b) * 64] = b * BATCH;
      bu[(i * NB + b) * 64 + 1] = z;
    }
  });
  d.queue.writeBuffer(r.bu, 0, bu);
  r.gG = d.createBindGroup({
    layout: r.gL,
    entries: [
      { binding: 0, resource: { buffer: r.bu, size: 16 } },
      E(r.jobs, 1),
      E(r.ctl, 2),
      E(r.scr, 3),
      { binding: 4, resource: r.view },
    ],
  });
}

const bind = (ub, view, tab) => [
  { binding: 60, visibility: 2, layout: { buffer: {} }, resource: { buffer: ub } },
  { binding: 61, visibility: 2, layout: { texture: { viewDimension: '2d-array' } }, resource: view },
  { binding: 62, visibility: 2, layout: { buffer: { type: 'read-only-storage' } }, resource: { buffer: tab } },
];
//
function idle(dev) {
  const t = dev.createTexture({ label: 'tex-none', size: [1, 1, 2], format: 'rgba8unorm', usage: 4 });
  return bind(
    dev.createBuffer({ size: 64, usage: 64 }),
    t.createView({ dimension: '2d-array' }),
    dev.createBuffer({ size: 16, usage: 128 }),
  );
}
function stop(r, e, enc) {
  r.ok = false;
  r.dead = true;
  r.errors.push(String(e?.message || e));
  console.warn('tex off: ' + (e?.message || e));
  //
  try {
    enc?.clearBuffer(r.ub);
  } catch {}
  try {
    r.dev.queue.writeBuffer(r.ub, 0, new Float32Array(16));
  } catch {}
}

export default {
  name: 'tex',
  bindings(dev, lt, eng) {
    R = null;
    if (!enabled(eng)) return [];
    let r;
    try {
      r = alloc(dev, eng);
    } catch (e) {
      console.warn('tex off: ' + (e?.message || e));
      return idle(dev);
    }
    R = r;
    r.errors = [];
    r.ready = build(r)
      .then(() => {
        if (!r.dead) r.ok = true;
      })
      .catch((e) => stop(r, e));
    try {
      hookEngine(eng);
    } catch (e) {
      stop(r, e);
    }
    return bind(r.ub, r.view, r.tab);
  },
  async init(eng) {
    const r = R;
    if (!r || r.eng !== eng) return null;
    try {
      const [, , CAM, SPREAD] = await mods;
      const h = start(r, eng, CAM || {}, SPREAD || {});
      const f = h.beforeMain;
      h.beforeMain = (e, fr) => {
        if (r.dead) return;
        try {
          f(e, fr);
        } catch (x) {
          stop(r, x, e);
        }
      };
      return h;
    } catch (e) {
      stop(r, e);
      return null;
    }
  },
};

function start(r, eng, CAM, SPREAD) {
  const d = r.dev,
    K = { ...DEF, knob: DEF.knob.slice(), knob2: DEF.knob2.slice() };
  for (const k of ['gain', 'bias', 'debug', 'cap', 'every']) {
    const v = eng.query?.get?.('tex.' + k);
    if (v != null) K[k] = +v;
  }
  let now = 2000,
    live = false,
    last = null,
    since = 99,
    ring = 0,
    force = false,
    pre = null,
    updates = 0,
    fills = 0,
    skipped = 0,
    autoBias = 0,
    stat = null,
    reading = false,
    pendFill = 0,
    drain = 0;
  const one = [null];
  let empty = 0,
    past = false,
    late = false,
    early = 0,
    gap = 0,
    lastShown = 0,
    pin = 0,
    lastA = null,
    held = false;
  const U = new Float32Array(16);
  let freeView = false;
  //
  //
  let quiet = false,
    due = null,
    filled = false,
    rested = 0,
    want = 1,
    Q = 1,
    loose = false,
    eased = false;
  const qBias = () => 1 - Q,
    qReach = () => (Q >= 1 ? 1 : 0.35 + 0.65 * Q);
  const qCap = (n) => (Q >= 1 ? n : Math.max(2, Math.round(n * (0.25 + 0.75 * Q))));
  const fillU = (mode) => {
    U.set([
      K.on ? K.gain : 0,
      K.bias + autoBias + qBias(),
      K.debug,
      mode,
      now,
      1 / Math.max(freeView ? Math.min(K.fade, K.freeFade) : K.fade, 1),
      qReach(),
      K.blend,
      ...K.knob,
      ...K.knob2,
    ]);
    return U;
  };
  let list = null,
    nDraw = 0;
  const targets = () => {
    if (!list || nDraw !== eng.drawables.length) {
      nDraw = eng.drawables.length;
      list = eng.drawables.filter(
        (x) =>
          x.layer === 'opaque' &&
          (x.code ? kindOf(x.code) && !/plant|scrub|grass|shrub/.test(x.label) : x.label === 'lod-rock'),
      );
    }
    return list;
  };
  //
  //
  const FADE = +(WG.FADE1 ?? (Array.isArray(WG.FADE) ? WG.FADE[1] : WG.FADE)) || 0.32;
  const spread = () => !!SPREAD.fieldOn?.();
  const nearFade = (k) => {
    let f = FADE;
    try {
      const x = targets().find((y) => y.code && kindOf(y.code)[0] === k);
      if (!x) return FADE;
      const keep = { ...patched };
      let src = '';
      try {
        src = HK.patch ? HK.patch(x.code, '', x.label) || '' : '';
      } finally {
        for (const q in patched) delete patched[q];
        Object.assign(patched, keep);
      }
      if (/txU\.b\.z/.test(src)) cullQ = true;
      const m = [...src.matchAll(/thOn = 1\.0 - smoothstep\([\d.]+, ([\d.]+), thFoot\(/g)].map((q) => +q[1]);
      if (m.length && (src.match(/thOn = /g) || []).length - 2 <= m.length) f = Math.min(f, Math.max(...m));
      //
      const sets = [...src.matchAll(/(?<!fn )thSet\(([^;]*?)\);/g)].map((q) => q[1].split(',').map((v) => v.trim()));
      if (
        HK.LOOK?.rockEnd > 0 &&
        sets.length &&
        !src.includes('thAlb = alb') &&
        !/(?<!fn )thMix\(/.test(src) &&
        sets.every((a) => a.length === 6 && a.slice(2).every((v) => +v === 0))
      )
        f = Math.min(f, HK.LOOK.rockEnd);
    } catch {}
    return f;
  };
  let fades = null;
  let cullQ = /txU\.b\.z/.test(WG.TEX_WGSL || '');
  const qCull = () => (cullQ ? qReach() : 1);
  const reach = (F, foot) => (foot * qCull() * (Math.hypot(F[33], F[37], F[41]) || 2) * F[77]) / 2;
  //
  let slackKey = '',
    slack = 0,
    ascOff = null;
  const slackAt = (e, R) => {
    if (!spread()) return 0;
    if (!SPREAD.hasField?.()) return 1e9;
    const k = e.map((v) => Math.round(v / 50)).join() + ':' + Math.round(Math.log2(R) * 2);
    if (k !== slackKey) {
      slackKey = k;
      slack = 0;
      const b = SPREAD.backAt ? SPREAD.backAt(e[0], e[1], e[2]) : e,
        g = Math.min(R, 3000) / 2;
      for (let i = -2; i <= 2; i++)
        for (let j = -2; j <= 2; j++)
          slack = Math.max(slack, Math.hypot(...SPREAD.moveAt(b[0] + i * g, b[1], b[2] + j * g)));
      slack = slack * 1.25 + 50 + g * 0.25;
    }
    return slack;
  };
  const within = (view, F, R) => {
    const x = F[35],
      y = F[39],
      z = F[43],
      l = Math.hypot(x, y, z) || 1;
    return { ...view, planes: [...view.planes, [-x / l, -y / l, -z / l, R + slackAt(view.camPos, R) - F[47] / l]] };
  };
  //
  const PLAIN = new Set(['land', 'drape', 'wground', 'river']);
  //
  function ascentIn(view, R) {
    const I = eng.ctx?.ascentCover?.R?.inst;
    if (!I || I.length % 16) return true;
    const e = view.camPos,
      P = view.planes,
      pad = 12,
      R2 = (R + pad) ** 2;
    let O = null;
    if (spread()) {
      if (!SPREAD.hasField?.() || !SPREAD.offsets) return true;
      O = (ascOff ||= SPREAD.offsets(I, I.length / 16, 16))();
    }
    for (let i = 0, j = 0; i < I.length; i += 16, j += 3) {
      const x = I[i] + (O ? O[j] : 0),
        y = I[i + 1] + (O ? O[j + 1] : 0),
        z = I[i + 2] + (O ? O[j + 2] : 0),
        dx = x - e[0],
        dy = y - e[1],
        dz = z - e[2];
      if (dx * dx + dy * dy + dz * dz > R2) continue;
      let out = false;
      for (let k = 0; k < P.length; k++) {
        const q = P[k];
        if (q[0] * x + q[1] * y + q[2] * z + q[3] < -pad) {
          out = true;
          break;
        }
      }
      if (!out) return true;
    }
    return false;
  }
  //
  function groundIn(view, F, R, pad = 8, slope = 0.2, N = 4) {
    let hAt = eng.ctx?.terrain?.heightAt;
    if (!hAt) return true;
    if (spread()) {
      if (!SPREAD.hasField?.()) return true;
      //
      const h0 = hAt,
        c = view.camPos,
        b = SPREAD.backAt ? SPREAD.backAt(c[0], c[1], c[2]) : c;
      let ox = b[0] - c[0],
        oz = b[2] - c[2];
      hAt = (x, z) => {
        let px = x + ox,
          pz = z + oz,
          h = h0(px, pz),
          o = SPREAD.moveAt(px, h, pz);
        for (let k = 0; k < 4; k++) {
          const ex = x - (px + o[0]),
            ez = z - (pz + o[2]);
          if (ex * ex + ez * ez < 1) break;
          px += ex * 0.8;
          pz += ez * 0.8;
          h = h0(px, pz);
          o = SPREAD.moveAt(px, h, pz);
        }
        ox = px - x;
        oz = pz - z;
        return h + o[1];
      };
    }
    const e = view.camPos,
      fl = Math.hypot(F[35], F[39], F[43]) || 1,
      rl = Math.hypot(F[32], F[36], F[40]) || 1,
      ul = Math.hypot(F[33], F[37], F[41]) || 1;
    const M = Math.round(N * 0.7);
    for (let j = -M; j <= M; j++)
      for (let i = -N; i <= N; i++) {
        const a = ((i / N) * 1.1) / (rl * rl),
          b = ((j / M) * 1.1) / (ul * ul);
        let dx = F[35] / fl + F[32] * a + F[33] * b,
          dy = F[39] / fl + F[36] * a + F[37] * b,
          dz = F[43] / fl + F[40] * a + F[41] * b;
        const dl = Math.hypot(dx, dy, dz);
        dx /= dl;
        dy /= dl;
        dz /= dl;
        for (let z = 1, n = 0; n < 80; n++) {
          const g = e[1] + dy * z - hAt(e[0] + dx * z, e[2] + dz * z);
          if (!(g > pad + z * slope)) return true;
          if (z >= R) break;
          z = Math.min(R, z + Math.max(2, g * 0.7, z * 0.03));
        }
      }
    return false;
  }
  //
  function plan(view, F, other) {
    const L =
      other && !K.preLod
        ? targets().filter((x) => x.code)
        : other && quiet
          ? targets().filter((x) => x.code && kindOf(x.code)[0] !== 'ascent')
          : targets();
    if (!K.cull || !view.planes) return L.map((x) => [x, view]);
    fades ||= { ascent: nearFade('ascent'), solids: nearFade('solids'), river: nearFade('river') };
    const R = reach(F, FADE) * 1.05,
      cut = within(view, F, R);
    //
    if (R < 4000 * qCull() && !groundIn(view, F, R, 10, 0.12, 6)) return null;
    const out = [];
    for (const x of L) {
      const k = x.code ? kindOf(x.code)[0] : 'lod';
      if (k === 'ascent' && !ascentIn(view, reach(F, fades.ascent))) continue;
      if (k === 'solids' && fades.solids < FADE && !groundIn(view, F, reach(F, fades.solids))) continue;
      out.push([
        x,
        k === 'river' && fades.river < FADE ? within(view, F, reach(F, fades.river) * 1.05) : PLAIN.has(k) ? cut : view,
      ]);
    }
    return out;
  }
  //
  const region = () => {
    ring = (ring + 1) & 7;
    return ring;
  };
  const mb = new ArrayBuffer(64),
    F0 = new Float32Array(256),
    mi = new Uint32Array(mb),
    mf = new Float32Array(mb);
  function params(g, o) {
    mi.fill(0);
    mi[0] = now;
    mi[1] = o.cap;
    mi[2] = o.mode;
    mi[3] = o.mode === 0 ? now : now - 1000;
    mi[4] = o.pin ?? pin;
    mf[5] = o.margin ?? K.margin * (o.mode === 0 ? 1.5 : 1);
    mf[6] = K.blend;
    mi[7] = o.mode === 2 ? NE : 0;
    mi[8] = now;
    mi[9] = o.stand ?? (o.mode === 0 ? 2 : 0);
    mi[10] = K.fit ? 1 : 0;
    mf[11] = K.margin;
    mi[12] = K.exact ? 1 : 0;
    mi[13] = r.off;
    mi[14] = o.keep ? 1 : 0;
    mi[15] = o.pace || 0;
    d.queue.writeBuffer(r.mu, g * 256, mb);
  }
  function update(e, view, o, other) {
    if (!other) {
      Q = want;
      o.free = loose;
    }
    const draws = plan(view, other || eng.U, !!other);
    if (!draws) {
      empty++;
      if (!other) {
        e.clearBuffer(r.req, 0, NE * 4);
        e.clearBuffer(r.tab, FIT * 8, 8);
        e.clearBuffer(r.ctl, CTL.fit * 4, 4);
        pin = now;
        if (o.mode === 1 && K.exact) manage(e, o);
      }
      return false;
    }
    const g = region(),
      so = (g & 3) * 4096;
    //
    const F = other || F0.subarray(0, eng.U.length);
    if (!other) F.set(eng.U);
    F.copyWithin(0, 32, 48);
    F.copyWithin(16, 32, 48);
    F.set(invert(F.subarray(32, 48)), 48);
    F[71] = 0;
    F[83] = F[67];
    if (o.parts > 1) {
      //
      const own = (x) => x.code && kindOf(x.code)[0] === 'ascent';
      const L = draws
          .filter((x) => !own(x[0]))
          .map((x) => [x, weight(x[0])])
          .sort((p, q) => q[1] - p[1]),
        W = new Array(o.parts).fill(0),
        share = W.map(() => []);
      for (const [x, w] of L) {
        let i = 0;
        for (let k = 1; k < o.parts; k++) if (W[k] < W[i]) i = k;
        W[i] += w;
        share[i].push(x);
      }
      const first = draws.filter((x) => own(x[0]));
      if (first.length) share.unshift(first);
      split = { share, o, F: F.slice(), k: 0, other: !!other };
      if (first.length || other) part(e);
      else d.queue.writeBuffer(r.ub, 0, fillU(0));
      return true;
    }
    stage(e, so, F);
    feedback(e, draws, other, o, so, false, false);
    resolve(e, o, so);
    return true;
  }
  function stage(e, so, F) {
    d.queue.writeBuffer(r.stg, so, fillU(1));
    d.queue.writeBuffer(r.stg, so + 64, fillU(0));
    d.queue.writeBuffer(r.stg, so + 256, F);
    d.queue.writeBuffer(r.stg, so + 256 + 1280, eng.U);
    e.copyBufferToBuffer(r.stg, so, r.ub, 0, 64);
    e.copyBufferToBuffer(r.stg, so + 256, eng.ub, 0, eng.U.byteLength);
  }
  function resolve(e, o, so) {
    const g = region();
    params(g, o);
    e.copyBufferToBuffer(r.stg, so + 64, r.ub, 0, 64);
    e.clearBuffer(r.req, o.mode === 2 ? NE * 4 : 0, NE * 4);
    if (K.fit) e.clearBuffer(r.seen);
    else {
      e.clearBuffer(r.tab, FIT * 8, 8);
      e.clearBuffer(r.ctl, CTL.fit * 4, 8);
    }
    if (o.mode !== 2) pin = now;
    run(e, g, true, o.pace ? o.room : o.cap);
    updates++;
  }
  //
  let split = null;
  const weight = (x) => {
    const k = x.code ? kindOf(x.code)[0] : 'lod';
    return k === 'land' ? 2.5 : k === 'ledge' ? (x.label === 'ledge' ? 1.5 : 0.1) : k === 'flint' ? 0.2 : 0.1;
  };
  function part(e, all) {
    const S = split,
      so = 4 * 4096;
    do {
      stage(e, so, S.F);
      const last = ++S.k >= S.share.length;
      feedback(e, S.share[S.k - 1], S.other, S.o, so, S.k > 1, !last);
      if (last) {
        split = null;
        resolve(e, S.o, so);
        return true;
      }
      e.copyBufferToBuffer(r.stg, so + 64, r.ub, 0, 64);
    } while (all);
    return false;
  }
  function feedback(e, draws, other, o, so, more, keep) {
    const p = e.beginRenderPass({
      label: 'tex-feedback',
      colorAttachments: [0, 1].map((i) => ({
        view: r.fbv[i],
        loadOp: more ? 'load' : 'clear',
        storeOp: 'store',
        clearValue: [0, 0, 0, 0],
      })),
      depthStencilAttachment: {
        view: r.fbv[2],
        depthClearValue: 0,
        depthLoadOp: more ? 'load' : 'clear',
        depthStoreOp: keep ? 'store' : 'discard',
      },
    });
    p.setBindGroup(0, eng.mainView.bg);
    const un = eng.unseen;
    if (other) eng.unseen = null;
    //
    //
    const G = globalThis.__lod,
      L = (other || (K.plain && !o.free)) && G?.on && G.dev === d ? G : null;
    let far = null;
    if (L) L.on = false;
    try {
      for (const [x, v] of draws) {
        //
        if (L && x.lodDraw && x.label === 'ledge' && eng.visible(x)) {
          p.setPipeline(x.pipe);
          p.setBindGroup(1, x.bindGroup || eng.emptyBG);
          x.lodDraw.call(x, p, (far ||= { ...v, kind: 'far' }));
          continue;
        }
        one[0] = x;
        eng.draw(p, one, v);
      }
    } finally {
      if (L) L.on = true;
      if (other) eng.unseen = un;
      p.end();
      e.copyBufferToBuffer(r.stg, so + 256 + 1280, eng.ub, 0, eng.U.byteLength);
    }
  }
  const manage = (e, o) => {
    const g = region();
    params(g, o);
    run(e, g, false, o.pace ? o.room : o.cap);
  };
  function run(e, g, fresh, cap) {
    let c = e.beginComputePass({ label: 'tex-manage' });
    c.setBindGroup(0, r.mG, [g * 256]);
    c.setPipeline(r.P.reset);
    c.dispatchWorkgroups(1);
    if (fresh) {
      c.setBindGroup(1, r.fG);
      if (K.fit) {
        c.setPipeline(r.P.demand0);
        c.dispatchWorkgroups(FW / 8, Math.ceil(FH / 8));
        c.setPipeline(r.P.demand);
        c.dispatchWorkgroups(FW / 8, Math.ceil(FH / 8), NFIT - 1);
        c.setPipeline(r.P.choose);
        c.dispatchWorkgroups(1);
      }
      c.setPipeline(r.P.decode);
      c.dispatchWorkgroups(FW / 8, Math.ceil(FH / 8));
    }
    c.setPipeline(r.P.gather);
    c.dispatchWorkgroups(NBLK);
    c.setPipeline(r.P.scan);
    c.dispatchWorkgroups(1);
    c.setPipeline(r.P.emit);
    c.dispatchWorkgroups(NBLK);
    c.setPipeline(r.P.assign);
    c.dispatchWorkgroups(1);
    c.setPipeline(r.P.count);
    c.dispatchWorkgroups(Math.ceil(NS / 64));
    c.end();
    //
    e.copyBufferToBuffer(r.args, 0, r.ind, 0, NB * 48);
    c = e.beginComputePass({ label: 'tex-gen' });
    const nb = Math.min(NB, Math.ceil(cap / BATCH)),
      w = PG / 8,
      zd = Math.max(0, r.strides.indexOf(K.direct));
    for (let b = 0; b < nb; b++) {
      const zi = b === 0 && cap > 48 ? 0 : zd;
      const go = (b, i) =>
        zi ? c.dispatchWorkgroups(w, w, r.strides[zi]) : c.dispatchWorkgroupsIndirect(r.ind, b * 48 + i * 16);
      c.setBindGroup(0, r.gG, [(zi * NB + b) * 256]);
      for (let i = 0; i < 2; i++)
        if (r.P.g[i]) {
          c.setPipeline(r.P.g[i]);
          go(b, i);
        }
      c.setPipeline(r.P.derive);
      go(b, 2);
    }
    c.end();
  }
  function read() {
    if (reading || !r.ok) return r.reading;
    reading = true;
    const b = d.createBuffer({ size: CTL.size * 4, usage: U_.MAP | U_.DST }),
      e = d.createCommandEncoder();
    e.copyBufferToBuffer(r.ctl, 0, b, 0, CTL.size * 4);
    d.queue.submit([e.finish()]);
    return (r.reading = b.mapAsync(1).then(
      () => {
        const a = new Uint32Array(b.getMappedRange().slice(0));
        b.destroy();
        reading = false;
        const f = new Float32Array(a.buffer);
        stat = {
          fit: f[CTL.fit],
          preFit: f[CTL.preFit],
          demand: a[CTL.cand],
          wanted: a[CTL.want],
          generated: a[CTL.gen],
          resident: a[CTL.res],
          dropped: a[CTL.drop],
          total: a[CTL.total],
          perLevel: Array.from(a.slice(CTL.perL, CTL.perL + NL)),
        };
        return stat;
      },
      () => {
        reading = false;
      },
    ));
  }
  const stagedAt = (t) => shots.shotCamera(t, eng.train || eng.ctx?.train);
  //
  const camAt = (t) => {
    const c = stagedAt(t);
    return c && CAM.played ? CAM.played(t, c) : c;
  };
  const cuts = [
    ...new Set([
      ...(shots.FILM_CUTS || shots.CUTS || []),
      ...Object.keys(globalThis.__cam || CAM.CAMS || {})
        .map(Number)
        .filter((t) => t > 0),
    ]),
  ].sort((a, b) => a - b);
  const hard = new Map();
  //
  const isHard = (cut) => {
    if (!hard.has(cut)) {
      let h = false;
      try {
        const a = camAt(cut - 1 / 60),
          b = camAt(cut + 1e-3),
          f = (c) => {
            const v = [0, 1, 2].map((i) => c.target[i] - c.position[i]),
              l = Math.hypot(...v) || 1;
            return v.map((x) => x / l);
          };
        const fa = f(a),
          fb = f(b);
        h =
          Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1], a.position[2] - b.position[2]) > 9 ||
          fa[0] * fb[0] + fa[1] * fb[1] + fa[2] * fb[2] < 0.88;
      } catch {}
      hard.set(cut, h);
    }
    return hard.get(cut);
  };
  const nextCut = (t) => cuts.find((c) => c > t + 1e-4);
  //
  //
  const HUSH = [4.5, 7.5];
  const hushed = (t) =>
    K.hush !== 0 && cuts[0] === HUSH[0] && cuts[1] === HUSH[1] && t >= HUSH[0] - 1e-4 && t < HUSH[1] - 1e-4;
  const aim = (cut) => (cut !== undefined && hushed(cut) ? HUSH[1] : cut);
  function scout(e, fr, t, o) {
    const cam = camAt(t);
    if (!cam) return false;
    const asp = eng.w / eng.h,
      M = Float32Array.from(eng.camMatrix(cam, asp)),
      O = eng.U.slice();
    //
    const G = K.pace && o.wide ? eng.swift?.G : null,
      iw = G ? G.aw : eng.iw,
      ih = G ? G.ah : eng.ih;
    if (G)
      for (let i = 0; i < 16; i += 4) {
        M[i] /= G.gx;
        M[i + 1] /= G.gy;
      }
    O.set(M, 0);
    O.set(M, 16);
    O.set(M, 32);
    O.set(invert(M), 48);
    O.set([...cam.position, t], 64);
    O.set([iw, ih, 1 / iw, 1 / ih], 76);
    O[84] = t;
    const fov = (cam.fovY * Math.PI) / 180;
    const W = !spread()
      ? M
      : SPREAD.cullM
        ? SPREAD.cullM(M, cam, t)
        : SPREAD.cullScale
          ? SPREAD.widen(M, SPREAD.cullScale(M, cam.shot + ':' + Math.floor(t)))
          : M;
    const view = {
      ...fr.views[0],
      camPos: Array.from(cam.position),
      planes: planes(W),
      t,
      prevT: t,
      fovY: fov,
      pxScale: eng.h / (2 * Math.tan(fov / 2)),
      viewProj: M,
    };
    delete view.staged;
    if (cam.played) {
      const sc = stagedAt(t);
      if (sc?.position)
        view.staged = {
          t,
          cam: sc,
          kind: 'main',
          camPos: Array.from(sc.position),
          viewProj: eng.camMatrix(sc, asp),
          fovY: (sc.fovY * Math.PI) / 180,
        };
    }
    now++;
    quiet = !!o.quiet;
    try {
      return update(e, view, { mode: 2, ...o }, O);
    } finally {
      quiet = false;
    }
  }
  //
  function begin(e, fr, cut, free, guard, cached, busy) {
    let got = false;
    const o = K.pace
      ? { cap: 4, pace: 30, room: BATCH, pin: guard, wide: cached, quiet: busy, parts: cached && !due ? K.parts : 0 }
      : { cap: qCap(K.pre), pin: guard };
    try {
      got = scout(e, fr, aim(cut) + 0.02, o);
    } catch (x) {
      K.ahead = 0;
      console.warn('tex: no look-ahead: ' + x.message);
    }
    pre = { cut, left: got ? 640 : 0, free: got ? free : true, spent: 0, idle: 0 };
    return got;
  }
  function ahead(e, fr, busy, cached) {
    if (!K.ahead || fr.cam.override) return false;
    const cut = nextCut(fr.t);
    if (cached && cut === HUSH[1] && hushed(fr.t)) {
      //
      if (!pre || pre.cut !== cut) return busy ? false : begin(e, fr, cut, true, now + 1, true, false);
      if (split) {
        part(e);
        return true;
      }
      if (busy || ++pre.idle % 4 || pre.spent >= 24) return false;
      pre.spent++;
      now++;
      manage(e, { mode: 2, cap: qCap(8), pin: now });
      return true;
    }
    if (cut === undefined || (cut - fr.t >= K.ahead + (K.pace && cached ? 0.3 : 0) && !(pre && pre.cut === cut))) {
      pre = null;
      if (split?.other) split = null;
      return false;
    }
    //
    const free =
      cached &&
      isHard(cut) &&
      (past || (!busy && (held || (gap > 0 && lastShown + gap * 0.9 >= cut) || cut - fr.t < K.late)));
    const guard = free ? now + 1 : pin;
    if (!pre || pre.cut !== cut)
      return busy && !(K.pace && cached) ? false : begin(e, fr, cut, free, guard, cached, busy);
    if (K.pace) {
      if (split) {
        part(e);
        return true;
      }
      //
      const left = Math.max(1, Math.round((cut - fr.t) * 60) - 4);
      if (free && !pre.free) {
        pre.free = true;
        pre.n = Math.min(left, 24);
        pre.idle = 0;
      }
      pre.n ??= Math.min(left, 36);
      if (pre.n <= 0) {
        if (free || ++pre.idle % 8) return false;
        now++;
        manage(e, { mode: 2, cap: qCap(16), pin: guard });
        return true;
      }
      const n = Math.max(1, Math.min(pre.n--, left));
      if (n === 1) pre.n = 0;
      now++;
      manage(e, { mode: 2, cap: qCap(8), pace: n, room: n <= 3 ? 2 * BATCH : BATCH, pin: free ? now : guard });
      return true;
    }
    if (free && !pre.free) {
      pre.free = true;
      pre.left = Math.max(pre.left, 320);
      pre.spent = 0;
    }
    if (pre.left <= 0) return false;
    const frames = Math.max(1, (cut - fr.t) * 60);
    //
    if (pre.spent >= 256 && ++pre.idle % 6) return false;
    const cap = pre.spent >= 256 ? 32 : Math.min(32, Math.max(K.pre, Math.ceil((256 - pre.spent) / frames)));
    pre.spent += cap;
    now++;
    manage(e, { mode: 2, cap: qCap(cap), pin: free ? now : guard });
    pre.left -= cap;
    return true;
  }
  const redraw = () => {
    force = true;
    if (eng.swift?.reset) eng.swift.reset();
    else eng.reset = true;
  };
  const api = (globalThis.__tex = {
    K,
    errors: r.errors,
    patched,
    r,
    set(o = {}) {
      for (const k in o) {
        if (k === 'relief') K.knob[0] = o[k];
        else if (k === 'cav') K.knob[1] = o[k];
        else if (k === 'tone') K.knob[2] = o[k];
        else if (k === 'trim') K.knob[3] = o[k];
        else if (k === 'rock') K.knob2[0] = o[k];
        else if (k === 'ground') K.knob2[1] = o[k];
        else if (k === 'sky') K.knob2[2] = o[k];
        else if (k === 'far') K.knob2[3] = o[k];
        else K[k] = Array.isArray(o[k]) ? o[k].slice() : o[k];
      }
      redraw();
      return K;
    },
    //
    apply(q) {
      q = +q;
      if (Number.isFinite(q)) want = Math.min(1, Math.max(0, q));
      return want;
    },
    async scout(t) {
      if (!r.ok) return null;
      const e = d.createCommandEncoder();
      scout(e, eng.fr, t, { cap: NS, pin: now + 1 });
      d.queue.submit([e.finish()]);
      await d.queue.onSubmittedWorkDone();
      return read();
    },
    async settle() {
      await d.queue.onSubmittedWorkDone();
      return read();
    },
    async stats() {
      const s = await read();
      return {
        ...s,
        pool: NS,
        MB: +(r.bytes / 1048576).toFixed(1),
        updates,
        fills,
        skipped,
        empty,
        finest: T0,
        levels: NL,
        q: Q,
        patched,
        errors: r.errors,
      };
    },
    clear() {
      if (!r.ok) return;
      const e = d.createCommandEncoder();
      e.clearBuffer(r.tab);
      e.clearBuffer(r.slots);
      d.queue.submit([e.finish()]);
      redraw();
    },
  });
  eng.tex = api;
  let lastF = null;
  const fwd = (c) => {
    const v = [0, 1, 2].map((i) => c.target[i] - c.position[i]),
      l = Math.hypot(...v) || 1;
    return v.map((x) => x / l);
  };
  const turned = (c) => {
    if (!lastF || !c.override) return false;
    const f = fwd(c);
    return f[0] * lastF[0] + f[1] * lastF[1] + f[2] * lastF[2] < 0.999999;
  };
  const full = (e, view, keep, pace) => {
    now++;
    fills++;
    drain = 0;
    due = null;
    if (split) {
      split = null;
      pre = null;
    }
    filled = update(
      e,
      view,
      pace ? { mode: 1, cap: 8, keep, pace, room: BATCH, parts: K.parts } : { mode: 1, cap: NS, keep },
    );
    if (!filled) d.queue.writeBuffer(r.ub, 0, fillU(0));
    else if (pace) due = { left: -1 };
  };
  //
  function framesLeft(j, st) {
    if (!j || j.done || !j.parts || !j.cmds) return 1;
    let at = j.parts.length;
    for (let i = 0; i < j.parts.length && at === j.parts.length; i++)
      for (const c of j.parts[i] || []) {
        const x = j.list[c.grp];
        if (x?.code && kindOf(x.code)?.[0] === 'land') {
          at = i;
          break;
        }
      }
    const rem = j.parts.length - j.at,
      left = Math.max(1, Math.round((j.due - (st.trk?.k ?? j.t0)) * 60));
    return Math.floor(((at - j.at) * left) / Math.max(rem, 1)) - 1;
  }
  function finish(e, n) {
    n = Math.max(1, n);
    manage(e, { mode: 1, cap: 8, keep: true, pace: n, room: n <= 1 ? NS : n <= 3 ? 2 * BATCH : BATCH });
    if (n <= 1) due = null;
  }
  return {
    //
    async ready() {
      await r.ready;
      now = 2000;
      r.arm = () => {
        live = true;
      };
      setTimeout(() => {
        late = true;
      }, 0);
    },
    beforeMain(e, fr) {
      if (!r.ok || !K.on) {
        if (r.ok) d.queue.writeBuffer(r.ub, 0, fillU(0));
        return;
      }
      if (eng.seenWiden || Object.hasOwn(eng, 'opaqueList')) return;
      const sw = eng.swift,
        anchor = sw && sw.shown != null;
      if (!live) {
        if (!eng.errors && !(late && !anchor && ++early > 30)) return;
        live = true;
      }
      const view = fr.views[0];
      if (anchor) {
        const cut = fr.cam.override ? undefined : nextCut(sw.shown);
        //
        const fresh = !lastA || fr.t <= sw.shown + 1e-4;
        if (cut === HUSH[1] && hushed(sw.shown)) {
          if (fresh) {
            due = split = null;
            filled = false;
            pre = null;
            rested = 0;
          }
          now++;
          e.clearBuffer(r.req, 0, NE * 4);
          e.clearBuffer(r.tab, FIT * 8, 8);
          e.clearBuffer(r.ctl, CTL.fit * 4, 4);
          pin = now;
          if (fresh) manage(e, { mode: 1, cap: 0 });
          past = held = true;
          lastA = fr.cam;
          lastShown = sw.shown;
          gap = 0;
          force = false;
          since = 0;
          d.queue.writeBuffer(r.ub, 0, fillU(0));
          return;
        }
        //
        //
        if (fresh) {
          due = split = null;
        }
        if (due) {
          if (split) part(e, true);
          finish(e, 1);
        }
        const look =
          !fresh &&
          K.ahead &&
          cut !== undefined &&
          cut - sw.shown < K.ahead + Math.max(gap, 0.3) &&
          (!pre || pre.cut !== cut);
        if (K.skipPast && cut !== undefined && fr.t >= cut && !fresh && isHard(cut)) {
          held = past = true;
          skipped++;
          //
          if (look) begin(e, fr, cut, true, now + 1, true);
          return;
        }
        past = false;
        held = cut !== undefined && fr.t >= cut - 0.05 && isHard(cut);
        if (fresh || (pre && fr.t >= pre.cut - 1e-4)) {
          if (pre) filled = false;
          pre = null;
        }
        gap = fresh ? 0 : sw.shown - lastShown;
        lastShown = sw.shown;
        if (look && !K.pace) begin(e, fr, cut, false, pin);
        loose = !!fr.cam.override;
        //
        const f1 = fwd(fr.cam),
          near =
            !fresh &&
            !loose &&
            filled &&
            !force &&
            !pre?.free &&
            Q === want &&
            lastF &&
            f1[0] * lastF[0] + f1[1] * lastF[1] + f1[2] * lastF[2] > 0.998 &&
            Math.abs(fr.cam.fovY - lastA.fovY) < 0.5;
        if (near && rested < K.rest) {
          rested++;
          since = 0;
          d.queue.writeBuffer(r.ub, 0, fillU(0));
          return;
        }
        rested = 0;
        full(e, view, !fresh && !loose && (K.rest > 0 || K.pace > 0), !fresh && !loose && K.pace > 0 ? 12 : 0);
        last = fr.camPos;
        lastF = f1;
        lastA = fr.cam;
        since = 0;
        force = false;
        pendFill = 0;
        return;
      }
      if (sw && sw.cur) {
        const st = sw.state?.(),
          j = st?.job,
          busy = !!(j && !j.done);
        if (due && split) {
          if (!busy) {
            part(e, true);
            finish(e, 1);
          } else part(e);
          return;
        }
        if (due) {
          if (due.left < 0) due.left = Math.min(16, framesLeft(j, st));
          finish(e, busy ? due.left-- : 1);
          if (due) return;
        }
        if (fr.histDt > 0 && ahead(e, fr, busy, true)) d.queue.writeBuffer(r.ub, 0, fillU(0));
        return;
      }
      const jump = fr.reset || force || !last;
      if (jump) due = split = null;
      else {
        if (split) part(e, true);
        if (due) finish(e, 1);
      }
      if (jump) {
        force = false;
        held = past = false;
        lastA = null;
        loose = !!fr.cam.override;
        full(e, view);
        last = fr.camPos;
        lastF = fwd(fr.cam);
        freeView = loose;
        since = 0;
        pre = null;
        pendFill = K.settleFills;
        drain = 0;
        return;
      }
      now++;
      since++;
      freeView = loose = !!fr.cam.override;
      const cap0 = freeView ? Math.max(K.cap, K.freeCap) : K.cap,
        cap = qCap(cap0);
      const shifted =
        Math.hypot(fr.camPos[0] - last[0], fr.camPos[1] - last[1], fr.camPos[2] - last[2]) > 1e-4 || turned(fr.cam);
      const moved = shifted || fr.histDt > 0 || want !== Q;
      if (pendFill > 0 && fr.histDt === 0) {
        pendFill--;
        update(e, view, { mode: 1, cap: NS });
        return;
      }
      const cut = K.ahead && !fr.cam.override && fr.histDt > 0 ? nextCut(fr.t) : undefined;
      if (cut !== undefined && cut - fr.t < K.ahead && (!pre || pre.left > 0)) ahead(e, fr, false, false);
      else if (moved && since >= K.every) {
        eased = Q !== want;
        Q = want;
        update(e, view, { mode: 0, cap: qCap(cap0), margin: freeView ? K.margin : undefined });
        last = fr.camPos;
        lastF = fwd(fr.cam);
        since = 0;
        drain = 30;
        return;
      }
      //
      else if ((moved || freeView || eased) && drain > 0) {
        drain--;
        manage(e, { mode: 0, cap });
      }
      d.queue.writeBuffer(r.ub, 0, fillU(0));
    },
    dispose() {
      r.ok = false;
      r.dead = true;
      release(r);
    },
  };
}
