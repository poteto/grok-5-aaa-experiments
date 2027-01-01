import { ON as LILY } from './lily.js';
import { padShading } from './lily-shade.js';
export default {
  materials(M) {
    if (LILY) padShading(M);
  },
};
