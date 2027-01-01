export const GLINT_WGSL = /* wgsl */ `
const RS_RHO = 1.15e8;   // facets per square metre counted at the reference cell of 10 cm2
const RS_GAIN = 8.0;
fn rs_h(x: u32) -> u32 { var v = x * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; return (v >> 22u) ^ v; }
fn rs_h2(c: vec2i, s: u32) -> u32 { let u = bitcast<vec2u>(c); return rs_h((u.x * 0x9E3779B1u) ^ ((u.y * 0x85EBCA6Bu) + s)); }
fn rs_b(h: u32, s: u32) -> f32 { return f32((h >> s) & 255u) / 255.0; }

// Orientation distribution of crystal facets, per steradian, integrating to one over the hemisphere.
// Most facets of fresh dendritic snow and surface hoar point every way, with a mild lean upward;
// a quarter are plates that settled flatter.
fn rs_D(mu: f32) -> f32 {
  let m = clamp(mu, 0.02, 1.0);
  let loose = (1.6 / TAU) * pow(m, 0.6);
  let a2 = 0.36; let d = m * m * (a2 - 1.0) + 1.0;
  return 0.75 * loose + 0.25 * a2 / (PI * d * d) * m;
}
// Reflectance of an ice facet (n = 1.31): the outer face plus light turned back inside the crystal.
fn rs_F(c: f32) -> f32 {
  let x = 1.0 - saturate(c); let x2 = x * x;
  let f = 0.018 + 0.982 * x2 * x2 * x;
  return f + 0.04 * (1.0 - f);
}

struct RsG { q: vec2f, ju: vec2f, jw: vec2f, ang: vec2f, is2: f32, reach: f32, lam: f32, mv: vec2f, ml: f32, halo: f32 };

// One level of the counting grid. cs: cell size in metres. lam: expected reflecting facets per cell and angular cell.
fn rs_level(G: RsG, cs: vec2f, lam: f32, seed: u32) -> f32 {
  if (lam < 2e-3) { return 0.0; }
  // where facets crowd, the draw levels off so a rich patch never fills every cell
  let lm = lam / (1.0 + lam * 1.6);
  let p1 = 1.0 - exp(-lm);
  let rest = max(lm / p1 - 1.0, 0.0);
  let g = G.q / cs;
  let c0 = floor(g - 0.5);
  var acc = 0.0;
  for (var k = 0; k < 4; k++) {
    let c = c0 + vec2f(f32(k & 1), f32(k >> 1));
    let h0 = rs_h2(vec2i(c), seed);
    let at = c + 0.2 + 0.6 * vec2f(rs_b(h0, 0u), rs_b(h0, 8u));
    let o = (g - at) * cs;
    var d = G.ju * o.x + G.jw * o.y;
    if (G.ml > 0.04) { d -= G.mv * clamp(dot(d, G.mv) / G.ml, -1.0, 1.0); }
    let r2 = dot(d, d) * G.is2;
    if (r2 > G.reach) { continue; }
    // facets of this cell whose normals lie near the half vector
    let a = G.ang + vec2f(rs_b(h0, 16u), rs_b(h0, 24u)) * 5.0;
    let ab = floor(a - 0.5);
    var cnt = 0.0;
    for (var j = 0; j < 4; j++) {
      let b = ab + vec2f(f32(j & 1), f32(j >> 1));
      let h1 = rs_h2(vec2i(b), h0);
      let u0 = f32(h1 >> 16u) / 65536.0;
      if (u0 > p1 * 1.15) { continue; }
      // the facet's own normal, and its smooth answer as the half vector passes
      let e = (a - b - 0.25 - 0.5 * vec2f(rs_b(h1, 0u), rs_b(h1, 8u))) / 0.75;
      let e2 = dot(e, e);
      if (e2 >= 1.0) { continue; }
      // eases in, holds, eases out
      let resp = 1.0 - smoothstep(0.3, 1.0, e2);
      let h2 = rs_h(h1 + 0x68E31DA4u);
      // gated binomial draw: at least one facet, then the expected rest
      let gate = saturate((p1 - u0) / (0.3 * p1) + 0.5);
      // facet areas follow a power law above the size that stands out of the lit surface
      let u2 = rs_b(h2, 8u);
      let sz = 0.7 * pow(1.0 - 0.8 * u2, -1.0);
      cnt += gate * (1.0 + rest * (0.3 + 1.4 * rs_b(h2, 0u))) * resp * sz;
    }
    if (cnt > 0.0) {
      let win = 1.0 - r2 / G.reach;
      // large facets spread a little wider in the lens
      let wide = 1.0 + G.halo * 0.5 * saturate((cnt - 1.3) * 0.6);
      acc += cnt * exp(-0.5 * r2 / wide) * saturate(win * 3.0);
    }
  }
  return acc;
}

fn rs_grid(G: RsG, fp: vec2f, ratio: f32, cpx: f32, rho: f32, seed: u32) -> f32 {
  let base = vec2f(0.001, 0.001 * ratio);
  let lv = max(log2(max(fp.x, fp.y / ratio * 1.15) * cpx / 0.001), 0.0);
  let l0 = floor(lv); let f = smoothstep(0.25, 0.75, lv - l0);
  let c0 = base * exp2(l0);
  // facets per cell: density times area, counted above the size that stands out of this footprint
  let a0 = c0.x * c0.y;
  let n0 = rho * a0 * pow(a0 / 1e-3, -rs_beta());
  let n1 = n0 * exp2(2.0 * (1.0 - rs_beta()));
  let s0 = u32(l0) * 7919u + seed;
  var s = 0.0;
  if (f < 1.0) { s = rs_level(G, c0, n0 * (1.0 - f) * G.lam, s0); }
  if (f > 0.0) { s += rs_level(G, c0 * 2.0, n1 * f * G.lam, s0 + 7919u); }
  return s;
}

// Step over the ground (world metres) for one texel step along ax in the depth buffer; w is 1 when usable.
fn rs_step(tq: vec2i, ax: vec2i, dim: vec2i, zr: f32, ws: vec3f) -> vec4f {
  let fd = vec2f(dim);
  let qa = clamp(tq + ax, vec2i(0), dim - 1); let qb = clamp(tq - ax, vec2i(0), dim - 1);
  let za = textureLoad(dofDepth, qa, 0); let zb = textureLoad(dofDepth, qb, 0);
  let na = f32(abs(qa.x - tq.x) + abs(qa.y - tq.y)); let nb = f32(abs(qb.x - tq.x) + abs(qb.y - tq.y));
  // raw depth runs linearly over a plane
  let ga = (za - zr) / max(na, 1.0); let gb = (zr - zb) / max(nb, 1.0);
  let lim = zr * 0.03;
  let oka = na > 0.0 && za > 0.0 && abs(ga) < lim;
  let okb = nb > 0.0 && zb > 0.0 && abs(gb) < lim;
  var g = 0.0;
  if (oka && okb) {
    let lo = min(abs(ga), abs(gb)); let hi = max(abs(ga), abs(gb));
    g = select(select(gb, ga, abs(ga) < abs(gb)), 0.5 * (ga + gb), hi < lo * 2.0 + zr * 0.0005);
  } else if (oka) { g = ga; } else if (okb) { g = gb; } else { return vec4f(0.0); }
  let q1 = vec2f(tq + ax);
  let w1 = worldFromDepth((q1 + 0.5) / fd, max(zr + g * f32(abs(ax.x) + abs(ax.y)), zr * 0.2));
  return vec4f((w1 - ws) / f32(abs(ax.x) + abs(ax.y)), 1.0);
}

// Returns glint radiance (rgb, in units of sunlit snow) and the share of facets exposed here (a).
fn rs_glints(p: vec2i, uv: vec2f, zr: f32, blur: f32, nt: vec4f, tq: vec2i, dim: vec2u) -> vec4f {
  let expo = rs_unpack(nt.z);
  if (expo <= 0.01) { return vec4f(0.0); }
  let sc = X.c.y / 1080.0;
  let bl = blur / sc;
  if (bl > 4.0) { return vec4f(0.0); }
  let S0 = ex_rsnow_data(0); let S1 = ex_rsnow_data(1);

  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let ray = (vec4f(ndc.x / frame.proj[0][0], ndc.y / frame.proj[1][1], -1.0, 0.0) * frame.view).xyz;
  let rl = length(ray); let rd = ray / rl;
  let z = linearDepth(zr);
  let pxw = z * 2.0 * X.c.w / frame.proj[1][1];
  let farK = 1.0 - smoothstep(rs_far() * 0.4, rs_far(), pxw * sc);
  if (farK <= 0.0) { return vec4f(0.0); }

  // the sampled point, exact under jitter
  let ws = worldFromDepth((vec2f(tq) + 0.5) / vec2f(dim), zr);
  let gn = octDecode(nt.xy);
  let v = -rd; let l = frame.sunDir.xyz;

  // lattice fixed in the world
  let fw = S1.xy; let rt = vec2f(-fw.y, fw.x);
  let M = frame.viewProjNJ;
  let cc = M * vec4f(ws, 1.0);
  var G: RsG;
  // how the ground moves under one output pixel, measured from the depth around this point,
  // so each glint keeps its round footprint on any slope
  let idim = vec2i(dim);
  let kk = vec2f(dim) * X.c.zw;   // texels per output pixel
  let sx = rs_step(tq, vec2i(3, 0), idim, zr, ws); let sy = rs_step(tq, vec2i(0, 3), idim, zr, ws);
  let graze = clamp(-rd.y, 0.025, 1.0);
  var dx = vec2f(dot(sx.xz, rt), dot(sx.xz, fw)) * kk.x;
  var dy = vec2f(dot(sy.xz, rt), dot(sy.xz, fw)) * kk.y;
  var det = dx.x * dy.y - dy.x * dx.y;
  let ly = length(dy);
  if (sx.w < 0.5 || sy.w < 0.5 || abs(det) < pxw * pxw * 0.3 || ly > pxw * 60.0 || length(dx) > pxw * 8.0) {
    let pn = normalize(mix(vec3f(0.0, 1.0, 0.0), gn, 0.6));
    let rx = vec3f(frame.view[0].x, frame.view[1].x, frame.view[2].x);
    let ry = -vec3f(frame.view[0].y, frame.view[1].y, frame.view[2].y);
    let vn = -max(dot(v, pn), 0.03);
    let ex_ = (rx + v * (dot(rx, pn) / vn)) * pxw; let ey_ = (ry + v * (dot(ry, pn) / vn)) * pxw;
    dx = vec2f(dot(ex_.xz, rt), dot(ex_.xz, fw)); dy = vec2f(dot(ey_.xz, rt), dot(ey_.xz, fw));
    det = dx.x * dy.y - dy.x * dx.y;
  }
  let idt = 1.0 / select(det, 1e-12, abs(det) < 1e-12);
  G.ju = vec2f(dy.y, -dx.y) * idt; G.jw = vec2f(-dy.x, dx.x) * idt;
  // carry the sampled point to the centre of this unjittered pixel
  let sp = (cc.xy / cc.w * vec2f(0.5, -0.5) + 0.5) * X.c.xy;
  let off = clamp(vec2f(p) + 0.5 - sp, vec2f(-2.0), vec2f(2.0));
  G.q = vec2f(dot(ws.xz, rt), dot(ws.xz, fw)) + dx * off.x + dy * off.y;
  let wp = ws;
  // footprint along each lattice axis, held near the level-ground estimate so the level runs smoothly
  let fm = vec2f(length(vec2f(dx.x, dy.x)), length(vec2f(dx.y, dy.y)));
  let f0 = vec2f(pxw, pxw / graze);
  let fp = clamp(mix(f0, fm, 0.4), f0 * 0.7, f0 * 1.5);

  let h = normalize(l + v);
  let ci = saturate(dot(v, h));
  let nS = normalize(mix(vec3f(0.0, 1.0, 0.0), gn, 0.6));
  let D = rs_D(dot(nS, h));
  // masking between facets at grazing light
  let mask = 0.45 + 0.55 * smoothstep(-0.02, 0.25, dot(nS, l));
  let life = rs_life();
  let binA = life * S1.w / 0.75;
  G.ang = vec2f(atan2(h.z, h.x), h.y) / binA;
  // chance that one facet's normal falls in one angular cell. Cells widened for a fast camera keep the same count.
  let b0 = 0.006 / 0.75;
  G.lam = D * mask * b0 * b0;

  // hoar gathers unevenly, in drifts drawn out along the wind
  let wq = vec2f(dot(wp.xz, vec2f(0.8, 0.6)), dot(wp.xz, vec2f(-0.6, 0.8)));
  let n1 = textureSampleLevel(noiseTex, repeatSmp, wq / vec2f(5.0, 4.0), 0.0).r;
  let n2 = textureSampleLevel(noiseTex, repeatSmp, wq / vec2f(1.6, 1.4) + 0.37, 0.0).g;
  let cl = smoothstep(0.42, 0.58, n1 * 0.5 + n2 * 0.55);
  let clus = mix(1.0, 0.15 + 2.2 * cl * cl, saturate(rs_patch()));

  let s0 = rs_size() * max(sc, 0.8);
  let sig = sqrt(s0 * s0 + 0.25 * blur * blur);
  G.is2 = 1.0 / (sig * sig);
  G.halo = rs_halo();
  G.reach = select(5.0, 7.5, G.halo > 0.0);
  var mv = vec2f(0.0);
  if (U.h.x > 0.5) { mv = staticVelocity(wp) * X.c.xy * U.d.x * 0.5; let m = length(mv); let cap = min(U.d.y, 1.5 * s0); if (m > cap) { mv *= cap / m; } }
  G.mv = mv; G.ml = dot(mv, mv);

  let rho = RS_RHO * rs_dens() * clus * expo * S0.x * farK;
  let cpx = max(rs_cell() * max(sc, 0.8), sig * 5.5);
  let s = rs_grid(G, fp, S1.z, cpx, rho, u32(S0.z) * 104729u);
  let keepE = (s0 * s0) / (sig * sig) / (1.0 + length(mv) / (1.5 * sig));
  let fade = 1.0 - smoothstep(1.8, 4.0, bl);
  let rad = 0.55 + 0.45 * rs_F(ci) / 0.13 * (0.6 + 0.8 * ci);
  let E = min(s * rad * keepE * fade * rs_glint() * RS_GAIN, 24.0);
  let tint = mix(vec3f(1.0), U.k.rgb / max(luma(U.k.rgb), 1e-3), 0.5);
  return vec4f(tint * E, saturate(expo * clus * 0.7) * farK);
}
`;
