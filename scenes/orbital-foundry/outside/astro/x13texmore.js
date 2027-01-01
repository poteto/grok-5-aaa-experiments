import { tex4On, tex4Kit, tex4Q, tex4Cost } from '../x13/tex4/x13tex4.js';
const G = globalThis,
  ONE = Symbol.for('of.oneCall');
const on = tex4On && !G.__texkitReg?.sealed && !G.__streamReg?.sealed && typeof G[ONE] === 'function';
const W = (s) => s.replace(/@/g, 'x13texmore_');

const GEN = W(`
fn @h(c: vec2i, n: vec2i, s: u32) -> vec3f {
let w = vec2u(((c % n) + n) % n);
var a = (w.x * 1597334677u) ^ (w.y * 3812015391u) ^ (s * 2798796415u);
a = (a ^ (a >> 15u)) * 2246822519u; a = (a ^ (a >> 13u)) * 3266489917u; a ^= a >> 16u;
return vec3f(vec3u(a, a >> 10u, a >> 20u) & vec3u(1023u)) / 1023.0;
}
fn @n(p: vec2f, n: vec2i, s: u32) -> f32 {
let g = p * vec2f(n) / 128.0; let c = vec2i(floor(g)); let f = fract(g); let u = f * f * (3.0 - 2.0 * f);
return mix(mix(@h(c, n, s).x, @h(c + vec2i(1, 0), n, s).x, u.x), mix(@h(c + vec2i(0, 1), n, s).x, @h(c + vec2i(1, 1), n, s).x, u.x), u.y) - 0.5;
}
fn @k(size: f32, t: f32) -> f32 { return 1.0 - smoothstep(size * 0.22, size * 0.6, t); }
fn @box(p: vec2f, b: vec2f, t: f32) -> f32 { let d = abs(p) - b; let e = max(max(d.x, d.y), 0.0) + min(max(d.x, d.y), 0.0); return saturate(0.5 - e / max(t, 0.05)); }
fn @web(p: vec2f, t: f32) -> vec2f {
let wob = @n(p, vec2i(8, 8), 1u);
let q = p + vec2f(wob * 0.3, wob * 0.25);
let fy = fract(q.y) - 0.5;
let hc = @h(vec2i(i32(floor(q.y)), 3), vec2i(128, 8), 2u);
let ph = (q.x + q.y) / 3.2;
let tw = 0.5 + 0.5 * sin(ph * 6.2832);
let prof = cos(fy * 3.14159);
let kw = @k(1.6, t); let kr = @k(2.4, t);
let along = 0.5 - 0.5 * cos(select(q.x, q.y, p.y < 40.0) * 3.1416);
var H = (along - 0.5) * 0.16 * kr + (tw - 0.5) * 0.16 * @k(3.2, t) + (prof * (0.4 + 0.6 * tw) - 0.45) * 0.16 * kw;
var tone = (hc.y - 0.5) * 0.04 * kw;
let cr = @n(p + vec2f(wob * 4.0, 0.0), vec2i(8, 6), 5u);
H += cr * 0.3 * @k(10.0, t);
tone += @n(p, vec2i(4, 32), 6u) * 0.05 + @n(p, vec2i(64, 128), 7u) * 0.04 * @k(1.2, t);
if (p.y < 64.0) {
let far = p.y < 40.0;
let y = abs(p.y - select(52.0, 20.0, far));
let sd = y - select(6.8, 10.5, far);
let ks = @k(2.5, t);
let sp = (fract(p.x / 3.2) - 0.5) * 3.2;
let d = length(vec2f(max(abs(sp) - 0.9, 0.0), sd)) - 0.32;
let th = (1.0 - smoothstep(-0.1, 0.2 + t * 0.5, d)) * ks;
let gr = exp(-sd * sd) * @k(3.0, t);
let e = abs(sp) - 1.6;
let hole = exp(-(e * e + sd * sd) * 4.0) * ks;
H = H * (1.0 - 0.7 * gr) - 0.16 * gr - 0.12 * hole + th * 0.4;
tone += th * 0.1 - 0.05 * gr - 0.08 * hole;
}
return vec2f(H, tone + H * 0.4);
}
fn @text(q: vec2f, len: f32, s: u32, t: f32) -> f32 {
if (q.x < 0.0 || q.x > len || q.y < 0.0 || q.y > 1.0) { return 0.0; }
let cx = q.x / 0.78; let ci = i32(floor(cx)); let f = vec2f(fract(cx) / 0.8, q.y);
let wd = @h(vec2i(ci / 5, 1), vec2i(4096), s);
if (ci % 5 == i32(wd.x * 2.0) + 3 || f.x > 1.0) { return 0.0; }
let b = vec2i(floor(f * vec2f(3.0, 5.0)));
let r = @h(vec2i(ci * 4 + b.x, b.y), vec2i(4096), s + 1u).x;
let on = select(step(0.5, r), 1.0, (b.x == 0 && r < 0.8) || (b.y == 4 && r < 0.6));
return mix(0.4, on, @k(0.4, t));
}
fn @page(p: vec2f, t: f32) -> vec2f {
let grain = @n(p, vec2i(128), 21u) * @k(1.0, t);
let q = p - 8.0;
let e = min(min(q.x, 70.0 - q.x), min(q.y, 90.0 - q.y));
let tt = t / 2.2;
var ink = 0.0;
let hd = @box(q - vec2f(35.0, 81.0), vec2f(30.0, 4.0), t);
ink = hd * (1.0 - @text((q - vec2f(8.0, 79.6)) / 2.8, 11.0, 3u, t / 2.8));
let ry = (75.0 - q.y) / 5.6; let ri = floor(ry); let fy = (1.0 - fract(ry)) * 5.6;
if (ry >= 0.0 && ry < 9.0) {
let hr = @h(vec2i(i32(ri), 9), vec2i(64), 23u);
let b = vec2f(q.x - 8.0, fy - 2.8);
let bx = @box(b, vec2f(1.5), t) - @box(b, vec2f(1.05), t) * step(0.3, hr.z);
let tx = @text((vec2f(q.x - 12.0, fy - 1.7)) / 2.2, 9.0 + hr.x * 8.0, u32(ri) * 7u + 30u, tt);
let vl = @text((vec2f(q.x - 54.0, fy - 1.7)) / 2.2, 3.0 + hr.y * 2.0, u32(ri) * 7u + 90u, tt);
let rule = @box(vec2f(q.x - 35.0, fy - 0.2), vec2f(30.0, 0.12), t) * 0.5;
ink = max(max(bx, tx), max(vl, rule));
}
let cb = q - vec2f(35.0, 14.0);
let fr = @box(cb, vec2f(30.0, 8.0), t) - @box(cb, vec2f(29.4, 7.4), t);
let cy = (cb.y + 6.0) / 4.2; let ci = floor(cy);
var ct = 0.0;
if (cy >= 0.0 && cy < 3.0) { ct = @text(vec2f(cb.x + 27.0, fract(cy) * 4.2 - 1.0) / 2.2, select(24.0, 15.0, ci == 0.0), u32(ci) * 5u + 200u, tt); }
ink = saturate(max(ink, max(fr, ct)));
let rim = 1.0 - smoothstep(1.0, 2.5, e);
let H = rim * 0.3 + @n(p, vec2i(4), 24u) * 0.5 + grain * 0.04 + ink * 0.06;
return vec2f(H, (1.0 - 0.8 * ink) * (1.0 + grain * 0.04) - 1.0);
}
fn @webF(p: vec2f, t: f32) -> vec2f {
let wob = @n(p, vec2i(8, 8), 1u);
let near = p.y < 40.0;
let q = select(p, p.yx, near) + vec2f(wob * 2.0, 0.0);
let kr = @k(10.0, t) * select(1.0, 0.5, p.y > 64.0);
let amp = 0.65 + 0.7 * @n(p, vec2i(6, 8), 8u);
let rib = (0.7 * cos(q.x / 6.4 * 6.2832) + 0.45 * cos((q.x + q.y) / 8.0 * 6.2832)) * amp * kr;
let cr = @n(p + vec2f(wob * 6.0, 0.0), vec2i(8, 6), 5u);
var H = rib * 0.75 + cr * 1.4;
var tone = rib * 0.12 + cr * 0.14 + @n(p, vec2i(4, 16), 6u) * 0.1;
if (p.y < 64.0) {
let sd = abs(p.y - select(52.0, 20.0, near)) - select(6.8, 10.5, near);
let wd = max(1.0, t * 0.6);
let gr = exp(-sd * sd / (wd * wd)) * min(1.0, 1.3 / wd);
H = H * (1.0 - gr) - gr * 1.0;
tone -= (gr - 0.12) * 0.13;
}
return vec2f(H, tone);
}
fn @bar(q: vec2f, len: f32, s: u32, t: f32) -> f32 {
let cw = 8.0; let c = floor(q.x / cw); let h = @h(vec2i(i32(c), 1), vec2i(64), s);
let l = min(cw - 2.0 - h.x * 2.5, len - c * cw);
if (l <= 0.0) { return 0.0; }
return @box(vec2f(q.x - c * cw - l * 0.5, q.y), vec2f(l * 0.5, 1.4), t);
}
fn @pageF(p: vec2f, t: f32) -> vec2f {
let q = p - 8.0;
var ink = @box(q - vec2f(35.0, 81.0), vec2f(30.0, 4.0), t) * (1.0 - 0.5 * @bar(q - vec2f(8.0, 81.0), 30.0, 3u, t));
let ry = (75.0 - q.y) / 5.6; let ri = floor(ry); let fy = (1.0 - fract(ry)) * 5.6 - 2.8;
if (ry >= 0.0 && ry < 9.0) {
let hr = @h(vec2i(i32(ri), 9), vec2i(64), 23u);
let bx = @box(vec2f(q.x - 8.0, fy), vec2f(1.6), t) * select(0.55, 1.0, hr.z < 0.3);
let tx = @bar(vec2f(q.x - 12.0, fy), (9.0 + hr.x * 8.0) * 2.2, u32(ri) * 7u + 30u, t);
let vl = @bar(vec2f(q.x - 54.0, fy), (3.0 + hr.y * 2.0) * 2.2, u32(ri) * 7u + 90u, t);
ink = max(bx, max(tx, vl) * 0.9);
}
let cb = q - vec2f(35.0, 14.0);
let fr = @box(cb, vec2f(30.0, 8.0), t) - @box(cb, vec2f(28.8, 6.8), t);
let cy = (cb.y + 6.0) / 4.2; let ci = floor(cy);
var ct = 0.0;
if (cy >= 0.0 && cy < 3.0) { ct = @bar(vec2f(cb.x + 27.0, (fract(cy) - 0.5) * 4.2), select(52.0, 33.0, ci == 0.0), u32(ci) * 5u + 200u, t) * 0.9; }
ink = saturate(max(ink, max(fr, ct)));
return vec2f(@n(p, vec2i(4), 24u) * 0.5, (1.0 - 0.8 * ink) * 1.12 - 1.0);
}
fn @gen(uv: vec2f, texel: f32, layer: u32) -> TxD {
var d = tx_d(); let p = uv * 1000.0; let t = texel * 1000.0; var r: vec2f;
let xf = smoothstep(0.6, 1.0, t); var c = 0.0;
if (xf < 1.0) { if (layer == 0u) { r = @web(p, t); } else { r = @page(p, t); } c = r.x * 0.6; }
if (xf > 0.0) { var g: vec2f; if (layer == 0u) { g = @webF(p, t); g.y = (1.0 + g.y) * 1.025 - 1.0; } else { g = @pageF(p, t); } r = mix(r, g, xf); c = mix(c, g.x * 0.2, xf); }
d.height = r.x * 0.001; d.rough = clamp(c, -0.5, 0.5);
d.color = vec3f(max(1.0 + r.y, 0.0));
return d;
}`);
const LIB = W(`
fn @apply(o0: MkOut, i: MkIn, V: vec3f, x: MkExtra) -> MkOut {
var o = o0;
let kind = x.user.x & 255u; let vr = (x.user.x >> 8u) & 255u;
if (!(kind == 5u || (kind == 6u && vr == 5u))) { return o; }
let q = smoothstep(0.0, 0.6, ${tex4Q});
if (q <= 0.0) { return o; }
let la = length(i.dpx); let lb = length(i.dpy);
let f = max(max(sqrt(la * lb), max(la, lb) * 0.4), 2e-5);
let w = q * (1.0 - smoothstep(0.003, 0.0045, f));
if (w <= 0.0) { return o; }
let pk = unpack4x8unorm(x.user.y); let base = pk.rgb * pk.rgb * i.tint;
var uv = i.uv; var dx = i.duvx; var dy = i.duvy; var T = i.tangent; var B = i.btan;
var lay = 0u; var c0 = base * 1.04; var n0 = i.ng; var kn = 1.1;
if (kind == 5u) {
var sw = true; var off = 0.07;
if (pk.r < 0.62) { off = 0.02; }
else if (uv.y > 0.066 && uv.y < 0.122) { sw = false; off = select(0.052 - 0.0895, 0.09 - 0.112, uv.y > 0.104); }
if (sw) { uv = uv.yx; dx = dx.yx; dy = dy.yx; T = i.btan; B = i.tangent; }
uv += vec2f(i.seed * 0.37, off);
} else {
lay = 1u; let s = vec2f(0.07, 0.09); uv = uv * s + 0.008; dx *= s; dy *= s;
c0 = base; n0 = o.s.n; kn = 0.6;
}
let lx = length(dx); let ly = length(dy); let gl = sqrt(lx * ly);
if (!(gl > f * 0.2 && gl < f * 4.0)) { dx = vec2f(f, 0.0); dy = dx.yx; }
else { dx *= min(1.0, 2.0 * ly / lx); dy *= min(1.0, 2.0 * lx / ly); }
let r = tx_streamLayer(TX_texmore_trim, uv, lay, dx, dy);
o.s.albedo = min(mix(o.s.albedo, c0 * r.color.g, w), vec3f(0.95));
let nn = normalize(mix(o.s.n, n0, w) + (T * r.n.x + B * r.n.y) * (w * kn / max(r.n.z, 0.5)));
o.s.n = normalize(nn + V * max(0.05 - dot(nn, V), 0.0));
let cav = saturate(-r.rough * 5.0) * w * select(1.0, 0.0, lay == 1u);
o.s.cavity *= 1.0 - 0.4 * cav; o.occl *= 1.0 - 0.3 * cav;
o.selfShadow = max(o.selfShadow, cav * 0.3);
return o;
}`);
if (on) {
  tex4Kit.streamSurface('texmore.trim', {
    tile: 0.128,
    texel: 0.000125,
    layers: 2,
    pack: 'lean',
    resident: false,
    need: 40,
    entry: 'x13texmore_gen',
    detail: GEN,
  });
  tex4Cost('texmore', { lock: 0.02, work: 0.03, close: 0.05, 'work-2': 0.04 });
  let last = null,
    out = null;
  const splice = (w) => {
    if (w === last) return out;
    last = w;
    out = w;
    if (typeof w !== 'string' || w.includes('x13texmore_eval')) return w;
    const m = /== 90u\) \{ return (\w+)\(i, V, x\);/.exec(w);
    if (!m) return w;
    const def = `fn ${m[1]}(`;
    if (!w.includes(def)) return w;
    return (out =
      w.replace(def, 'fn x13texmore_eval(') +
      LIB +
      `fn ${m[1]}(i: MkIn, V: vec3f, x: MkExtra) -> MkOut { return x13texmore_apply(x13texmore_eval(i, V, x), i, V, x); }\n`);
  };
  const one = G[ONE];
  G[ONE] = (...a) => {
    const r = one(...a),
      S = G.__surfFinish,
      d = S && Object.getOwnPropertyDescriptor(S, 'wgsl');
    if (d?.configurable && !S.__texmore) {
      S.__texmore = 1;
      let cur = d.value;
      Object.defineProperty(S, 'wgsl', {
        configurable: true,
        enumerable: true,
        get() {
          return splice(d.get ? d.get.call(this) : cur);
        },
        set(v) {
          if (d.set) d.set.call(this, v);
          else cur = v;
        },
      });
    }
    return r;
  };
}
