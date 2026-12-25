import farm from './farm.js';
import hollow from './hollow.js';
import mill from './mill.js';
import scrap from './scrap.js';

// `best` or `wins`: what it takes to open a map.
export const MAPS = [farm, hollow, mill, scrap];
export const isOpen = (map, save) => save.best >= (map.best ?? 0) && save.wins >= (map.wins ?? 0);
