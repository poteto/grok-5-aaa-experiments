//
//

export const IS = 16; //

//
//
export async function loadTex(ctx, buf) {
  const d = ctx.device,
    hd = new Uint32Array(buf, 0, 3),
    S = hd[0],
    n = hd[1],
    nsurf = hd[2],
    len = new Uint32Array(buf, 12, n),
    mips = Math.log2(S) + 1;
  let o = 12 + 4 * n;
  const ims = await Promise.all(
    Array.from(len, (l) => {
      const b = new Blob([new Uint8Array(buf, o, l)], { type: 'image/webp' });
      o += l;
      return createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    }),
  );
  const tex = d.createTexture({
    label: 'cover-ascent-tex',
    size: [S, S, n],
    format: 'rgba8unorm',
    mipLevelCount: mips,
    usage: 2 | 4 | 16,
  });
  const cv = new OffscreenCanvas(S, S),
    g = cv.getContext('2d', { willReadFrequently: true });
  //
  const lv = Array.from({ length: mips }, (_, l) => new Uint32Array(Math.max(1, (S >> l) ** 2) * n));
  const scratch = [new Uint32Array((S * S) >> 2), new Uint32Array((S * S) >> 2)],
    hist = new Uint32Array(256),
    gain = new Uint8Array(256);
  for (let L = 0; L < n; L++) {
    g.clearRect(0, 0, S, S);
    g.drawImage(ims[L], 0, 0);
    ims[L].close();
    const top = lv[0].subarray(L * S * S, (L + 1) * S * S);
    top.set(new Uint32Array(g.getImageData(0, 0, S, S).data.buffer));
    const cut = L >= nsurf;
    let cov0 = 0;
    if (cut) {
      //
      let r = 0,
        gg = 0,
        b = 0;
      for (let i = 0; i < top.length; i++) {
        const p = top[i];
        if (p >>> 24 > 127) {
          cov0++;
          r += p & 255;
          gg += (p >> 8) & 255;
          b += (p >> 16) & 255;
        }
      }
      if (cov0) {
        const m = (r / cov0) | 0 | (((gg / cov0) | 0) << 8) | (((b / cov0) | 0) << 16);
        for (let i = 0; i < top.length; i++) {
          const p = top[i];
          if (p >>> 24 < 64) top[i] = (p & 0xff000000) | m;
        }
      }
      cov0 /= S * S;
    }
    let src = top;
    for (let l = 1, m = S >> 1; l < mips; l++, m >>= 1) {
      const N = m * m,
        out = lv[l].subarray(L * N, (L + 1) * N),
        dst = cut ? scratch[l & 1] : out,
        w = m * 2;
      if (cut) hist.fill(0);
      for (let y = 0, q = 0; y < m; y++)
        for (let x = 0, a = y * 2 * w; x < m; x++, a += 2, q++) {
          const p0 = src[a],
            p1 = src[a + 1],
            p2 = src[a + w],
            p3 = src[a + w + 1];
          if (cut) {
            const a0 = p0 >>> 24,
              a1 = p1 >>> 24,
              a2 = p2 >>> 24,
              a3 = p3 >>> 24,
              A = a0 + a1 + a2 + a3;
            if (A > 0 && A < 1020) {
              const k = 1 / A,
                al = (A + 2) >> 2;
              hist[al]++;
              dst[q] =
                (((p0 & 255) * a0 + (p1 & 255) * a1 + (p2 & 255) * a2 + (p3 & 255) * a3) * k) |
                0 |
                ((((((p0 >> 8) & 255) * a0 + ((p1 >> 8) & 255) * a1 + ((p2 >> 8) & 255) * a2 + ((p3 >> 8) & 255) * a3) *
                  k) |
                  0) <<
                  8) |
                ((((((p0 >> 16) & 255) * a0 +
                  ((p1 >> 16) & 255) * a1 +
                  ((p2 >> 16) & 255) * a2 +
                  ((p3 >> 16) & 255) * a3) *
                  k) |
                  0) <<
                  16) |
                (al << 24);
              continue;
            }
            hist[A ? 255 : 0]++;
          }
          //
          const rb =
            (((p0 & 0xff00ff) + (p1 & 0xff00ff) + (p2 & 0xff00ff) + (p3 & 0xff00ff) + 0x20002) >>> 2) & 0xff00ff;
          const ga =
            ((((p0 >>> 8) & 0xff00ff) +
              ((p1 >>> 8) & 0xff00ff) +
              ((p2 >>> 8) & 0xff00ff) +
              ((p3 >>> 8) & 0xff00ff) +
              0x20002) >>>
              2) &
            0xff00ff;
          dst[q] = rb | (ga << 8);
        }
      src = dst;
      if (cut) {
        let k = 1;
        if (cov0 > 0) {
          let acc = 0,
            th = 255;
          const want = cov0 * N;
          while (th > 1 && acc + hist[th] < want) acc += hist[th--];
          k = Math.min(4, 128 / Math.max(th, 8));
        }
        for (let i = 0; i < 256; i++) gain[i] = Math.min(255, i * k);
        for (let i = 0; i < N; i++) {
          const p = dst[i];
          out[i] = (p & 0xffffff) | (gain[p >>> 24] << 24);
        }
      }
    }
  }
  for (let l = 0, m = S; l < mips; l++, m >>= 1)
    d.queue.writeTexture({ texture: tex, mipLevel: l }, lv[l], { bytesPerRow: m * 4, rowsPerImage: m }, [m, m, n]);
  return tex;
}

