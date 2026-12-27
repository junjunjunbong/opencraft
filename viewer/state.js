// What every part of the viewer looks at. app.js fills it and calls changed() after each change.
import { t } from './lang.js';

export const S = {
  B: null,          // the open build
  player: { mode: 'creative', items: {}, source: null, strangers: [] },
  view: 'all', level: 0, step: 0, off: new Set(), ghost: true,
  steps: [], placedAt: null, sim: null,
};
const listeners = new Map();
export const on = (name, fn) => { if (!listeners.has(name)) listeners.set(name, []); listeners.get(name).push(fn); };
export const emit = (name, value) => { for (const f of listeners.get(name) || []) f(value); };
export const survival = () => S.player.mode === 'survival';
export const partOn = i => !S.off.has(S.B.parts[i]);
/** Layer names count from the ground: the first layer above it is 1. */
export const layerName = y => { if (!S.B.kinds.includes('terrain')) return t(`Layer ${y + 1}`, `${y + 1}층`); const n = y + S.B.origin[1]; return n > 0 ? t(`Layer ${n}`, `${n}층`) : n === 0 ? t('Ground', '지면') : t(`${-n} below ground`, `지하 ${-n}층`); };
