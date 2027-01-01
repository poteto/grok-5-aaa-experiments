import { SURGE_HARMONICS } from './surge.js';

export const COMMON = `
struct PParams {
  a: vec4f,   //
  b: vec4f,   //
  c: vec4f,   //
  d: vec4f,   //
  e: vec4f,   //
  grid0: vec4f, //
  grid1: vec4f, //
  gridN: vec4f, //
  hgrid: vec4f, //
  manta: vec4f, //
  prevVP: mat4x4f, //
  mb: vec4f,    //
  wake: array<vec4f, 80>, //
};
struct Particle {
  home: vec4f,   //
  shape: vec4f,  //
  life: vec4f,   //
  tune: vec4f,   //
  clump: vec4f,  //
};
struct POut {
  pos: vec4f,    //
  col: vec4f,    //
  ax: vec4f,     //
  ext: vec4f,    //
  med: vec4f,    //
  tr: vec4f,     //
};
`;

export const COMPUTE = `
@group(2) @binding(0) var<uniform> P: PParams;
@group(2) @binding(1) var<storage, read> parts: array<Particle>;
@group(2) @binding(2) var<storage, read_write> outp: array<POut>;
@group(2) @binding(3) var<storage, read> surge: array<vec4f>;
@group(2) @binding(4) var<storage, read> layers: array<vec4f>;
@group(2) @binding(5) var<storage, read_write> visCount: array<atomic<u32>>;
@group(2) @binding(6) var<storage, read> hgrid: array<vec4f>;

//
fn bedInfo(x: f32, z: f32) -> vec4f {
  let N = i32(P.hgrid.w);
  let g = clamp((vec2f(x, z) - P.hgrid.xy) / P.hgrid.z * P.hgrid.w - 0.5, vec2f(0.0), vec2f(f32(N - 1)) - 0.001);
  let i = vec2i(floor(g)); let f = g - floor(g);
  let a = hgrid[i.y * N + i.x]; let b = hgrid[i.y * N + i.x + 1];
  let c = hgrid[(i.y + 1) * N + i.x]; let d = hgrid[(i.y + 1) * N + i.x + 1];
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
fn bedHeight(x: f32, z: f32) -> f32 { return bedInfo(x, z).x; }
//
fn bedSlope(x: f32, z: f32) -> f32 {
  let e = P.hgrid.z / P.hgrid.w;
  let dx = bedInfo(x + e, z).y - bedInfo(x - e, z).y;
  let dz = bedInfo(x, z + e).y - bedInfo(x, z - e).y;
  return length(vec2f(dx, dz)) / (2.0 * e);
}

const SK: i32 = ${SURGE_HARMONICS};

fn sHash(p: f32) -> f32 { return hash11(p * 91.7 + 3.1); }

//
struct SurgeS { d: vec3f, v: vec3f, mean: vec3f };
fn surgeGridAt(p: vec3f) -> SurgeS {
  var s: SurgeS; s.d = vec3f(0.0); s.v = vec3f(0.0); s.mean = vec3f(0.0);
  if (P.grid0.w < 0.5) { return s; }
  let n = vec3i(P.gridN.xyz);
  let g = clamp((p - P.grid0.xyz) / P.grid1.xyz, vec3f(0.0), vec3f(n - 1) - 0.001);
  let i0 = vec3i(floor(g)); let f = g - floor(g);
  let w0 = TAU / frame.timing.x;
  let ph = loopPhase() * TAU;
  let stride = 1 + 2 * SK;
  //
  var cs: array<vec2f, ${SURGE_HARMONICS}>;
  for (var k = 0; k < SK; k++) { let a = ph * f32(k + 1); cs[k] = vec2f(cos(a), sin(a)); }
  for (var c = 0; c < 8; c++) {
    let o = vec3i(c & 1, (c >> 1) & 1, (c >> 2) & 1);
    let ii = min(i0 + o, n - 1);
    let wv = mix(1.0 - f, f, vec3f(o));
    let w = wv.x * wv.y * wv.z;
    if (w <= 0.0) { continue; }
    let base = ((ii.z * n.y + ii.y) * n.x + ii.x) * stride;
    s.mean += surge[base].xyz * w;
    for (var k = 0; k < SK; k++) {
      let re = surge[base + 1 + 2 * k].xyz; let im = surge[base + 2 + 2 * k].xyz;
      let e = cs[k];
      //
      let v = re * e.x - im * e.y;
      //
      let dd = (re * e.y + im * e.x) / (f32(k + 1) * w0);
      s.v += v * w; s.d += dd * w;
    }
  }
  return s;
}

//SURGE_AT
//CAUSTIC_AT

//
fn hg(c: f32, g: f32) -> f32 { let g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5)); }

//
//
fn partPhase(c: f32, broad: f32) -> f32 {
  let cc = min(c, 0.9986);
  let petzold = 0.4563 * hg(cc, 0.9883) + 0.5415 * hg(cc, 0.8775) + 0.0022 * hg(cc, -0.5801);
  let wide = 0.75 * hg(cc, 0.6) + 0.25 * hg(cc, -0.2);
  return mix(petzold, wide, broad);
}

fn rotAxis(v: vec3f, k: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }

@compute @workgroup_size(64) fn simMain(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  if (idx >= u32(P.a.w)) { return; }
  let pt = parts[idx];
  var o: POut;
  o.pos = vec4f(0.0); o.col = vec4f(0.0); o.ax = vec4f(1.0, 0.0, 1.0, 0.0); o.ext = vec4f(0.0); o.med = vec4f(0.0); o.tr = vec4f(0.0);

  let layer = i32(pt.shape.z);
  let L = layers[layer * 2];        //
  let L2 = layers[layer * 2 + 1];   //
  let seed = pt.home.w;
  let t = frameTime();
  let D = frame.timing.x;
  let ph = loopPhase();

  //
  let cyc = pt.life.y;
  let lu = fract(ph * cyc + pt.life.x);
  let lifeT = (lu - 0.5) * D / cyc;             //
  let env = smoothstep(0.0, 0.12, lu) * smoothstep(1.0, 0.88, lu);

  let cam = frame.camPos.xyz;
  let vsize = L.xyz;
  let isBed = L2.w < 0.0;
  var center = cam + frame.camFwd.xyz * L.w * vsize.x;

  //
  var p = pt.home.xyz * vsize + pt.clump.xyz;
  if (isBed) { p.y = 0.0; }

  //
  var vel = P.b.xyz * pt.life.w + surgeMean(center) + vec3f(0.0, -pt.life.z, 0.0);
  if (isBed) { vel.y = 0.0; }
  p += vel * lifeT;

  //
  let tph = ph * TAU;
  let q = p;
  var wand = vec3f(0.0);
  wand += vec3f(sin(q.y * 0.9 + q.z * 0.4 + tph * 2.0), 0.0, cos(q.x * 0.7 - q.y * 0.5 + tph * 3.0)) * 0.10;
  wand += vec3f(cos(q.z * 1.7 + tph * 4.0 + 1.3), sin(q.x * 1.3 + q.z * 0.8 + tph * 3.0) * 0.5, sin(q.y * 1.5 - tph * 5.0)) * 0.05;
  wand += vec3f(sin(q.z * 3.1 - tph * 6.0 + q.y), cos(q.x * 2.9 + tph * 5.0) * 0.4, sin(q.x * 3.3 + tph * 7.0)) * 0.018;
  //
  let js = seed * 37.0;
  wand += vec3f(sin(tph * 3.0 + js), sin(tph * 2.0 + js * 1.7) * 0.6, cos(tph * 4.0 + js * 0.7)) * 0.012 * sHash(seed);
  if (isBed) { wand.y = abs(wand.y) * 0.5; }
  p += wand;
  //
  let w0 = TAU / D;
  var wandV = vec3f(cos(q.y * 0.9 + q.z * 0.4 + tph * 2.0) * 2.0, 0.0, -sin(q.x * 0.7 - q.y * 0.5 + tph * 3.0) * 3.0) * 0.10;
  wandV += vec3f(-sin(q.z * 1.7 + tph * 4.0 + 1.3) * 4.0, cos(q.x * 1.3 + q.z * 0.8 + tph * 3.0) * 1.5, -cos(q.y * 1.5 - tph * 5.0) * 5.0) * 0.05;
  wandV *= w0;

  //
  var rel = p - center;
  if (isBed) { rel.y = 0.0; }
  rel = rel - vsize * round(rel / vsize);
  if (isBed) { rel.y = 0.0; }
  var wp = center + rel;

  //
  let hgt = pt.clump.y;
  if (isBed) { wp.y = bedInfo(wp.x, wp.z).y + hgt + wand.y; }
  let sg = surgeAt(wp);
  var bedSand = 0.0;
  var bedFade = 1.0;
  if (isBed) {
    //
    wp += vec3f(sg.d.x, 0.0, sg.d.z) * P.e.x;
    let bi = bedInfo(wp.x, wp.z);
    bedSand = bi.z;
    wp.y = bi.y + hgt * mix(1.3, 0.8, bi.z) + wand.y + length(sg.v.xz) * 0.15 * sHash(seed + 9.0) * mix(0.5, 1.2, bi.z);
    //
    let keep = mix(0.45, 1.0, bi.z);
    bedFade = smoothstep(keep + 0.1, keep - 0.1, sHash(seed + 31.0)) * (1.0 - smoothstep(1.2, 2.5, bedSlope(wp.x, wp.z)));
    bedFade *= mix(0.6, 1.0, bi.w);
  } else {
    wp += sg.d * P.e.x;
  }

  //
  var stirred = 0.0;
  if (P.manta.w > 0.0 && !isBed) {
    let wp0 = wp;
    for (var wb = 0; wb < 4; wb++) {
      let o0 = wb * 20;
      if (distance(wp0, P.wake[o0 + 8].xyz) > 10.0) { continue; }
      var best = 1e9; var bk = 0; var bf = 0.0;
      for (var k = 0; k < 9; k++) {
        let a = P.wake[o0 + k * 2].xyz; let b = P.wake[o0 + k * 2 + 2].xyz;
        let ab = b - a;
        if (dot(ab, ab) > 25.0) { continue; }
        let f = clamp(dot(wp0 - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
        let d = distance(wp0, a + ab * f);
        if (d < best) { best = d; bk = o0 + k * 2; bf = f; }
      }
      if (best < 5.0) {
        let a = P.wake[bk]; let b = P.wake[bk + 2];
        let ra = P.wake[bk + 1]; let rb = P.wake[bk + 3];
        let age = mix(a.w, b.w, bf);
        let ag = max(age, 0.0);
        let right = normalize(mix(ra.xyz, rb.xyz, bf)) * sign(P.manta.z);
        let strength = mix(ra.w, rb.w, bf) * P.manta.w;
        let fwd = normalize(a.xyz - b.xyz + vec3f(1e-5, 0.0, 0.0));
        let up = cross(fwd, right);
        let rel = wp0 - mix(a.xyz, b.xyz, bf);
        let x = dot(rel, right); let y = dot(rel, up);
        //
        let body = exp(-age * age / 0.12) * exp(-(x * x / 2.6 + y * y / 0.35));
        var disp = (right * x * 0.25 + up * sign(y + 1e-4) * 0.18) * body * P.manta.w;
        //
        let grow = (1.0 - exp(-ag / 1.2)) * (1.0 - smoothstep(3.0, 8.0, ag)) * smoothstep(-0.4, 0.2, age) * (1.0 - smoothstep(3.0, 5.0, best));
        let core = abs(P.manta.z) * (1.0 + 0.3 * ag);
        let sink = -P.manta.y * ag;
        for (var side = -1.0; side <= 1.0; side += 2.0) {
          let q2 = vec2f(x, y) - vec2f(side * P.manta.x, sink);
          let r2 = dot(q2, q2);
          let ang = side * strength * grow * 2.6 * (core * core * 1.6) / (r2 + core * core * 1.6);
          let cs = cos(ang); let sn = sin(ang);
          let rq = vec2f(q2.x * cs - q2.y * sn, q2.x * sn + q2.y * cs) - q2;
          disp += right * rq.x + up * rq.y;
        }
        let mid = exp(-x * x / 1.8 - (y - sink) * (y - sink) / 1.2);
        disp += (up * -0.45 + fwd * 0.3) * mid * strength * grow;
        stirred = max(stirred, clamp(length(disp) * 2.0, 0.0, 1.0));
        wp += disp;
      }
    }
  }

  //
  var rr = length(rel / (vsize * 0.5));
  if (isBed) { rr = length(rel.xz / (vsize.xz * 0.5)); }
  var fade = 1.0 - smoothstep(L2.x, 1.0, rr);
  let dcam = distance(wp, cam);
  if (L2.y > 0.0) { fade *= smoothstep(L2.y - L2.z, L2.y, dcam); }
  fade *= env;
  //
  fade *= smoothstep(-0.15, -0.8, wp.y);
  //
  //
  {
    let hn = sHash(seed + 41.0);
    let bigN = smoothstep(0.004, 0.012, pt.shape.x * abs(L2.w));
    let keepNear = smoothstep(0.62, 0.72, hn);
    let d0 = mix(1.1 + 1.3 * fract(hn * 7.31), 0.45, keepNear) + 0.5 * bigN;
    fade *= smoothstep(d0, d0 * 1.6 + 0.2, dcam);
  }
  //
  if (!isBed) {
    let bi = bedInfo(wp.x, wp.z);
    fade *= smoothstep(-1.5, -0.3, wp.y - bi.x);
    //
    fade *= mix(1.0, smoothstep(-0.4, 0.05, wp.y - bi.y), step(bi.x + 0.1, bi.y));
  } else { fade *= bedFade; }

  let toP = wp - cam;
  let vz = dot(toP, frame.camFwd.xyz);
  if (fade <= 0.001 || vz < 0.05) { outp[idx] = o; return; }

  //
  let clip = frame.viewProj * vec4f(wp, 1.0);
  let ndc = clip.xy / clip.w;
  let pxPerM = frame.proj[1][1] * frame.resolution.y * 0.5 / vz;   //
  let radiusM = pt.shape.x * abs(L2.w);
  let rGeo = radiusM * pxPerM;
  let typ = pt.shape.y;

  //
  let focus = P.a.x;
  var coc = P.a.y * P.c.w * abs(vz - focus) / vz;
  if (vz > focus) { coc *= 0.2; }
  let minR = P.c.y;

  //
  let tc = pt.tune.z;
  let ax0 = normalize(vec3f(sHash(seed + 1.0), sHash(seed + 2.0), sHash(seed + 3.0)) - 0.5 + vec3f(0.001, 0.002, 0.003));
  let ang = tph * tc + seed * TAU + dot(sg.d, vec3f(1.3, 0.7, 1.1)) * 2.0;
  var nrm = rotAxis(normalize(vec3f(0.3, 1.0, 0.2)), ax0, ang);
  let tng = rotAxis(normalize(cross(nrm, ax0) + vec3f(1e-3)), nrm, sHash(seed + 5.0) * TAU);
  let V = normalize(cam - wp);
  let Ld = frame.sunDir.xyz;

  let camR = vec3f(frame.view[0][0], frame.view[1][0], frame.view[2][0]);
  let camU = vec3f(frame.view[0][1], frame.view[1][1], frame.view[2][1]);
  let b2 = cross(nrm, tng);
  let sMaj = vec2f(dot(tng, camR), dot(tng, camU));
  let sMin = vec2f(dot(b2, camR), dot(b2, camU));
  let aspect = pt.shape.w;
  //
  let A = sMaj * aspect; let B = sMin;
  let ca = A.x * A.x + B.x * B.x;
  let cb = A.x * A.y + B.x * B.y;
  let cc = A.y * A.y + B.y * B.y;
  let tr2 = ca + cc; let det = ca * cc - cb * cb;
  let dsc = sqrt(max(tr2 * tr2 * 0.25 - det, 0.0));
  let l1 = tr2 * 0.5 + dsc; let l2 = max(tr2 * 0.5 - dsc, 0.0);
  var mdir = vec2f(cb, l1 - ca);
  if (abs(cb) < 1e-5) { mdir = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), ca >= cc); }
  mdir = normalize(mdir);
  if (dot(mdir, sMaj) < 0.0 || (abs(dot(mdir, sMaj)) < 1e-4 && dot(mdir, sMin) < 0.0)) { mdir = -mdir; }
  //
  var flat = 1.0;
  if (typ < 0.5 || (typ > 2.5 && typ < 3.5)) { flat = 0.7; }
  if (typ > 4.5) { flat = 0.0; }
  let sq = sqrt(aspect);
  var gMaj = sqrt(l1) / sq;            //
  var gMin = sqrt(l2) / sq;
  gMaj = mix(1.0, gMaj, flat); gMin = mix(1.0, gMin, flat);
  if (typ > 1.5 && typ < 2.5) { gMaj = max(sqrt(l1) / aspect, 0.3); gMin = 0.4; }

  //
  let pgMaj = rGeo * gMaj; let pgMin = rGeo * gMin;
  let blur2 = coc * coc + minR * minR;
  var rMaj = sqrt(pgMaj * pgMaj + blur2);
  var rMin = sqrt(pgMin * pgMin + blur2);
  //
  var cover = (pgMaj * pgMin) / (rMaj * rMin);
  //
  let hs = max(P.c.w, 0.25);
  let cocN = coc / hs;
  let cocRel = clamp(coc / max(sqrt(rMaj * rMin), 1e-3), 0.0, 1.0);
  let defocus = max(cocRel, smoothstep(0.8, 3.0, cocN));
  //
  let blurK = smoothstep(0.45, 0.95, cocRel) * smoothstep(0.6, 2.0, cocN);
  let rG = sqrt(rMaj * rMin);
  let roundK = max(blurK, smoothstep(3.0, 6.0, cocN)) * 0.8;
  rMaj = mix(rMaj, rG, roundK); rMin = mix(rMin, rG, roundK);
  //
  let zoom = clamp(frame.proj[1][1] / 2.15, 1.0, 2.5);
  let rCap = P.mb.w * hs * mix(zoom, 1.0, smoothstep(0.5, 1.0, defocus));
  let capQ = max(rG, max(rMaj, rMin) * 0.6) / rCap;
  let capS = inverseSqrt(sqrt(1.0 + capQ * capQ * capQ * capQ));
  rMaj *= capS; rMin *= capS;
  //
  cover *= mix(1.0, 0.55, smoothstep(1.0, 4.0, cocN));

  //
  var tail = 0.0;
  if (typ < 0.5 && !isBed && P.mb.z > 0.0) {
    let big = smoothstep(0.008, 0.015, radiusM);
    tail = big * step(0.45, sHash(seed + 21.0)) * P.mb.z;
  }
  if (tail > 0.0) {
    //
    let tdir = normalize(vec3f(0.0, 1.0, 0.0) + sg.v * 0.6 + vec3f(sHash(seed + 22.0) - 0.5, 0.0, sHash(seed + 23.0) - 0.5) * 0.5);
    var ts = vec2f(dot(tdir, camR), dot(tdir, camU));
    let tl = length(ts);
    tail *= tl;
    if (tl > 1e-3) {
      ts /= tl;
      //
      let mnr0 = vec2f(-mdir.y, mdir.x);
      let ca2 = dot(ts, mdir); let cb2 = dot(ts, mnr0);
      let a2 = rMaj * rMaj * ca2 * ca2 + rMin * rMin * cb2 * cb2;
      let area = rMaj * rMin;
      rMaj = sqrt(a2); rMin = area / rMaj;
      mdir = ts;
    }
  }

  //
  if (P.mb.x > 0.0) {
    var pv = vel + wandV + sg.v * P.e.x;
    if (isBed) { pv.y = 0.0; }
    let pc = P.prevVP * vec4f(wp - pv * P.mb.x, 1.0);
    if (pc.w > 0.05) {
      var mv = (ndc - pc.xy / pc.w) * frame.resolution.xy * 0.5;
      let ml = length(mv);
      let mbCap = min(P.mb.y, 2.5 * rCap);
      if (ml > mbCap) { mv *= mbCap / ml; }
      if (ml > 0.05) {
        //
        let k = mix(0.25, 0.33, defocus);
        let mnr0 = vec2f(-mdir.y, mdir.x);
        let A2 = rMaj * rMaj; let B2 = rMin * rMin;
        let c00 = A2 * mdir.x * mdir.x + B2 * mnr0.x * mnr0.x + k * mv.x * mv.x;
        let c01 = A2 * mdir.x * mdir.y + B2 * mnr0.x * mnr0.y + k * mv.x * mv.y;
        let c11 = A2 * mdir.y * mdir.y + B2 * mnr0.y * mnr0.y + k * mv.y * mv.y;
        let h = 0.5 * (c00 + c11);
        let dd = sqrt(max(h * h - (c00 * c11 - c01 * c01), 0.0));
        let e1 = h + dd; let e2 = max(h - dd, 1e-6);
        var nd = vec2f(c01, e1 - c00);
        if (abs(c01) < 1e-6) { nd = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), c00 >= c11); }
        nd = normalize(nd);
        if (dot(nd, mdir) < 0.0) { nd = -nd; }
        let area0 = rMaj * rMin;
        rMaj = sqrt(e1); rMin = sqrt(e2);
        cover *= area0 / (rMaj * rMin);
        mdir = nd;
      }
    }
  }
  let rEff = max(rMaj * (1.0 + tail * 1.5), rMin);

  //
  let margin = rEff * 2.5 / frame.resolution.xy * 2.0 + 0.02;
  if (any(abs(ndc) > vec2f(1.0) + margin)) { outp[idx] = o; return; }

  //
  let mu = dot(-V, Ld);              //
  let shadow = sunShadowTap(wp);   //
  let caus = max(partCaustic(wp, Ld, max(radiusM, coc / pxPerM)).g, 0.0);
  //
  let shaft = caus * mix(0.3, 1.25, smoothstep(0.6, 1.9, caus));
  let lw = vec3f(0.2126, 0.7152, 0.0722);
  let sun = max(sunIrradiance(wp), vec3f(0.0));
  let E = min(sun, vec3f(sun.g * 1.3)) * shaft * shadow;

  var albedo = vec3f(pt.tune.x);
  let tint = pt.tune.w;
  //
  albedo *= mix(vec3f(1.0, 0.97, 0.90), vec3f(0.85, 0.95, 0.80), smoothstep(0.3, 0.7, tint));
  albedo *= mix(vec3f(1.0), vec3f(0.95, 0.82, 0.66), smoothstep(0.75, 1.0, tint));

  var broad = 0.3;
  var opacity = pt.tune.y;
  var glint = 0.0;
  let H = normalize(Ld + V);
  let nh = abs(dot(nrm, H));
  //
  let turn = mix(0.45, 1.5, nh * nh);
  if (typ > 0.5 && typ < 1.5) {
    //
    glint = (pow(nh, 60.0) * 1.6 + pow(nh, 12.0) * 0.15) * P.e.z;
    broad = 0.25;
  } else if (typ > 2.5 && typ < 3.5) {
    //
    albedo *= mix(vec3f(0.55, 0.45, 0.35), vec3f(1.05, 1.0, 0.9), step(mix(0.85, 0.35, bedSand), tint) * f32(isBed));
    broad = 0.45;
  } else if (typ > 3.5 && typ < 4.5) {
    //
    glint = pow(nh, 30.0) * 0.8 * P.e.z;
    broad = 0.25;
  } else if (typ > 4.5) {
    broad = 0.5;
    glint = pow(max(dot(reflect(-V, nrm), Ld), 0.0), 8.0) * 0.5;
  }

  //
  let fwd = mix(0.35, 1.3, smoothstep(-0.2, 0.6, mu));
  let ph0 = partPhase(mu, broad);
  let phase = ph0 / (1.0 + ph0 * 6.0) * 1.15 * fwd;
  var rad = albedo * E * (phase * turn + glint * 0.2) * P.a.z;
  //
  let amb = ambientIrradiance(wp, vec3f(1.0, 0.0, 0.0)) / PI;
  rad += albedo * amb * P.e.y;
  //
  rad *= 1.0 + 0.6 * stirred;

  //
  let cov = clamp(cover * fade, 0.0, 1.0);
  let a = opacity * cov;
  var scat = min(rad * cov, vec3f(40.0));

  //
  let T = mediumTransmittance(wp);
  let inscat = applyMediumForward(vec3f(0.0), wp);
  //
  let bgL = max(1.15 * dot(inscat, lw) / max(1.0 - dot(T, lw), 0.02), 1e-3);
  //
  let hue = inscat / max(dot(inscat, lw), 1e-5);
  scat = mix(scat, min(hue, vec3f(2.5)) * dot(scat, lw), 0.4);
  //
  let bigW = smoothstep(2.0, 6.0, sqrt(rMaj * rMin) / hs) * mix(0.3, 1.0, max(blurK, smoothstep(3.0, 6.0, cocN)));
  //
  let lim = bgL / (1.0 + bgL * 2.0) * mix(1.25, 0.32, bigW);
  let kq = dot(scat * T, lw) / lim;
  scat *= inverseSqrt(1.0 + kq * kq);
  //
  if (kq < 0.004) { outp[idx] = o; return; }

  o.pos = vec4f(wp, rMaj);
  o.col = vec4f(scat, a);
  o.ax = vec4f(mdir, tail, defocus);
  o.ext = vec4f(vz, seed, typ, max(radiusM * 4.0, 0.05) + coc / pxPerM);
  o.med = vec4f(inscat, max(blurK, smoothstep(3.0, 6.0, cocN)));
  o.tr = vec4f(T, rMin);
  outp[idx] = o;
  atomicAdd(&visCount[0], 1u);
}
`;

