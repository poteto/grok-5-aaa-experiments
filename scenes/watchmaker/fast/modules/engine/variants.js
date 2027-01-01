const ATTR = { HAS_TANGENT: 'uEngAttr.x', HAS_UV: 'uEngAttr.y', HAS_UV2: 'uEngAttr.z', HAS_COLOR: 'uEngAttr.w' };
const NAMES = /\b(HAS_TANGENT|HAS_COLOR|HAS_UV2?|HAS_INST_COLOR|HAS_INST_CUSTOM|SPEC_AA|DOUBLE_SIDED)\b/g;
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
export function foldSwitches(src) {
  if (!src) return src;
  src = src.replace(
    /^[ \t]*#ifdef[ \t]+(HAS_TANGENT|HAS_UV2?|HAS_COLOR)[ \t]*\n[ \t]*([\w.]+)[ \t]*=[ \t]*1\.0[ \t]*;[ \t]*\n[ \t]*#else[ \t]*\n[ \t]*\2[ \t]*=[ \t]*0\.0[ \t]*;[ \t]*\n[ \t]*#endif[ \t]*$/gm,
    (_, f, lhs) => `${lhs} = ${ATTR[f]};`,
  );
  src = src.replace(/defined\(VERTEX_COLOR_ALBEDO\)\s*&&\s*defined\(HAS_COLOR\)/g, 'defined(VERTEX_COLOR_ALBEDO)');
  src = src.replace(
    /^[ \t]*#ifdef[ \t]+INSTANCED[ \t]*\n([ \t]*[\w.]+[ \t]*\*=[ \t]*si\.instColor(?:\.\w+)?[ \t]*;[ \t]*)\n[ \t]*#endif[ \t]*$/gm,
    '$1',
  );
  src = src.replace(
    /^[ \t]*#ifdef[ \t]+DOUBLE_SIDED[ \t]*\n[ \t]*if[ \t]*\([ \t]*!si\.frontFacing[ \t]*\)([^\n;{}#]*;)[ \t]*\n[ \t]*#endif[ \t]*$/gm,
    'if (uEngDraw.x > 0.5 && !si.frontFacing)$1',
  );
  return src;
}
export function usedSwitches(src) {
  return new Set(strip(src).match(NAMES) || []);
}
export const VERTEX_ONLY = ['SKINNED', 'INSTANCED', 'MORPH', 'MORPH_COUNT', 'HAS_VERTEX_HOOK'];
export function layoutFree(src) {
  return !/\b(SKINNED|INSTANCED|MORPH|MORPH_COUNT|HAS_VERTEX_HOOK|vInstColor|vInstCustom)\b/.test(strip(src));
}
const WIDTH = { float: 1, vec2: 2, vec3: 3, vec4: 4, color: 3, color4: 4 };
const GLSL = { 1: 'float', 2: 'vec2', 3: 'vec3', 4: 'vec4' };
const lit = (x) => {
  const t = Math.fround(x).toPrecision(9);
  return /[.e]/.test(t) ? t : t + '.0';
};
export function constantParams(model, materials, uniformName) {
  const src = strip([model.surface, model.lighting || '', ...Object.values(model.includes)].join('\n'));
  const alias = new Map();
  for (const m of src.matchAll(/^[ \t]*#define[ \t]+(\w+)[ \t]+(u\w+)[ \t]*$/gm)) alias.set(m[1], m[2]);
  const gated = new Set();
  for (const m of src.matchAll(/\b(u\w+)(?:\.[xyzwrgba])?\s*(?:[<>]=?|[!=]=)\s*-?[\d.]/g))
    gated.add(alias.get(m[1]) || m[1]);
  const out = [];
  for (const [k, p] of Object.entries(model.extraParams)) {
    const n = WIDTH[p.type],
      u = uniformName(k);
    if (!n || !gated.has(u)) continue;
    const read = (v) => (n === 1 ? [v] : v && v.length >= n ? Array.from(v).slice(0, n) : null);
    const v = read(materials[0].params[k]);
    if (!v || !v.every((x) => typeof x === 'number' && Number.isFinite(x))) continue;
    if (
      !materials.every((m) => {
        const w = read(m.params[k]);
        return w && w.every((x, i) => x === v[i]);
      })
    )
      continue;
    out.push({
      k,
      u,
      n,
      v,
      decl: `uniform ${GLSL[n]} ${u};`,
      baked: `const ${GLSL[n]} ${u} = ${n === 1 ? lit(v[0]) : `${GLSL[n]}(${v.map(lit).join(', ')})`};`,
    });
  }
  return out;
}
export function constantsHold(list, params, over) {
  for (const c of list) {
    if (over && c.k in over) return false;
    const v = params[c.k];
    if (c.n === 1) {
      if (v !== c.v[0]) return false;
    } else for (let i = 0; i < c.n; i++) if (!v || v[i] !== c.v[i]) return false;
  }
  return true;
}
