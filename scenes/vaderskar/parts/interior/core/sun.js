export const SUNLIGHT = {
  sunlight: 1,
  slSun: 1,
  slContact: 1,
  slLevel: 1.5,
  slOver: 2.2,
  slRange: 0.5,
  slGrain: 2.0,
  slRelief: 2.2,
  slCavity: 0.8,
  slWarm: [1.25, 1.0, 0.66],
  slChroma: 1.0, // colour kept in the lit surface
  slSheen: 0.3,
  slPen: 1.0,
  slPenMax: 0.011,
  slGlass: 0.8,
  slTight: 1.0,
  slCast: 0.6,
  slMid: 0.6,
};

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const f = (x) => (+x).toFixed(5);
const BIND = 8;

export const layout = () => {
  const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT;
  return [
    { binding: BIND, visibility: VF, buffer: { type: 'uniform' } },
    { binding: BIND + 1, visibility: VF, texture: {} },
  ];
};

function interleave(P, w, h) {
  const n = w * h,
    D = new Uint8Array(n * 4),
    D32 = new Uint32Array(D.buffer);
  for (let y = 0; y < h; y++) {
    let r = 0,
      g = 0,
      b = 0;
    for (let i = y * w, e = i + w; i < e; i++) {
      r = (r + P[i]) & 255;
      g = (g + P[i + n]) & 255;
      b = (b + P[i + 2 * n]) & 255;
      D32[i] = r | (g << 8) | (b << 16) | 0xff000000;
    }
  }
  return D;
}

