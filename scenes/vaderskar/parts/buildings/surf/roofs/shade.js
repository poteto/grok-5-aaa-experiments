import { HMIN, HMAX, profile } from './shape.js';

const slopes = (w) =>
  Array.from({ length: 8 }, (_, i) => {
    const f = (i + 0.5) / 8;
    let s = 0;
    for (let k = 0; k < 8; k++) {
      const a = f - 1 / 16 + k / 64;
      s += (profile(a + 1 / 64, w) - profile(a, w)) * 64;
    }
    return (s / 8).toFixed(3);
  }).join(', ');

export const shade = (host, debug) => /* wgsl */ `
const roofsH0 = ${HMIN.toFixed(4)}; const roofsH1 = ${(HMAX - HMIN).toFixed(4)};

fn roofsTakes(mat: u32) -> bool {
  if (mat < 4u || mat > 6u) { return false; }
  if (gKind >= 3u && gKind <= 6u) { return roofsP(1u).x > 0.5; }
  return mat == 4u && gKind == 0u && gAux > 0.25 && roofsO(0u).w > 0.5;
}
fn roofsLib(l: i32, q: vec2f, m: f32, dx: vec2f, dy: vec2f) -> vec4f {
  return textureSampleGrad(roofsB, xRep, q / m, l, dx / m, dy / m);
}
fn roofsCov(v: f32, c: f32, w: f32) -> f32 {
  return clamp((v - (1.0 - c)) / w + 0.5, 0.0, 1.0) * smoothstep(0.0, 0.04, c);
}

fn roofsDirect(s: ptr<function, BS>, D: f32, L: vec3f) {
  let n = (*s).n; let have = dot(n, L);
  if (D <= 0.002) { (*s).sh = 0.0; return; }
  if (D > have) {
    let w = min(D, 0.999);
    let t = normalize(n - L * have + vec3f(1e-4, 2e-4, 3e-4));
    (*s).n = L * w + t * sqrt(max(1.0 - w * w, 0.0));
    (*s).sh = D / w;
  } else { (*s).sh = D / have; }
}

fn roofsSeen(l: vec3f, v: vec3f, k: f32, two: bool) -> f32 {
  var a = array<f32, 8>(${slopes(0)});
  var b = array<f32, 8>(${slopes(4)});
  var s = 0.0; var w = 0.0; var f = 0.0;
  let lb = 0.09 * l.y + l.z; let vb = 0.09 * v.y + v.z;
  for (var i = 0; i < 8; i++) {
    let d = select(a[i], b[i], two) * k;
    let nv = max(vb - d * v.x, 0.0);
    let e = max(lb - d * l.x, 0.0) * inverseSqrt(d * d + 1.008);
    s += nv * e; w += nv; f += e;
  }
  return clamp((s / max(w, 1e-4)) / max(f / 8.0, 1e-3), 0.5, 1.8);
}

fn roofsAlong(vp: vec3f) -> f32 {
  return smoothstep(0.7, 0.92, abs(vp.x)) * (1.0 - smoothstep(0.2, 0.32, vp.z)) * smoothstep(0.006, 0.014, gPx);
}

fn roofsRidge(c0: vec3f) -> BS {
  var s = bS(c0, 0.8);
  let O = roofsO(0u); let G = roofsO(1u);
  let near = 1.0 - smoothstep(0.01, 0.05, gPx);
  let w = 0.04 + gPx * 12.0;
  let r = mix(vec3f(0.5), bH3(vec2f(floor(gSeed * 255.0 + 0.5), 7.0), 0.37), bKeep(0.3, gPx));
  let q = gUV + r.xy * 3.0;
  let cl = roofsLib(1, q, 0.8, gDx, gDy);
  let gr = roofsLib(0, gUV * vec2f(1.0, 1.0) + vec2f(0.3, 0.1), 1.0, gDx, gDy);
  let mc = roofsLib(3, gUV + 2.0, 8.0, gDx, gDy);
  let edge = smoothstep(0.05, 0.2, abs(gUV.y));
  if (gAux < 0.75) {
    var m = mix(vec3f(0.13, 0.12, 0.105), c0 * gGain * G.rgb * 0.8, 0.7) * (0.75 + 0.5 * cl.r) * (1.0 - 0.35 * O.y * mc.b);
    m = mix(m, vec3f(0.12, 0.12, 0.07), roofsCov(gr.g, O.x * 0.25 * smoothstep(0.5, 0.8, mc.r), w) * 0.5);
    if (O.w > 2.0) { m = mix(m, vec3f(0.24, 0.22, 0.19) * (0.7 + 0.6 * cl.r), min(fract(O.w) * 2.01, 1.0) * 0.6); }
    s.alb = m / max(gGain, vec3f(0.2)); s.rough = 0.95; s.spec = 0.3; s.ao = 0.7;
    return s;
  }
  var c = c0 * (1.0 + (r.x - 0.5) * (0.16 + 0.2 * O.y)) * (0.88 + 0.24 * cl.r);
  c = mix(c, bSat(c, 0.45), step(0.8, r.z) * 0.6 * O.y);
  let gm = roofsCov(cl.a * 0.4 + mc.b * 0.6 + edge * 0.2, O.z * 0.55, 0.4);
  c = mix(c * (1.0 + 0.1 * O.y), bSat(c, 0.65) * 0.65, gm * 0.75);
  let lc = clamp(O.x * 0.5 * smoothstep(0.72, 0.95, mc.r) * step(0.6, r.y), 0.0, 0.2);
  let lich = mix(lc * 0.6, roofsCov(gr.g, lc, w), near);
  let lcol = vec3f(0.30, 0.30, 0.27) * (0.75 + 0.5 * gr.b) * clamp(bLum(c0) / 0.14, 0.7, 1.3);
  c = mix(c, mix(lcol, c * 1.4, 0.4), lich * 0.6);
  s.alb = c * mix(vec3f(1.0), G.rgb, 0.3 * (1.0 - gWear)) * 0.95;
  s.rough = mix(0.78, 0.92, lich); s.spec = 0.4;
  if (O.w > 1.01) {
    let wk = min(fract(O.w) * 2.01, 1.0);
    let seg = gUV.x / 0.4; let sf = fract(seg);
    let rs = mix(vec3f(0.5), bH3(vec2f(floor(seg), 11.0), 0.61), bKeep(0.4, gPx));
    let jw = max(0.04, gPx / 0.4);
    let joint = (1.0 - smoothstep(jw * 0.5, jw * 1.6, min(sf, 1.0 - sf))) * min(1.0, 0.16 / jw);
    let lapS = (1.0 - smoothstep(0.0, 0.45, 1.0 - sf)) * bKeep(0.4, gPx);
    let dirt = roofsCov(mc.b * 0.5 + cl.a * 0.3 + gr.g * 0.2 + edge * 0.25 + lapS * 0.2 + (rs.y - 0.5) * 0.3, 0.4, 0.25);
    var rc = s.alb * (0.86 + 0.28 * rs.x);
    rc = mix(rc, bSat(rc, 0.7) * 0.72, dirt * 0.6);
    if (O.w > 2.0) {
      let lime = mix(rc * 1.8, vec3f(0.44, 0.40, 0.34) / max(gGain, vec3f(0.2)), 0.75) * (0.85 + 0.3 * cl.r);
      let left = roofsCov(mc.b * 0.35 + cl.a * 0.25 + gr.g * 0.4 - edge * 0.2 + (rs.z - 0.5) * 0.8 + 0.12, 0.72, 0.2);
      rc = mix(rc * 1.08, mix(lime, lime * vec3f(0.8, 0.78, 0.72), dirt * 0.6), left * 0.85);
    }
    let jk = 0.3 + 0.25 * smoothstep(0.008, 0.02, gPx);
    rc *= (1.0 - jk * joint) * (1.0 - 0.12 * lapS);
    s.alb = mix(s.alb, rc, wk);
    s.ao = mix(1.0, 1.0 - 0.4 * joint, wk);
  }
  s.n = normalize(gN + (xT() * (cl.g - 0.5) + xB() * (cl.r - 0.5)) * 0.3 * near);
  return s;
}

fn roofsSurf(c0: vec3f, mat: u32) -> BS {
  if (gKind == 0u) { return roofsRidge(c0); }
  let A = roofsP(0u); let B = roofsP(1u);
  let kind = i32(B.x + 0.5) - 1;
  let di = u32(B.y + 0.5) * 4u;
  let D0 = roofsD(di); let D1 = roofsD(di + 1u); let D2 = roofsD(di + 2u);
  let K = roofsK();
  let U = gP.u.xyz; let V = gP.v.xyz; let N = gP.n.xyz;
  let L = hSunDir();
  let lp = vec3f(dot(L, U), dot(L, V), dot(L, N));
  let vp = vec3f(dot(gV, U), dot(gV, V), dot(gV, N));
  let size = vec2f(gP.o.w, gP.u.w);
  let texel = 1.0 / D1.w;
  let lo = vec2f(0.0, -0.07); let hi = size;
  var q = gQ;
  if (kind == 0 && gMode == 0u) { q = gUV; }
  let dx = gQx * A.zw; let dy = gQy * A.zw;
  let fx = max(abs(gQx.x) + abs(gQy.x), 1e-5); let fy = max(abs(gQx.y) + abs(gQy.y), 1e-5);
  let drawn = gMode == 1u;
  let main = xMain();
  let pw = select(gP.prof.x, D1.x, kind == 2); let ch = gP.prof.y; let dep = select(gP.prof.z, D1.x, kind == 0);
  var s = bS(c0, 0.8);
  if (kind == 0) {
    let bu = B.zw + clamp(q, vec2f(0.0), size) * A.zw * (2.0 * texel);
    let bc = textureSampleLevel(roofsA, xClamp, bu, 0, 0.0).rgb;
    let bm = textureSampleLevel(roofsA, xClamp, bu, 1, 0.0).zw;
    gMean = vec4f(mix(D0.rgb, bc * bc, 0.5) * K.z * gGain, 1.0);
    gMeanL = vec2f(bm.y * D0.w, bm.x);
  }

  if (gMode == 0u && gAux > 0.25) {
    let uv = A.xy + clamp(gUV, lo, hi) * A.zw;
    let lod = max(log2(max(gPx, 0.02) / texel), 0.0);
    let C = textureSampleLevel(roofsA, xClamp, uv, 0, lod);
    let M = textureSampleLevel(roofsA, xClamp, uv, 1, lod);
    var c = C.rgb * C.rgb;
    s.rough = 0.8; s.spec = 0.4;
    if (kind == 0) {
      if (main && gPx < 0.006) {
        let g = roofsLib(1, vec2f(gQ.x, gQ.y + dot(gW, N)), 0.5, gDx, gDy); c *= 0.8 + 0.4 * g.r;
      }
      let open = 1.0 - gWear;
      s.ao = mix(0.65, 1.0, open);
      let nl = max(dot(gN, L), 0.0);
      s.sh = select(mix(0.65, 1.1, open), 1.0, gUV.y < 0.02);
      if (D2.x > 0.0 && gUV.y >= 0.02) {
        let under = smoothstep(0.1, -0.3, lp.y) * D2.x * (1.0 - smoothstep(60.0, 110.0, xDist()));
        s.sh *= 1.0 - 0.2 * under * (0.4 + 0.6 * gWear);
        let al = roofsAlong(vp) * D2.x;
        if (al > 0.0 && lp.z > 0.0) {
          let B2 = textureSampleLevel(roofsA, xClamp, uv, 1, lod + 2.5);
          let C2 = textureSampleLevel(roofsA, xClamp, uv, 0, lod + 2.5);
          c = mix(c, C2.rgb * C2.rgb, al);
          let d0 = nl * s.sh;
          roofsDirect(&s, mix(d0, B2.w * 0.9, al * 0.85), L);
          s.ao = mix(s.ao, B2.z, al * 0.8);
        }
      }
      if (lp.z <= 0.0) { s.sh = 0.0; }
    } else {
      s.rough = max(C.a, 0.45); s.spec = 0.6;
      s.metal = select(0.0, D1.z * (1.0 - smoothstep(0.6, 0.85, C.a)), D1.z > 0.0);
      s.ao = mix(0.6, 1.0, 1.0 - gWear);
      if (D2.x > 0.0 && gAux < 0.75) { c *= 0.25; s.sh = 0.3; s.ao = 0.5; s.spec = 0.2; }
    }
    s.alb = c * K.z;
    return s;
  }

  var hit = 0.0;
  if (kind == 0 && drawn && main && K.x > 0.0) {
    let amt = K.x * (1.0 - smoothstep(0.012, 0.035, gPx));
    if (amt > 0.01) {
      let top = dep + 0.04; let bot = -0.005; let mid = dep * 0.5 + 0.012;
      let sl = vp.xy / max(vp.z, 0.22) * amt;
      let lod = max(log2(gPx / texel), 0.0);
      let n = i32(mix(6.0, 14.0, 1.0 - clamp(vp.z, 0.0, 1.0)));
      let stp = (top - bot) / f32(n);
      var z = top; var prev = 0.0; var found = false;
      var qq = q + sl * (z - mid);
      for (var i = 0; i <= n; i++) {
        qq = q + sl * (z - mid);
        let h = roofsH0 + roofsH1 * textureSampleLevel(roofsA, xClamp, A.xy + clamp(qq, lo, hi) * A.zw, 0, lod).a;
        let d = z - h;
        if (d <= 0.0) {
          if (i > 0) {
            let t = prev / max(prev - d, 1e-5);
            let z2 = z + stp * (1.0 - t);
            qq = q + sl * (z2 - mid);
            hit = smoothstep(0.012, 0.03, -d - prev * 0.5) * amt;
          }
          found = true; break;
        }
        prev = d; z -= stp;
      }
      q = qq;
    }
  }
  q = clamp(q, lo, hi);
  let uv = A.xy + q * A.zw;
  var calm = 0.0; var far = 0.0;
  if (kind == 0) {
    let dist = xDist(); calm = 0.7 * smoothstep(25.0, 55.0, dist) + 0.3 * smoothstep(55.0, 150.0, dist);
    if (D2.x > 0.0) {
      let hd = D2.y;
      far = smoothstep(68.0 * hd, 125.0 * hd, dist) * D2.x;
      calm = mix(calm, 0.15 * smoothstep(45.0 * hd, 70.0 * hd, dist) + 0.85 * smoothstep(65.0 * hd, 115.0 * hd, dist), D2.x);
    }
  }
  let widen = 1.0 + 0.15 * calm;
  let C = textureSampleGrad(roofsA, xClamp, uv, 0, dx * widen, dy * widen);
  let M = textureSampleGrad(roofsA, xClamp, uv, 1, dx * widen, dy * widen);
  var c = C.rgb * C.rgb;
  var nxy = (M.xy * 2.0 - 1.0) * select(1.0, 0.5, kind == 1 || kind == 3);
  var ao = M.z; var D = M.w;
  if (kind == 0 && D2.x > 0.0 && main) {
    let along = roofsAlong(vp) * D2.x;
    if (along > 0.01) {
      let ex = vec2f(max(fx, pw * 1.5) * A.z, 0.0); let ey = vec2f(0.0, max(fy, ch * 0.3) * A.w);
      let C2 = textureSampleGrad(roofsA, xClamp, uv, 0, ex, ey).rgb;
      let M2 = textureSampleGrad(roofsA, xClamp, uv, 1, ex, ey);
      var seenK = 1.0;
      if (!drawn && lp.z > 0.0) { seenK = roofsSeen(lp, vec3f(vp.xy, max(vp.z, 0.03)), dep / pw, gP.prof.w > 1.5); }
      c = mix(c, C2 * C2, 0.3 * along);
      D = mix(D, min(M2.w * seenK, 1.0), 0.5 * along);
      ao = mix(ao, M2.z, 0.5 * along);
    }
  }
  if (calm > 0.01) {
    let bu = B.zw + max(q, vec2f(0.0)) * A.zw * (2.0 * texel);
    let bc = textureSampleLevel(roofsA, xClamp, bu, 0, 0.0).rgb;
    let bm = textureSampleLevel(roofsA, xClamp, bu, 1, 0.0).zw;
    let bz = bc * bc;
    let tone = clamp(bLum(bz) / max(bLum(D0.rgb), 1e-3), 0.8, 1.2);
    if (far > 0.0) {
      let D3 = roofsD(di + 3u); let fk = far * D3.x;
      let t2 = mix(tone, 1.0 + (tone - 1.0) * 0.7, fk);
      c = mix(c, mix(D0.rgb * t2, bz, mix(0.4, 0.3, fk)), mix(0.55 * calm, 0.7, fk)) * (1.0 + 0.03 * calm) * mix(1.0, D3.z, far);
      D = mix(D, bm.y, mix(0.25 * calm, 0.32, fk));
      ao = mix(ao, bm.x, mix(0.25 * calm, 0.32, fk));
      nxy *= 1.0 - mix(0.25 * calm, 0.32, fk);
    } else {
      c = mix(c, mix(D0.rgb * tone, bz, 0.4), 0.55 * calm) * (1.0 + 0.03 * calm);
      D = mix(D, bm.y, 0.25 * calm);
      ao = mix(ao, bm.x, 0.25 * calm);
      nxy *= 1.0 - 0.25 * calm;
    }
  }

  if (kind == 0 && D2.x > 0.0) { let k = 1.0 - far; c = bSat(c, 1.0 + D2.z * k) * mix(1.0, D2.w, k); }
  let det = K.y * (1.0 - smoothstep(texel * 0.35, texel * 1.1, gPx));
  if (main && det > 0.01 && kind != 1 && kind != 2) {
    let l = select(1, 5, kind == 3);
    let m = select(0.6, 0.8, kind == 3);
    let g0 = roofsLib(l, q + 0.13, m, gQx, gQy);
    let e = max(gPx, 0.0015);
    let lod = max(log2(e / m * 1024.0), 0.0);
    let g1 = textureSampleLevel(roofsB, xRep, (q + 0.13 + vec2f(e, 0.0)) / m, l, lod);
    let g2 = textureSampleLevel(roofsB, xRep, (q + 0.13 + vec2f(0.0, e)) / m, l, lod);
    let ch0 = select(g0.g, g0.r, kind == 3); let ch1 = select(g1.g, g1.r, kind == 3);
    let ch2 = select(g2.g, g2.r, kind == 3);
    let bump = -vec2f(ch1 - ch0, ch2 - ch0) * select(0.8, 0.3, kind == 3) * det;
    nxy += bump;
    c *= 1.0 + (g0.r - 0.5) * 0.25 * det;
    D *= clamp(1.0 + dot(bump, lp.xy) / max(lp.z, 0.3), 0.6, 1.4);
  }

  let nz = sqrt(max(1.0 - dot(nxy, nxy), 0.05));
  s.n = normalize(U * nxy.x + V * nxy.y + N * nz);

  if (kind == 0) {
    s.rough = 0.82; s.spec = 0.4;
    if (hit > 0.0) {
      let nb = normalize(-V + N * 0.35);
      s.n = normalize(mix(s.n, nb, hit * 0.8));
      D = mix(D, max(dot(nb, L), 0.0) * 0.7, hit * 0.8);
      ao = mix(ao, 0.7, hit * 0.6);
    }
    if (drawn && lp.z > 0.0) {
      let two = gP.prof.w > 1.5;
      let keep = bKeep(pw / select(1.0, 2.0, two) * 0.5, fx);
      if (keep < 0.99) { D *= mix(roofsSeen(lp, vec3f(vp.xy, max(vp.z, 0.03)), dep / pw, two), 1.0, keep); }
    }
  } else if (kind == 3) {
    s.rough = C.a; s.spec = 0.6;
  } else {
    s.rough = C.a; s.spec = mix(0.65, 0.4, smoothstep(0.6, 0.9, C.a));
    if (D1.z > 0.0) { s.metal = D1.z * mix(0.85, 0.6, D1.y) * (1.0 - smoothstep(0.62, 0.85, C.a)); s.spec = 1.0; }
    if (kind == 2 && D2.x > 0.0) {
      let kr = bKeep(pw * 0.8, fx);
      let farR = smoothstep(70.0, 160.0, xDist());
      let sw = D2.w; let si = floor(q.x / sw); let u = q.x / sw - si;
      let r = bH3(vec2f(si, 3.0), D1.w * 0.013) - 0.5;
      let wv = vec2f(r.x * 0.12 + (u - 0.5) * 0.08 * r.z * 2.0, r.y * 0.07 + 0.025 * sin(q.y * (1.4 + r.z) + r.x * 12.0) * (0.4 + 0.6 * sin(u * 3.1416)));
      let onCap = step(size.y - D2.z, q.y);
      let t = nxy * (0.45 + 0.4 * kr) * (1.0 - onCap) + wv * D2.x * (1.0 - 0.7 * farR) * (1.0 - onCap);
      s.n = normalize(U * t.x + V * t.y + N);
      s.rough = mix(s.rough, max(s.rough, 0.58), max(farR, 0.5 * (1.0 - kr)));
      s.spec = mix(0.7, 0.4, smoothstep(0.55, 0.9, C.a));
      c = mix(c, D0.rgb, 0.55 * farR * D2.x);
      D = mix(max(lp.z, 0.0) * 0.97, D, 0.75 + 0.25 * kr) * (1.0 + 0.5 * dot(wv, lp.xy) * (1.0 - farR));
    } else if (kind == 2) {
      let kr = bKeep(pw * 0.8, fx);
      s.rough = mix(max(s.rough, 0.6), s.rough, kr);
      s.n = normalize(mix(N, s.n, 0.5 + 0.5 * kr));
      D = mix(max(lp.z, 0.0) * 0.97, D, 0.7 + 0.3 * kr);
    }
  }
  if (gMode == 2u) {
    c *= clamp(c0 / max(gP.col.rgb, vec3f(0.005)), vec3f(0.2), vec3f(5.0));
    s.n = normalize(gN + U * nxy.x * 0.5); D = max(dot(s.n, L), 0.0); ao = 1.0;
    if (D2.x > 0.0) {
      s.n = gN; D = max(dot(s.n, L), 0.0);
      if (gAux > 0.5) { c *= 0.7; ao = 0.75; D *= 0.7; }
    }
  }
  c *= 1.0 - 0.15 * gWx4.x;
  s.alb = c * K.z;
  s.ao = ao;
  if (lp.z > 0.0) {
    D *= D0.w;
    roofsDirect(&s, D, L);
    ${
      host
        ? `//
    if (gFine > 0.5) {
      if (s.sh > 0.0) { s.sh *= bFine(gO, gW + L * (select(0.05, 0.12, kind == 0) / max(lp.z, 0.3)), N); }
      gFine = 0.0; gShOff = 0.3;
    }`
        : `gN = N * (1.0 + select(0.04, 0.1, kind == 0) / max(gO.st.w * 1.5, 0.005));`
    }
  } else { s.sh = 0.0; }
  gGeo = N;
  ${
    debug
      ? `  if (K.w > 0.5) {
    s.emit = select(select(select(vec3f(D), vec3f(ao), K.w > 1.5), nxy.xyx * 0.5 + 0.5, K.w > 2.5), vec3f(C.a), K.w > 3.5);
    s.alb = vec3f(0.0); s.spec = 0.0; s.sh = 0.0; s.metal = 0.0;
  }
`
      : ''
  }  return s;
}
`;
