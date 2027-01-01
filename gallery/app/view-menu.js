import { h, clamp, byKeyboard } from './util.js';
import { icon } from './icons.js';
import { holdMenu, closeMenu, toast } from './ui.js';
import { linkMode } from './route.js';

const NORMAL = { id: 'normal', label: 'Normal', about: 'The finished scene, as it was made' };
const NAME = 'View mode';
const NONE = 'No other views for this scene';
const GAP = 8;
const SLOW_MS = 400,
  FREE_MS = 60000;

const CSS = `
.viewer .tb-group .vm-btn { gap: 6px; padding: 0 8px 0 9px; font: 500 13px/1 var(--sans); letter-spacing: 0; min-width: 0; }
@starting-style { .viewer .tb-group .vm-btn { opacity: 0; } }
.vm-ic { flex: none; display: grid; place-items: center; width: 18px; height: 18px; }
.vm-ic > * { grid-area: 1 / 1; }
.vm-name { min-width: 0; max-width: 150px; overflow: hidden; text-overflow: ellipsis; line-height: 1.3; }
.vm-chev { flex: none; opacity: 0.55; margin-left: -2px; }
.viewer .tb-group .vm-btn[data-on] { color: var(--accent); background: var(--accent-soft); }
.viewer .tb-group .vm-btn[data-on][aria-expanded="true"] { background: rgba(243, 189, 107, 0.2); }
@media (hover: hover) and (pointer: fine) { .viewer .tb-group .vm-btn[data-on]:hover { color: var(--accent); background: rgba(243, 189, 107, 0.18); } }
.vm-spin { flex: none; width: 13px; height: 13px; border-radius: 50%; border: 1.5px solid rgba(255, 255, 255, 0.2); border-top-color: currentColor; animation: spin 0.7s linear infinite; }
.vm-btn .vm-spin { display: none; }
.vm-btn[data-busy] .vm-spin { display: block; }
.vm-btn[data-busy] .vm-ic .ic { visibility: hidden; }
.vm-btn[data-busy] .vm-spin { width: 14px; height: 14px; border-width: 2px; }
.vm-status {
  position: absolute; left: 50%; top: 50%; z-index: 7; transform: translate(-50%, -50%);
  display: flex; align-items: center; gap: 10px; height: 38px; padding: 0 16px 0 12px; border-radius: 999px;
  font-size: 13px; font-weight: 500; color: var(--text); background: rgba(22, 22, 25, 0.84);
  box-shadow: inset 0 0 0 1px var(--glass-line); width: max-content; max-width: calc(100% - 24px); white-space: nowrap;
  pointer-events: none; transition: opacity 200ms ease;
}
.vm-status .vm-spin { width: 16px; height: 16px; border-width: 2px; }
.vm-said { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.vm-said > span { display: block; overflow: hidden; text-overflow: ellipsis; }
.vm-more { font-size: 12px; font-weight: 400; color: var(--text-2); font-variant-numeric: tabular-nums; }
.vm-status[data-long] { gap: 12px; height: auto; min-height: 52px; padding: 9px 10px 9px 16px; border-radius: 26px; line-height: 1.4; pointer-events: auto; user-select: none; -webkit-user-select: none; }
.vm-status[data-back] { padding-right: 20px; pointer-events: none; }
.vm-status[data-long] .vm-said { min-width: min(220px, 50vw); }
.vm-cancel { --h: 32px; --br: 999px; flex: none; position: relative; padding: 0 14px; border-radius: 999px; font-size: 13px; color: var(--text); background: rgba(255, 255, 255, 0.1); }
@media (hover: hover) and (pointer: fine) { .vm-cancel:hover { background: rgba(255, 255, 255, 0.17); } }
@media (pointer: coarse) { .vm-cancel { --h: 36px; } .vm-cancel::before { content: ""; position: absolute; inset: -6px; } }
@starting-style { .vm-status { opacity: 0; } }
.stage-wrap[data-frame="16:9"] .vm-status { top: calc(50% - var(--frame-shift, 0px)); }
.viewer[data-waiting] .vm-status:not([data-long]) { visibility: hidden; }
.viewer[data-waiting]:not([data-loading]) .stage-wrap:has(> .vm-status[data-long]:not([hidden])) .stage-loading { visibility: hidden; }
.stage-wrap:has(> .vm-status[data-long]:not([hidden])) .stage-hint { opacity: 0; }

.menu.vm-menu { width: 340px; max-width: calc(100vw - 16px - 2 * var(--safe-x)); display: flex; flex-direction: column; overflow: hidden; }
.vm-menu:focus { outline: none; }
.vm-head { flex: none; }
.vm-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: rgba(255, 255, 255, 0.15) transparent; touch-action: pan-y; }
.vm-list:focus { outline: none; }
.vm-list .menu-check { display: grid; place-items: center; }
.vm-list .menu-hint { white-space: normal; text-wrap: pretty; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.vm-list .menu-item[aria-checked="true"] .menu-title { font-weight: 500; }
.vm-line { display: flex; align-items: center; gap: 8px; min-width: 0; }
.vm-free { flex: none; margin-left: auto; display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; color: var(--text-3); white-space: nowrap; }
.vm-list .menu-item:focus-visible, [data-keys] .vm-list .menu-item:focus { outline: none; background: rgba(255, 255, 255, 0.1); }
.vm-wait { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 10px 0 8px; font-size: 13px; color: var(--text-2); }
.vm-note { flex: none; margin-top: 5px; padding: 9px 10px 6px; border-top: 1px solid var(--line); font-size: 12px; line-height: 1.45; color: var(--text-2); text-wrap: pretty; }
.fs-panel[data-aside] { visibility: hidden; }

.vm-legend {
  position: absolute; left: calc(16px + var(--safe-x)); bottom: calc(var(--dock-h) + 28px + var(--safe-b)); z-index: 6;
  display: flex; flex-wrap: wrap; align-items: center; gap: 5px 12px;
  width: max-content; max-width: min(360px, calc(100% - 32px)); min-height: 30px; padding: 6px 12px; border-radius: 15px;
  font-size: 12px; line-height: 1.35; color: rgba(242, 239, 233, 0.82);
  background: rgba(14, 14, 16, 0.72); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1);
  pointer-events: none; user-select: none; -webkit-user-select: none;
  transition: opacity 200ms ease;
}
@starting-style { .vm-legend { opacity: 0; } }
.vm-legend[data-aside], .stage-wrap[data-picking] .vm-legend { opacity: 0; }
.vm-legend-name { display: none; font-weight: 500; color: var(--accent); }
.vm-legend[data-bare] { display: none; }
.vm-ramp { display: flex; align-items: center; gap: 8px; white-space: nowrap; }
.vm-bar { flex: none; width: 96px; height: 6px; border-radius: 3px; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12); }
.vm-key { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.vm-key::before { content: ""; flex: none; width: 9px; height: 9px; border-radius: 3px; background: var(--c); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.16); }
.viewer[data-hide-ui] .vm-legend { opacity: 0; }
[data-keys] .vm-legend { transition: none; }
.stage-wrap[data-legend] .stage-hint { bottom: calc(var(--dock-h) + var(--vm-lift, 0px) + 36px + var(--safe-b)); }

@media (min-width: 861px) {
  .stage-wrap[data-frame="16:9"] .vm-legend { left: calc(50% - var(--fw) / 2 + 16px); bottom: calc(100cqh - var(--frame-top) - var(--fw) * 9 / 16 + 16px); }
  .stage-wrap[data-frame="16:9"][data-legend] .stage-hint { bottom: calc(100cqh - var(--frame-top) - var(--fw) * 9 / 16 + 20px + var(--vm-lift, 0px)); }
}
@media (max-width: 860px) and (max-height: 599px) {
  .vm-legend { left: calc(10px + var(--safe-x)); bottom: calc(var(--dock-h) + 6px + var(--safe-b)); max-width: min(360px, calc(100% - 20px)); }
  .stage-wrap[data-legend] .stage-hint { bottom: calc(var(--dock-h) + 14px + var(--vm-lift, 0px) + var(--safe-b)); }
}
@media (max-width: 860px) and (min-height: 600px) {
  .vm-legend { right: 0; left: 0; margin: 0 auto; justify-content: center; }
  .viewer .stage-wrap[data-legend] .stage-hint { bottom: calc(var(--dock-h) + var(--vm-lift, 0px) + 36px + var(--safe-b)); }
  .viewer:not([data-room]) .stage-wrap[data-legend]:has(.reset-view:not([hidden])) .vm-legend { bottom: calc(var(--dock-h) + 72px + var(--safe-b)); }
  .viewer:not([data-room]) .stage-wrap[data-legend]:has(.reset-view:not([hidden])) .stage-hint { bottom: calc(var(--dock-h) + var(--vm-lift, 0px) + 80px + var(--safe-b)); }
  .viewer[data-room] .stage-wrap[data-frame="16:9"] .vm-legend { bottom: auto; top: calc(var(--frame-top) + var(--fw) * 9 / 16 + 14px); background: rgba(255, 255, 255, 0.05); }
  .viewer[data-room] .stage-wrap[data-frame="16:9"][data-legend] .stage-hint { bottom: calc(var(--dock-h) + 36px + var(--safe-b)); }
}
@media (max-height: 520px) and (min-width: 600px) {
  .menu.vm-menu { width: 540px; }
  .vm-list { display: grid; grid-template-columns: 1fr 1fr; column-gap: 2px; align-content: start; }
  .vm-list .menu-item { padding-top: 5px; padding-bottom: 5px; }
  .vm-head { padding-top: 5px; padding-bottom: 2px; }
  .vm-line { flex-wrap: wrap; row-gap: 0; }
  .vm-free { margin-left: 0; }
}
@media (max-width: 560px) {
  .menu.vm-menu { width: calc(100vw - 16px - 2 * var(--safe-x)); }
  .viewer .tb-group .vm-btn { width: var(--h); padding: 0; }
  .vm-name, .vm-chev { display: none; }
  .vm-legend[data-bare] { display: flex; }
  .vm-legend-name { display: inline; }
  .vm-legend:not([data-bare]) .vm-legend-name { flex-basis: 100%; text-align: center; }
}
@media (pointer: coarse) { .vm-list .menu-item { min-height: 48px; } .vm-list .menu-hint { font-size: 12.5px; } }
@media (prefers-reduced-motion: reduce) { .vm-spin { border-top-color: rgba(255, 255, 255, 0.7); animation: breathe 1.4s ease-in-out infinite alternate !important; } }
@media (prefers-reduced-transparency: reduce) { .viewer :is(.vm-legend, .vm-status) { background: #161619; } }
`;

