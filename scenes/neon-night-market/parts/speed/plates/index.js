import { shader, viewProj, basis } from '../../../core/gpu.js';
import { BAKE, BAKE2, MIX, PROJ } from './wgsl.js';
import * as GUARD from '../guard.js';

const DEFAULTS = {
  samples: 4,
  fireSamples: 2,
  fireKeys: 4,
  full: 1,
  keys: 12,
  keyDiv: 4,
  driftKeyHalf: 1,
  ownDark: 1,
  leanDepth: 0,
  tol: 3.0,
  tolMax: 40,
  maxMB: 380,
  maxShots: 12,
  moreMB: 60,
  cull: 1,
  pan: 1,
  panKeys: 16,
  panKeyDiv: 4,
  again: 16,
  againAt: 0.6,
  pass: 'stall2',
  views: null,
  locked: 1,
  drift: 1,
  plates: 3,
  driftSamples: 4,
  driftFireKeys: 3,
  driftFireDiv: 2,
  driftKeys: 6,
  density: null,
  tight: 0.7,
  tightDensity: 0.65,
  tightPlates: 4,
  minDensity: 0.5,
  fill: 1,
  hold: 1,
};

const HDR = 'rgba16float';
const SHARED = 8;
const flum = (c) => 0.4 * c[0] + 0.4 * c[1] + 0.2 * c[2];
const halton = (i, b) => {
  let f = 1,
    r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};
const okCam = (c) =>
  !!c && c.position && c.target && c.position.length >= 3 && c.target.length >= 3 && c.fovY > 0 && c.fovY < 3.2;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const isOff = (v) =>
  v === 0 ||
  v === false ||
  v === '0' ||
  v === 'off' ||
  (v && typeof v === 'object' && (v.on === 0 || v.on === false || v.off));

function fireDriver(S, set) {
  const rig = S.lightRig,
    look = set.look || {};
  const list = (F) => (Array.isArray(F) ? F : F ? [F] : []).filter((q) => q && q.I && q.pos);
  const sum = (L) => {
    const I = [0, 0, 0];
    for (const q of L) for (let c = 0; c < 3; c++) I[c] += +q.I[c] || 0;
    return I;
  };
  if (rig && typeof rig.fire === 'function') {
    const raw = rig.fire;
    let any = false;
    try {
      for (let i = 0; i < 12 && !any; i++) any = list(raw.call(rig, 0.1 + i * 0.25)).length > 0;
    } catch (e) {
      any = false;
    }
    if (any) {
      const seen = (t) => {
        if (typeof set.fireAt === 'function') {
          const f = set.fireAt(t);
          if (f && f.I) return [f.I[0], f.I[1], f.I[2]];
        }
        return sum(list(rig.fire(t)));
      };
      let shape = null,
        held = [];
      return {
        kind: 'rig',
        at: seen,
        hold(t, span = 3) {
          shape = list(raw.call(rig, t)).map((q) => ({ ...q, I: [...q.I], pos: [...q.pos] }));
          held = GUARD.followers(S, set, t, span);
        },
        with(k, t, fn) {
          const prev = rig.fire,
            src = k === 0 ? list(raw.call(rig, t)) : shape;
          const L = (src.length ? src : shape).map((q) => ({ ...q, I: q.I.map((x) => x * k) }));
          rig.fire = () => L;
          try {
            if (rig.fire === prev) throw new Error('fire cannot be held');
            return GUARD.holding(held, set, k, t, fn);
          } finally {
            rig.fire = prev;
          }
        },
      };
    }
  }
  const fire = S.kitchen && S.kitchen.fire;
  if (fire && (fire.level || fire.power) && typeof look.fire === 'number') {
    const f0 = look.fire,
      i0 = look.fireIdle || 0;
    const seen = (t) => {
      if (typeof set.fireAt === 'function') {
        const f = set.fireAt(t);
        return f && f.I ? [...f.I] : [0, 0, 0];
      }
      const lv = Math.min(1.2, fire.level ? fire.level(t) : fire.power(t)),
        fl = 0.85 + 0.15 * Math.sin(t * 23) * Math.sin(t * 9.1),
        I = (i0 * fl + lv * 5) * f0;
      return [1.9 * I, 0.78 * I, 0.24 * I];
    };
    return {
      kind: 'look',
      at: seen,
      hold() {},
      with(k, t, fn) {
        const a = set.look.fire;
        set.look.fire = a * k;
        try {
          return fn();
        } finally {
          set.look.fire = a;
        }
      },
    };
  }
  return null;
}

function findCameras(cameras) {
  const out = [],
    have = new Set();
  let given = null;
  try {
    given = typeof cameras === 'function' ? cameras() : cameras;
  } catch (e) {
    given = null;
  }
  for (const g of given || [])
    if (g && g.name && !have.has(g.name) && typeof g.cam === 'function') {
      try {
        if (okCam(g.cam(0))) {
          have.add(g.name);
          out.push({ name: g.name, cam: g.cam });
        }
      } catch (e) {}
    }
  return out;
}

const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

const poseGap = (a, b, zm) => dist(a.position, b.position) + 0.5 * zm * dist(a.B.f, b.B.f);

function planPlates(path, W, H, zn, zm, zf, C) {
  const P = path.map((c) => ({ c, position: [...c.position], B: basis(c) }));
  let ext = 0;
  for (const a of P) for (let i = 0; i < P.length; i += 3) ext = Math.max(ext, poseGap(a, P[i], zm));
  const N = C.single ? 1 : Math.max(1, Math.min(4, C.plates | 0, Math.ceil(ext / (zm * (C.spacing ?? 0.012))) || 1));
  const mean = [0, 1, 2].map((k) => P.reduce((s, p) => s + p.position[k], 0) / P.length);
  let first = 0;
  P.forEach((p, i) => {
    if (dist(p.position, mean) > dist(P[first].position, mean)) first = i;
  });
  let cen =
    N === 1 ? [P.reduce((b, p) => (dist(p.position, mean) < dist(b.position, mean) ? p : b), P[0])] : [P[first]];
  if (C.single) {
    const fm = [0, 1, 2].map((k) => P.reduce((s, p) => s + p.B.f[k], 0) / P.length);
    cen = [P.reduce((b, p) => (dist(p.B.f, fm) < dist(b.B.f, fm) ? p : b), P[0])];
  }
  while (cen.length < N) {
    let bi = 0,
      bd = -1;
    P.forEach((p, i) => {
      const g = Math.min(...cen.map((q) => poseGap(p, q, zm)));
      if (g > bd) {
        bd = g;
        bi = i;
      }
    });
    cen.push(P[bi]);
  }
  let asg = [];
  for (let it = 0; it < 8; it++) {
    asg = P.map((p) => {
      let bi = 0,
        bd = 1e9;
      cen.forEach((q, i) => {
        const g = poseGap(p, q, zm);
        if (g < bd) {
          bd = g;
          bi = i;
        }
      });
      return bi;
    });
    cen = cen.map((q, i) => {
      const M = P.filter((_, j) => asg[j] === i);
      if (!M.length) return q;
      const m = [0, 1, 2].map((k) => M.reduce((s, p) => s + p.position[k], 0) / M.length);
      const out = C.outward ?? 0.25,
        mm = N > 1 ? m.map((v, k) => v + (v - mean[k]) * out) : m;
      const near = M.reduce((b, p) => (dist(p.position, mm) < dist(b.position, mm) ? p : b), M[0]);
      const sh = sub3(mm, near.position);
      return {
        c: { ...near.c, position: mm, target: [0, 1, 2].map((k) => near.c.target[k] + sh[k]) },
        position: mm,
        B: near.B,
      };
    });
  }
  let spread = 0;
  P.forEach((p, i) => {
    spread = Math.max(spread, poseGap(p, cen[asg[i]], zm));
  });
  const asp = W / H;
  const reach = Math.max(spread * 1.6, ext * 0.35, 1e-3);
  const boxes = cen.map((q, i) => {
    let x0 = 1e9,
      x1 = -1e9,
      y0 = 1e9,
      y1 = -1e9;
    P.forEach((p, j) => {
      if (asg[j] !== i && poseGap(p, q, zm) > reach) return;
      const th = Math.tan(p.c.fovY / 2);
      for (const z of [zn, zm, zf])
        for (const sx of [-1, 0, 1])
          for (const sy of [-1, 0, 1]) {
            const X = [0, 1, 2].map(
              (k) => p.position[k] + (p.B.f[k] + p.B.r[k] * sx * th * asp + p.B.u[k] * sy * th) * z - q.position[k],
            );
            const zz = Math.max(0.05, dot3(X, q.B.f)),
              x = dot3(X, q.B.r) / zz,
              y = dot3(X, q.B.u) / zz;
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
            y0 = Math.min(y0, y);
            y1 = Math.max(y1, y);
          }
    });
    return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hx: ((x1 - x0) / 2) * 1.03, hy: ((y1 - y0) / 2) * 1.03 };
  });
  const hx = Math.max(...boxes.map((b) => b.hx)),
    hy = Math.max(...boxes.map((b) => b.hy));
  const th0 = Math.min(...P.map((p) => Math.tan(p.c.fovY / 2)));
  if (hy > th0 * 2.2 || hx > th0 * asp * 2.2) return null;
  const lim = C.maxDim || 8192,
    dens = Math.min(((C.density || 1) * (H / 2)) / th0, lim / (2 * Math.max(hx, hy)));
  const pw = Math.max(16, Math.round((2 * hx * dens) / 2) * 2),
    ph = Math.max(16, Math.round((2 * hy * dens) / 2) * 2),
    hy2 = (hx * ph) / pw;
  const list = cen.map((q, i) => {
    const b = boxes[i];
    const cam = {
      ...q.c,
      position: [...q.position],
      target: [...q.c.target],
      fovY: 2 * Math.atan(hy2),
      shift: [-b.cx / hx, -b.cy / hy2],
    };
    return { cam, vp: viewProj(cam, pw / ph), position: q.position, B: q.B };
  });
  const lo = [0, 1, 2].map((k) => Math.min(...P.map((p) => p.position[k])) - 0.01),
    hi = [0, 1, 2].map((k) => Math.max(...P.map((p) => p.position[k])) + 0.01);
  return {
    pw,
    ph,
    list,
    lo,
    hi,
    zm,
    density: dens / (H / 2 / th0),
    sigma: Math.max(0.005, (N > 1 ? ext / N : ext) * (C.blend ?? 0.6)),
  };
}

