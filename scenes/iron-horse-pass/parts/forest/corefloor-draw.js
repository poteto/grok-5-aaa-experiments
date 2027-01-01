import { staged } from '../../core/eng/open-spread-cull.js';
//
import { rng, sat } from './snoise.js';

const f = (v) => (+v).toFixed(3),
  v3 = (c) => `vec3f(${c.map(f).join()})`;
const PAL = [
  [0.04, 0.056, 0.03],
  [0.066, 0.078, 0.038],
  [0.072, 0.054, 0.036],
  [0.084, 0.072, 0.04],
  [0.056, 0.068, 0.042],
  [0.09, 0.09, 0.054],
  [0.056, 0.07, 0.036],
  [0.1, 0.092, 0.046],
];
const NQ = 4,
  TS = 64,
  CS = 256,
  TILE = 22;

function texture(dev, w, h, data, levels = 1, format = 'rgba8unorm') {
  const t = dev.createTexture({ size: [w, h], format, mipLevelCount: levels, usage: 6 });
  for (let l = 0; l < levels; l++) {
    dev.queue.writeTexture({ texture: t, mipLevel: l }, data, { bytesPerRow: w * 4 }, [w, h]);
    if (l === levels - 1) break;
    const o = new Uint8Array(w * h);
    for (let y = 0; y < h / 2; y++)
      for (let x = 0; x < w / 2; x++)
        for (let c = 0; c < 4; c++) {
          const i = (y * 2 * w + x * 2) * 4 + c,
            v = (data[i] + data[i + 4] + data[i + w * 4] + data[i + w * 4 + 4]) / 4;
          o[((y * w) / 2 + x) * 4 + c] = c === 3 && w !== h ? Math.min(255, v * 1.15) : v;
        }
    data = o;
    w >>= 1;
    h >>= 1;
  }
  return t;
}

//
function sprays() {
  const W = TS * 4,
    o = new Uint8Array(W * TS * 4),
    R = rng(77);
  for (let i = 0; i < W * TS; i++) o.set([128, 120, 128, 0], i * 4);
  for (let v = 0; v < 4; v++) {
    const dot = (x, y, r, l, t) => {
      for (let j = Math.floor(y - r); j <= y + r; j++)
        for (let i = Math.floor(x - r); i <= x + r; i++) {
          if (i < 2 || j < 2 || i > TS - 3 || j > TS - 2 || (i - x) ** 2 + (j - y) ** 2 > r * r) continue;
          o.set(
            [sat(0.5 + ((i - TS / 2) / TS) * 1.6 + (i - x) * 0.12) * 255, sat(l) * 255, t * 255, 255],
            (j * W + v * TS + i) * 4,
          );
        }
    };
    const fan = [1.0, 1.25, 0.7, 1.1][v],
      leaf = [2.4, 2.0, 1.8, 2.8][v];
    for (let s = 0; s < 8 + v * 2; s++) {
      let a = (R() - 0.5) * 2 * fan,
        x = TS / 2 + (R() - 0.5) * 16,
        y = TS - 3;
      const len = 30 + 28 * R(),
        t = R(),
        bend = (R() - 0.5) * 0.03;
      for (let d = 0; d < len; d += 1.5) {
        x += Math.sin(a) * 1.5;
        y -= Math.cos(a) * 1.5;
        a += bend;
        const u = d / len,
          l = 0.25 + 0.6 * u + 0.25 * (t - 0.5);
        dot(x, y, 1.2, l * 0.8, t);
        if (u > 0.2 && R() < 0.8)
          for (const sd of [-1, 1]) {
            const b = a + sd * (0.5 + 0.6 * R()),
              e = (2 + 5 * R()) * (1.1 - 0.6 * u);
            dot(x + Math.sin(b) * e, y - Math.cos(b) * e, leaf * (0.7 + 0.5 * R()), l + (R() - 0.4) * 0.4, t);
          }
      }
    }
  }
  return o;
}

