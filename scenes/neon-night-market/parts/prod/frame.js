import { PARTS } from './parts.js';

const QUAD = `@vertex fn vq(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0, 1); }`;

const PREP = /* wgsl */ `
struct F { a: vec4f, b: vec4f };
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<uniform> f: F;
@group(0) @binding(2) var dep: texture_depth_2d;
${QUAD}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f { var c = textureLoad(src, vec2i(fc.xy), 0); c = select(c, vec4f(0), c != c);
  if (f.a.z > 0.0) { let fl = smoothstep(0.6, 0.85, 1.0 - c.b / max(c.r, 1e-4)) * smoothstep(0.45, 0.7, c.g / max(c.r, 1e-4)); let e = max(c.r - f.a.w, 0.0); c = vec4f(c.rgb * (1.0 + f.a.z * fl * e * e / (0.3 + e)), c.a); }
  var coc = c.a * f.a.x;
  if (f.b.z > 0.5) { let z = textureLoad(dep, vec2i(fc.xy), 0); let zl = select(400.0, 0.05 / max(z, 1e-7), z > 0.0); coc = f.b.x * (zl - f.b.y) / zl; }
  return vec4f(clamp(c.rgb, vec3f(0), vec3f(f.b.w)), clamp(coc, -f.a.y, f.a.y)); }`;
