//
//
//
import PLAN from './brisk-pipes-shave-plan.js';
import { boldPatch } from '../../parts/terrain/boldrock.js';
import { texHook } from '../tex/hooks.js';

import { giPatch, giGate } from '../gi/patch.js';
export function hash(s) {
  let a = 0x811c9dc5 | 0,
    b = 0x9e3779b9 | 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul(b + c, 0x85ebca6b) ^ (b >>> 13);
  }
  return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36) + '.' + s.length.toString(36);
}
//
export function splice(code, ops) {
  const o = [];
  let c = 0;
  for (let i = 0; i < ops.length; i++) {
    const v = ops[i];
    if (typeof v === 'string') o.push(v);
    else if (typeof v === 'number') {
      o.push(code.slice(c, c + v));
      c += v + ops[++i];
    } else o.push(code.slice(v[0], v[0] + v[1]));
  }
  o.push(code.slice(c));
  return o.join('');
}
export function rewrite(code, plan = PLAN, h = hash(code)) {
  const m = plan[h];
  if (!m) return null;
  const o = splice(code, m[1]);
  return hash(o) === m[0] ? o : null;
}

//
//
const PLAIN =
  /^(gi(\.quality)?|brisk(\..*)?|swift\.(pipes|guard|cache)|nooverlap|noprefetch|capture|paused|w|h|samples|scene|expose|prof|t|autoplay|fps)$/;
export function contentFlags(query) {
  const o = new Map();
  for (const [k, v] of query) if (!PLAIN.test(k) && !(k === 'seed' && +v === 1) && !o.has(k)) o.set(k, v);
  return new URLSearchParams([...o].sort((a, b) => (a[0] < b[0] ? -1 : 1))).toString();
}
function aside(query, o) {
  if (globalThis.__swiftRecPipes || globalThis.__briskShaveOff) return 'recording';
  if (query.get('brisk.shave') === '0' || query.get('brisk') === '0') return 'off';
  if (o.baking) return 'baking';
  if (o.quality === 'ref' || query.get('q') === 'ref') return 'ref';
  if (o.isolate || o.debug || query.has('isolate')) return 'isolate';
  if (query.get('brisk.shave') !== '1') {
    const f = contentFlags(query),
      b = PLAN['@q'] || '';
    if (f !== b) return `query '${f}' differs from the baked '${b}'`;
  }
  return '';
}

//
//
export const FINAL = PLAN['@at'] === 'final';
const LOW = new WeakMap();
export function lowShave(dev) {
  if (!FINAL || LOW.has(dev) || globalThis.__swiftRecPipes || globalThis.__briskShaveOff) return;
  const keys = Object.keys(PLAN).filter((k) => k[0] !== '@'),
    lens = new Set(keys.map((h) => parseInt(h.split('.')[2], 36)));
  const nat = {};
  for (const k of [
    'createShaderModule',
    'createRenderPipeline',
    'createComputePipeline',
    'createRenderPipelineAsync',
    'createComputePipelineAsync',
  ])
    nat[k] = dev[k].bind(dev);
  const made = new WeakMap(),
    memo = new Map(),
    L = { S: null };
  LOW.set(dev, L);
  const orig = (r) => {
    if (!r.o) {
      r.o = nat.createShaderModule({ code: r.code, label: r.label });
      L.S.fallbacks++;
    }
    return r.o;
  };
  dev.createShaderModule = (d) => {
    const code = d && d.code;
    if (!L.S || typeof code !== 'string' || !lens.has(code.length)) return nat.createShaderModule(d);
    let out = null;
    try {
      const h = hash(code);
      if (memo.has(h)) out = memo.get(h);
      else {
        out = rewrite(code, PLAN, h);
        memo.set(h, out);
      }
    } catch {
      out = null;
    }
    if (!out) return nat.createShaderModule(d);
    const m = nat.createShaderModule({ ...d, code: out }),
      r = { code, label: d.label };
    made.set(m, r);
    L.S.applied++;
    const info = m.getCompilationInfo.bind(m);
    m.getCompilationInfo = async () => {
      const i = await info();
      return i.messages.some((x) => x.type === 'error') ? orig(r).getCompilationInfo() : i;
    };
    return m;
  };
  const ST = ['compute', 'vertex', 'fragment'];
  const touched = (d, all) =>
    L.S &&
    d &&
    ST.some((s) => {
      const r = d[s] && made.get(d[s].module);
      return r && (all || r.o);
    });
  const swap = (d, all) => {
    const o = { ...d };
    for (const s of ST) {
      const r = d[s] && made.get(d[s].module);
      if (r && (all || r.o)) o[s] = { ...d[s], module: orig(r) };
    }
    return o;
  };
  for (const k of ['createRenderPipelineAsync', 'createComputePipelineAsync'])
    dev[k] = (d) => {
      if (!touched(d, true)) return nat[k](d);
      return nat[k](touched(d) ? swap(d) : d).catch(() => nat[k](swap(d, true)));
    };
  for (const k of ['createRenderPipeline', 'createComputePipeline']) dev[k] = (d) => nat[k](touched(d) ? swap(d) : d);
}

