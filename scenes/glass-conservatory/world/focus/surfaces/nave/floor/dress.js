import { GAIN } from './shade.js';
const f = (v) => (+v).toFixed(5);

export const VERTEX = `fn materialVertex(v: VIn, inst: Instance, wp: vec3f, n: vec3f) -> vec3f { return wp; }`;

export const dress = (T) => /* wgsl */ `
fn srfNaveFloorTap(p: vec2f, l: i32, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(srfTex, anisoSamp, p, l, dx, dy); }
fn srfNaveFloorMoss(t: f32) -> vec3f { return mix(vec3f(0.016, 0.021, 0.008), vec3f(0.05, 0.062, 0.02), saturate(t)); }
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let kind = i32(si.extra.x + 0.5); let seed = si.extra.w;
  let fr = srfFrame(si.wp, si.n, si.uv);
  let kD = srfNaveFloorG(1); let kG = srfNaveFloorG(4);
  var c = si.col.rgb; var r = 0.85; var n = si.n; var ao = si.col.a; var sh = 0.0; var ind = 0.0; var sp = 0.0; var film = -0.8;
  let fine = 1.0 - smoothstep(0.004, 0.02, fr.fp);
  if (kind == 0) {
    let sc = 0.7; let q = si.uv / sc;
    let H = srfNaveFloorTap(q, ${T.stone}, fr.dx / sc, fr.dy / sc); let M = srfNaveFloorTap(q, ${T.stone + 1}, fr.dx / sc, fr.dy / sc);
    let gs = 0.3; let Gr = srfNaveFloorTap(si.uv / gs, ${T.grain}, fr.dx / gs, fr.dy / gs); let Gm = srfNaveFloorTap(si.uv / gs, ${T.grain + 1}, fr.dx / gs, fr.dy / gs);
    let cs = 0.4; let cw = srfWorld(si.wp, si.n);
    let Cv = srfNaveFloorTap(cw.uv / cs, ${T.cover}, cw.dx / cs, cw.dy / cs); let Cm = srfNaveFloorTap(cw.uv / cs, ${T.cover + 1}, cw.dx / cs, cw.dy / cs);
    let cav = saturate((0.6 - H.w) * 5.0); let low = saturate((0.5 - H.z) * 3.5);
    let chip = -gVary.x; let wet = gVary.y; let edge = -gVary.z;
    let nz = tnoise4(si.wp.xz * 2.3 + si.wp.y * 3.0) - 0.5;
    c *= 1.0 + ((M.r - 0.5) * 1.3 + (Gm.r - 0.5) * 1.1) * kD;
    c *= 1.0 - 0.35 * Gm.g * kD - 0.3 * cav;
    c *= mix(vec3f(1.0), vec3f(1.1, 0.98, 0.85), smoothstep(0.55, 0.85, M.g) * 0.8);
    c *= 0.8 + 0.35 * (nz.x + 0.5) + 0.2 * (nz.y);
    c *= 1.0 + 0.12 * edge * (1.0 - cav) + 0.2 * chip;
    let vert = 1.0 - abs(si.n.y);
    let streak = tnoise(vec2f((si.wp.x + si.wp.z) * 9.0, si.wp.y * 1.5)) - 0.5;
    c *= 1.0 - vert * (0.15 + 0.35 * streak);
    let lich = (1.0 - smoothstep(0.04, 0.06, Cm.b + (seed - 0.5) * 0.06)) * (1.0 - vert) * saturate(kG);
    c = mix(c, mix(c, vec3f(luma(c)), 0.5) * 1.35, lich * 0.6);
    let amp = 0.007 * (1.0 + chip);
    let g = (H.xy - 0.5) * 2.0 * (1024.0 / ${f(GAIN.stone)}) / sc * amp + (Gr.xy - 0.5) * 2.0 * (1024.0 / ${f(GAIN.grain)}) / gs * 0.0015 * kD;
    let gv = fr.T * g.x + fr.B * g.y; n = norm_safe(si.n - (gv - si.n * dot(gv, si.n)));
    sh = srfShadow(fr, si.n, ${T.stone}, sc, vec2f(0.0), H.z, amp) * 0.7;
    ind = -0.3 * cav;
    let damp = saturate(wet + 0.2 + nz.y * 0.5) * 0.8;
    c *= mix(1.0, 0.6, damp); r = mix(0.82, 0.6, damp);
    let soil = smoothstep(0.5, 0.75, si.extra.z + (Cm.g - 0.35) * 0.4 + low * 0.1 + nz.z * 0.25);
    c = mix(c, vec3f(0.06, 0.047, 0.034) * (0.6 + 0.9 * Cm.g), soil * 0.92);
    let moss = smoothstep(0.5, 0.6, si.extra.y * kG + (Cv.z - 0.5) * 0.6 + (Cm.g - 0.35) * 0.2 + nz.w * 0.3 + cav * 0.1);
    c *= mix(vec3f(1.0), vec3f(0.85, 0.88, 0.76), smoothstep(0.25, 0.55, si.extra.y * kG));
    c = mix(c, srfNaveFloorMoss(Cm.r + (Cv.z - 0.5) * 0.8), moss);
    let mg = (Cv.xy - 0.5) * 2.0 * (1024.0 / ${f(GAIN.cover)}) / cs * 0.006;
    let mv = cw.T * mg.x + cw.B * mg.y;
    n = norm_safe(mix(n, norm_safe(si.n - mv), max(moss, soil * 0.6)));
    r = mix(r, 0.92, max(moss, soil)); ind = mix(ind, (Cv.z - 0.6) * 0.8, moss); sp = -0.6 * max(moss, soil); sh *= 1.0 - moss * 0.6;
  } else if (kind == 1 || kind == 2) {
    let cs = select(0.35, 0.22, kind == 2); let q = si.wp.xz / cs;
    let dx = dpdx(si.wp.xz) / cs; let dy = dpdy(si.wp.xz) / cs;
    let Cv = srfNaveFloorTap(q, ${T.cover}, dx, dy); let Cm = srfNaveFloorTap(q, ${T.cover + 1}, dx, dy);
    let C2 = srfNaveFloorTap(q.yx * 2.3, ${T.cover + 1}, dx.yx * 2.3, dy.yx * 2.3);
    var moss = 1.0;
    if (kind == 1) { let cr = Cm.g * 0.6 + C2.g * 0.4; c = si.col.rgb * (0.45 + 1.3 * cr); moss = smoothstep(0.4, 0.7, si.extra.y + (Cv.z - 0.5) * 0.4); ind = (cr - 0.35) * 0.8; }
    let mc = select(srfNaveFloorMoss(Cm.r + (Cv.z - 0.5) * 0.8), si.col.rgb * (0.35 + 1.3 * Cm.r) * (0.6 + 0.9 * Cv.z), kind == 2);
    c = mix(c, mc, moss);
    let mg = (Cv.xy - 0.5) * 2.0 * (1024.0 / ${f(GAIN.cover)}) / cs * 0.005;
    n = norm_safe(si.n - vec3f(mg.x, 0.0, mg.y));
    ind = mix(ind, (Cv.z - 0.6) * 1.0, moss); r = 0.93; sp = -0.6;
    sh = srfShadow(srfWorld(si.wp, vec3f(0.0, 1.0, 0.0)), si.n, ${T.cover}, cs, vec2f(0.0), Cv.z, 0.006) * 0.5 * moss;
  } else if (kind == 3 || kind == 4) {
    let u = si.uv.x * 2.0 - 1.0; let v = si.uv.y; let au = abs(u);
    let nv = 6.0 + floor(seed * 5.0);
    let ph = v * nv - au * 1.6 - au * au * 0.6;
    let fw = fwidth(ph);
    let vein = (1.0 - smoothstep(0.03, 0.08 + fw, abs(fract(ph) - 0.5) )) * (1.0 - smoothstep(0.3, 0.8, fw)) * (1.0 - au * 0.6);
    let rib = 1.0 - smoothstep(0.02, 0.06 + fwidth(u), au);
    let q = vec2f(u * 0.6, v * 2.0) + seed * 17.0;
    let nz = tnoise4(q * 1.5) - 0.5; let nz2 = tnoise4(q * 5.0) - 0.5;
    let between = sin(fract(ph) * 3.14159);
    if (kind == 3) {
      let dec = si.extra.y; let wet = si.extra.z;
      c = mix(c, vec3f(luma(c)), 0.15) * 0.7; c *= 0.9 + 0.4 * nz.x + 0.25 * nz2.y * fine;
      let br = smoothstep(0.45, 0.75, dec * 0.7 + au * 0.35 + v * 0.15 + nz.z * 0.9 + nz2.w * 0.3);
      c = mix(c, c * vec3f(0.5, 0.45, 0.45), br * 0.8);
      let spot = smoothstep(0.7, 0.8, tnoise(q * 7.0)) * fine;
      c *= 1.0 - 0.4 * spot;
      c = mix(c, c * 1.3 + 0.012, (vein * 0.5 + rib * 0.7));
      c *= 0.88 + 0.2 * between * fine;
      c = mix(c, c * 0.62, wet * 0.8);
      r = mix(0.7, 0.5, wet); film = mix(-0.8, -0.5, wet);
      sh = (1.0 - ao) * 0.5; sp = -0.4 * (1.0 - wet);
    } else {
      c *= 0.9 + 0.3 * nz.x; c = mix(c, c * 1.35, rib * 0.6 + vein * 0.3);
      r = 0.55; film = -0.6; if (n.y < 0.0) { n = norm_safe(vec3f(n.x, -n.y * 0.6, n.z)); }
    }
    let bump = (cos(fract(ph) * 6.2832)) * 0.25 * fine;
    n = norm_safe(si.n + fr.B * bump + fr.T * (nz2.x * 0.3 * fine));
    if (!si.front) { c *= 0.95; }
  } else {
    let g = vnoise(si.wp.xz * 300.0 + si.wp.y * 200.0);
    c *= 0.75 + 0.5 * mix(0.5, g, fine); r = 0.85; sp = -0.4;
    if (kind == 6) { c *= mix(1.0, 0.65, si.extra.z); }
  }
  s.albedo = max(c, vec3f(0.0)); s.roughness = r; s.n = n; s.ao = ao; s.specular = select(0.3, 0.3, kind >= 3);
  if (kind >= 2) { s.model = vec4f((1.0 + film) * 0.8, 0.0, 0.0, 5.0); s.albedo *= 0.85; } else { s.model = vec4f(0.0, 0.0, film, 6.0); }
  s.aux = vec4f(sh, ind, sp, 2.0);
  return s;
}`;
