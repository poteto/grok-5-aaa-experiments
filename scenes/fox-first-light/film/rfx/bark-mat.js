const GAIN0 = [1.168, 1.196, 1.215],
  GAIN1 = [1.172, 1.201, 1.234],
  H0 = 0.201,
  H1 = 0.207,
  FADE1 = [1.062, 1.055, 1.049],
  FADEA = 1.026,
  FADE0 = [0.993, 0.987, 0.984],
  FADEX = [0.943, 0.941, 0.938];

export const SPEC = {
  on: true,
  texel: 0.00015,
  depth: 0.012,
  parts: [0, 1],
  normalStrength: 1.0,
  reach: 0.024,
  shadowReach: 0.006,
  hostKeep: [0.25, 0.4],
  hostLod: 6,
  hostKeepFar: [0.002, 0],
};

const v3 = (a) => `vec3f(${a.map((v) => v.toFixed(4)).join(', ')})`;

export const GEN = /* wgsl */ `
const BK_D = 12.0;
const BK_G0 = ${v3(GAIN0)}; const BK_G1 = ${v3(GAIN1)};
const BK_F0 = ${v3(FADE0)}; const BK_FX = ${v3(FADEX)}; const BK_F1 = ${v3(FADE1)}; const BK_FA = ${FADEA.toFixed(3)};
const BK_H0 = ${H0.toFixed(4)}; const BK_H1 = ${H1.toFixed(4)};

fn bk_u(x: u32) -> u32 { var h = x; h ^= h >> 16u; h *= 0x7feb352du; h ^= h >> 15u; h *= 0x846ca68bu; h ^= h >> 16u; return h; }
fn bk_c(c: vec2i, s: u32) -> u32 { return bk_u((bitcast<u32>(c.x) * 0x8da6b343u) ^ bk_u((bitcast<u32>(c.y) * 0xd8163841u) + s * 0x9e3779b9u)); }
fn bk_f(h: u32) -> f32 { return f32(h >> 8u) / 16777216.0; }
fn bk_r(c: vec2i, s: u32) -> f32 { return bk_f(bk_c(c, s)); }
fn bk_r4(c: vec2i, s: u32) -> vec4f { let a = bk_c(c, s); let b = bk_u(a ^ 0x68e31da4u); return vec4f(f32(a & 65535u), f32(a >> 16u), f32(b & 65535u), f32(b >> 16u)) / 65535.0; }
fn bk_r2(c: vec2i, s: u32) -> vec2f { let a = bk_c(c, s); return vec2f(f32(a & 65535u), f32(a >> 16u)) / 65535.0; }

fn bk_n(q: vec2f, s: u32) -> f32 {
  let i = vec2i(floor(q)); let f = fract(q); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(bk_r(i, s), bk_r(i + vec2i(1, 0), s), u.x), mix(bk_r(i + vec2i(0, 1), s), bk_r(i + vec2i(1, 1), s), u.x), u.y);
}
// linear 1D noise: angular, for torn and cracked lines
fn bk_l(x: f32, s: i32) -> f32 { let i = i32(floor(x)); return mix(bk_r(vec2i(i, s), 77u), bk_r(vec2i(i + 1, s), 77u), fract(x)) - 0.5; }
fn bk_s(x: f32, s: i32) -> f32 { let i = i32(floor(x)); let f = fract(x); return mix(bk_r(vec2i(i, s), 78u), bk_r(vec2i(i + 1, s), 78u), f * f * (3.0 - 2.0 * f)) - 0.5; }
// a tear that runs flat along the fibre and then jumps
fn bk_tear(x: f32, s: i32, w: f32) -> f32 {
  let q = x + bk_s(x * 0.37, s + 911) * 1.2; let i = i32(floor(q)); let f = fract(q);
  let a = bk_r(vec2i(i, s), 79u); let b = bk_r(vec2i(i + 1, s), 79u);
  return mix(a, b, smoothstep(1.0 - clamp(w, 0.02, 1.0), 1.0, f)) - 0.5;
}
// share of a feature of size s that survives at texel t
fn bk_k(s: f32, t: f32) -> f32 { return 1.0 - smoothstep(s * 0.3, s * 0.9, t); }
fn bk_cov(d: f32, t: f32) -> f32 { return saturate(0.5 - d / t); }
// coverage of a band of half width w at distance d, widened to the texel with its area kept
fn bk_band(d: f32, w: f32, t: f32) -> f32 { let e = max(w, t * 0.6); return saturate((e - abs(d)) / t + 0.5) * saturate(w / e) * step(1e-4, w); }

fn bk_lum(c: vec3f) -> f32 { return dot(c, vec3f(0.3, 0.6, 0.1)); }
// darkness of the host's paper marks
fn bk_dk(m: vec4f) -> f32 { return 1.0 - smoothstep(0.36, 0.66, m.g); }


// a torn line of straight runs and sharp corners
fn bk_q(i: i32, s: i32) -> u32 { var h = (bitcast<u32>(i) * 0x8da6b343u) ^ (bitcast<u32>(s) * 0xd8163841u); h ^= h >> 15u; h *= 0x2c1b3c6du; h ^= h >> 12u; h *= 0x297a2d39u; h ^= h >> 15u; return h; }
fn bk_q2(i: i32, s: i32) -> vec2f { let h = bk_q(i, s); return vec2f(f32(h & 65535u), f32(h >> 16u)) / 65535.0; }
fn bk_ql(x: f32, s: i32) -> f32 { let i = i32(floor(x)); return mix(bk_q2(i, s).x, bk_q2(i + 1, s).x, fract(x)) - 0.5; }
fn bk_poly(x: f32, s: i32) -> f32 {
  let i = i32(floor(x)); let f = fract(x);
  let a = bk_q2(i, s); let b = bk_q2(i + 1, s).x;
  let hold = 0.5 + 0.45 * a.y;
  return mix(a.x, b, saturate((f - hold) / (1.0 - hold))) - 0.5;
}

// frayed fibres sticking out of a torn edge that runs across the grain
fn bk_fray(y: f32, s: i32, t: f32) -> f32 {
  let k = bk_k(2.4, t);
  if (k <= 0.0) { return 0.0; }
  return (bk_ql(y / 1.3, s) * 1.6 + bk_ql(y / 3.1, s + 1) * 2.2) * k;
}

// A strip of paper peeling around the stem. The strip stays attached along its upper edge; its lower
// edge has lifted and rolled into a curl that throws a crisp shadow down onto the bared under-layer.
// One end is torn free and curls harder. Thin loose tabs hang from the far edge of the bared band.
// strip: cover of the lifted strip. su: 0 at its root, 1 at its free edge.
// curl, cu: the roll and the position across it (-1 upper side, 1 lower side).
// bare: bared under-layer. sh: cast shadow. tab, tu: thin loose tab and how far out.
struct BkStrip { strip: f32, su: f32, curl: f32, cu: f32, bare: f32, sh: f32, tab: f32, tu: f32, edge: f32, tone: f32, deep: f32, end_: f32, lam: f32, le: f32 };
fn bk_strip(q: vec2f, cell: vec2f, sz: vec2f, dens: f32, t: f32, s: u32) -> BkStrip {
  var o = BkStrip(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.5, 0.5, 0.0, 0.0, 0.0);
  let row = i32(floor(q.y / cell.y));
  let fk = bk_k(sz.y * 0.12, t);
  let fk2 = bk_k(sz.y * 0.04, t);
  var best = 0.0;
  for (var j = -1; j <= 1; j++) {
    let r = row + j;
    let x = q.x / cell.x + bk_r(vec2i(r, 3), s) * 5.0;
    let ci = i32(floor(x));
    for (var i = -1; i <= 1; i++) {
      let c = vec2i(ci + i, r); let a = bk_r4(c, s);
      if (a.x > dens) { continue; }
      let b = bk_r4(c, s + 1u);
      let hl = min(0.5 * sz.x * (0.6 + 0.6 * b.x), cell.x * 0.9);
      let H = sz.y * (0.7 + 0.6 * b.y);
      var dx = (x - (f32(c.x) + 0.25 + 0.5 * a.y)) * cell.x;
      let dy = q.y - (f32(r) + 0.3 + 0.4 * a.z) * cell.y - (a.w - 0.5) * 0.06 * dx;
      if (abs(dx) > hl + H * 1.4 || abs(dy) > H * 1.8 + t) { continue; }
      if (b.z > 0.5) { dx = -dx; }
      let id = i32(bk_q(c.x, c.y + i32(s) * 977) & 16383u) * 64;
      let u = dx / hl * 0.5 + 0.5; // 0 attached end, 1 free end
      // the peel opens from the attached end toward the free end
      let open_ = 0.35 + 0.65 * smoothstep(0.0, 0.3 + 0.3 * b.w, u);
      let wob = bk_s(dx / (sz.x * 0.4), id) * H * 0.25;
      let y = dy - wob;
      let jag = (bk_poly(dx / (H * 0.9), id + 1) * 0.16 * fk + bk_ql(dx / (H * 0.12), id + 2) * 0.04 * fk2) * H;
      let jag2 = (bk_poly(dx / (H * 1.3), id + 3) * 0.3 + bk_poly(dx / (H * 0.35), id + 4) * 0.1 * fk2) * H;
      // torn free end, slanted and stepped
      let fray = bk_fray(y, id + 20, t) * min(1.0, H / 20.0);
      let endx = hl - (y / H) * H * (0.3 + 0.5 * b.w) + (bk_poly(y / (H * 0.25), id + 5) * 0.35 + bk_ql(y / (H * 0.06), id + 6) * 0.08 * fk2) * H + fray;
      let dEnd = dx - endx;
      let dStart = -hl - dx + (bk_poly(y / (H * 0.3), id + 12) * 0.6 + abs(y / H) * 0.8) * H - fray;
      // strip body between top and lip
      let top = H * 0.4 + jag;
      let lip = H * 0.4 - H * (0.25 + 0.25 * open_) * (0.8 + 0.4 * (bk_s(dx / (sz.x * 0.3), id + 7) + 0.5));
      let cw = H * (0.05 + 0.15 * open_ * (0.6 + 0.6 * u)) * (0.75 + 0.5 * (bk_s(dx / (H * 1.5), id + 8) + 0.5));
      let bot = lip - H * ((0.3 + 0.5 * fract(b.x * 7.1)) * open_ * open_) + jag2 * open_ * 0.7;
      let dX = max(dEnd, dStart);
      let dS = max(max(y - top, lip - y), dX);
      let dC = max(abs(y - lip) - cw, max(dEnd + cw * 0.3, dStart + hl * 0.2));
      let dB = max(max(y - lip, bot - y), max(dEnd - H * 0.15 * open_, dStart));
      let sc = bk_cov(dS, t); let cc = bk_cov(dC, t) * saturate(cw * 2.0 / t); let bc = bk_cov(dB, t);
      // shadow under the roll, longer where it stands further off
      let far = smoothstep(0.9, 2.2, t);
      let sw = cw * (0.65 + 0.75 * far) + H * (0.05 + 0.12 * far) * open_;
      let dSh = max(max(y - lip, (lip - cw - sw) - y), max(dEnd - sw * 0.5, dStart + hl * 0.1));
      var sh = bk_cov(dSh, t) * saturate(sw / t) * (0.4 + 0.6 * open_);
      // thin tabs rising from the lower edge of the bared band
      let tl = H * 1.8;
      let tx = dx / tl + 0.4 * bk_ql(dx / (tl * 2.1), id + 9);
      let ti = i32(floor(tx)); let tf = fract(tx);
      let tr = bk_q2(ti, id + 10);
      let th = H * (0.12 + 0.3 * tr.x) * open_ * step(0.6, tr.y);
      let tprof = saturate(min(tf * (1.2 + 1.5 * tr.y), (1.0 - tf) * 3.0));
      let ttop = bot + th * (0.35 + 0.65 * tprof) + bk_ql(dx / (H * 0.1), id + 11) * H * 0.05 * fk2;
      let dT = max(max(y - ttop, bot - y - H * 0.05), dX);
      let tc = bk_cov(dT, t) * step(0.01, th) * bc;
      let tu = saturate((y - bot) / max(th, 0.1));
      sh = max(sh, bk_cov(max(y - ttop - H * 0.08, ttop - y), t) * step(0.01, th) * bc * 0.5);
      let tot = sc + cc + bc;
      o.sh = max(o.sh, sh);
      if (tot > best) {
        best = tot;
        o.strip = sc; o.su = saturate((top - y) / max(top - lip, 0.1));
        o.curl = cc; o.cu = clamp((lip - y) / max(cw, 0.1), -1.0, 1.0);
        o.bare = bc; o.tab = tc; o.tu = tu;
        o.tone = fract(a.y * 13.7); o.deep = fract(b.y * 5.3 + a.z); o.end_ = u;
        // a second, thinner lamina left lying in part of the bared band
        let lw_ = (lip - bot) * (0.25 + 0.45 * (bk_s(dx / (sz.x * 0.25), id + 14) + 0.5)) + bk_poly(dx / (H * 0.8), id + 15) * H * 0.12 * fk;
        let dL = max(y - bot - lw_, bot - y - H * 0.05);
        o.lam = bk_cov(dL, t) * bc;
        o.le = bk_cov(max(y - bot - lw_ - H * 0.035, bot + lw_ - y), t) * bc * saturate(H * 0.035 / t);
        o.edge = bk_band(min(abs(dS), abs(dB)), max(H * 0.006, 0.25), t) * (1.0 - cc);
      }
    }
  }
  o.sh *= 1.0 - o.curl;
  return o;
}

// Loose rows of thin lenticels, one per cell, cheap enough to cover the whole stem.
// returns cover, lip, core, tone
fn bk_rows(q: vec2f, cell: vec2f, th: f32, dens: f32, t: f32, s: u32) -> vec4f {
  var o = vec4f(0.0);
  let row = i32(floor(q.y / cell.y));
  let rr = bk_r2(vec2i(row, 29), s);
  let x = q.x / cell.x + rr.x * 9.0;
  let c = vec2i(i32(floor(x)), row);
  let a = bk_r4(c, s);
  if (a.x > dens * (0.3 + 1.4 * rr.y)) { return o; }
  let b = bk_r4(c, s + 1u);
  let hl = cell.x * (0.12 + 0.36 * b.x * b.x);
  let cx = (f32(c.x)) * cell.x + hl + (cell.x - 2.0 * hl) * a.y;
  let dx = x * cell.x - cx;
  let u = dx / hl; let au = abs(u);
  if (au > 1.0) { return o; }
  let hh = th * (0.6 + 0.8 * b.y) * (0.7 + 0.6 * b.x);
  let cy = (f32(row) + 0.3 + 0.4 * a.z) * cell.y + (a.w - 0.5) * 0.08 * dx;
  let dy = q.y - cy;
  let pr = max(1.0 - au * au, 0.0) * (1.0 - 0.35 * au);
  let w = hh * pr;
  o.x = bk_band(dy, w, t);
  o.y = bk_band(abs(dy) - w - hh * 0.3, hh * 0.3, t) * pr;
  o.z = saturate(1.0 - abs(dy) / max(w, 0.05));
  o.w = b.w;
  return o;
}


// A long thin lenticel: nearly even thickness along most of its length, running out to sharp points.
fn bk_stroke(dx: f32, dy: f32, hl: f32, hh: f32, t: f32) -> f32 {
  let au = abs(dx) / hl;
  if (au >= 1.0) { return 0.0; }
  let tip = saturate((1.0 - au) * 2.6);
  let w = hh * tip * (1.6 - 0.6 * tip) * (1.0 - 0.25 * au * au);
  // keep thin strokes dark when they fall under a texel
  let e = max(w, t * 0.55);
  return saturate((e - abs(dy)) / t + 0.5) * min(1.0, 1.5 * w / e) * step(1e-3, w);
}

// The same stroke, slightly bowed and wavy, swelling and pinching along its length.
fn bk_wave(dx: f32, dy: f32, hl: f32, hh: f32, t: f32, id: i32, r: vec2f) -> f32 {
  let u = dx / hl;
  if (abs(u) >= 1.0) { return 0.0; }
  let bow = (r.x - 0.5) * 2.4 * hh * (u * u - 0.4) + sin(u * (3.0 + 4.0 * r.y) + r.x * 20.0) * hh * 0.45;
  let sw = 0.65 + 0.7 * (bk_ql(dx / (hh * 5.0), id) + 0.5);
  return bk_stroke(dx, dy - bow, hl, hh * sw, t);
}

// Loose horizontal rows of long thin lenticels. returns cover, lip, core, tone
fn bk_line(q: vec2f, cell: vec2f, th: f32, dens: f32, t: f32, s: u32) -> vec4f {
  var o = vec4f(0.0);
  let row = i32(floor(q.y / cell.y));
  let rr = bk_q2(row, i32(s) * 7 + 3);
  let x = q.x / cell.x + rr.x * 9.0;
  let c = vec2i(i32(floor(x)), row);
  let a = bk_r4(c, s);
  if (a.x > dens * (0.5 + 1.0 * rr.y)) { return o; }
  let b = bk_r4(c, s + 1u);
  let hl = cell.x * (0.1 + 0.38 * b.x);
  let cx = f32(c.x) * cell.x + hl + (cell.x - 2.0 * hl) * a.y;
  let dx = x * cell.x - cx;
  let hh = th * (0.5 + 1.2 * b.y * b.y) * (0.85 + 0.3 * b.x);
  let cy = (f32(row) + 0.32 + 0.36 * a.z) * cell.y + (a.w - 0.5) * 0.05 * dx;
  let dy = q.y - cy;
  if (abs(dy) > hh * 3.5 + t) { return o; }
  let id = i32(bk_q(c.x, c.y + i32(s) * 131) & 65535u);
  let r = vec2f(b.z, fract(b.w * 7.7));
  o.x = bk_wave(dx, dy, hl, hh, t, id, r);
  o.y = bk_stroke(dx, dy + hh * 1.6, hl, hh * 0.5, t) * (1.0 - o.x);
  o.z = saturate(1.0 - abs(dy) / max(hh, 0.05));
  o.w = b.w;
  return o;
}

// A cluster of long thin lenticels stacked close, longest in the middle. returns cover, envelope, tone, core
// vary 0..1 widens the spread of size and spacing.
fn bk_pack(q: vec2f, cell: vec2f, sz: vec2f, n: f32, fill: f32, dens: f32, vary: f32, t: f32, s: u32) -> vec4f {
  var o = vec4f(0.0);
  let row = i32(floor(q.y / cell.y));
  for (var j = -1; j <= 1; j++) {
    let r = row + j;
    let x = q.x / cell.x + bk_q2(r, i32(s)).x * 7.0;
    let ci = i32(floor(x));
    for (var i = -1; i <= 1; i++) {
      let c = vec2i(ci + i, r); let a = bk_r4(c, s);
      if (a.x > dens) { continue; }
      let b = bk_r4(c, s + 1u);
      let sl = mix(0.65 + 0.6 * b.x, 0.5 + 1.0 * b.x * b.x, vary);
      let sh = mix(0.7 + 0.5 * b.y, 0.5 + 1.0 * mix(b.y, b.x, 0.5), vary);
      let hl = min(0.5 * sz.x * sl, cell.x * 0.75); let hh = min(0.5 * sz.y * sh, cell.y * 0.5);
      let jx = mix(0.5, 0.9, vary); let jy = mix(0.4, 0.95, vary);
      let dx = (x - (f32(c.x) + 0.5 + jx * (a.y - 0.5))) * cell.x;
      let dy = q.y - (f32(r) + 0.5 + jy * (a.z - 0.5)) * cell.y - (a.w - 0.5) * (0.06 + 0.1 * vary) * dx;
      if (abs(dx) > hl * 1.4 || abs(dy) > hh * 1.2 + t) { continue; }
      let nn = max(2.0, round(n * mix(1.0, sh, vary)));
      let pitch = 2.0 * hh / nn;
      let k0 = i32(floor(dy / pitch));
      let id = i32(bk_q(c.x, c.y + i32(s) * 977) & 65535u);
      for (var m = -1; m <= 1; m++) {
        let k = k0 + m;
        let e = bk_q2(k, id); let f = bk_q2(k, id + 70000);
        let cy = (f32(k) + 0.5 + (e.x - 0.5) * 0.5) * pitch;
        let v = cy / hh; if (abs(v) > 1.0) { continue; }
        let env = 1.0 - 0.65 * v * v;
        let ll = hl * env * (0.55 + 0.5 * e.y);
        let lx = dx - (f.x - 0.5) * hl * 0.6;
        let w = pitch * fill * mix(0.55 + 1.0 * f.y, 0.75 + 0.5 * f.y, vary) * (0.7 + 0.4 * env);
        let cv = bk_wave(lx, dy - cy, ll, w, t, id + k, vec2f(f.y, e.x));
        if (cv > o.x) { o.x = cv; o.z = fract(e.x * 7.3 + b.w); o.w = env; }
      }
      let ev = length(vec2f(dx / hl, dy / hh)) + vary * 0.25 * bk_ql(dx / (hl * 0.4), id + 5);
      o.y = max(o.y, 1.0 - smoothstep(0.55, 1.05, ev));
    }
  }
  return o;
}

// a tear that runs flat along the fibre and jumps sharply between runs
fn bk_stair(x: f32, id: i32) -> f32 {
  let w = x + 0.6 * bk_ql(x * 0.43, id + 1);
  let i = i32(floor(w)); let f = fract(w);
  return mix(bk_q2(i, id).x, bk_q2(i + 1, id).x, saturate((f - 0.9) * 10.0)) - 0.5;
}

// stepped offset for an edge that crosses the grain: long tongues of fibre
fn bk_steps(y: f32, H: f32, id: i32, t: f32) -> f32 {
  let k = bk_k(H * 0.08, t);
  return (bk_poly(y / (H * 0.22), id) * 0.9 + bk_poly(y / (H * 0.07), id + 1) * 0.35 * k) * H;
}

// One clear peeling strip. The outer sheet lifts toward a bright rolled tube that bends, tapers and
// pinches or breaks in places; a hard dark shadow lies right under it on a stepped window of under-bark.
// roll, ru: the tube and position across it (-1 top, 1 bottom). sh: hard shadow. bare, bu: under-bark.
// lift: the sheet rising into the roll. edge: torn outline. lam, le: thinner laminae left in the window.
struct BkPeel { roll: f32, ru: f32, sh: f32, bare: f32, bu: f32, lift: f32, edge: f32, tone: f32, deep: f32, wide: f32, seam: f32, sheet: f32, lam: f32, le: f32 };
fn bk_peel4(q: vec2f, cell: vec2f, sz: vec2f, dens: f32, t: f32, s: u32) -> BkPeel {
  var o = BkPeel(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.5, 0.5, 0.0, 0.0, 0.0, 0.0, 0.0);
  let row = i32(floor(q.y / cell.y));
  let fk = bk_k(sz.y * 0.1, t);
  var best = 0.0;
  for (var j = -1; j <= 1; j++) {
    let r = row + j;
    let x = q.x / cell.x + bk_q2(r, i32(s) + 11).x * 5.0;
    let ci = i32(floor(x));
    for (var i = -1; i <= 1; i++) {
      let c = vec2i(ci + i, r); let a = bk_r4(c, s);
      if (a.x > dens) { continue; }
      let b = bk_r4(c, s + 1u);
      let hl = min(0.5 * sz.x * (0.7 + 0.5 * b.x), cell.x * 0.75);
      let H = sz.y * (0.8 + 0.4 * b.y);
      var dx = (x - (f32(c.x) + 0.3 + 0.4 * a.y)) * cell.x;
      let dy = q.y - (f32(r) + 0.35 + 0.3 * a.z) * cell.y - (a.w - 0.5) * 0.08 * dx;
      if (abs(dx) > hl + H * 1.2 || abs(dy) > H * 2.4 + t) { continue; }
      if (b.z > 0.5) { dx = -dx; }
      let id = i32(bk_q(c.x, c.y + i32(s) * 977) & 16383u) * 32;
      let u = dx / hl * 0.5 + 0.5;
      let uc = saturate(u);
      let g = fract(a.z * 9.1 + b.x * 3.3);
      // opens gradually from the attached end; some close again before the far end
      let close_ = select(1.0, 1.0 - 0.75 * smoothstep(0.7, 1.05, u), g > 0.55);
      let open_ = smoothstep(0.0, 0.3 + 0.25 * b.w, u);
      // the roll bends: a sag or arch plus a slow wander
      let bend = (uc - 0.5) * (uc - 0.5) * H * 1.4 * (b.w - 0.4) + bk_s(dx / (sz.x * 0.45), id) * H * 0.3 - uc * uc * uc * H * 0.4 * (a.z - 0.25);
      let y = dy - bend;
      // segments of the roll, each with its own thickness, pinched or broken between them
      let segL = H * (1.6 + 1.2 * g);
      let sx = dx / segL + 0.5 * bk_ql(dx / (segL * 1.7), id + 9);
      let si = i32(floor(sx)); let sf = fract(sx);
      let sr = bk_q2(si, id + 10);
      let gapd = min(sf, 1.0 - sf) * segL;
      let brk = bk_q2(i32(floor(sx + 0.5)), id + 11).x;
      let pinch = mix(1.0, select(0.6, 0.0, brk > 0.65), 1.0 - smoothstep(0.0, H * select(0.4, 0.15, brk > 0.65), gapd));
      let taper = (0.25 + 0.75 * open_) * (0.7 + 0.5 * uc) * (1.0 - 0.6 * smoothstep(0.82, 1.02, u));
      let rw0 = H * 0.13 * taper;
      let rw = rw0 * (0.75 + 0.5 * sr.x) * (0.85 + 0.3 * sf) * pinch;
      let yr = y + (sr.y - 0.5) * H * 0.06;
      let fray = bk_fray(dy, id + 20, t) * 1.8 * min(1.0, H / 20.0);
      let dER = dx - (hl + H * 0.05 - yr * 1.2 + bk_ql(yr / (H * 0.04), id + 6) * H * 0.16 * fk);
      let dS = -hl - dx;
      let dR = max(abs(yr) - rw, max(dER, dS));
      // the window: depth wanders and its lower edge steps along the fibre
      let yb = dy - bend * 0.4;
      let wander = 0.7 + 0.6 * (bk_s(dx / (sz.x * 0.4), id + 2) + 0.5);
      let depth = H * (0.65 + 0.4 * fract(b.x * 7.1)) * open_ * close_ * wander;
      let steps = (bk_stair(dx / (H * 1.1), id + 22) * 0.55 + bk_stair(dx / (H * 0.4), id + 24) * 0.14 * fk) * H * open_ * close_;
      let bot = -rw0 - depth + steps;
      let st = bk_steps(dy, H, id + 12, t);
      let endx = hl + y * (0.3 + 0.6 * b.w) + st + fray;
      let dE = dx - endx;
      let dW0 = -hl * 0.95 - dx + st * 0.6 - fray;
      let dB = max(max(y, bot - yb), max(dE - H * 0.1, dW0));
      let sw = rw * 0.65 + H * 0.03 * open_ * saturate(pinch * 1.5 + 0.3);
      let dSh = max(max(yr, (-rw - sw) - yr), max(dER - sw * 0.4, dS));
      let dWd = max(max(y, (-rw0 - rw0 * 1.6 - H * 0.3 * open_ * close_) - y), max(dE - sw, dS));
      let rc = bk_cov(dR, t) * saturate(rw * 2.5 / t);
      let bc = bk_cov(dB, t);
      let sh = bk_cov(dSh, t) * saturate(sw * 1.5 / t);
      o.wide = max(o.wide, bk_cov(dWd, t));
      let tot = rc + bc + sh;
      let sh_ = H * (0.35 + 0.35 * uc) + bk_poly(dx / (H * 1.2), id + 1) * H * 0.2;
      let lf = saturate(1.0 - (y - rw0) / sh_) * step(0.0, y) * bk_cov(max(dE, dS), t) * open_;
      o.lift = max(o.lift, lf);
      o.sheet = max(o.sheet, bk_band(dE, max(H * 0.02, 0.35), t) * step(0.0, y) * saturate(lf * 3.0));
      if (tot > best) {
        best = tot;
        o.roll = rc; o.ru = clamp(-yr / max(rw, 0.1), -1.0, 1.0);
        o.bare = bc; o.bu = saturate((-rw0 - yb) / max(-rw0 - bot, 0.1));
        o.sh = sh * (1.0 - rc);
        o.seam = bk_band((fract(dx / (H * 1.3) + o.ru * 0.3) - 0.5) * H * 1.3, max(H * 0.012, 0.3), t) * step(0.5, sr.y);
        o.tone = fract(a.y * 13.7 + sr.x * 0.3); o.deep = fract(b.y * 5.3 + a.z);
        o.edge = bk_band(dB, max(H * 0.015, 0.3), t) * (1.0 - rc) * step(y, -rw);
        // one lamina left along the lower edge, another reaching in from the attached end
        let l1 = depth * (0.7 * smoothstep(0.4, 0.55, bk_s(dx / (sz.x * 0.28), id + 14) + 0.5)) + bk_stair(dx / (H * 0.8), id + 26) * H * 0.2 * fk - H * 0.05;
        let d1 = yb - bot - l1;
        let l2x = -hl + hl * (0.5 + 0.7 * g) + bk_steps(dy, H, id + 16, t) * 1.2 + fray;
        let l2y = -rw0 - depth * (0.35 + 0.3 * b.x) + bk_stair(dx / (H * 0.9), id + 28) * H * 0.2;
        let d2 = max(dx - l2x, yb - l2y);
        let dL = min(d1, d2);
        o.lam = bk_cov(dL, t) * bc;
        o.le = bk_band(dL - H * 0.015, max(H * 0.02, 0.3), t) * bc;
      }
    }
  }
  return o;
}
// Loose plates and flakes of crust lying over one another, each a tall ragged slab tilted its own way.
// The highest one at this point wins. gap is the shadow just outside a slab's lifted side.
struct BkFl { h: f32, cv: f32, r: vec4f, e: f32, gap: f32, v: f32, u: f32 };
fn bk_flakes(q: vec2f, cell: vec2f, sz: vec2f, dens: f32, amp: f32, t: f32, s: u32) -> BkFl {
  var o = BkFl(-1e3, 0.0, vec4f(0.5), 0.0, 0.0, 0.0, 0.0);
  let fk = bk_k(sz.x * 0.25, t);
  let colI = i32(floor(q.x / cell.x));
  for (var i = -1; i <= 1; i++) {
    let ci = colI + i;
    let y = q.y / cell.y + bk_r(vec2i(ci, 5), s) * 7.0;
    let r0 = i32(floor(y));
    for (var j = -1; j <= 1; j++) {
      let c = vec2i(ci, r0 + j); let a = bk_r4(c, s);
      if (a.x > dens) { continue; }
      let b = bk_r4(c, s + 1u);
      let hl = min(0.5 * sz.y * (0.4 + 1.0 * b.x), cell.y * 0.95);
      let hw = min(0.5 * sz.x * (0.45 + 0.9 * b.y), cell.x * 0.62);
      let dy = (y - (f32(c.y) + 0.15 + 0.7 * a.z)) * cell.y;
      let u = dy / hl; if (abs(u) > 1.2) { continue; }
      let dx = q.x - (f32(ci) + 0.15 + 0.7 * a.y) * cell.x - (a.w - 0.5) * 0.14 * dy;
      if (abs(dx) > hw * 1.6 + sz.x * 0.35) { continue; }
      let id = i32(bk_q(c.x, c.y + i32(s) * 977) & 32767u) * 16;
      let pt = select(0.05 + 0.85 * b.z * b.z, 0.05 + 0.85 * fract(b.w * 5.7), u > 0.0);
      let pr = 1.0 - pt * pow(min(abs(u), 1.2), 3.0);
      let sd = select(id, id + 1, dx > 0.0);
      let w = hw * pr * (1.0 + 0.55 * bk_ql(dy / (sz.x * 1.1), sd) + 0.4 * bk_poly(dy / (sz.x * 0.4), sd + 6) * fk);
      let endd = (abs(u) - 0.95) * hl + (dx * (b.w - 0.5) * 1.4) + bk_ql(dx / (sz.x * 0.4), id + 11) * sz.x * 0.45;
      let d = max(abs(dx) - w, endd);
      let v = clamp(dx / hw, -1.2, 1.2);
      let tilt = (fract(a.w * 13.1 + b.z) - 0.5) * 2.2;
      let lift = select(-1.0, 1.0, tilt > 0.0);
      if (d > 0.0) {
        let gw = sz.x * 0.2 * (0.5 + abs(tilt));
        let g = (1.0 - smoothstep(gw * 0.4, gw + t, d)) * select(0.4, 1.0, dx * lift > 0.0);
        o.gap = max(o.gap, g);
        if (d > t) { continue; }
      }
      let cv = bk_cov(d, t);
      let bev = smoothstep(0.0, sz.x * 0.05 + t, -d);
      // a ridge off centre gives the face two facets
      let rc = (fract(b.y * 6.1) - 0.5) * 0.8;
      let facet = -abs(v - rc) * 0.35 * fract(a.y * 8.3);
      let hh = amp * (0.35 + 0.65 * b.w + 0.5 * tilt * v + facet + 0.6 * (fract(b.x * 7.3) - 0.5) * u) * (0.75 + 0.25 * bev);
      let hs = max(hh, 0.05 * amp) * cv;
      if (hs > o.h) { o.h = hs; o.r = vec4f(b.w, fract(b.z * 3.7 + a.y), fract(a.z * 9.1), b.x); o.e = -d; o.v = v * lift; o.u = u; }
      o.cv = max(o.cv, cv);
    }
  }
  o.h = max(o.h, 0.0);
  return o;
}


// ---- structure of 1-12 cm that carries to the film frame. Both parts write the same two fields, because
// film pages hold one part per cell: rough = marks for pale paper, metal = relief for dark crust.
// One peeling strip seen from afar: bright rolled lip over a dark shadow and a softer bared band.
fn bk_flip(q: vec2f, cell: vec2f, sz: vec2f, dens: f32, t: f32, s: u32) -> f32 {
  var o = 0.0;
  let row = i32(floor(q.y / cell.y));
  for (var j = -1; j <= 1; j++) {
    let r = row + j;
    let x = q.x / cell.x + bk_q2(r, i32(s) + 5).x * 5.0;
    let ci = i32(floor(x));
    for (var i = -1; i <= 1; i++) {
      let c = vec2i(ci + i, r); let a = bk_r4(c, s);
      if (a.x > dens) { continue; }
      let b = bk_r4(c, s + 1u);
      let hl = min(0.5 * sz.x * (0.6 + 0.8 * b.x), cell.x * 0.8);
      let H = sz.y * (0.7 + 0.6 * b.y);
      var dx = (x - (f32(c.x) + 0.25 + 0.5 * a.y)) * cell.x;
      let dy = q.y - (f32(r) + 0.25 + 0.5 * a.z) * cell.y - (a.w - 0.5) * 0.12 * dx;
      if (abs(dx) > hl + t || abs(dy) > H * 2.2 + t) { continue; }
      if (b.z > 0.5) { dx = -dx; }
      let id = i32(bk_q(c.x, c.y + i32(s) * 977) & 16383u) * 8;
      let u = dx / hl * 0.5 + 0.5;
      let ends = bk_cov(abs(dx) - hl, t);
      let open_ = smoothstep(0.0, 0.45, u) * (1.0 - 0.5 * smoothstep(0.8, 1.0, u));
      let uc = u - 0.5;
      let y = dy - (uc * uc * H * 2.0 * (b.w - 0.3) + bk_s(dx / (sz.x * 0.5), id) * H * 0.5);
      let rw = H * 0.2 * (0.4 + 0.8 * open_) * (0.8 + 0.4 * (bk_s(dx / (H * 2.0), id + 1) + 0.5));
      let roll = bk_band(y, rw, t) * ends;
      let sw = H * (0.25 + 0.3 * open_);
      let sh = bk_band(y + rw + sw, sw, t) * ends * open_;
      let dep = H * (0.5 + 0.6 * fract(b.x * 7.1)) * open_ + bk_stair(dx / (H * 1.5), id + 2) * H * 0.5 * open_;
      let bare = bk_cov(max(max(y + rw, (-rw - 2.0 * sw - dep) - y), abs(dx) - hl + H * 0.2 * (1.0 + bk_ql(y / (H * 0.4), id + 3))), t) * open_;
      let v = roll * (0.9 - 0.5 * smoothstep(0.0, 1.0, -y / max(rw, 0.1))) - (sh * 1.0 + bare * 0.4 * (1.0 - sh)) * (1.0 - roll);
      if (abs(v) > abs(o)) { o = v; }
    }
  }
  return o;
}
fn bk_film(q: vec2f, t: f32) -> vec2f {
  let lq = q + vec2f(0.0, (bk_n(q / vec2f(240.0, 160.0), 16u) - 0.5) * 16.0 + (bk_n(q / vec2f(70.0, 50.0), 19u) - 0.5) * 4.0);
  let grp = smoothstep(0.3, 0.7, bk_n(q / vec2f(300.0, 220.0), 29u));
  // drifts of heavy lenticels, 1-2 cm thick and 4-14 cm long
  let B = bk_pack(lq + vec2f(77.0, 29.0), vec2f(260.0, 200.0), vec2f(190.0, 110.0), 3.0, 0.3, 0.4 + 0.5 * grp, 0.7, t, 170u);
  // single long dashes in loose rows between the drifts
  let L = bk_line(lq + vec2f(41.0, 13.0), vec2f(190.0, 48.0), 7.5, 0.35 + 0.4 * grp, t, 160u);
  let dash = max(B.x, L.x);
  let lip = bk_flip(q + vec2f(13.0, 71.0), vec2f(280.0, 170.0), vec2f(220.0, 60.0), 0.7, t, 150u);
  var pm = -dash;
  if (abs(lip) > 0.05) { pm = select(min(pm, lip), lip, lip > 0.0); }
  // crust: tall plates 3-6 cm wide with deep fissures between
  let wq = q + vec2f((bk_n(q / vec2f(70.0, 140.0), 61u) - 0.5) * 18.0, (bk_n(q / vec2f(50.0, 80.0), 62u) - 0.5) * 8.0);
  let F = bk_flakes(wq + vec2f(91.0, 13.0), vec2f(55.0, 150.0), vec2f(56.0, 210.0), 0.9, 5.0, t, 740u);
  let face = (F.r.y - 0.4) * 1.6 + F.v * 0.6;
  let cm = mix(-1.0, clamp(face, -0.6, 1.0), F.cv) - 0.6 * F.gap * F.cv * 0.5;
  return vec2f(clamp(pm, -1.0, 1.0), clamp(cm, -1.0, 1.0));
}

fn bk_crust(p: vec2f, t: f32) -> Detail {
  var D = detailInit();
  let q = p * 1000.0;
  let m0 = st_map(2u, p); let n0 = st_map(3u, p);
  let hh = m0.a;
  let ridge = smoothstep(0.25, 0.7, hh);
  let wall = saturate(length(n0.xy * 2.0 - 1.0) * 1.5);
  var col = vec3f(1.0); var h = 0.0; var cav = 1.0;

  let wq = q + vec2f((bk_n(q / vec2f(70.0, 140.0), 61u) - 0.5) * 18.0, (bk_n(q / vec2f(50.0, 80.0), 62u) - 0.5) * 8.0);

  // ---- tall plates, 1.5-3.5 cm wide and 4-14 cm long, overlapping
  let kA = bk_k(30.0, t);
  let onR = 0.6 + 0.4 * ridge;
  let A = bk_flakes(wq, vec2f(24.0, 70.0), vec2f(30.0, 110.0), 0.8, 3.0, t, 700u);
  let ca = A.cv * kA;
  h += (A.h * onR - 1.5) * kA;
  let toneA = mix(0.5, 0.8 + 0.85 * A.r.y, A.cv);
  col *= mix(1.0, toneA, kA);
  col *= mix(vec3f(1.0), mix(vec3f(0.95, 1.0, 1.05), vec3f(1.08, 1.0, 0.92), A.r.z), ca);
  let gA = A.gap * (1.0 - 0.5 * A.cv) * kA;
  col *= 1.0 - 0.5 * gA; cav *= 1.0 - 0.35 * gA - 0.1 * (1.0 - A.cv) * kA;
  h -= 0.6 * gA;
  let rimA = bk_band(A.e - 1.0, 1.0, t) * smoothstep(0.1, 0.6, A.v) * ca;
  col *= 1.0 + 0.3 * rimA;

  // ---- a second, offset layer of narrower splinters lying across the plates
  let kM = bk_k(14.0, t);
  if (kM > 0.0) {
    let M = bk_flakes(wq + vec2f(37.0, 91.0), vec2f(14.0, 40.0), vec2f(14.0, 55.0), 0.55, 1.5, t, 720u);
    let cm = M.cv * kM * onR;
    h += M.h * kM * onR;
    col *= 1.0 + cm * ((M.r.y - 0.35) * 0.9);
    let gM = M.gap * (1.0 - M.cv) * kM * onR;
    col *= 1.0 - 0.5 * gM; cav *= 1.0 - 0.25 * gM; h -= 0.3 * gM;
    let rim = bk_band(M.e - 0.6, 0.6, t) * smoothstep(0.2, 0.7, M.v) * cm;
    col *= 1.0 + 0.35 * rim;
  }

  // ---- small flakes, gathered in patches
  let kC = bk_k(4.5, t);
  if (kC > 0.0) {
    let B = bk_flakes(wq + vec2f(5.0, 3.0), vec2f(6.0, 14.0), vec2f(6.0, 17.0), 0.35 + 0.55 * smoothstep(0.35, 0.65, bk_n(q / 40.0, 63u)), 0.7, t, 710u);
    let cb = B.cv * kC;
    h += B.h * kC;
    col *= 1.0 + cb * (B.r.y - 0.4) * 0.6;
    let gB = B.gap * (1.0 - B.cv) * kC;
    col *= 1.0 - 0.4 * gB; cav *= 1.0 - 0.3 * gB;
  }
  // ---- grain along the stem, deeper in the walls of fissures
  let kG = bk_k(1.4, t);
  if (kG > 0.0) {
    let g = (bk_n(wq / vec2f(1.4, 10.0), 76u) - 0.5) + 0.6 * (bk_n(wq / vec2f(0.6, 3.0), 77u) - 0.5) * bk_k(0.6, t);
    let gk = kG * (0.6 + 0.5 * wall + 0.4 * (1.0 - A.cv));
    h += 0.35 * g * gk; col *= 1.0 + 0.5 * g * gk;
    let pt = smoothstep(0.74, 0.86, bk_n(q / 1.1, 78u)) * bk_k(1.0, t);
    h -= 0.25 * pt; col *= 1.0 - 0.3 * pt;
  }
  // ---- broad fissures and plates that carry to the film frame
  let kF = bk_k(60.0, t);
  let F = bk_flakes(wq + vec2f(91.0, 13.0), vec2f(60.0, 160.0), vec2f(70.0, 240.0), 0.85, 5.0, t, 740u);
  h += (F.h - 2.5) * kF;
  col *= mix(1.0, mix(0.45, 0.8 + 0.7 * F.r.y, F.cv), kF);
  let gF = F.gap * (1.0 - 0.6 * F.cv) * kF;
  col *= 1.0 - 0.6 * gF; cav *= 1.0 - 0.4 * gF;
  // layered edges on the lifted side
  let lay = bk_band(fract(F.e / 5.0) * 5.0 - 2.5, 0.8, t) * (1.0 - smoothstep(4.0, 16.0, F.e)) * smoothstep(0.0, 0.5, F.v) * F.cv * bk_k(5.0, t);
  col *= 1.0 - 0.4 * lay; h -= 0.6 * lay;

  // ---- last strips of paper still clinging to the crust
  let S = bk_strip(q + vec2f(211.0, 57.0), vec2f(300.0, 260.0), vec2f(220.0, 90.0), 0.5, t, 800u);
  let kr = bk_k(40.0, t);
  let rc = S.strip * kr;
  var tick = 0.0;
  if (rc > 0.0) { tick = bk_rows(q, vec2f(50.0, 12.0), 1.8, 0.8, t, 810u).x; }
  let sheet = mix(vec3f(2.0, 1.95, 1.9), vec3f(2.0, 1.7, 1.5), S.deep) * (0.85 + 0.25 * S.su);
  col *= mix(1.0, 0.45, S.sh * kr);
  col = mix(col, col * vec3f(1.25, 1.0, 0.85), S.bare * kr * (1.0 - S.sh));
  col = mix(col, sheet * (1.0 - 0.65 * tick), rc);
  h = mix(h, 2.0 + 2.5 * S.su * S.su, rc);
  cav = mix(cav, 1.0, rc) * (1.0 - 0.4 * S.sh * kr);
  let prof = sqrt(max(1.0 - S.cu * S.cu, 0.0));
  let rcc = S.curl * kr;
  col = mix(col, vec3f(2.1, 1.8, 1.55) * (0.6 + 0.45 * prof) * (1.0 - 0.4 * smoothstep(0.2, 1.0, S.cu)), rcc);
  h = mix(h, 3.5 + 3.0 * prof, rcc);
  cav = mix(cav, 1.0, rcc);

  col *= mix(BK_F1, vec3f(1.0), kC * 0.5 + kG * 0.5) * mix(vec3f(BK_FA), vec3f(1.0), kA);
  cav = min(cav * mix(1.03, 1.0, kC * 0.5 + kG * 0.5), 1.0);
  D.color = clamp(col * BK_G1, vec3f(0.0), vec3f(2.0));
  D.height = clamp(h - BK_H1, -BK_D, BK_D) * 0.001;

  D.cavity = saturate(cav); D.rough = -0.12 * (A.r.z - 0.3) * ridge * ca;
  D.rough = min(D.rough + 0.08 * (1.0 - kC) + 0.05 * (1.0 - kG), 0.0);
  return D;
}


var<private> bkC: vec3f;
var<private> bkH: f32;
var<private> bkK: f32;   // darkness carried to vis and shade
var<private> bkT: f32;   // bright rolled edge
var<private> bkO: f32;

fn bk_lay4(P: BkPeel, k: f32, amp: f32, fib: f32, under: vec3f, lent: f32) {
  let bc = P.bare * k; let rc = P.roll * k; let sh = P.sh * k;
  // warm under-bark, a little deeper toward the roll
  var ub = under * (0.9 + 0.15 * P.bu) * (1.0 + 0.1 * fib);
  ub = mix(ub, mix(under, vec3f(1.05, 1.0, 0.95), 0.5) * (1.0 + 0.1 * fib), P.lam);
  bkC = mix(bkC, mix(ub, ub * 0.3, lent * (0.7 + 0.2 * P.lam)), bc);
  bkK = mix(bkK, mix(0.22, 0.1, P.lam) + 0.45 * lent, bc);
  bkH = mix(bkH, -0.1 * amp + 0.1 * fib + 0.12 * amp * P.lam, bc);
  bkC *= 1.0 - 0.4 * P.le * k;
  bkK = max(bkK, 0.5 * P.le * k);
  bkC *= mix(1.0, 0.22, sh);
  bkK = max(bkK, sh);
  bkC *= 1.0 - 0.5 * P.edge * k;
  bkK = max(bkK, 0.6 * max(P.edge, P.sheet) * k);
  // sheet rising into the roll
  let lf = P.lift * k * (1.0 - rc);
  bkH += amp * 0.5 * lf * lf;
  bkC = mix(bkC, bkC * vec3f(1.03, 0.97, 0.9), lf);
  bkK = max(bkK, 0.2 * smoothstep(0.7, 1.0, lf));
  // the roll: bright crown, shaded underside
  let prof = sqrt(max(1.0 - P.ru * P.ru, 0.0));
  let crown = 1.0 - smoothstep(0.3, 0.9, abs(P.ru + 0.3));
  let under_side = smoothstep(0.3, 1.0, P.ru);
  let tube = mix(vec3f(1.15, 1.1, 1.04), vec3f(1.15, 1.02, 0.9), P.tone) * (1.0 - 0.5 * under_side) * (1.0 - 0.3 * max(lent, P.seam));
  bkC = mix(bkC, tube, rc);
  bkK = mix(bkK, max(0.55 * under_side, 0.4 * P.seam), rc);
  bkT = max(bkT * (1.0 - bc), max(crown * rc, 0.3 * lf));
  bkH = mix(bkH, amp * (0.4 + 0.6 * prof), rc);
  bkO = max(bkO, max(bc, max(rc, sh)));
}

fn bk_paper(p: vec2f, t: f32) -> Detail {
  var D = detailInit();
  let q = p * 1000.0;
  let n0 = st_map(1u, p);
  let shed = n0.a;

  let zone = bk_n(q / vec2f(220.0, 90.0), 11u);
  let zone2 = bk_n(q / vec2f(160.0, 90.0), 12u);
  let wear = smoothstep(0.45, 0.78, zone2);

  // where the host grew its dark islands, read softly so the outline can be redrawn
  let e = max(0.006, t * 0.0008);
  let jq = vec2f(bk_n(q / vec2f(14.0, 9.0), 13u) - 0.5, bk_n(q / vec2f(11.0, 7.0), 14u) - 0.5) * 0.008;
  let pj = p + jq;
  let isl = 0.2 * (bk_dk(st_map(0u, pj)) + bk_dk(st_map(0u, pj + vec2f(e * 1.6, e * 0.5))) + bk_dk(st_map(0u, pj + vec2f(-e * 1.6, -e * 0.5))) + bk_dk(st_map(0u, pj + vec2f(e * 0.5, -e))) + bk_dk(st_map(0u, pj + vec2f(-e * 0.5, e))));

  var col = vec3f(1.0); var h = 0.0;

  // ---- calm chalk: a faint broad drift and fine powder only
  let bl = smoothstep(0.3, 0.75, bk_n(q / vec2f(120.0, 60.0), 24u));
  let kp = bk_k(2.0, t);
  var pw = 0.0;
  if (kp > 0.0) { pw = ((bk_n(q / 1.6, 26u) - 0.5) + 0.8 * (bk_n(q / 0.7, 25u) - 0.5) * bk_k(0.9, t)) * kp; }
  col *= 0.985 + 0.03 * bl + 0.06 * pw;
  h += 0.04 * pw;

  // ---- paper fibres
  let k1 = bk_k(1.4, t); let k2 = bk_k(3.2, t);
  let worn = saturate(wear + 0.6 * shed);
  var fib = 0.0;
  if (k2 > 0.0) {
    let fq = q + vec2f(0.0, (bk_n(q / vec2f(40.0, 20.0), 20u) - 0.5) * 3.0);
    fib = (bk_n(fq / vec2f(18.0, 2.2), 22u) - 0.5) * k2;
    if (k1 > 0.0) { fib += (bk_n(fq / vec2f(10.0, 1.0), 21u) - 0.5) * k1; }
  }
  let fk_ = 0.5 + 0.6 * worn;
  col *= 1.0 + 0.08 * fib * fk_;
  h += 0.08 * fib * fk_;

  // ---- lenticels: long, thin and dark in loose rows
  let lq = q + vec2f(0.0, (bk_n(q / vec2f(240.0, 160.0), 16u) - 0.5) * 16.0 + (bk_n(q / vec2f(70.0, 50.0), 19u) - 0.5) * 3.0);
  let clus = smoothstep(0.4, 0.8, zone) * 0.6 + 0.6 * smoothstep(0.1, 0.6, isl);
  // drifts of lenticels with calmer gaps between
  let drift = smoothstep(0.3, 0.7, 0.65 * bk_n(q / vec2f(150.0, 60.0), 27u) + 0.35 * bk_n(q / vec2f(60.0, 28.0), 28u));
  let ld = 0.32 * (0.3 + 1.4 * drift) + 0.2 * clus;
  let G = bk_pack(lq, vec2f(260.0, 170.0), vec2f(180.0, 60.0), 6.0, 0.14, 0.25 + 0.4 * clus, 0.6, t, 190u);
  let kL1 = bk_k(8.0, t);
  var L1 = vec4f(0.0);
  if (kL1 > 0.0) { L1 = bk_line(lq, vec2f(100.0, 14.0), 1.25, ld, t, 200u); L1.x *= kL1; }
  let kL2 = bk_k(5.0, t);
  var L2 = vec4f(0.0);
  if (kL2 > 0.0) { L2 = bk_line(lq + vec2f(31.0, 7.0), vec2f(50.0, 8.0), 0.8, ld, t, 210u); L2.x *= kL2; }
  let kL3 = bk_k(2.5, t);
  var L3 = vec4f(0.0);
  if (kL3 > 0.0) { L3 = bk_line(lq + vec2f(13.0, 3.0), vec2f(26.0, 5.0), 0.5, ld * 0.7, t, 220u); L3.x *= kL3; }
  let ink = vec3f(0.10, 0.09, 0.085);
  col = mix(col, mix(ink, vec3f(0.3, 0.27, 0.25), L3.w), L3.x * 0.9);
  col = mix(col, mix(ink, vec3f(0.22, 0.19, 0.17), L2.w * L2.w), L2.x);
  col = mix(col, mix(ink, vec3f(0.2, 0.17, 0.15), L1.w * L1.w), L1.x);
  col = mix(col, mix(ink * 0.8, vec3f(0.18, 0.16, 0.14), G.z), G.x);
  let lent = max(max(G.x, L1.x), L2.x);
  var dk = max(max(G.x, L1.x * (1.0 - 0.2 * L1.w)), max(L2.x * (1.0 - 0.3 * L2.w), L3.x * 0.7));
  h += 0.25 * L1.y + 0.15 * L2.y - 0.2 * lent;

  // ---- dark islands of the host redrawn as fissured crust
  let iw = clamp(t * 0.03, 0.02, 0.25);
  let islE = isl + ((bk_n(q / vec2f(12.0, 5.0), 17u) - 0.5) * 0.4 + (bk_n(q / vec2f(4.0, 2.5), 18u) - 0.5) * 0.2) * bk_k(6.0, t);
  let ic = smoothstep(0.62 - iw, 0.62 + iw, islE);
  if (ic > 0.0) {
    let kr = bk_k(8.0, t);
    var R = vec3f(0.5, 0.25, 0.5);
    if (kr > 0.0) { let F = bk_flakes(q.yx, vec2f(10.0, 24.0), vec2f(12.0, 34.0), 0.9, 1.0, t, 600u); R = mix(R, vec3f(saturate(F.h), max(F.gap * (1.0 - 0.5 * F.cv), 1.0 - F.cv), F.r.y), kr); }
    let rc = mix(vec3f(0.10, 0.09, 0.085), vec3f(0.32, 0.28, 0.25), R.z * R.z) * (0.6 + 0.7 * R.x) * (1.0 - 0.75 * R.y);
    col = mix(col, rc, ic);
    h = mix(h, 0.5 + 3.0 * R.x - 1.0 * R.y, ic);
    dk = mix(dk, 0.55 + 0.45 * R.y, ic);
  }

  // ---- a few clear peeling strips
  bkC = col; bkH = h; bkK = dk; bkT = 0.0; bkO = ic;
  let cream = vec3f(1.04, 0.74, 0.56);
  let peach = vec3f(0.99, 0.64, 0.48);
  let keep = 1.0 - ic;
  let S0 = bk_peel4(q, vec2f(340.0, 200.0), vec2f(260.0, 50.0), 0.6, t, 500u);
  bk_lay4(S0, keep, 3.5, fib, mix(cream, peach, S0.deep), lent);
  let kS1 = bk_k(16.0, t);
  var wide = S0.wide;
  if (kS1 > 0.0) {
    let S1 = bk_peel4(q + vec2f(151.0, 63.0), vec2f(220.0, 120.0), vec2f(170.0, 32.0), 0.4 + 0.3 * worn, t, 510u);
    bk_lay4(S1, kS1 * (1.0 - bkO), 2.2, fib, mix(cream, peach, S1.deep), lent);
    wide = max(wide, S1.wide * kS1 * 0.6 * step(0.3, S1.deep));
  }
  col = bkC; h = bkH;

  col *= mix(BK_F0, vec3f(1.0), kL2) * mix(BK_FX, vec3f(1.0), kL1);
  D.color = clamp(col * BK_G0, vec3f(0.0), vec3f(2.0));
  D.height = clamp(h - BK_H0, -BK_D, BK_D) * 0.001;
  D.cavity = 1.0 - saturate(bkK);
  D.rough = 0.0;
  D.variance = 0.0; D.metal = bkT;
  return D;
}

fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  // dense trunks carry their uv shifted by 512 whole repeats
  let pp = vec2f(select(p.x, p.x - 512.0, p.x > 400.0), p.y);
  let t = max(texel * 1000.0, 0.1);
  if (part > 1u) { return detailInit(); }
  var D: Detail;
  if (part == 0u) { D = bk_paper(pp, t); } else { D = bk_crust(pp, t); }
  if (t > 1.0) {
    let f = bk_film(pp * 1000.0, t);
    D.rough = 0.5 * f.x; D.metal = 0.5 + 0.5 * f.y;
  }
  return D;
}`;
export const APPLY = /* wgsl */ `
fn bk_apply(s: TxS, part: u32, host: TxHost) -> TxOut {
  var o = tx_out(host);
  if (part > 1u) { return o; }
  let w = s.k * (1.0 - host.snow) * (1.0 - 0.6 * saturate(host.frost));
  let lw = vec3f(0.3, 0.6, 0.1);
  let sl = clamp(s.slope, vec2f(-2.5), vec2f(2.5));
  // sky from above and a little from the sun's side, so relief reads in shade
  let kd = normalize(vec3f(host.lt.x * 0.6, 0.8 + 0.3 * host.lt.y, 0.7));
  let rel = dot(normalize(vec3f(-sl, 1.0)), kd) - kd.z;
  let far_ = smoothstep(0.002 * 0.5, 0.002, host.foot);
  // mid-scale structure for the film frame
  let mid = smoothstep(0.0011, 0.0019, host.foot);
  let hl_ = dot(host.alb, lw);
  let pale = smoothstep((0.1200), (0.1200) + 0.2, hl_);
  let pm = clamp(s.rough * 2.0, -1.0, 1.0) * mid;
  let cm = clamp(s.metal * 2.0 - 1.0, -1.0, 1.0) * mid;
  // dark marks on pale paper, lit plates and fissures on dark crust; each side is balanced to hold the mean
  let pd = saturate(-pm); let pu = saturate(pm);
  let gp = (1.0 + (0.1900)) * (1.0 - (0.6000) * pd) * (1.0 + (1.0000) * pu);
  let gc = (1.0 + (0.1300)) * max(1.0 + select((0.8500), (0.8000), cm > 0.0) * cm, 0.15);
  let gm = mix(1.0, mix(gc, gp, pale) * (1.0 + (0.0600) * smoothstep(0.005, 0.01, host.foot)), mid * w);
  if (part == 0u) {
    // sunlit paper clips, so dark marks also take away sun and sky light
    let dk = saturate(1.0 - s.cavity);
    let d = dk * (1.0 - far_);
    let glow = saturate(s.metal) * (1.0 - mid);
    let g = mix(1.07, 1.0, far_);
    // warm under-bark loses more of its colour on the side turned from the sun
    let lum = dot(s.color, lw);
    let col = mix(vec3f(lum), s.color, mix(0.7, 1.0, smoothstep(-0.1, 0.4, host.lt.z) * saturate(host.vis)));
    let want = host.alb * mix(vec3f(1.0), mix(col, vec3f(1.0), far_) * max(g, 1.0), w);
    let cap = max(1.15, max(host.alb.r, max(host.alb.g, host.alb.b)));
    let pk = max(want.r, max(want.g, want.b));
    o.alb = want * min(1.0, cap / max(pk, 1e-4));
    let over = clamp(dot(want, lw) / max(dot(o.alb, lw), 1e-4), 1.0, 1.4);
    o.alb *= mix(vec3f(1.0), vec3f(1.06, 1.03, 0.98), glow * w);
    o.vis = host.vis * mix(1.0, (1.0 - 0.88 * d) * min(g, 1.0), w);
    o.shade = host.shade * over * mix(1.0, (1.0 - 0.7 * d) * g * clamp(1.0 + rel * 1.2 + 0.3 * glow, 0.6, 1.5), w);
    o.ao = host.ao * mix(1.0, 1.0 - 0.3 * d, w);
    o.rough = clamp(host.rough + 0.05 * w - 0.15 * glow * w, 0.25, 1.0);
    o.shade = host.shade * over * mix(1.0, (1.0 - 0.7 * d) * g * clamp(1.0 + (rel * 1.2 + 0.3 * glow) * (1.0 - far_), 0.6, 1.5), w);
    o.ao = host.ao * mix(1.0, 1.0 - 0.3 * d, w);
    o.tn = -sl * w * (1.0 - far_);
    o.hostN = mix(1.0, 0.5, w * (1.0 - far_));
    o.alb *= gm; o.shade *= mix(1.0, gm, (0.5000));
    return o;
  }
  let want = host.alb * mix(vec3f(1.0), mix(s.color, vec3f(1.0), far_) * mix(vec3f(1.27, 1.24, 1.19), vec3f(1.0), far_), w);
  let cap = max(1.15, max(host.alb.r, max(host.alb.g, host.alb.b)));
  let pk = max(want.r, max(want.g, want.b));
  o.alb = want * min(1.0, cap / max(pk, 1e-4));
  let over = clamp(dot(want, lw) / max(dot(o.alb, lw), 1e-4), 1.0, 1.4);
  o.ao = host.ao * mix(1.0, s.cavity * 1.2, w * (1.0 - far_));
  // adding variance folds rough into the shared rv slot; a bare s.rough would read another material's slot
  o.rough = clamp(host.rough + (s.rough * w + s.variance * w) * (1.0 - mid), 0.2, 1.0);
  o.tn = -sl * w * 0.85 * (1.0 - far_);
  let dark = (1.0 - smoothstep(0.4, 1.0, dot(s.color, lw))) * 0.5;
  
  let lift = clamp(s.height * 50.0, -0.2, 0.25);
  o.shade = host.shade * over * mix(1.0, clamp(1.0 + rel + lift, 0.5, 1.5) * mix(1.0, s.cavity, 0.2) * 1.16, w * (1.0 - far_));
  o.alb *= gm; o.shade *= mix(1.0, gm, (0.5000));
  return o;
}`;
