export const KNOBS = {
  k: 1,
  dark: 1.1,
  pit: 0.6,
  crumb: 1.2,
  form: 1,
  bounce: 1,
  sun: 1,
  blue: 1,
  legs: 1,
  ao: 1,
  halo: 1,
  lift: 1,
  relief: 1,
  graze: 1.2,
  scale: 1,
  swell: 1,
  far: 1,
  grain: 1,
  crisp: 1,
  contact: 1,
  mark: 1.2,
  calm: 0.2,
  fill: 0.5,
  wall: 0.75,
  ease: 0.5,
  read: 0.5,
  tight: 0.7,
};

const FN = /* wgsl */ `
var<private> trk_w: f32 = 0.0;
var<private> trk_n: vec3f = vec3f(0, 1, 0);
var<private> trk_ao: f32 = 1.0;
fn trk_s(q: vec2f, gx: vec2f, gy: vec2f, T: f32, o: f32) -> vec3f {
  // near-isotropic filtering: long footprints smear the relief into streaks
  let la = length(gx); let lb = length(gy); let lm = max(max(la, lb), 1e-6); let lim = lm * 0.5 * ex_tracks_wall();
  let ax = select(gx, gx / max(la, 1e-7) * lim, la < lim && la > 1e-7); let ay = select(gy, gy / max(lb, 1e-7) * lim, lb < lim && lb > 1e-7);
  // the host's rubble, softened and brought to a common scale; the texture itself is shared and left alone
  let t = textureSampleGrad(tRub, repSmp, q / T + o, ax / T * 1.6, ay / T * 1.6).xyz;
  return vec3f(t.xy * 0.75 / (1.0 + 0.4 * length(t.xy)), clamp(t.z * 5.0, -1.5, 1.5));
}
fn trk_two(q: vec2f, gx: vec2f, gy: vec2f, o: f32, big: f32) -> vec3f {
  let s = ex_tracks_scale(); let a = trk_s(q, gx, gy, 0.3 * s, o); let b = trk_s(q.yx, gx.yx, gy.yx, 0.8 * s, o + 0.37);
  return a * 0.7 + vec3f(b.yx, b.z) * big;
}
// Multiple scattering inside a cavity: the share of light that has crossed snow loses red first.
fn trk_cav(V: f32, path: f32, gain: f32) -> vec3f {
  let rho = clamp(0.92 - 0.12 * gain, 0.5, 0.97);
  let G = V / (1.0 - rho * (1.0 - V));
  // e-folding depths of fresh snow, about 7, 13 and 20 cm
  let tint = exp(-(path * 0.25) / vec3f(0.07, 0.13, 0.2) * ex_tracks_blue());
  return vec3f(V) + (G - V) * tint / tint.g;
}
fn trk_swell(p: vec2f) -> f32 {
  var h = 0.0;
  for (var j = 6; j < 15; j++) { let s = ex_tracks_data(j); if (s.w > 0.0) { let r = saturate(distance(p, s.xy) / s.z); let q = 1.0 - r * r; h = max(h, s.w * q * q); } }
  return h * ex_tracks_swell();
}
fn trk_touch(p: vec2f) -> f32 {
  var o = 0.0;
  for (var j = 0; j < 4; j++) { let f = ex_tracks_data(j); let d = p - f.xy; o = max(o, f.z * exp(-dot(d, d) / 0.0016)); }
  return o;
}
fn trk_tan(n: vec3f, t: vec3f) -> vec3f { let u = t - n * dot(n, t); return u / max(length(u), 0.2); }
fn trk_lay(n: vec3f, tu: vec3f, tv: vec3f, g: vec2f) -> vec3f { return trk_tan(n, tu) * g.x + trk_tan(n, tv) * g.y; }
// 1 inside the zone kept for the stock crater
fn trk_zone(p: vec2f) -> f32 { let c = ex_tracks_data(5); if (c.z <= 0.0) { return 0.0; } return 1.0 - smoothstep(c.z * 0.7, c.z, distance(p, c.xy)); }
fn trk_legs(p: vec2f) -> f32 {
  var o = 0.0;
  for (var j = 0; j < 4; j++) { let f = ex_tracks_data(j); let d = p - f.xy; let r2 = dot(d, d); o = max(o, f.z * (0.6 * exp(-r2 / 0.003) + 0.4 * exp(-r2 / 0.012))); }
  return o;
}
`;

