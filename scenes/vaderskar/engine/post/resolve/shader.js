export const KNOBS = {
  kern: 4.5,
  kernLeaf: 3.8,
  kernWater: 3.8,
  even: 0.4,
  rej: 2.0,
  rejLeaf: 1.4,
  rejWater: 1.2,
  rejW: 1.2,
  rejF: 0.012,
  sway: 0.9,
  react: 0.6,
  nWater: 4,
  clip: 1.8,
  clipLeaf: 1.4,
  clipWater: 1.0,
  damp: 0.15,
  prior: 0.3,
  priorK: 1.2,
  pace: 0.03,
  tree: 1.12,
  stab: 0.25,
  stabLeaf: 0.3,
  stabWater: 0.0,
  stabG: 1.2,
  sharp: 0.1,
  sharpLeaf: 0.12,
  sharpWater: 0.0,
  sharpLim: 0.5,
  lock: 0.9,
  lockN: 24,
  lockG: 1.8,
  rest: 0.4,
  lockK: 1.8,
  lockS: 0.0,
  young: 0.6,
  youngN: 5.0,
  youngW: 1.0,
  occ: 0.12,
  occLeaf: 0.25,
  alt: 0.01,
  wNear: 0.3,
  wFar: 0.74,
  wLo: 0.006,
  wHi: 0.035,
  kernNear: 3.6,
};
export const KNOB_NAMES = Object.keys(KNOBS);
export const NP = Math.ceil(KNOB_NAMES.length / 4);
const sub = (s) =>
  s.replace(/\$(\w+)/g, (m, n) => {
    const i = KNOB_NAMES.indexOf(n);
    if (i < 0) throw new Error('knob ' + n);
    return `u.p[${i >> 2}].${'xyzw'[i & 3]}`;
  });

export const KMAX = 12;
export const HEAD_VEC4 = 7;

const HEAD = `
struct FR { m: mat4x4f, w: vec4f };
struct U {
  inR: vec4f, outR: vec4f,
  jit: vec4f,
  st: vec4f,
  st2: vec4f,
  st3: vec4f,
  sc: vec4f,
  p: array<vec4f, ${NP}>,
  fr: array<FR, ${KMAX}>,
};
@group(0) @binding(0) var<uniform> u: U;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.25, 0.5, 0.25)); }
fn wk(c: vec3f) -> f32 { let l = lum(c) * u.jit.w; return l / (1.0 + l); }
fn unwk(y: f32) -> f32 { return y / (max(1.0 - y, 0.002) * u.jit.w); }
fn clI(p: vec2i) -> vec2i { return clamp(p, vec2i(0), vec2i(u.inR.xy) - 1); }
fn clO(p: vec2i) -> vec2i { return clamp(p, vec2i(0), vec2i(u.outR.xy) - 1); }
`;

const NEAREST = `
  let cd = textureLoad(tD, cp, 0); var bd = cd; var bp = cp;
  { let g0 = textureGather(tD, sn, vec2f(cp) * u.inR.zw); let g1 = textureGather(tD, sn, vec2f(cp + 1) * u.inR.zw);
    if (g0.x > bd) { bd = g0.x; bp = cp + vec2i(-1, 0); }
    if (g0.z > bd) { bd = g0.z; bp = cp + vec2i(0, -1); }
    if (g0.w > bd) { bd = g0.w; bp = cp + vec2i(-1, -1); }
    if (g1.x > bd) { bd = g1.x; bp = cp + vec2i(0, 1); }
    if (g1.y > bd) { bd = g1.y; bp = cp + vec2i(1, 1); }
    if (g1.z > bd) { bd = g1.z; bp = cp + vec2i(1, 0); }
    }
  let aux = textureLoad(tV, bp, 0);
  let om = select(vec2f(0.0), clamp(aux.xy, vec2f(-0.25), vec2f(0.25)) * u.inR.xy * u.st3.x, bd > 0.0);`;

