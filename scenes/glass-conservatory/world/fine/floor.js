import { STONE, MOSS, GRIT, MICRO, CLUMP } from './floor-gen.js';
import { WIDE_HELP, WIDE_PRE, WIDE_COL, WIDE_MOSS, WIDE_POST, WIDE_LIT } from './floor-wide.js';

const un = (v) => (v >= 6 ? v - 8 : v);

function flags(r) {
  const M = new Map();
  for (const o of r.objects) {
    const g = o.geometry;
    if (!g?.wind || !g.uv || !g.position || !/^(pave|j8n_flags)$/.test(o.material?.name || '')) continue;
    if (o.visible === false) continue;
    const { position: P, normal: N, uv: U, wind: W } = g,
      n = P.length / 3,
      step = n > 100000 ? 3 : 1;
    let T = null;
    if (o.material.name === 'j8n_flags') {
      const src = Object.values(o.material).find((v) => typeof v === 'string' && v.includes('j8FlagsT = array'));
      const m = src && /j8FlagsT\s*=\s*array<vec4f,\s*\d+>\(([\s\S]*?)\);/.exec(src);
      if (!m) continue;
      T = [...m[1].matchAll(/vec4f\(([^)]*)\)/g)].map((x) => x[1].split(',').map(Number));
    }
    for (let v = 0; v < n; v += step) {
      let tag = W[v * 4],
        a,
        b,
        la,
        lb;
      if (N[v * 3 + 1] < 0.9) continue;
      if (T) {
        if (tag < -50) continue;
        const A = T[Math.min(T.length / 3 - 1, Math.max(0, Math.trunc(-tag - 0.5))) * 3];
        tag = A[0];
        la = A[1];
        lb = A[2];
        a = U[v * 2];
        b = U[v * 2 + 1];
      } else {
        if (tag > -3.5) continue;
        a = un(U[v * 2]);
        b = un(W[v * 4 + 1]);
        la = a + un(U[v * 2 + 1]);
        lb = b + un(W[v * 4 + 3]);
      }
      if (!(la > 0.05 && lb > 0.05 && la < 6 && lb < 6)) continue;
      const id = Math.floor(-tag - 4);
      let f = M.get(id);
      if (!f)
        M.set(
          id,
          (f = {
            id,
            age: Math.min(1, Math.max(0, (-tag - 4.1 - id) / 0.8)),
            la,
            lb,
            n: 0,
            s: new Float64Array(14),
            wear: 0,
            x0: P[v * 3],
            z0: P[v * 3 + 2],
          }),
        );
      const x = P[v * 3] - f.x0,
        z = P[v * 3 + 2] - f.z0,
        s = f.s;
      s[0] += x;
      s[1] += z;
      s[2] += x * x;
      s[3] += x * z;
      s[4] += z * z;
      s[5] += a;
      s[6] += a * x;
      s[7] += a * z;
      s[8] += b;
      s[9] += b * x;
      s[10] += b * z;
      f.n++;
      f.wear += Math.min(1, Math.max(0, -W[v * 4 + 2] - 1));
    }
  }
  const out = [];
  for (const f of M.values()) {
    if (f.n < 6) continue;
    const s = f.s,
      n = f.n,
      mx = s[0] / n,
      mz = s[1] / n;
    const xx = s[2] / n - mx * mx,
      xz = s[3] / n - mx * mz,
      zz = s[4] / n - mz * mz,
      det = xx * zz - xz * xz;
    if (det < 1e-8) continue;
    const fit = (k) => {
      const m = s[k] / n,
        cx = s[k + 1] / n - m * mx,
        cz = s[k + 2] / n - m * mz,
        gx = (zz * cx - xz * cz) / det,
        gz = (xx * cz - xz * cx) / det;
      return [gx, gz, m - gx * mx - gz * mz];
    };
    const A = fit(5),
      B = fit(8);
    const d2 = A[0] * B[1] - A[1] * B[0];
    if (Math.abs(d2) < 0.2) continue;
    const ox = (-A[2] * B[1] + B[2] * A[1]) / d2,
      oz = (-B[2] * A[0] + A[2] * B[0]) / d2;
    const corners = [
      [0, 0],
      [f.la, 0],
      [f.la, f.lb],
      [0, f.lb],
    ].map(([a, b]) => {
      a -= A[2];
      b -= B[2];
      return [f.x0 + (a * B[1] - b * A[1]) / d2, f.z0 + (b * A[0] - a * B[0]) / d2];
    });
    out.push({ ...f, o: [f.x0 + ox, f.z0 + oz], A, B, corners, wear: f.wear / n });
  }
  return out;
}

function layoutOf(F) {
  if (!F.length) return null;
  const cell = 0.25;
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (const f of F) {
    const xs = f.corners.map((c) => c[0]),
      zs = f.corners.map((c) => c[1]);
    f.bb = [Math.min(...xs) - 0.03, Math.min(...zs) - 0.03, Math.max(...xs) + 0.03, Math.max(...zs) + 0.03];
    x0 = Math.min(x0, f.bb[0]);
    z0 = Math.min(z0, f.bb[1]);
    x1 = Math.max(x1, f.bb[2]);
    z1 = Math.max(z1, f.bb[3]);
  }
  const nx = Math.ceil((x1 - x0) / cell),
    nz = Math.ceil((z1 - z0) / cell),
    base = 2 + nx * nz;
  const L = new Float32Array((base + F.length * 3) * 4),
    cnt = new Uint8Array(nx * nz);
  L.set([x0, z0, cell, nx, nz, base, 0, 0]);
  F.forEach((f, i) => {
    L.set([f.o[0], f.o[1], f.A[0], f.A[1], f.B[0], f.B[1], f.la, f.lb, f.id, f.age, f.wear, 0], (base + i * 3) * 4);
    for (let j = Math.floor((f.bb[1] - z0) / cell); j <= Math.min(nz - 1, Math.floor((f.bb[3] - z0) / cell)); j++)
      for (let k = Math.floor((f.bb[0] - x0) / cell); k <= Math.min(nx - 1, Math.floor((f.bb[2] - x0) / cell)); k++) {
        const c = j * nx + k;
        if (cnt[c] < 4) L[(2 + c) * 4 + cnt[c]++] = i + 1;
      }
  });
  return { L, x0, z0, cell, nx, nz, cnt, n: F.length };
}

