import { chain } from './chain.js';
import '../vforge/load/prime-work.js';

if (typeof WebGL2RenderingContext === 'function') {
  const P = WebGL2RenderingContext.prototype,
    put = P.shaderSource;
  P.shaderSource = function (sh, s) {
    let o = s;
    try {
      o = chain(s).o;
    } catch (e) {
      o = s;
    }
    return put.call(this, sh, o);
  };
}
