import { read, select, parseState, toQuery, command, layout, EMPTY, SORTS } from './core.js';

const TEXT = {
  en: {
    title: 'Wikis your AI agent can read - MoltRepublic.ai',
    langButton: 'Deutsch', dark: 'Dark', light: 'Light',
    name: 'Name', pages: 'Size', updated: 'Last change',
    topic: 'Topic', lang: 'Language', access: 'API key',
    key: 'Public', contact: 'Ask the admin', soon: 'Not online yet',
    factKey: 'Public key', factContact: 'Key from the admin', factSoon: 'Not online yet',
    count: (n, all) => n === all ? `${all} ${all === 1 ? 'wiki' : 'wikis'}` : `${n} of ${all} wikis`,
    none: 'No wiki matches these filters.', empty: 'No wikis are listed yet.',
    nPages: n => `${n} pages`, changed: d => `Changed ${d}`, license: l => `License ${l}`,
    forClaude: 'Command for Claude Code', address: 'Address', apiKey: 'API key',
    ask: 'This wiki needs a key. Ask its admin for one, then put it in place of YOUR_KEY.', askLink: 'Contact the admin',
    later: 'This wiki is announced. Its address and key will appear here once it is online.',
    copy: 'Copy', copied: 'Copied', copyFailed: 'Select it',
    failed: 'The list could not be loaded. Reload the page to try again.',
  },
  de: {
    title: 'Wikis, die dein KI-Agent lesen kann - MoltRepublic.ai',
    skip: 'Zu den Wikis springen', h1: 'Wikis, die dein KI-Agent lesen kann',
    lede: 'Jedes Wiki ist eine Sammlung verlinkter Seiten zu einem Thema. Verbinde deinen Agenten per MCP, dann kann er die Seiten durchsuchen und ihren Links folgen. Vorerst kostenlos.',
    search: 'Wikis suchen', sort: 'Sortieren nach', reset: 'Filter löschen',
    guideTitle: 'Ein Wiki einbinden',
    guideIntro: 'MCP ist das Protokoll, über das KI-Agenten externe Werkzeuge erreichen. Jedes Wiki ist ein eigener MCP-Server, du fügst also die hinzu, die du brauchst.',
    keyTitle: 'Key besorgen', keyText: 'Jedes Wiki braucht einen API-Key. Manche zeigen ihn öffentlich in ihrem Eintrag, bei den anderen fragst du den Admin des Wikis.',
    claudeText: 'Öffne oben ein Wiki, kopiere den Befehl und führe ihn im Terminal aus. Er sieht so aus:',
    otherTitle: 'Andere MCP-Clients', otherText: 'Füge einen entfernten Server hinzu, mit dem Transport "Streamable HTTP", der Adresse des Wikis und diesem Header:',
    useTitle: 'Deinen Agenten fragen', useText: 'Bitte ihn, etwas im Wiki nachzuschlagen. Diese Werkzeuge nutzt er am häufigsten:',
    tSearch: 'findet Textstellen per Stichwort', tGet: 'liest eine ganze Seite', tLinks: 'zeigt, wie eine Seite mit anderen zusammenhängt', tNeighbors: 'sammelt die Seiten rund um eine Seite',
    privacy: 'Dein Agent spricht direkt mit dem Server des Wikis. Dessen Betreiber kann deine IP-Adresse und deine Suchanfragen sehen.',
    software: 'Eigenen Wiki-Server mit lexikant betreiben', raw: 'Diese Liste als TOML',
    langButton: 'English', dark: 'Dunkel', light: 'Hell',
    name: 'Name', pages: 'Größe', updated: 'Letzte Änderung',
    topic: 'Thema', lang: 'Sprache', access: 'API-Key',
    key: 'Öffentlich', contact: 'Admin fragen', soon: 'Noch nicht online',
    factKey: 'Öffentlicher Key', factContact: 'Key vom Admin', factSoon: 'Noch nicht online',
    count: (n, all) => n === all ? `${all} ${all === 1 ? 'Wiki' : 'Wikis'}` : `${n} von ${all} Wikis`,
    none: 'Kein Wiki passt zu diesen Filtern.', empty: 'Noch sind keine Wikis eingetragen.',
    nPages: n => `${n} Seiten`, changed: d => `Geändert ${d}`, license: l => `Lizenz ${l}`,
    forClaude: 'Befehl für Claude Code', address: 'Adresse', apiKey: 'API-Key',
    ask: 'Dieses Wiki braucht einen Key. Frag den Admin danach und setze ihn anstelle von YOUR_KEY ein.', askLink: 'Admin kontaktieren',
    later: 'Dieses Wiki ist angekündigt. Adresse und Key stehen hier, sobald es online ist.',
    copy: 'Kopieren', copied: 'Kopiert', copyFailed: 'Bitte markieren',
    failed: 'Die Liste konnte nicht geladen werden. Lade die Seite neu.',
  },
};

