import { D, F, ROOF, FASCIA, ATLAS, MAPS, OCT, TAN } from './maps.js';
import { WEATHER, TUNE2, TUNE_W, tuneTexels, weatherCode } from './weather.js';

export const knobs = [1, 1, 1, 0];
const TUNE = {
  cMicro: 0.5,
  cMicroW: 0.62,
  cGain: 0.96,
  cTop: 1.3,
  gIn: 0.8,
  gRefl: 0.6,
  gRed: 0.7,
  gLens: 0.6,
  aoSun: 1.0,
  aoBase: 0.95,
  ...(WEATHER ? TUNE2 : {}),
};
const MAP = (n) => (WEATHER && (n === 'col' || n === 'rel') ? `data/${n}2.webp` : `data/${n}.webp`);
const f = (v) => (+v).toFixed(5);
const NAMES = Object.keys(MAPS);
const KIND = { wall: 0, ped: 0, top: 1, deck: 1, house: 2, fascia: 3, roof: 4, glass: 5, flag: 5, pen: 5 };
const SLOPE = 1.5;

const SOLVE = /* wgsl */ `
struct Rg { r: vec4f, m: vec4f, k: vec4f };
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(2) var<storage, read> R: array<Rg>;
@group(0) @binding(3) var<storage, read> sun: vec4f;
const PI = 3.14159265;
var<private> G: Rg;
fn H(p: vec2i) -> f32 {
  let o = vec2i(G.r.xy); let s = vec2i(G.r.zw);
  var q = p - o;
  if (G.m.w < 1.5) { q.x = ((q.x % s.x) + s.x) % s.x; } else { q.x = clamp(q.x, 0, s.x - 1); }
  q.y = clamp(q.y, 0, s.y - 1);
  return (textureLoad(src, o + q, 0).g * 2.0 - 1.0) * G.m.z;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy); let fp = vec2f(p) + 0.5;
  if (p.x >= ${ATLAS.w} || p.y >= ${ATLAS.h}) { return; }
  var found = false;
  for (var i = 0; i < ${NAMES.length}; i++) {
    let r = R[i].r;
    if (fp.x >= r.x && fp.y >= r.y && fp.x < r.x + r.z && fp.y < r.y + r.w) { G = R[i]; found = true; break; }
  }
  if (!found) { textureStore(dst, p, vec4f(0.5, 0.5, 0.8, 1.0)); return; }
  let t = textureLoad(src, p, 0);
  let h = H(p);
  let sl = -vec2f((H(p + vec2i(1, 0)) - H(p - vec2i(1, 0))) / (2.0 * G.m.x), (H(p + vec2i(0, 1)) - H(p - vec2i(0, 1))) / (2.0 * G.m.y)) * G.k.z;
  let uv = (fp - G.r.xy) / G.r.zw;
  let kind = i32(G.m.w);
  var vis = 1.0;
  if (kind < 5) {
    var a = (uv.x - 0.5) * 2.0 * PI;
    if (kind >= 2) { a = G.k.x + floor(uv.x * 8.0) * PI / 4.0; }
    let rad = vec3f(sin(a), 0.0, cos(a)); let T = vec3f(cos(a), 0.0, -sin(a));
    var B = vec3f(0.0, -1.0, 0.0); var N = rad;
    if (kind == 1) { B = -rad; N = vec3f(0.0, 1.0, 0.0); }
    if (kind == 4) { B = normalize(rad * ${f((ROOF.Re - ROOF.neckR) * OCT)} - vec3f(0.0, ${f(ROOF.yN - D.eaveY)}, 0.0)); N = cross(B, T); }
    let L = sun.xyz; let nl = dot(L, N);
    if (nl > 0.02) {
      let lq = vec2f(dot(L, T), dot(L, B)); let ll = max(length(lq), 1e-3); let dir = lq / ll; let rise = nl / ll;
      var occ = 0.0; var d = G.m.x;
      for (var i = 0; i < 10; i++) {
        let o = vec2i(round(dir * d / G.m.xy));
        occ = max(occ, (H(p + o) - h) * G.k.w - d * rise);
        d *= 1.35;
      }
      vis = 1.0 - smoothstep(0.0, G.m.z * 0.15, occ);
    }
  }
  let e = clamp(sl / ${f(SLOPE)}, vec2f(-1.0), vec2f(1.0)) * 0.5 + 0.5;
  textureStore(dst, p, vec4f(e, t.r, select(vis, t.b, kind == 5)));
}`;

