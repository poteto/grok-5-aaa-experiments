const bufs = (v, s = new Set()) => {
  if (ArrayBuffer.isView(v)) s.add(v.buffer);
  else if (v && typeof v === 'object') for (const k in v) bufs(v[k], s);
  return s;
};
self.onmessage = async ({ data }) => {
  try {
    const { base, root, opts } = data;
    globalThis.__wmBase = base;
    const { zstdDecompress } = await import(base + 'fast/zstd.js');
    globalThis.__wmZstd = zstdDecompress;
    const { FAMILIES } = await import(root + 'fam/list.js');
    const { patch, generate } = await import(root + 'core/gen.js');
    let fams = [];
    for (const f of FAMILIES) {
      try {
        fams.push((await import(new URL('fam/' + f, root).href)).default);
      } catch (e) {
        self.postMessage({ warn: f + ': ' + e.message });
      }
    }
    if (opts.only) fams = fams.filter((f) => opts.only.includes(f.name));
    let j = data.mods ? { mods: data.mods } : null;
    if (!j) {
      const b64 = (await import(base + 'fast/bundle.js')).default;
      let bin;
      if (Uint8Array.fromBase64) bin = Uint8Array.fromBase64(b64);
      else {
        const s = atob(b64);
        bin = new Uint8Array(s.length);
        for (let i = 0; i < s.length; i++) bin[i] = s.charCodeAt(i);
      }
      j = JSON.parse(new TextDecoder().decode(zstdDecompress(bin)));
    }
    const urls = [],
      blobs = (globalThis.__wmBlobMap = {}),
      re = /\u0000M(\d+)\u0000/g;
    for (let i = 0; i < j.mods.length; i++) {
      const rel = j.mods[i][0],
        src = patch(rel, j.mods[i][1], fams);
      urls[i] = blobs[rel] = URL.createObjectURL(
        new Blob([src.replace(re, (_, k) => urls[+k])], { type: 'text/javascript' }),
      );
    }
    globalThis.__wmImp = (u, from) => {
      const h = u instanceof URL ? u.href : new URL(u, from || base).href;
      if (h.startsWith(base)) {
        const rel = '/' + h.slice(base.length).split('?')[0].split('#')[0];
        if (blobs[rel]) return import(blobs[rel]);
      }
      return import(h);
    };
    const out = await generate((rel) => import(blobs['/' + rel]), fams, opts);
    self.postMessage({ out }, [...bufs(out)]);
  } catch (e) {
    self.postMessage({ error: String((e && e.stack) || e) });
  }
};
