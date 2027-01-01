const MIME = {
  webp: 'image/webp',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  avif: 'image/avif',
  gif: 'image/gif',
  bmp: 'image/bmp',
};

export function sniff(u8) {
  if (u8[0] === 0x89 && u8[1] === 0x50) return 'png';
  if (u8[0] === 0xff && u8[1] === 0xd8) return 'jpeg';
  if (u8[0] === 0x52 && u8[1] === 0x49 && u8[8] === 0x57) return 'webp';
  if (u8[4] === 0x66 && u8[5] === 0x74 && u8[6] === 0x79) return 'avif';
  if (u8[0] === 0x1f && u8[1] === 0x8b) return 'gzip';
  return null;
}

export async function inflate(u8, how = 'deflate') {
  return new Uint8Array(
    await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream(how))).arrayBuffer(),
  );
}

export async function fetchBytes(url) {
  let err;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url);
      if (!r.ok) {
        err = new Error(`missing texture file ${url} (${r.status})`);
        if (r.status === 404 || r.status === 403) break;
        continue;
      }
      let u8 = new Uint8Array(await r.arrayBuffer());
      if (sniff(u8) === 'gzip') u8 = await inflate(u8, 'gzip');
      return u8;
    } catch (e) {
      err = e;
    }
  }
  throw err;
}

export function limiter(n) {
  let run = 0;
  const q = [];
  const next = () => {
    if (run < n && q.length) {
      run++;
      const [f, res, rej] = q.shift();
      Promise.resolve()
        .then(f)
        .then(res, rej)
        .finally(() => {
          run--;
          next();
        });
    }
  };
  return (f) =>
    new Promise((res, rej) => {
      q.push([f, res, rej]);
      next();
    });
}

const WORKER = `onmessage = async ({ data }) => {
  try { const b = await createImageBitmap(data.blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); postMessage({ id: data.id, b }, [b]); }
  catch (e) { postMessage({ id: data.id, err: String(e && e.message || e) }); }
};`;

export function createDecoder({ workers } = {}) {
  const cores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
  const n = workers ?? Math.max(1, Math.min(4, Math.floor(cores / 2)));
  let pool = null,
    seq = 0,
    url = null;
  const pend = new Map();
  const direct = (blob) => createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const gate = limiter(Math.max(4, n * 2));
  function start() {
    if (pool || !n || typeof Worker === 'undefined') return;
    try {
      url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
      pool = Array.from({ length: n }, () => {
        const w = new Worker(url);
        w.busy = 0;
        w.onmessage = ({ data }) => {
          const p = pend.get(data.id);
          pend.delete(data.id);
          w.busy--;
          if (!p) return data.b?.close();
          data.err ? direct(p.blob).then(p.res, p.rej) : p.res(data.b);
        };
        w.onerror = (e) => {
          e.preventDefault?.();
          stop();
          for (const p of pend.values()) direct(p.blob).then(p.res, p.rej);
          pend.clear();
          pool = [];
        };
        return w;
      });
    } catch {
      pool = [];
    }
  }
  function stop() {
    if (pool) pool.forEach((w) => w.terminate());
    pool = null;
    if (url) URL.revokeObjectURL(url);
    url = null;
  }
  return {
    decode(u8, type) {
      const blob = u8 instanceof Blob ? u8 : new Blob([u8], { type: MIME[type || sniff(u8)] || '' });
      return gate(() => {
        start();
        if (!pool || !pool.length) return direct(blob);
        const w = pool.reduce((a, b) => (b.busy < a.busy ? b : a)),
          id = ++seq;
        w.busy++;
        return new Promise((res, rej) => {
          pend.set(id, { res, rej, blob });
          w.postMessage({ id, blob });
        });
      });
    },
    idle() {
      if (!pend.size) stop();
    },
    dispose() {
      stop();
      pend.clear();
    },
  };
}
