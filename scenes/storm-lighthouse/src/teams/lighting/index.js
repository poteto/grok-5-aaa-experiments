import { TRANSPORT_KNOBS, FIELD_VECS } from './transport.js';
import { GIL_KNOBS } from '../../gil/shade.wgsl.js';
export default { modules: [], disable: [], knobs: { ...TRANSPORT_KNOBS, ...GIL_KNOBS }, fieldSize: FIELD_VECS };
