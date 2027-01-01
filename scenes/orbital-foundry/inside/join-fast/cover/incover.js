// Skips the engine's material on pixels that a later pass paints over.
// The bay draws its own surface into the G-buffer after the engine's material pass (works/bay/shade.js).
//
// each shot are drawn the original way and those two values are read back for every part of the covered mesh.
// Parts whose values hold still then get them from a table. Every other part, every other mesh and every shot
// without the covering pass runs the original material.
// Only parts with the engine's stock material (no custom tag) qualify, so parts given a custom or streamed material
// keep the original pass. If an untagged part could reach a streamed texture, nothing is skipped.
// Each sampled frame is then drawn again with the table, and any part whose G-buffer differs goes back to the
// original. A shot whose finished frame still differs stays original.
// The table is stored in data.js under a fingerprint of the material shader and the part table. A build
// without a matching record runs the original pass and spends nothing at load.
// config.perfConfig.inCover = false turns it off. globalThis.__inCover reports state; __inCover.on = false switches it off live.

import { RECORDS, SPAN } from './data.js';

const G = globalThis;
const ROWS = 1024,
  HEAD = 2; // table rows of four parts after the engine's two cfg rows and one header row
export const CFG_BYTES = (HEAD + 1 + ROWS) * 16;
const MAXP = ROWS * 4;
const DECL = 'var<uniform> mr_cfg: array<vec4u, 2>;';
const SRC = 'gp_source(A.part + 1u, ad, saturate(mr_fin(o.s.f0, 0.04)), max(kelvin, 0.0), i1.y)';
const ID = 'gp_id(kind, mr_fin(o.selfShadow, 0.0), i1.x)';
const SH = 'if (ch_u.n.x > 0u) { o.selfShadow = max(mr_fin(o.selfShadow, 0.0), ch_shadow(pos, normalize(N3 * chN))); }';

const S = { covers: [], cfg: null, parts: 0, built: false, mode: 0, live: new Set(), job: null, E: null };
let st = null;
const warn = (e) => {
  st.why = String(e?.message || e).slice(0, 200);
  console.warn('incover: ' + st.why);
};

/** Called by a pass that overwrites normal, albedo, emission and lobes of these instances. */
export function cover(ids) {
  const c = { ids: [...ids], seen: new Set() };
  S.covers.push(c);
  return c;
}

