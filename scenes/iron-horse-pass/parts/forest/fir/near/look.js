export const LK_COMMON = `
fn lkFade(s: f32, pxu: f32) -> f32 { return smoothstep(2.0, 4.5, s * pxu); } // feature of s metres
fn lkOn(T: Tree) -> bool { return (T.id.w & 16u) != 0u; }
`;
export const LK_LOD = ` if (lkOn(T) && (tu.cap.y & 7u) > 4u) { tgt *= 1.2; }`;
export const LK_TIER = `  if (lkOn(T) && (tu.cap.y & 7u) < 5u && hpx0 > 170.0) {
    if ((tu.cap.y & 8u) != 0u) { lvl = 0; morph = 1.0; sub = 1.0; soft = 0.0; }
    if (lvl == 0 && soft < 0.5) { tier = 2u; cntv = max(cntv, 2.5); }
  }
`;
export const LK_EXPAND = `
// larch: green-gold where chlorophyll lingers, gold, then amber as needles dry
fn lkTurn(p: f32) -> vec3f {
  let q = clamp(p * 1.2, -1.5, 1.5);
  let t = select(vec3f(1.0 + 0.1 * q, 1.0 - 0.08 * q, 1.0 + 0.1 * q), vec3f(1.0 + 0.07 * q, 1.0 - 0.055 * q, 1.0 - 0.15 * q), q > 0.0);
  return t * (1.15 / (0.425 * t.x + 0.715 * t.y + 0.011 * t.z)) * (1.0 - 0.1 * max(q - 0.5, 0.0) - 0.06 * max(-q - 0.4, 0.0));
}
// conifer: this year's needles paler and yellower, older ones darker
fn lkAge(y: f32, p: f32) -> vec3f {
  let q = clamp(y * 0.65, -1.5, 1.5);
  return vec3f(1.0 + 0.32 * q + 0.08 * p, 1.0 + 0.28 * q, 1.0 + 0.16 * q - 0.1 * p);
}
fn lkCode(w: u32) -> vec4f { return vec4f(vec3f(f32(w & 31u), f32((w >> 5u) & 31u), f32((w >> 10u) & 31u)) / 15.5 - 1.0, f32((w >> 17u) & 7u) / 7.0); }
// Needles per spray, by the spray's area on screen.
fn lkStrands(w: u32, top: f32, kind: u32, px: f32) -> f32 {
  let k = 1.0 - 0.4 * smoothstep(0.3, 0.8, f32((w >> 17u) & 7u) / 7.0);
  return clamp(px / select(4.0, 2.2, kind == 0u) * k, select(5.0, 8.0, kind == 0u), top);
}
fn lkFoliage(T: Tree, P: vec3f, kind: u32, g: vec4f, pxu: f32, D0: vec3f, A0: vec3f) -> TrLight {
  let larch = kind == 0u; let sh = tu.cap.y & 7u;
  let k = lkFade(1.0, pxu); let k2 = lkFade(0.5, pxu);
  let e = g.z * k * select(2.5, 1.5, larch);
  if (larch) { // the hero larch: deep gold, darker pockets, highlights held below white
    let rv = P.xz - T.p.xz; let L = frame.sunDir.xz;
    var t = lkTurn((g.y + dot(rv / max(length(rv), 0.3), L / max(length(L), 1e-3)) * 0.2) * k) * vec3f(1.5, 1.585, 2.06);
    if (sh == 3u) { t *= vec3f(0.6, 0.76, 0.6); } // seen far off in shot 3 it would turn orange
    if (sh > 4u) { t *= vec3f(0.87, 1.1, 1.24); }
    let c = e * 0.8;
    var D = D0 * t * vec3f(1.0, 1.0, 0.8) * clamp(1.05 + 0.6 * c, 0.3, 1.6); let A = A0 * t * 1.05 * clamp(1.0 + 0.5 * c, 0.4, 1.4);
    let y = dot(D, vec3f(0.3, 0.6, 0.1)) / max(frame.sunE.g * 0.1, 1e-4);
    D /= sqrt(1.0 + y * y) / 1.2;
    return TrLight(D, A, 0.0);
  }
  let t = lkAge(g.x * k2, g.y * k) * vec3f(0.57, 0.62, 0.71) * (1.0 - 0.4 * (g.w - 0.4) * k);
  var D = D0 * t * 1.12 * clamp(1.0 + 0.5 * e, 0.4, 1.6);
  let y = dot(D, vec3f(0.3, 0.6, 0.1)) / max(frame.sunE.g * 0.065, 1e-4); // hold pale highlights
  D /= sqrt(1.0 + y * y) / 1.1;
  return TrLight(D, A0 * t * 0.78 * clamp(1.0 + 0.45 * e, 0.4, 1.6), 0.0);
}
// Cards of these crowns at a distance.
fn lkCard(O: Lit, D: vec3f, A: vec3f, V: vec3f, pxu: f32, lvl: f32, kind: u32, crown: vec4f, spreadK: f32, agg4: vec4f) -> Lit {
  let gn = select(1.0, 0.95, kind == 0u);
  return cdBuild(O, D * gn, A * gn, V, pxu, lvl, kind, crown, spreadK, vec4f(agg4.xy, 1.0, agg4.w));
}
`;
export const LK_AREA = `select(1.0, 1.3, own)`;
export const LK_CON = `
    if (own) { rad = normalize(hx * sg + hy * (gr.z - 0.5) * 1.8); d0 = normalize(ax * (1.0 + 0.5 * tt) + rad * (0.6 + 0.3 * gr.x)); bendv.y += select(0.08, 0.0, kind == 2u); spread *= 1.4; aspect *= 0.78; }`;
