export const RAIN_SPLASH_WGSL = /* wgsl */ `
struct Splash {
  pos: vec4f,
  nrm: vec4f,
  vel: vec4f,
  ext: vec4f,
};
@group(2) @binding(2) var<storage, read_write> splashOut: array<Splash>;
@group(2) @binding(3) var<storage, read> splashIn: array<Splash>;

const SP_GLOBAL: u32 = 2048u;
const SP_LOCAL: u32 = 4096u;

fn spHash(a: u32, b: u32) -> vec4f {
  let h = pcg3(vec3u(a, b, 0x51ed27u));
  return vec4f(vec3f(h), f32(pcg(h.z ^ 0x2545f491u))) * (1.0 / 4294967295.0);
}

fn sceneDepthAt(uv: vec2f) -> f32 {
  let px = vec2i(clamp(uv, vec2f(0.0), vec2f(0.9999)) * frame.resolution.xy);
  return textureLoad(sceneDepthCopy, px, 0);
}

fn worldAt(uv: vec2f) -> vec3f {
  return worldFromDepth(uv, max(sceneDepthAt(uv), 1e-7));
}

fn project(p: vec3f) -> vec3f {
  let c = frame.viewProj * vec4f(p, 1.0);
  let n = c.xyz / c.w;
  return vec3f(n.x * 0.5 + 0.5, 0.5 - n.y * 0.5, c.w);
}

@compute @workgroup_size(64) fn csSplash(@builtin(global_invocation_id) gid: vec3u) {
  let id = gid.x;
  if (id >= arrayLength(&splashOut)) { return; }
  var o: Splash;
  o.pos = vec4f(0.0, 0.0, 0.0, -1.0);
  o.nrm = vec4f(0.0, 1.0, 0.0, 0.0);
  o.vel = vec4f(0.0);
  o.ext = vec4f(0.0);
  let t = rp.fall.w;
  let rd = rFallDir();
  let bu = normalize(cross(rd, vec3f(0.0, 1.0, 0.0)));
  let bv = cross(bu, rd);

  let h0 = spHash(id, 7u);
  let cycles = 60.0 + floor(h0.x * 40.0);
  let period = rp.wind.w / cycles;
  let ph = t / period + h0.y;
  let cyc = floor(ph);
  let life = 0.09;
  let age = (ph - cyc) * period;
  if (age > life) { splashOut[id] = o; return; }
  let cycW = u32(cyc) % u32(cycles);

  var origin: vec3f;
  var slotKey = id;
  var fade = 1.0;
  var tMax = 160.0;
  if (id < SP_GLOBAL) {
    let h1 = spHash(id, cycW * 3u + 11u);
    let cell = vec2f(f32(id % 64u), f32(id / 64u));
    let g = (cell + h1.xy) / vec2f(64.0, 32.0) * 2.0 - 1.0;
    let ext = rp.splashC.w;
    origin = rp.splashC.xyz + bu * g.x * ext + bv * g.y * ext - rd * 80.0;
  } else {
    let lid = id - SP_GLOBAL;
    let cs = rp.splash.z;
    let n = 64.0;
    let cellIdx = vec2f(f32(lid % 64u), f32(lid / 64u));
    let c0 = floor(rp.splashL.xy / cs - n * 0.5);
    let dm = cellIdx - c0;
    let wc = c0 + dm - n * floor(dm / n);
    let rel = (wc + 0.5) * cs - rp.splashL.xy;
    let e = max(abs(rel.x), abs(rel.y)) / (cs * n * 0.5);
    fade = (1.0 - smoothstep(0.7, 0.95, e)) * rp.splash.w;
    if (fade <= 0.01) { splashOut[id] = o; return; }
    slotKey = (bitcast<u32>(i32(wc.x)) * 73856093u) ^ (bitcast<u32>(i32(wc.y)) * 19349663u);
    let h1 = spHash(slotKey, cycW * 3u + 11u);
    let q = (wc + h1.xy) * cs;
    let along = dot(rp.splashC.xyz, rd);
    origin = bu * q.x + bv * q.y + rd * (along - 80.0);
  }
  let h2 = spHash(slotKey, cycW * 5u + 23u);

  var hitT = -1.0;
  var prevT = 0.0;
  var prevFront = true;
  let steps = 80;
  let stepL = tMax / f32(steps);
  for (var i = 1; i <= steps; i++) {
    let tt = stepL * f32(i);
    let p = origin + rd * tt;
    let s = project(p);
    if (s.z <= 0.0 || any(s.xy < vec2f(0.0)) || any(s.xy > vec2f(1.0))) { prevT = tt; prevFront = true; continue; }
    let sd = linearDepth(sceneDepthAt(s.xy));
    let behind = s.z - sd;
    if (behind > 0.0 && prevFront) {
      if (behind < stepL * 1.5 + 0.5) {
        var a = prevT; var b = tt;
        for (var k = 0; k < 8; k++) {
          let m = 0.5 * (a + b);
          let sm = project(origin + rd * m);
          if (sm.z - linearDepth(sceneDepthAt(sm.xy)) > 0.0) { b = m; } else { a = m; }
        }
        hitT = b;
        break;
      }
    }
    prevFront = behind <= 0.0;
    prevT = tt;
  }
  if (hitT < 0.0) { splashOut[id] = o; return; }
  let hp = origin + rd * hitT;
  let hs = project(hp);
  let sp = worldAt(hs.xy);
  if (distance(sp, hp) > 1.5) { splashOut[id] = o; return; }

  let fld = stackFieldAt(sp.xz);
  let hasField = fld.g > -50.0 || fld.r < 1e3;
  var onRock = false;
  if (hasField) {
    onRock = fld.r < 1.0 && sp.y > 2.5 && sp.y > oceanHeightAt(sp.xz) + 0.3;
  } else {
    onRock = (sp.y > 7.0 || (length(sp.xz - rp.splashC.xz) < 32.0 && sp.y > 4.0)) && sp.y > oceanHeightAt(sp.xz) + 0.5;
  }
  if (length(sp.xz - rp.tower.xz) < rp.tower.w && sp.y > rp.tower.y - 4.0) { onRock = true; }
  if (!onRock) { splashOut[id] = o; return; }

  let e = 1.5 / frame.resolution.xy;
  let xr = worldAt(hs.xy + vec2f(e.x, 0.0)) - sp;
  let xl = sp - worldAt(hs.xy - vec2f(e.x, 0.0));
  let yd = worldAt(hs.xy + vec2f(0.0, e.y)) - sp;
  let yu = sp - worldAt(hs.xy - vec2f(0.0, e.y));
  let dx = select(xl, xr, dot(xr, xr) < dot(xl, xl));
  let dy = select(yu, yd, dot(yd, yd) < dot(yu, yu));
  var n = normalize(cross(dy, dx));
  if (dot(n, frame.camPos.xyz - sp) < 0.0) { n = -n; }
  let facing = -dot(n, rd);
  if (facing < 0.05) { splashOut[id] = o; return; }

  let dens = rainDensity(sp);
  if (h2.x > dens * 0.9) { splashOut[id] = o; return; }

  let dist = distance(sp, frame.camPos.xyz);
  fade *= 1.0 - smoothstep(30.0, 70.0, dist);
  if (fade <= 0.01) { splashOut[id] = o; return; }

  o.pos = vec4f(sp, age / life);
  o.nrm = vec4f(n, h2.y);
  o.vel = vec4f(rd, 0.6 + 0.8 * h2.z);
  o.ext = vec4f(fade, 0.0, 0.0, 0.0);
  splashOut[id] = o;
}

struct SpOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) col: vec4f,
  @location(2) vz: f32,
};

const SP_DROPS: u32 = 12u;

@vertex fn vsSplash(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SpOut {
  var o: SpOut;
  o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
  let s = splashIn[ii / SP_DROPS];
  if (s.pos.w < 0.0) { return o; }
  let k = ii % SP_DROPS;
  let age = s.pos.w;
  let life = 0.09;
  let ta = age * life;
  let n = s.nrm.xyz;
  let rd = s.vel.xyz;
  let h = spHash(ii, u32(s.nrm.w * 65535.0));
  let tang = normalize(rd - n * dot(rd, n) + vec3f(1e-4, 0.0, 0.0));
  let side = cross(n, tang);
  let size = s.vel.w * rp.splash.x;

  var p: vec3f;
  var v: vec3f;
  var rad: f32;
  var alpha: f32;
  let mist = k == 0u;
  if (mist) {
    v = tang * 3.0 * size + n * 0.8 * size;
    p = s.pos.xyz + n * 0.03 * size + v * ta;
    rad = (0.02 + 0.06 * sqrt(age)) * size;
    alpha = 0.10 * (1.0 - age) * smoothstep(0.0, 0.2, age);
  } else {
    let ang = (h.x - 0.5) * 2.4;
    let elev = mix(0.2, 1.0, h.y * h.y);
    let sp = mix(1.5, 5.0, h.z) * size;
    let dirT = tang * cos(ang) + side * sin(ang);
    let v0 = (dirT * cos(elev) + n * sin(elev)) * sp + tang * 2.5 * size;
    let drag = 6.0;
    let ek = exp(-drag * ta);
    let vInf = tang * 6.0 * size;
    p = s.pos.xyz + vInf * ta + (v0 - vInf) * (1.0 - ek) / drag + vec3f(0.0, -4.9 * ta * ta, 0.0) + n * 0.01;
    v = vInf + (v0 - vInf) * ek + vec3f(0.0, -9.81 * ta, 0.0);
    let hgt = dot(p - s.pos.xyz, n);
    if (hgt < 0.0) { p -= n * hgt; }
    rad = mix(0.004, 0.010, h.w) * size;
    alpha = 0.85 * (1.0 - age * age);
  }

  let cam = frame.camPos.xyz;
  let dist = length(p - cam);
  let V = (cam - p) / dist;
  let pxPerM = frame.resolution.y / (2.0 * frame.camRight.w);
  let vz = max(dot(p - cam, frame.camFwd.xyz), 0.1);
  var radPx = rad * pxPerM / vz;
  let minPx = 0.75;
  let cov = min(1.0, (radPx * radPx) / (minPx * minPx));
  radPx = max(radPx, minPx);

  let c0 = frame.viewProjNJ * vec4f(p, 1.0);
  let c1 = frame.viewProjNJ * vec4f(p - v * rp.fall.y, 1.0);
  let s0 = c0.xy / c0.w * frame.resolution.xy * 0.5;
  let s1 = c1.xy / c1.w * frame.resolution.xy * 0.5;
  let ax = s0 - s1;
  let al = length(ax);
  var dir = vec2f(0.0, 1.0);
  if (al > 1e-3) { dir = ax / al; }
  let per = vec2f(-dir.y, dir.x);
  let cx = select(-1.0, 1.0, (vi & 1u) == 1u);
  let cy = select(-1.0, 1.0, vi >= 2u);
  let ext = select(al * 0.5, al * 0.5 + radPx * 0.6, mist);
  let halfLen = radPx + ext;
  let mid = s0 - dir * al * 0.5;
  let sp2 = mid + dir * cy * halfLen + per * cx * radPx;
  let stretchA = sqrt(radPx / halfLen);

  let L = rainRadiance(p, V, 1.0);
  let lit = L.amb * 1.3 + L.direct * 1.5 + L.flash * 1.2 + softKnee(L.beam, 40.0);

  o.pos = vec4f(sp2 / (frame.resolution.xy * 0.5), c0.z / c0.w, 1.0);
  o.uv = vec2f(cx, cy);
  o.col = vec4f(lit, alpha * cov * select(stretchA, 1.0, mist) * rp.splash.y * s.ext.x);
  o.vz = vz;
  return o;
}

@fragment fn fsSplash(i: SpOut) -> @location(0) vec4f {
  let r2 = dot(i.uv, i.uv);
  if (r2 > 1.0) { discard; }
  let a = i.col.a * (1.0 - r2) * (1.0 - r2);
  let sd = linearDepth(textureLoad(sceneDepthCopy, vec2i(i.pos.xy), 0));
  let soft = saturate((sd - i.vz + 0.05) / 0.1);
  let aa = saturate(a * soft);
  return vec4f(i.col.rgb * aa, aa);
}
`;
