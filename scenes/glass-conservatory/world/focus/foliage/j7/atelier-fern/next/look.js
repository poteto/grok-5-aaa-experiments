export const knobs = [1.0, 1.0, 0.9, 0.86, 1.1, 0.3, 0.4, 0.72, 0.7, -0.3, 1.35, 0.0, 1.0, 0.8, 0.6, 0.8];
export const textures = [
  { name: 'surf', rgb: 'surf.png', a: 'cover.png' },
  { name: 'tissue', rgb: 'tissue.png', a: 'gloss.png' },
];

export const layer = () => ({
  id: 'FernK',
  claim: 'folTag >= 1000 && folTag < 1500',
  prio: 5,
  surface: /* wgsl */ `
fn folFernKRect(t: i32) -> vec4f {
  if (t < 12) { return vec4f(f32(t % 8) * 0.125, f32(t / 8) * 0.25, 0.125, 0.25); }
  if (t < 20) { let i = t - 12; return vec4f(0.5 + f32(i % 4) * 0.125, 0.25 + f32(i / 4) * 0.125, 0.125, 0.125); }
  return vec4f(f32(t - 20) * 0.25, 0.5, 0.25, 0.5);
}

fn folFernKVeins(p: vec2f, asp: f32, fw: f32, seed: f32) -> vec4f {
  let a = abs(p.x); let sx = select(-1.0, 1.0, p.x >= 0.0);
  let y = p.y * asp;
  let rw = mix(0.13, 0.04, p.y);
  let rib = (1.0 - smoothstep(rw * 0.5, rw + fw, a)) * (1.0 - smoothstep(0.75, 1.0, p.y)) * saturate(rw * 2.5 / (fw + rw));
  let pitch = 0.62 + 0.12 * seed;
  let ph = (y - a * 0.75 - a * a * 0.35) / pitch + seed * 3.0 + sx * 0.37;
  let fork = smoothstep(0.45, 0.9, a) * 0.22;
  let f1 = abs(fract(ph + fork) - 0.5); let f2 = abs(fract(ph - fork) - 0.5);
  let d = (0.5 - max(f1, f2)) * pitch * 0.8;
  let lw = 0.05;
  let fade = saturate(1.6 - fw * 3.2);
  let lat = (1.0 - smoothstep(lw * 0.5, lw + fw, d)) * fade * saturate(lw * 3.0 / (fw + lw)) * smoothstep(0.05, 0.2, a) * (1.0 - smoothstep(0.8, 1.0, p.y));
  let cell = fract(ph);
  let dome = sin(cell * 3.14159) * fade * smoothstep(0.0, 0.3, a);
  let sl = cos(cell * 3.14159) * fade * smoothstep(0.0, 0.3, a);
  return vec4f(max(rib, lat * 0.7), dome, sx * (a * 0.5 - 0.35 * sl) , sl * 0.45);
}

fn folFernKSpec(si: SurfaceIn, s0: Surface, tile: i32, look: i32, cell: vec2f, lp: vec2f) -> Surface {
  let K3 = folKnob(3);
  var s = s0;
  if (s.model.w < 7.5) { return s; }
  let live = s.aux.z;
  let ag = f32(tile & 15) / 15.0;
  let yng = saturate(1.0 - ag / 0.4); let old = saturate((ag - 0.4) / 0.6);
  let col = max(si.col.rgb, vec3f(0.002));
  let own = clamp(log2((col.rb / col.g) / vec2f(0.54, 0.36)), vec2f(-0.8), vec2f(0.8)) * K3.z * live;
  let own3 = vec3f(own.x, 0.0, own.y);
  let firm = f32(look & 1);
  let K1 = folKnob(1); let K2 = folKnob(2);
  if (tile >= 16) {
    let want = luma(col) * select(1.5, 1.9, !si.front);
    s.albedo *= mix(1.0, clamp(want / max(luma(s.albedo), 1e-4), 0.5, 2.0), 0.7 * live);
    s.aux.y *= 0.4;
  }
  let pig = (mix(vec3f(0.84, 1.12, 0.40), vec3f(0.72, 1.12, 0.48), ag)) * exp2(own3 * 0.7 + K2.y * vec3f(0.3, 0.0, -0.3));
  var alb = mix(s.albedo, luma(s.albedo) * pig / luma(pig), 0.75 * live) * K3.y * 0.9;
  if (!si.front) { alb *= vec3f(0.88, 0.93, 0.8); }
  let th = vec3f(0.64, 1.0, 0.12) + yng * vec3f(0.08, 0.0, 0.06) - old * vec3f(0.08, 0.0, 0.06);
  var T = mix(s.transmission, luma(s.transmission) * th / luma(th), 0.7 * live) * exp2(own3 * 0.5);
  let gl = mix(1.0, 1.5, firm) * (1.0 + 0.2 * yng - 0.4 * old);
  folSpec.x = min(folSpec.x, 1.0) * K1.y * gl; folSpec.y = 0.0;
  s.aux.x *= K1.z * mix(1.0, 1.3, firm) * (1.0 - 0.25 * old);
  s.model.x = 0.0; s.aux.w = 1.0;
  s.roughness = max(s.roughness, K1.w - 0.08 * firm + 0.06 * old);
  if ((look & 2) == 0) {
    let along = floor(cell.x * 0.5) / 31.0;
    let p = vec2f(lp.x * 2.0 - 1.0, lp.y);
    let asp = clamp(folF.mv / max(folF.mu * 0.5, 1e-5), 2.0, 12.0);
    let fw = folF.fp / max(folF.mu * 0.5, 1e-5);
    let V = folFernKVeins(p, asp, fw, fract(si.extra.z) * 31.0);
    let k = K3.x * live; let near = saturate(1.5 - fw * 1.2) * k;
    let thick = (0.45 - p.y) * 0.6 + (0.5 - abs(p.x)) * 0.4 - (V.y - 0.5) * 0.4;
    let sg = select(-1.0, 1.0, si.front);
    s.n = folBump(s.n, -V.zw * 0.5 * near * sg); folN = s.n;
    alb *= exp2(-thick * 0.3 * k);
    alb = mix(alb, alb * vec3f(1.4, 1.35, 1.15), V.x * 0.5 * k);
    T *= exp2((-thick * 0.7 - V.x * 1.0 + 0.05) * k);
    s.aux.y = clamp(s.aux.y + (along - 0.55) * 0.0, -0.65, 0.35);
    folSpec.x *= mix(1.0, (0.6 + 0.8 * V.y) * (1.0 - 0.5 * V.x), near);
  }
  s.albedo = max(mix(vec3f(luma(alb)), alb, K2.z * 0.82), vec3f(0.0)); s.transmission = T;
  return s;
}
fn folFernKGrown(si: SurfaceIn, s0: Surface, tile: i32, look: i32, cell: vec2f, lp: vec2f) -> Surface {
  let K3 = folKnob(3);
  var s = s0;
  if (s.model.w < 7.5) { return s; }
  let live = s.aux.z;
  let ag = f32(tile & 15) / 15.0;
  let col = max(si.col.rgb, vec3f(0.002));
  let own = clamp(log2((col.rb / col.g) / vec2f(0.54, 0.38)), vec2f(-0.8), vec2f(0.8)) * K3.z * live;
  let own3 = vec3f(own.x, 0.0, own.y);
  var alb = s.albedo * exp2(own3 * 0.5);
  var T = s.transmission * exp2(own3 * 0.8 + live * mix(vec3f(0.05, 0.0, 0.0), vec3f(-0.1, 0.0, 0.05), ag));
  let firm = select(0.9, 1.1, (look & 1) == 1) * mix(1.05, 0.85, ag);
  folSpec.x *= firm;
  let rich = select(0.0, K3.w, look >= 8) * live;
  let pig = mix(vec3f(0.84, 1.12, 0.40), vec3f(0.74, 1.12, 0.48), ag) * exp2(own3);
  alb = mix(alb, luma(alb) * pig / luma(pig), saturate(rich * 0.8));
  if (!si.front) { alb *= mix(vec3f(1.0), vec3f(0.86, 0.92, 0.78), saturate(rich)); }
  s.aux.x *= mix(1.0, 0.6, saturate(rich));
  folSpec.x *= mix(1.0, 0.6, saturate(rich));
  s.roughness = mix(s.roughness, max(s.roughness, 0.72), saturate(rich));
  if ((look & 2) == 0) {
    let k = K3.x * live;
    let seed = fract(si.extra.z) * 97.0 + cell.x * 1.37 + cell.y * 7.1;
    let h = hash33(vec3f(seed, cell.x + 3.0, floor(si.extra.z) * 0.37));
    let p = vec2f(lp.x * 2.0 - 1.0, lp.y);
    let asp = clamp(folF.mv / max(folF.mu * 0.5, 1e-5), 2.0, 8.0);
    let fw = folF.fp / max(folF.mu * 0.5, 1e-5);
    let V = folFernKVeins(p, asp, fw, h.x);
    let near = saturate(1.5 - fw * 1.2) * k;
    let a = abs(p.x);
    let thick = (0.45 - p.y) * 0.7 + (0.5 - a) * 0.35 - (V.y - 0.5) * 0.5 + (h.y - 0.5) * 0.3;
    let sg = select(-1.0, 1.0, si.front);
    s.n = folBump(s.n, -V.zw * 0.55 * near * sg);
    folN = s.n;
    alb *= exp2((-thick * 0.35 + (h.z - 0.5) * 0.12) * k);
    alb = mix(alb, alb * vec3f(1.45, 1.38, 1.2), V.x * 0.55 * k);
    T *= exp2((-thick * 0.8 - V.x * 1.1 + 0.08) * k);
    s.model.y = clamp(s.model.y - thick * 0.5 * k, -1.6, 1.3);
    s.aux.y = clamp(s.aux.y + (smoothstep(0.0, 0.5, p.y) - 0.7) * 0.3 * k, -0.65, 0.35);
    let wax = (0.55 + 0.9 * V.y) * (1.0 - 0.6 * V.x) * (0.7 + 0.6 * h.z);
    folSpec.x *= mix(1.0, wax, near);
    s.aux.x *= mix(1.0, 0.75 + 0.4 * V.y, near);
    s.roughness = mix(s.roughness, s.roughness * (1.08 - 0.16 * V.y), near);
    let hb = hash33(vec3f(seed + 11.0, 5.0, cell.y));
    let chance = 0.012 + 0.07 * ag * ag;
    if (hb.x < chance && near > 0.0) {
      var m = 0.0; var halo = 0.0;
      if (hb.y < 0.5) {
        let c = vec2f((hb.z - 0.5) * 1.1, 0.3 + 0.5 * fract(hb.y * 7.3));
        let r = 0.25 + 0.3 * fract(hb.z * 5.1);
        let dd = length(vec2f(p.x - c.x, (p.y - c.y) * asp)) / r + 0.15 * sin(p.y * 23.0 + p.x * 9.0);
        m = 1.0 - smoothstep(0.7, 1.0 + fw, dd); halo = 1.0 - smoothstep(1.0, 2.2, dd);
      } else {
        let e = p.y + a * a * 0.08 - (0.92 - 0.2 * hb.z);
        m = smoothstep(0.0, 0.03 + fw / asp, e); halo = smoothstep(-0.15, 0.0, e);
      }
      let w = saturate(near * 1.5);
      alb = mix(alb, vec3f(0.13, 0.11, 0.03), halo * 0.45 * w);
      alb = mix(alb, vec3f(0.09, 0.06, 0.03), m * 0.85 * w);
      T = mix(T, vec3f(0.05, 0.03, 0.012), m * 0.85 * w);
      folSpec.x *= 1.0 - 0.7 * m * w;
    }
  }
  T.r = min(T.r, max(T.g * 0.95, s.transmission.r));
  s.albedo = alb; s.transmission = T;
  return s;
}
fn folFernKSurface(si: SurfaceIn) -> Surface {
  let K0 = folKnob(0); let K1 = folKnob(1); let K2 = folKnob(2);
  let id = folTag - 1000; let tile = id % 32; let look = id / 32;
  let grown = look >= 4;
  let strip = !grown && (tile < 12 || (tile >= 20 && tile < 24));
  let cell = floor(si.uv);
  let lp = saturate((si.uv - cell - 0.05) / 0.9);
  let side = select(-1.0, 1.0, fract(cell.x * 0.5) > 0.25);
  let along = saturate(floor(cell.x * 0.5) / 31.0 + (lp.x - 0.5) * 0.03 + lp.y * 0.05);
  let across = lp.y * (0.4 + 0.2 * cell.y);
  let open = tile >= 16;
  let puv = vec2f(0.5 + side * across * select(0.36, 0.46, open), select(0.14 + 0.5 * along, 0.08 + 0.84 * along, open));
  var q = si;
  q.uv = select(select(si.uv, vec2f(0.5 + (si.uv.x - 0.5) * 0.5 + 0.12 * sign(si.uv.x - 0.5), 0.25 + si.uv.y * 0.5), strip), puv, grown && (look & 2) == 0);
  var s = folPrev(q);
  if (look >= 12) { return folFernKSpec(si, s, tile, look, cell, lp); }
  if (grown) { return folFernKGrown(si, s, tile, look, cell, lp); }
  if (tile == 31) {
    s.albedo *= K0.w * 0.8; s.transmission *= 0.4 * K1.x; s.aux.w = 1.0; s.aux.x *= 0.5; folSpec.x *= 0.4;
    if (s.model.w < 7.5) { s.specular *= 0.4; }
    return s;
  }
  if (s.model.w < 7.5) { return s; }
  let R = folFernKRect(tile);
  let dx = folF.dx * R.zw; let dy = folF.dy * R.zw;
  let a = length(dx); let b = length(dy);
  let lod = clamp(log2(max(max(max(a, b) * 0.5, min(a, b)) * 1024.0, 1.0)), 0.0, 4.5);
  let inset = vec2f(exp2(lod) * 0.5 / 1024.0);
  let uv = R.xy + clamp(saturate(si.uv) * R.zw, inset, R.zw - inset);
  let A = textureSampleLevel(folTex, linSamp, uv, FOLTEX_surf, lod);
  let B = textureSampleLevel(folTex, linSamp, uv, FOLTEX_tissue, lod);
  let live = s.aux.z;
  let sg = select(-1.0, 1.0, si.front);
  let tilt = (A.xy * 2.0 - 1.0) * K0.x * select(0.8, 1.5, strip);
  let base = normalize(mix(si.n, s.n, 0.3));
  s.n = folBump(base, -tilt * sg);
  folN = s.n;
  let tone = (A.z * 2.0 - 1.0) * K0.y * select(1.0, 1.5, strip);
  let gap = (1.0 - A.w) * K0.z;
  let vein = B.x * 0.5; let thin = B.y * 2.0 - 1.0; let wear = B.z;
  let deep = clamp((si.col.a - 0.86) * 3.0, -0.8, 0.45) * K2.w;
  var alb = s.albedo * K0.w * exp2(tone * 0.9 + deep * 0.5);
  let la = luma(alb); let want = la * vec3f(0.78, 1.12, 0.42) * exp2(K2.y * vec3f(0.3, 0.0, -0.3));
  alb = mix(alb, want, K2.x * live);
  alb = mix(alb, alb * vec3f(1.35, 1.3, 1.15), vein * 0.6 * live);
  alb = max(mix(vec3f(luma(alb)), alb, K2.z), vec3f(0.0));
  var T = s.transmission * K1.x * exp2(thin * 0.7 + tone * 0.4 - vein * 1.2);
  alb = mix(alb, vec3f(0.11, 0.075, 0.03), wear * 0.85); T = mix(T, vec3f(0.06, 0.035, 0.012), wear * 0.85);
  s.albedo = alb * (1.0 - gap * 0.85) * select(1.0, 1.12, strip);
  s.transmission = T * (1.0 - gap * 0.85);
  s.aux.y = clamp(s.aux.y + deep * 0.6 - gap * 0.3, -0.75, 0.4);
  let gl = 0.5 + B.w;
  folSpec.x = min(folSpec.x, 1.0) * K1.y * gl * (1.0 - gap);
  folSpec.y = 0.0;
  s.aux.x *= K1.z * gl * (1.0 - gap);
  s.model.x = 0.0;
  s.roughness = max(s.roughness, K1.w);
  s.aux.w = 1.0;
  return s;
}`,
});
