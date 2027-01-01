//
import * as A from './api.js';
import { ATTR, oct, aoq, half2, resolveFinish, roleId, partExtras, zoneFlags } from './mesh_geom.js';
import {
  registry as REG,
  asInstance,
  resolveMaterial,
  boxOf,
  boxIn,
  cacheAt,
  withTag,
  familyOf,
  suitFamily,
} from './chars.js';
import * as WG from './chars_wgsl.js';
import * as SOFT from './chars_soft.js';
import * as HOOK from './chars_hook.js';
import { loadStageMaterials } from './chars_env.js';
import { planSoft } from './chars_carry.js';
import * as ENV from './chars_env.js';
export { constTables } from './chars_tables.js';

const { VREC, SREC, BREC, PREC, TILES, CONTACTS } = WG;
const list = (x) => (x == null || x === false ? [] : Array.isArray(x) ? x : [x]);
const cfgOf = (c) => ({
  ...(ENV.defaults || {}),
  ...REG.config,
  ...(c?.characters || {}),
  ...(globalThis.__cfg?.characters || {}),
});

//
/*                                                                */
export function declared(q, into) {
  for (const c of list(q.characters))
    into.push({
      c,
      shot: q.id,
      from: q.trimFrom || 0,
      dur: q.shot?.trim?.of || q.shot?.duration,
      frame: q.works?.frame?.matrix,
    });
  return into;
}
/*                                                                                                   */
export function prepared(q) {
  const E = REG.early?.splice(0);
  if (E?.length) {
    for (const I of E) I.shots = [q.id];
    q.characters = [...list(q.characters), ...E];
  }
  //
  if (q.characters) REG.hint = true;
  if (q.characters)
    q.characters = list(q.characters).map((c) => {
      if (c?.then || typeof c === 'function' || ['character', 'char', 'data'].some((k) => c?.[k]?.then)) return c;
      try {
        const I = asInstance(c);
        if (!('model' in I)) describe(I);
        return I;
      } catch {
        return c;
      }
    });
  return q;
}
export function layersLoaded(l) {
  REG.layers = l.map((L) => L.name);
  REG.suitOff = {};
  //
  const L = l.find((L) => L.name === 'suit' && L.extend && L.base);
  if (!L) return;
  const ext = L.extend;
  let mod;
  L.extend = async function (q, c) {
    const r = await ext.apply(this, arguments);
    try {
      mod ||= import(new URL('config.js', L.base).href).catch(() => null);
      const k = (await mod)?.settingsFor?.(c?.config, q);
      if (k) REG.suitOff[q.id] = { visor: k.visor <= 0, suit: k.fabric <= 0, shell: k.shell <= 0 };
    } catch {}
    return r;
  };
}
export function creating(q) {
  REG.creating = { id: q.id, from: q.trimFrom || 0 };
  (REG.trim ||= {})[q.id] = q.trimFrom || 0;
}
export function created(q, mv) {
  REG.creating = null;
  if (!mv?.characters) return mv;
  const r = { ...mv, charList: declared({ ...q, characters: mv.characters }, []) };
  REG.created?.push(r);
  return r;
}

//
//
//
const forced = (c) => {
  const v = cfgOf(c).resolve;
  return v === true || v === 'full' ? 2 : v === 'shadow' ? 1 : null;
};
export const resolveMode = () => (ENV.gate ? (REG.mode ?? (REG.hint || REG.pending.length ? 2 : 0)) : 2);
function guessMode(asm, config) {
  const f = forced(config);
  if (f) return f;
  const cfg = cfgOf(config),
    L = [...list(asm?.charList).map((e) => e.c), ...list(asm?.characters), ...REG.pending];
  if (L.some((c) => c?.adopted || !(cfg.off || config?.characters === false))) return 2;
  return cfg.deformerShadow && cfg.deformerShadow !== 'engine' ? 1 : 0;
}
/*                                                                                                   */
export async function charsMesh(p) {
  const m = await p;
  if (!m || m.charMode === undefined || m.charMode === resolveMode()) return m;
  return null;
}
export function layoutEntries() {
  const v = GPUShaderStage.COMPUTE;
  return [
    { binding: 40, visibility: v, texture: { viewDimension: '2d-array' } },
    { binding: 41, visibility: v, sampler: {} },
    { binding: 42, visibility: v, texture: { sampleType: 'depth', viewDimension: '2d-array' } },
    { binding: 43, visibility: v, sampler: { type: 'comparison' } },
    { binding: 44, visibility: v, buffer: { type: 'uniform' } },
  ];
}
const CALL = /(?:let|var) o(?:\s*:\s*MkOut)? = (\w+\(i, transpose\(turn\) \* Vo, x[^;]*\));/;
/*                                                                                                              */
const TURN = 'turn = mr_turn(nr, no); no = nr;',
  MAIN = '@compute @workgroup_size(8, 8) fn mr_resolve',
  XW = 'x.restToWorld = R3;';
export const known = (code) =>
  CALL.test(code) && [TURN, MAIN, XW, 'var turn = mat3x3f(1, 0, 0, 0, 1, 0, 0, 0, 1);'].every((s) => code.includes(s));
export function patchResolve(code, mat) {
  const mode = resolveMode();
  if (!mode) return null;
  if (!known(code)) {
    console.warn('characters: unknown material resolve; characters are drawn with engine materials');
    return null;
  }
  let hook = REG.shading || HOOK.wgsl || '';
  const named = Object.entries(REG.shaders || {});
  if (named.length) {
    const inner = (hook || WG.HOOK_DEFAULT).replace(/fn\s+ch_hook\s*\(/, 'fn ch_hook0(');
    hook =
      named.map((e) => e[1]).join('\n') +
      '\n' +
      inner +
      `\nfn ch_hook(o0: MkOut, i: MkIn, V: vec3f, x0: MkExtra, c: ChSurf) -> MkOut { var o = o0; var x = x0; x.extra = c.params;
` +
      named
        .map(
          ([k, src], j) =>
            `  if (c.shader == ${j + 1}u) { o.s = ${k}(o.s, i, V, x); ${new RegExp('fn\\s+' + k + '_emit\\s*\\(').test(src) ? `o.emit = ${k}_emit(o.s, i, V, x);` : ''} }`,
        )
        .join('\n') +
      '\n  return ch_hook0(o, i, V, x0, c); }';
  }
  const finish = /fn sf_finish\(/.test(mat);
  const at = code.search(CALL),
    tail = /var n = mr_n\(N3 \* \(turn \* mr_fin3\((\w+)\.s\.n,/.exec(code.slice(at));
  const post = (
    v,
  ) => `if (isCh) { ${v} = ch_shade(${v}, i, chV, x, chR, u32(i3.w), A.uv + d1 * bc.y + d2 * bc.z, mr_fin3(vec3f(d1 * bx.y + d2 * bx.z, 0), vec3f(0)).xy, mr_fin3(vec3f(d1 * by.y + d2 * by.z, 0), vec3f(0)).xy, ch_tan(va, vb, vc, bc)); }
  if (ch_u.n.x > 0u) { ${v}.selfShadow = max(mr_fin(${v}.selfShadow, 0.0), ch_shadow(pos, normalize(N3 * chN))); }`;
  const only = mode === 1;
  const post1 = (v) =>
    `if (ch_u.n.x > 0u) { ${v}.selfShadow = max(mr_fin(${v}.selfShadow, 0.0), ch_shadow(pos, normalize(N3 * chN))); }`;
  const head = only
    ? (_, call) => `var o: MkOut = ${call};`
    : (_, call) => `var o: MkOut; let chV = transpose(turn) * Vo;
  if (isCh) { i = ch_in(i, chR, va, vb, vc, bc); }
  if (!isCh || !ch_own(chR)) { o = ${call}; }`;
  //
  const put = only ? post1 : post;
  let out = code;
  if (tail) {
    const v = tail[1],
      k = at + tail.index;
    let mid = code.slice(at, k);
    if (v !== 'o') {
      const re = new RegExp(`let ${v}\\s*(?::\\s*MkOut\\s*)?=`);
      if (!re.test(mid)) mid = null;
      else mid = mid.replace(re, `var ${v} =`);
    }
    if (mid != null) out = code.slice(0, at) + mid.replace(CALL, head) + put(v) + '\n  ' + code.slice(k);
    else out = code.replace(CALL, (m, c) => head(m, c) + '\n  ' + put('o'));
  } else out = code.replace(CALL, (m, c) => head(m, c) + '\n  ' + put('o'));
  if (only)
    return out
      .replace(MAIN, () => WG.resolveCode('', false) + '\n' + MAIN)
      .replace('var turn = mat3x3f(1, 0, 0, 0, 1, 0, 0, 0, 1);', (m) => m + ' let chN = no;');
  return out
    .replace(MAIN, () => WG.resolveCode(hook, finish) + '\n' + MAIN)
    .replace(
      'var turn = mat3x3f(1, 0, 0, 0, 1, 0, 0, 0, 1);',
      (m) => m + ' let isCh = (i0.w & 2048u) != 0u; var chN = no; var chR = 0u; if (isCh) { chR = ch_row(va); }',
    )
    .replace(
      TURN,
      'if (isCh) { chN = no; turn = ch_turn(va, vb, vc, bc, nr, no); } else { turn = mr_turn(nr, no); } no = nr;',
    )
    .replace(XW, (m) => m + ' if (isCh) { x.toWorld = R3 * turn; x.wn = normalize(x.toWorld * no); }');
}

//
const isImg = (m) =>
  m &&
  (m.data ||
    m instanceof Uint8Array ||
    m instanceof Uint8ClampedArray ||
    typeof m === 'string' ||
    m instanceof URL ||
    (typeof ImageBitmap !== 'undefined' && m instanceof ImageBitmap) ||
    m.getContext ||
    m instanceof ArrayBuffer);
async function decode(m, w, h) {
  if (!m) return null;
  if (typeof m === 'function') m = await m();
  if (m.then) m = await m;
  //
  if (typeof m === 'string' || m instanceof URL) m = await A.loadBin(m);
  if (m instanceof ArrayBuffer) m = new Uint8Array(m);
  if (ArrayBuffer.isView(m) && !w && m.length) {
    const n = Math.round(Math.sqrt(m.length / 4));
    if (n * n * 4 === m.length) w = h = n;
  }
  if (
    ArrayBuffer.isView(m) &&
    m[0] === 0x89 &&
    m[1] === 0x50 &&
    m[2] === 0x4e &&
    m[3] === 0x47 &&
    ![1, 2, 3, 4].some((c) => m.length === w * (h || w) * c)
  )
    throw new Error('characters: maps must be raw texels, in memory or in a .bin file');
  if (ArrayBuffer.isView(m)) m = { data: m, width: w, height: h };
  if (m.data) {
    let d = m.data;
    const W = m.width || w,
      H = m.height || h || W,
      n = W * H;
    if (!W) throw new Error('characters: a raw texture needs width and height');
    if (d instanceof Float32Array) d = Uint8Array.from(d, (v) => Math.max(0, Math.min(255, Math.round(v * 255))));
    const ch = Math.round(d.length / n);
    if (ch !== 4) {
      const o = new Uint8Array(n * 4);
      for (let i = 0; i < n; i++) {
        o[i * 4] = d[i * ch];
        o[i * 4 + 1] = d[i * ch + (ch > 2 ? 1 : 0)];
        o[i * 4 + 2] = d[i * ch + (ch > 2 ? 2 : 0)];
        o[i * 4 + 3] = 255;
      }
      d = o;
    }
    return { data: new Uint8Array(d.buffer, d.byteOffset, n * 4), w: W, h: H };
  }
  //
  const W = m.width,
    H = m.height;
  let g = m.getContext ? m.getContext('2d') : null;
  if (!g) {
    g = new OffscreenCanvas(W, H).getContext('2d');
    g.drawImage(m, 0, 0);
  }
  const d = g.getImageData(0, 0, W, H).data;
  return { data: new Uint8Array(d.buffer, d.byteOffset, W * H * 4), w: W, h: H };
}
async function decodeSet(s) {
  if (!s) return null;
  if (s.then) s = await s;
  if (isImg(s)) s = { albedo: s };
  const w = s.width || s.size,
    h = s.height || s.size || w,
    g = (...k) => {
      for (const q of k) if (s[q]) return decode(s[q], w, h);
      return null;
    };
  const [albedo, normal, orm, emissive, detail] = await Promise.all([
    g('albedo', 'color', 'baseColor', 'diffuse', 'map'),
    g('normal', 'normals'),
    g('orm', 'arm', 'mra'),
    g('emissive', 'emit', 'emission'),
    g('detail'),
  ]);
  return { albedo, normal, orm, emissive, detail };
}

function buildMaps(device, layers, want) {
  const TU = GPUTextureUsage;
  let size = want || Math.max(4, ...layers.map((l) => Math.max(l.img.w, l.img.h)));
  size = Math.min(4096, 2 ** Math.ceil(Math.log2(Math.max(4, size))));
  const levels = Math.log2(size) + 1,
    count = Math.max(1, layers.length);
  const tex = device.createTexture({
    label: 'character maps',
    size: [size, size, count],
    format: 'rgba8unorm',
    mipLevelCount: levels,
    usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT | TU.COPY_DST,
  });
  if (layers.length) {
    const mod = device.createShaderModule({ code: WG.MIP, label: 'character mips' });
    const pipe = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: mod, entryPoint: 'vs' },
      fragment: { module: mod, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] },
    });
    const smp = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
    });
    const tmp = [],
      enc = device.createCommandEncoder(),
      L = pipe.getBindGroupLayout(0);
    const view = (l, m) =>
      tex.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, baseMipLevel: m, mipLevelCount: 1 });
    const blit = (src, dst, srgb, taps, px) => {
      const u = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      tmp.push(u);
      device.queue.writeBuffer(u, 0, new Float32Array([srgb ? 1 : 0, taps, px, px]));
      const p = enc.beginRenderPass({ colorAttachments: [{ view: dst, loadOp: 'clear', storeOp: 'store' }] });
      p.setPipeline(pipe);
      p.setBindGroup(
        0,
        device.createBindGroup({
          layout: L,
          entries: [
            { binding: 0, resource: src },
            { binding: 1, resource: smp },
            { binding: 2, resource: { buffer: u } },
          ],
        }),
      );
      p.draw(3);
      p.end();
    };
    layers.forEach(({ img, srgb }, l) => {
      if (img.data && img.w === size && img.h === size)
        device.queue.writeTexture({ texture: tex, origin: [0, 0, l] }, img.data, { bytesPerRow: size * 4 }, [
          size,
          size,
        ]);
      else {
        const t = device.createTexture({
          size: [img.w, img.h],
          format: 'rgba8unorm',
          usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT | TU.COPY_DST,
        });
        tmp.push(t);
        device.queue.writeTexture({ texture: t }, img.data, { bytesPerRow: img.w * 4 }, [img.w, img.h]);
        blit(t.createView(), view(l, 0), srgb, Math.min(4, Math.max(1, Math.ceil(img.w / size))), 1 / size);
      }
      for (let m = 1; m < levels; m++) blit(view(l, m - 1), view(l, m), srgb, 2, 1 / (size >> m));
    });
    device.queue.submit([enc.finish()]);
    device.queue.onSubmittedWorkDone().then(() => tmp.forEach((t) => t.destroy()));
  }
  return tex;
}

