import { tex, shader, FULLSCREEN_VS } from '../../gpu.js';
import { drawWhole } from '../../perf/scene.js';
import { installLive } from './live.js';

export const MOVE = {
  radius: 1.1,
  height: 1.6,
  res: 256,
  strength: 1.0,
  reach: 0.25,
  grow: 1.25,
  thick: 0.04,
  direct: 0.0,
  plant: 0.35,
  sun: 1.3,
};

const kinds = new WeakMap();
function kindOf(o) {
  let k = kinds.get(o);
  if (k !== undefined) return k;
  k = o.pl.translucent ? 1 : 0;
  const P = o.geometry?.position;
  if ((o.skin || o.soft) && P) {
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9],
      st = 3 * Math.max(1, Math.floor(P.length / 6000));
    for (let i = 0; i < P.length; i += st)
      for (let c = 0; c < 3; c++) {
        lo[c] = Math.min(lo[c], P[i + c]);
        hi[c] = Math.max(hi[c], P[i + c]);
      }
    if (Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) > MOVE.plant) k = 2;
  }
  kinds.set(o, k);
  return k;
}
const DEPTH = 'depth16unorm';

const SLAB = /* wgsl */ `
@group(0) @binding(0) var lo: texture_depth_2d;
@group(0) @binding(1) var hi: texture_depth_2d;
@group(0) @binding(2) var<uniform> U: vec4f;
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let q = vec2i(i.pos.xy); let a = textureLoad(lo, q, 0); let b = textureLoad(hi, q, 0);
  if (a >= 0.9999 || b >= 0.9999) { return vec4f(0.0); }
  let y0 = a * U.x; let y1 = max((1.0 - b) * U.x, y0);
  return vec4f(U.y, y0 * U.y, y1 * U.y, 1.0);
}`;
const T = 32,
  B = 8,
  MAXP = 32;

const PROXY = /* wgsl */ `
@group(0) @binding(0) var slab: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> tiles: array<vec4f>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  var w = 0.0; var m = vec2f(0.0); var m2 = vec2f(0.0); var lo = 1e9; var hi = -1e9; var cnt = 0.0;
  for (var j = 0u; j < ${B}u; j++) { for (var i = 0u; i < ${B}u; i++) {
      let s = textureLoad(slab, g.xy * ${B}u + vec2u(i, j), 0);
      if (s.x <= 0.0) { continue; }
      let c = min(s.x, 1.0); let q = vec2f(g.xy * ${B}u + vec2u(i, j)) + 0.5;
      w += c; cnt += 1.0; m += q; m2 += q * q; lo = min(lo, s.y / s.x); hi = max(hi, s.z / s.x);
    } }
  let o = (g.y * ${T}u + g.x) * 2u;
  tiles[o] = vec4f(m, m2); tiles[o + 1u] = vec4f(cnt, w, lo, hi);
}`;

