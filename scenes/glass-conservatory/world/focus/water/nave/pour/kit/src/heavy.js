import { ADD, OVER, f, v3 } from './gpu.js';

export const HEAVY = {
  hSigma: 220,
  hKids: 6,
  hRad: 0.012,
  hSpread: 0.006,
  hLoose: 0.011,
  hBulk: 0.18,
  hLump: 0.25,
  hLumpS: 1.6,
  hSpray: 0.5,
  hSprayR: 0.035,
  hSprayA: 0.35,
  hBlur: 0.01,
  hGain: 1.3,
  hShade: 1.4,
  hForm: 1.2,
  hAmb: 0.45,
  hVar: 0.12,
  hOcc: 1.5,
  hCore: 1.5,
  hChurn: 0.6,
  hChurnR: 1.4,
  hGlint: 0.5,
  hMin: 0.55,
  hRes: 1.0,
  hSoft: 1.0,
  hOwn: 0.85,
  hTex: 0.35,
  hElong: 2.2,
  hMist: 0.25,
  hUp: 1.0,
  hDebug: 0,
  hWarm: 0.9,
  hSun: 1.0,
  hMax: 400000,
  hCut: 0.4,
  hBoil: 0.0,
  hBoilH: 1.0,
  hBoilN: 14000,
  hBoilA: 1.4,
  hEdge: 1.0,
  hRelief: 0.6,
  hCalm: 0.75,
  hErode: 1.0,
  hTaper: 0.3,
  hStretch: 1.1,
  hBoilR: 1.1,
  hCrest: 1.0,
  hCav: 0.3,
  hCon: 1.6,
  hPiv: 0.95,
  hTexS: 1.5,
  hStray: 1.0,
  hWet: 0.6,
  hSide: 0.5,
  hChute: 0.6,
  hKnee: 2.2,
  hChurnS: 1.0,
  hFill: 1.5,
  hFringe: 1.0,
  hFr: 0.7,
  hFrR: 0.0055,
  hFrA: 0.75,
  hFrL: 0.6,
  hFrIn: 0.08,
  hFrC: 0.8,
  hFrD: 0.6,
  hFrG: 0.95,
  hFrO: 0.028,
};
const KEYS = [
  'hSigma',
  'hRad',
  'hSpread',
  'hLoose',
  'hBulk',
  'hLump',
  'hLumpS',
  'hSpray',
  'hSprayR',
  'hSprayA',
  'hBlur',
  'hGain',
  'hShade',
  'hForm',
  'hAmb',
  'hVar',
  'hOcc',
  'hCore',
  'hChurn',
  'hChurnR',
  'hGlint',
  'hMin',
  'hSoft',
  'hOwn',
  'hTex',
  'hElong',
  'hMist',
  'hUp',
  'hDebug',
  'hWarm',
  'hSun',
  'hCut',
  'hBoil',
  'hBoilH',
  'hBoilA',
  'hEdge',
  'hRelief',
  'hCalm',
  'hErode',
  'hTaper',
  'hStretch',
  'hBoilR',
  'hCrest',
  'hCav',
  'hCon',
  'hPiv',
  'hTexS',
  'hStray',
  'hWet',
  'hSide',
  'hChute',
  'hKnee',
  'hChurnS',
  'hFill',
  'hFringe',
  'hFr',
  'hFrR',
  'hFrA',
  'hFrL',
  'hFrIn',
  'hFrC',
  'hFrD',
  'hFrG',
  'hFrO',
];

export function fallAxis(stats, G, lip) {
  const [cx, cy, cz] = stats.cdims,
    h = stats.cdx,
    A = stats.raw,
    NS = stats.NS;
  const N = 48,
    top = lip[1] + 0.3,
    rows = [];
  for (let r = 0; r < N; r++) {
    const y = ((r + 0.5) / N) * top;
    let w = 0,
      x = 0,
      z = 0,
      vy = 0,
      vx = 0,
      xx = 0,
      zz = 0;
    const j0 = Math.max(0, Math.floor((y - 0.03 - G.origin[1]) / h)),
      j1 = Math.min(cy - 1, Math.floor((y + 0.03 - G.origin[1]) / h));
    for (let k = 0; k < cz; k++)
      for (let j = j0; j <= j1; j++)
        for (let i = 0; i < cx; i++) {
          const px = G.origin[0] + (i + 0.5) * h,
            pz = G.origin[2] + (k + 0.5) * h;
          if (px < lip[0]) continue;
          const o = (i + cx * (j + cy * k)) * 8,
            m = A[o + 4] / NS,
            vw = A[o + 3];
          if (m < 0.02 || vw <= 0) continue;
          const u = A[o] / vw,
            v = A[o + 1] / vw;
          if (v > -0.3 && y < lip[1] - 0.15) continue;
          w += m;
          x += m * px;
          z += m * pz;
          xx += m * px * px;
          zz += m * pz * pz;
          vx += m * u;
          vy += m * v;
        }
    if (w > 0.5) {
      x /= w;
      z /= w;
      rows.push([
        x,
        z,
        Math.sqrt(Math.max(1e-4, xx / w - x * x + zz / w - z * z)) * 1.4,
        Math.max(0.8, -vy / w),
        vx / w,
        w,
      ]);
    } else rows.push(null);
  }
  const lo = Math.ceil((0.25 / top) * N);
  for (let r = lo; r >= 0; r--) if (rows[lo + 1]) rows[r] = rows[lo + 1].slice();
  let last = rows.find((q) => q) || [lip[0] + 0.3, lip[2], 0.1, 3, 1.5, 1];
  for (let r = 0; r < N; r++) {
    if (!rows[r]) rows[r] = last.slice();
    last = rows[r];
  }
  for (let it = 0; it < 3; it++) {
    const c = rows.map((q) => q.slice());
    for (let r = 1; r < N - 1; r++)
      for (let k = 0; k < 5; k++) rows[r][k] = (c[r - 1][k] + 2 * c[r][k] + c[r + 1][k]) / 4;
  }
  const out = new Float32Array(N * 8);
  let t = 0;
  const dy = top / N;
  for (let r = N - 1; r >= 0; r--) {
    const q = rows[r];
    out.set([q[0], q[1], Math.min(Math.max(q[2], 0.05), 0.3), t, q[4], -q[3], 0, 0], r * 8);
    t += dy / q[3];
  }
  const rl = Math.min(N - 1, Math.max(0, Math.floor((lip[1] + 0.05) / dy))),
    t0 = out[rl * 8 + 3];
  for (let r = 0; r < N; r++) out[r * 8 + 3] -= t0;
  return { data: out, N, top, rows };
}

