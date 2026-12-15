import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { read, validate, select, parseState, toQuery, command, layout, EMPTY } from '../site/core.js';

const load = f => read(readFileSync(new URL(f, import.meta.url), 'utf8'));
const data = load('./example.toml');
const ids = (state, lang = 'en') => select(data.wikis, data.topics, { ...EMPTY, ...state }, lang).map(w => w.slug);
const broken = patch => {
  const d = structuredClone(data);
  Object.assign(d.wikis[0], patch);
  return validate(d);
};

test('the published list and the example are valid', () => {
  assert.deepEqual(load('../site/wikis.toml').errors, []);
  assert.deepEqual(data.errors, []);
  assert.equal(data.wikis.length, 5);
  assert.equal(data.wikis[0].updated, '2026-12-01');
});

for (const [name, patch] of Object.entries({
  'unknown field': { foo: 1 },
  'duplicate slug': { slug: 'proofs' },
  'slug with shell characters': { slug: 'a;b' },
  'unknown topic': { topics: ['nope'] },
  'no topic': { topics: [] },
  'http endpoint': { endpoint: 'http://one.example.org/mcp' },
  'endpoint with a quote': { endpoint: 'https://one.example.org/$(id)' },
  'key with shell characters': { key: 'a"b' },
  'missing key': { key: undefined },
  'key and contact': { contact: 'mailto:a@example.org' },
  'unknown access': { access: 'open' },
  'script contact': { access: 'contact', key: undefined, contact: 'javascript:alert(1)' },
  'missing German title': { title: { en: 'x' } },
  'soon with an endpoint': { access: 'soon', key: undefined },
  'bad date': { updated: '1.12.2026' },
  'bad pages': { pages: '3' },
})) {
  test(`rejects: ${name}`, () => {
    const r = broken(patch);
    assert.equal(r.errors.length > 0, true);
    assert.equal(r.wikis.length, data.wikis.length - 1);
  });
}

test('an announced wiki needs no endpoint', () => {
  assert.deepEqual(broken({ access: 'soon', key: undefined, endpoint: undefined }).errors, []);
});

test('OR within a filter, AND between filters', () => {
  assert.deepEqual(ids({ topic: ['botany', 'logic'] }), ['meadow', 'arguments', 'dyes', 'proofs']);
  assert.deepEqual(ids({ topic: ['botany', 'logic'], access: ['key'] }), ['meadow', 'arguments']);
  assert.deepEqual(ids({ topic: ['botany'], lang: ['en'] }), ['dyes']);
});

test('search needs every word and covers both languages, topics and accents', () => {
  assert.deepEqual(ids({ q: 'plants recipes' }), ['dyes']);
  assert.deepEqual(ids({ q: 'FARBERPFLANZEN' }), ['dyes']);
  assert.deepEqual(ids({ q: 'handwerk' }), ['dyes']);
  assert.deepEqual(ids({ q: 'nothing here' }), []);
});

test('sorting puts missing values last', () => {
  assert.equal(ids({ sort: 'updated' })[0], 'arguments');
  assert.equal(ids({ sort: 'updated' }).at(-1), 'dyes');
  assert.equal(ids({ sort: 'pages' })[0], 'old-ethics');
  assert.equal(ids({}, 'de')[0], 'proofs');
});

test('the filter state survives the URL, unknown values do not', () => {
  const s = { q: 'a & b', topic: ['botany', 'logic'], lang: ['de'], access: ['key'], sort: 'pages' };
  assert.deepEqual(parseState(toQuery(s), data), s);
  assert.equal(toQuery(EMPTY), '');
  assert.deepEqual(parseState('?topic=evil,logic&sort=x&lang=zz', data), { ...EMPTY, topic: ['logic'] });
});

test('the command carries the public key or a placeholder', () => {
  assert.equal(command(data.wikis[0]), 'claude mcp add --transport http old-ethics https://one.example.org/mcp --header "Authorization: Bearer example-key-example-key-example-key"');
  assert.match(command(data.wikis[1]), /Bearer YOUR_KEY"$/);
});

test('the graph stays inside its box, with no two nodes on one spot', () => {
  const g = layout(data.wikis, data.topics, 460, 440);
  for (let i = 0; i < 400; i++) g.step();
  for (const n of g.nodes) assert.ok(n.x >= 0 && n.x <= 460 && n.y >= 0 && n.y <= 440);
  for (const a of g.nodes) for (const b of g.nodes) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 30, `${a.id} ${b.id}`);
});

test('no link runs through a node it does not belong to', () => {
  for (const [w, h] of [[460, 440], [640, 340], [360, 340]]) {
    const g = layout(data.wikis, data.topics, w, h);
    while (g.step());
    for (const [a, b] of g.edges) for (const n of g.nodes) {
      if (n === a || n === b) continue;
      const x = b.x - a.x, y = b.y - a.y;
      const u = Math.min(1, Math.max(0, ((n.x - a.x) * x + (n.y - a.y) * y) / (x * x + y * y)));
      assert.ok(Math.hypot(a.x + u * x - n.x, a.y + u * y - n.y) > 15, `${w}: ${a.id} ${b.id} ${n.id}`);
    }
  }
});
