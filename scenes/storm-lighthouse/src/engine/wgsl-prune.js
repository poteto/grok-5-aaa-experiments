const DECL_KW = new Set([
  'fn',
  'struct',
  'alias',
  'const',
  'override',
  'var',
  'enable',
  'requires',
  'diagnostic',
  'const_assert',
]);
const STAGE_ATTR = new Set(['vertex', 'fragment', 'compute']);

const isIdentStart = (c) => (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
const isIdentCont = (c) => isIdentStart(c) || (c >= 48 && c <= 57);
const isSpace = (c) => c === 32 || c === 9 || c === 10 || c === 13;

function skipWs(s, i) {
  const n = s.length;
  while (i < n && isSpace(s.charCodeAt(i))) i++;
  return i;
}

function readIdent(s, i) {
  const n = s.length;
  if (i >= n || !isIdentStart(s.charCodeAt(i))) return null;
  let j = i + 1;
  while (j < n && isIdentCont(s.charCodeAt(j))) j++;
  return { text: s.slice(i, j), end: j };
}

function matchDelim(s, i, openC, closeC) {
  const n = s.length;
  if (i >= n || s.charCodeAt(i) !== openC) return -1;
  let depth = 1;
  i++;
  while (i < n && depth > 0) {
    const c = s.charCodeAt(i);
    if (c === openC) depth++;
    else if (c === closeC) depth--;
    i++;
  }
  return depth === 0 ? i : -1;
}

export function stripWgslComments(src) {
  const n = src.length;
  let out = '';
  let i = 0;
  let seg = 0;
  while (i < n) {
    const c = src.charCodeAt(i);
    if (c === 47 && i + 1 < n) {
      const c2 = src.charCodeAt(i + 1);
      if (c2 === 47) {
        if (i > seg) out += src.slice(seg, i);
        i += 2;
        while (i < n && src.charCodeAt(i) !== 10) i++;
        seg = i;
        continue;
      }
      if (c2 === 42) {
        if (i > seg) out += src.slice(seg, i);
        i += 2;
        let depth = 1;
        while (i < n && depth > 0) {
          const a = src.charCodeAt(i);
          if (a === 47 && i + 1 < n && src.charCodeAt(i + 1) === 42) {
            depth++;
            i += 2;
          } else if (a === 42 && i + 1 < n && src.charCodeAt(i + 1) === 47) {
            depth--;
            i += 2;
          } else i++;
        }
        out += ' ';
        seg = i;
        continue;
      }
    }
    i++;
  }
  if (seg < n) out += src.slice(seg);
  return out;
}

function evalNumCmp(a, op, b) {
  if (op === '<') return a < b;
  if (op === '>') return a > b;
  if (op === '<=') return a <= b;
  if (op === '>=') return a >= b;
  if (op === '==') return a === b;
  if (op === '!=') return a !== b;
  return null;
}

function splitTopLevel(s, opStr) {
  const parts = [];
  let depth = 0,
    start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 40 || c === 91) depth++;
    else if (c === 41 || c === 93) depth--;
    else if (depth === 0 && s.startsWith(opStr, i)) {
      parts.push(s.slice(start, i));
      i += opStr.length - 1;
      start = i + 1;
    }
  }
  if (parts.length) {
    parts.push(s.slice(start));
    return parts;
  }
  return null;
}

