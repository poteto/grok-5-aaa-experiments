let known = null;
export const installed = (exts) => {
  known = new Set(exts.map((e) => e.name));
};
export const opt = (p) => {
  const m = /^\.\.\/(\w+)\//.exec(p);
  return m && known && !known.has(m[1]) ? Promise.resolve(null) : import(p).catch(() => null);
};
export const loading = (dev) => Object.hasOwn(dev, 'createRenderPipeline');

export async function guard(st, name, f) {
  try {
    return await f();
  } catch (e) {
    st.skip.push(name + ': ' + (e?.message || e));
  }
}

export function tap(o, k, make) {
  const own = Object.getOwnPropertyDescriptor(o, k),
    g = o[k],
    w = make(g);
  o[k] = w;
  if (o[k] !== w) throw new Error(k + ' cannot be wrapped');
  return () => {
    w.off = true;
    if (o[k] !== w) return;
    if (own) Object.defineProperty(o, k, own);
    else delete o[k];
  };
}

export async function unblock(ctx, K, st, undo) {
  const dev = ctx.renderer.device,
    C = await opt('../../engine/compile.js');
  if (!C?.deferLoad || !C.deferAsync || !loading(dev)) {
    st.skip.push('no deferred compiles');
    return;
  }
  const later = (p) => C.deferLoad(Promise.resolve(p).catch(() => {}));
  const D = GPUDevice.prototype;
  await guard(st, 'flesh', async () => {
    if (K.flesh && ctx.options.rival !== false) {
      const [M, F] = await Promise.all([opt('../rival/main.js'), opt('../rival/flesh.js')]),
        S = M?.state;
      const src = String(F?.makeSolver || '');
      if (
        S &&
        /await[^;]*createComputePipelineAsync/.test(src) &&
        /setPipeline/.test(src) &&
        !/getBindGroupLayout|instanceof/.test(src)
      ) {
        const re = /^rvFlesh/,
          fail = (e) => {
            if (!S.flesh) return;
            S.flesh = null;
            if (S.hero) S.hero.live = null;
            if (S.rival) S.rival.live = null;
            if (S.stats) S.stats.fleshErr = String(e?.stack || e);
            console.warn('[rival] flesh', e?.stack || e || '');
          };
        undo.push(
          tap(dev, 'createComputePipelineAsync', (g) => {
            const w = function (d) {
              if (!w.off && re.test(d?.label || '') && d.layout && d.layout !== 'auto' && S.flesh) {
                const s = C.deferAsync(dev, d, true, (e) => {
                  fail(e);
                  return D.createComputePipeline.call(dev, d);
                });
                if (s) {
                  st.flesh++;
                  return Promise.resolve(s);
                }
              }
              return g.call(dev, d);
            };
            return w;
          }),
        );
        const P = globalThis.GPUShaderModule?.prototype;
        if (P?.getCompilationInfo && /await[^;]*getCompilationInfo/.test(src))
          undo.push(
            tap(P, 'getCompilationInfo', (g) => {
              const w = function () {
                const pr = g.call(this);
                if (w.off || !loading(dev) || !re.test(this.label || '')) return pr;
                later(
                  pr.then((i) => {
                    const bad = i?.messages?.filter((x) => x.type === 'error') || [];
                    if (bad.length)
                      fail(
                        new Error(
                          'flesh shader: ' +
                            bad
                              .slice(0, 3)
                              .map((x) => x.lineNum + ' ' + x.message)
                              .join('; '),
                        ),
                      );
                  }),
                );
                return Promise.resolve({ messages: [] });
              };
              return w;
            }),
          );
      } else if (F) st.skip.push('flesh: solver has no known wait');
    }
  });
  await guard(st, 'gape', async () => {
    if (K.gape && ctx.options.gape !== false) {
      const X = await opt('../gape/ext.js'),
        G = X?.st,
        prep = G?.prepare;
      if (typeof prep === 'function' && Array.isArray(G.skins)) {
        const early =
          K.gapeEarly && !ctx.options.gape?.ownLight
            ? await guard(st, 'gape early', () => gapeEarly(ctx, dev, D, G, K, st, undo))
            : null;
        const shade = K.saliva ? (await opt('../gape/wgsl.js'))?.shadeWGSL : null;
        G.prepare = function (...a) {
          if (!loading(dev)) return prep.apply(this, a);
          let called = false,
            res,
            err = null;
          const run = () => {
            if (!called) {
              called = true;
              try {
                res = prep.apply(this, a);
              } catch (e) {
                err = [e];
              }
            }
            if (err) throw err[0];
            return res;
          };
          const around = (name, f, inner) => () => {
            try {
              return f(inner);
            } catch (e) {
              if (err) throw err[0];
              st.skip.push(name + ': ' + (e?.message || e));
              return inner();
            }
          };
          const go = K.saliva ? around('saliva', (r) => beside(dev, D, G, r, st, undo, shade), run) : run;
          const p = early ? around('gape early', early, go)() : go();
          later(p);
          st.gape = 1;
          return Promise.resolve();
        };
      } else if (G?.r || (X && !G)) st.skip.push('gape: prepare missing');
    }
  });
  await guard(st, 'twins', async () => {
    if (K.twins) {
      const H = globalThis.__roomTwinHooks,
        T = H?.on;
      if (
        T &&
        typeof T.pipe === 'function' &&
        typeof T.wants === 'function' &&
        typeof T.wait === 'function' &&
        H.pipes instanceof Map
      ) {
        let asked = null;
        for (const [k, c] of [
          ['createRenderPipelineAsync', 0],
          ['createComputePipelineAsync', 1],
        ])
          undo.push(
            tap(D, k, (g) => {
              const w = function (d) {
                if (w.off || this !== dev || !loading(dev)) return g.call(this, d);
                asked = [d, c];
                try {
                  return g.call(this, d);
                } finally {
                  asked = null;
                }
              };
              return w;
            }),
          );
        const wait = T.wait;
        let off = false;
        undo.push(() => {
          off = true;
        });
        T.wait = function (pr, ...more) {
          const r = wait.call(this, pr, ...more);
          if (asked && !off && loading(dev)) {
            const [d, c] = asked;
            asked = null;
            const key = {};
            try {
              T.pipe(key, d, c);
              st.twins++;
            } catch (e) {
              off = true;
              st.skip.push('twins: ' + (e?.message || e));
            } finally {
              H.pipes.delete(key);
            }
          }
          return r;
        };
      } else if (T || (H?.make && ctx.world.room?.idle?.on)) st.skip.push('twins: hooks changed');
    }
  });
}

