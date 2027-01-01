import { dfgTable } from './brdf.js';
import { toHalf } from '../half.js';

export const PARAMS = {
  'light.shadowCrisp': { value: 1, min: 0.5, max: 2.5, label: 'Shadow edge width' },
  'light.shadowReach': { value: 1, min: 0.25, max: 3, label: 'Widest penumbra' },
  'light.turfShadow': { value: 1, min: 0, max: 1, label: 'Per-pixel shadows on far turf' },
  'light.shadowQuality': { value: 1, min: 0, max: 2, label: 'Shadow filter samples' },
  'light.fastPenumbra': { value: 1, min: 0, max: 3, label: 'Penumbra of the cheap shadow lookup' },
  'light.turfDepth': { value: 0.9, min: 0.6, max: 1, label: 'Depth of turf shadows seen from above' },
};

const CELL = 8;
const WIDE = 4;
const MAXR = 30;

let state = null;

export function update(u, P, L, shadows) {
  const S = shadows,
    D = S?.dyn;
  if (state?.B && S) {
    if (S.enc) {
      state.B.sync(S.enc);
      S.enc = null;
    } else if (!state.E.F?.main && !state.B.current()) {
      const e = state.E.device.createCommandEncoder();
      state.B.sync(e);
      state.E.device.queue.submit([e.finish()]);
    }
  }
  const crisp = P['light.shadowCrisp'] ?? 1,
    reach = P['light.shadowReach'] ?? 1;
  u[0] = crisp;
  u[1] = 0.22 * reach;
  u[2] = state?.ready && state.B.current() ? 1 : 0;
  u[3] = P['light.turfShadow'] ?? 1;
  if (D?.on) {
    u.set([0.5 / D.R, -0.5 / D.R, 0.5 - (0.5 * D.at[0]) / D.R, 0.5 + (0.5 * D.at[1]) / D.R], 4);
    u.set([D.texel, 1 / D.size, D.mask, 1], 8);
  } else u.fill(0, 4, 12);
  for (let i = 0; i < 6; i++) u[12 + i] = state?.ref[i] ?? 0.5;
  u[18] = S ? 1 / (S.size / CELL) : 0;
  u[19] = S ? S.size / CELL : 1;
  u[20] = MAXR;
  u[21] = 0.45;
  u[22] = 0.485;
  u[23] = 1 - Math.min(1, Math.max(0, P['light.turfDepth'] ?? 0.9));
  u[24] = P['light.shadowQuality'] ?? 1;
  u[25] = P['light.fastPenumbra'] ?? 1;
}

