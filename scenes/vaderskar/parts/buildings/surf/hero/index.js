import { HEROES, TUNE, V2_OBJ } from './looks.js';
import { table } from './noise.js';
import * as extra from './glue-extra.js';
import { farPanels, FAR_WGSL } from './far.js';

export const both = true;

export const knobs = [1, 1, 1, 1];

const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

function pack(M, A, B, C, AW) {
  const { w, h, mul, add, ex, sx, sy, ao, sh } = M,
    x0 = M.ax - 4,
    n = w + 8;
  for (let j = 0; j < h; j++) {
    const row = (M.ay + j) * AW + M.ax;
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        q = k * 3,
        o = (row + i) * 4;
      A[o] = u8(mul[q] * 0.5);
      A[o + 1] = u8(mul[q + 1] * 0.5);
      A[o + 2] = u8(mul[q + 2] * 0.5);
      A[o + 3] = u8(ex[k]);
      B[o] = u8(Math.sqrt(Math.max(add[q], 0)));
      B[o + 1] = u8(Math.sqrt(Math.max(add[q + 1], 0)));
      B[o + 2] = u8(Math.sqrt(Math.max(add[q + 2], 0)));
      B[o + 3] = 255;
      C[o] = u8(sx[k] + 0.5);
      C[o + 1] = u8(sy[k] + 0.5);
      C[o + 2] = u8(ao[k]);
      C[o + 3] = u8(sh[k]);
    }
    for (const L of [A, B, C])
      for (let d = 1; d <= 4; d++)
        for (let a = 0; a < 4; a++) {
          L[(row - d) * 4 + a] = L[row * 4 + a];
          L[(row + w - 1 + d) * 4 + a] = L[(row + w - 1) * 4 + a];
        }
  }
  const top = (M.ay * AW + x0) * 4,
    bot = ((M.ay + h - 1) * AW + x0) * 4;
  for (const L of [A, B, C])
    for (let d = 1; d <= 4; d++) {
      L.copyWithin(top - d * AW * 4, top, top + n * 4);
      L.copyWithin(bot + d * AW * 4, bot, bot + n * 4);
    }
}

import * as MID from './midscale-run.js';
export async function load(env) {
  return MID.load(env, loadFaces);
}
async function loadFaces(env) {
  const list = env.panels.filter((P) => P.heroMap).sort((a, b) => b.heroMap.h - a.heroMap.h);
  const data = [];
  const AW = 2048,
    pad = 8;
  let x = pad,
    y = pad,
    row = 0;
  for (const P of list) {
    const M = P.heroMap;
    if (x + M.w + pad > AW) {
      x = pad;
      y += row + pad;
      row = 0;
    }
    M.ax = x;
    M.ay = y;
    x += M.w + pad;
    row = Math.max(row, M.h);
  }
  const AH = Math.max(64, Math.ceil((y + row + pad) / 16) * 16);
  const A = new Uint8Array(AW * AH * 4),
    B = new Uint8Array(AW * AH * 4),
    C = new Uint8Array(AW * AH * 4);
  new Uint32Array(A.buffer).fill(new Uint32Array(new Uint8Array([128, 128, 128, 0]).buffer)[0]);
  new Uint32Array(C.buffer).fill(new Uint32Array(new Uint8Array([128, 128, 255, 255]).buffer)[0]);
  for (const P of list) {
    const M = P.heroMap;
    pack(M, A, B, C, AW);
    const s = M.ppm;
    const at = data.length / 4,
      E = M.C.ease || [0, 0, 0],
      tint = M.C.tint || [1, 1, 1];
    data.push(
      ...(M.mean || [0, 0, 0]),
      M.C.v2 ? 1 : 0,
      E[0],
      E[1],
      E[2],
      M.C.meanL ?? 1,
      ...tint,
      M.C.flat ?? (M.kind === 3 && M.C.sheets ? M.C.sheen : 0),
    );
    if (M.C.v2) {
      const Q = M.keep;
      if (Q) data.push(...Q.now.mul, 1, ...Q.was.mul, M.C.shareGate ? 1 : 0, ...Q.was.add, 0, ...Q.now.add, 0);
      else data.push(...new Array(16).fill(0));
    }
    M.rec = [
      (M.ax - M.x0 * s) / AW,
      (M.ay - M.y0 * s) / AH,
      s / AW,
      s / AH,
      M.kind,
      M.C.gain ?? 1,
      at,
      M.C.own || (M.C.keep ?? 1) < 0.5 ? 1 : 0,
    ];
    env.setPanel(P.id, M.rec);
  }
  farPanels(env, list, data);
  for (const Q of list)
    if (Q.heroMap.C.shareGate && Q.heroMap.keep)
      for (const P of env.panels) {
        if (P.obj === Q.obj && P.kind === 32 && !P.heroMap && P.lN[0] * Q.lN[0] + P.lN[2] * Q.lN[2] > 0.9)
          env.setPanel(P.id, [0, 0, 0, 0, 5, 1, Q.heroMap.rec[6], 0]);
      }
  for (const b of env.objs) {
    const H = HEROES[b.name];
    if (H) {
      const t = TUNE[b.name] || {},
        v2 = V2_OBJ[b.name];
      env.setObj(b.index, [
        H.id,
        t.wall ?? 1,
        t.sat ?? 1,
        v2 ? 100 + (v2.gate ?? 1) : (t.shade ?? 1),
        t.trim ?? 1,
        t.stone ?? 1,
        t.glass ?? 1,
        t.roof ?? 1,
      ]);
    } else if (extra.tag) {
      const t = extra.tag(b);
      if (t) env.setObj(b.index, t);
    }
  }
  const T = table(),
    N = new Uint8Array(512 * 512 * 4);
  const [t0, t1, t2, t3] = T;
  for (let k = 0; k < 512 * 512; k++) {
    N[k * 4] = u8(t0[k]);
    N[k * 4 + 1] = u8(t1[k]);
    N[k * 4 + 2] = u8(t2[k]);
    N[k * 4 + 3] = u8(t3[k]);
  }
  return {
    data: data.length ? data : [0, 0, 0, 0],
    a: { width: AW, height: AH, data: [A, B, C], mips: 5 },
    b: { width: 512, height: 512, data: [N] },
  };
}

