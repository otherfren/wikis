// Serves site/ on localhost. With --example, wikis.toml is the invented test data.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

const root = new URL('../site/', import.meta.url).pathname;
const example = process.argv.includes('--example');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.toml': 'application/toml', '.txt': 'text/plain' };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  const name = path === '/' ? '/index.html' : path;
  const file = example && name === '/wikis.toml' ? join(root, '../tests/example.toml') : join(root, name);
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': `${types[extname(file)] ?? 'application/octet-stream'}; charset=utf-8` }).end(body);
  } catch { res.writeHead(404).end(); }
});
server.listen(Number(process.env.PORT ?? 8080), '127.0.0.1', () => console.log(`http://127.0.0.1:${server.address().port}/`));
