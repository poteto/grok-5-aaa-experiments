//
export const TAPS = [
  [0, 0],
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];
export const PARAMS = [
  ['nmax', 7.5],
  ['nmin', 4],
  ['gStill', 1.55],
  ['gMove', 1.2],
  ['falloff', 7],
  ['gFlat', 1.1],
  ['react', 1.1],
  ['reactT', 0.3],
  ['soft', 0.7],
  ['keep', 1.3],
  ['wide', 1.1],
  ['young', 0.25],
  ['kA', 0.65],
  ['kB', 0.95],
  ['kC', -0.26],
  ['kGrain', 0.45],
  ['grainLo', 0.84],
  ['grainHi', 1.27],
  ['grainSoft', 0.42],
  ['grainN', 1.8],
  ['grainC', 0.1],
  ['clipDrop', 0.4],
  ['softClip', 0.45],
  ['floor', 0.0002],
  ['upRadius', 1.1],
  ['upN', 1],
  ['nFrozen', 64],
  ['rate', 0.3],
  ['upGrain', 0.6],
  ['hue', 0.2],
  ['upSoft', 0.7],
  ['softClipMove', 0.2],
  ['grainHold', 0.85],
  ['moveK', 1.2],
  ['grainDrop', 0.4],
  ['restSoft', 0.85],
  ['guard', 1],
  ['flatGrain', 0.1],
  ['bend', 0.012],
  ['hold', 0.2],
  ['damp', 0.3],
  ['jw', 3],
  ['nLock', 16],
  ['lockS', 1.8],
  ['lockF', 0.6],
  ['lockRe', 1.5],
];
const PN = Object.fromEntries(PARAMS.map(([n], i) => [n, `u.p[${i >> 2}].${'xyzw'[i & 3]}`]));
export const NP = Math.ceil(PARAMS.length / 4);
export const NVEC = 5 + NP;
const PAIRS = [
  [5, 3],
  [3, 6],
  [1, 0],
  [0, 2],
  [7, 4],
  [4, 8],
  [5, 1],
  [1, 7],
  [3, 0],
  [0, 4],
  [6, 2],
  [2, 8],
];
const FW = TAPS.map((_, i) => `u.fw[${i >> 2}].${'xyzw'[i & 3]}`);

