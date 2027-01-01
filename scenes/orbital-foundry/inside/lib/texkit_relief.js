const F = (v) => {
  const s = String(+(+v).toPrecision(8));
  return /[.e]/.test(s) ? s : s + '.0';
};
const V2 = (a, b) => `vec2f(${F(a)}, ${F(b)})`;
const V4 = (...a) => `vec4f(${a.map(F).join(', ')})`;
const num = (v, d) => (v != null && Number.isFinite(+v) ? +v : d);
const SIG = 'uv: vec2f, k: u32, dx: vec2f, dy: vec2f, V: vec3f, L: vec3f';
export const RELIEF_API = { tx_relief: ['R', SIG, 'TxR'] };

const OUT = {
    lock: [
      [0, 0],
      [0.25, 0.09],
      [0.5, 0.43],
      [0.75, 0.46],
      [1, 0.52],
    ],
    work: [
      [0, 0],
      [0.25, 0.06],
      [0.5, 0.31],
      [0.75, 0.34],
      [1, 0.36],
    ],
    close: [
      [0, 0],
      [0.25, 0.02],
      [0.5, 0.15],
      [0.75, 0.15],
      [1, 0.19],
    ],
    'work-2': [
      [0, 0],
      [0.25, 0],
      [0.5, 0.04],
      [0.75, 0.08],
      [1, 0.08],
    ],
    wide: [
      [0, 0],
      [0.25, 0],
      [0.5, 0.11],
      [0.75, 0.15],
      [1, 0.15],
    ],
    default: [
      [0, 0],
      [0.25, 0.03],
      [0.5, 0.21],
      [0.75, 0.24],
      [1, 0.26],
    ],
  },
  IN = [
    [0, 0],
    [0.25, 0.01],
    [0.5, 0.02],
    [1, 0.03],
  ];
let own = null;
const inside = () => {
  const G = globalThis;
  return !!(G.__streamReg?.opts?.interior ?? G.__streamReg?.interior ?? G.__budget?.host === 'in');
};
export const RELIEF_KNOB = {
  get cost() {
    return own || (inside() ? IN : OUT);
  },
  set cost(v) {
    own = v;
  },
  weight: 1,
};
const COMMON = `
struct TxR { uv: vec2f, shadow: f32, s: TxS };
fn tx_reliefTS(d: vec3f, T: vec3f, B: vec3f, N: vec3f) -> vec3f { return vec3f(dot(d, T), dot(d, B), dot(d, N)); }
`;
/*                                                                  */
export function reliefSpec(S) {
  let o = S.spec.relief;
  if (o == null && S.spec.pack === 'relief') o = {};
  if (!o) return S;
  if (typeof o !== 'object') o = typeof o === 'number' ? { depth: o } : {};
  const depth = Math.abs(num(o.depth, S.depth)) || 0.002;
  let lo = -depth,
    hi = depth;
  if (Array.isArray(o.range)) {
    lo = Math.max(-depth, num(o.range[0], lo));
    hi = Math.min(depth, num(o.range[1], hi));
    if (!(hi > lo)) {
      lo = -depth;
      hi = depth;
    }
  }
  const ch = Math.max(0, 'xyzw'.indexOf(o.channel ?? 'w'));
  let lay = S.pack;
  if (lay < 2) {
    lay = S.spec.pack === 'relief' || lay === 1 ? 5 : 4;
    S.pack = lay - 4;
    S.planes = 6 - lay;
  }
  S.depth = depth;
  S.spec = { ...S.spec, resident: false };
  S.relief = {
    depth,
    lay,
    ch: [ch, ch, 1, ch, 2, 3][lay],
    plane: [0, 0, 2, 0, 1, 0][lay],
    lo,
    hi,
    maxPx: Math.max(1, num(o.maxPx, 24)),
    zero: Math.min(hi, Math.max(lo, num(o.zero, 0))),
    steps: Math.max(0.25, Math.min(2, num(o.steps, 1))),
    shadow: Math.max(0, Math.min(1, num(o.shadow, 1))),
    soft: Math.max(0.005, num(o.soft, 0.06)),
    reach: Math.max(1e-5, num(o.reach, 6 * (hi - lo))),
  };
  return S;
}
export const reliefLink = (list) => list;
/*                                                  */
export function reliefBake(S, code) {
  const R = S.relief;
  if (!R || R.lay < 4) return code;
  const at = code.lastIndexOf('\nfn tx_gen(uv: vec2f, texel: f32, layer: u32) -> TxP {');
  if (at < 0) return code;
  const h = `saturate(d.height / ${F(S.depth)} * 0.5 + 0.5)`;
  let t = code.slice(at);
  if (R.lay === 5)
    t = t.replace(/let r0 = [^;]*; p\.a = vec4f\(([^;]*), saturate\([^;]*\)\);/g, `p.a = vec4f($1, ${h});`);
  else {
    t = t.split('sqrt(saturate(vr))').join(h);
    t = S.mul
      ? t.split('saturate(d.rough + 0.5)').join('saturate(tx_rgh(0.6, vr) - 0.1 + d.rough)')
      : t.split('saturate(d.rough)').join('saturate(tx_rgh(d.rough, vr))');
  }
  return code.slice(0, at) + t;
}

