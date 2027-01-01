//
//
const ROOT = new URL('../../', import.meta.url).href;
const steps = [];
const chain = (globalThis.__briskRewrite ||= []);
const want = new Map(); //
const seen = new Set();

export const hash = (s) => {
  let a = 0x811c9dc5 | 0,
    b = 7;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = (Math.imul(b, 31) + c) | 0;
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
};

//
export function register(def) {
  const S = Object.assign(def.api || {}, { def, on: false, stats: { used: {} } });
  S.use = (k) => {
    S.stats.used[k] = (S.stats.used[k] || 0) + 1;
  };
  steps.push(S);
  S.tally = [0, 0];
  (globalThis.__briskTrim ||= {})[def.name] = S;
  for (const f in def.files || {}) {
    const u = ROOT + f;
    if (!want.has(u)) {
      want.set(u, []);
      rewrite.urls.push(u);
    }
    want.get(u).push(S);
  }
  return S;
}

function aside(name, q, o, gallery) {
  if (q.get('brisk.' + name) === '0' || q.get('brisk') === '0') return 'off';
  if (o.baking) return 'baking';
  if (q.get('q') === 'ref' || o.quality === 'ref') return 'ref';
  if (!gallery && (o.isolate || o.debug || (q.has('isolate') && q.get('isolate') !== '0'))) return 'isolate';
  return '';
}

//
//
//
export function edit(s, e) {
  if (typeof e === 'function') return e(s);
  const [a, b, n, h, whole] = e,
    i = s.indexOf(a);
  if (i < 0 || s.indexOf(a, i + 1) >= 0) return null;
  if (n && hash(s.slice(i, i + n)) !== h) return null;
  return s.slice(0, i) + b + s.slice(i + (whole ? n : a.length));
}

