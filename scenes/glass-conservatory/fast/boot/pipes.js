export function hashCode(s) {
  let a = 0x811c9dc5 | 0,
    b = 0x9e3779b9 | 0,
    c = 0x85ebca6b | 0;
  const n = s.length;
  for (let i = 0; i < n; i++) {
    const k = s.charCodeAt(i);
    a = Math.imul(a ^ k, 0x01000193);
    b = Math.imul(b + k, 0x85ebca6b);
    b ^= b >>> 13;
    c = Math.imul(c ^ k, 0xc2b2ae35);
    c = (c << 11) | (c >>> 21);
  }
  return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36) + '.' + (c >>> 0).toString(36) + '.' + n.toString(36);
}

export async function loadPipes(url) {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const B = new Uint8Array(
      await new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer(),
    );
    const dv = new DataView(B.buffer),
      hl = dv.getUint32(0, true),
      il = dv.getUint32(4, true),
      td = new TextDecoder();
    const H = JSON.parse(td.decode(B.subarray(8, 8 + hl)));
    let p = 8 + hl;
    const L = td.decode(B.subarray(p + il)).split('\n');
    const v = () => {
      let x = 0,
        m = 1,
        b;
      do {
        b = B[p++];
        x += (b & 127) * m;
        m *= 128;
      } while (b & 128);
      return x;
    };
    const spans = [];
    for (let m = 0; m < H.mods; m++) {
      const ops = v(),
        out = [];
      let cur = -1;
      for (let k = 0; k < ops; k++) {
        const o = v();
        if (o & 1) {
          for (let j = (o - 1) / 2; j > 0; j--) out.push(L[++cur]);
        } else {
          const z = o / 2;
          cur += z % 2 ? -(z + 1) / 2 : z / 2;
          out.push(L[cur]);
        }
      }
      spans.push(out);
    }
    const code = [];
    const known = new Map(H.map);
    return {
      ...H,
      known,
      raws: new Set(H.map.map(([k]) => k.slice(0, k.indexOf('|')))),
      code: (i) => (code[i] ??= spans[i].join('\n')),
      drop() {
        spans.length = 0;
        code.length = 0;
      },
    };
  } catch (e) {
    return null;
  }
}
