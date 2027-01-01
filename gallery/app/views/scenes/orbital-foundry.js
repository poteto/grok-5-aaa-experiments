const FULL = `@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }\n`;

const COMMON = `
struct U { r: vec4f, u: vec4f, f: vec4f, c: vec4f, s: vec4f, k: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var tD: texture_2d<f32>;
@group(0) @binding(2) var tN: texture_2d<f32>;
@group(0) @binding(3) var tA: texture_2d<f32>;
@group(0) @binding(4) var tE: texture_2d<f32>;
@group(0) @binding(5) var tS: texture_2d<u32>;
@group(0) @binding(6) var tI: texture_2d<u32>;
@group(0) @binding(7) var tM: texture_2d<f32>;
fn lim(p: vec2i) -> vec2i { return clamp(p, vec2i(0), vec2i(u.s.xy) - 1); }
fn Z(p: vec2i) -> f32 { let z = textureLoad(tD, lim(p), 0).x; return select(z, 0.0, z > 1e8 || z <= 0.0); }
fn rayV(p: vec2f) -> vec3f { let n = p / u.s.xy * 2.0 - 1.0; return vec3f(n.x * u.r.w, -n.y * u.u.w, 1.0); }
fn toV(v: vec3f) -> vec3f { return vec3f(dot(v, u.r.xyz), dot(v, u.u.xyz), dot(v, u.f.xyz)); }
fn P(p: vec2i, z: f32) -> vec3f { return rayV(vec2f(p) + 0.5) * z; }
fn side(p: vec2i, d: vec2i, z: f32) -> vec3f {
  let a = Z(p + d); let b = Z(p - d); let c = P(p, z);
  if (a <= 0.0 && b <= 0.0) { return P(p + d, z) - c; }
  if (b <= 0.0 || (a > 0.0 && abs(a - z) <= abs(b - z))) { return P(p + d, a) - c; }
  return c - P(p - d, b);
}
fn geoN(p: vec2i, z: f32) -> vec3f {
  var n = cross(side(p, vec2i(1, 0), z), side(p, vec2i(0, 1), z));
  let l = length(n); let v = -normalize(P(p, z));
  if (!(l > 0.0)) { return v; }
  n /= l; return select(n, -n, dot(n, v) < 0.0);
}
fn shadeN(p: vec2i, z: f32) -> vec3f {
  let w = textureLoad(tN, lim(p), 0).xyz; let l = length(w);
  if (!(l > 0.1)) { return geoN(p, z); }
  var n = toV(w / l); let v = -normalize(P(p, z));
  if (dot(n, v) < -0.25 || (dot(n, v) < 0.0 && dot(n, geoN(p, z)) < 0.0)) { n = -n; }
  let d = dot(n, v);
  if (d < 0.0) { n = normalize(n - v * (d - 0.02)); }
  return n;
}
fn light(n: vec3f, v: vec3f) -> f32 {
  let k = max(dot(n, normalize(vec3f(-0.55, 0.7, -0.45))), 0.0);
  let h = max(dot(n, v), 0.0);
  let fl = max(dot(n, normalize(vec3f(0.8, -0.1, -0.5))), 0.0);
  return 0.16 + 0.12 * (n.y * 0.5 + 0.5) + 0.55 * k + 0.2 * h * h + 0.1 * fl;
}
fn ign(f: vec2f) -> f32 { return fract(52.9829189 * fract(dot(f, vec2f(0.06711056, 0.00583715)))); }
fn occ(p: vec2i, z: f32, n: vec3f) -> f32 {
  let c = P(p, z); let r = u.s.y * 0.04; let wr = r / u.s.y * 2.0 * u.u.w * z; let a0 = ign(vec2f(p)) * 6.2832; var o = 0.0;
  for (var i = 0; i < 10; i++) {
    let t = (f32(i) + 0.5) / 10.0; let a = a0 + f32(i) * 2.39996;
    let q = p + vec2i(vec2f(cos(a), sin(a)) * (r * t * t + 1.5)); let zq = Z(q);
    if (zq > 0.0) { let d = P(q, zq) - c; let l = length(d); o += max(dot(n, d / max(l, 1e-9)) - 0.15, 0.0) * (1.0 - smoothstep(wr * 0.6, wr * 1.6, l)); }
  }
  return clamp(1.0 - o * 0.2, 0.0, 1.0);
}
fn enc(c: vec3f) -> vec3f { let x = clamp(c, vec3f(0), vec3f(1)); return select(1.055 * pow(x, vec3f(1.0 / 2.4)) - 0.055, x * 12.92, x < vec3f(0.0031308)); }
fn back(f: vec2f) -> vec3f { return mix(vec3f(0.105, 0.11, 0.12), vec3f(0.06, 0.062, 0.068), f.y / u.s.w); }
fn hash(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn edge(p: vec2i, z: f32) -> f32 {
  var e = 0.0;
  for (var i = 0; i < 4; i++) { let s = 1 - 2 * (i & 1); let q = Z(p + select(vec2i(0, s), vec2i(s, 0), i < 2)); if (q <= 0.0 || q > z * 1.06) { e = 1.0; } }
  return e;
}
fn key(p: vec2i) -> u32 { let s = textureLoad(tS, lim(p), 0); let i = textureLoad(tI, lim(p), 0).x; return hash(s.x * 7919u + s.w * 104729u + (i >> 16u) * 31u); }
`;

const RAMP = ['#e8452c', '#f59a23', '#e8d53a', '#5cc46a', '#2f9fd8', '#5b5bd6'];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const v3 = (h) =>
  `vec3f(${rgb(h)
    .map((x) => x.toFixed(3))
    .join(',')})`;

const LOOKS = {
  albedo: `if (z > 0.0) { let a = textureLoad(tA, p, 0).rgb; o = enc(a * a); }`,
  normals: `if (z > 0.0) { let n = shadeN(p, z); o = vec3f(n.xy, -n.z) * 0.5 + 0.5; }`,
  wireframe: `o = vec3f(0.03, 0.034, 0.042);
    if (z > 0.0) {
      let n = geoN(p, z); let v = -normalize(P(p, z)); let l = clamp(light(n, v), 0.0, 1.2);
      let w = textureLoad(tM, p, 0).xy;
      let fill = o + vec3f(0.11, 0.125, 0.15) * l;
      let ink = vec3f(0.80, 0.92, 1.0) * (0.45 + 0.75 * l);
      let k = max(w.x * mix(1.0, 0.45, smoothstep(0.3, 1.0, w.y)), edge(p, z) * 0.8);
      o = mix(fill, ink, k); }`,
  lod: `if (z > 0.0) {
    var ramp = array<vec3f, 6>(${RAMP.map(v3).join(',')});
    let n = shadeN(p, z); let v = -normalize(P(p, z)); let m = textureLoad(tM, p, 0);
    var acc = 0.0; var ws = 0.0; let k = key(p); let st = max(i32(u.s.y / 240.0), 1);
    for (var i = -2; i <= 2; i++) { for (var j = -2; j <= 2; j++) {
      let q = lim(p + vec2i(i, j) * st);
      if (key(q) == k && abs(Z(q) - z) < z * 0.05) { acc += textureLoad(tM, q, 0).z; ws += 1.0; } } }
    let x = clamp((acc / max(ws, 1.0) + 9.0) / 9.0, 0.0, 1.0) * 5.0; let i0 = min(i32(x), 4);
    let c = mix(ramp[i0], ramp[i0 + 1], x - f32(i0));
    o = c * (0.3 + 1.0 * light(n, v)) * mix(0.55, 1.0, occ(p, z, n)) * (1.0 - 0.22 * m.x * (1.0 - m.y)) * (1.0 - 0.5 * edge(p, z)); }`,
  clay: `o = mix(vec3f(0.17, 0.175, 0.185), vec3f(0.085, 0.087, 0.092), f.y / u.s.w);
    if (z > 0.0) { let n = shadeN(p, z); let v = -normalize(P(p, z)); let a = occ(p, z, geoN(p, z));
      let x = vec3f(0.62, 0.60, 0.57) * max(light(n, v) - 0.1, 0.05) * a * a * 1.3;
      o = enc(clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0), vec3f(1))); }`,
  depth: `o = vec3f(0.0);
    if (z > 0.0) { o = vec3f(0.06 + 0.92 * (1.0 - clamp(log(z / u.k.y) / log(6.0), 0.0, 1.0))); }`,
  colliders: `o = vec3f(0.05, 0.055, 0.065);
    if (z > 0.0) { let n = shadeN(p, z); let v = -normalize(P(p, z));
      o = vec3f(0.30, 0.32, 0.36) * (0.25 + 1.0 * light(n, v)) * mix(0.5, 1.0, occ(p, z, n)); o = mix(o, vec3f(0.42, 0.46, 0.52), edge(p, z) * 0.5); }`,
};