export function surgeAtWGSL(direct) {
  if (direct && direct.startsWith('fn ')) return direct + '\n';
  if (!direct)
    return 'fn surgeAt(p: vec3f) -> SurgeS { return surgeGridAt(p); }\nfn surgeMean(p: vec3f) -> vec3f { return surgeGridAt(p).mean; }';
  return `fn surgeMean(p: vec3f) -> vec3f { return P.grid1.xyz; }
fn surgeAt(p: vec3f) -> SurgeS {
  var s: SurgeS;
  s.d = ${direct};
  s.mean = P.grid1.xyz;
  s.v = surfaceSurge(p) - s.mean;
  return s;
}`;
}

export function publicVolumeCaustic(sharedWGSL) {
  const m = /fn\s+volumeCaustic\s*\(([^)]*)\)\s*->\s*([A-Za-z0-9_<>]+)/.exec(sharedWGSL.replace(/\/\/[^\n]*/g, ''));
  if (!m) return null;
  const args = m[1]
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean)
    .map((a) => a.split(':').map((x) => x.trim()));
  const call = [];
  let pos = false;
  for (const [name, type] of args) {
    if (/^vec3/.test(type) && !pos) {
      call.push('p');
      pos = true;
    } else if (type === 'f32' && /lod/i.test(name)) call.push('0.0');
    else if (type === 'f32') call.push('fp');
    else return null;
  }
  if (!pos) return null;
  const c = `volumeCaustic(${call.join(', ')})`;
  if (/^vec3/.test(m[2])) return c;
  if (/^vec4/.test(m[2])) return `${c}.xyz`;
  if (m[2] === 'f32') return `vec3f(${c})`;
  return null;
}
export function hasVolumeCaustics(sharedWGSL) {
  if (publicVolumeCaustic(sharedWGSL)) return true;
  return (
    /fn\s+wSliceC\s*\(/.test(sharedWGSL) &&
    /fn\s+wQ\s*\(/.test(sharedWGSL) &&
    /sliceZ\s*:\s*vec4f/.test(sharedWGSL) &&
    /caus2\s*:\s*vec4f/.test(sharedWGSL) &&
    /bottom2\s*:\s*vec4f/.test(sharedWGSL)
  );
}
function causticWGSL(volume) {
  if (typeof volume === 'string') return `fn partCaustic(p: vec3f, L: vec3f, fp: f32) -> vec3f { return ${volume}; }`;
  if (!volume) return 'fn partCaustic(p: vec3f, L: vec3f, fp: f32) -> vec3f { return causticFactor(p, L); }';
  return `fn partCaustic(p: vec3f, L: vec3f, fp: f32) -> vec3f {
  if (W.bottom2.w <= 0.0) { return vec3f(1.0); }
  let z = max(-p.y, 0.0);
  let texel = W.caus2.y / 512.0;
  let lod = clamp(log2(max(fp * 2.0, 0.01) / texel), 0.0, 6.0);
  var c = wSliceC(wQ(p), z, lod);
  if (z < W.sliceZ.x) { c = mix(1.0, c, smoothstep(0.0, W.sliceZ.x, z)); }
  return vec3f(mix(1.0, c, W.bottom2.w));
}`;
}
export function computeWGSL(direct, volumeCaustics = false) {
  return COMPUTE.replace('//SURGE_AT', surgeAtWGSL(direct)).replace('//CAUSTIC_AT', causticWGSL(volumeCaustics));
}

export const DRAW = `
@group(2) @binding(0) var<uniform> P: PParams;
@group(2) @binding(1) var<storage, read> outp: array<POut>;
@group(2) @binding(2) var depthTex: texture_depth_2d;

struct VO {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) col: vec4f,
  @location(2) @interpolate(flat) info: vec4f,   //
  @location(3) @interpolate(flat) med: vec4f,
  @location(4) @interpolate(flat) tr: vec4f,
  @location(5) @interpolate(flat) ext: vec4f,    //
  @location(6) @interpolate(flat) rnd: vec4f,    //
};

@vertex fn vsP(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO;
  let p = outp[ii];
  let corner = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u)) * 2.0 - 1.0;
  o.uv = vec2f(0.0); o.col = vec4f(0.0); o.info = vec4f(0.0); o.med = vec4f(0.0); o.tr = vec4f(0.0); o.ext = vec4f(0.0); o.rnd = vec4f(0.0);
  if (p.pos.w <= 0.0 || p.col.a + dot(p.col.rgb, vec3f(1.0)) <= 1e-5) {
    o.pos = vec4f(2.0, 2.0, 2.0, 1.0);
    return o;
  }
  let rMaj = p.pos.w;
  let rMin = p.tr.w;
  let defocus = p.med.w;
  let support = select(2.0, 1.4, defocus >= 0.99);
  let maj = p.ax.xy; let mnr = vec2f(-maj.y, maj.x);
  let tail = p.ax.z * (1.0 - smoothstep(0.2, 0.6, p.ax.w));
  var uvc = corner * support;
  if (uvc.x > 0.0) { uvc.x += tail * 3.2; }
  let offPx = maj * uvc.x * rMaj + mnr * uvc.y * rMin;
  var clip = frame.viewProj * vec4f(p.pos.xyz, 1.0);
  clip = vec4f(clip.xy + offPx * 2.0 / frame.resolution.xy * clip.w, clip.z, clip.w);
  o.pos = clip;
  o.uv = uvc;
  o.col = p.col;
  o.info = vec4f(defocus, p.ext.y, p.ext.z, p.ext.x);
  o.med = p.med;
  o.tr = p.tr;
  o.ext = vec4f(p.ext.w, clamp(1.6 / rMin, 0.12, 0.9), rMin, tail);
  let sd = p.ext.y;
  o.rnd = vec4f(hash33(vec3f(sd * 1.37, sd * 0.71, 3.1)), hash11(sd * 5.3 + 1.7));
  return o;
}

fn lobe(uv: vec2f, c: vec2f, r: vec2f) -> f32 { let d = (uv - c) / r; return exp(-dot(d, d)); }

@fragment fn fsP(i: VO) -> @location(0) vec4f {
  let uv = i.uv;
  let defocus = i.info.x;
  let seed = i.info.y;
  let typ = i.info.z;
  let h = i.rnd;
  let r = length(uv);
  let rr = r * r;
  //
  let win = 1.0 - smoothstep(1.3, 1.95, r);


  //
  let bend = (h.x - 0.5) * 0.9;
  let w = vec2f(uv.x, uv.y - bend * (uv.x * uv.x - 0.4));
  let flip = select(-1.0, 1.0, h.w > 0.5);
  let b = vec2f(w.x * flip, w.y);

  var shape: f32;
  if (typ < 0.5 || (typ > 2.5 && typ < 3.5)) {
    //
    let core = lobe(b, vec2f(-0.35, 0.1 * (h.y - 0.5)), vec2f(0.55, 0.5 + 0.15 * h.z));
    let l1 = lobe(b, vec2f(0.45 + 0.3 * h.y, (h.z - 0.5) * 0.9), vec2f(0.5, 0.36)) * (0.5 + 0.5 * h.x);
    let l2 = lobe(b, vec2f(-0.1 + 0.5 * h.z, select(0.6, -0.6, h.z > 0.5)), vec2f(0.36, 0.32)) * (0.3 + 0.6 * h.y);
    let l3 = lobe(b, vec2f(-0.95, (h.y - 0.5) * 0.8), vec2f(0.3)) * 0.6 * step(0.4, h.x);
    shape = min(core * 1.5 + l1 + l2 + l3, 1.7);
  } else if (typ < 1.5) {
    //
    let taper = mix(0.75, 0.3, smoothstep(-0.8, 1.0, b.x));
    let d = vec2f(b.x / 0.95, b.y / taper);
    let e = dot(d, d);
    shape = exp(-e * e * 0.8) * (1.15 - 0.35 * b.x) * (0.8 + 0.3 * sin(b.x * 4.0 + h.y * 6.0));
  } else if (typ < 2.5) {
    //
    let s1 = seed * 11.0;
    let y = uv.y - 0.35 * sin(uv.x * 2.5 + s1) - 0.15 * sin(uv.x * 6.1 + s1 * 2.0);
    let along = exp(-uv.x * uv.x * 1.8);
    let thick = 0.3 + 0.1 * sin(uv.x * 5.0 + s1);
    shape = exp(-y * y / (thick * thick) * 0.5) * along * 1.3 * (0.75 + 0.25 * sin(uv.x * 9.0 + s1));
  } else if (typ < 4.5) {
    //
    shape = lobe(b, vec2f(-0.3, 0.0), vec2f(0.65)) * 1.5 + lobe(b, vec2f(0.6, 0.0), vec2f(0.6, 0.3)) * 0.5;
  } else {
    //
    let rim = exp(-pow((r - 0.7) / 0.18, 2.0));
    let hl = exp(-dot(uv - vec2f(-0.28, 0.32), uv - vec2f(-0.28, 0.32)) * 25.0) * 1.2;
    shape = rim * 0.9 + exp(-rr * 3.0) * 0.12 + hl;
  }

  //
  let ew = max(i.ext.y, 0.6);
  let bokeh = (1.0 - smoothstep(1.0 - ew, 1.0 + 0.35, r)) * (1.0 - 0.2 * min(rr, 1.0));

  //
  let tiny = 1.0 - smoothstep(1.2, 2.6, i.ext.z);
  let soft = lobe(b, vec2f(-0.2, 0.0), vec2f(0.95, 0.9)) * 1.1;
  var inten = mix(mix(shape, soft, tiny * 0.85) * win, bokeh, defocus);
  //
  let tail = i.ext.w;
  if (tail > 0.0 && uv.x > 0.0) {
    let L = tail * 3.2 + 0.6;
    let u = uv.x / L;
    let s1 = seed * 17.0;
    let y = uv.y - 0.18 * sin(uv.x * 1.7 + s1) * u - 0.08 * sin(uv.x * 4.3 + s1 * 2.0);
    let tw = mix(0.55, 0.18, clamp(u, 0.0, 1.0)) + 0.25 * defocus;
    let strand = exp(-y * y / (tw * tw)) * pow(clamp(1.0 - u, 0.0, 1.0), 1.5) * smoothstep(0.0, 0.8, uv.x);
    let beads = 1.0 + 0.3 * sin(uv.x * 5.0 + s1);
    inten = max(inten, strand * beads * 0.45 * tail);
  }

  //
  let dims = vec2f(textureDimensions(depthTex));
  let pxy = vec2i(clamp(i.pos.xy, vec2f(0.0), dims - 1.0));
  let sd = textureLoad(depthTex, pxy, 0);
  if (sd > 0.0) {
    let sceneZ = frame.timing.z / sd;
    inten *= clamp((sceneZ - i.info.w) / i.ext.x, 0.0, 1.0);
  }
  if (inten <= 0.003) { discard; }

  let a = clamp(i.col.a * inten, 0.0, 1.0);
  let rgb = i.col.rgb * inten * i.tr.rgb + i.med.rgb * a;
  return vec4f(rgb, a);
}
`;
