import { kernel } from './guard.js';

export const PAGE = 128,
  BORDER = 8,
  SLOT = PAGE + 2 * BORDER,
  COLS = 52,
  ROWS = 44,
  NSLOT = COLS * ROWS;

export const FINER = 1,
  LEVELS = 8 + FINER;
const BATCH = 16;

export const SURF = [
  { name: 'hide', gen: 'hide', texel: 1 / (135.39 * 8), w: 32768, h: 32768, depth: 0.02 },
  { name: 'wing', gen: 'wing', texel: 18 / 8192, w: 8192, h: 16384, depth: 0.012 },
  { name: 'fold', gen: 'wing', texel: 11 / 8192, w: 8192, h: 8192, depth: 0.02 },
  { name: 'rockY', gen: 'rock', texel: 1 / 1024, w: 131072, h: 131072, win: 32, depth: 0.03 },
  { name: 'rockX', gen: 'rock', texel: 1 / 1024, w: 131072, h: 131072, win: 32, depth: 0.03 },
  { name: 'rockZ', gen: 'rock', texel: 1 / 1024, w: 131072, h: 131072, win: 32, depth: 0.03 },
];
export const SID = Object.fromEntries(SURF.map((s, i) => [s.name, i]));

const HEAD = 24,
  NK = 44;
let total = HEAD;
for (const [i, s] of SURF.entries()) {
  s.id = i;
  s.lv = [];
  for (let l = 0; l < LEVELS; l++) {
    let w = Math.max(1, s.w >> (7 + l - FINER)),
      h = Math.max(1, s.h >> (7 + l - FINER));
    const fw = w,
      fh = h;
    if (s.win) {
      w = Math.min(w, s.win);
      h = Math.min(h, s.win);
    }
    s.lv.push({ w, h, fw, fh, off: total });
    total += w * h;
  }
}
export const TABLE = total;

const fx = (v) => (+v).toExponential(8);

