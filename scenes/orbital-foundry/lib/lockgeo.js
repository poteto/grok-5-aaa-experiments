//
//
//
//
//
//
//
//
//
//
import { createCull } from './lockgeo_cull.js';

const G = globalThis;
const D = (G[Symbol.for('of.lockgeo')] ||= {
  on: false,
  mods: new WeakMap(),
  pipes: new WeakMap(),
  groups: new WeakMap(),
  binds: new Set(),
});
const know = (k) => {
  D.any = true;
  D.binds.add(k.out);
  D.binds.add(k.dep);
};

/*                                                                                                      */
export function skyWriter(code, entry) {
  if (typeof code !== 'string' || !code.includes('textureStore')) return null;
  const re = new RegExp(
    `@compute\\s*@workgroup_size\\(\\s*(\\d+)\\s*,\\s*(\\d+)\\s*(?:,\\s*1\\s*)?\\)\\s*fn\\s+${entry || '(\\w+)'}\\s*\\(\\s*@builtin\\(global_invocation_id\\)\\s*(\\w+)\\s*:\\s*vec3u\\s*\\)\\s*\\{([^{}]*(?:\\{[^{}]*\\}[^{}]*)*)\\}`,
    'g',
  );
  for (const m of code.matchAll(re)) {
    const g = m[m.length - 2],
      body = m[m.length - 1].replace(/\/\/[^\n]*/g, '').trim();
    const r = new RegExp(
      `^let\\s+(\\w+)\\s*=\\s*textureDimensions\\((\\w+)\\);\\s*if\\s*\\(\\s*${g}\\.x\\s*>=\\s*\\1\\.x\\s*\\|\\|\\s*${g}\\.y\\s*>=\\s*\\1\\.y\\s*\\)\\s*\\{\\s*return;\\s*\\}\\s*if\\s*\\(\\s*textureLoad\\((\\w+),\\s*vec2i\\(${g}\\.xy\\),\\s*0\\)\\.x\\s*<\\s*1e8\\s*(?:&&[^{};]*)?\\)\\s*\\{\\s*return;\\s*\\}([^]*?)textureStore\\(\\s*\\2\\s*,\\s*${g}\\.xy\\s*,([^]*)\\);$`,
    ).exec(body);
    if (!r) continue;
    const [, , out, dep, mid, val] = r;
    if (/[{}]|\breturn\b|\bdiscard\b|textureStore/.test(mid) || /[{};]/.test(val)) continue;
    const rest = code.replace(/\/\/[^\n]*/g, '');
    const uses = (n) => (rest.match(new RegExp(`\\b${n}\\b`, 'g')) || []).length;
    if (uses(out) !== 3 || uses(dep) !== 2) continue;
    if ((rest.match(/textureStore/g) || []).length !== 1 || /read_write/.test(rest)) continue;
    const bind = (n, t) => {
      const b = new RegExp(`@group\\(0\\)\\s*@binding\\((\\d+)\\)\\s*var\\s+${n}\\s*:\\s*${t}`).exec(rest);
      return b ? +b[1] : -1;
    };
    const o = bind(out, 'texture_storage_2d<\\s*rgba16float\\s*,\\s*write\\s*>'),
      d = bind(dep, 'texture_2d<f32>');
    if (o < 0 || d < 0) continue;
    return { out: o, dep: d, x: +m[1], y: +m[2] };
  }
  return null;
}