const lookCode = (id) =>
  FULL +
  COMMON +
  `@fragment fn fs(@builtin(position) f: vec4f) -> @location(0) vec4f {
  let p = lim(vec2i(f.xy / u.s.zw * u.s.xy)); let z = Z(p); var o = back(f.xy);
  ${LOOKS[id]}
  return vec4f(o, 1.0); }`;

const NEUTRAL =
  FULL +
  `
@group(0) @binding(0) var tE: texture_2d<f32>;
struct O { @location(0) a: vec4f, @location(1) e: vec4f, @location(2) l: vec4f };
@fragment fn fs(@builtin(position) f: vec4f) -> O {
  let e = textureLoad(tE, vec2i(f.xy), 0);
  return O(vec4f(vec3f(0.7071), 0.0), vec4f(0.0, 0.0, 0.0, e.a), vec4f(0.0, 0.0, 0.1, 0.0));
}`;

const MASK =
  FULL +
  `
@group(0) @binding(0) var tD: texture_2d<f32>;
@fragment fn fs(@builtin(position) f: vec4f) -> @location(0) vec4f {
  let z = textureLoad(tD, vec2i(f.xy), 0).x;
  if (z > 0.0 && z < 1e8) { discard; }
  return vec4f(0.0, 0.0, 0.0, 1.0);
}`;

const SHAPES = `
struct U { r: vec4f, u: vec4f, f: vec4f, c: vec4f, s: vec4f, k: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var tD: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> S: array<vec4f>;
struct V { @builtin(position) pos: vec4f, @location(0) q: vec3f, @location(1) n: vec3f, @location(2) @interpolate(flat) c: vec4f, @location(3) g: vec2f };
fn toV(v: vec3f) -> vec3f { return vec3f(dot(v, u.r.xyz), dot(v, u.u.xyz), dot(v, u.f.xyz)); }
fn clip(q: vec3f) -> vec4f { return vec4f(q.x / u.r.w, q.y / u.u.w, 0.02, q.z); }
const NU = 16u; const NV = 12u;
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let A = S[ii * 5u]; let B = S[ii * 5u + 1u]; let C = S[ii * 5u + 2u]; let D = S[ii * 5u + 3u]; let E = S[ii * 5u + 4u];
  var o: V; o.c = vec4f(E.rgb, B.w);
  let quad = vi / 6u; let k = vi % 6u;
  let cx = select(0u, 1u, k == 1u || k == 2u || k == 4u); let cy = select(0u, 1u, k == 2u || k == 4u || k == 5u);
  var w: vec3f; var n: vec3f;
  if (B.w < 0.5) {
    let i = quad % NU + cx; let j = quad / NU + cy;
    var ax = B.xyz - A.xyz; let L = length(ax); ax = select(vec3f(0, 1, 0), ax / max(L, 1e-6), L > 1e-5);
    let t = normalize(cross(ax, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(ax.y) > 0.9))); let b = cross(ax, t);
    let th = f32(i) / f32(NU) * 6.2831853;
    let up = j >= NV / 2u; let jj = select(f32(j), f32(j - 1u), j > NV / 2u);
    let ph = (jj / f32(NV - 1u) - 0.5) * 3.14159265;
    n = (t * cos(th) + b * sin(th)) * cos(ph) + ax * sin(ph);
    w = select(A.xyz, B.xyz, j > NV / 2u) + n * A.w;
    o.g = vec2f(f32(i) / 2.0, f32(j) / 3.0);
  } else {
    let face = quad % 6u; let s = select(-1.0, 1.0, (face & 1u) == 1u);
    let a = f32(cx) * 2.0 - 1.0; let b = f32(cy) * 2.0 - 1.0;
    var l = vec3f(s, a, b); var m = vec3f(s, 0, 0);
    if (face / 2u == 1u) { l = vec3f(a, s, b); m = vec3f(0, s, 0); }
    if (face / 2u == 2u) { l = vec3f(a, b, s); m = vec3f(0, 0, s); }
    w = A.xyz + B.xyz * l.x + C.xyz * l.y + D.xyz * l.z; n = normalize(B.xyz * m.x + C.xyz * m.y + D.xyz * m.z);
    o.g = vec2f(f32(cx), f32(cy)) * 4.0;
    if (quad >= 6u) { w = A.xyz; }
  }
  o.q = toV(w - u.c.xyz); o.n = toV(n); o.pos = clip(o.q);
  return o;
}
@fragment fn fs(i: V) -> @location(0) vec4f {
  let p = clamp(vec2i(i.pos.xy / u.s.zw * u.s.xy), vec2i(0), vec2i(u.s.xy) - 1);
  let z = textureLoad(tD, p, 0).x;
  let v = -normalize(i.q); let n = normalize(i.n);
  let fw = max(fwidth(i.g), vec2f(1e-4)); let d = abs(fract(i.g - 0.5) - 0.5) / fw;
  let line = (1.0 - smoothstep(0.4, 1.4, min(d.x, d.y))) * (1.0 - smoothstep(0.25, 0.6, max(fw.x, fw.y)));
  if (dot(n, v) < -0.02) { discard; }
  let rim = pow(1.0 - max(dot(n, v), 0.0), 2.5);
  let hid = select(0.0, 1.0, z > 0.0 && z < 1e8 && i.q.z > z + 0.06);
  let a = clamp(0.2 + 0.8 * rim + 0.45 * line, 0.0, 0.95) * mix(1.0, 0.45, hid);
  let c = i.c.rgb * (0.75 + 0.5 * max(dot(n, normalize(vec3f(-0.5, 0.7, -0.5))), 0.0));
  return vec4f(c * a, a);
}`;

const LINES = `
struct U { r: vec4f, u: vec4f, f: vec4f, c: vec4f, s: vec4f, k: vec4f };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var tD: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> S: array<vec4f>;
struct V { @builtin(position) pos: vec4f, @location(0) z: f32, @location(1) c: vec4f, @location(2) x: f32 };
fn toV(v: vec3f) -> vec3f { return vec3f(dot(v, u.r.xyz), dot(v, u.u.xyz), dot(v, u.f.xyz)); }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> V {
  let A = S[ii * 3u]; let B = S[ii * 3u + 1u]; let C = S[ii * 3u + 2u];
  var a = toV(A.xyz - u.c.xyz); var b = toV(B.xyz - u.c.xyz);
  var o: V; o.c = C;
  if (a.z < 0.05 && b.z < 0.05) { o.pos = vec4f(2, 2, 2, 1); return o; }
  if (a.z < 0.05) { a = mix(a, b, (0.05 - a.z) / (b.z - a.z)); }
  if (b.z < 0.05) { b = mix(b, a, (0.05 - b.z) / (a.z - b.z)); }
  let sa = a.xy / a.z / vec2f(u.r.w, u.u.w); let sb = b.xy / b.z / vec2f(u.r.w, u.u.w);
  var d = (sb - sa) * u.s.zw; d = d / max(length(d), 1e-5);
  let end = vi == 1u || vi == 2u || vi == 4u; let sd = select(-1.0, 1.0, vi == 2u || vi == 4u || vi == 5u);
  let wpx = A.w * max(u.s.w / 720.0, 0.75);
  let s = select(sa, sb, end) + vec2f(-d.y, d.x) * sd * wpx * 2.0 / u.s.zw;
  o.z = select(a.z, b.z, end); o.x = sd; o.pos = vec4f(s, 0.5, 1.0);
  return o;
}
@fragment fn fs(i: V) -> @location(0) vec4f {
  let p = clamp(vec2i(i.pos.xy / u.s.zw * u.s.xy), vec2i(0), vec2i(u.s.xy) - 1);
  let z = textureLoad(tD, p, 0).x;
  let hid = select(1.0, 0.35, z > 0.0 && z < 1e8 && i.z > z + 0.08);
  let a = i.c.a * hid * (1.0 - smoothstep(0.5, 1.0, abs(i.x)));
  return vec4f(i.c.rgb * a, a);
}`;