export const sampleWGSL = (smp) => /* wgsl */ `
@in tex st_pool; @in ro st_tab: array<vec2u>;
const ST_OFF = array<u32, ${SURF.length * LEVELS}>(${SURF.flatMap((s) => s.lv.map((l) => l.off + 'u')).join(',')});
const ST_DIM = array<u32, ${SURF.length * LEVELS}>(${SURF.flatMap((s) => s.lv.map((l) => (l.w | (l.h << 16)) + 'u')).join(',')});
const ST_TEX = array<f32, ${SURF.length}>(${SURF.map((s) => fx(s.texel)).join(',')});
struct StS { slope: vec2f, tone: f32, aux: f32, w: f32, lv: f32 };
fn st_gain() -> f32 { return bitcast<f32>(st_tab[0].x); }
fn st_dbg() -> u32 { return st_tab[0].y; }
fn st_bias() -> f32 { return bitcast<f32>(st_tab[1].x); }

fn st_rich() -> f32 { return bitcast<f32>(st_tab[${HEAD - 1}u].x); }
fn st_reach() -> f32 { return bitcast<f32>(st_tab[${HEAD - 1}u].y); }
fn st_far() -> f32 { return bitcast<f32>(st_tab[1].y); }

fn st_low() -> f32 { return bitcast<f32>(st_tab[${HEAD - 2}u].y); }

fn st_q() -> f32 { return st_rich() - st_low(); }
fn st_x(i: u32) -> f32 { let e = st_tab[${HEAD - 4}u + i / 2u]; return bitcast<f32>(select(e.x, e.y, (i & 1u) == 1u)); }
fn st_k(i: u32) -> f32 { let e = st_tab[2u + i / 2u]; return bitcast<f32>(select(e.x, e.y, (i & 1u) == 1u)); }

fn st_level(fpT: f32) -> f32 { return log2(max(fpT, 1e-4)) + st_bias() + ${FINER}.0; }
fn st_entry(s: u32, l: u32, q: vec2f) -> u32 {
  let k = s * ${LEVELS}u + l; let d = ST_DIM[k]; let w = d & 0xffffu; let h = d >> 16u;
  let c = vec2u(max(q, vec2f(0)) / (${PAGE >> FINER}.0 * f32(1u << l)));
  let e = st_tab[ST_OFF[k] + (c.y & (h - 1u)) * w + (c.x & (w - 1u))];
  return select(0u, e.x, e.y == (c.x | (c.y << 16u)));
}
fn st_uv(e: u32, l: u32, q: vec2f) -> vec2f {
  let sl = (e & 0xffffu) - 1u; let t = q * ${1 << FINER}.0 / f32(1u << l);
  let f = t - floor(t / ${PAGE}.0) * ${PAGE}.0;
  return (vec2f(f32(sl % ${COLS}u), f32(sl / ${COLS}u)) * ${SLOT}.0 + ${BORDER}.0 + f) / vec2f(${COLS * SLOT}.0, ${ROWS * SLOT}.0);
}

fn st_end(lod0: f32) -> f32 { return lod0 - st_bias() + 0.25 + st_far(); }

fn st_sample(s: u32, q: vec2f, lod0: f32) -> StS { return st_sampleA(s, q, lod0, vec2f(0)); }
fn st_slope(t: vec2f) -> vec2f { let sl = t * 255.0 - 128.0; return sl * (abs(sl) / 127.0 * 0.6 + 0.4) * ${(2.5 / 127).toFixed(6)}; }

fn st_sampleA(s: u32, q: vec2f, lod0: f32, ax: vec2f) -> StS {
  var o: StS; o.tone = 1.0; o.lv = 19.0;
  let top = ${LEVELS - 1}.0;
  let outw = 1.0 - smoothstep(top, top + 1.0, st_end(lod0));
  if (outw <= 0.0) { return o; }
  let lod = clamp(lod0, 0.0, top);
  let rich = st_rich();

  var l = u32(lod); var fr = lod - f32(l);

  let span = mix(0.6, 1.0, smoothstep(2.0, 4.0, lod)); fr = saturate((fr - 1.0) / span + 1.0);
  var A = vec4f(0); var w = 1.0; var hold = 1.0; var mixw = 0.0; var second = false; var got = false;

  for (var i = 0; i < 2; i++) {
    var e = 0u;
    loop {
      e = st_entry(s, l, q);
      if (e != 0u || l >= ${LEVELS - 1}u) { break; }
      l++; if (!second) { fr = 0.0; }
    }
    if (e == 0u) { break; }
    let fade = f32((e >> 16u) & 255u) / 255.0;
    var T = textureSampleLevel(st_pool, ${smp}, st_uv(e, l, q), 0.0);
    if (rich > 0.0 && !second && dot(ax, ax) > 0.0) {
      let n = 1;
      let tm = f32(1u << l) / ${1 << FINER}.0;
      let a = ax * min(1.0, 6.0 * tm / max(length(ax), 1e-6));
      var tot = 1.0;
      for (var k = 0; k < 6; k++) {
        if (k >= 2 * n) { break; }
        let f = (f32(k / 2) + 1.0) / f32(n) * select(-1.0, 1.0, (k & 1) == 0);
        let qq = q + a * f; let e2 = st_entry(s, l, qq);
        if (e2 != 0u) { T += textureSampleLevel(st_pool, ${smp}, st_uv(e2, l, qq), 0.0) * rich; tot += rich; }
      }
      T /= tot;
    }
    if (second) {

      let mw = mixw * mix(1.0, fade, w); A = mix(A, T, mw); w = mix(w, fade, mixw);

      hold = 1.0 + 0.6 * mw * (1.0 - mw); break;
    }
    A = T; got = true; o.lv = f32(l) + fr; w = fade;
    mixw = 1.0 - (1.0 - fr) * fade;
    if (mixw <= 0.002) { break; }
    if (l >= ${LEVELS - 1}u) { w = fade; break; }
    second = true; l++;
  }
  if (!got) { return o; }
  w *= outw; o.w = w;
  o.slope = st_slope(A.xy) * (w * hold);
  o.tone = 1.0 + (A.z * 255.0 - 128.0) / 127.0 * (w * hold);
  o.aux = (A.w * 255.0 - 128.0) / 127.0 * (w * hold);
  return o;
}

fn st_slopeAt(s: u32, q: vec2f, l: u32) -> vec2f {
  var k = l; var e = st_entry(s, k, q);
  for (var i = 0; i < 3; i++) { if (e != 0u || k >= ${LEVELS - 1}u) { break; } k++; e = st_entry(s, k, q); }
  if (e == 0u) { return vec2f(0); }
  return st_slope(textureSampleLevel(st_pool, ${smp}, st_uv(e, k, q), 0.0).xy);
}

fn st_relief(s: u32, q: vec2f, lv: f32, lod: f32, L: vec2f, rise: f32, steps: f32) -> vec2f {
  let rich = st_rich();
  if (rich <= 0.0 || lv > 18.0) { return vec2f(0); }

  let lodF = clamp(lod - st_bias() + 0.25, 0.0, ${LEVELS - 1}.0);
  let l = min(u32(ceil(lodF + 0.75)), ${LEVELS - 1}u);
  let tm = exp2(lodF) / ${1 << FINER}.0;

  let n = i32(steps); let m = max(n / 2, 1);
  let span = mix(6.0, 14.0, rich) * tm;
  let d = L / max(length(L), 1e-4); let c = vec2f(-d.y, d.x);
  var hi = -1.0; var hf = 0.0; var open = 0.0;
  var h = 0.0; var i = 0; var ray = 0;
  for (var k = 0; k < 24; k++) {
    if (ray > 3) { break; }
    let cnt = select(m, n, ray == 0);
    var dv = d; if (ray == 1) { dv = -d; } else if (ray == 2) { dv = c; } else if (ray == 3) { dv = -c; }
    let dt = select(0.7, 1.0, ray == 0) * span / f32(cnt);
    let x = (f32(i) + 0.5) * dt;
    h += dot(st_slopeAt(s, q + dv * x, l), dv) * dt;
    if (ray == 0) { hi = max(hi, h / (x + 0.5 * dt)); }
    i++;
    if (i >= cnt) {
      if (ray == 0) { hf = h; }
      open -= h / (dt * f32(cnt));
      h = 0.0; i = 0; ray++;
    }
  }
  let sh = smoothstep(rise * 0.4, rise * 1.4 + 0.05, hi);
  return vec2f(clamp(-sh + 0.6 * clamp(-hf / span / max(rise, 0.1), 0.0, 1.0), -1.0, 1.0), clamp(open * 1.5, -1.0, 1.0)) * smoothstep(0.0, 0.6, rich);
}
fn st_tint(lv: f32) -> vec3f {
  if (lv > 18.0) { return vec3f(0.2); }
  let h = lv / ${LEVELS}.0; return clamp(abs(fract(h + vec3f(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, vec3f(0), vec3f(1));
}
`;

