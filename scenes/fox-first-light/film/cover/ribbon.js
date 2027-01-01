import { shader, uniformBuffer, indexBuffer } from '../../engine/gpu.js';
import { OPAQUE_TARGETS, DEPTH_STATE, DEPTH_FORMAT, HDR_FORMAT } from '../../engine/renderer.js';
import { lensInfo } from '../../modules/forest/lens.js';

const CAP = 1 << 17,
  CHUNK = 16384;

const HEAD = /* wgsl */ `
struct CoreU { res: vec4f, lens: vec4f, mode: vec4f };
struct Rib { a: vec4u, b: vec4u, c: vec4u, d: vec4u };
// a: ax, ay, za, zb   b: delta, half widths px, col.rg, col.b + opacity   c: vel, normal, amb+class+gain, 0
fn sN(v: vec3f) -> vec3f { return v * inverseSqrt(max(dot(v, v), 1e-14)); }
fn sLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn rnd(s: u32) -> f32 { return hashUf(s); }
const CL_FUR = 0u; const CL_LEAF = 1u; const CL_WOOD = 2u; const CL_SNOW = 3u;
`;

const EMIT =
  HEAD +
  /* wgsl */ `
@group(1) @binding(0) var<uniform> cu: CoreU;
@group(1) @binding(1) var<storage, read_write> ribs: array<Rib>;
@group(1) @binding(2) var sceneZ: texture_depth_2d;
fn toPx(c: vec4f) -> vec2f { return (c.xy / c.w * vec2f(0.5, -0.5) + 0.5) * cu.res.xy; }
fn sceneDepthAt(p: vec2f) -> f32 { let q = vec2i(clamp(p, vec2f(0.0), cu.res.xy - 1.0)); return linearDepth(textureLoad(sceneZ, q, 0)); }
struct Splat { a: vec3f, b: vec3f, ra: f32, rb: f32, col: vec3f, tau: f32, vel: vec2f, n: vec3f, cls: u32, amb: f32, slab: f32, gainB: f32, prior: f32, caps: bool, round: f32, blur: f32, det: vec4f, frostC: vec3f, pull: f32, noZ: bool, wide: f32 };
// det: metres along the strand at a, seed, kind, frost amount
var<private> ribSlot: u32;
fn emit(s: Splat) {
  var ca = frame.viewProj * vec4f(s.a, 1.0); var cb = frame.viewProj * vec4f(s.b, 1.0);
  let zn = frame.camFwd.w * 2.0;
  if (ca.w < zn && cb.w < zn) { return; }
  if (ca.w < zn) { ca = mix(ca, cb, (zn - ca.w) / (cb.w - ca.w)); } else if (cb.w < zn) { cb = mix(cb, ca, (zn - cb.w) / (ca.w - cb.w)); }
  var A = toPx(ca); var B = toPx(cb);
  var ra = min(s.ra * cu.res.z / ca.w, 24.0); var rb = min(s.rb * cu.res.z / cb.w, 24.0);
  let bl = s.blur;
  let rm = max(ra, rb) + 2.0 + bl + s.wide;
  if (max(A.x, B.x) < -rm || max(A.y, B.y) < -rm || min(A.x, B.x) > cu.res.x + rm || min(A.y, B.y) > cu.res.y + rm) { return; }
  if (!(s.tau > 0.004)) { return; }
  var d = B - A; var L = length(d);
  let pl = s.pull;
  if (bl <= 0.0 && rm < 6.0 && L < 40.0 && min(ca.w, cb.w) - pl > sceneDepthAt(A + d * 0.5) && ca.w - pl > sceneDepthAt(A) && cb.w - pl > sceneDepthAt(B)) { return; }
  var tau = s.tau;
  if (s.caps || L < 0.75) {
    let r = 0.5 * (ra + rb); let e = select(max(0.5 - L * 0.5, 0.0), max(r * 0.85, 0.5 - L * 0.5), s.caps);
    let u = select(vec2f(1.0, 0.0), d / L, L > 1e-3);
    if (!s.caps) { tau *= L / (L + 2.0 * e); }
    A -= u * e; d += u * 2.0 * e; L += 2.0 * e;
    if (s.caps) { ra = r * 0.9; rb = r * 0.9; }
  }
  var capE = 0.0;
  if (bl > 0.0 && s.caps) { let u = d / max(L, 1e-4); capE = bl * 0.7 + ra * 0.5; A -= u * capE; d += u * capE * 2.0; L += capE * 2.0; }
  let col = clamp(s.col, vec3f(0.0), vec3f(24.0));
  if (col.x != col.x || col.y != col.y) { return; }
  var o: Rib;
  o.a = bitcast<vec4u>(vec4f(A, max(ca.w - pl, zn), max(cb.w - pl, zn)));
  o.b = vec4u(pack2x16float(d), pack2x16float(vec2f(ra, rb)), pack2x16float(col.rg), pack2x16float(vec2f(col.b, min(tau, 8.0))));
  o.c = vec4u(pack2x16float(s.vel), pack2x16snorm(octEncode(s.n)), pack2x16float(vec2f(s.amb, s.gainB)), (s.cls + 1u) | select(0u, 16u, s.noZ) | (u32(clamp(s.wide * 64.0, 0.0, 255.0)) << 16u) | (u32(clamp(bl * 8.0, 0.0, 255.0)) << 8u));
  o.d = vec4u(0u);
  if (capE > 0.0) { o.d.x = pack2x16float(vec2f(-0.5 * L, L)); o.d.w = pack2x16float(vec2f(max(0.5 * L - capE - ra * 0.5, 0.0), 1.0)); }
  let wl = length(s.b - s.a);
  // surface detail only where a few centimetres of stem span several pixels
  if (s.det.z > 0.5 && bl <= 0.0 && L > 0.75 && wl / L < 0.012) {
    // which side of the strip faces the sun
    let cs = toPx(frame.viewProj * vec4f(s.a + frame.sunDir.xyz * 0.05 + vec3f(0.0, 0.01, 0.0), 1.0)) - toPx(ca);
    // eased through the middle, so a stem turning past the sun's direction never flips sides at once
    let up = saturate(0.5 + dot(vec2f(-d.y, d.x) / L, cs / max(length(cs), 1e-3)) * 2.5);
    o.d = vec4u(pack2x16float(vec2f(fract(s.det.x / 4.0) * 4.0, wl)), pack4x8unorm(vec4f(s.det.y, s.det.z / 8.0, saturate(s.det.w), up)), pack2x16float(s.frostC.rg), pack2x16float(vec2f(s.frostC.b, wl / L)));
  }
  ribs[ribSlot] = o;
}
fn velOf(p: vec3f, q: vec3f) -> vec2f { return velocityOf(frame.viewProjNJ * vec4f(p, 1.0), frame.prevViewProjNJ * vec4f(q, 1.0)); }
`;

