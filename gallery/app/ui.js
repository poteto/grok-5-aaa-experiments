import { h, clamp, byKeyboard, finePointer } from './util.js';
import { icon } from './icons.js';

// Floating layers must live inside the fullscreen element to be seen.
const layerHost = () => document.fullscreenElement || document.webkitFullscreenElement || document.body;
function mountLayer(el) {
  const host = layerHost();
  if (el.parentNode !== host) host.append(el);
  return el;
}

let tipEl = null,
  tipTimer = 0,
  warmUntil = 0,
  tipOwner = null;

function ensureTip() {
  if (!tipEl) {
    tipEl = h('div', { class: 'tip', role: 'tooltip' });
  }
  return mountLayer(tipEl);
}

function showTip(owner) {
  const text = owner.dataset.tip;
  if (!text || !owner.isConnected || owner.getAttribute('aria-expanded') === 'true') return;
  const el = ensureTip();
  const kbd = owner.dataset.key;
  el.innerHTML = '';
  el.append(h('span', {}, text));
  if (kbd && finePointer()) el.append(h('kbd', {}, kbd));
  const r = owner.getBoundingClientRect();
  const below = owner.dataset.tipSide === 'bottom' || r.top < 60;
  el.dataset.side = below ? 'bottom' : 'top';
  el.style.left = '0px';
  el.style.top = '0px';
  const tw = el.offsetWidth,
    th = el.offsetHeight;
  let x = clamp(r.left + r.width / 2 - tw / 2, 8, innerWidth - tw - 8);
  let y = below ? r.bottom + 8 : r.top - th - 8;
  el.style.transformOrigin = `${r.left + r.width / 2 - x}px ${below ? 0 : th}px`;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  const instant = performance.now() < warmUntil || byKeyboard();
  el.toggleAttribute('data-instant', instant);
  el.setAttribute('data-show', '');
  tipOwner = owner;
}

function hideTip() {
  clearTimeout(tipTimer);
  if (tipEl && tipEl.hasAttribute('data-show')) {
    tipEl.removeAttribute('data-show');
    warmUntil = performance.now() + 400;
  }
  tipOwner = null;
}

export function initTooltips() {
  const keys = (on) => document.documentElement.toggleAttribute('data-keys', on);
  addEventListener(
    'keydown',
    (e) => {
      if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) keys(true);
    },
    true,
  );
  addEventListener('pointerdown', () => keys(false), true);
  document.addEventListener('fullscreenchange', () => {
    hideTip();
    closeMenu();
  });
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    const owner = e.target.closest('[data-tip]');
    if (!owner || owner === tipOwner) return;
    clearTimeout(tipTimer);
    if (performance.now() < warmUntil || (tipEl && tipEl.hasAttribute('data-show'))) {
      hideTipQuick();
      showTip(owner);
    } else tipTimer = setTimeout(() => showTip(owner), 450);
  });
  document.addEventListener('pointerout', (e) => {
    const owner = e.target.closest('[data-tip]');
    if (owner && !owner.contains(e.relatedTarget)) hideTip();
  });
  document.addEventListener('pointerdown', hideTip, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideTip();
  });
  addEventListener('blur', hideTip);
  document.addEventListener('focusin', (e) => {
    const owner = e.target.closest && e.target.closest('[data-tip]');
    if (owner && owner.matches(':focus-visible')) showTip(owner);
  });
  document.addEventListener('focusout', hideTip);
}
function hideTipQuick() {
  if (tipEl) tipEl.removeAttribute('data-show');
  warmUntil = performance.now() + 400;
}

let openMenu = null,
  dismissedAt = -1e9;

export function closeMenu() {
  if (!openMenu) return;
  const { el, trigger, onClose } = openMenu;
  openMenu = null;
  el.removeAttribute('data-open');
  el.setAttribute('data-closing', '');
  trigger.setAttribute('aria-expanded', 'false');
  setTimeout(() => el.remove(), 160);
  if (onClose) onClose();
}

