const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const loose = (s) => new RegExp(s.trim().split(/\s+/).map(esc).join('\\s*'));
const codeOf = (ctx, p) => {
  const r = p && ctx.keep.pipes.get(p);
  const s = r && (r.desc.compute || r.desc.fragment);
  return (s && ctx.keep.code.get(s.module)) || '';
};
const has = (code, ...l) => l.every((s) => loose(s).test(code));

const GB = ['rgba16float', 'rgba8unorm', 'rgba16float', 'rgba8unorm', 'rg16float'];
const LEVELS = ['#e8452c', '#f59a23', '#e8d53a', '#5cc46a', '#2f9fd8', '#5b5bd6'];
const OTHER = '#8d8c8a';
const lin = (h) => {
  const c = [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2),
    y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return `vec3f(${c.map((v) => (y + (v - y) * 0.72).toFixed(4)).join(',')})`;
};

const FULL = `@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 0.0, 1.0); }`;

const HEAD =
  FULL +
  `
struct U { res: vec4f, rx: vec4f, ry: vec4f, rz: vec4f, k: vec4f, m: vec4f, n: vec4f, sun: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var tCol: texture_2d<f32>;
@group(0) @binding(2) var tNrm: texture_2d<f32>;
@group(0) @binding(3) var tInd: texture_2d<f32>;
@group(0) @binding(4) var tAlb: texture_2d<f32>;
@group(0) @binding(5) var tLit: texture_2d<f32>;
@group(0) @binding(6) var tGth: texture_2d<f32>;
@group(0) @binding(7) var tGain: texture_2d<f32>;
@group(0) @binding(8) var sm: sampler;
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn srgb(c: vec3f) -> vec3f { let x = saturate(c); return select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x <= vec3f(0.0031308)); }
fn curve(c: vec3f) -> vec3f { let x = max(c, vec3f(0.0)) * 0.8; return saturate((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)); }
fn film(c: vec3f) -> vec3f { return srgb(curve(c)); }
fn expo() -> f32 { return u.k.x * textureLoad(tGain, vec2i(0), 0).r; }
fn sky(uv: vec2f) -> vec3f { return mix(vec3f(0.16, 0.17, 0.19), vec3f(0.08, 0.085, 0.095), uv.y); }
fn none(A: vec4f) -> bool { return all(A.rgb <= vec3f(0.0)) && A.a == 0.0; }
fn nAt(q: vec2i) -> vec3f { let n = textureLoad(tNrm, q, 0).xyz * 2.0 - 1.0; return n / max(length(n), 1e-4); }
fn toV(n: vec3f) -> vec3f { return vec3f(dot(u.rx.xyz, n), dot(u.ry.xyz, n), dot(u.rz.xyz, n)); }
fn bare(c: vec3f, A: vec4f) -> vec3f {
  let al = A.rgb * A.rgb; let y = lum(al);
  let d = max(mix(vec3f(y), al, 0.9), vec3f(max(0.03, y * 0.6)));
  let l = c / d * u.k.y;
  return mix(vec3f(lum(l)), l, 0.25);
}
fn form(q: vec2i, A: vec4f, z: f32) -> f32 {
  let n = nAt(q); let v = toV(n);
  let key = saturate(dot(n, u.sun.xyz) * 0.75 + 0.25);
  let head = saturate(dot(v, normalize(vec3f(-0.4, 0.6, -0.7))));
  let shape = 0.14 + 0.16 * (n.y * 0.5 + 0.5) + 0.55 * key * key + 0.35 * head * head;
  let c = textureLoad(tLit, q, 0).rgb;
  var l = shape;
  if (!none(A)) { let e = curve(vec3f(lum(bare(c, A)) * expo() * 1.8)).x; l = mix(shape, 0.06 + 1.5 * e * (0.5 + 0.7 * e), 0.65) * (0.7 + 0.6 * head); }
  return l * mix(1.1, 0.6, saturate(z / 35.0));
}
`;

