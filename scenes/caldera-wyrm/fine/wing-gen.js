import { WING2D as D } from '../creature/rig.js';

export const LW = 256,
  LH = 160;

export function wingLayout(mem) {
  const out = new Float32Array(LW * LH * 4),
    S = mem.stat;
  for (let i = 0; i < LW * LH; i++) out.set([0.5, 0.5, 1, 0.5], i * 4);
  for (const P of mem.panels) {
    if (P.si !== 0) continue;
    const W1 = P.nu + 1;
    const tri = (a, b, c) => {
      const X = (i) => S[i * 8] * LW,
        Y = (i) => S[i * 8 + 1] * LH;
      const x0 = X(a),
        y0 = Y(a),
        x1 = X(b),
        y1 = Y(b),
        x2 = X(c),
        y2 = Y(c),
        den = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (Math.abs(den) < 1e-9) return;
      for (
        let y = Math.max(0, Math.floor(Math.min(y0, y1, y2)) - 1);
        y <= Math.min(LH - 1, Math.ceil(Math.max(y0, y1, y2)) + 1);
        y++
      )
        for (
          let x = Math.max(0, Math.floor(Math.min(x0, x1, x2)) - 1);
          x <= Math.min(LW - 1, Math.ceil(Math.max(x0, x1, x2)) + 1);
          x++
        ) {
          const px = x + 0.5 - x0,
            py = y + 0.5 - y0;
          let v = (px * (y2 - y0) - (x2 - x0) * py) / den,
            w = ((x1 - x0) * py - px * (y1 - y0)) / den,
            u = 1 - v - w;
          const o = (y * LW + x) * 4,
            inside = u >= 0 && v >= 0 && w >= 0;
          if (!inside && (out[o + 2] < 1 || Math.min(u, v, w) < -0.6)) continue;
          u = Math.max(u, 0);
          v = Math.max(v, 0);
          w = Math.max(w, 0);
          const s = 1 / (u + v + w);
          const f = (k) => (S[a * 8 + k] * u + S[b * 8 + k] * v + S[c * 8 + k] * w) * s;
          out[o] = f(3);
          out[o + 1] = f(4);
          out[o + 2] = P.pid / 8;
          out[o + 3] = Math.min(1, Math.max(0, f(6)) / 4);
        }
    };
    for (let j = 0; j < P.nv; j++)
      for (let i = 0; i < P.nu; i++) {
        const a = P.base + j * W1 + i;
        tri(a, a + 1, a + W1);
        tri(a + 1, a + W1 + 1, a + W1);
      }
  }
  return out;
}

const knuck = D.F.map((f) => {
  const c = [D.W, ...f],
    l = [0];
  for (let i = 1; i < 4; i++) l.push(l[i - 1] + Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]));
  return [l[1] / l[3], l[2] / l[3]];
});

const mid = (a, b, k = 0.5) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const FANS = [];
for (let i = 0; i < 3; i++) {
  const A = D.F[i],
    B = D.F[i + 1];
  const sp =
    Math.abs(Math.atan2(A[0][1] - D.W[1], A[0][0] - D.W[0]) - Math.atan2(B[0][1] - D.W[1], B[0][0] - D.W[0])) / 2;
  FANS.push([D.W, mid(A[1], B[1]), sp * 0.95, 7.2 - i * 0.6, 6, 1.2]);
  FANS.push([A[0], mid(B[1], B[2], 0.5), 0.42, 4.4, 4, 1.0]);
  FANS.push([B[0], mid(A[1], A[2], 0.4), 0.42, 4.0, 4, 0.95]);
  FANS.push([i === 1 ? A[1] : B[1], i === 1 ? B[2] : A[2], 0.45, 2.8, 3, 0.75]);
}
FANS.push([D.S, mid(D.knee, D.F[3][2], 0.4), 0.6, 6.2, 6, 1.15]);
FANS.push([D.E, mid(D.ankle, D.F[3][2], 0.5), 0.7, 5, 5, 1.0]);
FANS.push([D.W, mid(D.knee, D.ankle, 0.5), 0.55, 5.8, 5, 1.1]);
FANS.push([D.ankle, mid(D.E, D.W, 0.6), 0.65, 4, 5, 0.9]);
const v4 = (a) => `vec4f(${a.map((v) => (+v).toFixed(3)).join(', ')})`;
const fanA = FANS.map(([o, to, sp]) => v4([o[0], o[1], Math.atan2(to[1] - o[1], to[0] - o[0]), sp])).join(',');
const fanB = FANS.map(([, , , r, n, k]) => v4([r, n, k, 0])).join(',');