//
//
function clumps([sx, sz]) {
  const S = CS,
    M = S - 1,
    px = S / TILE,
    h = new Float32Array(S * S),
    rk = new Float32Array(S * S).fill(1),
    tn = new Float32Array(S * S).fill(0.5),
    o = new Uint8Array(S * S * 4),
    R = rng(78);
  const at = (x, y) => (Math.round(y) & M) * S + (Math.round(x) & M);
  for (let i = 0; i < 520; i++) {
    const cx = R() * S,
      cy = R() * S,
      r = (0.35 + 1.1 * R() ** 2.5) * px,
      rank = 0.05 + 0.85 * R(),
      t = R(),
      tall = 0.5 + 0.5 * R();
    for (let b = 0; b < 5; b++) {
      const a = R() * 6.3,
        d = b ? r * 0.6 * R() + r * 0.2 : 0,
        x = cx + Math.cos(a) * d,
        y = cy + Math.sin(a) * d,
        q = r * (b ? 0.4 + 0.3 * R() : 0.75),
        hh = r * tall * (b ? 0.7 : 1);
      for (let j = -q | 0; j <= q; j++)
        for (let k = -q | 0; k <= q; k++) {
          const e = 1 - (j * j + k * k) / (q * q);
          if (e <= 0) continue;
          const m = at(x + k, y + j),
            v = hh * Math.sqrt(e);
          if (rank < rk[m]) rk[m] = rank;
          if (v > h[m]) {
            h[m] = v;
            tn[m] = t;
          }
        }
    }
  }
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const m = y * S + x,
        face = (h[at(x - sx, y - sz)] - h[at(x + sx, y + sz)]) * 0.5;
      let sh = 0;
      for (let s = 2; s < 16; s += 2) sh = Math.max(sh, h[at(x + sx * s, y + sz * s)] - h[m] - s * 0.45);
      const l = 0.55 + sat(face + 0.5) * 0.8 - 0.4 - 0.4 * sat(sh / 2) + (h[m] > 0 ? 0.1 : -0.05);
      o.set([rk[m] * 255, sat(l) * 255, tn[m] * 255, sat(h[m] / (px * 1.2)) * 255], m * 4);
    }
  return o;
}

const PIX = `fn pix(p: vec3f) -> f32 { return distance(p, frame.camPos.xyz) * 2.0 / (frame.res.y * length(vec3f(frame.viewProj[0].y, frame.viewProj[1].y, frame.viewProj[2].y))); }`;

