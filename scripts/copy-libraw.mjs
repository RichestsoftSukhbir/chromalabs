// Copies the LibRaw WebAssembly build into public/ so the browser loads it as static files.
// Bundling its worker and .wasm stalls the production build, and it does not need bundling:
// it resolves worker.js and libraw.wasm relative to its own URL.
import { copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const dist = dirname(require.resolve('libraw-wasm/package.json')) + '/dist';
const out = fileURLToPath(new URL('../public/vendor/libraw/', import.meta.url));
mkdirSync(out, { recursive: true });
for (const f of ['index.js', 'worker.js', 'libraw.wasm']) {
  if (!existsSync(join(dist, f))) { console.error(`libraw-wasm: missing ${f}`); process.exit(1); }
  copyFileSync(join(dist, f), join(out, f));
}
console.log('Copied LibRaw WASM to public/vendor/libraw');
