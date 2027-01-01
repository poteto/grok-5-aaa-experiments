import { SITE_TITLE } from './title.js';
import { h, reducedMotion, finePointer, fmtLength, fmtLengthWords, apiName } from './util.js';
import { homeLink, sceneLink } from './route.js';
import { icon } from './icons.js';
import { warmFeatured, warmOnHover } from './warm.js';
import { missing, missingNow, needsWebGpu } from './support.js';

const COUNT = [
  'No',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
  'Twenty',
];

function wideCards(n) {
  const out = new Set();
  const rest = n % 3;
  if (rest === 2) {
    out.add(0);
    out.add(1);
  }
  if (rest === 1 && n >= 4) [0, 1, n - 2, n - 1].forEach((i) => out.add(i));
  return out;
}

const SOURCE = 'https://github.com/poteto/grok-5-aaa-experiments';
const SOURCE_LABEL = 'Source code on GitHub';
const SOURCE_MARK =
  '<svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false"><path d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656"/></svg>';

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

function fadeOnLoad(img) {
  const done = () => img.setAttribute('data-loaded', '');
  if (img.complete && img.naturalWidth) done();
  else {
    img.addEventListener('load', done);
    img.addEventListener('error', () => img.remove());
  }
  return img;
}

function clip(src, attrs) {
  const v = h('video', { muted: true, loop: true, playsinline: true, 'aria-hidden': 'true', src, ...attrs });
  v.muted = true;
  return v;
}
const play = (v) => {
  const p = v.play();
  if (p) p.catch(() => {});
};

const openWord = (s) => (s.film && !window.__noFilmFallback && missingNow(s) ? 'Watch recording' : 'Open live');

export class Home {
  constructor(root, { catalog, onOpen }) {
    this.root = root;
    this.catalog = catalog;
    this.onOpen = onOpen;
    this.words = [];
    this.render();
    const gpu = catalog.scenes.find(needsWebGpu);
    if (gpu)
      missing(gpu).then((code) => {
        if (code) this.paintWords();
      });
  }

  paintWords() {
    for (const [el, s] of this.words) el.textContent = openWord(s);
  }

  word(s) {
    const el = h('span', {}, openWord(s));
    this.words.push([el, s]);
    return el;
  }