const plants = (O) => /*wgsl*/ `
@group(1) @binding(0) var tA: texture_2d<f32>;
var<private> PAL = array<vec3f, 8>(${PAL.map(v3).join()});
var<private> FORM = array<vec2f, 4>(vec2f(1.0, 0.7), vec2f(1.1, 0.9), vec2f(0.8, 0.45), vec2f(1.0, 0.6));
struct VO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) uv: vec4f, @location(2) @interpolate(flat) lit: vec4f, @location(3) @interpolate(flat) sky: vec4f };
${PIX}
@vertex fn vs(@builtin(vertex_index) vi: u32, @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) d: vec4f) -> VO {
  var o: VO;
  let t = f32(vi / 6u); let ci = vi % 6u;
  let q = vec2f(select(-1.0, 1.0, ci == 1u || ci == 2u || ci == 4u), select(0.0, 1.0, ci == 2u || ci == 4u || ci == 5u));
  let kind = i32(b.w); let L = frame.sunDir.xyz;
  let V = normalize(frame.camPos.xyz - a.xyz);
  let rt = normalize(cross(vec3f(0.0, 1.0, 0.0), V));
  let h = hash33(vec3f(d.x * 91.0, t, 3.0));
  var w: vec3f; var n: vec3f; var gn = vec3f(0.0, 1.0, 0.0); var expo = 1.0; var amb = 1.0; var alb: vec3f; var pc = a.xyz + vec3f(0.0, 0.8, 0.0);
  if (kind < 4) {
    let F = FORM[kind]; let an = t * 2.4 + h.x * 1.5 + d.x * 6.3; let dir = vec2f(cos(an), sin(an));
    let ou = select(0.3 + 0.45 * h.y, 0.0, t < 0.5); let off = dir * ou * a.w;
    let ht = b.x * select(0.7 + 0.5 * h.z, 1.3, t < 0.5) * 1.15; let hw = a.w * F.x * (0.65 + 0.3 * h.x);
    let up = normalize(vec3f(dir.x * F.y * ou * 1.6, 1.0, dir.y * F.y * ou * 1.6) - vec3f(V.x, 0.0, V.z) * V.y * 0.8);
    w = a.xyz + vec3f(off.x, dot(b.yz, off) - 0.15 * ht, off.y) + rt * q.x * hw + up * q.y * ht + V * 0.3;
    o.uv = vec4f((f32(kind) + 0.5 + q.x * select(0.5, -0.5, h.y > 0.5)) / 4.0, 1.0 - q.y, dot(rt, L), 0.0);
    n = normalize(vec3f(dir.x * ou, 0.6, dir.y * ou) + V * 0.5);
    gn = normalize(vec3f(-b.y, 1.0, -b.z)); pc = a.xyz + vec3f(0.0, b.x, 0.0);
    expo = 0.15 + 1.2 * saturate(0.5 + 0.9 * dot(dir, L.xz) * ou + 0.8 * (c.w - 0.55) + 0.3 * (h.z - 0.5));
    amb = (0.55 + 0.6 * h.z) * (0.7 + 0.6 * c.w);
    alb = mix(PAL[kind * 2], PAL[kind * 2 + 1], saturate(fract(b.w) + (h.x - 0.5) * 0.4)) * (0.85 + 0.3 * fract(d.x * 7.3));
  } else {
    var p0 = a.xyz; var ax = b.xyz; var r = a.w;
    if (t > 0.5) {
      if (t > 2.5 || c.w < 1.5) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
      p0 += ax * h.x; let sd = normalize(cross(ax, vec3f(0.0, 1.0, 0.0)));
      ax = normalize(sd * (h.y - 0.5) * 2.0 + vec3f(0.0, 0.3 + h.z * 0.6, 0.0) + normalize(ax) * 0.5) * (0.8 + 1.4 * h.y); r = 0.1;
    }
    let side = normalize(cross(ax, V));
    w = p0 + ax * (q.y * 1.04) + side * q.x * max(r * (1.0 - 0.14 * q.y), pix(p0) * select(0.8, 0.45, t > 0.5));
    o.uv = vec4f(q.x, q.y * length(ax) + c.w * 3.0 + d.x * 40.0, 0.0, 1.0);
    n = normalize(side * q.x * 0.8 + V * 0.6);
    alb = mix(vec3f(0.07, 0.064, 0.058), vec3f(0.14, 0.13, 0.12), fract(b.w)) * ${f(O.wood)};
  }
  o.w = w; o.pos = frame.viewProj * vec4f(w, 1.0);
  var s = sunVisVolume(pc); if (s > 0.0) { s *= sunAtt(pc); }
  s *= 1.0 - 0.8 * c.x;
  o.lit = vec4f(alb * frame.sunE.rgb * s * expo * ${f(O.gain)} * (select(0.25, 0.0, kind > 3) + max(dot(n, L) + 0.3, 0.0)), 0.0);
  o.sky = vec4f(alb * (groundAmbient(pc, gn, gn) * c.y * (1.0 + 0.8 * c.z) + frame.sunE.rgb * 0.03 * d.y * (1.0 - saturate(s * 1.5))) * amb * ${f(O.amb)}, 0.0);
  return o;
}
@fragment fn fs(i: VO) -> GOut {
  let t = textureSampleBias(tA, sLin, i.uv.xy, -0.4);
  var col: vec3f;
  if (i.uv.w < 0.5) {
    if (t.a < 0.4) { discard; }
    col = (i.lit.rgb * (0.2 + 1.3 * t.g) * (1.0 + (t.r - 0.5) * i.uv.z) + i.sky.rgb * (0.25 + 1.2 * t.g)) * (0.8 + 0.4 * t.b);
  } else {
    let g = noise3(vec3f(i.uv.y * 0.12, i.uv.x * 0.05, 0.3)).y;
    col = (i.lit.rgb + i.sky.rgb) * (0.6 + 0.8 * g) * (1.0 - 0.4 * abs(i.uv.x));
  }
  return makeOut(col, i.w, i.w);
}`;