const S = { halves: [], tl: null, undo: [], kits: new Map() };

function half(ctx, win, inner) {
  const fx = win && win.__fx,
    c = fx && fx.ctx;
  if (
    !c ||
    typeof fx.geometry !== 'function' ||
    typeof fx.encode !== 'function' ||
    !c.film ||
    !Array.isArray(c.film.shots)
  )
    return null;
  return { win, fx, c, inner, f: null, dev: null };
}

const inside = (t) => !!S.tl && S.tl.seg(S.tl.clamp(t || 0)) === 1 && !!S.halves[1];
const shownHalf = (ctx) => S.halves[inside(ctx.host.time) ? 1 : 0];
const halfOf = (win) => S.halves.find((h) => h && h.win === win) || null;
const live = (p) => p.tris > 0;

function hush() {
  for (const h of S.halves) {
    const b = h && h.win.__budget;
    if (!b || typeof b.frame !== 'function') continue;
    const f = b.frame,
      w = function (x) {
        return f.call(
          this,
          x && x.frameMs !== undefined ? { ...x, samples: [], gpuMs: null, frameMs: 0, inFlight: 0, gap: true } : x,
        );
      };
    b.frame = w;
    S.undo.push(() => {
      if (b.frame === w) b.frame = f;
    });
  }
}
function watch(fn) {
  S.err = null;
  S.miss = 0;
  S.hit = false;
  hush();
  for (const h of S.halves) {
    if (!h) continue;
    h.f = null;
    h.armed = false;
    const fx = h.fx,
      g = fx.geometry,
      e = fx.encode;
    const G = function (f) {
      h.f = f;
      h.armed = true;
      return g.apply(this, arguments);
    };
    const E = function (enc, f) {
      h.f = f;
      h.armed = false;
      const r = e.apply(this, arguments);
      if (fn)
        try {
          fn(h, enc, f);
        } catch (x) {
          S.err = x;
        }
      return r;
    };
    fx.geometry = G;
    fx.encode = E;
    S.undo.push(() => {
      if (fx.geometry === G) fx.geometry = g;
      if (fx.encode === E) fx.encode = e;
    });
  }
}
function unwatch() {
  for (const u of S.undo.splice(0).reverse()) u();
  for (const h of S.halves) if (h) h.f = null;
}
function check() {
  if (S.err) {
    const e = S.err;
    S.err = null;
    throw e;
  }
  if (S.hit) S.miss = 0;
  else if (++S.miss > 30) throw new Error('frame not found');
  S.hit = false;
}

function kit(ctx, dev) {
  const g = ctx.gpu(dev),
    N = g.N,
    D = N.GPUDevice;
  dev = g.dev || dev;
  let k = S.kits.get(dev);
  if (k) return k;
  k = { g, N, D, dev, pipes: new Map(), groups: new WeakMap() };
  k.ub = g.buf(96, 0x48);
  k.U = new Float32Array(24);
  const tex = (binding, sampleType) => ({ binding, visibility: 3, texture: { sampleType } });
  k.L = D.createBindGroupLayout.call(dev, {
    entries: [
      { binding: 0, visibility: 3, buffer: {} },
      tex(1, 'unfilterable-float'),
      tex(2, 'unfilterable-float'),
      tex(3, 'unfilterable-float'),
      tex(4, 'unfilterable-float'),
      tex(5, 'uint'),
      tex(6, 'uint'),
      tex(7, 'unfilterable-float'),
    ],
  });
  k.PL = D.createPipelineLayout.call(dev, { bindGroupLayouts: [k.L] });
  k.L2 = D.createBindGroupLayout.call(dev, {
    entries: [
      { binding: 0, visibility: 3, buffer: {} },
      tex(1, 'unfilterable-float'),
      { binding: 2, visibility: 3, buffer: { type: 'read-only-storage' } },
    ],
  });
  k.PL2 = D.createPipelineLayout.call(dev, { bindGroupLayouts: [k.L2] });
  k.make = (name, desc) => {
    if (!k.pipes.has(name))
      k.pipes.set(
        name,
        D.createRenderPipelineAsync.call(dev, desc()).then((p) => {
          k[name] = p;
          return p;
        }),
      );
    return k.pipes.get(name);
  };
  k.draw = (enc, atts, pipe, group, n = 3, m = 1) => {
    const R = N.GPURenderPassEncoder,
      p = N.GPUCommandEncoder.beginRenderPass.call(enc, { colorAttachments: atts });
    R.setPipeline.call(p, pipe);
    R.setBindGroup.call(p, 0, group);
    R.draw.call(p, n, m);
    R.end.call(p);
  };
  S.kits.set(dev, k);
  return k;
}
const devOf = (ctx, h) => {
  if (!h.dev) {
    const r = ctx.pipes().find((x) => x.win === h.win);
    h.dev = (r && ctx.gpu(r.dev).dev) || (r && r.dev) || ctx.device;
  }
  return h.dev;
};
const fmtOf = (ctx) => (ctx.keep.canvases[0] && ctx.keep.canvases[0].conf.format) || 'bgra8unorm';
const pipeDesc = (k, code, layout, targets) => {
  const m = k.g.mod(code);
  return { layout, vertex: { module: m, entryPoint: 'vs' }, fragment: { module: m, entryPoint: 'fs', targets } };
};
const look = (ctx, k, id) => k.make(id, () => pipeDesc(k, lookCode(id), k.PL, [{ format: fmtOf(ctx) }]));

function ok(T) {
  return T && T.views && T.depth && T.normal && T.albedo && T.emission && T.source && T.id && T.motion && T.lobes;
}

function frameU(k, f, w, h) {
  const c = f.camera,
    T = f.targets,
    ty = c.tanHalfY;
  k.U.set([
    ...c.right,
    ty * c.aspect,
    ...c.up,
    ty,
    ...c.forward,
    0,
    ...c.position,
    f.t,
    T.width,
    T.height,
    w,
    h,
    f.exposure || 1,
    Math.max(
      0.1,
      (c.target &&
        Math.hypot(c.target[0] - c.position[0], c.target[1] - c.position[1], c.target[2] - c.position[2]) / 2.2) ||
        1,
    ),
    0,
    0,
  ]);
  k.g.write(k.ub, 0, k.U);
}
function groupOf(k, T) {
  let g = k.groups.get(T);
  if (!g) {
    const v = (t) => k.g.view(t);
    g = k.g.group(
      k.L,
      [{ buffer: k.ub }, v(T.depth), v(T.normal), v(T.albedo), v(T.emission), v(T.source), v(T.id), v(T.motion)].map(
        (resource, binding) => ({ binding, resource }),
      ),
    );
    k.groups.set(T, g);
  }
  return g;
}

