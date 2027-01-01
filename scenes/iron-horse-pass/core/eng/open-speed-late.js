//
//
import { openCode } from './open-warp.js';
import { carryLayer } from './open-speed-trim.js';
import { lowShave } from './brisk-pipes-shave.js';
import { LUT_BINDING } from './open-spread-lut.js';
import { giLayout } from '../gi/index.js';

const L = new WeakMap(),
  NET = new WeakMap();
//
export function netOpen(dev) {
  lowShave(dev);
  const mk = dev.createShaderModule.bind(dev),
    n = { f: null };
  NET.set(dev, n);
  dev.createShaderModule = (d) => (n.f ? n.f(mk, d) : mk(d));
}
const MOTION = 'fn motion(p: vec3f, pp: vec3f) -> vec2f {';

//
//
export function lateOpen(dev, install) {
  if (L.has(dev) || globalThis.__swiftRecPipes || globalThis.__briskShaveOff) return install();
  const S = { cur: null, memo: new Map(), early: new WeakMap(), by: new Map() };
  S.text = (c, l) => {
    const k = l + '\0' + c;
    let o = S.memo.get(k);
    if (o === undefined) S.memo.set(k, (o = openCode(c, l)));
    return o;
  };
  const wrap = (mk) => (d) => one(mk, d);
  const one = (mk, d) => {
    const c = d?.code;
    if (typeof c !== 'string' || !c.includes(MOTION)) return mk(d);
    //
    const u = S.cur || S.by.get(c);
    if (!u) return mk(d);
    const o = S.text(c, u.l),
      m = mk(o === c ? d : { ...d, code: o });
    if (u.early) S.early.set(m, { c, l: u.l, o });
    return m;
  };
  let done = false;
  const put = () => {
    if (!done) {
      done = true;
      dev.createShaderModule = S.low = wrap(dev.createShaderModule.bind(dev));
    }
  };
  //
  const G = (globalThis.__briskStats ||= {});
  let st = G.shave;
  Object.defineProperty(G, 'shave', {
    configurable: true,
    enumerable: true,
    get: () => st,
    set: (v) => {
      st = v;
      put();
    },
  });
  try {
    install();
  } finally {
    put();
    Object.defineProperty(G, 'shave', { configurable: true, enumerable: true, writable: true, value: st });
  }
  const st2 = globalThis.__briskStats?.shave;
  if (st2?.on && !st2.final) carryLayer(dev, dev.createShaderModule.bind(dev), S.low, st2);
  L.set(dev, S);
  const n = NET.get(dev);
  if (n) n.f = one;
}
const under = (S, u, f) => {
  const was = S.cur;
  S.cur = u;
  try {
    return f();
  } finally {
    S.cur = was;
  }
};
//
export function openModule(dev, code, label) {
  const S = L.get(dev);
  if (!S) {
    code = openCode(code, label);
    return [dev.createShaderModule({ code, label }), () => code];
  }
  const u = { l: label };
  if (typeof code === 'string') S.by.set(code, u);
  return [under(S, u, () => dev.createShaderModule({ code, label })), () => openCode(code, label)];
}
//
export function earlyModule(dev, pipes, h, code, make) {
  const S = L.get(dev);
  if (!S) return make();
  if (!S.lab) {
    S.lab = new Map();
    for (const q of pipes)
      for (const s of ['compute', 'vertex', 'fragment']) {
        const m = q.d[s]?.module;
        if (!m || S.lab.has(m)) continue;
        let l = String(q.label || '');
        if (s === 'compute') l = l.replace(/^[^:]*:/, '');
        else l = l.replace(/-shadow$/, '');
        S.lab.set(m, l === 'swift-warp' ? null : l.startsWith('fwisp') ? 'plume-' + l : l);
      }
  }
  const l = S.lab.get(h);
  if (l == null) return make();
  if (!S.by.has(code)) S.by.set(code, { l });
  return under(S, { l, early: 1 }, make);
}
export function sameModule(dev, m) {
  const S = L.get(dev);
  if (!S) return true;
  const e = S.early.get(m),
    u = S.cur;
  if (!e) return true;
  return !!u && (u.l === e.l || S.text(e.c, u.l) === e.o);
}
//
export const lateLayout = (b) => giLayout(lateLayout0(b));
const lateLayout0 = (b) =>
  b?.entries?.length > 20 &&
  b.entries[0].visibility === 7 &&
  b.entries.some((e) => e.binding === 20) &&
  !b.entries.some((e) => e.binding === LUT_BINDING)
    ? { ...b, entries: [...b.entries, { binding: LUT_BINDING, visibility: 7, texture: { viewDimension: '3d' } }] }
    : b;
