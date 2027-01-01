import { GUSTPAW_WGSL, RUNOFF_WGSL } from './lighting/carry.js';
export const SCREEN = /* wgsl */ `
fn sDepth(uv: vec2f) -> f32 {
  let d = textureLoad(matTex1, vec2i(clamp(uv, vec2f(0.0), vec2f(0.9999)) * F.viewport.xy), 0); return d.r + d.g;
}
fn toUV(p: vec3f) -> vec3f {
  let c = F.viewProj * vec4f(p, 1.0); let n = c.xy / max(c.w, 1e-4); return vec3f(n.x * 0.5 + 0.5, 0.5 - n.y * 0.5, c.w);
}

fn reflectScene(o: vec3f, d: vec3f, steps: i32) -> vec3f {
  let sky = skyRadiance(vec3f(d.x, max(d.y, 0.03), d.z));
  var t = 0.15; var st = 0.12; var hit = vec4f(0.0);
  for (var i = 0; i < 32; i++) {
    if (i >= steps) { break; }
    let q = toUV(o + d * t);
    if (q.z < 0.1 || any(q.xy < vec2f(0.0)) || any(q.xy > vec2f(1.0))) { break; }
    let dz = q.z - sDepth(q.xy);
    if (dz > 0.0 && dz < st * 1.5 + 0.2) {
      var a = t - st; var b = t;
      for (var k = 0; k < 4; k++) {
        let m = 0.5 * (a + b); let r = toUV(o + d * m); if (r.z > sDepth(r.xy)) { b = m; } else { a = m; }
      }
      let r = toUV(o + d * b); let e = min(r.xy, 1.0 - r.xy);
      hit = vec4f(min(textureSampleLevel(matTex0, linSamp, r.xy, 0.6).rgb, vec3f(60.0)), smoothstep(0.0, 0.08, min(e.x, e.y)) * smoothstep(32.0, 24.0, f32(i)));
      break;
    }
    t += st; st *= 1.14;
  }
  if (hit.a > 0.98) { return hit.rgb; }
  let c = cacheTrace(o, d, 0.3, 1.1, 36);
  return mix(c.rgb + c.a * sky * 0.7 * smoothstep(-0.1, 0.5, d.y + 0.25), hit.rgb, hit.a);
}`;

const GLASS = /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface { return defaultSurface(si); }

