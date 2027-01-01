import { prepareIslets, shadeIslets, ICE, FIELD } from './islets-gen.js';

const COMMON = /* wgsl */ `
struct IsU { k0: vec4f, k1: vec4f, k2: vec4f, k3: vec4f };
@group(1) @binding(0) var<uniform> isU: IsU;
@group(1) @binding(1) var isF: texture_2d<f32>;   //
@group(1) @binding(2) var isG: texture_2d<f32>;   //
@group(1) @binding(3) var isT: texture_2d<f32>;   //
const IS_ICE = vec2f(${ICE[0]}, ${ICE[1]});
const IS_AX = vec2f(${ICE[1]}, ${-ICE[0]});
fn isUV(p: vec2f) -> vec2f { return vec2f(dot(p, IS_AX), dot(p, IS_ICE)) / ${FIELD}.0; }
fn isSlope(g: vec4f) -> vec2f { let s = (g.xy * 2.0 - 1.0) * 1.5; return IS_AX * s.x + IS_ICE * s.y; }
fn isN(p: vec2f) -> f32 { let i = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(vkHash2(i), vkHash2(i + vec2i(1, 0)), u.x), mix(vkHash2(i + vec2i(0, 1)), vkHash2(i + vec2i(1, 1)), u.x), u.y); }
`;

