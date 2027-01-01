export const EX_KNOBS = 32;
export function layout(LIST) {
  const EXTS = LIST.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
  let k = 0,
    d = 0,
    s = 0,
    decl = '';
  const id = (n) => String(n).replace(/\W/g, '_');
  const C = 'xyzw';
  for (const e of EXTS) {
    e._k = [];
    e._p = {};
    for (const [n, v] of Object.entries(e.knobs || {})) {
      if (k >= EX_KNOBS * 4) throw new Error('too many ext knobs');
      decl += `fn ex_${id(e.name)}_${id(n)}() -> f32 { return frame.ex[${k >> 2}].${C[k & 3]}; }\n`;
      e._k.push([n, k++]);
      e._p[n] = v;
    }
    if (e.data) {
      e._d = d;
      d += e.data;
      decl += `fn ex_${id(e.name)}_data(i: i32) -> vec4f { return frame.exd[${e._d} + clamp(i, 0, ${e.data - 1})]; }\n`;
    }
    if (e.store) {
      e._s = s;
      s += e.store;
      decl += `fn ex_${id(e.name)}_store(i: i32) -> vec4f { return exStore[${e._s} + clamp(i, 0, ${e.store - 1})]; }\n`;
    }
  }
  const on = EXTS.length > 0;
  return {
    EXTS,
    on,
    rows: EX_KNOBS + d,
    store: s,
    fields: on ? `  ex: array<vec4f, ${EX_KNOBS}>,\n` + (d ? `  exd: array<vec4f, ${d}>,\n` : '') : '',
    wgsl: on
      ? `\n// ext begin\n${s ? '@group(0) @binding(8) var<storage, read> exStore: array<vec4f>;\n' : ''}${decl}${EXTS.map((e) => e.wgsl || '').join('\n')}\n// ext end\n`
      : '',
  };
}