const ground = (G, O) => /*wgsl*/ `
@group(1) @binding(0) var tA: texture_2d<f32>;
@group(1) @binding(1) var tB: texture_2d<f32>;
@group(1) @binding(2) var tH: texture_2d<f32>;
@group(1) @binding(3) var tC: texture_2d<f32>;
@group(1) @binding(4) var sC: sampler;
${PIX}
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0, 1.0, 1.0); }
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let dz = textureLoad(tDepth, vec2i(pos.xy), 0);
  let p = worldAt(pos.xy * frame.res.zw, dz);
  let uv = (p.xz - vec2f(${f(G.X0)}, ${f(G.Z0)})) / ${f(G.SIZE)};
  if (dz <= 0.0 || any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { discard; }
  let A = textureSampleLevel(tA, sLin, uv, 0.0);
  if (A.w < 0.01) { discard; }
  let B = textureSampleLevel(tB, sLin, uv, 0.0);
  let g = (B.zw - 0.5) * 6.0; let sl = length(g);
  let hq = clamp(uv * ${f(G.n)} - 0.5, vec2f(0.0), vec2f(${f(G.n - 1.01)})); let hi = vec2i(hq); let ht = fract(hq);
  let gy = mix(mix(textureLoad(tH, hi, 0).x, textureLoad(tH, hi + vec2i(1, 0), 0).x, ht.x), mix(textureLoad(tH, hi + vec2i(0, 1), 0).x, textureLoad(tH, hi + vec2i(1, 1), 0).x, ht.x), ht.y);
  let px = pix(p); let up = (p.y - gy) / sqrt(1.0 + sl * sl); let tol = 0.5 + px * 1.5 + 0.3 * sl;
  let on = (1.0 - smoothstep(tol, tol * 1.8, up)) * smoothstep(-4.0 - 2.0 * sl, -1.5, up);
  if (on <= 0.0) { discard; }
  
  // one fixed frame, leaned so steep ground keeps its scale
  let q = p.xz - vec2f(${f(G.lean[0])}, ${f(G.lean[1])}) * p.y;
  let lod = log2(max(px * ${f((CS / TILE) * 1.3)}, 1.0));
  let c1 = textureSampleLevel(tC, sC, q / ${f(TILE)}, lod);
  let c2 = textureSampleLevel(tC, sC, q / ${f(TILE * 2.7)} + 0.37, max(lod - 1.43, 0.0));
  let soft = 0.04 + 0.08 * lod;
  // whole clumps appear as the mass thickens
  let dens = 0.3 + A.y * 0.6 + (c2.w - 0.3) * 0.7;
  let brush = 1.0 - smoothstep(dens - soft, dens + soft, c1.x);
  let big = 1.0 - smoothstep(dens - 0.25 - soft, dens - 0.25 + soft, c2.x);
  let cov = max(brush, big);
  let light = mix(0.5, mix(c1.y, c2.y, big * 0.6), ${f(O.grain)} * (0.45 + 0.55 * B.y));
  let tone = mix(c1.z, c2.z, big);
  // gaps between clumps keep some of the grass; brush is dark and dull
  let k = saturate(A.x * ${f(O.dark)});
  let gap = mix(vec3f(1.0), vec3f(0.50, 0.52, 0.60), k);
  let leaf = mix(vec3f(1.0), mix(vec3f(0.27, 0.33, 0.40), vec3f(0.36, 0.38, 0.40), tone), k);
  var m = mix(gap, leaf, cov);
  m *= mix(1.0, 0.5 + 1.2 * light, saturate(k * 1.5) * (0.6 + 0.4 * cov));
  m *= mix(vec3f(1.0), vec3f(0.66, 0.64, 0.66), saturate(A.z + (c1.w - 0.3) * 0.4) * step(0.02, A.z) * (1.0 - 0.5 * k));
  let gold = saturate(smoothstep(0.15, 0.6, B.x + (c2.w - c1.w) * 0.6) * ${f(O.litter)}) * step(0.02, B.x) * (1.0 - 0.6 * cov);
  m *= mix(vec3f(1.0), vec3f(1.3, 1.08, 0.8), gold);
  m = mix(vec3f(1.0), m, A.w * on * (1.0 - 0.6 * smoothstep(500.0, 1200.0, distance(p, frame.camPos.xyz))));
  return vec4f(clamp(m, vec3f(0.0), vec3f(1.98)) * 0.5, 1.0);
}`;

