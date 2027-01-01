import { TILES } from './tiles.js';
import { WGSL } from './shade.js';
import { HARBOUR_WGSL } from './harbour.js';
import { watchFine, shareDecks } from './harbour-decks.js';

export const knobs = [1, 1, 1, 0];

const UNPACK = /* wgsl */ `
struct J { src: vec4i, k: vec4f };
@group(0) @binding(0) var sheet: texture_2d<f32>;
@group(0) @binding(1) var sheet2: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> jobs: array<J>;
@group(0) @binding(3) var dst: texture_storage_2d_array<rgba8unorm, write>;
var<private> jb: J; var<private> sz: vec2i;
fn ch(p: vec2i, c: i32) -> f32 {
  var q = vec2i((p.x + sz.x * 4) % sz.x, p.y);
  if (jb.src.w == 1 || jb.src.w == 2) { q.y = clamp(q.y, 0, sz.y - 1); } else { q.y = (q.y + sz.y * 4) % sz.y; }
  return textureLoad(sheet, vec2i(q.x, q.y + jb.src[c]), 0).r;
}
fn slope(p: vec2i, c: i32) -> vec2f {
  let d = i32(jb.k.z);
  let gx = (ch(p + vec2i(d, 0), c) - ch(p - vec2i(d, 0), c)) + 0.5 * (ch(p + vec2i(d, d), c) + ch(p + vec2i(d, -d), c) - ch(p + vec2i(-d, d), c) - ch(p + vec2i(-d, -d), c));
  let gy = (ch(p + vec2i(0, d), c) - ch(p - vec2i(0, d), c)) + 0.5 * (ch(p + vec2i(d, d), c) + ch(p + vec2i(-d, d), c) - ch(p + vec2i(d, -d), c) - ch(p + vec2i(-d, -d), c));
  return clamp(-vec2f(gx, gy) * 0.5 * jb.k.xy, vec2f(-1.0), vec2f(1.0)) * 0.5 + 0.5;
}
fn cav(p: vec2i, c: i32, r: i32) -> f32 {
  let h = ch(p, c); var a = 0.0;
  for (var i = 0; i < 8; i++) {
    let an = f32(i) * 0.785398; let d = vec2f(cos(an), sin(an));
    a += max(max(ch(p + vec2i(round(d * f32(r))), c) - h, (ch(p + vec2i(round(d * f32(r * 3))), c) - h) * 0.6), 0.0);
  }
  return a / 8.0;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  sz = vec2i(textureDimensions(dst)); let p = vec2i(id.xy);
  if (p.x >= sz.x || p.y >= sz.y) { return; }
  jb = jobs[id.z];
  var o = vec4f(ch(p, 0), ch(p, 1), ch(p, 2), 1.0);
  switch jb.src.w {
    case 1: { o = vec4f(o.r, slope(p, 1), o.g); }
    case 2: {
      let w = textureLoad(sheet2, vec2i(p.x / 2, (p.y + jb.src.x) / 2), 0).r;
      var b = 0.0; for (var i = -3; i <= 3; i++) { b += ch(p + vec2i(i * 24, (i & 1) * 8 - 4), 0); }
      o = vec4f(w, saturate(cav(p, 1, 3) * jb.k.w), b / 7.0, 1.0);
    }
    case 3: { o = vec4f(o.r, slope(p, 1), o.b); }
    case 4: { o = vec4f(o.r, slope(p, 1), o.g); }
    case 5: { o = vec4f(slope(p, 2), saturate(cav(p, 2, 3) * jb.k.w), 1.0); }
    case 6: { o = vec4f(o.b, saturate(cav(p, 1, 4) * jb.k.w), 0.0, 1.0); }
    default: {}
  }
  textureStore(dst, p, i32(id.z), o);
}`;

