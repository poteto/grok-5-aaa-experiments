import { PLAN, ROOT, moved, keyOf } from './where.js';
import { RELAY } from './plan.js';

const reply = (e) =>
  new Response(e.blob, { status: 200, headers: { 'content-type': e.type, 'content-length': String(e.blob.size) } });
const plain = (init) => !init || (!init.method && !init.headers && !init.signal && !init.body);

let link = null;

export function redirect() {
  if (link) return link;
  const orig = globalThis.fetch;
  const L = (link = { orig, data: null, ports: new Set() });
  L.direct = (input, init) => orig.call(globalThis, moved(input), init);
  globalThis.fetch = function (input, init) {
    if (L.data && plain(init)) {
      const r = L.data.answer(keyOf(input), input, init);
      if (r) return r;
    }
    return L.direct(input, init);
  };
  const W = globalThis.Worker;
  if (typeof W === 'function' && RELAY?.length) {
    const relayed = new Set(RELAY.map((p) => new URL(p, ROOT).href));
    globalThis.Worker = class extends W {
      constructor(url, o) {
        const k = keyOf(String(url));
        if (!relayed.has(k) || o?.name) {
          super(url, o);
          return;
        }
        super(url, { ...o, name: 'fast-relay' });
        const ch = new MessageChannel(),
          port = ch.port1;
        let open = true;
        const post = (m) => {
          if (open) port.postMessage(m);
        };
        port.onmessage = ({ data: m }) => {
          if (m.need) {
            L.data?.need(m.need);
            return;
          }
          const j = (L.data && L.data.forWorker(m.k)) || globalThis.__fastRec?.workerFetch?.(m.k, k);
          if (!j) {
            post({ id: m.id, skip: 1 });
            return;
          }
          j.then(
            (e) => post(e ? { id: m.id, b: e.blob, t: e.type } : { id: m.id, skip: 1 }),
            () => post({ id: m.id, skip: 1 }),
          );
        };
        const have = L.data ? L.data.have(k) : [];
        this.postMessage({ fastRelay: ch.port2, have, off: !L.data && !globalThis.__fastRec?.workerFetch }, [ch.port2]);
        const P = { k, post };
        L.ports.add(P);
        const end = this.terminate.bind(this);
        this.terminate = () => {
          open = false;
          L.ports.delete(P);
          port.close();
          end();
        };
      }
    };
  }
  return L;
}

export function prefetch(tune = {}, gate = null) {
  if (!PLAN.length || typeof fetch !== 'function') return null;
  const L = redirect(),
    held = new Map();
  const list = PLAN.map((p) => {
    const e = { ...p, job: null, blob: null };
    e.turn = new Promise((r) => {
      e.go = r;
    });
    held.set(e.href, e);
    return e;
  });
  let next = 0,
    busy = 0,
    kb = 0,
    stopped = false,
    open = !gate;
  const opened = gate
    ? gate.then(
        () => {},
        () => {},
      )
    : Promise.resolve();
  const width = +tune.fastf || 4;
  const start = (e) => {
    if (!e.job) {
      e.job = L.orig
        .call(globalThis, e.at)
        .then(async (r) => {
          if (!r.ok) {
            held.delete(e.href);
            return null;
          }
          e.type = r.headers.get('content-type') || 'application/octet-stream';
          e.blob = await r.blob();
          if (e.worker) for (const p of L.ports) p.post({ push: e.href, b: e.blob, t: e.type });
          return e;
        })
        .catch(() => {
          held.delete(e.href);
          return null;
        });
      e.go(e.job);
    }
    return e.job;
  };
  const pump = () => {
    while (open && !stopped && busy < 24 && (busy < width || kb < 8000) && next < list.length) {
      const e = list[next++];
      if (e.job) continue;
      busy++;
      kb += e.kb;
      start(e).then(() => {
        busy--;
        kb -= e.kb;
        pump();
      });
    }
  };
  const want = (e) => (e.bg ? e.turn : open ? start(e) : opened.then(() => (stopped ? null : start(e))));
  const api = {
    late: null,
    answer(href, input, init) {
      const e = held.get(href);
      if (!e) return null;
      if (api.late && (!e.blob || api.late.force)) {
        const r = api.late.answer(href);
        if (r) return r;
      }
      return want(e).then((x) => (x ? reply(x) : L.direct(input, init)));
    },
    forWorker(href) {
      const e = held.get(href);
      return e ? want(e) : null;
    },
    have() {
      return list.filter((e) => e.worker && e.blob).map((e) => [e.href, e.blob, e.type]);
    },
    blob: (href) => {
      const e = held.get(href);
      return (e ? e.turn : Promise.resolve(null)).then((x) =>
        x
          ? x.blob
          : L.direct(href).then((r) => {
              if (!r.ok) throw new Error('missing ' + href);
              return r.blob();
            }),
      );
    },
    need(href) {
      const e = held.get(keyOf(href));
      if (e && !e.job) {
        e.bg = false;
        opened.then(() => {
          if (!stopped) start(e);
        });
      }
    },
    needAll(end) {
      for (const e of list) if (!e.job && e.bg && (end || !e.end)) api.need(e.href);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      for (const e of list) if (!e.job) e.go(null);
      if (L.data === api) L.data = null;
      for (const p of L.ports) p.post({ off: 1 });
      held.clear();
    },
  };
  L.data = api;
  if (gate)
    opened.then(() => {
      open = true;
      pump();
    });
  else pump();
  return api;
}
