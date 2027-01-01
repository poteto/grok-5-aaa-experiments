import { F, blank, fnOf, structOf } from './final.js';
import { T, ownBuffer, ownGroup } from './tap.js';

const MARK = '/*spdraw*/';

const VW = 24,
  ID = 3,
  SIDE = 16;

export const kernel = { seen: 0, flank: true, why: '' };

const LOW = '(?:15|0x0*[fF])u?';
const ASSIGN = '\\s*(?:(?:[-+*/%|&^]|<<|>>)?=(?!=)|\\+\\+|--)';
const stmt = (code, i) => {
  let a = i,
    b = i;
  while (a > 0 && !';{}\n'.includes(code[a - 1])) a--;
  while (b < code.length && !';{}\n'.includes(code[b])) b++;
  return code.slice(a, b).trim().slice(0, 80);
};

export function readKernel(code, entry = 'skinMain') {
  const no = (why) => ({ flank: false, why });
  const C = blank(code);
  const main = fnOf(C, entry);
  if (!main) return no('skin kernel entry not found');
  const mb = C.slice(main.a, main.b);
  let vs = null;
  const isV = (f) => f && /^\w+$/.test(f.ret) && structOf(C, f.ret)?.members.some((q) => q.name === 'id');
  const callee = (b, k = 0) => {
    for (const m of b.matchAll(/\b(\w+)\s*\(/g)) {
      const f = fnOf(C, m[1]);
      if (!f) continue;
      if (isV(f)) return f;
      if (k < 2) {
        const g = callee(C.slice(f.a, f.b), k + 1);
        if (g) return g;
      }
    }
    return null;
  };
  vs = callee(mb);
  if (!vs) return no('material id not found in the vertex data');
  const VO = vs.ret,
    S = structOf(C, VO);
  for (let k = 0; k < 3 && !/\.\s*id\s*=[^=]/.test(C.slice(vs.a, vs.b)); k++) {
    const inner = [...C.slice(vs.a, vs.b).matchAll(/\b(\w+)\s*\(/g)]
      .map((m) => fnOf(C, m[1]))
      .find((f) => f && f.ret === VO && f.at !== vs.at);
    if (!inner) break;
    vs = inner;
  }
  const vb = C.slice(vs.a, vs.b);
  if (!/\b\w+\s*\*\s*6u?\b/.test(vb)) return no('vertex stride changed');
  const writesTo = (name) => {
    const all = [...C.matchAll(new RegExp(`\\.\\s*${name}(?:\\s*\\.\\s*\\w+)?${ASSIGN}`, 'g'))];
    const shared = [...C.matchAll(/\bstruct\s+(\w+)\s*\{([^}]*)\}/g)].some(
      (m) => m[1] !== VO && new RegExp(`\\b${name}\\s*:`).test(m[2]),
    );
    if (!shared) return all;
    return all.filter((w) => {
      const at = C.lastIndexOf('fn ', w.index),
        f = at >= 0 && fnOf(C, '\\w+', at);
      if (!f || w.index > f.b) return true;
      const o = /(\w+)\s*$/.exec(C.slice(Math.max(f.a, w.index - 64), w.index))?.[1];
      if (!o) return true;
      const t = new RegExp(`\\b${o}\\s*:\\s*(?:ptr\\s*<[^,]+,\\s*)?(\\w+)`).exec(f.args + ',' + C.slice(f.a, f.b))?.[1];
      if (t) return t === VO;
      return new RegExp(`\\b${VO}\\b`).test(f.args + ' ' + f.ret + ' ' + C.slice(f.a, f.b)) || f.at === main.at;
    });
  };
  const writes = writesTo('id');
  const ptr = /[(,=]\s*&\s*\(?\s*\w+\s*\.\s*id\b/.exec(C);
  if (ptr) return no('material id changed: ' + stmt(C, ptr.index));
  if (writes.length !== 1 || writes[0].index < vs.a || writes[0].index > vs.b)
    return no(
      writes.length
        ? 'material id changed: ' +
            stmt(C, (writes.find((w) => w.index < vs.a || w.index > vs.b) || writes[writes.length - 1]).index)
        : 'material id not written',
    );
  const w =
    /\.\s*id\s*=\s*u32\s*\(\s*(?:round\s*\(\s*)?(\w+)\s*(\[[^\]]+\])?\s*\.\s*[wa]\s*(?:\+\s*0?\.50*f?\s*)?\)?\s*\)\s*;/.exec(
      vb,
    );
  if (!w || (!w[2] && !new RegExp(`\\blet\\s+${w[1]}\\s*(?::[^=;]+)?=\\s*\\w+\\s*\\[\\s*[^\\]]+\\]\\s*;`).test(vb)))
    return no('material id changed: ' + stmt(C, writes[0].index));
  const fns = [];
  for (const m of C.matchAll(new RegExp(`\\bfn\\s+(\\w+)\\s*\\([^)]*?(\\w+)\\s*:\\s*${VO}\\s*[,)]`, 'g'))) {
    const f = fnOf(C, m[1], m.index);
    if (f) fns.push({ ...f, v: m[2], body: C.slice(f.a, f.b) });
  }
  const reads = new RegExp(`\\.\\s*id\\s*\\)?\\s*(?:&\\s*${LOW}|%\\s*16u?)\\b`);
  const held = /\b(let|var|const)\s+(id|mat|material|mid)\s*(?::\s*u32\s*)?=\s*(?:u32\s*\(\s*)?0u?\s*\)?\s*;/;
  const pin = fns.find((f) => f.name === 'body' && held.test(f.body)) || fns.find((f) => held.test(f.body));
  if (!pin) {
    if (fns.some((f) => reads.test(f.body))) return { flank: true, why: '' };
    if (fns.some((f) => /\(\s*\w+\s*\.\s*id\s*[,)]/.test(f.body)) && new RegExp(`\\w+\\s*&\\s*${LOW}\\b`).test(C))
      return { flank: true, why: '' };
    return no('material id not found in body()');
  }
  const [, kind, nm] = held.exec(pin.body);
  if (kind === 'var' && new RegExp(`(?:^|[^.\\w])${nm}${ASSIGN}`).test(pin.body.slice(pin.body.search(held) + 4)))
    return no('held material id is changed');
  if (S.members.some((q) => q.name === 'border')) {
    const bw = writesTo('border');
    const t =
      /\.\s*border\s*=\s*vec2(?:f|<f32>)\s*\(\s*select\s*\(\s*0\.0f?\s*,\s*1\.0f?\s*,\s*(\w+)\s*==\s*2u?\s*\)/.exec(vb);
    if (
      bw.length !== 1 ||
      !t ||
      !new RegExp(`\\b${t[1]}\\s*(?::\\s*u32\\s*)?=\\s*\\(?\\s*\\w+\\s*\\.\\s*id\\s*&\\s*${LOW}\\s*\\)?\\s*;`).test(vb)
    )
      return no('material border changed');
  }
  return { flank: true, why: '' };
}

const key = (a, b, c, n) => {
  const x = Math.min(a, b, c),
    z = Math.max(a, b, c);
  return (x * n + (a + b + c - x - z)) * n + z;
};
const okSplit = (A, len) =>
  A && A.index?.length === len && A.nSoft >= 0 && A.nSoft <= len && A.nSoft % 3 === 0 && A.list?.length > 0;

function readsId(splitSkin, buf, index, n, ring) {
  const ask = (mesh, idx, cnt, r, id) => {
    const c = mesh.slice(0),
      f = new Float32Array(c);
    for (let v = 0; v < cnt; v++) f[v * VW + ID] = id;
    return splitSkin(c, idx, cnt, r);
  };
  const m = 12,
    mesh = new ArrayBuffer(m * VW * 4),
    f = new Float32Array(mesh),
    I = [];
  for (let v = 0; v < m; v++) {
    f[v * VW] = (v >> 1) * 0.004;
    f[v * VW + 1] = (v & 1) * 0.004;
  }
  for (let v = 0; v + 2 < m; v++) I.push(v, v + 1, v + 2);
  const idx = Uint32Array.from(I);
  let small = null;
  try {
    small = ask(mesh, idx, m, 0, 0);
  } catch {}
  if (small?.list?.length) {
    const q = ask(mesh, idx, m, 0, 1);
    return !q || !q.nSoft;
  }
  const q = ask(buf, index, n, ring, 1);
  return !q || !q.nSoft;
}

export function split(splitSkin, P, opt = {}) {
  const ring = opt.ring,
    mesh = P.mesh,
    n = P.n;
  const A = opt.A || splitSkin(mesh, P.index, n, ring);
  const fail = (why) => ({ A, why }),
    none = (note) => ({ A, why: '', none: true, note });
  try {
    if (!mesh || !(n > 0) || mesh.byteLength !== n * VW * 4) return fail('vertex layout changed');
    if (!P.index?.length || P.index.length % 3) return fail('index list changed');
    if (n > 200000) return fail('too many vertices');
    const buf =
      mesh instanceof ArrayBuffer ? mesh : mesh.buffer.slice(mesh.byteOffset, mesh.byteOffset + mesh.byteLength);
    const f = new Float32Array(buf),
      I = P.index instanceof Uint32Array ? P.index : Uint32Array.from(P.index);
    for (let i = 0; i < I.length; i++) if (I[i] >= n) return fail('index out of range');
    if (A && !okSplit(A, I.length)) return fail('host split changed');
    const id = new Int16Array(n),
      copy = buf.slice(0),
      cf = new Float32Array(copy);
    let odd = 0,
      sided = 0;
    for (let v = 0; v < n; v++) {
      const x = f[v * VW + ID],
        q = Math.round(x);
      if (!(Math.abs(x - q) < 1e-3) || q < 0 || q > 255) {
        odd++;
        id[v] = -1;
        continue;
      }
      id[v] = q;
      if (q === SIDE) {
        cf[v * VW + ID] = 0;
        sided++;
      }
    }
    if (odd > n * 0.01) return fail('material ids not recognised');
    let both = false;
    if (A)
      for (let t = 0; t < A.nSoft; t++) {
        const q = id[A.index[t]];
        if (q === SIDE) both = true;
        else if (q !== 0) return fail('host split reads another layout');
      }
    if (both) return none('the host lights both flanks');
    if (!sided) return A ? none('no mirrored flank') : fail('too little plain fur');
    if (!readsId(splitSkin, buf, P.index, n, ring)) return fail('host split reads another layout');
    const B = splitSkin(copy, P.index, n, ring);
    if (B && !okSplit(B, I.length)) return fail('host split changed');
    if (!A && !B) return fail('too little plain fur');
    if (!B) return none('nothing to add');
    const set = (X) => {
      const s = new Map();
      if (X)
        for (let t = 0; t < X.nSoft; t += 3) {
          const k = key(X.index[t], X.index[t + 1], X.index[t + 2], n);
          s.set(k, (s.get(k) || 0) + 1);
        }
      return s;
    };
    const take = (s, k) => {
      const c = s.get(k);
      if (!c) return false;
      s.set(k, c - 1);
      return true;
    };
    const inA = set(A),
      inB = set(B);
    const nt = I.length / 3,
      tg = new Uint8Array(nt),
      cnt = [0, 0, 0];
    for (let t = 0; t < nt; t++) {
      const a = I[3 * t],
        b = I[3 * t + 1],
        c = I[3 * t + 2],
        k = key(a, b, c, n),
        inb = take(inB, k);
      const plain =
        (id[a] === 0 || id[a] === SIDE) && (id[b] === 0 || id[b] === SIDE) && (id[c] === 0 || id[c] === SIDE);
      const g = take(inA, k) ? 0 : inb && plain ? 1 : 2;
      tg[t] = g;
      cnt[g]++;
    }
    if (A && cnt[0] * 3 !== A.nSoft) return fail('host split not matched');
    if (!cnt[1]) return none('nothing to add');
    const spacing = (A || B).spacing > 0 ? (A || B).spacing : B.spacing > 0 ? B.spacing : 0.004;
    const nSoft = cnt[0] * 3,
      rest = nSoft + cnt[1] * 3,
      fill = [0, nSoft, rest],
      out = new Uint32Array(nt * 3);
    for (let t = 0; t < nSoft; t++) out[t] = A.index[t];
    for (let t = 0; t < nt; t++) {
      const g = tg[t];
      if (!g) continue;
      const o = fill[g];
      fill[g] += 3;
      out[o] = I[3 * t];
      out[o + 1] = I[3 * t + 1];
      out[o + 2] = I[3 * t + 2];
    }
    const used = new Uint8Array(n),
      list = A ? Array.from(A.list) : [];
    for (const v of list) used[v] = 1;
    const lit0 = list.length;
    for (let t = nSoft; t < rest; t++) {
      const v = out[t];
      if (!used[v]) {
        used[v] = 1;
        list.push(v);
      }
    }
    const L = new Uint32Array(Math.ceil(list.length / 64) * 64).fill(list[0]);
    L.set(list);
    return {
      A,
      X: {
        ...(A || B),
        index: out,
        nSoft,
        list: L,
        spacing,
        wide: true,
        host: !!A,
        rest,
        lit0,
        lit1: list.length,
        wg: 64,
      },
    };
  } catch (e) {
    return fail(String(e?.message || e));
  }
}

export function markKernel(code, count = null) {
  const C = blank(code);
  const re =
    /@compute\s*@workgroup_size\s*\(\s*(\d+)u?\s*(?:,\s*1u?\s*(?:,\s*1u?\s*)?)?\)\s*fn\s+(\w+)|@workgroup_size\s*\(\s*(\d+)u?\s*\)\s*@compute\s*fn\s+(\w+)/g;
  const listDecl = (n) =>
    new RegExp(
      `((?:@(?:group|binding)\\s*\\(\\s*\\d+u?\\s*\\)\\s*)*)var\\s*<\\s*storage\\s*(?:,\\s*read\\s*)?>\\s*${n}\\s*:\\s*array\\s*<\\s*u32\\s*>`,
    ).exec(C);
  const found = [];
  for (const e of C.matchAll(re)) {
    const wg = +(e[1] || e[3]),
      entry = e[2] || e[4],
      f = fnOf(C, entry, e.index);
    if (!f || !(wg > 0)) continue;
    const body = C.slice(f.a, f.b);
    let m =
      new RegExp(
        `if\\s*\\(?\\s*(\\w+(?:\\.x)?)\\s*>=\\s*(${count ?? '\\d+'})u?\\s*\\)?\\s*\\{\\s*return\\s*;?\\s*\\}`,
      ).exec(body) ||
      new RegExp(
        `if\\s*\\(?\\s*(\\w+(?:\\.x)?)\\s*>=\\s*arrayLength\\s*\\(\\s*&\\s*(\\w+)\\s*\\)\\s*\\)?\\s*\\{\\s*return\\s*;?\\s*\\}`,
      ).exec(body);
    let named = 0;
    if (!m && count == null) {
      const q = /if\s*\(?\s*(\w+(?:\.x)?)\s*>=\s*([A-Za-z_]\w*)\s*\)?\s*\{\s*return\s*;?\s*\}/.exec(body);
      const c = q && new RegExp(`\\bconst\\s+${q[2]}\\s*(?::\\s*u32\\s*)?=\\s*(\\d+)u?\\s*;`).exec(C);
      if (c && (C.match(new RegExp(`\\b${q[2]}\\b`, 'g')) || []).length === 2) {
        m = q;
        named = +c[1];
      }
    }
    if (!m) continue;
    const l = [...body.matchAll(new RegExp(`(\\w+)\\s*\\[\\s*${m[1].replace('.', '\\.')}\\s*\\]`, 'g'))].find((q) =>
      listDecl(q[1]),
    );
    if (!l) continue;
    const decl = listDecl(l[1]);
    const own = !named && !/^\d+$/.test(m[2]);
    if (own && m[2] !== l[1]) continue;
    if (
      !own &&
      !named &&
      +m[2] > 999 &&
      new RegExp(`\\b${m[2]}u?\\b`).test(C.slice(0, f.a + m.index) + C.slice(f.a + m.index + m[0].length))
    )
      continue;
    const g = /@group\s*\(\s*(\d+)/.exec(decl[1]),
      b = /@binding\s*\(\s*(\d+)/.exec(decl[1]);
    const w = /(\w+)\s*\[\s*\w+\s*\]\s*=/.exec(body.slice(l.index));
    const wd =
      w &&
      new RegExp(
        `((?:@(?:group|binding)\\s*\\(\\s*\\d+u?\\s*\\)\\s*)+)var\\s*<\\s*storage\\s*,\\s*read_write\\s*>\\s*${w[1]}\\b`,
      ).exec(C);
    const a = f.a + m.index,
      z = a + m[0].length,
      ob = wd && /@binding\s*\(\s*(\d+)/.exec(wd[1]);
    found.push({
      wg,
      entry,
      list: l[1],
      count: own ? 0 : named || +m[2],
      group: g ? +g[1] : 3,
      binding: b ? +b[1] : 3,
      out: ob ? +ob[1] : 4,
      code: own ? code : code.slice(0, a) + `if (${m[1]} >= arrayLength(&${l[1]})) { return; } ${MARK}` + code.slice(z),
    });
  }
  return found.find((q) => q.entry === 'skinMain') || found.find((q) => q.list === 'skinList') || found[0] || null;
}

export function stockSplit(mesh, index, n, ring = 2) {
  if (mesh.byteLength !== n * 96) return null;
  const f = new Float32Array(mesh),
    u = new Uint32Array(mesh),
    soft = new Uint8Array(n);
  for (let v = 0; v < n; v++) if (Math.round(f[v * 24 + 3]) === 0 && !(u[v * 24 + 15] & 255)) soft[v] = 1;
  const I = index instanceof Uint32Array ? index : new Uint32Array(index);
  for (let k = 0; k < ring; k++) {
    const nx = soft.slice();
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t],
        b = I[t + 1],
        c = I[t + 2];
      if (!soft[a] || !soft[b] || !soft[c]) nx[a] = nx[b] = nx[c] = 0;
    }
    soft.set(nx);
  }
  const out = new Uint32Array(I.length),
    used = new Uint8Array(n);
  let h = 0,
    e = I.length;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2];
    if (soft[a] && soft[b] && soft[c]) {
      out[h++] = a;
      out[h++] = b;
      out[h++] = c;
      used[a] = used[b] = used[c] = 1;
    } else {
      e -= 3;
      out[e] = a;
      out[e + 1] = b;
      out[e + 2] = c;
    }
  }
  if (h < I.length * 0.3) return null;
  const list = [];
  for (let v = 0; v < n; v++) if (used[v]) list.push(v);
  let len = 0,
    m = 0;
  for (let t = 0; t < h; t += 3 * 97) {
    const a = out[t] * 24,
      b = out[t + 1] * 24;
    len += Math.hypot(f[a] - f[b], f[a + 1] - f[b + 1], f[a + 2] - f[b + 2]);
    m++;
  }
  return { index: out, nSoft: h, list: new Uint32Array(list), spacing: len / m };
}

const same = (a, b) => {
  if (!a || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
};

export function widen(ways, mesh, index, n, hostIdx, hostList, rings = [2, 1, 3, 0, 4]) {
  if (mesh.byteLength !== n * 96) return { why: 'vertex layout changed' };
  if (!index.length || index.length % 3 || hostIdx.length !== index.length) return { why: 'index list changed' };
  const f = new Float32Array(mesh);
  let sided = 0;
  for (let v = 0; v < n; v++) if (f[v * VW + ID] === SIDE) sided++;
  let both = false;
  for (let i = 0; i < hostList.length; i++) {
    const v = hostList[i];
    if (v >= n) return { why: 'host split changed' };
    if (f[v * VW + ID] === SIDE) both = true;
  }
  if (both) return { why: '', none: true, note: 'the host lights both flanks' };
  if (!sided) return { why: '', none: true, note: 'no mirrored flank' };
  for (const way of ways)
    for (const ring of rings) {
      let A = null;
      try {
        A = way(mesh, index, n, ring);
      } catch {
        break;
      }
      if (!A || !same(A.list, hostList) || !same(A.index, hostIdx)) continue;
      return split(way, { mesh, index, n }, { ring, A });
    }
  return { why: 'host split not matched' };
}

export const SK = {
  kernels: new WeakMap(),
  all: [],
  pipes: new Map(),
  bodies: [],
  byIdx: new Map(),
  byGroup: new Map(),
  ways: [stockSplit],
  rings: [2, 1, 3, 0, 4],
  S: null,
  armed: false,
};
const tell = (m) => (SK.S?.tell ? SK.S.tell('skin', m) : console.warn('[spdraw] ' + m));

F.edits.push((code) => {
  if (!SK.armed || !code.includes('@compute') || !(code.includes('skinMain') || code.includes('skinList'))) return code;
  const q = markKernel(code);
  if (!q || !(q.entry === 'skinMain' || q.list === 'skinList')) {
    SK.odd = true;
    return code;
  }
  return q.code;
});
F.seen.push((m, code) => {
  if (
    !SK.armed ||
    SK.kernels.has(m) ||
    !code.includes('@compute') ||
    !(code.includes('skinMain') || code.includes('skinList'))
  )
    return;
  const q = markKernel(code);
  if (!q || q.count) return;
  let st;
  try {
    st = readKernel(code, q.entry);
  } catch (e) {
    st = { flank: false, why: 'skin kernel not read: ' + (e?.message || e) };
  }
  kernel.seen++;
  kernel.flank &&= st.flank;
  kernel.why ||= st.why;
  const K = { wg: q.wg, entry: q.entry, list: q.list, group: q.group, binding: q.binding, out: q.out, st };
  const C = blank(code);
  K.others = new Set();
  for (const x of C.matchAll(/@compute\b[^{]*?\bfn\s+(\w+)/g))
    if (x[1] !== q.entry) {
      const f = fnOf(C, x[1], x.index);
      if (f && !new RegExp(`\\b${q.list}\\b`).test(C.slice(f.a, f.b))) K.others.add(x[1]);
    }
  SK.kernels.set(m, K);
  SK.all.push(K);
});

const slots = new WeakMap();
SK.slots = new WeakMap();
F.seen.push((m, code) => {
  if (!SK.armed || slots.has(m) || !code.includes('@compute')) return;
  let mask = 0;
  for (const g of code.matchAll(/@group\s*\(\s*(\d+)/g)) mask |= 1 << +g[1];
  slots.set(m, mask);
});
export const leaves = (p, i) => {
  const k = SK.slots.get(p);
  return k !== undefined && !(k & (1 << i));
};
T.pipe.push((d, comp) => {
  if (!comp) return null;
  const mask = slots.get(d.compute?.module);
  if (mask !== undefined && !SK.kernels.has(d.compute.module) && !/skinLight/.test(d.label || ''))
    return (p) => {
      if (p && typeof p === 'object') SK.slots.set(p, mask);
    };
  if (!SK.all.length) return null;
  const K = SK.kernels.get(d.compute?.module);
  if (K && K.others.has(d.compute.entryPoint)) return (p) => SK.pipes.set(p, OTHER);
  if (K && d.compute.entryPoint && d.compute.entryPoint !== K.entry) return (p) => SK.pipes.set(p, false);
  if (K) return (p) => SK.pipes.set(p, K);
  if (/skinLight/.test(d.label || '')) return (p) => SK.pipes.set(p, false);
  return null;
});

const before = (c, L) => {
  let r = null;
  for (const q of T.list) if (q.L === L && q.dev === c.dev && q.seq < c.seq) r = q;
  return r;
};
const u32 = (c) => new Uint32Array(c.mem, 0, c.mem.byteLength >> 2);

function prepare(idx) {
  const list = before(idx, 'skinList') || T.list.find((q) => q.L === 'skinList' && q.dev === idx.dev && !q.used),
    rest = before(idx, 'heroRest'),
    full = before(idx, 'heroIdx');
  if (!list?.mem || !rest?.mem || !full?.mem || list.used || idx.used) return;
  list.used = idx.used = rest.used = true;
  const S = SK.S,
    lit = before(idx, 'skinLit') || T.list.find((q) => q.L === 'skinLit' && q.dev === idx.dev && q.seq > rest.seq),
    skinB = before(idx, 'heroSkin');
  const hostList = u32(list),
    hostIdx = u32(idx),
    I = u32(full);
  let n = rest.mem.byteLength / 96,
    mesh = rest.mem;
  const n2 = lit && lit.seq > rest.seq ? lit.size / 16 : skinB && skinB.seq > rest.seq ? skinB.size / 96 : n;
  if (n2 > 0 && n2 < n && Number.isInteger(n2)) {
    n = n2;
    mesh = mesh.slice(0, n * 96);
  }
  const t0 = performance.now();
  let r = Number.isInteger(n)
    ? widen(SK.ways, mesh, I, n, hostIdx, hostList, SK.rings)
    : { why: 'vertex layout changed' };
  if (r.why && rest.mem !== mesh && Number.isInteger(rest.mem.byteLength / 96)) {
    const q = widen(SK.ways, rest.mem, I, rest.mem.byteLength / 96, hostIdx, hostList, SK.rings);
    if (!q.why) r = q;
  }
  const B = {
    idx,
    list,
    rest,
    lit: lit && lit.seq > rest.seq ? lit : null,
    X: r.X || null,
    mine: false,
    meant: false,
    drawn: 0,
    litNow: false,
    wide: null,
    groups: new Map(),
    ms: performance.now() - t0,
  };
  SK.bodies.push(B);
  if (!r.X) {
    if (r.why) {
      B.lost = true;
      tell('skin left as it is: ' + r.why);
    } else {
      S.skinNone = (S.skinNone || 0) + 1;
      (S.info.skin ||= []).push({ host: hostList.length, note: r.note });
    }
    return;
  }
  const X = r.X;
  X.K = { st: null };
  B.ib = ownBuffer(idx.dev, X.index, (idx.usage & ~3) | 16, idx.L, true);
  B.lb = ownBuffer(idx.dev, X.list, 128, 'spdrawSkinList');
  SK.byIdx.set(idx.b, B);
  (S.info.skin ||= []).push({ host: X.nSoft / 3, flank: (X.rest - X.nSoft) / 3 });
  S.skins.push(B);
  for (const G of T.groups.values()) bind(G);
}
function bind(G) {
  for (const B of SK.bodies) {
    if (!B.X) continue;
    const at = G.r.findIndex((q) => q?.c === B.list);
    if (at >= 0) {
      const q = G.r[at];
      if (q.off || (q.size && q.size < B.list.size)) continue;
      const g = ownGroup(B.idx.dev, {
        layout: G.layout,
        entries: G.E.map((e) => (e.binding === at ? { binding: at, resource: { buffer: B.lb } } : e)),
      });
      const o = { B, at, g, G, kind: 'light' };
      SK.byGroup.set(G.g, o);
      B.groups.set(G.g, o);
      if (!B.lit) {
        const w = G.r[SK.all[0]?.out ?? at + 1] || G.r[at + 1];
        if (w && !B.litB) {
          B.litB = w.b;
          for (const H of T.groups.values()) if (H !== G) bind(H);
        }
      }
      continue;
    }
    const lb = B.lit?.b || B.litB;
    if (lb && G.r.some((q) => q?.b === lb)) SK.byGroup.set(G.g, { B, kind: 'draw' });
  }
}
T.filled.push((c) => {
  if (!SK.armed) return;
  if (c.L === 'skinIdx') prepare(c);
  else if (c.L === 'skinList') {
    const i = T.list.find((q) => q.L === 'skinIdx' && !q.used && q.mem && q.dev === c.dev);
    if (i) prepare(i);
  }
});
T.bound.push((G) => {
  if (SK.armed && SK.bodies.length) bind(G);
});

export async function armSkin(S, ctx, load) {
  SK.S = S;
  SK.armed = true;
  const M = await load('../../modules/creature/perf_skin.js');
  if (typeof M?.splitSkin === 'function') SK.ways = [M.splitSkin, stockSplit];
  const o = ctx.options.skinLight,
    ring = (o && typeof o === 'object' ? o.ring : undefined) ?? M?.SKIN_LIGHT?.ring;
  if (Number.isInteger(ring)) SK.rings = [ring, ...SK.rings.filter((r) => r !== ring)];
}

export const OTHER = { other: true };

export function kernelOf(p) {
  const K = SK.pipes.get(p);
  if (K !== undefined) return K || null;
  if (SK.odd || !SK.all.length || [...SK.pipes.values()].includes(false)) return null;
  if (typeof GPUComputePipeline !== 'undefined' && p instanceof GPUComputePipeline && !/skin/i.test(p.label || ''))
    return null;
  return { ...SK.all[0], st: { flank: kernel.flank, why: kernel.why } };
}
