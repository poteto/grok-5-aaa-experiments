import { MODEL } from './model.js';

export const EXPAND = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d_array<f32>;
@group(0) @binding(1) var oa: texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(2) var ob: texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(3) var oe: texture_storage_2d_array<rgba8unorm, write>;
const NS = 3;
fn ld(p: vec2i, l: i32) -> f32 { return textureLoad(src, vec2i((p.x + 1024) & 1023, clamp(p.y, 0, 1023)), l, 0).r; }
fn H(p: vec2i, l: i32) -> f32 { return ld(p, l) * 0.009; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy); let s = i32(id.z); let b = s * 5;
  if (s >= NS) {
    let m = NS * 5 + 1;
    if (s == NS) { textureStore(oe, p, 0, vec4f(ld(p, m), ld(p, m + 1), ld(p, m + 2), ld(p, m + 3))); return; }
    let hl2 = m + 5;
    let up = textureLoad(src, vec2i(p.x, (p.y + 1023) & 1023), hl2, 0).r;
    let dn = textureLoad(src, vec2i(p.x, (p.y + 1) & 1023), hl2, 0).r;
    let sx = ld(p + vec2i(1, 0), hl2) - ld(p - vec2i(1, 0), hl2);
    textureStore(oe, p, 1, vec4f(ld(p, m + 4), clamp(-(dn - up) * 2.0, -1.0, 1.0) * 0.5 + 0.5, ld(p, m + 6), clamp(-sx * 2.0, -1.0, 1.0) * 0.5 + 0.5));
    return;
  }
  let band = min(i32((f32(p.y) + 0.5) / 204.8), 4);
  let y0 = i32(ceil(f32(band) * 204.8 - 0.5)); let y1 = i32(ceil(f32(band + 1) * 204.8 - 0.5)) - 1;
  let hl = b + 3;
  let h = H(p, hl);
  let du = 2.048 / 1024.0; let dv = 1.024 / 1024.0;
  let gx = (H(p + vec2i(1, 0), hl) - H(p - vec2i(1, 0), hl)) / (2.0 * du);
  let gy = (H(vec2i(p.x, min(p.y + 1, y1)), hl) - H(vec2i(p.x, max(p.y - 1, y0)), hl)) / (2.0 * dv);
  var hp = 0.0; var hn = 0.0;
  for (var i = 1; i <= 8; i++) {
    let k = i + (i * i) / 6; let d = f32(k) * dv;
    hp = max(hp, (H(vec2i(p.x, min(p.y + k, y1)), hl) - h) / d);
    hn = max(hn, (H(vec2i(p.x, max(p.y - k, y0)), hl) - h) / d);
  }
  textureStore(oa, p, s, vec4f(ld(p, b), ld(p, b + 1), ld(p, b + 2), ld(p, b + 4)));
  textureStore(ob, p, s, vec4f(clamp(vec2f(-gx, -gy) * 0.5, vec2f(-1.0), vec2f(1.0)) * 0.5 + 0.5, clamp(vec2f(hp, hn) * 0.5, vec2f(0.0), vec2f(1.0))));
  let cl = NS * 5; let q = p + vec2i(s * 331, 0);
  let c = ld(q, cl);
  let cy = ld(q + vec2i(0, 1), cl) - ld(q - vec2i(0, 1), cl);
  let fx = ld(p + vec2i(2, 0), b + 2) - ld(p - vec2i(2, 0), b + 2);
  let fy = ld(vec2i(p.x, min(p.y + 2, y1)), b + 2) - ld(vec2i(p.x, max(p.y - 2, y0)), b + 2);
  textureStore(ob, p, s + NS, vec4f(c, clamp(cy * 1.5, -1.0, 1.0) * 0.5 + 0.5, clamp(vec2f(fx, fy) * 2.0, vec2f(-1.0), vec2f(1.0)) * 0.5 + 0.5));
}`;

export const COMPOSE =
  MODEL +
  /* wgsl */ `
@group(0) @binding(0) var<storage, read> D: array<vec4f>;
@group(0) @binding(1) var<storage, read> tiles: array<vec4u>;
@group(0) @binding(2) var M: texture_2d<f32>;
@group(0) @binding(3) var S: sampler;
@group(0) @binding(4) var dst: texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(5) var<storage, read_write> acc: array<atomic<u32>>;

