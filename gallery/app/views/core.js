import { describe, sorted } from './modes.js';

const SCENES = new Set([
  'caldera-wyrm',
  'fox-first-light',
  'glass-conservatory',
  'iron-horse-pass',
  'manta-reef',
  'neon-night-market',
  'orbital-foundry',
  'storm-lighthouse',
  'vaderskar',
]);
const INDIRECT = { label: 'Indirect light', about: 'Light from the sky and light bounced off other surfaces' };
const TRIM = {
  'caldera-wyrm': { drop: ['overdraw'] },
  'glass-conservatory': { drop: ['clay', 'overdraw'], set: { bounce: INDIRECT } },
  'iron-horse-pass': { drop: ['overdraw'] },
  'manta-reef': { drop: ['clay', 'overdraw'] },
  'orbital-foundry': {
    drop: ['clay', 'overdraw'],
    set: {
      bounce: { label: 'Indirect light', about: 'Only the indirect light that reaches each surface' },
      lod: { label: 'Triangle size', about: 'How finely each surface is built, by the size of its triangles' },
    },
  },
  vaderskar: { drop: ['overdraw'], set: { bounce: INDIRECT } },
};

export async function open(host) {
  const keep = host.keep;
  const gpu = keep.canvases.length > 0;
  if (!gpu) {
    if (!keep.gl) return null;
    const gl = await import('./gl.js');
    return gl.open(host);
  }
  let adapter = {},
    missed = null;
  const slug = host.slug || (/\/scenes\/([a-z0-9-]+)\//.exec(location.pathname) || [])[1];
  if (SCENES.has(slug)) {
    try {
      adapter = (await import(`./scenes/${slug}.js`)).default || {};
    } catch (e) {
      missed = e;
      adapter = {};
    }
  }
  const { createBackend } = await import('./gpu.js');
  const be = await createBackend(host, adapter);
  if (!be) return null;
  if (missed) be.log('adapter: ' + (missed.message || missed));
  trim(be.modes(), TRIM[slug]);
  return control(host, be, adapter);
}

export function trim(list, t) {
  if (!t) return list;
  if (list.filter((m) => !m.generic && (!m.base || m.base === 'normal')).length >= 3)
    for (let i = list.length - 1; i >= 0; i--) if ((t.drop || []).includes(list[i].id)) list.splice(i, 1);
  for (const m of list) if (t.set && t.set[m.id]) Object.assign(m, t.set[m.id]);
  return list;
}

export function control(host, be, adapter) {
  const subs = new Set();
  let mode = 'normal',
    want = 'normal',
    chain = Promise.resolve(),
    dead = false,
    shownKey = '';
  const emit = () => {
    for (const f of subs)
      try {
        f();
      } catch {}
  };
  const usable = () =>
    be.modes().filter((m) => {
      if (m.dead) return false;
      if (m.when)
        try {
          if (!m.when(be.ctx)) return false;
        } catch {
          return false;
        }
      return true;
    });
  const keyOf = (l) => l.map((m) => m.id).join() + '|' + (api.note || '');
  const changed = () => {
    const k = keyOf(usable());
    if (k !== shownKey) {
      shownKey = k;
      emit();
    }
  };

  let quit = false;

  async function go(id) {
    if (dead) return false;
    if (id === mode) return true;
    quit = false;
    await host.idle();
    if (quit) return false;
    if (mode !== 'normal') {
      await be.leave();
      mode = 'normal';
    }
    let ok = true;
    if (id !== 'normal') {
      const m = be.modes().find((x) => x.id === id && !x.dead);
      ok = false;
      if (m) {
        try {
          ok = await be.enter(m);
        } catch (e) {
          be.log(e);
          ok = false;
        }
        if (quit) {
          try {
            await be.leave();
          } catch {}
          ok = false;
        } else if (ok) mode = id;
        else {
          m.dead = true;
          try {
            await be.leave();
          } catch {}
        }
      }
    }
    host.refresh();
    shownKey = keyOf(usable());
    emit();
    return ok;
  }
  be.fail = (e) => {
    be.log(e);
    const m = be.modes().find((x) => x.id === mode);
    if (m) m.dead = true;
    api.set('normal');
  };
  let tick = 0;
  const api = {
    list() {
      const l = usable();
      shownKey = keyOf(l);
      return sorted(l).map((m) => describe(m, be.ctx));
    },
    get mode() {
      return mode;
    },
    get active() {
      return mode !== 'normal';
    },
    get note() {
      try {
        return (typeof adapter.note === 'function' ? adapter.note(be.ctx) : adapter.note) || '';
      } catch {
        return '';
      }
    },
    loading() {
      try {
        return (adapter.loading && adapter.loading.text(be.ctx)) || '';
      } catch {
        return '';
      }
    },
    usual: (adapter.loading && adapter.loading.usual) || 0,
    cancel(id) {
      quit = true;
      return api.set(id);
    },
    set(id) {
      want = id || 'normal';
      const w = want;
      const r = chain.then(() => (w === want ? go(w) : false));
      chain = r.catch(() => {});
      return r.catch(() => false);
    },
    onChange(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    frame(render, t, cam) {
      const r = be.frame(render, t, cam);
      if (++tick % 20 === 0 || be.dirty) {
        be.dirty = false;
        changed();
      }
      return r;
    },
    canvas() {
      return null;
    },
    dispose() {
      dead = true;
      subs.clear();
      try {
        be.dispose();
      } catch {}
    },
    backend: be,
  };
  return api;
}
