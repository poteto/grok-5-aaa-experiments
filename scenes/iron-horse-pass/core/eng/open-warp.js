//
//
//
//
import { FIELD } from './open-knobs.js';
import * as VALLEY from './open/valley.js';
import * as GORGE from './open/gorge.js';
import * as RANGE from './open/range.js';
import * as X_tex from './open/x-tex.js';
import * as X_far from './open/x-far.js';
import * as X_gap from './open/x-gap.js';
import { bindField } from './open-spread-cull.js';
import { LUT_WGSL, makeLut } from './open-spread-lut.js';
import { fixed, fewer } from './open-speed-once.js';
import { FRAG_WGSL, fragMotion, vertexMotion, earlyOut, heldOff, ownNames } from './open-speed-wgsl.js';

export const K = {
  on: 1,
  back: 0.9, //
  backMax: 420, //
  wide: 1.1, //
  wideMax: 500,
  far: 0.3, //
  low: 0.3, //
  farLow: 0.12, //
  crag: 70, //
  front: 40, //
  frontWide: 1.3, //
  spur: 22, //
  app: 0.8, //
  appLow: 0.5, //
  r0: 22, //
  air: 1, //
  inv: 1, //
  valley0: VALLEY.K[0],
  valley1: VALLEY.K[1],
  gorge0: GORGE.K[0],
  gorge1: GORGE.K[1],
  range0: RANGE.K[0],
  range1: RANGE.K[1],
  cull: 1.5,
};
FIELD.K = K;
const ORDER = Object.keys(K).filter((n) => n !== 'cull');

export function openUniform(U) {
  for (let i = 0; i < ORDER.length; i++) U[148 + i] = K[ORDER[i]];
}
const k = (n) => {
  const i = ORDER.indexOf(n);
  return `frame.envP[${i >> 2}].${'xyzw'[i & 3]}`;
};

//
const TRACK = [
  [-474, 131],
  [-354, 123],
  [-275, 111],
  [-238, 95],
  [-204, 75],
  [-170, 54],
  [-135, 34],
  [-98, 19],
  [-59, 11],
  [0, 0],
  [59, -11],
  [98, -19],
  [136, -33],
  [170, -53],
  [202, -77],
  [233, -103],
  [263, -129],
  [400, -240],
];
const AXIS = [
  [-4800, -1300],
  [-4000, -900],
  [-3200, -800],
  [-2500, -230],
  [-1700, -250],
  [-1000, 60],
  [-330, -15],
  [-200, -25],
  [-100, 12],
  [0, 26],
  [100, 38],
  [260, 52],
  [350, 110],
  [1000, -100],
];
const f1 = (v) => v.toFixed(1);
const table = (name, T) =>
  `fn ${name}(q: f32) -> f32 { var r = ${f1(T[0][1])};\n${T.slice(1)
    .map((b, i) => {
      const a = T[i];
      return `r += ${f1(b[1] - a[1])} * saturate((q - ${f1(a[0])}) / ${f1(b[0] - a[0])});`;
    })
    .join('\n')} return r; }`;

