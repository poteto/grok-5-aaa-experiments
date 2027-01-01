const D2R = Math.PI / 180,
  RE = 6371;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mad = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a, k) => a.map((v) => v * k);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => mul(a, 1 / (len(a) || 1));
const rot = (v, ax, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return mad(mad(mul(v, c), cross(ax, v), s), ax, dot(ax, v) * (1 - c));
};
const perp = (v, ax) => {
  const p = mad(v, ax, -dot(v, ax));
  return len(p) > 1e-4 ? norm(p) : norm(cross(ax, Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
};
export const DEFAULTS = {
  horizon: -0.25,
  roll: 0,
  alt: 420,
  exposure: 1,
  gain: 0.7,
  cover: 0.4,
  land: 0.3,
  seed: 5,
  drift: 7.6,
  haze: 1,
  glint: 1,
  env: 1,
  scale: 1,
  sunEl: 38,
};
const NOISE = /* wgsl */ `
fn hh(p: vec2u) -> u32 { var v = p.x * 1664525u + p.y * 1013904223u; v ^= v >> 16u; v *= 0x7feb352du; v ^= v >> 15u; v *= 0x846ca68bu; v ^= v >> 16u; return v; }
fn h2(p: vec2i, n: i32, s: u32) -> vec2f { let q = vec2u(((p % n) + n) % n); let a = hh(q + vec2u(s * 7919u, s * 104729u)); let b = hh(vec2u(a, s + 17u)); return vec2f(f32(a & 65535u), f32(b & 65535u)) / 65535.0; }
fn gn(p: vec2f, n: i32, s: u32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var r = array<f32, 4>();
  for (var k = 0; k < 4; k++) { let o = vec2i(k & 1, k >> 1); let a = h2(i + o, n, s).x * 6.2831853; r[k] = dot(vec2f(cos(a), sin(a)), f - vec2f(o)); }
  return mix(mix(r[0], r[1], w.x), mix(r[2], r[3], w.x), w.y);
}
fn fbm(uv: vec2f, n0: i32, oct: i32, s: u32, g: f32) -> f32 { var a = 0.5; var t = 0.0; var n = n0; var sum = 0.0;
  for (var i = 0; i < oct; i++) { t += a * gn(uv * f32(n), n, s + u32(i)); sum += a; a *= g; n *= 2; } return t / sum; }
fn ridge(uv: vec2f, n0: i32, oct: i32, s: u32) -> f32 { var a = 0.5; var t = 0.0; var n = n0; var sum = 0.0;
  for (var i = 0; i < oct; i++) { let v = 1.0 - abs(gn(uv * f32(n), n, s + u32(i)) * 1.6); t += a * v * v; sum += a; a *= 0.55; n *= 2; } return t / sum; }
fn cell(uv: vec2f, n: i32, s: u32) -> f32 { let p = uv * f32(n); let i = vec2i(floor(p)); let f = fract(p); var m = 4.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let o = vec2i(x, y); let d = vec2f(o) + h2(i + o, n, s) - f; m = min(m, dot(d, d)); } } return sqrt(m); }
`;
const BAKE =
  NOISE +
  /* wgsl */ `
@group(0) @binding(0) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn bake(@builtin(global_invocation_id) g: vec3u) {
  let N = vec2f(textureDimensions(dst)); let uv = (vec2f(g.xy) + 0.5) / N;
  let w = vec2f(fbm(uv, 4, 4, 11u, 0.5), fbm(uv, 4, 4, 23u, 0.5));
  //                                                                     
  let r = fbm(uv + w * 0.10, 4, 9, 31u, 0.56) * 1.9 + 0.5;
  let c1 = 1.0 - cell(uv + w * 0.05, 24, 5u); let c2 = 1.0 - cell(uv + w * 0.04, 64, 6u); let c3 = 1.0 - cell(uv + w * 0.03, 160, 7u);
  let gch = (c1 * 0.4 + c2 * 0.35 + c3 * 0.25) * 0.75 + (fbm(uv, 32, 5, 41u, 0.6) * 0.9 + 0.12);
  let b = fbm(uv + w * 0.12, 3, 10, 53u, 0.55) * 1.9 + 0.5 + (ridge(uv + w * 0.08, 8, 6, 61u) - 0.6) * 0.25;
  let a = ridge(uv + w * 0.15, 6, 7, 71u) * 0.8 + fbm(uv, 16, 6, 83u, 0.6) * 0.8 + 0.05;
  textureStore(dst, g.xy, vec4f(r, gch, b, a));
}`;
const MIP = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn mip(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(dst); if (g.x >= d.x || g.y >= d.y) { return; }
  let i = vec2i(g.xy) * 2;
  textureStore(dst, g.xy, 0.25 * (textureLoad(src, i, 0) + textureLoad(src, i + vec2i(1, 0), 0) + textureLoad(src, i + vec2i(0, 1), 0) + textureLoad(src, i + vec2i(1, 1), 0)));
}`;
const SLOTS = ['right', 'up', 'fwd', 'res', 'zen', 'L', 'ex', 'ey', 'k0', 'k1', 'k2'];
const AT = Object.fromEntries(SLOTS.map((n, i) => [n, i * 4]));
const COMMON = /* wgsl */ `
struct U { ${SLOTS.map((s) => s + ': vec4f').join(', ')} };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var tex: texture_2d<f32>;
const R = 6371.0;
const BR = vec3f(0.046, 0.108, 0.265); //                                 
fn tap(p: vec2f, gx: vec2f, gy: vec2f, s: f32, o: vec2f) -> vec4f { return textureSampleGrad(tex, smp, p * s + o, gx * s, gy * s); }
fn tapR(p: vec2f, gx: vec2f, gy: vec2f, s: f32, o: vec2f) -> vec4f { let m = mat2x2f(0.8, 0.6, -0.6, 0.8); return textureSampleGrad(tex, smp, m * p * s + o, m * gx * s, m * gy * s); }
fn airmass(mu: f32) -> f32 { let m = max(mu, 0.0); return 1.0 / (m + 0.025 * exp(-11.0 * m) + 0.012); }
fn hg(c: f32, g: f32) -> f32 { let g2 = g * g; return (1.0 - g2) / pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5); }

//                                        
fn clouds(p: vec2f, gx: vec2f, gy: vec2f, cheap: bool) -> f32 {
  let s = 1.0 / (4200.0 * u.k1.w);
  let A = tap(p, gx, gy, s, u.k2.xy);
  let w = (A.ba - 0.5) * 220.0;
  let B = tapR(p + w, gx, gy, s * 4.3, u.k2.yx + 0.31);
  var f = A.r * 0.6 + B.r * 0.4;
  var det = B.g - 0.5;
  let th = 0.5 + (0.5 - u.k0.x) * 0.5;
  var fine = 0.0;
  if (!cheap) {
    let C = tap(p + w * 0.5 + (B.rg - 0.5) * 30.0, gx, gy, s * 15.0, vec2f(0.17, 0.61));
    let E = tapR(p + (C.rg - 0.5) * 6.0, gx, gy, s * 47.0, vec2f(0.53, 0.29));
    det += (C.g - 0.5) * 0.8 + (C.r - 0.5) * 0.6 + (E.g - 0.5) * 0.6;
    fine = smoothstep(0.62, 0.8, C.g * 0.6 + E.g * 0.5) * smoothstep(th - 0.16, th - 0.02, f) * 0.7;
  }
  let body = smoothstep(th - 0.03, th + 0.12, f + det * 0.26);
  let wisp = smoothstep(0.64, 0.86, B.a * 0.6 + A.a * 0.5) * smoothstep(th - 0.2, th, f) * 0.3;
  return saturate(max(max(body * (0.6 + 0.6 * saturate(0.5 + det * 1.8)), wisp), fine));
}

fn earth(d: vec3f, dx: vec3f, dy: vec3f, pa: f32, cheap: bool) -> vec3f {
  let Z = u.zen.xyz; let alt = u.zen.w; let D = R + alt; let L = u.L.xyz;
  let o = Z * D;
  let cz = dot(d, Z); let tm = -D * cz;
  let pv = o + d * tm; let b = length(pv);
  let h = acos(clamp(-cz, -1.0, 1.0)) - asin(R / D);
  let cov = select(1.0 - smoothstep(-pa * 0.8, pa * 0.8, h), step(h, 0.0), cheap);
  let cs = dot(d, L);
  let phR = 0.75 * (1.0 + cs * cs);
  let phM = min(hg(cs, 0.76), 12.0);
  let haze = u.k0.z;
  var col = vec3f(0);
  //                          
  if (cov < 1.0 && tm > 0.0) {
    let ht = max(b - R, 0.0);
    if (ht < 120.0) {
      let n = pv / b; let mu = dot(n, L);
      let lit = smoothstep(-0.12 - ht * 0.002, 0.08, mu);
      let sunT = exp(-BR * airmass(mu + 0.02 + ht * 0.004) * exp(-ht / 14.0) * 0.8);
      let tau = BR * 2.0 * sqrt(6.2831 * R / 8.0) * 0.5 * exp(-ht / 8.5) * haze;
      let tmie = 0.6 * exp(-ht / 3.0) * haze;
      let sc = (vec3f(1) - exp(-tau)) * phR * 0.32 + (1.0 - exp(-tmie)) * (0.12 + 0.05 * phM);
      col = sc * sunT * lit * 1.1;
    }
    if (!cheap && u.k1.y > 0.0 && h > 0.0) { col += vec3f(40.0) * (1.0 - smoothstep(0.0045, 0.0045 + pa, acos(clamp(cs, -1.0, 1.0)))) * u.k1.y; }
  }
  if (cov > 0.0) {
    let bb = min(b, R - 0.01); let t = tm - sqrt(max(R * R - bb * bb, 0.0));
    let n = normalize(o + d * t);
    let mu = max(dot(n, -d), 0.0); let m0 = dot(n, L); let m = max(m0, 0.0);
    let p = vec2f(dot(n, u.ex.xyz), dot(n, u.ey.xyz)) * R + vec2f(u.ex.w, u.ey.w);
    let dn = min(dot(d, n), -0.03);
    let wx = (dx - d * (dot(dx, n) / dn)) * t; let wy = (dy - d * (dot(dy, n) / dn)) * t;
    let gx = vec2f(dot(wx, u.ex.xyz), dot(wx, u.ey.xyz)); let gy = vec2f(dot(wy, u.ex.xyz), dot(wy, u.ey.xyz));
    let s = 1.0 / (7000.0 * u.k1.w);
    let G = tap(p, gx, gy, s, u.k2.zw);
    let G2 = tapR(p, gx, gy, s * 5.3, u.k2.wz);
    var G3 = vec4f(0.5); if (!cheap) { G3 = tap(p, gx, gy, s * 23.0, vec2f(0.4, 0.2)); }
    let e = G.b * 0.8 + G2.b * 0.2 + (G3.b - 0.5) * 0.05 - (0.5 + (0.5 - u.k0.y) * 0.6);
    let land = smoothstep(0.0, 0.006, e);
    let dry = smoothstep(0.42, 0.62, G.a * 0.5 + tapR(p, gx, gy, s * 0.7, vec2f(0.7, 0.1)).r * 0.6 + e);
    var soil = mix(vec3f(0.06, 0.075, 0.04), vec3f(0.42, 0.31, 0.21), dry);
    soil *= 0.75 + 0.6 * (G2.a - 0.3) + 0.5 * (G3.r - 0.5) + 0.3 * (G3.g - 0.5);
    soil = mix(soil, vec3f(0.2, 0.17, 0.14), smoothstep(0.1, 0.25, e) * 0.5);
    var sea = mix(vec3f(0.004, 0.02, 0.075), vec3f(0.015, 0.12, 0.16), exp(min(e, 0.0) / 0.01) * 0.8);
    let c = clouds(p, gx, gy, cheap);
    let lt = L - n * m0; let lo = vec2f(dot(lt, u.ex.xyz), dot(lt, u.ey.xyz)) / max(m, 0.15);
    var sh = 0.0; var rel = 1.0;
    if (!cheap) {
      sh = clouds(p + lo * 5.0, gx * 2.0, gy * 2.0, true);
      let c2 = clouds(p + normalize(lo + 1e-4) * 6.0, gx * 2.0, gy * 2.0, true);
      let c1 = clouds(p, gx * 2.0, gy * 2.0, true);
      rel = clamp(1.0 + (c1 - c2) * 1.6, 0.65, 1.25);
    }
    let sunT = exp(-(BR + 0.03) * airmass(m0) * 0.7) * smoothstep(-0.06, 0.06, m0);
    let direct = sunT * (m * 0.85 + 0.15 * sqrt(m)) / 3.14159;
    let amb = vec3f(0.012, 0.022, 0.045) * smoothstep(-0.1, 0.4, m0);
    var surf = mix(sea, soil, land) * (direct * (1.0 - 0.6 * sh) + amb);
    //                   
    let hv = normalize(L - d); let nh = max(dot(n, hv), 0.0); let a2 = 0.012;
    let dd = nh * nh * (a2 - 1.0) + 1.0; let spec = a2 / (3.14159 * dd * dd);
    let fr = 0.02 + 0.98 * pow(1.0 - mu, 5.0);
    surf += (1.0 - land) * (1.0 - sh) * sunT * min(spec * fr * 0.25 / max(mu, 0.1), 3.0) * u.k0.w * step(0.0, m0);
    surf += (1.0 - land) * fr * vec3f(0.03, 0.06, 0.12) * smoothstep(-0.1, 0.4, m0);
    let cl = vec3f(0.92, 0.93, 0.95) * (direct * rel + amb * 1.5);
    surf = mix(surf, cl, c);
    //                   
    let am = airmass(mu);
    let tau = (BR * mix(1.0, 0.65, c) + vec3f(0.02)) * am * haze;
    let T = exp(-tau);
    let ins = (vec3f(1) - T) * (BR / (BR + 0.02)) * phR * 0.13 * exp(-BR * airmass(m0) * 0.35) * smoothstep(-0.12, 0.25, m0);
    let mie = (1.0 - exp(-0.03 * am * haze)) * (0.03 + 0.012 * phM) * sunT;
    let g = surf * T + ins * 1.5 + mie;
    col = mix(col, g, cov);
  }
  return col;
}
`;
const MAIN =
  COMMON +
  /* wgsl */ `
@group(0) @binding(3) var depthT: texture_depth_2d;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  if (textureLoad(depthT, vec2i(fc.xy), 0) > 0.0) { discard; }
  let ndc = vec2f(fc.x / u.res.x * 2.0 - 1.0, 1.0 - fc.y / u.res.y * 2.0) + u.res.zw;
  let d = normalize(u.fwd.xyz + u.right.xyz * ndc.x * u.right.w + u.up.xyz * ndc.y * u.up.w);
  let kk = 2.0 * u.up.w / u.res.y * dot(d, u.fwd.xyz);
  let dx = (u.right.xyz - d * dot(d, u.right.xyz)) * kk; let dy = (u.up.xyz - d * dot(d, u.up.xyz)) * kk;
  var col = earth(d, dx, dy, length(dx), false) * u.L.w;
  return vec4f(max(col, vec3f(0)), 0.0);
}`;
const ENV =
  COMMON +
  /* wgsl */ `