const PACK = `
fn packM(m: vec2f, d: f32) -> u32 {
  let q = vec2u(round(clamp(sign(m) * sqrt(abs(m) / 128.0), vec2f(-1.0), vec2f(1.0)) * 511.0 + 512.0));
  let z = u32(clamp(i32((bitcast<u32>(max(d, 0.0)) + 16384u) >> 15u) - (111 << 8u), 0, 4095));
  return q.x | (q.y << 10u) | (z << 20u);
}
fn unpackM(v: u32) -> vec2f {
  let q = (vec2f(f32(v & 1023u), f32((v >> 10u) & 1023u)) - 512.0) / 511.0; return q * abs(q) * 128.0;
}
fn unpackZ(v: u32) -> f32 { let z = v >> 20u; return select(bitcast<f32>((z + (111u << 8u)) << 15u), 0.0, z == 0u); }
`;

export const storeWGSL = (r11) =>
  sub(
    HEAD +
      PACK +
      `
@group(0) @binding(1) var tC: texture_2d<f32>;
@group(0) @binding(2) var tV: texture_2d<f32>;
@group(0) @binding(3) var tD: texture_depth_2d;
@group(0) @binding(4) var sn: sampler;
struct SO { @location(0) c: vec4f, @location(1) m: vec4u };
fn r11(c: vec3f) -> vec3f {
  let e = bitcast<vec3f>(bitcast<vec3u>(max(c, vec3f(6.2e-5))) & vec3u(0x7f800000u));
  let q = e / vec3f(64.0, 64.0, 32.0);
  return round(c / q) * q;
}
@fragment fn fs(@builtin(position) fc: vec4f) -> SO {
  let cp = vec2i(fc.xy);
  ${NEAREST}
  let c = clamp(textureLoad(tC, cp, 0).rgb, vec3f(0.0), vec3f(2000.0));
  return SO(vec4f(${r11 ? 'r11(c)' : 'c'}, 1.0), vec4u(packM(om, cd), 0u, 0u, 0u));
}`,
  );

const WHERE = (native) =>
  native
    ? `let ip = vec2i(fc.xy); let s0 = vec2f(ip) - u.jit.xy; let ofs = -u.jit.xy; let cp = ip;`
    : `let s0 = fc.xy * u.sc.xy - 0.5 - u.jit.xy; let ipf = floor(s0 + 0.5); let ip = vec2i(ipf); let ofs = s0 - ipf; let cp = clI(ip);`;

const step = (deep) => `
    let F = u.fr[k];
    let h = F.m * P;
    let iw = 1.0 / max(h.w, 1e-6);
    let s = h.xy * iw + off;
    let inside = all(s > vec2f(-0.5)) && all(s < u.inR.xy - 0.5) && h.w > 0.0;
    let sl2 = i32(F.w.w); let slot = sl2 & 15;
    ${
      deep
        ? `var c = fetchK(s, slot, a); let ms = sl2 >> 4u;
    let mv = textureLoad(rM, clI(vec2i(s + 0.5)), ms, 0).x;
    let pd = unpackZ(mv); let ed = max(h.z * iw, 1e-7);
    if (alt) {
      let h2 = F.m * P2; let iw2 = 1.0 / max(h2.w, 1e-6); let s2 = h2.xy * iw2 + off;
      let pd2 = unpackZ(textureLoad(rM, clI(vec2i(s2 + 0.5)), ms, 0).x); let ed2 = max(h2.z * iw2, 1e-7);
      if (abs(pd2 - ed2) / ed2 < abs(pd - ed) / ed - $alt) { c = fetchK(s2, slot, a); }
    }
    if (inside && pd - ed > occT * max(pd, ed)) { live = 0.0; }`
        : 'let c = fetchK(s, slot, a);'
    }
    let l = lum(c.rgb); let le = l * u.jit.w;
    let e = abs(le / (1.0 + le) - m1) * iext;
    let conf = select(0.0, saturate(1.0 + (1.0 - e) * irw), inside);
    live *= extra;
    let w = dot(kind, F.w.xyz) * mix(c.w, 1.0, $even) * conf * live / (1.0 + dk * l);
    acc += c.rgb * w; aw += w;
    ${deep ? 'off += select(vec2f(0.0), unpackM(mv), moving);' : 'off += om * tail;'}
`;

