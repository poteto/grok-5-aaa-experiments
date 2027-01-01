import { cascade, shadowCode } from '../../lighting/shadows.js';
import { voxelize, groups, survey, pack, skyShape, enclosure, BAKE, VN, PN, lum } from './volume.js';
import { prepCode, nearCode, wideCode, blurNear, blurWide, shadeDecl, BIND, FIELDS, FAR_AT } from './code.js';
export const DEFAULTS = {
  ao: 1,
  aoPx: 64,
  aoMin: 2,
  aoMax: 16,
  aoPow: 2.0,
  thick: 0.7,
  aoMulti: 0.2,
  contact: 1,
  contactPx: 28,
  contactMin: 1.0,
  contactMax: 8,
  contactThick: 0.3,
  cavity: 0.25,
  disc: 1.25,
  search: 0.5,
  far: 0.85,
  farReach: 0.35,
  farSize: 3.2,
  bounce: 2.0,
  planet: 0.6,
  multi: 1.5,
  spread: 0.1,
  spreadIn: 0.6,
  even: 0.5,
  planetCut: 0.8,
  adapt: 0.5,
  cap: 0.045,
  capIn: 0.1,
  contrast: 1.15,
  ref: 0.03,
  shape: 0.7,
  from: 0.1,
  lean: 0,
  leanIn: 1.2,
  dir: null,
  fade: 0.2,
  cast: 0.6,
  castIn: 1,
  deep: 0.08,
  gate: 0.8,
  gateIn: 0.7,
  block: 0.7,
  minus: 0,
  prior: 0.12,
  metal: 0.5,
  grain: 0.8,
  pivot: 0.3,
  sat: 1.0,
  skySat: 0.8,
  tint: [1, 1, 1],
  nearPx: 200,
  near: 0.8,
  nearCap: 0.015,
  nearMax: 60,
  quality: 1,
  debug: 0,
};
export const CHEAP = { near: 0, far: 0, block: 0, quality: 0 };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len = (a) => Math.hypot(a[0], a[1], a[2]);
const nrm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/*                                                                              */
export function setting(v) {
  if (v === undefined || v === null || v === true || v === 'on') return { k: 1, set: {} };
  if (v === false || v === 'off' || v === 0) return { k: 0, set: {} };
  if (typeof v === 'number') return { k: Math.max(0, v), set: {} };
  if (v === 'cheap' || v === 'low') return { k: 1, set: { ...CHEAP } };
  if (typeof v === 'object') {
    const { strength = 1, ...set } = v;
    if (set.quality === 'cheap' || set.quality === 'low') set.quality = 0;
    return {
      k: Math.max(0, +strength || 0),
      set: { ...(set.quality === 0 || set.quality === 'cheap' || set.quality === 'low' ? CHEAP : {}), ...set },
    };
  }
  return { k: 1, set: {} };
}