function evalConstCond(cond) {
  let c = cond.trim();
  while (c.startsWith('(') && matchDelim(c, 0, 40, 41) === c.length) c = c.slice(1, -1).trim();
  if (c === 'false') return false;
  if (c === 'true') return true;
  const orParts = splitTopLevel(c, '||');
  if (orParts) {
    let allFalse = true,
      pureSoFar = true;
    for (const p of orParts) {
      const v = evalConstCond(p);
      if (v === true && pureSoFar) return true;
      if (v !== false) {
        allFalse = false;
        if (/[A-Za-z_]\w*\s*\(/.test(p)) pureSoFar = false;
      }
    }
    return allFalse ? false : null;
  }
  const andParts = splitTopLevel(c, '&&');
  if (andParts) {
    let allTrue = true,
      pureSoFar = true;
    for (const p of andParts) {
      const v = evalConstCond(p);
      if (v === false && pureSoFar) return false;
      if (v !== true) {
        allTrue = false;
        if (/[A-Za-z_]\w*\s*\(/.test(p)) pureSoFar = false;
      }
    }
    return allTrue ? true : null;
  }
  if (c.startsWith('!')) {
    const inner = evalConstCond(c.slice(1));
    if (inner !== null) return !inner;
  }
  const m =
    /^\(?\s*(-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*[fiu]?\s*\)?\s*(<=|>=|<|>|==|!=)\s*\(?\s*(-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*[fiu]?\s*\)?$/.exec(
      c,
    );
  if (m) return evalNumCmp(+m[1], m[2], +m[3]);
  return null;
}

export function pruneConstBranches(clean) {
  let s = clean;
  if (s.includes('fn tOff(bit: u32) -> bool { return false; }')) {
    s = s.replace(/!\s*tOff\(\s*\d+u?\s*\)/g, 'true').replace(/\btOff\(\s*\d+u?\s*\)/g, 'false');
  }
  if (!s.includes('false') && !s.includes('true') && !/\bif\s*\([^;\n{]*\(\s*-?\d/.test(s)) return s;
  for (let pass = 0; pass < 5; pass++) {
    let changed = false;
    let out = '';
    let pos = 0;
    const re = /\bif\s*\(/g;
    let m;
    while ((m = re.exec(s))) {
      const before = s.slice(Math.max(0, m.index - 12), m.index);
      if (/\belse\s*$/.test(before)) continue;
      const p0 = m.index + m[0].length - 1;
      const p1 = matchDelim(s, p0, 40, 41);
      if (p1 < 0) continue;
      const val = evalConstCond(s.slice(p0 + 1, p1 - 1));
      if (val === null) continue;
      const k = skipWs(s, p1);
      if (k >= s.length || s.charCodeAt(k) !== 123) continue;
      const b1 = matchDelim(s, k, 123, 125);
      if (b1 < 0) continue;
      const k2 = skipWs(s, b1);
      let hasElse = false,
        elseStart = -1,
        elseEnd = -1,
        elseIfStart = -1;
      if (s.startsWith('else', k2) && !isIdentCont(s.charCodeAt(k2 + 4) || 0)) {
        const k3 = skipWs(s, k2 + 4);
        if (s.charCodeAt(k3) === 123) {
          elseStart = k3;
          elseEnd = matchDelim(s, k3, 123, 125);
          if (elseEnd > 0) hasElse = true;
        } else if (s.startsWith('if', k3) && !isIdentCont(s.charCodeAt(k3 + 2) || 0)) {
          elseIfStart = k3;
        }
      }
      if (elseIfStart >= 0) {
        if (val === false) {
          out += s.slice(pos, m.index);
          pos = elseIfStart;
          re.lastIndex = pos;
          changed = true;
        }
        continue;
      }
      out += s.slice(pos, m.index);
      if (val === true) {
        out += s.slice(k, b1);
        pos = hasElse ? elseEnd : b1;
      } else {
        out += hasElse ? s.slice(elseStart, elseEnd) : '';
        pos = hasElse ? elseEnd : b1;
      }
      re.lastIndex = pos;
      changed = true;
    }
    if (!changed) break;
    out += s.slice(pos);
    s = out;
  }
  return s;
}

export function parseTopLevel(clean) {
  const n = clean.length;
  const decls = [];
  let i = skipWs(clean, 0);
  while (i < n) {
    if (clean.charCodeAt(i) === 59) {
      i = skipWs(clean, i + 1);
      continue;
    }
    const start = i;
    let stage = null;
    while (i < n && clean.charCodeAt(i) === 64 /* @ */) {
      i = skipWs(clean, i + 1);
      const attr = readIdent(clean, i);
      if (!attr) return null;
      if (STAGE_ATTR.has(attr.text)) stage = attr.text;
      i = skipWs(clean, attr.end);
      if (i < n && clean.charCodeAt(i) === 40) {
        const endP = matchDelim(clean, i, 40, 41);
        if (endP < 0) return null;
        i = skipWs(clean, endP);
      }
    }
    const kw = readIdent(clean, i);
    if (!kw || !DECL_KW.has(kw.text)) return null;
    const kind = kw.text;
    i = skipWs(clean, kw.end);
    if (kind === 'enable' || kind === 'requires' || kind === 'diagnostic' || kind === 'const_assert') {
      let pDepth = 0;
      while (i < n) {
        const c = clean.charCodeAt(i);
        if (c === 40) pDepth++;
        else if (c === 41) pDepth--;
        else if (c === 59 && pDepth === 0) {
          i++;
          break;
        }
        i++;
      }
      decls.push({ kind, name: null, stage: null, start, end: i, text: clean.slice(start, i) });
      i = skipWs(clean, i);
      continue;
    }
    if (kind === 'var' && i < n && clean.charCodeAt(i) === 60) {
      const endA = matchDelim(clean, i, 60, 62);
      if (endA < 0) return null;
      i = skipWs(clean, endA);
    }
    const nm = readIdent(clean, i);
    if (!nm) return null;
    const name = nm.text;
    i = skipWs(clean, nm.end);
    if (kind === 'fn') {
      if (i >= n || clean.charCodeAt(i) !== 40) return null;
      const endP = matchDelim(clean, i, 40, 41);
      if (endP < 0) return null;
      i = skipWs(clean, endP);
      while (i < n && clean.charCodeAt(i) !== 123) {
        const c = clean.charCodeAt(i);
        if (c === 40) {
          i = matchDelim(clean, i, 40, 41);
          if (i < 0) return null;
        } else i++;
      }
      if (i >= n || clean.charCodeAt(i) !== 123) return null;
      const endB = matchDelim(clean, i, 123, 125);
      if (endB < 0) return null;
      i = endB;
    } else if (kind === 'struct') {
      if (i >= n || clean.charCodeAt(i) !== 123) return null;
      const endB = matchDelim(clean, i, 123, 125);
      if (endB < 0) return null;
      i = skipWs(clean, endB);
      if (i < n && clean.charCodeAt(i) === 59) i++;
    } else {
      let pDepth = 0,
        bDepth = 0,
        cDepth = 0;
      while (i < n) {
        const c = clean.charCodeAt(i);
        if (c === 40) pDepth++;
        else if (c === 41) pDepth--;
        else if (c === 91) bDepth++;
        else if (c === 93) bDepth--;
        else if (c === 123) cDepth++;
        else if (c === 125) cDepth--;
        else if (c === 59 && pDepth === 0 && bDepth === 0 && cDepth === 0) {
          i++;
          break;
        }
        i++;
      }
      if (pDepth !== 0 || bDepth !== 0 || cDepth !== 0) return null;
    }
    decls.push({ kind, name, stage, start, end: i, text: clean.slice(start, i) });
    i = skipWs(clean, i);
  }
  return decls;
}

function collectIdents(text, out) {
  const n = text.length;
  let i = 0;
  while (i < n) {
    const c = text.charCodeAt(i);
    if (isIdentStart(c)) {
      const prev = i > 0 ? text.charCodeAt(i - 1) : 0;
      let j = i + 1;
      while (j < n && isIdentCont(text.charCodeAt(j))) j++;
      if (prev !== 46 /* . */) out.push(text.slice(i, j));
      i = j;
    } else {
      i++;
    }
  }
}

export function pruneWgsl(src, opts = {}) {
  if (typeof src !== 'string' || src.length < 256) {
    return { code: src, pruned: false, entryPoints: [] };
  }
  const { entryPoints = null, foldBranches = true, minifyWhitespace = true } = opts;
  let clean = stripWgslComments(src);
  if (foldBranches) clean = pruneConstBranches(clean);
  const decls = parseTopLevel(clean);
  if (!decls || !decls.length) {
    return { code: src, pruned: false, entryPoints: [] };
  }
  const fnByName = new Map();
  const allEps = [];
  for (let idx = 0; idx < decls.length; idx++) {
    const d = decls[idx];
    if (d.kind === 'fn' && d.name) {
      let arr = fnByName.get(d.name);
      if (!arr) {
        arr = [];
        fnByName.set(d.name, arr);
      }
      arr.push(idx);
    }
    if (d.stage && d.name) allEps.push(d.name);
  }
  const epSet = entryPoints && entryPoints.length ? new Set(entryPoints) : null;
  const keep = new Uint8Array(decls.length);
  const queue = [];
  const mark = (idx) => {
    if (!keep[idx]) {
      keep[idx] = 1;
      queue.push(idx);
    }
  };
  let matchedEp = 0;
  for (let idx = 0; idx < decls.length; idx++) {
    const d = decls[idx];
    if (d.kind !== 'fn') {
      mark(idx);
    } else if (d.stage) {
      if (!epSet || epSet.has(d.name)) {
        mark(idx);
        matchedEp++;
      }
    }
  }
  if (epSet && matchedEp < epSet.size) return { code: src, pruned: false, entryPoints: allEps };
  if (!epSet && matchedEp === 0) return { code: src, pruned: false, entryPoints: allEps };
  const ids = [];
  let head = 0;
  while (head < queue.length) {
    const d = decls[queue[head++]];
    ids.length = 0;
    collectIdents(d.text, ids);
    for (let k = 0; k < ids.length; k++) {
      const targets = fnByName.get(ids[k]);
      if (targets) {
        for (let t = 0; t < targets.length; t++) mark(targets[t]);
      }
    }
  }
  const parts = [];
  for (let idx = 0; idx < decls.length; idx++) {
    if (keep[idx]) parts.push(decls[idx].text);
  }
  let out = parts.join('\n');
  if (minifyWhitespace) {
    out = out.replace(/[ \t]+/g, ' ').replace(/\n[ \t]*\n+/g, '\n');
  }
  return { code: out, pruned: true, entryPoints: allEps };
}

const enabled = () => {
  if (globalThis.__wgslPruneOff) return false;
  try {
    if (typeof location !== 'undefined' && /[?&]wgslPrune=0\b/.test(location.search)) return false;
  } catch {}
  return true;
};

export function installWgslPruner() {
  const D = globalThis.GPUDevice?.prototype;
  if (!D || globalThis.__wgslPrunerInstalled || !enabled()) return;
  globalThis.__wgslPrunerInstalled = true;
  const stats = (globalThis.__wgslPruneStats = {
    modules: 0,
    prunedModules: 0,
    cacheHits: 0,
    origBytes: 0,
    prunedBytes: 0,
    cpuMs: 0,
  });
  const rawCsm = D.createShaderModule;
  const textCache = new Map();
  D.createShaderModule = function (d, ...rest) {
    if (!enabled() || !d || typeof d.code !== 'string' || d.code.length < 256) {
      return rawCsm.call(this, d, ...rest);
    }
    stats.modules++;
    stats.origBytes += d.code.length;
    let entry = textCache.get(d.code);
    if (entry) {
      stats.cacheHits++;
    } else {
      const t0 = performance.now();
      entry = pruneWgsl(d.code, { foldBranches: true, minifyWhitespace: true });
      stats.cpuMs += performance.now() - t0;
      if (textCache.size < 1024) textCache.set(d.code, entry);
    }
    const useCode = entry.pruned && entry.code.length < d.code.length ? entry.code : d.code;
    if (useCode !== d.code) stats.prunedModules++;
    stats.prunedBytes += useCode.length;
    return rawCsm.call(this, useCode === d.code ? d : { ...d, code: useCode }, ...rest);
  };
}

installWgslPruner();