const GROUND =
  COMMON +
  /* wgsl */ `
struct IsO {
  @builtin(position) c: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) a: vec4f, @location(3) m: vec2f
};
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec4f, @location(2) a: vec4f, @location(3) vis: f32) -> IsO {
  return IsO(toClip(p), p, vec3f(n.x, sqrt(max(1.0 - dot(n.xy, n.xy), 0.02)), n.y), a, vec2f(vis, n.w));
}
@fragment fn fs(i: IsO) -> SurfaceOut {
  let uv = isUV(i.w.xz);
  let uv2 = isUV(i.w.xz + vec2f(57.0, 131.0)) * 2.3;
  let gn = normalize(i.n);
  let sl = vec2f(0.6, 1.0) * (i.w.y * 1.2 / ${FIELD}.0);
  let f = textureSample(isF, sAniso, uv + sl);
  let f2 = textureSample(isF, sAniso, uv2 + sl * 2.3);
  let g = textureSample(isG, sAniso, uv + sl);
  let g2 = textureSample(isG, sAniso, uv2 + sl * 2.3);
  let uv3 = uv2 * 3.7 + vec2f(0.37, 0.11);
  let g3 = textureSample(isG, sAniso, uv3);
  if (insideTerrain(i.w.xz)) { discard; }
  let px = pixelSize(i.w);
  let veg = i.a.x; let wood = i.a.y; let tone = i.a.z; let vao = i.a.w; let vis = i.m.x; let can = i.m.y;

  let open = f.g * mix(1.0, f2.g, 0.8);
  let tn = saturate(0.5 + (f.a - 0.5) * 0.7 + (f2.a - 0.5) * 0.6 + (tone - 0.5) * 0.8 + (g3.a - 0.5) * 0.35);
  let scour = 1.0 - smoothstep(0.8, 3.5, i.w.y + (f2.b - 0.5) * 1.5);
  var rock = mix(vec3f(0.075, 0.072, 0.068), vec3f(0.175, 0.165, 0.152), tn);
  rock = mix(rock, rock * vec3f(1.1, 1.02, 0.94) * 1.08, scour * 0.7);
  rock *= mix(0.65, 1.05, open) * isU.k0.x;
  let wet = 1.0 - smoothstep(0.15, 0.7 + px, i.w.y + (f2.a - 0.5) * 0.4);
  rock = mix(rock, vec3f(0.04, 0.037, 0.032), wet * 0.8);

  let rank = mix(f.b, f2.b, 0.4);
  let ew = clamp(px * 0.03, 0.03, 0.3);
  let cover = saturate((veg * isU.k0.z - rank) / ew * 0.5 + 0.5) * step(0.01, veg);
  let dry = saturate((f.a - 0.3) * 1.5 + (g3.a - 0.5));
  var turf = mix(vec3f(0.06, 0.072, 0.026), vec3f(0.13, 0.115, 0.06), dry * 0.8);
  turf = mix(turf, vec3f(0.035, 0.042, 0.02), smoothstep(0.2, 0.7, wood)) * (0.7 + 0.6 * g3.a) * isU.k0.y;

  let slope = (isSlope(g) * 0.8 + isSlope(g2) * 0.6 + isSlope(g3) * 0.3) * isU.k0.w * (1.0 - cover * 0.5);
  var n = normalize(gn - vec3f(slope.x, 0.0, slope.y));
  var alb = mix(rock, turf, cover);
  var ao = vao * mix(0.7, 1.0, open);
  var sh = vis * mix(0.65, 1.0, smoothstep(0.3, 0.9, open));
  var wrap = 0.2 * cover;

  let cw = smoothstep(0.05, 0.4, can);
  if (cw > 0.0) {
    let lump = saturate((g.b * 0.5 + g2.b * 0.5 - 0.45) * 1.8 + 0.5);
    let cn = normalize(mix(gn, vec3f(0.0, 1.0, 0.0), 0.3) + vec3f(g2.x - 0.5, 0.0, g2.y - 0.5) * 1.2);
    let ca = mix(vec3f(0.026, 0.033, 0.013), vec3f(0.05, 0.058, 0.02), saturate(f.a * 0.8 + (lump - 0.5))) * (0.55 + 0.9 * lump) * isU.k1.x;
    alb = mix(alb, ca, cw); n = normalize(mix(n, cn, cw)); ao = mix(ao, 0.45 + 0.4 * lump, cw);
    sh = mix(sh, vis * (0.5 + 0.7 * lump), cw); wrap = mix(wrap, 0.4, cw);
  }
  let k = isU.k1.y;
  if (k > 0.0) {
    let q = vec2f(dot(i.w.xz, IS_AX), dot(i.w.xz, IS_ICE));
    let y = i.w.y - can * 6.0;
    let st = isN(q / 130.0 + 3.7) * 0.6 + isN(q / 50.0 + 11.3) * 0.4;
    let op = smoothstep(0.44, 0.6, st);
    let blk = isN(vec2f(q.x / 16.0, q.y / 12.0 + y * 0.2));
    let jn = 1.0 - smoothstep(0.0, 0.07 + px * 0.04, abs(isN(vec2f(q.x / 26.0 + y * 0.04, q.y / 26.0)) - 0.5));
    let reach = 3.0 + 11.0 * op + (f2.b - 0.5) * 3.0;
    let bare = op * (1.0 - smoothstep(reach * 0.7, reach + 0.5, y));
    let grown = (1.0 - smoothstep(0.34, 0.46, st)) * smoothstep(0.5, 1.8, y + (blk - 0.5) * 1.5);
    var rk = mix(vec3f(0.075, 0.073, 0.071), vec3f(0.33, 0.305, 0.275), saturate(0.15 + 0.75 * op + (blk - 0.5) * 0.8 + (tn - 0.5) * 0.6));
    rk *= (1.0 - 0.5 * jn) * mix(0.75, 1.05, open) * isU.k0.x;
    let wet2 = 1.0 - smoothstep(0.2, 0.8 + 0.8 * (1.0 - op) + px * 0.5, y + (f2.a - 0.5) * 0.4);
    rk = mix(rk, vec3f(0.04, 0.037, 0.032), wet2 * 0.8);
    let cv2 = max(cover * (1.0 - bare), grown * 0.85);
    let cw2 = cw * (1.0 - bare);
    let a2 = mix(rk, turf, cv2);
    let rn = normalize(gn - vec3f(slope.x, 0.0, slope.y) * 1.3 + vec3f(blk - 0.5, 0.0, 0.5 - blk) * 0.4);
    let w2 = k * (1.0 - cw2);
    alb = mix(alb, a2, w2);
    n = normalize(mix(n, rn, w2 * (1.0 - cv2)));
    ao = mix(ao, vao * mix(0.75, 1.0, open), w2 * bare);
    sh = mix(sh, vis * mix(0.7, 1.0, smoothstep(0.3, 0.9, open)), w2 * bare);
    wrap = mix(wrap, 0.2 * cv2, w2);
  }
  var s = makeSurface(i.w, n); s.geoNormal = gn;
  s.albedo = alb; s.ao = ao; s.roughness = 0.9; s.specular = 0.012; s.wrap = wrap;
  s.sunOcclusion = saturate(sh); s.shadowOffset = 4.0;
  return shade(s);
}`;

