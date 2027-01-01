const mods = new Map();
function load(url) {
  let m = mods.get(url);
  if (!m) {
    m = import(url);
    mods.set(url, m);
  }
  return m;
}
self.onmessage = async (e) => {
  const { id, url, payload, after, prime } = e.data;
  if (prime) {
    for (const u of prime) load(u).catch(() => {});
    return;
  }
  try {
    const r = await (await load(url)).run(payload);
    if (r && r.__transfer) {
      const list = r.transfer || [];
      if (after) {
        try {
          (await load(after)).after(r.result, list);
        } catch {}
      }
      self.postMessage({ id, result: r.result }, list);
    } else self.postMessage({ id, result: r });
  } catch (err) {
    self.postMessage({ id, error: String((err && err.stack) || err) });
  }
};