function code(D, gain) {
  const L = Object.fromEntries(D.layers.map((n, i) => [n, i]));
  return /*wgsl*/ `
struct AI { a: vec4f, b: vec4f, c: vec4f, d: vec4f }; // a pos,scale  b cos,sin,sy,tilt  c gx,gz,tint,seed  d shade,extra,bright,sway
@group(1) @binding(0) var<storage, read> aI: array<AI>;
@group(1) @binding(1) var<storage, read> aV: array<u32>;
@group(1) @binding(2) var aT: texture_2d_array<f32>;
@group(1) @binding(3) var aS: sampler;
@group(1) @binding(4) var<storage, read> aP: array<vec4f>;
@group(1) @binding(5) var aC: sampler;
struct AVi { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) uv: vec2f, @location(3) m: vec4u, @location(4) f: vec4f };
fn aRot(I: AI, v: vec3f) -> vec3f { return vec3f(v.x * I.b.x - v.z * I.b.y, v.y, v.x * I.b.y + v.z * I.b.x); }
// tilt > 0 turns the whole body toward the ground normal; tilt < 0 shears it onto the slope
fn aTilt(I: AI, v: vec3f) -> vec3f {
  let up = normalize(vec3f(-I.c.x * I.b.w, 1.0, -I.c.y * I.b.w));
  let ax = vec3f(up.z, 0.0, -up.x); let c = up.y;
  return v * c + cross(ax, v) + ax * dot(ax, v) / (1.0 + c);
}
fn aXf(I: AI, p: vec3f) -> vec3f {
  var q = aRot(I, p * vec3f(I.a.w, I.a.w * I.b.z, I.a.w));
  if (I.b.w > 0.0) { q = aTilt(I, q); } else { q.y -= dot(I.c.xy, q.xz) * I.b.w; }
  return q;
}
fn aSway(I: AI, f: f32, j: f32, t: f32) -> vec3f {
  let k = I.d.w * f * f; if (k <= 0.0) { return vec3f(0.0); }
  let ph = dot(I.a.xz, vec2f(0.21, 0.13)) ;
  let g = 0.6 + 0.4 * sin(t * 0.9 - ph) * sin(t * 0.37 + ph * 0.5);
  let s = sin(t * 2.3 + I.c.w * 6.28 + ph) * 0.5 + sin(t * 5.1 + j * 40.0) * 0.18;
  let w = normalize(frame.wind.xz + vec2f(1e-3, 0.0));
  let o = (w * (g + s) + vec2f(-w.y, w.x) * s * 0.4) * k;
  return vec3f(o.x, -0.3 * length(o), o.y);
}
struct AVo {
  @builtin(position) pos: vec4f,
  @location(0) w: vec3f, @location(1) pw: vec3f, @location(2) n: vec3f, @location(3) uv: vec2f,
  @location(4) f: vec4f,   // ao, aux, mix, hfrac
  @location(5) @interpolate(flat) m: vec4u,
  @location(6) @interpolate(flat) i: vec4f, // tint, seed, shade, extra
  @location(7) l: vec4f,   // ambient, sun
  @location(8) q: vec4f,   // local metres, height above root
  @location(9) @interpolate(flat) e: vec4f, // bright, jit, scale, dist
};
@vertex fn vs(v: AVi, @builtin(instance_index) ii: u32) -> AVo {
  let I = aI[aV[ii]]; var o: AVo;
  let q = aXf(I, v.p); let t = frameTime();
  let w = I.a.xyz + q + aSway(I, v.f.x, v.f.y, t);
  o.w = w; o.pw = I.a.xyz + q + aSway(I, v.f.x, v.f.y, framePrevTime());
  o.pos = frame.viewProj * vec4f(w, 1.0);
  var n = aRot(I, v.n.xyz / vec3f(1.0, I.b.z, 1.0)); if (I.b.w > 0.0) { n = aTilt(I, n); }
  o.n = n;
  let mat = v.m.x;
  var uv = v.uv; if (mat == 3u || mat == 4u || mat == 6u || mat == 8u) { uv = uv * I.a.w + I.c.w * 7.0; }
  o.uv = uv;
  o.f = vec4f(v.n.w, f32(v.m.w) / 255.0, v.f.z, v.f.w);
  o.m = v.m; o.i = vec4f(I.c.z, I.c.w, I.d.x, I.d.y); // shade + 2 marks cover close beside the track
  // leaves marked in aux take one of the two colours packed in extra
  if (mat == 0u && v.m.w > 0u) { o.m.z += (u32(I.d.y) >> select(4u, 0u, v.m.w > 200u)) & 15u; }
  let up = vec3f(0.0, 1.0, 0.0);
  let sp = I.a.xyz + vec3f(0.0, 0.3, 0.0) + q * vec3f(0.6, 0.8, 0.6);
  var s = terrainVisN(sp, up);
  if (s > 0.0) { s *= sunAtt(sp) * steamShadow(sp); if (mat <= 1u || mat == 9u) { let so = sp + frame.sunDir.xyz * (0.35 + 0.3 * I.a.w); s *= (objShadow1(so) + objShadow1(so + vec3f(0.15, 0.35, 0.1))) * 0.5 * dynShadow1(so); } }
  o.l = vec4f(groundAmbient(I.a.xyz + vec3f(0.0, 0.25, 0.0), up, up) * trainOcc(w, up), s);
  o.q = vec4f(v.p * I.a.w + I.c.w * 13.0, q.y);
  o.e = vec4f(I.d.z, v.f.y, I.a.w, distance(w, frame.camPos.xyz));
  return o;
}
// Red and rust leaves are drawn toward ochre and straw, in step with the larches, and fade with distance.
fn aSeason(c: vec3f, d: f32) -> vec3f {
  let w = vec3f(0.2126, 0.7152, 0.0722); let y = dot(c, w); if (y < 1e-6) { return c; }
  let q = c.gb / max(c.r, 1e-5);
  let warm = (1.0 - smoothstep(0.85, 1.1, q.x)) * (1.0 - smoothstep(0.75, 0.95, q.y));
  let red = 1.0 - smoothstep(0.55, 0.85, q.x);
  let t = vec3f(1.0, mix(q.x, max(q.x, 0.8000), red), max(q.y, 0.4200));
  var o = mix(c, t * (y / dot(t, w)), warm * 0.8500);
  return mix(vec3f(y), o, mix(1.0, 0.9200, warm) * (1.0 - 0.2500 * smoothstep(80.0, 500.0, d)));
}
fn aM(a: f32) -> f32 { return saturate((a - 0.157) / 0.843); }
fn aK(c: f32) -> f32 { let x = saturate(0.5 + 0.5 * c); return 0.6667 * x * sqrt(x) * (1.0 - 0.23 * (1.0 - x)); }
fn aBump(n: vec3f, dp1: vec3f, dp2: vec3f, du1: vec2f, du2: vec2f, b: vec2f) -> vec3f {
  let p2 = cross(dp2, n); let p1 = cross(n, dp1);
  let T = p2 * du1.x + p1 * du2.x; let B = p2 * du1.y + p1 * du2.y;
  let k = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
  return normalize(n + (T * b.x + B * b.y) * k);
}
@fragment fn fs(i: AVo, @builtin(front_facing) ff: bool) -> GOut {
  let mat = i.m.x; let lay = i.m.y;
  var n = normalize(i.n);
  let dp1 = dpdx(i.w); let dp2 = dpdy(i.w);
  // planar frame for stone and ground patches, chosen per pixel from the face
  var uv = i.uv; var sl = 0;
  let an = abs(n);
  if (mat == 2u || mat == 10u || mat == 7u) {
    let lq = i.q.xyz;
    let k = clamp(1.0 / sqrt(max(i.e.z, 0.3)), 0.6, 1.6) * 0.8;
    if (mat != 2u) { uv = i.w.xz * 0.6; }
    else if (an.y > an.x && an.y > an.z) { uv = lq.xz * k; } else if (an.x > an.z) { uv = lq.zy * k; } else { uv = lq.xy * k; }
  }
  // cover close beside the track samples a little sharper and carries more contrast
  let crisp = step(1.5, i.i.z); let mb = 1.0 - 0.4 * crisp;
  let du1 = dpdx(uv) * mb; let du2 = dpdy(uv) * mb;
  let L = frame.sunDir.xyz; let V = normalize(frame.camPos.xyz - i.w);
  let tint = i.i.x; let seed = i.i.y; let shade = i.i.z - 2.0 * crisp; let extra = i.i.w;
  let ao = i.f.x; let aux = i.f.y; let mv = i.f.z; let hf = i.f.w;
  let jit = i.e.y; let dist = i.e.w;
  var c = vec3f(0.0);
  if (mat <= 1u || mat == 9u) {
    let pb = i.m.z * 5u; let A = aP[pb].rgb; let B = aP[pb + 1u].rgb; let C = aP[pb + 2u].rgb; let S = aP[pb + 3u].rgb; let K = aP[pb + 4u];
    var alb: vec3f; var acc = 0.0; var val = 1.0; var tr = K.x;
    let sel = saturate(tint + (mv - 0.5) * 0.7);
    if (mat == 0u) {
      let t = textureSampleGrad(aT, aC, uv, lay, du1, du2);
      if (t.a < 0.5) { discard; }
      val = max(0.1, 1.0 + (t.r * 1.75 - 0.88) * (1.0 + 0.5 * crisp)); acc = t.b;
      alb = mix(mix(A, B, saturate(sel + (t.g - 0.5) * 0.8)), C, acc);
    } else if (mat == 1u) {
      acc = aux; val = mix(0.5 - 0.2 * crisp, 1.1 + 0.1 * crisp, uv.y) * (0.9 + 0.2 * abs(uv.x - 0.5) * 2.0);
      alb = mix(mix(A, B, saturate(sel + (uv.y - 0.5) * 0.4)), C, acc);
    } else { alb = S; tr = 0.0; val = 0.9; }
    if (mat <= 1u) { alb = aSeason(alb, dist); }
    alb *= val * (0.75 + 0.5 * jit) * i.e.x;
    // each spray leans its own way, so a crown breaks into lit and shaded clumps
    let jn = vec3f(fract(jit * 7.13), fract(jit * 3.71), fract(jit * 5.37)) - 0.5;
    let nn = normalize(n + jn * 0.5 * K.z + vec3f(0.0, (val - 1.0) * 0.5, 0.0));
    let E = frame.sunE.rgb * i.l.w * mix(1.0, 0.25, shade * (1.0 - smoothstep(shade - 0.3, shade + 0.2, hf)));
    let ndl = dot(nn, L); let cs = dot(V, L);
    let deep = smoothstep(0.08, 0.85, ao);
    let trc = alb * mix(vec3f(0.6, 0.66, 0.35), vec3f(0.6, 0.55, 0.5), acc) * tr;
    let fl = saturate(ndl * 0.75 + 0.3);
    let body = alb * fl * fl * 1.9 + trc * saturate(-ndl * 0.7 + 0.15) * 0.55;
    let mass = alb * aK(cs) + trc * aK(-cs);
    let vis = mix(0.12, 1.15, deep) * mix(1.0, mix(0.5, 1.15, saturate(0.5 + 0.9 * dot(n, L))), K.z);
    c = (alb + trc * 0.35) * i.l.rgb * mix(0.22, 1.1, deep) * (0.6 + 0.45 * saturate(nn.y * 0.5 + 0.5));
    c += E * mix(body, mass, mix(0.4, 0.2, K.z)) * vis * ${gain.toFixed(3)};
    c += E * trc * pow(saturate(-cs), 4.0) * 0.3 * deep;
    let hv = normalize(L + V); c += E * pow(saturate(dot(nn, hv)), 20.0) * K.y * 0.05 * vis * (0.3 + jit) * saturate(val - 0.4);
  } else {
    if (mat == 2u) { sl = select(${L.rock}, ${L.crag ?? L.rock}, lay == 1u); } else if (mat == 3u) { sl = ${L.wood}; } else if (mat == 4u) { sl = ${L.bark}; } else if (mat == 5u) { sl = ${L.grain}; } else if (mat == 8u) { sl = ${L.soil}; } else { sl = ${L.gravel}; }
    if (mat == 10u && lay == 2u) { sl = ${L.soil}; }
    var t = textureSampleGrad(aT, aS, uv, sl, du1, du2); t.a = aM(t.a);
    let guv = uv * select(0.45, 0.6, mat == 2u) + seed;
    var g = textureSampleGrad(aT, aS, guv, ${L.growth}, du1 * 0.45, du2 * 0.45); g.a = aM(g.a);
    let near = 1.0 - smoothstep(30.0, 120.0, dist);
    let gn = n;
    n = aBump(n, dp1, dp2, du1, du2, (t.xy * 2.0 - 1.0) * mix(0.4, 1.0, near));
    let val = t.b * 2.0;
    var alb: vec3f; var occ = ao;
    let mossC = mix(vec3f(0.04, 0.058, 0.02), vec3f(0.1, 0.105, 0.032), g.b) * (0.5 + 1.0 * t.b);
    if (mat == 2u) {
      // weathered granite: each stone its own tone, from dark schist to grey and brown gneiss
      let tone = fract(jit * 3.1 + seed); let hue = fract(jit * 7.7 + seed * 5.3);
      let broad = textureSampleGrad(aT, aS, uv * 0.23 + seed * 3.0, ${L.growth}, du1 * 0.15, du2 * 0.15);
      alb = mix(vec3f(0.07, 0.071, 0.074), vec3f(0.155, 0.152, 0.148), tone * tone * 0.6 + tone * 0.4);
      alb *= mix(mix(vec3f(0.92, 0.98, 1.06), vec3f(1.0), saturate(hue * 2.0)), vec3f(1.1, 1.0, 0.88), saturate(hue * 2.0 - 1.0));
      alb *= (0.8 + 0.35 * mv) * val * (0.7 + 0.55 * broad.b);
      // iron staining in patches and dark run-off streaks down the sides
      alb *= mix(vec3f(1.0), vec3f(1.25, 0.98, 0.75), smoothstep(0.6, 0.85, g.a) * smoothstep(0.4, 0.7, g.b) * 0.8);
      alb *= 1.0 - 0.3 * smoothstep(0.3, 0.1, g.a) * (1.0 - an.y);
      {
        // extra: 0..1 lichen age
        let age = extra * (0.4 + 0.8 * mv);
        let expo = saturate(gn.y * 0.6 + 0.6);
        let l1 = smoothstep(0.0, 0.1, g.r - (1.05 - 0.75 * age * expo));
        let l2 = smoothstep(0.0, 0.1, g.g - (1.1 - 0.7 * age * expo));
        alb = mix(alb, vec3f(0.22, 0.235, 0.205) * (0.7 + 0.6 * t.b), l1 * 0.7);
        alb = mix(alb, mix(vec3f(0.05, 0.05, 0.04), vec3f(0.19, 0.205, 0.09), smoothstep(0.35, 0.6, g.g)) * (0.8 + 0.4 * t.b), l2 * 0.8);
        let mo = smoothstep(0.0, 0.15, g.b * 0.6 + broad.b * 0.3 + (t.a - 0.5) * 0.5 + gn.y * 0.4 - 1.05 + tint * 0.5 + aux * 0.2);
        alb = mix(alb, mossC, mo * 0.92);
        // soil splash at the foot
        alb = mix(alb, vec3f(0.08, 0.068, 0.052) * val, (1.0 - smoothstep(-0.1, 0.05 + 0.12 * i.e.z, i.q.w + (t.a - 0.5) * 0.3)) * 0.6);
      }
      occ *= 1.0 - 0.45 * aux;
    } else if (mat == 3u) {
      alb = mix(vec3f(0.19, 0.185, 0.18), vec3f(0.16, 0.13, 0.1), saturate(tint * 0.8 + (jit - 0.5) * 0.5)) * val * (0.75 + 0.45 * g.b);
      alb = mix(alb, vec3f(0.25, 0.18, 0.11) * val, aux * extra);
      let l1 = smoothstep(0.0, 0.1, g.r - 0.75 + gn.y * 0.2) * (1.0 - extra);
      alb = mix(alb, vec3f(0.21, 0.23, 0.18) * val, l1 * 0.5);
      alb *= mix(0.65, 1.0, smoothstep(-0.1, 0.25, i.q.w));
    } else if (mat == 4u) {
      alb = mix(vec3f(0.11, 0.085, 0.068), vec3f(0.14, 0.125, 0.112), tint) * val * 1.05;
      let mo = smoothstep(0.0, 0.2, g.b * 0.6 + aux * 0.5 + t.a * 0.3 - 0.8 + extra * 0.2);
      alb = mix(alb, mossC * 0.85, mo * 0.85);
    } else if (mat == 5u) {
      alb = mix(vec3f(0.16, 0.14, 0.12), vec3f(0.26, 0.19, 0.12), extra) * val;
    } else if (mat == 8u) { alb = vec3f(0.085, 0.065, 0.048) * val; }
    else {
      // stones outlast the grit between them at the rim
      let rim = aux + (t.a - 0.5) * 0.6 + (g.b - 0.5) * 0.9;
      if (rim < 0.5) { discard; }
      let soilC = vec3f(0.1, 0.082, 0.062) * (0.6 + 0.8 * g.b);
      if (lay == 0u) { alb = mix(mix(soilC, vec3f(0.1, 0.098, 0.095) * (0.6 + 0.8 * g.b), 0.6), mix(vec3f(0.1, 0.098, 0.096), vec3f(0.19, 0.185, 0.178), t.a) * val, smoothstep(0.1, 0.3, t.a)); }
      else if (lay == 2u) { alb = vec3f(0.11, 0.088, 0.065) * val; }
      else { alb = mix(vec3f(0.12, 0.115, 0.11), vec3f(0.23, 0.22, 0.205), t.a) * val * (0.75 + 0.5 * g.b); }
      alb = mix(alb, soilC, (1.0 - smoothstep(0.5, 0.75, rim)) * 0.5);
    }
    alb *= i.e.x;
    var sv = i.l.w;
    if (sv > 0.0) { let sp = i.w + gn * 0.08; sv *= objShadow(sp, gn) * dynShadow1(sp + L * 0.2); }
    sv *= mix(1.0, 0.3, shade);
    let E = frame.sunE.rgb * sv;
    let ndl = max(dot(n, L), 0.0) * smoothstep(-0.1, 0.25, dot(gn, L));
    c = alb * (i.l.rgb * occ * (0.55 + 0.5 * (n.y * 0.5 + 0.5)) * 1.15 + E * ndl * mix(0.6, 1.0, occ));
    // light bounced up off sunlit ground
    c += alb * frame.sunE.rgb * i.l.w * 0.03 * saturate(0.6 - n.y) * occ;
  }
  return makeOut(c, i.w, i.pw);
}
struct ASo { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) m: vec2u };
@vertex fn vsShadow(v: AVi, @builtin(instance_index) ii: u32) -> ASo {
  let I = aI[aV[ii]];
  return ASo(shadowClip(I.a.xyz + aXf(I, v.p)), v.uv, v.m.xy);
}
@fragment fn fsShadow(i: ASo) { if (i.m.x == 0u && textureSampleLevel(aT, aC, i.uv, i.m.y, 2.0).a < 0.4) { discard; } }
`;
}