const sigOf = (d) => {
  try {
    return JSON.stringify({
      ...d,
      layout: 0,
      vertex: { ...d.vertex, module: 0 },
      fragment: { ...d.fragment, module: 0 },
    });
  } catch {
    return String(Math.random());
  }
};
const strings = (S) => S.B.nSolid < S.B.mouthI?.length;
function beside(dev, D, G, run, st, undo, shade) {
  if (typeof dev.createShaderModule !== 'function') return run();
  const open = G.skins.filter((S) => S.shade === undefined && S.B && S.l3),
    wet = open.filter(strings);
  if (!wet.length) return run();
  let only = null;
  if (wet.length < open.length && typeof shade === 'function' && G.code)
    try {
      only = new Set();
      for (const S of wet) {
        only.add(G.code + shade(S.B, G.code));
        only.add(G.code + shade(S.B, ''));
      }
    } catch {
      only = null;
    }
  const mods = new Map(),
    held = [];
  const mk = dev.createShaderModule,
    ask = D.createRenderPipelineAsync;
  let inside = true;
  const offM = tap(dev, 'createShaderModule', (g) => {
    const w = function (d) {
      if (w.off || typeof d?.code !== 'string') return g.call(dev, d);
      if (!inside) {
        const h = held.find((h) => !h.m && h.code === d.code && h.label === d.label);
        if (h) {
          h.m = 1;
          return h.mod;
        }
        return g.call(dev, d);
      }
      const m = g.call(dev, d);
      mods.set(m, d);
      return m;
    };
    return w;
  });
  const offP = tap(D, 'createRenderPipelineAsync', (g) => {
    const w = function (d) {
      if (w.off || this !== dev) return g.call(this, d);
      if (!inside) {
        const h = held.find((h) => h.mod === d?.fragment?.module);
        if (h) {
          held.splice(held.indexOf(h), 1);
          if (!held.length) {
            offM();
            offP();
          }
          if (d.layout === h.layout && sigOf(d) === h.sig) return h.pr;
          st.saliva--;
          st.skip.push('saliva: descriptor changed');
        }
        return g.call(this, d);
      }
      const pr = g.call(this, d),
        s = mods.get(d?.fragment?.module);
      if (
        s &&
        (!only || only.has(s.code)) &&
        d.label === 'gapeShade' &&
        d.fragment.entryPoint === 'gapeFs' &&
        d.vertex?.module === d.fragment.module &&
        /\bfn\s+gapeSalivaFs\b/.test(s.code)
      ) {
        try {
          const mod = mk.call(dev, { ...s });
          const e = {
              ...d,
              label: 'gapeSaliva',
              vertex: { ...d.vertex, module: mod },
              fragment: { ...d.fragment, module: mod, entryPoint: 'gapeSalivaFs' },
            },
            sig = sigOf(e);
          const q = ask.call(dev, e);
          q.catch(() => {});
          held.push({ code: s.code, label: s.label, mod, pr: q, m: 0, layout: d.layout, sig });
          st.saliva++;
        } catch {}
      }
      return pr;
    };
    return w;
  });
  undo.push(offM, offP);
  let p;
  try {
    p = run();
  } finally {
    inside = false;
  }
  Promise.resolve(p)
    .catch(() => {})
    .then(() => {
      offM();
      offP();
      if (held.length) {
        st.saliva -= held.length;
        (st.note ||= []).push('saliva: an early pipeline was not needed');
        held.length = 0;
      }
    });
  return p;
}