const HEAD = /* wgsl */ `
struct HU { k: array<vec4f, 16>, n: vec4f };
@group(0) @binding(12) var<uniform> H: HU;
${KEYS.map((k, i) => `fn ${k}() -> f32 { return H.k[${i >> 2}][${i & 3}]; }`).join('\n')}
fn huv(p: vec3f) -> vec3f { return (p - HORG) / HSIZE; }
fn hidx(c: vec3i) -> i32 { return c.x + HDIMS.x * (c.y + HDIMS.y * c.z); }
fn hAer(a: f32) -> f32 { return mix(hMin(), 1.0, saturate(a * 1.3)); }
fn hSig(a: f32) -> f32 { let q = hAer(a); return hSigma() * q * q; }

fn hcon(c: vec3f) -> vec3f { let l = max(lum(c), 1e-3); let o = c * clamp(pow(l / hPiv(), hCon() - 1.0), 0.45, 2.0);
  let l2 = max(lum(o), 1e-3); let k = hKnee(); if (l2 > k) { return o * (k + (l2 - k) / (1.0 + (l2 - k) / k)) / l2; } return o; }
fn mnoise(m: vec3f, s: f32, off: f32, lod: f32) -> vec4f {
  var sy = s;
  if (LOOP > 0.0) { let L = LOOP * 3.0 / hElong(); sy = max(round(s * L), 1.0) / L; }
  return textureSampleLevel(noiseT, rep, vec3f(m.x * s, m.y * sy, m.z * s) + off, lod);
}
`;

const AXIS = /* wgsl */ `
struct Ax { c: vec2f, r: f32, t: f32, v: vec3f };
fn axisAt(y: f32) -> Ax {
  let q = clamp(y / ATOP * f32(AN) - 0.5, 0.0, f32(AN) - 1.001); let i = u32(q); let u = q - f32(i);
  let a = mix(AX[i * 2u], AX[i * 2u + 2u], u); let b = mix(AX[i * 2u + 1u], AX[i * 2u + 3u], u);
  return Ax(a.xy, a.z, a.w, b.xyz);
}
struct Mv { p: vec3f, out: vec3f, fall: f32, age: f32, lump: f32, mat: vec3f, rad: f32 };

fn moveP(p: vec3f, v: vec3f, a: f32) -> Mv {
  var m: Mv; m.p = p; m.out = vec3f(0, 1, 0); m.fall = 0.0; m.age = 0.0; m.lump = 0.0; m.rad = 0.0;
  m.mat = p * 1.0 + vec3f(0.0, now() * 0.6, 0.0);
  let ax = axisAt(p.y);
  let ad = normalize(ax.v);
  var o3 = vec3f(p.x - ax.c.x, 0.0, p.z - ax.c.y); o3 -= ad * dot(o3, ad);
  let d = o3.xz; let dl = length(o3);
  let down = smoothstep(0.4, 1.6, -v.y);
  let near = 1.0 - smoothstep(ax.r * 1.8, ax.r * 3.0, dl);
  m.fall = smoothstep(LIP.x - 0.12, LIP.x + 0.08, p.x) * smoothstep(0.02, 0.25, p.y - POOLY) * (1.0 - smoothstep(LIP.y + 0.2, LIP.y + 0.3, p.y)) * near * mix(0.4, 1.0, down);
  m.age = ax.t;
  let dir = o3 / max(dl, 1e-3);
  m.out = normalize(dir + vec3f(0, 0.05, 0));
  m.rad = dl / ax.r;
  let te = (now() - ax.t) * 3.0;
  let mc = vec3f(d.x, te / hElong(), d.y);
  let s = 1.8 / hLumpS();
  let n1 = mnoise(mc, s, 0.0, 0.5);
  let n2 = mnoise(mc, s * 2.3, 0.37, 0.0);
  m.lump = clamp((n1.x - 0.5) * 3.2 + (n1.z - 0.5) * 1.6 + (n2.z - 0.5) * 1.4 + (n2.y - 0.5) * 1.2, -1.5, 1.8);
  m.mat = mc;
  if (p.x < LIP.x - 0.02 && p.y > LIP.y - 0.3) { m.mat = vec3f(p.y, (p.x - now() * 2.0) / hElong() * 1.5, p.z); }
  if (hFringe() > 0.5) { m.p = bulkAt(p, v); return m; }
  if (m.fall > 0.0) {
    let grow = 0.6 + 0.4 * smoothstep(0.0, 0.2, ax.t);
    let taper = hTaper() * smoothstep(0.05, 0.4, ax.t);
    let lp = select(m.lump * 0.6, m.lump, m.lump > 0.0);
    let k = (hBulk() + taper + hLump() * lp) * grow * mix(0.5, 1.0, saturate(a * 1.5));
    let push = min(dl, ax.r * 1.6) * k * m.fall;
    m.p = p + dir * push;
  }
  return m;
}
fn keepP(p: vec3f, v: vec3f) -> f32 {
  let lift = p.y - POOLY;
  if (hDebug() > 0.5) { return step(0.0, lift); }
  var k = smoothstep(-0.02, 0.04, lift);
  k *= smoothstep(0.0, 0.1, openDist(p.xz) + max(lift - 0.2, 0.0) * 2.0);
  let rc = length(p.xz - LAND);
  k *= max(smoothstep(0.15, 0.3, lift), 1.0 - smoothstep(hCut() * 0.6, hCut(), rc));
  k *= smoothstep(0.0, 0.08, p.x - ORIG.x);
  return k * mix(hChurn(), 1.0, smoothstep(0.1, 0.3, lift));
}
`;

const MOVE =
  HEAD +
  /* wgsl */ `
@group(0) @binding(13) var<storage, read> PT: array<vec4f>;
@group(0) @binding(14) var<storage, read_write> CNT: array<atomic<u32>>;
@group(0) @binding(15) var<storage, read> AX: array<vec4f>;
@group(0) @binding(16) var<storage, read_write> MV: array<vec4f>;
` +
  AXIS +
  /* wgsl */ `
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u32(H.n.x)) { return; }
  let A = PT[g.x * 2u]; let B = PT[g.x * 2u + 1u];
  let k = keepP(A.xyz, B.xyz);
  if (k < 0.02) { MV[g.x * 4u] = vec4f(A.xyz, 0.0); return; }
  let m = moveP(A.xyz, B.xyz, A.w);
  MV[g.x * 4u] = vec4f(m.p, k);
  MV[g.x * 4u + 1u] = vec4f(m.out, m.fall);
  MV[g.x * 4u + 2u] = vec4f(m.age, m.lump, m.rad, m.mat.y);
  MV[g.x * 4u + 3u] = vec4f(m.mat.x, m.mat.z, 0.0, 0.0);
  let q = (m.p - HORG) / HDX - 0.5; let i = vec3i(floor(q)); let u = fract(q);
  let wt = 1024.0 * k / HFULL;
  for (var c = 0; c < 8; c++) {
    let o = vec3i(c & 1, (c >> 1) & 1, c >> 2); let w = mix(1.0 - u, u, vec3f(o));
    let cc = i + o; if (any(cc < vec3i(0)) || any(cc >= HDIMS)) { continue; }
    let val = w.x * w.y * w.z * wt;
    atomicAdd(&CNT[hidx(cc) * 2], u32(val));
    atomicAdd(&CNT[hidx(cc) * 2 + 1], u32(val * hAer(A.w)));
  }
}`;

