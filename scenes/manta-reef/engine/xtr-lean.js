const strip = (s) => s.replace(/\/\/[^\n]*/g, '');
const words = (s) => new Set(s.match(/[A-Za-z_]\w*/g) || []);

export function inlineTables(src) {
  let out = src;
  for (const m of src.matchAll(/var\s+(\w+)\s*=\s*(\w+)\s*;/g)) {
    const [all, v, c] = m;
    if (!new RegExp(`\\bconst\\s+${c}\\s*(?::[^=]*)?=\\s*array\\b`).test(src)) continue;
    const rest = strip(out.replace(all, ''));
    const uses = (rest.match(new RegExp(`(?<![.\\w])${v}\\b`, 'g')) || []).length,
      reads = (rest.match(new RegExp(`(?<![.\\w&])${v}\\s*\\[`, 'g')) || []).length;
    if (
      !uses ||
      uses !== reads ||
      new RegExp(`(?<![.\\w])${v}\\s*\\[[^\\]]*\\](?:\\.\\w+)?\\s*(?:[-+*/]?=(?!=)|\\+\\+|--)`).test(rest)
    )
      continue;
    out = strip(out.replace(all, '')).replace(new RegExp(`(?<![.\\w])${v}(\\s*\\[)`, 'g'), c + '$1');
  }
  return out;
}

function statements(s, from, to) {
  const out = [];
  let a = from,
    depth = 0,
    paren = 0;
  for (let i = from; i < to; i++) {
    const ch = s[i];
    if (ch === '(') paren++;
    else if (ch === ')') paren--;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0 && !/^\s*(else\b|;)/.test(s.slice(i + 1, i + 40))) {
        out.push({ a, b: i + 1, text: s.slice(a, i + 1) });
        a = i + 1;
      }
    } else if (ch === ';' && depth === 0 && paren === 0) {
      out.push({ a, b: i + 1, text: s.slice(a, i + 1) });
      a = i + 1;
    }
  }
  return out;
}
const close = (s, i) => {
  let d = 0;
  for (; i < s.length; i++) {
    if (s[i] === '{') d++;
    else if (s[i] === '}' && !--d) return i;
  }
  return -1;
};
const writes = (t) => {
  const w = new Set();
  for (const m of t.matchAll(/(?<![.\w])(\w+)(?:\.\w+|\[[^\]]*\])*\s*(?:[-+*/%&|^]?=(?!=)|\+\+|--)/g)) w.add(m[1]);
  for (const m of t.matchAll(/&(\w+)/g)) w.add(m[1]);
  return w;
};

