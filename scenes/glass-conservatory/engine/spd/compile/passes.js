import { splitDecls } from '../../shader-merge.js';
import { HEAD } from '../../frame/base.js';
import { buffer, tex } from '../../gpu.js';

const GROUPS = [
  [
    'heirGlowSum',
    'heirCMeanY',
    'heirCHoldY',
    'heirCHoldX',
    'heirCMean0',
    'heirGlowSpread0',
    'heirGlowSpread',
    'meter1',
    'meter0',
    'le0',
    'dtilex',
    'dtile',
  ],
  ['heirDetSmooth', 'heirDetDown', 'dlow'],
  ['heirAccN', 'accum', 'heirCarry1'],
  ['heirJoinC', 'heirAccW', 'heirGlowSoft', 'heirCoarse', 'le2', 'le1', 'heirCarry2', 'heirCarryG'],
  ['heirDownC', 'heirCMeanX'],
];
const MAX_LEN = 6000,
  MAX_TEX = 12,
  MAX_UNI = 8,
  FILL = 4096;
const ID = /(?<![\w])(?<!\.\s*)[A-Za-z_]\w*/g;
const strip = (s) => s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '');
const BIND = /@group\((\d+)\)\s*@binding\((\d+)\)\s*(var<uniform>|var)\s+(\w+)\s*:\s*([^;]+);/g;
const FS = /@fragment\s+fn\s+fs\s*\(\s*(\w+)\s*:\s*FSOut\s*\)\s*->\s*(@location\(0\)\s*vec4f|\w+)\s*\{/g;
const norm = (t) => t.replace(/\s+/g, '').replace('vec4<f32>', 'vec4f');

const shadowed = (code, n) => new RegExp(`\\b(?:let|var|const)\\s+${n}\\b|[(,]\\s*${n}\\s*:`).test(code);

export function readPass(code, fmts) {
  if (typeof code !== 'string' || code.length > MAX_LEN || /@group\(1\)|hrJ/.test(code)) return null;
  let src = strip(code);
  if (
    /\btextureSample(Bias|Compare)?\s*\(|\bdpd[xy]|\bfwidth|\bdiscard\b|var\s*<\s*private|\boverride\b|\bdiagnostic\b|\benable\b/.test(
      src,
    )
  )
    return null;
  const binds = [];
  let ok = true;
  src = src.replace(BIND, (m, g, b, k, n, t) => {
    t = norm(t);
    let kind = null;
    if (g !== '0' || +b !== binds.length) ok = false;
    if (k !== 'var') {
      const a = /^array<vec4f,(\d+)>$/.exec(t);
      kind = t === 'PU' && n === 'P' ? 'P' : t === 'vec4f' || (a && a[1] * 16 <= FILL) ? 'u' : null;
    } else kind = t === 'texture_2d<f32>' ? 't' : t === 'sampler' ? 's' : null;
    if (!kind) ok = false;
    binds.push({ n, t, kind });
    return '';
  });
  if (!ok || !binds.some((b) => b.kind === 't')) return null;
  const all = [...src.matchAll(FS)];
  if (all.length !== 1) return null;
  const ret = all[0][2],
    one = ret[0] === '@';
  src = src.replace(FS, (m, a) => `fn hrJmain(${a}: FSOut) -> ${one ? 'vec4f' : ret} {`);
  if (/@(fragment|vertex|compute|group|binding)/.test(src)) return null;
  const D = splitDecls(src);
  if (!D) return null;
  const n = [].concat(fmts).length;
  let out = null;
  if (one) {
    if (n !== 1) return null;
  } else {
    const S = D.find((d) => d.name === ret && d.kind === 'str'),
      body = S && /^struct \w+ ?\{(.*)\}$/.exec(S.text)?.[1];
    if (body == null) return null;
    out = [];
    for (const f of body
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)) {
      const q = /^@location\( ?(\d+) ?\) ?(\w+) ?: ?vec4f$/.exec(f);
      if (!q || +q[1] !== out.length) return null;
      out.push(q[2]);
    }
    if (out.length !== n) return null;
  }
  const fns = D.filter((d) => d.kind === 'fn')
    .map((d) => d.text)
    .join('\n');
  if (binds.some((b) => b.kind !== 'P' && shadowed(fns, b.n))) return null;
  return { D, binds, out, n };
}

export function joinPasses(members) {
  const n = members[0].n,
    slots = [],
    at = new Map();
  const slot = (kind, t, k) => {
    const key = kind + t + k;
    if (!at.has(key)) {
      at.set(key, slots.length);
      slots.push({ kind, t });
    }
    return at.get(key);
  };
  const maps = members.map((M) => {
    const c = {};
    return M.binds.map((b) => {
      const key = b.kind + b.t;
      c[key] = (c[key] ?? -1) + 1;
      return slot(b.kind, b.t, c[key]);
    });
  });
  if (
    slots.filter((s) => s.kind === 't').length > MAX_TEX ||
    slots.filter((s) => s.kind === 'u' || s.kind === 'P').length > MAX_UNI
  )
    return null;
  const nameOf = (s) => (slots[s].kind === 'P' ? 'P' : 'hrJ' + s);
  const seen = new Map(),
    calls = [];
  let code = '';
  members.forEach((M, k) => {
    const ren = new Map([['hrJmain', 'hrJmain' + k]]);
    M.binds.forEach((b, i) => {
      const to = nameOf(maps[k][i]);
      if (to !== b.n) ren.set(b.n, to);
    });
    const sub = (t) => t.replace(ID, (w) => ren.get(w) || w);
    for (let changed = true; changed;) {
      changed = false;
      for (const d of M.D) {
        if (ren.has(d.name)) continue;
        const prev = seen.get(d.name);
        if (prev !== undefined && prev !== sub(d.text)) {
          ren.set(d.name, `${d.name}_j${k}`);
          changed = true;
        }
      }
    }
    for (const d of M.D) {
      const m = ren.get(d.name) || d.name;
      if (seen.has(m)) continue;
      const t = sub(d.text);
      seen.set(m, t);
      code += t + '\n';
    }
    calls.push(
      M.out
        ? `{ let hrJr = hrJmain${k}(i); return hrJOut(${M.out.map((f) => 'hrJr.' + f).join(', ')}); }`
        : `{ return hrJmain${k}(i); }`,
    );
  });
  let head = '@group(0) @binding(0) var<uniform> hrJsel: vec4f;\n',
    ret = '@location(0) vec4f';
  slots.forEach((s, i) => {
    head += `@group(0) @binding(${i + 1}) ${s.kind === 'u' || s.kind === 'P' ? 'var<uniform>' : 'var'} ${nameOf(i)}: ${s.t};\n`;
  });
  if (members[0].out) {
    head += `struct hrJOut { ${Array.from({ length: n }, (_, i) => `@location(${i}) o${i}: vec4f`).join(', ')} };\n`;
    ret = 'hrJOut';
  }
  const body = calls.map((c, k) => (k === calls.length - 1 ? c : `if (hrJsel.x == ${k}.0) ${c}`)).join('\n');
  return { code: head + code + `@fragment fn fs(i: FSOut) -> ${ret} {\n${body}\n}\n` + HEAD, slots, maps };
}

const handles = new WeakMap(),
  wrapped = new WeakSet();
function expand(d) {
  if (wrapped.has(d)) return;
  wrapped.add(d);
  const make = d.createBindGroup;
  d.createBindGroup = function (desc) {
    const H = handles.get(desc?.layout);
    return make.call(this, H ? H(desc) : desc);
  };
}

export function joinBuilder(pc, mk) {
  const r = pc.r,
    d = pc.d,
    tune = r.opts?.tune || {};
  if (tune.spd_passes === 0) return { hold: () => false, flush() {} };
  const groupOf = new Map();
  GROUPS.forEach((g, i) => g.forEach((n, k) => groupOf.set(n, [i, k])));
  const info = (pc.spdPasses = { groups: [], failed: 0 });
  let open = true,
    fillT,
    fillU;
  const held = [];
  const fill = (s) =>
    s.kind === 't'
      ? (fillT ||= tex(d, 1, 1, 'rgba16float', GPUTextureUsage.TEXTURE_BINDING).createView())
      : s.kind === 's'
        ? r.linSamp
        : s.kind === 'P'
          ? (pc._ub ||= { buffer: pc.ub })
          : (fillU ||= { buffer: d.createBuffer({ size: FILL, usage: GPUBufferUsage.UNIFORM }) });
  const alone = (h) => {
    const n0 = pc.jobs.length,
      was = pc.P[h.name];
    mk(h.name, h.code, h.fmts, h.blend);
    const O = pc.P[h.name];
    pc.P[h.name] = was === h.O ? h.O : was;
    Object.assign(h.O, O);
    pc.jobs.splice(n0)[0].then(() => {
      h.O.pipe = O.pipe;
      h.ok();
    }, h.no);
  };
  const build = (list) => {
    let J = null;
    try {
      if (list.length > 1) J = joinPasses(list.map((h) => h.M));
    } catch (e) {
      J = null;
    }
    if (!J) {
      list.forEach(alone);
      return;
    }
    const V = GPUShaderStage.FRAGMENT,
      label = 'spdPasses' + info.groups.length;
    let bl, jobs;
    d.pushErrorScope('validation');
    try {
      bl = d.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: V, buffer: { type: 'uniform' } },
          ...J.slots.map((s, i) => ({
            binding: i + 1,
            visibility: V,
            ...(s.kind === 't'
              ? { texture: { viewDimension: '2d' } }
              : s.kind === 's'
                ? { sampler: {} }
                : { buffer: { type: 'uniform' } }),
          })),
        ],
      });
      const layout = d.createPipelineLayout({ bindGroupLayouts: [bl] }),
        module = d.createShaderModule({ code: J.code, label }),
        pipes = new Map();
      jobs = list.map((h) => {
        const targets = [].concat(h.fmts).map((format) => ({ format, blend: h.blend })),
          key = JSON.stringify(targets);
        if (!pipes.has(key))
          pipes.set(
            key,
            d.createRenderPipelineAsync({
              label,
              layout,
              vertex: { module, entryPoint: 'vsFull' },
              fragment: { module, entryPoint: 'fs', targets },
            }),
          );
        return pipes.get(key);
      });
    } catch (e) {
      jobs?.forEach((j) => j.catch(() => {}));
      jobs = [Promise.reject(e)];
    } finally {
      d.popErrorScope().catch(() => {});
    }
    const names = list.map((h) => h.name);
    info.groups.push(names);
    queueMicrotask(() => {
      for (const n of names) r.broker?.spdAsked?.(n);
    });
    Promise.all(jobs).then(
      (P) => {
        const base = J.slots.map(fill);
        expand(d);
        list.forEach((h, k) => {
          const sel = {
              binding: 0,
              resource: { buffer: buffer(d, new Float32Array([k, 0, 0, 0]), GPUBufferUsage.UNIFORM) },
            },
            map = J.maps[k],
            handle = { label: h.name };
          handles.set(handle, (desc) => {
            const e = base.slice();
            for (const x of desc.entries) e[map[x.binding]] = x.resource;
            return { layout: bl, entries: [sel, ...e.map((resource, i) => ({ binding: i + 1, resource }))] };
          });
          h.O.bl = handle;
          h.O.pipe = P[k];
          h.ok();
        });
      },
      () => {
        info.failed++;
        info.groups.splice(info.groups.indexOf(names), 1);
        list.forEach(alone);
      },
    );
  };
  return {
    hold(name, code, fmts, blend) {
      if (!open || !groupOf.has(name)) return false;
      let M = null;
      try {
        M = readPass(code, fmts);
      } catch (e) {
        M = null;
      }
      if (!M) return false;
      const O = (pc.P[name] = { bl: null, names: M.binds.map((b) => b.n), g: 0, cache: new Map() });
      const h = {
        name,
        code,
        fmts,
        blend,
        M,
        O,
        key: groupOf.get(name)[0] + ':' + M.n + (M.out ? 's' : ''),
        rank: groupOf.get(name)[1],
      };
      pc.jobs.push(
        new Promise((ok, no) => {
          h.ok = ok;
          h.no = no;
        }),
      );
      held.push(h);
      return true;
    },
    flush() {
      open = false;
      const G = new Map();
      for (const h of held.splice(0)) {
        if (!G.has(h.key)) G.set(h.key, []);
        G.get(h.key).push(h);
      }
      for (const list of G.values()) build(list.sort((a, b) => a.rank - b.rank));
    },
  };
}
