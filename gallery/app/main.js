import { SITE_TITLE } from './title.js';
import { $, h, reducedMotion, byKeyboard, isLocal } from './util.js';
import { parseRoute, homeLink, sceneLink } from './route.js';
import { Home } from './home.js';
import { initTooltips } from './ui.js';
import { resumeWarm, leaveWarm } from './warm.js';

const homeEl = $('#home');
const viewerEl = $('#viewer');
let catalog = null;
let viewer = null;
let home = null;
let lastFrom = null;
let opener = null;
let homeScroll = 0;

const here = () => location.pathname + location.search + location.hash;

function replaceUrl(url) {
  if (here() !== url) {
    try {
      history.replaceState(history.state, '', url);
    } catch {}
  }
  lastUrl = here();
}

function pushUrl(url, state) {
  try {
    history.pushState(state, '', url);
  } catch {
    location.assign(url);
    return;
  }
  route();
}

async function loadViewer() {
  if (viewer) return viewer;
  const { Viewer } = await import('./viewer.js');
  if (viewer) return viewer;
  viewer = new Viewer(viewerEl, {
    catalog,
    onNavigate: (slug) => {
      if (history.state && history.state.fromHome) {
        try {
          history.replaceState(history.state, '', sceneLink(slug));
        } catch {
          location.assign(sceneLink(slug));
          return;
        }
        route();
      } else pushUrl(sceneLink(slug), null);
    },
    onClose: () => close(),
    onMode: (slug, mode) => {
      if (slug !== current || here() !== lastUrl) return;
      replaceUrl(sceneLink(slug, parseRoute().tText, mode));
    },
  });
  window.__viewer = viewer;
  return viewer;
}

function close() {
  if (history.state && history.state.fromHome) history.back();
  else pushUrl(homeLink(), null);
}

function open(slug, { from } = {}) {
  lastFrom = from || null;
  opener = byKeyboard() ? document.activeElement : null;
  homeScroll = scrollY;
  pushUrl(sceneLink(slug), { fromHome: true });
}

let zoom = null;
function endZoom() {
  if (!zoom) return;
  const z = zoom;
  zoom = null;
  clearTimeout(z.hide);
  z.anim.cancel();
  z.ghost.remove();
  z.backdrop.remove();
}

