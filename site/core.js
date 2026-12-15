import { parse } from './vendor/smol-toml/parse.js';

const ACCESS = ['key', 'contact', 'soon'];
const FIELDS = ['slug', 'title', 'summary', 'topics', 'lang', 'endpoint', 'access', 'key', 'contact', 'license', 'pages', 'updated'];
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
// Endpoint and key end up in a shell command that visitors paste.
const ENDPOINT = /^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/[A-Za-z0-9._~\/-]*)?$/;
const KEY = /^[A-Za-z0-9._~+\/-]+=*$/;
const CONTACT = /^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/;

const bilingual = v => !!v && typeof v.en === 'string' && !!v.en && typeof v.de === 'string' && !!v.de;

function faults(w, topics, seen) {
  const bad = [];
  const need = (ok, what) => { if (!ok) bad.push(what); };
  for (const k of Object.keys(w)) need(FIELDS.includes(k), `unknown field ${k}`);
  need(SLUG.test(w.slug ?? ''), 'slug');
  need(!seen.has(w.slug), 'duplicate slug');
  need(bilingual(w.title), 'title');
  need(bilingual(w.summary), 'summary');
  need(Array.isArray(w.topics) && w.topics.length > 0 && w.topics.every(t => Object.hasOwn(topics, t)), 'topics');
  need(/^[a-z]{2}$/.test(w.lang ?? ''), 'lang');
  need(ACCESS.includes(w.access), 'access');
  need(w.access === 'soon' ? w.endpoint === undefined : ENDPOINT.test(w.endpoint ?? ''), 'endpoint');
  need(w.access === 'key' ? KEY.test(w.key ?? '') : w.key === undefined, 'key');
  need(w.access === 'contact' ? CONTACT.test(w.contact ?? '') : w.contact === undefined, 'contact');
  need(w.license === undefined || typeof w.license === 'string', 'license');
  need(w.pages === undefined || (Number.isInteger(w.pages) && w.pages > 0), 'pages');
  need(w.updated === undefined || (/^\d{4}-\d{2}-\d{2}$/.test(w.updated) && !Number.isNaN(Date.parse(w.updated))), 'updated');
  return bad;
}

// TOML dates arrive as Date objects; an unquoted 2026-12-01 becomes the plain string.
export function read(toml) {
  const data = parse(toml);
  for (const w of data.wikis ?? []) if (w.updated instanceof Date) w.updated = w.updated.toISOString();
  return validate(data);
}

export function validate(data) {
  const errors = [];
  const topics = {};
  for (const [k, v] of Object.entries(data.topics ?? {})) {
    if (SLUG.test(k) && bilingual(v)) topics[k] = v;
    else errors.push(`topic ${k}`);
  }
  // Count slugs first, so a duplicate drops the entry that comes later.
  const seen = new Set();
  const wikis = [];
  for (const w of data.wikis ?? []) {
    const bad = faults(w, topics, seen);
    if (bad.length) errors.push(`${w.slug}: ${bad.join(', ')}`);
    else { seen.add(w.slug); wikis.push(w); }
  }
  return { topics, wikis, errors };
}

const fold = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function select(wikis, topics, state, lang) {
  const words = fold(state.q).split(/\s+/).filter(Boolean);
  const any = (wanted, has) => !wanted.length || wanted.some(v => has.includes(v));
  const byName = (a, b) => a.title[lang].localeCompare(b.title[lang], lang);
  return wikis.filter(w => {
    if (!any(state.topic, w.topics) || !any(state.lang, [w.lang]) || !any(state.access, [w.access])) return false;
    const text = fold([w.slug, w.title.en, w.title.de, w.summary.en, w.summary.de,
      ...w.topics.flatMap(t => [topics[t].en, topics[t].de])].join(' '));
    return words.every(x => text.includes(x));
  }).sort(byName);
}

export function parseState(query, { wikis, topics }) {
  const p = new URLSearchParams(query);
  const known = { topic: Object.keys(topics), lang: wikis.map(w => w.lang), access: ACCESS };
  const list = k => (p.get(k) ?? '').split(',').filter(v => known[k].includes(v));
  return {
    q: p.get('q') ?? '', topic: list('topic'), lang: list('lang'), access: list('access'),
  };
}

export function toQuery(s) {
  const p = new URLSearchParams();
  if (s.q) p.set('q', s.q);
  for (const k of ['topic', 'lang', 'access']) if (s[k].length) p.set(k, s[k].join(','));
  const q = p.toString();
  return q && '?' + q;
}

export const command = w =>
  `claude mcp add --transport http ${w.slug} ${w.endpoint} --header "Authorization: Bearer ${w.key ?? 'YOUR_KEY'}"`;