export async function create(ctx, L, windows = []) {
  const dev = ctx.device,
    U = new Float32Array(32),
    ubo = ctx.buffer(U.byteLength, 'uniform');
  let tex,
    ok = false,
    bytes = 0;
  const C = L?.meta?.contact;
  try {
    if (
      C &&
      C.v === 1 &&
      L.buf &&
      (L.contact || L.buf.byteLength >= C.offset + L.W * L.H * C.fine * C.fine * C.planes)
    ) {
      const w = L.W * C.fine,
        h = L.H * C.fine,
        n = w * h,
        D = L.contact || interleave(new Uint8Array(L.buf, C.offset, n * C.planes), w, h);
      tex = dev.createTexture({
        size: [w, h],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
      dev.queue.writeTexture({ texture: tex }, D, { bytesPerRow: w * 4 }, [w, h]);
      if (dev.vkBC7) tex = await dev.vkBC7(tex, 1);
      ok = true;
      bytes = n * 4;
    }
  } catch (e) {
    ctx.warn('sunlight contact: ' + e.message);
  }
  if (!ok) {
    tex = dev.createTexture({
      size: [1, 1],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    dev.queue.writeTexture({ texture: tex }, new Uint8Array([255, 255, 255, 255]), { bytesPerRow: 4 }, [1, 1]);
  }
  const panes = (k) => {
    const w = windows[k] || {};
    return [(w.casements || 3) * (w.cols || 2), w.rows || 2];
  };
  return {
    ok,
    resources: [{ buffer: ubo }, tex.createView()],
    update(S, coreU) {
      const g = (k) => S[k] ?? SUNLIGHT[k],
        on = g('sunlight') > 0 ? 1 : 0;
      const w = g('slWarm'),
        wl = lum(w);
      U.set([on * (g('slSun') > 0 ? 1 : 0), ok ? on * g('slContact') : 0, g('slLevel'), g('slRange')], 0);
      U.set([g('slGrain'), g('slRelief'), g('slCavity'), g('slChroma')], 4);
      U.set([w[0] / wl, w[1] / wl, w[2] / wl, g('slSheen')], 8);
      U.set([g('slPen'), g('slPenMax'), g('slGlass'), 0], 12);
      U.set([g('slTight'), g('slCast'), g('slMid'), 0], 16);
      let k = 2;
      if (coreU)
        for (let i = 0; i < 3; i++) {
          const o = 32 + i * 12 + 8;
          if (coreU[o] * coreU[16] + coreU[o + 1] * coreU[17] + coreU[o + 2] * coreU[18] < -0.05) {
            k = i;
            break;
          }
        }
      U.set([k, ...panes(k), 0], 20);
      U.set([g('slOver'), 0, 0, 0], 24);
      dev.queue.writeBuffer(ubo, 0, U);
    },
    stats: () => ({ contact: ok ? `${(C.texel * 1000).toFixed(1)} mm` : 'off', mb: +(bytes / 1048576).toFixed(1) }),
    dispose() {
      tex.destroy();
      ubo.destroy();
    },
  };
}

export const wgsl = (roll = 'U.curve.zw') => /* wgsl */ `
fn slRollP() -> vec2f { return ${roll}; }
struct SLU { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, w: vec4f, f: vec4f, g: vec4f };
@group(1) @binding(${BIND}) var<uniform> SL: SLU;
@group(1) @binding(${BIND + 1}) var tSL: texture_2d<f32>;

fn slOn() -> bool { return SL.a.x > 0.5; }

fn slDisk(i: i32, n: f32, R: mat2x2f) -> vec2f {
  let a = f32(i) * 2.3999632; let r = sqrt((f32(i) + 0.5) / n);
  return R * vec2f(cos(a), sin(a)) * r;
}
fn slSunVis(p: vec3f, gn: vec3f, px: vec2f) -> f32 {
  if (U.sun.w < 0.5) { return 0.0; }
  let tx = U.shadow.x * U.shadow.y;
  let q = (U.sunM * vec4f(p + gn * max(0.0015, tx * 1.5), 1.0)).xyz;
  let uv = q.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || q.z > 1.0) { return 0.0; }
  let ax = vec3f(U.sunM[0].x, U.sunM[1].x, U.sunM[2].x); let ay = vec3f(U.sunM[0].y, U.sunM[1].y, U.sunM[2].y);
  let az = vec3f(U.sunM[0].z, U.sunM[1].z, U.sunM[2].z);
  let sx = length(ax); let nz = max(-dot(gn, az) * U.shadow.z, 0.15);
  let slope = clamp(vec2f(dot(gn, ax / sx), -dot(gn, ay / sx)) / nz * U.shadow.y / U.shadow.z, vec2f(-2.0), vec2f(2.0));
  let z = q.z - (0.0015 + tx) / U.shadow.z;
  let dim = vec2f(textureDimensions(tSun));
  let rot = frameNoise(px) * 6.2831853; let cs = cos(rot); let sn = sin(rot); let R = mat2x2f(cs, sn, -sn, cs);
  let search = max(SL.d.y, 0.002) / U.shadow.y;
  var bs = 0.0; var bn = 0.0; var near = 1e9;
  let d0 = textureLoad(tSun, vec2i(clamp(uv * dim, vec2f(0.0), dim - 1.0)), 0);
  if (d0 < z) { bs += d0; bn += 1.0; near = z - d0; }
  for (var i = 0; i < 12; i++) {
    let o = slDisk(i, 12.0, R) * search;
    let d = textureLoad(tSun, vec2i(clamp((uv + o) * dim, vec2f(0.0), dim - 1.0)), 0);
    let zz = z + dot(slope, o);
    if (d < zz) { bs += d; bn += 1.0; near = min(near, zz - d); }
  }
  if (bn == 0.0) { return 1.0; }
  if (bn > 12.5) { return 0.0; }
  let dist = mix((z - bs / bn), near, 0.35) * U.shadow.z;
  let rad = clamp(dist * 0.00465 * SL.d.x, tx * 0.75, max(SL.d.y, tx)) / U.shadow.y;
  var s = 0.0;
  for (var i = 0; i < 24; i++) {
    let o = slDisk(i, 24.0, R) * rad;
    s += textureSampleCompareLevel(tSun, sCmp, uv + o, z + dot(slope, o));
  }
  return s / 24.0;
}

fn slGlass(p: vec3f) -> f32 {
  if (SL.d.z <= 0.0) { return 1.0; }
  let k = i32(SL.w.x); let c = U.win[k * 3]; let rt = U.win[k * 3 + 1]; let n = U.win[k * 3 + 2].xyz;
  let dn = -dot(U.sun.xyz, n); if (dn < 0.05) { return 1.0; }
  let t = dot(p - c.xyz, n) / dn; if (t < 0.05) { return 1.0; }
  let h = p + U.sun.xyz * t - c.xyz;
  let g = vec2f(dot(h, rt.xyz), h.y);
  let cell = g / vec2f(c.w, rt.w) * 0.5 + 0.5;
  let id = floor(cell * SL.w.yz); let lc = fract(cell * SL.w.yz) - 0.5;
  let h1 = vkHash2(vec2i(id) + vec2i(31, 17)); let h2 = vkHash2(vec2i(id) + vec2i(5, 91));
  let h3 = vkHash2(vec2i(id) + vec2i(77, 3));
  let pane = (h1 - 0.5) * 0.10 + dot(lc, vec2f(h2 - 0.5, h3 - 0.5)) * 0.14;
  let dir = select(vec2f(1.0, 3.2), vec2f(3.2, 1.0), h3 > 0.6);
  let wq = (g + vec2f(h1, h2) * 7.0) * dir * 0.9;
  let w1 = noiseTex(wq, 2.0).r - 0.5; let w2 = noiseTex(wq * vec2f(1.7, 2.9) + 0.37, 2.0).g - 0.5;
  let wave = w1 * 0.35 + w2 * 0.25;
  let low = smoothstep(-0.1, -0.5, lc.y) * 0.07;
  let grow = smoothstep(0.05, 1.2, t);
  return max(1.0 + (pane + wave * grow - low) * SL.d.z, 0.5);
}

fn slRoll(l: f32) -> f32 {
  let t0 = slRollP().y; let R = slRollP().x; if (l <= t0) { return l; }
  let x = (l - t0) / R; return t0 + R * x / (1.0 + x);
}
fn slUnroll(y: f32) -> f32 {
  let t0 = slRollP().y; let R = slRollP().x; if (y <= t0) { return y; }
  let u = min((y - t0) / R, 0.93); return t0 + R * u / (1.0 - u);
}

// Returns outgoing radiance in scene units. E is the indirect light already on the surface.
fn slSun(p: vec3f, gn: vec3f, n: vec3f, v: vec3f, diff: vec3f, f0: vec3f, rough: f32, ao: f32, sunC: vec3f, sv: f32, E: vec3f) -> vec3f {
  let L = U.sun.xyz; let ex = max(U.gain.x * U.gain.y, 1e-4);
  let nl0 = max(dot(gn, L), 0.0);
  let metalK = 1.0 - M.p0.y;
  let mean = clamp(M.p4.z * param_albedo(), 0.03, 0.9) * max(metalK, 0.05);
  let la = max(vkLuma(diff), 1e-3);
  let under = mean * vkLuma(E) * ex;
  let base = mean * max(nl0, 0.03) / (0.35 * 0.6);
  let want = max(SL.a.z * pow(base, SL.a.w), slRoll(under) * SL.f.x) * mix(0.0, 1.0, saturate(param_sun())) ;
  let glass = slGlass(p);
  let det = clamp(log(la / mean), -1.5, 1.0);
  let x = dot(n - gn, L) / max(nl0, 0.3) * SL.b.y * param_relief() * mix(0.6, 1.0, saturate(M.p4.y / 2.0));
  let d = det * SL.b.x + 0.8 * tanh(x / 0.8) + log(max(ao, 0.1)) * SL.b.z + log(glass);
  let dd = 1.1 * tanh(d / 1.1);
  let total = want * exp(dd) * max(param_sun(), 1.0);
  // colour of surface and light, held against the bleaching of bright tones
  let hue = max(mix(vec3f(1.0), diff / la, SL.b.w), vec3f(0.0));
  let sc = sunC / max(vkLuma(sunC), 1e-6) * SL.c.rgb;
  var col = hue * sc; col /= max(vkLuma(col), 1e-3);
  let ind = diff * E * ao * ex;
  let spec = min(vkLuma(ggxSpecular(n, v, L, max(rough, 0.4), f0)) * SL.c.w * 4.0, 0.6);
  let goal = slUnroll(total * (1.0 + spec));
  // add what is missing over the indirect light, leaning the sum toward the sun's colour
  let add = max(col * goal - ind, vec3f(0.0)) ;
  let fade = smoothstep(0.0, 0.1, nl0) * metalK;
  return add * sv * fade / ex;
}

fn slFetch(lm: vec2f) -> vec3f { return textureLoad(tSL, vec2i(lm * vec2f(textureDimensions(tSL))), 0).rgb; }
fn slTerms(lm: vec2f, perVertex: vec3f) -> vec3f {
  if (lm.x < 0.0) { return perVertex; }
  return textureSampleLevel(tSL, sLinear, lm, 0.0).rgb;
}
fn slContactD(t: vec3f, k: f32) -> f32 {
  if (SL.a.y <= 0.0) { return 1.0; }
  let s = mix(1.0, t.x, 0.5 * SL.e.x);
  return mix(1.0, s, saturate(k * SL.a.y));
}
fn slContactC(t: vec3f, alb: vec3f, k: f32) -> vec3f {
  if (SL.a.y <= 0.0) { return vec3f(1.0); }
  let s0 = pow(max(t.x, 0.03), 1.5 * SL.e.x) * pow(max(t.z, 0.03), 1.5 * SL.e.z) * mix(1.0, t.y, 0.6 * SL.e.y);
  let s = mix(1.0, max(s0, 0.08), saturate(k * SL.a.y));
  let r = clamp(alb, vec3f(0.0), vec3f(0.8)) * 0.6;
  return s / (1.0 - r * (1.0 - s));
}
`;
