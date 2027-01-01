import { LAYOUT as L } from './layout.js';

export const knobs = [1, 1, 1, 1];

const TUNE = {
  wall: [0.93, 0.93, 0.86],
  roof: [1.08, 1.04, 1.04],
  side: [1.04, 1.12, 1.2],
  door: 1.0,
  step: 1.0,
  stone: 0.9,
  grain: 1.1,
  wear: 0.06,
  bump: 0.6,
  rbump: 0.9,
  lap: 0.6,
  sky: 0.8,
};

const SOLVE = /* wgsl */ `
struct R { rect: vec4f, k: vec4f };
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(2) var<storage, read> regs: array<R>;
fn at(p: vec2i, n: vec2i, wrap: bool) -> f32 {
  var q = clamp(p, vec2i(0), n - 1);
  if (wrap) { q = (p + n * 4) % n; }
  return textureLoad(src, q, 0).g;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = vec2i(textureDimensions(src)); let p = vec2i(id.xy);
  if (p.x >= n.x || p.y >= n.y) { return; }
  let uv = (vec2f(p) + 0.5) / vec2f(n);
  var k = regs[0].k;
  for (var i = 1u; i < arrayLength(&regs); i++) {
    let r = regs[i].rect;
    if (uv.x >= r.x && uv.y >= r.y && uv.x < r.z && uv.y < r.w) { k = regs[i].k; }
  }
  let w = k.z > 0.5;
  let s = textureLoad(src, p, 0);
  let gx = (at(p + vec2i(1, 0), n, w) - at(p - vec2i(1, 0), n, w)) * 0.5 * k.x;
  let gy = (at(p + vec2i(0, 1), n, w) - at(p - vec2i(0, 1), n, w)) * 0.5 * k.y;
  var occ = s.r;
  if (k.w > 0.0) {
    var m = 0.0;
    for (var i = 0; i < 8; i++) {
      let a = f32(i) * 0.785398; m += at(p + vec2i(round(vec2f(cos(a), sin(a)) * 4.0)), n, w);
    }
    occ = clamp(1.0 - max(m / 8.0 - s.g, 0.0) * k.w, 0.0, 1.0);
  }
  let d = clamp(vec2f(-gx, -gy), vec2f(-1.0), vec2f(1.0));
  textureStore(dst, p, vec4f(d * 0.5 + 0.5, occ, s.b));
}`;

const isChapel = (b) => b && b.spec && b.spec.kind === 'chapel';
const isSign = (b) => b && b.spec && /sign/.test(b.spec.kind || '');

export async function load(env) {
  const mine = env.objs.filter((b) => isChapel(b) || isSign(b));
  const T = { ...TUNE, ...(env.options || {}) };
  const names = ['atlas', 'relief', 'wood', 'wood-h', 'granite', 'granite-r', 'weather', 'grain', 'glass'];
  const [pipe, ...img] = await Promise.all([env.compute(SOLVE), ...names.map((n) => env.image(`data/${n}.webp`))]);
  const I = Object.fromEntries(names.map((n, i) => [n, img[i]]));
  const tmp = [];
  const raw = (im) => {
    const t = env.array({ width: im.width, height: im.height, data: [im], mips: false });
    tmp.push(t);
    return t;
  };
  const view = (t, l) => t.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, mipLevelCount: 1 });
  const solve = (im, dst, layer, regs) => {
    const buf = env.buffer(Float32Array.from(regs.flat()));
    tmp.push(buf);
    env.dispatch(
      pipe,
      [raw(im).createView({ dimension: '2d' }), view(dst, layer), buf],
      Math.ceil(im.width / 8),
      Math.ceil(im.height / 8),
    );
  };
  const a = env.array({ width: I.atlas.width, height: I.atlas.height, format: 'rgba8unorm-srgb', data: [I.atlas] });
  const rw = I.relief.width,
    rh = I.relief.height,
    rs = L.aw / rw;
  const b = env.array({ width: rw, height: rh, storage: true });
  const regs = [[0, 0, 1, 1, 0, 0, 0, 0]];
  for (const r of Object.values(L.reg))
    regs.push([
      r.x / L.aw,
      r.y / L.ah,
      (r.x + r.w) / L.aw,
      (r.y + r.h) / L.ah,
      r.hr / (r.tx * rs) / 1.0,
      r.hr / (r.ty * rs),
      0,
      0,
    ]);
  solve(I.relief, b, 0, regs);
  const ww = I.wood.width,
    wh = I.wood.height;
  const c = env.array({ width: ww, height: wh, layers: 2, storage: true });
  env.dev.queue.copyExternalImageToTexture({ source: I.wood }, { texture: c }, [ww, wh]);
  solve(I['wood-h'], c, 1, [[0, 0, 1, 1, L.whr / ((L.bw * L.boards) / ww), L.whr / (L.bl / wh), 1, 3.0]]);
  const ew = I.granite.width;
  const e = env.array({ width: ew, height: ew, layers: 5, storage: true });
  [
    ['granite', 0],
    ['weather', 2],
    ['grain', 3],
    ['glass', 4],
  ].forEach(([n, l]) =>
    env.dev.queue.copyExternalImageToTexture({ source: I[n] }, { texture: e, origin: [0, 0, l] }, [ew, ew]),
  );
  solve(I['granite-r'], e, 1, [[0, 0, 1, 1, 0.03 / (0.8 / ew), 0.03 / (0.8 / ew), 1, 0]]);
  for (const t of [b, c, e]) env.mips(t);
  env.dev.queue.onSubmittedWorkDone().then(() => {
    for (const t of tmp) t.destroy();
  });
  for (const im of img) im.close && im.close();
  for (const o of mine) env.setObj(o.index, [isChapel(o) ? 1 : 2, 0, 0, 0]);
  for (const P of env.panels) {
    if (isChapel(P.obj) && P.kind === 7) {
      const gr = P.grid || [6, 2];
      env.setPanel(P.id, [4, gr[0], gr[1], (P.winId ? P.winId === 'east' : P.w > 2.1) ? 9 : 7.5]);
      continue;
    }
    if (!isChapel(P.obj) || !P.misc || P.misc[3] !== -7) continue;
    if (P.kind === 3) {
      const nx = Math.round(P.w / P.prof[0]),
        ny = Math.round(P.h / P.prof[1]);
      const own = !!P.hero;
      const r = !own ? L.reg.north : P.prof[3] > 1.5 ? L.reg.porch : L.reg.main;
      const du = r.w / r.nx / L.aw,
        dv = r.h / r.ny / L.ah;
      const ox = nx < r.nx ? 11 : 0,
        oy = ny < r.ny ? 3 : 0;
      env.setPanel(P.id, [
        r.x / L.aw,
        (r.y + r.h) / L.ah,
        du,
        dv,
        r.nx,
        r.ny,
        ox,
        oy + (nx + ox <= r.nx && ny + oy <= r.ny ? 100 : 0),
      ]);
    } else if (P.kind === 1) {
      const top = P.topPts || [
        [0, P.h],
        [P.w, P.h],
      ];
      const eave = top[0][1],
        rise = Math.max(...top.map((t) => t[1])) - eave;
      const op = (P.ops || [])[0];
      env.setPanel(P.id, [1, eave, rise, P.seed || 0, ...(op ? [op.x0, op.y0, op.x1, op.y1] : [-9, -9, -9, -9])]);
    } else if (P.kind === 8) {
      env.setPanel(P.id, [P.misc[2] > 0.5 ? 3 : 2, P.dx0 || 0, 0, 0]);
    }
  }
  const d = L.reg.door;
  const data = [
    ...T.wall,
    T.grain,
    ...T.roof,
    T.rbump,
    T.door,
    T.step,
    T.stone,
    T.wear,
    T.bump,
    T.lap,
    T.sky,
    0,
    d.x / L.aw,
    d.y / L.ah,
    d.w / L.aw,
    d.h / L.ah,
    ...L.granite,
    0,
    ...T.side,
    0,
  ];
  return { a, b, c, e, data };
}