//
const KW = /^(return|typeof|instanceof|in|of|new|delete|void|throw|case|do|else|yield|await)$/;
export function relocate(s, base) {
  const out = [];
  let last = 0,
    i = 0,
    dyn = false;
  const n = s.length,
    tpl = [];
  let depth = 0;
  const toks = []; //
  const abs = (sp) => (/^(\.{0,2})\//.test(sp) ? new URL(sp, base).href : sp);
  const put = (a, b, t) => {
    out.push(s.slice(last, a), t);
    last = b;
  };
  let prev = null,
    mode = 0,
    par = 0,
    par0 = 0;
  const closes = [];
  const push = (t, v, a, b) => {
    if (mode === 3) {
      mode = 0;
      if (t === 's' && /^\s*\)/.test(s.slice(b, b + 8))) put(a, b, JSON.stringify(abs(v.slice(1, -1))));
      else {
        put(prev[3], prev[3], '__btU(');
        dyn = true;
        closes.push(par0);
      }
    }
    if (t === 'i' && !(prev && (prev[1] === '.' || prev[1] === '?.'))) {
      if (v === 'import') mode = 1;
      else if (v === 'export') mode = 2;
    } else if (mode && prev && (prev[1] === 'import' || prev[1] === 'export') && prev[0] === 'i') {
      if (prev[1] === 'import' && v === '(') {
        mode = 3;
        par0 = par;
      } else if (prev[1] === 'import' && v === '.') mode = 4;
      else if (prev[1] === 'export' && v !== '{' && v !== '*') mode = 0;
      else if (prev[1] === 'import' && t === 's') {
        put(a, b, JSON.stringify(abs(v.slice(1, -1))));
        mode = 0;
      }
    } else if (mode === 1 || mode === 2) {
      if (t === 's') {
        if (prev[1] === 'from') put(a, b, JSON.stringify(abs(v.slice(1, -1))));
        mode = 0;
      } else if (v === ';' || v === '=' || v === '(') mode = 0;
    } else if (mode === 4) {
      if (v === 'meta' && /^\s*\.\s*url\b/.test(s.slice(b, b + 12))) {
        const e = b + /^\s*\.\s*url\b/.exec(s.slice(b, b + 12))[0].length;
        put(toks[toks.length - 2][2], e, JSON.stringify(base));
      } else throw new Error('import.meta');
      mode = 0;
    }
    prev = [t, v, a, b];
    toks.push(prev);
    if (toks.length > 4) toks.shift();
  };
  const scanT = (st) => {
    while (i < n) {
      const c = s[i];
      if (c === '\\') {
        i += 2;
        continue;
      }
      if (c === '`') {
        i++;
        push('t', '`', st, i);
        return;
      }
      if (c === '$' && s[i + 1] === '{') {
        i += 2;
        push('t', '${', st, i);
        tpl.push(depth);
        depth++;
        return;
      }
      i++;
    }
  };
  while (i < n) {
    const c = s.charCodeAt(i),
      ch = s[i];
    if (c <= 32 || c === 160 || c === 0xfeff) {
      i++;
      continue;
    }
    if (ch === '/' && s[i + 1] === '/') {
      const e = s.indexOf('\n', i);
      i = e < 0 ? n : e;
      continue;
    }
    if (ch === '/' && s[i + 1] === '*') {
      const e = s.indexOf('*/', i + 2);
      i = e < 0 ? n : e + 2;
      continue;
    }
    const st = i;
    if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 36 || c > 127 || ch === '#') {
      i++;
      while (i < n) {
        const d = s.charCodeAt(i);
        if ((d >= 65 && d <= 90) || (d >= 97 && d <= 122) || (d >= 48 && d <= 57) || d === 95 || d === 36 || d > 127)
          i++;
        else break;
      }
      push('i', s.slice(st, i), st, i);
      continue;
    }
    if (c >= 48 && c <= 57) {
      i++;
      while (i < n && /[\w.]/.test(s[i])) i++;
      push('n', '0', st, i);
      continue;
    }
    if (ch === '"' || ch === "'") {
      i++;
      while (i < n && s[i] !== ch) i += s[i] === '\\' ? 2 : 1;
      i++;
      push('s', s.slice(st, i), st, i);
      continue;
    }
    if (ch === '`') {
      i++;
      scanT(st);
      continue;
    }
    if (
      ch === '/' &&
      (!prev ||
        (prev[0] === 'i'
          ? KW.test(prev[1])
          : prev[0] === 'p'
            ? !(prev[1] === ')' || prev[1] === ']' || prev[1] === '++' || prev[1] === '--')
            : prev[1] === '${'))
    ) {
      i++;
      let cl = false;
      while (i < n) {
        const d = s[i];
        if (d === '\\') {
          i += 2;
          continue;
        }
        if (d === '[') cl = true;
        else if (d === ']') cl = false;
        else if (d === '/' && !cl) break;
        else if (d === '\n') break;
        i++;
      }
      i++;
      while (i < n && /\w/.test(s[i])) i++;
      push('r', '/', st, i);
      continue;
    }
    if (ch === '}' && tpl.length && tpl[tpl.length - 1] === depth - 1) {
      tpl.pop();
      depth--;
      i++;
      scanT(st);
      continue;
    }
    if (ch === '{') {
      depth++;
      par += 1e6;
    } else if (ch === '}') {
      depth--;
      par -= 1e6;
    }
    if (ch === '(') par++;
    else if (ch === ')') {
      if (closes.length && closes[closes.length - 1] === par) {
        closes.pop();
        put(i, i, ')');
      }
      par--;
    } else if (ch === '[') par += 1000;
    else if (ch === ']') par -= 1000;
    else if (ch === ',' && closes.length && closes[closes.length - 1] === par) throw new Error('import options');
    const two = s.substr(i, 2);
    i += two === '?.' || two === '++' || two === '--' ? 2 : 1;
    push('p', s.slice(st, i), st, i);
  }
  if (depth !== 0 || tpl.length) throw new Error('unbalanced');
  out.push(s.slice(last));
  return { src: out.join(''), dyn };
}

const blob = (s) => URL.createObjectURL(new Blob([s], { type: 'text/javascript' }));
const addMap = (imports) => {
  const el = document.createElement('script');
  el.type = 'importmap';
  el.textContent = JSON.stringify({ imports });
  document.head.appendChild(el);
};
globalThis.__briskTrimU = (base) => (sp) => {
  sp = String(sp);
  return /^(\.{0,2})\//.test(sp) ? new URL(sp, base).href : sp;
};

