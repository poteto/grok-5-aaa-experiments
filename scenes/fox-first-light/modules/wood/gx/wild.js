import * as W from './wild-core.js';
import { LIST } from './list.js';

const MAT = /* wgsl */ `
struct WSurf { alb: vec3f, n: vec3f, rough: f32, snow: f32, ao: f32, spec: f32, trans: f32, thin: f32, cls: f32 };
fn wTri(p: vec3f, w: vec3f, k: f32) -> vec4f {
  return nz(p.zy * k) * w.x + nz(p.xz * k + 0.37) * w.y + nz(p.xy * k + 0.71) * w.z;
}
fn wBump(n: vec3f, p: vec3f, w: vec3f, k: f32, a: f32) -> vec3f {
  let e = 0.012;
  let bx = nz(p.zy * k); let bx2 = vec2f(nz(p.zy * k + vec2f(e, 0)).r, nz(p.zy * k + vec2f(0, e)).r) - bx.r;
  let by = nz(p.xz * k + 0.37); let by2 = vec2f(nz(p.xz * k + 0.37 + vec2f(e, 0)).r, nz(p.xz * k + 0.37 + vec2f(0, e)).r) - by.r;
  let bz = nz(p.xy * k + 0.71); let bz2 = vec2f(nz(p.xy * k + 0.71 + vec2f(e, 0)).r, nz(p.xy * k + 0.71 + vec2f(0, e)).r) - bz.r;
  let g = vec3f(0, bx2.y, bx2.x) * w.x + vec3f(by2.x, 0, by2.y) * w.y + vec3f(bz2.x, bz2.y, 0) * w.z;
  return normalize(n - (g - n * dot(g, n)) * a);
}
//WILD_FNS
fn wildSurf(mat: u32, p: vec3f, ng: vec3f, ao: f32, snow: f32, aux: f32, seed: f32, tint: vec3f, px: f32) -> WSurf {
  var s: WSurf; s.alb = vec3f(0.2); s.n = ng; s.rough = 0.8; s.snow = snow; s.ao = ao; s.spec = 0.04; s.trans = 0.0; s.thin = 0.3; s.cls = 3.0;
  var w = abs(ng); w = w * w; w = w * w; w /= (w.x + w.y + w.z + 1e-5);
  let q = p + vec3f(seed * 17.0, seed * 5.0, seed * 11.0);
  let big = wTri(q, w, 0.23); let mid = wTri(q, w, 1.1); let fine = wTri(q, w, 4.3);
  let fade = 1.0 - smoothstep(0.01, 0.05, px);
  if (mat == 0u) {
    // Karelian granite: grey-pink feldspar ground, darker mica, quartz veins, lichen rosettes, moss in the damp
    let warm = fract(seed * 7.3);
    var base = mix(vec3f(0.27, 0.265, 0.26), vec3f(0.31, 0.265, 0.24), warm);
    base *= 0.7 + 0.6 * big.r;
    let grain = wTri(q, w, 11.0);
    base *= mix(1.0, 0.7 + 0.6 * grain.g, fade);
    let vein = smoothstep(0.035, 0.0, abs(wTri(q * vec3f(0.6, 1.4, 0.6), w, 0.5).g - 0.5)) * smoothstep(0.45, 0.6, big.g);
    base = mix(base, vec3f(0.42, 0.41, 0.40), vein * 0.5);
    let streak = wTri(q * vec3f(2.5, 0.35, 2.5), w, 0.9).r;
    base *= mix(0.78, 1.08, smoothstep(0.35, 0.65, streak));
    let lich = smoothstep(0.56, 0.62, mid.g + (fine.r - 0.5) * 0.35 + (aux - 0.5) * 0.3);
    base = mix(base, mix(vec3f(0.36, 0.37, 0.33), vec3f(0.17, 0.17, 0.15), smoothstep(0.5, 0.6, big.g)), lich * 0.6);
    let moss = smoothstep(0.6, 0.72, big.g * 0.5 + mid.r * 0.5 + (aux - 0.5) * 0.6 + ng.y * 0.08 + (fine.g - 0.5) * 0.3);
    base = mix(base, mix(vec3f(0.09, 0.10, 0.055), vec3f(0.15, 0.15, 0.08), fine.r), moss);
    s.alb = base; s.rough = mix(0.65, 0.95, max(moss, lich));
    s.n = wBump(wBump(ng, q, w, 1.3, 5.0), q, w, 5.0, 3.0 * fade);
  } else if (mat == 1u) {
    let c = mix(vec3f(0.16, 0.12, 0.085), vec3f(0.055, 0.042, 0.033), aux);
    let clod = wTri(q, w, 2.7);
    s.alb = c * (0.55 + 0.9 * clod.r) * (0.8 + 0.4 * fine.g);
    let peb = smoothstep(0.66, 0.72, wTri(q, w, 6.0).g) * (1.0 - aux);
    s.alb = mix(s.alb, vec3f(0.22, 0.21, 0.2), peb * 0.7);
    s.n = wBump(ng, q, w, 2.7, 9.0); s.rough = 0.95; s.ao *= 0.7 + 0.4 * clod.g;
  } else if (mat == 2u) {
    s.snow = 1.0; s.thin = aux;
  } else if (mat == 3u) {
    let cr = smoothstep(0.02, 0.0, abs(wTri(q, w, 0.8).r - 0.5));
    s.alb = mix(vec3f(0.03, 0.05, 0.06), vec3f(0.45, 0.52, 0.58), saturate(aux + (mid.r - 0.5) * 0.8 + cr * 0.4));
    s.rough = mix(0.12, 0.5, aux); s.spec = 0.03; s.n = wBump(ng, q, w, 1.5, 1.0);
  } else if (mat == 4u) {
    let c = mix(vec3f(0.045, 0.065, 0.03), vec3f(0.13, 0.11, 0.05), aux);
    s.alb = c * (0.5 + 1.0 * mid.r) * (0.6 + 0.8 * fine.g);
    s.n = wBump(ng, q, w, 3.5, 10.0); s.rough = 0.9; s.ao *= 0.6 + 0.5 * mid.g; s.trans = 0.15;
  } else if (mat == 5u) {
    let g = wTri(q * vec3f(1.0, 1.0, 1.0), w, 2.0);
    let fib = wTri(q * vec3f(0.5, 3.0, 3.0), w, 1.5).r;
    s.alb = mix(vec3f(0.27, 0.24, 0.21), vec3f(0.12, 0.085, 0.06), aux) * (0.6 + 0.8 * fib) * (0.75 + 0.5 * g.g);
    s.n = wBump(ng, q * vec3f(0.5, 3.0, 3.0), w, 1.5, 6.0); s.rough = 0.9;
  } else if (mat == 6u) {
    let st = wTri(q * vec3f(4.0, 0.6, 4.0), w, 1.6).r;
    s.alb = mix(vec3f(0.33, 0.25, 0.15), vec3f(0.27, 0.25, 0.22), aux) * (0.5 + 1.0 * st) * (0.7 + 0.6 * big.r);
    s.n = wBump(ng, q * vec3f(4.0, 0.6, 4.0), w, 1.6, 8.0); s.rough = 0.85; s.trans = 0.3; s.ao *= 0.65 + 0.5 * st;
  } else if (mat == 7u) {
    s.alb = tint * (0.85 + 0.3 * mid.r); s.rough = mix(0.2, 1.0, aux);
  } else {
    s.alb = tint;
    //WILD_BODY
  }
  // snow settles in hollows first and breaks up along its edge
  if (mat != 2u && s.snow > 0.001) { s.snow = smoothstep(0.35, 0.65, s.snow * 1.2 - 0.1 + ((mid.r - 0.5) * 0.7 + (fine.g - 0.5) * 0.4 * fade + (big.r - 0.5) * 0.4) * (1.0 - abs(s.snow * 2.0 - 1.0) * 0.8)); }
  return s;
}
fn wildSnow(n: vec3f, V: vec3f, sh: f32, ao: f32, thin: f32, p: vec3f) -> vec3f {
  let L = frame.sunDir.xyz; let E = frame.sunColor.rgb;
  let alb = vec3f(0.95, 0.965, 0.98);
  let nl = dot(n, L);
  let wrap = max((nl + 0.25) / 1.25, 0.0) * smoothstep(-0.15, 0.1, nl);
  var d = snowBRDF(n, L, V, 0.5) * wrap * E * sh * frame.params2.x;
  // light carried through thin lips and crests
  let back = pow(max(dot(-V, L), 0.0), 3.0);
  d += vec3f(0.80, 0.88, 1.0) * E * sh * (0.02 + 0.10 * back) * thin * (1.0 - saturate(nl * 2.0)) * frame.params2.x;
  if (frame.fm[0].w > 0.0) { d *= mix(vec3f(1.0), vec3f(1.25, 1.0, 0.7) * 0.95, frame.fm[10].z); }
  let V2 = clamp(ao, 0.05, 1.0);
  let cav = pow(vec3f(V2), vec3f(1.25, 1.0, 0.8)) * (1.0 / (1.0 - 0.6 * (1.0 - V2)));
  let up = skyIrradiance(vec3f(0, 1, 0));
  var a = alb * (skyIrradiance(n) + up * 0.75 * (0.5 - 0.5 * n.y)) * cav * frame.params2.y;
  if (frame.fm[0].w > 0.0) { let face = dot(n.xz, normalize(frame.fm[0].xz)) * frame.fm[10].x + frame.fm[10].w; a *= fmFill(face / (1.0 + abs(face)), 1.0, 0.2, frame.fm[11].w); }
  return (d + a) * U.x[0].z;
}
`;