const text = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const safe = (fn, or) => {
  try {
    const v = fn();
    return v === undefined ? or : v;
  } catch {
    return or;
  }
};
const color = (c) => {
  const s = typeof c === 'string' ? c.trim() : '';
  return /^#[0-9a-f]{3,8}$|^[a-z]+$|^(rgb|hsl|oklch|oklab)a?\([\d\s.,%/+-]+\)$/i.test(s) &&
    window.CSS.supports('color', s)
    ? s
    : '';
};
const waitOf = (m) => {
  const w = safe(() => (typeof m.wait === 'function' ? m.wait() : m.wait), '');
  return typeof w === 'string' ? w.trim() : '';
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

function legendOf(l) {
  if (!l || typeof l !== 'object') return null;
  if (Array.isArray(l.stops)) {
    const stops = Array.from(l.stops, color).filter(Boolean);
    if (stops.length)
      return { stops: stops.length > 1 ? stops : [stops[0], stops[0]], from: text(l.from), to: text(l.to) };
  }
  if (Array.isArray(l.items)) {
    const items = Array.from(l.items, (it) => (Array.isArray(it) ? [color(it[0]), text(it[1])] : ['', ''])).filter(
      ([c, t]) => c && t,
    );
    if (items.length) return { items };
  }
  return null;
}

function modesOf(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set([NORMAL.id]),
    out = [];
  for (const m of list) {
    const id = m && typeof m.id === 'string' ? m.id : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      label: text(m.label) || id,
      about: text(m.about),
      legend: legendOf(m.legend),
      needsFree: m.needsFree === true,
      wait: waitOf(m),
    });
  }
  return out;
}