const HELP = /* wgsl */ `
fn floorK(i: i32) -> f32 { return max(1.0 + ftK(i), 0.0); }
fn floorCol(c: vec3f, k: f32) -> vec3f { return max(vec3f(1.0) + (c - 1.0) * k, vec3f(0.1)); }
// Moss coverage: the old field v (0 at its middle) cut along the growth rank of cushions and shoots.
fn floorCut(v: f32, m: FtS, spread: f32, soft: f32) -> f32 { let r = m.extra / max(m.k, 1e-3) - 0.0; let s2 = soft * 1.5 + 0.04; return smoothstep(-s2, s2, v - (r - 0.5) * spread); }
fn floorFoot(dx: vec2f, dy: vec2f) -> f32 { let a = length(dx); let b = length(dy); return max(min(a, b), max(a, b) * 0.35) * ftFix(); }
var<private> flS: FtS; var<private> flW: f32; var<private> flN: f32; var<private> flCut: f32;
var<private> flM: FtS; var<private> flG: FtS; var<private> flGot: u32; var<private> flUnder: vec2f; var<private> flHand: f32; var<private> flAx: vec2f; var<private> flFine: f32;
var<private> flRel: vec2f; var<private> flRelM: vec2f;

fn flMarch(id: i32, p: vec2f, f: f32, sc: f32, depth: f32, mid: f32, v: vec3f, lit: f32, slide: f32) -> vec4f {
  let Q = ftQ2(); let k = Q.x * (1.0 - smoothstep(Q.w * 0.4, Q.w, f));
  if (k <= 0.0) { return vec4f(0.0); }
  let o = ftHold(id, p, f, sc); if (o.k <= 0.0) { return vec4f(0.0); }
  let sun = F.sunDir.xzy;
  let m = ftMarch(o, p, vec3f(v.xz * slide, v.y), sun, depth, mid, i32(Q.z), lit) * (k * o.k);
  return m;
}

var<private> flV: vec3f; var<private> flEdge: f32; var<private> flLit: f32; var<private> flGritK: f32 = 1.0; var<private> flMossK: f32 = 1.0;
fn flGather(p0: vec2f, f: f32, want: u32) {
  var p = p0;
  let need = want & ~flGot; if (need == 0u) { return; }
  if (flGot == 0u) { flS = ftNone(); flM = ftNone(); flG = ftNone(); }
  flGot |= need | 8u;
  if ((need & 1u) != 0u) {
    let ex = ftQ().y;
    if (flV.y > 0.0) { let m = flMarch(FT_floorStone, p, f, 1.6667, 0.008, 0.5, flV, flLit, 0.4 * smoothstep(0.04, 0.12, flEdge)); p += m.xy; flRel = m.zw * 0.45; }
    for (var i = 0; i < select(1, 2, ex > 0.0 && f > 0.001); i++) { let b = ftSample(FT_floorStone, p + flAx * (0.5 * f32(i)), f);
      if (i == 0) { flS = b; } else { let w = 0.5 * ex * b.k * flS.k * smoothstep(0.001, 0.0016, f);
        flS.color = mix(flS.color, b.color, w); flS.slope = mix(flS.slope, b.slope, w); flS.cavity = mix(flS.cavity, b.cavity, w); } }
    let ik = 1.0 / max(flS.k, 1e-3);
    flW = saturate((flS.extra * ik - 0.1) / 0.8); flN = flS.k * (1.0 - smoothstep(0.002, 0.008, f)) * min(floorK(5), 1.0); }
  if ((need & 6u) == 0u) { return; }
  var cl = ftNone(); var mi = ftNone();
  let mr = 0.0004 * ftQ().z; let micro = 1.0 - smoothstep(mr * 0.6, mr, f);
  if (flV.y > 0.0 && (need & 2u) != 0u) {
    let big = smoothstep(0.0008, 0.0018, f); var m = vec4f(0.0);
    for (var i = 0; i < 2; i++) { let w = select(1.0 - big, big, i == 1); if (w <= 0.0) { continue; }
      m += flMarch(select(FT_floorMoss, FT_floorClump, i == 1), p, f, 1.0, select(0.01, 0.025, i == 1), 0.5, flV, flLit, 0.5) * w; }
    p = p0 + m.xy; flRelM = m.zw * 0.7; }
  for (var i = 0; i < 4; i++) {
    var id = FT_floorMoss; var bit = 2u;
    switch i { case 1: { id = FT_floorClump; } case 2: { id = FT_floorGrit; bit = 4u; } case 3: { id = select(FT_floorGritFine, FT_floorMossFine, (need & 2u) != 0u); bit = select(0u, 6u, micro > 0.0); } default: {} }
    if ((need & bit) == 0u) { continue; }
    let a = ftTile(id, p, f);
    switch i { case 0: { flM = a; } case 1: { cl = a; } case 2: { flG = a; } default: { mi = a; mi.color = mix(vec3f(1.0), a.color, micro); mi.slope = a.slope * micro; } }
  }
  if ((need & 2u) != 0u) {
    var m = flM; flFine = (m.extra / max(m.k, 1e-3) - 0.5) * m.k; if (m.k > 0.0) { m.color *= mi.color; m.slope += mi.slope; }
    if (cl.k > 0.0) {
      let w = mix(0.6, 1.0, smoothstep(0.0005, 0.0018, f));
      let r0 = m.extra / max(m.k, 1e-3); let r1 = cl.extra / max(cl.k, 1e-3);
      let k = max(m.k, cl.k); let wc = mix(1.0, w, m.k);
      m.color *= mix(vec3f(1.0), cl.color, wc);
      m.slope += cl.slope * wc;
      m.cavity = mix(m.cavity, cl.cavity, wc * (1.0 - 0.6 * m.k));
      m.extra = saturate(mix(r0, r1, wc * 0.8 + 0.2 * (1.0 - m.k))) * k; m.k = k; }
    if (flMossK < 1.0) { m.color = mix(vec3f(1.0), m.color, flMossK); m.slope *= flMossK; m.cavity = mix(1.0, m.cavity, flMossK); m.extra *= flMossK; m.k *= flMossK; flFine *= flMossK; flRelM *= flMossK; }
    flM = m; }
  if ((need & 4u) != 0u && flG.k > 0.0) { flG.color *= mi.color; flG.slope += mi.slope;
    if (flGritK < 1.0) { flG.color = mix(vec3f(1.0), flG.color, flGritK); flG.slope *= flGritK; flG.cavity = mix(1.0, flG.cavity, flGritK); flG.extra *= flGritK; flG.rough *= flGritK; flG.k *= flGritK; } }
}
__GET__
fn floorShade(g: vec2f) -> f32 { return clamp(-dot(g, normalize(F.sunDir.xz + 1e-4)) * 1.1, -0.35, 0.35); }

fn flBlur(d: vec2f, k: f32, to: f32) -> vec2f { return d * max(1.0, k * to / max(length(d), 1e-6)); }
`;
const CHIPS = /* wgsl */ `
fn flc_pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w;
}
fn flc_u(c: vec2i, seed: u32) -> u32 {
  return flc_pcg((bitcast<u32>(c.x) * 0x8da6b343u) ^ flc_pcg((bitcast<u32>(c.y) * 0xd8163841u) ^ (seed * 0xcb1ab31fu)));
}
fn flc_hash(c: vec2i, seed: u32) -> vec4f {
  let a = flc_u(c, seed); let b = flc_pcg(a ^ 0x68e31da4u);
  return vec4f(f32(a & 0xffffu), f32(a >> 16u), f32(b & 0xffffu), f32(b >> 16u)) / 65535.0;
}
fn flc_h1(c: vec2i, seed: u32) -> f32 { return f32(flc_u(c, seed) >> 8u) / 16777216.0; }
fn flcJag(x: f32, s: u32) -> f32 {
  let i = floor(x); let c = i32(i); return mix(flc_h1(vec2i(c, 0), s), flc_h1(vec2i(c + 1, 0), s), x - i) - 0.5;
}

fn flChipAt(l: vec2f, sz: vec2f, p: vec2f, id: f32, age: f32, h3z: f32, f: f32) -> f32 {
  let s = u32(id) * 7919u + 13u; var reachC = 0.0;
  { let e0 = min(l, sz - l); let edge = min(e0.x, e0.y); if (edge >= 0.2) { return 0.0; } }
  let e1 = min(l, sz - l); let edge = min(e1.x, e1.y);
  {
    let e2 = min(l, sz - l); let onX = e2.x < e2.y;
    let side = select(select(2, 3, l.y > sz.y * 0.5), select(0, 1, l.x > sz.x * 0.5), onX);
    let along = select(l.x, l.y, onX);
    let guard = smoothstep(0.15, 0.4, distance(p, vec2f(-2.961, -19.286)));
    let dmg = (0.35 + 0.3 * h3z * (0.6 + age)) * guard;
    let cs = 0.22; let c0 = floor(along / cs - 0.5);
    let jag = flcJag(along / 0.014 + f32(side) * 50.0, s + 90u) * 0.2 * (1.0 - smoothstep(0.004, 0.012, f)) + flcJag(along / 0.04 + f32(side) * 20.0, s + 94u) * 0.3;
    for (var i = 0; i <= 1; i++) {
      let r = flc_hash(vec2i(i32(c0) + i, side), s + 91u);
      if (r.x > dmg) { continue; }
      let at = (c0 + f32(i) + 0.3 + 0.4 * r.y) * cs;
      let dep = 0.035 + 0.045 * r.z * r.z; let wid = min(dep * (1.2 + 0.8 * r.w), 0.14);
      let u = (along - at) / wid; if (abs(u) > 1.0) { continue; }
      let uu = abs(u + 0.35 * (r.w - 0.5) * (1.0 - abs(u)));
      let prof = min(1.0, max(1.0 - uu, 0.0) * 1.5);
      reachC = max(reachC, dep * prof * (1.0 + jag));
    }
    let cr = flc_hash(vec2i(select(0, 1, l.x > sz.x * 0.5) + select(0, 2, l.y > sz.y * 0.5), 9), s + 92u);
    if (cr.x < dmg * 1.3) {
      let dep = 0.07 + 0.05 * cr.y; let far2 = max(e2.x, e2.y);
      reachC = max(reachC, (dep - far2 * (0.7 + 0.3 * cr.z)) * (1.0 + jag * 0.5));
    }
    reachC = clamp(reachC, 0.0, 0.12) * (1.0 - smoothstep(0.16, 0.2, edge));
  }
  return reachC;
}
`;
const LAZY = `fn flStone(p: vec2f, f: f32) -> FtS { flGather(p, f, 1u); return flS; }
fn flMoss(p: vec2f, f: f32) -> FtS { flGather(p, f, 2u); return flM; }
fn flGrit(p: vec2f, f: f32) -> FtS { flGather(p, f, 4u); return flG; }`;
const HELD = `fn flStone(p: vec2f, f: f32) -> FtS { return flS; }
fn flMoss(p: vec2f, f: f32) -> FtS { return flM; }
fn flGrit(p: vec2f, f: f32) -> FtS { return flG; }`;