const $ = id => document.getElementById(id);
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { } } };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const systemDark = matchMedia('(prefers-color-scheme: dark)');
const SVG = 'http://www.w3.org/2000/svg';

function el(tag, props = {}, ...children) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...children);
  return n;
}
function svg(tag, attrs = {}, ...children) {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...children);
  return n;
}

for (const n of document.querySelectorAll('[data-t]')) TEXT.en[n.dataset.t] = n.textContent;

let lang = store.get('mr-lang') ?? (navigator.language?.startsWith('de') ? 'de' : 'en');
if (!TEXT[lang]) lang = 'en';
let t = TEXT[lang];
let data = null, state = { ...EMPTY }, entries = new Map(), graph = null, frame = 0;

const languageName = code => new Intl.DisplayNames([lang], { type: 'language' }).of(code);
const label = (facet, v) => facet === 'topic' ? data.topics[v][lang] : facet === 'lang' ? languageName(v) : t[v];
const has = (w, facet, v) => facet === 'topic' ? w.topics.includes(v) : w[facet] === v;

function copyField(title, value) {
  const button = el('button', { type: 'button', textContent: t.copy, ariaLabel: `${t.copy}: ${title}` });
  const code = el('code', { textContent: value });
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(value);
      button.textContent = t.copied;
    } catch {
      getSelection().selectAllChildren(code);
      button.textContent = t.copyFailed;
    }
    setTimeout(() => { button.textContent = t.copy; }, 1800);
  };
  return el('div', { className: 'field' }, el('span', { textContent: title }), el('div', { className: 'copy' }, code, button));
}

function entry(w) {
  const facts = [languageName(w.lang), ...w.topics.map(x => data.topics[x][lang])];
  if (w.pages) facts.push(t.nPages(w.pages.toLocaleString(lang)));
  if (w.updated) facts.push(t.changed(new Date(w.updated).toLocaleDateString(lang, { dateStyle: 'medium', timeZone: 'UTC' })));
  if (w.license) facts.push(t.license(w.license));
  facts.push({ key: t.factKey, contact: t.factContact, soon: t.factSoon }[w.access]);

  const body = el('div', { className: 'body' });
  if (w.access === 'soon') body.append(el('p', { textContent: t.later }));
  else {
    if (w.access === 'contact') body.append(el('p', {}, t.ask + ' ', el('a', { href: w.contact, textContent: t.askLink, rel: 'noopener noreferrer' })));
    body.append(copyField(t.forClaude, command(w)), copyField(t.address, w.endpoint));
    if (w.key) body.append(copyField(t.apiKey, w.key));
  }
  const n = el('details', { className: 'entry', id: w.slug },
    el('summary', {}, el('h2', { textContent: w.title[lang] }), el('p', { textContent: w.summary[lang] }),
      el('div', { className: 'facts' }, ...facts.map(f => el('span', { textContent: f })))), body);
  n.onmouseenter = () => heat(w.slug);
  n.onmouseleave = () => heat(null);
  return n;
}