const SHADE = /* wgsl */ `
  if (kind == 7u) {
    let mat = u32(i.m1.z * 16.0 + 0.5);
    let ng2 = ng;
    let tint = vec3f(i.m0.z, i.m0.w, i.lp.y * 2.0 / max(i.d.x, 1e-3));
    let sd2 = fract(i.c.x + i.m1.x * 3.7);
    let s = wildSurf(mat, i.wp, ng2, i.m0.y, saturate(i.uv.x * i.d.y), i.uv.y, sd2, tint * tint, px);
    n = s.n;
    let sh = sunShadow(i.wp + ng2 * 0.01, ng2, i.pos.xy);
    var dir = vec3f(0.0); var amb = vec3f(0.0); var c = vec3f(0.0); var cls = s.cls; var rgh = s.rough;
    if (s.snow < 0.999) {
      let E = wSun() * U.x[0].y;
      let nl = max(dot(n, L), 0.0) * smoothstep(-0.1, 0.25, dot(ng2, L));
      let vary = 0.85 + 0.3 * i.c.y;
      let alb = s.alb * vary;
      dir = alb / PI * nl * E * sh + specGGX(n, V, L, max(s.rough, 0.1), vec3f(s.spec)) * E * sh;
      dir += alb * E * sh * s.trans * pow(max(dot(-V, L), 0.0), 3.0) * 0.25;
      // a soft crescent from the bright sky around the sun, as on the bark
      if (frame.fm[0].w > 0.0) {
        let K = woodKey(); let wd = saturate((dot(n, K) + 0.5) / 1.5);
        dir += alb / PI * E * wd * wd * 0.5 * U.x[0].w * (0.4 + 0.6 * s.ao);
      }
      let up = skyIrradiance(vec3f(0, 1, 0));
      let bounce = (frame.sunColor.rgb * max(L.y, 0.0) * 0.27 + up * 0.8) * 0.9;
      var fill = skyIrradiance(n) + bounce * (0.5 - 0.5 * n.y);
      if (frame.fm[0].w > 0.0) { fill *= fmFill(clamp(dot(n, woodKey()) + 0.15, -1.0, 1.0), 0.7 * U.x[0].w, 0.6, 1.2); }
      amb = alb * fill * s.ao * U.x[0].x;
      if (s.rough < 0.6) { amb += skyRadianceLod(reflect(-V, n), s.rough * 6.0) * F_Schlick(vec3f(s.spec), max(dot(n, V), 0.0)) * (1.0 - s.rough) * s.ao; }
      c = dir + amb;
    }
    if (s.snow > 0.001) {
      let q = nz(i.wp.xz * 1.7 + i.wp.y * 0.7).rg - 0.5; let q2 = nz(i.wp.xz * 6.1 + i.wp.y * 3.0).rg - 0.5;
      let ns = normalize(ng2 + vec3f(q.x + q2.x * 0.5, 0.0, q.y + q2.y * 0.5) * 0.5);
      let sc = wildSnow(ns, V, sh, s.ao, s.thin, i.wp);
      c = mix(c, sc, s.snow); amb = mix(amb, sc * 0.8, s.snow);
      if (s.snow > 0.5) { cls = 1.0; rgh = 0.6; n = ns; }
    }
    //WILD_LIGHT
    let lw = vec3f(0.2126, 0.7152, 0.0722);
    return FO(vec4f(c, 0.02 + 0.96 * saturate(dot(amb, lw) / max(dot(c, lw), 1e-6))), vel, vec4f(octEncode(n), rgh, cls));
  }
`;

