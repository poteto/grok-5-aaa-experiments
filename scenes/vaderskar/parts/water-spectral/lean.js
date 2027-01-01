function span(c, name) {
  const m = new RegExp(`\\bfn\\s+${name}\\s*\\(`).exec(c);
  if (!m) return null;
  const b = c.indexOf('{', m.index);
  let d = 0,
    i = b;
  for (; i < c.length; i++) {
    const ch = c.charCodeAt(i);
    if (ch === 123) d++;
    else if (ch === 125 && --d === 0) break;
  }
  return { a: m.index, b, e: i + 1, body: c.slice(b, i + 1) };
}
const setBody = (c, name, f) => {
  const s = span(c, name);
  if (!s) return c;
  const r = f(s.body);
  return r ? c.slice(0, s.b) + r + c.slice(s.e) : c;
};
const need = (ok, what) => {
  if (!ok) throw new Error('sea-lean: ' + what);
};

function argsAt(s, at) {
  let d = 0,
    i = at,
    st = at + 1;
  const A = [];
  for (; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(') d++;
    else if (ch === ')') {
      if (!--d) {
        A.push(s.slice(st, i));
        break;
      }
    } else if (ch === ',' && d === 1) {
      A.push(s.slice(st, i));
      st = i + 1;
    }
  }
  return { A, e: i + 1 };
}
function mapCalls(s, name, f) {
  let o = '',
    p = 0;
  const re = new RegExp(`\\b${name}\\(`, 'g');
  let m;
  while ((m = re.exec(s))) {
    const { A, e } = argsAt(s, m.index + name.length);
    o += s.slice(p, m.index) + f(A.map((x) => x.trim()));
    p = re.lastIndex = e;
  }
  return o + s.slice(p);
}

export function leanSea(code) {
  try {
    return lean(code);
  } catch (e) {
    console.warn(e.message);
    return code;
  }
}

function lean(code) {
  const two = (name, inner, call, other) =>
    setBody(code, name, (b) => {
      const m = new RegExp(
        `^\\{\\s*if \\(gW <= 0\\.001\\) \\{ return ${inner}\\(([^)]*)\\); \\}\\s*let b = ([^;]*);\\s*if \\(gW >= 0\\.999\\) \\{ return b; \\}\\s*return ([^;]*);\\s*\\}$`,
      ).exec(b);
      if (!m) return null;
      return `{ var a = ${other}; if (gW < 0.999) { a = ${inner}(${m[1]}); if (gW <= 0.001) { return a; } } let b = ${m[2]}; if (gW >= 0.999) { return b; } return ${m[3].replace(`${inner}(${m[1]})`, 'a')}; }`;
    });
  code = two('w0', 'w0r', 0, 'vec4f(0.0)');
  code = two('w0g', 'w0gr', 0, 'vec4f(0.0)');
  code = two('h0', 'h0r', 0, '0.0');
  for (const n of ['w0r', 'w0gr'])
    code = setBody(code, n, (b) => {
      const m =
        /^\{\s*if \(w >= 0\.999\) \{ return u1\((textureSample\w+\(.*\))\); \}\s*let a = (textureSample\w+\(.*\));\s*if \(w <= 0\.001\) \{ return a; \}\s*return mixW\(a, u1\((.*)\), w\);\s*\}$/.exec(
          b,
        );
      if (!m || m[1] !== m[3]) return null;
      return `{ var a = vec4f(0.0); if (w < 0.999) { a = ${m[2]}; if (w <= 0.001) { return a; } } let b = u1(${m[1]}); if (w >= 0.999) { return b; } return mixW(a, b, w); }`;
    });
  code = setBody(code, 'h0r', (b) => {
    const m =
      /^\{\s*if \(w <= 0\.001\) \{ return (textureSampleLevel\(.*\)\.x); \}\s*if \(w >= 0\.999\) \{ return (textureSampleLevel\(.*\)\.x); \}\s*let a = (.*); let b = (.*);\s*return ([^;]*);\s*\}$/.exec(
        b,
      );
    if (!m || m[1] !== m[3] || m[2] !== m[4]) return null;
    return `{ var a = 0.0; if (w < 0.999) { a = ${m[1]}; if (w <= 0.001) { return a; } } let b = ${m[2]}; if (w >= 0.999) { return b; } return ${m[5]}; }`;
  });
  const F = span(code, 'fs');
  need(F, 'fs');
  let s = F.body.replace(/\/\/[^\n]*/g, '');
  s = s.replace(/let dbg = i32\(\(0\.0\)\);\s*if \(dbg > 0\) \{[\s\S]*?\n  \}\n/, '');
  s = s.replace(/let col0 = col;\n/, (m) => ((s.match(/\bcol0\b/g) || []).length > 1 ? m : ''));
  s = s.replace(/let rawR = ratio;\n/, (m) => ((s.match(/\brawR\b/g) || []).length > 1 ? m : ''));
  const E =
    /if \(!cut\) \{\s*var col = aerialPerspective\(srOver\(g, uvS, hasBed, gapV, zS\), i\.w\);\s*if \(hasBed && gapV < 0\.012 \+ minor \* 0\.5\) \{ col = mix\(aerialPerspective\(sceneColor\(uvS\) \* 0\.4, i\.w\), col, saturate\(gapV \/ \(0\.012 \+ minor \* 0\.5\)\)\); \}\s*return makeOutputEx\(col, 1\.0, i\.w, i\.w, (saturate\([^;]*\))\);\s*\}/.exec(
      s,
    );
  const air = (c) => `((${c}) * zAir.transmittance + zAir.inscatter)`;
  const fixAir = (t) =>
    mapCalls(t, 'aerialPerspective', ([c, p]) => {
      need(p === 'i.w', 'air point');
      return air(c);
    });
  const tailAt = s.indexOf('col = aerialPerspective(col, i.w);');
  need(tailAt > 0, 'tail');
  const outAt = s.indexOf('return makeOutputEx(col, 1.0, i.w, i.w, saturate(react + glintA * 0.5));');
  need(outAt > tailAt, 'out');
  const reactAt = s.indexOf('var react = ', tailAt);
  need(reactAt > 0, 'react');
  const fade = fixAir(s.slice(tailAt, reactAt)),
    react = s.slice(reactAt, outAt).trim();
  if (
    E &&
    !/dpdx|dpdy|fwidth|textureSample\(/.test(s) &&
    /if \(srG > 0\.5\) \{\s*if \(hasBed && gapV < 0\.012 \+ minor \* 0\.5\) \{ col = mix\(aerialPerspective\(sceneColor\(uvS\) \* 0\.4, i\.w\), col, saturate\(gapV \/ \(0\.012 \+ minor \* 0\.5\)\)\); \}/.test(
      s,
    )
  ) {
    let k = E.index + E[0].length,
      d = 2;
    while (d) {
      const ch = s[k++];
      if (ch === '{') d++;
      else if (ch === '}') d--;
    }
    const head =
      s.slice(1, E.index) +
      'if (!cut) { zEarly = true; zCol = srOver(g, uvS, hasBed, gapV, zS); zZ = zS; zGap = gapV; }' +
      s.slice(E.index + E[0].length, k);
    const mid = s.slice(k, tailAt);
    need(!/\breturn\b/.test(mid), 'return');
    s = `{
var zEarly = false; var zZ = 0.0; var zGap = 1e3; var zCol = vec3f(0.0); var zReact = 0.0;
${head}
if (!zEarly) {
${mid}
zCol = col; zZ = zS; zGap = gapV;
${react}
zReact = saturate(react + glintA * 0.5);
} else { srG = 1.0; zReact = ${E[1]}; }
var col = zCol; let hasBed = zZ > 0.0; let gapV = zGap;
let zAir = airLight(i.w);
${fade}
return makeOutputEx(col, 1.0, i.w, i.w, zReact);
}`;
  } else s = s.slice(0, tailAt) + 'let zAir = airLight(i.w);\n' + fade + s.slice(reactAt);
  return code.slice(0, F.b) + s + code.slice(F.e);
}
