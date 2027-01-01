// Runtime side of the `gpu` load part: stored light layout, stored Earth readings, early starts.
import { CFG } from './cfg.js';
import { unhex, sha, open } from './pack.js';
import { readCube, writeCube, decode, TEXELS } from './cubes.js';

const G = globalThis,
  REC = CFG.rec ? (G.__gpuRec = { earth: {}, sky: {}, meta: {} }) : null;
const off =
  (typeof document === 'undefined' && !globalThis.__joinHost) ||
  (!REC && (!!(G.__cfg && Object.keys(G.__cfg).length) || !!G.__lightBake || !!G.__recordPipes || !!G.__gpuOff));
const S = ((G.__fast ||= {}).gpu = {
  on: !off,
  layout: 'live',
  earth: 0,
  earthLive: 0,
  sky: 0,
  far: 'live',
  early: [],
});
const here = (f) => new URL(f, import.meta.url);
const strHash = (s) => {
  let a = 2166136261,
    b = 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul(b + c, 0x85ebca6b) ^ (b >>> 13);
  }
  return (a >>> 0).toString(16) + (b >>> 0).toString(16) + s.length;
};

// ---- light layout
let lw = null;
const spawn = () => new Worker(here('./lw.js'), { type: 'module' });
if (!off && CFG.layout)
  try {
    lw = spawn();
    lw.onerror = (e) => {
      e.preventDefault?.();
      lw = null;
    };
  } catch {
    lw = null;
  }

/** Cheap stand-in for the geometry hint. The hint only chooses whether solver kernels compile early. */
export function hint(g, d) {
  const v = g.u,
    n = g.n * 16;
  let a = 2166136261 ^ n,
    b = 0x9e3779b9;
  const step = Math.max(1, (n / 65536) | 0);
  for (let i = 0; i < n; i += step) {
    a = Math.imul(a ^ v[i], 16777619);
    b = Math.imul(b + v[i], 0x85ebca6b) ^ (b >>> 13);
  }
  return (
    'g' +
    (a >>> 0).toString(16) +
    (b >>> 0).toString(16) +
    strHash(JSON.stringify({ b: d.bounds, r: d.regions, p: d.probes }))
  );
}
export function noteHint(g, d, orig) {
  if (REC) {
    REC.meta.hint = hint(g, d);
    REC.meta.orig = orig();
    return REC.meta.orig;
  }
  return CFG.hint ? hint(g, d) : orig();
}

export function arrange(g, desc, entries, live) {
  const key = JSON.stringify([desc, entries]);
  if (REC) {
    const u = g.u.slice(0, g.n * 16);
    REC.geom = u;
    REC.meta.desc = desc;
    REC.meta.entries = entries;
    REC.meta.key = key;
    REC.meta.n = g.n;
    return live();
  }
  if (off || !CFG.layout || g.n !== CFG.layout.n || key !== CFG.layout.key) return live();
  const t0 = performance.now();
  return new Promise((ok) => {
    let w;
    const end = (v) => {
      w?.terminate();
      S.layoutMs = Math.round(performance.now() - t0);
      ok(v);
    };
    try {
      w = lw || spawn();
      lw = null;
      w.onerror = w.onmessageerror = (e) => {
        e.preventDefault?.();
        end(live());
      };
      w.onmessage = ({ data: r }) => {
        if (!r.hit) {
          S.layout = 'miss';
          const { hit, ...x } = r;
          return end({ ...x, G: g });
        }
        S.layout = 'stored';
        const m = r.meta;
        const C = {
          table: r.table,
          cap: m.cap,
          nCells: m.nCells,
          nSurf: m.nSurf,
          probes: m.probes,
          entries: new Float32Array(4),
          nEntries: m.nEntries,
          kept: true,
          __pre: r.pre.map((h) => ({ __pre: unhex(h) })),
          __keep: m.keepIn,
          __live: () => live(),
        };
        end({ bvh: r.bvh, bounds: m.bounds, focus: m.focus, levels: m.levels, C, G: g });
      };
      const u = g.u.slice(0, g.n * 16);
      w.postMessage({ u, n: g.n, desc, entries, key }, [u.buffer]);
    } catch {
      end(live());
    }
  });
}
const keepKey = (k) => JSON.stringify(k || null);
/** Part digests recorded for this layout, when the probe clamp matches too. */
export const pre = (C, keepIn) => (C.__pre && C.__keep === keepKey(keepIn) ? C.__pre : null);
export function recInputs(parts, keepIn) {
  if (!REC) return;
  REC.meta.keepIn = keepKey(keepIn);
  REC.preP = Promise.all(parts.slice(0, 4).map((p) => sha(new Uint8Array(p.buffer, p.byteOffset, p.byteLength)))).then(
    (h) => {
      REC.meta.pre = h;
    },
  );
}

