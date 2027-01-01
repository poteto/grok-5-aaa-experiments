self.onmessage = async (e) => {
  try {
    const { url, fn, args, asset } = e.data;
    const M = await import(url),
      move = new Set(),
      out = {};
    if (asset) {
      const r = await fetch(asset);
      if (!r.ok) throw new Error('missing ' + asset);
      const buf = await r.arrayBuffer();
      args.push(buf);
    }
    const v = (out.v = await M[fn](...args));
    const seen = new Set();
    const see = (x) => {
      if (!x || typeof x !== 'object' || seen.has(x)) return;
      seen.add(x);
      if (ArrayBuffer.isView(x)) move.add(x.buffer);
      else if (x instanceof ArrayBuffer) move.add(x);
      else if (Array.isArray(x)) for (let i = 0; i < x.length; i++) see(x[i]);
      else for (const k in x) see(x[k]);
    };
    see(v);
    self.postMessage(out, [...move]);
  } catch (err) {
    self.postMessage({ error: String(err?.message || err) });
  }
};