//
export async function makeDraw(ctx, D, texBuf, inst, tmpl, info) {
  const d = ctx.device,
    n = tmpl.length;
  const tex = texBuf instanceof ArrayBuffer ? await loadTex(ctx, texBuf) : await texBuf;
  //
  const T = [];
  for (const k of D.kinds) for (const v of k.v) T.push({ k, v });
  const nv = D.pos.length / 3,
    vb = new ArrayBuffer(nv * 32),
    F = new Float32Array(vb),
    U = new Uint32Array(vb);
  const words = (a) =>
    a.byteOffset & 3 ? new Uint32Array(a.slice().buffer) : new Uint32Array(a.buffer, a.byteOffset, nv);
  const pos = D.pos,
    uv = D.uv,
    nrm = words(D.nrm),
    wa = words(D.a),
    wb = words(D.b);
  for (const t of T)
    for (const [, , base, ext, cnt] of t.v.lods) {
      const s = ext / 8191;
      for (let i = base, e = base + cnt; i < e; i++) {
        const o = i * 8;
        F[o] = pos[i * 3] * s;
        F[o + 1] = pos[i * 3 + 1] * s;
        F[o + 2] = pos[i * 3 + 2] * s;
        U[o + 3] = nrm[i];
        F[o + 4] = uv[i * 2] / 512;
        F[o + 5] = uv[i * 2 + 1] / 512;
        U[o + 6] = wa[i];
        U[o + 7] = wb[i];
      }
    }
  const vbuf = ctx.buffer(new Uint8Array(vb), 32),
    ibuf = ctx.buffer(D.idx instanceof Uint32Array ? D.idx : Uint32Array.from(D.idx), 16);
  const pal = new Float32Array(D.pal.length * 20);
  D.pal.forEach((p, i) => p.forEach((c, j) => pal.set(c, i * 20 + j * 4)));
  const sbuf = ctx.buffer(inst, 128 | 8),
    pbuf = ctx.buffer(pal, 128 | 8);
  //
  const NT = T.length * 3,
    cx = new Float32Array(n * 4),
    lodK = new Float32Array(NT),
    mid = new Float32Array(T.length * 3);
  const lk = +(ctx.param?.('asc.lod', 1) ?? 1);
  T.forEach((t, i) => {
    const k = t.k,
      big = k.solid ? 1 : 0;
    lodK.set([(k.l0 || (big ? 110 : 90)) / lk, (k.l1 || (big ? 32 : 28)) / lk, (k.l2 || (k.far ? 3 : 5)) / lk], i * 3);
    mid.set([(t.v.hi[1] + t.v.lo[1]) * 0.5, (t.v.hi[1] - t.v.lo[1]) * 0.5, t.v.r], i * 3);
  });
  for (let i = 0; i < n; i++) {
    const o = i * IS,
      t = tmpl[i] * 3,
      s = inst[o + 3],
      sy = inst[o + 6];
    cx[i * 4] = inst[o];
    cx[i * 4 + 1] = inst[o + 1] + mid[t] * s * sy;
    cx[i * 4 + 2] = inst[o + 2];
    cx[i * 4 + 3] = Math.max(mid[t + 2], mid[t + 1] * sy) * s;
  }
  //
  const cast = new Uint8Array(n),
    c0 = new Uint32Array(T.length + 1),
    c1 = new Uint32Array(T.length + 1);
  for (let i = 0; i < n; i++) {
    const t = tmpl[i],
      k = T[t].k,
      r = cx[i * 4 + 3];
    if (r < 0.35 || !(k.cast || (k.solid && r > 0.5 && !k.drape))) continue;
    cast[i] = r > 1.2 ? 2 : 1;
    c0[t + 1]++;
    if (r > 1.2) c1[t + 1]++;
  }
  for (let t = 0; t < T.length; t++) {
    c0[t + 1] += c0[t];
    c1[t + 1] += c1[t];
  }
  const n0 = c0[T.length],
    list = new Uint32Array(n0 + c1[T.length] + n + 4),
    runs = [[], []];
  for (let t = 0; t < T.length; t++) {
    if (c0[t + 1] > c0[t]) runs[0].push({ t, s: c0[t], n: c0[t + 1] - c0[t] });
    if (c1[t + 1] > c1[t]) runs[1].push({ t, s: n0 + c1[t], n: c1[t + 1] - c1[t] });
  }
  for (let i = 0; i < n; i++)
    if (cast[i]) {
      list[c0[tmpl[i]]++] = i;
      if (cast[i] > 1) list[n0 + c1[tmpl[i]]++] = i;
    }
  const w = n0 + c1[T.length];
  const head = w,
    lbuf = d.createBuffer({ label: 'cover-ascent-list', size: list.byteLength, usage: 128 | 8 });
  d.queue.writeBuffer(lbuf, 0, list);
  const bgl = d.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 1, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: 1, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: 2, texture: { viewDimension: '2d-array' } },
      { binding: 3, visibility: 2, sampler: {} },
      { binding: 4, visibility: 2, buffer: { type: 'read-only-storage' } },
      { binding: 5, visibility: 2, sampler: {} },
    ],
  });
  const smp = (m) =>
    d.createSampler({
      addressModeU: m,
      addressModeV: m,
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      maxAnisotropy: 4,
    });
  const bg = d.createBindGroup({
    layout: bgl,
    entries: [
      { binding: 0, resource: { buffer: sbuf } },
      { binding: 1, resource: { buffer: lbuf } },
      { binding: 2, resource: tex.createView({ dimension: '2d-array' }) },
      { binding: 3, resource: smp('repeat') },
      { binding: 4, resource: { buffer: pbuf } },
      { binding: 5, resource: smp('clamp-to-edge') },
    ],
  });
  const cnt = new Uint32Array(NT),
    off = new Uint32Array(NT),
    pick = new Int32Array(n),
    stats = { drawn: 0, tris: 0, calls: 0 };
  let last = '';
  const cull = (v) => {
    const m = v.viewProj,
      key = m ? Array.prototype.join.call(m, ',') : '';
    if (key && key === last) return;
    last = key;
    const fs = m ? Math.hypot(m[1], m[5], m[9]) : 2.7,
      px = fs * 540,
      P = v.planes,
      c = v.camPos;
    cnt.fill(0);
    for (let i = 0; i < n; i++) {
      const x = cx[i * 4],
        y = cx[i * 4 + 1],
        z = cx[i * 4 + 2],
        r = cx[i * 4 + 3];
      pick[i] = -1;
      const dist = Math.max(0.5, Math.hypot(x - c[0], y - c[1], z - c[2])),
        s = (r * px) / dist,
        t = tmpl[i];
      if (s < lodK[t * 3 + 2]) continue;
      let out = false;
      if (P)
        for (let k = 0; k < P.length; k++) {
          const p = P[k];
          if (p[0] * x + p[1] * y + p[2] * z + p[3] < -r - 0.5) {
            out = true;
            break;
          }
        }
      if (out) continue;
      const l = s > lodK[t * 3] ? 0 : s > lodK[t * 3 + 1] ? 1 : 2,
        b = t * 3 + l;
      pick[i] = b;
      cnt[b]++;
    }
    let a = 0;
    for (let b = 0; b < NT; b++) {
      off[b] = a;
      a += cnt[b];
    }
    const fill = off.slice();
    for (let i = 0; i < n; i++) if (pick[i] >= 0) list[head + fill[pick[i]]++] = i;
    if (a) d.queue.writeBuffer(lbuf, head * 4, list, head, a);
    stats.drawn = a;
  };
  const R = { stats, on: true, pal, pbuf, sbuf, inst };
  R.dr = ctx.addDrawable({
    label: 'cover-ascent',
    code: code(D, +(ctx.param?.('asc.gain', 0.85) ?? 0.85)),
    bindGroupLayout: bgl,
    bindGroup: bg,
    castsStaticShadow: true,
    cacheCost: 1.0,
    vertexBuffers: [
      {
        arrayStride: 32,
        attributes: [
          { shaderLocation: 0, offset: 0, format: 'float32x3' },
          { shaderLocation: 1, offset: 12, format: 'snorm8x4' },
          { shaderLocation: 2, offset: 16, format: 'float32x2' },
          { shaderLocation: 3, offset: 24, format: 'uint8x4' },
          { shaderLocation: 4, offset: 28, format: 'unorm8x4' },
        ],
      },
    ],
    draw(pass, v) {
      if (!R.on) return;
      pass.setVertexBuffer(0, vbuf);
      pass.setIndexBuffer(ibuf, 'uint32');
      if (v.kind === 'shadow') {
        const l = v.level ? 1 : 0;
        for (const r of runs[l]) {
          const [f, c] = T[r.t].v.lods[l ? 2 : 1];
          pass.drawIndexed(c, r.n, f, 0, r.s);
        }
        return;
      }
      if (v.kind !== 'main') return;
      cull(v);
      let tris = 0,
        calls = 0;
      for (let b = 0; b < NT; b++)
        if (cnt[b]) {
          const [f, c] = T[(b / 3) | 0].v.lods[b % 3];
          pass.drawIndexed(c, cnt[b], f, 0, head + off[b]);
          tris += (c / 3) * cnt[b];
          calls++;
        }
      stats.tris = tris;
      stats.calls = calls;
    },
  });
  return R;
}