const steps = (a, b, lim, body) => {
  let o = '';
  for (let k = a; k < b; k++) o += lim ? `if (${k} < ${lim}) { let k = ${k}; ${body} }` : `{ let k = ${k}; ${body} }`;
  return o;
};
const gatherSteps = (K, deep) => {
  const run = (test) =>
    steps(1, Math.min(K, deep + 1), test && 'lim1', step(true)) + steps(deep + 1, K, test && 'lim', step(false));
  return `if (lim >= ${K}) { ${run(false)} } else { ${run(true)} }`;
};

export const gatherWGSL = (native, K = 8, deep = 4) =>
  sub(
    HEAD +
      PACK +
      `
@group(0) @binding(1) var rC: texture_2d_array<f32>;
@group(0) @binding(2) var rM: texture_2d_array<u32>;
@group(0) @binding(3) var tV: texture_2d<f32>;
@group(0) @binding(4) var tD: texture_depth_2d;
@group(0) @binding(5) var tS: texture_depth_2d;
@group(0) @binding(6) var tH: texture_2d<f32>;
@group(0) @binding(7) var sl: sampler;
@group(0) @binding(8) var sn: sampler;
struct GO { @location(0) h: vec4f, @location(1) s: vec4f };

fn fetchK(s: vec2f, slot: i32, a: f32) -> vec4f {
  let b = floor(s); let f = s - b; let g = 1.0 - f;
  let w0 = exp2(-a * f * f); let w1 = exp2(-a * g * g); let ws = w0 + w1;
  return vec4f(textureSampleLevel(rC, sl, (b + w1 / ws + 0.5) * u.inR.zw, slot, 0.0).rgb, ws.x * ws.y);
}
fn hist(p: vec2f) -> vec3f {
  let c = floor(p - 0.5) + 0.5; let f = p - c; let iv = u.outR.zw;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2; let t0 = (c - 1.0) * iv; let t3 = (c + 2.0) * iv; let t12 = (c + w2 / w12) * iv;
  var r = textureSampleLevel(tH, sl, t12, 0.0).rgb * w12.x * w12.y;
  r += textureSampleLevel(tH, sl, vec2f(t12.x, t0.y), 0.0).rgb * w12.x * w0.y;
  r += textureSampleLevel(tH, sl, vec2f(t0.x, t12.y), 0.0).rgb * w0.x * w12.y;
  r += textureSampleLevel(tH, sl, vec2f(t3.x, t12.y), 0.0).rgb * w3.x * w12.y;
  r += textureSampleLevel(tH, sl, vec2f(t12.x, t3.y), 0.0).rgb * w12.x * w3.y;
  r /= w12.x * w12.y + w12.x * w0.y + w0.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(r, vec3f(0.0));
}
fn clipTo(c: vec3f, m: f32, ext: f32) -> vec4f {
  let l = lum(c); let le = l * u.jit.w; let dv = le / (1.0 + le) - m; let e = abs(dv) / ext;
  if (e <= 1.0) { return vec4f(c, 1.0); }
  return vec4f(c * (unwk(m + dv / e) / max(l, 1e-6)), 1.0 / e);
}

@fragment fn fs(@builtin(position) fc: vec4f) -> GO {
  let pc = fc.xy;
  ${WHERE(native)}
  let slot0 = i32(u.fr[0].w.w) & 15;
  let rk = u.st.w;
  var m1 = 0.0; var m2 = 0.0; var so = vec3f(0.0); var sw = 0.0;
  let pk = $priorK * min(rk, 1.0) * 1.4427;
  for (var j = -1; j <= 1; j++) { ${[-1, 0, 1]
    .map(
      (i) => `{ let i = ${i};
    let o = vec2i(i, j); let c = textureLoad(rC, clI(ip + o), slot0, 0).rgb; let y = wk(c);
    m1 += y; m2 += y * y;
    let d = vec2f(o) - ofs; let w = exp2(-dot(d, d) * pk); so += c * w; sw += w;  }`,
    )
    .join('')} }
  m1 *= 1.0 / 9.0; let sd = sqrt(max(m2 * (1.0 / 9.0) - m1 * m1, 0.0)); so /= max(sw, 1e-6);

  ${NEAREST}
  let cls = i32(max(aux.z, 0.0) * 0.25 + 0.125);
  let react = saturate(aux.w);
  var water = false;
  if (bd > 0.0 && cls == 0) {
    water = react > 0.15; if (!water && u.st.z > 0.5) { water = bd > textureLoad(tS, bp, 0); }
  }
  let osp = length(om) / u.st.y;
  let leaf = cls == 2 || cls == 3 || cls == 5 || (cls == 0 && !water && osp > 0.02);
  let tree = cls == 5;
  let kind = select(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), leaf), vec3f(0.0, 0.0, 1.0), water);
  let moving = osp > 0.02;

  let nF = i32(u.st.x); let P = vec4f(pc, bd, 1.0);
  var hp = vec2f(-1.0); var speed = 1e3; var rest = 0.0;
  if (nF > 1) {
    let h = u.fr[1].m * P; hp = (h.xy / max(h.w, 1e-6) + om + u.st2.xy) / u.sc.xy; speed = length(hp - pc);
    rest = select(saturate(1.0 - speed / $rest) * u.st2.z, 0.0, water);
  }
  let far = saturate(log2(max(u.sc.w / max(bd, 1e-7), 1e-6) / $wLo) / log2($wHi / $wLo));
  let a = dot(kind, vec3f($kern, $kernLeaf, mix($kernNear, $kernWater, far))) * rk * 1.4427 * mix(1.0, $lockK, rest);
  let iext = 1.0 / (sd * dot(kind, vec3f($rej, $rejLeaf, $rejWater)) + $rejF + 0.04 * m1);
  let irw = 1.0 / $rejW;
  let extra = select(select(1.0, $tree, tree) / (1.0 + $sway * osp + select(0.0, $pace * min(speed, 20.0), leaf)) * (1.0 - $react * react), mix($wNear, $wFar, far), water);
  let dk = $damp * u.jit.w;

  let c0 = fetchK(s0, slot0, a);
  let w0 = mix(c0.w, 1.0, $even) / (1.0 + dk * lum(c0.rgb));

  var acc = vec3f(0.0); var aw = 0.0; var live = 1.0; var off = om;
  let lim = select(nF, min(nF, i32($nWater)), water);
  let alt = !water && cd > 0.0 && bd - cd > 0.01 * bd;
  let P2 = vec4f(pc, cd, 1.0);
  let occT = select(select($occ, $occLeaf, leaf), 9.0, water);
  let tail = select(0.0, 1.0, moving);
  let lim1 = min(lim, ${deep + 1});
  ${gatherSteps(K, deep)}
  var past = acc / max(aw, 1e-5);
  if (aw > 1e-4) {
    let r = clipTo(past, m1, sd * dot(kind, vec3f($clip, $clipLeaf, $clipWater)) + $rejF + 0.02 * m1); past = r.rgb;
    aw *= 0.5 + 0.5 * r.a;
  }
  let tot = aw + w0;
  let pr = $prior / (1.0 + 4.0 * tot * tot) + 1e-3;
  var col = (past * aw + c0.rgb * w0 + so * pr) / (tot + pr);
  let yng = max(saturate(1.0 - f32(nF - 1) / select($youngN, 1.5, water)), select(saturate(1.0 - aw / $youngW) * 0.6, 0.0, water));
  col = mix(col, so, yng * $young);
  var n = min(1.0 + aw * 1.5, 6.0);
  var sh = dot(kind, vec3f($sharp, $sharpLeaf, $sharpWater)) * sqrt(min(rk, 1.0)) * saturate(4.0 - 2.0 * u.st.y);

  if (nF > 1) {
    if (all(hp > vec2f(0.0)) && all(hp < u.outR.xy)) {
      let sb = dot(kind, vec3f($stab, $stabLeaf, $stabWater));
      if (sb > 0.0 || rest > 0.0) {
        var H: vec3f; let hn = textureLoad(tH, clO(vec2i(hp)), 0).a;
        if (speed < 0.01) { H = textureLoad(tH, vec2i(pc), 0).rgb; } else { H = hist(hp); }
        let r = clipTo(H, m1, sd * mix($stabG, $stabG * $lockG, rest) + 0.01 + 0.02 * m1);
        let trust = r.a * saturate(aw);
        let nl = min(hn, $lockN) * trust;
        let sl2 = mix(sb * trust, min($lock, nl / (nl + 1.0)), rest);
        col = mix(col, r.rgb, sl2);
        n = mix(n, max(n, nl + 1.0), rest);
        sh = mix(sh, $lockS, rest);
      }
    }
  }
  return GO(vec4f(quantizeToF16(col), n), vec4f(sh * saturate(aw * 2.0), 0.0, 0.0, 0.0));
}`,
  );

