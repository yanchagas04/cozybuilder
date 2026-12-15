// Tradução automática via API gratuita MyMemory (https://mymemory.translated.net), sem chave.
// Usado no navegador (idiomas sem arquivo) e pelo script scripts/translate.ts.
// Mantenha este arquivo sem imports para que o Node consiga executá-lo diretamente.

export type Dict = Record<string, string>;

const API = 'https://api.mymemory.translated.net/get';

/** Troca {placeholders} por marcadores numéricos que a API tende a preservar. */
function protect(text: string): { text: string; tokens: string[] } {
  const tokens: string[] = [];
  const out = text.replace(/\{(\w+)\}/g, (m) => {
    tokens.push(m);
    return `#${tokens.length - 1}#`;
  });
  return { text: out, tokens };
}

function restore(text: string, tokens: string[]): string | null {
  let out = text;
  for (let i = 0; i < tokens.length; i++) {
    const re = new RegExp(`#\\s*${i}\\s*#`);
    if (!re.test(out)) return null;
    out = out.replace(re, tokens[i]);
  }
  return out;
}

export async function translateText(text: string, from: string, to: string): Promise<string> {
  const { text: q, tokens } = protect(text);
  const url = `${API}?q=${encodeURIComponent(q)}&langpair=${encodeURIComponent(from)}|${encodeURIComponent(to)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = (await res.json()) as { responseStatus: number | string; responseData?: { translatedText?: string } };
  const t = json.responseData?.translatedText;
  if (Number(json.responseStatus) !== 200 || !t || /MYMEMORY WARNING/i.test(t)) throw new Error(t || 'translation failed');
  const decoded = t
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
  return restore(decoded, tokens) ?? text;
}

/** Traduz um dicionário inteiro com concorrência limitada. Strings que falharem ficam no idioma original. */
export async function translateDict(
  src: Dict,
  from: string,
  to: string,
  onProgress?: (done: number, total: number) => void,
): Promise<{ dict: Dict; failed: number }> {
  const keys = Object.keys(src);
  const dict: Dict = {};
  let done = 0;
  let failed = 0;
  let next = 0;
  const worker = async () => {
    while (next < keys.length) {
      const k = keys[next++];
      try {
        dict[k] = await translateText(src[k], from, to);
      } catch {
        dict[k] = src[k];
        failed++;
      }
      onProgress?.(++done, keys.length);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return { dict, failed };
}