const TREES =
  COMMON +
  /* wgsl */ `
struct TrO {
  @builtin(position) c: vec4f, @location(0) w: vec3f, @location(1) uv: vec2f, @location(2) r: vec3f, @location(3) u: vec3f,
  @location(4) @interpolate(flat) d: vec4f, @location(5) @interpolate(flat) e: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @location(0) a: vec4f, @location(1) b: vec4f) -> TrO {
  var q = array<vec2f, 6>(vec2f(-1, 0), vec2f(1, 0), vec2f(1, 1), vec2f(-1, 0), vec2f(1, 1), vec2f(-1, 1));
  let c = q[vi];
  let base = a.xyz; let h = a.w; let rad = b.x * 1.15;
  let ctr = base + vec3f(0.0, h * 0.5, 0.0);
  let v = normalize(frame.mainCamPos - ctr);
  let px = distance(ctr, frame.mainCamPos) * frame.mainPixelAngle;
  var r = normalize(cross(vec3f(0.0, 1.0, 0.0), v) + vec3f(1e-5, 0.0, 0.0));
  let top = v.y > 0.75;
  let hw = max(rad, px * 0.75); let hh = max(select(h * 0.5, rad, top), px * 0.75);
  let thin = (rad / hw) * (select(h * 0.5, rad, top) / hh);
  let u = select(normalize(mix(vec3f(0.0, 1.0, 0.0), cross(v, r), smoothstep(0.2, 0.75, v.y))), cross(v, r), top);
  let w = ctr + r * (c.x * hw) + u * ((c.y * 2.0 - 1.0) * hh);
  let kind = b.y; let seed = b.z;
  let col = kind * 2.0 + floor(fract(seed * 7.13) * 2.0);
  let flip = select(1.0, -1.0, fract(seed * 3.71) > 0.5);
  let cu = vec2f(c.x * flip * 0.5 + 0.5, 1.0 - c.y);
  let uv = (vec2f(col, select(0.0, 1.0, top)) + clamp(cu, vec2f(0.01), vec2f(0.99))) / vec2f(8.0, 2.0);
  var o: TrO; o.c = toClip(w); o.w = w; o.uv = uv; o.r = r * flip; o.u = u;
  o.d = vec4f(kind, seed, b.w, thin); o.e = vec4f(v, clamp(log2(max(px / (2.0 * hw) * 128.0, 1.0)), 0.0, 4.0));
  return o;
}
@fragment fn fs(i: TrO) -> SurfaceOut {
  let lod = i.e.w;
  let t = textureSampleLevel(isT, sLinear, i.uv, lod);
  let alpha = saturate(t.a * (1.0 + lod * 0.25)) * i.d.w;
  alphaClip(alpha, i.w);
  let nn = t.xy * 2.0 - 1.0;
  let n = normalize(i.r * nn.x + i.u * nn.y + i.e.xyz * sqrt(max(1.0 - dot(nn, nn), 0.1)) * 0.8 + vec3f(0.0, 0.25, 0.0));
  let k = i.d.x; let j = fract(i.d.y * 13.7);
  var alb = vec3f(0.036, 0.042, 0.014);
  if (k > 2.5) { alb = vec3f(0.036, 0.042, 0.016); } else if (k > 1.5) { alb = vec3f(0.05, 0.058, 0.018); } else if (k > 0.5) { alb = vec3f(0.028, 0.036, 0.015); }
  alb *= (0.8 + 0.4 * j) * isU.k1.x;
  var s = makeSurface(i.w, n); s.geoNormal = n;
  s.albedo = alb * (0.7 + 0.6 * t.b); s.ao = 0.35 + 0.5 * t.b; s.roughness = 0.95; s.specular = 0.008; s.wrap = 0.3;
  s.sunOcclusion = i.d.z * mix(0.35, 1.1, t.b); s.shadowOffset = 6.0; s.alpha = alpha;
  return shade(s);
}`;