if (
  !D.on &&
  typeof GPUDevice !== 'undefined' &&
  G.__cfg?.perfConfig?.lockGeo !== false &&
  G.__cfg?.perfConfig?.lockGeo?.sky !== false
)
  try {
    const P = GPUDevice.prototype,
      mk = P.createShaderModule,
      pa = P.createComputePipelineAsync,
      ps = P.createComputePipeline,
      cg = P.createBindGroup;
    P.createShaderModule = function (d) {
      const m = mk.call(this, d);
      if (d && typeof d.code === 'string' && d.code.includes('1e8') && d.code.includes('textureStore'))
        D.mods.set(m, d.code);
      return m;
    };
    const about = (d) => {
      const c = d?.compute,
        code = c && D.mods.get(c.module);
      if (!code) return null;
      try {
        return skyWriter(code, c.entryPoint);
      } catch {
        return null;
      }
    };
    P.createComputePipelineAsync = function (d) {
      const r = pa.call(this, d),
        k = about(d);
      if (k) {
        know(k);
        r.then(
          (p) => D.pipes.set(p, k),
          () => {},
        );
      }
      return r;
    };
    P.createComputePipeline = function (d) {
      const p = ps.call(this, d),
        k = about(d);
      if (k) {
        know(k);
        D.pipes.set(p, k);
      }
      return p;
    };
    P.createBindGroup = function (d) {
      const g = cg.call(this, d);
      if (D.any && d?.entries)
        try {
          let v = null,
            n = 0;
          for (const e of d.entries) {
            const r = e?.resource;
            if (r && D.binds.has(e.binding) && typeof GPUTextureView !== 'undefined' && r instanceof GPUTextureView) {
              (v ||= {})[e.binding] = r;
              n++;
            }
          }
          if (n >= 2) D.groups.set(g, v);
        } catch {}
      return g;
    };
    D.on = true;
  } catch {
    D.on = false;
  }

function state(config) {
  const pc = { ...(config?.perfConfig || {}), ...(G.__cfg?.perfConfig || {}) },
    o = pc.lockGeo;
  if (o === false || o === 'off' || pc.lean === false || G.__recordPipes || G.__lightBake) {
    G.__lockGeo = { on: false, off: true, active: [] };
    return null;
  }
  const opt = o && typeof o === 'object' ? o : {};
  const st = (G.__lockGeo = {
    on: true,
    active: [],
    skip: { cull: false, sky: false, taa: false, bloom: false },
    cull: { on: false, active: false, state: 'not installed' },
    sky: { on: false, active: false, skipped: 0, filled: 0 },
    taa: { on: false, active: false },
    bloom: { on: false, active: false },
  });
  for (const k of ['cull', 'sky', 'taa', 'bloom'])
    if (opt[k] === false) {
      st.skip[k] = true;
      st[k].state = 'off by setting';
    }
  Object.defineProperty(st, 'opt', { value: opt });
  return st;
}
const cur = () => (G.__lockGeo && !G.__lockGeo.off ? G.__lockGeo : null);
const warn = (k, e) => {
  const st = cur();
  if (st) st[k] = { on: false, active: false, state: 'failed: ' + String(e?.message || e).slice(0, 160) };
  console.warn(`lock geo: ${k} off: ` + String(e?.message || e).slice(0, 200));
};

//
/*                         */
export function meshCull(M, config) {
  const st = cur() || state(config);
  if (!st || st.skip.cull) return null;
  try {
    const c = createCull(M, st, typeof st.opt.cull === 'object' ? st.opt.cull : {});
    D.cull = c;
    return c;
  } catch (e) {
    warn('cull', e);
    return null;
  }
}

//
//
const F = {
  enc: null,
  st: null,
  armed: false,
  held: false,
  fill: null,
  a: null,
  b: null,
  c: null,
  d: null,
  hdr: null,
  depth: null,
  w: 0,
  h: 0,
};
/*
 */
export function deferFill(enc, fill, a, b, c, d) {
  if (!F.armed || F.enc !== enc || F.held) return false;
  F.held = true;
  F.fill = fill;
  F.a = a;
  F.b = b;
  F.c = c;
  F.d = d;
  return true;
}
const release = () => {
  F.enc = F.fill = F.a = F.b = F.c = F.d = null;
  F.held = F.armed = false;
};

