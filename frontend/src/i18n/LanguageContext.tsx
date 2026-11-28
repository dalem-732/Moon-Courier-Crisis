import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { GameEvent } from '../types'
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
  eventText: (event: GameEvent) => string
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
    return 'en'
  }
  return 'en'
}

function fill(template: string, vars: Record<string, string | number>): string {
  let text = template
  for (const [k, v] of Object.entries(vars)) {
    text = text.replaceAll(`{${k}}`, String(v))
  }
  return text
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(readStoredLang)

  const setLang = useCallback((next: Lang) => {
    setLangState(next)
    try {
      localStorage.setItem('mcc-lang', next)
    } catch {
      return
    }
  }, [])

  const toggleLang = useCallback(() => {
    setLang(lang === 'en' ? 'ru' : 'en')
  }, [lang, setLang])

  const value = useMemo<I18nContextValue>(() => {
    const dict = translations[lang]
    const orderTitle = (title: string) => dict.orderTitles[title] ?? title
    const zoneName = (zoneKey: string) => {
      const k = ZONE_NAME_KEY[zoneKey]
      return k ? String(dict[k]) : zoneKey
    }
    return {
      lang,
      setLang,
      toggleLang,
      t: (key, vars) => {
        const text = String(dict[key] ?? translations.en[key] ?? key)
        return vars ? fill(text, vars) : text
      },
      orderTitle,
      orderStatus: (status) => dict.orderStatus[status] ?? status,
      roverStatus: (status) => dict.roverStatus[status] ?? status,
      zoneName,
      difficulty: (zoneKey) => {
        const k = ZONE_DIFF_KEY[zoneKey]
        return k ? String(dict[k]) : ''
      },
      eventText: (event) => {
        const template = dict.events[event.kind]
        if (!template) return event.message
        const params = { ...(event.params ?? {}) }
        if (typeof params.title === 'string') params.title = orderTitle(params.title)
        if (typeof params.zone === 'string') params.zone = zoneName(params.zone)
        const text = fill(template, params)
        return /\{\w+\}/.test(text) ? event.message : text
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