const RES =
  HEAD +
  /* wgsl */ `
@group(0) @binding(13) var<storage, read> CNT: array<u32>;
@group(0) @binding(14) var oD: texture_storage_3d<rgba16float, write>;
fn cn(c: vec3i) -> vec2f {
  let i = hidx(clamp(c, vec3i(0), HDIMS - 1)) * 2; return vec2f(f32(CNT[i]), f32(CNT[i + 1])) / 1024.0;
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let c = vec3i(g); if (any(c >= HDIMS)) { return; }
  let a = cn(c);
  let s = a * 2.0 + cn(c + vec3i(1, 0, 0)) + cn(c - vec3i(1, 0, 0)) + cn(c + vec3i(0, 1, 0)) + cn(c - vec3i(0, 1, 0)) + cn(c + vec3i(0, 0, 1)) + cn(c - vec3i(0, 0, 1));
  let d = s / 8.0;
  let aer = d.y / max(d.x, 1e-4);
  textureStore(oD, c, vec4f(d.x, hSigma() * aer * aer * d.x, aer, 0.0));
}`;

const LIGHT =
  HEAD +
  /* wgsl */ `
@group(0) @binding(13) var dT: texture_3d<f32>;
@group(0) @binding(14) var oL: texture_storage_3d<rgba16float, write>;
@group(0) @binding(15) var oG: texture_storage_3d<rgba16float, write>;
fn D(p: vec3f) -> vec4f {
  let uv = huv(p); if (any(uv < vec3f(0.0)) || any(uv > vec3f(1.0))) { return vec4f(0.0); }
  return textureSampleLevel(dT, clp, uv, 0.0);
}
fn march(p: vec3f, d: vec3f, n: i32) -> f32 {
  var t = 0.0; var st = HDX * 0.8; var tau = 0.0;
  for (var i = 0; i < n; i++) { tau += D(p + d * (t + st * 0.5)).y * st; t += st; st *= 1.35; }
  return tau;
}
fn grad(p: vec3f, e: f32) -> vec3f {
  let k = vec2f(1.0, -1.0);
  return -(k.xyy * D(p + k.xyy * e).x + k.yyx * D(p + k.yyx * e).x + k.yxy * D(p + k.yxy * e).x + k.xxx * D(p + k.xxx * e).x);
}
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) g: vec3u) {
  let c = vec3i(g); if (any(c >= HDIMS)) { return; }
  let p = HORG + (vec3f(c) + 0.5) * HDX;
  let d0 = textureLoad(dT, c, 0);
  var occ = d0.x;
  if (occ < 0.002) {
    for (var i = 0; i < 6; i++) {
      var o = vec3f(0.0); o[i >> 1] = select(-2.5, 2.5, (i & 1) == 0) * HDX; occ = max(occ, D(p + o).x);
    }
  }
  if (occ < 0.002) { textureStore(oL, c, vec4f(0.0)); textureStore(oG, c, vec4f(0.0)); return; }
  let rd = normalize(p - F.cam.xyz);
  let ts = march(p, SUN, 8);
  var tv = 0.0; if (hFringe() < 0.5 || HCHEAP < 0.5) { tv = march(p, -rd, 8); }
  let q = 0.7071;
  let up = march(p, vec3f(0, 1, 0), 6);
  let sk = vec4f(march(p, vec3f(q, q, 0), 5), march(p, vec3f(-q, q, 0), 5), march(p, vec3f(0, q, q), 5), march(p, vec3f(0, q, -q), 5));
  let t1 = normalize(cross(SUN, vec3f(0, 0, 1))); let t2 = cross(SUN, t1);
  var side = vec4f(ts); var bk = ts;
  if (HCHEAP < 0.5) {
    side = vec4f(march(p, t1, 5), march(p, -t1, 5), march(p, t2, 5), march(p, -t2, 5)); bk = march(p, -SUN, 5);
  }
  let gr = grad(p, HDX * 1.2) + grad(p, HDX * 2.5) * 0.7;
  let gl = length(gr);
  let n = gr / max(gl, 0.12);
  let vis = mix(1.0, light(p).w, step(0.001, light(p).z));
  let sh = hShade();
  wAt(0.5);
  let tk = wSkyDepth(up, sk); let tb = wBodyDepth(side, bk);
  let phys = wScatterEx(max(d0.z, 0.6), 1.0, rd, n, ts * sh, tk * sh, tb * sh, bk * sh, wWidth(side) * sh, vis, ENVB);
  let nn = n / max(length(n), 1e-3);
  let conf = saturate(gl * 4.0);
  let lam = mix(0.65, saturate(dot(nn, SUN) * 0.75 + 0.4), saturate(conf * hForm()));
  let trans = 0.5 * exp(-ts * sh * 0.35) + 0.5 / (1.0 + ts * sh * 0.15);
  let sky = 1.0 / (1.0 + tk * sh * 0.3);
  let cav = saturate((D(p + nn * 0.04).x + D(p + nn * 0.08).x * 0.5) * 1.5);
  let ao = 1.0 - saturate(hCav()) * cav;
  let own = (SUNC * WSUN * hSun() * 0.62 * trans * mix(1.0, lam, saturate(hForm() * 0.8)) * mix(0.25, 1.0, vis) + SKYC * WSKY * hAmb() * (0.45 + 0.75 * sky) * (0.85 + 0.25 * nn.y * conf)) * ao;
  let col = mix(phys * hSun(), own, hOwn());
  textureStore(oL, c, vec4f(col, max(d0.x, 0.004)));
  textureStore(oG, c, vec4f(n, tv));
}`;

