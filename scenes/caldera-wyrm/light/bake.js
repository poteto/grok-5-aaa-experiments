export const SURGE = { k1: 0.015708, w1: 0.9, a1: 0.35, k2: 0.041888, w2: 1.7, a2: 0.2, p2: 1.3 };

import { ventLight } from '../fx/eruption.js';
export const SURGE_WGSL = /* wgsl */ `
fn lightVent(t: f32) -> f32 { return l_u.y1.y; }
fn lightSurge(s: f32, t: f32) -> f32 {
  let surge = 1.0 + 0.35 * cos(0.015708 * s - 0.9 * t) + 0.2 * cos(0.041888 * s - 1.7 * t + 1.3);
  return mix(lightVent(t), surge, smoothstep(60.0, 200.0, s));
}

fn l_relight(c: vec4f, v: f32, ph1: vec2f, ph2: vec2f, vent: f32) -> f32 {
  return max(0.2, 1.0 + 0.35 * dot(c.xy, ph1) + 0.2 * dot(c.zw, ph2) + v * (vent - 1.0));
}
`;
export function surgePhase(t) {
  const p1 = SURGE.w1 * t,
    p2 = SURGE.w2 * t - SURGE.p2;
  return { ph: [Math.cos(p1), Math.sin(p1), Math.cos(p2), Math.sin(p2)], vent: ventLight(t) };
}

export const LAYERS = 8,
  L0 = 24;

const BU = `struct l_BU { org: vec4f, worg: vec4f, bat: vec4f, prm: vec4f, vor: vec4f, ext: vec4f };

@in uniform U: l_BU;
fn l_pos(org: vec4f, id: vec2i) -> vec2f { return org.xy + ((vec2f(id) + 0.5) / org.w - 0.5) * org.z; }`;

const DOWN = `@in tex a; @out tex o: rgba16float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let d = textureDimensions(o); if (id.x >= d.x || id.y >= d.y) { return; } let p = vec2i(id.xy) * 2;
  textureStore(o, id.xy, 0.25 * (textureLoad(a, p, 0) + textureLoad(a, p + vec2i(1, 0), 0) + textureLoad(a, p + vec2i(0, 1), 0) + textureLoad(a, p + vec2i(1, 1), 0))); }`;

const source = (adapter) =>
  adapter +
  BU +
  `
@out tex oA: rgba16float; @out tex oB: rgba16float; @out tex oC: rgba16float; @out tex oD: rgba16float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let ip = vec2i(id.xy); if (f32(id.x) >= U.org.w || f32(id.y) >= U.org.w) { return; }
  let p = l_pos(U.org, ip); let tc = U.org.z / U.org.w;
  var E = vec3f(0); let A = sat3(l_srcA(p, tc)); var s = 0.0;
  for (var j = 0; j < 3; j++) {
    for (var i = 0; i < 3; i++) {
      let q = p + (vec2f(f32(i), f32(j)) - 1.0) * tc / 3.0; let e1 = clamp(l_srcE(q, tc / 3.0), vec3f(0), vec3f(400));
      E += e1; if (s == 0.0 && e1.r > 0.0) { s = l_srcS(q); }
    }
  }
  E /= 9.0;

  E = mix(E, luma(E) * vec3f(2.55, 0.62, 0.16), 0.7);
  let h = l_srcH(p, tc); let w = luma(E);
  let fl = smoothstep(60.0, 200.0, s); let a1 = 0.015708 * s; let a2 = 0.041888 * s;
  let e = tc; let dx = l_srcH(p + vec2f(e, 0), tc) - l_srcH(p - vec2f(e, 0), tc);
  let dz = l_srcH(p + vec2f(0, e), tc) - l_srcH(p - vec2f(0, e), tc);
  let n = normalize(vec3f(-dx, 2.0 * e, -dz));
  let sun = SUNC * l_srcSun(vec3f(p.x, h + 1.5, p.y)) * max(dot(n, SUN), 0.0);
  textureStore(oA, ip, vec4f(E, h));
  textureStore(oB, ip, vec4f(cos(a1), sin(a1), cos(a2), sin(a2)) * (w * fl));
  textureStore(oC, ip, vec4f(w * (1.0 - fl), n.x, n.z, s));
  textureStore(oD, ip, vec4f(A, luma(sun)));
}`;