const HEADK = /* wgsl */ `
@group(0) @binding(0) var<storage, read> tiles: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> head: array<u32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.y * ${T}u + g.x; let me = tiles[i * 2u + 1u];
  var best = i; var bw = me.x;
  if (me.x > 0.0) {
    for (var k = 0; k < 9; k++) { let q = vec2i(g.xy) + vec2i(k % 3 - 1, k / 3 - 1);
      if (any(q < vec2i(0)) || any(q >= vec2i(${T}))) { continue; }
      let j = u32(q.y * ${T} + q.x); let t = tiles[j * 2u + 1u];
      if (t.x > 0.0 && t.z < me.w + 0.015 && t.w > me.z - 0.015 && (t.x > bw || (t.x == bw && j < best))) { bw = t.x; best = j; }
    }
  }
  head[i] = best;
}`;
const PACK = /* wgsl */ `
@group(0) @binding(0) var<storage, read> tiles: array<vec4f>;
@group(0) @binding(1) var<storage, read> head: array<u32>;
@group(0) @binding(2) var<storage, read_write> list: array<vec4f>;
@group(0) @binding(3) var<uniform> U: array<vec4f, 2>;
var<workgroup> flag: array<u32, ${T * T}>;
var<workgroup> part: array<u32, 64>;
@compute @workgroup_size(64) fn main(@builtin(local_invocation_index) li: u32) {
  var own = 0u;
  for (var q = 0u; q < 16u; q++) {
    let i = li * 16u + q; let h = select(0u, 1u, tiles[i * 2u + 1u].x > 0.0 && head[i] == i); flag[i] = h; own += h;
  }
  part[li] = own;
  workgroupBarrier();
  var n = 0u; for (var q = 0u; q < li; q++) { n += part[q]; }
  let W = U[0];
  if (own > 0u) {
    for (var q = 0u; q < 16u; q++) {
      let i = li * 16u + q; if (flag[i] == 0u) { continue; }
      let slot = n; n++;
      if (slot >= ${MAXP}u) { continue; }
      let c = vec2i(i32(i % ${T}u), i32(i / ${T}u));
      var M = vec4f(0.0); var S = vec4f(0.0, 0.0, 1e9, -1e9);
      for (var k = 0; k < 9; k++) { let p = c + vec2i(k % 3 - 1, k / 3 - 1);
        if (any(p < vec2i(0)) || any(p >= vec2i(${T}))) { continue; }
        let j = u32(p.y * ${T} + p.x); let t = tiles[j * 2u + 1u];
        if (t.x > 0.0 && head[j] == i) { M += tiles[j * 2u]; S = vec4f(S.xy + t.xy, min(S.z, t.z), max(S.w, t.w)); } }
      let mean = M.xy / S.x;
      let ext = max(sqrt(max(M.zw / S.x - mean * mean, vec2f(0.0)) + 0.08) * 2.0, vec2f(0.8)) * W.z;
      let fill = saturate(S.x * W.z * W.z / (3.14159 * ext.x * ext.y)) * (S.y / S.x) * step(1.5, S.x);
      list[1u + slot * 2u] = vec4f(W.x + mean.x * W.z, W.w + 0.5 * (S.z + S.w), W.y + mean.y * W.z, fill);
      list[2u + slot * 2u] = vec4f(ext.x, max(0.5 * (S.w - S.z), 0.003), ext.y, S.x);
    }
  }
  if (li == 0u) {
    var total = 0u; for (var q = 0u; q < 64u; q++) { total += part[q]; }
    list[0] = vec4f(f32(min(total, ${MAXP}u)), 0.0, 0.0, 0.0);
  }
}`;
const APPLY = /* wgsl */ `
struct MU { win: vec4f, cam: vec4f, right: vec4f, up: vec4f, fwd: vec4f, k: vec4f, k2: vec4f };
@group(0) @binding(0) var<uniform> U: MU;
@group(0) @binding(1) var col: texture_2d<f32>;
@group(0) @binding(2) var ind: texture_2d<f32>;
@group(0) @binding(3) var nrm: texture_2d<f32>;
@group(0) @binding(4) var<storage, read> list: array<vec4f>;
@group(0) @binding(5) var slab: texture_2d<f32>;
fn engMY(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let n = u32(list[0].x);
  if (n == 0u) { discard; }
  let q = vec2i(i.pos.xy); let I = textureLoad(ind, q, 0);
  let nd = i.uv * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  let p = U.cam.xyz + (U.fwd.xyz + U.right.xyz * (nd.x * U.right.w) + U.up.xyz * (nd.y * U.up.w)) * I.a;
  let reach = U.k.y;
  let y = p.y - U.win.w; let uv = (p.xz - U.win.xy) * U.win.z;
  if (any(uv < vec2f(-0.1)) || any(uv > vec2f(1.1)) || y < -reach || y > U.k.w + reach) { discard; }
  let N = normalize(textureLoad(nrm, q, 0).xyz * 2.0 - 1.0);
  var sum = 0.0; var top = 0.0;
  for (var k = 0u; k < ${MAXP}u; k++) {
    if (k >= n) { break; }
    let a = list[1u + k * 2u]; if (a.w <= 0.0) { continue; }
    let d = a.xyz - p; let l = length(d);
    if (l > reach) { continue; }
    let e = list[2u + k * 2u].xyz;
    let ex = vec3f(e.x, clamp(e.y, 0.006, U.k.z), e.z) * U.k2.w;
    let size = max(ex.x, max(ex.y, ex.z));
    let far = min(reach, size * 4.5 + 0.03);
    if (l > far) { continue; }
    let dir = d / max(l, 1e-4);
    let r2 = length(vec3f(ex.y * ex.z * dir.x, ex.x * ex.z * dir.y, ex.x * ex.y * dir.z));
    let s2 = min(r2 / max(l * l, 1e-6), 1.0);
    let nl = dot(N, dir);
    var f = max((s2 * s2 + s2 * nl) / (s2 + 1.0), 0.0);
    f *= mix(0.6, 1.3, saturate(dir.y * 0.5 + 0.5));
    let sheet = saturate((ex.x + ex.z) * 0.5 / max(ex.y, 1e-3) * 1.5 + 0.25);
    f *= a.w * sheet * (1.0 - smoothstep(far * 0.5, far, l));
    sum += f; top = max(top, f);
  }
  if (sum <= 0.0 && U.k2.y < 0.5) { discard; }
  var own = 0.0;
  let tc = vec2i(uv * ${MOVE.res}.0);
  for (var k = 0; k < 5; k++) {
    let o = array<vec2i, 5>(vec2i(0, 0), vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1))[k];
    let s = textureLoad(slab, clamp(tc + o, vec2i(0), vec2i(${MOVE.res - 1})), 0);
    if (s.x > 0.0) { let a = s.y / s.x; let b = s.z / s.x; own = max(own, step(a - 0.004, y) * step(y, b + 0.006)); }
  }
  let F = (top + 0.5 * (sum - top)) * U.k.x;
  let o = 0.8 * (1.0 - exp(-F * 1.25)) * (1.0 - own * U.k2.x);
  if (U.k2.y > 0.5) { return vec4f(vec3f(1.0 - o), 1.0); }
  let C = textureLoad(col, q, 0).rgb;
  let share = saturate(engMY(I.rgb) / max(engMY(C), 1e-5));
  return vec4f(vec3f(1.0 - o * mix(share, 1.0, U.k2.z)), 1.0);
}`;

