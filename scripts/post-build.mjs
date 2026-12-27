// Emits tiny redirect pages for the routes of the old Next.js app, so bookmarks keep working
// when the SPA is served by a static file server without SPA fallback.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = new URL('../out/', import.meta.url).pathname;
for (const page of ['login', 'signup', 'reset-password']) {
  const dir = join(out, page);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'index.html'),
    '<!doctype html><html><head><meta charset="utf-8"><title>TeleEye</title>' +
      `<meta http-equiv="refresh" content="0; url=../#/${page}">` +
      '<script src="../legacy-redirect.js"></script></head><body></body></html>\n',
  );
}
console.log('post-build: legacy redirect pages written');