//
function packStatic(C) {
  const n = C.n,
    K = C.K;
  //
  const cnt = new Uint32Array(n + 1),
    eps = 1e-7;
  const live = (s, i) =>
    Math.abs(s.d[i * 3]) + Math.abs(s.d[i * 3 + 1]) + Math.abs(s.d[i * 3 + 2]) > eps ||
    (s.dn && Math.abs(s.dn[i * 3]) + Math.abs(s.dn[i * 3 + 1]) + Math.abs(s.dn[i * 3 + 2]) > eps);
  for (const s of C.shapes) for (let i = 0; i < n; i++) if (live(s, i)) cnt[i + 1]++;
  for (let i = 0; i < n; i++) cnt[i + 1] += cnt[i];
  const sBase = n * VREC,
    aBase = sBase + cnt[n] * SREC,
    buf = new ArrayBuffer((aBase + C.adj.length) * 4),
    U = new Uint32Array(buf),
    F = new Float32Array(buf);
  const fill = cnt.slice(0, n);
  C.shapes.forEach((s, k) => {
    for (let i = 0; i < n; i++)
      if (live(s, i)) {
        const o = sBase + fill[i]++ * SREC;
        U[o] = k;
        for (let q = 0; q < 3; q++) {
          F[o + 1 + q] = s.d[i * 3 + q];
          if (s.dn) F[o + 4 + q] = s.dn[i * 3 + q];
        }
      }
  });
  U.set(C.adj, aBase);
  const ord = Array.from({ length: K }, (_, i) => i);
  for (let i = 0; i < n; i++) {
    const o = i * VREC,
      p = C.parts[C.owner[i]],
      g = C.group[i];
    F[o] = C.P[i * 3];
    F[o + 1] = C.P[i * 3 + 1];
    F[o + 2] = C.P[i * 3 + 2];
    U[o + 3] = oct(C.N[i * 3], C.N[i * 3 + 1], C.N[i * 3 + 2]);
    U[o + 5] = p.mode;
    ord.sort((a, b) => C.W[i * K + b] - C.W[i * K + a]);
    for (let q = 0; q < K; q++) {
      const j = C.J[i * K + ord[q]],
        w = Math.round(C.W[i * K + ord[q]] * 65535),
        b = o + 6 + (q >> 2) * 4 + ((q >> 1) & 1),
        sh = (q & 1) * 16;
      U[b] |= j << sh;
      U[b + 2] |= w << sh;
    }
    U[o + 14] = sBase + cnt[i] * SREC;
    U[o + 15] = cnt[i + 1] - cnt[i];
    U[o + 16] = aBase + C.gStart[g] * 2;
    U[o + 17] = C.gStart[g + 1] - C.gStart[g];
    F[o + 18] = p.dq;
    F[o + 19] = +p.soft;
    if (C.softPress) {
      const Q = C.softPress;
      U[o + 4] = Q.of[i];
      U[o + 23] = oct(Q.dirs[i * 3], Q.dirs[i * 3 + 1], Q.dirs[i * 3 + 2]);
      F[o + 19] = Q.amt[i];
    }
    const has = C.GN[g * 3] || C.GN[g * 3 + 1] || C.GN[g * 3 + 2];
    if (has) for (let q = 0; q < 3; q++) F[o + 20 + q] = C.N[i * 3 + q] - C.GN[g * 3 + q];
  }
  return U;
}
function packCache(C) {
  const K = C.cache,
    n = C.n,
    out = new Uint32Array(K.frames * n * 2);
  let mx = 1e-6;
  const src = (i) => (C.from ? C.from[i] : i);
  for (let f = 0; f < K.frames; f++)
    for (let i = 0; i < n; i++)
      for (let q = 0; q < 3; q++) mx = Math.max(mx, Math.abs(K.data[(f * C.n0 + src(i)) * 3 + q] - C.P[i * 3 + q]));
  const e = (v) => Math.round((v / mx) * 32767) & 0xffff;
  for (let f = 0; f < K.frames; f++)
    for (let i = 0; i < n; i++) {
      const s = (f * C.n0 + src(i)) * 3,
        o = (f * n + i) * 2;
      out[o] = (e(K.data[s] - C.P[i * 3]) | (e(K.data[s + 1] - C.P[i * 3 + 1]) << 16)) >>> 0;
      out[o + 1] = e(K.data[s + 2] - C.P[i * 3 + 2]);
    }
  return { out, scale: mx };
}

//
function putBones(D, base, S, nb, pre) {
  const M = new Float32Array(16);
  for (let b = 0; b < nb; b++) {
    let m = S.subarray(b * 16, b * 16 + 16);
    if (pre) m = A.m4mul(pre, m, M);
    const o = (base + b) * BREC * 4;
    for (let r = 0; r < 3; r++) {
      D[o + r * 4] = m[r];
      D[o + r * 4 + 1] = m[4 + r];
      D[o + r * 4 + 2] = m[8 + r];
      D[o + r * 4 + 3] = m[12 + r];
    }
    const sx = Math.hypot(m[0], m[1], m[2]) || 1,
      sy = Math.hypot(m[4], m[5], m[6]) || 1,
      sz = Math.hypot(m[8], m[9], m[10]) || 1;
    const q = A.qbasis(
      [m[0] / sx, m[1] / sx, m[2] / sx],
      [m[4] / sy, m[5] / sy, m[6] / sy],
      [m[8] / sz, m[9] / sz, m[10] / sz],
    );
    const tx = m[12],
      ty = m[13],
      tz = m[14];
    D[o + 12] = q[0];
    D[o + 13] = q[1];
    D[o + 14] = q[2];
    D[o + 15] = q[3];
    D[o + 16] = 0.5 * (tx * q[3] + ty * q[2] - tz * q[1]);
    D[o + 17] = 0.5 * (-tx * q[2] + ty * q[3] + tz * q[0]);
    D[o + 18] = 0.5 * (tx * q[1] - ty * q[0] + tz * q[3]);
    D[o + 19] = -0.5 * (tx * q[0] + ty * q[1] + tz * q[2]);
    D[o + 20] = (sx + sy + sz) / 3;
  }
}

