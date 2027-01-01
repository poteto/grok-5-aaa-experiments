export function compose(list) {
  const has = (k) => list.filter((m) => m[k]),
    o = {};
  if (has('genAhead').length) o.genReads = (name) => has('genAhead').some((m) => m.genReads(name));
  if (has('genAhead').length)
    o.genAhead = (name, parts) => {
      for (const m of has('genAhead'))
        try {
          if (m.genReads(name)) m.genAhead(parts);
        } catch {}
    };
  if (has('ahead').length)
    o.ahead = (e) => {
      for (const m of has('ahead'))
        try {
          m.ahead(e);
        } catch {}
    };
  if (has('env').length)
    o.env = async (e, r) => {
      for (const m of has('env')) await m.env(e, r);
    };
  if (has('materials').length)
    o.materials = async (M, e) => {
      for (const m of has('materials')) await m.materials(M, e);
    };
  if (has('prepare').length)
    o.prepare = async (p, c) => {
      for (const m of has('prepare')) {
        if (globalThis.fastBreathe) await globalThis.fastBreathe();
        p = (await m.prepare(p, c)) || p;
      }
      return p;
    };
  if (has('object').length) {
    const L = has('object');
    o.object = (p, x, e) => {
      for (const m of L) {
        x = m.object(p, x, e);
        if (!x) break;
      }
      return x;
    };
  }
  if (has('setup').length)
    o.setup = async (c) => {
      for (const m of has('setup')) await m.setup(c);
    };
  if (has('build').length)
    o.build = async (c) => {
      const out = [];
      for (const m of has('build')) {
        const b = await m.build(c);
        if (b) out.push(b);
      }
      const r = { objects: out.flatMap((b) => b.objects || []) };
      if (out.some((b) => b.update)) r.update = (...x) => out.forEach((b) => b.update?.(...x));
      if (out.some((b) => b.finalize)) {
        r.finalize = async (...x) => {
          for (const b of out) await b.finalize?.(...x);
        };
        if (out.every((b) => !b.finalize || b.noMaterialDraw)) r.noMaterialDraw = true;
      }
      if (out.some((b) => b.dispose)) r.dispose = () => out.forEach((b) => b.dispose?.());
      return r;
    };
  if (has('afterLoad').length)
    o.afterLoad = async (e, r) => {
      for (const m of has('afterLoad')) await m.afterLoad(e, r);
    };
  return o;
}