@group(0) @binding(3) var outT: texture_storage_2d_array<rgba16float, write>;
@compute @workgroup_size(8, 8) fn env(@builtin(global_invocation_id) g: vec3u) {
  let f = (vec2f(g.xy) + 0.5) / 128.0 * 2.0 - 1.0; var d = vec3f(f.x, 1.0 - abs(f.x) - abs(f.y), f.y);
  let t = max(-d.y, 0.0); d.x += select(t, -t, d.x >= 0.0); d.z += select(t, -t, d.z >= 0.0); d = normalize(d);
  let a = normalize(cross(d, select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(d.y) > 0.9))); let b = cross(d, a);
  let col = earth(d, a * 0.02, b * 0.02, 0.02, true) * u.k1.z;
  textureStore(outT, g.xy, 0, vec4f(max(col, vec3f(0)), 1));
}`;
let shared = null;
function prepare(device) {
  if (shared?.device === device) return shared.p;
  const p = (async () => {
    const mod = async (code) => {
      const m = device.createShaderModule({ code, label: 'earth' });
      const e = (await m.getCompilationInfo()).messages.find((x) => x.type === 'error');
      if (e) throw new Error(`earth ${e.lineNum}: ${e.message}`);
      return m;
    };
    const [mb, mm, mf, me] = await Promise.all([BAKE, MIP, MAIN, ENV].map(mod));
    const cp = (module, entryPoint) =>
      device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint } });
    const [pb, pm, pe, pipe] = await Promise.all([
      cp(mb, 'bake'),
      cp(mm, 'mip'),
      cp(me, 'env'),
      device.createRenderPipelineAsync({
        label: 'earth',
        layout: 'auto',
        vertex: { module: mf, entryPoint: 'vs' },
        fragment: { module: mf, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
      }),
    ]);
    const N = 2048,
      n = 12;
    const tex = device.createTexture({
      size: [N, N],
      format: 'rgba16float',
      mipLevelCount: n,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
    });
    const v = (m) => tex.createView({ baseMipLevel: m, mipLevelCount: 1 });
    const enc = device.createCommandEncoder(),
      c = enc.beginComputePass();
    c.setPipeline(pb);
    c.setBindGroup(
      0,
      device.createBindGroup({ layout: pb.getBindGroupLayout(0), entries: [{ binding: 0, resource: v(0) }] }),
    );
    c.dispatchWorkgroups(N / 8, N / 8);
    c.setPipeline(pm);
    for (let m = 1; m < n; m++) {
      c.setBindGroup(
        0,
        device.createBindGroup({
          layout: pm.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: v(m - 1) },
            { binding: 1, resource: v(m) },
          ],
        }),
      );
      const k = Math.ceil(Math.max(1, N >> m) / 8);
      c.dispatchWorkgroups(k, k);
    }
    c.end();
    device.queue.submit([enc.finish()]);
    const smp = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      maxAnisotropy: 8,
    });
    return { pipe, pe, view: tex.createView(), smp };
  })();
  shared = { device, p };
  return p;
}
/*                                        */
export function place(K, cam, sun) {
  const f = norm(mad(cam.target, cam.position, -1)),
    r = norm(cross(f, cam.up || [0, 1, 0])),
    u = cross(r, f),
    ty = Math.tan((cam.fovY * D2R) / 2);
  const dip = Math.acos(RE / (RE + K.alt));
  let Z;
  const fixed = K.up ? norm(K.up) : K.dir ? mul(norm(K.dir), -1) : null;
  if (fixed) Z = fixed;
  else if (K.aim) {
    const g = norm(mad(K.aim, cam.position, -1)),
      e = dip + (K.lift || 0) * D2R;
    const uu = rot(perp(u, g), g, (K.roll || 0) * D2R);
    Z = norm(mad(mul(uu, Math.cos(e)), g, -Math.sin(e)));
  } else {
    const a = Math.atan(K.horizon * ty),
      e = a + dip;
    const uu = rot(u, f, (K.roll || 0) * D2R);
    Z = norm(mad(mul(uu, Math.cos(e)), f, -Math.sin(e)));
  }
  let L = K.light ? norm(K.light) : norm(sun);
  if (!K.light && K.sunEl != null) {
    const el = Math.asin(Math.max(-1, Math.min(1, dot(L, Z)))),
      want = Math.max(el, K.sunEl * D2R);
    L = norm(mad(mul(perp(L, Z), Math.cos(want)), Z, Math.sin(want)));
  }
  let ex = fixed ? perp(K.north || (Math.abs(Z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]), Z) : perp(f, Z);
  if (K.turn) ex = rot(ex, Z, K.turn * D2R);
  const ey = cross(Z, ex);
  return { Z, L, ex, ey };
}

function aim(c) {
  const [ox, oy] = c.frameOffset || [0, 0];
  if (!ox && !oy) return c;
  const v = mad(c.target, c.position, -1),
    d = len(v),
    f = norm(v),
    r = norm(cross(f, c.up || [0, 1, 0])),
    u = cross(r, f),
    ty = Math.tan((c.fovY * D2R) / 2);
  return { ...c, target: mad(c.position, norm(mad(mad(f, r, (-ox * ty * 16) / 9), u, -oy * ty)), d), up: u };
}
const KEYS = [
  ...Object.keys(DEFAULTS),
  'up',
  'dir',
  'aim',
  'lift',
  'light',
  'heading',
  'north',
  'turn',
  'sunDisk',
  'glare',
  'clear',
  'clock',
];
const table = (v) =>
  v === true || v === false
    ? { '*': v }
    : v && typeof v === 'object'
      ? KEYS.some((k) => k in v)
        ? { '*': v }
        : v
      : {};
/*                                */
export function wantFor(s, cfg, all) {
  const A = table(cfg?.earth),
    B = table(globalThis.__cfg?.earth);
  const list = [all ? {} : null, A['*'], A[s.id], s.earth ?? s.look?.earth, B['*'], B[s.id]].filter((v) => v != null);
  let o = null;
  for (const v of list) o = v === false ? null : { ...o, ...(v === true ? {} : v) };
  return o;
}
export async function create(device, film, scale = 1, want = (s) => s.earth) {
  const S = await prepare(device);
  const shots = film.shots.map((s) => {
    const w = want(s);
    if (!w) return null;
    const K = { ...DEFAULTS, ...w },
      tm = s.start + s.duration / 2;
    const G = place(K, aim(film.cameraAt(tm)), film.sunAt(tm).dir);
    const U = new Float32Array(SLOTS.length * 4),
      put = (k, v, w = 0) => {
        U.set(v, AT[k]);
        U[AT[k] + 3] = w;
      };
    const hold = Math.min(4, Math.max(0.25, 1.1 / (s.exposure || 1.1)));
    put('zen', G.Z, K.alt);
    put('L', G.L, K.gain * K.exposure * scale * hold);
    put('ex', G.ex);
    put('ey', G.ey);
    U.set([K.cover, K.land, K.haze, K.glint], AT.k0);
    U.set([0, K.sunDisk ?? 1, K.env * scale, K.scale], AT.k1);
    const q = (i) => (((Math.sin(K.seed * 12.9898 + i * 78.233) * 43758.5453) % 1) + 1) % 1;
    U.set([q(1), q(2), q(3), q(4)], AT.k2);
    const ub = device.createBuffer({ size: U.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(ub, 0, U);
    return { s, K, G, U, ub, cache: new WeakMap() };
  });
  const at = (f) => f.shotIndex ?? film.shotIndexAt(f.t);
  return {
    shots,
    has: (i) => !!shots[i],
    render(f) {
      const q = shots[at(f)];
      if (!q || !f.depth?.texture || !f.camera?.forward) return false;
      const { U, K, s } = q,
        c = f.camera,
        w = f.width,
        h = f.height,
        ty = Math.tan((c.fovY * D2R) / 2);
      U.set(c.right, 0);
      U[3] = (ty * w) / h;
      U.set(c.up, 4);
      U[7] = ty;
      U.set(c.forward, 8);
      U[11] = (2 * ty) / h;
      U[12] = w;
      U[13] = h;
      U[14] = f.jitter ? (f.jitter[0] * 2) / w : 0;
      U[15] = f.jitter ? (-f.jitter[1] * 2) / h : 0;
      const t = K.clock ? (f.t ?? s.start) : (f.t ?? s.start) - s.start - s.duration / 2,
        hd = (K.heading ?? 60) * D2R;
      U[AT.ex + 3] = Math.cos(hd) * K.drift * t;
      U[AT.ey + 3] = Math.sin(hd) * K.drift * t;
      device.queue.writeBuffer(q.ub, 0, U);
      let g = q.cache.get(f.depth.texture);
      if (!g) {
        g = device.createBindGroup({
          layout: S.pipe.getBindGroupLayout(0),
          entries: [{ buffer: q.ub }, S.smp, S.view, f.depth.texture.createView({ aspect: 'depth-only' })].map(
            (resource, binding) => ({ binding, resource }),
          ),
        });
        q.cache.set(f.depth.texture, g);
      }
      const enc = f.encoder || device.createCommandEncoder();
      const rp = enc.beginRenderPass({
        label: 'sky',
        colorAttachments: [{ view: f.targetView || f.target.createView(), loadOp: 'load', storeOp: 'store' }],
      });
      rp.setPipeline(S.pipe);
      rp.setBindGroup(0, g);
      rp.draw(3);
      rp.end();
      if (!f.encoder) device.queue.submit([enc.finish()]);
      return true;
    },
    /*                                                                 */
    capture(i, view) {
      const q = shots[i];
      if (!q || !q.K.env) return false;
      const enc = device.createCommandEncoder(),
        c = enc.beginComputePass();
      c.setPipeline(S.pe);
      c.setBindGroup(
        0,
        device.createBindGroup({
          layout: S.pe.getBindGroupLayout(0),
          entries: [{ buffer: q.ub }, S.smp, S.view, view].map((resource, binding) => ({ binding, resource })),
        }),
      );
      c.dispatchWorkgroups(16, 16);
      c.end();
      device.queue.submit([enc.finish()]);
      return true;
    },
    captureFor(sun, view, shot) {
      if (shot != null) return this.capture(shot, view);
      const L = norm(Array.from(sun));
      let best = -1,
        bd = -2;
      shots.forEach((q, i) => {
        if (!q) return;
        const c = dot(L, norm(film.sunAt(q.s.start + q.s.duration / 2).dir));
        if (c > bd) {
          bd = c;
          best = i;
        }
      });
      return best >= 0 && this.capture(best, view);
    },
    info: (i) =>
      shots[i] && {
        center: mul(shots[i].G.Z, -1),
        up: shots[i].G.Z,
        light: shots[i].G.L,
        radius: Math.asin(RE / (RE + shots[i].K.alt)) / D2R,
      },
    dispose() {
      shots.forEach((q) => q?.ub.destroy());
    },
  };
}

function clearSun(v, sky, film) {
  if (!sky.setRotation || !sky.sunLight || !sky.planetAngularRadius) return;
  sky.setRotation(null);
  const c0 = norm(sky.centerDirection),
    limb = sky.planetAngularRadius;
  v.shots.forEach((q) => {
    if (!q || q.K.clear === false) return;
    const { s, G } = q,
      dirs = [0, 0.5, 0.999].map((u) => norm(film.sunAt(s.start + s.duration * u).dir)),
      L = dirs[1];
    const vis = () => Math.min(...dirs.map((d) => sky.sunLight(d).visibility ?? 1));
    const min = limb + 0.6,
      want = mul(G.Z, -1),
      ang = Math.acos(Math.max(-1, Math.min(1, dot(want, L))));
    const c = ang >= min ? want : norm(mad(mul(L, Math.cos(min)), perp(want, L), Math.sin(min)));
    const ax = len(cross(c0, c)) > 1e-5 ? norm(cross(c0, c)) : perp([0, 0, 1], c0),
      a = Math.acos(Math.max(-1, Math.min(1, dot(c0, c))));
    let best = null;
    for (let k = 0; k < 24 && !(best?.v > 0.97); k++) {
      const sw = ((k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI) / 12;
      const rows = [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ].map((e) => rot(rot(e, ax, a), c, sw).map((x) => +x.toFixed(5)));
      sky.setRotation(rows);
      const w = vis();
      if (!best || w > best.v) best = { rows, v: w };
    }
    s.planet = { ...s.planet, rotation: best.rows };
  });
  sky.setRotation(null);
}
/*                                                                                               */
export async function wrap(sky, ctx, all = false) {
  if (globalThis.__farAhead && ctx?.device) import('./far/earth.js').then((m) => m.ahead(ctx.device)).catch(() => {});
  const want = (s) => wantFor(s, ctx.config, all);
  if (!ctx?.film?.shots?.some(want)) return sky;
  let E;
  try {
    E = await create(ctx.device, ctx.film, sky.encoding?.exposureScale ?? 1, want);
  } catch (e) {
    console.error('earth:', e);
    return sky;
  }
  try {
    clearSun(E, sky, ctx.film);
  } catch (e) {
    console.warn('earth:', e);
    sky.setRotation?.(null);
  }
  globalThis.__earth = E;
  const at = (f) => f.shotIndex ?? ctx.film.shotIndexAt(f.t);
  return Object.defineProperties(
    Object.defineProperties({}, Object.getOwnPropertyDescriptors(sky)),
    Object.getOwnPropertyDescriptors({
      render: (f) => E.render(f) || sky.render(f),
      settle: async (f) => {
        if (f?.t != null && E.has(at(f))) return;
        return sky.settle?.(f);
      },
      glare: (i) => (E.has(i) ? (E.shots[i].K.glare ?? 0) : sky.glare ? sky.glare(i) : 1),
      dispose() {
        E.dispose();
        if (globalThis.__earth === E) globalThis.__earth = null;
        sky.dispose?.();
      },
    }),
  );
}