const DRAW =
  HEAD +
  /* wgsl */ `
@group(2) @binding(0) var<uniform> cu: CoreU;
@group(2) @binding(1) var<storage, read> ribs: array<Rib>;
struct VO { @builtin(position) pos: vec4f, @location(0) rib: vec3f, @location(1) col: vec4f, @location(2) @interpolate(flat) ex: vec4u, @location(3) al: f32, @location(4) @interpolate(flat) dt: vec4u, @location(5) @interpolate(flat) wd: f32 };
// rib: offset across in px, half width drawn, opacity
fn filt() -> f32 { return cu.mode.x; }
@vertex fn vsR(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO; o.pos = vec4f(0, 0, -1, 1);
  let id = ii * ${CHUNK}u + (vi >> 2u);
  if (id >= u32(cu.res.w)) { return o; }
  let r = ribs[id];
  if (r.c.w == 0u) { return o; }
  let a = bitcast<vec4f>(r.a); let d = unpack2x16float(r.b.x); let rad = unpack2x16float(r.b.y);
  let bt = unpack2x16float(r.b.w); let ag = unpack2x16float(r.c.z);
  let end = (vi & 2u) != 0u; let side = f32(vi & 1u) * 2.0 - 1.0;
  let L = max(length(d), 1e-4); let u = d / L; let n = vec2f(-u.y, u.x);
  let h0 = select(rad.x, rad.y, end); let tau = bt.y;
  // sub-pixel strips keep a minimum drawn width and give the rest to opacity
  let h = max(h0, 0.5 * cu.mode.y);
  let share = h0 / h;
  var op: f32;
  op = mix(1.0 - exp(-tau * share), min(1.0, share * (1.0 + 0.25 * (1.0 - share))) * (1.0 - exp(-tau)), smoothstep(0.9, 1.5, tau));
  let bl = f32((r.c.w >> 8u) & 255u) / 8.0;
  let wd = f32(r.c.w >> 16u) / 64.0; o.wd = wd;
  let f = 0.5 * filt() + bl + wd;
  let ext = h + f;
  let p = a.xy + select(vec2f(0.0), d, end) + n * side * ext;
  let z = select(a.z, a.w, end);
  o.pos = vec4f(p.x / cu.res.x * 2.0 - 1.0, 1.0 - p.y / cu.res.y * 2.0, frame.camFwd.w / max(z, frame.camFwd.w), 1.0);
  o.rib = vec3f(side * ext, h, op);
  o.col = vec4f(vec3f(unpack2x16float(r.b.z), bt.x) * select(1.0, ag.y, end), ag.x);
  o.ex = vec4u(r.c.x, r.c.y, (r.c.w & 15u) | select(0u, 256u, (r.c.w & 16u) != 0u || 0.5 * (a.z + a.w) < cu.lens.z), (r.c.w >> 8u) & 255u);
  let dl = unpack2x16float(r.d.x); o.al = dl.x + select(0.0, dl.y, end); o.dt = r.d;
  return o;
}
fn cover(rib: vec3f, fw: f32) -> f32 { let f = 0.5 * fw; return max(min(rib.x + f, rib.y) - max(rib.x - f, -rib.y), 0.0) / fw * rib.z; }
fn h1(x: f32) -> f32 { return hash11(x); }
fn n1(x: f32) -> f32 { let i = floor(x); let f = x - i; return mix(h1(i), h1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
// weight of a feature of per metres when a pixel spans m metres of stem
fn vis(per: f32, m: f32) -> f32 { return smoothstep(3.0, 8.0, per / max(m, 1e-5)); }
@fragment fn fsR(i: VO) -> @location(0) vec4f {
  let bl = f32(i.ex.w) / 8.0;
  var a: f32;
  if (bl > 0.0) {
    // defocused stem: a soft bell of the same weight as the sharp strip
    let sg = sqrt(i.rib.y * i.rib.y * 0.6 + bl * bl * 0.22) + 0.3;
    // single grains fade out round at both ends
    let ce = unpack2x16float(i.dt.w);
    let off = select(abs(i.rib.x), length(vec2f(i.rib.x, max(abs(i.al) - ce.x, 0.0))), ce.y > 0.5);
    let x = off / sg;
    a = min(1.0, 2.4 * i.rib.y / (2.5 * sg)) * exp(-0.5 * x * x * x * x * 0.6 - 0.2 * x * x) * i.rib.z * saturate((i.rib.y + bl - off) / (0.3 * bl + 0.5));
  } else { a = cover(i.rib, filt() + 2.0 * i.wd); }
  let a0 = a;
  var c = i.col.rgb;
  if (i.dt.y != 0u && a > 0.002) {
    let q = unpack4x8unorm(i.dt.y); let kind = u32(round(q.y * 8.0));
    let fb = unpack2x16float(i.dt.w); let fc = vec3f(unpack2x16float(i.dt.z), fb.x); let m = fb.y;
    let sd = q.x * 97.0; let u = i.al;
    // across the stem, +1 on the sunward side
    let x = clamp(i.rib.x / max(i.rib.y, 0.5), -1.0, 1.0) * (q.w * 2.0 - 1.0);
    let wide = smoothstep(0.6, 1.8, i.rib.y);
    let slow = n1(u / 0.07 + sd);
    let mid = mix(0.5, n1(u / 0.02 + sd * 1.7), vis(0.03, m));
    var k = 1.0; var fr = 0.0; var warm = 0.0;
    if (kind == 1u || kind == 2u) {
      // twisting blade: tone and width swing as the flat face turns toward the lens
      let tw = sin(u * (18.0 + 22.0 * q.x) + sd);
      k = (0.82 + 0.36 * slow) * (0.88 + 0.24 * mid) * (1.0 + 0.14 * tw * vis(0.15, m));
      warm = smoothstep(0.62, 0.85, n1(u / 0.11 + sd * 3.1)) * 0.6;
      a *= 1.0 - 0.1 * (0.5 + 0.5 * tw) * vis(0.1, m);
      if (kind == 2u) {
        // node and the sheath above it on plain culms
        let per = 0.16 + 0.1 * q.x; let f = fract(u / per + q.x * 7.0) * per;
        let w = max(0.006, m * 1.5);
        let nd = (1.0 - smoothstep(w * 0.5, w * 1.5, min(f, per - f))) * min(1.0, 0.008 / w) * vis(0.04, m);
        k *= (1.0 - 0.45 * nd) * (1.0 + 0.08 * (1.0 - smoothstep(0.0, per * 0.5, f)));
      }
      // folded blade: one half lit, a pale midrib
      k *= 1.0 + wide * (0.28 * x + 0.1 * (1.0 - smoothstep(0.0, 0.35, abs(x))) - 0.04);
      fr = q.z * smoothstep(0.45, 0.75, n1(u / 0.05 + sd * 5.3) * 0.7 + mid * 0.3) * mix(1.0, 0.5 + 0.7 * x, wide);
    } else if (kind == 3u) {
      // bark: mottled, with short dark lenticels and paler scuffs
      let fine = mix(0.5, n1(u / 0.008 + sd * 2.3), vis(0.016, m));
      k = (0.72 + 0.56 * slow) * (0.8 + 0.4 * mid) * (0.85 + 0.3 * fine);
      let cell = floor(u / 0.025); let hc = h1(cell + sd);
      let lc = fract(u / 0.025); let w = clamp(m / 0.025, 0.08, 0.5);
      let lent = step(0.6, hc) * (1.0 - smoothstep(w * 0.5, w * 1.5, abs(lc - 0.5))) * (0.12 / max(w, 0.12)) * vis(0.05, m);
      k *= 1.0 - 0.5 * lent;
      k *= 1.0 + wide * 0.3 * x;
      warm = smoothstep(0.6, 0.8, slow) * 0.4;
      fr = q.z * smoothstep(0.5, 0.8, slow * 0.6 + mid * 0.4) * mix(0.8, saturate(x * 1.2 + 0.2), wide);
    } else if (kind == 6u) {
      // young twig bark: dark reddish brown with sparse pale lenticel flecks and a lit upper side
      k = (0.8 + 0.4 * slow) * (0.88 + 0.24 * mid);
      let per = 0.012; let ph = u / per + sd; let hc = h1(floor(ph) + sd * 0.71);
      let f = fract(ph) - 0.5; let w = clamp(m / per, 0.1, 0.4);
      let fleck = step(0.55, hc) * (1.0 - smoothstep(w * 0.5, w * 1.5, abs(f))) * (0.15 / max(w, 0.15)) * vis(0.012, m) * mix(1.0, 1.0 - smoothstep(0.2, 0.7, abs(x - (hc - 0.78) * 3.0)), wide);
      k *= (1.0 + 1.6 * fleck) * (1.0 - 0.08 * vis(0.012, m));
      k *= 1.0 + wide * 0.35 * x;
      warm = smoothstep(0.55, 0.8, slow) * 0.5;
      fr = q.z * smoothstep(0.5, 0.8, slow * 0.6 + mid * 0.4) * mix(0.8, saturate(x * 1.2 + 0.2), wide);
    } else if (kind == 4u) {
      // spikelets strung along a head
      let per = 0.011 + 0.006 * q.x; let v = vis(per, m);
      let ph = u / per + sd; let cell = floor(ph); let f = fract(ph);
      let bead = sin(f * PI); let hc = h1(cell + sd * 0.37);
      k = mix(1.0, (0.7 + 0.5 * bead) * (0.85 + 0.3 * hc), v) * (0.88 + 0.24 * slow);
      a *= mix(1.0, 0.8 + 0.3 * bead * (0.6 + 0.6 * hc), v);
      a = min(a, 1.0);
      fr = q.z * mix(0.5, bead * hc * 1.4, v);
    } else {
      // flakes and leaves: veins and a darker rim
      k = (0.8 + 0.4 * mid) * (1.0 - wide * 0.25 * abs(x));
      fr = q.z * 0.5 * smoothstep(0.5, 0.8, slow);
    }
    // the whole layer eases out before its cutoff
    let st = cu.lens.w * (1.0 - smoothstep(0.006, 0.0115, m));
    a = mix(a0, a, st);
    c *= mix(1.0, k, st);
    c *= mix(vec3f(1.0), vec3f(1.06, 0.93, 0.8), warm * st);
    c = mix(c, fc, saturate(fr) * 0.65 * (1.0 - smoothstep(0.006, 0.0115, m)));
  }
  // alpha carries the ambient share the screen pass reads
  return vec4f(c * a, (0.02 + 0.96 * saturate(i.col.a)) * a);
}
struct ZO { @location(1) v: vec2f, @location(2) n: vec4f };
@fragment fn fsZ(i: VO) -> ZO {
  if (i.ex.w > 0u || i.ex.z > 255u || cover(i.rib, 1.0) < cu.mode.z) { discard; }
  var o: ZO; o.v = unpack2x16float(i.ex.x); o.n = vec4f(unpack2x16snorm(i.ex.y), 0.7, select(0.6, 1.0, i.ex.z == 4u) + cu.mode.w);
  return o;
}
`;