const bounceSrc =
  BU +
  `
@in tex tA; @in tex tB; @in tex tC; @in tex tD; @in ro acc: array<vec4f>;
@out tex oA: rgba16float; @out tex oB: rgba16float; @out tex oC: rgba16float; @out tex oS: rgba16float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let ip = vec2i(id.xy); let n = u32(U.org.w); if (id.x >= n || id.y >= n) { return; } let k = (id.y * n + id.x) * 4u;
  let A = textureLoad(tA, ip, 0); let D = textureLoad(tD, ip, 0); let r = acc[k];
  let sun = SUNC / luma(SUNC) * D.w;
  let R = D.rgb * (SKYC * r.w + sun);
  let R2 = D.rgb * r.rgb;
  textureStore(oS, ip, vec4f(R * U.prm.y, A.w));
  textureStore(oA, ip, vec4f(min(A.rgb + R2, vec3f(2000)), A.w));
  textureStore(oB, ip, clamp(textureLoad(tB, ip, 0) + acc[k + 2u] * luma(D.rgb), vec4f(-2000), vec4f(2000)));
  textureStore(oC, ip, vec4f(textureLoad(tC, ip, 0).x + acc[k + 3u].x * luma(D.rgb), 0, 0, 0));
}`;

const FETCH = `
@in smp sLin; @in tex tA; @in tex tB; @in tex tC; @in tex tS; @in tex wA; @in tex wB; @in tex wC; @in tex wS;
struct l_F { A: vec4f, B: vec4f, C: f32, S: vec3f };
fn l_fetch(xz: vec2f, foot: f32) -> l_F {
  var o: l_F; let uv = (xz - U.org.xy) / U.org.z + 0.5;
  if (U.prm.x > 0.5 && max(abs(uv.x - 0.5), abs(uv.y - 0.5)) > 0.5) {
    let wu = (xz - U.worg.xy) / U.worg.z + 0.5; let l = max(log2(foot / (U.worg.z / U.worg.w)), 0.0);
    o.A = textureSampleLevel(wA, sLin, wu, l); o.S = textureSampleLevel(wS, sLin, wu, l).rgb;
    if (luma(o.A.rgb) > 1e-5) {
      o.B = textureSampleLevel(wB, sLin, wu, l); o.C = textureSampleLevel(wC, sLin, wu, l).x;
    }
  } else {
    let l = max(log2(foot / (U.org.z / U.org.w)), 0.0);
    o.A = textureSampleLevel(tA, sLin, uv, l); o.S = textureSampleLevel(tS, sLin, uv, l).rgb;
    if (luma(o.A.rgb) > 1e-5) {
      o.B = textureSampleLevel(tB, sLin, uv, l); o.C = textureSampleLevel(tC, sLin, uv, l).x;
    }
  }
  return o;
}
fn l_out(xz: vec2f) -> bool { let g = select(U.org, U.worg, U.prm.x > 0.5); let d = abs(xz - g.xy); return max(d.x, d.y) > g.z * 0.5; }`;

const REACH = (r) =>
  r
    ? `fn l_reach(t: f32) -> f32 { let q = t / ${(+r).toFixed(1)}; return 1.0 / (1.0 + q * q); }`
    : 'fn l_reach(t: f32) -> f32 { return 1.0; }';
