import '../finetex/early.js';
import { splice } from './core/splice.js';

if (typeof WebGL2RenderingContext === 'function') {
  const P = WebGL2RenderingContext.prototype,
    put = P.shaderSource;
  P.shaderSource = function (sh, s) {
    return put.call(this, sh, splice(s));
  };
}