const BODY = {
  albedo: `if (none(A)) { return sky(uv); } return srgb(A.rgb * A.rgb * u.k.z);`,
  lighting: `if (none(A)) { return sky(uv); } return film(bare(textureLoad(tLit, q, 0).rgb, A) * expo());`,
  bounce: `if (none(A)) { return vec3f(0.0); }
    let c = textureLoad(tCol, q, 0).rgb; var g = vec4f(0.0, 0.0, 0.0, 1.0);
    if (u.m.x > 0.0) { g = textureSampleLevel(tGth, sm, uv, 0.0); }
    var ind = min(I.rgb * select(1.0, u.m.y, leafAt(q)), c);
    let ao = pow(saturate(mix(1.0, g.a, u.m.z)), mix(1.5, 1.1, A.a));
    ind = ind * ao + A.rgb * A.rgb * g.rgb * u.m.x;
    return film(ind * expo() * u.k.w);`,
  normals: `let v = toV(nAt(q)); let n = vec3f(v.xy, -v.z); let e = normalize(vec3f((uv.x * 2.0 - 1.0) * u.rx.w, (1.0 - uv.y * 2.0) * u.ry.w, -1.0)); return select(n, -n, dot(n, e) > 0.0) * 0.5 + 0.5;`,
  lod: `let id = idAt(q); let l = form(q, A, z);
    var c = ${lin(OTHER)};
    if (id.x != 0u) { let L = levelOf(id); if (L < 5u) { c = pal(L); } }
    return srgb(c * l);`,
};

const LEAF = `
@group(0) @binding(9) var tLeaf: texture_2d<u32>;
fn leafId(q: vec2i) -> u32 { if (u.n.y < 0.5) { return 0u; } return textureLoad(tLeaf, q, 0).x & 0x7fffffffu; }
fn leafAt(q: vec2i) -> bool { return leafId(q) != 0u; }`;

const IDS =
  LEAF +
  `
struct Leaf { a: vec4u, b: vec4u };
@group(0) @binding(10) var tIds: texture_2d<u32>;
@group(0) @binding(11) var tAtt: texture_2d<u32>;
@group(0) @binding(12) var tMask: texture_2d<f32>;
@group(0) @binding(13) var<storage, read> leaves: array<Leaf>;
fn idAt(q: vec2i) -> vec2u {
  let f = leafId(q);
  if (f != 0u) { return vec2u((leaves[f - 1u].b.y & 0xffffffu) + 1u, 1u); }
  if (u.n.x > 0.5) { let a = textureLoad(tAtt, q, 0).y & 0xfffffu; if (a != 0u) { if (textureLoad(tMask, min(q, vec2i(textureDimensions(tMask)) - 1), 0).x > 0.5) { return vec2u(0u); } return vec2u(a, 0u); } }
  return vec2u(textureLoad(tIds, q, 0).x, 0u);
}
fn hsh(x: u32) -> u32 { var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; return (h >> 22u) ^ h; }
fn hue(x: u32) -> vec3f { let h = hsh(x); let t = f32(h & 1023u) / 1023.0; let v = 0.32 + 0.25 * f32((h >> 18u) & 255u) / 255.0;
  let k = 0.5 + 0.5 * cos(6.2832 * (t + vec3f(0.0, 0.33, 0.67))); return v * mix(vec3f(1.0), k * 1.6, 0.4); }`;

const LOD = `
struct C { c: vec4f, e: vec4f, g0: vec3f, b0: u32, g1: vec3f, tpp: u32, r: array<u32, 16> };
@group(0) @binding(14) var<storage, read> cl: array<C>;
@group(0) @binding(15) var<storage, read> list: array<vec4u>;
@group(0) @binding(16) var<storage, read> sprayL: array<u32>;
@group(0) @binding(17) var<storage, read> own: array<u32>;
fn levelOf(id: vec2u) -> u32 {
  let i = id.x - 1u;
  if (id.y == 1u) { return 2u * (2u - min(sprayL[i], 2u)); }
  let it = list[i]; var L = 0u; var same = false;
  if (cl[i].tpp != 0u) { same = cl[i].r[13] == cl[i].b0; if (it.z != cl[i].b0) { for (var k = 1u; k < 5u; k++) { if (cl[i].r[9u + k] == it.z) { L = k; break; } } } }
  else {
    same = cl[i].r[9] == cl[i].r[1];
    L = min(it.x, 4u);
    if (u.n.z < 0.5) { L = 0u; for (var k = 0u; k < 5u; k++) { if (cl[i].r[k * 2u] == it.x) { L = k; break; } } }
    while (L > 0u && cl[i].r[L * 2u + 1u] == cl[i].r[L * 2u - 1u]) { L--; }
  }
  if (i < arrayLength(&own)) { let o = own[i]; if (o != 0u) { return max(L, o - 1u); } }
  return select(L, 9u, same);
}
fn pal(l: u32) -> vec3f { var p = array<vec3f, 6>(${LEVELS.map(lin).join(',')}); let x = f32(min(l, 4u)) * 1.25; let i = min(i32(x), 4); return mix(p[i], p[i + 1], x - f32(i)); }`;