const gatherGround = (D, S, G, reach = 0) =>
  BU +
  FETCH +
  `
@in rw acc: array<vec4f>;
${REACH(reach)}
const DPHI = TAU / ${D.toFixed(1)};
fn l_h(ip: vec2i) -> f32 { return textureLoad(tA, clamp(ip, vec2i(0), vec2i(i32(U.org.w) - 1)), 0).w; }

fn l_band(nh: f32, ny: f32, a: f32, b: f32) -> f32 {
  if (b - a < 0.1) { let m = 0.5 * (a + b); return max(nh * sqrt(max(1.0 - m * m, 0.0)) + ny * m, 0.0) * (b - a); }
  var s = 0.0;
  for (var i = 0; i < 4; i++) {
    let m = mix(a, b, (f32(i) + 0.5) / 4.0); s += max(nh * sqrt(max(1.0 - m * m, 0.0)) + ny * m, 0.0);
  }
  return s * 0.25 * (b - a);
}
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let id = vec2u(gid.x, gid.y + u32(U.bat.w)); let n = u32(U.org.w); if (id.x >= n || id.y >= n) { return; }
  let ip = vec2i(id); let tc = U.org.z / U.org.w; let p = l_pos(U.org, ip); let y0 = l_h(ip);
  let N = normalize(vec3f(l_h(ip - vec2i(1, 0)) - l_h(ip + vec2i(1, 0)), 2.0 * tc, l_h(ip - vec2i(0, 1)) - l_h(ip + vec2i(0, 1))));
  let yr = y0 + U.prm.z * tc * (0.5 / max(N.y, 0.5));
  var E = vec3f(0); var St = vec3f(0); var Dr = vec3f(0); var W = 0.0; var C = vec4f(0); var V = 0.0; var vis = 0.0;
  for (var a = 0; a < ${D}; a++) {
    let an = (f32(a) + U.bat.x) * DPHI; let d = vec2f(cos(an), sin(an)); let nh = dot(N.xz, d);
    var H = -nh * inverseSqrt(nh * nh + N.y * N.y); var t0 = 0.25 * tc;
    for (var s = 0; s < ${S}; s++) {
      let t1 = t0 * ${G.toFixed(4)} + 0.3 * tc; let t = 0.5 * (t0 + t1);
      let foot = max(tc, max(t * DPHI * U.prm.w, (t1 - t0) * 0.35));
      let q = p + d * t; if (l_out(q)) { break; }
      let f = l_fetch(q, foot);
      let dy = f.A.w - yr; let ir = inverseSqrt(t1 * t1 + dy * dy); let sn = dy * ir;
      if (U.ext.x > 0.0 && f.A.r > 1e-4) {

        let top = dy + U.ext.y; let r2 = 1.0 / (t * t + top * top); let st = top * sqrt(r2);
        let vb = smoothstep(-0.03, 0.03, st - H + 0.5 * U.ext.y * sqrt(r2));
        let c = U.ext.x * DPHI * t * (t1 - t0) * r2 * vb * sat(dot(N, vec3f(d.x * t, top, d.y * t)) * sqrt(r2)) / (1.0 + t * t / 3600.0);
        let wl = luma(f.A.rgb) * c; E += f.A.rgb * c; C += f.B * c; V += f.C * c;
        Dr += vec3f(d.x * t, top, d.y * t) * sqrt(r2) * wl; W += wl;
      }
      if (sn > H) {
        let c0 = l_band(nh, N.y, H, sn) * DPHI; St += f.S * c0; let c = c0 * l_reach(t); let wl = luma(f.A.rgb) * c;
        E += f.A.rgb * c; C += f.B * c; V += f.C * c;
        let m = 0.5 * (H + sn); let cm = sqrt(max(1.0 - m * m, 0.0));
        Dr += vec3f(d.x * cm, m, d.y * cm) * wl; W += wl; H = sn;
      }
      t0 = t1;
    }
    let th = asin(clamp(H, -0.999, 0.999));
    vis += max(nh * (0.785398 - 0.5 * th - 0.5 * H * sqrt(max(1.0 - H * H, 0.0))) + N.y * 0.5 * (1.0 - H * H), 0.0) * DPHI;
  }
  let k = (id.y * n + id.x) * 4u; let g = U.bat.z / PI;
  var o0 = vec4f(E, vis) * g; var o1 = vec4f(Dr, W) * g; var o2 = C * g; var o3 = vec4f(V, St) * g;
  if (U.bat.y < 0.5) { o0 += acc[k]; o1 += acc[k + 1u]; o2 += acc[k + 2u]; o3 += acc[k + 3u]; }
  acc[k] = o0; acc[k + 1u] = o1; acc[k + 2u] = o2; acc[k + 3u] = o3;
}`;

