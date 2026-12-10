import { cpSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const dist = dirname(require.resolve('pdfjs-dist/package.json'));
const output = fileURLToPath(new URL('../public/vendor/pdfjs/', import.meta.url));
mkdirSync(output, { recursive: true });
for (const directory of ['cmaps', 'iccs', 'standard_fonts', 'wasm']) {
  cpSync(join(dist, directory), join(output, directory), { recursive: true });
}
cpSync(join(dist, 'LICENSE'), join(output, 'LICENSE'));