// ---- Earth readings
const cubes = new WeakMap();
export function earthKey(q, scale) {
  if (off || !(REC || CFG.earth)) return null;
  try {
    return strHash(JSON.stringify([q.s.id, q.s.duration, q.kind, q.low, q.gain, scale, Array.from(q.U), q.G]));
  } catch {
    return null;
  }
}
export function earthGet(k) {
  if (REC || !k) return null;
  const e = CFG.earth[k];
  if (!e) {
    S.earthLive++;
    return null;
  }
  S.earth++;
  return JSON.parse(JSON.stringify(e));
}
export function earthPut(k, q) {
  if (REC && k) REC.earth[k] = { off: [...q.G.off], fill: q.fill, sh: q.sh };
}
export function cube(k, tex) {
  if (k && tex) cubes.set(tex, k);
}
/** Digest of a sky cube whose inputs are known, without reading it back. */
export function skyKey(tex, live) {
  const k = tex && cubes.get(tex);
  if (pending) {
    const l = live;
    live = () => baked.then(l, () => null);
  }
  if (!k) return live();
  if (REC) {
    const p = live();
    (REC.skyP ||= []).push(
      p.then((v) => {
        if (v) REC.sky[k] = v;
      }),
    );
    return p;
  }
  const v = CFG.sky?.[k];
  if (v) {
    S.sky++;
    return Promise.resolve(v);
  }
  return live();
}

// ---- GPU work of Earth queued behind its compiles
let baked = null,
  ready = null,
  pending = false;
export const lazyEarth = () => !off && !REC && !!CFG.lazy;
export function hold(b, r) {
  pending = true;
  S.deferred = 1;
  baked = b.then(() => {
    pending = false;
  });
  ready = r.catch((e) => {
    S.earthError = String(e?.message || e);
    console.error('earth: ' + S.earthError);
  });
  baked.catch(() => {});
}
export const cubesPending = () => pending && baked;
const waits = [];
export const track = (p) => {
  p.catch(() => {});
  waits.push(p);
};
export async function settled() {
  await ready;
  while (waits.length) await Promise.all(waits.splice(0));
  if (kernP) KERN = await kernP;
}
export const afterCubes = (f) => (baked ? baked.then(f) : f());

// ---- far Earth
const farP = !off && CFG.far ? open(here('./far.bin')).catch(() => null) : null;
export async function farLow() {
  const r = farP && (await farP);
  if (r?.low) {
    S.far = 'stored';
    return r.low;
  }
  return null;
}
export function farPut(u) {
  if (REC) REC.far = u.slice();
}

// ---- early starts
let started = false;
/** Called once the device exists and the engine's pipeline sharing is installed. */
export function early(d) {
  if (started || off || REC || !d || !CFG.early?.length) return;
  started = true;
  start(d);
}
export function used(k) {
  if (REC) (REC.meta.used ||= {})[k] = 1;
}
function start(d) {
  const go = (k, p, f) => {
    if (!CFG.early.includes(k)) return;
    import(here(p).href)
      .then((m) => {
        S.early.push(k);
        return f(m);
      })
      .catch(() => {});
  };
  go('far', '../../works/stage/far/earth.js', (m) => m.__gpuEarly(d));
  go('earth', '../../layers/earth/sky.js', (m) => m.__gpuEarly(d));
  go('bay', '../../works/bay/bake.js', (m) => m.bake(d));
  go('hard', '../../works/bay/hard-bake.js', async (m) =>
    (await import(here('../../works/bay/mats-hook.js').href)).__gpuEarly(d, m.HARD_CACHE),
  );
  go('bayhi', '../../works/bay/bake.js', async (m) =>
    (await import(here('../../works/bay/mats-bake.js').href)).bakeHi(d, m.mips),
  );
}

// ---- per-shot lighting kernels
const kernP =
  !off && CFG.kern
    ? open(here('./kern.bin'))
        .then((r) => JSON.parse(new TextDecoder().decode(r.json)))
        .catch(() => null)
    : null;
let KERN = null;
kernP?.then((k) => {
  KERN = k;
});
const gOut = (g) => [[...g.at], [...g.v]],
  gIn = (g) => ({ at: Uint32Array.from(g[0]), v: Uint32Array.from(g[1]) });
