import { shader, storageBuffer, uniformBuffer } from '../../engine/gpu.js';
import { DEPTH_STATE, DEPTH_FORMAT, HDR_FORMAT, VEL_FORMAT } from '../../engine/renderer.js';
import { PW } from '../../modules/force/pw/contract.js';
import * as W from './wgsl.js';
import { author, KG, HS } from './shape.js';
import { noiseTexture, noise3 } from './assets.js';
import { BURST } from '../../modules/snowair/gen/cores.js';
import { HOST, H, HOST_ROWS, hostEarly, hostShader, hostBind, hostSet } from './host.js';
import { sharedLinks } from '../sharedsnow/links.js';

const st = { live: true, P: null, m: null };

const LOOK = {
  launch: 1,
  burst: 1,
  heave: 1,
  bright: 1.0,
  density: 1,
  fine: 1,
  grains: 1,
  flecks: 1,
  fleckSize: 1,
  fleckLit: 2.6,
  fleckCover: 1,
  fleckOpen: 1.1,
  burstGrain: 1.0,
  burstSize: 0.85,
  clumps: 1,
  sun: 1.0,
  ambient: 1.1,
  sat: 0.68,
  fwd: 1,
  multi: 0.34,
  erode: 1,
  shade: 2.0,
  cap: 3.0,
  stretch: 1,
  under: 1,
  fill: 0.5,
  stepFill: 0.78,
  relief: 1,
  white: 1,
  form: 0.4,
  burstLit: 0.95,
  burstSat: 0.85,
  size: 1.7,
  cover: 1.5,
  lit: 2.0,
  glint: 0.5,
  streak: 0.6,
  open: 0.8,
  shutter: 1 / 240,
  minPx: 2.0,
  depth: 1,
  matte: 0,
  ...HOST,
};

