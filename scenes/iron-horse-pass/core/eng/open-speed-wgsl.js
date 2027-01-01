//

//
export const FRAG_WGSL = `
var<private> owFc: vec4f;
fn owFrag() -> vec3f { let uv = owFc.xy * frame.res.zw; let h = frame.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, max(owFc.z, 1e-7), 1.0); return h.xyz / h.w; }
fn owMotionF(p: vec3f, pp: vec3f) -> vec2f { let q = owFrag(); return owMotion0(q, q + (pp - p)); }
`;
//
export function fragMotion(tail) {
  if (/frag_depth/.test(tail)) return null;
  let n = 0,
    bad = false;
  const out = tail.replace(/@fragment\s+fn\s+\w+\s*\(([^]*?)\)\s*->\s*(\w+)\s*\{/g, (m, args, ret) => {
    if (ret !== 'GOut') return m;
    let v = /@builtin\(position\)\s*(\w+)\s*:/.exec(args)?.[1];
    if (!v)
      for (const [, a, t] of args.matchAll(/(?:^|,)\s*(\w+)\s*:\s*(\w+)/g)) {
        const s = new RegExp(`struct\\s+${t}\\s*\\{([^}]*)\\}`).exec(tail),
          f = s && /@builtin\(position\)[^,:]*?(\w+)\s*:/.exec(s[1]);
        if (f) {
          v = `${a}.${f[1]}`;
          break;
        }
      }
    if (!v) {
      bad = true;
      return m;
    }
    n++;
    return `${m} owFc = ${v};`;
  });
  return n && !bad ? out : null;
}
//
export function vertexMotion(tail) {
  const F = new Map(),
    roots = [],
    re = /(@vertex\s+)?\bfn\s+(\w+)\s*\(/g;
  let m;
  while ((m = re.exec(tail))) {
    const b = tail.indexOf('{', m.index);
    let d = 0,
      j = b;
    for (; j < tail.length; j++) {
      const c = tail.charCodeAt(j);
      if (c === 123) d++;
      else if (c === 125 && !--d) break;
    }
    F.set(m[2], tail.slice(b, j));
    if (m[1]) roots.push(m[2]);
    re.lastIndex = j;
  }
  const seen = new Set();
  while (roots.length) {
    const n = roots.pop();
    if (seen.has(n)) continue;
    seen.add(n);
    if (n === 'motion' || n === 'makeOut') return true;
    const b = F.get(n);
    if (b) for (const id of b.match(/\w+(?=\s*\()/g) || []) if (!seen.has(id)) roots.push(id);
  }
  return false;
}
//
const M = '31.0';
export function earlyOut(tail, L) {
  if (L === 'corefloor-ground') return tail.replace('let p = owBackFine(owq);', 'let p = owBackGround(owq);');
  if (L === 'water-wet') {
    const a = 'let p = owBackFine(owq); owOff = p - owq;';
    if (
      !tail.includes(a) ||
      !tail.includes('let r = wRowOf(p, nz);') ||
      !tail.includes('if (camD > 300.0 || abs(p.y - wRows[r * 2 + 1].x) > 12.0) { discard; }')
    )
      return tail;
    return tail.replace(
      a,
      `let owc = owBack(owq); if (distance(owc, frame.camPos.xyz) > 300.0 + ${M}) { discard; }
  { let own = i32(wu.grid.y / wu.wind.z + 0.5); var owk = false;
    for (var i = 0; i < 9; i++) { let o = vec2f(f32(i % 3 - 1), f32(i / 3 - 1)) * ${M}; let r = wRowOf(owc + vec3f(o.x, 0.0, o.y), own); if (r >= 0 && abs(owc.y - wRows[r * 2 + 1].x) < 12.0 + ${M} + 10.0) { owk = true; break; } }
    if (!owk) { discard; } }
  ${a}`,
    );
  }
  if (/^cues/.test(L))
    return tail
      .replace(
        /let p = owBackFine\(owq\); owOff = p - owq;(\s*)let q = \(p\.xz - gu\.o\.xy\) \/ ([\d.]+);/g,
        (m, sp, n) =>
          `{ let k = (owBack(owq).xz - gu.o.xy) / ${n}; let e = ${M} / ${n}; if (any(k < vec2f(-e)) || any(k > vec2f(1.0 + e))) { discard; } } ${m}`,
      )
      .replace(
        /let p = owBackFine\(owq\); owOff = p - owq;(\s*let A = FP\[i\.f \* FS\]; let B = FP\[i\.f \* FS \+ 1u\]; let L = fpAt\(i\.f, 0u\);)/g,
        (m, rest) =>
          tail.includes('if (abs(x) > E.z - 4.0 || s < E.x + 5.0 || s > E.w - 5.0)')
            ? `{ let A = FP[i.f * FS]; let r = owBack(owq) - fpAt(i.f, 0u).p; let s = dot(r.xz, A.xy); let x = dot(r.xz, vec2f(-A.y, A.x)); let E = FP[i.f * FS + 2u]; if (abs(x) > E.z + ${M} || s < E.x - ${M} || s > E.w + ${M}) { discard; } } ${m}`
            : m,
      );
  return tail;
}
//
export const heldOff = (tail) =>
  tail.includes('o.pos = owClip(p); o.w = p;') && tail.includes('let p = i.w;')
    ? tail.replace('owOff = owMove(p); owHeld = true;', 'owFc = i.pos; owOff = owFrag() - p; owHeld = true;')
    : tail;
//
let OWNN = null;
export function ownNames(field, W, tail) {
  OWNN ||= [...field.matchAll(/\bfn\s+(\w+)\s*\(/g)].map((m) => m[1]).filter((n) => !n.startsWith('ow'));
  if (!OWNN.some((n) => tail.includes('fn ' + n))) return W;
  return W.replace(new RegExp(`(?<![\\w.])(${OWNN.join('|')})(?=\\s*\\()`, 'g'), 'ow_$1');
}