//
let stageMat = null;
async function loadStage() {
  if (stageMat === null) stageMat = await Promise.resolve(loadStageMaterials()).catch(() => false);
  return stageMat;
}

async function gather({ asm, movers, film, config, S }) {
  const found = [
    ...list(asm.charList),
    ...list(asm.characters).map((c) => ({ c })),
    ...movers.flatMap((mv) => mv.charList || list(mv.characters).map((c) => ({ c }))),
    ...REG.pending.splice(0).map((c) => ({ c, shot: c.shots?.[0], from: c.shift || 0 })),
  ];
  const cfg = cfgOf(config);
  if (!found.length) return null;
  if (cfg.off || config.characters === false) {
    const kept = found.filter((f) => f.c?.adopted);
    if (!kept.length) return null;
    found.length = 0;
    found.push(...kept);
  }
  await loadStage();
  const items = [];
  for (const f of found) {
    let c = await f.c;
    if (typeof c === 'function') c = await c();
    if (!c.__inst) {
      const k = ['character', 'char', 'data'].find((k) => c[k]);
      if (k && c[k]?.then) c = { ...c, [k]: await c[k] };
    }
    const I = asInstance(c),
      on = new Set(I.shots || (f.shot != null ? [f.shot] : film.shots.map((s) => s.id)));
    const sh = film.shots.find((s) => on.has(s.id));
    if (!sh) continue;
    if (!I.o.duration && !I.staged) I.duration = f.dur || sh.duration + (f.from || 0);
    let host = null;
    const F = I.o.frame ? I.o.frame.matrix || I.o.frame : I.o.world ? null : I.frame || f.frame;
    if (!I.host && I.o.parent != null) {
      const id = I.o.parent;
      host = (fr) => (S.visibleAt(id, fr) ? S.poseAt(id, fr, I.o.joint) : null);
    } else if (F && F.length === 16 && Array.from(F).some((v, i) => Math.abs(v - (i % 5 ? 0 : 1)) > 1e-9))
      host = () => F;
    items.push({ I, C: I.ch, on, from: f.from || 0, host, who: items.length + 1 });
  }
  if (!items.length) return null;
  const state = (it, fr) => {
    if (!it.on.has(fr.shot.id)) return null;
    const st = it.I.at(fr.local + it.from, fr);
    if (!st || !it.host) return st;
    const h = it.host(fr);
    if (!h) return null;
    if (st.hm === h) return st.hs;
    st.hm = h;
    return (st.hs = { ...st, m: A.m4mul(h, st.m), local: st.m });
  };
  //
  const sets = new Map(),
    dets = new Map(),
    layers = [];
  const setOf = async (s) => {
    if (!s) return null;
    if (!sets.has(s))
      sets.set(
        s,
        decodeSet(s).then((d) => {
          if (!d) return null;
          const r = {};
          for (const k in d)
            if (d[k]) {
              r[k] = layers.length;
              layers.push({ img: d[k], srgb: k === 'albedo' || k === 'emissive' });
            }
          return r;
        }),
      );
    return sets.get(s);
  };
  const models = new Map();
  for (const it of items) {
    const o = it.I.o,
      C = it.C,
      one = (x) =>
        x && (isImg(x) || ['albedo', 'normal', 'orm', 'color', 'baseColor'].some((k) => isImg(x[k]) || x[k]?.data));
    const all = one(o.maps) ? o.maps : one(C.maps) ? C.maps : null,
      maps = { ...(one(C.maps) ? {} : C.maps), ...(o.maps && !one(o.maps) ? o.maps : {}) };
    const keys = Object.keys(maps);
    const whole = wholeOf(o, C);
    it.whole = whole;
    it.mats = await Promise.all(
      C.parts.map(async (p) => {
        const { m, ov, tag } = partLook(o, p, whole);
        const ref = m.maps ?? m.map,
          given = ov ?? p.src.material ?? p.src.mat;
        let s = null;
        if (typeof ref === 'string') {
          s = maps[ref] || (/[./]/.test(ref) ? ref : null);
          if (!s) console.warn(`characters: ${C.name} has no maps named ${ref}`);
        } else if (ref) s = ref;
        else if (ref === undefined && !m.engine)
          s =
            all ||
            maps[p.name] ||
            (keys.length === 1 && (given == null || (typeof given === 'object' && given.color == null))
              ? maps[keys[0]]
              : null);
        const L = await setOf(s);
        const dref =
          typeof m.detail === 'string' && maps[m.detail]
            ? maps[m.detail].detail || maps[m.detail].normal || maps[m.detail]
            : m.detail;
        const det = dref ? await setOf(dets.get(dref) || dets.set(dref, { detail: dref }).get(dref)) : null;
        let sent = tag ? calmTag(fillTag(tag, m, !!(p.uv && L?.albedo !== undefined)), C, p, cfg, whole) : tag,
          t2 = tag;
        const E = EARLY.get(it.I)?.parts[p.index]; //
        if (E) {
          sent = E.fxSurface;
          if (sent !== it.I._looks[p.index].sent) t2 = sent;
        }
        return { m, L: L || {}, det: det?.detail, tag: t2, sent };
      }),
    );
    it.tags = it.mats.map((q) => q.sent);
    it.eng = it.mats.map(({ m }, i) =>
      m.engine != null ? { ...enginePart(m.engine), id: i, name: C.parts[i].name } : null,
    );
    it.model = () => {
      const key =
        o.materials || o.material || o.fxSurface !== undefined || o.tags || o.maps || EARLY.has(it.I) ? it : C;
      if (!models.has(key)) {
        let md = null;
        try {
          const scale = it.mats.map((q, i) => uvScaleOf(C, q, i, true));
          md = proxyModel(
            C,
            it.mats.map(({ m, sent }, i) => ({
              ...(it.eng[i] || standIn(m)),
              ...(sent !== undefined ? { fxSurface: sent } : {}),
              id: i,
              name: C.parts[i].name,
            })),
            whole,
            scale,
          );
          md.name += models.size ? '-' + models.size : '';
        } catch (e) {
          console.warn('characters: engine materials skipped: ' + e.message);
        }
        models.set(key, md);
      }
      return models.get(key);
    };
  }
  return { items, layers, cfg, state, config };
}

//
const wholeOf = (o, C) => o.fxSurface ?? C.src.fxSurface ?? C.src.meta?.fxSurface ?? C.model?.meta?.fxSurface;
function partLook(o, p, whole) {
  const ov = o.materials?.[p.name] ?? o.materials?.['*'] ?? o.material,
    own = o.tags?.[p.name] ?? p.src.fxSurface ?? whole;
  const m =
    ov !== undefined
      ? withTag(resolveMaterial(ov), own)
      : o.fxSurface !== undefined || o.tags
        ? withTag(resolveMaterial(p.spec), own)
        : p.mat;
  const mt = m.fxSurface ?? (m.engine && typeof m.engine === 'object' ? m.engine.fxSurface : undefined);
  return {
    m,
    ov,
    tag:
      o.tags?.[p.name] ??
      (ov !== undefined ? (mt ?? own) : (p.src.fxSurface ?? (p.spec?.auto ? undefined : mt) ?? whole)),
  };
}
const EARLY = new WeakMap();
function describe(I) {
  const looks = () =>
    (I._looks ||= I.ch.parts.map((p) => {
      const l = partLook(I.o, p, wholeOf(I.o, I.ch));
      return {
        ...l,
        L: {},
        sent: l.tag ? calmTag(fillTag(l.tag, l.m, false), I.ch, p, cfgOf(), wholeOf(I.o, I.ch)) : l.tag,
      };
    }));
  Object.defineProperty(I, 'tags', {
    configurable: true,
    get: () =>
      looks()
        .map((l, i) => ({ name: I.ch.parts[i].name, fxSurface: l.sent }))
        .filter((l) => l.fxSurface),
  });
  Object.defineProperty(I, 'model', {
    configurable: true,
    get: () => {
      if (!EARLY.has(I)) {
        const C = I.ch,
          L = looks();
        EARLY.set(
          I,
          proxyModel(
            C,
            L.map(({ m, sent }, i) => ({
              ...(m.engine != null ? enginePart(m.engine) : standIn(m)),
              ...(sent !== undefined ? { fxSurface: sent } : {}),
              id: i,
              name: C.parts[i].name,
            })),
            wholeOf(I.o, C),
            L.map((q, i) => uvScaleOf(C, q, i, true)),
          ),
        );
      }
      return EARLY.get(I);
    },
  });
}
const hasLayer = (n) => !!REG.layers?.some((l) => l === n || l === 'star-' + n || l === 'star' + n);
const kitOn = (config, n) => {
  const v = globalThis.__cfg?.config?.['fx_' + n] ?? config?.['fx_' + n];
  return v !== false && v !== 0 && v !== 'off';
};
const starKit = (config, n) => !!globalThis.__star?.[n] || (hasLayer(n) && kitOn(config, n));

//
function calmTag(t, C, p, cfg, whole) {
  if (!C.folds || whole?.folds != null || suitFamily(t) !== 'suit' || cfg.suitFolds === false) return t;
  const o = typeof t === 'string' ? { family: t } : t;
  if (o.folds != null || /webbing|strap|rubber/.test(o.kind || '') || !C.folds.parts.includes(p.name)) return t;
  return { ...o, folds: cfg.suitFolds ?? 0.2 };
}

//
function fillTag(t, m, mapped) {
  const f = suitFamily(t);
  if (!f || m.engine != null) return t;
  const o = typeof t === 'string' ? { family: t } : t,
    g = m.given || {},
    add = {};
  const col = g.color ?? g.albedo ?? g.baseColor;
  if (f !== 'visor') {
    if (o.color == null && col != null && !(mapped && !m.named && rgb(col).every((v) => v > 0.95)))
      add.color = rgb(col);
    if (f === 'suit' && o.kind == null) {
      const k = { stretch: 'stretch', webbing: 'webbing', rubber: 'rubber', flex: 'stretch', strap: 'webbing' }[
        g.kind || m.named
      ];
      if (k) add.kind = k;
    }
    if (f === 'shell' && o.metal == null && (g.metal ?? (g.kind === 'metal' ? 1 : 0)) > 0.5) add.metal = g.metal ?? 1;
  }
  return Object.keys(add).length ? { ...o, ...add } : t;
}

