import { context, compact } from './util.js';
import { prepare, compose, scatter } from './compose.js';
import { measureLegs, pawLayer } from './paws.js';
import { headLayer, eyeLayer, throatLayer } from './head.js';
import { coatChannels } from './coat.js';
import { SWITCHES } from './params.js';

const sb = (v) => Math.round(Math.max(-1, Math.min(1, v)) * 127) & 255;
const s4 = (a, b, c, d) => (sb(a) | (sb(b) << 8) | (sb(c) << 16) | (sb(d) << 24)) >>> 0;

export function buildLook(spec, P, order, o = {}) {
  const t0 = performance.now(),
    W = { ...SWITCHES, ...o.lookSet },
    live = !!o.lookLive;
  const X = context(spec),
    nc = X.nc,
    inv = new Uint32Array(nc);
  for (let i = 0; i < nc; i++) inv[order[i]] = i;
  const legs = measureLegs(X);
  const on = (k) => live || !!W[k];
  const cc = coatChannels(X, legs, on);
  const makers = {
    lkPaw: () => pawLayer(X, legs),
    lkHead: () => headLayer(X),
    lkEye: () => eyeLayer(X),
    lkThroat: () => throatLayer(X),
  };
  const layers = [
    ...Object.keys(makers)
      .filter(on)
      .map((k) => makers[k]()),
    ...cc.layers,
  ].map((L) => compact(X, L, inv));
  const total = P.head.byteLength / 48,
    head = new ArrayBuffer(total * 48 + nc * 16);
  new Uint8Array(head).set(new Uint8Array(P.head));
  const ex = new Uint32Array(head, total * 48);
  for (let i = 0; i < nc; i++) {
    const s = order[i],
      q = 4 * s;
    ex[4 * i] = s4(cc.ch[q], cc.ch[q + 1], cc.ch[q + 2], cc.ch[q + 3]);
    ex[4 * i + 1] = cc.reg[s];
    if (cc.reg[s] === 2) ex[4 * i + 2] = s4(cc.ch2[q], cc.ch2[q + 1], cc.ch2[q + 2], cc.ch2[q + 3]);
  }
  P.head = head;
  const Z = prepare(layers, P.mesh, P.head, P.pts, P.K, P.n, nc);
  Z.baked = {};
  for (const L of layers) Z.baked[L.name] = W[L.name] || 0;
  scatter(Z, compose(Z, Z.baked), P.mesh, P.head, P.pts);
  for (const L of layers)
    if (L.marks && Z.baked[L.name]) {
      const k = Z.baked[L.name],
        mv = (p, d) => p.map((v, i) => v + k * d[i]);
      spec.marks = {
        ...spec.marks,
        nose: mv(spec.marks.nose, L.marks.nose),
        mouth: mv(spec.marks.mouth, L.marks.mouth),
      };
      if (spec.nose) spec.nose = { ...spec.nose, center: mv(spec.nose.center, L.marks.nose) };
    }
  const out = live ? Z : { baked: Z.baked, layers: layers.map((L) => ({ name: L.name, eyes: L.eyes })) };
  out.set = o.lookSet || {};
  out.live = live;
  out.ms = performance.now() - t0;
  P.look = out;
  return out;
}
