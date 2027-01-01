import { DEFAULT_VERTEX } from '../../world/anim/wind-wgsl.js';
export { DEFAULT_VERTEX };

export const STANDARD =
  DEFAULT_VERTEX +
  /* wgsl */ `
fn triW(n: vec3f) -> vec3f { let w = pow(abs(n), vec3f(4.0)); return w / (w.x + w.y + w.z); }
fn planarUV(si: SurfaceIn) -> vec2f {
  let an = abs(si.n);
  if (an.y > an.x && an.y > an.z) { return si.wp.xz; }
  if (an.x > an.z) { return si.wp.zy; }
  return si.wp.xy;
}

fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let base = M.p[0].rgb * si.col.rgb;
  var rough = M.p[0].w; let metal = M.p[1].x;
  let pat = i32(M.p[2].x + 0.5); let sc = M.p[2].y; let vari = M.p[2].z; var wet = max(M.p[2].w, si.extra.w * 0.0);
  let sec = M.p[3].rgb; let bump = M.p[3].w;
  var alb = base; var h = 0.0; var ao = 1.0;
  let uv = planarUV(si) * sc;
  let n1 = tfbm(uv * 0.05); let n2 = tfbm(uv * 0.31 + 3.1); let n3 = tnoise(uv * 2.7);
  if (pat == 1) { //
    let cell = floor(uv); let f = fract(uv);
    let jit = hash22(cell);
    let edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
    let grout = 1.0 - smoothstep(0.012, 0.03, edge + (n3 - 0.5) * 0.01);
    let tone = 0.85 + 0.3 * hash12(cell + 3.3);
    alb = base * tone * (0.8 + 0.4 * n2) * (0.9 + 0.2 * n3);
    alb = mix(alb, sec, grout);
    h = (1.0 - grout) * 0.004 + n2 * 0.003 + n3 * 0.001;
    rough = mix(rough, 0.9, grout) + (n2 - 0.5) * 0.15;
    ao = 1.0 - grout * 0.5;
    //
    let pud = smoothstep(0.55, 0.62, tfbm(si.wp.xz * 0.08 + 1.7)) * wet;
    wet = max(wet * 0.5, pud);
  } else if (pat == 2) { //
    var b = uv * vec2f(1.0, 3.0);
    let row = floor(b.y); b.x += 0.5 * (row - 2.0 * floor(row * 0.5));
    let cell = floor(b); let f = fract(b);
    let e = min(min(f.x, 1.0 - f.x) * 3.0, min(f.y, 1.0 - f.y));
    let mortar = 1.0 - smoothstep(0.06, 0.12, e + (n3 - 0.5) * 0.05);
    let tone = hash12(cell + 1.7);
    alb = base * (0.7 + 0.5 * tone) * (0.85 + 0.3 * n3) ;
    alb = mix(alb, alb * vec3f(0.6, 0.55, 0.6), step(0.85, tone));
    alb = mix(alb, sec, mortar);
    h = (1.0 - mortar) * 0.006 + n3 * 0.002;
    rough = mix(rough, 0.95, mortar);
    ao = 1.0 - mortar * 0.4;
  } else if (pat == 3) { //
    let cell = floor(uv); let f = fract(uv) - 0.5;
    let chk = (cell.x + cell.y) - 2.0 * floor((cell.x + cell.y) * 0.5);
    let edge = 0.5 - max(abs(f.x), abs(f.y));
    let grout = 1.0 - smoothstep(0.01, 0.025, edge);
    let r = length(f); let dia = abs(f.x) + abs(f.y);
    let motif = smoothstep(0.02, 0.0, abs(dia - 0.32) - 0.03) + smoothstep(0.1, 0.08, r);
    var tc = mix(base, sec, chk);
    tc = mix(tc, M.q[0].rgb, clamp(motif, 0.0, 1.0) * (1.0 - chk) );
    alb = tc * (0.9 + 0.2 * n2) * (0.95 + 0.1 * hash12(cell));
    alb = mix(alb, vec3f(0.25, 0.23, 0.2), grout);
    h = (1.0 - grout) * 0.002;
    rough = mix(rough + (n2 - 0.5) * 0.2, 0.9, grout);
    ao = 1.0 - grout * 0.3;
  } else if (pat == 4) { //
    let chip = smoothstep(0.62, 0.66, tfbm(si.wp.xz * 0.9 + si.wp.y * 0.7) * 0.7 + n3 * 0.3 + si.extra.x * 0.3);
    let rust = smoothstep(0.5, 0.8, tfbm(vec2f(si.wp.x + si.wp.z, si.wp.y * 0.2) * 1.3)) * si.extra.y;
    alb = mix(base * (0.94 + 0.08 * n2), vec3f(0.05, 0.045, 0.04), chip);
    alb = mix(alb, sec, rust * 0.7);
    rough = mix(rough, 0.55, chip); rough = mix(rough, 0.85, rust);
    s.metalness = chip * 0.6 * (1.0 - rust);
    h = -chip * 0.0006 + n3 * 0.0002;
  } else if (pat == 5) { //
    let vo = voronoi(uv * 3.0);
    alb = base * (0.6 + 0.6 * n2) * (0.8 + 0.4 * vo.z);
    alb = mix(alb, sec, smoothstep(0.55, 0.7, n1) * 0.8);
    h = vo.x * 0.01 + n3 * 0.004;
    rough = 0.95;
  } else if (pat == 6) { //
    let q = vec2f(si.uv.x * 6.0, si.uv.y * 0.8) * sc;
    let fis = abs(tfbm(q * vec2f(1.0, 0.25)) - 0.5) * 2.0;
    let ridge = smoothstep(0.0, 0.25, fis);
    alb = mix(base * 0.35, base * (0.8 + 0.4 * n3), ridge);
    alb = mix(alb, sec, smoothstep(0.6, 0.75, tfbm(q * 0.3)) * vari);
    h = ridge * 0.01;
    ao = 0.5 + 0.5 * ridge;
    rough = 0.9;
  } else if (pat == 7) { //
    let vo = voronoi(uv * 8.0);
    let stone = smoothstep(0.5, 0.3, vo.x);
    alb = mix(base * 0.5, base * (0.7 + 0.6 * vo.z), stone) * (0.9 + 0.2 * n3);
    h = stone * (0.5 - vo.x) * 0.02;
    ao = 0.6 + 0.4 * stone;
  } else if (pat == 8) { //
    let pl = floor(uv.x * 4.0); let f = fract(uv.x * 4.0);
    let grain = tfbm(vec2f(uv.x * 20.0, uv.y * 0.7 + pl * 3.1) );
    alb = base * (0.75 + 0.5 * grain) * (0.85 + 0.3 * hash11(pl));
    let gap = 1.0 - smoothstep(0.0, 0.04, min(f, 1.0 - f));
    alb *= 1.0 - gap * 0.7; h = -gap * 0.003 + grain * 0.001;
  } else if (pat == 9) { //
    let moss = smoothstep(0.45, 0.65, tfbm(si.wp.xz * 0.7 + si.wp.y) + (si.n.y) * 0.25 - 0.1) ;
    alb = base * (0.75 + 0.5 * n2) * (0.9 + 0.2 * n3);
    alb = mix(alb, sec * (0.7 + 0.6 * n3), moss * vari);
    h = n2 * 0.004 + moss * n3 * 0.004;
    rough = mix(rough, 0.95, moss);
  } else if (pat == 10) { //
    let g = tfbm(uv * 1.3); let g2 = tnoise(uv * 9.0);
    alb = mix(base, sec, smoothstep(0.3, 0.7, g)) * (0.75 + 0.5 * g2);
    h = g2 * 0.01; rough = 0.85;
  } else if (pat == 11) { //
    alb = base * (0.92 + 0.12 * n2); h = n3 * 0.0005;
  } else {
    alb = base * (1.0 - vari * 0.5 + vari * n2);
  }
  //
  let porosity = clamp((rough - 0.2) / 0.6, 0.0, 1.0);
  let coat = smoothstep(0.5, 0.9, wet);
  alb = mix(alb, wetAlbedo(alb, porosity), wet * (1.0 - metal));
  rough = mix(rough, 0.08, coat * 0.85);
  s.albedo = alb; s.roughness = clamp(rough, 0.03, 1.0);
  s.metalness = max(s.metalness, metal); s.specular = M.p[1].y;
  s.clearcoat = max(M.p[1].z, coat * 0.6); s.clearcoatRough = select(M.p[1].w, 0.05, coat > 0.3);
  s.ao = ao * si.col.a;
  if (bump > 0.0) { s.n = bumpNormal(si.n, si.wp, h, bump * (1.0 - wet * 0.8)); }
  return s;
}`;

