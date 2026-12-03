import { type Dict, translateDict } from './autoTranslate';

/** Idiomas com arquivo em ./locales são carregados automaticamente (inclui os gerados por `npm run translate`). */
const files = import.meta.glob('./locales/*.json', { eager: true, import: 'default' }) as Record<string, Dict>;
const builtin = new Map<string, Dict>();
for (const [path, dict] of Object.entries(files)) builtin.set(path.match(/(\w[\w-]*)\.json$/)![1], dict);

const FALLBACK = 'en';
const CACHE_PREFIX = 'cozybuilder-i18n-';
const LANG_KEY = 'cozybuilder-lang';

/** Idiomas oferecidos no seletor. Os que não têm arquivo são traduzidos na hora pela API. */
export const LANGUAGES: { code: string; name: string }[] = [
  { code: 'pt', name: 'Português' },
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Español' },
  { code: 'fr', name: 'Français' },
  { code: 'de', name: 'Deutsch' },
  { code: 'it', name: 'Italiano' },
  { code: 'nl', name: 'Nederlands' },
  { code: 'pl', name: 'Polski' },
  { code: 'tr', name: 'Türkçe' },
  { code: 'ru', name: 'Русский' },
  { code: 'uk', name: 'Українська' },
  { code: 'ja', name: '日本語' },
  { code: 'ko', name: '한국어' },
  { code: 'zh-CN', name: '中文' },
  { code: 'hi', name: 'हिन्दी' },
  { code: 'id', name: 'Bahasa Indonesia' },
];

let current = 'pt';
let dict: Dict = builtin.get('pt') ?? {};
const listeners: (() => void)[] = [];

export function t(key: string, params?: Record<string, string | number>): string {
  let s = dict[key] ?? builtin.get(FALLBACK)?.[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

export function currentLanguage(): string {
  return current;
}

export function isAutoTranslated(code = current): boolean {
  return !builtin.has(code);
}

export function onLanguageChange(fn: () => void): void {
  listeners.push(fn);
}

/** Hash simples do dicionário-fonte para invalidar o cache quando os textos mudarem. */
function sourceHash(): string {
  const s = JSON.stringify(builtin.get(FALLBACK));
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return String(h);
}

export async function setLanguage(code: string, onProgress?: (done: number, total: number) => void): Promise<{ ok: boolean }> {
  let ok = true;
  let next = builtin.get(code);
  if (!next) {
    const cacheKey = CACHE_PREFIX + code;
    const hash = sourceHash();
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) ?? 'null') as { hash: string; dict: Dict } | null;
      if (cached && cached.hash === hash) next = cached.dict;
    } catch {
      /* cache corrompido: ignora */
    }
    if (!next) {
      const src = builtin.get(FALLBACK)!;
      const res = await translateDict(src, FALLBACK, code, onProgress);
      next = res.dict;
      // só guarda em cache se a maioria funcionou (ex.: sem limite diário da API)
      if (res.failed < Object.keys(src).length * 0.2) localStorage.setItem(cacheKey, JSON.stringify({ hash, dict: next }));
      else ok = false;
    }
  }
  current = code;
  dict = next;
  localStorage.setItem(LANG_KEY, code);
  document.documentElement.lang = code;
  for (const fn of listeners) fn();
  return { ok };
}

export function initialLanguage(): string {
  const saved = localStorage.getItem(LANG_KEY);
  if (saved) return saved;
  const nav = (navigator.language || 'pt').toLowerCase();
  const match = LANGUAGES.find((l) => nav.startsWith(l.code.toLowerCase()));
  return match?.code ?? 'pt';
}

/** Aplica traduções a elementos com data-i18n / data-i18n-title. */
export function applyDom(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n!)));
  root.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((el) => (el.title = t(el.dataset.i18nTitle!)));
}