/* 
                                                                                                                
                                                                                                                   
 */
export function hostChars(moverMods, { asm, film, config }) {
  REG.gathered = null;
  REG.created = [];
  REG.mode = guessMode(asm, config);
  moverMods.push({
    ctx: {},
    order: 1e6,
    create: async (x) => {
      const G = (REG.gathered = { g: await gather({ asm, movers: REG.created.splice(0), film, config, S: x.scene }) });
      const g = G.g;
      if (!g) return null;
      for (const it of g.items) {
        const id = it.I.adopted?.eid ?? it.I.adopted;
        if (typeof id !== 'string') continue;
        const H = x.scene.get(id);
        if (H) {
          it.hid = id;
          it.kept = true;
          H.castShadow = false;
          H.spec.character = true;
        }
      }
      const want = g.cfg.host ?? ['suit', 'steel', 'tiles', 'near'].some((n) => starKit(config, n)),
        each = (it) => !it.kept && (want || (g.cfg.host === undefined && it.tags.some(suitFamily)));
      if (!g.items.some(each)) return null;
      const models = {},
        instances = [],
        live = [];
      for (const it of g.items) {
        const md = each(it) && it.model();
        if (!md) continue;
        let id = String(it.I.id);
        if (x.scene.get(id) || live.some((q) => q.hid === id)) id = `${[...it.on][0]}:${id}`;
        while (x.scene.get(id) || live.some((q) => q.hid === id)) id += '+';
        const si = film.shots.findIndex((s) => it.on.has(s.id)),
          s = film.shots[si];
        let m0 = null;
        for (const u of [0, 0.5, 0.25, 0.75, 0.99]) {
          try {
            m0 = g.state(it, { t: s.start + u * s.duration, shot: s, shotIndex: si, local: u * s.duration })?.m;
          } catch {
            m0 = null;
          }
          if (m0) break;
        }
        it.hid = id;
        models[md.name] = md;
        live.push(it);
        instances.push({
          id,
          model: md.name,
          matrix: Array.from(m0 || A.m4id()),
          moving: true,
          lod: 0,
          shots: [...it.on],
          castShadow: false,
          adopted: s.id,
          character: true,
          lights: false,
        });
      }
      if (!live.length) return null;
      return {
        models,
        instances,
        drives: live.map((it) => it.hid),
        update(f, out) {
          for (const it of live) {
            if (!it.on.has(f.shot.id)) continue;
            const st = g.state(it, f);
            if (st) out.setMatrix(it.hid, null, st.m);
            else out.hide(it.hid);
          }
        },
      };
    },
  });
}

/*                                                                                                       */
export async function collectChars({ W, asm, film, shots, config, device }) {
  const G = REG.gathered;
  REG.gathered = null;
  REG.created = null;
  const g = G ? G.g : await gather({ asm, movers: W.movers, film, config, S: W.S });
  REG.soft = null;
  let soft = null;
  if (config?.characters !== false && globalThis.__cfg?.characters !== false)
    try {
      soft = planSoft({ W, film, cfg: g?.cfg || cfgOf(config), device });
    } catch (e) {
      console.warn('characters: ' + e.message);
    }
  REG.soft = soft;
  REG.mode = forced(config) ?? (g ? 2 : soft && film.shots.some((s) => soft.fine(s.id)) ? 1 : 0);
  REG.hint = false;
  if (!g) {
    if (globalThis.__chars) globalThis.__chars = W.S.characters = [];
    return soft
      ? makeSet({
          items: [],
          layers: [],
          cfg: cfgOf(config),
          device,
          W,
          film,
          shots,
          state: () => null,
          config,
          soft,
          bare: true,
        })
      : null;
  }
  return makeSet({
    items: g.items,
    layers: g.layers,
    cfg: g.cfg,
    device,
    W,
    film,
    shots,
    state: g.state,
    config,
    soft,
  });
}
/*                                                           */
export const softHandle = (d, make) => (REG.soft ? REG.soft.handle(d, make) : null);

