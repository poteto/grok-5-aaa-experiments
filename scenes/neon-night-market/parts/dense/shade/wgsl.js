export const strip = (code) => code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, ' '));

export const tight = (code) =>
  code
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{2,}/g, '\n');

export const swap = (code, a, b) => (code.includes(a) ? code.split(a).join(b) : code);

export function layout(code) {
  const m = /struct\s+U\s*\{([^}]*)\}/.exec(code);
  if (!m) return null;
  const L = {};
  let at = 0;
  for (const f of m[1].split(/,(?![^<]*>)/)) {
    if (!f.trim()) continue;
    const q = /^\s*(\w+)\s*:\s*(.+?)\s*$/s.exec(f);
    if (!q) return null;
    const t = q[2];
    let e;
    if (t === 'vec4f') e = { n: 4, kind: 'v' };
    else if (t === 'mat4x4f') e = { n: 16, kind: 'm' };
    else {
      const a = /^array<\s*(vec4f|Light)\s*,\s*(\d+)u?\s*>$/.exec(t);
      if (!a) return null;
      const w = a[1] === 'Light' ? 20 : 4;
      e = { n: w * +a[2], kind: a[1] === 'Light' ? 'L' : 'a', count: +a[2] };
    }
    e.at = at;
    at += e.n;
    L[q[1]] = e;
  }
  L.$n = at;
  return L;
}

export const lit = (x) => {
  if (!Number.isFinite(x)) return null;
  if (x === 0 || Math.abs(x) < 1e-30) return '0.0';
  let s = String(Number(x.toPrecision(9)));
  if (!/[.e]/.test(s)) s += '.0';
  else if (/^-?\d+e/.test(s)) s = s.replace('e', '.0e');
  return x < 0 ? `(${s})` : s;
};
const v4 = (V, o) => `vec4f(${lit(V[o])}, ${lit(V[o + 1])}, ${lit(V[o + 2])}, ${lit(V[o + 3])})`;
const SW = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 };
const LF = ['p', 'I', 'd', 'x', 'ax'];
export const tfRow = (code) => {
  const m = /fn tfU\(i: i32\) -> vec4f \{ return u\.lr\[(\d+) \+ i\]; \}/.exec(code);
  return m ? +m[1] : -1;
};

export function fold(code, L, V, keep, used) {
  const ok = (o, n) => {
    for (let i = o; i < o + n; i++) if (!keep[i] || lit(V[i]) === null) return false;
    return true;
  };
  const val = (o, sw) => {
    if (sw) {
      const ix = [...sw].map((c) => o + SW[c]);
      if (!ix.every((i) => ok(i, 1))) return null;
      for (const i of ix) used.add(i);
      return ix.length === 1 ? lit(V[ix[0]]) : `vec${ix.length}f(${ix.map((i) => lit(V[i])).join(', ')})`;
    }
    if (!ok(o, 4)) return null;
    for (let i = o; i < o + 4; i++) used.add(i);
    return v4(V, o);
  };
  let out = code;
  for (const fn of ['tfU']) {
    const m0 = new RegExp(`fn ${fn}\\(i: i32\\) -> vec4f \\{ return u\\.lr\\[(\\d+) \\+ i\\]; \\}`).exec(out),
      R = m0 ? +m0[1] : -1;
    if (R >= 0 && L.lr)
      out = out.replace(new RegExp(`\\b${fn}\\((\\d+)\\)(?:\\.([xyzwrgba]{1,4})\\b)?`, 'g'), (m, i, sw) =>
        R + +i < L.lr.count ? (val(L.lr.at + (R + +i) * 4, sw) ?? m) : m,
      );
  }
  return out.replace(
    /(?<![.\w])u\.(\w+)(?:\[(\d+)u?\])?(?:\.(\w+))?(?:\.([xyzwrgba]{1,4})\b)?/g,
    (m, name, idx, f1, f2) => {
      const e = L[name];
      if (!e || typeof e !== 'object') return m;
      const swz = f1 === undefined || /^[xyzwrgba]{1,4}$/.test(f1);
      if (e.kind === 'v') return idx !== undefined || f2 || !swz ? m : (val(e.at, f1) ?? m);
      if (idx === undefined || !(+idx < e.count)) return m;
      if (e.kind === 'a') return f2 || !swz ? m : (val(e.at + idx * 4, f1) ?? m);
      if (e.kind === 'L') {
        const o = e.at + idx * 20;
        if (f1 === undefined) {
          if (!ok(o, 20)) return m;
          for (let i = o; i < o + 20; i++) used.add(i);
          return `Light(${LF.map((_, k) => v4(V, o + k * 4)).join(', ')})`;
        }
        const k = LF.indexOf(f1);
        return k < 0 ? m : (val(o + k * 4, f2) ?? m);
      }
      return m;
    },
  );
}

export const tables = (code) =>
  /\b(CLS|TILE)\s*\[[^\]]*\]\s*=[^=]/.test(code)
    ? code
    : code.replace(/var<private> (CLS|TILE): array/g, 'const $1: array');

export function optics(code, K) {
  const re = /fn opLoad\(\) \{([^}]*)\}/,
    m = re.exec(code);
  if (!m) return code;
  const n = (m[1].match(/opK\d+ = bitcast<vec4f>\(opB\[\d+\]\);/g) || []).length;
  if (!n || n * 4 > K.length || m[1].replace(/opK\d+ = bitcast<vec4f>\(opB\[\d+\]\);/g, '').trim()) return code;
  if ((code.match(/\bopK\d+(\.\w+)?\s*=[^=]/g) || []).length !== n) return code;
  let out = code
    .replace(re, 'fn opLoad() {}')
    .replace(/var<private> opK(\d+): vec4f;/g, (s, i) => (+i < n ? `const opK${i} = ${v4(K, i * 4)};` : s));
  return swap(
    out,
    'fn opOn() -> bool { return bitcast<f32>(opB[0].x) > 0.0 && u.k3.z < 0.5 && bitcast<f32>(opB[14].w) > 0.0; }',
    K[0] > 0
      ? 'fn opOn() -> bool { return u.k3.z < 0.5 && bitcast<f32>(opB[14].w) > 0.0; }'
      : 'fn opOn() -> bool { return false; }',
  );
}

export function cutDepth(code) {
  const a = 'if (s.alpha < 0.5) { discard; }',
    i = code.indexOf(a),
    j = code.lastIndexOf('return vec4f(col, 1.0);');
  if (i < 0 || j < i) return null;
  const f = code.indexOf('@fragment');
  if (f < 0 || f > i) return null;
  const o = code.indexOf('{', f),
    body = code.slice(o + 1, i);
  if (/\breturn\b|\bdiscard\b/.test(body) || /\bdiscard\b|frag_depth/.test(code.slice(i + a.length))) return null;
  let d = 0;
  for (const ch of body) {
    if (ch === '{') d++;
    else if (ch === '}') d--;
  }
  return d === 0 ? code.slice(0, i + a.length) + '\n  return vec4f(0.0);\n' + code.slice(j + 23) : null;
}