function present(ctx, t, id) {
  const h = shownHalf(ctx),
    f = h && h.f;
  if (!f || !ok(f.targets)) return null;
  const k = kit(ctx, t.device);
  if (!k[id]) return null;
  S.hit = true;
  frameU(k, f, t.w, t.h);
  k.draw(
    t.encoder,
    [{ view: t.view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
    k[id],
    groupOf(k, f.targets),
  );
  return { k, h, f };
}

const have = () => !!S.halves[0];
const shown = (id, more = {}) => ({
  id,
  base: 'normal',
  available: have,
  async enter(ctx) {
    await look(ctx, kit(ctx, ctx.device), id);
    watch();
  },
  leave() {
    unwatch();
  },
  after: check,
  overlay(ctx, t) {
    present(ctx, t, id);
  },
  ...more,
});

function grab(code, re) {
  const m = re.exec(code);
  return m ? m[0] : null;
}
function fnText(ctx, m, name) {
  const f = m.fns.get(name);
  return f ? m.code.slice(f.start, f.end) : null;
}

const NEED_FN = ['mr_fx', 'mr_tx', 'mr_p', 'mr_m3', 'mr_cat', 'mr_world', 'mr_P', 'mr_n', 'of_octWrap', 'of_octUnpack'];
const NEED_VAR = ['OF', 'mr_pos', 'mr_attr', 'mr_idx', 'mr_tab', 'mr_frm', 'mr_cfg', 'mr_vis', 'mr_off'];
function isResolve(r) {
  return (
    !r.compute && r.fs && r.targets.length === 8 && r.fs.includes('mr_vis') && r.desc.layout && r.desc.layout !== 'auto'
  );
}
function meshCode(ctx, code, lod) {
  const at = code.indexOf('const MR_NONE');
  if (at < 0) return null;
  const tail = code.slice(at),
    head = code.slice(0, 6000);
  const m = ctx.wgsl.parse(head + '\n' + tail);
  const st = ['OfFrame', 'MrAttr', 'MrX'].map((n) => grab(m.code, new RegExp(`struct\\s+${n}\\s*\\{[^}]*\\}\\s*;?`)));
  const vars = NEED_VAR.map((n) => {
    const g = m.globals.find((x) => x.name === n);
    return g && `@group(${g.group}) @binding(${g.binding}) var${g.space ? `<${g.space}>` : ''} ${n}: ${g.type};`;
  });
  const fns = NEED_FN.map((n) => fnText(ctx, m, n));
  const out = grab(tail, /struct\s+fpx_O\s*\{[^}]*\}/),
    ret = /return\s+fpx_O\s*\(([^)]*)\)/.exec(tail);
  if ([...st, ...vars, ...fns, out, ret].some((x) => !x)) return null;
  if (
    !/let\s+ii\s*=\s*vis\.x\s*-\s*1u;\s*let\s+t\s*=\s*vis\.y\s*\*\s*3u;/.test(tail) ||
    !/let\s+g\s*=\s*A\.ao\s*>>\s*16u;/.test(tail)
  )
    return null;
  const map = {
    normal: 'vec4f(n, 0.5)',
    emission: 'vec4f(0, 0, 0, 1)',
    motion: 'vec4f(e, dens, lvl, 1)',
    source: 'vec4u(A.part + 1u, 0u, 0u, i1.y)',
    albedo: 'vec4f(0.5, 0.5, 0.5, 0)',
    depth: 'vec4f(dot(pos, OF.fwd.xyz))',
    id: 'vec4u((i1.x << 16u) | (i0.w & 255u), 0u, 0u, 0u)',
    lobes: 'vec4f(0, 0, 0.1, 0)',
  };
  const sky = { depth: 'vec4f(1e9)', motion: 'vec4f(0, 0, -1, 0)' };
  const names = ret[1].split(',').map((s) => s.trim().replace('fpx_mr_o_', ''));
  if (names.some((n) => !map[n])) return null;
  const zero = (n) => sky[n] || (n === 'source' || n === 'id' ? 'vec4u(0u)' : 'vec4f(0)');
  const L = lod ? 'let lvl = 0.5 * log2(max(length(cross(wb - wa, wc - wa)), 1e-10));' : 'let lvl = 0.0;';
  return `${st.join('\n')}\nconst MR_NONE = 0xffffffffu;\n${vars.join('\n')}\n${fns.join('\n')}\n${out};
@vertex fn fpx_vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0, 1); }
@fragment fn fpx_fs(@builtin(position) fc: vec4f) -> fpx_O {
  let px = vec2i(fc.xy); let vis = textureLoad(mr_vis, px, 0).xy;
  if (vis.x == 0u) { return fpx_O(${names.map(zero).join(',')}); }
  let ii = vis.x - 1u; let t = vis.y * 3u;
  let i0 = mr_frm[ii]; let i1 = mr_frm[ii + 1u];
  let va = mr_idx[t]; let vb = mr_idx[t + 1u]; let vc = mr_idx[t + 2u];
  let A = mr_attr[va]; let B = mr_attr[vb]; let C = mr_attr[vc];
  let X = mr_world(i0, A.ao >> 16u, 0u);
  let wa = mr_p(X, mr_P(va)) + mr_off.xyz; let wb = mr_p(X, mr_P(vb)) + mr_off.xyz; let wc = mr_p(X, mr_P(vc)) + mr_off.xyz;
  let ha = (OF.vp * vec4f(wa, 1.0)).xyw; let hb = (OF.vp * vec4f(wb, 1.0)).xyw; let hc = (OF.vp * vec4f(wc, 1.0)).xyw;
  let Mi = transpose(mat3x3f(cross(hb, hc), cross(hc, ha), cross(ha, hb)));
  let ndc = vec3f(fc.x * OF.res.z * 2.0 - 1.0, 1.0 - fc.y * OF.res.w * 2.0, 1.0);
  let q = Mi * ndc; var qs = q.x + q.y + q.z; if (abs(qs) < 1e-30) { qs = 1e-30; }
  let b0 = q / qs;
  let ex = Mi * vec3f(2.0 * OF.res.z, 0.0, 0.0); let ey = Mi * vec3f(0.0, -2.0 * OF.res.w, 0.0);
  let bx = (ex - b0 * (ex.x + ex.y + ex.z)) / qs; let by = (ey - b0 * (ey.x + ey.y + ey.z)) / qs;
  var bc = clamp(b0, vec3f(0.0), vec3f(1.0)); bc /= max(bc.x + bc.y + bc.z, 1e-6);
  let pos = wa * bc.x + wb * bc.y + wc * bc.z; let V = -normalize(pos);
  let gr = max(sqrt(bx * bx + by * by), vec3f(1e-7));
  let d = bc / gr; let dm = min(d.x, min(d.y, d.z));
  let size = 1.0 / max(gr.x, max(gr.y, gr.z));
  let dens = 1.0 - smoothstep(1.5, 8.0, size);
  let e = max(1.0 - smoothstep(0.35, 1.25, dm), dens * 0.6);
  var fn_ = mr_n(cross(wb - wa, wc - wa), V); if (dot(fn_, V) < 0.0) { fn_ = -fn_; }
  let M = mr_m3(X);
  var n = mr_n(M * (of_octUnpack(A.n) * bc.x + of_octUnpack(B.n) * bc.y + of_octUnpack(C.n) * bc.z), fn_);
  if (A.n == 0u) { n = fn_; }
  if (dot(n, fn_) < 0.0) { n = -n; }
  ${L}
  return fpx_O(${names.map((n) => map[n]).join(',')});
}`;
}
const isFxGeo = (p) => p.label === 'fx' && p.colorTex.some((t) => t && (t.label === 'normal' || t.label === 'albedo'));

const BAY = `
struct F { vp: mat4x4f, a: mat4x4f, b: mat4x4f, r: vec4f, u: vec4f, f: vec4f };
struct K { x0: vec4f, x1: vec4f, x2: vec4f, id: vec4u };
@group(0) @binding(0) var<uniform> OF: F;
@group(0) @binding(1) var<uniform> k: K;
@group(0) @binding(2) var<storage, read> pos: array<f32>;
@group(0) @binding(3) var<storage, read> idx: array<u32>;
@group(0) @binding(4) var vis: texture_2d<u32>;
struct V { @builtin(position) p: vec4f, @location(0) b: vec3f, @location(1) z: f32, @location(2) @interpolate(flat) l: f32 };
fn W(i: u32) -> vec3f { let v = (idx[i] & 0x7fffffffu) * 3u; let h = vec4f(pos[v], pos[v + 1u], pos[v + 2u], 1.0); return vec3f(dot(k.x0, h), dot(k.x1, h), dot(k.x2, h)); }
@vertex fn vs(@builtin(vertex_index) i: u32) -> V {
  let c = i % 3u; let t = i - c; let a = W(t); let b = W(t + 1u); let d = W(t + 2u);
  var w = a; var o: V; o.b = vec3f(1, 0, 0);
  if (c == 1u) { w = b; o.b = vec3f(0, 1, 0); } if (c == 2u) { w = d; o.b = vec3f(0, 0, 1); }
  o.p = OF.vp * vec4f(w, 1.0); o.z = dot(w, OF.f.xyz);
  o.l = 0.5 * log2(max(length(cross(b - a, d - a)), 1e-10));
  return o;
}
struct O { @location(0) m: vec4f, @location(1) d: vec4f };
@fragment fn fs(i: V) -> O {
  let gr = max(sqrt(dpdx(i.b) * dpdx(i.b) + dpdy(i.b) * dpdy(i.b)), vec3f(1e-7));
  if (textureLoad(vis, vec2i(i.p.xy), 0).x != k.id.x) { discard; }
  let d = i.b / gr; let dm = min(d.x, min(d.y, d.z));
  let dens = 1.0 - smoothstep(1.5, 8.0, 1.0 / max(gr.x, max(gr.y, gr.z)));
  return O(vec4f(max(1.0 - smoothstep(0.35, 1.25, dm), dens * 0.6), dens, i.l, 1.0), vec4f(i.z));
}`;