const DETAIL = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var dst: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = i32(textureDimensions(src).x); let p = vec2i(id.xy); let l = i32(id.z);
  let t = textureLoad(src, p, l, 0);
  var ch = 1; if (l == 2) { ch = 2; }
  let dx = textureLoad(src, (p + vec2i(1, 0)) % n, l, 0)[ch] - textureLoad(src, (p + vec2i(n - 1, 0)) % n, l, 0)[ch];
  let dy = textureLoad(src, (p + vec2i(0, 1)) % n, l, 0)[ch] - textureLoad(src, (p + vec2i(0, n - 1)) % n, l, 0)[ch];
  let g = select(2.5, 6.0, l == 2);
  let e = clamp(-vec2f(dx, dy) * g, vec2f(-1.0), vec2f(1.0)) * 0.5 + 0.5;
  textureStore(dst, p, l, vec4f(e, t.r, select(t.b, t.g, l == 2)));
}`;

export async function load(env) {
  const mine = env.panels.filter((P) => P.tower);
  const [col, rel, ...det] = await Promise.all(['col', 'rel', 'd0', 'd1', 'd2'].map((n) => env.image(MAP(n))));
  const [solve, detail] = await Promise.all([env.compute(SOLVE), env.compute(DETAIL)]);
  const a = env.array({ width: ATLAS.w, height: ATLAS.h, format: 'rgba8unorm-srgb', data: [col] });
  const b = env.array({ width: ATLAS.w, height: ATLAS.h, storage: true });
  const ds = det[0].width;
  const dsrc = env.array({ width: ds, height: ds, data: det, mips: false });
  const c = env.array({ width: ds, height: ds, layers: det.length, storage: true });
  env.dispatch(detail, [dsrc.createView(), c.createView({ mipLevelCount: 1 })], ds / 8, ds / 8, det.length);
  env.mips(c);
  dsrc.destroy();
  const T0 = mine.length ? mine[0].tower : { upRot: F.upRot, galRot: F.galRot };
  const gain = {
    wall: [1.0, 1.0],
    top: [1.0, 1.0],
    ped: [1.5, 2],
    house: [1.5, 2],
    fascia: [1.5, 2],
    deck: [1.5, 2],
    roof: [0.8, 0.8],
    glass: [4, 0],
    flag: [1, 0],
    pen: [1, 0],
  };
  if (WEATHER) {
    gain.ped = [2.5, 2];
    gain.house = [2.5, 2];
    gain.fascia = [2, 2];
    gain.wall = [1.6, 1.5];
    gain.roof = [1.2, 1];
  }
  const rg = new Float32Array(NAMES.length * 12);
  NAMES.forEach((n, i) => {
    const m = MAPS[n],
      g = gain[n];
    rg.set(
      [
        m.x,
        m.y,
        m.w,
        m.h,
        m.mw / m.w,
        m.mh / m.h,
        m.hr,
        KIND[n],
        n === 'fascia' ? T0.galRot : T0.upRot,
        m.r0 || 0,
        g[0],
        g[1],
      ],
      i * 12,
    );
  });
  const rb = env.buffer(rg),
    sb = env.buffer(new Float32Array(4));
  const P0 = mine[0];
  let last = null;
  const run = (dir) => {
    if (last && Math.hypot(dir[0] - last[0], dir[1] - last[1], dir[2] - last[2]) < 1e-3) return;
    last = [dir[0], dir[1], dir[2]];
    const d = P0 ? [P0.U, P0.V, P0.N].map((ax) => ax[0] * dir[0] + ax[1] * dir[1] + ax[2] * dir[2]) : [0.4, 0.6, 0.7];
    env.dev.queue.writeBuffer(sb, 0, new Float32Array([...d, 0]));
    const src = env.array({ width: ATLAS.w, height: ATLAS.h, data: [rel], mips: false });
    env.dispatch(solve, [src.createView(), b.createView({ mipLevelCount: 1 }), rb, sb], ATLAS.w / 8, ATLAS.h / 8);
    env.mips(b);
    src.destroy();
  };
  run(env.sunNow || env.sun || [0.4, 0.6, 0.7]);
  const tune = (o) => {
    if (WEATHER)
      env.dev.queue.writeTexture(
        { texture: a, origin: [3072, 1920, 0] },
        tuneTexels({ ...TUNE, ...(env.options || {}), ...o }),
        { bytesPerRow: TUNE_W * 4 },
        [TUNE_W, 1],
      );
  };
  tune({});
  col.close();
  det.forEach((t) => t.close());
  for (const P of mine) {
    const t = P.tower,
      s = (t.shared && t.shared.sect) || [0, 0, 1, 0, 3, 0, 2, 2];
    const pk = (i) => s[i] + 4 * s[i + 1] + 16 * s[i + 2] + 64 * s[i + 3];
    env.setPanel(P.id, [t.cls, t.sw, t.sc, t.upRot, t.galRot, pk(0), pk(4), t.doorFace]);
  }
  const wd = (env.layout && env.layout.wind && env.layout.wind.dir) || [0.8, -0.6],
    wl = Math.hypot(wd[0], wd[1]) || 1;
  return {
    a,
    b,
    c,
    data: [wd[0] / wl, wd[1] / wl, 0, 0],
    setSun: run,
    dispose() {
      rel.close();
      rb.destroy();
      sb.destroy();
    },
  };
}

const rect = (n) => {
  const m = MAPS[n];
  return `const tower_${n} = vec4f(${f(m.x / ATLAS.w)}, ${f(m.y / ATLAS.h)}, ${f(m.w / ATLAS.w)}, ${f(m.h / ATLAS.h)});\nconst tower_${n}M = vec2f(${f(m.mw)}, ${f(m.mh)});`;
};
const COMMON =
  NAMES.map(rect).join('\n') +
  `
const towerTexel = vec2f(${f(1 / ATLAS.w)}, ${f(1 / ATLAS.h)});
fn towerUV(r: vec4f, uv: vec2f, dx: vec2f, dy: vec2f) -> vec2f {
  let fp = max(length(dx * r.zw / towerTexel), length(dy * r.zw / towerTexel));
  let pad = min(towerTexel / r.zw * clamp(fp, 0.5, 16.0), vec2f(0.5));
  return r.xy + clamp(uv, pad, 1.0 - pad) * r.zw;
}
fn towerLim(r: vec4f, d: vec2f) -> vec2f {
  let g = d * r.zw; let l = length(g / towerTexel); return g * min(1.0, 24.0 / max(l, 1e-6));
}
fn towerSl(t: vec4f) -> vec2f { return (t.xy * 2.0 - 1.0) * ${f(SLOPE)}; }
`;

export const wgsl = (res, env) => {
  const K = { ...TUNE, ...(env.options || {}) },
    T = (n) => f(K[n]);
  return (
    COMMON +
    /* wgsl */ `
fn towerTakes(mat: u32) -> bool { return gPid != 0u && towerP(0u).x > 0.5; }

var<private> towerPos: vec3f; var<private> towerDx: vec3f; var<private> towerDy: vec3f;
var<private> towerQ: vec2f; var<private> towerQx: vec2f; var<private> towerQy: vec2f;
var<private> towerT: vec3f; var<private> towerBt: vec3f; var<private> towerR: vec4f; var<private> towerM: vec2f;

