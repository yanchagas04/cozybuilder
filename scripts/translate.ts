// Gera um arquivo de idioma revisável em src/i18n/locales a partir do inglês.
// Uso: npm run translate -- fr        (ou: node scripts/translate.ts fr de it)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { translateDict } from '../src/i18n/autoTranslate.ts';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'i18n', 'locales');
const langs = process.argv.slice(2);
if (!langs.length) {
  console.error('Informe ao menos um código de idioma. Ex.: npm run translate -- fr');
  process.exit(1);
}
const src = JSON.parse(readFileSync(join(dir, 'en.json'), 'utf8'));

for (const lang of langs) {
  process.stdout.write(`${lang}: `);
  const { dict, failed } = await translateDict(src, 'en', lang, (d, t) => process.stdout.write(`\r${lang}: ${d}/${t}`));
  writeFileSync(join(dir, `${lang}.json`), `${JSON.stringify(dict, null, 2)}\n`);
  console.log(`\n${lang}: salvo (${failed} falhas mantidas em inglês)`);
}