const gatherAir = (D, S, G, reach = 0) =>
  BU +
  FETCH +
  `
@in rw acc: array<vec4f>; @in tex vbase; ${REACH(reach)}
const DPHI = TAU / ${D.toFixed(1)};
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let id = vec2u(gid.x, gid.y + u32(U.bat.w)); let n = u32(U.vor.w); if (id.x >= n || id.y >= n) { return; }
  let p = l_pos(U.vor, vec2i(id)); let tc = U.org.z / U.org.w; let L = gid.z;
  let base = textureLoad(vbase, id, 0).r; let yr = base + ${L0.toFixed(1)} * (pow(2.0, f32(L) * 0.75) - 1.0) + 2.0;
  let under = textureSampleLevel(tA, sLin, (p - U.org.xy) / U.org.z + 0.5, 0.0);
  let k = ((L * n + id.y) * n + id.x) * 4u;
  if (yr < under.w - 1.0) {
    acc[k] = vec4f(0); acc[k + 1u] = vec4f(0, 0, 0, -1); acc[k + 2u] = vec4f(0); acc[k + 3u] = vec4f(0); return;
  }
  var E = vec3f(0); var St = vec3f(0); var Dr = vec3f(0); var W = 0.0; var C = vec4f(0); var V = 0.0; var vis = 0.0;

  let cap = 0.5 * tc; let hy = max(yr - under.w, 0.5); let s0 = -hy * inverseSqrt(hy * hy + cap * cap);
  {
    let c1 = TAU * (1.0 + s0); let c = c1 * l_reach(hy); let uvc = (p - U.org.xy) / U.org.z + 0.5;
    let wl = luma(under.rgb) * c;
    E += under.rgb * c; St += textureSampleLevel(tS, sLin, uvc, 0.0).rgb * c1;
    C += textureSampleLevel(tB, sLin, uvc, 0.0) * c; V += textureSampleLevel(tC, sLin, uvc, 0.0).x * c;
    Dr += vec3f(0, -0.5 * (1.0 - s0), 0) * wl; W += wl; }
  for (var a = 0; a < ${D}; a++) {
    let an = (f32(a) + U.bat.x) * DPHI; let d = vec2f(cos(an), sin(an)); var H = s0; var t0 = cap;
    for (var s = 0; s < ${S}; s++) {
      let t1 = t0 * ${G.toFixed(4)} + 0.3 * tc; let t = 0.5 * (t0 + t1);
      let foot = max(tc, max(t * DPHI * U.prm.w, (t1 - t0) * 0.35));
      let q = p + d * t; if (l_out(q)) { break; }
      let f = l_fetch(q, foot); let dy = f.A.w - yr; let sn = dy * inverseSqrt(t1 * t1 + dy * dy);
      if (sn > H) {
        let c0 = (sn - H) * DPHI; St += f.S * c0; let c = c0 * l_reach(length(vec2f(t, dy))); let wl = luma(f.A.rgb) * c;
        E += f.A.rgb * c; C += f.B * c; V += f.C * c;
        let m = 0.5 * (H + sn); let cm = sqrt(max(1.0 - m * m, 0.0)); Dr += vec3f(d.x * cm, m, d.y * cm) * wl; W += wl;
        H = sn;
        }
      t0 = t1;
    }
    vis += (1.0 - H) * DPHI;
  }
  let g = U.bat.z / (4.0 * PI);
  var o0 = vec4f(E, vis * 2.0) * g; var o1 = vec4f(Dr, W) * g; var o2 = C * g; var o3 = vec4f(V, St) * g;
  if (U.bat.y < 0.5) { o0 += acc[k]; o1 += acc[k + 1u]; o2 += acc[k + 2u]; o3 += acc[k + 3u]; }
  acc[k] = o0; acc[k + 1u] = o1; acc[k + 2u] = o2; acc[k + 3u] = o3;
}`;