const EMIT =
  HEAD +
  /* wgsl */ `
@group(0) @binding(13) var<storage, read> PT: array<vec4f>;
@group(0) @binding(14) var<storage, read> MV: array<vec4f>;
@group(0) @binding(15) var dT: texture_3d<f32>;
@group(0) @binding(16) var lT2: texture_3d<f32>;
@group(0) @binding(17) var gT2: texture_3d<f32>;
@group(0) @binding(18) var<storage, read_write> OUT: array<vec4f>;
@group(0) @binding(19) var<storage, read_write> ARGS: array<atomic<u32>, 4>;
@group(0) @binding(20) var depthT: texture_depth_2d;
fn emit(p: vec3f, r: f32, v: vec3f, tau: f32, c: vec3f, w: f32) {
  let o = atomicAdd(&ARGS[1], 1u);
  if (o >= HMAX) { return; }
  OUT[o * 3u] = vec4f(p, r); OUT[o * 3u + 1u] = vec4f(v, tau); OUT[o * 3u + 2u] = vec4f(c, w);
}
fn lit(p: vec3f) -> vec4f { return textureSampleLevel(lT2, clp, huv(p), 0.0); }
fn gat(p: vec3f) -> vec4f { return textureSampleLevel(gT2, clp, huv(p), 0.0); }
fn detail(m: vec3f) -> f32 { let a = mnoise(m, 3.2 / hTexS(), 0.0, 0.3) - 0.5; return a.z * 1.8 + a.x * 1.4; }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u32(H.n.x)) { return; }
  let M0 = MV[g.x * 4u]; if (M0.w < 0.02) { return; }
  let A = PT[g.x * 2u]; let B = PT[g.x * 2u + 1u]; let M1 = MV[g.x * 4u + 1u]; let M2 = MV[g.x * 4u + 2u];
  let M3 = MV[g.x * 4u + 3u];
  let p = M0.xyz; let v = B.xyz; let keep = M0.w;
  let s = toScreen(p);
  if (s.x < -0.05 || s.y < -0.05 || s.x > 1.05 || s.y > 1.05 || s.z < 0.05) { return; }
  let sz = hostZ(textureLoad(depthT, vec2i(clamp(s.xy, vec2f(0.0), vec2f(0.999)) * F.res.xy), 0));
  if (s.z > sz + 0.03) { return; }
  let id = bitcast<u32>(B.w);
  let h = hash3(vec3u(id, 5u, 1u)); let h2 = hash3(vec3u(id, 9u, 2u));
  let G0 = gat(p); let L0 = lit(p);
  let dn = textureSampleLevel(dT, clp, huv(p), 0.0).x;
  let fall = M1.w; let age = M2.x; let lump = M2.y;
  let lift = p.y - POOLY;
  let churn = 1.0 - smoothstep(0.08, 0.3, lift);
  let vol = SPACING * SPACING * SPACING;
  var area = vol * hSig(A.w) * keep;
  let tv0 = G0.w * hOcc();
  let skin = 1.0 - smoothstep(0.25, 0.75, dn);
  let sp = length(v); let fd = v / max(sp, 1e-3);
  var nrm = G0.xyz; let nl = length(nrm);
  nrm = normalize(mix(M1.xyz, nrm / max(nl, 1e-3), saturate(nl * 2.0) * 0.7) + vec3f(0, 1e-3, 0));
  let tint = mix(vec3f(1.0), vec3f(1.06, 1.0, 0.86), hWarm());
  let base = L0.rgb * hGain() * tint;
  if (hDebug() > 0.5) {
    emit(A.xyz, SPACING * 0.7, vec3f(0.0), SPACING * SPACING * 4.0, mix(vec3f(0.1, 0.3, 0.9), vec3f(1.0), saturate(A.w)) * (0.5 + 0.5 * saturate(-v.y / 5.0)), 0.5);
    return;
  }
  if (hFringe() > 0.5) {
    let ax = fax(A.y);
    let vd = normalize(F.cam.xyz - p);
    let off = A.xz - ax.xy; let rr = length(off) / ax.z;
    let outd = normalize(vec3f(off.x, 0.05, off.y) + 1e-4);
    let colm = smoothstep(1.5, 2.8, -v.y) * (1.0 - smoothstep(1.3, 1.8, rr)) * smoothstep(0.05, 0.2, lift) * smoothstep(LIP.x - 0.05, LIP.x + 0.1, A.x);
    let tint2 = mix(vec3f(1.0), vec3f(1.05, 1.0, 0.9), hWarm());
    let L1 = lit(p + outd * 0.02);
    let lc = select(L0.rgb, L1.rgb, L1.w > 0.003) * hGain() * hFrG() * tint2;
    if (colm > 0.5) {
      let silh = 1.0 - smoothstep(0.1, 0.6, abs(dot(outd, vd)));
      let outer = smoothstep(0.55, 1.0, rr) * (1.0 - smoothstep(0.5, 0.9, dn) * 0.7);
      let mc2 = mcoord(A.xyz, ax);
      if (HCHEAP > 0.5 && h2.y > hFr() * outer * mix(hFrIn(), 1.0, silh) * HGAIN) { return; }
      let cl = clumpAt(mc2);
      let W = whiteAt(A.xyz, ax, A.w);
      let gate = smoothstep(0.15, 0.45, W + 0.05) * smoothstep(0.1, 1.0, cl) * smoothstep(0.1, 0.3, dn);
      let pr = hFr() * outer * mix(hFrIn(), 1.0, silh) * gate * HGAIN;
      if (h2.y > pr) { return; }
      let grow2 = smoothstep(0.0, 0.25, ax.w);
      let grp = normalize(outd + (h2 - 0.5) * 0.8);
      let len = hFrO() * (0.3 + 1.2 * h.z) * (0.4 + 0.8 * grow2);
      let lam = 0.7 + 0.5 * saturate(dot(outd, SUN) * 0.7 + 0.5);
      let nS = 6u;
      for (var i = 0u; i < nS; i++) {
        let r3 = hash3(vec3u(id, i, 51u));
        let u = (f32(i) + r3.x * 0.6) / f32(nS);
        let q = p + grp * len * (0.1 + u * u) - fd * (0.02 + len * 2.5) * u * hFrL() + (r3 - 0.5) * (0.008 + 0.012 * u_tuft()) * (0.5 + u * 1.5);
        let rad2 = hFrR() * mix(1.5, 0.5, u) * (0.6 + 0.8 * r3.y);
        var c = lc * lam * (0.85 + 0.3 * r3.z);
        if (r3.z > 0.95) { c += SUNC * 0.6; }
        emit(q, rad2, (v + grp * 0.8) * (0.6 + 1.4 * h.y) * hFrL(), rad2 * rad2 * 5.0 * hFrA() * (1.1 - 0.8 * u) * keep, c, 0.0);
      }
      if (h.x < 0.5 * hFrD()) {
        let q = p + grp * (len * 1.2 + 0.02 * h2.z) - fd * 0.03 * h2.x;
        let rad2 = hFrR() * (0.5 + 0.5 * h2.x);
        emit(q, rad2, v * 0.8, rad2 * rad2 * 4.0 * hFrA() * keep, lc * lam * 1.1, 0.0);
      }
      return;
    }
    let rc = length(A.xz - LAND);
    let nearC = (1.0 - smoothstep(0.3, 0.5, rc)) * (1.0 - smoothstep(0.3, 0.45, lift)) * smoothstep(0.0, 0.05, lift);
    if (nearC <= 0.0 || h2.y > 0.5 * hFrC() * nearC * HGAIN) { return; }
    let loose2 = 1.0 - smoothstep(0.2, 0.7, dn);
    for (var i = 0u; i < 3u; i++) {
      let r3 = hash3(vec3u(id, i, 71u)); let r4 = hash3(vec3u(id, i, 73u));
      let q = p + (r3 - 0.5) * (0.015 + 0.03 * loose2);
      let rad2 = 0.0045 * (1.0 + 1.5 * r4.x) * mix(1.6, 0.8, loose2);
      let c = lc * (0.8 + 0.4 * r4.y);
      emit(q, rad2, v * 1.2, rad2 * rad2 * 2.5 / 0.75 * 0.8 * hFrA() * keep * nearC * mix(0.5, 1.0, loose2), c, 0.2);
    }
    return;
  }
  if (tv0 > 6.0) {
    if (h.x < 0.34) { emit(p, hRad() * 2.4, v, area * 3.0, hcon(base), 0.0); }
    return;
  }
  let mc = vec3f(M3.x, M2.w, M3.y);
  let d0 = detail(mc);
  let tx2 = mnoise(mc, 7.0 / hTexS(), 0.3, 0.3) - 0.5;
  let inchute = (1.0 - smoothstep(LIP.x - 0.15, LIP.x, A.x)) * step(LIP.y - 0.3, A.y) * hChute();
  let tw = max(fall, inchute);
  let tex = (d0 + tx2.z * 1.0) * tw;
  let e = 0.014 * hTexS();
  let sm = vec3f(SUN.x, -dot(SUN, fd) / hElong(), SUN.z);
  let slope = clamp((d0 - detail(mc + sm * e)) * 3.0, -1.5, 1.5) * tw;
  let vd = normalize(F.cam.xyz - p);
  let facing = saturate(dot(M1.xyz, vd));
  let rim = mix(1.0, 1.0 - hCalm(), smoothstep(0.35, 0.9, facing) * fall);
  let crest = smoothstep(0.5, 1.4, lump + slope * 0.8) * hCrest();
  let side = mix(1.0, 0.62 + 0.6 * saturate(dot(M1.xyz, SUN) * 0.8 + 0.55), hSide() * fall * smoothstep(0.2, 0.8, M2.z));
  let sn = normalize(mix(M1.xyz, nrm, 0.35) + vec3f(0, 1e-3, 0));
  let hv = normalize(SUN + vd);
  let wet = (pow(saturate(dot(sn, hv)), 18.0) * 0.9 + pow(saturate(dot(nrm, hv)), 40.0) * 0.6) * hWet() * saturate(0.6 + lump + tex) * max(fall, inchute);
  let vary = side * (1.0 + hVar() * (h.y - 0.5) * 1.2 + hTex() * (tex * 0.4 + lump * 0.12) * rim + hRelief() * slope * 0.22 * mix(0.6, 1.2, rim) + crest * 0.18);
  let grow = smoothstep(0.0, 0.3, age);
  let stray = 1.0 - smoothstep(0.04, 0.2, dn);
  let mf = textureSampleLevel(flowT, clp, cuv(A.xyz), 0.0).w;
  let usual = smoothstep(0.006, 0.06, mf);
  let heart = smoothstep(0.12, 0.35, mf) * (1.0 - smoothstep(0.7, 1.2, M2.z)) * fall;
  area *= mix(1.0, mix(0.1, 1.0, usual), hEdge() * max(stray, 0.8 * (1.0 - smoothstep(0.2, 0.45, dn))) * (1.0 - churn));
  let outside = smoothstep(1.3, 2.2, M2.z) * step(LIP.x, A.x) * (1.0 - churn) * (1.0 - smoothstep(LIP.y, LIP.y + 0.2, A.y));
  area *= mix(1.0, 0.2, outside * hEdge() * (1.0 - smoothstep(0.2, 0.5, dn)));
  area *= mix(1.0, smoothstep(0.03, 0.16, dn), hStray() * (1.0 - churn) * step(LIP.x, A.x) * (1.0 - heart));
  area *= mix(1.0, 1.0 - smoothstep(1.25, 1.9, M2.z) * (1.0 - smoothstep(0.35, 0.7, dn)), hStray() * (1.0 - churn) * step(LIP.x + 0.05, A.x) * step(A.y, LIP.y));
  if (area < 1e-7) { return; }
  let loose = skin * mix(0.35, 1.0, fall) * (0.4 + 0.6 * grow) + churn * 0.4;
  let spread = hSpread() + hLoose() * loose * (0.6 + 0.8 * h2.x);
  let nk = select(HK, max(HK / 2u, 1u), skin < 0.15 && churn < 0.5);
  let edgeK = skin * (1.0 - heart);
  let rad = hRad() * mix(1.6, 0.9, edgeK) * mix(1.0, hChurnR(), churn) * mix(1.0, 1.3, stray);
  area *= mix(hCore(), mix(1.0, 0.6, fall), edgeK) * clamp(1.0 + tex * hErode() * 1.4 * edgeK, 0.15, 2.2) * mix(1.0, 0.6, stray * (1.0 - heart)) * (1.0 + hFill() * heart * skin);
  let t1 = normalize(cross(fd, vec3f(0.31, 0.2, 0.93))); let t2 = cross(fd, t1);
  let relief = hForm() * 0.3;
  for (var i = 0u; i < nk; i++) {
    let r3 = hash3(vec3u(id, i, 21u)); let r4 = hash3(vec3u(id, i, 33u));
    let o3 = (r3 + r4 - 1.0);
    var off = (t1 * o3.x + t2 * o3.y) * spread + fd * o3.z * spread * 2.2;
    off += nrm * spread * 0.5 * skin * r4.x;
    let q = p + off;
    let Lq = lit(q + nrm * 0.01);
    var c = select(base, Lq.rgb * hGain() * tint, Lq.w > 0.003);
    c = hcon(c * max(vary, 0.3) * (0.94 + 0.12 * r4.y) * (1.0 + 0.12 * heart));
    let rr = rad * (0.6 + 0.8 * r4.z);
    c += SUNC * wet * (0.5 + r4.x) * 0.5;
    if (r3.z > 0.993) { c += SUNC * hGlint() * 0.5; }
    emit(q, rr, v * (1.0 + hStretch() * skin * (r4.x * 1.2 - 0.2)), area / f32(nk), c, relief);
  }
  let shed = hSpray() * edgeK * fall * (1.0 - stray) * smoothstep(0.0, 0.1, age) * saturate(0.25 + lump + tex);
  if (h2.y < shed) {
    let grp = normalize(nrm + (h2 - 0.5) * 0.7);
    let len = hSprayR() * (0.4 + 1.2 * h.z) * (0.5 + grow);
    for (var i = 0u; i < 8u; i++) {
      let r3 = hash3(vec3u(id, i, 51u)); let r4 = hash3(vec3u(id, i, 57u));
      let u = (f32(i) + r3.x) / 8.0;
      let reach = len * u;
      let q = p + grp * reach - fd * len * u * (0.8 + 1.0 * r3.y) + (r4 - 0.5) * (0.01 + len * u * 0.6);
      let Lq = lit(q);
      let c = hcon(select(base, Lq.rgb * hGain() * tint, Lq.w > 0.003) * (0.92 + 0.2 * r4.x));
      let rr = hRad() * mix(0.9, 0.4, u) * (0.6 + 0.8 * r3.z);
      emit(q, rr, v * (1.0 + 0.8 * r4.y), rr * rr * 1.8 * hSprayA() * (1.1 - u), c, 0.1);
    }
  }
  if (h.z < 0.15 * hMist() && skin > 0.3) {
    let q = p + nrm * 0.02;
    let rr = 0.045;
    emit(q, rr, v, rr * rr * 0.25 * keep, hcon(base), 0.0);
  }
}`;