const WGSL = /*wgsl*/ `
${table('owTrack', TRACK)}
${table('owAxis', AXIS)}
fn owRamp(e: f32, s: f32, m: f32) -> f32 { let a = max(e, 0.0); let b = select(a - 0.5 * s, a * a / (2.0 * s), a < s); return b * m / (m + b); }
fn owBlob(p: vec2f, c: vec2f, r: vec2f) -> f32 { let d = (p - c) / r; return exp(-dot(d, d)); }
fn owHold(p: vec3f) -> f32 { return ${k('r0')} + 30.0 * owBlob(p.xz, vec2f(225.0, -100.0), vec2f(60.0, 60.0)) + 22.0 * owBlob(p.xz, vec2f(-255.0, 100.0), vec2f(50.0, 50.0)); }
fn owEx(x: f32) -> f32 { return max(max(-520.0 - x, x - 270.0), 0.0); }
fn owFree(p: vec3f) -> f32 { return max(length(vec2f(owEx(p.x), p.z - owTrack(p.x))) - owHold(p), 0.0); }
fn owValleyK0() -> f32 { return ${k('valley0')}; } fn owValleyK1() -> f32 { return ${k('valley1')}; }
fn owGorgeK0() -> f32 { return ${k('gorge0')}; } fn owGorgeK1() -> f32 { return ${k('gorge1')}; }
fn owRangeK0() -> f32 { return ${k('range0')}; } fn owRangeK1() -> f32 { return ${k('range1')}; }
${VALLEY.WGSL}
${GORGE.WGSL}
${RANGE.WGSL}
fn owMove(p: vec3f) -> vec3f {
  if (${k('on')} < 0.5) { return vec3f(0.0); }
  let x = p.x; let z = p.z;
  let u = z - owTrack(x);
  let ex = owEx(x);
  let hold = owHold(p);
  let free = max(length(vec2f(ex, u)) - hold, 0.0);
  let up = max(length(vec2f(ex, max(-u, 0.0))) - hold, 0.0) * smoothstep(-60.0 - ex, 0.0, -u + ex * 0.5);
  let dn = max(u - hold, 0.0);
  let dx = x - owAxis(z);
  let sg = select(-1.0, 1.0, dx > 0.0);
  let ax = abs(dx);
  var o = vec3f(0.0);
  // behind the line: push back and apart
  let wu = smoothstep(0.0, 260.0, up);
  o.z -= ${k('back')} * owRamp(up - 60.0 * (1.0 - smoothstep(30.0, 140.0, ax)), 80.0, ${k('backMax')});
  o.x += sg * ${k('wide')} * owRamp(ax - 40.0, 120.0, ${k('wideMax')}) * wu;
  // in front of the line: open the lower gorge sideways
  let wd = smoothstep(0.0, 90.0, dn);
  o.x += sg * ${k('frontWide')} * owRamp(ax - 30.0, 50.0, 160.0) * wd;
  // far country recedes
  let rr = length(p.xz - vec2f(0.0, 100.0));
  let fr = max(rr - 1200.0, 0.0);
  o += vec3f(x, 0.0, z - 100.0) / max(rr, 1.0) * (${k('far')} * fr * fr / (fr + 1500.0)) * smoothstep(0.0, 600.0, length(vec2f(ex, u)));
  // relief
  let side = smoothstep(40.0, 260.0, ax);
  let mid = smoothstep(60.0, 700.0, up) * (1.0 - smoothstep(2500.0, 4500.0, rr));
  o.y -= ${k('low')} * max(p.y + 50.0, 0.0) * mid * mix(0.5, 1.0, side);
  o.y -= ${k('farLow')} * max(p.y - 100.0, 0.0) * smoothstep(1800.0, 4500.0, rr);
  // approach valley, running west-northwest from the viaduct
  let aq = p.xz - vec2f(-150.0, 10.0);
  let al = dot(aq, vec2f(-0.92, -0.39)); let ac = dot(aq, vec2f(0.39, -0.92));
  let aw = smoothstep(60.0, 400.0, al) * (1.0 - smoothstep(2200.0, 3600.0, al)) * smoothstep(0.0, 200.0, free);
  o += vec3f(0.39, 0.0, -0.92) * (${k('app')} * owRamp(abs(ac) - 40.0, 100.0, 450.0) * sign(ac) * aw);
  let fl = -20.0 + 0.06 * max(al, 0.0);
  o.y = min(o.y, -${k('appLow')} * max(p.y - fl, 0.0) * aw * (1.0 - smoothstep(500.0, 1400.0, abs(ac))));
  // crag behind the east end
  o.y -= ${k('crag')} * owBlob(p.xz, vec2f(200.0, -165.0), vec2f(110.0, 70.0)) * smoothstep(0.0, 60.0, up) * smoothstep(-60.0, 80.0, p.y);
  // ground behind the stone viaduct
  o.y -= ${k('spur')} * owBlob(p.xz, vec2f(-230.0, -150.0), vec2f(160.0, 160.0)) * smoothstep(0.0, 80.0, up);
  // foreground buttresses
  let fb = smoothstep(40.0, 120.0, ax) * (1.0 - smoothstep(300.0, 700.0, ax));
  o.y -= ${k('front')} * fb * wd * smoothstep(-140.0, -20.0, p.y);
  o += owValley(p, o);
  o += owGorge(p, o);
  o += owRange(p, o);
  return o;
}
fn owAt(p: vec3f) -> vec3f { return p + owMove(p); }
// Inverse of the field: secant steps along the residual, stopping once close enough.
fn owRefine(q: vec3f, p0: vec3f, a0: vec3f, r0: vec3f, n: i32, tol: f32) -> vec3f {
  var ra = r0; var a = a0; var p = p0;
  for (var i = 0; i < 12; i++) {
    if (i >= n) { break; }
    let rb = p + owMove(p) - q;
    let dp = p - a; let dr = rb - ra; let dd = dot(dp, dp); let dh = dot(dp.xz, dp.xz);
    let s = clamp(select(1.4, dot(dp, dr) / max(dd, 1e-4), dd > 1e-4), 0.5, 3.0);
    let sh = mix(s, select(s, clamp(dot(dp.xz, dr.xz) / max(dh, 1e-3), 0.5, 3.0), dh > 1e-3), 0.7);
    let sv = mix(s, select(s, clamp(dr.y / select(1.0, dp.y, abs(dp.y) > 0.02), 0.3, 3.0), abs(dp.y) > 0.02), 0.7);
    a = p; ra = rb; p -= rb / vec3f(sh, sv, sh);
    if (dot(rb, rb) < tol * tol) { break; }
  }
  return p;
}
fn owSolve(q: vec3f, n: i32, tol: f32) -> vec3f {
  let ra = owMove(q); if (dot(ra, ra) < 0.01) { return q; }
  return owRefine(q, q - ra * 0.7, q, ra, n, tol);
}
fn owBackOn() -> bool { return ${k('on')} > 0.5 && ${k('inv')} > 0.5; }
// Distance from the eye to where a fragment was drawn, from its @builtin(position).
fn owDrawn(fc: vec4f) -> f32 {
  let uv = fc.xy * frame.res.zw; let h = frame.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, 0.5, 1.0);
  let r = normalize(h.xyz / h.w - frame.camPos.xyz); let m = frame.viewProj;
  return 1.0 / max(fc.w * dot(r, vec3f(m[0].w, m[1].w, m[2].w)), 1e-7);
}
var<private> owOff: vec3f;
fn owClip(p: vec3f) -> vec4f { return frame.viewProj * vec4f(owAt(p), 1.0); }
var<private> owKey: vec3f = vec3f(1e9); var<private> owVal: vec3f;
fn owMoveC(b: vec3f) -> vec3f { if (any(b != owKey)) { owKey = b; owVal = owMove(b); } return owVal; }
fn owClipB(p: vec3f, b: vec3f) -> vec4f { return frame.viewProj * vec4f(p + owMoveC(b), 1.0); }
fn owMotionB(p: vec3f, pp: vec3f, b: vec3f) -> vec2f { let o = owMoveC(b); return owMotion0(p + o, pp + o); }
fn owClip0(p: vec3f) -> vec4f { return frame.viewProj * vec4f(p, 1.0); }
fn owAirP(o: vec3f, d: vec3f, t: f32) -> vec4f { let q = owAt(o + d * t) - o; let l = max(length(q), 1e-3); return select(vec4f(d, t), vec4f(q / l, l), ${k('air')} > 0.5); }
`;

