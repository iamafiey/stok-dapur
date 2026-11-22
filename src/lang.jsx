import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DEFAULT_LANG, LANGS, LANG_KEY, foodName, makeT, recipeView } from './i18n.js';

const Ctx = createContext(null);

function readLang() {
  try {
    const v = localStorage.getItem(LANG_KEY);
    return LANGS.includes(v) ? v : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}

export function LangProvider({ children }) {
  const [lang, setLangState] = useState(readLang);

  useEffect(() => {
    document.documentElement.lang = lang === 'ms' ? 'ms' : 'en';
  }, [lang]);

  const setLang = useCallback((l) => {
    setLangState(l);
    try {
      localStorage.setItem(LANG_KEY, l);
    } catch {
      /* the choice just won't be remembered */
    }
  }, []);

  const value = useMemo(
    () => ({
      lang,
      setLang,
      t: makeT(lang),
      name: (entry) => foodName(entry, lang),
      // For display: first letter capitalised. The stored title is left as typed.
      rv: (recipe) => {
        const v = recipeView(recipe, lang);
        const title = v.title ? v.title.charAt(0).toLocaleUpperCase() + v.title.slice(1) : v.title;
        return title === v.title ? v : { ...v, title };
      },
    }),
    [lang, setLang]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useLang = () => useContext(Ctx);