const f = (v) => Number(v).toFixed(6);

export const wgsl = /* wgsl */ `
const chapelNB = ${f(L.boards)};
const chapelBW = ${f(L.bw)};
const chapelBL = ${f(L.bl)};

fn chapelTakes(mat: u32) -> bool {
  if (mat != 1u && mat != 2u && mat != 3u && mat != 4u && mat != 7u && mat != 22u) { return false; }
  if (mat == 4u && gKind != 3u) { return false; }
  return chapelO(0u).x > 0.5;
}
fn chapelTx(l: i32, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(chapelE, xRep, uv, l, dx, dy); }
fn chapelMask(m: f32, c: f32, soft: f32, far: f32) -> f32 {
  let t = 1.0 - c;
  return mix(bss(t - soft, t + soft, m), c, far) * bss(0.0, 0.03, c);
}
fn chapelFar() -> bool { return !xMain() || gPx > 0.06; }

struct chapelW { chalk: f32, tone: f32, wear: f32, sl: vec2f, cav: f32, chk: f32 };
fn chapelWood(q: vec2f, dx: vec2f, dy: vec2f, hw: f32, r: vec3f, pick: f32, full: bool, bw: f32) -> chapelW {
  let bi = min(floor(pick * chapelNB), chapelNB - 1.0);
  var ka = 1.0 / bw;
  var ac = q.y;
  if (hw > 0.0) { ka = 1.0 / max(hw * 2.0, bw * 0.6); } else { ac = (fract(q.y / bw + 0.5) - 0.5) * bw; }
  let fl = select(1.0, -1.0, r.z > 0.5);
  let x = clamp(0.5 + ac * ka * fl, 0.02, 0.98);
  let kl = 1.0 / chapelBL;
  let uv = vec2f((bi + x) / chapelNB, q.x * kl + r.y);
  let k = vec2f(ka * fl / chapelNB, kl);
  let a = textureSampleGrad(chapelC, xRep, uv, 0, dx.yx * k, dy.yx * k);
  var o = chapelW(a.r, a.g - 0.5, a.b, vec2f(0.0), 1.0, 0.0);
  if (full) {
    let b = textureSampleGrad(chapelC, xRep, uv, 1, dx.yx * k, dy.yx * k);
    let s = b.xy * 2.0 - 1.0;
    o.sl = vec2f(s.y, s.x * fl); o.cav = b.z; o.chk = b.w;
  }
  return o;
}

fn chapelPaint(c0: vec3f, w: chapelW, fade: f32, wear: f32, far: f32) -> vec3f {
  let K = chapelK(); let g = chapelD(0u).w * K.z;
  let lum = bLum(c0);
  let faded = mix(c0, vec3f(lum) * vec3f(1.25, 0.95, 0.85), 0.28) * 1.35 + vec3f(0.012, 0.008, 0.006);
  let deep = c0 * vec3f(0.82, 0.72, 0.72);
  var c = mix(mix(deep, c0, bss(-0.3, 0.25, fade)), faded, clamp(fade, 0.0, 1.0) * 0.75);
  let v = w.tone * g;
  c *= max(1.0 + v, 0.2);
  let pale = clamp(v * 2.5, 0.0, 1.0);
  c = mix(c, mix(c, vec3f(bLum(c)) * vec3f(1.5, 0.9, 0.65), 0.35), pale * 0.6);
  c *= mix(vec3f(1.0), vec3f(0.97, 0.95, 0.95), clamp(-v * 2.5, 0.0, 1.0));
  let streak = bss(0.5, 0.95, w.chalk);
  c = mix(c, c * vec3f(1.08, 1.3, 1.4) + vec3f(0.004, 0.006, 0.004), streak * 0.85);
  let amt = clamp(wear * K.w, 0.0, 0.9);
  let soft = 0.012 + gPx * 2.5;
  let bare = chapelMask(w.wear, amt, soft, far);
  let thin = chapelMask(w.wear, min(amt * 2.2 + 0.03, 0.95), soft * 3.0, far);
  let wood = mix(vec3f(0.16, 0.10, 0.075), c, 0.4) * max(1.0 + w.tone * 1.6, 0.3);
  c = mix(c, mix(c, wood, 0.35), thin * 0.6);
  return mix(c, wood, bare * 0.85);
}

fn chapelWall(c0: vec3f, w: chapelW) -> BS {
  var s = bS(c0, 0.92);
  let P = gP; let L = hSunDir();
  let lu = dot(L, P.u.xyz); let ln = dot(L, P.n.xyz);
  let A = chapelP(0u); let O = chapelP(1u);
  let r = bH3(vec2f(gSeed * 255.0, 11.0), 0.71);
  let drawn = gMode == 1u;
  let fa = max(abs(gQx.x) + abs(gQy.x), 1e-5);
  let q = gUV;
  let dark = P.misc.y;
  let expo = gWx4.y; let damp = gWx4.z; let stain = gWx4.x;
  let cheap = chapelFar();
  let far = bss(0.012, 0.05, gPx);
  let isGap = gAux < 0.25 && !drawn;
  let isSide = !drawn && gAux >= 0.25 && gAux < 0.75;

  let wk = vec2f(1.0 / 6.0, -1.0 / 6.0);
  let wx = chapelTx(2, gQ * wk + vec2f(A.w * 7.0, A.w * 3.0), gQx * wk, gQy * wk);
  let wearV = select(gWear, 0.0, isGap);

  let top = A.y + A.z * (1.0 - abs(gQ.x / P.o.w * 2.0 - 1.0));
  let below = top - gQ.y;
  let inX = bPulse(gQ.x, O.x - 0.1, O.z + 0.1, 0.1);
  let under = select(0.0, inX * (1.0 - bss(0.0, 1.3, O.y - gQ.y)), gQ.y < O.y);
  let run = bss(0.55, 1.0, wx.r);
  let foot = 1.0 - bss(0.0, 0.25 + 0.6 * wx.b, gQ.y);

  let fade = (gAge * (0.35 + 0.9 * expo)) * 0.9 + (wx.g - 0.5) * 0.3 + (w.chalk - 0.5) * 0.6 + (r.y - 0.5) * 0.3 - (1.0 - bss(0.0, 0.5, expo + 0.25 * (1.0 - gAge))) * 0.3;
  let wear = chapelD(2u).w * (0.3 + 1.4 * r.z * r.z) * (0.5 + wx.g) + wearV * 0.45 + foot * 0.08 * r.x + under * 0.05;
  var c = chapelPaint(c0, w, fade, select(wear, 0.0, isGap || isSide), far);

  let st = clamp(stain * (0.45 + 0.9 * wx.r) * (0.4 + 0.8 * gAge) + run * (0.10 + 0.25 * under + 0.1 * (1.0 - bss(0.0, 1.5, below))), 0.0, 1.0);
  c *= mix(vec3f(1.0), vec3f(0.62, 0.6, 0.58), st);
  let grime = clamp(damp * (0.5 + wx.b * 0.8) * (0.35 + 0.8 * gAge), 0.0, 1.0);
  c = mix(c, c * vec3f(0.55, 0.52, 0.5) + vec3f(0.012, 0.011, 0.008), grime * 0.75);
  c *= mix(0.7, 1.0, bss(0.0, 0.06 + 0.1 * wx.b, gQ.y));

  var sh = 1.0; var ao = mix(1.0, w.cav, 0.5); var sheen = 0.3;
  let slope = abs(lu) / max(ln, 0.12);
  let gapC = vec3f(1.0, 0.2, 0.1);
  if (isGap) {
    let dep = gWear * 0.1; let gw = gPar * 0.2;
    let fromSun = gw * 0.5 - q.y * sign(lu);
    let cov = clamp((dep * slope - fromSun) / fa + 0.5, 0.0, 1.0);
    sh = (1.0 - 0.3 * cov) * (1.0 - 0.2 * dark); sheen = 0.0;
    ao = 0.75 - 0.3 * (1.0 - bss(0.0, 0.03, gw * 0.5 - abs(q.y)));
    c *= mix(vec3f(1.0), gapC, dark);
  } else if (drawn && gExt > 0.0) {
    let gw = gPar * 0.2; let wd = max(fa, 0.004);
    let gap = bPulse(q.y, gExt - gw, gExt + wd, wd);
    let len_ = min(0.03 * slope, gw);
    let a0 = select(gExt - gw, gExt - len_, lu > 0.0);
    let shadow = bPulse(q.y, a0, a0 + len_ + select(0.0, wd, lu > 0.0), wd);
    sh = (1.0 - 0.3 * shadow) * (1.0 - 0.2 * dark * gap); sheen = 0.3 * (1.0 - gap);
    c *= mix(vec3f(1.0), gapC, dark * gap);
    ao = 1.0 - 0.35 * gap;
  } else if (drawn) {
    sh = 1.0 - 0.3 * min(0.03 * slope / P.prof.x, 0.18);
    c *= mix(vec3f(1.0), gapC, dark * 0.18);
    ao = 0.93;
  } else if (isSide) {
    c *= vec3f(1.0, 0.5, 0.4); ao = 0.9; sheen = 0.0;
  } else {
    let edge = gExt - abs(q.y);
    c *= mix(vec3f(0.9, 0.88, 0.97), vec3f(1.03, 1.03, 1.03), bss(0.0, 0.05, edge));
    if (!cheap && gExt > 0.05 && gPx < 0.012) {
      let row = gQ.y / 1.1 + 0.3; let ri = floor(row);
      let nh = bH3(vec2f(ri * 2.0 + step(0.0, q.y), gSeed * 255.0), 0.3);
      let ny = (fract(row) - 0.5) * 1.1 + (nh.x - 0.5) * 0.06;
      let nx = abs(q.y) - gExt * (0.45 + 0.2 * nh.y);
      let d = length(vec2f(nx, ny)); let pw = max(gPx, 0.002);
      let has = step(0.25, nh.z);
      let head = (1.0 - bss(0.003, 0.003 + pw, d)) * has;
      let bleed = (1.0 - bss(0.001, 0.006 + pw, abs(nx))) * bss(-0.03 - 0.15 * nh.z * nh.z, 0.0, ny) * step(ny, 0.0) * has;
      c *= mix(vec3f(1.0), vec3f(0.6, 0.45, 0.4), bleed * 0.6 * (0.5 + w.wear));
      c = mix(c, c * vec3f(0.3, 0.3, 0.3), head * 0.8 * min(1.0, 0.006 / pw));
    }
  }
  s.alb = max(c, vec3f(0.0)) * P.misc.z * chapelD(0u).rgb * select(chapelD(6u).rgb, vec3f(1.0), A.z > 0.1) * chapelK().x;
  s.sh = sh; s.ao = ao; s.spec = 0.2 * (0.3 + sheen * 2.3); s.sheen = sheen;
  let bk = chapelD(3u).x;
  s.n = normalize(gN + (xT() * w.sl.x + xB() * w.sl.y) * bk);
  return s;
}

fn chapelTrim(c0: vec3f, oil: bool, w: chapelW) -> BS {
  var s = bS(c0, 0.92);
  let r = bH3(vec2f(gSeed * 255.0, 11.0), 0.71);
  let cheap = chapelFar(); let far = bss(0.012, 0.05, gPx);
  let up = bss(0.2, 0.8, gN.y);
  let bk = chapelD(3u).x;
  if (oil) {
    var c = mix(c0, mix(c0, vec3f(bLum(c0)), 0.3) * vec3f(0.97, 0.95, 0.9), gAge * (0.4 + 0.6 * w.chalk));
    c *= 0.97 + w.tone * 0.6;
    let bare = chapelMask(w.wear, 0.03 + 0.08 * up, 0.02 + gPx * 3.0, far);
    c = mix(c, vec3f(0.17, 0.15, 0.125) * (1.0 + w.tone * 2.0), bare);
    s.alb = c; s.rough = mix(0.6, 0.9, bare); s.spec = 0.9;
    s.n = normalize(gN + (xT() * w.sl.x + xB() * w.sl.y) * bk * 0.4);
    return s;
  }
  let expo = gWx4.y;
  let fade = (gAge * (0.35 + 0.9 * expo)) * 0.9 + (r.x - 0.5) * 0.3 + (w.chalk - 0.5) * 0.5 + up * 0.15;
  let wear = 0.04 + gWear * 0.5 + up * 0.08;
  var c = chapelPaint(c0, w, fade, wear, far);
  c *= mix(vec3f(1.0), vec3f(0.62, 0.6, 0.58), clamp(gWx4.x * (0.45 + 0.9 * w.chalk) * (0.4 + 0.8 * gAge), 0.0, 1.0));
  c = mix(c, c * vec3f(0.55, 0.52, 0.5) + vec3f(0.012, 0.011, 0.008), clamp(gWx4.z * (0.35 + 0.8 * gAge), 0.0, 1.0) * 0.75);
  if (gExt > 0.0) { c *= 1.0 - 0.15 * (1.0 - bss(0.0, 0.01, gExt - abs(gUV.y))) * (1.0 - far); }
  s.alb = c * chapelD(0u).rgb * chapelK().x;
  s.spec = 0.2; s.sheen = 0.3; s.ao = w.cav;
  s.n = normalize(gN + (xT() * w.sl.x + xB() * w.sl.y) * bk);
  return s;
}

fn chapelBare(c0: vec3f, w: chapelW) -> BS {
  var s = bS(c0, 0.9);
  let r = bH3(vec2f(gSeed * 255.0, 5.0), 0.13);
  let far = bss(0.012, 0.05, gPx);
  let lum = bLum(c0);
  let onStep = gKind == 8u;
  let silver = vec3f(lum) * vec3f(1.04, 1.0, 0.97);
  let brown = c0 * vec3f(1.04, 0.98, 0.9);
  var c = mix(brown, silver * 1.08, clamp(select(gAge * 0.5, 0.35 + 0.25 * gWear, onStep) + (w.chalk - 0.5) * 0.6 + (r.z - 0.5) * 0.3, 0.0, 1.0));
  c *= 0.93 + 0.14 * r.y;
  c *= max(1.0 + w.tone * 2.2, 0.1);
  let rot = chapelMask(w.wear, 0.12, 0.08 + gPx * 3.0, far);
  c *= mix(vec3f(1.0), vec3f(0.8, 0.77, 0.73), rot);
  var chk = min(w.chk * 1.2, 1.0);
  if (gExt > 0.03 && gPx < 0.01) {
    let seg = floor(gUV.x / 0.7); let sf = fract(gUV.x / 0.7);
    let h = bH3(vec2f(seg, gSeed * 255.0), 0.41);
    let len_ = 0.3 + 0.6 * h.y; let t = (sf - (1.0 - len_) * h.z) / len_;
    let open = sin(clamp(t, 0.0, 1.0) * BPI) * step(0.5, fract(h.x * 7.3));
    let off = (h.x - 0.5) * gExt * 1.3 + 0.0015 * sin(gUV.x * 17.0 + h.y * 9.0) + 0.0006 * sin(gUV.x * 61.0 + h.z * 7.0);
    let wd = 0.0013 * open * (0.6 + 0.8 * h.z);
    let pw = max(gPx, 0.0006);
    chk = max(chk, bPulse(gUV.y - off, -wd, wd, pw) * step(0.001, open));
  }
  c *= 1.0 - 0.7 * chk;
  s.ao = w.cav * (1.0 - 0.5 * chk); s.rough = mix(0.92, 0.84, gWear * 0.6);
  c *= 1.05 + 0.08 * gWear;
  if (gExt > 0.0) { c *= 1.0 - 0.25 * (1.0 - bss(0.0, 0.008 + gPx, gExt - abs(gUV.y))); }
  s.alb = c * select(1.0, chapelD(2u).y * gP.misc.y, onStep);
  s.spec = 0.3;
  s.n = normalize(gN + (xT() * w.sl.x + xB() * w.sl.y) * chapelD(3u).x * 2.0);
  return s;
}

fn chapelDoor() -> BS {
  var s = bS(gCol, 0.85);
  let R = chapelD(4u);
  let i = clamp(floor((gUV.x - gQ.x - chapelP(0u).y) / 3.0 + 0.5), 0.0, 7.0);
  let f = clamp(gUV.y / max(gExt * 2.0, 1e-3) + 0.5, 0.01, 0.99);
  let u = clamp(gQ.x / gP.o.w, 0.0, 1.0);
  let uv = R.xy + vec2f(u, (8.0 - i - f) / 8.0) * R.zw;
  let k = vec2f(R.z / gP.o.w, -R.w / gP.u.w);
  var c = textureSampleGrad(chapelA, xClamp, uv, 0, gQx * k, gQy * k).rgb;
  s.rough = 0.95; s.spec = 0.15;
  if (!chapelFar()) {
    let b = textureSampleGrad(chapelB, xClamp, uv, 0, gQx * k, gQy * k);
    let sl = b.xy * 2.0 - 1.0;
    s.n = normalize(gN + (gP.u.xyz * sl.x - gP.v.xyz * sl.y) * 0.5);
    s.ao = mix(1.0, b.z, 0.6);
  }
  let jw = max(0.008, gPx * 0.8);
  c *= 1.0 - 0.35 * (1.0 - bss(0.0, jw * 1.6, gExt - gUV.y)) * min(1.0, 0.02 / jw);
  s.alb = c * chapelD(2u).x * gP.misc.y;
  return s;
}

fn chapelRoof() -> BS {
  var s = bS(gCol, 0.8);
  let P = gP; let L = hSunDir();
  let U = P.u.xyz; let V = P.v.xyz; let N = P.n.xyz;
  let A = chapelP(0u); let B = chapelP(1u); let G = chapelD(1u);
  let cs = P.prof.xy; let dep = P.prof.z;
  let tc = gUV / cs;
  var m = tc;
  if (B.w < 50.0) {
    let t = tc + vec2f(B.z, B.w);
    m = t - floor(t / B.xy) * B.xy;
  } else { m = tc + vec2f(B.z, B.w - 100.0); }
  m = clamp(m, vec2f(0.01), B.xy - 0.01);
  let uv = vec2f(A.x + m.x * A.z, A.y - m.y * A.w);
  let k = vec2f(A.z, -A.w) / cs;
  let dx = gQx * k; let dy = gQy * k;
  var c = textureSampleGrad(chapelA, xClamp, uv, 0, dx, dy).rgb * G.rgb * chapelK().y * P.misc.z;
  let drawn = gMode == 1u;
  let lu = dot(L, U); let lv = dot(L, V); let ln0 = dot(L, N); let ln = max(ln0, 0.08);
  let gate = bss(0.0, 0.12, ln0);
  let graze = mix(0.55, 1.0, bss(0.05, 0.3, ln0));
  s.spec = 0.35 * (0.3 + 0.7 * gate);
  if (!xMain()) {
    s.alb = c; s.sh = 0.9 * gate; s.ao = 0.9;
    return s;
  }
  let b = textureSampleGrad(chapelB, xClamp, uv, 0, dx, dy);
  var sl = vec2f(b.x * 2.0 - 1.0, 1.0 - b.y * 2.0) * G.w;
  let lich = b.w;
  let fx = max(abs(gQx.x) + abs(gQy.x), 1e-5); let fy = max(abs(gQx.y) + abs(gQy.y), 1e-5);
  let cell = floor(tc); let f = fract(tc);
  let keep = bKeep(cs.x, fx) * bKeep(cs.y, fy);
  let keepT = bKeep(cs.x * 1.5, fx) * bKeep(cs.y * 1.5, fy);
  let r = bH3(cell, P.n.w);

  let close = 1.0 - bss(0.003, 0.012, gPx);
  if (close > 0.0) {
    let gk = 2.5;
    let g = chapelTx(3, gUV * gk, gQx * gk, gQy * gk);
    let d = mix(g.r, g.g, lich) - 0.5;
    c *= 1.0 + d * mix(0.5, 1.0, lich) * close;
    sl += vec2f(g.b - 0.5, g.r - 0.5) * 0.5 * close;
  }

  let lapW = clamp(0.03 * max(lv, 0.0) / ln / cs.y + 0.1, 0.1, 0.2);
  let lo = select(0.07, 0.0, drawn); let lw = max(fy / cs.y, 0.05);
  let lapS = 0.6 * bBand(tc.y + lapW * 0.6 + lo, lapW * 0.6, lw) + 0.4 * bBand(tc.y + lapW * 1.6 + lo, lapW * 1.6, max(lw, 0.12));
  let joint = mix(1.0, 0.75 + 0.5 * r.z, keepT);
  let lapK = chapelD(3u).y * mix(0.55, 1.0, bss(0.22, 0.42, abs(dot(gV, V))));
  c *= 1.0 - lapK * 0.45 * lapS * joint;
  s.sh = 1.0 - lapK * 0.9 * lapS * joint;
  s.rough = mix(0.8, 0.95, lich);
  s.ao = b.z * (1.0 - 0.2 * lapS);
  let tilt = (r.xy - 0.5) * 0.06 * keepT;
  if (drawn) {
    let e = 0.02;
    let d = (bPan(f.x + e, 1.0) - bPan(f.x - e, 1.0)) / (2.0 * e) * dep / cs.x;
    s.n = normalize(N + U * (sl.x - d * keep - tilt.x) + V * (0.08 + tilt.y + sl.y));
    if (ln0 > 0.0) {
      let mean = bPanMean(vec3f(lu, lv, ln0), vec3f(dot(gV, U), dot(gV, V), max(dot(gV, N), 0.02)), dep / cs.x, keep);
      let have = dot(s.n, L);
      if (mean.x > mean.y) {
        let w2 = clamp(have + mean.x - mean.y, -0.99, 0.999);
        let t = normalize(s.n - L * have + vec3f(1e-5));
        s.n = L * w2 + t * sqrt(1.0 - w2 * w2);
      } else { s.sh *= mean.x / max(mean.y, 1e-3); }
    }
    s.ao *= mix(0.85, 0.85 + 0.15 * bPan(f.x, 1.0), keep);
  } else if (gAux > 0.75) {
    let crev = bss(0.1, 0.8, gWear);
    c = mix(c, gCol * 0.85, 0.2) * (1.0 - 0.4 * crev);
    s.sh = 1.0 - 0.4 * crev; s.ao = 1.0 - 0.4 * crev;
    s.n = normalize(mix(gN, N, 0.5));
  } else {
    s.n = normalize(gN + U * (sl.x + tilt.x) + V * (sl.y + tilt.y));
  }
  s.sh *= gate * graze;
  s.alb = c;
  return s;
}

fn chapelStone(c0: vec3f) -> BS {
  var s = bS(c0, 0.85);
  if (gAux > 0.5) { gPT = xT(); gPB = xB(); gPU = gUV; gPx2 = gDx; gPy2 = gDy; } else { bSetProj(); }
  let k = 1.0 / 0.8;
  let uv = gPU * k + vec2f(gSeed * 7.1, gSeed * 3.3);
  let t = chapelTx(0, uv, gPx2 * k, gPy2 * k).rgb;
  let mean = chapelD(5u).rgb;
  var c = t * t;
  var cov = 0.4;
  s.spec = 0.5;
  if (!chapelFar()) {
    let b = chapelTx(1, uv, gPx2 * k, gPy2 * k);
    let sl = b.xy * 2.0 - 1.0;
    s.n = normalize(gN + (gPT * sl.x + gPB * sl.y) * 1.0);
    s.ao = mix(1.0, b.z, 0.7); cov = b.w;
    let close = 1.0 - bss(0.002, 0.008, gPx);
    if (close > 0.0) {
      let gk = 3.5;
      let g = chapelTx(3, gPU * gk, gPx2 * gk, gPy2 * gk);
      c *= 1.0 + mix((g.r - 0.5) * 2.2, (g.g - 0.45) * 0.8, cov) * close;
    }
    s.rough = mix(0.78, 0.95, cov);
  }
  c = mix(mean, c, 0.8);
  c = mix(c * (c0 / mean), c * (bLum(c0) / bLum(mean)), cov * 0.7);
  let arris = bss(0.3, 1.0, gWear) * (1.0 - cov * 0.5);
  c = mix(c, c * 1.25 + 0.01, arris * 0.7);
  s.alb = c * chapelD(2u).z;
  return s;
}

fn chapelSurf(c: vec3f, mat: u32) -> BS {
  if (mat == 4u) { return chapelRoof(); }
  if (mat == 7u) { return chapelStone(c); }
  let bare = mat == 3u || mat == 22u;
  if (bare && gKind == 8u && gP.misc.z < 0.5) { return chapelDoor(); }
  let wall = mat == 1u && gKind == 1u;
  let drawn = gMode == 1u;
  var r = bH3(vec2f(gSeed * 255.0, 11.0), 0.71);
  var pick = r.x * 8.0 / chapelNB; var hw = gExt; var full = !chapelFar();
  if (bare) { r = bH3(vec2f(gSeed * 255.0, 5.0), 0.13); pick = (8.0 + r.x * (chapelNB - 8.0)) / chapelNB; }
  if (wall && gAux < 0.25 && !drawn) { hw = 0.0; full = false; }
  var w = chapelWood(gUV, gDx, gDy, hw, r, pick, full, select(chapelBW, 0.16, bare));
  if (bare) { return chapelBare(c, w); }
  if (wall) {
    if (drawn && gExt <= 0.0) { w = chapelW(0.5, 0.0, 0.5, vec2f(0.0), 1.0, 0.0); }
    return chapelWall(c, w);
  }
  return chapelTrim(c, mat == 2u, w);
}

fn chapelTakesGlass() -> bool { return gKind == 7u && chapelO(0u).x > 0.5; }

fn chapelGlazing() -> vec3f {
  let P = gP; let L = hSunDir(); let E = hSunE(); let V = gV; let p = gW;
  let U = P.u.xyz; let W = P.v.xyz; let N = P.n.xyz;
  let size = vec2f(P.o.w, P.u.w); let q = gUV; let sd = P.n.w;
  let grid = max(chapelP(0u).yz, vec2f(1.0));
  let cell = floor(q / size * grid); let cf = fract(q / size * grid);
  let pr = bH3(cell + 3.0, sd);
  let gi = floor(pr.z * 3.99);
  let go = vec2f(gi % 2.0, floor(gi / 2.0)) * 0.5;
  let flip = select(1.0, -1.0, pr.x > 0.5);
  let guv = go + (vec2f(select(cf.x, 1.0 - cf.x, flip < 0.0), 1.0 - cf.y) * 0.98 + 0.01) * 0.5;
  let gk = grid / size * 0.5 * vec2f(flip, -1.0);
  let g = textureSampleGrad(chapelE, xClamp, guv, 4, gDx * gk, gDy * gk);
  let wave = (g.xy * 2.0 - 1.0) * vec2f(-flip, 1.0);
  let dirt = g.z;

  let sunC = hSunVis(p + N * 0.15, N);
  var sunOut = sunC; var sun = sunC;
  for (var fi = 0; fi < 2; fi++) {
    let fv = bFine(gO, p + N * select(0.0, 0.15, fi == 0), N);
    if (fi == 0) { sunOut = min(sunC, fv); } else { sun = min(sunOut, fv); }
  }
  var amb = vec3f(0.0); var skyA = vec3f(0.0);
  for (var ai = 0; ai < 2; ai++) {
    let av = hAmb(p + N * 0.3, select(vec3f(0, 1, 0), N, ai == 0));
    if (ai == 0) { amb = av; } else { skyA = av; }
  }
  let pr2 = bH3(cell + 17.0, sd);
  let skyK = chapelD(3u).z;
  let bow = (cf - 0.5) * (0.04 + 0.06 * pr2.x);
  let tilt = (pr.xy - 0.5) * 0.07 + wave * 0.03 + bow;
  let n = normalize(N + U * tilt.x + W * tilt.y);
  let nv = max(dot(n, V), 0.02);
  let F1 = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
  let F = min(2.0 * F1 / (1.0 + F1) * (1.0 + 0.7 * skyK * (0.7 + 0.6 * pr2.y)), 1.0);
  let R = reflect(-V, n);
  let lift = (0.10 + 0.16 * (q.y / size.y) + 0.08 * cf.y + (pr2.z - 0.5) * 0.12) * skyK;
  let Rs = normalize(vec3f(R.x, max(R.y, -0.15) + lift, R.z));
  var refl = bEnv(gO, p, Rs, 0.05 + dirt * 0.08);
  let open = hEnv(p, normalize(vec3f(R.x, 0.25 + 0.3 * cf.y + 0.2 * pr2.z + wave.y * 0.2, R.z)), 0.15);
  refl = mix(refl, open, clamp(0.4 * skyK * (0.5 + pr2.x), 0.0, 0.8));
  refl = mix(vec3f(bLum(refl)), refl, 0.75);
  let rl = vec3f(dot(R, U), dot(R, W), max(dot(R, N), 0.05));
  let ex = q + rl.xy / rl.z * P.misc.y;
  let outside = bPulse(ex.x, 0.0, size.x, 0.02) * bPulse(ex.y, 0.0, size.y, 0.02);
  refl = mix(P.col.rgb * amb * 0.6, refl, outside) * mix(0.7, 1.0, bSkyVis(gO, p + N * 0.3, N));

  let depth = chapelP(0u).w; let sill = P.prof.w;
  let rd0 = vec3f(dot(-V, U) + wave.x * 0.01, dot(-V, W) + wave.y * 0.01, max(dot(V, N), 0.03));
  let rd = rd0 + select(vec3f(0.0), vec3f(1e-4), abs(rd0) < vec3f(1e-4));
  let ro = vec3f(q.x - size.x * 0.5, q.y + sill, 0.0);
  let lo = vec3f(-4.5, 0.0, 0.0); let hi = vec3f(4.5, 2.6, depth);
  let ird = 1.0 / rd;
  let tt = max((lo - ro) * ird, (hi - ro) * ird);
  var tm = min(min(tt.x, tt.y), tt.z);
  var h = ro + rd * tm;
  let dayIn = (skyA * 0.9 + E * max(dot(L, N), 0.0) * sunOut * 0.25) * P.misc.w * bU.sh.w;
  var alb = vec3f(0.55, 0.53, 0.5) * (0.85 + 0.15 * bss(0.0, 0.3, fract(h.y / 0.22)));
  var nI = vec3f(0, 0, -1);
  var glow = 0.0;
  if (tm == tt.y) {
    if (rd.y < 0.0) {
      alb = vec3f(0.3, 0.25, 0.2) * (0.8 + 0.4 * bH2(vec2f(floor(h.x / 0.2), 1.0), 0.2)); nI = vec3f(0, 1, 0);
    }
    else { alb = vec3f(0.45, 0.42, 0.38) * (0.6 + 0.4 * step(0.15, fract(h.x / 1.2))); nI = vec3f(0, -1, 0); }
  } else if (tm == tt.z) {
    glow = bPulse(h.x, -size.x * 0.5, size.x * 0.5, 0.05) * bPulse(h.y - sill, 0.0, size.y, 0.05) * select(1.0, 0.0, depth > 8.0);
  }
  let endOn = depth > 8.0;
  for (var k = 0; k < 5; k++) {
    let x = f32(k) * 1.1;
    var t: f32;
    if (endOn) {
      t = bBox(ro, rd, vec3f(-3.2, 0.0, 3.0 + x), vec3f(3.2, 0.9, 3.08 + x)); if (abs(ro.x + rd.x * t) < 0.6) { t = 1e9; }
    }
    else { t = bBox(ro, rd, vec3f(x - 3.0, 0.0, 0.8), vec3f(x - 2.92, 0.9, depth - 0.8)); }
    if (t < tm) {
      tm = t; h = ro + rd * t; alb = vec3f(0.42, 0.42, 0.40); nI = vec3f(-sign(rd.x), 0.4, -0.4); glow = 0.0;
    }
  }
  let fall = 1.0 / (1.0 + 0.9 * h.z * h.z + 0.3 * h.x * h.x);
  var inside = alb * dayIn * (0.07 + 0.45 * fall) * 0.8 * (0.8 + 0.3 * nI.y);
  let lI = vec3f(dot(L, U), dot(L, W), -dot(L, N));
  if (lI.z > 0.05 && sunOut > 0.0) {
    let e = h - lI * (h.z / lI.z);
    let sp = bPulse(e.x, -size.x * 0.5, size.x * 0.5, 0.05) * bPulse(e.y - sill, 0.0, size.y, 0.05);
    inside += alb * E * sp * sunOut * 0.5 * max(dot(nI, -lI), 0.2);
  }
  inside = mix(inside, skyA * 0.8, glow);
  let lit = amb + E * max(dot(L, N), 0.0) * sun;
  let tint = mix(vec3f(0.88, 0.97, 0.93), vec3f(0.97, 0.96, 0.92), pr2.y) * (0.85 + 0.3 * pr.z);
  var col = inside * (1.0 - F) * tint * (1.0 - dirt * 0.3) + refl * F * bU.k1.x * (1.0 - dirt * 0.3);
  col += bGGX(n, V, L, 0.06 + dirt * 0.2, vec3f(0.04)) * E * sun;
  col += vec3f(0.5, 0.48, 0.45) * (0.01 + 0.06 * dirt * dirt) * lit;
  if (gMode == 1u) {
    let cs = size / grid; let fw = max(gPx, 1e-4);
    let bx = max(bBand(q.x / cs.x + 0.012 / cs.x, 0.024 / cs.x, fw / cs.x), bBand(q.x / cs.x * 0.5 + 0.02 / cs.x, 0.04 / cs.x, fw / cs.x * 0.5));
    let by = bBand(q.y / cs.y + 0.012 / cs.y, 0.024 / cs.y, fw / cs.y);
    let fr = 1.0 - bPulse(q.x, 0.05, size.x - 0.05, fw) * bPulse(q.y, 0.05, size.y - 0.05, fw);
    col = mix(col, P.col.rgb * (amb * 0.7 + E * max(dot(L, N), 0.0) * sun * 0.85), clamp(max(max(bx, by), fr), 0.0, 1.0));
  }
  return col;
}
`;