//
export function resolveWGSL(up, fast = false) {
  const nb = TAPS.map(
    ([x, y], i) => `
  let c${i} = textureLoad(tC, clamp(ip + vec2i(${x}, ${y}), vec2i(0), mx), 0).rgb;
  let l${i} = lum(c${i}); let y${i} = l${i} / (ie + l${i});`,
  ).join('');
  const sum = (f) => '(' + TAPS.map((_, i) => f(i)).join(' + ') + ')';
  const upk = up
    ? `var sh = vec3f(0.0); var ws = 0.0; so = vec3f(0.0); var wb = 0.0;
  let dx = vec3f(-1.0, 0.0, 1.0) - ofs.x; let dy = vec3f(-1.0, 0.0, 1.0) - ofs.y;
  let ox = dx * dx * $wide; let oy = dy * dy * $wide; let kx = dx * dx * (u.scl.x * u.scl.x * u.mv.z); let ky = dy * dy * (u.scl.y * u.scl.y * u.mv.z);
  ${TAPS.map(([x, y], i) => `{ let b = kern(ox.${'xyz'[x + 1]} + oy.${'xyz'[y + 1]}); so += c${i} * b; wb += b; let k = kern(kx.${'xyz'[x + 1]} + ky.${'xyz'[y + 1]}); sh += c${i} * k; ws += k; }`).join('\n  ')}
  so /= wb;
  let conf = ws * u.mv.z * (4.0 / 9.4248) * u.scl.x * u.scl.y; sh = select(so, sh / max(ws, 1e-6), ws > 1e-5);`
    : `let so = ${TAPS.map((_, i) => `c${i} * ${FW[i]}`).join(' + ')};
  let sh = c0; let conf = 1.0;`;
  const grainCode = `// grain: energy between neighbours relative to the patch variance (about 1 for white noise, low on edges)
  let adj = (${PAIRS.map(([a, b]) => `sq(y${a} - y${b})`).join(' + ')}) / (24.0 * vr + 1e-6);
  let grainS = saturate((adj - $grainLo) / ($grainHi - $grainLo)) * saturate((con - 0.03) / $grainC);`;
  const src = /*wgsl*/ `
struct RU {
  inRes: vec4f, outRes: vec4f, scl: vec4f,
  jit: vec4f,   // xy offset of samples in input px (y down), z reset, w exposure
  mv: vec4f,    // x 0 still 1 direct 2 rebased 3 camera only, y dt ratio, z 1/r^2 of upscale kernel, w history scale
  p: array<vec4f, ${NP}>,
  rH: mat4x4f, rV: mat4x4f, // clip now -> clip of the history frame / of the velocity's previous frame
  fw: array<vec4f, 3>, // prefilter weights for this frame's jitter, then [2].z how still the camera is, [2].w sample weight
};
@group(0) @binding(0) var<uniform> u: RU;
@group(0) @binding(1) var tC: texture_2d<f32>;
@group(0) @binding(2) var tV: texture_2d<f32>;
@group(0) @binding(3) var tD: texture_depth_2d;
@group(0) @binding(4) var tH: texture_2d<f32>;
@group(0) @binding(5) var sl: sampler;
@group(0) @binding(6) var sn: sampler;
@group(0) @binding(7) var tW: texture_2d<f32>; // accumulation weight, stored as sqrt(n / 64)
struct FO { @location(0) c: vec4f, @location(1) w: vec4f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0.0, 1.0); }

// decisions use compressed luma; accumulation stays in linear light
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.25, 0.5, 0.25)); }
fn work(c: vec3f) -> f32 { let l = lum(c) * u.jit.w; return l / (1.0 + l); }
fn kern(r2: f32) -> f32 { let k = saturate(1.0 - r2 * 0.3333); return k * k * k; }
fn unw(x: f32) -> f32 { return x * x * 64.0; }
fn prev(p: vec2i) -> vec4f { return vec4f(textureLoad(tH, p, 0).rgb, unw(textureLoad(tW, p, 0).x)); }
fn sq(x: f32) -> f32 { return x * x; }

// exact 2x2 core (also bounds for anti-ringing) plus four bilinear taps for the outer lobes
fn hist(p: vec2f, ks: f32) -> vec4f {
  let c = floor(p - 0.5) + 0.5; let f = p - c; let g = 1.0 - f; let q = f * g;
  let qb = $kB * ks * q * q; let ka = mix($kGrain, $kA, ks);
  let wa = -(ka * q * g + qb); let wd = -(ka * q * f + qb); let wc = $kC * ks * q * (g - f);
  let wb1 = g - 2.0 * wa + wd + wc; let wb2 = f - 2.0 * wd + wa - wc;
  let b = vec2i(c);
  let s11 = textureLoad(tH, b, 0); let s21 = textureLoad(tH, b + vec2i(1, 0), 0);
  let s12 = textureLoad(tH, b + vec2i(0, 1), 0); let s22 = textureLoad(tH, b + vec2i(1, 1), 0);
  let w12 = wb1 + wb2; let iv = u.outRes.zw; let mid = (c + wb2 / w12) * iv; let t0 = (c - 1.0) * iv; let t3 = (c + 2.0) * iv;
  var r = (s11.rgb * wb1.x + s21.rgb * wb2.x) * wb1.y + (s12.rgb * wb1.x + s22.rgb * wb2.x) * wb2.y;
  r += (textureSampleLevel(tH, sl, vec2f(mid.x, t0.y), 0.0).rgb * wa.y + textureSampleLevel(tH, sl, vec2f(mid.x, t3.y), 0.0).rgb * wd.y) * w12.x;
  r += (textureSampleLevel(tH, sl, vec2f(t0.x, mid.y), 0.0).rgb * wa.x + textureSampleLevel(tH, sl, vec2f(t3.x, mid.y), 0.0).rgb * wd.x) * w12.y;
  r /= 1.0 - (wa.x + wd.x) * (wa.y + wd.y);
  let lo = min(min(s11.rgb, s21.rgb), min(s12.rgb, s22.rgb)); let hi = max(max(s11.rgb, s21.rgb), max(s12.rgb, s22.rgb));
  return vec4f(clamp(r, lo, hi), unw(textureSampleLevel(tW, sl, p * iv, 0.0).x));
}

@fragment fn fs(@builtin(position) fc: vec4f) -> FO { let r = resolveAt(fc); return FO(vec4f(r.rgb, 1.0), vec4f(sqrt(r.a * (1.0 / 64.0)))); }
fn resolveAt(fc: vec4f) -> vec4f {
  let op = vec2i(fc.xy); let mx = vec2i(u.inRes.xy) - 1; let ex = u.jit.w; let ie = 1.0 / ex; let eps = 1e-4 * ie;
  ${up ? `let sp0 = fc.xy * u.scl.zw - 0.5 - u.jit.xy; let ipf = floor(sp0 + 0.5); let ip = vec2i(ipf); let ofs = sp0 - ipf; var so: vec3f;` : `let ip = op;`}
  ${nb}
  let m1 = ${sum((i) => 'y' + i)} * (1.0 / 9.0);
  let vr = ${sum((i) => `sq(y${i} - m1)`)} * (1.0 / 9.0);
  let sd = sqrt(vr);
  let con = sd / (m1 + 0.05);
  ${fast ? '' : grainCode}
  ${upk}
  let soft = ${up ? '$upSoft' : '$soft'};

  ${fast ? '' : 'let mode = u.mv.x;'}
  ${
    fast
      ? ''
      : `  if (u.jit.z > 0.5) { return vec4f(mix(sh, so, mix(soft, 0.9, grainS)), $keep); }
  if (mode < 0.5) {
    // nothing moves: progressive average
    let H = prev(op); var n = min(H.a, $nFrozen); var h = H.rgb;
    var lo = min(min(y0, min(min(y1, y2), min(y3, y4))), min(min(y5, y6), min(y7, y8)));
    var hi = max(max(y0, max(max(y1, y2), max(y3, y4))), max(max(y5, y6), max(y7, y8)));
    // drop stale history when content changed although time stood still
    let mg = $guard * (sd + 0.02 + 0.2 * m1); lo -= mg; hi += mg;
    let hy = work(h);
    if (hy > hi || hy < lo) {
      // only when the surrounding history disagrees the same way, which spares subpixel detail
      let hm = vec2i(u.outRes.xy) - 1; let up1 = hy > hi; var cnt = 0;
      ${[
        [-3, -3],
        [3, -3],
        [-3, 3],
        [3, 3],
      ]
        .map(
          ([x, y]) =>
            `{ let q = work(textureLoad(tH, clamp(op + vec2i(${x}, ${y}), vec2i(0), hm), 0).rgb); if ((up1 && q > hi) || (!up1 && q < lo)) { cnt++; } }`,
        )
        .join(' ')}
      if (cnt == 4) { h = so; n = 0.5; }
    }
    let e0 = saturate(1.0 - n / 12.0) * grainS * $restSoft${up ? ' * $upGrain' : ''};
    // round to nearest here: some GPUs truncate half-float writes, which darkens a long average
    return vec4f(quantizeToF16(mix(h, mix(sh, so, e0 * e0), conf / max(n + conf, 1e-5))), n + conf);
  }`
  }

  // nearest depth in the 3x3 from two gathers (seven texels)
  let g0 = textureGather(tD, sn, vec2f(ip) * u.inRes.zw);
  var bd = g0.y; var bp = ip;
  if (g0.x > bd) { bd = g0.x; bp = ip + vec2i(-1, 0); }
  if (g0.z > bd) { bd = g0.z; bp = ip + vec2i(0, -1); }
  if (g0.w > bd) { bd = g0.w; bp = ip + vec2i(-1, -1); }
  let g1 = textureGather(tD, sn, vec2f(ip + 1) * u.inRes.zw);
  if (g1.x > bd) { bd = g1.x; bp = ip + vec2i(0, 1); }
  if (g1.y > bd) { bd = g1.y; bp = ip + vec2i(1, 1); }
  if (g1.z > bd) { bd = g1.z; bp = ip + vec2i(1, 0); }
  ${fast ? grainCode : ''}
  // fine texture on one smooth surface, such as rock, is mostly detail worth keeping
  let bent = (abs(g0.x + g1.z - 2.0 * g0.y) + abs(g0.z + g1.x - 2.0 * g0.y)) / (bd + 1e-6);
  let grain = grainS * mix($flatGrain, 1.0, saturate(bent / $bend));
  var v = vec2f(0.0);
  if (bd > 0.0${fast ? '' : ' && mode < 1.5'}) { v = textureLoad(tV, bp, 0).xy; } else {
    let suv = (vec2f(bp) + 0.5 + u.jit.xy) * u.inRes.zw; let nd = vec2f(suv.x * 2.0 - 1.0, 1.0 - suv.y * 2.0);
    let h4 = u.rH * vec4f(nd, bd, 1.0);
    v = (nd - h4.xy / max(h4.w, 1e-6)) * vec2f(0.5, -0.5);
    ${
      fast
        ? ''
        : `if (bd > 0.0 && mode < 2.5) {
      let raw = textureLoad(tV, bp, 0).xy;
      let v4 = u.rV * vec4f(nd, bd, 1.0);
      var ob = raw - (nd - v4.xy / max(v4.w, 1e-6)) * vec2f(0.5, -0.5);
      let tol = 0.002 * length(raw) + 1.5e-5;
      ob = clamp(select(ob, vec2f(0.0), dot(ob, ob) < tol * tol), vec2f(-1.0), vec2f(1.0));
      v += ob * u.mv.y;
    }`
    }
  }
  let vpx = v * u.outRes.xy; let hp = fc.xy - vpx;
  if (any(hp < vec2f(0.0)) || any(hp > u.outRes.xy)) { return vec4f(mix(sh, so, mix(soft, 0.9, grainS)), $keep); }
  let speed = length(vpx);
  var H: vec4f;
  if (speed < 0.015) { H = prev(op); } else { H = hist(clamp(hp, vec2f(0.5), u.outRes.xy - 0.501), 1.0 - grain); }
  var h = H.rgb;
  let hr = lum(h); let hy = hr / (ie + hr);
  let sm = saturate(speed / $falloff);
  let fl = saturate(1.0 - con * 5.0);
  let g = mix(mix($gStill, $gMove, sm), $gFlat, fl)${up ? ' + 0.25 * (1.0 - fl)' : ''};
  let dv = hy - m1;
  let ext = max(sd * g, $floor);
  // loose check on hue, so that a change of colour alone is caught too
  let sl0 = l0 + eps; let hr1 = hr + eps;
  let me = max(abs(dv), abs(h.x * sl0 - c0.x * hr1) / (hr1 * sl0) * m1 * $hue) / ext;
${
  fast
    ? `var n = min(H.a, mix($nmax, $nmin, sm) * mix(1.0, $grainN, grain) * u.mv.w);`
    : `
  // Still pixels under a still camera: no resampling blur, so hold longer and trust edges more.
  let lock = u.fw[2].z * saturate(1.0 - speed * 2.0);
  let cap = mix($nmax, $nmin, sm) * mix(1.0, $grainN, grain);
  var n = min(H.a, mix(cap, max(cap, $nLock), lock) * u.mv.w);
`
}
  let n0 = n;
  if (me > 1.0) {
    let ic = 1.0 / me;
    let k = mix(ic, 1.0, $softClip * mix(1.0, $softClipMove, saturate(sm * $moveK + fl)));
    let ty = m1 + dv * k;
    h = mix(so / (lum(so) + eps), h / hr1, k) * (ty * ie / max(1.0 - ty, 0.002));
    n *= 1.0 - $clipDrop * (1.0 - ic) * (1.0 - $grainDrop * grain);
  }
  // disagreement beyond what the patch variance explains: content moving without vectors, such as steam
${
  fast
    ? `let dr = abs(dv) / (sd + 0.006 + 0.06 * m1);
  n *= 1.0 - 0.8 * saturate((dr - $reactT) * $react) * (1.0 - $grainHold * grain);`
    : `
  let dr = abs(dv) / (sd * mix(1.0, $lockS, lock) + (0.006 + 0.06 * m1) * mix(1.0, $lockF, lock));
  var rj = saturate((dr - $reactT) * mix($react, $lockRe, lock));
  if (lock > 0.0) {
    // compare patch means too: jitter noise on edges cancels there and real change, such as smoke, does not
    let o = ${up ? '0.75 * u.scl.xy' : 'vec2f(0.75)'};
    let pm = 0.25 * (work(textureSampleLevel(tH, sl, (fc.xy + o) * u.outRes.zw, 0.0).rgb) + work(textureSampleLevel(tH, sl, (fc.xy - o) * u.outRes.zw, 0.0).rgb)
      + work(textureSampleLevel(tH, sl, (fc.xy + vec2f(-o.x, o.y)) * u.outRes.zw, 0.0).rgb) + work(textureSampleLevel(tH, sl, (fc.xy + vec2f(o.x, -o.y)) * u.outRes.zw, 0.0).rgb));
    let pd = abs(pm - m1) / (1.1 * sd + 0.005 + 0.04 * m1);
    rj = mix(rj, max(0.6 * rj, saturate((pd - 0.35) * 1.5)), lock);
  }
  n *= 1.0 - 0.8 * rj * (1.0 - $grainHold * grain);`
}

  let young = saturate(1.0 - n * $young) * soft;
  let cur = mix(sh, so, mix(young, 1.0, $grainSoft * grain${up ? ' * $upGrain' : ''}));
  // samples nearer the pixel centre count more
  let w = ${up ? 'mix(conf, max(conf, 1.0), young)' : 'mix(u.fw[2].w, 1.0, 0.5 * young)'};
  // mild luminance weighting against sparkle; part of a rejection lasts only this frame
  let kc = w * (1.0 + lum(h) * ex * $damp) / (1.0 + lum(cur) * ex * $damp);
  return vec4f(mix(h, cur, kc / max(n + kc, 1e-4)), mix(n, n0, $hold) + w);
}`;
  return src.replace(/\$(\w+)/g, (_, n) => {
    if (!PN[n]) throw new Error(n);
    return PN[n];
  });
}