const SPRAY = `
struct CU { planes: array<vec4f, 6>, cam: vec4f, t: vec4f, k: vec4f, n: vec4u, cap: vec4u, act: vec4f };
@group(0) @binding(0) var<uniform> cu: CU;
@group(0) @binding(1) var<storage, read> args: array<u32>;
@group(0) @binding(2) var<storage, read> list: array<vec2u>;
@group(0) @binding(3) var<storage, read_write> lv: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let l = g.y; if (g.x >= min(args[l * 8u + 1u], cu.cap[l])) { return; }
  let s = list[cu.n[l + 1u] + g.x].y >> 5u; if (s < arrayLength(&lv)) { lv[s] = l; } }`;

const ACC =
  FULL +
  `
struct U { res: vec4f, j: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var hist: texture_2d<f32>;
@group(0) @binding(3) var mv: texture_2d<f32>;
@group(0) @binding(4) var sm: sampler;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let uv = p.xy / u.res.zw; let sp = uv * u.res.xy + u.j.xy; let b = vec2i(floor(sp)); let mx = vec2i(u.res.xy) - 1;
  var acc = vec3f(0.0); var ws = 0.0; var wide = vec3f(0.0); var ww = 0.0; var lo = vec3f(9.0); var hi = vec3f(-9.0); var zn = 1e9; var zq = clamp(b, vec2i(0), mx); var conf = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = b + vec2i(x, y); let q = clamp(o, vec2i(0), mx); let s = textureLoad(src, q, 0); let d = vec2f(o) + 0.5 - sp; let d2 = dot(d, d);
    let w = exp(-4.0 * d2); let w2 = exp(-2.0 * d2); acc += s.rgb * w; ws += w; wide += s.rgb * w2; ww += w2; conf = max(conf, w);
    lo = min(lo, s.rgb); hi = max(hi, s.rgb); if (s.a < zn) { zn = s.a; zq = q; } } }
  wide /= ww; let cur = mix(wide, acc / max(ws, 1e-5), saturate(conf * 3.0));
  let h = uv + textureLoad(mv, zq, 0).xy;
  if (u.j.z <= 0.0 || any(h < vec2f(0.0)) || any(h > vec2f(1.0))) { return vec4f(wide, 1.0); }
  var o = textureSampleLevel(hist, sm, h, 0.0).rgb;
  if (u.j.w < 0.5) { o = clamp(o, lo, hi); }
  return vec4f(mix(o, cur, clamp(u.j.z * conf * 1.3, 0.0, 0.8)), 1.0);
}`;
const SHOW =
  FULL +
  `@group(0) @binding(0) var src: texture_2d<f32>;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { return vec4f(textureLoad(src, vec2i(p.xy), 0).rgb, 1.0); }`;

const shaderFor = (id) =>
  HEAD +
  (id === 'lod' ? IDS + LOD : LEAF) +
  `
fn shade(q: vec2i, uv: vec2f, I: vec4f, A: vec4f, z: f32) -> vec3f { ${BODY[id]} }
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = vec2i(p.xy); let uv = p.xy / u.res.xy; let I = textureLoad(tInd, q, 0);
  if (I.a <= 0.0 || I.a > 5000.0) { return vec4f(${id === 'bounce' ? 'vec3f(0.0)' : 'sky(uv)'}, 60000.0); }
  return vec4f(saturate(shade(q, uv, I, textureLoad(tAlb, q, 0), I.a)), I.a);
}`;

