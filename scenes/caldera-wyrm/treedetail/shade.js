const f = (x) => (+x).toFixed(4),
  v3 = (a) => `vec3f(${a.map(f).join(',')})`;

export function parts(SH, cfg) {
  const src = SH.fast(cfg, true);
  const cut = (a, b) => {
    const i = src.indexOf(a),
      j = src.indexOf(b, i + 1);
    if (i < 0 || j < 0) throw new Error('treedetail: unknown near-tree shader near ' + a);
    return src.slice(i, j);
  };
  const move = cut('struct nt_T', 'struct nt_O');
  const resp = cut('fn nt_rsp', 'struct nt_O');
  const noise = cut('fn nt_n(', '@in ro nt_lo');
  const light = cut('@in ro nt_lo', 'fn nt_shade');
  return { move: move.replace(resp, ''), resp, noise, light };
}

export const draw = (P, O, cut, cheap) =>
  P.move +
  P.resp +
  P.noise +
  /* wgsl */ `
@in uniform td_u: array<vec4f, 4>;

@in texA td_tex;
@in ro td_g: array<vec4f>;
struct nt_O {
  @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) a: vec4f,
  @location(3) q: vec3f, @location(4) cur: vec4f, @location(5) old: vec4f, @location(6) @interpolate(flat) id: u32,
  @location(7) @interpolate(flat) cl: u32, @location(8) b: vec4f, @location(9) c: vec4f, @location(10) f: f32 };
` +
  P.light +
  /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) vi: u32) -> nt_O {
  let o6 = vi * 6u; let A = td_g[o6]; let N = td_g[o6 + 1u]; let K = td_g[o6 + 2u]; let X = td_g[o6 + 3u];
  let Y = td_g[o6 + 4u]; let B = td_g[o6 + 5u];
  let i = u32(A.w); let T = nt_t[i]; let h = T.a.w; let l = A.xyz / h;
  let d0 = nt_move(l, B.xy, nt_state(T, i, nt_u.k.y), nt_u.k.y, T) * h;
  let d1 = nt_move(l, B.xy, nt_state(T, i, nt_u.k.z), nt_u.k.z, T) * h;
  var o: nt_O; let rest = T.a.xyz + A.xyz;
  var q = rest; o.b = X; o.c = Y; o.f = 0.0;
  if (K.y < 0.5) {
    let r = floor(Y.w) * 0.002; o.c = vec4f(Y.xyz, r); o.a = vec4f(K.x, K.y, fract(Y.w), K.w); o.b = X; o.f = K.z;

    let fp = distance(rest, F.eye.xyz) * F.prm.y; q += N.xyz * clamp(fp * 0.45 - r, 0.0, 0.025);
  } else { o.a = K;
    ${cut || cheap ? '' : '// from afar fewer bundles are drawn, widened to hold the cover\n    if (K.y < 1.5) { q += Y.xyz * td_u[2].x; }'}
  }
  o.p = q + d0; o.q = rest;
  o.pos = toClip(o.p); o.cur = o.pos; o.old = F.pvp * vec4f(q + d1 - F.eye.xyz, 1.0);
  o.n = N.xyz; o.id = i; o.cl = u32(N.w); return o;
}
fn td_tx(uv: vec2f, layer: i32, lod: f32) -> vec4f { return textureSampleLevel(td_tex, sRep, uv, layer, lod); }
@fragment fn fs(i: nt_O) -> SurfaceOut {
  let T = nt_t[i.id]; let ao = i.a.x; let kind = i.a.y; let rnd = i.a.z; let tone = T.b.w;
  let fp = distance(i.p, F.eye.xyz) * F.prm.y; let px = T.a.w / max(fp, 1e-4);
  let gn = normalize(i.n);
  let hf = sat((i.q.y - T.a.y) / T.a.w);
  let q = i.q + T.c.y * 17.0;
  var s = surfacePoint(i.p, gn, 5.0, SURFACE_ROCK); s.fp = fp;
  var m = defaultMaterial(gn); m.rough = 0.9; m.spec = 0.02; m.indirect = 0.7;
  let low = mix(0.7, 1.0, smoothstep(0.0, 0.4, hf));
  if (kind > 0.5 && kind < 1.5) {
    let n1 = nt_n(q, 1.6, fp); let n2 = nt_n(q + 3.0, 5.0, fp); let n3 = nt_n(q * vec3f(1.0, 1.6, 1.0) + 7.0, 0.7, fp);
    let fine = smoothstep(50.0, 140.0, px);
    let n4 = nt_n(q * vec3f(1.0, 1.3, 1.0) + 11.0, 0.32, fp);
    let heart = i.b.w < -0.5; let sun = select(i.b.w, -1.0 - i.b.w, heart);
    ${cut ? `if (heart && fine > 0.0 && (n1.w - 0.5) * 2.0 + (n3.w - 0.5) * 2.5 + (n4.w - 0.5) * 1.5 + (0.8 - ao) * 0.8 < mix(-2.0, -0.75 + nt_u.l.w, fine)) { discard; }` : ''}
    let nk = select(0.6, 1.0, heart);
    m.n = normalize(gn + ((n1.yzw - 0.5) * 1.4 + (n2.xyz - 0.5) * 0.8 + (n3.wyz - 0.5) * 1.2 * fine) * nk);
    let along = i.b.x; let brown = i.b.y; let seed = i.b.z;
    var col = mix(${v3(O.leaf)}, ${v3(O.leaf2)}, saturate(tone * 0.8 + (rnd - 0.5) * 0.6));

    col *= mix(vec3f(0.9, 0.97, 1.08), vec3f(1.1, 1.03, 0.92), seed);
    col *= mix(vec3f(0.95, 0.98, 1.03), vec3f(1.1, 1.06, 0.92), smoothstep(0.4, 1.0, along));
    col = mix(col, vec3f(0.085, 0.058, 0.032), min(T.c.x * 0.8 * saturate(rnd + 0.2), 0.9));
    let dry = mix(vec3f(0.06, 0.042, 0.03), vec3f(0.052, 0.044, 0.037), fract(seed * 7.3)) * td_u[1].z;
    col = mix(col, dry, smoothstep(0.25, 0.85, brown));
    col = mix(vec3f(luma(col)), col, nt_u.n.z) * td_u[0].x;
    col *= (0.65 + 0.7 * n1.x) * mix(1.0, (0.55 + 0.9 * n3.w) * (0.75 + 0.5 * n4.x), fine);
    var g = select(mix(1.0, mix(0.7, 1.4, along), td_u[1].w), 1.0, heart);
    ${
      cheap
        ? ''
        : `//
    if (heart) { let st = td_tx(vec2f(q.x + q.z * 0.7, q.y * 0.8 + q.z * 0.3) * 1.6, 4, clamp(log2(max(fp * 512.0 * 1.6, 1e-3)), 0.0, 9.0));
      ${cut ? 'if (st.a < 0.35) { discard; }' : ''}
      g = mix(0.6, 1.3, st.r); m.n = normalize(m.n + vec3f(st.g - 0.5, 0.0, st.b - 0.5) * 0.8); }`
    }
    m.albedo = col; m.wrap = 0.6; m.trans = col * 0.15 * (1.0 - brown);
    m.occ = mix(0.4, 1.05, ao) * low * (0.7 + 0.5 * n1.y) * g * td_u[0].z;
    let out_ = normalize(vec3f(i.q.x - T.a.x, 0.0, i.q.z - T.a.z) + vec3f(1e-3, 0, 0));
    let side = mix(0.35, 1.0, smoothstep(-0.6, 0.5, dot(out_.xz, normalize(SUN.xz))));
    m.sunOcc = nt_u.l.x * td_u[0].y * mix(side, mix(0.35, 1.2, sun), td_u[0].w) * mix(0.55, 1.0, ao) * mix(0.6, 1.25, n1.x) * g;
  } else if (kind > 3.5) {

    let u = i.b.x; let v = i.b.y; let g1 = fract(u * 8.0 + v * 5.0); let g2 = fract(u * 5.0 - v * 8.0);
    let e = min(min(g1, 1.0 - g1), min(g2, 1.0 - g2)); let k = 1.0 - smoothstep(0.008, 0.025, fp);
    let sc = mix(0.75, smoothstep(0.02, 0.3, e), k);
    m.albedo = mix(vec3f(0.085, 0.055, 0.034), vec3f(0.07, 0.06, 0.052), i.b.z) * (0.45 + 0.8 * sc) * td_u[1].x;
    m.wrap = 0.3;
    m.occ = mix(0.4, 1.05, ao) * (0.6 + 0.4 * sc);
    m.sunOcc = nt_u.l.x * mix(0.4, 1.0, i.b.w);
  } else {
    let r = i.c.w; let lich0 = i.a.z; let sun = i.a.w;
    let uv = i.b.xy / vec2f(1.2, 2.4);
    let lod = clamp(log2(max(fp * 512.0 / 1.2, 1e-3)) - 0.3, 0.0, 9.0);
    let young = smoothstep(0.12, 0.05, r);
    var bk = td_tx(uv, 0, lod);
    ${cheap ? '' : 'if (young > 0.0) { bk = mix(bk, td_tx(uv, 1, lod), young); }'}
    let br = td_tx(uv * vec2f(0.5, 0.35) + 0.37, 2, lod + 1.0);
    let edge = (br.a - 0.5) * 0.9 + (bk.b - 0.6) * 0.5;
    let cb = i.b.z; let cc0 = i.b.w;
    let bare = smoothstep(0.42, 0.58, cb + edge * (1.0 - abs(cb * 2.0 - 1.0) * 0.8));
    let ch = smoothstep(0.4, 0.6, cc0 + edge * (1.0 - abs(cc0 * 2.0 - 1.0) * 0.8));
    var tx = bk;

    let plate = mix(mix(${v3(O.bark)} * vec3f(1.3, 1.1, 1.0), ${v3(O.bark)} * vec3f(1.05, 1.15, 1.25), tone), vec3f(0.088, 0.05, 0.032), smoothstep(0.55, 0.95, bk.a) * 0.7);
    var col = mix(vec3f(0.018, 0.013, 0.011), plate * (0.8 + 0.5 * bk.a), smoothstep(0.1, 0.6, bk.b));

    let limb = young * step(0.12, hf); col *= mix(1.0, 0.7 * td_u[2].z, limb);
    let lich = smoothstep(0.62, 0.7, br.a * 0.6 + bk.a * 0.4 + lich0 * 0.25 - 0.08) * step(0.05, lich0) * smoothstep(0.4, 0.7, bk.b);
    col = mix(col, vec3f(0.075, 0.085, 0.045), lich * 0.7);
    if (bare > 0.0) {
      let dw = td_tx(uv, 2, lod);

      let big = td_tx(uv * vec2f(0.5, 0.6) + 0.21, 2, max(lod - 1.0, 0.0));
      let chk = smoothstep(0.25, 0.6, min(dw.b, big.b + 0.08));
      var c2 = vec3f(0.054, 0.06, 0.072) * td_u[2].y * (0.6 + 0.8 * dw.a) * (0.6 + 0.8 * big.a) * mix(0.2, 1.2, chk);

      c2 *= 0.7 + 0.6 * smoothstep(0.3, 0.7, br.a);
      ${cheap ? '' : 'let pit = td_tx(uv * vec2f(2.0, 3.0) + 0.6, 3, lod + 1.0); c2 *= mix(1.0, 0.55 + 0.6 * pit.b, smoothstep(0.5, 0.65, big.a) * 0.7);'}

      c2 = mix(c2, c2 * vec3f(0.85, 0.92, 1.05), smoothstep(0.45, 0.3, br.a));
      c2 = mix(c2, vec3f(0.1, 0.07, 0.048), step(0.95, i.f) * 0.6);
      col = mix(col, c2, bare); tx = mix(tx, vec4f(dw.xy + (big.xy - 0.5) * 0.8, min(dw.b, big.b + 0.1), dw.a), bare);
    }
    if (ch > 0.0) {
      let cc = td_tx(uv * 1.5, 3, lod + 0.6);
      var c3 = mix(vec3f(0.01, 0.01, 0.01), ${v3(O.char)} * (0.7 + 0.9 * cc.a), smoothstep(0.2, 0.8, cc.b));
      c3 = mix(c3, vec3f(0.09, 0.05, 0.025), (1.0 - smoothstep(0.1, 0.3, cc.b)) * step(0.8, cc.a) * 0.6);
      col = mix(col, c3, ch); tx = mix(tx, cc, ch);
      m.spec = mix(0.02, 0.04, ch);
    }

    col *= mix(vec3f(1), vec3f(0.6, 0.5, 0.45), smoothstep(0.1, 0.45, cc0) * (1.0 - ch));
    col *= mix(0.75, 1.0, smoothstep(0.0, 0.6, i.q.y - T.a.y + edge * 0.5));
    m.albedo = col * td_u[1].x;
    let tg = normalize(i.c.xyz - gn * dot(i.c.xyz, gn) + vec3f(0, 1e-4, 0)); let bt = cross(tg, gn);
    let sl = (tx.xy * 2.0 - 1.0) * td_u[1].y;
    m.n = normalize(gn + bt * sl.x + tg * sl.y);
    let cav = mix(0.5, 1.1, smoothstep(0.05, 0.75, tx.b));
    m.occ = mix(0.4, 1.05, ao) * low * cav;
    m.sunOcc = nt_u.l.x * mix(0.4, 1.0, sun) * mix(0.6, 1.0, cav) * mix(1.0, 0.75, limb) * select(mix(1.0, 0.7, smoothstep(0.15, 0.35, hf)), 0.9, T.b.z > 0.5);
  }
  return nt_light(i, s, m, clipMotion(i.cur, i.old));
}`;

export const bake = (SH, O, n) => {
  let s = SH.bake(O, n);
  const rep = (a, b) => {
    if (!s.includes(a)) throw new Error('treedetail: unknown cut shader near ' + a);
    s = s.split(a).join(b);
  };
  rep('nt_geo', 'td_g');
  s = s
    .split('* 4u')
    .join('* 6u')
    .replace('a / 4u; nt_ix[t * 3u + 2u] = a / 4u;', 'a / 6u; nt_ix[t * 3u + 2u] = a / 6u;');
  rep('let kb = td_g[b + 2u];', 'if (td_g[a + 3u].w > -0.5) { return; } let kb = td_g[b + 2u];');
  return s;
};
