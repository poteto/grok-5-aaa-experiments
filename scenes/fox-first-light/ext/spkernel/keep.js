import { SPKEEP } from './spkeep.js';

const MAGIC = 0x314b5053;

export function hasher() {
  let a = 0x811c9dc5 | 0,
    b = 0x9e3779b9 | 0;
  const mix = (v) => {
    a = Math.imul(a ^ v, 0x01000193);
    a ^= a >>> 15;
    b = Math.imul((b + v) | 0, 0x85ebca6b);
    b ^= b >>> 13;
  };
  const H = {
    words(u, from = 0, to = u.length) {
      mix(to - from);
      for (let i = from; i < to; i++) mix(u[i] | 0);
      return H;
    },
    text(s) {
      mix(s.length);
      let i = 0;
      for (; i + 1 < s.length; i += 2) mix(s.charCodeAt(i) | (s.charCodeAt(i + 1) << 16));
      if (i < s.length) mix(s.charCodeAt(i));
      return H;
    },
    one(v) {
      mix(v | 0);
      return H;
    },
    end: () => (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0'),
  };
  return H;
}
export const textKey = (s) => hasher().text(s).end();

export const canon = (s) =>
  s
    .replace(/[ \t\r]+/g, ' ')
    .replace(/ ?\n\s*/g, '\n')
    .trim();
const same = (a, b) => a === b || canon(a) === canon(b);

export function pack(head, blobs) {
  const enc = new TextEncoder(),
    list = [],
    at = {};
  let n = 0;
  for (const [k, v] of Object.entries(blobs)) {
    const u8 = typeof v === 'string' ? enc.encode(v) : new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    at[k] = [n, u8.length, typeof v === 'string' ? 1 : 0];
    list.push([n, u8]);
    n += Math.ceil(u8.length / 4) * 4;
  }
  const h = enc.encode(JSON.stringify({ ...head, at })),
    hl = Math.ceil(h.length / 4) * 4;
  const out = new Uint8Array(8 + hl + n),
    dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, h.length, true);
  out.set(h, 8);
  for (const [o, u8] of list) out.set(u8, 8 + hl + o);
  return out;
}
export function unpack(buf) {
  const dv = new DataView(buf);
  if (buf.byteLength < 8 || dv.getUint32(0, true) !== MAGIC) return null;
  const len = dv.getUint32(4, true),
    dec = new TextDecoder();
  const head = JSON.parse(dec.decode(new Uint8Array(buf, 8, len))),
    base = 8 + Math.ceil(len / 4) * 4,
    blobs = {};
  for (const [k, [o, n, t]] of Object.entries(head.at || {})) {
    if (base + o + n > buf.byteLength) return null;
    blobs[k] = t ? dec.decode(new Uint8Array(buf, base + o, n)) : new Uint32Array(buf, base + o, n >> 2);
  }
  return { head, blobs };
}
export async function load(name) {
  if (!SPKEEP.includes(name)) return null;
  try {
    const r = await fetch(new URL(`./${name}.bin`, import.meta.url));
    if (!r.ok) return null;
    let b = await r.arrayBuffer();
    const u = new Uint8Array(b);
    if (u[0] === 0x1f && u[1] === 0x8b)
      b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return unpack(b);
  } catch {
    return null;
  }
}
export function b64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768));
  return btoa(s);
}

const SHAPES = [
  'seed',
  'hero',
  'gen',
  'body',
  'coat',
  'coatfin',
  'pwcake',
  'light',
  'sky',
  'filmOff',
  'filmCut',
  'fullClock',
  'pwGive',
  'physicsParts',
  'strandSplit',
];
const flat = (v) =>
  v === undefined
    ? ''
    : JSON.stringify(v, (k, x) =>
        x && typeof x === 'object' && !Array.isArray(x)
          ? Object.fromEntries(
              Object.keys(x)
                .sort()
                .map((q) => [q, x[q]]),
            )
          : x,
      );
export function setKey(O, tune) {
  const t = Object.entries(tune || {})
    .filter(([k]) => !/^sp/.test(k))
    .sort(([a], [b]) => (a < b ? -1 : 1));
  return textKey(SHAPES.map((k) => k + '=' + flat(k === 'seed' ? (O.seed ?? 1) : O[k])).join(';') + flat(t));
}

