import { TV } from './kit.js';
import { BAND, SBAND } from './select.js';

const UNI = /* wgsl */ `
struct lt_U { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f, h: vec4f };

@in uniform lt_u: lt_U;
`;
export const DS = 10;
export const dsOf = (cap) => DS + (cap ? 2 : 0);

export const prep = (P, LV, cap = false) =>
  P.move +
  P.resp +
  P.noise +
  UNI +
  LV +
  /* wgsl */ `
@in ro lt_in: array<vec4f>;
@in ro lt_cr: array<vec4f>;
@in ro lt_cl: array<vec4f>;
@in ro lt_vis: array<u32>;
@in rw lt_dyn: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let k = gid.x; if (k >= u32(lt_u.c.x)) { return; }
  let b = lt_vis[k] * 8u;
  let A = lt_in[b]; let D = lt_in[b + 1u]; var C = lt_in[b + 2u]; let N = lt_in[b + 3u]; var L = lt_in[b + 4u];
  var R = lt_in[b + 5u]; let Q = lt_in[b + 6u]; var Z = lt_in[b + 7u];
  let G = lt_cl[u32(Q.y) * 2u]; let G2 = lt_cl[u32(Q.y) * 2u + 1u];

  if (G.z < 0.999) {
    let cb = lt_vis[k] * 2u; let M0 = lt_cr[cb]; let M1 = lt_cr[cb + 1u]; let u = sat((1.0 - G.z) / ${(1 - 0.35).toFixed(3)}) * G2.z;
    C = vec4f(mix(C.rgb, M0.rgb, u), C.w); R.z = mix(R.z, M0.w, u);
    L = vec4f(mix(L.xyz, M1.xyz, u), L.w + M1.w * u); Z.x += M1.w * u;
  }
  let i = u32(Q.z); let T = nt_t[i]; let h = T.a.w; let l = A.xyz / h;
  let far = Z.y > 2.5; let heart = Z.y > 0.5 && Z.y < 1.5;
  let rest = T.a.xyz + A.xyz;
  let fp = distance(rest, F.eye.xyz) * F.prm.y; let fine = smoothstep(50.0, 140.0, h / max(fp, 1e-4));

  var d0 = vec3f(0); var d1 = vec3f(0);
  if (h > fp * 12.0) {
    d0 = nt_move(l, R.xy, nt_state(T, i, nt_u.k.y), nt_u.k.y, T) * h;
    d1 = nt_move(l, R.xy, nt_state(T, i, nt_u.k.z), nt_u.k.z, T) * h;
  }
  let p = rest + d0;
  let v = normalize(F.eye.xyz - p);

  let q = rest + D.xyz * A.w * 0.5 + T.c.y * 17.0; let fq = max(fp, 0.02);
  let n1 = nt_n(q, 1.6, fq); let n2 = nt_n(q + 3.0, 5.0, fq); let n3 = nt_n(q * vec3f(1.0, 1.6, 1.0) + 7.0, 0.7, fq);
  let n4 = nt_n(q * vec3f(1.0, 1.3, 1.0) + 11.0, 0.32, fq);
  let mk = lt_u.e.z; let nk = select(0.6, 1.0, heart) * mk;
  let gn = normalize(N.xyz);
  let n = normalize(gn + ((n1.yzw - 0.5) * 1.4 + (n2.xyz - 0.5) * 0.8 + (n3.wyz - 0.5) * 1.2 * fine) * nk);
  let low = mix(0.7, 1.0, smoothstep(0.0, 0.4, sat(l.y)));
  let out_ = normalize(vec2f(A.x, A.z) + vec2f(1e-3, 0));
  let side = mix(0.35, 1.0, smoothstep(-0.6, 0.5, dot(out_, normalize(SUN.xz))));

  let f = G.x; let gs = G.z;
  let thin = sat((1.0 - f) / 0.75); let thinS = sat((1.0 - gs) / 0.7);
  var keepS = 1.0; var grow = 1.0; var growL = 1.0; var gain = 1.0 + lt_u.c.y * thin;
  if (far) { grow = G.w; growL = G.w; gain = lt_u.c.w; }
  else {
    if (gs < 0.999) {
      let bw = gs * ${SBAND.toFixed(3)}; keepS = sat((gs + bw - Q.x) / bw); grow = pow(1.0 / max(gs, 0.05), lt_u.f.z);
      growL = mix(1.0, grow, 0.6);
    }
    grow *= G.w; growL *= G.w;
  }
  let con = lt_u.b.x * mix(1.0, lt_u.f.y, select(thin, 1.0, far));

  let alb = C.rgb * lt_u.a.x * gain * mix(1.0, (0.65 + 0.7 * n1.x) * mix(1.0, (0.55 + 0.9 * n3.w) * (0.75 + 0.5 * n4.x), fine), mk);
  let occK = low * mix(1.0, 0.7 + 0.5 * n1.y, mk) * lt_u.a.z * max(0.2, 1.0 + lt_u.d.x * (L.z - lt_u.g.y)) * G2.y;
  let soK = nt_u.l.x * lt_u.a.y * mix(side, mix(0.35, 1.2, R.z), 0.4) * mix(1.0, mix(0.6, 1.25, n1.x), mk) * G2.x * (1.0 + select(lt_u.c.z * thinS * mix(1.0, 0.4, sat(T.c.x)), lt_u.g.z * (1.0 - sat(T.c.x)), far));
  let fs = lt_u.a.w;

  let tilt = lt_u.b.y;
  let rib = 0.9; let r0 = nt_rsp(nt_dif(n, gn, 0.6, rib), 0.0);
  let rA = nt_rsp(nt_dif(normalize(n + SUN * tilt), normalize(gn + SUN * tilt), 0.6, rib), 0.0);
  let rB = nt_rsp(nt_dif(normalize(n - SUN * tilt), normalize(gn - SUN * tilt), 0.6, rib), 0.0);
  let g0r = select(lt_u.d.y, lt_u.d.y + 0.1, heart); let g1r = select(lt_u.d.z, lt_u.d.z - 0.15, heart);
  let gm = 0.5 * (g0r + g1r);
  let g0 = mix(gm, g0r, con); let g1 = mix(gm, g1r, con);
  let o0 = mix(0.4, 1.05, L.w) * occK * g0; let o1 = mix(0.4, 1.05, Z.x) * occK * g1;
  let s0 = mix(0.55, 1.0, L.w) * soK * max(0.0, 1.0 + fs * (L.y - lt_u.g.x)) * g0 * mix(1.0, o0, 0.25);
  let s1 = mix(0.55, 1.0, Z.x) * soK * max(0.0, 1.0 + fs * (L.x - lt_u.g.x)) * g1 * mix(1.0, o1, 0.25);
  let tk = lt_u.d.w * select(1.0, 0.0, heart);
  let t0 = mix(vec3f(1), vec3f(0.95, 0.98, 1.03), tk); let t1 = mix(vec3f(1), vec3f(1.1, 1.06, 0.92), tk);
  let trk = 0.15 * (1.0 - R.w) * lt_u.e.x;
  var trS = trk * sat(-dot(n, SUN)) * 0.5;
  var glw = lt_u.f.w * Z.z * (1.0 - R.w) * (0.4 + 0.6 * sat(-dot(v, SUN) + 0.3));
  let horn = nt_horn(n, v, 0.6);

  let skd = normalize(vec3f(SUN.x, 1.2, SUN.z) * vec3f(1.0, 1.0, 0.2));
  let share = 1.0 + 0.78 * (nt_k(n, gn, skd) / nt_k(gn, gn, skd) - 1.0);
  let kc = (alb * trk * SKYC * 0.2 + SKYC * l_u.amb.x * 0.04 * 0.6 * 0.7 * 0.6 * 0.37 * 0.6) / vec3f(0.285, 0.316, 0.356);
  var a0 = alb * o0 * t0 * share + kc * 0.6; var a1 = alb * o1 * t1 * share + kc * 1.4;
  var u0c = alb * horn * s0 * t0; var u1c = alb * horn * s1 * t1;
  var rr = vec3f(r0, rA - r0, rB - r0);
  var pr = N.w;
  if (lt_u.b.w > 0.5) { let lc = lodColor(G.y); a0 = lc * 0.7; a1 = lc * 1.2; u0c = vec3f(0); u1c = vec3f(0); pr = -1.0;
    glw = 0.0; trS = 0.0;
  }
  if (lt_u.e.y > 0.5) {
    let cl = 0.06 + 0.15 * (0.4 + 0.6 * sat(Z.w * 1.5)); a0 = vec3f(cl * g0r); a1 = vec3f(cl * g1r);
    u0c = vec3f(0.45 * Z.z * g0r); u1c = vec3f(0.45 * Z.z * g1r); pr = -1.0; glw = 0.0; trS = 0.0;
    let fc = dot(n, SUN);
    rr = vec3f(sat(fc * 0.8 + 0.2), sat((fc + 0.6) * 0.8 + 0.2) - sat(fc * 0.8 + 0.2), sat((fc - 0.6) * 0.8 + 0.2) - sat(fc * 0.8 + 0.2));
    }

  let ax = D.xyz; let e0 = normalize(cross(select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(ax.y) > 0.95), ax));
  let e1 = cross(ax, e0);
  let cr = cos(Q.w); let sr = sin(Q.w);
  let len_ = A.w * keepS * growL;
  let wid = D.w * keepS * grow;
  let widen = select(pow(1.0 / max(f, 0.04), lt_u.b.z), 1.0, far);
  let mid = p + ax * A.w * 0.5;
  let mo = clipMotion(toClip(mid), F.pvp * vec4f(mid + d1 - d0 - F.eye.xyz, 1.0));
  let o = k * ${dsOf(cap)}u;
  ${cap ? 'lt_dyn[o + 10u] = vec4f(n, 0.0); lt_dyn[o + 11u] = vec4f(alb, 0.0);' : ''}
  lt_dyn[o] = vec4f(p, wid);
  lt_dyn[o + 1u] = vec4f(ax * len_, select(f, 1.0, far) * (1.0 + ${BAND.toFixed(3)}));
  lt_dyn[o + 2u] = vec4f((e0 * cr + e1 * sr) * wid, C.w);
  lt_dyn[o + 3u] = vec4f((e1 * cr - e0 * sr) * wid, widen);
  lt_dyn[o + 4u] = vec4f(a0, con);
  lt_dyn[o + 5u] = vec4f(a1 - a0, rr.x);
  lt_dyn[o + 6u] = vec4f(u0c, rr.y);
  lt_dyn[o + 7u] = vec4f(u1c - u0c, rr.z);
  lt_dyn[o + 8u] = vec4f(mo.xy, dot(n, SUN), n.y);

  lt_dyn[o + 9u] = vec4f(alb * (trS * 0.79 + glw), pr);
}`;

