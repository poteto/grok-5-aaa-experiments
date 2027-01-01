const mods = new Map();
function load(url) {
  let m = mods.get(url);
  if (!m) {
    m = import(url);
    mods.set(url, m);
  }
  return m;
}

const now = [],
  next = [];
let busy = false;
self.onmessage = async ({ data }) => {
  if (data.prime) {
    for (const u of data.prime) load(u).catch(() => {});
    return;
  }
  (data.ahead ? next : now).push(data);
  if (busy) return;
  busy = true;
  while (now.length || next.length) await one(now.length ? now.shift() : next.shift());
  busy = false;
};
async function one({ id, url, payload, after, back }) {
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
    const error = String((err && err.stack) || err);
    if (back && !err?.lost)
      try {
        self.postMessage({ id, error, back }, back);
        return;
      } catch {}
    self.postMessage({ id, error });
  }
}