const BOILF = /* wgsl */ `
struct Bo { p: vec3f, v: vec3f, a: f32, r: f32, u: f32, str: f32, n: vec3f, k: f32 };
fn tsc(s: f32) -> f32 { if (LOOP > 0.0) { return max(round(s * LOOP), 1.0) / LOOP; } return s; }
fn mounds(xz: vec2f) -> f32 {
  let d = xz - LAND; let r = length(d); let dir = d / (r + 0.02);
  let q = vec3f(dir * 0.35, r * 2.2 - now() * tsc(1.3));
  let a = textureSampleLevel(noiseT, rep, q, 0.5) - 0.5;
  let b = textureSampleLevel(noiseT, rep, vec3f(xz * 3.0, now() * tsc(0.9)), 0.5) - 0.5;
  return clamp(a.x * 2.0 + a.z * 1.6 + b.z * 1.4 + b.y * 1.0, -1.2, 1.2);
}
fn boilH(xz: vec2f) -> vec2f {
  let m = pool2(LAND + (xz - LAND) / hBoilR()).w;
  let k = mounds(xz);
  return vec2f(m * max(0.085 + 0.05 * k, 0.03) * hBoilH() * (0.6 + 0.4 * m), k);
}
fn boilAt(i: u32) -> Bo {
  var o: Bo; o.a = 0.0;
  let hb = hash3(vec3u(i, 3u, 91u));
  var per = 0.35 + 0.35 * hb.x; var ncyc = 100000u;
  if (LOOP > 0.0) { ncyc = u32(max(round(LOOP / per), 1.0)); per = LOOP / f32(ncyc); }
  let tt = now() / per + hb.y * 7.0; let cyc = u32(floor(tt)) % ncyc;
  let h = hash3(vec3u(i, cyc, 5u)); let h2 = hash3(vec3u(i, cyc, 6u));
  let S = SR[u32(h.x * f32(NSRC)) % NSRC];
  let c0 = LAND + (S.xy - LAND) * hBoilR() + (h.yz - 0.5) * 0.03;
  let d = c0 - LAND; let od = d / (length(d) + 0.05);
  let u = fract(tt);
  let sp = 0.25 + 0.35 * h2.x;
  let xz = c0 + od * sp * (u - 0.3) * per;
  let H0 = boilH(xz);
  let e = 0.02;
  let hx = boilH(xz + vec2f(e, 0)).x; let hz = boilH(xz + vec2f(0, e)).x;
  let m = pool2(LAND + (xz - LAND) / hBoilR()).w;
  let hop = select(0.0, sin(u * 3.1416) * 0.04 * (h2.z - 0.8) * 5.0 * m * hBoilH(), h2.z > 0.8);
  let y = max(H0.x, 0.0) * (0.55 + 0.5 * h2.y) + hop;
  o.p = vec3f(xz.x, POOLY + y, xz.y);
  o.v = vec3f(od.x * sp, 0.0, od.y * sp) * 3.0;
  o.n = normalize(vec3f((H0.x - hx) / e, 1.0, (H0.x - hz) / e));
  let cov = smoothstep(0.1, 0.65, m) * saturate(0.9 + H0.y * 0.5);
  o.a = smoothstep(0.0, 0.2, u) * (1.0 - smoothstep(0.7, 1.0, u)) * cov;
  o.r = (0.014 + 0.016 * hb.z) * mix(1.5, 1.0, m);
  o.u = u; o.str = m; o.k = H0.y;
  return o;
}
`;
const BOILD =
  HEAD +
  /* wgsl */ `
@group(0) @binding(13) var<storage, read> SR: array<vec4f>;
@group(0) @binding(14) var<storage, read_write> CNT: array<atomic<u32>>;
` +
  BOILF +
  /* wgsl */ `
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= NBOIL || hBoil() <= 0.0 || hDebug() > 0.5) { return; }
  let b = boilAt(g.x); if (b.a <= 0.0) { return; }
  let cc = vec3i(floor((b.p - HORG) / HDX));
  if (any(cc < vec3i(0)) || any(cc >= HDIMS)) { return; }
  let val = u32(1024.0 * 0.08 * b.a * hBoilA() * hBoil());
  atomicAdd(&CNT[hidx(cc) * 2], val); atomicAdd(&CNT[hidx(cc) * 2 + 1], val);
}`;
const BOIL =
  HEAD +
  /* wgsl */ `
@group(0) @binding(13) var<storage, read> SR: array<vec4f>;
@group(0) @binding(14) var<storage, read_write> OUT: array<vec4f>;
@group(0) @binding(15) var<storage, read_write> ARGS: array<atomic<u32>, 4>;
@group(0) @binding(16) var lT2: texture_3d<f32>;
` +
  BOILF +
  /* wgsl */ `
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= NBOIL || hBoil() <= 0.0 || hDebug() > 0.5) { return; }
  let b = boilAt(g.x); if (b.a <= 0.0) { return; }
  let h = hash3(vec3u(g.x, 7u, 8u));
  let lam = saturate(dot(b.n, SUN) * 1.1 - 0.25);
  let occ = saturate(0.55 + b.k * 0.9);
  let tint = mix(vec3f(1.0), vec3f(1.06, 1.0, 0.86), hWarm());
  var c = SUNC * WSUN * hSun() * 0.5 * (0.15 + 0.85 * lam) * (0.5 + 0.5 * occ) + SKYC * WSKY * hAmb() * (0.5 + 0.6 * occ);
  let L = textureSampleLevel(lT2, clp, huv(b.p), 0.0);
  if (L.w > 0.003) { c = mix(c, L.rgb * (0.8 + 0.3 * lam), 0.35); }
  c = hcon(c * hGain() * tint * (0.94 + 0.12 * h.x));
  let o = atomicAdd(&ARGS[1], 1u);
  if (o >= HMAX) { return; }
  OUT[o * 3u] = vec4f(b.p, b.r); OUT[o * 3u + 1u] = vec4f(b.v, b.r * b.r * 0.9 * b.a * hBoilA() * hBoil());
  OUT[o * 3u + 2u] = vec4f(c, 0.15);
}`;