function bayOf() {
  const h = S.halves[1];
  try {
    const L = h && h.win[Symbol.for('of.lodin')],
      Y = L && L.sys,
      B = Y && Y.bay;
    const H = B && Array.isArray(Y.hosts) && Y.hosts.find((x) => x && x.gpu && x.gpu.pos && x.gpu.ib);
    if (!H || !h.c.frameBuffer || ['set', 'clear', 'fix'].some((n) => typeof B[n] !== 'function')) return null;
    return { h, Y, B, g: H.gpu };
  } catch {
    return null;
  }
}

async function drawBay(ctx) {
  const X = bayOf();
  if (!X) return;
  const k = kit(ctx, devOf(ctx, X.h)),
    { g, N, D, dev } = k;
  if (!k.bay) {
    const m = g.mod(BAY);
    const pipe = await D.createRenderPipelineAsync.call(dev, {
      layout: 'auto',
      vertex: { module: m, entryPoint: 'vs' },
      fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba16float' }, { format: 'r32float' }] },
      primitive: { cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
    });
    k.bay = { pipe, L: N.GPURenderPipeline.getBindGroupLayout.call(pipe, 0), ub: g.buf(64, 0x48), R: null };
  }
  const Q = k.bay,
    B = X.B,
    K = new ArrayBuffer(64),
    KF = new Float32Array(K),
    KU = new Uint32Array(K);
  let list = null;
  const hook = (n, make) => {
    const f = B[n],
      w = make(f);
    B[n] = w;
    S.undo.push(() => {
      if (B[n] === w) B[n] = f;
    });
  };
  const drop = () => {
    if (Q.R) N.GPUTexture.destroy.call(Q.R.z);
    Q.R = null;
  };
  S.undo.push(drop);
  hook(
    'clear',
    (f) =>
      function () {
        list = null;
        return f.apply(this, arguments);
      },
  );
  hook(
    'set',
    (f) =>
      function (F, o, off, inst, react, l) {
        const r = f.apply(this, arguments);
        try {
          list = l && l.length ? l : null;
          if (list) {
            for (let i = 0; i < 12; i++) KF[i] = F[o + i] + (i % 4 === 3 ? off[i >> 2] : 0);
            KU[12] = inst + 1;
            g.write(Q.ub, 0, K);
          }
        } catch (e) {
          S.err = e;
          list = null;
        }
        return r;
      },
  );
  hook(
    'fix',
    (f) =>
      function (enc, T, vis) {
        const r = f.apply(this, arguments);
        try {
          if (!list || !vis || !ok(T)) return r;
          if (!Q.R || Q.R.T !== T || Q.R.vis !== vis) {
            drop();
            const z = D.createTexture.call(dev, { size: [T.width, T.height], format: 'depth32float', usage: 0x10 });
            const att = (t) => ({ view: g.view(t), loadOp: 'load', storeOp: 'store' });
            Q.R = {
              T,
              vis,
              z,
              g: g.group(
                Q.L,
                [{ buffer: X.h.c.frameBuffer }, { buffer: Q.ub }, { buffer: X.g.pos }, { buffer: X.g.ib }, vis].map(
                  (resource, binding) => ({ binding, resource }),
                ),
              ),
              d: {
                colorAttachments: [att(T.motion), att(T.depth)],
                depthStencilAttachment: {
                  view: g.view(z),
                  depthLoadOp: 'clear',
                  depthClearValue: 0,
                  depthStoreOp: 'discard',
                },
              },
            };
          }
          const R = N.GPURenderPassEncoder,
            p = N.GPUCommandEncoder.beginRenderPass.call(enc, Q.R.d);
          R.setPipeline.call(p, Q.pipe);
          R.setBindGroup.call(p, 0, Q.R.g);
          for (let i = 0; i + 1 < list.length; i += 2) if (list[i + 1] > 0) R.draw.call(p, list[i + 1], 1, list[i]);
          R.end.call(p);
        } catch (e) {
          S.err = e;
        }
        return r;
      },
  );
}

function meshMode(id, lod) {
  return shown(id, {
    async enter(ctx) {
      await look(ctx, kit(ctx, ctx.device), id);
      await drawBay(ctx);
      for (const h of S.halves) if (h) hold(h.win, ['__saveReuse', '__lever']);
      watch();
    },
    available: (ctx) => have() && ctx.pipes().some((r) => isResolve(r) && !!meshCode(ctx, r.fs, lod)),
    swap(code, r, stage, ctx) {
      if (!isResolve(r)) return null;
      return meshCode(ctx, r.fs, lod);
    },
    skip: (d) => isFxGeo(d.pass),
  });
}

const COL = { body: rgb('#ffb340'), limb: rgb('#ffd27a'), cargo: rgb('#4fd8ff'), line: rgb('#ff5fa2') };
const MAXS = 256,
  MAXL = 4096;
const rot = (q, v) => {
  const [x, y, z, w] = q,
    tx = 2 * (y * v[2] - z * v[1]),
    ty = 2 * (z * v[0] - x * v[2]),
    tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
};

function shapes(h, f) {
  const out = { s: [], l: [] };
  const cap = (a, b, r, c) => {
    if (out.s.length < MAXS * 20 && r > 0)
      out.s.push(a[0], a[1], a[2], r, b[0], b[1], b[2], 0, 0, 0, 0, 0, 0, 0, 0, 0, c[0], c[1], c[2], 1);
  };
  const box = (p, x, y, z, e, c) => {
    if (out.s.length < MAXS * 20)
      out.s.push(
        p[0],
        p[1],
        p[2],
        0,
        x[0] * e[0],
        x[1] * e[0],
        x[2] * e[0],
        1,
        y[0] * e[1],
        y[1] * e[1],
        y[2] * e[1],
        0,
        z[0] * e[2],
        z[1] * e[2],
        z[2] * e[2],
        0,
        c[0],
        c[1],
        c[2],
        1,
      );
  };
  const seg = (a, b, w, c, al = 1) => {
    if (out.l.length < MAXL * 12) out.l.push(a[0], a[1], a[2], w, b[0], b[1], b[2], 0, c[0], c[1], c[2], al);
  };
  const id = f.shot && f.shot.id,
    t = f.local || 0,
    W = h.win;
  if (!h.inner) {
    const o = W.__soft && W.__soft[id];
    if (!o) return out;
    const tone = (tag) => (/torso|pack|head/.test(tag) ? COL.body : COL.limb);
    const q = o.solution;
    if (q && q.caps) {
      const hz = (q.frames - 1) / (q.dur || 1),
        i = Math.max(0, Math.min(q.frames - 1, Math.round(t * hz)));
      for (const c of q.caps[i] || []) cap(c, [c[3], c[4], c[5]], c[6], tone(c[7]));
      for (const b of Object.values(q.bags || {})) {
        const F = b.rec && b.rec.F && b.rec.F[i];
        if (F && b.spec && b.spec.h) box(F.p, F.x, F.y, F.z, b.spec.h, COL.cargo);
      }
      for (const L of q.lines || []) {
        const r = L.rec;
        if (!r || !r.pos || !(r.n > 1)) continue;
        const n = r.pos.length / (r.frames || q.frames) / 3;
        if (n !== Math.floor(n)) continue;
        const j = Math.min(i, (r.frames || q.frames) - 1),
          o0 = j * n * 3,
          P = (k) => [r.pos[o0 + k * 3], r.pos[o0 + k * 3 + 1], r.pos[o0 + k * 3 + 2]];
        for (let k = 0; k + 1 < n; k++) seg(P(k), P(k + 1), 1.6, COL.line);
      }
      return out;
    }
    const crew = S.crew && S.crew[id];
    if (crew)
      for (const c of crew.ids) {
        const J = crew.at(c, t);
        if (J) for (const k of S.crewMod.capsules(J)) cap(k, [k[3], k[4], k[5]], k[6], tone(k[7]));
      }
    const r = o.rec,
      H = S.stow;
    if (r && r.D && r.n && H && typeof o.bag === 'function') {
      const i = Math.max(0, Math.min(r.nf - 1, Math.round(t * r.hz))),
        [nx, ny, nz] = r.n,
        m = o.bag(t).matrix,
        o0 = i * nx * ny * nz * 3;
      const P = (a, b, c) => {
        const k = o0 + ((c * ny + b) * nx + a) * 3,
          x = ((a / (nx - 1)) * 2 - 1) * H[0] + r.D[k],
          y = ((b / (ny - 1)) * 2 - 1) * H[1] + r.D[k + 1],
          z = ((c / (nz - 1)) * 2 - 1) * H[2] + r.D[k + 2];
        return [
          m[0] * x + m[4] * y + m[8] * z + m[12],
          m[1] * x + m[5] * y + m[9] * z + m[13],
          m[2] * x + m[6] * y + m[10] * z + m[14],
        ];
      };
      const N = [nx, ny, nz];
      for (let ax = 0; ax < 3; ax++)
        for (const s of [0, N[ax] - 1])
          for (let d = 1; d < 3; d++) {
            const u = (ax + d) % 3,
              v = (ax + 3 - d) % 3;
            for (let j = 0; j < N[v]; j += 2)
              for (let k = 0; k + 1 < N[u]; k++) {
                const a = [0, 0, 0],
                  b = [0, 0, 0];
                a[ax] = b[ax] = s;
                a[v] = b[v] = j;
                a[u] = k;
                b[u] = k + 1;
                seg(P(...a), P(...b), 1.1, COL.cargo, 0.85);
              }
          }
    }
    return out;
  }
  const c = W.__crew && W.__crew[id],
    R = S.radii;
  const st = c && c.at(t);
  if (!st) return out;
  for (const w of ['a', 'b']) {
    const B = st[w];
    if (!B || !B.joint) continue;
    const J = (n) => B.joint[n].pos;
    cap(B.point('pelvis', [0, 0.98, 0]), B.point('chest', [0, 1.38, 0]), 0.17, COL.body);
    cap(B.point('head', [0, 1.68, 0]), B.point('head', [0, 1.74, 0]), 0.17, COL.body);
    for (const s of ['L', 'R']) {
      cap(J('thigh' + s), J('shin' + s), R.thigh + 0.03, COL.limb);
      cap(J('shin' + s), J('foot' + s), R.shin + 0.03, COL.limb);
      cap(J('foot' + s), J('toe' + s), 0.07, COL.limb);
      cap(J('arm' + s), J('fore' + s), R.arm + 0.03, COL.limb);
      cap(J('fore' + s), B.at('grip' + s), R.fore + 0.03, COL.limb);
    }
  }
  if (st.sat && st.sat.pos) {
    const q = st.sat.quat || [0, 0, 0, 1];
    box(st.sat.pos, rot(q, [1, 0, 0]), rot(q, [0, 1, 0]), rot(q, [0, 0, 1]), [0.33, 0.33, 0.3], COL.cargo);
  }
  return out;
}

async function loadShapes(ctx) {
  const W = ctx.win;
  S.crew = {};
  try {
    S.crewMod = await ctx.module('outside/soft/crew.js');
    for (const id of Object.keys(W.__soft)) {
      if (W.__soft[id].solution) continue;
      const o = W.__outside && W.__outside[id];
      if (o && o.crew && o.crew.raw !== undefined) S.crew[id] = await S.crewMod.findCrew(o);
    }
    S.stow = (await ctx.module('outside/soft/lockplan.js')).H;
  } catch (e) {
    ctx.log(e);
  }
  const h = S.halves[1];
  if (h && !S.radii) {
    const m = await ctx.module(new URL('../works/crew/skel.js', h.c.baseUrl).href);
    S.radii = m.RADII;
  }
}

const colliders = shown('colliders', {
  about: 'The simple shapes that keep tethers and cargo from passing through the crew',
  legend: {
    items: [
      ['#ffb340', 'Crew'],
      ['#4fd8ff', 'Cargo'],
      ['#ff5fa2', 'Tethers'],
    ],
  },
  available(ctx) {
    const s = ctx.win.__soft;
    return have() && !!s && Object.values(s).some((o) => o && o.solution && Array.isArray(o.solution.caps));
  },
  async enter(ctx) {
    const k = kit(ctx, ctx.device);
    const blend = {
      color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
      alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    };
    await Promise.all([
      look(ctx, k, 'colliders'),
      k.make('shapes', () => pipeDesc(k, SHAPES, k.PL2, [{ format: fmtOf(ctx), blend }])),
      k.make('lines', () => pipeDesc(k, LINES, k.PL2, [{ format: fmtOf(ctx), blend }])),
      loadShapes(ctx),
    ]);
    k.sb ||= k.g.buf(MAXS * 80, 0x88);
    k.lb ||= k.g.buf(MAXL * 48, 0x88);
    watch();
  },
  overlay(ctx, t) {
    const r = present(ctx, t, 'colliders');
    if (!r) return;
    const { k, h, f } = r,
      o = shapes(h, f);
    const T = f.targets;
    k.g2 ||= new WeakMap();
    let g = k.g2.get(T);
    if (!g) {
      const mk = (b) =>
        k.g.group(k.L2, [
          { binding: 0, resource: { buffer: k.ub } },
          { binding: 1, resource: k.g.view(T.depth) },
          { binding: 2, resource: { buffer: b } },
        ]);
      k.g2.set(T, (g = [mk(k.sb), mk(k.lb)]));
    }
    const R = k.N.GPURenderPassEncoder;
    const p = k.N.GPUCommandEncoder.beginRenderPass.call(t.encoder, {
      colorAttachments: [{ view: t.view, loadOp: 'load', storeOp: 'store' }],
    });
    if (o.s.length) {
      k.g.write(k.sb, 0, new Float32Array(o.s));
      R.setPipeline.call(p, k.shapes);
      R.setBindGroup.call(p, 0, g[0]);
      R.draw.call(p, 16 * 12 * 6, o.s.length / 20);
    }
    if (o.l.length) {
      k.g.write(k.lb, 0, new Float32Array(o.l));
      R.setPipeline.call(p, k.lines);
      R.setBindGroup.call(p, 0, g[1]);
      R.draw.call(p, 6, o.l.length / 12);
    }
    R.end.call(p);
  },
});

function neutral(ctx, h, enc) {
  const T = h.f && h.f.targets;
  if (!ok(T)) return;
  const k = kit(ctx, devOf(ctx, h));
  k.nt ||= new WeakMap();
  let n = k.nt.get(T);
  if (!n) {
    const c = k.g.tex(T.width, T.height, T.emission.format, 0x06);
    const att = (t) => ({ view: k.g.view(t), loadOp: 'load', storeOp: 'store' });
    n = {
      c,
      g: k.g.group(k.N.GPURenderPipeline.getBindGroupLayout.call(k.neutral, 0), [
        { binding: 0, resource: k.g.view(c) },
      ]),
      a: [att(T.albedo), att(T.emission), att(T.lobes)],
    };
    if (h.nt) k.N.GPUTexture.destroy.call(h.nt.c);
    h.nt = n;
    k.nt.set(T, n);
  }
  k.N.GPUCommandEncoder.copyTextureToTexture.call(enc, { texture: T.emission }, { texture: n.c }, [T.width, T.height]);
  k.draw(enc, n.a, k.neutral, n.g);
  S.hit = true;
}
function mask(ctx, h, enc, f) {
  const T = f.targets;
  if (!ok(T) || !T.hdr) return;
  const k = kit(ctx, devOf(ctx, h));
  k.mk ||= new WeakMap();
  let m = k.mk.get(T);
  if (!m)
    k.mk.set(
      T,
      (m = {
        g: k.g.group(k.N.GPURenderPipeline.getBindGroupLayout.call(k.mask, 0), [
          { binding: 0, resource: k.g.view(T.depth) },
        ]),
        a: [{ view: k.g.view(T.hdr), loadOp: 'load', storeOp: 'store' }],
      }),
    );
  k.draw(enc, m.a, k.mask, m.g);
}
const maskPipe = (ctx) =>
  Promise.all(
    S.halves.filter(Boolean).map((h) => {
      const k = kit(ctx, devOf(ctx, h));
      return k.make('mask', () => pipeDesc(k, MASK, 'auto', [{ format: 'rgba16float' }]));
    }),
  );
const isToZ = (p) => p.label === 'materials' && !p.colors.length && !!p.depth && live(p);

const lighting = {
  id: 'lighting',
  available: have,
  async enter(ctx) {
    for (const h of S.halves)
      if (h) {
        const k = kit(ctx, devOf(ctx, h));
        await k.make('neutral', () =>
          pipeDesc(k, NEUTRAL, 'auto', [{ format: 'rgba8unorm' }, { format: 'rgba16float' }, { format: 'rgba8unorm' }]),
        );
      }
    await maskPipe(ctx);
    watch((h, enc, f) => mask(ctx, h, enc, f));
  },
  leave(ctx) {
    unwatch();
    for (const h of S.halves)
      if (h && h.nt) {
        const k = kit(ctx, devOf(ctx, h));
        k.N.GPUTexture.destroy.call(h.nt.c);
        h.nt = null;
        k.nt = new WeakMap();
      }
  },
  after: check,
  afterPass(p, enc, ctx) {
    if (!isToZ(p)) return;
    const h = halfOf(p.win);
    if (h && h.armed) {
      h.armed = false;
      neutral(ctx, h, enc);
    }
  },
};

const UP =
  FULL +
  `
@group(0) @binding(0) var<uniform> u: vec4f;
@group(0) @binding(1) var tD: texture_2d<f32>;
@group(0) @binding(2) var tN: texture_2d<f32>;
@group(0) @binding(3) var tE: texture_2d<f32>;
@group(0) @binding(4) var t1: texture_2d<f32>;
@group(0) @binding(5) var t2: texture_2d<f32>;
fn unOct(f: f32) -> vec3f {
  let x = floor(f / 32.0); let e = (vec2f(x, f - x * 32.0) + 0.5) / 32.0 * 2.0 - 1.0; var d = vec3f(e.x, 1.0 - abs(e.x) - abs(e.y), e.y);
  let t = max(-d.y, 0.0); d.x += select(t, -t, d.x >= 0.0); d.z += select(t, -t, d.z >= 0.0); return normalize(d);
}
@fragment fn fs(@builtin(position) f: vec4f) -> @location(0) vec4f {
  let px = vec2i(f.xy); let d = textureLoad(tD, px, 0).x;
  if (d > 1e8) { return vec4f(0, 0, 0, 1); }
  let n = normalize(textureLoad(tN, px, 0).xyz + vec3f(0, 1e-7, 0));
  let hp = (f.xy - 0.5 - floor(u.w / 2.0)) / u.w; let hb = floor(hp); let hf = hp - hb; let lim = vec2i(textureDimensions(t1)) - 1;
  var E = vec3f(0); var G = vec3f(0); var nl = vec3f(0); var ws = 0.0;
  for (var j = 0; j < 4; j++) {
    let o = vec2i(j & 1, j >> 1); let c = clamp(vec2i(hb) + o, vec2i(0), lim); let s1 = textureLoad(t1, c, 0);
    if (s1.w >= 59500.0) { continue; }
    let s2 = textureLoad(t2, c, 0); let q = unOct(s2.w); let dd = abs(s1.w - d) / (d * 0.02 + 0.01);
    let b = select(1.0 - hf, hf, o == vec2i(1)); let nd = max(dot(q, n), 0.0);
    let w = (b.x * b.y + 0.02) * (exp(-dd * dd) + 1e-3) * (0.1 + nd * nd);
    E += s1.rgb * w; G += s2.xyz * w; nl += q * w; ws += w;
  }
  if (ws <= 0.0) { return vec4f(0, 0, 0, 1); }
  E /= ws; G /= ws; nl = normalize(nl + n * 1e-5);
  E *= clamp((1.0 + 0.6667 * dot(G, n)) / max(1.0 + 0.6667 * dot(G, nl), 0.3), 0.5, 1.8);
  return vec4f(clamp(E * saturate(textureLoad(tE, px, 0).a) * u.rgb, vec3f(0), vec3f(4000)), 1.0);
}`;

function traced(ctx) {
  const h = S.halves[1],
    G = h && h.win.__giInA;
  if (!G || typeof G.post !== 'function' || typeof G.trace !== 'function' || !G.byShot) return null;
  const ps = ctx.pipes().filter((r) => r.compute && r.win === h.win);
  const t = ps.find((r) => r.csEntry === 'giInATrace'),
    f = ps.find((r) => r.csEntry === 'giInAFilter');
  if (!t || !f || Object.values(G.byShot).some((s) => !s.buf || !s.fix)) return null;
  const code = ctx.patch(t.cs, [
    [/if\s*\(\s*!mover\s*\)\s*\{\s*r\.E\s*\+=\s*e;[^}]*\}?\s*continue;\s*\}/, 'if (!mover) { r.E += e; continue; }'],
    [/if\s*\(\s*!mover\s*&&\s*mask\s*==\s*0u\s*&&\s*!satOn\s*\)\s*\{\s*return r;\s*\}/, ''],
    [/var\s+nb\s*=\s*false;/, 'var nb = !mover;'],
    [/keepD\s*=\s*max\(Dl - Lm\.lost \* sc, vec3f\(0\)\);/, 'keepD = vec3f(0);'],
    [/E\s*\+=\s*Lm\.E;/, ''],
  ]);
  return code && { h, G, code, fcode: f.cs };
}