export const tuft = (cap = false) =>
  UNI +
  /* wgsl */ `
@in ro lt_kit: array<vec4f>;
@in ro lt_dyn: array<vec4f>;
@in ro nt_lo: array<vec4f>;
struct lt_O {
  @builtin(position) pos: vec4f, @location(0) a: vec3f, @location(1) s: vec3f, @location(3) @interpolate(flat) mo: vec2f,
  @location(4) @interpolate(flat) id: i32${cap ? ', @location(5) @interpolate(flat) n: vec3f, @location(6) @interpolate(flat) alb: vec3f' : ''} };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> lt_O {
  let o9 = ii * ${dsOf(cap)}u;
  let A = lt_dyn[o9]; let D = lt_dyn[o9 + 1u]; let U = lt_dyn[o9 + 2u]; let W = lt_dyn[o9 + 3u];
  let kb = (u32(U.w) * ${TV}u + vi) * 3u;
  let P0 = lt_kit[kb]; let P1 = lt_kit[kb + 1u]; let P2 = lt_kit[kb + 2u];

  let keep = sat((D.w - P2.x) / ${BAND.toFixed(3)});
  let q = A.xyz + D.xyz * P0.y + U.xyz * P0.x + W.xyz * P0.z;
  let dir = normalize(D.xyz * (P1.y * 0.5) + U.xyz * P1.x + W.xyz * P1.z + vec3f(0, 1e-6, 0));
  var sd = cross(dir, F.eye.xyz - q); sd *= inverseSqrt(max(dot(sd, sd), 1e-12));
  let p = q + sd * (P0.w * A.w * W.w * keep);
  let A0 = lt_dyn[o9 + 4u]; let A1 = lt_dyn[o9 + 5u]; let S0 = lt_dyn[o9 + 6u]; let S1 = lt_dyn[o9 + 7u];
  let M = lt_dyn[o9 + 8u];
  let con = A0.w; let al = P1.w;
  let tone = 1.0 + (P2.y - 0.5) * lt_u.e.w * con;

  let ln = clamp((dot(dir, SUN) - M.z) * 1.2, -1.0, 1.0) * con;
  let rsp = max(0.0, A1.w + select(-ln * S1.w, ln * S0.w, ln > 0.0));
  let sky = max(0.2, 1.0 + lt_u.f.x * (dir.y - M.w) * con);
  let K0 = lt_dyn[o9 + 9u];
  var o: lt_O; o.pos = toClip(p); ${cap ? 'o.n = lt_dyn[o9 + 10u].xyz; o.alb = lt_dyn[o9 + 11u].xyz;' : ''} o.mo = M.xy; o.id = i32(K0.w);
  o.a = (A0.rgb + A1.rgb * al) * sky * tone;
  o.s = (S0.rgb + S1.rgb * al) * rsp * tone + K0.rgb * ((0.6 + 0.8 * al) * sky * tone);
  return o;
}
@fragment fn fs(i: lt_O) -> SurfaceOut {
  let b = u32(max(i.id, 0)) * 4u; let LS = nt_lo[b + 1u];
  let lit = i.a * nt_lo[b].rgb + i.s * LS.rgb * select(0.0, 1.0, LS.w > 0.0);
  return surfaceOut(select(lit, i.a + i.s, i.id < 0), 1.0, vec4f(i.mo, 1.0, 0.0), 5.0, ${cap ? 'i.n, i.alb, LS.w' : 'vec3f(0, 1, 0), vec3f(0.03), 1.0'});
}
`;