function scene(world) {
  const T = world.terrain,
    F = world.film,
    L = F?.leap || {},
    fox = world.fox || {};
  const top = (x, z) => T.height(x, z) + (T.pwLift ? 0 : PW.lift);
  const fin = (...v) => v.find((x) => Number.isFinite(x));
  const mo = (fox.beats || world.motion?.beats)?.moments || {};
  const impact = fin(fox.impact?.t, L.impact, PW.impact),
    launch = fin(L.launch, mo.liftOff, impact - (PW.impact - PW.launch)),
    clear = fin(L.clear, mo.headClear, impact + (PW.clear - PW.impact));
  const land = fox.impact?.position || L.land || PW.land;
  const iv = fox.impact?.velocity;
  let d = L.dir
    ? [L.dir[0], L.dir[2]]
    : iv && Math.hypot(iv[0], iv[2]) > 0.1
      ? [iv[0], iv[2]]
      : [PW.leapDir[0], PW.leapDir[2]];
  const dl = Math.hypot(d[0], d[1]) || 1;
  d = [d[0] / dl, d[1] / dl];
  const O = [land[0], top(land[0], land[2]), land[2]];
  const toW = (x, z) => [O[0] + x * d[0] - z * d[1], O[2] + x * d[1] + z * d[0]];
  const toL = (p) => {
    const x = p[0] - O[0],
      z = p[2] - O[2];
    return [x * d[0] + z * d[1], p[1] - O[1], -x * d[1] + z * d[0]];
  };
  const gc = new Map();
  const off = world.snow?.offset;
  const ground = (x, z) => {
    const i = Math.round(x * 20),
      j = Math.round(z * 20),
      key = (i + 1000) * 4096 + j + 1000;
    let g = gc.get(key);
    if (g === undefined) {
      const w = toW(i / 20, j / 20);
      let o = 0;
      try {
        o = off ? +off(w[0], w[1], impact + 1.5) || 0 : 0;
      } catch {}
      g = top(w[0], w[1]) + Math.max(-0.03, Math.min(0.06, o)) - O[1];
      gc.set(key, g);
    }
    return g;
  };
  const coil = toL(L.coil || PW.coil);
  const H = fox.hero,
    names = (H?.bones || []).map((b) => (typeof b === 'string' ? b : b?.name || ''));
  const bone = (...res) => {
    for (const re of res) {
      const i = names.findIndex((n) => re.test(n));
      if (i >= 0) return i;
    }
    return -1;
  };
  const toe = ['L', 'R'].map((sd) =>
    bone(new RegExp('^H' + sd + '_(toe|paw)', 'i'), new RegExp('^H' + sd + '_mt', 'i')),
  );
  const fore = ['L', 'R'].map((sd) =>
    bone(new RegExp('^F' + sd + '_(toe|paw)', 'i'), new RegExp('^F' + sd + '_mc', 'i')),
  );
  const jc = new Map();
  const joint = (i, t) => {
    if (i < 0 || !H?.joints) return null;
    const key = Math.round(t * 120);
    let J = jc.get(key);
    if (!J) {
      try {
        J = Array.from(H.joints(key / 120));
      } catch {
        J = [];
      }
      jc.set(key, J);
    }
    const q = 3 * i;
    return Number.isFinite(J[q]) ? toL([J[q], J[q + 1], J[q + 2]]) : null;
  };
  const all = (fox.contactEvents || world.motion?.contactEvents || []).filter(
    (e) => e && e.kind === 'paw' && Number.isFinite(e.x),
  );
  const evs = all.filter((e) => e.t0 < launch && (e.t1 ?? e.t0) > launch - 0.6);
  const feet = ['HL', 'HR'].map((leg, i) => {
    const e = evs.filter((e) => e.leg === leg).sort((p, q) => q.t0 - p.t0)[0];
    const f = e ? toL([e.x, e.y ?? 0, e.z]) : joint(toe[i], launch - 0.15);
    return f && Math.hypot(f[0] - coil[0], f[2] - coil[2]) < 0.6
      ? f
      : [coil[0] - 0.06, 0, coil[2] + (i ? 0.05 : -0.05)];
  });
  const footAt = (i, t) => {
    const j = joint(toe[i], t);
    if (j && Math.hypot(j[0] - feet[i][0], j[2] - feet[i][2]) < 1.2) return j;
    const u = Math.max(0, t - launch);
    return [feet[i][0] + u * 2, 0.05 + u * 2.5, feet[i][2]];
  };
  const foreAt = fore[0] >= 0 && fore[1] >= 0 ? (i, t) => joint(fore[i], t) : null;
  const lands = [];
  for (const i of toe)
    for (let t = impact; t < impact + 0.4; t += 0.01) {
      const j = joint(i, t);
      if (!j) break;
      if (j[1] < 0.02) {
        if (Math.hypot(j[0], j[2]) < 0.6) lands.push({ t, p: j });
        break;
      }
    }
  const ev = H?.state || fox.evaluate || world.motion?.evaluate;
  const bc = new Map();
  const state = (t) => {
    const key = Math.round(t * 25);
    let v = bc.get(key);
    if (!v) {
      let s = null;
      try {
        s = ev?.(key / 25);
      } catch {}
      const c = s?.com || F?.foxAt?.(key / 25),
        h = s?.nose || s?.head;
      const sk = s?.head || h;
      bc.set(
        key,
        (v = {
          c: c ? toL(c) : [0, 0, 0],
          h: h ? toL(h) : null,
          sk: sk ? toL(sk) : null,
          wc: c ? Array.from(c) : O,
          wh: h ? Array.from(h) : null,
          v: s?.velocity ? Array.from(s.velocity) : [0, 0, 0],
        }),
      );
    }
    return v;
  };
  const SIL = [
    ['chest', 'spine2', 0.13, 0.13],
    ['spine2', 'pelvis', 0.13, 0.13],
    ['pelvis', 'tail3', 0.11, 0.1],
    ['tail3', 'tail6', 0.1, 0.1],
    ['tail6', 'tail8', 0.1, 0.08],
    ['pelvis', 'HR_tib', 0.1, 0.08],
    ['HR_tib', 'HR_toe', 0.08, 0.06],
    ['pelvis', 'HL_tib', 0.1, 0.08],
    ['HL_tib', 'HL_toe', 0.08, 0.06],
  ].map(([a, b, r0, r1]) => [names.indexOf(a), names.indexOf(b), r0, r1]);
  const sil =
    H?.joints && SIL.every((s) => s[0] >= 0 && s[1] >= 0)
      ? (t, out, o) => {
          let J;
          try {
            J = H.joints(t);
          } catch {
            return false;
          }
          SIL.forEach(([a, b, r0, r1], i) => {
            out.set([J[3 * a], J[3 * a + 1], J[3 * a + 2], r0, J[3 * b], J[3 * b + 1], J[3 * b + 2], r1], o + 8 * i);
          });
          return true;
        }
      : null;
  const bodyAt = (t) => state(t).c,
    headAt = state(impact).h ? (t) => state(t).h || state(t).c : null,
    skullAt = headAt ? (t) => state(t).sk || state(t).c : null;
  const steps = [],
    push = fin(L.push, mo.push, launch - 0.17),
    leave = fin(L.leave, mo.leave, impact + 3.1);
  for (const leg of ['FL', 'FR', 'HL', 'HR']) {
    const C = all.filter((e) => e.leg === leg && Number.isFinite(e.t1)).sort((p, q) => p.t0 - q.t0);
    for (let i = 0; i + 1 < C.length; i++) {
      const a = C[i].t1,
        b = C[i + 1].t0;
      if (b - a < 0.06 || b - a > 1.2 || a < PW.t0 - 0.2 || a > PW.t1 + 0.5) continue;
      if (b > push - 0.6 && a < clear) continue;
      if (a > PW.shake[0] - 0.1 && a < PW.shake[1] + 0.05) continue;
      const p0 = toL([C[i].x, 0, C[i].z]),
        p1 = toL([C[i + 1].x, 0, C[i + 1].z]),
        m = state((a + b) / 2);
      const fx = p1[0] - p0[0],
        fz = p1[2] - p0[2],
        mx = (p0[0] + p1[0]) / 2 - m.c[0],
        mz = (p0[2] + p1[2]) / 2 - m.c[2];
      steps.push({
        a,
        b,
        p0,
        p1,
        s0: C[i].t0,
        hind: leg[0] === 'H',
        speed: Math.hypot(m.v[0], m.v[2]),
        out: -fz * mx + fx * mz >= 0 ? 1 : -1,
        exit: a > clear && a < leave,
      });
    }
  }
  let early = 0.02;
  if (headAt)
    for (let t = impact - 0.1; t <= impact; t += 0.005) {
      const key = t;
      let s = null;
      try {
        s = ev?.(key);
      } catch {}
      const h = s?.nose || s?.head;
      if (h && h[1] < O[1] + 0.02) {
        early = Math.min(0.06, Math.max(0, impact - t));
        break;
      }
    }
  let side = 1;
  try {
    const c = F?.cameraAt?.(impact + 0.25);
    if (c?.position) {
      const q = toL(c.position);
      if (q[2] < -0.3) side = -1;
    }
  } catch {}
  const eyeAt = F?.cameraAt
    ? (t) => {
        try {
          return toL(F.cameraAt(t).position);
        } catch {
          return [0, 0, 5];
        }
      }
    : null;
  const frameAt = F?.cameraAt
    ? (t) => {
        try {
          const c = F.cameraAt(t);
          return c.frameWidth || (2 * (c.focusDist || 4) * Math.tan((c.fovY * Math.PI) / 360) * 16) / 9;
        } catch {
          return 3.5;
        }
      }
    : null;
  const w = PW.wind,
    wind = [w[0] * d[0] + w[2] * d[1], 0, -w[0] * d[1] + w[2] * d[0]];
  return {
    O,
    d,
    state,
    toW,
    sil,
    S: {
      t0: Math.min(launch - 0.4, PW.t0 - 0.3),
      launch,
      impact,
      clear,
      early,
      feet,
      footAt,
      foreAt,
      land: lands,
      bodyAt,
      headAt,
      skullAt,
      steps,
      eyeAt,
      frameAt,
      ground,
      wind,
      side,
    },
  };
}