fn glassRain(q: vec2f, t: f32, px: f32) -> vec3f {
  var o = vec3f(0.0);
  let vis = 1.0 - smoothstep(0.004, 0.012, px);
  if (vis > 0.0) {
    let g = q / 0.045; let c = floor(g); let h = hash22(c + 3.1); let life = fract(t * (0.08 + 0.1 * h.x) + h.y);
    let d = (g - c - 0.25 - 0.5 * h) * 0.045; let r = 0.004 + 0.005 * fract(h.x * 7.7);
    let l = length(d * vec2f(1.0, 0.85)) / r;
    let m = (1.0 - smoothstep(0.7, 1.1, l)) * step(0.35, fract(h.y * 5.3)) * smoothstep(0.0, 0.03, life) * vis;
    o = vec3f(d / r * m, m);
  }
  let w = 0.11; let col = floor(q.x / w); let h = hash22(vec2f(col, 9.7));
  let span = 1.6 + h.y; let sp = (0.18 + 0.3 * h.x) * (1.0 + 0.5 * sin(q.y * 3.0 + col));
  let yy = (q.y + t * (0.25 + 0.35 * h.x)) / span + h.y * 5.0; let cell = floor(yy); let u = fract(yy) * span;
  let hc = hash22(vec2f(col, cell) + 1.3);
  if (hc.x < 0.35) {
    let cx = (col + 0.25 + 0.5 * hc.y) * w + 0.01 * sin(q.y * 9.0 + col); let dx = q.x - cx;
    let wd = max(0.0035, px * 0.8);
    let tr = (1.0 - smoothstep(wd * 0.5, wd * 1.3, abs(dx))) * (1.0 - smoothstep(0.0, 0.5, u)) * clamp(0.006 / wd, 0.15, 1.0);
    let hd = length(vec2f(dx, (u - 0.02) * 0.6)) / max(0.007, px);
    let hm = (1.0 - smoothstep(0.7, 1.2, hd)) * clamp(0.008 / px, 0.2, 1.0);
    let m = max(tr * 0.7, hm);
    o = vec3f(o.xy + vec2f(clamp(dx / wd, -1.0, 1.0), 0.0) * m, max(o.z, m));
  }
  return o;
}
fn transparentShade(si: SurfaceIn) -> vec4f {
  let sz = max(si.extra.xy, vec2f(0.05)); let seed = si.extra.z; let kind = si.extra.w;
  let uv = si.uv; let o = vec2f(seed * 17.0, seed * 5.0);
  let w1 = tnoise(vec2f(uv.x * 0.4, uv.y * 2.2) + o) - 0.5; let w2 = tnoise(vec2f(uv.x * 1.5, uv.y * 5.0) + o) - 0.5;
  let T1 = norm_safe(cross(si.n, vec3f(0.31, 0.9, 0.2))); let T2 = cross(si.n, T1);
  let n = normalize(si.n + T1 * w1 * 0.07 + T2 * (w1 * 0.04 + w2 * 0.02));
  let NoV = saturate(dot(n, si.v)); let f1 = 0.04 + 0.96 * pow(1.0 - NoV, 5.0); let Fr = 2.0 * f1 / (1.0 + f1);
  let R = reflect(-si.v, n);
  var refl = probeAmbient(si.wp + si.n * 0.3, R).rgb;
  if (Fr > 0.07 && F.cacheInv.w > 0.5) {
    let c = cacheTrace(si.wp + si.n * 0.2, R, 0.2, 1.18, 20); refl = c.rgb + c.a * skyRadiance(R) * 0.35;
  }
  else { refl += skyRadiance(R) * 0.04 * probeAmbient(si.wp, R).a; }
  let e = min(min(uv.x, sz.x - uv.x) * 2.0, min(uv.y * 0.3, sz.y - uv.y));
  let nz = tfbm(uv * vec2f(1.6, 0.5) + o); let run = tnoise(vec2f(uv.x * 5.0, uv.y * 0.15) + o);
  let amt = select(select(0.5 + seed * 0.6, 0.1, kind > 0.5 && kind < 1.5), 1.6, kind > 1.5);
  let grime = saturate((1.0 - smoothstep(0.0, 0.02 + 0.06 * nz, e)) * 0.3 * amt + smoothstep(0.5, 0.9, nz * 0.7 + run * 0.4) * 0.08 * amt);
  let L = F.sunDir.xyz; let sh = sunShadowGlass(si.wp);
  let amb = probeAmbientMean(si.wp).rgb;
  let fwd = pow(saturate(dot(-si.v, L)), 4.0);
  let dirtL = (amb + F.sunColor.rgb * sh * (0.02 + 0.05 * fwd)) * vec3f(0.45, 0.45, 0.4);
  let h = normalize(L + si.v); let gl = min(D_GGX(saturate(dot(n, h)), 0.02), 80.0) * 0.05 * step(0.0, dot(n, L));
  let absorb = mix(0.12, 0.22, 1.0 - NoV);
  let tintc = select(vec3f(0.9, 1.0, 0.93), vec3f(0.95, 0.93, 0.8), kind > 0.5 && kind < 1.5);
  var outc = vec4f(refl * Fr * tintc + F.sunColor.rgb * gl * sh + dirtL * grime, saturate(1.0 - (1.0 - Fr) * (1.0 - grime * 0.7) * (1.0 - absorb)));
  if (F.ext[6].y > 0.0) {
    let hn = normalize(vec3f(si.n.x, 0.0, si.n.z) * sign(si.n.y + 1e-3) + vec3f(1e-4, 0.0, 0.0));
    let across = vec3f(-hn.z, 0.0, hn.x);
    let uph = normalize(vec3f(0.0, 1.0, 0.0) - si.n * si.n.y + vec3f(0.0, 1e-4, 0.0));
    let dist = length(si.wp - F.camPos.xyz); let px = dist * F.viewport.w * 2.0 / F.proj[1][1];
    let gr = glassRain(vec2f(dot(si.wp, across), dot(si.wp, uph)), si.time, px);
    let skyL = skyRadiance(normalize(vec3f(-si.v.x, 0.6, -si.v.z)));
    let k = saturate(gr.z) * (1.0 - smoothstep(7.0, 14.0, dist));
    let lens = skyL * (0.15 + 0.3 * saturate(0.5 - gr.y)) + F.sunColor.rgb * sh * fwd * 0.05;
    let a = k * 0.45; outc = vec4f(outc.rgb * (1.0 - a) + lens * a, 1.0 - (1.0 - outc.a) * (1.0 - a));
    // sheet of mist on the glass
    let fogA = 0.0;
    outc = vec4f(outc.rgb + skyL * fogA * 0.5, 1.0 - (1.0 - outc.a) * (1.0 - fogA));
  }
  return outc;
}`;

const POOL =
  SCREEN +
  GUSTPAW_WGSL +
  RUNOFF_WGSL +
  /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface { return defaultSurface(si); }
fn ring(d: vec2f, front: f32, k: f32, wdt: f32) -> vec2f {
  let l = length(d) + 1e-4; let x = l - front; return d / l * cos(x * k) * exp(-x * x / (wdt * wdt));
}

fn chop(p: vec2f, t: f32, fp: f32) -> vec2f {
  let d = p - M.p[0].xy; let l = length(d) + 1e-3; let dir = d / l;
  let reach = M.p[0].z * exp(-l * 0.55) / (1.0 + l * 0.6);
  var s = vec2f(0.0); var k = 45.0;
  let w1 = tnoise4(p * 0.23 + 0.1) - 0.5; let w2 = tnoise4(p * 0.61 + vec2f(0.3, t * 0.01)) - 0.5;
  let grp = 0.35 + 1.3 * (w1.z + 0.5) * (0.5 + w2.w);
  for (var i = 0; i < 8; i++) {
    let fi = f32(i); let vis = 1.0 - smoothstep(0.7, 2.2, fp * k);
    let om = sqrt(9.81 * k + 7.3e-5 * k * k * k);
    let an = fi * 2.39996 + 0.4; let dd = vec2f(cos(an), sin(an));
    let wr = (w2[i % 4] * 5.0 + w1[(i + 1) % 4] * 9.0) * (0.6 + 0.1 * fi);
    let o = d - dd * (0.12 + 0.05 * fi); let lo = length(o) + 1e-3;
    s += o / lo * sin(lo * k - om * t + wr + fi) * vis * (0.6 + 0.8 * saturate(w1[i % 4] * w2[(i+2)%4] * 8.0 + 0.5));
    k *= 1.13;
  }
  return s * grp * (reach * 0.032 + 0.007);
}
fn slope(p: vec2f, t: f32) -> vec2f {
  var s = vec2f(0.0);
  let wob = (tnoise(p * 0.7) - 0.5);
  let d = p - M.p[0].xy; let l = length(d) + 1e-3; let dir = d / l;
  let fall = M.p[0].z * exp(-l * 1.3) / (0.35 + l);
  let ph = l * 20.0 - t * 8.0 + wob * 7.0 + tnoise(p * 1.5) * 4.0;
  let patchy = 0.35 + 0.65 * smoothstep(0.3, 0.7, tnoise(p * 1.1 + t * 0.03));
  s += dir * (sin(ph) + 0.5 * sin(ph * 1.7 + 1.0)) * 0.04 * fall * patchy;
  let a = tnoise4(p * 1.6 + vec2f(t * 0.06, t * 0.04)) - 0.5;
  let b = tnoise4(p.yx * 3.3 - vec2f(t * 0.05, -t * 0.07)) - 0.5;
  s += (a.xy * 0.5 + b.zw * 0.5) * (0.045 + 0.35 * min(fall, 1.2)) * 0.6;
  let gw = gustPaw(p, t);
  if (gw > 0.0 && M.p[0].w < 0.5) {
    let wd = F.wind.xy; let wc = vec2f(-wd.y, wd.x);
    let u = dot(p, wd); let v = dot(p, wc);
    let paw = smoothstep(0.35, 0.7, tnoise(vec2f(u * 0.5 - t * 0.9, v * 0.7)));
    let ww = (tnoise(p * 2.3 + t * 0.2) - 0.5) * 9.0;
    s += gw * (0.25 + 0.75 * paw) * (b.xy * 0.3 + wd * (sin(u * 55.0 - t * 24.0 + ww) * 0.05 + sin(u * 83.0 + v * 20.0 - t * 30.0 + ww * 1.7) * 0.03));
  }
  {
    let vc0 = length(vec3f(p.x, 0.0, p.y) - F.camPos.xyz);
    s += rainRings(p * 0.75, t, leakZone(p) * rainNow(), vc0) * 1.4; if (M.p[0].w < 0.5 ) { s += runoffRings(p, t); }
  }
  for (var i = 0; i < 4; i++) {
    let im = M.q[i];
    if (im.w > 0.0) {
      s += ring(p - im.xy, im.z * 0.28, 60.0, 0.06 + im.z * 0.06) * im.w * 0.25 * exp(-im.z * 2.2);
    }
  }
  let vc = vec3f(p.x, 0.0, p.y) - F.camPos.xyz; let vl = max(length(vc), 0.1);
  return s + chop(p, t, vl / (F.proj[1][1] * F.viewport.y * 0.5) / max(abs(vc.y) / vl, 0.08) * 0.6);
}
fn transparentShade(si: SurfaceIn) -> vec4f {
  let p = si.wp.xz; let t = si.time; let sl = slope(p, t);
  let n = normalize(vec3f(-sl.x, 1.0, -sl.y));
  let NoV = max(dot(n, si.v), 0.02); let Fr = 0.025 + 0.975 * pow(1.0 - NoV, 5.0);
  var R = reflect(-si.v, n); R.y = max(R.y, 0.02); R = normalize(R);
  let uv = si.fragCoord * F.viewport.zw; let vz = dot(si.wp - F.camPos.xyz, F.camFwd.xyz);
  let th0 = max(sDepth(uv) - vz, 0.0);
  var uv2 = uv + sl * 0.12 * min(th0, 0.6); var th = sDepth(uv2) - vz; if (th < 0.0) { uv2 = uv; th = th0; }
  let dist = min(th * length(si.wp - F.camPos.xyz) / vz, 4.0);
  let L = F.sunDir.xyz; let sh = sunShadow(si.wp + vec3f(0.0, 0.01, 0.0), vec3f(0.0, 1.0, 0.0), si.fragCoord);
  let sun = F.sunColor.rgb * F.skyHorizon.rgb * sh;
  let ext = exp(-(dist + 0.05) * vec3f(6.0, 5.2, 6.6) * M.p[1].w - vec3f(0.25));
  let cq = (p + L.xz * dist * 0.5);
  let cau = 1.0 + sh * 0.35 * (pow(saturate(1.0 - abs(tnoise(cq * 2.5 + sl + t * 0.05) - 0.5) * 6.0), 3.0) - 0.15);
  let sharpB = textureSampleLevel(matTex0, linSamp, uv2, 0.0).rgb;
  let softB = textureSampleLevel(matTex0, linSamp, uv2, min(dist * 5.0, 2.5)).rgb;
  let bed = min(softB, sharpB * 1.3 + 0.02) * cau * 0.7;
  let amb = probeAmbient(si.wp, vec3f(0.0, 1.0, 0.0)).rgb;
  let scat = M.p[1].rgb * (amb + sun * L.y / PI * 0.06);
  var under = bed * ext + scat * (1.0 - ext);
  var refl = reflectScene(si.wp, R, 28);
  let jt = (hash12(si.fragCoord + F.camFwd.w * 13.1) - 0.5);
  refl = 0.5 * (refl + reflectScene(si.wp, normalize(R + vec3f(si.v.x, 0.8, si.v.z) * jt * 0.018), 24));
  let h = normalize(L + si.v);
  let glint = min(D_GGX(saturate(dot(n, h)), 0.05) * 0.25 / NoV, 30.0) * max(dot(n, L), 0.0) * 0.06;
  let l = length(p - M.p[0].xy); let fo = tnoise4(p * 4.0 + vec2f(t * 0.11, -t * 0.08));
  let fo2 = tnoise4(p.yx * 9.0 + vec2f(-t * 0.13, t * 0.17));
  let fc = exp(-l * l * 130.0 / max(M.p[0].z, 0.1));
  var foam = smoothstep(0.35, 0.95, (fo.x + fo2.z) * 0.5 - 0.3 + fc * 0.9) * (1.0 - smoothstep(0.1, 0.25, l)) * step(0.01, M.p[0].z);
  if (foam > 0.0) {
    let bb = voronoi(p * 130.0 + vec2f(t * 3.0, t * 2.0) + (fo.xy - 0.5) * 6.0);
    let near = smoothstep(0.006, 0.002, vz / (F.proj[1][1] * F.viewport.y * 0.5));
    foam *= mix(1.0, 0.45 + 0.75 * (1.0 - smoothstep(0.1, 0.7, bb.x)) * (0.5 + bb.z), near);
  }
  var c = under * (1.0 - Fr) + refl * Fr + sun * glint * 0.6;
  let flc = (amb + sun * L.y / PI) * vec3f(0.47, 0.5, 0.49);
  c = mix(c, flc / (1.0 + luma(flc) * 0.08), saturate(foam) * 0.38);
  let ea = smoothstep(0.0, 0.03, th0); return vec4f(c * ea, ea);
}`;

export function addTransparentMaterials(M) {
  M.glass = { kind: 'custom', name: 'glass', wgsl: GLASS, params: [0.9, 0.95, 0.9, 0.05, 0.05, 0.04, 0.3, 0.1] };
}

export function poolMaterial(hit, strength, basin) {
  return {
    kind: 'custom',
    name: 'pool',
    wgsl: POOL,
    sceneCopy: true,
    depthWrite: true,
    params: [hit[0], hit[2], strength, basin ? 1 : 0, 0.016, 0.019, 0.013, basin ? 0.8 : 1.0],
  };
}
