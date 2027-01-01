import { trimOff, findMod, knob } from './hub.js';

const KEY = 'speedSeaFilter';
export const ANISO = { sea: 2, seam: 4, soft: 2 };

export const LEVELS = [
  { sea: 8, seam: 8, soft: 4, fx: 4 },
  { sea: 4, seam: 6, soft: 3, fx: 4 },
  { ...ANISO, fx: 4 },
  { sea: 2, seam: 3, soft: 2, fx: 2 },
  { sea: 2, seam: 2, soft: 1, fx: 2 },
];

const isS = (r) => r instanceof GPUSampler,
  isV = (r) => r instanceof GPUTextureView;
const bufOf = (r) => (r instanceof GPUBuffer ? r : r?.buffer);

export function early(E, S) {
  const dev = E.device,
    rep = E.samplers?.repeat;
  if (!rep) {
    S.note = 'no shared sampler';
    return;
  }
  const seen = (S.seen = new WeakMap()),
    early = [];
  S.early = early;
  const make = dev.createBindGroup;
  dev.createBindGroup = function (d, ...a) {
    const g = make.call(this, d, ...a);
    const L = d?.entries;
    if (
      L &&
      L.length >= 10 &&
      L[1]?.resource === rep &&
      L[1].binding === 1 &&
      L[0]?.binding === 0 &&
      isS(L[2]?.resource)
    ) {
      let ok = !!bufOf(L[0].resource);
      for (let i = 3; ok && i < 10; i++) ok = L[i].binding === i && isV(L[i].resource);
      if (ok) {
        const q = {
          layout: d.layout,
          entries: [...L].map((e) => ({ binding: e.binding, resource: e.resource })),
          mine: undefined,
        };
        seen.set(g, q);
        if (S.early && early.length < 256) early.push(q);
      }
    }
    return g;
  };
  S.make = make;
}

export function ready(E, S) {
  const sea = findMod(E, 'ocean');
  if (!S.seen || !sea?.ubuf || !sea.drawBG || !S.seen.has(sea.drawBG)) {
    S.note = 'sea bindings not recognised';
    return;
  }
  const dev = E.device,
    rep = E.samplers.repeat,
    fx = sea.fx?.smp;
  const smp = (n) =>
    dev.createSampler({
      minFilter: 'linear',
      magFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      addressModeW: 'repeat',
      maxAnisotropy: n,
    });
  const cache = new Map(),
    get = (n, orig, max) => (n >= max ? orig : cache.get(n) || cache.set(n, smp(n)).get(n));
  const host = S.seen.get(sea.drawBG),
    last = Math.max(...host.entries.map((e) => e.binding));
  let made = 0,
    level = 2,
    now = level;
  const build = (q) => {
    if (bufOf(q.entries[0].resource) !== sea.ubuf) return null;
    const seam = q.entries.some((e) => e.binding > last && !isS(e.resource));
    made++;
    return LEVELS.map(
      (L, i) =>
        i &&
        S.make.call(dev, {
          layout: q.layout,
          entries: q.entries.map((e) => {
            if (e.binding === 1 && e.resource === rep)
              return { binding: 1, resource: get(seam ? L.seam : L.sea, rep, 8) };
            if (fx && e.resource === fx) return { binding: e.binding, resource: get(L.fx, fx, 4) };
            if (e.binding > last && isS(e.resource))
              return { binding: e.binding, resource: get(L.soft, e.resource, 4) };
            return e;
          }),
        }),
    );
  };
  const fill = (q) => {
    try {
      q.mine = build(q);
    } catch {
      q.mine = null;
    }
  };
  for (const q of S.early) fill(q);
  S.early = null;
  knob(E, S, {
    name: 'trimSeaFilter',
    saving: KEY,
    kind: 'texture',
    weight: 1.2,
    steps: LEVELS.map((L) => `sea ${L.sea}x, seams ${L.seam}x, soft ${L.soft}x, effects ${L.fx}x`),
    set: (v) => {
      level = Math.round(v);
    },
  });
  const reset = E.resetGroups;
  E.resetGroups = function (pass, inputs) {
    reset.call(this, pass, inputs);
    if (!inputs) return;
    now = E.externalCam?.() ? Math.max(0, level - 1) : level;
    if (pass.__trimSea || trimOff(E, KEY)) return;
    const set = pass.setBindGroup;
    pass.__trimSea = true;
    pass.setBindGroup = function (i, g, ...a) {
      if (i === 2 && now > 0) {
        const q = S.seen.get(g);
        if (q) {
          if (q.mine === undefined) fill(q);
          if (q.mine) g = q.mine[now];
        }
      }
      return a.length ? set.call(this, i, g, ...a) : set.call(this, i, g);
    };
  };
  S.on = true;
  S.note = () => {
    const L = LEVELS[level];
    return `sea ${L.sea}x, seams ${L.seam}x, soft layers ${L.soft}x (${made} groups)`;
  };
}