function create(ctx, api) {
  const t0 = performance.now(),
    r = ctx.renderer,
    dev = ctx.device || r.device,
    world = ctx.world;
  const o = ctx.options?.pwgroom;
  if (o === false || !world.terrain) return null;
  const O1 = o && typeof o === 'object' ? o : {};
  const { O, d, S, state, toW, sil } = scene(world);
  let B = author(S, {
    cores: ctx.options?.bburst !== false,
    scale: O1.scale,
    count: O1.count,
    hang: O1.hang,
    amount: O1.amount,
    steps: O1.stepK,
    seed: (ctx.seed || 1) * 31 + 7,
  });
  let KX = null;
  if (globalThis.__pwkick?.air)
    try {
      KX = globalThis.__pwkick.air(B, { S, O, d, world, W });
      if (KX) B = KX.B;
    } catch (err) {
      console.error('[pwkick] air failed', err?.stack || err);
      KX = null;
    }
  if (sharedLinks.sharedSnow?.air)
    try {
      KX = sharedLinks.sharedSnow.air(B, KX, { S, O, d, world });
      if (KX) B = KX.B;
    } catch (err) {
      console.error('[sharedSnow] air failed', err?.stack || err);
    }
  const P = { ...LOOK };
  for (const k in P) if (Number.isFinite(O1[k])) P[k] = O1[k];
  for (const k in api.params) if (Number.isFinite(O1[k])) api.params[k] = O1[k];
  api.params.look = P;
  const CSt = GPUShaderStage.COMPUTE,
    VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const lay = (spec, vis) =>
    dev.createBindGroupLayout({
      entries: ['u', 'r', 'r', 'r', ...spec].map((c, b) => ({
        binding: b,
        visibility: vis,
        ...(c === 'u'
          ? { buffer: { type: 'uniform' } }
          : c === 'r'
            ? { buffer: { type: 'read-only-storage' } }
            : c === 'w'
              ? { buffer: { type: 'storage' } }
              : c === 'o'
                ? { storageTexture: { access: 'write-only', format: 'rgba16float', viewDimension: '3d' } }
                : c === 'd'
                  ? { texture: { sampleType: 'depth' } }
                  : c === '2'
                    ? { texture: { sampleType: 'float' } }
                    : { texture: { sampleType: 'float', viewDimension: '3d' } }),
      })),
    });
  const Lp = lay(['w'], CSt),
    Ls = lay(['w'], CSt),
    Ll = lay(['w', 'o'], CSt),
    Ln = lay(['r', 'w'], CSt),
    Le = lay(['t', 'r', 'w'], CSt);
  const Lf = lay(['t', 'r', 'r', '2'], VF),
    Lh = lay(['t', 'r', 'd', 't'], VF),
    Lm = lay(['2', '2', 'd'], VF);
  const base = r.commonWGSL + W.HEAD + W.hostLight(r.commonWGSL);
  const mod = (code, e) => shader(dev, base + code, 'plume.pw.' + e);
  const cp = (code, e, l) =>
    dev.createComputePipeline({
      label: 'plume.pw.' + e,
      layout: r.pipelineLayout([l]),
      compute: { module: mod(code, e), entryPoint: e },
    });
  const pP = cp(W.PREP, 'prep', Lp),
    pS = cp(W.SPLAT, 'splat', Ls),
    pL = cp(W.LIGHT, 'light', Ll),
    pN = cp(W.NORM, 'norm', Ln),
    pE = cp(W.EVAL, 'eval', Le);
  const blend = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' };
  const rp = (m, v, f, l, extra = {}) =>
    dev.createRenderPipeline({
      label: 'plume.pw.' + f,
      layout: r.pipelineLayout([l]),
      vertex: { module: m, entryPoint: v },
      fragment: {
        module: m,
        entryPoint: f,
        targets: [
          { format: HDR_FORMAT, blend: { color: blend, alpha: blend } },
          { format: VEL_FORMAT, writeMask: 0 },
        ],
      },
      primitive: { topology: 'triangle-strip' },
      depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'greater' },
      ...extra,
    });
  const mC = mod(W.CLUMP, 'clump'),
    mG = mod(W.GRAIN, 'grain'),
    mH = mod(W.VOL, 'vol'),
    mM = mod(W.COMP, 'comp');
  const mF = mod(KX ? KX.fleck(W.FLECK) : W.FLECK, 'fleck');
  const pC = rp(mC, 'vsc', 'fsc', Lf),
    pG = rp(mG, 'vsg', 'fsg', Lf),
    pFl = rp(mF, 'vsf', 'fsf', Lf);
  const zp = (m, v, f) =>
    rp(m, v, f, Lf, {
      fragment: { module: m, entryPoint: f, targets: [{ format: VEL_FORMAT }] },
      depthStencil: DEPTH_STATE,
    });
  const pZ = zp(mG, 'vsg', 'fsz'),
    pZc = zp(mC, 'vsc', 'fszc'),
    pZf = zp(mF, 'vsf', 'fszf');
  const pH = dev.createRenderPipeline({
    label: 'plume.pw.fsv',
    layout: r.pipelineLayout([Lh]),
    vertex: { module: mH, entryPoint: 'vsv' },
    fragment: { module: mH, entryPoint: 'fsv', targets: [{ format: HDR_FORMAT }, { format: HDR_FORMAT }] },
    primitive: { topology: 'triangle-strip' },
  });
  const pM = rp(mM, 'vsv', 'fsm', Lm, {
    depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'always' },
  });
  const rows = Object.keys(W.ROWS),
    U = new Float32Array((rows.length + 2 * W.NSIL) * 4);
  const set = (k, v) => U.set(v, rows.indexOf(k) * 4);
  const ubo = uniformBuffer(dev, U.byteLength, 'pwair.u'),
    bH = storageBuffer(dev, B.hd, 'pwair.h'),
    bS = storageBuffer(dev, B.sm, 'pwair.s');
  const sb = (n, l) =>
    dev.createBuffer({ size: Math.max(16, n), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, label: l });
  const live = new Uint32Array(Math.max(4, B.N)),
    bI = sb(live.byteLength, 'pwair.i'),
    bC = sb(Math.max(1, B.N) * W.CS * 16, 'pwair.c'),
    bR = dev.createBuffer({ size: 128, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC, label: 'pwair.r' });
  const bA = sb(W.GX * W.GY * W.GZ * 4 + 16, 'pwair.a');
  const tex = dev.createTexture({
    size: [W.GX, W.GY, W.GZ],
    format: 'rgba16float',
    dimension: '3d',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
  });
  const tv = tex.createView();
  const NT = 256,
    ntex = dev.createTexture({
      size: [NT, NT],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
  dev.queue.writeTexture({ texture: ntex }, noiseTexture(NT), { bytesPerRow: NT * 4 }, [NT, NT]);
  const nv = ntex.createView();
  const N3 = 48,
    t3 = dev.createTexture({
      size: [N3, N3, N3],
      format: 'rgba8unorm',
      dimension: '3d',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
  dev.queue.writeTexture({ texture: t3 }, noise3(N3), { bytesPerRow: N3 * 4, rowsPerImage: N3 }, [N3, N3, N3]);
  const v3 = t3.createView();
  const bg = (l, ...x) =>
    dev.createBindGroup({
      layout: l,
      entries: [ubo, bH, bS, bI, ...x].map((e, i) => ({
        binding: i,
        resource: e instanceof GPUBuffer ? { buffer: e } : e,
      })),
    });
  const gP = bg(Lp, bR),
    gS = bg(Ls, bA),
    gL = bg(Ll, bA, tv),
    gN = bg(Ln, bA, bR),
    gE = bg(Le, tv, bR, bC);
  const gF = bg(Lf, tv, bR, bC, nv);
  const RS = Math.min(1, Math.max(0.25, O1.res || 0.5));
  let RT = null;
  const targets = () => {
    const w = Math.max(1, Math.ceil(r.width * RS)),
      h = Math.max(1, Math.ceil(r.height * RS));
    if (RT && RT.depth === r.views.depth && RT.w === w && RT.h === h) return RT;
    RT?.c.destroy();
    RT?.z.destroy();
    const mk = () =>
      dev.createTexture({
        size: [w, h],
        format: HDR_FORMAT,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
    const c = mk(),
      z = mk(),
      cv = c.createView(),
      zv = z.createView();
    return (RT = {
      w,
      h,
      c,
      z,
      cv,
      zv,
      depth: r.views.depth,
      gH: bg(Lh, tv, bR, r.views.depth, v3),
      gM: bg(Lm, cv, zv, r.views.depth),
    });
  };
  const vs0 = 0.025,
    dims = [W.GX, W.GY, W.GZ];
  const samp = (i, f) => {
    const o = HS * i,
      n = B.hd[o + 2],
      w = B.sm[B.hd[o] + Math.min(n - 1, Math.max(0, Math.round(f)))],
      ex = B.hd[o + 19];
    return [
      B.hd[o + 16] + (ex * (w & 2047)) / 2047,
      B.hd[o + 17] + (ex * ((w >>> 11) & 1023)) / 1023,
      B.hd[o + 18] + (ex * (w >>> 21)) / 2047,
    ];
  };
  const fit = (pick, cx, cz) => {
    const A = [[], [], []];
    for (let i = B.ranges[1][0], n = i + B.ranges[1][1]; i < n; i++) {
      if (!pick(B.hd[HS * i + 9])) continue;
      for (let f = 0, m = B.hd[HS * i + 2]; f < m * 0.8; f += 3) {
        const p = samp(i, f);
        for (let c = 0; c < 3; c++) A[c].push(p[c]);
      }
    }
    if (!A[0].length) A.forEach((a, c) => a.push(c === 1 ? 0 : c ? cz : cx, c === 1 ? 0.4 : (c ? cz : cx) + 0.1));
    A.forEach((a) => a.sort((x, y) => x - y));
    const q = (c, f) => A[c][Math.floor(f * (A[c].length - 1))];
    const lo = [q(0, 0.01) - 0.25, q(1, 0.01) - 0.12, q(2, 0.01) - 0.25],
      hi = [q(0, 0.99) + 0.25, q(1, 0.995) + 0.25, q(2, 0.99) + 0.25];
    const vs = Math.min(0.04, Math.max(vs0, ...[0, 1, 2].map((c) => (hi[c] - lo[c]) / dims[c])));
    return { vs, g0: [(lo[0] + hi[0]) / 2 - (dims[0] * vs) / 2, lo[1], (lo[2] + hi[2]) / 2 - (dims[2] * vs) / 2] };
  };
  const fixL = fit((e) => e === 0, S.feet[0][0], S.feet[0][2]),
    fixI = fit((e) => e > 0 && e < 4, 0, 0);
  const ends = new Float32Array(B.N);
  for (let i = 0; i < B.N; i++) ends[i] = B.start[i] + (B.hd[HS * i + 2] - 1) / B.hd[HS * i + 3];
  const lower = (c, f) => {
    const [s, n] = B.ranges[c];
    let a = s,
      b = s + n;
    while (a < b) {
      const m = (a + b) >> 1;
      if (B.start[m] < f) a = m + 1;
      else b = m;
    }
    return a;
  };
  let cnt = [0, 0, 0],
    nf = 0,
    ns = 0,
    gridOn = false,
    vol = false,
    fleckOn = false;
  const gather = (c, t, on) => {
    if (!on) return 0;
    const s0 = nf;
    if (KX) {
      nf = KX.gather(c, t, live, nf, ends, lower);
      return nf - s0;
    }
    for (let i = lower(c, t - B.maxLen[c] - 0.1), e = lower(c, t + 1e-5); i < e; i++) if (ends[i] >= t) live[nf++] = i;
    return nf - s0;
  };
  const stats = {
    tracks: B.N,
    samples: B.total,
    knots: B.ranges[0][1],
    grains: B.ranges[0][1] * KG,
    puffs: B.ranges[1][1],
    clumps: B.ranges[2][1],
    spray: B.ranges[3][1] * W.KS,
    side: S.side,
    sil: !!sil,
    early: +S.early.toFixed(3),
    lands: S.land.length,
    steps: S.steps.length,
    host: H.info,
    feet: S.feet.map((f) => f.map((v) => +v.toFixed(2))),
    lo: B.lo.map((v) => +v.toFixed(2)),
    ext: B.ext.map((v) => +v.toFixed(2)),
    voxel: vs0,
    fix: +fixI.vs.toFixed(3),
    loadMs: Math.round(performance.now() - t0),
  };
  console.log('[pwgroom] air', JSON.stringify(stats));
  const probe = async () => {
    const w = r.width,
      h = r.height,
      row = Math.ceil((w * 8) / 256) * 256,
      mk = (format) =>
        dev.createTexture({
          size: [w, h],
          format,
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
        });
    const tc = mk(HDR_FORMAT),
      tvv = mk(VEL_FORMAT),
      buf = dev.createBuffer({ size: row * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = dev.createCommandEncoder();
    const pass = enc.beginRenderPass({
      colorAttachments: [tc, tvv].map((t) => ({
        view: t.createView(),
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: [0, 0, 0, 0],
      })),
      depthStencilAttachment: { view: r.views.depth, depthReadOnly: true },
    });
    if (vol && RT) {
      pass.setBindGroup(0, r.frameBG);
      pass.setBindGroup(1, r.emptyBG);
      pass.setPipeline(pM);
      pass.setBindGroup(2, RT.gM);
      pass.draw(4);
    }
    pass.end();
    enc.copyTextureToBuffer({ texture: tc }, { buffer: buf, bytesPerRow: row }, [w, h]);
    dev.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const A = new Uint16Array(buf.getMappedRange().slice(0));
    buf.destroy();
    tc.destroy();
    tvv.destroy();
    const hf = (x) => {
      const e = (x >> 10) & 31,
        f = x & 1023;
      return (x >> 15 ? -1 : 1) * (e ? (1 + f / 1024) * 2 ** (e - 15) : (f / 1024) * 2 ** -14);
    };
    const L = [],
      T = [];
    let n = 0,
      thin = 0,
      thick = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const o = (y * row) / 2 + x * 4,
          a = hf(A[o + 3]);
        if (a < 0.05) continue;
        n++;
        if (a < 0.4) thin++;
        if (a >= 0.95) thick++;
        T.push(-Math.log(Math.max(1 - a, 0.002)));
        if (a > 0.2) L.push((0.2126 * hf(A[o]) + 0.7152 * hf(A[o + 1]) + 0.0722 * hf(A[o + 2])) / a);
      }
    const q = (S, f) => (S.length ? +S[Math.floor(f * (S.length - 1))].toFixed(3) : 0);
    L.sort((a, b) => a - b);
    T.sort((a, b) => a - b);
    return {
      cover: +((100 * n) / (w * h)).toFixed(2),
      translucent: +(1 - thick / (n || 1)).toFixed(3),
      thin: +(thin / (n || 1)).toFixed(3),
      tau: [q(T, 0.5), q(T, 0.9), q(T, 0.99)],
      lum: [q(L, 0.1), q(L, 0.5), q(L, 0.9)],
      ratio: +(q(L, 0.9) / (q(L, 0.1) || 1)).toFixed(2),
      n: L.length,
    };
  };
  world.pwair = { stats, params: P, knobs: api.params, ref: bR, probe };
  st.P = P;
  hostBind(world, sil, S.impact, O[1]);
  stats.host = H.info;
  const num = (v, dflt = 1) => (Number.isFinite(+v) ? Math.max(0, +v) : dflt);
  const m = {
    name: 'pwair',
    order: 1300,
    fx: true,
    listed: true,
    params: P,
    stats,
    update(f) {
      const K = api.params,
        k = st.live ? num(K.k) : 0,
        t = f.time - B.t0;
      if (KX) KX.frame(dev, bH, bS);
      cnt = [0, 0, 0];
      nf = 0;
      ns = 0;
      gridOn = false;
      vol = false;
      fleckOn = false;
      if (k <= 0 || t < 0 || t > B.end + 0.1) return;
      const fine = num(P.density) * num(P.fine);
      cnt = [gather(1, t, fine > 0), gather(0, t, P.grains > 0), gather(2, t, P.clumps > 0)];
      const n0 = nf;
      ns = gather(3, t, P.flecks > 0);
      nf = n0;
      stats.live = [...cnt, ns];
      if (!nf && !ns) return;
      const am = num(K.amount),
        ev = [num(P.launch) * 0.75, P.burst, K.dust, P.heave].map((v) => num(v) * k * am),
        sk = num(K.steps) * k * am;
      const hk = Math.min(2, num(K.height));
      const ti = f.time - S.impact;
      const pre = ti < -0.06;
      const lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      let np = 0,
        leap = false;
      for (let q = 0; q < cnt[0]; q++) {
        const i = live[q],
          o = HS * i,
          e = B.hd[o + 9];
        if ((e > 3 ? sk : ev[e]) <= 0) continue;
        np++;
        if (e < 4) leap = true;
        const age = t - B.start[i],
          p = samp(i, age * B.hd[o + 3]),
          r0 = Math.min(
            5.5 * vs0,
            (B.hd[o + 5] +
              B.hd[o + 6] *
                (B.hd[o + 12] > 0
                  ? 1 - Math.exp(-Math.max(age - B.hd[o + 12], 0) * 5) + 0.4 * age
                  : Math.sqrt(age + 0.005))) *
              1.5,
          ),
          rr = r0 * 1.3 + 0.07;
        if (e < 4 && p[1] > 0) p[1] *= hk;
        for (let c = 0; c < 3; c += 2) {
          lo[c] = Math.min(lo[c], p[c] - rr);
          hi[c] = Math.max(hi[c], p[c] + rr);
        }
        lo[1] = Math.min(lo[1], p[1] - Math.min(r0, 0.1));
        hi[1] = Math.max(hi[1], p[1] + r0 * 1.2 + 0.06);
      }
      let vs = vs0,
        g0 = [0, 0, 0];
      if (np) {
        if (leap) {
          const F = pre ? fixL : fixI;
          vs = F.vs;
          g0 = F.g0;
        } else {
          const need = Math.max(...[0, 1, 2].map((c) => (hi[c] - lo[c]) / (dims[c] - 8)));
          while (vs < need && vs < 0.08) vs *= 1.25;
          g0 = [0, 1, 2].map((c) => Math.round((lo[c] + hi[c]) / 2 / vs - dims[c] / 2) * vs);
          g0[1] = Math.floor(lo[1] / vs - 1) * vs;
        }
        for (let c = 0; c < 3; c++) {
          lo[c] = Math.max(lo[c], g0[c] + vs);
          hi[c] = Math.min(hi[c], g0[c] + (dims[c] - 1) * vs);
        }
      }
      gridOn = vol = np > 0 && lo[0] < hi[0] && lo[1] < hi[1] && lo[2] < hi[2];
      if (!gridOn) {
        lo.fill(0);
        hi.fill(0);
      }
      stats.voxel = +vs.toFixed(3);
      set('g0', [...g0, vs]);
      set('lo3', [...lo, fine * 1.2]);
      set('hi3', [...hi, BURST.info ? Math.min(1, num(BURST.k) * num(BURST.gap)) : 0]);
      set('k6', [num(P.stretch), Math.min(1.5, num(P.under)), Math.min(1, num(P.fill)), num(P.relief)]);
      set('k7', [
        Math.max(1, Math.ceil(r.width * RS)),
        Math.max(1, Math.ceil(r.height * RS)),
        num(P.flecks),
        num(P.fleckCover),
      ]);
      fleckOn = (leap || ns > 0) && P.flecks > 0;
      set('k8', [!leap ? 1 : 0.6, Math.min(1, num(P.stepFill)), num(P.fleckSize), num(P.fleckLit)]);
      const imp = leap && !pre;
      set('k9', [
        ns,
        Math.min(1.25, num(P.fleckOpen)),
        Math.min(1.5, num(P.white)),
        imp ? Math.min(1, num(P.form)) * (ti > 0.95 ? 0.5 : 1) : 0,
      ]);
      const age = Math.max(0, pre ? f.time - S.launch + 0.1 : ti + 0.03),
        ex = 1 - Math.exp(-age * 5);
      if (leap) {
        set('k4', [S.wind[0] * 0.3 * age, -0.04 * age, S.wind[2] * 0.3 * age, age]);
        set('k5', pre ? [S.feet[0][0], 0, S.feet[0][2], 0.6 + 0.4 * ex] : [0, 0, 0, 0.55 + 0.45 * ex + 0.08 * age]);
      } else {
        set('k4', [S.wind[0] * 0.3 * t, 0.05 * t, S.wind[2] * 0.3 * t, 0.3]);
        set('k5', [0, 0, 0, 0.7]);
      }
      set('o', [...O, t]);
      set('ax', [d[0], d[1], P.shutter, P.sat * (imp ? num(P.burstSat) : 1)]);
      set('lo', [
        num(P.bright) * (imp ? num(P.burstLit) : 1),
        P.minPx * Math.max(0.6, (r.height || 720) / 720),
        ti,
        gridOn ? 1 : 0,
      ]);
      set('n', [...cnt, nf]);
      set(
        'ev',
        ev.map((v) => Math.min(1, v)),
      );
      set(
        'ed',
        ev.map((v) => Math.max(v, 1)),
      );
      set('e2', [Math.min(1, sk), Math.max(1, sk), hk, P.matte]);
      set('k0', [P.grains, fine, P.clumps, vol ? Math.max(0.05, num(P.shade) * (imp ? 1.05 : 1)) : 0]);
      set('k1', [P.sun, P.ambient, P.size, P.cover]);
      set('k2', [P.fwd, Math.min(1, num(P.multi)), P.glint, P.erode]);
      const c01 = (x) => Math.min(1, Math.max(0, x));
      set('k3', [
        P.streak,
        !leap ? P.cap * 0.45 : pre ? P.cap * 0.5 : P.cap * 0.6,
        P.lit,
        leap || (ns && ti < 2.5 && ti > -1) ? Math.min(1, P.open * c01((ti + 0.08) / 0.04)) : 0,
      ]);
      const s = state(f.time),
        cl = c01((f.time - (S.clear - 0.6)) / 0.5);
      const h = s.wh || s.wc;
      const g0y = leap ? O[1] : O[1] + S.ground(s.c[0], s.c[2]);
      const up = Math.max(s.wc[1], g0y + 0.1),
        hy = Math.max(h[1], g0y + 0.08);
      const out = c01((f.time - (S.clear - 0.15)) / 0.3);
      let bx = s.wc[0] - h[0],
        bz = s.wc[2] - h[2];
      const bl = Math.hypot(bx, bz) || 1;
      bx /= bl;
      bz /= bl;
      const walk = !(leap || (ns && ti < 2.5 && ti > -1)),
        tl = walk ? 0.45 : 0.42 - 0.17 * out;
      set('b0', [s.wc[0], up, s.wc[2], walk ? 0.17 : 0.15]);
      set('b1', [h[0], hy, h[2], P.open * Math.max(cl, 0.6)]);
      const dive = walk ? 0 : (1 - out) * c01(1 - (ti - 0.15) / 0.25);
      set('b2', [
        s.wc[0] + bx * tl * (1 - 0.5 * dive),
        walk ? up - 0.03 : up + 0.08 * (1 - out) + 0.25 * dive,
        s.wc[2] + bz * tl * (1 - 0.5 * dive),
        leap ? 0 : 1,
      ]);
      const on = !pre && sil && ti < 0.8 && P.open > 0 && sil(f.time, U, rows.length * 4);
      set('k10', [
        on ? Math.min(1, num(P.open) * 1.25) : 0,
        num(P.burstGrain),
        Math.max(0.3, num(P.burstSize)),
        BURST.info ? Math.min(1.5, num(BURST.k) * num(BURST.shade)) : 0,
      ]);
      dev.queue.writeBuffer(ubo, 0, U);
      dev.queue.writeBuffer(bI, 0, live, 0, nf + ns);
    },
    encodeTransparent(enc) {
      if (!nf && !ns) return;
      const T = targets();
      if (gridOn) enc.clearBuffer(bA);
      const c = enc.beginComputePass();
      c.setBindGroup(0, r.frameBG);
      c.setBindGroup(1, r.emptyBG);
      c.setPipeline(pP);
      c.setBindGroup(2, gP);
      c.dispatchWorkgroups(1);
      if (gridOn) {
        c.setPipeline(pS);
        c.setBindGroup(2, gS);
        c.dispatchWorkgroups(Math.ceil(cnt[0] / 64));
        c.setPipeline(pL);
        c.setBindGroup(2, gL);
        c.dispatchWorkgroups(W.GX / 4, W.GY / 4, W.GZ / 4);
        c.setPipeline(pN);
        c.setBindGroup(2, gN);
        c.dispatchWorkgroups(1);
      }
      if (nf > cnt[0]) {
        c.setPipeline(pE);
        c.setBindGroup(2, gE);
        c.dispatchWorkgroups(Math.ceil((nf - cnt[0]) / 64));
      }
      c.end();
      if (vol || P.matte > 0) {
        const p = enc.beginRenderPass({
          colorAttachments: [T.cv, T.zv].map((view) => ({
            view,
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: [0, 0, 0, 0],
          })),
        });
        p.setPipeline(pH);
        p.setBindGroup(0, r.frameBG);
        p.setBindGroup(1, r.emptyBG);
        p.setBindGroup(2, T.gH);
        p.draw(4);
        p.end();
      }
    },
    drawTransparent(pass) {
      if (!nf && !ns) return;
      pass.setBindGroup(1, r.emptyBG);
      if ((vol || P.matte > 0) && RT) {
        pass.setPipeline(pM);
        pass.setBindGroup(2, RT.gM);
        pass.draw(4);
      }
      if (P.matte > 0) return;
      if (fleckOn) {
        pass.setPipeline(pFl);
        pass.setBindGroup(2, gF);
        pass.draw(4, cnt[0] * W.KF + ns * W.KS);
      }
      if (cnt[2]) {
        pass.setPipeline(pC);
        pass.setBindGroup(2, gF);
        pass.draw(4, cnt[2] * W.KC);
      }
      if (cnt[1]) {
        pass.setPipeline(pG);
        pass.setBindGroup(2, gF);
        pass.draw(4, cnt[1] * KG);
      }
    },
    drawTransparentDepth(pass) {
      if ((!nf && !ns) || !P.depth || P.matte > 0) return;
      pass.setBindGroup(1, r.emptyBG);
      if (fleckOn && P.depth > 1) {
        pass.setPipeline(pZf);
        pass.setBindGroup(2, gF);
        pass.draw(4, cnt[0] * W.KF + ns * W.KS);
      }
      if (cnt[2]) {
        pass.setPipeline(pZc);
        pass.setBindGroup(2, gF);
        pass.draw(4, cnt[2] * W.KC);
      }
      if (cnt[1]) {
        pass.setPipeline(pZ);
        pass.setBindGroup(2, gF);
        pass.draw(4, cnt[1] * KG);
      }
    },
    dispose() {
      for (const b of [ubo, bH, bS, bI, bC, bR, bA, tex, ntex, t3, RT?.c, RT?.z]) b?.destroy();
    },
  };
  return m;
}

const sync = (api, t) => hostSet(!!st.m && st.live && +api.params.k > 0, st.P || HOST, t);
export const ext = {
  name: 'pwgroom',
  order: 60,
  data: 2,
  store: HOST_ROWS,
  knobs: { k: 1, amount: 1, height: 1, steps: 1, dust: 1 },
  early(ctx, api) {
    const o = ctx.options?.pwgroom;
    st.live = true;
    st.m = null;
    st.P = null;
    hostEarly(o !== false && !o?.keepHost, api);
  },
  shader: hostShader,
  create(ctx, api) {
    try {
      st.m = create(ctx, api);
      sync(api);
      return st.m;
    } catch (e) {
      console.error('[pwgroom] air failed', e?.stack || e);
      st.m = null;
      sync(api);
      return null;
    }
  },
  off(on, api) {
    st.live = !!on;
    sync(api);
  },
  update(f, api) {
    sync(api, f.time);
  },
};
