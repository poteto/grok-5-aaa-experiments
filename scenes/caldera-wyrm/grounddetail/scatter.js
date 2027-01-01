import { freeArrays } from '../engine/util.js';
import { place } from './place.js';

const f = (x) => (+x).toFixed(4);

export async function buildScatter(E, site, cfg, film) {
  const { g, device } = E,
    t0 = performance.now();
  const L = place(site, cfg),
    t1 = performance.now();
  if (!L.chunks.length) return { stats: L.stats };
  let nv = 0,
    ni = 0;
  for (const m of L.chunks) {
    nv += m.n;
    ni += m.ni;
  }
  const V = new Uint32Array(nv * 8),
    I = new Uint32Array(ni),
    groups = [];
  let ov = 0,
    oi = 0;
  for (const m of L.chunks) {
    V.set(m.u.subarray(0, m.n * 8), ov * 8);
    for (let i = 0; i < m.ni; i++) I[oi + i] = m.idx[i] + ov;
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < m.n; i++)
      for (let a = 0; a < 3; a++) {
        const v = m.f[i * 8 + a];
        if (v < lo[a]) lo[a] = v;
        if (v > hi[a]) hi[a] = v;
      }
    groups.push({
      c: lo.map((v, a) => (v + hi[a]) / 2),
      r: Math.hypot(...lo.map((v, a) => (hi[a] - v) / 2)) + 0.5,
      a: oi,
      n: m.ni,
    });
    ov += m.n;
    oi += m.ni;
  }
  const PR = Float32Array.from(L.probes),
    NP = PR.length / 12;
  const RATE = 20,
    dur = E.duration || 30,
    GN = Math.ceil(dur * RATE) + 2,
    G = new Float32Array(GN);
  const ev = (E.physics?.washes || [])
    .filter((w) => w && (w.hit || w.position))
    .map((w) => ({
      t: w.t + Math.min(w.delay || 0, 0.4) * 0.5,
      d: w.duration || 0.8,
      p: w.hit || w.position,
      s: w.hitSpeed ?? (w.speed || 10) * 0.5,
    }))
    .filter((w) => w.s > 3 && Math.hypot(w.p[0] - site.P[0], w.p[2] - site.P[2]) < 40);
  ev.push({ t: site.touchdown, d: 1, s: 20 });
  {
    let x = 0,
      v = 0;
    const w = 2 * Math.PI * 1.6,
      z = 0.35,
      sub = 4,
      dt = 1 / RATE / sub;
    for (let i = 0; i < GN; i++) {
      G[i] = x;
      for (let q = 0; q < sub; q++) {
        const t = i / RATE + q * dt;
        let a = 0;
        for (const e of ev) {
          const u = t - e.t;
          if (u > 0 && u < e.d * 3)
            a += (e.s / 16) * Math.min(1, u / 0.15) * Math.exp(-Math.max(0, u - e.d * 0.5) / (e.d * 0.5));
        }
        const tg = Math.tanh(a);
        v += (w * w * (tg - x) - 2 * z * w * v) * dt;
        x += v * dt;
      }
    }
  }
  const own = [];
  const keep = (r) => (own.push(r), r),
    sbo = (a) => keep(g.sbo(a.byteLength, a));
  const bV = sbo(V),
    bI = keep(g.buf(I.byteLength, GPUBufferUsage.INDEX, I)),
    bP = sbo(PR),
    bL = keep(g.sbo(NP * 48)),
    bG = sbo(G),
    bU = keep(g.ubo(32));
  const hasSh = !!(g.named.b_sh && g.named.b_sv && g.named.b_cmp);
  const every = site.cheap ? 6 : 4,
    gain = cfg.gain ?? 1,
    sunK = cfg.sun ?? 0.9,
    ambK = cfg.amb ?? 1.25;
  const COMMON = /* wgsl */ `
struct gd_U { a: vec4f, b: vec4f };
@in uniform gd_u: gd_U;
@in ro gd_p: array<vec4f>;
`;
  const SH = hasSh
    ? /* wgsl */ `@in texD b_sh; @in smpC b_cmp; @in uniform b_sv: mat4x4f;
fn gd_sh(p: vec3f) -> f32 {
  let c = (b_sv * vec4f(p + SUN * 0.06, 1)).xyz; let e = max(abs(c.x), abs(c.y)); if (e > 1.0) { return 1.0; }
  let uv = c.xy * vec2f(0.5, -0.5) + 0.5; let r = 2.5 / 4096.0;
  let s = textureSampleCompareLevel(b_sh, b_cmp, uv + vec2f(r, r), c.z) + textureSampleCompareLevel(b_sh, b_cmp, uv - vec2f(r, r), c.z) + textureSampleCompareLevel(b_sh, b_cmp, uv + vec2f(r, -r), c.z) + textureSampleCompareLevel(b_sh, b_cmp, uv + vec2f(-r, r), c.z);
  return mix(s * 0.25, 1.0, smoothstep(0.93, 1.0, e)); }`
    : `fn gd_sh(p: vec3f) -> f32 { return 1.0; }`;
  const PROBE =
    COMMON +
    SH +
    /* wgsl */ `
@in rw gd_l: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= ${NP}u) { return; }
  let C = gd_p[i * 3u + 2u]; if (u32(C.z) != i) { return; } let A = gd_p[i * 3u]; let B = gd_p[i * 3u + 1u];
  let rel = A.xyz - F.eye.xyz; let z = dot(rel, F.fwd.xyz);
  let tx = length(F.right.xyz); let ty = length(F.up.xyz);
  if (z < -3.0 || z > 400.0 || abs(dot(rel, F.right.xyz / tx)) > z * tx + 4.0 || abs(dot(rel, F.up.xyz / ty)) > z * ty + 4.0) { gd_l[i * 3u + 2u].w = 0.0; return; }
  let n0 = B.xyz;
  var s = surfacePoint(A.xyz, n0, 5.0, SURFACE_ROCK);
  var m = defaultMaterial(n0); m.albedo = vec3f(0.1); m.rough = 0.9; m.spec = 0.0; m.sunOcc = 0.0; m.indirect = 0.8;

  let fresh = gd_u.a.w > 0.5 || gd_l[i * 3u + 2u].w < 0.5;
  if (!fresh && ((i / 64u) + u32(gd_u.b.x)) % ${every}u != 0u) { return; }
  let amb = lightSurfaceVis(s, m).rgb / 0.1;

  let g0 = normalize(n0 + SUN * 1.5); var s2 = s; s2.n = g0; s2.p = A.xyz + n0 * C.y; m.n = SUN;
  let base = lightSurfaceVis(s2, m).rgb; m.sunOcc = 1.0; let r = lightSurfaceVis(s2, m);
  let sh = gd_sh(A.xyz + n0 * C.y + SUN * 0.5);
  let sun = max(r.rgb - base, vec3f(0)) / 0.1 * sh;
  gd_l[i * 3u] = vec4f(amb * ${f(ambK)}, r.a * sh); gd_l[i * 3u + 1u] = vec4f(sun * ${f(sunK)}, B.w);
  gd_l[i * 3u + 2u] = vec4f(n0, 1);
}`;
  const DRAW =
    COMMON +
    /* wgsl */ `
@in ro gd_v: array<vec4u>; @in ro gd_l: array<vec4f>; @in ro gd_g: array<f32>;
const GD_C = vec2f(${f(site.P[0])}, ${f(site.P[2])}); const GD_W = vec2f(${f(site.wind[0])}, ${f(site.wind[1])});
fn gd_gust(t: f32) -> f32 {
  let x = clamp(t * ${f(RATE)}, 0.0, ${f(GN - 1.01)}); let i = u32(x); return mix(gd_g[i], gd_g[i + 1u], fract(x));
}
fn gd_move(A: vec4f, ph: f32, w: f32, t: f32, p: vec3f) -> vec3f {
  if (A.w <= 0.0 || w <= 0.0) { return vec3f(0); }
  let d = A.xz - GD_C; let r = max(length(d), 0.5); let dir = d / r;
  let gu = gd_gust(t - r / 45.0) * exp(-max(r - 10.0, 0.0) / 22.0) * gd_u.a.z;
  let br = sin(t * 1.7 + ph + dot(A.xz, GD_W) * 0.4) * 0.5 + sin(t * 3.1 + ph * 2.3) * 0.25 + 0.6;
  let fl = sin(t * 13.0 + ph * 5.0 + p.x * 7.0 + p.z * 5.0) * 0.18 * sat(gu * 2.0);
  let o = (GD_W * br * 0.12 + dir * gu * (1.6 + fl) + vec2f(-dir.y, dir.x) * fl) * A.w * w * w;
  return vec3f(o.x, -dot(o, o) / max(A.w * 3.0, 0.1) * 0.6, o.y);
}
struct gd_O {
  @builtin(position) pos: vec4f, @location(0) n: vec3f, @location(1) c: vec4f, @location(2) p: vec3f,
  @location(3) @interpolate(flat) k: vec2u, @location(4) cur: vec4f, @location(5) old: vec4f, @location(6) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> gd_O {
  let a = gd_v[vi * 2u]; let b = gd_v[vi * 2u + 1u]; let p = bitcast<vec3f>(a.xyz); let i = a.w;
  let N = unpack4x8unorm(b.x); let C = unpack4x8unorm(b.y); let W = unpack4x8unorm(b.z);
  let A = gd_p[i * 3u]; let C3 = gd_p[i * 3u + 2u]; let ph = C3.x;
  var o: gd_O; let q = p + gd_move(A, ph, W.x, gd_u.a.x, p);
  o.pos = toClip(q); o.cur = o.pos; o.old = vec4f(0);
  if (A.w > 0.0 && F.right.w > 0.5) { o.old = F.pvp * vec4f(p + gd_move(A, ph, W.x, gd_u.a.y, p) - F.eye.xyz, 1.0); }
  o.n = N.xyz * 2.0 - 1.0; o.c = vec4f(C.rgb * C.rgb, N.w); o.p = p; o.k = vec2u(u32(C3.z), b.y >> 24u); o.uv = W.yz;
  return o;
}
fn gd_n(p: vec3f, s: f32) -> vec4f { return textureSampleLevel(tNoise3, sRep, p / s, 0.0); }
@fragment fn fs(i: gd_O) -> SurfaceOut {
  let k = i.k.x * 3u; let kind = i.k.y; let La = gd_l[k]; let Ls = gd_l[k + 1u]; let n0 = gd_l[k + 2u].xyz;
  var n = normalize(i.n); var al = i.c.rgb; var ao = i.c.w; var wrap = Ls.w; var tr = 0.0;
  let toE = F.eye.xyz - i.p; let dist = length(toE); let v = toE / dist; let fp = dist * F.prm.y;
  let fine = 1.0 - smoothstep(0.03, 0.08, fp);
  let q = i.p - vec3f(GD_C.x, 0.0, GD_C.y);
  if (kind == 0u) {
    let t = gd_n(q, 0.9); al *= mix(1.0, 0.7 + 0.6 * t.z, fine); n = normalize(n + (t.wxy - 0.5) * 0.7 * fine);
  } else if (kind == 1u) {
    let t = gd_n(vec3f(i.uv.x * 0.8, i.uv.y * 2.5, q.x * 0.3 + q.z * 0.2), 1.0); al *= mix(1.0, 0.55 + 0.9 * t.w, fine);
    n = normalize(n + (t.xyz - 0.5) * 0.6 * fine);
  } else if (kind == 5u) {
    let t = gd_n(vec3f(i.uv.x * 3.0, i.uv.y * 0.5, q.x * 0.21 + q.z * 0.13), 0.5); let chk = smoothstep(0.35, 0.6, t.y);
    al *= mix(1.0, 0.55 + 1.1 * chk, fine); n = normalize(n + (t.zwx - 0.5) * 0.8 * fine);
  } else if (kind == 4u) { wrap = 0.3;
  } else {
    let t = gd_n(q, 1.3); al *= 0.8 + 0.4 * t.w; tr = select(0.2, 0.35, kind == 2u); wrap = max(wrap, 0.4);
    if (kind == 3u) { n = normalize(n + (t.xyz - 0.5) * 0.8); }
  }
  al *= ${f(gain)};
  let nl = dot(n, SUN); let w = wrap * 0.6;
  let dif = sat((nl + w) / (1.0 + w));
  let rsp = dif * 1.25 / (1.0 + dif) * 1.6;
  let gate = select(smoothstep(-0.35, 0.1, dot(n0, SUN)), 1.0, wrap > 0.35);
  let ease = 1.0 / (1.0 + 2.0 * max(luma(al) - 0.1, 0.0));
  let sky = clamp(1.0 + 0.6 * (n.y - n0.y) + 0.25 * dot(n - n0, SUN), 0.5, 1.5);
  var c = al * (La.rgb * sky * ao + Ls.rgb * rsp * gate * ease * mix(1.0, ao, 0.5));
  c += al * Ls.rgb * tr * (sat(-nl) * 0.5 + 0.25 * pow(sat(dot(-v, SUN)), 3.0)) * ao;
  return surfaceOut(c, 1.0, vec4f(clipMotion(i.cur, i.old).xyz, 1.0), 222.0, n, al, La.w);
}`;
  const [pc, pd] = await Promise.all([
    E.compute('grounddetail/probe', E.wgsl('light') + PROBE),
    E.surface('grounddetail/draw', E.wgsl() + DRAW, { cull: 'none' }),
  ]);
  const bind = { gd_u: bU, gd_p: bP, gd_l: bL, gd_v: bV, gd_g: bG },
    gc = pc.bind(bind),
    gd = pd.bind(bind);
  if (hasSh && cfg.shadows !== false && g.named.b_sh.view) {
    const ps = await g.render(
      'grounddetail/shadow',
      `@in uniform b_sv: mat4x4f; @in ro gd_v: array<vec4u>;
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { let k = gd_v[vi * 2u + 1u].y >> 24u; if (k == 4u || k == 2u || k == 0u) { return vec4f(2, 2, 2, 1); } return b_sv * vec4f(bitcast<vec3f>(gd_v[vi * 2u].xyz), 1); }`,
      { targets: null },
    );
    const gs = ps.bind(bind);
    g.run((e) => {
      const rp = e.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view: g.named.b_sh.view, depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      rp.setPipeline(ps.pipe);
      rp.setBindGroup(0, gs);
      rp.setIndexBuffer(bI, 'uint32');
      rp.drawIndexed(ni);
      rp.end();
    });
  }
  const kinds = (() => {
    const c = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < ni; i += 3) c[V[I[i] * 8 + 5] >>> 24]++;
    return c.join('/');
  })();
  freeArrays(V, I);
  const vis = [],
    U = new Float32Array(8);
  let last = -1;
  const passes = [
    E.pass({
      stage: 'light',
      name: 'grounddetail/probe',
      order: 61,
      run(enc) {
        if (!vis.length) return;
        const p = enc.beginComputePass();
        p.setPipeline(pc.pipe);
        p.setBindGroup(0, gc);
        p.dispatchWorkgroups(Math.ceil(NP / 64));
        p.end();
      },
    }),
    E.draw({
      stage: 'opaque',
      name: 'grounddetail/draw',
      order: 11,
      draw(rp) {
        if (!vis.length) return;
        rp.setPipeline(pd.pipe);
        rp.setBindGroup(0, gd);
        rp.setIndexBuffer(bI, 'uint32');
        for (const G of vis) rp.drawIndexed(G.n, 1, G.a);
      },
    }),
  ];
  const maxFp = cfg.maxFootprint || 0.09;
  return {
    stats: {
      ...L.stats,
      tris: ni / 3,
      kinds,
      probes: NP,
      placeMs: Math.round(t1 - t0),
      ms: Math.round(performance.now() - t0),
    },
    update(fr) {
      const cam = fr.cam;
      vis.length = 0;
      if (cam) {
        const kx = Math.hypot(1, cam.tx),
          ky = Math.hypot(1, cam.ty);
        for (const G of groups) {
          const x = G.c[0] - cam.eye[0],
            y = G.c[1] - cam.eye[1],
            z = G.c[2] - cam.eye[2],
            d = x * cam.f[0] + y * cam.f[1] + z * cam.f[2];
          if (d < -G.r || ((d - G.r) * cam.ty) / 540 > maxFp) continue;
          const sx = Math.abs(x * cam.r[0] + y * cam.r[1] + z * cam.r[2]) / cam.tx,
            sy = Math.abs(x * cam.u[0] + y * cam.u[1] + z * cam.u[2]) / cam.ty;
          if (sx - d * cam.tx > G.r * kx || sy - d * cam.ty > G.r * ky) continue;
          vis.push(G);
        }
      }
      const t = fr.t,
        pt = fr.continuous && last >= 0 ? last : t;
      last = t;
      U[0] = t;
      U[1] = pt;
      U[2] = cfg.wash ?? 1;
      U[3] = fr.continuous ? 0 : 1;
      U[4] = (U[4] + 1) % 4096;
      device.queue.writeBuffer(bU, 0, U);
    },
    show(on) {
      for (const p of passes) p.enabled = on;
    },
    dispose() {
      for (const r of own) r.destroy();
    },
  };
}