export function boilSources(stats, PN, porg, psize, n = 512) {
  const cell = psize / PN,
    cdf = [],
    idx = [];
  let tot = 0;
  for (let q = 0; q < PN * PN; q++) {
    const c = stats.mean[q * 4 + 1];
    if (c > 0.08) {
      tot += c + 0.15;
      cdf.push(tot);
      idx.push(q);
    }
  }
  const out = new Float32Array(n * 4);
  if (!idx.length) return { data: out, count: 0 };
  let s = 11;
  const R = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < n; i++) {
    const r = R() * tot;
    let a = 0,
      b = cdf.length - 1;
    while (a < b) {
      const c = (a + b) >> 1;
      if (cdf[c] < r) a = c + 1;
      else b = c;
    }
    const q = idx[a];
    out.set(
      [porg[0] + ((q % PN) + R()) * cell, porg[1] + (((q / PN) | 0) + R()) * cell, stats.mean[q * 4 + 1], 0],
      i * 4,
    );
  }
  return { data: out, count: n };
}

const SORTC =
  HEAD +
  /* wgsl */ `
@group(0) @binding(13) var<storage, read> GR: array<vec4f>;
@group(0) @binding(14) var<storage, read_write> BK: array<atomic<u32>>;
@group(0) @binding(15) var<storage, read> ARGS: array<u32, 4>;
fn bucket(p: vec3f) -> u32 {
  let z = (dot(p - F.cam.xyz, F.fwd.xyz) - H.n.w) / 1.6 + 0.5; return u32(clamp((1.0 - z) * f32(NB), 0.0, f32(NB - 1u)));
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= min(ARGS[1], HMAX)) { return; }
  atomicAdd(&BK[bucket(GR[g.x * 3u].xyz)], 1u);
}`;
const SORTS = /* wgsl */ `
@group(0) @binding(0) var<storage, read_write> BK: array<u32>;
@group(0) @binding(1) var<storage, read_write> ARGS: array<u32, 4>;
var<workgroup> tmp: array<u32, 256>;
@compute @workgroup_size(256) fn main(@builtin(local_invocation_index) i: u32) {
  let per = NB / 256u; var s = 0u;
  for (var k = 0u; k < per; k++) { s += BK[i * per + k]; }
  tmp[i] = s; workgroupBarrier();
  for (var d = 1u; d < 256u; d <<= 1u) {
    var a = 0u; if (i >= d) { a = tmp[i - d]; }
    workgroupBarrier(); tmp[i] += a; workgroupBarrier();
  }
  var run = tmp[i] - s;
  for (var k = 0u; k < per; k++) { let c = BK[i * per + k]; BK[i * per + k] = run; run += c; }
  if (i == 0u) { ARGS[1] = min(ARGS[1], HMAX); }
}`;
const SORTW = SORTC.replace(
  '@compute',
  '@group(0) @binding(16) var<storage, read_write> IDX: array<u32>;\n@compute',
).replace('atomicAdd(&BK[bucket(GR[g.x * 3u].xyz)], 1u);', 'IDX[atomicAdd(&BK[bucket(GR[g.x * 3u].xyz)], 1u)] = g.x;');