const GX = 6u; const GY = 6u;
fn hu(x: u32) -> u32 {
  var v = x; v ^= v >> 16u; v *= 0x7feb352du; v ^= v >> 15u; v *= 0x846ca68bu; v ^= v >> 16u; return v;
}
fn h2(a: i32, b: i32, s: u32) -> f32 {
  return f32(hu(hu(bitcast<u32>(a) * 0x9E3779B1u + s * 7919u) ^ (bitcast<u32>(b) * 0x85EBCA77u)) >> 8u) / 16777216.0;
}
fn n1(x: f32, s: u32) -> f32 {
  let i = i32(floor(x)); let f = fract(x); let u = f * f * (3.0 - 2.0 * f); return mix(h2(i, 0, s), h2(i + 1, 0, s), u);
}
fn n2(p: vec2f, s: u32) -> f32 { let i = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i.x, i.y, s), h2(i.x + 1, i.y, s), u.x), mix(h2(i.x, i.y + 1, s), h2(i.x + 1, i.y + 1, s), u.x), u.y);
}
fn ss(a: f32, b: f32, x: f32) -> f32 { return smoothstep(a, b, x); }
fn mk(q: vec2f, l: f32) -> vec4f { return textureSampleLevel(M, S, q, l); }

fn jx(jb: u32, k: i32, y: f32, pitch: f32, amt: f32) -> vec2f {
  let A = D[jb + u32(k) * 2u]; let B = D[jb + u32(k) * 2u + 1u];
  let yy = clamp(y, 0.0, 3.5) - 1.2;
  return vec2f(f32(k) * pitch + amt * pitch * (A.x + A.y * yy + A.w * sin(y * (1.3 + 1.4 * A.z) + A.z * 40.0)), B.x * (1.0 + amt * (B.y + B.z * yy)));
}