const MUL = { color: { srcFactor: 'zero', dstFactor: 'src' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
async function pipe(d, code, blend, label) {
  const m = shader(d, FULLSCREEN_VS + code, label);
  return d.createRenderPipelineAsync({
    label,
    layout: 'auto',
    vertex: { module: m, entryPoint: 'vsFull' },
    fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba16float', blend }] },
  });
}

export function focusFor(acts, r, cam, t) {
  const f = [cam.target[0] - cam.position[0], cam.target[1] - cam.position[1], cam.target[2] - cam.position[2]],
    fl = Math.hypot(...f) || 1;
  let best = null,
    bs = 1e9;
  for (const a of acts) {
    const c = a.focus?.center;
    if (!c || t < a.start - 0.5 || t > a.end + 0.5) continue;
    const v = [c[0] - cam.position[0], c[1] - cam.position[1], c[2] - cam.position[2]],
      l = Math.hypot(...v) || 1;
    const ang = Math.acos(Math.max(-1, Math.min(1, (v[0] * f[0] + v[1] * f[1] + v[2] * f[2]) / (l * fl))));
    const rad = a.focus.radius || 0.6;
    if (l > 8 || ang > (cam.fovY || 1) * 0.9 + Math.atan(rad / l)) continue;
    if (l < bs) {
      bs = l;
      best = { c, rad };
    }
  }
  if (!best && r.dyn && r.dyn.radius < 2) best = { c: r.dyn.center, rad: r.dyn.radius };
  return best;
}

export async function setup(engine, r) {
  const k = +(engine.options.tune?.engMove ?? 1);
  if (!(k > 0) || !r.shadows) return;
  try {
    await install(engine, r, k);
  } catch (e) {
    r.engMove = null;
    console.warn('mover contact off:', e?.message || e);
  }
}

async function install(engine, r, gain) {
  const d = r.device,
    K = { ...MOVE, strength: MOVE.strength * gain };
  const cs = (code, label) =>
    d.createComputePipelineAsync({
      label,
      layout: 'auto',
      compute: { module: shader(d, code, label), entryPoint: 'main' },
    });
  const [pSlab, pProx, pPack, pHead, pApply] = await Promise.all([
    pipe(d, SLAB, undefined, 'engMSlab'),
    cs(PROXY, 'engMProxy'),
    cs(PACK, 'engMPack'),
    cs(HEADK, 'engMHead'),
    pipe(d, APPLY, MUL, 'engMApply'),
  ]);
  const RT = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    N = K.res;
  const mk = (n, f = DEPTH, o) => tex(d, n, n, f, RT, o);
  const lo = mk(N),
    hi = mk(N),
    sun = mk(1024, DEPTH, { label: 'eng-move-sun' }),
    slab = mk(N, 'rgba16float', { label: 'eng-move-slab' });
  const ub = (n) => d.createBuffer({ size: n, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const view = () => {
    const b = ub(80),
      a = new Float32Array(20);
    return {
      b,
      a,
      bg: d.createBindGroup({
        layout: r.shadows.passLayout,
        entries: [
          { binding: 0, resource: { buffer: b } },
          { binding: 1, resource: r.shadows.noDepth },
        ],
      }),
    };
  };
  const vLo = view(),
    vHi = view(),
    vSun = view();
  const loV = lo.createView(),
    hiV = hi.createView(),
    sunV = sun.createView();
  const grp = (p, res) =>
    d.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: res.map((x, binding) => ({ binding, resource: x instanceof GPUBuffer ? { buffer: x } : x })),
    });
  const uS = [ub(16)],
    gS = uS.map((u) => grp(pSlab, [loV, hiV, u]));
  const uA = ub(112),
    A = new Float32Array(28),
    slabV = slab.createView();
  const tiles = d.createBuffer({ size: T * T * 32, usage: GPUBufferUsage.STORAGE }),
    plist = d.createBuffer({ size: (3 + MAXP * 2) * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }),
    uP = ub(32);
  const cnt = d.createBuffer({ size: T * T * 4, usage: GPUBufferUsage.STORAGE });
  const gP = grp(pProx, [slabV, tiles]),
    gE = grp(pHead, [tiles, cnt]),
    gK = grp(pPack, [tiles, cnt, plist, uP]);
  const M = (r.engMove = { plist, K, live: false, sunU: [0, 0, 0, 0], debug: 0, cache: new Map() });
  r.setExt(52, sunV);
  if (+(engine.options.tune?.liveMove ?? 1) > 0) {
    try {
      M.cones = await installLive(engine, r, M, gain);
    } catch (e) {
      console.warn('live mover light off:', e?.message || e);
    }
  }
  const acts = () => (engine.acts || engine.sim?.acts || []).filter((a) => a && a.focus);
  let list = null;
  const takes = (o) =>
    o.dynShadow || (o.dynShadow === undefined && o.dynamic && !o.castShadow && o.layer === 'opaque' && kindOf(o) === 0);
  const casters = () =>
    r.objects.filter((o) => o.instCount > 0 && o.visible !== false && !o.pl.transparent && takes(o) && o.pl.shadowPipe);
  const place = (cam, t) => {
    M.live = false;
    M.cam = cam;
    if (M.off) return;
    const F = focusFor((list ||= acts()), r, cam, t);
    if (!F) return;
    const objs = casters().filter((o) => {
      const b = o.worldBounds;
      return (
        !b ||
        o.noCull ||
        b.radius > 20 ||
        Math.hypot(b.center[0] - F.c[0], b.center[1] - F.c[1], b.center[2] - F.c[2]) < b.radius + 2.5
      );
    });
    if (!objs.length) return;
    M.objs = objs;
    M.bodies = objs.filter((o) => kindOf(o) === 0);
    const R = Math.min(1.6, Math.max(K.radius, F.rad * 1.3)),
      tx = (2 * R) / N;
    const x0 = Math.round((F.c[0] - R) / tx) * tx,
      z0 = Math.round((F.c[2] - R) / tx) * tx,
      y0 = F.c[1] - K.height * 0.45,
      H = K.height;
    const s = 1 / R;
    vLo.a.set([s, 0, 0, 0, 0, 0, 1 / H, 0, 0, -s, 0, 0, -x0 * s - 1, z0 * s + 1, -y0 / H, 1]);
    vHi.a.set([s, 0, 0, 0, 0, 0, -1 / H, 0, 0, -s, 0, 0, -x0 * s - 1, z0 * s + 1, (y0 + H) / H, 1]);
    d.queue.writeBuffer(vLo.b, 0, vLo.a);
    d.queue.writeBuffer(vHi.b, 0, vHi.a);
    d.queue.writeBuffer(uS[0], 0, new Float32Array([H, 1, 0, 0]));
    M.win = [x0, z0, 1 / (2 * R), y0];
    d.queue.writeBuffer(uP, 0, new Float32Array([x0, z0, tx, y0, 0, 0, 0, 0]));
    M.tx = tx;
    M.R = R;
    M.c = F.c;
    const fit = r.shadows.fit;
    M.sunU = [0, 0, 0, 0];
    if (fit && K.sun > 0 && r.dyn.radius > Math.max(K.sun, R)) {
      const pr = (w) => w[0] * F.c[0] + w[1] * F.c[1] + w[2] * F.c[2] + w[3];
      const rs = Math.max(K.sun, R),
        st = (2 * rs) / 1024;
      const u0 = (Math.round((pr(fit.rowU) * fit.extU - rs) / st) * st) / fit.extU,
        v0 = (Math.round((pr(fit.rowV) * fit.extV - rs) / st) * st) / fit.extV;
      const su = fit.extU / (2 * rs),
        sv = fit.extV / (2 * rs),
        ox = (1 - 2 * u0) * su - 1,
        oy = 1 - (1 - 2 * v0) * sv;
      vSun.a.set(fit.M);
      for (let i = 0; i < 4; i++) {
        const q = i === 3 ? 1 : 0;
        vSun.a[i * 4] = fit.M[i * 4] * su + ox * q;
        vSun.a[i * 4 + 1] = fit.M[i * 4 + 1] * sv + oy * q;
      }
      d.queue.writeBuffer(vSun.b, 0, vSun.a);
      M.sunU = [u0, v0, su, st];
    }
    M.live = true;
  };
  const wf = r._writeFrame;
  r._writeFrame = function (cam, t) {
    if (!this._gsMain || !this.dyn) M.live = false;
    else place(cam, t);
    return wf.call(this, cam, t);
  };
  const draw = (enc, v, bg, objs, more) => {
    const p = enc.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: { view: v, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
    });
    p.setBindGroup(0, r.frameBGNoShadow);
    p.setBindGroup(3, bg);
    for (const o of objs) {
      p.setPipeline(o.pl.shadowPipe);
      p.setBindGroup(1, o.matBG);
      drawWhole(p, o);
    }
    if (more) for (const f of r.features) f.drawShadow?.(p, r);
    p.end();
  };
  const full = (enc, p, g, v, load, rect) => {
    const e = enc.beginRenderPass({
      colorAttachments: [{ view: v, loadOp: load ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    });
    e.setPipeline(p);
    e.setBindGroup(0, g);
    if (rect) e.setScissorRect(...rect);
    e.draw(3);
    e.end();
  };
  r.features.push({
    name: 'mover contact',
    owner: 'lighting',
    prepare(enc) {
      if (M.live && M.sunU[2] > 0)
        draw(
          enc,
          sunV,
          vSun.bg,
          M.objs.filter((o) => o.dynShadow),
          true,
        );
    },
    after_gi(enc, r, pc) {
      if (M.cones && !M.cones.off && M.live && K.strength > 0 && !r.env.debugView && !pc.set.giDebug) {
        M.cones.run(enc, pc);
        return;
      }
      if (!M.live || K.strength <= 0 || r.env.debugView || pc.set.giDebug || !M.bodies.length) return;
      const F = r.frameData,
        cam = M.cam,
        V = r.viewProj;
      let x0 = 1,
        y0 = 1,
        x1 = -1,
        y1 = -1,
        behind = false;
      for (let i = 0; i < 8; i++) {
        const x = M.win[0] + (i & 1 ? 2 * M.R : 0),
          y = M.win[3] + (i & 2 ? K.height : 0),
          z = M.win[1] + (i & 4 ? 2 * M.R : 0);
        const w = V[3] * x + V[7] * y + V[11] * z + V[15];
        if (w < 0.05) {
          behind = true;
          break;
        }
        const cx = (V[0] * x + V[4] * y + V[8] * z + V[12]) / w,
          cy = (V[1] * x + V[5] * y + V[9] * z + V[13]) / w;
        x0 = Math.min(x0, cx);
        x1 = Math.max(x1, cx);
        y0 = Math.min(y0, cy);
        y1 = Math.max(y1, cy);
      }
      if (behind) {
        x0 = y0 = -1;
        x1 = y1 = 1;
      }
      const cl = (v) => Math.max(0, Math.min(1, v));
      const px = Math.floor(cl(x0 * 0.5 + 0.5) * r.w),
        py = Math.floor(cl(0.5 - y1 * 0.5) * r.h),
        pw = Math.ceil(cl(x1 * 0.5 + 0.5) * r.w) - px,
        ph = Math.ceil(cl(0.5 - y0 * 0.5) * r.h) - py;
      if (pw <= 0 || ph <= 0) return;
      draw(enc, loV, vLo.bg, M.bodies);
      draw(enc, hiV, vHi.bg, M.bodies);
      full(enc, pSlab, gS[0], slabV);
      const c = enc.beginComputePass();
      c.setPipeline(pProx);
      c.setBindGroup(0, gP);
      c.dispatchWorkgroups(T / 8, T / 8);
      c.setPipeline(pHead);
      c.setBindGroup(0, gE);
      c.dispatchWorkgroups(T / 8, T / 8);
      c.setPipeline(pPack);
      c.setBindGroup(0, gK);
      c.dispatchWorkgroups(1);
      c.end();
      A.set([
        ...M.win,
        ...cam.position,
        M.tx,
        F[0],
        F[4],
        F[8],
        1 / F[16],
        F[1],
        F[5],
        F[9],
        1 / F[21],
        -F[2],
        -F[6],
        -F[10],
        0,
        K.strength,
        K.reach,
        K.thick,
        K.height,
        K.own ?? 1,
        M.debug,
        K.direct,
        K.grow,
      ]);
      d.queue.writeBuffer(uA, 0, A);
      let g = M.cache.get(r.hdrTex);
      if (!g) {
        M.cache.clear();
        M.cache.set(r.hdrTex, (g = grp(pApply, [uA, r.gview[0], r.gview[2], r.gview[1], plist, slabV])));
      }
      full(enc, pApply, g, pc.lit.v, true, [px, py, pw, ph]);
    },
    resize() {
      M.cache.clear();
      M.cones?.resize();
    },
    dispose() {
      M.cones?.dispose();
      M.cache.clear();
      M.live = false;
      M.off = true;
      for (const t of [lo, hi, sun, slab, uA, uP, cnt, tiles, plist, ...uS, vLo.b, vHi.b, vSun.b]) t.destroy();
    },
  });
}