function statementAround(src, from, needle) {
  const i = src.indexOf(needle, from);
  if (i < 0) return null;
  let a = i;
  while (a > from && !';{}\n'.includes(src[a - 1])) a--;
  const b = src.indexOf(';', i);
  return b < 0 ? null : [a, b + 1];
}
export function patchShade(src) {
  const head = /@compute\s*@workgroup_size\([^)]*\)\s*fn\s+shade_\s*\(/.exec(src);
  if (!head || !src.includes('var ltShT') || !/fn hostSun\(/.test(src)) return null;
  let body = src.slice(head.index),
    pre = src.slice(0, head.index);
  const miss = [];
  const swap = (re, to, need) => {
    if (re.test(body)) {
      body = body.replace(re, to);
      return true;
    }
    miss.push(String(re));
    if (need) throw new Error(String(re));
    return false;
  };
  try {
    const st = statementAround(body, 0, 'hkIndirect(');
    const add =
      '\n  if (shadow_on()) { shadow_add = shadow_bounce(px, d, n, g.alb, g.metal, rough, nl0, sh, shadow_lum(col)); col += shadow_add; }\n  ';
    if (st) body = body.slice(0, st[1]) + add + body.slice(st[1]);
    else swap(/col \+= live;/, (m) => add + m, true);
    const aoDef = /(let|var) ao = ([^;]*);/.exec(body);
    if (!aoDef) throw new Error('ao');
    const loop = /for \(var i = 0; i < aoN; i\+\+\)/.test(body);
    if (loop)
      body = body.replace('for (var i = 0; i < aoN; i++)', 'for (var i = 0; i < select(aoN, 0, shadow_on()); i++)');
    body = body.replace(
      aoDef[0],
      () =>
        `if (shadow_on()) { shadow_fetch(px, d, n); }\n  ${aoDef[1]} ao = select(${aoDef[2]}, shadow_ao() * g.ao, shadow_on());`,
    );
    if (swap(/sh = hostSun\(wp, n\)/, 'sh = shadow_sun(px, p, d, wp, n)')) {
      swap(
        /if \(sh > 0\.0\) \{ sh \*= contact\(/,
        'if (sh > 0.0 && (!shadow_on() || shadow_u.pen.w > 0.5)) { sh *= contact(',
      );
      swap(/\(sh \* rake\)/, '(sh * rake * shadow_cav())');
    }
    swap(
      /hkOut\(px, col, sh, ao\);/,
      (m) => `if (shadow_on() && shadow_u.dbg.x > 0.5) { let sm_ = i32(shadow_u.dbg.x); shadow_fetchW(px, d);
    if (sm_ == 1) { col = vec3f(ao); } else if (sm_ == 2) { col = vec3f(sh); } else if (sm_ == 3) { col = shadow_add * 4.0; } else if (sm_ == 4) { col = shadow_W * 6.0; } else if (sm_ == 5) { col = shadow_Q; } else if (sm_ == 7) { col = vec3f(shadow_C1.z, shadow_C1.w, 0.0) * 10.0; } else if (sm_ == 6) { col = vec3f(shadow_A.w, shadow_A.y, 0.0); } }
  ${m}`,
    );
  } catch (e) {
    console.warn('shadow: lighting kernel not recognised near ' + e.message);
    return null;
  }
  return pre + shadeDecl + '\n' + body;
}
export function install(global, shotsCfg = {}) {
  const G0 = setting(global);
  let H = null,
    ok = false;
  const api = {
    strength: G0.k,
    params: { ...DEFAULTS, ...G0.set },
    perShot: shotsCfg,
    wrap: (create, host, info) => async (device, desc, h) => {
      api.host(host, info);
      let core;
      try {
        core = await create(device, desc, h);
      } finally {
        H.unhook();
      }
      try {
        await api.attach({ core, SH: await info.shP, desc });
      } catch (e) {
        console.error('shadow layer off: ' + (e.stack || e.message));
      }
      return core;
    },
    host(host, info) {
      const dev = info.ctx.device;
      ok = false;
      H = { ...info, host };
      const E = (binding, x) => ({ binding, visibility: 4, ...x });
      host.shadeEntries = [
        ...host.shadeEntries,
        E(BIND, { buffer: {} }),
        E(BIND + 1, { buffer: { type: 'read-only-storage' } }),
      ];
      H.ub = dev.createBuffer({ size: 1024, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      H.buf = dev.createBuffer({ size: 64, usage: GPUBufferUsage.STORAGE });
      const sb = host.shadeBind;
      host.shadeBind = (g, s) => [...sb(g, s), [BIND, H.ub], [BIND + 1, H.buf]];
      const make = dev.createShaderModule,
        own = Object.prototype.hasOwnProperty.call(dev, 'createShaderModule');
      const wrapped = function (d) {
        if (d && d.label === 'shade_' && typeof d.code === 'string') {
          const c = patchShade(d.code);
          ok = !!c;
          if (c) return make.call(this, { ...d, code: c });
        }
        return make.call(this, d);
      };
      dev.createShaderModule = wrapped;
      H.unhook = () => {
        if (dev.createShaderModule !== wrapped) return;
        if (own) dev.createShaderModule = make;
        else delete dev.createShaderModule;
      };
    },
  };
  api.attach = async ({ core, SH, desc }) => {
    const { ctx, shots, ssets, N } = H,
      dev = ctx.device,
      BU = GPUBufferUsage,
      TU = GPUTextureUsage;
    const stats = (api.stats = { ok, shots: [] });
    if (globalThis.__cfg?.lightDebug || globalThis.__cfg?.shadowDebug) globalThis.__shadow = api;
    if (!ok) return;
    const whole = await import('../../lib/whole.js').then(
      (m) => m.wholeOf,
      () => null,
    );
    const cfgOf = (s) => {
      const id = s.shot.id,
        w = whole?.(id);
      if (w && [].concat(w.off || []).includes('shadow') && ![].concat(w.keep || []).includes('shadow'))
        return { k: 0, set: {} };
      const v = api.perShot[id] ?? w?.fxKit?.shadow ?? s.shot.fxKit?.shadow ?? s.shot.look?.fx_shadow;
      return setting(v);
    };
    const build = async (code, e) => {
      const m = dev.createShaderModule({ code, label: 'shadow_' + e });
      try {
        return await dev.createComputePipelineAsync({
          label: 'shadow_' + e,
          layout: 'auto',
          compute: { module: m, entryPoint: e },
        });
      } catch (x) {
        const err = (await m.getCompilationInfo()).messages.filter((y) => y.type === 'error'),
          L = code.split('\n');
        throw new Error(
          'shadow ' +
            e +
            ': ' +
            (err.length
              ? err
                  .slice(0, 5)
                  .map((y) => `${y.lineNum}: ${y.message} | ${L[y.lineNum - 1]}`)
                  .join('\n')
              : x.message),
        );
      }
    };
    const bind = (p, list) =>
      dev.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: list.map(([binding, r]) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
      });
    const run = (enc, p, g, x, y, z = 1) => {
      const c = enc.beginComputePass();
      c.setPipeline(p);
      c.setBindGroup(0, g);
      c.dispatchWorkgroups(x, y, z);
      c.end();
    };
    const sbuf = (n, data) => {
      const b = dev.createBuffer({ size: Math.max(16, n), usage: BU.STORAGE | BU.COPY_DST | BU.COPY_SRC });
      if (data) dev.queue.writeBuffer(b, 0, data);
      return b;
    };
    const ubuf = (data) => {
      const b = dev.createBuffer({ size: Math.ceil(data.byteLength / 16) * 16, usage: BU.UNIFORM | BU.COPY_DST });
      dev.queue.writeBuffer(b, 0, data);
      return b;
    };
    const cfgs = shots.map(cfgOf);
    const active = (s) =>
      cfgs[s.i].k > 0 && s.info.camera && (s.info.irradiance.some((v) => v > 0.02) || s.info.bakeSun > 0.02);
    if (!shots.some(active)) return;
    const hc = shadowCode(N, 21);
    const list = {
      prep: [prepCode(hc), 'prep'],
      near: [nearCode(hc), 'near'],
      wide: [wideCode(hc), 'wide'],
      bn: [blurNear, 'blurN'],
      w0: [blurWide(false), 'blurW'],
      w1: [blurWide(true), 'blurW'],
      sunv: [BAKE, 'sunv'],
      gather: [BAKE, 'gather'],
      cnt: [COUNT, 'cnt'],
    };
    const K = Object.fromEntries(
      await Promise.all(Object.entries(list).map(async ([k, [c, e]]) => [k, await build(c, e)])),
    );
    const lin = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const none = dev
      .createTexture({ size: [1, 1, 1], dimension: '3d', format: 'rgba16float', usage: TU.TEXTURE_BINDING })
      .createView();
    const FN = 1024;
    let farTex = null;
    const b = ctx.scene.bounds,
      depthR = Math.min(30000, Math.max(2000, len(sub(b.max, b.min)) * 2));
    const P_ = (st) => ({ ...api.params, ...st.cfg.set });
    const S = [];
    for (const s of shots) {
      if (!active(s)) {
        S.push(null);
        continue;
      }
      const t0 = performance.now(),
        c = s.info.camera,
        fr = ctx.frameAt ? ctx.frameAt(s.t, s.i).camera : null;
      const fwd = nrm(sub(c.target, c.position)),
        right = fr?.right || nrm(cross(fwd, c.up || [0, 1, 0])),
        up = fr?.up || cross(right, fwd),
        tanY = Math.tan((c.fovY * Math.PI) / 360);
      const zf = Math.max(dot(sub(s.focus.center, c.position), fwd), 1),
        seenR = zf * tanY * 1.8;
      const R = Math.max(
        2,
        Math.min(Math.max(s.focus.radius, Math.min(seenR, s.focus.radius * 4)), Math.max(seenR * 1.5, 20)),
      );
      const mid = c.position.map((v, i) => v + fwd[i] * zf),
        ctr = mid.map((v, i) => (v + s.focus.center[i]) / 2);
      const half = R * 1.35,
        min = ctr.map((v) => v - half);
      const st = {
        s,
        R,
        ctr,
        min,
        size: half * 2,
        set: ssets[s.set],
        cfg: cfgs[s.i],
        view: { min, size: half * 2, cam: c.position, fwd, right, up, tanY, sun: s.dir },
      };
      const P = P_(st);
      {
        const o = sbuf(16),
          u = ubuf(new Float32Array([s.set * 3, 0, 0, 0])),
          e = dev.createCommandEncoder();
        run(
          e,
          K.cnt,
          bind(K.cnt, [
            [0, SH.view],
            [1, o],
            [2, u],
          ]),
          8,
          8,
        );
        dev.queue.submit([e.finish()]);
        const v = new Uint32Array(await core.readback(o));
        o.destroy();
        u.destroy();
        st.fill = Math.max(v[1], v[2]) / 4096;
        st.any = v[0] + v[1] + v[2] > 0;
      }
      const vox = await voxelize(ctx.scene, ctx.api, s, min, half * 2, VN);
      if (vox.filled > 30) {
        const vb = sbuf(vox.data.byteLength, vox.data),
          lb = sbuf(VN ** 3 * 4),
          pb = sbuf(PN ** 3 * 12 * 16);
        const su = desc.suns[s.sun],
          full = Math.max(lum(su.color) / Math.PI, 1e-4),
          skyK = ((su.envGain ?? 1) * Math.pow(su.skyGain || 1, P.adapt)) / full;
        const ub = ubuf(
          new Float32Array([...s.dir, s.sun, ...su.color.map((v) => v / Math.PI / full), skyK, VN * 0.3, 0.5, 0, 0]),
        );
        const e = dev.createCommandEncoder();
        run(
          e,
          K.sunv,
          bind(K.sunv, [
            [0, ub],
            [1, vb],
            [2, lb],
          ]),
          VN / 4,
          VN / 4,
          VN / 4,
        );
        run(
          e,
          K.gather,
          bind(K.gather, [
            [0, ub],
            [1, vb],
            [2, lb],
            [3, pb],
            [4, core.env.view],
            [5, core.env.smp],
          ]),
          PN / 4,
          PN / 4,
          PN / 4,
        );
        dev.queue.submit([e.finish()]);
        st.G = groups(new Float32Array(await core.readback(pb)), vox.data, lum(vox.albedo));
        [vb, lb, pb, ub].forEach((x) => x.destroy());
        st.L = survey(st.G, st.view);
        st.tex = dev.createTexture({
          size: [PN, PN, PN * 2],
          dimension: '3d',
          format: 'rgba16float',
          usage: TU.TEXTURE_BINDING | TU.COPY_DST,
        });
        st.vol = st.tex.createView();
      } else {
        const su = desc.suns[s.sun],
          m = core.envM?.[s.sun],
          full = Math.max(lum(su.color) / Math.PI, 1e-4);
        st.free = m ? (m.level * (su.envGain ?? 1) * Math.pow(su.skyGain || 1, P.adapt)) / full : 0;
      }
      st.choose = () => {
        const Q = P_(st);
        if (st.G) {
          st.out = skyShape(st.G.sky, Q);
          dev.queue.writeTexture({ texture: st.tex }, pack(st.G, st.L, Q), { bytesPerRow: PN * 8, rowsPerImage: PN }, [
            PN,
            PN,
            PN * 2,
          ]);
        } else st.out = [1, 1, 1, 1, 1, 1].map(() => st.free * Q.planet);
        st.enc = enclosure(st.L);
        const back = fwd.map((v) => -v),
          sd = dot(s.dir, right) > 0 ? -1 : 1;
        st.lean = Q.dir ? nrm(Q.dir) : nrm(back.map((v, i) => v * 0.75 + right[i] * sd * 0.55 - up[i] * 0.4));
      };
      st.choose();
      const mw = st.set.moving;
      st.needFar = st.fill < 0.04 && !!ctx.hasMovers && !!mw;
      if (st.needFar) st.far = cascade(s.dir, ctr, Math.max(R * P.farSize, (mw.half || 0) * 1.5), FN, depthR);
      stats.shots.push({
        id: s.shot.id,
        R: Math.round(R),
        tris: vox.tris,
        filled: vox.filled,
        fill: +st.fill.toFixed(3),
        took: Math.round(performance.now() - t0),
        alb: +lum(vox.albedo).toFixed(2),
        ...(st.L
          ? Object.fromEntries(
              Object.entries(st.L)
                .filter(([k]) => k !== 'seen')
                .map(([k, v]) => [k, Array.isArray(v) ? v.map((x) => +x.toFixed(4)) : +v.toFixed(4)]),
            )
          : {}),
      });
      S.push(st);
    }
    api.S = S;
    api.rechoose = () => S.forEach((s) => s?.choose());
    const anyFar = S.some((s) => s?.needFar && P_(s).far > 0);
    farTex = dev.createTexture({
      size: anyFar ? [FN, FN, 1] : [4, 4, 1],
      format: 'depth32float',
      usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING,
    });
    const farV = farTex.createView({ dimension: '2d-array' }),
      farA = farTex.createView({ dimension: '2d' });
    let T = null,
      cur = null,
      CP = null;
    const U = new Float32Array(256),
      AT = Object.fromEntries(FIELDS.map((f, i) => [f, i * 4]));
    const put = (f, ...v) => U.set(v.flat(), AT[f]);
    const resize = core.resize,
      update = core.update,
      encode = core.encode,
      dispose = core.dispose;
    core.resize = function (w, h, gb) {
      const old = T;
      T = null;
      const hw = Math.ceil(w / 2),
        hh = Math.ceil(h / 2),
        qw = Math.ceil(w / 4),
        qh = Math.ceil(h / 4);
      H.buf = sbuf((hw * hh + qw * qh * 2) * 16);
      resize.call(this, w, h, gb);
      old?.own.forEach((x) => x.destroy());
      const own = [H.buf];
      const tx = (a, b, f = 'rgba16float') => {
        const x = dev.createTexture({ size: [a, b], format: f, usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING });
        own.push(x);
        return x.createView();
      };
      const qa = tx(qw, qh),
        qb = tx(qw, qh, 'rgba32float'),
        wa = tx(qw, qh),
        wb = tx(qw, qh),
        wc = tx(qw, qh),
        wd = tx(qw, qh);
      const na = tx(hw, hh),
        nb = tx(hw, hh),
        nc = tx(hw, hh, 'r32float');
      const v = gb.v,
        u = [0, H.ub],
        sh = (st) => [
          [21, SH.sets[st.s.set].buf],
          [22, SH.view],
          [23, SH.smp],
        ];
      const per = S.map(
        (st) =>
          st && {
            prep: bind(K.prep, [u, [1, v.depth], [2, v.normal], [3, v.albedo], ...sh(st), [8, qa], [9, qb]]),
            near: bind(K.near, [u, [1, v.depth], [2, v.normal], ...sh(st), [6, farV], [8, na], [9, nb], [10, nc]]),
            wide: bind(K.wide, [u, [4, st.vol || none], [5, lin], [8, qa], [9, qb], [10, wa], [11, wb], [12, H.buf]]),
          },
      );
      const hq = [Math.ceil(hw / 8), Math.ceil(hh / 8)],
        qq = [Math.ceil(qw / 8), Math.ceil(qh / 8)];
      T = {
        own,
        w,
        h,
        hw,
        hh,
        per,
        hq,
        qq,
        post: [
          [K.bn, bind(K.bn, [u, [8, na], [9, nb], [10, nc], [11, H.buf]]), hq],
          [K.w0, bind(K.w0, [u, [8, wa], [9, wb], [10, qb], [11, wc], [12, wd]]), qq],
          [K.w1, bind(K.w1, [u, [8, wc], [9, wd], [10, qb], [11, H.buf]]), qq],
        ],
      };
    };
    const farOn = (st, P) => anyFar && st.needFar && P.far > 0;
    core.update = function (f) {
      const r = update.call(this, f);
      const st = (cur = S.find((x) => x && x.s.area === f.focus) || null);
      const k = st && T ? api.strength * st.cfg.k : 0;
      if (!(k > 0)) {
        U.fill(0, 0, 64);
        dev.queue.writeBuffer(H.ub, 0, U);
        cur = null;
        return r;
      }
      const P = (CP = st.P && !api.live ? st.P : (st.P = P_(st))),
        look = { ...core.look, ...f.look },
        s = st.s;
      const sunC = Array.from(f.sunColor || desc.suns[s.sun].color).map((v) => v * (look.sunGain ?? 1)),
        full = lum(sunC) / Math.PI;
      const disc = (ctx.sky?.encoding?.sunAngularRadius || 0.00465) * Math.max(0.2, 1 + (P.disc - 1) * k);
      const sat = (h, q) => {
        const c = h.map((v, i) => Math.max(0.05, 1 + (v - 1) * q) * P.tint[i]),
          y = lum(c);
        return c.map((v) => v / y);
      };
      const j = f.jitter || [0, 0],
        one = (x) => Math.min(1, Math.max(0, x));
      put('cam', f.cam, 0);
      put('right', f.right, (f.tanY * T.w) / T.h);
      put('up', f.up, f.tanY);
      put('fwd', f.fwd, 0);
      put('res', T.w, T.h, 1 / T.w, 1 / T.h);
      put('hres', T.hw, T.hh, 1 / T.hw, 1 / T.hh);
      put('jit', j[0], j[1], f.frame || 0, 0);
      put('sun', s.dir, disc);
      put('sunE', sunC, 0);
      put('k0', k, P.ao * k, one(P.contact * k), one(P.cavity * k));
      put('ao', P.aoPx, P.aoPow, P.thick, P.aoMulti);
      put('con', P.contactPx, P.contactMin, P.contactMax, P.contactThick);
      put(
        'pen',
        st.R * P.search,
        N,
        !st.needFar ? 2 : st.any ? 1 : 0,
        P.quality === 0 || P.quality === 'cheap' || P.quality === 'low' ? 1 : 0,
      );
      put('vol', st.min, 1 / st.size);
      put('vol2', st.vol ? 1 : 0, (st.size / PN) * 0.75, 0, 0);
      put('f0', st.out.slice(0, 4));
      put('f1', st.out[4], st.out[5], 0, 0);
      const mixE = (a, b) => a + (b - a) * st.enc;
      put('d1', st.lean, mixE(P.lean, P.leanIn));
      put('l1', P.bounce > 0 || P.planet > 0 || P.near > 0 ? full : 0, mixE(P.cap, P.capIn), P.contrast, P.ref);
      put('l2', one(P.shape), P.from, P.fade, mixE(P.cast, P.castIn));
      put('gate', Math.max(P.deep, 1e-3), mixE(P.gate, P.gateIn), P.minus, P.prior);
      put('resp', P.metal, P.grain, P.pivot, one(P.block));
      put('hueB', sat(st.G?.hueB || [1, 1, 1], P.sat), 0);
      put('hueS', sat(st.G?.hueS || [1, 1, 1], P.skySat), 0);
      put('near', P.nearPx, P.near, P.nearCap, P.nearMax);
      put('far2', farOn(st, P) ? one(P.far) : 0, st.far?.texel || 1, FN, st.R * P.farReach);
      put('dbg', P.debug, P.aoMin, P.aoMax, 0);
      if (st.far) U.set(st.far.sm, FAR_AT);
      dev.queue.writeBuffer(H.ub, 0, U);
      return r;
    };
    core.encode = function (enc, g1) {
      if (!cur || !T) return encode.call(this, enc, g1);
      const G = T.per[cur.s.i];
      if (farOn(cur, CP)) {
        const c = cur.far;
        ctx.renderCasters(enc, {
          view: farA,
          viewProj: c.vp,
          origin: c.eye,
          which: 'all',
          compare: 'less',
          texel: c.texel,
          clear: true,
          size: FN,
          half: c.half,
          depth: c.depthR,
          basis: c.basis,
        });
      }
      const c = enc.beginComputePass({ label: 'shadow' });
      const go = (p, g, n) => {
        c.setPipeline(p);
        c.setBindGroup(0, g);
        c.dispatchWorkgroups(n[0], n[1]);
      };
      go(K.prep, G.prep, T.qq);
      go(K.near, G.near, T.hq);
      go(K.wide, G.wide, T.qq);
      for (const [p, g, n] of T.post) go(p, g, n);
      c.end();
      return encode.call(this, enc, g1);
    };
    core.dispose = function () {
      T?.own.forEach((x) => x.destroy());
      S.forEach((s) => s?.tex?.destroy());
      farTex.destroy();
      return dispose.call(this);
    };
  };
  if (globalThis.__cfg?.lightDebug) api.live = true;
  return api;
}
const COUNT = `@group(0) @binding(0) var t: texture_depth_2d_array; @group(0) @binding(1) var<storage, read_write> o: array<atomic<u32>>; @group(0) @binding(2) var<uniform> u: vec4f;
@compute @workgroup_size(8, 8) fn cnt(@builtin(global_invocation_id) g: vec3u) { let d = vec2f(textureDimensions(t)); let c = vec2i((vec2f(g.xy) + 0.5) / 64.0 * d);
  for (var k = 0; k < 3; k++) { if (textureLoad(t, c, i32(u.x) + k, 0) < 0.9999) { atomicAdd(&o[k], 1u); } } }`;
