export const SECTIONS = {
  LAND: /* wgsl */ `  //
  var landW = 0.0; var landP = vec3f(0.0);
  if ($refl > 0.0 && V.y < 0.7) {
    var sl = skyline(p, Rh);
    if ($lhOn > 0.0) {
      let dl = vec2f($lhX, $lhZ) - i.w.xz; let dd = length(dl);
      let al = dot(dl / max(dd, 1e-3), Rh);
      let off = dd * sqrt(max(1.0 - al * al, 0.0));
      if (al > 0.0 && dd < 140.0) {
        nearW = (1.0 - smoothstep(5.0, 11.0, off)) * (1.0 - smoothstep(90.0, 140.0, dd));
        if (nearW > 0.0) { sl = vec2f(max(sl.x, 9.0 / max(dd, 3.0)), max(dd, 4.0)); }
      }
    }
    if (sl.x > 0.002) {
      let landEl = atan(sl.x) * $skyOcc;
      let facing = saturate(0.5 - 0.5 * dot(Rh, Lh));
      let landC = vec3f(0.075, 0.075, 0.06) * (frame.sunColor * (0.15 + 0.5 * facing) + skyL * 0.7) * $landK;
      let rough = smoothstep(0.05, 0.11, sigT);
      let tilt = mix(mix(0.8, $reflTilt, rough), $nrTilt, nearW);
      let sigR = sqrt(sig * sig + res * 0.5 * (1.0 - tilt * tilt));
      let TR = lutB(mu, max(sigR, 0.01));
      let ev = asin(mu);
      var rsl = slope;
      if (nearW > 0.0) {
        let pr = i.rest * inv; let gr = Vh * minor * 4.0 * inv;
        let rs = textureSampleGrad(waveT, rep, pr * $nrSc + 3.1 * inv, gx * $nrSc * $nrAn * inv, gr * $nrSc).yz * A.a.x;
        let bg = w0g(pr, gx * 4.0 * inv, gr, A.mixw).yz * A.a.x;
        rsl = mix(slope, bg * $nrBig + rs * $nrRip, nearW);
      }
      let mR0 = mix(ev, TR.z, mix($reflLift, $nrLift, nearW));
      let mR = mix(mR0, mR0 * $nrStr, nearW) - 2.0 * dot(rsl, Vh) * tilt;
      let sdR = max(TR.y * mix($reflBlur * mix(1.0, 1.8, smoothstep(0.1, 0.3, mu) * rough), $nrBlur, nearW), 0.003);
      let lo = max(mR - 1.1 * sdR, 0.0);
      if (U.misc.x > 0.5) {
        if (lo < landEl * 2.0 + 0.1) {
          let hi = max(mR + 1.1 * sdR, lo + 0.002);
          let D = clamp(sl.y, 4.0, 600.0) * $reflDist;
          let par = D / (D + dist);
          let P0 = vec3f(i.w.x, 0.0, i.w.z);
          let c0 = toClip(P0);
          let c1 = toClip((P0 + dirEl(Rh, ev + 0.02) * D) * vec3f(1.0, -1.0, 1.0));
          let c2 = toClip((P0 + dirEl(normalize(Rh + side * 0.02), ev) * D) * vec3f(1.0, -1.0, 1.0));
          let u0 = toUV(c0); let dE = (toUV(c1) - u0) / 0.02; let dA = (toUV(c2) - u0) / 0.02;
          let base = u0 + dA * clamp(dot(rsl, side) * 2.0 * mix($reflLat * mix(1.0, 2.0, smoothstep(0.1, 0.3, mu)), $nrLat, nearW) * mix(1.0, par, nearW), -0.3, 0.3);
          let stepA = (hi - lo) / 3.0 * par;
          let lod = clamp(log2(max(stepA / (frame.pixelAngle * 2.0), 1.0)) - 0.5, 0.0, 4.0);
          var acc = vec4f(0.0);
          for (var k = 0; k < 3; k++) {
            let e = mix(lo, hi, (f32(k) + 0.5) / 3.0);
            var q = base + dE * min(e - ev, 0.8);
            let inside = 1.0 - smoothstep(0.5, 0.6, max(abs(q.x - 0.5), abs(q.y - 0.5)));
            q = clamp(q, vec2f(0.001), vec2f(0.999));
            let fb = (1.0 - smoothstep(landEl - 0.01, landEl + 0.01, e)) * smoothstep(60.0, 200.0, sl.y) * 0.7;
            acc += mix(vec4f(landC * fb, fb), reflectionAtLod(q, lod), inside);
          }
          acc *= $refl / 3.0 * (1.0 - 0.75 * rough * smoothstep(0.12, 0.3, mu));
          landW = saturate(acc.a); landP = acc.rgb;
        }
      } else {
        let e0 = cdf(mR / sdR);
        landW = saturate((cdf((landEl - mR) / sdR) - (1.0 - e0)) / max(e0, 0.05)) * $refl;
        landP = landC * landW;
      }
    }
  }
`,
  BODY: /* wgsl */ `  //
  let Ein0 = sunL * max(L.y, 0.0) * 0.95 + skyL * 0.93;
  let Ein = mix(Ein0, vec3f(lum(Ein0)), $wb);
  let topW = smoothstep(0.45, 0.95, V.y);
  let alb = mix(vec3f($bodyR, $bodyG, $bodyB), vec3f(0.0045, 0.0075, 0.0055) * $topB, topW) * $bodyK;
  let tiltL = clamp(1.0 + $bodyVar * 3.0 * dot(-big, Lh) * (1.0 - topW), 0.5, 1.6);
  var body = alb * Ein * tiltL;
  let crest = saturate(hn * 0.5) * rk;
  let thru = saturate(dot(L, -V) * 0.5 + 0.5);
  body += alb * vec3f(0.8, 1.3, 1.0) * lum(sunL) * crest * (0.3 + thru * thru * thru) * $sss;

  let zS = sceneDepthRaw(uvS);
  let hasBed = zS > 0.0;
  let fd = max(-f.x, 0.0);
  var gapV = 1e3; var wd = fd;
  if (hasBed) { let S = worldFromDepth(uvS, zS); gapV = i.w.y - S.y; wd = max(gapV, 0.0); }
  let kd = vec3f($kdR, $kdG, $kdB) * $kdK;
  var H = mix(fd, wd, max(smoothstep(0.3, 0.7, V.y), 1.0 - smoothstep(1.0, 4.0, f.y)));
  if (!hasBed) { H = fd; }
  H *= $depthK;
  let Hmax = 2.6 / max(min(kd.r, kd.g), 0.05);
  if (H < Hmax) {
    let sr = big + fine * 0.3;
    let rf = refract(-V, normalize(vec3f(-sr.x, 1.0, -sr.y)), 0.75);
    let muv = max(-rf.y, 0.5);
    let mus = sqrt(1.0 - (1.0 - L.y * L.y) / 1.78);
    let bp = i.w.xz + rf.xz / muv * min(H, 4.0);
    let bq = vec2f(bp.x * 0.8 - bp.y * 0.6, bp.x * 0.6 + bp.y * 0.8);
    let bn0 = nz(bq / 173.0, log2(max(foot * 3.0, 1.0)));
    let bn = nz(bp / 53.0, log2(max(foot * 10.0, 1.0))) * 0.8 + bn0.grgr * 0.7;
    let bn2 = nz(bq / 11.3, log2(max(foot * 45.0, 1.0)));
    let Hn = max(H * (1.0 + (bn.r * 1.3 + bn2.r * 0.6) * $bedN), 0.0) + max(f.y - 6.0, 0.0) * 0.08 * $bedN;
    let Tr = exp(-kd * Hn * (1.0 / mus + 1.1 / muv)) * (1.0 - smoothstep(Hmax * 0.6, Hmax, H));
    let weedM = smoothstep(-0.12, 0.12, bn.g + bn2.a * 0.6 + ($weed - 0.5) * 0.6 + H * 0.05);
    let bedAlb = mix(vec3f(0.16, 0.135, 0.11), vec3f(0.085, 0.068, 0.03), weedM) * max(1.0 + bn2.r * 1.8, 0.3);
    var bedC = bedAlb * Ein;
    if (hasBed) {
      let Q = vec3f(bp.x, i.w.y - min(H, 4.0), bp.y);
      var uv2 = clamp(mix(uvS, toUV(toClip(Q)), $refr * smoothstep(0.0, 0.3, H)), vec2f(0.001), vec2f(0.999));
      let z2 = sceneDepthRaw(uv2);
      if (z2 <= 0.0 || z2 > i.pos.z) { uv2 = uvS; }
      let scn = sceneColor(uv2);
      let lim = lum(Ein) * 0.25;
      let sc2 = mix(vec3f(lum(scn)), scn, $bedSat);
      bedC = mix(bedC, sc2 / (1.0 + lum(sc2) / max(lim, 1e-5)), $bedMix);
    }
    let vis = mix($bedG, 1.0, smoothstep(0.1, 0.6, V.y));
    body = body * (1.0 - Tr) + bedC * $bed * mix(0.54, $bedTop, topW) * Tr * mix(vis, 1.0, 1.0 - smoothstep(0.0, 0.4, H));
  }
`,
  COMPOSE: /* wgsl */ `  var lc = mix(lum(landP) * mix(vec3f(1.0), hue, 0.35), landP, mix(0.85, 0.6, smoothstep(0.05, 0.11, sigT))) * min(Rm * mix(1.0, ratio, 0.8) * mix($landG, 1.0, smoothstep(0.1, 0.3, mu)), 1.0);
  if (nearW > 0.0) {
    let un = landP / max(landW, 1e-3);
    let warm = saturate((un.r - un.b) / max(lum(un), 1e-4) * 2.0);
    let br = smoothstep(yS * $nrT, yS * ($nrT + 1.2), lum(un)) * (1.0 - warm);
    let fade = mix(1.0, $nrFade, smoothstep(0.04, 0.1, mu)) * (1.0 - 0.7 * smoothstep(0.1, 0.16, mu));
    var rr = pow(max(ratio, 0.05), $nrCon);
    if ($nrDash > 0.0) {
      let dq = textureSampleGrad(waveT, rep, (i.rest * 2.0 + 7.3) * inv, side * minor * 12.0 * inv, Vh * minor * 5.0 * inv).yz;
      let dz = dot(dq, Vh) / max(sqrt(U.b0.y * 0.5), 0.01);
      rr *= exp($nrDash * clamp(dz, -2.5, 2.5) - 0.3 * $nrDash * $nrDash);
    }
    var nc = mix(vec3f(lum(landP)) * mix(vec3f(1.0), hue, $nrHue), landP, $nrSat) * mix(vec3f(1.0), vec3f(1.12, 1.0, 0.85), $nrWarm) * min(Rm * rr * $nrG * fade, 1.0);
    let cap = yS * Rm * $nrCap * max(landW, 0.05);
    nc = nc / (1.0 + lum(nc) / max(cap, 1e-5)) * (1.0 + 2.0 / $nrCap);
    let wsel = nearW * br;
    let dk = mix(vec3f(lum(lc)), lc, 0.3) * mix(vec3f(1.0), hue, 0.5);
    let keep = $nrKeep * nearW * (1.0 - wsel);
    lc = mix(mix(lc, dk, nearW), nc, wsel) * (1.0 - keep);
    landW *= 1.0 - keep;
  }
  spec0 = spec0 * (1.0 - landW) + lc;
  let F = min(Rm * mix(1.0, R4.w / max(E.w, 1e-3), 0.5), 0.9);
  var col = spec0 * gk + body * (1.0 - F);
`,
  FOAM: /* wgsl */ `  //
  if ($foam > 0.0) {
    var fm = 0.0;
    if (gapV < 0.2 && $shoreFoam > 0.0) {
      let fn2 = nz(p / 4.0 + vec2f(0.0, t * 0.03), log2(max(foot * 128.0, 1.0)));
      let lapm = (1.0 - smoothstep(0.0, 0.06 + 0.06 * f.z, gapV)) * smoothstep(0.0, 0.25, fn2.g + fn2.a * 0.6);
      fm = max(fm, lapm * $shoreFoam * saturate(f.z * 1.3) * (0.5 + fn2.b));
    }
    if (fm > 0.0) {
      fm = saturate(fm * $foam) * (1.0 - smoothstep(1.0, 4.0, foot) * 0.7);
      col = mix(col, vec3f(0.75) * (sunL * (0.4 + 0.6 * max(dot(N, L), 0.0)) + skyL), fm * 0.85);
    }
  }
`,
  EDGE: /* wgsl */ `  if (hasBed && $edge > 0.0) {
    let a = saturate(gapV / (0.03 * $edge + minor));
    if (a < 1.0) { col = mix(aerialPerspective(sceneColor(uvS) * mix(1.0, 0.6, $wet), i.w), col, a); }
  }
`,
  WET: /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) k: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((k << 1u) & 2u), f32(k & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) fc: vec4f) -> SurfaceOut {
  let uv = screenUV(fc);
  let z = sceneDepthRaw(uv);
  if (z <= 0.0) { discard; }
  let S = worldFromDepth(uv, z);
  if (S.y > 1.2 || S.y < -0.3) { discard; }
  let f = field(S.xz);
  if (f.y < -25.0 || f.y > 40.0) { discard; }
  let dist = distance(S, frame.camPos);
  let nn = nz(S.xz / 7.0, log2(max(dist * frame.pixelAngle * 70.0, 1.0)));
  let top = $wetH * mix(0.5, 1.2, saturate(f.z)) * (1.0 + nn.g * 1.2 + nn.a * 0.5);
  let w = (1.0 - smoothstep(top * 0.55, top, S.y)) * $wet;
  if (w <= 0.001) { discard; }
  let c = sceneColor(uv);
  let air = airLight(S);
  let c0 = max(c - air.inscatter, vec3f(0.0)) / max(air.transmittance, vec3f(0.05));
  var wc = max(mix(vec3f(lum(c0)), c0, 1.2), vec3f(0.0)) * 0.55;
  let sg = surge(S.xz, f);
  let fresh = 1.0 - smoothstep(0.0, 0.12 + U.sea.x * 0.5, S.y - max(sg, 0.0) - 0.02);
  let gl = $gloss * fresh * (1.0 - smoothstep(60.0, 250.0, dist)) * mix(0.12, 1.0, smoothstep(10.0, 14.0, distance(S.xz, vec2f(-275.00, -240.00))));
  if (gl > 0.01) {
    let Nw = normalize(terrainNormal(S.xz) + vec3f(nn.a, 0.0, nn.r) * 0.6);
    let V = normalize(frame.camPos - S);
    let Fw = 0.02 + 0.98 * pow(1.0 - saturate(dot(Nw, V)), 5.0);
    wc = wc * (1.0 - Fw * gl) + skyR(reflect(-V, Nw), 0.35) * Fw * gl;
  }
  return makeOutputLit(mix(c, wc * air.transmittance + air.inscatter, w), 1.0, S, S, 0.0, 0.5);
}
`,
};
