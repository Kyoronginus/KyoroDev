export type SiteLang = 'en' | 'ja';

export const LANG_STORAGE_KEY = 'kyorodev_lang';

let initialized = false;

export function getLang(): SiteLang {
  if (typeof document === 'undefined') return 'ja';
  return document.documentElement.dataset.lang === 'en' ? 'en' : 'ja';
}

export function applyLangToDocument(
  lang: SiteLang,
  root: HTMLElement = document.documentElement
): void {
  root.dataset.lang = lang;
  root.lang = lang;
}

export function syncLangUI(lang: SiteLang): void {
  if (typeof document === 'undefined') return;

  const toggles = document.querySelectorAll<HTMLElement>('[data-lang-toggle]');
  toggles.forEach((btn) => {
    btn.setAttribute('aria-pressed', String(lang === 'ja'));
    btn.querySelectorAll<HTMLElement>('[data-lang-opt]').forEach((opt) => {
      opt.classList.toggle('is-active', opt.dataset.langOpt === lang);
    });
  });

  document
    .querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      '[data-placeholder-en][data-placeholder-ja]'
    )
    .forEach((input) => {
      const next = lang === 'ja' ? input.dataset.placeholderJa : input.dataset.placeholderEn;
      if (typeof next === 'string') {
        input.placeholder = next;
      }
    });
}

export function setLang(lang: SiteLang): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore storage quota / private-mode restrictions
  }

  applyLangToDocument(lang);
  syncLangUI(lang);
  window.dispatchEvent(new CustomEvent('kyorodev:lang-change', { detail: { lang } }));
}

function readStoredLang(): SiteLang {
  try {
    return localStorage.getItem(LANG_STORAGE_KEY) === 'en' ? 'en' : 'ja';
  } catch {
    return 'ja';
  }
}

export function initLangToggle(): void {
  if (typeof window === 'undefined') return;

  if (initialized) {
    const current = getLang();
    applyLangToDocument(current);
    syncLangUI(current);
    return;
  }
  initialized = true;

  const initial = document.documentElement.dataset.lang === 'en' ? 'en' : readStoredLang();
  applyLangToDocument(initial);
  syncLangUI(initial);

  document.addEventListener('click', (e) => {
    const target = e.target instanceof Element ? e.target : null;
    const toggle = target?.closest<HTMLElement>('[data-lang-toggle]');
    if (!toggle) return;

    const opt = target?.closest<HTMLElement>('[data-lang-opt]');
    const requested = opt?.dataset.langOpt;
    const nextLang: SiteLang =
      requested === 'en' || requested === 'ja'
        ? requested
        : getLang() === 'ja'
          ? 'en'
          : 'ja';

    if (nextLang !== getLang()) {
      setLang(nextLang);
    } else {
      syncLangUI(nextLang);
    }
  });

  document.addEventListener('astro:before-swap', (ev) => {
    const nextDoc = (ev as Event & { newDocument?: Document }).newDocument;
    if (nextDoc) {
      applyLangToDocument(getLang(), nextDoc.documentElement);
    }
  });

  document.addEventListener('astro:after-swap', () => {
    const current = getLang();
    applyLangToDocument(current);
    syncLangUI(current);
  });

  document.addEventListener('astro:page-load', () => {
    const current = getLang();
    applyLangToDocument(current);
    syncLangUI(current);
  });
}
