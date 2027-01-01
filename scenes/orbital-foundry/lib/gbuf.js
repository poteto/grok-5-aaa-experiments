//
const TU = () => GPUTextureUsage;
export const GFORMATS = {
  normal: 'rgba16float',
  albedo: 'rgba8unorm',
  emission: 'rgba16float',
  depth: 'r32float',
  id: 'r32uint',
  motion: 'rgba16float',
  lobes: 'rgba8unorm',
  source: 'rgba32uint',
  depthZ: 'depth32float',
  hdr: 'rgba16float',
  shadow: 'rgba16float',
};
export const MAX_LIGHTS = 128;
export const KIND = { static: 32, moving: 33, deform: 34, fx: 35 };
export const LIGHT_KINDS = { practical: 0, lamp: 1, melt: 2, weld: 3, plume: 4 };

export function createTargets(device, w, h) {
  const U = TU(),
    T = {};
  for (const [k, format] of Object.entries(GFORMATS)) {
    const usage =
      k === 'depthZ'
        ? U.RENDER_ATTACHMENT | U.TEXTURE_BINDING
        : U.STORAGE_BINDING | U.TEXTURE_BINDING | U.RENDER_ATTACHMENT | U.COPY_SRC | U.COPY_DST;
    T[k] = device.createTexture({ label: k, size: [w, h], format, usage });
  }
  T.views = Object.fromEntries(Object.keys(GFORMATS).map((k) => [k, T[k].createView()]));
  T.width = w;
  T.height = h;
  T.destroy = () => Object.keys(GFORMATS).forEach((k) => T[k].destroy());
  return T;
}

export const SHARED_STRUCTS = /* wgsl */ `
struct OfFrame {
  vp: mat4x4f, vpNJ: mat4x4f, prevVp: mat4x4f,
  right: vec4f,   //       
  up: vec4f,      //       
  fwd: vec4f,     //       
  cam: vec4f,     //       
  camDelta: vec4f,//        
  res: vec4f,
  jit: vec4f,     //                               
  sun: vec4f,     //                    
  sunE: vec4f,    //                               
  misc: vec4f,    //                                                        
  dbg: vec4f,
}
struct OfLight { p: vec3f, range: f32, color: vec3f, radius: f32, e: vec3f, flags: u32, dir: vec3f, cone: u32 }
struct G {
  pos: vec3f, depth: f32, wpos: vec3f, rough: f32, n: vec3f, metal: f32, V: vec3f, occl: f32,
  albedo: vec3f, aniso: f32, emit: vec3f, coat: f32, anisoDir: vec3f, coatRough: f32,
  sheen: f32, f0: f32, kelvin: f32, selfShadow: f32, kind: u32, part: u32, inst: u32, mover: u32, sky: bool,
}
fn of_octWrap(v: vec2f) -> vec2f { return (1.0 - abs(v.yx)) * select(vec2f(-1.0), vec2f(1.0), v >= vec2f(0.0)); }
fn of_octPack(n0: vec3f) -> u32 { let n = n0 / max(abs(n0.x) + abs(n0.y) + abs(n0.z), 1e-9); var e = n.xy; if (n.z < 0.0) { e = of_octWrap(e); } return pack2x16snorm(e); }
fn of_octUnpack(p: u32) -> vec3f { let e = unpack2x16snorm(p); var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); if (n.z < 0.0) { n = vec3f(of_octWrap(n.xy), n.z); } return normalize(n); }
`;

const READ = [
  ['normal', 'float'],
  ['albedo', 'float'],
  ['emission', 'float'],
  ['depth', 'unfilterable-float'],
  ['id', 'uint'],
  ['motion', 'float'],
  ['lobes', 'float'],
  ['source', 'uint'],
];