export function createRibbons(ctx) {
  const r = ctx.renderer,
    dev = r.device,
    C = r.commonWGSL;
  const P = { filter: 1.5, minW: 1.3, depth: 0.35, lod: 1, detail: 1 };
  const ubo = uniformBuffer(dev, 48, 'ribU'),
    U = new Float32Array(12);
  const list = dev.createBuffer({
    size: CAP * 64,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    label: 'ribs',
  });
  const CS = GPUShaderStage.COMPUTE,
    VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  const emitLayout = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: CS, buffer: { type: 'uniform' } },
      { binding: 1, visibility: CS, buffer: { type: 'storage' } },
      { binding: 2, visibility: CS, texture: { sampleType: 'depth' } },
    ],
  });
  const dl = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: VF, buffer: { type: 'uniform' } },
      { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
    ],
  });
  const dbg = dev.createBindGroup({
    layout: dl,
    entries: [
      { binding: 0, resource: { buffer: ubo } },
      { binding: 1, resource: { buffer: list } },
    ],
  });
  const qi = new Uint32Array(CHUNK * 6);
  for (let i = 0; i < CHUNK; i++) qi.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
  const ib = indexBuffer(dev, qi, 'ribIdx');
  const own = /fn flOn\(\) -> f32 \{ return flP/.test(C) ? 8 : 0;
  const mod = shader(dev, C + DRAW, 'coverRib'),
    pl = r.pipelineLayout([dl]);
  const off = (t) => ({ format: t.format, writeMask: 0 });
  const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
  const pC = dev.createRenderPipeline({
    label: 'coverRib',
    layout: pl,
    vertex: { module: mod, entryPoint: 'vsR' },
    fragment: {
      module: mod,
      entryPoint: 'fsR',
      targets: [
        { format: HDR_FORMAT, blend: { color: over, alpha: over } },
        off(OPAQUE_TARGETS[1]),
        off(OPAQUE_TARGETS[2]),
      ],
    },
    depthStencil: { format: DEPTH_FORMAT, depthWriteEnabled: false, depthCompare: 'greater' },
    primitive: { cullMode: 'none' },
  });
  const pZ = dev.createRenderPipeline({
    label: 'coverRibZ',
    layout: pl,
    vertex: { module: mod, entryPoint: 'vsR' },
    fragment: {
      module: mod,
      entryPoint: 'fsZ',
      targets: [off(OPAQUE_TARGETS[0]), OPAQUE_TARGETS[1], OPAQUE_TARGETS[2]],
    },
    depthStencil: DEPTH_STATE,
    primitive: { cullMode: 'none' },
  });
  let bg = null,
    zv = null;
  const gens = [];
  const core = {
    params: P,
    gens,
    emitLayout,
    EMIT: C + EMIT,
    ribbons: true,
    cap: CAP,
    add(g) {
      g.on = g.on ?? true;
      gens.push(g);
      return g;
    },
    async counts() {
      return { splats: gens.reduce((a, g) => a + (g.slots || 0), 0) };
    },
  };
  core.module = {
    name: 'cover',
    order: 1200,
    update(f) {
      for (const g of gens) if (g.on) g.update?.(f);
    },
    drawShadow(p, c, f) {
      for (const g of gens) if (g.on) g.drawShadow?.(p, c, f);
    },
    drawOpaque(p, f) {
      for (const g of gens) if (g.on) g.drawOpaque?.(p, f);
    },
    encodeSplats(enc, f) {
      const g = gens[0];
      if (!g || !g.on || g.hide || !(g.slots || g.dense?.any)) return;
      const n = Math.min(g.slots, CAP),
        dn = g.dense?.any ? g.dense : null;
      if (zv !== r.views.depth) {
        zv = r.views.depth;
        bg = dev.createBindGroup({
          layout: emitLayout,
          entries: [
            { binding: 0, resource: { buffer: ubo } },
            { binding: 1, resource: { buffer: list } },
            { binding: 2, resource: zv },
          ],
        });
      }
      const L = lensInfo(f, r, ctx.world);
      U.set([
        r.width,
        r.height,
        r.height / (2 * Math.tan(f.cam.fovY / 2)),
        n,
        L?.focus ?? 10,
        L?.cocInf ?? 0,
        g.zFrom ?? 0,
        g.params?.detail ?? P.detail,
        P.filter,
        P.minW,
        P.depth,
        own,
      ]);
      dev.queue.writeBuffer(ubo, 0, U);
      if (n) enc.clearBuffer(list, 0, n * 64);
      dn?.clear(enc);
      const cp = enc.beginComputePass();
      cp.setBindGroup(0, r.frameBG);
      cp.setBindGroup(1, bg);
      g.emit(cp, f);
      cp.end();
      const ld = (view) => ({ view, loadOp: 'load', storeOp: 'store' });
      const p = enc.beginRenderPass({
        colorAttachments: [ld(r.views.hdr), ld(r.views.vel), ld(r.views.normal)],
        depthStencilAttachment: { view: r.views.depth, depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      p.setBindGroup(0, r.frameBG);
      p.setBindGroup(1, r.emptyBG);
      dn?.draw(p);
      p.setBindGroup(2, dbg);
      p.setIndexBuffer(ib, 'uint32');
      const full = Math.floor(n / CHUNK),
        rest = n - full * CHUNK;
      const draw = (pipe) => {
        p.setPipeline(pipe);
        if (full) p.drawIndexed(CHUNK * 6, full, 0, 0, 0);
        if (rest) p.drawIndexed(rest * 6, 1, 0, 0, full);
      };
      draw(pC);
      if (P.depth < 1) draw(pZ);
      p.end();
    },
  };
  return core;
}
