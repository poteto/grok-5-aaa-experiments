import { MODULES } from './config.js';
import { LAYOUT } from '../../layout.js';
import { WORLD } from '../../../core/world.js';
import { layout, bg } from '../util.js';

const HEAD = /* wgsl */ `
struct MatIn { m: i32, P: vec3f, N: vec3f, V: vec3f, uv: vec2f, seed: f32, wear: f32, cav: f32, tint: vec3f, vao: f32, fp: f32,
  joint: f32, inst: bool, code: u32, q: vec2i };
var<private> gMatDebug: vec3f = vec3f(0.0);
fn matBlank(N: vec3f) -> Mat {
  var M: Mat; M.alb = vec3f(0.1); M.rough = 0.7; M.ao = 1.0; M.f0 = 0.035; M.filmR = 0.4; M.n = N; M.nc = N; return M;
}
`;
const refresh = (b, mod) => {
  b.mod = mod;
  if (mod.code) b.wgsl = mod.code(b);
  b.wgsl ||= '';
  b.hasMat = b.wgsl.includes(`fn ${mod.name}_mat(`);
};

function trimLegacy(src, rep) {
  let s = src;
  const has = (id) => rep.includes(id);
  const cutCase = (hdr, next) => {
    const i = s.indexOf(hdr);
    if (i < 0) return;
    const j = s.indexOf(next, i + hdr.length);
    if (j > i) s = s.slice(0, i) + s.slice(j);
  };
  if (has(0) && has(16)) {
    s = s.replace('let mat16 = m0 == 16; let m = select(m0, 0, mat16);', 'let mat16 = false; let m = m0;');
    s = s.replace('let rock = m == 0;', 'let rock = false;');
    s = s.replace('let steep = select(1.0, 0.0, m == 0);', 'let steep = 1.0;');
    cutCase('  case 0, 16: {', '  case 1: {');
    s = s
      .replace(/\bif\s*\(\s*rock\s*\)/g, 'if (false)')
      .replace(/\bif\s*\(\s*rock\s*&&\s*!mat16\s*\)/g, 'if (false)')
      .replace(/\bif\s*\(\s*mat16\s*\)/g, 'if (false)');
  }
  if (has(9)) {
    cutCase('  case 9: {', '  default: {');
    s = s.replace(/\bif\s*\(\s*m\s*==\s*9\s*\)/g, 'if (false)');
  }
  if (has(10)) {
    s = s.replace('if (m == 10 || m == 15) {', 'if (m == 15) {');
    s = s.replace('let weed = m == 15;', 'let weed = true;');
  }
  return s;
}

