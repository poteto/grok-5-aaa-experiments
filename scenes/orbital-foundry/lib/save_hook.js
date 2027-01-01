const G = globalThis;
export const HOOK = (G[Symbol.for('of.save.hook')] ||= {
  on: false,
  ok: new WeakSet(),
  mods: new WeakMap(),
  bad: 0,
  n: 0,
  userQ: false,
  relief: false,
  march: false,
  watch: null,
});
const close = (s, i) => {
  let d = 0;
  for (let k = i; k < s.length; k++) {
    const ch = s.charCodeAt(k);
    if (ch === 123) d++;
    else if (ch === 125 && !--d) return k + 1;
  }
  return -1;
};
/*                                                                                               */
export function qReads(code) {
  const out = { march: false, relief: false, user: false };
  if (!code.includes('tx_q')) return out;
  const c = code.replace(/\/\/[^\n]*/g, ''),
    F = new Map(),
    re = /\bfn\s+(\w+)\s*\(/g;
  let m;
  while ((m = re.exec(c))) {
    const a = c.indexOf('{', m.index),
      b = close(c, a);
    if (a < 0 || b < 0) return { march: true, relief: true, user: true };
    F.set(m[1], c.slice(a, b));
    re.lastIndex = b;
  }
  const mine = (g) => g === 57 || g === 23;
  const seen = new Set(),
    todo = ['fpx_body'];
  while (todo.length) {
    const n = todo.pop();
    if (seen.has(n) || !F.has(n)) continue;
    seen.add(n);
    if (n === 'tx_rlMarch') {
      out.march = true;
      continue;
    }
    if (n === 'tx_qRelief') {
      out.relief = true;
      continue;
    }
    if (n === 'tx_q' || n === 'tx_qDetail') {
      out.user = true;
      continue;
    }
    let b = F.get(n);
    if (b.includes('24u') || b.includes('false')) {
      const g =
        /if\s*(?:\(\s*\(\s*\w+\.user\.x\s*>>\s*24u\s*\)\s*==\s*(\d+)u\s*(\)|&&[^{}]*)|false|\(\s*false\s*\))\s*\{/g;
      let r = '',
        i = 0,
        k;
      while ((k = g.exec(b))) {
        if (k[1] && (mine(+k[1]) || k[2].includes('||'))) continue;
        const o = k.index + k[0].length - 1,
          e = close(b, o);
        if (e < 0) break;
        r += b.slice(i, o);
        i = e;
        g.lastIndex = e;
      }
      b = r + b.slice(i);
    }
    for (const k of b.matchAll(/(?<![.\w])([A-Za-z_]\w*)\s*\(/g)) if (F.has(k[1]) && !seen.has(k[1])) todo.push(k[1]);
  }
  return out;
}
const AT = /let\s+vis\s*=\s*textureLoad\(mr_vis,\s*px,\s*0\)\.xy;/;
export function markSource(code) {
  if (!AT.test(code) || !code.includes('fn fpx_body(')) return null;
  try {
    const q = qReads(code);
    if (q.user) HOOK.userQ = true;
    if (q.relief) HOOK.relief = true;
    if (q.march) HOOK.march = true;
  } catch {
    HOOK.userQ = HOOK.relief = HOOK.march = true;
  }
  return code.replace(AT, (m) => m + ' if (vis.x == 0xffffffffu) { discard; return; }');
}
if (!HOOK.on && typeof GPUDevice !== 'undefined')
  try {
    const D = GPUDevice.prototype,
      mk = D.createShaderModule,
      pa = D.createRenderPipelineAsync,
      ps = D.createRenderPipeline;
    D.createShaderModule = function (d) {
      const m = mk.call(this, d);
      if (
        d &&
        typeof d.code === 'string' &&
        d.code.length > 4000 &&
        d.code.includes('fn fpx_body(') &&
        d.code.includes('mr_vis')
      )
        HOOK.mods.set(m, d.code);
      return m;
    };
    const swap = (dev, d) => {
      const c = d?.fragment && HOOK.mods.get(d.fragment.module);
      if (!c) {
        if (d?.label === 'mr_resolve') HOOK.bad++;
        return null;
      }
      const s = d.vertex?.module === d.fragment.module ? markSource(c) : null;
      if (!s) {
        HOOK.bad++;
        return null;
      }
      dev.pushErrorScope('validation');
      let m;
      try {
        m = mk.call(dev, { code: s, label: 'mr_resolve' });
      } finally {
        dev.popErrorScope().catch(() => {});
      }
      return { ...d, vertex: { ...d.vertex, module: m }, fragment: { ...d.fragment, module: m } };
    };
    D.createRenderPipelineAsync = function (d) {
      const e = swap(this, d);
      if (!e) return pa.call(this, d);
      return pa.call(this, e).then(
        (p) => {
          HOOK.ok.add(p);
          HOOK.n++;
          return p;
        },
        () =>
          pa.call(this, d).then((p) => {
            HOOK.bad++;
            return p;
          }),
      );
    };
    D.createRenderPipeline = function (d) {
      const e = swap(this, d);
      if (!e) return ps.call(this, d);
      const p = ps.call(this, e);
      HOOK.ok.add(p);
      HOOK.n++;
      return p;
    };
    const Q = GPUQueue.prototype,
      wr = Q.writeBuffer;
    Q.writeBuffer = function (b, off, data, at, n) {
      const w = HOOK.watch;
      if (w && !off && b && data?.BYTES_PER_ELEMENT === 4) {
        const l = b.label,
          k = n ?? data.length - (at || 0);
        if (l === 'stream pool jobs') w.pages += k / 20;
        else if (l === 'stream pool table' && k >= 3)
          w.bias = new Float32Array(data.buffer, data.byteOffset + (at || 0) * 4 + 8, 1)[0];
      }
      return wr.apply(this, arguments);
    };
    HOOK.on = true;
  } catch {
    HOOK.on = false;
  }
