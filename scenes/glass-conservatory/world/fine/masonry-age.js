export const CAN = { x: 3.6, y: 0, z: -0.83, a: -0.25, r: 0.1 };

const f = (v) => (+v).toFixed(5);

export const age = /* wgsl */ `
fn ma_n(p: vec2f, s: u32) -> f32 { return st_gnoise(p, 0, s); }
fn ma_fb(p: vec2f, z0: f32, oct: i32, s: u32) -> f32 {
  var v = 0.0; var a = 0.5; var z = z0; var q = p;
  for (var i = 0; i < oct; i++) {
    v += a * ma_n(q / z, s + u32(i) * 17u); q = mat2x2f(0.8, 0.6, -0.6, 0.8) * q; z *= 0.5; a *= 0.55;
  }
  return v;
}
fn ma_f(p: vec2f, s: u32) -> f32 {
  let i = floor(p); let f = p - i; let c = vec2i(i);
  let a = st_h1(c, s); let b = st_h1(c + vec2i(1, 0), s); let d = st_h1(c + vec2i(0, 1), s);
  let e = st_h1(c + vec2i(1, 1), s);
  if (f.x + f.y < 1.0) { return a + (b - a) * f.x + (d - a) * f.y - 0.5; }
  return e + (d - e) * (1.0 - f.x) + (b - e) * (1.0 - f.y) - 0.5;
}
fn ma_band(x: f32, c: f32, w: f32, s: f32) -> f32 { return 1.0 - smoothstep(w, w + s, abs(x - c)); }

fn ma_dent(p: vec2f, c: vec2f, r: vec2f, depth: f32, ang: f32) -> f32 {
  let o = st_rot(ang) * (p - c) / r;
  let k = length(o) * (1.0 + 0.15 * ma_n(o * 1.2 + c * 10.0, 420u));
  let dish = saturate(1.0 - k * k);
  return -depth * dish * dish * (1.0 + 0.5 * k);
}

fn ma_can(p: vec2f) -> Detail {
  var d = detailInit();
  let x = p.x - 0.5; let y = p.y - 0.1; let q = vec2f(x, y);
  let n1 = ma_fb(q, 0.09, 3, 421u); let n2 = ma_fb(q + 3.0, 0.03, 3, 422u);
  let streak = ma_n(vec2f(x / 0.022, y / 0.25), 423u) + 0.4 * ma_n(vec2f(x / 0.01, y / 0.12), 424u);
  let body = smoothstep(0.015, 0.03, y) * (1.0 - smoothstep(0.22, 0.235, y));

  var h = 0.0;
  h += ma_dent(q, vec2f(-0.2, 0.12), vec2f(0.06, 0.05), 0.012, 0.35);
  h += ma_dent(q, vec2f(-0.09, 0.105), vec2f(0.035, 0.035), 0.008, -0.4);
  h += ma_dent(q, vec2f(-0.15, 0.205), vec2f(0.04, 0.02), 0.005, 0.1);
  h += ma_dent(q, vec2f(0.16, 0.12), vec2f(0.06, 0.05), 0.012, -0.2);
  h += ma_dent(q, vec2f(0.25, 0.1), vec2f(0.035, 0.035), 0.008, 0.6);
  h += 0.001 * ma_fb(q, 0.08, 2, 425u);
  h *= body;

  let bead = max(max(ma_band(y, 0.06, 0.003, 0.008), ma_band(y, 0.178, 0.003, 0.008)), max(ma_band(y, 0.234, 0.006, 0.01), ma_band(y, 0.01, 0.006, 0.01)));
  let jag = ma_f(q / 0.014, 426u) + 0.5 * ma_f(q / 0.006, 427u) + 0.25 * ma_f(q / 0.0035, 429u);
  let sq = st_rot(0.25) * (q - vec2f(-0.13, 0.15));
  let scrape = (1.0 - smoothstep(0.5, 1.0, length(sq / vec2f(0.06, 0.018)))) * (0.6 + 0.8 * ma_n(vec2f(sq.x / 0.05, sq.y / 0.006), 428u));
  let sq2 = st_rot(-0.3) * (q - vec2f(0.2, 0.14));
  let scrape2 = 1.0 - smoothstep(0.5, 1.0, length(sq2 / vec2f(0.05, 0.016)));
  let wf = max(bead * 0.7, max(scrape, scrape2) * 0.75) + n1 * 0.8 + jag * 0.5;
  let worn = smoothstep(0.5, 0.8, wf);

  let fade = saturate(smoothstep(0.08, 0.2, y + n1 * 0.15) * (0.5 + 0.7 * smoothstep(-0.3, 0.3, n1 + n2 * 0.4)));
  let near0 = exp(-x * x / 0.015) + 0.8 * exp(-(x + 0.24) * (x + 0.24) / 0.004) + 0.5 * exp(-(x + 0.12) * (x + 0.12) / 0.002);
  let lime = smoothstep(0.1, 0.5, streak + near0 * 0.4 - 0.15) * smoothstep(0.05, 0.2, y + n2 * 0.05) * saturate(near0 + 0.15);
  let mud = 1.0 - smoothstep(0.03, 0.08, y + n1 * 0.05 + n2 * 0.03 + streak * 0.012);
  let rust = saturate(smoothstep(0.42, 0.6, wf) * (1.0 - smoothstep(0.6, 0.7, wf)) * 0.7 + smoothstep(0.15, 0.35, n1 + 0.35 * (1.0 - saturate(y / 0.12)) - 0.1) * 0.7);

  d.color = vec3f(worn, saturate(max(fade * 0.75, lime)), mud) * 2.0;
  d.rough = rust * 0.48;
  d.height = h;
  d.metal = saturate(0.5 + streak * 0.5 + n2 * 0.5);
  return d;
}

fn detail(p: vec2f, texel: f32, part: u32) -> Detail {
  return ma_can(p);
}
`;

export const canFrame = `const ftmCanO = vec3f(${f(CAN.x)}, ${f(CAN.y)}, ${f(CAN.z)});
const ftmCanX = vec2f(${f(Math.cos(CAN.a))}, ${f(Math.sin(CAN.a))});`;