const REMAP = {
  4: 'q.c = vec4f(0.0, q.b.z, 0.0, 1.0); q.b.z = 0.0;',
  5: 'q.c = vec4f(0.0, q.a.w, 0.0, 1.0); q.a.w = 0.5; q.b.w = 1.0;',
};

function poolCode({ AW, AH, CELL, PAGE, GUT }, wgsl) {
  const m = /(fn tx_plGet\([^)]*\) -> TxQ \{([\s\S]*?)\n\s*let lod = [\s\S]*?\n\})/.exec(wgsl);
  const FB = 'let sh = tx_fb[0];';
  if (!m || !m[2].includes(FB)) return '';
  return `
${m[1].replace('fn tx_plGet(', 'fn tx_rlGet(').replace(FB, 'let sh = 0u;')}
//                                                
fn tx_rlWant(S: vec4u, size: vec2f, bias: f32, q: vec2f, dx: vec2f, dy: vec2f) -> f32 {${m[2]}
  return raw;
}
//                                                                                    
struct TxRlP { lo: vec2f, hi: vec2f, o: vec2f, k: f32, z: i32 };
//                                                                                                          
struct TxRlF { S: vec4u, size: vec2f, m: vec2f, r: vec4f, c: vec4f, f: vec4u, bias: f32, cap: f32 };
struct TxRlH { off: vec2f, vis: f32 };
fn tx_rlCell(size: vec2f, t: vec2f) -> vec2u { return min(vec2u(max(t, vec2f(0.0)) * ${F(1 / PAGE)}), vec2u(ceil(size * ${F(1 / PAGE)})) - 1u); }
fn tx_rlPage(S: vec4u, size: vec2f, l: u32, t: vec2f, rep: u32, pl: u32) -> TxRlP {
  var w = t;
  if (rep != 0u) { w = t - floor(t / size) * size; } else { w = clamp(t, vec2f(0.0), size); }
  let c = tx_rlCell(size, w);
  let e = tx_fb[tx_plAt(S, c, l)];
  let a = e >> 14u; let f = f32(1u << a);
  let p0 = vec2f(c >> vec2u(a)) * ${F(PAGE)};
  let sh = t - w;
  var p: TxRlP;
  p.k = 1.0 / f;
  p.o = vec2f(f32(e & 15u) + f32(pl), f32((e >> 4u) & 7u)) * ${F(CELL)} + ${F(GUT)} - p0 - sh * p.k;
  p.z = i32((e >> 7u) & 127u);
  let g = vec2f(${F(GUT - 1)});
  var lo = (p0 - g) * f; var hi = (p0 + ${F(PAGE)} + g) * f;
  if (rep != 0u) { lo = max(lo, -g * f) + sh; hi = min(hi, size + g * f) + sh; }
  else { lo = select(lo, vec2f(-1e30), lo <= vec2f(0.0)); hi = select(hi, vec2f(1e30), hi >= size); }
  p.lo = lo; p.hi = hi;
  return p;
}
//                                              
fn tx_rlPx(o: vec2f, J: mat2x2f) -> f32 { return length(J * o); }
fn tx_rlTap(A: TxRlF, l: u32, p: ptr<function, TxRlP>, t: vec2f, cm: vec4f) -> f32 {
  var s = t;
  if (A.f.z == 0u) { s = clamp(t, vec2f(0.0), A.size); }
  if (any(s < (*p).lo) || any(s > (*p).hi)) { *p = tx_rlPage(A.S, A.size, l, s, A.f.z, A.f.x); }
  return clamp((dot(textureSampleLevel(tx_plAtlas, tx_plSmp, (s * (*p).k + (*p).o) * ${V2(1 / AW, 1 / AH)}, (*p).z, 0.0), cm) * 2.0 - 1.0) * A.r.w, A.r.x, A.r.y);
}
fn tx_rlWrap(q: vec2f, o: vec2f, rep: u32) -> vec2f { if (all(o == vec2f(0.0))) { return q; } if (rep != 0u) { return fract(q + o); } return saturate(q + o); }
fn tx_rlMarch(A: TxRlF, q: vec2f, dx: vec2f, dy: vec2f, V0: vec3f, L0: vec3f, edge: f32, fg: f32) -> TxRlH {
  var H: TxRlH; H.vis = 1.0;
  let raw = tx_rlWant(A.S, A.size, A.bias, q, dx * fg, dy * fg);
  let Q = saturate(tx_qRelief());
  let kq = smoothstep(0.0, 0.2, Q) * edge;
  if (kq > 0.0 && dot(dx, dx) + dot(dy, dy) > 0.0) {
    let ex = dx * A.size / A.m; let ey = dy * A.size / A.m;   //                 
    let det = ex.x * ey.y - ex.y * ey.x;
    let fp = max(min(length(ex), length(ey)), 1e-7);
    var J = mat2x2f(1.0 / fp, 0.0, 0.0, 1.0 / fp);
    if (abs(det) > 1e-3 * length(ex) * length(ey) && abs(det) > 1e-16) { J = mat2x2f(ey.y, -ex.y, -ey.x, ex.x) * (1.0 / det); }
    let span = A.r.y - A.r.x;
    let V = V0 * inverseSqrt(max(dot(V0, V0), 1e-12));
    let vz = max(V.z, 1e-3); let v2 = vz * vz;
    var run = V.xy / sqrt(sqrt(v2 * v2 + 0.005256));          //                                           
    var px = tx_rlPx(run * span, J);
    if (px > A.cap * 0.5) { let e = (px - A.cap * 0.5) / (A.cap * 0.5); let c = A.cap * 0.5 * (1.0 + e / (1.0 + e)); run *= c / px; px = c; }
    let L = L0 * inverseSqrt(max(dot(L0, L0), 1e-12));
    let lrun = L.xy / max(L.z, 0.1);
    let ll = max(length(lrun), 1e-4);
    let reach = min(span, A.c.w / ll);
    let spx = min(tx_rlPx(lrun * reach, J), A.cap * 2.0);
    let lit = select(0.0, A.c.y * smoothstep(0.0, 0.05, L.z), L.z > 0.0);
    //                                                             
    let u = 1.0 - Q;
    let g0 = 0.75 * exp2(2.5 * u * sqrt(u));
    let dpx = span / fp;
    let seen = 0.5 * (dpx + min(max(px, select(0.0, spx * 0.5, lit > 0.0)), 3.0 * dpx));
    let kg = smoothstep(g0, g0 * 1.8, seen) * kq;
    let kv = smoothstep(0.5, 2.0, px) * kg;
    run *= kv;
    let kl = smoothstep(0.75, 3.0, spx) * kg * lit;
    if (kv > 0.0 || kl > 0.0) {
      let t0 = q * A.size;
      let l = u32(clamp(raw + bitcast<f32>(tx_fb[2]) + 0.2, 0.0, f32(A.S.z)));
      var p = tx_rlPage(A.S, A.size, l, t0, A.f.z, A.f.x);
      let cm = vec4f(f32(A.f.y == 0u), f32(A.f.y == 1u), f32(A.f.y == 2u), f32(A.f.y == 3u));
      let rt = run * A.m; let lt = lrun * A.m;
      let dens = mix(0.35, 1.0, Q);
      let n = select(0, i32(clamp(ceil(px * kv * dens), 3.0, max(3.0, round(mix(4.0, 24.0, Q) * A.c.x)))), kv > 0.0);
      let ns = select(0, i32(clamp(ceil(spx * 0.5 * dens), 2.0, max(2.0, round(mix(2.0, 10.0, Q) * A.c.x)))), kl > 0.0);
      let nr = select(0, select(1, 2, Q > 0.75), Q > 0.4);
      let dz = span / f32(max(n, 1));
      let texel = 1.0 / (p.k * max(abs(A.m.x), abs(A.m.y)));
      let w0 = max(max(fp, texel) * 0.6, span * 0.02);
      let z = select(A.r.z, A.r.y, n > 0);
      var hit = t0 + rt * (z - A.r.z);
      let h = tx_rlTap(A, l, &p, hit, cm);
      var hz = h;
      if (n > 0 && h < z) {
        var za = z; var ga = z - h; var zb = z; var gb = ga;
        for (var i = 1; i <= n; i++) {
          za = zb; ga = gb;
          zb = A.r.y - dz * f32(i);
          gb = zb - tx_rlTap(A, l, &p, t0 + rt * (zb - A.r.z), cm);
          if (gb <= 0.0) { break; }
        }
        for (var i = 0; i < nr; i++) {
          let m = mix(za, zb, clamp(ga / max(ga - gb, 1e-9), 0.15, 0.85));
          let g = m - tx_rlTap(A, l, &p, t0 + rt * (m - A.r.z), cm);
          if (g > 0.0) { za = m; ga = g; } else { zb = m; gb = g; }
        }
        hz = mix(za, zb, saturate(ga / max(ga - gb, 1e-9)));
        hit = t0 + rt * (hz - A.r.z);
      }
      var vis = 1.0;
      let rise = min(A.r.y - hz, reach);
      if (ns > 0 && rise > w0 * 0.5) {
        for (var i = 0; i < ns; i++) {
          let f = (f32(i) + 0.6) / f32(ns);
          let up = max(rise * f * (0.4 + 0.6 * f), texel / max(ll, 0.2));
          let c = hz + up + w0 * 0.25 - tx_rlTap(A, l, &p, hit + lt * up, cm);
          vis = min(vis, saturate(1.0 + c / (w0 + A.c.z * up * ll)));
          if (vis <= 0.0) { break; }
        }
      }
      H.vis = mix(1.0, vis, kl);
      H.off = (hit - t0) / A.m;
    }
  }
  return H;
}
`;
}
/*                                               */
export function reliefPool(P) {
  if (!P.surfs.some((q) => q.S.relief)) return null;
  const by = new Map(P.surfs.map((q) => [q.S, q]));
  return { P, of: (S) => by.get(S) };
}
/*                                                    */
export function reliefAttach(reg, B) {
  const pool = B.core?.relief,
    w = B.wgsl || '';
  const code = pool && /fn tx_qRelief\(/.test(w) ? poolCode(pool.P, w) : '';
  B.relief = code ? pool : null;
  if (code) B.wgsl = w + COMMON + code;
  else B.reliefMore = (text) => (/\btx_relief|\bTxR\b/.test(text) ? COMMON : '');
}
const plain = (i) => `\nfn tx_R${i}(${SIG}) -> TxR { return TxR(uv, 1.0, tx_L${i}(uv, k, dx, dy)); }`;
/*                                                    */
export function reliefCode(base, S, i, need, fetch, B) {
  const R = S.relief,
    want = need.has('R');
  if (!R && !want) return base(S, i, need, fetch);
  const n = new Set(need);
  n.delete('R');
  const q = R && fetch ? B?.relief?.of(S) : null;
  if (!q) n.add('L');
  if (!R || !fetch) return base(S, i, n, fetch) + plain(i);
  const fix = REMAP[R.lay],
    M = S.mul ? '1.0' : '0.0',
    D = F(S.depth),
    X = (v) => (fix ? `tx_rlX${i}(${v})` : v);
  const mine = R.lay === 5 || R.lay === 3,
    pk = R.lay === 4 ? 2 : R.lay;
  let pre = '',
    f = fetch;
  if (mine)
    pre = `fn tx_rlD${i}(q: TxQ, m: f32) -> TxS { var s = tx_decode(${pk}u, ${M}, ${D}, q, m); s.height = (q.${R.lay === 5 ? 'c.y' : 'a.' + 'xyzw'[R.ch]} * 2.0 - 1.0) * ${D}; return s; }\n`;
  if (fix)
    f =
      fetch.replace(`fn tx_f${i}(`, `fn tx_rlF${i}(`) +
      `\nfn tx_rlX${i}(q0: TxQ) -> TxQ { var q = q0; ${fix} return q; }\nfn tx_f${i}(q: vec2f, k: u32, dx: vec2f, dy: vec2f) -> TxQ { return tx_rlX${i}(tx_rlF${i}(q, k, dx, dy)); }`;
  let code = pre + base(S, i, n, f);
  if (R.lay === 4) code = code.split('tx_decode(0u,').join('tx_decode(2u,').split('tx_sa(0u,').join('tx_sa(2u,');
  if (R.lay === 5)
    code = code
      .split(`tx_decode(1u, ${M}, ${D},`)
      .join(`tx_rlD${i}(`)
      .replace(/tx_sa\(1u, [^,]+, (tx_f\d+\(.*?\)), (tx_e\d+\(uv\))\)/g, `tx_sa(2u, ${D}, $1, $2)`);
  if (!want) return code;
  if (!q) return code + plain(i);
  const [W, H] = S.size,
    rep = S.wrap === 'repeat' ? 1 : 0,
    sc = V2(1 / W, 1 / H),
    Q = `((uv - ${V2(...S.origin)}) * ${sc})`,
    span = R.hi - R.lo;
  const T = `vec4u(${q.d}u, ${q.layers > 1 ? `min(k, ${q.layers - 1}u) * ${q.stride}u` : '0u'}, ${q.L.length - 1}u, ${(q.pin << 2) | q.planes}u)`,
    Z = V2(q.W, q.H),
    bias = F(B.relief.P.bias + (+S.bias || 0));
  const A = `TxRlF(${T}, ${Z}, ${V2(q.W / W, q.H / H)}, ${V4(R.lo, R.hi, R.zero, R.depth)}, ${V4(R.steps, R.shadow, R.soft, R.reach)}, vec4u(${R.plane}u, ${R.ch}u, ${rep}u, 0u), ${bias}, ${F(R.maxPx)})`;
  const edge = rep
    ? '1.0'
    : `tx_edge(${Q}, ${V2(Math.min(0.25, span / Math.abs(W)), Math.min(0.25, span / Math.abs(H)))})`;
  const far = /\{ (let a = [^;]*; let b = [^;]*;) let g = ([^;]*); return tx_far/.exec(fetch),
    g = far ? ' * ga' : '';
  const dec = mine ? `tx_rlD${i}(${X('t')}, tx_e${i}(uv))` : `tx_decode(${pk}u, ${M}, ${D}, ${X('t')}, tx_e${i}(uv))`;
  return (
    code +
    `\nfn tx_R${i}(${SIG}) -> TxR {${far ? `\n  var ga = 1.0; var gb = 1.0; { ${far[1]} ga = ${far[2]}; gb = ga; }` : ''}
  let q0 = ${rep ? 'fract' : 'saturate'}(${Q});
  let h = tx_rlMarch(${A}, q0, dx * ${sc}, dy * ${sc}, V, L, ${edge}, ${far ? 'gb' : '1.0'});
  let t = tx_rlGet(${T}, ${Z}, ${bias}, tx_rlWrap(q0, h.off * ${sc}, ${rep}u), dx * ${sc}${g}, dy * ${sc}${g});
  return TxR(uv + h.off, h.vis, ${dec});
}`
  );
}