async function gapeEarly(ctx, dev, D, G, K, st, undo) {
  const r = ctx.renderer,
    B = globalThis.__sploadBase;
  const [{ shadeWGSL } = {}, { between }] = await Promise.all([
    opt('../gape/wgsl.js').then((m) => m || {}),
    import('./ahead.js'),
  ]);
  if (!B?.raw || typeof shadeWGSL !== 'function' || typeof r.pipelineLayout !== 'function') {
    st.skip.push('gape early: unknown shape');
    return null;
  }
  const made = [],
    text = new WeakMap(),
    lays = new WeakMap();
  const sig = sigOf;
  const see = (m, d) => {
    if (m && typeof d?.code === 'string') text.set(m, d.code);
  };
  const start = () => {
    if (!G.code || !loading(dev)) return;
    const codeOf = (S) => {
      const own = shadeWGSL(S.B, G.code),
        plain = shadeWGSL(S.B, '');
      return G.code + (own !== plain ? own : plain);
    };
    const open = G.skins.filter((S) => S.shade === undefined && S.B && S.l2 && S.l3 && S.n3 === 3);
    for (const S of open)
      try {
        const code = codeOf(S);
        const key = [r.frameLayout, S.l2, S.l3];
        if (made.some((e) => e.src === code)) continue;
        const wet = strings(S) || open.some((o) => o !== S && strings(o) && codeOf(o) === code);
        const layout = r.pipelineLayout([S.l2, S.l3]);
        for (const [label, entryPoint] of [
          ['gapeShade', 'gapeFs'],
          ['gapeSaliva', 'gapeSalivaFs'],
        ]) {
          if (entryPoint === 'gapeFs' && !/\bfn\s+gapeFs\b/.test(code)) break;
          if (entryPoint !== 'gapeFs' && !(K.saliva && wet && /\bfn\s+gapeSalivaFs\b/.test(code))) continue;
          B.see = see;
          let module;
          try {
            module = dev.createShaderModule({ code, label: G.label });
          } finally {
            B.see = null;
          }
          const fin = text.get(module);
          if (!fin) {
            st.skip.push('gape early: final shader text not seen');
            st.gapeEarly = made.length;
            return;
          }
          const d = {
            label,
            layout,
            vertex: { module, entryPoint: 'gapeVs' },
            fragment: { module, entryPoint, targets: [{ format: 'rgba16float' }, { format: 'rgba16float' }] },
            depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
            multisample: { count: 4 },
          };
          const pr = D.createRenderPipelineAsync.call(dev, d);
          pr.catch(() => {});
          made.push({ src: code, fin, key, sig: sig(d), pr });
        }
      } catch (e) {
        st.skip.push('gape early: ' + (e?.message || e));
      }
    st.gapeEarly = made.length;
  };
  if (!(await between([{ name: 'sploadGape', before: 'physics', create: start }], 'sploadGape'))) {
    st.skip.push('gape early: no place between modules');
    return null;
  }
  return (go) => {
    if (!made.length) return go();
    const offL = tap(
      r,
      'pipelineLayout',
      (g) =>
        function (L, sh, ...more) {
          const l = g.call(this, L, sh, ...more);
          if (l && !sh && !more.length && Array.isArray(L)) lays.set(l, [this.frameLayout, ...L]);
          return l;
        },
    );
    const offP = tap(D, 'createRenderPipelineAsync', (g) => {
      const w = function (d) {
        if (!w.off && this === dev && made.length && d?.fragment && d.vertex?.module === d.fragment.module) {
          const fin = text.get(d.fragment.module),
            key = lays.get(d.layout);
          if (fin && key) {
            const s = sig(d),
              i = made.findIndex(
                (e) =>
                  e.fin === fin && e.sig === s && e.key.length === key.length && e.key.every((k, j) => k === key[j]),
              );
            if (i >= 0) {
              const e = made.splice(i, 1)[0];
              if (!made.length) end();
              return e.pr;
            }
          }
        }
        return g.call(this, d);
      };
      return w;
    });
    const end = () => {
      offL();
      offP();
      if (B.see === see) B.see = null;
      if (made.length) {
        st.gapeEarly -= made.length;
        st.skip.push('gape early: ' + made.length + ' unused, shader or descriptor changed');
        made.length = 0;
      }
    };
    undo.push(end);
    B.see = see;
    let p;
    try {
      p = go();
    } finally {
      offL();
    }
    Promise.resolve(p)
      .catch(() => {})
      .then(end);
    return p;
  };
}