fn towerOct(a: f32, rot: f32) -> vec2f {
  let q = (a - rot) / (BPI / 4.0); let k = floor(q + 0.5); return vec2f(((k % 8.0) + 8.0) % 8.0, k);
}
fn towerRound(r: vec4f, m: vec2f, a: f32, y: f32, polar: bool) {
  towerR = r; towerM = m;
  let r2 = max(dot(towerPos.xz, towerPos.xz), 1e-4); let k = m.x / (2.0 * BPI);
  towerT = vec3f(cos(a), 0.0, -sin(a));
  towerBt = select(vec3f(0.0, -1.0, 0.0), -vec3f(sin(a), 0.0, cos(a)), polar);
  towerQ = vec2f((a / (2.0 * BPI) + 0.5) * m.x, y);
  towerQx = vec2f((towerPos.z * towerDx.x - towerPos.x * towerDx.z) / r2 * k, dot(towerDx, towerBt));
  towerQy = vec2f((towerPos.z * towerDy.x - towerPos.x * towerDy.z) / r2 * k, dot(towerDy, towerBt));
}
fn towerFlat(r: vec4f, m: vec2f, T: vec3f, B: vec3f, q: vec2f) {
  towerR = r; towerM = m; towerT = T; towerBt = B; towerQ = q;
  towerQx = vec2f(dot(towerDx, T), dot(towerDx, B)); towerQy = vec2f(dot(towerDy, T), dot(towerDy, B));
}
fn towerCell(r: vec4f, m: vec2f, o: vec2f, rot: f32, B: vec3f, y: f32) {
  let am = rot + o.y * BPI / 4.0; let T = vec3f(cos(am), 0.0, -sin(am)); let w = m.x / 8.0;
  towerFlat(r, m, T, B, vec2f((o.x + 0.5) * w + clamp(dot(towerPos, T), -w * 0.5 + 0.004, w * 0.5 - 0.004), y));
}
fn towerDet(l: i32, size: f32, wrap: bool) -> vec4f {
  var k = vec2f(1.0 / size); if (wrap) { k.x = max(round(towerM.x / size), 1.0) / towerM.x; }
  return textureSampleGrad(towerC, xRep, towerQ * k, l, towerQx * k, towerQy * k);
}
fn towerCov(mask: f32, cover: f32, soft: f32, far: f32) -> f32 {
  let t = 1.0 - cover; return mix(smoothstep(t - soft, t + soft, mask), cover, far) * smoothstep(0.0, 0.05, cover);
}
fn towerBump(s: vec2f) -> vec3f {
  let v = clamp(s, vec2f(-1.2), vec2f(1.2)); return normalize(gN + xFromPanel(towerT * v.x + towerBt * v.y));
}

fn towerSector(k: f32) -> i32 {
  let i = i32(k + 0.5) & 7; let P = towerP(1u);
  let v = i32(select(P.y, P.z, i >= 4) + 0.5);
  return (v >> u32((i & 3) * 2)) & 3;
}
fn towerTint(s: i32) -> vec3f {
  switch s {
    case 0: { return vec3f(0.2, 1.0, 1.08); }
    case 1: { return vec3f(0.08, 0.75, 0.35); }
    case 2: { return vec3f(1.0, 0.02, 0.04); }
    default: { return vec3f(0.0); }
  }
}

const towerLB = ${f(D.lanBot)}; const towerLT = ${f(D.lanTop)}; const towerLA0 = ${f(D.lanA0)}; const towerLA1 = ${f(D.lanA1)};
fn towerCyl(o: vec3f, d: vec3f, r: f32, far: bool) -> f32 {
  let a = max(dot(d.xz, d.xz), 1e-6); let b = dot(o.xz, d.xz); let c = dot(o.xz, o.xz) - r * r; let q = b * b - a * c;
  if (q < 0.0) { return -1.0; }
  return (-b + select(-1.0, 1.0, far) * sqrt(q)) / a;
}
fn towerBeyond(o: vec3f, d: vec3f, rot: f32, dayIn: vec3f, soft: f32) -> vec3f {
  let hgt = towerLT - towerLB;
  let tf = towerCyl(o, d, (towerLA0 + towerLA1) * 0.5, true);
  let hp = o + d * tf;
  let fk = (atan2(hp.x, hp.z) - rot) / (BPI / 4.0); let fi = floor(fk + 0.5); let kk = ((fi % 8.0) + 8.0) % 8.0;
  let ft = (hp.y - towerLB) / hgt; let fu = abs(fk - fi) * 2.0;
  let open = bss(-0.02, 0.08 + soft, ft) * (1.0 - bss(0.9 - soft, 1.02, ft)) * (1.0 - bss(0.9 - soft, 1.0, fu));
  let fr = bH3(vec2f(kk, 4.0), 0.7);
  let sx = (fk - fi) - (fr.x - 0.5) * 0.5;
  let scr = (1.0 - bss(0.12, 0.3 + soft, abs(sx))) * (0.45 + 0.55 * exp(-(ft - 0.45) * (ft - 0.45) * 3.0));
  let outside = hEnv(gW, xFromPanel(normalize(vec3f(d.x, max(d.y, 0.05), d.z))), 0.3);
  let shell = select(vec3f(0.035, 0.04, 0.045), vec3f(0.07, 0.075, 0.08), ft < 0.0) * dayIn;
  var c = mix(shell, outside * mix(towerTint(towerSector(kk)), vec3f(0.6, 0.9, 1.0), 0.4) * mix(0.025, 0.12, scr) * (0.5 + 1.0 * fr.y), open);
  let ts = towerCyl(o, d, 0.42, false);
  if (ts > 0.0) {
    let sp = o + d * ts; let sa = (atan2(sp.x, sp.z) - rot) / (BPI / 4.0); let si = floor(sa + 0.5);
    let sk = ((si % 8.0) + 8.0) % 8.0;
    let sec = towerSector(sk); let st = (sp.y - towerLB) / hgt; let su = abs(sa - si);
    let inside = bss(0.05, 0.1 + soft, st) * (1.0 - bss(0.9 - soft, 0.95, st));
    if (sec == 1 || sec == 2) {
      c = mix(c, c * towerTint(sec) * 1.5 + towerTint(sec) * dayIn * 0.01, inside * (1.0 - bss(0.3, 0.34 + soft, su)));
    }
    c *= 1.0 - 0.6 * inside * (1.0 - bss(0.0, 0.02 + soft * 0.3, abs(su - 0.36))) * step(0.5, f32(sec));
  }
  return c;
}

