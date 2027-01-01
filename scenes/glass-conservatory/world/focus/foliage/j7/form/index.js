import { specimen } from '../bot.js';

export default specimen({ slot: 'form', swapFile: () => import('./swap.js') });
