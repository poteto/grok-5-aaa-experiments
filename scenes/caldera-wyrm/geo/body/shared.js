const TRUNK = `fn trunkAt(z: f32) -> vec3f {
  let base = arrayLength(&h_ch) - 72u;
  let f = clamp((z + 11.0) / 27.0 * 72.0 - 0.5, 0.0, 71.01);
  let i = u32(f); return mix(h_ch[base + i].xyz, h_ch[base + min(i + 1u, 71u)].xyz, fract(f));
}`;
const COMMON = `fn vis(s: f32, t: f32) -> f32 { return smoothstep(1.2, 3.5, s / t); }
fn hs(c: vec2i, s: u32) -> u32 {
  var h = (bitcast<u32>(c.x) * 0x8da6b343u) ^ (bitcast<u32>(c.y) * 0xd8163841u) ^ (s * 0xcb1ab31fu); h ^= h >> 16u;
  h *= 0x7feb352du; h ^= h >> 15u; h *= 0x846ca68bu; return h ^ (h >> 16u);
}
fn r1(c: vec2i, s: u32) -> f32 { return f32(hs(c, s) >> 8u) / 16777216.0; }
fn r4(c: vec2i, s: u32) -> vec4f {
  let a = hs(c, s); let b = pcg(a);
  return vec4f(f32(a & 0xffffu), f32(a >> 16u), f32(b & 0xffffu), f32(b >> 16u)) / 65535.0;
}
fn vn2(p: vec2f, s: u32) -> f32 { let i = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(r1(i, s), r1(i + vec2i(1, 0), s), u.x), mix(r1(i + vec2i(0, 1), s), r1(i + vec2i(1, 1), s), u.x), u.y);
  }
fn fb2(p0: vec2f, s: u32, n: i32) -> f32 { var p = p0; var a = 0.5; var v = 0.0; var t = 0.0;
  for (var i = 0; i < 6; i++) {
    if (i >= n) { break; } v += a * vn2(p, s + u32(i)); t += a; p = mat2x2f(1.6, 1.2, -1.2, 1.6) * p + 11.7; a *= 0.5;
  }
  return v / t;
  }
fn rot(v: vec2f, a: f32) -> vec2f {
  let c = cos(a); let s = sin(a); return vec2f(c * v.x - s * v.y, s * v.x + c * v.y);
}

fn line(d: f32, w: f32, t: f32) -> f32 {
  let e = max(w, t * 0.7); return (1.0 - smoothstep(e - t * 0.6, e + t * 0.6, abs(d))) * min(1.0, w / e);
}
fn edge(d: f32, t: f32) -> f32 { return smoothstep(-t * 0.7, t * 0.7, d); }

var<private> g_id: vec4f; var<private> g_cc: vec2i;
fn cells(p: vec2f, s: u32, jit: f32) -> vec4f {
  let i = vec2i(floor(p)); let f = fract(p); var d1 = 9.0; var d2 = 9.0; var b = vec2f(0); var b2 = vec2f(0);
  for (var k = 0; k < 9; k++) {
    let o = vec2i(k % 3 - 1, k / 3 - 1); let r = r4(i + o, s); let c = vec2f(o) + 0.5 + (r.xy - 0.5) * jit - f;
    let d = dot(c, c);
    if (d < d1) { d2 = d1; b2 = b; d1 = d; b = c; g_id = r; g_cc = i + o; } else if (d < d2) { d2 = d; b2 = c; } }
  let n = normalize(b2 - b + vec2f(1e-5, 0));
  return vec4f(dot(0.5 * (b + b2), n), sqrt(d1), -b);
}

fn dots(p: vec2f, s: u32, jit: f32) -> vec2f {
  let i = vec2i(floor(p)); let f = fract(p); var d1 = 9.0; var b = vec2f(0);
  for (var k = 0; k < 9; k++) {
    let o = vec2i(k % 3 - 1, k / 3 - 1); let r = r4(i + o, s); let c = vec2f(o) + 0.5 + (r.xy - 0.5) * jit - f;
    let d = dot(c, c);
    if (d < d1) { d1 = d; b = c; g_id = r; g_cc = i + o; } }
  return -b;
}
`;
const OWN = `fn lapShape(q: vec2f, sq: f32) -> f32 {
  let x = (q.x - 0.25) / 1.25;
  let y = q.y / (1.15 - 0.35 * sat(x) * (1.0 - sq));
  let a = max(abs(vec2f(x, y)), vec2f(1e-4));
  let r = length(a); let a4 = a * a * a * a;
  return mix(r, sqrt(sqrt(a4.x + a4.y)), 0.25 + 0.6 * sq);
}
fn bodyFrame(p: vec3f, part: f32) -> vec2f {
  let ax = abs(p.x);
  if (part > 0.75) { return vec2f(ax + 0.2 * p.z, p.z + p.y); }
  if (part > 0.25) { return vec2f(-p.y + 0.25 * p.z, p.z + ax); }
  return vec2f(p.z + 0.3 * p.y, p.y + 0.6 * ax);
}
${TRUNK}

fn segAt(p: vec3f, a: vec3f, b: vec3f, top: vec3f, o: f32, g: f32) -> vec4f {
  let ab = b - a; let L = length(ab); let ax = ab / L; let u = dot(p - a, ax);
  let r = p - a - ax * u; let t = normalize(top - ax * dot(top, ax)); let sd = cross(ax, t);
  let an = atan2(dot(r, sd), dot(r, t));
  return vec4f(o + u, abs(an) / PI, g, an * g);
}
fn onBody(p: vec3f, part: f32) -> vec4f {
  let m = vec3f(abs(p.x), p.y, p.z);
  if (part > 0.75) {
    let a = vec3f(1.3, 0.85, -1.9); let b = vec3f(3.85, 0.9, -0.85); let c = vec3f(7.2, 0.85, -3.35);
    if (m.x < 3.85) { return segAt(m, a, b, vec3f(0, 1, -0.2), 0.0, 0.6); }
    return segAt(m, b, c, vec3f(0, 1, -0.2), 2.76, 0.55);
  }
  if (part > 0.25) {
    let a = vec3f(1.3, -0.2, 1.9); let b = vec3f(1.7, -2.4, 1.5); let c = vec3f(1.8, -4.0, 2.2);
    if (m.y > -2.4) { return segAt(m, a, b, vec3f(1, 0, -0.5), 0.0, 0.75); }
    return segAt(m, b, c, vec3f(0.8, 0, -0.8), 2.27, 0.55);
  }
  let P = trunkAt(p.z);
  let an = atan2(abs(p.x) / P.z, (p.y - P.x) / P.y);
  let g = 0.5 * (P.y + P.z);
  return vec4f(p.z, an / PI, g, an * g);
}

fn foldAt(p: vec3f, part: f32) -> vec2f {
  let sd = select(0.0, 31.0, p.x < 0.0); let F = bodyFrame(p, part);
  let pitch = 0.75;
  let w = F.x / pitch + 0.45 * sin(F.x * 1.7 + sd) + 1.3 * vn(vec3f(F.y * 0.5, F.x * 0.5, sd + 3.0)) + 0.8 * vn2(vec2f(F.x * 0.8, sd), 312u) + 0.15 * vn(vec3f(F.y * 1.6, F.x, sd + 8.0));
  let i = floor(w + 0.5);
  let grp = smoothstep(0.25, 0.55, vn2(vec2f(F.x * 0.45, F.y * 0.4 + sd), 314u));
  let on = smoothstep(0.42, 0.65, vn2(vec2f(F.y * 0.8, i * 5.3 + sd), 311u)) * (0.5 + 0.5 * r1(vec2i(i32(i), 3), 313u)) * (0.4 + 0.6 * grp);
  return vec2f(w, on);
}

fn markAt(B: vec4f, part: f32, side: f32, band: f32, jit: f32, soft: f32) -> vec2f {
  let limb = step(0.25, part);

  let tz = max(B.x - 3.0, 0.0);
  let pitch = mix(2.3 / (1.0 + 0.07 * tz), 1.5, limb);
  let along = mix((B.x + 8.0) / 2.3 + tz * tz * 0.0152, B.x / 1.5, limb);
  let sc = max(pitch / 2.2, 0.6);
  let q = vec2f(along * 2.2, B.w / sc);
  let warp = (fb2(q * vec2f(0.45, 0.55) + side, 401u, 2) - 0.5) * 2.0;
  let ph = along + 0.4 * (vn2(vec2f(along * 0.6, 3.0 + part * 7.0), 402u) - 0.5) - B.y * mix(0.4, 0.25, limb) + warp * 0.22;
  var d = -9.0; var str = 1.0;
  for (var k = -1; k <= 1; k++) {
    let i = floor(ph) + f32(k);
    let r = r4(vec2i(i32(i), i32(part * 4.0)), 403u); let r2 = r4(vec2i(i32(i), i32(part * 4.0) + 1), 405u);
    let c = i + 0.5 + (r.x - 0.5) * 0.4;
    let reach = mix(0.72 + 0.22 * r.y, 0.9, limb);
    let down = sat(B.y / reach);

    let wid = (0.25 + 0.14 * r.z) * (1.0 - 0.45 * down * down);
    let fork = step(0.6, r2.x) * smoothstep(0.5, 1.0, down) * 0.13;
    let x = abs(ph - c - (r2.y - 0.5) * 0.4 * down);
    var di = (wid - abs(x - fork)) * pitch;
    di = min(di, (reach - B.y) * B.z * 2.5);
    if (di > d) { d = di; str = 0.85 + 0.15 * r.w; }
  }
  let low = smoothstep(0.5, 0.9, B.y);

  let brk = fb2(q * 1.4 + side * 3.0, 404u, 2) - 0.5;
  d += ((band - 0.5) * 0.2 + brk * (0.35 + 0.8 * low)) * sc + jit * sc;
  let e = 0.025 + soft;

  let fade = 1.0 - 0.6 * smoothstep(0.45, 0.95, B.y);
  let dark = smoothstep(-e, e, d) * str * fade;
  let pale = smoothstep(-0.6 * sc - e, -0.1 * sc, d) * (1.0 - smoothstep(-e, e, d)) * fade * (1.0 - 0.5 * low);
  return vec2f(dark, pale);
}

fn headMark(p: vec3f, jit: f32, soft: f32) -> f32 {
  let m = vec3f(abs(p.x), p.y, p.z);
  let P = trunkAt(p.z);
  let v = sat((P.x + P.y - p.y) / (2.0 * P.y));
  let side = select(0.0, 11.0, p.x < 0.0);
  let q = vec2f(p.z, p.y - m.x * 0.6);
  let warp = (fb2(q * 1.4 + side, 431u, 2) - 0.5) * 1.6;

  let ph = (p.z + 11.5) / 1.15 - v * 0.6 + warp * 0.35;
  var d = -9.0;
  for (var k = -1; k <= 1; k++) {
    let i = floor(ph) + f32(k); let r = r4(vec2i(i32(i), 21), 432u);
    let reach = 0.55 + 0.4 * r.z; let down = sat(v / reach);
    var di = ((0.22 + 0.16 * r.x) * (1.0 - 0.5 * down * down) - abs(ph - i - 0.5 + (r.y - 0.5) * 0.35 - (r.w - 0.5) * 0.4 * down)) * 1.15;
    d = max(d, min(di, (reach - v) * 1.5));
  }
  d += (fb2(q * 3.5 + side, 433u, 2) - 0.5) * 0.2 + jit * 0.6;
  let e = 0.02 + soft;
  let dark = smoothstep(-e, e, d); let pale = smoothstep(-0.35 - e, -0.05, d) * (1.0 - dark);

  let eye = smoothstep(0.25, 0.5, length((m - vec3f(0.56, 1.22, -8.35)) * vec3f(0.7, 1.3, 1.0)));
  let lip = smoothstep(0.08, 0.28, abs(p.y - (0.62 - 0.1 * sat((-8.1 - p.z) / 2.6))));
  let lipK = mix(1.0, lip, smoothstep(-7.9, -8.3, p.z));
  let nose = smoothstep(-10.1, -9.4, p.z);
  let k = eye * lipK * nose * (1.0 - 0.5 * smoothstep(0.45, 1.0, v));
  return (0.45 * pale - 0.5 * dark + 0.06) * k;
}

fn platesAt(B: vec4f, part: f32, t: f32) -> vec4f {
  let limb = step(0.25, part);
  let tz = max(B.x - 3.0, 0.0);
  let len = mix(0.5 / (1.0 + 0.1 * tz), 0.42, limb);
  let along = mix((B.x + 8.0) / 0.5 + tz * tz * 0.1, B.x / 0.42, limb);
  //
  let wid = len * 0.72;
  let ang = select(B.y, B.w / B.z / PI, limb > 0.5) * PI;
  let arc = ang * mix(clamp(B.z, 0.5, 1.3), B.z, limb);
  let y = (arc - mix(0.28 * clamp(B.z, 0.5, 1.3), -0.5 * wid, limb)) / wid;
  let row = floor(y); let fy = y - row - 0.5;
  let rr_ = select(row, abs(row), limb > 0.5);
  let rows = mix(3.0, 2.0, limb);
  let rowsN = select(rows, 4.0, limb < 0.5 && B.x < 3.0);
  if (rr_ < 0.0 || rr_ >= rowsN) { return vec4f(0); }
  let x = along + row * 0.5; let i = floor(x); let fx = x - i - 0.5;
  let r = r4(vec2i(i32(i), i32(row) + i32(part * 8.0)), 420u);
  let keep = smoothstep(0.2, 0.4, vn2(vec2f(B.x * 0.6, row * 0.7 + part * 9.0), 421u) + 0.3 - 0.12 * rr_);
  let sz = (1.05 - 0.12 * rr_) * (0.9 + 0.12 * r.y);
  //
  let qx = (fx + (r.z - 0.5) * 0.08) / (0.48 * sz);
  let qy = (fy + (r.w - 0.5) * 0.08) / (0.38 * sz * (1.0 - 0.6 * sat(qx)));
  let aq = max(abs(vec2f(qx, qy)), vec2f(1e-4));
  let d = mix(length(aq), aq.x * 0.75 + aq.y * 0.75, 0.45) + 0.12 * (vn2(vec2f(qx, qy) * 2.5 + r.xy * 20.0, 422u) - 0.5);
  let aa = max(t / (wid * 0.4), 0.06);
  let cov = (1.0 - smoothstep(1.0 - aa, 1.0 + aa, d)) * keep;
  let keel = 1.0 - sat(abs(qy) * 1.5);
  //
  let ring = sin(d * 22.0 + r.x * 6.0) * vis(0.03, t) * (1.0 - keel);
  let hgt = cov * (0.35 + 0.25 * qx + 0.55 * keel * keel + 0.05 * ring) * smoothstep(1.05, 0.8, d);
  let halo = (1.0 - smoothstep(0.9, 1.25 + aa, d)) * keep * (1.0 - cov) * (0.3 + 0.7 * sat(qx + 0.3));
  return vec4f(hgt, cov, r.x, halo);
}
`;
const OWN_FM = `let tailF = smoothstep(1.0, 3.0, p.z) * (1.0 - smoothstep(9.0, 13.0, p.z)) * trunk;
  let flankF = smoothstep(-4.0, -2.5, p.z) * (1.0 - smoothstep(1.0, 2.5, p.z)) * trunk * smoothstep(1.2, 0.2, p.y);
  let neckF = smoothstep(-2.0, -3.5, p.z) * trunk;
  let fm = sat(max(max(foldM * 1.4, mix(0.4, 0.4, farv)), max(max(0.2 * tailF, 0.75 * flankF), neckF))) * (1.0 - 0.35 * armr) * (1.0 - 0.85 * belly);`;
