//
//
import { GI } from './state.js';

//
//
//
export const MK = { gain: 1.8, grey: 0.6, cool: 1, air: 1.6, falls: 1.5, on: 1 };
//
const back = () => 1 / Math.max(0.25 + (0.75 * Math.max(GI.K.sky, 0.3)) / 0.7, 0.5);
const W = /*wgsl*/ `
fn giMedia(p: vec3f, old: vec3f) -> vec3f {
  let k = giU[21];
  let e = mix(old, ambient(p + vec3f(0.0, 4.0, 0.0), vec3f(0.0, 1.0, 0.0)), 0.7) * k.x;
  let y = vec3f(dot(e, vec3f(0.2126, 0.7152, 0.0722)));
  return mix(e, y * mix(vec3f(1.0), vec3f(0.82, 1.0, 1.35), k.z), k.y);
}
fn giAirK() -> f32 { return select(1.0, giU[21].w, giU[21].w > 0.0); }
fn giFallK() -> f32 { return giAirK() * select(1.0, giU[62].x, giU[62].x > 0.0); }
`;
//
const put = () => {
  const b = back();
  GI.U[248] = MK.on ? MK.falls : 1;
  GI.U.set(MK.on ? [MK.gain * b, MK.grey, MK.cool, MK.air * b] : [MK.gain, 0.7, 1, 1], 84);
};
export default {
  patch(s, l, swap) {
    let hit = false;
    const R = (a, b, tag) => {
      if (typeof a === 'string' ? s.includes(a) : a.test(s)) {
        s = swap(s, a, b, 'media.' + tag);
        hit = true;
      }
    };
    R(
      'let amb = mix(groundAmbient(p, up, up), fieldE(F, up), 0.35);',
      'let amb = giMedia(lp, mix(groundAmbient(p, up, up), fieldE(F, up), 0.35));',
      'river',
    );
    R(
      'o.amb = vec4f(mix(groundAmbient(i.a.xyz, up, up), fieldE(F, up), 0.35), 0.0);',
      'o.amb = vec4f(giMedia(i.a.xyz, mix(groundAmbient(i.a.xyz, up, up), fieldE(F, up), 0.35)), 0.0);',
      'river2',
    );
    R(
      'o.amb = vec4f(mix(groundAmbient(lp, up, up), ambient(lp, up), 0.35), wSun(lp));',
      'o.amb = vec4f(giMedia(lp, mix(groundAmbient(lp, up, up), ambient(lp, up), 0.35)), wSun(lp));',
      'river3',
    );
    R(
      'let amb = ambient(lp, vec3f(0.0, 1.0, 0.0));',
      'let amb = giMedia(lp, ambient(lp, vec3f(0.0, 1.0, 0.0)));',
      'spray',
    );
    R(
      'let amb = ambient(lp, up); let sh = wSun(lp);',
      'let amb = giMedia(lp, ambient(lp, up)); let sh = wSun(lp);',
      'far',
    );
    //
    R(
      /let FA = (ambientAvg\w*\(p\)); let FD = (\(fieldE\w*\(F, vec3f\(0\.0, 1\.0, 0\.0\)\) - fieldE\w*\(F, vec3f\(0\.0, -1\.0, 0\.0\)\)\) \* 0\.75);/,
      'let FA = $1 * giAirK(); let FD = $2 * giAirK();',
      'plume',
    );
    R('base = (ambientAvg(C) * 1.3 +', 'base = (ambientAvg(C) * 1.3 * giAirK() +', 'wisp');
    R('(ambientAvg(c) * 1.6 + cqWhite', '(ambientAvg(c) * 1.6 * giAirK() + cqWhite', 'chimney');
    //
    R(
      'let ambU = fieldE(F, vec3f(0, 1, 0)); let ambM = fieldM(F);',
      'let ambU = fieldE(F, vec3f(0, 1, 0)) * giAirK(); let ambM = fieldM(F) * giAirK();',
      'fx',
    );
    R('let amb = ambientAvg(A.xyz);', 'let amb = ambientAvg(A.xyz) * giAirK();', 'grains');
    //
    R(
      'let gcF = field(p); let gcE = fieldE(gcF, dir); let gcM = fieldM(gcF);',
      'let gcF = field(p); let gcE = fieldE(gcF, dir) * giFallK(); let gcM = fieldM(gcF) * giFallK();',
      'falls',
    );
    R(
      'let gcA = ambientAvg(p + n * 10.0) * fu.l.y;',
      'let gcA = ambientAvg(p + n * 10.0) * fu.l.y * giAirK();',
      'cfalls',
    );
    R(
      'fn tAmb(p: vec3f) -> vec3f { let a = ambientAvg(p + vec3f(0.0, 4.0, 0.0));',
      'fn tAmb(p: vec3f) -> vec3f { let a = ambientAvg(p + vec3f(0.0, 4.0, 0.0)) * giAirK();',
      'torrent',
    );
    return hit ? s + W : s;
  },
  prepareLight() {
    put();
  },
  init() {
    GI.MK = MK;
    return { frameUniform: put };
  },
};
