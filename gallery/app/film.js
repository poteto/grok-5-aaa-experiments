const once = (el, ev, ms = 4000) =>
  new Promise((res, rej) => {
    const end = (fn, v) => {
      clearTimeout(t);
      el.removeEventListener(ev, ok);
      el.removeEventListener('error', no);
      fn(v);
    };
    const ok = () => end(res),
      no = () => end(rej, new Error('The recording could not be played.'));
    const t = setTimeout(ok, ms);
    el.addEventListener(ev, ok);
    el.addEventListener('error', no);
  });

export async function mount(canvas, { film: src = '', length, fill = false } = {}) {
  if (!/^media\/[\w./-]+\.mp4$/.test(src) || src.includes('..')) throw new Error('No recording named.');
  const root = new URL('../', import.meta.url);
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.loop = true;
  // Kept in the page, out of sight, so the browser goes on decoding.
  v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
  document.body.append(v);
  const url = new URL(src, root).href;
  for (let i = 0; ; i++) {
    const loaded = once(v, 'loadeddata', 20000);
    const nudge = () => {
      if (v.readyState < 2) {
        const r = v.play();
        if (r)
          r.then(
            () => v.pause(),
            () => {},
          );
      }
    };
    v.addEventListener('loadedmetadata', nudge, { once: true });
    v.src = url;
    try {
      await loaded;
      if (v.videoWidth) break;
      throw new Error('The recording could not be played.');
    } catch (err) {
      if (i >= 2) throw err;
      await new Promise((res) => setTimeout(res, 800 * 2 ** i));
    }
  }

  const duration = Number(length) || v.duration;
  const g = canvas.getContext('2d', { alpha: false });
  let box = [0, 0, 0, 0];
  let frame = [innerWidth || v.videoWidth, innerHeight || v.videoHeight];
  const size = (w, h) => {
    frame = [w, h];
    const k = (fill ? Math.max : Math.min)(w / v.videoWidth, h / v.videoHeight),
      up = Math.min(2, 1 / k);
    canvas.width = Math.max(2, Math.round(w * up));
    canvas.height = Math.max(2, Math.round(h * up));
    const bw = v.videoWidth * k * up,
      bh = v.videoHeight * k * up;
    box = [(canvas.width - bw) / 2, (canvas.height - bh) / 2, bw, bh];
    g.fillStyle = '#000';
    g.fillRect(0, 0, canvas.width, canvas.height);
  };
  const paint = () => {
    if (v.readyState >= 2) g.drawImage(v, ...box);
  };
  size(innerWidth || v.videoWidth, innerHeight || v.videoHeight);

  let blocked = false;
  let t = 0,
    last = null,
    lastAt = 0,
    run = 0,
    idle = 0,
    rate = 1,
    seeking = null;
  const at = (x) => Math.min(Math.max(0, x), Math.max(0, v.duration - 0.02));
  let goal = 0;
  const near = () => Math.abs(v.currentTime - goal) < 0.004;
  const seek = (x) => {
    goal = at(x);
    if (seeking) return seeking;
    if (near()) {
      paint();
      return undefined;
    }
    seeking = (async () => {
      for (let i = 0; i < 20 && !near(); i++) {
        const done = once(v, 'seeked', 3000),
          to = goal;
        v.currentTime = to;
        await done.catch(() => {});
        paint();
        if (to === goal) break;
      }
      seeking = null;
    })();
    return seeking;
  };
  const stop = () => {
    clearTimeout(idle);
    run = 0;
    if (!v.paused) v.pause();
  };
  let stalled = null;
  const buffer = () => {
    if (stalled) return stalled;
    stalled = new Promise((res) => {
      const end = () => {
        clearTimeout(timer);
        v.removeEventListener('canplay', end);
        v.removeEventListener('error', end);
        stalled = null;
        paint();
        res();
      };
      const timer = setTimeout(end, 15000);
      v.addEventListener('canplay', end);
      v.addEventListener('error', end);
    });
    return stalled;
  };

  return {
    duration,
    setTime(x) {
      t = x;
    },
    resize(w, h) {
      size(w, h);
      paint();
    },
    setFill(on) {
      if (fill === !!on) return;
      fill = !!on;
      size(...frame);
      paint();
    },
    renderFrame() {
      const now = performance.now();
      const step = last == null ? 0 : t - last,
        gap = (now - lastAt) / 1000;
      if (step === 0) {
        if (last == null) last = t;
        if (!v.paused) {
          paint();
          return undefined;
        }
        return seek(t);
      }
      last = t;
      lastAt = now;
      const flows = step > 0 && step < 0.3 && gap < 0.3;
      run = flows ? run + 1 : 0;
      if (run < 3) {
        if (!v.paused) v.pause();
        return seek(t);
      }
      if (gap > 0.004) rate += (Math.min(4, Math.max(0.25, step / gap)) - rate) * 0.05;
      let drift = v.currentTime - t;
      if (drift > duration / 2) drift -= duration;
      else if (drift < -duration / 2) drift += duration;
      if (Math.abs(drift) > 0.35 && !v.seeking) v.currentTime = at(t);
      const want = Math.min(4, Math.max(0.25, rate * (1 - Math.max(-0.1, Math.min(0.1, drift)))));
      if (Math.abs(v.playbackRate - want) > 0.02) v.playbackRate = want;
      if (v.paused) {
        const r = v.play();
        if (r)
          r.catch((err) => {
            if (err && err.name === 'NotAllowedError') blocked = true;
          });
      }
      clearTimeout(idle);
      idle = setTimeout(stop, 300);
      paint();
      if (v.readyState < 3 && !v.seeking && !v.paused && !blocked) {
        clearTimeout(idle);
        return buffer();
      }
      return undefined;
    },
    rest() {
      stop();
      return seek(t);
    },
    pause: stop,
    get blocked() {
      return blocked;
    },
    unblock() {
      blocked = false;
      const r = v.play();
      if (r) r.catch(() => {});
    },
    stats: () => ({ frameMs: 0, filmTime: v.currentTime }),
    dispose() {
      stop();
      v.removeAttribute('src');
      v.load();
      v.remove();
    },
  };
}
