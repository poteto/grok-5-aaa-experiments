import { moved, keyOf, isData } from './where.js';

const orig = globalThis.fetch;
const direct = (input, init) => orig.call(globalThis, moved(input), init);
if (typeof document === 'undefined' && typeof orig === 'function' && typeof WorkerGlobalScope !== 'undefined') {
  const linked = globalThis.name === 'fast-relay';
  const wait = new Map(),
    pushed = new Map(),
    early = [];
  let seq = 0,
    off = !linked,
    port = null;
  const reply = (b, t) =>
    new Response(b, { status: 200, headers: { 'content-type': t, 'content-length': String(b.size) } });
  const send = (m) => {
    if (port) port.postMessage(m);
    else early.push(m);
  };
  if (linked) {
    const hello = (e) => {
      if (!e.data?.fastRelay) return;
      e.stopImmediatePropagation();
      globalThis.removeEventListener('message', hello);
      port = e.data.fastRelay;
      for (const [k, b, t] of e.data.have || []) pushed.set(k, { b, t });
      if (e.data.off) off = true;
      port.onmessage = ({ data: m }) => {
        if (m.push) {
          pushed.set(m.push, m);
          return;
        }
        if (m.off) {
          off = true;
          for (const w of wait.values()) w(null);
          wait.clear();
          return;
        }
        const w = wait.get(m.id);
        if (w) {
          wait.delete(m.id);
          w(m);
        }
      };
      for (const m of early.splice(0)) {
        if (m.need) {
          if (!off) port.postMessage(m);
          continue;
        }
        const h = pushed.get(m.k);
        if (h || off) {
          const w = wait.get(m.id);
          wait.delete(m.id);
          w(h || null);
        } else port.postMessage(m);
      }
    };
    globalThis.addEventListener('message', hello);
  }
  globalThis.fetch = function (input, init) {
    const k = keyOf(input);
    if (!isData(k) || (init && (init.method || init.headers || init.signal || init.body))) return direct(input, init);
    const p = pushed.get(k);
    if (p) return Promise.resolve(reply(p.b, p.t));
    if (off) return direct(input, init);
    return new Promise((res) => {
      const n = ++seq;
      wait.set(n, res);
      send({ id: n, k });
    }).then((m) => {
      if (!m || m.skip) return direct(input, init);
      if (m.err) return new Response(null, { status: m.err });
      return reply(m.b, m.t);
    });
  };
  if (linked)
    globalThis.fastNeed = (u) => {
      const k = keyOf(u);
      if (!pushed.has(k) && !off) send({ need: k });
    };
}