const BOUNDS = /* wgsl */ `
@group(0) @binding(0) var src: texture_depth_2d;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var<uniform> K: vec4f;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  var hi = 0.0; var lo = 1.0; var sum = 0.0;
  let o = vec2f(id.xy * ${CELL}u);
  for (var j = 0; j < ${CELL}; j += 2) { for (var i = 0; i < ${CELL}; i += 2) {
    let g = textureGather(src, smp, (o + vec2f(f32(i), f32(j)) + 1.0) * K.z);
    hi = max(hi, max(max(g.x, g.y), max(g.z, g.w))); lo = min(lo, min(min(g.x, g.y), min(g.z, g.w)));
    sum += g.x + g.y + g.z + g.w;
  } }
  let m = (vec3f(hi, lo, sum / ${CELL * CELL}.0) - K.x) * K.y;
  textureStore(dst, id.xy, vec4f(clamp(m, vec3f(-4000.0), vec3f(4000.0)), 0.0));
}`;
const DILATE = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let n = vec2i(textureDimensions(src)) - 1; let c = vec2i(id.xy);
  var a = vec2f(-1e4, 1e4); var b = vec2f(-1e4, 1e4);
  for (var j = -${WIDE}; j <= ${WIDE}; j++) { for (var i = -${WIDE}; i <= ${WIDE}; i++) {
    let v = textureLoad(src, clamp(c + vec2i(i, j), vec2i(0), n), 0).xy;
    b = vec2f(max(b.x, v.x), min(b.y, v.y));
    if (abs(i) <= 1 && abs(j) <= 1) { a = vec2f(max(a.x, v.x), min(a.y, v.y)); }
  } }
  textureStore(dst, id.xy, vec4f(a, b));
}`;

async function makeBounds(E) {
  const S = E.shadows,
    dev = E.device,
    N = S.size / CELL;
  const pipe = (code, label) =>
    dev.createComputePipelineAsync({
      label,
      layout: 'auto',
      compute: { module: dev.createShaderModule({ label, code }), entryPoint: 'main' },
    });
  const [p1, p2] = await Promise.all([pipe(BOUNDS, 'shadow.bounds'), pipe(DILATE, 'shadow.dilate')]);
  const U = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING;
  const tmp = dev.createTexture({ label: 'shadow.cells', size: [N, N], format: 'rgba16float', usage: U });
  const out = dev.createTexture({
    label: 'shadow.bounds',
    size: [N, N, S.count + 1],
    format: 'rgba16float',
    usage: U | GPUTextureUsage.COPY_DST,
  });
  const T = dfgTable(),
    lut = new Uint16Array(T.n * T.n * 4);
  for (let i = 0; i < T.n * T.n; i++) {
    lut[i * 4] = toHalf(T.data[i * 2]);
    lut[i * 4 + 1] = toHalf(T.data[i * 2 + 1]);
  }
  dev.queue.writeTexture({ texture: out, origin: [0, 0, S.count] }, lut, { bytesPerRow: T.n * 8 }, [T.n, T.n, 1]);
  const smp = dev.createSampler();
  const tv = tmp.createView();
  const layers = S.cascades.map((c, i) => {
    const k = dev.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const src = S.tex.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 });
    return {
      k,
      gen: -1,
      key: '',
      b1: dev.createBindGroup({
        layout: p1.getBindGroupLayout(0),
        entries: [src, smp, tv, { buffer: k }].map((resource, binding) => ({ binding, resource })),
      }),
      b2: dev.createBindGroup({
        layout: p2.getBindGroupLayout(0),
        entries: [tv, out.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 })].map(
          (resource, binding) => ({ binding, resource }),
        ),
      }),
    };
  });
  const ref = new Float32Array(6).fill(0.5);
  let owner = null;
  const sync = (enc) => {
    const S = E.shadows;
    let cp = null;
    if (owner !== S.cascades) {
      owner = S.cascades;
      for (const l of layers) l.gen = -1;
    }
    for (const c of S.cascades) {
      const l = layers[c.i];
      if (!c.enabled || !c.view || c.dirty || l.gen === c.gen) continue;
      l.gen = c.gen;
      const m = c.view.viewProj,
        p = c.view.center;
      ref[c.i] = Math.min(1, Math.max(0, m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]));
      dev.queue.writeBuffer(l.k, 0, new Float32Array([ref[c.i], c.range, 1 / S.size, 0]));
      cp ||= enc.beginComputePass({ label: 'shadow.bounds' });
      cp.setPipeline(p1);
      cp.setBindGroup(0, l.b1);
      cp.dispatchWorkgroups(N / 8, N / 8);
      cp.setPipeline(p2);
      cp.setBindGroup(0, l.b2);
      cp.dispatchWorkgroups(N / 8, N / 8);
    }
    cp?.end();
    return !!cp;
  };
  const current = () =>
    owner === E.shadows.cascades && E.shadows.cascades.every((c) => !c.enabled || !c.view || layers[c.i].gen === c.gen);
  return {
    ref,
    sync,
    current,
    view: out.createView({ dimension: '2d-array' }),
    dispose() {
      tmp.destroy();
      out.destroy();
      layers.forEach((l) => l.k.destroy());
    },
  };
}

function splitArgs(s) {
  const out = [];
  let d = 0,
    cur = '';
  for (const ch of s) {
    if (ch === '(' || ch === '[') d++;
    if (ch === ')' || ch === ']') d--;
    if (ch === ',' && !d) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function close(s, i, a = '(', b = ')') {
  let d = 1;
  while (d && i < s.length) {
    const c = s[i++];
    if (c === a) d++;
    else if (c === b) d--;
  }
  return i;
}
function body(code, stage, at) {
  const m = at || new RegExp(`@${stage}\\s+fn\\s+(\\w+)\\s*\\(`).exec(code);
  if (!m) return null;
  const a0 = m.index + m[0].length,
    a1 = close(code, a0),
    o = code.indexOf('{', a1),
    e = close(code, o + 1, '{', '}');
  if (o < 0 || e <= o + 1) return null;
  return {
    args: code.slice(a0, a1 - 1),
    ret: code.slice(a1, o),
    start: o + 1,
    end: e - 1,
    text: code.slice(o + 1, e - 1),
  };
}
const COMP = { x: 'x', y: 'y', z: 'z', w: 'w', r: 'x', g: 'y', b: 'z', a: 'w' };
const uses = (s, id) => (s.match(new RegExp(`(?<![\\w.])${id}\\b`, 'g')) || []).length;
const defOf = (s, id) =>
  new RegExp(`(?:let|var)\\s+${id}\\s*(?::\\s*[\\w<>]+\\s*)?=\\s*([^;]*);`).exec(s)?.[1].trim() || null;

export function perPixelTurf(code) {
  const vs = body(code, 'vertex');
  let fs = body(code, 'fragment');
  if (!vs || !fs || (code.match(/\bgSunVis1?\s*\(/g) || []).length !== 1 || !/\bgSunVis1?\s*\(/.test(vs.text))
    return null;
  const type = /->\s*(\w+)/.exec(vs.ret)?.[1];
  if (!type) return null;
  for (const m of code.matchAll(/\bfn\s+(\w+)\s*\(/g)) {
    const b = body(code, 'fragment', m);
    if (b && new RegExp(`^\\s*\\w+\\s*:\\s*${type}\\s*$`).test(b.args) && b.text.length > fs.text.length) fs = b;
  }
  const sm = new RegExp(`struct\\s+${type}\\s*\\{([^}]*)\\}`).exec(code);
  if (!sm) return null;
  const fields = splitArgs(sm[1].replace(/\/\/.*$/gm, '')).map((f) => {
    const k = /(\w+)\s*:\s*([\w<>]+)\s*$/.exec(f);
    return k && { name: k[1], type: k[2].replace(/^vec(\d)<f32>$/, 'vec$1f'), pos: /builtin\s*\(\s*position/.test(f) };
  });
  if (fields.some((f) => !f)) return null;
  const inp = /(\w+)\s*:\s*(\w+)/.exec(fs.args);
  if (!inp || inp[2] !== type) return null;
  const v = inp[1];
  const c0 = vs.text.search(/\bgSunVis1?\s*\(/),
    call = vs.text.slice(c0, close(vs.text, vs.text.indexOf('(', c0) + 1));
  const held = new RegExp(`(?:let|var)\\s+(\\w+)\\s*(?::\\s*f32\\s*)?=\\s*gSunVis1?\\s*\\(`).exec(vs.text)?.[1];
  const alias = held && defOf(vs.text, held) === call && uses(vs.text, held) === 2 ? held : null;
  const carries = (a) => a === call || (alias !== null && a === alias);
  const given = {};
  const rm = new RegExp(`return\\s+${type}\\s*\\(`).exec(vs.text);
  if (rm) {
    const r0 = rm.index + rm[0].length,
      args = splitArgs(vs.text.slice(r0, close(vs.text, r0) - 1));
    if (args.length !== fields.length) return null;
    fields.forEach((f, i) => {
      given[f.name] = args[i];
    });
  } else {
    const ov = new RegExp(`var\\s+(\\w+)\\s*:\\s*${type}\\s*;`).exec(vs.text)?.[1];
    if (!ov) return null;
    for (const m of vs.text.matchAll(new RegExp(`(?<![\\w.])${ov}\\.(\\w+)(?:\\.(\\w))?\\s*=\\s*([^;]*);`, 'g'))) {
      const k = m[2] ? `${m[1]}.${COMP[m[2]]}` : m[1];
      if (k in given) return null;
      given[k] = m[3].trim();
    }
  }
  let field = null,
    comp = null;
  for (const f of fields) {
    const a = given[f.name];
    if (a !== undefined && carries(a) && f.type === 'f32') {
      field = f.name;
      break;
    }
    for (const k of 'xyzw')
      if (given[`${f.name}.${k}`] !== undefined && carries(given[`${f.name}.${k}`])) {
        field = f.name;
        comp = k;
      }
    if (field) break;
    const vm = a && /^vec([234])(?:f|<f32>)\s*\((.*)\)$/s.exec(a);
    if (!vm || close(a, a.indexOf('(') + 1) !== a.length) continue;
    const parts = splitArgs(vm[2]),
      n = +vm[1];
    parts.forEach((q, k) => {
      if (!carries(q)) return;
      let c = -1;
      if (parts.length === n) c = k;
      else if (parts.length === 2) c = k === 1 ? n - 1 : 0;
      if (c >= 0) {
        field = f.name;
        comp = 'xyzw'[c];
      }
    });
    if (field) break;
  }
  if (!field) return null;
  const vecs = fields.filter((f) => !f.pos && f.type === 'vec3f');
  const om = new RegExp(`\\bgOutA?L?\\s*\\(`).exec(fs.text);
  const oargs = om
    ? splitArgs(fs.text.slice(om.index + om[0].length, close(fs.text, om.index + om[0].length) - 1))
    : [];
  const wf = vecs.find((f) => oargs.slice(1, 4).includes(`${v}.${f.name}`)) || vecs[0];
  if (!wf) return null;
  const base = `${v}\\.${field}`,
    target = `${v}.${field}${comp ? '.' + comp : ''}`;
  const names = comp
    ? Object.keys(COMP)
        .filter((k) => COMP[k] === comp)
        .join('')
    : '';
  const re = new RegExp(`(?<![\\w.])${base}${comp ? `\\.[${names}]` : ''}(?![\\w])`, 'g');
  if (!re.test(fs.text)) return null;
  re.lastIndex = 0;
  if (comp)
    for (const m of fs.text.matchAll(new RegExp(`(?<![\\w.])${base}\\.(\\w{2,})`, 'g')))
      if ([...m[1]].some((k) => COMP[k] === comp)) return null;
  if (comp && new RegExp(`(?<![\\w.])${base}(?![\\w.])`).test(fs.text)) return null;
  if (new RegExp(`[(,]\\s*${v}\\s*[,)]`).test(fs.text)) return null;
  if (new RegExp(`${re.source}\\s*[-+*/]?=[^=]`).test(fs.text)) return null;
  const wsrc = given[wf.name];
  if (!wsrc || !/^\w+$/.test(wsrc)) return null;
  const inner = call.slice(call.indexOf('(') + 1, -1).trim();
  const def = (/^\w+$/.test(inner) && defOf(vs.text, inner)) || inner;
  if (!uses(def, wsrc)) {
    const wd = /^vec3f\s*\((.*)\)$/s.exec(defOf(vs.text, wsrc) || ''),
      wa = wd && splitArgs(wd[1]);
    const root = wa && wa.length === 3 && /^(\w+)\.x$/.exec(wa[0])?.[1];
    if (!root || wa[2] !== `${root}.y` || !uses(def, root)) return null;
  }
  const ftext = `\n  let vk_turf = vk_turfShadow(${v}.${wf.name}, ${target});` + fs.text.replace(re, 'vk_turf');
  const vtext = vs.text.slice(0, c0) + `vk_turfVertex(${inner})` + vs.text.slice(c0 + call.length);
  const edits = [
    [vs.start, vs.end, vtext],
    [fs.start, fs.end, ftext],
  ].sort((a, b) => b[0] - a[0]);
  for (const [a, b, t] of edits) code = code.slice(0, a) + t + code.slice(b);
  return code;
}

const DEBUG_OUT = /* wgsl */ `
fn vk_dbgOut(c: vec3f, p: vec3f, share: f32) -> vec3f {
  if (vk_DEBUG && frame.viewKind == 0.0) { return vk_shadowDebug(c, p, share); }
  return c;
}
fn vk_o1(c: vec3f, p: vec3f, q: vec3f) -> SurfaceOut { return makeOutput(vk_dbgOut(c, p, -1.0), p, q); }
fn vk_o2(c: vec3f, a: f32, p: vec3f, q: vec3f, r: f32) -> SurfaceOut { return makeOutputEx(vk_dbgOut(c, p, -1.0), a, p, q, r); }
fn vk_o3(c: vec3f, a: f32, p: vec3f, q: vec3f, r: f32, s: f32) -> SurfaceOut { return makeOutputLit(vk_dbgOut(c, p, s), a, p, q, r, s); }
`;
const routeOut = (s) =>
  s
    .replace(/(?<![\w.])makeOutput\s*\(/g, 'vk_o1(')
    .replace(/(?<![\w.])makeOutputEx\s*\(/g, 'vk_o2(')
    .replace(/(?<![\w.])makeOutputLit\s*\(/g, 'vk_o3(');

const SHEET = /canopy|drape|sheet|carpet|sward/i;
const FLOOR = /ground|floor|cover/i;

export function rewrite(o) {
  let code = o.code,
    shim = o.shim,
    turf = null,
    why = null;
  const label = String(o.label || ''),
    name = label.slice(label.indexOf('/') + 1);
  const sheet = SHEET.test(name);
  if (shim && !o.shadow && (sheet || FLOOR.test(name))) {
    const calls = (code.match(/(?<![\w.])gSunVis1?\s*\(/g) || []).length,
      vs = body(code, 'vertex');
    if (!calls) why = 'no gSunVis call';
    else {
      const t = perPixelTurf(code);
      if (t) {
        code = t;
        turf = 'moved to pixels';
      } else if (vs && !/@compute/.test(code) && /(?<![\w.])gSunVis\s*\(/.test(code) && perFragmentOnly(code)) {
        code = code.replace(/(?<![\w.])gSunVis\s*\(/g, 'vk_turfAt(');
        turf = 'already per pixel';
      } else why = sheet ? 'unrecognised pattern' : 'left per vertex';
    }
  }
  let debug = false;
  if (shim && /makeOutput/.test(shim) && !/makeOutput/.test(code)) {
    shim = routeOut(shim) + DEBUG_OUT;
    debug = true;
  } else if (
    !shim &&
    /makeOutput/.test(code) &&
    !/\b(shade|lightSurface|shadeColor)\s*\(/.test(code) &&
    !/fn\s+makeOutput/.test(code) &&
    !/water/.test(label)
  ) {
    code = routeOut(code) + DEBUG_OUT;
    debug = true;
  }
  return { code, shim, turf, why, debug };
}

function perFragmentOnly(code) {
  const fns = new Map();
  for (const m of code.matchAll(/\bfn\s+(\w+)\s*\(/g)) fns.set(m[1], body(code, 'x', m)?.text || '');
  const vs = /@vertex\s+fn\s+(\w+)/.exec(code)?.[1];
  if (!vs) return false;
  const seen = new Set([vs]),
    todo = [vs];
  while (todo.length)
    for (const w of (fns.get(todo.pop()) || '').match(/\w+(?=\s*\()/g) || []) {
      if (w === 'gSunVis' || w === 'gSunVis1') return false;
      if (fns.has(w) && !seen.has(w)) {
        seen.add(w);
        todo.push(w);
      }
    }
  return true;
}

function hookPipelines(E) {
  const build = E.pipeline,
    log = (E.shadowHooks = { applied: false, turf: {}, skipped: {}, debug: 0, failed: [], replaced: [] });
  if (typeof build !== 'function') return;
  E.pipeline = async (o, extra) => {
    if (typeof o.code !== 'string' || (o.pass || 'opaque') !== 'opaque' || o.shadowOnly) return build(o, extra);
    let r;
    try {
      r = rewrite(o);
    } catch (e) {
      log.failed.push(o.label + ': ' + e.message);
      return build(o, extra);
    }
    if (r.why) log.skipped[o.label] = r.why;
    if (!r.turf && !r.debug) return build(o, extra);
    try {
      const out = await build({ ...o, code: r.code, ...(r.shim && { shim: r.shim }) }, extra);
      if (r.turf) {
        log.turf[o.label] = r.turf;
        log.applied = true;
        delete log.skipped[o.label];
      }
      if (r.debug) log.debug++;
      return out;
    } catch (e) {
      log.failed.push(o.label + ': ' + String(e.message || e).slice(0, 300));
      return build(o, extra);
    }
  };
}

function settleHooks(E) {
  const H = E.shadowHooks;
  if (!H) return;
  if (E.shadows.stats) E.shadows.stats.hooks = H;
  const note = Object.entries(H.skipped)
    .filter(([, w]) => w === 'unrecognised pattern')
    .map(([k, w]) => `${k} (${w})`)
    .concat(H.failed);
  const bridged = (E.draws || []).some((d) => d.shim && (d.slot || d.owner || '').startsWith('grass'));
  if (!H.applied && bridged && !note.length) note.push('no turf sheet recognised among the grass draws');
  console.info(
    '[shadows] per-pixel turf shadows: ' +
      (Object.entries(H.turf)
        .map(([k, w]) => `${k} ${w}`)
        .join(', ') || 'none'),
  );
  if (note.length) E.host?.warn?.('[shadows] turf shadow hook not applied: ' + note.join('; '));
  if (!H.applied || note.length || Object.values(H.skipped).includes('left per vertex')) return;
  for (const h of E.hooks || []) {
    if (h.stage !== 'afterOpaque' || !/^trees[^/]*\/.*ground-?shadow/i.test(h.name || '') || h.enabled === false)
      continue;
    const P = E.host?.params?.values || {};
    let on = true;
    Object.defineProperty(h, 'enabled', {
      configurable: true,
      enumerable: true,
      get: () => on && (P['light.turfShadow'] ?? 1) < 1,
      set(v) {
        on = v !== false;
      },
    });
    H.replaced.push(h.name);
  }
}

export async function install(E) {
  state = { E, ready: false, ref: new Float32Array(6).fill(0.5) };
  if (!E.shadows?.dyn) return;
  hookPipelines(E);
  E.light.textures.vk_tSh1 = E.shadows.dyn.array;
  const pending = makeBounds(E).catch((e) => {
    console.warn('shadow bounds off: ' + e.message);
    return null;
  });
  let B = null;
  const late = async () => {
    B = await pending;
    if (B) {
      E.dfgHost = { layer: E.shadows.count, size: E.shadows.size / CELL };
      state.B = B;
      state.ref = B.ref;
      state.ready = true;
      E.light.textures.vk_tSh0 = B.view;
      E.rebind();
    }
    try {
      settleHooks(E);
    } catch (e) {
      console.warn('shadow hooks: ' + e.message);
    }
    try {
      E.shadows.prefit?.((E.host.width || 16) / (E.host.height || 9));
    } catch (e) {
      console.warn('shadow prefit: ' + e.message);
    }
  };
  late.label = 'shadow.fit';
  E.lateInit.push(late);
  E.modules.push({
    name: 'host.shadowfit',
    beforeOpaque(f, F, draws) {
      if (!E.skip?.has('host.shadows')) E.shadows.drawDynamic(f.encoder, F, draws);
    },
    terrainChanged() {
      E.shadows.terrainChanged?.();
    },
    dispose() {
      B?.dispose();
    },
  });
}

export const WGSL = /* wgsl */ `
fn vk_lspace(p: vec3f) -> vec3f {
  return vec3f(dot(vk_L.ext[0].xyz, p), dot(vk_L.ext[1].xyz, p), dot(vk_L.ext[2].xyz, p) + vk_L.ext[2].w);
}
fn vk_cuv(i: i32, q: vec3f) -> vec3f { let m = vk_L.ext[3 + i]; return vec3f(q.xy * m.xy + m.zw, q.z); }
fn vk_cascUV(i: i32, p: vec3f) -> vec3f { return vk_cuv(i, vk_lspace(p)); }
fn vk_cascEdge(c: vec3f) -> f32 { let e = abs(c.xy - 0.5); return max(e.x, e.y); }
fn vk_next(q: vec3f, start: i32) -> i32 {
  let n = i32(vk_L.shadow.x);
  for (var i = start; i < 6; i++) {
    if (i >= n) { break; }
    if (vk_L.cascInfo[i].w > 0.5 && vk_cascEdge(vk_cuv(i, q)) < 0.485) { return i; }
  }
  return -1;
}
fn vk_pick(p: vec3f) -> i32 { return vk_next(vk_lspace(p), 0); }
fn vk_cmp(i: i32, uv: vec2f, z: f32) -> f32 { return textureSampleCompareLevel(vk_tShadow, vk_sCmp, uv, i, z); }
fn vk_recv(i: i32, q: vec3f, nl3: vec3f) -> vec3f {
  let ts = vk_L.cascInfo[i].x; let k = ts * (0.8 + 1.4 * (1.0 - abs(nl3.z)));
  var c = vk_cuv(i, q + vec3f(nl3.xy * k, 0.0));
  c.z = clamp(q.z + (ts * 0.6 - nl3.z * k) / vk_L.cascInfo[i].y, 0.0, 1.0);
  return c;
}
fn vk_tap4(i: i32, c: vec3f, o: vec2f) -> f32 {
  let b = vec2f(-o.y, o.x);
  return 0.25 * (vk_cmp(i, c.xy + o, c.z) + vk_cmp(i, c.xy - o, c.z) + vk_cmp(i, c.xy + b, c.z) + vk_cmp(i, c.xy - b, c.z));
}
fn vk_bounds(i: i32, c: vec3f) -> vec4f {
  let n = vk_L.shx[4].w;
  let b = textureLoad(vk_tSh0, clamp(vec2i(c.xy * n), vec2i(0), vec2i(i32(n) - 1)), i, 0);
  let z0 = vk_L.shx[3 + i / 4][i % 4];
  let m = (c.z - z0) * vk_L.cascInfo[i].y;
  let pad = abs(b) * 0.0015 + 0.004;
  return b + vec4f(pad.x, -pad.y, pad.z, -pad.w) - m;
}
fn vk_depthAt(i: i32, t: vec2f, N: f32) -> f32 {
  return textureLoad(vk_tShadow, clamp(vec2i(t), vec2i(0), vec2i(i32(N) - 1)), i, 0);
}
fn vk_slope(i: i32, nl3: vec3f) -> vec2f {
  let info = vk_L.cascInfo[i];
  return clamp(nl3.xy / max(-nl3.z, 0.2), vec2f(-3.0), vec2f(3.0)) * vec2f(-1.0, 1.0) * (info.x / info.y);
}
fn vk_spin(p: vec3f) -> vec2f { let a = frameNoise(vk_px(p)) * 6.2832; return vec2f(cos(a), sin(a)); }
const vk_ROT = mat2x2f(-0.73736, 0.67549, -0.67549, -0.73736);

fn vk_dyn(i: i32, q: vec3f, nl3: vec3f, dir: vec2f, taps: i32) -> f32 {
  let D = vk_L.shx[2];
  if (((u32(D.z) >> u32(i)) & 1u) == 0u) { return 1.0; }
  let m = vk_L.shx[1]; let k = D.x * 1.5;
  let uv = (q.xy + nl3.xy * k) * m.xy + m.zw;
  if (any(uv < vec2f(0.002)) || any(uv > vec2f(0.998))) { return 1.0; }
  let vkG = vec2u(uv * 16.0);
  if (((u32(vk_L.ext[12u + (vkG.y >> 2u)][vkG.y & 3u]) >> vkG.x) & 1u) != 0u) { return 1.0; }
  let z = clamp(q.z + (D.x - nl3.z * k) / vk_L.cascInfo[i].y, 0.0, 1.0);
  let n = select(select(4, 8, vk_L.shx[6].x > 0.5), 1, taps <= 1);
  var o = select(dir * (1.2 * D.y * vk_L.shadow.z), vec2f(0.0), n == 1); var s = 0.0;
  for (var t = 0; t < n; t++) {
    s += textureSampleCompareLevel(vk_tSh1, vk_sCmp, uv + o * select(1.0, 0.6 + 0.8 * f32(t) / 8.0, n > 4), 0, z);
    o = select(vec2f(-o.y, o.x), vk_ROT * o, n > 4);
  }
  return s / f32(n);
}

fn vk_tap(i: i32, q: vec3f, nl3: vec3f, p: vec3f, taps: i32) -> f32 {
  let c = vk_recv(i, q, nl3);
  let info = vk_L.cascInfo[i]; let ts = info.x; let tx = vk_L.shadow.y; let K = vk_L.shx[0];
  let main = frame.viewKind == VIEW_MAIN;
  let dir0 = select(vec2f(0.92, 0.39), vk_spin(p), main && taps > 1);
  var vis = 1.0;
  let foot = distance(p, frame.mainCamPos) * frame.mainPixelAngle / ts;
  let rmin = clamp(max(0.85 * vk_L.shadow.z * K.x, 0.55 * foot), 0.6, 6.0);
  var B = vec4f(30.0, -30.0, 30.0, -30.0);
  if (K.z > 0.5 && taps > 1) { B = vk_bounds(i, c); }
  if (B.z > 0.0) {
    let sun = vk_L.ext[0].w;
    let rmax = clamp(min(K.y, B.z * sun) / ts, rmin, vk_L.shx[5].x);
    let slope = vk_slope(i, nl3);
    let lift = (abs(slope.x) + abs(slope.y)) * info.y * rmax + ts;
    let near = rmax < 7.5;
    let hi = select(B.z, B.x, near); let lo = select(B.w, B.y, near);
    if (lo > lift) { vis = 0.0; }
    else if (hi > 0.0) {
      let N = 1.0 / tx; let pc = c.xy * N;
      let full = taps > 4;
      var rad = rmin; var n = 1; var spread = 0.0;
      if (taps > 1) {
        let hq = vk_L.shx[6].x;
        var nb = select(select(1, 4, hq > 0.5), select(select(6, 8, rmax > 8.0), select(10, 16, rmax > 8.0), hq > 0.5), full);
        if (rmax <= rmin * 1.25) { nb = 0; }
        var bs = 0.0; var bn = 0.0; var bd = dir0.yx;
        for (var k = 0; k < nb; k++) {
          let o = bd * (sqrt(f32(k) / f32(nb)) * rmax); bd = vk_ROT * bd;
          let d = vk_depthAt(i, pc + o, N) - (c.z + max(dot(o, slope), 0.0));
          if (d > 0.0) { bs += d; bn += 1.0; }
        }
        var dist = bs / max(bn, 1.0) * info.y;
        if (!full && bn <= 0.0) { dist = hi * 0.5; }
        rad = clamp(dist * sun / ts, rmin, select(max(rmin, min(rmax, select(10.0, 16.0, hq > 0.5))), rmax, full));
        n = select(select(4, 8, hq > 0.5), select(select(8, 12, rad > 2.5), 16, rad > 7.0), full);
        if (full && hq > 0.5) { n = select(select(12, 20, rad > 2.5), select(28, 40, hq > 1.5), rad > 7.0); }
        if (full && nb > 0 && bn <= 0.0) {
          n = select(select(1, 4, near), select(4, 8, rmax > 8.0), hq > 0.5);
          rad = select(rmin, mix(rmin, rmax, 0.5), hq > 0.5);
        }
        spread = select(0.0, rad, n > 1);
      }
      var dir = dir0; var s = 0.0; let inv = 1.0 / f32(n);
      for (var k = 0; k < n; k++) {
        let o = dir * (sqrt((f32(k) + 0.5) * inv) * spread); dir = vk_ROT * dir;
        s += vk_cmp(i, c.xy + o * tx, c.z + max(dot(o, slope), 0.0));
      }
      vis = s * inv;
    }
  }
  if (vis > 0.0) { vis *= vk_dyn(i, q, nl3, dir0, taps); }
  return vis;
}

fn vk_shadow(p: vec3f, n: vec3f, taps: i32) -> f32 {
  if (vk_L.shadow.w <= 0.0) { return 1.0; }
  let q = vk_lspace(p);
  var i = vk_next(q, 0); if (i < 0) { return 1.0; }
  let nl3 = vec3f(dot(vk_L.ext[0].xyz, n), dot(vk_L.ext[1].xyz, n), dot(vk_L.ext[2].xyz, n));
  let w = (vk_cascEdge(vk_cuv(i, q)) - 0.45) / 0.035;
  var j = i; var count = 1;
  if (taps > 1 && w > 0.0) {
    j = vk_next(q, i + 1);
    if (taps > 4 && frame.viewKind == VIEW_MAIN) { count = 2; }
    else if (frameNoise(vk_px(p) + vec2f(17.0, 31.0)) < w) { if (j < 0) { return 1.0; } i = j; }
  }
  var v = 0.0;
  for (var k = 0; k < count; k++) {
    var r = 1.0;
    if (i >= 0) { r = vk_tap(i, q, nl3, p, taps); }
    v = select(r, mix(v, r, w), k == 1);
    i = j;
  }
  return mix(1.0, v, vk_L.shadow.w);
}
fn sunShadow(p: vec3f, n: vec3f) -> f32 { return vk_shadow(p, n, select(4, 8, frame.viewKind == VIEW_MAIN)); }
fn sunShadowFast(p: vec3f) -> f32 {
  if (vk_L.shadow.w <= 0.0) { return 1.0; }
  let q = vk_lspace(p); let i = vk_next(q, 0); if (i < 0) { return 1.0; }
  let c = vk_recv(i, q, vec3f(0.0));
  var v = vk_cmp(i, c.xy, c.z);
  let fp = vk_L.shx[6].y;
  if (fp > 0.0 && vk_L.shx[0].z > 0.5 && frame.viewKind == VIEW_MAIN) {
    let B = vk_bounds(i, c);
    if (B.z > 0.0 && B.w < 0.3) {
      let info = vk_L.cascInfo[i]; let tx = vk_L.shadow.y; let N = 1.0 / tx;
      let sun = vk_L.ext[0].w * fp;
      let rmax = clamp(min(vk_L.shx[0].y, B.z * sun) / info.x, 1.0, vk_L.shx[5].x);
      let a = vkHash2(vec2i(floor(p.xz * 97.0))) * 6.2832;
      var dir = vec2f(cos(a), sin(a)); var bs = 0.0; var bn = 0.0;
      for (var k = 0; k < 4; k++) {
        let d = vk_depthAt(i, c.xy * N + dir * (rmax * (0.15 + 0.25 * f32(k))), N) - c.z;
        if (d > 0.0) { bs += d; bn += 1.0; }
        dir = vk_ROT * dir;
      }
      let dist = select(B.z * 0.6, bs / max(bn, 1.0) * info.y, bn > 0.0);
      let rad = clamp(dist * sun / info.x, 1.0, rmax);
      if (rad > 1.5) {
        var s = v; dir = dir.yx;
        for (var k = 0; k < 8; k++) {
          s += vk_cmp(i, c.xy + dir * (sqrt((f32(k) + 0.5) / 8.0) * rad * tx), c.z); dir = vk_ROT * dir;
        }
        v = s / 9.0;
      }
    }
  }
  return mix(1.0, v * vk_dyn(i, q, vec3f(0.0), vec2f(0.0), 1), vk_L.shadow.w);
}

var<private> vk_lastVis: f32 = -1.0;
fn vk_turfVertex(p: vec3f) -> f32 {
  if (vk_L.shx[0].w >= 1.0) { return 1.0; }
  return sunShadowFast(p + frame.sunDir * 0.03);
}
fn vk_turfAt(p: vec3f) -> f32 {
  let v = vk_shadow(p + frame.sunDir * 0.03, vec3f(0.0, 1.0, 0.0), select(4, 8, frame.viewKind == VIEW_MAIN));
  vk_lastVis = v;
  let e = frame.mainCamPos - p; let d = max(length(e), 1e-3);
  return mix(v, 1.0, vk_L.shx[5].w * smoothstep(0.45, 0.95, e.y / d) * smoothstep(15.0, 40.0, d));
}
fn vk_turfShadow(w: vec3f, coarse: f32) -> f32 {
  let k = vk_L.shx[0].w; if (k <= 0.0) { return coarse; }
  let g = terrainHeight(w.xz);
  let foot = distance(w, frame.mainCamPos) * frame.mainPixelAngle;
  let y = g + clamp((w.y - g) * 0.5, 0.0, 0.25) + 0.22 + min(foot * 0.5, 0.1);
  let v = mix(coarse, vk_turfAt(vec3f(w.x, y, w.z)), k);
  vk_lastVis = mix(coarse, vk_lastVis, k); return v;
}
fn vk_shadowDebug(c: vec3f, p: vec3f, share: f32) -> vec3f {
  let m = i32(vk_L.misc.x); if (m != 4 && m != 9) { return c; }
  let k = 1.0 / max(frame.exposure, 1e-3);
  var v = vk_lastVis;
  if (v < 0.0) {
    if (share >= 0.0) { v = saturate(share * 1.6); } else {
      v = sunShadowFast(p + frame.sunDir * 0.5 + vec3f(0.0, 0.1, 0.0));
    }
  }
  if (m == 4) { return vec3f(v) * k; }
  var pal = array<vec3f, 6>(vec3f(1, 0.2, 0.2), vec3f(0.2, 1, 0.2), vec3f(0.2, 0.4, 1), vec3f(1, 1, 0.2), vec3f(1, 0.2, 1), vec3f(0.2, 1, 1));
  let i = vk_pick(p); if (i < 0) { return vec3f(0.1) * k; } return pal[i] * (0.3 + 0.7 * v) * k;
}
`;
