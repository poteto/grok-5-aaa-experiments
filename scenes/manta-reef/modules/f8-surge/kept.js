import { KEPT, REV } from './kept-list.js';

const at = (f) => new URL(f, import.meta.url);
const hash = (s, h = 2166136261) => {
  let a = h >>> 0,
    b = 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619) >>> 0;
    b = Math.imul(b ^ c, 0x85ebca6b) >>> 0;
    b = (b ^ (b >>> 13)) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
};
const text = (job) => JSON.stringify(job, (k, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v));

const sourceKey = async () => REV;
const keyOf = (src, x) => hash(src + text(x));

const keep = (v) =>
  v === undefined
    ? { $u: 1 }
    : Object.is(v, -0)
      ? { $z: 1 }
      : v instanceof Float32Array
        ? { $f: Array.from(v, keep) }
        : Array.isArray(v)
          ? v.map(keep)
          : v && typeof v === 'object'
            ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, keep(x)]))
            : v;
const back = (v) =>
  Array.isArray(v)
    ? v.map(back)
    : v && typeof v === 'object'
      ? v.$u
        ? undefined
        : v.$z
          ? -0
          : v.$f
            ? Float32Array.from(back(v.$f))
            : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, back(x)]))
      : v;

async function fetchBin() {
  const res = await fetch(at('../../assets/f8-surge/built.bin'));
  if (!res.ok) return null;
  let buf = await res.arrayBuffer();
  const b = new Uint8Array(buf, 0, 2);
  if (b[0] === 0x1f && b[1] === 0x8b)
    buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return buf;
}

export function openKept() {
  if (!KEPT) return Promise.resolve(null);
  return Promise.all([fetchBin(), sourceKey()])
    .then(([buf, src]) => {
      if (!buf) return null;
      const u = new Uint8Array(buf),
        hl = new DataView(buf).getUint32(0, true),
        head = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + hl)));
      const map = new Map();
      let o = 4 + hl;
      for (const e of head.list) {
        map.set(e.key, { ...e, o });
        o += e.nv * 32 + e.ni * 4;
      }
      const get = (job) => {
        const e = map.get(keyOf(src, job));
        if (!e) return null;
        const { nv, ni } = e,
          v = new ArrayBuffer(nv * 32),
          V = new Uint8Array(v);
        for (let c = 0; c < 32; c++) {
          let p = 0,
            q = e.o + c * nv;
          for (let k = 0; k < nv; k++) {
            p = (p + u[q++]) & 255;
            V[k * 32 + c] = p;
          }
        }
        const i = new Uint32Array(ni),
          base = e.o + nv * 32;
        let p = 0;
        for (let k = 0; k < ni; k++) {
          const z =
            (u[base + k] | (u[base + ni + k] << 8) | (u[base + 2 * ni + k] << 16) | (u[base + 3 * ni + k] << 24)) >>> 0;
          p += (z >>> 1) ^ -(z & 1);
          i[k] = p;
        }
        return { ...back(e.rest), v, i };
      };
      const fk = head.src === undefined ? src : head.src === src ? '' : null;
      return {
        get,
        jobs: fk === '' && head.jobs ? head.jobs.map((j) => ({ key: hash(JSON.stringify(j)), job: back(j) })) : [],
        keyOf: (j) => hash(JSON.stringify(keep(j))),
        fit: (x) => (fk === null ? null : head.fits[keyOf(fk, x)] || null),
      };
    })
    .catch(() => null);
}

export async function packKept(jobs, res, fits, ahead = []) {
  const src = await sourceKey(),
    head = res.map(({ v, i, ...rest }, k) => ({
      key: keyOf(src, jobs[k]),
      nv: v.byteLength / 32,
      ni: i.length,
      rest: keep(rest),
    }));
  const hb = new TextEncoder().encode(
      JSON.stringify({
        src,
        jobs: ahead.map(keep),
        list: head,
        fits: Object.fromEntries(fits.map(([x, sw]) => [keyOf('', x), sw])),
      }),
    ),
    out = new Uint8Array(4 + hb.length + head.reduce((a, e) => a + e.nv * 32 + e.ni * 4, 0));
  new DataView(out.buffer).setUint32(0, hb.length, true);
  out.set(hb, 4);
  let o = 4 + hb.length;
  res.forEach(({ v, i }, n) => {
    const { nv, ni } = head[n],
      V = new Uint8Array(v);
    for (let c = 0; c < 32; c++) {
      let p = 0;
      for (let k = 0; k < nv; k++) {
        const x = V[k * 32 + c];
        out[o++] = (x - p) & 255;
        p = x;
      }
    }
    let p = 0;
    for (let k = 0; k < ni; k++) {
      const d = i[k] - p;
      p = i[k];
      const z = ((d << 1) ^ (d >> 31)) >>> 0;
      for (let b = 0; b < 4; b++) out[o + b * ni + k] = (z >>> (8 * b)) & 255;
    }
    o += ni * 4;
  });
  return out;
}
