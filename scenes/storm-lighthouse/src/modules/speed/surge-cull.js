const TILE = 16,
  COARSE = 4,
  WG = 256,
  LISTS = 5;

const DEPTH = /* wgsl */ `
@group(2) @binding(0) var<storage, read_write> hz: array<f32>;
var<workgroup> red: array<f32, 64>;
fn far(d: f32) -> f32 { return select(1e9, linearDepth(d), d > 0.0); }
@compute @workgroup_size(8, 8) fn fine(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32) {
  let res = vec2i(frame.resolution.xy); let tw = (res.x + ${TILE - 1}) / ${TILE};
  let o = vec2i(w.xy) * ${TILE} + vec2i(l.xy) * 2;
  var m = 0.0;
  for (var k = 0; k < 4; k++) { let q = o + vec2i(k & 1, k >> 1); if (all(q < res)) { m = max(m, far(textureLoad(sceneDepthCopy, q, 0))); } }
  red[li] = m; workgroupBarrier();
  for (var s = 32u; s > 0u; s >>= 1u) { if (li < s) { red[li] = max(red[li], red[li + s]); } workgroupBarrier(); }
  if (li == 0u) { hz[i32(w.y) * tw + i32(w.x)] = red[0]; }
}
@compute @workgroup_size(8, 8) fn coarse(@builtin(global_invocation_id) g: vec3u) {
  let res = vec2i(frame.resolution.xy); let t = (res + ${TILE - 1}) / ${TILE}; let c = (t + ${COARSE - 1}) / ${COARSE};
  let p = vec2i(g.xy); if (any(p >= c)) { return; }
  var m = 0.0;
  for (var j = 0; j < ${COARSE}; j++) { for (var i = 0; i < ${COARSE}; i++) { let q = p * ${COARSE} + vec2i(i, j); if (all(q < t)) { m = max(m, hz[q.y * t.x + q.x]); } } }
  hz[t.x * t.y + p.y * c.x + p.x] = m;
}`;

export const VIS = /* wgsl */ `
fn hzFar(lo: vec2f, hi: vec2f) -> f32 {
  let res = vec2i(frame.resolution.xy); let t = (res + ${TILE - 1}) / ${TILE};
  var a = clamp(vec2i(lo) / ${TILE}, vec2i(0), t - 1); var b = clamp(vec2i(hi) / ${TILE}, vec2i(0), t - 1);
  var base = 0; var w = t.x;
  if (b.x - a.x > 5 || b.y - a.y > 5) { base = t.x * t.y; w = (t.x + ${COARSE - 1}) / ${COARSE}; a /= ${COARSE}; b /= ${COARSE}; }
  if (b.x - a.x > 7 || b.y - a.y > 7) { return 1e9; }
  var m = 0.0;
  for (var j = 0; j < 8; j++) { if (a.y + j > b.y) { break; } for (var i = 0; i < 8; i++) { if (a.x + i > b.x) { break; } m = max(m, hz[base + (a.y + j) * w + a.x + i]); } }
  return m;
}
fn seen(c: vec3f, e: f32, zNear: f32) -> bool {
  let d = c - frame.camPos.xyz; let z = dot(d, frame.camFwd.xyz);
  if (z + e < 0.0) { return false; }
  let x = dot(d, frame.camRight.xyz); let y = dot(d, frame.camUp.xyz);
  let ty = frame.camRight.w; let tx = ty * frame.camUp.w;
  let z0 = z - e; let z1 = z + e;
  if (z0 < 1.0) { return true; }
  let xa = min((x - e) / z0, (x - e) / z1); let xb = max((x + e) / z0, (x + e) / z1);
  let ya = min((y - e) / z0, (y - e) / z1); let yb = max((y + e) / z0, (y + e) / z1);
  let res = frame.resolution.xy;
  let lo = vec2f(xa / tx, -yb / ty) * 0.5 * res + 0.5 * res - 2.0;
  let hi = vec2f(xb / tx, -ya / ty) * 0.5 * res + 0.5 * res + 2.0;
  if (hi.x < 0.0 || hi.y < 0.0 || lo.x > res.x || lo.y > res.y) { return false; }
  return hzFar(max(lo, vec2f(0.0)), min(hi, res - 1.0)) > zNear;
}`;