const descKey = (d) => JSON.stringify([d.compute?.entryPoint || '', d.compute?.constants || null]);

export function keeper(H, dev, o) {
  const K = {
    info: {},
    rec: null,
    ahead: null,
    held: false,
    L: null,
    made: o.make ? { head: { v: 1 }, blobs: {} } : null,
  };
  H.met = H.final = null;
  const name = o.name || 'known';
  if (!o.make && !SPKEEP.includes(name)) return null;
  let set = '';
  const got = Promise.all([o.make ? null : load(name), Promise.resolve(o.set).catch(() => '')]).then(([R, s]) => {
    set = s || '';
    return R;
  });
  const final = (d, desc, code) => {
    if (d !== dev || !K.L || desc.layout !== K.L.k.desc.layout || descKey(desc) !== descKey(K.L.k.desc)) return null;
    if (K.made) {
      if (!K.made.blobs.code) {
        K.made.blobs.code = code;
        K.made.head.tag = o.tag();
        K.made.head.label = desc.label;
      }
      return null;
    }
    K.asked = true;
    const A = K.ahead;
    if (!A || A.used || !same(code, A.code) || desc.label !== A.label) {
      if (A && !A.used) {
        K.info.pre = 'unused';
        if (K.held) K.early('other constants');
      }
      return null;
    }
    A.used = true;
    K.info.pre = 'used';
    return A.job.catch(() => H.ca0.call(d, desc));
  };
  const meet = (L, R) => {
    if (K.made) {
      K.made.head.key = textKey(canon(L.k.code)) + descKey(L.k.desc);
      K.made.head.set = set;
      return false;
    }
    if (!R || R.head.v !== 1) {
      K.info.skip = 'no record';
      return false;
    }
    if (R.head.set !== set) {
      K.info.skip = 'other settings';
      return false;
    }
    if (R.head.key !== textKey(canon(L.k.code)) + descKey(L.k.desc)) {
      K.info.skip = 'another kernel';
      return false;
    }
    K.rec = R;
    if (o.pre && !K.asked && typeof R.blobs.code === 'string' && R.head.tag === o.tag()) {
      const d = L.k.desc,
        t0 = performance.now();
      dev.pushErrorScope('validation');
      try {
        const module = H.make0.call(dev, { code: R.blobs.code, label: R.head.label });
        const job = H.ca0.call(dev, { ...d, label: R.head.label, compute: { ...d.compute, module } });
        job.then(
          () => {
            K.info.preMs = Math.round(performance.now() - t0);
          },
          () => {},
        );
        K.ahead = { code: R.blobs.code, label: R.head.label, job, used: false };
        K.info.pre = 'asked';
      } catch {
      } finally {
        dev.popErrorScope().catch(() => {});
      }
    }
    K.held = !!(o.hold && R.head.proof?.length);
    return K.held;
  };
  let R0,
    ready = false;
  got.then((R) => {
    R0 = R;
    ready = true;
  });
  H.final = final;
  H.met = (L) => {
    K.L = L;
    if (ready) return meet(L, R0);
    K.wait = got.then((R) => {
      let hold = false;
      try {
        hold = meet(L, R);
      } catch {}
      if (!hold && H.standby) L.start();
    });
    return true;
  };
  K.drop = () => {
    K.held = false;
    return K.L ? K.L.start() : Promise.resolve();
  };
  K.early = (why) => {
    if (!K.held) return;
    K.info.proof = why;
    K.drop();
  };
  K.end = () => {
    if (H.final === final) H.final = null;
    H.met = null;
    if (K.ahead && !K.ahead.used) K.info.pre = 'unused';
  };
  return K;
}

export function thin(buf) {
  const u = new Uint32Array(buf),
    n = u.length >> 4,
    o = new Uint32Array(n * 7);
  for (let i = 0; i < n; i++) {
    const a = i * 16,
      b = i * 7;
    for (let k = 0; k < 6; k++) o[b + k] = u[a + k];
    o[b + 6] = u[a + 7];
  }
  return o;
}
export function widen(u) {
  const n = Math.floor(u.length / 7),
    o = new Uint32Array(n * 8);
  for (let i = 0; i < n; i++) {
    const a = i * 7,
      b = i * 8;
    for (let k = 0; k < 6; k++) o[b + k] = u[a + k];
    o[b + 7] = u[a + 6];
  }
  return o.buffer;
}