//
const COPIES = [
  'copyTextureToTexture',
  'copyBufferToBuffer',
  'clearBuffer',
  'copyBufferToTexture',
  'copyTextureToBuffer',
  'resolveQuerySet',
];
const GP = { real: null, pipe: null, grp: null, n: 0, k: [], a: [], b: [], c: [], desc: undefined };
const GF = { enc: null, c0: null, r0: null, f0: null, own0: false, own1: false, own2: false, live: false };
const hold = (k, a, b, c) => {
  const i = GP.n++;
  GP.k[i] = k;
  GP.a[i] = a;
  GP.b[i] = b;
  GP.c[i] = c;
};
function settle(skip) {
  if (!GF.live) return;
  GF.live = false;
  const s = F.st.sky;
  s.active = skip;
  if (skip) {
    s.skipped++;
    return;
  }
  s.filled++;
  //
  const w = G[Symbol.for('of.locklight')]?.watch,
    late = !!w && w.enc2 === F.enc && w.sky === false;
  if (late) w.sky = true;
  try {
    F.fill(F.enc, F.a, F.b, F.c, F.d);
  } finally {
    if (late) w.sky = false;
  }
}
function openPass(skip) {
  if (GP.real) return GP.real;
  settle(skip);
  const r = (GP.real = GF.c0.call(F.enc, GP.desc));
  for (let i = 0; i < GP.n; i++) {
    if (GP.k[i] === 0) r.setPipeline(GP.a[i]);
    else if (GP.c[i] !== undefined) r.setBindGroup(GP.a[i], GP.b[i], GP.c[i]);
    else r.setBindGroup(GP.a[i], GP.b[i]);
    GP.a[i] = GP.b[i] = GP.c[i] = undefined;
  }
  GP.n = 0;
  return r;
}
const PASS0 = {
  setPipeline(p) {
    if (GP.real) return GP.real.setPipeline(p);
    GP.pipe = p;
    hold(0, p, undefined, undefined);
  },
  setBindGroup(i, g, o, s, l) {
    if (arguments.length > 3) return openPass(false).setBindGroup(i, g, o, s, l);
    if (GP.real) return o !== undefined ? GP.real.setBindGroup(i, g, o) : GP.real.setBindGroup(i, g);
    if (i === 0) GP.grp = g;
    hold(1, i, g, o);
  },
  dispatchWorkgroups(x, y = 1, z = 1) {
    if (!GP.real) {
      const k = GP.pipe && D.pipes.get(GP.pipe),
        v = k && GP.grp && D.groups.get(GP.grp);
      openPass(!!v && v[k.out] === F.hdr && v[k.dep] === F.depth && x * k.x >= F.w && y * k.y >= F.h);
    }
    return GP.real.dispatchWorkgroups(x, y, z);
  },
  end() {
    return openPass(false).end();
  },
};
for (const n of ['dispatchWorkgroupsIndirect', 'pushDebugGroup', 'popDebugGroup', 'insertDebugMarker', 'setImmediates'])
  PASS0[n] = (...a) => openPass(false)[n](...a);
const NAMES = Object.keys(PASS0),
  PASS = { label: '', ...PASS0 };
function gRender(d) {
  settle(false);
  return GF.r0.call(GF.enc, d);
}
function gFinish(d) {
  settle(false);
  return GF.f0.call(GF.enc, d);
}
function gCompute(d) {
  if (!GF.live) return GF.c0.call(GF.enc, d);
  if (d?.timestampWrites || GP.desc !== null) {
    settle(false);
    return GF.c0.call(GF.enc, d);
  }
  GP.real = GP.pipe = GP.grp = null;
  GP.n = 0;
  GP.desc = d;
  PASS.label = d?.label || '';
  for (let i = 0; i < NAMES.length; i++) PASS[NAMES[i]] = PASS0[NAMES[i]];
  return PASS;
}
const gCopy = {};
function guard() {
  const enc = (GF.enc = F.enc);
  GF.live = true;
  GP.desc = null;
  GP.real = null;
  GF.c0 = enc.beginComputePass;
  GF.r0 = enc.beginRenderPass;
  GF.f0 = enc.finish;
  GF.own0 = Object.hasOwn(enc, 'beginComputePass');
  GF.own1 = Object.hasOwn(enc, 'beginRenderPass');
  GF.own2 = Object.hasOwn(enc, 'finish');
  enc.beginRenderPass = gRender;
  enc.beginComputePass = gCompute;
  enc.finish = gFinish;
  for (let i = 0; i < COPIES.length; i++) {
    const n = COPIES[i],
      o = enc[n];
    if (typeof o === 'function')
      enc[n] = gCopy[n] ||= function (...a) {
        settle(false);
        return o.apply(this, a);
      };
  }
}
const back = (enc, n, mine, own, o) => {
  if (enc[n] !== mine) return;
  if (own) enc[n] = o;
  else delete enc[n];
};
function unguard() {
  settle(false);
  const enc = GF.enc;
  back(enc, 'beginComputePass', gCompute, GF.own0, GF.c0);
  back(enc, 'beginRenderPass', gRender, GF.own1, GF.r0);
  back(enc, 'finish', gFinish, GF.own2, GF.f0);
  for (let i = 0; i < COPIES.length; i++) if (enc[COPIES[i]] === gCopy[COPIES[i]]) delete enc[COPIES[i]];
  GP.real = GP.pipe = GP.grp = GP.desc = null;
}

