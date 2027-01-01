import { specimen } from '../bot.js';

export default specimen({ slot: 'fern', swapFile: () => import('./swap.js') });