export const stillWGSL = (native) =>
  sub(
    HEAD +
      `
@group(0) @binding(1) var tC: texture_2d<f32>;
@group(0) @binding(2) var tH: texture_2d<f32>;
struct GO { @location(0) h: vec4f, @location(1) s: vec4f };
@fragment fn fs(@builtin(position) fc: vec4f) -> GO {
  let p = vec2i(fc.xy); var H = textureLoad(tH, p, 0);
  ${WHERE(native)}
  var lo = 9.0; var hi = -9.0; var acc = vec3f(0.0); var w = 0.0; var mean = vec3f(0.0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let o = vec2i(i, j); let c = textureLoad(tC, clI(ip + o), 0).rgb; let y = wk(c);
    lo = min(lo, y); hi = max(hi, y); mean += c;
    ${
      native
        ? ''
        : `let d = (vec2f(o) - ofs) / u.sc.xy; //
    let kk = saturate(1.0 - dot(d, d) * u.st3.z);
    let k = select(kk * kk * kk, select(0.0, 1.0, all(d >= vec2f(-0.5)) && all(d < vec2f(0.5))), u.sc.z > 0.5); acc += c * k; w += k;`
    }
  } }
  ${native ? `let c = textureLoad(tC, p, 0).rgb; w = 1.0;` : `let c = acc / max(w, 1e-6); w = w * u.st3.w;`}
  var n = min(H.a, 120.0);
  //
  let hy = wk(H.rgb); let mg = 0.03 + 0.25 * (lo + hi) * 0.5 + 0.5 * (hi - lo);
  if (hy > hi + mg || hy < lo - mg) {
    let up = hy > hi; var cnt = 0;
    for (var i = 0; i < 4; i++) { let q = wk(textureLoad(tH, clO(p + vec2i((i & 1) * 6 - 3, (i >> 1) * 6 - 3)), 0).rgb); if ((up && q > hi + mg) || (!up && q < lo - mg)) { cnt++; } }
    if (cnt == 4) { H = vec4f(mean / 9.0, 0.5); n = 0.5; }
  }
  return GO(vec4f(quantizeToF16(mix(H.rgb, c, w / max(n + w, 1e-5))), n + w), vec4f(0.0));
}`,
  );

