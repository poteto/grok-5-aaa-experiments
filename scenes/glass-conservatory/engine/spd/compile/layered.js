import { splitDecls } from '../../shader-merge.js';
import { wrapperOf } from '../../up/load/family.js';

export const LAYERED = { on: true };
const ID = /(?<![\w])(?<!\.\s*)[A-Za-z_]\w*/g;
const calls = (t, n) => (t.match(new RegExp(`(?<![\\w.])${n}\\s*\\(`, 'g')) || []).length;
const head = (t) => /^fn (\w+) ?\( ?([^)]*)\) ?-> ?(\w+) ?\{(.*)\}$/s.exec(t);

export const RAW = /^\s*spdRaw = ([^;{}]*); ?(?:var|let) (\w+) = shade\( ?(\w+) ?, ?(\w+) ?\) ?;(.*)$/s;

export function shareable(code) {
  if (!LAYERED.on || !code || !/\b(botHcore|folAtLit)\b/.test(code)) return code;
  const D = splitDecls(code);
  if (!D) return code;
  const x = D.find((d) => d.name === 'xShade'),
    g = x && head(x.text);
  if (!g) return code;
  const [a, b] = g[2].split(',').map((s) => s.split(':')[0].trim()),
    body = g[4].trim();
  const sig = `fn xShade(${a}: SurfaceIn, ${b}: Surface) -> vec3f`;
  const h = /^botHraw = ([^;{}]*); botHlit = botHcore\( ?(\w+) ?, ?(\w+) ?\); return botHpick\( ?\2 ?, ?\3 ?\);$/.exec(
    body,
  );
  if (h && h[2] === a && h[3] === b) {
    const drop = new Set(['botHraw', 'botHsl', 'botHcol', 'botHli', 'botHam', 'botHcore', 'xShade']);
    const swap = { botHsl: 'spdSun', botHcol: 'spdCol', botHli: 'spdAmbient', botHam: 'spdAm' };
    const rest = D.filter((d) => !drop.has(d.name))
      .map((d) => d.text.replace(ID, (w) => swap[w] || w))
      .join('\n');
    if (/\bbotH(raw|core)\b/.test(rest)) return code;
    return `${rest}\n${sig} { spdRaw = ${h[1]}; var lit = shade(${a}, ${b}); botHlit = lit; return botHpick(${a}, ${b}); }\n`;
  }
  const p = new RegExp(
    `^(var (\\w+) = ${a};(?: if \\([^{}]*\\) \\{ \\2\\.extra\\.y = [^;{}]*; \\})?) folAtLit = shade\\( ?\\2 ?, ?${b} ?\\);(.*)$`,
    's',
  ).exec(body);
  if (p && !/(?<![\w.])shade\s*\(/.test(p[3]))
    return (
      D.map((d) =>
        d === x ? `${sig} { var hrLit = shade(${a}, ${b}); ${p[1]} folAtLit = hrLit;${p[3]} }` : d.text,
      ).join('\n') + '\n'
    );
  return code;
}

function stmts(t) {
  const out = [];
  let d = 0,
    s = 0;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === '{' || c === '(') d++;
    else if (c === ')') d--;
    else if (c === '}') {
      d--;
      if (!d && !/^\s*else\b/.test(t.slice(i + 1)) && !/^\s*;/.test(t.slice(i + 1))) {
        out.push(t.slice(s, i + 1).trim());
        s = i + 1;
      }
    } else if (c === ';' && !d) {
      out.push(t.slice(s, i + 1).trim());
      s = i + 1;
    }
  }
  return out.filter(Boolean);
}

