import { HOOK } from './save_hook.js';
import { GFORMATS } from './gbuf.js';
import { SHARED, COMMON, OUT_A, OUT_B } from './mesh_wgsl.js';
const G = globalThis,
  TILE = 16,
  PH = 4;
const OUTS = [...OUT_A, ...OUT_B];
const HEAD =
  SHARED +
  COMMON +
  /* wgsl */ `
struct SvCam { vp: mat4x4f, d: vec4f };
struct SvU { cam: array<SvCam, ${PH}>, k: vec4u, f: vec4f };
@group(1) @binding(0) var<uniform> U: SvU;
@group(2) @binding(7) var mr_vis: texture_2d<u32>;
@group(2) @binding(13) var<uniform> mr_off: vec4f;
fn sv_phase(p: vec2i) -> u32 { let t = vec2u(p) / ${TILE}u; return ((t.x & 1u) | ((t.y & 1u) << 1u)) ^ ((t.y >> 1u) & 1u); }
`;
const LOOK =
  HEAD +
  /* wgsl */ `
@group(1) @binding(1) var<storage, read> K: array<vec2u>;
@group(1) @binding(2) var<storage, read_write> L: array<vec2u>;
@group(1) @binding(3) var mask: texture_storage_2d<rg32uint, write>;
fn sv_proj(k: u32, pos: vec3f) -> vec3f { let c = U.cam[k].vp * vec4f(pos + U.cam[k].d.xyz, 1.0); let n = c.xy / c.w; return vec3f((n.x * 0.5 + 0.5) * OF.res.x, (0.5 - n.y * 0.5) * OF.res.y, c.w); }
fn sv_ok(q: vec2i, k: u32, key: u32, z: f32) -> f32 {
  if (any(q < vec2i(0)) || any(q >= vec2i(OF.res.xy)) || sv_phase(q) != k) { return 0.0; }
  let b = K[u32(q.y) * u32(OF.res.x) + u32(q.x)];
  return select(0.0, 1.0, (b.y & 0xffffffu) == key && abs(bitcast<f32>(b.x) - z) < z * U.f.x);
}
fn sv_find(px: vec2i, vis: vec2u, sz: vec2u, k0: u32) -> vec4u {
  var k = k0;
  let ii = vis.x - 1u; let i0 = mr_frm[ii];
  if ((i0.w & 0xaffu) != 32u) { return vec4u(0u); }
  let i1 = mr_frm[ii + 1u];
  if (i1.x != 0u || i1.y > 255u) { return vec4u(0u); }
  let t = vis.y * 3u; let va = mr_idx[t];
  let A = mr_attr[va];
  if (A.part >= 0xffffu) { return vec4u(0u); }
  let gate = mr_tab[A.part * 4u + 3u].z >> 24u;
  if (!(gate == 57u || (gate == 23u && U.k.y != 0u))) { return vec4u(0u); } //                
  let role = mr_tab[A.part * 4u + 1u].w & 255u; if (role >= 1u && role <= 5u) { return vec4u(0u); }
  let i3 = mr_frm[ii + 3u]; if (i3.x != 0u || i3.y != 0u) { return vec4u(0u); }
  let g = A.ao >> 16u; let X = mr_world(i0, g, 0u); let Y = mr_world(i0, g, 3u);
  if (any(X.a != Y.a) || any(X.b != Y.b) || any(X.c != Y.c)) { return vec4u(0u); }
  let wa = mr_p(X, mr_P(va)) + mr_off.xyz; let wb = mr_p(X, mr_P(mr_idx[t + 1u])) + mr_off.xyz; let wc = mr_p(X, mr_P(mr_idx[t + 2u])) + mr_off.xyz;
  let ha = (OF.vp * vec4f(wa, 1.0)).xyw; let hb = (OF.vp * vec4f(wb, 1.0)).xyw; let hc = (OF.vp * vec4f(wc, 1.0)).xyw;
  let Mi = transpose(mat3x3f(cross(hb, hc), cross(hc, ha), cross(ha, hb)));
  let pix = vec2f(px) + 0.5; let ndc = vec3f(pix.x * OF.res.z * 2.0 - 1.0, 1.0 - pix.y * OF.res.w * 2.0, 1.0);
  let q = Mi * ndc; var qs = q.x + q.y + q.z; if (abs(qs) < 1e-30) { qs = 1e-30; }
  var bc = clamp(q / qs, vec3f(0.0), vec3f(1.0)); bc /= max(bc.x + bc.y + bc.z, 1e-6);
  let pos = wa * bc.x + wb * bc.y + wc * bc.z;
  let key = (A.part + 1u) | (i1.y << 16u);
  var s = sv_proj(k, pos);
  let k2 = sv_phase(clamp(vec2i(s.xy), vec2i(0), vec2i(sz) - 1));
  if (k2 != k) { k = k2; s = sv_proj(k, pos); }
  if (s.z <= 0.0 || length(s.xy - pix) > min(U.f.y, 100.0)) { return vec4u(0u); }
  let f = s.xy - 0.5; let b0 = vec2i(floor(f)); let w = saturate((f - floor(f) - 0.5) * U.f.z + 0.5);
  var wt = vec4f((1.0 - w.x) * (1.0 - w.y), w.x * (1.0 - w.y), (1.0 - w.x) * w.y, w.x * w.y);
  let ok = vec4f(sv_ok(b0, k, key, s.z), sv_ok(b0 + vec2i(1, 0), k, key, s.z), sv_ok(b0 + vec2i(0, 1), k, key, s.z), sv_ok(b0 + vec2i(1, 1), k, key, s.z));
  let r = f - floor(f); if (ok[select(0, 1, r.x >= 0.5) + select(0, 2, r.y >= 0.5)] == 0.0) { return vec4u(0u); }
  wt *= ok;
  let sum = wt.x + wt.y + wt.z + wt.w; if (sum < 0.4) { return vec4u(0u); }
  let bq = vec2u(b0 - px + 128); let bits = u32(dot(ok, vec4f(1, 2, 4, 8)));
  return vec4u(bq.x | (bq.y << 8u) | (bits << 16u), pack2x16unorm(w), bitcast<u32>(dot(pos, OF.fwd.xyz)), 1u);
}
@compute @workgroup_size(8, 8) fn look(@builtin(global_invocation_id) gid: vec3u) {
  let sz = textureDimensions(mr_vis); if (gid.x >= sz.x || gid.y >= sz.y) { return; }
  let px = vec2i(gid.xy); var vis = textureLoad(mr_vis, px, 0).xy;
  let k = sv_phase(px);
  if (vis.x != 0u && (U.k.z & (1u << k)) == 0u) { let r = sv_find(px, vis, sz, k); if (r.w != 0u) { L[gid.y * sz.x + gid.x] = r.xy; vis = vec2u(0xffffffffu, r.z); } }
  textureStore(mask, px, vec4u(vis, 0u, 0u));
}
`;
const FILL =
  HEAD +
  /* wgsl */ `
@group(1) @binding(1) var<storage, read> K: array<vec2u>;
@group(1) @binding(2) var<storage, read> L: array<vec2u>;
@group(1) @binding(3) var mask: texture_2d<u32>;
@group(1) @binding(4) var<storage, read> C: array<vec4u>;
@group(1) @binding(5) var<storage, read> D: array<vec2u>;
struct O { @location(0) n: vec4f, @location(1) e: vec4f, @location(2) m: vec4f, @location(3) s: vec4u, @location(4) a: vec4f, @location(5) d: vec4f, @location(6) i: vec4u, @location(7) l: vec4f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0, 1); }
@fragment fn fill(@builtin(position) p: vec4f) -> O {
  let mk = textureLoad(mask, vec2i(p.xy), 0).xy; if (mk.x != 0xffffffffu) { discard; }
  let W = u32(OF.res.x); let r = L[u32(p.y) * W + u32(p.x)];
  let b0 = vec2i(p.xy) + vec2i(i32(r.x & 255u), i32((r.x >> 8u) & 255u)) - 128; let z = bitcast<f32>(mk.y); let pos = g_ray(p.xy) * z;
  let f = unpack2x16unorm(r.y); let wt = vec4f((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y) * vec4f(((vec4u(r.x >> 16u) >> vec4u(0u, 1u, 2u, 3u)) & vec4u(1u)));
  var n = vec3f(0); var ro = vec2f(0); var a = vec4f(0); var l = vec4f(0); var sh = 0.0; var sum = 0.0; var best = 0.0; var B = 0u; var bo = 0u;
  for (var j = 0; j < 4; j++) {
    let w = wt[j]; if (w <= 0.0) { continue; }
    let q = b0 + vec2i(j & 1, j >> 1); let o = u32(q.y) * W + u32(q.x); let c0 = C[o]; let c1 = K[o].y;
    n += of_octUnpack(c0.x) * w; ro += unpack2x16float(c0.y) * w; a += unpack4x8unorm(c0.z) * w; l += unpack4x8unorm(c0.w) * w; sh += f32(c1 >> 24u) * w; sum += w;
    if (w > best) { best = w; B = c1; bo = o; }
  }
  let v = 1.0 / sum; ro *= v; let d = D[bo];
  return O(vec4f(normalize(n), ro.x), vec4f(0, 0, 0, ro.y), vec4f(g_motionOf(pos, pos + OF.camDelta.xyz), 0, 0), vec4u(B & 0xffffu, d.x, d.y, (B >> 16u) & 255u), a * v, vec4f(z), vec4u(32u | (u32(sh * v + 0.5) << 8u)), l * v);
}
`;
const STORE =
  HEAD +
  /* wgsl */ `
@group(1) @binding(1) var<storage, read_write> K: array<vec2u>;
@group(1) @binding(2) var tn: texture_2d<f32>;
@group(1) @binding(3) var te: texture_2d<f32>;
@group(1) @binding(4) var ts: texture_2d<u32>;
@group(1) @binding(5) var ta: texture_2d<f32>;
@group(1) @binding(6) var td: texture_2d<f32>;
@group(1) @binding(7) var ti: texture_2d<u32>;
@group(1) @binding(8) var tl: texture_2d<f32>;
@group(1) @binding(9) var<storage, read_write> C: array<vec4u>;
@group(1) @binding(10) var<storage, read_write> D: array<vec2u>;
@compute @workgroup_size(8, 8) fn store(@builtin(global_invocation_id) gid: vec3u) {
  let sz = vec2u(OF.res.xy); var p = vec2i(gid.xy);
  if (U.k.x >= ${PH}u) { if ((U.k.z & (1u << sv_phase(p))) == 0u) { return; } }
  else {
    let t = gid.xy / ${TILE}u; let ty = t.y * 2u + (U.k.x >> 1u); let tx = t.x * 2u + ((U.k.x & 1u) ^ ((ty >> 1u) & 1u));
    p = vec2i(vec2u(tx, ty) * ${TILE}u + gid.xy % ${TILE}u);
  }
  if (any(vec2u(p) >= sz)) { return; }
  let o = u32(p.y) * sz.x + u32(p.x);
  let id = textureLoad(ti, p, 0).x;
  if ((id & 0xffff00ffu) != 32u) { K[o] = vec2u(0u); return; }
  let s = textureLoad(ts, p, 0); let e = textureLoad(te, p, 0);
  if (s.x == 0u || s.x > 0xffffu || s.w > 255u || any(e.xyz != vec3f(0))) { K[o] = vec2u(0u); return; }
  let n = textureLoad(tn, p, 0);
  K[o] = vec2u(bitcast<u32>(textureLoad(td, p, 0).x), s.x | (s.w << 16u) | (((id >> 8u) & 255u) << 24u));
  C[o] = vec4u(of_octPack(n.xyz), pack2x16float(vec2f(n.w, e.w)), pack4x8unorm(textureLoad(ta, p, 0)), pack4x8unorm(textureLoad(tl, p, 0)));
  D[o] = s.yz;
}
`;
let allowed = false;
const ALL = (1 << PH) - 1;