const DRAW =
  HEAD +
  /* wgsl */ `
@group(0) @binding(13) var<storage, read> GR: array<vec4f>;
@group(0) @binding(14) var depthT: texture_depth_2d;
@group(0) @binding(15) var<storage, read> IDX: array<u32>;
struct SO {
  @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) @interpolate(flat) c: vec4f, @location(2) @interpolate(flat) e: vec4f, @location(3) @interpolate(flat) l: vec2f
};
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SO {
  var o: SO;
  let j = IDX[ii];
  let A = GR[j * 3u]; let B = GR[j * 3u + 1u]; let C = GR[j * 3u + 2u];
  let toC = A.xyz - F.cam.xyz; let dist = length(toC); let vd = toC / dist; let z = dot(toC, F.fwd.xyz);
  let px = 2.0 * z * F.right.w / H.n.z;
  let r = max(A.w, px * 1.1);
  let tv = B.xyz - vd * dot(B.xyz, vd); let tl = length(tv);
  let ax = select(F.up.xyz, tv / max(tl, 1e-5), tl > 1e-3);
  let sd = normalize(cross(vd, ax));
  let hl = r + tl * hBlur() * 0.5;
  var cs = array<vec2f, 4>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(1, 1));
  let q = cs[vi];
  o.pos = F.vp * vec4f(A.xyz + sd * q.x * r + ax * q.y * hl, 1.0);
  let tau = min(B.w / (1.0472 * r * hl), 6.0);
  o.q = q; o.c = C; o.e = vec4f(z, tau, dist - H.n.w, max(r, 0.01));
  o.l = vec2f(dot(SUN, sd), dot(SUN, ax));
  return o;
}
struct AO { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fs(i: SO) -> AO {
  let r2 = dot(i.q, i.q); if (r2 > 1.0) { discard; }
  let k = (1.0 - r2) * (1.0 - r2);
  let uv = i.pos.xy / H.n.yz;
  let sz = hostZ(textureLoad(depthT, vec2i(uv * F.res.xy), 0));
  let a = 1.0 - exp(-k * i.e.y * saturate((sz - i.e.x) / i.e.w + 0.5));
  let c = i.c.rgb * (1.0 + i.c.w * dot(i.q, i.l));
  var o: AO; o.a = vec4f(c * a, a); o.b = vec4f(i.e.z * a, a, 0.0, a);
  return o;
}`;