const fill =
  BU +
  `
@in ro acc: array<vec4f>; @in rw dst: array<vec4f>;
@compute @workgroup_size(4,4,4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = i32(U.vor.w); let ip = vec3i(id); if (ip.x >= n || ip.y >= n || ip.z >= ${LAYERS}) { return; }
  let k = u32((ip.z * n + ip.y) * n + ip.x) * 4u;
  if (acc[k + 1u].w >= 0.0) { for (var c = 0u; c < 4u; c++) { dst[k + c] = acc[k + c]; } return; }
  var s = array<vec4f, 4>(); var ws = 0.0;
  var off = array<vec3i, 6>(vec3i(1, 0, 0), vec3i(-1, 0, 0), vec3i(0, 1, 0), vec3i(0, -1, 0), vec3i(0, 0, 1), vec3i(0, 0, -1));
  for (var i = 0; i < 6; i++) {
    let q = ip + off[i]; if (any(q < vec3i(0)) || q.x >= n || q.y >= n || q.z >= ${LAYERS}) { continue; }
    let j = u32((q.z * n + q.y) * n + q.x) * 4u; if (acc[j + 1u].w < 0.0) { continue; }
    for (var c = 0u; c < 4u; c++) { s[c] += acc[j + c]; } ws += 1.0; }
  for (var c = 0u; c < 4u; c++) { dst[k + c] = s[c] / max(ws, 1.0); }
  if (ws == 0.0) { if (U.bat.x > 0.5) { dst[k] = vec4f(0, 0, 0, 1.0); } else { dst[k + 1u] = vec4f(0, 0, 0, -1); } }
}`;

const base =
  BU +
  `@in tex tA; @out tex o: r32float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (f32(id.x) >= U.vor.w || f32(id.y) >= U.vor.w) { return; }
  let cs = U.vor.z / U.vor.w; let tc = U.org.z / U.org.w;
  let c0 = vec2i((l_pos(U.vor, vec2i(id.xy)) - U.org.xy) / tc + U.org.w * 0.5);
  let r = i32(ceil(cs / tc * 1.2)); let st = max(r / 6, 1); var lo = 1e9;
  for (var j = -6; j <= 6; j++) {
    for (var i = -6; i <= 6; i++) {
      let q = clamp(c0 + vec2i(i, j) * st, vec2i(0), vec2i(i32(U.org.w) - 1)); lo = min(lo, textureLoad(tA, q, 0).w);
    }
  }
  textureStore(o, id.xy, vec4f(lo));
}`;

export const CFG = { dirs: 8, batches: 6, steps: 40, grow: 1.18, lift: 0.2, wide: 0.3, airBatches: 4 };

export async function compileBake(g, adapter, consts, cfg = CFG) {
  const c = { ...CFG, ...cfg };
  const [src, bsrc, down, gnd, air, bse, fil] = await Promise.all([
    g.compute('light/bsrc', source(adapter)),
    g.compute('light/bbounce', consts + bounceSrc),
    g.compute('light/bdown', DOWN),
    g.compute('light/bground', gatherGround(c.dirs, c.steps, c.grow, c.reach)),
    g.compute('light/bair', gatherAir(c.dirs, c.steps, c.grow, c.reachAir ?? c.reach)),
    g.compute('light/bbase', base),
    g.compute('light/bfill', fill),
  ]);
  return { c, src, bsrc, down, gnd, air, bse, fil };
}

const go = (g, P, b, x, y, z = 1) =>
  g.run((e) => {
    const p = e.beginComputePass();
    p.setPipeline(P.pipe);
    p.setBindGroup(0, b);
    p.dispatchWorkgroups(x, y, z);
    p.end();
  });
export async function sliced(g, rows, align, fn) {
  let step = align * 2,
    y = 0;
  while (y < rows) {
    const cnt = Math.min(step, rows - y),
      t0 = performance.now();
    fn(y, cnt);
    await g.d.queue.onSubmittedWorkDone();
    const ms = performance.now() - t0;
    y += cnt;
    if (ms < 25 && step < rows) step *= 2;
    else if (ms > 120 && step > align) step = Math.max(align, step >> 1);
  }
}

function mip(g, P, list) {
  g.run((e) => {
    const p = e.beginComputePass();
    p.setPipeline(P.down.pipe);
    for (const t of list)
      for (let m = 1; m < t.mips; m++) {
        p.setBindGroup(0, P.down.bind({ a: t.mip(m - 1), o: t.mip(m) }));
        const s = Math.ceil((t.w >> m) / 8);
        p.dispatchWorkgroups(s, s);
      }
    p.end();
  });
}

