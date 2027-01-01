import { U, B } from '../frame/base.js';

const TAPS = [0, 1, 2].flatMap((j) => [0, 1, 2].map((i) => [i, j]));
const each = (f) => TAPS.map(([i, j, t = '' + i + j]) => f(i, j, t)).join('\n');
const fold = (f) => TAPS.slice(1).reduce((a, [i, j]) => `${f}(${a}, z${i}${j})`, 'z00');
const RIM = (col) => `  var zout = zn;
if (P.lens.y * (zhi - zlo) > 1.0) {
  let mid = 0.5 * (zhi + zlo); var cn = vec4f(0.0); var cf = vec4f(0.0); var zs = vec2f(0.0);
  ${each((i, j, t) => `    { let w2 = vx[${i}] * vy[${j}]; let e = vec4f(c${t} * w2, w2); let f = z${t} * w2; if (z${t} > mid) { cn += e; zs.x += f; } else { cf += e; zs.y += f; } }`)}
  let gn = zs.x / cn.a; let gf = zs.y / cf.a;
  let zr = (${TAPS.map(([i, j]) => `z${i}${j} * wx[${i}] * wy[${j}]`).join(' + ')}) / max(ws, 1e-5);
  zout = rimDepth(${col}, cn, cf, zs, saturate((zr - gf) / max(gn - gf, 1e-6)));
}`;

export const TAAU =
  U(0) +
  B(['src', 'hist', 'mv', 'sm:s', 'J:vec4f']) +
  /* wgsl */ `
fn tm(c: vec3f) -> vec3f { return c / (1.0 + lum(c)); }
fn itm(c: vec3f) -> vec3f { return c / max(1.0 - lum(c), 0.02); }
fn ycc(c: vec3f) -> vec3f {
  return vec3f(dot(c, vec3f(0.25, 0.5, 0.25)), dot(c, vec3f(0.5, 0.0, -0.5)), dot(c, vec3f(-0.25, 0.5, -0.25)));
}
fn rgb(c: vec3f) -> vec3f { return vec3f(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
fn catmull(uv: vec2f) -> vec3f {
  let sz = P.outr.xy; let sp = uv * sz; let t1 = floor(sp - 0.5) + 0.5; let f = sp - t1;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2; let t0 = (t1 - 1.0) / sz; let t3 = (t1 + 2.0) / sz; let t12 = (t1 + w2 / w12) / sz;
  var r = textureSampleLevel(hist, sm, vec2f(t12.x, t0.y), 0.0).rgb * w12.x * w0.y;
  r += textureSampleLevel(hist, sm, vec2f(t0.x, t12.y), 0.0).rgb * w0.x * w12.y;
  r += textureSampleLevel(hist, sm, t12, 0.0).rgb * w12.x * w12.y;
  r += textureSampleLevel(hist, sm, vec2f(t3.x, t12.y), 0.0).rgb * w3.x * w12.y;
  r += textureSampleLevel(hist, sm, vec2f(t12.x, t3.y), 0.0).rgb * w12.x * w3.y;
  return max(r / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y), vec3f(0.0));
}

fn rimDepth(col: vec3f, cn: vec4f, cf: vec4f, zs: vec2f, cover: f32) -> f32 {
  let gn = zs.x / max(cn.a, 1e-6); let gf = zs.y / max(cf.a, 1e-6); let focus = 1.0 / max(P.lens.x, 0.05);
  if (gn > focus && gn - focus >= abs(gf - focus)) { return 1.0 / gn; }
  let far = cf.rgb / max(cf.a, 1e-6); let d = cn.rgb / max(cn.a, 1e-6) - far; let dd = dot(d, d);
  var a = smoothstep(0.1, 0.6, mix(cover, saturate(dot(col - far, d) / max(dd, 1e-6)), saturate(dd * 60.0 - 0.5)));
  if (P.lens.y * min(gn - focus, focus - gf) > 2.0) { a = step(0.5, a); }
  return min(1.0 / mix(gf, gn, a), 60000.0);
}
@fragment fn fs(i: FSOut) -> @location(0) vec4f {
  let sp = i.uv * P.res.xy + J.xy;
  let base = vec2i(floor(sp)); let mx = vec2i(P.res.xy) - 1;
  let up = P.outr.x / P.res.x;
  var acc = vec3f(0.0); var ws = 0.0; var wide = vec3f(0.0); var ww = 0.0; var m1 = vec3f(0.0); var m2 = vec3f(0.0);
  var conf = 0.0;
  var zn = 1e9; var zq = base;
  let o3 = vec3f(-1.0, 0.0, 1.0); let d0 = (vec2f(base) + 0.5) - sp;
  let qx = clamp(vec3i(base.x) + vec3i(-1, 0, 1), vec3i(0), vec3i(mx.x));
  let qy = clamp(vec3i(base.y) + vec3i(-1, 0, 1), vec3i(0), vec3i(mx.y));
  let dx = (o3 + d0.x) * (o3 + d0.x); let dy = (o3 + d0.y) * (o3 + d0.y);
  let wx = exp(-2.6 * up * up * dx); let wy = exp(-2.6 * up * up * dy); let vx = exp(-2.0 * dx);
  let vy = exp(-2.0 * dy);
  ws = dot(wx, vec3f(1.0)) * dot(wy, vec3f(1.0)); ww = dot(vx, vec3f(1.0)) * dot(vy, vec3f(1.0)); conf = wx.y * wy.y;
  ${each(
    (
      i,
      j,
      t,
    ) => `  let s${t} = textureLoad(src, vec2i(qx[${i}], qy[${j}]), 0); let c${t} = tm(s${t}.rgb); let z${t} = 1.0 / max(s${t}.a, 0.05);
{ let w = wx[${i}] * wy[${j}]; let w2 = vx[${i}] * vy[${j}];
  acc += c${t} * w; wide += c${t} * w2; let yc = ycc(c${t}); m1 += yc; m2 += yc * yc;${(i + j) % 2 || i === 1 ? ` if (s${t}.a < zn) { zn = s${t}.a; zq = vec2i(qx[${i}], qy[${j}]); }` : ''} }`,
  )}
  let zhi = ${fold('max')}; let zlo = ${fold('min')};
  wide /= ww; m1 /= 9.0; let sd = sqrt(max(m2 / 9.0 - m1 * m1, vec3f(0.0)));
  let cur = acc / max(ws, 1e-5);
  let v = textureLoad(mv, zq, 0).xy; let uv = i.uv + v;
  if (P.fr.y > 0.5 || any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) {
    ${RIM('wide')}
    return vec4f(itm(wide), zout);
  }
  let speed = length(v * P.outr.xy);
  var h = ycc(tm(catmull(uv)));
  let ext = max(sd * mix(1.35, 0.9, saturate(speed / 20.0)), vec3f(0.004));
  let o = h - m1; let a = abs(o / ext); let ma = max(a.x, max(a.y, a.z));
  if (ma > 1.0) { h = m1 + o / ma; }
  let hr = rgb(h);
  let k = clamp(max(0.16, 1.2 / (P.fr.x + 1.0)) * conf * up * mix(1.0, 1.4, saturate(speed / 30.0)), 0.0, 0.6);
  let outc = mix(hr, mix(wide, cur, saturate(conf * 4.0)), k);
  ${RIM('max(outc, vec3f(0.0))')}
  return vec4f(max(itm(outc), vec3f(0.0)), zout);
}`;