export const WING_GEN = /* wgsl */ `
@in texA w_tis; @in texA w_det; @in tex w_lay; @in smp sLin;
var<private> KN: array<vec2f, 4> = array<vec2f, 4>(${knuck.map((k) => `vec2f(${k[0].toFixed(4)}, ${k[1].toFixed(4)})`).join(',')});
const PLEN = array<f32, 4>(9.3, 8.9, 7.8, 5.2);
const PWID = array<f32, 4>(4.6, 4.4, 3.9, 6.6);

fn bundles(p: vec2f, pitch: f32, s: u32, t: f32, wid: f32) -> vec4f {
  let w = p.y / pitch + 1.2 * vn2(vec2f(p.x * 0.35 / pitch * 0.2, p.y / pitch * 0.15), s) + 0.3 * vn2(vec2f(p.x * 1.5, p.y * 2.0), s + 1u);
  let i = floor(w); let f = w - i;
  let r = r4(vec2i(i32(i), 1), s + 2u);
  let c = 0.3 + 0.4 * r.x;
  let run = smoothstep(0.25, 0.5, vn2(vec2f(p.x * (0.5 + r.y), i * 3.7), s + 3u));
  let core = line((f - c) * pitch, wid * (0.6 + 0.8 * r.z), t) * run;
  return vec4f(core, f, r.w, run);
}

fn rungs(p: vec2f, pitch: f32, step_: f32, s: u32, t: f32) -> f32 {
  let lane = floor(p.y / pitch); let f = p.y / pitch - lane;
  let r = r4(vec2i(i32(lane), 5), s);
  let x = p.x / step_ + r.x * 10.0 + 0.8 * vn2(vec2f(p.x * 2.0, lane), s + 1u) + (f - 0.5) * (f - 0.5) * 1.5;
  let i = floor(x); let q = r4(vec2i(i32(i), i32(lane)), s + 2u);
  let d = (x - i - 0.5 - (q.x - 0.5) * 0.5) * step_;
  let ext = smoothstep(0.0, 0.3, f - q.y * 0.2) * smoothstep(1.0, 0.7, f + q.z * 0.2);
  return exp(-d * d / (max(step_ * 0.16, t) * max(step_ * 0.16, t))) * ext * step(0.3, q.w) * min(1.0, step_ * 0.16 / t + 0.3);
}

fn arc(p: vec2f, len: f32, k: f32, w: f32, t: f32) -> f32 {
  if (p.x < -w * 2.0 - t || p.x > len + t) { return 0.0; }
  let u = sat(p.x / len); let x = u * len;
  let y = k * x * x / len; let sl = 2.0 * k * u;
  let d = length(vec2f(p.x - x, (p.y - y) * inverseSqrt(1.0 + sl * sl)));
  return line(d, w * (1.0 - 0.9 * u), t) * (1.0 - smoothstep(0.55, 1.0, u));
}
fn arcAt(len: f32, k: f32, u: f32) -> vec3f { let x = u * len; return vec3f(x, k * x * u, atan(2.0 * k * u)); }

fn capillary(p: vec2f, size: f32, s: u32, t: f32, wid: f32, dir: f32) -> f32 {
  let q = p / size;
  let c0 = vec2i(floor(q - 0.5)); var o = 0.0;
  let w = wid / size; let tt = t / size;
  for (var k = 0; k < 4; k++) {
    let c = c0 + vec2i(k & 1, k >> 1); let r = r4(c, s + 2u);
    if (r.w > 0.7) { continue; }
    let an = dir + (r.z - 0.5) * 1.8;
    let a = vec2f(c) + 0.5 + 0.2 * (r.xy - 0.5) - 0.4 * vec2f(cos(an), sin(an));
    let l = rot(q - a, -an);
    if (l.x < -0.05 || l.x > 0.95 || abs(l.y) > 0.6) { continue; }
    let bend = (r.x - 0.5) * 0.7;
    for (var j = 0; j < 3; j++) {
      var l2 = l; var len = 0.85; var kb = bend; var ww = w; var g = smoothstep(0.0, 0.15, l.x);
      if (j > 0) {
        let sg = select(-1.0, 1.0, j == 1); let fj = f32(j - 1); let rj = select(r.y, r.x, j == 1);
        let b = arcAt(0.85, bend, 0.3 + 0.25 * fj + 0.1 * rj);
        l2 = rot(l - b.xy, -(b.z + sg * (0.55 + 0.3 * rj))); len = 0.42 - 0.1 * fj; kb = -sg * 0.4; ww = w * 0.65;
        g = 0.85;
      }
      o = max(o, arc(l2, len, kb, ww, tt) * g);
    }
  }
  return o;
}

var<private> FA: array<vec4f, 16> = array<vec4f, 16>(${fanA});
var<private> FB: array<vec4f, 16> = array<vec4f, 16>(${fanB});

fn fan(p: vec2f, f: i32, s: u32, t: f32) -> vec2f {
  let A = FA[f]; let B = FB[f];
  let d = p - A.xy; let r = length(d);
  if (r > B.x || r < 0.2) { return vec2f(0); }
  var an = atan2(d.y, d.x) - A.z; an -= TAU * floor(an / TAU + 0.5);
  if (abs(an) > A.w * 1.6 + 0.3) { return vec2f(0); }
  var o = vec2f(0);
  let n = i32(B.y);
  let F = r4(vec2i(f, 77), s + 2u);
  for (var k = 0; k < 6; k++) {
    if (k >= n) { break; }
    let q = r4(vec2i(k, f), s); let q2 = r4(vec2i(k, f), s + 1u);
    if (q2.w < 0.12) { continue; }
    let len = B.x * (0.55 + 0.45 * q.y);
    let u = r / len;
    if (u > 1.0) { continue; }

    var h = (f32(k) + 0.5 + (q.x - 0.5) * 1.2) / B.y;
    h = mix(h, h * h, (F.x - 0.5) * 0.8);
    let a0 = (h * 2.0 - 1.0) * A.w;

    let bow = (q.z - 0.5) * 0.16 * u * u;
    let x = (an - a0 - bow) * r;

    let w = (0.18 + 0.2 * q.w * q.w + 0.06 * q.w) * (0.6 + 0.7 * sin(min(u, 0.8) * 2.6));
    if (abs(x) > w * 3.2 + t) { continue; }
    let env = smoothstep(0.3, 1.1, r) * (1.0 - smoothstep(0.45 + 0.25 * q2.x, 1.0, u)) * (0.55 + 0.8 * q2.y) * B.z * vis(w * 3.0, t);

    let sg = select(-1.0, 1.0, q2.z > 0.5);
    let ww = max(w, t * 1.5);
    let y = x * sg / ww;
    let ridge = exp(-(y - 0.7) * (y - 0.7) * 1.6);
    let trough = exp(-(y + 0.6) * (y + 0.6) * 2.6);
    o += vec2f(ridge - 0.35 * trough, trough * 1.25) * env;
  }
  return o;
}

fn pleats(p: vec2f, pitch: f32, s: u32, t: f32) -> vec2f {
  let w = p.y / pitch + 1.3 * vn2(vec2f(p.x * 0.22, p.y / pitch * 0.3), s) + 0.3 * vn2(vec2f(p.x * 0.7, p.y / pitch * 0.6), s + 1u);
  let i = floor(w + 0.5); let d = w - i;
  let r = r4(vec2i(i32(i), 4), s + 2u);
  let on = (0.15 + 0.85 * smoothstep(0.25, 0.6, vn2(vec2f(p.x * (0.35 + 0.4 * r.x) + r.y * 20.0, i * 3.3), s + 3u))) * (0.6 + 0.4 * r.z);
  let e = max(0.16, t * 1.2 / pitch);
  let cr = exp(-d * d / (e * e)) * sqrt(0.16 / e);
  let roll = sin(abs(d) * PI) * 2.0 - 1.27;
  let v = vis(pitch * 0.5, t);
  return vec2f(roll * on, cr * on) * v;
}

fn pleatsAt(uv: vec2f, pid: i32, side: i32, t: f32) -> vec2f {
  var pl = vec2f(0);
  if (pid < 4) {
    let w2 = uv * vec2f(${D.box[2]}.0, ${D.box[3]}.0) + vec2f(${D.box[0]}, ${D.box[1]});
    for (var i = 0; i < 4; i++) { pl += fan(w2, pid * 4 + i, 100u + u32(side) * 31u, t); }
  }
  return pl;
}

fn openWing(q: vec2f, t: f32) -> Detail {
  var o = detailInit();
  let side = i32(q.y >= 8192.0); let uv = vec2f(q.x / 8192.0, (q.y - f32(side) * 8192.0) / (8192.0 * 11.0 / 18.0));
  if (uv.y > 1.0 || uv.y < 0.0) { return o; }
  let lc = vec2i(clamp(uv * vec2f(${LW}.0, ${LH}.0), vec2f(0), vec2f(${LW - 1}.0, ${LH - 1}.0)));
  let L0 = textureLoad(w_lay, lc, 0);
  if (L0.z > 0.9) { return o; }
  let pid = i32(L0.z * 8.0 + 0.5);
  var L = textureSampleLevel(w_lay, sLin, uv, 0.0);
  if (abs(L.z - L0.z) > 0.01) { L = L0; }
  let lodT = max(log2(t / (18.0 / 1024.0)), 0.0);
  let T0 = textureSampleLevel(w_tis, sLin, uv, side, lodT);
  let A = textureSampleLevel(w_tis, sLin, uv, side + 6, lodT);
  let B = textureSampleLevel(w_tis, sLin, uv, side + 8, lodT);
  let near = textureSampleLevel(w_det, sLin, uv, side, 5.0).r;
  let m = uv * vec2f(18.0, 11.0) + f32(side) * 37.0;
  let s = u32(side * 50 + pid * 7);
  let spar = L.w * 4.0; let thick = T0.r;
  let slack = sat(B.g * 1.2 + 0.15);
  g_cavk = 0.15;

  var fp_: vec2f;
  if (pid < 3) {
    let len = PLEN[pid]; let wid = PWID[pid] * max(L.y, 0.08);
    fp_ = vec2f((L.x - 0.5) * wid + 0.25 * L.y * len * (L.x - 0.5), L.y * len);
  }
  else if (pid == 3) { fp_ = vec2f(L.y * 5.2, L.x * 6.6); }
  else { fp_ = m; }

  var h = 0.0; var tone = 1.0; var ves = 0.0; var fib = 0.0;
  let open_ = smoothstep(0.1, 0.6, spar) * (1.0 - smoothstep(0.5, 0.8, thick));

  let zone = 0.45 + 0.55 * smoothstep(0.3, 0.7, vn2(m * 0.5, s + 3u));
  for (var i = 0; i < 2; i++) {
    let two = i == 1; let v = select(1.0, vis(0.05, t) * (0.25 + 0.5 * slack), two);
    if (v <= 0.0) { continue; }
    fib += bundles(fp_ + vec2f(0, select(0.0, 0.02 * sin(fp_.x * 3.0), two)), select(0.3, 0.09, two), s + select(10u, 20u, two), t, select(0.016, 0.008, two)).x * v * zone * open_;
  }

  let rv = vis(0.06, t);
  var cr = 0.0;
  for (var i = 0; i < 2; i++) {
    let two = i == 1; let v = select(rv * sat(slack * 1.3), 0.4 * vis(0.025, t) * sat(slack - 0.3), two) * open_;
    if (v <= 0.0) { continue; }
    cr += rungs(fp_ + select(0.0, 3.1, two), select(0.3, 0.11, two), select(0.07, 0.035, two), s + select(30u, 40u, two), t) * v;
  }

  let feed = sat(near * 9.0 - 0.1) * (1.0 - B.r) * open_;
  let cv1 = vis(0.12, t);
  for (var i = 0; i < 2; i++) {
    let two = i == 1; let v = select(cv1 * 0.8 * step(0.02, feed), vis(0.05, t) * 0.6 * step(0.3, feed), two) * feed;
    if (v <= 0.0) { continue; }
    ves += capillary(m + select(0.0, 5.0, two), select(0.8, 0.45, two), s + select(60u, 70u, two), t, select(0.011, 0.007, two), select(0.6 + f32(pid), 1.4, two)) * v;
  }

  let mv = vis(0.02, t) * open_;
  if (mv > 0.0) {
    fib += bundles(fp_ + vec2f(1.7, 0.01 * sin(fp_.x * 7.0)), 0.035, s + 140u, t, 0.004).x * mv * 0.45 * zone;
    cr += rungs(fp_ + 7.7, 0.05, 0.022, s + 150u, t) * mv * 0.5 * sat(slack);
    ves += capillary(m + 11.0, 0.25, s + 160u, t, 0.004, 2.2 + f32(pid)) * mv * 0.5 * (0.3 + 0.7 * feed);
  }

  let fv = vis(0.03, t);
  var fl = 0.0;
  if (fv > 0.0) {
    let c = dots(m / 0.2, s + 80u, 0.8); let drift = smoothstep(0.6, 0.8, vn2(m * 0.8, s + 81u) + 0.3 * (A.b - 0.5));
    fl = edge((0.06 + 0.12 * g_id.w - length(c)) * 0.2, t) * step(g_id.z, drift * 0.6) * fv;
  }

  let pv = vis(0.05, t);
  let hug = (1.0 - smoothstep(0.1, 0.45, spar + 0.2 * (vn2(m * 3.0, 9u) - 0.5))) * select(1.0, 0.0, pid == 3 && L.x < 0.5);
  if (pv > 0.0 && hug > 0.0) {
    let c = cells(m / 0.06, s + 90u, 0.9); let d = sqrt(sat(c.x * 3.0));
    h += (d - 0.65) * 0.005 * pv * hug; tone *= 1.0 + (d - 0.65) * 0.3 * pv * hug;
  }

  let farv = select(smoothstep(0.006, 0.03, t), 0.5, g_form);
  let pk = mix(0.3, 1.0, farv) * smoothstep(0.05, 0.45, spar) * (1.0 - 0.5 * smoothstep(0.6, 0.9, thick));
  var pl = vec2f(0);
  if (pk > 0.0) { pl = pleatsAt(uv, pid, side, t); }

  let midp = smoothstep(0.45, 0.8, L.y) * (1.0 - smoothstep(0.15, 0.45, abs(L.x - 0.5)));
  let taut = select(max(midp, smoothstep(0.8, 0.97, L.y)), smoothstep(0.8, 0.98, L.y) * 0.8, pid == 3);
  pl = clamp(pl, vec2f(-1.2), vec2f(1.3)) * 0.3 * pk * (1.0 - 0.65 * taut) * (0.8 + 0.4 * sat(B.g * 1.5));
  h += pl.x * 0.11 - pl.y * 0.07;
  tone *= 1.0 + 0.65 * pl.x - 0.5 * pl.y;
  fib += pl.y * 0.4;

  let mot = (vn2(fp_ * vec2f(0.35, 1.1), s + 111u) - 0.5) * 1.6 + (vn2(fp_ * vec2f(0.9, 2.4), s + 112u) - 0.5) * 0.6;
  tone *= 1.0 + mix(0.5, 1.0, farv) * open_ * 0.1 * mot + 0.07 * farv * open_;
  h += fib * 0.004 - cr * 0.004 + ves * 0.0015;
  tone *= (1.0 + 0.03 * open_ * zone) * (1.0 - 0.22 * fib) * (1.0 - 0.2 * cr) * (1.0 + 0.03 * slack * rv) * (1.0 - 0.35 * fl) ;
  tone *= 1.0 + 0.06 * feed * cv1 + 0.03 * open_ * zone;
  o.height = h; o.color = vec3f(tone); g_aux = clamp(ves - 0.6 * fib, -1.0, 1.0);
  return o;
}

fn drape(p: vec2f, pitch: f32, len: f32, s: u32, t: f32, amt: f32) -> vec2f {
  let w = p.y / pitch + 1.3 * vn2(vec2f(p.x / (len * 1.5), p.y / pitch * 0.3), s) + 0.35 * vn2(vec2f(p.x / len * 3.0, p.y / pitch), s + 1u);
  let i = floor(w + 0.5); let d = (w - i) * pitch;
  let r = r4(vec2i(i32(i), 2), s + 2u);
  let on = smoothstep(0.55 - 0.45 * amt, 0.8 - 0.45 * amt, vn2(vec2f(p.x / (len * (0.6 + 0.8 * r.x)) + r.y * 30.0, i * 4.1), s + 3u));
  let wid = pitch * (0.07 + 0.06 * r.z);
  let e = max(wid, t);
  let val = exp(-d * d / (e * e)) * (wid / e * 0.6 + 0.4) * on;
  let roll = (sqrt(sat(abs(d) / (pitch * 0.5))) - 0.7) * on;
  return vec2f(val, roll);
}

fn foldWing(q: vec2f, t: f32) -> Detail {
  var o = detailInit();
  let strip = clamp(i32(floor(q.y / 1024.0)), 0, 7); let side = strip / 4; let pid = strip % 4;
  let fu = vec2f(q.x / 8192.0, clamp((q.y - f32(strip) * 1024.0) / 1024.0, 0.0, 1.0));
  let p = fu * vec2f(11.0, 1.375);
  let tuv = vec2f(fu.x, (f32(pid) + clamp(fu.y, 0.03, 0.97)) * 0.25);
  let lodT = max(log2(t / (11.0 / 1024.0)), 0.0);
  let F = textureSampleLevel(w_tis, sLin, tuv, side + 10, lodT);
  let Hh = textureSampleLevel(w_tis, sLin, tuv, side + 12, lodT);
  let s = u32(strip) * 101u + 7u;
  let edgeD = select(min(p.y, 1.375 - p.y), 1.375 - p.y, pid == 3);
  g_cavk = 0.25;
  var h = 0.0; var tone = 1.0; var sheen = 0.0;

  let zone = 0.5 + 0.5 * vn2(p * vec2f(0.4, 1.5), s);
  let c1 = drape(p + vec2f(0, 0.04 * p.x), 0.26, 2.2, s + 1u, t, 0.5 * zone + 0.15);
  let farv = select(smoothstep(0.006, 0.03, t), 0.5, g_form);
  h += (c1.y * 0.035 - c1.x * 0.012) * (1.0 + 0.6 * farv);
  tone *= 1.0 + (0.4 * c1.y - 0.3 * c1.x + 0.07 + 0.12 * farv) * (1.0 + 0.6 * farv); sheen += c1.y * 1.2 - c1.x;

  let v2 = vis(0.05, t);
  if (v2 > 0.0) {
    let c2 = drape(p, 0.08, 0.8, s + 11u, t, 0.6 * smoothstep(0.35, 0.7, vn2(p * vec2f(0.6, 2.5), s + 12u))) * v2;
    h += c2.y * 0.007 - c2.x * 0.003; tone *= 1.0 + 0.2 * c2.y - 0.18 * c2.x + 0.02 * v2; sheen += c2.y - 0.6 * c2.x;
  }

  for (var k = 0; k < 4; k++) {
    let top = k < 2; if (pid == 3 && top) { continue; }
    let kk = KN[select(min(pid + 1, 3), pid, top)]; let kv = select(kk.x, kk.y, (k & 1) == 1);
    let d = vec2f(p.x - kv * 11.0 + 0.2, select(1.375 - p.y, p.y, top));
    if (d.x < 0.0 || d.x > 2.6 || d.y > 0.9) { continue; }
    let q2 = vec2f(d.x, d.y - d.x * (0.22 + 0.25 * d.y));
    let fan = drape(q2, 0.13, 0.9, s + 20u + u32(k) * 5u, t, 0.6);
    let env = smoothstep(0.0, 0.5, d.x) * (1.0 - smoothstep(1.2, 2.6, d.x)) * (1.0 - smoothstep(0.3, 0.9, d.y));
    h += (fan.y * 0.012 - fan.x * 0.004) * env; tone *= 1.0 + (0.2 * fan.y - 0.14 * fan.x + 0.01) * env;
    sheen -= 0.5 * fan.x * env;
  }

  let v3_ = vis(0.05, t);
  if (v3_ > 0.0) {
    let mid = smoothstep(0.2, 0.5, edgeD) * smoothstep(0.45, 0.7, vn2(p * vec2f(0.7, 2.0), s + 60u));
    let cr = rungs(p + vec2f(0.03 * sin(p.y * 20.0), 0), 0.12, 0.09, s + 61u, t) * v3_ * mid * 0.15;
    h -= cr * 0.003; tone *= 1.0 - 0.12 * cr; sheen -= 0.3 * cr;
  }

  let v4 = vis(0.03, t);
  if (v4 > 0.0) {
    let wq = p / vec2f(0.07, 0.035) + vec2f(vn2(p * 9.0, s + 71u), vn2(p * 11.0, s + 72u)) * 1.2;
    let c = cells(wq, s + 70u, 1.0); let d = smoothstep(0.0, 0.35, c.x);
    let gk = v4 * (0.25 + 0.6 * (1.0 - smoothstep(0.1, 0.6, edgeD))) * (0.4 + 0.8 * vn2(p * 2.0, s + 73u));
    h += (d - 0.75) * 0.002 * gk; tone *= 1.0 + (d - 0.75) * 0.14 * gk; sheen += (d - 0.75) * 0.6 * gk;

    let v5 = vis(0.015, t);
    if (v5 > 0.0) {
      let c3 = drape(p + 3.3, 0.03, 0.35, s + 90u, t, 0.5) * v5; h += c3.y * 0.002 - c3.x * 0.001;
      tone *= 1.0 + 0.12 * c3.y - 0.12 * c3.x + 0.01 * v5;
    }
  }

  h += Hh.r * 0.006; tone *= 1.0 - 0.12 * Hh.r;

  let dv = vis(0.02, t);
  var dust = 0.0;
  if (Hh.g > 0.03) {
    let c = dots(p / 0.025, s + 80u, 0.9);
    let grain = edge((0.2 + 0.25 * g_id.w - length(c)) * 0.025, t) * step(g_id.z, Hh.g * 1.2 + c1.x * 0.5);
    dust = mix(Hh.g * 0.3, grain, dv);
    tone *= 1.0 + 0.5 * dust - 0.12 * Hh.g; sheen -= dust;
  }
  o.height = h; o.color = vec3f(tone); g_aux = clamp(sheen * 0.8, -1.0, 1.0);
  return o;
}

fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  if (part == 1u) { return openWing(g_q, texel); }
  return foldWing(g_q, texel);
}`;