async function sideTrace(ctx, X) {
  const k = kit(ctx, devOf(ctx, X.h)),
    { D, N, dev, g } = k;
  if (!k.side) {
    const cp = (code, entryPoint) =>
      D.createComputePipelineAsync.call(dev, { layout: 'auto', compute: { module: g.mod(code), entryPoint } });
    const [tp, fp, up] = await Promise.all([
      cp(X.code, 'giInATrace'),
      cp(X.fcode, 'giInAFilter'),
      k.make('up', () => pipeDesc(k, UP, 'auto', [{ format: 'rgba16float' }])),
    ]);
    k.side = {
      tp,
      fp,
      up,
      tl: N.GPUComputePipeline.getBindGroupLayout.call(tp, 0),
      fl: N.GPUComputePipeline.getBindGroupLayout.call(fp, 0),
      ul: N.GPURenderPipeline.getBindGroupLayout.call(up, 0),
      fu: g.buf(16, 0x48),
      uu: g.buf(16, 0x48),
      R: null,
    };
  }
  const Q = k.side,
    G = X.G,
    post = G.post,
    trace = G.trace,
    q = (X.h.c.device || dev).queue;
  let ub = null,
    div = 3,
    done = false;
  const grp = (l, list) =>
    g.group(
      l,
      list.map(([binding, r]) => ({ binding, resource: r.createView ? g.view(r) : { buffer: r } })),
    );
  const shot = () => {
    const f = X.h.f;
    return f && f.shot && G.byShot[f.shot.id];
  };
  const P = function (f, F, dry) {
    if (dry) return post.apply(this, arguments);
    const own = Object.prototype.hasOwnProperty.call(q, 'writeBuffer'),
      w = q.writeBuffer;
    q.writeBuffer = function (b, o, d) {
      if (d && d.length > 100 && d[3] >= 1) {
        ub = b;
        div = d[3];
      }
      return w.apply(this, arguments);
    };
    try {
      return post.apply(this, arguments);
    } finally {
      if (own) q.writeBuffer = w;
      else delete q.writeBuffer;
    }
  };
  const Tr = function (enc) {
    const r = trace.apply(this, arguments);
    try {
      const s = shot(),
        T = X.h.f && X.h.f.targets;
      if (!r || !ub || !s || !ok(T)) return r;
      let R = Q.R;
      if (!R || R.T !== T || R.div !== div || R.ub !== ub) {
        if (R) for (const t of R.t) N.GPUTexture.destroy.call(t);
        const w = Math.ceil(T.width / div),
          hh = Math.ceil(T.height / div),
          t = [0, 1, 2, 3, 4, 5].map(() =>
            D.createTexture.call(dev, { size: [w, hh], format: 'rgba16float', usage: 0x0c }),
          );
        R = Q.R = {
          T,
          div,
          ub,
          w,
          h: hh,
          t,
          g: {},
          gf: grp(Q.fl, [...t.map((c, i) => [i, c]), [6, Q.fu]]),
          gu: grp(Q.ul, [
            [0, Q.uu],
            [1, T.depth],
            [2, T.normal],
            [3, T.emission],
            [4, t[4]],
            [5, t[5]],
          ]),
          a: [{ view: g.view(T.hdr), loadOp: 'load', storeOp: 'store' }],
        };
        R.gt = (s) =>
          (R.g[s.id] ||= grp(Q.tl, [
            [0, ub],
            [1, s.buf],
            [2, s.fix],
            [3, t[0]],
            [4, t[1]],
            [5, t[2]],
            [6, T.normal],
            [8, T.depth],
            [9, T.id],
          ]));
        g.write(Q.fu, 0, new Float32Array([0, div / 3, 0, 0]));
      }
      const wb = (s.G && s.G.wb) || [1, 1, 1];
      g.write(Q.uu, 0, new Float32Array([wb[0] * 0.4, wb[1] * 0.4, wb[2] * 0.4, div]));
      const C = N.GPUComputePassEncoder,
        c = N.GPUCommandEncoder.beginComputePass.call(enc);
      for (const [p, b] of [
        [Q.tp, R.gt(s)],
        [Q.fp, R.gf],
      ]) {
        C.setPipeline.call(c, p);
        C.setBindGroup.call(c, 0, b);
        C.dispatchWorkgroups.call(c, Math.ceil(R.w / 8), Math.ceil(R.h / 8));
      }
      C.end.call(c);
      done = true;
    } catch (e) {
      S.err = e;
    }
    return r;
  };
  G.post = P;
  G.trace = Tr;
  S.undo.push(() => {
    if (G.post === P) G.post = post;
    if (G.trace === Tr) G.trace = trace;
    if (Q.R) for (const t of Q.R.t) N.GPUTexture.destroy.call(t);
    Q.R = null;
  });
  return (enc, f) => {
    if (!done || !Q.R || Q.R.T !== f.targets) return;
    done = false;
    S.hit = true;
    k.draw(enc, Q.R.a, Q.up, Q.R.gu);
  };
}