${WEATHER ? weatherCode() : ''}
fn towerGlaze(o: vec2f, rot: f32, film: vec3f, sl: vec2f) -> BS {
  var s = bS(vec3f(0.0), 0.1);
  let sec = towerSector(o.x);
  let T = towerT; let u = dot(towerPos, T);
  let hgt = towerLT - towerLB; let t = clamp((towerPos.y - towerLB) / hgt, 0.0, 1.0);
  let r = bH3(vec2f(o.x, 31.0), 0.2);
  let rd = -xToPanel(gV); let tL = xToPanel(hSunDir()); let tN = xToPanel(gN);
  let E = hSunE(); let L = hSunDir();
  var sky = vec3f(0.0); var amb = vec3f(0.0);
  for (var ai = 0; ai < 2; ai++) {
    let av = hAmb(gW + gN * 0.3, select(gN, vec3f(0.0, 1.0, 0.0), ai == 0));
    if (ai == 0) { sky = av; } else { amb = av; }
  }
  let dayIn = sky * 0.5 + E * max(L.y, 0.0) * 0.06;
  let soft = 0.03 + gPx * 3.0;
  let lr = 0.16; let lh = hgt * 0.36; let ly = towerLB + hgt * 0.5;
  let tl = towerCyl(towerPos, rd, lr, false);
  let lp = towerPos + rd * max(tl, 0.0);
  let v = (lp.y - ly) / lh;
  let ln = normalize(vec3f(lp.x, 0.0, lp.z) + vec3f(1e-5, 0.0, 0.0));
  let side = dot(ln, vec3f(-rd.z, 0.0, rd.x) / max(length(rd.xz), 1e-3));
  let bulge = 1.0 - 0.22 * v * v;
  let aa = 0.04 + gPx / lr;
  let inGlass = select(0.0, 1.0 - bss(bulge - aa, bulge, abs(side)), tl > 0.0) * (1.0 - bss(1.0 - aa * 0.5, 1.0 + aa * 0.5, abs(v)));
  let facing = sqrt(max(1.0 - side * side / (bulge * bulge), 0.0));
  let keep = bKeep(0.024, gPx);
  let ph = fract(v * 4.5 + 0.5 + (1.0 - facing) * 0.25 * v);
  let saw = (ph - 0.5) * keep;
  let tilt = v * 1.1 + saw * 0.8 * sign(v + 1e-3);
  let pn = normalize(ln + vec3f(0.0, tilt, 0.0));
  let lat = ln + rd * dot(ln, -rd);
  let bd = normalize(vec3f(rd.x - lat.x * 1.8, rd.y - v * 0.7 - saw * 0.4, rd.z - lat.z * 1.8));
  let thru = inGlass > 0.5;
  let beyond = towerBeyond(select(towerPos, lp, thru), select(rd, bd, thru), rot, dayIn, select(soft, soft + 0.1, thru));
  var inside = beyond;
  if (tl > 0.0) {
    let tir = bss(0.4, 0.65, abs(v));
    let refl = reflect(rd, pn);
    let band = mix(0.5, bss(0.05, 0.45, ph) * (1.0 - bss(0.6, 0.95, ph)), keep);
    let env = hEnv(gW, xFromPanel(normalize(vec3f(refl.x, abs(refl.y) * 0.5 + 0.05, refl.z))), 0.2);
    let lit = max(dot(pn, tL), 0.0);
    let glassT = vec3f(0.75, 1.0, 0.95);
    var lens = mix(beyond * 1.8, env * 0.045 * (0.3 + 1.4 * band), tir) * glassT;
    let colm = exp(-side * side * 9.0);
    lens += (dayIn * 0.07 + E * lit * 0.015) * (0.45 + 1.1 * band) * glassT * (0.15 + 1.3 * colm);
    let hl = exp(-(side - 0.45) * (side - 0.45) * 120.0);
    lens += env * 0.08 * hl * (0.4 + 0.6 * band);
    lens += E * pow(max(dot(refl, tL), 0.0), 60.0) * 0.5 * keep;
    lens *= mix(1.0, 0.6 + 0.4 * bss(0.0, 0.12, ph), keep);
    lens += dayIn * 0.12 * exp(-v * v * 40.0) * colm * glassT;
    lens *= 0.35 + 0.65 * facing;
    lens *= ${T('gLens')};
    let az = atan2(lp.x, lp.z) * 2.0 / BPI + v * 0.25;
    let bar = bPulse(fract(az), 0.0, 0.04, max(gPx * 5.0, 0.02));
    let brass = vec3f(0.5, 0.36, 0.16) * (dayIn * 0.2 + E * max(dot(ln, tL), 0.0) * 0.04) * (0.3 + 0.7 * facing);
    lens = mix(lens, brass, bar);
    let cap = bPulse(abs(v), 1.0, 1.14, aa) * (1.0 - bss(0.8 - aa, 0.8, abs(side)));
    let post = step(v, -1.1) * (1.0 - bss(0.3 - aa, 0.3, abs(side)));
    inside = mix(inside, vec3f(0.03) * dayIn * (0.4 + 0.6 * (1.0 - abs(side) * 3.0)), post);
    inside = mix(inside, brass, cap);
    inside = mix(inside, lens, inGlass);
  }
  let ip = towerPos + rd * (0.12 / max(dot(rd, -tN), 0.2));
  let iu = dot(ip, T); let px0 = (r.x - 0.5) * 0.5;
  inside *= 1.0 - 0.5 * bPulse(iu, px0 - 0.012, px0 + 0.012, max(gPx, 0.012));
  inside *= 1.0 - 0.4 * bPulse(ip.y - towerLB, 0.06, 0.075, max(gPx, 0.01));

  let gt = towerTint(sec);
  var body = inside * gt * ${T('gIn')};
  if (sec > 0) {
    var cover = 1.0;
    if (o.x > 6.5 && sec == 2) {
      cover = 1.0 - bss(0.1, 0.14, u); body = mix(inside * towerTint(0) * ${T('gIn')}, body, cover);
    }
    let behind = clamp(bLum(inside) * 30.0, 0.0, 1.5);
    let glow = exp(-(iu - 0.06) * (iu - 0.06) * 18.0) * (0.5 + 0.5 * bss(0.1, 0.6, t) * (1.0 - bss(0.7, 1.0, t)));
    body += gt * (amb * 0.5 + E * max(dot(L, gN), 0.0) * 0.05) * 0.5 * cover * ${T('gRed')} * (0.35 + 0.9 * behind + 0.8 * glow);
  }
  let hw = mix(towerLA0, towerLA1, t) * ${f(TAN)};
  body *= (0.55 + 0.45 * bss(0.0, 0.05, hw - abs(u))) * (1.15 - 0.6 * t);
  s.alb = vec3f(0.0015) + vec3f(0.03, 0.03, 0.028) * film.r + vec3f(0.025, 0.023, 0.019) * film.g + vec3f(0.03) * film.b;
  s.emit = body * (1.0 - 0.5 * film.g) + sky * (vec3f(0.05) * film.r + vec3f(0.02, 0.019, 0.017) * film.g + vec3f(0.08) * film.b);
  s.rough = 0.08 + 0.12 * film.r + 0.2 * film.g;
  s.spec = ${T('gRefl')};
  s.n = towerBump(vec2f((r.y - 0.5) * 0.02, (r.z - 0.5) * 0.02) + sl);
  ${WEATHER ? 'return towerSky(s, o, u, t, hw, r, film, sl);' : 'return s;'}
}

