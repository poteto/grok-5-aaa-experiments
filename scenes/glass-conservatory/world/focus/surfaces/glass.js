const DROPS = /* wgsl */ `
fn srfDrops(q: vec2f, cell: f32, rmax: f32, dens: f32, seed: f32, px: f32, stretch: f32) -> vec4f {
  let cs = vec2f(cell, cell * (1.0 + stretch * 0.6));
  let g = q / cs; let c = floor(g);
  let h = hash22(c + seed); let h2 = hash22(c * 1.37 + seed + 11.0);
  if (h2.x > dens) { return vec4f(0.0); }
  let u = h2.y * h2.y;
  let r = rmax * (0.35 + 0.65 * u);
  let ctr = (c + 0.5 + (h - 0.5) * 0.4) * cs;
  var d = (q - ctr) / r;
  let lean = (fract(h.y * 9.1) - 0.5) * 0.5;
  d.x += d.y * lean * stretch;
  let sag = stretch * (0.3 + 0.9 * u);
  d.y = select(d.y / (1.0 + 1.3 * sag), d.y * 1.05, d.y < 0.0);
  d.x *= 1.0 + max(d.y, 0.0) * 0.5 * sag;
  var l = length(d);
  if (fract(h.x * 13.7) < 0.12) {
    let o = (hash22(c + seed + 5.0) - 0.5) * 2.0; let d2 = (d - o) / 0.7; let l2 = length(d2);
    let k = 0.5; let w = saturate(0.5 + 0.5 * (l2 - l) / k); let lm = mix(l2, l, w) - k * w * (1.0 - w);
    d = mix(d2, d, w); l = lm;
  }
  let aa = clamp(px / r, 0.06, 1.0);
  let m = (1.0 - smoothstep(1.0 - aa, 1.0 + aa * 0.5, l)) * saturate(2.4 * r / max(px, 1e-5) - 0.2);
  return vec4f(d, m, r / max(px, 1e-5));
}

fn srfRuns(q: vec2f, t: f32, px: f32, dens: f32) -> vec4f {
  let w = 0.14; let col = floor(q.x / w); let h = hash22(vec2f(col, 4.1));
  if (h.x > 0.4 * dens) { return vec4f(0.0); }
  let span = 1.2 + 1.4 * h.y;
  let ph = t * (0.08 + 0.12 * h.y) + h.x * 9.0;
  let adv = ph + 0.03 * sin(ph * 9.0) + 0.015 * sin(ph * 23.0 + col);
  let yy = (q.y + adv) / span; let cell = floor(yy); let u = fract(yy) * span;
  let hc = hash22(vec2f(col, cell) + 2.3);
  if (hc.x > 0.6) { return vec4f(0.0); }
  let len = 0.05 + 0.3 * hc.y * hc.y;
  let cx = (col + 0.3 + 0.4 * fract(hc.y * 7.1)) * w + (tnoise(vec2f(q.y * 0.9, col * 0.37)) - 0.5) * 0.06 + (tnoise(vec2f(q.y * 4.0, col * 0.71)) - 0.5) * 0.012;
  let dx = q.x - cx;
  let along = 1.0 - smoothstep(len * 0.2, len, u);
  let wd = max(0.001 + 0.0012 * along, px * 0.7);
  let cov = clamp(0.0022 / wd, 0.1, 1.0);
  let track = (1.0 - smoothstep(wd * 0.4, wd * 1.4, abs(dx))) * along * cov;
  let hr = 0.004 + 0.0015 * h.y;
  let hd = vec2f(dx, (u - 0.004) * 0.65) / hr; let hl = length(hd);
  let head = (1.0 - smoothstep(0.75, 1.15, hl)) * clamp(hr * 1.5 / px, 0.15, 1.0);
  if (head > track * 0.6) { return vec4f(hd, head, hr / px); }
  return vec4f(clamp(dx / wd, -1.0, 1.0), 0.35, track * 0.6, wd / px);
}
fn srfBehind(uv: vec2f, lod: f32) -> vec3f {
  return min(textureSampleLevel(matTex0, linSamp, clamp(uv, vec2f(0.001), vec2f(0.999)), lod).rgb, vec3f(30.0));
}`;

const SHADE = /* wgsl */ `
let gq = vec2f(dot(si.wp, across), dot(si.wp, uph));
let fade = 1.0 - smoothstep(7.0, 14.0, dist);
if (fade > 0.0 && px < 0.012) {
  let pane = 0.7 + 0.6 * fract(seed * 7.31);
  let cl = tnoise4(gq * 0.55 + 0.13);
  let dens = (0.35 + 0.8 * smoothstep(0.3, 0.7, cl.r)) * pane * srfK(6);
  var D4 = srfDrops(gq, 0.05, 0.0075, dens * 0.7, 1.0, px, 0.8);
  let B = srfDrops(gq + 3.3, 0.024, 0.0038, dens * 0.55, 7.0, px, 0.4);
  if (B.z > D4.z) { D4 = B; }
  if (px < 0.004) {
    let C = srfDrops(gq + 8.1, 0.011, 0.0016, dens * 0.5, 13.0, px, 0.1); if (C.z > D4.z) { D4 = C; }
  }
  let R4 = srfRuns(gq, si.time, px, pane);
  if (R4.z > D4.z) { D4 = R4; }
  let cov = D4.z * fade;
  if (cov > 0.002) {
    let sl = D4.xy; let l = length(sl);
    let skyL = skyRadiance(normalize(vec3f(-si.v.x, 0.6, -si.v.z)));
    let suv = si.fragCoord * F.viewport.zw;
    let here = srfBehind(suv, 1.0);
    let wide = srfBehind(suv + vec2f(-sl.x, sl.y) * 0.15, 3.0);
    let above = srfBehind(suv + vec2f(-sl.x * 0.05, -0.3), 3.0);
    let around = srfBehind(suv, 3.0);
    let sky2 = skyL * 0.4;
    let bright = saturate(luma(around) / max(luma(sky2), 1e-3));
    let light = max(max(above, around * 1.8), sky2 * 0.75) + F.sunColor.rgb * sh * fwd * 0.03;
    let dark = min(here, wide) * 0.08;
    let rim = smoothstep(0.3, 0.85, l);
    let low = smoothstep(-0.1, -0.65, sl.y);
    let near = saturate((D4.w - 0.8) / 2.0);
    var lens = mix(here, wide, 0.6) * mix(0.55, 1.1, low);
    lens = mix(lens, mix(dark, light, low), rim);
    let avg = mix(mix(wide, light, 0.3), dark * 2.0, smoothstep(0.15, 0.6, bright));
    lens = mix(avg, lens, near);
    let a = cov * 0.9;
    outc = vec4f(outc.rgb * (1.0 - a) + lens * a, 1.0 - (1.0 - outc.a) * (1.0 - a));
  }
}`;

export default {
  materials(M) {
    const m = M.glass;
    if (!m?.wgsl) return;
    const i = m.wgsl.indexOf('let gr = glassRain('),
      j0 = m.wgsl.indexOf('// sheet of mist on the glass'),
      j = m.wgsl.indexOf('(1.0 - fogA));', j0) + 14;
    if (i < 0 || j0 < i || j < j0) return;
    const old = m.wgsl.slice(i, j);
    M.glass = {
      ...m,
      sceneCopy: true,
      noMerge: true,
      wgsl: DROPS + m.wgsl.slice(0, i) + `if (srfK(6) < 0.05) { ${old} } else { ${SHADE} }\n    ` + m.wgsl.slice(j),
    };
  },
};
