const PARTS = 'parts/';
const WAIT = 'Loading the full stall…',
  BUILD = 'Building the full stall…';
const GENERIC = ['wireframe', 'clay', 'normals', 'depth', 'parts', 'overdraw'];

function engine(ctx) {
  const c = ctx.ctrl,
    S = c && c.world,
    R = c && c.R,
    host = R && R.host;
  if (!S || !host || !host.d || !host.RT || !host.RT.tex) return null;
  const T = host.RT.tex;
  if (!T.dep || !T.col || T.dep.format !== 'depth32float' || !(T.col.usage & 1) || !(T.dep.usage & 4)) return null;
  const px = S.passCtx;
  if (!px || !Array.isArray(px.passes)) return null;
  const plates = (S.speed && S.speed.plates) || null;
  return { c, S, R, host, d: host.d, px, plates };
}

function ready(ctx) {
  try {
    return !!engine(ctx);
  } catch {
    return false;
  }
}

function close(code, i) {
  let n = 0;
  for (let k = i; k < code.length; k++) {
    const ch = code.charCodeAt(k);
    if (ch === 47 && code.charCodeAt(k + 1) === 47) {
      k = code.indexOf('\n', k);
      if (k < 0) return -1;
      continue;
    }
    if (ch === 123) n++;
    else if (ch === 125 && --n === 0) return k;
  }
  return -1;
}
function entry(code) {
  const m = /@fragment\s+fn\s+fs\s*\(/.exec(code);
  if (!m) throw new Error('no fragment entry');
  const a = code.indexOf('{', m.index);
  if (a < 0 || !/->\s*@location\(0u?\)\s*vec4f\s*$/.test(code.slice(m.index, a))) throw new Error('fragment signature');
  const b = close(code, a);
  if (b < 0) throw new Error('fragment body');
  return { head: code.slice(0, a + 1), body: code.slice(a + 1, b), tail: code.slice(b) };
}
function split(b, re) {
  const m = re.exec(b);
  if (!m) throw new Error('missing ' + re.source.slice(0, 40));
  return [b.slice(0, m.index), b.slice(m.index)];
}
const ret = (x) => `\nreturn vec4f(${x}, 7.0);\n`;

const kinds = new WeakMap();
function kind(r) {
  let k = kinds.get(r);
  if (k !== undefined) return k;
  k = '';
  const vs = r.vs || '',
    fs = r.fs || '';
  if (r.zfmt && /^greater/.test(r.zcmp || '')) {
    const frag = r.fsEntry === 'fs' && r.targets && r.targets.length === 1 && r.targets[0] && !r.blend;
    if (/fn\s+xf\s*\(/.test(vs) && /\bwok\s*:\s*array<vec4f/.test(vs)) {
      if (frag && /fn\s+wokVis\s*\(/.test(fs) && /fn\s+ambient\s*\(/.test(fs)) k = 'kitchen';
      else if (!r.fs && r.zwrite) k = 'kitchenZ';
    } else if (/const\s+GW\b/.test(vs) && /\bVB\s*:\s*array<u32>/.test(vs) && /caps\s*:\s*array<vec4f/.test(vs)) {
      if (frag && /fn\s+occVis\s*\(/.test(fs) && /var\s+acc\s*:\s*Acc\s*;/.test(fs)) k = 'stall';
      else if (!r.fs && r.zwrite) k = 'stallZ';
      else if (r.targets && r.targets[0] && r.targets[0].format === 'r32uint') k = 'stallZ';
    }
  }
  kinds.set(r, k);
  return k;
}

const GRAY = 'vec3f(0.3)';
function facing(pre) {
  if (!/let\s+v\s*=\s*normalize\(/.test(pre)) throw new Error('no view vector');
  return ret('select(n, -n, dot(n, v) < 0.0) * 0.5 + 0.5');
}

function kitchenCode(code, mode) {
  const E = entry(code);
  const [pre, post] = split(E.body, /var\s+col\s*=\s*vec3f\(0(?:\.0)?\)\s*;\s*var\s+spec/);
  const gi = /var\s+gkDif\b/.test(pre);
  const wrap = (b) => E.head + pre + b + E.tail;
  if (mode === 'albedo')
    return wrap(
      ret(
        `clamp(${gi ? 'select(s.alb * (1.0 - s.metal), gkDif, food)' : 's.alb * (1.0 - s.metal)'} + s.f0 * s.metal, vec3f(0), vec3f(1))`,
      ),
    );
  if (mode === 'normals') return wrap(facing(pre));
  let [b] = split(post, /col\s*=\s*\(col\s*\+\s*min\(spec[^;]*u\.amb2\.w/);
  if (mode === 'lighting') {
    if (!gi || !/var\s+gkDeep\b/.test(pre) || !/var\s+gkTau\b/.test(pre)) throw new Error('kitchen light');
    b = b.replace(/gkD\s*\*=\s*select\(1\.0,\s*gkU\[0\]\.x,\s*food\);/, '');
    return wrap(
      `gkDif = ${GRAY}; gkDeep = ${GRAY}; gkTau = vec3f(0); dif = ${GRAY}; s.trans = vec3f(0);\n` +
        b +
        ret('col * u.amb2.w'),
    );
  }
  if (mode === 'reflections') {
    if (!/let\s+grS\s*=/.test(b)) throw new Error('kitchen reflections');
    return wrap(b + ret('min(spec + wspec, vec3f(60)) * u.amb2.w + min(grS, vec3f(60)) * grU.q.w'));
  }
  throw new Error(mode);
}

function stallCode(code, mode) {
  const E = entry(code);
  const [pre, post] = split(E.body, /var\s+acc\s*:\s*Acc\s*;/);
  const wrap = (b) => E.head + pre + b + E.tail;
  if (mode === 'albedo') return wrap(ret('clamp(s.alb * mix(1.0, cav, 0.7) + s.f0 * s.metal, vec3f(0), vec3f(1))'));
  if (mode === 'normals') return wrap(facing(pre));
  const [b] = split(post, /var\s+col\s*=\s*\(acc\.d/);
  if (mode === 'lighting') {
    const lit = b.replace(/if\s*\(\s*isGlass\s*&&\s*u\.k8\.z\s*>\s*0\.0\s*&&\s*u\.k3\.z\s*<\s*0\.5\s*\)/, 'if (false)');
    return wrap(
      `s.alb = ${GRAY}; s.metal = 0.0; s.trans = 0.0; s.sheen = 0.0; s.coat = 0.0;\n` + lit + ret('acc.d * u.k0.x'),
    );
  }
  if (mode === 'reflections') return wrap(b + ret('min(acc.s, vec3f(40)) * u.k0.x'));
  throw new Error(mode);
}

const patchFor = (r, mode) => {
  const k = kind(r);
  if (k !== 'kitchen' && k !== 'stall') return null;
  if (r.desc.layout === 'auto' || r.targets[0].writeMask === 0) return null;
  return k === 'kitchen' ? kitchenCode(r.fs, mode) : stallCode(r.fs, mode);
};

const VIEW = `fn toView(n: vec3f) -> vec3f { let m = normalize(n + vec3f(1e-6)); return vec3f(dot(u[1].xyz, m), dot(u[2].xyz, m), -dot(u[3].xyz, m)) * 0.5 + 0.5; }
fn back(uv: vec2f) -> vec3f { return mix(vec3f(0.105, 0.11, 0.12), vec3f(0.06, 0.062, 0.068), uv.y); }
`;
const SURF = `
fn M(c: vec2i, l: i32) -> vec4f { let w = i32(b3[8].z); return unpack4x8unorm(b2[(l * i32(b3[8].w) + c.y) * w + c.x]); }
fn mapZ(c: vec4f) -> f32 { let q = floor(c.x * 255.0 + 0.5) + floor(c.y * 255.0 + 0.5) * 256.0; return select(-100.0, (exp2(q / 65535.0 * 11.0) - 1.0) / 20.0, q > 0.5); }
fn texel(c: vec2i, L: i32) -> vec3f {
  if (b3[9].x > 0.5) { return M(c, L + 2).rgb * 2.0 - 1.0; }
  let A = M(c, L).rgb; let B = M(c, L + 1).rgb;
  let f = B * B;
  return clamp(A * A + f * smoothstep(0.08, 0.2, dot(f, vec3f(0.2126, 0.7152, 0.0722))), vec3f(0), vec3f(1));
}
fn stored(uv: vec2f, z: f32) -> vec3f {
  let eye = b3[0]; let F = b3[1]; let Rt = b3[2]; let Up = b3[3];
  let me = b3[4]; let mf = b3[5]; let mr = b3[6]; let mu = b3[7];
  let nd0 = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0) - b3[8].xy;
  let p = eye.xyz + (F.xyz + Rt.xyz * (nd0.x * F.w * Rt.w) + Up.xyz * (nd0.y * F.w)) * z;
  let dim = b3[8].zw; let hi = vec2i(dim) - 1;
  let w = p - me.xyz; let mz = max(dot(w, mf.xyz), 0.05);
  let nd = vec2f(dot(w, mr.xyz) / (mf.w * dim.x / dim.y), dot(w, mu.xyz) / mf.w) / mz;
  let g = vec2f(nd.x * 0.5 + 0.5, 0.5 - nd.y * 0.5) * dim - 0.5;
  let b = vec2i(floor(g)); let fr = g - floor(g); let L = i32(me.w) * 4;
  let tol = 0.02 * mz + 0.01;
  var acc = vec3f(0); var ws = 0.0;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1); let c = clamp(b + o, vec2i(0), hi);
    let e = abs(mapZ(M(c, L + 3)) - mz);
    let w2 = select(1.0 - fr, fr, o == vec2i(1));
    let wt = (w2.x * w2.y + 0.01) * (1.0 - smoothstep(tol, tol * 2.0, e));
    acc += texel(c, L) * wt; ws += wt;
  }
  if (ws < 0.02) {
    let c0 = clamp(vec2i(g + 0.5), vec2i(0), hi); var best = c0; var be = 1e9;
    for (var r = 1; r <= 4; r++) { for (var k = 0; k < 8; k++) {
      let an = f32(k) * 0.785398 + f32(r) * 0.4;
      let c = clamp(c0 + vec2i(vec2f(cos(an), sin(an)) * f32(r * r)), vec2i(0), hi);
      let e = abs(mapZ(M(c, L + 3)) - mz) + f32(r) * 0.002 * mz;
      if (e < be) { be = e; best = c; } } }
    acc = texel(best, L); ws = 1.0;
  }
  let v = acc / ws;
  if (b3[9].x < 0.5) { return v; }
  return toView(select(v, -v, dot(v, p - eye.xyz) > 0.0));
}`;
const SURF_BODY = `if (abs(c0.a - 7.0) < 0.5) { o = c0.rgb; } else if (c1.x > 0.0 && b3[9].y > 0.5) { o = stored(uv, b3[0].w / c1.x); } else { o = vec3f(0.012); }`;
const SURF_N = `if (abs(c0.a - 7.0) < 0.5) { o = toView(c0.rgb * 2.0 - 1.0); } else if (c1.x > 0.0 && b3[9].y > 0.5) { o = stored(uv, b3[0].w / c1.x); } else { o = back(uv); }`;
const LIVE_N = `if (abs(c0.a - 7.0) < 0.5) { o = toView(c0.rgb * 2.0 - 1.0); } else { o = back(uv); }`;
const LIVE_BODY = `o = select(vec3f(0.012), select(c0.rgb, vec3f(0), c0.rgb != c0.rgb), abs(c0.a - 7.0) < 0.5);`;

const RANGE = `
@group(0) @binding(0) var tZ: texture_depth_2d;
@group(0) @binding(1) var<storage, read_write> R: array<f32, 4>;
var<workgroup> h: array<atomic<u32>, 64>;
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) i: u32) {
  if (i < 64u) { atomicStore(&h[i], 0u); }
  workgroupBarrier();
  let dim = vec2f(textureDimensions(tZ));
  for (var k = 0u; k < 16u; k++) {
    let j = i * 16u + k;
    let uv = (vec2f(f32(j % 64u), f32(j / 64u)) + 0.5) / 64.0;
    let z = textureLoad(tZ, vec2i(uv * dim), 0);
    if (z > 0.0) { let l = clamp((log2(0.05 / z) + 3.0) / 10.0, 0.0, 0.999); atomicAdd(&h[u32(l * 64.0)], 1u); }
  }
  workgroupBarrier();
  if (i == 0u) {
    var tot = 0u; for (var k = 0u; k < 64u; k++) { tot += atomicLoad(&h[k]); }
    var lo = 0.0; var hi = 6.0; var mid = 0.0; var run = 0u; var got = false; var half = false;
    for (var k = 0u; k < 64u; k++) {
      run += atomicLoad(&h[k]);
      let l = f32(k) / 64.0 * 10.0 - 3.0;
      if (!got && run > tot / 25u) { lo = l; got = true; }
      if (!half && run >= tot / 2u) { mid = l + 0.08; half = true; }
      if (run >= tot - tot / 12u) { hi = l + 0.16; break; }
    }
    lo = max(lo - 0.1, mid - 1.6); hi = clamp(hi + 0.3, lo + 1.2, max(mid + 3.0, lo + 1.2));
    R[0] = lo; R[1] = hi;
  }
}`;
const DEPTH_BODY = `if (c0.x > 0.0) { let t = clamp((log2(0.05 / c0.x) - b1[0]) / (b1[1] - b1[0]), 0.0, 1.0); o = vec3f(0.06 + 0.92 * (1.0 - t)); } else { o = vec3f(0); }`;

const st = (ctx) => ctx.state;

function set(ctx, o, k, v) {
  if (!o) return;
  const had = Object.prototype.hasOwnProperty.call(o, k),
    was = o[k];
  o[k] = v;
  st(ctx).undo.push(() => {
    if (had) o[k] = was;
    else delete o[k];
  });
}
function undo(ctx) {
  const U = st(ctx).undo || [];
  while (U.length)
    try {
      U.pop()();
    } catch (e) {
      ctx.log(e);
    }
  st(ctx).on = null;
}

function hold(ctx) {
  const { S } = st(ctx).E;
  const b = S.budget;
  if (b && typeof b.before === 'function') set(ctx, b, 'still', true);
}
function plain(ctx) {
  const V = st(ctx);
  if (V.SH && V.SH.cfg) set(ctx, V.SH.cfg, 'setShade', 0);
  const q = ctx.win.__shade;
  if (q && typeof q === 'object' && 'on' in q) set(ctx, q, 'on', false);
}
const canLive = (E) =>
  !!E.S.stall2 &&
  (!E.plates || typeof E.plates.toggle === 'function') &&
  (!E.S.stall2.needsFullLive || typeof E.S.stall2.ensureFullLive === 'function');

async function live(ctx) {
  const { S, plates } = st(ctx).E;
  if (S.stall2.needsFullLive && S.stall2.needsFullLive()) await S.stall2.ensureFullLive();
  if (S.stall2.needsFullLive && S.stall2.needsFullLive()) throw new Error('stall not loaded');
  if (plates) {
    plates.toggle(false);
    st(ctx).undo.push(() => plates.toggle(true));
  }
}

async function begin(ctx, id, needLive) {
  const V = st(ctx);
  undo(ctx);
  V.undo = [];
  V.E = engine(ctx);
  if (!V.E) throw new Error('unavailable');
  V.on = id;
  V.live = !!needLive;
  V.used = -1;
  V.got = false;
  V.onPlates = false;
  V.F = null;
  if (needLive) await live(ctx);
  hold(ctx);
}

async function surfaces(ctx) {
  const V = st(ctx);
  if (V.surfP) return V.surfP;
  V.surfP = (async () => {
    const core = await ctx.module(PARTS + 'gi/core.js');
    const D = await core.load(new URL(PARTS + 'gi/live/surf.bin', ctx.host.entry));
    const H = D.H,
      nl = H.shots.length * 4;
    if (!D.s || D.s.length !== H.w * H.h * nl * 4 || !H.shots.every((s) => s.cam && s.cam.length >= 13))
      throw new Error('surface maps');
    let px = D.s;
    if (H.planes) {
      const tot = px.length / 4,
        o = new Uint8Array(px.length),
        w = H.w;
      for (let c = 0; c < 4; c++) {
        let j = c * tot;
        for (let i = 0; i < tot; i += w) {
          let a = 0;
          for (let x = 0; x < w; x++, j++) {
            a = (a + px[j]) & 255;
            o[(i + x) * 4 + c] = a;
          }
        }
      }
      px = o;
    }
    const g = ctx.gpu(V.E.d);
    const t = g.buf(px.byteLength, 0x88);
    g.write(t, 0, px);
    V.surf = { shots: H.shots, w: H.w, h: H.h, tex: t, buf: g.buf(160, 0x88), u: new Float32Array(40) };
    return V.surf;
  })();
  return V.surfP;
}

function keepCopy(ctx, enc) {
  const V = st(ctx),
    src = V.E.host.RT.tex.col,
    g = ctx.gpu(V.E.d);
  if (!V.copy || V.copy.width !== src.width || V.copy.height !== src.height || V.copy.format !== src.format) {
    if (V.copy) g.N.GPUTexture.destroy.call(V.copy);
    V.copy = g.N.GPUDevice.createTexture.call(g.dev, { size: [src.width, src.height], format: src.format, usage: 6 });
    V.copyView = g.view(V.copy);
  }
  g.N.GPUCommandEncoder.copyTextureToTexture.call(enc, { texture: src }, { texture: V.copy }, [src.width, src.height]);
  V.got = true;
}

function afterPass(pass, enc, ctx) {
  const V = st(ctx),
    T = V.E.host.RT.tex;
  if (pass.colorTex[0] !== T.col || pass.depthTex !== T.dep) return;
  let mine = false;
  for (const r of pass.pipes) {
    const k = kind(r);
    if (k === 'kitchen' || k === 'stall') mine = true;
  }
  if (!mine && !pass.pipes.some((r) => r.fsEntry === 'fpan')) return;
  keepCopy(ctx, enc);
  const F = V.E.px.F;
  if (F) V.F = F;
}

function before(ctx) {
  const V = st(ctx);
  if (!ready(ctx)) throw new Error('unavailable');
  V.used = V.E.plates && V.E.plates.info ? V.E.plates.info.used : -1;
  V.got = false;
}

function shown(ctx, mode) {
  const V = st(ctx),
    T = V.E.host.RT.tex,
    F = V.F || V.E.px.F;
  const copy = V.copy ? { texture: V.copy, view: V.copyView } : { texture: T.col };
  const exposure =
    mode === 'albedo' ? 1.1 : mode === 'normals' ? 1 : ((F && F.exposure) || 2) * (mode === 'lighting' ? 0.8 : 1.6);
  const pl = V.E.plates;
  const nrm = mode === 'normals';
  if (nrm && !F) throw new Error('no camera');
  const params = nrm ? [...F.r, 0, ...F.u, 0, ...F.f, 0] : undefined;
  if (!V.live && pl && pl.info && pl.info.used !== V.used) V.onPlates = true;
  else if (V.got) V.onPlates = false;
  if (!V.onPlates || !V.surf || !F)
    return nrm
      ? { inputs: [copy], pre: VIEW, body: LIVE_N, params, exposure }
      : { inputs: [copy], body: LIVE_BODY, exposure };
  const S = V.surf,
    i = S.shots.findIndex((s) => s.name === (F.cam && F.cam.view));
  const c = i >= 0 ? S.shots[i].cam : [0, 0, 0, 1, 0, 0, -1, 1, 0, 0, 0, 1, 0],
    sh = F.shift || [0, 0];
  S.u.set([
    ...F.eye,
    F.near || 0.05,
    ...F.f,
    F.tanHalf,
    ...F.r,
    F.aspect,
    ...F.u,
    0,
    c[0],
    c[1],
    c[2],
    Math.max(i, 0),
    c[4],
    c[5],
    c[6],
    c[3],
    c[7],
    c[8],
    c[9],
    0,
    c[10],
    c[11],
    c[12],
    0,
    sh[0],
    sh[1],
    S.w,
    S.h,
    mode === 'normals' ? 1 : 0,
    i >= 0 ? 1 : 0,
    0,
    0,
  ]);
  ctx.gpu(V.E.d).write(S.buf, 0, S.u);
  return {
    inputs: [copy, { texture: T.dep }, { buffer: S.tex, type: 'u32' }, { buffer: S.buf, type: 'vec4f' }],
    pre: VIEW + SURF,
    body: nrm ? SURF_N : SURF_BODY,
    params,
    exposure,
  };
}

function shaded(ctx, mode) {
  if (!ready(ctx)) return false;
  let n = 0;
  for (const r of ctx.pipes()) if (!r.compute && kind(r) === 'kitchen' && patchFor(r, mode)) n++;
  return n > 0;
}

function waiting(ctx) {
  const k = ctx && ctx.ctrl && ctx.ctrl.world && ctx.ctrl.world.stall2;
  return k && k.needsFullLive && k.needsFullLive() ? WAIT : '';
}
const slow = { needsFree: true, wait: waiting };
const loading = {
  usual: 15,
  text(ctx) {
    const w = waiting(ctx);
    return w && ctx.ctrl.world.stall2.fastBoot === false ? BUILD : w;
  },
};

function mode(id, o) {
  const flat = id === 'albedo' || id === 'normals';
  return {
    id,
    when: ready,
    tonemap: id === 'albedo' ? 'srgb' : id === 'normals' ? 'none' : 'hdr',
    lazy: true,
    available(ctx) {
      if (!shaded(ctx, id)) return false;
      const E = engine(ctx),
        gi = E.S.gi;
      if (!flat) return canLive(E);
      if (E.plates && !(gi && gi.parts && gi.parts.live && !gi.parts.live.dead)) return false;
      return true;
    },
    async enter(ctx) {
      await begin(ctx, id, !flat);
      plain(ctx);
      if (flat && st(ctx).E.plates) await surfaces(ctx);
      for (const r of ctx.pipes()) if (!r.compute && kind(r) === 'stall') patchFor(r, id);
    },
    leave: undo,
    before,
    swap(code, r, stage) {
      return stage === 'fragment' ? patchFor(r, id) : null;
    },
    afterPass,
    show: (ctx) => shown(ctx, id),
    ...(flat ? {} : slow),
    ...o,
  };
}

async function rangeKit(ctx) {
  const V = st(ctx);
  if (V.range) return V.range;
  const g = ctx.gpu(V.E.d);
  const pipe = await g.N.GPUDevice.createComputePipelineAsync.call(g.dev, {
    layout: 'auto',
    compute: { module: g.mod(RANGE), entryPoint: 'main' },
  });
  V.range = { g, pipe, lay: g.N.GPUComputePipeline.getBindGroupLayout.call(pipe, 0), buf: g.buf(16, 0x88) };
  return V.range;
}
function depthShown(ctx) {
  const V = st(ctx),
    T = V.E.host.RT.tex,
    K = V.range,
    g = K.g,
    C = g.N.GPUComputePassEncoder;
  if (K.of !== T.dep) {
    K.of = T.dep;
    K.grp = g.group(K.lay, [
      { binding: 0, resource: g.view(T.dep) },
      { binding: 1, resource: { buffer: K.buf } },
    ]);
  }
  const e = g.enc(),
    p = g.N.GPUCommandEncoder.beginComputePass.call(e);
  C.setPipeline.call(p, K.pipe);
  C.setBindGroup.call(p, 0, K.grp);
  C.dispatchWorkgroups.call(p, 1);
  C.end.call(p);
  g.submit(e);
  return { inputs: [{ texture: T.dep }, { buffer: K.buf, type: 'f32' }], body: DEPTH_BODY };
}

let current = null;
const geometry = {
  off: GENERIC.slice(),
  needsFree: true,
  wait: waiting,
  reverseZ: true,
  overdrawAll: false,
  when: (ctx) => ready(ctx),
  async enter(ctx) {
    await begin(ctx, 'geometry', true);
    plain(ctx);
  },
  leave: undo,
  before(ctx) {
    if (st(ctx).on && !ready(ctx)) throw new Error('unavailable');
  },
  pass(p) {
    const E = current && st(current).E;
    if (!E || !E.host.RT || !E.host.RT.tex) return false;
    return p.depthTex === E.host.RT.tex.dep && (p.pipes || []).some((r) => /^(kitchen|stall)/.test(kind(r)));
  },
  draw(d) {
    const r = d.pipe,
      k = kind(r);
    if (k === 'kitchenZ' || k === 'stallZ') return true;
    return k === 'stall' && !!r.zwrite;
  },
  cutout(r) {
    return kind(r) === 'stall' ? undefined : false;
  },
};

export default {
  async init(ctx) {
    current = ctx;
    const V = st(ctx);
    V.undo = [];
    geometry.off = GENERIC.slice();
    V.E = engine(ctx);
    if (!V.E) return;
    try {
      V.SH = (await ctx.module('core/speed-host.js')).SH || null;
    } catch {
      V.SH = null;
    }
    if (canLive(V.E)) geometry.off = ['clay', 'normals', 'depth', 'parts'];
  },
  geometry,
  loading,
  modes: [
    mode('lighting'),
    mode('albedo'),
    mode('normals'),
    {
      id: 'depth',
      when: ready,
      available: (ctx) => ready(ctx),
      async enter(ctx) {
        await begin(ctx, 'depth', false);
        await rangeKit(ctx);
      },
      leave: undo,
      before,
      show: depthShown,
    },
    mode('reflections', { label: 'Reflections', about: 'Only the highlights and reflections on shiny surfaces' }),
  ],
};