fn towerSurf(c: vec3f, mat: u32) -> BS {
  let P0 = towerP(0u); let P1 = towerP(1u); let K = towerK();
  let cls = i32(P0.x + 0.5);
  let inv = vec3f(1.0 / P0.y, 1.0 / P0.z, 1.0 / P0.y);
  towerPos = xToPanel(gW - gP.o.xyz) * inv; towerDx = xToPanel(gWx) * inv; towerDy = xToPanel(gWy) * inv;
  let a = atan2(towerPos.x, towerPos.z); let rad = length(towerPos.xz);
  let near = xMain() && gPx < 0.012;
  let down = vec3f(0.0, -1.0, 0.0);

  ${WEATHER ? 'if (cls == 12 || cls == 15) { return towerBar(c, cls, a, rad, P1.x); }' : ''}
  if (cls >= 9) {
    let fnl = xToPanel(gN);
    let fk = floor(atan2(fnl.x, fnl.z) / (BPI / 4.0) + 0.5) * BPI / 4.0;
    var T = vec3f(cos(fk), 0.0, -sin(fk)); var B = down;
    if (abs(fnl.y) > 0.7 || cls == 11) { T = vec3f(1.0, 0.0, 0.0); B = vec3f(0.0, 0.0, 1.0); }
    var dT = T;
    if (cls == 14) {
      let o = towerOct(a, P0.w); let am = P0.w + o.y * BPI / 4.0; dT = vec3f(cos(am), 0.0, -sin(am));
      let dN = vec3f(sin(am), 0.0, cos(am));
      T = dT; B = down;
      if (abs(fnl.y) > 0.7) { B = dN; } else if (abs(dot(fnl, dT)) > 0.7) { T = dN; }
    }
    towerFlat(vec4f(0.0), vec2f(1.0), T, B, vec2f(dot(towerPos, T), dot(towerPos, B)));
    var s = bS(c, clamp(gRoughIn * 0.9, 0.35, 0.8));
    let far = bss(0.004, 0.02, gPx);
    var d = vec4f(0.5, 0.5, 0.5, 0.5);
    if (far < 1.0 && xMain()) { d = towerDet(1, 0.6, false); }
    if (cls == 10) {
      s.alb = ${WEATHER ? 'towerRoof(c)' : 'c'} * (0.94 + 0.12 * d.z); s.rough = 0.6; s.spec = 0.6; s.n = towerBump((d.xy * 2.0 - 1.0) * 0.15);
      return s;
    }
    if (cls == 13) {
      s.metal = select(0.0, gPar, mat == 5u); s.rough = gRoughIn;
      let ru = towerCov(d.z, 0.15 + 0.5 * gAge * select(1.0, 0.3, mat == 5u), 0.04, far);
      s.alb = mix(c, mix(vec3f(0.22, 0.1, 0.045), vec3f(0.09, 0.045, 0.028), d.w), ru * 0.8); s.metal *= 1.0 - ru;
      s.rough = mix(s.rough, 0.85, ru);
      return s;
    }
    var amt = clamp(gWear * 0.3 + (gAge - 0.45) * 0.4, 0.0, 0.4);
    let h = towerPos.y - ${f(D.deck)};
    let sk = select(vec2f(4.0, 0.25), vec2f(1.5), cls == 11);
    let streak = textureSampleGrad(towerC, xRep, towerQ * sk, 1, towerQx * sk, towerQy * sk).z;
    var wash = 0.0;
    let cq = (a - P1.x) / (BPI / 4.0) - 0.5; let ci = floor(cq + 0.5);
    if (cls == 9 && rad > 1.45 && h > -0.005 && h < 0.3 && abs(cq - ci) * rad * 0.785 < 0.07) {
      let rk = 0.4 + 0.6 * bH2(vec2f(ci, 3.0), 0.4);
      let up = exp(-max(h, 0.0) * 9.0) * rk;
      amt = max(amt, 0.5 * up * (0.4 + streak)); wash = 0.7 * up * (0.5 + 0.7 * streak);
    }
    if (cls == 14) {
      let u = dot(towerPos, dT); let hh = ${f(D.upTop - D.deck)};
      let e = min(0.28 - abs(u), min(h - 0.16, hh - 0.2 - h));
      amt = 0.1 * (1.0 - bss(0.0, 0.03, abs(e))) + 0.14 * (1.0 - bss(0.15, 0.35, h)) + 0.008;
      let d1 = 0.41 - 0.02 - h; let d2 = hh - 0.45 - 0.02 - h;
      let fall = max(bss(-0.01, 0.02, d1) * exp(-max(d1, 0.0) * 5.0), bss(-0.01, 0.02, d2) * exp(-max(d2, 0.0) * 5.0));
      let pin = exp(-(u + 0.27) * (u + 0.27) * 500.0) + 0.35 * (1.0 - bss(-0.28, -0.08, u)) * step(-0.32, u);
      wash = fall * min(pin, 1.0) * bss(0.3, 0.9, streak) * 1.2;
      let hq = vec2f((u - 0.03) * 1.4, h - ((hh - 0.04) * 0.5 - 0.17));
      s.alb *= 1.0 - 0.14 * exp(-dot(hq, hq) * 70.0) * (0.5 + streak);
    }
    if (cls == 11) {
      let q = (a - P1.x) / (BPI / 4.0); let fq = (q - floor(q + 0.5)) * BPI / 4.0;
      let joint = (BPI / 8.0 - abs(fq)) * rad; let edge = ${f(D.galR * OCT)} - rad * cos(fq); let weld = rad - ${f(D.cylR)};
      let zone = max(max(1.0 - bss(0.0, 0.07, joint), 1.0 - bss(0.0, 0.12, edge)), 1.0 - bss(0.0, 0.12, weld));
      let patchy = bss(-0.2, 0.8, sin(a * 3.0 + 1.0) + 0.7 * sin(a * 7.0 + rad * 5.0) + (streak - 0.5));
      amt = 0.02 + 0.35 * zone * patchy; wash = 0.6 * zone * patchy;
      s.alb *= (1.0 - 0.35 * (1.0 - bss(0.003, 0.01 + gPx, joint))) * (1.0 - 0.12 * zone);
    }
    s.alb *= mix(vec3f(1.0), vec3f(0.8, 0.55, 0.35), clamp(wash, 0.0, 1.0));
    let ch = towerCov(d.z, amt, 0.03, far); let core = towerCov(d.w, amt * 0.8, 0.03, far) * ch;
    s.alb = mix(mix(s.alb, vec3f(0.46, 0.42, 0.37), ch * 0.7), mix(vec3f(0.28, 0.12, 0.05), vec3f(0.09, 0.045, 0.028), bss(1.0 - amt * 0.8, 1.0, d.w)), core);
    s.rough = mix(s.rough, 0.85, ch);
    s.n = towerBump((d.xy * 2.0 - 1.0) * 0.12);
    if (cls == 9 && towerPos.y > towerLB - 0.02 && towerPos.y < towerLT + 0.02) { s.spec = 0.4; }
    return s;
  }

  var wrap = false; var o = vec2f(0.0);
  var mr = tower_glass; var mm = tower_glassM; var my = 0.0; var rot = P0.w; var polar = false; var mB = down;
  switch cls {
    case 1: {
      mr = tower_wall; mm = tower_wallM; my = ${f(D.baseTop)} - towerPos.y;
      if (my > mm.y) {
        my = mm.y - abs(fract((my - mm.y) / 0.6) * 2.0 - 1.0) * 0.3;
      }
      wrap = true;
    }
    case 2: { mr = tower_top; mm = tower_topM; my = ${f(MAPS.top.r0 + MAPS.top.mh)} - rad; wrap = true; polar = true; }
    case 3: { mr = tower_ped; mm = tower_pedM; my = ${f(D.galBot)} - towerPos.y; wrap = true; }
    case 4: { mr = tower_house; mm = tower_houseM; my = ${f(D.upTop)} - towerPos.y; }
    case 5: { mr = tower_fascia; mm = tower_fasciaM; my = ${f(FASCIA.y1)} - towerPos.y; rot = P1.x; }
    case 6: { mr = tower_deck; mm = tower_deckM; my = ${f(MAPS.deck.r0 + MAPS.deck.mh)} - rad; wrap = true; polar = true; }
    case 7: { mr = tower_roof; mm = tower_roofM; my = (1.0 - (towerPos.y - ${f(D.eaveY)}) / ${f(ROOF.yN - D.eaveY)}) * mm.y; }
    default: { my = (1.0 - (towerPos.y - towerLB) / (towerLT - towerLB)) * mm.y; }
  }
  if (wrap) { towerRound(mr, mm, a, my, polar); } else {
    o = towerOct(a, rot);
    if (cls == 7) {
      let am = rot + o.y * BPI / 4.0; mB = normalize(vec3f(sin(am), 0.0, cos(am)) * ${f((ROOF.Re - ROOF.neckR) * OCT)} - vec3f(0.0, ${f(ROOF.yN - D.eaveY)}, 0.0));
    }
    towerCell(mr, mm, o, rot, mB, my);
  }
  let dx = towerQx / towerM; let dy = towerQy / towerM;
  let uv = towerUV(towerR, towerQ / towerM, dx, dy); let gx = towerLim(towerR, dx); let gy = towerLim(towerR, dy);
  let col = textureSampleGrad(towerA, xClamp, uv, 0, gx, gy).rgb;
  let rel = textureSampleGrad(towerB, xClamp, uv, 0, gx, gy);
  var sl = towerSl(rel) * K.x;
  if (cls == 8) {
    if (!xMain()) { var g = bS(vec3f(0.01, 0.015, 0.018), 0.3); g.spec = 0.5; return g; }
    return towerGlaze(o, P0.w, col, sl);
  }

  var s = bS(col, rel.z);
  s.sh = rel.w;
  s.ao = mix(0.8, 1.0, rel.w);
  if (cls >= 3 && cls <= 5) {
    let L = hSunDir(); let face = dot(normalize(gN.xz + vec2f(1e-5)), normalize(L.xz + vec2f(1e-5)));
    let lost = 1.0 - gAOv;
    gAOv = clamp(1.0 - lost * ${T('aoBase')} * mix(1.0, mix(1.25, 0.25, bss(-0.3, 0.9, face)), ${T('aoSun')}), 0.3, 1.0);
  }
  if (near) {
    let conc = cls <= 2; let k = (1.0 - bss(0.004, 0.012, gPx)) * K.y;
    let d = towerDet(select(1, 0, conc), select(select(0.8, 0.7, cls == 7), 0.5, conc), wrap);
    if (conc) { s.alb *= 1.0 + (d.z - 0.5) * 0.8 * k; } else {
      s.rough = clamp(s.rough + (d.z - 0.5) * 0.25 * k, 0.2, 1.0);
      s.alb *= 1.0 - select(0.03, 0.12, cls == 7) * (d.z - 0.3) * k;
    }
    sl += (d.xy * 2.0 - 1.0) * select(select(0.16, 0.25, cls == 7), 0.5, conc) * k;
  }
  if (cls <= 2) {
    if (cls == 1) {
      let nl = dot(gN, hSunDir());
      s.sh *= mix(1.0 - ${T('cMicro')}, 1.0, bss(0.0, ${T('cMicroW')}, nl));
      s.alb = min(s.alb * ${T('cGain')}, vec3f(0.7));
    } else { s.alb = min(s.alb * ${T('cTop')}, vec3f(0.7)); }
    s.spec = 0.5;
  } else if (cls == 7) { s.spec = 0.4; }
  ${WEATHER ? 's = towerFinish(s, cls, rel, a);' : ''}
  s.n = towerBump(sl);
  if (K.w > 0.5) { s.emit = select(s.alb, vec3f(rel.xy, rel.w), K.w > 1.5); s.alb = vec3f(0.0); s.spec = 0.0; }
  return s;
}`
  );
};

export const cloth = (res, env) => {
  const K = {
      fDeep: 1.3,
      fGain: 1.6,
      fTr: 0.85,
      fFade: 0.12,
      fRel: 0.6,
      fRip: 0.45,
      fFan: 0.3,
      fAmb: 0.12,
      fLo: 0.55,
      fHi: 2.0,
      ...(env.options || {}),
    },
    T = (n) => f(K[n]);
  return (
    COMMON +
    /* wgsl */ `
