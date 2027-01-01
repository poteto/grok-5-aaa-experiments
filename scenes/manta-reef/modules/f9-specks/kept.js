const STEP = 0.002;
const at = (f) => new URL(f, import.meta.url);
export const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h.toString(16);
};

let ahead = null;
async function read() {
  const res = await fetch(at('../../assets/f8-surge/specks.bin'));
  if (!res.ok) return null;
  let buf = await res.arrayBuffer();
  const b = new Uint8Array(buf, 0, 2);
  if (b[0] === 0x1f && b[1] === 0x8b)
    buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return buf;
}
export function fetchKept() {
  if (!ahead) ahead = read().catch(() => null);
}

function unpackPath(u, o, N, NF, base) {
  const n = N * NF * 3,
    T = new Float32Array(n);
  for (let i = 0; i < N; i++)
    for (let a = 0; a < 3; a++) {
      let p = base[i * 3 + a],
        v = 0;
      for (let f = 0; f < NF; f++) {
        const j = (i * 3 + a) * NF + f,
          z = u[o + j] | (u[o + n + j] << 8);
        v += (z >>> 1) ^ -(z & 1);
        p += v;
        T[(f * N + i) * 3 + a] = p * STEP;
      }
    }
  return T;
}
export async function loadKept(key) {
  try {
    const buf = await (ahead || read());
    ahead = null;
    if (!buf) return null;
    const u = new Uint8Array(buf),
      hl = new DataView(buf).getUint32(0, true),
      head = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + hl)));
    if (head.key !== key) return null;
    let o = 4 + hl;
    const f32 = (n) => {
      const a = new Float32Array(buf.slice(o, o + n * 4));
      o += n * 4;
      return a;
    };
    return head.list.map((D) => {
      const { N, NF, NC } = D;
      D.stat = f32(N * 8);
      D.show = f32(N + 1);
      D.V = f32(N * NC);
      const base = new Int32Array(buf.slice(o, o + N * 12));
      o += N * 12;
      D.T = unpackPath(u, o, N, NF, base);
      o += N * NF * 6;
      D.lift = unpackPath(u, o, N, NF, new Int32Array(N * 3));
      o += N * NF * 6;
      return D;
    });
  } catch {
    return null;
  }
}

export function packKept(key, shots, most) {
  const list = [],
    parts = [];
  const path = (T, N0, N, NF, base) => {
    const n = N * NF * 3,
      u = new Uint8Array(n * 2);
    for (let i = 0; i < N; i++)
      for (let a = 0; a < 3; a++) {
        let p = base[i * 3 + a],
          v = 0;
        for (let f = 0; f < NF; f++) {
          const q = Math.round(T[(f * N0 + i) * 3 + a] / STEP),
            d = q - p - v;
          v = q - p;
          p = q;
          const z = (d << 1) ^ (d >> 31),
            j = (i * 3 + a) * NF + f;
          if (z > 65535) throw new Error('step');
          u[j] = z & 255;
          u[n + j] = z >> 8;
        }
      }
    return u;
  };
  const bytes = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  for (const { T, lift, stat, show, V, cams, leanAt, want, level, most: m, ...D } of shots) {
    const N = Math.min(D.N, m ?? most(D)),
      base = Int32Array.from(T.subarray(0, N * 3), (x) => Math.round(x / STEP));
    parts.push(
      bytes(stat.subarray(0, N * 8)),
      bytes(show.subarray(0, N + 1)),
      bytes(V.subarray(0, N * D.NC)),
      bytes(base),
      path(T, D.N, N, D.NF, base),
      path(lift, D.N, N, D.NF, new Int32Array(N * 3)),
    );
    list.push({ ...D, N, all: D.N });
  }
  const hb = new TextEncoder().encode(JSON.stringify({ key, list })),
    out = new Uint8Array(4 + hb.length + parts.reduce((s, p) => s + p.length, 0));
  new DataView(out.buffer).setUint32(0, hb.length, true);
  out.set(hb, 4);
  let o = 4 + hb.length;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