export class ViewMenu {
  constructor(stage, { stats = null, wrap, onAvailable, onMode } = {}) {
    this.onMode = onMode || (() => {});
    this.asked = '';
    this.link = '';
    this.stage = stage;
    this.stats = stats;
    this.wrap = wrap;
    this.onAvailable = onAvailable || (() => {});
    if (!document.getElementById('vm-style')) document.head.append(h('style', { id: 'vm-style' }, CSS));

    this.name = h('span', { class: 'vm-name' });
    this.btn = h(
      'button',
      {
        class: 'btn btn-ghost vm-btn',
        type: 'button',
        hidden: true,
        id: 'vm-btn',
        'aria-haspopup': 'menu',
        'aria-expanded': 'false',
        'data-tip': NAME,
        'data-key': 'M',
        'data-tip-side': 'bottom',
      },
      h('span', { class: 'vm-ic', html: icon('layers', 18) + '<span class="vm-spin"></span>' }),
      this.name,
      h('span', { class: 'vm-chev', html: icon('chevronDown', 14) }),
    );
    this.legend = h('div', { class: 'vm-legend', role: 'group', hidden: true });
    this.said = h('span', { role: 'status' });
    this.more = h('span', { class: 'vm-more', hidden: true });
    this.stop = h(
      'button',
      { class: 'btn vm-cancel', type: 'button', 'data-tip': 'Stop loading this view', 'data-key': 'Esc' },
      'Cancel',
    );
    this.status = h(
      'div',
      { class: 'vm-status', hidden: true },
      h('span', { class: 'vm-spin' }),
      h('span', { class: 'vm-said' }, this.said, this.more),
    );
    wrap.append(this.legend, this.status);
    this.engine = null;
    this.el = null;
    this.forget();
    this.bind();
  }