const BODY = /* wgsl */ `
  if (ex_tracks_k() > 0.0) {
    let trkK = saturate(ex_tracks_k()) * (1.0 - trk_zone(p));
    if (inside && reach > 0.0 && trkK > 0.0) {
      let a1 = textureSampleLevel(fA, linearSmp, uv, max(lod0, 1.0));
      let a2 = textureSampleLevel(fA, linearSmp, uv, max(lod0, 2.3));
      let a3 = textureSampleLevel(fA, linearSmp, uv, max(lod0, 3.3));
      let dep = -a.r; let depW = -a3.r;
            let deepK = smoothstep(0.035, 0.11, max(depW, dep * 0.6));
      // Seen from low, only the lip of a hollow shows. The lip loses light sideways into the hollow
      // in front of it, so read how deep that hollow is.
      let vh = normalize(v.xz + vec2f(1e-5));
      // coarser pixels lose small hollows to filtering, so they get more of this
      let farK = smoothstep(0.0012, 0.0018, dist * 2.0 / 1080.0 / abs(frame.proj[1][1])) * ex_tracks_far();
      // smaller prints: the shade gathered around a hollow stays close to it, less so in coarse pixels
      let tg = saturate(ex_tracks_tight()) * (1.0 - 0.6 * saturate(farK));
      let gz = (1.0 - smoothstep(0.12, 0.45, dot(v, nGeo))) * ex_tracks_graze() * (1.0 + 0.5 * farK);
      var ahead = 0.0; var aheadV = 1.0;
      if (gz > 0.0) {
        let st = vh * TP.deform.zw * (1.0 + 0.4 * farK) * (1.0 - 0.35 * tg);
        let q1 = uv + st * 0.025; let q2 = uv + st * 0.05; let q3 = uv + st * 0.085;
        let h1 = -textureSampleLevel(fA, linearSmp, q1, 1.5 - 0.5 * tg).r; let h2 = -textureSampleLevel(fA, linearSmp, q2, 2.0 - 0.6 * tg).r; let h3 = -textureSampleLevel(fA, linearSmp, q3, 2.5 - 0.6 * tg).r;
        ahead = (max(max(h1, h2 * 0.9), h3 * 0.7) - max(dep, 0.0) * 0.5) * (1.0 + 0.25 * tg);
        aheadV = min(textureSampleLevel(fB, linearSmp, q1, 1.5).w, textureSampleLevel(fB, linearSmp, q2, 2.0).w);
      }
      let lipK = saturate(gz * smoothstep(0.006, 0.045, ahead));
      let mask = saturate(max(max(a.a, a1.a * 1.2), lipK * 0.9));
      let b1 = textureSampleLevel(fB, linearSmp, uv, max(lod0, 0.8));
      let b2 = textureSampleLevel(fB, linearSmp, uv, max(lod0, 2.0));
      let c1 = textureSampleLevel(fC, linearSmp, uv, max(lod0, 1.0));
      let c2 = textureSampleLevel(fC, linearSmp, uv, max(lod0, 2.4));
      let c3 = textureSampleLevel(fC, linearSmp, uv, max(lod0, 3.8));
      // macro slope: walls take a broader gradient so columns do not flute
      let wk = saturate(ex_tracks_wall());
      let st2 = smoothstep(mix(0.5, 0.3, wk), mix(1.6, 1.1, wk), length(b1.xy));
      let cm = saturate(ex_tracks_calm());
      let cr = ex_tracks_crisp() * (1.0 - 0.6 * cm);
      let g0 = mix(mix(b.xy, b1.xy, 0.6 - 0.2 * saturate(cr)), b2.xy * 1.2, saturate(st2 * (0.7 - 0.15 * saturate(cr) + 0.15 * cm + 0.2 * wk)));
      let n0 = nrm(gb0 + g0);
      // broken-powder relief, projected on the wall
      let packed = saturate(a.g * 1.2 - a.b) * (1.0 - st2);
      let patchy = smoothstep(0.3, 0.7, vnoise3(wp * 9.0 + 3.0));
      let ck = saturate(max(a.a, a1.a)) * ex_tracks_crumb() * TP.feat.w * mix(1.0, 0.35 + 0.3 * cm, packed) * mix(0.45, 1.3, patchy) * mix(0.8, 1.15, saturate(a.b * 1.6)) * (1.0 - 0.35 * cm) * (1.0 + 0.6 * wk * smoothstep(0.003, 0.02, -dep));
      var gT = vec3f(0.0); var cT = 0.0;
      if (ck > 0.01) {
        let big = mix(0.5, 1.2, deepK) * (1.0 - 0.4 * cm);
        var w3 = abs(nrm(gb0 + b2.xy)); w3 = w3 * w3; w3 *= w3; w3 /= (w3.x + w3.y + w3.z);
        var gs = vec3f(0.0); var cv = 0.0; var ws = 0.0;
        let fx = dwx * (mix(1.5, 1.1, saturate(cr)) + cm); let fy = dwy * (mix(1.5, 1.1, saturate(cr)) + cm);
        // each projection's slopes are laid into the surface plane, so neither axis is lost on a slope
        if (w3.y > 0.04) { let t = trk_two(wp.xz, fx.xz, fy.xz, 0.1, big); gs += trk_lay(n0, vec3f(1, 0, 0), vec3f(0, 0, 1), t.xy) * w3.y; cv += t.z * w3.y; ws += w3.y; }
        if (w3.x > 0.04) { let t = trk_two(wp.zy, fx.zy, fy.zy, 0.4, big); gs += trk_lay(n0, vec3f(0, 0, 1), vec3f(0, 1, 0), t.xy) * w3.x; cv += t.z * w3.x; ws += w3.x; }
        if (w3.z > 0.04) { let t = trk_two(wp.xy, fx.xy, fy.xy, 0.7, big); gs += trk_lay(n0, vec3f(1, 0, 0), vec3f(0, 1, 0), t.xy) * w3.z; cv += t.z * w3.z; ws += w3.z; }
        gs /= max(ws, 0.1); cv /= max(ws, 0.1);
        gT = gs / (1.0 + 0.7 * length(gs)) * ck; cT = cv * ck;
      }
      // the open snow's own fine grain carries over onto disturbed snow
      var gF = vec3f(0.0);
      let fk = saturate(max(a.a, a1.a)) * ex_tracks_grain() * det;
      if (fk > 0.01) {
        let f0 = textureSampleGrad(tFine, repSmp, p / TFINE, dpx / TFINE, dpy / TFINE).xy;
        let sw = max(st2, smoothstep(0.2, 0.7, length(b1.xy)) * max(cm, wk));
        gF = trk_lay(n0, vec3f(1, 0, 0), vec3f(0, 0, 1), f0) * (1.0 - sw);
        if (sw > 0.05) {
          let nW = nrm(gb0 + b2.xy); let w2 = nW.xz * nW.xz / max(dot(nW.xz, nW.xz), 1e-4);
          let s1 = textureSampleGrad(tFine, repSmp, wp.zy / TFINE + 0.2, dwx.zy / TFINE, dwy.zy / TFINE).xy;
          let s2 = textureSampleGrad(tFine, repSmp, wp.xy / TFINE + 0.6, dwx.xy / TFINE, dwy.xy / TFINE).xy;
          gF += (trk_lay(n0, vec3f(0, 0, 1), vec3f(0, 1, 0), s1) * w2.x + trk_lay(n0, vec3f(1, 0, 0), vec3f(0, 1, 0), s2) * w2.y) * sw * (0.6 - 0.1 * cm);
        }
        gF *= fk * gk * frame.params2.z * mix(1.0, 0.6 + 0.3 * cm, packed);
      }
      let nT = normalize(n0 - gT * 0.9);
      let lw3 = vec3f(0.2126, 0.7152, 0.0722);

      // ---- sun, diffused through the surface
      let irrD = mix(c.r * 0.2 + c1.r * 0.5 + c2.r * 0.3, c.r * 0.35 + c1.r * 0.45 + c2.r * 0.2, saturate(cr));
      let irrW = mix(irrD, c2.r * 0.7 + c3.r * 0.3, mix(st2 * 0.7, 1.0, 0.25 * cm));
      let nl0 = dot(n0, l); let nlT = dot(nT, l);
      let modS = clamp(1.0 + (nlT - nl0) * (1.5 + 0.5 * cr) + cT * 0.12 * (1.0 + 0.4 * cr) - dot(gF, l) * 1.2, 0.6, 1.45 + 0.1 * cr);
      // soft shoulder keeps sun-facing walls from burning out
      let fl = saturate(ex_tracks_fill());
      let irrS = irrW / (1.0 + 1.2 * (1.0 - 0.5 * fl) * max(irrW - 0.15, 0.0)) * modS * ex_tracks_sun() * (1.0 - 0.5 * lipK);
      let nTB = normalize(nT + l * max(0.15 - nlT, 0.0));
      var sunT = vec3f(0.0);
      if (max(sv.sharp, sv.soft) > 0.0) {
        let br = min(vec3f(0.5), optBrdf(nTB, l, v, comp, 0.85));
        sunT = br * irrS * E * outer * alb * frame.params2.x;
        let pth = max(mix(c1.g, c2.g, 0.5), 0.004);
        let tr = optTrans(pth * 0.8, comp * 0.5) * (1.0 - b1.z) * sv.sharp * driftVis;
        let back = 0.8 + 0.5 * pow(max(dot(v, -l), 0.0), 4.0);
        sunT += mix(E, vec3f(dot(E, lw3)), 0.3) * tr * (0.35 / PI) * back * sss * alb * TP.tune.w;
      }

      // ---- sky and interreflection
      let V0 = clamp(mix(b1.w, b2.w, 0.35 + 0.4 * st2), 0.04, 1.0);
      let V1 = mix(V0, 0.3 + 0.7 * V0, fl);
      let Vt = clamp(mix(V1, min(V1, mix(aheadV, 0.3 + 0.7 * aheadV, fl)), 0.6 * lipK), 0.04, 1.0);
      let gain = ex_tracks_dark() * mix(1.0, ex_tracks_pit(), deepK);
      let cavT = trk_cav(Vt, 0.03 + max(dep, ahead * lipK) * 0.8, gain);
      let dEff = max(dep, ahead * 0.6 * lipK);
      let early = max(vec3f(0.4), mix(vec3f(1.0), vec3f(0.68, 0.74, 0.84), ex_tracks_dark() * (1.0 + 0.35 * farK) * smoothstep(0.001, 0.022, dEff) * mix(1.0, 0.6, deepK)));
      let deepL = 1.0 - 0.3 * ex_tracks_pit() * (1.0 - 0.6 * fl) * smoothstep(0.02, 0.14, max(dep, ahead * 0.5 * lipK)) * max(deepK, lipK * smoothstep(0.06, 0.14, ahead));
      let depH = mix(depW, -a2.r * 0.8, tg);
      let haloL = 1.0 - 0.12 * ex_tracks_halo() * (1.0 + 0.6 * farK) * smoothstep(0.0, 0.03, depH);
      // form: light arrives from the bright side of the sky around the sun
      let kd = normalize(vec3f(l.x, 1.1, l.z));
      let nF = normalize(mix(n0, nT, 0.6));
      let fmT = clamp(1.0 + ex_tracks_form() * (0.6 * dot(nF - nGeo, kd) + 0.15 * (nF.y - 1.0)), 0.7, 1.3);
      let grT = clamp(1.0 + (cT * 0.13 - dot(gT, kd) * 0.4) * (1.0 + 0.35 * cr), 0.82 - 0.05 * cr, 1.2 + 0.05 * cr) * clamp(1.0 - dot(gF, kd) * 0.9, 0.88, 1.12);
      let relT = clamp(1.0 + (a.r - a2.r) * 8.0 * ex_tracks_relief() * (1.0 - 0.8 * wk * st2) * (1.0 - 0.4 * cm) * (1.0 + 0.5 * cr), 0.86 - 0.05 * cr, 1.15 + 0.05 * cr);
      let skyT = mix(skyN, skyOpen, 0.75);
      var ambT = skyT * cavT * optAlbedo(comp) * alb * early * deepL * haloL * fmT * grT * relT * frame.params2.y * ex_tracks_lift();
      // sunlight bounced and diffused into the hollow from its lit surroundings
      if (Vt < 0.995) {
        let os = openSun(wp, v);
        let bn = optCavitySun(Vt, max(c3.b, sqrt(1.0 / Vt - 1.0)), comp, l.y);
        let Eb = mix(E, vec3f(dot(E, lw3)), 0.85) * (skyOpen / max(dot(skyOpen, lw3), 1e-4)) * vec3f(0.92, 1.0, 1.08) * 0.6;
        let Eb2 = mix(Eb, snowBounce(E, comp), 0.7 * fl);
        ambT += Eb2 * bn * alb * l.y / PI * os * driftVis * (1.0 - 0.7 * saturate(c1.r * 5.0)) * ex_tracks_bounce() * fmT * grT * deepL * early;
      }
      // light scattered through the walls keeps every hollow from going grey
      ambT = max(ambT, skyOpen * alb * frame.params2.y * vec3f(0.62, 0.66, 0.74) * fl * grT);
      // blend into the host's open snow
      let wIn = saturate(max(mask, smoothstep(0.0, 0.012, depH) * 0.8 * ex_tracks_halo())) * efade;
      trk_w = wIn * trkK; trk_n = nT;
      trk_ao = mix(1.0, mix(0.8, 0.5, deepK) * ex_tracks_ao(), trk_w);
      sunL = mix(sunL, sunT, trk_w);
      amb = mix(amb, ambT, trk_w);
      // prints keep a readable shade over their footprint, with the grain underneath intact
      let rd = ex_tracks_mark() * (1.0 - deepK) * trkK * efade;
      let rd2 = ex_tracks_read() * gz * (1.0 - deepK) * trkK * efade;
      if (rd > 0.0 || rd2 > 0.0) {
        let lr = 1.8 - 0.6 * tg;
        let s0 = -textureSampleLevel(fA, linearSmp, uv, lr).r;
        let k2 = saturate(smoothstep(0.003, 0.025 - 0.008 * saturate(farK), s0) * rd * (0.8 + 0.4 * farK));
        amb *= mix(vec3f(1.0), vec3f(0.82, 0.87, 0.95), k2);
        sunL *= mix(vec3f(1.0), vec3f(0.55, 0.6, 0.7), k2);
        // seen from low, a little of the hollow's shade carries onto the lip just behind it
        if (rd2 > 0.0) {
          let st = vh * TP.deform.zw;
          let s1 = -textureSampleLevel(fA, linearSmp, uv + st * 0.025, lr).r;
          let s2 = -textureSampleLevel(fA, linearSmp, uv + st * 0.05, lr + 0.3).r;
          let cov = smoothstep(0.006, 0.03, max(s0, max(s1, s2 * 0.7))) * (0.7 + 0.6 * vnoise3(wp * 22.0)) * (1.0 - smoothstep(0.004, 0.015, -dep));
          let k3 = saturate(cov * rd2 * (0.7 + 0.6 * farK));
          amb *= mix(vec3f(1.0), vec3f(0.8, 0.85, 0.93), k3);
          sunL *= mix(vec3f(1.0), vec3f(0.55, 0.6, 0.7), k3);
        }
      }
    }
  }
`;