const states = new WeakMap();
function state(ctx) {
  let S = states.get(ctx);
  if (S) return S;
  S = { ok: false, pipes: {} };
  states.set(ctx, S);
  try {
    const r = ctx.ctrl?.engine?.renderer,
      pc = r?.post;
    if (
      !r ||
      !pc ||
      !r.device ||
      !Array.isArray(r.gbuf) ||
      r.gbuf.length !== 5 ||
      r.gbuf.some((t, i) => t.format !== GB[i]) ||
      !Array.isArray(r.gview) ||
      !Array.isArray(r.features) ||
      !r.format ||
      !r.frameData ||
      !r.temporal ||
      !r.jit ||
      !pc.u
    )
      return S;
    const any = (re) => ctx.find(re).length > 0;
    if (
      !any(
        loose('@location(1) nrm: vec4f, @location(2) ind: vec4f, @location(3) alb: vec4f, @location(4) mv: vec4f'),
      ) ||
      !any(loose('return vec4f(sqrt(saturate('))
    )
      return S;
    Object.assign(S, { ok: true, r, pc, g: ctx.gpu(r.device), ctx });
    const G = r.gs;
    if (G && G.on && G.ids && G.cl && G.list && G.nC > 0 && G.cl.size === G.nC * 128) {
      const X = G.eng,
        cull = codeOf(ctx, G.p_cull);
      const ids = !X || has(codeOf(ctx, X.live?.[0]?.P?.job?.pipe), '& 0xfffffu');
      if (
        ids &&
        has(cull, 'struct C { c: vec4f, e: vec4f, g0: vec3f, b0: u32, g1: vec3f, tpp: u32, r: array<u32, 16> }')
      ) {
        S.G = G;
        S.lod = has(cull, 'b = cl[i].r[9u + L];', 'for (var k = 0u; k < 4u; k++)');
        S.packed = has(cull, 'list[i] = vec4u(L, count, b, 0u);');
        if (G.packed && !S.packed) S.lod = false;
      }
    }
    const K = r.features.find((f) => f && f.leaves && f.sprays && f.pRes && f.vis instanceof Map);
    if (K && K.on && has(codeOf(ctx, K.pRes), 'struct Leaf { a: vec4u, b: vec4u }', '& 0x7fffffffu) - 1u')) {
      S.K = K;
      S.sprayLod = !!(
        K.cu &&
        K.args &&
        K.list &&
        K.cap &&
        has(
          codeOf(ctx, K.pCull),
          'struct CU { planes: array<vec4f, 6>, cam: vec4f, t: vec4f, k: vec4f, n: vec4u, cap: vec4u, act: vec4f }',
          'args[lod * 8u + 1u]',
          'i << 5u',
        )
      );
      S.leafGain = has(codeOf(ctx, K.pRes), 'gInd = ind * T_.a.w;') && K.tuneA?.[3] > 0 ? 1 / K.tuneA[3] : 1;
    }
  } catch {
    S.ok = false;
  }
  return S;
}

function build(S, id) {
  const g = S.g,
    N = g.N.GPUDevice,
    d = g.dev;
  S.L ||= N.createBindGroupLayout.call(d, {
    entries: Array.from({ length: 18 }, (_, binding) => ({
      binding,
      visibility: 2,
      ...(binding === 0
        ? { buffer: {} }
        : binding === 8
          ? { sampler: {} }
          : binding > 12
            ? { buffer: { type: 'read-only-storage' } }
            : { texture: { sampleType: binding > 8 && binding < 12 ? 'uint' : 'float' } }),
    })),
  });
  const pipe = (code, format, layout = 'auto') => {
    const m = g.mod(code);
    return N.createRenderPipelineAsync.call(d, {
      layout,
      vertex: { module: m, entryPoint: 'vs' },
      fragment: { module: m, entryPoint: 'fs', targets: [{ format }] },
    });
  };
  S.base ||= (async () => {
    [S.acc, S.show] = await Promise.all([pipe(ACC, 'rgba16float'), pipe(SHOW, S.r.format)]);
    S.u = g.buf(128, 0x48);
    S.U = new Float32Array(32);
    S.a = g.buf(32, 0x48);
    S.A = new Float32Array(8);
    S.sm = N.createSampler.call(d, { magFilter: 'linear', minFilter: 'linear' });
    const one = (format, data) => {
      const t = g.tex(1, 1, format, 6);
      g.q.writeTexture({ texture: t }, data, { bytesPerRow: data.byteLength }, [1, 1]);
      return g.view(t);
    };
    S.one = one('rgba16float', new Uint16Array([0x3c00, 0x3c00, 0x3c00, 0x3c00]));
    S.zero = one('rgba8unorm', new Uint8Array(4));
    S.zeroU = one('rgba32uint', new Uint32Array(4));
    S.none = g.buf(256, 0x80);
  })();
  return (S.pipes[id] ||= (async () => {
    const [p] = await Promise.all([
      pipe(shaderFor(id), 'rgba16float', N.createPipelineLayout.call(d, { bindGroupLayouts: [S.L] })),
      S.base,
    ]);
    if (id === 'lod') {
      S.own = ownLevels(S);
      if (S.sprayLod) {
        S.spray = await N.createComputePipelineAsync.call(d, {
          layout: 'auto',
          compute: { module: g.mod(SPRAY), entryPoint: 'main' },
        });
        S.sprayL = g.buf(Math.max(16, Math.ceil(S.K.sprays.size / 112) * 4), 0x80);
        S.sprayG = group(S, g.N.GPUComputePipeline.getBindGroupLayout.call(S.spray, 0), [
          buf(S.K.cu),
          buf(S.K.args),
          buf(S.K.list),
          buf(S.sprayL),
        ]);
      }
    }
    return p;
  })());
}