export const COMMON_GEN = /* wgsl */ `
struct Detail { color: vec3f, rough: f32, height: f32, cavity: f32, metal: f32, variance: f32 };
fn detailInit() -> Detail { return Detail(vec3f(1), 0.0, 0.0, 1.0, 0.0, 0.0); }
struct StJob { o: vec2f, t: f32, s: u32, slot: u32, lv: u32, depth: f32, pad: f32 };
@in ro st_jobs: array<StJob>;
var<private> g_q: vec2f; var<private> g_aux: f32; var<private> g_cavk: f32;

var<private> g_form: bool;

fn vis(s: f32, t: f32) -> f32 { return smoothstep(1.2, 3.5, s / t); }
fn hs(c: vec2i, s: u32) -> u32 {
  var h = (bitcast<u32>(c.x) * 0x8da6b343u) ^ (bitcast<u32>(c.y) * 0xd8163841u) ^ (s * 0xcb1ab31fu); h ^= h >> 16u;
  h *= 0x7feb352du; h ^= h >> 15u; h *= 0x846ca68bu; return h ^ (h >> 16u);
}
fn r1(c: vec2i, s: u32) -> f32 { return f32(hs(c, s) >> 8u) / 16777216.0; }
fn r4(c: vec2i, s: u32) -> vec4f {
  let a = hs(c, s); let b = pcg(a);
  return vec4f(f32(a & 0xffffu), f32(a >> 16u), f32(b & 0xffffu), f32(b >> 16u)) / 65535.0;
}
fn vn2(p: vec2f, s: u32) -> f32 { let i = vec2i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(r1(i, s), r1(i + vec2i(1, 0), s), u.x), mix(r1(i + vec2i(0, 1), s), r1(i + vec2i(1, 1), s), u.x), u.y);
  }
fn fb2(p0: vec2f, s: u32, n: i32) -> f32 { var p = p0; var a = 0.5; var v = 0.0; var t = 0.0;
  for (var i = 0; i < 6; i++) {
    if (i >= n) { break; } v += a * vn2(p, s + u32(i)); t += a; p = mat2x2f(1.6, 1.2, -1.2, 1.6) * p + 11.7; a *= 0.5;
  }
  return v / t;
  }
fn rot(v: vec2f, a: f32) -> vec2f {
  let c = cos(a); let s = sin(a); return vec2f(c * v.x - s * v.y, s * v.x + c * v.y);
}

fn line(d: f32, w: f32, t: f32) -> f32 {
  let e = max(w, t * 0.7); return (1.0 - smoothstep(e - t * 0.6, e + t * 0.6, abs(d))) * min(1.0, w / e);
}
fn edge(d: f32, t: f32) -> f32 { return smoothstep(-t * 0.7, t * 0.7, d); }

var<private> g_id: vec4f; var<private> g_cc: vec2i;
fn cells(p: vec2f, s: u32, jit: f32) -> vec4f {
  let i = vec2i(floor(p)); let f = fract(p); var d1 = 9.0; var d2 = 9.0; var b = vec2f(0); var b2 = vec2f(0);
  for (var k = 0; k < 9; k++) {
    let o = vec2i(k % 3 - 1, k / 3 - 1); let r = r4(i + o, s); let c = vec2f(o) + 0.5 + (r.xy - 0.5) * jit - f;
    let d = dot(c, c);
    if (d < d1) { d2 = d1; b2 = b; d1 = d; b = c; g_id = r; g_cc = i + o; } else if (d < d2) { d2 = d; b2 = c; } }
  let n = normalize(b2 - b + vec2f(1e-5, 0));
  return vec4f(dot(0.5 * (b + b2), n), sqrt(d1), -b);
}

fn dots(p: vec2f, s: u32, jit: f32) -> vec2f {
  let i = vec2i(floor(p)); let f = fract(p); var d1 = 9.0; var b = vec2f(0);
  for (var k = 0; k < 9; k++) {
    let o = vec2i(k % 3 - 1, k / 3 - 1); let r = r4(i + o, s); let c = vec2f(o) + 0.5 + (r.xy - 0.5) * jit - f;
    let d = dot(c, c);
    if (d < d1) { d1 = d; b = c; g_id = r; g_cc = i + o; } }
  return -b;
}
`;