export function sinkShadow(src, entry = 'fs', call = /\b(?:sunShadow|xtrShadow)\(/) {
  const s = strip(src),
    f = new RegExp(`fn\\s+${entry}\\s*\\([^)]*\\)[^{]*\\{`).exec(s);
  if (!f) return src;
  const a = f.index + f[0].length,
    b = close(s, a - 1);
  if (b < 0) return src;
  const S = statements(s, a, b);
  const k = S.findIndex((q, i) => i > 0 && /^\s*if\b/.test(q.text) && call.test(q.text));
  if (k < 1) return src;
  const decl = /^\s*var\s+(\w+)\s*(?::[^=]*)?=/.exec(S[k - 1].text);
  if (!decl) return src;
  const x = decl[1],
    blk = S[k - 1].text + S[k].text,
    reads = words(blk);
  const locals = new Set([...S[k].text.matchAll(/\b(?:let|var)\s+(\w+)/g)].map((m) => m[1]));
  for (const w of writes(S[k].text)) if (w !== x && !locals.has(w)) return src;
  if (/\b(return|discard)\b/.test(blk)) return src;
  let j = k + 1;
  const held = new Set();
  for (; j < S.length; j++) {
    const t = S[j].text;
    if (words(t).has(x) || /\b(return|discard)\b/.test(t)) break;
    let stop = false;
    for (const w of writes(t))
      if (reads.has(w) && !locals.has(w)) {
        if (
          S.slice(0, k - 1).some((q) => new RegExp(`^\\s*var\\s+${w}\\b`).test(q.text)) &&
          !new RegExp(`&${w}\\b`).test(s)
        )
          held.add(w);
        else {
          stop = true;
          break;
        }
      }
    if (stop) break;
  }
  if (j === k + 1 || j >= S.length) return src;
  let moved = blk,
    pre = '';
  for (const w of held) {
    pre += `\n  let lean_${w} = ${w};`;
    moved = moved.replace(new RegExp(`(?<![.\\w])${w}\\b`, 'g'), 'lean_' + w);
  }
  return s.slice(0, S[k - 1].a) + pre + s.slice(S[k].b, S[j].a) + moved + s.slice(S[j].a);
}

const lit = (v) => {
  if (!Number.isFinite(v) || Math.abs(v) > 1e30) return null;
  let t = String(v);
  if (!/[.e]/.test(t)) t += '.0';
  return v < 0 ? `(${t})` : t;
};
const DECL =
  /@group\((\d+)\)\s*@binding\((\d+)\)\s*var<(?:uniform|storage\s*,\s*read)>\s*(\w+)\s*:\s*array<vec4f\s*(?:,\s*(\d+)u?)?>\s*;/g;

export const uniformArrays = (src) =>
  [...src.matchAll(DECL)].map((m) => ({ all: m[0], group: +m[1], binding: +m[2], name: m[3], n: m[4] ? +m[4] : 0 }));

export function foldUniform(src, u, vals) {
  const n = Math.floor(vals.length / 4);
  if (!n || (u.n && n < u.n)) return null;
  const L = Array.from(vals.subarray(0, n * 4), lit);
  if (L.includes(null)) return null;
  let bad = false;
  const at = (i, c) => {
    const v = L[i * 4 + c];
    if (i >= n || v === undefined) {
      bad = true;
      return '0.0';
    }
    return v;
  };
  const ch = (c) => (/\d/.test(c) ? +c : Math.max('xyzw'.indexOf(c), 'rgba'.indexOf(c)));
  const vec = (a) => (a.length === 1 ? a[0] : `vec${a.length}f(${a.join(', ')})`);
  const name = `(?<![.\\w])${u.name}\\s*\\[\\s*(\\d+)u?\\s*\\]`;
  let out = strip(src).replace(u.all, '');
  out = out.replace(new RegExp(name + '\\s*\\[\\s*([0-3])u?\\s*\\]', 'g'), (_, i, c) => at(+i, +c));
  out = out.replace(new RegExp(name + '\\.([xyzw]{1,4}|[rgba]{1,4})(?![\\w])', 'g'), (_, i, c) =>
    vec([...c].map((k) => at(+i, ch(k)))),
  );
  out = out.replace(new RegExp(name + '(?![\\w.\\[])', 'g'), (_, i) => vec([0, 1, 2, 3].map((k) => at(+i, k))));
  return bad || new RegExp(`(?<![.\\w])${u.name}\\b`).test(out) ? null : out;
}

export function watchUniforms(device) {
  const mem = new WeakMap(),
    subs = new Set(),
    q = device.queue,
    wb = q.writeBuffer,
    BU = GPUBufferUsage;
  const small = (size, usage) => size <= 1024 && usage & (BU.UNIFORM | BU.STORAGE) && !(usage & BU.MAP_READ);
  const mk = device.createBuffer;
  device.createBuffer = function (desc) {
    const b = mk.call(this, desc);
    try {
      if (desc?.mappedAtCreation && small(desc.size, desc.usage)) {
        const get = b.getMappedRange,
          un = b.unmap;
        let r = null;
        b.getMappedRange = function (...a) {
          const x = get.apply(this, a);
          if (!a[0]) r = x;
          return x;
        };
        b.unmap = function () {
          if (r) {
            const m = new Uint8Array(b.size);
            m.set(new Uint8Array(r));
            mem.set(b, m);
            r = null;
          }
          return un.call(this);
        };
      }
    } catch {}
    return b;
  };
  q.writeBuffer = function (buf, off, data, dOff = 0, size) {
    try {
      if (small(buf.size, buf.usage)) {
        const es = data.BYTES_PER_ELEMENT || 1,
          src = data.buffer ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
        const part = src.subarray(dOff * es, size === undefined ? src.byteLength : (dOff + size) * es);
        let m = mem.get(buf);
        if (!m) mem.set(buf, (m = new Uint8Array(buf.size)));
        m.set(part, off);
        for (const f of subs) f(buf, m);
      }
    } catch {}
    return size === undefined ? wb.call(this, buf, off, data, dOff) : wb.call(this, buf, off, data, dOff, size);
  };
  return { get: (b) => mem.get(b), on: (f) => subs.add(f) };
}

export async function leanTwins(
  twin,
  src,
  make,
  { fold = true, groups = [], watch = null, tables = true, sink = true, orig = null } = {},
) {
  const done = [],
    used = new Set();
  const any = src.v || src.m || '';
  let fn = (s) => s,
    guard = null;
  if (fold && watch)
    for (const u of uniformArrays(any)) {
      const res = groups[u.group]?.entries?.find?.((e) => e.binding === u.binding)?.resource,
        buf = res?.buffer,
        m = buf && !res.offset && watch.get(buf);
      if (!m || m.byteLength < u.n * 16) continue;
      const snap = m.slice(),
        vals = new Float32Array(snap.buffer);
      if (foldUniform(any, u, vals) === null) continue;
      fn = (s) => foldUniform(s, u, vals) || s;
      guard = { buf, snap };
      break;
    }
  const base = orig ? {} : { ...twin },
    lean = {};
  await Promise.all(
    ['v', 's', 'm', 'n']
      .filter((k) => src[k] && twin[k])
      .map(async (k) => {
        const mine = [];
        let code = fn(src[k]);
        const step = (name, next) => {
          if (next !== code) {
            mine.push(name);
            code = next;
          }
        };
        if (code !== src[k]) mine.push('fold');
        if (tables) step('tables', inlineTables(code));
        if (sink) step('sink', sinkShadow(code, k === 'm' || k === 'n' ? 'fs' : 'xtrfs'));
        if (code === src[k]) return;
        try {
          lean[k] = await make(k, code);
          done.push(k);
          mine.forEach((m) => used.add(m));
        } catch (err) {
          console.warn('lean: skipped', k, String(err?.message || err).slice(0, 200));
        }
      }),
  );
  let want = true,
    holds = true;
  const apply = () => {
    for (const k in lean) twin[k] = want && holds ? lean[k] : (base[k] ||= orig(k));
  };
  const set = (on) => {
    want = !!on;
    apply();
  };
  if (guard) {
    const same = (m) => {
      for (let i = 0; i < m.length; i++) if (m[i] !== guard.snap[i]) return false;
      return true;
    };
    holds = same(watch.get(guard.buf));
    watch.on((b, m) => {
      if (b === guard.buf) {
        holds = same(m);
        apply();
      }
    });
  }
  apply();
  return {
    done,
    rewrites: [...used].sort(),
    folded: !!guard,
    set,
    live: () => want && holds && done.length > 0,
    holds: () => holds,
  };
}
