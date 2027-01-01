const HALF = { n: 3, col: 4, rest: 3, mv: 2 };

export const halfOn = (r) => !!(r.opts?.tune?.spd_half ?? 1) && !!r.device.features?.has?.('shader-f16');

export function halfVaryings(code, names = Object.keys(HALF)) {
  const st = code.match(/struct EngV \{([\s\S]*?)\};/);
  const vs = code.match(/@vertex fn engVs\(([\s\S]*?)\) -> EngV \{([\s\S]*?)\n\}/);
  const fs = code.match(/@fragment fn engFs\(i: EngV, ([^)]*\)[^)]*)\) -> EngO \{/);
  if (!st || !vs || !fs) return code;
  const fields = [...st[1].matchAll(/(\w+)\s*:\s*(\w+)\s*(?:,|$)/g)].map((m) => [m[1], m[2]]);
  const use = names.filter((k) => fields.some(([n, t]) => n === k && t === `vec${HALF[k]}f`));
  if (!use.length || fields.length !== (st[1].match(/:/g) || []).length || (code.match(/\bEngV\b/g) || []).length !== 4)
    return code;
  let decl = st[1],
    body = vs[2];
  for (const k of use) {
    const w = HALF[k];
    decl = decl.replace(`${k}: vec${w}f`, `${k}: vec${w}h`);
    const re = new RegExp(`o\\.${k} = ([^;]*);`);
    if (!re.test(body) || (body.match(new RegExp(`\\bo\\.${k}\\b`, 'g')) || []).length !== 1) return code;
    body = body.replace(re, (_, e) => `o.${k} = vec${w}h(clamp(${e}, vec${w}f(-60000.0), vec${w}f(60000.0)));`);
  }
  const wide = `struct EngW { ${fields.map(([n, t]) => `${n}: ${t}`).join(', ')} };\n`;
  const load = fields.map(([n, t]) => `i.${n} = ${use.includes(n) ? `${t}(spdIn.${n})` : `spdIn.${n}`};`).join(' ');
  return (
    'enable f16;\n' +
    code
      .replace(st[0], () => `struct EngV {${decl}};`)
      .replace(vs[0], () => `@vertex fn engVs(${vs[1]}) -> EngV {${body}\n}`)
      .replace(fs[0], () => `${wide}@fragment fn engFs(spdIn: EngV, ${fs[1]}) -> EngO { var i: EngW; ${load}`)
  );
}