//
export function gbufWgsl(group = 0, { omit = [] } = {}) {
  let d = `@group(${group}) @binding(0) var<uniform> OF: OfFrame;\n@group(${group}) @binding(1) var<storage, read> OFL: array<OfLight>;\n`;
  READ.forEach(([k, t], i) => {
    if (!omit.includes(k))
      d += `@group(${group}) @binding(${i + 2}) var gt_${k}: texture_2d<${t === 'uint' ? 'u32' : 'f32'}>;\n`;
  });
  const rd = (k, def) => (omit.includes(k) ? def : `textureLoad(gt_${k}, pix, 0)`);
  return (
    SHARED_STRUCTS +
    d +
    /* wgsl */ `
fn g_ray(px: vec2f) -> vec3f { let ndc = vec2f(px.x * OF.res.z * 2.0 - 1.0, 1.0 - px.y * OF.res.w * 2.0) - OF.jit.xy; return OF.fwd.xyz + OF.right.xyz * ndc.x * OF.right.w + OF.up.xyz * ndc.y * OF.up.w; }
fn g_depth(pix: vec2i) -> f32 { return ${rd('depth', 'vec4f(1e9)')}.x; }
fn g_pos(pix: vec2i) -> vec3f { return g_ray(vec2f(pix) + 0.5) * g_depth(pix); }
//                                                   
fn g_project(p: vec3f) -> vec3f { let c = OF.vp * vec4f(p, 1.0); let n = c.xy / c.w; return vec3f((n.x * 0.5 + 0.5) * OF.res.x, (0.5 - n.y * 0.5) * OF.res.y, c.w); }
//                                                                                     
fn g_motionOf(curRel: vec3f, prevRel: vec3f) -> vec2f {
  if (OF.camDelta.w > 0.5) { return vec2f(0); }
  let a = OF.vpNJ * vec4f(curRel, 1.0); let b = OF.prevVp * vec4f(prevRel, 1.0);
  if (b.w <= 0.0 || a.w <= 0.0) { return vec2f(4.0); }
  return clamp((b.xy / b.w - a.xy / a.w) * vec2f(0.5, -0.5), vec2f(-4.0), vec2f(4.0));
}
fn g_load(pix: vec2i) -> G {
  var g: G;
  g.depth = g_depth(pix);
  let ray = g_ray(vec2f(pix) + 0.5); g.V = -normalize(ray);
  g.sky = g.depth > 1e8; g.n = g.V; g.f0 = 0.04; g.occl = 1.0; g.rough = 1.0; g.coatRough = 0.1;
  g.pos = g_pos(pix); g.wpos = g.pos + OF.cam.xyz; g.anisoDir = vec3f(1, 0, 0);
  if (g.sky) { return g; }
  let A = ${rd('normal', 'vec4f(0,1,0,0.5)')}; let B = ${rd('albedo', 'vec4f(0.7,0.7,0.7,0)')}; let C = ${rd('emission', 'vec4f(0,0,0,1)')};
  let E = ${rd('id', 'vec4u(32u)')}.x; let L = ${rd('lobes', 'vec4f(0,0,0.1,0)')}; let S = ${rd('source', 'vec4u(0u)')};
  g.n = normalize(A.xyz + vec3f(0, 1e-9, 0)); g.rough = A.w; g.albedo = B.rgb * B.rgb; g.metal = B.a; g.emit = C.rgb; g.occl = C.a;
  g.kind = E & 255u; g.selfShadow = f32((E >> 8u) & 255u) / 255.0; g.mover = E >> 16u;
  g.aniso = L.r; g.coat = L.g; g.coatRough = L.b; g.sheen = L.a;
  g.part = S.r; g.inst = S.a;
  if (S.r != 0u || S.b != 0u || g.kind >= 32u) { g.anisoDir = of_octUnpack(S.g); let fk = unpack2x16float(S.b); g.f0 = fk.x; g.kelvin = fk.y; }
  else { g.anisoDir = normalize(cross(g.n, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(g.n.y) > 0.9))); g.coatRough = 0.1; }
  return g;
}
//                                                                              
struct OfLit { L: vec3f, dist: f32, E: vec3f, angRad: f32 }
fn of_light(i: u32, p: vec3f) -> OfLit {
  let l = OFL[i]; var o: OfLit; var lp = l.p;
  if ((l.flags & 1u) != 0u) { let s = l.e - l.p; lp = l.p + s * clamp(dot(p - l.p, s) / max(dot(s, s), 1e-6), 0.0, 1.0); }
  let dv = lp - p; let d2 = dot(dv, dv); o.dist = sqrt(d2); o.L = dv / max(o.dist, 1e-5);
  if (o.dist >= l.range) { return o; }
  let x = o.dist / l.range; let w = saturate(1.0 - x * x * x * x); var k = w * w / (d2 + l.radius * l.radius);
  if ((l.flags & 2u) != 0u) { let c = unpack2x16float(l.cone); k *= smoothstep(c.y, max(c.x, c.y + 1e-3), dot(-o.L, l.dir)); }
  o.E = l.color * k; o.angRad = atan(l.radius / max(o.dist, 1e-3));
  return o;
}
`
  );
}

