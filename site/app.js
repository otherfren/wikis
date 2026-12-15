import { read, select, parseState, toQuery, command } from './core.js';

const TEXT = {
  en: {
    other: 'Deutsch', search: 'Search', topic: 'Topic', lang: 'Language', access: 'API key',
    key: 'Public', contact: 'On request', soon: 'Not online yet', ask: 'Ask the admin for a key',
    pages: n => `${n} pages`, copy: 'Copy', copied: 'Copied', copyFailed: 'Select it',
    none: 'No wiki found.', failed: 'The list could not be loaded.',
  },
  de: {
    other: 'English', search: 'Suche', topic: 'Thema', lang: 'Sprache', access: 'API-Key',
    key: 'Öffentlich', contact: 'Auf Anfrage', soon: 'Noch nicht online', ask: 'Key beim Admin anfragen',
    pages: n => `${n} Seiten`, copy: 'Kopieren', copied: 'Kopiert', copyFailed: 'Bitte markieren',
    none: 'Kein Wiki gefunden.', failed: 'Die Liste konnte nicht geladen werden.',
  },
};

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...children);
  return n;
};
const saved = () => { try { return localStorage.getItem('mr-lang'); } catch { return null; } };

let lang = saved() ?? (navigator.language?.startsWith('de') ? 'de' : 'en');
if (!TEXT[lang]) lang = 'en';
let t, data, state, failed = false;

const label = (facet, v) => facet === 'topic' ? data.topics[v][lang]
  : facet === 'lang' ? new Intl.DisplayNames([lang], { type: 'language' }).of(v) : t[v];

function commandLine(w) {
  const code = el('code', { textContent: command(w) });
  const button = el('button', { type: 'button', textContent: t.copy });
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      button.textContent = t.copied;
    } catch {
      getSelection().selectAllChildren(code);
      button.textContent = t.copyFailed;
    }
    setTimeout(() => { button.textContent = t.copy; }, 1800);
  };
  return el('div', { className: 'command' }, code, button);
}

function panel(w) {
  const facts = [label('lang', w.lang), ...w.topics.map(x => label('topic', x))];
  if (w.pages) facts.push(t.pages(w.pages.toLocaleString(lang)));
  if (w.updated) facts.push(new Date(w.updated).toLocaleDateString(lang, { dateStyle: 'medium', timeZone: 'UTC' }));
  if (w.license) facts.push(w.license);
  if (w.access === 'soon') facts.push(t.soon);
  const n = el('article', {}, el('h2', { textContent: w.title[lang] }), el('p', { textContent: w.summary[lang] }),
    el('div', { className: 'facts' }, ...facts.map(f => el('span', { textContent: f }))));
  if (w.access !== 'soon') n.append(commandLine(w));
  if (w.contact) n.append(el('a', { href: w.contact, textContent: t.ask, rel: 'noopener noreferrer' }));
  return n;
}

function facets() {
  $('facets').replaceChildren(...['topic', 'lang', 'access'].map(facet => {
    const values = [...new Set(data.wikis.flatMap(w => facet === 'topic' ? w.topics : [w[facet]]))];
    values.sort((a, b) => label(facet, a).localeCompare(label(facet, b), lang));
    return el('fieldset', {}, el('legend', { textContent: t[facet] }), ...values.map(v => {
      const box = el('input', { type: 'checkbox', checked: state[facet].includes(v) });
      box.onchange = () => {
        state[facet] = box.checked ? [...state[facet], v] : state[facet].filter(x => x !== v);
        list();
      };
      return el('label', {}, box, label(facet, v));
    }));
  }));
}

function list() {
  history.replaceState(null, '', location.pathname + toQuery(state));
  const found = select(data.wikis, data.topics, state, lang);
  $('panels').replaceChildren(...found.length ? found.map(panel) : [el('p', { textContent: t.none })]);
}

function show() {
  t = TEXT[lang];
  document.documentElement.lang = lang;
  $('lang').textContent = t.other;
  $('q').placeholder = $('q').ariaLabel = t.search;
  $('filters').hidden = failed;
  if (failed) $('panels').replaceChildren(el('p', { textContent: t.failed }));
  else { facets(); list(); }
}

$('lang').onclick = () => {
  lang = lang === 'de' ? 'en' : 'de';
  try { localStorage.setItem('mr-lang', lang); } catch { }
  show();
};
$('q').oninput = () => { state.q = $('q').value; list(); };

try {
  const res = await fetch('wikis.toml', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`status=${res.status}`);
  data = read(await res.text());
  for (const e of data.errors) console.error(`wikis.toml: ${e}`);
  state = parseState(location.search, data);
  $('q').value = state.q;
} catch (e) {
  console.error(e);
  failed = true;
}
show();
