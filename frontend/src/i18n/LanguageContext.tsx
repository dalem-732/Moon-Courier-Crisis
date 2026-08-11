import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { translations, type Lang, type TranslationKey } from './translations'

type I18nContextValue = {
  lang: Lang
  setLang: (lang: Lang) => void
  toggleLang: () => void
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string
  orderTitle: (title: string) => string
  orderStatus: (status: string) => string
  roverStatus: (status: string) => string
  zoneName: (zoneKey: string) => string
  difficulty: (zoneKey: string) => string
}

const I18nContext = createContext<I18nContextValue | null>(null)

const ZONE_NAME_KEY: Record<string, TranslationKey> = {
  crater_flats: 'craterFlats',
  ridge: 'ridge',
  dark_side: 'darkSide',
}

const ZONE_DIFF_KEY: Record<string, TranslationKey> = {
  crater_flats: 'easy',
  ridge: 'medium',
  dark_side: 'hard',
}

function readStoredLang(): Lang {
  try {
    const v = localStorage.getItem('mcc-lang')
    if (v === 'en' || v === 'ru') return v
  } catch {
    /* ignore */
  }
  return 'en'
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(readStoredLang)

  const setLang = useCallback((next: Lang) => {
    setLangState(next)
    try {
      localStorage.setItem('mcc-lang', next)
    } catch {
      /* ignore */
    }
  }, [])

  const toggleLang = useCallback(() => {
    setLang(lang === 'en' ? 'ru' : 'en')
  }, [lang, setLang])

  const value = useMemo<I18nContextValue>(() => {
    const dict = translations[lang]
    return {
      lang,
      setLang,
      toggleLang,
      t: (key, vars) => {
        let text = String(dict[key] ?? translations.en[key] ?? key)
        if (vars) {
          for (const [k, v] of Object.entries(vars)) {
            text = text.replace(`{${k}}`, String(v))
          }
        }
        return text
      },
      orderTitle: (title) => dict.orderTitles[title] ?? title,
      orderStatus: (status) => dict.orderStatus[status] ?? status,
      roverStatus: (status) => dict.roverStatus[status] ?? status,
      zoneName: (zoneKey) => {
        const k = ZONE_NAME_KEY[zoneKey]
        return k ? String(dict[k]) : zoneKey
      },
      difficulty: (zoneKey) => {
        const k = ZONE_DIFF_KEY[zoneKey]
        return k ? String(dict[k]) : ''
      },
    }
  }, [lang, setLang, toggleLang])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n() {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used within LanguageProvider')
  return ctx
}