const MOTION =
  'fn motion(p: vec3f, pp: vec3f) -> vec2f {\n  let a = frame.viewProjNJ * vec4f(p, 1.0); let b = frame.prevViewProj * vec4f(pp, 1.0);';
const SKIP =
  /^(train|ride|fx|plume|works|ascent\.works|wear\.track|resolve|falls|hyb2|plunge|taa|bloom|final|engpass|cover-seen|forest-bake|water-light|chasm-fall|cues\.birds|mesh)/;
const EXT = [X_gap, X_tex, X_far];
const EXT_WGSL = EXT.map((e) => e.WGSL || '').join('\n');
const ext = (tail, L, comp) => {
  const s = EXT.reduce((s, e) => (e.patch ? e.patch(s, L, comp) : s), tail);
  return EXT.reduce((s, e) => (e.late ? e.late(s, L, comp) : s), s);
};

//
function rewrite(src, call) {
  const re = /frame\.viewProj\s*\*\s*vec4(?:f|<f32>)\s*\(/g;
  let out = '',
    at = 0,
    m;
  while ((m = re.exec(src))) {
    let i = m.index + m[0].length,
      d = 0,
      comma = -1,
      nc = 0;
    const s = i;
    for (; i < src.length; i++) {
      const c = src[i];
      if (c === '(' || c === '[') d++;
      else if (c === ')' || c === ']') {
        if (d === 0) break;
        d--;
      } else if (c === ',' && d === 0) {
        comma = i;
        nc++;
      }
    }
    if (comma < 0 || !/^\s*1(\.0*)?f?\s*$/.test(src.slice(comma + 1, i))) continue;
    let e = src.slice(s, comma);
    if (nc > 1) e = `vec3f(${e})`;
    if (/PosAt|worldAt/.test(e)) continue;
    out += src.slice(at, m.index) + call(e);
    at = i + 1;
    re.lastIndex = at;
  }
  return at ? out + src.slice(at) : src;
}
bindField(K, ORDER, WGSL.slice(0, WGSL.indexOf('fn owAt')));
const FIXED = fixed(
  WGSL,
  ORDER.map((n) => K[n]),
);
//
export const openLut = (dev) =>
  makeLut(dev, WGSL.slice(0, WGSL.indexOf('fn owBackOn')), (U) => {
    openUniform(U);
    U[148 + ORDER.indexOf('inv')] = 1;
    U[148 + ORDER.indexOf('air')] = 1;
  });
const BACK =
  LUT_WGSL +
  `
fn owBack(q: vec3f) -> vec3f { if (!owBackOn()) { return q; } return q + owLutOff(q); }
fn owBackFine(q: vec3f) -> vec3f {
  if (!owBackOn()) { return q; }
  let o = owLutOff(q); if (dot(o, o) < 0.01) { return q; }
  let p0 = q + o; let tol = 0.25 + 0.001 * distance(q, frame.camPos.xyz);
  // one call site of the field serves the first probe, two secant steps and the final check
  var p = p0; var a = p0; var ra = vec3f(0.0); var r = vec3f(0.0); var last = false; var rf = vec3f(0.0);
  for (var i = 0; i < 4; i++) {
    let rb = p + owMove(p) - q;
    if (i == 0) { r = rb; a = p; ra = rb; p = p - rb * 0.7; if (dot(rb, rb) < tol * tol) { return p; } continue; }
    if (last || i == 3) { rf = rb; break; }
    let dp = p - a; let dr = rb - ra; let dd = dot(dp, dp); let dh = dot(dp.xz, dp.xz);
    let s = clamp(select(1.4, dot(dp, dr) / max(dd, 1e-4), dd > 1e-4), 0.5, 3.0);
    let sh = mix(s, select(s, clamp(dot(dp.xz, dr.xz) / max(dh, 1e-3), 0.5, 3.0), dh > 1e-3), 0.7);
    let sv = mix(s, select(s, clamp(dr.y / select(1.0, dp.y, abs(dp.y) > 0.02), 0.3, 3.0), abs(dp.y) > 0.02), 0.7);
    a = p; ra = rb; p -= rb / vec3f(sh, sv, sh);
    if (dot(rb, rb) < tol * tol) { last = true; }
  }
  return select(p0, p, dot(rf, rf) < dot(r, r) && distance(p, p0) < 30.0);
}
// The same for decals that lie on the ground, read from a finer map solved along the ground.
fn owBackGround(q: vec3f) -> vec3f {
  if (!owBackOn()) { return q; }
  let o = owGroundOff(q); if (o.w > 0.5) { return q + o.xyz; }
  return q + owLutOff(q);
}
`;

//
const BASE = [
  [/^(trees-grove|close-trees|trees-s2|trunks)/, /(?:let|var) T = /, 'T.p.xyz'],
  [/./, /let A = cfT\[/, 'A.xyz'],
  [/./, /let I = aI\[/, 'I.a.xyz'],
  [/./, /let O = cO\[v\.base/, 'O.a.xyz'],
  [/./, /var pc = a\.xyz \+ vec3f\(0\.0, 0\.8, 0\.0\)/, 'a.xyz'],
  [/./, /let w\s*=\s*g\.p\.xyz\s*\+/, 'g.p.xyz'],
  [/./, /let w = i\.a\.xyz \+ q/, 'i.a.xyz'],
  //
  [/./, /let pb = frame\.camPos\.xyz \+ \(w - frame\.camPos\.xyz\)/, 'w'],
  [/./, /vec4f\(frame\.camPos\.xyz \+ \(w - frame\.camPos\.xyz\) \* k/, 'w'],
  [/./, /let pq = frame\.viewProj \* vec4f\(w [-+] /, 'w'],
  [/./, /fn fClip|let q = frame\.viewProj \* vec4f\(w \+ normalize/, 'w'],
  //
  [/./, /rdPlace|wtPos/, null],
];
function body(src, i) {
  let j = src.indexOf('{', i),
    d = 0;
  const s = j;
  for (; j < src.length; j++) {
    if (src[j] === '{') d++;
    else if (src[j] === '}' && --d === 0) break;
  }
  return [s, j + 1];
}
const eachFn = (src, f) => {
  const re = /fn\s+\w+\s*\(/g;
  let out = '',
    p = 0,
    m;
  while ((m = re.exec(src))) {
    const [s, e] = body(src, m.index);
    out += src.slice(p, s) + f(src.slice(s, e));
    p = e;
    re.lastIndex = e;
  }
  return out + src.slice(p);
};
const MOT = /(?<![\w.])motion\(((?:[^()]|\((?:[^()]|\([^()]*\))*\))*)\)/g;

export function openCode(code, label = '') {
  if (typeof code !== 'string' || !code.includes(MOTION)) return code;
  const L = String(label);
  const comp = /@compute/.test(code);
  if (SKIP.test(L) || (comp && !/^(tree-|bold-air|horn-air)/.test(L))) {
    return code;
  }
  const at = code.indexOf(MOTION),
    head = code.slice(0, at),
    tail0 = code.slice(at + MOTION.length);
  const end = tail0.indexOf('}') + 1;
  let tail = tail0.slice(end);
  const M0 = head + MOTION.replace('fn motion', 'fn owMotion0') + tail0.slice(0, end);
  if (L === 'fog') {
    tail = tail
      .split('let ray = rayAt(uv, d);')
      .join(
        'let ray = rayAt(uv, d); if (d > 0.0) { let oq = frame.camPos.xyz + ray.xyz * ray.w; owOff = owBack(oq) - oq; }',
      )
      .split('let t = ray.w; let p = frame.camPos.xyz + ray.xyz * t;')
      .join('let t = ray.w; let p = frame.camPos.xyz + ray.xyz * t + owOff;')
      .replace('return worldAt(uv, d);', 'return worldAt(uv, d) + owOff;')
      .replace(
        'return worldAt((vec2f(q) + 0.5) * frame.res.zw, textureLoad(tDepth, q, 0));',
        'return worldAt((vec2f(q) + 0.5) * frame.res.zw, textureLoad(tDepth, q, 0)) + owOff;',
      )
      .replace(/distance\((p[a-d]), frame\.camPos\.xyz\)/g, 'distance($1 - owOff, frame.camPos.xyz)');
    tail = ext(tail, L, false);
    return (
      M0 + '\nfn motion(p: vec3f, pp: vec3f) -> vec2f { return owMotion0(p, pp); }\n' + WGSL + BACK + EXT_WGSL + tail
    );
  }
  if (comp) {
    //
    if (tail.includes('if (outN > 0u) { lits[base + rmS[li] - 1u] = rmO; }')) {
      tail = tail
        .replace(
          '{ if (dot(tu.pl[k].xyz, ctr) + tu.pl[k].w < -rad) { return; } }',
          '{ let owc = select(ctr + owMoveC(T.p.xyz), ctr, tu.misc.y > 0.5); if (dot(tu.pl[k].xyz, owc) + tu.pl[k].w < -rad) { return; } }',
        )
        .replace('!inView(P0, rb', '!inView(P0 + owMoveC(T.p.xyz), rb')
        .split('let mv = motion(O.c.xyz, O.c.xyz + O.v.xyz);')
        .join('let mv = owMotion0(O.c.xyz + owOff, O.c.xyz + O.v.xyz + owOff);')
        .replace(
          'let T = trees[C.x]; let F = tfs[C.x];',
          'let T = trees[C.x]; let F = tfs[C.x]; owOff = owMove(T.p.xyz);',
        )
        .replace(
          'if (outN > 0u) { lits[base + rmS[li] - 1u] = rmO; }',
          'if (outN > 0u) { rmO.c = vec4f(rmO.c.xyz + owOff, rmO.c.w); lits[base + rmS[li] - 1u] = rmO; }',
        );
    }
  } else {
    if (/^trees\d/.test(L) && tail.includes('let E = lits[vi / 4u];')) {
      tail = rewrite(tail, (x) => `owClip0(${x})`);
    }
    //
    tail = tail
      .replace(
        'let vz = (frame.viewProj * vec4f(p, 1.0)).w;',
        'owOff = owMove(p); owHeld = true; let vz = (frame.viewProj * vec4f(p, 1.0)).w;',
      )
      .replace('max(p.y - worldAt(bs, bd).y, 0.0)', 'max(p.y + owOff.y - worldAt(bs, bd).y, 0.0)')
      .replace(
        'let sd = select(1e5, distance(worldAt(uv, d), frame.camPos.xyz), d > 0.0);',
        'let sd = select(1e5, distance(worldAt(uv, d), frame.camPos.xyz), d > 0.0) - owDrawn(i.pos) + distance(i.w, frame.camPos.xyz);',
      );
    if (L === 'water-wet')
      tail = tail
        .replace(
          'let p = worldAt(uv, d);',
          'let owq = worldAt(uv, d); if (distance(owq, frame.camPos.xyz) > 450.0) { discard; } let p = owBackFine(owq); owOff = p - owq;',
        )
        .replace(
          'let p1 = worldAt(u1, wDepthAt(u1)); let p2 = worldAt(u2, wDepthAt(u2));',
          'let p1 = worldAt(u1, wDepthAt(u1)) + owOff; let p2 = worldAt(u2, wDepthAt(u2)) + owOff;',
        );
    if (/^cues/.test(L))
      tail = tail
        .replace(
          /sceneDist\(i\.pos\.xy \* frame\.res\.zw\) - (i\.e\.x|i\.q\.z|dist)\b/g,
          'sceneDist(i.pos.xy * frame.res.zw) - owDrawn(i.pos)',
        )
        .replace(/let p = worldAt\(([^;]*)\);/g, 'let owq = worldAt($1); let p = owBackFine(owq); owOff = p - owq;')
        .replace(
          /let dist = distance\(p, frame\.camPos\.xyz\); let px = cqPx\(dist\);/g,
          'let dist = distance(p - owOff, frame.camPos.xyz); let px = cqPx(dist);',
        );
    if (L === 'corefloor-ground')
      tail = tail
        .replace(
          /let p = worldAt\(([^;]*)\);(\s*)let uv = \(p\.xz - vec2f\(([-\d.]+), ([-\d.]+)\)\) \/ ([\d.]+);/,
          (_, a, sp, x, z, n) =>
            `let owq = worldAt(${a}); let owu = (owq.xz - vec2f(${x}, ${z})) / ${n}; if (dz <= 0.0 || any(owu < vec2f(-1.0)) || any(owu > vec2f(2.0))) { discard; } let p = owBackFine(owq);${sp}let uv = (p.xz - vec2f(${x}, ${z})) / ${n};`,
        )
        .replace(/let p = worldAt\(([^;]*)\);/, 'let p = owBackFine(worldAt($1));');
    if (tail.includes('owBackFine(owq)')) tail = earlyOut(tail, L);
    const B = BASE.filter((b) => b[0].test(L) && b[1].test(tail));
    if (B.length)
      tail = eachFn(tail, (f) => {
        if (!/frame\.viewProj\s*\*/.test(f)) return f;
        const b = B.find((b) => b[1].test(f));
        if (!b) return f;
        if (!b[2]) return rewrite(f, (x) => `owClip0(${x})`);
        return rewrite(f, (x) => `owClipB(${x}, ${b[2]})`).replace(MOT, (_, a) => `owMotionB(${a}, ${b[2]})`);
      });
    tail = rewrite(tail, (x) => `owClip(${x})`);
    tail = tail.replace(/return makeOut\(([^;]*), w, w\);\s*\}/, (m, c) =>
      tail.includes('let w = i.A.xyz + q;') ? `return GOut(vec4f(finite3(${c}), 1.0), owMotionB(w, w, i.A.xyz)); }` : m,
    );
  }
  tail = tail
    .split('fn alpsAirAt(o: vec3f, d: vec3f, t0: f32, lit: bool) -> AlAir {')
    .join(
      'fn alpsAirAt(o: vec3f, d0: vec3f, tt: f32, lit: bool) -> AlAir { let owq = owAirP(o, d0, tt); let d = owq.xyz; let t0 = owq.w;',
    );
  tail = ext(tail, L, comp);
  if (tail.includes('owHeld')) tail = heldOff(tail);
  else if (!comp) tail = fewer(tail);
  let W = (comp ? WGSL : FIXED) + (/owBack\w*\(|owLut/.test(tail) ? BACK : '') + EXT_WGSL;
  if (tail.includes('owFc = i.pos; owOff')) W = FRAG_WGSL + W;
  if (tail.includes('owHeld'))
    W = W.replace(
      'fn owAt(p: vec3f) -> vec3f { return p + owMove(p); }',
      'var<private> owHeld: bool;\nfn owAt(p: vec3f) -> vec3f { if (owHeld) { return p + owOff; } return p + owMove(p); }',
    );
  let M = 'fn motion(p: vec3f, pp: vec3f) -> vec2f { let o = owAt(p) - p; return owMotion0(p + o, pp + o); }';
  const fm =
    !comp && !tail.includes('owHeld') && /\b(makeOut|motion|owMotionB)\s*\(/.test(tail) ? fragMotion(tail) : null;
  if (fm) {
    tail = fm.replace('owMotionB(w, w, i.A.xyz)', 'owMotionF(w, w)');
    W = FRAG_WGSL + W;
    M = vertexMotion(tail)
      ? 'fn motion(p: vec3f, pp: vec3f) -> vec2f { if (owFc.w > 0.0) { return owMotionF(p, pp); } let o = owAt(p) - p; return owMotion0(p + o, pp + o); }'
      : 'fn motion(p: vec3f, pp: vec3f) -> vec2f { return owMotionF(p, pp); }';
  }
  return M0 + '\n' + M + '\n' + ownNames(WGSL, W, tail) + tail;
}
