//
//
export async function loadWind(ctx, binding) {
  let lib = null;
  try {
    lib = await import('../../../lib/motion/foliage/index.js');
  } catch {
    lib = null;
  }
  try {
    const f = lib?.getFoliage?.(ctx);
    const code = f?.wgsl?.(binding, 1) || '';
    if (f && f.active !== false && /fn folTreeState/.test(code) && /fn folTreeAt/.test(code)) {
      const map = ['larch', 'fir', 'spruce', 'pine', 'snag', 'log'].map((s, i) => (lib.folSpecies?.(s) ?? i) + 'u');
      return {
        name: 'lib/motion/foliage',
        gain: 1,
        bindings: f.bindings(binding),
        update: (t, fr) => f.update?.(t, fr),
        trunk:
          CANT +
          `fn trTrunkMove(T: Tree, sw: vec4f, p: vec3f, t: f32) -> vec3f { if (T.id.y == 5u) { return vec3f(0.0); } return trCant(sw.xy, T.info.x, p - T.p.xyz); }`,
        trunkBare: 1,
        cull:
          code +
          DEFS(map) +
          `fn trTip(T: Tree, t: f32) -> vec4f { let s = folTreeState(T.p.xyz, T.info.x, T.info.z * 1000.0, trSp(T.id.y), t); return vec4f(s.tip, s.vel); }`,
        expand:
          code +
          DEFS(map) +
          CANT +
          `
struct TrMv { a: vec3f, b: vec3f, k: f32 };
var<workgroup> trSt: array<FolState, 2>;
fn trNearWind(F: TF) -> bool { return F.amb.w > 0.0 && F.lod.z > f32(tu.cap.w); }
fn trPrep(T: Tree, F: TF, li: u32) {
  if (li < 2u && trNearWind(F) && F.lod.z * T.info.x > 30.0) { trSt[li] = folTreeState(T.p.xyz, T.info.x, T.info.z * 1000.0, trSp(T.id.y), select(tu.lod.z, tu.lod.w, li == 1u)); }
}
fn trMove(T: Tree, F: TF, p: vec3f, detail: f32, flex: f32, ph: f32, fr: f32) -> TrMv {
  // distant trees bend with the trunk alone, from the tip offset found while culling
  if (!trNearWind(F)) { let r = p - T.p.xyz; return TrMv(trCant(F.sw0.xy, T.info.x, r), trCant(F.sw1.xy, T.info.x, r), 1.0); }
  let n = vec3f(0.0, 1.0, 0.0);
  let a = folTreeAt(trSt[0], p, n, detail);
  let b = folTreeAt(trSt[1], p, n, detail);
  return TrMv(a.d * tu.misc.x, b.d * tu.misc.x, mix(1.0, a.sheen, detail));
}`,
      };
    }
  } catch (e) {
    console.warn('trees: foliage motion unavailable', e);
  }
  //
  const dev = ctx.device;
  let wtab = ctx.physics?.wind?.table || ctx.physics?.core?.windTable,
    phys = '';
  if (typeof ctx.physics?.wind?.wgsl === 'string' && /fn phSway/.test(ctx.physics.wind.wgsl))
    phys = ctx.physics.wind.wgsl;
  else if (wtab?.length >= 248) {
    try {
      const m = await import('../../physics/core/physics.wgsl.js');
      if (/fn phSway/.test(m.PHYSICS_WGSL)) phys = m.PHYSICS_WGSL;
    } catch {}
  }
  if (!(wtab?.length >= 248)) phys = '';
  const wb = new Float32Array(256);
  if (phys) wb.set(wtab.subarray(0, 248));
  const buf = ctx.buffer(wb, GPUBufferUsage.UNIFORM);
  const src = phys
    ? `@group(1) @binding(${binding}) var<uniform> trWind: array<vec4f, 64>;\nfn phWindTexel(i: u32) -> vec4f { return trWind[i]; }\nfn phDeckTexel(i: u32) -> vec4f { return vec4f(0.0); }\n${phys}\nfn trSway(xz: vec2f, H: f32, t: f32) -> vec4f { return phSway(0u, xz, H, phPlantFreq(0u, H), 1.0, t); }`
    : `fn trSway(xz: vec2f, H: f32, t: f32) -> vec4f { let d = normalize(frame.wind.xz + vec2f(1e-4)); let fr = clamp(0.0948 + 5.28 / max(H, 0.1), 0.15, 2.0); let al = dot(xz, d);
  let g = 0.5 + 0.5 * sin(al * 0.15 - t * 0.4); return vec4f(d * H * 0.0012 * (0.6 + g) * (1.0 + 0.5 * sin(t * fr * 6.2832 + al)), d * 0.03); }`;
  const bend = `fn trBend(tip: vec2f, H: f32, h: f32) -> vec3f { let x = clamp(h / H, 0.0, 1.15); let d = tip * x * x * (0.4 + 0.6 * x); return vec3f(d.x, -dot(d, d) * 0.85 / max(h, 0.5), d.y); }\n`;
  return {
    name: phys ? 'physics' : 'gust',
    gain: 3,
    update() {},
    bindings: phys ? [{ binding, layout: { buffer: {} }, resource: { buffer: buf } }] : [],
    cull:
      src +
      `\nfn trTip(T: Tree, t: f32) -> vec4f { return trSway(T.p.xz, T.info.x, t) * select(1.0, 0.4, T.id.y == 4u); }`,
    trunk:
      bend +
      `fn trTrunkMove(T: Tree, sw: vec4f, p: vec3f, t: f32) -> vec3f { return trBend(sw.xy, T.info.x, p.y - T.p.y); }`,
    expand:
      bend +
      `
struct TrMv { a: vec3f, b: vec3f, k: f32 };
fn trPrep(T: Tree, F: TF, li: u32) {}
fn trLimb(flex: f32, ph: f32, fr: f32, sw: vec4f, t: f32, g: f32) -> vec3f {
  let w = t * fr * 6.2832 + ph * 6.2832; let amp = flex * g * (0.008 + min(length(sw.zw), 0.6) * 0.05);
  let d = normalize(frame.wind.xz + vec2f(1e-4)); let a = sin(w) + 0.4 * sin(w * 1.71 + 1.3);
  let dz = d * (a * 0.6 + 0.5) * amp + vec2f(-d.y, d.x) * sin(w * 0.83 + 2.0) * amp * 0.5;
  return vec3f(dz.x, sin(w * 1.13 + 0.7) * amp * 0.8, dz.y);
}
fn trMove(T: Tree, F: TF, p: vec3f, detail: f32, flex: f32, ph: f32, fr: f32) -> TrMv {
  let h = p.y - T.p.y;
  return TrMv(trBend(F.sw0.xy, T.info.x, h) + trLimb(flex, ph, fr, F.sw0, tu.lod.z, detail * tu.misc.x), trBend(F.sw1.xy, T.info.x, h) + trLimb(flex, ph, fr, F.sw1, tu.lod.w, detail * tu.misc.x), 1.0);
}`,
  };
}
const DEFS = (map) =>
  `\nvar<private> TR_SP = array<u32, 6>(${map.join(',')});\nfn trSp(i: u32) -> u32 { return TR_SP[min(i, 5u)]; }\n`;
//
const CANT = `
fn trCant(tip: vec2f, H: f32, r: vec3f) -> vec3f {
  let x = clamp(r.y / H, 0.0, 1.15); let x2 = x * x; let d = tip * (x2 * (0.4 + 0.6 * x));
  let sl = tip * ((0.8 * x + 1.8 * x2) / H); let I = x2 * x * (0.21333 + x * (0.72 + x * 0.648));
  return vec3f(d.x, -0.5 * dot(tip, tip) / H * I - dot(sl, r.xz), d.y);
}
`;
