export async function loadSlabs(env) {
  try {
    if (!env.load) return null;
    const base = '../../set-ground/data/';
    const meta = JSON.parse(new TextDecoder().decode(await env.load(base + 'ground.json')));
    if (!Array.isArray(meta)) return null;
    const list = (
      await Promise.all(
        meta.map(async (m) => {
          try {
            const { nx, nf } = m,
              N = nx * nf;
            const raw = await env.load(base + m.name + '.bin'),
              buf = ArrayBuffer.isView(raw) ? raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) : raw;
            if (!N || buf.byteLength < N * 3 || !m.o || !m.r || !m.f) return null;
            const Q = new Uint16Array(buf, 0, N),
              C = new Uint8Array(buf, N * 2, N);
            const at = (x, z) => {
              const ex = x - m.o[0],
                ez = z - m.o[1];
              const u = (ex * m.r[0] + ez * m.r[1] - m.x0) / m.W,
                v = (ex * m.f[0] + ez * m.f[1] - m.f0) / m.D;
              if (u < 0 || v < 0 || u > 1 || v > 1) return null;
              const k = Math.round(v * (nf - 1)) * nx + Math.round(u * (nx - 1));
              return C[k] < 2 ? null : m.lo + (Q[k] / 65535) * (m.hi - m.lo);
            };
            return { name: m.name, shot: m.shot, path: /path/i.test(m.name), at };
          } catch (e) {
            return null;
          }
        }),
      )
    ).filter(Boolean);
    if (!list.length) return null;
    return {
      list,
      at(x, z) {
        for (const p of list) {
          const y = p.at(x, z);
          if (y !== null) return { y, path: p.path };
        }
        return null;
      },
    };
  } catch (e) {
    return null;
  }
}
