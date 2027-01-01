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
  return { b, e: i + 1, body: c.slice(b, i + 1) };
}
function all(c) {
  const F = new Map();
  for (const m of c.matchAll(/\bfn\s+(\w+)\s*\(/g)) {
    const s = span(c.slice(m.index), m[1]);
    F.set(m[1], s.body);
  }
  return F;
}
function live(c, root) {
  const F = all(c),
    seen = new Set(),
    st = [root];
  while (st.length) {
    const k = st.pop();
    if (seen.has(k) || !F.has(k)) continue;
    seen.add(k);
    for (const w of F.get(k).match(/\b[A-Za-z_]\w*(?=\s*\()/g) || []) st.push(w);
  }
  return seen;
}
const edit = (c, name, f) => {
  const s = span(c, name);
  return s ? c.slice(0, s.b) + f(s.body) + c.slice(s.e) : c;
};

const SITES = [
  ['hAmb(p + N * 0.3, N)', 0],
  ['hAmb(p + N * 0.3, vec3f(0, 1, 0))', 1],
  ['hAmb(p + N * 0.3, select(vec3f(0, 1, 0), N, i == 0))', -1],
  ['hAmb(p + N * 0.3, select(vec3f(0, 1, 0), N, ai == 0))', -2],
  ['hAmb(p, vec3f(0, 1, 0))', 2],
  ['hAmb(gW, gN)', 3],
];
const ARGS = [
  ['gW + zN * 0.3', 'zN'],
  ['gW + zN * 0.3', 'vec3f(0, 1, 0)'],
  ['gW', 'vec3f(0, 1, 0)'],
  ['gW', 'gN'],
];
const KNOWN = new Set(['bGlass', 'chapelGlazing', 'detailGlazing', 'bEnv', 'heroGlass']);

export function foldGlass(c) {
  const L = live(c, 'xGlass'),
    need = new Set();
  let sites = 0;
  for (const k of L) {
    let b = span(c, k).body;
    if (/\b(gW|gN|gP)\s*(\.\w+)?\s*=(?!=)/.test(b)) return c;
    for (const m of b.matchAll(/\bbEnv\(([^,]+),\s*([^,]+),/g)) if (!/^(p|gW)$/.test(m[2].trim())) return c;
    if (!/\bhAmb\(/.test(b)) continue;
    if (!KNOWN.has(k)) return c;
    for (const [s, i] of SITES)
      while (b.includes(s)) {
        b = b.replace(s, '');
        sites++;
        if (i < 0) {
          need.add(0);
          need.add(1);
        } else need.add(i);
      }
    if (/\bhAmb\(/.test(b)) return c;
  }
  if (sites < 2) return c;
  for (const k of L)
    if (KNOWN.has(k))
      c = edit(c, k, (b) => {
        for (const [s, i] of SITES) b = b.replaceAll(s, i === -2 ? 'zAmb[ai]' : i < 0 ? 'zAmb[i]' : `zAmb[${i}]`);
        return b;
      });
  const K = [...need].sort();
  const pick = (j) =>
    K.slice(0, -1).reduceRight((acc, k, n) => `select(${acc}, ${ARGS[k][j]}, zk == ${n})`, ARGS[K[K.length - 1]][j]);
  const put = K.map((k, n) =>
    n < K.length - 1 ? `if (zk == ${n}) { zAmb[${k}] = zv; } else ` : `{ zAmb[${k}] = zv; }`,
  ).join('');
  c = edit(
    c,
    'xGlass',
    (b) =>
      `{\nlet zN = select(gN, gP.n.xyz, gKind == 7u);\nfor (var zk = 0; zk < ${K.length}; zk++) { let zv = hAmb(${pick(0)}, ${pick(1)}); ${put} }\n` +
      b.slice(1),
  );
  return c + '\nvar<private> zAmb: array<vec3f, 4>;\n';
}

export function foldTower(c) {
  const a = 'let sky = hAmb(gW + gN * 0.3, vec3f(0.0, 1.0, 0.0));',
    b = 'let amb = hAmb(gW + gN * 0.3, gN);';
  if (!c.includes(a) || !c.includes(b)) return c;
  return c
    .replace(
      a,
      'var sky = vec3f(0.0); var amb = vec3f(0.0);\nfor (var zk = 0; zk < 2; zk++) { let zv = hAmb(gW + gN * 0.3, select(gN, vec3f(0.0, 1.0, 0.0), zk == 0)); if (zk == 0) { sky = zv; } else { amb = zv; } }',
    )
    .replace(b, '');
}

export function foldWalls(c0) {
  let c = c0;
  const J =
    /var A = vJoint\(k, y\);\s*var B = vJoint\(k \+ 1, y\);\s*if \(x < A\.x && k > 0\) \{\s*k -= 1;\s*B = A;\s*A = vJoint\(k, y\);\s*\}\s*else if \(x >= B\.x && k < nb - 1\) \{\s*k \+= 1;\s*A = B;\s*B = vJoint\(k, y\);\s*\}/;
  const joints = `var A = vec3f(0.0); var B = vec3f(0.0); var zj = k; var zs = 0;
for (var zi = 0; zi < 3; zi++) {
  let zv = vJoint(zj, y);
  if (zi == 0) { A = zv; zj = k + 1; }
  else if (zi == 1) {
    B = zv;
    if (x < A.x && k > 0) { k -= 1; B = A; zj = k; zs = 1; } else if (x >= B.x && k < nb - 1) { k += 1; A = B; zj = k; zs = 2; } else { break; }
  } else if (zs == 1) { A = zv; } else { B = zv; }
}`;
  c = edit(c, 'wallsClad', (b) => b.replace(J, joints));
  const W = span(c, 'wallsModelW');
  const tail = /if \(s < 1\.0\) \{\s*c = mix\(wallsModel4\(T, kind, cls, a\), c, s\);\s*\}\s*return c;\s*\}$/;
  if (!W || !tail.test(W.body) || /\breturn\b/.test(W.body.replace(tail, ''))) return c;
  const d = edit(c, 'wallsClad', (b) =>
    b
      .replace(
        /var c = wallsModel\(T, kind, cls, a\) \* nrm \* live;\s*if \(wxOn\) \{\s*c = wallsModelW\(T, kind, cls, vec4f\(a\.x \* 2\.0 - 1\.0, a\.y, a\.z, a\.w \* 2\.0\), W, 0\.0\) \* nrm;\s*c = (wallsFarC\([^\n]*;)\s*\}/,
        'var c = zWallsModel(wxOn, T, kind, cls, vec4f(a.x * 2.0 - 1.0, a.y, a.z, a.w * 2.0), W, 0.0);\nif (wxOn) { c = c * nrm; c = $1 } else { c = c * nrm * live; }',
      )
      .replace(
        /if \(wxOn\) \{\s*c = wallsModelW\(T, kind, cls, ma, W, hue\) \* mix\(1\.0, post, kt\);\s*c = (wallsFarC\([^\n]*;)\s*\}\s*else \{\s*c = wallsModel4\(T, kind, cls, ma\) \* mix\(1\.0, post, kt\) \* nrm \* live;\s*\}/,
        'c = zWallsModel(wxOn, T, kind, cls, ma, W, hue) * mix(1.0, post, kt);\nif (wxOn) { c = $1 } else { c = c * nrm * live; }',
      ),
  );
  if (d === c) return c;
  const inner = W.body.slice(1).replace(tail, '');
  return (
    d +
    `\nfn zWallsModel(on: bool, T: vec3f, kind: f32, cls: f32, a: vec4f, s: f32, tint: f32) -> vec3f {
var zo = vec3f(0.0);
if (on) {${inner}zo = c; }
if (!on || s < 1.0) { let zm = wallsModel4(T, kind, cls, a); if (!on) { return zm; } zo = mix(zm, zo, s); }
return zo;
}
`
  );
}