  render() {
    const { scenes, featured } = this.catalog;
    const root = this.root;
    root.innerHTML = '';
    const hero = scenes.find((s) => s.slug === featured) || scenes[0];

    const brand = h(
      'a',
      { class: 'brand', href: homeLink() },
      h('span', { class: 'brand-mark', html: brandMark() }),
      h('span', { class: 'brand-name' }, SITE_TITLE),
    );
    brand.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      scrollTo({ top: 0, behavior: reducedMotion() || e.detail === 0 ? 'instant' : 'smooth' });
    });
    const source = h('a', {
      class: 'home-source',
      href: SOURCE,
      target: '_blank',
      rel: 'noopener noreferrer',
      'aria-label': SOURCE_LABEL,
      title: SOURCE_LABEL,
      html: SOURCE_MARK,
    });
    const nav = h('header', { class: 'home-nav' }, brand, source);

    const intro = h(
      'section',
      { class: 'intro' },
      h(
        'h1',
        { class: 'intro-title' },
        h(
          'span',
          { class: 'line' },
          `${COUNT[scenes.length] || scenes.length} ${scenes.length === 1 ? 'world' : 'worlds'},`,
        ),
        ' ',
        h('span', { class: 'line line-2' }, 'rendered live.'),
      ),
      h(
        'p',
        { class: 'intro-sub' },
        'Step into scenes that run in real time in your browser, each built in its own custom engine. Watch them play, pause on any moment, or take over the camera and explore.',
      ),
    );

    const heroEl = hero ? this.hero(hero) : null;

    const grid = h('section', { class: 'grid', 'aria-label': 'All scenes' });
    const wide = wideCards(scenes.length);
    scenes.forEach((s, i) => grid.append(this.card(s, i, wide.has(i))));

    const foot = h(
      'footer',
      { class: 'home-foot' },
      h('span', {}, 'Every scene is generated in code. No external engines, models or textures.'),
    );

    const main = h(
      'main',
      { class: 'home-main' },
      intro,
      heroEl,
      h('div', { class: 'grid-head' }, h('h2', {}, 'All scenes'), h('span', { class: 'muted' }, String(scenes.length))),
      grid,
      foot,
    );
    root.append(nav, main);
    // iOS applies :active only where a touch listener exists.
    main.addEventListener('touchstart', () => {}, { passive: true });

    const edge = h('div', { class: 'home-edge', 'aria-hidden': 'true' });
    root.prepend(edge);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([e]) => {
        if (!root.hidden) nav.toggleAttribute('data-scrolled', !e.isIntersecting);
      }).observe(edge);
    } else nav.setAttribute('data-scrolled', '');

    // One brief settle per visit. Run from here because CSS animations replay each time the
    // gallery comes back from behind the viewer.
    if (!reducedMotion() && intro.animate) {
      const rise = (el, px, delay) =>
        el.animate(
          [
            { opacity: 0, transform: `translateY(${px}px)` },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 320, delay, easing: EASE_OUT, fill: 'backwards' },
        );
      if (heroEl)
        heroEl.animate(
          [
            { opacity: 0, transform: 'scale(0.992)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 360, easing: EASE_OUT },
        );
      rise(intro.firstChild, 8, 0);
      rise(intro.lastChild, 6, 60);
    }
  }

  hero(s) {
    const media = h('div', { class: 'hero-media', style: { background: s.color || '#111' } });
    const src = s.thumb || s.thumbSm;
    if (src)
      media.append(
        h('img', {
          src,
          alt: '',
          decoding: 'async',
          fetchpriority: 'high',
          width: 1600,
          height: 900,
          draggable: 'false',
          onerror: (e) => e.target.remove(),
        }),
      );
    if (s.preview && !reducedMotion()) {
      const v = clip(s.preview, { preload: 'metadata' });
      v.addEventListener('playing', () => v.setAttribute('data-on', ''));
      if ('IntersectionObserver' in window)
        new IntersectionObserver(([e]) => (e.isIntersecting ? play(v) : v.pause())).observe(v);
      else v.autoplay = true;
      media.append(v);
    }
    const open = h(
      'button',
      { class: 'btn btn-solid btn-lg hero-open', type: 'button', html: icon('play', 16) },
      this.word(s),
    );
    const api = apiName(s.api);
    const meta = h(
      'span',
      { class: 'hero-meta' },
      s.duration > 0 ? h('span', {}, fmtLength(s.duration)) : null,
      s.duration > 0 && api ? h('span', { class: 'dot-sep' }) : null,
      api ? h('span', {}, api) : null,
    );
    const el = h(
      'section',
      { class: 'hero', 'aria-label': s.name, 'data-slug': s.slug },
      media,
      h('div', { class: 'hero-shade' }),
      h(
        'div',
        { class: 'hero-body' },
        h(
          'div',
          { class: 'eyebrow' },
          h('span', { class: 'hero-kicker' }, 'Featured'),
          s.tagline ? [h('span', { class: 'dot-sep' }), h('span', { class: 'hero-tagline' }, s.tagline)] : null,
        ),
        h('h2', { class: 'hero-title' }, s.name),
        s.description ? h('p', { class: 'hero-desc' }, s.description) : null,
        h('div', { class: 'hero-actions' }, open, meta),
      ),
    );
    el.addEventListener('click', () => this.onOpen(s.slug, { from: media }));
    warmFeatured(s);
    warmOnHover(el, s);
    const rgb = /^#([0-9a-f]{6})$/i.exec(s.color || '');
    if (rgb) {
      const [cr, cg, cb] = rgb[1].match(/../g).map((x) => parseInt(x, 16) / 255);
      const luma = 0.2126 * cr + 0.7152 * cg + 0.0722 * cb;
      el.style.setProperty('--shade', Math.min(1, Math.max(0, (luma - 0.35) / 0.25)).toFixed(2));
      if (luma < 0.5) el.style.setProperty('--tint', `color-mix(in srgb, ${s.color} 70%, transparent)`);
    }
    return el;
  }

  card(s, i, wide) {
    const media = h('div', { class: 'card-media', style: { background: s.color || '#141416' } });
    const src = s.thumbSm || s.thumb;
    if (src) {
      const sizes = `(max-width: 700px) 100vw, (min-width: 1100px) ${wide ? 'min(48vw, 780px)' : 'min(32vw, 520px)'}, 50vw`;
      const two = s.thumb && s.thumb !== src;
      media.append(
        fadeOnLoad(
          h('img', {
            loading: i < 3 ? 'eager' : 'lazy',
            sizes,
            srcset: two ? `${src} 720w, ${s.thumb} ${s.thumbW || 1600}w` : null,
            src,
            alt: '',
            decoding: 'async',
            width: 720,
            height: 405,
            draggable: 'false',
          }),
        ),
      );
    }
    const el = h(
      'a',
      {
        class: 'card' + (wide ? ' card-wide' : ''),
        href: sceneLink(s.slug),
        'data-slug': s.slug,
        draggable: 'false',
        'aria-label': [s.name, s.tagline, s.duration > 0 ? fmtLengthWords(s.duration) : ''].filter(Boolean).join(', '),
      },
      h(
        'div',
        { class: 'card-frame' },
        media,
        h('div', { class: 'card-shade', 'aria-hidden': 'true' }),
        h('div', { class: 'card-cta', 'aria-hidden': 'true', html: icon('play', 13) }, this.word(s)),
      ),
      h(
        'div',
        { class: 'card-body' },
        h(
          'div',
          { class: 'card-text' },
          h('h3', { class: 'card-title' }, s.name),
          h(
            'div',
            { class: 'card-tag' },
            h('span', { class: 'card-idx' }, String(i + 1).padStart(2, '0')),
            s.tagline ? h('span', {}, s.tagline) : null,
          ),
        ),
        s.duration > 0 ? h('span', { class: 'card-length' }, fmtLength(s.duration)) : null,
      ),
    );

    el.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      this.onOpen(s.slug, { from: media });
    });

    warmOnHover(el, s);
    if (s.preview && !reducedMotion() && finePointer()) this.hoverClip(el, media, s.preview);
    return el;
  }

  hoverClip(el, media, src) {
    let v = null,
      t = 0,
      off = 0,
      over = false;
    const show = () => {
      over = true;
      clearTimeout(t);
      clearTimeout(off);
      t = setTimeout(() => {
        if (!v) {
          v = clip(src, { preload: 'auto', class: 'card-video' });
          media.append(v);
          v.getBoundingClientRect();
          v.addEventListener('playing', () => {
            if (over) v.setAttribute('data-on', '');
            else v.pause();
          });
        }
        if (!v.paused && v.readyState > 2) v.setAttribute('data-on', '');
        else play(v);
      }, 80);
    };
    const hide = () => {
      over = false;
      clearTimeout(t);
      if (!v) return;
      v.removeAttribute('data-on');
      off = setTimeout(() => v.pause(), 160);
    };
    el.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'touch') show();
    });
    el.addEventListener('pointerleave', hide);
    el.addEventListener('focus', () => {
      if (el.matches(':focus-visible')) show();
    });
    el.addEventListener('blur', hide);
    el.addEventListener('click', hide);
  }
}

function brandMark() {
  return '<svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true"><path d="M11 2 19 6.5v9L11 20l-8-4.5v-9Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M3 6.5 11 11l8-4.5M11 11v9" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" opacity=".55"/><path d="M11 2v9" stroke="currentColor" stroke-width="1.5" opacity=".25"/></svg>';
}