const SCALE = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<uniform> k: vec4f;
${QUAD}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f { let c = textureLoad(src, vec2i(fc.xy), 0); var v = c.xy * k.x; let l = length(v); if (l > k.y) { v *= k.y / l; } return vec4f(v, c.zw); }`;

const STOP = { stop: true };
const ready = (f, t) => {
  try {
    return Promise.resolve(
      t !== undefined && typeof f.readyAt === 'function'
        ? f.readyAt(t)
        : typeof f.ready === 'function'
          ? f.ready(t)
          : f.ready,
    ).catch(() => false);
  } catch (e) {
    return Promise.resolve(false);
  }
};

export async function extend(ctx, P) {
  const S = ctx.S,
    C = P.cfg || {},
    K = S.kitchen && S.kitchen.O && S.kitchen.makePass ? S.kitchen : null;
  const info = PARTS.kitchen || {};
  const streamed = () => (K ? [K.fire, K.fgpu, K.food] : []).filter((f) => f && (f.ready || f.readyAt));
  if (K) P.waits.push(() => Promise.all(streamed().map((f) => ready(f))));
  const shared = { C, S, K, info, P, streamed };
  return {
    passes: [
      async (host) => {
        try {
          return await makePass(host, shared);
        } catch (e) {
          console.warn('prod: frame hooks skipped', e);
          return null;
        }
      },
    ],
  };
}

async function makePass(host, { C, S, K, info, P, streamed }) {
  const d = host.d,
    X = host.ext;
  const foreign = !!((X && X.accum) || (S.opts && S.opts.accum));
  const parity = !!C.parity && !foreign;
  const own = !!K && !!info.ownFinish;
  const one = parity && !!C.oneSample;
  const lay = (L) => d.createBindGroupLayout({ entries: L.map((e, i) => ({ binding: i, visibility: 2, ...e })) });
  const grp = (layout, res) =>
    d.createBindGroup({
      layout,
      entries: res.map((r, i) => ({ binding: i, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
    });
  const pipe = (layout, m, fs, format) =>
    d.createRenderPipelineAsync({
      layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
      vertex: { module: m, entryPoint: 'vq' },
      fragment: { module: m, entryPoint: fs, targets: [{ format }] },
    });
  const T2 = { texture: {} },
    UN = { buffer: { type: 'uniform' } },
    TD = { texture: { sampleType: 'depth' } };
  const LP = lay([T2, UN, TD]),
    LS = lay([T2, UN]);
  let pPrep = null,
    pVel = null;
  if (parity) {
    const [mP, mS] = await Promise.all([host.shader(PREP, 'prod-prep'), host.shader(SCALE, 'prod-scale')]);
    [pPrep, pVel] = await Promise.all([pipe(LP, mP, 'fs', host.hdr), pipe(LS, mS, 'fs', host.hdr)]);
  }
  const ub = (n) => host.buf(new Float32Array(n), GPUBufferUsage.UNIFORM);
  const prepB = ub(8),
    velB = ub(4);
  const quad = (e, view, p, g) => {
    const q = e.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    });
    q.setPipeline(p);
    q.setBindGroup(0, g);
    q.draw(3);
    q.end();
  };
  const put = (b, v) => d.queue.writeBuffer(b, 0, new Float32Array(v));
  const NONE = { lens: null, shutter: undefined, acc: null };
  let outer = null,
    kpass = null,
    allKnown = false;
  const scan = () => {
    const L = (host.R && host.R.passes) || [];
    kpass = L.find((p) => p && p.name === 'kitchen') || null;
    const after = L.slice(kpass ? L.indexOf(kpass) + 1 : 0).filter(
      (p) => p && p !== pass && typeof p.capture === 'function',
    ).length;
    outer = L.slice(kpass ? L.indexOf(kpass) + 1 : 0).filter((p) => {
      if (!p || p === pass || typeof p.capture !== 'function') return false;
      if (p.name === 'join' || p.name === 'lens') return true;
      const s = String(p.capture);
      return (
        /lens|shutter/.test(s) &&
        /next|accumulate/.test(s) &&
        !/\.(draw|read|finish|add|clear|resolve|target|capture)\s*\(/.test(s)
      );
    });
    allKnown = outer.length === after;
  };
  const learn = (t, cam) => {
    if (!parity || C.learn === 0 || !host.R) return NONE;
    if (!outer) scan();
    if (!outer.length) return NONE;
    const got = { lens: null, shutter: undefined, acc: null },
      s0 = K ? K.O.shutter : undefined;
    let hit = false;
    const stop = () => {
      throw STOP;
    };
    const api = {
      d,
      host,
      R: host.R,
      RT: host.RT,
      w: host.w,
      h: host.h,
      width: host.w,
      height: host.h,
      draw: stop,
      finish: stop,
      read: stop,
      clear: stop,
      add: stop,
      resolve: stop,
      target: stop,
      sync: stop,
      accumulate: async (t2, c2, spec) => {
        hit = true;
        got.acc = spec || {};
        return STOP;
      },
    };
    let chain = async (t2, c2) => {
      hit = true;
      if (c2 && c2 !== cam && c2.lens && c2.lens !== cam.lens) got.lens = c2.lens;
      if (c2 && c2 !== cam) {
        if (c2.focusDistance !== cam.focusDistance) got.focus = c2.focusDistance;
        if (c2.look && c2.look !== cam.look) got.look = c2.look;
      }
      if (K && K.O.shutter !== s0) got.shutter = K.O.shutter;
      return STOP;
    };
    for (const p of outer) {
      const next = chain;
      chain = (t2, c2) =>
        p.on === false || p.enabled === false ? next(t2, c2) : p.capture(t2, c2, { ...api, next, base: next });
    }
    try {
      Promise.resolve(chain(t, cam)).catch(() => {});
    } catch (e) {
      hit = false;
    }
    if (K && K.O.shutter !== s0) K.O.shutter = s0;
    if (!hit) {
      outer = [];
      console.warn('prod: capture wrappers not understood; their lens is left to capture');
      return NONE;
    }
    return got;
  };
  let W = 0,
    H = 0,
    RT = null,
    G = null,
    cur = null,
    busy = 0,
    inside = null,
    forced = null,
    outerCam = null,
    R0 = null;
  const hook = () => {
    const R = host.R;
    if (!R || R.__prod) return;
    R.__prod = true;
    R0 = R;
    scan();
    if (kpass && typeof kpass.capture === 'function') {
      const c0 = kpass.capture;
      kpass.capture = (t, cam, api) => capture(t, cam, api, (t2, c2) => c0.call(kpass, t2, c2, api));
      const r0 = R.capture;
      if (own && typeof r0 === 'function')
        R.capture = async (t, cam, ...rest) => {
          const prev = outerCam;
          outerCam = cam && !(cam.samples > 1) ? { t, cam, shutter: K.O.shutter } : null;
          try {
            return await r0.call(R, t, cam, ...rest);
          } finally {
            outerCam = prev;
          }
        };
    }
    const d0 = R.draw;
    R.draw = (t, cam, mode) => {
      if (busy || (mode && mode.hdr)) return d0(t, cam, mode);
      return framed(t, () => draw(t, cam, mode));
    };
    const draw = (t, cam, mode) => {
      if (!own || !parity || inside || busy || !cam || cam.samples > 1 || (mode && mode.hdr)) return d0(t, cam, mode);
      const L = (inside = learn(t, cam)),
        O = K.O,
        keep = {};
      const set = (k, v) => {
        if (v === undefined) return;
        if (!(k in keep)) keep[k] = O[k];
        O[k] = v;
      };
      let c = cam;
      const sh = (v) => (v === undefined || C.shortShutter || !(v < (O.shutter ?? 0)) ? v : undefined);
      set('shutter', sh(L.shutter));
      if (L.lens) {
        if (cam.lens) {
          c = { ...cam, lens: L.lens };
          if (cam.lens.shutter === undefined && L.lens.shutter !== undefined && sh(L.lens.shutter) === undefined) {
            c.lens = { ...L.lens };
            delete c.lens.shutter;
          }
        } else {
          set('aperture', L.lens.aperture);
          set('shutter', sh(L.lens.shutter));
        }
      }
      if (L.focus !== undefined) c = { ...c, focusDistance: L.focus };
      if (L.look) c = { ...c, look: L.look };
      if (L.acc) set('livePost', 0);
      try {
        return d0(t, c, mode);
      } finally {
        Object.assign(O, keep);
        inside = null;
      }
    };
    if (one && R.api && R.api.accumulate) {
      const api = R.api,
        a0 = api.accumulate;
      api.accumulate = async (t, cam, spec) => {
        if (
          !spec ||
          (cam && cam.samples > 1) ||
          (typeof spec === 'object' && spec.samples !== undefined && spec.samples < 2)
        )
          return a0(t, cam, spec);
        await Promise.all(streamed().map((f) => ready(f, t)));
        forced = typeof spec === 'object' ? spec : {};
        try {
          return await drawOnce(api, t, cam);
        } finally {
          forced = null;
        }
      };
    }
  };
  const framed = (t, fn) => {
    P.drawing = t;
    try {
      return fn();
    } finally {
      P.drawing = undefined;
    }
  };
  const drawOnce = (api, t, cam) => {
    const O = K && K.O,
      lp = O ? O.livePost : undefined;
    if (forced && own) O.livePost = 0;
    inside = inside || { ...NONE, acc: forced };
    try {
      return api.read(framed(t, () => api.draw(t, cam, { full: true })));
    } finally {
      inside = null;
      if (forced && own) {
        if (lp === undefined) delete O.livePost;
        else O.livePost = lp;
      }
    }
  };
  async function capture(t, cam, api, next) {
    if (!own) await Promise.all(streamed().map((f) => ready(f, t)));
    if (own && K.O.oneSample) {
      await Promise.all(streamed().map((f) => ready(f, t)));
      // the same frame live drawing gives, whichever lens and shutter the wrappers outside set
      const asked0 = outerCam && outerCam.t === t ? outerCam : null;
      if (asked0 && parity && C.learn !== 0 && allKnown && outer && outer.length && !K.O.stockFinish) {
        const s1 = K.O.shutter;
        K.O.shutter = asked0.shutter;
        try {
          return await api.read(R0.draw(t, asked0.cam));
        } finally {
          K.O.shutter = s1;
        }
      }
      inside = NONE;
      P.drawing = t;
      try {
        return await next(t, cam);
      } finally {
        inside = null;
        P.drawing = undefined;
      }
    }
    // an accumulating capture keeps its own path; afterwards the host forgets its last sample
    busy++;
    try {
      return await next(t, cam);
    } finally {
      busy--;
      if (X && parity) {
        X.sample = 0;
        X.samples = 1;
      }
    }
  }
  const pass = {
    name: 'prod',
    order: 2000,
    shBusy: () => !!cur,
    resize(w, h, rt) {
      W = w;
      H = h;
      RT = rt;
      G = {};
    },
    frame(e, t, cam, F) {
      hook();
      cur = null;
      if (!parity || F.solo || busy || cam.samples > 1 || F.samples > 1) return;
      const L = inside || learn(t, cam);
      cur = { lens: { ...(cam.lens || {}), ...(L.lens || {}) }, shutter: L.shutter, acc: forced || L.acc };
      if (!cur.acc) cur = null;
    },
    volume(e, t, cam, F) {
      if (!cur) return;
      const hap = host.look.aperture || 0.0028,
        fd = cam.focusDistance || Math.hypot(...cam.target.map((v, i) => v - cam.position[i]));
      const per = (ap) => ((ap / fd / F.tanHalf) * H) / 2,
        re = cam.focusDistance ? 0 : 1,
        cap = C.coc || 24,
        dk = C.dof ?? 1;
      const ap = (cur.acc.aperture || 0) * dk;
      put(
        prepB,
        ap > 0
          ? [ap / hap, cap, 0, 0, per(ap), fd, re, cur.acc.clamp ?? 60000]
          : [cur.acc.dof === false ? 0 : 1, cap, 0, 0, 0, fd, 0, cur.acc.clamp ?? 60000],
      );
      const s = F.snapshot(e);
      quad(e, RT.comp, pPrep, (G.prep ||= grp(LP, [s, prepB, RT.dep])));
    },
    velocity(e, t, cam, F) {
      if (!cur || C.blur === 0 || !(F.shutter > 0)) return;
      const sh = cur.acc.shutter;
      if (!(sh > 0)) return;
      const k = (sh * (C.blur ?? 1)) / (F.dt || 1 / 60) / F.shutter;
      if (Math.abs(k - 1) < 0.05) return;
      put(velB, [k, F.maxVel || (20 * H) / 1080, 0, 0]);
      const s = F.snapshot(e);
      quad(e, F.color, pVel, (G.vel ||= grp(LS, [s, velB])));
    },
  };
  Object.defineProperty(pass, 'still', { value: () => !cur });
  if (!parity) {
    delete pass.volume;
    delete pass.velocity;
  }
  return pass;
}
