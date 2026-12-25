// Two languages. The English sentence is the key; js/sk.js holds the Slovak one.
const want = new URLSearchParams(location.search).get('lang');
let kept = null; try { kept = localStorage.getItem('lang'); } catch { /* private mode */ }
export const LANG = ['en', 'sk'].includes(want) ? want : kept ?? ((navigator.languages ?? [navigator.language]).find(l => /^(en|sk|cs)/i.test(l)) ?? 'en').replace(/^(sk|cs).*/i, 'sk').slice(0, 2);
export const sk = LANG === 'sk', missing = new Set();
export const { SK, TOWNS } = sk ? await import('./sk.js') : { SK: {}, TOWNS: {} };   // only Slovak visitors download it
export function setLang(l) {
  try { localStorage.setItem('lang', l); } catch { /* private mode */ }
  const u = new URL(location.href); u.searchParams.delete('lang'); if (l !== 'en' || kept === null) u.searchParams.set('lang', l);
  if (u.href === location.href) location.reload(); else { history.replaceState(null, '', u); location.reload(); }
}

/** Translate a sentence and fill in its {blanks}. */
export function t(s, v) {
  let q = s; if (sk && s) { q = SK[s]; if (q === undefined) { if (/[a-z]/i.test(s)) missing.add(s); q = s; } }
  return v ? q.replace(/\{(\w+)\}/g, (_, k) => v[k]).replace(/(\d) (km\/h)/g, '$1\u00a0$2') : q;
}

// ---- Numbers ----
export const nf = (x, d = 0) => x.toLocaleString(sk ? 'sk' : 'en', { maximumFractionDigits: d });
// Slovak forms: 1, 2 to 4, fraction, 5 and more
const NOUNS = {
  million: ['milión', 'milióny', 'milióna', 'miliónov'], billion: ['miliarda', 'miliardy', 'miliardy', 'miliárd'], trillion: ['bilión', 'bilióny', 'bilióna', 'biliónov'],
  year: ['rok', 'roky', 'roka', 'rokov'], month: ['mesiac', 'mesiace', 'mesiaca', 'mesiacov'], week: ['týždeň', 'týždne', 'týždňa', 'týždňov'], day: ['deň', 'dni', 'dňa', 'dní'], hour: ['hodina', 'hodiny', 'hodiny', 'hodín'],
  person: ['človek', 'ľudia', 'človeka', 'ľudí', 'people'], death: ['obeť', 'obete', 'obete', 'obetí'], kiloton: ['kilotona', 'kilotony', 'kilotony', 'kiloton'], megaton: ['megatona', 'megatony', 'megatony', 'megaton'], time: ['raz', 'razy', 'razu', 'ráz'],
};
const form = (n, w) => NOUNS[w][!Number.isInteger(n) ? 2 : n === 1 ? 0 : n > 1 && n < 5 ? 1 : 3];
function round(x) {
  if (x < 1000) return [Number(Number(x.toPrecision(2)).toFixed(2)), null];
  const p = 10 ** (Math.floor(Math.log10(x)) - 1); x = Math.round(x / p) * p;
  for (const [k, w] of [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million']]) if (x >= k) return [Number((x / k).toFixed(1)), w];
  return [x, null];
}
/** Two significant digits, in words above a million. */
export const sig = x => { const [n, w] = round(x); return !w ? nf(n, 2) : `${nf(n, 1)} ${sk ? form(n, w) : w}`; };
/** A rounded number with its noun: "25,000 years", "3,3 milióna rokov". */
export function count(x, noun) {
  const [n, w] = round(x);
  if (!sk) return `${sig(x)} ${noun === 'person' ? (n === 1 && !w ? 'person' : 'people') : noun + (n === 1 && !w ? '' : 's')}`;
  return `${sig(x)} ${w ? NOUNS[noun][3] : form(n, noun)}`;
}
export const dist = m => m < 9.5 ? `${nf(m, m < 0.095 ? 2 : 1)}\u00a0m` : m < 1000 ? `${nf(Number(m.toPrecision(2)))}\u00a0m` : m < 1e4 ? `${nf(m / 1000, 1)}\u00a0km` : m < 1e8 ? `${nf(Number((m / 1000).toPrecision(m < 1e7 ? 5 : 3)))}\u00a0km` : `${sig(m / 1000)}\u00a0km`;
export const time = s => s < 1 ? `${nf(s, 1)}\u00a0s` : s < 90 ? `${nf(s)}\u00a0s` : s < 5400 ? `${nf(s / 60)}\u00a0min` : `${nf(s / 3600, 1)}\u00a0h`;
const DAY = 86400, YEAR = 365.25 * DAY;
/** Any length of time, in the unit people would use. */
export const span = s => s < 5400 ? time(s) : s < 1.6 * DAY ? count(Math.round(s / 3600), 'hour') : s < 13 * DAY ? count(Math.round(s / DAY), 'day') : s < 55 * DAY ? count(Math.round(s / DAY / 7), 'week') : s < 1.6 * YEAR ? count(Math.round(s / YEAR * 12), 'month') : count(Math.max(2, s < 100 * YEAR ? Math.round(s / YEAR) : s / YEAR), 'year');
export const monthYear = d => d.toLocaleDateString(sk ? 'sk' : 'en', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Translate the fixed text of the page. */
export function translatePage(root = document.body) {
  document.documentElement.lang = LANG; if (!sk) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
  for (const n of nodes) { const s = n.data.trim(); if (!s || !/[a-z]{2}/i.test(s) || /SCRIPT|NOSCRIPT|STYLE/.test(n.parentNode.nodeName)) continue; n.data = n.data.replace(s, () => t(s.replace(/\s+/g, ' '))); }
  for (const e of root.querySelectorAll('[aria-label], [placeholder], [title]')) for (const a of ['aria-label', 'placeholder', 'title']) if (e.hasAttribute(a)) e.setAttribute(a, t(e.getAttribute(a)));
  document.title = t(document.title);
}
