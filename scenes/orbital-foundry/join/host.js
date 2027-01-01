// Adapter for the interior host. The controller reaches the interior only through this.
// openInterior(args) -> { ready: Promise<{ ctl, surface, win, gpuMB(), relay(fn) }>, close() }
// An optional host-alt.js may supply another adapter of the same shape.
import { pageSubmit } from './early.js';

export const ENTRY = new URL('../inside/scene.js', import.meta.url).href;

export function openInterior({ cfg, opts, make, report, hooks, ctx, owns, opened }) {
  let frame = document.createElement('iframe'),
    realm = null,
    closed = false,
    abort;
  const self = { win: null };
  const up = new Promise((res, rej) => {
    abort = rej;
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.title = 'interior';
    frame.style.cssText =
      'position:fixed;left:0;top:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;visibility:hidden';
    frame.onload = () => {
      let r = null;
      try {
        r = frame?.contentWindow?.joinRealm;
      } catch {}
      if (r) res(r);
      else rej(new Error('interior realm did not open'));
    };
    frame.onerror = () => rej(new Error('interior realm did not load'));
    frame.src = new URL('../inside/realm.html', import.meta.url).href;
    (document.body || document.documentElement).append(frame);
  });
  self.ready = (async () => {
    realm = await up;
    if (closed) throw new Error('disposed');
    self.win = realm.win;
    if (opened) await opened(self);
    if (closed) throw new Error('disposed');
    const { ctl, H, W } = await realm.open({
      cfg,
      opts,
      report,
      outerSubmit: pageSubmit,
      make,
      entry: ENTRY,
      hooks,
      outer: ctx,
      owns,
    });
    return {
      ctl,
      surface: H,
      win: realm.win,
      gpuMB: () => W.mb(),
      relay(fn) {
        W.relay = true;
        try {
          return fn();
        } finally {
          W.relay = false;
        }
      },
    };
  })();
  self.ready.catch(() => {});
  self.close = () => {
    if (closed) return;
    closed = true;
    abort(new Error('disposed'));
    try {
      realm?.close();
    } catch {}
    realm = null;
    self.win = null;
    frame.remove();
    frame = null;
  };
  return self;
}