export function compose(legacy, ab, mode) {
  const { layers, mods } = STATE;
  const hdr =
    STATE.res
      .map(
        (r, i) =>
          `@group(2) @binding(${i}) ` +
          (r.type === 'u'
            ? `var<uniform> ${r.name}: ${r.wgsl};`
            : r.type === 's'
              ? `var<storage, read> ${r.name}: ${r.wgsl};`
              : `var ${r.name}: ${r.wgsl};`) +
          '\n',
      )
      .join('') +
    layers.map((l) => `const ${l.cname}: i32 = ${l.id};`).join('\n') +
    '\n' +
    mods
      .filter((b) => b.at !== undefined)
      .map((b) => `const ${b.mod.name}_AT: i32 = ${b.at};`)
      .join('\n') +
    '\n';
  const rep = [...new Set(mods.filter((b) => !b.mod.gate).flatMap((b) => b.mod.replace || []))];
  const call = 'm0, P, N, V, uvIn, seed, wear, cav, tint, vao, fp';
  const tests = rep
    .map((i) => `m0 == ${i}`)
    .concat(
      mods
        .filter((b) => b.mod.gate && b.mod.replace?.length)
        .map((b) => `(su.${b.mod.gate} > 0.5 && (${b.mod.replace.map((i) => `m0 == ${i}`).join(' || ')}))`),
    );
  const test = tests.length ? tests.join(' || ') : 'false';
  const old =
    mode === 'old'
      ? `if (fp > -1.0) { return matLegacy(${call}); }`
      : ab
        ? `if (su.matOn < 0.5) { return matLegacy(${call}); }`
        : '';
  const leg = !ab && mode !== 'old' ? trimLegacy(legacy, rep) : legacy;
  return (
    hdr +
    leg.replace('fn material(', 'fn matLegacy(') +
    HEAD +
    mods.map((b) => b.wgsl).join('\n') +
    `
fn material(m0: i32, P: vec3f, N: vec3f, V: vec3f, uvIn: vec2f, seed: f32, wear: f32, cav: f32, tint: vec3f, vao: f32, fp: f32) -> Mat {
  ${old}
  var I: MatIn; I.m = m0; I.P = P; I.N = N; I.V = V; I.uv = uvIn; I.seed = seed; I.wear = wear; I.cav = cav; I.tint = tint; I.vao = vao; I.fp = fp; I.inst = gInst;
  ${mods
    .filter((b) => b.prep)
    .map((b) => `${b.mod.name}_prep(I);`)
    .join(' ')}
  var M = matBlank(N);
  if (!(${test})) { M = matLegacy(${call}); }
  ${mods
    .filter((b) => b.hasMat)
    .map(
      (b) =>
        (b.mod.gate ? `if (su.${b.mod.gate} > 0.5) {` : '') + `M = ${b.mod.name}_mat(M, I);` + (b.mod.gate ? '}' : ''),
    )
    .join(' ')}
  ${ab ? 'if (su.matDbg > 8.5) { gMatDebug = select(select(vec3f(0, 0, 1), vec3f(0, 1, 0), m0 <= 3), vec3f(1, 0, 0), m0 == 0); } if (su.matDbg > 0.0) { let d = gMatDebug; M = matBlank(N); M.alb = vec3f(0.0); M.emi = d * 0.3; }' : ''}
  return M;
}
`
  );
}

export const STATE = {
  layers: [],
  mods: [],
  times: {},
  res: [],
  async prepare(world, { top, ground, options }) {
    const opts = options || {};
    STATE.list = MODULES.filter((m) => !(opts.matOff || []).includes(m.name));
    let n = 20;
    STATE.layers = [];
    STATE.mods = [];
    STATE.res = [];
    let done;
    STATE.built = new Promise((r) => (done = r));
    STATE.done = done;
    for (const m of STATE.list)
      for (const l of m.layers || [])
        STATE.layers.push({ k: 16, raw: true, ...l, id: n++, cname: `${m.name}_${l.key}`, lib: m.genLib });
    STATE.env = {
      world,
      heights: top,
      ground,
      layout: LAYOUT,
      WORLD,
      opts,
      services: {},
      lamp: world.info.lamp || LAYOUT.lamp,
    };
    for (const mod of STATE.list)
      if (mod.prepare) {
        const t = performance.now();
        await mod.prepare(world, STATE.env);
        STATE.times[mod.name + '.prepare'] = Math.round(performance.now() - t);
      }
  },
  async bind({ ctx, world, heights, scene, gi, lights, fields }) {
    const d = ctx.device,
      env = Object.assign(STATE.env, {
        ctx,
        device: d,
        world,
        heights,
        scene,
        gi,
        lights,
        services: ctx.services,
        N: ctx.options?.surfaceTex || 1024,
      });
    let at = 0;
    for (const mod of STATE.list) {
      const t = performance.now();
      const layer = Object.fromEntries(
        STATE.layers.filter((l) => l.cname.startsWith(mod.name + '_')).map((l) => [l.key, l.id]),
      );
      const b = (mod.build ? await mod.build({ ...env, layer, prev: STATE }) : null) || {};
      b.layer = layer;
      b.env = env;
      b.wash = fields.resources[2].resource.buffer.size >= 8192 * 16;
      refresh(b, mod);
      STATE.res.push(...(b.res || []));
      const data = b.data || mod.data?.(b);
      if (data?.length) {
        b.at = at;
        d.queue.writeBuffer(fields.resources[0].resource.buffer, at * 16, data);
        at += Math.ceil(data.length / 4);
      }
      STATE.mods.push(b);
      STATE.times[mod.name] = Math.round(performance.now() - t);
    }
    STATE.code = (mode) => compose(STATE.legacy, !!env.opts.matAB || mode === 'ab', mode);
    STATE.hot = (nw) => {
      for (const b of STATE.mods) {
        const nm = nw.find((m) => m.name === b.mod.name);
        if (nm) refresh(b, nm);
      }
    };
    STATE.setCode(env.opts.matLegacy ? STATE.legacy : STATE.code());
    STATE.done();
    const res = STATE.res.length
      ? STATE.res
      : [{ type: 'u', value: d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM }) }];
    const lay = layout(
        d,
        res.map((r) => r.type),
      ),
      group = bg(
        d,
        lay,
        res.map((r) => r.value),
      );
    return { layout: lay, group };
  },
};