function entry(code) {
  const head = /fn materialSurface\(si0: SurfaceIn\) -> Surface \{\s*fxFlagsOn = [^;]*;/;
  if (!head.test(code) || !code.includes('fn srfSoilAMap(') || !code.includes('j8FlagsT = array')) return null;
  return code.replace(
    head,
    (m) => `${m}
  { let fp0 = si0.wp.xz; let fdx = dpdx(fp0); let fdy = dpdy(fp0); let ff = floorFoot(fdx, fdy); var want = 0u;
    flAx = select(fdy, fdx, dot(fdx, fdx) > dot(fdy, fdy));
    if (si0.wp.y < 0.3 && ff > 0.0) {
      let fq = ftQ2(); var lean = 0.0;
      if (fq.y > 0.0) { lean = smoothstep(fq.y * 0.55, fq.y * 1.5, distance(si0.wp, F.camPos.xyz)); }
      if (fq.x > 0.0 && ff < fq.w && si0.n.y > 0.5) {
        flV = si0.v; flLit = saturate(sunShadowCheap(si0.wp + vec3f(0.0, 0.1, 0.0)) * 4.0);
      }
      if (fxFlagsOn && gVary.x < -50.0) { want = 6u; }
      else if (gVary.x < -3.5 || fxFlagsOn) {
        var e = 0.0;
        if (fxFlagsOn) { e = si0.extra.w; } else {
          let raw = vec4f(si0.uv, gVary.yw); let d = raw - step(vec4f(6.0), raw) * 8.0;
          e = min(min(d.x, d.y), min(d.z, d.w));
        }
        want = 1u; flEdge = e;
        if (e < 0.6) { want |= 2u; }
        if (lean < 1.0) { let gr = 0.1 * ftQ().z; var gk = 1.0 - smoothstep(gr * 0.6, gr, e);
          let inner = smoothstep(-0.7, -0.1, ftQ().x);
          if (gk < 1.0 && inner > 0.0) {
            gk = max(gk, inner * max(smoothstep(0.1, 0.2, srfSoilAMap(fp0, ff).y), smoothstep(0.45, 0.55, srfNaveFloorA(fp0).y)));
          }
          gk *= 1.0 - lean;
          if (gk > 0.0) { want |= 4u; flGritK = gk; } }
      } else if (si0.n.y > 0.5 && lean < 1.0) { want = 6u; flGritK = 1.0 - lean; flMossK = flGritK; }
    }
    flGather(fp0, ff, want | 8u);
}`,
  );
}
const ed = (code, H) => {
  const o = { c: code };
  o.rep = (a, b, opt) => {
    o.c = H.sub(o.c, a, b, opt);
  };
  return o;
};

function pave(all, H) {
  if (!all.includes('let hrC = c;')) return all;
  if (!all.includes('let E = fxE;')) {
    const m = /var E = ([^;]*);\s*if \(!fxFlagsOn\) \{\s*E = (srfNaveFloorEdge\(l\));\s*\}/.exec(all);
    const one = !m && !all.includes('fxFlagsOn') && /let E = ((?:spdEdgeSet|srfNaveFloorEdge)\(l\));/.exec(all);
    if (one) {
      all =
        all
          .replace(one[0], `let fxE = ${one[1]};\nlet E = fxE;`)
          .replace('let h0r = srfNaveFloorRim(E.x, C);', 'let h0r = srfNaveFloorRim(fxE.x, C);')
          .replace(
            'if (E.x < o.arris * 1.2 + 0.005 || C.x < 0.03) {',
            'if (fxE.x < o.arris * 1.2 + 0.005 || C.x < 0.03) {',
          ) + '\nconst fxFlagsOn = false;\nconst j8FlagsCut = 0.0;\n';
    } else {
      if (!m) {
        H.miss.push('let E = fxE;');
        return all;
      }
      all = all.replace(m[0], `var fxE = ${m[1]}; if (!fxFlagsOn) { fxE = ${m[2]}; }\nlet E = fxE;`);
    }
  }
  const at = Math.max(0, all.lastIndexOf('fn ', all.indexOf('var g = transpose(o.R)'))),
    code = all.slice(at);
  const o = ed(code, H),
    rep = o.rep;
  rep(
    'let E = fxE;',
    `let fF = floorFoot(nfW.dx, nfW.dy);
    let fS = flStone(p, fF); var fM = ftNone(); var fG = ftNone();
    let fK = flN * (1.0 - 0.3 * hfC) * mix(0.75, 0.8, flW);

    let fCe = min(l, o.sz - l); let fCx = fCe.x < fCe.y;
    let fCo = select(vec2f(0.0, select(-1.0, 1.0, l.y > o.sz.y * 0.5)), vec2f(select(-1.0, 1.0, l.x > o.sz.x * 0.5), 0.0), fCx);
    let fCw = max(0.002, fp * 1.0);
    let fCr = flChipAt(l, o.sz, p, o.id, age, o.h3.z, fF) * fS.k * min(floorK(7), 1.5) * (1.0 - select(select(nfCut.x, nfCut.y, l.x > o.sz.x * 0.5), select(nfCut.z, nfCut.w, l.y > o.sz.y * 0.5), !fCx)) * guard * (1.0 - hfC) * dry;
    let fCn = select(fCr * 0.45, 0.0, fxFlagsOn);
    let E = vec3f(fxE.x - fCn, max(fxE.y, smoothstep(0.004, 0.02, fCr)), fxE.z);
    let fCd = max(fCr - fCn, 0.0);
    let fChip = (1.0 - smoothstep(fCd - fCw, fCd + fCw, E.x)) * smoothstep(0.006, 0.018, fCr);
    let fCf = saturate(E.x / max(fCd, 0.005));
    flCut = fChip;${WIDE_PRE}`,
  );
  rep(
    /c \*= mix\(1\.0, mix\(heirFit_house\(\), heirFit_wing\(\), wg\), 1\.0 - 0\.5 \* moss\);/,
    (m) => `${WIDE_POST}
    { let fCv = dot(toW * fCo, normalize(si.v.xz + 1e-4));
    let fCt = mix(1.0, 1.3, smoothstep(0.0, 0.6, fCf)) * (1.0 + 0.12 * fCface + 0.1 * fCv);
    let fCb = max(luma(c), luma(hrC) * 1.1) * fCt;
    c = mix(c, fCb * vec3f(1.12, 1.0, 0.82), fChip * (1.0 - joint) * (1.0 - moss));
}
    ${m}`,
  );
  rep(
    'let h0r = select(srfNaveFloorRim(E.x, C), 0.0, fxFlagsOn);',
    'let h0r = select(srfNaveFloorRim(fxE.x, C), 0.0, fxFlagsOn);',
    true,
  );
  rep(
    'if (!fxFlagsOn && (E.x < o.arris * 1.2 + 0.005 || C.x < 0.03)) {',
    'if (!fxFlagsOn && (fxE.x < o.arris * 1.2 + 0.005 || C.x < 0.03)) {',
    true,
  );
  rep('let fxSun = kR > 0.0', 'let fxSun = flN < 0.7 && kR > 0.0', true);
  rep(
    'if (kR > 0.0 && mid > 0.0 && dry > 0.05 && sunShadowCheap',
    'if (flN < 0.7 && kR > 0.0 && mid > 0.0 && dry > 0.05 && sunShadowCheap',
    true,
  );
  rep(
    'if (tk > 0.01) {\nlet q = srfNaveFloorTTex(l);',
    'if (tk > 0.01 && fK < 0.7) {\nlet q = srfNaveFloorTTex(l);',
    true,
  );
  rep(
    'TM = srfNaveFloorTap(q, 47, dx, dy);',
    'TM = srfNaveFloorTap(q, 47, dx, dy);\n{ let fk2 = smoothstep(0.3, 0.7, fK); TH = mix(TH, vec4f(0.5, 0.5, 0.5, 0.62), fk2); TM = mix(TM, vec4f(0.5, 0.0, 0.0, 0.0), fk2); }',
    true,
  );
  rep(/let cav = (saturate\(\(0\.58 - H\.w\)[^;]*);/, (_, e) => `let cav = ${e} * (1.0 - 0.8 * fK);`);
  rep(/let low = (saturate\(\(0\.45 - H\.z\)[^;]*);/, (_, e) => `let low = ${e} * (1.0 - 0.7 * fK);`);
  rep('let cutD = TM.g * tk;', 'let cutD = TM.g * tk * (1.0 - fK);');
  rep(
    'var g = transpose(o.R) * (sl + sg) + transpose(o.tR) * stl;',
    `
    let fU = saturate(max(flUnder.x, flUnder.y)) * (1.0 - fChip); let fKc = 1.05 * floorK(0) * (1.0 - 0.3 * hfC) * (1.0 - fU); let fKr = 1.05 * floorK(1) * (1.0 - 0.3 * hfC) * (1.0 - fU);
    var g = transpose(o.R) * (sl * (1.0 - 0.6 * fK) + sg * (1.0 - 0.8 * fK)) + transpose(o.tR) * stl * (1.0 - fK);`,
  );
  rep('var c = s.albedo;\nlet damp', 'sh *= 1.0 - smoothstep(0.0, 0.7, flN);\nvar c = s.albedo;\nlet damp');
  rep(
    'let M = srfNaveFloorTap(tq, 41, tdx, tdy);',
    'let M = srfNaveFloorTap(tq, 41, flBlur(tdx, fK, 0.012), flBlur(tdy, fK, 0.012));',
    true,
  );
  rep(
    'let M2 = srfNaveFloorTap(tq2, 41, R2 * nfF.dx / sc2, R2 * nfF.dy / sc2);',
    'let M2 = srfNaveFloorTap(tq2, 41, flBlur(R2 * nfF.dx / sc2, fK, 0.008), flBlur(R2 * nfF.dy / sc2, fK, 0.008));',
    true,
  );
  rep('c *= 1.0 + (Gm.r - 0.5) * hfQ', 'c *= 1.0 + (1.0 - 0.8 * fK) * (Gm.r - 0.5) * hfQ', true);
  rep(
    'c *= 1.0 - mix(0.2, 0.12, wg) * hfQ * Gm.g',
    'c *= 1.0 - (1.0 - 0.8 * fK) * mix(0.2, 0.12, wg) * hfQ * Gm.g',
    true,
  );
  rep('(TM.r - 0.5) * 0.5 * tk;', '(TM.r - 0.5) * 0.5 * tk * (1.0 - fK);', true);
  rep(/let scr = (saturate\(M\.b[^;]*);/, (_, e) => `let scr = ${e} * (1.0 - 0.7 * fK);`, true);
  rep(
    'let hfD = smoothstep(0.42, 0.58, hfD0)',
    'let hfD = mix(smoothstep(0.42, 0.58, hfD0), smoothstep(0.25, 0.8, hfD0 - (0.5 - H.z) * 0.4 + (flW - 0.5) * -0.1) * 0.75, fK)',
    true,
  );
  rep(
    'let walk = smoothstep(0.2, 0.8, w + nB.x * 0.2);',
    'let walk = smoothstep(0.2, 0.8, w + nB.x * 0.2 + (flW - 0.5) * 0.4 * fS.k);',
    true,
  );
  rep(
    /let soil = smoothstep\(0\.72, 0\.92 \+ fp \* 6\.0, ([^;]*)\) \* (saturate\(kz\)[^;]*);/,
    (_, e, k) => `let fSv = ${e};
    var soil = smoothstep(0.72, 0.92 + fp * 6.0, fSv) * ${k};
    if (fSv > 0.5 || E.x < 0.01) { fG = flGrit(p, fF);
      soil = mix(soil, smoothstep(-0.08, 0.1, fSv - 0.83 + (fG.extra / max(fG.k, 1e-3) - 0.5) * 0.15) * ${k}, fG.k * 0.6); }
    soil *= 1.0 - fChip;`,
  );
  rep(/let sc = (vec3f\(0\.07[^;]*);/, (_, e) => `let sc = floorCol(fG.color, floorK(3)) * (${e});`);
  rep(
    'let hrC = c;',
    `let fThru = 1.0 - smoothstep(0.002, 0.0045, fF);
    c *= floorCol(fS.color, fKc * (1.0 - 0.5 * pool * (1.0 - fThru)) * (1.0 - soil));
    let fOwn = fract(vec3f(o.h.x * 5.31 + o.h3.y * 2.17, o.h2.y * 7.77 + h4.x * 3.1, o.h3.z * 4.13 + o.h.z * 6.7)) - 0.5;
    let fFar = smoothstep(0.0005, 0.0025, fF);
    let fOk = ftG(0).x * min(floorK(4), 2.0) * mix(0.7, 1.5, fFar) * (1.0 - 0.6 * hfC) * (1.0 - 0.5 * pool) * (1.0 - fU) * (1.0 - soil);
    ${WIDE_COL}
    let fCface = dot(toW * fCo, normalize(sun.xz + 1e-4));

    g -= fCo * 0.7 * fChip;
    r += (0.08 - 0.12 * flW + 0.08 * fChip) * fS.k * min(fKr, 1.0) + fOwn.z * 0.2 * fOk;
    let hrC = c;`,
  );
  rep(/let jc = (mix\([^;]*);/, (_, e) => `let jc = floorCol(fG.color, floorK(3)) * (${e});`);
  rep('let hrBed = mix(', 'let hrBed = floorCol(fG.color, floorK(3)) * mix(', true);
  rep(
    /let moss = ([^;]*smoothstep\(0\.1, 0\.35 \+ fp \* 8\.0, mv\)[^;]*);/,
    (_, e) => `var moss = ${e};
    let fEd = max(E.x, 0.0); let fGrow = saturate(mix(0.15, 0.3, fFar) + gv * 0.8 + B.x * 0.5 - walk * 0.4 + corner * 0.6) * (1.0 - 0.3 * wg);
    let fReach = (0.02 + mix(0.14, 0.2, fFar) * fGrow) * 0.85 * min(floorK(6), 2.0);
    if ((gv > 0.1 && mv > -1.2) || fEd < fReach * 1.6 || flHand > 0.0) { fM = flMoss(p, fF);
      if (fM.k > 0.0) { let fRest = ${e.replace(/smoothstep\(0\.1, 0\.35 \+ fp \* 8\.0, mv\)/g, '1.0')};
        let fRest2 = ${e.replace(/smoothstep\(0\.1, 0\.35 \+ fp \* 8\.0, mv\) \* smoothstep\(0\.1, 0\.3, gv\)/g, '1.0')};
        let fA = floorCut(mv + mix(0.05, 0.0, fFar) - fp * 4.0, fM, mix(1.8, 2.0, fFar), 0.03 + min(fp, 0.01) * 15.0) * fRest;
        let fB = floorCut((mix(0.3, 0.15, fFar) - fEd / max(fReach, 0.005)) * 0.8, fM, mix(1.6, 2.2, fFar), 0.03 + min(fp, 0.01) * 8.0) * fRest2 * step(0.001, fReach) * (1.0 - smoothstep(mix(0.24, 0.13, fFar), mix(0.3, 0.2, fFar), min(fCe.x, fCe.y)));
        moss = mix(moss, max(max(fA, fB), flHand * (1.0 - smoothstep(mix(0.3, 0.12, fFar), mix(0.4, 0.2, fFar), fEd))), fM.k); } }
    var fwFringe = 0.0; { let fRest3 = ${e.replace(/smoothstep\(0\.1, 0\.35 \+ fp \* 8\.0, mv\) \* smoothstep\(0\.1, 0\.3, gv\)/g, '1.0')}; ${WIDE_MOSS} }
    moss *= 1.0 - 0.85 * fChip;`,
  );
  rep(
    /let mc = (mix\([^;]*);/,
    (_, e) => `let mc0 = floorCol(fM.color, floorK(2)) * (${e});

    let mc = mix(mc0, luma(mc0) * vec3f(1.0, 1.03, 0.62), fFar * fM.k * 0.35);`,
  );
  rep(
    'gw = mix(gw, mg, max(moss, joint * 0.7));',
    `gw += fS.slope * fKr * (1.0 - soil * 0.6);
    let fMg = mg * (1.0 - 0.5 * fM.k) + fM.slope * floorK(2); let fJg = mg * (1.0 - 0.5 * fG.k) + fG.slope * floorK(3);
    if (fU > 0.0) { fM = flM; gw += fM.slope * flUnder.x * floorK(2) + flG.slope * flUnder.y * floorK(3); }
    gw = mix(gw, mix(fJg, fMg, moss), max(moss, joint * 0.7));
    gw += fS.slope * fKr * pool * 0.8 * fThru;`,
  );
  rep(
    'ind += hrInd;',
    `ind += hrInd;
    let fMo = max(moss, flUnder.x);
    { let rl = mix(flRel, flRelM, fMo) * dry; sh = max(sh, rl.x * 0.8); ind += 0.06 * ftQ2().x * fS.k - rl.y * 0.8; }
    ind += fChip * (0.15 * fCface + 0.1);
    sh = max(sh, fChip * saturate(-fCface * 1.2) * 0.5);
    ind += ((fS.cavity - 1.0) * 1.0 + 0.1 * fS.k) * fKr * (1.0 - cover) + floorShade(fS.slope * fKr) * 0.5 * (1.0 - cover);
    ind += ((fM.cavity - 1.0) * 0.9 + 0.2 * fM.k + floorShade(fM.slope) * 0.5) * fMo * floorK(2) + ((fG.cavity - 1.0) * 0.8 + 0.2 * fG.k) * joint * (1.0 - moss);`,
  );
  rep(
    /let sp = \(/,
    'let sp = ((0.18 * flW - 0.08) * fS.k * min(fKr, 1.0) - fOwn.z * 0.3 * fOk) * (1.0 - cover) * dry + (',
    true,
  );
  rep(
    'let cav = j8FlagsA.y;\nlet sh = j8FlagsA.z;',
    'let cav = j8FlagsA.y * (1.0 - 0.7 * flCut);\nlet sh = j8FlagsA.z * (1.0 - 0.6 * flCut);',
    true,
  );
  if (code.includes('let grit = saturate(si.extra.y + nB.y * 0.6);')) {
    rep(
      /let moss = smoothstep\(0\.1, 0\.4, gv \+ \(Cv\.z - 0\.5\) \* 0\.5\) \* ([^;]*)\* 0\.5;/,
      (_, e) => `let fV = gv + (Cv.z - 0.5) * 0.5; let fRest = ${e} * 1.0;
      var moss = smoothstep(0.1, 0.4, fV) * fRest * 0.5;
      let fF = floorFoot(dx, dy); let fG = flGrit(p, fF); var fM = ftNone();
      c *= floorCol(fG.color, floorK(3));
      if (gv > 0.1) { fM = flMoss(p, fF);
        moss = mix(moss, floorCut((fV - 0.4) * 2.5, fM, 1.0, 0.04) * fRest * 0.95, fM.k); }`,
    );
    rep(
      'c = mix(c, mix(vec3f(0.022, 0.03, 0.01)',
      'c = mix(c, floorCol(fM.color, floorK(2)) * mix(vec3f(0.022, 0.03, 0.01)',
    );
    rep(
      'n = norm_safe(si.n - vec3f(g.x, 0.0, g.y) * 0.7);',
      'let fg = g * 0.7 * (1.0 - 0.5 * fG.k) + mix(fG.slope, fM.slope, moss); n = norm_safe(si.n - vec3f(fg.x, 0.0, fg.y));',
    );
    rep('ind = (crumb - 0.4) * 0.3;', 'ind = (crumb - 0.4) * 0.3 + (fG.cavity - 1.0) * 0.8 + 0.2 * fG.k;');
  }
  rep(
    'gInd = am.ind + am.sp * mix(0.3, 1.0, b.rough);',
    WIDE_LIT + '\ngInd = am.ind + am.sp * mix(0.3, 1.0, b.rough);',
  );
  return all.slice(0, at) + o.c;
}

function curb(code, H) {
  if (!code.includes('fn srfNaveFloorMoss(')) return code;
  const o = ed(code, H),
    rep = o.rep;
  rep(
    'let cav = saturate((0.6 - H.w) * 5.0);',
    `let fTop = smoothstep(0.6, 0.85, si.n.y); let fF = floorFoot(dpdx(si.wp.xz), dpdy(si.wp.xz));
var fS = ftNone(); var fM = ftNone();
if (fTop > 0.0) {
  fS = ftSample(FT_floorStone, si.wp.xz, fF); fS.color = mix(vec3f(1.0), fS.color, fTop); fS.slope *= fTop;
  fS.k *= fTop;
}
let cav = saturate((0.6 - H.w) * 5.0);`,
  );
  rep(
    'let gv = fr.T * g.x + fr.B * g.y;',
    'c *= floorCol(fS.color, floorK(0)); let gv = fr.T * g.x + fr.B * g.y + vec3f(fS.slope.x, 0.0, fS.slope.y) * floorK(1);',
  );
  rep(
    /let moss = smoothstep\(0\.5, 0\.6, ([^;]*)\);/,
    (_, e) => `let fV = ${e};
var moss = smoothstep(0.5, 0.6, fV);
if (fV > 0.3 && fTop > 0.0) {
  fM = flMoss(si.wp.xz, fF); fM.color = mix(vec3f(1.0), fM.color, fTop); fM.slope *= fTop;
  fM.cavity = mix(1.0, fM.cavity, fTop);
  moss = mix(moss, floorCut((fV - 0.55) * 3.0, fM, 1.0, 0.04), fM.k * fTop); fM.k *= fTop;
}`,
  );
  rep(
    'c = mix(c, srfNaveFloorMoss(Cm.r + (Cv.z - 0.5) * 0.8), moss);',
    'c = mix(c, floorCol(fM.color, floorK(2)) * srfNaveFloorMoss(Cm.r + (Cv.z - 0.5) * 0.8), moss);',
  );
  rep(
    'let mv = cw.T * mg.x + cw.B * mg.y;',
    'let mv = (cw.T * mg.x + cw.B * mg.y) * (1.0 - 0.5 * fM.k) + vec3f(fM.slope.x, 0.0, fM.slope.y);',
  );
  rep(
    'ind = mix(ind, (Cv.z - 0.6) * 0.8, moss);',
    'ind = mix(ind, (Cv.z - 0.6) * 0.8 + (fM.cavity - 1.0) * 0.9 + 0.2 * fM.k, moss);',
  );
  rep(
    'var moss = 1.0;',
    `var moss = 1.0; let fF = floorFoot(dx * cs, dy * cs); let fG = flGrit(si.wp.xz, fF); let fM = flMoss(si.wp.xz, fF);`,
  );
  rep('c = si.col.rgb * (0.45 + 1.3 * cr);', 'c = si.col.rgb * (0.45 + 1.3 * cr) * floorCol(fG.color, floorK(3));');
  rep(
    'moss = smoothstep(0.4, 0.7, si.extra.y + (Cv.z - 0.5) * 0.4);',
    'moss = mix(smoothstep(0.4, 0.7, si.extra.y + (Cv.z - 0.5) * 0.4), floorCut((si.extra.y + (Cv.z - 0.5) * 0.4 - 0.55) * 3.0, fM, 1.0, 0.04), fM.k);',
  );
  rep('c = mix(c, mc, moss);', 'c = mix(c, mc * floorCol(fM.color, floorK(2)), moss);');
  rep(
    'n = norm_safe(si.n - vec3f(mg.x, 0.0, mg.y));',
    'let fg = mg * (1.0 - 0.5 * fM.k) + mix(fG.slope, fM.slope, moss); n = norm_safe(si.n - vec3f(fg.x, 0.0, fg.y));',
  );
  rep(
    'ind = mix(ind, (Cv.z - 0.6) * 1.0, moss);',
    'ind = mix(ind, (Cv.z - 0.6) * 1.0 + (fM.cavity - 1.0) * 0.9 + 0.2 * fM.k, moss);',
  );
  return o.c;
}

const OLD = /mk = smoothstep\(0\.46, 0\.7, (m0 \+ \(cu - 0\.5\) \* 0\.5[^;]*?)\) \* (smoothstep\(0\.0, 0\.25, moss\));/;
function old(code, H, soil) {
  const i = code.search(OLD);
  if (i < 0) return code;
  const a = code.lastIndexOf('fn ', i),
    b = code.indexOf('return s;', i);
  const o = ed(code.slice(a, b), H),
    rep = o.rep;
  if (!soil) {
    rep(
      'let a0 = tN(rp, rx * fsB, ry * fsB);',
      `if (up && gVary.x < -3.5 && wp.y < 0.2) { flStone(wp.xz, floorFoot(dpdx(wp.xz), dpdy(wp.xz))); }
let a0 = tN(rp, flBlur(rx * fsB, flN, 0.02), flBlur(ry * fsB, flN, 0.02));`,
      true,
    );
    rep(
      'let c0 = tC(rp, rx * fsB, ry * fsB);',
      'let c0 = tC(rp, flBlur(rx * fsB, flN, 0.02), flBlur(ry * fsB, flN, 0.02));',
      true,
    );
    rep(
      'let a1 = tN(bq, bx * fsB, by * fsB);\\nlet c1 = tC(bq, bx * fsB, by * fsB);',
      `let a1 = tN(bq, flBlur(bx * fsB, flN, 0.012), flBlur(by * fsB, flN, 0.012));
let c1 = tC(bq, flBlur(bx * fsB, flN, 0.012), flBlur(by * fsB, flN, 0.012));`,
      true,
    );
    rep(
      'alb *= 1.0 + (st1 * 0.7 + st2 * 0.35) * (1.0 - 0.5 * nfQ);',
      'alb *= 1.0 + (st1 * 0.7 + st2 * 0.35) * (1.0 - 0.5 * nfQ) * (1.0 - 0.5 * flN);',
      true,
    );
  }
  rep(
    'var n = Q.n;',
    `var n = Q.n; let fF = floorFoot(dpdx(wp.xz), dpdy(wp.xz)); let fUp = select(0.0, 1.0, up && wp.y < 0.3);
    ${soil ? 'var fG = ftNone(); if (fUp > 0.0) { fG = flGrit(wp.xz, fF); alb *= floorCol(fG.color, floorK(3)); n = ftBend(n, vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), fG.slope * 0.8 * floorK(3)); ao *= 1.0 + (fG.cavity - 1.0) * 0.8 + 0.15 * fG.k; }' : ''}`,
  );
  rep(
    OLD,
    (_, e, k) => `mk = smoothstep(0.46, 0.7, ${e}) * ${k}; var fM = ftNone();
    if (fUp > 0.0) { fM = flMoss(wp.xz, fF); mk = mix(mk, floorCut((${e} - 0.55) * 3.0, fM, 1.0, 0.04 + fF * 20.0) * ${k}, fM.k); }`,
  );
  rep('alb = mix(alb, mc, mk);', 'alb = mix(alb, mc * floorCol(fM.color, floorK(2)), mk);');
  rep(
    'ao = mix(ao, 0.65 + 0.5 * cu, mk);',
    'ao = mix(ao, 0.65 + 0.5 * cu + (fM.cavity - 1.0) * 0.8 + 0.2 * fM.k, mk);',
  );
  rep(
    /(n = norm_safe\(mix\(n, norm_safe\(si\.n \+ \(mt[^;]*;)/,
    (_, e) => `${e} n = ftBend(n, vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), fM.slope * mk * floorK(2));`,
  );
  return code.slice(0, a) + o.c + code.slice(b);
}
function fill(code, H) {
  return H.sub(
    code,
    /c = mix\(c, (mix\(vec3f\(0\.025, 0\.036, 0\.011\), vec3f\(0\.07, 0\.09, 0\.026\), Cm\.r\)), (smoothstep\(0\.1, 0\.3, gv\)) \* ([^;]*)\);/,
    (_, mc, m, k) =>
      `let fF = floorFoot(nfW.dx, nfW.dy); let fG = flGrit(p, fF); var fM = ftNone(); var fMk = ${m};
    if (gv > 0.05) { fM = flMoss(p, fF); fMk = mix(fMk, floorCut((gv - 0.2) * 4.0, fM, 1.0, 0.04), fM.k); }
    c = mix(c * floorCol(fG.color, floorK(3)), ${mc} * floorCol(fM.color, floorK(2)), fMk * ${k});`,
    true,
  );
}

function under(code, H) {
  const o = ed(code, H),
    rep = (a, b) => o.rep(a, b, true);
  rep(
    'let m = srfM(f, 0, 0.32, off);',
    'var m = vec4f(0.5); if (flN < 0.99) { m = mix(srfM(f, 0, 0.32, off), m, 0.85 * flN); }',
  );
  rep('s.n = srfBump(s.n, f, h, 0.55 * g);', 's.n = srfBump(s.n, f, h, 0.55 * g * (1.0 - 0.8 * flN));');
  rep(
    'hfS = srfShadow(f, si.n, 0, 0.32, off, h.z, 0.002) * 0.5 * g;',
    'if (flN < 0.7) { hfS = srfShadow(f, si.n, 0, 0.32, off, h.z, 0.002) * 0.5 * g * (1.0 - smoothstep(0.0, 0.7, flN)); }',
  );
  rep(
    /let t0 = min\(saturate\(smoothstep\(0\.2 - mw, 0\.2 \+ mw, mv\) \* ([^;]*?)\) \* 0\.9, 0\.98\);/,
    (_, k) => `var fM = ftNone(); var fT = smoothstep(0.2 - mw, 0.2 + mw, mv); var fTk = 0.9;
    if (mv > -1.3) { fM = flMoss(p, floorFoot(dpdx(p), dpdy(p))); let fTf = smoothstep(0.0005, 0.0025, floorFoot(dpdx(p), dpdy(p))); fT = mix(fT, floorCut(mv - mix(0.25, 0.33, fTf), fM, mix(2.2, 1.8, fTf), 0.03 + fe * 20.0), fM.k); fTk = mix(0.9, 0.95, fM.k); }
    let t0 = min(saturate(fT * ${k}) * fTk, 0.98);`,
  );
  rep(
    'moss = 1.0 - pow(1.0 - t0, 0.5 * (gm + 1.0));',
    `moss = 1.0 - pow(1.0 - t0, 0.5 * (gm + 1.0));
    if (fM.k > 0.0 && gVary.x < -3.5 && si.n.y > 0.5 && srfNaveFloorK() >= 1.0) { flHand = saturate(fT * saturate(run * (1.0 - 0.5 * pool) * 1.3)) * min(pbK, 1.0) * fM.k; moss *= 1.0 - fM.k; }`,
  );
  rep(
    /let mc = (mix\(vec3f\(0\.024, 0\.032, 0\.012\)[^;]*);/,
    (_, e) => `let mc = floorCol(fM.color, floorK(2)) * (${e}); flUnder.x = moss * min(pbK, 1.0);`,
  );
  rep(
    /cov = saturate\((\(?M3\.y \* 1\.25[^;]*)\) \* 4\.0\) \* saK;/,
    (_, e) => `let fV = ${e}); var fG = ftNone(); cov = saturate(fV * 4.0) * saK;
    if (fV > -0.3) { fG = flGrit(si.wp.xz, floorFoot(dpdx(si.wp.xz), dpdy(si.wp.xz))); cov = mix(cov, smoothstep(0.0, 0.25, fV + (fG.extra / max(fG.k, 1e-3) - 0.5) * 0.2) * saK, fG.k * 0.8); flUnder.y = cov; }`,
  );
  rep(
    /(s\.albedo = mix\(s\.albedo, )(vec3f\(0\.05, 0\.037, 0\.027\)[^;]*?)(, cov \* 0\.95\);)/,
    (_, a, e, b) => `${a}floorCol(fG.color, floorK(3)) * (${e})${b}`,
  );
  return o.c;
}

const isFloor = (o) => o.visible !== false && /^(pave|j8n_flags|nave_floor|soil)$/.test(o.material?.name || '');

const GROUND = { o: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1], thick: 0.04 };

export default {
  name: 'floor',
  gens: [
    {
      name: 'floorStone',
      march: 0.008,
      marchShared: true,
      wgsl: STONE,
      slope: 2,
      cav: 0.25,
      cavR: 0.004,
      cost: 2,
      base: [0.2, 0.18, 0.14],
    },
    { name: 'floorMoss', march: 0.008, wgsl: MOSS, slope: 3, cav: 0.6, cavR: 0.004, base: [0.055, 0.073, 0.02] },
    { name: 'floorGrit', wgsl: GRIT, slope: 3, cav: 0.6, cavR: 0.003, base: [0.09, 0.075, 0.058] },
    { name: 'floorClump', march: 0.025, wgsl: CLUMP, slope: 2, cav: 0.4, cavR: 0.02, base: [0.055, 0.073, 0.02] },
    { name: 'floorMicro', wgsl: MICRO, slope: 2, cav: 0, base: [0.07, 0.08, 0.04] },
  ],
  charts: [
    {
      name: 'floorStone',
      gen: 'floorStone',
      texel: 0.0002,
      levels: 8,
      graze: 0.35,
      bias: 0.15,
      follow: 0,
      budget: 440,
      win: [24, 24, 24, 20, 20, 20, 16, 12],
      plane: GROUND,
    },
    { name: 'floorMoss', gen: 'floorMoss', tile: 0.26, levels: 4, bias: 0.15, follow: 0.5 },
    { name: 'floorGrit', gen: 'floorGrit', tile: 0.2, levels: 4, bias: 0.4, follow: 0.5 },
    { name: 'floorClump', gen: 'floorClump', tile: 2.4, levels: 3, bias: -0.5, follow: 0.3 },
    { name: 'floorMossFine', gen: 'floorMicro', tile: 0.048, levels: 3, part: 0 },
    { name: 'floorGritFine', gen: 'floorMicro', tile: 0.044, levels: 3, part: 1 },
  ],
  patch(code, H) {
    let c = code,
      get = LAZY;
    if (c.includes('let hrC = c;')) {
      c = under(fill(old(pave(c, H), H, false), H), H);
      const e = entry(c);
      if (e) {
        c = e;
        get = HELD;
      }
    } else if (c.includes('triS(wp, si.n, 1.667')) c = old(c, H, true);
    const wide = c.includes('let fwOn');
    c = curb(c, H);
    return c === code ? c : c + HELP.replace('__GET__', get) + (wide ? WIDE_HELP + CHIPS : '');
  },
  setup({ r, device, S, pointsOf, sun }) {
    const FL = flags(r),
      G = layoutOf(FL),
      C = S.chart('floorStone');
    const sd = sun ? [sun[0], sun[2], sun[1]] : [0.5, 0.5, 0.7];
    C.sun = sd;
    const wear = device.__fine?.wear;
    const maps = wear
      ? [37, 39].map((l) => ({
          view: wear.createView({
            dimension: '2d',
            baseArrayLayer: l,
            arrayLayerCount: 1,
            baseMipLevel: 0,
            mipLevelCount: 1,
          }),
          rect: [0, 0, 1, 1],
        }))
      : [];
    if (G) {
      S.setInput('floorStone', { layout: G.L, maps });
      const { nx, nz, cell, x0, z0, cnt } = G,
        occ = new Uint8Array(nx * nz);
      for (let j = 0; j < nz; j++)
        for (let i = 0; i < nx; i++)
          if (cnt[j * nx + i])
            for (let b = -1; b <= 1; b++)
              for (let a = -1; a <= 1; a++) {
                const x = i + a,
                  y = j + b;
                if (x >= 0 && y >= 0 && x < nx && y < nz) occ[y * nx + x] = 1;
              }
      C.rect = [x0, z0, x0 + nx * cell, z0 + nz * cell];
      C.mask = (a0, b0, a1, b1) => {
        const i0 = Math.max(0, Math.floor((a0 - x0) / cell)),
          i1 = Math.min(nx - 1, Math.floor((a1 - x0) / cell)),
          j0 = Math.max(0, Math.floor((b0 - z0) / cell)),
          j1 = Math.min(nz - 1, Math.floor((b1 - z0) / cell));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (occ[j * nx + i]) return true;
        return false;
      };
      S.floorFlags = G.n;
    }
    const pts = pointsOf(
      (o) => isFloor(o) && !/litter|far/.test(o.name || ''),
      0.5,
      (g, v) => g.position[v * 3 + 1] < 0.3,
    );
    for (let i = 1; i < pts.length; i += 4) pts[i] = 0;
    for (const n of ['floorMoss', 'floorClump', 'floorGrit', 'floorMossFine', 'floorGritFine']) S.chart(n).pts = pts;
    for (const n of ['floorMoss', 'floorGrit', 'floorMossFine', 'floorGritFine']) S.chart(n).graze = 0.35;
    S.chart('floorMossFine').only = S.chart('floorGritFine').only = 0.00045;
  },
};
