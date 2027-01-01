//
//
import * as WG from './wgsl.js';
import { LAYOUT, NL, NC, NP, NE, NS, WN, PG } from './wgsl.js';

export const FIT = WG.FIT ?? NE; //
export const LMAX = Math.min(NL - 1, WG.LMAX ?? NL - 1); //
export const NFIT = 13,
  FSTEP = 0.125; //
export const ROOM = Math.floor(NS * 0.95);
export const WORDS = Math.ceil(NE / 32); //

export const MAXM = 4096; //
export const BATCH = 128; //
export const NB = Math.ceil(NS / BATCH);
export const FW = 256,
  FH = 144;
export const NBLK = NE / WN;

//
export const CTL = {
  miss: 0,
  want: 16,
  gen: 17,
  res: 18,
  drop: 19,
  jobs: 20,
  total: 22,
  left: 23,
  perL: 32,
  cand: 64,
  fit: 96,
  preFit: 97,
  size: 128,
};
//
export const FITS = NL >= 1 && NL <= 16 && 1024 + NC * 16 <= 2048 && NS < 4096;

//
export const MANAGE =
  LAYOUT +
  /*wgsl*/ `
struct MU { now: u32, cap: u32, mode: u32, birth: u32, pin: u32, margin: f32, blend: f32, region: u32, stamp: u32, stand: u32, fitOn: u32, fitMargin: f32, exact: u32, off: u32, keep: u32, pace: u32 };
@group(0) @binding(0) var<uniform> mu: MU;
@group(0) @binding(1) var<storage, read_write> tab: array<vec2u>;
@group(0) @binding(2) var<storage, read_write> req: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read_write> slots: array<vec4u>;   // entry+1, tag, last used, chart|level
@group(0) @binding(4) var<storage, read_write> ctl: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> miss: array<u32>;      // [0, 2*NBLK): per block; then the list
@group(0) @binding(6) var<storage, read_write> jobs: array<vec4u>;    // x, y, level|chart, slot
@group(0) @binding(7) var<storage, read_write> args: array<u32>;
@group(0) @binding(8) var<storage, read_write> seen: array<atomic<u32>>;

const LIST = ${NBLK * 4}u;
const LMAX = ${LMAX}u;
const ROOM = ${ROOM}u;
//                                                                             
var<private> cand: i32 = -1;
var<private> found: u32 = 0u;
fn ask(ch: u32, l: u32, q: vec2i) {
  if (l > LMAX) { return; }
  let i = txIdx(ch, l, q);
  if (cand < 0) {
    // two pages sharing a cell: the same one always wins
    let t = txTag(q); let r = mu.region + i; let o = atomicLoad(&req[r]);
    if (o < t) { atomicMax(&req[r], t); }
    return;
  }
  let w = u32(cand) * ${WORDS}u + (i >> 5u); let bit = 1u << (i & 31u);
  if ((atomicLoad(&seen[w]) & bit) != 0u) { return; }
  if ((atomicOr(&seen[w], bit) & bit) == 0u) { found++; }
}

@group(1) @binding(0) var fb0: texture_2d<f32>;
@group(1) @binding(1) var fb1: texture_2d<f32>;
struct Fb { ch: u32, l: u32, s: vec2f, fr: f32, ok: bool };
fn fbAt(g: vec2u) -> Fb {
  var o: Fb; o.ok = false;
  if (g.x >= ${FW}u || g.y >= ${FH}u) { return o; }
  let a = textureLoad(fb0, g, 0);
  if (a.x < 1023.5) { return o; }
  let b = textureLoad(fb1, g, 0).xy;
  let id = u32(a.x + 0.5) - 1024u; o.ch = id >> 4u; o.l = id & 15u;
  if (o.ch >= TX_NC || o.l >= TX_NL) { return o; }
  if ((mu.off & select(2u, 1u, o.ch < ${2 * NP}u)) != 0u) { return o; }
  let u = vec2u(u32(a.y + 0.5) | (u32(a.w + 0.5) << 10u), u32(a.z + 0.5) | (u32(b.x + 0.5) << 10u));
  o.s = (vec2f(u) + 0.5 - 262144.0) / 8.0; o.fr = b.y; o.ok = true;
  return o;
}
//                                                
fn want(f: Fb, fit: f32) {
  var l = f.l; var fr = f.fr; var s = f.s;
  if (fit > 0.0) {
    let lv = min(f32(l) + fr + fit, f32(LMAX));
    let l2 = max(u32(lv), l); fr = lv - f32(l2); s = s / exp2(f32(l2 - l)); l = l2;
  }
  // the fit is chosen on what a settled view needs
  let m = select(mu.margin, mu.fitMargin, cand >= 0);
  let lo = vec2i(floor(s - m)); let hi = vec2i(floor(s + m));
  let up = fr > mu.blend - 0.1 && l < LMAX;
  for (var k = 0; k < 4; k++) {
    let q = vec2i(select(lo.x, hi.x, (k & 1) != 0), select(lo.y, hi.y, (k & 2) != 0));
    if (((k & 1) != 0 && hi.x == lo.x) || ((k & 2) != 0 && hi.y == lo.y)) { continue; }
    ask(f.ch, l, q);
    if (up) { ask(f.ch, l + 1u, q >> vec2u(1u)); }
  }
  // a coarser stand-in while finer pages are on their way
  if (mu.stand > 0u && cand < 0) { let l2 = min(l + mu.stand, LMAX); if (l2 > l) { ask(f.ch, l2, vec2i(floor(s)) >> vec2u(l2 - l)); } }
}

var<workgroup> wf: atomic<u32>;
fn tally(g: vec3u, k: u32, li: u32) {
  let f = fbAt(g.xy);
  cand = i32(k); found = 0u;
  if (f.ok) { want(f, f32(k) * ${FSTEP}); }
  if (found > 0u) { atomicAdd(&wf, found); }
  workgroupBarrier();
  if (li == 0u) { let n = atomicLoad(&wf); if (n > 0u) { atomicAdd(&ctl[${CTL.cand}u + k], n); } }
}
var<workgroup> w0: u32;
@compute @workgroup_size(8, 8) fn demand0(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) li: u32) { tally(g, 0u, li); }
@compute @workgroup_size(8, 8) fn demand(@builtin(global_invocation_id) g: vec3u, @builtin(local_invocation_index) li: u32) {
  if (li == 0u) { w0 = atomicLoad(&ctl[${CTL.cand}u]); }
  if (workgroupUniformLoad(&w0) <= ROOM) { return; }
  tally(g, g.z + 1u, li);
}

// smallest extra bias whose demand fits the pool
@compute @workgroup_size(1) fn choose() {
  var k = 0u;
  for (var i = 0u; i < ${NFIT - 1}u; i++) { if (atomicLoad(&ctl[${CTL.cand}u + k]) <= ROOM) { break; } k++; }
  if (atomicLoad(&ctl[${CTL.cand}u + k]) > ROOM) {
    // nothing fits (demand sits at the coarsest level): take the least bias that gets most of the saving
    var low = 0xffffffffu;
    for (var i = 0u; i < ${NFIT}u; i++) { low = min(low, atomicLoad(&ctl[${CTL.cand}u + i])); }
    k = 0u;
    for (var i = 0u; i < ${NFIT - 1}u; i++) { if (atomicLoad(&ctl[${CTL.cand}u + k]) <= low + low / 50u) { break; } k++; }
  }
  let goal = f32(k) * ${FSTEP};
  if (mu.mode == 2u) { atomicStore(&ctl[${CTL.preFit}u], bitcast<u32>(goal)); return; }
  var fit = goal; var hold = 0u;
  if (mu.keep != 0u) {
    // within a shot the fit holds unless demand outgrows the pool, so pages are not made anew at every step
    let cur = bitcast<f32>(tab[${FIT}u].x);
    if (goal <= cur && goal > cur - 0.5) { fit = cur; }
  }
  if (mu.mode == 0u) {
    // live: up at once, down slowly once demand has stayed lower
    let cur = bitcast<f32>(tab[${FIT}u].x); hold = tab[${FIT}u].y;
    if (goal >= cur) { hold = 0u; }
    else {
      hold++;
      fit = cur;
      if (hold > 6u) { fit = max(goal, cur - 0.08); }
    }
  }
  tab[${FIT}u] = vec2u(bitcast<u32>(fit), hold);
  atomicStore(&ctl[${CTL.fit}u], bitcast<u32>(fit));
}

@compute @workgroup_size(8, 8) fn decode(@builtin(global_invocation_id) g: vec3u) {
  let f = fbAt(g.xy); if (!f.ok) { return; }
  var fit = 0.0;
  if (mu.fitOn != 0u) { fit = bitcast<f32>(select(tab[${FIT}u].x, atomicLoad(&ctl[${CTL.preFit}u]), mu.mode == 2u)); }
  cand = -1;
  want(f, fit);
}

@compute @workgroup_size(128) fn reset(@builtin(global_invocation_id) g: vec3u) {
  if (g.x < ${CTL.fit}u && g.x != ${CTL.total}u) { atomicStore(&ctl[g.x], 0u); }
}

// A page kept but not shown carries its tag with this bit flipped.
const HIDE = 0x80000000u;
fn rq(i: u32) -> u32 { return atomicLoad(&req[mu.region + i]); }
// 0 nothing, 1 resident, 2 missing
fn state(i: u32) -> u32 {
  let t = rq(i); if (t == 0u) { return 0u; }
  let e = tab[i];
  if (e.x != 0u) {
    if (e.y == t || e.y == (t ^ HIDE)) { return 1u; }
    // prefetch leaves cells the current view holds alone
    if (mu.mode == 2u && slots[(e.x & 0xfffu) - 1u].z >= mu.pin) { return 0u; }
  }
  return 2u;
}
fn touch(i: u32) {
  let e = tab[i]; let s = (e.x & 0xfffu) - 1u;
  slots[s].z = mu.stamp;
  if (e.y != slots[s].y) {
    // pages prepared ahead stay hidden until their own view is filled
    if (mu.mode == 2u) { return; }
    tab[i] = vec2u((e.x & 0xfffu) | ((mu.birth & 0xfffffu) << 12u), slots[s].y);
    return;
  }
  if (mu.mode != 0u) {
    // a page still fading in shows at once in a full fill
    let age = (mu.now - (e.x >> 12u)) & 0xfffffu;
    if (age < 500u) { tab[i].x = (e.x & 0xfffu) | ((mu.birth & 0xfffffu) << 12u); }
  }
}

var<workgroup> cw: atomic<u32>;
var<workgroup> cm: atomic<u32>;
const PER = ${WN / 256}u;
@compute @workgroup_size(256) fn gather(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let b = wg.x; var w = 0u; var m = 0u;
  for (var k = 0u; k < PER; k++) {
    let i = b * ${WN}u + li * PER + k; let st = state(i);
    if (st == 0u) { continue; }
    w++;
    if (st == 1u) { touch(i); } else { m++; }
  }
  if (w > 0u) { atomicAdd(&cw, w); }
  if (m > 0u) { atomicAdd(&cm, m); }
  workgroupBarrier();
  if (li == 0u) { miss[b * 4u] = atomicLoad(&cw); miss[b * 4u + 1u] = atomicLoad(&cm); }
}

// Ranks blocks coarse first. Per block: [2] first list slot, [3] how many of its requests (mode 1) or misses are admitted.
var<workgroup> pw: array<u32, 256>;
var<workgroup> pm: array<u32, 256>;
var<workgroup> wb: vec4u;
fn prefix(li: u32) {
  for (var o = 1u; o < 256u; o <<= 1u) {
    var a = 0u; var b = 0u;
    if (li >= o) { a = pw[li - o]; b = pm[li - o]; }
    workgroupBarrier();
    pw[li] += a; pm[li] += b;
    workgroupBarrier();
  }
}
const BPER = ${Math.ceil(NBLK / 256)}u;
fn ranked(k: u32) -> u32 { let l = TX_NL - 1u - k / ${NC}u; return l * ${NC}u + k % ${NC}u; }
@compute @workgroup_size(256) fn scan(@builtin(local_invocation_index) li: u32) {
  var w = 0u; var m = 0u;
  for (var k = 0u; k < BPER; k++) { let i = li * BPER + k; if (i < ${NBLK}u) { let b = ranked(i); w += miss[b * 4u]; m += miss[b * 4u + 1u]; } }
  pw[li] = w; pm[li] = m;
  workgroupBarrier(); prefix(li);
  var want = pw[li] - w; var n = pm[li] - m;
  let cap = select(min(mu.cap, ${NS}u), ${NS}u, mu.pace > 0u); let lim = min(cap, ${MAXM}u);
  for (var k = 0u; k < BPER; k++) {
    let i = li * BPER + k; if (i >= ${NBLK}u) { break; }
    let b = ranked(i); let bw = miss[b * 4u]; let bm = miss[b * 4u + 1u];
    // a full fill admits a set that depends on the requests alone
    miss[b * 4u + 3u] = select(min(bm, lim - min(n, lim)), min(bw, ${NS}u - min(want, ${NS}u)), mu.mode == 1u && cap >= ${NS}u);
    miss[b * 4u + 2u] = n;
    if (bm > 0u) { atomicAdd(&ctl[b / ${NC}u], bm); }
    want += bw; n += bm;
  }
  if (li == 255u) {
    let W = pw[255]; let M = pm[255];
    atomicStore(&ctl[${CTL.want}u], W); atomicStore(&ctl[${CTL.left}u], min(M, ${MAXM}u));
    atomicStore(&ctl[${CTL.drop}u], select(M - min(M, lim), W - min(W, ${NS}u), mu.mode == 1u && cap >= ${NS}u));
  }
}

@compute @workgroup_size(256) fn emit(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let b = wg.x;
  if (li == 0u) { wb = vec4u(miss[b * 4u], miss[b * 4u + 1u], miss[b * 4u + 2u], miss[b * 4u + 3u]); }
  let W0 = workgroupUniformLoad(&wb);
  let whole = mu.mode == 1u && (mu.cap >= ${NS}u || mu.pace > 0u);
  if (select(W0.w == 0u, W0.y == 0u && W0.w == W0.x, whole)) { return; }
  let base = b * ${WN}u + li * PER;
  var w = 0u; var m = 0u; var bits = 0u;
  for (var k = 0u; k < PER; k++) { let st = state(base + k); bits |= st << (k * 2u); if (st > 0u) { w++; } if (st == 2u) { m++; } }
  pw[li] = w; pm[li] = m;
  workgroupBarrier();
  prefix(li);
  var rw = pw[li] - w; var rm = pm[li] - m;
  for (var k = 0u; k < PER; k++) {
    let st = (bits >> (k * 2u)) & 3u; if (st == 0u) { continue; }
    let i = base + k;
    let ok = select(rm < W0.w, rw < W0.w, whole);
    if (st == 2u) { if (ok && W0.z + rm < ${MAXM}u) { miss[LIST + W0.z + rm] = i + 1u; } rm++; }
    else if (!ok) { slots[(tab[i].x & 0xfffu) - 1u].z = mu.now - 1u; }
    rw++;
  }
}

fn bucket(s: u32) -> u32 {
  let S = slots[s];
  if (S.x == 0u) { return 0u; }
  if (mu.mode == 2u) { if (S.z >= mu.pin) { return 4u; } }
  else if (S.z >= mu.now) { return 4u; }
  let age = select(0u, mu.now - S.z, mu.now > S.z);
  if (age > 120u) { return 1u; }
  if (age > 20u) { return 2u; }
  return 3u;
}
var<workgroup> vl: array<u32, ${NS}>;
var<workgroup> vc: array<vec4u, 256>;
const SPER = ${Math.ceil(NS / 256)}u;
@compute @workgroup_size(256) fn assign(@builtin(local_invocation_index) li: u32) {
  var cnt = vec4u(0u);
  for (var k = 0u; k < SPER; k++) { let s = li * SPER + k; if (s < ${NS}u) { let b = bucket(s); if (b < 4u) { cnt[b]++; } } }
  vc[li] = cnt;
  workgroupBarrier();
  for (var o = 1u; o < 256u; o <<= 1u) {
    var a = vec4u(0u); if (li >= o) { a = vc[li - o]; }
    workgroupBarrier(); vc[li] += a; workgroupBarrier();
  }
  let tot = vc[255];
  var at = vc[li] - cnt + vec4u(0u, tot.x, tot.x + tot.y, tot.x + tot.y + tot.z);
  for (var k = 0u; k < SPER; k++) { let s = li * SPER + k; if (s < ${NS}u) { let b = bucket(s); if (b < 4u) { vl[at[b]] = s; at[b]++; } } }
  workgroupBarrier();
  if (li != 0u) { return; }
  let nv = tot.x + tot.y + tot.z + tot.w;
  let lim = min(atomicLoad(&ctl[${CTL.left}u]), ${MAXM}u);
  var cap = min(mu.cap, ${NS}u);
  // paced: an even share of what is left, rock first because its draws come first
  var passes = 1u;
  if (mu.pace > 0u) {
    var all = 0u; for (var k = 0u; k < lim; k++) { if (miss[LIST + k] != 0u) { all++; } }
    cap = min(max(cap, (all + mu.pace - 1u) / mu.pace), select(${BATCH}u, ${2 * BATCH}u, mu.pace <= 3u)); if (mu.pace == 1u) { cap = select(${NS}u, ${2 * BATCH}u, mu.mode == 2u); }
    passes = 2u;
  }
  var v = 0u; var n = 0u; var drop = 0u; var j0 = 0u; var j1 = 0u;
  for (var q = 0u; q < passes * lim; q++) {
    let k = q % lim;
    let e0 = miss[LIST + k]; if (e0 == 0u) { continue; }
    if (passes == 2u && q < lim && ((e0 - 1u) / ${WN}u) % TX_NC >= ${2 * NP}u) { continue; }
    miss[LIST + k] = 0u;
    if (n >= cap) { drop++; continue; }
    let i = e0 - 1u; let t = rq(i);
    var s = 0u;
    let e = tab[i];
    if (e.x != 0u) { s = (e.x & 0xfffu) - 1u; }
    else {
      var found = false;
      for (var guard = 0u; guard < ${NS}u; guard++) { if (v >= nv) { break; } s = vl[v]; v++; if (slots[s].x == 0u || slots[s].z < mu.stamp) { found = true; break; } }
      if (!found) { drop++; continue; }
      if (slots[s].x != 0u) { tab[slots[s].x - 1u] = vec2u(0u); }
    }
    let blk = i / ${WN}u; let ch = blk % TX_NC; let l = blk / TX_NC;
    tab[i] = vec2u((s + 1u) | ((mu.birth & 0xfffffu) << 12u), select(t, t ^ HIDE, mu.mode == 2u && mu.exact != 0u));
    slots[s] = vec4u(i + 1u, t, mu.stamp, ch | (l << 8u));
    let J = vec4u(bitcast<vec2u>(txUntag(t)), l | (ch << 8u), s);
    // rock jobs fill from the front, ground jobs from the back; a batch is one run of this array
    if (ch < ${2 * NP}u) { jobs[j0] = J; j0++; } else { jobs[${NS - 1}u - j1] = J; j1++; }
    n++;
  }
  atomicStore(&ctl[${CTL.gen}u], n); atomicAdd(&ctl[${CTL.drop}u], drop);
  atomicStore(&ctl[${CTL.jobs}u], j0); atomicStore(&ctl[${CTL.jobs + 1}u], j1);
  atomicAdd(&ctl[${CTL.total}u], n);
  for (var b = 0u; b < ${NB}u; b++) {
    let o = b * ${BATCH}u;
    let c = min(select(0u, n - o, n > o), ${BATCH}u);
    let c0 = min(select(0u, j0 - o, j0 > o), c);
    let w = ${PG / 8}u;
    args[b * 12u] = w; args[b * 12u + 1u] = w; args[b * 12u + 2u] = c0;
    args[b * 12u + 4u] = w; args[b * 12u + 5u] = w; args[b * 12u + 6u] = c - c0;
    args[b * 12u + 8u] = w; args[b * 12u + 9u] = w; args[b * 12u + 10u] = c;
  }
}

@compute @workgroup_size(64) fn count(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= ${NS}u) { return; }
  let S = slots[g.x]; if (S.x == 0u) { return; }
  //                                                                                    
  if (mu.exact != 0u && mu.keep == 0u && mu.mode == 1u && S.z != mu.stamp) { tab[S.x - 1u].y = S.y ^ HIDE; }
  atomicAdd(&ctl[${CTL.res}u], 1u); atomicAdd(&ctl[${CTL.perL}u + (S.w >> 8u)], 1u);
}
`;
