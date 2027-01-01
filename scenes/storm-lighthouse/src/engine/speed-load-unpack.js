const get = async (url, runs) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error('missing ' + url);
  const buf = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const move = [buf],
    out = {};
  for (const [at, len, F] of runs) {
    const N = len >> 2,
      n = N / F,
      b = new Uint8Array(buf, at, N * 4),
      o = new Uint32Array(N);
    for (let i = 0, k = 0; i < n; i++) {
      let p = 0;
      for (let f = 0, j = i; f < F; f++, k++, j += n) {
        p ^= b[k] | (b[N + k] << 8) | (b[2 * N + k] << 16) | (b[3 * N + k] << 24);
        o[j] = p;
      }
    }
    out[at] = o;
    move.push(o.buffer);
  }
  return [{ url, buf, runs: out }, move];
};
self.onmessage = (e) => {
  for (const [url, runs] of e.data)
    get(url, runs || []).then(
      ([m, t]) => self.postMessage(m, t),
      (err) => self.postMessage({ url, error: String(err?.message || err) }),
    );
};