export const LK_SHADE = ` if (own) { s.g = vec2f(t, gr.x - 0.5); s.shade = clamp((1.0 + (s.shade - 1.0) * 1.25) * (1.0 + 0.25 * loc), 0.3, 1.8); }`;
export const LK_STRAND = `
// One larch spray: a thin dark twig that arches over and hangs, strung with small tufts of short needles.
fn lkTuft(E: Lit, j: u32, r: vec3f, s0: Strand) -> Strand {
  var s = s0;
  let cnt = clamp(E.v.w, 1.0, f32(NS));
  if (f32(j) >= cnt) { s.on = false; return s; }
  let len = length(E.a.xyz) + 1e-5; let ax = E.a.xyz / len;
  let grow = sqrt(saturate(cnt - f32(j)));
  let each = 2.0 * len * E.c.w / cnt * 1.65;
  let tr = h3(trHash(E.k.w * 31u + 17u));
  let nx = normalize(cross(ax, vec3f(0.13, 1.0, 0.07))); let ny = cross(nx, ax);
  let hang = saturate(-ax.y);
  let bend = vec3f(0.0, -0.35 * (0.4 + 1.2 * tr.x), 0.0) * (1.0 - 0.7 * hang) + nx * (tr.y - 0.5) * 0.5;
  let a0 = ax - bend * 0.6; let tl0 = 2.0 * len * 1.05; let r0 = E.c.xyz - E.a.xyz;
  let NW = select(0u, 2u, cnt > 10.0 && fract(tr.z * 7.3) < 0.3); let wood = j < NW;
  let i = j - min(j, NW);
  let Q = select(1u, 2u, cnt > 12.0);
  let node = select(i / Q, j, wood); let q = i % Q;
  let nodes = max((cnt - f32(NW)) / f32(Q), 1.0);
  let G = select(1u, 2u, nodes > 8.0); let g = node % G; let per = max(nodes / f32(G), 1.0);
  let nr3 = h3(trHash(E.k.w * 13u + node * 4099u));
  let gr = h3(trHash(E.k.w * 7u + g * 7919u + 5u));
  var root = r0; var d0 = a0; var bv = bend; var tl = tl0;
  if (g > 0u) {
    let s1 = 0.2 + 0.45 * tr.z; let sd = select(-1.0, 1.0, tr.x > 0.5);
    root += (a0 * s1 + bend * s1 * s1) * tl0;
    d0 = normalize(ax + nx * sd * (0.5 + 0.4 * gr.x) + ny * (gr.y - 0.5) * 0.7);
    bv = vec3f(0.0, -0.35 * (0.5 + 1.2 * gr.z), 0.0) * (1.0 - 0.6 * hang); tl = tl0 * (0.45 + 0.4 * gr.y);
  }
  let t = mix(0.22, 1.0, min((f32(node / G) + 0.2 + 0.6 * nr3.x) / per, 1.0));
  let tg = normalize(d0 + bv * 2.0 * t);
  let at = root + (d0 * t + bv * t * t) * tl;
  let na = nr3.y * 6.28 + f32(q) * 6.2832 / f32(Q) + r.x * 1.2; let nr = nx * cos(na) + ny * sin(na);
  var dir = normalize(tg * 0.75 + nr * (0.966 + 0.828 * r.y) + vec3f(0.0, -0.2, 0.0));
  let sz = (1.0 + 0.8 * (nr3.z - 0.5)) * (0.8 + 0.4 * r.z) * (1.1 - 0.4 * t * t);
  let ar = each * sz * sz;
  var cl = sqrt(ar * 3.6 * 0.5) + 1e-4; var cw = ar / (2.0 * cl);
  var cc = at + dir * (cl * 0.8 + E.c.w * 0.5 * r.z);
  let loc = dot(normalize(cc - E.c.xyz + nr * len * 0.5 + vec3f(0.0, 1e-4, 0.0)), normalize(frame.sunDir.xyz + vec3f(0.0, 0.7, 0.0)));
  let sh = (1.0 + 0.5 * (nr3.z - 0.5)) * (1.0 + 0.3 * (r.y - 0.5)) * (1.0 + 0.4 * (gr.x - 0.5)) * (1.0 + 0.7 * loc) * (1.0 + 0.5 * (t - 0.5) * (1.0 - 2.0 * hang));
  s.shade = clamp(1.0 + (sh - 1.0) * 1.25, 0.35, 1.55) * 0.95;
  s.g = vec2f(t, fract(tr.x * 3.1 + nr3.y * 0.5) - 0.5);
  if (wood) { // the twig itself, in two pieces where it has no side twig
    let h0 = select(0.0, 0.45, G == 1u && j == 1u); let h1 = select(0.85, 0.47, G == 1u && j == 0u);
    let p0 = root + (d0 * h0 + bv * h0 * h0) * tl; let e = ((d0 * h1 + bv * h1 * h1) * tl + root - p0) * 0.5;
    let V = frame.camPos.xyz - p0; let dist = length(V);
    dir = normalize(e); cl = length(e); cc = p0 + e + V / dist * cl * 0.4;
    cw = max(0.016 * (1.0 - 0.3 * f32(j)), 0.6 * dist / max(tu.cam.w, 1.0)); s.shade = 0.2; s.g = vec2f(-1.0, 0.0);
  }
  s.c = cc; s.a = dir * cl * grow; s.w = cw * grow; s.mid = vec3f(0.0);
  return s;
}
fn lkTint(E: Lit, s: Strand, kind: u32, cn: u32) -> vec3f {
  let tip = select(-0.33, 0.67, cn == 2u);
  if (kind == 0u) {
    if (s.g.x < 0.0) { return vec3f(0.4, 0.36, 0.52); }
    let q = (s.g.y * 1.0 + (s.g.x - 0.5) * 0.8) * 1.2 + tip * 0.3;
    return vec3f(1.0 + 0.07 * q, 1.0 - 0.055 * q, 1.0 - 0.1 * q - 0.3 * max(s.shade - 1.0, 0.0)) * (1.0 + 0.2 * tip);
  }
  let q = ((s.g.x - 0.5) * 1.2 + tip * 0.5) * (0.6 + 0.5 * f32(E.k.z & 15u) / 15.0) * 1.2;
  return vec3f(1.0 + 0.2 * q, 1.0 + 0.17 * q, 1.0 + 0.08 * q);
}
`;
export const LK_BARK = `
fn lkBark(alb: vec3f, n: vec3f, p: vec3f, lt: vec4f, am: vec3f, q: vec3f, seed: f32, larch: bool) -> vec3f {
  let pxu = frame.res.y * 0.5 * length(vec3f(frame.viewProj[0].y, frame.viewProj[1].y, frame.viewProj[2].y)) / max(distance(frame.camPos.xyz, p), 0.3);
  let s = vec3f(q.x * 0.25, q.y, q.z * 0.25) + seed * 11.0;
  let w = (noise3(s * vec3f(0.5, 0.2, 0.5)) - 0.5) * 3.0;
  let b = (noise3(s * vec3f(2.5, 0.8, 2.5) + w.xyz * 0.05) - 0.5) * 3.0;
  let N = select(14.0, 10.0, larch);
  let x = (atan2(q.z, q.x) / 6.2832 + seed) * N + w.x * 1.2 + b.y * 0.25;
  let ci = floor(x); let h = trRnd(u32(ci - N * floor(ci / N)) + 7u);
  let yy = q.y / ((select(0.22, 0.35, larch)) * (0.7 + 0.6 * h)) + h * 9.0 + w.y * 0.5 + b.z * 0.3;
  let h2 = trRnd(u32(h * 997.0) * 131u + u32(max(yy + 50.0, 0.0)));
  let a = fract(x) * 2.0 - 1.0; let c = fract(yy) * 2.0 - 1.0;
  let plate = (1.0 - smoothstep(0.1 + 0.5 * h2, 1.0, abs(a + b.x * 0.5))) * mix(1.0, 1.0 - smoothstep(0.3, 1.0, abs(c)), step(0.4, h2) * 0.7);
  let k = lkFade(0.14, pxu) * smoothstep(0.02, 0.08, lt.y);
  let k2 = lkFade(0.4, pxu);
  let T = normalize(cross(vec3f(0.0, 1.0, 0.0), n) + vec3f(1e-4));
  let nn = normalize(n + T * (a * (1.0 - plate) * 1.2 * k + b.x * 0.3 * k2));
  let col = alb * mix(vec3f(1.0), mix(vec3f(0.7, 0.5, 0.42), vec3f(1.2 + 0.35 * h2), plate), k) * (1.0 + 0.3 * clamp(b.w, -1.5, 1.5) * k2) * (1.0 + 0.25 * clamp(w.z, -1.5, 1.5)) * 1.2;
  let nl = pow(saturate(dot(nn, frame.sunDir.xyz) * 0.8 + 0.15), 1.2);
  return col * (am * mix(1.0, 0.7 + 0.4 * plate, k) + frame.sunE.rgb * nl * lt.x * mix(1.0, 0.55 + 0.6 * plate, k));
}
`;
