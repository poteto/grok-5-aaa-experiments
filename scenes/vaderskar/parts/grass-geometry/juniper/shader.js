export const shader = (o) => /*wgsl*/ `
fn jnVis(p: vec3f) -> f32 { return ${o.fast ? 'gSunVis1(p)' : 'gSunVis(p)'}; }
fn jnGust(xz: vec2f, t: f32) -> f32 { return ${o.gust ? 'gGust(xz, t)' : '1.0'}; }
fn jnOut(c: vec3f, a: f32, p: vec3f, q: vec3f, px: vec2f, share: f32) -> GOut { ${o.lit ? 'return gOutAL(c, a, p, q, share);' : o.gust ? 'return gOutA(c, a, p, q);' : 'if (a < gDither(px)) { discard; } return gOut(c, p, q);'} }

struct JnU { k0: vec4f, k1: vec4f, k2: vec4f, alb: vec4f, tip: vec4f, r0: vec4f, r1: vec4f, r2: vec4f };
@group(1) @binding(0) var<uniform> jnU: JnU;
struct JnP { root: vec4f, tint: vec4f, ext: vec4f, misc: vec4f, hot: vec4f };
@group(1) @binding(1) var<storage, read> jnP: array<JnP>;
struct JnW { V: vec4f, X: vec4f, Y: vec4f, r: vec4f };
@group(1) @binding(2) var<storage, read> jnW: array<JnW>;
@group(1) @binding(3) var<storage, read> jnF: array<vec4f>;
@group(1) @binding(4) var jnA: texture_2d<f32>;
@group(1) @binding(5) var jnB: texture_2d<f32>;
@group(1) @binding(6) var jnS: sampler;
@group(1) @binding(7) var jnC: texture_2d<f32>;

struct JnI { @location(0) p: vec3f, @location(1) uv: vec2f, @location(2) e: vec3f };
struct JnV {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) p: vec3f,
  @location(2) q: vec3f,
  @location(3) amb: vec4f,
  @location(4) @interpolate(flat) id: vec3f,
};

fn jnH(x: f32) -> f32 { var q = fract(x * 0.1031); q *= q + 33.33; q *= q + q; return fract(q); }
fn jnN(x: f32) -> f32 {
  let i = floor(x); let f = x - i; let u = f * f * (3.0 - 2.0 * f); return mix(jnH(i), jnH(i + 1.0), u) * 2.0 - 1.0;
}
fn jnN2(p: vec2f) -> f32 {
  let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f); let k = i.x + i.y * 57.0;
  return mix(mix(jnH(k), jnH(k + 1.0), u.x), mix(jnH(k + 57.0), jnH(k + 58.0), u.x), u.y);
}

fn jnWind(root: vec3f, rel: vec3f, h: f32, amp: f32, seed: f32, t: f32) -> vec3f {
  let gw = gWind().xz; let sp = length(gw);
  if (sp < 0.01 || amp <= 0.0) { return vec3f(0.0); }
  let d = gw / sp; let s = vec2f(-d.y, d.x);
  let along = dot(root.xz, d);
  let env = jnN((t - along / 6.0) * 0.45 + seed) * 0.6 + jnN((t - along / 6.0) * 1.1 + seed * 3.1) * 0.4;
  let gust = clamp(0.55 * jnGust(root.xz, t) + 0.45 + 0.9 * env, 0.1, 1.8);
  let b = dot(rel, vec3f(2.3, 1.7, 2.9)) + seed * 5.0;
  let warp = t * 1.3 + 0.8 * jnN(t * 0.37 + b);
  let o1 = jnN(warp * 1.6 + b * 3.0);
  let o2 = jnN(warp * 3.1 + b * 7.0 + 11.0);
  let o3 = jnN(warp * 1.3 + b * 5.0 + 23.0);
  let k = min(sp / 5.5, 1.8) * amp * jnU.k0.z;
  let hh = h * h;
  let push = (gust - 0.3) * 0.035 * hh + (o1 * 0.022 + o2 * 0.008) * gust * h;
  let side = o3 * 0.016 * gust * h;
  let m = (d * push + s * side) * k;
  return vec3f(m.x, (o2 * 0.006 - 0.2 * push) * k * h, m.y);
}

@vertex fn vs(i: JnI, @builtin(instance_index) ii: u32) -> JnV {
  let vi = u32(i.e.x + 0.5); let W = jnW[vi]; let pl = jnP[u32(W.V.w + 0.5)];
  let F = jnF[ii];
  let o0 = i.p - W.r.xyz;
  let p = select(i.p, W.r.xyz + vec3f(o0.x * F.y + o0.z * F.z, o0.y, o0.z * F.y - o0.x * F.z), W.r.w > 0.5);
  let rel = p - pl.root.xyz;
  let h = clamp(i.e.y / pl.root.w, 0.0, 1.2);
  let dist = length(gCam() - p);
  let amp = pl.ext.y * clamp(pl.root.w / 1.6, 0.5, 1.6) * (1.0 - smoothstep(60.0, 120.0, dist));
  let w0 = jnWind(pl.root.xyz, rel, h, amp, pl.ext.z, gTime());
  let w1 = jnWind(pl.root.xyz, rel, h, amp, pl.ext.z, gPrevTime());
  var o: JnV;
  o.p = p + w0; o.q = p + w1;
  o.pos = gViewProj() * vec4f(o.p, 1.0);
  o.uv = i.uv;
  let L = gSunDir();
  let lh = max(length(L.xz), 0.05);
  let tH = (pl.ext.x * 1.1 - dot(rel.xz, L.xz / lh)) / lh;
  let tV = select(pl.root.w * 1.05 - rel.y, pl.root.w * 1.2 - i.e.y, pl.misc.y > 0.5) / max(L.y, 0.1);
  let ext = mix(1.0, jnVis(p + L * (clamp(min(tH, tV), 0.0, 8.0) + 0.4)), jnU.k2.y);
  let n = normalize(W.V.xyz + vec3f(0.0, 0.8, 0.0));
  o.amb = vec4f(gCanopy(p + W.V.xyz * 0.5, n), ext);
  o.id = vec3f(f32(vi), F.x, length(w0) * 20.0);
  return o;
}

@fragment fn fs(i: JnV) -> GOut {
  let A = textureSampleBias(jnA, jnS, i.uv, -1.0);
  let B = textureSampleBias(jnB, jnS, i.uv, -1.0);
  let hue = (textureSampleLevel(jnC, jnS, i.uv, 0.0).r - 0.5) * 4.0;
  let a = clamp(A.r * jnU.k2.z, 0.0, 1.0);
  if (a < 0.02) { discard; }
  let fd = i.id.y;
  if (fd < 0.999) {
    let z = fract(gDither(i.pos.xy) + 0.618);
    if (select((z < -fd), (z >= fd), (fd > 0.0))) { discard; }
  }
  let W = jnW[u32(i.id.x + 0.5)]; let pl = jnP[u32(W.V.w + 0.5)];
  let nxy = B.rg * 2.0 - 1.0;
  let n = normalize(W.X.xyz * nxy.x + W.Y.xyz * nxy.y + W.V.xyz * sqrt(max(0.02, 1.0 - dot(nxy, nxy))));
  let L = gSunDir(); let E = gSunE(); let V = normalize(gCam() - i.p);
  let sky0 = A.g * A.g;
  let cav = A.b;
  let v0 = B.a * B.a;
  let ss = jnU.k0.x;
  let ext = i.amb.w;
  let sky = pow(max(sky0, 0.002), ss) * pl.ext.w;
  let vl = clamp(dot(V, L), -1.0, 1.0);
  let hot = pl.hot.x * smoothstep(0.35, 0.8, vl);
  let tq = -log(max(v0, 0.004)) * ss * pl.tint.w / (1.0 + hot);
  let vis = exp(-tq) * ext;
  let beta = acos(vl);
  let gR = (sin(beta) + (3.14159 - beta) * vl) / 9.42478 * 2.0;
  let gT = (sin(beta) - beta * vl) / 9.42478 * 2.0;
  let nl = dot(n, L);
  let form = clamp((nl + 0.35) / 1.35, 0.0, 1.0);
  let wood = smoothstep(0.2, 0.5, A.a);
  let grey = smoothstep(0.6, 0.95, A.a);
  let tone = B.b;
  var alb = mix(jnU.alb.rgb, jnU.tip.rgb, smoothstep(0.25, 0.95, tone)) * pl.tint.rgb;
  alb *= max(vec3f(1.0 + hue * 0.04, 1.0 + hue * 0.01, 1.0 - hue * 0.05), vec3f(0.5));
  alb *= mix(vec3f(1.0), vec3f(1.45, 0.95, 0.75), clamp(pl.hot.y * smoothstep(0.35, 0.8, vl), 0.0, 1.0));
  alb = mix(alb, mix(vec3f(0.05, 0.045, 0.035), vec3f(0.11, 0.108, 0.095) * pl.misc.x, grey), wood);
  let gk = jnU.k1.z * pl.misc.w;
  let grain = max(0.08, 1.0 + gk * ((cav - 0.57) * 1.7 + (clamp(sky0 / 0.4, 0.2, 1.8) - 1.0) * 0.4));
  var dif = mix(gR * 1.7, (0.1 + 1.3 * form * (0.6 + 0.4 * form) * 1.1) * (0.6 + 0.8 * gR), jnU.k1.y);
  let fm = clamp((nl + 0.05) / 1.05, 0.0, 1.0);
  dif = mix(dif, (0.1 + 2.3 * fm * (0.6 + 0.4 * fm)) * (0.6 + 0.8 * gR), pl.hot.w * jnU.k1.y / 0.7);
  var lit = dif * vis * grain;
  let knee = 0.7 + 0.45 * pl.hot.w;
  lit = lit / (1.0 + knee * lit) * (1.35 + 0.3 * pl.hot.w);
  var sun = alb * E * (lit * (1.0 + pl.hot.z * smoothstep(0.35, 0.8, vl)));
  sun *= mix(vec3f(1.0), vec3f(1.06, 0.97, 1.04), pl.hot.w * smoothstep(0.3, 0.9, lit) * (1.0 - wood));
  let tv = exp(-tq * 0.85) * ext;
  sun += alb * vec3f(0.85, 0.9, 0.3) * E * ((gT * 0.8 + 0.1 * (1.0 - form)) * tv * grain * jnU.k0.y * pl.misc.z * (1.0 - wood));
  let hv = normalize(L + V);
  sun += E * alb * (pow(max(dot(n, hv), 0.0), 10.0) * 0.08 * jnU.k1.w * vis * grain);
  let amb = alb * i.amb.rgb * vk_cvAmb(vk_cvDeep(sky, 0.500), alb * 1.6) * (jnU.k1.x * mix(1.0, 0.35 + 1.1 * cav, min(gk, 1.0)));
  var c = (sun * 1.55 + amb * 1.2) * jnU.k0.w;
  if (jnU.k2.x > 0.5) {
    c = vec3f(vis) * 0.6;
    if (jnU.k2.x > 1.5) { c = vec3f(sky) * 0.6; }
    if (jnU.k2.x > 2.5) { c = (n * 0.5 + 0.5) * 0.6; }
    if (jnU.k2.x > 3.5) { c = vec3f(ext) * 0.6; }
    if (jnU.k2.x > 4.5) { c = vec3f(cav) * 0.6; }
  }
  let lw = vec3f(0.2126, 0.7152, 0.0722);
  return jnOut(c, a, i.p, i.q, i.pos.xy, dot(sun, lw) / max(dot(sun + amb, lw), 1e-5));
}

struct JnS { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vsShadow(i: JnI) -> JnS { return JnS(gShadowClip(i.p), i.uv); }
@fragment fn fsShadow(i: JnS) { if (textureSampleLevel(jnA, jnS, i.uv, 1.0).r < 0.4) { discard; } }
`;