export async function attach({ R, S, st, cfg, px, host, cameras }) {
  if (isOff(cfg)) return null;
  const C = { ...DEFAULTS, ...(cfg && typeof cfg === 'object' ? cfg : {}) };
  const o = (S && S.opts) || {};
  const liveQ = (S.prod && S.prod.quality === 'live') || /^(live|low|fast|realtime)$/i.test(String(o.quality || ''));
  if (!liveQ || (globalThis.__speedHostRecord && !globalThis.__speedHostRecord.plates)) return null;
  host = host || (px && px.host);
  if (!px || !px.passes || !host || !host.d || !R) return null;
  const name = (S.hostSkip && S.hostSkip.pass) || C.pass;
  const rec =
    px.passes.find((r) => r.name === name && r.st && r.st.opaque) ||
    px.passes.find((r) => r.name === C.pass && r.st && r.st.opaque);
  if (!rec || typeof rec.q.resize !== 'function') return null;
  const set = S[rec.name] || S.stall2;
  if (!set || !set.look || set.clear === false) return null;
  const HINT = GUARD.hints(set);
  if (HINT.off || set.plates === 0 || set.plates === false) return null;
  if (HINT.cfg && typeof HINT.cfg === 'object') Object.assign(C, HINT.cfg, cfg && typeof cfg === 'object' ? cfg : {});
  if (S && S.shotset && Array.isArray(S.shotset.SHOTS))
    Object.assign(
      C,
      { views: S.shotset.SHOTS.map((q) => q.name), tightDensity: 1 },
      cfg && typeof cfg === 'object' ? cfg : {},
    );
  const d = host.d,
    live = rec.st.opaque;
  const info = { state: 'idle', shots: {}, mb: 0, ms: 0, used: 0, missed: 0 };
  let on = true,
    dead = false;
  const span = Math.min(12, Math.max(0.5, +(S.kitchen && S.kitchen.drive && S.kitchen.drive.dur) || st.span || 3));
  let cams = findCameras(cameras);
  if (C.views) {
    const V = [].concat(typeof C.views === 'string' ? C.views.split(',') : C.views);
    cams = cams.filter((c) => V.includes(c.name));
  }
  if (HINT.skip) cams = cams.filter((c) => ![].concat(HINT.skip).includes(c.name));
  const most = Math.max(0, (C.maxShots ?? 12) | 0);
  let left = [];
  if (cams.length > most) {
    left = cams.slice(most).map((c) => c.name);
    cams = cams.slice(0, most);
  }
  const extra = new Set(cams.slice(SHARED).map((c) => c.name));
  const given = cfg && typeof cfg === 'object' ? cfg : {};
  if (!cams.length) return null;
  if (set.fastBoot) {
    try {
      const snapBase = new URL('../../../snap/', import.meta.url);
      const { createUnpacker, fetchJsonCached } = await import('../../../snap/fast-plates.js');
      const meta = await fetchJsonCached(new URL('plates/meta.json', snapBase).href).catch(() => null);
      if (meta && meta.shots) {
        const compact = d.features.has('rg11b10ufloat-renderable') && C.compact !== 0;
        const BASE = compact ? 'rg11b10ufloat' : HDR;
        const GF = globalThis.__gi && globalThis.__gi.fire && globalThis.__gi.fire.plates;
        const lay = (L, vis = 2) =>
          d.createBindGroupLayout({
            entries: [...L.map((x, i) => ({ binding: i, visibility: vis, ...x })), ...(GF ? GF.layout : [])],
          });
        const UB = { buffer: { type: 'uniform' } },
          TA = { texture: { viewDimension: '2d-array' } },
          SA = { sampler: {} },
          TZ = { texture: { sampleType: 'depth' } };
        const LP = lay([UB, TA, TA, TA, TA, TA, SA, TZ]);
        const [mP, mPan, unpacker] = await Promise.all([
          shader(d, PROJ, 'plates-proj'),
          shader(
            d,
            PROJ.slice(0, PROJ.indexOf('@fragment fn fproj')) +
              `
struct PanO { @location(0) c: vec4f, @builtin(frag_depth) z: f32 };
@fragment fn fpan(q: Q) -> PanO {
  let ndc = vec2f(q.uv.x * 2.0 - 1.0, 1.0 - q.uv.y * 2.0);
  let dir = u.rz.xyz + u.rx.xyz * ndc.x + u.ry.xyz * ndc.y;
  let c = u.pl[0].vp * vec4f(u.eye.xyz + dir, 1.0);
  let uv = vec2f(c.x / c.w * 0.5 + 0.5, 0.5 - c.y / c.w * 0.5);
  var o: PanO;
  o.c = vec4f(shade(uv, 0), 1.0);
  let zp = textureSampleLevel(tZ, smp, uv, 0, 0.0).r * u.o.z;
  o.z = clamp(zp * c.w, 0.0, 1.0);
  return o;
}
`,
            'plates-pan',
          ),
          createUnpacker(d, BASE),
        ]);
        const [pProj, pPan] = await Promise.all([
          d.createRenderPipelineAsync({
            layout: d.createPipelineLayout({ bindGroupLayouts: [LP] }),
            vertex: { module: mP, entryPoint: 'vq' },
            fragment: { module: mP, entryPoint: 'fproj', targets: [{ format: HDR }] },
          }),
          d.createRenderPipelineAsync({
            layout: d.createPipelineLayout({ bindGroupLayouts: [LP] }),
            vertex: { module: mPan, entryPoint: 'vq' },
            fragment: { module: mPan, entryPoint: 'fpan', targets: [{ format: HDR }] },
            depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'always' },
          }),
        ]);
        const lin = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
        const pU = new Float32Array(32 + 80 + 4);
        const pB_ = d.createBuffer({
          size: Math.max(80, pU.byteLength + 16),
          usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        });
        const grpLP = (res, depView) =>
          d.createBindGroup({
            layout: LP,
            entries: [
              ...[{ buffer: pB_ }, ...res, depView].map((resource, binding) => ({
                binding,
                resource: resource instanceof GPUBuffer ? { buffer: resource } : resource,
              })),
              ...(GF ? GF.group : []),
            ],
          });
        let fire = null;
        try {
          fire = C.fire === 0 ? null : fireDriver(S, set);
        } catch {
          fire = null;
        }
        let peak = 0,
          Ip = [0, 0, 0];
        if (fire) {
          const N = Math.round(span * 60);
          for (let i = 0; i <= N; i++) {
            const t = (i / N) * span,
              I = fire.at(t),
              l = flum(I);
            if (l > peak) {
              peak = l;
              Ip = I;
            }
          }
          if (!(peak > 1e-4)) fire = null;
        }
        const fx = (t) => {
          if (!fire) return { x: 0, tint: [1, 1, 1] };
          const I = fire.at(t),
            x = Math.max(0, flum(I) / peak);
          return {
            x,
            tint: [0, 1, 2].map((c) => (x > 1e-4 && Ip[c] > 1e-6 ? Math.min(3, Math.max(0, I[c] / Ip[c] / x)) : 1)),
          };
        };
        const camMap = new Map(cams.map((c) => [c.name, c.cam]));
        const shotsByName = new Map();
        const loadingByName = new Map();
        const shots = [];
        const stand = GUARD.makeStandIn({ live, q: rec.q, set, C });
        const depthOnly = (e, t, cam, F, m = 0) => stand.depth(e, t, cam, F, m);
        const between = (K, t) => {
          if (K.length < 2) return [0, 0, 0];
          let i = 0;
          while (i < K.length - 2 && t > K[i + 1]) i++;
          return [i, i + 1, Math.min(1, Math.max(0, (t - K[i]) / Math.max(1e-6, K[i + 1] - K[i])))];
        };
        const same = (a, b) =>
          Math.abs(a.fovY - b.fovY) < 1e-5 &&
          dist(a.position, b.position) < 2e-4 &&
          dist(a.target, b.target) < 2e-4 &&
          (a.roll || 0) === (b.roll || 0) &&
          !a.shift === !b.shift &&
          !a.up === !b.up;
        if (!host.w && o.width > 0 && o.height > 0) R.resize(Math.round(o.width), Math.round(o.height));
        const W0 = host.w || meta.W,
          H0 = host.h || meta.H;
        const depView = () =>
          (host.RT && host.RT.dep) || d.createTexture({ size: [1, 1], format: 'depth32float', usage: 20 }).createView();
        const loadOne = (pm) => {
          if (shotsByName.has(pm.name)) return Promise.resolve(shotsByName.get(pm.name));
          if (loadingByName.has(pm.name)) return loadingByName.get(pm.name);
          const camAtFn = camMap.get(pm.name) || (() => cams[0].cam(0));
          const p = unpacker
            .loadShot(pm, snapBase, pm.zShift ?? meta.zShift ?? 0, fx, camAtFn, grpLP, lin, depView())
            .then((s) => {
              shotsByName.set(pm.name, s);
              shots.push(s);
              info.shots[pm.name] = { on: true, prebaked: true };
              return s;
            });
          loadingByName.set(pm.name, p);
          return p;
        };
        const matchMeta = (cam, t) => {
          for (const pm of meta.shots) {
            const p = cam.position;
            if (
              p[0] < pm.lo[0] ||
              p[1] < pm.lo[1] ||
              p[2] < pm.lo[2] ||
              p[0] > pm.hi[0] ||
              p[1] > pm.hi[1] ||
              p[2] > pm.hi[2]
            )
              continue;
            const cFn = camMap.get(pm.name);
            if (cFn && same(cam, cFn(t))) return pm;
          }
          return null;
        };
        const t0 = performance.now();
        const K = S.kitchen || {};
        const fireWaits = [K.fire, K.fgpu]
          .filter((f) => f && f.ready && f.ready.then)
          .map((f) => Promise.resolve(f.ready).catch(() => 0));
        await Promise.all([...meta.shots.map((pm) => loadOne(pm)), ...fireWaits]);
        info.state = 'ready';
        info.ms = Math.round(performance.now() - t0);
        info.prebaked = true;
        const bgProm = Promise.resolve(shots);
        let last = null;
        const find = (cam, t) => {
          const fits = (s) => {
            if (s.bad) return false;
            const p = cam.position;
            if (
              p[0] < s.lo[0] ||
              p[1] < s.lo[1] ||
              p[2] < s.lo[2] ||
              p[0] > s.hi[0] ||
              p[1] > s.hi[1] ||
              p[2] > s.hi[2]
            )
              return false;
            return same(cam, s.camAt(t));
          };
          if (last && fits(last)) return last;
          for (const s of shots) if (s !== last && fits(s)) return (last = s);
          return null;
        };
        function fillProjU(s, t, cam) {
          if (GF) GF.use(s, t, cam, false, fx);
          const f = s.fx(t),
            [a, b, w] = between(s.KT, t);
          let [fa, fb, fw] = between(s.FT, t);
          if (fw > 0.998) {
            fa = fb;
            fw = 0;
          }
          const B = basis(cam),
            th = Math.tan(cam.fovY / 2),
            asp = (host.w || W0) / (host.h || H0);
          pU.set([
            f.x > 1e-3 ? f.x : 0,
            a,
            b,
            w,
            f.tint[0],
            f.tint[1],
            f.tint[2],
            s.keys ? 1 : 0,
            fa,
            fb,
            fw,
            0,
            cam.position[0],
            cam.position[1],
            cam.position[2],
            0,
            B.r[0] * th * asp,
            B.r[1] * th * asp,
            B.r[2] * th * asp,
            0,
            B.u[0] * th,
            B.u[1] * th,
            B.u[2] * th,
            C.edgeW ?? 0.15,
            B.f[0],
            B.f[1],
            B.f[2],
            C.slope ?? 0.03,
            s.list.length,
            C.ztol ?? 0.01,
            1 / s.zsc,
            C.fill ?? 1,
          ]);
          const me = { position: cam.position, B },
            G = s.list.map((p) => poseGap(me, p, s.zm)),
            g0 = Math.min(...G);
          s.list.forEach((p, i) => {
            const o = 32 + i * 20,
              q = (G[i] - g0) / s.sigma;
            pU.set(p.vp, o);
            pU[o + 16] = Math.exp(-q * q) * 0.98 + 0.02;
            pU[o + 17] = i * s.FT.length;
            pU[o + 18] = i * s.KT.length;
            pU[o + 19] = i;
          });
          for (let i = s.list.length; i < 4; i++) pU[32 + i * 20 + 16] = 0;
          const ord = s.list.map((_, i) => i).sort((a, b) => pU[48 + b * 20] - pU[48 + a * 20] || a - b);
          for (let i = 0; i < 4; i++) pU[112 + i] = i < ord.length ? ord[i] : i;
          pU[15] = C.cull ? (C.cullAt ?? 0.04 / 0.96) : -1;
          pU[11] = C.cull ? (C.cullRest ?? 1) : 0;
          d.queue.writeBuffer(pB_, 0, pU);
        }
        function proj(e, s, t, cam, cv) {
          fillProjU(s, t, cam);
          const p = e.beginRenderPass({
            colorAttachments: [{ view: cv, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
          });
          p.setPipeline(pProj);
          p.setBindGroup(0, s.g);
          p.draw(3);
          p.end();
        }
        const dummyDep = d.createTexture({ size: [1, 1], format: 'depth32float', usage: 20 }).createView();
        function projPan(e, s, t, cam, cv, dv) {
          fillProjU(s, t, cam);
          if (!s.gPan) s.gPan = grpLP(s.res, dummyDep);
          const p = e.beginRenderPass({
            colorAttachments: [{ view: cv, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
            depthStencilAttachment: { view: dv, depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'store' },
          });
          p.setPipeline(pPan);
          p.setBindGroup(0, s.gPan);
          p.draw(3);
          p.end();
        }
        const wrapped = function (e, t, cam, F) {
          if (on && !dead && st.on !== false && !F.solo && !(F.samples > 1) && !F.off) {
            const s = find(cam, t);
            if (s) {
              const useFproj = set.plates && set.plates.hasShotDepth && set.plates.hasShotDepth(s.name);
              if (!useFproj && s.list.length === 1 && dist(cam.position, s.list[0].position) < 1e-4) {
                projPan(e, s, t, cam, F.color || F.RT.col, F.depth || F.RT.dep);
                info.used++;
                return;
              }
              set._curPlateShot = s.name;
              if (depthOnly(e, t, cam, F, s.late)) {
                const dv = F.depth || (F.RT && F.RT.dep);
                if (dv && s.depView !== dv) {
                  s.depView = dv;
                  s.g = grpLP(s.res, dv);
                }
                proj(e, s, t, cam, F.color || F.RT.col);
                info.used++;
                return;
              }
            }
            info.missed++;
          }
          return live.call(this, e, t, cam, F);
        };
        rec.st.opaque = wrapped;
        const rs0 = rec.q.resize;
        rec.q.resize = function (w, h, rt, ...rest) {
          const r = rs0.call(this, w, h, rt, ...rest);
          if (rt === host.RT) {
            for (const s of shots) s.g = grpLP(s.res, rt.dep);
          }
          return r;
        };
        const dis0 = rec.q.dispose;
        rec.q.dispose = function (...a) {
          dead = true;
          for (const s of shots) for (const t of s.own || []) t.destroy();
          pB_.destroy();
          unpacker.dispose();
          if (dis0) return dis0.apply(this, a);
        };
        return {
          info,
          cfg: C,
          prebaked: true,
          bgProm,
          toggle(v) {
            on = !!v;
          },
          shots: () => shots,
          matches: (cam, t) => !!matchMeta(cam, t),
          async ensureShot(cam, t) {
            const pm = matchMeta(cam, t);
            if (!pm) return false;
            await loadOne(pm);
            const s = shotsByName.get(pm.name);
            if (s && host.RT && host.RT.dep) s.g = grpLP(s.res, host.RT.dep);
            return true;
          },
          rebuild: () => bgProm,
          detach() {
            dead = true;
            for (const s of shots) for (const t of s.own || []) t.destroy();
            rec.st.opaque = live;
            rec.q.resize = rs0;
            if (dis0) rec.q.dispose = dis0;
            else delete rec.q.dispose;
          },
        };
      }
    } catch (e) {
      console.warn('plates prebaked fallback:', e);
    }
  }
  const compact = d.features.has('rg11b10ufloat-renderable') && C.compact !== 0;
  const BASE = compact ? 'rg11b10ufloat' : HDR;
  const [mB, mB2, mM, mP] = await Promise.all([
    shader(d, BAKE, 'plates-bake'),
    shader(d, BAKE2, 'plates-bake2'),
    shader(d, MIX, 'plates-mix'),
    shader(d, PROJ, 'plates-proj'),
  ]);
  const GF = globalThis.__gi && globalThis.__gi.fire && globalThis.__gi.fire.plates,
    GFL = new Set();
  const lay = (L, vis = 2, x) => {
    const l = d.createBindGroupLayout({
      entries: [...L.map((x, i) => ({ binding: i, visibility: vis, ...x })), ...(x && GF ? GF.layout : [])],
    });
    if (x && GF) GFL.add(l);
    return l;
  };
  const UB = { buffer: { type: 'uniform' } },
    TF = { texture: {} },
    TU = { texture: { sampleType: 'unfilterable-float' } },
    TA = { texture: { viewDimension: '2d-array' } },
    SA = { sampler: {} },
    TZ = { texture: { sampleType: 'depth' } };
  const LB = lay([UB, TF, TF, TF, SA, TZ]),
    LB2 = lay([UB, TU, TU, TU, TU]),
    LM = lay([UB, TF, TA, TF, TU, TA, SA], 2, 1),
    LP = lay([UB, TA, TA, TA, TA, TA, SA, TZ], 2, 1);
  const add1 = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
  const mk = (L, m, fs, format, extra = {}) =>
    d.createRenderPipelineAsync({
      layout: d.createPipelineLayout({ bindGroupLayouts: [L] }),
      vertex: { module: m, entryPoint: 'vq' },
      fragment: { module: m, entryPoint: fs, targets: [{ format, ...(extra.blend ? { blend: extra.blend } : {}) }] },
      ...(extra.ds ? { depthStencil: extra.ds } : {}),
    });
  const ACC = HDR;
  const specs = {
    add: [LB, mB, 'fadd', ACC, { blend: add1 }],
    mean: [LB, mB, 'fmean', HDR],
    meanB: [LB, mB, 'fmean', BASE],
    depth: [LB, mB, 'fdepth', 'r32float'],
    depth16: [LB, mB, 'fdepth', 'r16float'],
    proj: [LP, mP, 'fproj', HDR],
    fire: [LB, mB, 'ffire', HDR],
    basis: [LB, mB, 'fbasis', BASE],
    bend: [LB, mB, 'fbend', 'r16float'],
    box: [LB, mB, 'fbox', HDR],
    key: [LB, mB, 'fkey', 'rgba8unorm'],
    check: [LB2, mB2, 'fcheck', 'rgba8unorm'],
    mix: [LM, mM, 'fmix', HDR, { ds: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'always' } }],
  };
  const PP = {};
  await Promise.all(
    Object.entries(specs).map(async ([k, s]) => {
      PP[k] = await mk(...s);
    }),
  );
  const lin = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const grp = (L, res) =>
    d.createBindGroup({
      layout: L,
      entries: [
        ...res.map((r, i) => ({ binding: i, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
        ...(GF && GFL.has(L) ? GF.group : []),
      ],
    });
  const blank = d.createTexture({ size: [1, 1, 2], format: HDR, usage: 4 | 2 });
  const blankV = blank.createView({ dimension: '2d' }),
    blankA = blank.createView({ dimension: '2d-array' });
  const blankZ = d.createTexture({ size: [1, 1], format: 'depth32float', usage: 20 }).createView();
  const ubuf = (a) =>
    d.createBuffer({ size: Math.max(80, a.byteLength + 16), usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const mU = new Float32Array(16),
    mB_ = ubuf(mU);
  const pU = new Float32Array(32 + 80 + 4),
    pB_ = ubuf(pU);
  const gainNow = () => (S.lightRig && typeof S.lightRig.gain === 'number' ? S.lightRig.gain : 1);
  const sig = () => {
    const L = set.look || {};
    let s = '' + gainNow() + GUARD.sign(set);
    for (const k of Object.keys(L).sort()) {
      const v = L[k];
      if (v === undefined) continue;
      s += ';' + k + '=' + (typeof v === 'object' && v ? JSON.stringify(v) : v);
    }
    return s;
  };
  const refs = () => {
    const r = S.lightRig || {};
    return [set.look, set.scene, set.over, set.scene && set.scene.live, S.lightRig, r.rig, r.on, S.stall2Light];
  };
  const RN = ['look', 'scene', 'over', 'live', 'lightRig', 'rig', 'on', 'stall2Light'];
  const changed = () => {
    const r = refs();
    for (let i = 0; i < r.length; i++)
      if (r[i] !== built.refs[i]) {
        info.changed = RN[i];
        return true;
      }
    const g = sig();
    if (g !== built.sig) {
      info.changed = 'settings';
      if (C.debug) {
        const a = built.sig.split(';'),
          b = g.split(';');
        info.changed +=
          ' ' + b.filter((x) => !a.includes(x)).slice(0, 5) + ' was ' + a.filter((x) => !b.includes(x)).slice(0, 5);
      }
      return true;
    }
    return false;
  };
  let shots = [],
    built = null,
    busy = null,
    gen = 0;
  const bpp = (f) => (f === 'rgba32float' ? 16 : f === HDR ? 8 : f === 'r16float' ? 2 : 4);
  const free = () => {
    for (const s of shots) for (const t of s.own || []) t.destroy();
    shots = [];
    built = null;
    info.mb = 0;
  };
  let F0 = null,
    placed = null;
  function place(t, cam) {
    if (placed && F0 && placed.t === t && placed.cam === cam) return;
    placed = null;
    const keep = [];
    for (const r of px.passes)
      for (const s in r.st) {
        if (s === 'frame' && r !== rec) continue;
        keep.push([r, s, r.st[s]]);
        r.st[s] = nop;
      }
    rec.st.opaque = (e, t2, c2, F) => {
      F0 = F;
    };
    try {
      R.api.draw(t, cam);
    } finally {
      for (const [r, s, f] of keep) r.st[s] = f;
    }
    if (!F0) throw new Error('the set pass did not run');
    placed = { t, cam };
  }
  const nop = () => {};
  let warmed = !!(host.w && px.F);
  async function bake(W, H) {
    const t0 = performance.now(),
      my = ++gen;
    free();
    info.state = 'baking';
    info.shots = {};
    info.size = [W, H];
    for (const n of left) info.shots[n] = { on: false, why: 'too many cameras' };
    const tmp = [],
      ubs = [];
    const T = (own, w, h, format, layers = 1, usage = 20 | 3) => {
      const t = d.createTexture({ size: [w, h, layers], format, usage });
      own.push(t);
      return t;
    };
    const submit = (f) => {
      const e = d.createCommandEncoder();
      f(e);
      d.queue.submit([e.finish()]);
    };
    let ui = 0;
    const ub = (P) => {
      const b = ubs[ui] || (ubs[ui] = ubuf(new Float32Array(16)));
      ui = (ui + 1) % 16;
      const a = new Float32Array(16);
      a.set(P);
      d.queue.writeBuffer(b, 0, a);
      return b;
    };
    const step = (k, dst, res, P = [], load = false) => {
      const two = k === 'check',
        r = [ub(P)];
      if (two) for (let i = 0; i < 4; i++) r.push(res[i] || blankV);
      else r.push(res[0] || blankV, res[1] || blankV, res[2] || blankV, lin, res[3] || blankZ);
      const g = grp(two ? LB2 : LB, r);
      submit((e) => {
        const p = e.beginRenderPass({
          colorAttachments: [
            { view: dst, loadOp: load ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] },
          ],
        });
        p.setPipeline(PP[k]);
        p.setBindGroup(0, g);
        p.draw(3);
        p.end();
      });
    };
    const target = (w, h) => {
      const col = T(tmp, w, h, HDR),
        dep = T(tmp, w, h, 'depth32float');
      const cv = col.createView(),
        dv = dep.createView();
      const RT = host.RT,
        rt = {
          ...RT,
          col: cv,
          dep: dv,
          w,
          h,
          tex: { ...RT.tex, col, dep },
          _of: new Map([
            [cv, col],
            [dv, dep],
          ]),
        };
      return { w, h, col, dep, cv, dv, rt };
    };
    const look = set.look,
      saved = { ...look };
    const restore = () => {
      for (const k in look) if (!(k in saved)) delete look[k];
      Object.assign(look, saved);
    };
    let aimed = null;
    const aim = (tg) => {
      if (aimed !== tg) {
        rs0.call(rec.q, tg.w, tg.h, tg.rt, host);
        aimed = tg;
      }
    };
    const frameFor = (tg, t, c, i = 0, n = 1) => {
      const asp = tg.w / tg.h,
        B = basis(c),
        vp = viewProj(c, asp);
      return Object.create(
        F0,
        Object.getOwnPropertyDescriptors({
          t,
          cam: c,
          w: tg.w,
          h: tg.h,
          vp,
          eye: c.position,
          f: B.f,
          r: B.r,
          u: B.u,
          tanHalf: Math.tan(c.fovY / 2),
          aspect: asp,
          shift: c.shift || [0, 0],
          color: tg.cv,
          depth: tg.dv,
          RT: tg.rt,
          colorTex: tg.col,
          depthTex: tg.dep,
          sample: i,
          samples: n,
          stage: 'opaque',
          solo: false,
          studio: false,
        }),
      );
    };
    let shiftT = null;
    const draw = (tg, t, cam, i = 0, n = 1, jit = null) => {
      if (shiftT !== null) t = shiftT;
      aim(tg);
      let c = cam;
      if (jit)
        c = {
          ...cam,
          shift: [
            (cam.shift ? cam.shift[0] : 0) + (jit[0] * 2) / tg.w,
            (cam.shift ? cam.shift[1] : 0) + (jit[1] * 2) / tg.h,
          ],
        };
      const F = frameFor(tg, t, c, i, n);
      if (GF) GF.draw(t, holdK);
      try {
        submit((e) => live.call(rec.q, e, t, c, F));
      } finally {
        if (GF) GF.draw(null);
      }
    };
    let holdK = -1;
    const still = () => {
      if (typeof look.sway === 'number') look.sway = 0;
    };
    const J = (i, n) => (n > 1 ? [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5] : null);
    let bytes = 0,
      refs0 = null,
      sig0 = '',
      holds = null;
    try {
      let tm = t0;
      const T_ = (info.phases = {}),
        mark = (k) => {
          const n = performance.now();
          T_[k] = (T_[k] || 0) + Math.round(n - tm);
          tm = n;
        };
      const c0 = cams[0].cam(0);
      if (!warmed) {
        warmed = true;
        for (let i = 0; i < 3; i++) R.api.draw(0, c0);
      }
      place(0, c0);
      mark('warm');
      for (const k in saved) delete saved[k];
      Object.assign(saved, look);
      refs0 = refs();
      sig0 = sig();
      let fire = null;
      try {
        fire = C.fire === 0 ? null : fireDriver(S, set);
      } catch (e) {
        fire = null;
      }
      let peak = 0,
        tp = span * 0.5,
        Ip = [0, 0, 0];
      const curve = [];
      if (fire && GF) {
        const w0 = fire.with;
        fire.with = (k, t, fn) => {
          holdK = k;
          try {
            return w0(k, t, fn);
          } finally {
            holdK = -1;
          }
        };
      }
      if (fire) {
        const N = Math.round(span * 60);
        for (let i = 0; i <= N; i++) {
          const t = (i / N) * span,
            I = fire.at(t),
            l = flum(I);
          curve.push(l);
          if (l > peak) {
            peak = l;
            tp = t;
            Ip = I;
          }
        }
        if (!(peak > 1e-4)) fire = null;
        else fire.hold(tp, span);
      }
      const fx = (t) => {
        if (!fire) return { x: 0, tint: [1, 1, 1] };
        const I = fire.at(t),
          x = Math.max(0, flum(I) / peak);
        return {
          x,
          tint: [0, 1, 2].map((c) => (x > 1e-4 && Ip[c] > 1e-6 ? Math.min(3, Math.max(0, I[c] / Ip[c] / x)) : 1)),
        };
      };
      const dark = () => ({ x: 0, tint: [1, 1, 1] });
      let burn = null;
      const noFire = (t, fn) => {
        if (!fire) return fn();
        if (burn && t >= burn.t0 - 0.05 && t <= burn.t1 + 0.05) {
          shiftT = burn.tq;
          try {
            return fire.with(0, burn.tq, fn);
          } finally {
            shiftT = null;
          }
        }
        return fire.with(0, t, fn);
      };
      info.fire = fire ? { from: fire.kind, peak: +tp.toFixed(3) } : null;
      const tref = fire ? tp : span * 0.4;
      mark('fire');
      let generic = !fire;
      if (fire) {
        const a = target(160, 96),
          b = target(160, 96),
          ck = T(tmp, 32, 12, 'rgba8unorm');
        let moved = 0;
        for (const c of cams.slice(0, 3)) {
          const cam = c.cam(tp);
          place(tp, cam);
          fire.with(1, tp, () => draw(a, tp, cam));
          fire.with(0, tp, () => draw(b, tp, cam));
          step('check', ck.createView(), [a.cv, b.cv], [2, 1 / 16, 1 / 12]);
          restore();
          rs0.call(rec.q, host.w, host.h, host.RT, host);
          aimed = null;
          const q = await host.read(ck);
          placed = null;
          if (my !== gen || dead) throw new Error('interrupted');
          for (let y = 0; y < 12; y++)
            for (let x = 0; x < 64; x++) moved += Math.abs(q[y * 128 + x] - q[y * 128 + 64 + x]);
          if (moved > 20) break;
        }
        const W0 = C.leak !== 0 ? GUARD.burnWindow(curve, span, peak) : null;
        if (W0) {
          const gap = async (x, y) => {
            step('check', ck.createView(), [x.cv, y.cv], [2, 1 / 16, 1 / 12]);
            restore();
            rs0.call(rec.q, host.w, host.h, host.RT, host);
            aimed = null;
            const q = await host.read(ck);
            if (my !== gen || dead) throw new Error('interrupted');
            let g = 0;
            for (let i = 0; i < 12; i++)
              for (let j = 0; j < 64; j++) if ((j & 3) < 3) g += q[i * 128 + j] - q[i * 128 + 64 + j];
            return g / (16 * 12 * 3);
          };
          let leak = 0,
            all = 0;
          for (const c of cams.slice(0, 2)) {
            const cam = c.cam(tp);
            place(tp, cam);
            draw(a, tp, cam);
            fire.with(0, W0.tq, () => draw(b, W0.tq, cam));
            all += await gap(a, b);
            place(tp, cam);
            fire.with(0, tp, () => draw(a, tp, cam));
            leak += await gap(a, b);
          }
          if (C.debug) info.fire.gap = [+leak.toFixed(2), +all.toFixed(2)];
          if (all > 2 && leak > 1.5 && leak > (C.leakMax ?? 0.25) * all) {
            burn = W0;
            moved = 1e9;
            info.fire.leak = +(leak / all).toFixed(2);
          }
        }
        if (moved <= 20) {
          fire = null;
          generic = true;
          info.fire = { from: 'none', why: 'holding the fire changed nothing' };
        }
      }
      mark('fireTest');
      const NK = Math.max(0, Math.min(48, (generic && C.keys ? Math.max(C.keys, 30) : C.keys) | 0));
      const KT = NK > 1 ? Array.from({ length: NK }, (_, i) => (i / (NK - 1)) * span) : [];
      const fireTimes = (want) => {
        if (!fire) return [];
        const n = Math.max(1, Math.min(12, want | 0)),
          N = curve.length - 1,
          on_ = [];
        curve.forEach((l, i) => {
          if (l > peak * 0.25) on_.push((i / N) * span);
        });
        const L = [tp];
        while (L.length < n && on_.length > 1) {
          let bt = -1,
            bd = 0.04;
          for (const t of on_) {
            let m = 1e9;
            for (const q of L) m = Math.min(m, Math.abs(q - t));
            const sc = m * (0.6 + (0.4 * curve[Math.round((t / span) * N)]) / peak);
            if (sc > bd) {
              bd = sc;
              bt = t;
            }
          }
          if (bt < 0) break;
          L.push(bt);
        }
        return L.sort((a, b) => a - b);
      };
      const FT = fireTimes(C.fireKeys);
      if (fire) info.fire.keys = FT.map((t) => +t.toFixed(2));
      if (fire && GF) {
        GF.keys(fireTimes(C.driftFireKeys));
      }
      const better = {};
      if (C.full && set.R && set.R.LIVE && set.R.LOOK)
        for (const k in set.R.LIVE) {
          if (set.user && k in set.user) continue;
          if (look[k] !== set.R.LIVE[k]) continue;
          const v = set.scene && set.scene.look && k in set.scene.look ? set.scene.look[k] : set.R.LOOK[k];
          better[k] = v;
        }
      const quality = (hi) => {
        restore();
        if (hi)
          for (const k in better) {
            if (better[k] === undefined) delete look[k];
            else look[k] = better[k];
          }
        if ('reflEvery' in saved || (set.R && set.R.LIVE && 'reflEvery' in set.R.LIVE)) look.reflEvery = 1;
        aimed = null;
      };
      const kits = new Map();
      const kit = (w, h, div = C.keyDiv, half = C.keyHalf ?? 1) => {
        const kd = Math.max(2, div | 0),
          key = w + 'x' + h + '/' + kd;
        let k = kits.get(key);
        if (k) return k;
        const kw = Math.max(8, Math.ceil(w / kd)),
          kh = Math.max(8, Math.ceil(h / kd)),
          hs = half;
        const own_ = (f) => {
          const n0 = tmp.length,
            r = f();
          for (let i = n0; i < tmp.length; i++) tmp[i].__k = 1;
          return r;
        };
        const lazy = {
          acc: () => T(tmp, w, h, ACC).createView(),
          s: () => [0, 1, 2, 3].map(() => T(tmp, w, h, HDR).createView()),
          half: () => target(Math.max(16, w >> hs), Math.max(16, h >> hs)),
          lo: () => [0, 1].map(() => T(tmp, kw, kh, HDR).createView()),
        };
        k = { w, h, kw, kh, main: own_(() => target(w, h)) };
        for (const n in lazy) {
          let v;
          Object.defineProperty(k, n, { get: () => v || (v = own_(lazy[n])) });
        }
        kits.set(key, k);
        return k;
      };
      const dropKits = () => {
        for (let i = tmp.length - 1; i >= 0; i--)
          if (tmp[i].__k) {
            tmp[i].destroy();
            tmp.splice(i, 1);
          }
        kits.clear();
        aimed = null;
      };
      const chk = target(W, H);
      const CW = 64,
        CH = Math.max(8, Math.round((64 * H) / W)),
        ckT = T(tmp, CW * 2, CH, 'rgba8unorm'),
        ckV = ckT.createView();
      const boxP = (tg, k) => {
        const fx_ = tg.w / k.kw,
          fy = tg.h / k.kh;
        return [fx_, fy, Math.max(1, Math.min(8, Math.ceil(Math.max(fx_, fy) / 2))), 60];
      };
      const expo = (() => {
        try {
          return host.exposure(1) || 1;
        } catch (e) {
          return 1;
        }
      })();
      const gather = (k, dst, pipe, n, one) => {
        for (let i = 0; i < n; i++) {
          one(i, n, J(i, n));
          step('add', k.acc, [k.main.cv], [1 / n, 0], i > 0);
        }
        step(pipe, dst, [k.acc]);
      };
      const away = async (pr) => {
        const keep = { ...look };
        restore();
        if (host.RT) rs0.call(rec.q, host.w, host.h, host.RT, host);
        aimed = null;
        placed = null;
        const r = await pr;
        placed = null;
        if (my !== gen || dead || host.w !== W || host.h !== H) throw new Error('interrupted');
        for (const k in look) if (!(k in keep)) delete look[k];
        Object.assign(look, keep);
        return r;
      };
      const breathe = () => away(d.queue.onSubmittedWorkDone()),
        readOut = (t) => away(host.read(t));
      const plate = async (k, cam, o) => {
        const { main } = k,
          { nS, nF } = o;
        place(tref, cam);
        let zOnly = false;
        if (C.leanDepth !== 0 && o.lean && GUARD.watching() && nS > 1 && (o.fk !== k || !fire || !o.fire)) {
          aim(main);
          noFire(tref, () =>
            submit((e) => {
              zOnly = depthOnly(e, tref, cam, frameFor(main, tref, cam), 1);
            }),
          );
        }
        if (!zOnly) noFire(tref, () => draw(main, tref, cam));
        step(o.zPipe || 'depth', o.z, [null, null, null, main.dv], [o.zs || 1]);
        gather(k, o.base, 'meanB', nS, (i, n, j) => {
          if (n > 1) noFire(tref, () => draw(main, tref, cam, i, n, j));
        });
        if (fire && o.fire) {
          const fk = o.fk || k,
            [sA, sB, sC, sF] = fk.s,
            m = fk.main,
            mid_ = burn && burn.tm !== null,
            sl = mid_ ? burn.xm : 0.3;
          gather(fk, sA, 'mean', nF, (i, n, j) => {
            if (fk !== k || nF > 1 || nS > 1) noFire(tref, () => draw(m, tref, cam, i, n, j));
          });
          gather(fk, sB, 'mean', nF, (i, n, j) => fire.with(1, tref, () => draw(m, tref, cam, i, n, j)));
          if (!GF)
            gather(fk, sC, 'mean', nF, (i, n, j) =>
              mid_ ? draw(m, burn.tm, cam, i, n, j) : fire.with(sl, tref, () => draw(m, tref, cam, i, n, j)),
            );
          step('fire', sF, [sA, sB, sC], [sl]);
          step('bend', o.bend, [sF]);
          const ip = o.FT.indexOf(tref);
          if (ip >= 0) step('basis', o.fire[ip], [sA, sB, sF], [1, 1, 1, 0, 1, 1, 1, 0]);
          for (let i = 0; i < o.FT.length; i++) {
            const t = o.FT[i],
              dst = o.fire[i];
            if (t === tref) continue;
            const f = fx(t);
            place(t, cam);
            gather(fk, sB, 'mean', nF, (i2, n, j) => draw(m, t, cam, i2, n, j));
            const own_ = C.ownDark || (burn && !(t >= burn.t0 - 0.05 && t <= burn.t1 + 0.05));
            if (own_) gather(fk, sC, 'mean', nF, (i2, n, j) => noFire(t, () => draw(m, t, cam, i2, n, j)));
            step('basis', dst, [own_ ? sC : sA, sB, sF], [f.x, 1, 2 / expo, 0, ...f.tint, 0]);
          }
        }
        if (C.breathe) await breathe();
        await keysOf(k, cam, o);
      };
      const keysOf = async (k, cam, o) => {
        if (o.keys && o.KT.length) {
          const sway0 = look.sway;
          if (typeof sway0 === 'number') look.sway = 0;
          try {
            place(tref, cam);
            noFire(tref, () => draw(k.half, tref, cam));
            step('box', k.lo[1], [k.half.cv], boxP(k.half, k));
            for (let i = 0; i < o.KT.length; i++) {
              const t = o.KT[i];
              place(t, cam);
              noFire(t, () => draw(k.half, t, cam));
              step('box', k.lo[0], [k.half.cv], boxP(k.half, k));
              step('key', o.keys[i], [k.lo[0], k.lo[1]], [0.02 / expo]);
            }
          } finally {
            if (sway0 !== undefined) look.sway = sway0;
          }
        }
      };
      const layer = (t, i) => t.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 });
      const layers = (t, a, n) => Array.from({ length: n }, (_, i) => layer(t, a + i));
      const arr = (t) => t.createView({ dimension: '2d-array' });
      const order = [];
      const asp = W / H,
        fit = (f) =>
          asp < 0.999
            ? (t) => {
                const c = f(t);
                return c && { ...c, fovY: Math.min(2.6, 2 * Math.atan(Math.tan(c.fovY / 2) / asp)), squareFov: c.fovY };
              }
            : f;
      const end = C.hold ? Math.min(span + 10, Math.max(span, +(C.until || 8))) : span;
      for (const c1 of cams) {
        const c = { name: c1.name, cam: fit(c1.cam) };
        try {
          const path = [];
          for (let i = 0; i <= 60; i++) {
            const q = c.cam((i / 60) * span);
            if (!okCam(q)) throw new Error('no camera');
            path.push(q);
          }
          let move = 0,
            turn = 0;
          const b0 = basis(path[0]);
          for (const q of path) {
            move = Math.max(move, dist(q.position, path[0].position));
            const b = basis(q);
            turn = Math.max(turn, dist(b.f, b0.f), dist(b.u, b0.u), Math.abs(q.fovY - path[0].fovY));
          }
          const locked = move < 1e-5 && turn < 1e-5;
          if (!locked && end > span) {
            const e0 = path[60],
              be = basis(e0),
              tail = [];
            try {
              for (let i = 1; i <= 40; i++) {
                const q = c.cam(span + (i <= 20 ? i * 0.05 : 1 + ((i - 20) / 20) * Math.max(0, end - span - 1)));
                if (
                  !okCam(q) ||
                  dist(q.position, e0.position) > (C.settleMove ?? 0.05) ||
                  dist(basis(q).f, be.f) > 0.02 ||
                  Math.abs(q.fovY - e0.fovY) > 1e-4
                )
                  break;
                if (
                  dist(q.position, (tail[tail.length - 1] || e0).position) +
                    dist(q.target, (tail[tail.length - 1] || e0).target) >
                  1e-4
                )
                  tail.push(q);
              }
            } catch (e) {}
            path.push(...tail);
          }
          const m = path[30],
            tall = 2 * Math.tan((m.squareFov || m.fovY) / 2) * dist(m.position, m.target);
          order.push({ ...c, path, move, turn, locked, tight: tall < C.tight });
        } catch (e) {
          info.shots[c.name] = { on: false, why: 'no camera' };
        }
      }
      order.sort((a, b) => a.locked - b.locked);
      const nS = Math.max(1, Math.min(32, C.samples | 0)),
        nF = Math.max(1, Math.min(16, C.fireSamples | 0));
      const cap = C.maxMB * 1e6,
        big = Math.min(1, Math.max(0, (W * H - 1.0e6) / 0.8e6));
      const fd = Math.max(1, C.driftFireDiv ?? 2),
        kd = Math.max(2, (C.driftKeyDiv ?? 8) | 0);
      const nk = Math.max(0, Math.min(32, (generic && C.driftKeys ? 16 : C.driftKeys) | 0)),
        KT2 = nk > 1 ? Array.from({ length: nk }, (_, i) => (i / (nk - 1)) * span) : [];
      const FTD = fireTimes(C.driftFireKeys),
        lkd = Math.max(2, C.keyDiv | 0);
      const costL = (n) =>
        W * H * (bpp(BASE) + 4 + (fire ? 2 + bpp(BASE) * n : 0)) +
        Math.max(8, Math.ceil(W / lkd)) * Math.max(8, Math.ceil(H / lkd)) * 4 * KT.length;
      const costD = (B) => {
        const p = B.plan,
          kn = (B.KT || KT2).length,
          kv = B.kd || kd;
        return (
          p.list.length *
          p.pw *
          p.ph *
          (bpp(BASE) + 2 + (fire ? (2 + bpp(BASE) * B.FT.length) / (B.fd * B.fd) : 0) + (4 * kn) / (kv * kv))
        );
      };
      const keyTimes = (n) => {
        n = Math.min(32, n | 0);
        return n > nk && nk > 1 ? Array.from({ length: n }, (_, i) => (i / (n - 1)) * span) : null;
      };
      const live_ = [];
      mark('paths');
      for (const c of order) {
        const I = (info.shots[c.name] = { on: false });
        c.I = I;
        try {
          if (c.locked) {
            if (C.locked === 0) {
              I.why = 'off';
              continue;
            }
            c.B = { FT };
            live_.push(c);
            continue;
          }
          if (!C.drift) {
            I.why = 'moving camera';
            continue;
          }
          if (c.move > (C.maxMove ?? 1.5)) {
            I.why = 'camera travels too far';
            continue;
          }
          if (
            globalThis.__lodstall &&
            globalThis.__lodstall.on &&
            globalThis.__lodstall.bake &&
            c.move > (globalThis.__lodstall.opts.maxMove ?? 0.6)
          ) {
            I.why = 'camera travels through levels';
            continue;
          }
          if (c.path.some((q) => q.shift)) {
            I.why = 'shifted camera';
            continue;
          }
          const probe = kit(W, H),
            mid = c.path[30];
          quality(false);
          still();
          place(tref, mid);
          aim(probe.main);
          let zok = false;
          submit((e) => {
            zok = depthOnly(e, tref, mid, frameFor(probe.main, tref, mid));
          });
          if (!zok) {
            I.why = 'no depth pass';
            continue;
          }
          const wantLate = C.lateDepth !== 0 && GUARD.watching();
          let zfP = null;
          const zzP = host.read(probe.main.dep);
          if (wantLate)
            try {
              draw(probe.main, tref, mid);
              zfP = host.read(probe.main.dep);
              zfP.catch(() => {});
            } catch (e) {
              zfP = null;
            }
          let zz = await away(zzP),
            late = 0;
          if (zfP)
            try {
              const zf = await away(zfP),
                miss = GUARD.missing(zz, zf);
              if (miss > (C.lateMin ?? 0.002)) {
                place(tref, mid);
                aim(probe.main);
                const n = await away(stand.survey(submit, tref, mid, frameFor(probe.main, tref, mid)));
                if (n && !(stand.heavy && miss > (C.lateHeavy ?? 0.01))) {
                  place(tref, mid);
                  aim(probe.main);
                  submit((e) => depthOnly(e, tref, mid, frameFor(probe.main, tref, mid), 1));
                  const z2 = await readOut(probe.main.dep);
                  if (GUARD.missing(z2, zf) < miss * 0.5) {
                    late = 1;
                    zz = z2;
                    I.late = +(miss * 100).toFixed(1);
                  }
                }
                if (!late && miss > (C.lateMax ?? 0.03)) {
                  I.why = 'depth after the prepass';
                  continue;
                }
              }
            } catch (e) {
              if (my !== gen || dead) throw e;
              late = 0;
            }
          const zl = [];
          for (let i = 0; i < zz.length; i += 37) if (zz[i] > 0) zl.push(0.05 / zz[i]);
          if (zl.length < 50) {
            I.why = 'empty view';
            continue;
          }
          zl.sort((a, b) => a - b);
          const zq = (q) => zl[Math.min(zl.length - 1, Math.floor(q * zl.length))],
            Z = [zq(0.03), zq(0.5), zq(0.98)];
          const d0 = C.density != null ? +C.density || 1 : c.tight ? 1 + (C.tightDensity - 1) * big : 1;
          const PC = {
            ...C,
            maxDim: Math.min(8192, d.limits.maxTextureDimension2D || 8192),
            plates: c.tight && given.plates === undefined ? C.tightPlates : C.plates,
          };
          const B = {
            tight: c.tight,
            d0,
            q: d0,
            low: Math.min(d0, c.tight ? Math.min(C.minDensity, 0.4) : C.minDensity),
            FT: FTD,
            fd,
            n: PC.plates,
            at: (q, n) => planPlates(c.path, W, H, Z[0], Z[1], Z[2], { ...PC, density: q, plates: n }),
          };
          B.fd = Math.max(1, fd * Math.min(1, d0));
          B.plan = B.at(d0, B.n);
          if (C.pan && c.move < 1e-4 && given.plates === undefined) {
            const one = (q) => planPlates(c.path, W, H, Z[0], Z[1], Z[2], { ...PC, density: q, single: 1 }),
              p1 = one(d0);
            if (p1) {
              const saved = !B.plan || B.plan.list.length > 1;
              B.plan = p1;
              B.at = one;
              B.n = 1;
              B.KT = saved ? keyTimes(C.panKeys) : null;
              if (B.KT && given.driftKeyDiv === undefined) B.kd = Math.max(2, Math.min(kd, C.panKeyDiv | 0));
            }
          }
          if (!B.plan) {
            I.why = 'view too wide';
            continue;
          }
          B.late = late;
          c.B = B;
          live_.push(c);
        } catch (e) {
          I.why = String((e && e.message) || e);
          if (C.debug) console.warn('plates: ' + c.name, e);
        } finally {
          restore();
        }
      }
      mark('probe');
      const costOf = (c) => (c.locked ? costL(c.B.FT.length) : costD(c.B));
      const replan = (c, q, n = c.B.n) => {
        const p = c.B.at(q, n);
        if (p) {
          c.B.plan = p;
          c.B.q = q;
          c.B.n = n;
          c.B.fd = Math.max(1, fd * Math.min(1, q));
        }
      };
      const share = (live_, cap, keep) => {
        const total = () => live_.reduce((s, c) => s + costOf(c), 0);
        const D = live_.filter((c) => !c.locked),
          Lk = live_.filter((c) => c.locked);
        for (let n = Math.max(FT.length, FTD.length) - 1; n >= 2 && total() > cap; n--)
          for (const c of live_) if (c.B.FT.length > n) c.B.FT = fireTimes(n);
        for (const c of D) if (total() > cap && c.B.plan.list.length > 3) replan(c, c.B.q, 3);
        const thin = (floor) => {
          for (let it = 0; it < 4 && total() > cap; it++) {
            const G = D.filter((c) => floor(c.B) < c.B.q - 1e-3);
            if (!G.length) break;
            const mov = G.reduce((s, c) => s + costOf(c), 0),
              k = Math.sqrt(Math.max(0.05, (cap - (total() - mov)) / Math.max(1, mov))) * 0.995;
            for (const c of G) replan(c, Math.max(floor(c.B), c.B.q * k));
          }
        };
        thin((B) => Math.max(B.low, B.d0 * 0.85));
        thin((B) => (B.tight ? B.low : B.q));
        for (const c of [...D].reverse()) if (total() > cap && c.tight && c.B.plan.list.length > 2) replan(c, c.B.q, 2);
        thin((B) => Math.max(B.low, B.d0 * 0.7));
        for (const c of [...D].reverse()) if (total() > cap && c.B.plan.list.length > 2) replan(c, c.B.q, 2);
        thin((B) => B.low);
        for (const c of live_) if (total() > cap && c.B.FT.length > 1) c.B.FT = fireTimes(1);
        for (const c of [...D].reverse()) if (total() > cap && c.B.plan.list.length > 1 && c.tight) replan(c, c.B.q, 1);
        while (!keep && total() > cap && live_.length) {
          const c = live_.pop();
          c.I.why = 'memory';
          c.B = null;
          const j = D.indexOf(c);
          if (j >= 0) D.splice(j, 1);
          const l = Lk.indexOf(c);
          if (l >= 0) Lk.splice(l, 1);
        }
        return total();
      };
      const first = live_.filter((c) => !extra.has(c.name)),
        more = live_.filter((c) => extra.has(c.name));
      let spare = Math.max(0, cap - share(first, cap, false));
      for (const c of more) {
        const own = Math.max(0, +C.moreMB || 0) * 1e6,
          used = share([c], own + spare, own > 0);
        spare = Math.max(0, spare - Math.max(0, used - own));
      }
      if (more.length) {
        const kept = new Set([...first, ...more]),
          L = live_.filter((c) => kept.has(c));
        live_.length = 0;
        live_.push(...L);
      }
      if (C.hold) {
        let lvl = (t) => fx(t).x;
        if (!fire) {
          const kf = S.kitchen && S.kitchen.fire,
            g = kf && (kf.level || kf.power);
          lvl = typeof g === 'function' ? (t) => +g.call(kf, t) || 0 : () => 0;
        }
        let lo = 0,
          hi = 0;
        try {
          lo = hi = lvl(span);
          for (let i = 1; i <= 12; i++) {
            const v = lvl(span - i * 0.025);
            lo = Math.min(lo, v);
            hi = Math.max(hi, v);
          }
        } catch (e) {
          lvl = () => 0;
          lo = hi = 0;
        }
        const near = Math.max(C.holdFire ?? 0.03, 0.25 * hi);
        holds = (t) => {
          try {
            const v = lvl(t);
            return v >= lo - near && v <= hi + near;
          } catch (e) {
            return false;
          }
        };
      }
      mark('plan');
      for (const { name: vn, cam: camAt, path, locked, B, I } of live_) {
        if (globalThis.__lodstall && globalThis.__lodstall.on && globalThis.__lodstall.bake)
          globalThis.__lodstall.bake(vn, path, W, H);
        if (my !== gen || dead) break;
        const own = [];
        try {
          const ts = performance.now();
          let shot,
            need,
            rekey = null;
          if (locked) {
            const k = kit(W, H),
              FTl = B.FT;
            need = costL(FTl.length);
            const cam = { ...path[0], position: [...path[0].position], target: [...path[0].target] };
            const base = T(own, W, H, BASE).createView(),
              z = T(own, W, H, 'r32float').createView();
            const o = { base, z, nS, nF, FT: FTl, KT };
            let fv = blankA,
              cv = blankV,
              kv = blankA;
            if (fire) {
              const ft = T(own, W, H, BASE, FTl.length);
              fv = arr(ft);
              o.fire = layers(ft, 0, FTl.length);
              o.bend = cv = T(own, W, H, 'r16float').createView();
            }
            if (KT.length) {
              const kt = T(own, k.kw, k.kh, 'rgba8unorm', KT.length);
              kv = arr(kt);
              o.keys = layers(kt, 0, KT.length);
            }
            quality(true);
            await plate(k, cam, o);
            shot = {
              name: vn,
              cam,
              camAt,
              own,
              KT,
              FT: FTl,
              fx,
              keys: KT.length > 0,
              g: grp(LM, [mB_, base, fv, cv, z, kv, lin]),
            };
            I.kind = 'locked';
          } else {
            const { plan, FT: FT2, fd } = B;
            need = costD(B);
            if (plan.density < 0.995) I.density = +plan.density.toFixed(2);
            const { pw, ph, list } = plan,
              N = list.length,
              KT3 = B.KT || KT2;
            const fw = Math.max(16, Math.round(pw / fd)),
              fh = Math.max(16, Math.round(ph / fd));
            const k = kit(pw, ph, B.kd || kd, C.keyHalf ?? C.driftKeyHalf),
              fk = fd === 1 ? k : kit(fw, fh);
            const bt = T(own, pw, ph, BASE, N),
              zt = T(own, pw, ph, 'r16float', N);
            const ft = fire ? T(own, fw, fh, BASE, N * FT2.length) : null,
              ct = fire ? T(own, fw, fh, 'r16float', N) : null;
            const kt = KT3.length ? T(own, k.kw, k.kh, 'rgba8unorm', N * KT3.length) : null;
            const zsc = 16;
            quality(true);
            still();
            for (let i = 0; i < N; i++) {
              await plate(k, list[i].cam, {
                lean: 1,
                base: layer(bt, i),
                z: layer(zt, i),
                zPipe: 'depth16',
                zs: zsc,
                nS: Math.max(1, Math.min(16, C.driftSamples | 0)),
                nF: 1,
                fk,
                FT: FT2,
                KT: KT3,
                fire: ft && layers(ft, i * FT2.length, FT2.length),
                bend: ct && layer(ct, i),
                keys: kt && layers(kt, i * KT3.length, KT3.length),
              });
            }
            const res = [
              pB_,
              arr(bt),
              ft ? arr(ft) : blankA,
              ct ? arr(ct) : blankA,
              arr(zt),
              kt ? arr(kt) : blankA,
              lin,
            ];
            shot = {
              name: vn,
              camAt,
              own,
              KT: KT3,
              FT: FT2,
              fx,
              keys: KT3.length > 0,
              drift: true,
              late: B.late,
              list,
              sigma: plan.sigma,
              zm: plan.zm,
              zsc,
              res,
              lo: plan.lo,
              hi: plan.hi,
              g: grp(LP, [...res, host.RT.dep]),
              gc: grp(LP, [...res, chk.dv]),
            };
            I.kind = 'moving';
            I.plates = N;
            I.plate = [pw, ph];
            const KT4 = C.again ? keyTimes(C.again) : null;
            if (kt && KT4 && KT4.length > KT3.length)
              rekey = async () => {
                const t3 = T(own, k.kw, k.kh, 'rgba8unorm', N * KT4.length);
                quality(true);
                still();
                for (let i = 0; i < N; i++)
                  await keysOf(k, list[i].cam, { KT: KT4, keys: layers(t3, i * KT4.length, KT4.length) });
                quality(false);
                const r3 = res.slice();
                r3[5] = arr(t3);
                const was = { KT: shot.KT, res: shot.res, g: shot.g, gc: shot.gc, need };
                Object.assign(shot, {
                  KT: KT4,
                  res: r3,
                  g: grp(LP, [...r3, host.RT.dep]),
                  gc: grp(LP, [...r3, chk.dv]),
                });
                need = costD({ ...B, KT: KT4 });
                const drop = (t) => {
                  t.destroy();
                  own.splice(own.indexOf(t), 1);
                };
                return {
                  n: KT4.length,
                  keep: () => drop(kt),
                  undo: () => {
                    const { need: n0, ...o0 } = was;
                    Object.assign(shot, o0);
                    need = n0;
                    drop(t3);
                  },
                };
              };
          }
          quality(false);
          const main = kit(W, H).main;
          const checks = [fire ? pickCheck(curve, span, tp) : span * 0.63, span * 0.27];
          const compose = (t, cam) => {
            if (locked) submit((e) => mix(e, shot, t, chk.cv, chk.dv));
            else {
              aim(chk);
              submit((e) => {
                const F = frameFor(chk, t, cam);
                if (!depthOnly(e, t, cam, F, shot.late)) throw new Error('no depth pass');
                proj(e, shot, t, cam, chk.cv, shot.gc);
              });
            }
            step('check', ckV, [main.cv, chk.cv], [expo, 1 / CW, 1 / CH]);
          };
          const blocks = (px8) => {
            const bl = new Float32Array(CW * CH);
            for (let y = 0; y < CH; y++)
              for (let x = 0; x < CW; x++) {
                const a = (y * CW * 2 + x) * 4,
                  b = a + CW * 4;
                bl[y * CW + x] =
                  (Math.abs(px8[a] - px8[b]) + Math.abs(px8[a + 1] - px8[b + 1]) + Math.abs(px8[a + 2] - px8[b + 2])) /
                  3;
              }
            return bl;
          };
          const assay = async () => {
            let worst = 0,
              worstB = 0,
              kept = 1;
            const reads = [];
            for (let ci = 0; ci < checks.length; ci++) {
              const t = checks[ci],
                cam = locked ? shot.cam : camAt(t);
              place(t, cam);
              if (GF) holdK = 2;
              try {
                draw(main, t, cam);
              } finally {
                holdK = -1;
              }
              compose(t, cam);
              reads.push(host.read(ckT));
              if (ci === 0 && fire) {
                shot.fx = dark;
                if (GF) GF.dark = true;
                try {
                  compose(t, cam);
                } finally {
                  shot.fx = fx;
                  if (GF) GF.dark = false;
                }
                reads.push(host.read(ckT));
              }
            }
            const got = await away(Promise.all(reads));
            for (let ci = 0; ci < checks.length; ci++) {
              const r1 = got.shift(),
                bl = blocks(r1);
              if (ci === 0 && fire) {
                const r0 = got.shift(),
                  b0 = blocks(r0);
                let e1 = 0,
                  e0 = 0,
                  q = 0,
                  nq = 0,
                  nf = 0;
                for (let i = 0; i < bl.length; i++)
                  if (b0[i] > 6) {
                    e1 += bl[i];
                    e0 += b0[i];
                    nf++;
                  } else {
                    q += bl[i];
                    nq++;
                  }
                const base = nq > 50 ? (q / nq) * nf : 0;
                if (e0 > 60 && e0 > base * 1.5) kept = Math.min(1, 1 - Math.max(0, e1 - base) / (e0 - base));
                if (!locked || (C.fireBroad !== 0 && !(kept >= (C.fireKept ?? 0.5)))) {
                  const G = 8,
                    A = new Float32Array(G * G),
                    Bq = new Float32Array(G * G);
                  for (let y = 0; y < CH; y++)
                    for (let x = 0; x < CW; x++) {
                      const a = (y * CW * 2 + x) * 4,
                        b = a + CW * 4,
                        g = Math.floor((y * G) / CH) * G + Math.floor((x * G) / CW);
                      const z = r0[b] + r0[b + 1] + r0[b + 2];
                      A[g] += (r1[a] + r1[a + 1] + r1[a + 2] - z) / 3;
                      Bq[g] += (r1[b] + r1[b + 1] + r1[b + 2] - z) / 3;
                    }
                  let sa = 0,
                    se = 0;
                  for (let g = 0; g < A.length; g++) {
                    sa += Math.max(0, A[g]);
                    se += Math.abs(Math.max(0, A[g]) - Math.max(0, Bq[g]));
                  }
                  if (sa > CW * CH * 0.5) kept = Math.max(kept, Math.max(0, 1 - se / sa));
                  else kept = 1;
                }
              }
              let s = 0;
              for (const m of bl) s += m;
              bl.sort();
              worst = Math.max(worst, s / bl.length);
              worstB = Math.max(worstB, bl[bl.length - 1 - Math.floor(bl.length * 0.005)]);
            }
            return { worst, worstB, kept };
          };
          const tl = locked ? 1 : (C.driftTol ?? 1.5);
          const good = (r) => r.worst <= C.tol * tl && r.worstB <= C.tolMax * tl && r.kept >= (C.fireKept ?? 0.5);
          const strain = (r) => Math.max(r.worst / (C.tol * tl), r.worstB / (C.tolMax * tl));
          let seen = await assay();
          if (rekey && !(strain(seen) <= (C.againAt ?? 0.6))) {
            const again = await rekey(),
              r2 = await assay();
            if (good(r2) && (!good(seen) || strain(r2) < strain(seen) * 0.8)) {
              again.keep();
              seen = r2;
              I.keys = again.n;
            } else again.undo();
          }
          const { worst, worstB, kept } = seen;
          I.err = +worst.toFixed(2);
          I.errMax = +worstB.toFixed(1);
          I.ms = Math.round(performance.now() - ts);
          if (fire) I.fireKept = +kept.toFixed(2);
          if (!good(seen)) {
            I.why = 'check failed';
            own.forEach((t) => t.destroy());
            continue;
          }
          bytes += need;
          I.on = true;
          I.mb = +(need / 1e6).toFixed(1);
          shots.push(shot);
        } catch (e) {
          I.why = String((e && e.message) || e);
          own.forEach((t) => t.destroy());
          if (C.debug) console.warn('plates: ' + vn, e);
        } finally {
          restore();
          if (!locked) dropKits();
        }
      }
      mark('shots');
      if (globalThis.__lodstall && globalThis.__lodstall.on && globalThis.__lodstall.bake)
        globalThis.__lodstall.bake(null);
    } finally {
      restore();
      try {
        if (host.RT) rs0.call(rec.q, host.w, host.h, host.RT, host);
      } catch (e) {
        dead = true;
      }
      for (const t of tmp) t.destroy();
      for (const b of ubs) b.destroy();
    }
    if (my !== gen || dead) {
      free();
      return;
    }
    if (host.w !== W || host.h !== H) {
      free();
      info.state = 'idle';
      return;
    }
    built = { W, H, sig: sig0, refs: refs0, holds };
    info.mb = +(bytes / 1e6).toFixed(1);
    info.ms = Math.round(performance.now() - t0);
    info.state = 'ready';
  }
  function pickCheck(curve, span, tp) {
    const pk = Math.max(...curve);
    let best = 1e9,
      at = span * 0.63;
    curve.forEach((l, i) => {
      const t = (i / (curve.length - 1)) * span;
      if (Math.abs(t - tp) < 0.12) return;
      const e = Math.abs(l / pk - 0.5);
      if (e < best) {
        best = e;
        at = t;
      }
    });
    return at;
  }
  const between = (K, t) => {
    if (K.length < 2) return [0, 0, 0];
    let i = 0;
    while (i < K.length - 2 && t > K[i + 1]) i++;
    return [i, i + 1, Math.min(1, Math.max(0, (t - K[i]) / Math.max(1e-6, K[i + 1] - K[i])))];
  };
  function setMix(s, t) {
    if (GF) GF.use(s, t, s.cam, !!busy, s.fx);
    const f = s.fx(t),
      [a, b, w] = between(s.KT, t);
    let [fa, fb, fw] = between(s.FT, t);
    if (fw > 0.998) {
      fa = fb;
      fw = 0;
    }
    mU.set([f.x > 1e-3 ? f.x : 0, a, b, w, f.tint[0], f.tint[1], f.tint[2], s.keys ? 1 : 0, 1, 1, 1, 0, fa, fb, fw, 0]);
    d.queue.writeBuffer(mB_, 0, mU);
  }
  function mix(e, s, t, cv, dv) {
    setMix(s, t);
    const p = e.beginRenderPass({
      colorAttachments: [{ view: cv, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      depthStencilAttachment: { view: dv, depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'store' },
    });
    p.setPipeline(PP.mix);
    p.setBindGroup(0, s.g);
    p.draw(3);
    p.end();
  }
  const stand = GUARD.makeStandIn({ live, q: rec.q, set, C });
  const depthOnly = (e, t, cam, F, m = 0) => stand.depth(e, t, cam, F, m);
  function proj(e, s, t, cam, cv, g) {
    if (GF) GF.use(s, t, cam, !!busy, s.fx);
    const f = s.fx(t),
      [a, b, w] = between(s.KT, t);
    let [fa, fb, fw] = between(s.FT, t);
    if (fw > 0.998) {
      fa = fb;
      fw = 0;
    }
    const B = basis(cam),
      th = Math.tan(cam.fovY / 2),
      asp = built ? built.W / built.H : host.w / host.h;
    pU.set([
      f.x > 1e-3 ? f.x : 0,
      a,
      b,
      w,
      f.tint[0],
      f.tint[1],
      f.tint[2],
      s.keys ? 1 : 0,
      fa,
      fb,
      fw,
      0,
      cam.position[0],
      cam.position[1],
      cam.position[2],
      0,
      B.r[0] * th * asp,
      B.r[1] * th * asp,
      B.r[2] * th * asp,
      0,
      B.u[0] * th,
      B.u[1] * th,
      B.u[2] * th,
      C.edgeW ?? 0.15,
      B.f[0],
      B.f[1],
      B.f[2],
      C.slope ?? 0.03,
      s.list.length,
      C.ztol ?? 0.01,
      1 / s.zsc,
      C.fill ?? 1,
    ]);
    const me = { position: cam.position, B },
      G = s.list.map((p) => poseGap(me, p, s.zm)),
      g0 = Math.min(...G);
    s.list.forEach((p, i) => {
      const o = 32 + i * 20,
        q = (G[i] - g0) / s.sigma;
      pU.set(p.vp, o);
      pU[o + 16] = Math.exp(-q * q) * 0.98 + 0.02;
      pU[o + 17] = i * s.FT.length;
      pU[o + 18] = i * s.KT.length;
      pU[o + 19] = i;
    });
    for (let i = s.list.length; i < 4; i++) pU[32 + i * 20 + 16] = 0;
    const ord = s.list.map((_, i) => i).sort((a, b) => pU[48 + b * 20] - pU[48 + a * 20] || a - b);
    for (let i = 0; i < 4; i++) pU[112 + i] = i < ord.length ? ord[i] : i;
    pU[15] = C.cull ? (C.cullAt ?? 0.04 / 0.96) : -1;
    pU[11] = C.cull ? (C.cullRest ?? 1) : 0;
    d.queue.writeBuffer(pB_, 0, pU);
    const p = e.beginRenderPass({
      colorAttachments: [{ view: cv, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
    });
    p.setPipeline(PP.proj);
    p.setBindGroup(0, g || s.g);
    p.draw(3);
    p.end();
  }
  const same = (a, b) =>
    Math.abs(a.fovY - b.fovY) < 1e-5 &&
    dist(a.position, b.position) < 2e-4 &&
    dist(a.target, b.target) < 2e-4 &&
    (a.roll || 0) === (b.roll || 0) &&
    !a.shift === !b.shift &&
    !a.up === !b.up;
  const fits = (s, cam, t) => {
    if (s.bad) return false;
    if (!s.drift) return same(cam, s.cam);
    const p = cam.position;
    if (p[0] < s.lo[0] || p[1] < s.lo[1] || p[2] < s.lo[2] || p[0] > s.hi[0] || p[1] > s.hi[1] || p[2] > s.hi[2])
      return false;
    return same(cam, s.camAt(t));
  };
  let last = null;
  const find = (cam, t) => {
    if (last && fits(last, cam, t)) return last;
    for (const s of shots) if (s !== last && fits(s, cam, t)) return (last = s);
    return null;
  };
  const start = (W, H) => {
    if (busy || dead) return busy;
    last = null;
    stale = false;
    busy = bake(W, H)
      .catch((e) => {
        info.state = 'failed';
        info.error = String((e && e.message) || e);
        free();
        if (C.debug || (st.cfg && st.cfg.debug)) console.warn('plates:', e);
      })
      .finally(() => {
        busy = null;
        if (!dead && host.w && (host.w !== W || host.h !== H)) later();
      });
    return busy;
  };
  let timer = null,
    rebuilds = 0;
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(
      () => {
        if (dead) return;
        if (busy) {
          later();
          return;
        }
        const W = host.w,
          H = host.h;
        if (W >= 64 && H >= 64 && (!built || built.W !== W || built.H !== H) && rebuilds++ < (C.rebuilds ?? 6))
          start(W, H);
      },
      built ? (C.settle ?? 500) : 0,
    );
  };
  let frame = 0,
    stale = false;
  const wrapped = function (e, t, cam, F) {
    if (globalThis.__lodstall && globalThis.__lodstall.on && globalThis.__lodstall.bake)
      globalThis.__lodstall.hold(null);
    if (on && !dead && st.on !== false && !busy && built && !F.solo && !(F.samples > 1) && !F.off) {
      try {
        if (F.w === built.W && F.h === built.H && t >= -1e-6 && (t <= span + 1e-3 || (built.holds && built.holds(t)))) {
          let s = find(cam, t);
          if (s && !stale && (frame++ & 15) === 0 && changed()) {
            stale = true;
            info.state = 'stale';
            clearTimeout(timer);
            timer = setTimeout(() => {
              if (!dead && !busy && rebuilds++ < (C.rebuilds ?? 6)) start(host.w, host.h);
            }, C.settle ?? 500);
          }
          if (stale) s = null;
          if (s && !s.drift) {
            if (globalThis.__lodstall && globalThis.__lodstall.on && globalThis.__lodstall.bake) {
              globalThis.__lodstall.idle = true;
              globalThis.__lodstall.hold(s.name);
              try {
                stand.idle(t, cam, F);
              } finally {
                globalThis.__lodstall.idle = false;
                globalThis.__lodstall.hold(null);
              }
              mix(e, s, t, F.color || F.RT.col, F.depth || F.RT.dep);
              info.used++;
              return;
            }
            stand.idle(t, cam, F);
            mix(e, s, t, F.color || F.RT.col, F.depth || F.RT.dep);
            info.used++;
            return;
          }
          if (s && globalThis.__lodstall && globalThis.__lodstall.on && globalThis.__lodstall.bake)
            globalThis.__lodstall.hold(s.name);
          if (s) {
            if (depthOnly(e, t, cam, F, s.late)) {
              proj(e, s, t, cam, F.color || F.RT.col);
              info.used++;
              return;
            }
            s.bad = true;
            last = null;
            if (info.shots[s.name]) {
              info.shots[s.name].on = false;
              info.shots[s.name].why = 'depth pass failed';
            }
          }
        }
      } catch (err) {
        dead = true;
        info.state = 'failed';
        info.error = String((err && err.message) || err);
      }
      info.missed++;
    }
    if (globalThis.__lodstall && globalThis.__lodstall.on && globalThis.__lodstall.bake)
      globalThis.__lodstall.hold(null);
    return live.call(this, e, t, cam, F);
  };
  rec.st.opaque = wrapped;
  const rs0 = rec.q.resize;
  rec.q.resize = function (w, h, rt, ...rest) {
    const r = rs0.call(this, w, h, rt, ...rest);
    if (rt === host.RT) {
      if (built && built.W === w && built.H === h) {
        for (const s of shots) if (s.drift) s.g = grp(LP, [...s.res, rt.dep]);
      } else later();
    }
    return r;
  };
  const dis0 = rec.q.dispose;
  rec.q.dispose = function (...a) {
    dead = true;
    gen++;
    clearTimeout(timer);
    free();
    if (dis0) return dis0.apply(this, a);
  };
  const sync0 = R.sync;
  const sync1 = function (...a) {
    if (!built && !dead && host.w >= 64 && host.h >= 64 && (busy || timer) && info.state !== 'failed') {
      clearTimeout(timer);
      timer = null;
      return Promise.resolve(busy || start(host.w, host.h)).then(() => {
        if (R.sync === sync1) R.sync = sync0;
        return sync0.apply(this, a);
      });
    }
    if (built && R.sync === sync1) R.sync = sync0;
    return sync0.apply(this, a);
  };
  try {
    const K = S.kitchen || {};
    const waits = [K.fire, K.fgpu]
      .filter((f) => f && f.ready && f.ready.then)
      .map((f) => Promise.resolve(f.ready).catch(() => 0));
    if (waits.length) {
      let id;
      await Promise.race([
        Promise.all(waits),
        new Promise((r) => {
          id = setTimeout(r, C.wait ?? 1500);
        }),
      ]);
      clearTimeout(id);
    }
    let W = host.w,
      H = host.h;
    if (!W && o.width > 0 && o.height > 0 && C.early) {
      R.resize(Math.round(o.width), Math.round(o.height));
      W = host.w;
      H = host.h;
    }
    clearTimeout(timer);
    timer = null;
    if (W >= 64 && H >= 64) await start(W, H);
    else if (typeof sync0 === 'function') R.sync = sync1;
  } catch (e) {
    info.error = String((e && e.message) || e);
  }
  return {
    info,
    cfg: C,
    toggle(v) {
      on = !!v;
    },
    shots: () => shots,
    rebuild: () => start(host.w, host.h),
    detach() {
      if (R.sync === sync1) R.sync = sync0;
      dead = true;
      gen++;
      clearTimeout(timer);
      free();
      rec.st.opaque = live;
      rec.q.resize = rs0;
      if (dis0) rec.q.dispose = dis0;
      else delete rec.q.dispose;
    },
  };
}
