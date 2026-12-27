// The language of the app's screens. English comes first; Korean is the other choice.
import { displayName } from '/src/items.js';
import { ko } from '/src/names.js';

export const LANG = localStorage.getItem('opencraft-language') === 'ko' ? 'ko' : 'en';
export const LOCALE = LANG === 'ko' ? 'ko-KR' : 'en-US';
/** Every text on screen is written in both languages where it is used. */
export const t = (english, korean) => (LANG === 'ko' ? korean : english);
export const itemName = name => (LANG === 'ko' ? ko(name) : displayName(name));

// The page itself is written in English and carries its Korean text in data attributes.
document.documentElement.lang = LANG;
if (LANG === 'ko') {
  for (const e of document.querySelectorAll('[data-ko]')) e.textContent = e.dataset.ko;
  for (const e of document.querySelectorAll('[data-ko-label]')) e.setAttribute(e.alt ? 'alt' : 'aria-label', e.dataset.koLabel);
  for (const e of document.querySelectorAll('[data-ko-hint]')) e.placeholder = e.dataset.koHint;
}
const other = document.getElementById('lang');
other.textContent = t('한국어', 'English');
other.lang = t('ko', 'en');
other.onclick = () => { localStorage.setItem('opencraft-language', t('ko', 'en')); location.reload(); };
