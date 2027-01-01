import { H as LH, install as hookLight } from '../light/hooks.js';

const PLAN = { wide: 1, wok: 0.6, produce: 1, steamers: 1, counter: 1 };

const FILM = {
  wide: [
    [0, 0],
    [0.5, 0.36],
    [1, 1.08],
  ],
  wok: [
    [0, 0],
    [0.5, 0.54],
    [1, 1.32],
  ],
  produce: [
    [0, 0],
    [0.5, 0.27],
    [1, 0.44],
  ],
  steamers: [
    [0, 0],
    [0.5, 0.66],
    [1, 1.77],
  ],
  counter: [
    [0, 0],
    [0.5, 0.05],
    [1, 0.27],
  ],
  default: [
    [0, 0],
    [0.5, 0.36],
    [1, 0.98],
  ],
};
const ORDER = ['bake', 'kitchen', 'fire', 'refl', 'live'];

const SLOT = { bake: 200, kitchen: 210, fire: 220, refl: 230, live: 240 };

export async function bytes(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('missing ' + url);
  let b = await r.arrayBuffer();
  const u = new Uint8Array(b);
  if (u[0] === 0x1f && u[1] === 0x8b)
    b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return b;
}

export function unpack(b) {
  const n = new DataView(b).getUint32(0, true),
    H = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n)));
  const off = 4 + ((n + 3) & ~3),
    D = { H };
  for (const [k, [type, o, c]] of Object.entries(H.sec || {})) D[k] = new globalThis[type](b, off + o, c);
  return D;
}
export const load = async (url) => unpack(await bytes(url));

export function mkBuf(d, data, usage = 128) {
  const n = typeof data === 'number' ? data : data.byteLength;
  const b = d.createBuffer({ size: Math.max(16, Math.ceil(n / 16) * 16), usage: usage | 8 | 4 });
  if (typeof data !== 'number' && n >= 4) d.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, n & ~3);
  return b;
}
export async function compile(d, code, label) {
  const m = d.createShaderModule({ code, label: 'gi-' + label });
  const err = (await m.getCompilationInfo()).messages.filter((x) => x.type === 'error');
  if (err.length)
    throw new Error(
      label +
        ': ' +
        err
          .slice(0, 5)
          .map((x) => `${x.lineNum}: ${x.message} | ${(code.split('\n')[x.lineNum - 1] || '').slice(0, 160)}`)
          .join('\n'),
    );
  return m;
}
export const compute = async (d, code, label, entry = 'main') =>
  d.createComputePipelineAsync({
    layout: 'auto',
    compute: { module: await compile(d, code, label), entryPoint: entry },
  });

function editor(code) {
  const E = {
    code,
    has: (a) => (typeof a === 'string' ? E.code.includes(a) : a.test(E.code)),
    opt(a, b) {
      if (!E.has(a)) return false;
      E.code = E.code.replace(a, typeof b === 'function' ? b : () => b);
      return true;
    },
    rep(a, b) {
      if (!E.opt(a, b)) throw new Error('missing anchor: ' + String(a).slice(0, 80));
    },
    before(a, b) {
      E.rep(a, b + '\n' + a);
    },
    after(a, b) {
      E.rep(a, a + '\n' + b);
    },
    cut(from, to, b) {
      const i = E.code.indexOf(from),
        j = i < 0 ? -1 : E.code.indexOf(to, i + from.length);
      if (i < 0 || j < 0) throw new Error('missing range: ' + from.slice(0, 60));
      E.code = E.code.slice(0, i) + b + E.code.slice(j);
    },
    body(name, b) {
      const m = new RegExp('fn\\s+' + name + '\\s*\\(').exec(E.code);
      if (!m) throw new Error('missing fn ' + name);
      const i = E.code.indexOf('{', m.index);
      let k = i,
        n = 0;
      for (; k < E.code.length; k++) {
        const c = E.code[k];
        if (c === '{') n++;
        else if (c === '}' && --n === 0) break;
      }
      E.code = E.code.slice(0, i + 1) + ' ' + b + ' ' + E.code.slice(k);
    },
    head(b) {
      E.before('@fragment fn fs(', b);
    },
  };
  return E;
}