const CULL = (PTS, RSTR) => /* wgsl */ `
struct CU { n: vec4u, cap: vec4u }; //
@group(2) @binding(0) var<storage, read> hz: array<f32>;
@group(2) @binding(1) var<uniform> cu: CU;
@group(2) @binding(2) var<storage, read> RB: array<vec4f>;
@group(2) @binding(3) var<storage, read> CH: array<vec4f>;
@group(2) @binding(4) var<storage, read_write> flags: array<u32>;
@group(2) @binding(5) var<storage, read_write> sums: array<vec4u>;
@group(2) @binding(6) var<storage, read_write> outL: array<u32>;
@group(2) @binding(7) var<storage, read_write> args: array<u32>;
${VIS}
const PTS = ${PTS}u; const RSTR = ${RSTR}u;
fn pxAt(z: f32) -> f32 { return 2.0 * max(z, 1.0) * frame.camRight.w * frame.resolution.w; }
fn zOf(p: vec3f) -> f32 { return dot(p - frame.camPos.xyz, frame.camFwd.xyz); }

//
fn strand(i: u32) -> u32 {
  let b = i * RSTR; let a = RB[b].a;
  if (a <= 0.0) { return 0u; }
  var lo = vec3f(1e9); var hi = vec3f(-1e9); var r = 0.0; var zn = 1e9; var amax = 0.0;
  for (var k = 0u; k < PTS; k++) {
    let P = RB[b + 3u + k]; lo = min(lo, P.xyz); hi = max(hi, P.xyz);
    let z = zOf(P.xyz); let rr = max(P.w, pxAt(z) * 1.1);
    r = max(r, rr); zn = min(zn, z); amax = max(amax, a * (P.w / rr));
  }
  let ext = abs(RB[b + 4u].w);
  let c = 0.5 * (lo + hi); let e = 0.5 * max(hi.x - lo.x, max(hi.y - lo.y, hi.z - lo.z)) + r * 1.15 + ext;
  if (!seen(c, e, zn - r * 0.2 - 0.01)) { return 0u; }
  return select(1u, 3u, amax >= 0.6);
}
fn sprite(i: u32) -> u32 {
  let p = CH[i * 4u]; let a = CH[i * 4u + 1u];
  if (p.w <= 0.0 || a.w <= 0.002) { return 0u; }
  let kind = CH[i * 4u + 3u].z; let mist = kind == 3.0;
  if (mist && i >= cu.n.z) { return 0u; }
  let toC = p.xyz - frame.camPos.xyz; let z = dot(toC, frame.camFwd.xyz); let vd = normalize(toC);
  let tl = length(a.xyz - vd * dot(a.xyz, vd));
  let px = 2.0 * z * frame.camRight.w * frame.resolution.w * select(1.0, 4.0, mist);
  var r = p.w; var tau = a.w;
  let rmin = select(r, max(r, px * 0.9), kind == 9.0);
  tau *= (r * r) / (rmin * rmin) * select(1.0, sqrt(rmin / r), kind == 9.0); r = rmin;
  let hl = r + min(tl, select(select(min(r * 6.0, 1.5), r * 1.5, mist), min(r * 6.0, 0.25), kind == 9.0));
  let e = sqrt(hl * hl + r * r) + select(0.0, px, mist);
  let zn = select(select(z - r * 0.3, z - 0.1, kind == 9.0), z - 1.0, mist) - 0.01;
  if (!seen(p.xyz, e, zn)) { return 0u; }
  if (mist) { return 4u; }
  return select(1u, 3u, kind != 9.0 && tau >= 0.5 - 1e-4);
}

var<workgroup> sc: array<vec4u, ${WG}>;
fn bits(f: u32) -> vec4u { return vec4u(f & 1u, (f >> 1u) & 1u, (f >> 2u) & 1u, 0u); }
//
fn scan(li: u32, v: vec4u) -> vec4u {
  sc[li] = v; workgroupBarrier();
  for (var s = 1u; s < ${WG}u; s <<= 1u) {
    var t = vec4u(0u); if (li >= s) { t = sc[li - s]; }
    workgroupBarrier(); sc[li] += t; workgroupBarrier();
  }
  return sc[li] - v;
}
fn item(w: u32, li: u32) -> vec2u { //
  if (w < cu.n.w) { return vec2u(w * ${WG}u + li, 0u); }
  return vec2u((w - cu.n.w) * ${WG}u + li, 1u);
}
@compute @workgroup_size(${WG}) fn test(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) li: u32) {
  let it = item(w.x, li); var f = 0u;
  if (it.y == 0u) { if (it.x < cu.n.x) { f = strand(it.x); } } else if (it.x < cu.n.y) { f = sprite(it.x); }
  flags[w.x * ${WG}u + li] = f;
  let v = bits(f); let pre = scan(li, v);
  if (li == ${WG - 1}u) { sums[w.x] = pre + v; }
}
@compute @workgroup_size(1) fn total() {
  var s = vec4u(0u);
  let g1 = (cu.n.y + ${WG - 1}u) / ${WG}u;
  for (var g = 0u; g < cu.n.w; g++) { let v = sums[g]; sums[g] = s; s += v; }
  args[0] = ${PTS * 2}u; args[1] = s.x; args[2] = 0u; args[3] = 0u;
  args[4] = ${PTS * 2}u; args[5] = s.y; args[6] = 0u; args[7] = 0u;
  s = vec4u(0u);
  for (var g = 0u; g < g1; g++) { let v = sums[cu.n.w + g]; sums[cu.n.w + g] = s; s += v; }
  for (var k = 0u; k < 3u; k++) { args[8u + k * 4u] = 4u; args[9u + k * 4u] = s[k]; args[10u + k * 4u] = 0u; args[11u + k * 4u] = 0u; }
}
@compute @workgroup_size(${WG}) fn emit(@builtin(workgroup_id) w: vec3u, @builtin(local_invocation_index) li: u32) {
  let it = item(w.x, li); let f = flags[w.x * ${WG}u + li];
  let o = sums[w.x] + scan(li, bits(f));
  if (f == 0u) { return; }
  if (it.y == 0u) {
    outL[o.x] = it.x;
    if ((f & 2u) != 0u) { outL[cu.cap.x + o.y] = it.x; }
  } else {
    let b = 2u * cu.cap.x;
    if ((f & 1u) != 0u) { outL[b + o.x] = it.x; }
    if ((f & 2u) != 0u) { outL[b + cu.cap.y + o.y] = it.x; }
    if ((f & 4u) != 0u) { outL[b + 2u * cu.cap.y + o.z] = it.x; }
  }
}`;

