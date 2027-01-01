import '../../../join-share/files.js';
import * as W from './wgsl.js';
import { giReflK } from './strength.js';
import { HOOK, SRC } from './link.js';
const { PN, NL, NLAMP, NSEL, U_PR, U_LAMP, NU } = W;
const SHOTS = { work: [0.83, [5, 6, 7, 0, 8, 3], 0.83, 1.15], work2: [1.0, [0, 1, 2, 3, 4, 9], 1.0, 1.06] };
const DIV = 3;
const IND = 'fn hkIndirect(E: vec3f, env: vec3f, ao: f32) -> vec3f {',
  FE = 'fn fnEnv(g0: G, env: vec3f) -> vec3f {';
const E = (binding, x) => ({ binding, visibility: 4, ...x });
const TX = { texture: {} },
  UT = { texture: { sampleType: 'unfilterable-float' } },
  RO = { buffer: { type: 'read-only-storage' } },
  UN = { buffer: {} },
  SM = { sampler: {} };
const ARR = { texture: { viewDimension: '2d-array' } },
  WO = (v) => ({ storageTexture: { format: 'rgba16float', viewDimension: v } });
const G0 = globalThis;
let dataP;
const load = () => {
  if (!dataP) {
    dataP = fetch(new URL('./refl.bin', import.meta.url)).then((r) =>
      new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    );
    dataP.catch(() => {});
  }
  return dataP;
};
export function giReflHost(host, now) {
  const decl = host?.hooks?.decl || '';
  if (decl.includes('fn giReflI0')) return true;
  if (!(giReflK() > 0) || !(HOOK || now) || !decl.includes(IND) || !decl.includes('fn g_project')) return false;
  load();
  host.hooks = {
    ...host.hooks,
    decl:
      decl
        .replace(IND, 'fn giReflI0(E: vec3f, env: vec3f, ao: f32) -> vec3f {')
        .replace(FE, FE + ' if (giReflOn) { return env; }') +
      W.shadeCode(giReflK() > 1) +
      `
${IND} var e = env; var a = ao;
if (giReflU[0].w > 0.5 && hkG.metal >= 0.3) { e = giReflEnv(env); if (giReflOn) { a = mix(ao, hkG.occl, 0.6); } }
return giReflI0(E, e, a); }`,
  };
  if (!host.shadeEntries.some((e) => e.binding === 50))
    host.shadeEntries = [...host.shadeEntries, E(50, UN), E(51, UT), E(52, UT)];
  return true;
}
export function giReflArm() {
  if (!(giReflK() > 0)) return;
  const o = G0.__reflect,
    w = Object.create(o || null);
  w.attach = (d, h, n) => {
    G0.__reflect = o;
    const prev = o?.attach(d, h, n);
    return (HOOK || h.giInA) && giReflHost(h, true) ? attach(d, h, prev) : prev;
  };
  G0.__reflect = w;
}
function strideOf(gi, src) {
  if (!/giInAD/.test(gi) || !/giInAD\[1\]\.z/.test(gi)) return 0;
  const m = /fn giInALV\([^)]*\)[^{]*\{\s*let b = i \* (\d+)u \+ j; let w = giInAD\[1\]\.w/.exec(src?.TRACE || '');
  const n = m ? +m[1] : 0;
  return n >= 8 && n % 4 === 0 ? n : 0;
}
function attach(device, host, prev) {
  const TU = GPUTextureUsage,
    BU = GPUBufferUsage,
    own = [],
    keep = (x) => (own.push(x), x);
  const buf = (d, usage = BU.UNIFORM) => {
    const b = device.createBuffer({ size: d.byteLength || d, usage: usage | BU.COPY_DST });
    if (d.byteLength) device.queue.writeBuffer(b, 0, d);
    return b;
  };
  const ub = keep(buf(NU * 16));
  const none = keep(
    device.createTexture({ size: [1, 1], format: 'rgba16float', usage: TU.TEXTURE_BINDING }),
  ).createView();
  let T = null,
    makeT = null,
    size = [1920, 1080];
  const sb = host.shadeBind;
  host.shadeBind = (g, s) => {
    if (makeT && T?.gb !== g) T = makeT(g);
    return [...sb(g, s), [50, ub], [51, T ? T.v[0] : none], [52, T ? T.v[1] : none]];
  };
  const lay = (e) => device.createBindGroupLayout({ entries: e.map((x, i) => E(i, x)) });
  const bind = (layout, l) =>
    device.createBindGroup({
      layout,
      entries: l.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
    });
  const build = (code, e, ls) => {
    device.pushErrorScope('validation');
    const p = device.createComputePipelineAsync({
      label: e,
      layout: device.createPipelineLayout({ bindGroupLayouts: ls }),
      compute: { module: device.createShaderModule({ code, label: e }), entryPoint: e },
    });
    device.popErrorScope().catch(() => {});
    p.catch(() => {});
    return p;
  };
  const lL = lay([UN, RO, ARR, SM, WO('2d-array')]),
    lF = lay([ARR, SM, WO('2d-array'), UN]),
    lT = lay([UN, ARR, SM, TX, TX, UT, WO('2d'), WO('2d')]),
    lG = lay([RO]);
  const pipes = (H, S) => {
    const gi = H.GI_HIT_WGSL,
      st = strideOf(gi, S);
    return {
      st,
      L: build(W.lightCode(gi), 'giReflLight', [lL, lG]),
      F: build(W.FILTER, 'giReflFilter', [lF]),
      T: build(W.traceCode(gi, st), 'giReflTrace', st ? [lT, lG] : [lT]),
    };
  };
  const early = HOOK?.GI_HIT_WGSL ? pipes(HOOK, SRC) : null;
  const H = {
    frame: (s, x) => prev?.frame(s, x),
    dispose() {
      prev?.dispose();
      own.forEach((o) => o.destroy());
      T?.t.forEach((t) => t.destroy());
    },
  };
  H.setup = async (o) => {
    if (prev) await prev.setup(o);
    try {
      await setup(o);
    } catch (e) {
      makeT = null;
      console.warn('giRefl off: ' + (e.message || e));
    } finally {
      dataP = null;
    }
  };
  async function setup({ core, shots, shotLook, sunOf }) {
    const t0 = performance.now();
    const HK = HOOK || (await import('../hook.js')),
      S = SRC || (await import('../in-a/wgsl.js').catch(() => null));
    const G = HK.giHitHost && (await HK.giHitHost(device, core));
    if (!G?.bind) return;
    const P = early || pipes(HK, S);
    let st = P.st;
    const Tr = await P.T.catch(() => {
      st = 0;
      return build(W.traceCode('', 0), 'giReflTrace', [lT]);
    });
    let [pL, F, raw] = await Promise.all([P.L, P.F, load()]);
    const hd = new Float32Array(raw.slice(0, 256));
    if (hd[0] !== 7311) throw new Error('refl.bin mismatch');
    const strong = giReflK() > 1,
      cap = st ? Math.min(NLAMP, st) : NLAMP;
    const tex = (n) =>
      device.createTexture({
        size: [PN, PN, n],
        mipLevelCount: NL,
        format: 'rgba16float',
        usage: TU.TEXTURE_BINDING | TU.STORAGE_BINDING,
      });
    const probeT = keep(tex(NSEL * 2)),
      probeV = probeT.createView({ dimension: '2d-array' }),
      tmp = tex(NSEL);
    const smp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    const mip = (t, m, l0 = 0, cnt = 1) =>
      t.createView({
        dimension: '2d-array',
        baseMipLevel: m,
        mipLevelCount: cnt,
        baseArrayLayer: l0,
        arrayLayerCount: NSEL,
      });
    const bD = buf(new Uint8Array(raw, 256), BU.STORAGE),
      temp = [tmp, bD];
    raw = null;
    const fu = (a) => {
      const b = buf(new Float32Array(a));
      temp.push(b);
      return b;
    };
    const run = (c, p, g, x, y = 1, z = 1, g1) => {
      c.setPipeline(p);
      c.setBindGroup(0, g);
      if (g1) c.setBindGroup(1, g1);
      c.dispatchWorkgroups(x, y, z);
    };
    let env = core.env?.view && [core.env.view, core.env.smp];
    const hasEnv = !!env;
    if (!env) {
      const t = device.createTexture({ size: [1, 1, 1], format: 'rgba16float', usage: TU.TEXTURE_BINDING });
      temp.push(t);
      env = [t.createView({ dimension: '2d-array' }), smp];
    }
    const per = [];
    let slot = 0;
    const enc = device.createCommandEncoder(),
      c0 = enc.beginComputePass();
    for (const s of shots) {
      const id = s.shot.id,
        Q = SHOTS[id];
      if (!Q || slot > 1) continue;
      let g1 = null;
      try {
        g1 = G.bind(s, lG);
      } catch {}
      if (!g1) continue;
      const X = G0.__giInA?.byShot?.[id],
        U = new Float32Array(NU * 4),
        set = (i, a) => U.set(a, i * 4),
        sl = slot++;
      const dt = (j) => s.dir[0] * hd[4 + j * 4] + s.dir[1] * hd[5 + j * 4] + s.dir[2] * hd[6 + j * 4];
      const lamps = (HK.giLamps?.(s) || []).filter((l) => l.position || l.pos).slice(0, cap);
      lamps.forEach((l, i) => {
        const p = l.position || l.pos,
          c = l.color || [1, 1, 1],
          k = 6 * (l.intensity ?? 1);
        let d = l.direction || l.dir;
        if (!d && l.target) {
          d = [0, 1, 2].map((j) => l.target[j] - p[j]);
          const n = Math.hypot(...d) || 1;
          d = d.map((v) => v / n);
        }
        const cn = Array.isArray(l.cone) ? l.cone[1] : l.cone,
          r = l.radius ?? (l.size ? Math.sqrt(l.size[0] * l.size[1]) / 2 : 0.2),
          pan = d && (l.panel ?? true);
        set(U_LAMP + i * 3, [
          p[0],
          p[1],
          p[2],
          l.range > 0 && l.range < 30 ? l.range : 0,
          c[0] * k,
          c[1] * k,
          c[2] * k,
          pan ? -r : r,
          ...(d ? [d[0], d[1], d[2]] : [0, 0, 0]),
          d && cn && cn < 3.1 ? Math.cos(cn) : -2,
        ]);
      });
      const sun = X?.G?.s || Array.from(sunOf(s)).map((v) => v * ({ ...core.look, ...shotLook(s) }.sunGain ?? 1));
      set(6, [...s.dir, dt(1) > dt(0) ? 1 : 0]);
      set(7, [sun[0] / Math.PI, sun[1] / Math.PI, sun[2] / Math.PI, lamps.length]);
      set(8, strong ? [Q[2], 0.34, 2.25, 1 / DIV] : [Q[0], 0.4, 1.9, 1 / DIV]);
      set(9, [...(strong ? [0.95, 0.06, 0.22] : [1.05, 0.08, 0.25]), s.sun]);
      set(10, [...(X?.G?.e || [1, 1, 1]).slice(0, 3), hasEnv ? 6 * Math.max(0.25, s.info.strength ?? 1) : 0]);
      set(11, strong ? [0.45, 16, Q[3]] : [0.3, 12]);
      const pr = (j) => [hd[12 + j * 3], hd[13 + j * 3], hd[14 + j * 3]];
      Q[1].forEach((p, j) => set(U_PR + j, [...pr(p), p]));
      run(c0, pL, bind(lL, [fu(U), bD, ...env, mip(tmp, 0)]), PN / 8, PN / 8, NSEL, g1);
      const f = (m, a, b, u) => {
        const n = Math.ceil((PN >> m) / 8);
        run(c0, F, bind(lF, [a, smp, b, fu(u)]), n, n, NSEL);
      };
      for (let m = 1; m < NL; m++) f(m, mip(tmp, m - 1), mip(tmp, m), [0, PN >> m, 0, 0]);
      for (let m = 0; m < NL; m++)
        f(m, mip(tmp, 0, 0, NL), mip(probeT, m, sl * NSEL), [m / 5, PN >> m, m ? 1 : 0, Math.max(0, m - 1.5)]);
      Q[1].forEach((p, j) => set(U_PR + j, [...pr(p), sl * NSEL + j]));
      per[s.i] = { U, g1: st ? g1 : null };
    }
    c0.end();
    device.queue.submit([enc.finish()]);
    device.queue.onSubmittedWorkDone().then(() => temp.forEach((b) => b.destroy()));
    makeT = (g) => {
      T?.t.forEach((t) => t.destroy());
      const [w, h] = size,
        tw = Math.ceil(w / DIV),
        th = Math.ceil(h / DIV),
        t = [0, 1].map(() =>
          device.createTexture({
            size: [tw, th],
            format: 'rgba16float',
            usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING,
          }),
        ),
        v = t.map((x) => x.createView());
      return {
        gb: g,
        t,
        v,
        w,
        h,
        tw,
        th,
        g: bind(lT, [ub, probeV, smp, g.v.normal, g.v.albedo, g.v.depth, v[0], v[1]]),
      };
    };
    let cur = null,
      now = null;
    const { resize, update, encodeShade } = core;
    core.resize = function (w, h, gb) {
      size = [w, h];
      return resize.call(this, w, h, gb);
    };
    core.update = function (f) {
      now = f;
      return update.call(this, f);
    };
    const f0 = H.frame;
    H.frame = (s, x) => {
      f0(s, x);
      cur = per[s.i] || null;
    };
    const zero = new Float32Array(4);
    G0.__giRefl = { ms: Math.round(performance.now() - t0), shots: slot };
    core.encodeShade = function (enc, g1) {
      const f = now;
      if (!cur || !T || !f) device.queue.writeBuffer(ub, 0, zero);
      else {
        const U = cur.U,
          { w, h, tw, th } = T,
          j = f.jitter || [0, 0];
        U.set([
          f.cam[0],
          f.cam[1],
          f.cam[2],
          1,
          f.right[0],
          f.right[1],
          f.right[2],
          (f.tanY * w) / h,
          f.up[0],
          f.up[1],
          f.up[2],
          f.tanY,
          f.fwd[0],
          f.fwd[1],
          f.fwd[2],
          DIV,
          w,
          h,
          1 / w,
          1 / h,
          j[0],
          j[1],
          tw,
          th,
        ]);
        device.queue.writeBuffer(ub, 0, U);
        if (enc instanceof GPUCommandEncoder) {
          const c = enc.beginComputePass({ label: 'giRefl' });
          run(c, Tr, T.g, Math.ceil(tw / 8), Math.ceil(th / 8), 1, cur.g1);
          c.end();
        }
      }
      return encodeShade.call(this, enc, g1);
    };
  }
  return H;
}