export const kernOn = () => !!REC || !!KERN;
export const kernRec = () => !!REC;
export const srcKey = strHash;
export function kernGet(id, src) {
  const k = KERN?.[id];
  if (!k || k.src !== strHash(src.shade + '\0' + (src.trace || ''))) return null;
  return k.list.map((v) => ({
    which: v.which,
    entry: v.entry,
    base: v.base,
    code: v.code,
    gU: gIn(v.gU),
    gF: gIn(v.gF),
    gX: v.gX.map((x) => ({ at: x.at, name: x.name, g: gIn(x.g) })),
    kinds: v.kinds,
    cut: false,
  }));
}
export function kernPut(id, src, list) {
  if (!REC) return;
  (REC.kern ||= {})[id] = {
    src: strHash(src.shade + '\0' + (src.trace || '')),
    list: list.map((v) => ({
      which: v.which,
      entry: v.entry,
      base: v.baseKey,
      code: v.code,
      gU: gOut(v.gU),
      gF: gOut(v.gF),
      gX: v.gX.map((x) => ({ at: x.at, name: x.name, g: gOut(x.g) })),
      kinds: v.kinds,
    })),
  };
}
export const kernCount = (hit) => {
  S.kern ||= { stored: 0, live: 0 };
  S.kern[hit ? 'stored' : 'live']++;
};

// ---- bay bakes
export const bayOn = () => !off && !REC && !!CFG.bay;
const texs = new WeakMap();
export function texFor(device, k, n, layers) {
  let m = texs.get(device);
  if (!m) texs.set(device, (m = {}));
  return (m[k] ||= device.createTexture({
    size: [n, n, layers],
    mipLevelCount: Math.log2(n) + 1,
    format: 'rgba8unorm',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
  }));
}
/** Asks for compile errors only when the pipeline fails. */
export function compute(device, code, label) {
  const m = device.createShaderModule({ code, label });
  return device
    .createComputePipelineAsync({ label, layout: 'auto', compute: { module: m, entryPoint: 'main' } })
    .catch(async (e) => {
      const err = (await m.getCompilationInfo()).messages.filter((x) => x.type === 'error');
      throw err.length ? new Error(label + ': ' + err.map((x) => x.lineNum + ': ' + x.message).join('\n')) : e;
    });
}

// ---- streamed surfaces
export const streamOn = () => !off && !REC && !!CFG.stream;
export const streamPut = (codes) => {
  if (REC && codes) REC.meta.stream = codes.map(strHash);
};
export const streamKnown = (code) => streamOn() && CFG.stream.includes(strHash(code));
export const streamAll = (codes) => {
  const k = codes.length > 0 && codes.every(streamKnown);
  if (k) S.stream = codes.length;
  return k;
};

export const asyncOn = () => !off && !REC && !!CFG.deform;

// ---- Earth that no kept shot shows: stored cubes stand in, the real one is built only if something asks
const cubeP = !off && CFG.hidden ? open(here('./cubes.bin')).catch(() => null) : null;
let wake = null;
export const hiddenOn = () => !!cubeP;
export const cubeData = async () => cubeP && (await cubeP);
export function cubeFill(device, data, k, tex, irr) {
  writeCube(device, decode(data[k]), tex, irr);
}
export const hasCube = (data, k) => !!data?.[k] && data[k].length === TEXELS * 6;
export function cubePut(device, k, tex, irr) {
  if (REC && k) REC.dev = device;
  if (REC && k) (REC.cubes ||= []).push(readCube(device, tex, irr).then((h) => [k, h]));
}
/** True when a frame at t on the authored path cannot show the old Earth. */
export const hiddenAt = (i, t) =>
  !!CFG.hidden && !free && t >= CFG.hidden.from - 1e-6 && t <= CFG.hidden.to + 1e-6 && CFG.hidden.shots.includes(i);
let free = false,
  full = null;
export const setFree = (v) => {
  free = !!v;
};
export const earthHas = (k) => !!CFG.earth?.[k];
/** Before a settled frame: build the real Earth when that frame may show it. */
export async function settle(t, i, c, ref) {
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const same =
    c &&
    ref &&
    d(c.position, ref.position) < 1e-3 &&
    d(c.target, ref.target) < 1e-3 &&
    Math.abs(c.fovY - ref.fovY) < 1e-3;
  const covered = CFG.hidden.covered.includes(i) && G.__farEarth && !G.__farEarth.off && G.__farEarth.has?.(i);
  free = false;
  if (covered || (same && hiddenAt(i, t))) return;
  try {
    await wakeUp();
    await full?.();
  } catch {}
}
export function onWake(f, g) {
  wake = f;
  full = g;
  S.hidden = 1;
}
export const asleep = () => !!wake;
export function wakeUp() {
  if (!wake) return null;
  if (!woke) {
    S.woke = 1;
    woke = wake();
    woke.catch((e) => console.error('earth: ' + (e?.message || e)));
  }
  return woke;
}
let woke = null;
export const earthWaits = () => !!wake || pending;
export const needEarth = async () => {
  if (wake) await wakeUp();
  else if (pending) await baked;
};
// recording: count sky pixels the old Earth draws
export function seen(device, enc, draw, i) {
  const V = G.__gpuSeen;
  if (!V || V.n >= V.max) return false;
  draw(V.qs, V.n);
  V.at[V.n++] = i;
  return true;
}