export const DEFAULTS = { rock: 1, turf: 1, veg: 1, bump: 1.3, tree: 1.15, coast: 1 };

const camOf = (c) =>
  c && c.position && c.target
    ? { position: [...c.position], target: [...c.target], fovY: c.fovY, aspect: c.aspect }
    : null;
const camsOf = (shots, L) =>
  [...(shots || []).flatMap((s) => [s.from, s.to]), ...Object.values(L.views || {})].map(camOf).filter(Boolean);

let early = null;
export function makeGround(L) {
  const g = L && L.farGrid;
  if (
    early ||
    !g ||
    !g.height ||
    !L.bounds ||
    typeof Worker === 'undefined' ||
    typeof DecompressionStream === 'undefined'
  )
    return null;
  try {
    const w = new Worker(new URL('./islets-worker.js', import.meta.url), { type: 'module' });
    const cams = camsOf(L.shots, L),
      b = L.bounds,
      bounds = { minX: b.minX, minZ: b.minZ, maxX: b.maxX, maxZ: b.maxZ };
    const done = new Promise((res) => {
      const end = (P) => {
        w.terminate();
        res(P);
      };
      w.onmessage = (e) => end(e.data.P || null);
      w.onerror = (e) => {
        e.preventDefault?.();
        end(null);
      };
    });
    w.postMessage({
      L: { bounds, farGrid: { n: g.n, minX: g.minX, minZ: g.minZ, cell: g.cell, height: g.height, forest: g.forest } },
      opt: { cams, bounds },
    });
    early = { done, key: JSON.stringify([cams, bounds]) };
  } catch (e) {
    early = null;
  }
  return null;
}