function rgb(c, d) {
  if (c == null) return d;
  if (typeof c === 'number') return [c, c, c];
  if (typeof c === 'string') {
    let h = c.replace('#', '');
    if (h.length === 3) h = [...h].map((x) => x + x).join('');
    const n = parseInt(h, 16);
    return [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
      v /= 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
  }
  return [+c[0], +c[1], +c[2]];
}
function enginePart(spec) {
  let p = spec;
  if (
    stageMat &&
    (typeof spec !== 'object' ||
      spec.base != null ||
      (typeof spec.finish === 'string' && !A.FINISH_NAMES.includes(spec.finish)) ||
      (spec.color != null && spec.tint == null && spec.finish == null))
  ) {
    try {
      p = stageMat.material(spec);
    } catch (e) {
      console.warn('characters: ' + e.message);
      p = typeof spec === 'object' ? spec : {};
    }
  } else if (typeof spec !== 'object') p = { finish: spec };
  return p;
}

//
function standIn(m) {
  const c = rgb(m.color, [0.6, 0.6, 0.6]),
    metal = (m.metal ?? 0) > 0.5,
    em = m.emit ?? m.emissive ?? m.glow;
  const fin = metal
    ? c[0] > c[2] * 1.8
      ? 8
      : 9
    : m.weave || (m.rough ?? 0.6) > 0.65
      ? 4
      : Math.max(...c) < 0.1
        ? 3
        : 0;
  const mean = A.FINISH_MEAN[fin];
  return {
    finish: A.FINISH_NAMES[fin],
    finishId: fin,
    tint: c.map((v, k) => Math.min(6, Math.max(0.02, v / mean[k]))),
    emit: rgb(em, [0, 0, 0]),
    age: 0.1,
    contact: 0,
    ...(m.user ? { user: m.user } : {}),
    ...(m.extra ? { extra: m.extra } : {}),
    ...(m.raw || {}),
  };
}
//
function uvMetres(C) {
  if (C.uvm) return C.uvm;
  const a3 = new Float64Array(C.parts.length),
    a2 = new Float64Array(C.parts.length),
    mx = new Float64Array(C.parts.length);
  if (C.UV)
    for (let t = 0; t < C.tPart.length; t++) {
      const p = C.tPart[t],
        i = C.I[t * 3],
        j = C.I[t * 3 + 1],
        k = C.I[t * 3 + 2],
        P = C.P,
        U = C.UV;
      const ux = P[j * 3] - P[i * 3],
        uy = P[j * 3 + 1] - P[i * 3 + 1],
        uz = P[j * 3 + 2] - P[i * 3 + 2],
        vx = P[k * 3] - P[i * 3],
        vy = P[k * 3 + 1] - P[i * 3 + 1],
        vz = P[k * 3 + 2] - P[i * 3 + 2];
      a3[p] += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      a2[p] += Math.abs(
        (U[j * 2] - U[i * 2]) * (U[k * 2 + 1] - U[i * 2 + 1]) - (U[k * 2] - U[i * 2]) * (U[j * 2 + 1] - U[i * 2 + 1]),
      );
      mx[p] = Math.max(mx[p], Math.abs(U[i * 2]), Math.abs(U[i * 2 + 1]));
    }
  return (C.uvm = Array.from(a3, (v, p) => (a2[p] > 1e-12 && v > 0 ? Math.sqrt(v / a2[p]) : 1)));
}
//
function uvScaleOf(C, { m, L, tag }, i, eng) {
  const um = C.src.uvMetres ?? m.uvMetres,
    mapped = Object.keys(L).length > 0;
  return eng && (um === false || (um === undefined && (mapped || (m.engine == null && !!tag)))) ? uvMetres(C)[i] : 1;
}
function proxyModel(C, parts, whole, scale) {
  const np = parts.length,
    cnt = new Uint32Array(np + 1);
  for (let t = 0; t < C.tPart.length; t++) cnt[C.tPart[t] + 1] += 3;
  for (let i = 0; i < np; i++) cnt[i + 1] += cnt[i];
  const fill = cnt.slice(0, np),
    idx = new Uint32Array(C.tPart.length * 3);
  for (let t = 0; t < C.tPart.length; t++) {
    const o = fill[C.tPart[t]];
    fill[C.tPart[t]] += 3;
    idx[o] = C.I[t * 3];
    idx[o + 1] = C.I[t * 3 + 1];
    idx[o + 2] = C.I[t * 3 + 2];
  }
  const bb = parts.map(() => ({ min: [1e30, 1e30, 1e30], max: [-1e30, -1e30, -1e30] }));
  for (let i = 0; i < C.n; i++) {
    const b = bb[C.owner[i]];
    for (let k = 0; k < 3; k++) {
      const v = C.P[i * 3 + k];
      if (v < b.min[k]) b.min[k] = v;
      if (v > b.max[k]) b.max[k] = v;
    }
  }
  const { soft, ...meta0 } = C.model?.meta || C.src.meta || {},
    meta = { ...meta0, character: true };
  if (whole !== undefined) meta.fxSurface = whole;
  let uvs;
  if (C.UV) {
    uvs = C.UV.slice();
    if (scale)
      for (let i = 0; i < C.n; i++) {
        const k = scale[C.owner[i]];
        uvs[i * 2] *= k;
        uvs[i * 2 + 1] *= k;
      }
  }
  return A.normalizeModel({
    name: 'char-' + C.name,
    meta,
    doubleSided: !!C.doubleSided,
    bounds: { min: [...C.bounds.min], max: [...C.bounds.max] },
    mesh: {
      positions: C.P,
      normals: C.N,
      uvs,
      ao: C.AO || undefined,
      edges: C.MK || undefined,
      indices: idx,
      partIds: Uint32Array.from(C.owner),
    },
    parts: parts.map((p, i) => {
      const { engine, material, mat, fromModel, uv, start, count, group, given, ...q } = p;
      if (typeof q.emit === 'number') q.emit = [q.emit, q.emit, q.emit];
      if (typeof q.color === 'string' || typeof q.color === 'number') q.color = rgb(q.color);
      if (q.tint != null) q.tint = rgb(q.tint);
      return {
        ...q,
        flags: (q.flags ?? 8) | (C.parts[i].uv ? 0 : 1),
        group: 'root',
        id: i,
        start: cnt[i],
        count: cnt[i + 1] - cnt[i],
        bounds: bb[i].min[0] <= bb[i].max[0] ? bb[i] : C.bounds,
      };
    }),
  });
}

const worldBoxOf = (P) => {
  const min = [0, 1, 2].map((k) => Math.min(...P.map((p) => p[k]))),
    max = [0, 1, 2].map((k) => Math.max(...P.map((p) => p[k])));
  return { min, max, center: A.mix(min, max, 0.5), radius: A.len(A.sub(max, min)) / 2 };
};

//
function bodyOf(C) {
  if (C.plain) return bodyOf(C.plain);
  if (C.body) return C.body;
  const nb = C.bones.length,
    dom = new Int32Array(C.n),
    acc = () => ({ n: 0, s: [0, 0, 0], lo: [1e30, 1e30, 1e30], hi: [-1e30, -1e30, -1e30], w: new Map() });
  const B = Array.from({ length: nb }, acc),
    Pp = C.parts.map(acc);
  const add = (a, i, k) => {
    a.n++;
    a.w.set(k, (a.w.get(k) || 0) + 1);
    for (let j = 0; j < 3; j++) {
      const v = C.P[i * 3 + j];
      a.s[j] += v;
      if (v < a.lo[j]) a.lo[j] = v;
      if (v > a.hi[j]) a.hi[j] = v;
    }
  };
  const top = (a) => {
    let best = 0,
      w = -1;
    for (const [k, v] of a.w)
      if (v > w) {
        w = v;
        best = k;
      }
    return best;
  };
  for (let i = 0; i < C.n; i++) {
    let b = 0,
      w = -1;
    for (let q = 0; q < C.K; q++)
      if (C.W[i * C.K + q] > w) {
        w = C.W[i * C.K + q];
        b = C.J[i * C.K + q];
      }
    dom[i] = b;
    add(B[b], i, C.owner[i]);
    add(Pp[C.owner[i]], i, b);
  }
  const mid = (a) => a.s.map((v) => v / a.n);
  const caps = [];
  B.forEach((a, b) => {
    if (a.n < 8) return;
    const e = A.sub(a.hi, a.lo),
      k = e.indexOf(Math.max(...e)),
      c = A.mix(a.lo, a.hi, 0.5),
      r = Math.max(0.005, ((e[0] + e[1] + e[2] - e[k]) / 4) * 0.9),
      d = [0, 0, 0];
    d[k] = Math.max(0, e[k] / 2 - r);
    caps.push({ bone: b, a: A.sub(c, d), b: A.add(c, d), r, part: top(a), size: e[0] * e[1] * e[2] });
  });
  caps.sort((x, y) => y.size - x.size);
  return (C.body = {
    caps,
    bones: B.map((a, b) => (a.n ? { b, c: mid(a) } : null)),
    parts: Pp.map((a) => (a.n ? { b: top(a), c: A.mix(a.lo, a.hi, 0.5) } : null)),
  });
}
const corners = (b, m) =>
  Array.from({ length: 8 }, (_, i) =>
    A.m4p(
      m,
      [0, 1, 2].map((k) => b[(i >> k) & 1 ? 'max' : 'min'][k]),
    ),
  );

function makeSet({ items, layers, cfg, device, W, film, shots, state, config, soft, bare }) {
  const BU = GPUBufferUsage,
    Q = device.queue,
    owned = [];
  const keep = (x) => (owned.push(x), x);
  const buffer = (label, size, usage, data) => {
    const b = keep(
      device.createBuffer({
        label: 'chars ' + label,
        size: Math.max(256, Math.ceil(size / 16) * 16),
        usage: usage | BU.COPY_DST,
      }),
    );
    if (data) Q.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength);
    return b;
  };
  const fine = (cfg.shadow ?? 'fine') === 'fine';
  for (const it of items) {
    const s = it.I.o.shadow ?? (it.I.o.castShadow === false ? false : (cfg.shadow ?? 'fine'));
    it.shadow = s === true ? 'fine' : s;
  }
  //
  const sweep = (si, only) => {
    const s = film.shots[si],
      out = [];
    for (const it of items) {
      if (!it.on.has(s.id) || (only && !only(it))) continue;
      for (let k = 0; k <= 12; k++) {
        const st = state(it, W.fAt(s.start + s.duration * (0.002 + (0.996 * k) / 12), si));
        if (st) out.push(corners(boxIn(it.C, st, st.m), A.m4id()));
      }
    }
    return out;
  };
  const engineCast = (it) => it.shadow === 'engine';
  // lighting/stagelight.js widens its mover window over these
  W.S.charSweep = (si) => sweep(si, engineCast);
  for (const si of shots) {
    if (si.shot.stageLight?.auto && !si.shot.stageLight.keepMoving) continue;
    if (si.shot.moverShadow && !si.shot.stageLight) continue;
    const B = sweep(si.index, engineCast).flat();
    if (!B.length) continue;
    const lo = [0, 1, 2].map((k) => Math.min(...B.map((p) => p[k]))),
      hi = [0, 1, 2].map((k) => Math.max(...B.map((p) => p[k])));
    const c = A.mix(lo, hi, 0.5),
      r = A.len(A.sub(hi, lo)) / 2 + 0.2,
      others = W.instances.some((I) => I.moving && !I.still && I.castShadow) || W.deformers.length;
    if (!others) si.moverShadow = { center: c, half: Math.max(1, r) };
    else {
      const m = si.moverShadow,
        d = A.len(A.sub(m.center, c));
      if (d + r > m.half) {
        const R = (d + r + m.half) / 2;
        si.moverShadow = { center: A.mix(m.center, c, (R - m.half) / (d || 1)), half: R };
      }
    }
  }
  let perShot = 0;
  for (const s of film.shots)
    perShot = Math.max(
      perShot,
      items.filter((it) => it.on.has(s.id) && it.shadow === 'fine').length + (soft ? soft.fine(s.id) : 0),
    );
  const tiles = Math.min(TILES, perShot),
    SH = cfg.shadowSize || (tiles > 4 ? 1024 : 2048);
  //
  if (perShot > TILES)
    for (const s of film.shots)
      items
        .filter((it) => it.on.has(s.id) && it.shadow === 'fine')
        .slice(TILES)
        .forEach((it) => (it.shadow = 'engine'));
  let gpu = null,
    scene = null,
    pending = false,
    cur = [],
    sun = [0, 1, 0],
    table = null,
    hooked = null,
    settled;
  const fineUsed = new Map();
  for (const s of film.shots) fineUsed.set(s.id, items.filter((it) => it.on.has(s.id) && it.shadow === 'fine').length);
  soft?.bind({
    canFine: (X) => {
      if (!tiles || set.patched === false || [...X.on].some((id) => (fineUsed.get(id) || 0) >= tiles)) return false;
      for (const id of X.on) fineUsed.set(id, (fineUsed.get(id) || 0) + 1);
      return true;
    },
    caster: (R) => {
      (R.view ||= { shadow: 'fine', h: R.h, I: { o: R.r }, a: { m: R.M } }).a.box = R.box;
      cur.push(R.view);
    },
  });
  const statics = new Map(),
    proxies = new Map();
  let row0 = 0;
  for (const it of items) {
    it.row = row0;
    row0 += it.C.parts.length;
    it.H = it.hid != null ? W.instances.find((I) => I.id === it.hid && I.spec?.character) || null : null;
    if (it.H) it.H.charHost = it.C.plain ? Object.create(it, { C: { value: it.C.plain } }) : it;
    /*                                           */ it.inst =
      it.I.o.inst ?? (it.H ? it.H.index + 1 : W.instances.length + it.who);
  }
  //
  const anyTag = items.some((it) => it.tags.some(Boolean));
  const viaEngine = (t, si) => {
    if (cfg.fxSurface) return cfg.fxSurface === 'engine';
    const star = globalThis.__star || {},
      suit = star.suit,
      f = familyOf(t);
    if (suitFamily(t)) {
      if (!starKit(config, 'suit') || suit?.engine === false) return false;
      if (si == null) return true;
      if (REG.suitOff?.[film.shots[si]?.id]?.[suitFamily(t)]) return false;
      try {
        if (typeof suit?.engine === 'function' && !suit.engine(si, film.shots[si]?.id)) return false;
      } catch {}
      return true;
    }
    if (f === 'steel' || f === 'tiles') return starKit(config, f);
    if (star[f]) return true;
    if (typeof suit?.owns === 'function' && suit.engine !== false) {
      try {
        return !!suit.owns(t);
      } catch {}
    }
    return false;
  };
  function init() {
    if (gpu) return gpu;
    const mod = device.createShaderModule({ code: WG.SKIN, label: 'character skinning' });
    const ro = (b) => ({ binding: b, visibility: 4, buffer: { type: 'read-only-storage' } }),
      rw = (b) => ({ binding: b, visibility: 4, buffer: { type: 'storage' } });
    const L = device.createBindGroupLayout({
      entries: [{ binding: 0, visibility: 4, buffer: {} }, ro(1), ro(2), rw(3), rw(4), rw(5), ro(6)],
    });
    const pl = device.createPipelineLayout({ bindGroupLayouts: [L] });
    const skin = device.createComputePipeline({
      label: 'ck_skin',
      layout: pl,
      compute: { module: mod, entryPoint: 'ck_skin' },
    });
    const norm = device.createComputePipeline({
      label: 'ck_normals',
      layout: pl,
      compute: { module: mod, entryPoint: 'ck_normals' },
    });
    const cm = device.createShaderModule({ code: WG.CAST, label: 'character shadows' });
    const CL = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: 1, buffer: { hasDynamicOffset: true } },
        { binding: 1, visibility: 1, buffer: { type: 'read-only-storage' } },
      ],
    });
    const cast = device.createRenderPipeline({
      label: 'ck_cast',
      layout: device.createPipelineLayout({ bindGroupLayouts: [CL] }),
      vertex: { module: cm, entryPoint: 'ck_cast' },
      primitive: { cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
    });
    const maps = keep(buildMaps(device, layers, cfg.mapSize));
    const shT = keep(
      device.createTexture({
        label: 'character shadows',
        size: tiles ? [SH, SH, tiles] : [4, 4, 1],
        format: 'depth32float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      }),
    );
    const U = new ArrayBuffer(32 + TILES * 64);
    gpu = {
      L,
      skin,
      norm,
      CL,
      cast,
      maps,
      shT,
      U,
      Uf: new Float32Array(U),
      Uu: new Uint32Array(U),
      ub: buffer('shadow info', U.byteLength, BU.UNIFORM),
      cb: buffer('cast', 256 * TILES, BU.UNIFORM),
      cf: new Float32Array(64 * TILES),
      none: buffer('none', 256, BU.STORAGE),
      tv: Array.from({ length: tiles }, (_, i) =>
        shT.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }),
      ),
    };
    gpu.bind = [
      { binding: 40, resource: maps.createView({ dimension: '2d-array' }) },
      {
        binding: 41,
        resource: device.createSampler({
          magFilter: 'linear',
          minFilter: 'linear',
          mipmapFilter: 'linear',
          addressModeU: 'repeat',
          addressModeV: 'repeat',
          maxAnisotropy: 8,
        }),
      },
      { binding: 42, resource: shT.createView({ dimension: '2d-array' }) },
      {
        binding: 43,
        resource: device.createSampler({ magFilter: 'linear', minFilter: 'linear', compare: 'less-equal' }),
      },
      { binding: 44, resource: { buffer: gpu.ub } },
    ];
    return gpu;
  }
  const set = {
    items,
    any: true,
    casts: items.some(engineCast),
    /*                                                                     */
    attach(mesh, materials) {
      init();
      for (const it of items) {
        const C = it.C,
          n = C.n,
          o = it.I.o,
          { tags, eng } = it;
        //
        //
        let asset = null;
        if (it.H) asset = Object.values(it.H.assets || {})[0]?.a || null;
        if (asset && it.kept && asset.g.outParts.length !== C.parts.length) asset = null;
        if (!asset && (eng.some(Boolean) || tags.some((t) => t) || it.mats.some((q) => q.m.raw))) {
          try {
            const model = it.model();
            if (model) {
              asset = proxies.get(model);
              if (!asset) {
                asset = mesh.addModel(model, { doubleSided: !!C.doubleSided });
                proxies.set(model, asset);
              }
            }
          } catch (e) {
            console.warn('characters: engine materials skipped: ' + e.message);
            asset = null;
          }
        }
        if (asset) {
          asset.ch = null;
          asset.charProxy = C.name;
        }
        it.asset = asset;
        it.mats.forEach((q, i) => {
          q.eng = !!eng[i] || (!!asset && !!tags[i] && q.m.engine !== false && viaEngine(tags[i], null));
        });
        const parts = it.mats.map(({ m }, i) => {
          const id = `${it.I.id}/${C.parts[i].name}`;
          if (asset?.g.outParts[i]) return { ...asset.g.outParts[i], id, zones: [], groupIndex: 0, deform: true };
          const p = eng[i] || {
            finish: 'mli-cloth',
            emit: m.emit ?? m.emissive ?? m.glow,
            user: m.user,
            extra: m.extra,
          };
          const flags = zoneFlags(p.flags ?? 8, p.zone) | (C.parts[i].uv ? 0 : 1),
            em = rgb(p.emit, [0, 0, 0]);
          return {
            ...partExtras(p, flags),
            local: i,
            groupIndex: 0,
            id,
            name: C.parts[i].name,
            finishId: resolveFinish(materials, p.finish, p.finishId),
            flags,
            roleId: roleId(p.role),
            tint: p.tint ? rgb(p.tint) : [1, 1, 1],
            emit: em.map((v) => v / Math.PI),
            age: p.age ?? 0.3,
            contact: p.contact ?? 0,
            seed: p.seed ?? (i * 0.618034 + 0.31) % 1,
            zones: [],
            deform: true,
          };
        });
        const ab = new ArrayBuffer(n * ATTR * 4),
          af = new Float32Array(ab),
          au = new Uint32Array(ab);
        for (let i = 0; i < n; i++) {
          const k = i * ATTR;
          if (C.UV) {
            af[k] = C.UV[i * 2];
            af[k + 1] = C.UV[i * 2 + 1];
          }
          af[k + 2] = C.MK ? C.MK[i] : 100;
          au[k + 3] = au[k + 7] = oct(C.N[i * 3], C.N[i * 3 + 1], C.N[i * 3 + 2]);
          au[k + 5] = half2(1, 1);
          au[k + 6] = aoq(C.AO ? C.AO[i] : 1, 0);
        }
        it.h = mesh.addDeformer({
          id: it.I.id,
          charHandle: {
            id: it.I.id,
            kind: 'mesh',
            cap: n,
            ring: 1,
            nV: n,
            idx: C.I,
            af,
            au,
            dynamic: false,
            desc: { id: it.I.id },
            indexCount: C.I.length,
            doubleSided: o.doubleSided ?? C.doubleSided,
            castShadow: engineCast(it),
            pos: C.P,
            prev: null,
            anchor: [0, 0, 0],
            sphere: [0, 0, 0, 0],
            visible: false,
            dirty: false,
            idirty: false,
            uvReady: true,
            react: o.react || 0,
            part: parts[0],
            charParts: parts,
            ch: it,
            soft: {
              rest: C.P,
              M: A.m4id(),
              look: {
                kind: 33,
                mover: it.H ? it.inst : 0,
                inst: it.inst,
                seed: o.seed ?? (it.kept && it.H ? it.H.seed : (it.who * 0.618034) % 1),
                tint: o.tint ? rgb(o.tint) : null,
                emit: 1,
                kelvin: 0,
              },
            },
          },
        });
      }
      mesh.setChars(set);
      if (mesh.setChars && !set.patched)
        for (const it of items)
          if (it.shadow === 'fine') {
            it.shadow = 'engine';
            it.h.castShadow = true;
          }
    },
    /*                                       */
    rows() {
      return items.reduce((s, it) => s + it.C.parts.length, 0) * PREC;
    },
    fill(T, base) {
      let r = base * 4;
      const { f, u } = T,
        sh = Object.keys(REG.shaders || {});
      for (const it of items)
        it.mats.forEach((q, i) => {
          const { m, L, det, eng } = q,
            routed = eng && m.engine == null;
          const p = it.C.parts[i],
            has = (k) => p.uv && L[k] !== undefined,
            mapped = Object.keys(L).length > 0;
          const dl = p.uv ? (det ?? L.detail) : undefined,
            weave = m.weave ? +m.weave : 0;
          const fl =
            (eng ? 1 : 0) |
            (has('albedo') ? 2 : 0) |
            (has('normal') ? 4 : 0) |
            (has('orm') ? 8 : 0) |
            (has('emissive') ? 16 : 0) |
            (dl !== undefined ? 32 : 0) |
            (weave && dl === undefined && !routed ? 64 : 0) |
            (routed && !m.mapRough ? 128 : 0) |
            (m.finishHook ? 256 : 0) |
            (m.normalFlipY ? 512 : 0);
          const c = rgb(m.color, has('albedo') || eng ? [1, 1, 1] : [0.6, 0.6, 0.6]);
          f.set([c[0], c[1], c[2], m.rough ?? (has('orm') ? 1 : 0.6)], r);
          f.set([m.metal ?? (has('orm') ? 1 : 0), m.sheen ?? 0, m.coat ?? m.clearcoat ?? 0, m.coatRough ?? 0.1], r + 4);
          f.set([m.f0 ?? 0.04, m.normalStrength ?? m.normalScale ?? 1, m.aniso ?? 0, m.aoStrength ?? 1], r + 8);
          u.set(
            [
              fl,
              L.albedo ?? 0,
              L.normal ?? 0,
              L.orm ?? 0,
              L.emissive ?? 0,
              m.tag ?? 0,
              dl ?? 0,
              m.shader ? sh.indexOf(m.shader) + 1 : 0,
            ],
            r + 12,
          );
          const us = m.uvScale ?? m.repeat ?? 1;
          f.set(
            [
              us.length ? us[0] : us,
              us.length ? us[1] : us,
              dl !== undefined ? (m.detailScale ?? 8) : (m.weavePitch ?? 0.0015),
              dl !== undefined ? (m.detailStrength ?? 0.5) : weave,
            ],
            r + 20,
          );
          const pr = m.params || [];
          f.set([pr[0] || 0, pr[1] || 0, pr[2] || 0, pr[3] || 0], r + 24);
          f[r + 28] = uvScaleOf(it.C, q, i, eng);
          r += PREC * 4;
        });
      table = base;
    },
    /*                                                  */
    commit(sc, stride) {
      scene = sc;
      const G = init();
      for (const it of items) {
        const C = it.C,
          h = it.h,
          e = h.v0 - sc.defBase;
        const tg = new Float32Array(C.n * 4);
        if (C.TG) tg.set(C.TG);
        for (let i = 0; i < C.n; i++) tg[i * 4 + 3] = (it.row + C.owner[i] + 1) * (tg[i * 4 + 3] < 0 ? -1 : 1);
        Q.writeBuffer(sc.prev, (e + 3 * stride) * 16, tg);
        let S = statics.get(C);
        if (!S) {
          const d = packStatic(C);
          S = { b: buffer('mesh', d.byteLength, BU.STORAGE, d) };
          if (C.cache) {
            const k = packCache(C);
            S.k = buffer('cache', k.out.byteLength, BU.STORAGE, k.out);
            S.ks = k.scale;
          }
          statics.set(C, S);
        }
        const nb = C.bones.length,
          ns = C.shapes.length,
          wOff = nb * 2 * BREC,
          cOff = wOff + Math.ceil((ns * 2) / 4);
        it.lay = { nb, ns, wOff, cOff };
        it.D ||= new Float32Array((cOff + CONTACTS * 6 + SOFT.pressRoom(C)) * 4);
        it.db ||= buffer('pose', it.D.byteLength, BU.STORAGE);
        it.pb ||= new ArrayBuffer(128);
        it.ub ||= buffer('params', 128, BU.UNIFORM);
        it.S = S;
        it.e = e;
        it.stride = stride;
        it.last = null;
        const bind = (k) =>
          device.createBindGroup({
            layout: G.L,
            entries: [it.ub, S.b, it.db, sc.bs[0], sc.bs[1], sc.prev, k].map((b, binding) => ({
              binding,
              resource: { buffer: b },
            })),
          });
        it.bind = bind;
        it.bg = bind(S.k || G.none);
        it.given = null;
      }
      hookSuit();
      settled?.();
      soft?.commit(sc);
      G.cg = device.createBindGroup({
        layout: G.CL,
        entries: [
          { binding: 0, resource: { buffer: G.cb, size: 64 } },
          { binding: 1, resource: { buffer: sc.bs[0] } },
        ],
      });
    },
    bind: () => init().bind,
    /*                                         */
    pose(st, pst) {
      cur = [];
      sun = shots[st.f.shotIndex]?.sunDir || sun;
      if (anyTag || !hooked) route(st.f.shotIndex);
      for (const it of items) {
        const h = it.h;
        if (!h) continue;
        const a = state(it, st.f);
        h.visible = !!a;
        if (!a) continue;
        let b = pst === st ? a : state(it, pst.f) || a;
        if (b !== a && Math.hypot(a.m[12] - b.m[12], a.m[13] - b.m[13], a.m[14] - b.m[14]) > 20) b = a;
        const box = (a.box ||= boxOf(it.C, a)),
          m = a.m,
          c = A.m4p(m, A.mix(box.min, box.max, 0.5));
        const s = Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10]));
        h.sphere = [c[0], c[1], c[2], (A.len(A.sub(box.max, box.min)) / 2) * s + 0.02];
        h.soft.M = m;
        h.soft.look.emit = a.emit;
        it.a = a;
        it.b = b;
        cur.push(it);
        if (!it.last || it.last[0] !== a || it.last[1] !== b) {
          it.todo = true;
          pending = true;
        }
      }
    },
    hide() {
      for (const it of items) if (it.h) it.h.visible = false;
      cur = [];
    },
    /*                                                         */
    flush(enc) {
      if (soft && scene) soft.flush(enc);
      if (!pending || !scene) return;
      pending = false;
      const todo = cur.filter((it) => it.todo);
      if (!todo.length) return;
      for (const it of todo) {
        upload(it);
        it.todo = false;
        it.last = [it.a, it.b];
      }
      const p = enc.beginComputePass({ label: 'characters' });
      p.setPipeline(gpu.skin);
      for (const it of todo) {
        p.setBindGroup(0, it.given && it.a.P ? it.given.bg : it.bg);
        /*lodc*/ if (it.C.n) /*/lodc*/ p.dispatchWorkgroups(Math.ceil(it.C.n / 64));
      }
      p.setPipeline(gpu.norm);
      for (const it of todo) {
        p.setBindGroup(0, it.given && it.a.P ? it.given.bg : it.bg);
        /*lodc*/ if (it.C.n) /*/lodc*/ p.dispatchWorkgroups(Math.ceil(it.C.n / 64));
      }
      p.end();
    },
    /*                                                               */
    frame(enc, cam) {
      set.flush(enc);
      if (!gpu) return;
      const { Uf, Uu, cf } = gpu;
      let k = 0;
      const L = A.norm(sun),
        f = A.mul(L, -1),
        r = A.norm(A.cross(f, Math.abs(f[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0])),
        u = A.cross(r, f);
      const range = cfg.reach || 400;
      for (const it of cur) {
        if (it.shadow !== 'fine' || k >= tiles) continue;
        const LM = [r[0], u[0], f[0], 0, r[1], u[1], f[1], 0, r[2], u[2], f[2], 0, 0, 0, 0, 1];
        const lb = it.C ? boxIn(it.C, it.a, A.m4mul(LM, it.a.m)) : boxIn(null, { box: it.a.box }, A.m4mul(LM, it.a.m));
        const x0 = lb.min[0],
          x1 = lb.max[0],
          y0 = lb.min[1],
          y1 = lb.max[1];
        let z0 = lb.min[2];
        //
        const half = Math.ceil(((Math.max(x1 - x0, y1 - y0) / 2) * 1.04) / 0.1) * 0.1 + 0.02,
          tx = (2 * half) / SH;
        const cx = Math.round((x0 + x1) / 2 / tx) * tx,
          cy = Math.round((y0 + y1) / 2 / tx) * tx;
        z0 -= 0.05;
        //
        const V = new Float32Array(16);
        for (let i = 0; i < 3; i++) {
          V[i * 4] = r[i] / half;
          V[i * 4 + 1] = u[i] / half;
          V[i * 4 + 2] = f[i] / range;
        }
        V[12] = -cx / half;
        V[13] = -cy / half;
        V[14] = -z0 / range;
        V[15] = 1;
        cf.set(A.m4mul(V, it.a.m), k * 64);
        const o = 8 + k * 16,
          ox = A.dot(r, cam) - cx,
          oy = A.dot(u, cam) - cy,
          oz = A.dot(f, cam) - z0;
        Uf.set(
          [
            r[0] / half / 2,
            r[1] / half / 2,
            r[2] / half / 2,
            0.5 + ox / half / 2,
            -u[0] / half / 2,
            -u[1] / half / 2,
            -u[2] / half / 2,
            0.5 - oy / half / 2,
            f[0] / range,
            f[1] / range,
            f[2] / range,
            oz / range,
            tx,
            range,
            k,
            it.I.o.shadowStrength ?? 1,
          ],
          o,
        );
        it.tile = k++;
      }
      Uu[0] = k;
      Uf.set([L[0], L[1], L[2], SH], 4);
      Q.writeBuffer(gpu.ub, 0, gpu.U);
      if (!k) return;
      Q.writeBuffer(gpu.cb, 0, cf);
      for (const it of cur) {
        if (it.shadow !== 'fine' || it.tile === undefined) continue;
        const p = enc.beginRenderPass({
          label: 'character shadow',
          colorAttachments: [],
          depthStencilAttachment: {
            view: gpu.tv[it.tile],
            depthLoadOp: 'clear',
            depthClearValue: 1,
            depthStoreOp: 'store',
          },
        });
        p.setPipeline(gpu.cast);
        p.setBindGroup(0, gpu.cg, [it.tile * 256]);
        p.setIndexBuffer(scene.bs[2], 'uint32');
        p.drawIndexed(it.h.indexCount, 1, it.h.i0);
        p.end();
        it.tile = undefined;
      }
    },
    stats: () => ({
      characters: items.length,
      shown: cur.length,
      triangles: cur.reduce((s, it) => s + (it.C ? it.C.I.length : it.h.indexCount) / 3, 0),
      maps: layers.length,
      shadowTiles: tiles,
      shadowSize: SH,
    }),
    dispose() {
      soft?.dispose();
      if (REG.soft === soft) REG.soft = null;
      owned.forEach((x) => x.destroy());
      owned.length = 0;
      gpu = null;
    },
  };
  //
  const gid = (it, i) => (!it.h ? 0 : (it.asset ? it.asset.p0 : it.h.p0) + i + 1);
  const shotOf = (s) =>
    typeof s === 'number'
      ? s
      : (s?.shotIndex ??
        (typeof s?.index === 'number' ? s.index : film.shots.findIndex((q) => q.id === (s?.id ?? s?.shot?.id ?? s))));
  const frameOf = (s, t) => {
    if (s && typeof s === 'object' && s.local != null && s.shot) return s;
    const si = shotOf(s),
      sh = film.shots[si];
    return sh ? W.fAt(sh.start + (t || 0), si) : null;
  };
  const stAt = (it, s, t) => {
    const fr = frameOf(s, t);
    return fr ? state(it, fr) : null;
  };
  const worldBox = (it, q) => {
    if (q.wbm !== q.m) {
      q.wbm = q.m;
      q.wbox = boxIn(it.C, q, q.m);
    }
    const { min, max } = q.wbox;
    return { min, max, center: A.mix(min, max, 0.5), radius: A.len(A.sub(max, min)) / 2 };
  };
  const carry = (q, b, p) => A.m4p(q.m, q.S && b >= 0 ? A.m4p(q.S.subarray(b * 16, b * 16 + 16), p) : p);
  const boneM = (it, q, name) => {
    const b = typeof name === 'number' ? name : (it.C.bIndex.get(name) ?? -1);
    if (!q || b < 0) return null;
    const T = A.m4(it.C.bones[b].at);
    return A.m4mul(q.m, q.S ? A.m4mul(q.S.subarray(b * 16, b * 16 + 16), T) : T);
  };
  function posed(it, q) {
    const C = it.C,
      n = C.n,
      o = new Float32Array(n * 3);
    let P = q.P,
      off = 0;
    if (!P && C.cache) {
      P = C.cache.data;
      off = cacheAt(C.cache, q.t)[0] * C.n0 * 3;
    }
    const m = q.m;
    for (let i = 0; i < n; i++) {
      let x = 0,
        y = 0,
        z = 0;
      if (P) {
        const j = off + (C.from ? C.from[i] : i) * 3;
        x = P[j];
        y = P[j + 1];
        z = P[j + 2];
      } else {
        const a = C.P[i * 3],
          b = C.P[i * 3 + 1],
          c = C.P[i * 3 + 2];
        for (let k = 0; k < C.K; k++) {
          const w = C.W[i * C.K + k];
          if (!w) continue;
          const S = q.S,
            e = C.J[i * C.K + k] * 16;
          x += w * (S[e] * a + S[e + 4] * b + S[e + 8] * c + S[e + 12]);
          y += w * (S[e + 1] * a + S[e + 5] * b + S[e + 9] * c + S[e + 13]);
          z += w * (S[e + 2] * a + S[e + 6] * b + S[e + 10] * c + S[e + 14]);
        }
      }
      o[i * 3] = m[0] * x + m[4] * y + m[8] * z + m[12];
      o[i * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      o[i * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    }
    return o;
  }
  const lookOf = (it, i) => {
    const e = it.eng[i],
      m = it.mats[i].m;
    if (!e) return { color: rgb(m.color, [0.6, 0.6, 0.6]), metal: m.metal ?? 0, rough: m.rough ?? 0.6 };
    const F = A.FINISH_MEAN[(e.finishId ?? A.finishIndex(e.finish ?? 1)) & 15],
      t = e.tint ? rgb(e.tint) : [1, 1, 1];
    return { color: [0, 1, 2].map((k) => Math.min(1, F[k] * t[k])), metal: F[4], rough: F[3] };
  };
  const api = items.map((it) => {
    const C = it.C,
      B = bodyOf(C),
      head = C.bones.findIndex((b) => /head|helmet/i.test(b.name));
    const vis = it.mats.findIndex((q) => suitFamily(q.tag) === 'visor' || q.m.tag === 1);
    const hp =
      head >= 0 && B.bones[head]
        ? B.bones[head]
        : vis >= 0 && B.parts[vis]
          ? B.parts[vis]
          : head >= 0
            ? { b: head, c: C.bones[head].at }
            : null;
    const headOf = (q) => (!q ? null : hp ? carry(q, hp.b, hp.c) : worldBox(it, q).center);
    return {
      id: it.hid ?? it.I.id,
      name: C.name,
      inst: it.inst,
      instance: it.H,
      shots: [...it.on],
      bones: C.bones.map((b) => b.name),
      get model() {
        return it.model();
      },
      get asset() {
        return it.asset || null;
      },
      parts: C.parts.map((p, i) => ({
        name: p.name,
        index: i,
        get part() {
          return gid(it, i);
        },
        fxSurface: it.tags[i],
        get engine() {
          return !!it.mats[i].eng;
        },
        ...lookOf(it, i),
      })),
      in: (s) => it.on.has(film.shots[shotOf(s)]?.id),
      /*                                                                                 */
      now: () => ({
        visible: !!it.h?.visible,
        matrix: it.h?.soft.M,
        sphere: it.h?.sphere,
        head: it.h?.visible ? headOf(it.a) : null,
      }),
      matrixAt: (s, t) => stAt(it, s, t)?.m || null,
      boundsAt: (s, t) => {
        const q = stAt(it, s, t);
        return q && worldBox(it, q);
      },
      headAt: (s, t) => headOf(stAt(it, s, t)),
      boneAt: (s, t, name) => boneM(it, stAt(it, s, t), name ?? Math.max(0, head)),
      jointsAt: (s, t) => {
        const q = stAt(it, s, t);
        return q && Object.fromEntries(C.bones.map((b, i) => [b.name, carry(q, i, b.at)]));
      },
      /*                                                                             */
      capsulesAt: (s, t, max = 12) => {
        const q = stAt(it, s, t);
        if (!q) return null;
        if (!q.S || !B.caps.length) {
          const w = worldBox(it, q),
            e = A.sub(w.max, w.min),
            k = e.indexOf(Math.max(...e)),
            r = (e[0] + e[1] + e[2] - e[k]) / 4,
            d = [0, 0, 0];
          d[k] = Math.max(0, e[k] / 2 - r);
          return [{ a: A.sub(w.center, d), b: A.add(w.center, d), r, bone: C.bones[0].name, ...lookOf(it, 0) }];
        }
        const sc = Math.hypot(q.m[0], q.m[1], q.m[2]) || 1;
        return B.caps
          .slice(0, max)
          .map((c) => ({
            a: carry(q, c.bone, c.a),
            b: carry(q, c.bone, c.b),
            r: c.r * sc,
            bone: C.bones[c.bone].name,
            ...lookOf(it, c.part),
          }));
      },
      /*                                                                                */
      surfaceAt: (s, t) => {
        const q = stAt(it, s, t);
        return q && { positions: posed(it, q), indices: C.I };
      },
    };
  });
  api.ready = new Promise((r) => {
    settled = r;
  });
  api.byInst = (n) => api.find((c) => c.inst === n) || null;
  if (!bare) globalThis.__chars = W.S.characters = api;
  //
  if (items.some((it) => it.H)) {
    const S = W.S,
      byId = new Map(),
      fr = (t) => (typeof t === 'number' ? W.fAt(t) : t?.local != null && t.shot ? t : W.fAt(t.t ?? 0, t.shotIndex));
    items.forEach((it, k) => {
      if (!it.H) return;
      const did = it.hid + ':char';
      byId.set(it.hid, k);
      byId.set(did, k);
      const e = {
        id: did,
        kind: 'part',
        host: it.hid,
        soft: null,
        parts: it.C.parts.map((p) => p.name),
        shots: [...it.on],
        count: it.C.n,
        character: true,
      };
      let b;
      Object.defineProperty(e, 'bounds', {
        enumerable: true,
        get() {
          if (b === undefined) {
            const P = sweep(
              film.shots.findIndex((s) => it.on.has(s.id)),
              (q) => q === it,
            ).flat();
            b = P.length ? worldBoxOf(P) : null;
          }
          return b;
        },
      });
      (S.deformers ||= []).push(e);
    });
    const b0 = S.boundsAt,
      s0 = S.surfaceAt;
    S.boundsAt = (id, t) => (byId.has(id) ? api[byId.get(id)].boundsAt(fr(t)) : b0 ? b0.call(S, id, t) : null);
    S.surfaceAt = (id, t) => (byId.has(id) ? api[byId.get(id)].surfaceAt(fr(t)) : s0 ? s0.call(S, id, t) : null);
  }
  function hookSuit() {
    const suit = globalThis.__star?.suit;
    if (bare || !suit || hooked === suit || !scene) return;
    hooked = suit;
    const safe = (fn) => {
      try {
        fn();
      } catch (e) {
        console.warn('characters: suit hook failed: ' + e.message);
      }
    };
    items.forEach((it, k) => {
      const c = api[k];
      for (const p of c.parts)
        if (
          p.fxSurface &&
          suit.claim &&
          (suit.engine === false || suit.claimAll) &&
          (suitFamily(p.fxSurface) || suit.claimAll)
        )
          safe(() => suit.claim({ inst: c.inst, part: p.part }, p.fxSurface));
      if (suit.track)
        for (const id of c.shots) {
          const si = film.shots.findIndex((q) => q.id === id);
          if (si >= 0) safe(() => suit.track(si, c.id, (t) => c.headAt(si, t), c));
        }
    });
    safe(() => suit.characters?.(api));
  }
  //
  function route(si) {
    hookSuit();
    let dirty = false;
    for (const it of items) {
      if (!it.asset || !it.on.has(film.shots[si]?.id)) continue;
      it.mats.forEach((q, i) => {
        if (it.eng[i] || !q.tag || q.m.engine === false) return;
        const v = viaEngine(q.tag, si);
        if (v !== q.eng) {
          q.eng = v;
          dirty = true;
        }
      });
    }
    if (dirty && scene && table != null) {
      const n = set.rows(),
        buf = new ArrayBuffer(n * 16);
      const base = table;
      set.fill({ f: new Float32Array(buf), u: new Uint32Array(buf) }, 0);
      table = base;
      Q.writeBuffer(scene.bs[3], base * 16, buf);
    }
  }
  function upload(it) {
    const { a, b, C, D, lay, h } = it,
      { nb, ns, wOff, cOff } = lay;
    const U = new Uint32Array(it.pb),
      F = new Float32Array(it.pb);
    U.fill(0);
    const same = a === b || a.m.every((v, i) => v === b.m[i]),
      pre = same ? null : A.m4mul(A.m4inv(a.m), b.m);
    U.set([C.n, h.v0, it.e, it.stride, nb, wOff, cOff, 0, 0, C.K], 0);
    U[14] = ns;
    const R = pre || A.m4id();
    for (let r = 0; r < 3; r++) F.set([R[r], R[4 + r], R[8 + r], R[12 + r]], 20 + r * 4);
    if (a.P) {
      U[8] = 2;
      if (!it.given) {
        const buf = buffer('given', C.n * 24, BU.STORAGE);
        it.given = { buf, bg: it.bind(buf), tmp: new Float32Array(C.n * 6) };
      }
      const T = it.given.tmp,
        Qp = b.P || a.P;
      if (C.from)
        for (let i = 0; i < C.n; i++)
          for (let q = 0; q < 3; q++) {
            T[i * 3 + q] = a.P[C.from[i] * 3 + q];
            T[C.n * 3 + i * 3 + q] = Qp[C.from[i] * 3 + q];
          }
      else {
        T.set(a.P.subarray(0, C.n * 3));
        T.set(Qp.subarray(0, C.n * 3), C.n * 3);
      }
      Q.writeBuffer(it.given.buf, 0, T);
    } else if (C.cache) {
      const x = cacheAt(C.cache, a.t),
        y = cacheAt(C.cache, b.t);
      U[8] = 1;
      U[10] = x[0];
      U[11] = x[1];
      U[12] = y[0];
      U[13] = y[1];
      F[16] = x[2];
      F[17] = y[2];
      F[18] = it.S.ks;
    } else {
      putBones(D, 0, a.S, nb, null);
      putBones(D, nb, b.S, nb, pre);
      D.set(a.w, wOff * 4);
      D.set(b.w || a.w, wOff * 4 + ns);
    }
    let nc = Math.min(CONTACTS, Math.max(list(a.contacts).length, list(b.contacts).length));
    if (C.softPress && nc) {
      U[15] = SOFT.uploadPress(C, a, b, pre, D, cOff + CONTACTS * 6) ? cOff + CONTACTS * 6 : 0;
      nc = 0;
    }
    U[7] = nc;
    if (nc) {
      D.fill(0, cOff * 4);
      [a, b].forEach((s, j) => {
        const inv = A.m4inv(s.m),
          sc = Math.hypot(s.m[0], s.m[1], s.m[2]) || 1;
        list(s.contacts)
          .slice(0, CONTACTS)
          .forEach((c, i) => {
            const invL = s.local ? A.m4inv(s.local) : inv;
            const loc = (p) => {
                let v = c.world ? A.m4p(invL, p) : p;
                return j && pre ? A.m4p(pre, v) : v;
              },
              k = c.world ? 1 / sc : 1;
            const p0 = loc(c.at || c.a || c.center),
              p1 = c.to || c.b ? loc(c.to || c.b) : p0,
              R0 = (c.radius ?? 0.05) * k;
            D.set(
              [
                p0[0],
                p0[1],
                p0[2],
                R0,
                p1[0],
                p1[1],
                p1[2],
                c.strength ?? 1,
                (c.softness ?? (c.radius ?? 0.05) * 0.5) * k,
                c.depth != null ? c.depth * k : R0,
                0,
                0,
              ],
              (cOff + (i + j * CONTACTS) * 3) * 4,
            );
          });
      });
    }
    Q.writeBuffer(it.ub, 0, it.pb);
    Q.writeBuffer(it.db, 0, D);
  }
  return set;
}

/*                                                    */
const EMPTY = new WeakMap();
export function emptyBind(device) {
  let e = EMPTY.get(device);
  if (e) return e;
  const TU = GPUTextureUsage,
    t = device.createTexture({ size: [1, 1, 1], format: 'rgba8unorm', usage: TU.TEXTURE_BINDING }),
    d = device.createTexture({ size: [1, 1, 1], format: 'depth32float', usage: TU.TEXTURE_BINDING });
  const u = device.createBuffer({ size: 32 + TILES * 64, usage: GPUBufferUsage.UNIFORM });
  e = [
    { binding: 40, resource: t.createView({ dimension: '2d-array' }) },
    { binding: 41, resource: device.createSampler() },
    { binding: 42, resource: d.createView({ dimension: '2d-array' }) },
    { binding: 43, resource: device.createSampler({ compare: 'less-equal' }) },
    { binding: 44, resource: { buffer: u } },
  ];
  EMPTY.set(device, e);
  return e;
}
