import { HULL, OPENINGS, radius } from './profile.js';
let ON = false;
try {
  const T = globalThis.__texkit || (await import('../../lib/texkit.js'));
  const G = globalThis.__cfg || {};
  if (
    T?.textures &&
    !globalThis.__texkitReg?.sealed &&
    !G.tex?.off &&
    !G.config?.tex?.off &&
    typeof window !== 'undefined'
  ) {
    T.textures('x13rooms', {
      detail: {
        width: 1024,
        height: 1024,
        layers: 3,
        format: 'rgba8',
        wrap: 'repeat',
        compress: false,
        fallback: [0, 0, 0, 0],
        src: new URL('../x13/rooms/assets/detail.bin', import.meta.url),
      },
    });
    ON = true;
  }
} catch {
  ON = false;
}
const f = (v) => (+v).toFixed(5);
const frame = (o, r) => {
  const a = (o.th * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  return {
    o: `vec3f(${f(o.x)}, ${f(r * c)}, ${f(r * s)})`,
    m: `mat3x3f(1.0, 0.0, 0.0, 0.0, ${f(c)}, ${f(-s)}, 0.0, ${f(s)}, ${f(c)})`,
  };
};
const [H, B] = OPENINGS,
  FH = frame(H, radius(H.x)),
  FB = frame(B, HULL.r);
const GATE = /* wgsl */ `
//                                                                                     
fn x13rooms_at(p: vec3f, e: f32) -> vec4f {
  if (p.x > ${f(H.x - 1.7)} && p.x < ${f(H.x + 1.65)}) {
    let q = ${FH.m} * (p - ${FH.o});
    if (q.y < -0.298 && q.y > -2.8 && abs(q.z) < 1.5) { return vec4f(q, 1.0); }
  } else if (abs(p.x - ${f(B.x)}) < 1.1) {
    let q = ${FB.m} * (p - ${FB.o});
    let top = select(-0.11, 0.04, e > 199.5 && e < 208.5);
    if (q.y < top && q.y > -0.7 && abs(q.x) < 1.05 && abs(q.z) < 0.85) { return vec4f(q, 2.0); }
  }
  return vec4f(0.0);
}
fn x13rooms_in(i: MkIn) -> bool { return x13rooms_at(i.pos, i.edge).w > 0.5; }
`;

const CENTRES = [
  [0.2, 0.12],
  [0.75, 0.2],
  [0.4, 0.42],
  [0.95, 0.55],
  [0.15, 0.72],
  [0.62, 0.82],
  [0.35, 1.05],
  [1.0, 1.02],
];
const WORDS = [
  'FR 12',
  'NO STEP',
  'HANDHOLD',
  'O2 SUPPLY',
  'H2O',
  'STR 4',
  'MAX 25 KG',
  'LOCK 1',
  '12 NM',
  'BAY 2',
  'GN2',
  'LATCH A3',
  'BOND',
  'FWD',
  'KEEP CLEAR',
  'ALIGN',
];
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`,
  v2 = (a) => `vec2f(${a.map(f).join(', ')})`;
const nrm = (a) => {
  const l = Math.hypot(...a);
  return a.map((v) => v / l);
};
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const WEAR = {
  lock: [
    [[-0.36, -0.335, 0.6], [0.2, 0.06, 0.05], [1, -0.18, 0], [0, 0, -1], 1.0],
    [[0.12, -0.335, 0.6], [0.16, 0.06, 0.05], [1, 0.22, 0], [0, 0, -1], 0.9],
    [[0.75, -0.335, -0.3], [0.05, 0.06, 0.2], [0, -0.2, 1], [-1, 0, 0], 1.0],
    [[-0.1, -1.2, 1.15], [0.12, 0.25, 0.12], [0.1, -1, 0], [0, 0, -1], 1.0],
    [[0.05, -1.63, 1.12], [0.22, 0.12, 0.15], [-1, -0.25, 0], [0, 0, -1], 1.1],
    [[1.2, -1.6, -0.45], [0.15, 0.12, 0.22], [0, -0.3, 1], [-1, 0, 0], 1.0],
    [[1.22, -1.02, -0.4], [0.1, 0.12, 0.2], [0, -0.4, 1], [-1, 0, 0], 0.9],
    [[0.6, -2.45, 0.3], [0.35, 0.2, 0.4], [1, 0, 0.4], [0, 1, 0], 1.3],
    [[0.65, -0.75, 1.22], [0.4, 0.1, 0.12], [1, 0, 0], [0, 0, -1], 1.2],
    [[1.3, -1.33, -0.05], [0.15, 0.2, 0.1], [0, -1, 0], [-1, 0, 0], 1.0],
  ],
  bay: [
    [[0.9, -0.06, 0.3], [0.08, 0.1, 0.22], [0, -0.35, 1], [-1, 0, 0], 0.9],
    [[0.9, -0.07, -0.2], [0.08, 0.1, 0.2], [0, 0.3, 1], [-1, 0, 0], 0.8],
    [[0.55, -0.08, 0.69], [0.22, 0.1, 0.08], [1, -0.3, 0], [0, 0, -1], 0.9],
    [[-0.15, -0.09, 0.69], [0.2, 0.1, 0.08], [1, 0.25, 0], [0, 0, -1], 0.8],
    [[0.18, -0.03, 0.5], [0.1, 0.08, 0.18], [0.5, 0, 1], [0, 1, 0], 0.8],
    [[0.18, -0.03, -0.2], [0.1, 0.08, 0.2], [1, 0, 0.3], [0, 1, 0], 0.8],
    [[0.87, -0.28, 0.11], [0.08, 0.18, 0.1], [0, -1, 0.1], [-1, 0, 0], 0.8],
    [[0.6, -0.2, 0.5], [0.25, 0.2, 0.12], [0.3, -1, 0], [0, 0, -1], 0.9],
  ],
};

const R_SIDE = [-1, 0, 0],
  N_SIDE = [0, 0, -1],
  R_FWD = [0, 0, 1],
  N_FWD = [-1, 0, 0];
const TEXT = {
  lock: [
    ['LOCK 1', [-0.1, -0.335, 0.6], R_SIDE, N_SIDE, 0.03, 0.02],
    ['FWD', [0.75, -0.335, -0.08], R_FWD, N_FWD, 0.03, 0.02],
    ['FR 12', [0.1, -1.63, 1.069], R_SIDE, N_SIDE, 0.036, 0.03],
    ['FR 12', [1.153, -1.63, -0.84], R_FWD, N_FWD, 0.04, 0.03],
    ['MAX 25 KG', [-0.33, -1.095, 1.048], R_SIDE, N_SIDE, 0.024, 0.015],
    ['KEEP CLEAR', [-0.38, -1.395, 1.048], R_SIDE, N_SIDE, 0.022, 0.015],
    ['O2 SUPPLY', [1.221, -1.045, -0.55], R_FWD, N_FWD, 0.022, 0.015],
  ],
  bay: [
    ['BAY 2', [0.934, -0.04, -0.085], R_FWD, N_FWD, 0.03, 0.02],
    ['FWD', [0.934, -0.04, 0.46], R_FWD, N_FWD, 0.026, 0.02],
    ['LATCH A3', [-0.37, -0.095, 0.73], R_SIDE, N_SIDE, 0.026, 0.03],
    ['ALIGN', [0.38, -0.095, 0.73], R_SIDE, N_SIDE, 0.026, 0.03],
    ['GN2', [0.934, -0.04, -0.46], R_FWD, N_FWD, 0.026, 0.02],
  ],
};

const ROWS = {
  lock: [
    [[-0.5, -0.335, 0.6], [-0.26, -0.335, 0.6], 4, 0.009],
    [[0.3, -0.335, 0.6], [0.5, -0.335, 0.6], 3, 0.009],
    [[0.75, -0.335, -0.36], [0.75, -0.335, -0.2], 3, 0.009],
    [[-0.52, -0.8, 1.048], [-0.52, -1.1, 1.048], 5, 0.008],
    [[-0.52, -1.2, 1.048], [-0.52, -1.5, 1.048], 5, 0.008],
  ],
  bay: [
    [[0.9, -0.075, 0.3], [0.9, -0.005, 0.3], 3, 0.008],
    [[0.9, -0.075, -0.3], [0.9, -0.005, -0.3], 3, 0.008],
    [[0.0, -0.12, 0.695], [0.0, -0.06, 0.695], 3, 0.008],
    [[0.6, -0.12, 0.695], [0.6, -0.06, 0.695], 3, 0.008],
    [[-0.6, -0.12, 0.695], [-0.6, -0.06, 0.695], 3, 0.008],
  ],
};
const wearCode = (L) =>
  L.map(([c, r, d, n, s], i) => {
    const D = nrm(d),
      E = nrm(crs(n, D));
    return `{ let q = (p - ${v3(c)}) / ${v3(r)}; let m = 1.0 - dot(q, q); if (m > g.m) { g.m = m; g.c = ${v3(c)}; g.d = ${v3(D)} / ${f(s)}; g.e = ${v3(E)} / ${f(s)}; g.o = ${v2(CENTRES[i % 8])}; } }`;
  }).join('\n    ');
const textCode = (L) =>
  L.map(([t, c, r, n, h, reach]) => {
    const row = WORDS.indexOf(t),
      D = nrm(r),
      E = nrm(crs(D, n)),
      k = 42 / 1024 / h,
      hw = (t.length * 6 * 3) / 1024;
    return `{ let q = p - ${v3(c)}; let a = vec2f(dot(q, ${v3(D)}), dot(q, ${v3(E)})) * ${f(k)}; if (abs(a.x) < ${f(hw)} && abs(a.y) < 0.03 && abs(dot(q, ${v3(n)})) < ${f(reach)}) { tx = vec4f(a + vec2f(0.5, ${f((row + 0.5) / 16)}), ${f(k)}, 1.0); } }`;
  }).join('\n    ');
const rowCode = (L) =>
  L.map(([a, b, n, r]) => {
    const d = b.map((v, i) => v - a[i]),
      l = Math.hypot(...d);
    return `fs = min(fs, x13rooms_row(p - ${v3(a)}, ${v3(nrm(d))}, ${f(l / (n - 1))}, ${f(n - 1)}) / ${f(r)});`;
  }).join('\n    ');
const BODY = /* wgsl */ `
struct x13rooms_G { m: f32, c: vec3f, d: vec3f, e: vec3f, o: vec2f };
fn x13rooms_row(q: vec3f, d: vec3f, s: f32, n: f32) -> f32 { let t = clamp(round(dot(q, d) / s), 0.0, n); return length(q - d * (t * s)); }
fn x13rooms_apply(o0: MkOut, i: MkIn, x: MkExtra, T: vec3f, B: vec3f, f: f32, gx: vec2f, gy: vec2f) -> MkOut {
  var o = o0;
  let kind = x.user.x & 15u; let mode = (x.user.x >> 22u) & 3u;
  let hard = kind == 14u && mode < 2u;
  let panel = kind == 10u && mode != 1u;
  let cloth = (kind == 14u && mode >= 2u) || kind == 3u;
  let cable = kind == 6u && i.uv.x > 990.0;
  if (!(hard || panel || cloth || cable) || f > 0.02) { return o; }
  let at = x13rooms_at(i.pos, i.edge);
  if (at.w < 0.5) { return o; }
  let p = at.xyz; let lock = at.w < 1.5;
  var M = ${FB.m}; if (lock) { M = ${FH.m}; }
  let n = M * i.ng; let an = abs(n);
  let pk = unpack4x8unorm(x.user.y).rgb;
  let lum = dot(pk, vec3f(0.3, 0.6, 0.1));
  let near = 1.0 - smoothstep(0.008, 0.02, f);
  let dx = M * i.dpx; let dy = M * i.dpy;
  var c = o.s.albedo;
  let fw = max(f, 0.0004);
  if (hard || panel) {
    var g: x13rooms_G; g.m = 0.0;
    var tx = vec4f(0.0); var fs = 9.0;
    if (lock) {
    ${wearCode(WEAR.lock)}
    ${textCode(TEXT.lock)}
    ${rowCode(ROWS.lock)}
    } else {
    ${wearCode(WEAR.bay)}
    ${textCode(TEXT.bay)}
    ${rowCode(ROWS.bay)}
    }
    let metal = o.s.metal > 0.4;
    let dark = 1.0 - smoothstep(0.2, 0.42, lum);
    let strip = i.uv.x > 90.0 && i.uv.x < 990.0;
    var along = 0.0; var across = i.uv.y; var hw = 0.0;
    if (strip) { let b = floor((i.uv.x - 100.0) / 10.0); hw = b * 0.002; along = i.uv.x - 105.0 - b * 10.0; }
    //                                                                                 
    var U = vec3f(0.0, 0.0, 1.0); var W = vec3f(0.0, 1.0, 0.0);
    if (an.y > an.x && an.y > an.z) { U = vec3f(1.0, 0.0, 0.0); W = vec3f(0.0, 0.0, 1.0); } else if (an.z > an.x) { U = vec3f(1.0, 0.0, 0.0); }
    var q = p; var org = vec2f(0.37, 0.11);
    let placed = g.m > 0.0;
    if (placed) { U = g.d; W = g.e; q = p - g.c; org = g.o; }
    let k = 1.0 / 1.2;
    let uv = (vec2f(dot(q, U), dot(q, W)) + org) * k;
    let gu = vec2f(dot(dx, U), dot(dx, W)) * k; let gv = vec2f(dot(dy, U), dot(dy, W)) * k;
    let w = tx_layer(TX_x13rooms_detail, uv, 0u, gu, gv);
    let grip = select(0.0, 1.0, hard && pk.b > pk.r * 1.6);
    let zz = select(grip, smoothstep(0.0, 0.35, g.m), placed) * near;
    let scr = saturate(max(w.r * zz, w.a * 0.8 * near) * 1.8);
    let rub = saturate(w.b * 1.2) * zz;
    var chip = saturate(w.g * 1.6) * zz * select(0.35, 0.5, metal);
    // construction on the crowns of frames
    var seam = 0.0;
    if (strip) {
      let ed = max(hw - abs(across), 0.0);
      let band = floor(mk_h2(vec2i(i32(hw * 500.0), i32(sign(across)) + i32(p.y * 2.0)), 5u) * 8.0);
      let e2 = tx_layer(TX_x13rooms_detail, vec2f(along * 2.0 + band * 0.37, (band + clamp(ed / 0.0625, 0.01, 0.6)) / 8.0), 2u, gx * 2.0, gy * 2.0);
      chip = max(chip, saturate(e2.b * 1.5) * near * (0.25 + 0.6 * zz));
      if (metal) { c *= 1.0 + (e2.g - 0.52) * 0.35 * near; c *= 1.0 + 0.15 * (1.0 - smoothstep(0.0, 0.006, ed)) * near; }
      if (hw > 0.035 && lock) {
        //                                                     
        let seg = floor(along / 0.55); let h = mk_h2(vec2i(i32(seg), i32(hw * 500.0)), 9u);
        let l = along - (seg + 0.15 + 0.5 * h) * 0.55;
        let fd = length(vec2f(abs(l) - 0.025, abs(across) - hw * 0.55));
        if (h > 0.3 && tx.w == 0.0) { fs = min(fs, fd / 0.009); }
        
        seam = mk_line(l - 0.06, 0.002, fw) * step(0.7, h);
      }
    } else if (metal) {
      let e2 = tx_layer(TX_x13rooms_detail, uv * 2.4, 2u, gu * 2.4, gv * 2.4);
      c *= 1.0 + (e2.g - 0.52) * 0.3 * near;
    }
    //                     
    let lipk = smoothstep(0.985, 0.93, max(an.x, max(an.y, an.z))) * smoothstep(0.6, 0.68, max(an.x, max(an.y, an.z)));
    if (!strip) { c *= 1.0 + select(0.1, 0.2, metal) * lipk * near; }
    //                                         
    if (lock && p.y > -0.375 && metal) { seam = max(seam, mk_line(select(p.z - 0.12, p.x - 0.24, an.z > 0.7), 0.0025, fw)); }
    if (lock && abs(p.z - 1.048) < 0.01 && p.x < -0.15 && p.x > -0.57) {
      let cy = select(-1.35, -0.95, p.y > -1.15); let e = abs(vec2f(p.x + 0.36, p.y - cy)) - vec2f(0.14, 0.165);
      seam = max(seam, mk_line(max(e.x, e.y), 0.002, fw));
    }
    if (tx.w > 0.0) {
      let ink = tx_layer(TX_x13rooms_detail, tx.xy, 2u, vec2f(fw * tx.z, 0.0), vec2f(0.0, fw * tx.z)).r;
      c = mix(c, select(vec3f(0.03), vec3f(0.75), dark > 0.5), ink * 0.9 * near * (1.0 - 0.5 * scr));
    }
    
    c *= 1.0 - 0.6 * seam * near;
    if (fs < 2.0) {
      let e = fw / 0.009;
      let head = 1.0 - smoothstep(1.0 - e, 1.0 + e, fs);
      let wash = 1.0 - smoothstep(1.5 - e, 1.5 + e, fs);
      let sock = 1.0 - smoothstep(0.4 - e, 0.4 + e, fs);
      c = mix(c, c * 0.45, wash * near);
      c = mix(c, vec3f(0.42, 0.4, 0.37) * (1.15 - 0.4 * fs), head * near);
      c = mix(c, vec3f(0.03), sock * near);
    }
    //                                                  
    c *= mix(vec3f(1.0), vec3f(0.86), rub * (1.0 - dark));
    c += vec3f(0.03) * rub * dark;
    let sc = select(mix(vec3f(0.16, 0.16, 0.17), vec3f(0.6, 0.6, 0.62), dark), mix(c * 0.45, min(c * 2.0 + 0.15, vec3f(0.85)), dark), metal);
    c = mix(c, sc, scr * 0.5);
    c = mix(c, select(mix(vec3f(0.13, 0.13, 0.14), vec3f(0.58, 0.58, 0.6), dark), sc, metal), chip * 0.6);
  } else if (cloth) {
    let sheet = i.uv.x > 990.0 && i.uv.x < 1190.0;
    let quilt = sheet || (kind == 14u && mode == 3u);
    if (quilt) {
      let k = select(1.0 / 0.6, 1.0 / 0.45, !lock);
      let t = tx_layer(TX_x13rooms_detail, (i.uv - vec2f(select(0.0, 1000.0, sheet), 0.0)) * k, 1u, gx * k, gy * k);
      let g = (t.xy * 2.0 - 1.0) * 1.5 * near;
      let nn = normalize(i.ng - (T * g.x + B * g.y));
      //                                                           
      let L = normalize(transpose(M) * normalize(vec3f(-0.3, 0.4, -0.3) - p));
      let st = 2.4 * (dot(nn, L) - dot(i.ng, L)) - 1.6 * (0.88 - t.z) * near;
      c *= exp2(0.9 * st / sqrt(0.81 + st * st));
      c = mix(c, select(c * 0.6, c * 1.8 + 0.04, lum < 0.2), t.w * 0.7 * near);
      o.s.n = normalize(o.s.n - (T * g.x + B * g.y) * 0.8);
      o.selfShadow = max(o.selfShadow, saturate(-st) * 0.5);
    } else if (i.uv.x > 1190.0) {
      //                                               
      let s = i.uv.x - 1200.0;
      let sm = mk_line(s - 0.12, 0.003, fw) * (0.5 + 0.5 * mk_pulses(i.uv.y / 0.012, 0.6, fw / 0.012));
      c *= 1.0 - 0.2 * sm * near;
      c *= 1.0 - 0.12 * (1.0 - smoothstep(0.0, 0.015, abs(s - 0.12))) * near;
    }
    if (lock) {
      //                                                       
      let q = (p - vec3f(0.1, -1.0, 1.0)) / vec3f(0.25, 0.25, 0.3);
      let m = saturate(1.0 - dot(q, q));
      if (m > 0.0) {
        let w = tx_layer(TX_x13rooms_detail, (vec2f(p.y + 1.0, p.x - 0.1) + vec2f(0.4, 0.42)) / 1.2, 0u, dx.yx / 1.2, dy.yx / 1.2);
        c *= mix(vec3f(1.0), vec3f(0.88), saturate(w.b * 1.3) * m * near);
      }
    }
  } else {
    // lacing at irregular spacing, shared by the cables of one bundle, and a marker sleeve on a few
    let id = floor((i.uv.x - 1000.0) / 10.0); let s = i.uv.y;
    let ln = select(5.0, 2.0, lock);
    let du = vec2f(gx.y * 0.5, 0.0); let dv = vec2f(gy.y * 0.5, 0.0);
    let lace = tx_layer(TX_x13rooms_detail, vec2f(s * 0.5, (ln + 0.3 + 0.4 * fract((i.uv.x - 1000.0 - id * 10.0) * 12.0)) / 16.0), 2u, du, dv).a;
    let cord = select(vec3f(0.55, 0.5, 0.4), vec3f(0.2, 0.18, 0.15), lum > 0.4);
    c = mix(c, cord, lace * 0.85 * near);
    let h = mk_h2(vec2i(i32(id), i32(floor(s / 0.7))), 71u);
    let sl = mk_line((fract(s / 0.7) - 0.2 - 0.6 * fract(h * 7.0)) * 0.7, 0.016, fw) * step(0.8, h);
    c = mix(c, vec3f(0.62, 0.45, 0.08), sl * 0.9 * near);
  }
  o.s.albedo = clamp(c, vec3f(0.0), vec3f(0.95));
  return o;
}
`;
export const X13ROOMS =
  GATE +
  (ON
    ? BODY
    : `
fn x13rooms_apply(o0: MkOut, i: MkIn, x: MkExtra, T: vec3f, B: vec3f, f: f32, gx: vec2f, gy: vec2f) -> MkOut { return o0; }
`);