@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_id) li: vec3u) {
  let t = tiles[wg.x + wg.y * 4096u];
  if (t.w == 0u) { return; }
  let fb = t.z * 10u;
  let R0 = D[fb]; let R1 = D[fb + 1u]; let R2 = D[fb + 2u]; let R3 = D[fb + 3u]; let R4 = D[fb + 4u];
  let R5 = D[fb + 5u]; let R6 = D[fb + 6u]; let R7 = D[fb + 7u]; let R8 = D[fb + 8u];
  let loc = vec2i(t.xy + li.xy);
  if (f32(loc.x) >= R0.z || f32(loc.y) >= R0.w) { return; }
  let pad = 8.0;
  let q = clamp((vec2f(loc) + 0.5 - pad) / R1.zw, vec2f(0.0), R1.xy);
  let x = q.x; let y = q.y;
  let pitch = R2.x; let bw = R2.y; let amt = R2.z; let sty = i32(R2.w);
  let jb = u32(R3.x); let bb = u32(R3.y); let nb = i32(R3.z); let sd = u32(R3.w);
  var k = clamp(i32(floor(x / pitch)), 0, nb - 1);
  var A = jx(jb, k, y, pitch, amt); var B = jx(jb, k + 1, y, pitch, amt);
  if (x < A.x && k > 0) { k -= 1; B = A; A = jx(jb, k, y, pitch, amt); } else if (x >= B.x && k < nb - 1) { k += 1; A = B; B = jx(jb, k + 1, y, pitch, amt); }
  var id = k; var u = (x - A.x) / max(B.x - A.x, 0.01) * 2.0 - 1.0; var cover = 0.0;
  if (sty != 2) {
    if (k > 0 && x - A.x < A.y) { id = nb + k; u = (x - A.x) / A.y; cover = 1.0; }
    else if (k + 1 < nb && B.x - x < B.y) { id = nb + k + 1; u = (x - B.x) / B.y; cover = 1.0; }
    else {
      let a = A.x + select(0.0, A.y, k > 0); let b = B.x - select(0.0, B.y, k + 1 < nb);
      u = (x - a) / max(b - a, 0.01) * 2.0 - 1.0;
    }
  }
  let mb = bb + u32(id) * 4u;
  let m0 = D[mb]; var m1 = D[mb + 1u]; let m2 = D[mb + 2u]; let m3 = D[mb + 3u];
  let foot = m0.x; let top = m0.y; var fresh = m3.x; var rr = m0.w; var up = y - foot; var below = top - y;
  var jointD = 9.0; var jointU = 9.0;
  if (m0.z > -0.5) {
    if (y < m0.z) {
      m1 = m2; fresh = m3.y; rr = fract(rr * 7.31 + 0.37); jointD = m0.z - y;
    } else { jointU = y - m0.z; }
  }
  var overJ = 0.0;
  if (R7.y > 0.0) { if (y > R7.y) { up = y - R7.y - 0.05; overJ = 1.0; } else { jointD = min(jointD, R7.y - y); } }
  let sev = R4.z; let facing = R4.w; let eave = R5.x; let humble = R5.y; let cls = R5.z; let kind = R5.w;
  let off = vec2f(f32(sd % 251u) * 0.137, f32(sd % 113u) * 0.291);
  let bo = vec2f(rr * 3.7, rr * 9.1);

  let xc = mix(x, x - u * pitch * 0.5 * (1.0 - cover * 0.6), 0.8);
  let zm = mk(vec2f(xc / 6.0, -y / 12.0) + off, 1.0);
  let zm2 = mk(vec2f(xc / 3.1, -y / 7.0) + off.yx, 1.0);
  let run = mk(vec2f(x / 4.0, -y / 4.0) + off * 1.7, 1.0);
  let runB = mk(vec2f(x / 2.6, -y / 3.2) + bo, 1.0);
  let tong = mk(vec2f(x / 3.0, y / 3.0) + bo.yx, 1.0);
  let zone = clamp((zm.z - 0.5) * 1.8 + (zm2.z - 0.5) * 1.4, -1.0, 1.0);

  let shL = 0.25 + eave * 1.8;
  let shJ = (runB.x - 0.5) * 0.2 + (tong.y - 0.5) * 0.2 + (rr - 0.5) * 0.25;
  let open = ss(shL * 0.35, shL * 1.25, below + shJ * (0.5 + eave));
  let strength = 0.45 + 0.75 * sev;

  let keepK = mix(0.8, 1.0, humble);
  var f = (open - 0.8) * 1.0 + (zone * 0.5 + m1.y * 1.0 + (runB.x - 0.5) * 0.15) * strength * keepK;
  let wash = n1(y * 0.6 + rr * 50.0, sd + u32(id)) - 0.5;
  f += wash * 0.4 * strength;

  let runL = mk(vec2f(x / 3.0, -y / 8.0) + bo, 1.0);
  let vk = select(1.0, 1.25, sty == 2);
  var v = 1.0 + (m1.x * (0.8 + 0.5 * sev) + wash * 0.24 * strength) * vk + (runL.y - 0.5) * 0.08 * strength + (runL.x - 0.5) * 0.04 * strength;

  let gap = R7.x;
  let near = 1.0 - ss(0.2, 1.2, gap);
  let dh = min((0.25 + 0.85 * sev) * m1.w * (0.7 + 0.4 * near) * (1.1 - 0.25 * facing), min(0.45 * (top - foot) + 0.2, 1.25)) * mix(1.0, 0.55, overJ) * mix(1.0, 0.8, cls);
  let tongL = mk(vec2f(x / 2.2, y / 6.0) + bo.yx, 1.0);
  let front = dh * (0.75 + 0.6 * tongL.y) * (1.0 + 0.15 * u * u);
  var d = (1.0 - ss(front * 0.2, front * 1.1 + 0.03, up)) * (0.3 + 0.6 * sev) * mix(1.0, 0.75, overJ) * (0.85 + 0.25 * runL.y) * mix(0.75, 1.0, humble) * mix(1.0, 0.7, cls);
  d = max(d, (1.0 - ss(0.0, 0.12 + 0.1 * rr, up)) * 0.7);
  d = max(d, (1.0 - ss(0.0, 0.5 + 0.4 * sev, up)) * ss(0.3, 0.7, run.w) * 0.5 * sev * near);
  d = max(d, (1.0 - ss(0.0, 0.08 + 0.12 * tong.y, jointU)) * 0.6);
  d = max(d, (1.0 - ss(0.0, 0.1 + 0.5 * runB.x, jointD)) * 0.35 * sev);

  let wk = R7.w;
  var w = wk * mix(m1.z, 0.8 + (m1.z - 0.8) * 0.6, cls) * (0.25 + 1.0 * open) * clamp(0.8 + zone * mix(0.7, 0.5, cls), 0.3, 1.7);
  w *= 0.75 + 0.5 * ss(0.25, 0.75, runL.x);
  let endw = (1.0 - ss(0.0, 0.10 + 0.35 * tong.y * sev, min(up, jointU))) ;
  w += endw * (0.05 + 0.22 * sev) * (0.5 + 0.8 * min(m1.z, 1.5)) * (1.0 - fresh);
  w *= mix(1.0, 1.25 - 0.6 * u * u, 0.4 + 0.6 * cls);
  let cd = min(x, R1.x - x);
  w += (1.0 - ss(0.0, 0.5, cd + (tong.y - 0.5) * 0.2)) * 0.12 * sev * (1.0 - fresh);
  f += (1.0 - ss(0.0, 0.8, cd)) * 0.3;

  var inside = 0.0;
  let ob = u32(R4.x); let no = u32(R4.y);
  for (var i = 0u; i < no; i++) {
    let o = D[ob + i * 2u]; let o2 = D[ob + i * 2u + 1u];
    if (o2.x > 1.5) {
      let dd = o.y - y; let L = o.w;
      if (dd > 0.0 && dd < L * 1.3) {
        let wd = o.z * (1.0 + dd * 0.8);
        let e = abs(x - o.x) / wd;
        let len = L * (0.4 + 0.9 * runB.x);
        let s = (1.0 - ss(0.3, 1.3, e)) * (1.0 - ss(len * 0.2, len, dd)) * o2.w;
        d = max(d, s * (0.25 + 0.3 * run.x));
        w += s * 0.15 * sev;
      }
      continue;
    }
    let cw = o2.y;
    let dx = max(o.x - x, x - o.z);
    if (dx > 1.0) { continue; }
    let dy = max(o.y - y, y - o.w);
    if (dx < 0.0 && dy < 0.0) { inside = 1.0; }
    if (o2.x < 0.5) {
      let dd = o.y - 0.06 - y;
      if (dd > -0.02 && dx < cw + 0.15) {
        let ends = 1.0 - ss(0.0, 0.16, abs(dx - cw * 0.5));
        let colm = run.x * 0.6 + runB.x * 0.4;
        let L = (0.25 + 1.3 * colm * colm + 0.7 * ends) * (0.6 + 0.8 * sev) * (0.6 + 0.8 * o2.z);
        let s = (1.0 - ss(cw - 0.03, cw + 0.1, dx)) * (1.0 - ss(L * 0.15, L, dd));
        d = max(d, s * (0.25 + 0.55 * ends + 0.3 * colm) * (0.5 + 0.6 * sev));
        w += s * (0.05 + 0.25 * sev) * (0.5 + ends) * (1.0 - fresh);
        f += s * 0.25;
      }
      let du = y - o.w - cw;
      if (du > 0.0 && dx < cw) {
        let s = (1.0 - ss(0.0, 0.15 + 0.3 * tong.y, du)) * (1.0 - ss(cw * 0.5, cw, dx));
        d = max(d, s * 0.35 * (0.5 + sev)); w += s * 0.2 * sev * (1.0 - fresh);
      }
    } else {
      let hy = y - o.y;
      let s = (1.0 - ss(0.0, 0.45, dx)) * ss(0.5, 0.9, hy) * (1.0 - ss(1.3, 1.7, hy));
      d = max(d, s * 0.3 * (0.5 + runB.x)); w += s * 0.2 * (0.5 + sev) * (1.0 - fresh);
      let s2 = (1.0 - ss(0.0, 0.5, dx)) * (1.0 - ss(0.0, 0.6, hy));
      d = max(d, s2 * 0.3);
    }
    let e = max(dx, dy) - cw;
    d = max(d, (1.0 - ss(0.0, 0.06, e)) * 0.2 * sev);
  }
  if (kind > 1.5 && kind < 2.5) { w *= 0.6; }
  w = clamp(w * (1.0 - 0.8 * fresh), 0.0, 0.85);
  d = clamp(d, 0.0, 1.0);
  var o = vec4f(clamp(f, -1.0, 1.0) * 0.5 + 0.5, d, w, clamp(v, 0.3, 1.9) * 0.5);
  let W = R8.y; var tint = 0.0; var hue = 0.0; let o0 = o;
  if (W > 0.0) {
    let R9 = D[fb + 9u];
    let eb = u32(R8.z) + u32(id) * 5u;
    let e0 = D[eb]; let e1 = D[eb + 1u]; let e2 = D[eb + 2u]; let e3 = D[eb + 3u]; let e4 = D[eb + 4u];
    let A1 = min(W, 1.2); let con = R9.z * max(min(W, 1.6), 1.0);
    var ev = e0.x; var ef = e0.y; let ew = e0.z; let zn = e1.x; tint = e2.x;
    let tide = e0.w; let grey = e1.z;
    var jU = 9.0; var jD = 9.0;
    if (e3.w > -0.5) {
      if (y < e3.w) { jD = e3.w - y; if (e2.y != 0.0) { tint = e2.y; ev = e2.z; } else { ev += e2.z; ef += e4.x; } }
      else { jU = y - e3.w; }
    }
    let fx = select(0.0, 1.0, tint != 0.0); let keepF = 1.0 - fx; hue = select(e4.z, tint, tint != 0.0);
    let H = max(top - foot, 0.5);
    let bs = sd + u32(id) * 17u;
    let br = h2(id, 11, bs);

    let bwM = select(select(pitch - bw, pitch, sty == 2), bw, cover > 0.5);
    let nf = clamp(round(bwM / 0.03), 2.0, 7.0);
    let uu = clamp(u * 0.5 + 0.5, 0.0, 0.999);
    let cr = mk(vec2f(x / 3.0, -y / 9.0) + bo, 1.0);
    let fu = uu * nf + (n1(uu * 2.0 + br * 20.0, bs) - 0.5) * 1.2 + (cr.x - 0.5) * 0.5;
    let fi = i32(floor(fu)); let ff = abs(fract(fu) * 2.0 - 1.0) * 0.6;
    let g1 = 0.65 * pow(h2(fi, 1, bs), 1.6) + 0.35 * n1(uu * 2.5 + 3.0, bs) + 0.08;
    let g2 = 0.65 * pow(h2(fi, 2, bs), 1.6) + 0.35 * n1(uu * 2.5 + 9.0, bs) + 0.08;
    let g3 = 0.65 * pow(h2(fi, 3, bs), 1.6) + 0.35 * n1(uu * 2.5 + 17.0, bs) + 0.08;
    let g4 = 0.65 * pow(h2(fi, 4, bs), 1.6) + 0.35 * n1(uu * 2.5 + 23.0, bs) + 0.08;
    let slant = (br - 0.5) * 0.3 * u;
    let ce = 0.025;

    let shL2 = clamp(0.5 + eave * 1.3, 0.65, 1.2) * mix(1.0, 1.2, R9.y) * (1.0 + 0.4 * e1.w);
    let shE = min(shL2, H * 0.42) * (1.0 + (g1 - 0.5) * 0.2 + slant * 0.4);
    let open2 = ss(shE - 0.1, shE + 0.1, below + (cr.x - 0.5) * 0.12);
    let zr = e1.y * (1.0 + (g2 - 0.5) * 0.14 + slant * 0.5);
    let Z = zn * (1.0 - ss(zr - 0.15, zr + 0.15, y - foot));
    let sunK = 0.6 + 0.5 * facing;
    let lowF = 1.0 - ss(0.3, max(H * 0.8, 1.5), y - foot);
    var f2 = mix(-1.0, (0.2 + 0.35 * lowF) * sunK, open2);
    f2 += ef * mix(0.3, 1.0, open2) + Z * 0.6 * open2 + (cr.x - 0.5) * 0.15;
    var v2 = 1.0 + ev * mix(0.6, 1.0, open2) * con;
    v2 += (wash * 0.1 + (cr.y - 0.5) * 0.08) * (0.6 + 0.8 * Z) * keepF * con;
    v2 *= mix(1.0 - 0.08 * min(con, 1.2), 1.0, open2) * (1.0 + 0.06 * Z * open2 * con);
    if (fx > 0.0) {
      f2 = mix(-0.5, select(0.45, 0.0, tint > 0.0), open2) + (br - 0.5) * 0.15; v2 = 1.0 + ev + (cr.y - 0.5) * 0.04;
    }

    let td = tide * mix(1.0, 0.4, overJ);
    let heavy = e2.w;
    let fr2 = td * (1.0 + (g3 - 0.5) * (0.3 + 0.3 * heavy) + slant * 0.6) - ff * 0.04 * (0.5 + heavy);
    var d2 = (1.0 - ss(fr2 - ce, fr2 + ce, up)) * mix(0.4, 0.85, heavy) * (0.85 + 0.25 * cr.y);
    d2 = max(d2, (1.0 - ss(fr2 * 0.45 - ce, fr2 * 0.45 + ce, up)) * mix(0.55, 0.95, heavy));
    d2 = max(d2, (1.0 - ss(0.04, 0.08 + 0.12 * g4, jU)) * 0.35 * keepF);
    let dl = (0.05 + 0.35 * g2 * g2) * (0.4 + br);
    d2 = max(d2, (1.0 - ss(dl - ce, dl + ce, jD)) * 0.4 * keepF);
    d2 *= mix(1.0, con, 0.6);

    var w2 = 0.012 * A1 * open2 * sunK;
    let wr = e1.y * (0.6 + 0.4 * br) * (1.0 + (g4 - 0.5) * 0.25 + slant * 0.6) - ff * 0.03;
    let inW = (1.0 - ss(wr - 0.05, wr + 0.05, y - foot)) * zn;
    let stripW = 0.35 + 0.9 * ss(0.3, 0.6, g3 * 0.6 + cr.x * 0.4);
    w2 += inW * ew * (0.2 + 0.2 * A1) * sunK * stripW * (0.4 + 0.6 * open2) * con;
    d2 *= 1.0 - 0.6 * inW * ew;
    w2 = mix(w2, wk * (0.7 + 0.5 * Z + 0.8 * inW * ew + ef * 0.8) * (0.45 + 0.7 * open2) * (0.7 + 0.6 * cr.x), cls * 0.8);
    let ge = (0.08 + 0.3 * grey) * (1.0 + (g2 - 0.5) * 0.7) - ff * 0.04;
    let end2 = (1.0 - ss(ge - ce, ge + ce, up)) * step(0.01, grey);
    w2 = max(w2, end2 * 0.75);
    d2 *= 1.0 - 0.75 * end2;

    let xc2 = x - u * bwM * 0.5;
    for (var i = 0u; i < no; i++) {
      let q0 = D[ob + i * 2u]; let q2 = D[ob + i * 2u + 1u];
      if (q2.x > 1.5) { continue; }
      let cw = q2.y; let dx = max(q0.x - xc2, xc2 - q0.z);
      if (dx > 1.0) { continue; }
      if (q2.x < 0.5) {
        let dd = q0.y - y;
        if (dd > -0.05 && dx < cw) {
          let Lh = (0.1 + 0.25 * br) * (0.7 + 0.6 * g1) * (0.7 + 0.5 * A1);
          d2 = max(d2, (1.0 - ss(Lh - ce, Lh + ce, dd)) * 0.4);
        }
        let du = y - q0.w - cw;
        if (du > -0.05 && dx < cw) {
          let Lh = (0.08 + 0.25 * br) * (0.7 + 0.6 * g2);
          let s = 1.0 - ss(Lh - ce, Lh + ce, du);
          d2 = max(d2, s * 0.35); w2 = max(w2, s * 0.35 * step(0.5, br) * keepF);
        }
      } else {
        let hy = y - q0.y;
        let sideK = select(0.75, 1.0, (xc2 > q0.z) == (q2.z > 0.5));
        let nearD = (1.0 - ss(0.1, 0.5, dx - cw)) * sideK;
        let on2 = step(0.25, nearD + (br - 0.5) * 0.3);
        let ya = 0.75 + (g3 - 0.5) * 0.4 + (1.0 - nearD) * 0.3; let yb = 1.5 + (g4 - 0.5) * 0.4 - (1.0 - nearD) * 0.3;
        let s = ss(ya - ce, ya + ce, hy) * (1.0 - ss(yb - ce, yb + ce, hy)) * on2;
        w2 = max(w2, s * (0.45 + 0.3 * cr.x) * keepF);
        f2 += s * 0.4;
        let hf = (0.3 + 0.4 * br) * (0.7 + 0.6 * g1) * (0.5 + nearD);
        d2 = max(d2, (1.0 - ss(hf - ce, hf + ce, hy)) * 0.7 * step(dx, 0.7));
      }
    }
    if (e3.z > 0.0) {
      let dd = e3.x - y;
      if (dd > -0.05) {
        let lean = select(u, -u, br > 0.5);
        let Lr = e3.y * (0.95 + 0.25 * lean + (g1 - 0.5) * 0.5) - ff * 0.06;
        let s = (1.0 - ss(Lr - ce * 1.5, Lr + ce * 1.5, dd)) * e3.z;
        let core = 1.0 - ss(Lr * 0.55 - 0.1, Lr * 0.55 + 0.1, dd + (g4 - 0.5) * 0.3);
        let body = (0.75 + 0.25 * ss(-1.0, 0.5, lean)) * (0.8 + 0.35 * cr.x);
        d2 = max(d2, s * (0.75 + 0.25 * core) * body);
        v2 *= 1.0 - (0.1 + 0.15 * core) * s * body;
      }
    }
    if (kind > 1.5 && kind < 2.5) { w2 *= 0.6; }
    w2 = clamp(w2 * keepF, 0.0, 0.9);
    d2 = clamp(d2, 0.0, 1.0);
    let o2 = vec4f(clamp(f2 * con, -1.0, 1.0) * 0.5 + 0.5, d2, w2, clamp(v2, 0.3, 1.9) * 0.5);
    o = mix(o, o2, min(W, 1.0));
  }
  textureStore(dst, vec2i(R0.xy) + loc, i32(R8.x), o);
  if ((loc.x & 1) == 0 && (loc.y & 1) == 0 && f32(loc.x) >= pad && f32(loc.y) >= pad && inside < 0.5 && y > foot && y < top) {
    var c = wallsModel(R6.xyz, kind, cls, o0) / max(R6.xyz, vec3f(1e-3));
    if (W > 0.0) {
      let co = vec3u(clamp(c, vec3f(0.0), vec3f(8.0)) * 256.0);
      c = wallsModelW(R6.xyz, kind, cls, vec4f(o.x * 2.0 - 1.0, o.y, o.z, o.w * 2.0), W, hue) / max(R6.xyz, vec3f(1e-3));
      let cn = vec3u(clamp(c, vec3f(0.0), vec3f(8.0)) * 256.0);
      let gi = min(vec2u(q / R1.xy * vec2f(f32(GX), f32(GY))), vec2u(GX - 1u, GY - 1u));
      let g = u32(R8.w) + (t.z * GX * GY + gi.y * GX + gi.x) * 8u;
      atomicAdd(&acc[g], co.x); atomicAdd(&acc[g + 1u], co.y); atomicAdd(&acc[g + 2u], co.z);
      atomicAdd(&acc[g + 3u], 1u);
      atomicAdd(&acc[g + 4u], cn.x); atomicAdd(&acc[g + 5u], cn.y); atomicAdd(&acc[g + 6u], cn.z);
      if (y < R7.z) {
        let h = u32(D[fb + 9u].w) + t.z * 4u; atomicAdd(&acc[h], co.x); atomicAdd(&acc[h + 1u], co.y);
        atomicAdd(&acc[h + 2u], co.z);
      }
    }
    if (y < R7.z) {
      let a = t.z * 4u;
      let cc = vec3u(clamp(c, vec3f(0.0), vec3f(8.0)) * 256.0);
      atomicAdd(&acc[a], cc.x); atomicAdd(&acc[a + 1u], cc.y); atomicAdd(&acc[a + 2u], cc.z);
      atomicAdd(&acc[a + 3u], 1u);
    }
  }
}`;