const OWN_PV = `let pv = vis(0.2, t) * (1.0 - belly) * (1.0 - 0.6 * scar) * select(1.0, smoothstep(7.4, 6.8, abs(p.x)), body > 0.75) * select(1.0, smoothstep(-3.9, -3.4, p.y) * smoothstep(-0.2, -0.8, p.y), body > 0.25 && body < 0.75);`;
export const PROF = 72,
  PROF_Z = -11,
  PROF_L = 27;

function plateFrame(own) {
  const m = /fn platesAt\(B: vec4f, part: f32, t: f32\) -> vec4f \{[^]*?\n\}/.exec(own);
  const cut = m && m[0].indexOf('let aa =');
  if (
    m &&
    cut > 0 &&
    /let qx =/.test(m[0]) &&
    /let qy =/.test(m[0]) &&
    /let d =/.test(m[0]) &&
    /let keep =/.test(m[0])
  ) {
    let b = m[0]
      .slice(0, cut)
      .replace('fn platesAt(', 'fn plateFrame(')
      .replace(/return vec4f\(0\);/g, 'return vec4f(0, 0, 9, 0);');
    let keep = 'keep';
    if (/let rowsN = [^;]*;/.test(b) && /let keep = /.test(b)) {
      b = b.replace(
        /let rowsN = ([^;]*);/,
        'let tailR = select(0.0, smoothstep(1.5, 3.0, B.x), part < 0.25); let rowsN = select($1, 6.0, tailR > 0.5);',
      );
      keep = 'max(keep, tailR)';
    }
    return b + `return vec4f(qx, qy, d, ${keep});\n}\n`;
  }
  return `fn plateFrame(B: vec4f, part: f32, t: f32) -> vec4f { let P = platesAt(B, part, t); let c = max(P.x / max(P.y, 0.05), 0.0); return vec4f(0.3, 1.0 - sat((c - 0.4) / 0.7), 1.0 - 0.5 * P.y, P.y); }\n`;
}
const wrap = (common, own, fm, pv) =>
  common +
  '\n' +
  own +
  '\n' +
  plateFrame(own) +
  `
fn foldMask(p: vec3f, body: f32, foldM: f32, armr: f32, belly: f32, t: f32) -> f32 { let trunk = 1.0 - step(0.25, body); let farv = 0.5; ${fm} return fm; }
fn plateMask(p: vec3f, body: f32, belly: f32, t: f32) -> f32 { let scar = 0.0; ${pv} return pv; }
`;
export const SHARED = wrap(COMMON, OWN, OWN_FM, OWN_PV);