//
//
//
//
const norm = (u) => {
  u = String(u);
  if (u.startsWith(ROOT)) return u.split('?')[0];
  if (/^[a-z]+:\/\//.test(u)) return u;
  return new URL(u.replace(/^(\.\/|\/)?(rt\/)?/, ''), ROOT).href;
};
const headOf = (S) => `const ${S.def.alias}=globalThis.__briskTrim[${JSON.stringify(S.def.name)}];`;
function rewrite(url, src) {
  if (typeof src !== 'string') return src;
  const key = norm(url),
    who = want.get(key);
  if (!who) return src;
  seen.add(key);
  let s = src,
    head = '';
  for (const S of who) {
    if (s.includes(headOf(S))) continue;
    let hit = 0;
    for (const e of S.def.files[key.slice(ROOT.length)]) {
      let r = null;
      try {
        r = edit(s, e);
      } catch {}
      if (r != null && r !== s) {
        s = r;
        hit++;
      } else S.tally[1]++;
    }
    if (hit) {
      S.tally[0] += hit;
      head += headOf(S);
    }
  }
  return head ? head + s : src;
}
rewrite.urls = [];
rewrite.files = rewrite.modules = rewrite.targets = rewrite.urls;
chain.push(rewrite);

const LIST = ['urls', 'files', 'modules', 'targets', 'paths', 'want', 'wants', 'keys', 'list'];
const listOf = (o) => {
  for (const k of LIST) {
    const l = o && o[k];
    if (l && typeof l !== 'string' && typeof l[Symbol.iterator] === 'function')
      return [...(l instanceof Map ? l.keys() : l)].map(String).map(norm);
  }
  return null;
};
const ownerOf = (R) => R.owner || R.owned || R.host || R.leader || R.installed || R.started;
const readyOf = (R) => {
  for (const o of [R, R.owner])
    if (o)
      for (const k of ['ready', 'done', 'promise', 'installed', 'loaded', 'pending', 'p', 'when', 'then']) {
        if (k === 'then' ? typeof o.then === 'function' : o[k] && typeof o[k].then === 'function')
          return k === 'then' ? o : o[k];
      }
  return null;
};

async function serve(urls, fns) {
  const texts = await Promise.all(
    urls.map((u) =>
      fetch(u).then(
        (r) => (r.ok ? r.text() : null),
        () => null,
      ),
    ),
  );
  const map = {};
  for (let k = 0; k < urls.length; k++) {
    const url = urls[k];
    let s = texts[k];
    if (s == null) continue;
    for (const fn of fns) {
      try {
        let r = fn(url, s);
        if (r && typeof r.then === 'function') r = await r;
        if (typeof r === 'string') s = r;
      } catch (e) {
        console.warn('brisk rewrite: ' + e);
      }
    }
    if (s === texts[k]) continue;
    try {
      const r = relocate(s, url);
      map[url] = blob(
        (r.dyn ? `const __btU=globalThis.__briskTrimU(${JSON.stringify(url)});` : '') +
          r.src +
          '\n//# sourceURL=' +
          url,
      );
    } catch (e) {
      console.warn('brisk rewrite: ' + url + ' ' + e);
    }
  }
  if (Object.keys(map).length) addMap(map);
  return map;
}

let done = null;
async function install() {
  const t0 = performance.now();
  if (typeof document === 'undefined' || !import.meta.resolve || !globalThis.HTMLScriptElement?.supports?.('importmap'))
    throw new Error('no import maps');
  const R = globalThis.__briskRewrite || chain;
  if (!R.includes(rewrite)) R.push(rewrite);
  if (!want.size) return 0;
  const others = () => [...R].filter((f) => f !== rewrite && typeof f === 'function');
  await null; //
  const O = others();
  //
  if (O.length && !ownerOf(R) && !readyOf(R) && O.some((f) => !listOf(f)) && !listOf(R))
    await new Promise((r) => setTimeout(r, 0));
  if ((ownerOf(R) && R.owner !== 'trim') || (readyOf(R) && R.owner !== 'trim')) {
    try {
      await readyOf(R);
    } catch {}
    //
    const rest = [...want.keys()].filter((u) => !seen.has(u));
    if (rest.length) await serve(rest, [rewrite]);
  } else {
    R.owner = 'trim';
    const urls = new Set(want.keys());
    for (const f of [...others(), R]) for (const u of listOf(f) || []) urls.add(u);
    R.ready = R.done = serve(
      [...urls],
      [...R].filter((f) => typeof f === 'function'),
    );
    await R.ready;
  }
  return Math.round(performance.now() - t0);
}

let installed = null,
  pending = null;
//
export function gate(q, o, gallery, parts) {
  const live = [];
  for (const S of steps) {
    const why = aside(S.def.name, q, o || {}, gallery);
    S.on = !why;
    S.q = q;
    S.stats = (globalThis.__briskStats ||= {})[S.def.name] = {
      on: S.on ? 1 : 0,
      ...(why ? { why } : {}),
      edits: 0,
      miss: 0,
      used: {},
    };
    if (S.on) {
      try {
        S.def.start?.(S, q);
        live.push(S);
      } catch (e) {
        S.on = false;
        S.stats.on = 0;
        S.stats.why = String(e);
      }
    }
  }
  const report = () => {
    for (const S of live) {
      [S.stats.edits, S.stats.miss] = S.tally;
      if (done) S.stats.loader = done;
    }
  };
  if (!installed) {
    if (!live.length) {
      installed = true;
      done = 'modules already loaded';
      return;
    }
    installed = true;
    pending = install()
      .then(
        (ms) => {
          for (const S of live) S.stats.ms = ms;
        },
        (e) => {
          done = String(e?.message || e);
        },
      )
      .then(() => {
        pending = null;
        report();
      });
    for (const p of parts || []) {
      const l = p[1];
      p[1] = () => (pending ? pending.then(() => l()) : l());
    }
    return;
  }
  if (pending) pending.then(report);
  else report();
}
