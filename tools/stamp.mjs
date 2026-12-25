// node tools/stamp.mjs: run before every commit. Puts a content hash behind each script and style in index.html,
// so that browsers load changed files at once instead of using their cached copy.
import { readFileSync, writeFileSync } from 'node:fs'; import { createHash } from 'node:crypto';
const root = new URL('..', import.meta.url), page = new URL('index.html', root), old = readFileSync(page, 'utf8');
const now = old.replace(/(src|href)="((?:js\/)?[\w-]+\.(?:js|css))(?:\?v=\w+)?"/g, (_, a, f) => `${a}="${f}?v=${createHash('sha1').update(readFileSync(new URL(f, root), 'utf8').replaceAll('\r\n', '\n')).digest('hex').slice(0, 8)}"`);
if (now !== old) writeFileSync(page, now); console.log(now === old ? 'nothing changed' : 'index.html updated');