//
/*                                                                                                                  */
export function sharedTaa(code, N = 8, M = 16) {
  const head = '@compute @workgroup_size(8, 8) fn taa(@builtin(global_invocation_id) g: vec3u) {';
  const a = code.indexOf(head);
  if (a < 0 || code.indexOf('@compute', a + 1) >= 0) return null;
  const b = code.indexOf('  let uv = (vec2f(g.xy) + 0.5) * F.res.zw;', a);
  if (b < 0) return null;
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  if (norm(code.slice(a + head.length, b)) !== norm(TAA_LOOP)) return null;
  const rest = code.slice(b);
  if (
    /\blg_\w+/.test(code) ||
    /\b(dmin|jp|k0|wx|wy|ax|ay|o0)\b/.test(rest) ||
    /\b(acc|wacc|m1|m2|c0|dp)\s*[-+*/]?=[^=]/.test(rest)
  )
    return null;
  const SW = N + 2,
    n = SW * (M + 2);
  const L = `  var lg_n = vec2i(1);
  for (var lg_y = 0; lg_y < 3; lg_y++) { for (var lg_x = 0; lg_x < 3; lg_x++) {
    let c = lg_c[k0 + u32(lg_y * ${SW} + lg_x)]; acc += c.rgb * (wx[lg_x] * wy[lg_y]); let y = ycc(c.rgb); m1 += y; m2 += y * y;
    if (c.w < dmin) { dmin = c.w; lg_n = vec2i(lg_x, lg_y); }
  } }
  dp = clamp(pix + lg_n - 1, vec2i(0), mx);
`;
  return (
    code.slice(0, a) +
    `var<workgroup> lg_c: array<vec4f, ${n}>;
@compute @workgroup_size(${N}, ${M}) fn taa(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_id) lg_l: vec3u, @builtin(local_invocation_index) lg_i: u32, @builtin(workgroup_id) lg_w: vec3u) {
  let mx = vec2i(F.res.xy) - 1; let o0 = vec2i(lg_w.xy) * vec2i(${N}, ${M}) - 1;
  for (var k = lg_i; k < ${n}u; k += ${N * M}u) { let q = clamp(o0 + vec2i(i32(k % ${SW}u), i32(k / ${SW}u)), vec2i(0), mx); lg_c[k] = vec4f(tm(clamp(textureLoad(cur, q, 0).rgb, vec3f(0), vec3f(4000))), textureLoad(gD, q, 0).x); }
  workgroupBarrier();
  if (f32(g.x) >= F.res.x || f32(g.y) >= F.res.y) { return; }
  let pix = vec2i(g.xy);
  var m1 = vec3f(0); var m2 = vec3f(0); var acc = vec3f(0);
  var dmin = 2e9; var dp = pix;
  let jp = vec2f(F.jit.x, -F.jit.y) * 0.5 * F.res.xy;
  let ax = vec3f(-1, 0, 1) - jp.x; let ay = vec3f(-1, 0, 1) - jp.y; let wx = exp(-2.3 * ax * ax); let wy = exp(-2.3 * ay * ay);
  let wacc = (wx.x + wx.y + wx.z) * (wy.x + wy.y + wy.z);
  let k0 = lg_l.y * ${SW}u + lg_l.x;
${L}  let c0 = lg_c[k0 + ${SW + 1}u].rgb;
` +
    rest
  );
}
const TAA_LOOP = `if (f32(g.x) >= F.res.x || f32(g.y) >= F.res.y) { return; }
  let pix = vec2i(g.xy); let mx = vec2i(F.res.xy) - 1;
  var m1 = vec3f(0); var m2 = vec3f(0); var c0 = vec3f(0); var acc = vec3f(0); var wacc = 0.0;
  var dmin = 2e9; var dp = pix;
  let jp = vec2f(F.jit.x, -F.jit.y) * 0.5 * F.res.xy;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let q = clamp(pix + vec2i(i, j), vec2i(0), mx);
    let c = tm(clamp(textureLoad(cur, q, 0).rgb, vec3f(0), vec3f(4000)));
    if (i == 0 && j == 0) { c0 = c; }
    let dd = vec2f(f32(i), f32(j)) - jp; let w = exp(-2.3 * dot(dd, dd)); acc += c * w; wacc += w;
    let y = ycc(c); m1 += y; m2 += y * y;
    let d = textureLoad(gD, q, 0).x; if (d < dmin) { dmin = d; dp = q; }
  } }`;

