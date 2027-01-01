const K = (globalThis.__vfframeKeep = { on: false, stand: { shadows() {}, fill() {}, infos: null, off: false } });
export function installKeep(r, ctl) {
  const S = r.save;
  if (!S || S.idle || !S.use || !S.use.fixed) {
    ctl.report = 'none';
    return;
  }
  const F = S.report && S.report.fixed;
  if (!F || typeof F !== 'object') {
    ctl.report = 'not running';
    if (r.settings.evLight && K.patched)
      ctl.fail('the fixed light layout did not start' + (typeof F === 'string' && F !== 'none' ? ': ' + F : ''));
    return;
  }
  const rep = (ctl.report = {
    get programs() {
      return F.programs;
    },
    get fallback() {
      return F.fallback;
    },
    get failed() {
      return F.failed;
    },
    layouts: F.layouts,
    plain: [],
  });
  let n = 0;
  const render = r.renderV2;
  r.renderV2 = function (scene, cam, o, ...more) {
    const out = render.call(this, scene, cam, o, ...more);
    if (scene === this.scene && !(o && o.probe) && !this._probeCapture && ++n === 30) {
      try {
        const plain = new Set();
        let fixed = 0;
        for (const p of r.programs.cache.values()) {
          if (!p || !/^main:/.test(p.name || '') || !p.ready) continue;
          if (p._gltFixed) fixed++;
          else if (
            p.fsSrc &&
            /sampleLight\(|engineGetLight/.test(p.fsSrc.source || '') &&
            !(p.defines && p.defines.ENG_FINE)
          )
            plain.add(p.name.split(':')[1]);
        }
        rep.plain = [...plain];
        if (!fixed && !F.programs && plain.size && ctl.on()) ctl.fail('no shader draws with the fixed light layout');
      } catch (e) {}
    }
    return out;
  };
}
