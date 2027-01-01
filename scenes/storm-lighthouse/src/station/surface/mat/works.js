import { bakeWorks } from './works_bake.js';

const FACE = /* wgsl */ `
  let slow = fb(uv, 4, 3, 811);
  let jag = fb(uv, 28, 3, 812);
  let med = fb(uv + vec2f(jag) * 0.01, 12, 5, 814);
  let q = uv + vec2f(jag * 0.006, slow * 0.015 + jag * 0.005);
  let V1 = vor(q, vec2i(7, 12), 815, 1.0); let g1 = gc;
  let V2 = vor(q + 0.37 + vec2f(med * 0.01), vec2i(14, 22), 816, 1.0);
  let t1 = dot(V1.zw * 2.0 - 1.0, g1) * smoothstep(0.0, 0.35, V1.y);
  let t2 = dot(V2.zw * 2.0 - 1.0, gc) * smoothstep(0.0, 0.3, V2.y);
  let rough = smoothstep(-0.35, 0.3, slow);
  let P1 = vor(q + 0.61, vec2i(14, 18), 817, 1.0);
  let hollow = (1.0 - smoothstep(0.45, 0.6, P1.x + jag * 0.45 + med * 0.4)) * smoothstep(0.7, 0.8, P1.z);
  let X = vor(uv, vec2i(220), 813, 1.0);
  let xtal = 0.5 + (X.z - 0.5) * 0.35 + step(0.86, X.w) * 0.3 - step(X.w, 0.12) * 0.35 + fb(uv, 256, 2, 819) * 0.2;
  let part = smoothstep(0.38, 0.42, fbm(q + 0.2, vec2i(6, 20), 4, 818)) * rough;
  h = 0.5 + (t1 * 0.5 + t2 * 0.3) * (0.4 + 0.6 * rough) + med * 0.3 - hollow * 0.15 - part * 0.15 + (xtal - 0.5) * 0.04;
  c = vec3f(0.5 + (V1.w - 0.5) * 0.3 + (V2.z - 0.5) * 0.15 + med * 0.6 + t1 * 0.3, hollow, xtal);
  r = 0.5 + slow * 1.6 + med * 0.6;
  m = part;
`;

const RUNS = /* wgsl */ `
  let down = 1.0 - uv.y;
  let crs = i32(floor(uv.y * 32.0));
  let wob = fbm(uv, vec2i(10, 8), 4, 821);
  let lane = i32(floor(uv.x * 16.0));
  let jog = (h3(vec3i(crs, lane, 822)).x - 0.5) * 0.007;
  let x = uv.x + wob * 0.012 + jog;
  let brk = 0.5 + fbm(uv, vec2i(64, 32), 3, 823) * 1.5;
  var soft = 0.0; var fine = 0.0; var pale = 0.0;
  for (var k = 0; k < 90; k++) {
    let a = h3(vec3i(k, 1, 824)); let b = h3(vec3i(k, 2, 825)); let e = h3(vec3i(k, 3, 826));
    let len = 0.12 + 0.6 * a.z * a.z;
    let t = fract(down - a.y) / len;
    if (t > 1.0) { continue; }
    let wander = (e.x - 0.5) * 0.03 * t + sin(t * 5.0 + e.y * 6.0) * 0.004;
    let dx = abs(fract(x - a.x - wander + 0.5) - 0.5);
    let w0 = select(0.012 + 0.045 * b.x * b.x, 0.004 + 0.008 * b.x, k >= 50);
    let w = w0 * (1.0 - 0.65 * t) * (0.8 + 0.4 * brk);
    let s = dx / w;
    if (s > 1.6) { continue; }
    let head = smoothstep(0.0, 0.06, t);
    let tail = pow(1.0 - t, 1.3) * head * (0.45 + 0.55 * b.z);
    if (k < 38) { soft = max(soft, (1.0 - smoothstep(0.0, 1.4, s)) * tail); }
    else if (k < 50) { pale = max(pale, (1.0 - smoothstep(0.2, 1.1, s)) * tail * smoothstep(0.25, 0.7, brk)); }
    else { fine = max(fine, (1.0 - smoothstep(0.2, 1.2, s)) * tail); }
  }
  fine = max(fine, drips(vec2f(x, uv.y), vec2i(56, 3), 827) * 0.8);
  c = vec3f(soft * (0.65 + 0.7 * brk), fine, pale);
  r = 0.5 + fbm(uv, vec2i(6, 3), 4, 828) * 1.6;
  h = 0.5; m = 0.0;
`;