/*                                                         */
export function bloomPair(code) {
  const decl = '@group(0) @binding(3) var add_: texture_2d<f32>;',
    up = code.indexOf('@compute @workgroup_size(8, 8) fn up(');
  if (
    !code.includes(decl) ||
    up < 0 ||
    !code.includes('@compute @workgroup_size(8, 8) fn down(') ||
    code.includes('@compute', up + 1)
  )
    return null;
  const down = code.slice(0, up).replace(decl, '');
  return /\badd_\b/.test(down) ? null : { down, up: code };
}

const report = (st) => {
  const a = [];
  for (const k of ['cull', 'sky', 'taa', 'bloom']) if (st[k].on) a.push(k);
  st.active = a;
};
const PASS_DESC = { label: 'lg post' };

/** Called once by lib/renderer.js. */
export function createLockGeo(config) {
  D.cull?.dispose?.();
  const st = state(config);
  D.cull = null;
  release();
  if (!st) return null;
  let K = null,
    B = null,
    R = null,
    PP = null,
    device = null,
    busy = false,
    guarding = false,
    job = null,
    after0,
    E = null;
  const TN = 8,
    TM = 16;
  const comp = (code, entry) =>
    device.createComputePipelineAsync({
      label: 'lg ' + entry,
      layout: 'auto',
      compute: { module: device.createShaderModule({ code, label: 'lg ' + entry }), entryPoint: entry },
    });
  const list = (p, l) =>
    device.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: l.map((r, binding) => ({
        binding,
        resource: r instanceof GPUBuffer ? { buffer: r } : r instanceof GPUTexture ? r.createView() : r,
      })),
    });
  const bloom = (c, i) => {
    c.setPipeline(B.down);
    const g = B.g[i];
    for (let k = 0; k < g.length; k++) {
      c.setBindGroup(0, g[k][0]);
      c.dispatchWorkgroups(g[k][1], g[k][2]);
    }
    c.setPipeline(B.up);
    for (let k = 0; k < B.u.length; k++) {
      const u = B.u[k];
      c.setBindGroup(0, u[0]);
      c.dispatchWorkgroups(u[1], u[2]);
    }
  };
  const close = () => {
    guarding = false;
    unguard();
    release();
  };
  const api = {
    st,
    posing: false,
    /*                                                                                   */
    post(dev, pipesP, { TAA, BLOOM }) {
      device = dev;
      let t = null,
        b = null;
      try {
        t = !st.skip.taa && sharedTaa(TAA, TN, TM);
        b = !st.skip.bloom && bloomPair(BLOOM);
      } catch (e) {
        warn('taa', e);
      }
      const safe = (k, f) => {
        try {
          return f().catch((e) => (warn(k, e), null));
        } catch (e) {
          warn(k, e);
          return null;
        }
      };
      const tp = t ? safe('taa', () => comp(t, 'taa')) : null;
      const bp = b ? safe('bloom', () => Promise.all([comp(b.down, 'down'), comp(b.up, 'up')])) : null;
      if (!t && !st.skip.taa) st.taa.state = 'source changed';
      if (!b && !st.skip.bloom) st.bloom.state = 'source changed';
      return pipesP.then(async (pp) => {
        const [k, q] = await Promise.all([tp, bp]);
        if (k) K = { pipe: k, g: null };
        if (q) B = { down: q[0], up: q[1], g: null };
        PP = pp;
        return pp;
      });
    },
    resize(r, pp, { hist, dn, upt, linS, frame }) {
      R = r;
      PP = pp;
      busy = false;
      GF.live = guarding = false;
      release();
      if (K)
        try {
          K.g = [0, 1].map((i) =>
            list(K.pipe, [frame, r.T.views.hdr, hist[i], r.T.views.depth, r.T.views.motion, linS, hist[1 - i]]),
          );
          K.x = Math.ceil(r.w / TN);
          K.y = Math.ceil(r.h / TM);
          st.taa = { on: true, active: false };
        } catch (e) {
          K = null;
          warn('taa', e);
        }
      if (B)
        try {
          if (dn.length !== 6 || upt.length !== 5 || r.d.length !== 5 || r.u.length !== 5)
            throw new Error('bloom chain changed');
          const n = (t) => [Math.ceil(t.width / 8), Math.ceil(t.height / 8)];
          B.g = [0, 1].map((i) => dn.map((t, k) => [list(B.down, [k ? dn[k - 1] : hist[1 - i], linS, t]), ...n(t)]));
          B.u = [4, 3, 2, 1, 0].map((i) => [
            list(B.up, [i === 4 ? dn[5] : upt[i + 1], linS, upt[i], dn[i]]),
            ...n(upt[i]),
          ]);
          st.bloom = { on: true, active: false };
        } catch (e) {
          B = null;
          warn('bloom', e);
        }
      report(st);
    },
    /*                                           */
    step(enc, p, g) {
      if (guarding) close();
      if (!R) return false;
      if (p === PP.taa) {
        busy = false;
        const i = g === R.taa[0] ? 0 : g === R.taa[1] ? 1 : -1;
        const t = i >= 0 && !!K?.g && st.on && !st.skip.taa,
          b = i >= 0 && !!B?.g && st.on && !st.skip.bloom;
        st.taa.active = t;
        st.bloom.active = b;
        if (!t) return false;
        const c = enc.beginComputePass(PASS_DESC);
        c.setPipeline(K.pipe);
        c.setBindGroup(0, K.g[i]);
        c.dispatchWorkgroups(K.x, K.y);
        if (b) {
          bloom(c, i);
          busy = true;
        }
        c.end();
        return true;
      }
      if (p !== PP.down && p !== PP.up) return false;
      if (busy) return true;
      if (st.bloom.active) {
        const i = g === R.d0[0] ? 0 : g === R.d0[1] ? 1 : -1;
        if (i >= 0) {
          const c = enc.beginComputePass(PASS_DESC);
          bloom(c, i);
          c.end();
          busy = true;
          return true;
        }
      }
      return false;
    },
    /*                                                                                       */
    sky(sky, sf, enc, ok) {
      if (guarding) {
        GF.live = false;
        close();
      }
      release();
      st.sky.active = false;
      if (!ok || !D.any || !st.on || st.skip.sky || !R) return sky.render(sf);
      F.enc = enc;
      F.st = st;
      F.armed = true;
      F.hdr = R.T.views.hdr;
      F.depth = R.T.views.depth;
      F.w = R.w;
      F.h = R.h;
      let r;
      try {
        r = sky.render(sf);
      } finally {
        F.armed = false;
      }
      if (!F.held) {
        release();
        return r;
      }
      if (!st.sky.on) {
        st.sky.on = true;
        report(st);
      }
      //
      guard();
      guarding = true;
      return r;
    },
    /*                                                                                                    */
    start(e) {
      E = e;
      job = null;
    },
    ready(after) {
      const c = D.cull;
      if (!c || !E) return after;
      if (job && (after0 === after || job === after)) return job;
      after0 = after;
      const e = E;
      return (job = Promise.resolve(after)
        .catch(() => {})
        .then(async () => {
          if (E !== e || c.fits(e.w, e.h)) return;
          try {
            await c.build({
              ...e,
              pose: (t, cam) => {
                api.posing = true;
                try {
                  e.render(t, cam)?.catch?.(noop);
                } finally {
                  api.posing = false;
                }
              },
            });
          } catch (x) {
            warn('cull', x);
          } finally {
            api.posing = false;
            e.done();
            report(st);
          }
        }));
    },
    posed(f) {
      const c = D.cull;
      if (c?.enc) c.sample(c.enc, f);
      return {};
    },
  };
  return api;
}
const noop = () => {};