function zoomFrom(fromEl) {
  endZoom();
  if (!fromEl || reducedMotion() || byKeyboard() || !fromEl.animate) return false;
  const r = fromEl.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  const img = fromEl.querySelector('img');
  const target = viewerEl.querySelector('.stage');
  const T = target.getBoundingClientRect();
  if (!T.width || !T.height) return false;
  const radius = (el) => parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
  const fromRad = radius(fromEl) || radius(fromEl.parentElement),
    toRad = radius(target);
  const U = {
    left: Math.min(r.left, T.left),
    top: Math.min(r.top, T.top),
    right: Math.max(r.right, T.right),
    bottom: Math.max(r.bottom, T.bottom),
  };
  U.width = U.right - U.left;
  U.height = U.bottom - U.top;
  const cut = (b, rad) =>
    `inset(${b.top - U.top}px ${U.right - b.right}px ${U.bottom - b.bottom}px ${b.left - U.left}px round ${rad}px)`;
  const place = (b) =>
    `translate(${b.left + b.width / 2 - (U.left + T.width / 2)}px, ${b.top + b.height / 2 - (U.top + T.height / 2)}px) scale(${Math.max(b.width / T.width, b.height / T.height)})`;

  const ghost = h('div', { class: 'zoom-ghost', 'aria-hidden': 'true' });
  ghost.style.cssText = `left:${U.left}px;top:${U.top}px;width:${U.width}px;height:${U.height}px;right:auto;bottom:auto`;
  ghost.style.background = fromEl.style.background || '#000';
  const backdrop = h('div', { class: 'zoom-backdrop', 'aria-hidden': 'true' });
  const dur = 360,
    opts = { duration: dur, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' };
  if (img && (img.currentSrc || img.src)) {
    const g = h('img', { src: img.currentSrc || img.src, alt: '' });
    g.style.cssText = `inset:0 auto auto 0;width:${T.width}px;height:${T.height}px`;
    ghost.append(g);
    g.animate([{ transform: place(r) }, { transform: place(T) }], opts);
  }
  document.body.append(backdrop, ghost);
  ghost.animate([{ clipPath: cut(r, fromRad) }, { clipPath: cut(T, toRad) }], opts);
  backdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease', fill: 'forwards' });
  const anim = viewerEl.animate([{ opacity: 0 }, { opacity: 0, offset: 0.45 }, { opacity: 1 }], {
    duration: 460,
    easing: 'linear',
  });
  zoom = {
    ghost,
    backdrop,
    anim,
    hide: setTimeout(() => {
      if (current) homeEl.hidden = true;
    }, 280),
  };
  anim.finished
    .then(() => {
      if (zoom && zoom.anim === anim) {
        if (current) homeEl.hidden = true;
        endZoom();
      }
    })
    .catch(() => {});
  return true;
}

const themeMeta = $('meta[name="theme-color"]');
function inViewer(on) {
  document.body.classList.toggle('in-viewer', on);
  document.documentElement.classList.toggle('in-viewer', on);
  themeMeta.content = on ? '#050506' : '#0b0b0c';
}

let current = null;

let lastUrl = null;
async function route() {
  if (here() === lastUrl) return;
  lastUrl = here();
  const p = parseRoute();
  const scene = p.slug && catalog.scenes.find((s) => s.slug === p.slug);
  if (!scene) {
    replaceUrl(homeLink());
    document.title = SITE_TITLE;
    endZoom();
    lastFrom = null;
    document.documentElement.classList.remove('deep-link');
    if (!home) home = new Home(homeEl, { catalog, onOpen: open });
    if (current) {
      if (viewer) viewer.leave();
      viewerEl.hidden = true;
      viewerEl.classList.remove('is-open');
      homeEl.hidden = false;
      inViewer(false);
      scrollTo({ top: homeScroll, behavior: 'instant' });
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
      opener = null;
      if (!reducedMotion() && !byKeyboard())
        homeEl.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 180, easing: 'ease' });
    }
    current = null;
    home.paintWords();
    resumeWarm();
    return;
  }
  replaceUrl(sceneLink(scene.slug, p.tText, p.mode));
  if (current === scene.slug && viewer && viewer.scene === scene) {
    viewer.open(scene, { t: p.t, mode: p.mode });
    return;
  }
  leaveWarm();
  const fromHome = !current || viewerEl.hidden;
  current = scene.slug;
  const asked = lastUrl;
  let v;
  try {
    v = await loadViewer();
  } catch (err) {
    if (asked !== lastUrl) return;
    current = null;
    replaceUrl(homeLink());
    fatal(err);
    return;
  }
  if (asked !== lastUrl) return;
  const show = () => {
    homeEl.hidden = true;
    viewerEl.hidden = false;
    inViewer(true);
    v.open(scene, { t: p.t, mode: p.mode });
    viewerEl.classList.add('is-open');
  };
  if (fromHome && lastFrom) {
    const from = lastFrom;
    lastFrom = null;
    viewerEl.hidden = false;
    viewerEl.classList.add('is-open');
    inViewer(true);
    v.open(scene, { t: p.t, mode: p.mode });
    if (!zoomFrom(from)) homeEl.hidden = true;
  } else {
    endZoom();
    show();
    if (fromHome && home && !reducedMotion() && !byKeyboard())
      viewerEl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease' });
  }
}

function fatal(err) {
  console.warn('gallery', err);
  document.documentElement.classList.remove('deep-link');
  viewerEl.hidden = true;
  homeEl.hidden = false;
  inViewer(false);
  homeEl.replaceChildren(
    h(
      'div',
      { class: 'fatal' },
      h('h1', {}, 'The gallery didn\u2019t load'),
      h('p', {}, 'Check that the local server is running and try again.'),
      h('button', { class: 'btn btn-solid', type: 'button', onclick: () => location.reload() }, 'Try again'),
    ),
  );
}

function tidy(c) {
  const scenes = (c && Array.isArray(c.scenes) ? c.scenes : []).filter(
    (s) => s && typeof s.slug === 'string' && isLocal(s.frame),
  );
  for (const s of scenes)
    for (const k of ['film', 'thumb', 'thumbSm', 'preview']) if (s[k] && !isLocal(s[k])) s[k] = null;
  return { featured: c && c.featured, scenes };
}

async function boot() {
  initTooltips();
  try {
    const res = await (window.__catalog || fetch('catalog.json', { cache: 'no-cache' }));
    if (!res.ok) throw new Error(res.status + ' ' + res.statusText);
    catalog = tidy(await res.json());
  } catch (err) {
    fatal(err);
    return;
  }
  addEventListener('popstate', route);
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1500));
  idle(() => import('./viewer.js').catch(() => {}));
  route();
}

boot();