const TIGHT = [0.02, 0.4, 0.1, 0.1],
  LOOSE = [0.1, 0.4, 0.1, 0.1];
const ROOT = new URL('.', import.meta.url).href;
/*                                                                                     */
const coreNow = () => {
  const r = G.__streamReg,
    B = (!r?.root || r.root === ROOT ? r : G.__streamRegs?.[ROOT])?.live;
  return B?.core || B?.streamCore || null;
};
function follow(core) {
  if (!core || typeof core.frame !== 'function') return null;
  if (core.svWatch) return core.svWatch;
  const w = (core.svWatch = {
    pages: 0,
    bias: 0,
    now() {
      let q = null;
      try {
        q = core.q?.now?.();
      } catch {}
      return q
        ? [HOOK.relief || HOOK.march ? +q.relief || 0 : 0, +q.detail || 0, HOOK.userQ ? +q.user || 0 : 0, w.bias]
        : [0, 0, 0, w.bias];
    },
  });
  const step = (f, live) =>
    function (...a) {
      if (!live(a)) return f.apply(this, a);
      const p = HOOK.watch;
      HOOK.watch = w;
      try {
        return f.apply(this, a);
      } finally {
        HOOK.watch = p;
      }
    };
  try {
    core.frame = step(core.frame, (a) => !a[0]?.capture);
    if (typeof core.apply === 'function') core.apply = step(core.apply, (a) => !a[1]?.exact);
  } catch {
    return null;
  }
  return w;
}
/*                                                      */
export function reuseFrame(ok) {
  allowed = ok;
}
export function createReuse(device, config) {
  const pc = { ...(config?.perfConfig || {}), ...(G.__cfg?.perfConfig || {}) };
  const st = (G.__saveReuse = { on: true, active: false, why: 'loading', frames: 0, full: 0, caught: 0, opt: {} });
  if (pc.saveReuse === false || pc.save === false || pc.lean === false || !HOOK.on) {
    st.on = false;
    st.why = 'off';
    return null;
  }
  const opt = Object.assign(st.opt, typeof pc.saveReuse === 'object' ? pc.saveReuse : {});
  const shots = ['lock'];
  let ready = null,
    P = null,
    R = null,
    cams = [],
    n = 0,
    last = -1,
    seenPages = 0,
    burst = 0,
    hurry = 0,
    flood = 0,
    sw = null,
    core = null;
  const mod = (code) => device.createShaderModule({ code, label: 'save reuse' });
  const cs = (code, entryPoint) =>
    device.createComputePipelineAsync({
      label: 'save ' + entryPoint,
      layout: 'auto',
      compute: { module: mod(code), entryPoint },
    });
  try {
    const fm = mod(FILL);
    ready = Promise.all([
      cs(LOOK, 'look'),
      cs(STORE, 'store'),
      device.createRenderPipelineAsync({
        label: 'save fill',
        layout: 'auto',
        vertex: { module: fm, entryPoint: 'vs' },
        fragment: { module: fm, entryPoint: 'fill', targets: OUTS.map((k) => ({ format: GFORMATS[k] })) },
      }),
    ]).then(
      ([look, store, fill]) => {
        P = { look, store, fill };
        st.why = '';
      },
      (e) => {
        st.why = String(e?.message || e).slice(0, 200);
      },
    );
  } catch (e) {
    st.why = String(e?.message || e).slice(0, 200);
  }
  const ub = new ArrayBuffer(PH * 80 + 32),
    uf = new Float32Array(ub),
    uu = new Uint32Array(ub);
  const free = () => {
    if (R) for (const o of R.own) o.destroy();
    R = null;
    cams = [];
  };
  const grp = (p, i, l) =>
    device.createBindGroup({
      layout: p.getBindGroupLayout(i),
      entries: l.map(([binding, r]) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
    });
  function setup(M) {
    free();
    const { T, w, h } = M,
      TU = GPUTextureUsage,
      BU = GPUBufferUsage;
    const sb = (n, k) => device.createBuffer({ label: 'save ' + n, size: w * h * k, usage: BU.STORAGE });
    const C = sb('cache', 16),
      K = sb('keys', 8),
      D = sb('dirs', 8),
      L = sb('look', 8);
    const U = device.createBuffer({ size: ub.byteLength, usage: BU.UNIFORM | BU.COPY_DST });
    const mask = device.createTexture({
        label: 'save mask',
        size: [w, h],
        format: 'rg32uint',
        usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING,
      }),
      mv = mask.createView();
    const v = (k) => T.views[k];
    R = {
      T,
      C,
      mv,
      own: [C, K, D, L, U, mask],
      U,
      l0: grp(P.look, 0, [[0, M.frame]]),
      l1: grp(P.look, 1, [
        [0, U],
        [1, K],
        [2, L],
        [3, mv],
      ]),
      f0: grp(P.fill, 0, [[0, M.frame]]),
      f1: grp(P.fill, 1, [
        [1, K],
        [2, L],
        [3, mv],
        [4, C],
        [5, D],
      ]),
      s0: grp(P.store, 0, [[0, M.frame]]),
      s1: grp(P.store, 1, [
        [0, U],
        [1, K],
        ...['normal', 'emission', 'source', 'albedo', 'depth', 'id', 'lobes'].map((k, i) => [i + 2, v(k)]),
        [9, C],
        [10, D],
      ]),
    };
    st.MB = Math.round((w * h * 48) / 1048576);
  }
  function bind(M) {
    const sc = M.scene();
    R.key = M.key;
    R.l2 = device.createBindGroup({
      layout: P.look.getBindGroupLayout(2),
      entries: [
        ...sc.filter((e) => [0, 1, 2, 3, 4, 6].includes(e.binding)),
        { binding: 7, resource: M.vis },
        { binding: 13, resource: { buffer: M.off } },
      ],
    });
    R.g = device.createBindGroup({
      layout: M.layout,
      entries: [...sc, { binding: 7, resource: R.mv }, { binding: 13, resource: { buffer: M.off } }],
    });
  }
  return {
    ready,
    /*                                                                                                                                      */
    draw(enc, M) {
      const f = M.f;
      st.active = false;
      if (
        !P ||
        !st.on ||
        !allowed ||
        f.authored === false ||
        f.debugView ||
        !(opt.shots || shots).includes(f.shot?.id) ||
        HOOK.bad ||
        !HOOK.ok.has(M.pipe) ||
        !M.T.views ||
        M.w * M.h > 4.2e6
      ) {
        cams = [];
        return false;
      }
      try {
        if (!R || R.T !== M.T) setup(M);
        if (R.key !== M.key) bind(M);
      } catch (e) {
        st.why = String(e?.message || e);
        st.on = false;
        return false;
      }
      const cn = coreNow();
      if (cn !== core) {
        core = cn;
        sw = follow(cn);
        seenPages = sw ? sw.pages : 0;
      }
      const c = f.camera,
        cam = { vp: Array.from(c.viewProj), pos: [...c.position], sun: f.sun.dir, q: sw ? sw.now() : [0, 0, 0, 0] };
      let fresh =
        f.reset ||
        !cams.length ||
        f.frameIndex !== last + 1 ||
        cam.sun.some((x, i) => Math.abs(x - cams[0].sun[i]) > 1e-4);
      last = f.frameIndex;
      const pages = sw ? sw.pages : 0,
        got = pages - seenPages;
      seenPages = pages;
      let ph = ++n % PH,
        mask = 1 << ph;
      if (fresh) {
        burst = 0;
        hurry = 0;
        flood = 0;
      } else if (opt.follow !== false) {
        burst = burst * 0.85 + got;
        if (burst > (opt.burst ?? 24)) hurry = opt.hurry ?? 20;
        else if (hurry > 0) hurry--;
        if (burst > (opt.flood ?? 45)) flood = 8;
        else if (flood > 0) flood--;
        if (flood > 0) mask = ALL;
        else if (hurry > 0) mask |= 1 << ((ph + 2) % PH);
        const lim = opt.lim || (HOOK.march ? TIGHT : LOOSE);
        for (let i = 0; i < PH; i++)
          for (let j = 0; j < 4; j++)
            if (Math.abs(cam.q[j] - cams[i].q[j]) > lim[j]) {
              mask |= 1 << i;
              break;
            }
        if (mask !== 1 << ph) st.caught++;
        if (mask === ALL) fresh = true;
      }
      if (fresh) {
        n = 0;
        cams = Array(PH).fill(cam);
        mask = ALL;
        ph = PH;
      }
      for (let i = 0; i < PH; i++) {
        uf.set(cams[i].vp, i * 20);
        uf.set(
          [c.position[0] - cams[i].pos[0], c.position[1] - cams[i].pos[1], c.position[2] - cams[i].pos[2], 0],
          i * 20 + 16,
        );
      }
      uu[PH * 20] = mask === 1 << ph ? ph : PH;
      uu[PH * 20 + 2] = mask;
      uu[PH * 20 + 1] = opt.gates ?? 1;
      uf[PH * 20 + 6] = opt.sharp ?? 1.6;
      uf[PH * 20 + 4] = opt.tol ?? 0.01;
      uf[PH * 20 + 5] = opt.reach ?? 24;
      device.queue.writeBuffer(R.U, 0, ub);
      const gx = Math.ceil(M.w / 8),
        gy = Math.ceil(M.h / 8);
      if (!fresh) {
        const p = enc.beginComputePass({ label: 'save look' });
        p.setPipeline(P.look);
        p.setBindGroup(0, R.l0);
        p.setBindGroup(1, R.l1);
        p.setBindGroup(2, R.l2);
        p.dispatchWorkgroups(gx, gy);
        p.end();
      }
      const rp = enc.beginRenderPass(M.d);
      if (!fresh) {
        rp.setPipeline(P.fill);
        rp.setBindGroup(0, R.f0);
        rp.setBindGroup(1, R.f1);
        rp.draw(3);
      }
      rp.setPipeline(M.pipe);
      rp.setBindGroup(0, M.g0);
      rp.setBindGroup(1, M.g1);
      rp.setBindGroup(2, fresh ? M.g2 : R.g);
      rp.draw(3);
      rp.end();
      const p = enc.beginComputePass({ label: 'save store' });
      p.setPipeline(P.store);
      p.setBindGroup(0, R.s0);
      p.setBindGroup(1, R.s1);
      if (uu[PH * 20] === PH) p.dispatchWorkgroups(gx, gy);
      else p.dispatchWorkgroups((Math.ceil(M.w / (2 * TILE)) * TILE) / 8, (Math.ceil(M.h / (2 * TILE)) * TILE) / 8);
      p.end();
      if (!fresh) for (let i = 0; i < PH; i++) if (mask & (1 << i)) cams[i] = cam;
      st.active = !fresh;
      if (fresh) st.full++;
      else st.frames++;
      return true;
    },
    dispose: free,
  };
}