function close(c, i) {
  let d = 0;
  for (let k = i; k < c.length; k++) {
    const ch = c[k];
    if (ch === '{') d++;
    else if (ch === '}' && !--d) return k + 1;
  }
  return -1;
}
function bodies(c) {
  const F = new Map();
  for (const m of c.matchAll(/\bfn\s+(\w+)\s*\(/g)) {
    const o = c.indexOf('{', m.index),
      e = o < 0 ? -1 : close(c, o);
    if (e > 0) F.set(m[1], c.slice(o + 1, e - 1));
  }
  return F;
}
/** Removes the code that only tagged parts (x.user.x != 0) can run. */
function untagged(b) {
  const tag = String.raw`\(?\s*\(?\s*\w+\.user\.x\s*>>\s*24u\s*\)\s*(==|!=)\s*(0x[0-9a-fA-F]+|\d+)u\s*\)?`;
  // leading guard: if (tag != K) { return ...; }
  const g = new RegExp(
    String.raw`^\s*(?:var\s+(\w+)\s*=\s*(\w+)\s*;\s*)?if\s*` + tag + String.raw`\s*\{\s*return\b([^;{}]*);\s*\}`,
  ).exec(b);
  if (g && g[3] === '!=' && Number(g[4]) !== 0) return g[5];
  const re = new RegExp(String.raw`\bif\s*` + tag + String.raw`\s*(?:&&[^{}|]*)?\{`, 'g');
  let out = '',
    at = 0,
    m;
  while ((m = re.exec(b))) {
    if (m[1] !== '==' || Number(m[2]) === 0) continue;
    const o = m.index + m[0].length - 1,
      e = close(b, o);
    if (e < 0) break;
    out += b.slice(at, m.index);
    at = e;
    re.lastIndex = e;
    const el = /^\s*else\b/.exec(b.slice(e));
    if (el) {
      out += ' if true ';
      at = e + el[0].length;
      re.lastIndex = at;
    }
  }
  return out + b.slice(at);
}
/** True when an untagged part may reach streamed-texture feedback. */
export function reachesFeedback(code) {
  const c = code.replace(/\/\/[^\n]*/g, ' '),
    F = bodies(c),
    seen = new Set(),
    todo = ['of_material'];
  while (todo.length) {
    const n = todo.pop();
    if (seen.has(n)) continue;
    seen.add(n);
    const b = F.get(n);
    if (b == null) continue;
    if (/\btx_fb\b/.test(b)) return true;
    for (const m of untagged(b).matchAll(/\b(\w+)\s*\(/g)) if (F.has(m[1]) && !seen.has(m[1])) todo.push(m[1]);
  }
  return false;
}

/** The resolve source with the table lookup added, or null. */
export function coverSource(code) {
  if (
    typeof code !== 'string' ||
    !code.includes(DECL) ||
    !code.includes(SRC) ||
    !code.includes(ID) ||
    !code.includes('fn mk_default_surf') ||
    /read_write/.test(code.replace('var<storage, read_write> tx_fb:', ''))
  )
    return null;
  if (/\btx_fb\b/.test(code) && reachesFeedback(code)) {
    S.why = 'streamed textures may apply to untagged parts';
    return null;
  }
  const re = /(if \(!isCh \|\| !ch_own\(chR\)\) \{ o = (of_material\([^;]*\)); \})|let o = (of_material\([^;]*\));/g;
  const all = [...code.matchAll(re)];
  if (all.length !== 1) return null;
  const m = all[0],
    ch = !!m[1],
    call = m[2] || m[3];
  const hasSh = code.includes(SH);
  if (ch && !hasSh && /ch_shadow\(pos/.test(code)) return null;
  const look = `var ic_e = 0u; var ic_c = false;
  if (mr_off.w > 0.5${ch ? ' && !isCh' : ''}) { let ic_h = mr_cfg[${HEAD}]; if (i1.y != 0u && any(ic_h == vec4u(i1.y))) { ic_c = true; if (mr_off.w < 1.5 && A.part < ${MAXP}u && x.user.x == 0u && x.user.y == 0u) { ic_e = mr_cfg[${HEAD + 1}u + (A.part >> 2u)][A.part & 3u]; } } }`;
  const fill = 'o.s = mk_default_surf(i.ng); o.s.albedo = vec3f(1.0, 0.0, 1.0); o.emit = vec3f(0.5);';
  const body = ch
    ? `${look}\n  if (ic_e != 0u) { ${fill} } else ${m[1]}`
    : `${look}\n  var o: MkOut; if (ic_e != 0u) { ${fill} } else { o = ${call}; }`;
  let out = code.replace(DECL, `var<uniform> mr_cfg: array<vec4u, ${HEAD + 1 + ROWS}>;`).replace(m[0], () => body);
  // the exact bits read back at load
  out = out.replace(
    SRC,
    () => `(${SRC} ^ select(vec4u(0u), vec4u(0u, 0u, ${SRC}.z ^ (ic_e & 65535u), 0u), ic_e != 0u))`,
  );
  if (hasSh) {
    out = out.replace(
      SH,
      () => `var ic_s = (ic_e >> 16u) & 255u;
  if (ch_u.n.x > 0u && !(ic_c && mr_off.w > 1.5)) { let ic_v = ch_shadow(pos, normalize(N3 * chN)); o.selfShadow = max(mr_fin(o.selfShadow, 0.0), ic_v); ic_s = max(ic_s, (gp_id(0u, mr_fin(ic_v, 0.0), 0u) >> 8u) & 255u); }`,
    );
    out = out.replace(ID, () => `select(${ID}, (${ID} & 0xffff00ffu) | (ic_s << 8u), ic_e != 0u)`);
  } else
    out = out.replace(ID, () => `select(${ID}, (${ID} & 0xffff00ffu) | (((ic_e >> 16u) & 255u) << 8u), ic_e != 0u)`);
  return out;
}

const enabled = (config) => {
  const pc = { ...(config?.perfConfig || {}), ...(G.__cfg?.perfConfig || {}) };
  return pc.inCover !== false && pc.lean !== false;
};

const recording = () => !!G.__inCoverRecord;
function hash(h, v) {
  return Math.imul(h ^ v, 16777619) >>> 0;
}
const hashStr = (h, s) => {
  for (let i = 0; i < s.length; i++) h = hash(h, s.charCodeAt(i));
  return h;
};
function keyOf() {
  let h = hashStr(0x811c9dc5, S.code);
  const t = S.tab;
  for (let i = 0; i < t.length; i++) h = hash(h, t[i]);
  return h.toString(16) + ':' + S.code.length + ':' + S.parts;
}

/** Wraps the builder of the fitted resolve in lib/matfit.js. */
export function coverBuild(build) {
  return async (code) => {
    if (st && !st.off && !recording() && !RECORDS.length) st.why = 'not recorded';
    else if (st && !st.off && !recording() && !RECORDS.some((r) => r.len === code.length))
      st.why = 'material shader changed since recording';
    else if (st && !st.off) {
      let c = null;
      try {
        c = coverSource(code);
      } catch (e) {
        warn(e);
      }
      if (c) {
        const p = await build(c);
        if (p) {
          S.built = true;
          S.code = code;
          return p;
        }
        warn('patched resolve failed');
      } else if (S.why) st.why = S.why;
      else warn('resolve source changed');
    }
    return build(code);
  };
}
export function coverCfg(buffer, parts) {
  S.tab = null;
  S.cfg = buffer;
  S.parts = parts;
  S.live.clear();
  if (st) st.active = false;
  S.job = null;
}
export function coverTab(u) {
  S.tab = u.slice(0, Math.min(S.parts, MAXP) * 16);
}
/** Value for the unused w of mr_off. */
export function coverGate(f) {
  if (!st || !f) return 0;
  if (S.mode) return S.mode;
  const on = st.on && S.live.has(f.shotIndex) && !f.debugView;
  if (on) st.frames++;
  return on ? 1 : 0;
}

const GATHER = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<u32>;
@group(0) @binding(1) var idt: texture_2d<u32>;
@group(0) @binding(2) var<uniform> ids: vec4u;
@group(0) @binding(3) var<storage, read_write> acc: array<atomic<u32>>;
@compute @workgroup_size(8, 8) fn ic_gather(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(src); if (g.x >= d.x || g.y >= d.y) { return; }
  let p = vec2i(g.xy); let s = textureLoad(src, p, 0);
  if (s.w == 0u || !any(ids == vec4u(s.w)) || s.x == 0u || s.x > ${MAXP}u) { return; }
  let v = (s.z & 65535u) | (((textureLoad(idt, p, 0).x >> 8u) & 255u) << 16u) | select(0u, 0x1000000u, (s.z >> 16u) != 0u);
  let k = (s.x - 1u) * 3u;
  atomicMax(&acc[k], v + 1u); atomicMax(&acc[k + 1u], 0xffffffffu - v); atomicAdd(&acc[k + 2u], 1u);
}`;

const CHECK = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<u32>;
@group(0) @binding(1) var idt: texture_2d<u32>;
@group(0) @binding(2) var<uniform> ids: vec4u;
@group(0) @binding(3) var<storage, read_write> acc: array<atomic<u32>>;
@group(0) @binding(4) var gn: texture_2d<f32>;
@group(0) @binding(5) var ga: texture_2d<f32>;
@group(0) @binding(6) var ge: texture_2d<f32>;
@group(0) @binding(7) var gl: texture_2d<f32>;
@group(0) @binding(8) var<storage, read_write> ref_: array<vec2u>;
fn mx(h: u32, v: u32) -> u32 { var k = (h ^ v) * 0x9E3779B1u; k ^= k >> 15u; return k * 0x85EBCA6Bu; }
fn m4(h: u32, v: vec4f) -> u32 { let b = bitcast<vec4u>(v); return mx(mx(mx(mx(h, b.x), b.y), b.z), b.w); }
fn hs(p: vec2i) -> vec2u { let s = textureLoad(src, p, 0); let a = m4(m4(mx(s.x ^ s.w, s.z), textureLoad(gn, p, 0)), textureLoad(ga, p, 0));
  return vec2u(a, m4(m4(mx(textureLoad(idt, p, 0).x, s.x), textureLoad(ge, p, 0)), textureLoad(gl, p, 0))); }
@compute @workgroup_size(8, 8) fn ic_keep(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(src); if (g.x >= d.x || g.y >= d.y) { return; } ref_[g.y * d.x + g.x] = hs(vec2i(g.xy)); }
@compute @workgroup_size(8, 8) fn ic_check(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(src); if (g.x >= d.x || g.y >= d.y) { return; }
  let p = vec2i(g.xy); if (all(ref_[g.y * d.x + g.x] == hs(p))) { return; }
  let s = textureLoad(src, p, 0);
  if (s.w != 0u && any(ids == vec4u(s.w)) && s.x != 0u && s.x <= ${MAXP}u) { atomicAdd(&acc[s.x - 1u], 1u); } else { atomicAdd(&acc[${MAXP}u], 1u); }
}`;

function psnr(a, b) {
  const A = new Uint32Array(a.buffer, a.byteOffset, a.length >> 2),
    B = new Uint32Array(b.buffer, b.byteOffset, b.length >> 2);
  let s = 0;
  for (let k = 0; k < A.length; k++)
    if (A[k] !== B[k])
      for (let c = k * 4; c < k * 4 + 3; c++) {
        const e = a[c] - b[c];
        s += e * e;
      }
  return s ? 10 * Math.log10(65025 / (s / (a.length * 0.75))) : 99;
}

async function learn(E) {
  const t0 = performance.now(),
    dev = E.device,
    T = E.T;
  if (!S.built || !S.cfg) {
    st.why ||= 'no fitted resolve';
    return;
  }
  if (!S.covers.length) {
    st.why = 'no covering pass';
    return;
  }
  const draw = async (t, mode) => {
    S.mode = mode;
    E.reset();
    try {
      await E.render(t, E.camAt(t));
    } finally {
      S.mode = 0;
    }
  };
  // which shots run a covering pass
  const plan = [];
  const ids = new Set();
  for (const s of E.shots) {
    if (s.t1 <= SPAN[0] + 1e-6 || s.t0 >= SPAN[1] - 1e-6) continue;
    for (const c of S.covers) c.seen.clear();
    const tm = (s.t0 + s.t1) / 2;
    await draw(tm, 0);
    const mine = new Set();
    for (const c of S.covers) for (const i of c.seen) if (i) mine.add(i);
    if (mine.size) {
      plan.push({ s, mine });
      mine.forEach((i) => ids.add(i));
    }
  }
  if (!plan.length) {
    st.why = 'covering pass never drew';
    return;
  }
  if (ids.size > 4) {
    st.why = 'more than four covered meshes';
    return;
  }
  const head = new Uint32Array(4);
  head.set([...ids]);
  dev.queue.writeBuffer(S.cfg, HEAD * 16, head);
  const comp = (module, entryPoint) =>
    dev.createComputePipelineAsync({ label: entryPoint, layout: 'auto', compute: { module, entryPoint } });
  const cm = dev.createShaderModule({ code: CHECK, label: 'ic_check' });
  const [pipe, keep, check] = await Promise.all([
    comp(dev.createShaderModule({ code: GATHER, label: 'ic_gather' }), 'ic_gather'),
    comp(cm, 'ic_keep'),
    comp(cm, 'ic_check'),
  ]);
  const n = Math.min(S.parts, MAXP),
    bytes = MAXP * 12,
    U = GPUBufferUsage;
  const ub = dev.createBuffer({ size: 16, usage: U.UNIFORM | U.COPY_DST }),
    acc = dev.createBuffer({ size: bytes, usage: U.STORAGE | U.COPY_SRC | U.COPY_DST }),
    rb = dev.createBuffer({ size: bytes, usage: U.MAP_READ | U.COPY_DST });
  dev.queue.writeBuffer(ub, 0, head);
  const bg = dev.createBindGroup({
    layout: pipe.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: T.views.source },
      { binding: 1, resource: T.views.id },
      { binding: 2, resource: { buffer: ub } },
      { binding: 3, resource: { buffer: acc } },
    ],
  });
  const times = (s) => [0.1, 0.5, 0.9].map((u) => s.t0 + (s.t1 - s.t0) * u);
  for (const { s } of plan)
    for (const t of times(s)) {
      await draw(t, 2);
      const e = dev.createCommandEncoder(),
        p = e.beginComputePass();
      p.setPipeline(pipe);
      p.setBindGroup(0, bg);
      p.dispatchWorkgroups(Math.ceil(T.width / 8), Math.ceil(T.height / 8));
      p.end();
      dev.queue.submit([e.finish()]);
    }
  const back = async () => {
    const e = dev.createCommandEncoder();
    e.copyBufferToBuffer(acc, 0, rb, 0, bytes);
    dev.queue.submit([e.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const A = new Uint32Array(rb.getMappedRange().slice(0));
    rb.unmap();
    return A;
  };
  const A = await back();
  try {
    await settle(E, { draw, plan, ids, times, A, n, keep, check, ub, acc, back });
  } finally {
    [ub, acc, rb].forEach((b) => b.destroy());
  }
  st.ms = Math.round(performance.now() - t0);
}

async function settle(E, { draw, plan, ids, times, A, n, keep, check, ub, acc, back }) {
  const dev = E.device,
    T = E.T;
  const tab = new Uint32Array(MAXP);
  let kept = 0,
    varied = 0,
    px = 0,
    all = 0;
  for (let i = 0; i < n; i++) {
    const c = A[i * 3 + 2];
    if (!c) continue;
    all += c;
    const hi = A[i * 3] - 1,
      lo = (0xffffffff - A[i * 3 + 1]) >>> 0;
    if (S.tab && (S.tab[i * 16 + 14] || S.tab[i * 16 + 15])) {
      st.tagged++;
      continue;
    }
    if (hi !== lo || hi >= 0x1000000 || c < 16) {
      varied++;
      continue;
    }
    tab[i] = (hi | 0x80000000) >>> 0;
    kept++;
    px += c;
  }
  st.parts = kept;
  st.varied = varied;
  st.share = all ? +(px / all).toFixed(3) : 0;
  if (!kept || st.share < 0.2) {
    st.why = 'too few constant parts';
    return;
  }
  dev.queue.writeBuffer(S.cfg, (HEAD + 1) * 16, tab);
  // every G-buffer value that survives must match the original
  const ref = dev.createBuffer({ size: T.width * T.height * 8, usage: GPUBufferUsage.STORAGE });
  const ent = [
    T.views.source,
    T.views.id,
    null,
    null,
    T.views.normal,
    T.views.albedo,
    T.views.emission,
    T.views.lobes,
    { buffer: ref },
  ].map((resource, binding) => ({ binding, resource }));
  const gk = dev.createBindGroup({ layout: keep.getBindGroupLayout(0), entries: ent.filter((e) => e.resource) });
  ent[2].resource = { buffer: ub };
  ent[3].resource = { buffer: acc };
  const gc = dev.createBindGroup({ layout: check.getBindGroupLayout(0), entries: ent });
  const run = (p, g, clear) => {
    const e = dev.createCommandEncoder();
    if (clear) e.clearBuffer(acc);
    const q = e.beginComputePass();
    q.setPipeline(p);
    q.setBindGroup(0, g);
    q.dispatchWorkgroups(Math.ceil(T.width / 8), Math.ceil(T.height / 8));
    q.end();
    dev.queue.submit([e.finish()]);
  };
  let first = true;
  for (const { s } of plan)
    for (const t of [times(s)[0], times(s)[2]]) {
      await draw(t, 0);
      run(keep, gk, first);
      first = false;
      await draw(t, 1);
      run(check, gc);
    }
  const D = await back();
  ref.destroy();
  if (D[MAXP]) {
    st.why = 'G-buffer differs outside the covered mesh';
    return;
  }
  for (let i = 0; i < n; i++)
    if (D[i] && tab[i]) {
      tab[i] = 0;
      kept--;
      px -= A[i * 3 + 2];
      st.leaked++;
    }
  if (st.leaked) {
    st.parts = kept;
    st.share = +(px / all).toFixed(3);
    dev.queue.writeBuffer(S.cfg, (HEAD + 1) * 16, tab);
    if (st.share < 0.2) {
      st.why = 'covering pass leaves engine output';
      return;
    }
  }
  // check each shot against the original
  for (const { s, mine } of plan) {
    if (ids.size > mine.size) {
      // another shot's mesh must not be drawn uncovered here
      const other = [...ids].filter((i) => !mine.has(i));
      if (other.some((i) => E.visible(i, (s.t0 + s.t1) / 2))) {
        st.shots[s.id] = 'off: shared mesh';
        continue;
      }
    }
    let worst = 99;
    for (const u of [0.7]) {
      const t = s.t0 + (s.t1 - s.t0) * u;
      await draw(t, 0);
      const a = (await E.read()).data;
      await draw(t, 1);
      const b = (await E.read()).data;
      worst = Math.min(worst, psnr(a, b));
    }
    st.shots[s.id] = +worst.toFixed(1);
    if (worst >= 60) S.live.add(s.index);
  }
  st.active = S.live.size > 0;
  const rows = [];
  for (let i = 0; i < n; i++) if (tab[i]) rows.push(i, tab[i] & 0xffffff);
  const shots = {};
  for (const { s, mine } of plan) if (S.live.has(s.index)) shots[s.id] = [...mine];
  st.record = {
    key: keyOf(),
    len: S.code.length,
    ids: [...ids],
    shots,
    rows,
    parts: kept,
    varied,
    tagged: st.tagged,
    leaked: st.leaked,
    share: st.share,
    check: st.shots,
  };
}

/** Applies a stored table. */
function apply(E) {
  if (!S.built || !S.cfg || !S.tab) {
    st.why ||= 'no fitted resolve';
    return;
  }
  const key = keyOf(),
    r = RECORDS.find((q) => q.key === key);
  if (!r) {
    st.why = 'content changed since recording';
    return;
  }
  const head = new Uint32Array(4);
  head.set(r.ids);
  const tab = new Uint32Array(MAXP);
  for (let i = 0; i < r.rows.length; i += 2) tab[r.rows[i]] = (r.rows[i + 1] | 0x80000000) >>> 0;
  E.device.queue.writeBuffer(S.cfg, HEAD * 16, head);
  E.device.queue.writeBuffer(S.cfg, (HEAD + 1) * 16, tab);
  st.live = [];
  for (const s of E.shots)
    if (r.shots[s.id]) {
      S.live.add(s.index);
      S.want.set(s.index, r.shots[s.id]);
      st.live.push(s.id);
    }
  Object.assign(st, {
    active: S.live.size > 0,
    parts: r.parts,
    varied: r.varied,
    tagged: r.tagged,
    leaked: r.leaked,
    share: r.share,
    shots: r.check,
  });
}
/** Called after the covering passes of a frame: a shot whose pass did not draw as recorded goes back to the original. */
export function coverSeen(f) {
  if (!st) return;
  if (S.mode || !S.live.has(f.shotIndex)) {
    for (const c of S.covers) c.last = null;
    return;
  }
  const want = S.want.get(f.shotIndex);
  if (!want) return;
  let ok = true;
  for (const i of want) if (!S.covers.some((c) => c.last && c.last.includes(i))) ok = false;
  for (const c of S.covers) c.last = null;
  if (!ok) {
    S.live.delete(f.shotIndex);
    st.live = st.live.filter((i) => i !== f.shot?.id);
    st.active = S.live.size > 0;
    st.why = 'covering pass missing in ' + f.shot?.id;
  }
}

/** Called once by lib/renderer.js. */
export function createCover(config) {
  S.covers = [];
  S.cfg = S.tab = S.why = S.code = null;
  S.want = new Map();
  S.built = false;
  S.mode = 0;
  S.live = new Set();
  S.job = null;
  S.E = null;
  st =
    G.__inCover =
    (G.__fast ||= {}).cover =
      {
        on: true,
        off: !enabled(config),
        active: false,
        why: '',
        parts: 0,
        varied: 0,
        tagged: 0,
        leaked: 0,
        share: 0,
        shots: {},
        ms: 0,
        frames: 0,
      };
  if (st.off) return null;
  let done = false;
  return {
    start(E) {
      S.E = E;
    },
    ready(after) {
      if (done || !S.E) return after;
      if (!recording()) {
        if (S.job) return S.job;
        return (S.job = Promise.resolve(after)
          .catch(() => {})
          .then(() => {
            const t0 = performance.now();
            try {
              apply(S.E);
            } catch (e) {
              warn(e);
              S.live.clear();
            }
            done = true;
            S.job = null;
            S.tab = S.code = null;
            st.ms = +(performance.now() - t0).toFixed(1);
          }));
      }
      if (S.job) return S.job;
      return (S.job = Promise.resolve(after)
        .catch(() => {})
        .then(async () => {
          const E = S.E;
          const LR = G[Symbol.for('of.lodin')],
            was = LR?.cfg?.force;
          if (LR?.cfg) LR.cfg.force = 'base';
          try {
            await learn(E);
          } catch (e) {
            warn(e);
            S.live.clear();
            st.active = false;
          } finally {
            if (LR?.cfg) LR.cfg.force = was;
            S.mode = 0;
            S.tab = null;
            done = true;
            S.job = null;
            E.done();
          }
        }));
    },
  };
}

/** Short state for ctl.stats(). */
export const coverStats = () =>
  st
    ? {
        active: st.active,
        on: st.on,
        live: st.live || [],
        frames: st.frames,
        parts: st.parts,
        share: st.share,
        why: st.why,
      }
    : null;
