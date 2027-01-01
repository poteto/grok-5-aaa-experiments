const st = { on: false, live: true, log: [] };
const KNOBS = {
  k: 1,
  clumps: 0.04,
  size: 6,
  lift: 1,
  bright: 1.9,
  white: 0.45,
  form: 1,
  body: 1.6,
  glint: 0.5,
  after: 0.3,
  settle: 0.8,
};

const hasLight = (src) =>
  src.includes('fn flP(i: i32) -> vec4f { return ex_light_data(i); }') &&
  src.includes('fn flSpray(') &&
  src.includes('flP(46).z');
const hasFlare = (src) => hasLight(src) && src.includes('fn flFlare(') && /fn flFlare\([^]*?flP\(86\)\.z/.test(src);

const COMMON = (src) => /* wgsl */ `
const GTLW = vec3f(0.2126, 0.7152, 0.0722);
fn gt_k() -> f32 { return ex_grit_data(0).x; }
// gain on the amount of snow thrown at time t
fn gt_body(t: f32) -> f32 {
  let B = ex_grit_data(1); let C = ex_grit_data(2);
  let late = select(0.0, smoothstep(C.z + 0.5, C.z + 0.8, t), C.z > 0.0);
  return 1.0 + (B.w - 1.0) * gt_k() * mix(1.0, C.y, late);
}
fn gt_glint() -> f32 { return mix(1.0, ex_grit_data(2).x, gt_k()); }
// 0..1 while the fox climbs out of the crater
fn gt_settle(t: f32) -> f32 {
  let C = ex_grit_data(2); let D = ex_grit_data(3);
  if (C.z <= 0.0 || D.x <= 0.0) { return 0.0; }
  return D.x * gt_k() * smoothstep(C.z + 0.4, C.z + 0.55, t) * (1.0 - smoothstep(D.y - 0.15, D.y - 0.05, t));
}
// c: the light the host gave. vis: sun reaching it. w: 1 on the lit side, 0 on the shaded side. deep: 0..1 inside the cloud.
var<private> gt_ease: f32 = 0.0;
// inside the impact burst: how far its cores shade this point, and how much sun reaches it there
var<private> gt_bs: f32 = 0.0;
var<private> gt_side: f32 = 1.0;
fn gt_tone(c: vec3f, vis: f32, w: f32, deep: f32) -> vec3f {
  let K = ex_grit_data(0); let B = ex_grit_data(1);
  if (K.x <= 0.0) { return c; }
  let l = max(dot(c, GTLW), 1e-5);
  let sky = max(skyIrradiance(vec3f(0.0, 1.0, 0.0)), vec3f(0.0)); let ls = max(dot(sky, GTLW), 1e-5);
  let y = max(frame.sunDir.y, 0.06);
  ${hasLight(src) ? 'var G = flP(46).z * 1.25; if (G <= 0.0) { G = ls + dot(frame.sunColor.rgb, GTLW) * (0.6 * y + 0.4 * (y + 0.3) / 1.3) / PI; }' : 'let G = ls + dot(frame.sunColor.rgb, GTLW) * (0.6 * y + 0.4 * (y + 0.3) / 1.3) / PI;'}
  let v = saturate(vis);
  let f = saturate(B.z);
  // a flare that the scene's light adds afterwards takes over part of the lift
  let own = ${hasFlare(src) ? '1.0 - 0.6 * saturate(flP(86).z * v)' : '1.0'};
  let side = mix(1.0 - 0.5 * f, 1.0, saturate(w)) * (1.0 - 0.4 * f * saturate(deep));
  var o = l;
  if (B.x > 0.0) {
    let lit = G * B.x * side;
    // keep some of the host's own variation above the target
    var up = max(l * mix(0.8, 1.0, saturate(w) + 1.0 - f), lit + 0.25 * max(l - lit * 0.6, 0.0));
    // a soft ceiling keeps the brightest spray from clipping flat
    let cap = G * B.x * 1.1; if (up > cap) { up = cap + (up - cap) * 0.4; }
    let shade = l * (1.0 + 0.15 * saturate(B.x - 1.0));
    o = mix(l, mix(shade, up, v), own * (1.0 - 0.6 * gt_ease));
  }
  o *= K.w;
  // whiter in the light, a touch of sky on the shaded side
  var h = mix(c / l, vec3f(1.0), saturate(B.y) * mix(0.4, 1.0, v) * (1.0 - 0.5 * gt_ease));
  let cool = mix(vec3f(1.0), sky / ls, 0.6);
  h = mix(h, cool, f * 0.6 * saturate((1.0 - saturate(w)) + 0.5 * saturate(deep)) * v);
  if (gt_bs > 0.0) {
    let sd = saturate(gt_side * mix(0.55, 1.15, saturate(w)));
    let kb = saturate(gt_bs) * v;
    o *= mix(1.0, mix(0.65, 1.1, smoothstep(0.1, 0.9, sd)), kb);
    h = mix(h, mix(vec3f(1.0), sky / ls, 0.85), kb * 0.85 * (1.0 - smoothstep(0.15, 0.75, sd)));
  }
  h /= max(dot(h, GTLW), 1e-4);
  return mix(c, h * o, K.x);
}
`;

const FINISH = (src) => /* wgsl */ `
var<private> gt_vis: f32 = 1.0;
var<private> gl_n: i32 = 0;
var<private> gl_c: vec4f;
var<private> gl_p0: vec3f; var<private> gl_p1: vec3f; var<private> gl_g: vec4f; var<private> gl_tw: f32;
fn gl_finish(o0: QV) -> QV {
  var o = o0; if (gl_n == 0) { return o; }
  var c0 = snowLight(gl_p0, gl_g.x, gl_g.y); let v0 = gt_vis;
  ${src.includes('var<private> bsOn') ? 'gt_bs = bsOn; gt_side = bsSide; let bs0 = bsSide;' : ''}
  var c1 = vec3f(0.0);
  let deep = saturate(grid(gl_p0).y * 0.5);
  if (gl_n == 2) {
    c1 = snowLight(gl_p1, gl_g.z, gl_g.w);
    ${src.includes('var<private> bsOn') ? 'let bs1 = bsSide; gt_side = bs0;' : ''}
    c0 = gt_tone(c0, v0, 1.0, deep * 0.5);
    ${src.includes('var<private> bsOn') ? 'gt_side = bs1;' : ''}
    c1 = gt_tone(c1, gt_vis, 0.0, deep);
  } else {
    if (gl_c.w > 0.0) {
      c1 = gt_tone(c0, v0, 0.0, 0.8) * vec3f(0.7, 0.75, 0.85);
      c0 = gt_tone(c0, v0, 0.9, deep * 0.5);
      o.c1 = vec4f(c1, -1.0); o.k.y = gl_c.w;
    } else {
      c0 = gt_tone(c0, v0, 0.2 + 0.8 * saturate((gl_g.x - 0.7) / 0.8), deep);
    }
    let E = frame.sunColor.rgb; let tw = gl_tw;
    c0 += mix(E, vec3f(lum(E)), 0.3) * tw * 1.3;
  }
  gt_vis = v0;
  o.c0 = vec4f(c0, o.c0.a);
  if (gl_n == 2) { o.c1 = vec4f(c1, o.c1.a); }
  return o;
}
// A clump: a lumpy outline that turns as it flies, lit on one side.
fn gt_lump(i: QV) -> vec2f {
  let sd = floor(i.k.y); let an = fract(i.k.y) * 6.2832;
  let d = vec2f(sign(i.uv.x) * max(abs(i.uv.x) - i.k.x, 0.0), i.uv.y);
  let q = vec2f(cos(an) * d.x - sin(an) * d.y, sin(an) * d.x + cos(an) * d.y);
  let th = atan2(q.y, q.x);
  let e = 0.72 + 0.13 * sin(th * 2.0 + sd) + 0.09 * sin(th * 3.0 + sd * 1.7) + 0.05 * sin(th * 5.0 + sd * 2.3);
  let n = vnoise(q * 3.0 + sd);
  let r = length(d) / (e + 0.2 * (n - 0.5));
  return vec2f(1.0 - smoothstep(0.75, 1.0, r), saturate(0.55 - 0.7 * d.y + 0.6 * (n - 0.5)));
}
`;

const EDITS = [
  [
    'let vis = sunShadowCheap(p + vec3f(0.0, 0.01, 0.0));',
    'let vis = sunShadowCheap(p + vec3f(0.0, 0.01, 0.0)); gt_vis = vis;',
  ],
  [
    '  if (h.x > emAmt(e) * u.f.z) { return o; }',
    `  let gtK = ex_grit_data(0);
  let gtS = gt_settle(e.p.w);
  gt_ease = gtS;
  let gtB = gt_body(e.p.w) * (1.0 - 0.5 * gtS);
  let gtC = gtK.x > 0.0 && j >= 40u && (emMode(e) == 0u || emMode(e) == 3u) && hashUf(s + 7717u) < gtK.y * 6.0 * gtK.x * min(1.0, emAmt(e) * u.f.z * 1.5) * smoothstep(0.8, 1.8, length(e.v.xyz)) * (1.0 - gtS);
  if (!gtC && h.x > emAmt(e) * u.f.z * select(gtB, 1.0 - 0.7 * gtS, emMode(e) == 4u)) { return o; }`,
  ],
  [
    '  let heavy = mode == 4u; if (heavy) { life = 1.0; }',
    '  let heavy = mode == 4u; if (heavy) { life = 1.0; }\n  if (gtC) { life = 0.5 + 0.4 * h2.z; }',
  ],
  [
    '  let r = select(select(0.00045, 0.0004, arc), 0.0008, heavy) / sqrt(1.0 - h.z * select(0.95, 0.955, heavy));',
    '  var r = select(select(0.00045, 0.0004, arc), 0.0008, heavy) / sqrt(1.0 - h.z * select(0.95, 0.955, heavy));\n  if (gtC) { r = min(0.00045 * gtK.z / sqrt(1.0 - h.z * 0.8), 0.0013 * gtK.z) * (1.0 - 0.35 * smoothstep(0.1, 0.6, t)); }',
  ],
  [
    '  if (quick || arc) { k = 2.4 + 1.2 * h2.y; v0 *= 1.2; }',
    '  if (quick || arc) { k = 2.4 + 1.2 * h2.y; v0 *= 1.2; }\n  if (gtC) { k = 0.8 + 0.6 * h2.y; v0 = e.v.xyz * (1.1 - 0.45 * h2.x) + gs3(s + 77u) * (e.v.w + 0.08 * length(e.v.xyz)); }\n  if (gtS > 0.0) { v0 = v0 * vec3f(1.0 - 0.3 * gtS, 1.0 - 0.4 * gtS, 1.0 - 0.3 * gtS); k += 1.5 * gtS; }',
  ],
  [
    'h3.z < select(0.06, 0.4, arc) * (0.4 + 1.0 * back)',
    'h3.z < select(0.06, 0.4, arc) * (0.4 + 1.0 * back) * gt_glint() * select(1.0, 0.0, gtC)',
  ],
  [
    '(1.0 - 0.5 * saturate(grid(p).y));\n  }',
    '(1.0 - 0.5 * saturate(grid(p).y)) * min(1.0, 0.4 + 0.6 * gt_glint());\n  }',
  ],
  ['let rp0 = clamp(rt, 0.85, 10.0);', 'let rp0 = select(clamp(rt, 0.85, 10.0), clamp(rt * 1.35, 0.85, 16.0), gtC);'],
  [
    'let ml = min(ml0, frame.resolution.y * 0.02);',
    'let ml = min(ml0 * (1.0 - 0.6 * gtS) * select(1.0, 0.5, gtC), frame.resolution.y * 0.02);',
  ],
  [
    '  let col = snowLight(p, 0.7 + 0.8 * h2.y, 0.4 + 0.6 * h2.x) + mix(E, vec3f(lum(E)), 0.3) * tw * 1.3;',
    '  gl_n = 1; gl_p0 = p; gl_g = vec4f(0.7 + 0.8 * h2.y, 0.4 + 0.6 * h2.x, 0.0, 0.0); gl_tw = tw; let col = E * 0.0;\n  if (gtC) { gl_c = vec4f(0.0, 0.0, 0.0, 1.0 + floor(h.y * 60.0) + fract(h2.y + t * (0.8 + h.z))); }',
  ],
  [
    'let cov = min(1.0, (rt * rt) / (rp * rp0) * far_ * u.h.z + min(tw, 1.0) * 0.9);',
    'let cov = select(min(1.0, (rt * rt) / (rp * rp0) * far_ * u.h.z * gtB + min(tw, 1.0) * 0.9), min(0.95, (rt * rt) / (rp * rp0) * 6.0), gtC);',
  ],
  [
    'fn cover(i: QV) -> f32 { return',
    'fn cover(i: QV) -> f32 { if (i.k.y > 0.5 && i.c1.w > -1.5 && i.c1.w < 0.0) { return gt_lump(i).x * i.c0.a; } return',
  ],
  [
    'if (i.c1.w < 0.0) { let a = cover(i);',
    'if (i.c1.w < 0.0 && i.k.y > 0.5) { let L = gt_lump(i); let a = L.x * i.c0.a; o.c = vec4f(mix(i.c1.rgb, i.c0.rgb, L.y) * a, a); return o; }\n  if (i.c1.w < 0.0) { let a = cover(i);',
  ],
  [
    'o.c0 = vec4f(snowLight(c.p + toward + vec3f(0.0, c.r * 0.4, 0.0), 1.0, 1.0), min(XMASS * c.w / (c.r * len_ * 1.5), 0.4));',
    'gl_n = 2; gl_p0 = c.p + toward + vec3f(0.0, c.r * 0.4, 0.0); gl_p1 = c.p - toward - vec3f(0.0, c.r * 0.4, 0.0); gl_g = vec4f(1.0, 1.0, 0.65, 0.2); gt_ease = gt_settle(em[gi].p.w); let gtB = gt_body(em[gi].p.w) * (1.0 - 0.5 * gt_ease);\n  o.c0 = vec4f(vec3f(0.0), min(XMASS * c.w / (c.r * len_ * 1.5) * gtB, 0.4 * max(gtB, 1.0)));',
  ],
  [
    'o.c1 = vec4f(snowLight(c.p - toward - vec3f(0.0, c.r * 0.4, 0.0), 0.65, 0.2), c.r);',
    'o.c1 = vec4f(vec3f(0.0), c.r);',
  ],
  [
    'if (ii < ng) { return grain(vi, ii); }\n  return puff(vi, ii - ng);',
    'var o: QV; if (ii < ng) { o = grain(vi, ii); } else { o = puff(vi, ii - ng); }\n  return gl_finish(o);',
  ],
];

const PLUME = [
  [
    'if (hashUf(ti * 7u + 3u) > amount(t)) { return o; }',
    'let gtT = frame.camPos.w - s / rate; let gtS = select(0.0, gt_settle(gtT), t.src != 0u);\n  gt_ease = gtS;\n  let gtB = select(gt_body(gtT) * (1.0 - 0.5 * gtS), 1.0 - 0.5 * gtS, t.cls == 2u);\n  let gtN = select(gtB, mix(1.0, 1.0 + 40.0 * ex_grit_data(0).y, gt_k()), t.cls == 2u && t.src == 0u);\n  if (hashUf(ti * 7u + 3u) > amount(t) * gtN) { return o; }',
  ],
  [
    'let ml = min(ml0, frame.resolution.y * 0.015);',
    'let ml = min(ml0 * (1.0 - 0.6 * gtS), frame.resolution.y * 0.015);',
  ],
  [
    'o.c0 = vec4f(fogged(c0, wp), min(tau, 1.5)); o.c1 = vec4f(fogged(c1, wp), 0.0);',
    'let gtD = saturate(g.y * u.k1.z * 0.5); o.c0 = vec4f(gt_tone(fogged(c0, wp), g.w, 1.0, gtD * 0.5), min(tau * gtB, 1.5)); o.c1 = vec4f(gt_tone(fogged(c1, wp), g.w, 0.0, gtD), 0.0);',
  ],
  [
    'let cov = min(1.0, rt * rt / (rp * rp) * u.k4.x * u.k0.x);',
    'let cov = min(1.0, rt * rt / (rp * rp) * u.k4.x * u.k0.x * gtB);',
  ],
  ['if (h2.x < 0.05) {', 'if (h2.x < 0.05 * gt_glint()) {'],
  [
    'o.c0 = vec4f(fogged(col, wp), a); o.c1 = vec4f(0.0);',
    'o.c0 = vec4f(gt_tone(fogged(col, wp), g.w, 0.2 + 0.8 * h.z, saturate(g.y * u.k1.z * 0.5)) + E * tw * 0.4 * vis * gt_k(), a); o.c1 = vec4f(0.0);',
  ],
  [
    'o.c0 = vec4f(fogged(lit, wp), alpha * mix(1.0, stretch, 0.6)); o.c1 = vec4f(fogged(dark, wp), Ls.z);',
    'o.c0 = vec4f(gt_tone(fogged(lit, wp), g.w, 1.0, 0.0), alpha * mix(1.0, stretch, 0.6) * (1.0 - 0.4 * gtS)); o.c1 = vec4f(gt_tone(fogged(dark, wp), g.w, 0.0, 0.5), Ls.z);',
  ],
];

function patch(src, L, fns, log) {
  const miss = [...L.map((e) => e[0]), '@vertex fn vs('].find((a) => !src.includes(a));
  if (miss) {
    log.push(miss.trim().slice(0, 50));
    return src;
  }
  let code = src;
  for (const [a, b] of L) code = code.replace(a, () => b);
  return code.replace(
    '@vertex fn vs(',
    () => COMMON(src) + (typeof fns === 'function' ? fns(src) : fns) + '@vertex fn vs(',
  );
}
export const sprayCode = (src, log = []) => patch(src, EDITS, FINISH, log);
export const plumeCode = (src, log = []) => patch(src, PLUME, '', log);

export const ext = {
  name: 'grit',
  order: 40,
  knobs: { ...KNOBS },
  data: 4,
  early(ctx, api) {
    const o = ctx.options?.grit;
    Object.assign(st, { on: o !== false, live: true, log: [], made: [], tI: 0 });
    if (o && typeof o === 'object') for (const k in KNOBS) if (Number.isFinite(o[k])) api.params[k] = o[k];
    api.data(0, [0, 0, 1, 1]);
    api.data(1, [0, 0, 0, 1]);
    api.data(2, [1, 1, 0, 0]);
    api.data(3, [0, 0, 0, 0]);
  },
  shader(code, label) {
    if (!st.on) return code;
    const f = label === 'snowair.spray' ? sprayCode : label === 'plume.draw' || label === 'plume.z' ? plumeCode : null;
    if (!f) return code;
    const c = f(code, st.log);
    if (c !== code) st.made.push(label);
    return c;
  },
  create(ctx, api) {
    if (st.log.length) console.warn('grit splices missing', st.log.join(' | '));
    const W = ctx.world;
    let t = W.fox?.impact?.t;
    try {
      if (!Number.isFinite(t)) t = W.physics?.windows?.impact;
    } catch {}
    st.tI = Number.isFinite(t) && t > 0 ? t : 0;
    let sh = NaN;
    try {
      sh = W.physics?.windows?.shake?.t0;
    } catch {}
    const m = (W.fox?.beats || W.motion?.beats)?.moments?.shakeStart;
    if (!(sh > st.tI)) sh = m;
    st.tS = st.tI > 0 ? (sh > st.tI + 0.6 ? sh : st.tI + 1.7) : 0;
    W.grit = { made: st.made, impact: st.tI, shake: st.tS };
    this.update(null, api);
  },
  off(on, api) {
    st.live = on;
    this.update(null, api);
  },
  update(f, api) {
    const P = api.params,
      k = st.on && st.live ? Math.min(1, Math.max(0, +P.k || 0)) : 0,
      n = (x, d) => (Number.isFinite(+x) ? +x : d);
    api.data(0, [k, Math.max(0, n(P.clumps, 0)), Math.max(1, n(P.size, 1)), n(P.lift, 1)]);
    api.data(1, [Math.max(0, n(P.bright, 0)), n(P.white, 0), n(P.form, 0), Math.max(0, n(P.body, 1))]);
    api.data(2, [Math.max(0, n(P.glint, 1)), Math.max(0, n(P.after, 1)), st.tI, 0]);
    api.data(3, [Math.min(1, Math.max(0, n(P.settle, 0))), st.tS || 0, 0, 0]);
  },
};