export function menu(trigger, items, { align = 'start', side = 'bottom', width } = {}) {
  if (openMenu && openMenu.trigger === trigger) {
    closeMenu();
    return;
  }
  const switching = !!openMenu || performance.now() - dismissedAt < 600;
  dismissedAt = -1e9;
  closeMenu();
  hideTip();
  if (switching) for (const m of document.querySelectorAll('.menu[data-closing]')) m.remove();
  const el = h('div', { class: 'menu', role: 'menu' });
  if (switching || byKeyboard()) el.setAttribute('data-instant', '');
  const checks = items.some((it) => it.checked !== undefined);
  const thumbs = items.some((it) => it.thumb !== undefined);
  if (thumbs) el.classList.add('menu-thumbs');
  if (width) el.style.minWidth = `min(${width}px, calc(100vw - 16px))`;
  let lastGroup = null;
  for (const it of items) {
    if (it.group && it.group !== lastGroup) {
      if (lastGroup !== null) el.append(h('div', { class: 'menu-sep' }));
      if (it.group.trim()) el.append(h('div', { class: 'menu-label' }, it.group));
      lastGroup = it.group;
    }
    const check = checks ? h('span', { class: 'menu-check', html: it.checked ? icon('check', 16) : '' }) : null;
    const b = h(
      'button',
      {
        class: 'menu-item',
        role: it.checked === undefined ? 'menuitem' : 'menuitemradio',
        'aria-checked': it.checked === undefined ? null : String(!!it.checked),
        disabled: it.disabled || null,
        type: 'button',
        'data-id': it.id || null,
      },
      thumbs
        ? h(
            'span',
            { class: 'menu-thumb', style: { background: it.color || '' } },
            it.thumb
              ? h('img', {
                  src: it.thumb,
                  alt: '',
                  decoding: 'async',
                  draggable: 'false',
                  onerror: (e) => e.target.remove(),
                })
              : null,
          )
        : check,
      h(
        'span',
        { class: 'menu-text' },
        h('span', { class: 'menu-title' }, it.label),
        it.hint ? h('span', { class: 'menu-hint' }, it.hint) : null,
      ),
      it.meta ? h('span', { class: 'menu-meta' }, it.meta) : null,
      thumbs ? check : null,
    );
    b.addEventListener('click', () => {
      const kb = el.contains(document.activeElement) && byKeyboard();
      closeMenu();
      if (kb) trigger.focus({ preventScroll: true });
      it.onSelect && it.onSelect();
    });
    el.append(b);
  }
  layerHost().append(el);
  const r = trigger.getBoundingClientRect();
  const mw = el.offsetWidth,
    mh = el.offsetHeight;
  let x = align === 'end' ? r.right - mw : align === 'center' ? r.left + r.width / 2 - mw / 2 : r.left;
  x = clamp(x, 8, innerWidth - mw - 8);
  let y = side === 'top' ? r.top - mh - 8 : r.bottom + 8;
  let tall = mh;
  if (y + mh > innerHeight - 8) {
    const below = innerHeight - r.bottom - 16,
      above = r.top - 16;
    if (mh <= above) y = r.top - mh - 8;
    else if (below >= above) {
      tall = Math.max(80, below);
      y = r.bottom + 8;
    } else {
      tall = Math.max(80, above);
      y = Math.max(8, r.top - tall - 8);
    }
  }
  if (y < 8) y = 8;
  if (tall < mh) el.style.maxHeight = `${tall}px`;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  const ox = clamp(r.left + r.width / 2 - x, 0, mw);
  el.style.transformOrigin = `${ox}px ${y < r.top ? mh : 0}px`;
  trigger.setAttribute('aria-expanded', 'true');
  el.getBoundingClientRect();
  el.setAttribute('data-open', '');
  const focusables = [...el.querySelectorAll('.menu-item:not([disabled])')];
  const cur = focusables.find((b) => b.getAttribute('aria-checked') === 'true') || focusables[0];
  if (cur && cur.offsetTop + cur.offsetHeight > mh) el.scrollTop = cur.offsetTop - mh / 2;
  if (cur && trigger.matches(':focus-visible')) cur.focus({ preventScroll: true });
  el.addEventListener('keydown', (e) => {
    const i = focusables.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      focusables[(i + 1) % focusables.length].focus();
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusables[(i - 1 + focusables.length) % focusables.length].focus();
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeMenu();
      trigger.focus();
    }
    if (e.key === 'Home') {
      e.preventDefault();
      focusables[0]?.focus();
    }
    if (e.key === 'End') {
      e.preventDefault();
      focusables[focusables.length - 1]?.focus();
    }
    if (e.key === 'Tab') {
      closeMenu();
      trigger.focus({ preventScroll: true });
    }
  });
  openMenu = { el, trigger, first: cur, width: innerWidth };
}