const W = (globalThis.__giHook ||= { on: false });
function hook() {
  hookLight();
  if (W.on) return;
  W.on = true;
  const L = LH.splices,
    run = (code, label) => (globalThis.__gi ? globalThis.__gi.splice(code, label) : code);
  LH.splices = new Proxy(L, {
    ownKeys: (t) => [...Reflect.ownKeys(t), 'gi'],
    get: (t, k) => (k === 'gi' ? run : t[k]),
    getOwnPropertyDescriptor: (t, k) =>
      k === 'gi'
        ? { value: run, enumerable: true, configurable: true, writable: true }
        : Reflect.getOwnPropertyDescriptor(t, k),
  });
}

export function make(S, cfg) {
  const o = S.opts || {};
  let fixed = cfg.q ?? o.q;
  if (fixed === undefined && typeof location !== 'undefined') {
    const m = /[?&]q=([-\d.]+)/.exec(location.search || '');
    if (m) fixed = +m[1];
  }
  const binds = { stall: [], kitchen: [] };
  const G = {
    S,
    cfg,
    parts: {},
    info: { parts: {}, errors: [], spliced: {} },
    host: null,
    d: null,
    q: 0,
    fixed: fixed === undefined ? null : +fixed,
    plan: { ...PLAN },
    fail(k, e) {
      G.info.errors.push(k + ': ' + ((e && e.message) || e));
      console.warn('gi ' + k + ': ' + ((e && e.stack) || e));
    },
    add(k, p) {
      p.info ||= {};
      G.parts[k] = p;
      G.info.parts[k] = p.info;
      return p;
    },
    list() {
      return ORDER.map((k) => G.parts[k]).filter((p) => p && !p.dead);
    },
    each(fn, ...a) {
      for (const k of ORDER) {
        const p = G.parts[k];
        if (!p || !p[fn] || p.dead) continue;
        try {
          p[fn](...a);
        } catch (e) {
          p.dead = true;
          G.fail(k, e);
        }
      }
    },
    claim(target, k, i, entry, get) {
      const b = SLOT[k] + i;
      binds[target].push({ b, entry, get });
      binds[target].sort((x, y) => x.b - y.b);
      return `@group(1) @binding(${b})`;
    },
    device(d) {
      if (G.d === d) return;
      G.d = d;
      G.each('bind', d);
    },
    layout(target, d, L) {
      G.device(d);
      return [
        ...L.map((x, i) => ({ binding: i, visibility: 2, ...x })),
        ...binds[target].map((x) => ({ binding: x.b, visibility: 2, ...x.entry })),
      ];
    },
    adopt(d, n) {
      if (G.adopted) return;
      G.adopted = true;
      const mine = new WeakSet(),
        L0 = d.createBindGroupLayout.bind(d),
        G0 = d.createBindGroup.bind(d);
      d.createBindGroupLayout = (o) => {
        const e = o && o.entries ? [...o.entries] : [];
        if (
          e.length > n &&
          e.slice(0, n).every((x, i) => x.binding === i && x.visibility === 2) &&
          e.slice(n).every((x) => x.binding >= 40 && x.binding < 200)
        ) {
          const l = L0({
            ...o,
            entries: [...e, ...binds.kitchen.map((x) => ({ binding: x.b, visibility: 2, ...x.entry }))],
          });
          mine.add(l);
          return l;
        }
        return L0(o);
      };
      d.createBindGroup = (o) =>
        o && mine.has(o.layout) ? G0({ ...o, entries: [...o.entries, ...G.group('kitchen', [])] }) : G0(o);
    },
    group(target, res) {
      const e = (r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r });
      return [...res.map(e), ...binds[target].map((x) => e(x.get(), x.b))];
    },
    splice(code, label) {
      if (label.startsWith('gi-') || code.includes('// gi-spliced')) return code;
      let kind = 'any',
        info = { label };
      if (code.includes('fn occVis(') && code.includes('@fragment fn fs(') && code.includes('var acc: Acc;')) {
        kind = 'stall';
        info.props = code.includes('fn propsFinish(');
      } else if (code.includes('fn wokVis(') && code.includes('@fragment fn fs(') && code.includes('fn ambient(')) {
        kind = 'kitchen';
        info.food = !code.includes('if (false) {') || code.includes('fn altFood(');
        info.hard = code.includes('fn altSteel(') || !code.includes('fn altFood(');
      }
      let out = code;
      for (const k of ORDER) {
        const p = G.parts[k];
        if (!p || !p[kind] || p.dead) continue;
        const E = editor(out);
        try {
          p[kind](E, info);
          if (E.code !== out) {
            out = E.code;
            G.info.spliced[k + ':' + kind] = (G.info.spliced[k + ':' + kind] || 0) + 1;
          }
        } catch (e) {
          G.fail(k + ' ' + label, e);
        }
      }
      if (G.last && G.last[kind]) {
        const E = editor(out);
        try {
          G.last[kind](E, info);
          out = E.code;
        } catch (e) {
          G.fail('live ' + label, e);
        }
      }
      return out === code ? code : out + '\n// gi-spliced\n';
    },
    apply(q) {
      q = Math.min(1, Math.max(0, +q || 0));
      if (q === G.q && G.applied) return;
      G.q = q;
      G.applied = true;
      G.info.q = q;
      G.each('quality', q);
    },
    async pass(host) {
      G.host = host;
      G.device(host.d);
      for (const k of ORDER) {
        const p = G.parts[k];
        if (p && p.init && !p.dead)
          try {
            await p.init(host);
          } catch (e) {
            p.dead = true;
            G.fail(k, e);
          }
      }
      const at = (c, q) => {
        let i = 0;
        while (i < c.length - 2 && c[i + 1][0] < q) i++;
        const a = c[i],
          b = c[Math.min(i + 1, c.length - 1)];
        return a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (q - a[0]) / (b[0] - a[0] || 1)));
      };
      const sum = (q) => G.list().reduce((s, p) => s + (p.cost && p.cost.length ? at(p.cost, q) : 0), 0);
      const cost = [0, 0.5, 1].map((q) => [q, +(sum(q) - sum(0)).toFixed(3)]);
      if (G.sol && G.sol.H.cost) cost.splice(0, 3, ...G.sol.H.cost);
      const pinned = G.fixed;
      G.consumer = {
        name: 'gi',
        kind: 'gi',
        cost: [
          [0, 0],
          [0.5, 0.19],
          [1, 0.58],
        ],
        filmCost: FILM.default,
        filmCostByShot: FILM,
        weight: 1.5,
        min: 0,
        max: 1,
        apply: (q) => {
          if (pinned !== null) return;
          G.fixed = q;
          G.apply(q);
        },
      };
      if (S.budget && S.budget.add) S.budget.add(G.consumer);
      const Q = (globalThis.__geoQ ||= { list: [], q: {} });
      if (Q.list) {
        const i = Q.list.findIndex((c) => c.name === 'gi');
        if (i >= 0) Q.list[i] = G.consumer;
        else Q.list.push(G.consumer);
      }
      if (G.fixed === null && Q.q && Q.q.gi !== undefined) G.fixed = +Q.q.gi;
      G.apply(G.fixed ?? 0);
      const has = (f) => G.list().some((p) => p[f]);
      const P = {
        name: 'gi',
        order: -6,
        studio: false,
        resize(w, h, rt) {
          G.w = w;
          G.h = h;
          G.rt = rt;
          G.each('resize', w, h, rt);
        },
        frame(e, t, cam, F) {
          if (G.fixed === null) G.apply(cam && cam.view ? (G.plan[cam.view] ?? 0) : 0);
          G.each('frame', e, t, cam, F);
        },
        dispose() {
          G.each('dispose');
          if (globalThis.__gi === G) globalThis.__gi = null;
        },
      };
      if (has('post')) P.afterMain = (e, t, cam, F) => G.each('post', e, t, cam, F);
      G.more = [];
      if (has('mid'))
        G.more.push({
          name: 'gi-mid',
          order: -4,
          studio: false,
          opaque: (e, t, cam, F) => G.each('mid', e, t, cam, F),
        });
      if (has('volume'))
        G.more.push({
          name: 'gi-vol',
          order: 50,
          studio: false,
          volume: (e, t, cam, F) => G.each('volume', e, t, cam, F),
        });
      return P;
    },
  };
  hook();
  return G;
}