function ownLevels(S) {
  const spans = S.G.b8spans,
    groups = S.r.b8lod?.groups;
  if (typeof spans?.get !== 'function' || !Array.isArray(groups)) return null;
  const a = new Uint32Array(S.G.nC);
  let any = false;
  for (const G of groups) {
    if (!Array.isArray(G?.objs) || !Array.isArray(G.keep)) continue;
    const top = Math.max(3, ...G.keep);
    G.objs.forEach((L, k) => {
      const v = 1 + Math.min(4, Math.floor((G.keep[k] / top) * 4 + 0.5));
      for (const o of L || []) {
        const s = spans.get(o);
        if (s && s[0] + s[1] <= a.length) {
          a.fill(v, s[0], s[0] + s[1]);
          any = true;
        }
      }
    });
  }
  if (!any) return null;
  const b = S.g.buf(a.byteLength, 0x88);
  S.g.write(b, 0, a);
  return b;
}
const buf = (buffer) => ({ buffer });
const group = (S, layout, res) =>
  S.g.group(
    layout,
    res.map((resource, binding) => ({ binding, resource })),
  );
const lay = (S, p) => S.g.N.GPURenderPipeline.getBindGroupLayout.call(p, 0);

function targets(S, ow, oh) {
  const { r, g } = S;
  if (S.T && S.T.w === r.w && S.T.h === r.h && S.T.ow === ow && S.T.oh === oh) return S.T;
  drop(S);
  const mk = (w, h) => {
    const t = g.N.GPUDevice.createTexture.call(g.dev, { size: [w, h], format: 'rgba16float', usage: 20 });
    return { t, v: g.view(t) };
  };
  S.T = { w: r.w, h: r.h, ow, oh, src: mk(r.w, r.h), h2: [mk(ow, oh), mk(ow, oh)], k: 0, n: 0, held: 0 };
  return S.T;
}
function drop(S) {
  if (S.T) for (const x of [S.T.src, ...S.T.h2]) S.g.N.GPUTexture.destroy.call(x.t);
  S.T = null;
}