export const wgsl = /* wgsl */ `
fn heroN(uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f {
  return textureSampleGrad(heroB, xRep, uv * 0.125, 0, dx * 0.125, dy * 0.125);
}
fn heroTakes(mat: u32) -> bool { return mat >= 128u && mat < 144u; }

fn heroDirect(s: ptr<function, BS>, D: f32, L: vec3f) {
  let n = (*s).n; let have = dot(n, L);
  if (D <= 0.002) { (*s).sh = 0.0; return; }
  if (D > have) {
    let w = min(D, 0.999);
    let t = normalize(n - L * have + vec3f(1e-4, 2e-4, 3e-4));
    (*s).n = L * w + t * sqrt(max(1.0 - w * w, 0.0));
    (*s).sh = D / w;
  } else { (*s).sh = D / have; }
}

fn heroSurf(c: vec3f, mat: u32) -> BS {
  var s = bS(c, 0.8);
  let K = heroK();
  if (mat == 128u) {
    let A = heroP(0u); let uv = A.xy + gQ * A.zw;
    let a = textureSampleGrad(heroA, xClamp, uv, 0, gQx * A.zw, gQy * A.zw);
    let b = textureSampleGrad(heroA, xClamp, uv, 1, gQx * A.zw, gQy * A.zw);
    let r = textureSampleGrad(heroA, xClamp, uv, 2, gQx * A.zw, gQy * A.zw);
    let di = u32(heroP(1u).z); let E = heroD(di + 1u);
    s.alb = max(mix(heroD(di).rgb, b.rgb * b.rgb, K.x), vec3f(0.0)) * K.z * heroP(1u).y * heroD(di + 2u).rgb;
    s.rough = a.a; s.spec = 0.35;
    let sp = heroD(di + 2u).w;
    if (sp > 0.0) { s.spec = sp * mix(1.25, 0.7, bss(0.5, 0.74, a.a)); }
    let sl = (r.xy - 0.5) * K.y * select(1.0, 0.25, sp > 0.0);
    s.n = normalize(mix(gN, gP.n.xyz, E.y) + gP.u.xyz * sl.x + gP.v.xyz * sl.y);
    if (gAux < 0.5) { gGeo = gP.n.xyz; gFine = 0.0; gShOff = 0.3; }
    s.ao = clamp(mix(1.0, r.z, K.y), 0.2, 1.0); s.sh = clamp(mix(1.0, r.w, K.y), 0.0, 1.0);
    if (gAux > 0.5) { s.n = gN; s.alb *= 0.5; s.rough = 0.8; }
    else if (gAux > 0.1) { s.alb *= 0.7; s.ao *= 0.8; }
    gWetK = 0.0;
    return s;
  }
  bSetProj();
  let n = heroN(gPU * 3.0 + gSeed * 7.0, gPx2 * 3.0, gPy2 * 3.0);
  let f = heroN(gPU * 14.0 + gSeed * 3.0, gPx2 * 14.0, gPy2 * 14.0);
  if (mat == 129u) {
    let ru = bss(0.6, 0.9, n.z * 0.6 + f.x * 0.4 + gWear * 0.4) * 0.5;
    s.alb = mix(c, vec3f(0.13, 0.055, 0.025), ru * 0.7); s.rough = mix(0.5, 0.85, ru); s.metal = 0.3 * (1.0 - ru);
  } else if (mat == 130u) {
    let k = vec2f(0.5, 10.0); let w = heroN(gUV * k + gSeed * 9.0, gDx * k, gDy * k);
    let k2 = vec2f(1.5, 30.0); let w2 = heroN(gUV * k2 + gSeed * 5.0, gDx * k2, gDy * k2);
    s.alb = c * (0.65 + 0.5 * w.x + 0.2 * w2.y); s.rough = 0.9; s.spec = 0.4;
    s.n = normalize(gN + xB() * (w.x - 0.5) * 0.5);
  } else if (mat == 131u) {
    let q = gUV + gSeed * 13.0;
    let n1 = heroN(q * 2.0, gDx * 2.0, gDy * 2.0); let n2 = heroN(q * 9.0, gDx * 9.0, gDy * 9.0);
    var col = c * (0.8 + 0.4 * n1.x + 0.25 * (n2.y - 0.5));
    let li = bss(0.65, 0.8, n1.w * 0.7 + n2.z * 0.3 + gN.y * 0.1) * gWear;
    col = mix(col, vec3f(0.3, 0.27, 0.2), li * 0.5);
    s.alb = col; s.rough = 0.9; s.spec = 0.4;
    s.n = normalize(gN + (xT() * (n1.y - 0.5) + xB() * (n1.z - 0.5)) * 0.35 + (xT() * (n2.x - 0.5) + xB() * (n2.z - 0.5)) * 0.25);
  } else if (mat == 132u) {
    s.alb = c * (0.8 + 0.4 * n.x); s.rough = 0.45 + 0.25 * f.x; s.metal = 0.5;
    s.alb = mix(s.alb, vec3f(0.12, 0.06, 0.03), bss(0.7, 0.9, n.z) * gWear);
  } else {
    let k = vec2f(0.6, 8.0); let w = heroN(gUV * k + gSeed * 9.0, gDx * k, gDy * k);
    s.alb = c * (0.8 + 0.35 * w.x); s.rough = gRoughIn; s.spec = 0.6;
    s.alb = mix(s.alb, vec3f(0.16, 0.13, 0.1), bss(0.75, 0.9, w.y + gWear * 0.4) * 0.8);
  }
  return s;
}

fn heroGlass(col: vec3f) -> vec3f {
  let O = heroO(0u);
  if (O.x < 0.5 || O.x > 3.5) { return col; }
  let k = heroO(1u).z;
  let round = gKind0 != 7u;
  var R: vec3f; var F = 0.0; var prZ = 0.0;
  if (round) {
    R = reflect(-gV, normalize(gN + vec3f(0.0, 0.25, 0.0)));
  } else {
    let size = xSize(); let grid = select(max(gP.prof.xy, vec2f(1.0)), vec2f(6.0, 2.0), O.x == 3.0);
    let cs = size / grid; let cell = floor(gQ / cs); let cf = fract(gQ / cs);
    let pr = bH3(cell + 21.0, gP.n.w); prZ = pr.z;
    let w = heroN(gQ * 3.0 + pr.xy * 8.0, gQx * 3.0, gQy * 3.0);
    let t = (pr.xy - 0.5) * vec2f(0.08, 0.12) + (w.xy - 0.5) * 0.05 + (cf - 0.5) * 0.06;
    let n = normalize(gP.n.xyz + gP.u.xyz * t.x + gP.v.xyz * (t.y + 0.06));
    let nv = max(dot(n, gV), 0.05);
    F = min(0.12 + 0.88 * pow(1.0 - nv, 5.0) * 1.3, 0.9);
    R = reflect(-gV, n);
  }
  let e = bEnv(gO, gW, R, select(0.03, 0.1, round));
  if (round) { return mix(vec3f(bLum(e)), e, 0.4) * 0.08 + hAmb(gW, gN) * 0.02; }
  let refl = mix(vec3f(bLum(e)), e, 0.75);
  return col * (1.0 - 0.3 * k) + refl * F * k * (0.6 + 0.8 * prZ);
}

fn heroBarge(s0: BS, c: vec3f, k: f32) -> BS {
  var s = s0;
  let hs = select(1.0, -1.0, dot(cross(gWx, gWy), gN) < 0.0);
  let Tu = xT() * hs; let Bv = xB() * hs;
  let sd = gSeed * 17.0;
  let k1 = vec2f(0.6, 9.0); let gr = heroN(gUV * k1 + sd, gDx * k1, gDy * k1);
  let k2 = vec2f(1.5, 20.0); let gf = heroN(gUV * k2 + sd * 1.3, gDx * k2, gDy * k2);
  let k3 = vec2f(0.9, 3.0); let sl = heroN(gUV * k3 + sd * 0.7, gDx * k3, gDy * k3);
  let lp = xLocal();
  let rake = step(0.3, abs(Tu.y)) * step(abs(Tu.y), 0.95);
  let along = max(3.1 - abs(lp.z), 0.0) * 1.28 + 0.1;
  let hw = max(gExt, 0.02);
  let wide = step(0.03, gExt);
  let ac = clamp(gUV.y / hw, -1.0, 1.0) * select(-1.0, 1.0, Bv.y > 0.0);
  let foot = (1.0 - bss(0.2, 0.9 + 1.0 * sl.x, along + (gr.y - 0.5) * 0.6)) * rake;
  let lowE = (1.0 - bss(-1.0, 0.0, ac + (gr.x - 0.5) * 0.6)) * wide * step(0.3, abs(Bv.y));
  let joint = (1.0 - bss(0.0, 0.35, abs(along - 2.1 - gSeed * 0.5) + (gr.z - 0.5) * 0.2)) * rake;
  var col = vec3f(0.46, 0.43, 0.37) * k * (0.9 + 0.16 * fract(gSeed * 7.7));
  col *= 0.84 + 0.28 * gr.x + 0.14 * (gf.y - 0.5) + 0.14 * (sl.y - 0.5);
  let film = clamp(0.3 + (sl.z - 0.5) * 1.0 + (gr.w - 0.5) * 0.7 + foot * 0.6 + lowE * 0.4 + joint * 0.3, 0.0, 1.0);
  col = mix(col, col * vec3f(0.68, 0.66, 0.62), film * 0.7);
  let loss = foot * 0.8 + lowE * bss(0.4, 0.65, sl.x) * 0.6 + joint * 0.4;
  let bare = bss(0.5, 0.7, loss + (gr.z * 0.6 + gf.x * 0.4 - 0.5) * 0.8);
  col = mix(col, vec3f(0.2, 0.175, 0.145) * (0.8 + 0.4 * gf.z), bare * 0.75);
  let jw = max(0.006, gPx);
  col *= 1.0 - 0.3 * (1.0 - bss(0.0, jw, abs(along - 2.1 - gSeed * 0.5))) * rake * min(1.0, 0.012 / jw);
  s.alb = col; s.rough = 0.75; s.spec = 0.5;
  s.n = normalize(gN + Bv * ((gf.y - 0.5) * 0.3 + (gr.x - 0.5) * 0.3 + ac * 0.1 * wide));
  return s;
}

${FAR_WGSL}
fn heroPost(s0: BS, c: vec3f, mat: u32) -> BS {
  let O = heroO(0u);
  if (O.x < 0.5 || mat >= 128u) { return s0; }
  var s = s0;
  let K = heroK(); let O1 = heroO(1u);
  let A = heroP(0u); let B = heroP(1u);
  if (O.x <= 3.5) {
    ${FAR_WGSL ? '  if (heroFarTakes(B, mat)) { return heroFar(s, mat, A, B, O, O1); }' : ''}
    let onWall = B.x == 1.0 && mat == 1u && gMode == 0u;
    let onRoof = B.x == 2.0 && mat == 4u;
    if (onWall || onRoof) {
      let uv = A.xy + gQ * A.zw;
      let a = textureSampleGrad(heroA, xClamp, uv, 0, gQx * A.zw, gQy * A.zw);
      let b = textureSampleGrad(heroA, xClamp, uv, 1, gQx * A.zw, gQy * A.zw);
      let r = textureSampleGrad(heroA, xClamp, uv, 2, gQx * A.zw, gQy * A.zw);
      let sl = (r.xy - 0.5) * K.y;
      let inside = dot(gW - gP.o.xyz, gP.n.xyz);
      let N = gP.n.xyz; let L = hSunDir();
      var doFine = false; var fineP = vec3f(0.0);
      if (onWall) {
        var base = bSat(s.alb, O.z) * O.y;
        let E = heroD(u32(B.z) + 1u);
        let ek = E.xyz;
        if (inside > 0.12 || inside < -0.1) { s.alb = base; return s; }
        if (B.w > 0.5) {
          let k = vec2f(0.6, 12.0); let w = heroN(gUV * k + gSeed * 9.0, gDx * k, gDy * k);
          var col = max(mix(heroD(u32(B.z)).rgb, b.rgb * b.rgb, K.x), vec3f(0.0)) * (0.93 + 0.14 * w.x) * O.y * B.y;
          let side = gAux > 0.4 && gAux < 0.75;
          if (side) { col *= 0.85; }
          s.alb = col; s.rough = 1.0; s.spec = 0.15; s.sheen = 0.15;
          s.sh = clamp(mix(1.0, r.w, K.y), 0.0, 1.0); s.ao = clamp(mix(1.0, r.z, K.y), 0.2, 1.0);
          s.n = normalize(gN + gP.u.xyz * sl.x + gP.v.xyz * sl.y + gP.u.xyz * (w.y - 0.5) * 0.06);
          return s;
        }
        let jd = a.a * 2.0;
        if (gMean.w > 0.5) { base = mix(base, bSat(gMean.rgb, O.z) * O.y, ek.x); }
        var col = base * a.rgb * 2.0 + b.rgb * b.rgb;
        if (heroD(u32(B.z)).w > 0.5 && gMean.w > 0.5) {
          let di = u32(B.z); let m0 = bSat(gMean.rgb, O.z) * O.y;
          let now = m0 * heroD(di + 3u).rgb + heroD(di + 6u).rgb; let was = m0 * heroD(di + 4u).rgb + heroD(di + 5u).rgb;
          col *= clamp(was / max(now, vec3f(1e-4)), vec3f(0.6), vec3f(1.6));
        }
        s.alb = max(mix(base, col, K.x), vec3f(0.0)) * B.y * heroD(u32(B.z) + 2u).rgb;
        if (s.sh < 1.0) { s.sh = mix(1.0, s.sh, clamp(jd, 0.0, 1.0)); }
        s.sh = mix(s.sh, 1.0, ek.z) * clamp(mix(1.0, r.w, K.y), 0.0, 1.0);
        s.ao = mix(mix(1.0, s.ao, clamp(jd, 0.3, 1.0)), 1.0, ek.z) * clamp(mix(1.0, r.z, K.y), 0.2, 1.0);
        gAOv = mix(gAOv, 1.0, ek.z);
        s.n = normalize(mix(s.n, N, ek.y) + gP.u.xyz * sl.x + gP.v.xyz * sl.y);
        if (ek.y > 0.0) {
          gGeo = N;
          if (gFine > 0.5 && dot(N, L) > 0.0) { doFine = true; fineP = gW + N * 0.06; }
        }
        s.rough = max(s.rough, 0.9); s.spec = min(s.spec, 0.4);
      } else {
        let E = heroD(u32(B.z) + 1u);
        let ek = E.xyz;
        var alb = s.alb;
        if (gMean.w > 0.5) { alb = mix(alb, gMean.rgb, ek.x); }
        let base = alb * O1.w * K.w;
        let full = base * a.rgb * 2.0 + b.rgb * b.rgb * O1.w * K.w;
        let flatc = select(base, base * a.rgb * 2.0 + heroD(u32(B.z)).rgb * O1.w * K.w, B.w > 0.5);
        s.alb = max(mix(flatc, full, K.x), vec3f(0.0)) * B.y * heroD(u32(B.z) + 2u).rgb;
        if (ek.y > 0.0 && gMean.w > 0.5 && dot(N, L) > 0.0) {
          let D = max(dot(s.n, L), 0.0) * s.sh;
          s.n = normalize(mix(s.n, N, ek.y) + gP.u.xyz * sl.x + gP.v.xyz * sl.y);
          heroDirect(&s, mix(D, gMeanL.x * E.w, ek.y), L);
          s.ao = mix(s.ao, gMeanL.y, ek.z);
          gGeo = N; gAOv = mix(gAOv, 1.0, ek.z);
          if (gFine > 0.5) { doFine = true; fineP = gW + L * (0.12 / max(dot(N, L), 0.3)); }
        } else {
          s.n = normalize(s.n + gP.u.xyz * sl.x + gP.v.xyz * sl.y);
          let fl = heroD(u32(B.z) + 2u).w;
          if (fl > 0.0) {
            s.ao = mix(s.ao, 0.95, fl); gAOv = mix(gAOv, 1.0, fl * 0.6); s.n = normalize(mix(s.n, N, fl * 0.4));
            s.spec *= 1.0 - fl;
          }
        }
        s.ao *= clamp(mix(1.0, r.z, K.y), 0.2, 1.0); s.sh *= clamp(mix(1.0, r.w, K.y), 0.0, 1.0);
        s.rough = mix(s.rough, 0.97, a.a);
      }
      if (doFine) { s.sh *= bFine(gO, fineP, N); gFine = 0.0; gShOff = 0.3; }
      return s;
    }
  }
  let needProj = O.x > 3.5
  || (mat == 69u && O.x == 2.0 && gKind0 == 0u && abs(gAux - 0.5) < 0.05)
  || ((mat == 2u || mat == 69u) && !(mat == 2u && O.x == 1.0 && O.w > 50.0 && gKind0 == 0u) && bLum(c) > 0.3)
  || ((mat == 7u || mat == 64u) && !(mat == 64u && O.x == 1.0 && O.w > 50.0));
  if (needProj) { bSetProj(); }
  if (O.x > 3.5) {
    let n = heroN(gPU * 2.0, gPx2 * 2.0, gPy2 * 2.0);
    let k = vec2f(6.0, 0.6); let st = heroN(gPU * k, gPx2 * k, gPy2 * k);
    var col = bSat(s.alb, O.z) * O.y;
    col *= 0.8 + 0.3 * n.x + 0.15 * (st.y - 0.5);
    col = mix(col, col * vec3f(0.75, 0.7, 0.6), bss(0.5, 0.9, st.z) * O.w);
    s.alb = col; s.rough = max(s.rough, 0.6);
    return s;
  }
  if (mat == 1u) {
    var col = bSat(s.alb, O.z) * O.y;
    if (O.x == 1.0 && O.w > 50.0 && (gKind0 == 32u || gKind0 == 1u)) {
      col *= O.w - 100.0;
      if (B.x == 1.0 || B.x == 5.0 || B.x == 11.0) {
        let di = u32(B.z); let was = heroD(di + 4u);
        if (was.w > 0.5) { col = col * was.rgb + heroD(di + 5u).rgb; }
      }
    }
    if (O.x == 3.0) {
      let k = vec2f(0.5, 9.0); let w = heroN(gUV * k + gSeed * 9.0, gDx * k, gDy * k);
      let k2 = vec2f(0.25, 2.0); let w2 = heroN(gUV * k2 + gSeed * 4.0, gDx * k2, gDy * k2);
      let up = bss(0.1, 0.7, gN.y);
      col *= 0.9 + 0.16 * w.x + 0.08 * (w2.y - 0.5);
      col = mix(col, vec3f(0.5, 0.13, 0.075), clamp(0.12 + up * 0.2 + (w2.z - 0.5) * 0.3, 0.0, 0.5) * K.x);
      var e = 0.0; if (gExt > 0.01) { e = 1.0 - bss(0.0, 0.03, gExt - abs(gUV.y)); }
      col = mix(col, vec3f(0.24, 0.13, 0.085), bss(0.8, 0.95, w.y * 0.6 + w2.x * 0.4 + e * 0.2) * 0.5 * K.x);
      s.n = normalize(s.n + xB() * (w.x - 0.5) * 0.15 * K.y);
      s.rough = 0.92;
    }
    s.alb = col;
  } else if (mat == 69u && O.x == 2.0 && gKind0 == 0u && abs(gAux - 0.5) < 0.05) {
    let n = heroN(gPU * 1.5, gPx2 * 1.5, gPy2 * 1.5);
    s.alb = select(vec3f(0.2, 0.2, 0.2), vec3f(0.3, 0.3, 0.29), bLum(c) > 0.2) * (0.85 + 0.3 * n.x);
    s.rough = 0.6; s.metal = 0.2; s.spec = 0.6;
  } else if (mat == 2u && O.x == 1.0 && O.w > 50.0 && gKind0 == 0u) {
    s = heroBarge(s, c, O1.x);
  } else if (mat == 64u && O.x == 1.0 && O.w > 50.0) {
    s.alb = bSat(mix(c * 0.95, s.alb, 0.75), 0.85) * O1.y;
    s.n = normalize(mix(gN, s.n, 0.8));
  } else if (mat == 2u || mat == 69u) {
    if (bLum(c) > 0.3) {
      let n = heroN(gPU * 1.5 + gSeed * 5.0, gPx2 * 1.5, gPy2 * 1.5);
      let k = vec2f(0.7, 10.0); let w = heroN(gUV * k + gSeed * 9.0, gDx * k, gDy * k);
      var col = s.alb * O1.x * vec3f(1.0, 0.98, 0.94) * (0.86 + 0.2 * n.x);
      col = mix(col, vec3f(0.2, 0.17, 0.14), bss(0.78, 0.9, w.y * 0.55 + n.z * 0.5) * 0.7 * K.x);
      s.alb = col; s.rough = max(s.rough, 0.6);
    }
  } else if (mat == 7u || mat == 64u) {
    let n = heroN(gPU * 2.5 + gSeed * 5.0, gPx2 * 2.5, gPy2 * 2.5);
    let f = heroN(gPU * 11.0 + gSeed * 3.0, gPx2 * 11.0, gPy2 * 11.0);
    let kc = select(1.0, 0.5, O.x == 1.0);
    var col = select(s.alb, mix(s.alb, c * 0.9, 0.5), O.x == 1.0) * O1.y * (1.0 + (gSeed - 0.5) * 0.5 * kc) * (1.0 + (n.x - 0.5) * 0.4 * kc);
    col *= mix(vec3f(1.06, 0.98, 0.92), vec3f(0.95, 1.0, 1.05), fract(gSeed * 7.3));
    let li = bss(0.66, 0.78, n.w * 0.65 + f.z * 0.35 + gN.y * 0.1);
    col = mix(col, vec3f(0.34, 0.34, 0.28) * O1.y, li * 0.55 * K.x * kc);
    s.alb = col;
    s.n = normalize(s.n + (gPT * (n.y - 0.5) + gPB * (n.z - 0.5)) * 0.5 * K.y * kc);
  } else if (mat == 4u) {
    s.alb *= O1.w;
  } else if (mat == 5u && O.x == 1.0 && gKind0 == 4u) {
    s.alb = mix(s.alb, vec3f(0.8, 0.13, 0.07), 0.6) * K.z;
  } else if (O.x == 3.0 && O.w > 50.0 && (mat == 3u || mat == 22u) && gKind0 == 8u) {
    let sd = gSeed * 23.0;
    let k1 = vec2f(1.2, 22.0); let g1 = heroN(gUV * k1 + sd, gDx * k1, gDy * k1);
    let k2 = vec2f(2.5, 45.0); let g2 = heroN(gUV * k2 + sd * 1.7, gDx * k2, gDy * k2);
    let k3 = vec2f(1.6, 6.0); let g3 = heroN(gUV * k3 + sd * 0.6, gDx * k3, gDy * k3);
    let hw = max(gExt, 0.03); let ed = hw - abs(gUV.y); let jw = max(0.006, gPx * 0.8);
    if (gP.misc.z < 0.5) {
      let q = gQ / xSize();
      let pr = bH3(vec2f(floor(gSeed * 255.0), 3.0), 0.5);
      var col = vec3f(0.014, 0.0135, 0.014) * (0.85 + 0.3 * pr.x) * (0.8 + 0.4 * g1.x);
      let rub = (1.0 - bss(0.05, 0.4, length((q - vec2f(0.85, 0.5)) * vec2f(1.0, 1.5)))) * 0.5 + (1.0 - bss(0.0, 0.4, q.y)) * 0.6;
      let k4 = vec2f(0.9, 34.0); let g4 = heroN(gUV * k4 + sd * 2.1, gDx * k4, gDy * k4);
      let lines = g4.y * 0.6 + g2.x * 0.4;
      let zone = g3.z * 0.5 + rub * 0.35 + (pr.y - 0.5) * 0.3 + (1.0 - bss(0.0, 0.03, ed)) * 0.2;
      let worn = bss(0.69, 0.84, lines * 0.8 + zone * 0.5);
      col = mix(col, vec3f(0.075, 0.07, 0.066) * (0.7 + 0.6 * g2.y), worn * 0.65);
      col *= 1.0 - 0.5 * (1.0 - bss(0.0, jw * 1.5, ed));
      s.alb = col; s.rough = 0.95; s.spec = 0.15; s.ao = 1.0;
      s.n = normalize(gN + gP.v.xyz * (g1.x - 0.5) * 0.15);
    } else {
      let lp = xLocal(); let pr = bH3(vec2f(floor(gSeed * 255.0), 9.0), 0.3);
      let tread = bss(0.5, 0.9, gN.y);
      let path = 1.0 - bss(0.1, 0.6, abs(lp.x + 0.03) + (g3.x - 0.5) * 0.25);
      let low = 1.0 - bss(-0.3, -0.05, lp.y + (g3.y - 0.5) * 0.15);
      let back = 1.0 - bss(8.7, 9.1, lp.z + (g3.z - 0.5) * 0.2);
      let k5 = vec2f(1.0, 12.0); let g5 = heroN(gUV * k5 + sd, gDx * k5, gDy * k5);
      var col = mix(vec3f(0.21, 0.16, 0.125), vec3f(0.27, 0.255, 0.24), clamp(0.4 + (pr.x - 0.5) * 0.9 + path * tread * 0.5 + (g5.z - 0.5) * 0.6, 0.0, 1.0));
      col *= (0.65 + 0.65 * pr.y) * (0.6 + 0.75 * g5.x) * (0.85 + 0.3 * g2.y);
      col = mix(col, col * vec3f(1.2, 1.17, 1.12), path * tread * 0.7);
      let damp = clamp(low * 0.8 + (1.0 - path) * 0.6 * bss(0.3, 0.7, g3.w) + back * 0.6 + (1.0 - tread) * 0.2, 0.0, 1.0);
      col = mix(col, col * vec3f(0.5, 0.5, 0.42), damp * 0.85);
      col *= 0.8 + 0.4 * clamp(bLum(s0.alb) / max(bLum(c), 0.01), 0.5, 1.5) * 0.67;
      let seg = floor((gUV.x + pr.z) / 0.6); let sf = fract((gUV.x + pr.z) / 0.6);
      let ch = bH3(vec2f(seg, floor(gSeed * 255.0)), 0.41);
      let cw = max(0.004, gPx * 0.6);
      let chk = (1.0 - bss(cw * 0.5, cw * 1.5, abs(gUV.y - (ch.x - 0.5) * hw * 1.2 + (g1.w - 0.5) * 0.01))) * step(0.45, ch.y) * sin(clamp(sf / (0.5 + 0.5 * ch.z), 0.0, 1.0) * 3.14159);
      col *= 1.0 - 0.6 * chk * min(1.0, 0.012 / cw);
      col *= 1.0 - 0.45 * (1.0 - bss(0.0, jw * 1.8, ed));
      s.alb = col; s.rough = 0.92; s.spec = 0.3;
      s.n = normalize(s.n + xB() * ((g5.x - 0.5) * 0.4 + (gUV.y / hw) * (pr.z - 0.5) * 0.4));
    }
  } else if (O.x == 3.0 && (mat == 3u || mat == 22u)) {
    let k = vec2f(0.5, 10.0); let w = heroN(gUV * k + gSeed * 9.0, gDx * k, gDy * k);
    if (gKind0 == 8u && gP.misc.z < 0.5) {
      let q = gQ / xSize();
      let k2 = vec2f(0.8, 3.0); let w2 = heroN(gUV * k2 + gSeed * 5.0, gDx * k2, gDy * k2);
      let k3 = vec2f(1.2, 22.0); let w3 = heroN(gUV * k3 + gSeed * 3.0, gDx * k3, gDy * k3);
      var col = vec3f(0.02, 0.019, 0.019) * (0.8 + 0.45 * gSeed) * (0.75 + 0.5 * w.x);
      let rub = (1.0 - bss(0.05, 0.35, length((q - vec2f(0.85, 0.53)) * vec2f(1.0, 1.6)))) * 0.7 + (1.0 - bss(0.0, 0.3, q.y)) * 0.6;
      let jw = max(0.006, gPx * 0.8);
      let ed = gExt - abs(gUV.y);
      let worn = bss(0.55, 0.85, w2.z * 0.5 + w.y * 0.3 + w3.x * 0.2 + rub * 0.3 + (1.0 - bss(0.0, 0.03, ed)) * 0.15 + (gSeed - 0.5) * 0.15);
      col = mix(col, vec3f(0.075, 0.064, 0.054) * (0.7 + 0.6 * w3.y), worn * 0.6);
      col *= 1.0 - 0.55 * (1.0 - bss(0.0, jw * 1.5, ed));
      s.alb = col; s.rough = 0.85; s.spec = 0.3; s.ao = 1.0;
      s.n = normalize(gN + xB() * (w.x - 0.5) * 0.2);
    } else {
      s.alb *= 0.85 + 0.3 * w.x;
      s.n = normalize(s.n + xB() * (w.x - 0.5) * 0.25 * K.y);
    }
  }
  return s;
}
`;