export async function add(ctx, T, L, opts = {}) {
  if (!ctx.addDraw || !ctx.ownBackdrop || opts.islets === false) return null;
  const t0 = performance.now(),
    dev = ctx.device,
    O = opts.islets || {},
    K = { ...DEFAULTS, ...O };
  const far = ctx.terrain && ctx.terrain.far;
  if (!L.farGrid && !far && !L.farBounds) return null;
  const at = (f) => new URL('./data/' + f, import.meta.url).href;
  const cams = camsOf(ctx.shots, L),
    b = (ctx.terrain && ctx.terrain.bounds) || L.bounds,
    bounds = b && { minX: b.minX, minZ: b.minZ, maxX: b.maxX, maxZ: b.maxZ };
  const pre = early;
  early = null;
  let P = pre && !Object.keys(O).length && pre.key === JSON.stringify([cams, bounds]) ? await pre.done : null;
  const threaded = !!P;
  if (!P) {
    const [fb, tb] = await Promise.all([ctx.load(at('islets-field.bin')), ctx.load(at('islets-trees.bin'))]);
    P = prepareIslets(L, fb, tb, { cams, far, bounds, ...O });
  }
  if (!P) return null;
  const G = P.G,
    F = { n: P.n, data: P.F };
  const dirOf = (s) => s.dir || s;
  shadeIslets(G, dirOf(ctx.sun));
  const tF = ctx.texture({ width: F.n, height: F.n, format: 'rgba8unorm', data: F.data, mips: true });
  const tG = ctx.texture({ width: F.n, height: F.n, format: 'rgba8unorm', data: P.D, mips: true });
  const tT = ctx.texture({ width: 1024, height: 256, format: 'rgba8unorm', data: P.T, mips: 6 });
  const U = new Float32Array(16),
    ub = ctx.buffer(64, 'uniform');
  const write = () => {
    U.set([K.rock, K.turf, K.veg, K.bump, K.tree, K.coast, 0, 0]);
    dev.queue.writeBuffer(ub, 0, U);
  };
  write();
  const bg = ctx.bindGroup([ub, tF, tG, tT]);
  const vb = ctx.buffer(G.vb, 'vertex'),
    ib = ctx.buffer(G.ib, 'index');
  G.ib = null;
  const tiles = G.tiles;
  const seen = (v, t) => {
    const P = v.planes;
    if (!P) return true;
    for (let i = 0; i < 4; i++) {
      const q = P[i];
      if (q[0] * t.cx + q[1] * t.cy + q[2] * t.cz + q[3] < -t.r) return false;
    }
    return true;
  };
  const draws = [
    ctx.addDraw({
      label: 'islets',
      code: GROUND,
      layouts: [bg.layout],
      bindGroups: [bg.group],
      cull: 'back',
      shadow: false,
      bake: false,
      order: 900,
      contactClass: 'ground',
      buffers: [
        {
          arrayStride: 24,
          attributes: [
            { shaderLocation: 0, offset: 0, format: 'float32x3' },
            { shaderLocation: 1, offset: 12, format: 'snorm8x4' },
            { shaderLocation: 2, offset: 16, format: 'unorm8x4' },
            { shaderLocation: 3, offset: 20, format: 'float32' },
          ],
        },
      ],
      draw(p, v) {
        p.setVertexBuffer(0, vb);
        p.setIndexBuffer(ib, 'uint32');
        let a = 0,
          n = 0;
        for (const t of tiles) {
          if (!seen(v, t)) continue;
          if (n && a + n === t.first) n += t.count;
          else {
            if (n) p.drawIndexed(n, 1, a);
            a = t.first;
            n = t.count;
          }
        }
        if (n) p.drawIndexed(n, 1, a);
      },
    }),
  ];
  let trb = null;
  if (G.ntrees) {
    trb = ctx.buffer(G.trees, 'vertex');
    draws.push(
      ctx.addDraw({
        label: 'islet-trees',
        code: TREES,
        layouts: [bg.layout],
        bindGroups: [bg.group],
        cull: 'none',
        shadow: false,
        bake: false,
        order: 901,
        alpha: 'coverage',
        contactClass: 'tree',
        buffers: [
          {
            arrayStride: 32,
            stepMode: 'instance',
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x4' },
              { shaderLocation: 1, offset: 16, format: 'float32x4' },
            ],
          },
        ],
        draw(p, v) {
          p.setVertexBuffer(0, trb);
          let a = 0,
            n = 0;
          for (const t of tiles) {
            if (!t.nt || !seen(v, t)) continue;
            if (n && a + n === t.t0) n += t.nt;
            else {
              if (n) p.draw(6, n, 0, a);
              a = t.t0;
              n = t.nt;
            }
          }
          if (n) p.draw(6, n, 0, a);
        },
      }),
    );
  }
  ctx.ownBackdrop();
  return {
    stats: { tris: G.nt, trees: G.ntrees, tiles: tiles.length, loadMs: Math.round(performance.now() - t0), threaded },
    setSun(s) {
      shadeIslets(G, dirOf(s));
      dev.queue.writeBuffer(vb, 0, G.vb.buffer, G.vb.byteOffset, G.vb.byteLength);
      if (trb) dev.queue.writeBuffer(trb, 0, G.trees);
    },
    tune(o) {
      Object.assign(K, o);
      write();
    },
    dispose() {
      for (const d of draws) d.remove();
      for (const r of [vb, ib, ub, trb, tF, tG, tT]) r && r.destroy();
    },
  };
}