//
export const GPACK = /* wgsl */ `
fn gp_albedo(c: vec3f, m: f32) -> vec4f { return vec4f(sqrt(saturate(c)), saturate(m)); }
fn gp_id(kind: u32, selfShadow: f32, mover: u32) -> u32 { return (mover << 16u) | (u32(saturate(selfShadow) * 255.0) << 8u) | (kind & 255u); }
fn gp_source(part: u32, dir: vec3f, f0: f32, kelvin: f32, inst: u32) -> vec4u { return vec4u(part, of_octPack(dir), pack2x16float(vec2f(f0, min(kelvin, 60000.0))), inst); }
`;

//
export function createShared(device) {
  const data = new Float32Array(48 + 48);
  const frameBuf = device.createBuffer({
    size: data.byteLength,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  const lb = new ArrayBuffer(MAX_LIGHTS * 64),
    lf = new Float32Array(lb),
    lu = new Uint32Array(lb);
  const lightBuf = device.createBuffer({
    size: lb.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  const layouts = new Map();
  function layout(omit = []) {
    const key = omit.join();
    if (!layouts.has(key)) {
      const V = GPUShaderStage.COMPUTE | GPUShaderStage.FRAGMENT | GPUShaderStage.VERTEX;
      const entries = [
        { binding: 0, visibility: V, buffer: {} },
        { binding: 1, visibility: V, buffer: { type: 'read-only-storage' } },
      ];
      READ.forEach(([k, t], i) => {
        if (!omit.includes(k)) entries.push({ binding: i + 2, visibility: V, texture: { sampleType: t } });
      });
      layouts.set(key, device.createBindGroupLayout({ entries }));
    }
    return layouts.get(key);
  }
  function bind(T, omit = []) {
    const entries = [
      { binding: 0, resource: { buffer: frameBuf } },
      { binding: 1, resource: { buffer: lightBuf } },
    ];
    READ.forEach(([k], i) => {
      if (!omit.includes(k)) entries.push({ binding: i + 2, resource: T.views[k] });
    });
    return device.createBindGroup({ layout: layout(omit), entries });
  }
  function writeFrame(f, debugIndex = 0) {
    const c = f.camera,
      D = data;
    D.set(c.viewProj, 0);
    D.set(c.viewProjNJ, 16);
    D.set(c.prevViewProj, 32);
    D.set(
      [
        ...c.right,
        c.tanHalfY * c.aspect,
        ...c.up,
        c.tanHalfY,
        ...c.forward,
        c.near,
        ...c.position,
        f.t,
        ...c.camDelta,
        f.reset ? 1 : 0,
        f.width,
        f.height,
        1 / f.width,
        1 / f.height,
        (-c.jitter[0] * 2) / f.width,
        (c.jitter[1] * 2) / f.height,
        f.frameIndex,
        f.exposure,
        ...f.sun.dir,
        f.sun.angularRadius,
        ...f.sun.irradiance,
        f.lightCount,
        f.height / 2 / c.tanHalfY,
        debugIndex,
        f.still ? 1 : 0,
        f.local,
      ],
      48,
    );
    device.queue.writeBuffer(frameBuf, 0, D);
  }
  const h16 = (x) => {
    const v = Math.max(0, Math.min(1, x));
    if (v < 6.1e-5) return 0;
    const e = Math.floor(Math.log2(v));
    return ((e + 15) << 10) | Math.min(1023, Math.round((v / 2 ** e - 1) * 1024));
  };
  function writeLights(list, cam) {
    const n = Math.min(MAX_LIGHTS, list.length);
    for (let i = 0; i < n; i++) {
      const l = list[i],
        o = i * 16,
        p = l.position,
        e = l.end || p;
      lf.set(
        [
          p[0] - cam[0],
          p[1] - cam[1],
          p[2] - cam[2],
          l.range,
          l.color[0],
          l.color[1],
          l.color[2],
          l.radius ?? 0.5,
          e[0] - cam[0],
          e[1] - cam[1],
          e[2] - cam[2],
        ],
        o,
      );
      lu[o + 11] =
        (l.end ? 1 : 0) | (l.direction && l.cone ? 2 : 0) | (l.shadow ? 4 : 0) | ((LIGHT_KINDS[l.kind] || 0) << 8);
      lf.set(l.direction || [0, 0, 0], o + 12);
      lu[o + 15] = l.cone ? h16(Math.cos(l.cone[0])) | (h16(Math.cos(l.cone[1])) << 16) : 0;
    }
    if (n) device.queue.writeBuffer(lightBuf, 0, lf, 0, n * 16);
    return n;
  }
  return { frameBuf, lightBuf, layout, bind, writeFrame, writeLights, data };
}
