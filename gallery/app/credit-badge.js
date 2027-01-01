import { h, creditLink } from './util.js';

const BADGE_MS = 7000;
const TICK = 250,
  FADE_MS = 600;

function badgeOf(made) {
  const c = Array.isArray(made?.credits) ? made.credits.find((x) => x && x.badge === true) : null;
  const href = c && creditLink(c.sources?.[0]?.url);
  return href ? { text: c.by, href } : null;
}

export class CreditBadge {
  constructor(wrap, input) {
    this.wrap = wrap;
    this.input = input;
    this.el = null;
    this.timer = 0;
    this.running = false;
    input.addEventListener(
      'pointerdown',
      () => {
        if (this.running) this.fade();
      },
      { passive: true },
    );
    this.views = new MutationObserver(() => {
      if (this.el && (wrap.hasAttribute('data-picking') || wrap.querySelector('.vm-legend:not([hidden])')))
        this.clear();
    });
  }

  open(made) {
    this.clear();
    const b = badgeOf(made);
    if (!b) return;
    const a = h(
      'a',
      {
        class: 'credit-badge',
        href: b.href,
        target: '_blank',
        rel: 'noopener noreferrer',
        referrerpolicy: 'no-referrer',
        draggable: 'false',
      },
      b.text,
    );
    // A drag or a scroll that starts on the credit still moves the picture.
    let from = null,
      passed = false;
    const pass = (e) => this.input.dispatchEvent(new PointerEvent(e.type, e));
    const stop = () => {
      from = null;
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', stop);
      removeEventListener('pointercancel', stop);
    };
    const move = (e) => {
      if (e.pointerId !== from.pointerId || Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) < 8) return;
      const start = from;
      stop();
      passed = true;
      pass(start);
      pass(e);
    };
    a.addEventListener('pointerdown', (e) => {
      from = e;
      passed = false;
      addEventListener('pointermove', move);
      addEventListener('pointerup', stop);
      addEventListener('pointercancel', stop);
    });
    a.addEventListener('click', (e) => {
      if (passed && e.detail) e.preventDefault();
      passed = false;
    });
    a.addEventListener(
      'wheel',
      (e) => {
        if (!this.input.dispatchEvent(new WheelEvent('wheel', e))) e.preventDefault();
      },
      { passive: false },
    );
    this.el = a;
    this.left = BADGE_MS;
    this.wrap.append(a);
    this.views.observe(this.wrap, { attributes: true, attributeFilter: ['data-picking'] });
    const legend = this.wrap.querySelector('.vm-legend');
    if (legend) this.views.observe(legend, { attributes: true, attributeFilter: ['hidden'] });
  }

  start() {
    if (!this.el || this.running || this.fading) return;
    this.running = true;
    this.timer = setInterval(() => {
      if (document.hidden || this.el.matches(':hover, :focus-visible')) return;
      this.left -= TICK;
      if (this.left <= 0) this.fade();
    }, TICK);
  }

  fade() {
    if (!this.el || this.fading) return;
    clearInterval(this.timer);
    this.running = false;
    this.fading = true;
    const a = this.el;
    a.setAttribute('data-gone', '');
    a.inert = true;
    this.timer = setTimeout(() => this.clear(), FADE_MS);
  }

  clear() {
    clearInterval(this.timer);
    clearTimeout(this.timer);
    this.views.disconnect();
    this.timer = 0;
    this.running = this.fading = false;
    if (this.el) this.el.remove();
    this.el = null;
  }
}