export const LIST_DECL = (binding) => `@group(2) @binding(${binding}) var<storage, read> visL: array<u32>;\n`;

export async function createCull(ctx, kit, { strands, sprites, nStrands, nSprites, PTS, RSTR }) {
  const dev = kit.dev,
    C = GPUShaderStage.COMPUTE,
    B = GPUBufferUsage;
  const lay = (kinds) =>
    dev.createBindGroupLayout({
      entries: kinds.map((k, binding) => ({ binding, visibility: C, buffer: { type: k } })),
    });
  const mod = (code, label) => ctx.shader('// #include common\n// #include sceneinputs\n' + code, label);
  const pipe = (module, l, entryPoint, label) =>
    dev.createComputePipelineAsync({
      label,
      layout: ctx.pipelineLayout(ctx.sceneInputLayout, l),
      compute: { module, entryPoint },
    });
  const lD = lay(['storage']),
    lC = lay([
      'read-only-storage',
      'uniform',
      'read-only-storage',
      'read-only-storage',
      'storage',
      'storage',
      'storage',
      'storage',
    ]);
  const mD = mod(DEPTH, 'surgeHz'),
    mC = mod(CULL(PTS, RSTR), 'surgeCull');
  const [pF, pC, pT, pS, pE] = await Promise.all([
    pipe(mD, lD, 'fine', 'surgeHz'),
    pipe(mD, lD, 'coarse', 'surgeHz2'),
    pipe(mC, lC, 'test', 'surgeCull'),
    pipe(mC, lC, 'total', 'surgeCullSum'),
    pipe(mC, lC, 'emit', 'surgeCullOut'),
  ]);
  const capS = Math.ceil(Math.max(nStrands, 1) / 64) * 64,
    capP = Math.ceil(Math.max(nSprites, 1) / 64) * 64;
  const groups = Math.ceil(capS / WG) + Math.ceil(capP / WG);
  const ub = kit.buffer(32, B.UNIFORM),
    u = new Uint32Array(8);
  const flags = kit.buffer(groups * WG * 4),
    sums = kit.buffer(groups * 16);
  const list = kit.buffer((2 * capS + 3 * capP) * 4),
    args = kit.buffer(LISTS * 16, B.STORAGE | B.INDIRECT);
  const lists = [0, capS, 2 * capS, 2 * capS + capP, 2 * capS + 2 * capP].map((o, i) => ({
    buffer: list,
    offset: o * 4,
    size: (i < 2 ? capS : capP) * 4,
  }));
  let hz, gD, gC, tw, th;
  return {
    lists,
    args,
    draw(p, k) {
      p.drawIndirect(args, k * 16);
    },
    resize(w, h) {
      hz?.destroy();
      tw = Math.ceil(w / TILE);
      th = Math.ceil(h / TILE);
      hz = dev.createBuffer({
        size: (tw * th + Math.ceil(tw / COARSE) * Math.ceil(th / COARSE)) * 4,
        usage: B.STORAGE,
      });
      gD = kit.group(lD, [hz]);
      gC = kit.group(lC, [hz, ub, strands, sprites, flags, sums, list, args]);
    },
    run(enc, engine, ns, np, nm) {
      const g0 = Math.ceil(ns / WG),
        g1 = Math.ceil(np / WG);
      u.set([ns, np, nm, g0, capS, capP, 0, 0]);
      dev.queue.writeBuffer(ub, 0, u);
      const p = enc.beginComputePass();
      p.setBindGroup(0, engine.globalBG);
      p.setBindGroup(1, engine.sceneInputBG);
      p.setPipeline(pF);
      p.setBindGroup(2, gD);
      p.dispatchWorkgroups(tw, th);
      p.setPipeline(pC);
      p.dispatchWorkgroups(Math.ceil(tw / COARSE / 8), Math.ceil(th / COARSE / 8));
      p.setBindGroup(2, gC);
      if (g0 + g1) {
        p.setPipeline(pT);
        p.dispatchWorkgroups(g0 + g1);
      }
      p.setPipeline(pS);
      p.dispatchWorkgroups(1);
      if (g0 + g1) {
        p.setPipeline(pE);
        p.dispatchWorkgroups(g0 + g1);
      }
      p.end();
    },
    dispose() {
      hz?.destroy();
    },
  };
}
