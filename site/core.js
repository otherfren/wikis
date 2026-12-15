import { parse } from './vendor/smol-toml/parse.js';

export const EMPTY = { q: '', topic: [], lang: [], access: [], sort: 'name' };
export const SORTS = ['name', 'pages', 'updated'];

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
  const desc = f => (a, b) => (a[f] === undefined) - (b[f] === undefined)
    || (a[f] < b[f] ? 1 : a[f] > b[f] ? -1 : 0) || byName(a, b);
  return wikis.filter(w => {
    if (!any(state.topic, w.topics) || !any(state.lang, [w.lang]) || !any(state.access, [w.access])) return false;
    const text = fold([w.slug, w.title.en, w.title.de, w.summary.en, w.summary.de,
      ...w.topics.flatMap(t => [topics[t].en, topics[t].de])].join(' '));
    return words.every(x => text.includes(x));
  }).sort(state.sort === 'name' ? byName : desc(state.sort));
}

export function parseState(query, { wikis, topics }) {
  const p = new URLSearchParams(query);
  const known = { topic: Object.keys(topics), lang: wikis.map(w => w.lang), access: ACCESS };
  const list = k => (p.get(k) ?? '').split(',').filter(v => known[k].includes(v));
  return {
    q: p.get('q') ?? '', topic: list('topic'), lang: list('lang'), access: list('access'),
    sort: SORTS.includes(p.get('sort')) ? p.get('sort') : 'name',
  };
}

export function toQuery(s) {
  const p = new URLSearchParams();
  if (s.q) p.set('q', s.q);
  for (const k of ['topic', 'lang', 'access']) if (s[k].length) p.set(k, s[k].join(','));
  if (s.sort !== 'name') p.set('sort', s.sort);
  const q = p.toString();
  return q && '?' + q;
}

export const command = w =>
  `claude mcp add --transport http ${w.slug} ${w.endpoint} --header "Authorization: Bearer ${w.key ?? 'YOUR_KEY'}"`;

export function layout(wikis, topics, width, height) {
  const used = Object.keys(topics).filter(t => wikis.some(w => w.topics.includes(t)));
  const cx = width / 2, cy = height / 2;
  const nodes = used.map((t, i) => {
    const a = (i / used.length) * 2 * Math.PI - Math.PI / 2;
    return { id: 'topic:' + t, topic: t, x: cx + Math.cos(a) * width * .22, y: cy + Math.sin(a) * height * .22 };
  });
  const at = new Map(nodes.map(n => [n.topic, n]));
  const edges = [];
  wikis.forEach((w, i) => {
    const n = { id: 'wiki:' + w.slug, wiki: w, x: cx + Math.cos(i * 2.4) * width * .36, y: cy + Math.sin(i * 2.4) * height * .36 };
    nodes.push(n);
    for (const t of w.topics) edges.push([n, at.get(t)]);
  });
  const rest = Math.min(120, Math.sqrt(width * height / Math.max(nodes.length, 1)) * .8);
  const mx = Math.min(78, width / 4), my = 26;
  let heat = 1;
  return {
    nodes, edges,
    step() {
      for (const n of nodes) { n.dx = (cx - n.x) * .03; n.dy = (cy - n.y) * .03; }
      for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i], b = nodes[j];
        // Labels are wide and flat, so vertical closeness costs less room than horizontal.
        const x = (a.x - b.x) * .6 || .1 * (i - j), y = a.y - b.y || .1;
        const d2 = Math.max(x * x + y * y, 60), f = rest * rest * .045 / d2;
        a.dx += x * f; a.dy += y * f; b.dx -= x * f; b.dy -= y * f;
      }
      for (const [a, b] of edges) {
        const x = b.x - a.x, y = b.y - a.y, d = Math.hypot(x, y) || 1, f = (d - rest) / d * .08;
        a.dx += x * f; a.dy += y * f; b.dx -= x * f; b.dy -= y * f;
      }
      // A link crossing a foreign node would read as a relation that does not exist.
      for (const [a, b] of edges) for (const n of nodes) {
        if (n === a || n === b) continue;
        const ex = b.x - a.x, ey = b.y - a.y;
        const u = ((n.x - a.x) * ex + (n.y - a.y) * ey) / (ex * ex + ey * ey || 1);
        if (u <= 0 || u >= 1) continue;
        const x = n.x - a.x - u * ex, y = n.y - a.y - u * ey, d = Math.hypot(x, y) || 1;
        if (d > 40) continue;
        const f = (40 - d) / d * .25;
        n.dx += x * f; n.dy += y * f;
        a.dx -= x * f / 2; a.dy -= y * f / 2; b.dx -= x * f / 2; b.dy -= y * f / 2;
      }
      for (const n of nodes) {
        const d = Math.hypot(n.dx, n.dy), k = Math.min(1, 12 / (d || 1)) * heat;
        n.x = Math.min(width - mx, Math.max(mx, n.x + n.dx * k));
        n.y = Math.min(height - my, Math.max(my, n.y + n.dy * k));
      }
      heat *= .988;
      return heat > .02;
    },
  };
}