export function holdMenu(trigger, el, onClose) {
  const switching = !!openMenu || performance.now() - dismissedAt < 600;
  dismissedAt = -1e9;
  closeMenu();
  hideTip();
  if (switching) for (const m of document.querySelectorAll('.menu[data-closing]')) m.remove();
  if (switching || byKeyboard()) el.setAttribute('data-instant', '');
  layerHost().append(el);
  trigger.setAttribute('aria-expanded', 'true');
  openMenu = { el, trigger, onClose, own: true, width: innerWidth };
}

document.addEventListener(
  'pointerdown',
  (e) => {
    if (openMenu && !openMenu.el.contains(e.target) && !openMenu.trigger.contains(e.target)) {
      closeMenu();
      if (e.target.closest('[aria-haspopup]')) dismissedAt = performance.now();
    }
  },
  true,
);
addEventListener(
  'keydown',
  (e) => {
    if (!openMenu || openMenu.own || openMenu.el.contains(e.target)) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeMenu();
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && openMenu.first) {
      e.preventDefault();
      e.stopImmediatePropagation();
      openMenu.first.focus();
    }
  },
  true,
);
addEventListener('resize', () => {
  if (openMenu && openMenu.width !== innerWidth) closeMenu();
});
addEventListener('blur', () => closeMenu());

export const menuOpen = () => !!openMenu;

let toastWrap = null,
  toastNow = null,
  toastT = 0;
function leaveToast(t) {
  t.setAttribute('data-leaving', '');
  setTimeout(() => t.remove(), 250);
}
export function toast(text, { icon: ic, ms = 2200 } = {}) {
  if (!toastWrap) toastWrap = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
  mountLayer(toastWrap);
  if (!toastNow) {
    toastNow = h('div', { class: 'toast' });
    toastWrap.append(toastNow);
  }
  const t = toastNow;
  t.replaceChildren(...(ic ? [h('span', { class: 'toast-ic', html: icon(ic, 16) })] : []), h('span', {}, text));
  clearTimeout(toastT);
  const leave = () => {
    clearTimeout(toastT);
    if (toastNow === t) {
      toastNow = null;
      leaveToast(t);
    }
  };
  const arm = () => {
    toastT = setTimeout(() => {
      if (document.hidden) return arm();
      leave();
    }, ms);
  };
  arm();
}

export function clearToast() {
  clearTimeout(toastT);
  if (toastNow) {
    leaveToast(toastNow);
    toastNow = null;
  }
}

export function segmented(options, { value, onChange, label } = {}) {
  const el = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label || '' });
  const ind = h('div', { class: 'seg-ind', 'aria-hidden': 'true' });
  el.append(ind);
  const btns = options.map((o) => {
    const b = h('button', {
      type: 'button',
      class: 'seg-btn',
      role: 'radio',
      'aria-checked': 'false',
      'data-value': o.value,
      'data-tip': o.tip || null,
      'data-key': o.key || null,
      'aria-label': o.tip || o.label,
      html: (o.icon ? icon(o.icon, 18) : '') + (o.label ? `<span class="seg-label">${o.label}</span>` : ''),
    });
    b.addEventListener('click', () => {
      set(o.value);
      onChange && onChange(o.value);
    });
    el.append(b);
    return b;
  });
  let cur = value;
  const place = (instant) => {
    const b = btns.find((x) => x.dataset.value === cur);
    if (!b || !b.offsetWidth) {
      ind.style.opacity = '0';
      return;
    }
    ind.style.opacity = '1';
    if (instant) ind.style.transition = 'none';
    ind.style.transform = `translateX(${b.offsetLeft}px)`;
    ind.style.width = b.offsetWidth + 'px';
    if (instant) {
      ind.getBoundingClientRect();
      ind.style.transition = '';
    }
  };
  function set(v, instant) {
    cur = v;
    for (const b of btns) {
      const on = b.dataset.value === v;
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    }
    place(instant || byKeyboard());
  }
  el.addEventListener('keydown', (e) => {
    const i = btns.findIndex((b) => b.dataset.value === cur);
    let n = -1;
    if (e.key === 'ArrowRight') n = (i + 1) % btns.length;
    if (e.key === 'ArrowLeft') n = (i - 1 + btns.length) % btns.length;
    if (n >= 0) {
      e.preventDefault();
      e.stopPropagation();
      const v = btns[n].dataset.value;
      set(v);
      btns[n].focus();
      onChange && onChange(v);
    }
  });
  new ResizeObserver(() => place(true)).observe(el);
  set(value, true);
  return { el, set };
}
