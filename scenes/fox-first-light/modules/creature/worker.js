const L = import('./load.js');
L.catch(() => {});
onmessage = async (e) => {
  try {
    const { generate } = await L;
    const r = await generate(e.data),
      bufs = new Set();
    const walk = (o) => {
      if (o instanceof ArrayBuffer) bufs.add(o);
      else if (ArrayBuffer.isView(o)) {
        if (o.buffer instanceof ArrayBuffer) bufs.add(o.buffer);
      } else if (Array.isArray(o)) o.forEach(walk);
      else if (o && typeof o === 'object')
        for (const k in o) {
          if (typeof o[k] === 'function') throw new Error('fn');
          walk(o[k]);
        }
    };
    walk(r.packed);
    walk(r.spec);
    postMessage(r, [...bufs]);
  } catch (err) {
    postMessage({ error: String(err.stack || err) });
  }
};