export function drawFloor(ctx, G, O) {
  const dev = ctx.device,
    made = [],
    keep = [];
  const hold = (x) => (keep.push(x), x);
  const group = (res) => {
    const l = dev.createBindGroupLayout({
      entries: res.map((r, binding) => ({
        binding,
        visibility: 2,
        ...(r instanceof GPUSampler
          ? { sampler: {} }
          : { texture: r.format === 'r32float' ? { sampleType: 'unfilterable-float' } : {} }),
      })),
    });
    return {
      bindGroupLayout: l,
      bindGroup: dev.createBindGroup({
        layout: l,
        entries: res.map((r, binding) => ({ binding, resource: r instanceof GPUSampler ? r : hold(r).createView() })),
      }),
    };
  };
  //
  let lv = null,
    on = false;
  const live = (v) => {
    if (v === lv) return on;
    lv = v;
    const p = staged(v).camPos;
    let bd = 1e9;
    on = true;
    if (!p) return (on = false);
    for (const q of G.poses) {
      const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2;
      if (d < bd) {
        bd = d;
        on = q[3] > 0 || d > 3600;
      }
    }
    return on;
  };
  const { n, A, B, items } = G;
  if (items.length) {
    const key = (a) => Math.floor(a[0] / 128) * 1000 + Math.floor(a[2] / 128),
      data = new Float32Array(items.length * 16),
      ch = [];
    items
      .sort((a, b) => key(a) - key(b))
      .forEach((a, i) => {
        data.set(a, i * 16);
        let c = ch[ch.length - 1];
        if (!c || c.k !== key(a)) ch.push((c = { k: key(a), i, n: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }));
        c.n++;
        for (let j = 0; j < 3; j++) {
          c.lo[j] = Math.min(c.lo[j], a[j] - 6);
          c.hi[j] = Math.max(c.hi[j], a[j] + 6);
        }
      });
    const vb = hold(ctx.buffer(data, 32)),
      at = (c, j, q) => (q[j] > 0 ? c.hi : c.lo)[j] * q[j];
    made.push(
      ctx.addDrawable({
        label: 'corefloor',
        code: plants(O),
        ...group([texture(dev, TS * 4, TS, sprays(), 5)]),
        vertexBuffers: [
          {
            arrayStride: 64,
            stepMode: 'instance',
            attributes: [0, 1, 2, 3].map((j) => ({ shaderLocation: j, offset: j * 16, format: 'float32x4' })),
          },
        ],
        draw(p, v) {
          if (!live(v)) return;
          p.setVertexBuffer(0, vb);
          for (const c of ch)
            if (!v.planes || v.planes.every((q) => at(c, 0, q) + at(c, 1, q) + at(c, 2, q) + q[3] > 0))
              p.draw(NQ * 6, c.n, 0, c.i);
        },
      }),
    );
  }
  //
  let lx = 0,
    lz = 0,
    lw = 1e-3;
  for (let o = 0; o < A.length; o += 4) {
    const w = (A[o] * A[o + 3]) / 65025;
    lx -= (B[o + 2] / 255 - 0.5) * 6 * w;
    lz -= (B[o + 3] / 255 - 0.5) * 6 * w;
    lw += w;
  }
  G.lean = [(lx / lw) * 0.8, (lz / lw) * 0.8];
  made.push(
    ctx.addDrawable({
      label: 'corefloor-ground',
      layer: 'transparent',
      order: -10,
      code: ground(G, O),
      blend: { color: { srcFactor: 'dst', dstFactor: 'src' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } },
      ...group([
        texture(dev, n, n, A),
        texture(dev, n, n, B),
        texture(dev, n, n, G.G, 1, 'r32float'),
        texture(dev, CS, CS, clumps(G.sun), 9),
        dev.createSampler({
          addressModeU: 'repeat',
          addressModeV: 'repeat',
          magFilter: 'linear',
          minFilter: 'linear',
          mipmapFilter: 'linear',
        }),
      ]),
      draw(p, v) {
        if (live(v)) p.draw(3);
      },
    }),
  );
  return {
    dispose() {
      for (const d of made) d.hidden = true;
      keep.forEach((x) => x.destroy());
    },
  };
}