function draw(S, out) {
  const { r, pc, g, id, G, K } = S,
    T = targets(S, out.w, out.h),
    F = r.frameData,
    tm = r.temporal,
    enc = out.encoder;
  const E = g.N.GPUCommandEncoder,
    P = g.N.GPURenderPassEncoder,
    Q = g.N.GPUComputePassEncoder;
  const gth = pc.gh && pc.gh[pc.k]?.v,
    gain = pc.meterOn && pc.meterH?.[pc.k]?.v;
  const leaf = K && K.cur?.view,
    X = G && G.engOn && G.eng,
    att = X && X.views?.[0];
  const spray = id === 'lod' && leaf && S.spray;
  const sun = r.env?.sunDir?.length >= 3 ? r.env.sunDir : [0.5, 0.8, 0.3];
  S.U.set([
    r.w,
    r.h,
    T.ow,
    T.oh,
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
    pc.u[10] || 1,
    0.085,
    1.5,
    1.3,
    gth ? pc.u[18] || 0.0001 : 0,
    S.leafGain || 1,
    pc.u[17] ?? 1,
    0,
    att ? 1 : 0,
    leaf && (id !== 'lod' || spray) ? 1 : 0,
    S.packed ? 1 : 0,
    0,
    sun[0],
    sun[1],
    sun[2],
    0,
  ]);
  g.write(S.u, 0, S.U);
  const all = [
    buf(S.u),
    r.gview[0],
    r.gview[1],
    r.gview[2],
    r.gview[3],
    pc.lit?.v || r.gview[0],
    gth || S.one,
    gain || S.one,
    S.sm,
    leaf || S.zeroU,
    G?.idv || S.zeroU,
    att || S.zeroU,
    (X && X.bg === X.bg1 && X.mv) || S.zero,
    buf(K ? K.leaves : S.none),
    buf(G ? G.cl : S.none),
    buf(G ? G.list : S.none),
    buf(S.sprayL || S.none),
    buf(S.own || S.none),
  ];
  if (spray) {
    const c = E.beginComputePass.call(enc);
    Q.setPipeline.call(c, S.spray);
    Q.setBindGroup.call(c, 0, S.sprayG);
    Q.dispatchWorkgroups.call(c, Math.min(65535, Math.ceil(Math.max(K.cap[0], K.cap[1], K.cap[2]) / 64)), 3);
    Q.end.call(c);
  }
  const run = (p, v, b) => {
    const e = E.beginRenderPass.call(enc, { colorAttachments: [{ view: v, loadOp: 'clear', storeOp: 'store' }] });
    P.setPipeline.call(e, p);
    P.setBindGroup.call(e, 0, b);
    P.draw.call(e, 3);
    P.end.call(e);
  };
  run(S.pipe, T.src.v, group(S, S.L, all));
  if (tm.reset || tm.frames === 0) T.n = 0;
  const still = tm.still && T.n > 0;
  T.held = still ? T.held + 1 : 0;
  S.A.set([
    r.w,
    r.h,
    T.ow,
    T.oh,
    (-r.jit[0] * r.w) / 2,
    (r.jit[1] * r.h) / 2,
    T.n ? Math.max(still ? 0.04 : 0.12, 1 / (T.n + 1), still ? 1 / (T.held + 2) : 0) : 0,
    T.held > 8 ? 1 : 0,
  ]);
  g.write(S.a, 0, S.A);
  const a = T.h2[T.k],
    b = T.h2[T.k ^ 1];
  T.k ^= 1;
  T.n++;
  run(S.acc, a.v, group(S, lay(S, S.acc), [buf(S.a), T.src.v, b.v, r.gview[4], S.sm]));
  run(S.show, out.view, group(S, lay(S, S.show), [a.v]));
}

function mode(id, more = {}, need = () => true) {
  return {
    id,
    base: 'normal',
    ...more,
    async available(ctx) {
      const S = state(ctx);
      if (!S.ok || !need(S)) return false;
      await build(S, id);
      return true;
    },
    async enter(ctx) {
      const S = state(ctx);
      S.pipe = await build(S, id);
      S.id = id;
      const cache = S.r.spdStill;
      if (cache && cache.on === true) {
        S.cache = cache;
        cache.on = false;
      }
    },
    overlay(ctx, out) {
      draw(state(ctx), out);
    },
    leave(ctx) {
      const S = state(ctx);
      if (S.cache) {
        S.cache.on = true;
        S.cache = null;
      }
      drop(S);
    },
  };
}

export default {
  geometry: {
    pass(p) {
      return p.depth === 'depth32float' && !p.readOnly && (p.colors.length === 0 || /uint$/.test(p.colors[0] || ''));
    },
  },
  modes: [
    mode(
      'lod',
      { about: 'How finely plants, stone and bark are drawn; gray parts keep one fixed mesh' },
      (S) => !!(S.G && S.lod),
    ),
    mode('albedo'),
    mode('lighting'),
    mode('bounce', { about: 'Only indirect light: sky light and light bounced off other surfaces' }),
    mode('normals'),
  ],
};
