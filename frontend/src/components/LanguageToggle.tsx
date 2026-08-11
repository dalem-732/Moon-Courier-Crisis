import { useI18n } from '../i18n/LanguageContext'

export function LanguageToggle() {
  const { lang, setLang } = useI18n()

  return (
    <button
      type="button"
      className="pixel-btn lang-toggle"
      onClick={() => setLang(lang === 'en' ? 'ru' : 'en')}
      title={lang === 'en' ? 'Switch to Russian' : 'Переключить на English'}
      aria-label="Language toggle ENG / RU"
    >
      <span className={lang === 'en' ? 'lang-toggle__opt is-on' : 'lang-toggle__opt'}>ENG</span>
      <span className={lang === 'ru' ? 'lang-toggle__opt is-on' : 'lang-toggle__opt'}>RU</span>
    </button>
  )
}