export const FOLIAGE =
  DEFAULT_VERTEX +
  /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let across = si.uv.x * 2.0 - 1.0; let along = si.uv.y;
  var alb = si.col.rgb * M.p[0].rgb;
  let age = si.extra.x; let dry = si.extra.y; let rnd = si.extra.z;
  //
  let mid = 1.0 - smoothstep(0.0, 0.035 + 0.03 * (1.0 - along), abs(across));
  let lv = abs(across) ;
  let veinPhase = along * M.p[2].x - lv * 1.8;
  let vf = abs(fract(veinPhase) - 0.5) * 2.0;
  let vw = max(fwidth(veinPhase) * 2.0, 1e-3);
  let vein = (1.0 - smoothstep(0.0, 0.12 + vw, 1.0 - vf)) * (0.12 / (0.12 + vw)) * smoothstep(0.05, 0.2, lv) * step(0.5, M.p[2].x);
  let veinAll = clamp(mid + vein * 0.5, 0.0, 1.0);
  //
  let cabAmt = select(0.2, M.q[1].y, M.q[1].y > 0.0);
  let cab = (rnd * 2.0 - 1.0) * cabAmt;
  let mott = tnoise(si.uv * vec2f(3.0, 7.0) + rnd * 31.0);
  let rVar = (1.0 + cab * vec3f(0.9, 0.85, 0.1)) * (0.9 + 0.2 * mott);
  let tVar = (1.0 + cab * vec3f(1.0, 0.95, 0.3)) * (0.85 + 0.3 * mott);
  let ageTint = mix(vec3f(1.0), vec3f(1.25, 1.1, 0.6), age * 0.5);
  let dryCol = vec3f(0.101, 0.058, 0.032) * (0.7 + 0.6 * rnd);
  alb = mix(alb * rVar * ageTint, dryCol, dry);
  var under = !si.front;
  if (under) {
    if (M.q[0].w > 0.5) { alb = mix(M.q[0].rgb * M.p[0].rgb * rVar * ageTint, dryCol, dry); }
    else { alb = mix(alb, alb * vec3f(1.3, 1.35, 1.25) + 0.02, M.p[2].w); }
  }
  alb = mix(alb, mix(alb * 1.3, vec3f(0.10, 0.12, 0.05), 0.25), veinAll * 0.6 * (1.0 - dry));
  s.albedo = alb;
  let underRough = select(M.p[0].w + 0.15, M.q[1].z, M.q[1].z > 0.0);
  let wet = M.p[3].z;
  s.roughness = clamp(mix(select(M.p[0].w, underRough, under) + (mott - 0.5) * 0.15, 0.12, wet * 0.7), 0.05, 1.0);
  s.specular = M.p[2].y;
  //
  var T = max(M.p[1].rgb * M.p[1].w, vec3f(1e-4)) * tVar;
  let thick = 1.0 + (fract(rnd * 7.31) - 0.5) * 2.0 * M.q[1].w;
  T = pow(T, vec3f(thick));
  T *= (1.0 - veinAll * 0.5);
  T = mix(T, vec3f(0.068, 0.028, 0.002), dry);
  s.transmission = select(T, vec3f(0.0), M.p[1].w <= 0.0);
  s.transFwd = select(0.2, M.q[1].x, M.q[1].x > 0.0);
  s.clearcoat = max(M.p[2].z * select(1.0, 0.3, under), wet * 0.5); s.clearcoatRough = mix(0.25, 0.08, wet);
  s.ao = si.col.a;
  let h = -mid * 0.0015 - vein * 0.0005 + mott * 0.0005;
  s.n = bumpNormal(si.n, si.wp, h, 1.0);
  return s;
}`;