function bounceCode(ctx, code, r) {
  if (!r.compute || !r.desc.layout || r.desc.layout === 'auto') return null;
  const inner = r.win !== ctx.win;
  if (!inner && r.csEntry === 'lkLow') return ctx.replace(code, /if\s*\(\s*lkSkip\([^;]*?\)\)\s*\{/, 'if (false) {');
  if (!inner && r.csEntry === 'lightLean') {
    const m = ctx.wgsl.parse(code),
      f = m.fns.get('lightLean');
    if (!f || !m.fns.has('lkUp') || !/textureStore\(\s*olOut/.test(code)) return null;
    const a = /let\s+ao0\s*=\s*([^;]*);/.exec(code);
    const ao = a && !/\bK\(|[^\w.\s(),<>=|]/.test(a[1]) ? a[1] : 'saturate(sa.y)';
    const wb = m.fns.has('giATone') && /giData\[2\]\.rgb/.test(code) ? ' * giData[2].rgb' : '';
    return (
      m.code.slice(0, f.body[0]) +
      `{
  if (any(vec2f(gid.xy) >= OF.res.xy)) { return; }
  let px = vec2i(gid.xy); let d = g_depth(px);
  if (d > 1e8) { textureStore(olOut, px, vec4f(0, 0, 0, 1)); return; }
  let g = g_load(px); let sa = textureLoad(olSh, px, 0);
  let I = lkUp(px, g.pos, g.n, g.depth);
  textureStore(olOut, px, vec4f(clamp(I.e * (${ao}) * 1.6${wb}, vec3f(0), vec3f(4000)), 1.0));
}` +
      m.code.slice(f.body[1] + 1)
    );
  }
  if (!inner && /textureStore\(\s*smOut/.test(code)) return code.replace(/textureStore\(\s*smOut\s*,[^;]*;/g, '');
  if (inner && r.csEntry === 'shade_' && !S.traced) {
    const c = ctx.patch(code, [
      [/col\s*\+=\s*hkIndirect\(\s*Ei\s*,\s*env\s*,\s*ao\s*\)\s*;/, 'vmB = Ei * ao * 1.2; $&'],
      [/hkOut\(\s*px\s*,\s*col\s*,/, 'col = vmB; $&'],
    ]);
    return c && c + '\nvar<private> vmB: vec3f;\n';
  }
  return null;
}
function hold(win, names) {
  for (const n of names) {
    const o = win[n];
    if (o && o.on === true) {
      o.on = false;
      S.undo.push(() => {
        o.on = true;
      });
    }
  }
}
const bounce = {
  id: 'bounce',
  about: 'Only the indirect light that reaches each surface',
  available(ctx) {
    if (!have()) return false;
    S.traced = traced(ctx);
    if (!S.traced && S.halves[1] && S.halves[1].win.__giInA) return false;
    const ps = ctx.pipes().filter((r) => r.compute && bounceCode(ctx, r.cs, r));
    return (
      ps.some((r) => r.csEntry === 'lightLean') &&
      ps.some((r) => r.csEntry === 'lkLow') &&
      (!S.halves[1] || !!S.traced || ps.some((r) => r.csEntry === 'shade_'))
    );
  },
  swap: (code, r, stage, ctx) => bounceCode(ctx, code, r),
  async enter(ctx) {
    await maskPipe(ctx);
    const side = S.traced ? await sideTrace(ctx, S.traced) : null;
    hold(ctx.win, ['__lockLight', '__fxFold']);
    watch((h, enc, f) => {
      if (side && h.inner) side(enc, f);
      else {
        mask(ctx, h, enc, f);
        S.hit = true;
      }
    });
  },
  leave() {
    unwatch();
  },
  after: check,
};

const isMesh = (p) =>
  p.colors.length === 1 && p.colors[0] === 'rg32uint' && (p.pipes || []).some((r) => r && r.vsEntry === 'mr_vs');

export default {
  async init(ctx) {
    S.fine = false;
    S.halves = [half(ctx, ctx.win, false), null];
    S.kits = new Map();
    S.tl = null;
    S.undo = [];
    try {
      const j = ctx.ctrl.stats().join;
      if (j && j.ready) {
        const [{ default: cfg }, { timeline }] = await Promise.all([
          ctx.module('join/config.js'),
          ctx.module('join/timeline.js'),
        ]);
        S.tl = timeline(cfg);
        for (const r of ctx.keep.realms)
          if (r.win !== ctx.win) {
            let h = null;
            try {
              h = half(ctx, r.win, true);
            } catch {}
            if (h) {
              S.halves[1] = h;
              break;
            }
          }
        if (!S.halves[1]) S.halves[0] = null;
      }
      S.fine = !!bayOf();
    } catch (e) {
      ctx.log(e);
      S.halves[0] = null;
    }
  },
  geometry: {
    reverseZ: true,
    get off() {
      return S.fine ? ['overdraw'] : [];
    },
    enter: hush,
    leave: unwatch,
    pass(p, f) {
      if (!isMesh(p) || !live(p)) return false;
      if (S.tl && S.halves[1]) return (p.win !== S.halves[0].win) === inside(f.t);
      return true;
    },
  },
  modes: [
    meshMode('wireframe', false),
    lighting,
    shown('albedo'),
    shown('normals', { about: 'The direction each surface faces, seen from the camera, with fine detail' }),
    {
      ...meshMode('lod', true),
      about: 'How finely each surface is built, by the size of its triangles',
      legend: { stops: RAMP, from: '2 mm', to: '1 m' },
    },
    colliders,
    shown('clay', { available: () => S.fine }),
    shown('depth', { available: () => S.fine }),
    bounce,
  ],
};