const f = (v) => (+v).toFixed(4);
const v3 = (a) => `vec3f(${a.map(f).join(',')})`;

export default {
  name: 'works',
  knobs: {
    worksAmt: 1,
    worksTone: 1,
    worksWarm: 1,
    worksVar: 1,
    worksGrit: 1,
    worksGlaze: 1,
    worksNoTint: 0,
    worksWet: 1,
    worksSoak: 0.38,
    worksBroad: 0.4,
    worksQuay: 1,
  },
  replace: [4, 5, 6, 7, 8, 14],
  layers: [
    { key: 'face', k: 18, code: FACE },
    { key: 'runs', k: 1, code: RUNS },
  ],
  build(env) {
    const W = env.world,
      info = W.info || {};
    const wind = info.wind || env.WORLD?.wind?.dir || env.layout?.wind || [0.94, 0.34];
    const lamp = info.lamp || env.lamp || env.layout?.lamp || [0, -1e4, 0],
      sea = info.seaLevel ?? 0;
    const swell = +(info.swellHeight ?? env.opts?.matSwell ?? env.WORLD?.sea?.significantHeight ?? 9.5);
    const st = env.services?.station || {},
      g = st.ground || env.ground;
    const ground = st.rockHeight || (g?.at ? (x, z) => g.at(x, z) : undefined);
    const bake = bakeWorks(W, { wind, lamp, sea, ground });
    const [nx, ny, nz] = bake.dim,
      d = env.device,
      size = [nx, nz, ny];
    const t = d.createTexture({
      label: 'worksField',
      dimension: '3d',
      size,
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    d.queue.writeTexture({ texture: t }, bake.out, { bytesPerRow: nx * 4, rowsPerImage: nz }, size);
    bake.out = null;
    const lantern = env.layout?.tower?.lanternR || 0;
    return {
      bake,
      sea,
      swell,
      keepR: Math.max(6, bake.lensR + 2, lantern + 1.5),
      opticR: Math.max(3.4, bake.lensR + 0.4),
      res: [{ name: 'works_F', type: '3', wgsl: 'texture_3d<f32>', value: t }],
    };
  },
  code: (B) => code(B),
};

const OVER = /* wgsl */ `
const works_WARM = vec3f(1.0, 1.0, 1.0);
const works_TONE = 1.0;
fn works_stone(M0: Mat, I: MatIn) -> Mat {
  let S = works_shared(I);
  var M = M0;
  let N = I.N; let m = I.m; let wall = S.wall; let Y = I.P.y - works_SEA;
  let shaft = select(0.0, 1.0, worksRound);
  let ks = 1.0 - 0.7 * M.mirror;
  var c = M.alb * mix(vec3f(1.0), S.gain, ks);
  let soft = saturate(S.H.r * 1.1 + (S.R.a - 0.5) * 0.35) * saturate(S.H.r * 4.0) * wall * S.face * su.worksBroad;
  let dep = max(S.grime * 0.55, soft) * mix(0.5, 1.0, shaft);
  c *= mix(vec3f(1.0), vec3f(0.66, 0.66, 0.65), dep);
  c *= mix(vec3f(1.0), vec3f(0.75, 0.75, 0.74), S.damp * 0.5 * shaft);
  c *= mix(vec3f(1.0), vec3f(1.02, 0.88, 0.78), S.rust * 0.4);
  M.n = normalize(M.n + S.dn * 0.5 * (1.0 - 0.6 * saturate(M0.glaze * 1.5)) * (1.0 - M.mirror));

  let wk = saturate(su.worksWet);
  let windExp = saturate(0.5 - dot(N.xz, WIND) * 1.1);
  let gzs = works_a(15, vec2f(32.0, 48.0), vec2f(0.11, 0.7), 1.5);
  var sheet = gzs.b; var runs = 0.5;
  if (wall > 0.01) { let L = works_a(13, vec2f(16.0, 48.0), vec2f(0.4, 0.1), 1.5); sheet = mix(sheet, L.b, wall); runs = mix(0.5, L.r * 0.6 + L.g * 0.4, wall); }
  let f2v = (sheet - 0.5) * 1.6 + (gzs.g - 0.5) * 1.2 + (runs - 0.5) * 0.8 + (S.R.a - 0.5) * 1.0 + max(S.grime, S.damp) * 0.6 + S.R.r * 0.2;
  let swash = smoothstep(-0.15, 0.2, f2v - (1.0 - saturate(windExp + 0.3)) * 0.2 * wall);
  let graze = pow(1.0 - saturate(dot(N, I.V)), 2.0);
  let clear = mix(0.35, 1.0, S.open) * (1.0 - I.cav * 0.8) * saturate(su.wet) * smoothstep(-0.3, 0.0, N.y) * select(1.0, 0.3, m == 3);
  let low = 1.0 - smoothstep(18.0, 36.0, Y + (gzs.r - 0.5) * 10.0);
  let onS = wk * shaft;
  c *= 1.0 - su.worksSoak * onS * mix(0.85, 1.05, swash) * clear;
  let glS = saturate((0.1 + 0.9 * swash) * mix(0.3, 1.7, smoothstep(0.05, 0.6, graze)) * mix(0.7, 1.0, low) * clear * su.glaze);
  M.glaze = mix(M.glaze, max(glS, M.glaze * 0.5), onS * wall);
  let onQ = wk * (1.0 - shaft) * su.worksQuay * ks;
  c *= 1.0 - 0.45 * su.worksSoak * onQ * clear * mix(1.0 - 0.6 * saturate(M0.glaze), 1.0, wall);
  M.glaze = saturate(M.glaze * (1.0 + onQ * 0.2 * wall * (0.5 + S.grime)));
  M.alb = c;
  M.glaze = saturate(M.glaze * su.worksGlaze);
  M.alb *= su.worksTone * works_TONE;
  return M;
}
`;

function code(B) {
  const b = B.bake,
    bd = b.body || { x: 0, z: 0, r: -1, y0: 1e5 };
  const around = Math.max(1, Math.round((6.2832 * Math.max(bd.r, 1)) / 16));
  const plain =
    b.plain
      .slice(0, 8)
      .map(([s, y0, y1]) => `(sb == ${s}.0 && P.y > ${f(y0)} && P.y < ${f(y1)})`)
      .join(' || ') || 'false';
  return /* wgsl */ `
const works_LO = ${v3(b.lo)};
const works_SZ = ${v3(b.size)};
const works_CELL = ${f(b.cell)};
const works_SEA = ${f(B.sea)};
const works_SWELL = ${f(B.swell)};
const works_KEEP = ${f(B.keepR)};
const works_OPTIC = ${f(B.opticR)};
const works_BODY = vec4f(${[bd.x, bd.z, bd.r, bd.y0].map(f).join(',')});
const works_AROUND = ${f(around)};
const works_BEAR = ${f(b.bearing)};
const works_BU = vec3f(${f(Math.cos(b.bearing))},0.0,${f(Math.sin(b.bearing))});

var<private> worksU: vec3f; var<private> worksV: vec3f; var<private> worksP: vec2f; var<private> worksRound: bool; 

fn works_hash(x: f32, s: u32) -> vec3f { return vec3f(pcg3(vec3u(u32(x * 65535.0), 17u, s))) / 4294967295.0; }
fn works_lod(fp: f32, tile: f32) -> f32 { return max(log2(fp * 1024.0 / tile), 0.0); }
fn works_a(l: i32, sc0: vec2f, o: vec2f, bias: f32) -> vec4f {
  //
  let circ = works_AROUND * 16.0; let sc = select(sc0, vec2f(circ / max(1.0, round(circ / sc0.x)), sc0.y), worksRound);
  return textureSampleGrad(texA, sampRepeat, worksP / sc + o, l, vec2f(dot(gDx, worksU), dot(gDx, worksV)) / sc * bias, vec2f(dot(gDy, worksU), dot(gDy, worksV)) / sc * bias);
}

//
fn works_frame(P: vec3f, N: vec3f) -> bool {
  worksV = vec3f(0, 1, 0); worksRound = false; 
  if (abs(N.y) > 0.8) { worksU = works_BU; worksV = vec3f(-worksU.z, 0.0, worksU.x); worksP = vec2f(dot(P, worksU), dot(P, worksV)); return false; }
  let d = P.xz - works_BODY.xy; let rr = length(d);
  if (rr < works_BODY.z * 1.9 + 2.0 && P.y > works_BODY.w) {
    let n = d / max(rr, 1e-3);
    if (abs(dot(n, normalize(N.xz + 1e-5))) > 0.5) {
      worksU = vec3f(-n.y, 0.0, n.x);
      worksP = vec2f(atan2(d.y, d.x) / 6.2831853 * works_AROUND * 16.0, P.y); worksRound = true; return true;
    }
  }
  //
  let a = round((atan2(N.x, -N.z) - works_BEAR) / 0.3926991) * 0.3926991 + works_BEAR;
  worksU = vec3f(cos(a), 0.0, sin(a));
  worksP = vec2f(dot(P, worksU), P.y);
  return false;
}

struct works_S { hb: vec3f, hc: vec3f, H: vec4f, R: vec4f, F: vec4f, FB: vec4f, grime: f32, rust: f32, lime: f32, damp: f32, gain: vec3f, dn: vec3f, open: f32, wall: f32, joint: f32, face: f32 };

//
fn works_shared(I: MatIn) -> works_S {
  var S: works_S; let P = I.P; let N = I.N; let fp = I.fp;
  let framed = works_frame(P, N);
  S.wall = 1.0 - smoothstep(0.5, 0.85, abs(N.y));
  let sb = round(I.seed * 255.0);
  var seed = I.seed; var drawn = 1.0; S.joint = 0.0;
  let built = select(0.0, 1.0, I.m < 3);
  if (I.m < 3 && (${plain})) {
    //
    drawn = select(0.55, 0.35, abs(N.y) > 0.8);
    let top = abs(N.y) > 0.8; let ch = select(0.75, 1.1, top); let row = floor(worksP.y / ch); let rh = hash22(vec2f(row, 5.0));
    let len = (1.4 + rh.x * 1.1) * select(1.0, 1.2, top); let x = worksP.x / len + rh.y * 9.0; let col = floor(x);
    let fx = (x - col) * len; let fy = worksP.y - row * ch;
    seed = hash12(vec2f(col, row));
    let e = min(min(fx, len - fx), min(fy, ch - fy)); let jw = 0.025;
    S.joint = (1.0 - smoothstep(jw, jw + max(fp, 0.02), e - 0.015 * sin(worksP.x * 5.0 + worksP.y * 7.0))) * min(1.0, 0.08 / max(fp, 0.02) + 0.25) * (1.0 - smoothstep(0.15, 0.4, fp));
  }
  S.hb = works_hash(seed, 91u); S.hc = fract(S.hb.zxy * vec3f(13.7, 7.3, 29.1) + 0.31);
  //
  let sc = vec2f(5.3333); let o = S.hb.xy;
  let keep = mix(1.0, 0.85, smoothstep(0.04, 0.12, fp));
  let du = vec2f(dot(gDx, worksU), dot(gDx, worksV)) / sc * keep; let dv = vec2f(dot(gDy, worksU), dot(gDy, worksV)) / sc * keep;
  S.F = textureSampleGrad(texA, sampRepeat, worksP / sc + o, works_face, du, dv);
  S.FB = textureSampleGrad(texB, sampRepeat, worksP / sc + o, works_face, du, dv);
  S.R = vec4f(0.0, 0.0, 0.0, 0.5);
  if (S.wall > 0.0) { S.R = works_a(works_runs, vec2f(16.0, 20.0), vec2f(0.21, 0.0), 0.8); }

  //
  let nudge = worksU * ((S.R.a - 0.5) * 1.2 + S.R.g * 0.3) + vec3f(0, S.R.r * 1.5 + S.R.g, 0);
  let q = (P + N * works_CELL * 0.4 + nudge - works_LO) / works_SZ;
  S.H = textureSampleLevel(works_F, sampClamp, q.xzy, 0.0) * smoothstep(0.3, 0.8, S.wall + 0.3);

  var wx = 1.0; if (inVol(vuv(P))) { wx = textureSampleLevel(wxT, sampClamp, vuv(P + N * PCELL * 0.8), 0.0).g; }
  S.open = mix(wx, 1.0, 0.2);
  //
  let amt = su.worksAmt; let face = smoothstep(-0.45, -0.05, N.y) * mix(0.5, 1.0, smoothstep(0.3, 0.7, S.open)); let k = S.wall * amt * face; S.face = face;
  let far = smoothstep(0.03, 0.12, fp);

  //
  //
  let calm = select(1.0, select(0.45, 0.85, framed), I.m == 2);
  let bv = su.worksVar * built * drawn * calm * mix(0.75, 1.0, far);
  var tone = (S.hb.z - 0.5) * 0.55;
  //
  let swap = select(0.0, 1.0, S.hc.x > 0.97 && I.m == 1) * built;
  let old = select(0.0, 1.0, S.hc.x < 0.04) * built;
  tone = tone + swap * 0.1 - old * 0.08;
  var g = vec3f(max(0.3, 1.0 + tone * bv));
  g *= mix(vec3f(1.0), mix(vec3f(0.99, 1.0, 1.012), vec3f(1.012, 1.0, 0.985), S.hc.y), min(bv, 1.0));

  //
  let erode = saturate(0.4 + (S.hc.z - 0.5) * 0.6 + S.H.r * 0.5 + S.H.a * 0.2 - swap * 0.4) * select(1.0, 0.6, I.m == 2) * select(1.0, 0.5, I.m == 3);
  let gk = su.worksGrit * (0.3 + 1.0 * erode) * mix(0.5, 0.75, far);
  let sl = -(S.FB.rg * 2.0 - 1.0);
  //
  g *= clamp(1.0 + ((S.F.r - 0.5) * 0.6 + (S.FB.b - 0.5) * 0.4 + sl.y * 0.6) * gk - (S.F.g * 0.2 + S.FB.a * 0.3 - 0.025) * gk, 0.6, 1.3);
  S.joint *= saturate(0.4 + S.F.a * 1.2) * saturate(su.joints * 1.5);
  g *= 1.0 - 0.15 * I.cav * su.worksGrit - 0.35 * S.joint;
  S.dn = (worksU * sl.x + worksV * sl.y) * 0.7 * gk * su.relief + (worksU * (S.hb.x - 0.5) * 0.5 + worksV * (S.hb.y - 0.5)) * 0.2 * bv;

  //
  let runs = saturate(S.R.r * 1.3 + S.R.g * 0.9);
  let brk = (S.R.a - 0.5) * 0.4;
  let fresh = 1.0 - 0.6 * swap;
  S.grime = saturate(smoothstep(0.03, 0.95, S.H.r * (0.3 + 1.4 * runs) + brk * S.H.r) * fresh * k * su.streak);
  S.damp = saturate(smoothstep(0.1, 1.05, S.H.a * 1.0 + (S.R.a - 0.5) * 0.4 + (runs - 0.4) * 0.6) * saturate(S.H.a * 5.0) * k);
  S.rust = saturate(smoothstep(0.1, 0.9, S.H.g * (0.15 + 1.5 * runs) + brk * S.H.g) * fresh * k * su.rust);
  S.lime = saturate(smoothstep(0.1, 0.7, S.H.b * (0.3 + 1.6 * max(S.R.b, S.R.g * 0.7)) + brk * S.H.b) * k * su.salt) * (1.0 - 0.6 * S.grime);
  S.gain = g;
  return S;
}

${OVER}

fn works_fit(I: MatIn) -> Mat {
  var M = matBlank(I.N);
  let P = I.P; let N = I.N; let m = I.m;
  let hb = works_hash(I.seed, 91u);
  let side = abs(N.y) < 0.75;
  let tu = select(select(vec3f(1, 0, 0), vec3f(0, 0, 1), abs(N.x) > abs(N.z)), vec3f(1, 0, 0), !side);
  let tv = select(vec3f(0, 1, 0), vec3f(0, 0, 1), !side);
  let pm = vec2f(dot(P, tu), dot(P, tv));
  let lod = works_lod(I.fp, 4.0);
  let G = textureSampleLevel(texA, sampRepeat, pm / 4.0 + hb.xy, works_face, lod);
  let D = textureSampleLevel(texA, sampRepeat, vec2f(pm.x / 8.0, pm.y / 6.0) + hb.z, works_runs, lod).ggra;
  let expo = saturate(0.5 - 0.8 * dot(N.xz, normalize(WIND)));
  let low = 1.0 - smoothstep(4.0, 16.0, P.y - works_SEA);
  let wear = I.wear - 0.3;
  let vt = select(I.tint, vec3f(1.0), su.worksNoTint > 0.5);
  let rot = G.g * 0.3 + (G.r - 0.5) * 0.8 + (G.a - 0.5) * 0.8 + 0.5;
  let wet = saturate(su.wet);
  var c = vec3f(0.1); var film = 0.3 * wet * su.sheen; var fr = 0.38;
  let edgeW = clamp((lod - 1.0) * 0.03, 0.02, 0.2);
  switch (m) {
  case 4: { //
    let rust = saturate(smoothstep(0.55, 0.95, rot + wear * 0.5 + expo * 0.1 + low * 0.15 + D.r * 0.4) * su.rust);
    c = mix(vec3f(0.075, 0.074, 0.075) * (0.8 + 0.4 * G.b), mix(vec3f(0.085, 0.050, 0.036), vec3f(0.15, 0.085, 0.055), G.b), rust) * vt;
    M.metal = 0.45 * (1.0 - rust); M.rough = mix(0.42, 0.8, rust); film *= 1.0 - 0.6 * rust;
  }
  case 5: { //
    let chroma = maxComp(vt) - min(vt.r, min(vt.g, vt.b));
    var paint = mix(vec3f(0.062, 0.066, 0.068), vec3f(0.12), smoothstep(0.1, 0.6, chroma)) * mix(vec3f(1.0), vt, 0.8);
    paint = mix(paint, sat3(paint, 0.6) * 1.25, (0.2 + 0.3 * expo) * G.r);
    let loss = rot + wear * 0.6 + expo * 0.08 + low * 0.12 - (hb.x - 0.5) * 0.2;
    let off = smoothstep(0.82 - edgeW, 0.82 + edgeW, loss);
    let rc = mix(vec3f(0.065, 0.040, 0.030), vec3f(0.14, 0.078, 0.050), G.b);
    let bleed = saturate(D.r * 0.8) * select(0.0, 0.6, side) * saturate(su.rust);
    c = mix(mix(paint, rc, bleed), rc, off) * (0.92 + 0.16 * G.b);
    M.rough = mix(0.45, 0.82, off); film = mix(0.45 * wet * su.sheen, 0.1, off);
  }
  case 6: { //
    let brass = smoothstep(1.5, 2.4, vt.r / max(vt.b, 0.1));
    let bare = brass;
    let vd = mix(vec3f(0.060, 0.085, 0.078), vec3f(0.120, 0.165, 0.148), saturate(0.5 + (G.r - 0.5) + D.g * 0.6 + (G.a - 0.5)));
    c = mix(vd * sqrt(max(vt, vec3f(0.1))), mix(vec3f(0.20, 0.14, 0.08), vec3f(0.40, 0.29, 0.15), brass) * (0.85 + 0.3 * G.b), bare);
    M.metal = bare * 0.7; M.rough = mix(0.65, 0.4, bare);
  }
  case 7, 14: { //
    var tuv = I.uv / vec2f(3.0, 5.0) + hb.xy;
    if (abs(I.uv.x) + abs(I.uv.y) < 1e-5) { tuv = pm / vec2f(3.0, 5.0); }
    let gr = textureSampleLevel(texA, sampRepeat, tuv, 13, works_lod(I.fp, 3.0)).g;
    let k = 0.8 + 0.35 * hb.x;
    if (m == 7) {
      let dry = saturate(0.45 + (G.a - 0.5) + (G.r - 0.5) * 0.6 + wear * 0.5 - low * 0.3);
      c = mix(vec3f(0.075, 0.067, 0.058), vec3f(0.170, 0.165, 0.158), dry) * k * (0.75 + 0.5 * gr) * vt;
      M.rough = 0.7; film = 0.3 * wet * (1.0 - dry) * su.sheen;
    } else {
      c = vec3f(0.135, 0.11, 0.080) * k * (0.8 + 0.4 * gr) * vt; M.rough = 0.75; film = 0.15 * wet * su.sheen;
    }
  }
  default: { //
    c = vec3f(0.052, 0.056, 0.062) * (0.75 + 0.5 * hb.x) * (0.85 + 0.3 * G.r);
    c *= mix(vec3f(1.04, 0.98, 0.98), vec3f(0.97, 1.02, 1.0), hb.y);
    c = mix(c, vec3f(0.10, 0.10, 0.085), smoothstep(0.75, 1.0, rot) * 0.3) ;
    if (vt.g >= 0.7) { c *= mix(vec3f(1.0), vt, 0.6); }
    c *= 1.0 - 0.15 * I.cav;
    M.rough = 0.5; film = 0.6 * wet * su.sheen; fr = 0.36;
    M.glaze = 0.6 * 0.7 * su.glaze * wet * (0.5 + hb.z * 0.5) * smoothstep(0.0, 0.4, N.y);
    M.n = normalize(N + (tu * (hb.y - 0.5) + tv * (hb.z - 0.5)) * 0.12); M.nc = M.n;
  }
  }
  M.alb = sat3(c, su.sat) * su.albedo;
  M.film = saturate(film); M.filmR = fr;
  M.ao = I.vao * (1.0 - I.cav * 0.4);
  return M;
}

fn works_glass(M0: Mat, I: MatIn) -> Mat {
  var M = M0;
  let hb = works_hash(I.seed, 91u);
  let tu = normalize(vec3f(I.N.z, 0.0, -I.N.x) + vec3f(1e-4, 0, 0));
  let pm = vec2f(dot(I.P, tu), I.P.y);
  let G = textureSampleLevel(texA, sampRepeat, pm / 2.5 + hb.xy, works_face, works_lod(I.fp, 2.5));
  let D = textureSampleLevel(texA, sampRepeat, pm / 8.0 + hb.yx, works_runs, works_lod(I.fp, 8.0));
  //
  let grime = saturate(0.25 + hb.z * 0.5 + (G.r - 0.5) * 0.8 + (G.b - 0.5) * 0.4 - D.g * 0.6);
  M.alb = mix(vec3f(0.012, 0.013, 0.014), vec3f(0.065, 0.064, 0.060), grime * 0.8);
  M.rough = mix(0.05, 0.24, grime); M.filmR = M.rough; M.film = 1.0;
  M.mirror = mix(0.8, 0.35, grime);
  M.n = normalize(I.N + tu * ((hb.x - 0.5) * 0.08 + (G.a - 0.5) * 0.05) + vec3f(0, (hb.y - 0.5) * 0.12, 0)); M.nc = M.n;
  return M;
}

fn works_mat(M: Mat, I: MatIn) -> Mat {
  let m = I.m;
  if (m >= 1 && m <= 3) { return works_stone(M, I); }
  if ((m >= 4 && m <= 8) || m == 14) {
    if (distance(I.P, LAMP) < works_OPTIC) { return matLegacy(m, I.P, I.N, I.V, I.uv, I.seed, I.wear, I.cav, I.tint, I.vao, I.fp); }
    return works_fit(I);
  }
  if (m == 11 && distance(I.P, LAMP) > works_KEEP && maxComp(M.emi) <= 0.0) { return works_glass(M, I); }
  return M;
}
`;
}