export async function bakeGrid(g, P, grid, wide, opt = {}) {
  const c = { ...P.c, ...opt },
    { n } = grid,
    U = g.ubo(96);
  const u = new Float32Array(24);
  u[20] = c.proud || 0;
  u[21] = c.proudH || 6;
  const w = wide ? wide.grid : grid;
  u.set([
    grid.c[0],
    grid.c[1],
    grid.size,
    n,
    w.c[0],
    w.c[1],
    w.size,
    w.n,
    0,
    1,
    1 / c.batches,
    0,
    wide ? 1 : 0,
    c.bounce || 1,
    c.lift,
    c.wide,
  ]);
  if (c.vol) u.set([c.vol.c[0], c.vol.c[1], c.vol.size, c.vol.n], 16);
  const W = () => g.d.queue.writeBuffer(U, 0, u);
  W();
  const mips = Math.min(8, Math.log2(n) - 1);
  const T = (m = mips) => g.tex(n, n, 'rgba16float', { mips: m });
  const A = T(),
    B = T(),
    C = T(),
    D = T(1),
    A2 = T(),
    B2 = T(),
    C3 = T(),
    S = T();
  const z = g.tex(4, 4, 'rgba16float');
  g.dispatch(P.src, { U, oA: A, oB: B, oC: C, oD: D }, n / 8, n / 8);
  mip(g, P, [A, B, C]);
  const acc = g.sbo(n * n * 64);
  const ws = wide ? { wA: wide.A, wB: wide.B, wC: wide.C, wS: wide.S } : { wA: z, wB: z, wC: z, wS: z };
  const gather = async (bind, b) => {
    for (let i = 0; i < b; i++)
      await sliced(g, n, 16, (y, cnt) => {
        u[8] = (i + 0.5) / b;
        u[9] = i ? 0 : 1;
        u[10] = 1 / b;
        u[11] = y;
        W();
        go(g, P.gnd, bind, n / 8, cnt / 8);
      });
  };
  await gather(P.gnd.bind({ U, tA: A, tB: B, tC: C, tS: z, acc, ...ws }), c.firstBatches || 2);
  let direct = null;
  if (c.keepDirect) direct = await g.read(acc, n * n * 64);
  g.dispatch(P.bsrc, { U, tA: A, tB: B, tC: C, tD: D, acc, oA: A2, oB: B2, oC: C3, oS: S }, n / 8, n / 8);
  mip(g, P, [A2, B2, C3, S]);
  [A, B].forEach((t) => t.destroy());
  const src2 = { U, tA: A2, tB: B2, tC: C3, tS: S, ...ws };
  await gather(P.gnd.bind({ ...src2, acc }), c.batches);
  const out = { grid, N: C, A: A2, B: B2, C: C3, S, D, acc, direct, P, U, u, src2 };
  if (c.vol) {
    const vn = c.vol.n,
      vb = g.tex(vn, vn, 'r32float');
    g.dispatch(P.bse, { U, tA: A2, o: vb }, Math.ceil(vn / 8), Math.ceil(vn / 8));
    let a0 = g.sbo(vn * vn * LAYERS * 64),
      a1 = g.sbo(vn * vn * LAYERS * 64);
    const bind = P.air.bind({ ...src2, acc: a0, vbase: vb });
    for (let i = 0; i < c.airBatches; i++)
      await sliced(g, vn, 8, (y, cnt) => {
        u[8] = (i + 0.5) / c.airBatches;
        u[9] = i ? 0 : 1;
        u[10] = 1 / c.airBatches;
        u[11] = y;
        W();
        go(g, P.air, bind, vn / 8, cnt / 8, LAYERS);
      });
    for (let i = 0; i < 8; i++) {
      u[8] = i === 7 ? 1 : 0;
      W();
      g.dispatch(P.fil, { U, acc: a0, dst: a1 }, Math.ceil(vn / 4), Math.ceil(vn / 4), LAYERS / 4);
      [a0, a1] = [a1, a0];
    }
    out.vol = { ...c.vol, base: vb, acc: a0 };
    await g.d.queue.onSubmittedWorkDone();
    a1.destroy();
  }
  return out;
}
