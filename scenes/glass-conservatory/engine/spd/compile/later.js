const MIN_TRIS = 60000;
const matKey = (m) =>
  (m.params ? Array.from(m.params).join() : '') + '|' + (m.params2 ? Array.from(m.params2).join() : '');

export function holdResolves(r) {
  const held = new Map();
  const settle = (final) => {
    for (const [P, h] of held) {
      const groups = [];
      for (const o of r.objects) {
        if (o.pl?.eng !== P || !o.engNeed || o.dynamic) continue;
        const m = o.material,
          k = matKey(m);
        let g = groups.find((g) => g.k === k && g.m.tex0 === m.tex0 && g.m.tex1 === m.tex1);
        if (!g) groups.push((g = { k, m, n: 0 }));
        g.n += (o.indexCount / 3) * o.instCount;
      }
      if (groups.some((g) => g.n >= MIN_TRIS)) {
        held.delete(P);
        h.go();
      } else if (final) {
        held.delete(P);
        h.drop();
      }
    }
  };
  return {
    settle,
    offer(self, make) {
      const d = self.device,
        own = Object.prototype.hasOwnProperty.call(d, 'createRenderPipelineAsync'),
        f = d.createRenderPipelineAsync;
      let h = null;
      d.createRenderPipelineAsync = (desc) => {
        if (desc.label !== 'eng-defer' || h) return f.call(d, desc);
        h = {};
        return new Promise((res, rej) => {
          h.go = () => f.call(d, desc).then(res, rej);
          h.drop = () => rej(new Error('not needed'));
        });
      };
      let pl;
      try {
        pl = make();
      } finally {
        if (own) d.createRenderPipelineAsync = f;
        else delete d.createRenderPipelineAsync;
      }
      if (h) {
        if (pl?.eng) held.set(pl.eng, h);
        else h.go();
      }
      return pl;
    },
  };
}