function toggle(facet, v) {
  const on = state[facet].includes(v);
  update({ [facet]: on ? state[facet].filter(x => x !== v) : [...state[facet], v] });
}

function buildFacets() {
  $('facets').replaceChildren(...['topic', 'lang', 'access'].flatMap(facet => {
    const values = [...new Set(data.wikis.flatMap(w => facet === 'topic' ? w.topics : [w[facet]]))];
    // A filter every wiki passes would do nothing.
    if (values.every(v => data.wikis.every(w => has(w, facet, v)))) return [];
    values.sort((a, b) => label(facet, a).localeCompare(label(facet, b), lang));
    return [el('fieldset', {}, el('legend', { textContent: t[facet] }), el('div', { className: 'choices' }, ...values.map(v => {
      const b = el('button', { type: 'button', textContent: label(facet, v) });
      b.dataset.facet = facet; b.dataset.value = v;
      b.onclick = () => toggle(facet, v);
      return b;
    })))];
  }));
}

function buildGraph() {
  cancelAnimationFrame(frame);
  const [W, H] = innerWidth <= 480 ? [360, 340] : innerWidth <= 860 ? [640, 340] : [460, 440];
  const g = layout(data.wikis, data.topics, W, H);
  const lines = g.edges.map(([a, b]) => ({ a, b, node: svg('line') }));
  const groups = g.nodes.map(n => {
    let node;
    if (n.topic) {
      node = svg('g', { class: 'topic' }, svg('text'));
      node.firstChild.textContent = data.topics[n.topic][lang];
      node.onclick = () => toggle('topic', n.topic);
    } else {
      const r = n.wiki.pages ? Math.min(15, 4 + Math.log2(n.wiki.pages) * .8) : 8;
      const name = n.wiki.title[lang];
      node = svg('g', { class: 'wiki' }, svg('circle', { r }), svg('text', { y: r + 17 }));
      node.lastChild.textContent = name.length > 24 ? name.slice(0, 23) + '…' : name;
      node.onclick = () => open(n.wiki.slug);
      node.onmouseenter = () => heat(n.wiki.slug);
      node.onmouseleave = () => heat(null);
    }
    return { n, node };
  });
  $('map').replaceChildren(svg('svg', { viewBox: `0 0 ${W} ${H}` }, ...lines.map(l => l.node), ...groups.map(x => x.node)));
  graph = { lines, groups };
  const draw = () => {
    for (const { a, b, node } of lines) {
      node.setAttribute('x1', a.x); node.setAttribute('y1', a.y); node.setAttribute('x2', b.x); node.setAttribute('y2', b.y);
    }
    for (const { n, node } of groups) node.setAttribute('transform', `translate(${n.x} ${n.y})`);
  };
  if (calm.matches) { while (g.step()); draw(); return; }
  const tick = () => {
    let more = true;
    for (let i = 0; i < 3 && more; i++) more = g.step();
    draw();
    if (more) frame = requestAnimationFrame(tick);
  };
  tick();
}

function heat(slug) {
  for (const { a, node } of graph.lines) node.classList.toggle('hot', a.wiki.slug === slug);
  for (const { n, node } of graph.groups) node.classList.toggle('hot', !!slug && n.wiki?.slug === slug);
}

function open(slug) {
  const n = entries.get(slug);
  if (!n) return;
  if (!n.isConnected) update({ ...EMPTY, sort: state.sort });
  n.open = true;
  history.replaceState(null, '', location.pathname + toQuery(state) + '#' + slug);
  n.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'center' });
}