export const ext = {
  name: 'wild',
  order: 90,
  knobs: [0, { wAmb: 2.0, wSun: 1.0, wSnow: 1.0, wForm: 1.0 }],
  grow(c) {
    if (c.type === 'wild') return { limbs: [], stems: [], spec: c, wild: 1, cr: c.r, h: c.h };
  },
  mesh(M, Fb, T, lod, F, next, Gr) {
    if (!T.wild) return;
    const c = T.spec,
      v0 = M.v.n,
      f0 = Fb.n,
      B = new W.Builder(M, Fb, T, lod, F, Gr);
    if (c.tint) B.tint(...c.tint);
    c.build(B, lod);
    B.flush();
    const o = c.world;
    const V = M.v.f,
      Fv = Fb.f;
    if (o) {
      for (let i = v0; i < M.v.n; i++) {
        V[i * 8] -= o.x;
        V[i * 8 + 2] -= o.z;
      }
      for (let i = f0; i < Fb.n; i++) {
        Fv[i * 12] -= o.x;
        Fv[i * 12 + 4] -= o.x;
        Fv[i * 12 + 2] -= o.z;
        Fv[i * 12 + 6] -= o.z;
      }
    }
    if (lod === 0 || !T.bb) {
      let lo = 1e9,
        hi = -1e9,
        rr = 0;
      for (let i = v0; i < M.v.n; i++) {
        const y = V[i * 8 + 1];
        if (y < lo) lo = y;
        if (y > hi) hi = y;
        rr = Math.max(rr, Math.hypot(V[i * 8], V[i * 8 + 2]));
      }
      for (let i = f0; i < Fb.n; i++)
        for (const k of [0, 4]) {
          const y = Fv[i * 12 + k + 1];
          if (y < lo) lo = y;
          if (y > hi) hi = y;
          rr = Math.max(rr, Math.hypot(Fv[i * 12 + k], Fv[i * 12 + k + 2]));
        }
      T.bb = lo > hi ? [0, 0.1, 0.1] : [lo, hi, rr];
    }
    return true;
  },
  arch(A, T) {
    if (!T.wild) return;
    [A.lo, A.hi, A.rr] = T.bb;
    A.r = T.spec.r;
    A.small = !!T.spec.small;
    A.wild = 1;
  },
  finish(L, S, C) {
    for (const it of L.items) {
      const c = C[it.a];
      if (c?.type === 'wild') {
        it.wild = 1;
        it.r = c.r * it.s;
        it.h = c.h * it.s;
        if (c.world) {
          it.x = c.world.x;
          it.z = c.world.z;
          it.rot = 0;
          it.s = 1;
        }
      }
    }
    W.STATE.L = L;
    W.STATE.C = C;
    W.STATE.props = L.items.filter((t) => t.wild);
  },
  seat(it, H) {
    if (!it.wild) return;
    const c = it.A.c;
    it.y = c.world ? 0 : (it.yAbs ?? H(it.x, it.z) - (it.sink ?? c.sink ?? 0));
  },
  init(ctx, mod) {
    const F = ctx.world.forest;
    F.wild = [];
    for (const t of mod.items) {
      if (!t.wild) continue;
      const c = t.A.c,
        cs = Math.cos(t.rot),
        sn = Math.sin(t.rot);
      F.props.push({ x: t.x, z: t.z, y: t.y, r: t.r, h: t.h, name: c.name, item: t });
      if (!c.solid) continue;
      for (const o of c.occl || (c.world ? [] : [{ x: 0, z: 0, r: c.r * 0.8, h: c.h }]))
        F.wild.push({
          x: t.x + (cs * o.x + sn * o.z) * t.s,
          z: t.z + (-sn * o.x + cs * o.z) * t.s,
          r: o.r * t.s,
          h: o.h * t.s,
        });
    }
  },
  wgsl(src) {
    const fns = LIST.map((e) => e.wildMat?.fns || '').join('\n'),
      body = LIST.map((e) => e.wildMat?.body || '').join('\n'),
      light = LIST.map((e) => e.wildLight || '').join('\n');
    src.SOLID = src.SOLID.replace(
      'o.lp = vec3f(v.p.y * I.a.w, v.m1.y * 0.5 * I.a.w * I.d.x, v.p.x);',
      'o.lp = vec3f(v.p.y * I.a.w, v.m1.y * 0.5 * select(I.a.w, 1.0, v.m0.x > 0.8) * I.d.x, v.p.x);',
    )
      .replace(
        '@fragment fn fs(',
        () => MAT.replace('//WILD_FNS', () => fns).replace('//WILD_BODY', () => body) + '@fragment fn fs(',
      )
      .replace('  if (kind == 2u) {', () => SHADE.replace('//WILD_LIGHT', () => light) + '  if (kind == 2u) {');
  },
};