const DECKMAP = /* wgsl */ `
@group(0) @binding(0) var<storage, read> D: array<vec4f>;
@group(0) @binding(1) var tiles: texture_2d_array<f32>;
@group(0) @binding(2) var smp: sampler;
@group(0) @binding(3) var dst: texture_storage_2d_array<rgba8unorm, write>;
const REC = 40u;
fn nz(q: vec2f) -> vec4f { return textureSampleLevel(tiles, smp, q, 1, 0.0); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let sz = vec2f(textureDimensions(dst));
  let b = id.z * REC;
  let A = D[b]; let B = D[b + 1u]; let C = D[b + 2u]; let E = D[b + 3u];
  let uv = (vec2f(id.xy) + 0.5) / sz;
  let len = abs(A.y - A.x); let u = uv.x * len; let z = (uv.y * 2.0 - 1.0) * A.z;
  let x = mix(A.x, A.y, uv.x);
  let off = vec2f(fract(A.w * 0.618), fract(A.w * 0.382));
  let q = vec2f(u, z);
  let n1 = nz(q / 9.0 + off); let n2 = nz(q.yx / 3.1 + off.yx);
  var hw = A.z; if (E.x > 0.0) { hw = mix(A.z * 0.3, A.z, saturate(u / E.x)); }
  let lf = uv.x * 16.0; let li = min(u32(lf), 15u);
  let low = mix(D[b + 4u + li / 4u][li % 4u], D[b + 4u + (li + 1u) / 4u][(li + 1u) % 4u], lf - f32(li));
  let wander = (nz(vec2f(u / 14.0, 0.3) + off).r - 0.5) * 0.5 * min(A.z, 1.5);
  let fan = smoothstep(len - 3.5, len - 0.5, u) * C.y;
  let ww = B.y * (1.0 + fan * 0.8);
  let dw = abs(z - (B.x + wander) * (1.0 - fan * 0.5)) + (n2.g - 0.5) * 0.35;
  var walk = 1.0 - smoothstep(ww * 0.3, ww * 1.25, dw);
  walk *= 1.0 - 0.5 * smoothstep(len - 1.2, len, u) * C.y;
  let edge = 1.0 - smoothstep(0.0, 0.5 + 0.3 * n1.b, hw - abs(z));
  let root = (1.0 - smoothstep(0.0, 2.5 + n1.r * 1.5, u)) * C.x;
  let headE = (1.0 - smoothstep(0.0, 0.5, len - u)) * C.y;
  var damp = 0.22 + (n1.g - 0.5) * 0.55 + (n2.b - 0.5) * 0.3 + edge * 0.35 + headE * 0.25 + root * 0.35 + low * 0.3;
  var rust = 0.0; var shade = 0.0;
  let nm = u32(C.z);
  for (var i = 0u; i < nm; i++) {
    let m = D[b + 9u + i];
    let d = vec2f(x - m.x, z - m.y); let r = m.z;
    let dist = length(d * select(vec2f(0.6, 1.0), vec2f(1.0, 0.6), C.w > 0.5)) / r + (n2.r - 0.5) * 0.5;
    let f = 1.0 - smoothstep(0.1, 1.3, dist);
    let rk = floor(m.w / 2.0) / 100.0; let ck = fract(m.w / 2.0) * 2.0;
    rust = max(rust, f * rk);
    shade = max(shade, (1.0 - smoothstep(0.2, 1.0, length(d) / r)) * ck);
    if (rk > 0.2) {
      let side = select(0.0, 1.0, sign(z - B.x) == sign(m.y - B.x));
      walk = max(walk, (1.0 - smoothstep(0.15, 0.6, abs(d.x) + (n2.b - 0.5) * 0.3)) * side * 0.6);
    }
  }
  walk *= 1.0 - shade;
  damp = saturate(damp - walk * 0.3 + shade * 0.3);
  textureStore(dst, vec2i(id.xy), i32(id.z), vec4f(walk, damp, rust, shade));
}`;

const job = (list) => {
  const buf = new ArrayBuffer(list.length * 32),
    I = new Int32Array(buf),
    F = new Float32Array(buf);
  list.forEach((j, i) => {
    I.set(j.slice(0, 4), i * 8);
    F.set(j.slice(4, 8), i * 8 + 4);
  });
  return new Uint8Array(buf);
};