export const finishWGSL = () =>
  sub(
    HEAD +
      `
@group(0) @binding(1) var tH: texture_2d<f32>;
@group(0) @binding(2) var tA: texture_2d<f32>;
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let p = vec2i(fc.xy); let c = textureLoad(tH, p, 0).rgb;
  let amt = textureLoad(tA, p, 0).x;
  if (amt <= 0.004 || u.st3.y > 0.5) { return vec4f(c, 1.0); }
  let y = wk(c);
  let n = wk(textureLoad(tH, clO(p + vec2i(0, -1)), 0).rgb); let s = wk(textureLoad(tH, clO(p + vec2i(0, 1)), 0).rgb);
  let e = wk(textureLoad(tH, clO(p + vec2i(1, 0)), 0).rgb); let w = wk(textureLoad(tH, clO(p + vec2i(-1, 0)), 0).rgb);
  let lo = min(y, min(min(n, s), min(e, w))); let hi = max(y, max(max(n, s), max(e, w)));
  let mg = (hi - lo) * $sharpLim;
  let y2 = clamp(y + (y - 0.25 * (n + s + e + w)) * amt, max(lo - mg, 0.0), min(hi + mg, 0.998));
  return vec4f(c * clamp(unwk(y2) / max(unwk(y), 1e-6), 0.7, 1.4), 1.0);
}`,
  );
