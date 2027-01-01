import { splitDecls } from '../../shader-merge.js';

const SEL = 'M.mergedSel.x';
const ENTRY = /fn\s+materialSurface\s*\(/;

export function wrapperOf(base, w) {
  if (!base || !w || w.length <= base.length) return null;
  const m = ENTRY.exec(base);
  if (!m) return null;
  const head = base.slice(0, m.index),
    rest = base.slice(m.index + m[0].length);
  if (!w.startsWith(head)) return null;
  const r = /^fn\s+(\w+)\s*\(/.exec(w.slice(head.length, head.length + 100));
  if (!r || r[1] === 'materialSurface') return null;
  const at = head.length + r[0].length;
  if (!w.startsWith(rest, at)) return null;
  const tail = w.slice(at + rest.length);
  if (!ENTRY.test(tail) || !splitDecls(tail)) return null;
  return { name: r[1], head, rest, tail };
}

function splitShade(code) {
  const D = splitDecls(code);
  if (!D) return null;
  const f = D.find((d) => d.name === 'xShade');
  if (!f) return null;
  const m = /^fn xShade ?\( ?(\w+) ?: ?SurfaceIn ?, ?(\w+) ?: ?Surface ?,? ?\) ?-> ?vec3f ?\{(.*)\}$/s.exec(f.text);
  if (!m) return null;
  const [, a, b, body] = m;
  const c = new RegExp(
    `^\\s*(?:var|let)\\s+(\\w+)\\s*(?::\\s*vec3f\\s*)?=\\s*shade\\(\\s*${a}\\s*,\\s*${b}\\s*\\)\\s*;(.*)$`,
    's',
  ).exec(body);
  if (!c || /\bshade\s*\(/.test(c[2])) return null;
  const others = D.filter((d) => d !== f);
  if (others.some((d) => /\bshade\s*\(|\bxShade\s*\(/.test(d.text))) return null;
  return (
    others.map((d) => d.text).join('\n') +
    `\nfn engPost(${a}: SurfaceIn, ${b}: Surface, engLit: vec3f) -> vec3f { var ${c[1]} = engLit; ${c[2]} }\n`
  );
}

export function joinFamily(members) {
  if (members.length !== 2) return null;
  let [A, B] = members,
    flip = false,
    W = wrapperOf(A.src, B.src);
  if (!W) {
    W = wrapperOf(B.src, A.src);
    if (!W) return null;
    [A, B] = [B, A];
    flip = true;
  }
  if (A.shade) return null;
  const on = `${SEL} == ${flip ? 0 : 1}.0`;
  const D = splitDecls(W.tail),
    f = D.find((d) => d.name === 'materialSurface');
  const m =
    f &&
    /^fn materialSurface ?\( ?(\w+) ?: ?SurfaceIn ?,? ?\) ?-> ?Surface ?\{(.*)return (\w+) ?\( ?(\w+) ?\) ?; ?\}$/s.exec(
      f.text,
    );
  if (!m || m[3] !== W.name) return null;
  const [, a, body, , q] = m;
  if (
    /\breturn\b/.test(body) ||
    new RegExp(`\\b${W.name}\\s*\\(`).test(body) ||
    D.some((d) => d !== f && new RegExp(`\\b${W.name}\\s*\\(`).test(d.text))
  )
    return null;
  const others = D.filter((d) => d !== f)
    .map((d) => d.text)
    .join('\n');
  const src = `${W.head}fn ${W.name}(${W.rest}\n${others}\nfn materialSurface(${a}: SurfaceIn) -> Surface { var engIn = ${a}; if (${on}) { ${body} engIn = ${q}; } return ${W.name}(engIn); }\n`;
  let shade = null;
  if (B.shade) {
    const post = splitShade(B.shade);
    if (!post) return null;
    shade = `${post}fn xShade(si: SurfaceIn, s: Surface) -> vec3f { let engC = shade(si, s); if (${on}) { return engPost(si, s, engC); } return engC; }\n`;
  }
  return { src, shade };
}