export async function makeHeavy(g, { C, COMMON, parts, base, width, height, G, O, axis, lip, land, boil, loop = 0 }) {
  const sp = parts.spacing,
    hdx = O.hCell || 0.02;
  const size = G.dims.map((d) => d * G.dx);
  const org = [G.origin[0] - 0.04, -0.06, G.origin[2] - 0.06];
  const ext = [size[0] + 0.1, G.origin[1] + size[1] + 0.08, size[2] + 0.12];
  const dims = ext.map((e) => Math.ceil(e / hdx));
  const hMax =
    O.hFringe > 0.5 && !(O.hDebug > 0.5)
      ? Math.min(O.hMax, Math.max(40000, Math.ceil(parts.max * (parts.gain || 1) * 0.5)) + (O.hBoil > 0 ? O.hBoilN : 0))
      : O.hMax;
  const K = `const SPACING = ${f(sp)}; const HDX = ${f(hdx)}; const HDIMS = vec3i(${dims.join(',')}); const HORG = ${v3(org)}; const HSIZE = ${v3(dims.map((d) => d * hdx))};
const HCHEAP = ${f(O.hCheap ? 1 : 0)}; const HGAIN = ${f(parts.gain || 1)}; const LOOP = ${f(loop)}; const HFULL = ${f((hdx / sp) ** 3)}; const NB = 1024u; const NBOIL = ${boil.count ? O.hBoilN : 0}u; const NSRC = ${Math.max(1, boil.count)}u; const HK = ${O.hKids}u; const HMAX = ${hMax}u; const AN = ${axis.N}; const ATOP = ${f(axis.top)}; const LIP = ${v3(lip)}; const LAND = vec2f(${f(land[0])}, ${f(land[1])});\n`;
  const pre = C + COMMON + K,
    B = 'ussvvva-v-cvu';
  const [cM, cR, cL, cE, pD, s1, s2, s3, cB, cBD] = await Promise.all([
    g.compute('hmove', pre + MOVE, B + 'rwrw'),
    g.compute('hres', pre + RES, B + 'rH'),
    g.compute('hlight', pre + LIGHT, B + 'vHH'),
    g.compute('hemit', pre + EMIT, B + 'rrvvvwwd'),
    g.render(
      'hdraw',
      pre + DRAW,
      B + 'rdr',
      [
        { format: 'rgba16float', blend: OVER },
        { format: 'rg16float', blend: OVER },
      ],
      { topo: 'triangle-strip' },
    ),
    g.compute('hs1', pre + SORTC, B + 'rwr'),
    g.compute('hs2', K + SORTS, 'ww'),
    g.compute('hs3', pre + SORTW, B + 'rwrw'),
    g.compute('hboil', pre + BOIL, B + 'rwwv'),
    g.compute('hboild', pre + BOILD, B + 'rw'),
  ]);
  const nc = dims[0] * dims[1] * dims[2];
  const cnt = g.buf(nc * 8),
    mv = g.buf(parts.max * 64),
    axb = g.buf(axis.data),
    out = g.buf(hMax * 48);
  const args = g.buf(16, GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT),
    U = g.uni(272),
    u = new Float32Array(68);
  const dT = g.stex3(dims, 'rgba16float'),
    lT = g.stex3(dims, 'rgba16float'),
    gT = g.stex3(dims, 'rgba16float');
  let W, Hh, A, Bt;
  const bb = [...base, U];
  const bM = cM.bind([...bb, parts.buffer, cnt, axb, mv]),
    bR = cR.bind([...bb, cnt, dT]),
    bL = cL.bind([...bb, dT, lT, gT]);
  const bk = g.buf(4096),
    idx = g.buf(hMax * 4);
  const b1 = s1.bind([...bb, out, bk, args]),
    b2 = s2.bind([bk, args]),
    b3 = s3.bind([...bb, out, bk, args, idx]);
  const srcb = g.buf(boil.data),
    bB = cB.bind([...bb, srcb, out, args, lT]),
    bBD = cBD.bind([...bb, srcb, cnt]);
  let cache = null;
  const api = {
    light: lT,
    dens: dT,
    resize(w, h) {
      g.free([A, Bt]);
      W = Math.max(1, Math.round(w * O.hRes));
      Hh = Math.max(1, Math.round(h * O.hRes));
      A = api.A = g.tex([W, Hh]);
      Bt = api.B = g.tex([W, Hh], 'rg16float');
    },
    async count() {
      return new Uint32Array(await g.read(args))[1];
    },
    render(e, { count, depthView, zref }) {
      if (!cache || cache.d !== depthView)
        cache = {
          d: depthView,
          e: cE.bind([...bb, parts.buffer, mv, dT, lT, gT, out, args, depthView]),
          r: pD.bind([...bb, out, depthView, idx]),
        };
      KEYS.forEach((k, i) => {
        u[i] = O[k];
      });
      u.set([count || 0, W, Hh, zref], 64);
      g.dev.queue.writeBuffer(U, 0, u);
      g.dev.queue.writeBuffer(args, 0, new Uint32Array([4, 0, 0, 0]));
      e.clearBuffer(cnt);
      e.clearBuffer(bk);
      const cp = g.cpass(e);
      if (count) g.dispatch(cp, cM, bM, count / 64);
      if (boil.count && O.hBoilN && O.hBoil > 0) g.dispatch(cp, cBD, bBD, O.hBoilN / 64);
      g.dispatch(cp, cR, bR, dims[0] / 4, dims[1] / 4, dims[2] / 4);
      g.dispatch(cp, cL, bL, dims[0] / 4, dims[1] / 4, dims[2] / 4);
      if (count) g.dispatch(cp, cE, cache.e, count / 64);
      if (boil.count && O.hBoilN && O.hBoil > 0) g.dispatch(cp, cB, bB, O.hBoilN / 64);
      const ng = Math.min(hMax, (count || 0) * (O.hKids + 9) + O.hBoilN) / 64 + 1;
      g.dispatch(cp, s1, b1, ng);
      g.dispatch(cp, s2, b2, 1);
      g.dispatch(cp, s3, b3, ng);
      cp.end();
      const p = g.pass(e, [A, Bt]);
      p.setPipeline(pD.p);
      p.setBindGroup(0, cache.r);
      p.drawIndirect(args, 0);
      p.end();
    },
  };
  api.resize(width, height);
  return api;
}