fn towerFold(x: f32, s: f32, w: f32) -> f32 {
  let i = floor(x); let q = x - i;
  let r = bH3(vec2f(i, s), 0.61);
  let c = 0.55 + 0.25 * r.x; let h = 0.2 + 1.2 * r.y * r.y + 0.3 * r.z;
  let e = max(w, 0.05);
  let up = (1.0 - smoothstep(c - e, c + e, q)) * smoothstep(-e, e, q) + (1.0 - smoothstep(-e, e, q)) * 0.5;
  let g = mix(-1.0 / (1.0 - c), 1.0 / c, up) * 0.4 * h;
  return g * (1.0 - smoothstep(0.25, 0.6, w));
}
fn towerVN(p: vec2f, s: f32) -> f32 {
  let i = floor(p); let q = p - i; let u = q * q * (3.0 - 2.0 * q);
  return mix(mix(bH2(i, s), bH2(i + vec2f(1.0, 0.0), s), u.x), mix(bH2(i + vec2f(0.0, 1.0), s), bH2(i + vec2f(1.0, 1.0), s), u.x), u.y);
}

fn towerCloth(c0: vec3f, i: COut, A: vec4f, B: vec4f, C: vec4f) -> vec3f {
  let pat = i32(A.w + 0.5);
  if (pat > 1) { return c0; }
  let uv = i.uv; let dx = dpdx(uv); let dy = dpdy(uv); let fw = max(abs(dx) + abs(dy), vec2f(1e-4));
  var k: f32; var r = tower_flag;
  if (pat == 0) { k = max(bPulse(uv.x, 5.0 / 16.0, 7.0 / 16.0, fw.x), bPulse(uv.y, 0.4, 0.6, fw.y)); }
  else { k = bPulse(uv.y, 0.5, 1.5, fw.y); r = tower_pen; }
  let auv = towerUV(r, uv, dx, dy); let gx = towerLim(r, dx); let gy = towerLim(r, dy);
  let m = textureSampleGrad(towerA, xClamp, auv, 0, gx, gy).rgb;
  var sl = towerSl(textureSampleGrad(towerB, xClamp, auv, 0, gx, gy)) * ${T('fRel')};
  let q = uv * C.xy; let qx = dx * C.xy; let qy = dy * C.xy;
  let px = max(length(qx), length(qy));
  var c = mix(A.rgb, B.rgb, k);
  let faded = mix(vec3f(0.09, 0.19, 0.34), vec3f(0.85, 0.66, 0.2), k);
  c = mix(c, faded, m.g * ${T('fFade')});
  var tone = 1.0 + (m.r - 0.5) * 0.4;
  let t = xTime() + C.z * 50.0;
  let sd = floor(C.z * 97.0);
  let asp = C.y / C.x; let p = vec2f(uv.x, uv.y * asp); let fp = fw.x + fw.y * asp;
  let rel = towerK().z;
  if (fp < 0.12) {
    let adv = vec2f(p.x - t * 1.35, p.y);
    let lam = select(0.3, 0.22, pat == 1);
    let nz = towerVN(vec2f(adv.x * 3.0, adv.y * 4.0 + t * 0.3), 0.2 + C.z * 0.5);
    let nz2 = towerVN(vec2f(adv.x * 5.0 + 17.0, adv.y * 6.0 - t * 0.4), 0.7);
    let d1 = vec2f(0.85, 0.53); let d2 = vec2f(0.8, -0.6);
    let g1 = towerFold(dot(adv, d1) / lam + nz * 0.8, sd, fp / lam) * smoothstep(0.3, 0.7, nz2 + 0.15);
    let g2 = towerFold(dot(adv, d2) / (lam * 0.6) + nz2 * 0.7, sd + 200.0, fp / (lam * 0.6)) * smoothstep(0.45, 0.8, nz);
    let grow = smoothstep(0.08, 0.5, uv.x) * (0.7 + 0.8 * smoothstep(0.7, 1.0, uv.x));
    sl -= (d1 * g1 + d2 * g2 * 0.6) * grow * ${T('fRip')} * select(1.0, 0.5, pat == 1);
    if (pat == 0) {
      let o1 = p - vec2f(-0.06, -0.03); let o2 = p - vec2f(-0.06, asp + 0.03);
      let r1 = length(o1); let r2 = length(o2);
      let a1 = atan2(o1.y, o1.x); let a2 = atan2(-o2.y, o2.x);
      let wob = 0.1 * sin(t * 5.0 + r1 * 14.0) + 0.5 * sin(r1 * 8.0 + a1 * 5.0 + sd) + r1 * 2.5;
      let l1 = 0.25 + 0.3 * bH2(vec2f(floor(a1 * 5.0 + wob), 7.0), 0.4);
      let f1 = towerFold(a1 * 5.0 + wob, sd + 400.0, fp * 5.0 / r1 + 0.06) * smoothstep(0.05, 0.12, r1) * (1.0 - smoothstep(l1 * 0.4, l1, r1)) * (1.0 - smoothstep(0.8, 1.2, a1));
      let l2 = 0.18 + 0.22 * bH2(vec2f(floor(a2 * 4.0 - wob), 9.0), 0.4);
      let f2 = towerFold(a2 * 4.0 - wob, sd + 500.0, fp * 4.0 / r2 + 0.08) * smoothstep(0.05, 0.12, r2) * (1.0 - smoothstep(l2 * 0.4, l2, r2)) * (1.0 - smoothstep(0.6, 1.0, a2));
      sl -= (vec2f(-o1.y, o1.x) / r1 * f1 + vec2f(o2.y, -o2.x) / r2 * f2 * 0.6) * ${T('fFan')};
    }
    if (px < 0.0016) {
      let y = textureSampleGrad(towerC, xRep, q / 0.16, 2, qx / 0.16, qy / 0.16);
      tone *= 1.0 + (y.z - 0.5) * 0.6 * (1.0 - smoothstep(0.0008, 0.0016, px));
    }
  }
  let V = normalize(hCam() - i.w); var n = normalize(i.n); if (dot(n, V) < 0.0) { n = -n; }
  let L = hSunDir(); let nl = dot(n, L);
  let wd = towerD(0u).xy; let w3 = vec3f(wd.x, 0.0, wd.y);
  let T = normalize(w3 - n * dot(w3, n) + vec3f(0.0, 1e-4, 0.0));
  var Bt = cross(n, T); if (Bt.y > 0.0) { Bt = -Bt; }
  var n0 = vec3f(-wd.y, 0.0, wd.x); if (dot(n0, n) < 0.0) { n0 = -n0; }
  let deep = select(${T('fDeep')}, 1.0, pat == 1);
  let nd = normalize(n0 + (n - n0 * dot(n, n0)) * deep);
  let n2 = normalize(nd + (T * sl.x + Bt * sl.y) * rel);
  let nl2 = dot(n2, L);
  let want = min(max(nl2, 0.0) * ${T('fGain')}, 1.0);
  let have = max(nl, 0.0);
  let amb = ${T('fAmb')};
  let sky = (0.85 + 0.3 * n2.y) * mix(0.8, 1.0, smoothstep(-0.4, 0.2, nl2));
  let gain = clamp((want + amb * sky) / (have + amb), ${T('fLo')}, ${T('fHi')});
  let back = min(max(-nl2, 0.0) * ${T('fGain')}, 1.0);
  let wrapped = clamp((-nl + 0.3) / 1.3, 0.0, 1.0);
  gCT = ${T('fTr')} * clamp(back / max(wrapped, 0.15), 0.0, 2.2) * (1.0 - 0.6 * m.b) * tone / max(gain, 0.6) + 0.05;
  c *= tone * gain * (1.0 - 0.05 * m.b);
  let hoist = bPulse(uv.x, -1.0, select(0.06 / 2.4, 0.04 / 4.8, pat == 1), fw.x);
  gCT *= 1.0 - 0.7 * hoist;
  return mix(c, vec3f(0.68, 0.67, 0.63) * tone * min(gain, 1.3), hoist);
}`
  );
};
