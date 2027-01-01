export function splashSources(stats, PN, porg, psize, n = 256) {
  const cell = psize / PN,
    cdf = [];
  let tot = 0;
  const idx = [];
  for (let q = 0; q < PN * PN; q++) {
    const c = stats.mean[q * 4 + 1];
    if (c > 0.25) {
      tot += c;
      cdf.push(tot);
      idx.push(q);
    }
  }
  const out = new Float32Array(Math.max(1, idx.length ? n : 1) * 4);
  if (!idx.length) return { data: out, count: 0 };
  let s = 7;
  const R = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < n; i++) {
    const r = R() * tot;
    let a = 0,
      b = cdf.length - 1;
    while (a < b) {
      const c = (a + b) >> 1;
      if (cdf[c] < r) a = c + 1;
      else b = c;
    }
    const q = idx[a];
    out.set(
      [
        porg[0] + ((q % PN) + R()) * cell,
        porg[1] + (((q / PN) | 0) + R()) * cell,
        stats.mean[q * 4 + 2],
        stats.mean[q * 4 + 3],
      ],
      i * 4,
    );
  }
  return { data: out, count: n };
}

export const SPLASH = /* wgsl */ `
@group(0) @binding(12) var<storage, read> SR: array<vec4f>;
@group(0) @binding(13) var zT: texture_2d<f32>;
struct SO { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) c: vec4f, @location(2) e: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SO {
  var o: SO; o.pos = vec4f(2, 2, 2, 1);
  let burst = ii / 16u;
  let hb = hash3(vec3u(burst, 3u, 91u));
  var per = 0.55 + 0.35 * hb.x; var ncyc = 100000u;
  if (SLOOP > 0.0) { ncyc = u32(max(round(SLOOP / per), 1.0)); per = SLOOP / f32(ncyc); }
  let tt = now() / per + hb.y * 7.0; let cyc = u32(floor(tt)) % ncyc;
  let hc = hash3(vec3u(burst, cyc, 17u)); let hc2 = hash3(vec3u(burst, cyc, 23u));
  let h = hash3(vec3u(ii, cyc, 5u)); let h2 = hash3(vec3u(ii, cyc, 6u));
  let S = SR[u32(hc.x * f32(NSRC)) % NSRC];
  let puff = false;
  let a0 = hc.y * 6.2832;
  let an = a0 + (h.x - 0.5) * 0.35;
  let od = vec2f(cos(an), sin(an));
  let o0 = SLAND + vec2f(cos(a0), sin(a0)) * (0.16 + 0.16 * hc.x);
  let power = (0.5 + 0.8 * hc.z * hc.z) * F.k22.x;
  let along = 0.65 + 0.5 * h.y;
  var up = (0.9 + 0.6 * hc2.x) * power * along;
  var outv = (0.3 + 0.5 * hc2.y) * power * along * (0.85 + 0.3 * h.z);
  if (puff) { up *= 0.55; outv *= 0.8; }
  up = min(up, 4.905 * (per - 0.07));
  let life = 2.0 * up / 9.81;
  let age = fract(tt) * per - h2.x * 0.06;
  if (age < 0.0 || age > life) { return o; }
  let v0 = vec3f(od.x * outv, up, od.y * outv);
  let p = vec3f(o0.x + (h2.y - 0.5) * 0.04, POOLY + 0.12, o0.y + (h2.z - 0.5) * 0.04) + v0 * age + vec3f(0, -4.905 * age * age, 0);
  let v = v0 + vec3f(0, -9.81 * age, 0);
  let u = age / life;
  let toC = p - F.cam.xyz; let dist = length(toC); let vd = toC / dist; let z = dot(toC, F.fwd.xyz);
  let px = 2.0 * z * F.right.w * F.res.w;
  var r = 0.0013 + 0.0035 * pow(h2.y, 3.0);
  var a = 0.35 + 0.5 * h.z;
  var c = (SUNC * WSUN * 0.5 + SKYC * WSKY * 0.8) * (0.6 + 0.8 * h.x * h.x);
  if (h2.z > 0.96) { c += SUNC * 1.0; }
  if (puff) { r = (0.008 + 0.012 * h2.y) * (0.7 + 0.6 * u); a = 0.18; c = (SUNC * WSUN * 0.35 + SKYC * WSKY * 0.85); }
  let rr = max(r, px * 0.8);
  let tv = v - vd * dot(v, vd); let tl = length(tv);
  let ax = select(F.up.xyz, tv / max(tl, 1e-5), tl > 1e-3);
  let sd = normalize(cross(vd, ax));
  let hl = rr + tl * SHUTTER * select(0.8 + 0.8 * h.x, 0.3, puff);
  var cs = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  let q = cs[vi];
  o.pos = F.vp * vec4f(p + sd * q.x * rr + ax * q.y * hl, 1.0);
  let fade = smoothstep(0.0, 0.1, u) * (1.0 - smoothstep(0.7, 1.0, u));
  o.q = q; o.c = vec4f(c * F.k0.z * F.k19.x, a * F.k22.y * fade * (r * r) / (rr * rr) * mix(1.0, rr / hl, 0.5));
  o.e = vec4f(dist, hl / rr, select(0.0, 1.0, puff), 0.0);
  return o;
}
@fragment fn fs(i: SO) -> @location(0) vec4f {
  let uv = i.pos.xy * F.res.zw;
  let zz = textureSampleLevel(zT, clp, uv, 0.0).x;
  let vis = saturate((zz - i.e.x) / 0.04 + 0.8);
  let y = max(abs(i.q.y) * i.e.y - (i.e.y - 1.0), 0.0);
  let d = length(vec2f(i.q.x, y));
  let pr = saturate(1.0 - d * d);
  let a = pr * pr * mix(1.5, 1.0, i.e.z) * i.c.a * vis;
  return vec4f(i.c.rgb * a, a);
}`;