const LEGS = /* wgsl */ `
  if (ex_tracks_k() > 0.0) {
    let bc = ex_tracks_data(4);
    let pe = p - bc.xy;
    if (bc.z > 0.0 && dot(pe, pe) < 1.0) {
      let ax = vec2f(cos(bc.w), sin(bc.w));
      let q = vec2f(dot(pe, ax) / 0.38, dot(pe, vec2f(-ax.y, ax.x)) / 0.15);
      let o = min(0.6, (trk_legs(p) * 0.42 + bc.z * 0.12 * exp(-dot(q, q))) * ex_tracks_legs() * saturate(ex_tracks_k()));
      amb *= (1.0 - o) * mix(vec3f(1.0), vec3f(0.94, 0.99, 1.06), o * 2.0);
      // firmer contact right at the leg, in sun and shade alike
      let tc = saturate(trk_touch(p) * 0.35 * ex_tracks_contact() * saturate(ex_tracks_k()));
      amb *= 1.0 - tc; sunL *= 1.0 - tc;
    }
  }
`;

export function shadeCode(src, log) {
  let code = src;
  const rep = (a, b, must = true) => {
    if (!code.includes(a)) {
      log.push(a.slice(0, 60));
      if (must) throw new Error('tracks: missing ' + a.slice(0, 60));
      return;
    }
    code = code.replace(a, () => b);
  };
  const ON = 'ex_tracks_k() > 0.0';
  rep('@fragment fn fs(', FN + '@fragment fn fs(');
  const OUT = `(${ON} && trk_zone(p) < 0.5)`;
  rep(
    'return -g / gl * wall * keepLip * TP.nearTex.w * (0.022 * lip + amp * lump);',
    `let trkE = saturate(ex_tracks_ease() * ex_tracks_k());
  return -g / gl * wall * keepLip * TP.nearTex.w * (0.022 * lip * (1.0 - 0.6 * trkE) + amp * lump * (1.0 - 0.4 * trkE));`,
    false,
  );
  rep('  var d = defH(p, lod);', `  var d = defH(p, lod); if (${ON} && !gCaster) { d += trk_swell(p); }`, false);
  rep(
    'wide = mix(pwW.a, 0.2 * smoothstep(0.006, 0.035, -a.r), sat(TP.ct0.x * 1.5) * (1.0 - pwZone(p)));',
    `wide = mix(pwW.a, 0.2 * smoothstep(0.006, 0.035, -a.r), sat(TP.ct0.x * 1.5) * (1.0 - pwZone(p))); if (${OUT}) { wide = 0.2 * smoothstep(0.004, 0.03, -a.r); }`,
    false,
  );
  rep('var dist01 = a.a; if (a.a > 0.0) {', `var dist01 = a.a; if (a.a > 0.0 && !${OUT}) {`, false);
  rep(
    'fn pwZone(p: vec2f) -> f32 {',
    `fn pwZone(p: vec2f) -> f32 { if (${ON}) { let zc = ex_tracks_data(5); return 1.0 - smoothstep(0.52 * zc.z / 0.7, max(0.01, 0.75 * zc.z / 0.7), distance(p, zc.xy)); }`,
    false,
  );
  rep('fn pwSoft(p: vec2f) -> f32 {', `fn pwSoft(p: vec2f) -> f32 { if (${OUT}) { return 0.0; }`, false);
  rep('fn pwShaft(p: vec2f) -> f32 {', `fn pwShaft(p: vec2f) -> f32 { if (${ON}) { return 0.0; }`, false);
  rep('if (rk > 0.01) {', `if (rk > 0.01 && !${OUT}) {`, false);
  rep(
    'rub = gsum * rk * TP.tune.z * (1.0 + 0.4 * steep)',
    'rub = gsum * rk * TP.tune.z * (1.0 - 0.3 * saturate(ex_tracks_ease() * ex_tracks_k())) * (1.0 + 0.4 * steep)',
    false,
  );
  rep(
    '* 9.0 * (1.0 - 0.8 * pwk) * TP.tune2.w + rcav * 1.6, 0.7, 1.2);',
    '* 9.0 * (1.0 - 0.8 * pwk) * TP.tune2.w * (1.0 - 0.35 * saturate(ex_tracks_ease() * ex_tracks_k())) + rcav * 1.6, 0.7 + 0.1 * saturate(ex_tracks_ease() * ex_tracks_k()), 1.2);',
    false,
  );
  rep(
    'let cav = snowCavity(V, asp, comp, TP.tune2.z) * optAlbedo(comp);',
    'let cav = snowCavity(V, asp, comp, TP.tune2.z * (1.0 - 0.2 * saturate(ex_tracks_ease() * ex_tracks_k()) * trk_zone(p))) * optAlbedo(comp);',
    false,
  );
  rep(
    'let k = sat(wide * 4.0 + dist01);',
    `let k = select(sat(wide * 4.0 + dist01), sat(wide * 4.0 + dist01 + reach), ${OUT});`,
    false,
  );
  rep('var sunL = direct;', 'var sunL = direct;\n' + BODY);
  rep('let col = sunL + amb;', LEGS + '  let col = sunL + amb;');
  rep(
    'setAmbientFraction(amb * snowAoShare(inCav), col);',
    'setAmbientFraction(amb * snowAoShare(inCav) * trk_ao, col);',
    false,
  );
  rep(
    'let ng = normalize(nD + v * max(0.05 - dot(nD, v), 0.0));',
    'let nO = normalize(mix(nD, trk_n, trk_w)); let ng = normalize(nO + v * max(0.05 - dot(nO, v), 0.0));',
    false,
  );
  return code;
}