export function wood(src, LV) {
  const rep = (a, b) => {
    if (!src.includes(a)) throw new Error('lod/trees: unknown wood shader near ' + a);
    src = src.replace(a, () => b);
  };
  rep('@in ro td_g: array<vec4f>;', '@in ro td_g: array<vec4f>;' + UNI + LV);
  rep(
    'o.n = N.xyz; o.id = i; o.cl = u32(N.w); return o;',
    'o.n = N.xyz; o.id = i; o.cl = u32(N.w) | (u32(B.z) << 24u); return o;',
  );
  const re = /fn nt_light\(i: nt_O, s: SurfacePoint, m: Material, mo: vec4f\) -> SurfaceOut \{\s*let c = i.cl \* 4u;/;
  if (!re.test(src)) throw new Error('lod/trees: unknown light shader');
  src = src.replace(re, (m0) =>
    m0.replace(
      'let c = i.cl * 4u;',
      `if (lt_u.b.w > 0.5) { return surfaceOut(lodColor(f32(i.cl >> 24u)) * (0.6 + 0.5 * sat(dot(m.n, SUN) * 0.5 + 0.5)), 1.0, mo, 5.0, m.n, m.albedo, 1.0); }
  if (lt_u.e.y > 0.5) {
    let cl = 0.12 + 0.3 * (0.5 + 0.5 * s.n.y) * m.occ;
    return surfaceOut(vec3f(cl + 0.9 * sat(dot(s.n, SUN)) * lt_clayS) * 0.5, 1.0, mo, 5.0, s.n, m.albedo, 1.0);
  }
  let c = (i.cl & 0xffffffu) * 4u;`,
    ),
  );
  rep(
    '@fragment fn fs(i: nt_O) -> SurfaceOut {',
    'var<private> lt_clayS: f32;\n@fragment fn fs(i: nt_O) -> SurfaceOut { lt_clayS = select(i.a.w, i.b.w, i.a.y > 0.5); if (lt_clayS < -0.5) { lt_clayS = -1.0 - lt_clayS; }',
  );
  return src;
}