const GEN_MAIN = /* wgsl */ `
@in rw st_scr: array<vec4u>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let J = st_jobs[id.z];
  let q = J.o + (vec2f(id.xy) - ${BORDER}.0 + 0.5) * J.t;
  g_q = q; g_aux = 0.0; g_cavk = 1.0; g_form = false;
  let d = detail(q * J.pad, J.t * J.pad, J.s);
  let tone = dot(d.color, vec3f(0.2126, 0.7152, 0.0722));
  st_scr[(id.z * ${SLOT}u + id.y) * ${SLOT}u + id.x] = vec4u(bitcast<u32>(d.height), pack2x16float(vec2f(tone, d.cavity)), pack2x16float(vec2f(d.rough, d.variance)), pack2x16float(vec2f(g_aux, g_cavk)));
}`;

const RESOLVE = /* wgsl */ `
struct StJob { o: vec2f, t: f32, s: u32, slot: u32, lv: u32, depth: f32, pad: f32 };
@in ro st_jobs: array<StJob>; @in ro st_scr: array<vec4u>;
@out tex st_out: rgba8unorm;
var<private> base: u32;
fn H(c: vec2i) -> f32 {
  let k = clamp(c, vec2i(0), vec2i(${SLOT - 1})); return bitcast<f32>(st_scr[base + u32(k.y * ${SLOT} + k.x)].x);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let J = st_jobs[id.z]; base = id.z * ${SLOT * SLOT}u; let c = vec2i(id.xy);
  let S = st_scr[base + id.y * ${SLOT}u + id.x]; let h = bitcast<f32>(S.x);
  let tc = unpack2x16float(S.y); let rv = unpack2x16float(S.z); let ax = unpack2x16float(S.w);
  let tm = J.t * J.pad;
  let gx = (H(c + vec2i(1, 0)) - H(c - vec2i(1, 0))) * 0.5 + (H(c + vec2i(1, 1)) + H(c + vec2i(1, -1)) - H(c + vec2i(-1, 1)) - H(c + vec2i(-1, -1))) * 0.125;
  let gy = (H(c + vec2i(0, 1)) - H(c - vec2i(0, 1))) * 0.5 + (H(c + vec2i(1, 1)) + H(c + vec2i(-1, 1)) - H(c + vec2i(1, -1)) - H(c + vec2i(-1, -1))) * 0.125;
  var g = vec2f(gx, gy) / (1.5 * tm);
  g *= inverseSqrt(1.0 + dot(g, g) * 0.16);
  var acc = 0.0;
  for (var k = 0; k < 8; k++) { let an = f32(k) * 0.785398 + 0.39; let dv = vec2f(cos(an), sin(an));
    acc += (H(c + vec2i(round(dv * 3.0))) - h) / 3.0 + (H(c + vec2i(round(dv * 6.0))) - h) / 6.0; }

  let cv = clamp(acc / 16.0 / tm * 1.2, -0.5, 0.5) * ax.y;
  let tone = tc.x * tc.y * (1.0 - 0.35 * cv);
  let o = vec2i(i32(J.slot % ${COLS}u), i32(J.slot / ${COLS}u)) * ${SLOT} + c;
  let y = clamp(abs(g) / 2.5, vec2f(0), vec2f(1));
  let e = sign(g) * (sqrt(0.16 + 2.4 * y) - 0.4) / 1.2;
  textureStore(st_out, o, (vec4f(e, clamp(tone - 1.0, -1.0, 1.0), clamp(ax.x, -1.0, 1.0)) * 127.0 + 128.0) / 255.0);
}`;