export function joinLayered(members) {
  if (!LAYERED.on || members.length !== 2) return null;
  let [A, B] = members,
    flip = false,
    W = wrapperOf(A.src, B.src);
  if (!W) {
    W = wrapperOf(B.src, A.src);
    if (!W) return null;
    [A, B] = [B, A];
    flip = true;
  }
  if (A.shade || !/var<private> fol(Who|AtWho)\b/.test(W.tail)) return null;
  const D = splitDecls(W.tail);
  if (!D) return null;
  const by = new Map(D.map((d) => [d.name, d]));
  const path = new Set([W.name]);
  for (let more = true; more;) {
    more = false;
    for (const d of D)
      if (d.kind === 'fn' && !path.has(d.name) && [...path].some((n) => calls(d.text, n))) {
        path.add(d.name);
        more = true;
      }
  }
  if (!path.has('materialSurface')) return null;
  const on = `M.mergedSel.x == ${flip ? 0 : 1}.0`;
  const vars = D.filter((d) => d.kind === 'var').map((d) => d.name);
  const probe = [],
    seen = new Set();
  const touches = new Set(vars);
  for (let more = true; more;) {
    more = false;
    for (const d of D)
      if (d.kind === 'fn' && !touches.has(d.name) && (d.text.match(ID) || []).some((w) => touches.has(w))) {
        touches.add(d.name);
        more = true;
      }
  }
  const ren = (t) =>
    t.replace(ID, (w) => (w === W.name ? 'hrProbeIn' : touches.has(w) || path.has(w) ? 'hrP_' + w : w));
  const need = (t) => {
    for (const w of t.match(ID) || []) {
      if (seen.has(w) || !touches.has(w) || path.has(w)) continue;
      seen.add(w);
      const d = by.get(w);
      probe.push(ren(d.text));
      if (d.kind === 'fn') need(d.text);
    }
  };
  for (const n of path) {
    if (n === W.name) continue;
    const g = head(by.get(n).text);
    if (!g || g[3] !== 'Surface') return null;
    const S = stmts(g[4]),
      next = [...path].filter((m) => m !== n),
      hits = (s) => next.some((m) => calls(s, m));
    const last = S.findLastIndex(hits);
    if (last < 0) return null;
    if (
      S.slice(0, last).some((s) => hits(s) && !/^(if|return)\b/.test(s)) ||
      (next.reduce((k, m) => k + calls(S[last], m), 0) > 1 && !/^if\b/.test(S[last]))
    )
      return null;
    let body = S.slice(0, last + 1).join(' ');
    if (/\b(loop|for|while|switch)\b/.test(body)) return null;
    body = body.replace(/\breturn\b([^;]*);/g, (m, e) =>
      hits(e) ? `_ = ${e.trim()}; return hrP_none;` : 'return hrP_none;',
    );
    need(body);
    probe.push(
      `fn hrP_${n}(${g[2]}) -> Surface { ${ren(body)}${/^return\b/.test(S[last]) ? '' : ' return hrP_none;'} }`,
    );
  }
  if (probe.join('').length > 12000) return null;
  const rest = D.map((d) =>
    (d.name === 'materialSurface' ? d.text.replace(/^fn materialSurface/, 'fn hrLayered') : d.text).replace(
      new RegExp(`(?<![\\w.])${W.name}\\s*\\(`, 'g'),
      'hrBase(',
    ),
  ).join('\n');
  const src = `${W.head}fn ${W.name}(${W.rest}
var<private> hrQ: SurfaceIn; var<private> hrR: Surface; var<private> hrP_none: Surface;
fn hrProbeIn(q: SurfaceIn) -> Surface { hrQ = q; return hrP_none; }
fn hrBase(q: SurfaceIn) -> Surface { return hrR; }
${probe.join('\n')}
${rest}
fn materialSurface(si: SurfaceIn) -> Surface { hrQ = si; if (${on}) { _ = hrP_materialSurface(si); } hrR = ${W.name}(hrQ); if (${on}) { return hrLayered(si); } return hrR; }\n`;
  let shade = null;
  if (B.shade) {
    const S = splitDecls(shareable(B.shade)),
      x = S?.find((d) => d.name === 'xShade'),
      g = x && head(x.text);
    if (!g) return null;
    const [a, b] = g[2].split(',').map((s) => s.split(':')[0].trim()),
      others = S.filter((d) => d !== x)
        .map((d) => d.text)
        .join('\n');
    if (/(?<![\w.])(shade|xShade)\s*\(/.test(others)) return null;
    const r = RAW.exec(g[4]),
      c = r
        ? null
        : new RegExp(
            `^\\s*(?:var|let)\\s+(\\w+)\\s*(?::\\s*vec3f\\s*)?=\\s*shade\\(\\s*${a}\\s*,\\s*${b}\\s*\\)\\s*;(.*)$`,
            's',
          ).exec(g[4]);
    if (!r && !c) return null;
    const [v, tail] = r ? [r[2], r[5]] : [c[1], c[2]];
    if (/(?<![\w.])shade\s*\(/.test(tail)) return null;
    if (r && (a !== 'si' || b !== 's')) return null;
    const lead = r ? `spdRaw = ${on} && (${r[1]}); ` : '';
    shade = `${others}\nfn engPost(${a}: SurfaceIn, ${b}: Surface, engLit: vec3f) -> vec3f { var ${v} = engLit; ${tail} }\nfn xShade(si: SurfaceIn, s: Surface) -> vec3f { ${lead}let engC = shade(si, s); if (${on}) { return engPost(si, s, engC); } return engC; }\n`;
  }
  return { src, shade };
}