export async function load(env) {
  const mine = env.objs.filter((b) => b.ctx && b.ctx.marine);
  if (!mine.length) return { none: true };
  const [pl, pw, tb, ts, unpack, deckmap] = await Promise.all([
    env.image('data/planks.webp'),
    env.image('data/planks-w.webp'),
    env.image('data/tiles.webp'),
    env.image('data/tiles-s.webp'),
    env.compute(UNPACK),
    env.compute(DECKMAP),
  ]);
  const tmp = [];
  const sheet = (img) => {
    const t = env.array({ width: img.width, height: img.height, data: [img], mips: false });
    tmp.push(t);
    img.close && img.close();
    return t;
  };
  const run = (src, src2, w, h, list) => {
    const t = env.array({ width: w, height: h, layers: list.length, storage: true });
    const b = env.buffer(job(list));
    tmp.push(b);
    env.dispatch(
      unpack,
      [src.createView(), src2.createView(), b, t.createView({ dimension: '2d-array', mipLevelCount: 1 })],
      Math.ceil(w / 8),
      Math.ceil(h / 8),
      list.length,
    );
    env.mips(t);
    return t;
  };
  const P = sheet(pl),
    PW = sheet(pw),
    TB = sheet(tb),
    TS = sheet(ts);
  const gx = (0.01 / ((2 * 3.2) / 2048)) * 1.3,
    gy = (0.01 / ((2 * 0.16) / 128)) * 1.3;
  const pj = [];
  for (let i = 0; i < 16; i++) pj.push([i * 128, 2048 + i * 128, 0, 1, gx, gy, 1, 0]);
  for (let i = 0; i < 16; i++) pj.push([i * 128, 2048 + i * 128, 0, 2, 0, 0, 1, 9]);
  const a = run(P, PW, 2048, 128, pj);
  const at = (n) => TILES.find((t) => t.name === n).at;
  const J = (n, s, mode = 0, k = 0, d = 1, c = 0) => {
    const r = at(n) * s;
    return [r, r + s, r + 2 * s, mode, k, k, d, c];
  };
  const b = run(TB, TB, 1024, 1024, [J('peel', 1024), J('scuff', 1024)]);
  const e = run(TS, TS, 512, 512, [
    J('run', 512),
    J('macro', 512),
    J('grow', 512),
    J('foul', 512),
    J('foul', 512, 5, 2.2, 1, 5),
    J('stone', 512, 4, 7, 1),
    J('stone', 512, 6, 0, 1, 8),
    J('cloth', 512, 3, 5, 1),
    J('end', 512, 3, 3, 1),
  ]);
  const data = [0, 0, 0, 0];
  const decks = [];
  for (const o of mine) {
    const M = o.ctx.marine;
    if (M.hull) data.push(M.hull.L, M.hull.B, M.hull.D, M.hull.up);
    const base = data.length / 4;
    if (M.recs) for (let i = 0; i < M.recs.length; i++) data.push(M.recs[i]);
    const sd = ((o.ctx.seed || 1) % 997) / 997;
    if (M.kind === 'jetty') {
      const L = decks.length / 160;
      decks.push(...deckRec(M));
      env.setObj(o.index, [M.harbour ? 1.25 : 1, base, L, sd, M.x0, 1 / (M.x1 - M.x0), 0.5 / M.hw, M.y]);
    } else if (M.kind === 'boat' && M.hull) {
      const H = M.hull,
        dl = Math.hypot(H.dir[0], H.dir[1]) || 1;
      env.setObj(o.index, [3, base, H.o[1], sd, H.o[0], H.o[2], H.dir[0] / dl, H.dir[1] / dl]);
    } else env.setObj(o.index, [2, base, 0, sd, 0, 0, 0, 0]);
  }
  let c;
  const nd = decks.length / 160;
  if (nd) {
    c = env.array({ width: 512, height: 128, layers: nd, storage: true });
    const db = env.buffer(new Float32Array(decks));
    tmp.push(db);
    const smp = env.dev.createSampler({
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      magFilter: 'linear',
      minFilter: 'linear',
    });
    env.dispatch(
      deckmap,
      [db, e.createView({ dimension: '2d-array' }), smp, c.createView({ dimension: '2d-array', mipLevelCount: 1 })],
      64,
      16,
      nd,
    );
    env.mips(c);
  } else c = { width: 4, height: 4, data: [new Uint8Array(64)], mips: false };
  env.dev.queue.onSubmittedWorkDone().then(() => tmp.forEach((t) => t.destroy()));
  for (const o of mine) o.ctx.marine.recs = null;
  const out = { a, b, c, e, data: new Float32Array(data) };
  if (env.ctx && env.objs.some((o) => o.ctx && o.ctx.harbourDeck)) {
    const got = watchFine(env.dev);
    out.attach = (ctx, api) => shareDecks(ctx, api, got);
  }
  return out;
}

function deckRec(M) {
  const r = new Array(160).fill(0),
    marks = M.marks.slice(0, 31);
  r.splice(
    0,
    16,
    M.x0,
    M.x1,
    M.hw,
    (M.seed % 1000) + 1,
    M.walk,
    M.walkW,
    M.age,
    M.lichen,
    M.root,
    M.head,
    marks.length,
    M.across ? 1 : 0,
    M.taper || 0,
    M.moor || 0,
    0,
    0,
  );
  for (let i = 0; i < 17; i++) r[16 + i] = M.low[i] || 0;
  marks.forEach((m, i) => r.splice(36 + i * 4, 4, m[0], m[1], m[2], Math.round(m[3] * 100) * 2 + Math.min(m[4], 0.99)));
  return r;
}

export const wgsl = (r) => (r.none ? '' : WGSL + HARBOUR_WGSL);