  bind() {
    const b = this.btn;
    b.addEventListener('pointerdown', (e) => {
      if (e.button === 0) this.load();
    });
    b.addEventListener('click', () => (this.el ? this.close(false) : this.open()));
    b.addEventListener('keydown', (e) => {
      if (this.el || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      e.preventDefault();
      e.stopPropagation();
      this.open(e.key === 'ArrowUp' ? 'last' : 'cur');
    });
    this.stop.addEventListener('click', () => this.cancel());
    addEventListener(
      'keydown',
      (e) => {
        if (this.el) this.onKey(e);
      },
      true,
    );
    addEventListener('resize', () => {
      if (this.el) this.place();
      this.settle();
    });
    this.watch = new MutationObserver(() => this.settle());
    const root = this.wrap.parentElement;
    if (root) this.watch.observe(root, { attributes: true, attributeFilter: ['data-panel', 'data-free', 'data-room'] });
    this.sizer = new ResizeObserver(() => this.settle());
    this.sizer.observe(this.wrap);
    this.sizer.observe(this.legend);
    if (this.stats) this.sizer.observe(this.stats.panel);
  }

  forget() {
    clearTimeout(this.busyT);
    clearTimeout(this.slowT);
    clearTimeout(this.camT);
    clearInterval(this.tickT);
    this.trip = null;
    this.tickT = 0;
    this.back = false;
    this.was = null;
    if (this.off) safe(this.off);
    this.gen = (this.gen || 0) + 1;
    this.api = null;
    this.frame = null;
    this.ctl = null;
    this.off = null;
    this.loading = null;
    this.known = false;
    this.modes = [];
    this.mode = NORMAL.id;
    this.note = '';
    this.last = null;
    this.want = null;
    this.going = null;
    this.busy = false;
    this.sig = '';
    this.btn.removeAttribute('data-busy');
    this.btn.removeAttribute('aria-busy');
    this.status.hidden = true;
  }

  sync(fresh) {
    const e = this.stage.engine;
    const live =
      !!e &&
      e.ready &&
      !e.failed &&
      !e.filmed &&
      !e.disposed &&
      !!e.api &&
      typeof e.api.views === 'function' &&
      !!(e.frame && e.frame.__views);
    if (live && !fresh && e === this.engine && e.api === this.api && e.frame === this.frame) return;
    if (!live && !this.engine) {
      this.tell();
      return;
    }
    this.close(false);
    this.forget();
    this.engine = live ? e : null;
    if (live) {
      this.api = e.api;
      this.frame = e.frame;
    }
    this.paint();
    if (live && this.asked) this.apply();
  }
  ask(mode) {
    this.asked = this.link = linkMode(mode);
    this.sync();
    this.tell();
  }
  follow(mode) {
    const id = linkMode(mode);
    this.link = id;
    if (!this.engine) {
      this.asked = id;
      this.tell();
      return;
    }
    if (id) {
      this.asked = id;
      this.apply();
      return;
    }
    this.asked = '';
    if (this.ctl) this.choose(NORMAL.id);
    this.tell();
  }

  async apply() {
    const g = this.gen,
      e = this.engine;
    for (let i = 0; i < 100 && g === this.gen && !e.lastDraw; i++) await pause(20);
    if (g !== this.gen || !this.asked) return;
    await this.load();
    if (g !== this.gen || !this.asked) return;
    const id = this.asked;
    this.asked = '';
    this.read();
    const m = this.modes.find((x) => x.id === id);
    this.choose(m ? m.id : NORMAL.id);
    this.tell();
  }

  tell() {
    const e = this.stage.engine;
    if (!e) return;
    if (!this.engine && (e.filmed || (e.ready && !e.failed))) this.asked = '';
    let id = this.asked;
    if (!id && this.engine) id = linkMode(this.want || this.mode);
    if (!id && !this.engine && e.failed) id = this.link;
    if (id === this.link) return;
    this.link = id;
    this.onMode(id);
  }

  changed(what) {
    if (what === 'retry') {
      this.sync(true);
      return;
    }
    if (what === 'film' || what === 'error' || what === 'ready') this.sync();
    if (what === 'camera' && this.ctl) {
      clearTimeout(this.camT);
      const g = this.gen;
      const m = this.find(this.want || this.mode);
      if (this.trip && !this.freeing && this.stage.camMode !== 'free') {
        if (!this.trip.over) this.giveUp(this.trip.was);
      } else if (m && m.needsFree && !this.freeing && this.stage.camMode !== 'free') this.choose(NORMAL.id);
      else if (this.el) this.fill();
      this.camT = setTimeout(() => {
        if (g === this.gen && !this.busy) this.read();
      }, 700);
    }
  }

  get available() {
    return !!this.engine && (!this.known || this.modes.length > 0 || !!this.note || this.mode !== NORMAL.id);
  }
  get entries() {
    return [NORMAL, ...this.modes];
  }
  find(id) {
    return id === NORMAL.id
      ? NORMAL
      : this.modes.find((m) => m.id === id) || (this.last && this.last.id === id ? this.last : null);
  }

  load() {
    this.sync();
    if (!this.engine) return Promise.resolve(null);
    if (this.loading) return this.loading;
    const g = this.gen,
      api = this.api,
      slug = this.engine.scene.slug;
    this.loading = (async () => {
      let c = null;
      try {
        c = await api.views(slug);
      } catch {
        c = null;
      }
      if (g !== this.gen) return null;
      this.ctl = c && typeof c.list === 'function' && typeof c.set === 'function' ? c : null;
      this.known = true;
      if (this.ctl && typeof c.onChange === 'function') {
        const off = safe(
          () =>
            c.onChange(() => {
              if (g === this.gen) this.read();
            }),
          null,
        );
        if (typeof off === 'function') this.off = off;
      }
      this.read();
      return this.ctl;
    })();
    return this.loading;
  }

  read() {
    const c = this.ctl,
      was = this.mode;
    this.modes = c ? safe(() => modesOf(c.list()), []) : [];
    this.mode = (c && text(safe(() => c.mode, ''))) || NORMAL.id;
    this.note = c ? text(safe(() => (typeof c.note === 'function' ? c.note() : c.note), '')) : '';
    const now = this.modes.find((m) => m.id === this.mode);
    if (now) this.last = now;
    if (this.mode !== was) this.redraw();
    if (!this.available && this.el) {
      const kb = this.el.contains(document.activeElement) && byKeyboard();
      this.close(false);
      toast(NONE);
      if (kb) this.btn.parentElement?.querySelector('.btn-options')?.focus({ preventScroll: true });
    }
    this.paint();
  }

  redraw() {
    const e = this.engine;
    if (!e || e !== this.stage.engine) return;
    e.lastDraw = null;
    this.stage.dirty = true;
  }

  async choose(id, told) {
    this.sync();
    if (!this.ctl) return false;
    this.asked = '';
    const T = this.trip,
      to = this.find(id);
    if (T && !T.over) {
      this.told = told;
      if (to && to.needsFree) {
        this.want = id;
        T.to = to;
        this.paint();
        return true;
      }
      this.giveUp(id);
      return true;
    }
    this.want = id;
    this.told = told;
    if (this.busy) {
      this.paint();
      return true;
    }
    if (id === this.mode) {
      this.want = null;
      return true;
    }
    const g = this.gen;
    this.busy = true;
    this.paint();
    let ok = true;
    while (this.want !== null && this.want !== this.mode) {
      let next = this.want,
        m = this.find(next);
      if (this.back && m && !m.needsFree) {
        await this.settleBack(g);
        if (g !== this.gen) return false;
        if (this.want !== next) continue;
      }
      this.going = m || { id: next, label: next, wait: '' };
      const trip = (this.trip =
        m && m.needsFree
          ? {
              to: m,
              was: this.back && this.was ? this.was : this.mode,
              at: performance.now(),
              moved: false,
              over: false,
              late: false,
              set: false,
              loaded: !!this.loads(),
            }
          : null);
      this.paintStatus();
      ok = false;
      if (m) {
        try {
          const ready = !m.needsFree || (await this.freeFirst(g, trip));
          if (g !== this.gen) return false;
          if (trip) {
            m = this.going = trip.to;
            next = m.id;
          }
          if (ready && !(trip && trip.over)) {
            if (trip) {
              trip.set = true;
              this.paintStatus();
            }
            ok = (await this.ctl.set(next)) !== false;
          }
        } catch {
          ok = false;
        }
      }
      if (g !== this.gen) return false;
      this.trip = null;
      if (trip && trip.over) {
        ok = true;
        this.read();
        continue;
      }
      if (trip && trip.late) {
        trip.moved = true;
        this.leaveFree(trip);
        this.was = trip.was;
      }
      if (this.want === next) this.want = null;
      this.read();
      if (!ok && this.want === null)
        toast(
          trip && trip.late
            ? `${m.label} took too long to load`
            : m && m.needsFree && !this.stage.authoredCam()
              ? 'Free camera isn\u2019t available for this scene'
              : `Couldn\u2019t show ${m ? m.label : 'that view'}`,
        );
      else if (ok && this.told && this.want === null && m) toast(m.label, { icon: 'layers', ms: 1400 });
    }
    this.want = null;
    this.going = null;
    this.busy = false;
    this.redraw();
    this.paint();
    return ok;
  }

  loads() {
    return text(safe(() => (this.ctl && this.ctl.loading ? this.ctl.loading() : ''), ''));
  }

  get canCancel() {
    return !!this.trip && !this.trip.over && !this.status.hidden;
  }

  cancel() {
    if (!this.canCancel) return false;
    if (document.activeElement === this.stop) {
      if (byKeyboard()) this.btn.focus({ preventScroll: true });
      else this.stop.blur();
    }
    this.told = false;
    this.giveUp(this.trip.was);
    return true;
  }

  giveUp(id) {
    const T = this.trip;
    T.over = true;
    this.want = id;
    this.was = id;
    if (T.set) safe(() => (this.ctl.cancel ? this.ctl.cancel(id) : null));
    this.leaveFree(T);
    this.paint();
  }

  leaveFree(T) {
    const st = this.stage,
      e = this.engine;
    if (T.moved && st.camMode === 'free') {
      this.freeing = true;
      try {
        st.resetCamera();
        st.onChange('camera');
      } finally {
        this.freeing = false;
      }
    }
    if (!T.set && st.camMode !== 'free' && e && e.api && e.api.busy && (T.loaded || e.api.waited > SLOW_MS)) {
      if (st.camMode === 'blend') st.resetCamera();
      this.back = true;
    }
  }

  async settleBack(g) {
    const e = this.engine,
      end = performance.now() + FREE_MS;
    while (g === this.gen && e.api && e.api.busy && performance.now() < end) {
      const to = this.find(this.want);
      if (to && to.needsFree) return;
      await pause(16);
    }
  }

  async freeFirst(g, T) {
    const st = this.stage,
      e = this.engine;
    if (st.camMode !== 'free' || !st.freeInit) {
      if (this.mode !== NORMAL.id && st.authoredCam()) {
        try {
          await this.ctl.set(NORMAL.id);
        } catch {}
        if (g !== this.gen) return false;
        this.read();
        this.legendSig = '';
        this.legend.replaceChildren();
        this.legend.hidden = true;
        if (T.over) return false;
      }
      this.freeing = true;
      try {
        st.setCamMode('free');
      } finally {
        this.freeing = false;
      }
      T.moved = st.camMode === 'free';
    }
    const free = () => g === this.gen && !T.over && !!e.api && st.camMode === 'free' && st.freeInit;
    const end = performance.now() + FREE_MS;
    let drew = false;
    while (free() && (!drew || e.api.busy)) {
      if (performance.now() >= end) {
        T.late = true;
        return false;
      }
      if (!drew && !e.api.busy) {
        drew = e.draw(st.drawTime, st.freeOut || st.free.camera, true);
        if (drew) st.dirty = false;
      }
      if (!drew || (e.api && e.api.busy)) await pause(16);
    }
    return drew && free();
  }

  async cycle(d = 1) {
    this.sync();
    if (!this.available) return;
    const g = this.gen;
    if (!this.known) {
      if (this.cycling === g) {
        this.steps += d;
        return;
      }
      this.cycling = g;
      this.steps = d;
      this.paintBusy(true);
      await this.load();
      if (g !== this.gen) return;
      this.cycling = 0;
      d = this.steps;
      this.paint();
      if (!this.modes.length) {
        toast(this.note || NONE);
        return;
      }
    }
    if (!this.modes.length) {
      if (this.note) toast(this.note);
      return;
    }
    const list = this.entries;
    const i = Math.max(
      0,
      list.findIndex((m) => m.id === (this.want || this.mode)),
    );
    const root = this.wrap.parentElement;
    this.choose(
      list[(((i + d) % list.length) + list.length) % list.length].id,
      !!root && root.hasAttribute('data-hide-ui'),
    );
  }

  paintBusy(on) {
    if (on) this.btn.setAttribute('aria-busy', 'true');
    else this.btn.removeAttribute('aria-busy');
    clearTimeout(this.busyT);
    if (!on) this.btn.removeAttribute('data-busy');
    else if (!this.btn.hasAttribute('data-busy'))
      this.busyT = setTimeout(() => this.btn.setAttribute('data-busy', ''), 120);
  }

  get waiting() {
    const m = this.busy ? this.going : null;
    return (m && m.wait) || '';
  }

  paintStatus() {
    const T = this.trip && !this.trip.over ? this.trip : null;
    if (this.back && (T || !(this.engine && this.engine.api && this.engine.api.busy) || this.stage.camMode === 'free'))
      this.back = false;
    const m = this.busy && !(this.trip && this.trip.over) ? (T ? T.to : this.going) : null;
    if (!m && !this.back) {
      clearTimeout(this.slowT);
      this.slowT = 0;
      clearInterval(this.tickT);
      this.tickT = 0;
      if (document.activeElement === this.stop && byKeyboard()) this.btn.focus({ preventScroll: true });
      this.status.hidden = true;
      return;
    }
    const now = m && this.modes.find((x) => x.id === m.id);
    let t = (now && now.wait) || (m && m.wait) || 'Preparing\u2026',
      more = '';
    if (this.back) {
      t = 'Going back to the camera path\u2026';
      more = 'The scene has to finish loading first';
    } else if (T) {
      const l = this.loads(),
        s = Math.floor((performance.now() - T.at) / 1000),
        usual = +safe(() => this.ctl.usual, 0) || 0;
      if (l) {
        T.loaded = true;
        t = l;
        more =
          usual && s > usual + 5
            ? `Taking longer than usual \u00b7 ${s} s`
            : `For ${m.label} \u00b7 ${usual ? `Usually about ${usual} s` : s >= 3 ? `${s} s` : 'First time only'}`;
      } else {
        if (T.loaded || !m.wait) t = `Preparing ${m.label}\u2026`;
        more = T.loaded ? 'Almost ready' : s >= 5 ? `${s} s so far` : 'The first time takes a moment';
      }
    }
    const long = !!T || this.back;
    if (long && !this.tickT) this.tickT = setInterval(() => this.paintStatus(), 250);
    else if (!long && this.tickT) {
      clearInterval(this.tickT);
      this.tickT = 0;
    }
    this.status.toggleAttribute('data-long', long);
    this.status.toggleAttribute('data-back', !!this.back);
    if (!!T !== !!this.stop.parentNode) {
      if (T) this.status.append(this.stop);
      else this.stop.remove();
    }
    this.more.hidden = !more;
    if (this.said.textContent !== t) this.said.textContent = t;
    if (this.more.textContent !== more) this.more.textContent = more;
    if (this.back) {
      clearTimeout(this.slowT);
      this.slowT = 0;
      this.status.hidden = false;
    }
    if (this.status.hidden && !this.slowT)
      this.slowT = setTimeout(() => {
        this.slowT = 0;
        if (this.busy) this.status.hidden = false;
      }, SLOW_MS);
  }

  paint() {
    const on = this.available;
    const shown = this.find(this.want || this.mode) || { id: this.mode, label: this.mode };
    if (this.name.textContent !== shown.label) this.name.textContent = shown.label;
    this.btn.setAttribute('aria-label', `${NAME}: ${shown.label}`);
    this.btn.toggleAttribute('data-on', shown.id !== NORMAL.id);
    this.paintBusy(
      (this.busy && !(this.trip && this.trip.over && this.want === NORMAL.id)) || this.cycling === this.gen,
    );
    this.paintStatus();
    this.tell();
    if (this.btn.hidden === on) {
      const had = !on && document.activeElement === this.btn;
      this.btn.hidden = !on;
      if (had && this.engine) this.btn.parentElement?.querySelector('.btn-options')?.focus({ preventScroll: true });
      this.onAvailable(on);
    }
    this.paintLegend();
    if (this.el) this.fill();
  }

  paintLegend() {
    if (this.busy && this.engine && this.mode === NORMAL.id && this.going && this.going.id !== NORMAL.id) return;
    const m = this.engine && this.mode !== NORMAL.id ? this.find(this.mode) : null;
    const sig = m ? JSON.stringify([m.label, m.legend]) : '';
    if (sig === this.legendSig) return;
    this.legendSig = sig;
    const el = this.legend;
    el.replaceChildren();
    el.hidden = !m;
    el.removeAttribute('data-aside');
    if (m) {
      const l = m.legend;
      el.setAttribute('aria-label', l ? `${m.label} legend` : `${NAME}: ${m.label}`);
      el.toggleAttribute('data-bare', !l);
      el.append(h('span', { class: 'vm-legend-name' }, m.label));
      if (l && l.stops)
        el.append(
          h(
            'span',
            { class: 'vm-ramp' },
            l.from ? h('span', {}, l.from) : null,
            h('span', { class: 'vm-bar', style: { background: `linear-gradient(90deg, ${l.stops.join(', ')})` } }),
            l.to ? h('span', {}, l.to) : null,
          ),
        );
      if (l && l.items)
        for (const [c, t] of l.items) {
          const k = h('span', { class: 'vm-key' }, t);
          k.style.setProperty('--c', c);
          el.append(k);
        }
    }
    this.settle();
  }

  statsBox() {
    const p = this.stats && this.stats.open ? this.stats.panel : null;
    if (!p || p.hidden) return null;
    const a = this.stats.el.getBoundingClientRect();
    const top = a.bottom - p.offsetHeight;
    return { left: a.right - p.offsetWidth, right: a.right, top, bottom: a.bottom };
  }

  settle() {
    const el = this.legend,
      w = this.wrap;
    const tall = el.hidden ? 0 : el.offsetHeight;
    w.toggleAttribute('data-legend', tall > 0);
    if (!tall) {
      w.style.removeProperty('--vm-lift');
      return;
    }
    w.style.setProperty('--vm-lift', tall + 4 + 'px');
    const s = this.statsBox();
    el.toggleAttribute('data-aside', !!s && hit(el.getBoundingClientRect(), s));
  }

  open(at) {
    if (!this.available || this.el) return;
    const kb = !!at || byKeyboard() || this.btn.matches(':focus-visible');
    this.at = at || 'cur';
    this.kb = kb;
    this.sig = '';
    this.stage.clearKeys();
    this.list = h('div', { class: 'vm-list', role: 'menu', id: 'vm-list', 'aria-label': NAME, tabindex: '-1' });
    this.wait = h(
      'div',
      { class: 'vm-wait', role: 'status' },
      h('span', { class: 'vm-spin' }),
      h('span', {}, 'Preparing views'),
    );
    this.foot = h('div', { class: 'vm-note', id: 'vm-note', hidden: true });
    const el = h(
      'div',
      { class: 'menu vm-menu', tabindex: '-1' },
      h('div', { class: 'menu-label vm-head', 'aria-hidden': 'true' }, NAME),
      this.wait,
      this.list,
      this.foot,
    );
    this.el = el;
    this.wrap.setAttribute('data-picking', '');
    this.btn.setAttribute('aria-controls', 'vm-list');
    holdMenu(this.btn, el, () => this.closed(el));
    if (this.stats && this.stats.open && !this.stats.pinned) this.stats.show(false);
    this.load();
    if (this.known) this.read();
    if (this.el !== el) return;
    this.fill();
    this.place();
    el.getBoundingClientRect();
    el.setAttribute('data-open', '');
    this.focusIn();
  }

  close(back) {
    if (!this.el) return;
    if (back) this.btn.focus({ preventScroll: true });
    closeMenu();
  }

  closed(el) {
    if (this.el !== el) return;
    this.el = null;
    this.wrap.removeAttribute('data-picking');
    this.btn.removeAttribute('aria-controls');
    if (this.stats) this.stats.panel.removeAttribute('data-aside');
    if (el.contains(document.activeElement)) {
      if (byKeyboard() && !this.btn.hidden) this.btn.focus({ preventScroll: true });
      else document.activeElement.blur();
    }
  }

  items() {
    return this.el ? [...this.list.children] : [];
  }

  fill() {
    const path = this.stage.camMode !== 'free';
    const sig = JSON.stringify([
      this.known,
      this.modes.map((m) => [m.id, m.label, m.about, path && m.needsFree]),
      this.note,
    ]);
    const was = this.sig;
    if (sig !== was) {
      this.sig = sig;
      const a = document.activeElement,
        held = this.list.contains(a) ? a.dataset.id || '' : null;
      const top = this.list.scrollTop;
      this.wait.hidden = this.known;
      this.list.hidden = !this.known;
      this.list.setAttribute('aria-busy', String(!this.known));
      this.list.replaceChildren(
        ...(this.known ? this.entries.map((m, i) => this.item(m, i, path && m.needsFree)) : []),
      );
      this.foot.textContent = this.note;
      this.foot.hidden = !this.note;
      if (this.note) this.list.setAttribute('aria-describedby', 'vm-note');
      else this.list.removeAttribute('aria-describedby');
      if (was) {
        this.place();
        this.list.scrollTop = top;
        const again = held && this.items().find((b) => b.dataset.id === held);
        if (again) again.focus({ preventScroll: true });
        else if (held !== null || this.el.contains(a)) {
          this.mark();
          this.focusIn();
        }
      }
    }
    this.mark();
  }

  item(m, i, opens) {
    const title = h('span', { class: 'menu-title', id: `vm-t${i}` }, m.label);
    const b = h(
      'button',
      {
        class: 'menu-item',
        type: 'button',
        role: 'menuitemradio',
        tabindex: '-1',
        'aria-checked': 'false',
        'data-id': m.id,
        'aria-labelledby': `vm-t${i}`,
        'aria-describedby': [m.about ? `vm-d${i}` : '', opens ? `vm-f${i}` : ''].join(' ').trim() || null,
      },
      h('span', { class: 'menu-check', 'aria-hidden': 'true' }),
      h(
        'span',
        { class: 'menu-text' },
        opens
          ? h(
              'span',
              { class: 'vm-line' },
              title,
              h('span', { class: 'vm-free', id: `vm-f${i}`, html: icon('orbit', 13) }, 'Opens free camera'),
            )
          : title,
        m.about ? h('span', { class: 'menu-hint', id: `vm-d${i}` }, m.about) : null,
      ),
    );
    b.addEventListener('click', () => this.pick(m.id));
    return b;
  }

  mark() {
    for (const b of this.items()) {
      const id = b.dataset.id,
        on = id === this.mode,
        wait = this.busy && id === this.want;
      const st = wait ? 'wait' : on ? 'on' : '';
      b.setAttribute('aria-checked', String(on));
      if (b.dataset.st === st) continue;
      b.dataset.st = st;
      b.firstChild.innerHTML = wait ? '<span class="vm-spin"></span>' : on ? icon('check', 16) : '';
    }
  }

  focusIn() {
    if (!this.el) return;
    const list = this.items();
    const cur = this.at === 'last' ? list[list.length - 1] : list.find((b) => b.dataset.id === this.mode) || list[0];
    if (cur) {
      this.at = 'cur';
      const l = this.list;
      if (cur.offsetTop + cur.offsetHeight > l.offsetTop + l.clientHeight)
        l.scrollTop = cur.offsetTop - l.offsetTop - l.clientHeight / 2;
    }
    (cur && (this.kb || byKeyboard()) ? cur : this.el).focus({ preventScroll: true });
  }

  pick(id) {
    this.close(byKeyboard());
    this.choose(id);
  }

  place() {
    const el = this.el;
    if (!el) return;
    const r = this.btn.getBoundingClientRect();
    const bar = this.wrap.getBoundingClientRect();
    const group = (this.btn.parentElement || this.btn).getBoundingClientRect();
    const right = Math.min(innerWidth, bar.right) - GAP;
    const y = Math.max(r.bottom, group.bottom) + GAP;
    const room = Math.max(120, innerHeight - y - GAP);
    el.style.maxHeight = Math.min(room, innerWidth > 560 ? 640 : room) + 'px';
    const mw = el.offsetWidth;
    let x = (innerWidth <= 560 ? right : r.right) - mw;
    const s = this.stats && this.stats.pinned ? this.statsBox() : null;
    let aside = false;
    if (s) {
      const beside = s.left - GAP - mw;
      if (beside >= GAP && innerWidth > 560) x = Math.min(x, beside);
      else aside = true;
    }
    if (this.stats) this.stats.panel.toggleAttribute('data-aside', aside);
    x = clamp(x, GAP, Math.max(GAP, right - mw));
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    el.style.transformOrigin = `${clamp(r.left + r.width / 2 - x, 0, mw)}px 0px`;
  }

  onKey(e) {
    if (e.metaKey || e.ctrlKey) return;
    const k = e.key;
    e.stopImmediatePropagation();
    if (k === 'Escape') {
      e.preventDefault();
      this.close(true);
      return;
    }
    if (k === 'Tab') {
      this.close(true);
      return;
    }
    const list = this.items(),
      n = list.length;
    const i = list.indexOf(document.activeElement);
    const go = (j) => {
      e.preventDefault();
      if (n) {
        const b = list[(j + n) % n];
        b.focus({ preventScroll: true });
        b.scrollIntoView({ block: 'nearest' });
      }
    };
    const cur = Math.max(
      0,
      list.findIndex((b) => b.dataset.id === this.mode),
    );
    if (k === 'ArrowDown') return go(i < 0 ? cur : i + 1);
    if (k === 'ArrowUp') return go(i < 0 ? cur : i - 1);
    if (k === 'Home') return go(0);
    if (k === 'End') return go(n - 1);
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      e.preventDefault();
      if (n > 1 && list[0].offsetTop === list[1].offsetTop) go(i < 0 ? cur : i + (k === 'ArrowLeft' ? -1 : 1));
      return;
    }
    if (k === 'Enter' || k === ' ' || e.code === 'Space') {
      e.preventDefault();
      if (e.repeat) return;
      if (i >= 0) this.pick(list[i].dataset.id);
      else if (n) go(cur);
      return;
    }
    if (k && k.length === 1 && !e.altKey) e.preventDefault();
  }
}