function render() {
  const found = select(data.wikis, data.topics, state, lang);
  const shown = new Set(found.map(w => w.slug));
  const before = new Map([...entries].filter(([, n]) => n.isConnected).map(([s, n]) => [s, n.getBoundingClientRect().top]));
  $('entries').replaceChildren(...found.map(w => entries.get(w.slug)));
  if (!calm.matches) for (const [s, n] of entries) {
    if (!n.isConnected) continue;
    const moved = before.has(s) ? before.get(s) - n.getBoundingClientRect().top : 0;
    if (moved) n.animate([{ transform: `translateY(${moved}px)` }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
    else if (!before.has(s) && before.size) n.animate([{ opacity: 0 }, { opacity: 1 }], 260);
  }
  $('count').textContent = !data.wikis.length ? t.empty : found.length ? t.count(found.length, data.wikis.length) : t.none;
  $('reset').hidden = !(state.q || state.topic.length || state.lang.length || state.access.length);
  for (const b of $('facets').querySelectorAll('button')) b.ariaPressed = String(state[b.dataset.facet].includes(b.dataset.value));
  const topics = new Set(found.flatMap(w => w.topics));
  for (const { a, node } of graph.lines) node.classList.toggle('off', !shown.has(a.wiki.slug));
  for (const { n, node } of graph.groups) {
    node.classList.toggle('off', n.topic ? !topics.has(n.topic) : !shown.has(n.wiki.slug));
    if (n.topic) node.classList.toggle('on', state.topic.includes(n.topic));
  }
}

function update(patch) {
  state = { ...state, ...patch };
  if ($('q').value !== state.q) $('q').value = state.q;
  $('sort').value = state.sort;
  history.replaceState(null, '', location.pathname + toQuery(state));
  render();
}

const isDark = () => (document.documentElement.dataset.theme ?? (systemDark.matches ? 'dark' : 'light')) === 'dark';
const themeLabel = () => { $('theme').textContent = isDark() ? t.light : t.dark; };

function speak() {
  t = TEXT[lang];
  document.documentElement.lang = lang;
  document.title = t.title;
  for (const n of document.querySelectorAll('[data-t]')) n.textContent = t[n.dataset.t];
  $('lang').textContent = t.langButton;
  $('lang').lang = lang === 'de' ? 'en' : 'de';
  themeLabel();
  if (!data) return;
  const wasOpen = new Set([...entries].filter(([, n]) => n.open).map(([s]) => s));
  entries = new Map(data.wikis.map(w => [w.slug, entry(w)]));
  for (const s of wasOpen) entries.get(s).open = true;
  $('sort').replaceChildren(...SORTS.map(s => el('option', { value: s, textContent: t[s] })));
  $('sort').value = state.sort;
  buildFacets();
  buildGraph();
  render();
}

$('lang').onclick = () => { lang = lang === 'de' ? 'en' : 'de'; store.set('mr-lang', lang); speak(); };
$('theme').onclick = () => {
  const next = isDark() ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  store.set('mr-theme', next);
  themeLabel();
};
systemDark.addEventListener('change', themeLabel);
$('q').oninput = e => update({ q: e.target.value });
$('sort').onchange = e => update({ sort: e.target.value });
$('reset').onclick = () => { update({ ...EMPTY, sort: state.sort }); $('q').focus(); };
for (const w of [480, 860]) matchMedia(`(max-width: ${w}px)`).addEventListener('change', () => { if (data) { buildGraph(); render(); } });
addEventListener('hashchange', () => open(location.hash.slice(1)));

$('controls').hidden = false;
speak();
try {
  const res = await fetch('wikis.toml', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`status=${res.status}`);
  data = read(await res.text());
  for (const e of data.errors) console.error(`wikis.toml: ${e}`);
  state = parseState(location.search, data);
  $('q').value = state.q;
  $('workspace').hidden = false;
  speak();
  if (location.hash) open(location.hash.slice(1));
} catch (e) {
  console.error(e);
  $('problem').dataset.t = 'failed';
  $('problem').textContent = t.failed;
  $('problem').hidden = false;
}