export function createPages(g, dev, opt = {}) {
  const pool = g.tex(COLS * SLOT, ROWS * SLOT, 'rgba8unorm', { label: 'fine/pool' });
  const tab = new Uint32Array(TABLE * 2),
    tabF = new Float32Array(tab.buffer);
  const tabB = g.sbo(tab.byteLength);
  const MAXJ = NSLOT + 4 * BATCH;
  const jobs = new Float32Array(MAXJ * 8),
    jobsU = new Uint32Array(jobs.buffer);
  const jobB = g.sbo(jobs.byteLength),
    scr = g.sbo(BATCH * SLOT * SLOT * 16);
  const gens = {};
  const cfg = {
    perFrame: opt.perFrame ?? 16,
    fade: opt.fade ?? 0.25,
    gain: 1,
    debug: 0,
    bias: opt.bias ?? 0.25,
    far: 0,
    rich: 0,
    low: 0,
    reach: 1,
    lean: false,
    kv: 0,
    k: new Float32Array(NK - 8).fill(1),
    x: Float32Array.of(1, 1, 1, 1, 0),
  };
  g.named.st_pool = pool;
  g.named.st_tab = tabB;
  const slotKey = new Int32Array(NSLOT).fill(-1),
    slotUsed = new Int32Array(NSLOT),
    slotFade = new Float32Array(NSLOT),
    slotTag = new Uint32Array(NSLOT),
    slotLv = new Uint8Array(NSLOT),
    slotS = new Uint8Array(NSLOT),
    slotC = new Int32Array(NSLOT * 2);
  const owner = new Int16Array(TABLE).fill(-1);
  const want = [],
    wAt = new Int32Array(TABLE),
    wGen = new Int32Array(TABLE),
    pool_ = [],
    kept = [],
    keptN = [],
    hidden = new Uint8Array(NSLOT);
  let wStamp = 0;
  let anyHidden = false,
    lastList = null;
  let frame = 0,
    autoBias = 0,
    dirty0 = 1e9,
    dirty1 = -1,
    fading = 0;
  const stats = {
    used: 0,
    perLevel: new Array(LEVELS).fill(0),
    generated: 0,
    total: 0,
    pending: 0,
    wanted: 0,
    bias: 0,
    poolMB: +((COLS * SLOT * ROWS * SLOT * 4) / 1048576).toFixed(1),
    changed: 0,
    cpuMs: 0,
  };
  const mark = (i) => {
    if (i < dirty0) dirty0 = i;
    if (i > dirty1) dirty1 = i;
  };
  let headWas = '';
  const writeHead = () => {
    const key =
      cfg.gain +
      ',' +
      cfg.debug +
      ',' +
      (cfg.bias + autoBias) +
      ',' +
      cfg.far +
      ',' +
      cfg.rich +
      ',' +
      cfg.low +
      ',' +
      cfg.x.join() +
      ',' +
      cfg.reach +
      ',' +
      cfg.kv;
    if (key === headWas) return;
    headWas = key;
    tabF[0] = cfg.gain;
    tab[1] = cfg.debug;
    tabF[2] = cfg.bias + autoBias;
    tabF[3] = cfg.far;
    for (let i = 0; i < NK - 8; i++) tabF[4 + i] = cfg.k[i];
    for (let i = 0; i < 5; i++) tabF[HEAD * 2 - 8 + i] = cfg.x[i];
    tabF[HEAD * 2 - 3] = cfg.low;
    tabF[HEAD * 2 - 2] = cfg.rich;
    tabF[HEAD * 2 - 1] = cfg.reach;
    mark(0);
    mark(HEAD - 1);
  };
  writeHead();
  const put = (sl) => {
    const i = slotKey[sl];
    hidden[sl] = 0;
    tab[i * 2] = (sl + 1) | (Math.round(slotFade[sl] * 255) << 16);
    tab[i * 2 + 1] = slotTag[sl];
    mark(i);
  };
  const drop = (sl) => {
    const i = slotKey[sl];
    if (i < 0) return;
    hidden[sl] = 0;
    tab[i * 2] = 0;
    tab[i * 2 + 1] = 0;
    owner[i] = -1;
    slotKey[sl] = -1;
    mark(i);
    stats.used--;
    stats.perLevel[slotLv[sl]]--;
  };
  let resP = null,
    resB = null;
  const P = {
    cfg,
    stats,
    pool,
    tabB,
    addGen(name, code, bind) {
      gens[name] = { p: kernel(g, 'fine/' + name, COMMON_GEN + code + GEN_MAIN), bind, b: null, code };
      gens[name].p.catch(() => {});
      if (!resP) {
        resP = kernel(g, 'fine/resolve', RESOLVE);
        resP.catch(() => {});
      }
    },
    async ready() {
      for (const n in gens) {
        const G = gens[n];
        G.pipe = await G.p;
      }
      if (resP) {
        resP = await resP;
      }
    },
  };
  return Object.defineProperties(P, Object.getOwnPropertyDescriptors(impl()));
  function impl() {
    const win = [];
    const winFor = (k) => {
      if (!win[k]) {
        const v = { buffer: jobB, offset: k * BATCH * 32, size: BATCH * 32 };
        const o = { r: resP.bind({ st_jobs: v, st_scr: scr, st_out: pool }) };
        for (const n in gens) o[n] = gens[n].pipe.bind({ ...gens[n].bind, st_jobs: v, st_scr: scr });
        win[k] = o;
      }
      return win[k];
    };
    const idx = (s, l, cx, cy) => {
      const L = SURF[s].lv[l];
      return L.off + (cy & (L.h - 1)) * L.w + (cx & (L.w - 1));
    };
    const req = (s, l, cx, cy, pri) => {
      const L = SURF[s].lv[l];
      if (cx < 0 || cy < 0 || cx >= L.fw || cy >= L.fh) return;
      const i = idx(s, l, cx, cy);
      if (wGen[i] === wStamp) {
        const w = want[wAt[i]];
        if (pri > w.pri) {
          w.pri = pri;
          w.cx = cx;
          w.cy = cy;
        }
        return;
      }
      const k = want.length,
        w = pool_[k] || (pool_[k] = { i: 0, s: 0, l: 0, cx: 0, cy: 0, pri: 0 });
      w.i = i;
      w.s = s;
      w.l = l;
      w.cx = cx;
      w.cy = cy;
      w.pri = pri;
      wGen[i] = wStamp;
      wAt[i] = k;
      want.push(w);
    };
    const fade = (dt, full) => {
      if (fading) {
        fading = 0;
        for (let sl = 0; sl < NSLOT; sl++)
          if (slotKey[sl] >= 0 && slotFade[sl] < 1) {
            slotFade[sl] = full ? 1 : Math.min(1, slotFade[sl] + dt / cfg.fade);
            if (!hidden[sl]) put(sl);
            if (slotFade[sl] < 1) fading = 1;
            if (slotS[sl] >= 3) stats.changed |= 2;
          }
      }
    };
    const send = () => {
      if (dirty1 >= dirty0) {
        dev.queue.writeBuffer(tabB, dirty0 * 8, tab, dirty0 * 2, (dirty1 - dirty0 + 1) * 2);
        dirty0 = 1e9;
        dirty1 = -1;
      }
    };
    return {
      begin() {
        want.length = 0;
        wStamp++;
        frame++;
      },
      get bias() {
        return cfg.bias + autoBias + FINER;
      },
      get rawBias() {
        return cfg.bias + autoBias;
      },
      get end() {
        return LEVELS - cfg.far + cfg.bias + autoBias - 0.25;
      },
      get count() {
        return want.length;
      },
      cap: NSLOT - 8,
      setAuto(b) {
        autoBias = b;
      },
      get auto() {
        return autoBias;
      },
      request(s, x0, y0, x1, y1, lod, weight = 1) {
        if (lod >= LEVELS - cfg.far + cfg.bias + autoBias - 0.25) return;
        const S = SURF[s];
        if (!gens[S.gen]) return;
        x0 = Math.max(0, x0);
        y0 = Math.max(0, y0);
        x1 = Math.min(S.w - 1, x1);
        y1 = Math.min(S.h - 1, y1);
        if (x1 < x0 || y1 < y0) return;
        const l0 = Math.max(0, Math.min(LEVELS - 1, Math.floor(lod)));
        const lean = cfg.lean;
        for (let l = l0; l < LEVELS; l++) {
          if (l > l0 + (lean || s >= 3 ? 1 : 3) && l < LEVELS - 1 && (lean || s < 3 || l !== l0 + 3)) continue;
          const sz = (PAGE >> FINER) << l,
            pri = (l - l0) * 4 + l * 0.5 + weight + (l === l0 ? -(lod - l0) : 0);
          const a = Math.floor(x0 / sz),
            b = Math.floor(x1 / sz),
            c = Math.floor(y0 / sz),
            d = Math.floor(y1 / sz);
          if ((b - a + 1) * (d - c + 1) > 64) continue;
          for (let y = c; y <= d; y++) for (let x = a; x <= b; x++) req(s, l, x, y, pri);
        }
      },
      commit(enc, dt, full, again = false) {
        let list = again ? lastList || [] : want;
        const cap = NSLOT - 8;
        if (again && lastList) frame++;
        else {
          stats.wanted = list.length;
          if (list.length > cap) {
            list.sort((a, b) => b.pri - a.pri || a.i - b.i);
            if (!full) autoBias = Math.min(3, autoBias + 0.1);
            list = list.slice(0, cap);
          } else if (!full && autoBias > 0 && list.length < cap * 0.7) autoBias = Math.max(0, autoBias - 0.02);
          for (let k = 0; k < list.length; k++) {
            const a = list[k],
              b = kept[k] || (kept[k] = { i: 0, s: 0, l: 0, cx: 0, cy: 0, pri: 0 });
            b.i = a.i;
            b.s = a.s;
            b.l = a.l;
            b.cx = a.cx;
            b.cy = a.cy;
            b.pri = a.pri;
          }
          keptN.length = list.length;
          for (let k = 0; k < list.length; k++) keptN[k] = kept[k];
          list = lastList = keptN;
        }
        writeHead();
        let moved = 0;
        if (!full && anyHidden) {
          anyHidden = false;
          for (let sl = 0; sl < NSLOT; sl++)
            if (hidden[sl] && slotKey[sl] >= 0) {
              put(sl);
              moved |= slotS[sl] >= 3 ? 2 : 1;
            }
        }
        const need = [];
        for (const w of list) {
          const sl = owner[w.i],
            tag = (w.cx | (w.cy << 16)) >>> 0;
          if (sl >= 0 && slotTag[sl] === tag) {
            slotUsed[sl] = frame;
            if (full && (slotFade[sl] < 1 || hidden[sl])) {
              slotFade[sl] = 1;
              put(sl);
              moved |= w.s >= 3 ? 2 : 1;
            }
          } else need.push(w);
        }
        if (full)
          for (let sl = 0; sl < NSLOT; sl++)
            if (slotKey[sl] >= 0 && slotUsed[sl] !== frame && !hidden[sl]) {
              const i = slotKey[sl];
              tab[i * 2] = 0;
              tab[i * 2 + 1] = 0;
              mark(i);
              hidden[sl] = 1;
              anyHidden = true;
              moved |= slotS[sl] >= 3 ? 2 : 1;
            }
        need.sort((a, b) => b.pri - a.pri || a.i - b.i);
        const n = full
          ? need.length
          : Math.min(need.length, Math.floor(cfg.perFrame * (need.length > 200 ? 1.5 : 1) + ((frame * 0.618034) % 1)));
        stats.pending = need.length - n;
        stats.generated = n;
        stats.changed = moved;
        fade(dt, full);
        if (n) {
          const free = [];
          for (let sl = 0; sl < NSLOT; sl++) if (slotKey[sl] < 0) free.push(sl);
          if (free.length < n) {
            const old = [];
            for (let sl = 0; sl < NSLOT; sl++) if (slotKey[sl] >= 0 && slotUsed[sl] !== frame) old.push(sl);
            old.sort((a, b) => slotUsed[a] - slotUsed[b] || slotLv[a] - slotLv[b]);
            for (const sl of old) {
              free.push(sl);
              if (free.length >= n) break;
            }
          }
          const byGen = {};
          let made = 0;
          for (let k = 0; k < n; k++) {
            const w = need[k];
            let sl = owner[w.i];
            if (sl >= 0) drop(sl);
            else {
              sl = free.shift();
              while (sl !== undefined && slotKey[sl] >= 0 && slotUsed[sl] === frame) sl = free.shift();
              if (sl === undefined) break;
              drop(sl);
            }
            slotKey[sl] = w.i;
            owner[w.i] = sl;
            slotUsed[sl] = frame;
            slotTag[sl] = (w.cx | (w.cy << 16)) >>> 0;
            slotLv[sl] = w.l;
            slotS[sl] = w.s;
            slotFade[sl] = full || cfg.fade <= 0 ? 1 : Math.min(1, dt / cfg.fade);
            if (slotFade[sl] < 1) fading = 1;
            put(sl);
            stats.used++;
            stats.perLevel[w.l]++;
            stats.changed |= w.s >= 3 ? 2 : 1;
            (byGen[SURF[w.s].gen] ||= []).push([w, sl]);
            made++;
          }
          let b = 0;
          const runs = [];
          for (const gname in byGen) {
            const L = byGen[gname];
            for (let k = 0; k < L.length; k += BATCH, b++) {
              const m = Math.min(BATCH, L.length - k);
              for (let j = 0; j < m; j++) {
                const [w, sl] = L[k + j],
                  o = (b * BATCH + j) * 8,
                  t = 2 ** (w.l - FINER),
                  S = SURF[w.s];
                jobs[o] = w.cx * PAGE * t;
                jobs[o + 1] = w.cy * PAGE * t;
                jobs[o + 2] = t;
                jobsU[o + 3] = w.s;
                jobsU[o + 4] = sl;
                jobsU[o + 5] = w.l;
                jobs[o + 6] = S.depth;
                jobs[o + 7] = S.texel;
              }
              runs.push([gname, b, m]);
            }
          }
          if (b) {
            dev.queue.writeBuffer(jobB, 0, jobs, 0, b * BATCH * 8);
            const p = enc.beginComputePass({ label: 'fine/gen' });
            for (const [gname, k, m] of runs) {
              const W = winFor(k);
              p.setPipeline(gens[gname].pipe.pipe);
              p.setBindGroup(0, W[gname]);
              p.dispatchWorkgroups(SLOT / 8, SLOT / 8, m);
              p.setPipeline(resP.pipe);
              p.setBindGroup(0, W.r);
              p.dispatchWorkgroups(SLOT / 8, SLOT / 8, m);
            }
            p.end();
            stats.total += made;
          }
        }
        send();
        stats.bias = autoBias;
      },
      source(s) {
        const G = gens[SURF[s].gen];
        return G && { code: COMMON_GEN + G.code, bind: G.bind };
      },
      clear() {
        for (let sl = 0; sl < NSLOT; sl++) drop(sl);
        autoBias = 0;
        fading = 0;
        anyHidden = false;
        lastList = null;
      },
      flush() {
        writeHead();
        dev.queue.writeBuffer(tabB, 0, tab, 0, HEAD * 2);
      },
      dispose() {
        pool.destroy();
        tabB.destroy();
        jobB.destroy();
        scr.destroy();
        delete g.named.st_pool;
        delete g.named.st_tab;
      },
    };
  }
}