export function briskShave(dev, query, options = {}) {
  giGate(query, options, dev);
  texHook(dev, query, options, boldPatch);
  //
  if (!globalThis.__swiftRecPipes && !globalThis.__briskShaveOff) {
    const mk = dev.createShaderModule.bind(dev),
      done = new Map();
    dev.createShaderModule = (d) => {
      const c = d && d.code;
      if (typeof c !== 'string') return mk(d);
      let o = done.get(c);
      if (o === undefined) {
        try {
          o = boldPatch(c);
        } catch {
          o = c;
        }
        done.set(c, o);
      }
      return mk(o === c ? d : { ...d, code: o });
    };
  }
  const keys = Object.keys(PLAN).filter((k) => k[0] !== '@');
  const S = ((globalThis.__briskStats ||= {}).shave = { on: false, planned: keys.length, applied: 0, fallbacks: 0 });
  const why = keys.length ? aside(query, options || {}) : 'no plan';
  if (why) {
    S.why = why;
    return;
  }
  if (FINAL) {
    const L = LOW.get(dev);
    if (!L) {
      S.why = 'no low layer';
      return;
    }
    S.on = true;
    S.final = 1;
    L.S = S;
    return;
  }
  S.on = true;
  const lens = new Set(keys.map((h) => parseInt(h.split('.')[2], 36)));
  const nat = {};
  for (const k of [
    'createShaderModule',
    'createRenderPipeline',
    'createComputePipeline',
    'createRenderPipelineAsync',
    'createComputePipelineAsync',
  ])
    nat[k] = dev[k].bind(dev);
  const made = new WeakMap(),
    memo = new Map();
  const orig = (r) => {
    if (!r.o) {
      r.o = nat.createShaderModule({ code: r.code, label: r.label });
      S.fallbacks++;
    }
    return r.o;
  };
  dev.createShaderModule = (d) => {
    const code = d && d.code;
    if (typeof code !== 'string' || !lens.has(code.length)) return nat.createShaderModule(d);
    let out = null;
    try {
      const h = hash(code);
      if (memo.has(h)) out = memo.get(h);
      else {
        out = rewrite(code, PLAN, h);
        memo.set(h, out);
      }
    } catch {
      out = null;
    }
    if (!out) return nat.createShaderModule(d);
    const m = nat.createShaderModule({ ...d, code: out }),
      r = { code, label: d.label };
    made.set(m, r);
    S.applied++;
    const info = m.getCompilationInfo.bind(m);
    m.getCompilationInfo = async () => {
      const i = await info();
      return i.messages.some((x) => x.type === 'error') ? orig(r).getCompilationInfo() : i;
    };
    return m;
  };
  const ST = ['compute', 'vertex', 'fragment'];
  const touched = (d, all) =>
    ST.some((s) => {
      const r = d[s] && made.get(d[s].module);
      return r && (all || r.o);
    });
  const swap = (d, all) => {
    const o = { ...d };
    for (const s of ST) {
      const r = d[s] && made.get(d[s].module);
      if (r && (all || r.o)) o[s] = { ...d[s], module: orig(r) };
    }
    return o;
  };
  for (const k of ['createRenderPipelineAsync', 'createComputePipelineAsync'])
    dev[k] = (d) => {
      if (!d || !touched(d, true)) return nat[k](d);
      return nat[k](touched(d) ? swap(d) : d).catch(() => nat[k](swap(d, true)));
    };
  for (const k of ['createRenderPipeline', 'createComputePipeline'])
    dev[k] = (d) => nat[k](d && touched(d) ? swap(d) : d);
}