export function adopt(code) {
  try {
    const a = code.indexOf('fn vis('),
      b = code.search(/@in ro h_map/);
    const s = code.indexOf('fn bodyFrame'),
      e = code.indexOf('fn detail(');
    const lap = /fn lapShape\(q: vec2f, sq: f32\) -> f32 \{[^]*?\n\}/.exec(code);
    const fm = /let tailF[^]*?let fm = [^;]*;/.exec(code),
      pv = /let pv = [^;]*;/.exec(code);
    if (a < 0 || b < a || s < 0 || e < s || !lap || !fm || !pv) return null;
    const tr = /fn trunkAt\(z: f32\) -> vec3f \{[^]*?\n\}/;
    const own = code.slice(s, e).replace(tr, () => TRUNK);
    if (
      !/fn foldAt\(p: vec3f, part: f32\) -> vec2f/.test(own) ||
      !/fn onBody\(p: vec3f, part: f32\) -> vec4f/.test(own) ||
      !/fn platesAt\(B: vec4f, part: f32, t: f32\) -> vec4f/.test(own)
    )
      return null;
    if (!own.includes(TRUNK) || own.split('h_ch').length !== TRUNK.split('h_ch').length) return null;
    const known = new Set([
      'p',
      'body',
      'foldM',
      'armr',
      'belly',
      't',
      'trunk',
      'farv',
      'scar',
      'tailF',
      'fm',
      'pv',
      'let',
      'var',
      'max',
      'min',
      'mix',
      'sat',
      'sat3',
      'smoothstep',
      'step',
      'select',
      'clamp',
      'abs',
      'vis',
      'foldAt',
      'bodyFrame',
      'onBody',
      'f32',
      'vec2f',
      'vec3f',
      'vec4f',
      'pow',
      'sqrt',
      'exp',
      'length',
      'fract',
      'floor',
      'sin',
      'cos',
      'vn',
      'vn2',
      'r1',
      'r4',
      'vec2i',
      'i32',
      'u32',
      'sign',
      'dot',
    ]);
    for (const m of (fm[0] + pv[0]).matchAll(/let (\w+)/g)) known.add(m[1]);
    for (const m of (fm[0] + ' ' + pv[0])
      .replace(/\/\/[^\n]*/g, '')
      .replace(/\.\w+/g, '')
      .replace(/\d[\w.]*/g, '')
      .matchAll(/[A-Za-z_]\w*/g))
      if (!known.has(m[0])) return null;
    if (/\bh_(map|bin|sc|D)\b|\bg_/.test(own)) return null;
    return wrap(code.slice(a, b), lap[0] + '\n' + own, fm[0], pv[0]);
  } catch {
    return null;
  }
}
